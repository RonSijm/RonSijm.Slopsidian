import type { CapturedFileMove } from "./file-move";
import { FileLinkUpdatePrompt } from "./file-link-update";
import { FileRenameOperation } from "./file-rename";
import { fileRenameOptionKeys, type FileRenameOptions } from "./file-rename-model";
import { Modal } from "./ui";

const opened = new WeakMap<Document, SelectedFilesRenameModal>();
export function openSelectedFilesRename(captured: CapturedFileMove): void {
  const previous = opened.get(captured.document);
  if (previous?.operation.pending) { throw new Error("Wait for the current rename to finish."); }
  previous?.close();
  const modal = new SelectedFilesRenameModal(captured); opened.set(captured.document, modal);
  try { modal.open(captured.document); }
  catch (error) { if (opened.get(captured.document) === modal) { opened.delete(captured.document); } throw error; }
}

export class SelectedFilesRenameModal extends Modal {
  readonly operation: FileRenameOperation;
  private readonly fields = {} as Record<keyof FileRenameOptions, HTMLInputElement>;
  private readonly links: HTMLInputElement;
  private readonly preview: HTMLUListElement;
  private readonly progress: HTMLDivElement;
  private readonly status: HTMLParagraphElement;
  private readonly reviewButton: HTMLButtonElement;
  private readonly confirmButton: HTMLButtonElement;
  private readonly cancelButton: HTMLButtonElement;
  private prompt: FileLinkUpdatePrompt | null = null;
  private task: Promise<void> | null = null;
  private release: (() => void) | null = null;

  constructor(private readonly captured: CapturedFileMove) {
    super(captured.app);
    const doc = captured.document;
    this.setTitle("Rename " + captured.entries.length + (captured.entries.length === 1 ? " item" : " items"));
    this.containerEl.dataset.selectedFilesRename = ""; this.modalEl.classList.add("selected-files-rename-modal");
    const explanation = doc.createElement("p");
    explanation.textContent = "Review exact names in each item's current folder. Find replaces every literal, case-sensitive match; prefix and suffix are optional. File extensions stay unchanged and selected folder descendants are renamed once. Drafts stay unsaved. Renames are sequential and do not use editor Undo.";
    const grid = doc.createElement("div"); grid.className = "selected-files-rename-fields";
    for (const [key, title] of [["find", "Find in item names"], ["replace", "Replace with"], ["prefix", "Prefix"], ["suffix", "Suffix"]] as const) {
      const label = doc.createElement("label"), input = this.fields[key] = doc.createElement("input");
      label.textContent = title; input.type = "text"; input.maxLength = 256; input.dataset.fileRenameField = key; input.setAttribute("aria-label", title); input.autocomplete = "off"; input.spellcheck = false;
      label.append(input); grid.append(label);
      input.addEventListener("input", () => this.changed()); input.addEventListener("change", () => this.changed());
    }
    const linkLabel = doc.createElement("label"); this.links = doc.createElement("input"); this.links.type = "checkbox"; this.links.checked = true; this.links.dataset.fileRenameLinks = "";
    linkLabel.append(this.links, doc.createTextNode(" Update Markdown and Canvas links")); this.links.addEventListener("change", () => this.changed());
    this.preview = doc.createElement("ul"); this.preview.dataset.fileRenamePreview = "";
    this.progress = doc.createElement("div"); this.progress.dataset.fileRenameProgress = ""; this.progress.setAttribute("role", "status");
    this.status = doc.createElement("p"); this.status.dataset.fileRenameStatus = ""; this.status.setAttribute("role", "status");
    const buttons = doc.createElement("div"); buttons.className = "modal-button-container";
    const button = (action: string, title: string): HTMLButtonElement => { const result = doc.createElement("button"); result.type = "button"; result.textContent = title; result.dataset.fileRenameAction = action; buttons.append(result); return result; };
    this.reviewButton = button("review", "Review names"); this.confirmButton = button("confirm", "Rename items"); this.confirmButton.className = "mod-cta"; this.cancelButton = button("cancel", "Cancel");
    this.operation = new FileRenameOperation(captured, () => {
      const top = [...doc.querySelectorAll(".modal-container")].at(-1);
      return this.isOpen && this.containerEl.isConnected && this.containerEl.ownerDocument === doc && (top === this.containerEl || top === this.prompt?.containerEl);
    }, async edits => {
      const prompt = this.prompt = new FileLinkUpdatePrompt(this.app, edits.length, () => this.operation.current());
      try { prompt.open(doc); return await prompt.result; }
      finally { if (this.prompt === prompt) { this.prompt = null; } }
    }, () => this.showProgress());
    this.reviewButton.addEventListener("click", () => this.run(async () => {
      this.status.textContent = "Reading current saved versions…";
      const plan = await this.operation.review(this.values(), this.links.checked); this.preview.replaceChildren();
      for (const item of plan.items) {
        const row = doc.createElement("li"); row.dataset.fileRenameFrom = item.from; row.dataset.fileRenameTo = item.to; row.dataset.fileRenameNoop = String(item.noop);
        row.textContent = item.from + " → " + (item.noop ? "unchanged" : item.to); this.preview.append(row);
      }
      const changed = plan.items.filter(item => !item.noop).length, unchanged = plan.items.length - changed;
      this.status.textContent = changed + (changed === 1 ? " name will change" : " names will change") + (unchanged ? "; " + unchanged + " unchanged" : "") + ". Confirm separately; nothing was renamed.";
    }));
    this.confirmButton.addEventListener("click", () => this.run(async () => {
      const result = await this.operation.confirm(this.values(), this.links.checked); this.showProgress(); this.status.textContent = result.error ?? "All reviewed renames were acknowledged.";
      if (!result.error && result.remaining === 0) { super.close(); }
    }));
    this.cancelButton.addEventListener("click", () => this.close());
    this.contentEl.append(explanation, grid, linkLabel, this.preview, this.progress, this.status, buttons); this.render();
  }
  override onOpen(): void { this.release = this.app.registerLeaveGuard(async () => { this.operation.retire(); this.prompt?.cancel(); await this.task; this.close(); }); }
  override onClose(): void { this.operation.retire(); this.prompt?.cancel(); this.release?.(); this.release = null; if (opened.get(this.captured.document) === this) { opened.delete(this.captured.document); } }
  override close(): void { if (!this.task && !this.operation.pending) { super.close(); } }
  private values(): FileRenameOptions { return Object.fromEntries(fileRenameOptionKeys.map(key => [key, this.fields[key].value])) as unknown as FileRenameOptions; }
  private changed(): void { this.operation.invalidate(); this.preview.replaceChildren(); this.status.textContent = "Review the current names and link option again."; this.render(); }
  private showProgress(): void {
    this.progress.replaceChildren();
    for (const item of this.operation.completed.values()) { const row = this.captured.document.createElement("p"); row.dataset.renameFrom = item.from; row.dataset.renameTo = item.to; row.textContent = item.noop ? "Unchanged: " + item.from : "Renamed: " + item.from + " → " + item.to; this.progress.append(row); }
  }
  private render(): void {
    const pending = Boolean(this.task || this.operation.pending), fixed = pending || this.operation.completed.size > 0;
    for (const field of Object.values(this.fields)) { field.disabled = fixed; } this.links.disabled = fixed;
    this.reviewButton.disabled = this.cancelButton.disabled = pending;
    this.confirmButton.textContent = this.operation.completed.size ? "Rename remaining items" : "Rename items";
    this.confirmButton.disabled = pending || !this.operation.canConfirm; this.containerEl.setAttribute("aria-busy", String(pending));
  }
  private run(action: () => Promise<void>): void {
    if (this.task) { return; }
    const task = Promise.resolve().then(action).catch(error => { this.status.textContent = error instanceof Error ? error.message : String(error); }); this.task = task; this.render();
    void task.finally(() => { if (this.task === task) { this.task = null; } this.render(); });
  }
}
