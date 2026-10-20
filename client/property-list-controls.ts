import { focusPropertyInput, normalizePropertyText, pastePropertyText, propertyInputReadonly, propertyInputValue, setPropertyInputValue } from "./property-input";

export interface PropertyListMutation {
  readonly kind: "add" | "edit" | "remove";
  readonly index?: number;
  readonly input?: HTMLDivElement;
  readonly guard?: (source: string) => void;
  readonly transform?: (updated: string, original: string) => string;
}
export interface PropertyListInputContext {
  readonly index: number | null;
  readonly existing: readonly string[];
  next(value: string): string[];
  commit(values: readonly string[], guard?: (source: string) => void, transform?: (updated: string, original: string) => string): Promise<boolean>;
  literal(): void;
}
interface InputSuggestions { readonly suppressBlurCommit: boolean; readonly accepting: boolean; dispose(): void }
interface ReturnOwner { current(): boolean; root(): HTMLElement | null; row(): HTMLElement | null }
export interface PropertyListControlOptions {
  readonly container: HTMLElement;
  readonly values: readonly string[];
  readonly label: string;
  readonly writable: () => boolean;
  readonly current: () => boolean;
  readonly create: (value: string) => string | null;
  readonly duplicate?: (value: string, values: readonly string[]) => number;
  readonly render: (value: string, index: number, content: HTMLDivElement, pill: HTMLDivElement) => void;
  readonly removeIcon: () => Node;
  readonly begin: (input: HTMLDivElement | null, clean: boolean) => void;
  readonly change: (values: readonly string[], mutation: PropertyListMutation) => Promise<boolean>;
  readonly captureReturn: (requireSession?: boolean) => ReturnOwner;
  readonly cancel: () => void;
  readonly error: (message: string) => void;
  readonly setupInput?: (input: HTMLDivElement, context: PropertyListInputContext) => InputSuggestions | undefined;
  readonly editOverride?: (index: number, pill: HTMLDivElement) => boolean;
  readonly menu?: (event: MouseEvent, index: number, actions: { edit(): void; remove(): void }) => void;
}
const controls = new WeakMap<HTMLElement, PropertyListControls>();

/** Direct, focusable list pills. Source transactions and ownership stay with the row. */
export class PropertyListControls {
  readonly element: HTMLDivElement;
  readonly input: HTMLDivElement;
  private readonly pills: HTMLDivElement[] = [];
  private readonly abort: AbortController;
  private readonly suggestions = new Map<HTMLDivElement, InputSuggestions>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private editing: { index: number; input: HTMLDivElement; pill: HTMLDivElement; initial: string } | null = null;
  private readonly edited = new WeakSet<HTMLDivElement>();
  private readonly baselines = new WeakMap<HTMLDivElement, string>();
  private readonly composing = new WeakSet<HTMLDivElement>();
  private pending = false;
  private rejected = false;
  private disposed = false;
  private returning = false;

  constructor(private readonly options: PropertyListControlOptions) {
    const document = options.container.ownerDocument;
    this.abort = new (document.defaultView?.AbortController ?? AbortController)();
    this.element = document.createElement("div"); this.element.className = "multi-select-container"; this.element.tabIndex = -1; this.element.dataset.propertyList = "";
    this.input = this.createInput("add", `Add value to ${options.label}`);
    this.input.setAttribute("placeholder", options.values.length ? "" : "Empty");
    for (const [index, value] of options.values.entries()) {
      const pill = document.createElement("div"), content = document.createElement("div"), remove = document.createElement("div");
      pill.className = "multi-select-pill"; pill.tabIndex = 0; pill.dataset.propertyListIndex = String(index); pill.dataset.propertyEditValue = String(index);
      content.className = "multi-select-pill-content";
      remove.className = "multi-select-pill-remove-button"; remove.dataset.propertyListRemove = String(index); remove.setAttribute("role", "button"); remove.setAttribute("aria-label", `Remove value ${value}`); remove.setAttribute("aria-disabled", String(!options.writable())); remove.append(options.removeIcon());
      pill.append(content, remove); options.render(value, index, content, pill);
      if (options.duplicate && options.duplicate(value, options.values.slice(0, index)) >= 0) { pill.classList.add("is-invalid"); }
      this.pills.push(pill); this.element.append(pill);
      this.on(pill, "dblclick", event => { event.preventDefault(); event.stopPropagation(); this.edit(index); });
      this.on(pill, "keydown", event => {
        const key = event as KeyboardEvent; if (key.defaultPrevented || key.isComposing || key.keyCode === 229 || key.target !== pill) { return; }
        if (key.key === "Enter") { key.preventDefault(); this.edit(index); }
        else if (key.key === "Escape") { key.preventDefault(); this.focus(); }
        else if (key.key === "Backspace") { key.preventDefault(); void this.remove(index, true); }
        else if (key.key === "ArrowUp") { key.preventDefault(); this.focusPill(0); }
        else if (key.key === "ArrowDown") { key.preventDefault(); this.focus(); }
        else if (key.key === "ArrowLeft") { key.preventDefault(); this.focusPill(index - 1); }
        else if (key.key === "ArrowRight") { key.preventDefault(); this.focusPill(index + 1); }
      });
      this.on(pill, "copy", event => {
        const copy = event as ClipboardEvent;
        if (copy.target !== pill || !this.live() || !copy.clipboardData) { return; }
        copy.preventDefault(); copy.stopPropagation(); copy.clipboardData.setData("text/plain", value);
      });
      this.on(pill, "contextmenu", event => { event.preventDefault(); event.stopPropagation(); if (this.live()) { pill.focus(); options.menu?.(event as MouseEvent, index, { edit: () => this.edit(index), remove: () => { void this.remove(index); } }); } });
      this.on(remove, "mousedown", event => event.preventDefault());
      this.on(remove, "click", event => { event.preventDefault(); event.stopPropagation(); void this.remove(index); });
    }
    this.element.append(this.input); options.container.append(this.element); controls.set(this.element, this);
    this.setup(this.input, null);
    this.on(this.input, "keydown", event => {
      const key = event as KeyboardEvent; if (!this.keyAvailable(this.input, key)) { return; }
      if (key.key === "Enter" && this.text(this.input).length > 0) { key.preventDefault(); void this.submit(this.input, null, true); }
      else if (key.key === "Escape") { key.preventDefault(); this.cancelAdd(); }
      else if (key.key === "Backspace" && !this.text(this.input) && this.pills.length) { key.preventDefault(); this.focusPill(this.pills.length - 1); }
      else if (key.key === "ArrowLeft" && !this.text(this.input)) {
        const selection = document.getSelection(); if (selection?.rangeCount && selection.getRangeAt(0).startOffset === 0) { key.preventDefault(); this.focusPill(this.pills.length - 1); }
      }
    });
    this.on(this.input, "blur", event => { if (!event.defaultPrevented && !this.returning && !this.suppressed(this.input) && !this.composing.has(this.input)) { void this.submit(this.input, null, false); } });
    this.on(this.element, "click", event => { if (event.target === this.element) { this.focus(); } });
  }

  get hasDraft(): boolean { return this.pending || this.rejected || Boolean(this.editing) || this.composing.has(this.input) || Boolean(this.text(this.input)); }
  get editingIndex(): number | null { return this.editing?.index ?? null; }
  private text(input: HTMLDivElement): string { return propertyInputValue(input); }
  private live(): boolean { return !this.disposed && this.element.isConnected && this.options.current(); }
  private available(): boolean { return this.live() && !this.pending && this.options.writable(); }
  private on(node: HTMLElement, type: string, handler: EventListener, capture = false): void { node.addEventListener(type, handler, { signal: this.abort.signal, capture }); }
  private keyAvailable(input: HTMLDivElement, key: KeyboardEvent): boolean { return !key.defaultPrevented && !key.isComposing && key.keyCode !== 229 && !this.composing.has(input) && !this.pending && this.live(); }
  private suppressed(input: HTMLDivElement): boolean { return Boolean(this.suggestions.get(input)?.suppressBlurCommit); }
  private clean(input: HTMLDivElement): boolean { return !this.edited.has(input) && !this.rejected && this.text(input) === this.baselines.get(input); }
  private createInput(kind: "add" | "edit", label: string): HTMLDivElement {
    const input = this.options.container.ownerDocument.createElement("div"); input.className = "multi-select-input"; input.tabIndex = 0;
    input.dataset.propertyListInput = kind; input.dataset.propertyText = ""; input.dataset.metadataInput = "";
    input.setAttribute("contenteditable", String(this.options.writable())); input.setAttribute("aria-readonly", String(!this.options.writable())); input.setAttribute("role", "textbox"); input.setAttribute("aria-label", label);
    this.on(input, "compositionstart", () => this.composing.add(input)); this.on(input, "compositionend", () => { this.composing.delete(input); if (this.text(input) !== this.baselines.get(input)) { this.edited.add(input); } });
    this.on(input, "focus", () => this.options.begin(input, this.clean(input)));
    this.on(input, "beforeinput", event => { if (!event.defaultPrevented && !(event as InputEvent).isComposing) { this.options.begin(input, this.clean(input)); } });
    this.on(input, "input", event => { if (!this.composing.has(input) && !(event as InputEvent).isComposing) { normalizePropertyText(input, event as InputEvent); this.edited.add(input); } }, true);
    this.on(input, "paste", event => { if (this.composing.has(input) || !this.available()) { event.preventDefault(); return; } pastePropertyText(input, event as ClipboardEvent); });
    setPropertyInputValue(input, ""); this.baselines.set(input, ""); return input;
  }
  private setup(input: HTMLDivElement, index: number | null): void {
    this.options.begin(input, true);
    const instance = this.options.setupInput?.(input, { index, existing: this.options.values.filter((_, at) => at !== index),
      next: value => index === null ? [...this.options.values, value] : this.options.values.map((prior, at) => at === index ? value : prior),
      commit: async (values, guard, transform) => {
        try {
          const at = index ?? this.options.values.length, candidate = this.candidate(values[at], index); if (candidate === null) { return false; }
          const next = index === null ? [...this.options.values, candidate] : this.options.values.map((prior, position) => position === index ? candidate : prior);
          return this.mutate(next, { kind: index === null ? "add" : "edit", index: index ?? undefined, input, guard, transform }, true);
        } catch (error) { this.rejected = true; this.options.error(error instanceof Error ? error.message : String(error)); return false; }
      },
      literal: () => { void this.submit(input, index, true); } });
    if (instance) { this.suggestions.set(input, instance); }
  }
  focus(mode: "both" | "start" | "end" = "both"): void { if (this.live()) { focusPropertyInput(this.input, mode); } }
  focusPill(index: number): void { if (this.live()) { (this.pills[Math.max(0, index)] ?? this.input).focus(); } }
  edit(index: number): void {
    if (!this.available() || index < 0 || index >= this.pills.length || this.options.editOverride?.(index, this.pills[index])) { return; }
    this.restoreEdit(false);
    const pill = this.pills[index], initial = this.options.values[index], input = this.createInput("edit", `Edit value ${index + 1} in ${this.options.label}`);
    input.dataset.propertyEditIndex = String(index); input.dataset.propertyListEdit = ""; setPropertyInputValue(input, initial); this.baselines.set(input, initial);
    this.editing = { index, pill, input, initial }; this.element.insertBefore(input, pill); pill.remove(); this.setup(input, index);
    this.on(input, "keydown", event => {
      const key = event as KeyboardEvent; if (!this.keyAvailable(input, key)) { return; }
      if (key.key === "Enter" && this.text(input).length) { key.preventDefault(); void this.submit(input, index, true); }
      else if (key.key === "Escape") { key.preventDefault(); this.cancelEditor(true); }
    });
    this.on(input, "blur", event => { if (!event.defaultPrevented && !this.returning && this.editing?.input === input && !this.composing.has(input) && !this.suppressed(input)) {
      if (this.text(input)) { void this.submit(input, index, false); } else { this.cancelEditor(false); }
    } });
    focusPropertyInput(input);
  }
  private restoreEdit(focus: boolean): void {
    const editor = this.editing; if (!editor) { return; } this.editing = null; this.returning = true;
    this.suggestions.get(editor.input)?.dispose(); this.suggestions.delete(editor.input);
    this.element.insertBefore(editor.pill, editor.input); editor.input.remove(); this.rejected = false; this.options.error("");
    if (focus && this.live()) { editor.pill.focus(); } this.returning = false;
  }
  private cancelEditor(focus: boolean): void {
    const editor = this.editing; if (!editor) { return; } const owner = this.options.captureReturn(false);
    this.restoreEdit(false); this.options.cancel(); const root = owner.root(), replacement = root ? controls.get(root) : undefined, active = editor.input.ownerDocument.activeElement;
    if (focus && owner.current() && (active === editor.input || active === editor.input.ownerDocument.body || active === owner.row() || owner.row()?.contains(active) || root?.contains(active))) {
      if (replacement) { replacement.focusPill(editor.index); } else { owner.row()?.focus(); }
    }
  }
  private cancelAdd(): void {
    if (!this.live()) { return; } const owner = this.options.captureReturn(false); this.returning = true;
    setPropertyInputValue(this.input, ""); this.edited.delete(this.input); this.rejected = false; this.options.error("");
    try {
      this.options.cancel(); const root = owner.root(), active = this.input.ownerDocument.activeElement;
      if (owner.current() && (active === this.input || active === this.input.ownerDocument.body || active === owner.row() || owner.row()?.contains(active) || root?.contains(active))) { owner.row()?.focus(); }
    } finally { this.returning = false; }
  }
  private candidate(value: string, index: number | null): string | null {
    const candidate = this.options.create(value); if (!candidate) { return null; }
    const duplicate = this.options.duplicate?.(candidate, this.options.values);
    if (duplicate !== undefined && duplicate >= 0 && duplicate !== index) {
      const pill = this.pills[duplicate]; pill?.classList.add("multi-select-duplicate");
      const timer = setTimeout(() => { this.timers.delete(timer); pill?.classList.remove("multi-select-duplicate"); }, 2000); this.timers.add(timer); return null;
    }
    return candidate;
  }
  private async submit(input: HTMLDivElement, index: number | null, focus: boolean): Promise<boolean> {
    if (!this.available() || propertyInputReadonly(input) || this.composing.has(input) || this.suppressed(input)) { return false; }
    const raw = this.text(input); if (!raw) { return false; }
    if (index !== null && raw === this.options.values[index]) { this.cancelEditor(focus); return true; }
    try {
      const candidate = this.candidate(raw, index); if (candidate === null) { return false; }
      const next = index === null ? [...this.options.values, candidate] : this.options.values.map((value, at) => at === index ? candidate : value);
      return this.mutate(next, { kind: index === null ? "add" : "edit", index: index ?? undefined, input }, focus);
    } catch (error) { this.rejected = true; this.options.error(error instanceof Error ? error.message : String(error)); return false; }
  }
  async append(values: readonly string[], guard?: (source: string) => void): Promise<boolean> {
    if (!this.available() || this.editing || this.composing.has(this.input)) { return false; }
    try {
      const next = [...this.options.values];
      for (const value of values) { const candidate = this.options.create(value); if (candidate && (!this.options.duplicate || this.options.duplicate(candidate, next) < 0)) { next.push(candidate); } }
      if (next.length === this.options.values.length) { return false; }
      this.options.begin(null, true); return this.mutate(next, { kind: "add", guard }, false);
    } catch (error) { this.options.error(error instanceof Error ? error.message : String(error)); return false; }
  }
  private async remove(index: number, keyboard = false): Promise<boolean> {
    if (!this.available() || index < 0 || index >= this.options.values.length) { return false; }
    this.restoreEdit(false); this.options.begin(null, true);
    return this.mutate(this.options.values.filter((_, at) => at !== index), { kind: "remove", index }, keyboard);
  }
  private async mutate(values: readonly string[], mutation: PropertyListMutation, focus: boolean): Promise<boolean> {
    if (!this.available() || mutation.input && this.composing.has(mutation.input)) { return false; }
    const owner = this.options.captureReturn(), document = this.element.ownerDocument, carry = mutation.kind === "add" && mutation.input === this.input ? "" : this.text(this.input); let intervened = false;
    const gesture = (): void => { intervened = true; };
    for (const type of ["pointerdown", "keydown"]) { document.addEventListener(type, gesture, true); }
    this.pending = true;
    try {
      const accepted = await this.options.change(values, mutation); this.rejected = !accepted;
      const root = owner.root(), replacement = root ? controls.get(root) : undefined;
      if (accepted && owner.current() && replacement && carry && !replacement.text(replacement.input)) {
        replacement.options.begin(replacement.input, true); setPropertyInputValue(replacement.input, carry); replacement.edited.add(replacement.input);
        if (document.activeElement === replacement.input) { replacement.input.dispatchEvent(new (document.defaultView?.Event ?? Event)("input", { bubbles: true })); }
      }
      if (!intervened && owner.current()) {
        const active = document.activeElement, activeInOld = active === mutation.input || active === this.input || this.pills.includes(active as HTMLDivElement), activeInNew = active === owner.row() || Boolean(root?.contains(active));
        if (activeInOld || activeInNew || active === document.body) {
          if (accepted && focus && replacement) {
            if (mutation.kind === "edit") { replacement.focusPill(mutation.index ?? 0); }
            else if (mutation.kind === "remove") { replacement.focusPill((mutation.index ?? 0) - 1); }
            else { replacement.focus(); }
          } else if (!accepted && mutation.input?.isConnected) { mutation.input.focus({ preventScroll: true }); }
        }
      }
      return accepted;
    } catch (error) { this.rejected = true; this.options.error(error instanceof Error ? error.message : String(error)); return false; }
    finally { this.pending = false; for (const type of ["pointerdown", "keydown"]) { document.removeEventListener(type, gesture, true); } }
  }
  dispose(): void {
    this.disposed = true; this.abort.abort(); for (const timer of this.timers) { clearTimeout(timer); } this.timers.clear();
    for (const instance of this.suggestions.values()) { instance.dispose(); } this.suggestions.clear(); controls.delete(this.element);
  }
}
