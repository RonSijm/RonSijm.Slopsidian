import type { App } from "./app";
import type { VaultDocument } from "./contracts";
import { FileLinkUpdatePrompt } from "./file-link-update";
import { eligibleMoveFolder, moveFolderPath, planFileMoves, topLevelMoveEntries, type MoveEntry } from "./file-move-model";
import { FileMoveModal } from "./file-move-modal";
import { removalFolders as reviewedFolderPaths } from "./file-removal-model";
import { Menu } from "./menu";
import { getFileMenuSource } from "./file-menu-source";
import { leafMenuIntent } from "./leaf-menu-intent";
import { activeDoc } from "./realm";
import { TAbstractFile, TFile, TFolder, type FolderManifestEntry } from "./vault";
import type { WorkspaceFileMutation, WorkspaceLeaf } from "./workspace";

interface EntryStamp extends MoveEntry {
  file: TAbstractFile;
  parent: TFolder | null;
  name: string;
  stat: { mtime: number; ctime: number; size: number } | null;
  type: string | null;
  creator: unknown;
}
export interface MoveProgress { from: string; to: string; noop: boolean }
const registrations = new WeakMap<App, { dispose(): void }>();
const openChoosers = new WeakMap<Document, FileMoveOperation>();
const menuEpochs = new WeakMap<Document, object>();
const changed = (): Error => new Error("The move source, destination or owning window changed. Close this chooser and reopen its actions.");
const kind = (file: TAbstractFile): "file" | "folder" => file instanceof TFolder ? "folder" : "file";
const stat = (file: TAbstractFile): EntryStamp["stat"] => file instanceof TFile ? { ...file.stat } : null;
const sameStat = (left: EntryStamp["stat"], right: EntryStamp["stat"]): boolean => left === null ? right === null
  : right !== null && left.mtime === right.mtime && left.ctime === right.ctime && left.size === right.size;

/** Captures identities only. Menu inspection and folder search never read or save note contents. */
export function captureFileMove(app: App, selection: readonly TAbstractFile[], document: Document, leaf?: WorkspaceLeaf,
  originCurrent: () => boolean = () => true): CapturedFileMove | null {
  try { return new CapturedFileMove(app, selection, document, leaf, originCurrent); } catch { return null; }
}

export class CapturedFileMove {
  readonly entries: EntryStamp[];
  private readonly stamps = new Map<TAbstractFile, EntryStamp>();
  private readonly checkOwner: (mutation?: WorkspaceFileMutation) => boolean;
  private used = false;
  private retired = false;
  private readonly removed = new Set<EntryStamp>();

  constructor(readonly app: App, selection: readonly TAbstractFile[], readonly document: Document, leaf?: WorkspaceLeaf, originCurrent: () => boolean = () => true) {
    const workspace = app.workspace, vault = app.vault, root = vault.rootPath, rootNode = vault.getRoot(), adapter = vault.adapter, adapterOwner = vault.getAdapterOwner(), configDir = vault.configDir, readOnly = vault.readOnly, core = app.core;
    const offered = [...selection], unique = [...new Set(offered)];
    if (!root || !unique.length || unique.some(file => !(file instanceof TFile || file instanceof TFolder) || file.vault !== vault || file instanceof TFolder && file.isRoot())) { throw changed(); }
    const remember = (file: TAbstractFile): EntryStamp => {
      let saved = this.stamps.get(file);
      if (!saved) {
        const type = file instanceof TFile ? workspace.viewTypeForExtension(file.extension) : null;
        saved = { file, path: file.path, kind: kind(file), parent: file.parent, name: file.name, stat: stat(file), type, creator: type ? workspace.registeredViewCreators[type] : undefined };
        this.stamps.set(file, saved);
      }
      return saved;
    };
    this.entries = topLevelMoveEntries(unique.map(remember));
    for (const entry of this.entries) {
      if (entry.file instanceof TFolder) {
        for (const child of vault.getAllLoadedFiles().filter(file => file.path.startsWith(entry.path + "/"))) { remember(child); }
      }
      for (let parent = entry.file.parent; parent; parent = parent.parent) { remember(parent); }
    }
    const win = document.defaultView, view = leaf?.view, parent = leaf?.parent, tree = leaf?.getRoot(), pinned = leaf?.pinned, group = leaf ? workspace.getGroup(leaf) : null, intent = leafMenuIntent(leaf);
    const viewFile = (view as { file?: unknown } | undefined)?.file;
    const popup = workspace.windows.find(owner => owner.surface?.root.ownerDocument === document), surface = popup?.surface;
    this.checkOwner = mutation => originCurrent() && app.workspace === workspace && app.vault === vault && app.core === core
      && vault.rootPath === root && vault.getRoot() === rootNode && vault.adapter === adapter && vault.getAdapterOwner() === adapterOwner && vault.configDir === configDir && vault.readOnly === readOnly && !readOnly
      && !app.changingVault && !core.busy && !workspace.isChangingLayout && (!workspace.isChangingFiles || workspace.ownsFileMutation(mutation))
      && selection.length === offered.length && selection.every((file, index) => file === offered[index])
      && Boolean(win) && !win?.closed && document.defaultView === win && Boolean(document.body?.isConnected)
      && (!popup || workspace.windows.includes(popup) && popup.surface === surface && !popup.closeRequested && !popup.releasing && Boolean(surface?.root.isConnected))
      && (!leaf || workspace.getLeafById(leaf.id) === leaf && leaf.workspace === workspace && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree
        && leafMenuIntent(leaf) === intent && leaf.pinned === pinned && workspace.getGroup(leaf) === group && leaf.isVisible() && Boolean(view?.isLoaded) && Boolean(view?.containerEl.isConnected)
        && view?.containerEl.ownerDocument === document && (view as { file?: unknown } | undefined)?.file === viewFile);
    // Read-only offers still exist as disabled rows; forced calls are rejected by current().
    if (unique.some(file => vault.getAbstractFileByPath(file.path) !== file)) { throw changed(); }
  }

  current(mutation?: WorkspaceFileMutation): boolean {
    if (this.retired) { return false; }
    const current = this.matches(mutation);
    if (!current) { this.retired = true; }
    return current;
  }

  private matches(mutation?: WorkspaceFileMutation): boolean {
    if (!this.checkOwner(mutation)) { return false; }
    const vault = this.app.vault, workspace = this.app.workspace;
    for (const entry of this.removed) { if (entry.file.path !== entry.path || vault.getAbstractFileByPathInsensitive(entry.path)) { return false; } }
    for (const saved of this.stamps.values()) {
      const file = saved.file;
      if (file.vault !== vault || file.path !== saved.path || file.name !== saved.name || file.parent !== saved.parent || vault.getAbstractFileByPath(saved.path) !== file || !sameStat(saved.stat, stat(file))) { return false; }
      if (file instanceof TFile && (workspace.viewTypeForExtension(file.extension) !== saved.type || saved.type && workspace.registeredViewCreators[saved.type] !== saved.creator)) { return false; }
    }
    return this.entries.every(entry => this.removed.has(entry) || !(entry.file instanceof TFolder) || vault.getAllLoadedFiles().filter(file => file.path.startsWith(entry.path + "/")).every(file => this.stamps.has(file)));
  }

  /** Only a real acknowledged removal may retire these captured sources while retaining the other originals. */
  acknowledgeRemoval(entry: EntryStamp): void {
    if (!this.entries.includes(entry) || this.removed.has(entry) || this.app.vault.getAbstractFileByPathInsensitive(entry.path)) { throw new Error("The acknowledged removal differs from its reviewed source. Inspect it before retrying."); }
    this.removed.add(entry);
    for (const[file,saved]of this.stamps)if(file===entry.file||entry.kind==="folder"&&saved.path.startsWith(entry.path+"/"))this.stamps.delete(file);
  }

  /** Adopt only identities and versions actually acknowledged by this move, never a fresh unrelated snapshot. */
  acknowledge(entry: EntryStamp, from: string, to: string, documents: readonly VaultDocument[]): void {
    const acknowledged = new Set(documents.map(document => document.file.path));
    for (const saved of this.stamps.values()) {
      const moved = saved === entry || entry.kind === "folder" && saved.path.startsWith(from + "/");
      if (moved) { saved.path = to + saved.path.slice(from.length); saved.name = saved.path.split("/").at(-1)!; saved.parent = saved.file.parent; }
      if (moved || acknowledged.has(saved.path)) { saved.stat = stat(saved.file); }
    }
  }

  open(initialFolder?: TFolder): FileMoveOperation {
    if (this.used || !this.current()) { throw changed(); }
    if (initialFolder && (!(initialFolder instanceof TFolder) || initialFolder.vault !== this.app.vault
      || this.app.vault.getFolderByPath(initialFolder.path) !== initialFolder || !eligibleMoveFolder(this.entries, initialFolder.path))) { throw changed(); }
    this.used = true;
    const previous = openChoosers.get(this.document);
    if (previous?.pending) { throw new Error("Wait for the current move to finish."); }
    previous?.close();
    const operation = new FileMoveOperation(this);
    openChoosers.set(this.document, operation);
    try { operation.open(initialFolder); } catch (error) { operation.close(); throw error; }
    return operation;
  }
}

export class FileMoveOperation {
  readonly completed: MoveProgress[] = [];
  readonly created: string[] = [];
  pending = false;
  private readonly finished = new Set<EntryStamp>();
  private modal: FileMoveModal | null = null;
  private prompt: FileLinkUpdatePrompt | null = null;
  private mutation: WorkspaceFileMutation | undefined;
  private disposed = false;
  private retired = false;
  constructor(readonly captured: CapturedFileMove) {}
  get app(): App { return this.captured.app; }
  get document(): Document { return this.captured.document; }
  get sources(): readonly string[] { return this.captured.entries.filter(entry => !this.finished.has(entry)).map(entry => entry.path); }
  get remaining(): EntryStamp[] { return this.captured.entries.filter(entry => !this.finished.has(entry)); }
  current(mutation?: WorkspaceFileMutation): boolean {
    if (this.retired) { return false; }
    const top = [...this.document.querySelectorAll(".modal-container")].at(-1);
    const current = !this.disposed && openChoosers.get(this.document) === this && this.captured.current(mutation)
      && Boolean(this.modal?.isOpen && this.modal.containerEl.isConnected && this.modal.containerEl.ownerDocument === this.document)
      && (top === this.modal?.containerEl || top === this.prompt?.containerEl);
    if (!current) { this.retired = true; }
    return current;
  }
  folders(): TFolder[] {
    return this.app.vault.getAllLoadedFiles().filter((file): file is TFolder => file instanceof TFolder && eligibleMoveFolder(this.remaining, file.path));
  }
  open(initialFolder?: TFolder): void { this.modal = new FileMoveModal(this, initialFolder); this.modal.open(this.document); }
  close(): void {
    if (this.disposed) { return; }
    this.disposed = true;
    this.prompt?.cancel(); this.prompt = null;
    this.modal?.release(); this.modal = null;
    if (openChoosers.get(this.document) === this) { openChoosers.delete(this.document); }
  }

  async move(destination: TFolder | string): Promise<void> {
    if (this.pending || !this.current()) { throw changed(); }
    this.pending = true;
    const vault = this.app.vault, workspace = this.app.workspace;
    try {
      const path = moveFolderPath(typeof destination === "string" ? destination : destination.path);
      const inventory = (): MoveEntry[] => vault.getAllLoadedFiles().map(file => ({ path: file.path, kind: kind(file) }));
      // Collisions in every selected top-level entry are checked even before explicit folder creation.
      planFileMoves(this.remaining, path, inventory());
      let folder = typeof destination === "string" ? vault.getAbstractFileByPathInsensitive(path) : destination;
      if (folder && (!(folder instanceof TFolder) || folder.path !== path || vault.getAbstractFileByPath(path) !== folder)) { throw changed(); }
      const ancestors = new Map<TAbstractFile, { path: string; parent: TFolder | null }>();
      const rememberAncestors = (file: TAbstractFile | null): void => { for (let item = file; item; item = item.parent) { ancestors.set(item, { path: item.path, parent: item.parent }); } };
      if (folder) { rememberAncestors(folder); }
      else {
        const segments = path.split("/");
        for (let i = 1; i < segments.length; i++) {
          const parent = vault.getAbstractFileByPathInsensitive(segments.slice(0, i).join("/"));
          if (parent && (!(parent instanceof TFolder) || parent.path !== segments.slice(0, i).join("/"))) { throw new Error("A destination parent is occupied or has different casing."); }
          if (parent) { rememberAncestors(parent); }
        }
      }
      const destinationCurrent = (): boolean => [...ancestors].every(([file, saved]) => file.vault === vault && file.path === saved.path && file.parent === saved.parent && vault.getAbstractFileByPath(saved.path) === file)
        && (folder ? vault.getAbstractFileByPath(path) === folder : !vault.getAbstractFileByPathInsensitive(path));
      const current = (mutation?: WorkspaceFileMutation): boolean => this.current(mutation) && destinationCurrent();
      const versions = new Map<string, string>(), manifests = new Map<EntryStamp, FolderManifestEntry[]>(), folders = new Map<EntryStamp, string[]>();
      for (const entry of this.remaining) {
        if (!current()) { throw changed(); }
        if (entry.file instanceof TFile) {
          const info = await vault.getFileInfo(entry.file);
          if (!sameStat(entry.stat, info.file.stat)) { throw changed(); }
          versions.set(entry.path, info.version);
        } else {
          const manifest = await vault.folderManifest(entry.file as TFolder); manifests.set(entry, manifest); folders.set(entry, reviewedFolderPaths(entry.file as TFolder));
          for (const item of manifest) { versions.set(item.path, item.version); }
        }
        if (!current()) { throw changed(); }
      }
      if (!folder) {
        folder = await this.app.fileManager.createReviewedMoveFolder(path, mutation => current(mutation));
        this.created.push(folder.path); rememberAncestors(folder);
        if (!current()) { throw changed(); }
      }
      const plan = planFileMoves(this.remaining, folder.path, inventory());
      for (const item of plan) {
        if (!current()) { throw changed(); }
        if (item.noop) { this.finished.add(item.entry); this.completed.push({ from: item.from, to: item.to, noop: true }); continue; }
        this.mutation = undefined;
        await this.app.fileManager.moveReviewedEntry(item.entry.file, item.to, {
          version: versions.get(item.from), manifest: manifests.get(item.entry)?.map(entry => ({ ...entry, version: versions.get(entry.path) ?? entry.version })),
          folders: folders.get(item.entry),
          current: mutation => { this.mutation = mutation; return workspace.ownsFileMutation(mutation) && current(mutation); },
          acknowledged: documents => {
            this.captured.acknowledge(item.entry, item.from, item.to, documents);
            this.finished.add(item.entry); this.completed.push({ from: item.from, to: item.to, noop: false });
            for (const document of documents) { versions.set(document.file.path, document.version); }
          },
        }, async edits => {
          if (!current(this.mutation)) { throw changed(); }
          if (vault.getConfig("alwaysUpdateLinks") === true) { return true; }
          const prompt = new FileLinkUpdatePrompt(this.app, edits.length, () => current(this.mutation)); this.prompt = prompt;
          try { prompt.open(this.document); const update = await prompt.result; if (!current(this.mutation)) { throw changed(); } return update; }
          finally { if (this.prompt === prompt) { this.prompt = null; } }
        });
        this.mutation = undefined;
      }
      if (!current()) { throw changed(); }
    } finally { this.pending = false; this.mutation = undefined; }
  }
}

/** Single-file, folder and supplied mixed-selection contexts use one source-owned workflow. */
export function registerFileMoveMenus(app: App): () => void {
  registrations.get(app)?.dispose();
  const workspace = app.workspace, menus = new WeakSet<Menu>(); let disposed = false, registration: { dispose(): void };
  const alive = (): boolean => !disposed && registrations.get(app) === registration && app.workspace === workspace;
  const append = (value: unknown, selection: unknown, source: unknown, candidate: unknown): void => {
    if (!alive() || !(value instanceof Menu) || menus.has(value) || !Array.isArray(selection) || !selection.length || selection.some(file => !(file instanceof TFile || file instanceof TFolder) || file instanceof TFolder && file.isRoot())) { return; }
    const origin = getFileMenuSource(value);
    if (origin?.leaf && candidate != null && candidate !== origin.leaf) { return; }
    const leaf = (candidate ?? origin?.leaf) as WorkspaceLeaf | undefined;
    if (leaf != null && (typeof leaf !== "object" || leaf.workspace !== workspace || workspace.getLeafById(leaf.id) !== leaf || !leaf.isVisible())) { return; }
    const document = leaf?.view.containerEl.ownerDocument ?? origin?.document ?? activeDoc(), epoch = {};
    if (origin?.document && origin.document !== document) { return; }
    menuEpochs.set(document, epoch);
    const explorer = source === "file-explorer" ? app.core.getPluginById("file-explorer") : null;
    let handedToReview = false;
    const captured = captureFileMove(app, selection, document, leaf, () => alive() && menuEpochs.get(document) === epoch
      && (handedToReview && origin ? getFileMenuSource(value) === origin && origin.current() : value.isSourceCurrent?.() !== false)
      && (source !== "file-explorer" || app.core.isEnabled("file-explorer") && app.core.getPluginById("file-explorer") === explorer));
    if (!captured) { return; }
    menus.add(value); value.addSections(["action"]);
    value.addItem(item => {
      item.setTitle(selection.length === 1 ? "Move " + (selection[0] instanceof TFolder ? "folder" : "file") + " to..." : "Move " + captured.entries.length + " items...")
        .setIcon("folder-tree").setSection("action").setDisabled(!captured.current()).onClick(() => {
          if (value.dom.ownerDocument !== document || value.isSourceCurrent?.() === false) { throw changed(); }
          handedToReview = true;
          captured.open();
        });
      item.dom.dataset.fileMoveAction = "choose";
    });
  };
  const single = workspace.on("file-menu", (menu: unknown, file: unknown, source: unknown, leaf: unknown) => append(menu, [file], source, leaf));
  const multiple = workspace.on("files-menu", (menu: unknown, files: unknown, source: unknown, leaf: unknown) => append(menu, files, source, leaf));
  registration = { dispose() { if (disposed) { return; } disposed = true; workspace.offref(single); workspace.offref(multiple); if (registrations.get(app) === registration) { registrations.delete(app); } } };
  registrations.set(app, registration); return registration.dispose;
}
