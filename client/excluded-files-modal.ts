import type { App } from "./app";
import { Modal, Setting } from "./ui";
import { icon } from "./icons";
import { AbstractInputSuggest } from "./suggestions";
import { TFolder } from "./vault";
import { isRegexFilter, UserIgnoreFilters } from "./user-ignore";

class ExcludedFolderSuggest extends AbstractInputSuggest<TFolder> {
  private retired = false;
  constructor(app: App, private readonly input: HTMLInputElement, private readonly current: () => boolean, private readonly add: () => void) { super(app, input); }
  override getValue(): string { return this.input.value; }
  override setValue(value: string): void { this.input.value = value; }
  protected override isCurrent(): boolean { return !this.retired && this.current() && super.isCurrent(); }
  protected getSuggestions(query: string): TFolder[] {
    return this.app.vault.getAllLoadedFiles().filter((file): file is TFolder => file instanceof TFolder && !file.isRoot() && file.path.toLowerCase().includes(query.toLowerCase())).slice(0, 100);
  }
  renderSuggestion(folder: TFolder, element: HTMLElement): void { element.textContent = folder.path + "/"; }
  override selectSuggestion(folder: TFolder): void {
    if (!this.isCurrent() || this.app.vault.getFolderByPath(folder.path) !== folder) { this.close(); return; }
    this.setValue(folder.path + "/"); this.close(); this.add();
  }
  dispose(): void { this.retired = true; this.close(); }
}

/** An owned draft: Add/Delete and Cancel do not touch the configuration document. */
export class ExcludedFilesModal extends Modal {
  private values: string[];
  private readonly importedUnsupported: boolean;
  private edited = false;
  private busy = false;
  private retired = false;
  private operation: Promise<void> | null = null;
  private readonly list = document.createElement("div");
  private readonly description = document.createElement("p");
  private readonly error = document.createElement("p");
  private readonly input: HTMLInputElement;
  private readonly saveButton: HTMLButtonElement;
  private readonly suggest: ExcludedFolderSuggest;

  constructor(app: App, value: unknown, private readonly host: { current(): boolean; save(value: string[] | null, current: () => boolean): Promise<void>; closed(): void }) {
    super(app); this.setTitle("Excluded files"); this.modalEl.dataset.excludedFilesModal = "";
    this.importedUnsupported = value !== undefined && value !== null && (!Array.isArray(value) || !value.every(item => typeof item === "string"));
    this.values = Array.isArray(value) && !this.importedUnsupported ? [...value] : [];
    this.list.className = "excluded-filter-list"; this.list.dataset.excludedFilterList = "";
    this.error.className = "setting-validation-message"; this.error.setAttribute("role", "alert");
    this.contentEl.append(this.description, this.list);
    let input!: HTMLInputElement, saveButton!: HTMLButtonElement;
    new Setting(this.contentEl).setName("Filter").addText(component => { input = component.inputEl; component.setPlaceholder("Enter path or “/regex/”..."); input.dataset.excludedFilterInput = ""; input.setAttribute("aria-label", "Filter"); })
      .addButton(component => { component.setButtonText("Add").onClick(() => this.add()); component.buttonEl.dataset.excludedFilterAdd = ""; });
    this.input = input;
    this.suggest = new ExcludedFolderSuggest(app, input, () => this.current() && !this.busy && !this.containerEl.closest("[inert]"), () => this.add());
    input.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing && !event.defaultPrevented && !this.containerEl.ownerDocument.querySelector(".suggestion-popover:popover-open")) { event.preventDefault(); this.add(); } });
    this.contentEl.append(this.error);
    const buttons = new Setting(this.contentEl);
    buttons.addButton(component => { saveButton = component.buttonEl; component.setButtonText("Save").setCta().onClick(() => this.operation = this.save()); saveButton.dataset.excludedFilterSave = ""; });
    buttons.addButton(component => { component.setButtonText("Cancel").onClick(() => this.close()); component.buttonEl.dataset.excludedFilterCancel = ""; });
    this.saveButton = saveButton; this.display();
  }

  private current(): boolean { return !this.retired && this.isOpen && this.host.current() && this.containerEl.isConnected && !this.containerEl.ownerDocument.defaultView?.closed; }
  override onOpen(): void { this.display(); }
  async whenIdle(): Promise<void> { await this.operation; }
  private add(): void {
    if (!this.current() || this.busy || this.containerEl.closest("[inert]")) { return; }
    if (!this.input.value.trim()) { this.error.textContent = "Filter cannot be empty"; return; }
    this.values.push(this.input.value); this.edited = true; this.input.value = ""; this.error.textContent = ""; this.suggest.close(); this.display();
  }
  private display(): void {
    this.error.textContent = "";
    this.description.textContent = this.importedUnsupported && !this.edited ? "The saved exclusion value is unsupported. Cancel preserves it; add a filter to replace it explicitly."
      : this.edited ? "Save to apply these exclusion filters." : this.values.length ? "Files matching the following filters are currently excluded:" : "No excluded filter is applied right now. Add one below.";
    this.list.replaceChildren();
    this.values.forEach((value, index) => {
      const row = this.list.ownerDocument.createElement("div"); row.className = "excluded-filter-item"; row.dataset.excludedFilterIndex = String(index);
      const label = row.ownerDocument.createElement("span"); label.textContent = value; label.className = "excluded-filter-name"; row.append(label);
      if (isRegexFilter(value)) { const flair = row.ownerDocument.createElement("span"); flair.className = "flair mod-flat"; flair.textContent = "Regex"; row.append(flair); }
      const remove = row.ownerDocument.createElement("button"); remove.type = "button"; remove.className = "clickable-icon"; remove.title = "Delete"; remove.setAttribute("aria-label", "Delete filter " + value); remove.dataset.excludedFilterRemove = String(index); remove.append(icon("x"));
      remove.addEventListener("click", () => { if (!this.current() || !this.list.contains(row) || !row.contains(remove) || this.busy || this.containerEl.closest("[inert]") || this.values[index] !== value) { return; } this.values.splice(index, 1); this.edited = true; this.display(); });
      row.append(remove); this.list.append(row);
    });
    const policy = new UserIgnoreFilters(); policy.update(this.values);
    if (policy.issues.length) { this.error.textContent = "These filters cannot be applied: " + policy.issues.map(issue => String(issue.filter) + ": " + issue.message).join("; "); }
    this.sync();
  }
  private sync(): void {
    for (const control of this.contentEl.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input,button")) { control.disabled = this.busy || this.retired || !this.host.current() || !!this.containerEl.closest("[inert]"); }
    this.saveButton.disabled ||= this.importedUnsupported && !this.edited;
  }
  private async save(): Promise<void> {
    if (!this.current() || this.busy || this.containerEl.closest("[inert]") || this.importedUnsupported && !this.edited) { return; }
    this.busy = true; this.suggest.close(); this.sync();
    try { await this.host.save(this.values.length ? [...this.values] : null, () => this.current()); if (this.current()) { this.busy = false; this.close(); } }
    catch (error) { if (this.current()) { this.error.textContent = error instanceof Error ? error.message : String(error); } }
    finally { this.busy = false; if (!this.host.current()) { super.close(); } this.sync(); }
  }
  override close(): void { if (!this.busy) { super.close(); } }
  override onClose(): void { this.retired = true; this.suggest.dispose(); this.host.closed(); }
}
