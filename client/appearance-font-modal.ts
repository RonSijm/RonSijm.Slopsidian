import type { App } from "./app";
import { appearanceFontCss } from "./appearance-model";
import { AppearanceFontDraft, COMMON_APPEARANCE_FONTS, appearanceFontInventory, appearanceFontSuggestions, detectLocalFont } from "./appearance-fonts";
import { icon, iconButton } from "./icons";
import { Modal } from "./ui";

interface FontManagerOptions {
  title: string;
  value: string;
  document: Document;
  current(): boolean;
  save(value: string): Promise<void>;
  closed(): void;
}

export class AppearanceFontModal extends Modal {
  private readonly draft: AppearanceFontDraft;
  private readonly description: HTMLElement;
  private readonly list: HTMLElement;
  private readonly input: HTMLInputElement;
  private readonly suggestions: HTMLElement;
  private readonly status: HTMLElement;
  private readonly error: HTMLElement;
  private readonly add: HTMLButtonElement;
  private readonly save: HTMLButtonElement;
  private readonly discover: HTMLButtonElement;
  private readonly context: CanvasRenderingContext2D | null;
  private names: string[];
  private inventory = new Set<string>();
  private choices: string[] = [];
  private selected = -1;
  private suggestionOpen = false;
  private discovery = 0;
  private live = false;
  private saving = false;
  private drag: { id: number; token: string } | null = null;
  private readonly dragType = "application/x-slopsidian-appearance-font";
  private readonly dismissSuggestions = (event: Event): void => { if (!this.input.contains(event.target as Node) && !this.suggestions.contains(event.target as Node)) { this.hideSuggestions(); } };

  constructor(app: App, private readonly options: FontManagerOptions) {
    super(app);
    this.draft = new AppearanceFontDraft(options.value);
    this.setTitle(options.title);
    this.modalEl.classList.add("appearance-font-modal");
    this.modalEl.dataset.appearanceFontDialog = "";
    const doc = options.document;
    this.description = doc.createElement("p"); this.description.className = "appearance-font-description";
    this.list = doc.createElement("div"); this.list.className = "setting-font-list"; this.list.setAttribute("role", "list"); this.list.setAttribute("aria-label", "Custom fonts in priority order");
    this.contentEl.append(this.description, this.list);
    const entry = doc.createElement("div"); entry.className = "appearance-font-entry";
    const label = doc.createElement("label"); label.textContent = "Font name";
    this.input = doc.createElement("input"); this.input.type = "text"; this.input.placeholder = "Enter font name…"; this.input.maxLength = 100; this.input.autocomplete = "off";
    this.input.id = "appearance-font-input-" + crypto.randomUUID(); label.htmlFor = this.input.id;
    this.input.dataset.appearanceFontName = ""; this.input.setAttribute("role", "combobox"); this.input.setAttribute("aria-autocomplete", "list"); this.input.setAttribute("aria-expanded", "false");
    this.suggestions = doc.createElement("div"); this.suggestions.className = "suggestion-popover appearance-font-suggestions"; this.suggestions.setAttribute("popover", "manual"); this.suggestions.setAttribute("role", "listbox"); this.suggestions.id = "appearance-font-list-" + crypto.randomUUID(); this.suggestions.hidden = true;
    this.input.setAttribute("aria-controls", this.suggestions.id);
    this.add = doc.createElement("button"); this.add.type = "button"; this.add.textContent = "Add"; this.add.dataset.appearanceFontAdd = "";
    entry.append(label, this.input, this.add);
    this.error = doc.createElement("div"); this.error.className = "setting-validation-message"; this.error.setAttribute("role", "alert"); this.error.hidden = true;
    this.status = doc.createElement("p"); this.status.className = "appearance-font-status"; this.status.setAttribute("role", "status");
    this.discover = doc.createElement("button"); this.discover.type = "button"; this.discover.textContent = "Browse installed fonts"; this.discover.dataset.appearanceFontDiscover = "";
    this.status.textContent = "Suggestions use fonts detected here. You can also add a local font by name.";
    const queryFonts = (doc.defaultView as (Window & { queryLocalFonts?: unknown }) | null)?.queryLocalFonts;
    if (typeof queryFonts !== "function") { this.discover.hidden = true; this.status.textContent = "You can add a local font by name. Suggestions use fonts detected here."; }
    const help = doc.createElement("p"); help.className = "appearance-font-help"; help.textContent = "Fonts are used in order. Drag a handle to rearrange, or focus it and use the arrow keys. Changes apply when you save.";
    const actions = doc.createElement("div"); actions.className = "dialog-actions";
    const cancel = doc.createElement("button"); cancel.type = "button"; cancel.textContent = "Cancel"; cancel.dataset.appearanceFontCancel = ""; cancel.addEventListener("click", () => this.close());
    this.save = doc.createElement("button"); this.save.type = "button"; this.save.textContent = "Save"; this.save.className = "mod-cta"; this.save.dataset.appearanceFontSave = "";
    actions.append(cancel, this.save); this.contentEl.append(entry, this.error, this.discover, this.status, help, actions, this.suggestions);
    this.context = doc.createElement("canvas").getContext("2d");
    this.names = COMMON_APPEARANCE_FONTS.filter(name => detectLocalFont(name, this.context)).sort((a, b) => a.localeCompare(b));
    this.input.addEventListener("input", () => { if (this.owned()) { this.clearError(); this.renderSuggestions(); } });
    this.input.addEventListener("focus", () => this.renderSuggestions());
    this.input.addEventListener("keydown", event => {
      if (event.isComposing || !this.owned()) { return; }
      if (event.key === "Tab") { this.hideSuggestions(); return; }
      if (event.key === "Escape" && this.suggestionOpen) { event.preventDefault(); event.stopPropagation(); this.hideSuggestions(); return; }
      if ((event.key === "ArrowDown" || event.key === "ArrowUp") && this.choices.length) {
        event.preventDefault(); if (!this.suggestionOpen) { this.renderSuggestions(); }
        this.selected = (this.selected + (event.key === "ArrowDown" ? 1 : -1) + this.choices.length) % this.choices.length; this.markSuggestion();
      } else if (event.key === "Enter") { event.preventDefault(); this.addFont(this.suggestionOpen && this.selected >= 0 ? this.choices[this.selected] : this.input.value); }
    });
    this.add.addEventListener("click", () => this.addFont(this.input.value));
    this.discover.addEventListener("click", () => { void this.discoverFonts(); });
    this.save.addEventListener("click", () => { void this.commit(); });
  }

  override onOpen(): void {
    this.live = true; this.render();
    this.options.document.addEventListener("pointerdown", this.dismissSuggestions, true);
    this.input.focus({ preventScroll: true });
  }
  override onClose(): void {
    this.live = false; this.discovery++; this.drag = null; this.hideSuggestions();
    this.options.document.removeEventListener("pointerdown", this.dismissSuggestions, true);
    this.inventory.clear(); this.names = []; this.options.closed();
  }
  override close(): void { if (!this.saving) { super.close(); } }
  dispose(): void { super.close(); }

  private owned(): boolean {
    if (this.live && this.isOpen && this.options.current() && this.modalEl.isConnected && this.modalEl.ownerDocument === this.options.document) { return true; }
    if (this.live) { this.showError("These font preferences changed or the Settings page closed. Cancel and reopen Manage before saving."); this.save.disabled = true; }
    return false;
  }
  private showError(message: string): void { this.error.textContent = message; this.error.hidden = false; }
  private clearError(): void { this.error.textContent = ""; this.error.hidden = true; }
  private fontFound(name: string): boolean { return this.inventory.has(name) || detectLocalFont(name, this.context); }

  private render(focusId?: number): void {
    if (!this.owned()) { return; }
    this.drag = null; this.list.replaceChildren();
    this.description.textContent = this.draft.entries.length ? "The first available font is used for each character." : "No custom font set. Your theme and platform defaults will be used.";
    const doc = this.options.document;
    for (const entry of this.draft.entries) {
      const row = doc.createElement("div"); row.className = "appearance-font-row"; row.dataset.appearanceFontId = String(entry.id); row.setAttribute("role", "listitem");
      const name = doc.createElement("span"); name.className = "appearance-font-row-name"; name.textContent = entry.name; name.style.fontFamily = appearanceFontCss(entry.name);
      const found = this.fontFound(entry.name), availability = doc.createElement("span"); availability.className = "appearance-font-availability " + (found ? "mod-success" : "mod-warning"); availability.append(icon(found ? "check-circle-2" : "alert-circle")); availability.setAttribute("role", "img"); availability.setAttribute("aria-label", found ? "Font detected" : "Font not detected here; the next font will be used if unavailable"); availability.title = availability.getAttribute("aria-label")!;
      const remove = iconButton("x", "Remove " + entry.name, () => { if (this.owned() && !this.saving) { this.draft.remove(entry.id); this.clearError(); this.render(); this.input.focus({ preventScroll: true }); this.hideSuggestions(); } }); remove.dataset.appearanceFontRemove = String(entry.id);
      const handle = iconButton("menu", "Reorder " + entry.name, () => {}); handle.draggable = true; handle.dataset.appearanceFontHandle = String(entry.id); handle.setAttribute("aria-keyshortcuts", "ArrowUp ArrowDown");
      handle.addEventListener("keydown", event => { if ((event.key === "ArrowUp" || event.key === "ArrowDown") && !event.isComposing && this.owned() && !this.saving) { event.preventDefault(); event.stopPropagation(); const at = this.draft.entries.findIndex(e => e.id === entry.id); if (this.draft.move(entry.id, at + (event.key === "ArrowUp" ? -1 : 1))) { this.render(entry.id); } } });
      handle.addEventListener("dragstart", event => { if (!event.dataTransfer || !this.owned() || this.saving) { event.preventDefault(); return; } this.drag = { id: entry.id, token: crypto.randomUUID() }; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData(this.dragType, this.drag.token); });
      handle.addEventListener("dragend", () => { this.drag = null; });
      row.addEventListener("dragover", event => { if (event.dataTransfer?.types.includes(this.dragType) && this.drag && this.owned() && !this.saving) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; } });
      row.addEventListener("drop", event => {
        const drag = this.drag; this.drag = null;
        if (!event.dataTransfer || !drag || event.dataTransfer.getData(this.dragType) !== drag.token || !this.owned() || this.saving) { return; }
        event.preventDefault(); event.stopPropagation(); const from = this.draft.entries.findIndex(e => e.id === drag.id), target = this.draft.entries.findIndex(e => e.id === entry.id), below = event.clientY >= row.getBoundingClientRect().top + row.getBoundingClientRect().height / 2;
        const slot = target + (below ? 1 : 0), to = slot - (from < slot ? 1 : 0);
        if (this.draft.move(drag.id, to)) { this.render(drag.id); }
      });
      row.append(name, availability, remove, handle); this.list.append(row);
    }
    if (focusId !== undefined) { this.list.querySelector<HTMLElement>('[data-appearance-font-handle="' + focusId + '"]')?.focus({ preventScroll: true }); }
  }

  private addFont(value: string): void {
    if (!this.owned() || this.saving) { return; }
    if (!value.trim()) { this.clearError(); return; }
    try { this.draft.add(value); this.clearError(); this.input.value = ""; this.hideSuggestions(); this.render(); this.input.focus({ preventScroll: true }); this.hideSuggestions(); }
    catch (error) { this.showError(error instanceof Error ? error.message : String(error)); }
  }
  private renderSuggestions(): void {
    if (!this.owned() || this.saving || this.options.document.activeElement !== this.input) { return; }
    this.choices = appearanceFontSuggestions(this.input.value, this.names, this.draft.entries); this.selected = -1; this.suggestions.replaceChildren();
    this.choices.forEach((name, i) => { const item = this.options.document.createElement("div"); item.id = this.suggestions.id + "-" + i; item.className = "suggestion-item"; item.setAttribute("role", "option"); item.setAttribute("aria-selected", "false"); item.textContent = name; item.style.fontFamily = appearanceFontCss(name); item.addEventListener("mousedown", e => e.preventDefault()); item.addEventListener("click", () => this.addFont(name)); this.suggestions.append(item); });
    if (!this.choices.length) { this.hideSuggestions(); return; }
    const bounds = this.input.getBoundingClientRect(), win = this.options.document.defaultView!, height = Math.min(240, this.choices.length * 32 + 8), below = win.innerHeight - bounds.bottom - 8;
    Object.assign(this.suggestions.style, { position: "fixed", inset: "auto", margin: "0", left: Math.max(8, Math.min(bounds.left, win.innerWidth - Math.min(320, win.innerWidth - 16) - 8)) + "px", top: (below >= Math.min(height, 100) ? bounds.bottom + 4 : Math.max(8, bounds.top - height - 4)) + "px", width: Math.min(320, win.innerWidth - 16) + "px", maxHeight: Math.max(60, Math.min(height, below >= 100 ? below : bounds.top - 12)) + "px" });
    this.suggestions.hidden = false; if (!this.suggestionOpen && typeof this.suggestions.showPopover === "function") { this.suggestions.showPopover(); }
    this.suggestionOpen = true; this.input.setAttribute("aria-expanded", "true"); this.input.removeAttribute("aria-activedescendant");
  }
  private markSuggestion(): void { [...this.suggestions.children].forEach((item, i) => { item.setAttribute("aria-selected", String(i === this.selected)); if (i === this.selected) { this.input.setAttribute("aria-activedescendant", item.id); (item as HTMLElement).scrollIntoView({ block: "nearest" }); } }); }
  private hideSuggestions(): void { if (this.suggestions.matches(":popover-open")) { this.suggestions.hidePopover(); } this.suggestionOpen = false; this.suggestions.hidden = true; this.input.setAttribute("aria-expanded", "false"); this.input.removeAttribute("aria-activedescendant"); }

  private async discoverFonts(): Promise<void> {
    if (!this.owned() || this.saving || this.discover.disabled) { return; }
    const win = this.options.document.defaultView as Window & { queryLocalFonts?: () => Promise<unknown> };
    if (typeof win.queryLocalFonts !== "function") { return; }
    const generation = ++this.discovery; this.discover.disabled = true; this.status.textContent = "Reading installed font names…"; this.hideSuggestions();
    try {
      const pending = win.queryLocalFonts(); // Must be invoked directly from the user's button event.
      const fonts = appearanceFontInventory(await pending);
      if (!this.live || generation !== this.discovery || !this.owned()) { return; }
      this.inventory = new Set(fonts); this.names = [...new Set([...this.names, ...fonts])].sort((a, b) => a.localeCompare(b)); this.status.textContent = "Installed font names loaded. Type a name to filter suggestions."; this.render(); this.input.focus({ preventScroll: true }); this.renderSuggestions();
    } catch (error) {
      if (!this.live || generation !== this.discovery || !this.owned()) { return; }
      this.status.textContent = (error instanceof Error && error.name === "NotAllowedError" ? "Font access was not allowed." : "Installed fonts could not be listed.") + " You can still add a local font by name.";
    } finally { if (this.live && generation === this.discovery && this.options.current()) { this.discover.disabled = false; } }
  }
  private async commit(): Promise<void> {
    if (!this.owned() || this.saving) { return; }
    this.saving = true; this.save.disabled = true; this.add.disabled = true; this.input.disabled = true; this.hideSuggestions(); this.clearError();
    try { await this.options.save(this.draft.value()); if (this.live) { super.close(); } }
    catch (error) { if (this.live) { this.showError(error instanceof Error ? error.message : String(error)); } }
    finally { this.saving = false; if (this.live) { this.save.disabled = !this.options.current(); this.add.disabled = false; this.input.disabled = false; } }
  }
}
