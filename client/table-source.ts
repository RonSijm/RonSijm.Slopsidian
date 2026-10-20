import { markdownLanguage } from "@codemirror/lang-markdown";
import type { SyntaxNode } from "@lezer/common";
import { markdownParseSource } from "./markdown";

export type TableAlignment = "left" | "center" | "right" | null;
export interface TableCellSource { readonly from: number; readonly to: number; readonly raw: string; readonly text: string }
export interface TableRowSource {
  readonly from: number; readonly to: number; readonly prefix: string; readonly ending: string;
  readonly leadingPipe: boolean; readonly trailingPipe: boolean; readonly before: string; readonly after: string; readonly cells: readonly TableCellSource[];
}
/** String offsets index the unchanged physical source, including CRLF and container prefixes. */
export interface TableSource {
  readonly source: string; readonly from: number; readonly to: number; readonly line: number;
  readonly ownerFrom: number; readonly ownerTo: number; readonly ownerLine: number; readonly ownerKind: string;
  readonly rows: readonly TableRowSource[]; readonly delimiter: TableRowSource; readonly alignments: readonly TableAlignment[];
  readonly columns: number; readonly ending: string;
}
export type TableAction =
  | { readonly kind: "cell"; readonly row: number; readonly col: number; readonly text: string }
  | { readonly kind: "align"; readonly columns: readonly number[]; readonly alignment: TableAlignment }
  | { readonly kind: "insert-row"; readonly index: number; readonly col: number; readonly duplicate?: boolean }
  | { readonly kind: "delete-row"; readonly index: number; readonly col: number }
  | { readonly kind: "move-row"; readonly index: number; readonly destination: number; readonly col: number }
  | { readonly kind: "insert-column"; readonly index: number; readonly row: number; readonly duplicate?: boolean; readonly alignment?: TableAlignment }
  | { readonly kind: "delete-column"; readonly index: number; readonly row: number }
  | { readonly kind: "move-column"; readonly index: number; readonly destination: number; readonly row: number }
  | { readonly kind: "sort"; readonly col: number; readonly row: number; readonly descending: boolean; readonly keys: readonly string[] };
export interface TablePlan {
  readonly expected: string; readonly from: number; readonly to: number; readonly insert: string; readonly result: string;
  readonly row: number; readonly col: number; readonly deleted: boolean;
}
const sourceCache = new Map<string, readonly TableSource[]>();

function physicalLines(source: string): { from: number; to: number; ending: string }[] {
  const result: { from: number; to: number; ending: string }[] = [];
  let from = 0;
  for (const match of source.matchAll(/\r\n|\n|\r/g)) {
    result.push({ from, to: match.index, ending: match[0] }); from = match.index + match[0].length;
  }
  result.push({ from, to: source.length, ending: "" }); return result;
}
function lineIndex(lines: readonly { from: number }[], offset: number): number {
  let low = 0, high = lines.length;
  while (low + 1 < high) { const middle = (low + high) >>> 1; if (lines[middle].from <= offset) { low = middle; } else { high = middle; } }
  return low;
}
function splitRow(source: string, from: number, to: number, prefix: string, ending: string): TableRowSource {
  const raw = source.slice(from, to), pipes: number[] = [];
  for (let index = 0, slashes = 0; index < raw.length; index++) {
    const char = raw[index];
    if (char === "|" && slashes % 2 === 0) { pipes.push(index); }
    slashes = char === "\\" ? slashes + 1 : 0;
  }
  const leadingPipe = pipes.length > 0 && !raw.slice(0, pipes[0]).trim();
  const trailingPipe = pipes.length > 0 && !raw.slice(pipes[pipes.length - 1] + 1).trim();
  const boundaries = [-1, ...pipes, raw.length];
  const cells: TableCellSource[] = [];
  for (let index = leadingPipe ? 1 : 0, stop = boundaries.length - 1 - (trailingPipe ? 1 : 0); index < stop; index++) {
    const start = boundaries[index] + 1, end = boundaries[index + 1], value = raw.slice(start, end);
    cells.push({ from: from + start, to: from + end, raw: value, text: value.trim() });
  }
  return { from, to, prefix, ending, leadingPipe, trailingPipe, before: leadingPipe ? raw.slice(0, pipes[0]) : "", after: trailingPipe ? raw.slice(pipes[pipes.length - 1] + 1) : "", cells };
}
function align(cell: TableCellSource): TableAlignment {
  return /^:.*:$/.test(cell.text) ? "center" : cell.text.endsWith(":") ? "right" : cell.text.startsWith(":") ? "left" : null;
}

/** The parser remains authoritative: pipes inside code and links also need escaping in a GFM table. */
export function tableSources(source: string): readonly TableSource[] {
  const cached = sourceCache.get(source); if (cached) { sourceCache.delete(source); sourceCache.set(source, cached); return cached; }
  const lines = physicalLines(source), opening = /^\uFEFF?---[ \t]*\r?\n/.exec(source);
  const closing = /^---[ \t]*(?:\r?\n|$)/gm; closing.lastIndex = opening?.[0].length ?? 0;
  const end = opening ? closing.exec(source) : null, headerEnd = opening ? end ? end.index + end[0].length : source.length : 0;
  let parse = markdownParseSource(source.slice(0, headerEnd).replace(/[^\r\n]/g, " ") + source.slice(headerEnd));
  // Same-width optional trailing pipe spelling fixes the GFM delimiter+spaces
  // parser edge, including its CRLF/quote/list equivalents. Authored bytes stay untouched.
  parse = parse.replace(/[^\n]+/g, line => {
    const body = line.replace(/^(?:[ \t]|>[ \t]?|[-+*][ \t]|\d+[.)][ \t])*/, "");
    if (!/^[|:\- \t]+$/.test(body) || !body.includes("-")) { return line; }
    const end = line.trimEnd().length;
    return end < line.length && line[end - 1] === "|" ? line.slice(0, end - 1) + line.slice(end) + "|" : line;
  });
  const result: TableSource[] = [];
  markdownLanguage.parser.parse(parse).iterate({ enter(ref) {
    if (ref.name !== "Table") { return; }
    const node = ref.node, head = node.getChild("TableHeader"), separator = node.getChild("TableDelimiter");
    if (!head || !separator) { return false; }
    const line = lineIndex(lines, head.from), last = lineIndex(lines, Math.max(node.from, node.to - 1));
    const rowFor = (part: SyntaxNode): TableRowSource => {
      const physical = lines[lineIndex(lines, part.from)];
      return splitRow(source, part.from, physical.to, source.slice(physical.from, part.from), physical.ending);
    };
    const rows = [head, ...node.getChildren("TableRow")].map(rowFor), delimiter = rowFor(separator);
    if (!rows[0].cells.length || delimiter.cells.length !== rows[0].cells.length || delimiter.cells.some(cell => !/^:?-+:?$/.test(cell.text))) { return false; }
    let owner = node;
    while (owner.parent && owner.parent.name !== "Document") { owner = owner.parent; }
    const ownerLine = lineIndex(lines, owner.from), columns = Math.max(delimiter.cells.length, ...rows.map(row => row.cells.length));
    const alignments = Array.from({ length: columns }, (_, index) => delimiter.cells[index] ? align(delimiter.cells[index]) : null);
    result.push({ source, from: lines[line].from, to: lines[last].to, line, ownerFrom: lines[ownerLine].from, ownerTo: owner.to,
      ownerLine, ownerKind: owner.name, rows, delimiter, columns, alignments, ending: lines[line].ending || (source.includes("\r\n") ? "\r\n" : "\n") });
    return false;
  } });
  for (const table of result) {
    for (const row of [...table.rows, table.delimiter]) { for (const cell of row.cells) { Object.freeze(cell); } Object.freeze(row.cells); Object.freeze(row); }
    Object.freeze(table.rows); Object.freeze(table.alignments); Object.freeze(table);
  }
  Object.freeze(result); sourceCache.set(source, result);
  while (sourceCache.size > 4) { sourceCache.delete(sourceCache.keys().next().value!); }
  return result;
}

/** Native cell projection: one escaped pipe is decoded; <br> outside code becomes a cell line break. */
export function tableCellText(source: string): string {
  const code = [...source.matchAll(/(`+)[^`]+\1/g)];
  return source.replace(/(\\+\||<br>)/gi, (match: string, _capture: string, offset: number) => {
    if (match.toLowerCase() === "<br>") { return code.some(span => span.index! < offset && span.index! + span[0].length > offset + match.length) ? match : "\n"; }
    return (match.length - 1) % 2 === 0 ? match : match.slice(0, -2) + "|";
  });
}
/** Native sanitizer escapes structural pipes and stores cell line breaks as <br>. */
export function tableCellSource(text: string): string {
  return text.replace(/(\r?\n|\\*\|)/g, match => {
    if (match.endsWith("|")) { return (match.length - 1) % 2 ? match : match.slice(0, -1) + "\\|"; }
    return "<br>";
  });
}
function padded(raw: string, text: string): string {
  const lead = /^\s*/.exec(raw)![0], tail = /\s*$/.exec(raw)![0];
  return lead + text + (lead.length === raw.length ? "" : tail);
}
function rowText(row: TableRowSource, cells: readonly string[]): string {
  return row.before + (row.leadingPipe ? "|" : "") + cells.join("|") + (row.trailingPipe ? "|" : "") + row.after;
}
function move<T>(items: T[], from: number, to: number): void { const [item] = items.splice(from, 1); items.splice(to, 0, item); }
const indexValid = (index: number, length: number): boolean => Number.isInteger(index) && index >= 0 && index < length;

/** One exact source transaction. Unsupported or stale plans fail before a caller can write. */
export function planTableAction(table: TableSource, action: TableAction): TablePlan | null {
  if (!table) { return null; }
  const verified = tableSources(table.source).find(candidate => candidate.from === table.from && candidate.to === table.to);
  if (!verified || verified.columns !== table.columns) { return null; } table = verified;
  const rows = table.rows.map(row => Array.from({ length: table.columns }, (_, index) => row.cells[index]?.raw ?? " "));
  const styles = [...table.rows], tokens = Array.from({ length: table.columns }, (_, index) => table.delimiter.cells[index]?.raw ?? " --- ");
  let row = 0, col = 0, deleted = false, insert: string | undefined;
  const cell = (r: number, c: number): boolean => indexValid(r, rows.length) && indexValid(c, table.columns);
  switch (action.kind) {
    case "cell": {
      if (!cell(action.row, action.col) || typeof action.text !== "string") { return null; }
      row = action.row; col = action.col;
      const original = table.rows[row].cells[col];
      if (action.text === tableCellText(original?.text ?? "")) { return null; }
      const text = tableCellSource(action.text), values = table.rows[row].cells.map(value => value.raw);
      while (values.length <= col) { values.push(" "); }
      values[col] = original ? padded(original.raw, text) : " " + text + " ";
      const target = table.rows[row];
      // A cell edit does not reformat adjacent columns, authored overflow cells,
      // container prefixes, the delimiter or any other physical source line.
      const replacement = rowText(target, values);
      insert = table.source.slice(table.from, target.from) + replacement + table.source.slice(target.to, table.to);
      break;
    }
    case "align": {
      if (!action.columns.length || ![null, "left", "center", "right"].includes(action.alignment) || action.columns.some(index => !indexValid(index, table.columns))) { return null; }
      for (const index of action.columns) {
        const text = tokens[index].trim().replace(/^:|:$/g, "") || "---";
        tokens[index] = padded(tokens[index], (action.alignment === "left" || action.alignment === "center" ? ":" : "") + text + (action.alignment === "right" || action.alignment === "center" ? ":" : ""));
      }
      if (table.delimiter.cells.length === table.columns) {
        const target = table.delimiter;
        insert = table.source.slice(table.from, target.from) + rowText(target, tokens) + table.source.slice(target.to, table.to);
      }
      break;
    }
    case "insert-row": {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index > rows.length || action.duplicate && action.index === rows.length || !indexValid(action.col, table.columns)) { return null; }
      const template = styles[Math.min(action.index, styles.length - 1)];
      rows.splice(action.index, 0, action.duplicate ? [...rows[action.index]] : tokens.map(() => "  "));
      styles.splice(action.index, 0, template); row = action.index + (action.duplicate ? 1 : 0); col = action.col; break;
    }
    case "delete-row": {
      if (!cell(action.index, action.col)) { return null; }
      rows.splice(action.index, 1); styles.splice(action.index, 1); row = Math.max(0, action.index - 1); col = action.col; deleted = !rows.length; break;
    }
    case "move-row": {
      if (!cell(action.index, action.col) || !indexValid(action.destination, rows.length) || action.index === action.destination) { return null; }
      move(rows, action.index, action.destination); move(styles, action.index, action.destination); row = action.destination; col = action.col; break;
    }
    case "insert-column": {
      if (!Number.isInteger(action.index) || action.index < 0 || action.index > table.columns || action.duplicate && action.index === table.columns || !indexValid(action.row, rows.length)) { return null; }
      const inherited = tokens[Math.min(action.index, tokens.length - 1)];
      const alignment = action.alignment === undefined ? table.alignments[Math.min(action.index, table.alignments.length - 1)] : action.alignment;
      const dashes = inherited.trim().replace(/^:|:$/g, "") || "---";
      tokens.splice(action.index, 0, padded(inherited, (alignment === "left" || alignment === "center" ? ":" : "") + dashes + (alignment === "right" || alignment === "center" ? ":" : "")));
      for (const values of rows) { values.splice(action.index, 0, action.duplicate ? values[action.index] : "  "); }
      row = action.row; col = action.index + (action.duplicate ? 1 : 0); break;
    }
    case "delete-column": {
      if (!cell(action.row, action.index)) { return null; }
      tokens.splice(action.index, 1); for (const values of rows) { values.splice(action.index, 1); }
      row = action.row; col = Math.max(0, action.index - 1); deleted = !tokens.length; break;
    }
    case "move-column": {
      if (!cell(action.row, action.index) || !indexValid(action.destination, table.columns) || action.index === action.destination) { return null; }
      move(tokens, action.index, action.destination); for (const values of rows) { move(values, action.index, action.destination); }
      row = action.row; col = action.destination; break;
    }
    case "sort": {
      if (!cell(action.row, action.col) || action.keys.length !== rows.length || action.keys.some(key => typeof key !== "string")) { return null; }
      const sorted = rows.slice(1).map((values, index) => ({ values, style: styles[index + 1], key: action.keys[index + 1], index }));
      sorted.sort((a, b) => (action.descending ? -1 : 1) * a.key.localeCompare(b.key, undefined, { numeric: true, sensitivity: "base" }) || a.index - b.index);
      rows.splice(1, rows.length - 1, ...sorted.map(item => item.values)); styles.splice(1, styles.length - 1, ...sorted.map(item => item.style)); row = action.row; col = action.col; break;
    }
  }
  if (insert === undefined) {
    const values: string[] = [];
    for (let index = 0; index < rows.length; index++) {
      const style = styles[index], prefix = index === 0 ? table.rows[0].prefix : table.delimiter.prefix;
      values.push(prefix + rowText(style, rows[index]));
      if (index === 0) { values.push(table.delimiter.prefix + rowText(table.delimiter, tokens)); }
    }
    const physical = [table.rows[0], table.delimiter, ...table.rows.slice(1)];
    insert = deleted ? "" : values.map((value, index) => value + (index === values.length - 1 ? "" : physical[index]?.ending || table.ending)).join("");
  }
  if (insert === table.source.slice(table.from, table.to)) { return null; }
  const result = table.source.slice(0, table.from) + insert + table.source.slice(table.to);
  return { expected: table.source, from: table.from, to: table.to, insert, result, row, col, deleted };
}

/** Only the render projection is widened: authored ragged/overflow source remains byte exact. */
export function tableRenderSource(source: string): string {
  const changes: { from: number; to: number; insert: string }[] = [];
  for (const table of tableSources(source)) {
    for (const row of [table.rows[0], table.delimiter]) {
      if (row.cells.length >= table.columns) { continue; }
      const values = row.cells.map(cell => cell.raw);
      while (values.length < table.columns) { values.push(row === table.delimiter ? " --- " : "  "); }
      changes.push({ from: row.from, to: row.to, insert: rowText(row, values) });
    }
  }
  for (const change of changes.sort((a, b) => b.from - a.from)) { source = source.slice(0, change.from) + change.insert + source.slice(change.to); }
  return source;
}
