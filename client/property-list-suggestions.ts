import type { App } from "./app";
import { prepareFuzzySearch, type SearchResult } from "./suggestions";
import { propertyInputReadonly, propertyInputValue, setPropertyInputSelection, setPropertyInputValue } from "./property-input";
import { validTag } from "./markdown";

export interface PropertyTagChoice { readonly value: string; readonly match: SearchResult }
const compare = new Intl.Collator(undefined, { usage: "sort", sensitivity: "base", numeric: true }).compare;
export function propertyTagChoices(app: App, existing: readonly string[], query: string): PropertyTagChoice[] {
  if (query.length > 256 || /[\x00-\x1f\x7f]/.test(query)) { return []; }
  const withHash = query.startsWith("#"), empty = !query || query === "#", match = prepareFuzzySearch(query.toLowerCase()), result: PropertyTagChoice[] = [];
  let characters = 0;
  for (const key of Object.keys(app.metadataCache.getTags()).slice(0, 10_000).sort(compare)) {
    if (key.length > 1024 || (characters += key.length) > 262_144) { continue; }
    const tag = key.startsWith("#") ? key.slice(1) : key; if (!validTag(tag)) { continue; }
    const value = withHash ? "#" + tag : tag; if (existing.includes(value)) { continue; }
    const found = empty ? { score: 0, matches: [] } : match(value);
    if (found) { result.push({ value, match: found }); }
  }
  return result.sort((left, right) => right.match.score - left.match.score).slice(0, 100);
}

let nextId = 0;
/** Global tag completion: Tab fills the next path segment; Enter adds a selected tag. */
export class PropertyListTagSuggestions {
  private readonly list: HTMLDivElement;
  private readonly abort: AbortController;
  private choices: PropertyTagChoice[] = [];
  private selected = -1;
  private generation = 0;
  private query = "";
  private composing = false;
  private choosing = false;
  private disposed = false;
  private observer: MutationObserver | null = null;
  constructor(private readonly input: HTMLDivElement, private readonly options: {
    current(): boolean; choices(query: string): PropertyTagChoice[];
    accept(value: string, query: string, current: () => boolean): Promise<boolean>; error(message: string): void;
  }) {
    const document = input.ownerDocument;
    this.abort = new (document.defaultView?.AbortController ?? AbortController)();
    this.list = document.createElement("div"); this.list.className = "suggestion-container mod-property-value"; this.list.dataset.propertyTagSuggestions = "";
    this.list.id = "property-tag-suggestions-" + ++nextId; this.list.setAttribute("role", "listbox"); this.list.setAttribute("aria-label", "Tags"); this.list.hidden = true;
    Object.assign(this.list.style, { position: "fixed", zIndex: "1100", maxHeight: "240px", overflowY: "auto" }); document.body.append(this.list);
    input.setAttribute("aria-autocomplete", "list"); input.setAttribute("aria-controls", this.list.id); input.setAttribute("aria-expanded", "false");
    const on = (type: string, listener: EventListener, capture = false): void => input.addEventListener(type, listener, { signal: this.abort.signal, capture });
    on("focus", () => this.show()); on("input", event => { if (!this.composing && !(event as InputEvent).isComposing) { this.show(); } });
    on("blur", () => { if (!this.choosing) { this.close(); } }); on("compositionstart", () => { this.composing = true; this.close(); }); on("compositionend", () => { this.composing = false; });
    document.addEventListener("pointerdown", event => { if (!this.choosing && !this.input.contains(event.target as Node) && !this.list.contains(event.target as Node)) { this.close(); } }, { signal: this.abort.signal, capture: true });
    for (const type of ["scroll", "resize"]) { document.defaultView?.addEventListener(type, () => { if (!this.choosing) { this.close(); } }, { signal: this.abort.signal, capture: true }); }
    on("keydown", event => {
      const key = event as KeyboardEvent;
      if (key.defaultPrevented || key.isComposing || key.keyCode === 229 || this.composing || !this.available() || this.list.hidden) { return; }
      if (key.key === "Escape") { key.preventDefault(); key.stopImmediatePropagation(); this.close(); }
      else if (key.key === "ArrowDown" || key.key === "ArrowUp" || key.ctrlKey && ["n", "p"].includes(key.key.toLowerCase())) {
        key.preventDefault(); key.stopImmediatePropagation(); const down = key.key === "ArrowDown" || key.key.toLowerCase() === "n";
        this.selected = (this.selected + (down ? 1 : this.selected < 0 ? 0 : -1) + this.choices.length) % this.choices.length; this.paint();
      } else if (["Home", "End", "PageUp", "PageDown"].includes(key.key)) {
        key.preventDefault(); key.stopImmediatePropagation(); this.selected = key.key === "Home" ? 0 : key.key === "End" ? this.choices.length - 1
          : Math.max(0, Math.min(this.choices.length - 1, this.selected + (key.key === "PageDown" ? 8 : -8))); this.paint();
      } else if (key.key === "Tab" && this.selected >= 0) {
        key.preventDefault(); key.stopImmediatePropagation(); const choice = this.choices[this.selected], end = choice.match.matches.at(-1)?.[1], slash = end === undefined ? -1 : choice.value.indexOf("/", end);
        const value = slash < 0 ? choice.value : choice.value.slice(0, slash + 1); setPropertyInputValue(input, value); setPropertyInputSelection(input, value.length);
        input.dispatchEvent(new (document.defaultView?.Event ?? Event)("input", { bubbles: true }));
      } else if (key.key === "Enter" && this.selected >= 0) { key.preventDefault(); key.stopImmediatePropagation(); void this.choose(this.choices[this.selected], this.generation); }
    }, true);
  }
  get accepting(): boolean { return this.choosing && !this.disposed; }
  get suppressBlurCommit(): boolean { return this.choosing; }
  private owned(): boolean { return !this.disposed && this.input.isConnected && this.list.isConnected && this.input.ownerDocument === this.list.ownerDocument && this.options.current(); }
  private available(): boolean { return this.owned() && this.input.ownerDocument.activeElement === this.input && !this.composing && !this.choosing && !propertyInputReadonly(this.input); }
  private show(): void {
    this.close(); if (!this.available()) { return; }
    this.query = propertyInputValue(this.input); this.choices = this.options.choices(this.query); if (!this.choices.length) { return; }
    this.selected = this.query ? 0 : -1; const generation = this.generation;
    const rect = this.input.getBoundingClientRect(), width = Math.min(Math.max(220, rect.width), (this.input.ownerDocument.defaultView?.innerWidth ?? 1200) - 16);
    const left = Math.max(8, Math.min(rect.left, (this.input.ownerDocument.defaultView?.innerWidth ?? 1200) - width - 8));
    Object.assign(this.list.style, { left: left + "px", top: rect.bottom + "px", width: width + "px" });
    for (const [index, choice] of this.choices.entries()) {
      const item = this.list.ownerDocument.createElement("div"); item.className = "suggestion-item"; item.dataset.propertyTagChoice = choice.value; item.setAttribute("role", "option"); item.id = this.list.id + "-" + index; item.textContent = choice.value;
      item.addEventListener("mousedown", event => event.preventDefault()); item.addEventListener("pointerdown", event => event.preventDefault());
      item.addEventListener("pointermove", () => { if (generation === this.generation && this.available()) { this.selected = index; this.paint(); } });
      item.addEventListener("click", () => { if (item.parentElement === this.list) { void this.choose(choice, generation); } }); this.list.append(item);
    }
    this.list.hidden = false; this.input.setAttribute("aria-expanded", "true"); this.paint();
    const Observer = this.input.ownerDocument.defaultView?.MutationObserver, owner = this.input.closest(".metadata-container") ?? this.input.parentElement;
    if (Observer && owner) { this.observer = new Observer(() => { if (!this.input.isConnected || this.input.checkVisibility?.() === false) { this.close(); } }); this.observer.observe(owner, { attributes: true, childList: true, subtree: true, attributeFilter: ["hidden", "inert", "class", "style"] }); }
  }
  private paint(): void {
    for (const [index, item] of [...this.list.children].entries()) {
      item.classList.toggle("is-selected", index === this.selected); item.setAttribute("aria-selected", String(index === this.selected));
      if (index === this.selected) { this.input.setAttribute("aria-activedescendant", item.id); }
    }
  }
  private async choose(choice: PropertyTagChoice, generation: number): Promise<void> {
    if (!this.available() || generation !== this.generation || !this.choices.includes(choice) || propertyInputValue(this.input) !== this.query) { return; }
    const query = this.query; this.choosing = true; this.close(); const accepted = this.generation;
    const current = (): boolean => this.owned() && this.choosing && this.generation === accepted && propertyInputValue(this.input) === query;
    try { await this.options.accept(choice.value, query, current); } catch (error) { if (this.owned()) { this.options.error(error instanceof Error ? error.message : String(error)); } }
    finally { this.choosing = false; }
  }
  private close(): void { this.observer?.disconnect(); this.observer = null; this.generation++; this.choices = []; this.selected = -1; this.list.hidden = true; this.list.replaceChildren(); this.input.setAttribute("aria-expanded", "false"); this.input.removeAttribute("aria-activedescendant"); }
  dispose(): void { this.disposed = true; this.close(); this.abort.abort(); this.list.remove(); this.input.removeAttribute("aria-controls"); }
}
