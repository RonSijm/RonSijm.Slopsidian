import { isAlias, isMap, isScalar, parseDocument, stringify, visit } from "yaml";
import type { App } from "./app";
import type { TFile } from "./vault";
import { getBrowserHost } from "./contracts";
import { clearFrontmatterProperties, parseMarkdown, reorderFrontmatterProperties, updateFrontmatter } from "./markdown";
import { checkedStructuredPropertySnapshot, structuredPropertyNumber } from "./structured-properties";

export const PROPERTY_CLIPBOARD_CHANNEL = "slopsidian:property-clipboard";
export const PROPERTY_CLIPBOARD_MIME = "obsidian/properties";
export type PropertyClipboardOperation = "cut" | "copy" | "paste";
export interface PropertyClipboardRow { entry: { key: string; value: unknown }; containerEl: HTMLElement }
export interface PropertyRowClipboardOptions {
  app: App; container: HTMLElement; rows: () => readonly PropertyClipboardRow[]; getFile: () => TFile | null;
  current: (file: TFile) => boolean; order?: () => readonly string[] | null | undefined;
  captureOwner?: () => () => boolean;
  add?: () => unknown; focusBefore?: () => void; focusEnd?: () => void; focusAfter?: () => void;
  undo?: () => unknown; redo?: () => unknown; refresh?: (committedKeys: readonly string[]) => void; error?: (error: unknown) => void;
  native?: { invoke(channel: string, operation: PropertyClipboardOperation): Promise<unknown> } | null;
}

const own = (value: object, key: string): boolean => Object.hasOwn(value, key);
function define(value: Record<string, unknown>, key: string, next: unknown): void {
  Object.defineProperty(value, key, { value: next, enumerable: true, configurable: true, writable: true });
}
function snapshot(value: unknown): unknown {
  const checked = (checkedStructuredPropertySnapshot({ value }) as { value: unknown }).value;
  const numbers = (next: unknown): void => {
    if (typeof next === "number" && Object.is(next, -0)) { throw new Error("Negative zero cannot be copied through the JSON Properties clipboard without losing its identity."); }
    if (next && typeof next === "object") { for (const child of Object.values(next)) { numbers(child); } }
  };
  numbers(checked); return checked;
}
function mapping(value: unknown): Record<string, unknown> {
  const checked = snapshot(value);
  if (!checked || typeof checked !== "object" || Array.isArray(checked)) { throw new Error("The clipboard does not contain a Properties mapping."); }
  return checked as Record<string, unknown>;
}
function equal(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) { return true; }
  if (!left || !right || typeof left !== "object" || typeof right !== "object" || Array.isArray(left) !== Array.isArray(right)) { return false; }
  const a = Object.keys(left), b = Object.keys(right);
  return a.length === b.length && a.every(key => own(right, key) && equal((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]));
}

/** The original payload contains values only; assigned widget types are not copied. */
export function encodePropertyClipboard(rows: readonly Pick<PropertyClipboardRow, "entry">[]): { text: string; custom: string } {
  const values = Object.create(null) as Record<string, unknown>;
  for (const { entry } of rows) {
    if (!entry.key || own(values, entry.key)) { throw new Error("Choose different, named Properties rows to copy."); }
    define(values, entry.key, snapshot(entry.value));
  }
  const safe = mapping(values);
  return { text: stringify(safe, { nullStr: "", lineWidth: 0, aliasDuplicateObjects: false }), custom: JSON.stringify(safe) };
}

export function decodePropertyClipboard(custom: string): Record<string, unknown> {
  const value: unknown = JSON.parse(custom), document = parseDocument(custom, { schema: "json", keepSourceTokens: true });
  if (document.errors.length || document.warnings.length) { throw new Error("The clipboard does not contain unambiguous JSON Properties."); }
  visit(document, (_key, node) => {
    if (isScalar(node) && typeof node.value === "number") { structuredPropertyNumber(node.source ?? ""); }
  });
  return mapping(value);
}

/** Parsed Number values alone cannot prove that the original YAML digits fit. */
function validateSourceNumbers(source: string, names: readonly string[]): void {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(source), closing = /^---[ \t]*(?:\r?\n|$)/gm;
  if (!opening) { throw new Error("The selected Properties rows no longer have a YAML source header."); }
  closing.lastIndex = opening[0].length; const end = closing.exec(source);
  if (!end) { throw new Error("Repair the note's YAML before copying Properties."); }
  const document = parseDocument(source.slice(opening[0].length, end.index), { keepSourceTokens: true, uniqueKeys: true });
  if (document.errors.length || document.warnings.length || !isMap(document.contents)) { throw new Error("Repair the note's YAML before copying Properties."); }
  const checked = new Set<unknown>();
  const inspect = (value: unknown): void => {
    if (!value || checked.has(value)) { return; } checked.add(value);
    visit(value as Parameters<typeof visit>[0], (_key, node) => {
      if (isAlias(node)) { inspect(node.resolve(document)); }
      if (isScalar(node) && typeof node.value === "number") { structuredPropertyNumber(node.source ?? ""); }
    });
  };
  for (const name of names) {
    const pair = document.contents.items.find(pair => isScalar(pair.key) && pair.key.value === name);
    if (!pair) { throw new Error("The selected Properties rows changed before copying."); } inspect(pair.value);
  }
}

/** Original xg semantics, with own data properties and lossless JSON values. */
export function mergePropertyClipboard(target: Record<string, unknown>, incoming: Record<string, unknown>): void {
  for (const key of Object.keys(incoming)) {
    const current = own(target, key) ? target[key] : undefined, next = incoming[key];
    if (current) {
      if (Array.isArray(current) && Array.isArray(next)) { define(target, key, [...new Set([...current, ...next])]); }
      else if (typeof current === "object" && next !== null && typeof next === "object") {
        mergePropertyClipboard(current as Record<string, unknown>, next as Record<string, unknown>);
      } else if (next !== null) { define(target, key, next); }
    } else { define(target, key, next); }
  }
}

interface Capture {
  root: string | null; file: TFile; path: string; source: string; session: unknown; document: Document;
  parent: HTMLElement | null; ownerCurrent: () => boolean;
  selectionEpoch: number;
  focused: PropertyClipboardRow; rows: PropertyClipboardRow[]; entries: { key: string; value: unknown }[]; order?: readonly string[];
  rowOrder: PropertyClipboardRow[];
}

/** Clipboard and row selection never take ownership of a descendant text editor. */
export class PropertyRowClipboard {
  private selected = new Set<PropertyClipboardRow>();
  private disposed = false;
  private generation = 0;
  private selectionEpoch = 0;
  private pending: Promise<void> = Promise.resolve();
  private nativeRetire: (() => void) | null = null;
  private nativeCurrent: (() => boolean) | null = null;
  private readonly listeners: (() => void)[] = [];
  private readonly activities = new Set<() => void>();

  constructor(private readonly options: PropertyRowClipboardOptions) {
    const listen = (type: string, handler: EventListener, capture = false): void => {
      options.container.addEventListener(type, handler, capture);
      this.listeners.push(() => options.container.removeEventListener(type, handler, capture));
    };
    listen("copy", event => { this.handleClipboard(event as ClipboardEvent, "copy"); });
    listen("cut", event => { this.handleClipboard(event as ClipboardEvent, "cut"); });
    listen("paste", event => { this.handleClipboard(event as ClipboardEvent, "paste"); });
    listen("keydown", event => { this.handleKeypress(event as KeyboardEvent); }, true);
    listen("focusin", event => { if (!this.rows().some(row => row.containerEl === event.target)) { this.clearSelection(); } });
    listen("click", event => {
      const mouse = event as MouseEvent, row = this.rows().find(row => row.containerEl === mouse.target);
      if (!mouse.defaultPrevented && mouse.button === 0 && row) { this.handleItemSelection(mouse, row); }
    });
  }

  get selectedCount(): number { this.sync(); return this.selected.size; }
  whenIdle(): Promise<void> { return this.pending; }
  private rows(): PropertyClipboardRow[] {
    return this.disposed ? [] : this.options.rows().filter(row => !!row.entry.key && row.containerEl.isConnected && this.options.container.contains(row.containerEl));
  }
  private focused(): PropertyClipboardRow | undefined {
    const active = this.options.container.ownerDocument.activeElement;
    return this.rows().find(row => row.containerEl === active);
  }
  sync(): void {
    const rows = this.rows();
    for (const row of this.selected) { if (!rows.includes(row)) { row.containerEl.classList.remove("is-selected"); this.selected.delete(row); this.selectionEpoch++; } }
    if (this.nativeCurrent && !this.nativeCurrent()) { this.nativeRetire?.(); }
  }
  private setSelected(row: PropertyClipboardRow, selected: boolean): void {
    if (this.selected.has(row) !== selected) { this.selectionEpoch++; }
    if (selected) { this.selected.add(row); } else { this.selected.delete(row); }
    row.containerEl.classList.toggle("is-selected", selected);
  }
  clearSelection(): void { if (this.selected.size) { this.selectionEpoch++; } for (const row of this.selected) { row.containerEl.classList.remove("is-selected"); } this.selected.clear(); }
  clear(): void { this.generation++; this.nativeRetire?.(); for (const cancel of [...this.activities]) { cancel(); } this.clearSelection(); }
  dispose(): void { this.clear(); this.disposed = true; for (const remove of this.listeners.splice(0)) { remove(); } }

  handleItemSelection(event: Pick<MouseEvent, "altKey" | "shiftKey">, row: PropertyClipboardRow): boolean {
    const rows = this.rows(), previous = this.focused(); if (!rows.includes(row)) { return true; }
    row.containerEl.focus();
    if (event.altKey && !event.shiftKey) { this.setSelected(row, !this.selected.has(row)); return true; }
    if (event.shiftKey) {
      if (previous) {
        const from = rows.indexOf(previous), to = rows.indexOf(row), selected = this.selected.has(previous) && this.selected.has(row);
        for (let index = Math.min(from, to); index <= Math.max(from, to); index++) { this.setSelected(rows[index], !selected); }
      } else { this.setSelected(row, true); }
      return true;
    }
    this.clearSelection(); return false;
  }

  handleKeypress(event: KeyboardEvent): boolean {
    const focused = this.focused();
    if (!focused || event.target !== focused.containerEl || event.defaultPrevented || event.isComposing) { return false; }
    const rows = this.rows(), index = rows.indexOf(focused), mac = /Mac|iPhone|iPad/.test(this.options.container.ownerDocument.defaultView?.navigator.platform ?? "");
    const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
    const consume = (): true => { event.preventDefault(); event.stopPropagation(); return true; };
    if ((event.key === "ArrowUp" || event.key === "ArrowDown") && event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const next = rows[index + (event.key === "ArrowDown" ? 1 : -1)];
      if (next) {
        if (this.selected.has(focused) && this.selected.has(next)) { this.setSelected(focused, false); }
        else { this.setSelected(focused, true); this.setSelected(next, true); }
        next.containerEl.focus();
      }
      return consume();
    }
    if (event.key.toLowerCase() === "a" && mod && !event.altKey && !event.shiftKey) { for (const row of rows) { this.setSelected(row, true); } return consume(); }
    if (event.key === "Escape" && this.selected.size) { this.clearSelection(); return consume(); }
    if ((event.key === "Delete" && !event.ctrlKey && !event.metaKey && !event.altKey) || mac && event.key === "Backspace" && event.metaKey && !event.ctrlKey && !event.altKey) {
      consume(); this.removeSelected(); return true;
    }
    if (event.key.toLowerCase() === "z" && mod && !event.altKey) { (event.shiftKey ? this.options.redo : this.options.undo)?.(); return consume(); }
    if (event.ctrlKey || event.metaKey || event.shiftKey && event.key !== "Tab" || event.altKey && event.key !== "ArrowDown") { return false; }
    if (event.key === "Home" || event.key === "ArrowDown" && event.altKey) { this.options.focusAfter?.(); return consume(); }
    if (event.key === "o" && !event.altKey) { this.options.add?.(); return consume(); }
    if (event.key === "ArrowUp" || event.key === "k" || event.key === "Tab" && event.shiftKey) {
      this.clearSelection(); const previous = rows[index - 1]; previous ? previous.containerEl.focus() : this.options.focusBefore?.(); return consume();
    }
    if (event.key === "ArrowDown" || event.key === "j" || event.key === "Tab") {
      this.clearSelection(); const next = rows[index + 1]; next ? next.containerEl.focus() : this.options.focusEnd?.(); return consume();
    }
    return false;
  }

  private source(file: TFile): string | undefined { return this.options.app.workspace.sessions.get(file.path)?.text ?? this.options.app.metadataCache.getDocument(file.path)?.text; }
  private capture(): Capture {
    const { app, container } = this.options, focused = this.focused(), file = this.options.getFile();
    if (this.disposed || !container.isConnected || !container.checkVisibility() || !focused || !focused.containerEl.checkVisibility() || !file || !this.options.current(file) || app.changingVault || !app.core.isEnabled("properties")
      || app.vault.getFileByPath(file.path) !== file) { throw new Error("Focus a current Properties row before using its clipboard commands."); }
    const source = this.source(file); if (typeof source !== "string") { throw new Error("The current property source is not available yet."); }
    const parsed = parseMarkdown(source); if (parsed.errors.length) { throw new Error("Repair the note's YAML before using Properties clipboard commands."); }
    this.sync(); const rows = this.selected.size ? [...this.selected] : [focused], values = parsed.frontmatter ?? {};
    const entries = rows.map(row => {
      if (!own(values, row.entry.key) || !equal(snapshot(values[row.entry.key]), snapshot(row.entry.value))) { throw new Error("Properties changed. Review the current note before copying or moving rows."); }
      return { key: row.entry.key, value: snapshot(row.entry.value) };
    });
    validateSourceNumbers(source, entries.map(entry => entry.key));
    const order = this.options.order?.();
    return { root: app.vault.rootPath, file, path: file.path, source, session: app.workspace.sessions.get(file.path), document: container.ownerDocument,
      parent: container.parentElement, ownerCurrent: this.options.captureOwner?.() ?? (() => this.options.current(file)), selectionEpoch: this.selectionEpoch,
      focused, rows, rowOrder: this.rows(), entries, order: order ? [...order] : undefined };
  }
  private ownerCurrent(capture: Capture, source: string): boolean {
    const { app, container } = this.options;
    try { return !this.disposed && container.isConnected && container.parentElement === capture.parent && container.ownerDocument === capture.document && capture.ownerCurrent() && app.vault.rootPath === capture.root && !app.changingVault
      && app.core.isEnabled("properties") && capture.file.path === capture.path && this.options.getFile() === capture.file && this.options.current(capture.file)
      && app.vault.getFileByPath(capture.path) === capture.file && app.workspace.sessions.get(capture.path) === capture.session && this.source(capture.file) === source;
    } catch { return false; }
  }
  private current(capture: Capture, source = capture.source, focus = true): boolean {
    try { return this.selectionEpoch === capture.selectionEpoch && this.options.container.checkVisibility() && capture.focused.containerEl.checkVisibility() && this.ownerCurrent(capture, source)
      && (!focus || capture.document.activeElement === capture.focused.containerEl)
      && capture.rows.every((row, index) => this.rows().includes(row) && row.entry.key === capture.entries[index].key && equal(snapshot(row.entry.value), capture.entries[index].value));
    } catch { return false; }
  }
  private fail(error: unknown): void { this.options.error?.(error); }
  private enqueue(operation: () => Promise<void>): void {
    const result = this.pending.then(operation); this.pending = result.catch(error => { this.fail(error); });
  }
  private write(capture: Capture, change: (values: Record<string, unknown>) => void, candidates: readonly string[], removing = false): void {
    const generation = this.generation, { app } = this.options;
    const guard = (content: string): void => {
      if (generation !== this.generation || !this.current(capture) || content !== capture.source || app.vault.readOnly || app.workspace.isChangingFiles) { throw new Error("The note or selected Properties rows changed before the clipboard edit. Its current source was retained."); }
      app.vault.assertWritable("edit properties", capture.path);
    };
    const transform = (updated: string): string => Object.keys(parseMarkdown(updated).frontmatter ?? {}).length === 0 ? clearFrontmatterProperties(updated)
      : capture.order ? reorderFrontmatterProperties(updated, capture.order) : updated;
    guard(capture.source);
    const expected = transform(updateFrontmatter(capture.source, change));
    const before = parseMarkdown(capture.source).frontmatter ?? {}, after = parseMarkdown(expected).frontmatter ?? {};
    const committed = Object.freeze([...new Set(candidates)].filter(key => !own(before, key) || !own(after, key) || !equal(before[key], after[key])));
    let interacted = false;
    const events = ["pointerdown", "keydown"], document = capture.document;
    const activity = (): void => { interacted = true; };
    const retire = (): void => { for (const type of events) { document.removeEventListener(type, activity, true); } this.activities.delete(cancel); };
    const cancel = (): void => { interacted = true; retire(); };
    this.activities.add(cancel); for (const type of events) { document.addEventListener(type, activity, true); }
    this.enqueue(async () => {
      try {
        guard(capture.source);
        await app.fileManager.processFrontMatter(capture.file, values => { guard(capture.source); change(values); }, undefined, guard, transform);
        if (generation !== this.generation || !this.ownerCurrent(capture, expected)) { return; }
        const active = document.activeElement, focus = !interacted && (active === capture.focused.containerEl || !capture.focused.containerEl.isConnected && active === document.body);
        this.clearSelection(); this.options.refresh?.(committed);
        if (focus && generation === this.generation && this.ownerCurrent(capture, expected)) {
          const rows = this.rows();
          if (removing) {
            const index = capture.rowOrder.indexOf(capture.focused), before = capture.rows.filter(row => capture.rowOrder.indexOf(row) <= index).length;
            const next = rows[Math.max(0, Math.min(index - before, rows.length - 1))]; next ? next.containerEl.focus() : this.options.focusAfter?.();
          } else { rows.find(row => row.entry.key === capture.focused.entry.key)?.containerEl.focus(); }
        }
      } finally { retire(); }
    });
  }
  private cut(capture: Capture): void {
    this.write(capture, values => { for (const entry of capture.entries) { delete values[entry.key]; } }, capture.entries.map(entry => entry.key), true);
  }
  private removeSelected(): void {
    try { const capture = this.capture(); if (this.options.app.vault.readOnly) { throw new Error("This vault is read-only. Properties can be copied but not removed."); } this.cut(capture); }
    catch (error) { this.fail(error); }
  }
  private handleClipboard(event: ClipboardEvent, operation: PropertyClipboardOperation, captured?: Capture): boolean {
    if (event.defaultPrevented || !this.focused() || !event.clipboardData) { return false; }
    if (operation === "paste" && !event.clipboardData.getData(PROPERTY_CLIPBOARD_MIME)) { return false; }
    event.preventDefault();
    try {
      const capture = captured ?? this.capture();
      if (!this.current(capture)) { throw new Error("The selected Properties rows changed before the clipboard command."); }
      if (operation !== "copy" && this.options.app.vault.readOnly) { throw new Error("This vault is read-only. Properties can be copied but not cut or pasted."); }
      if (operation === "paste") {
        const incoming = decodePropertyClipboard(event.clipboardData.getData(PROPERTY_CLIPBOARD_MIME));
        this.write(capture, values => {
          const changed = Object.create(null) as Record<string, unknown>;
          for (const key of Object.keys(incoming)) { if (own(values, key)) { define(changed, key, snapshot(values[key])); } }
          mergePropertyClipboard(changed, incoming);
          const safe = mapping(changed); for (const key of Object.keys(safe)) { define(values, key, safe[key]); }
        }, Object.keys(incoming));
      } else {
        const encoded = encodePropertyClipboard(capture.entries.map(entry => ({ entry })));
        event.clipboardData.setData("Text", encoded.text); event.clipboardData.setData(PROPERTY_CLIPBOARD_MIME, encoded.custom);
        if (operation === "cut") { this.cut(capture); }
      }
    } catch (error) { this.fail(error); }
    return true;
  }

  private native(): PropertyRowClipboardOptions["native"] {
    if (this.options.native !== undefined) { return this.options.native; }
    if (getBrowserHost()) { return null; }
    try {
      const win = this.options.container.ownerDocument.defaultView as (Window & { require?: NodeRequire }) | null;
      return (win?.require ?? (typeof require === "function" ? require : null))?.("electron").ipcRenderer ?? null;
    } catch { return null; }
  }
  nativeAvailable(): boolean { return !!this.native(); }
  async nativeAction(operation: PropertyClipboardOperation): Promise<boolean> {
    let capture: Capture;
    try {
      capture = this.capture(); if (operation !== "copy" && this.options.app.vault.readOnly) { throw new Error("This vault is read-only. Properties can only be copied."); }
      const native = this.native(); if (!native) { return false; }
      this.nativeRetire?.(); const generation = this.generation, document = capture.document;
      let timer: ReturnType<typeof setTimeout> | null = null, active = true, delivered = false;
      const retire = (): void => { if (!active) { return; } active = false; document.removeEventListener(operation, receive, true); document.removeEventListener("focusin", focus, true); if (timer !== null) { clearTimeout(timer); } if (this.nativeRetire === retire) { this.nativeRetire = null; this.nativeCurrent = null; } };
      const focus = (): void => { if (!this.current(capture)) { retire(); } };
      const receive = (event: Event): void => {
        retire(); const clipboard = event as ClipboardEvent;
        if (generation !== this.generation || !this.current(capture)) { clipboard.preventDefault(); this.fail(new Error("The Properties clipboard command belongs to a retired row or note.")); return; }
        delivered = this.handleClipboard(clipboard, operation, capture);
      };
      this.nativeRetire = retire; this.nativeCurrent = () => this.current(capture);
      document.addEventListener(operation, receive, true); document.addEventListener("focusin", focus, true);
      try {
        await native.invoke(PROPERTY_CLIPBOARD_CHANNEL, operation);
        if (active) { timer = setTimeout(retire, 1500); (timer as ReturnType<typeof setTimeout> & { unref?: () => void }).unref?.(); }
        return delivered || generation === this.generation && this.current(capture);
      } catch (error) { retire(); throw error; }
    } catch (error) { this.fail(error); return false; }
  }
}
