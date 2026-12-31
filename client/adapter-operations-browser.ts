import { BrowserVaultError, browserVaultPath, type SavedVaultHandle } from "./browser-vault";
import { MAX_BINARY_BYTES } from "./binary";
import type { AdapterOperation, AdapterOperationRequest, AdapterOperationReview, AdapterOperationResult } from "./adapter-operations";

type Bytes = Uint8Array<ArrayBuffer>;
interface Entry { path: string; handle: FileSystemHandle }
interface FileEntry extends Entry { handle: FileSystemFileHandle; version: string; size: number; modified: number }
interface DirectoryEntry extends Entry { handle: FileSystemDirectoryHandle }
interface Witness { path: string; handle: FileSystemDirectoryHandle | null }
interface Plan { root: SavedVaultHandle; review: AdapterOperationReview; files: FileEntry[]; folders: DirectoryEntry[]; parents: Witness[]; at: number }
interface OutputFile { path: string; handle: FileSystemFileHandle; version: string; size: number; modified: number | null }
interface BrowserAdapterOperationHooks {
  write(root: FileSystemDirectoryHandle, path: string, bytes: Bytes, committed: (handle: FileSystemFileHandle) => void): Promise<void>;
}
const OPERATIONS = new Set(["mkdir", "remove", "rmdir", "rename", "copy", "trash-local", "trash-system"]);
const missing = (error: unknown): boolean => error instanceof DOMException && error.name === "NotFoundError";
const mismatch = (error: unknown): boolean => error instanceof DOMException && error.name === "TypeMismatchError";
const conflict = (message: string): never => { throw new BrowserVaultError(409, message + " Refresh the adapter paths before retrying; newer entries were retained."); };
const hash = async (bytes: Bytes): Promise<string> => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(byte => byte.toString(16).padStart(2, "0")).join("");
const parentPath = (path: string): string => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
const basename = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
const overlap = (left: string, right: string): boolean => left.toLowerCase() === right.toLowerCase() || left.toLowerCase().startsWith(right.toLowerCase() + "/") || right.toLowerCase().startsWith(left.toLowerCase() + "/");

async function directory(root: FileSystemDirectoryHandle, path: string): Promise<FileSystemDirectoryHandle> {
  let current = root;
  for (const part of path ? path.split("/") : []) { current = await current.getDirectoryHandle(part); }
  return current;
}
async function lookup(root: FileSystemDirectoryHandle, path: string): Promise<FileSystemHandle | null> {
  if (!path) { return root; }
  let parent: FileSystemDirectoryHandle;
  try { parent = await directory(root, parentPath(path)); } catch (error) { if (missing(error)) { return null; } throw error; }
  try { return await parent.getFileHandle(basename(path)); }
  catch (error) { if (!missing(error) && !mismatch(error)) { throw error; } }
  try { return await parent.getDirectoryHandle(basename(path)); }
  catch (error) { if (missing(error)) { return null; } throw error; }
}
async function canonicalSource(root: FileSystemDirectoryHandle, path: string): Promise<Entry> {
  let parent = root, prefix = "";
  const parts = path.split("/");
  for (let index = 0; index < parts.length; index++) {
    const found = await lookup(parent, parts[index]);
    if (!found) { throw new BrowserVaultError(404, "The requested adapter entry does not exist."); }
    const entries: [string, FileSystemHandle][] = [];
    for await (const entry of parent.entries()) { entries.push(entry); }
    let exact = entries.find(([name]) => name === parts[index]);
    if (!exact) {
      const identities: [string, FileSystemHandle][] = [];
      for (const entry of entries) { if (await entry[1].isSameEntry(found)) { identities.push(entry); } }
      // Some Chromium Windows aliases have distinct opaque IDs. A successful lookup plus one stored spelling is unambiguous.
      const aliases = entries.filter(([name]) => name.toLowerCase() === parts[index].toLowerCase());
      exact = identities.length === 1 ? identities[0] : aliases.length === 1 ? aliases[0] : undefined;
    }
    if (!exact) { return conflict("The stored adapter source spelling is ambiguous."); }
    prefix += (prefix ? "/" : "") + exact[0];
    if (index === parts.length - 1) { return { path: prefix, handle: exact[1] }; }
    if (exact[1].kind !== "directory") { throw new BrowserVaultError(400, "A file occupies an adapter parent path."); }
    parent = exact[1] as FileSystemDirectoryHandle;
  }
  throw new BrowserVaultError(400, "Use a non-root adapter path.");
}

/** Guarded FSA operations. Rename is a checked copy/delete sequence, never presented as an atomic filesystem transaction. */
export class BrowserAdapterOperations {
  private readonly tickets = new Map<string, Plan>();
  constructor(private readonly hooks: BrowserAdapterOperationHooks) {}
  clear(): void { this.tickets.clear(); }

  private async tree(root: SavedVaultHandle, source: Entry): Promise<{ files: FileEntry[]; folders: DirectoryEntry[] }> {
    const files: FileEntry[] = [], folders: DirectoryEntry[] = [];
    let bytes = 0, entries = 0;
    const visit = async (path: string, handle: FileSystemHandle): Promise<void> => {
      browserVaultPath(path, true);
      if (++entries > 16384) { throw new BrowserVaultError(413, "Browser adapter mutations support at most 16384 entries."); }
      if (handle.kind === "directory") {
        folders.push({ path, handle: handle as FileSystemDirectoryHandle });
        for await (const [name, child] of (handle as FileSystemDirectoryHandle).entries()) { await visit(path + "/" + name, child); }
      } else {
        if (files.length >= 4096) { throw new BrowserVaultError(413, "Browser adapter mutations support at most 4096 files."); }
        const file = await (handle as FileSystemFileHandle).getFile(); bytes += file.size;
        if (file.size > MAX_BINARY_BYTES || bytes > 128 * 1024 * 1024) { throw new BrowserVaultError(413, "Browser adapter mutations support 16 MiB per file and 128 MiB per operation."); }
        const content = new Uint8Array(await file.arrayBuffer());
        if (content.length !== file.size) { conflict("An adapter file changed while reviewing it."); }
        files.push({ path, handle: handle as FileSystemFileHandle, size: content.length, modified: file.lastModified, version: await hash(content) });
      }
    };
    if (!await (await lookup(root.handle, source.path))?.isSameEntry(source.handle)) { conflict("The adapter source was replaced."); }
    await visit(source.path, source.handle);
    return { files, folders };
  }

  private async parents(root: FileSystemDirectoryHandle, source: string, destination: string | null): Promise<Witness[]> {
    const paths = new Set([""]);
    for (const path of [source, ...(destination ? [destination] : [])]) {
      const parts = parentPath(path).split("/").filter(Boolean);
      for (let count = 1; count <= parts.length; count++) { paths.add(parts.slice(0, count).join("/")); }
    }
    const result: Witness[] = [];
    for (const path of paths) {
      const handle = await lookup(root, path);
      if (handle && handle.kind !== "directory") { conflict("A file occupies a required adapter parent folder."); }
      result.push({ path, handle: handle as FileSystemDirectoryHandle | null });
    }
    return result;
  }
  private async verifyParents(root: FileSystemDirectoryHandle, parents: Witness[]): Promise<void> {
    for (const witness of parents) {
      const current = await lookup(root, witness.path);
      if (witness.handle ? !current || current.kind !== "directory" || !await current.isSameEntry(witness.handle) : current !== null) { conflict("An adapter parent was replaced, created or removed."); }
    }
  }
  private async verify(plan: Plan, bytes = false): Promise<Map<string, Bytes>> {
    await this.verifyParents(plan.root.handle, plan.parents);
    if(plan.review.operation==="mkdir"){if(await lookup(plan.root.handle,plan.review.path))conflict("The adapter directory destination appeared after review.");return new Map();}
    const actual = await this.tree(plan.root, { path: plan.review.path, handle: plan.review.folder ? plan.folders[0].handle : plan.files[0].handle });
    if (actual.files.length !== plan.files.length || actual.folders.length !== plan.folders.length) { conflict("The complete adapter tree changed after review."); }
    const values = new Map<string, Bytes>();
    for (const file of plan.files) {
      const fresh = actual.files.find(entry => entry.path === file.path);
      if (!fresh || fresh.version !== file.version || fresh.size !== file.size || fresh.modified !== file.modified || !await fresh.handle.isSameEntry(file.handle)) { conflict("An adapter file changed or was replaced after review."); }
      if (bytes) {
        const observed = await file.handle.getFile();
        if (observed.lastModified !== file.modified || observed.size !== file.size) { conflict("Adapter file metadata changed before its copy was read."); }
        const value = new Uint8Array(await observed.arrayBuffer());
        if (value.length !== file.size || await hash(value) !== file.version) { conflict("An adapter file changed while its copy was read."); }
        values.set(file.path, value);
      }
    }
    for (const folder of plan.folders) {
      const fresh = actual.folders.find(entry => entry.path === folder.path);
      if (!fresh || !await fresh.handle.isSameEntry(folder.handle)) { conflict("An adapter directory was replaced after review."); }
    }
    return values;
  }

  async prepare(root: SavedVaultHandle, input: AdapterOperationRequest & { root?: unknown }): Promise<AdapterOperationReview> {
    if (input.root !== root.id) { conflict("The selected browser vault changed."); }
    if (!OPERATIONS.has(input.operation)) { throw new BrowserVaultError(400, "Choose a supported adapter operation."); }
    if (input.operation === "trash-system") { throw new BrowserVaultError(501, "System trash is unavailable in the standalone browser; no file was changed."); }
    if (input.path === "/" || input.path === "" || input.path === ".") { throw new BrowserVaultError(403, "The selected vault root cannot be mutated."); }
    if (input.recursive !== undefined && typeof input.recursive !== "boolean") { throw new BrowserVaultError(400, "The recursive option must be Boolean."); }
    if(input.operation==="mkdir"){
      if(input.newPath!==undefined&&input.newPath!==null)throw new BrowserVaultError(400,"Directory creation has no destination parameter.");
      const path=browserVaultPath(input.path,true),parents=await this.parents(root.handle,path,null);
      const review:AdapterOperationReview={root:root.id,token:crypto.randomUUID().replaceAll("-",""),operation:"mkdir",path,newPath:null,folder:true,files:[],folders:[]};
      const plan:Plan={root,review,parents,files:[],folders:[],at:Date.now()};await this.verify(plan);this.remember(plan);return structuredClone(review);
    }
    const source = await canonicalSource(root.handle, browserVaultPath(input.path, true)), folder = source.handle.kind === "directory";
    if (input.operation === "remove" && folder || input.operation === "rmdir" && !folder) { throw new BrowserVaultError(400, "Use remove for files and rmdir for folders."); }
    let destination: string | null = null;
    if (input.operation === "rename" || input.operation === "copy") {
      if (input.newPath === "/" || input.newPath === "" || input.newPath === ".") { throw new BrowserVaultError(403, "Use a non-root adapter destination."); }
      destination = browserVaultPath(input.newPath, true);
    } else if (input.newPath !== undefined && input.newPath !== null) { throw new BrowserVaultError(400, "This adapter operation has no destination parameter."); }
    if (input.operation === "trash-local") { destination = ".trash/" + crypto.randomUUID().replaceAll("-", "") + "-" + basename(source.path); }
    if (destination) {
      const occupied = await lookup(root.handle, destination);
      let same = false;
      if (occupied) { same = (await canonicalSource(root.handle, destination)).path === source.path; }
      if (occupied && !(input.operation === "rename" && same)) { conflict("The adapter destination already exists."); }
      if (folder && source.path !== destination && !(input.operation === "rename" && same) && overlap(source.path, destination)) { conflict("Adapter source and destination trees must not overlap."); }
    }
    const parents = await this.parents(root.handle, source.path, destination), tree = await this.tree(root, source);
    if (input.operation === "rmdir" && !input.recursive && (tree.files.length > 0 || tree.folders.length > 1)) { conflict("The adapter folder is not empty. Pass recursive to remove its reviewed contents."); }
    const token = crypto.randomUUID().replaceAll("-", "");
    const review: AdapterOperationReview = { root: root.id, token, operation: input.operation, path: source.path, newPath: destination, folder,
      files: tree.files.map(({ path, version, size }) => ({ path, version, size })), folders: tree.folders.map(folder => folder.path) };
    const plan = { root, review, parents, ...tree, at: Date.now() }; await this.verify(plan);
    this.remember(plan); return structuredClone(review);
  }
  private remember(plan:Plan):void{
    for (const [key, value] of this.tickets) { if (Date.now() - value.at > 600000) { this.tickets.delete(key); } }
    while (this.tickets.size >= 32) { this.tickets.delete(this.tickets.keys().next().value!); }
    this.tickets.set(plan.review.token,plan);
  }

  private async ensureParents(plan: Plan, created: DirectoryEntry[]): Promise<void> {
    for (const witness of plan.parents) {
      if (witness.handle) { continue; }
      if (await lookup(plan.root.handle, witness.path)) { conflict("An adapter destination parent appeared after review."); }
      const parent = await directory(plan.root.handle, parentPath(witness.path));
      const handle = await parent.getDirectoryHandle(basename(witness.path), { create: true });
      witness.handle = handle; created.push({ path: witness.path, handle });
      await this.verifyParents(plan.root.handle, plan.parents.filter(parent => parent.handle !== null));
    }
  }
  private async createDirectory(root: FileSystemDirectoryHandle, path: string, created: DirectoryEntry[]): Promise<void> {
    if (await lookup(root, path)) { conflict("An adapter output directory already exists."); }
    const parent = await directory(root, parentPath(path)), handle = await parent.getDirectoryHandle(basename(path), { create: true });
    created.push({ path, handle });
    if (!await (await lookup(root, path))?.isSameEntry(handle)) { conflict("A newly created adapter output directory was replaced."); }
  }
  private async createFile(root: FileSystemDirectoryHandle, path: string, bytes: Bytes, files: OutputFile[]): Promise<void> {
    if (await lookup(root, path)) { conflict("An adapter output file already exists."); }
    const version = await hash(bytes);
    const index = files.length;
    await this.hooks.write(root, path, bytes, handle => { files.push({ path, handle, version, size: bytes.length, modified: null }); });
    const output = files[index];
    if (!output) { conflict("The adapter output did not acknowledge its stored file."); }
    const saved = await output.handle.getFile();
    if (saved.size !== output.size || await hash(new Uint8Array(await saved.arrayBuffer())) !== version) { conflict("Adapter output bytes changed before their metadata was recorded."); }
    output.modified = saved.lastModified;
  }
  private async verifyOutputs(root: FileSystemDirectoryHandle, files: OutputFile[], folders: DirectoryEntry[]): Promise<void> {
    for (const folder of folders) { if (!await (await lookup(root, folder.path))?.isSameEntry(folder.handle)) { conflict("An adapter output directory was replaced."); } }
    for (const file of files) {
      const handle = await lookup(root, file.path);
      if (!handle || handle.kind !== "file" || !await handle.isSameEntry(file.handle)) { conflict("An adapter output file was replaced."); }
      const saved = await file.handle.getFile();
      if (file.modified === null || saved.lastModified !== file.modified || saved.size !== file.size || await hash(new Uint8Array(await saved.arrayBuffer())) !== file.version) { conflict("Adapter output bytes or metadata changed before acknowledgement."); }
    }
  }
  private async removeFile(root: FileSystemDirectoryHandle, file: FileEntry | OutputFile): Promise<void> {
    const parent = await directory(root, parentPath(file.path)), handle = await parent.getFileHandle(basename(file.path));
    if (!await handle.isSameEntry(file.handle)) { conflict("An adapter file was replaced before removal."); }
    const saved = await handle.getFile();
    if (file.modified === null || saved.lastModified !== file.modified || saved.size !== file.size || await hash(new Uint8Array(await saved.arrayBuffer())) !== file.version) { conflict("Adapter bytes or metadata changed before removal."); }
    if (!await parent.isSameEntry(await directory(root, parentPath(file.path))) || !await (await parent.getFileHandle(basename(file.path))).isSameEntry(file.handle)) { conflict("An adapter parent or file was replaced before removal."); }
    const current = await (await parent.getFileHandle(basename(file.path))).getFile();
    if (current.size !== file.size || current.lastModified !== file.modified) { conflict("Adapter metadata changed immediately before removal."); }
    await parent.removeEntry(basename(file.path));
  }
  private async removeDirectory(root: FileSystemDirectoryHandle, folder: DirectoryEntry): Promise<void> {
    const parent = await directory(root, parentPath(folder.path));
    if (!await (await parent.getDirectoryHandle(basename(folder.path))).isSameEntry(folder.handle)) { conflict("An adapter directory was replaced before removal."); }
    for await (const _ of folder.handle.entries()) { return conflict("New content appeared in an adapter directory before removal."); }
    if (!await parent.isSameEntry(await directory(root, parentPath(folder.path)))) { conflict("An adapter ancestor was replaced before directory removal."); }
    await parent.removeEntry(basename(folder.path));
  }
  private async cleanup(root: FileSystemDirectoryHandle, files: OutputFile[], folders: DirectoryEntry[]): Promise<string[]> {
    const failures: string[] = [];
    for (const file of [...files].reverse()) { try { await this.removeFile(root, file); } catch { failures.push(file.path); } }
    for (const folder of [...folders].sort((a, b) => b.path.length - a.path.length)) { try { await this.removeDirectory(root, folder); } catch { failures.push(folder.path); } }
    return failures;
  }

  async commit(root: SavedVaultHandle, token: unknown): Promise<Omit<AdapterOperationResult, "snapshot">> {
    const plan = typeof token === "string" ? this.tickets.get(token) : undefined;
    if (typeof token === "string") { this.tickets.delete(token); }
    if (!plan || plan.root !== root || Date.now() - plan.at > 600000) { throw new BrowserVaultError(428, "This adapter review is missing, expired or belongs to a previous selection. Prepare it again."); }
    const review = plan.review, changed: string[] = [], createdParents: DirectoryEntry[] = [], stageFiles: OutputFile[] = [], stageFolders: DirectoryEntry[] = [], outputFiles: OutputFile[] = [], outputFolders: DirectoryEntry[] = [];
    let published = false;
    const remainingFolders = async (): Promise<void> => {
      for (const folder of plan.folders) {
        if (!changed.includes(folder.path) && !await (await lookup(root.handle, folder.path))?.isSameEntry(folder.handle)) { conflict("An adapter source directory was replaced during removal."); }
      }
    };
    const removeSource = async (): Promise<void> => {
      for (const file of plan.files) { await this.verifyParents(root.handle, plan.parents); await remainingFolders(); await this.removeFile(root.handle, file); changed.push(file.path); }
      for (const folder of [...plan.folders].sort((a, b) => b.path.length - a.path.length)) { await this.verifyParents(root.handle, plan.parents); await remainingFolders(); await this.removeDirectory(root.handle, folder); changed.push(folder.path); }
    };
    try {
      const bytes = await this.verify(plan, Boolean(review.newPath));
      if(review.operation==="mkdir"){
        await this.ensureParents(plan,createdParents);await this.createDirectory(root.handle,review.path,outputFolders);changed.push(review.path);
      }else if (review.newPath && review.path !== review.newPath) {
        await this.ensureParents(plan, createdParents);
        const staging = (parentPath(review.newPath) ? parentPath(review.newPath) + "/" : "") + ".slopsidian-adapter-stage-" + crypto.randomUUID();
        const copy = async (destination: string, files: OutputFile[], folders: DirectoryEntry[]): Promise<void> => {
          if (review.folder) { for (const folder of [...plan.folders].sort((a, b) => a.path.length - b.path.length)) { await this.createDirectory(root.handle, destination + folder.path.slice(review.path.length), folders); } }
          for (const file of plan.files) { await this.createFile(root.handle, destination + file.path.slice(review.path.length), bytes.get(file.path)!, files); }
          await this.verifyOutputs(root.handle, files, folders);
        };
        await copy(staging, stageFiles, stageFolders); await this.verify(plan);
        const occupied = await lookup(root.handle, review.newPath);
        const caseOnly = occupied && review.operation === "rename" && (await canonicalSource(root.handle, review.newPath)).path === review.path;
        if (occupied && !caseOnly) { conflict("The adapter destination appeared after review."); }
        if (caseOnly) { await removeSource(); }
        await copy(review.newPath, outputFiles, outputFolders); published = true;
        await this.verifyParents(root.handle, plan.parents);
        if (review.operation !== "copy" && !caseOnly) { await this.verify(plan); await removeSource(); }
        const leftovers = await this.cleanup(root.handle, stageFiles, stageFolders);
        if (leftovers.length) { throw new BrowserVaultError(500, "The adapter output was published, but staging cleanup failed. Inspect: " + leftovers.join(", ")); }
      } else if (review.operation === "remove" || review.operation === "rmdir") { await removeSource(); }
      if((review.operation==="remove"||review.operation==="rmdir"||(review.newPath&&review.operation!=="copy"&&review.path!==review.newPath))&&await lookup(root.handle,review.path)){
        const sameAlias=review.newPath&&review.path.toLowerCase()===review.newPath.toLowerCase();if(!sameAlias)conflict("An entry still exists at the removed adapter source.");
      }
      return { root: root.id, token: review.token, operation: review.operation as AdapterOperation, path: review.path, newPath: review.newPath, folder: review.folder };
    } catch (error) {
      if (published || changed.length) { throw new BrowserVaultError(500, "The adapter operation changed storage but could not fully acknowledge its outcome. Do not retry blindly. Changed: " + changed.join(", ") + ". Destination: " + (review.newPath ?? "none") + ". Staging copies were retained where possible. " + String(error)); }
      const leftovers = [...await this.cleanup(root.handle, outputFiles, outputFolders), ...await this.cleanup(root.handle, stageFiles, stageFolders)];
      // Only remove empty, still-owned parents, never recursively delete an externally changed directory.
      leftovers.push(...await this.cleanup(root.handle, [], createdParents));
      if (leftovers.length) { throw new BrowserVaultError(500, "The adapter operation failed and cleanup is incomplete. Inspect these preserved paths before retrying: " + leftovers.join(", ") + ". " + String(error)); }
      throw error;
    }
  }
}
