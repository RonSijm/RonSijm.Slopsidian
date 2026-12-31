import type { Tree } from "@lezer/common";

export const MAX_CALLOUT_SOURCE = 1_048_576;
export const MAX_CALLOUTS = 512;
export interface CalloutHeader { type: string; metadata: string | undefined; fold: string; length: number }

/** Only a genuine first-line quote paragraph may use this marker grammar. */
export function parseCalloutHeader(source: string): CalloutHeader | null {
  const first = source.split(/\r\n|\n|\r/, 1)[0] ?? "";
  const match = /^\[!([^\]]+)\]([+\-]?)(?:\s|$)/.exec(first);
  if (!match) { return null; }
  const pipe = match[1].indexOf("|"), name = pipe < 0 ? match[1] : match[1].slice(0, pipe);
  return { type: name.trim().toLowerCase().replace(/\s+/g, "-"), metadata: pipe < 0 ? undefined : match[1].slice(pipe + 1), fold: match[2], length: match[0].length };
}

/** Every offset addresses unchanged physical UTF-16 source, including container prefixes. */
export interface CalloutSource extends CalloutHeader {
  readonly from: number; readonly to: number; readonly line: number;
  readonly headerFrom: number; readonly headerTo: number; readonly markerFrom: number;
  readonly ownerFrom: number; readonly ownerTo: number; readonly ownerLine: number; readonly ownerKind: string;
  readonly renderFrom: number; readonly renderTo: number; readonly renderKind: string;
}
const cache = new WeakMap<Tree, { source: string; entries: readonly CalloutSource[] }>();

/** Read an already owned complete parse; this projection never starts or forces parsing. */
export function calloutSources(source: string, tree: Tree | null): readonly CalloutSource[] {
  if (!tree || tree.length !== source.length || tree.topNode.name !== "Document" || source.length > MAX_CALLOUT_SOURCE) { return []; }
  const existing = cache.get(tree);
  if (existing?.source === source) { return existing.entries; }
  const starts = [0];
  for (const match of source.matchAll(/\r\n|\n|\r/g)) { starts.push(match.index! + match[0].length); }
  const lineAt = (offset: number): number => {
    let low = 0, high = starts.length;
    while (low < high) { const mid = (low + high) >>> 1; if (starts[mid] <= offset) { low = mid + 1; } else { high = mid; } }
    return Math.max(0, low - 1);
  };
  const endAt = (line: number): number => {
    let to = starts[line + 1] ?? source.length;
    if (source[to - 1] === "\n") { to--; }
    if (source[to - 1] === "\r") { to--; }
    return to;
  };
  const entries: CalloutSource[] = [];
  tree.iterate({ enter(ref) {
    if (["Frontmatter", "FencedCode", "CodeBlock", "InlineCode", "HTMLBlock"].includes(ref.name)) { return false; }
    if (ref.name !== "Blockquote") { return; }
    const node = ref.node, paragraph = node.getChild("Paragraph"), line = lineAt(node.from);
    if (!paragraph || lineAt(paragraph.from) !== line) { return; }
    const headerTo = endAt(line), header = parseCalloutHeader(source.slice(paragraph.from, headerTo));
    if (!header) { return; }
    let owner = node, item = null;
    while (owner.parent && owner.parent.name !== "Document") { if (owner.parent.name === "ListItem") { item = owner.parent; } owner = owner.parent; }
    if (!["Blockquote", "BulletList", "OrderedList"].includes(owner.name)) { return; }
    const ownerLine = lineAt(owner.from), render = item ?? owner;
    entries.push(Object.freeze({ ...header, from: node.from, to: node.to, line, headerFrom: starts[line], headerTo, markerFrom: paragraph.from,
      ownerFrom: starts[ownerLine], ownerTo: owner.to, ownerLine, ownerKind: owner.name,
      renderFrom: starts[lineAt(render.from)], renderTo: render.to, renderKind: render.name }));
  } });
  const result = Object.freeze(entries.length <= MAX_CALLOUTS ? entries : []);
  cache.set(tree, { source, entries: result });
  return result;
}
