import { copyViewData, type ViewStateResult } from "./contracts";
import type { GlobalSearch } from "./discovery-views";
import { reportError } from "./dom";
import { icon } from "./icons";
import { mergeSearchQuery } from "./search-pane-model";
import { SearchView } from "./search-view";
import { importedTagFolds, tagNodes, tagSorts, tagsPaneState, type TagNode } from "./tags-pane-model";
import { compileTagFilter } from "./tag-filter";
import { DISCOVERY_TREE_ROWS, treeDataPage, treePage, treeSiblingPositions, unfoldedTreeRows } from "./discovery-tree";
import { ItemView } from "./views";
import type { WorkspaceLeaf } from "./workspace";

export class TagsPaneView extends ItemView {
  override icon = "tag";
  private options = tagsPaneState({});
  private readonly sourceRoot: string | null;
  private readonly controls = document.createElement("div");
  private readonly hierarchy = document.createElement("input");
  private readonly sort = document.createElement("select");
  private readonly filter = document.createElement("input");
  private readonly tree = document.createElement("div");
  private readonly pager = document.createElement("div");
  private readonly status = document.createElement("p");
  private readonly actions = new Map<string, HTMLButtonElement>();
  private readonly filteredFolds = new Set<string>();
  private nodes: TagNode[] = [];
  private visibleNodes: TagNode[] = [];
  private pageStart = 0;
  private revision = 0;
  private queued = false;
  private focusKey = "";
  private message = "";

  constructor(leaf: WorkspaceLeaf, private readonly search: GlobalSearch) {
    super(leaf); this.sourceRoot = this.app.vault.rootPath;
    this.contentEl.classList.add("tags-workspace"); this.contentEl.dataset.tagsPane = leaf.id;
    this.controls.className = "discovery-pane-controls";
    const label = document.createElement("label"); this.hierarchy.type = "checkbox"; this.hierarchy.dataset.tagsPaneHierarchy = "true"; label.append(this.hierarchy, "Nested tags"); this.controls.append(label);
    this.sort.dataset.tagsPaneSort = "true"; this.sort.setAttribute("aria-label", "Sort tags");
    for (const [value, text] of Object.entries(tagSorts)) { const option = document.createElement("option"); option.value = value; option.textContent = text; this.sort.append(option); }
    this.controls.append(this.sort);
    for (const [action, title, glyph] of [["filter", "Filter tags", "search"], ["collapse", "Collapse all tags", "collapse"], ["expand", "Expand all tags", "chevron-down"]]) {
      const button = document.createElement("button"); button.type = "button"; button.className = "clickable-icon"; button.dataset.tagsPaneAction = action; button.title = title; button.setAttribute("aria-label", title); button.append(icon(glyph)); this.actions.set(action, button); this.controls.append(button);
    }
    this.filter.type = "search"; this.filter.maxLength = 1024; this.filter.placeholder = "Filter tags..."; this.filter.setAttribute("aria-label", "Filter tags"); this.filter.dataset.tagsPaneSearch = "true";
    this.tree.className = "tags-pane-tree"; this.tree.setAttribute("role", "tree"); this.tree.setAttribute("aria-label", "Vault tags"); this.tree.tabIndex = 0;
    this.status.className = "discovery-status"; this.status.setAttribute("role", "status"); this.status.dataset.tagsPaneStatus = "true";
    this.pager.className = "discovery-pane-controls"; this.pager.hidden = true;
    for (const [direction, label] of [["previous", "Previous tags"], ["next", "Next tags"]]) {
      const button = document.createElement("button"); button.type = "button"; button.dataset.tagsPanePage = direction; button.textContent = label; this.pager.append(button);
    }
    this.options.foldedTags = this.sharedFolds() ?? [];
    this.contentEl.append(this.controls, this.filter, this.tree, this.pager, this.status);
    this.registerDomEvent(this.hierarchy, "change", () => this.run(() => { this.options.useHierarchy = this.hierarchy.checked; this.save(); this.render(); }));
    this.registerDomEvent(this.sort, "change", () => this.run(() => { this.options.sortOrder = tagsPaneState({ sortOrder: this.sort.value }).sortOrder; this.save(); this.render(); }));
    this.registerDomEvent(this.filter, "input", () => this.run(() => this.setFilter(this.filter.value)));
    this.registerDomEvent(this.pager, "click", event => {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tags-pane-page]") : null;
      if (button) { this.run(() => this.page(button.dataset.tagsPanePage === "next" ? 1 : -1)); }
    });
    this.registerDomEvent(this.controls, "click", event => {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-tags-pane-action]") : null;
      if (button) { this.run(() => this.action(button.dataset.tagsPaneAction!)); }
    });
    this.registerDomEvent(this.tree, "focusin", event => { const row = this.row(event.target); if (row) { this.focusKey = row.dataset.tagKey!; this.roving(); } });
    this.registerDomEvent(this.tree, "click", event => {
      const row = this.row(event.target); if (!row || !(event instanceof MouseEvent) || !(event.target instanceof Element)) { return; }
      const key = row.dataset.tagKey!, revision = Number(row.dataset.tagsGeneration), fold = Boolean(event.target.closest("[data-tags-pane-fold]"));
      this.run(() => { if (revision === this.revision) { return fold ? this.toggle(key) : this.open(key, event.ctrlKey || event.metaKey); } });
    });
    this.registerDomEvent(this.tree, "keydown", event => { if (event instanceof KeyboardEvent) { this.key(event); } });
    this.registerEvent(this.app.metadataCache.on("finished", () => this.schedule()));
    this.registerEvent(this.app.core.on("changed", () => { this.updateControls(); this.schedule(); }));
    this.registerEvent(this.app.workspace.on("layout-ready", () => this.schedule()));
    this.registerEvent(this.app.workspace.on("layout-change", () => { if (this.sort.disabled === this.interactive()) { this.updateControls(); this.schedule(); } }));
    this.register(() => { this.revision++; this.nodes = []; this.visibleNodes = []; this.pageStart = 0; this.filteredFolds.clear(); });
  }

  getViewType(): string { return "tag"; }
  getDisplayText(): string { return "Tags"; }
  override getState(): Record<string, unknown> { return { ...super.getState(), ...this.options, foldedTags: [...this.options.foldedTags] }; }
  override async setState(value: unknown, result: ViewStateResult): Promise<void> {
    const state = copyViewData(value), options = tagsPaneState(state);
    compileTagFilter(options.searchQuery);
    if (!Object.hasOwn(state, "foldedTags")) { options.foldedTags = this.sharedFolds() ?? []; }
    if (!this.owned()) { throw new Error("Set state on a current Tags workspace view."); }
    await super.setState(state, result); this.options = options; this.filteredFolds.clear(); this.updateControls(); this.schedule();
  }
  showSearch(): void {
    if (!this.interactive()) { throw new Error("Show the filter on a live Tags pane after current operations finish."); }
    this.options.showSearch = true; this.updateControls(); this.save(); this.filter.focus();
  }
  getFilter(): string { return this.options.searchQuery; }
  setFilter(query: string): void {
    if (!this.interactive()) { throw new Error("Set filters on a current Tags pane."); }
    compileTagFilter(query); this.options.searchQuery = query; if (query.trim()) { this.options.showSearch = true; } this.filteredFolds.clear(); this.pageStart = 0; this.focusKey = ""; this.save(); this.render();
  }
  getTree(offset = 0, limit = DISCOVERY_TREE_ROWS): { generation: number; total: number; items: { key: string; tag: string; count: number; parent: string | null; children: string[]; collapsed: boolean; matched: boolean }[] } {
    if (!this.owned()) { throw new Error("Read a current Tags tree."); }
    return { generation: this.revision, total: this.nodes.length, items: treeDataPage(this.nodes, offset, limit).map(node => ({ key: node.key, tag: node.tag, count: node.count,
      parent: node.parent?.key ?? null, children: node.children.map(child => child.key), collapsed: this.folded(node.key), matched: node.visible })) };
  }
  setCollapsed(tag: string, collapsed: boolean): boolean {
    if (!this.interactive() || typeof tag !== "string" || typeof collapsed !== "boolean") { return false; }
    const node = this.nodes.find(node => node.key === tag.toLowerCase()); if (!node?.children.length) { return false; }
    if (this.folded(node.key) !== collapsed) { this.toggle(node.key); } return this.folded(node.key) === collapsed;
  }
  focusTag(tag: string, generation = this.revision): boolean {
    if (!this.interactive() || generation !== this.revision || typeof tag !== "string") { return false; }
    return this.focusNode(tag.toLowerCase());
  }
  protected override async onOpen(): Promise<void> { this.updateControls(); this.schedule(); }
  override focus(): void { (this.rows().find(row => row.dataset.tagKey === this.focusKey) ?? this.rows()[0] ?? this.tree).focus(); }

  private owned(): boolean { return this.isLoaded && this.sourceRoot === this.app.vault.rootPath && this.leaf.view === this && this.containerEl.isConnected; }
  private interactive(): boolean { return this.owned() && Boolean(this.sourceRoot) && !this.app.changingVault && !this.app.core.busy && this.app.core.isEnabled("tag-pane") && !this.app.workspace.isChangingFiles && !this.app.workspace.isChangingLayout; }
  private run(action: () => unknown): void {
    if (!this.interactive()) { return; }
    Promise.resolve().then(() => { if (this.interactive()) { this.message = ""; return action(); } }).catch(error => {
      if (this.owned()) { this.status.textContent = error instanceof Error ? error.message : String(error); } reportError(error);
    });
  }
  private save(): void { if (this.owned()) { this.app.workspace.requestSaveLayout().catch(reportError); } }
  private schedule(): void {
    if (this.queued) { return; } this.queued = true;
    queueMicrotask(() => { this.queued = false; if (this.owned()) { this.run(() => this.render()); } });
  }
  private updateControls(): void {
    const enabled = this.interactive(); this.hierarchy.disabled = this.sort.disabled = this.filter.disabled = !enabled;
    this.hierarchy.checked = this.options.useHierarchy; this.sort.value = this.options.sortOrder; this.filter.hidden = !this.options.showSearch; this.filter.value = this.options.searchQuery;
    for (const [action, button] of this.actions) { button.disabled = !enabled || action !== "filter" && !this.options.useHierarchy; }
    this.actions.get("filter")!.setAttribute("aria-pressed", String(this.options.showSearch));
    this.tree.setAttribute("aria-disabled", String(!enabled)); this.tree.querySelectorAll<HTMLButtonElement>("button").forEach(button => { button.disabled = !enabled; });
    for (const button of this.pager.querySelectorAll<HTMLButtonElement>("button")) { button.disabled = !enabled || (button.dataset.tagsPanePage === "previous" ? this.pageStart === 0 : this.pageStart + DISCOVERY_TREE_ROWS >= this.visibleNodes.length); }
  }
  private row(target: EventTarget | null): HTMLElement | null { const row = target instanceof Element ? target.closest<HTMLElement>("[data-tag-key]") : null; return row && row.isConnected && this.tree.contains(row) ? row : null; }
  private rows(): HTMLElement[] { return [...this.tree.querySelectorAll<HTMLElement>("[data-tag-key]")]; }
  private roving(): void {
    const rows = this.rows(), selected = rows.find(row => row.dataset.tagKey === this.focusKey) ?? rows[0]; this.tree.tabIndex = rows.length ? -1 : 0;
    rows.forEach(row => { row.tabIndex = row === selected ? 0 : -1; });
  }
  private filtered(): boolean { return Boolean(this.options.searchQuery.trim()); }
  private folded(key: string): boolean { return this.filtered() ? this.filteredFolds.has(key) : this.options.foldedTags.includes(key); }
  private sharedFolds(): string[] | null {
    if (!this.sourceRoot || this.sourceRoot !== this.app.vault.rootPath) { return null; }
    try { return importedTagFolds(this.app.loadLocalStorage("tag-pane-fold")); } catch { return null; }
  }
  private persistFolds(): void {
    if (!this.owned()) { return; }
    try { this.app.saveLocalStorage("tag-pane-fold", [...this.options.foldedTags]); } catch { this.message = "Fold preferences are unavailable; this pane keeps its choices."; }
  }
  private focusNode(key: string): boolean {
    const index = this.visibleNodes.findIndex(node => node.key === key); if (index < 0) { return false; }
    this.focusKey = key;
    if (!this.rows().some(row => row.dataset.tagKey === key)) { this.pageStart = Math.floor(index / DISCOVERY_TREE_ROWS) * DISCOVERY_TREE_ROWS; this.render(); }
    this.roving(); this.rows().find(row => row.dataset.tagKey === key)?.focus(); return true;
  }
  private page(direction: number): void {
    const target = this.visibleNodes[Math.max(0, Math.min(this.visibleNodes.length - 1, this.pageStart + direction * DISCOVERY_TREE_ROWS))];
    if (target) { this.focusNode(target.key); }
  }
  private toggle(key: string): void {
    if (!this.nodes.some(node => node.key === key && node.children.some(child => child.visible))) { return; }
    const folds = this.filtered() ? this.filteredFolds : new Set(this.options.foldedTags);
    if (!folds.has(key) && (folds.size >= 4096 || key.length > 8192)) { this.status.textContent = "Expand tags before storing more folds; long tag names cannot be persisted."; return; }
    folds.has(key) ? folds.delete(key) : folds.add(key);
    if (!this.filtered()) { this.options.foldedTags = [...folds]; this.persistFolds(); this.save(); }
    this.focusKey = key; this.render();
  }
  private action(action: string): void {
    if (action === "filter") { this.options.showSearch = !this.options.showSearch; if (!this.options.showSearch) { this.options.searchQuery = ""; } this.filteredFolds.clear(); }
    if (action === "expand") { if (this.filtered()) { this.filteredFolds.clear(); } else { this.options.foldedTags = []; } }
    if (action === "collapse") {
      const keys = this.nodes.filter(node => node.children.some(child => child.visible)).map(node => node.key);
      if (keys.length > 4096 || keys.some(key => key.length > 8192)) { this.status.textContent = "Collapse all exceeds saved fold limits. Filter the tag list first."; return; }
      if (this.filtered()) { keys.forEach(key => this.filteredFolds.add(key)); } else { this.options.foldedTags = keys; }
    }
    if (!this.filtered() && action !== "filter") { this.persistFolds(); }
    this.save(); this.updateControls(); this.render(); if (action === "filter" && this.options.showSearch) { this.filter.focus(); }
  }
  private async open(key: string, modified: boolean): Promise<void> {
    const node = this.nodes.find(node => node.key === key); if (!node) { return; }
    if (this.app.core.getEnabledPluginById("global-search") !== this.search) { throw new Error("Enable Search to open tag results."); }
    this.app.metadataCache.updateOpenDocuments();
    if (!Object.keys(this.app.metadataCache.getTags()).some(tag => tag.toLowerCase() === key || tag.toLowerCase().startsWith(key + "/"))) { this.message = "This tag changed; the list has been refreshed."; this.render(); return; }
    const workspace = this.app.workspace, leaves = workspace.getLeavesOfType("search").filter(leaf => leaf.view instanceof SearchView);
    let leaf = leaves.find(leaf => leaf.getRoot() === workspace.leftSplit && leaf.parent.children[leaf.parent.currentTab] === leaf) ?? leaves[0];
    if (!leaf) {
      leaf = workspace.getLeftLeaf(false);
      await leaf.setViewState({ type: "search", state: { query: mergeSearchQuery(this.search.getGlobalSearchQuery(), "tag:" + node.tag, modified) }, active: false });
    } else {
      const view = leaf.view; if (!(view instanceof SearchView)) { throw new Error("The selected Search provider changed."); }
      view.setQuery(mergeSearchQuery(view.getQuery(), "tag:" + node.tag, modified));
    }
    if (!this.interactive() || !(leaf.view instanceof SearchView)) { return; }
    const view = leaf.view; await workspace.revealLeaf(leaf);
    if (!this.interactive() || leaf.view !== view || this.app.core.getEnabledPluginById("global-search") !== this.search) { return; }
    if (leaf.getRoot() === workspace.leftSplit) { this.app.sidebars.show("workspace-left"); }
    view.focus();
  }
  private render(): void {
    if (!this.interactive()) { this.updateControls(); return; }
    const hadFocus = this.tree.contains(document.activeElement); this.nodes = tagNodes(this.app.metadataCache.getTags(), this.options); this.revision++;
    this.visibleNodes = unfoldedTreeRows(this.nodes, key => this.folded(key));
    const page = treePage(this.visibleNodes, this.focusKey, this.pageStart), positions = treeSiblingPositions(this.visibleNodes), fragment = document.createDocumentFragment(); this.pageStart = page.start;
    for (const node of page.items) {
      const row = document.createElement("div"); row.className = "tags-pane-row"; row.dataset.tagKey = node.key; row.dataset.tagsGeneration = String(this.revision); row.setAttribute("role", "treeitem"); row.setAttribute("aria-level", String(node.depth)); row.style.setProperty("--tag-depth", String(node.depth - 1));
      const position = positions.get(node.key)!; row.setAttribute("aria-posinset", String(position.position)); row.setAttribute("aria-setsize", String(position.size));
      const children = node.children.some(child => child.visible), fold = document.createElement("button"); fold.type = "button"; fold.tabIndex = -1; fold.className = "clickable-icon"; fold.dataset.tagsPaneFold = node.key; fold.setAttribute("aria-label", "Toggle child tags: " + node.tag); fold.append(icon(this.folded(node.key) ? "chevron-right" : "chevron-down"));
      if (children) { row.setAttribute("aria-expanded", String(!this.folded(node.key))); } else { fold.style.visibility = "hidden"; }
      const title = document.createElement("button"); title.type = "button"; title.tabIndex = -1; title.className = "tag-pane-tag-text"; title.dataset.paneTag = node.tag; title.title = node.tag;
      const name = node.tag.slice(1), slash = name.lastIndexOf("/");
      if (!this.options.useHierarchy && slash >= 0) { const parent = document.createElement("span"); parent.className = "tag-pane-tag-parent"; parent.textContent = name.slice(0, slash + 1); title.append(parent); }
      title.append(document.createTextNode(slash >= 0 ? name.slice(slash + 1) : name));
      const badge = document.createElement("span"); badge.className = "tag-pane-tag-count"; badge.dataset.paneTagCount = node.tag; badge.textContent = String(node.count); badge.setAttribute("aria-label", node.count + " indexed occurrences");
      row.append(fold, title, badge); fragment.append(row);
    }
    this.tree.replaceChildren(fragment); this.pager.hidden = page.total <= DISCOVERY_TREE_ROWS;
    this.status.textContent = this.message || (this.nodes.some(node => node.visible) ? `${this.nodes.filter(node => node.visible).length} tags.` + (page.total > DISCOVERY_TREE_ROWS ? ` Showing ${page.start + 1}–${page.start + page.items.length} of ${page.total}; use Previous/Next or tree keys.` : "") : this.nodes.length ? "No tags match this filter." : "No tags found.");
    this.updateControls(); this.roving(); if (hadFocus) { this.focus(); }
  }
  private key(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || !this.interactive() || event.altKey || (event.ctrlKey || event.metaKey) && event.key !== "Enter") { return; }
    const row = this.row(event.target), index = this.visibleNodes.findIndex(node => node.key === row?.dataset.tagKey), node = this.nodes.find(node => node.key === row?.dataset.tagKey); let target: string | undefined;
    if (!row && event.target !== this.tree) { return; }
    if (row && Number(row.dataset.tagsGeneration) !== this.revision) { return; }
    if (event.key === "ArrowDown") { target = this.visibleNodes[Math.min(index + 1, this.visibleNodes.length - 1)]?.key; }
    else if (event.key === "ArrowUp") { target = this.visibleNodes[Math.max(index - 1, 0)]?.key; }
    else if (event.key === "Home") { target = this.visibleNodes[0]?.key; }
    else if (event.key === "End") { target = this.visibleNodes.at(-1)?.key; }
    else if (node && event.key === "ArrowLeft") { if (node.children.some(child => child.visible) && !this.folded(node.key)) { this.run(() => this.toggle(node.key)); } else { target = node.parent?.key; } }
    else if (node && event.key === "ArrowRight") { if (node.children.some(child => child.visible) && this.folded(node.key)) { this.run(() => this.toggle(node.key)); } else { target = node.children.find(child => child.visible)?.key; } }
    else if (node && (event.key === "Enter" || event.key === " ")) { this.run(() => this.open(node.key, event.ctrlKey || event.metaKey)); }
    else { return; }
    event.preventDefault(); event.stopPropagation(); if (target) { this.focusNode(target); }
  }
}
