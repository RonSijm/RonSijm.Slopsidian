import type { App } from "./app";
import { icon } from "./icons";
import { Modal } from "./ui";
import { TAbstractFile, TFile, TFolder } from "./vault";
import type { FileRemovalReceipt } from "./file-removal-model";
import { createDeletionPreview, type DeletionPreview } from "./deletion-previews";

export class FileDeletionModal extends Modal {
  doNotAskAgain = false;
  private resolve: ((accepted: boolean) => void) | null = null;
  constructor(app: App, file: TAbstractFile, trash: unknown, private readonly current: () => boolean, mobile = false) {
    super(app); const doc = this.contentEl.ownerDocument;
    this.setTitle(file instanceof TFolder ? "Delete folder" : "Delete file"); this.containerEl.dataset.deletionConfirmation = "";
    const paragraph = (text: string, warning = false): void => { const p = doc.createElement("p"); p.textContent = text; p.className = warning ? "mod-warning" : "u-break-word"; this.contentEl.append(p); };
    paragraph('Are you sure you want to delete “' + file.name + '”?');
    if (trash === "system") { paragraph("It will be moved to your system trash."); }
    else if (trash === "local") { paragraph("It will be moved to your Obsidian trash, which is located in the “.trash” hidden folder in your vault."); }
    else if (trash === "none") { paragraph("The file will be permanent deleted.", true); }
    if (file instanceof TFolder && file.children.length) { paragraph("This folder is not empty.", true); paragraph("If you continue, all files inside this folder will be deleted.", true); }
    if (file instanceof TFile) { const count = app.metadataCache.getBacklinksForFile(file).count(); if (count > 0) { paragraph((count === 1 ? "There is currently " + count + " link" : "There are currently " + count + " links") + " pointing to this file.", true); } }
    const buttons = doc.createElement("div"); buttons.className = "modal-button-container";
    if (!mobile) {
      const label = doc.createElement("label"), checkbox = doc.createElement("input"); label.className = "mod-checkbox"; checkbox.type = "checkbox"; checkbox.tabIndex = -1; checkbox.dataset.deletionDoNotAskAgain = "";
      checkbox.addEventListener("change", () => { if (this.canAct()) { this.doNotAskAgain = checkbox.checked; } });
      label.append(checkbox, doc.createTextNode("Don't ask again")); buttons.append(label);
    }
    const button = (action: string, title: string): HTMLButtonElement => { const b = doc.createElement("button"); b.type = "button"; b.dataset.deletionAction = action; b.textContent = title; buttons.append(b); return b; };
    const confirm = button("confirm", "Delete"); confirm.className = "mod-warning"; confirm.addEventListener("click", () => this.accept());
    button("cancel", "Cancel").addEventListener("click", () => this.close()); this.contentEl.append(buttons);
    this.scope.register([], "Enter", () => { this.accept(); return false; });
    this.containerEl.addEventListener("click", event => { if (event.target === this.containerEl && !event.defaultPrevented) { this.close(); } });
  }
  prompt(document: Document): Promise<boolean> { const promise = new Promise<boolean>(resolve => { this.resolve = resolve; }); this.open(document); return promise; }
  private canAct(): boolean { return this.isOpen && this.containerEl.isConnected && [...this.containerEl.ownerDocument.querySelectorAll(".modal-container")].at(-1) === this.containerEl && this.current(); }
  private accept(): void { if (!this.canAct()) { this.close(); return; } const resolve = this.resolve; this.resolve = null; resolve?.(true); super.close(); }
  override onClose(): void { const resolve = this.resolve; this.resolve = null; resolve?.(false); }
  release(): void { super.close(); }
  async whenIdle(): Promise<void> {}
}

interface FolderNode { path: string; name: string; folders: Map<string, FolderNode>; files: TFile[] }
/** Tree and gallery share the same identity-keyed selection; deleting the note precedes this optional picker. */
export class AttachmentDeletionModal extends Modal {
  private resolve: ((accepted: boolean) => void) | null = null;
  private readonly checked = new Set<TFile>();
  private readonly tree: HTMLDivElement;
  private readonly gallery: HTMLDivElement;
  private readonly treeButton: HTMLButtonElement;
  private readonly galleryButton: HTMLButtonElement;
  private readonly status: HTMLParagraphElement;
  private readonly buttons: HTMLButtonElement[] = [];
  private readonly folderChecks: { input: HTMLInputElement; files: TFile[] }[] = [];
  private readonly fileChecks = new Map<TFile, HTMLInputElement[]>();
  private readonly galleryRows = new Map<TFile, HTMLElement>();
  private readonly previewContainers = new Map<TFile, HTMLElement>();
  private readonly previews = new Map<TFile, DeletionPreview>();
  private readonly disposing = new Set<TFile>();
  private readonly previewTasks = new Set<Promise<void>>();
  private readonly previewErrors: unknown[] = [];
  private task: Promise<void> | null = null;
  private released = false;
  constructor(app: App, private readonly files: readonly TFile[], private readonly current: () => boolean,
    private readonly removeSelected: (files: readonly TFile[]) => Promise<void>, private readonly receipts: () => readonly FileRemovalReceipt[],
    private readonly previewCurrent: () => boolean = current) {
    super(app); const doc = this.contentEl.ownerDocument;
    this.setTitle("Delete file attachments?"); this.containerEl.dataset.deletionAttachments = ""; this.modalEl.classList.add("mod-scrollable-content", "mod-file-browser");
    const description = doc.createElement("p"); description.className = "file-browser-description";
    description.textContent = files.length === 1 ? "This attachment is no longer used in any notes. Would you like to delete it?" : "These " + files.length + " attachments are no longer used in any notes. Would you like to delete them?";
    const toolbar = doc.createElement("div"); toolbar.className = "modal-view-options-toolbar";
    const viewButton = (mode: string, title: string, name: string): HTMLButtonElement => {
      const button = doc.createElement("button"); button.type = "button"; button.className = "clickable-icon modal-view-option"; button.title = title; button.setAttribute("aria-label", title); button.dataset.deletionView = mode;
      button.append(icon(name)); button.addEventListener("click", () => this.setView(mode === "tree" ? "tree" : "gallery")); toolbar.append(button); this.buttons.push(button); return button;
    };
    this.treeButton = viewButton("tree", "File tree", "list"); this.galleryButton = viewButton("gallery", "Gallery", "image");
    const views = doc.createElement("div"); views.className = "file-browser-views";
    this.tree = doc.createElement("div"); this.tree.className = "file-tree"; this.tree.dataset.deletionTree = "";
    this.gallery = doc.createElement("div"); this.gallery.className = "attachments-gallery"; this.gallery.dataset.deletionGallery = ""; views.append(this.tree, this.gallery);
    const root: FolderNode = { path: "", name: "", folders: new Map(), files: [] };
    for (const file of files) {
      this.checked.add(file); let folder = root; const segments = file.path.split("/"); segments.pop();
      for (const name of segments) { let child = folder.folders.get(name); if (!child) { child = { path: folder.path ? folder.path + "/" + name : name, name, folders: new Map(), files: [] }; folder.folders.set(name, child); } folder = child; }
      folder.files.push(file);
    }
    const descendants = (folder: FolderNode): TFile[] => [...folder.files, ...[...folder.folders.values()].flatMap(descendants)];
    const addCheck = (file: TFile, input: HTMLInputElement): void => { const checks = this.fileChecks.get(file) ?? []; checks.push(input); this.fileChecks.set(file, checks); };
    const render = (folder: FolderNode, container: HTMLElement): void => {
      for (const node of [...folder.folders.values()].sort((a, b) => a.name.localeCompare(b.name))) {
        const item = doc.createElement("div"); item.className = "file-tree-item mod-folder"; item.dataset.deletionFolder = node.path;
        const row = doc.createElement("div"); row.className = "tree-item-self file-tree-item";
        const children = doc.createElement("div"); children.className = "tree-item-children"; children.style.paddingInlineStart = "16px";
        const disclosure = doc.createElement("button"); disclosure.type = "button"; disclosure.className = "clickable-icon"; disclosure.setAttribute("aria-label", "Collapse " + node.name); disclosure.setAttribute("aria-expanded", "true"); disclosure.dataset.deletionFolderToggle = node.path; disclosure.append(icon("chevron-down"));
        disclosure.addEventListener("click", () => { if (this.task || !this.canAct()) { return; } children.hidden = !children.hidden; disclosure.setAttribute("aria-expanded", String(!children.hidden)); disclosure.setAttribute("aria-label", (children.hidden ? "Expand " : "Collapse ") + node.name); }); this.buttons.push(disclosure);
        const label = doc.createElement("label"), checkbox = doc.createElement("input"); checkbox.type = "checkbox"; checkbox.dataset.deletionFolderCheck = node.path;
        const childrenFiles = descendants(node); this.folderChecks.push({ input: checkbox, files: childrenFiles });
        checkbox.addEventListener("change", () => { if (this.task || !this.canAct()) { return; } for (const file of childrenFiles) { if (checkbox.checked) { this.checked.add(file); } else { this.checked.delete(file); } } this.sync(); });
        label.append(checkbox, icon("folder"), doc.createTextNode(node.name)); row.append(disclosure, label); item.append(row, children); container.append(item); render(node, children);
      }
      for (const file of [...folder.files].sort((a, b) => a.name.localeCompare(b.name))) {
        const label = doc.createElement("label"); label.className = "tree-item-self file-tree-item"; label.dataset.deletionAttachmentPath = file.path;
        const checkbox = doc.createElement("input"); checkbox.type = "checkbox"; checkbox.dataset.deletionFileCheck = file.path; addCheck(file, checkbox);
        checkbox.addEventListener("change", () => { if (this.task || !this.canAct()) { return; } if (checkbox.checked) { this.checked.add(file); } else { this.checked.delete(file); } this.sync(); });
        label.append(checkbox, icon("file"), doc.createTextNode(file.name)); container.append(label);
      }
    }; render(root, this.tree);
    for (const file of files) {
      const row = doc.createElement("div"); row.className = "download-attachment-item"; row.tabIndex = 0; row.setAttribute("role", "checkbox"); row.setAttribute("aria-label", file.path); row.title = file.name; row.dataset.deletionGalleryPath = file.path;
      const checkbox = doc.createElement("input"); checkbox.type = "checkbox"; checkbox.tabIndex = -1; checkbox.setAttribute("aria-label", file.path); checkbox.addEventListener("click", event => event.stopPropagation());
      checkbox.addEventListener("change", () => { if (!this.task && this.canAct() && !this.isRemoved(file)) { if (checkbox.checked) { this.checked.add(file); } else { this.checked.delete(file); } this.sync(); } }); addCheck(file, checkbox);
      const preview = doc.createElement("div"); preview.className = "download-attachment-embed";
      preview.append(icon("file")); this.previewContainers.set(file, preview);
      const title = doc.createElement("div"); title.className = "file-tree-item-title"; title.textContent = file.name;
      const toggle = (): void => { if (this.task || !this.canAct() || this.isRemoved(file)) { return; } if (this.checked.has(file)) { this.checked.delete(file); } else { this.checked.add(file); } this.sync(); };
      row.addEventListener("click", event => { if (event.button === 0 && !event.defaultPrevented) { toggle(); } });
      row.addEventListener("keydown", event => { if ((event.key === " " || event.key === "Enter") && !event.defaultPrevented) { event.preventDefault(); event.stopPropagation(); toggle(); } });
      row.append(checkbox, preview, title); this.gallery.append(row); this.galleryRows.set(file, row);
    }
    this.status = doc.createElement("p"); this.status.dataset.deletionStatus = ""; this.status.setAttribute("role", "status");
    const buttons = doc.createElement("div"); buttons.className = "modal-button-container";
    const button = (action: string, title: string): HTMLButtonElement => { const b = doc.createElement("button"); b.type = "button"; b.dataset.deletionAction = action; b.textContent = title; buttons.append(b); this.buttons.push(b); return b; };
    const confirm = button("confirm", "Delete"); confirm.className = "mod-warning"; confirm.addEventListener("click", () => this.accept()); button("cancel", "Cancel").addEventListener("click", () => this.close());
    this.contentEl.append(description, toolbar, views, this.status, buttons); this.scope.register([], "Enter", () => { this.accept(); return false; }); this.setView("tree"); this.sync();
  }
  getCheckedFiles(): TFile[] { return this.files.filter(file => this.checked.has(file) && !this.isRemoved(file)); }
  private canAct(): boolean { return this.isOpen && this.containerEl.isConnected && [...this.containerEl.ownerDocument.querySelectorAll(".modal-container")].at(-1) === this.containerEl && this.current(); }
  private isRemoved(file: TFile): boolean { return this.receipts().some(receipt => receipt.path === file.path); }
  setView(mode: "tree" | "gallery"): void {
    if (this.task || this.released || this.isOpen && !this.canAct()) { return; } this.tree.hidden = mode !== "tree"; this.gallery.hidden = mode !== "gallery";
    this.treeButton.classList.toggle("is-active", mode === "tree"); this.galleryButton.classList.toggle("is-active", mode === "gallery"); this.treeButton.setAttribute("aria-pressed", String(mode === "tree")); this.galleryButton.setAttribute("aria-pressed", String(mode === "gallery")); this.sync();
    if (mode === "gallery" && this.isOpen) { this.loadPreviews(); }
  }
  private trackPreview(task: Promise<void>): void {
    const observed = task.then(() => {}, error => {
      this.previewErrors.push(error);
      if (!this.released && this.isOpen && this.containerEl.isConnected) { this.status.textContent = "An attachment preview could not finish: " + (error instanceof Error ? error.message : String(error)); }
    });
    this.previewTasks.add(observed); void observed.then(() => this.previewTasks.delete(observed));
  }
  private loadPreviews(): void {
    for (const [file, container] of this.previewContainers) {
      if (this.isRemoved(file) || !this.current()) { continue; }
      const previous = this.previews.get(file);
      if (previous) {
        if (container.dataset.deletionPreview === "retired" && !this.disposing.has(file)) {
          this.disposing.add(file);
          this.trackPreview(previous.dispose().then(() => {
            if (this.previews.get(file) !== previous) { return; }
            this.previews.delete(file); this.disposing.delete(file);
            if (!this.released && this.isOpen && !this.gallery.hidden && !this.task && this.current()) { this.loadPreviews(); }
          }));
        }
        continue;
      }
      const path = file.path;
      try {
        const preview = createDeletionPreview(this.app, file, container, () => !this.released && this.isOpen && this.containerEl.isConnected && this.previewCurrent()
          && !this.isRemoved(file) && file.path === path && this.app.vault.getFileByPath(path) === file);
        this.previews.set(file, preview); this.trackPreview(preview.ready);
      } catch (error) { this.previewErrors.push(error); this.status.textContent = "An attachment preview could not start: " + (error instanceof Error ? error.message : String(error)); }
    }
  }
  private disposePreview(file: TFile): void {
    const preview = this.previews.get(file); if (!preview || this.disposing.has(file)) { return; }
    this.disposing.add(file); this.trackPreview(Promise.resolve().then(() => preview.dispose()));
  }
  /** Receipts retire preview resources immediately, before later selected files finish. */
  refreshReceipts(): void { this.sync(); }
  async whenIdle(): Promise<void> {
    while (this.task || this.previewTasks.size) { await Promise.all([...(this.task ? [this.task.then(() => {}, () => {})] : []), ...this.previewTasks]); }
    if (this.previewErrors.length) { throw new AggregateError(this.previewErrors, "Attachment previews or their cleanup could not finish."); }
  }
  private sync(): void {
    for (const [file, inputs] of this.fileChecks) { const removed = this.isRemoved(file); if (removed) { this.disposePreview(file); } for (const input of inputs) { input.checked = this.checked.has(file) && !removed; input.disabled = !!this.task || removed; } const row = this.galleryRows.get(file); row?.classList.toggle("is-selected", this.checked.has(file) && !removed); row?.setAttribute("aria-checked", String(this.checked.has(file) && !removed)); row?.setAttribute("aria-disabled", String(removed)); }
    for (const { input, files } of this.folderChecks) { const remaining = files.filter(file => !this.isRemoved(file)), checked = remaining.filter(file => this.checked.has(file)).length; input.checked = remaining.length > 0 && checked === remaining.length; input.indeterminate = checked > 0 && checked < remaining.length; input.disabled = !!this.task || remaining.length === 0; }
    for (const button of this.buttons) { button.disabled = !!this.task; } this.containerEl.setAttribute("aria-busy", String(!!this.task));
    if (!this.task && this.isOpen && !this.gallery.hidden && !this.released) { this.loadPreviews(); }
  }
  prompt(document: Document): Promise<boolean> { const promise = new Promise<boolean>(resolve => { this.resolve = resolve; }); this.open(document); return promise; }
  private accept(): void {
    if (this.task || !this.canAct()) { return; }
    const task = this.removeSelected(this.getCheckedFiles()); this.task = task; this.status.textContent = ""; this.sync();
    void task.then(() => { if (!this.released) { const resolve = this.resolve; this.resolve = null; resolve?.(true); super.close(); } }, error => { this.status.textContent = (this.receipts().length ? "Completed removals were retained. " : "") + (error instanceof Error ? error.message : String(error)); }).finally(() => { if (this.task === task) { this.task = null; } this.sync(); if (this.released) { super.close(); } });
  }
  override close(): void { if (!this.task) { super.close(); } }
  override onClose(): void { this.released = true; for (const file of this.previews.keys()) { this.disposePreview(file); } const resolve = this.resolve; this.resolve = null; resolve?.(false); }
  release(): void { this.released = true; if (!this.task) { super.close(); } }
}
