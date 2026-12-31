import type { App } from "./app";
import { getBrowserHost } from "./contracts";
import { captureFileMove, type CapturedFileMove } from "./file-move";
import { requireCleanRemovalSources, removalFolders, sameRemovalFolders, sameRemovalManifest, type FileRemovalMode, type FileRemovalReceipt } from "./file-removal-model";
import { leafMenuIntent } from "./leaf-menu-intent";
import { activeDoc } from "./realm";
import { TAbstractFile, TFile, TFolder, type FolderManifestEntry } from "./vault";
import type { WorkspaceFileMutation, WorkspaceLeaf } from "./workspace";
import { AttachmentDeletionModal, FileDeletionModal } from "./deletion-modal";

export interface DeletionOwner {
  document?: Document; leaf?: WorkspaceLeaf;
  /** Permanent action owner. An acknowledged source removal never bypasses this guard. */
  current?: () => boolean;
  /** Eligibility tied specifically to the source which this request may acknowledge removing. */
  sourceCurrent?: () => boolean;
  acknowledged?: (receipt: FileRemovalReceipt) => void;
  transitioned?: (file: TAbstractFile, mutation: WorkspaceFileMutation | undefined, receipt: FileRemovalReceipt) => void;
}
interface Plan { entry: CapturedFileMove["entries"][number]; version?: string; manifest?: readonly FolderManifestEntry[]; folders?: readonly string[] }
const opened = new WeakMap<Document, DeletionRequest>();
const requests = new WeakMap<App, Set<DeletionRequest>>();
const selections = new WeakMap<Document, object>();
const batches = new WeakMap<App, Set<Promise<boolean>>>();
const changed = (): Error => new Error("The deletion source or owning vault/window changed. Completed removals were retained; reopen the remaining file's actions.");
class DeletionCleanupError extends Error {
  constructor(cause: unknown) { super("Attachment preview cleanup could not finish.", { cause }); }
}

/** The original definition excludes notes, Canvas and Bases, rather than restricting attachments to images. */
export function deletionAttachmentPath(path: string): boolean {
  const dot = path.lastIndexOf(".");
  return !["md", "canvas", "base"].includes(dot <= 0 ? "" : path.slice(dot + 1).toLowerCase());
}

export function deletionMode(value: unknown, systemSupported: boolean): FileRemovalMode | null {
  if (value === "none") { return "permanent"; }
  if (value === "local") { return "vault"; }
  // An explicitly unsupported host is the original false-result local fallback.
  // A thrown error from a supported system writer is never converted into local trash.
  return value === "system" ? systemSupported ? "system" : "vault" : null;
}

export function deletionCandidates(app: App, file: TAbstractFile): TFile[] {
  if (!(file instanceof TFile)) { return []; }
  const references = app.metadataCache.resolvedLinks;
  if (!Object.hasOwn(references, file.path)) { return []; }
  const found = new Map<string, TFile>();
  for (const path of Object.keys(references[file.path]).filter(deletionAttachmentPath)) { const target = app.vault.getFileByPath(path); if (target instanceof TFile) { found.set(target.path, target); } }
  return [...found.values()];
}

/** Current accepted cache replaces its map on mutation; bridge that to the original live-map lookup. */
export function unlinkedDeletionCandidates(app: App, files: readonly TFile[]): TFile[] {
  const references = new Set(Object.values(app.metadataCache.resolvedLinks).flatMap(source => Object.keys(source)));
  return files.filter(file => app.vault.getFileByPath(file.path) === file && !references.has(file.path));
}

export function cancelDeletionRequests(app: App): void { for (const request of requests.get(app) ?? []) { request.cancel(); } }
export async function whenDeletionIdle(app: App): Promise<void> {
  while (requests.get(app)?.size || batches.get(app)?.size) { await Promise.all([...[...(requests.get(app) ?? [])].map(request => request.task), ...(batches.get(app) ?? [])]); }
}

/** Original selected-item deletion is sequential; cancelling one item does not cancel later items. */
export async function promptForDeletionSelection(app: App, files: readonly TAbstractFile[], owner: DeletionOwner = {}): Promise<boolean> {
  const doc = owner.document ?? activeDoc(); if (selections.has(doc)) { throw new Error("Wait for the current selected-file deletion."); }
  const token = {}, vault = app.vault, workspace = app.workspace, root = vault.rootPath, rootNode = vault.getRoot(), adapter = vault.adapter, adapterOwner = vault.getAdapterOwner(), metadata = app.metadataCache;
  const configuration = app.configuration, configOwner = configuration.getOwner(), configDir = vault.configDir, core = app.core, host = getBrowserHost(), win = doc.defaultView;
  const leaf = owner.leaf, parent = leaf?.parent, tree = leaf?.getRoot(), pin = leaf?.pinned, group = leaf ? workspace.getGroup(leaf) : null, intent = leafMenuIntent(leaf);
  const popup = workspace.windows.find(window => window.surface?.root.ownerDocument === doc), surface = popup?.surface, offeredInput = [...files];
  let view = leaf?.view, viewFile = (view as { file?: unknown } | undefined)?.file;
  let viewFilePath = viewFile instanceof TFile ? viewFile.path : null, retired = false; const removed = new Set<string>();
  const offered = files.filter(file => !(file instanceof TFolder) || !file.isRoot()).map(file => ({ file, path: file.path, parent: file.parent, name: file.name }));
  const current = (): boolean => {
    const same = !retired && selections.get(doc) === token && app.vault === vault && app.workspace === workspace && app.core === core && app.metadataCache === metadata
      && vault.rootPath === root && vault.getRoot() === rootNode && vault.adapter === adapter && vault.getAdapterOwner() === adapterOwner && vault.configDir === configDir
      && app.configuration === configuration && configuration.getOwner() === configOwner && getBrowserHost() === host && !app.changingVault && !vault.readOnly && !core.busy && !workspace.isChangingLayout
      && Boolean(win) && !win?.closed && doc.defaultView === win && Boolean(doc.body?.isConnected) && (owner.current?.() ?? true)
      && files.length === offeredInput.length && files.every((file, index) => file === offeredInput[index])
      && (!popup || workspace.windows.includes(popup) && popup.surface === surface && !popup.closeRequested && !popup.releasing && Boolean(surface?.root.isConnected))
      && [...removed].every(path => !vault.getAbstractFileByPathInsensitive(path))
      && (!leaf || workspace.getLeafById(leaf.id) === leaf && leaf.workspace === workspace && leaf.parent === parent && leaf.getRoot() === tree && leaf.pinned === pin && workspace.getGroup(leaf) === group
        && leafMenuIntent(leaf) === intent && leaf.view === view && leaf.isVisible() && leaf.containerEl.ownerDocument === doc && Boolean(view?.isLoaded) && Boolean(view?.containerEl.isConnected) && view?.containerEl.ownerDocument === doc
        && (view as { file?: unknown } | undefined)?.file === viewFile && (!(viewFile instanceof TFile) || viewFile.path === viewFilePath));
    if (!same) { retired = true; } return same;
  };
  selections.set(doc, token);
  let task: Promise<boolean>;
  const release = app.registerLeaveGuard(async () => {
    retired = true; cancelDeletionRequests(app); const [result] = await Promise.allSettled([task]);
    if (result.status === "rejected" && result.reason instanceof DeletionCleanupError) { throw result.reason; }
  });
  let begin!: () => void;
  task = new Promise<boolean>((resolve, reject) => { begin = () => { void (async () => {
    for (const entry of offered) {
      if (!current()) { throw changed(); }
      const exists = await vault.adapter.exists(entry.path);
      if (!current()) { throw changed(); } if (!exists) { continue; }
      if (vault.getAbstractFileByPath(entry.path) !== entry.file || entry.file.path !== entry.path || entry.file.parent !== entry.parent || entry.file.name !== entry.name) { throw changed(); }
      await promptForDeletion(app, entry.file, { document: doc, leaf, current,
        acknowledged: receipt => { removed.add(receipt.path); owner.acknowledged?.(receipt); },
        transitioned: (file, mutation, receipt) => {
          if (leaf && viewFile instanceof TFile && viewFile.path === viewFilePath && (viewFile === file || file instanceof TFolder && viewFilePath!.startsWith(file.path + "/"))) {
            if (leaf.view.getViewType() !== "empty" || !leaf.view.isLoaded || !leaf.view.containerEl.isConnected || leaf.view.containerEl.ownerDocument !== doc) { retired = true; throw changed(); }
            view = leaf.view; viewFile = (view as { file?: unknown }).file; viewFilePath = viewFile instanceof TFile ? viewFile.path : null;
          }
          owner.transitioned?.(file, mutation, receipt);
        },
      });
    }
    return true;
  })().then(resolve, reject); }; });
  let active = batches.get(app); if (!active) { active = new Set(); batches.set(app, active); } active.add(task);
  // Publish before the first adapter callback can synchronously ask whether work is idle.
  begin();
  try { return await task; } finally { active.delete(task); release(); if (selections.get(doc) === token) { selections.delete(doc); } }
}

export function promptForDeletion(app: App, file: TAbstractFile, owner: DeletionOwner = {}): Promise<boolean> {
  const document = owner.document ?? activeDoc(), previous = opened.get(document);
  if (previous?.file === file) { return previous.task; }
  if (previous) {
    if (previous.phase !== "confirmation" && previous.phase !== "attachments") { return Promise.reject(new Error("Wait for the current deletion to finish.")); }
    previous.cancel();
  }
  try {
    const request = new DeletionRequest(app, file, { ...owner, document });
    opened.set(document, request);
    let active = requests.get(app); if (!active) { active = new Set(); requests.set(app, active); } active.add(request);
    request.start(); return request.task;
  } catch (error) { return Promise.reject(error); }
}

/** Interactive preferences live here; direct Vault.delete/trash and explicit reviewed methods remain direct. */
export class DeletionRequest {
  readonly completed: FileRemovalReceipt[] = [];
  task: Promise<boolean> = Promise.resolve(false);
  phase: "starting" | "confirmation" | "removing" | "attachments" | "finished" = "starting";
  private readonly document: Document;
  private readonly root: string | null;
  private readonly base: (mutation?: WorkspaceFileMutation, transitioning?: TAbstractFile) => boolean;
  private readonly origin: () => boolean;
  private readonly sourceOrigin: () => boolean;
  private readonly configuration: App["configuration"];
  private readonly configurationOwner: object;
  private readonly initialFilePath: string;
  private readonly removed = new Set<string>();
  private retired = false;
  private acknowledgedPrimary = false;
  private attachmentCapture: CapturedFileMove | null = null;
  private mutation: WorkspaceFileMutation | undefined;
  private modal: FileDeletionModal | AttachmentDeletionModal | null = null;
  private release: (() => void) | null = null;
  private cleanupError: DeletionCleanupError | null = null;

  constructor(readonly app: App, readonly file: TAbstractFile, private readonly owner: DeletionOwner) {
    const vault = app.vault, workspace = app.workspace, core = app.core, metadata = app.metadataCache;
    this.document = owner.document ?? activeDoc(); this.root = vault.rootPath; this.initialFilePath = file.path;
    this.configuration = app.configuration; this.configurationOwner = this.configuration.getOwner();
    this.origin = owner.current ?? (() => true);
    this.sourceOrigin = owner.sourceCurrent ?? (() => true);
    const rootNode = vault.getRoot(), adapter = vault.adapter, adapterOwner = vault.getAdapterOwner(), configDir = vault.configDir, host = getBrowserHost();
    const document = this.document, win = document.defaultView, leaf = owner.leaf;
    let view = leaf?.view, viewFile = (view as { file?: unknown } | undefined)?.file;
    let viewFilePath = viewFile instanceof TFile ? viewFile.path : null;
    const parent = leaf?.parent, tree = leaf?.getRoot(), pinned = leaf?.pinned, group = leaf ? workspace.getGroup(leaf) : null, intent = leafMenuIntent(leaf);
    const popup = workspace.windows.find(window => window.surface?.root.ownerDocument === document), surface = popup?.surface;
    this.base = (mutation, transitioning) => {
      const base = app.vault === vault && app.workspace === workspace && app.core === core && app.metadataCache === metadata
        && app.configuration === this.configuration && this.configuration.getOwner() === this.configurationOwner
        && vault.rootPath === this.root && vault.getRoot() === rootNode && vault.adapter === adapter && vault.getAdapterOwner() === adapterOwner && vault.configDir === configDir
        && !vault.readOnly && !app.changingVault && !core.busy && !workspace.isChangingLayout && getBrowserHost() === host
        && (!workspace.isChangingFiles || workspace.ownsFileMutation(mutation)) && Boolean(win) && !win?.closed && document.defaultView === win && Boolean(document.body?.isConnected)
        && (!popup || workspace.windows.includes(popup) && popup.surface === surface && !popup.closeRequested && !popup.releasing && Boolean(surface?.root.isConnected));
      if (!base || !leaf) { return base; }
      if (workspace.getLeafById(leaf.id) !== leaf || leaf.workspace !== workspace || leaf.parent !== parent || leaf.getRoot() !== tree || leaf.pinned !== pinned
        || workspace.getGroup(leaf) !== group || leafMenuIntent(leaf) !== intent || !leaf.isVisible() || leaf.containerEl.ownerDocument !== document) { return false; }
      if (transitioning && viewFile instanceof TFile && viewFile.path === viewFilePath) {
        const affected = viewFile === transitioning || transitioning instanceof TFolder && viewFilePath!.startsWith(transitioning.path + "/");
        if (affected && leaf.view !== view && leaf.view.getViewType() === "empty" && leaf.view.isLoaded && leaf.view.containerEl.isConnected && leaf.view.containerEl.ownerDocument === document) {
          // Called by the writer immediately after its prepared view commit, never by a later observer.
          view = leaf.view; viewFile = (view as { file?: unknown }).file; viewFilePath = viewFile instanceof TFile ? viewFile.path : null;
        }
      }
      return leaf.view === view && Boolean(view?.isLoaded) && Boolean(view?.containerEl.isConnected) && view?.containerEl.ownerDocument === document
        && (view as { file?: unknown } | undefined)?.file === viewFile && (!(viewFile instanceof TFile) || viewFile.path === viewFilePath);
    };
    vault.assertWritable("file-management");
    if (!this.root || !(file instanceof TFile || file instanceof TFolder) || file instanceof TFolder && file.isRoot() || file.vault !== vault || vault.getAbstractFileByPath(file.path) !== file || !this.base() || !this.origin() || !this.sourceOrigin()) { throw changed(); }
  }

  start(): void {
    this.release = this.app.registerLeaveGuard(async () => { this.cancel(); await Promise.allSettled([this.task]); if (this.cleanupError) { throw this.cleanupError; } });
    let begin!: () => void;
    const running = new Promise<boolean>((resolve, reject) => { begin = () => { void this.run().then(resolve, reject); }; });
    this.task = running.finally(async () => {
      this.phase = "finished"; const modal = this.modal; this.modal = null; modal?.release();
      try { await modal?.whenIdle?.(); }
      catch (error) { this.cleanupError = new DeletionCleanupError(error); throw this.cleanupError; }
      finally { this.release?.(); this.release = null; requests.get(this.app)?.delete(this); if (opened.get(this.document) === this) { opened.delete(this.document); } }
    });
    // Install the real pending promise before a plugin-facing synchronous lookup can reenter.
    begin();
  }
  cancel(): void { this.retired = true; this.modal?.release(); }
  current(mutation?: WorkspaceFileMutation): boolean {
    if (this.retired) { return false; }
    const current = opened.get(this.document) === this && this.base(mutation) && this.origin() && (this.acknowledgedPrimary || this.sourceOrigin())
      && [...this.removed].every(path => !this.app.vault.getAbstractFileByPathInsensitive(path));
    if (!current) { this.retired = true; } return current;
  }
  private requireCurrent(): void { if (!this.current(this.mutation)) { throw changed(); } }
  private previewCurrent(): boolean {
    if (this.retired || opened.get(this.document) !== this) { return false; }
    // The writer refreshes metadata before offering its mutation token. A
    // preview may retire in that interval, but cannot retire the deletion or
    // its captured sources on behalf of the writer's later current callback.
    if (!this.base(this.mutation) || !this.origin()) { return false; }
    if (this.mutation && this.app.workspace.ownsFileMutation(this.mutation)) {
      // Snapshot observers run before the writer delivers its removal receipt.
      // Check the live scope without retiring the offered identities in that interval.
      // The writer's current callback remains the authority for every storage action.
      return true;
    }
    return this.current() && this.attachmentCapture?.current() === true;
  }
  private metadataComplete(): void {
    if (this.app.metadataCache.getIssues().length) { throw new Error("Resolve the vault's metadata errors before removing unlinked attachments. Any completed primary removal was retained."); }
  }

  private async run(): Promise<boolean> {
    const vault = this.app.vault, prompt = vault.getConfig("promptDelete"), trash = vault.getConfig("trashOption"), attachments = vault.getConfig("deleteUnlinkedAttachments");
    this.requireCurrent();
    if (prompt) {
      this.phase = "confirmation";
      const modal = new FileDeletionModal(this.app, this.file, trash, () => this.current()); this.modal = modal;
      const accepted = await modal.prompt(this.document); await modal.whenIdle?.(); this.modal = null;
      if (!accepted) { return false; }
      this.requireCurrent();
      if (modal.doNotAskAgain) {
        await this.configuration.update("app", data => { this.requireCurrent(); data.promptDelete = false; });
        this.requireCurrent();
      }
    }
    this.phase = "removing";
    await this.app.metadataCache.refresh(); this.requireCurrent();
    const candidates = deletionCandidates(this.app, this.file);
    if ((attachments === "ask" || attachments === "always") && candidates.length) { this.metadataComplete(); }
    const primary = await this.prepare([this.file]);
    if (!await this.remove(primary, this.file)) { return true; }
    this.requireCurrent();
    if (attachments !== "ask" && attachments !== "always") { return true; }
    const unlinked = unlinkedDeletionCandidates(this.app, candidates);
    if (!unlinked.length) { return true; }
    this.metadataComplete();
    this.attachmentCapture = captureFileMove(this.app, unlinked, this.document, undefined, () => this.current(this.mutation));
    if (!this.attachmentCapture) { throw changed(); }
    if (attachments === "always") {
      await this.removeAttachments(unlinked); return true;
    }
    this.phase = "attachments";
    const modal = new AttachmentDeletionModal(this.app, unlinked, () => this.current() && this.attachmentCapture?.current() === true, async selected => {
      this.phase = "removing";
      try { await this.removeAttachments(selected); }
      finally { this.phase = "attachments"; }
    }, () => this.completed, () => this.previewCurrent()); this.modal = modal;
    await modal.prompt(this.document); await modal.whenIdle?.(); this.modal = null;
    // Cancelling this second prompt deliberately retains the primary removal.
    return true;
  }

  private async removeAttachments(files: readonly TFile[]): Promise<void> {
    this.requireCurrent();
    if (!this.attachmentCapture?.current()) { throw changed(); }
    const remaining = files.filter(file => !this.removed.has(file.path));
    if (remaining.some(file => this.app.vault.getFileByPath(file.path) !== file || !this.attachmentCapture!.entries.some(entry => entry.file === file))) { throw changed(); }
    const current = unlinkedDeletionCandidates(this.app, remaining);
    if (!current.length) { return; }
    this.metadataComplete();
    const group = await this.prepare(current);
    for (const file of current) {
      this.requireCurrent(); this.metadataComplete();
      if (unlinkedDeletionCandidates(this.app, [file]).length) { await this.remove(group, file); }
    }
  }

  private async prepare(files: readonly TAbstractFile[]): Promise<{ captured: CapturedFileMove; plans: Plan[] } | null> {
    if (!files.length) { return null; }
    this.requireCurrent();
    const captured = captureFileMove(this.app, files, this.document, undefined, () => this.current(this.mutation));
    if (!captured) { throw changed(); }
    const allFiles = files.flatMap(file => file instanceof TFolder ? this.app.vault.folderFiles(file) : [file as TFile]);
    const maximum = (getBrowserHost() ? 128 : 512) * 1024 * 1024;
    const folders = files.flatMap(file => file instanceof TFolder ? [file.path, ...removalFolders(file)] : []);
    if (files.length > 4096 || allFiles.length > 4096 || folders.length + allFiles.length > 16384 || allFiles.reduce((sum, file) => sum + file.stat.size, 0) > maximum) { throw new Error("Review up to 4,096 saved files, 16,384 entries and " + maximum / 1024 / 1024 + " MiB per deletion request."); }
    requireCleanRemovalSources(this.app, allFiles);
    const plans: Plan[] = [];
    for (const entry of captured.entries) {
      const plan: Plan = entry.file instanceof TFolder ? { entry, manifest: await this.app.vault.folderManifest(entry.file), folders: removalFolders(entry.file) }
        : { entry, version: (await this.app.vault.getFileInfo(entry.file as TFile)).version };
      if (!captured.current()) { throw changed(); } requireCleanRemovalSources(this.app, allFiles); this.verifySaved(plan); plans.push(plan);
    }
    // The entire chosen phase is rechecked before its first mutation, even when no prompt was shown.
    for (const plan of plans) {
      if (plan.entry.file instanceof TFolder) {
        if (!sameRemovalManifest(plan.manifest!, await this.app.vault.folderManifest(plan.entry.file)) || !sameRemovalFolders(plan.folders!, removalFolders(plan.entry.file))) { throw changed(); }
      } else if ((await this.app.vault.getFileInfo(plan.entry.file as TFile)).version !== plan.version) { throw new Error("A selected file changed before deletion. Review its current contents; nothing else was removed."); }
      if (!captured.current()) { throw changed(); } requireCleanRemovalSources(this.app, allFiles); this.verifySaved(plan);
    }
    return { captured, plans };
  }
  private verifySaved(plan: Plan): void {
    for (const item of plan.manifest ?? [{ path: plan.entry.path, version: plan.version }]) {
      const cached = this.app.metadataCache.getDocument(item.path), session = this.app.workspace.sessions.get(item.path);
      if (cached && cached.document.version !== item.version || session && session.document.version !== item.version) { throw new Error('"' + item.path + '" changed on disk. Reload it before deletion.'); }
    }
  }
  private async remove(group: { captured: CapturedFileMove; plans: Plan[] } | null, file: TAbstractFile): Promise<boolean> {
    if (!group) { return false; }
    const plan = group.plans.find(plan => plan.entry.file === file); if (!plan) { throw changed(); }
    this.requireCurrent();
    const mode = deletionMode(this.app.vault.getConfig("trashOption"), this.app.vault.supportsSystemTrash);
    if (!mode) { return false; }
    let receipt: FileRemovalReceipt | undefined;
    await this.app.fileManager.removeReviewedEntry(file, mode, {
      version: plan.version, manifest: plan.manifest, folders: plan.folders,
      current: mutation => {
        this.mutation = mutation;
        return this.current(mutation) && group.captured.current(mutation) && (file === this.file || this.attachmentCapture?.current(mutation) === true
          && this.app.metadataCache.getIssues().length === 0 && unlinkedDeletionCandidates(this.app, [file as TFile]).length === 1);
      },
      acknowledged: acknowledged => {
        if (receipt || acknowledged.path !== plan.entry.path || acknowledged.kind !== plan.entry.kind || acknowledged.mode !== mode
          || mode === "vault" && !acknowledged.storedPath?.startsWith(".trash/") || mode === "permanent" && acknowledged.storedPath !== null
          || this.app.vault.getAbstractFileByPathInsensitive(plan.entry.path)) { throw new Error("The deletion response differs from the reviewed source. Inspect current locations before retrying."); }
        receipt = Object.freeze({ ...acknowledged }); this.completed.push(receipt); this.removed.add(plan.entry.path);
        if (this.modal instanceof AttachmentDeletionModal) { this.modal.refreshReceipts?.(); }
        if (file === this.file && plan.entry.path === this.initialFilePath) { this.acknowledgedPrimary = true; }
        this.owner.acknowledged?.(receipt);
        group.captured.acknowledgeRemoval(plan.entry);
        if (file !== this.file && this.attachmentCapture) {
          const offered = this.attachmentCapture.entries.find(entry => entry.file === file); if (!offered) { throw changed(); }
          this.attachmentCapture.acknowledgeRemoval(offered);
        }
      },
      transitioned: () => { if (!receipt) { return; } if (!this.base(this.mutation, file)) { this.retired = true; throw changed(); } this.owner.transitioned?.(file, this.mutation, receipt); },
    });
    this.mutation = undefined;
    if (!receipt) { throw new Error("The deletion response was not acknowledged. Inspect current locations before retrying."); }
    this.requireCurrent();
    return true;
  }
}
