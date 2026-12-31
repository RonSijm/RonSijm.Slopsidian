import type { App } from "./app";
import { captureFileMove, type CapturedFileMove } from "./file-move";
import { Menu } from "./menu";
import { Modal } from "./ui";
import { TAbstractFile, TFile, TFolder, type FolderManifestEntry } from "./vault";
import type { WorkspaceFileMutation, WorkspaceLeaf } from "./workspace";
import { openSelectedFilesRemoval } from "./file-removal-modal";
import { openSelectedFilesRename } from "./file-rename-modal";
import { openFileCopy } from "./file-copy-modal";
import { MAX_EXPLORER_SELECTION } from "./file-explorer-model";

type Entry = CapturedFileMove["entries"][number];
interface CopyPlan { entry: Entry; target: string; version?: string; manifest?: FolderManifestEntry[] }

/** A real Files selection publishes the whole ordered group, with one lease shared by its core actions. */
export function selectedFilesMenu(app: App, files: TAbstractFile[], document: Document, current: () => boolean, leaf?: WorkspaceLeaf, deletionFiles: readonly TAbstractFile[] = files): Menu {
  const menu = new Menu().setSourceGuard(current);
  document.adoptNode(menu.dom);
  const captured = captureFileMove(app, files, document, leaf, () => menu.isSourceCurrent());
  if (captured) {
    let used = false;
    menu.addItem(item => {
      item.setSection("danger").setTitle("Delete").setIcon("trash-2").setWarning(true).setDisabled(!captured.current()).onClick(() => {
        if (used || !captured.current()) { throw new Error("The selected deletion sources changed. Reopen their actions."); }
        used = true;
        return app.fileManager.promptForDeletionSelection(deletionFiles, { document, leaf, current: () => menu.isSourceCurrent() });
      });
      item.dom.dataset.selectedFilesDelete = "configured";
    });
    menu.addItem(item => {
      item.setSection("action").setTitle(captured.entries.length === 1 ? "Make a copy" : "Make " + captured.entries.length + " copies")
        .setIcon("files").setDisabled(!captured.current()).onClick(() => {
          if (used || !captured.current()) { throw new Error("The selected copy sources changed. Reopen their actions."); }
          used = true;new SelectedFilesCopyModal(captured).open(document);
        });
      item.dom.dataset.selectedFilesCopy = "review";
    });
    menu.addItem(item=>{
      item.setSection("action").setTitle(captured.entries.length===1?"Copy item to…":"Copy "+captured.entries.length+" items to…").setIcon("copy")
        .setDisabled(files.length>MAX_EXPLORER_SELECTION||!captured.current()).onClick(()=>{
          if(used||files.length>MAX_EXPLORER_SELECTION||!captured.current())throw new Error("The selected copy sources changed. Reopen their actions.");
          used=true;openFileCopy(captured);
        });item.dom.dataset.selectedFilesCopyTo="review";
    });
    menu.addItem(item=>{
      item.setSection("action").setTitle(captured.entries.length===1?"Rename item…":"Rename "+captured.entries.length+" items…").setIcon("pencil")
        .setDisabled(files.length>MAX_EXPLORER_SELECTION||!captured.current()).onClick(()=>{
          if(used||files.length>MAX_EXPLORER_SELECTION||!captured.current())throw new Error("The selected rename sources changed. Reopen their actions.");
          used=true;openSelectedFilesRename(captured);
        });item.dom.dataset.selectedFilesRename="review";
    });
    menu.addItem(item=>{
      item.setSection("danger").setTitle(captured.entries.length===1?"Remove item…":"Remove "+captured.entries.length+" items…").setIcon("trash-2").setWarning(true)
        .setDisabled(files.length>MAX_EXPLORER_SELECTION||!captured.current()).onClick(()=>{
          if(used||files.length>MAX_EXPLORER_SELECTION||!captured.current())throw new Error("The selected removal sources changed. Reopen their actions.");
          used=true;openSelectedFilesRemoval(captured);
        });item.dom.dataset.selectedFilesRemoval="review";
    });
  }
  app.workspace.trigger("files-menu", menu, files, "file-explorer", leaf);
  return menu;
}

/** Fixed destinations and acknowledgement receipts make retry exclude every completed copy. */
export class SelectedFilesCopyModal extends Modal {
  private readonly plans: CopyPlan[] = [];
  private readonly completed = new Map<Entry, TAbstractFile>();
  private readonly confirm: HTMLButtonElement;
  private readonly cancel: HTMLButtonElement;
  private readonly progress: HTMLElement;
  private readonly error: HTMLElement;
  private pending = false;
  private operation: Promise<void> | null = null;
  private removeLeaveGuard: (() => void) | null = null;
  private mutation: WorkspaceFileMutation | undefined;
  private retired = false;

  constructor(private readonly captured: CapturedFileMove) {
    super(captured.app);
    const doc = captured.document, vault = captured.app.vault;
    this.setTitle("Make " + captured.entries.length + (captured.entries.length === 1 ? " copy" : " copies"));
    this.containerEl.dataset.selectedFilesCopyReview = "";
    this.modalEl.classList.add("selected-files-copy-modal");
    const explanation = doc.createElement("p"), list = doc.createElement("ul"), targets = new Set<string>();
    explanation.textContent = "Copy saved contents beside each original. Unsaved drafts stay in their current panes. Selected folder descendants are copied once with their folder.";
    for (const entry of captured.entries) {
      const file = entry.file, base = file instanceof TFile && file.extension ? entry.path.slice(0, -file.extension.length - 1) : entry.path;
      const target = vault.getAvailablePath(base, file instanceof TFile ? file.extension : "");
      if (targets.has(target.toLowerCase())) { throw new Error("Two selected sources would use the same copy destination. Review them separately."); }
      targets.add(target.toLowerCase());this.plans.push({ entry, target });
      const row = doc.createElement("li");row.dataset.copySource=entry.path;row.dataset.copyTarget=target;row.textContent = entry.path + " → " + target;list.append(row);
    }
    list.className = "selected-files-copy-targets";
    this.progress = doc.createElement("div");this.progress.setAttribute("role", "status");this.progress.dataset.selectedFilesCopyProgress = "";
    this.error = doc.createElement("p");this.error.className = "plugin-error";this.error.setAttribute("role", "alert");
    this.confirm = doc.createElement("button");this.confirm.type = "button";this.confirm.textContent = captured.entries.length === 1 ? "Make a copy" : "Make copies";this.confirm.className = "mod-cta";this.confirm.dataset.selectedFilesCopyConfirm = "";
    this.cancel = doc.createElement("button");this.cancel.type = "button";this.cancel.textContent = "Cancel";
    const buttons = doc.createElement("div");buttons.className = "modal-button-container";buttons.append(this.confirm,this.cancel);
    this.confirm.addEventListener("click",()=>{
      if (this.pending) { return; }
      // withFileMutation drains Workspace tasks before writing. Tracking its
      // enclosing review there would make it await itself after preflight.
      const operation = this.copy();this.operation = operation;
      void operation.finally(()=>{ if (this.operation === operation) { this.operation = null; } });
    });this.cancel.addEventListener("click",()=>this.close());
    this.contentEl.append(explanation,list,this.progress,this.error,buttons);
  }
  override onOpen(): void {
    this.removeLeaveGuard = this.app.registerLeaveGuard(async()=>{ this.retired = true;await this.operation;this.close(); });
  }
  override onClose(): void { this.removeLeaveGuard?.();this.removeLeaveGuard = null; }
  private current(mutation?: WorkspaceFileMutation): boolean {
    if (this.retired) { return false; }
    const current = this.isOpen && this.containerEl.isConnected && this.containerEl.ownerDocument === this.captured.document && this.captured.current(mutation);
    if (!current) { this.retired = true; }return current;
  }
  override close(): void { if (!this.pending) { super.close(); } }
  private async copy(): Promise<void> {
    if (this.pending) { return; }
    this.pending = true;this.confirm.disabled = this.cancel.disabled = true;this.error.textContent = "";
    const vault = this.app.vault, remaining = this.plans.filter(plan=>!this.completed.has(plan.entry));
    const requireCurrent = (): void => { if (!this.current(this.mutation)) { throw new Error("The Files selection or source window changed. Reopen its actions; completed copies are retained."); } };
    try {
      requireCurrent();
      for (const plan of remaining) {
        requireCurrent();
        if (vault.getAbstractFileByPathInsensitive(plan.target) || await vault.adapter.exists(plan.target)) { throw new Error("A planned copy destination is now present: " + plan.target + ". Inspect it before retrying; no copy was repeated."); }
        if (plan.entry.file instanceof TFile) { plan.version = (await vault.getFileInfo(plan.entry.file)).version; }
        else { plan.manifest = await vault.folderManifest(plan.entry.file as TFolder); }
        requireCurrent();
      }
      for (const plan of remaining) {
        requireCurrent();
        this.mutation = undefined;
        const copied = await this.app.fileManager.copyReviewedEntry(plan.entry.file, plan.target, {
          version: plan.version,manifest: plan.manifest,
          current: mutation => { this.mutation = mutation;return this.current(mutation); },
          acknowledged: file => {
            if (file.path !== plan.target || vault.getAbstractFileByPath(plan.target) !== file || this.completed.has(plan.entry)) { throw new Error("The acknowledged copy differs from its fixed review."); }
            this.completed.set(plan.entry,file);const row=this.captured.document.createElement("p");row.textContent="Copied: "+file.path;this.progress.append(row);
          },
        });
        if (this.completed.get(plan.entry) !== copied) { throw new Error("The returned copy has no matching acknowledgement; inspect the fixed destination before retrying."); }
        this.mutation = undefined;
      }
      this.pending = false;super.close();
    } catch (issue) {
      this.error.textContent = (this.completed.size ? this.completed.size + (this.completed.size === 1 ? " copy completed and retained. " : " copies completed and retained. ") : "") + (issue instanceof Error ? issue.message : String(issue));
      this.confirm.textContent = this.completed.size === this.plans.length ? "All copies completed" : "Retry remaining copies";
    } finally {
      this.pending = false;this.mutation = undefined;this.cancel.disabled = false;
      this.confirm.disabled = this.retired || this.completed.size === this.plans.length;
    }
  }
}
