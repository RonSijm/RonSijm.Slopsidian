import type { CapturedFileMove } from "./file-move";
import { FileCopyOperation, fileCopyErrorMessage } from "./file-copy";
import { appendPickerText } from "./picker-presentation";
import { prepareFuzzySearch } from "./suggestions";
import { Modal } from "./ui";
import { TFolder } from "./vault";

const opened = new WeakMap<Document, FileCopyModal>();
export function openFileCopy(captured: CapturedFileMove, initialFolder?: TFolder): void {
  const previous = opened.get(captured.document);
  if (previous?.isPending) { throw new Error("Wait for the current copy operation."); }
  if (initialFolder && (initialFolder.vault !== captured.app.vault || captured.app.vault.getFolderByPath(initialFolder.path) !== initialFolder)) { throw new Error("The copy destination changed. Reopen its actions."); }
  previous?.close(); const modal = new FileCopyModal(captured, initialFolder); opened.set(captured.document, modal);
  try { modal.open(captured.document); }
  catch (error) { if (opened.get(captured.document) === modal) { opened.delete(captured.document); } throw error; }
}

interface FolderChoice { folder: TFolder | null; path: string; matches: [number, number][] }
export class FileCopyModal extends Modal {
  readonly operation: FileCopyOperation;
  private readonly input: HTMLInputElement;
  private readonly results: HTMLDivElement;
  private readonly count: HTMLParagraphElement;
  private readonly preview: HTMLUListElement;
  private readonly progress: HTMLDivElement;
  private readonly status: HTMLParagraphElement;
  private readonly reviewButton: HTMLButtonElement;
  private readonly confirmButton: HTMLButtonElement;
  private readonly cancelButton: HTMLButtonElement;
  private choices: FolderChoice[] = [];
  private selected = 0;
  private create = false;
  private task: Promise<void> | null = null;
  private release: (() => void) | null = null;
  get isPending(): boolean { return Boolean(this.task || this.operation.pending); }

  constructor(private readonly captured: CapturedFileMove, initialFolder?: TFolder) {
    super(captured.app); const doc = captured.document;
    this.setTitle("Copy " + captured.entries.length + (captured.entries.length === 1 ? " item to…" : " items to…"));
    this.containerEl.dataset.fileCopyChooser = ""; this.containerEl.dataset.fileCopyInitialFolder = initialFolder?.path ?? ""; this.modalEl.classList.add("file-move-modal", "file-copy-modal");
    const description = doc.createElement("p"); description.textContent = "Choose a destination and review every saved copy before confirming. Occupied names receive an available number. Originals and unsaved drafts stay in place; file extensions and empty folders are preserved.";
    const sources = doc.createElement("p"); sources.dataset.fileCopySources = ""; sources.className = "file-move-summary"; sources.textContent = captured.entries.map(entry => entry.path).join(" · ");
    const label = doc.createElement("label"); label.textContent = "Destination folder";
    this.input = doc.createElement("input"); this.input.type = "text"; this.input.className = "prompt-input"; this.input.placeholder = "Search folders, / for root, or type a new folder"; this.input.dataset.fileCopyQuery = ""; this.input.setAttribute("role", "combobox"); this.input.setAttribute("aria-label", "Copy destination folder"); this.input.setAttribute("aria-autocomplete", "list"); this.input.autocomplete = "off"; this.input.spellcheck = false; this.input.maxLength = 1024; this.input.value = initialFolder?.path ?? ""; label.append(this.input);
    this.results = doc.createElement("div"); this.results.className = "suggestion-container file-copy-folders"; this.results.id = "file-copy-folders-" + crypto.randomUUID(); this.results.setAttribute("role", "listbox"); this.results.setAttribute("aria-label", "Copy destination folders"); this.input.setAttribute("aria-controls", this.results.id);
    this.count = doc.createElement("p"); this.count.setAttribute("aria-live", "polite");
    this.preview = doc.createElement("ul"); this.preview.dataset.fileCopyPreview = "";
    this.progress = doc.createElement("div"); this.progress.dataset.fileCopyProgress = ""; this.progress.className = "file-move-progress"; this.progress.setAttribute("role", "status");
    this.status = doc.createElement("p"); this.status.dataset.fileCopyStatus = ""; this.status.setAttribute("role", "status");
    const instructions = doc.createElement("div"); instructions.className = "prompt-instructions";
    for (const [key, title] of [["↑ ↓ / Home End", "choose"], ["Enter", "review copies"], ["Tab", "complete folder"], ["Shift Enter", "review new folder"], ["Esc", "cancel"]]) { const item = doc.createElement("span"), command = doc.createElement("span"); command.className = "prompt-instruction-command"; command.textContent = key; item.append(command, doc.createTextNode(" " + title)); instructions.append(item); }
    const buttons = doc.createElement("div"); buttons.className = "modal-button-container";
    const button = (action: string, title: string): HTMLButtonElement => { const result = doc.createElement("button"); result.type = "button"; result.dataset.fileCopyAction = action; result.textContent = title; buttons.append(result); return result; };
    this.reviewButton = button("review", "Review copies"); this.confirmButton = button("confirm", "Copy items"); this.confirmButton.className = "mod-cta"; this.cancelButton = button("cancel", "Cancel");
    this.operation = new FileCopyOperation(captured, () => this.isOpen && this.containerEl.isConnected && this.containerEl.ownerDocument === doc && [...doc.querySelectorAll(".modal-container")].at(-1) === this.containerEl, () => this.showProgress());
    this.input.addEventListener("input", () => this.changed()); this.input.addEventListener("change", () => this.changed());
    this.reviewButton.addEventListener("click", () => this.review());
    this.confirmButton.addEventListener("click", () => this.run(async () => { const result = await this.operation.confirm(this.input.value, this.create); this.showProgress(); this.status.textContent = result.error ?? "All reviewed copies were acknowledged."; if (!result.error && result.remaining === 0) { super.close(); } }));
    this.cancelButton.addEventListener("click", () => this.close());
    for (const [key, delta] of [["ArrowDown", 1], ["ArrowUp", -1], ["Home", -Infinity], ["End", Infinity]] as const) this.scope.register([], key, () => { if (doc.activeElement !== this.input || this.isPending || this.operation.reviewed || !this.choices.length) { return; } this.selected = delta === -Infinity ? 0 : delta === Infinity ? this.choices.length - 1 : (this.selected + delta + this.choices.length) % this.choices.length; this.renderSelection(); return false; });
    this.scope.register([], "Tab", () => { if (doc.activeElement !== this.input || this.isPending || this.operation.reviewed) { return; } const choice = this.choices[this.selected]; if (choice?.folder && choice.path !== "/") { this.input.value = this.input.value === choice.path ? choice.path + "/" : choice.path; this.changed(); } return false; });
    this.scope.register([], "Enter", () => { if (doc.activeElement === this.input && !this.isPending) { this.review(); return false; } });
    this.scope.register(["Shift"], "Enter", () => { if (doc.activeElement === this.input && !this.isPending) { this.review(true); return false; } });
    this.contentEl.append(description, sources, label, this.results, this.count, this.preview, this.progress, this.status, instructions, buttons); this.render();
  }
  override onOpen(): void { this.release = this.app.registerLeaveGuard(async () => { this.operation.retire(); await this.task; this.close(); }); this.render(); this.input.focus(); }
  override onClose(): void { this.operation.retire(); this.release?.(); this.release = null; if (opened.get(this.captured.document) === this) { opened.delete(this.captured.document); } }
  override close(): void { if (!this.isPending) { super.close(); } }
  private changed(): void { this.operation.invalidate(); this.selected = 0; this.preview.replaceChildren(); this.status.textContent = "Review the current destination and exact copy names again."; this.render(); }
  private review(forceCreate = false): void {
    if (this.isPending || this.operation.completed.size || this.operation.created.length) { return; }
    const choice = this.choices[this.selected]; if (!forceCreate && !choice) { return; }
    const path = forceCreate ? this.input.value : choice!.path, create = forceCreate || !choice!.folder;
    this.input.value = path; this.create = create;
    this.run(async () => { this.status.textContent = "Reading current saved sources…"; const plan = await this.operation.review(path, create); this.preview.replaceChildren();
      for (const item of plan.items) { const row = this.captured.document.createElement("li"); row.dataset.fileCopyFrom = item.from; row.dataset.fileCopyTo = item.to; row.textContent = item.from + " → " + item.to; this.preview.append(row); }
      this.status.textContent = (plan.create ? "The new destination folder will be created on confirmation. " : "") + plan.items.length + (plan.items.length === 1 ? " saved copy reviewed. " : " saved copies reviewed. ") + "Confirm separately; nothing was copied.";
    });
  }
  private render(): void {
    const query = this.input.value, search = prepareFuzzySearch(query), matches = this.operation.folders().flatMap(folder => { const match = search(folder.path); return match ? [{ folder, path: folder.path, matches: match.matches, score: match.score }] : []; }).sort((a, b) => b.score - a.score || (a.path === "/" ? -1 : b.path === "/" ? 1 : a.path.localeCompare(b.path)));
    this.choices = matches.slice(0, 20); if (!matches.length && query) { this.choices.push({ folder: null, path: query, matches: [] }); }
    this.selected = Math.max(0, Math.min(this.selected, this.choices.length - 1)); this.results.replaceChildren();
    this.choices.forEach((choice, index) => { const row = this.captured.document.createElement("button"); row.type = "button"; row.className = "suggestion-item"; row.tabIndex = -1; row.id = this.results.id + "-" + index; row.setAttribute("role", "option"); row.dataset.fileCopyChoice = String(index); row.dataset.fileCopyFolder = choice.folder ? choice.path : ""; const title = this.captured.document.createElement("span"); title.className = "file-move-path"; if (choice.folder) { appendPickerText(title, choice.path, choice.matches); } else { title.textContent = "Review creating “" + query + "”"; } row.append(title); row.addEventListener("pointermove", () => { if (!this.isPending) { this.selected = index; this.renderSelection(); } }); row.addEventListener("click", () => { if (this.isPending) { return; } this.input.value = choice.path; this.changed(); this.input.focus(); }); this.results.append(row); });
    this.count.textContent = matches.length > 20 ? "Showing 20 of " + matches.length + " folders. Type to narrow the results." : matches.length + (matches.length === 1 ? " folder" : " folders");
    const pending = this.isPending, fixed = pending || this.operation.completed.size > 0 || this.operation.created.length > 0;
    this.input.disabled = fixed; this.reviewButton.disabled = fixed || !this.choices.length; this.cancelButton.disabled = pending;
    this.confirmButton.disabled = pending || !this.operation.canConfirm; this.confirmButton.textContent = this.operation.completed.size && !this.operation.remaining.length ? "All copies completed" : this.operation.completed.size || this.operation.created.length ? "Copy remaining items" : this.operation.reviewed?.create ? "Create folder and copy" : "Copy items";
    const close = this.modalEl.querySelector<HTMLButtonElement>(".modal-close-button"); if (close) { close.disabled = pending; }
    this.results.hidden = this.count.hidden = Boolean(this.operation.reviewed); this.results.querySelectorAll<HTMLButtonElement>("button").forEach(row => { row.disabled = fixed; }); this.input.setAttribute("aria-expanded", String(!this.results.hidden)); this.containerEl.setAttribute("aria-busy", String(pending)); this.renderSelection();
  }
  private renderSelection(): void { const rows = [...this.results.querySelectorAll<HTMLButtonElement>("[data-file-copy-choice]")]; rows.forEach((row, index) => { row.classList.toggle("is-selected", index === this.selected); row.setAttribute("aria-selected", String(index === this.selected)); }); const row = rows[this.selected]; if (row && !this.results.hidden) { this.input.setAttribute("aria-activedescendant", row.id); row.scrollIntoView({ block: "nearest" }); } else { this.input.removeAttribute("aria-activedescendant"); } }
  private showProgress(): void { this.progress.replaceChildren(); for (const path of this.operation.created) { const row = this.captured.document.createElement("p"); row.textContent = "Created folder: " + path + ". This folder is retained after a later refusal."; this.progress.append(row); } for (const item of this.operation.completed.values()) { const row = this.captured.document.createElement("p"); row.dataset.copiedFrom = item.from; row.dataset.copiedTo = item.to; row.textContent = "Copied: " + item.from + " → " + item.to; this.progress.append(row); } }
  private run(action: () => Promise<void>): void { if (this.task) { return; } const task = Promise.resolve().then(action).catch(issue => { this.status.textContent = fileCopyErrorMessage(issue); }); this.task = task; this.render(); void task.finally(() => { if (this.task === task) { this.task = null; } this.render(); }); }
}
