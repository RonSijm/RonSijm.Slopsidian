import { invertedEffects, isolateHistory } from "@codemirror/commands";
import { Annotation, EditorSelection, EditorState, Prec, StateEffect, StateField, Text, type ChangeDesc, type Extension, type Transaction, type TransactionSpec } from "@codemirror/state";
import { closeSearchPanel as closeNativeSearchPanel, findNext as nextMatch, findPrevious as previousMatch, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search, searchPanelOpen, SearchQuery, selectMatches, setSearchQuery } from "@codemirror/search";
import { Decoration, EditorView, keymap, runScopeHandlers, type Panel, type ViewUpdate } from "@codemirror/view";

import { REGEX_SUBSET_MESSAGE, regexSearchValidation } from "./search-pattern";
import { documentSearchButton, documentSearchCount, documentSearchMenu, documentSearchShortcutScope, type DocumentSearchOption } from "./document-search-controls";
export { MAX_REGEX_SOURCE, regexSearchValidation } from "./search-pattern";

const replaceMode = StateEffect.define<boolean>();
const replaceModeField = StateField.define<boolean>({
  create: () => false,
  update(value, transaction) { for (const effect of transaction.effects) { if (effect.is(replaceMode)) { value = effect.value; } } return value; },
});

export const MAX_SELECTION_SEARCH_RANGES = 64;
export const MAX_SELECTION_SEARCH_CHARACTERS = 262_144;
export const MAX_SELECTION_SEARCH_SOURCE = 1_048_576;
export interface SelectionSearchRange { readonly from: number; readonly to: number }
export interface SelectionSearchScope {
  readonly from: number;
  readonly to: number;
  readonly enabled: boolean;
  readonly stale: boolean;
  /** Omitted for the original single-range shape; bounds alone are never a multi-range union. */
  readonly ranges?: readonly SelectionSearchRange[];
}

export function selectionSearchRanges(scope: SelectionSearchScope): readonly SelectionSearchRange[] { return scope.ranges ?? [{ from: scope.from, to: scope.to }]; }

/** Adjacent or overlapping selections describe one contiguous source region. Empty carets do not add text. */
function normalizedRanges(ranges: readonly SelectionSearchRange[]): SelectionSearchRange[] {
  const result: { from: number; to: number }[] = [];
  for (const range of [...ranges].filter(range => range.from < range.to).sort((left, right) => left.from - right.from || left.to - right.to)) {
    const previous = result.at(-1);
    if (previous && range.from <= previous.to) { previous.to = Math.max(previous.to, range.to); }
    else { result.push({ from: range.from, to: range.to }); }
  }
  return result;
}

function scopeWithRanges(scope: SelectionSearchScope, ranges: readonly SelectionSearchRange[]): SelectionSearchScope {
  const normalized = normalizedRanges(ranges), fallback = Math.min(ranges[0]?.from ?? scope.from, ranges[0]?.to ?? scope.from);
  return { from: normalized[0]?.from ?? fallback, to: normalized.at(-1)?.to ?? fallback, enabled: scope.enabled,
    stale: scope.stale || !normalized.length, ...(normalized.length > 1 || scope.ranges ? { ranges: normalized } : {}) };
}

function mappedScope(scope: SelectionSearchScope, changes: ChangeDesc, owned: boolean): SelectionSearchScope {
  return scopeWithRanges(scope, selectionSearchRanges(scope).map(range => ({ from: changes.mapPos(range.from, owned ? -1 : 1), to: changes.mapPos(range.to, owned ? 1 : -1) })));
}

function scopeOverLimit(scope: SelectionSearchScope, sourceLength: number): boolean {
  const ranges = selectionSearchRanges(scope);
  return sourceLength > MAX_SELECTION_SEARCH_SOURCE || ranges.length > MAX_SELECTION_SEARCH_RANGES
    || ranges.reduce((total, range) => total + range.to - range.from, 0) > MAX_SELECTION_SEARCH_CHARACTERS;
}

function containsMatch(scope: SelectionSearchScope, from: number, to: number): boolean {
  if (!scope.ranges) { return scope.from <= from && scope.to >= to; }
  let low = 0, high = scope.ranges.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (scope.ranges[middle].from <= from) { low = middle + 1; } else { high = middle; }
  }
  const range = scope.ranges[low - 1];
  return Boolean(range && to <= range.to);
}
interface SelectionScopeRecord { scope: SelectionSearchScope | null; session: number }
let selectionScopeSession = 0;
const captureSelectionScope = StateEffect.define<SelectionScopeRecord>();
const enableSelectionScope = StateEffect.define<{ enabled: boolean; session: number }>();
const restoreSelectionScope = StateEffect.define<SelectionScopeRecord>({
  map: (record, changes) => record.scope ? { ...record, scope: mappedScope(record.scope, changes, true) } : record,
});
const scopedReplacement = Annotation.define<boolean>();

function updateSelectionScope(record: SelectionScopeRecord, transaction: Transaction): SelectionScopeRecord {
  let { scope, session } = record;
  if (scope && transaction.docChanged) {
    let touched = false;
    transaction.changes.iterChangedRanges((from, to) => {
      if (selectionSearchRanges(scope!).some(range => from === to ? from > range.from && from < range.to : from < range.to && to > range.from)) { touched = true; }
    });
    const owned = transaction.annotation(scopedReplacement) === true;
    scope = mappedScope({ ...scope, stale: scope.stale || touched && !owned }, transaction.changes, owned);
  }
  for (const effect of transaction.effects) {
    if (effect.is(captureSelectionScope)) { scope = effect.value.scope; session = effect.value.session; }
    // Closing Find or explicitly capturing another selection revokes older
    // history capabilities. Undo must never resurrect that hidden old range.
    else if (effect.is(restoreSelectionScope) && effect.value.session === session) { scope = effect.value.scope; }
    else if (effect.is(enableSelectionScope) && scope) { scope = { ...scope, enabled: effect.value.enabled }; session = effect.value.session; }
  }
  if (scope && scopeOverLimit(scope, transaction.newDoc.length)) { scope = { ...scope, stale: true }; }
  return scope === record.scope && session === record.session ? record : { scope, session };
}

const selectionScopeField = StateField.define<SelectionScopeRecord>({
  create: () => ({ scope: null, session: 0 }),
  update: updateSelectionScope,
});
// Undo restores the scope that belonged to the restored source, including after
// an ordinary edit invalidated it. Navigation selections never become the scope.
const selectionScopeHistory = invertedEffects.of(transaction => transaction.docChanged && transaction.startState.field(selectionScopeField, false)?.scope
  ? [restoreSelectionScope.of(transaction.startState.field(selectionScopeField))] : []);

export function searchSelectionScope(state: EditorState): SelectionSearchScope | null { return state.field(selectionScopeField, false)?.scope ?? null; }
function captureScopeEffect(scope: SelectionSearchScope | null): StateEffect<SelectionScopeRecord> { return captureSelectionScope.of({ scope, session: ++selectionScopeSession }); }
function selectedScope(state: EditorState, enabled: boolean): SelectionSearchScope | null {
  if (selectionScopeRefusal(state)) { return null; }
  const ranges = normalizedRanges(state.selection.ranges);
  return ranges.length ? { from: ranges[0].from, to: ranges.at(-1)!.to, enabled, stale: false, ...(ranges.length > 1 ? { ranges } : {}) } : null;
}
function selectionScopeRefusal(state: EditorState): string | null {
  if (!state.selection.ranges.some(range => !range.empty)) { return null; }
  if (state.selection.ranges.length > MAX_SELECTION_SEARCH_RANGES) { return `In selection supports up to ${MAX_SELECTION_SEARCH_RANGES} source ranges.`; }
  if (state.doc.length > MAX_SELECTION_SEARCH_SOURCE) { return "In selection supports notes up to 1,048,576 source characters."; }
  if (state.selection.ranges.reduce((total, range) => total + range.to - range.from, 0) > MAX_SELECTION_SEARCH_CHARACTERS) { return "In selection supports up to 262,144 selected source characters."; }
  return null;
}
/** Explicitly capture the source-selection union; query navigation never recaptures it. */
export function captureSearchSelection(view: EditorView, enabled = true): boolean {
  const scope = selectedScope(view.state, enabled);
  if (!scope) { return false; }
  view.dispatch({ effects: captureScopeEffect(scope) });
  if (searchPanelOpen(view.state) && getSearchQuery(view.state).valid) { navigateEditorSearch(view, 1); }
  return true;
}
export function setSearchSelectionEnabled(view: EditorView, enabled: boolean): boolean {
  const scope = searchSelectionScope(view.state);
  if (!scope || enabled && (scope.stale || scope.from >= scope.to)) { return false; }
  view.dispatch({ effects: enableSelectionScope.of({ enabled, session: ++selectionScopeSession }) });
  if (searchPanelOpen(view.state) && getSearchQuery(view.state).valid) { navigateEditorSearch(view, 1); }
  return true;
}

const MAX_COUNTED_MATCHES = 10_000;
export const MAX_REPLACE_MATCHES = 100_000;
/** Retains rejected input for the panel while exposing an invalid empty query to CodeMirror's matcher. */
export class EditorSearchQuery extends SearchQuery {
  readonly input: SearchQuery;
  readonly validationMessage: string | null;
  constructor(config: ConstructorParameters<typeof SearchQuery>[0] | SearchQuery, scope: SelectionSearchScope | null = null) {
    const input = config instanceof EditorSearchQuery ? config.input : config instanceof SearchQuery ? config : new SearchQuery(config);
    const message = (input.regexp ? regexSearchValidation(input.search) : null) || (scope?.enabled && scope.stale
      ? "The selected source changed or exceeded its search limits. Use current selection to choose new ranges, or turn off In selection." : null);
    const test = scope?.enabled ? (match: string, state: EditorState, from: number, to: number): boolean => {
      const current = searchSelectionScope(state);
      return Boolean(current?.enabled && !current.stale && containsMatch(current, from, to) && (!input.test || input.test(match, state, from, to)));
    } : input.test;
    super(message ? { ...input, search: "", regexp: false } : { ...input, test });
    this.input = input; this.validationMessage = message;
  }
  override eq(other: SearchQuery): boolean { return super.eq(other) && this.literal === other.literal; }
}

function searchInput(state: EditorState): SearchQuery {
  const query = getSearchQuery(state);
  return query instanceof EditorSearchQuery ? query.input : query;
}

// Extenders run even for filter:false transactions. The guarded query is the final
// setSearchQuery effect, so native decoration/count cursors never receive rejected input.
const validateSearchQueries = Prec.highest(EditorState.transactionExtender.of(transaction => {
  let last: SearchQuery | null = null;
  for (const effect of transaction.effects) { if (effect.is(setSearchQuery)) { last = effect.value; } }
  const oldScope = transaction.startState.field(selectionScopeField), scope = updateSelectionScope(oldScope, transaction);
  return last || oldScope !== scope ? { effects: setSearchQuery.of(new EditorSearchQuery(last ?? getSearchQuery(transaction.startState), scope.scope)) } : null;
}));

interface EditorSearchHighlights { readonly active: SelectionSearchRange | null; readonly ranges: readonly SelectionSearchRange[] }
const emptyHighlights: EditorSearchHighlights = { active: null, ranges: [] };
function mapHighlights(value: EditorSearchHighlights, changes: ChangeDesc): EditorSearchHighlights {
  const map = (range: SelectionSearchRange): SelectionSearchRange => ({ from: changes.mapPos(range.from, 1), to: changes.mapPos(range.to, range.from === range.to ? 1 : -1) });
  return { active: value.active ? map(value.active) : null, ranges: value.ranges.map(map) };
}
const setEditorSearchHighlights = StateEffect.define<EditorSearchHighlights>({ map: mapHighlights });
function sameMatchingQuery(left: SearchQuery, right: SearchQuery): boolean {
  const a = left instanceof EditorSearchQuery ? left.input : left, b = right instanceof EditorSearchQuery ? right.input : right;
  return a.search === b.search && a.regexp === b.regexp && a.caseSensitive === b.caseSensitive && a.wholeWord === b.wholeWord && a.literal === b.literal && a.test === b.test;
}
const editorSearchHighlightField = StateField.define<EditorSearchHighlights>({
  create: () => emptyHighlights,
  update(value, transaction) {
    if (transaction.docChanged && (value.active || value.ranges.length)) {
      const edits: SelectionSearchRange[] = [];
      transaction.changes.iterChangedRanges((from, to) => edits.push({ from, to }));
      const touched = (range: SelectionSearchRange): boolean => {
        let low = 0, high = edits.length;
        while (low < high) { const middle = (low + high) >>> 1; if (edits[middle].to <= range.from) { low = middle + 1; } else { high = middle; } }
        return Boolean(edits[low] && edits[low].from < range.to);
      };
      value = mapHighlights({ active: value.active && !touched(value.active) ? value.active : null, ranges: value.ranges.filter(range => !touched(range)) }, transaction.changes);
    }
    const previous = getSearchQuery(transaction.startState);
    for (const effect of transaction.effects) {
      if (effect.is(setSearchQuery) && (!effect.value.valid || !sameMatchingQuery(previous, effect.value))) { value = emptyHighlights; }
      else if (effect.is(captureSelectionScope) || effect.is(enableSelectionScope) || effect.is(restoreSelectionScope)) { value = emptyHighlights; }
      else if (effect.is(setEditorSearchHighlights)) { value = effect.value; }
    }
    return searchPanelOpen(transaction.state) ? value : emptyHighlights;
  },
  provide: field => EditorView.decorations.from(field, value => Decoration.set(value.ranges.filter(range => range.from < range.to)
    .map(range => Decoration.mark({ class: "obsidian-search-match-highlight" }).range(range.from, range.to)), true)),
});

/** Find owns highlights independently of the source caret until it is closed. */
export function editorSearchActiveMatch(state: EditorState): SelectionSearchRange | null { return state.field(editorSearchHighlightField, false)?.active ?? null; }
export function editorSearchHighlightedRanges(state: EditorState): readonly SelectionSearchRange[] { return state.field(editorSearchHighlightField, false)?.ranges ?? emptyHighlights.ranges; }

interface SearchMatchIterator extends Iterator<SelectionSearchRange> { nextOverlapping?: () => IteratorResult<SelectionSearchRange> }
function searchMatchInRange(state: EditorState, query: SearchQuery, from: number, to: number, last = false, skip: SelectionSearchRange | null = null): SelectionSearchRange | null {
  const cursor = query.getCursor(state, from, to) as SearchMatchIterator;
  let found: SelectionSearchRange | null = null;
  for (let result = cursor.nextOverlapping?.() ?? cursor.next(); !result.done; result = cursor.nextOverlapping?.() ?? cursor.next()) {
    if (skip && skip.from === skip.to && result.value.from === skip.from && result.value.to === skip.to) { continue; }
    found = { from: result.value.from, to: result.value.to };
    if (!last) { break; }
  }
  return found;
}
function navigateEditorSearch(view: EditorView, direction: 1 | -1): boolean {
  const state = view.state, query = getSearchQuery(state), active = editorSearchActiveMatch(state);
  if (!query.valid) { return false; }
  let match: SelectionSearchRange | null = null;
  if (direction > 0) {
    match = searchMatchInRange(state, query, active?.to ?? state.selection.main.to, state.doc.length, false, active)
      ?? searchMatchInRange(state, query, 0, state.doc.length);
  } else {
    const previous = (from: number, to: number, skip: SelectionSearchRange | null): SelectionSearchRange | null => {
      const padding = Math.max(1, searchInput(state).search.length);
      for (let end = to;; end -= 10_000) {
        const start = Math.max(from, end - 10_000 - padding);
        const found = searchMatchInRange(state, query, start, end, true, skip);
        if (found || start === from) { return found; }
      }
    };
    match = previous(0, active?.from ?? state.selection.main.from, active) ?? previous(0, state.doc.length, null);
  }
  view.dispatch({ effects: [setEditorSearchHighlights.of(match ? { active: match, ranges: [match] } : emptyHighlights),
    ...(match ? [EditorView.scrollIntoView(EditorSelection.range(match.from, match.to), { y: "center" })] : [])] });
  return Boolean(match);
}

export function findNext(view: EditorView): boolean {
  return getSearchQuery(view.state).valid ? searchPanelOpen(view.state) ? navigateEditorSearch(view, 1) : nextMatch(view) : searchPanelOpen(view.state) ? false : showEditorSearch(view);
}
export function findPrevious(view: EditorView): boolean {
  return getSearchQuery(view.state).valid ? searchPanelOpen(view.state) ? navigateEditorSearch(view, -1) : previousMatch(view) : searchPanelOpen(view.state) ? false : showEditorSearch(view);
}

/** Find all changes highlights, preserving the source selection and captured scope. */
export function findAllEditorMatches(view: EditorView): boolean {
  const query = getSearchQuery(view.state);
  if (!query.valid) { return false; }
  if (!searchPanelOpen(view.state)) { return selectMatches(view); }
  const cursor = query.getCursor(view.state), ranges: SelectionSearchRange[] = [];
  for (let result = cursor.next(); !result.done; result = cursor.next()) {
    if (ranges.length >= MAX_COUNTED_MATCHES) { return false; }
    ranges.push({ from: result.value.from, to: result.value.to });
  }
  if (!ranges.length) { return false; }
  view.dispatch({ effects: [setEditorSearchHighlights.of({ active: editorSearchActiveMatch(view.state), ranges }), EditorView.scrollIntoView(ranges[0].from, { y: "center" })] });
  return true;
}

export function canReplaceInEditor(view: EditorView, allowed: () => boolean = () => true): boolean {
  return !view.composing && !view.state.readOnly && view.state.facet(EditorView.editable) && allowed();
}

/** Normalize inserted line separators and make each explicit replace action one isolated Undo step. */
export function searchReplacement(state: EditorState, spec: TransactionSpec): TransactionSpec {
  const original = state.changes(spec.changes), edits: { from: number; to: number; insert: Text }[] = [];
  original.iterChanges((from, to, _newFrom, _newTo, insert) => {
    edits.push({ from, to, insert: Text.of(insert.toString().split(/\r\n?|\n/)) });
  });
  const changes = state.changes(edits), mapping = original.invertedDesc.composeDesc(changes.desc);
  const selection = spec.selection instanceof EditorSelection ? spec.selection : spec.selection
    ? EditorSelection.single(spec.selection.anchor, spec.selection.head ?? spec.selection.anchor) : undefined;
  const effects = spec.effects ? Array.isArray(spec.effects) ? spec.effects : [spec.effects] : [];
  const annotations = spec.annotations ? Array.isArray(spec.annotations) ? spec.annotations : [spec.annotations] : [];
  return {
    ...spec, changes,
    ...(selection ? { selection: selection.map(mapping) } : {}),
    effects: StateEffect.mapEffects(effects, mapping),
    annotations: [...annotations, isolateHistory.of("full")],
  };
}

/** Uses CodeMirror's matching/replacement grammar, with the application's write and line-ending policy. */
export function replaceEditorMatch(view: EditorView, all = false, allowed: () => boolean = () => true): boolean {
  if (!canReplaceInEditor(view, allowed)) { return false; }
  const query = getSearchQuery(view.state);
  if (!query.valid) { return false; }
  const panel = searchPanelOpen(view.state), active = panel ? editorSearchActiveMatch(view.state) : null;
  if (panel && !all && !active) { return navigateEditorSearch(view, 1); }
  // Native replacement grammar runs against an undispatched selection at the
  // Find cursor. The real source caret is mapped by the edit, never replaced.
  const commandState = active && !all ? view.state.update({ selection: EditorSelection.single(active.from, active.to) }).state : view.state;
  if (active && !all && (commandState.selection.main.from !== active.from || commandState.selection.main.to !== active.to)) { return false; }
  if (all) {
    const cursor = query.getCursor(view.state);
    for (let count = 0; !cursor.next().done; count++) { if (count >= MAX_REPLACE_MATCHES) { return false; } }
  }
  // Native grammar reads the undispatched Find selection while each guarded
  // change specification commits synchronously to the actual view.
  let refused = false;
  const target = new Proxy(view, {
    get(original, property) {
      if (property === "state") { return commandState; }
      if (property === "dispatch") { return (spec: TransactionSpec) => {
        const replacement = searchReplacement(original.state, spec), scope = searchSelectionScope(original.state);
        if (scope?.enabled) {
          let contained = !scope.stale;
          const changes = original.state.changes(replacement.changes);
          changes.iterChangedRanges((from, to) => { if (!containsMatch(scope, from, to)) { contained = false; } });
          if (!contained || scopeOverLimit(mappedScope(scope, changes, true), changes.newLength)) { refused = true; return; }
          const annotations = replacement.annotations ? Array.isArray(replacement.annotations) ? replacement.annotations : [replacement.annotations] : [];
          replacement.annotations = [...annotations, scopedReplacement.of(true)];
        }
        if (panel) {
          const next = !all && replacement.selection instanceof EditorSelection ? replacement.selection.main : null;
          const effects = replacement.effects ? Array.isArray(replacement.effects) ? replacement.effects : [replacement.effects] : [];
          replacement.selection = undefined;
          replacement.effects = [...effects, setEditorSearchHighlights.of(next ? { active: { from: next.from, to: next.to }, ranges: [{ from: next.from, to: next.to }] } : emptyHighlights)];
        }
        original.dispatch(replacement);
      }; }
      const value: unknown = Reflect.get(original, property, original);
      return typeof value === "function" ? value.bind(original) : value;
    },
  });
  return (all ? replaceAll : replaceNext)(target) && !refused;
}

function selectedQuery(view: EditorView): SearchQuery | null {
  const selected = view.state.selection.main;
  if (view.state.selection.ranges.length !== 1 || selected.empty || selected.to - selected.from > 1000) { return null; }
  const previous = searchInput(view.state);
  const value = view.state.doc.sliceString(selected.from, selected.to, "\n");
  return new EditorSearchQuery({
    search: value,
    replace: previous.replace, caseSensitive: previous.caseSensitive, wholeWord: previous.wholeWord, literal: true, regexp: false,
  });
}

export function showEditorSearch(view: EditorView, replace = false): boolean {
  // CodeMirror's native panel seeds from selection.main. A union has no single
  // query string, so explicitly retain the prior query after opening that panel.
  const query = selectedQuery(view) ?? (view.state.selection.ranges.length > 1 ? searchInput(view.state) : null);
  const capture = !searchPanelOpen(view.state), scope = selectedScope(view.state, false);
  openSearchPanel(view);
  view.dispatch({ effects: [...(query ? [setSearchQuery.of(query)] : []), ...(capture ? [captureScopeEffect(scope)] : []), replaceMode.of(replace), setEditorSearchHighlights.of(emptyHighlights)] });
  if (getSearchQuery(view.state).valid) { navigateEditorSearch(view, 1); }
  const field = view.dom.querySelector<HTMLInputElement>("[data-editor-search-query]");
  if (field && !field.disabled) { field.focus(); field.select(); }
  return true;
}

export function closeSearchPanel(view: EditorView): boolean {
  const active = editorSearchActiveMatch(view.state), focused = view.dom.ownerDocument?.activeElement ?? view.root.activeElement;
  if (active && focused && (focused === view.dom.querySelector("[data-editor-search-query]") || focused === view.dom.querySelector("[data-editor-search-replace]"))) {
    view.dispatch({ selection: EditorSelection.single(active.from, active.to), userEvent: "select.search" });
  }
  const closed = closeNativeSearchPanel(view);
  if (closed) { view.dispatch({ effects: [captureScopeEffect(null), setSearchQuery.of(new EditorSearchQuery({ ...searchInput(view.state), search: "" }))] }); }
  return closed;
}

export class EditorSearchPanel implements Panel {
  readonly dom: HTMLElement;
  readonly top = true;
  private readonly query: HTMLInputElement;
  private readonly replacement: HTMLInputElement;
  private readonly caseSensitive: HTMLInputElement;
  private readonly regexp: HTMLInputElement;
  private readonly wholeWord: HTMLInputElement;
  private readonly escapeSequences: HTMLInputElement;
  private readonly inSelection: HTMLInputElement;
  private readonly captureSelection: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly count: HTMLElement;
  private readonly replacementRow: HTMLElement;
  private readonly replaceButton: HTMLButtonElement;
  private readonly replaceAllButton: HTMLButtonElement;
  private readonly closeMenu: () => void;
  private destroyed = false;
  private current: SearchQuery;

  constructor(private readonly view: EditorView, private readonly allowed: () => boolean) {
    const doc = view.dom.ownerDocument;
    this.current = searchInput(view.state);
    this.dom = doc.createElement("div"); this.dom.className = "cm-search slopsidian-editor-search document-search-container"; this.dom.dataset.editorSearch = "true";
    this.dom.setAttribute("role", "search"); this.dom.setAttribute("aria-label", "Find in current note");
    const input = (name: string, placeholder: string): HTMLInputElement => {
      const field = doc.createElement("input"); field.type = "text"; field.name = name; field.placeholder = placeholder;
      field.className = "cm-textfield"; field.setAttribute("aria-label", placeholder); field.autocomplete = "off"; field.spellcheck = false;
      field.addEventListener("input", () => this.commit()); return field;
    };
    const button = (name: string, text: string, icon: string, action: () => unknown): HTMLButtonElement => {
      return documentSearchButton(doc, name, text, icon, () => { if (!this.destroyed && this.dom.isConnected) { action(); } });
    };
    const checkbox = (name: string, labelText: string): HTMLInputElement => {
      const field = doc.createElement("input"), label = doc.createElement("label"); field.type = "checkbox"; field.name = name;
      field.addEventListener("change", () => this.commit()); label.append(field, doc.createTextNode(labelText)); options.append(label); return field;
    };
    const firstRow = doc.createElement("div"); firstRow.className = "document-search";
    const field = doc.createElement("div"); field.className = "search-input-container document-search-input";
    this.query = input("search", "Find..."); this.query.dataset.editorSearchQuery = "true"; this.query.setAttribute("main-field", "true");
    this.query.setAttribute("aria-description", "Search options: Shift+F10, or right-click the search toolbar.");
    this.count = doc.createElement("div"); this.count.className = "document-search-count"; this.count.setAttribute("role", "status");
    field.append(this.query, this.count);
    const navigation = doc.createElement("div"); navigation.className = "document-search-buttons";
    navigation.append(button("previous", "Previous\nShift+F3", "arrow-up", () => findPrevious(view)), button("next", "Next\nF3", "arrow-down", () => findNext(view)),
      button("select", "Find all\nAlt+Enter", "text-select", () => this.findAll()));
    const close = button("close", "Exit search", "x", () => closeSearchPanel(view)); close.className = "clickable-icon document-search-close-button";
    firstRow.append(field, navigation, close);
    const options = doc.createElement("div"); options.className = "editor-search-options"; options.hidden = true;
    this.caseSensitive = checkbox("case", "Match case"); this.regexp = checkbox("regexp", "Fixed-width regex"); this.wholeWord = checkbox("word", "Whole word");
    this.escapeSequences = checkbox("escapes", "Interpret escape sequences");
    this.regexp.title = REGEX_SUBSET_MESSAGE;
    this.inSelection = doc.createElement("input"); this.inSelection.type = "checkbox"; this.inSelection.name = "in-selection";
    this.inSelection.dataset.editorSearchSelection = "true";
    this.inSelection.title = "Search the union of source ranges selected when Find opened. Use current selection explicitly captures another union; empty carets are ignored.";
    this.inSelection.addEventListener("change", () => {
      if (!this.destroyed && this.dom.isConnected) { setSearchSelectionEnabled(view, this.inSelection.checked); this.sync(); }
    });
    const selectionLabel = doc.createElement("label"); selectionLabel.append(this.inSelection, doc.createTextNode("In selection"));
    this.captureSelection = button("capture-selection", "Use current selection", "text-select", () => captureSearchSelection(view));
    this.captureSelection.dataset.editorSearchCaptureSelection = "true";
    options.append(selectionLabel, this.captureSelection);
    this.status = doc.createElement("div"); this.status.className = "editor-search-status document-search-feedback"; this.status.setAttribute("role", "status"); this.status.setAttribute("aria-live", "polite");
    this.replacementRow = doc.createElement("div"); this.replacementRow.className = "document-replace editor-search-replacement";
    this.replacement = input("replace", "Replace..."); this.replacement.dataset.editorSearchReplace = "true"; this.replacement.className = "document-replace-input";
    this.replacement.title = "Replacement text is literal. Search options can enable \\n for a line break, \\t for a tab, and \\\\ for a backslash. Fixed-width regex replacements also support $1 and $&.";
    this.replaceButton = button("replace", "Replace\nEnter", "replace", () => replaceEditorMatch(view, false, allowed));
    this.replaceAllButton = button("replaceAll", "Replace all\nCtrl+Alt+Enter", "replace-all", () => {
      if (!replaceEditorMatch(view, true, allowed) && getSearchQuery(view.state).valid && canReplaceInEditor(view, allowed)) {
        this.feedback("No replacements made. Check the search scope and replacement limits (up to 100,000 matches).");
      }
    });
    const replaceButtons = doc.createElement("div"); replaceButtons.className = "document-replace-buttons";
    replaceButtons.append(this.replaceButton, this.replaceAllButton); this.replacementRow.append(this.replacement, replaceButtons);
    this.dom.append(firstRow, this.replacementRow, options, this.status);
    const current = (): boolean => !this.destroyed && this.dom.isConnected && searchPanelOpen(view.state);
    const menu = documentSearchMenu(this.dom, current, () => this.menuOptions());
    const shortcuts = documentSearchShortcutScope(this.dom, current, () => findNext(view), () => findPrevious(view));
    this.closeMenu = () => { menu(); shortcuts(); };
    this.dom.addEventListener("keydown", event => {
      if (event.isComposing || this.destroyed || !this.dom.isConnected) { return; }
      if (event.defaultPrevented) { return; }
      const field = event.target === this.query || event.target === this.replacement;
      if (field && event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey && view.state.field(replaceModeField) && !this.replacement.disabled) {
        event.preventDefault(); event.stopPropagation(); (event.target === this.query ? this.replacement : this.query).focus();
      } else if (field && event.key === "Enter" && event.altKey && !event.shiftKey) {
        if ((event.ctrlKey || event.metaKey) && event.target === this.replacement && view.state.field(replaceModeField)) { event.preventDefault(); event.stopPropagation(); replaceEditorMatch(view, true, allowed); }
        else if (!event.ctrlKey && !event.metaKey) { event.preventDefault(); event.stopPropagation(); this.findAll(); }
      } else if (runScopeHandlers(view, event, "search-panel")) { event.preventDefault(); event.stopPropagation(); }
      else if (field && event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault(); event.stopPropagation();
        if (event.shiftKey) { findPrevious(view); }
        else if (event.target === this.replacement && this.replacement.value) { replaceEditorMatch(view, false, allowed); }
        else { findNext(view); }
      }
    });
    this.sync();
  }

  private commit(): void {
    if (this.destroyed || !this.dom.isConnected) { return; }
    const query = new EditorSearchQuery({ search: this.query.value, replace: this.replacement.value, caseSensitive: this.caseSensitive.checked, regexp: this.regexp.checked, wholeWord: this.wholeWord.checked, literal: !this.escapeSequences.checked });
    const previous = searchInput(this.view.state);
    if (!query.input.eq(previous) || query.input.literal !== previous.literal) {
      this.view.dispatch({ effects: setSearchQuery.of(query) });
      if (!sameMatchingQuery(query.input, previous)) {
        if (getSearchQuery(this.view.state).valid) { navigateEditorSearch(this.view, 1); }
      }
    }
  }

  update(_update: ViewUpdate): void { if (!this.destroyed) { this.sync(); } }
  mount(): void { this.query.focus(); this.query.select(); }
  destroy(): void { this.destroyed = true; this.closeMenu(); this.query.value = ""; this.query.classList.toggle("mod-no-match", false); }

  private feedback(message: string | null): void { this.status.textContent = message ?? ""; this.status.hidden = !message; }

  private findAll(): void {
    const query = getSearchQuery(this.view.state);
    if (!findAllEditorMatches(this.view) && query.valid && !query.getCursor(this.view.state).next().done) { this.feedback("Find all supports up to 10,000 matching highlights. Use a longer query."); }
  }

  private menuOptions(): DocumentSearchOption[] {
    const toggle = (label: string, field: HTMLInputElement): DocumentSearchOption => ({ label, checked: field.checked, action: () => { field.checked = !field.checked; this.commit(); } });
    return [
      { label: "Find and replace", checked: this.view.state.field(replaceModeField), action: () => { this.view.dispatch({ effects: replaceMode.of(!this.view.state.field(replaceModeField)) }); this.query.focus(); } },
      toggle("Match case", this.caseSensitive), toggle("Whole word", this.wholeWord), toggle("Fixed-width regular expression", this.regexp), toggle("Interpret escape sequences", this.escapeSequences),
      { label: "In selection", checked: this.inSelection.checked, disabled: this.inSelection.disabled, action: () => { setSearchSelectionEnabled(this.view, !this.inSelection.checked); this.sync(); } },
      { label: "Use current selection", disabled: this.captureSelection.disabled, action: () => captureSearchSelection(this.view) },
    ];
  }

  private sync(): void {
    const state = this.view.state, query = getSearchQuery(state), input = searchInput(state);
    if (!input.eq(this.current) || this.query.value !== input.search || this.replacement.value !== input.replace) {
      this.current = input; this.query.value = input.search; this.replacement.value = input.replace;
    }
    this.caseSensitive.checked = input.caseSensitive; this.regexp.checked = input.regexp; this.wholeWord.checked = input.wholeWord;
    this.escapeSequences.checked = !input.literal;
    const scope = searchSelectionScope(state);
    this.inSelection.checked = Boolean(scope?.enabled);
    this.inSelection.disabled = !scope || scope.stale && !scope.enabled;
    const refusal = selectionScopeRefusal(state);
    this.captureSelection.disabled = !selectedScope(state, true);
    this.captureSelection.title = refusal ?? "Capture up to 64 nonempty source ranges; overlapping or touching ranges are merged.";
    const writable = canReplaceInEditor(this.view, this.allowed), expanded = state.field(replaceModeField);
    this.replacementRow.hidden = !expanded; this.dom.classList.toggle("mod-replace-mode", expanded);
    this.replacement.disabled = !writable; this.replaceButton.disabled = !writable || !query.valid; this.replaceAllButton.disabled = !writable || !query.valid;
    this.query.setAttribute("aria-invalid", String(Boolean(input.search && !query.valid)));
    let count = 0, selected = 0;
    const active = editorSearchActiveMatch(state);
    if (query.valid) {
      const cursor = query.getCursor(state);
      for (let result = cursor.next(); !result.done; result = cursor.next()) {
        count++;
        if (active && result.value.from <= active.from) { selected = count; }
        if (count > MAX_COUNTED_MATCHES) { break; }
      }
    }
    documentSearchCount(this.query, this.count, selected, count, count > MAX_COUNTED_MATCHES);
    if (query instanceof EditorSearchQuery && query.validationMessage) { this.feedback(query.validationMessage); return; }
    if (!scope && refusal) { this.feedback(refusal); return; }
    if (input.search && !query.valid) { this.feedback("Invalid regular expression."); return; }
    const details = [
      ...(scope?.enabled ? ["Search in selection" + (selectionSearchRanges(scope).length > 1 ? ` (${selectionSearchRanges(scope).length} ranges)` : "")] : []),
      ...(input.caseSensitive ? ["Match case"] : []), ...(input.wholeWord ? ["Whole word"] : []), ...(input.regexp ? ["Fixed-width regular expression"] : []), ...(!input.literal ? ["Interpret escape sequences"] : []),
      ...(expanded && !writable ? ["Replacements unavailable while this note is read-only or busy."] : []),
    ];
    this.feedback(details.length ? details.join(" · ") : null);
  }
}

export function editorSearch(allowed: () => boolean = () => true, options: { managed?: boolean } = {}): Extension {
  const ignoreFallback = (): true => true;
  // Application-owned editors use HotkeyManager's capture handler. Suppress
  // basicSetup's lower-priority fixed keys when an override disables/remaps one.
  const bindings = options.managed ? [
    { key: "Mod-f", run: ignoreFallback }, { key: "Mod-h", run: ignoreFallback }, { key: "Mod-Alt-f", run: ignoreFallback },
    { key: "F3", run: ignoreFallback, shift: ignoreFallback }, { key: "Mod-g", run: ignoreFallback, shift: ignoreFallback },
  ] : [
    { key: "Mod-f", run: (view: EditorView) => showEditorSearch(view) },
    { key: "Mod-h", mac: "Mod-Alt-f", run: (view: EditorView) => showEditorSearch(view, true) },
    { key: "F3", run: findNext, shift: findPrevious },
  ];
  return [replaceModeField, selectionScopeField, selectionScopeHistory, editorSearchHighlightField, validateSearchQueries, search({ top: true, literal: true, createPanel: view => new EditorSearchPanel(view, allowed) }), Prec.highest(keymap.of([
    ...bindings.map(binding => ({ ...binding, scope: "editor search-panel", preventDefault: true })),
    { key: "Escape", run: closeSearchPanel, scope: "editor search-panel" },
  ]))];
}

export { searchPanelOpen };
