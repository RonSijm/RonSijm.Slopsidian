import { EditorSelection, EditorState, Text, type ChangeSpec, type SelectionRange, Transaction, type TransactionSpec } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { syntaxTree } from "@codemirror/language";
import type { Editor } from "../../../../../client/editor";
import { clearMarkdownFormatting, hasMarkdownFormattingGrammar, insertMarkdownTable } from "../../../../../client/editor-formatting-context";

export type InlineFormat = "bold" | "italic" | "strikethrough" | "highlight" | "code" | "math" | "comment";
export type MarkdownFormat = InlineFormat | `heading-${0 | 1 | 2 | 3 | 4 | 5 | 6}` | "bullet-list" | "numbered-list" | "checklist" | "blockquote"
  | "internal-link" | "external-link" | "code-block" | "math-block" | "callout" | "horizontal-rule" | "clear-formatting" | "table";
const marks: Record<InlineFormat, string> = { bold: "**", italic: "*", strikethrough: "~~", highlight: "==", code: "`", math: "$", comment: "%%" };
const nodes: Partial<Record<InlineFormat, string>> = { bold: "StrongEmphasis", italic: "Emphasis", strikethrough: "Strikethrough", code: "InlineCode" };
const listPrefix = /^([>\s]*)(([*+-] |(\d+)([.)] ))(?:\[(.)\] )?)?/;
const headingPrefix = /^([>\s]*)(#{1,6} )?(.*)/;
const inline = (action: MarkdownFormat): action is InlineFormat => Object.hasOwn(marks, action);
const text = (value: string): Text => Text.of(value.split("\n"));
const blockActions = new Set(["bullet-list", "numbered-list", "checklist", "blockquote", "internal-link", "external-link", "code-block", "math-block", "callout", "horizontal-rule"]);

function markedSpan(state: EditorState, range: SelectionRange, action: InlineFormat): { from: number; to: number; size: number } | null {
  const mark = marks[action], source = state.doc.toString();
  const enclosed = (from: number, to: number): boolean => to - from >= mark.length * 2 && source.slice(from, from + mark.length) === mark && source.slice(to - mark.length, to) === mark;
  if (range.empty && range.from >= mark.length && source.slice(range.from - mark.length, range.from) === mark && source.slice(range.to, range.to + mark.length) === mark) {
    let escapes = 0; while (range.from - mark.length - escapes - 1 >= 0 && source[range.from - mark.length - escapes - 1] === "\\") { escapes++; }
    if (escapes % 2 === 0) { return { from: range.from - mark.length, to: range.to + mark.length, size: mark.length }; }
  }
  // Syntax owns nesting, escaped delimiters and inline-code fences where available.
  const type = nodes[action];
  if (type) {
    for (let node = syntaxTree(state).resolveInner(range.from, 1); node; node = node.parent!) {
      if (node.name !== type || node.from > range.from || node.to < range.to) { continue; }
      const size = action === "code" ? /^`+/.exec(source.slice(node.from, node.to))?.[0].length ?? 1 : mark.length;
      if (source.slice(node.to - size, node.to) === mark[0].repeat(size)) { return { from: node.from, to: node.to, size }; }
    }
  }
  if (!type && !range.empty && enclosed(range.from, range.to)) { return { from: range.from, to: range.to, size: mark.length }; }
  // Highlight, math and comment are app extensions to the Markdown grammar.
  if (!type && source.slice(range.from - mark.length, range.from) === mark && source.slice(range.to, range.to + mark.length) === mark) {
    return { from: range.from - mark.length, to: range.to + mark.length, size: mark.length };
  }
  if (!type && state.doc.lineAt(range.from).number === state.doc.lineAt(range.to).number) {
    for (let node = syntaxTree(state).resolveInner(range.from, 1); node; node = node.parent!) {
      if (node.name === "InlineCode" || node.name === "FencedCode" || node.name === "CodeBlock") { return null; }
    }
    const line = state.doc.lineAt(range.from), positions: number[] = [];
    for (let at = line.from; at <= line.to - mark.length; at++) {
      if (!source.startsWith(mark, at) || source[at - 1] === mark[0] || source[at + mark.length] === mark[0]) { continue; }
      let escapes = 0; while (at - escapes - 1 >= line.from && source[at - escapes - 1] === "\\") { escapes++; }
      if (escapes % 2 === 0) { positions.push(at); at += mark.length - 1; }
    }
    for (let n = 0; n + 1 < positions.length; n += 2) {
      const from = positions[n], to = positions[n + 1] + mark.length;
      if (from + mark.length <= range.from && to - mark.length >= range.to) { return { from, to, size: mark.length }; }
    }
  }
  return null;
}

export function markdownFormatChecked(state: EditorState, action: MarkdownFormat): boolean {
  if (inline(action)) { return state.selection.ranges.every(range => Boolean(markedSpan(state, range, action))); }
  if (action.startsWith("heading-")) {
    const level = Number(action.slice(8));
    return selectedLines(state).every(number => (headingPrefix.exec(state.doc.line(number).text)?.[2]?.trim().length ?? 0) === level);
  }
  return false;
}

function selectedLines(state: EditorState): number[] {
  const lines = new Set<number>();
  // The original processLines includes the endpoint line, even at column zero.
  for (const range of state.selection.ranges) { for (let n = state.doc.lineAt(range.from).number; n <= state.doc.lineAt(range.to).number; n++) { lines.add(n); } }
  return [...lines].sort((a, b) => a - b);
}

function inlineTransaction(state: EditorState, action: InlineFormat | "internal-link" | "external-link"): TransactionSpec {
  const edits: { from: number; to: number }[] = [];
  const spec = state.changeByRange(range => {
    if (inline(action)) {
      const span = markedSpan(state, range, action);
      if (span) {
        edits.push(span);
        const content = state.doc.sliceString(span.from + span.size, span.to - span.size);
        const padding = action === "code" && content.startsWith(" ") && content.endsWith(" ") && /[^ ]/.test(content) ? 1 : 0;
        const width = span.size + padding;
        const from = Math.max(span.from, range.from - width), to = Math.max(from, Math.min(span.to - width * 2, range.to - width));
        return { changes: [{ from: span.from, to: span.from + width }, { from: span.to - width, to: span.to }],
          range: EditorSelection.range(range.anchor <= range.head ? from : to, range.anchor <= range.head ? to : from) };
      }
    }
    let from = range.from, to = range.to;
    if (inline(action) && range.empty) { const word = state.wordAt(from); if (word) { from = word.from; to = word.to; } }
    const value = state.doc.sliceString(from, to), backwards = range.anchor > range.head;
    let prefix: string, suffix: string;
    if (action === "internal-link") { prefix = "[["; suffix = "]]"; }
    else if (action === "external-link") { prefix = "["; suffix = "]()"; }
    else {
      prefix = suffix = marks[action];
      if (action === "code") {
        const max = Math.max(0, ...[...value.matchAll(/`+/g)].map(match => match[0].length));
        prefix = suffix = "`".repeat(max + 1);
        if (value.startsWith("`") || value.endsWith("`") || value.startsWith(" ") && value.endsWith(" ") && /[^ ]/.test(value)) { prefix += " "; suffix = " " + suffix; }
      }
    }
    edits.push({ from, to });
    const caret = action === "external-link" ? from + (range.empty ? 1 : value.length + 3) : from + prefix.length + value.length;
    const anchor = inline(action) && !range.empty ? from + prefix.length : caret;
    const head = inline(action) && !range.empty ? from + prefix.length + value.length : caret;
    return { changes: { from, to, insert: text(prefix + value + suffix) }, range: EditorSelection.range(backwards ? head : anchor, backwards ? anchor : head) };
  });
  edits.sort((a, b) => a.from - b.from || a.to - b.to);
  if (edits.some((edit, index) => index > 0 && (edit.from < edits[index - 1].to || edit.from === edits[index - 1].from))) {
    throw new Error("These formatting selections share the same Markdown span. Use one selection for that span.");
  }
  return spec;
}

function lineTransaction(state: EditorState, action: MarkdownFormat): TransactionSpec {
  const numbers = selectedLines(state), lines = numbers.map(number => state.doc.line(number));
  const selected = action === "blockquote" ? lines : lines.filter(line => numbers.length === 1 || line.text.trim());
  const parsed = selected.map(line => ({ line, match: listPrefix.exec(line.text)! }));
  const addList = action === "bullet-list" ? parsed.some(({ match: m }) => !m[3] || m[4] || m[6]) : parsed.some(({ match: m }) => !m[4]);
  const checklistState = parsed.some(({ match: m }) => !m[6]) ? 1 : parsed.some(({ match: m }) => m[6] === " ") ? 2 : 3;
  const quoteLength = (value: string): number => {
    const m = /^\s{0,3}>(\s*)/.exec(value); if (!m) { return 0; }
    const prefix = m[0].length - m[1].length; let spaces = m[1];
    while (spaces.startsWith("    ")) { spaces = spaces.slice(4); }
    return prefix + (spaces.startsWith(" ") ? 1 : 0);
  };
  const addQuote = lines.some(line => !quoteLength(line.text));
  const changes: ChangeSpec[] = [];
  for (const { line, match: m } of parsed) {
    let from = line.from, to = line.from, insert = "";
    if (action.startsWith("heading-")) {
      const heading = headingPrefix.exec(line.text)!, level = Number(action.slice(8));
      from += heading[1].length; to = line.from + line.text.length - heading[3].length;
      insert = level ? "#".repeat(level) + " " : "";
    } else if (action === "blockquote") {
      const length = quoteLength(line.text);
      if (addQuote && length) { continue; }
      to += addQuote ? 0 : length; insert = addQuote ? "> " : "";
    } else {
      to += m[0].length;
      const bullet = m[3] || "- ";
      insert = action === "checklist" ? m[1] + bullet + (checklistState === 1 && m[6] ? `[${m[6]}] ` : checklistState === 2 ? "[x] " : "[ ] ")
        : m[1] + (addList ? action === "bullet-list" ? "- " : "1. " : "");
    }
    if (state.doc.sliceString(from, to) !== insert) { changes.push({ from, to, insert: text(insert) }); }
  }
  const range = state.selection.main, first = changes[0] as { from: number; to: number; insert: Text } | undefined;
  return { changes, ...(state.selection.ranges.length === 1 && range.empty && first && state.doc.lineAt(first.from).number === state.doc.lineAt(range.from).number && state.doc.lineAt(range.from).from === range.from
    ? { selection: { anchor: range.from + Math.max(0, first.insert.length - (first.to - first.from)) } } : {}) };
}

function blockTransaction(state: EditorState, action: MarkdownFormat): TransactionSpec {
  if (action === "horizontal-rule") {
    return state.changeByRange(range => {
      const insert = "\n".repeat(range.from > state.doc.lineAt(range.from).from ? 2 : 1) + "---\n";
      return { changes: { from: range.from, to: range.to, insert: text(insert) }, range: EditorSelection.cursor(range.from + insert.length) };
    });
  }
  if (action === "callout") {
    const range = state.selection.main, start = state.doc.lineAt(range.from), end = state.doc.lineAt(range.to);
    const changes: ChangeSpec[] = []; let noteLine: number;
    if (!range.empty || start.text.slice(0, range.from - start.from).trim()) {
      const before = start.number > 1 && Boolean(state.doc.line(start.number - 1).text);
      changes.push({ from: start.from, insert: text((before ? "\n" : "") + "> [!NOTE]\n> ") });
      for (let n = start.number + 1; n <= end.number; n++) { changes.push({ from: state.doc.line(n).from, insert: "> " }); }
      if (end.number < state.doc.lines && state.doc.line(end.number + 1).text) { changes.push({ from: state.doc.line(end.number + 1).from, insert: text("\n") }); }
      noteLine = start.number + (before ? 1 : 0);
    } else { changes.push({ from: range.from, to: range.to, insert: text("\n> [!NOTE] Title\n> Contents\n") }); noteLine = start.number + 1; }
    const set = state.changes(changes), result = set.apply(state.doc), note = result.line(noteLine);
    return { changes: set, selection: EditorSelection.single(note.from + 4, note.from + 8) };
  }
  const groups = selectedLines(state), spans: { from: number; to: number }[] = [];
  for (const number of groups) {
    const line = state.doc.line(number), previous = spans.at(-1);
    if (previous && line.from === previous.to + 1) { previous.to = line.to; } else { spans.push({ from: line.from, to: line.to }); }
  }
  const changes: { from: number; to: number; insert: Text }[] = [];
  for (const span of spans) {
    const value = state.doc.sliceString(span.from, span.to);
    let replacement: string;
    if (action === "code-block" || action === "math-block") {
      const fence = action === "math-block" ? "$$" : "`".repeat(Math.max(3, ...[...value.matchAll(/`+/g)].map(m => m[0].length + 1)));
      replacement = fence + "\n" + value + "\n" + fence;
    } else { throw new Error("Unsupported block formatting action: " + action); }
    changes.push({ ...span, insert: text(replacement) });
  }
  const set = state.changes(changes);
  return { changes: set, selection: EditorSelection.create(state.selection.ranges.map(range => {
    const group = spans.findIndex(span => range.from >= span.from && range.to <= span.to), span = spans[group];
    const inserted = changes[group].insert;
    const offset = inserted.line(1).length + 1;
    const map = (position: number): number => set.mapPos(span.from, -1) + offset + position - span.from;
    return EditorSelection.range(map(range.anchor), map(range.head));
  }), state.selection.mainIndex) };
}

/** Local document transaction only: the owning surface is validated separately. */
export function prepareMarkdownFormat(state: EditorState, action: MarkdownFormat, options: { filter?: boolean } = {}): Transaction | null {
  if (!inline(action) && !/^heading-[0-6]$/.test(action) && !blockActions.has(action) && action !== "clear-formatting" && action !== "table") { throw new Error("Unknown Markdown formatting action: " + action); }
  if (state.facet(EditorState.readOnly)) { return null; }
  if ((action === "clear-formatting" || action === "table") && !hasMarkdownFormattingGrammar(state)) { return null; }
  if (action === "callout" && state.selection.ranges.length !== 1) { return null; }
  if ((action === "internal-link" || action === "external-link" || action === "math" || action === "code")
    && state.selection.ranges.some(range => /[\r\n]/.test(state.doc.sliceString(range.from, range.to)))) { return null; }
  const spec = action === "clear-formatting" ? clearMarkdownFormatting(state) : action === "table" ? insertMarkdownTable(state)
    : inline(action) || action === "internal-link" || action === "external-link" ? inlineTransaction(state, action)
    : action.startsWith("heading-") || ["bullet-list", "numbered-list", "checklist", "blockquote"].includes(action) ? lineTransaction(state, action) : blockTransaction(state, action);
  return spec ? state.update({ ...spec, ...(options.filter === false ? { filter: false } : {}), userEvent: "input.format", annotations: isolateHistory.of("full"), scrollIntoView: true }) : null;
}

/** Keep native change/selection history sequencing in one final view update. */
function prepareMarkdownTableBatch(state: EditorState): readonly Transaction[] | null {
  if (state.readOnly || !hasMarkdownFormattingGrammar(state)) { return null; }
  const plan = insertMarkdownTable(state), selection = plan.selection;
  if (!selection) { return null; }
  const expected = selection instanceof EditorSelection ? selection : EditorSelection.single(selection.anchor, selection.head ?? selection.anchor);
  const changes = state.changes(plan.changes ?? []), document = changes.apply(state.doc);
  const change = state.update({ changes: plan.changes, userEvent: "input.format", annotations: isolateHistory.of("full") });
  // Equal text alone does not preserve the native selection/history mapping.
  if (!change.docChanged || change.selection || JSON.stringify(change.changes.toJSON()) !== JSON.stringify(changes.toJSON())
    || !change.newDoc.eq(document) || change.state.readOnly || !hasMarkdownFormattingGrammar(change.state)
    || change.state.lineBreak !== state.lineBreak || change.annotation(Transaction.addToHistory) === false || change.annotation(isolateHistory) !== "full") { return null; }
  const cursor = change.state.update({ selection: expected, userEvent: "input.format", annotations: isolateHistory.of("after"), scrollIntoView: true });
  if (cursor.startState !== change.state || cursor.docChanged || !cursor.selection || !cursor.newDoc.eq(document) || !cursor.newSelection.eq(expected)
    || cursor.state.readOnly || !hasMarkdownFormattingGrammar(cursor.state) || cursor.state.lineBreak !== state.lineBreak
    || cursor.annotation(Transaction.addToHistory) === false || cursor.annotation(isolateHistory) !== "after") { return null; }
  return [change, cursor];
}

export function formatMarkdown(editor: Pick<Editor, "cm">, action: MarkdownFormat): boolean {
  const view = editor.cm, state = view.state;
  if (view.composing || view.compositionStarted) { return false; }
  if (action === "table") {
    const transactions = prepareMarkdownTableBatch(state); if (!transactions) { return false; }
    if (view.state !== state) { throw new Error("The editor changed while formatting was prepared."); }
    if (view.composing || view.compositionStarted) { return false; }
    view.dispatch(transactions);
    return true;
  }
  const transaction = prepareMarkdownFormat(state, action); if (!transaction) { return false; }
  if (view.state !== state) { throw new Error("The editor changed while formatting was prepared."); }
  view.dispatch(transaction);
  return transaction.docChanged;
}
