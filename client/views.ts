import type { App } from "./app";
import { copyViewData, type FileEntry, type VaultDocument, type ViewState, type ViewStateResult } from "./contracts";
import { reportError } from "./dom";
import { icon, iconButton } from "./icons";
import { Component } from "./plugin";
import type { Menu } from "./menu";
import { TFile, type TFolder } from "./vault";
import type { WorkspaceLeaf } from "./workspace";

export type ViewCreator = (leaf: WorkspaceLeaf) => View;

export abstract class View extends Component {
  readonly app: App;
  readonly containerEl = document.createElement("div");
  readonly headerEl = document.createElement("div");
  readonly actionsEl = document.createElement("div");
  protected readonly bodyEl = document.createElement("div");
  icon = "file";
  navigation = false;
  private state: Record<string, unknown> = {};
  private ephemeralState: Record<string, unknown> = {};
  private opened = false;
  private closePrepared = false;

  constructor(readonly leaf: WorkspaceLeaf) {
    super();
    this.app = leaf.workspace.app;
    this.containerEl.className = "workspace-leaf-content";
    this.headerEl.className = "view-header";
    this.actionsEl.className = "view-actions";
    this.bodyEl.className = "view-content";
    this.bodyEl.tabIndex = -1;
    this.headerEl.append(this.actionsEl);
    this.containerEl.append(this.headerEl, this.bodyEl);
  }

  abstract getViewType(): string;
  abstract getDisplayText(): string;
  getIcon(): string { return this.icon; }
  getState(): Record<string, unknown> { return copyViewData(this.state); }
  async setState(state: unknown, _result: ViewStateResult): Promise<void> { this.state = copyViewData(state); }
  getEphemeralState(): Record<string, unknown> { return copyViewData(this.ephemeralState); }
  setEphemeralState(state: unknown): void { this.ephemeralState = copyViewData(state); }
  onResize(): void {}
  /** Populate this view's menu for its ellipsis or tab-header context menu. */
  onPaneMenu(_menu: Menu, _source: "more-options" | "tab-header" | string): void {}
  /** Tab actions are offered even while this tab's pane is hidden. */
  onTabMenu(_menu: Menu): void {}

  /** Bind an offered action to the exact pane, file and workspace that offered it. */
  protected paneMenuAction(action: () => unknown): () => unknown {
    const { app, leaf } = this, workspace = leaf.workspace, root = app.vault.rootPath, vault = app.vault, vaultRoot = vault.getRoot(), tree = leaf.getRoot(), parent = leaf.parent;
    const fileView = this instanceof FileView, file = fileView ? this.file : null, path = file?.path;
    const requireCurrent = (): void => {
      if (app.workspace !== workspace || app.vault !== vault || root !== vault.rootPath || vault.getRoot() !== vaultRoot || leaf.view !== this || leaf.parent !== parent || leaf.getRoot() !== tree
        || !workspace.canUseLeaf(leaf) || fileView && (!(this instanceof FileView) || this.file !== file || file && (file.path !== path || vault.getFileByPath(path!) !== file))) {
        throw new Error("This pane or its file changed. Open its menu again.");
      }
    };
    return () => {
      requireCurrent();
      workspace.setActiveLeaf(leaf, { focus: false });
      requireCurrent();
      return action();
    };
  }
  /** The view's DOM was re-parented into another window's document, so document-bound resources must follow. */
  onWindowMoved(_doc: Document): void {}
  /** A reason this view cannot follow into a popout window, checked before anything moves; null when it can. */
  windowMoveRefusal(): string | null { return null; }
  focus(): void { this.bodyEl.focus(); }
  protected async onOpen(): Promise<void> {}
  protected async onBeforeClose(): Promise<void> {}
  protected async onClose(): Promise<void> {}
  protected async unloadViewContent(): Promise<void> {}

  async openView(): Promise<void> {
    this.closePrepared = false;
    await this.load();
    this.opened = true;
    await this.onOpen();
  }

  async prepareClose(): Promise<void> {
    if (this.opened && !this.closePrepared) {
      await this.onBeforeClose();
      this.closePrepared = true;
    }
  }

  cancelPreparedClose(): void { this.closePrepared = false; }

  async closeView(): Promise<void> {
    await this.prepareClose();
    const opened = this.opened;
    this.opened = false;
    this.closePrepared = false;
    this.containerEl.remove();
    await this.unloadAndWait();
    if (opened) {
      await this.onClose();
      await this.unloadViewContent();
    }
  }
}

export abstract class ItemView extends View {
  readonly contentEl = this.bodyEl;

  override focus(): void { this.contentEl.focus(); }

  override onTabMenu(menu: Menu): void {
    super.onTabMenu(menu);
    const app = this.app, leaf = this.leaf, workspace = leaf.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot();
    const parent = leaf.parent, tree = leaf.getRoot(), group = workspace.getGroup?.(leaf) ?? null, document = this.containerEl.ownerDocument;
    const adapter = vault.adapter, pinned = leaf.pinned;
    const file = (this as ItemView & { file?: TFile | null }).file, path = file?.path;
    const requireOwner = (): void => {
      if (app.workspace !== workspace || app.vault !== vault || vault.rootPath !== root || vault.getRoot() !== vaultRoot
        || leaf.view !== this || leaf.parent !== parent || leaf.getRoot() !== tree
        || workspace.getLeafById(leaf.id) !== leaf || !this.isLoaded || !this.containerEl.isConnected || this.containerEl.ownerDocument !== document
        || !workspace.canMoveLeaf(leaf, parent, parent.children.length)
        || (workspace.getGroup?.(leaf) ?? null) !== group || (this as ItemView & { file?: TFile | null }).file !== file
        || file && (file.path !== path || vault.getFileByPath(path!) !== file)) {
        throw new Error("The tab or linked group changed. Reopen its tab menu.");
      }
    };
    menu.addItem(item => item.setSection("pane").setTitle(group ? "Unlink tab" : "Link tab").setIcon("lucide-link").onClick(() => {
      requireOwner();
      if (group) { leaf.setGroup(null); } else { workspace.onStartLink(leaf); }
    }));
    if (workspace.popoutSupport().ok) {
      menu.addItem(item => {
        item.setSection("open").setTitle("Move to new window").setIcon("lucide-picture-in-picture").setDisabled(app.core.busy || !workspace.canPopoutLeaf(leaf)).onClick(() => {
          requireOwner();
          if (vault.adapter !== adapter || leaf.pinned !== pinned || !document.defaultView || document.defaultView.closed || app.core.busy || !workspace.canPopoutLeaf(leaf)) {
            throw new Error("This tab cannot move to a new window now. Reopen its tab menu.");
          }
          return workspace.popoutLeaf(leaf);
        });
        item.dom.dataset.tabWindow = "move";
      });
    }
  }

  override onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    const workspace = this.leaf.workspace, root = this.leaf.getRoot(), inSidebar = root === workspace.leftSplit || root === workspace.rightSplit;
    for (const [title, glyph, direction] of [["Split right", "separator-vertical", "vertical"], ["Split down", "separator-horizontal", "horizontal"]] as const) {
      menu.addItem(item => item.setTitle(title).setIcon(glyph).setSection("open").setDisabled(inSidebar && direction === "vertical")
        .onClick(this.paneMenuAction(() => workspace.duplicateLeaf(this.leaf, "split", direction))));
    }
  }

  addAction(icon: string, title: string, callback: (event: MouseEvent) => unknown): HTMLElement {
    const listener = (event: MouseEvent): void => { Promise.resolve().then(() => callback(event)).catch(reportError); };
    const button = iconButton(icon, title, listener);
    this.actionsEl.append(button);
    this.register(() => { button.removeEventListener("click", listener); button.remove(); });
    return button;
  }
}

export abstract class FileView extends ItemView {
  file: TFile | null = null;
  allowNoFile = false;
  override navigation = true;

  getDisplayText(): string { return this.file?.basename ?? "No file"; }
  override onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    const file = this.file; if (!file) { return; }
    for (const [title, glyph, action, section] of [["Rename...", "lucide-edit-3", "rename", "action"], ["Delete file", "trash-2", "trash", "danger"]] as const) {
      menu.addItem(item => item.setTitle(title).setIcon(glyph).setSection(section).setWarning(action === "trash").setDisabled(this.app.vault.readOnly)
        .onClick(this.paneMenuAction(() => {
          this.app.vault.assertWritable("file-management");
          this.app.fileManager.editDialog(action, file);
        })));
    }
    this.app.workspace.trigger("file-menu", menu, file, source, this.leaf);
  }
  override getState(): Record<string, unknown> {
    const state = super.getState();
    delete state.file;
    return this.file ? { ...state, file: this.file.path } : state;
  }

  override setEphemeralState(value: unknown): void {
    const state = copyViewData(value);
    const rename = state.rename;
    if (rename !== undefined && rename !== null && rename !== false) {
      if (rename !== "all" && rename !== "start" && rename !== "end") { throw new Error("A file rename selection must be all, start or end."); }
      if (!this.file) { throw new Error("Open a file before requesting its rename."); }
      this.app.fileManager.editDialog("rename", this.file, "", rename);
    }
    delete state.rename;
    super.setEphemeralState(state);
  }

  override async setState(value: unknown, result: ViewStateResult): Promise<void> {
    const state = copyViewData(value);
    let file: TFile | null = null;
    if (state.file != null) {
      if (typeof state.file !== "string") {
        throw new Error("A file view needs a relative vault file path.");
      }
      const entry = this.app.vault.getAbstractFileByPath(state.file);
      if (!(entry instanceof TFile)) {
        throw new Error(`The view's file does not exist: ${state.file}`);
      }
      file = entry;
    } else if (!this.allowNoFile) {
      throw new Error(`The ${this.getViewType()} view needs a vault file.`);
    }
    const previous = this.file;
    if (previous !== file) {
      await this.loadFile(file);
      result.history = true;
    }
    await super.setState(state, result);
  }

  async loadFile(file: TFile | null, current: () => boolean = () => true): Promise<boolean> {
    if (file !== null && (!(file instanceof TFile) || file.vault !== this.app.vault || this.app.vault.getAbstractFileByPath(file.path) !== file)) {
      throw new Error("A file view can only load a current file from its own vault.");
    }
    const previous = this.file;
    if (previous === file || !current()) { return false; }
    let requested = false;
    try {
      if (previous) {
        await this.onUnloadFile(previous);
      }
      if (!current()) { return false; }
      this.file = file;
      requested = true;
      if (file) {
        await this.onLoadFile(file);
      }
    } catch (error) {
      if (!current()) { return false; }
      if (requested && file) {
        try {
          await this.onUnloadFile(file);
        } catch (cleanupError) {
          error = new AggregateError([error, cleanupError], "The file view could not load or clean up the requested file.");
        }
      }
      await this.restoreFileAfterFailure(previous, error);
    }
    return current();
  }

  async onLoadFile(_file: TFile): Promise<void> {}
  async onUnloadFile(_file: TFile): Promise<void> {}
  async onRename(_file: TFile): Promise<void> {}
  canAcceptExtension(extension: string): boolean { return this.leaf.workspace.viewTypeForExtension(extension) === this.getViewType(); }

  protected override async unloadViewContent(): Promise<void> {
    if (this.file) {
      await this.loadFile(null);
    }
  }

  protected override async onClose(): Promise<void> {
    this.contentEl.replaceChildren();
    await this.unloadViewContent();
  }

  protected async restoreFileAfterFailure(file: TFile | null, error: unknown): Promise<never> {
    this.file = file;
    if (file) {
      try {
        await this.onLoadFile(file);
      } catch (restoreError) {
        throw new AggregateError([error, restoreError], "The file view could not restore its previous file after a failed transition.");
      }
    }
    throw error;
  }

  override async closeView(): Promise<void> {
    await super.closeView();
    this.file = null;
  }
}

export abstract class EditableFileView extends FileView {
  /** True only when this view implements a read-only presentation. */
  get isReadOnly(): boolean { return false; }
}

/**
 * The only way a non-Markdown text view exposes unsaved state to persistent draft capture. `busy` (loading/renaming)
 * and `error` (the view could not serialise) are never treated as clean, so they can neither store nor retire a draft.
 */
export interface TextDraftSnapshot {
  provider: string;
  state: "dirty" | "clean" | "busy" | "error";
  saving: boolean;
  path: string;
  root: string | null;
  text: string;
  version: string;
  hasBom: boolean;
  error?: string;
}

export abstract class TextFileView extends EditableFileView {
  private contentData = "";
  private document: VaultDocument | null = null;
  private saving: Promise<void> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private loading = false;
  private draftRoot: string | null = null;
  /** Set by built-in views ("core:canvas", "core:bases") or by enableDraftRecovery(); null means not captured. */
  protected slopsidianDraftProvider: string | null = null;

  /** Opt-in for plugin-owned text views. Capture only calls this view's own getViewData()/isDirty during normal passes. */
  enableDraftRecovery(): void {
    if (this.slopsidianDraftProvider === null) { this.slopsidianDraftProvider = "view:" + this.getViewType(); }
  }
  get draftRecoveryProvider(): string | null { return this.slopsidianDraftProvider; }

  captureDraft(): TextDraftSnapshot | null {
    const provider = this.slopsidianDraftProvider, file = this.file, document = this.document;
    if (!provider || !file) { return null; }
    const empty = { provider, saving: this.isSaving, path: file.path, root: this.draftRoot, text: "", version: document?.version ?? "", hasBom: document?.hasBom ?? false };
    if (this.loading || !document || document.file.path !== file.path) { return { ...empty, state: "busy" }; }
    try {
      if (this.isReadOnly) { return { ...empty, state: "clean" }; }
      const dirty = this.hasUnsavedChanges;
      return dirty || this.isSaving ? { ...empty, state: dirty ? "dirty" : "clean", text: this.viewData() } : { ...empty, state: "clean" };
    } catch (error) { return { ...empty, state: "error", error: String((error as Error)?.message ?? error) }; }
  }

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.register(() => this.cancelSave());
    this.registerEvent(this.app.vault.on("modify", file => {
      if (file === this.file && this.document && !this.hasUnsavedChanges && !this.isSaving) {
        return this.reload(false);
      }
    }));
  }

  abstract getViewData(): string;
  abstract setViewData(data: string, clear: boolean): void | Promise<void>;
  abstract clear(): void | Promise<void>;

  get data(): string { return this.contentData; }
  set data(value: string) { this.contentData = value; }
  get hasUnsavedChanges(): boolean {
    if (this.loading || !this.document) { return false; }
    const state: unknown = this.isDirty;
    const dirty: unknown = typeof state === "function" ? state.call(this) : state;
    if (typeof dirty !== "boolean") { throw new Error("A text view's dirty state must be Boolean or a method returning Boolean."); }
    return dirty;
  }
  get isDirty(): boolean { return !this.loading && this.document !== null && this.viewData() !== this.document.content; }
  get isSaving(): boolean { return this.saving !== null; }
  get savedDocument(): VaultDocument | null { return this.document; }

  acceptFileRename(file: FileEntry): void {
    if (this.document) { this.document = { ...this.document, file }; }
  }

  get isReadOnlyForMutation(): boolean { return this.leaf.workspace.isChangingFiles; }

  readonly requestSave = (): void => {
    if (this.app.vault.readOnly || this.loading || !this.savedDocument) {
      return;
    }
    this.cancelSave();
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.save().catch(reportError);
    }, 2000);
    this.changed();
  };

  protected cancelSave(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }

  private viewData(): string {
    const text = this.getViewData();
    if (typeof text !== "string") {
      throw new Error("TextFileView.getViewData() must return a string.");
    }
    return text;
  }

  private changed(): void {
    this.leaf.updateHeader();
    this.leaf.workspace.notifyEditor();
  }

  protected override async onBeforeClose(): Promise<void> {
    await super.onBeforeClose();
    if (this.file && !this.isReadOnly) { await this.save(); }
  }

  override async onLoadFile(file: TFile): Promise<void> {
    this.cancelSave();
    this.loading = true;
    try {
      const root = this.app.vault.rootPath;
      const document = await this.app.vault.readDocument(file.path);
      if (this.app.vault.rootPath !== root) { throw new Error("The vault changed while this file was loading."); }
      this.data = document.content;
      await this.setViewData(document.content, true);
      this.document = document;
      this.draftRoot = root;
    } finally {
      this.loading = false;
    }
    this.changed();
  }

  override async onUnloadFile(_file: TFile): Promise<void> {
    this.cancelSave();
    if (this.document && this._loaded && !this.isReadOnly) {
      await this.save(true);
    } else {
      // Close preflight saves before owned unload can dispose the text model.
      await this.clear();
      this.data = "";
      this.document = null;
    }
  }

  protected override async restoreFileAfterFailure(file: TFile | null, error: unknown): Promise<never> {
    if (file === this.file && file?.path === this.savedDocument?.file.path && this.hasUnsavedChanges) {
      throw error;
    }
    return super.restoreFileAfterFailure(file, error);
  }

  async save(clear = false): Promise<void> {
    this.cancelSave();
    const persist = async (): Promise<void> => {
      const file = this.file;
      if (!file || !this.document) {
        throw new Error("Load a text file before saving its view.");
      }
      while (this.viewData() !== this.document.content) {
        this.app.vault.assertWritable("save-view", file.path);
        const text = this.viewData();
        this.data = text;
        this.document = await this.app.vault.writeDocument(file.path, text, this.document.version, false);
      }
      if (clear) {
        const text = this.viewData();
        try {
          await this.clear();
        } catch (error) {
          try {
            await this.setViewData(text, false);
          } catch (restoreError) {
            throw new AggregateError([error, restoreError], "The text view could not clear or restore its saved contents.");
          }
          throw error;
        }
        this.data = "";
        this.document = null;
      }
    };
    const operation = (this.saving ?? Promise.resolve()).then(persist, persist);
    this.saving = operation;
    try {
      await operation;
    } finally {
      if (this.saving === operation) {
        this.saving = null;
      }
      this.changed();
    }
  }

  async reload(discard = true): Promise<void> {
    this.cancelSave();
    if (this.saving) {
      await Promise.allSettled([this.saving]);
    }
    const file = this.file;
    if (!file || !this.document) {
      throw new Error("Load a text file before reloading its view.");
    }
    if (!discard && this.hasUnsavedChanges) {
      return;
    }
    const text = this.viewData();
    const document = await this.app.vault.readDocument(file.path);
    if (this.file !== file || this.viewData() !== text) {
      if (discard) {
        throw new Error("The text view changed while reloading. Its unsaved data is retained.");
      }
      return;
    }
    if (document.version === this.document?.version && !discard) {
      return;
    }
    this.loading = true;
    try {
      try {
        await this.setViewData(document.content, discard);
      } catch (error) {
        try {
          await this.setViewData(text, false);
        } catch (restoreError) {
          throw new AggregateError([error, restoreError], "The text view could not reload or restore its previous contents.");
        }
        throw error;
      }
      this.data = document.content;
      this.document = document;
    } finally {
      this.loading = false;
    }
    this.changed();
  }
}

export class EmptyView extends ItemView {
  private readonly actionListEl: HTMLDivElement;
  private readonly actions = new Map<string, { button: HTMLButtonElement; shortcut: HTMLSpanElement; dispose: () => void }>();
  private rootPath: string | null = null;
  private vaultRoot: TFolder | null = null;
  private active = false;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.contentEl.classList.add("empty-view");
    const doc = this.contentEl.ownerDocument;
    const empty = doc.createElement("div");
    empty.className = "empty-state";
    const container = doc.createElement("div");
    container.className = "empty-state-container";
    this.actionListEl = doc.createElement("div");
    this.actionListEl.className = "empty-state-action-list";
    container.append(this.actionListEl);
    empty.append(container);
    this.contentEl.append(empty);
  }

  protected override async onOpen(): Promise<void> {
    this.active = true;
    this.rootPath = this.app.vault.rootPath;
    this.vaultRoot = this.app.vault.getRoot();
    this.register(() => {
      this.active = false;
      for (const action of this.actions.values()) { action.dispose(); }
      this.actions.clear();
      this.actionListEl.replaceChildren();
    });
    const refresh = (): void => this.updateActions();
    this.registerEvent(this.app.core.on("changed", refresh));
    this.registerEvent(this.app.vault.on("snapshot-changed", refresh));
    this.registerEvent(this.app.workspace.on("layout-change", refresh));
    this.registerEvent(this.app.workspace.on("layout-ready", refresh));
    this.register(this.app.configuration.watch("hotkeys", refresh));
    // The manager also allows active, unsaved overrides. Refresh those before an action is used.
    this.registerDomEvent(this.actionListEl, "pointerenter", refresh);
    this.registerDomEvent(this.actionListEl, "focusin", refresh);
    this.updateActions();
  }

  override onWindowMoved(): void { this.updateActions(); }

  private current(): boolean {
    return this.active && this.isLoaded && this.leaf.view === this && this.rootPath === this.app.vault.rootPath
      && this.vaultRoot === this.app.vault.getRoot();
  }

  private canRun(command: string, writes: boolean): boolean {
    return this.current() && Boolean(this.rootPath) && !this.app.changingVault && !this.app.core.busy
      && !this.app.workspace.isChangingFiles && (!writes || !this.app.vault.readOnly) && this.app.commands.isRunnable(command);
  }

  private updateActions(): void {
    if (!this.current()) {
      for (const action of this.actions.values()) { action.button.disabled = true; }
      return;
    }
    const definitions: { command: string; label: string; glyph: string; writes: boolean }[] = [
      { command: "workspace:new-file", label: "New note", glyph: "lucide-square-pen", writes: true },
    ];
    if (this.app.core.isEnabled("bases")) { definitions.push({ command: "bases:new-file", label: "New base", glyph: "lucide-layout-list", writes: true }); }
    if (this.app.core.isEnabled("canvas")) { definitions.push({ command: "canvas:new-file", label: "New canvas", glyph: "lucide-layout-dashboard", writes: true }); }
    if (this.app.vault.getRoot().children.length) { definitions.push({ command: "switcher:open", label: "Go to file", glyph: "lucide-search", writes: false }); }
    if (this.app.core.isEnabled("webviewer") && this.app.commands.commands["webviewer:open"]) {
      definitions.push({ command: "webviewer:open", label: "Open web viewer", glyph: "lucide-globe-2", writes: false });
    }
    const doc = this.actionListEl.ownerDocument;
    const focused = doc.activeElement;
    const focusedIndex = [...this.actionListEl.children].findIndex(button => button.contains(focused));
    const retained = new Set(definitions.map(definition => definition.command));
    for (const [command, action] of this.actions) {
      if (!retained.has(command)) { action.dispose(); action.button.remove(); this.actions.delete(command); }
    }
    const ordered: HTMLButtonElement[] = [];
    for (const definition of definitions) {
      const { command, label, glyph, writes } = definition;
      let action = this.actions.get(command);
      if (!action) {
        const button = doc.createElement("button");
        button.type = "button";
        button.className = "text-icon-button mod-pill empty-state-action";
        button.dataset.emptyCommand = command;
        button.dataset.tooltip = label;
        button.setAttribute("aria-label", label);
        button.append(icon(glyph));
        const text = doc.createElement("span");
        text.className = "text-button-label";
        text.textContent = label;
        const shortcut = doc.createElement("span");
        shortcut.className = "empty-state-hotkey";
        shortcut.setAttribute("aria-hidden", "true");
        button.append(text, shortcut);
        const entry = { button, shortcut, dispose: (): void => button.removeEventListener("click", click) };
        const owned = (): boolean => this.actions.get(command) === entry && button.isConnected && button.parentElement === this.actionListEl
          && this.contentEl.contains(this.actionListEl) && this.leaf.containerEl.contains(this.containerEl) && this.canRun(command, writes);
        const click = (): void => {
          if (!owned()) { return; }
          try {
            this.app.workspace.setActiveLeaf(this.leaf, { focus: false });
            if (owned()) { this.app.commands.executeCommandById(command); }
          } catch (error) { reportError(error); }
        };
        button.addEventListener("click", click);
        this.actions.set(command, action = entry);
      }
      action.button.disabled = !this.canRun(command, writes);
      const shortcut = this.app.hotkeyManager.printHotkeyForCommand(command);
      action.shortcut.textContent = shortcut;
      action.shortcut.hidden = !shortcut;
      // Avoid moving existing focused buttons when a different plugin adds or removes an action.
      const index = ordered.length;
      if (this.actionListEl.children[index] !== action.button) { this.actionListEl.insertBefore(action.button, this.actionListEl.children[index] ?? null); }
      ordered.push(action.button);
    }
    if (focusedIndex >= 0 && (!this.actionListEl.contains(focused) || ordered.some(button => button === focused && button.disabled))) {
      const next = ordered.slice(focusedIndex).find(button => !button.disabled) ?? ordered.slice(0, focusedIndex).reverse().find(button => !button.disabled);
      (next ?? this.contentEl).focus({ preventScroll: true });
    }
  }

  getViewType(): string { return "empty"; }
  getDisplayText(): string { return "New tab"; }
}

export class UnavailableView extends ItemView {
  constructor(leaf: WorkspaceLeaf, readonly saved: ViewState, reason: string) {
    super(leaf);
    this.contentEl.classList.add("unavailable-view");
    this.contentEl.setAttribute("role", "status");
    const heading = document.createElement("h2");
    heading.textContent = "View unavailable";
    const message = document.createElement("p");
    message.textContent = reason;
    const detail = document.createElement("p");
    detail.textContent = `Saved view: ${saved.type}. Its state is retained. Enable its plugin to restore it.`;
    this.contentEl.append(heading, message, detail);
  }

  getViewType(): string { return "unavailable"; }
  getDisplayText(): string { return `${this.saved.type} (unavailable)`; }
  override getState(): Record<string, unknown> { return copyViewData(this.saved.state); }
}
