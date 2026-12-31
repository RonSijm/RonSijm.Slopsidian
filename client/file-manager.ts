import type { App } from "./app";
import { mutateAdapterWorkspace } from "./adapter-mutation-workspace";
import type { AdapterOperationRequest } from "./adapter-operations";
import { canUseNativeFiles, captureNativeFileAction } from "./native-file-actions";
import { reportError } from "./dom";
import { composerFragment, composerHeading, composerTemplate, insertMarkdown, parseMarkdown, renameFrontmatterProperty, updateFrontmatter, type SourceRange } from "./markdown";
import { propertyName } from "./property-types";
import { copyViewData, getBrowserHost, type VaultConfigurationDocument, type VaultDocument, type VaultFileEdit } from "./contracts";
import { captureWriteOptions, type DataWriteOptions } from "./write-options";
import { normalizePath, TAbstractFile, TFile, TFolder, type FolderManifestEntry } from "./vault";
import { FileView, TextFileView } from "./views";
import { MarkdownView, type WorkspaceFileMutation } from "./workspace";
import { createLinkResolver, createLinkRewriteContext, fileLinktext, linkTextFormat, newLinkedNotePath, relocateMarkdownLinks, resolveSubpath, rewriteFileLinks, rewriteFolderLinks, rewriteSectionLinks } from "./links";
import { Modal, Notice } from "./ui";
import { rewriteCanvasFolderReferences, rewriteCanvasReferences } from "./canvas-model";
import { Menu } from "./menu";
import { FileLinkUpdatePrompt } from "./file-link-update";
import type { VaultTrashRestoreReview, VaultTrashRestoreItem, VaultTrashRestoreResult } from "./contracts";
import type { VaultTrashItemsReview, VaultTrashItemReviewItem, VaultTrashItemRestoreResult } from "./trash-recovery-contracts";
import { requireCleanRemovalSources, removalFolders, sameRemovalFolders, sameRemovalManifest, type FileRemovalMode, type ReviewedFileRemoval } from "./file-removal-model";
import { captureFileMenuSource, setFileMenuSource, type FileMenuSource } from "./file-menu-source";
import type { WorkspaceLeaf } from "./workspace";
import { leafMenuIntent } from "./leaf-menu-intent";
import { ownerDoc } from "./realm";
import { cancelDeletionRequests, promptForDeletion as requestDeletion, promptForDeletionSelection as requestSelectedDeletion, whenDeletionIdle, type DeletionOwner } from "./deletion-policy";
import { prepareBaseReferenceEdits } from "./bases-reference-transaction";

type OwnedReviewedRemoval = ReviewedFileRemoval & { transitioned?: () => void };

const FOLDER_LINK_UPDATE_LIMIT = 256;
/** An explicit chooser move keeps drafts and verifies the reviewed stored versions. */
export interface ReviewedFileMove {
  current: (mutation: WorkspaceFileMutation) => boolean;
  version?: string;
  manifest?: readonly FolderManifestEntry[];
  folders?: readonly string[];
  acknowledged: (documents: readonly VaultDocument[]) => void;
}
export interface ReviewedFileCopy {
  current: (mutation: WorkspaceFileMutation) => boolean;
  version?: string;
  manifest?: readonly FolderManifestEntry[];
  folders?: readonly string[];
  acknowledged: (copied: TAbstractFile) => void;
}

function sameMoveManifest(left: readonly FolderManifestEntry[], right: readonly FolderManifestEntry[]): boolean {
  const expected = new Map(left.map(item => [item.path, item.version]));
  return expected.size === left.length && left.length === right.length && right.every(item => expected.get(item.path) === item.version);
}
export interface NoteComposition {
  root: string;
  source: TFile;
  sourcePath: string;
  sourceText: string;
  sourceVersion: string;
  dirty: boolean;
  targetPath: string;
  create: boolean;
  selection: SourceRange | null;
  placement: "append" | "prepend";
  replacement: "link" | "embed" | "none";
  template: string;
}

export class FileManager {
  private readonly operations = new Map<string, Promise<void>>();
  private readonly navigationMenus = new WeakSet<Menu>();
  private readonly windowMenus = new WeakSet<Menu>();
  private readonly copyRenameOwners = new WeakSet<TAbstractFile>();
  private batch: Promise<void> | null = null;
  private modal: Modal | null = null;
  private linkPrompt: FileLinkUpdatePrompt | null = null;

  constructor(readonly app: App) {}

  getNewNotePath(name: string, sourcePath = this.app.workspace.getActiveFile()?.path ?? "", linked = false): string {
    if (typeof name !== "string") { throw new Error("Enter a name for the new Markdown note."); }
    const path = name.trim().replaceAll("\\", "/");
    const target = linked || /\.md$/i.test(path) ? path : path + ".md";
    if (!path) { return newLinkedNotePath({ path: "", subpath: "" }, sourcePath); }
    const explicit = newLinkedNotePath({ path: target, subpath: "" }, sourcePath);
    if (path.includes("/")) { return explicit; }
    const parent = this.getNewFileParent(sourcePath, target).path;
    return newLinkedNotePath({ path: target, subpath: "" }, sourcePath, parent);
  }

  createLinkedNote(name: string, sourcePath: string, review?: { expectedPath: string; guard: () => boolean; created?: (file: TFile) => void }): Promise<TFile> {
    const source = this.app.vault.getFileByPath(sourcePath);
    return this.mutate(async () => {
      if (source && this.app.vault.getFileByPath(source.path) !== source) { throw new Error("The source note changed before its link could be created."); }
      const path = this.getNewNotePath(name, source?.path ?? sourcePath, true);
      if (review && (path !== review.expectedPath || !review.guard())) { throw new Error("The note or its destination changed before creation. No note was created."); }
      const created = await this.app.vault.create(path, "");
      review?.created?.(created);
      return created;
    });
  }

  /** Explicit reviewed creation without saving or rejecting unrelated dirty views. */
  createReviewedLinkedNote(name: string, sourcePath: string, review: {
    expectedPath: string; guard: (ownedMutation: boolean) => boolean;
    attempting: () => void; acknowledged: (document: VaultDocument) => void;
  }): Promise<TFile> {
    const root = this.app.vault.rootPath, source = this.app.vault.getFileByPath(sourcePath);
    const current = (ownedMutation: boolean): boolean => Boolean(root && root === this.app.vault.rootPath && !this.app.changingVault
      && source && source.path === sourcePath && source.extension.toLowerCase() === "md" && this.app.vault.getFileByPath(sourcePath) === source
      && review.expectedPath === this.getNewNotePath(name, sourcePath, true) && review.guard(ownedMutation));
    try {
      this.app.vault.assertWritable("file-management");
      if (this.batch || !current(false)) { throw new Error("The new destination review changed. No note was created."); }
    } catch (error) { return Promise.reject(error); }
    let operation: Promise<TFile>;
    try {
      operation = this.app.workspace.withFileMutation(async () => {
        this.app.vault.assertWritable("file-management");
        if (!current(true) || this.app.vault.getAbstractFileByPath(review.expectedPath)) { throw new Error("The new destination is no longer absent. No note was created."); }
        const parent = review.expectedPath.slice(0, review.expectedPath.lastIndexOf("/"));
        if (review.expectedPath.includes("/") && !this.app.vault.getFolderByPath(parent)) { throw new Error("Choose an existing folder for the new destination."); }
        const exists = await this.app.vault.adapter.exists(review.expectedPath);
        if (exists || !current(true) || this.app.vault.getAbstractFileByPath(review.expectedPath)) { throw new Error("The source, placement or missing destination changed. No note was created."); }
        this.app.vault.assertWritable("file-management");
        review.attempting();
        const created = await this.app.vault.create(review.expectedPath, "", review.acknowledged);
        await this.app.metadataCache.refresh();
        return created;
      });
    } catch (error) { return Promise.reject(error); }
    const batch = operation.then(() => {});
    this.batch = batch;
    const remove = (): void => { if (this.batch === batch) { this.batch = null; } };
    batch.then(remove, remove);
    return operation.finally(remove);
  }

  /** Reviewed target edit for an explicitly selected new block reference. */
  assignBlockId(file: TFile, expectedText: string, change: (content: string) => string, review: { guard: () => boolean; written?: (document: VaultDocument) => void }): Promise<VaultDocument> {
    return this.assignMarkdownSubpath(file, expectedText, change, review);
  }

  /** Optimistic target edit shared by explicit heading and block authoring. */
  assignMarkdownSubpath(file: TFile, expectedText: string, change: (content: string) => string, review: { guard: () => boolean; written?: (document: VaultDocument) => void }): Promise<VaultDocument> {
    const path = file.path, root = this.app.vault.rootPath;
    return this.mutate(async () => {
      this.requireFile(file);
      if (file.path !== path || root !== this.app.vault.rootPath || file.extension.toLowerCase() !== "md" || typeof expectedText !== "string" || typeof change !== "function") {
        throw new Error("The target note changed before its reference could be added.");
      }
      const document = await this.app.vault.readDocument(path);
      this.requireFile(file);
      const session = this.app.workspace.sessions.get(path);
      if (file.path !== path || root !== this.app.vault.rootPath || document.content !== expectedText
        || session && (session.originRoot !== root || session.isReloading || session.dirty || session.text !== expectedText)
        || review.guard() !== true) {
        throw new Error("The source or target note changed. No target edit was added.");
      }
      const updated: unknown = change(document.content);
      if (typeof updated !== "string" || updated === document.content) { throw new Error("A target edit requires a current synchronous text change."); }
      // No asynchronous boundary separates the final owner proof from the
      // optimistic write. A later source change retains the acknowledged change.
      if (review.guard() !== true || root !== this.app.vault.rootPath || file.path !== path) {
        throw new Error("The source or target note changed. No target edit was added.");
      }
      const written = await this.app.vault.writeDocument(path, updated, document.version, false);
      review.written?.(written);
      this.app.workspace.acceptExternalDocuments([written], true);
      return written;
    });
  }

  getNewFileParent(sourcePath: string, newFilePath?: string): TFolder {
    if (typeof sourcePath !== "string" || newFilePath !== undefined && typeof newFilePath !== "string") {
      throw new Error("New-file locations require vault-relative text paths.");
    }
    if (!this.app.vault.rootPath || this.app.changingVault) { throw new Error("Wait for the selected vault to finish loading."); }
    const name = newFilePath?.replaceAll("\\", "/").split("/").at(-1) ?? "";
    const dot = name.lastIndexOf(".");
    if (dot > 0 && dot < name.length - 1 && name.slice(dot + 1).toLowerCase() !== "md") {
      throw new Error("Only Markdown new-file parent selection is supported yet.");
    }
    const location = this.app.vault.getConfig("newFileLocation");
    if (location === "root") { return this.app.vault.getRoot(); }
    if (location === "folder") {
      const folder = this.app.vault.getConfig("newFileFolderPath");
      if (typeof folder !== "string") { throw new Error("The configured new-note folder must be a vault path."); }
      return this.app.vault.getFolderByPath(normalizePath(folder)) ?? this.app.vault.getRoot();
    }
    if (location === "current") {
      const path = normalizePath(sourcePath);
      const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      return this.app.vault.getFolderByPath(parent) ?? this.app.vault.getRoot();
    }
    throw new Error("The configured new-note location must be root, current or folder.");
  }

  adapterOperation(request:AdapterOperationRequest):Promise<void>{
    const vault=this.app.vault,root=vault.rootPath,owner=vault.getAdapterOwner();
    return this.mutate(mutation=>{if(this.app.vault!==vault||vault.rootPath!==root||vault.getAdapterOwner()!==owner)throw new Error("The selected vault changed before its adapter operation.");return mutateAdapterWorkspace(this.app,request,mutation);},"preserve");
  }

  private mutate<T>(action: (mutation: WorkspaceFileMutation) => Promise<T>, saveOpenFiles: boolean | "preserve" = true): Promise<T> {
    try { this.app.vault.assertWritable("file-management"); } catch (error) { return Promise.reject(error); }
    if (this.batch) { return Promise.reject(new Error("Wait for the current file or vault-wide property operation to finish.")); }
    const root = this.app.vault.rootPath;
    let operation: Promise<T>;
    try {
      operation = this.app.workspace.withFileMutation(async mutation => {
        if (!root || root !== this.app.vault.rootPath || this.app.changingVault) { throw new Error("Wait for the selected vault to finish loading."); }
        this.app.vault.assertWritable("file-management");
        if (saveOpenFiles === true) { await this.app.saveAll(); }
        else if (saveOpenFiles === false && this.app.workspace.hasUnsavedChanges) { throw new Error("Save or reload unsaved views before applying a planned Markdown batch. No notes were changed."); }
        await this.app.metadataCache.refresh();
        await this.app.metadataCache.pause();
        let failure: unknown;
        let failed = false;
        try {
          if (root !== this.app.vault.rootPath || this.app.changingVault) { throw new Error("The vault changed before its files could be updated."); }
          return await action(mutation);
        } catch (error) {
          failed = true;
          failure = error;
          throw error;
        } finally {
          try {
            if (root === this.app.vault.rootPath && !this.app.changingVault) { await this.app.metadataCache.refresh(); }
          } catch (error) {
            if (failed) { throw new AggregateError([failure, error], "The file operation failed and its refreshed inventory could not be loaded."); }
            throw error;
          } finally {
            if (!this.app.changingVault) { this.app.metadataCache.resume(); }
          }
        }
      });
    } catch (error) { return Promise.reject(error); }
    const batch = operation.then(() => {});
    this.batch = batch;
    const remove = (): void => { if (this.batch === batch) { this.batch = null; } };
    batch.then(remove, remove);
    // Sequential callers may start another rename as soon as this promise
    // settles. Release the batch before returning control to those callers.
    return operation.finally(remove);
  }

  private requireFile(file: TAbstractFile): asserts file is TFile {
    this.app.vault.assertWritable();
    if (!(file instanceof TFile)) { throw new Error("This operation requires a file; folders support only rename/move and permanent deletion."); }
    if (file.vault !== this.app.vault || this.app.vault.getAbstractFileByPath(file.path) !== file) { throw new Error("This file is no longer in the selected vault."); }
  }

  createFolder(path: string, originCurrent?: () => boolean): Promise<TFolder> {
    return this.mutate(() => {
      if (originCurrent && !originCurrent()) { throw new Error("The folder creation source changed. No folder was created."); }
      return this.app.vault.createDirectory(path.replaceAll("\\", "/"));
    }, originCurrent ? "preserve" : true);
  }

  /** Contextual creation uses the captured folder/window, never the global placement or a draft save. */
  async createContextNote(folder: TFolder, leaf: WorkspaceLeaf | null, originCurrent: () => boolean = () => true): Promise<TFile> {
    const app = this.app, vault = app.vault, workspace = app.workspace, core = app.core, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, parentPath = folder.path;
    const view = leaf?.view, parent = leaf?.parent, tree = leaf?.getRoot(), document = view?.containerEl.ownerDocument;
    const pinned = leaf?.pinned, group = leaf ? workspace.getGroup(leaf) : null, intent = leafMenuIntent(leaf ?? undefined);
    const type = workspace.viewTypeForExtension("md"), creator = type ? workspace.registeredViewCreators[type] : undefined;
    let retired = false;
    const current = (): boolean => Boolean(!retired && root && leaf && app.vault === vault && app.workspace === workspace && app.core === core
      && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && !vault.readOnly && !app.changingVault && !core.busy
      && !workspace.isChangingLayout && workspace.layoutReady && originCurrent() && folder.vault === vault && folder.path === parentPath
      && vault.getFolderByPath(parentPath) === folder && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree
      && leaf.pinned === pinned && workspace.getGroup(leaf) === group && leafMenuIntent(leaf) === intent
      && type && (type === "markdown" || creator) && workspace.viewTypeForExtension("md") === type && workspace.registeredViewCreators[type] === creator
      && view?.isLoaded && view.containerEl.isConnected && view.containerEl.ownerDocument === document && document?.defaultView && !document.defaultView.closed);
    if (this.batch || workspace.isChangingFiles || !current()) { throw new Error("Choose a current writable folder and Files window before creating a note."); }
    const retire = (entry: unknown): void => { if (entry === folder) retired = true; };
    const refs = [vault.on("rename", retire), vault.on("delete", retire)];
    try {
    const targetPath = vault.getAvailablePath((folder.isRoot() ? "" : parentPath + "/") + "Untitled", "md");
    const created = await this.mutate(() => {
      if (!current()) { throw new Error("The new note's folder or window changed. No note was created."); }
      return vault.create(targetPath, "");
    }, "preserve");
    // A genuine storage acknowledgement survives later owner/provider retirement.
    if (!current()) { new Notice(`Created '${created.path}'. Its original window changed before opening.`); return created; }
    try {
      const target = workspace.createTab(parent!);
      await target.openFile(created, { active: false });
      if (current() && workspace.getLeafById(target.id) === target && target.parent === parent && target.getRoot() === tree
        && target.view.containerEl.ownerDocument === document && target.view instanceof FileView && target.view.file === created) {
        workspace.setActiveLeaf(target, { focus: true });
        if (target.view instanceof MarkdownView) target.view.setMode("source");
        // A fresh note uses the same draft-preserving rename path as a fresh copy.
        this.copyRenameOwners.add(created);
        try { target.view.setEphemeralState({ rename: "all" }); }
        finally { this.copyRenameOwners.delete(created); }
      }
    } catch (error) { new Notice(`Created '${created.path}', but its view could not open: ${error instanceof Error ? error.message : String(error)}`); }
    return created;
    } finally { for (const ref of refs) vault.offref(ref); }
  }

  canMakeCopy(file: TAbstractFile | null): boolean {
    const app = this.app, workspace = app.workspace, vault = app.vault;
    return Boolean(file && (file instanceof TFile || file instanceof TFolder && !file.isRoot()) && file.vault === vault && vault.getAbstractFileByPath(file.path) === file
      && vault.rootPath && !vault.readOnly && !app.changingVault && !app.core.busy && !this.batch && workspace.layoutReady && !workspace.isChangingLayout && !workspace.isChangingFiles);
  }

  /** The stored source stays intact; follow-up navigation belongs only to this request's still-current UI. */
  async makeCopy(file: TAbstractFile, newTab = false, originCurrent: () => boolean = () => true): Promise<TAbstractFile> {
    if (!this.canMakeCopy(file) || !originCurrent()) { throw new Error("Copy a current writable file or folder after workspace operations finish."); }
    const app = this.app, vault = app.vault, workspace = app.workspace, core = app.core, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, path = file.path;
    const active = workspace.activeLeaf, activeView = active.view, parent = active.parent, tree = active.getRoot(), document = activeView.containerEl.ownerDocument, modal = this.modal;
    const activeFile = activeView instanceof FileView ? activeView.file : null, activePath = activeFile?.path, session = active.session, pinned = active.pinned, group = workspace.getGroup(active);
    const history = [...active.history], historyIndex = active.historyIndex;
    const editor = activeView instanceof MarkdownView ? activeView.editor.cm : null, editorDoc = editor?.state.doc, selection = editor?.state.selection;
    const target = file instanceof TFile ? vault.getAvailablePath(file.extension ? path.slice(0, -file.extension.length - 1) : path, file.extension) : vault.getAvailablePath(path);
    const current = (): boolean => app.vault === vault && app.workspace === workspace && app.core === core && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
      && !vault.readOnly && !app.changingVault && !core.busy && file.path === path && vault.getAbstractFileByPath(path) === file && originCurrent();
    let allowedActive = active, changedSelection = false;
    const ref = workspace.on("active-leaf-change", (leaf: unknown) => { if (leaf !== allowedActive) { changedSelection = true; } });
    const mayPresent = (): boolean => current() && !changedSelection && this.modal === modal && workspace.activeLeaf === active && active.view === activeView
      && active.parent === parent && active.getRoot() === tree && workspace.getLeafById(active.id) === active && activeView.containerEl.isConnected
      && active.session === session && active.pinned === pinned && workspace.getGroup(active) === group
      && active.historyIndex === historyIndex && active.history.length === history.length && active.history.every((entry, index) => entry === history[index])
      && (!(activeView instanceof FileView) || activeView.file === activeFile && activeFile?.path === activePath)
      && (!editor || editor.state.doc === editorDoc && Boolean(selection?.eq(editor.state.selection)))
      && activeView.containerEl.ownerDocument === document && !document.defaultView?.closed;
    try {
      const copied = await this.mutate(async () => {
        if (!current()) { throw new Error("The selected copy source or workspace changed before copying. No copy was requested."); }
        return vault.copy(file, target);
      }, "preserve");
      if (!mayPresent()) { return copied; }
      this.copyRenameOwners.add(copied);
      try {
        const type = copied instanceof TFile ? workspace.viewTypeForExtension(copied.extension) : null;
        if (copied instanceof TFolder || !type || type !== "markdown" && !workspace.registeredViewCreators[type]) {
          this.editDialog("rename", copied, "", "all");
          return copied;
        }
        // Files can own focus while getLeaf(false) resolves a different file pane.
        // Inspect that actual destination before openFile can save its current note.
        const candidate = activeView instanceof FileView ? active : newTab ? workspace.getLeaf("tab") : workspace.getLeaf(false);
        const dirty = Boolean(candidate.session?.dirty || candidate.view instanceof TextFileView && candidate.view.hasUnsavedChanges);
        const leaf = (newTab && activeView instanceof FileView) || candidate.pinned || dirty ? workspace.createTab(candidate.parent) : candidate;
        const targetParent = leaf.parent, targetTree = leaf.getRoot();
        allowedActive = leaf;
        try {
          await leaf.openFile(copied as TFile, { active: true });
          if (current() && !changedSelection && this.modal === modal && workspace.activeLeaf === leaf && workspace.getLeafById(leaf.id) === leaf
            && leaf.parent === targetParent && leaf.getRoot() === targetTree && leaf.view.containerEl.isConnected && !leaf.view.containerEl.ownerDocument.defaultView?.closed
            && leaf.view instanceof FileView && leaf.view.file === copied && !leaf.session?.dirty && !(leaf.view instanceof TextFileView && leaf.view.hasUnsavedChanges)) {
            leaf.view.setEphemeralState({ rename: "all" });
          }
        } catch (error) {
          // A genuine stored copy survives renderer/provider loading failure.
          if (current() && !changedSelection && this.modal === modal && vault.getAbstractFileByPath(copied.path) === copied) { this.editDialog("rename", copied, "", "all"); }
          new Notice(`Created '${copied.path}', but its view could not open: ${error instanceof Error ? error.message : String(error)}`);
        }
      } finally { this.copyRenameOwners.delete(copied); }
      return copied;
    } finally { workspace.offref(ref); }
  }

  /** A batch review copies saved bytes without follow-up navigation, rename, or draft saves. */
  copyReviewedEntry(file: TAbstractFile, target: string, review: ReviewedFileCopy): Promise<TAbstractFile> {
    const vault = this.app.vault, root = vault.rootPath, path = file.path;
    return this.mutate(async mutation => {
      const current = (): boolean => this.app.vault === vault && vault.rootPath === root && file.path === path && file.vault === vault
        && vault.getAbstractFileByPath(path) === file && review.current(mutation);
      if (!current() || !(file instanceof TFile || file instanceof TFolder && !file.isRoot())) { throw new Error("The reviewed copy source changed."); }
      let folders: readonly string[] | undefined;
      if (file instanceof TFile) {
        const info = await vault.getFileInfo(file);
        if (!current() || info.version !== review.version) { throw new Error("A reviewed source file changed before copying."); }
      } else {
        const manifest = await vault.folderManifest(file as TFolder);
        if (!current() || !review.manifest || !sameMoveManifest(manifest, review.manifest)) { throw new Error("A reviewed source folder changed before copying."); }
        folders = review.folders ?? removalFolders(file as TFolder);
        if (!sameRemovalFolders(removalFolders(file as TFolder), folders)) { throw new Error("The reviewed copy's descendant folders changed."); }
      }
      if (vault.getAbstractFileByPathInsensitive(target) || await vault.adapter.exists(target)) { throw new Error("A planned copy destination is now present: " + target + ". Inspect it before retrying; no copy was repeated."); }
      if (!current()) { throw new Error("The Files selection changed before copying."); }
      return vault.copy(file, target, review.acknowledged, { version: review.version, manifest: review.manifest, folders });
    }, "preserve");
  }

  private requireCleanCopyRename(paths: readonly string[], move = false): void {
    const selected = new Set(paths.map(path => path.toLowerCase())), workspace = this.app.workspace;
    const dirty = [...workspace.sessions].filter(([path, session]) => selected.has(path.toLowerCase()) && session.dirty).map(([path]) => path);
    for (const leaf of workspace.leaves()) {
      if (leaf.view instanceof TextFileView && leaf.view.file && selected.has(leaf.view.file.path.toLowerCase()) && leaf.view.hasUnsavedChanges) { dirty.push(leaf.view.file.path); }
    }
    if (dirty.length) { throw new Error((move ? "Updating links would change unsaved drafts. Save or reload these notes, or choose not to update links: " : "The copy's rename would affect unsaved drafts. Save or reload these notes, or turn link updates off for independent notes: ") + [...new Set(dirty)].join(", ")); }
  }

  applyMarkdownEdits(root: string, edits: readonly VaultFileEdit[]): Promise<VaultDocument[]> {
    return this.mutate(async () => {
      if (root !== this.app.vault.rootPath) { throw new Error("The selected vault changed after the Markdown batch was planned. No notes were changed."); }
      if (this.app.workspace.hasUnsavedChanges) { throw new Error("An open view changed after the Markdown batch was planned. Its text was retained; no notes were changed."); }
      const documents = await this.app.vault.editDocuments(edits, documents => this.app.workspace.acceptExternalDocuments(documents));
      return documents;
    }, false);
  }

  /** One reviewed existing note; an ACK is retained before inventory/view refresh. */
  applyMarkdownEdit(root: string, edit: VaultFileEdit, options?: DataWriteOptions, review?: {
    current: () => boolean;
    acknowledged: (document: VaultDocument) => void;
  }): Promise<VaultDocument> {
    const vault = this.app.vault, workspace = this.app.workspace, owner = vault.getAdapterOwner();
    const path = edit.path, content = edit.content, version = edit.version, file = vault.getFileByPath(path);
    let captured: DataWriteOptions | undefined;
    const sameOwner = (): boolean => vault.getAdapterOwner() === owner && this.app.vault === vault && this.app.workspace === workspace
      && root === vault.rootPath && !this.app.changingVault && file instanceof TFile && file.vault === vault && file.path === path && vault.getFileByPath(path) === file;
    try {
      captured = captureWriteOptions(options, !getBrowserHost());
      if (edit.create || typeof version !== "string" || !version || typeof content !== "string" || !(file instanceof TFile) || file.extension.toLowerCase() !== "md") {
        throw new Error("A reviewed conversion updates an existing Markdown note with its exact saved version.");
      }
      if (!sameOwner() || review && review.current() !== true || !sameOwner()) { throw new Error("The reviewed conversion source changed. No note was written."); }
    } catch (error) { return Promise.reject(error); }
    return this.mutate(async () => {
      if (!sameOwner() || review && review.current() !== true || !sameOwner()) { throw new Error("The reviewed conversion source changed before writing. No note was written."); }
      if (workspace.hasUnsavedChanges) { throw new Error("An open view changed before the reviewed conversion write. Its text was retained; no note was written."); }
      const document = await vault.writeDocument(path, content, version, false, value => review?.acknowledged(value), captured);
      if (!sameOwner()) { throw new Error("The conversion was saved in its original vault, but its context changed before the view could refresh."); }
      if (workspace.hasUnsavedChanges) { throw new Error("The conversion was saved, but an open view now has unsaved changes. Its draft was retained; reload or save it before continuing."); }
      workspace.acceptExternalDocuments([document]);
      if (!sameOwner()) { throw new Error("The conversion was saved, but its context changed while its view refreshed."); }
      return document;
    }, false);
  }

  generateMarkdownLink(file: TFile, sourcePath: string, subpath = "", alias?: string): string {
    if (!(file instanceof TFile) || file.vault !== this.app.vault || this.app.vault.getFileByPath(file.path) !== file) {
      throw new Error("The link's file is not in the selected vault.");
    }
    return this.linkForPath(file.path, sourcePath, this.app.vault.getFiles(), subpath, alias);
  }

  private linkForPath(path: string, sourcePath: string, files: readonly { path: string }[], subpath = "", alias?: string): string {
    const setting = this.app.vault.getConfig("useMarkdownLinks");
    if (setting !== undefined && typeof setting !== "boolean") { throw new Error("The configured Markdown-link preference must be a Boolean."); }
    if (typeof subpath !== "string" || alias !== undefined && typeof alias !== "string") { throw new Error("Link subpaths and aliases must be text."); }
    const markdown = setting === true;
    const link = fileLinktext(files, path, sourcePath, !markdown, linkTextFormat(this.app.vault.getConfig("newLinkFormat")));
    const fragment = subpath.replace(/^#/, "");
    if (markdown) {
      const encode = (value: string): string => encodeURIComponent(value).replace(/[()]/g, character => "%" + character.charCodeAt(0).toString(16).toUpperCase());
      const target = path === sourcePath && subpath ? "" : link.split("/").map(encode).join("/");
      const suffix = subpath ? "#" + encode(fragment) : "";
      const name = path.split("/").at(-1)!;
      const label = (alias || (/\.md$/i.test(name) ? name.slice(0, -3) : "")).replace(/([\\[\]])/g, "\\$1");
      return "[" + label + "](" + target + suffix + ")";
    }
    const escape = (value: string): string => value.replace(/([\\|#\]])/g, "\\$1");
    const target = path === sourcePath && subpath ? "" : escape(link);
    const suffix = subpath ? "#" + escape(fragment) : "";
    return "[[" + target + suffix + (alias ? "|" + escape(alias) : "") + "]]";
  }

  composeNote(request: NoteComposition): Promise<TFile> {
    if (request.root !== this.app.vault.rootPath || request.source.path !== request.sourcePath || this.app.vault.getFileByPath(request.sourcePath) !== request.source) {
      return Promise.reject(new Error("The selected vault or source note changed. No composition was applied."));
    }
    const initial = this.app.workspace.sessions.get(request.sourcePath);
    if (initial && (initial.text !== request.sourceText || initial.document.version !== request.sourceVersion)) {
      return Promise.reject(new Error("The source note changed while Note composer was open. Reopen it with the intended text or selection."));
    }
    return this.mutate(async () => {
      this.requireFile(request.source);
      if (request.root !== this.app.vault.rootPath || request.source.path !== request.sourcePath) { throw new Error("The selected vault or source note changed. No composition was applied."); }
      if (!/\.md$/i.test(request.targetPath) || request.targetPath.toLowerCase() === request.sourcePath.toLowerCase()) { throw new Error("Choose a different Markdown target note."); }
      const files = this.app.vault.getFiles().map(file => ({ path: file.path }));
      const source = this.app.metadataCache.getDocument(request.sourcePath);
      if (!source || source.cache.errors.length || source.text !== request.sourceText || !request.dirty && source.document.version !== request.sourceVersion) {
        throw new Error("The source note changed or its properties are invalid. Reopen Note composer; the source was not removed.");
      }
      const occupied = this.app.vault.getAllLoadedFiles().find(file => file.path.toLowerCase() === request.targetPath.toLowerCase());
      if (request.create && occupied || !request.create && (!(occupied instanceof TFile) || occupied.path !== request.targetPath)) {
        throw new Error(request.create ? "A file or folder already exists at the new note path." : "The selected target note no longer exists.");
      }
      const target = request.create ? null : this.app.metadataCache.getDocument(request.targetPath);
      if (!request.create && (!target || target.cache.errors.length)) { throw new Error("Resolve the target note's unreadable data or invalid properties before composing."); }
      const selection = request.selection;
      const selected = selection ? composerFragment(source.text, selection.from, selection.to) : source.text;
      const subpaths = selection ? [
        ...source.cache.headings.filter(heading => {
          const section = composerHeading(source.text, heading.position.start.line, source.cache)!;
          if (resolveSubpath(source.cache, "#" + heading.heading)?.start.offset !== section.from) { return false; }
          return section.from >= selection.from && section.to <= selection.to;
        }).map(heading => "#" + heading.heading),
        ...Object.values(source.cache.blocks).filter(block => block.position.start.offset >= selection.from && block.position.end.offset <= selection.to).map(block => "#^" + block.id),
      ] : null;
      if (!selection || subpaths!.length) {
        const issues = this.app.metadataCache.getIssues();
        if (issues.length) { throw new Error("Resolve unreadable notes/properties before repairing incoming references: " + issues.map(issue => issue.path + ": " + issue.message).join("; ")); }
      }
      const rewrite = (text: string, path: string): string => subpaths
        ? rewriteSectionLinks(text, parseMarkdown(text), files, path, request.sourcePath, request.targetPath, subpaths)
        : rewriteFileLinks(text, parseMarkdown(text), files, path, request.sourcePath, request.targetPath);
      let content = subpaths
        ? rewriteSectionLinks(selected, parseMarkdown(selected), files, request.sourcePath, request.sourcePath, request.targetPath, subpaths, request.targetPath)
        : rewriteFileLinks(selected, parseMarkdown(selected), files, request.sourcePath, request.sourcePath, request.targetPath);
      let template = "";
      if (request.template) {
        const destination = createLinkResolver(this.app.vault.getMarkdownFiles())(request.template, "");
        if (!destination || destination.ambiguous) { throw new Error("The composer template is missing or ambiguous. Use its full vault path."); }
        const entry = this.app.metadataCache.getDocument(destination.file.path);
        if (!entry || entry.cache.errors.length) { throw new Error("The composer template is unreadable or has invalid properties."); }
        template = relocateMarkdownLinks(entry.text, entry.cache, files, destination.file.path, request.targetPath);
      }
      content = composerTemplate(content, template, request.source.basename, request.targetPath.split("/").at(-1)!.slice(0, -3));
      const targetText = insertMarkdown(target ? rewrite(target.text, request.targetPath) : "", content, request.placement);
      const combined = parseMarkdown(targetText);
      const transferred = subpaths ?? [...source.cache.headings.map(heading => "#" + heading.heading), ...Object.keys(source.cache.blocks).map(id => "#^" + id)];
      const templateCache = parseMarkdown(template);
      for (const subpath of new Set(transferred)) {
        if (!resolveSubpath(combined, subpath) || subpath.startsWith("#^") && (target?.cache.blocks[subpath.slice(2)] || templateCache.blocks[subpath.slice(2)]) || !subpath.startsWith("#^") && combined.headings.filter(heading => resolveSubpath({ ...combined, headings: [heading] }, subpath)).length !== 1) {
          throw new Error("A moved heading/block would be missing or ambiguous in the target. Resolve the target/template collision first: " + subpath);
        }
      }
      const edits = new Map<string, VaultFileEdit>();
      if (request.create || targetText !== target?.text) { edits.set(request.targetPath, { path: request.targetPath, version: target?.document.version ?? null, content: targetText, create: request.create }); }
      const plannedFiles = request.create ? [...files, { path: request.targetPath }] : files;
      for (const entry of this.app.metadataCache.getDocuments()) {
        const path = entry.document.file.path;
        if (path === request.targetPath || !selection && path === request.sourcePath) { continue; }
        let text = entry.text;
        if (selection && path === request.sourcePath) {
          const link = this.linkForPath(request.targetPath, request.sourcePath, plannedFiles);
          const replacement = request.replacement === "none" ? "" : (request.replacement === "embed" ? "!" : "") + link;
          text = text.slice(0, selection.from) + replacement + text.slice(selection.to);
        }
        const updated = rewrite(text, path);
        if (updated !== entry.text) { edits.set(path, { path, version: entry.document.version, content: updated }); }
      }
      for (const file of this.app.vault.getFiles().filter(file => file.extension.toLowerCase() === "canvas")) {
        const document = await this.app.vault.readDocument(file.path);
        const updated = rewriteCanvasReferences(document.content, files, file.path, request.sourcePath, request.targetPath, subpaths ?? undefined);
        if (updated !== document.content) { edits.set(file.path, { path: file.path, version: document.version, content: updated }); }
      }
      if (edits.size > 256) { throw new Error("Note composition supports up to 256 affected Markdown/Canvas files. No composition was applied."); }
      if (this.app.workspace.hasUnsavedChanges) { throw new Error("An open view changed during composition planning. Its text was retained; save it before retrying."); }
      if (selection) {
        await this.app.vault.editDocuments([...edits.values()], documents => this.app.workspace.acceptExternalDocuments(documents));
      } else {
        const staged = await this.app.workspace.stageFileTrash(request.source);
        let result;
        try {
          if (this.app.workspace.hasUnsavedChanges) { throw new Error("An open view changed while source panes were closing. No merge was applied."); }
          result = await this.app.vault.trashFile(request.source, source.document.version, [...edits.values()]);
        } catch (error) {
          const errors: unknown[] = [error];
          try { await this.app.vault.refresh(); } catch (refreshError) { errors.push(refreshError); }
          try { await staged.rollback(); } catch (restoreError) { errors.push(restoreError); }
          if (errors.length > 1) { throw new AggregateError(errors, "The merge failed and its file inventory or source views could not all be restored."); }
          throw error;
        }
        staged.commit();
        this.app.workspace.acceptExternalDocuments(result.documents);
        this.app.metadataCache.acceptFileMutation(request.source, request.sourcePath, null);
        this.app.vault.trigger("delete", request.source);
        for (const document of result.documents) {
          const file = this.app.vault.getFileByPath(document.file.path);
          if (!file) { throw new Error("A composed note is missing from the returned inventory."); }
          this.app.vault.notifyFileChanged(edits.get(file.path)?.create ? "create" : "modify", file, document.version);
        }
        this.app.workspace.trigger("file-open", this.app.workspace.getActiveFile());
      }
      const file = this.app.vault.getFileByPath(request.targetPath);
      if (!file) { throw new Error("The composed note is missing from its returned inventory."); }
      await this.app.notifyEditor();
      return file;
    });
  }

  renameFile(file: TAbstractFile, value: string, updateLinks = true, review?: { guard: () => boolean }): Promise<void> {
    return this.renameFileWithDecision(file, value, updateLinks, review);
  }

  moveReviewedEntry(file: TAbstractFile, path: string, review: ReviewedFileMove, decide: (edits: readonly VaultFileEdit[]) => Promise<boolean>, updateLinks = true): Promise<void> {
    if (typeof updateLinks !== "boolean") { return Promise.reject(new Error("Choose whether to update links before renaming files.")); }
    return this.renameFileWithDecision(file, path, updateLinks, undefined, decide, true, review);
  }

  createReviewedMoveFolder(path: string, current: (mutation: WorkspaceFileMutation) => boolean): Promise<TFolder> {
    return this.mutate(async mutation => {
      if (!current(mutation) || this.app.vault.getAbstractFileByPathInsensitive(path)) { throw new Error("The move destination changed. No folder was created."); }
      return this.app.vault.createDirectory(path);
    }, "preserve");
  }

  private renameFileWithDecision(file: TAbstractFile, value: string, updateLinks: boolean, review?: { guard: () => boolean }, decide?: (edits: readonly VaultFileEdit[]) => Promise<boolean>, preserveOpenFiles = false, moveReview?: ReviewedFileMove): Promise<void> {
    if (file instanceof TFolder) { if (review) { return Promise.reject(new Error("Reviewed note moves cannot move folders.")); } return this.renameFolder(file, value, updateLinks, decide, preserveOpenFiles, moveReview); }
    const reviewedPath = file.path;
    return this.mutate(async mutation => {
      this.requireFile(file);
      const vault = this.app.vault, root = vault.rootPath;
      if (moveReview && !moveReview.current(mutation)) { throw new Error("The move owner changed. Reopen its actions."); }
      if (review && (file.path !== reviewedPath || review.guard() !== true)) { throw new Error("The reviewed move changed. No file was moved."); }
      const path = value.replaceAll("\\", "/");
      const oldPath = file.path;
      if (path === oldPath) { return; }
      const occupied = this.app.vault.getAllLoadedFiles().find(entry => entry.path.toLowerCase() === path.toLowerCase());
      if (occupied && occupied !== file) { throw new Error("A file or folder already exists at that path."); }
      const extension = path.split("/").at(-1)?.split(".").slice(1).at(-1)?.toLowerCase() ?? "";
      if (this.app.workspace.leaves().some(leaf => leaf.view instanceof FileView && leaf.view.file === file && !leaf.view.canAcceptExtension(extension))) {
        throw new Error("Close views that do not accept the new file extension before changing it.");
      }
      const info = await this.app.vault.getFileInfo(file);
      if (moveReview && info.version !== moveReview.version) { throw new Error("The source file changed after the move was reviewed. No file was moved."); }
      const files = this.app.vault.getFiles().map(entry => ({ path: entry.path }));
      const originals = new Map(this.app.metadataCache.getDocuments().map(entry => [entry.document.file.path, entry]));
      if (updateLinks) {
        const issues = this.app.metadataCache.getIssues().filter(issue => !issue.path || issue.path.toLowerCase().endsWith(".md") && (!originals.get(issue.path) || originals.get(issue.path)!.cache.errors.length));
        if (issues.length) { throw new Error("Resolve unreadable Markdown/YAML before updating references, or explicitly turn link updates off: " + issues.map(issue => issue.path + ": " + issue.message).join("; ")); }
        if (file.extension.toLowerCase() === "md" && originals.get(oldPath)?.document.version !== info.version) {
          throw new Error("The source note changed after reference indexing. No files were moved; retry using the refreshed note.");
        }
      }
      const linkContext = updateLinks ? createLinkRewriteContext(files, { oldPath, newPath: path }) : null;
      linkContext?.assertCurrent();
      const edits = updateLinks ? [...originals.values()].flatMap(entry => {
        const content = rewriteFileLinks(entry.text, entry.cache, files, entry.document.file.path, oldPath, path, linkContext ?? undefined);
        return content === entry.text ? [] : [{ path: entry.document.file.path, version: entry.document.version, content }];
      }) : [];
      linkContext?.assertCurrent();
      if (updateLinks) {
        for (const canvas of this.app.vault.getFiles().filter(file => file.extension.toLowerCase() === "canvas")) {
          const document = await this.app.vault.readDocument(canvas.path);
          let content: string;
          try { content = rewriteCanvasReferences(document.content, files, canvas.path, oldPath, path); }
          catch (error) { throw new Error("Resolve unreadable Canvas data before updating references, or explicitly turn link updates off: " + canvas.path + ": " + (error instanceof Error ? error.message : String(error))); }
          if (content !== document.content) { edits.push({ path: canvas.path, version: document.version, content }); }
        }
      }
      let baseReferences = updateLinks ? await prepareBaseReferenceEdits(this.app, { kind: "files", files, moves: new Map([[oldPath, path]]), sourcePath: "" }, () => this.app.vault === vault && vault.rootPath === root && file.path === oldPath && (!moveReview || moveReview.current(mutation)) && (!review || review.guard()), edits) : null;
      for (const edit of baseReferences?.edits ?? []) { const at = edits.findIndex(prior => prior.path === edit.path); if (at < 0) edits.push(edit); else edits[at] = edit; }
      if (edits.length > 256) { throw new Error("A rename currently supports up to 256 affected Markdown/Canvas/Bases files. No files were moved."); }
      if (edits.length && decide && !await decide(edits)) { edits.length = 0; baseReferences = null; }
      this.requireFile(file);
      if (this.app.vault !== vault || vault.rootPath !== root || this.app.changingVault || file.path !== oldPath) { throw new Error("The selected vault or file changed during rename planning. No files were moved."); }
      this.requireCleanCopyRename([...(moveReview ? [] : [oldPath]), ...edits.map(edit => edit.path)], Boolean(moveReview));
      if (review && (file.path !== reviewedPath || review.guard() !== true)) { throw new Error("The reviewed move changed during planning. No file was moved."); }
      if (moveReview && !moveReview.current(mutation)) { throw new Error("The move owner or destination changed during planning. No file was moved."); }
      await baseReferences?.revalidate();
      const result = await this.app.vault.moveFile(file, path, info.version, edits);
      const entry = result.snapshot.files.find(entry => entry.path === file.path);
      if (!entry) { throw new Error("The moved file is absent from its returned inventory."); }
      this.app.workspace.acceptFileRename(file, oldPath, entry, result.documents);
      this.app.metadataCache.acceptFileMutation(file, oldPath, entry);
      moveReview?.acknowledged(result.documents);
      const errors: unknown[] = [];
      for (const leaf of this.app.workspace.leaves()) {
        if (leaf.view instanceof FileView && leaf.view.file === file) {
          try { await leaf.view.onRename(file); }
          catch (error) { errors.push(error); }
        }
      }
      this.app.vault.trigger("rename", file, oldPath);
      for (const document of result.documents) {
        const original = originals.get(document.file.path === file.path ? oldPath : document.file.path);
        if (original?.document.version !== document.version) {
          const changed = this.app.vault.getFileByPath(document.file.path);
          if (!changed) { throw new Error("A rewritten reference file is absent from the vault: " + document.file.path); }
          this.app.vault.notifyFileChanged("modify", changed, document.version);
        }
      }
      this.app.workspace.trigger("file-open", this.app.workspace.getActiveFile());
      await this.app.notifyEditor();
      if (errors.length) { throw new AggregateError(errors, "The file moved successfully, but an open view's rename hook failed."); }
    }, "preserve");
  }

  trashFile(file: TAbstractFile, system = false, review?: { guard: () => boolean; version: string; removed?: () => void }): Promise<void> {
    if (file instanceof TFolder) {
      if (review) { return Promise.reject(new Error("Reviewed note trash cannot remove folders.")); }
      return this.deleteFolder(file, system ? "system" : "vault");
    }
    return this.removeFile(file, system ? "system" : "vault", review);
  }

  deleteFile(file: TAbstractFile, review?: { guard: () => boolean; version: string; removed?: () => void }): Promise<void> {
    if (file instanceof TFolder) {
      if (review) { return Promise.reject(new Error("Reviewed note removal cannot remove folders.")); }
      return this.deleteFolder(file);
    }
    return this.removeFile(file, "permanent", review);
  }

  /** Original interactive preference routing; explicit Vault and reviewed methods do not add prompts. */
  promptForDeletion(file: TAbstractFile, owner?: DeletionOwner): Promise<boolean> { return requestDeletion(this.app, file, owner); }
  promptForFileDeletion(file: TFile, owner?: DeletionOwner): Promise<boolean> { return this.promptForDeletion(file, owner); }
  promptForFolderDeletion(folder: TFolder, owner?: DeletionOwner): Promise<boolean> { return this.promptForDeletion(folder, owner); }
  promptForDeletionSelection(files: readonly TAbstractFile[], owner?: DeletionOwner): Promise<boolean> { return requestSelectedDeletion(this.app, files, owner); }
  whenDeletionIdle(): Promise<void> { return whenDeletionIdle(this.app); }

  removeReviewedEntry(file: TAbstractFile, mode: FileRemovalMode, review: OwnedReviewedRemoval): Promise<void> {
    if(!["vault","system","permanent"].includes(mode)||!review||typeof review.current!=="function"||typeof review.acknowledged!=="function")return Promise.reject(new Error("A current reviewed file removal is required."));
    return file instanceof TFolder?this.deleteFolder(file,mode,review):this.removeFile(file,mode,undefined,review);
  }

  restoreTrashItem(review: VaultTrashItemsReview, item: VaultTrashItemReviewItem, guard: () => boolean, acknowledged: () => void): Promise<VaultTrashItemRestoreResult> {
    return this.mutate(async () => {
      if (!guard() || review.root !== this.app.vault.rootPath || this.app.vault.getAbstractFileByPathInsensitive(item.newPath)) throw new Error("The restore selection or destination changed. Review vault trash again.");
      const target = item.newPath.toLowerCase(), conflicts = (path: string): boolean => path.toLowerCase() === target || item.kind === "folder" && path.toLowerCase().startsWith(target + "/");
      if ([...this.app.workspace.sessions.keys()].some(conflicts) || this.app.workspace.leaves().some(leaf => { const path = (leaf.view as { file?: TAbstractFile }).file?.path; return !!path && conflicts(path); })) throw new Error("Close the existing or missing-file views under the restore destination before reviewing again.");
      return this.app.vault.restoreTrashItem(review, item, () => acknowledged());
    }, "preserve");
  }

  restoreTrashFile(review: VaultTrashRestoreReview, item: VaultTrashRestoreItem, guard: () => boolean, acknowledged: () => void): Promise<VaultTrashRestoreResult> {
    return this.mutate(async () => {
      if (!guard() || review.root !== this.app.vault.rootPath || this.app.vault.getAbstractFileByPathInsensitive(item.newPath)) { throw new Error("The restore selection or destination changed. No note was restored."); }
      if ([...this.app.workspace.sessions.keys()].some(path => path.toLowerCase() === item.newPath.toLowerCase()) || this.app.workspace.leaves().some(leaf => (leaf.view as { file?: TAbstractFile }).file?.path.toLowerCase() === item.newPath.toLowerCase())) { throw new Error("Close the existing or missing-file view at the restore destination before reviewing again."); }
      return this.app.vault.restoreTrashFile(review, item, () => acknowledged());
    }, false);
  }

  private requireFolder(folder: TFolder): void {
    this.app.vault.assertWritable();
    if (folder.vault !== this.app.vault || folder.isRoot() || this.app.vault.getAbstractFileByPath(folder.path) !== folder) {
      throw new Error("This folder is no longer in the selected vault, or it is the vault root, which cannot be renamed or deleted.");
    }
  }

  private renameFolder(folder: TFolder, value: string, updateLinks: boolean, decide?: (edits: readonly VaultFileEdit[]) => Promise<boolean>, _preserveOpenFiles = false, moveReview?: ReviewedFileMove): Promise<void> {
    return this.mutate(async mutation => {
      this.requireFolder(folder);
      if (moveReview && !moveReview.current(mutation)) { throw new Error("The move owner changed. Reopen its actions."); }
      const vault = this.app.vault, root = vault.rootPath;
      const path = normalizePath(value);
      const oldPath = folder.path;
      if (path === "/") { throw new Error("Choose a folder path inside the vault."); }
      if (path === oldPath) { return; }
      if (path.toLowerCase().startsWith(oldPath.toLowerCase() + "/")) { throw new Error("A folder cannot be moved inside itself."); }
      const occupied = this.app.vault.getAllLoadedFiles().find(entry => entry !== folder && entry.path.toLowerCase() === path.toLowerCase());
      if (occupied) { throw new Error("A file or folder already exists at that path."); }
      const files = this.app.vault.folderFiles(folder);
      if (updateLinks && files.length > FOLDER_LINK_UPDATE_LIMIT) { throw new Error(`Link updates support folders of up to ${FOLDER_LINK_UPDATE_LIMIT} files; this folder has ${files.length}. No files were moved; turn link updates off to move it without rewriting references.`); }
      const manifest = await this.app.vault.folderManifest(folder);
      if (moveReview && (!moveReview.manifest || !sameMoveManifest(moveReview.manifest, manifest))) { throw new Error("The folder's stored files changed after the move was reviewed. No files were moved."); }
      if (moveReview?.folders && !sameRemovalFolders(moveReview.folders, removalFolders(folder))) { throw new Error("The reviewed descendant folders changed. No files were moved."); }
      const originals = new Map(this.app.metadataCache.getDocuments().map(entry => [entry.document.file.path, entry]));
      const moves = new Map(files.map(file => [file.path, path + file.path.slice(oldPath.length)]));
      const edits: VaultFileEdit[] = [];
      if (updateLinks) {
        const issues = this.app.metadataCache.getIssues().filter(issue => !issue.path || issue.path.toLowerCase().endsWith(".md") && (!originals.get(issue.path) || originals.get(issue.path)!.cache.errors.length));
        if (issues.length) { throw new Error("Resolve unreadable Markdown/YAML before updating references, or explicitly turn link updates off: " + issues.map(issue => issue.path + ": " + issue.message).join("; ")); }
        const listing = this.app.vault.getFiles().map(file => ({ path: file.path }));
        for (const item of manifest) {
          if (!item.path.toLowerCase().endsWith(".md")) { continue; }
          const cached = originals.get(item.path);
          if (!cached || cached.document.version !== item.version) { throw new Error("No files were moved. " + item.path + " changed on disk after it was indexed; wait for the refresh or reopen the vault, then retry."); }
        }
        const linkContext = createLinkRewriteContext(listing, { oldPath: "", newPath: "", moves }); linkContext.assertCurrent();
        for (const entry of originals.values()) {
          const documentPath = entry.document.file.path;
          let content: string;
          try { content = rewriteFolderLinks(entry.text, entry.cache, listing, documentPath, moves, linkContext); }
          catch (error) { throw new Error("No files were moved. " + (error instanceof Error ? error.message : String(error)) + " (" + documentPath + "); fix it or explicitly turn link updates off."); }
          if (content !== entry.text) { edits.push({ path: documentPath, version: entry.document.version, content }); }
        }
        linkContext.assertCurrent();
        for (const canvas of this.app.vault.getFiles().filter(file => file.extension.toLowerCase() === "canvas")) {
          const document = await this.app.vault.readDocument(canvas.path);
          let content = document.content;
          try { content = rewriteCanvasFolderReferences(document.content, listing, canvas.path, moves); }
          catch (error) { throw new Error("Resolve unreadable Canvas data before updating references, or explicitly turn link updates off: " + canvas.path + ": " + (error instanceof Error ? error.message : String(error))); }
          if (content !== document.content) { edits.push({ path: canvas.path, version: document.version, content }); }
        }
      }
      let baseReferences = updateLinks ? await prepareBaseReferenceEdits(this.app, { kind: "files", files: vault.getFiles().map(file => ({ path: file.path })), moves, sourcePath: "", folder: { from: oldPath, to: path } }, () => this.app.vault === vault && vault.rootPath === root && folder.path === oldPath && (!moveReview || moveReview.current(mutation)), edits) : null;
      for (const edit of baseReferences?.edits ?? []) { const at = edits.findIndex(prior => prior.path === edit.path); if (at < 0) edits.push(edit); else edits[at] = edit; }
      if (edits.length > 256) { throw new Error(`A folder move with link updates supports up to 256 affected Markdown/Canvas/Bases files (this one affects ${edits.length}). No files were moved; turn link updates off to move without rewriting references.`); }
      if (edits.length && decide && !await decide(edits)) { edits.length = 0; baseReferences = null; }
      this.requireFolder(folder);
      if (this.app.vault !== vault || vault.rootPath !== root || this.app.changingVault || folder.path !== oldPath) { throw new Error("The selected vault or folder changed during move planning. No files were moved."); }
      this.requireCleanCopyRename([...(moveReview ? [] : files.map(file => file.path)), ...edits.map(edit => edit.path)], Boolean(moveReview));
      if (moveReview && !moveReview.current(mutation)) { throw new Error("The move owner or destination changed during planning. No files were moved."); }
      if (moveReview?.folders && !sameRemovalFolders(moveReview.folders, removalFolders(folder))) { throw new Error("The reviewed descendant folders changed during planning. No files were moved."); }
      const renamedFolders = vault.getAllLoadedFiles().filter((entry): entry is TFolder => entry instanceof TFolder && entry.path.startsWith(oldPath + "/"))
        .map(file => ({ file, oldPath: file.path }));
      await baseReferences?.revalidate();
      const result = await this.app.vault.moveFolder(folder, path, manifest, edits, moveReview?.folders);
      const errors: unknown[] = [];
      const renamed: { file: TFile; oldPath: string }[] = [];
      for (const move of result.files) {
        const file = this.app.vault.getFileByPath(move.newPath);
        const entry = result.snapshot.files.find(item => item.path === move.newPath);
        if (!file || !entry) { throw new Error("A moved file is absent from the returned inventory: " + move.newPath); }
        this.app.workspace.acceptFileRename(file, move.oldPath, entry, []);
        this.app.metadataCache.acceptFileMutation(file, move.oldPath, entry);
        renamed.push({ file, oldPath: move.oldPath });
      }
      this.app.workspace.acceptExternalDocuments(result.documents);
      moveReview?.acknowledged(result.documents);
      for (const { file } of renamed) {
        for (const leaf of this.app.workspace.leaves()) {
          if (leaf.view instanceof FileView && leaf.view.file === file) {
            try { await leaf.view.onRename(file); }
            catch (error) { errors.push(error); }
          }
        }
      }
      this.app.vault.trigger("rename", folder, oldPath);
      for (const { file, oldPath: previous } of renamedFolders) {
        if (vault.getFolderByPath(file.path) !== file) { errors.push(new Error("A moved descendant folder changed before its rename event.")); }
        else { this.app.vault.trigger("rename", file, previous); }
      }
      for (const { file, oldPath: previous } of renamed) { this.app.vault.trigger("rename", file, previous); }
      for (const document of result.documents) {
        const before = [...moves].find(([, to]) => to === document.file.path)?.[0] ?? document.file.path;
        if (originals.get(before)?.document.version !== document.version) {
          const changed = this.app.vault.getFileByPath(document.file.path);
          if (!changed) { throw new Error("A rewritten reference file is absent from the vault: " + document.file.path); }
          this.app.vault.notifyFileChanged("modify", changed, document.version);
        }
      }
      this.app.workspace.trigger("file-open", this.app.workspace.getActiveFile());
      await this.app.notifyEditor();
      if (errors.length) { throw new AggregateError(errors, "The folder moved successfully, but an open view's rename hook failed."); }
    }, "preserve");
  }

  private deleteFolder(folder: TFolder, mode: FileRemovalMode = "permanent", review?: OwnedReviewedRemoval): Promise<void> {
    const noun = mode === "system" ? "Folder system trash" : mode === "vault" ? "Folder vault trash" : "Folder deletion";
    return this.mutate(async mutation => {
      this.requireFolder(folder);
      if (mode === "system" && !this.app.vault.supportsSystemTrash) { throw new Error("System trash is only available in the Windows native host. Nothing was deleted; use rename or permanent deletion instead."); }
      const root = this.app.vault.rootPath;
      const files = this.app.vault.folderFiles(folder);
      const manifest = await this.app.vault.folderManifest(folder);
      const folders=removalFolders(folder),path=folder.path;
      const current=():boolean=>!review||review.current(mutation);
      if(review&&(!current()||!review.manifest||!review.folders||!sameRemovalManifest(review.manifest,manifest)||!sameRemovalFolders(review.folders,folders)))throw new Error("The reviewed folder contents changed. Nothing was removed.");
      if(review)requireCleanRemovalSources(this.app,files);
      const staged: { file: TFile; path: string; stage: { current?():boolean;commit(): void|Promise<void>; rollback(): void|Promise<void> } }[] = [];
      const rollback = async (only?: (path: string) => boolean): Promise<unknown[]> => {
        const errors: unknown[] = [];
        for (const item of staged.toReversed()) {
          if (only && !only(item.path)) { continue; }
          try { await item.stage.rollback(); } catch (error) { errors.push(error); }
        }
        return errors;
      };
      try {
        for (const file of files) { staged.push({ file, path: file.path, stage: await (review?this.app.workspace.prepareFileRemoval(file):this.app.workspace.stageFileTrash(file)) }); }
        if(review){requireCleanRemovalSources(this.app,files);if(!current()||staged.some(item=>item.stage.current?.()===false))throw new Error("The reviewed folder or affected views changed. Nothing was removed.");}
        else if (this.app.workspace.hasUnsavedChanges) { throw new Error("An open view changed while folder views were closing. No files were " + (mode === "system" ? "moved" : "deleted") + "."); }
      } catch (error) {
        const errors = [error, ...await rollback()];
        if (errors.length > 1) { throw new AggregateError(errors, noun + " was cancelled, but some open file views could not be restored."); }
        throw error;
      }
      const finish = async (removed: readonly { file: TFile; path: string; stage: { commit(): void|Promise<void> } }[], includeFolder: boolean): Promise<void> => {
        const errors:unknown[]=[];
        for (const item of removed) {
          try{await item.stage.commit()}catch(error){errors.push(error)}
          try{this.app.metadataCache.acceptFileMutation(item.file, item.path, null)}catch(error){errors.push(error)}
          try{this.app.vault.trigger("delete", item.file)}catch(error){errors.push(error)}
        }
        if (includeFolder && !errors.length) { try{review?.transitioned?.()}catch(error){errors.push(error)} }
        if (includeFolder) { try{this.app.vault.trigger("delete", folder)}catch(error){errors.push(error)} }
        try{this.app.workspace.trigger("file-open", this.app.workspace.getActiveFile());await this.app.notifyEditor()}catch(error){errors.push(error)}
        if(errors.length)throw new AggregateError(errors,"The folder removal was acknowledged, but some view or metadata consumers failed.");
      };
      try {
        let storedPath:string|null=null;
        if(mode==="vault")storedPath=(await this.app.vault.trashFolder(folder,manifest,folders)).trashPath;
        else if (mode === "system")storedPath=(await this.app.vault.systemTrashFolder(folder, manifest,review?folders:undefined)).recycledPath;
        else await this.app.vault.deleteFolder(folder, manifest,review?folders:undefined);
        review?.acknowledged({path,kind:"folder",mode,storedPath});
      }
      catch (error) {
        const errors: unknown[] = [error];
        let present: Set<string> | null = null;
        try {
          await this.app.vault.refresh();
          if (root === this.app.vault.rootPath) { present = new Set(this.app.vault.getFiles().map(file => file.path)); }
        } catch (refreshError) { errors.push(refreshError); }
        if (!present) { throw new AggregateError(errors, noun + " failed or was not acknowledged and its inventory could not be refreshed. Open views stay closed; reload the vault before retrying."); }
        const gone = staged.filter(item => !present!.has(item.path));
        const kept = new Set(staged.filter(item => present!.has(item.path)).map(item => item.path));
        try { await finish(gone, !this.app.vault.getAbstractFileByPath(folder.path)); } catch (finishError) { errors.push(finishError); }
        errors.push(...await rollback(path => kept.has(path)));
        throw new AggregateError(errors, gone.length ? `${noun} was partial or unconfirmed: ${gone.length} of ${staged.length} files are gone and ${kept.size} remain. Views for deleted files stay closed; views for remaining files were restored. `+(error instanceof Error?error.message:String(error)) : noun + (mode !== "permanent" ? " failed; nothing was moved: " + (error instanceof Error ? error.message : String(error)) : " failed; nothing was deleted."));
      }
      await finish(staged, true);
    },review?"preserve":true);
  }

  private removeFile(file: TAbstractFile, mode: FileRemovalMode, review?: { guard: () => boolean; version: string; removed?: () => void }, entryReview?: OwnedReviewedRemoval): Promise<void> {
    const reviewedPath = file.path;
    return this.mutate(async mutation => {
      this.requireFile(file);
      const current = (): boolean => file.path === reviewedPath && file.vault === this.app.vault && this.app.vault.getFileByPath(reviewedPath) === file && review?.guard() === true;
      if (review && !current()) { throw new Error("The reviewed removal selection changed. No note was removed."); }
      if (mode === "system" && !this.app.vault.supportsSystemTrash) { throw new Error("System trash is only available in the Windows native host. Nothing was deleted; use vault trash instead."); }
      const root = this.app.vault.rootPath;
      const info = await this.app.vault.getFileInfo(file);
      if (review && (info.version !== review.version || !current())) { throw new Error("The reviewed note changed before removal. Review the selection again."); }
      if(entryReview){if(info.version!==entryReview.version||!entryReview.current(mutation))throw new Error("The reviewed file changed before removal. Nothing was removed.");requireCleanRemovalSources(this.app,[file]);}
      const staged = await (entryReview?this.app.workspace.prepareFileRemoval(file):this.app.workspace.stageFileTrash(file));
      const finish = async (): Promise<void> => {
        await staged.commit();
        let transitionFailed = false, transitionError: unknown;
        try { entryReview?.transitioned?.(); } catch (error) { transitionFailed = true; transitionError = error; }
        this.app.metadataCache.acceptFileMutation(file, file.path, null);
        this.app.vault.trigger("delete", file);
        this.app.workspace.trigger("file-open", this.app.workspace.getActiveFile());
        await this.app.notifyEditor();
        if (transitionFailed) { throw transitionError; }
      };
      try {
        if (review && (this.app.workspace.hasUnsavedChanges || !current())) { throw new Error("The reviewed selection or an open note changed while views were closing. No note was removed."); }
        if(entryReview){requireCleanRemovalSources(this.app,[file]);if(!entryReview.current(mutation)||'current' in staged&&!staged.current())throw new Error("The reviewed source or affected view changed. Nothing was removed.");}
        let storedPath:string|null=null;
        if (mode === "permanent") { await this.app.vault.deleteFile(file, info.version); }
        else if (mode === "system")storedPath=(await this.app.vault.systemTrashFile(file, info.version)).recycledPath;
        else storedPath=(await this.app.vault.trashFile(file, info.version)).trashPath;
        // A missing source alone cannot prove this operation moved it to trash.
        // Deliver the host acknowledgement before view/metadata cleanup.
        review?.removed?.();
        entryReview?.acknowledged({path:reviewedPath,kind:"file",mode,storedPath});
      }
      catch (error) {
        const errors: unknown[] = [error];
        let absent = false;
        try {
          await this.app.vault.refresh();
          absent = root === this.app.vault.rootPath && !this.app.vault.getAbstractFileByPath(file.path);
        }
        catch (refreshError) { errors.push(refreshError); }
        if (absent) {
          try { await finish(); }
          catch (finishError) { errors.push(finishError); }
          throw new AggregateError(errors, "The file is no longer present, but its removal response could not be confirmed. Its closed views were not reopened.");
        }
        try { await staged.rollback(); }
        catch (restoreError) { errors.push(restoreError); }
        if (errors.length > 1) { throw new AggregateError(errors, "File removal failed and its file inventory or some open file views could not be restored."); }
        throw error;
      }
      await finish();
    },entryReview?"preserve":true);
  }

  openContextMenu(path: string, event: MouseEvent, origin?: FileMenuSource): void {
    if (!origin) {
      const target = event.target instanceof Element ? event.target : ownerDoc(event).activeElement;
      const tree = target?.closest<HTMLElement>(".file-tree");
      if (tree) origin = captureFileMenuSource(this.app, tree, this.app.workspace.getMostRecentLeaf() ?? undefined);
    }
    this.fileMenu(path, Menu.forEvent(event), "file-explorer", origin);
  }

  openActions(path: string, anchor?: HTMLElement): void {
    const button = anchor ?? document.getElementById("file-actions") ?? document.querySelector<HTMLElement>('[data-sidebar-view="file-explorer"][aria-selected="true"]');
    const owner = button?.getClientRects?.().length ? button : this.app.workspace.activeLeaf?.tabHeaderEl;
    const bounds = owner?.getBoundingClientRect();
    const menu = this.fileMenu(path, new Menu(), "more-options");
    menu.showAtPosition({ x: bounds?.left ?? 16, y: bounds?.bottom ?? 16 }, owner?.ownerDocument);
  }

  /** Shared file-menu browsing actions; callers can retain their own Open-in-place behavior. */
  addFileNavigationActions(menu: Menu, file: TAbstractFile, source?: { isCurrent: () => boolean; isOwned?: () => boolean; openHere?: () => unknown }): void {
    if (this.navigationMenus.has(menu)) { return; }
    this.navigationMenus.add(menu);
    menu.addSections(["open", "action", "", "navigation", "danger"]);
    const vault = this.app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, path = file.path, core = this.app.core, workspace = this.app.workspace;
    const current = (): boolean => this.app.vault === vault && this.app.core === core && this.app.workspace === workspace && root === vault.rootPath
      && vault.getRoot() === vaultRoot && vault.adapter === adapter
      && file.vault === vault && file.path === path && vault.getAbstractFileByPath(path) === file
      && !this.app.changingVault && !this.app.workspace.isChangingFiles && !this.app.workspace.isChangingLayout
      && !core.busy && (!source || source.isCurrent());
    const requireCurrent = (): void => { if (!current()) { throw new Error("The selected vault or file changed. Reopen its actions."); } };
    if (file instanceof TFile || file instanceof TFolder && !file.isRoot()) {
      const readOnly = vault.readOnly;
      const copyOwner = (): boolean => this.app.vault === vault && this.app.workspace === workspace && this.app.core === core && vault.rootPath === root && vault.getRoot() === vaultRoot
        && vault.adapter === adapter && vault.readOnly === readOnly && !readOnly && file.path === path && file.vault === vault && vault.getAbstractFileByPath(path) === file
        && (!source || (source.isOwned ?? source.isCurrent)());
      let used = false;
      menu.addItem(item => {
        item.setTitle(/Mac/.test(globalThis.navigator?.platform ?? "") ? "Duplicate" : "Make a copy").setIcon("files").setSection("action")
          .setDisabled(!current() || !this.canMakeCopy(file)).onClick(event => {
            requireCurrent();
            if (used || !copyOwner() || !this.canMakeCopy(file)) { throw new Error("The offered copy source was changed or already used. Reopen its actions."); }
            used = true;
            return workspace.track(this.makeCopy(file, /Mac/.test(globalThis.navigator?.platform ?? "") ? event.metaKey : event.ctrlKey, copyOwner));
          });
        item.dom.dataset.entryCopy = "copy";
      });
    }
    if (file instanceof TFile) {
      const type = this.app.workspace.viewTypeForExtension(file.extension);
      const creator = type ? this.app.workspace.registeredViewCreators[type] : undefined;
      if (type && (type === "markdown" || creator)) {
        const providerCurrent = (): boolean => this.app.workspace.viewTypeForExtension(file.extension) === type
          && this.app.workspace.registeredViewCreators[type] === creator;
        const add = (title: string, glyph: string, action: "open" | "tab" | "split", callback: () => unknown): void => {
          menu.addItem(item => {
            item.setTitle(title).setIcon(glyph).setSection("open").setDisabled(!current()).onClick(() => {
              requireCurrent();
              if (!providerCurrent()) { throw new Error("The file's view provider changed. Reopen its actions."); }
              return callback();
            });
            item.dom.dataset.fileNavigate = action;
          });
        };
        if (source?.openHere) { add("Open", "file", "open", source.openHere); }
        add("Open in new tab", "file-plus", "tab", () => this.app.openFile(path, "tab"));
        add("Open to the right", "separator-vertical", "split", () => this.app.openFile(path, "split"));
        this.addFileWindowAction(menu, file, current);
      } else if (!type && canUseNativeFiles(this.app)) {
        const captured = captureNativeFileAction(this.app, file, "open", menu.dom.ownerDocument, undefined, {}, current);
        if (!captured) { return; }
        menu.addItem(item => {
          item.setTitle("Open").setIcon("file").setSection("open").onClick(() => {
            requireCurrent();
            if (workspace.viewTypeForExtension(file.extension)) { throw new Error("The file's view provider changed. Reopen its actions."); }
            return workspace.track(captured.run());
          });
          item.dom.dataset.fileNavigate = "open";
        });
      }
    }
    const explorer = this.app.internalPlugins.getEnabledPluginById("file-explorer") as { app: App; revealInFolder?: (file: TAbstractFile) => unknown } | null;
    const reveal = explorer?.revealInFolder;
    if (explorer?.app === this.app && typeof reveal === "function") {
      menu.addItem(item => {
        item.setTitle("Reveal in file navigation").setIcon("folder-search").setSection("navigation").setDisabled(!current()).onClick(() => {
          requireCurrent();
          if (this.app.internalPlugins.getEnabledPluginById("file-explorer") !== explorer || explorer.app !== this.app || explorer.revealInFolder !== reveal) {
            throw new Error("The file explorer changed. Reopen the file's actions.");
          }
          return reveal.call(explorer, file);
        });
        item.dom.dataset.fileNavigate = "reveal";
      });
    }
  }

  /** Shared file-menu window contribution, including pane and plugin file contexts. */
  addFileWindowAction(menu: Menu, file: TFile, originCurrent: () => boolean = () => true): void {
    if (this.windowMenus.has(menu)) { return; }
    this.windowMenus.add(menu);
    const workspace = this.app.workspace, vault = this.app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, core = this.app.core, path = file.path;
    const type = workspace.viewTypeForExtension(file.extension), creator = type ? workspace.registeredViewCreators[type] : undefined;
    if (!type || type !== "markdown" && !creator || !workspace.popoutSupport().ok) { return; }
    const current = (): boolean => originCurrent() && this.app.workspace === workspace && this.app.vault === vault && this.app.core === core
      && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && file.vault === vault && file.path === path && vault.getAbstractFileByPath(path) === file
      && !this.app.changingVault && !workspace.isChangingLayout && !workspace.isChangingFiles && !core.busy;
    const providerCurrent = (): boolean => workspace.viewTypeForExtension(file.extension) === type && workspace.registeredViewCreators[type] === creator;
    menu.addItem(item => {
      item.setTitle("Open in new window").setIcon("picture-in-picture-2").setSection("open").setDisabled(!current()).onClick(() => {
        if (!current()) { throw new Error("The selected vault, file or menu owner changed. Reopen its actions."); }
        if (!providerCurrent()) { throw new Error("The file's view provider changed. Reopen its actions."); }
        if (!workspace.popoutSupport().ok) { throw new Error("A new window is unavailable now. Reopen the file's actions."); }
        return workspace.openFileInNewWindow(file, () => current() && providerCurrent());
      });
      item.dom.dataset.fileNavigate = "window";
    });
  }

  private fileMenu(path: string, menu: Menu, source: string, origin?: FileMenuSource): Menu {
    if (this.app.changingVault || this.app.workspace.isChangingFiles) { throw new Error("Wait for the current vault operation before opening file actions."); }
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!file) { throw new Error("This vault entry no longer exists: " + path); }
    const root = this.app.vault.rootPath;
    const originalPath = file.path;
    const vault = this.app.vault, workspace = this.app.workspace, core = this.app.core, adapter = vault.adapter, vaultRoot = vault.getRoot();
    const current = (): boolean => this.app.vault === vault && this.app.workspace === workspace && this.app.core === core && vault.rootPath === root
      && vault.getRoot() === vaultRoot && vault.adapter === adapter && file.path === originalPath && vault.getAbstractFileByPath(originalPath) === file
      && !this.app.changingVault && !workspace.isChangingLayout && !core.busy && (!origin || origin.current());
    setFileMenuSource(menu, origin);
    if (origin) { menu.setSourceGuard(() => current() && !workspace.isChangingFiles); }
    this.addFileNavigationActions(menu, file);
    menu.dom.dataset.fileMenu = "actions";
    const add = (label: string, action: "folder" | "rename" | "trash" | "system-trash" | "delete"): void => {
      menu.addItem(item => {
        item.setTitle(label).setIcon(action === "folder" ? "folder-open" : action === "rename" ? "pencil" : "trash-2")
          .setSection(action === "trash" || action === "system-trash" || action === "delete" ? "danger" : "action").setWarning(action === "trash" || action === "system-trash" || action === "delete")
          .setDisabled(this.app.vault.readOnly || this.app.workspace.isChangingLayout || this.app.workspace.isChangingFiles || this.app.core?.busy === true)
          .onClick(() => {
            if (!current() || this.app.workspace.isChangingFiles) {
              throw new Error("The selected vault or file changed. Reopen its actions.");
            }
            if (this.app.vault.readOnly) { throw new Error("This vault is read-only. No file action was performed."); }
            this.editDialog(action, action === "folder" ? null : file, action === "folder" && file instanceof TFolder && !file.isRoot() ? file.path + "/" : "", undefined, current);
          });
        item.dom.dataset.fileAction = action;
      });
    };
    if (!(file instanceof TFolder) || !file.isRoot()) {
      let used = false;
      menu.addItem(item => {
        item.setTitle("Delete").setIcon("trash-2").setSection("danger").setWarning(true)
          .setDisabled(vault.readOnly || workspace.isChangingLayout || workspace.isChangingFiles || core.busy)
          .onClick(() => {
            if (vault.readOnly) { throw new Error("This vault is read-only. No file action was performed."); }
            if (used || !current() || workspace.isChangingFiles) { throw new Error("This delete offer changed or was already used. Reopen its file menu."); }
            used = true;
            return this.promptForDeletion(file, {
              document: menu.dom.ownerDocument, leaf: origin?.leaf ?? workspace.getMostRecentLeaf() ?? undefined,
              current: () => origin?.current() ?? true, sourceCurrent: current,
              transitioned: (removed, _mutation, receipt) => origin?.acknowledgeRemovalTransition?.(removed, receipt),
            });
          });
        item.dom.dataset.fileAction = "delete-configured";
      });
    }
    if (file instanceof TFolder) {
      const leaf = origin?.leaf ?? workspace.getMostRecentLeaf();
      const type = workspace.viewTypeForExtension("md"), creator = type ? workspace.registeredViewCreators[type] : undefined;
      const noteCurrent = (): boolean => current() && Boolean(type && (type === "markdown" || creator)) && workspace.viewTypeForExtension("md") === type && workspace.registeredViewCreators[type!] === creator;
      let used = false;
      menu.addItem(item => {
        item.setTitle("New note").setIcon("edit").setSection("action").setDisabled(vault.readOnly || !leaf || !noteCurrent() || workspace.isChangingFiles).onClick(() => {
          if (used || !noteCurrent() || vault.readOnly || workspace.isChangingFiles) { throw new Error("This new-note offer changed or was already used. Reopen its folder menu."); }
          used = true;
          return workspace.track(this.createContextNote(file, leaf, noteCurrent));
        });
        item.dom.dataset.fileCreate = "note";
      });
      add("New folder", "folder");
      if (!file.isRoot()) {
        add("Rename or move folder", "rename");
        add("Move folder to vault trash", "trash");
        if (this.app.vault.supportsSystemTrash) { add("Move folder to system trash", "system-trash"); }
        add("Delete folder permanently", "delete");
      }
    }
    else {
      add("Rename or move", "rename");
      add("Move to vault trash", "trash");
      if (this.app.vault.supportsSystemTrash) { add("Move to system trash", "system-trash"); }
    }
    this.app.workspace.trigger("file-menu", menu, file, source);
    return menu;
  }

  editDialog(action: "folder" | "rename" | "trash" | "system-trash" | "delete", file: TAbstractFile | null = null, initial = "", renameSelection?: "all" | "start" | "end", originCurrent: () => boolean = () => true, document: Document = globalThis.document): void {
    if (action !== "folder" && !file) { throw new Error("Choose a file first."); }
    const preserveCopyDrafts = action === "rename" && file !== null && this.copyRenameOwners.delete(file);
    const confirmOnly = action === "trash" || action === "system-trash" || action === "delete";
    const root = this.app.vault.rootPath;
    const originalPath = file?.path;
    this.modal?.close();
    const modal = new Modal(this.app).setTitle(action === "folder" ? "Create folder" : action === "rename" ? (file instanceof TFolder ? "Rename or move folder" : "Rename or move file") : action === "delete" ? "Delete permanently" : action === "system-trash" ? (file instanceof TFolder ? "Move folder to system trash" : "Move file to system trash") : file instanceof TFolder ? "Move folder to vault trash" : "Move file to vault trash");
    this.modal = modal;
    modal.modalEl.dataset.fileDialog = action;
    const form = document.createElement("form");
    const description = document.createElement("p");
    description.textContent = action === "delete"
      ? `${file!.path} and all of its contents will be permanently deleted after every file is verified unchanged. This bypasses the vault trash and cannot be undone. Open views must allow closing.`
      : action === "system-trash"
      ? `${file!.path}${file instanceof TFolder ? " and all of its contents" : ""} will be moved to the Windows Recycle Bin after ${file instanceof TFolder ? "every file is verified unchanged" : "its version is verified"}, not permanently deleted. Restore it from the Recycle Bin; incoming links are not rewritten. Open views must allow closing.`
      : action === "trash"
      ? `${file!.path}${file instanceof TFolder ? " and all of its contents, including empty folders," : ""} will be moved into this vault's .trash folder. Incoming links and bookmarks are retained. Open views must allow closing. Folders and binary attachments currently require manual recovery from .trash.`
      : "Enter the complete relative vault path. Existing files and folders will not be overwritten.";
    const input = document.createElement("input");
    input.dataset.fileField = "path";
    input.setAttribute("aria-label", action === "folder" ? "Folder path" : "File path");
    input.value = file?.path ?? initial;
    input.required = true;
    const update = document.createElement("input");
    update.type = "checkbox";
    update.checked = true;
    update.dataset.fileField = "update-links";
    const label = document.createElement("label");
    label.append(update, " Update existing links, including properties and relative outgoing links");
    const error = document.createElement("p");
    error.className = "plugin-error";
    error.setAttribute("role", "alert");
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "mod-cta";
    save.dataset.fileAction = action;
    save.textContent = action === "folder" ? "Create folder" : action === "rename" ? "Rename or move" : action === "delete" ? "Delete permanently" : action === "system-trash" ? "Move to system trash" : "Move to vault trash";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.dataset.fileAction = "cancel";
    cancel.addEventListener("click", () => modal.close());
    const close = modal.close.bind(modal);
    modal.close = () => { if (!save.disabled) { close(); } };
    modal.onClose = () => { if (this.modal === modal) { this.modal = null; } };
    form.append(description);
    if (!confirmOnly) { form.append(input); }
    if (action === "rename") { form.append(label); }
    form.append(error, cancel, save);
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (save.disabled) { return; }
      const run = async (): Promise<void> => {
        save.disabled = true;
        cancel.disabled = true;
        error.textContent = "";
        try {
          if (!originCurrent() || root !== this.app.vault.rootPath || this.app.changingVault || file && (file.path !== originalPath || this.app.vault.getAbstractFileByPath(file.path) !== file)) {
            throw new Error("The selected vault or file changed while this dialog was open. No action was taken.");
          }
          if (action === "folder") {
            const path = input.value;
            await this.createFolder(path, () => originCurrent() && this.modal === modal && modal.isOpen && input.value === path && root === this.app.vault.rootPath);
          }
          else if (action === "rename") {
            const path = input.value, updateLinks = update.checked;
            const current = (): boolean => this.modal === modal && modal.isOpen && root === this.app.vault.rootPath && !this.app.changingVault
              && !this.app.vault.readOnly && !this.app.workspace.isChangingLayout && !this.app.core.busy
              && originCurrent() && input.value === path && update.checked === updateLinks && file!.path === originalPath && this.app.vault.getAbstractFileByPath(originalPath!) === file;
            const decide = async (edits: readonly VaultFileEdit[]): Promise<boolean> => {
              if (!current()) { throw new Error("The rename or move dialog changed. No files were moved."); }
              if (this.app.vault.getConfig("alwaysUpdateLinks") === true) { return true; }
              const prompt = this.linkPrompt = new FileLinkUpdatePrompt(this.app, edits.length, current);
              try {
                prompt.open(); const result = await prompt.result;
                if (!current()) { throw new Error("The rename or move dialog changed. No files were moved."); }
                return result;
              }
              finally { if (this.linkPrompt === prompt) { this.linkPrompt = null; } }
            };
            await this.renameFileWithDecision(file!, path, updateLinks, file instanceof TFile ? { guard: current } : undefined, decide, preserveCopyDrafts);
          }
          else if (action === "delete") { await this.deleteFile(file!); }
          else { await this.trashFile(file!, action === "system-trash"); }
          close();
          if (action === "trash") { new Notice((file instanceof TFolder ? "Folder" : "File")+" moved to this vault's .trash folder."); }
          else if (action === "system-trash") { new Notice((file instanceof TFolder ? "Folder" : "File") + " moved to the Windows Recycle Bin."); }
        } catch (issue) {
          error.textContent = issue instanceof Error ? issue.message : String(issue);
        } finally { save.disabled = false; cancel.disabled = false; }
      };
      run().catch(reportError);
    });
    modal.contentEl.append(form);
    modal.open(document);
    if (!confirmOnly) {
      input.focus();
      if (action === "rename" && file instanceof TFile && renameSelection) {
        const start = file.path.lastIndexOf("/") + 1;
        const end = start + file.basename.length;
        input.setSelectionRange(renameSelection === "end" ? end : start, renameSelection === "start" ? start : end);
      } else { input.select(); }
    }
    else { cancel.focus(); }
  }

  cancelPrompts(): void { cancelDeletionRequests(this.app); this.linkPrompt?.cancel(); this.linkPrompt = null; this.modal?.close(); this.modal = null; }

  /** Internal guards validate owned UI choices before saves and again after asynchronous reads. */
  processFrontMatter(file: TFile, change: (properties: Record<string, unknown>) => void, options?: { ctime?: number; mtime?: number }, guard?: (content: string) => void, transform?: (updated: string, original: string) => string): Promise<void> {
    if (this.app.workspace.isChangingFiles) { return Promise.reject(new Error("Wait for the current file operation before editing its properties.")); }
    if (options && Object.keys(options).length) {
      return Promise.reject(new Error("Custom timestamps are not supported for frontmatter writes yet."));
    }
    if (file.extension.toLowerCase() !== "md") {
      return Promise.reject(new Error("Frontmatter can only be edited in Markdown files."));
    }
    const root = this.app.vault.rootPath;
    const key = `${root}\0${file.path}`;
    const action = async (): Promise<void> => {
      if (!root || root !== this.app.vault.rootPath || this.app.changingVault || this.app.workspace.isChangingLayout || this.app.vault.getAbstractFileByPath(file.path) !== file) {
        throw new Error("The note or selected vault changed before its properties could be edited.");
      }
      const check = (content: string): void => {
        const result: unknown = guard?.(content);
        if (result && typeof result === "object" && "then" in result && typeof result.then === "function") {
          Promise.resolve(result).catch(reportError);
          throw new Error("A frontmatter guard must finish synchronously.");
        }
      };
      if (guard) {
        const current = this.app.workspace.sessions.get(file.path)?.text ?? this.app.metadataCache.getDocument(file.path)?.text;
        check(current ?? (await this.app.vault.readDocument(file.path)).content);
      }
      for (const leaf of this.app.workspace.leaves()) {
        if (leaf.view instanceof TextFileView && !(leaf.view instanceof MarkdownView) && leaf.view.file === file) { await leaf.view.save(); }
      }
      const session = this.app.workspace.sessions.get(file.path);
      if (session) {
        await session.save();
        await session.reload(false);
      }
      const document = session?.document ?? await this.app.vault.readDocument(file.path);
      const content = session?.text ?? document.content;
      let updated = updateFrontmatter(content, properties => {
        check(content);
        const result: unknown = change(properties);
        if (result && typeof result === "object" && "then" in result && typeof result.then === "function") {
          Promise.resolve(result).catch(reportError);
          throw new Error("A frontmatter callback must finish synchronously.");
        }
      });
      if (transform) {
        check(content);
        const result: unknown = transform(updated, content);
        if (result && typeof result === "object" && "then" in result && typeof result.then === "function") {
          Promise.resolve(result).catch(reportError);
          throw new Error("A frontmatter source transform must finish synchronously.");
        }
        if (typeof result !== "string") { throw new Error("A frontmatter source transform must return Markdown text."); }
        updated = result;
        check(content);
      }
      if (updated === content) { return; }
      if (root !== this.app.vault.rootPath || this.app.changingVault) { throw new Error("The vault changed before its properties could be saved."); }
      if (session) {
        if (this.app.workspace.sessions.get(file.path) !== session || session.text !== content) {
          throw new Error("The note changed or closed while editing its properties. Its current text has been retained.");
        }
        const view = [...session.leaves][0];
        if (!view) { throw new Error("The note closed before its property edit could be applied."); }
        let from = 0;
        while (from < content.length && from < updated.length && content[from] === updated[from]) { from++; }
        let to = content.length;
        let end = updated.length;
        while (to > from && end > from && content[to - 1] === updated[end - 1]) { to--; end--; }
        view.editor.replaceExpected(content, from, to, updated.slice(from, end), "input.properties");
        await session.save();
      } else {
        await this.app.vault.writeDocument(file.path, updated, document.version, false);
      }
      await this.app.metadataCache.refresh();
    };
    const prior = Promise.all([this.operations.get(key), this.batch]);
    const operation = prior.then(action);
    this.operations.set(key, operation);
    const remove = (): void => { if (this.operations.get(key) === operation) { this.operations.delete(key); } };
    operation.then(remove, remove);
    return this.app.workspace.track(operation);
  }

  renameProperty(oldValue: string, newValue: string): Promise<void> {
    const oldName = propertyName(oldValue);
    const newName = propertyName(newValue);
    if (this.batch) { return Promise.reject(new Error("Wait for the current vault-wide property rename to finish.")); }
    if (["aliases", "tags", "cssclasses"].includes(oldName.toLowerCase()) || ["aliases", "tags", "cssclasses"].includes(newName.toLowerCase())) {
      return Promise.reject(new Error("Renaming built-in aliases, tags or cssclasses is not supported."));
    }
    const root = this.app.vault.rootPath;
    const prior = Promise.all([...this.operations.values()]);
    const action = async (): Promise<void> => {
      if (!root || root !== this.app.vault.rootPath || this.app.changingVault || this.app.workspace.isChangingLayout) { throw new Error("Wait for the selected vault and workspace to finish loading."); }
      await this.app.metadataCache.refresh();
      const issues = this.app.metadataCache.getIssues().filter(issue => {
        if (issue.path && this.app.metadataCache.isUserIgnored(issue.path)) { return false; }
        const entry = this.app.metadataCache.getDocument(issue.path);
        return !issue.path || issue.path.toLowerCase().endsWith(".md") && (!entry || entry.missing || entry.cache.errors.length > 0);
      });
      if (issues.length) { throw new Error("Resolve metadata/YAML errors before renaming a property across the vault: " + issues.map(issue => issue.path + ": " + issue.message).join("; ")); }
      const ignoreKey = this.app.metadataCache.getUserIgnoreKey();
      const edits = this.app.metadataCache.getDocuments().filter(entry => entry.document.file.extension.toLowerCase() === "md" && !this.app.metadataCache.isUserIgnored(entry.document.file.path)).flatMap(entry => {
        const content = renameFrontmatterProperty(entry.text, oldName, newName);
        return content === entry.text ? [] : [{ path: entry.document.file.path, version: entry.document.version, content }];
      });
      const baseReferences = await prepareBaseReferenceEdits(this.app, { kind: "property", from: oldName, to: newName }, () => this.app.vault.rootPath === root && !this.app.changingVault, edits);
      for (const edit of baseReferences.edits) { const at = edits.findIndex(prior => prior.path === edit.path); if (at < 0) edits.push(edit); else edits[at] = edit; }
      if (!edits.length) { throw new Error("No notes or Bases sources contain this property: " + oldName); }
      if (edits.length > 256) { throw new Error("A property rename currently supports up to 256 affected notes/Bases sources; no files were changed."); }
      this.requireCleanCopyRename(edits.map(edit => edit.path), true);
      const document = await this.app.configuration.read("types");
      const data = copyViewData(document.data, 256);
      const rawTypes = data.types === undefined ? {} : data.types;
      if (!rawTypes || typeof rawTypes !== "object" || Array.isArray(rawTypes) || Object.values(rawTypes).some(value => typeof value !== "string")) {
        throw new Error("Property type configuration must be an object of type names.");
      }
      const types = copyViewData(rawTypes, 256);
      const sources = Object.keys(types).filter(name => name.toLowerCase() === oldName.toLowerCase());
      const target = Object.keys(types).find(name => name.toLowerCase() === newName.toLowerCase());
      if (target && !sources.includes(target)) { throw new Error("The destination property already has an assigned type: " + newName); }
      const type = sources.length ? types[sources[0]] : undefined;
      sources.forEach(name => { delete types[name]; });
      if (sources.length) { Object.defineProperty(types, newName, { value: type, enumerable: true, writable: true, configurable: true }); }
      data.types = types;
      let written: VaultConfigurationDocument | null = null;
      try {
        if (this.app.metadataCache.getUserIgnoreKey() !== ignoreKey) { throw new Error("Excluded files changed while planning this property rename. Try the rename again."); }
        await baseReferences.revalidate(); this.requireCleanCopyRename(edits.map(edit => edit.path), true);
        if (sources.length) { written = await this.app.configuration.write(document, data); }
        if (this.app.metadataCache.getUserIgnoreKey() !== ignoreKey) { throw new Error("Excluded files changed before renaming properties. No note edits were submitted."); }
        baseReferences.current(); this.requireCleanCopyRename(edits.map(edit => edit.path), true);
        await this.app.vault.editDocuments(edits, documents => this.app.workspace.acceptExternalDocuments(documents));
      } catch (error) {
        if (written) {
          try { await this.app.configuration.write(written, document.data); }
          catch (rollbackError) { throw new AggregateError([error, rollbackError], "The property rename failed and its previous type configuration could not be restored. Newer external configuration was retained."); }
        }
        throw error;
      }
      this.app.metadataTypeManager.accept(written ?? document);
      await this.app.metadataCache.refresh();
    };
    const operation = prior.then(action).finally(() => { if (this.batch === operation) { this.batch = null; } });
    this.batch = operation;
    return this.app.workspace.track(operation);
  }
}
