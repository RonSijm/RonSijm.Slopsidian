import type { FileMoveOperation } from "./file-move";
import { moveFolderPath } from "./file-move-model";
import { appendPickerText } from "./picker-presentation";
import { prepareFuzzySearch } from "./suggestions";
import { Modal } from "./ui";
import type { TFolder } from "./vault";

/** One persistent chooser owns planning errors and acknowledged partial outcomes. */
export class FileMoveModal extends Modal {
  private readonly input: HTMLInputElement;
  private readonly results: HTMLElement;
  private readonly summary: HTMLElement;
  private readonly error: HTMLElement;
  private readonly progress: HTMLElement;
  private readonly count: HTMLElement;
  private readonly create: HTMLButtonElement;
  private readonly cancel: HTMLButtonElement;
  private choices: { folder: TFolder | null; path: string; matches: [number, number][] }[] = [];
  private selected = 0;

  constructor(private readonly operation: FileMoveOperation, initialFolder?: TFolder) {
    super(operation.app);
    const doc = operation.document;
    this.setTitle(operation.captured.entries.length === 1 ? "Move " + operation.captured.entries[0].kind + " to…" : "Move " + operation.captured.entries.length + " items…");
    this.containerEl.dataset.fileMoveChooser = "";
    this.modalEl.classList.add("file-move-modal");
    this.summary = doc.createElement("p"); this.summary.className = "file-move-sources"; this.summary.dataset.fileMoveSources = "";
    this.input = doc.createElement("input"); this.input.type = "text"; this.input.className = "prompt-input"; this.input.dataset.fileMoveQuery = "";
    this.input.placeholder = "Type a folder path…"; this.input.setAttribute("aria-label", "Destination folder"); this.input.setAttribute("role", "combobox");
    this.input.setAttribute("aria-autocomplete", "list"); this.input.setAttribute("aria-expanded", "true"); this.input.autocomplete = "off"; this.input.spellcheck = false;
    if (initialFolder) { this.input.value = initialFolder.path;this.containerEl.dataset.fileMoveInitialFolder = initialFolder.path; }
    this.results = doc.createElement("div"); this.results.className = "suggestion-container"; this.results.dataset.fileMoveResults = "";
    this.results.id = "file-move-folders-" + crypto.randomUUID(); this.results.setAttribute("role", "listbox"); this.results.setAttribute("aria-label", "Destination folders");
    this.input.setAttribute("aria-controls", this.results.id);
    this.count = doc.createElement("p"); this.count.className = "file-move-count"; this.count.setAttribute("aria-live", "polite");
    this.progress = doc.createElement("div"); this.progress.dataset.fileMoveProgress = ""; this.progress.className = "file-move-progress"; this.progress.setAttribute("role", "status");
    this.error = doc.createElement("p"); this.error.dataset.fileMoveError = ""; this.error.className = "plugin-error"; this.error.setAttribute("role", "alert");
    const instructions = doc.createElement("div"); instructions.className = "prompt-instructions";
    for (const [key, text] of [["↑ ↓ / Home End", "choose"], ["Enter", "move"], ["Tab", "complete folder"], ["Shift Enter", "create folder and move"], ["Esc", "cancel"]]) {
      const item = doc.createElement("span"), command = doc.createElement("span"); command.className = "prompt-instruction-command"; command.textContent = key;
      item.append(command, doc.createTextNode(" " + text)); instructions.append(item);
    }
    const buttons = doc.createElement("div"); buttons.className = "modal-button-container";
    this.create = doc.createElement("button"); this.create.type = "button"; this.create.textContent = "Create folder and move"; this.create.dataset.fileMoveCreate = "";
    this.cancel = doc.createElement("button"); this.cancel.type = "button"; this.cancel.textContent = "Cancel";
    this.cancel.addEventListener("click", () => this.close()); this.create.addEventListener("click", () => { void this.choose(true); });
    buttons.append(this.create, this.cancel);
    this.contentEl.append(this.summary, this.input, this.results, this.count, this.progress, this.error, instructions, buttons);
    this.input.addEventListener("input", () => { this.selected = 0; this.error.textContent = ""; this.render(); });
    for (const [key, delta] of [["ArrowDown", 1], ["ArrowUp", -1], ["Home", -Infinity], ["End", Infinity]] as const) {
      this.scope.register([], key, () => {
        if (doc.activeElement !== this.input || operation.pending) { return; }
        this.selected = delta === -Infinity ? 0 : delta === Infinity ? this.choices.length - 1 : (this.selected + delta + this.choices.length) % this.choices.length;
        this.renderSelection(); return false;
      });
    }
    this.scope.register([], "Tab", () => {
      if (doc.activeElement !== this.input || operation.pending) { return; }
      const choice = this.choices[this.selected];
      if (choice?.folder && choice.path !== "/") { this.input.value = this.input.value === choice.path ? choice.path + "/" : choice.path; this.selected = 0; this.render(); }
      return false;
    });
    this.scope.register([], "Enter", () => { if (doc.activeElement === this.input) { void this.choose(false); return false; } });
    this.scope.register(["Shift"], "Enter", () => { if (doc.activeElement === this.input) { void this.choose(true); return false; } });
  }

  override onOpen(): void { this.render(); }
  override close(): void { if (!this.operation.pending) { this.operation.close(); } }
  release(): void { super.close(); }
  override onClose(): void { this.operation.close(); }

  private render(): void {
    const doc = this.operation.document, query = this.input.value, search = prepareFuzzySearch(query), folders = this.operation.folders();
    const matches = folders.flatMap(folder => { const match = search(folder.path); return match ? [{ folder, path: folder.path, matches: match.matches, score: match.score }] : []; })
      .sort((a, b) => b.score - a.score || (a.path === "/" ? -1 : b.path === "/" ? 1 : a.path.localeCompare(b.path)));
    this.choices = matches.slice(0, 20);
    if (!matches.length && query) { this.choices.push({ folder: null, path: query, matches: [] }); }
    this.selected = Math.max(0, Math.min(this.selected, this.choices.length - 1));
    this.summary.textContent = this.operation.sources.join(" · "); this.summary.title = this.operation.sources.join("\n");
    this.results.replaceChildren();
    this.choices.forEach((choice, index) => {
      const row = doc.createElement("button"); row.type = "button"; row.className = "suggestion-item"; row.tabIndex = -1;
      row.id = this.results.id + "-" + index; row.setAttribute("role", "option"); row.dataset.fileMoveFolder = choice.folder ? choice.path : "";
      row.dataset.fileMoveChoice = String(index);
      const path = doc.createElement("span"); path.className = "file-move-path";
      if (choice.folder) { appendPickerText(path, choice.path, choice.matches); }
      else { path.textContent = "Create “" + query + "” and move here"; }
      row.append(path);
      row.addEventListener("pointermove", () => { if (!this.operation.pending) { this.selected = index; this.renderSelection(); } });
      row.addEventListener("click", () => { this.selected = index; void this.choose(false); }); this.results.append(row);
    });
    if (!this.choices.length) { const empty = doc.createElement("p"); empty.textContent = "No folders available."; this.results.append(empty); }
    this.count.textContent = matches.length > 20 ? "Showing 20 of " + matches.length + " folders. Type to narrow the results." : matches.length + (matches.length === 1 ? " folder" : " folders");
    this.renderProgress(); this.renderSelection(); this.setPending();
  }
  private renderSelection(): void {
    const rows = [...this.results.querySelectorAll<HTMLButtonElement>("[data-file-move-choice]")];
    rows.forEach((row, index) => { row.classList.toggle("is-selected", index === this.selected); row.setAttribute("aria-selected", String(index === this.selected)); });
    const row = rows[this.selected];
    if (row) { this.input.setAttribute("aria-activedescendant", row.id); row.scrollIntoView({ block: "nearest" }); }
    else { this.input.removeAttribute("aria-activedescendant"); }
  }
  private renderProgress(): void {
    const doc = this.operation.document; this.progress.replaceChildren();
    for (const path of this.operation.created) { const item = doc.createElement("p"); item.textContent = "Created folder: " + path + ". This folder is retained if a later move fails."; this.progress.append(item); }
    for (const move of this.operation.completed) { const item = doc.createElement("p"); item.textContent = move.noop ? "Already in this folder: " + move.from : "Moved: " + move.from + " → " + move.to; this.progress.append(item); }
  }
  private setPending(): void {
    const pending = this.operation.pending, current = this.operation.current();
    this.input.disabled = pending || !current; this.cancel.disabled = pending;
    const close = this.modalEl.querySelector<HTMLButtonElement>(".modal-close-button"); if (close) { close.disabled = pending; }
    this.results.querySelectorAll<HTMLButtonElement>("button").forEach(row => { row.disabled = pending || !current; });
    let canCreate = false;
    try { const path = moveFolderPath(this.input.value); canCreate = Boolean(this.input.value) && path !== "/" && !this.app.vault.getAbstractFileByPathInsensitive(path); } catch { /* Invalid typed paths are explained on invocation. */ }
    this.create.disabled = pending || !current || !canCreate;
    this.containerEl.setAttribute("aria-busy", String(pending));
  }
  private async choose(create: boolean): Promise<void> {
    if (this.operation.pending) { return; }
    const choice = this.choices[this.selected];
    if (!create && !choice) { return; }
    this.error.textContent = "";
    try {
      const operation = this.operation.move(create ? this.input.value : choice.folder ?? choice.path);
      this.setPending(); this.count.textContent = "Moving…";
      await operation; this.operation.close();
    } catch (issue) {
      if (!this.isOpen) { return; }
      this.render(); this.error.textContent = (this.operation.completed.length ? "Some items were moved. Completed moves are retained and will not be repeated. " : "")
        + (issue instanceof Error ? issue.message : String(issue));
      this.setPending(); if (!this.input.disabled) { this.input.focus(); }
    }
  }
}
