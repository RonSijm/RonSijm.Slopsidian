import { EditorSelection, EditorState, Prec, StateEffect, StateField, Text, Transaction, type Extension } from "@codemirror/state";
import { defaultKeymap, historyKeymap, invertedEffects, isolateHistory, redo, undo } from "@codemirror/commands";
import { EditorView, keymap } from "@codemirror/view";
import { markdownSupport } from "./editor-language";
import { Menu } from "./menu";
import { icon } from "./icons";
import { planTableAction, tableCellSource, tableCellText, tableSources, type TableAction, type TablePlan, type TableSource } from "./table-source";
import type { WorkspaceLeaf, MarkdownView } from "./workspace";
import { prepareMarkdownFormat, markdownFormatChecked, type MarkdownFormat } from "./editor-formatting";
import { MARKDOWN_FORMAT_ACTIONS } from "./editor-formatting-menu";
import { registerMarkdownCellFormatting, type MarkdownCellFormatting, type MarkdownCellRegistration } from "./editor-formatting-cell";

const cellFormats = new Set<MarkdownFormat>(["bold", "italic", "strikethrough", "highlight", "code", "math", "comment", "clear-formatting", "internal-link", "external-link"]);

export interface TableCellSelection { readonly anchor: number; readonly head: number }
export interface TableFocus extends TableCellSelection {
  readonly source: string; readonly from: number; readonly to: number; readonly line: number; readonly row: number; readonly col: number;
  readonly editing?: boolean;
}
export const tableFocusEffect = StateEffect.define<TableFocus | null>();
export const tableFocusState = StateField.define<TableFocus | null>({
  create: () => null,
  update(value, transaction) {
    let explicit = false;
    for (const effect of transaction.effects) { if (effect.is(tableFocusEffect)) { value = effect.value; explicit = true; } }
    if (value && value.source !== transaction.newDoc.toString()) { return null; }
    if (!explicit && (transaction.docChanged || transaction.selection && value
      && !transaction.newSelection.ranges.every(range => range.from >= value!.from && range.to <= value!.to))) { return null; }
    return value;
  },
});
export const tableAuthoringExtension: Extension = [tableFocusState, invertedEffects.of(transaction =>
  transaction.effects.some(effect => effect.is(tableFocusEffect)) && transaction.docChanged ? [tableFocusEffect.of(transaction.startState.field(tableFocusState, false) ?? null)] : [])];

export function rawTableOffset(source: string, offset: number): number { return source.slice(0, offset).replace(/\r\n/g, "\n").length; }
function cellFocus(table: TableSource, row: number, col: number, selection: TableCellSelection): TableFocus {
  return { source: table.source.replace(/\r\n/g, "\n"), from: rawTableOffset(table.source, table.from), to: rawTableOffset(table.source, table.to),
    line: table.line, row, col, ...selection };
}
function cellPosition(table: TableSource, row: number, col: number, offset: number): number {
  const cell = table.rows[row]?.cells[col];
  if (!cell) { return rawTableOffset(table.source, table.rows[row].to); }
  const leading = /^\s*/.exec(cell.raw)![0].length, projected = tableCellText(cell.text);
  return rawTableOffset(table.source, Math.min(cell.to, cell.from + leading + tableCellSource(projected.slice(0, offset)).length));
}

/** A fully checked transaction is built before dispatch; filters cannot silently drop part of a source plan. */
export function tableTransaction(view: Pick<EditorView, "state">, plan: TablePlan, selection: TableCellSelection): Transaction | null {
  const state = view.state;
  if (state.readOnly || !state.facet(EditorView.editable) || state.sliceDoc() !== plan.expected) { return null; }
  const next = plan.deleted ? null : tableSources(plan.result).find(table => table.from === plan.from);
  if (!plan.deleted && (!next || !next.rows[plan.row] || plan.col < 0 || plan.col >= next.columns)) { return null; }
  const focus = next ? cellFocus(next, plan.row, plan.col, selection) : null;
  const anchor = next ? cellPosition(next, plan.row, plan.col, selection.anchor) : rawTableOffset(plan.expected, plan.from);
  const head = next ? cellPosition(next, plan.row, plan.col, selection.head) : anchor;
  const transaction = state.update({
    changes: { from: rawTableOffset(plan.expected, plan.from), to: rawTableOffset(plan.expected, plan.to), insert: Text.of(plan.insert.split(state.lineBreak)) },
    selection: EditorSelection.single(anchor, head), effects: tableFocusEffect.of(focus), annotations: isolateHistory.of("full"), userEvent: "input.table",
  });
  return transaction.startState === state && transaction.state.sliceDoc() === plan.result && transaction.annotation(Transaction.addToHistory) !== false
    && transaction.newSelection.eq(EditorSelection.single(anchor, head))
    && transaction.annotation(isolateHistory) === "full" && transaction.state.field(tableFocusState, false) === focus ? transaction : null;
}

/** Stable pane/vault/session capability; source/doc snapshots are supplied by the exact accepted widget transition. */
export function captureTableOwner(view: EditorView, leaf: WorkspaceLeaf, expected: () => { doc: Text; source: string }): () => boolean {
  const app = leaf.app, workspace = leaf.workspace, vault = app.vault, root = vault.rootPath, adapter = vault.adapter;
  const owner = leaf.view as MarkdownView, file = owner?.file, session = owner?.session, parent = leaf.parent, tree = leaf.getRoot();
  const sourceEl = owner?.sourceEl, container = owner?.containerEl, document = view.dom.ownerDocument;
  const adapterOwner = vault.getAdapterOwner?.(), configDir = vault.configDir, configuration = app.configuration, configurationOwner = configuration?.getOwner?.();
  return () => {
    try {
      const snapshot = expected();
      return Boolean(root && file && session && app.vault === vault && app.workspace === workspace && vault.rootPath === root && vault.adapter === adapter
        && vault.getAdapterOwner?.() === adapterOwner && vault.configDir === configDir && app.configuration === configuration && configuration?.getOwner?.() === configurationOwner
        && !app.changingVault && !app.core.busy && !workspace.isChangingFiles && !workspace.isChangingLayout && owner.isLoaded
        && workspace.getLeafById(leaf.id) === leaf && leaf.parent === parent && leaf.getRoot() === tree && leaf.view === owner
        && owner.file === file && vault.getFileByPath(file.path) === file && owner.session === session && session.originRoot === root
        && workspace.sessions.get(file.path) === session && !session.isReloading && owner.editor?.cm === view && owner.getMode() === "source" && owner.getEditingMode() === "live-preview"
        && owner.sourceEl === sourceEl && owner.containerEl === container && sourceEl && container?.contains(sourceEl)
        && sourceEl.ownerDocument === document && view.dom.ownerDocument === document && view.dom.isConnected && sourceEl.contains(view.dom)
        && (sourceEl.checkVisibility?.() ?? true) && !view.dom.closest("[inert]") && view.state.doc === snapshot.doc
        && owner.editor.getValue() === snapshot.source && session.text === snapshot.source);
    } catch { return false; }
  };
}

export interface RenderedTableOptions {
  readonly view: EditorView;
  readonly current: () => boolean;
  readonly writable: () => boolean;
  /** Presentation permission only; every action still requires current and writable. */
  readonly readOnly?: () => boolean;
  readonly commit: (plan: TablePlan, selection: TableCellSelection, cellOnly: boolean) => boolean;
  readonly renderCell: (host: HTMLElement, source: string) => () => void;
  readonly onError: (error: unknown) => void;
  readonly onEditingEnd?: () => void;
}
interface Cell {
  readonly node: HTMLTableCellElement; readonly parent: HTMLTableRowElement; readonly wrapper: HTMLElement;
  readonly row: number; readonly col: number; readonly tabindex: string | null;
  release?: () => void; changed: boolean;
}

/** Original renderer nodes only. A source edit may update this inventory solely through the widget's staged exact cell transition. */
export class RenderedTableAuthoring {
  private readonly cells: Cell[][] = [];
  private readonly events = new AbortController();
  private readonly document: Document;
  private readonly window: Window;
  private readonly wrapper: HTMLElement;
  private readonly shell: HTMLElement;
  private readonly originalParent: HTMLElement;
  private readonly rowButton: HTMLElement;
  private readonly columnButton: HTMLElement;
  private readonly handles: HTMLElement[] = [];
  private readonly observer: MutationObserver;
  private active: { cell: Cell; editor: EditorView; events: AbortController; formatting?: MarkdownCellRegistration } | null = null;
  private menu: Menu | null = null;
  private stopped = false;
  private trusted: Event | null = null;
  private trustedTimer: number | undefined;
  private pendingClick: Cell | null = null;
  private pointerHold: { cell: Cell; editor: EditorView; host: HTMLElement; id: number } | null = null;
  private pendingBlur: { editor: EditorView; host: HTMLElement } | null = null;
  private pointerRelease: number | undefined;
  private readonly previousTabindex: string | null;
  private readonly hadClass: boolean;
  private readonly sourceLine: string | undefined;
  private readonly formattingRetirements = new Map<number, MarkdownCellFormatting>();
  private readonly formattingMenuHolds = new Set<{ editor: EditorView; host: HTMLElement; current(): boolean; release(): void }>();
  private readonly formattingMenuTimers = new Map<number, () => void>();

  static capture(table: HTMLTableElement, source: TableSource, options: RenderedTableOptions): RenderedTableAuthoring | null {
    if (table.tagName !== "TABLE" || !table.parentElement || table.rows.length !== source.rows.length
      || Array.from(table.rows).some(row => row.cells.length !== source.columns)) { return null; }
    return new RenderedTableAuthoring(table, source, options);
  }
  private constructor(readonly table: HTMLTableElement, private source: TableSource, private readonly options: RenderedTableOptions) {
    this.document = table.ownerDocument; this.window = this.document.defaultView!; this.originalParent = table.parentElement!;
    this.sourceLine = table.dataset.sourceLine;
    this.hadClass = table.classList.contains("table-editor"); table.classList.add("table-editor");
    this.previousTabindex = table.getAttribute("tabindex"); table.tabIndex = -1;
    const shell = this.shell = this.document.createElement("div"); shell.className = "cm-embed-block cm-table-widget markdown-rendered"; shell.dataset.tableContainer = "";
    const wrapper = this.wrapper = this.document.createElement("div"); wrapper.className = "table-wrapper"; wrapper.dataset.tableAuthoring = "";
    table.before(shell); shell.append(wrapper); wrapper.append(table);
    for (const [row, tr] of Array.from(table.rows).entries()) {
      this.cells.push(Array.from(tr.cells).map((node, col) => {
        const body = this.document.createElement("div"); body.className = "table-cell-wrapper"; body.append(...Array.from(node.childNodes));
        if (!body.childNodes.length) { body.append(this.document.createElement("br")); }
        const cell: Cell = { node, parent: tr, wrapper: body, row, col, tabindex: node.getAttribute("tabindex"), changed: false };
        node.append(body); node.dataset.tableCell = row + ":" + col; node.tabIndex = 0;
        node.addEventListener("pointerdown", event => {
          const active = this.active, host = active?.editor.dom.parentElement;
          if (event.isTrusted && !event.defaultPrevented && event.isPrimary && event.button === 2 && active && host?.parentElement === active.cell.node && this.available()) {
            this.clearPointerHold(); this.pointerHold = { cell, editor: active.editor, host, id: event.pointerId };
          }
          if (!event.isTrusted || event.defaultPrevented || !event.isPrimary || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || this.active?.cell === cell) { return; }
          if (!this.available()) { return; }
          event.preventDefault(); event.stopPropagation(); this.pendingClick = cell;
        }, { signal: this.events.signal });
        node.addEventListener("click", event => {
          const pending = this.pendingClick; this.pendingClick = null;
          if (pending !== cell || !event.isTrusted || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || !this.available()) { return; }
          event.preventDefault(); event.stopPropagation(); this.edit(cell, false, { x: event.clientX, y: event.clientY });
        }, { capture: true, signal: this.events.signal });
        node.addEventListener("keydown", event => {
          if (this.active || event.target !== node || !this.key(event) || event.key !== "Enter" || !this.available()) { return; }
          event.preventDefault(); event.stopPropagation(); this.edit(cell, true);
        }, { signal: this.events.signal });
        node.addEventListener("contextmenu", event => {
          if (!event.isTrusted || event.defaultPrevented || !this.available()) { return; }
          event.preventDefault(); event.stopPropagation(); this.showMenu(cell, event);
        }, { signal: this.events.signal });
        if (row === 0) { this.handle(cell, "col"); } if (col === 0) { this.handle(cell, "row"); }
        return cell;
      }));
    }
    this.rowButton = this.button("row", "Add row below", () => this.apply({ kind: "insert-row", index: this.source.rows.length, col: 0 }));
    this.columnButton = this.button("col", "Add column to the right", () => this.apply({ kind: "insert-column", index: this.source.columns, row: 0, alignment: null }));
    this.observer = new MutationObserver(() => { if (!this.topology()) { this.dispose(); } });
    this.observer.observe(wrapper, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-source-line", "data-table-cell", "class"] });
    this.document.addEventListener("pointerup", event => {
      const hold = this.pointerHold;
      if (!hold || !event.isTrusted || event.pointerId !== hold.id) { return; }
      if (!this.available() || !event.target || !("nodeType" in event.target) || !hold.cell.node.contains(event.target as Node)) { this.releasePointerHold(); return; }
      // Mouse release can precede contextmenu in a separate task. A missing
      // completion must still retire a blurred editor; never expire while held.
      if (this.pointerRelease !== undefined) { this.window.clearTimeout(this.pointerRelease); }
      this.pointerRelease = this.window.setTimeout(() => { if (this.pointerHold === hold) { this.releasePointerHold(); } }, 250);
    }, { capture: true, signal: this.events.signal });
    for (const type of ["click", "auxclick", "contextmenu", "pointercancel", "dragend"]) {
      this.document.addEventListener(type, event => {
        const hold = this.pointerHold;
        if (!hold || !event.isTrusted) { return; }
        // Chromium delivers the right auxiliary click before contextmenu.
        if (type === "auxclick" && (event as MouseEvent).button === 2) { return; }
        // Native listener callbacks can have intervening microtask checkpoints.
        // Retire only after the original target and its menu handler ran.
        if (this.pointerRelease !== undefined) { this.window.clearTimeout(this.pointerRelease); }
        this.pointerRelease = this.window.setTimeout(() => { if (this.pointerHold === hold) { this.releasePointerHold(); } }, 0);
      }, { capture: true, signal: this.events.signal });
    }
    this.document.addEventListener("focusin", event => {
      if (this.pointerHold && event.target && "nodeType" in event.target && !this.table.contains(event.target as Node)
        && event.target !== this.document.body && event.target !== options.view.contentDOM) { this.releasePointerHold(); }
    }, { signal: this.events.signal });
    this.window.addEventListener("blur", () => this.releasePointerHold(), { signal: this.events.signal });
    queueMicrotask(() => {
      this.refresh();
      if (!this.available()) { return; }
      const active = this.document.activeElement;
      if (active && active !== this.document.body && active !== options.view.contentDOM) { return; }
      const focus = options.view.state.field(tableFocusState, false);
      if (focus && focus.editing !== false && focus.source === options.view.state.doc.toString() && focus.line === source.line) {
        const cell = this.cells[focus.row]?.[focus.col]; if (cell) { this.edit(cell, false, undefined, focus); }
      }
    });
  }
  get isDisposed(): boolean { return this.stopped; }
  get isEditing(): boolean { return Boolean(this.active && this.active.editor.dom.isConnected && this.active.editor.dom.ownerDocument === this.document && this.available()); }
  get hasActiveInteraction(): boolean { return this.isEditing || Boolean(this.menu && this.available()); }
  ownsEditingFocus(focus: TableFocus): boolean {
    const cell = this.active?.cell;
    return Boolean(this.isEditing && cell && focus.editing !== false && focus.source === this.source.source.replace(/\r\n/g, "\n")
      && focus.from === rawTableOffset(this.source.source, this.source.from) && focus.to === rawTableOffset(this.source.source, this.source.to)
      && focus.line === this.source.line && focus.row === cell.row && focus.col === cell.col);
  }
  refresh(): void {
    if (!this.topology()) { this.dispose(); return; }
    if (this.pointerHold && !this.available()) { this.releasePointerHold(); }
    const disabled = this.options.readOnly?.() ?? !this.options.writable();
    this.rowButton.setAttribute("aria-disabled", String(disabled)); this.columnButton.setAttribute("aria-disabled", String(disabled));
    this.shell.classList.toggle("is-readonly", disabled);
  }
  private topology(): boolean {
    return !this.stopped && this.table.ownerDocument === this.document && this.table.dataset.sourceLine === this.sourceLine && this.shell.parentElement === this.originalParent && this.wrapper.parentElement === this.shell && this.table.parentElement === this.wrapper
      && this.table.rows.length === this.cells.length && this.cells.every((row, index) => this.table.rows[index] === row[0]?.parent
        && row[0].parent.cells.length === row.length && row.every(cell => cell.node.parentElement === cell.parent && cell.parent.cells[cell.col] === cell.node
          && cell.wrapper.parentElement === cell.node && cell.node.dataset.tableCell === cell.row + ":" + cell.col));
  }
  private available(): boolean {
    return this.topology() && this.options.current() && this.options.writable() && this.table.isConnected
      && !this.table.closest("[inert],.callout.is-collapsed") && (this.table.checkVisibility?.() ?? true);
  }
  private key(event: KeyboardEvent): boolean { return event.isTrusted && !event.defaultPrevented && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey; }
  /** Only called by the owning LP widget after exact before→after transaction acceptance. */
  canAccept(source: TableSource): boolean {
    return this.topology() && source.line === this.source.line && source.rows.length === this.source.rows.length && source.columns === this.source.columns;
  }
  accept(source: TableSource): boolean {
    if (!this.canAccept(source)) { return false; }
    this.source = source; return true;
  }
  private remember(event: Event): void {
    if (!this.available() || !event.isTrusted && !(event.type === "paste" && (event as ClipboardEvent).clipboardData && this.active?.editor.contentDOM === this.document.activeElement)) { return; }
    this.trusted = event;
    if (this.trustedTimer !== undefined) { this.window.clearTimeout(this.trustedTimer); }
    this.trustedTimer = this.window.setTimeout(() => { this.trustedTimer = undefined; this.trusted = null; }, 0);
  }
  private text(cell: Cell): string { return tableCellText(this.source.rows[cell.row]?.cells[cell.col]?.text ?? ""); }
  private inputAllowed(): boolean { return Boolean(this.trusted?.isTrusted || this.trusted?.type === "paste" && this.active?.editor.contentDOM === this.document.activeElement); }
  private keyAllowed(): boolean { return Boolean(this.trusted?.isTrusted && this.trusted.type === "keydown" && !(this.trusted as KeyboardEvent).isComposing); }
  private edit(cell: Cell, all: boolean, point?: { x: number; y: number }, saved?: TableCellSelection): void {
    if (!this.available()) { return; }
    if (this.active?.cell === cell) { this.active.editor.focus(); return; }
    this.finish();
    const text = this.text(cell), selection = saved ?? { anchor: all ? 0 : text.length, head: text.length };
    this.options.view.dispatch({ effects: tableFocusEffect.of(cellFocus(this.source, cell.row, cell.col, selection)),
      selection: EditorSelection.single(cellPosition(this.source, cell.row, cell.col, selection.anchor), cellPosition(this.source, cell.row, cell.col, selection.head)) });
    if (!this.available()) { return; }
    cell.wrapper.hidden = true;
    const host = this.document.createElement("div"); host.className = "table-cell-wrapper table-cell-editor"; host.dataset.tableCellEditor = ""; host.contentEditable = "false"; cell.node.append(host);
    let editor: EditorView;
    const moveTo = (row: number, col: number): boolean => {
      if (!this.keyAllowed() || !this.available()) { return false; }
      const target = this.cells[row]?.[col]; if (target) { this.edit(target, true); return true; } return false;
    };
    const history = (back: boolean): boolean => {
      if (!this.keyAllowed() || !this.available()) { return false; }
      return (back ? undo : redo)(this.options.view);
    };
    const command = (action: TableAction): boolean => Boolean(this.keyAllowed() && this.apply(action));
    const arrows = (direction: "left" | "right" | "up" | "down"): boolean => {
      const range = editor.state.selection.main; if (!range.empty || !this.keyAllowed() || !this.available()) { return false; }
      if (direction === "left" && range.head === 0) { return cell.col ? moveTo(cell.row, cell.col - 1) : cell.row ? moveTo(cell.row - 1, this.source.columns - 1) : this.leave("before"); }
      if (direction === "right" && range.head === editor.state.doc.length) { return cell.col < this.source.columns - 1 ? moveTo(cell.row, cell.col + 1) : cell.row < this.cells.length - 1 ? moveTo(cell.row + 1, 0) : this.leave("after"); }
      if (direction === "up" || direction === "down") {
        const moved = editor.moveVertically(range, direction === "down");
        if (editor.coordsAtPos(range.head)?.top !== editor.coordsAtPos(moved.head)?.top) { return false; }
        return direction === "up" ? cell.row ? moveTo(cell.row - 1, cell.col) : this.leave("before") : cell.row < this.cells.length - 1 ? moveTo(cell.row + 1, cell.col) : this.leave("after");
      }
      return false;
    };
    const keys = [
      { key: "Tab", run: () => cell.col + 1 < this.source.columns ? moveTo(cell.row, cell.col + 1) : cell.row + 1 < this.cells.length ? moveTo(cell.row + 1, 0) : command({ kind: "insert-row", index: this.cells.length, col: 0 }),
        shift: () => cell.col ? moveTo(cell.row, cell.col - 1) : cell.row ? moveTo(cell.row - 1, this.source.columns - 1) : command({ kind: "insert-row", index: 0, col: this.source.columns - 1 }) },
      { key: "Enter", run: () => cell.row + 1 < this.cells.length ? moveTo(cell.row + 1, cell.col) : command({ kind: "insert-row", index: this.cells.length, col: cell.col }) },
      { key: "Escape", run: () => { if (!this.keyAllowed() || !this.available()) { return false; } this.finish(); cell.node.focus(); return true; } },
      { key: "Mod-z", run: () => history(true) }, { key: "Mod-y", run: () => history(false) }, { key: "Mod-Shift-z", run: () => history(false) },
      ...(["left", "right", "up", "down"] as const).map(direction => ({ key: "Arrow" + direction[0].toUpperCase() + direction.slice(1), run: () => arrows(direction) })),
    ];
    editor = new EditorView({ parent: host, root: this.document,
      state: EditorState.create({ doc: text, selection: EditorSelection.single(Math.min(selection.anchor, text.length), Math.min(selection.head, text.length)),
        extensions: [markdownSupport, EditorView.lineWrapping, Prec.high(keymap.of(keys)), keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.contentAttributes.of({ "aria-label": `Table row ${cell.row + 1}, column ${cell.col + 1}`, "data-table-input": "" }),
          EditorState.transactionFilter.of(transaction => transaction.docChanged && (!this.inputAllowed() || !this.available()) ? [] : transaction)] }),
      dispatchTransactions: (transactions, cellView) => {
        cellView.update(transactions);
        const range = cellView.state.selection.main, value = cellView.state.doc.toString();
        if (!this.available()) { return; }
        if (!transactions.some(transaction => transaction.docChanged)) {
          if (transactions.some(transaction => transaction.selection)) {
            this.options.view.dispatch({ effects: tableFocusEffect.of(cellFocus(this.source, cell.row, cell.col, { anchor: range.anchor, head: range.head })),
              selection: EditorSelection.single(cellPosition(this.source, cell.row, cell.col, range.anchor), cellPosition(this.source, cell.row, cell.col, range.head)) });
          }
          return;
        }
        if (!this.apply({ kind: "cell", row: cell.row, col: cell.col, text: value }, { anchor: range.anchor, head: range.head })) {
          if (value !== this.text(cell)) { this.options.onError(new Error("The table changed. No cell text was written.")); this.finish(); }
        }
      },
    });
    const cellEvents = new AbortController();
    this.active = { cell, editor, events: cellEvents };
    const formatting = this.active.formatting = registerMarkdownCellFormatting(this.options.view, field => this.captureCellFormatting(field));
    cellEvents.signal.addEventListener("abort", () => formatting.dispose(), { once: true });
    for (const type of ["keydown", "beforeinput", "input", "paste", "compositionstart", "compositionupdate", "compositionend"]) {
      host.addEventListener(type, event => this.remember(event), { capture: true, signal: cellEvents.signal });
    }
    host.addEventListener("focusout", () => queueMicrotask(() => {
      if (this.active?.editor === editor && !host.contains(this.document.activeElement) && !this.menu) {
        this.pendingBlur = { editor, host }; this.finishBlurredEditor();
      }
    }), { signal: cellEvents.signal });
    editor.focus();
    if (point) { const position = editor.posAtCoords(point); if (position !== null) { editor.dispatch({ selection: { anchor: position } }); } }
  }
  private clearPointerHold(): void {
    this.pointerHold = null;
    if (this.pointerRelease !== undefined) { this.window.clearTimeout(this.pointerRelease); this.pointerRelease = undefined; }
  }
  private releasePointerHold(): void { this.clearPointerHold(); this.finishBlurredEditor(); }
  private finishBlurredEditor(): void {
    const pending = this.pendingBlur, active = this.active;
    if (!pending) { return; }
    if (!active || active.editor !== pending.editor || pending.host !== active.editor.dom.parentElement || pending.host.contains(this.document.activeElement)) { this.pendingBlur = null; return; }
    const hold = this.pointerHold;
    if (hold && hold.editor === active.editor && hold.host === pending.host && this.available()) { return; }
    for (const offer of this.formattingMenuHolds) { if (offer.editor === active.editor && offer.host === pending.host && offer.current()) { return; } }
    // A stale offer can retire recursively and its destroy callback can install
    // another editor. Only finish the same pending blur inspected above.
    if (this.active !== active || this.pendingBlur !== pending) { return; }
    this.finish();
  }
  private finish(): void {
    this.clearPointerHold(); this.pendingBlur = null;
    const active = this.active; if (!active) { return; }
    this.active = null; const host = active.editor.dom.parentElement;
    for (const offer of [...this.formattingMenuHolds]) { if (offer.editor === active.editor) { offer.release(); } }
    active.events.abort(); this.trusted = null;
    if (this.trustedTimer !== undefined) { this.window.clearTimeout(this.trustedTimer); this.trustedTimer = undefined; }
    active.editor.destroy(); host?.remove(); active.cell.wrapper.hidden = false;
    if (active.cell.changed && this.topology() && this.options.current()) {
      active.cell.release?.(); active.cell.wrapper.replaceChildren();
      active.cell.release = this.options.renderCell(active.cell.wrapper, this.source.rows[active.cell.row].cells[active.cell.col]?.text ?? ""); active.cell.changed = false;
    }
    this.options.onEditingEnd?.();
  }
  private apply(action: TableAction, selection: TableCellSelection = { anchor: 0, head: 0 }): boolean {
    if (!this.available()) { return false; }
    const plan = planTableAction(this.source, action); if (!plan) { return action.kind === "cell" && action.text === this.text(this.cells[action.row][action.col]); }
    try {
      const changed = this.options.commit(plan, selection, action.kind === "cell");
      if (changed && action.kind === "cell" && this.active) { this.active.cell.changed = true; }
      return changed;
    } catch (error) { this.options.onError(error); return false; }
  }
  /** One offered field/selection, never a later activeElement or replacement cell. */
  private captureCellFormatting(field?: HTMLElement): MarkdownCellFormatting | null {
    const active = this.active; if (!active || field && field !== active.editor.contentDOM || !this.available()) { return null; }
    const editor = active.editor, state = editor.state, source = this.source, parent = this.options.view;
    const document = editor.dom.ownerDocument, content = editor.contentDOM, host = editor.dom.parentElement;
    const parentDocument = parent.state.doc, parentSelection = parent.state.selection;
    let used = false, retired = false, releaseMenu: (() => void) | undefined;
    const owned = (): boolean => Boolean(this.active === active && active.formatting?.current() && active.editor === editor && editor.state === state
      && editor.state.doc === state.doc && editor.state.selection === state.selection && !editor.composing && !editor.compositionStarted
      && editor.dom.isConnected && editor.dom.ownerDocument === document && content === editor.contentDOM && content.ownerDocument === document
      && host && editor.dom.parentElement === host && host.parentElement === active.cell.node && active.cell.node.ownerDocument === document
      && parent.dom.ownerDocument === document && parent.dom.contains(content) && this.source === source && parent.state.doc === parentDocument && parent.state.selection === parentSelection
      && state.doc.toString() === this.text(active.cell) && this.available() && this.options.writable() && !(this.options.readOnly?.() ?? false));
    if (!owned()) { return null; }
    const retire = (): void => { retired = true; const release = releaseMenu; releaseMenu = undefined; release?.(); };
    const current = (): boolean => { if (used || retired) { return false; } if (!owned()) { retire(); return false; } return true; };
    return { state, field: content, current, retire, retainMenu: menu => {
      if (!current() || releaseMenu || !host) { throw new Error("This table field or menu offer changed. Open its menu again."); }
      let closing = false, released = false; const timers = new Set<number>();
      const release = (): void => {
        if (released) { return; } released = true; retired = true;
        this.formattingMenuHolds.delete(offer);
        for (const timer of timers) { this.window.clearTimeout(timer); this.formattingMenuTimers.delete(timer); } timers.clear();
        // An old menu/timer must never finish a later editor, even in this cell.
        if (this.active === active && this.pendingBlur?.editor === editor && this.pendingBlur.host === host) { this.finishBlurredEditor(); }
      };
      const schedule = (callback: () => void): void => {
        const timer = this.window.setTimeout(() => { timers.delete(timer); this.formattingMenuTimers.delete(timer); callback(); }, 0);
        timers.add(timer); this.formattingMenuTimers.set(timer, release);
      };
      const offer = { editor, host, release, current: (): boolean => !released && current()
        && (closing || menu.dom.isConnected && menu.dom.ownerDocument === document) };
      releaseMenu = release; this.formattingMenuHolds.add(offer);
      menu.onHide(() => { if (!released) { closing = true; schedule(retire); } });
      // Composition alone is not a lasting hold. Normal Menu.forEvent presents
      // in its microtask; a menu which never opens releases on the next task.
      schedule(() => { if (!menu.dom.isConnected || menu.dom.ownerDocument !== document || !current()) { retire(); } });
    }, format: action => {
      if (!current() || !cellFormats.has(action)) { throw new Error("This table field, selection or source changed. Open its menu again."); }
      used = true;
      // Planning alone bypasses the cell's trusted-input filter. It does not
      // dispatch through that second writer: the parent checked plan commits
      // first, then the same still-owned inner view accepts the prepared state.
      const transaction = prepareMarkdownFormat(state, action, { filter: false });
      if (!transaction?.docChanged) { return false; }
      if (!owned()) { throw new Error("This table field changed while formatting was prepared."); }
      const range = transaction.newSelection.main, selection = { anchor: range.anchor, head: range.head };
      const plan = planTableAction(source, { kind: "cell", row: active.cell.row, col: active.cell.col, text: transaction.newDoc.toString() });
      if (!plan) { return false; }
      const accepted = this.options.commit(plan, selection, true);
      if (!accepted) { return false; }
      // A synchronous consumer can retire the widget after acknowledging the
      // source edit. Keep that receipt; never update a replacement or roll back.
      if (this.active === active && editor.state === state && editor.dom.isConnected && editor.dom.ownerDocument === document
        && editor.dom.parentElement === host && host?.parentElement === active.cell.node && this.available()) {
        active.cell.changed = true;
        editor.update([transaction]);
      }
      return true;
    } };
  }
  private leave(side: "before" | "after"): boolean {
    if (!this.available()) { return false; }
    const view = this.options.view, position = rawTableOffset(this.source.source, side === "before" ? this.source.from : this.source.to);
    const line = view.state.doc.lineAt(position).number + (side === "before" ? -1 : 1);
    if (line < 1 || line > view.state.doc.lines) { return false; }
    const target = view.state.doc.line(line), anchor = side === "before" ? target.to : target.from;
    this.finish(); view.dispatch({ effects: tableFocusEffect.of(null), selection: { anchor }, scrollIntoView: true }); view.focus(); return true;
  }
  private button(kind: "row" | "col", title: string, action: () => void): HTMLElement {
    const button = this.document.createElement("div"); button.className = `table-${kind}-btn`; button.dataset.tableAdd = kind; button.tabIndex = 0; button.setAttribute("role", "button"); button.setAttribute("aria-label", title); button.append(icon("lucide-plus"));
    button.addEventListener("mousedown", event => { if (event.isTrusted && event.button === 0) { event.preventDefault(); } }, { signal: this.events.signal });
    button.addEventListener("click", event => { if (event.isTrusted && !event.defaultPrevented && event.button === 0 && this.available()) { event.preventDefault(); event.stopPropagation(); action(); } }, { signal: this.events.signal });
    button.addEventListener("keydown", event => { if (this.key(event) && event.key === "Enter" && this.available()) { event.preventDefault(); event.stopPropagation(); action(); } }, { signal: this.events.signal });
    this.wrapper.append(button); return button;
  }
  private handle(cell: Cell, kind: "row" | "col"): void {
    const handle = this.document.createElement("div"); handle.className = `table-${kind}-drag-handle`; handle.dataset.tableHandle = kind; handle.setAttribute("aria-label", kind === "row" ? "Row" : "Column"); handle.append(icon(kind === "row" ? "lucide-grip-vertical" : "lucide-grip-horizontal"));
    handle.addEventListener("pointerdown", event => { if (event.isTrusted && event.button === 0 && this.available()) { event.preventDefault(); event.stopPropagation(); } }, { signal: this.events.signal });
    handle.addEventListener("click", event => { if (!event.isTrusted || event.defaultPrevented || event.button !== 0 || !this.available()) { return; } event.preventDefault(); event.stopPropagation(); this.showMenu(cell, event, kind); }, { signal: this.events.signal });
    cell.node.append(handle); this.handles.push(handle);
  }
  private showMenu(cell: Cell, event: MouseEvent, kind?: "row" | "col"): void {
    if (!this.available()) { return; } this.menu?.hide();
    if (!this.available()) { return; }
    const menuSource = this.source.source, menuDocument = this.options.view.state.doc;
    const retained = !kind && this.active?.cell === cell ? this.active : null;
    const formatting = retained ? this.captureCellFormatting(retained.editor.contentDOM) : null;
    const menu = this.menu = new Menu();
    try { if (!formatting) { this.finish(); } } catch (error) { if (this.menu === menu) { this.menu = null; } menu.hide(); throw error; }
    if (this.menu !== menu || !this.available() || this.source.source !== menuSource || this.options.view.state.doc !== menuDocument) {
      if (this.menu === menu) { this.menu = null; } menu.hide(); return;
    }
    const action = (target: Menu, title: string, glyph: string, callback: () => void, disabled = false): void => {
      target.addItem(item => item.setTitle(title).setIcon(glyph).setDisabled(disabled).onClick(input => {
        if (!input.isTrusted || !this.available() || this.source.source !== menuSource || this.options.view.state.doc !== menuDocument) { return; }
        if (retained) {
          if (this.active !== retained) { return; }
          this.finish();
          if (!this.available() || this.source.source !== menuSource || this.options.view.state.doc !== menuDocument || this.active !== null) { return; }
        }
        callback();
      }));
    };
    if (formatting) {
      menu.addItem(item => {
        item.setTitle("Format").setIcon("paintbrush"); const child = item.setSubmenu();
        for (const definition of MARKDOWN_FORMAT_ACTIONS.filter(definition => definition.section.startsWith("format"))) {
          child.addItem(entry => {
            entry.setTitle(definition.title).setIcon(definition.icon).setSection(definition.section === "format.danger" ? "danger" : "basic").setDisabled(!formatting.current());
            if (definition.action !== "clear-formatting") { entry.setChecked(markdownFormatChecked(formatting.state, definition.action)); }
            entry.onClick(input => { if (!input.isTrusted) { return; } formatting.format(definition.action); });
          });
        }
      });
      menu.addSeparator();
    }
    const rows = (target: Menu): void => {
      action(target, "Add row above", "lucide-panel-top-close", () => this.apply({ kind: "insert-row", index: cell.row, col: cell.col }));
      action(target, "Add row below", "lucide-panel-bottom-close", () => this.apply({ kind: "insert-row", index: cell.row + 1, col: cell.col }));
      action(target, "Move row up", "lucide-arrow-up", () => this.apply({ kind: "move-row", index: cell.row, destination: cell.row - 1, col: cell.col }), cell.row === 0);
      action(target, "Move row down", "lucide-arrow-down", () => this.apply({ kind: "move-row", index: cell.row, destination: cell.row + 1, col: cell.col }), cell.row === this.cells.length - 1);
      action(target, "Duplicate row", "lucide-copy", () => this.apply({ kind: "insert-row", index: cell.row, col: cell.col, duplicate: true }));
      action(target, "Delete row", "lucide-trash-2", () => this.apply({ kind: "delete-row", index: cell.row, col: cell.col }));
    };
    const columns = (target: Menu): void => {
      action(target, "Add column to the left", "lucide-panel-left-close", () => this.apply({ kind: "insert-column", index: cell.col, row: cell.row, alignment: this.source.alignments[cell.col] }));
      action(target, "Add column to the right", "lucide-panel-right-close", () => this.apply({ kind: "insert-column", index: cell.col + 1, row: cell.row, alignment: this.source.alignments[cell.col] }));
      action(target, "Move column left", "lucide-arrow-left", () => this.apply({ kind: "move-column", index: cell.col, destination: cell.col - 1, row: cell.row }), cell.col === 0);
      action(target, "Move column right", "lucide-arrow-right", () => this.apply({ kind: "move-column", index: cell.col, destination: cell.col + 1, row: cell.row }), cell.col === this.source.columns - 1);
      target.addSeparator();
      for (const alignment of ["left", "center", "right"] as const) {
        action(target, `Align ${alignment}`, "lucide-align-" + alignment, () => {
          const rtl = this.window.getComputedStyle(this.table).direction === "rtl";
          this.apply({ kind: "align", columns: [cell.col], alignment: rtl && alignment !== "center" ? alignment === "left" ? "right" : "left" : alignment });
        });
      }
      target.addSeparator();
      action(target, "Duplicate column", "lucide-copy", () => this.apply({ kind: "insert-column", index: cell.col, row: cell.row, duplicate: true }));
      action(target, "Delete column", "lucide-trash-2", () => this.apply({ kind: "delete-column", index: cell.col, row: cell.row }));
    };
    if (kind === "row") { rows(menu); } else if (kind === "col") { columns(menu); } else {
      menu.addItem(item => { item.setTitle("Row").setIcon("lucide-table"); rows(item.setSubmenu()); });
      menu.addItem(item => { item.setTitle("Column").setIcon("lucide-table"); columns(item.setSubmenu()); });
    }
    if (kind !== "row") {
      menu.addSeparator();
      for (const descending of [false, true]) { action(menu, descending ? "Sort Z → A" : "Sort A → Z", descending ? "lucide-arrow-up-za" : "lucide-arrow-down-az", () => this.apply({ kind: "sort", row: cell.row, col: cell.col, descending, keys: this.cells.map(row => row[cell.col].wrapper.innerText) })); }
    }
    menu.onHide(() => {
      if (formatting) {
        // Menu hides before its exact callback microtask runs. Retire only this
        // lease on the next task, never whichever editor/menu exists later.
        if (this.stopped) { formatting.retire(); }
        else {
          const timer = this.window.setTimeout(() => { this.formattingRetirements.delete(timer); formatting.retire(); }, 0);
          this.formattingRetirements.set(timer, formatting);
        }
      }
      if (this.menu === menu) { this.menu = null; this.options.onEditingEnd?.(); }
    }); menu.showAtMouseEvent(event);
  }
  dispose(): void {
    if (this.stopped) { return; } this.stopped = true; this.finish();
    for (const [timer, formatting] of this.formattingRetirements) { this.window.clearTimeout(timer); formatting.retire(); } this.formattingRetirements.clear();
    for (const [timer, release] of [...this.formattingMenuTimers]) { this.window.clearTimeout(timer); release(); } this.formattingMenuTimers.clear();
    this.events.abort(); this.observer.disconnect(); this.menu?.hide(); this.menu = null; this.pendingClick = null; this.trusted = null;
    if (this.trustedTimer !== undefined) { this.window.clearTimeout(this.trustedTimer); this.trustedTimer = undefined; }
    this.rowButton.remove(); this.columnButton.remove(); for (const handle of this.handles) { handle.remove(); }
    for (const row of this.cells) { for (const cell of row) {
      cell.release?.();
      if (cell.node.dataset.tableCell === cell.row + ":" + cell.col) { delete cell.node.dataset.tableCell; }
      if (cell.node.getAttribute("tabindex") === "0") { if (cell.tabindex === null) { cell.node.removeAttribute("tabindex"); } else { cell.node.setAttribute("tabindex", cell.tabindex); } }
      if (cell.wrapper.parentElement === cell.node) { cell.wrapper.replaceWith(...Array.from(cell.wrapper.childNodes)); }
    } }
    if (!this.hadClass) { this.table.classList.remove("table-editor"); }
    if (this.table.getAttribute("tabindex") === "-1") { if (this.previousTabindex === null) { this.table.removeAttribute("tabindex"); } else { this.table.setAttribute("tabindex", this.previousTabindex); } }
    if (this.shell.parentElement === this.originalParent && this.wrapper.parentElement === this.shell && this.table.parentElement === this.wrapper && this.wrapper.childNodes.length === 1 && this.shell.childNodes.length === 1) { this.shell.replaceWith(this.table); }
  }
}
