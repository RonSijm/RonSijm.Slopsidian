import { getBrowserHost, requestJson, type AdapterStat, type DeleteVaultFileResult, type FileEntry, type FileStat, type RenameVaultFileResult, type SystemTrashVaultFileResult, type SystemTrashVaultFolderResult, type TrashVaultFileResult, type VaultDocument, type VaultFileEdit, type VaultFileInfo, type VaultSnapshot } from "./contracts";
import { Events } from "./events";
import { AdapterStorage, type AdapterAcknowledgement } from "./adapter-storage";
import { getVaultSourceEpoch, configureVaultConfiguration } from "./contracts";
import { configurationDirectoryName } from "./config-directory";
import { adapterPathContains, adapterPathVisible, prepareAdapterOperation, validateAdapterOperation, type AdapterOperation, type AdapterOperationRequest, type AdapterOperationReview, type AdapterOperationResult, type AdapterOperationSession } from "./adapter-operations";
import { VaultResources } from "./vault-resources";
import { HostError } from "./contracts";
import { adapterFullPath, adapterFileUrl, readNativeLocalFile, makeNativeDirectory } from "./adapter-native";
import { decodeBinary, encodeBinary, MAX_BINARY_BYTES } from "./binary";
import { captureWriteOptions, type DataWriteOptions } from "./write-options";
import { reportError } from "./dom";
import { assertVaultWritable, TrashRestoreUnavailableError } from "./vault-io";
import type { TrashVaultFolderResult, VaultTrashEntry, VaultTrashListing, VaultTrashPreview, VaultTrashRestoreItem, VaultTrashRestoreReview, VaultTrashRestoreResult } from "./contracts";
import { EDITOR_DEFAULT_PREFERENCES } from "./editor-defaults";
import { EDITOR_OPTIONS } from "./editor-options";
import { EDITOR_INDENTATION } from "./editor-indentation";
import type { VaultTrashItem, VaultTrashItemListing, VaultTrashItemInspection, VaultTrashItemCopy, VaultTrashItemsReview, VaultTrashItemReviewItem, VaultTrashItemRestoreResult } from "./trash-recovery-contracts";
import { assertTrashItem, assertTrashItemListing, assertTrashItemInspection, assertTrashRestoreResult, TRASH_ITEM_LIMITS } from "./trash-recovery-model";

const configurationDefaults: Readonly<Record<string, unknown>> = Object.freeze({
  ...EDITOR_DEFAULT_PREFERENCES,
  ...EDITOR_OPTIONS,
  ...EDITOR_INDENTATION,
  newFileLocation: "root", newFileFolderPath: "/", openBehavior: "", newLinkFormat: "shortest", useMarkdownLinks: false, alwaysUpdateLinks: false, attachmentFolderPath: "/", showUnsupportedFiles: false, promptDelete: true, deleteUnlinkedAttachments: "ask", trashOption: "system", userIgnoreFilters: null, uriCallbacks: false,
});

export function normalizePath(path: string): string {
  if (typeof path !== "string") { throw new Error("A vault path must be text."); }
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(path)) { throw new Error("A vault path must be valid Unicode text."); }
  return path.replaceAll("\\", "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, "").replace(/[\u00a0\u202f]/g, " ").normalize("NFC") || "/";
}

export class TAbstractFile {
  parent: TFolder | null = null;
  name: string;

  constructor(readonly vault: Vault, public path: string) {
    this.name = path.split("/").at(-1) ?? "";
  }
}

export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
  isRoot(): boolean { return this.path === "/"; }
}

export class TFile extends TAbstractFile {
  basename: string;
  extension: string;
  stat: FileStat;

  constructor(vault: Vault, file: FileEntry) {
    super(vault, file.path);
    this.basename = file.basename;
    this.extension = file.extension;
    this.stat = file.stat;
  }
}

class VaultAdapter {
  constructor(protected readonly vault: Vault) {}
  private readonly storage = new AdapterStorage({
    current: () => ({ root: this.vault.rootPath, owner: this.vault.getAdapterOwner() }),
    writable: path => this.vault.assertWritable("adapter-write", path),
    changed: (path, document, created) => this.vault.acceptAdapterWrite(path, document, created),
    queue: (path, run) => this.vault.enqueueFileOperation(path, run),
    guard: path => { const file=this.vault.getFileByPath(path); return()=>{if(file&&(file.path!==path||this.vault.getFileByPath(path)!==file))throw new Error("The adapter file moved or its vault changed before writing.");}; },
  });
  private filePath(path: string, action: string): string {
    path=normalizePath(path);
    if(!this.vault.rootPath)throw new Error("Open a vault before accessing adapter files.");
    if(path==="/"||this.vault.getAbstractFileByPath(path) instanceof TFolder)throw new Error("Adapter."+action+" requires a file; a folder already exists at that path: "+path);
    return path;
  }
  getName(): string { return this.vault.getName(); }
  getResourcePath(path: string): string { return this.vault.resources.path(normalizePath(path)); }

  async read(path: string): Promise<string> {
    path=this.filePath(path,"read");
    if(this.vault.readOnly){
      if(path.split("/").some(segment=>segment.startsWith(".")))return this.storage.readText(path,true);
      const document=await this.vault.readDocument(path);return(document.hasBom?"\ufeff":"")+document.content;
    }
    return this.storage.readText(path);
  }

  async write(path: string, content: string, options?: DataWriteOptions): Promise<void> {
    path=this.filePath(path,"write");this.vault.assertWritable(this.vault.getFileByPath(path)?"modify":"create",path);await this.storage.writeText(path,content,options);
  }

  async exists(path: string, sensitive = false): Promise<boolean> {
    const owner=this.vault.getAdapterOwner();
    if (typeof sensitive !== "boolean") { throw new Error("The sensitive option must be Boolean."); }
    path = normalizePath(path);
    const stat=await this.stat(path);if(owner!==this.vault.getAdapterOwner())throw new Error("The selected vault changed while checking adapter existence.");
    if (stat === null) { return false; }
    if (!sensitive || path === "/") { return true; }
    let parent = "/";
    const parts = path.split("/");
    for (let index = 0; index < parts.length; index++) {
      let listing: { files: string[]; folders: string[] };
      try { listing = await this.list(parent); }
      catch (error) { if(owner!==this.vault.getAdapterOwner())throw new Error("The selected vault changed while checking adapter existence."); if (error instanceof HostError && error.status === 404) { return false; } throw error; }
      if(owner!==this.vault.getAdapterOwner())throw new Error("The selected vault changed while checking adapter existence.");
      const current = (parent === "/" ? "" : parent + "/") + parts[index];
      if (index === parts.length - 1) { return listing.files.includes(current) || listing.folders.includes(current); }
      if (!listing.folders.includes(current)) { return false; }
      parent = current;
    }
    return false;
  }

  async stat(path: string): Promise<AdapterStat | null> {
    const owner=this.vault.getAdapterOwner();
    const root = this.vault.rootPath;
    if (!root) { throw new Error("Open a vault before reading adapter metadata."); }
    const result = await requestJson<AdapterStat | null>("/api/adapter/stat?" + new URLSearchParams({ root, path: normalizePath(path) }));
    if (this.vault.rootPath !== root || owner!==this.vault.getAdapterOwner()) { throw new Error("The selected vault changed while reading adapter metadata."); }
    return result;
  }

  async list(path: string): Promise<{ files: string[]; folders: string[] }> {
    const owner=this.vault.getAdapterOwner();
    const root = this.vault.rootPath;
    if (!root) { throw new Error("Open a vault before listing adapter folders."); }
    const result = await requestJson<{ files: string[]; folders: string[] }>("/api/adapter/list?" + new URLSearchParams({ root, path: normalizePath(path) }));
    if (this.vault.rootPath !== root || owner!==this.vault.getAdapterOwner()) { throw new Error("The selected vault changed while listing adapter folders."); }
    return result;
  }

  async mkdir(path: string): Promise<void> {
    await this.vault.adapterOperation({operation:"mkdir",path:normalizePath(path)});
  }

  async readBinary(path: string): Promise<ArrayBuffer> {
    path=this.filePath(path,"readBinary");const file=this.vault.getFileByPath(path);
    return this.vault.readOnly&&file?this.vault.readBinary(file):this.storage.readBinary(path);
  }

  async writeBinary(path: string, data: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
    this.vault.assertWritable("write-binary",path);
    await this.storage.writeBinary(this.filePath(path,"writeBinary"),data,options);
  }

  async append(path: string, data: string, options?: DataWriteOptions): Promise<void> {
    path=this.filePath(path,"append");if(this.vault.getFileByPath(path))this.vault.assertWritable("process",path);await this.storage.appendText(path,data,options);
  }

  async appendBinary(path: string, data: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
    await this.storage.appendBinary(this.filePath(path,"appendBinary"),data,options);
  }

  async process(path: string, change: (content: string) => string, options?: DataWriteOptions): Promise<string> {
    path=this.filePath(path,"process");if(this.vault.getFileByPath(path))this.vault.assertWritable("process",path);return this.storage.process(path,change,options);
  }

  async remove(path: string): Promise<void> {
    await this.vault.adapterOperation({operation:"remove",path:normalizePath(path)});
  }

  async trashSystem(path: string): Promise<boolean> {
    path=normalizePath(path);validateAdapterOperation({operation:"trash-system",path});this.vault.assertWritable("trash",path);
    if (!this.vault.supportsSystemTrash) { if(await this.stat(path)===null)throw new Error("The requested adapter entry does not exist: "+path);return false; }
    await this.vault.adapterOperation({operation:"trash-system",path});
    return true;
  }

  async trashLocal(path: string): Promise<void> {
    await this.vault.adapterOperation({operation:"trash-local",path:normalizePath(path)});
  }

  async rmdir(path: string, recursive: boolean): Promise<void> {
    await this.vault.adapterOperation({operation:"rmdir",path:normalizePath(path),recursive});
  }

  async rename(from: string, to: string): Promise<void> {
    await this.vault.adapterOperation({operation:"rename",path:normalizePath(from),newPath:normalizePath(to)});
  }

  async copy(from: string, to: string): Promise<void> {
    await this.vault.adapterOperation({operation:"copy",path:normalizePath(from),newPath:normalizePath(to)});
  }
}

export interface FolderManifestEntry { path: string; version: string }
export interface VaultFolderMove { oldPath: string; newPath: string }
export interface RenameVaultFolderResult { snapshot: VaultSnapshot; oldPath: string; newPath: string; documents: VaultDocument[]; files: VaultFolderMove[] }
export interface DeleteVaultFolderResult { snapshot: VaultSnapshot; path: string; deletedFiles: string[]; deletedFolders: string[] }
export const FOLDER_OPERATION_FILE_LIMIT = 4096;

export class FileSystemAdapter extends VaultAdapter {
  static readLocalFile(path: string): Promise<ArrayBuffer> { return readNativeLocalFile(path); }
  static mkdir(path: string): Promise<void> { return makeNativeDirectory(path); }
  getFullPath(path: string): string { return adapterFullPath(this.getBasePath(), normalizePath(path)); }
  getFilePath(path: string): string { return adapterFileUrl(this.getFullPath(path)); }
  getBasePath(): string {
    if (this.vault.readOnly) throw new Error("A GitHub vault has no local filesystem path.");
    if (!this.vault.rootPath) {
      throw new Error("Open a vault first.");
    }
    return this.vault.rootPath;
  }
}

class BrowserAdapter extends VaultAdapter {}

interface FileManagement {
  adapterOperation?(request: AdapterOperationRequest): Promise<void>;
  renameFile(file: TAbstractFile, path: string, updateLinks?: boolean): Promise<void>;
  trashFile(file: TAbstractFile, system?: boolean): Promise<void>;
  deleteFile(file: TAbstractFile): Promise<void>;
  createFolder(path: string): Promise<TFolder>;
}
export interface AdapterNamespaceChanges {
  renamed: { file:TAbstractFile; oldPath:string }[];
  removed: TAbstractFile[];
  created: TAbstractFile[];
}

export class Vault extends Events {
  static recurseChildren(folder: TFolder, callback: (file: TAbstractFile) => unknown): void {
    if (!(folder instanceof TFolder) || typeof callback !== "function") { throw new Error("Vault traversal requires a folder and callback."); }
    for (const child of [...folder.children]) {
      callback(child);
      if (child instanceof TFolder) { Vault.recurseChildren(child, callback); }
    }
  }

  readonly adapter = getBrowserHost() ? new BrowserAdapter(this) : new FileSystemAdapter(this);
  readonly resources = new VaultResources(() => ({ root: this.rootPath, owner: this.root, readOnly: this.readOnly }));
  private configDirectory = ".obsidian";
  get configDir(): string { return this.configDirectory; }
  private configurationSelection: string | null = null;
  get configurationOwner(): string | null { return this.configurationSelection; }
  rootPath: string | null = null;
  readOnly = false;
  lazy = false;
  indexComplete = false;
  assertWritable(operation = "write", path?: string): void { assertVaultWritable(this.readOnly, operation, path); }
  private name = "";
  private readonly files = new Map<string, TAbstractFile>();
  private readonly notifications = new Map<string, { kind: "create" | "modify"; version?: string; mtime: number; size: number }>();
  private readonly createdFolders = new WeakSet<TFolder>();
  private readonly processing = new Map<string, Promise<unknown>>();
  private root = new TFolder(this, "/");
  private adapterOwner = {};
  private adapterSourceEpoch = getVaultSourceEpoch();
  getAdapterOwner(): object { const epoch=getVaultSourceEpoch();if(epoch!==this.adapterSourceEpoch){this.adapterSourceEpoch=epoch;this.adapterOwner={};}return this.adapterOwner; }
  beginSelection(): void { this.adapterOwner={};this.resources.suspend(); }

  constructor(private readonly onFilesChanged: () => Promise<void>, private readonly fileManager?: FileManagement, private readonly readConfiguration?: (key: string) => unknown, private readonly writeConfiguration?: (key: string, value: unknown) => Promise<void>, private readonly adapterChanged?: (root: string, path: string) => Promise<void>) {
    super();
    this.files.set("", this.root);
  }

  async acceptAdapterWrite(path: string, document: AdapterAcknowledgement, _created: boolean): Promise<void> {
    if (document.root !== this.rootPath) { throw new Error("The adapter write belongs to a previous vault."); }
    if (!path.split("/").some(segment => segment.startsWith("."))) {
      const known = this.getFileByPath(path), prior = this.notifications.get(path);
      await this.refresh();
      if (document.root !== this.rootPath) { throw new Error("The selected vault changed after saving the adapter file."); }
      const file = this.getFileByPath(path);
      if (!file) { throw new Error("The saved adapter file is absent from the returned inventory."); }
      this.notifyFileChanged(known ? "modify" : "create", file, document.version, prior === this.notifications.get(path));
    }
    await this.adapterChanged?.(document.root, path);
  }

  async adapterOperation(request: AdapterOperationRequest): Promise<void> {
    validateAdapterOperation(request);this.assertWritable(this.adapterOperationName(request.operation),request.newPath??request.path);
    const hiddenOnly=!adapterPathVisible(request.path)&&(!request.newPath||!adapterPathVisible(request.newPath));
    if(!hiddenOnly&&this.fileManager?.adapterOperation)return this.fileManager.adapterOperation(request);
    const operation=await this.prepareAdapterOperation(request),result=await operation.commit();
    try{const changes=this.acceptAdapterNamespace(operation.review,result);await this.refreshAdapterConfiguration(operation.review);operation.current();this.publishAdapterChanges(changes,operation.review);await this.onFilesChanged();operation.current();}
    catch(error){throw new Error("Adapter storage changed, but its inventory, configuration or event update failed. Inspect source and destination before retrying: "+request.path,{cause:error});}
  }
  private adapterOperationName(operation:AdapterOperation):string{return operation==="remove"||operation==="rmdir"?"delete":operation.startsWith("trash-")?"trash":operation;}
  prepareAdapterOperation(request:AdapterOperationRequest):Promise<AdapterOperationSession>{
    const root=this.rootPath,owner=this.getAdapterOwner();
    if(!root)throw new Error("Open a vault before changing adapter paths.");
    const current=():void=>{if(this.rootPath!==root||this.getAdapterOwner()!==owner)throw new Error("The selected vault changed during the adapter operation.");this.assertWritable(this.adapterOperationName(request.operation),request.newPath??request.path);};
    return prepareAdapterOperation(root,request,current);
  }
  adapterSourceEntries(review:AdapterOperationReview):TAbstractFile[]{
    const source=this.getAbstractFileByPath(review.path)??(!getBrowserHost()?this.getAbstractFileByPathInsensitive(review.path):null),path=source?.path??review.path;
    return this.getAllLoadedFiles().filter(entry=>entry.path!=="/"&&adapterPathContains(path,entry.path));
  }
  acceptAdapterNamespace(review:AdapterOperationReview,result:AdapterOperationResult):AdapterNamespaceChanges{
    const previous=this.getAllLoadedFiles(),before=new Set(previous),moves:{file:TAbstractFile;oldPath:string;newPath:string}[]=[];
    const targetPath=(path:string,folder:boolean):string=>{
      const candidates=folder?result.snapshot.folders??[]:result.snapshot.files.map(entry=>entry.path);
      if(candidates.includes(path))return path;
      const aliases=candidates.filter(candidate=>candidate.toLowerCase()===path.toLowerCase());
      if(aliases.length!==1)throw new Error("The acknowledged adapter target is missing or ambiguous in its inventory: "+path);
      return aliases[0];
    };
    if(review.operation==="rename"&&review.newPath&&review.newPath!==review.path){
      const entries=this.adapterSourceEntries(review),source=entries.find(entry=>entry.path.toLowerCase()===review.path.toLowerCase())?.path??review.path;
      for(const entry of entries){const target=review.newPath+entry.path.slice(source.length);if(adapterPathVisible(target))moves.push({file:entry,oldPath:entry.path,newPath:targetPath(target,entry instanceof TFolder)});}
      for(const move of moves)this.files.delete(move.oldPath);
      for(const move of moves){move.file.path=move.newPath;move.file.name=move.file.path.split("/").at(-1)!;this.files.set(move.file.path,move.file);const notice=this.notifications.get(move.oldPath);if(notice){this.notifications.delete(move.oldPath);this.notifications.set(move.file.path,notice);}}
    }
    this.setSnapshot(result.snapshot);const current=this.getAllLoadedFiles(),after=new Set(current);
    return {renamed:moves.filter(move=>after.has(move.file)),removed:previous.filter(entry=>!after.has(entry)).sort((a,b)=>b.path.length-a.path.length),created:current.filter(entry=>!before.has(entry)).sort((a,b)=>a.path.length-b.path.length)};
  }
  async refreshAdapterConfiguration(review:AdapterOperationReview):Promise<void>{
    const paths=new Set<string>();
    if(review.operation!=="copy")paths.add(review.path);if(review.newPath)paths.add(review.newPath);
    for(const file of review.files){if(review.operation!=="copy")paths.add(file.path);if(review.newPath)paths.add(review.newPath+file.path.slice(review.path.length));}
    const errors:unknown[]=[];for(const path of paths){try{await this.adapterChanged?.(review.root,path);}catch(error){errors.push(error)}}
    if(errors.length)throw new AggregateError(errors,"Adapter storage changed, but affected configuration could not be refreshed.");
  }
  publishAdapterChanges(changes:AdapterNamespaceChanges,review:AdapterOperationReview):void{
    for(const entry of changes.removed)this.trigger("delete",entry);
    for(const move of changes.renamed)this.trigger("rename",move.file,move.oldPath);
    for(const entry of changes.created){if(entry instanceof TFolder)this.notifyFolderCreated(entry);else if(entry instanceof TFile){const original=review.files.find(file=>review.newPath+file.path.slice(review.path.length)===entry.path);this.notifyFileChanged("create",entry,original?.version);}}
  }
  async notifyAdapterInventory():Promise<void>{await this.onFilesChanged();}

  setSnapshot(snapshot: VaultSnapshot, options: { select?: boolean } = {}): void {
    const configDir = configurationDirectoryName(snapshot.configDir ?? ".obsidian");
    if (snapshot.configurationOwner === null ? snapshot.root !== null : snapshot.configurationOwner !== undefined && (typeof snapshot.configurationOwner !== "string" || !snapshot.configurationOwner)) { throw new Error("The vault returned an invalid configuration selection."); }
    const configurationOwner = snapshot.configurationOwner ?? null;
    if (!options.select && this.rootPath !== null && this.rootPath === snapshot.root && (configDir !== this.configDir || configurationOwner !== this.configurationOwner)) {
      throw new Error("This vault's configuration selection changed. Reload the vault before adopting its new inventory.");
    }
    const previous = this.files;
    const entries = new Map<string, TAbstractFile>();
    const sameVault = this.rootPath === snapshot.root && this.configDir === configDir && this.configurationOwner === configurationOwner;
    if (!sameVault) {
      this.notifications.clear();
      this.adapterOwner={};
    }
    this.rootPath = snapshot.root;
    this.configDirectory = configDir;
    this.configurationSelection = configurationOwner;
    configureVaultConfiguration(snapshot.root, configurationOwner ?? undefined);
    this.readOnly = snapshot.readOnly === true;
    this.lazy = snapshot.lazy === true;
    this.indexComplete = snapshot.indexComplete === true;
    this.name = snapshot.name;
    this.root = sameVault ? this.root : new TFolder(this, "/");
    this.root.children = [];
    entries.set("", this.root);

    const folder = (path: string): TFolder => {
      const known = entries.get(path);
      if (known instanceof TFolder) {
        return known;
      }
      const prior = previous.get(path);
      const result = sameVault && prior instanceof TFolder ? prior : new TFolder(this, path);
      result.children = [];
      const parent = folder(path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
      result.parent = parent;
      parent.children.push(result);
      entries.set(path, result);
      return result;
    };
    for (const path of snapshot.folders ?? []) {
      folder(path);
    }
    for (const file of snapshot.files) {
      const prior = previous.get(file.path);
      const result = sameVault && prior instanceof TFile ? prior : new TFile(this, file);
      result.name = file.name;
      result.basename = file.basename;
      result.extension = file.extension;
      result.stat = file.stat;
      const parent = folder(file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "");
      result.parent = parent;
      parent.children.push(result);
      entries.set(file.path, result);
    }
    this.files.clear();
    for (const [path, file] of entries) {
      this.files.set(path, file);
    }
    for (const path of this.notifications.keys()) {
      if (!(entries.get(path) instanceof TFile)) {
        this.notifications.delete(path);
      }
    }
    this.trigger("snapshot-changed");
  }

  getName(): string { return this.name; }
  getResourcePath(file: TFile): string {
    if (!(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) { throw new Error("The resource file no longer belongs to this vault."); }
    return this.adapter.getResourcePath(file.path);
  }
  getConfig(key: string): unknown {
    if (typeof key !== "string") { throw new Error("A configuration key must be text."); }
    if (!this.rootPath || !this.readConfiguration) { throw new Error("Open a vault with application configuration before reading its settings."); }
    const value = this.readConfiguration(key);
    return value === undefined && Object.hasOwn(configurationDefaults, key) ? configurationDefaults[key] : value;
  }
  /** Slopsidian extension, not the synchronous private Obsidian setter: validated, versioned and awaited. */
  async setConfigAsync(key: string, value: unknown): Promise<void> {
    if (typeof key !== "string") { throw new Error("A configuration key must be text."); }
    if (!this.rootPath || !this.writeConfiguration) { throw new Error("Open a writable vault with application configuration before changing its settings."); }
    await this.writeConfiguration(key, value);
  }
  getRoot(): TFolder { return this.root; }
  getAllLoadedFiles(): TAbstractFile[] { return [...this.files.values()]; }
  getFiles(): TFile[] { return [...this.files.values()].filter(file => file instanceof TFile); }
  getMarkdownFiles(): TFile[] { return this.getFiles().filter(file => file.extension.toLowerCase() === "md"); }
  getAbstractFileByPath(path: string): TAbstractFile | null {
    const normalized = path.replaceAll("\\", "/");
    return this.files.get(normalized === "/" ? "" : normalized) ?? null;
  }
  getFileByPath(path: string): TFile | null { const file = this.getAbstractFileByPath(path); return file instanceof TFile ? file : null; }
  getFolderByPath(path: string): TFolder | null { const file = this.getAbstractFileByPath(path); return file instanceof TFolder ? file : null; }

  getAbstractFileByPathInsensitive(path: string): TAbstractFile | null {
    const normalized = (path.replaceAll("\\", "/") || "/").toLowerCase();
    const matches = [...this.files.values()].filter(file => file.path.toLowerCase() === normalized);
    if (matches.length > 1) { throw new Error(`The vault path is ambiguous by case: ${path}`); }
    return matches[0] ?? null;
  }

  getAvailablePath(prefix: string, extension = ""): string {
    const base = prefix.replaceAll("\\", "/");
    if (!base || base.split("/").some(part => !part || part === "." || part === "..") || /[<>:"|?*\u0000-\u001f]/.test(base) || /[\\/:<>".|?*\u0000-\u001f]/.test(extension)) {
      throw new Error("Choose a valid vault-relative file prefix and extension.");
    }
    const suffix = extension ? "." + extension : "";
    let candidate = base + suffix;
    for (let index = 1; this.getAbstractFileByPathInsensitive(candidate); index++) { candidate = `${base} ${index}${suffix}`; }
    return candidate;
  }

  /** Copy stored bytes without saving or replacing any live source editor. */
  async copy<T extends TAbstractFile>(file: T, newPath: string, acknowledged?: (copied: T) => void,
    review?: { version?: string; manifest?: readonly FolderManifestEntry[]; folders?: readonly string[] }): Promise<T> {
    this.assertWritable("copy", newPath);
    const root = this.rootPath, adapter = this.adapter, vaultRoot = this.getRoot(), path = file?.path;
    if (!root || !(file instanceof TFile || file instanceof TFolder) || file instanceof TFolder && file.isRoot()
      || file.vault !== this || this.getAbstractFileByPath(path) !== file) { throw new Error("Copy a current non-root file or folder in the selected vault."); }
    if (typeof newPath !== "string" || !newPath || /^[\\/]|^[A-Za-z]:/.test(newPath)) { throw new Error("Choose a relative vault path for the copy."); }
    const destination = newPath.replaceAll("\\", "/"), folder = file instanceof TFolder;
    const prior = new Map(this.notifications);
    const result = await requestJson<{ snapshot: VaultSnapshot; sourcePath: string; path: string; folder: boolean; files: string[]; folders: string[] }>("/api/files/copy", "POST", {
      root, path, newPath: destination, kind: folder ? "folder" : "file", version: review?.version, manifest: review?.manifest, folders: review?.folders,
    });
    const current = (): boolean => this.rootPath === root && !this.readOnly && this.adapter === adapter && this.getRoot() === vaultRoot && file.path === path && this.getAbstractFileByPath(path) === file;
    try {
      if (!current()
        || result.snapshot.root !== root || result.sourcePath !== path || result.path !== destination || result.folder !== folder
        || !Array.isArray(result.files) || !Array.isArray(result.folders)
        || result.files.some(entry => typeof entry !== "string" || (folder ? !entry.startsWith(destination + "/") : entry !== destination))
        || result.folders.some(entry => typeof entry !== "string" || !folder || entry !== destination && !entry.startsWith(destination + "/"))
        || !folder && result.files.length !== 1 || folder && !result.folders.includes(destination)) { throw new Error("The original vault/source or returned inventory changed."); }
      this.setSnapshot(result.snapshot);
      const copied = this.getAbstractFileByPath(destination);
      const requireCurrent = (): void => {
        if (!current() || !copied || this.getAbstractFileByPath(destination) !== copied) { throw new Error("The original copy owner changed during its workspace update."); }
      };
      requireCurrent();
      if (folder ? !(copied instanceof TFolder) : !(copied instanceof TFile)) { throw new Error("The returned copy has a different entry kind."); }
      acknowledged?.(copied as T);
      const folders = [...result.folders].sort((a, b) => a.split("/").length - b.split("/").length).map(path => this.getFolderByPath(path));
      const files = result.files.map(path => this.getFileByPath(path));
      for (const created of folders) {
        requireCurrent();
        if (!created || this.getFolderByPath(created.path) !== created) { throw new Error("A copied folder changed before its create event."); }
        this.notifyFolderCreated(created);
      }
      for (const created of files) {
        requireCurrent();
        if (!created || this.getFileByPath(created.path) !== created) { throw new Error("A copied file changed before its create event."); }
        this.notifyFileChanged("create", created, undefined, this.notifications.get(created.path) === prior.get(created.path));
      }
      requireCurrent();
      await this.onFilesChanged();
      requireCurrent();
      return copied as T;
    } catch (error) {
      throw new Error(`The copy was created at '${destination}', but its workspace update failed. No automatic removal was attempted; refresh the original vault to check the copy.`, { cause: error });
    }
  }

  async rename(file: TAbstractFile, path: string): Promise<void> {
    this.assertWritable("rename", file.path);
    if (!this.fileManager) { return Promise.reject(new Error("No workspace file manager is attached to this vault.")); }
    return this.fileManager.renameFile(file, path, false);
  }

  get supportsSystemTrash(): boolean { return !this.readOnly && !getBrowserHost(); }
  get supportsTrashRestore(): boolean { return !this.readOnly && !getBrowserHost(); }

  async trash(file: TAbstractFile, system: boolean): Promise<void> {
    this.assertWritable("trash", file.path);
    if (!this.fileManager) { return Promise.reject(new Error("No workspace file manager is attached to this vault.")); }
    return this.fileManager.trashFile(file, system === true);
  }

  async delete(file: TAbstractFile, force = false): Promise<void> {
    this.assertWritable("delete", file.path);
    if (typeof force !== "boolean") { return Promise.reject(new Error("The force option must be Boolean.")); }
    if (!this.fileManager) { return Promise.reject(new Error("No workspace file manager is attached to this vault.")); }
    return this.fileManager.deleteFile(file);
  }

  folderFiles(folder: TFolder): TFile[] {
    const files: TFile[] = [];
    Vault.recurseChildren(folder, child => { if (child instanceof TFile) { files.push(child); } });
    return files;
  }

  async folderManifest(folder: TFolder): Promise<FolderManifestEntry[]> {
    const files = this.folderFiles(folder);
    if (files.length > FOLDER_OPERATION_FILE_LIMIT) { throw new Error(`Folder operations support at most ${FOLDER_OPERATION_FILE_LIMIT} files; this folder has ${files.length}. Nothing was changed.`); }
    const manifest: FolderManifestEntry[] = [];
    for (let index = 0; index < files.length; index += 16) {
      const chunk = await Promise.all(files.slice(index, index + 16).map(async file => ({ path: file.path, version: (await this.getFileInfo(file)).version })));
      manifest.push(...chunk);
    }
    return manifest;
  }

  async moveFolder(folder: TFolder, path: string, manifest: readonly FolderManifestEntry[], edits: readonly VaultFileEdit[], folders?: readonly string[]): Promise<RenameVaultFolderResult> {
    this.assertWritable("rename", folder.path);
    const root = this.rootPath;
    const oldPath = folder.path;
    if (!root || folder.vault !== this || folder.isRoot() || this.files.get(oldPath) !== folder) { throw new Error("The folder is not in the selected vault or is the vault root."); }
    const result = await requestJson<RenameVaultFolderResult>("/api/files/folders/rename", "POST", { root, path: oldPath, newPath: path, manifest, edits, folders });
    if (this.rootPath !== root || result.snapshot.root !== root) { throw new Error("The folder moved in the previous vault, but the selected vault changed before its workspace could update."); }
    const target = result.snapshot.folders?.find(entry => entry.toLowerCase() === result.newPath.toLowerCase());
    if (result.oldPath !== oldPath || result.newPath.toLowerCase() !== path.toLowerCase() || !target || result.snapshot.folders?.some(entry => entry === oldPath && oldPath.toLowerCase() !== path.toLowerCase())) {
      throw new Error("The moved folder is missing from the host's returned inventory.");
    }
    const descendants: TAbstractFile[] = [folder];
    Vault.recurseChildren(folder, child => descendants.push(child));
    for (const entry of descendants) { this.files.delete(entry.path); }
    for (const entry of descendants) {
      const previous = entry.path;
      entry.path = target + previous.slice(oldPath.length);
      entry.name = entry.path.split("/").at(-1) ?? "";
      this.files.set(entry.path, entry);
      const notice = this.notifications.get(previous);
      if (notice) { this.notifications.delete(previous); this.notifications.set(entry.path, notice); }
    }
    this.setSnapshot(result.snapshot);
    return {
      ...result, newPath: target,
      documents: result.documents.map(document => {
        const documentPath = document.file.path.toLowerCase().startsWith(oldPath.toLowerCase() + "/") ? target + document.file.path.slice(oldPath.length) : document.file.path;
        const entry = result.snapshot.files.find(entry => entry.path.toLowerCase() === documentPath.toLowerCase());
        if (!entry) { throw new Error("An edited document is missing from the moved folder's inventory."); }
        return { ...document, file: entry };
      }),
    };
  }

  async trashFolder(folder: TFolder, manifest: readonly FolderManifestEntry[], folders: readonly string[]): Promise<TrashVaultFolderResult> {
    this.assertWritable("trash", folder.path);
    const root = this.rootPath,path = folder.path;
    if (!root || folder.vault !== this || folder.isRoot() || this.files.get(path) !== folder) { throw new Error("The folder is not in the selected vault or is the vault root; the root cannot be moved to trash."); }
    const result = await requestJson<TrashVaultFolderResult>("/api/files/folders/trash", "POST", {root,path,manifest,folders});
    if (this.rootPath !== root || result.snapshot.root !== root) { throw new Error("The folder moved to trash in the previous vault, but the selected vault changed before its workspace could update."); }
    if (result.path !== path || !result.trashPath?.startsWith(".trash/") || result.snapshot.folders?.some(entry=>entry===path||entry.startsWith(path+"/"))
      || result.snapshot.files.some(entry=>entry.path.startsWith(path+"/"))) { throw new Error("The host did not confirm the trashed folder's absence and stored trash path. Inspect both locations before retrying."); }
    this.setSnapshot(result.snapshot);return result;
  }

  async deleteFolder(folder: TFolder, manifest: readonly FolderManifestEntry[], folders?: readonly string[]): Promise<DeleteVaultFolderResult> {
    this.assertWritable("delete", folder.path);
    const root = this.rootPath;
    const path = folder.path;
    if (!root || folder.vault !== this || folder.isRoot() || this.files.get(path) !== folder) { throw new Error("The folder is not in the selected vault or is the vault root; the root cannot be deleted."); }
    const result = await requestJson<DeleteVaultFolderResult>("/api/files/folders/delete", "POST", { root, path, manifest, folders });
    if (this.rootPath !== root || result.snapshot.root !== root) { throw new Error("The folder was permanently deleted in the previous vault, but the selected vault changed before its workspace could update."); }
    if (result.path !== path || result.snapshot.folders?.includes(path) || result.snapshot.files.some(entry => entry.path.startsWith(path + "/"))) { throw new Error("The host did not confirm the permanently deleted folder's absence."); }
    this.setSnapshot(result.snapshot);
    return result;
  }

  async systemTrashFolder(folder: TFolder, manifest: readonly FolderManifestEntry[], folders?: readonly string[]): Promise<SystemTrashVaultFolderResult> {
    this.assertWritable("system-trash", folder.path);
    const root = this.rootPath;
    const path = folder.path;
    if (!root || folder.vault !== this || folder.isRoot() || this.files.get(path) !== folder) { throw new Error("The folder is not in the selected vault or is the vault root; the root cannot be moved to the Recycle Bin."); }
    const result = await requestJson<SystemTrashVaultFolderResult>("/api/files/folders/system-trash", "POST", { root, path, manifest, folders });
    if (this.rootPath !== root || result.snapshot.root !== root) { throw new Error("The folder moved to the system Recycle Bin in the previous vault, but the selected vault changed before its workspace could update."); }
    if (result.path !== path || result.snapshot.folders?.includes(path) || result.snapshot.files.some(entry => entry.path.startsWith(path + "/"))) { throw new Error("The host did not confirm the system-trashed folder's absence."); }
    this.setSnapshot(result.snapshot);
    return result;
  }

  async createFolder(path: string): Promise<TFolder> {
    this.assertWritable("mkdir", path);
    if (!this.fileManager) { return Promise.reject(new Error("No workspace file manager is attached to this vault.")); }
    return this.fileManager.createFolder(path);
  }

  async getFileInfo(file: TFile): Promise<VaultFileInfo> {
    const root = this.rootPath,owner=this.getAdapterOwner();
    if (!root || file.vault !== this || this.files.get(file.path) !== file) { throw new Error("The file is not in the selected vault."); }
    const result = await requestJson<VaultFileInfo>(`/api/files/info?root=${encodeURIComponent(root)}&path=${encodeURIComponent(file.path)}`);
    if (this.rootPath !== root || owner!==this.getAdapterOwner() || result.root !== root || this.files.get(file.path) !== file) { throw new Error("The selected vault or file changed while reading its version."); }
    return result;
  }

  async listTrashItems(): Promise<VaultTrashItemListing> {
    this.assertWritable("browse-local-trash-items"); const root = this.rootPath;
    if (!root) throw new Error("Open a local vault before browsing its trash.");
    const result = await requestJson<VaultTrashItemListing>("/api/files/trash/items/list?" + new URLSearchParams({ root }));
    if (this.rootPath !== root) throw new Error("The selected vault changed while listing trash.");
    assertTrashItemListing(result, root); return result;
  }
  async inspectTrashItem(entry: VaultTrashItem): Promise<VaultTrashItemInspection> {
    this.assertWritable("inspect-local-trash-item", entry?.path); assertTrashItem(entry); const root = this.rootPath;
    if (!root) throw new Error("Open a local vault before inspecting trash.");
    const result = await requestJson<VaultTrashItemInspection>("/api/files/trash/items/inspect?" + new URLSearchParams({ root, path: entry.path, token: entry.token }));
    this.assertWritable("inspect-local-trash-item", entry.path);
    if (this.rootPath !== root) throw new Error("The selected vault changed while inspecting trash.");
    assertTrashItemInspection(result, root, entry); return result;
  }
  async readTrashItemCopy(inspection: VaultTrashItemInspection): Promise<Uint8Array<ArrayBuffer>> {
    this.assertWritable("download-trash-item-copy", inspection?.entry?.path); const root = this.rootPath;
    if (!root) throw new Error("Open a local vault before downloading trash.");
    assertTrashItemInspection(inspection, root, inspection.entry);
    if (inspection.entry.kind !== "file" || inspection.entry.size! > TRASH_ITEM_LIMITS.copyBytes) throw new Error("Download copy supports individual files up to 16 MiB; every original remains in trash.");
    const result = await requestJson<VaultTrashItemCopy>("/api/files/trash/items/copy?" + new URLSearchParams({ root, path: inspection.entry.path, token: inspection.entry.token, version: inspection.version }));
    this.assertWritable("download-trash-item-copy", inspection.entry.path);
    if (this.rootPath !== root || result.root !== root || result.entry?.path !== inspection.entry.path || result.entry?.token !== inspection.entry.token || result.entry?.kind !== "file" || result.entry?.size !== inspection.entry.size || result.version !== inspection.version) throw new Error("The checked copy belongs to a different file or vault.");
    const bytes = decodeBinary(result.base64), version = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(n => n.toString(16).padStart(2, "0")).join("");
    this.assertWritable("download-trash-item-copy", inspection.entry.path);
    if (this.rootPath !== root || version !== inspection.version || bytes.length !== inspection.entry.size) throw new Error("The exact copied bytes could not be verified; no download was issued.");
    return bytes;
  }
  async reviewTrashItems(entries: readonly VaultTrashItem[], folder: TFolder): Promise<VaultTrashItemsReview> {
    this.assertWritable("review-trash-items");
    if (!this.supportsTrashRestore) throw new TrashRestoreUnavailableError();
    const root = this.rootPath;
    if (!root || folder.vault !== this || this.getFolderByPath(folder.path) !== folder || !entries.length || entries.length > TRASH_ITEM_LIMITS.selection || new Set(entries.map(e => e.path.toLowerCase())).size !== entries.length) throw new Error("Select 1–20 current trash roots and an existing destination folder.");
    entries.forEach(assertTrashItem);
    const result = await requestJson<VaultTrashItemsReview>("/api/files/trash/items/review", "POST", { root, folder: folder.path, entries: entries.map(entry => ({ path: entry.path, token: entry.token })) });
    if (this.rootPath !== root || result.root !== root || result.folder !== folder.path || typeof result.token !== "string" || !result.token || !Array.isArray(result.items) || result.items.length !== entries.length) throw new Error("The trash review belongs to a different selection or vault.");
    for (const [index, item] of result.items.entries()) {
      const entry = entries[index], target = (folder.isRoot() ? "" : folder.path + "/") + entry.name;
      if (item.trashPath !== entry.path || item.newPath !== target || item.kind !== entry.kind) throw new Error("The reviewed destination changed. Review all items again.");
      assertTrashItemInspection({ root, entry, version: item.version, files: item.files, folders: item.folders, content: null, hasBom: false }, root, entry);
    }
    return result;
  }
  async restoreTrashItem(review: VaultTrashItemsReview, item: VaultTrashItemReviewItem, acknowledged?: (file: TAbstractFile) => void): Promise<VaultTrashItemRestoreResult> {
    this.assertWritable("restore-trash-item", item?.newPath);
    if (!this.supportsTrashRestore) throw new TrashRestoreUnavailableError();
    const root = this.rootPath;
    if (!root || review.root !== root || !review.items.some(i => i === item || i.trashPath === item.trashPath && i.newPath === item.newPath && i.kind === item.kind && i.version === item.version && JSON.stringify(i.files) === JSON.stringify(item.files) && JSON.stringify(i.folders) === JSON.stringify(item.folders))) throw new Error("The restore review no longer belongs to this item or vault.");
    const result = await requestJson<VaultTrashItemRestoreResult>("/api/files/trash/items/restore", "POST", { root, token: review.token, path: item.trashPath });
    if (this.rootPath !== root) throw new Error("The item was restored in the previous vault. Inspect both locations before retrying.");
    assertTrashRestoreResult(result, root, item); this.setSnapshot(result.snapshot);
    const restored = this.getAbstractFileByPath(item.newPath); if (!restored) throw new Error("The acknowledged restored item is missing from the current inventory. Inspect both locations.");
    acknowledged?.(restored);
    for (const path of (restored instanceof TFolder ? [item.newPath, ...result.folders] : []).sort((a,b) => a.split("/").length - b.split("/").length)) {
      const folder = this.getFolderByPath(path); if (!folder) throw new Error("An acknowledged restored folder is missing from the inventory."); this.notifyFolderCreated(folder);
    }
    for (const entry of result.files) { const file = this.getFileByPath(entry.path); if (!file) throw new Error("An acknowledged restored file is missing from the inventory."); this.notifyFileChanged("create", file, entry.version, true); }
    await this.onFilesChanged(); return result;
  }

  async listTrash(): Promise<VaultTrashListing> {
    this.assertWritable("browse-local-trash"); const root = this.rootPath;
    if (!root) { throw new Error("Open a local vault before browsing its trash."); }
    const result = await requestJson<VaultTrashListing>("/api/files/trash/list?" + new URLSearchParams({ root }));
    if (this.rootPath !== root || result.root !== root) { throw new Error("The selected vault changed while listing trash."); }
    return result;
  }
  async previewTrash(entry: VaultTrashEntry): Promise<VaultTrashPreview> {
    this.assertWritable("preview-local-trash", entry.path); const root = this.rootPath;
    if (!root) { throw new Error("Open a local vault before previewing its trash."); }
    const result = await requestJson<VaultTrashPreview>("/api/files/trash/preview?" + new URLSearchParams({ root, path: entry.path, token: entry.token }));
    if (this.rootPath !== root || result.root !== root || result.entry.path !== entry.path || result.entry.token !== entry.token) { throw new Error("The selected trash entry or vault changed while previewing."); }
    return result;
  }
  async readTrashCopy(entry: VaultTrashEntry, expectedVersion: string): Promise<Uint8Array<ArrayBuffer>> {
    this.assertWritable("download-trash-copy", entry.path); const root = this.rootPath;
    const preview = await this.previewTrash(entry);
    if (preview.version !== expectedVersion) { throw new Error("The previewed trash note changed. Refresh and preview it again before downloading."); }
    const bytes = new TextEncoder().encode((preview.hasBom ? "\ufeff" : "") + preview.content);
    const version = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(value => value.toString(16).padStart(2, "0")).join("");
    this.assertWritable("download-trash-copy", entry.path);
    if (this.rootPath !== root || version !== preview.version) { throw new Error("The selected vault or exact UTF-8 copy changed. Refresh and preview the note again."); }
    return bytes;
  }
  async reviewTrashRestore(entries: readonly VaultTrashEntry[], folder: TFolder): Promise<VaultTrashRestoreReview> {
    this.assertWritable("review-trash-restore"); const root = this.rootPath;
    if (!root || folder.vault !== this || this.getFolderByPath(folder.path) !== folder) { throw new Error("Choose an existing folder in the selected local vault."); }
    const result = await requestJson<VaultTrashRestoreReview>("/api/files/trash/review", "POST", { root, folder: folder.path, entries: entries.map(entry => ({ path: entry.path, token: entry.token })) });
    if (this.rootPath !== root || result.root !== root || result.folder !== folder.path || result.items.length !== entries.length || result.items.some((item, index) => item.trashPath !== entries[index].path || item.newPath !== (folder.isRoot() ? "" : folder.path + "/") + entries[index].name)) { throw new Error("The reviewed trash selection or destination changed. Review again."); }
    return result;
  }
  async restoreTrashFile(review: VaultTrashRestoreReview, item: VaultTrashRestoreItem, acknowledged?: (file: TFile) => void): Promise<VaultTrashRestoreResult> {
    this.assertWritable("restore-trash", item.newPath); const root = this.rootPath;
    if (!this.supportsTrashRestore) { throw new TrashRestoreUnavailableError(); }
    if (!root || review.root !== root || !review.items.some(candidate => candidate.trashPath === item.trashPath && candidate.newPath === item.newPath && candidate.version === item.version)) { throw new Error("This trash restore review belongs to another selection or vault."); }
    const result = await requestJson<VaultTrashRestoreResult>("/api/files/trash/restore", "POST", { root, token: review.token, path: item.trashPath });
    if (this.rootPath !== root || result.snapshot.root !== root) { throw new Error("The note was restored in the previous vault; inspect it before retrying."); }
    if (result.trashPath !== item.trashPath || result.newPath !== item.newPath || result.document.file.path !== item.newPath || result.document.version !== item.version || !result.snapshot.files.some(file => file.path === item.newPath)) { throw new Error("The host's restored-note acknowledgement could not be verified. Inspect current locations before retrying."); }
    this.setSnapshot(result.snapshot); const file = this.getFileByPath(item.newPath)!; acknowledged?.(file);
    this.notifyFileChanged("create", file, result.document.version, true); await this.onFilesChanged(); return result;
  }

  async moveFile(file: TFile, path: string, version: string, edits: readonly VaultFileEdit[]): Promise<RenameVaultFileResult> {
    this.assertWritable("rename", file.path);
    const root = this.rootPath;
    const oldPath = file.path;
    if (!root || file.vault !== this || this.files.get(oldPath) !== file) { throw new Error("The file is not in the selected vault."); }
    const result = await requestJson<RenameVaultFileResult>("/api/files/rename", "POST", { root, path: oldPath, newPath: path, version, edits });
    if (this.rootPath !== root || result.snapshot.root !== root) { throw new Error("The file moved in the previous vault, but the selected vault changed before its workspace could update."); }
    const entry = result.snapshot.files.find(entry => entry.path.toLowerCase() === result.newPath.toLowerCase());
    if (result.oldPath !== oldPath || result.newPath.toLowerCase() !== path.toLowerCase() || !entry) { throw new Error("The moved file is missing from the host's returned inventory."); }
    const notice = this.notifications.get(oldPath);
    this.files.delete(oldPath);
    this.notifications.delete(oldPath);
    file.path = entry.path;
    this.files.set(file.path, file);
    this.setSnapshot(result.snapshot);
    if (notice) { this.notifications.set(file.path, { ...notice, mtime: file.stat.mtime, size: file.stat.size }); }
    return {
      ...result, newPath: file.path,
      documents: result.documents.map(document => {
        const entry = result.snapshot.files.find(entry => entry.path.toLowerCase() === document.file.path.toLowerCase());
        if (!entry) { throw new Error("An edited document is missing from the moved file's inventory."); }
        return { ...document, file: entry };
      }),
    };
  }

  async trashFile(file: TFile, version: string, edits: readonly VaultFileEdit[] = []): Promise<TrashVaultFileResult> {
    this.assertWritable("trash", file.path);
    const root = this.rootPath;
    if (!root || file.vault !== this || this.files.get(file.path) !== file) { throw new Error("The file is not in the selected vault."); }
    const path = file.path;
    const result = await requestJson<TrashVaultFileResult>("/api/files/trash", "POST", { root, path, version, edits });
    if (this.rootPath !== root || result.snapshot.root !== root) { throw new Error("The file moved to trash in the previous vault, but the selected vault changed before its workspace could update."); }
    if (result.path !== path || !result.trashPath?.startsWith(".trash/") || result.snapshot.files.some(entry=>entry.path.toLowerCase()===path.toLowerCase())) { throw new Error("The host did not confirm the trashed file's absence and stored trash path. Inspect both locations before retrying."); }
    this.setSnapshot(result.snapshot);
    return result;
  }

  async systemTrashFile(file: TFile, version: string): Promise<SystemTrashVaultFileResult> {
    this.assertWritable("system-trash", file.path);
    const root = this.rootPath;
    const path = file.path;
    if (!root || file.vault !== this || this.files.get(path) !== file) { throw new Error("The file is not in the selected vault."); }
    const result = await requestJson<SystemTrashVaultFileResult>("/api/files/system-trash", "POST", { root, path, version });
    if (this.rootPath !== root || result.snapshot.root !== root) { throw new Error("The file moved to the system Recycle Bin in the previous vault, but the selected vault changed before its workspace could update."); }
    if (result.path !== path || result.snapshot.files.some(entry => entry.path === path)) { throw new Error("The host did not confirm the system-trashed file's absence."); }
    this.setSnapshot(result.snapshot);
    return result;
  }

  async deleteFile(file: TFile, version: string): Promise<void> {
    this.assertWritable("delete", file.path);
    const root = this.rootPath;
    const path = file.path;
    if (!root || file.vault !== this || this.files.get(path) !== file) { throw new Error("The file is not in the selected vault."); }
    const result = await requestJson<DeleteVaultFileResult>("/api/files/delete", "POST", { root, path, version });
    if (this.rootPath !== root || result.snapshot.root !== root) { throw new Error("The file was permanently deleted in the previous vault, but the selected vault changed before its workspace could update."); }
    if (result.path !== path || result.snapshot.files.some(entry => entry.path === path)) { throw new Error("The host did not confirm the permanently deleted file's absence."); }
    this.setSnapshot(result.snapshot);
  }

  async createDirectory(path: string): Promise<TFolder> {
    this.assertWritable("mkdir", path);
    const root = this.rootPath;
    if (!root) { throw new Error("Open a vault before creating its folders."); }
    const known = new Set(this.getAllLoadedFiles());
    const snapshot = await requestJson<VaultSnapshot>("/api/files/folders", "POST", { root, path });
    if (this.rootPath !== root || snapshot.root !== root) { throw new Error("The folder was created in the previous vault, but the selected vault changed."); }
    this.setSnapshot(snapshot);
    const folder = this.getFolderByPath(snapshot.folders?.find(entry => entry.toLowerCase() === path.toLowerCase()) ?? path);
    if (!folder) { throw new Error("The created folder is missing from the returned inventory."); }
    const created: TFolder[] = [];
    for (let parent: TFolder | null = folder; parent && !parent.isRoot(); parent = parent.parent) {
      if (!known.has(parent)) { created.push(parent); }
    }
    for (const entry of created.reverse()) { this.notifyFolderCreated(entry); }
    await this.onFilesChanged();
    return folder;
  }

  notifyFolderCreated(folder: TFolder): void {
    if (this.createdFolders.has(folder)) { return; }
    this.createdFolders.add(folder);
    this.trigger("create", folder);
  }

  notifyFileChanged(kind: "create" | "modify", file: TFile, version?: string, force = false): void {
    const prior = this.notifications.get(file.path);
    if (!force && prior?.mtime === file.stat.mtime && prior.size === file.stat.size && (version === undefined || prior.version === version || prior.kind === kind && prior.version === undefined)) {
      if (version !== undefined && prior.version === undefined) { prior.version = version; }
      return;
    }
    this.notifications.set(file.path, { kind, version, mtime: file.stat.mtime, size: file.stat.size });
    this.trigger(kind, file);
  }

  async readDocument(path: string): Promise<VaultDocument> {
    const root = this.rootPath,owner=this.getAdapterOwner();
    if (!root) {
      throw new Error("Open a vault before reading its files.");
    }
    const result = await requestJson<VaultDocument>(`/api/file?path=${encodeURIComponent(path)}&root=${encodeURIComponent(root)}`);
    if (this.rootPath !== root || owner!==this.getAdapterOwner()) {
      throw new Error("The selected vault changed while reading this file.");
    }
    const file = this.files.get(result.file.path);
    if (file instanceof TFile) {
      file.stat = result.file.stat;
    }
    return result;
  }

  async read(file: TFile): Promise<string> { return (await this.readDocument(file.path)).content; }
  async cachedRead(file: TFile): Promise<string> { return this.read(file); }

  /** Shared path queue keeps adapter operations ordered across TFile discovery. */
  enqueueFileOperation<T>(path: string, run: () => Promise<T>): Promise<T> {
    const key = (this.rootPath ?? "") + "\0" + normalizePath(path).toLowerCase();
    const operation = (this.processing.get(key) ?? Promise.resolve()).then(run, run);
    this.processing.set(key, operation);
    const remove = (): void => { if (this.processing.get(key) === operation) { this.processing.delete(key); } };
    operation.then(remove, remove); return operation;
  }

  private queueFile<T>(file: TFile, action: (requireCurrent: () => void) => Promise<T>): Promise<T> {
    if (!(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) {
      return Promise.reject(new Error("The file is not in the selected vault."));
    }
    const root = this.rootPath, path = file.path,owner=this.getAdapterOwner();
    const requireCurrent = (): void => {
      this.assertWritable("process", path);
      if (!root || root !== this.rootPath || owner!==this.getAdapterOwner() || file.path !== path || this.getFileByPath(path) !== file) {
        throw new Error("The file or selected vault changed before its contents could be processed.");
      }
    };
    const run = (): Promise<T> => { requireCurrent(); return action(requireCurrent); };
    return this.enqueueFileOperation(path, run);
  }

  process(file: TFile, change: (content: string) => string, options?: DataWriteOptions): Promise<string> {
    try { this.assertWritable("process", file?.path); } catch (error) { return Promise.reject(error); }
    if (!(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file || typeof change !== "function") {
      return Promise.reject(new Error("Vault.process requires a current file and a synchronous text callback."));
    }
    try { options = captureWriteOptions(options, !getBrowserHost()); } catch (error) { return Promise.reject(error); }
    const path = file.path;
    return this.queueFile(file, async requireCurrent => {
      requireCurrent();
      this.assertWritable("process", path);
      const document = await this.readDocument(path);
      requireCurrent();
      this.assertWritable("process", path);
      const updated: unknown = change(document.content);
      if (typeof updated !== "string") {
        if (updated && typeof updated === "object" && "then" in updated && typeof updated.then === "function") {
          Promise.resolve(updated).catch(reportError);
        }
        throw new Error("A Vault.process callback must return text synchronously.");
      }
      requireCurrent();
      if (updated === document.content && !options) { return updated; }
      return (await this.writeDocument(path, updated, document.version, false, undefined, options)).content;
    });
  }

  async append(file: TFile, data: string, options?: DataWriteOptions): Promise<void> {
    if (typeof data !== "string") { throw new Error("Vault.append requires text."); }
    await this.process(file, content => content + data, options);
  }

  async appendBinary(file: TFile, data: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
    this.assertWritable("append-binary", file?.path);
    options = captureWriteOptions(options, !getBrowserHost());
    if (!(data instanceof ArrayBuffer) || data.byteLength > MAX_BINARY_BYTES) { throw new Error("Binary files must be ArrayBuffers up to 16 MiB."); }
    const addition = new Uint8Array(data.slice(0));
    await this.queueFile(file, async requireCurrent => {
      if (!addition.length && !options) { return; }
      const current = await this.readBinaryDocument(file);
      requireCurrent();
      const before = decodeBinary(current.base64);
      if (before.length + addition.length > MAX_BINARY_BYTES) { throw new Error("The appended binary file exceeds 16 MiB; nothing was written."); }
      const bytes = new Uint8Array(before.length + addition.length);
      bytes.set(before); bytes.set(addition, before.length);
      await this.writeBinaryDocument(file, bytes.buffer, current.version, options);
    });
  }

  async refresh(): Promise<void> {
    const root = this.rootPath,owner=this.getAdapterOwner();
    const snapshot = this.lazy ? await requestJson<VaultSnapshot>("/api/vault/refresh", "POST", { root }) : await requestJson<VaultSnapshot>("/api/vault");
    if (snapshot.root !== root || this.rootPath !== root || owner!==this.getAdapterOwner()) {
      throw new Error("The selected vault changed while refreshing its files.");
    }
    this.setSnapshot(snapshot);
    await this.onFilesChanged();
  }

  async writeDocument(path: string, content: string, version: string | null, create: boolean, acknowledged?: (document: VaultDocument) => void, options?: DataWriteOptions): Promise<VaultDocument> {
    this.assertWritable(create ? "create" : "write", path);
    options = captureWriteOptions(options, !getBrowserHost());
    if (typeof content !== "string" || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(content)) { throw new Error("File content must be a valid Unicode string."); }
    const root = this.rootPath,owner=this.getAdapterOwner();
    if (!root) {
      throw new Error("Open a vault before writing its files.");
    }
    const previousNotification = this.notifications.get(path);
    const result = await requestJson<VaultDocument>("/api/file", create ? "POST" : "PUT", { root, path, content, version, options });
    // The host has acknowledged the write. Inventory or plugin cleanup can
    // still fail; a reviewed creator must retain this receipt and the file.
    acknowledged?.(structuredClone(result));
    if(owner!==this.getAdapterOwner())throw new Error("The file was saved in the previous vault selection, but its context changed before its inventory could refresh.");
    const snapshot = await requestJson<VaultSnapshot>("/api/vault");
    if (snapshot.root !== root || this.rootPath !== root || owner!==this.getAdapterOwner()) {
      throw new Error("The file was saved in the previous vault, but the selected vault changed before its inventory could refresh.");
    }
    this.setSnapshot(snapshot);
    const file = this.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      throw new Error("The saved document is missing from the refreshed vault inventory.");
    }
    this.notifyFileChanged(create ? "create" : "modify", file, result.version, this.notifications.get(path) === previousNotification);
    await this.onFilesChanged();
    return result;
  }

  async create(path: string, content: string, optionsOrAcknowledged?: DataWriteOptions | ((document: VaultDocument) => void)): Promise<TFile> {
    const acknowledged = typeof optionsOrAcknowledged === "function" ? optionsOrAcknowledged : undefined;
    const options = captureWriteOptions(acknowledged ? undefined : optionsOrAcknowledged, !getBrowserHost());
    await this.writeDocument(path, content, null, true, acknowledged, options);
    const file = this.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      throw new Error("The host created a file but did not return it in the vault inventory.");
    }
    return file;
  }

  async createBinary(path: string, data: ArrayBuffer, options?: DataWriteOptions): Promise<TFile> {
    this.assertWritable("create-binary", path);
    options = captureWriteOptions(options, !getBrowserHost());
    const root = this.rootPath;
    if (!root) { throw new Error("Open a vault before writing binary files."); }
    const previousNotification = this.notifications.get(path);
    const result = await requestJson<VaultFileInfo>("/api/binary", "POST", { root, path, base64: encodeBinary(data), options });
    if (root !== this.rootPath || result.root !== root) { throw new Error("The binary file was saved in the previous vault; the selected vault changed before its inventory refreshed."); }
    await this.refresh();
    const file = this.getFileByPath(result.file.path);
    if (!file) { throw new Error("The saved binary file is missing from its vault inventory."); }
    this.notifyFileChanged("create", file, result.version, this.notifications.get(file.path) === previousNotification);
    return file;
  }

  async modifyBinary(file: TFile, data: ArrayBuffer, options?: DataWriteOptions): Promise<void> {
    this.assertWritable("modify-binary", file?.path);
    options = captureWriteOptions(options, !getBrowserHost());
    // Capture caller-owned bytes before the version read yields control.
    if (!(data instanceof ArrayBuffer) || data.byteLength > MAX_BINARY_BYTES) { throw new Error("Binary files must be ArrayBuffers up to 16 MiB."); }
    const captured = data.slice(0);
    if (!(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) { throw new Error("The binary file is no longer in the selected vault."); }
    const path = file.path;
    const current = await this.readBinaryDocument(file);
    if (file.path !== path) { throw new Error("The binary file changed while its replacement was being prepared. No replacement was written."); }
    await this.writeBinaryDocument(file, captured, current.version, options);
  }

  private async writeBinaryDocument(file: TFile, data: ArrayBuffer, version: string, options?: DataWriteOptions): Promise<void> {
    this.assertWritable("modify-binary", file?.path);
    const root = this.rootPath,owner=this.getAdapterOwner();
    if (!root || !(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) { throw new Error("The binary file is no longer in the selected vault."); }
    const path = file.path;
    const previousNotification = this.notifications.get(path);
    const result = await requestJson<VaultFileInfo>("/api/binary", "PUT", { root, path, base64: encodeBinary(data), version, options });
    if (root !== this.rootPath || owner!==this.getAdapterOwner() || result.root !== root) { throw new Error("The binary file was saved in the previous vault; the selected vault changed before its inventory refreshed."); }
    await this.refresh();
    const saved = this.getFileByPath(result.file.path);
    if (!saved) { throw new Error("The saved binary file is missing from its vault inventory."); }
    this.notifyFileChanged("modify", saved, result.version, this.notifications.get(saved.path) === previousNotification);
  }

  async readBinary(file: TFile): Promise<ArrayBuffer> {
    return decodeBinary((await this.readBinaryDocument(file)).base64).buffer;
  }

  private async readBinaryDocument(file: TFile): Promise<{ root: string; base64: string; version: string }> {
    const root = this.rootPath,owner=this.getAdapterOwner();
    if (!root || !(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) { throw new Error("The binary file is no longer in the selected vault."); }
    const path = file.path;
    const result = await requestJson<{ root: string; base64: string; version: string }>(`/api/binary?path=${encodeURIComponent(path)}&root=${encodeURIComponent(root)}`);
    if (this.rootPath !== root || owner!==this.getAdapterOwner() || result.root !== root) { throw new Error("The selected vault changed while reading this binary file."); }
    if (file.path !== path || this.getFileByPath(path) !== file) { throw new Error("The binary file changed while its replacement was being prepared. No replacement was written."); }
    return result;
  }

  async editDocuments(edits: readonly VaultFileEdit[], accept: (documents: readonly VaultDocument[]) => void): Promise<VaultDocument[]> {
    this.assertWritable("edit-documents");
    const root = this.rootPath;
    if (!root) { throw new Error("Open a vault before editing its notes."); }
    const prior = new Map(edits.map(edit => [edit.path, this.notifications.get(edit.path)]));
    const result = await requestJson<{ snapshot: VaultSnapshot; documents: VaultDocument[] }>("/api/files/edit", "POST", { root, edits });
    if (result.snapshot.root !== root || this.rootPath !== root) { throw new Error("The selected vault changed before its note edits could be applied to the workspace."); }
    this.setSnapshot(result.snapshot);
    accept(result.documents);
    for (const document of result.documents) {
      const file = this.getAbstractFileByPath(document.file.path);
      if (!(file instanceof TFile)) { throw new Error("An edited note is absent from its vault inventory: " + document.file.path); }
      this.notifyFileChanged(edits.some(edit => edit.create && edit.path.toLowerCase() === file.path.toLowerCase()) ? "create" : "modify", file, document.version, this.notifications.get(file.path) === prior.get(file.path));
    }
    await this.onFilesChanged();
    return result.documents;
  }

  async modify(file: TFile, content: string, options?: DataWriteOptions): Promise<void> {
    this.assertWritable("modify", file?.path);
    options = captureWriteOptions(options, !getBrowserHost());
    if (!(file instanceof TFile)) { throw new Error("The file is not in the selected vault."); }
    const root = this.rootPath, path = file.path,owner=this.getAdapterOwner();
    if (!root || file.vault !== this || this.getFileByPath(path) !== file) { throw new Error("The file is not in the selected vault."); }
    const current = await this.readDocument(path);
    if (root !== this.rootPath || owner!==this.getAdapterOwner() || file.path !== path || this.getFileByPath(path) !== file) { throw new Error("The file or selected vault changed before saving. Nothing was written."); }
    await this.writeDocument(path, content, current.version, false, undefined, options);
  }
}
