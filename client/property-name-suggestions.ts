import type { App } from "./app";
import { icon } from "./icons";
import { propertyTypePresentation } from "./property-presentation";
import { prepareFuzzySearch, type SearchResult } from "./suggestions";

export interface PropertyNameChoice { readonly name: string; readonly widget: string; readonly match: SearchResult }

/** The original key picker ranks known, unused names; Shift+Enter keeps a literal new name. */
export function propertyNameChoices(app: App, existing: readonly string[], query: string): PropertyNameChoice[] {
  if (query.length > 256 || /[\x00-\x1f\x7f]/.test(query)) { return []; }
  const used = new Set(existing.map(name => name.toLowerCase())), match = prepareFuzzySearch(query), result: PropertyNameChoice[] = [];
  let inspected = 0, characters = 0;
  for (const info of Object.values(app.metadataTypeManager.getAllProperties())) {
    if (++inspected > 10_000) { break; }
    const name = info.name;
    if (typeof name !== "string" || name.length > 256 || !name.trim() || /[\x00-\x1f\x7f]/.test(name)) { continue; }
    characters += name.length;
    if (characters > 262_144) { break; }
    if (used.has(name.toLowerCase())) { continue; }
    const found = query === "" ? { score: 0, matches: [] } : match(name);
    if (found) { result.push({ name, widget: info.widget, match: found }); }
  }
  return result.sort((left, right) => right.match.score - left.match.score).slice(0, 100);
}

let nextListId = 0;

/** An owner-document key picker with revocable pointer and keyboard choices. */
export class PropertyNameSuggestions {
  private readonly document: Document;
  private readonly abort: AbortController;
  private readonly list: HTMLDivElement;
  private readonly results: HTMLDivElement;
  private popupAbort: AbortController | null = null;
  private choices: PropertyNameChoice[] = [];
  private selected = -1;
  private generation = 0;
  private query = "";
  private composing = false;
  private disposed = false;

  constructor(private readonly input: HTMLInputElement, private readonly options: {
    current: () => boolean;
    choices: (query: string) => PropertyNameChoice[];
    accept: (name: string) => void;
    error: (message: string) => void;
  }) {
    const document = this.document = input.ownerDocument;
    this.abort = new (document.defaultView?.AbortController ?? AbortController)();
    this.list = document.createElement("div");
    this.list.className = "suggestion-container mod-property-key";
    this.list.dataset.propertyNameSuggestions = "";
    this.list.id = `property-name-suggestions-${++nextListId}`;
    this.results = document.createElement("div"); this.results.className = "suggestion";
    this.results.setAttribute("role", "listbox"); this.results.setAttribute("aria-label", "Property names");
    this.results.id = this.list.id + "-results";
    this.list.append(this.results);
    Object.assign(this.list.style, { position: "fixed" });
    input.autocomplete = "off"; input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", this.results.id); input.setAttribute("aria-expanded", "false");
    const on = (type: string, listener: EventListener): void => input.addEventListener(type, listener, { signal: this.abort.signal, capture: type === "keydown" });
    on("focus", () => this.show());
    on("input", event => { if (!this.composing && !(event as InputEvent).isComposing) { this.show(); } });
    on("blur", () => this.close());
    on("compositionstart", () => { this.composing = true; this.close(); });
    on("compositionend", () => { this.composing = false; });
    on("keydown", event => {
      const key = event as KeyboardEvent;
      if (this.composing || key.isComposing || key.keyCode === 229 || key.defaultPrevented || key.metaKey || key.altKey) { return; }
      if (!this.available()) { this.close(); return; }
      if (key.key === "Enter" && key.shiftKey) {
        key.preventDefault(); key.stopImmediatePropagation(); this.close(); this.options.accept(input.value.trim()); return;
      }
      if (key.key === "Escape" && this.isOpen) {
        key.preventDefault(); key.stopImmediatePropagation(); this.close(); return;
      }
      if (!this.isOpen) { return; }
      if ((!key.ctrlKey && (key.key === "ArrowDown" || key.key === "ArrowUp")) || key.ctrlKey && ["n", "p"].includes(key.key.toLowerCase())) {
        key.preventDefault(); key.stopImmediatePropagation();
        this.selected = (this.selected + (key.key === "ArrowDown" || key.key.toLowerCase() === "n" ? 1 : -1) + this.choices.length) % this.choices.length;
        this.paint();
      } else if (!key.ctrlKey && ["Home", "End", "PageUp", "PageDown"].includes(key.key)) {
        key.preventDefault(); key.stopImmediatePropagation();
        const height = this.results.children.item(this.selected)?.getBoundingClientRect().height || 1;
        const page = Math.max(1, Math.floor(this.results.clientHeight / height));
        const padding = this.document.defaultView?.getComputedStyle(this.results).paddingTop;
        const first = Math.floor(((this.results.scrollTop || 0) - (parseFloat(padding ?? "") || 0)) / height), last = first + page - 1;
        const next = key.key === "PageDown" ? this.selected >= last ? last + page : last : this.selected <= first ? first - page : first;
        this.selected = key.key === "Home" ? 0 : key.key === "End" ? this.choices.length - 1 : Math.max(0, Math.min(this.choices.length - 1, next));
        this.paint();
      } else if (!key.ctrlKey && key.key === "Enter" && !key.shiftKey && this.selected >= 0) {
        key.preventDefault(); key.stopImmediatePropagation(); this.choose(this.choices[this.selected], this.generation);
      }
    });
  }

  get isOpen(): boolean { return this.popupAbort !== null && this.choices.length > 0; }

  private available(): boolean {
    return !this.disposed && !this.composing && this.input.ownerDocument === this.document && this.input.isConnected
      && this.document.activeElement === this.input && !this.input.disabled && !this.input.readOnly && this.options.current();
  }

  show(): void {
    this.close();
    if (!this.available()) { return; }
    this.query = this.input.value;
    try { this.choices = this.options.choices(this.query); }
    catch (error) { this.options.error(error instanceof Error ? error.message : String(error)); return; }
    if (!this.choices.length) { return; }
    const generation = this.generation;
    for (const [index, choice] of this.choices.entries()) {
      const row = this.document.createElement("div"); row.className = "suggestion-item mod-complex";
      row.id = this.list.id + "-option-" + index; row.dataset.propertyNameChoice = choice.name;
      row.setAttribute("role", "option");
      const glyph = this.document.createElement("div"), flair = this.document.createElement("span");
      glyph.className = "suggestion-icon"; flair.className = "suggestion-flair";
      flair.append(icon(propertyTypePresentation(choice.widget).icon)); glyph.append(flair);
      const content = this.document.createElement("div"), title = this.document.createElement("div");
      content.className = "suggestion-content"; title.className = "suggestion-title";
      let offset = 0;
      for (const [from, to] of choice.match.matches) {
        title.append(this.document.createTextNode(choice.name.slice(offset, from)));
        const highlight = this.document.createElement("span"); highlight.className = "suggestion-highlight"; highlight.textContent = choice.name.slice(from, to); title.append(highlight); offset = to;
      }
      title.append(this.document.createTextNode(choice.name.slice(offset))); content.append(title); row.append(glyph, content);
      row.addEventListener("pointerdown", event => event.preventDefault()); row.addEventListener("mousedown", event => event.preventDefault());
      row.addEventListener("pointermove", () => { if (this.owns(row, generation)) { this.selected = index; this.paint(); } });
      row.addEventListener("click", event => { if (!event.defaultPrevented && this.owns(row, generation)) { event.preventDefault(); this.choose(choice, generation); } });
      this.results.append(row);
    }
    this.document.body.append(this.list);
    this.popupAbort = new (this.document.defaultView?.AbortController ?? AbortController)();
    for (const event of ["scroll", "resize"]) { this.document.defaultView?.addEventListener(event, () => this.position(), { capture: true, signal: this.popupAbort.signal }); }
    this.selected = 0; this.input.setAttribute("aria-expanded", "true"); this.position(); this.paint();
  }

  private owns(row: Element, generation: number): boolean {
    return this.available() && this.isOpen && generation === this.generation && this.input.value === this.query
      && this.list.ownerDocument === this.document && this.list.parentElement === this.document.body && this.results.parentElement === this.list
      && row.ownerDocument === this.document && row.isConnected && row.parentElement === this.results;
  }

  private choose(choice: PropertyNameChoice, generation: number): void {
    const row = this.results.children.item(this.choices.indexOf(choice));
    if (!row || !this.owns(row, generation)) { return; }
    this.input.value = choice.name.trim(); this.close(); this.options.accept(this.input.value);
  }

  private paint(): void {
    for (const [index, row] of [...this.results.children].entries()) {
      row.classList.toggle("is-selected", index === this.selected); row.setAttribute("aria-selected", String(index === this.selected));
      if (index === this.selected) { this.input.setAttribute("aria-activedescendant", row.id); row.scrollIntoView({ block: "nearest" }); }
    }
  }

  private position(): void {
    if (!this.available()) { this.close(); return; }
    const bounds = this.input.getBoundingClientRect(), window = this.document.defaultView;
    if (!window || bounds.bottom < 0 || bounds.top > window.innerHeight || bounds.right < 0 || bounds.left > window.innerWidth) { this.close(); return; }
    const popup = this.list.getBoundingClientRect();
    this.list.style.left = Math.max(8, Math.min(bounds.left, window.innerWidth - popup.width - 8)) + "px";
    this.list.style.top = Math.max(8, bounds.bottom + popup.height + 5 <= window.innerHeight - 8 ? bounds.bottom + 5 : bounds.top - popup.height - 5) + "px";
  }

  close(): void {
    this.generation++; this.popupAbort?.abort(); this.popupAbort = null;
    this.choices = []; this.selected = -1; this.results.replaceChildren(); this.list.remove();
    this.input.setAttribute("aria-expanded", "false"); this.input.removeAttribute("aria-activedescendant");
  }

  dispose(): void { this.disposed = true; this.close(); this.abort.abort(); this.input.removeAttribute("aria-controls"); }
}
