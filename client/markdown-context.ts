import { markdownLanguage } from "@codemirror/lang-markdown";
import type { SyntaxNode } from "@lezer/common";
import type { MarkdownConfig, MarkdownParser } from "@lezer/markdown";
import { isEscaped, markdownParseSource, parseMarkdown, type SourceRange } from "./markdown";
import { parseLinktext, type LinkTarget } from "./links";

export interface MarkdownContextToken {
  type: "internal-link" | "external-link" | "external-ref-link" | "tag" | "footref" | "blockid";
  text: string;
  from: number;
  to: number;
  editFrom: number;
  editTo: number;
  wiki?: boolean;
  href?: string;
  target?: LinkTarget;
  footnote?: { from: number; to: number };
}

// Wiki atoms belong to the inline grammar, so code/HTML and escaped openers
// cannot become links merely because their bytes happen to contain brackets.
const wikiGrammar: MarkdownConfig = {
  defineNodes: ["ContextWikiLink"],
  parseInline: [{ name: "ContextWikiLink", before: "Link", parse(context, next, from) {
    const body = from + (next === 33 ? 3 : 2);
    if (next !== 91 && next !== 33 || context.slice(from, body) !== (next === 33 ? "![[" : "[[")) { return -1; }
    for (let cursor = body; cursor < context.end; cursor++) {
      const character = context.char(cursor);
      if (character === 10 || character === 13) { return -1; }
      if (character === 92 && cursor + 1 < context.end && context.char(cursor + 1) !== 10 && context.char(cursor + 1) !== 13) { cursor++; continue; }
      if (character === 93) {
        return context.char(cursor + 1) === 93 && context.slice(body, cursor).trim()
          ? context.addElement(context.elt("ContextWikiLink", from, cursor + 2)) : -1;
      }
    }
    return -1;
  } }],
};
const contextParser = (markdownLanguage.parser as MarkdownParser).configure(wikiGrammar);
const protocol = /^[a-z][a-z\d+.-]*:/i;
const plainEscape = /\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g;

function markdownValue(value: string): string {
  return value.replace(/^<([\s\S]*)>$/, "$1").replace(plainEscape, "$1")
    .replace(/&(?:amp|quot|apos|lt|gt);|&#(?:x[\da-f]+|\d+);/gi, entity => {
      const named: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">" };
      if (Object.hasOwn(named, entity.toLowerCase())) { return named[entity.toLowerCase()]; }
      const number = entity.slice(2, -1), code = Number.parseInt(number[0].toLowerCase() === "x" ? number.slice(1) : number, number[0].toLowerCase() === "x" ? 16 : 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "\uFFFD";
    });
}
function referenceKey(value: string): string {
  return markdownValue(value).trim().replace(/\s+/g, " ").toUpperCase().toLowerCase();
}
function normalizeHref(value: string): string | null {
  // The selected native QC helper first uses URL, then URI normalization. A
  // relative reference stays relative; this pure model never chooses a base.
  try { return new URL(value).toString(); } catch { /* Relative definition. */ }
  try { return encodeURI(decodeURI(value)); } catch { return null; }
}
function inside(ranges: readonly SourceRange[], offset: number): boolean {
  let low = 0, high = ranges.length;
  while (low < high) { const middle = (low + high) >>> 1; if (ranges[middle].from <= offset) { low = middle + 1; } else { high = middle; } }
  return low > 0 && offset < ranges[low - 1].to;
}
function merged(ranges: readonly SourceRange[]): SourceRange[] {
  const result: SourceRange[] = [];
  for (const range of [...ranges].sort((a, b) => a.from - b.from || b.to - a.to)) {
    const previous = result.at(-1);
    if (previous && range.from <= previous.to) { previous.to = Math.max(previous.to, range.to); }
    else { result.push({ ...range }); }
  }
  return result;
}

function contextTokens(text: string): MarkdownContextToken[] {
  let cache = parseMarkdown(text);
  const parseTree = (view: string) => {
    const headerEnd = cache.frontmatterPosition?.end.offset ?? 0;
    const source = markdownParseSource(headerEnd ? view.slice(0, headerEnd).replace(/[^\r\n]/g, " ") + view.slice(headerEnd) : view);
    const tree = contextParser.parse(source), links: SyntaxNode[] = [], definitions: SyntaxNode[] = [], wikis: SyntaxNode[] = [], urls: SyntaxNode[] = [], destinations: SourceRange[] = [], literalProtection: SourceRange[] = headerEnd ? [{ from: 0, to: headerEnd }] : [];
    tree.iterate({ enter(node) {
      if (["FencedCode", "CodeBlock", "InlineCode", "HTMLTag"].includes(node.name)) { literalProtection.push({ from: node.from, to: node.to }); }
      if (["FencedCode", "CodeBlock", "InlineCode", "HTMLBlock", "HTMLTag", "CommentBlock"].includes(node.name)) { return false; }
      if (node.name === "ContextWikiLink") { wikis.push(node.node); return false; }
      if (node.name === "Link" || node.name === "Image" || node.name === "Autolink") { links.push(node.node); }
      if (node.name === "LinkReference") { definitions.push(node.node); }
      if (node.name === "URL") { urls.push(node.node); }
      if (node.name === "URL" || node.name === "LinkTitle") { destinations.push({ from: node.from, to: node.to }); }
    } });
    return { links, definitions, wikis, urls, destinations, literalProtection };
  };
  let { links, definitions, wikis, urls, destinations, literalProtection } = parseTree(text);
  // The shared metadata scanner also recognizes HTML comments. An opener in a
  // real grammar-owned code literal/HTML attribute must not hide later text.
  const protectedParts: string[] = []; let protectedEnd = 0;
  for (const range of merged(literalProtection)) { protectedParts.push(text.slice(protectedEnd, range.from), text.slice(range.from, range.to).replace(/<!--/g, "    ")); protectedEnd = range.to; }
  protectedParts.push(text.slice(protectedEnd)); const cacheView = protectedParts.join("");
  if (cacheView !== text) { cache = parseMarkdown(cacheView); }
  const atoms = merged([...wikis, ...destinations].map(node => ({ from: node.from, to: node.to })));
  const comments: SourceRange[] = [];
  let comment = -1;
  for (const match of text.matchAll(/%%/g)) {
    if (isEscaped(text, match.index)) { continue; }
    if (comment >= 0) { comments.push({ from: comment, to: match.index + 2 }); comment = -1; }
    else if (!inside(cache.ignored, match.index) && !inside(atoms, match.index)) { comment = match.index; }
  }
  if (comment >= 0) { comments.push({ from: comment, to: text.length }); }
  if (comments.length) {
    // Comment text cannot open a code/math/HTML state that survives its closing
    // marker. Reparse an equal-width masked view; every range still owns the
    // original UTF-16 bytes and no parsed value is taken from a hidden comment.
    const parts: string[] = []; let previous = 0;
    // Whitespace would turn a long leading comment into false indented code.
    for (const range of comments) { parts.push(cacheView.slice(previous, range.from), cacheView.slice(range.from, range.to).replace(/[^\r\n]/g, "\ufffc")); previous = range.to; }
    parts.push(cacheView.slice(previous)); const view = parts.join("");
    cache = parseMarkdown(view);
    ({ links, definitions, wikis, urls, destinations } = parseTree(view));
  }
  const blocked = merged([...cache.ignored, ...comments]), definitionsByLabel = new Map<string, { value: string }>();
  // CommonMark/native cache order is first matching reference definition. Do
  // not reuse cache.links.targetPosition: for a reference it owns another row.
  for (const node of definitions) {
    if (inside(blocked, node.from)) { continue; }
    const label = node.getChild("LinkLabel"), url = node.getChild("URL");
    if (!label || !url || /^\[\^/.test(text.slice(label.from, label.to))) { continue; }
    const key = referenceKey(text.slice(label.from + 1, label.to - 1));
    if (!definitionsByLabel.has(key)) { definitionsByLabel.set(key, { value: markdownValue(text.slice(url.from, url.to)) }); }
  }
  const result: MarkdownContextToken[] = [], handledUrls = new Set<number>();
  const addUrl = (owner: SourceRange, url: SyntaxNode, bare: boolean): void => {
    if (inside(blocked, owner.from)) { return; }
    let editFrom = url.from, editTo = url.to;
    if (text[editFrom] === "<" && text[editTo - 1] === ">") { editFrom++; editTo--; }
    let value = markdownValue(text.slice(editFrom, editTo));
    if (!value) { return; }
    const base = { from: owner.from, to: owner.to, editFrom, editTo };
    if (!bare && (value.startsWith("./") || value.startsWith("../") || !value.includes(":"))) {
      let target: LinkTarget;
      try { target = parseLinktext(value, true); value = decodeURI(value).replace(/[\u00a0\u202f]/g, " ").trim(); } catch { return; }
      // Resolve original encoded source independently of native text display:
      // encoded #, ?, and % must not be interpreted or decoded a second time.
      result.push({ ...base, type: "internal-link", text: value, wiki: false, target });
    } else {
      if (bare && !protocol.test(value)) { value = value.includes("@") ? "mailto:" + value : "https://" + value; }
      const href = normalizeHref(value);
      if (href !== null) { result.push({ ...base, type: "external-link", text: href, href }); }
    }
  };
  const wikiByStart = new Map([...cache.links, ...cache.embeds].filter(link => link.kind === "wiki").map(link => [link.position.start.offset, link]));
  for (const node of wikis) {
    if (inside(blocked, node.from)) { continue; }
    const editFrom = node.from + (text[node.from] === "!" ? 3 : 2), editTo = node.to - 2, body = text.slice(editFrom, editTo);
    let separator = body.indexOf("|");
    // Native table spelling [[Note\|alias]] still edits the complete body and
    // treats the escaped separator as the alias boundary.
    if (separator > 0 && body[separator - 1] === "\\") { separator--; }
    const cached = wikiByStart.get(node.from);
    const value = (separator < 0 ? cached?.link ?? body : body.slice(0, separator)).trim();
    if (value) { result.push({ type: "internal-link", text: value, from: node.from, to: node.to, editFrom, editTo, wiki: true, target: parseLinktext(value, false) }); }
  }
  for (const node of links) {
    if (inside(blocked, node.from)) { continue; }
    const url = node.getChild("URL");
    if (url) { handledUrls.add(url.from); addUrl(node, url, node.name === "Autolink"); continue; }
    const raw = text.slice(node.from, node.to);
    if (/^!?\[\^/.test(raw)) { continue; }
    const label = node.getChild("LinkLabel"), marks = node.getChildren("LinkMark");
    const explicit = label ? text.slice(label.from + 1, label.to - 1) : "";
    const labelText = explicit.trim() ? explicit : marks.length >= 2 ? text.slice(marks[0].to, marks[1].from) : "", key = referenceKey(labelText);
    const definition = definitionsByLabel.get(key), href = definition && normalizeHref(definition.value);
    if (href !== undefined && href !== null && definition) {
      // References deliberately have no separate editable destination. The
      // external-ref type suppresses Edit; both ranges retain the clicked row.
      result.push({ type: "external-ref-link", text: labelText, href, from: node.from, to: node.to, editFrom: node.from, editTo: node.to });
    }
  }
  for (const node of urls) { if (!handledUrls.has(node.from)) { addUrl(node, node, node.parent?.name !== "LinkReference"); } }
  const linkOwners = merged(result.map(token => ({ from: token.from, to: token.to })));
  for (const tag of cache.tags) {
    const from = tag.position.start.offset, to = tag.position.end.offset;
    if (!inside(blocked, from) && !inside(linkOwners, from)) { result.push({ type: "tag", text: tag.tag, from, to, editFrom: from + 1, editTo: to }); }
  }
  const inlineNotes = merged(cache.footnotes.filter(note => note.inline).map(note => ({ from: note.position.start.offset, to: note.position.end.offset })));
  const footnotesById = new Map<string, { from: number; to: number }>();
  for (const note of cache.footnotes) {
    const id = note.id.toLowerCase();
    if (!note.inline && !inside(blocked, note.position.start.offset) && !footnotesById.has(id)) { footnotesById.set(id, { from: note.position.start.offset, to: note.position.end.offset }); }
  }
  for (const ref of cache.footnoteRefs) {
    const from = ref.position.start.offset, to = ref.position.end.offset;
    if (inside(blocked, from) || inside(linkOwners, from) || inside(inlineNotes, from)) { continue; }
    const id = ref.id.toLowerCase(), definition = footnotesById.get(id);
    result.push({ type: "footref", text: id, from, to, editFrom: from, editTo: to, ...(definition ? { footnote: { ...definition } } : {}) });
  }
  // cache.blocks intentionally indexes by ID and retains only one duplicate.
  // Recognize every marker with the same line grammar and parser exclusions.
  for (const match of text.matchAll(/(?:^|[ \t])\^([A-Za-z0-9-]+)[ \t]*\r?$/gm)) {
    const from = match.index + match[0].indexOf("^"), to = from + match[1].length + 1;
    if (!isEscaped(text, from) && !inside(blocked, from) && !inside(linkOwners, from)) { result.push({ type: "blockid", text: text.slice(from, to), from, to, editFrom: from, editTo: to }); }
  }
  return result.sort((left, right) => left.from - right.from || left.to - right.to);
}

let previousText: string | null = null;
let previousTokens: MarkdownContextToken[] = [];

/** Raw UTF-16 offsets; to/editTo are exclusive source spans, with native left-biased pointer endpoints. */
export function markdownContextAt(text: string, offset: number): MarkdownContextToken | null {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > text.length) { return null; }
  if (text !== previousText) { previousTokens = contextTokens(text); previousText = text; }
  const token = previousTokens.find(value => value.from <= offset && offset <= value.to);
  return token ? { ...token, ...(token.footnote ? { footnote: { ...token.footnote } } : {}), ...(token.target ? { target: { ...token.target } } : {}) } : null;
}
