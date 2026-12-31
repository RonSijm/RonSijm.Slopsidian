import { BrowserVaultError, browserVaultPath, type SavedVaultHandle } from "./browser-vault";
import { encodeBinary } from "./binary";
import { TRASH_ITEM_LIMITS } from "./trash-recovery-model";
import type { VaultTrashItem, VaultTrashItemCopy, VaultTrashItemInspection, VaultTrashItemListing, VaultTrashFileVersion } from "./trash-recovery-contracts";

const BROWSER_TREE_BYTES = 128 * 1024 * 1024, LIFETIME = 10 * 60 * 1000;
interface Ticket { root: string; rootHandle: FileSystemDirectoryHandle; trash: FileSystemDirectoryHandle; handle: FileSystemHandle; entry: VaultTrashItem; at: number }
const missing = (error: unknown): boolean => error instanceof DOMException && error.name === "NotFoundError";
const changed = (text: string): never => { throw new BrowserVaultError(409, text + " Refresh vault trash and inspect it again."); };
async function digest(bytes: Uint8Array<ArrayBuffer>): Promise<string> { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(n => n.toString(16).padStart(2, "0")).join(""); }
const ordinal = (a: string, b: string): number => a < b ? -1 : a > b ? 1 : 0;

/** Local browser trash inspection/copy only. Directory restoration never falls back to copy/delete. */
export class BrowserTrashItems {
  private readonly tickets = new Map<string, Ticket>();
  clear(): void { this.tickets.clear(); }
  private prune(): void { const cutoff = Date.now() - LIFETIME; for (const [key, ticket] of this.tickets) if (ticket.at < cutoff) this.tickets.delete(key); while (this.tickets.size > 4096) this.tickets.delete(this.tickets.keys().next().value!); }
  async list(root: SavedVaultHandle): Promise<VaultTrashItemListing> {
    this.prune(); let trash: FileSystemDirectoryHandle;
    try { trash = await root.handle.getDirectoryHandle(".trash"); } catch (error) { if (missing(error)) return { root: root.id, entries: [], ignored: 0, canRestore: false, maxCopyBytes: TRASH_ITEM_LIMITS.copyBytes, maxReviewBytes: BROWSER_TREE_BYTES }; throw error; }
    const entries: VaultTrashItem[] = [], names = new Set<string>(); let count = 0, ignored = 0;
    for await (const [name, handle] of trash.entries()) {
      if (++count > TRASH_ITEM_LIMITS.listed) throw new BrowserVaultError(413, "Vault trash contains more than 4096 root entries; no entries were changed.");
      if (names.has(name.toLowerCase())) changed("Vault trash contains ambiguous names."); names.add(name.toLowerCase());
      try { if (browserVaultPath(name) !== name || name.includes("/")) throw new Error("Not a stored root name"); } catch { ignored++; continue; }
      let size: number | null = null, mtime: number | null = null;
      if (handle.kind === "file") { const file = await (handle as FileSystemFileHandle).getFile(); size = file.size; mtime = file.lastModified; if (size > BROWSER_TREE_BYTES) { ignored++; continue; } }
      if (entries.length >= TRASH_ITEM_LIMITS.roots) throw new BrowserVaultError(413, "Vault trash contains more than 500 listed files/folders; no entries were changed.");
      const entry: VaultTrashItem = { path: ".trash/" + name, name, kind: handle.kind === "file" ? "file" : "folder", size, mtime, token: crypto.randomUUID() };
      this.tickets.set(entry.token, { root: root.id, rootHandle: root.handle, trash, handle, entry, at: Date.now() }); entries.push(entry);
    }
    this.prune(); return { root: root.id, entries: entries.sort((a,b) => ordinal(a.name.toLowerCase(), b.name.toLowerCase()) || ordinal(a.name,b.name)), ignored, canRestore: false, maxCopyBytes: TRASH_ITEM_LIMITS.copyBytes, maxReviewBytes: BROWSER_TREE_BYTES };
  }
  private ticket(root: SavedVaultHandle, path: unknown, token: unknown): Ticket {
    this.prune(); const value = typeof token === "string" ? this.tickets.get(token) : null;
    if (!value || value.root !== root.id || value.entry.path !== path) return changed("The listed trash item is expired, foreign or replaced."); return value;
  }
  private async current(root: SavedVaultHandle, ticket: Ticket): Promise<FileSystemHandle> {
    if (this.tickets.get(ticket.entry.token) !== ticket || !await root.handle.isSameEntry(ticket.rootHandle) || !await (await root.handle.getDirectoryHandle(".trash")).isSameEntry(ticket.trash)) changed("The selected vault or trash folder changed.");
    const handle = ticket.entry.kind === "file" ? await ticket.trash.getFileHandle(ticket.entry.name) : await ticket.trash.getDirectoryHandle(ticket.entry.name);
    if (!await handle.isSameEntry(ticket.handle)) changed("The listed trash file or folder was replaced."); return handle;
  }
  async inspect(root: SavedVaultHandle, path: unknown, token: unknown): Promise<VaultTrashItemInspection> {
    const ticket = this.ticket(root, path, token), handle = await this.current(root, ticket), files: VaultTrashFileVersion[] = [], folders: string[] = [];
    const identities: { path: string; handle: FileSystemHandle; parent: FileSystemDirectoryHandle; name: string; size?: number; mtime?: number }[] = [];
    let bytes = 0, content: string | null = null, hasBom = false;
    const readFile = async (path: string, handle: FileSystemFileHandle, parent: FileSystemDirectoryHandle, name: string): Promise<void> => {
      const file = await handle.getFile();
      if (files.length >= TRASH_ITEM_LIMITS.files || bytes + file.size > BROWSER_TREE_BYTES) throw new BrowserVaultError(413, "Browser trash inspection supports at most 4096 files and 128 MiB of saved bytes.");
      if (ticket.entry.kind === "file" && (file.size !== ticket.entry.size || file.lastModified !== ticket.entry.mtime)) changed("The listed file changed.");
      const data = new Uint8Array(await file.arrayBuffer()); const version = await digest(data);
      if (data.length !== file.size) changed("The file size changed while inspecting.");
      files.push({ path, version, size: data.length }); bytes += data.length; identities.push({ path, handle, parent, name, size: file.size, mtime: file.lastModified });
      if (ticket.entry.kind === "file" && /\.md$/i.test(name) && data.length <= TRASH_ITEM_LIMITS.previewBytes) {
        try { content = new TextDecoder("utf-8", { fatal: true }).decode(data); hasBom = data[0] === 239 && data[1] === 187 && data[2] === 191; } catch { /* The raw file remains inspectable/copyable. */ }
      }
    };
    const directoryNames = new Map<FileSystemDirectoryHandle, string[]>();
    if (handle.kind === "file") await readFile(ticket.entry.path, handle as FileSystemFileHandle, ticket.trash, ticket.entry.name);
    else {
      const pending = [{ path: ticket.entry.path, handle: handle as FileSystemDirectoryHandle, ancestors: [root.handle, ticket.trash, handle] }];
      while (pending.length) {
        const node = pending.pop()!, names = new Set<string>(), exact: string[] = [];
        for await (const [name, child] of node.handle.entries()) {
          if (browserVaultPath(name) !== name || name.includes("/")) changed("The folder contains a hidden or invalid entry.");
          if (names.has(name.toLowerCase())) changed("The folder contains ambiguous names."); names.add(name.toLowerCase()); exact.push(name + "/" + child.kind);
          if (files.length + folders.length >= TRASH_ITEM_LIMITS.entries) throw new BrowserVaultError(413, "Trash inspection supports at most 16384 entries.");
          const path = node.path + "/" + name;
          if (child.kind === "file") await readFile(path, child as FileSystemFileHandle, node.handle, name);
          else {
            for (const ancestor of node.ancestors) if (await child.isSameEntry(ancestor)) changed("The trash tree contains a cyclic directory.");
            folders.push(path); identities.push({ path, handle: child, parent: node.handle, name }); pending.push({ path, handle: child as FileSystemDirectoryHandle, ancestors: [...node.ancestors, child] });
          }
        }
        directoryNames.set(node.handle, exact.sort(ordinal));
      }
    }
    for (const item of identities) {
      const current = item.handle.kind === "file" ? await item.parent.getFileHandle(item.name) : await item.parent.getDirectoryHandle(item.name);
      if (!await current.isSameEntry(item.handle)) changed("A descendant identity changed while inspecting.");
      if (current.kind === "file") { const file = await (current as FileSystemFileHandle).getFile(); if (file.size !== item.size || file.lastModified !== item.mtime) changed("Descendant bytes changed while inspecting."); }
    }
    for (const [directory, expected] of directoryNames) { const actual: string[] = []; for await (const [name, entry] of directory.entries()) actual.push(name + "/" + entry.kind); if (JSON.stringify(actual.sort(ordinal)) !== JSON.stringify(expected)) changed("The complete tree, including empty folders, changed while inspecting."); }
    await this.current(root, ticket); files.sort((a,b) => ordinal(a.path,b.path)); folders.sort(ordinal);
    const version = ticket.entry.kind === "file" ? files[0].version : await digest(new TextEncoder().encode(JSON.stringify({ files: files.map(f => [f.path.slice(ticket.entry.path.length), f.version, f.size]), folders: folders.map(p => p.slice(ticket.entry.path.length)) })));
    return { root: root.id, entry: ticket.entry, version, files, folders, content, hasBom };
  }
  async copy(root: SavedVaultHandle, path: unknown, token: unknown, version: unknown): Promise<VaultTrashItemCopy> {
    const ticket = this.ticket(root,path,token);
    if (ticket.entry.kind !== "file") throw new BrowserVaultError(400,"Download copy applies to a single file. Folder originals remain in trash.");
    if (ticket.entry.size! > TRASH_ITEM_LIMITS.copyBytes) throw new BrowserVaultError(413,"Exact file-copy downloads support up to 16 MiB.");
    const inspection = await this.inspect(root,path,token); if (inspection.version !== version) changed("The inspected file bytes changed before downloading.");
    const handle = await this.current(root,ticket) as FileSystemFileHandle, file = await handle.getFile();
    if (file.size !== ticket.entry.size || file.lastModified !== ticket.entry.mtime || file.size > TRASH_ITEM_LIMITS.copyBytes) changed("The copy source changed.");
    const bytes = await file.arrayBuffer(); if (bytes.byteLength !== file.size || await digest(new Uint8Array(bytes)) !== version) changed("The exact copy bytes changed.");
    const current = await this.current(root,ticket) as FileSystemFileHandle, observed = await current.getFile();
    if (observed.size !== file.size || observed.lastModified !== file.lastModified) changed("The copy source metadata changed while downloading.");
    return { root: root.id, entry: ticket.entry, version: inspection.version, base64: encodeBinary(bytes) };
  }
  refuseRestore(): never { throw new BrowserVaultError(501,"Direct trash restoration requires the Windows native host. Browser inspection and exact file-copy downloads keep every trash original intact."); }
}
