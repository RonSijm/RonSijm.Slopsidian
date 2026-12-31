import { Transaction, type EditorState, type Extension } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import type CodeMirror from "codemirror";
import type { App } from "./app";
import { canUseNativeFiles, captureNativeFileAction } from "./native-file-actions";
import { copyViewData, requestJson, validateViewType, writeJson, type FileEntry, type LeafLayout, type MarkdownEditingMode, type MarkdownMode, type SidebarLayout, type SplitLayout, type TabsLayout, type VaultDocument, type ViewState, type ViewStateResult, type WorkspaceLayout } from "./contracts";
import { element, reportError } from "./dom";
import { Editor } from "./editor";
import { EditorView } from "@codemirror/view";
import { readEditorDefaultPreferences } from "./editor-defaults";
import { editorOption } from "./editor-options";
import { moveFoldPreferences } from "./fold-state-storage";
import { metadataCollapseState, moveMetadataCollapsePreferences } from "./property-presentation";
import { Events } from "./events";
import { icon, iconButton } from "./icons";
import { TAbstractFile, TFile } from "./vault";
import { ReadingView } from "./reading";
import { parseLinktext, resolveLink, resolveSubpath } from "./links";
import { mediaSubpathKind, parsePdfSubpath, parseVideoSubpath } from "./media-policy";
import { EmptyView, FileView, ItemView, TextFileView, UnavailableView, View, type ViewCreator } from "./views";
import type { HoverLinkSource } from "./hover";
import { Menu } from "./menu";
import { appendMarkdownFormattingMenu, captureEditorMenuOwner, canFormatMarkdownView } from "./editor-formatting-menu";
import { appendInternalLinkContextMenu, appendExternalLinkContextMenu } from "./link-context-menu";
import { appendMarkdownTokenMenu } from "./editor-context-menu";
import { livePreview, refreshLivePreviewMetadata, refreshLivePreviewPreferences } from "./live-preview";
import { MetadataEditor } from "./properties";
import { canExportNote } from "./print-export-availability";
import { syncWorkspaceChildren } from "./workspace-dom";
import { WorkspaceTabDrag } from "./workspace-tab-drag";
import { tabGroupMenuButton } from "./workspace-tab-group";
import { retireLeafMenuIntent } from "./leaf-menu-intent";
import { StackedTabsPresentation } from "./workspace-stacked-tabs";
import { createTabCloseAction, type TabCloseAction, type TabCloseMode } from "./workspace-tab-close";
import { historyMenuOwner, installHistoryMenu } from "./workspace-history-menu";
import { WorkspacePaneResize } from "./workspace-pane-resize";
import { selectLinkedPane } from "./workspace-link-target";
import { paneDimensions, resizedPaneDimensions } from "./workspace-pane-size";
import { prepareOriginalWorkspace, readOriginalWorkspace, startupWorkspace } from "./workspace-startup";
import { Notice } from "./ui";
import { RecentFiles, type RecentFilesOptions } from "./recent-files";
import { HISTORY_VIEW_ID, captureEntry, capturePresentation, refreshEntry, locationState, parseHistory, pruneEntries, readLocation, recordNavigation, serializeHistory, stepHistory, sameLocation, type NavigationEntry, type ParsedHistory } from "./workspace-history";
import { GROUPS_VIEW_ID, GROUP_ID, groupMembers, newGroupId, parseGroups, planLinkedNavigation, serializeGroups, type GroupMember, type LinkedResult } from "./workspace-groups";
import { MAX_POPOUTS, PopoutError, WINDOWS_VIEW_ID, collectLeaves, createWindowPopoutHost, desktopPopoutBridge, foldWindowsIntoMain, layoutIds, parseWindows, reconcilePending, type PendingWindow, serializeWindows, validBounds, type DesktopPopoutBridge, type ParsedWindows, type PopoutHost, type PopoutSurface, type WindowBounds, type WindowState } from "./workspace-window";

export type SplitDirection = "vertical" | "horizontal";
export type DockEdge = "left" | "right" | "top" | "bottom";
const dockEdges: readonly DockEdge[] = ["left", "right", "top", "bottom"];
export type PaneType = boolean | "tab" | "split" | "window";

export interface MarkdownFileInfo {
  readonly app: App;
  readonly file: TFile | null;
  readonly editor: Editor;
}

export interface NavigationSaveReceipt {
  readonly root: string | null;
  readonly previous: VaultDocument;
  readonly document: VaultDocument;
  readonly text: string;
}
export interface NavigationSaveTransition {
  readonly view: MarkdownView;
  readonly session: MarkdownView["session"];
  readonly receipt: NavigationSaveReceipt;
  readonly editorDocument: Editor["cm"]["state"]["doc"];
  readonly selection: Editor["cm"]["state"]["selection"];
}
type NavigationOwnerGuard = (request?: symbol, transition?: NavigationSaveTransition) => boolean;
type OpeningViewGuard = (transition?: NavigationSaveTransition) => void;

class DocumentSession {
  readonly leaves = new Set<MarkdownView>();
  readonly originRoot: string | null;
  text: string;
  dirty = false;
  private saving: Promise<void> | null = null;
  private reloadDepth = 0;
  private lastSaveReceipt: NavigationSaveReceipt | null = null;

  constructor(private readonly workspace: Workspace, public document: VaultDocument) {
    this.originRoot = workspace.app.vault.rootPath;
    this.text = document.content;
  }

  get isSaving(): boolean { return this.saving !== null; }
  get isReloading(): boolean { return this.reloadDepth > 0; }

  edit(origin: MarkdownView): void {
    this.text = origin.editor.getValue();
    this.dirty = this.text !== this.document.content;
    for (const leaf of this.leaves) {
      if (leaf !== origin) {
        leaf.editor.syncValue(this.text);
      }
      leaf.leaf.updateHeader();
    }
    this.workspace.trigger("editor-change", origin.editor, origin);
    this.workspace.notifyEditor();
    this.workspace.app.markdownAutosave?.changed(this);
  }

  async save(automatic = false, acknowledged?: (receipt: NavigationSaveReceipt) => void): Promise<void> {
    const previousReceipt = this.lastSaveReceipt;
    const report = (): void => { if (this.lastSaveReceipt && this.lastSaveReceipt !== previousReceipt) { acknowledged?.(this.lastSaveReceipt); } };
    this.workspace.app.markdownAutosave?.cancel(this);
    while (this.saving) {
      await this.saving;
    }
    if (!this.dirty) {
      report();
      return;
    }
    const operation = this.persist(automatic);
    this.saving = operation;
    this.workspace.app.markdownAutosave?.notify();
    try {
      await operation;
      this.workspace.app.markdownAutosave?.saved(this);
      report();
    } catch (error) {
      this.workspace.app.markdownAutosave?.failed(this, error);
      throw error;
    } finally {
      if (this.saving === operation) { this.saving = null; }
      if (!this.leaves.size && !this.dirty && this.workspace.sessions.get(this.document.file.path) === this) { this.workspace.sessions.delete(this.document.file.path); }
      this.workspace.app.markdownAutosave?.changed(this);
    }
  }

  private async persist(automatic: boolean): Promise<void> {
    while (this.dirty) {
      if (this.originRoot !== this.workspace.app.vault.rootPath || this.workspace.sessions.get(this.document.file.path) !== this) {
        throw new Error("This note no longer belongs to the selected workspace. Its unsaved text was retained.");
      }
      if (automatic && !this.workspace.app.markdownAutosave?.allows(this)) { return; }
      const text = this.text, previous = this.document;
      const saved = await this.workspace.app.vault.writeDocument(previous.file.path, text, previous.version, false);
      if (this.document !== previous || this.originRoot !== this.workspace.app.vault.rootPath || this.workspace.sessions.get(previous.file.path) !== this
        || saved.file.path !== previous.file.path || saved.content !== text) {
        throw new Error("The note's saved owner changed while saving. The acknowledged file was retained; refresh its current owner before navigating.");
      }
      this.document = { ...saved, hasBom: saved.hasBom ?? previous.hasBom ?? false };
      this.lastSaveReceipt = Object.freeze({ root: this.originRoot, previous, document: this.document, text });
      this.dirty = this.text !== text;
      for (const leaf of this.leaves) {
        leaf.leaf.updateHeader();
      }
      this.workspace.notifyEditor();
    }
  }

  async reload(discard: boolean): Promise<void> {
    this.reloadDepth++;
    this.workspace.app.markdownAutosave?.cancel(this);
    try {
      if (this.saving) {
        await this.saving;
      }
      const version = this.document.version;
      const text = this.text;
      const document = await this.workspace.app.vault.readDocument(this.document.file.path);
      if (this.workspace.sessions.get(this.document.file.path) !== this) {
        return;
      }
      if (this.text !== text || (!discard && (this.dirty || this.document.version !== version))) {
        if (discard) {
          throw new Error("The note was edited while reloading. Your unsaved text is retained; reload again when ready.");
        }
        return;
      }
      if (!discard && document.version === this.document.version && document.content === this.text) {
        this.document = document;
        return;
      }
      this.document = document;
      this.text = document.content;
      this.dirty = false;
      for (const leaf of this.leaves) {
        leaf.editor.setDocument(this.text, !this.workspace.app.changingVault && leaf.getMode() === "source");
        leaf.leaf.updateHeader();
      }
      this.workspace.notifyEditor();
    } finally {
      this.reloadDepth--;
      this.workspace.app.markdownAutosave?.changed(this);
    }
  }

  acceptDocument(document: VaultDocument, preserveHistory = false): void {
    if (this.dirty || this.isSaving) {
      throw new Error("Save the open note before replacing its document.");
    }
    this.document = document;
    this.text = document.content;
    for (const leaf of this.leaves) {
      leaf.editor.syncValue(this.text, preserveHistory);
      leaf.leaf.updateHeader();
    }
    this.workspace.app.markdownAutosave?.changed(this);
  }
}

const reportedHistoryIssues = new Set<string>();
/** Surfaces history data that had to be dropped or reduced, once per distinct message. */
function historyIssue(message: string): void {
  if (reportedHistoryIssues.has(message)) { return; }
  reportedHistoryIssues.add(message);
  reportError(new Error(message));
}

export class MarkdownView extends TextFileView {
  readonly editor: Editor;
  readonly sourceEl = document.createElement("div");
  readonly previewEl = document.createElement("div");
  readonly metadataEditor: MetadataEditor;
  private readonly inlineTitle = document.createElement("div");
  private readonly contextMenus = new Set<Menu>();
  session: DocumentSession | null = null;
  private mode: MarkdownMode = "source";
  private sourceEditing = true;
  private previewKey = "";
  private readonly reading: ReadingView;
  private readonly editorStates = new Map<string, EditorState>();
  private scrollCleanup: (() => void) | null = null;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    this.contentEl.classList.add("markdown-view-content");
    this.inlineTitle.className = "inline-title";
    this.sourceEl.className = "markdown-source-view mod-cm6";
    this.metadataEditor = new MetadataEditor(this.app.properties, () => this.file, {
      inDocument: true, onVisibilityChange: () => this.updateMetadataVisibility(), collapseState: metadataCollapseState(this.app),
      focusBefore: () => { if (this.inlineTitle.checkVisibility()) { this.inlineTitle.tabIndex = -1; this.inlineTitle.focus(); } else { this.focus(); } }, focusAfter: () => this.focus(),
    });
    this.contentEl.append(this.inlineTitle, this.metadataEditor.contentEl, this.sourceEl, this.previewEl);
    this.reading = new ReadingView(leaf, this.previewEl);
    this.editor = new Editor(this.sourceEl, () => {
      if (!this.session) {
        reportError(new Error("Open a Markdown file before editing."));
        return;
      }
      this.session.edit(this);
    }, () => leaf.workspace.saveAll(), () => {
      if (this.session && this.getMode() === "source") {
        leaf.workspace.trigger("editor-selection-change", this.editor, this);
        if (leaf.workspace.activeLeaf === leaf) { leaf.workspace.notifyEditor(); }
      }
      if (this.session) { leaf.workspace.locationChanged(); }
    }, this);
    this.app.attachments?.bind(this);
    this.registerDomEvent(this.contentEl, "scroll", () => {
      if (this.file) {
        leaf.workspace.trigger("markdown-scroll", this);
        if (leaf.workspace.activeLeaf === leaf) { leaf.workspace.notifyEditor(); }
        leaf.workspace.locationChanged();
      }
    });
    this.registerDomEvent(this.sourceEl, "contextmenu", event => {
      const Mouse = (this.sourceEl.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.MouseEvent;
      if (event.defaultPrevented || !Mouse || !(event instanceof Mouse) || !this.file || this.getMode() !== "source" || this.app.changingVault || this.leaf.workspace.isChangingFiles) { return; }
      const menu = Menu.forEvent(event);
      const current = captureEditorMenuOwner(this);
      menu.setSourceGuard(current);
      this.contextMenus.add(menu);
      menu.onHide(() => { this.contextMenus.delete(menu); });
      menu.dom.dataset.editorMenu = this.file.path;
      const RealmElement = (this.sourceEl.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.Element;
      const target = RealmElement && event.target instanceof RealmElement ? event.target : null;
      const field = target?.closest<HTMLElement>("[data-table-input]") ?? undefined;
      const tableCell = Boolean(field && field.ownerDocument === this.sourceEl.ownerDocument && this.editor.cm.dom.contains(field));
      const token = tableCell ? null : appendMarkdownTokenMenu(menu, this, event, current);
      appendMarkdownFormattingMenu(menu, this, current, { formatting: token === null, tableCell, tableCellField: tableCell ? field : undefined });
      for (const action of ["cut", "copy", "paste"] as const) {
        menu.addItem(item => item.setTitle(action[0].toUpperCase() + action.slice(1)).setIcon(action === "cut" ? "scissors" : action === "copy" ? "copy" : "clipboard-check").setSection("clipboard")
          .onClick(() => {
            if (!current()) { throw new Error("This editor or selection changed. Open its menu again."); }
            return this.editClipboard(action, current);
          }).setDisabled(action !== "copy" && !this.editor.canReplace() || action !== "paste" && !this.editor.getSelection()));
      }
      menu.addItem(item => item.setTitle("Select all").setIcon("box-select").setSection("clipboard").onClick(() => {
        if (!current()) { throw new Error("This editor or selection changed. Open its menu again."); }
        this.editor.setSelection({ line: 0, ch: 0 }, { line: this.editor.lastLine(), ch: this.editor.getLine(this.editor.lastLine()).length });
        if (this.app.workspace.activeLeaf === this.leaf && this.leaf.view === this) { this.editor.focus(); }
      }));
      this.app.workspace.trigger("editor-menu", menu, this.editor, this);
    });
    this.register(() => this.dismissMenus());
    for (const name of ["create", "modify", "delete", "rename"]) {
      this.registerEvent(this.app.vault.on(name, () => {
        this.refreshVaultLivePreview();
      }));
    }
    for (const reference of [
      this.app.metadataCache.on("changed", file => { if (file === this.file) { this.updateMetadata(); } }),
      this.app.metadataTypeManager.on("changed", () => this.metadataEditor.render(true)),
      this.app.workspace.on("editor-change", (_editor, view) => { if (view === this) { this.updateMetadata(); } }),
      this.app.core.on("changed", () => { this.updateMetadata(); this.refreshEditorPresentation(); }),
    ]) { this.registerEvent(reference); }
    for (const [plugin, extensions] of leaf.workspace.editorExtensions) {
      this.editor.addExtension(plugin, extensions);
    }
  }

  getViewType(): string { return "markdown"; }
  private dismissMenus(): void {
    for (const menu of this.contextMenus) { menu.hide(); }
    this.contextMenus.clear();
  }

  private async editClipboard(action: "copy" | "cut" | "paste", current: () => boolean): Promise<void> {
    if (!current() || action !== "copy" && !canFormatMarkdownView(this)) { throw new Error("This editor or selection is no longer available for clipboard actions."); }
    if (!this.file || !this.isLoaded || this.getMode() !== "source" || this.app.changingVault || this.leaf.workspace.isChangingFiles
      || !this.leaf.workspace.leaves().some(leaf => leaf.view === this)) {
      throw new Error("This source editor is no longer available for clipboard actions.");
    }
    const selection = this.editor.cm.state.selection;
    if (selection.ranges.length !== 1) { throw new Error("Clipboard actions with multiple selections are not supported. Select a single range first."); }
    const clipboard = navigator.clipboard;
    if (!clipboard) { throw new Error("Clipboard access requires a supported secure browser or the desktop application."); }
    const file = this.file;
    const root = this.app.vault.rootPath;
    const text = this.editor.getValue();
    let insertion = "";
    if (action === "paste") { insertion = await clipboard.readText(); }
    else {
      await clipboard.writeText(this.editor.getSelection());
      if (action === "copy") { return; }
    }
    if (!current() || !canFormatMarkdownView(this) || !this.isLoaded || this.file !== file || this.app.vault.rootPath !== root || this.getMode() !== "source" || this.app.changingVault || this.leaf.workspace.isChangingFiles
      || !this.leaf.workspace.leaves().some(leaf => leaf.view === this) || this.editor.getValue() !== text || !this.editor.cm.state.selection.eq(selection)) {
      throw new Error("The editor or selection changed during clipboard access. No text was replaced.");
    }
    if (action !== "paste" || insertion) {
      this.editor.cm.dispatch(this.editor.cm.state.replaceSelection(insertion.replace(/\r\n?|\n/g, this.editor.cm.state.lineBreak)), {
        annotations: [Transaction.userEvent.of(action === "paste" ? "input.paste" : "delete.cut"), isolateHistory.of("full")],
      });
    }
    if (this.app.workspace.activeLeaf === this.leaf && this.file === file && canFormatMarkdownView(this)) { this.editor.focus(); }
  }

  override get data(): string { return this.session?.text ?? ""; }
  override set data(value: string) { this.setViewData(value); }
  override get hasUnsavedChanges(): boolean { return this.session?.dirty ?? false; }
  override get isDirty(): boolean { return this.hasUnsavedChanges; }
  override get isSaving(): boolean { return this.session?.isSaving ?? false; }
  override get savedDocument(): VaultDocument | null { return this.session?.document ?? null; }
  override getDisplayText(): string { return this.file?.basename ?? "New tab"; }
  getViewData(): string { return this.editor.getValue(); }
  override getState(): Record<string, unknown> { return this.file ? { ...super.getState(), mode: this.mode, source: this.sourceEditing } : {}; }
  override getEphemeralState(): Record<string, unknown> {
    const state = super.getEphemeralState();
    if (!this.file || !this.isLoaded) { return state; }
    return { ...state, ...locationState(this.editor.listSelections(), this.editor.cm.state.selection.mainIndex, this.contentEl.scrollTop) };
  }
  override setEphemeralState(value: unknown): void {
    const state = copyViewData(value);
    const location = this.file ? readLocation(state, this.editor.lineCount(), line => this.editor.getLine(line).length) : null;
    for (const key of ["cursor", "selections", "main", "scroll"]) { delete state[key]; }
    super.setEphemeralState(state);
    if (!location) { return; }
    if (location.selections.length) { this.editor.setSelections(location.selections, location.main, false); this.editor.revealFoldedSelections(); }
    this.restoreScroll(location.scroll);
  }
  private restoreScroll(top: number): void {
    this.scrollCleanup?.();
    // A hidden or not-yet-measured pane, or a late editor re-measure, can move the scroller after it was set,
    // so keep applying for a short settling window unless the user scrolls first.
    const el = this.contentEl, file = this.file, root = this.app.vault.rootPath, mode = this.mode, document = el.ownerDocument;
    const window = document.defaultView!;
    const until = performance.now() + 800;
    const types = ["wheel", "pointerdown", "touchstart", "keydown"];
    let active = true, frame: number | null = null;
    const stop = (): void => {
      if (!active) { return; }
      active = false;
      for (const type of types) { el.removeEventListener(type, stop, true); }
      if (frame !== null) { window.cancelAnimationFrame(frame); frame = null; }
      if (this.scrollCleanup === stop) { this.scrollCleanup = null; }
    };
    this.scrollCleanup = stop;
    for (const type of types) { el.addEventListener(type, stop, true); }
    const apply = (): void => {
      frame = null;
      if (!active) { return; }
      if (!this.isLoaded || this.file !== file || this.app.vault.rootPath !== root || this.mode !== mode || el.ownerDocument !== document) { stop(); return; }
      if (Math.abs(el.scrollTop - top) > 1) { el.scrollTop = top; }
      if (top > 0 && performance.now() < until) { frame = window.requestAnimationFrame(apply); } else { stop(); }
    };
    apply();
  }
  /** Keeps the live editor state, including undo history, for a note this view is about to leave. */
  stashEditorState(): void {
    const path = this.file?.path;
    if (!path || !this.isLoaded) { return; }
    this.editorStates.delete(path);
    this.editorStates.set(path, this.editor.cm.state);
    while (this.editorStates.size > 10) { this.editorStates.delete(this.editorStates.keys().next().value as string); }
  }
  restoreEditorState(path: string, text: string, editable: boolean): boolean {
    const state = this.editorStates.get(path);
    this.editorStates.delete(path);
    if (!state || state.sliceDoc() !== text) { return false; }
    this.editor.restoreState(state, editable);
    return true;
  }
  override async setState(value: unknown, result: ViewStateResult): Promise<void> {
    const state = copyViewData(value);
    if (state.mode != null && state.mode !== "source" && state.mode !== "preview") {
      throw new Error("A Markdown view mode must be source or preview.");
    }
    if (state.source != null && typeof state.source !== "boolean") {
      throw new Error("A Markdown view's source flag must be Boolean.");
    }
    const vault = this.app.vault, vaultRoot = vault.rootPath;
    const file = typeof state.file === "string" ? vault.getAbstractFileByPath(state.file) : null;
    if (!(file instanceof TFile) || file.extension.toLowerCase() !== "md") {
      throw new Error(`Unknown Markdown file: ${String(state.file)}`);
    }
    const fresh = !this.file;
    const defaults = fresh && (state.mode == null || state.source == null)
      ? readEditorDefaultPreferences((await this.app.configuration.read("app")).data) : null;
    if (this.app.vault !== vault || vault.rootPath !== vaultRoot || vault.getAbstractFileByPath(file.path) !== file) {
      throw new Error("The note or selected vault changed while reading its editing defaults.");
    }
    const mode = state.mode ?? (fresh ? this.app.vault.readOnly ? "preview" : defaults!.defaultViewMode : this.mode);
    let source = this.sourceEditing;
    if (typeof state.source === "boolean") {
      source = state.source;
    } else if (fresh) {
      source = !defaults!.livePreview;
    }
    this.cancelSave();
    result.history = await this.leaf.workspace.loadMarkdownView(this, file);
    await super.setState(state, result);
    this.sourceEditing = source;
    this.setMode(mode, false);
  }
  getMode(): MarkdownMode { return this.mode; }
  override onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    if (!this.file) { return; }
    menu.addItem(item => item.setTitle("Reading view").setIcon("book-open").setChecked(this.getMode() === "preview").setSection("pane")
      .onClick(this.paneMenuAction(() => this.toggleMode())));
    if (this.getMode() === "source") {
      menu.addItem(item => item.setTitle("Source mode").setIcon("code-2").setChecked(this.isSourceMode).setSection("pane")
        .onClick(this.paneMenuAction(() => this.setEditingMode(this.isSourceMode ? "live-preview" : "source"))));
    }
    const addCommand = (id: string, title: string, glyph: string, available: () => boolean): void => {
      const command = this.app.commands.commands[id]; if (!command) { return; }
      menu.addItem(item => item.setTitle(title).setIcon(glyph).setSection("action").setDisabled(!available())
        .onClick(this.paneMenuAction(() => {
          if (this.app.commands.commands[id] !== command) { throw new Error("This command changed. Open the pane menu again."); }
          return this.app.commands.execute(id);
        })));
    };
    addCommand("properties:add-property", "Add property", "circle-plus", () => this.app.properties.canAddProperty(this.file, this.leaf, this));
    addCommand("workspace:export-pdf", "Export to PDF...", "file-down", () => canExportNote(this.app, this));
    menu.addItem(item => item.setTitle("Find...").setIcon("file-search").setSection("find")
      .onClick(this.paneMenuAction(() => this.getMode() === "preview" ? this.reading.showSearch() : this.editor.showSearch())));
    menu.addItem(item => item.setTitle("Replace...").setIcon("file-search").setSection("find").setDisabled(this.getMode() !== "source" || this.app.vault.readOnly)
      .onClick(this.paneMenuAction(() => {
        if (this.getMode() !== "source" || this.app.vault.readOnly) { throw new Error("Open a writable editing view before replacing text."); }
        return this.editor.showSearch(true);
      })));
  }
  get currentMode(): Editor | ReadingView { return this.mode === "source" ? this.editor : this.reading; }
  get isSourceMode(): boolean { return this.sourceEditing; }
  /** Apply an explicit global editing-mode preference without moving the caret or opening Reading. */
  applyDefaultEditingMode(livePreview: boolean): void {
    if (typeof livePreview !== "boolean") { throw new Error("The default editing mode must be Boolean."); }
    if (this.sourceEditing === !livePreview) { return; }
    this.sourceEditing = !livePreview;
    if (this.mode === "source") { this.setMode("source", false); }
    else { this.leaf.workspace.layoutChanged(); }
  }
  getEditingMode(): MarkdownEditingMode { return this.mode === "preview" ? "preview" : this.sourceEditing ? "source" : "live-preview"; }
  setEditingMode(mode: MarkdownEditingMode, focus = true): void {
    if (!["source", "preview", "live-preview"].includes(mode)) { throw new Error("Choose Source mode, Live Preview or Reading view."); }
    if (!this.file) { throw new Error("Open a note before changing its editing mode."); }
    if (mode !== "preview") { this.sourceEditing = mode === "source"; }
    this.setMode(mode === "preview" ? "preview" : "source", focus);
  }
  setMode(mode: MarkdownMode, focus = true): void {
    if (mode !== "source" && mode !== "preview") {
      throw new Error("A Markdown view mode must be source or preview.");
    }
    if (!this.file) {
      throw new Error("Open a note before changing its view mode.");
    }
    this.dismissMenus();
    if (mode !== this.mode) { this.scrollCleanup?.(); this.editor.closeSearch(); this.reading.closeSearch(false); }
    if (mode === "preview") {
      this.reading.render(this.editor.getValue(), this.file.path);
    }
    this.mode = mode;
    if (mode === "preview") { this.editor.releaseReadingSelection(); }
    this.editor.setEditable(mode === "source" && !this.app.changingVault);
    this.editor.bindFoldState(false);
    this.leaf.updateHeader();
    this.leaf.workspace.layoutChanged();
    this.leaf.workspace.notifyEditor();
    this.app.pluginsChanged().catch(reportError);
    if (focus) {
      this.focus();
    }
  }
  toggleMode(): void { this.setMode(this.mode === "source" ? "preview" : "source"); }
  override focus(): void { this.mode === "preview" ? this.reading.focus() : this.editor.focus(); }
  override onResize(): void { this.editor.cm.requestMeasure(); }
  override onWindowMoved(doc: Document): void {
    this.scrollCleanup?.(); this.reading.closeSearch(false);
    const moved = this.editor.cm.root !== doc;
    this.editor.moveToDocument(doc);
    if (moved) {
      this.metadataEditor.closeMenus();
      this.configureLivePreview();
      this.reading.clear();
      this.refreshReading();
    }
  }
  revealLine(line: number, focus = true): void {
    this.scrollCleanup?.();
    if (this.mode === "preview") { this.editor.releaseReadingSelection(); }
    this.editor.setCursor({ line, ch: 0 });
    if (this.mode === "preview") {
      this.reading.revealLine(line, focus);
    } else {
      this.editor.scrollIntoView({ from: { line, ch: 0 }, to: { line, ch: 0 } }, true);
      if (focus) { this.editor.focus(); }
    }
  }
  revealHeading(subpath: string): void { this.reading.revealHeading(subpath); }
  refreshReading(): void {
    const file = this.file;
    if (file && this.mode === "preview") {
      this.reading.render(this.editor.getValue(), file.path);
    } else {
      this.reading.clear();
    }
  }
  updateChrome(): void {
    const preview = this.mode === "preview";
    this.inlineTitle.textContent = this.getDisplayText();
    this.refreshInterface();
    this.sourceEl.hidden = !this.file || preview;
    this.previewEl.hidden = !this.file || !preview;
    this.sourceEl.classList.toggle("is-live-preview", !this.sourceEditing && !preview);
    this.updateMetadata();
    this.leaf.containerEl.dataset.editorMode = this.getEditingMode();
    this.configureLivePreview();
    this.refreshReading();
  }
  /** Interface changes hide the existing title without recreating Reading or editor owners. */
  refreshInterface(): void { this.inlineTitle.hidden = !this.file || this.app.configuration.get("app", "showInlineTitle") === false; }
  private updateMetadata(): void {
    this.metadataEditor.render();
    this.updateMetadataVisibility();
  }
  private updateMetadataVisibility(): void {
    const visible = editorOption("propertiesInDocument", this.app.configuration.get("app", "propertiesInDocument")).value === "visible";
    this.metadataEditor.contentEl.hidden = !this.file || !visible || this.getEditingMode() === "source" || !this.app.core.isEnabled("properties") || !this.metadataEditor.shouldShowInDocument;
  }
  /** Refresh presentation on the same note/editor owners after an accepted configuration change. */
  refreshEditorPresentation(): void {
    const file = this.file, workspace = this.leaf.workspace;
    if (!file || this.app.changingVault || this.app.workspace !== workspace || this.leaf.view !== this
      || this.app.vault.getFileByPath(file.path) !== file || !this.containerEl.isConnected) { return; }
    this.updateMetadataVisibility();
    this.configureLivePreview();
    if (!refreshLivePreviewPreferences(this.editor.cm)) { workspace.deferVaultLivePreview(this); }
    this.refreshReading();
  }
  resetLivePreview(): void {
    this.previewKey = "";
    this.editor.setLivePreview([]);
  }
  /** Vault inventory changes refresh presentation after their own file mutation releases its editor lease. */
  refreshVaultLivePreview(): void {
    const workspace = this.leaf.workspace, vault = this.app.vault, file = this.file;
    if (!this.isLoaded || this.sourceEditing || this.mode !== "source" || !file || !vault.rootPath || this.app.changingVault
      || this.app.workspace !== workspace || workspace.getLeafById(this.leaf.id) !== this.leaf || this.leaf.view !== this
      || vault.getFileByPath(file.path) !== file || !this.containerEl.isConnected) { return; }
    if (workspace.deferVaultLivePreview(this)) { return; }
    if (refreshLivePreviewMetadata(this.editor.cm)) { return; }
    this.previewKey = "";
    this.configureLivePreview();
  }
  private configureLivePreview(): void {
    const path = this.file?.path, root = this.app.vault.rootPath;
    const enabled = Boolean(path && root && !this.sourceEditing && this.mode === "source");
    const key = enabled ? JSON.stringify([root, path]) : "off";
    if (this.previewKey === key) { return; }
    this.previewKey = key;
    this.editor.setLivePreview(enabled && path && root ? livePreview({
      leaf: this.leaf, path, root,
      isFocused: () => this.editor.cm.hasFocus,
      isCurrent: () => this.isLoaded && this.leaf.view === this && this.file?.path === path && this.app.vault.rootPath === root
        && this.mode === "source" && !this.sourceEditing && !this.app.changingVault && !this.leaf.workspace.isChangingFiles,
    }) : []);
  }
  override async onUnloadFile(_file: TFile): Promise<void> { this.cancelSave(); await this.session?.save(); }
  override async save(clear = false): Promise<void> { this.cancelSave(); await this.session?.save(); if (clear) { this.clear(); } }
  override async reload(discard = true): Promise<void> {
    if (!this.session) {
      throw new Error("Open a Markdown file before reloading its view.");
    }
    await this.session.reload(discard);
  }
  clear(): void { this.editor.setDocument("", false); }
  override async onLoadFile(file: TFile): Promise<void> {
    await this.leaf.workspace.loadMarkdownView(this, file);
    this.updateChrome();
    this.contentEl.scrollTop = 0;
  }
  override onunload(): void {
    this.scrollCleanup?.();
    this.metadataEditor.clear();
    this.editorStates.clear();
    this.leaf.workspace.releaseMarkdownView(this);
    this.reading.clear();
    this.editor.destroy();
  }
  setViewData(content: string): void {
    if (!this.file) {
      throw new Error("Open a Markdown file before setting its content.");
    }
    this.editor.setValue(content);
  }
}

export class WorkspaceLeaf extends Events {
  readonly app: App;
  readonly workspace: Workspace;
  parent: WorkspaceTabs;
  readonly containerEl = document.createElement("div");
  readonly tabHeaderEl = document.createElement("div");
  readonly tabHeaderInnerIconEl = document.createElement("span");
  view: View;
  pinned = false;
  private readonly titleEl = document.createElement("span");
  private readonly dirtyEl = document.createElement("span");
  private readonly pinEl = icon("pin");
  private readonly breadcrumb = document.createElement("div");
  private readonly navigation = document.createElement("div");
  private readonly optionsButton: HTMLButtonElement;
  private readonly readingButton: HTMLButtonElement;
  private readonly backButton: HTMLButtonElement;
  private readonly forwardButton: HTMLButtonElement;
  private tabIconView: View | null = null;
  private tabIconName: string | null = null;
  readonly history: NavigationEntry[] = [];
  historyIndex = -1;
  private pending: Promise<unknown> = Promise.resolve();

  constructor(appOrWorkspace: App | Workspace, parent?: WorkspaceTabs, readonly id: string = crypto.randomUUID()) {
    super();
    const workspace = appOrWorkspace instanceof Workspace ? appOrWorkspace : appOrWorkspace.workspace;
    this.app = workspace.app;
    this.workspace = workspace;
    this.parent = parent ?? new WorkspaceTabs(workspace, new WorkspaceSplit(workspace, null));
    if (this.parent.workspace !== workspace) { throw new Error("A workspace leaf and its parent must belong to the same workspace."); }
    this.containerEl.className = "workspace-leaf";
    this.containerEl.dataset.leafId = id;
    this.containerEl.addEventListener("pointerdown", () => workspace.setActiveLeaf(this, { focus: false }));
    // Mouse back/forward buttons navigate only the pane they are pressed in.
    this.containerEl.addEventListener("mouseup", event => {
      if (event.button !== 3 && event.button !== 4) { return; }
      event.preventDefault();
      workspace.navigate(this, event.button === 3 ? -1 : 1).catch(reportError);
    });
    this.containerEl.addEventListener("auxclick", event => { if (event.button === 3 || event.button === 4) { event.preventDefault(); } });
    this.tabHeaderEl.className = "workspace-tab-header";
    this.tabHeaderEl.id = "workspace-tab-" + id;
    this.tabHeaderEl.dataset.tabId = id;
    this.tabHeaderEl.setAttribute("role", "tab");
    this.tabHeaderEl.addEventListener("click", () => workspace.activateLeaf(this).catch(reportError));
    this.tabHeaderEl.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        workspace.activateLeaf(this).catch(reportError);
      }
    });
    this.tabHeaderEl.addEventListener("auxclick", event => {
      if (event.button === 1) {
        event.preventDefault();
        workspace.closeLeaf(this).catch(reportError);
      }
    });
    this.titleEl.className = "workspace-tab-header-inner-title";
    this.dirtyEl.className = "workspace-tab-dirty";
    this.dirtyEl.textContent = "*";
    const close = iconButton("close", "Close tab (Ctrl+W)", () => workspace.closeLeaf(this).catch(reportError));
    close.classList.add("workspace-tab-header-inner-close-button");
    close.addEventListener("click", event => event.stopPropagation());
    this.pinEl.classList.add("workspace-tab-pin");
    this.tabHeaderInnerIconEl.className = "workspace-tab-header-inner-icon";
    this.tabHeaderInnerIconEl.append(icon("file"));
    this.tabHeaderEl.append(this.tabHeaderInnerIconEl, this.pinEl, this.titleEl, this.dirtyEl, close);
    workspace.tabDrag.installLeaf(this);

    this.navigation.className = "view-header-nav-buttons";
    this.backButton = iconButton("arrow-left", "Back", () => workspace.navigate(this, -1).catch(reportError));
    this.forwardButton = iconButton("arrow-right", "Forward", () => workspace.navigate(this, 1).catch(reportError));
    installHistoryMenu(this.backButton, this, -1);
    installHistoryMenu(this.forwardButton, this, 1);
    for (const [button, label, id] of [[this.backButton, "Back", "workspace:go-back"], [this.forwardButton, "Forward", "workspace:go-forward"]] as const) {
      // Tooltips read the manager's active binding at hover/focus time so overrides and cleared defaults are reflected.
      const refresh = (): void => {
        const shortcut = workspace.app.hotkeyManager?.printHotkeyForCommand(id) ?? "";
        const text = shortcut ? `${label} (${shortcut})` : label;
        button.title = text;
        button.setAttribute("aria-label", text);
      };
      refresh();
      for (const type of ["pointerenter", "focus"]) { button.addEventListener(type, refresh); }
    }
    this.navigation.append(this.backButton, this.forwardButton);
    this.breadcrumb.className = "view-header-title";
    this.optionsButton = iconButton("more", "More options", event => { try { this.showPaneMenu(event); } catch (error) { reportError(error); } });
    this.optionsButton.dataset.workspaceAction = "pane-options";
    this.optionsButton.setAttribute("aria-haspopup", "menu");
    this.optionsButton.setAttribute("aria-expanded", "false");
    this.readingButton = iconButton("book-open", "Reading view (Ctrl+E)", () => {
      workspace.setActiveLeaf(this, { focus: false });
      workspace.app.commands.executeCommandById("markdown:toggle-preview");
    });
    this.readingButton.dataset.workspaceAction = "toggle-reading-view";
    this.view = new EmptyView(this);
    this.mountView();
    this.updateHeader();
  }

  get session(): DocumentSession | null { return this.view instanceof MarkdownView ? this.view.session : null; }
  get tabHeaderInnerTitleEl(): HTMLElement { return this.titleEl; }
  get isDeferred(): boolean { return this.view instanceof UnavailableView; }
  getRoot(): WorkspaceSplit {
    return this.parent.getRoot();
  }

  /** Selected or actually exposed stacked panes can remain visible in an inactive group. */
  isVisible(): boolean {
    return (this.parent.isStacked || this.parent.children[this.parent.currentTab] === this) && !this.containerEl.classList.contains("is-stack-hidden") && this.view.isLoaded
      && this.containerEl.isConnected && this.containerEl.checkVisibility();
  }

  private running = 0;

  get isBusy(): boolean { return this.running > 0; }

  run<T>(operation: () => Promise<T>): Promise<T> {
    const guarded = async (): Promise<T> => {
      this.running++;
      try { return await operation(); } finally { this.running--; }
    };
    const result = this.pending.then(guarded, guarded);
    this.pending = result.then(() => {}, () => {});
    return this.workspace.track(result);
  }

  mountView(): void {
    this.view.headerEl.prepend(this.navigation, this.breadcrumb, this.readingButton);
    this.view.headerEl.append(this.optionsButton);
    const current = this.containerEl.querySelector(":scope > .workspace-leaf-content");
    if (current) {
      current.replaceWith(this.view.containerEl);
    } else {
      this.containerEl.prepend(this.view.containerEl);
    }
  }

  async openFile(file: TFile, state?: { active?: boolean; eState?: unknown }): Promise<void> {
    if (file.vault === this.workspace.app.vault && !this.workspace.viewTypeForExtension(file.extension) && canUseNativeFiles(this.workspace.app)
      && !(this.view instanceof FileView && this.view.canAcceptExtension(file.extension))) {
      const captured = captureNativeFileAction(this.workspace.app, file, "open", this.view.containerEl.ownerDocument, this);
      if (!captured) { throw new Error("The requested native file is no longer available."); }
      await captured.run();
      return;
    }
    await this.workspace.openInLeaf(this, file, state?.active ?? this.workspace.activeLeaf === this);
    if (state?.eState !== undefined) { this.view.setEphemeralState(state.eState); }
  }

  getViewState(): LeafLayout["state"] {
    const type = this.view instanceof UnavailableView ? this.view.saved.type : this.view.getViewType();
    return { type, state: copyViewData(this.view.getState()), pinned: this.pinned };
  }

  async setViewState(state: ViewState, eState?: unknown): Promise<void> {
    await this.workspace.setLeafState(this, state.active === undefined ? { ...state, active: false } : state);
    if (eState !== undefined) { this.view.setEphemeralState(eState); }
  }
  getEphemeralState(): Record<string, unknown> { return this.view.getEphemeralState(); }
  setEphemeralState(state: unknown): void { this.view.setEphemeralState(state); }

  get canGoBack(): boolean { return this.workspace.canNavigate(this, -1); }
  get canGoForward(): boolean { return this.workspace.canNavigate(this, 1); }
  goBack(): Promise<void> { return this.workspace.navigate(this, -1); }
  goForward(): Promise<void> { return this.workspace.navigate(this, 1); }

  async loadIfDeferred(): Promise<void> {
    if (this.isDeferred) {
      await this.workspace.setLeafState(this, this.getViewState());
    }
  }
  getDisplayText(): string { return this.view.getDisplayText(); }
  getIcon(): string { return this.view.getIcon(); }
  showPaneMenu(event?: MouseEvent): void {
    if (!this.workspace.canUseLeaf(this)) { return; }
    event?.preventDefault();
    const view = this.view, vault = this.workspace.app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), tree = this.getRoot();
    const file = view instanceof FileView ? view.file : null, path = file?.path;
    this.workspace.setActiveLeaf(this, { focus: false });
    const menu = new Menu(), refs: ReturnType<Workspace["on"]>[] = [];
    const cleanup = (): void => { this.optionsButton.setAttribute("aria-expanded", "false"); refs.splice(0).forEach(ref => this.workspace.offref(ref)); };
    const current = (): boolean => this.view === view && this.getRoot() === tree && vault === this.workspace.app.vault && root === vault.rootPath && vaultRoot === vault.getRoot()
      && this.workspace.canUseLeaf(this) && (!(view instanceof FileView) || view.file === file && (!file || file.path === path && vault.getFileByPath(path!) === file));
    try {
      if (!current()) { return; }
      menu.dom.dataset.paneMenu = this.id;
      menu.addSections(["pane", "open", "action", "find", "info", "view", "system", "", "danger"]);
      view.onPaneMenu(menu, "more-options");
      this.workspace.trigger("leaf-menu", menu, this);
      if (!current()) { menu.hide(); return; }
      refs.push(...["layout-change", "layout-ready"].map(name => this.workspace.on(name, () => { if (!current()) { menu.hide(); } })));
      menu.onHide(cleanup);
      this.optionsButton.setAttribute("aria-expanded", "true");
      const bounds = this.optionsButton.getBoundingClientRect();
      menu.showAtPosition({ x: bounds.right, y: bounds.bottom, left: true }, this.optionsButton.ownerDocument);
    } catch (error) { menu.hide(); cleanup(); throw error; }
  }
  onResize(): void {
    try {
      this.view.onResize();
    } catch (error) {
      reportError(error);
    }
  }
  private homeDocument: Document | null = null;
  private homeView: View | null = null;
  /** Tell the view when its container moved between the main window and a popout. */
  syncDocument(): void {
    if (!this.view.containerEl.isConnected) { return; }
    const doc = this.view.containerEl.ownerDocument;
    if (doc === this.homeDocument && this.view === this.homeView) { return; }
    const firstOrSameDocument = this.homeDocument === null || doc === this.homeDocument;
    this.homeDocument = doc;
    this.homeView = this.view;
    if (firstOrSameDocument && doc === document) { return; }
    try { this.view.onWindowMoved(doc); } catch (error) { reportError(error); }
  }
  togglePinned(): void { this.setPinned(!this.pinned); }
  setPinned(pinned: boolean): void {
    if (typeof pinned !== "boolean") { throw new Error("A tab's pinned state must be Boolean."); }
    if (this.pinned !== pinned) { retireLeafMenuIntent(this); }
    this.pinned = pinned;
    this.trigger("pinned-change", pinned);
    this.updateHeader();
    this.workspace.layoutChanged();
    const group = this.getGroup();
    if (group) {
      for (const leaf of this.workspace.getGroupLeaves(group)) { if (leaf.pinned !== pinned) { leaf.setPinned(pinned); } }
    }
  }
  detach(): void { this.workspace.closeLeaf(this).catch(reportError); }
  getGroup(): string | null { return this.workspace.getGroup(this); }
  setGroup(group: string | null): void { this.workspace.setGroup(this, group); }
  setGroupMember(target: WorkspaceLeaf | null): void { this.workspace.setGroupMember(this, target); }
  get isPoppedOut(): boolean { return this.getRoot() instanceof WorkspaceWindow; }
  serialize(): LeafLayout { return { id: this.id, type: "leaf", state: this.getViewState() }; }

  updateHeader(): void {
    const path = this.view instanceof FileView ? this.view.file?.path : null;
    const type = this.view.getViewType(), glyph = this.view.getIcon() || "file";
    this.tabHeaderEl.dataset.type = type;
    if (this.tabIconView !== this.view || this.tabIconName !== glyph) {
      this.tabHeaderInnerIconEl.replaceChildren(icon(glyph));
      this.tabIconView = this.view;
      this.tabIconName = glyph;
    }
    this.titleEl.textContent = this.getDisplayText();
    this.pinEl.classList.toggle("is-pinned", this.pinned);
    this.tabHeaderEl.title = path ?? "New tab";
    this.tabHeaderEl.dataset.tabPath = path ?? "";
    this.dirtyEl.hidden = !(this.session?.dirty || this.view instanceof TextFileView && !this.view.isReadOnly && this.view.hasUnsavedChanges);
    this.tabHeaderEl.setAttribute("aria-label", `${this.getDisplayText()}${this.pinned ? " (pinned)" : ""}${this.dirtyEl.hidden ? "" : " (unsaved changes)"}`);
    this.breadcrumb.textContent = path?.replace(/\.md$/i, "").replaceAll("/", " / ") ?? this.getDisplayText();
    this.backButton.disabled = this.historyIndex <= 0;
    this.forwardButton.disabled = this.historyIndex >= this.history.length - 1;
    const markdown = this.view instanceof MarkdownView ? this.view : null;
    const preview = markdown?.getMode() === "preview";
    this.containerEl.dataset.viewType = type;
    this.view.containerEl.dataset.type = type;
    if (markdown) {
      this.containerEl.dataset.mode = markdown.getMode();
      markdown.updateChrome();
    } else {
      delete this.containerEl.dataset.mode;
    }
    this.readingButton.hidden = !markdown;
    this.readingButton.disabled = !markdown?.file || this.workspace.app.changingVault;
    const label = preview ? "Editing view (Ctrl+E)" : "Reading view (Ctrl+E)";
    this.readingButton.title = label;
    this.readingButton.setAttribute("aria-label", label);
    this.readingButton.setAttribute("aria-pressed", String(preview));
    this.readingButton.replaceChildren(icon(preview ? "edit" : "book-open"));
  }
}

export class WorkspaceTabs {
  dimension?: number;
  readonly containerEl = document.createElement("div");
  readonly headerEl = document.createElement("div");
  private readonly tabHeadersEl = document.createElement("div");
  readonly children: WorkspaceLeaf[] = [];
  currentTab = 0;
  isStacked = false;
  private readonly contentEl = document.createElement("div");
  private readonly newTabButton: HTMLButtonElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly stackedPresentation: StackedTabsPresentation;
  private revealedTab?: WorkspaceLeaf;

  constructor(readonly workspace: Workspace, public parent: WorkspaceSplit, readonly id: string = crypto.randomUUID()) {
    this.containerEl.className = "workspace-tabs";
    this.containerEl.dataset.tabGroupId = id;
    this.headerEl.className = "workspace-tab-header-container";
    this.headerEl.setAttribute("role", "tablist");
    this.headerEl.setAttribute("aria-label", "Open notes");
    this.tabHeadersEl.className = "workspace-tab-header-container-inner";
    this.contentEl.className = "workspace-tab-container";
    this.newTabButton = iconButton("plus", "New tab (Ctrl+T)", () => {
      const leaf = workspace.createTab(this);
      workspace.setActiveLeaf(leaf);
    });
    this.newTabButton.dataset.workspaceAction = "new-tab";
    this.menuButton = tabGroupMenuButton(this);
    this.stackedPresentation = new StackedTabsPresentation(this, this.contentEl);
    this.containerEl.append(this.headerEl, this.contentEl);
    workspace.tabDrag.installGroup(this);
  }

  getRoot(): WorkspaceSplit { return this.parent.getRoot(); }
  get tabContainerEl(): HTMLElement { return this.contentEl; }
  get tabHeaderContainerEl(): HTMLElement { return this.tabHeadersEl; }
  setStacked(stacked: boolean): void { this.workspace.setStackedTabs(this, stacked); }
  updateStackedTabs(): void { this.stackedPresentation.update(); }

  render(): void {
    this.containerEl.dataset.workspaceRegion = this.getRoot() instanceof WorkspaceSidedock ? "sidebar" : "main";
    this.containerEl.classList.toggle("mod-stacked", this.isStacked);
    syncWorkspaceChildren(this.tabHeadersEl, this.isStacked ? [] : this.children.map(leaf => leaf.tabHeaderEl));
    syncWorkspaceChildren(this.headerEl, [this.tabHeadersEl, this.newTabButton, this.menuButton]);
    syncWorkspaceChildren(this.contentEl, this.children.flatMap(leaf => this.isStacked ? [leaf.tabHeaderEl, leaf.containerEl] : [leaf.containerEl]));
    if (this.isStacked) { this.headerEl.setAttribute("aria-owns", this.children.map(leaf => leaf.tabHeaderEl.id ||= "workspace-tab-" + leaf.id).join(" ")); }
    else { this.headerEl.removeAttribute("aria-owns"); }
    this.select();
  }

  select(): void {
    for (const [index, leaf] of this.children.entries()) {
      const selected = index === this.currentTab;
      leaf.tabHeaderEl.draggable = true;
      leaf.tabHeaderEl.setAttribute("aria-keyshortcuts", "Control+Shift+PageUp Control+Shift+PageDown");
      leaf.containerEl.hidden = !this.isStacked && !selected;
      leaf.tabHeaderEl.classList.toggle("is-active", selected);
      leaf.tabHeaderEl.setAttribute("aria-selected", String(selected));
      leaf.tabHeaderEl.tabIndex = selected ? 0 : -1;
    }
    this.containerEl.classList.toggle("mod-active", this.children.includes(this.workspace.activeLeaf));
    this.stackedPresentation?.sync();
    const current = this.children[this.currentTab];
    if (this.isStacked) { this.revealedTab = undefined; }
    else if (current && this.revealedTab !== current) {
      this.revealedTab = current;
      queueMicrotask(() => { if (!this.isStacked && this.children[this.currentTab] === current && this.tabHeadersEl?.isConnected) { current.tabHeaderEl.scrollIntoView({ block: "nearest", inline: "nearest" }); } });
    }
    this.children.forEach(leaf => leaf.onResize());
  }

  serialize(): TabsLayout {
    return { id: this.id, type: "tabs", ...(this.dimension !== undefined ? { dimension: this.dimension } : {}), ...(this.isStacked ? { stacked: true } : {}), children: this.children.map(leaf => leaf.serialize()), currentTab: this.currentTab };
  }
}

export class WorkspaceSplit {
  dimension?: number;
  readonly containerEl = document.createElement("div");
  readonly children: (WorkspaceSplit | WorkspaceTabs)[] = [];
  parent: WorkspaceSplit | null;
  direction: SplitDirection;

  constructor(readonly workspace: Workspace, parentOrDirection: WorkspaceSplit | SplitDirection | null, direction: SplitDirection = "vertical", public id: string = crypto.randomUUID()) {
    this.parent = typeof parentOrDirection === "string" ? null : parentOrDirection;
    this.direction = typeof parentOrDirection === "string" ? parentOrDirection : direction;
    this.containerEl.className = "workspace-split";
    this.containerEl.dataset.splitId = id;
    this.containerEl.dataset.direction = this.direction;
  }

  getRoot(): WorkspaceSplit {
    let root: WorkspaceSplit = this;
    while (root.parent) { root = root.parent; }
    return root;
  }

  insertChild(index: number, child: WorkspaceSplit | WorkspaceTabs | WorkspaceLeaf): void {
    if (!Number.isInteger(index) || index < 0 || index > this.children.length || child.workspace !== this.workspace) {
      throw new Error("Insert a child from the same workspace at an existing split position.");
    }
    for (let parent: WorkspaceSplit | null = this; parent; parent = parent.parent) {
      if (parent === child) { throw new Error("A workspace split cannot contain itself or its ancestor."); }
    }
    const previous = child.parent;
    const connected = this.containerEl.isConnected || previous?.containerEl.isConnected;
    let entry: WorkspaceSplit | WorkspaceTabs;
    if (child instanceof WorkspaceLeaf) {
      const oldIndex = child.parent.children.indexOf(child);
      if (oldIndex >= 0) { child.parent.children.splice(oldIndex, 1); }
      child.parent.currentTab = Math.max(0, Math.min(child.parent.currentTab, child.parent.children.length - 1));
      entry = new WorkspaceTabs(this.workspace, this);
      entry.children.push(child);
      child.parent = entry;
    } else {
      if (previous instanceof WorkspaceSplit) {
        const oldIndex = previous.children.indexOf(child);
        if (oldIndex >= 0) {
          previous.children.splice(oldIndex, 1);
          if (previous === this && oldIndex < index) { index--; }
        }
      }
      entry = child;
      entry.parent = this;
    }
    this.children.splice(index, 0, entry);
    previous?.render();
    this.render();
    if (connected) { this.workspace.layoutChanged(); }
  }

  render(): void {
    this.containerEl.dataset.direction = this.direction;
    // A newly inserted split may adopt an existing live group. Reparent its
    // descendants before removing the old wrappers that still contain them.
    const children = this.workspace.paneResize?.elements(this) ?? this.children.map(child => child.containerEl);
    syncWorkspaceChildren(this.containerEl, children, false);
    for (const child of this.children) {
      child.render();
    }
    syncWorkspaceChildren(this.containerEl, children);
  }

  serialize(): SplitLayout {
    return { id: this.id, type: "split", ...(this.dimension !== undefined ? { dimension: this.dimension } : {}), direction: this.direction, children: this.children.map(child => child.serialize()) };
  }
}

export class WorkspaceSidedock extends WorkspaceSplit {
  collapsed: boolean;
  width = 300;
  private removePanel: (() => void) | null = null;

  constructor(workspace: Workspace, readonly side: "left" | "right") {
    super(workspace, null, "horizontal");
    this.containerEl.classList.add("workspace-sidedock-root");
    this.collapsed = side === "right";
    this.apply();
  }
  toggle(): void { this.collapsed ? this.expand() : this.collapse(); }
  expand(): void { this.collapsed = false; this.apply(); this.workspace.layoutChanged(); }
  collapse(): void { this.collapsed = true; this.apply(); this.workspace.layoutChanged(); }
  setWidth(width: number, persist = true): void {
    this.width = Math.max(160, Math.min(600, width));
    this.apply();
    if (persist) {
      this.workspace.layoutChanged();
    }
  }
  restore(state: SidebarLayout | null | undefined): void {
    this.width = state?.width ?? 300;
    this.collapsed = state?.collapsed ?? this.side === "right";
    this.apply();
  }
  syncPanel(): void {
    this.render();
    if (this.children.length && !this.removePanel) {
      this.removePanel = this.workspace.app.sidebars.register(`workspace-${this.side}`, "Workspace views", this.side, this.containerEl, icon("file"));
    } else if (!this.children.length && this.removePanel) {
      this.removePanel();
      this.removePanel = null;
    }
  }
  reset(): void {
    this.removePanel?.();
    this.removePanel = null;
    this.children.length = 0;
  }
  serializeSidebar(): SidebarLayout {
    return {
      width: this.width, collapsed: this.collapsed,
      ...(this.children.length ? { root: this.serialize() } : {}),
    };
  }
  private apply(): void {
    const shell = element("desktop-shell");
    shell.classList.toggle(`${this.side}-collapsed`, this.collapsed);
    shell.style.setProperty(`--${this.side}-sidebar-width`, `${this.width}px`);
  }
}

/** A native popout window's root. Its leaves are the same live leaves as the main workspace's; only the host window differs. */
export class WorkspaceWindow extends WorkspaceSplit {
  surface: PopoutSurface | null = null;
  bounds: WindowBounds | null = null;
  /** Unknown saved keys of this window entry, written back unchanged. */
  extras: Record<string, unknown> | undefined;
  /** Set while the owner is closing or returning the window, so its own close event is not treated as a user close. */
  releasing = false;
  /** The owner approved a native close that has not been confirmed or refused; a late native close event still commits it. */
  closeRequested = false;
  boundsTimer: number | null = null;

  constructor(workspace: Workspace, id?: string) {
    super(workspace, null, "vertical", id);
    this.containerEl.classList.add("workspace-popout-split");
  }

  attach(surface: PopoutSurface): void {
    this.surface = surface;
    surface.root.replaceChildren(this.containerEl);
  }
}

export interface WorkspaceFileMutation {
  ownsEditor(editor: Editor): boolean;
  ownsInertRoot(node: Element): boolean;
}

export class Workspace extends Events {
  handleXCallback(parameters: Readonly<Record<string, string>>, file: TFile): boolean { return this.app.uriCallbacks.handleXCallback(parameters, file); }
  readonly tabDrag: WorkspaceTabDrag;
  readonly paneResize: WorkspacePaneResize;
  readonly hoverLinkSources: Record<string, HoverLinkSource> = Object.assign(Object.create(null), {
    search: { display: "Search", defaultMod: true },
    preview: { display: "Reading view", defaultMod: false },
    editor: { display: "Editor", defaultMod: true },
    "tab-header": { display: "Tab headers", defaultMod: true },
  });
  rootSplit: WorkspaceSplit;
  activeLeaf: WorkspaceLeaf;
  readonly leftSplit: WorkspaceSidedock;
  readonly rightSplit: WorkspaceSidedock;
  readonly editorExtensions = new Map<string, Extension[]>();
  readonly sessions = new Map<string, DocumentSession>();
  private readonly viewOptions = new Map<string, Record<string, unknown>>();
  private readonly viewCreators = new Map<string, { owner: string; create: ViewCreator; closing: boolean }>();
  private readonly extensions = new Map<string, { owner: string; type: string }>();
  private readonly tasks = new Set<Promise<unknown>>();
  private closingLeaves?: Map<WorkspaceLeaf, number>;
  private readonly fileViewTypes = new Set(["markdown"]);
  private readonly recentLeaves: WorkspaceLeaf[] = [];
  private readonly recentFiles = new RecentFiles();
  private recentFilesRoot: string | null = null;
  private recentFilesState: Record<string, unknown> = {};
  private savedHistory: ParsedHistory = { extras: {}, leaves: new Map() };
  windows: WorkspaceWindow[] = [];
  private host: PopoutHost | null = null;
  private groupLinks = new Map<string, string>();
  private groupExtras: Record<string, unknown> = {};
  private windowExtras: Record<string, unknown> = {};
  private windowRejected: unknown[] = [];
  /** Saved windows this host could not open. Their tabs are shown in main but the saved arrangement is kept until retried or folded. */
  private pendingWindows: PendingWindow[] = [];
  popoutBridgeError: Error | null = null;
  // View states issued by an automatic linked follow; only those requests skip group intent.
  private followers = new WeakSet<object>();
  private openingViewGuards?: WeakMap<View, OpeningViewGuard>;
  private openingRequestViews?: WeakMap<WorkspaceLeaf, { request: symbol; views: Set<View> }>;
  private linkIntent = new Map<string, symbol>();
  private stateRequests?: WeakMap<WorkspaceLeaf, symbol>;
  private cancelLinkSelection?: () => void;
  lastLinkedNavigation: LinkedResult | null = null;
  lastPopoutIssue: { code: string; message: string } | null = null;
  private closingWindows = new Set<string>();
  popoutBridge: DesktopPopoutBridge | null = null;
  private unloading = false;
  private locationTimer: number | null = null;
  private lastFile: string | null = null;
  private lastNotifiedFile: TFile | null = null;
  private activeEditorOverride: MarkdownFileInfo | null = null;
  layoutReady = false;
  private restoring = false;
  private changingViews = 0;
  private layoutWrite: Promise<void> = Promise.resolve();
  private notification: number | null = null;
  private restorationFailed = false;
  private importedWorkspaceRoot: string | null = null;
  private changingLayout = false;
  private changingFiles = false;
  private activationRequest?: symbol;
  get isChangingLayout(): boolean { return this.changingLayout; }
  /** Startup must not turn a broken saved layout into a writable replacement. */
  get isReadyForStartup(): boolean { return this.layoutReady && !this.restoring && !this.restorationFailed && !this.changingLayout && !this.changingFiles; }
  /** A live pane that can accept menu actions; a pane awaiting its close hook cannot. */
  canUseLeaf(leaf: WorkspaceLeaf): boolean {
    if (!this.app.vault.rootPath || this.app.changingVault || !this.layoutReady || this.restoring || this.changingLayout || this.changingFiles || this.changingViews
      || this.closingLeaves?.has(leaf) || leaf.workspace !== this || this.getLeafById(leaf.id) !== leaf || !leaf.view.isLoaded || !leaf.view.containerEl.isConnected) { return false; }
    const root = leaf.getRoot();
    return !(root instanceof WorkspaceWindow && (!root.surface || root.surface.isClosed() || root.releasing || root.closeRequested));
  }
  /** Closing also accepts the exact unloaded EmptyView used for a freshly created blank tab. */
  canCloseLeaf(leaf: WorkspaceLeaf): boolean {
    if (this.canUseLeaf(leaf)) { return true; }
    if (!(leaf.view instanceof EmptyView) || leaf.view.isLoaded || !this.app.vault.rootPath || this.app.changingVault || !this.layoutReady
      || this.restoring || this.changingLayout || this.changingFiles || this.changingViews || this.closingLeaves?.has(leaf)
      || leaf.workspace !== this || this.getLeafById(leaf.id) !== leaf || !leaf.view.containerEl.isConnected) { return false; }
    const root = leaf.getRoot();
    return !(root instanceof WorkspaceWindow && (!root.surface || root.surface.isClosed() || root.releasing || root.closeRequested));
  }
  getTabCloseAction(leaf: WorkspaceLeaf, mode: TabCloseMode): TabCloseAction | null { return createTabCloseAction(this, leaf, mode); }
  /** Retain a command's actual source across saves and asynchronous view loading. */
  private leafOwner(leaf: WorkspaceLeaf): () => void {
    const app = this.app, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), view = leaf.view;
    const parent = leaf.parent, tree = leaf.getRoot(), file = view instanceof FileView ? view.file : null, path = file?.path;
    const requireCurrent = (): void => {
      if (app.workspace !== this || app.vault !== vault || vault.rootPath !== root || vault.getRoot() !== vaultRoot
        || !this.canUseLeaf(leaf) || leaf.view !== view || leaf.parent !== parent || leaf.getRoot() !== tree
        || view instanceof FileView && (view.file !== file || file && (file.path !== path || vault.getFileByPath(path!) !== file))) {
        throw new Error("The selected tab, file or workspace changed. Try its action again.");
      }
    };
    requireCurrent(); return requireCurrent;
  }
  applyDefaultEditingMode(livePreview: boolean): void {
    if (typeof livePreview !== "boolean") { throw new Error("The default editing mode must be Boolean."); }
    const vault = this.app.vault, root = vault.rootPath;
    if (this.app.changingVault || this.app.workspace !== this || !root) { return; }
    for (const leaf of [...this.leaves()]) {
      if (this.app.vault !== vault || vault.rootPath !== root || this.app.changingVault || this.app.workspace !== this) { return; }
      const view = leaf.view;
      if (view instanceof MarkdownView && view.isLoaded && this.getLeafById(leaf.id) === leaf && view.leaf === leaf
        && view.file && vault.getFileByPath(view.file.path) === view.file) { view.applyDefaultEditingMode(livePreview); }
    }
  }
  get isChangingFiles(): boolean { return this.changingFiles; }

  constructor(readonly app: App, readonly containerEl: HTMLElement) {
    super();
    this.tabDrag = new WorkspaceTabDrag(this);
    this.paneResize = new WorkspacePaneResize(this);
    this.rootSplit = new WorkspaceSplit(this, null);
    const tabs = new WorkspaceTabs(this, this.rootSplit);
    this.rootSplit.children.push(tabs);
    this.activeLeaf = new WorkspaceLeaf(this, tabs);
    tabs.children.push(this.activeLeaf);
    this.leftSplit = new WorkspaceSidedock(this, "left");
    this.rightSplit = new WorkspaceSidedock(this, "right");
    this.render();
    this.on("resize", () => { this.groups().forEach(group => group.updateStackedTabs()); this.leaves().forEach(leaf => leaf.onResize()); });
    this.app.vault.on("create", file => {
      if (file instanceof TFile && this.canRecordRecentFiles()) { this.addRecentFile(file); }
    });
    this.app.vault.on("rename", (file, oldPath) => {
      if (!this.canRecordRecentFiles()) { return; }
      if (!(file instanceof TAbstractFile) || typeof oldPath !== "string" || file.vault !== this.app.vault ||
        this.app.vault.getAbstractFileByPath(file.path) !== file) { throw new Error("A vault rename needs its live file and original path."); }
      if (this.recentFiles.rename(oldPath, file.path)) { this.recentFilesChanged(); }
    });
    window.addEventListener("resize", () => { this.trigger("resize"); this.updateCaptionSpacing(); });
    // Popouts die with their owner page so a stale window can never reach a replacement App.
    window.addEventListener("pagehide", () => { this.unloading = true; this.windows.forEach(win => win.surface?.close()); });
    try {
      this.popoutBridge = desktopPopoutBridge();
      this.popoutBridge?.onCloseRequest(id => this.requestWindowClose(id));
      this.popoutBridge?.onCloseFailed?.((id, reason) => { const win = this.windows.find(entry => entry.id === id); if (win) { this.releaseFailed(win, reason); } });
    } catch (error) {
      // A broken desktop bridge is surfaced and disables popouts; it must never downgrade to a browser window.
      this.popoutBridge = null;
      this.popoutBridgeError = error instanceof Error ? error : new Error(String(error));
      reportError(this.popoutBridgeError);
    }
  }

  get editorSuggest(): App["editorSuggestions"] { return this.app.editorSuggestions; }

  get activeEditor(): MarkdownFileInfo | null {
    if (this.activeEditorOverride) {
      if (this.activeEditorOverride.file && this.activeEditorOverride.editor.cm.dom.isConnected) { return this.activeEditorOverride; }
      this.activeEditorOverride = null;
    }
    const view = this.activeLeaf.view;
    return view instanceof MarkdownView && view.file && view.getMode() === "source" ? view : null;
  }
  set activeEditor(editor: MarkdownFileInfo | null) {
    if (!(editor instanceof MarkdownView)) { this.activeEditorOverride = editor; }
  }
  unsetActiveEditor(editor?: MarkdownFileInfo): void {
    if (!editor || this.activeEditorOverride === editor) { this.activeEditorOverride = null; }
  }
  getActiveFile(): TFile | null {
    const view = this.getActiveFileView();
    const file = view instanceof FileView ? view.file : this.lastFile ? this.app.vault.getAbstractFileByPath(this.lastFile) : null;
    return file instanceof TFile ? file : null;
  }
  getActiveFileView(): FileView | null {
    let view = this.activeLeaf.view;
    if (!view.navigation) {
      const leaves = this.leaves(), recent = [...this.recentLeaves].reverse().find(leaf => leaves.includes(leaf) && leaf.view.navigation) ?? leaves.find(leaf => leaf.view.navigation);
      if (!recent) { return null; }
      view = recent.view;
    }
    return view instanceof FileView ? view : null;
  }
  get registeredViewCreators(): Readonly<Record<string, ViewCreator>> {
    return Object.freeze(Object.fromEntries([...this.viewCreators].map(([type, registration]) => [type, registration.create])));
  }
  private notifyActiveFile(): void {
    const file = this.getActiveFile();
    if (file !== this.lastNotifiedFile) {
      const previous = this.lastNotifiedFile;
      this.lastNotifiedFile = file;
      if (previous && this.canRecordRecentFiles() && this.app.vault.getFileByPath(previous.path) === previous) { this.addRecentFile(previous); }
      this.trigger("file-open", file);
    }
  }
  private canRecordRecentFiles(): boolean {
    return this.layoutReady && !this.restoring && !this.restorationFailed && !this.app.changingVault &&
      Boolean(this.recentFilesRoot && this.recentFilesRoot === this.app.vault.rootPath);
  }
  getRecentFiles(options?: RecentFilesOptions): string[] {
    const paths = this.recentFiles.getRecentFiles(options);
    return this.recentFilesRoot === this.app.vault.rootPath && !this.app.changingVault ? paths : [];
  }
  getLastOpenFiles(): string[] { return this.getRecentFiles({ showImages: true, showNonImageAttachments: true }); }
  addRecentFile(file: TFile): void {
    if (!(file instanceof TFile) || file.vault !== this.app.vault || this.app.vault.getFileByPath(file.path) !== file) {
      throw new Error("Only a live file in the current vault can be added to recent files.");
    }
    if (!this.canRecordRecentFiles()) { throw new Error("Wait for the vault workspace to finish loading before changing recent files."); }
    if (this.recentFiles.collect(file.path)) { this.recentFilesChanged(); }
  }
  private recentFilesChanged(): void {
    this.trigger("recent-files-changed");
    this.requestSaveLayout().catch(reportError);
  }
  getActiveViewOfType<T extends View>(kind: abstract new (...args: never[]) => T): T | null {
    const view = this.activeLeaf.view;
    return view instanceof kind ? view : null;
  }
  getLeavesOfType(type: string): WorkspaceLeaf[] {
    return this.leaves().filter(leaf => leaf.view instanceof UnavailableView
      ? leaf.view.saved.type === type && this.viewCreators.has(type) && !this.viewCreators.get(type)!.closing
      : leaf.view.getViewType() === type);
  }
  registerHoverLinkSource(id: string, info: HoverLinkSource): void {
    if (!id.trim() || id.length > 256 || id.includes("\0") || !info || typeof info.display !== "string" || typeof info.defaultMod !== "boolean") {
      throw new Error("A hover source needs a valid identifier, display name and modifier rule.");
    }
    this.hoverLinkSources[id] = info;
    this.app.core?.trigger("changed");
  }
  unregisterHoverLinkSource(id: string): void {
    delete this.hoverLinkSources[id];
    this.app.core?.trigger("changed");
  }
  getLeafById(id: string): WorkspaceLeaf | null { return this.leaves().find(leaf => leaf.id === id) ?? null; }
  getMostRecentLeaf(root: WorkspaceSplit = this.rootSplit): WorkspaceLeaf | null {
    const leaves = this.groups(root).flatMap(group => group.children);
    return [...this.recentLeaves].reverse().find(leaf => leaves.includes(leaf)) ?? leaves[0] ?? null;
  }
  iterateRootLeaves(callback: (leaf: WorkspaceLeaf) => unknown): void { this.groups(this.rootSplit).flatMap(group => group.children).forEach(callback); }
  iterateAllLeaves(callback: (leaf: WorkspaceLeaf) => unknown): void { this.leaves().forEach(callback); }
  iterateCodeMirrors(callback: (editor: CodeMirror.Editor) => unknown): void {
    const constructor: unknown = Reflect.get(window, "CodeMirror");
    const isClassicEditor = (editor: unknown): editor is CodeMirror.Editor => typeof constructor === "function" && editor instanceof constructor;
    const seen = new Set<CodeMirror.Editor>();
    for (const leaf of this.leaves()) {
      for (const wrapper of leaf.view.containerEl.querySelectorAll<HTMLElement>(".CodeMirror")) {
        const editor: unknown = Reflect.get(wrapper, "CodeMirror");
        if (isClassicEditor(editor) && !seen.has(editor)) {
          seen.add(editor);
          callback(editor);
        }
      }
    }
  }
  detachLeavesOfType(type: string): void { this.getLeavesOfType(type).forEach(leaf => leaf.detach()); }
  async revealLeaf(leaf: WorkspaceLeaf): Promise<void> {
    await leaf.loadIfDeferred();
    await this.activateLeaf(leaf);
  }
  onLayoutReady(callback: () => unknown): void {
    if (this.layoutReady) {
      Promise.resolve().then(callback).catch(reportError);
    } else {
      const reference = this.on("layout-ready", () => {
        this.offref(reference);
        Promise.resolve().then(callback).catch(reportError);
      });
    }
  }

  track<T>(operation: Promise<T>): Promise<T> {
    this.tasks.add(operation);
    const remove = (): void => { this.tasks.delete(operation); };
    operation.then(remove, remove);
    return operation;
  }

  registerView(owner: string, type: string, create: ViewCreator): () => Promise<void> {
    validateViewType(type);
    if (["markdown", "empty", "unavailable"].includes(type) || this.viewCreators.has(type) || typeof create !== "function") {
      throw new Error(`View type is already registered, reserved, or has no creator: ${type}`);
    }
    const registration = { owner, create, closing: false };
    this.viewCreators.set(type, registration);
    return async () => {
      if (this.viewCreators.get(type) !== registration) {
        return;
      }
      for (const leaf of this.getLeavesOfType(type)) {
        if (!(leaf.view instanceof UnavailableView)) {
          await leaf.run(() => this.applyLeafState(leaf, { ...leaf.getViewState(), active: false }, true, false, `The plugin providing ${type} is disabled.`));
        }
      }
      this.viewCreators.delete(type);
      let removed = false;
      for (const [extension, value] of this.extensions) {
        if (value.owner === owner && value.type === type) {
          this.extensions.delete(extension);
          removed = true;
        }
      }
      if (removed) { this.trigger("extensions-changed"); }
    };
  }

  registerExtensions(owner: string, extensions: string[], type: string): () => void {
    const registration = this.viewCreators.get(type);
    if (!registration || registration.owner !== owner || !Array.isArray(extensions) || !extensions.length) {
      throw new Error("Register a plugin-owned view before assigning its file extensions.");
    }
    const names = extensions.map(extension => typeof extension === "string" ? extension.toLowerCase() : "");
    if (new Set(names).size !== names.length || names.some(extension => !/^[a-z0-9][a-z0-9_-]*$/.test(extension) || extension === "md" || this.extensions.has(extension))) {
      throw new Error("File extensions must be unique, unregistered names without dots. The built-in Markdown extension is reserved.");
    }
    const binding = { owner, type };
    names.forEach(extension => this.extensions.set(extension, binding));
    this.trigger("extensions-changed");
    return () => {
      let removed = false;
      names.forEach(extension => { if (this.extensions.get(extension) === binding) { this.extensions.delete(extension); removed = true; } });
      if (removed) { this.trigger("extensions-changed"); }
    };
  }

  viewTypeForExtension(extension: string): string | null {
    const name = extension.toLowerCase();
    return name === "md" ? "markdown" : this.extensions.get(name)?.type ?? null;
  }

  async restoreRegisteredViews(owner: string): Promise<void> {
    for (const leaf of this.leaves()) {
      if (leaf.view instanceof UnavailableView && this.viewCreators.get(leaf.view.saved.type)?.owner === owner) {
        await leaf.run(() => this.applyLeafState(leaf, { ...leaf.getViewState(), active: false }));
      }
    }
  }

  async closeOwnerViews(owner: string): Promise<void> {
    const prepared: View[] = [];
    const closed: { leaf: WorkspaceLeaf; state: ViewState; ephemeral: Record<string, unknown> }[] = [];
    const registrations = [...this.viewCreators.values()].filter(registration => registration.owner === owner);
    try {
      for (const leaf of this.leaves()) {
        if (!(leaf.view instanceof UnavailableView) && this.viewCreators.get(leaf.view.getViewType())?.owner === owner) {
          await leaf.view.prepareClose();
          prepared.push(leaf.view);
        }
      }
      registrations.forEach(registration => { registration.closing = true; });
      for (const [type, registration] of this.viewCreators) {
        if (registration.owner === owner) {
          for (const leaf of this.getLeavesOfType(type)) {
            if (!(leaf.view instanceof UnavailableView)) {
              const state = leaf.getViewState();
              const ephemeral = leaf.view.getEphemeralState();
              await leaf.run(() => this.applyLeafState(leaf, { ...state, active: false }, true, false, `The plugin providing ${type} is disabled.`));
              closed.push({ leaf, state, ephemeral });
            }
          }
        }
      }
    } catch (error) {
      registrations.forEach(registration => { registration.closing = false; });
      prepared.forEach(view => view.cancelPreparedClose());
      const errors: unknown[] = [error];
      for (const { leaf, state, ephemeral } of closed) {
        try {
          await leaf.run(async () => {
            await this.applyLeafState(leaf, { ...state, active: false }, false, false);
            leaf.view.setEphemeralState(ephemeral);
          });
        } catch (restoreError) {
          errors.push(restoreError);
        }
      }
      if (errors.length > 1) {
        throw new AggregateError(errors, "The plugin could not close all of its views or restore previously closed views.");
      }
      throw error;
    }
  }

  acceptExternalDocuments(documents: readonly VaultDocument[], preserveHistory = false): void {
    for (const document of documents) {
      const session = this.sessions.get(document.file.path);
      if (session && !session.dirty && !session.isSaving && session.document.version !== document.version) {
        session.acceptDocument(document, preserveHistory);
      }
    }
  }

  private fileMutation: WorkspaceFileMutation | null = null;
  private vaultLivePreviewQueue: ((view: MarkdownView) => boolean) | null = null;
  ownsFileMutation(value: unknown): value is WorkspaceFileMutation { return this.changingFiles && value === this.fileMutation && this.fileMutation !== null; }
  deferVaultLivePreview(view: MarkdownView): boolean { return this.vaultLivePreviewQueue?.(view) ?? false; }

  withFileMutation<T>(action: (mutation: WorkspaceFileMutation) => Promise<T>): Promise<T> {
    this.requireInteractive();
    this.changingFiles = true;
    const root = this.app.vault.rootPath;
    const shells = [element("desktop-shell"), ...(this.windows ?? []).flatMap(win => win.surface ? [win.surface.root] : [])];
    const previousInert = shells.map(shell => shell.inert);
    const vault = this.app.vault;
    const locks = new Map<Editor, { leaf: WorkspaceLeaf; view: MarkdownView; cm: EditorView; parent: WorkspaceTabs; tree: WorkspaceSplit; version: number | undefined; writable: boolean }>();
    const deferred = new Map<MarkdownView, () => boolean>();
    let entered = false;
    const current = (): boolean => entered && this.ownsFileMutation(mutation) && this.app.vault === vault && vault.rootPath === root && !this.app.changingVault
      && shells.every(shell => shell.inert);
    const mutation: WorkspaceFileMutation = Object.freeze({
      ownsEditor: (editor: Editor): boolean => {
        const lock = locks.get(editor);
        return Boolean(current() && lock?.writable && typeof lock.version === "number" && editor.inputConfigurationVersion === lock.version
          && this.getLeafById(lock.leaf.id) === lock.leaf && lock.leaf.view === lock.view && lock.leaf.parent === lock.parent && lock.leaf.getRoot() === lock.tree
          && lock.view.editor === editor && editor.cm === lock.cm && editor.isMutationLocked && editor.cm.state.readOnly && !editor.cm.state.facet(EditorView.editable));
      },
      ownsInertRoot: (node: Element): boolean => current() && shells.some((shell, index) => shell === node && !previousInert[index]),
    });
    this.fileMutation = mutation;
    const queue = (view: MarkdownView): boolean => {
      const editor = view.editor, lock = locks.get(editor), file = view.file, path = file?.path, session = view.session, container = view.containerEl, document = container.ownerDocument;
      const stillOwned = (): boolean => this.app.workspace === this && this.app.vault === vault && vault.rootPath === root && !this.app.changingVault
        && Boolean(lock && view.isLoaded && file && view.file === file && file.path === path && vault.getFileByPath(path!) === file && view.session === session && this.sessions.get(path!) === session
          && this.getLeafById(lock.leaf.id) === lock.leaf && lock.leaf.view === view && lock.leaf.parent === lock.parent && lock.leaf.getRoot() === lock.tree
          && view.editor === editor && editor.cm === lock.cm && view.containerEl === container && container.isConnected && container.ownerDocument === document
          && lock.cm.dom.isConnected && lock.cm.dom.ownerDocument === document);
      if (!this.ownsFileMutation(mutation) || lock?.view !== view || !stillOwned()) { return false; }
      if (!deferred.has(view)) { deferred.set(view, stillOwned); }
      return true;
    };
    this.vaultLivePreviewQueue = queue;
    const pending = Promise.all([...this.tasks, this.layoutWrite, this.app.markdownAutosave?.whenIdle()]);
    shells.forEach(shell => { shell.inert = true; });
    this.leaves().forEach(leaf => {
      if (leaf.view instanceof MarkdownView) {
        const view = leaf.view, editor = view.editor, writable = !editor.cm.state.readOnly && editor.cm.state.facet(EditorView.editable) && !editor.isMutationLocked;
        editor.setEditable(false); editor.setMutationLock(true);
        locks.set(editor, { leaf, view, cm: editor.cm, parent: leaf.parent, tree: leaf.getRoot(), version: editor.inputConfigurationVersion, writable });
      }
    });
    const operation = pending.then(() => { entered = true; return action(mutation); }).finally(async () => {
      if (this.vaultLivePreviewQueue === queue) { this.vaultLivePreviewQueue = null; }
      if (this.fileMutation === mutation) { this.fileMutation = null; }
      this.changingFiles = false;
      shells.forEach((shell, index) => { shell.inert = previousInert[index]; });
      this.leaves().forEach(leaf => {
        if (leaf.view instanceof MarkdownView) { leaf.view.editor.setMutationLock(false); leaf.view.editor.setEditable(leaf.view.getMode() === "source" && !this.app.changingVault); }
      });
      if (!this.fileMutation && !this.vaultLivePreviewQueue) {
        for (const [view, stillOwned] of deferred) {
          try { if (stillOwned()) { view.refreshVaultLivePreview(); } } catch (error) { reportError(error); }
        }
      }
      deferred.clear();
      this.layoutChanged();
      if (root === this.app.vault.rootPath && !this.app.changingVault) { await this.requestSaveLayout(); }
    });
    return this.track(operation);
  }

  acceptFileRename(file: TFile, oldPath: string, entry: FileEntry, documents: readonly VaultDocument[]): void {
    moveFoldPreferences(this.app, oldPath, file.path);
    moveMetadataCollapsePreferences(this.app, oldPath, file.path);
    const session = this.sessions.get(oldPath);
    if (session) {
      this.sessions.delete(oldPath);
      session.document = { ...session.document, file: entry };
      this.sessions.set(file.path, session);
    }
    if (this.lastFile === oldPath) { this.lastFile = file.path; }
    for (const leaf of this.leaves()) {
      for (const state of leaf.history) {
        if (this.fileViewTypes.has(state.type) && state.state?.file === oldPath) { state.state.file = file.path; }
      }
      if (leaf.view instanceof UnavailableView && this.fileViewTypes.has(leaf.view.saved.type) && leaf.view.saved.state?.file === oldPath) { leaf.view.saved.state.file = file.path; }
      if (leaf.view instanceof TextFileView && leaf.view.file === file) { leaf.view.acceptFileRename(entry); }
    }
    this.acceptExternalDocuments(documents);
    for (const leaf of this.leaves()) {
      if (leaf.view instanceof MarkdownView && leaf.view.file === file) { leaf.view.editor.bindFoldState(false); }
    }
    this.leaves().forEach(leaf => leaf.updateHeader());
  }

  /** Reviewed removals keep the original clean views alive until storage actually acknowledges removal. */
  async prepareFileRemoval(file: TFile): Promise<{ current(): boolean; commit(): Promise<void>; rollback(): void }> {
    const owners = this.leaves().filter(leaf => leaf.view instanceof FileView && leaf.view.file === file
      || leaf.view instanceof UnavailableView && this.fileViewTypes.has(leaf.view.saved.type) && leaf.view.saved.state?.file === file.path)
      .map(leaf=>({leaf,view:leaf.view,parent:leaf.parent,tree:leaf.getRoot(),pinned:leaf.pinned,group:this.getGroup(leaf),document:leaf.containerEl.ownerDocument}));
    const prepared: View[] = [];let released=false;
    const same=(owner:typeof owners[number]):boolean=>this.getLeafById(owner.leaf.id)===owner.leaf&&owner.leaf.view===owner.view&&owner.leaf.parent===owner.parent
      &&owner.leaf.getRoot()===owner.tree&&owner.leaf.pinned===owner.pinned&&this.getGroup(owner.leaf)===owner.group&&owner.leaf.containerEl.ownerDocument===owner.document;
    const rollback=():void=>{released=true;for(const view of prepared)view.cancelPreparedClose()};
    try{
      for(const owner of owners){await owner.view.prepareClose();prepared.push(owner.view);if(!owners.every(same))throw new Error("An affected file view changed during removal review. Nothing was removed.")}
    }catch(error){rollback();throw error}
    return{
      current:()=>!released&&owners.every(same),rollback,
      commit:async()=>{
        if(released)throw new Error("This file removal view preparation was already released.");released=true;
        const errors:unknown[]=[];
        for(const owner of owners){
          if(!same(owner)){owner.view.cancelPreparedClose();errors.push(new Error("A removed file's view changed; its replacement was retained."));continue}
          try{await owner.leaf.run(()=>this.applyLeafState(owner.leaf,{type:"empty",active:false},false,false))}catch(error){errors.push(error)}
        }
        this.acceptFileRemoval(file);if(errors.length)throw new AggregateError(errors,"The file was removed, but some affected views could not be closed. Inspect their current state.");
      },
    };
  }

  private acceptFileRemoval(file: TFile): void {
    if (this.lastFile === file.path) { this.lastFile = null; }
    for (const leaf of this.leaves()) {
      for (let index = leaf.history.length - 1; index >= 0; index--) {
        const state = leaf.history[index];
        if (this.fileViewTypes.has(state.type) && state.state?.file === file.path) { leaf.history.splice(index, 1);if (index <= leaf.historyIndex) { leaf.historyIndex--; } }
      }
      leaf.updateHeader();
    }
  }

  async stageFileTrash(file: TFile): Promise<{ commit(): void; rollback(): Promise<void> }> {
    const closed: { leaf: WorkspaceLeaf; state: ViewState; ephemeral: Record<string, unknown> }[] = [];
    const prepared: View[] = [];
    const rollback = async (): Promise<void> => {
      const errors: unknown[] = [];
      for (const { leaf, state, ephemeral } of [...closed].reverse()) {
        try {
          await leaf.run(() => this.applyLeafState(leaf, { ...state, active: false }, true, false));
          leaf.view.setEphemeralState(ephemeral);
        } catch (error) { errors.push(error); }
      }
      if (errors.length) { throw new AggregateError(errors, "Some views could not be reopened after the file operation failed."); }
    };
    try {
      const leaves = this.leaves().filter(leaf => leaf.view instanceof FileView && leaf.view.file === file
        || leaf.view instanceof UnavailableView && this.fileViewTypes.has(leaf.view.saved.type) && leaf.view.saved.state?.file === file.path);
      for (const leaf of leaves) { await leaf.view.prepareClose(); prepared.push(leaf.view); }
      for (const leaf of leaves) {
        const state = leaf.getViewState();
        const ephemeral = leaf.view.getEphemeralState();
        await leaf.run(() => this.applyLeafState(leaf, { type: "empty", active: false }, false, false));
        closed.push({ leaf, state, ephemeral });
      }
    } catch (error) {
      prepared.forEach(view => view.cancelPreparedClose());
      try { await rollback(); }
      catch (restoreError) { throw new AggregateError([error, restoreError], "File trash was cancelled, but its previously closed views could not all be restored."); }
      throw error;
    }
    return {
      rollback,
      commit: () => this.acceptFileRemoval(file),
    };
  }

  leaves(): WorkspaceLeaf[] { return this.groups().flatMap(group => group.children); }
  private roots(): WorkspaceSplit[] { return [this.rootSplit, this.leftSplit, this.rightSplit, ...(this.windows ?? [])]; }
  private groups(split?: WorkspaceSplit): WorkspaceTabs[] {
    if (!split) {
      return this.roots().flatMap(root => this.groups(root));
    }
    return split.children.flatMap(child => child instanceof WorkspaceTabs ? [child] : this.groups(child));
  }

  createTab(parent = (this.getMostRecentLeaf() ?? this.activeLeaf).parent, id?: string): WorkspaceLeaf {
    this.requireInteractive();
    const leaf = new WorkspaceLeaf(this, parent, id);
    parent.children.push(leaf);
    parent.render();
    const root = leaf.getRoot();
    if (root instanceof WorkspaceSidedock) {
      root.syncPanel();
    }
    this.layoutChanged();
    return leaf;
  }

  canMoveLeaf(leaf: WorkspaceLeaf, parent: WorkspaceTabs, index: number): boolean {
    if (!(Boolean(this.app.vault.rootPath) && !this.app.changingVault && !this.restoring && !this.changingLayout
      && !this.changingFiles && !this.changingViews && !this.tasks.size && !this.paneResize?.active
      && leaf instanceof WorkspaceLeaf && parent instanceof WorkspaceTabs && leaf.workspace === this && parent.workspace === this)) { return false; }
    const groups = this.groups();
    return groups.includes(parent) && groups.includes(leaf.parent)
      && leaf.parent.children.includes(leaf) && Number.isInteger(index) && index >= 0 && index <= parent.children.length
      && !this.windowMoveBlocker(leaf, parent);
  }

  /** Why a live leaf cannot cross between workspace windows right now, or null. Moves inside one root never need a window. */
  windowMoveBlocker(leaf: WorkspaceLeaf, parent: WorkspaceTabs): string | null {
    const from = leaf.getRoot(), to = parent.getRoot();
    if (from === to) { return null; }
    for (const root of [from, to]) {
      if (root instanceof WorkspaceWindow && (!root.surface || root.surface.isClosed() || root.releasing || root.closeRequested)) { return "That window is closing or unavailable."; }
    }
    return to instanceof WorkspaceWindow ? leaf.view.windowMoveRefusal() : null;
  }

  /** Whether a live leaf can be docked beside an existing main pane. */
  canDockLeaf(leaf: WorkspaceLeaf, group: WorkspaceTabs, edge: DockEdge): boolean {
    return dockEdges.includes(edge) && group instanceof WorkspaceTabs && group.getRoot() === this.rootSplit
      && this.canMoveLeaf(leaf, group, group.children.length) && !(leaf.parent === group && group.children.length === 1);
  }

  /** Move a live leaf into a new main pane at one edge of an existing pane. */
  dockLeaf(leaf: WorkspaceLeaf, group: WorkspaceTabs, edge: DockEdge): boolean {
    if (!this.canDockLeaf(leaf, group, edge)) { throw new Error("Dock a live tab beside an existing main pane after workspace operations finish."); }
    const active = this.activeLeaf;
    this.transact(() => {
      const created = this.splitGroup(group, edge === "left" || edge === "right" ? "vertical" : "horizontal", edge === "left" || edge === "top");
      // Attach the new pane before moving the live view nodes into it.
      this.render();
      this.relocateLeaf(leaf, created, 0);
    });
    this.finishMove(leaf, active);
    return true;
  }

  /** The existing group a menu or keyboard action moves a leaf to; a missing sidebar group is created on use. */
  rootDestination(leaf: WorkspaceLeaf, target: "left" | "right" | "main"): WorkspaceTabs | "create" | null {
    if (!this.canMoveLeaf(leaf, leaf.parent, 0)) { return null; }
    if (target === "main") {
      const group = this.getMostRecentLeaf()?.parent ?? this.groups(this.rootSplit)[0];
      return leaf.getRoot() === this.rootSplit || !group ? null : group;
    }
    const dock = target === "left" ? this.leftSplit : this.rightSplit;
    return leaf.getRoot() === dock ? null : this.groups(dock)[0] ?? "create";
  }

  moveLeafToRoot(leaf: WorkspaceLeaf, target: "left" | "right" | "main"): boolean {
    const destination = this.rootDestination(leaf, target);
    if (!destination) { throw new Error("Move a live tab to another workspace area after operations finish."); }
    const active = this.activeLeaf;
    this.transact(() => {
      let group = destination;
      if (group === "create") {
        const dock = target === "left" ? this.leftSplit : this.rightSplit;
        group = this.newGroup(dock);
        dock.children.push(group);
        dock.syncPanel();
      }
      this.relocateLeaf(leaf, group, group.children.length);
    });
    this.finishMove(leaf, active);
    return true;
  }

  private newGroup(parent: WorkspaceSplit): WorkspaceTabs { return new WorkspaceTabs(this, parent); }
  private newSplit(parent: WorkspaceSplit, direction: SplitDirection): WorkspaceSplit { return new WorkspaceSplit(this, parent, direction); }
  private newEmptyLeaf(group: WorkspaceTabs): WorkspaceLeaf { return new WorkspaceLeaf(this, group); }

  private splitGroup(group: WorkspaceTabs, direction: SplitDirection, before: boolean): WorkspaceTabs {
    let split = group.parent;
    if (split.direction !== direction) {
      const nested = this.newSplit(split, direction);
      nested.dimension = group.dimension;
      split.children.splice(split.children.indexOf(group), 1, nested);
      nested.children.push(group);
      group.parent = nested;
      split = nested;
    }
    const dimensions = paneDimensions(split.children), groupIndex = split.children.indexOf(group);
    split.children.forEach((child, index) => { child.dimension = dimensions[index]; });
    group.dimension = dimensions[groupIndex] / 2;
    const tabs = this.newGroup(split);
    tabs.dimension = group.dimension;
    split.children.splice(split.children.indexOf(group) + (before ? 0 : 1), 0, tabs);
    return tabs;
  }

  /** Capture the exact live tree (every root, group, selection, size, parent, recents and active leaf); the returned function restores and redraws it. */
  private snapshotTree(): () => void {
    const splits: [WorkspaceSplit, (WorkspaceSplit | WorkspaceTabs)[], WorkspaceSplit | null, SplitDirection, number | undefined][] = [];
    const groups: [WorkspaceTabs, WorkspaceLeaf[], WorkspaceSplit, number, number | undefined, boolean][] = [];
    const leaves: [WorkspaceLeaf, WorkspaceTabs][] = [];
    const visit = (split: WorkspaceSplit): void => {
      splits.push([split, [...split.children], split.parent, split.direction, split.dimension]);
      for (const child of split.children) {
        if (child instanceof WorkspaceSplit) { visit(child); continue; }
        groups.push([child, [...child.children], child.parent, child.currentTab, child.dimension, child.isStacked]);
        child.children.forEach(leaf => leaves.push([leaf, child]));
      }
    };
    this.roots().forEach(visit);
    const recent = [...this.recentLeaves], active = this.activeLeaf;
    return () => {
      for (const [split, children, parent, direction, dimension] of splits) {
        split.children.splice(0, split.children.length, ...children);
        Object.assign(split, { parent, direction, dimension });
      }
      for (const [group, children, parent, currentTab, dimension, isStacked] of groups) {
        group.children.splice(0, group.children.length, ...children);
        Object.assign(group, { parent, currentTab, dimension, isStacked });
      }
      for (const [leaf, group] of leaves) { leaf.parent = group; }
      this.recentLeaves.splice(0, this.recentLeaves.length, ...recent);
      this.activeLeaf = active;
      this.render();
    };
  }

  /** Run a structural change; restore the exact live tree if it fails midway. */
  private transact(change: () => void): void {
    const restore = this.snapshotTree();
    try { change(); }
    catch (error) {
      try { restore(); } catch (restoreError) { throw new AggregateError([error, restoreError], "The move failed and its previous layout could not be fully redrawn."); }
      throw error;
    }
  }

  private finishMove(leaf: WorkspaceLeaf, active: WorkspaceLeaf): void {
    this.pruneEmptyWindows();
    this.setActiveLeaf(leaf, { focus: false });
    if (active === leaf) { this.layoutChanged(); }
  }

  /** Move a validated leaf into a group, repairing the source tree and any docks it empties. */
  private relocateLeaf(leaf: WorkspaceLeaf, parent: WorkspaceTabs, destination: number): void {
    const previous = leaf.parent, oldIndex = previous.children.indexOf(leaf);
    const selected = previous.children[previous.currentTab], crossing = previous.getRoot() !== parent.getRoot();
    previous.children.splice(oldIndex, 1);
    previous.currentTab = selected !== leaf ? Math.max(0, previous.children.indexOf(selected)) : Math.min(oldIndex, previous.children.length - 1);
    parent.children.splice(destination, 0, leaf);
    leaf.parent = parent;
    parent.currentTab = destination;
    // Move connected nodes into the destination before removing their old group.
    parent.render();
    if (previous !== parent) {
      if (previous.children.length) { previous.render(); }
      else if (previous.getRoot() === this.rootSplit && this.groups(this.rootSplit).length === 1) {
        // The main area always keeps one pane, like closing its last tab.
        previous.children.push(this.newEmptyLeaf(previous));
        previous.currentTab = 0;
        previous.render();
      } else {
        const split = previous.parent;
        split.children.splice(split.children.indexOf(previous), 1);
        this.compact(split);
        this.render();
      }
      if (crossing) { this.render(); }
    }
  }

  canResizeSplit(split: WorkspaceSplit, index: number): boolean {
    const contains = (node: WorkspaceSplit): boolean => node === split || node.children.some(child => child instanceof WorkspaceSplit && contains(child));
    return Boolean(this.app.vault.rootPath) && !this.app.changingVault && !this.restoring && !this.changingLayout
      && !this.changingFiles && !this.changingViews && !this.tasks.size
      && split instanceof WorkspaceSplit && split.workspace === this && contains(this.rootSplit)
      && Number.isInteger(index) && index >= 0 && index + 1 < split.children.length;
  }

  resizeSplit(split: WorkspaceSplit, index: number, fraction: number): boolean {
    this.requireInteractive();
    if (!this.canResizeSplit(split, index)) { throw new Error("Resize adjacent live main panes after workspace operations finish."); }
    const before = paneDimensions(split.children), visible = this.paneResize?.dimensions(split) ?? before, after = resizedPaneDimensions(visible, index, fraction);
    if (Math.abs(visible[index] / (visible[index] + visible[index + 1]) - fraction) < 1e-7) { return false; }
    if (after.every((value, index) => Math.abs(value - before[index]) < 1e-7)) { return false; }
    split.children.forEach((child, index) => { child.dimension = after[index]; });
    this.paneResize?.update(split);
    this.trigger("resize");
    this.layoutChanged();
    return true;
  }

  tabDestination(leaf: WorkspaceLeaf, direction: -1 | 1, pane = false): { parent: WorkspaceTabs; index: number } | null {
    if (direction !== -1 && direction !== 1 || !this.canMoveLeaf(leaf, leaf.parent, 0)) { return null; }
    if (pane) {
      const groups = this.groups(leaf.getRoot()), parent = groups[groups.indexOf(leaf.parent) + direction];
      return parent ? { parent, index: parent.children.length } : null;
    }
    const index = leaf.parent.children.indexOf(leaf);
    return index + direction < 0 || index + direction >= leaf.parent.children.length ? null
      : { parent: leaf.parent, index: index + (direction > 0 ? 2 : -1) };
  }

  /** Move an existing live leaf to an insertion gap in any workspace area; never save or reload its view. */
  moveLeaf(leaf: WorkspaceLeaf, parent: WorkspaceTabs, index: number): boolean {
    if (!this.canMoveLeaf(leaf, parent, index)) { throw new Error("Move a live tab between existing workspace panes after workspace operations finish."); }
    const previous = leaf.parent, oldIndex = previous.children.indexOf(leaf);
    const destination = previous === parent && oldIndex < index ? index - 1 : index;
    if (previous === parent && oldIndex === destination) { return false; }
    const active = this.activeLeaf;
    this.transact(() => this.relocateLeaf(leaf, parent, destination));
    this.finishMove(leaf, active);
    return true;
  }

  getLeaf(newLeaf: PaneType = false, direction: SplitDirection = "vertical"): WorkspaceLeaf {
    this.requireInteractive();
    if (newLeaf === "window") {
      return this.openWindow(null, null);
    }
    const current = this.getMostRecentLeaf() ?? this.activeLeaf;
    if (newLeaf === "split") {
      return this.createLeafBySplit(current, direction);
    }
    if (newLeaf === true || newLeaf === "tab") {
      return this.createFocusTab();
    }
    if (!this.closingLeaves?.has(current) && !current.pinned && (current.view.navigation || current.view instanceof EmptyView)) {
      return current;
    }
    const available = [...this.recentLeaves].reverse().find(leaf => !this.closingLeaves?.has(leaf) && leaf.getRoot() === this.rootSplit && this.leaves().includes(leaf) && !leaf.pinned && leaf.view.navigation);
    return available ?? this.createFocusTab(current.parent);
  }

  /** Native creation-stage focus precedes any later explicit openFile active option. */
  private createFocusTab(parent?: WorkspaceTabs): WorkspaceLeaf {
    const leaf = parent ? this.createTab(parent) : this.createTab();
    if (editorOption("focusNewTab", this.app.vault.getConfig("focusNewTab")).value) { this.setActiveLeaf(leaf); }
    return leaf;
  }

  get popouts(): PopoutHost { return this.host ??= createWindowPopoutHost(); }
  set popouts(host: PopoutHost) { this.host = host; }

  /** Reserve a file's own window during the offered action, then load only that current file/provider. */
  async openFileInNewWindow(file: TFile, current: () => boolean = () => true): Promise<WorkspaceLeaf> {
    this.requireInteractive();
    const app = this.app, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
    const path = file.path, type = this.viewTypeForExtension(file.extension), provider = type ? this.viewCreators.get(type) : undefined;
    const requireFile = (): void => {
      const offered = current();
      if (app.workspace !== this || app.vault !== vault || !root || vault.rootPath !== root || vault.getRoot() !== vaultRoot || vault.adapter !== adapter
        || vault.readOnly !== readOnly || app.changingVault || app.core.busy || !offered || file.vault !== vault || vault.getFileByPath(path) !== file || file.path !== path
        || !type || this.viewTypeForExtension(file.extension) !== type || type !== "markdown" && (!provider || provider.closing || this.viewCreators.get(type) !== provider)) {
        throw new Error("The selected file, view provider or workspace changed before its window could open.");
      }
    };
    requireFile();
    const previous = this.activeLeaf, created = this.getLeaf("window"), initial = created.view, parent = created.parent, tree = created.getRoot(), document = initial.containerEl.ownerDocument;
    if (this.activeLeaf === created && this.leaves().includes(previous)) { this.setActiveLeaf(previous, { focus: false }); }
    const activation = Symbol(); this.activationRequest = activation;
    const requests = this.stateRequests ??= new WeakMap<WorkspaceLeaf, symbol>(), request = Symbol(); requests.set(created, request);
    let loaded: View | null = null;
    const ownsDestination = (): boolean => app.workspace === this && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
      && !app.changingVault && this.getLeafById(created.id) === created && created.parent === parent && created.getRoot() === tree
      && this.stateRequests?.get(created) === request && !created.pinned && this.getGroup(created) === null
      && !this.closingLeaves?.has(created) && Boolean(document.defaultView) && !document.defaultView?.closed
      && (!(tree instanceof WorkspaceWindow) || Boolean(tree.surface) && !tree.surface!.isClosed() && !tree.releasing && !tree.closeRequested)
      && created.view.containerEl.ownerDocument === document && created.view.containerEl.isConnected;
    const clean = (): boolean => !created.session?.dirty && !(created.view instanceof TextFileView && created.view.hasUnsavedChanges);
    const requireDestination = (beforeLoad = false): void => {
      requireFile();
      // A freshly reserved window's EmptyView has not been loaded yet. Require the exact clean
      // placeholder before loading, then the ordinary live-view contract after loading.
      if (!ownsDestination() || !this.layoutReady || this.restoring || this.changingLayout || this.changingFiles || this.changingViews
        || (beforeLoad ? created.view !== initial || !clean() : !this.canUseLeaf(created))) {
        throw new Error("The new file window changed before its navigation completed.");
      }
    };
    try {
      await created.run(async () => {
        requireDestination(true);
        try { await this.applyLeafState(created, { type: type!, state: { file: path }, pinned: false, active: false }, false, true, undefined, true, activation); }
        finally { loaded = created.view; }
        requireDestination();
        const refusal = created.view.windowMoveRefusal();
        if (refusal) { throw new Error(refusal); }
        if (this.activationRequest === activation) { this.setActiveLeaf(created); }
        await this.requestSaveLayout();
      });
      return created;
    } catch (error) {
      // Replaced requests, pin/group changes and dirty content belong to the user.
      if (ownsDestination() && clean() && !created.isBusy && (created.view === initial || created.view === loaded || created.view instanceof EmptyView)) {
        try { await this.closeLeaf(created); }
        catch (cleanup) { throw new AggregateError([error, cleanup], "The file window could not open or retire its unchanged clean pane."); }
      }
      throw error;
    }
  }

  /** Whether a genuine native window can be opened right now, with the reason when it cannot. */
  popoutSupport(): { ok: true } | { ok: false; reason: string } {
    if (this.popoutBridgeError) { return { ok: false, reason: `The desktop window bridge failed: ${this.popoutBridgeError.message}` }; }
    if (!this.app.vault.rootPath) { return { ok: false, reason: "Open a vault before opening a window." }; }
    if (this.windows.length >= MAX_POPOUTS) { return { ok: false, reason: `At most ${MAX_POPOUTS} popout windows can be open.` }; }
    return this.popouts.support();
  }

  /** Whether saved popout windows are waiting for this host to support them. */
  get pendingPopoutCount(): number { return this.pendingWindows.length; }

  /**
   * Try again to open every saved-but-unavailable window with the tabs that still live in main. Synchronous so the
   * browser's user activation still applies. A window that cannot open stays pending; the first failure is rethrown.
   */
  retryPendingWindows(): number {
    this.requireInteractive();
    let opened = 0, failure: unknown = null;
    for (const item of [...this.pendingWindows]) {
      const { windows: current } = reconcilePending(this.rootSplit.serialize(), [item]);
      if (!current.length) { this.pendingWindows = this.pendingWindows.filter(entry => entry !== item); continue; }
      try { this.reopenPending(item, current[0]); this.pendingWindows = this.pendingWindows.filter(entry => entry !== item); opened++; }
      catch (error) { failure ??= this.popoutIssue(error); break; }
    }
    if (opened) { this.render(); this.layoutChanged(); }
    if (failure) { throw failure; }
    return opened;
  }

  /** Rebuild a pending window's saved containers (nested splits, sizes, selected tabs) around the existing live leaves. */
  private reopenPending(item: PendingWindow, current: WindowState): void {
    const support = this.popoutSupport();
    if (!support.ok) { throw new PopoutError("unsupported", support.reason); }
    const taken = new Set<string>([...layoutIds(this.rootSplit.serialize()), ...this.windows.map(win => win.id)]);
    for (const dock of [this.leftSplit, this.rightSplit]) { dock.children.forEach(child => { if (child instanceof WorkspaceSplit || child instanceof WorkspaceTabs) { taken.add(child.id); } }); }
    this.windows.forEach(win => layoutIds(win.serialize(), taken));
    const fresh = (id: string): string => { if (!taken.has(id)) { taken.add(id); return id; } const next = crypto.randomUUID(); taken.add(next); return next; };
    const win = new WorkspaceWindow(this, fresh(current.root.id));
    win.direction = current.root.direction;
    if (current.root.dimension !== undefined) { win.dimension = current.root.dimension; }
    const groups: { tabs: WorkspaceTabs; ids: string[]; selected: number }[] = [];
    const build = (node: SplitLayout | TabsLayout, parent: WorkspaceSplit): WorkspaceSplit | WorkspaceTabs => {
      if (node.type === "split") {
        const split = new WorkspaceSplit(this, parent, node.direction, fresh(node.id));
        if (node.dimension !== undefined) { split.dimension = node.dimension; }
        split.children.push(...node.children.map(child => build(child, split)));
        return split;
      }
      const tabs = new WorkspaceTabs(this, parent, fresh(node.id));
      tabs.isStacked = node.stacked === true;
      if (node.dimension !== undefined) { tabs.dimension = node.dimension; }
      groups.push({ tabs, ids: node.children.map(leaf => leaf.id), selected: node.currentTab });
      return tabs;
    };
    win.children.push(...current.root.children.map(child => build(child, win)));
    let surface: PopoutSurface;
    surface = this.popouts.open(win.id, item.entry.bounds, "Slopsidian");
    this.windows.push(win);
    win.attach(surface);
    win.bounds = item.entry.bounds;
    win.extras = item.entry.extras;
    this.wireWindow(win, surface);
    try {
      this.transact(() => {
        for (const { tabs, ids } of groups) {
          for (const id of ids) {
            const leaf = this.getLeafById(id);
            if (!leaf || leaf.getRoot() !== this.rootSplit) { throw new Error("A saved popout tab is no longer available in the main window."); }
            this.relocateLeaf(leaf, tabs, tabs.children.length);
          }
        }
      });
      for (const { tabs, selected } of groups) { tabs.currentTab = Math.max(0, Math.min(selected, tabs.children.length - 1)); }
      win.render();
    } catch (error) {
      // Put every tab that already moved back into main before the half-built window is released.
      try { this.returnWindow(win); } catch (restoreError) { reportError(restoreError); }
      throw error;
    }
    this.lastPopoutIssue = null;
    surface.focus();
  }
  /** User-directed reset: keep the tabs in main and forget the saved popout arrangement, bounds and entry metadata. */
  foldPendingWindows(): number {
    const count = this.pendingWindows.length;
    if (count) { this.pendingWindows = []; this.layoutChanged(); }
    return count;
  }

  canPopoutLeaf(leaf: WorkspaceLeaf): boolean {
    return this.popoutSupport().ok && this.canMoveLeaf(leaf, leaf.parent, leaf.parent.children.length) && !leaf.view.windowMoveRefusal();
  }

  /** Move a live tab into a new native window. Synchronous so the browser's user activation still applies to window.open. */
  popoutLeaf(leaf: WorkspaceLeaf, bounds: WindowBounds | null = null): WorkspaceWindow {
    if (!this.canMoveLeaf(leaf, leaf.parent, leaf.parent.children.length)) { throw new Error("Move a live tab to a new window after workspace operations finish."); }
    return this.openWindow(leaf, bounds).parent.getRoot() as WorkspaceWindow;
  }

  private popoutIssue(error: unknown): unknown {
    const code = error instanceof PopoutError ? error.code : "unsupported";
    this.lastPopoutIssue = { code, message: error instanceof Error ? error.message : String(error) };
    return error;
  }

  private openWindow(initial: WorkspaceLeaf | null, bounds: WindowBounds | null): WorkspaceLeaf {
    this.requireInteractive();
    const support = this.popoutSupport();
    if (!support.ok) { throw this.popoutIssue(new PopoutError("unsupported", support.reason)); }
    const refusal = initial?.view.windowMoveRefusal();
    if (refusal) { throw this.popoutIssue(new PopoutError("unsupported", refusal)); }
    const win = new WorkspaceWindow(this);
    let surface: PopoutSurface;
    try { surface = this.popouts.open(win.id, bounds, initial?.getDisplayText() ?? "Slopsidian"); }
    catch (error) { throw this.popoutIssue(error); }
    const tabs = new WorkspaceTabs(this, win);
    win.children.push(tabs);
    this.windows.push(win);
    win.attach(surface);
    win.bounds = bounds;
    this.wireWindow(win, surface);
    let leaf = initial;
    try {
      if (leaf) {
        const moving = leaf;
        this.transact(() => this.relocateLeaf(moving, tabs, 0));
      } else {
        leaf = new WorkspaceLeaf(this, tabs);
        tabs.children.push(leaf);
      }
      win.render();
      this.render();
    } catch (error) {
      this.disposeWindow(win);
      throw error;
    }
    this.lastPopoutIssue = null;
    this.setActiveLeaf(leaf, { focus: false });
    this.pruneEmptyWindows();
    surface.focus();
    this.layoutChanged();
    return leaf;
  }

  onWindowKeydown: ((event: KeyboardEvent) => void) | null = null;

  private wireWindow(win: WorkspaceWindow, surface: PopoutSurface): void {
    surface.onClosed(() => this.surfaceClosed(win));
    surface.onResized(() => {
      if (win.boundsTimer !== null) { window.clearTimeout(win.boundsTimer); }
      win.boundsTimer = window.setTimeout(() => { win.boundsTimer = null; if (this.windows.includes(win)) { this.layoutChanged(); } }, 500);
    });
    // Popout key events run through the same handler as the main document, so one hotkey manager owns every window.
    surface.document.addEventListener("keydown", event => this.onWindowKeydown?.(event), true);
  }

  private surfaceClosed(win: WorkspaceWindow): void {
    if (this.unloading || !this.windows.includes(win)) { return; }
    if (win.releasing || win.closeRequested) { if (this.popoutBridge && win.surface) { win.releasing = true; this.finishRelease(win); } return; }
    if (this.popoutBridge) {
      const entry = this.windowEntry(win);
      const ids = this.groups(win).flatMap(group => group.children.map(leaf => leaf.id));
      win.surface = null;
      this.changingViews++;
      try {
        this.returnWindow(win);
        this.pendingWindows.push({ entry, ids });
      } catch (error) {
        reportError(error);
        return;
      } finally { this.changingViews--; }
      reportError(new Error("A popout window closed without the workspace's approval. Its live tabs returned to main, and its saved arrangement can be retried."));
      this.layoutChanged();
      return;
    }
    win.surface = null;
    try {
      this.returnWindow(win);
      new Notice("A popout window closed; its tabs returned to the main window.", 8000);
    } catch (error) { reportError(error); }
  }

  /** Remove a window from the live workspace and release its native surface. It must be empty or already relocated. */
  private disposeWindow(win: WorkspaceWindow): void {
    if (win.releasing) { return; }
    if (win.boundsTimer !== null) { window.clearTimeout(win.boundsTimer); win.boundsTimer = null; }
    const surface = win.surface;
    win.releasing = true;
    if (this.popoutBridge && surface && !surface.isClosed() && this.windows.includes(win)) {
      // The native host may veto the close, so nothing moves yet: the window, its tabs and its surface stay owned
      // (and saved) until the host confirms the close; finishRelease then returns whatever tabs remain.
      win.closeRequested = true;
      try { this.popoutBridge.approveClose(win.id); }
      catch (error) { this.releaseFailed(win, error instanceof Error ? error.message : String(error)); }
      return;
    }
    const index = this.windows.indexOf(win);
    if (index >= 0) { this.windows.splice(index, 1); }
    win.surface = null;
    if (surface) { this.releaseSurface(win.id, surface); }
  }

  /** The host confirmed the close: only now do the window's remaining tabs move into main and the window leave the model. */
  private finishRelease(win: WorkspaceWindow): void {
    const leaves = this.groups(win).flatMap(group => [...group.children]);
    if (leaves.length) {
      const target = this.getMostRecentLeaf()?.parent ?? this.groups(this.rootSplit)[0];
      const active = this.activeLeaf;
      try { this.transact(() => { for (const leaf of leaves) { this.relocateLeaf(leaf, target, target.children.length); } }); }
      catch (error) {
        // The native window is gone but its tabs could not move: keep the window and tabs in the saved layout.
        win.releasing = false; win.closeRequested = false; win.surface = null;
        reportError(error);
        this.settleRelease(win, error instanceof Error ? error : new Error(String(error)));
        this.layoutChanged();
        return;
      }
      if (this.leaves().includes(active)) { this.setActiveLeaf(active, { focus: false }); }
    }
    const index = this.windows.indexOf(win);
    if (index >= 0) { this.windows.splice(index, 1); }
    win.surface = null;
    this.render();
    this.settleRelease(win, null);
    this.layoutChanged();
  }

  private releaseWaiters?: Map<WorkspaceWindow, ((error: Error | null) => void)[]>;
  private settleRelease(win: WorkspaceWindow, error: Error | null): void {
    const waiters = this.releaseWaiters?.get(win) ?? [];
    this.releaseWaiters?.delete(win);
    waiters.forEach(settle => settle(error));
  }

  /** Describe a window (tree, bounds, unknown keys) exactly as it would be saved. */
  private windowEntry(win: WorkspaceWindow): WindowState {
    const live = win.surface && !win.surface.isClosed() ? validBounds(win.surface.bounds()) : null;
    return { root: win.serialize(), bounds: live ?? win.bounds, ...(win.extras ? { extras: win.extras } : {}) } as WindowState;
  }

  /** The host refused (or never confirmed) the close: the window was never changed, so it only becomes retryable again. */
  private releaseFailed(win: WorkspaceWindow, reason: string, vetoed = true): void {
    if (vetoed) { win.closeRequested = false; }
    if (!win.releasing) { this.settleRelease(win, new Error(reason)); return; }
    win.releasing = false;
    reportError(new Error(`The popout window could not be released: ${reason}`));
    new Notice(`The popout window was kept open: ${reason}`, 10000);
    this.settleRelease(win, new Error(reason));
    this.layoutChanged();
  }

  private releaseSurface(id: string, surface: PopoutSurface): void {
    if (surface.isClosed()) { return; }
    if (this.popoutBridge) {
      // No browser-style close fallback: the owner never approved, so the native window stays and the failure is visible.
      try { this.popoutBridge.approveClose(id); }
      catch (error) { reportError(error); new Notice(`A popout window could not be released: ${error instanceof Error ? error.message : String(error)}`, 10000); }
      return;
    }
    surface.close();
  }

  private pruneEmptyWindows(): void {
    for (const win of [...(this.windows ?? [])]) {
      if (!this.groups(win).length && !win.releasing) { this.disposeWindow(win); }
    }
  }

  private disposeAllWindows(): void { [...this.windows].forEach(win => this.disposeWindow(win)); }

  /** Move every tab of a window into the main area, keeping the live views, then release the window. */
  returnWindow(win: WorkspaceWindow): void {
    if (!this.windows.includes(win) || win.releasing) { return; }
    if (this.popoutBridge && win.surface && !win.surface.isClosed()) { this.disposeWindow(win); return; }
    const leaves = this.groups(win).flatMap(group => [...group.children]);
    const target = this.getMostRecentLeaf()?.parent ?? this.groups(this.rootSplit)[0];
    const active = this.activeLeaf;
    if (leaves.length) {
      this.transact(() => { for (const leaf of leaves) { this.relocateLeaf(leaf, target, target.children.length); } });
    }
    this.disposeWindow(win);
    if (this.leaves().includes(active)) { this.setActiveLeaf(active, { focus: false }); }
    this.render();
    this.layoutChanged();
  }

  /**
   * Return a window and wait for the host to confirm the close. A veto or a missing answer (timeout) settles the waiter,
   * clears `releasing` and leaves the untouched window owned and retryable.
   */
  returnWindowAcknowledged(win: WorkspaceWindow, timeoutMs = 15000): Promise<void> {
    if (!this.windows.includes(win)) { return Promise.resolve(); }
    return new Promise<void>((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const waiters = this.releaseWaiters?.get(win) ?? [];
      waiters.push(error => { clearTimeout(timer); if (error) { reject(error); } else { resolve(); } });
      (this.releaseWaiters ??= new Map()).set(win, waiters);
      timer = setTimeout(() => this.releaseFailed(win, "The popout window did not confirm that it closed.", false), timeoutMs);
      try { this.returnWindow(win); } catch (error) { this.settleRelease(win, error instanceof Error ? error : new Error(String(error))); return; }
      if (!this.windows.includes(win)) { this.settleRelease(win, null); }
    });
  }

  /** The native popout name whose document is `doc`, or null for the main window. */
  popoutNameFor(doc: Document): string | null {
    return this.windows.find(win => win.surface && !win.surface.isClosed() && win.surface.document === doc)?.surface?.name ?? null;
  }

  /** Return one live leaf to the main area when its view could not follow into a popout; the leaf, view and state are kept. */
  restoreLeafToMain(leaf: WorkspaceLeaf): boolean {
    if (!(leaf.getRoot() instanceof WorkspaceWindow) || !this.leaves().includes(leaf)) { return false; }
    const target = this.groups(this.rootSplit).includes(this.getMostRecentLeaf()?.parent as WorkspaceTabs) ? this.getMostRecentLeaf()!.parent : this.groups(this.rootSplit)[0];
    const active = this.activeLeaf;
    this.transact(() => this.relocateLeaf(leaf, target, target.children.length));
    this.pruneEmptyWindows();
    if (this.leaves().includes(active)) { this.setActiveLeaf(active, { focus: false }); }
    this.render();
    this.layoutChanged();
    return true;
  }

  /** Close every tab of a window. All views are prepared first, so one failed save refuses the whole close. */
  async closeWindow(win: WorkspaceWindow): Promise<void> {
    if (!this.windows.includes(win) || this.closingWindows.has(win.id)) { return; }
    this.closingWindows.add(win.id);
    try {
      const leaves = this.groups(win).flatMap(group => [...group.children]);
      const prepared: View[] = [];
      try {
        for (const leaf of leaves) { await leaf.session?.save(); }
        for (const leaf of leaves) { await leaf.view.prepareClose(); prepared.push(leaf.view); }
      } catch (error) {
        prepared.forEach(view => view.cancelPreparedClose());
        throw error;
      }
      for (const leaf of leaves) { await this.closeLeaf(leaf); }
      this.pruneEmptyWindows();
    } finally { this.closingWindows.delete(win.id); }
  }

  private requestWindowClose(id: string): void {
    const win = this.windows.find(entry => entry.id === id);
    if (!win || win.releasing) { return; }
    this.closeWindow(win).catch(error => {
      reportError(error);
      new Notice(`The popout window was kept open: ${error instanceof Error ? error.message : String(error)}`, 10000);
      win.surface?.focus();
    });
  }

  private windowPayload(): { windows: WindowState[]; active: string | null } {
    return {
      windows: this.windows.map(win => {
        const live = win.surface && !win.surface.isClosed() ? validBounds(win.surface.bounds()) : null;
        if (live) { win.bounds = live; }
        return { root: win.serialize(), bounds: win.bounds, ...(win.extras ? { extras: win.extras } : {}) };
      }),
      active: this.activeLeaf.getRoot() instanceof WorkspaceWindow ? this.activeLeaf.id : null,
    };
  }

  /** Open saved windows (before the tree is built) and fold any that cannot open into the main layout. */
  private buildWindows(state: WorkspaceLayout): { main: SplitLayout; windows: WorkspaceWindow[]; roots: SplitLayout[]; parsed: ParsedWindows; groups: ReturnType<typeof parseGroups>; pending: PendingWindow[] } {
    const reserved = new Set<string>();
    layoutIds(state.main, reserved);
    for (const side of [state.left, state.right]) { if (side?.root) { layoutIds(side.root, reserved); } }
    const issues: string[] = [];
    const parsed = parseWindows(state.views?.[WINDOWS_VIEW_ID], reserved, message => issues.push(message));
    const groups = parseGroups(state.views?.[GROUPS_VIEW_ID], message => issues.push(message));
    const opened: { entry: WindowState; surface: PopoutSurface }[] = [], failed: WindowState[] = [];
    const support = parsed.windows.length ? this.popoutSupport() : { ok: true } as const;
    const live = new Set(this.windows.map(win => win.id));
    for (const entry of parsed.windows) {
      // The previous layout's window with this id is still open until the new layout is accepted.
      if (live.has(entry.root.id)) { entry.root = { ...entry.root, id: crypto.randomUUID() }; }
      try {
        if (!support.ok) { throw new PopoutError("unsupported", support.reason); }
        opened.push({ entry, surface: this.popouts.open(entry.root.id, entry.bounds, "Slopsidian") });
      } catch (error) {
        this.popoutIssue(error);
        failed.push(entry);
        issues.push(`A saved popout window could not open: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const abandon = (): void => opened.forEach(({ entry, surface }) => this.releaseSurface(entry.root.id, surface));
    let main: SplitLayout;
    const windows: WorkspaceWindow[] = [];
    try {
      main = failed.length ? foldWindowsIntoMain(state.main, failed) : state.main;
      if (failed.length) { issues.push(`${failed.length} popout ${failed.length === 1 ? "window's tabs were" : "windows' tabs were"} opened in the main window instead.`); }
      for (const { entry, surface } of opened) {
        const built = this.makeLayoutTree(entry.root, null);
        if (!(built instanceof WorkspaceSplit)) { throw new Error("A popout window needs a root split."); }
        const win = new WorkspaceWindow(this, built.id);
        win.direction = built.direction;
        if (built.dimension !== undefined) { win.dimension = built.dimension; }
        win.children.push(...built.children);
        win.children.forEach(child => { child.parent = win; });
        win.bounds = entry.bounds;
        win.extras = entry.extras;
        win.attach(surface);
        windows.push(win);
      }
    } catch (error) { abandon(); throw error; }
    for (const win of windows) { this.wireWindow(win, win.surface!); }
    if (issues.length) { reportError(new Error(issues.join(" "))); new Notice(issues.join(" "), 12000); }
    const pending = failed.map(entry => ({ entry, ids: collectLeaves(entry.root).map(leaf => leaf.id) }));
    return { main, windows, roots: opened.map(({ entry }) => entry.root), parsed, groups, pending };
  }

  getLeftLeaf(split = false): WorkspaceLeaf { return this.createSideLeaf(this.leftSplit, split); }
  getRightLeaf(split = false): WorkspaceLeaf { return this.createSideLeaf(this.rightSplit, split); }

  private createSideLeaf(dock: WorkspaceSidedock, split: boolean): WorkspaceLeaf {
    this.requireInteractive();
    let group = split ? undefined : this.groups(dock)[0];
    if (!group) {
      group = new WorkspaceTabs(this, dock);
      dock.children.push(group);
    }
    const leaf = this.createTab(group);
    dock.syncPanel();
    return leaf;
  }

  async ensureSideLeaf(type: string, side: "left" | "right", options: { active?: boolean; split?: boolean; reveal?: boolean; state?: Record<string, unknown> } = {}): Promise<WorkspaceLeaf> {
    const dock = side === "left" ? this.leftSplit : this.rightSplit;
    const leaf = this.getLeavesOfType(type).find(leaf => leaf.getRoot() === dock) ?? this.createSideLeaf(dock, options.split ?? false);
    await leaf.setViewState({ type, state: options.state ?? leaf.getViewState().state, active: options.active ?? false });
    if (options.reveal !== false) {
      this.app.sidebars.show(`workspace-${side}`);
    }
    return leaf;
  }

  createLeafBySplit(leaf: WorkspaceLeaf, direction: SplitDirection = "vertical", before = false): WorkspaceLeaf {
    this.requireInteractive();
    const tabs = this.splitGroup(leaf.parent, direction, before);
    const created = new WorkspaceLeaf(this, tabs);
    tabs.children.push(created);
    this.render();
    this.layoutChanged();
    return created;
  }

  splitActiveLeaf(direction: SplitDirection = "vertical"): WorkspaceLeaf { return this.getLeaf("split", direction); }
  async duplicateLeaf(leaf: WorkspaceLeaf, mode: PaneType = "split", direction: SplitDirection = "vertical"): Promise<WorkspaceLeaf> {
    const requireCurrent = this.leafOwner(leaf);
    await leaf.session?.save();
    requireCurrent();
    if (leaf.view instanceof TextFileView && !(leaf.view instanceof MarkdownView) && leaf.view.file) {
      await leaf.view.save();
      requireCurrent();
    }
    const created = mode === "split" ? this.createLeafBySplit(leaf, direction) : this.getLeaf(mode);
    await created.setViewState({ ...leaf.getViewState(), pinned: false, active: true });
    return created;
  }

  /** Open an enabled file-related view beside the note that offered its menu. */
  async openLinkedView(source: WorkspaceLeaf, type: string, direction: SplitDirection = "vertical"): Promise<WorkspaceLeaf> {
    this.requireInteractive(); validateViewType(type);
    if (direction !== "vertical" && direction !== "horizontal") { throw new Error("Choose a horizontal or vertical linked split."); }
    const requireCurrent = this.leafOwner(source), view = source.view;
    if (!(view instanceof FileView) || !view.file || source.getRoot() !== this.rootSplit) { throw new Error("Open linked views from a main file pane."); }
    const vault = this.app.vault, vaultPath = vault.rootPath, vaultRoot = vault.getRoot();
    const file = view.file, path = file.path, provider = this.viewCreators.get(type);
    if (!provider || provider.closing) { throw new Error("The linked view provider is unavailable."); }
    const sourceGroup = this.getGroup(source);
    const created = this.createLeafBySplit(source, direction), parent = created.parent, tree = created.getRoot(), initialView = created.view;
    const activation = Symbol(); this.activationRequest = activation;
    let loaded = false;
    let request: symbol | undefined, joined: { group: string; intent: symbol | undefined } | undefined;
    // Record this call's actual group commit, before later callbacks can redirect it.
    const groupRef = created.on("group-change", value => {
      if (joined || sourceGroup !== null || typeof value !== "string" || this.stateRequests?.get(created) !== request
        || this.getGroup(source) !== value) { return; }
      const members = this.getGroupLeaves(value);
      if (members.length === 2 && members.includes(source) && members.includes(created)) {
        joined = { group: value, intent: this.linkIntent.get(value) };
      }
    });
    try {
      requireCurrent();
      const loading = created.setViewState({ type, state: { file: path, followActiveFile: false }, active: false, group: source });
      request = this.stateRequests?.get(created);
      await loading; loaded = true;
      requireCurrent();
      if (this.viewCreators.get(type) !== provider || provider.closing || created.parent !== parent || created.getRoot() !== tree
        || this.stateRequests?.get(created) !== request || this.getLeafById(created.id) !== created || created.view.getViewType() !== type || created.view.getState().file !== path
        || view.file !== file || file.path !== path || this.app.vault.getFileByPath(path) !== file) { throw new Error("The linked view changed while opening."); }
      const hook = (created.view as View & { onLinkedViewCreated?: () => void }).onLinkedViewCreated;
      if (typeof hook === "function") { hook.call(created.view); requireCurrent(); }
      if (this.activationRequest === activation) { this.setActiveLeaf(created); }
      return created;
    } catch (error) {
      // Retire only the clean pane this call created, never a user's later replacement.
      const createdGroup = this.getGroup(created);
      if (this.app.workspace === this && this.app.vault === vault && vault.rootPath === vaultPath && vault.getRoot() === vaultRoot
        && this.getLeafById(created.id) === created && created.parent === parent && created.getRoot() === tree
        && this.stateRequests?.get(created) === request && !created.session?.dirty && !created.isBusy
        && (createdGroup === null || loaded && (sourceGroup !== null && createdGroup === sourceGroup || joined && createdGroup === joined.group))
        && (created.view === initialView || created.view.getViewType() === type && created.view.getState().file === path)) {
        try {
          const ownGroup = loaded && joined && this.getGroup(source) === joined.group && this.getGroup(created) === joined.group
            && this.linkIntent.get(joined.group) === joined.intent
            && this.getGroupLeaves(joined.group).length === 2 ? joined : undefined;
          await this.closeLeaf(created);
          if (ownGroup && this.app.workspace === this && this.app.vault === vault && vault.rootPath === vaultPath && vault.getRoot() === vaultRoot
            && !this.app.changingVault && this.canUseLeaf(source) && this.getGroup(source) === ownGroup.group
            && this.linkIntent.get(ownGroup.group) === ownGroup.intent
            && this.getGroupLeaves(ownGroup.group).length === 1 && this.getGroupLeaves(ownGroup.group)[0] === source) { source.setGroup(null); }
        } catch (cleanup) { throw new AggregateError([error, cleanup], "The linked view could not open or retire its owned pane."); }
      }
      throw error;
    } finally { created.offref(groupRef); }
  }

  setActiveLeaf(leaf: WorkspaceLeaf, options: { focus?: boolean } = {}): void {
    if (!this.leaves().includes(leaf)) {
      throw new Error("Cannot activate a leaf outside this workspace.");
    }
    this.activationRequest = Symbol();
    const changed = this.activeLeaf !== leaf;
    if (changed) { this.unsetActiveEditor(); }
    this.activeLeaf = leaf;
    const recent = this.recentLeaves.indexOf(leaf);
    if (recent >= 0) {
      this.recentLeaves.splice(recent, 1);
    }
    this.recentLeaves.push(leaf);
    if (leaf.view instanceof FileView && leaf.view.navigation && leaf.view.file) {
      this.lastFile = leaf.view.file.path;
    }
    leaf.parent.currentTab = leaf.parent.children.indexOf(leaf);
    for (const group of this.groups()) {
      group.select();
    }
    const root = leaf.getRoot();
    if (root instanceof WorkspaceSidedock && !this.restoring) {
      this.app.sidebars.show(`workspace-${root.side}`);
    }
    if (options.focus !== false) {
      leaf.view.focus();
      if (root instanceof WorkspaceWindow) { root.surface?.focus(); }
    }
    if (changed) {
      this.trigger("active-leaf-change", leaf);
      this.notifyActiveFile();
      this.layoutChanged();
    }
    this.notifyEditor();
  }

  async activateLeaf(leaf: WorkspaceLeaf): Promise<void> {
    this.requireInteractive();
    await this.activeLeaf.session?.save();
    this.setActiveLeaf(leaf);
  }

  async openInLeaf(leaf: WorkspaceLeaf, file: TFile, active = true, automatic = false, current?: NavigationOwnerGuard): Promise<void> {
    this.requireInteractive();
    if (current && !current()) { throw new Error("This startup navigation belongs to an inactive owner."); }
    if (file.vault !== this.app.vault || this.app.vault.getAbstractFileByPath(file.path) !== file) {
      throw new Error("Only files in the current vault can be opened in this workspace.");
    }
    const type = leaf.view instanceof FileView && leaf.view.canAcceptExtension(file.extension) ? leaf.view.getViewType() : this.viewTypeForExtension(file.extension);
    if (!type) {
      throw new Error(`No view is registered for .${file.extension || "(no extension)"} files.`);
    }
    const state = { file: file.path, ...(type === "markdown" && leaf.view instanceof MarkdownView ? { mode: leaf.view.getMode(), source: leaf.view.isSourceMode } : {}) };
    const request = { type, state, active };
    if (automatic) { this.followers.add(request); }
    if (current) { await this.setLeafState(leaf, request, current); }
    else { await leaf.setViewState(request); }
  }

  /** An internal request lease also identifies views created or restored by that request. */
  captureViewRequestOwner(leaf: WorkspaceLeaf): () => boolean {
    const request = this.stateRequests?.get(leaf), initial = leaf.view, opening = this.openingRequestViews?.get(leaf);
    return () => this.stateRequests?.get(leaf) === request && (opening && opening.request === request ? opening.views.has(leaf.view) : leaf.view === initial);
  }

  async loadMarkdownView(view: MarkdownView, file: TFile): Promise<boolean> {
    const opening = this.openingViewGuards?.get(view);
    const oldSession = view.session, oldFile = view.file, oldText = oldSession?.text;
    let oldDocument = oldSession?.document;
    const oldEditorDocument = opening ? view.editor.cm.state.doc : undefined, oldSelection = opening ? view.editor.cm.state.selection : undefined;
    const current = (): void => {
      if (!opening) { return; }
      opening();
      if (view.leaf.view !== view || view.session !== oldSession || view.file !== oldFile || oldSession?.text !== oldText || oldSession?.document !== oldDocument
        || view.editor.cm.state.doc !== oldEditorDocument || view.editor.cm.state.selection !== oldSelection) {
        throw new Error("The startup destination changed while its Markdown document was loading; its current draft was retained.");
      }
    };
    current();
    if (view.session?.document.file.path === file.path) {
      return false;
    }
    const existing = this.sessions.get(file.path);
    const document = existing?.document ?? await this.app.vault.readDocument(file.path);
    current();
    const receipt = await this.saveMarkdownForNavigation(view, opening);
    if (opening && receipt && receipt.previous === oldDocument) { oldDocument = receipt.document; }
    current();
    const session = this.sessions.get(file.path) ?? existing ?? new DocumentSession(this, document);
    view.stashEditorState();
    this.releaseMarkdownView(view);
    this.sessions.set(file.path, session);
    view.session = session;
    view.file = file;
    session.leaves.add(view);
    view.resetLivePreview();
    const editable = !this.app.changingVault && view.getMode() === "source";
    if (!view.restoreEditorState(file.path, session.text, editable)) { view.editor.setDocument(session.text, editable); }
    return true;
  }

  /** Share the ordinary SaveGate acknowledgement with the exact request that saved this source. */
  private async saveMarkdownForNavigation(view: MarkdownView, opening?: OpeningViewGuard): Promise<NavigationSaveReceipt | undefined> {
    if (!opening) { await view.session?.save(); return; }
    opening();
    const session = view.session, file = view.file, document = session?.document, text = session?.text;
    const editor = view.editor, cm = editor.cm, editorDocument = cm.state.doc, selection = cm.state.selection;
    let saved: NavigationSaveReceipt | undefined;
    await session?.save(false, receipt => { saved = receipt; });
    const receipt = saved as NavigationSaveReceipt | undefined;
    if (opening && session && document && receipt && receipt.previous === document && receipt.document === session.document
      && receipt.root === session.originRoot && receipt.text === text && receipt.document.content === text
      && view.leaf.view === view && view.session === session && view.file === file && session.text === text
      && view.editor === editor && editor.cm === cm && cm.state.doc === editorDocument && cm.state.selection === selection) {
      opening({ view, session, receipt, editorDocument, selection });
    }
    opening?.();
    return receipt;
  }

  async setLeafState(leaf: WorkspaceLeaf, state: ViewState, current?: NavigationOwnerGuard): Promise<void> {
    this.requireInteractive();
    validateViewType(state.type);
    const linkTo = state.group;
    if (linkTo !== undefined && (!(linkTo instanceof WorkspaceLeaf) || linkTo === leaf || linkTo.workspace !== this)) { throw new Error("A linked view needs another live leaf in this workspace."); }
    const linkCurrent = linkTo === undefined ? null : this.leafOwner(linkTo);
    const sourceMembership = linkTo === undefined ? null : this.getGroup(linkTo), ownMembership = this.getGroup(leaf);
    const parent = linkTo === undefined ? null : leaf.parent, tree = linkTo === undefined ? null : leaf.getRoot();
    const snapshot = { type: state.type, state: copyViewData(state.state), active: state.active, pinned: state.pinned };
    const requests = this.stateRequests ??= new WeakMap<WorkspaceLeaf, symbol>(), request = Symbol();
    requests.set(leaf, request);
    const openingViews = current ? new Set([leaf.view]) : undefined;
    if (openingViews) { (this.openingRequestViews ??= new WeakMap()).set(leaf, { request, views: openingViews }); }
    const opening: OpeningViewGuard | undefined = current ? (transition): void => {
      if (!current(request, transition) || requests.get(leaf) !== request) { throw new Error("The startup navigation owner or its latest view request changed."); }
    } : undefined;
    opening?.();
    const root = this.app.vault.rootPath;
    const requireFile = this.fileViewTypes.has(snapshot.type) || [...this.extensions.values()].some(binding => binding.type === snapshot.type);
    const file = requireFile && typeof snapshot.state.file === "string" ? this.app.vault.getFileByPath(snapshot.state.file) : null;
    let before: string | null = null, changedPath: string | null = null;
    // A newer navigation in the same group supersedes any older one still loading.
    const sourceGroup = linkTo !== undefined || this.followers.has(state) ? null : this.getGroup(leaf);
    const fence = sourceGroup ? { group: sourceGroup, root, links: this.groupLinks, token: Symbol() } : null;
    const activation = snapshot.active === undefined || snapshot.active === true ? Symbol() : undefined;
    if (activation) { this.activationRequest = activation; }
    await leaf.run(async () => {
      opening?.();
      if (this.app.vault.rootPath !== root || file && this.app.vault.getFileByPath(file.path) !== file) {
        throw new Error("The selected vault or requested file changed before its view could open.");
      }
      linkCurrent?.();
      if (linkTo !== undefined && requests.get(leaf) !== request) { throw new Error("A newer view request superseded this linked view."); }
      before = leaf.view instanceof FileView ? leaf.view.file?.path ?? null : null;
      const previousIntent = fence ? this.linkIntent.get(fence.group) : undefined;
      // Mode/selection requests for the same file must not revoke a follower's pending read.
      if (fence && snapshot.state.file !== before && this.getGroup(leaf) === fence.group && this.groupLinks === fence.links) {
        this.linkIntent.set(fence.group, fence.token);
      }
      await this.applyLeafState(leaf, snapshot, false, true, undefined, requireFile, activation, opening, openingViews);
      if (linkTo !== undefined) {
        linkCurrent!();
        if (leaf.parent !== parent || leaf.getRoot() !== tree || !this.canUseLeaf(leaf)
          || requests.get(leaf) !== request
          || this.getGroup(linkTo) !== sourceMembership || this.getGroup(leaf) !== ownMembership) { throw new Error("The linked group changed while loading its view."); }
        leaf.setGroupMember(linkTo);
      }
      const after = leaf.view instanceof FileView ? leaf.view.file?.path ?? null : null;
      if (after && after !== before) {
        changedPath = after;
        if (fence && this.linkIntent.get(fence.group) === previousIntent && this.getGroup(leaf) === fence.group && this.groupLinks === fence.links) {
          this.linkIntent.set(fence.group, fence.token);
        }
      }
    });
    if (changedPath && fence) { await this.followLinked(leaf, changedPath, fence); }
  }

  getGroup(leaf: WorkspaceLeaf): string | null { return this.groupLinks?.get(leaf.id) ?? null; }

  getGroupLeaves(group: string): WorkspaceLeaf[] {
    const live = this.leaves();
    return groupMembers(this.groupLinks, group).flatMap(id => live.find(leaf => leaf.id === id) ?? []);
  }

  /** Put a live leaf in a group, or remove it with null. Link membership never moves or reloads the leaf. */
  setGroup(leaf: WorkspaceLeaf, group: string | null): void {
    this.requireInteractive();
    if (!this.leaves().includes(leaf)) { throw new Error("Only a live workspace leaf can join a linked group."); }
    if (group !== null && !GROUP_ID.test(group)) { throw new Error("A linked group needs an identifier of 1 to 64 letters, digits, hyphens or underscores."); }
    const previous = this.groupLinks.get(leaf.id);
    if ((previous ?? null) === group) { return; }
    retireLeafMenuIntent(leaf);
    leaf.setPinned(leaf.pinned || Boolean(group && this.getGroupLeaves(group).some(member => member.pinned)));
    if (previous) { this.linkIntent.set(previous, Symbol()); }
    if (group) { this.linkIntent.set(group, Symbol()); }
    if (group === null) { this.groupLinks.delete(leaf.id); } else { this.groupLinks.set(leaf.id, group); }
    leaf.trigger("group-change", group);
    this.refreshGroups();
    this.layoutChanged();
  }

  /** Join the target's group without merging or redirecting its other members. */
  setGroupMember(source: WorkspaceLeaf, target: WorkspaceLeaf | null): void {
    this.requireInteractive();
    if (!this.canUseLeaf(source) || target !== null && !this.canUseLeaf(target)) { throw new Error("Link live tabs after workspace operations finish."); }
    if (target === source) { return; }
    if (target === null) { source.setGroup(null); return; }
    let group = target.getGroup();
    if (!group) { group = newGroupId(); target.setGroup(group); }
    source.setGroup(group);
  }

  onStartLink(source: WorkspaceLeaf): void {
    this.requireInteractive();
    this.cancelLinkSelection?.(); this.cancelLinkSelection = undefined;
    if (!(source.view instanceof ItemView)) { throw new Error("Choose an item view to link its tab."); }
    const requireCurrent = this.leafOwner(source), membership = source.getGroup();
    const requireSource = (): void => {
      requireCurrent();
      if (source.getGroup() !== membership) { throw new Error("The source tab's group changed."); }
    };
    this.cancelLinkSelection = selectLinkedPane(this, source, requireSource,
      target => this.canUseLeaf(target) && target.view instanceof ItemView,
      target => source.setGroupMember(target));
  }

  /** Link leaves into one group, reusing the first existing group so members of other groups are not stolen. */
  linkLeaves(leaves: readonly WorkspaceLeaf[]): string {
    if (leaves.length < 2) { throw new Error("Link at least two tabs."); }
    const group = leaves.map(leaf => this.getGroup(leaf)).find(Boolean) ?? newGroupId();
    for (const leaf of leaves) { this.setGroup(leaf, group); }
    return group;
  }

  refreshGroups(): void {
    if (!this.groupLinks) { return; }
    for (const leaf of this.leaves()) {
      const group = this.getGroup(leaf);
      for (const element of [leaf.tabHeaderEl, leaf.containerEl]) {
        if (group) { element.dataset.linkedGroup = group; } else { delete element.dataset.linkedGroup; }
      }
      leaf.tabHeaderEl.classList.toggle("is-linked", Boolean(group));
    }
  }

  /** Follow one leaf's navigation in its group; each follower is planned first and fails independently. */
  private async followLinked(source: WorkspaceLeaf, path: string, fence: { group: string; root: string | null; links: Map<string, string>; token: symbol }): Promise<void> {
    const { group } = fence;
    // Stale once the vault, link table, source membership or a newer intent for this group has changed.
    const current = (): boolean => !this.restoring && !this.changingLayout && !this.app.changingVault && this.app.vault.rootPath === fence.root
      && this.groupLinks === fence.links && this.linkIntent.get(group) === fence.token && this.getGroup(source) === group && this.leaves().includes(source);
    if (!current()) { return; }
    const file = this.app.vault.getFileByPath(path);
    if (!file) { return; }
    const leaves = this.getGroupLeaves(group);
    const members: GroupMember[] = leaves.map(leaf => ({
      id: leaf.id, pinned: leaf.pinned, busy: leaf !== source && leaf.isBusy, deferred: leaf.isDeferred,
      follow: typeof (leaf.view as { onLinkedNavigation?: unknown }).onLinkedNavigation === "function" ? "hook"
        : leaf.view instanceof FileView || leaf.view instanceof EmptyView ? "file" : "none",
    }));
    const plan = planLinkedNavigation(source.id, members);
    const result: LinkedResult = { group, source: source.id, path, navigated: [], notified: [], skipped: plan.skipped, failed: [] };
    const byId = new Map(leaves.map(leaf => [leaf.id, leaf]));
    for (const id of [...plan.navigate, ...plan.hook]) {
      const follower = byId.get(id)!;
      if (!current() || this.getGroup(follower) !== group || !this.leaves().includes(follower)) { return; }
      try {
        if (plan.hook.includes(id)) {
          await (follower.view as unknown as { onLinkedNavigation(source: WorkspaceLeaf, file: TFile, current: () => boolean): unknown }).onLinkedNavigation(source, file, current);
          if (!current()) { return; }
          result.notified.push(id);
        } else {
          await this.openInLeaf(follower, file, false, true);
          result.navigated.push(id);
        }
      } catch (error) {
        if (!current()) { reportError(error); return; }
        result.failed.push({ id, message: error instanceof Error ? error.message : String(error) });
        reportError(error);
      }
    }
    if (!current()) { return; }
    this.lastLinkedNavigation = result;
    this.trigger("linked-navigation", result);
    if (result.failed.length) { new Notice(`${result.failed.length} linked tab${result.failed.length === 1 ? "" : "s"} could not follow to ${file.basename}: ${result.failed[0].message}`, 8000); }
  }


  private async applyLeafState(leaf: WorkspaceLeaf, state: ViewState, allowUnavailable = false, history = true, unavailableReason?: string, requireFile = false, activation?: symbol, opening?: OpeningViewGuard, openingViews?: Set<View>): Promise<void> {
    opening?.();
    const openingRoot = opening ? this.app.vault.getRoot() : null;
    if (!this.leaves().includes(leaf)) {
      throw new Error("Cannot change a leaf outside this workspace.");
    }
    validateViewType(state.type);
    if (state.active !== undefined && typeof state.active !== "boolean" || state.pinned !== undefined && typeof state.pinned !== "boolean") {
      throw new Error("A view's active and pinned flags must be Boolean.");
    }
    if (state.active !== false && !activation) {
      activation = Symbol();
      this.activationRequest = activation;
    }
    const data = copyViewData(state.state);
    if (state.type === "markdown" && !unavailableReason) {
      const file = typeof data.file === "string" ? this.app.vault.getAbstractFileByPath(data.file) : null;
      if (!(file instanceof TFile) || file.extension.toLowerCase() !== "md" || data.mode != null && data.mode !== "source" && data.mode !== "preview") {
        throw new Error("A Markdown view needs an existing Markdown file and a source or preview mode.");
      }
      if (data.source != null && typeof data.source !== "boolean") { throw new Error("A Markdown view's source flag must be Boolean."); }
    } else if (state.type === "empty" && (data.file != null || data.mode != null && data.mode !== "source")) {
      throw new Error("An empty view cannot contain a file or a reading view.");
    }
    const previous = leaf.view;
    const previousState = leaf.getViewState();
    const previousEphemeral = previous.getEphemeralState();
    const previousPresentation = capturePresentation(previous);
    const result: ViewStateResult = { history: false };
    const replace = Boolean(unavailableReason) || !previous._loaded || previous instanceof UnavailableView || previous.getViewType() !== state.type;
    this.changingViews++;
    try {
      if (previous._loaded && (replace || !(previous instanceof MarkdownView) || state.type !== "markdown" || data.file !== previous.file?.path)) {
        if (previous instanceof MarkdownView) { await this.saveMarkdownForNavigation(previous, opening); }
        else { await leaf.session?.save(); }
        opening?.();
      }
      if (previous._loaded && previous instanceof TextFileView && !(previous instanceof MarkdownView) && previous.file) {
        await previous.save();
        opening?.();
      }
      if (replace) {
        let next: View | undefined;
        try {
          await previous.prepareClose();
          opening?.();
          if (unavailableReason) {
            next = new UnavailableView(leaf, { type: state.type, state: data }, unavailableReason);
          } else if (state.type === "markdown") {
            next = new MarkdownView(leaf);
          } else if (state.type === "empty") {
            next = new EmptyView(leaf);
          } else {
            const registration = this.viewCreators.get(state.type);
            if (registration) {
              next = registration.create(leaf);
            } else if (allowUnavailable) {
              next = new UnavailableView(leaf, { type: state.type, state: data }, `No enabled plugin has registered the ${state.type} view.`);
            } else {
              throw new Error(`No enabled plugin has registered the ${state.type} view.`);
            }
          }
          if (!(next instanceof View) || next.leaf !== leaf || next === previous || !(next instanceof UnavailableView) && next.getViewType() !== state.type) {
            throw new Error(`The ${state.type} creator must return a new shared View of that type for the requested leaf.`);
          }
          if (requireFile && !(next instanceof FileView)) {
            throw new Error(`The registered ${state.type} view does not extend FileView.`);
          }
          if (next instanceof FileView) { this.fileViewTypes.add(next.getViewType()); }
          leaf.view = next;
          openingViews?.add(next);
          leaf.mountView();
          await next.openView();
          opening?.();
          if (!(next instanceof UnavailableView)) {
            if (opening) { await this.setOpeningViewState(next, data, result, opening); }
            else { await next.setState(data, result); }
          }
          copyViewData(next.getState());
          leaf.updateHeader();
          await previous.closeView();
          opening?.();
        } catch (error) {
          if (next instanceof View && next !== previous && next.leaf === leaf) {
            try {
              await next.closeView();
            } catch (cleanupError) {
              await next.unloadAndWait();
              next.containerEl.remove();
              error = new AggregateError([error, cleanupError], "The view could not open and its close hook also failed.");
            }
          }
          previous.cancelPreparedClose();
          try {
            if (opening && (leaf.view !== next || this.app.vault.getRoot() !== openingRoot || !this.leaves().includes(leaf))) {
              // A newer owner replaced the offered view while its load yielded.
              // Cleaning our own abandoned view must not replace that new owner.
            } else if (previous._loaded) {
              leaf.view = previous;
              openingViews?.add(previous);
              leaf.mountView();
              leaf.updateHeader();
            } else {
              await this.restoreClosedView(leaf, previousState, previousEphemeral);
              openingViews?.add(leaf.view);
            }
          } catch (restoreError) {
            throw new AggregateError([error, restoreError], "The view transition failed after teardown and its previous saved state could not be restored.");
          }
          throw error;
        }
      } else {
        if (requireFile && !(previous instanceof FileView)) {
          throw new Error(`The registered ${state.type} view does not extend FileView.`);
        }
        if (opening) { await this.setOpeningViewState(previous, data, result, opening); }
        else { await previous.setState(data, result); }
        copyViewData(previous.getState());
      }
      if (state.pinned !== undefined) {
        leaf.pinned = state.pinned;
      }
      leaf.updateHeader();
      // Replacing a view does not necessarily render the tree again. Its DOM may
      // already live in a popup while its new document-bound resources do not.
      if (replace) { leaf.syncDocument(); }
      if (history && (replace || result.history || leaf.historyIndex < 0)) {
        const outgoing = captureEntry(previousState.type, previousState.state, previousEphemeral, historyIssue, previousPresentation);
        const current = leaf.getViewState();
        leaf.historyIndex = recordNavigation(leaf.history, leaf.historyIndex, outgoing, captureEntry(current.type, current.state, undefined, historyIssue, capturePresentation(leaf.view)));
        leaf.updateHeader();
      }
      if (state.active !== false && this.activationRequest === activation) {
        this.setActiveLeaf(leaf);
      }
      if (leaf.view instanceof FileView && leaf.view.file) {
        if (leaf === this.activeLeaf || this.lastFile === null) {
          this.lastFile = leaf.view.file.path;
        }
      }
      this.notifyActiveFile();
    } finally {
      this.changingViews--;
      this.layoutChanged();
      this.notifyEditor();
    }
    await this.app.notifyEditor();
    await this.app.pluginsChanged();
  }

  private async setOpeningViewState(view: View, data: Record<string, unknown>, result: ViewStateResult, opening?: OpeningViewGuard): Promise<void> {
    if (!opening) { await view.setState(data, result); return; }
    opening();
    const guards = this.openingViewGuards ??= new WeakMap(), previous = guards.get(view);
    guards.set(view, opening);
    try { await view.setState(data, result); opening(); }
    finally { if (guards.get(view) === opening) { if (previous) { guards.set(view, previous); } else { guards.delete(view); } } }
  }

  handleLinkContextMenu(menu: Menu, linktext: string, sourcePath: string, leaf?: WorkspaceLeaf): boolean {
    return appendInternalLinkContextMenu(this, menu, linktext, sourcePath, leaf);
  }

  handleExternalLinkContextMenu(menu: Menu, url: string): boolean {
    return appendExternalLinkContextMenu(this, menu, url);
  }

  async openLinkText(linktext: string, sourcePath: string, mode: PaneType = false, options: { active?: boolean } = {}): Promise<void> {
    if (options.active !== undefined && typeof options.active !== "boolean") { throw new Error("A link's active option must be Boolean."); }
    const reference = linktext.replace(/^\[\[|\]\]$/g, "").split(/(?<!\\)\|/)[0];
    const target = parseLinktext(reference);
    let file = resolveLink(this.app.vault.getFiles(), reference, sourcePath)?.file;
    if (!file) {
      if (target.subpath) { throw new Error(`The linked file does not exist: ${linktext}`); }
      file = await this.app.fileManager.createLinkedNote(target.path, sourcePath);
    }
    this.app.metadataCache.updateOpenDocuments();
    const mediaKind = mediaSubpathKind(file.extension);
    if (mediaKind && target.subpath) { (mediaKind === "pdf" ? parsePdfSubpath : parseVideoSubpath)(target.subpath); }
    const cache = this.app.metadataCache.getFileCache(file);
    const position = target.subpath && cache && !mediaKind ? resolveSubpath(cache, target.subpath) : null;
    if (target.subpath && !position && !mediaKind) {
      throw new Error(`The linked heading or block does not exist: ${linktext}`);
    }
    const leaf = this.getLeaf(mode);
    const focus = options.active ?? leaf === this.activeLeaf;
    await leaf.openFile(file, options);
    if (mediaKind && target.subpath) { leaf.view.setEphemeralState({ subpath: target.subpath }); }
    if (position && leaf.view instanceof MarkdownView) { leaf.view.revealLine(position.start.line, focus); }
  }

  private historyTargetExists(entry: NavigationEntry): boolean {
    const file = entry.state?.file;
    const isFileView = this.fileViewTypes.has(entry.type) || [...this.extensions.values()].some(binding => binding.type === entry.type);
    return !isFileView || typeof file !== "string" || this.app.vault.getFileByPath(file) !== null;
  }

  canNavigate(leaf: WorkspaceLeaf, direction: -1 | 1): boolean {
    if (this.app.changingVault || this.changingLayout || this.changingFiles) { return false; }
    return stepHistory(leaf.history, leaf.historyIndex, direction, entry => this.historyTargetExists(entry)).target >= 0;
  }

  canNavigateToHistory(leaf: WorkspaceLeaf, index: number): boolean {
    return !this.app.changingVault && !this.changingLayout && !this.changingFiles && Number.isInteger(index)
      && index >= 0 && index < leaf.history.length && index !== leaf.historyIndex && this.historyTargetExists(leaf.history[index]);
  }

  /** Jump once to an explicitly selected entry; intermediate views are never opened. */
  navigateToHistory(leaf: WorkspaceLeaf, index: number, current: () => boolean, mode: PaneType = false): Promise<void> {
    if (mode) { return this.openHistoryCopy(leaf, index, mode, current).then(() => {}); }
    return this.navigateHistory(leaf, index < leaf.historyIndex ? -1 : 1, { index, entry: leaf.history[index], current });
  }

  navigate(leaf: WorkspaceLeaf, direction: -1 | 1, mode: PaneType = false, current?: () => boolean): Promise<void> {
    if (!mode) { return this.navigateHistory(leaf, direction); }
    const target = stepHistory(leaf.history, leaf.historyIndex, direction, entry => this.historyTargetExists(entry)).target;
    return target < 0 ? Promise.resolve() : this.navigateToHistory(leaf, target, current ?? historyMenuOwner(leaf), mode);
  }

  /** Reserve a requested window during user activation, then load one detached history branch. */
  private async openHistoryCopy(source: WorkspaceLeaf, index: number, mode: PaneType, current: () => boolean): Promise<WorkspaceLeaf> {
    this.requireInteractive();
    if (this.app.workspace !== this || source.workspace !== this || !this.canUseLeaf(source)
      || ![true, "tab", "split", "window"].includes(mode) || !current() || !this.canNavigateToHistory(source, index)) {
      throw new Error("This pane or its history changed. Reopen its history controls.");
    }
    const stable = historyMenuOwner(source, false), app = this.app, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter;
    const sourceProvider = this.viewCreators.get(source.view.getViewType()), originalIndex = source.historyIndex;
    const history = structuredClone(source.history), entry = history[index], live = source.getViewState();
    history[originalIndex] = refreshEntry(history[originalIndex], captureEntry(live.type, live.state, source.view.getEphemeralState(), historyIssue, capturePresentation(source.view)));
    const provider = this.viewCreators.get(entry.type), builtin = entry.type === "markdown" || entry.type === "empty";
    const requireFile = this.fileViewTypes.has(entry.type) || [...this.extensions.values()].some(binding => binding.type === entry.type);
    const file = requireFile && typeof entry.state?.file === "string" ? vault.getFileByPath(entry.state.file) : null;
    const requireSource = (): void => {
      if (!stable() || this.viewCreators.get(source.view.getViewType()) !== sourceProvider || !builtin && (!provider || provider.closing || this.viewCreators.get(entry.type) !== provider)
        || requireFile && (!file || vault.getFileByPath(file.path) !== file)) {
        throw new Error("The history pane, target or view provider changed before it could open.");
      }
    };
    requireSource();
    if (mode === "window") {
      const refusal = source.view.windowMoveRefusal();
      if (refusal) { throw new Error(refusal); }
    }
    requireSource();
    // Window creation must precede the first await so genuine browser user activation survives.
    const active = this.activeLeaf;
    const created = mode === "window" ? this.getLeaf("window") : mode === "split" ? this.createLeafBySplit(source) : this.createTab(source.parent);
    if (this.activeLeaf === created && this.leaves().includes(active)) { this.setActiveLeaf(active, { focus: false }); }
    const parent = created.parent, tree = created.getRoot(), initial = created.view, document = initial.containerEl.ownerDocument;
    const request = this.stateRequests?.get(created), group = this.getGroup(created), activation = Symbol();
    this.activationRequest = activation;
    let loaded: View | null = null;
    const destinationCurrent = (): boolean => app.workspace === this && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
      && this.getLeafById(created.id) === created && created.parent === parent && created.getRoot() === tree && !this.closingLeaves?.has(created)
      && this.stateRequests?.get(created) === request && created.pinned === false && this.getGroup(created) === group
      && created.view.containerEl.ownerDocument === document && created.view.containerEl.isConnected && !created.session?.dirty
      && !(created.view instanceof TextFileView && created.view.hasUnsavedChanges);
    try {
      await source.run(async () => {
        requireSource();
        await source.session?.save();
        requireSource();
        if (source.view instanceof TextFileView && !(source.view instanceof MarkdownView) && source.view.file) {
          await source.view.save(); requireSource();
        }
        await created.run(async () => {
          requireSource();
          if (!destinationCurrent() || created.view !== initial) { throw new Error("The new history pane changed before it could load."); }
          await this.applyLeafState(created, { type: entry.type, state: entry.state, active: false, pinned: false }, false, false, undefined, requireFile, activation);
          loaded = created.view;
          requireSource();
          if (!destinationCurrent() || !this.canUseLeaf(created) || created.view.getViewType() !== entry.type
            || requireFile && (!(created.view instanceof FileView) || created.view.file !== file)) { throw new Error("The new history pane or target changed while loading."); }
          if (entry.eState) { created.view.setEphemeralState(structuredClone(entry.eState)); }
          requireSource();
          if (!destinationCurrent() || created.view !== loaded) { throw new Error("The new history pane changed while restoring its location."); }
          created.history.splice(0, created.history.length, ...history); created.historyIndex = index; created.updateHeader();
          if (this.activationRequest === activation) { this.setActiveLeaf(created); }
          await this.requestSaveLayout();
        });
      });
      return created;
    } catch (error) {
      // A newer state request, pin/group change or dirty editor belongs to the user.
      if (destinationCurrent() && !created.isBusy && !created.session?.dirty
        && (created.view === initial || created.view === loaded || created.view instanceof EmptyView)) {
        try { await this.closeLeaf(created); }
        catch (cleanupError) { throw new AggregateError([error, cleanupError], "The history destination failed and its clean pane could not close."); }
      }
      throw error;
    }
  }

  private async navigateHistory(leaf: WorkspaceLeaf, direction: -1 | 1, selection?: { index: number; entry: NavigationEntry | undefined; current(): boolean }): Promise<void> {
    this.requireInteractive();
    const root = this.app.vault.rootPath;
    const group = this.getGroup(leaf);
    const fence = group ? { group, root, links: this.groupLinks, token: Symbol() } : null;
    let changedPath: string | null = null;
    const activation = Symbol();
    this.activationRequest = activation;
    await leaf.run(async () => {
      if (selection && (!selection.current() || !this.canNavigateToHistory(leaf, selection.index) || leaf.history[selection.index] !== selection.entry)) {
        throw new Error("This pane or its history changed. Reopen its history menu.");
      }
      if (!this.leaves().includes(leaf) || leaf.historyIndex < 0) { return; }
      if (this.app.vault.rootPath !== root || this.app.changingVault) { throw new Error("The vault changed before the navigation could start."); }
      const step = selection ? { target: selection.index, dropped: [] as number[] } : stepHistory(leaf.history, leaf.historyIndex, direction, entry => this.historyTargetExists(entry));
      // Entries whose file was deleted or renamed away are refused and removed so Back/Forward never stalls on them.
      const [index, target] = step.dropped.length ? pruneEntries(leaf.history, step.dropped, leaf.historyIndex, step.target) : [leaf.historyIndex, step.target];
      leaf.historyIndex = index;
      if (target < 0) {
        leaf.updateHeader();
        if (step.dropped.length) { await this.requestSaveLayout(); }
        return;
      }
      const current = leaf.getViewState();
      const before = leaf.view instanceof FileView ? leaf.view.file?.path ?? null : null;
      const outgoing = captureEntry(current.type, current.state, leaf.view.getEphemeralState(), historyIssue, capturePresentation(leaf.view));
      leaf.history[index] = refreshEntry(leaf.history[index], outgoing);
      const entry = leaf.history[target];
      const previousIntent = fence ? this.linkIntent.get(fence.group) : undefined;
      if (fence && entry.state?.file !== before && this.getGroup(leaf) === fence.group && this.groupLinks === fence.links) {
        this.linkIntent.set(fence.group, fence.token);
      }
      await this.applyLeafState(leaf, { type: entry.type, state: entry.state }, false, false, undefined, false, activation);
      if (this.app.vault.rootPath !== root) { throw new Error("The vault changed while navigating. The new vault's history was not changed."); }
      leaf.historyIndex = target;
      if (entry.eState) {
        try { leaf.view.setEphemeralState(entry.eState); }
        catch (error) { reportError(error); }
      }
      leaf.updateHeader();
      await this.requestSaveLayout();
      const after = leaf.view instanceof FileView ? leaf.view.file?.path ?? null : null;
      if (after && after !== before) {
        changedPath = after;
        if (fence && this.linkIntent.get(fence.group) === previousIntent && this.getGroup(leaf) === fence.group && this.groupLinks === fence.links) {
          this.linkIntent.set(fence.group, fence.token);
        }
      }
    });
    if (changedPath && fence) { await this.followLinked(leaf, changedPath, fence); }
  }

  /** Called when a view's cursor or scroll position moved, so a restart restores the latest location. */
  locationChanged(): void {
    if (this.locationTimer !== null) { window.clearTimeout(this.locationTimer); }
    const root = this.app.vault.rootPath;
    this.locationTimer = window.setTimeout(() => {
      this.locationTimer = null;
      if (this.restoring || this.changingViews || this.app.changingVault || this.app.vault.rootPath !== root) { return; }
      this.requestSaveLayout().catch(reportError);
    }, 1000);
  }

  private serializeHistories(): Record<string, unknown> {
    const leaves = this.leaves().map(leaf => {
      const live = leaf.getViewState();
      const current = leaf.history[leaf.historyIndex];
      if (leaf.view instanceof UnavailableView || !this.historyTargetExists(live) || current && !sameLocation(current, live)) {
        return { id: leaf.id, history: leaf.history, historyIndex: leaf.historyIndex };
      }
      const entry = captureEntry(live.type, live.state, leaf.view.getEphemeralState(), historyIssue, capturePresentation(leaf.view));
      if (!current) { return live.type === "empty" ? { id: leaf.id, history: [], historyIndex: -1 } : { id: leaf.id, history: [entry], historyIndex: 0 }; }
      const history = leaf.history.slice();
      history[leaf.historyIndex] = refreshEntry(current, entry);
      return { id: leaf.id, history, historyIndex: leaf.historyIndex };
    });
    return serializeHistory(leaves, this.savedHistory);
  }

  /** Reattaches saved histories to restored leaves, refusing any whose current entry no longer matches the leaf. */
  private hydrateHistories(): void {
    for (const leaf of this.leaves()) {
      const saved = this.savedHistory.leaves.get(leaf.id);
      if (!saved) { continue; }
      const dropped = saved.entries.flatMap((entry, index) => this.historyTargetExists(entry) ? [] : [index]);
      const [index] = pruneEntries(saved.entries, dropped, saved.index);
      const live = leaf.getViewState();
      const entry = saved.entries[index];
      if (dropped.includes(saved.index) || !entry || !sameLocation(entry, live)) { continue; }
      leaf.history.splice(0, leaf.history.length, ...saved.entries);
      leaf.historyIndex = index;
      if (entry.eState && !(leaf.view instanceof UnavailableView)) {
        try { leaf.view.setEphemeralState(entry.eState); }
        catch (error) { reportError(error); }
      }
      leaf.updateHeader();
    }
  }

  async clearLeaf(leaf: WorkspaceLeaf): Promise<void> {
    this.requireInteractive();
    await leaf.run(() => this.applyLeafState(leaf, { type: "empty", active: false }));
  }

  private async restoreClosedView(leaf: WorkspaceLeaf, state: ViewState, ephemeral: Record<string, unknown>): Promise<void> {
    leaf.view = new EmptyView(leaf);
    leaf.mountView();
    await leaf.view.openView();
    await this.applyLeafState(leaf, { ...state, active: false }, true, false);
    leaf.view.setEphemeralState(ephemeral);
  }

  async closeLeaf(leaf: WorkspaceLeaf, beforeClose?: () => void): Promise<void> {
    const closing = this.closingLeaves ??= new Map<WorkspaceLeaf, number>();
    closing.set(leaf, (closing.get(leaf) ?? 0) + 1);
    try {
      await leaf.run(async () => {
        if (!this.leaves().includes(leaf)) {
          return;
        }
        beforeClose?.();
        await leaf.session?.save();
        beforeClose?.();
        const group = leaf.parent;
        const rootBefore = leaf.getRoot();
        let index = group.children.indexOf(leaf);
        const previous = leaf.view;
        const recentFile = leaf === this.activeLeaf && previous instanceof FileView && previous.navigation ? previous.file : null;
        const state = leaf.getViewState();
        const ephemeral = previous.getEphemeralState();
        if (beforeClose) {
          try { await previous.prepareClose(); beforeClose(); }
          catch (error) { previous.cancelPreparedClose(); throw error; }
        }
        // A closed view has no file until the leaf leaves the tree; a concurrent layout save must not serialize that pathless Markdown leaf.
        this.changingViews++;
        try {
          try { await previous.closeView(); }
          catch (error) {
            previous.cancelPreparedClose();
            if (!previous._loaded) {
              try { await this.restoreClosedView(leaf, state, ephemeral); }
              catch (restoreError) { throw new AggregateError([error, restoreError], "The pane could not close and its previous saved state could not be restored."); }
            }
            throw error;
          }
          const current = group.children.indexOf(leaf);
          if (current >= 0) { group.children.splice(current, 1); }
          index = current >= 0 ? current : Math.min(index, group.children.length);
        } finally { this.changingViews--; }
        const recent = this.recentLeaves.indexOf(leaf);
        if (recent >= 0) {
          this.recentLeaves.splice(recent, 1);
        }
        if (!group.children.length) {
          if (leaf.getRoot() === this.rootSplit && this.groups(this.rootSplit).length === 1) {
            group.children.push(new WorkspaceLeaf(this, group));
          } else {
            const split = group.parent;
            split.children.splice(split.children.indexOf(group), 1);
            this.compact(split);
          }
        }
        group.currentTab = Math.max(0, Math.min(group.currentTab, group.children.length - 1));
        this.groupLinks?.delete(leaf.id);
        if (rootBefore instanceof WorkspaceWindow && !this.groups(rootBefore).length) { this.disposeWindow(rootBefore); }
        if (this.activeLeaf === leaf) {
          this.activeLeaf = group.children[Math.min(index, group.children.length - 1)] ?? this.getMostRecentLeaf() ?? this.leaves()[0];
        }
        // Recording history persists the layout, so repair its selection first.
        if (recentFile && this.canRecordRecentFiles() && this.app.vault.getFileByPath(recentFile.path) === recentFile) { this.addRecentFile(recentFile); }
        this.render();
        this.setActiveLeaf(this.activeLeaf);
        this.trigger("active-leaf-change", this.activeLeaf);
        this.notifyActiveFile();
        this.layoutChanged();
        await this.app.notifyEditor();
        await this.app.pluginsChanged();
      });
    } finally {
      const requests = closing.get(leaf)!;
      if (requests > 1) { closing.set(leaf, requests - 1); } else { closing.delete(leaf); }
    }
  }

  private compact(split: WorkspaceSplit): void {
    if (split.parent && !split.children.length) {
      const parent = split.parent;
      parent.children.splice(parent.children.indexOf(split), 1);
      this.compact(parent);
    } else if (split.parent && split.children.length === 1) {
      const child = split.children[0];
      child.dimension = split.dimension;
      child.parent = split.parent;
      split.parent.children.splice(split.parent.children.indexOf(split), 1, child);
      this.compact(split.parent);
    } else if (!split.parent && split.children.length === 1 && split.children[0] instanceof WorkspaceSplit) {
      const child = split.children[0];
      split.direction = child.direction;
      split.children.splice(0, 1, ...child.children);
      split.children.forEach(entry => { entry.parent = split; });
    }
    if ((!split.parent || split.parent.children.includes(split)) && split.children.some(child => child.dimension !== undefined)) {
      const dimensions = paneDimensions(split.children);
      split.children.forEach((child, index) => { child.dimension = dimensions[index]; });
    }
  }

  releaseMarkdownView(view: MarkdownView): void {
    const session = view.session;
    session?.leaves.delete(view);
    if (session && !session.leaves.size && !session.dirty && !session.isSaving) {
      this.app.markdownAutosave?.cancel(session);
      this.sessions.delete(session.document.file.path);
    }
    view.session = null;
    view.file = null;
  }

  async saveAll(): Promise<void> {
    for (const session of this.sessions.values()) {
      await session.save();
    }
    for (const leaf of this.leaves()) {
      if (leaf.view instanceof TextFileView && !(leaf.view instanceof MarkdownView) && leaf.view.file) {
        if (!leaf.view.isReadOnly) { await leaf.view.save(); }
      }
    }
    await this.app.notifyEditor();
  }

  get hasUnsavedChanges(): boolean {
    return [...this.sessions.values()].some(session => session.dirty || session.isSaving)
      || this.leaves().some(leaf => leaf.view instanceof TextFileView && !leaf.view.isReadOnly && (leaf.view.hasUnsavedChanges || leaf.view.isSaving));
  }

  async whenIdle(): Promise<void> {
    while (this.tasks.size) {
      await Promise.all([...this.tasks]);
    }
    await this.app.markdownAutosave?.whenIdle();
  }

  async reloadCurrent(discard = true): Promise<void> {
    if (this.activeLeaf.view instanceof TextFileView) {
      await this.activeLeaf.view.reload(discard);
      await this.app.notifyEditor();
      return;
    }
    const session = this.activeLeaf.session;
    if (!session) {
      throw new Error("Open a note first.");
    }
    await session.reload(discard);
    await this.app.notifyEditor();
  }

  addEditorExtension(id: string, extension: Extension): void {
    const extensions = this.editorExtensions.get(id) ?? [];
    extensions.push(extension);
    this.editorExtensions.set(id, extensions);
    this.leaves().forEach(leaf => {
      if (leaf.view instanceof MarkdownView) {
        leaf.view.editor.addExtension(id, extension);
      }
    });
  }
  removeEditorExtensions(id: string): void {
    this.editorExtensions.delete(id);
    this.leaves().forEach(leaf => {
      if (leaf.view instanceof MarkdownView) {
        leaf.view.editor.removeExtensions(id);
      }
    });
  }

  updateOptions(): void {
    for (const leaf of this.leaves()) {
      if (leaf.view instanceof MarkdownView) { leaf.view.editor.updateOptions(); }
    }
  }

  getLayout(options: { history?: boolean } = {}): WorkspaceLayout {
    const windows = this.windows ?? [];
    const payload: { windows: WindowState[]; active: string | null } = windows.length ? this.windowPayload() : { windows: [], active: null };
    const reconciled = reconcilePending(this.rootSplit.serialize(), this.pendingWindows ?? []);
    payload.windows.push(...reconciled.windows);
    const live = new Set(this.leaves().map(leaf => leaf.id));
    const groups = serializeGroups(this.groupLinks ?? new Map(), live, this.groupExtras ?? {});
    const hasGroups = Object.keys((groups.links as object) ?? {}).length > 0 || Object.keys(this.groupExtras ?? {}).length > 0;
    const hasWindows = payload.windows.length > 0 || payload.active !== null || Object.keys(this.windowExtras ?? {}).length > 0 || (this.windowRejected ?? []).length > 0;
    // The saved active leaf must stay in the main area for older readers; the popout focus is kept in the windows payload.
    const mainIds = collectLeaves(reconciled.main).map(leaf => leaf.id);
    let active = payload.active ? (this.getMostRecentLeaf() ?? this.activeLeaf).id : this.activeLeaf.id;
    if (!mainIds.includes(active)) {
      if (!payload.active && reconciled.windows.some(entry => collectLeaves(entry.root).some(leaf => leaf.id === active))) { payload.active = active; }
      active = mainIds[0] ?? active;
    }
    return {
      version: 1, main: reconciled.main, active,
      left: this.leftSplit.serializeSidebar(),
      right: this.rightSplit.serializeSidebar(),
      views: {
        ...Object.fromEntries(this.viewOptions),
        ...(options.history ? { [HISTORY_VIEW_ID]: this.serializeHistories() } : {}),
        ...(hasGroups ? { [GROUPS_VIEW_ID]: groups } : {}),
        ...(hasWindows ? { [WINDOWS_VIEW_ID]: serializeWindows(payload.windows, payload.active, this.windowExtras ?? {}, this.windowRejected ?? []) } : {}),
        "workspace-navigation": {
          ...this.getViewOptions("workspace-navigation"),
          lastMainLeaf: this.getMostRecentLeaf()?.id ?? null,
          lastFile: this.lastFile,
        },
      },
    };
  }

  getViewOptions(id: string): Record<string, unknown> {
    return structuredClone(this.viewOptions.get(id) ?? {});
  }

  setViewOptions(id: string, values: Record<string, unknown>): void {
    if (id === "workspace-recent-files") { throw new Error("Recent-file history belongs to the automatic workspace, not a view or named profile."); }
    if (id === HISTORY_VIEW_ID) { throw new Error("Navigation history belongs to the automatic workspace, not a view or named profile."); }
    if (id === GROUPS_VIEW_ID || id === WINDOWS_VIEW_ID) { throw new Error("Linked groups and popout windows are managed by the workspace, not by view options."); }
    this.viewOptions.set(id, { ...this.getViewOptions(id), ...structuredClone(values) });
    this.layoutChanged();
  }

  requestSaveLayout(): Promise<void> {
    // Core/plugin cleanup can run after the host selected the next vault.
    // Keep draining existing writes, but never enqueue an old-root snapshot then.
    return this.app.changingVault ? this.layoutWrite : this.writeCurrentLayout();
  }

  private writeCurrentLayout(): Promise<void> {
    if (this.restoring || this.changingViews || this.changingFiles || !this.app.vault.rootPath) {
      return Promise.resolve();
    }
    if (this.restorationFailed) {
      return Promise.reject(new Error("The saved workspace could not be restored. Run 'Reset workspace layout' to replace it; the unreadable layout has been retained."));
    }
    const layout = this.getLayout({ history: true });
    const root = this.app.vault.rootPath;
    if (root !== this.recentFilesRoot) { return Promise.reject(new Error("Recent files belong to a different vault workspace.")); }
    layout.views = { ...layout.views, "workspace-recent-files": { ...copyViewData(this.recentFilesState), paths: this.recentFiles.serialize() } };
    const write = () => writeJson(`/api/workspace?root=${encodeURIComponent(root)}`, layout);
    this.layoutWrite = this.layoutWrite.then(write, write);
    return this.layoutWrite;
  }

  async flushLayout(): Promise<void> {
    await this.whenIdle();
    await this.requestSaveLayout();
  }

  /** The transition owner calls this before asking the host to change vaults. */
  async saveLayoutBeforeVaultChange(): Promise<void> {
    if (!this.app.changingVault) { throw new Error("Prepare a vault change before saving its final layout."); }
    await this.whenIdle();
    await this.layoutWrite;
    await this.writeCurrentLayout();
  }

  async resetLayout(): Promise<void> {
    await this.saveAll();
    this.restorationFailed = false;
    if (this.recentFilesRoot !== this.app.vault.rootPath) {
      this.recentFiles.load();
      this.recentFilesState = {};
      this.recentFilesRoot = this.app.vault.rootPath;
    }
    for (const leaf of this.leaves()) {
      await this.closeLeaf(leaf);
    }
    await this.flushLayout();
  }

  async importObsidianWorkspace(): Promise<void> {
    this.requireInteractive();
    const root = this.app.vault.rootPath;
    if (!root) { throw new Error("Open a vault before importing a workspace."); }
    const source = await readOriginalWorkspace(root), selected = prepareOriginalWorkspace(root, source, this.app.vault.configDir);
    if (!selected.layout) { throw new Error(`This vault has no ${this.app.vault.configDir}/workspace.json to import.`); }
    if (!window.confirm("Save open documents and replace this application's layout with Obsidian's active workspace? The original workspace.json is retained."
      + (selected.warnings.length ? "\n\n" + selected.warnings.join("\n") : ""))) { return; }
    const changed = () => new Error("The vault or original workspace changed after review. No layout was imported; review it again.");
    if (this.app.vault.rootPath !== root) { throw changed(); }
    const current = await readOriginalWorkspace(root);
    if (this.app.vault.rootPath !== root || current.root !== root || current.id !== "workspace" || current.version !== source.version) {
      throw changed();
    }
    await this.changeLayout(selected.layout);
  }

  async checkpointImportedWorkspace(): Promise<void> {
    if (!this.importedWorkspaceRoot || this.app.changingVault) { return; }
    if (this.importedWorkspaceRoot !== this.app.vault.rootPath) { this.importedWorkspaceRoot = null; return; }
    const root = this.importedWorkspaceRoot;
    await this.whenIdle();
    if (this.app.changingVault || this.importedWorkspaceRoot !== root || this.app.vault.rootPath !== root) { return; }
    await this.requestSaveLayout();
    if (this.importedWorkspaceRoot === root) { this.importedWorkspaceRoot = null; }
  }

  private requireInteractive(): void {
    if (this.app.changingVault) {
      throw new Error("The workspace is changing vaults. Wait for it to finish.");
    }
    if (this.changingLayout) {
      throw new Error("The workspace is applying a saved layout. Wait for it to finish.");
    }
    if (this.changingFiles) {
      throw new Error("The workspace is changing vault files. Wait for it to finish.");
    }
    this.paneResize?.cancel();
  }

  canStackTabs(group: WorkspaceTabs): boolean {
    if (!(group instanceof WorkspaceTabs) || group.workspace !== this || !this.app.vault.rootPath || this.app.changingVault || this.app.core.busy || !this.layoutReady
      || this.restoring || this.changingLayout || this.changingFiles || this.changingViews || !this.groups().includes(group) || !group.children.length) { return false; }
    const root = group.getRoot();
    return root !== this.leftSplit && root !== this.rightSplit && group.children.every(leaf => !leaf.isBusy && this.canUseLeaf(leaf));
  }

  setStackedTabs(group: WorkspaceTabs, stacked: boolean): void {
    if (typeof stacked !== "boolean") { throw new Error("The stacked tab preference must be Boolean."); }
    if (!this.canStackTabs(group)) { throw new Error("Stack a live main or popup tab group after workspace operations finish."); }
    if (group.isStacked === stacked) { return; }
    this.requireInteractive();
    this.transact(() => { group.isStacked = stacked; group.render(); });
    this.trigger("resize"); this.layoutChanged();
  }

  private makeLayoutTree(node: SplitLayout | TabsLayout, parent: WorkspaceSplit | null): WorkspaceSplit | WorkspaceTabs {
    if (node.type === "split") {
      const split = new WorkspaceSplit(this, parent, node.direction, node.id);
      if (node.dimension != null) { split.dimension = node.dimension; }
      split.children.push(...node.children.map(child => this.makeLayoutTree(child, split)));
      return split;
    }
    if (!parent) { throw new Error("A tab group requires a parent split."); }
    const tabs = new WorkspaceTabs(this, parent, node.id);
    tabs.isStacked = node.stacked === true;
    if (node.dimension != null) { tabs.dimension = node.dimension; }
    for (const state of node.children) {
      const leaf = new WorkspaceLeaf(this, tabs, state.id);
      leaf.pinned = state.state.pinned ?? false;
      tabs.children.push(leaf);
    }
    tabs.currentTab = node.currentTab;
    return tabs;
  }

  async changeLayout(value: unknown): Promise<void> {
    this.requireInteractive();
    if (this.restoring) { throw new Error("Wait for workspace restoration to finish."); }
    this.changingLayout = true;
    const idle = Promise.all([...this.tasks, this.layoutWrite]);
    const operation = idle.then(() => this.applyLayout(value)).finally(() => {
      this.changingLayout = false;
      // Views may have refreshed while applyLayout still held the guard, including on rollback.
      this.trigger("layout-change");
    });
    return this.track(operation);
  }

  private async applyLayout(value: unknown): Promise<void> {
    const root = this.app.vault.rootPath;
    const oldLeaves = this.leaves();
    const oldRoot = this.rootSplit;
    const oldActive = this.activeLeaf;
    const oldRecent = [...this.recentLeaves];
    const oldFile = this.lastFile;
    const previousFile = this.getActiveFile();
    const oldOptions = new Map(this.viewOptions);
    const oldFailed = this.restorationFailed;
    let oldWindows = [...this.windows];
    const oldGroups = { links: new Map(this.groupLinks), extras: this.groupExtras, windowExtras: this.windowExtras, rejected: this.windowRejected, pending: this.pendingWindows };
    let candidateWindows: WorkspaceWindow[] = [];
    const oldDocks = [this.leftSplit, this.rightSplit].map(dock => ({
      dock, children: [...dock.children], state: dock.serializeSidebar(), direction: dock.direction, id: dock.id,
    }));
    const oldFocus = document.activeElement;
    const shell = element("desktop-shell");
    const oldInert = shell.inert;
    const closed: { leaf: WorkspaceLeaf; state: ViewState; ephemeral: Record<string, unknown> }[] = [];
    let candidate: WorkspaceLeaf[] = [];
    let succeeded = false;
    try {
      shell.inert = true;
      await this.saveAll();
      await this.layoutWrite;
      // Old popouts return their tabs and close first; a host veto fails the operation before anything is replaced, and
      // windows that did close stay recoverable as pending saved windows.
      try {
        for (const win of [...this.windows]) {
          const entry = this.windowEntry(win);
          await this.returnWindowAcknowledged(win);
          oldGroups.pending = [...oldGroups.pending, { entry, ids: collectLeaves(entry.root).map(leaf => leaf.id) }];
          this.pendingWindows = oldGroups.pending;
        }
      } finally { oldWindows = [...this.windows]; }
      const state = await requestJson<WorkspaceLayout>(`/api/workspace/validate?root=${encodeURIComponent(root ?? "")}`, "POST", value);
      if (root !== this.app.vault.rootPath || this.app.changingVault) { throw new Error("The vault changed before its layout could be applied."); }
      const built = this.buildWindows(state);
      candidateWindows = built.windows;
      const main = this.makeLayoutTree(built.main, null);
      if (!(main instanceof WorkspaceSplit)) { throw new Error("A workspace needs a root split."); }
      const sides = [state.left, state.right].map(saved => {
        const split = saved?.root ? this.makeLayoutTree(saved.root, null) : null;
        if (split && !(split instanceof WorkspaceSplit)) { throw new Error("A sidedock needs a root split."); }
        return split;
      });
      this.restoring = true;
      this.layoutReady = false;
      oldLeaves.forEach(leaf => {
        leaf.containerEl.inert = true;
        if (leaf.view instanceof MarkdownView) { leaf.view.editor.setEditable(false); }
      });
      this.rootSplit = main;
      this.windows = built.windows;
      this.groupLinks = new Map();
      this.groupExtras = built.groups.extras;
      this.windowExtras = built.parsed.extras;
      this.windowRejected = built.parsed.rejected;
      this.pendingWindows = built.pending;
      for (const [index, { dock }] of oldDocks.entries()) {
        const side = sides[index];
        dock.children.splice(0, dock.children.length, ...(side?.children ?? []));
        dock.children.forEach(child => { child.parent = dock; });
        if (side instanceof WorkspaceSplit) { dock.direction = side.direction; dock.id = side.id; }
        dock.restore(index === 0 ? state.left : state.right);
      }
      this.viewOptions.clear();
      for (const [id, values] of Object.entries(state.views ?? {})) {
        if (id !== "workspace-recent-files" && id !== HISTORY_VIEW_ID && id !== GROUPS_VIEW_ID && id !== WINDOWS_VIEW_ID) { this.viewOptions.set(id, copyViewData(values)); }
      }
      this.recentLeaves.length = 0;
      this.lastFile = null;
      this.activeLeaf = this.getLeafById(built.parsed.active ?? "") ?? this.getLeafById(state.active) ?? this.leaves()[0];
      candidate = this.leaves();
      candidate.forEach(leaf => { leaf.containerEl.inert = true; });
      this.render();
      this.app.sidebars.restore();
      const load = async (node: SplitLayout | TabsLayout): Promise<void> => {
        for (const child of node.children) {
          if (child.type !== "leaf") { await load(child); continue; }
          const leaf = this.getLeafById(child.id);
          if (!leaf) { throw new Error("A validated layout lost one of its leaves."); }
          await this.applyLeafState(leaf, { ...child.state, active: false }, true, false);
        }
      };
      await load(built.main);
      for (const root of built.roots) { await load(root); }
      if (state.left?.root) { await load(state.left.root); }
      if (state.right?.root) { await load(state.right.root); }
      const live = new Set(this.leaves().map(leaf => leaf.id));
      for (const [leafId, groupId] of built.groups.links) { if (live.has(leafId)) { this.groupLinks.set(leafId, groupId); } }
      const navigation = this.getViewOptions("workspace-navigation");
      const recent = typeof navigation.lastMainLeaf === "string" ? this.getLeafById(navigation.lastMainLeaf) : null;
      if (recent?.getRoot() === main) { this.recentLeaves.push(recent); }
      if (typeof navigation.lastFile === "string" && this.app.vault.getAbstractFileByPath(navigation.lastFile) instanceof TFile) { this.lastFile = navigation.lastFile; }
      for (const leaf of oldLeaves) { await leaf.view.prepareClose(); }
      for (const leaf of oldLeaves) {
        const state = leaf.getViewState();
        const ephemeral = leaf.view.getEphemeralState();
        closed.push({ leaf, state, ephemeral });
        await leaf.view.closeView();
      }
      this.restorationFailed = false;
      succeeded = true;
      oldWindows.forEach(win => this.disposeWindow(win));
    } catch (error) {
      const errors: unknown[] = [error];
      for (const leaf of candidate) {
        try { await leaf.view.closeView(); }
        catch (cleanupError) {
          errors.push(cleanupError);
          await leaf.view.unloadAndWait();
          leaf.view.containerEl.remove();
        }
      }
      candidateWindows.forEach(win => { if (win.surface) { this.releaseSurface(win.id, win.surface); } });
      this.windows = oldWindows;
      this.groupLinks = oldGroups.links;
      this.groupExtras = oldGroups.extras;
      this.windowExtras = oldGroups.windowExtras;
      this.windowRejected = oldGroups.rejected;
      this.pendingWindows = oldGroups.pending;
      this.rootSplit = oldRoot;
      this.activeLeaf = oldActive;
      this.recentLeaves.splice(0, this.recentLeaves.length, ...oldRecent);
      this.lastFile = oldFile;
      this.viewOptions.clear();
      oldOptions.forEach((value, key) => this.viewOptions.set(key, value));
      this.restorationFailed = oldFailed;
      for (const { dock, children, state, direction, id } of oldDocks) {
        dock.children.splice(0, dock.children.length, ...children);
        dock.direction = direction;
        dock.id = id;
        dock.restore(state);
      }
      oldLeaves.forEach(leaf => leaf.view.cancelPreparedClose());
      this.render();
      this.app.sidebars.restore();
      for (const { leaf, state, ephemeral } of closed) {
        try {
          if (!leaf.view._loaded) { await this.restoreClosedView(leaf, state, ephemeral); }
        } catch (restoreError) { errors.push(restoreError); }
      }
      if (errors.length > 1) { throw new AggregateError(errors, "The saved layout could not be applied or completely rolled back."); }
      throw error;
    } finally {
      shell.inert = oldInert;
      this.restoring = false;
      this.layoutReady = true;
      for (const leaf of this.leaves()) {
        leaf.containerEl.inert = this.app.changingVault;
        if (leaf.view instanceof MarkdownView) { leaf.view.editor.setEditable(leaf.view.getMode() === "source" && !this.app.changingVault); }
      }
      if (succeeded) {
        this.setActiveLeaf(this.activeLeaf);
        if (previousFile && previousFile !== this.getActiveFile() && this.canRecordRecentFiles() &&
          this.app.vault.getFileByPath(previousFile.path) === previousFile) { this.addRecentFile(previousFile); }
        this.trigger("layout-ready"); this.layoutChanged();
      }
      else if (oldFocus instanceof HTMLElement && oldFocus.isConnected) { oldFocus.focus({ preventScroll: true }); }
      this.notifyEditor();
    }
    await this.requestSaveLayout();
  }

  async restore(): Promise<boolean> {
    await this.whenIdle();
    this.importedWorkspaceRoot = null;
    this.restoring = true;
    this.layoutReady = false;
    this.recentFilesRoot = null;
    this.recentFilesState = {};
    this.savedHistory = { extras: {}, leaves: new Map() };
    this.recentFiles.load();
    try {
      for (const leaf of this.leaves()) {
        await leaf.view.closeView();
      }
      this.leftSplit.reset();
      this.rightSplit.reset();
      this.sessions.clear();
      this.viewOptions.clear();
      this.recentLeaves.length = 0;
      this.lastFile = null;
      this.rootSplit = new WorkspaceSplit(this, null);
      const initialTabs = new WorkspaceTabs(this, this.rootSplit);
      this.activeLeaf = new WorkspaceLeaf(this, initialTabs);
      initialTabs.children.push(this.activeLeaf);
      this.rootSplit.children.push(initialTabs);
      this.leftSplit.restore(null);
      this.rightSplit.restore(null);
      this.render();
      this.restorationFailed = false;
      if (!this.app.vault.rootPath) {
        return false;
      }
      this.restorationFailed = true;
      const initial = await startupWorkspace(this.app.vault.rootPath, undefined, this.app.vault.configDir);
      if (initial.error) { reportError(initial.error); new Notice(initial.error.message, 15000); }
      const layout = initial.layout;
      const empty: WorkspaceLayout = {
        version: 1, active: "", main: { id: crypto.randomUUID(), type: "split", direction: "vertical", children: [
          { id: crypto.randomUUID(), type: "tabs", currentTab: 0, children: [
            { id: crypto.randomUUID(), type: "leaf", state: { type: "empty", pinned: false } },
          ] },
        ] },
      };
      const state = layout ?? empty;
      this.recentFilesState = copyViewData(state.views?.["workspace-recent-files"] ?? {});
      this.recentFiles.load(this.recentFilesState.paths);
      this.recentFilesRoot = this.app.vault.rootPath;
      this.savedHistory = parseHistory(state.views?.[HISTORY_VIEW_ID], historyIssue);
      for (const [id, values] of Object.entries(state.views ?? {})) {
        if (id !== "workspace-recent-files" && id !== HISTORY_VIEW_ID && id !== GROUPS_VIEW_ID && id !== WINDOWS_VIEW_ID) { this.viewOptions.set(id, structuredClone(values)); }
      }
      for (const leaf of this.leaves()) {
        await leaf.view.closeView();
      }
      this.disposeAllWindows();
      this.windows = [];
      this.groupLinks = new Map(); this.groupExtras = {}; this.windowExtras = {}; this.windowRejected = []; this.pendingWindows = [];
      const built = this.buildWindows(state);
      const root = this.makeLayoutTree(built.main, null);
      if (!(root instanceof WorkspaceSplit)) {
        throw new Error("A saved workspace requires a root split.");
      }
      this.rootSplit = root;
      this.windows = built.windows;
      this.groupExtras = built.groups.extras;
      this.windowExtras = built.parsed.extras;
      this.windowRejected = built.parsed.rejected;
      this.pendingWindows = built.pending;
      for (const [dock, saved] of [[this.leftSplit, state.left], [this.rightSplit, state.right]] as const) {
        if (saved?.root) {
          const sideRoot = this.makeLayoutTree(saved.root, null);
          if (!(sideRoot instanceof WorkspaceSplit)) {
            throw new Error("A saved sidedock requires a root split.");
          }
          dock.id = sideRoot.id;
          dock.direction = sideRoot.direction;
          dock.children.push(...sideRoot.children);
          dock.children.forEach(child => { child.parent = dock; });
        }
      }
      const navigation = this.getViewOptions("workspace-navigation");
      if (navigation.lastMainLeaf != null && typeof navigation.lastMainLeaf !== "string" || navigation.lastFile != null && typeof navigation.lastFile !== "string") {
        throw new Error("Saved workspace navigation context must contain leaf identifiers and file paths as text.");
      }
      const mainLeaf = typeof navigation.lastMainLeaf === "string" ? this.getLeafById(navigation.lastMainLeaf) : null;
      if (mainLeaf?.getRoot() === this.rootSplit) {
        this.recentLeaves.push(mainLeaf);
      }
      if (typeof navigation.lastFile === "string" && this.app.vault.getAbstractFileByPath(navigation.lastFile) instanceof TFile) {
        this.lastFile = navigation.lastFile;
      }
      this.activeLeaf = this.getLeafById(built.parsed.active ?? "") ?? this.getLeafById(state.active) ?? this.leaves()[0];
      this.leftSplit.restore(state.left);
      this.rightSplit.restore(state.right);
      this.render();
      const load = async (node: SplitLayout | TabsLayout): Promise<void> => {
        for (const child of node.children) {
          if (child.type !== "leaf") {
            await load(child);
            continue;
          }
          const leaf = this.getLeafById(child.id);
          if (leaf) {
            const path = child.state.type === "markdown" ? child.state.state?.file : null;
            let reason: string | undefined;
            if (typeof path === "string") {
              const file = this.app.vault.getAbstractFileByPath(path);
              if (!(file instanceof TFile)) {
                reason = `The saved workspace note no longer exists: ${path}.`;
                reportError(new Error(reason));
              }
            }
            await this.applyLeafState(leaf, { ...child.state, active: false }, true, false, reason);
          }
        }
      };
      await load(built.main);
      for (const windowRoot of built.roots) { await load(windowRoot); }
      const liveLeaves = new Set(this.leaves().map(leaf => leaf.id));
      for (const [leafId, groupId] of built.groups.links) { if (liveLeaves.has(leafId)) { this.groupLinks.set(leafId, groupId); } }
      if (state.left?.root) {
        await load(state.left.root);
      }
      if (state.right?.root) {
        await load(state.right.root);
      }
      this.hydrateHistories();
      this.setActiveLeaf(this.activeLeaf, { focus: false });
      this.restorationFailed = false;
      if (initial.source === "obsidian") {
        this.importedWorkspaceRoot = this.app.vault.rootPath;
        new Notice("Imported Obsidian's saved workspace." + (initial.warnings.length ? " " + initial.warnings.join(" ") : ""), 10000);
      }
      return layout !== null;
    } catch (error) {
      this.disposeAllWindows();
      throw error;
    } finally {
      this.restoring = false;
      this.layoutReady = true;
      this.trigger("layout-ready");
      this.notifyEditor();
    }
  }

  layoutChanged(): void {
    if (!this.restoring && !this.changingViews) {
      this.trigger("layout-change");
      this.requestSaveLayout().catch(reportError);
    }
    this.updateCaptionSpacing();
  }

  notifyEditor(): void {
    if (this.notification !== null) {
      window.clearTimeout(this.notification);
    }
    this.notification = window.setTimeout(() => {
      this.notification = null;
      this.app.notifyEditor().catch(reportError);
    }, 60);
  }

  private render(): void {
    this.paneResize?.cancel();
    syncWorkspaceChildren(this.containerEl, [this.rootSplit.containerEl], false);
    this.rootSplit.render();
    syncWorkspaceChildren(this.containerEl, [this.rootSplit.containerEl]);
    for (const win of this.windows ?? []) { win.render(); }
    this.leaves().forEach(leaf => leaf.syncDocument());
    this.leftSplit.syncPanel();
    this.rightSplit.syncPanel();
    this.paneResize?.refresh();
    this.refreshGroups();
    this.updateCaptionSpacing();
  }

  /** Re-measure shell controls without changing or saving the workspace layout. */
  refreshChrome(): void { this.updateCaptionSpacing(); this.trigger("resize"); }

  private updateCaptionSpacing(): void {
    requestAnimationFrame(() => {
      for (const group of this.groups()) {
        if (group.getRoot() instanceof WorkspaceWindow) { group.headerEl.classList.remove("has-window-controls", "has-left-sidebar-toggle"); continue; }
        // Reserving caption space shortens the header's scrollport. Eligibility
        // follows its stable outer pane so that reservation cannot toggle itself.
        const bounds = group.containerEl.getBoundingClientRect();
        group.headerEl.classList.toggle("has-window-controls", bounds.top < 2 && bounds.right >= window.innerWidth - 2);
        group.headerEl.classList.toggle("has-left-sidebar-toggle", bounds.top < 2 && bounds.left < 2);
      }
    });
  }
}
