import type { App } from "./app";
import { element, reportError } from "./dom";
import { explorerSorts, explorerState, type ExplorerState } from "./file-explorer-model";
import { iconButton } from "./icons";
import { Menu } from "./menu";
import { fileToolbarActions, setFoldButtonState, setToolbarToggleState } from "./navigation-controls";

/** The Razor tree retains its owner; only these controls and their view preferences belong to JavaScript. */
export class SidebarExplorer {
  private readonly tree: HTMLElement;
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly writtenFolds = new WeakMap<HTMLDetailsElement, boolean>();
  private knownFolders = new Set<string>();
  private root: string | null = null;
  private options: ExplorerState = explorerState({});
  private retained: Record<string, unknown> = {};
  private lastSort = "";
  private pending: Promise<void> = Promise.resolve();
  private menu: Menu | null = null;
  private scheduled = false;
  private revealOnReady = true;

  constructor(private readonly app: App) {
    const host = element("sidebar-file-controls");
    this.tree = element("file-explorer-view").querySelector<HTMLElement>(".file-tree")!;
    const toolbar = document.createElement("div");
    toolbar.className = "nav-header navigation-controls";
    toolbar.setAttribute("role", "group"); toolbar.setAttribute("aria-label", "Files controls");
    for (const action of fileToolbarActions) {
      const button = iconButton(action.icon, action.label, event => {
        if (action.id === "sort") { this.openSort(event); }
        else { this.run(() => this.action(action.id)); }
      });
      button.dataset.sidebarExplorerAction = action.id;
      if (action.id === "new-note" || action.id === "new-folder") { button.id = action.id; }
      this.buttons.set(action.id, button); toolbar.append(button);
    }
    host.append(toolbar);
    this.tree.addEventListener("toggle", event => {
      const folder = event.target;
      if (!(folder instanceof HTMLDetailsElement) || !folder.dataset.folderPath || !this.usable()) { return; }
      const written = this.writtenFolds.get(folder); this.writtenFolds.delete(folder);
      if (written === folder.open) { return; }
      this.storeFolds(); this.syncButtons();
    }, true);
    new MutationObserver(() => this.schedule()).observe(this.tree, { childList: true, subtree: true });
    this.app.vault.on("snapshot-changed", () => this.schedule());
    this.app.workspace.on("layout-ready", () => { this.revealOnReady = true; this.schedule(); });
    this.app.workspace.on("layout-change", () => this.schedule());
    this.app.workspace.on("file-open", () => { if (this.options.autoReveal && this.usable()) { this.reveal(false); } this.schedule(); });
    this.app.core.on("changed", () => this.schedule());
    this.app.registerLeaveGuard(async () => { await this.pending; this.menu?.hide(); this.menu = null; });
    this.schedule();
  }

  private usable(root = this.root): boolean {
    return !!root && root === this.app.vault.rootPath && this.root === root && !this.app.changingVault
      && this.app.workspace.layoutReady && !this.app.workspace.isChangingLayout && !this.app.workspace.isChangingFiles
      && this.app.core.isEnabled("file-explorer") && !this.app.core.busy;
  }
  private run(action: () => void | Promise<void>): void {
    const root = this.root;
    const operation = this.pending.catch(() => {}).then(async () => {
      if (!this.usable(root)) { throw new Error("These Files controls belong to an inactive vault."); }
      await action();
    });
    // Drain presentation actions without making an already reported refusal poison
    // future vault/window leave guards. Actual command/save failures still reach Core.
    this.pending = operation.then(() => {}, () => {});
    this.app.core.run(() => operation).catch(reportError);
  }
  private schedule(): void {
    if (this.scheduled) { return; } this.scheduled = true;
    queueMicrotask(() => { this.scheduled = false; this.sync().catch(reportError); });
  }
  private async sync(): Promise<void> {
    const root = this.app.vault.rootPath;
    if (root !== this.root) { this.menu?.hide(); this.menu = null; this.root = root; this.knownFolders.clear(); this.lastSort = ""; this.revealOnReady = true; }
    if (root && this.app.workspace.layoutReady && !this.app.changingVault) {
      const retained = this.app.workspace.getViewOptions("file-explorer-sidebar");
      this.options = explorerState(retained); this.retained = retained;
    }
    this.syncButtons(); if (!this.usable()) { this.menu?.hide(); this.menu = null; return; }
    for (const folder of this.folders()) {
      const path = folder.dataset.folderPath!;
      if (!this.knownFolders.has(path)) { this.setOpen(folder, !this.options.collapsedFolders.includes(path)); }
    }
    this.knownFolders = new Set(this.folders().map(folder => folder.dataset.folderPath!));
    if (this.revealOnReady) { this.revealOnReady = false; if (this.options.autoReveal) { this.reveal(false); } }
    const sort = root + "\0" + this.options.sortOrder;
    if (sort !== this.lastSort) {
      const selected = this.options.sortOrder;
      await this.app.dotNet.invokeMethodAsync("OnFileExplorerSortChanged", root, selected);
      if (this.usable(root) && this.options.sortOrder === selected) { this.lastSort = sort; }
    }
    this.syncButtons();
  }
  private syncButtons(): void {
    const enabled = this.usable(), file = this.app.workspace.getActiveFile();
    for (const [id, button] of this.buttons) {
      button.disabled = !enabled || (id === "new-note" || id === "new-folder") && this.app.vault.readOnly
        || (id === "reveal" || id === "file-actions") && !file;
    }
    setToolbarToggleState(this.buttons.get("auto-reveal")!, this.options.autoReveal);
    const folders = this.folders();
    setFoldButtonState(this.buttons.get("collapse")!, folders.length > 0 && folders.every(folder => !folder.open), "folders");
    this.buttons.get("collapse")!.disabled = !enabled || !folders.length;
    this.buttons.get("sort")!.dataset.sortOrder = this.options.sortOrder;
  }
  private folders(): HTMLDetailsElement[] { return Array.from(this.tree.querySelectorAll<HTMLDetailsElement>("details[data-folder-path]")); }
  private setOpen(folder: HTMLDetailsElement, open: boolean): void {
    if (folder.open !== open) { this.writtenFolds.set(folder, open); folder.open = open; }
  }
  private save(): void { this.app.workspace.setViewOptions("file-explorer-sidebar", { ...this.retained, ...this.options, collapsedFolders: [...this.options.collapsedFolders] }); }
  private storeFolds(): void {
    const folds = this.folders().filter(folder => !folder.open).map(folder => folder.dataset.folderPath!);
    if (folds.length > 4096) { throw new Error("Collapse fewer than 4,097 folders before saving Files preferences."); }
    this.options.collapsedFolders = folds; this.save();
  }
  foldAll(collapsed: boolean): void {
    if (!this.usable()) { throw new Error("Wait for this Files sidebar to finish loading."); }
    const folders = this.folders();
    if (collapsed && folders.length > 4096) { throw new Error("Collapse all exceeds the saved Files fold limit."); }
    for (const folder of folders) { this.setOpen(folder, !collapsed); }
    this.storeFolds(); this.syncButtons();
  }
  private reveal(focus: boolean): void {
    const file = this.app.workspace.getActiveFile(); if (!file) { return; }
    const entry = this.tree.querySelector<HTMLElement>(`[data-note-path="${CSS.escape(file.path)}"]`); if (!entry) { return; }
    for (let parent = entry.parentElement; parent && parent !== this.tree; parent = parent.parentElement) { if (parent instanceof HTMLDetailsElement) { this.setOpen(parent, true); } }
    entry.scrollIntoView({ block: "nearest" }); if (focus) { entry.focus(); } this.storeFolds(); this.syncButtons();
  }
  private async action(id: string): Promise<void> {
    if ((id === "new-note" || id === "new-folder") && this.app.vault.readOnly) { throw new Error("This vault is read-only."); }
    if (id === "new-note") { await this.app.commands.executeCommandById("workspace:new-file"); }
    else if (id === "new-folder") { await this.app.commands.executeCommandById("file-explorer:new-folder"); }
    else if (id === "refresh") { await this.app.commands.executeCommandById("file-explorer:refresh"); }
    else if (id === "file-actions") { await this.app.commands.executeCommandById("file-explorer:file-actions"); }
    else if (id === "reveal") { this.reveal(true); }
    else if (id === "auto-reveal") { this.options.autoReveal = !this.options.autoReveal; if (this.options.autoReveal) { this.reveal(false); } this.save(); this.syncButtons(); }
    else if (id === "collapse") { this.foldAll(this.folders().some(folder => folder.open)); }
  }
  onPaneMenu(menu: Menu, ownerCurrent: () => boolean = () => true): void {
    const root = this.root, vault = this.app.vault, vaultRoot = vault.getRoot(), file = this.app.workspace.getActiveFile(), path = file?.path;
    const current = (): boolean => ownerCurrent() && this.app.vault === vault && vault.getRoot() === vaultRoot && this.usable(root);
    menu.addItem(item => { item.setTitle("Sort files").setIcon("sort-asc").setSection("view").setDisabled(!current()); this.addSortItems(item.setSubmenu(), ownerCurrent); });
    for (const [id, label, glyph] of [["refresh", "Refresh files", "refresh"], ["reveal", "Reveal active file", "arrow-right"], ["file-actions", "Current file actions", "more"], ["auto-reveal", "Auto-reveal active file", "gallery-vertical"], ["collapse", "Collapse all folders", "chevrons-down-up"], ["expand", "Expand all folders", "chevrons-up-down"]]) {
      menu.addItem(item => {
        const requireCurrent = (): void => {
          if (!current()) { throw new Error("This Files menu belongs to an inactive vault. Open it again."); }
          if ((id === "reveal" || id === "file-actions") && (!file || file.path !== path || this.app.workspace.getActiveFile() !== file || vault.getFileByPath(path!) !== file)) { throw new Error("The current file changed. Open the Files menu again."); }
        };
        item.setTitle(label).setIcon(glyph).setSection("view").setDisabled(!current() || (id === "reveal" || id === "file-actions") && !file)
          .onClick(() => {
            requireCurrent();
            this.run(() => {
              requireCurrent();
              if (id === "collapse" || id === "expand") { this.foldAll(id === "collapse"); }
              else { return this.action(id); }
            });
          });
        if (id === "auto-reveal") { item.setChecked(this.options.autoReveal); }
        item.dom.dataset.sidebarExplorerAction = id;
      });
    }
  }
  private openSort(event: MouseEvent): void {
    if (!this.usable()) { return; }
    this.menu?.hide();
    const menu = this.menu = Menu.forEvent(event);
    this.addSortItems(menu);
    const button = this.buttons.get("sort")!, bounds = button.getBoundingClientRect(); menu.showAtPosition({ x: bounds.left, y: bounds.bottom }, button.ownerDocument);
  }
  private addSortItems(menu: Menu, ownerCurrent: () => boolean = () => true): void {
    const root = this.root, vault = this.app.vault, vaultRoot = vault.getRoot();
    const current = (): boolean => ownerCurrent() && this.app.vault === vault && vault.getRoot() === vaultRoot && this.usable(root);
    for (const [sort, label] of Object.entries(explorerSorts)) {
      menu.addItem(item => {
        item.setTitle(label).setChecked(sort === this.options.sortOrder).setDisabled(!current()).onClick(() => {
          if (!current()) { throw new Error("This Files sort menu belongs to an inactive vault."); }
          this.run(async () => {
            if (!current()) { throw new Error("This Files sort menu belongs to an inactive vault."); }
            await this.app.dotNet.invokeMethodAsync("OnFileExplorerSortChanged", root, sort);
            if (!current()) { return; }
            this.options.sortOrder = explorerState({ sortOrder: sort }).sortOrder; this.lastSort = root + "\0" + sort; this.save(); this.syncButtons();
          });
        }); item.dom.dataset.explorerSort = sort;
      });
    }
  }
}
