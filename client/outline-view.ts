import { copyViewData, type ViewStateResult } from "./contracts";
import { reportError } from "./dom";
import { icon, iconButton } from "./icons";
import { outlineToolbarActions, setFoldButtonState, setToolbarToggleState } from "./navigation-controls";
import { Menu } from "./menu";
import { parseMarkdown, type HeadingCache } from "./markdown";
import { outlineNodes, outlineState, type OutlineNode } from "./outline-model";
import { outlineLabel } from "./outline-labels";
import { DISCOVERY_TREE_ROWS, treeDataPage, treePage, treeSiblingPositions, unfoldedTreeRows } from "./discovery-tree";
import { beginPropertyNoteDrag, capturePropertyNoteDragOwner } from "./property-note-drag";
import { bindLinkedViewFollowing, hasLinkedGroup, linkedNavigationCurrent } from "./linked-view-menu";
import { outlineMovable, outlineSibling, planOutlineMove, type OutlinePlacement } from "./outline-reorder";
import { TFile } from "./vault";
import { ItemView } from "./views";
import { MarkdownView, type WorkspaceLeaf } from "./workspace";

interface OutlineSnapshot { id: number; path: string; file: TFile; text: string; headings: readonly HeadingCache[]; }

export class OutlineView extends ItemView {
  override icon = "outline";
  private options = outlineState({});
  private readonly sourceRoot: string | null;
  private readonly controls = document.createElement("div");
  private readonly filter = document.createElement("input");
  private readonly caption = document.createElement("p");
  private readonly status = document.createElement("p");
  private readonly tree = document.createElement("div");
  private readonly pager = document.createElement("div");
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly filteredFolds = new Set<string>();
  private nodes: OutlineNode[] = [];
  private visibleNodes: OutlineNode[] = [];
  private pageStart = 0;
  private snapshot: OutlineSnapshot | null = null;
  private linkDrag: (() => void) | null = null;
  private noteView: MarkdownView | null = null;
  private request = 0;
  private revision = 0;
  private queued = false;
  private focusKey = "";
  private activeKey = "";
  private message = "";
  private resumeLinkedFollow = false;
  private drag: { key: string; generation: number } | null = null;
  constructor(leaf: WorkspaceLeaf) {
    super(leaf); this.sourceRoot = this.app.vault.rootPath;
    this.register(bindLinkedViewFollowing(this, (source, file, current) => this.onLinkedNavigation(source, file, current), () => {
      if (this.resumeLinkedFollow) { this.options.followActiveFile = true; this.resumeLinkedFollow = false; }
      this.syncTarget(); this.schedule();
    }));
    this.contentEl.classList.add("outline-workspace"); this.contentEl.dataset.outlinePane = leaf.id;
    this.controls.className = "outline-pane-controls";
    for (const { id: action, label: title, icon: glyph } of outlineToolbarActions) {
      const activate = (): void => {
        if (this.buttons.get(action) !== button) { return; }
        this.run(() => {
          this.action(action === "collapse" && this.allCollapsed() ? "expand" : action);
        });
      };
      const button = iconButton(glyph, title, activate); button.dataset.outlineAction = action;
      this.register(() => button.removeEventListener("click", activate));
      if (action === "follow-cursor") { button.dataset.outlineOption = "followCursor"; }
      this.buttons.set(action, button); this.controls.append(button);
    }
    this.filter.type = "search"; this.filter.maxLength = 1024; this.filter.placeholder = "Filter headings…"; this.filter.setAttribute("aria-label", "Filter outline headings"); this.filter.dataset.outlineSearch = "true";
    this.caption.className = "outline-pane-caption"; this.caption.dataset.outlineFile = "true";
    this.status.className = "outline-pane-status"; this.status.setAttribute("role", "status"); this.status.dataset.outlineStatus = "true";
    this.tree.className = "outline-pane-tree"; this.tree.setAttribute("role", "tree"); this.tree.setAttribute("aria-label", "Note headings"); this.tree.tabIndex = 0;
    this.pager.className = "discovery-pane-controls"; this.pager.hidden = true;
    for (const [direction, label] of [["previous", "Previous headings"], ["next", "Next headings"]]) {
      const button = document.createElement("button"); button.type = "button"; button.dataset.outlinePage = direction; button.textContent = label; this.pager.append(button);
    }
    this.contentEl.append(this.controls, this.filter, this.caption, this.tree, this.pager, this.status);
    this.registerDomEvent(this.filter, "input", () => this.run(() => this.setFilter(this.filter.value)));
    this.registerDomEvent(this.pager, "click", event => {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-outline-page]") : null;
      if (button) { this.run(() => this.page(button.dataset.outlinePage === "next" ? 1 : -1)); }
    });
    this.registerDomEvent(this.tree, "focusin", event => { const row = this.row(event.target); if (row) { this.focusKey = row.dataset.outlineNode!; this.roving(); } });
    this.registerDomEvent(this.tree, "click", event => {
      const row = this.row(event.target); if (!row || !(event instanceof MouseEvent) || !(event.target instanceof Element)) { return; }
      const key = row.dataset.outlineNode!, generation = Number(row.dataset.outlineGeneration);
      this.run(() => { if (this.snapshot?.id === generation) { return event.target instanceof Element && event.target.closest("[data-outline-fold]") ? this.toggle(key) : this.navigate(key, generation, event.ctrlKey || event.metaKey); } });
    });
    this.registerDomEvent(this.tree, "keydown", event => { if (event instanceof KeyboardEvent) { this.key(event); } });
    this.registerDomEvent(this.tree, "contextmenu", event => {
      const row = event instanceof MouseEvent ? this.row(event.target) : null; if (!row || !(event instanceof MouseEvent)) { return; }
      event.preventDefault(); this.moveMenu(row, Menu.forEvent(event));
    });
    this.registerDomEvent(this.tree, "dragstart", event => {
      const row = event instanceof MouseEvent ? this.row(event.target) : null, transfer = (event as DragEvent).dataTransfer;
      if (!row || !transfer || !this.interactive() || this.app.vault.readOnly || Number(row.dataset.outlineGeneration) !== this.snapshot?.id) { event.preventDefault(); return; }
      this.linkDrag?.(); this.linkDrag = null;
      const snapshot = this.snapshot!, node = this.nodes.find(node => node.key === row.dataset.outlineNode);
      if (!node) { event.preventDefault(); return; }
      const moving = this.drag = { key: row.dataset.outlineNode!, generation: Number(row.dataset.outlineGeneration) };
      transfer.effectAllowed = "all"; transfer.setData("text/plain", row.textContent ?? ""); row.classList.add("is-dragging");
      const owned = capturePropertyNoteDragOwner(this, "outline");
      const sourceCurrent = (): boolean => owned() && this.file === snapshot.file
        && (this.app.workspace.sessions.get(snapshot.path)?.text ?? this.app.metadataCache.getDocument(snapshot.path)?.text) === snapshot.text;
      this.linkDrag = beginPropertyNoteDrag(this.app, transfer, [{ file: snapshot.file, subpath: "#" + outlineLabel(node.heading.heading) }], {
        source: row, current: () => this.interactive() && this.tree.contains(row) && this.snapshot?.id === snapshot.id,
        leaseCurrent: sourceCurrent, onRetire: () => { row.classList.remove("is-dragging"); if (this.drag === moving) { this.drag = null; } this.linkDrag = null; },
      });
    });
    this.registerDomEvent(this.tree, "dragover", event => {
      const row = event instanceof MouseEvent ? this.row(event.target) : null; if (!row || !this.drag || !(event instanceof MouseEvent)) { return; }
      event.preventDefault(); const transfer = (event as DragEvent).dataTransfer; if (transfer) { transfer.dropEffect = "move"; }
      this.clearDrop(); const bounds = row.getBoundingClientRect(); row.classList.add(event.clientY < bounds.top + bounds.height / 2 ? "is-drop-before" : "is-drop-after");
    });
    this.registerDomEvent(this.tree, "dragleave", event => { if (!(event instanceof MouseEvent) || !this.tree.contains(event.relatedTarget as Node | null)) { this.clearDrop(); } });
    this.registerDomEvent(this.tree, "dragend", () => { this.linkDrag?.(); this.linkDrag = null; this.drag = null; this.clearDrop(); this.rows().forEach(row => row.classList.remove("is-dragging")); });
    this.register(() => { this.linkDrag?.(); this.linkDrag = null; });
    this.registerDomEvent(this.tree, "drop", event => {
      const row = event instanceof MouseEvent ? this.row(event.target) : null, drag = this.drag; this.drag = null;
      if (!row || !drag || !(event instanceof MouseEvent)) { this.clearDrop(); return; }
      event.preventDefault(); const bounds = row.getBoundingClientRect(), placement = event.clientY < bounds.top + bounds.height / 2 ? "before" : "after"; this.clearDrop();
      this.run(() => this.reorder(drag.key, drag.generation, row.dataset.outlineNode!, placement, Number(row.dataset.outlineGeneration)));
    });
    this.registerEvent(this.app.metadataCache.on("finished", () => this.schedule()));
    this.registerEvent(this.app.workspace.on("file-open", () => { this.syncTarget(); this.schedule(); }));
    this.registerEvent(this.app.workspace.on("active-leaf-change", leaf => {
      if (leaf && typeof leaf === "object" && "view" in leaf && leaf.view instanceof MarkdownView) { this.remember(leaf.view); }
      this.syncTarget(); this.schedule();
    }));
    for (const event of ["editor-selection-change", "markdown-scroll"] as const) {
      this.registerEvent(this.app.workspace.on(event, (...args) => { const view = args.find(arg => arg instanceof MarkdownView); if (view instanceof MarkdownView && view.file === this.file) { this.remember(view); this.highlight(); } }));
    }
    this.registerEvent(this.app.vault.on("rename", (file, old) => {
      if (file instanceof TFile && old === this.options.file && this.owned()) { this.options.file = file.path; this.save(); this.schedule(); }
    }));
    this.registerEvent(this.app.vault.on("delete", () => this.schedule()));
    this.registerEvent(this.app.core.on("changed", () => { this.updateControls(); this.schedule(); }));
    this.registerEvent(this.app.workspace.on("layout-ready", () => { this.syncTarget(); this.schedule(); }));
    this.registerEvent(this.app.workspace.on("layout-change", () => { if (this.cursor.disabled === this.interactive()) { this.updateControls(); this.schedule(); } }));
    this.register(() => { this.request++; this.snapshot = null; this.nodes = []; this.visibleNodes = []; this.pageStart = 0; this.noteView = null; });
  }

  getViewType(): string { return "outline"; }
  getDisplayText(): string { return "Outline"; }
  getHeadings(): HeadingCache[] {
    if (!this.owned()) { throw new Error("Read headings from a current Outline pane."); }
    const file = this.file, cached = file && this.app.metadataCache.getDocument(file.path);
    const headings = cached && !cached.missing ? cached.cache.headings : this.snapshot?.file === file ? this.snapshot?.headings ?? [] : [];
    return headings.map(heading => ({ ...heading, position: { start: { ...heading.position.start }, end: { ...heading.position.end } } }));
  }
  getFilter(): string { return this.options.searchQuery; }
  setFilter(query: string): void {
    if (!this.interactive()) { throw new Error("Set filters on a current Outline pane."); }
    const validated = outlineState({ ...this.options, searchQuery: query });
    this.options.searchQuery = validated.searchQuery; if (query.trim()) { this.options.showSearch = true; }
    this.filteredFolds.clear(); this.pageStart = 0; this.focusKey = ""; this.save(); this.renderTree();
  }
  getTree(offset = 0, limit = DISCOVERY_TREE_ROWS): { generation: number; file: string; total: number; items: { key: string; label: string; line: number; level: number; parent: string | null; children: string[]; collapsed: boolean; matched: boolean }[] } {
    if (!this.owned()) { throw new Error("Read a current Outline tree."); }
    return { generation: this.snapshot?.id ?? 0, file: this.options.file, total: this.nodes.length, items: treeDataPage(this.nodes, offset, limit).map(node => ({ key: node.key,
      label: outlineLabel(node.heading.heading), line: node.heading.position.start.line, level: node.heading.level, parent: node.parent?.key ?? null,
      children: node.children.map(child => child.key), collapsed: this.folded(node.key), matched: node.visible })) };
  }
  setCollapsed(key: string, collapsed: boolean): boolean {
    if (!this.interactive() || typeof key !== "string" || typeof collapsed !== "boolean") { return false; }
    const node = this.nodes.find(node => node.key === key); if (!node?.children.length) { return false; }
    if (this.folded(key) !== collapsed) { this.toggle(key); } return this.folded(key) === collapsed;
  }
  focusHeading(line: number, generation = this.snapshot?.id): boolean {
    if (!this.interactive() || generation !== this.snapshot?.id || !Number.isSafeInteger(line) || line < 0) { return false; }
    const node = this.visibleNodes.find(node => node.heading.position.start.line === line); return node ? this.focusNode(node.key) : false;
  }
  override onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    for (const [action, label, glyph, checked] of [
      ["follow-active", "Follow active note", "pin", !hasLinkedGroup(this) && this.options.followActiveFile],
      ["follow-cursor", "Follow cursor", "gallery-vertical", this.options.followCursor],
      ["filter", "Filter headings", "search", this.options.showSearch],
      ["expand", "Expand all headings", "chevrons-up-down", null],
    ] as const) {
      menu.addItem(item => {
        item.setTitle(label).setIcon(glyph).setSection("view").setChecked(checked).setDisabled(!this.interactive() || action === "follow-active" && hasLinkedGroup(this))
          .onClick(this.paneMenuAction(() => {
            if (!this.interactive() || action === "follow-active" && hasLinkedGroup(this)) { throw new Error("This Outline pane is no longer available for this action. Unlink the tab before changing its followed note."); }
            this.action(action);
          }));
        item.dom.dataset.outlineAction = action;
        if (action === "follow-active") { item.dom.dataset.outlineOption = "followActiveFile"; item.dom.title = hasLinkedGroup(this) ? "Unlink this tab to follow the active note." : ""; }
        if (action === "follow-cursor") { item.dom.dataset.outlineOption = "followCursor"; }
      });
    }
  }
  private get cursor(): HTMLButtonElement { return this.buttons.get("follow-cursor")!; }
  get file(): TFile | null { return this.app.vault.getFileByPath(this.options.file); }
  async setFile(file: TFile): Promise<void> {
    if (!this.interactive() || !(file instanceof TFile) || this.app.vault.getFileByPath(file.path) !== file || file.extension.toLowerCase() !== "md") { throw new Error("Set a live Outline pane to a Markdown file in the selected vault after current operations finish."); }
    this.options.followActiveFile = false; this.target(file.path); this.save(); await this.refresh();
  }
  onLinkedViewCreated(): void {
    if (!this.interactive() || !hasLinkedGroup(this)) { throw new Error("The new linked Outline owner changed."); }
    this.resumeLinkedFollow = true;
  }
  async onLinkedNavigation(source: WorkspaceLeaf, file: TFile, navigationCurrent?: () => boolean): Promise<void> {
    const current = linkedNavigationCurrent(this, source, file, navigationCurrent);
    if (!current() || !this.interactive() || file.extension.toLowerCase() !== "md" || this.file === file) { return; }
    this.target(file.path); this.save(); await this.refresh(current);
  }
  override getState(): Record<string, unknown> { return { ...super.getState(), ...this.options, foldedHeadings: [...this.options.foldedHeadings] }; }
  override async setState(value: unknown, result: ViewStateResult): Promise<void> {
    const state = copyViewData(value), options = outlineState(state); await super.setState(state, result);
    this.request++; this.options = options; this.snapshot = null; this.noteView = null; this.filteredFolds.clear(); this.updateControls(); this.schedule();
  }
  protected override async onOpen(): Promise<void> { this.syncTarget(); this.updateControls(); this.schedule(); }
  override focus(): void { (this.rows().find(row => row.dataset.outlineNode === this.focusKey) ?? this.tree).focus(); }

  private owned(): boolean { return this.isLoaded && Boolean(this.sourceRoot) && this.sourceRoot === this.app.vault.rootPath && this.leaf.view === this && this.containerEl.isConnected; }
  private interactive(): boolean { return this.owned() && !this.app.changingVault && !this.app.core.busy && this.app.core.isEnabled("outline") && !this.app.workspace.isChangingFiles && !this.app.workspace.isChangingLayout; }
  private run(action: () => unknown): void {
    if (!this.interactive()) { return; }
    Promise.resolve().then(() => { if (this.interactive()) { this.message = ""; return action(); } }).catch(error => {
      if (this.owned()) { this.status.textContent = error instanceof Error ? error.message : String(error); } reportError(error);
    });
  }
  private save(): void { if (this.owned()) { this.app.workspace.requestSaveLayout().catch(reportError); } }
  private schedule(): void {
    this.request++;
    if (this.queued) { return; } this.queued = true;
    queueMicrotask(() => { this.queued = false; if (this.owned()) { this.refresh().catch(error => { if (this.owned()) { this.status.textContent = error instanceof Error ? error.message : String(error); reportError(error); } }); } });
  }
  private remember(view: MarkdownView): void { if (view.file?.path === this.options.file && (this.app.workspace.activeLeaf === view.leaf || !this.noteView || !this.noteView.isLoaded)) { this.noteView = view; } }
  private target(path: string): void {
    if (path === this.options.file) { return; }
    this.options.file = path; this.options.foldedHeadings = []; this.filteredFolds.clear(); this.snapshot = null; this.noteView = null; this.focusKey = ""; this.activeKey = ""; this.message = ""; this.request++;
    this.nodes = []; this.tree.replaceChildren(); this.status.textContent = "Loading outline…"; this.roving();
  }
  private syncTarget(): void {
    if (!this.owned() || hasLinkedGroup(this) || !this.options.followActiveFile) { return; }
    const file = this.app.workspace.getActiveFile(); if (!file || file.extension.toLowerCase() !== "md") { return; }
    const changed = file.path !== this.options.file; this.target(file.path);
    const view = this.app.workspace.getActiveViewOfType(MarkdownView); if (view) { this.remember(view); }
    if (changed) { this.save(); }
  }
  private views(): MarkdownView[] { const group = this.app.workspace.getGroup?.(this.leaf); return this.app.workspace.getLeavesOfType("markdown").filter(leaf => !group || this.app.workspace.getGroup(leaf) === group).map(leaf => leaf.view).filter((view): view is MarkdownView => view instanceof MarkdownView && view.file === this.file && view.isLoaded); }
  private source(): MarkdownView | null {
    const views = this.views(), active = this.app.workspace.getActiveViewOfType(MarkdownView); if (active && views.includes(active)) { return active; }
    return this.noteView && views.includes(this.noteView) ? this.noteView : views[0] ?? null;
  }
  private updateControls(): void {
    const enabled = this.interactive(); this.cursor.disabled = this.filter.disabled = !enabled;
    setToolbarToggleState(this.cursor, this.options.followCursor);
    this.filter.hidden = !this.options.showSearch; this.filter.value = this.options.searchQuery;
    for (const button of this.buttons.values()) { button.disabled = !enabled; }
    setToolbarToggleState(this.buttons.get("filter")!, this.options.showSearch);
    setFoldButtonState(this.buttons.get("collapse")!, this.allCollapsed(), "headings");
    this.tree.setAttribute("aria-disabled", String(!enabled)); this.tree.querySelectorAll<HTMLButtonElement>("button").forEach(button => { button.disabled = !enabled; });
    for (const button of this.pager.querySelectorAll<HTMLButtonElement>("button")) { button.disabled = !enabled || (button.dataset.outlinePage === "previous" ? this.pageStart === 0 : this.pageStart + DISCOVERY_TREE_ROWS >= this.visibleNodes.length); }
    this.caption.textContent = this.options.file ? this.options.file + (hasLinkedGroup(this) ? " (linked)" : "") : "No note selected";
  }
  private async refresh(currentNavigation: () => boolean = () => true): Promise<void> {
    if (!currentNavigation()) { return; }
    this.syncTarget(); const token = ++this.request; this.updateControls(); if (!this.interactive()) { return; }
    const path = this.options.file, file = this.file;
    if (!file || file.extension.toLowerCase() !== "md") {
      this.snapshot = null; this.nodes = []; this.visibleNodes = []; this.pageStart = 0; this.pager.hidden = true; this.tree.replaceChildren(); this.status.textContent = path ? "This Markdown note is missing or unavailable: " + path : "Open a Markdown note to see its outline."; this.roving(); return;
    }
    const entry = this.app.metadataCache.getDocument(path);
    const text = entry && !entry.missing ? entry.text : await this.app.vault.read(file);
    if (!currentNavigation() || !this.interactive() || token !== this.request || this.options.file !== path || this.app.vault.getFileByPath(path) !== file) { return; }
    const current = this.app.metadataCache.getDocument(path), headings = current && !current.missing && current.text === text ? current.cache.headings : parseMarkdown(text).headings;
    if (this.snapshot?.file === file && this.snapshot.path === path && this.snapshot.text === text) { this.highlight(); return; }
    this.snapshot = { id: ++this.revision, path, file, text, headings }; this.renderTree();
  }
  private row(target: EventTarget | null): HTMLElement | null { const row = target instanceof Element ? target.closest<HTMLElement>("[data-outline-node]") : null; return row && row.isConnected && this.tree.contains(row) ? row : null; }
  private rows(): HTMLElement[] { return Array.from(this.tree.querySelectorAll<HTMLElement>("[data-outline-node]")); }
  private roving(): void { const rows = this.rows(), selected = rows.find(row => row.dataset.outlineNode === this.focusKey) ?? rows[0]; this.tree.tabIndex = rows.length ? -1 : 0; rows.forEach(row => { row.tabIndex = row === selected ? 0 : -1; }); }
  private filtered(): boolean { return this.options.showSearch && Boolean(this.options.searchQuery.trim()); }
  private folded(key: string): boolean { return this.filtered() ? this.filteredFolds.has(key) : this.options.foldedHeadings.includes(key); }
  private focusNode(key: string): boolean {
    const index = this.visibleNodes.findIndex(node => node.key === key); if (index < 0) { return false; }
    this.focusKey = key;
    if (!this.rows().some(row => row.dataset.outlineNode === key)) { this.pageStart = Math.floor(index / DISCOVERY_TREE_ROWS) * DISCOVERY_TREE_ROWS; this.renderTree(); }
    this.roving(); this.rows().find(row => row.dataset.outlineNode === key)?.focus(); return true;
  }
  private page(direction: number): void {
    const target = this.visibleNodes[Math.max(0, Math.min(this.visibleNodes.length - 1, this.pageStart + direction * DISCOVERY_TREE_ROWS))];
    if (target) { this.focusNode(target.key); }
  }
  private allCollapsed(): boolean {
    const branches = this.nodes.filter(node => node.children.some(child => child.visible));
    return branches.length > 0 && branches.every(node => this.folded(node.key));
  }
  private toggle(key: string): void {
    if (!this.nodes.some(node => node.key === key && node.children.some(child => child.visible))) { return; }
    const folds = this.filtered() ? this.filteredFolds : new Set(this.options.foldedHeadings);
    if (!folds.has(key) && (folds.size >= 4096 || key.length > 8192)) { this.status.textContent = "Expand headings before storing more folds; long heading keys cannot be persisted."; return; }
    folds.has(key) ? folds.delete(key) : folds.add(key);
    if (!this.filtered()) { this.options.foldedHeadings = [...folds]; this.save(); }
    this.focusKey = key; this.renderTree();
  }
  private action(action: string): void {
    if (action === "follow-active") { this.options.followActiveFile = !this.options.followActiveFile; this.syncTarget(); this.save(); this.updateControls(); this.schedule(); return; }
    if (action === "follow-cursor") { this.options.followCursor = !this.options.followCursor; if (this.options.followCursor) { this.activeKey = ""; } this.save(); this.updateControls(); this.highlight(); return; }
    if (action === "filter") { this.options.showSearch = !this.options.showSearch; if (!this.options.showSearch) { this.options.searchQuery = ""; } this.filteredFolds.clear(); }
    if (action === "expand") { if (this.filtered()) { this.filteredFolds.clear(); } else { this.options.foldedHeadings = []; } }
    if (action === "collapse") {
      const keys = this.nodes.filter(node => node.children.some(child => child.visible)).map(node => node.key);
      if (keys.length > 4096 || keys.some(key => key.length > 8192)) { this.status.textContent = "Collapse all exceeds the saved fold limits. Filter the headings to narrow the list."; return; }
      if (this.filtered()) { keys.forEach(key => this.filteredFolds.add(key)); } else { this.options.foldedHeadings = keys; }
    }
    this.save(); this.updateControls(); this.renderTree(); if (action === "filter" && this.options.showSearch) { this.filter.focus(); }
  }
  private async navigate(key: string, generation: number, tab = false): Promise<void> {
    const snapshot = this.snapshot, node = this.nodes.find(node => node.key === key);
    if (!snapshot || generation !== snapshot.id || !node || this.file !== snapshot.file) { this.schedule(); return; }
    let view = !tab ? this.source() : null;
    if (view && view.editor.getValue() !== snapshot.text) { this.message = "The note changed; the outline has been refreshed."; this.app.metadataCache.updateOpenDocuments(); this.schedule(); return; }
    if (!view) { const leaf = this.app.workspace.getLeaf(tab ? "tab" : false); await leaf.openFile(snapshot.file); view = leaf.view instanceof MarkdownView ? leaf.view : null; }
    if (!this.interactive() || this.snapshot?.id !== snapshot.id || !view || view.file !== snapshot.file) { return; }
    if (view.editor.getValue() !== snapshot.text) { this.message = "The note changed; the outline has been refreshed."; this.app.metadataCache.updateOpenDocuments(); this.schedule(); return; }
    this.noteView = view; this.app.workspace.setActiveLeaf(view.leaf, { focus: false }); view.revealLine(node.heading.position.start.line); this.highlight();
  }
  private clearDrop(): void { for (const row of this.rows()) { row.classList.remove("is-drop-before", "is-drop-after"); } }
  private moveMenu(row: HTMLElement, menu: Menu, position?: { x: number; y: number }): void {
    const key = row.dataset.outlineNode!, generation = Number(row.dataset.outlineGeneration), index = this.nodes.findIndex(node => node.key === key), headings = this.snapshot?.headings ?? [];
    const blocked = !this.interactive() || this.app.vault.readOnly || generation !== this.snapshot?.id || index < 0;
    for (const [title, direction] of [["Move heading up", -1], ["Move heading down", 1]] as const) {
      menu.addItem(item => item.setTitle(title).setIcon(direction < 0 ? "arrow-up" : "arrow-down").setDisabled(blocked || outlineSibling(headings, index, direction) < 0).onClick(() => this.run(() => this.step(key, generation, direction))));
    }
    if (position) { menu.showAtPosition(position); }
  }
  private step(key: string, generation: number, direction: -1 | 1): Promise<void> {
    const headings = this.snapshot?.headings ?? [], index = this.nodes.findIndex(node => node.key === key), sibling = index < 0 ? -1 : outlineSibling(headings, index, direction);
    if (generation !== this.snapshot?.id || index < 0) { this.schedule(); return Promise.reject(new Error("The outline changed; no heading was moved.")); }
    if (sibling < 0) { this.message = direction < 0 ? "This heading is already first among its siblings." : "This heading is already last among its siblings."; this.status.textContent = this.message; return Promise.resolve(); }
    return this.reorder(key, generation, this.nodes[sibling].key, direction < 0 ? "before" : "after", generation);
  }
  /** Moves a heading subtree as one undoable editor transaction after confirming nothing changed since the outline was built. */
  private async reorder(sourceKey: string, generation: number, targetKey: string, placement: OutlinePlacement, targetGeneration: number): Promise<void> {
    if (this.app.vault.readOnly) { throw new Error("This vault is read-only. Outline navigation works, but headings cannot be reordered."); }
    const snapshot = this.snapshot, source = this.nodes.findIndex(node => node.key === sourceKey), target = this.nodes.findIndex(node => node.key === targetKey);
    if (!snapshot || generation !== snapshot.id || targetGeneration !== snapshot.id || source < 0 || target < 0 || this.file !== snapshot.file) { this.schedule(); throw new Error("The outline changed; no heading was moved."); }
    if (source === target) { return; }
    let view = this.source();
    if (!view) { const leaf = this.app.workspace.getLeaf(false); await leaf.openFile(snapshot.file); view = leaf.view instanceof MarkdownView ? leaf.view : null; }
    const stale = (): boolean => !this.interactive() || this.snapshot?.id !== snapshot.id || !view || !view.isLoaded || view.file !== snapshot.file || this.app.vault.getFileByPath(snapshot.path) !== snapshot.file
      || !view.session || view.session.document.file.path !== snapshot.path || this.app.workspace.sessions.get(snapshot.path) !== view.session || view.session.originRoot !== this.app.vault.rootPath;
    if (stale() || !view) { this.schedule(); throw new Error("The outline changed; no heading was moved."); }
    if (view.isSaving || view.session?.isReloading) { throw new Error("The note is saving or reloading. Try again when it finishes."); }
    const session = view.session, disk = await this.app.vault.readDocument(snapshot.path);
    if (stale() || !session || view.session !== session || session.document.version !== disk.version) { this.schedule(); throw new Error("The note changed, was renamed or has a save conflict. Save or reload it before reordering; no heading was moved."); }
    if (view.isSaving || session.isReloading) { throw new Error("The note is saving or reloading. Try again when it finishes."); }
    if (view.editor.getValue() !== snapshot.text) { this.message = "The note changed; the outline has been refreshed."; this.app.metadataCache.updateOpenDocuments(); this.schedule(); throw new Error("The note changed; no heading was moved."); }
    const plan = planOutlineMove(snapshot.text, snapshot.headings, source, target, placement, view.editor.cm.state.lineBreak);
    const previous = this.nodes, folds = new Set(this.options.foldedHeadings);
    view.editor.replaceExpected(snapshot.text, plan.from, plan.to, plan.insert);
    if (view.editor.getValue() !== plan.text) { throw new Error("The editor did not accept the heading move exactly. Use Undo to review the note."); }
    const next = outlineNodes(parseMarkdown(plan.text).headings, ""), keys = new Map(previous.map((node, index) => [node.key, next[plan.order[index]]?.key ?? node.key]));
    this.options.foldedHeadings = [...folds].map(fold => keys.get(fold) ?? fold); this.filteredFolds.clear(); this.save();
    this.focusKey = keys.get(sourceKey) ?? sourceKey; this.noteView = view; this.message = "Moved “" + previous[source].heading.heading + "”. Undo in the note restores the previous order.";
    this.app.metadataCache.updateOpenDocuments(); this.schedule();
  }
  private highlight(): void {
    const snapshot = this.snapshot, view = this.source(); let line = view?.editor.getCursor().line ?? -1;
    if (view?.getMode() === "preview" && view.containerEl.checkVisibility()) {
      const top = view.contentEl.getBoundingClientRect().top + 32, headings = [...view.previewEl.querySelectorAll<HTMLElement>("h1[data-source-line],h2[data-source-line],h3[data-source-line],h4[data-source-line],h5[data-source-line],h6[data-source-line]")];
      const visible = headings.findLast(heading => heading.getBoundingClientRect().top <= top) ?? headings[0]; line = visible ? Number(visible.dataset.sourceLine) : -1;
    }
    const active = snapshot?.headings.findLast(heading => heading.position.start.line <= line), key = active ? this.nodes.find(node => node.heading === active)?.key ?? "" : "", changed = key !== this.activeKey; this.activeKey = key;
    for (const row of this.rows()) { const selected = row.dataset.outlineNode === key; row.classList.toggle("is-active", selected); row.setAttribute("aria-selected", String(selected)); if (selected) { row.setAttribute("aria-current", "location"); } else { row.removeAttribute("aria-current"); } }
    if (changed && this.options.followCursor && view?.containerEl.checkVisibility() && view.editor.getValue() === snapshot?.text) {
      let node = this.nodes.find(node => node.key === key); const rows = this.rows(); let row: HTMLElement | undefined;
      while (node && !(row = rows.find(row => row.dataset.outlineNode === node!.key))) { node = node.parent ?? undefined; } row?.scrollIntoView({ block: "nearest" });
    }
  }
  private renderTree(): void {
    const snapshot = this.snapshot; if (!snapshot) { return; }
    const hadFocus = this.tree.contains(document.activeElement); this.nodes = outlineNodes(snapshot.headings, this.filtered() ? this.options.searchQuery : "");
    this.visibleNodes = unfoldedTreeRows(this.nodes, key => this.folded(key));
    const page = treePage(this.visibleNodes, this.focusKey, this.pageStart), positions = treeSiblingPositions(this.visibleNodes), fragment = document.createDocumentFragment(); this.pageStart = page.start;
    for (const node of page.items) {
      const row = document.createElement("div"); row.className = "outline-pane-row"; row.dataset.outlineNode = node.key; row.dataset.outlineGeneration = String(snapshot.id); row.setAttribute("role", "treeitem"); row.setAttribute("aria-level", String(node.depth)); row.style.setProperty("--outline-depth", String(node.depth - 1));
      const position = positions.get(node.key)!; row.setAttribute("aria-posinset", String(position.position)); row.setAttribute("aria-setsize", String(position.size));
      row.setAttribute("role", "treeitem"); if (!this.app.vault.readOnly && outlineMovable(snapshot.text, node.heading)) { row.draggable = true; row.dataset.propertyNoteDragSource = "heading"; }
      const label = outlineLabel(node.heading.heading), children = node.children.some(child => child.visible), fold = document.createElement("button"); fold.type = "button"; fold.tabIndex = -1; fold.className = "clickable-icon"; fold.dataset.outlineFold = node.key; fold.setAttribute("aria-label", "Toggle child headings: " + label); fold.append(icon(this.folded(node.key) ? "chevron-right" : "chevron-down")); if (!children) { fold.style.visibility = "hidden"; } else { row.setAttribute("aria-expanded", String(!this.folded(node.key))); }
      const title = document.createElement("button"); title.type = "button"; title.tabIndex = -1; title.className = "outline-heading"; title.dataset.outlineLine = String(node.heading.position.start.line); title.textContent = label || "(Untitled heading)";
      row.append(fold, title); fragment.append(row);
    }
    this.tree.replaceChildren(fragment); this.pager.hidden = page.total <= DISCOVERY_TREE_ROWS;
    this.status.textContent = this.message || (this.nodes.length ? `${this.nodes.filter(node => node.visible).length} headings` + (page.total > DISCOVERY_TREE_ROWS ? `. Showing ${page.start + 1}–${page.start + page.items.length} of ${page.total}; use Previous/Next or tree keys.` : ".") : "No headings found.");
    this.updateControls(); this.roving(); this.highlight(); if (hadFocus) { this.focus(); }
  }
  private key(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) { return; }
    if (this.interactive() && event.altKey && !event.ctrlKey && !event.metaKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const row = this.row(event.target); if (!row) { return; }
      event.preventDefault(); this.run(() => this.step(row.dataset.outlineNode!, Number(row.dataset.outlineGeneration), event.key === "ArrowUp" ? -1 : 1)); return;
    }
    if (this.interactive() && (event.key === "ContextMenu" || event.shiftKey && event.key === "F10")) {
      const row = this.row(event.target); if (row) { event.preventDefault(); const bounds = row.getBoundingClientRect(); this.moveMenu(row, new Menu(), { x: bounds.left, y: bounds.bottom }); } return;
    }
    if (!this.interactive() || event.altKey || (event.ctrlKey || event.metaKey) && event.key !== "Enter") { return; }
    const row = this.row(event.target), index = this.visibleNodes.findIndex(node => node.key === row?.dataset.outlineNode), node = this.nodes.find(node => node.key === row?.dataset.outlineNode); let target: string | undefined;
    if (!row && event.target !== this.tree) { return; }
    if (row && Number(row.dataset.outlineGeneration) !== this.snapshot?.id) { return; }
    if (event.key === "ArrowDown") { target = this.visibleNodes[Math.min(index + 1, this.visibleNodes.length - 1)]?.key; } else if (event.key === "ArrowUp") { target = this.visibleNodes[Math.max(0, index - 1)]?.key; }
    else if (event.key === "Home") { target = this.visibleNodes[0]?.key; } else if (event.key === "End") { target = this.visibleNodes.at(-1)?.key; }
    else if (node && event.key === "ArrowRight") { if (node.children.some(child => child.visible) && this.folded(node.key)) { this.toggle(node.key); } else { target = node.children.find(child => child.visible)?.key; } }
    else if (node && event.key === "ArrowLeft") { if (node.children.some(child => child.visible) && !this.folded(node.key)) { this.toggle(node.key); } else { target = node.parent?.key; } }
    else if (node && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); this.run(() => this.navigate(node.key, Number(row!.dataset.outlineGeneration), event.ctrlKey || event.metaKey)); return; }
    else { return; }
    event.preventDefault(); if (target) { this.focusNode(target); }
  }
}
