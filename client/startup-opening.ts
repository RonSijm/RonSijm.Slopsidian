import type { App } from "./app";
import { HostError, type VaultConfigurationDocument } from "./contracts";
import { captureNativeFileAction, canUseNativeFiles } from "./native-file-actions";
import { TFile, TFolder } from "./vault";
import { FileView, TextFileView } from "./views";
import { MarkdownView } from "./workspace";

/** The original filename helper checks its last dot across the complete path. */
export function openingFilePath(value: string): string {
  const path = (value.replace(/[\\/]+/g, "/").replace(/^\/+|\/+$/g, "") || "/").replace(/\u00a0|\u202f/g, " ").normalize("NFC");
  const dot = path.lastIndexOf("."), extension = dot > 0 && dot < path.length - 1 ? path.slice(dot + 1).toLowerCase() : "";
  return extension ? path : path + ".md";
}

/** Only the original leading, closed frontmatter block is excluded from reuse. */
export function openingNoteBody(text: string): string {
  const first = /^---(\r?\n)/.exec(text);
  if (!first) { return text; }
  const closing = /---(\r?\n|$)/g;
  closing.lastIndex = first[0].length;
  for (let match = closing.exec(text); match; match = closing.exec(text)) {
    if (text.charAt(match.index - 1) === "\n") { return text.slice(closing.lastIndex); }
  }
  return text;
}

function selectionOwner(app: App): () => boolean {
  const vault = app.vault, root = vault.rootPath, node = vault.getRoot(), adapter = vault.adapter, adapterOwner = vault.getAdapterOwner();
  const readOnly = vault.readOnly, configDir = vault.configDir, configuration = app.configuration, configurationOwner = configuration.getOwner(), workspace = app.workspace, core = app.core;
  return () => Boolean(root) && app.vault === vault && vault.rootPath === root && vault.getRoot() === node && vault.adapter === adapter && vault.getAdapterOwner() === adapterOwner
    && vault.readOnly === readOnly && vault.configDir === configDir && app.configuration === configuration && configuration.getOwner() === configurationOwner && app.workspace === workspace && app.core === core;
}

const stale = (): Error => new Error("This startup action belongs to a previous vault, configuration or workspace owner.");
const rawSignature = (value: unknown): string | undefined => JSON.stringify(value);

/** Called only by the transition enabling Daily notes, before its runtime is installed. */
export async function migrateDailyOpening(app: App, enabledTransition: () => boolean = () => true): Promise<VaultConfigurationDocument | null> {
  const owned = selectionOwner(app), configuration = app.configuration;
  const check = (): void => { if (!owned() || !enabledTransition()) { throw stale(); } };
  check();
  const original = await configuration.read("daily-notes"); check();
  if (!original.data.autorun) { return null; }
  if (app.vault.readOnly) { throw new Error("The legacy Daily notes startup preference cannot be migrated in a read-only vault."); }
  const legacy = rawSignature(original.data.autorun), document = await configuration.read("app"); check();
  const behavior = document.data.openBehavior === undefined ? "" : document.data.openBehavior;
  if (behavior === "") {
    // Keep the only durable intent until the replacement app preference is acknowledged.
    await configuration.write(document, { ...document.data, openBehavior: "daily" }); check();
  }
  const current = await configuration.read("daily-notes"); check();
  if (!current.data.autorun) { return current; }
  if (rawSignature(current.data.autorun) !== legacy) { throw new Error("The legacy Daily notes startup preference changed during migration; its newer value was retained."); }
  const data = { ...current.data }; delete data.autorun;
  const saved = await configuration.write(current, data); check();
  return saved;
}

export interface OpeningReadyOptions {
  /** Query the still-current explicit ingress again before every create/dispatch. */
  suppressed?(): boolean;
  before?(): Promise<void>;
}

interface PreparedOpening {
  owner: () => boolean;
  action: unknown;
  signature: string | undefined;
  promise?: Promise<void>;
}

/** One captured preference and at most one action for each actual vault selection. */
export class StartupOpening {
  private prepared: PreparedOpening | null = null;
  constructor(private readonly app: App) {}
  clear(): void { this.prepared = null; }

  capture(): void {
    if (!this.app.vault.rootPath) { this.clear(); return; }
    if (this.prepared?.owner()) { return; }
    const action = this.app.vault.getConfig("openBehavior");
    this.prepared = { owner: selectionOwner(this.app), action, signature: rawSignature(action) };
  }

  run(options: OpeningReadyOptions = {}): Promise<void> {
    const prepared = this.prepared;
    if (!prepared) { return options.before?.() ?? Promise.resolve(); }
    if (prepared.promise) { return prepared.promise; }
    const app = this.app, vault = app.vault, vaultRoot = vault.getRoot(), adapterOwner = vault.getAdapterOwner(), workspace = app.workspace, source = workspace.activeLeaf, sourceView = source.view;
    const parent = source.parent, tree = source.getRoot(), pinned = source.pinned, group = workspace.getGroup(source), history = source.history, historyIndex = source.historyIndex;
    const session = source.session, text = sourceView instanceof MarkdownView ? sourceView.getViewData() : null;
    const sourceFile = sourceView instanceof FileView ? sourceView.file : null, sourcePath = sourceFile?.path;
    const editorDocument = sourceView instanceof MarkdownView ? sourceView.editor.cm.state.doc : null, selection = sourceView instanceof MarkdownView ? sourceView.editor.cm.state.selection : null;
    let navigating = false;
    const current = (ignoreSuppression = false): boolean => {
      try {
        return this.prepared === prepared && prepared.owner() && !app.changingVault && !app.core.busy && workspace.isReadyForStartup && (ignoreSuppression || !options.suppressed?.())
          && rawSignature(app.vault.getConfig("openBehavior")) === prepared.signature && workspace.activeLeaf === source && workspace.getLeafById(source.id) === source
          && source.parent === parent && source.getRoot() === tree && source.pinned === pinned && workspace.getGroup(source) === group
          && (navigating || source.view === sourceView && source.session === session && source.history === history && source.historyIndex === historyIndex
            && (!(sourceView instanceof FileView) || sourceView.file === sourceFile && (!sourceFile || sourceFile.path === sourcePath && app.vault.getFileByPath(sourcePath!) === sourceFile))
            && (!(sourceView instanceof MarkdownView) || sourceView.getViewData() === text && sourceView.editor.cm.state.doc === editorDocument && sourceView.editor.cm.state.selection === selection));
      } catch { return false; }
    };
    const check = (): void => { if (!current()) { throw stale(); } };
    const perform = async (): Promise<void> => {
      // Suppression is an ordinary no-op, including malformed explicit links;
      // the owning ingress still reports or opens the requested target afterward.
      if (!current(true)) { return; }
      await options.before?.();
      if (!current()) { return; }
      const action = prepared.action;
      if (typeof action !== "string") { return; }
      let file: TFile | null = null;
      if (action === "new") {
        const active = workspace.getActiveViewOfType(MarkdownView);
        if (active && openingNoteBody(active.getViewData()).trim() === "") { return; }
        if (app.vault.readOnly) { throw new Error("This vault is read-only. A new startup note cannot be created."); }
        file = await this.createNote(current);
      } else if (action === "daily") {
        if (!app.core.isEnabled("daily-notes")) { return; }
        file = await app.core.notes.resolveStartupDaily(current);
      } else if (action.startsWith("file:")) {
        const entry = app.vault.getAbstractFileByPathInsensitive(openingFilePath(action.slice(5)));
        if (entry instanceof TFile) { file = entry; }
      }
      if (!file) { return; }
      check();
      const path = file.path, stat = { ...file.stat }, type = workspace.viewTypeForExtension(file.extension), creator = type ? workspace.registeredViewCreators[type] : undefined;
      const ownsFile = (): boolean => current() && file!.vault === app.vault && file!.path === path && app.vault.getFileByPath(path) === file
        && file!.stat.mtime === stat.mtime && file!.stat.ctime === stat.ctime && file!.stat.size === stat.size
        && workspace.viewTypeForExtension(file!.extension) === type && (!type || workspace.registeredViewCreators[type] === creator);
      if (!ownsFile()) { throw stale(); }
      const beforeLeaves = new Set(workspace.leaves());
      let leaf = workspace.getLeaf(false);
      const external = !type && !(leaf.view instanceof FileView && leaf.view.canAcceptExtension(file.extension)) && canUseNativeFiles(app);
      // Preserve Slopsidian's manual drafts instead of implicitly saving a
      // previously edited destination while applying a startup preference.
      if (!external && (leaf.session?.dirty || leaf.view instanceof TextFileView && leaf.view.hasUnsavedChanges)) { leaf = workspace.createTab(leaf.parent); }
      const created = !beforeLeaves.has(leaf), initialView = leaf.view, targetParent = leaf.parent, targetTree = leaf.getRoot(), targetPinned = leaf.pinned, targetGroup = workspace.getGroup(leaf);
      const targetDocument = initialView.containerEl.ownerDocument;
      let requestOwner = workspace.captureViewRequestOwner(leaf), arming = false;
      const destination = (): boolean => ownsFile() && workspace.getLeafById(leaf.id) === leaf && leaf.parent === targetParent && leaf.getRoot() === targetTree
        && leaf.pinned === targetPinned && workspace.getGroup(leaf) === targetGroup && leaf.view.containerEl.ownerDocument === targetDocument
        && Boolean(targetDocument.defaultView) && !targetDocument.defaultView?.closed && leaf.view.containerEl.isConnected && (arming || requestOwner());
      try {
        if (!destination()) { throw stale(); }
        if (external) {
          const native = captureNativeFileAction(app, file, "open", targetDocument, leaf.view.isLoaded ? leaf : undefined, {}, destination);
          if (!native) { throw new Error("The native startup target or its owning window is no longer available."); }
          await native.run();
        } else {
          navigating = true;
          // Request installation is synchronous up to the leaf queue. Capture
          // its resulting lease before allowing any asynchronous load to run.
          arming = true;
          const loading = workspace.openInLeaf(leaf, file, true, false, destination);
          requestOwner = workspace.captureViewRequestOwner(leaf); arming = false;
          await loading;
        }
      } catch (error) {
        if (created && app.workspace === workspace && app.vault === vault && vault.getRoot() === vaultRoot && vault.getAdapterOwner() === adapterOwner
          && requestOwner() && workspace.getLeafById(leaf.id) === leaf && leaf.parent === targetParent && leaf.getRoot() === targetTree && leaf.pinned === targetPinned
          && workspace.getGroup(leaf) === targetGroup && !leaf.isBusy && !leaf.session?.dirty && !(leaf.view instanceof TextFileView && leaf.view.hasUnsavedChanges)
          && leaf.view.containerEl.ownerDocument === targetDocument && workspace.canCloseLeaf(leaf)) {
          try { await workspace.closeLeaf(leaf); }
          catch (cleanup) { throw new AggregateError([error, cleanup], "The startup target could not open or retire its unchanged clean tab."); }
        }
        throw error;
      }
    };
    prepared.promise = perform();
    return prepared.promise;
  }

  private async createNote(current: () => boolean): Promise<TFile> {
    const app = this.app, vault = app.vault, manager = app.fileManager, source = app.workspace.getActiveFile()?.path ?? "";
    const location = vault.getConfig("newFileLocation"), folder = vault.getConfig("newFileFolderPath"), parent = manager.getNewFileParent(source), parentPath = parent.path;
    const check = (): void => {
      if (!current() || app.fileManager !== manager || app.vault !== vault || vault.readOnly || !(parent instanceof TFolder) || parent.vault !== vault
        || parent.path !== parentPath || vault.getFolderByPath(parentPath) !== parent || vault.getConfig("newFileLocation") !== location || vault.getConfig("newFileFolderPath") !== folder) { throw stale(); }
    };
    check();
    for (let attempt = 0; attempt < 100; attempt++) {
      const base = manager.getNewNotePath("Untitled", source).replace(/\.md$/i, ""), path = vault.getAvailablePath(base, "md");
      check();
      try {
        const file = await vault.create(path, ""); check();
        if (file.vault !== vault || vault.getFileByPath(path) !== file) { throw stale(); }
        return file;
      } catch (error) {
        check();
        if (!(error instanceof HostError) || error.status !== 409) { throw error; }
        await vault.refresh(); check();
      }
    }
    throw new Error("No available Untitled startup note name could be created after concurrent file changes.");
  }
}
