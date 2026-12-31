import { markdownLanguage } from "@codemirror/lang-markdown";
import type { Tree } from "@lezer/common";
import { isAlias, isMap, isNode, isScalar, isSeq, parseDocument, visit, type Document, type YAMLMap } from "yaml";

// --- Math delimiter rules (also re-exported by math-syntax.ts) ---
// Dependency-free math delimiter rules shared by Reading (Marked tokens) and
// Live Preview (document scanning), so both surfaces classify the same bytes.
export const MAX_MATH_SOURCE = 20_000;
export const MAX_MATH_PER_VIEW = 500;

export interface MathMatch { raw: string; tex: string; display: boolean; block: boolean }
export interface MathSpan extends MathMatch { from: number; to: number }

const displayPattern = /\$\$(?!\$)((?:\\[\s\S]|(?!\$\$)[^\\\n])+?)\$\$/y;
const inlinePattern = /\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/y;
const openerPattern = / {0,3}\$\$/y;
const closerPattern = /\$\$[ \t]*(?=\r?\n|$)/g;
const blankPattern = /\r?\n[ \t]*\r?\n/g;

function allMatches(pattern: RegExp, text: string, from = 0): { index: number; end: number }[] {
  const result: { index: number; end: number }[] = [];
  pattern.lastIndex = from;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) { result.push({ index: match.index, end: match.index + match[0].length }); }
  return result;
}

function firstAtLeast(items: readonly { index: number }[], position: number): { index: number; end: number } | undefined {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (items[middle].index < position) { low = middle + 1; } else { high = middle; }
  }
  return items[low] as { index: number; end: number } | undefined;
}

/** Matches `$$ ... $$` that starts a line and ends its last line. `src` starts at a line start. Linear in the block length. */
export function matchBlockMath(src: string, offset = 0): MathMatch | null {
  openerPattern.lastIndex = offset;
  const opener = openerPattern.exec(src);
  if (!opener) { return null; }
  const bodyStart = offset + opener[0].length;
  closerPattern.lastIndex = bodyStart;
  const closer = closerPattern.exec(src);
  if (!closer) { return null; }
  blankPattern.lastIndex = bodyStart;
  const blank = blankPattern.exec(src);
  if (blank && blank.index < closer.index) { return null; }
  const tex = src.slice(bodyStart, closer.index).trim();
  return tex ? { raw: src.slice(offset, closer.index + closer[0].length), tex, display: true, block: true } : null;
}

/** Matches `$$x$$` or `$x$` at the start of `src`; `src` starts at a `$`. */
export function matchInlineMath(src: string, offset = 0): MathMatch | null {
  displayPattern.lastIndex = offset;
  const display = displayPattern.exec(src);
  if (display && display[1].trim() && !display[1].includes("`")) { return { raw: display[0], tex: display[1].trim(), display: true, block: false }; }
  inlinePattern.lastIndex = offset;
  const inline = inlinePattern.exec(src);
  if (inline && !inline[1].includes("`")) { return { raw: inline[0], tex: inline[1], display: false, block: false }; }
  return null;
}

/**
 * Finds math in `text` in time linear in its length. Math may not overlap `excluded` ranges (code, frontmatter,
 * widgets) or partially overlap an `atom` (a wiki link or embed, which keeps precedence); atoms wholly inside
 * math are suppressed with it. Offsets always refer to the unmodified text.
 */
export function scanMath(text: string, excluded: readonly SourceRange[] = [], atoms: readonly SourceRange[] = []): MathSpan[] {
  const spans: MathSpan[] = [];
  const blocked = mergeRanges([...excluded]);
  const atomic = [...atoms].sort((left, right) => left.from - right.from);
  const firstEnding = (ranges: readonly SourceRange[], position: number): number => {
    let low = 0;
    let high = ranges.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ranges[middle].to <= position) { low = middle + 1; } else { high = middle; }
    }
    return low;
  };
  const within = (ranges: readonly SourceRange[], index: number): SourceRange | undefined => {
    const range = ranges[firstEnding(ranges, index)];
    return range && range.from <= index ? range : undefined;
  };
  const closers = allMatches(closerPattern, text);
  const blanks = allMatches(blankPattern, text);
  let lineStart = 0;
  let lineEnd = -1;
  let index = 0;
  while (index < text.length) {
    const jump = within(blocked, index) ?? within(atomic, index);
    if (jump) { index = Math.max(jump.to, index + 1); continue; }
    const character = text[index];
    if (character === "\\") { index += 2; continue; }
    if (character !== "$") { index++; continue; }
    if (index > lineEnd) {
      lineStart = text.lastIndexOf("\n", index - 1) + 1;
      const newline = text.indexOf("\n", index);
      lineEnd = newline < 0 ? text.length : newline;
    }
    let match: MathMatch | null = null;
    let start = index;
    if (text[index + 1] === "$" && index - lineStart <= 3 && /^ *$/.test(text.slice(lineStart, index))) {
      const bodyStart = index + 2;
      const closer = firstAtLeast(closers, bodyStart);
      const blank = firstAtLeast(blanks, bodyStart);
      if (closer && !(blank && blank.index < closer.index)) {
        const tex = text.slice(bodyStart, closer.index).trim();
        if (tex) { match = { raw: text.slice(lineStart, closer.end), tex, display: true, block: true }; start = lineStart; }
      }
      if (match && overlaps(blocked, index, start + match.raw.length)) { match = null; start = index; }
    }
    if (!match) { match = matchInlineMath(text, index); }
    if (match) {
      const to = start + match.raw.length;
      let partial = false;
      for (let at = firstEnding(atomic, start); at < atomic.length && atomic[at].from < to; at++) {
        if (!(start <= atomic[at].from && atomic[at].to <= to)) { partial = true; break; }
      }
      if (!overlaps(blocked, start, to) && !partial) {
        spans.push({ ...match, from: start, to });
        index = to;
        continue;
      }
    }
    index += text[index + 1] === "$" ? 2 : 1;
  }
  return spans;
}
export interface SourceRange { from: number; to: number }
export interface Loc { line: number; ch: number; offset: number }
export interface Pos { start: Loc; end: Loc }
export interface HeadingCache { heading: string; level: number; position: Pos }
export interface TagCache { tag: string; position: Pos }
export interface BlockCache { id: string; position: Pos; idPosition: Pos }
export interface LinkCache {
  link: string;
  original: string;
  displayText?: string;
  position: Pos;
  targetPosition?: Pos;
  kind: "wiki" | "markdown" | "reference" | "frontmatter";
  propertyPath?: (string | number)[];
}
export interface FootnoteReference { id: string; position: Pos }
export interface FootnoteDefinition { id: string; content: string; position: Pos; labelPosition: Pos; inline?: boolean }
export interface CachedMetadata {
  headings: HeadingCache[];
  links: LinkCache[];
  embeds: LinkCache[];
  tags: TagCache[];
  blocks: Record<string, BlockCache>;
  frontmatter?: Record<string, unknown>;
  frontmatterPosition?: Pos;
  frontmatterLinks: LinkCache[];
  footnotes: FootnoteDefinition[];
  footnoteRefs: FootnoteReference[];
  sections: { type: string; position: Pos }[];
  listItems: { position: Pos; parent: number; task?: string }[];
  ignored: SourceRange[];
  /** Ignored ranges before math spans were added; math is scanned against these. */
  literal: SourceRange[];
  math: SourceRange[];
  errors: string[];
}

interface Frontmatter {
  from: number;
  to: number;
  bodyFrom: number;
  bodyTo: number;
  doc: Document.Parsed;
  error?: string;
}

// Fixed BMP character catalog retained from the Obsidian 1.15.1 UI worker.
// A modern Unicode property would silently admit characters its legacy catalog excludes.
const legacyGroupedRanges: readonly (readonly [number, number])[] = [
  [0x27,0x27], [0x2d,0x2d], [0x41,0x5a], [0x61,0x7a], [0xaa,0xaa], [0xb5,0xb5], [0xba,0xba], [0xc0,0xd6], [0xd8,0xf6], [0xf8,0x2c1], [0x2c6,0x2d1], [0x2e0,0x2e4], [0x2ec,0x2ec], [0x2ee,0x2ee], [0x370,0x374], [0x376,0x377], [0x37a,0x37d], [0x37f,0x37f], [0x386,0x386], [0x388,0x38a], [0x38c,0x38c], [0x38e,0x3a1], [0x3a3,0x3f5], [0x3f7,0x481], [0x48a,0x52f], [0x531,0x556], [0x559,0x559], [0x561,0x587], [0x5d0,0x5ea], [0x5f0,0x5f2], [0x620,0x64a], [0x66e,0x66f], [0x671,0x6d3], [0x6d5,0x6d5], [0x6e5,0x6e6], [0x6ee,0x6ef], [0x6fa,0x6fc], [0x6ff,0x6ff], [0x710,0x710], [0x712,0x72f], [0x74d,0x7a5], [0x7b1,0x7b1], [0x7ca,0x7ea], [0x7f4,0x7f5], [0x7fa,0x7fa], [0x800,0x815], [0x81a,0x81a], [0x824,0x824], [0x828,0x828], [0x840,0x858], [0x8a0,0x8b4], [0x904,0x939], [0x93d,0x93d], [0x950,0x950], [0x958,0x961], [0x971,0x980], [0x985,0x98c], [0x98f,0x990], [0x993,0x9a8], [0x9aa,0x9b0], [0x9b2,0x9b2], [0x9b6,0x9b9], [0x9bd,0x9bd], [0x9ce,0x9ce], [0x9dc,0x9dd], [0x9df,0x9e1], [0x9f0,0x9f1], [0xa05,0xa0a], [0xa0f,0xa10], [0xa13,0xa28], [0xa2a,0xa30], [0xa32,0xa33], [0xa35,0xa36], [0xa38,0xa39], [0xa59,0xa5c], [0xa5e,0xa5e], [0xa72,0xa74], [0xa85,0xa8d], [0xa8f,0xa91], [0xa93,0xaa8], [0xaaa,0xab0], [0xab2,0xab3], [0xab5,0xab9], [0xabd,0xabd], [0xad0,0xad0], [0xae0,0xae1], [0xaf9,0xaf9], [0xb05,0xb0c], [0xb0f,0xb10], [0xb13,0xb28], [0xb2a,0xb30], [0xb32,0xb33], [0xb35,0xb39], [0xb3d,0xb3d], [0xb5c,0xb5d], [0xb5f,0xb61], [0xb71,0xb71], [0xb80,0xbff], [0xc05,0xc0c], [0xc0e,0xc10], [0xc12,0xc28], [0xc2a,0xc39], [0xc3d,0xc3d], [0xc58,0xc5a], [0xc60,0xc61], [0xc85,0xc8c], [0xc8e,0xc90], [0xc92,0xca8], [0xcaa,0xcb3], [0xcb5,0xcb9], [0xcbd,0xcbd], [0xcde,0xcde], [0xce0,0xce1], [0xcf1,0xcf2], [0xd05,0xd0c], [0xd0e,0xd10], [0xd12,0xd3a], [0xd3d,0xd3d], [0xd4e,0xd4e], [0xd5f,0xd61], [0xd7a,0xd7f], [0xd85,0xd96], [0xd9a,0xdb1], [0xdb3,0xdbb], [0xdbd,0xdbd], [0xdc0,0xdc6], [0xe01,0xe30], [0xe32,0xe33], [0xe40,0xe46], [0xe81,0xe82], [0xe84,0xe84], [0xe87,0xe88], [0xe8a,0xe8a], [0xe8d,0xe8d], [0xe94,0xe97], [0xe99,0xe9f], [0xea1,0xea3], [0xea5,0xea5], [0xea7,0xea7], [0xeaa,0xeab], [0xead,0xeb0], [0xeb2,0xeb3], [0xebd,0xebd], [0xec0,0xec4], [0xec6,0xec6], [0xedc,0xedf], [0x1000,0x102a], [0x103f,0x103f], [0x1050,0x1055], [0x105a,0x105d], [0x1061,0x1061], [0x1065,0x1066], [0x106e,0x1070], [0x1075,0x1081], [0x108e,0x108e], [0x10a0,0x10c5], [0x10c7,0x10c7], [0x10cd,0x10cd], [0x10d0,0x10fa], [0x10fc,0x1248], [0x124a,0x124d], [0x1250,0x1256], [0x1258,0x1258], [0x125a,0x125d], [0x1260,0x1288], [0x128a,0x128d], [0x1290,0x12b0], [0x12b2,0x12b5], [0x12b8,0x12be], [0x12c0,0x12c0], [0x12c2,0x12c5], [0x12c8,0x12d6], [0x12d8,0x1310], [0x1312,0x1315], [0x1318,0x135a], [0x1380,0x138f], [0x13a0,0x13f5], [0x13f8,0x13fd], [0x1401,0x166c], [0x166f,0x167f], [0x1681,0x169a], [0x16a0,0x16ea], [0x16f1,0x16f8], [0x1700,0x170c], [0x170e,0x1711], [0x1720,0x1731], [0x1740,0x1751], [0x1760,0x176c], [0x176e,0x1770], [0x1780,0x17b3], [0x17d7,0x17d7], [0x17dc,0x17dc], [0x1820,0x1877], [0x1880,0x18a8], [0x18aa,0x18aa], [0x18b0,0x18f5], [0x1900,0x191e], [0x1950,0x196d], [0x1970,0x1974], [0x1980,0x19ab], [0x19b0,0x19c9], [0x1a00,0x1a16], [0x1a20,0x1a54], [0x1aa7,0x1aa7], [0x1b05,0x1b33], [0x1b45,0x1b4b], [0x1b83,0x1ba0], [0x1bae,0x1baf], [0x1bba,0x1be5], [0x1c00,0x1c23], [0x1c4d,0x1c4f], [0x1c5a,0x1c7d], [0x1ce9,0x1cec], [0x1cee,0x1cf1], [0x1cf5,0x1cf6], [0x1d00,0x1dbf], [0x1e00,0x1f15], [0x1f18,0x1f1d], [0x1f20,0x1f45], [0x1f48,0x1f4d], [0x1f50,0x1f57], [0x1f59,0x1f59], [0x1f5b,0x1f5b], [0x1f5d,0x1f5d], [0x1f5f,0x1f7d], [0x1f80,0x1fb4], [0x1fb6,0x1fbc], [0x1fbe,0x1fbe], [0x1fc2,0x1fc4], [0x1fc6,0x1fcc], [0x1fd0,0x1fd3], [0x1fd6,0x1fdb], [0x1fe0,0x1fec], [0x1ff2,0x1ff4], [0x1ff6,0x1ffc], [0x2019,0x2019], [0x2071,0x2071], [0x207f,0x207f], [0x2090,0x209c], [0x2102,0x2102], [0x2107,0x2107], [0x210a,0x2113], [0x2115,0x2115], [0x2119,0x211d], [0x2124,0x2124], [0x2126,0x2126], [0x2128,0x2128], [0x212a,0x212d], [0x212f,0x2139], [0x213c,0x213f], [0x2145,0x2149], [0x214e,0x214e], [0x2183,0x2184], [0x2c00,0x2c2e], [0x2c30,0x2c5e], [0x2c60,0x2ce4], [0x2ceb,0x2cee], [0x2cf2,0x2cf3], [0x2d00,0x2d25], [0x2d27,0x2d27], [0x2d2d,0x2d2d], [0x2d30,0x2d67], [0x2d6f,0x2d6f], [0x2d80,0x2d96], [0x2da0,0x2da6], [0x2da8,0x2dae], [0x2db0,0x2db6], [0x2db8,0x2dbe], [0x2dc0,0x2dc6], [0x2dc8,0x2dce], [0x2dd0,0x2dd6], [0x2dd8,0x2dde], [0x2e2f,0x2e2f], [0x3005,0x3006], [0x3031,0x3035], [0x303b,0x303c], [0x3105,0x312d], [0x3131,0x318e], [0x31a0,0x31ba], [0x31f0,0x31ff], [0x3400,0x4db5], [0xa000,0xa48c], [0xa4d0,0xa4fd], [0xa500,0xa60c], [0xa610,0xa61f], [0xa62a,0xa62b], [0xa640,0xa66e], [0xa67f,0xa69d], [0xa6a0,0xa6e5], [0xa717,0xa71f], [0xa722,0xa788], [0xa78b,0xa7ad], [0xa7b0,0xa7b7], [0xa7f7,0xa801], [0xa803,0xa805], [0xa807,0xa80a], [0xa80c,0xa822], [0xa840,0xa873], [0xa882,0xa8b3], [0xa8f2,0xa8f7], [0xa8fb,0xa8fb], [0xa8fd,0xa8fd], [0xa90a,0xa925], [0xa930,0xa946], [0xa960,0xa97c], [0xa984,0xa9b2], [0xa9cf,0xa9cf], [0xa9e0,0xa9e4], [0xa9e6,0xa9ef], [0xa9fa,0xa9fe], [0xaa00,0xaa28], [0xaa40,0xaa42], [0xaa44,0xaa4b], [0xaa60,0xaa76], [0xaa7a,0xaa7a], [0xaa7e,0xaaaf], [0xaab1,0xaab1], [0xaab5,0xaab6], [0xaab9,0xaabd], [0xaac0,0xaac0], [0xaac2,0xaac2], [0xaadb,0xaadd], [0xaae0,0xaaea], [0xaaf2,0xaaf4], [0xab01,0xab06], [0xab09,0xab0e], [0xab11,0xab16], [0xab20,0xab26], [0xab28,0xab2e], [0xab30,0xab5a], [0xab5c,0xab65], [0xab70,0xabe2], [0xac00,0xd7a3], [0xd7b0,0xd7c6], [0xd7cb,0xd7fb], [0xf900,0xfa6d], [0xfa70,0xfad9], [0xfb00,0xfb06], [0xfb13,0xfb17], [0xfb1d,0xfb1d], [0xfb1f,0xfb28], [0xfb2a,0xfb36], [0xfb38,0xfb3c], [0xfb3e,0xfb3e], [0xfb40,0xfb41], [0xfb43,0xfb44], [0xfb46,0xfbb1], [0xfbd3,0xfd3d], [0xfd50,0xfd8f], [0xfd92,0xfdc7], [0xfdf0,0xfdfb], [0xfe70,0xfe74], [0xfe76,0xfefc], [0xff21,0xff3a], [0xff41,0xff5a], [0xff66,0xffbe], [0xffc2,0xffc7], [0xffca,0xffcf], [0xffd2,0xffd7], [0xffda,0xffdc]
];
const legacyIndividualRanges: readonly (readonly [number, number])[] = [
  [0xf00,0xf00], [0xf40,0xf47], [0xf49,0xf6c], [0xf88,0xf8c], [0x3041,0x3096], [0x309d,0x309f], [0x30a1,0x30fa], [0x30fc,0x30ff], [0x4e00,0x9fd5]
];
let legacyWordCharacters: Uint8Array | null = null;
function wordCharacters(): Uint8Array {
  if (!legacyWordCharacters) {
    const classes = new Uint8Array(0x10000);
    for (const [from, to] of legacyGroupedRanges) { classes.fill(1, from, to + 1); }
    for (const [from, to] of legacyIndividualRanges) { classes.fill(2, from, to + 1); }
    legacyWordCharacters = classes;
  }
  return legacyWordCharacters;
}

export function countWords(content: string): number {
  const classes = wordCharacters();
  const digit = (offset: number): boolean => { const code = content.charCodeAt(offset); return code >= 48 && code <= 57; };
  const grouped = (offset: number): boolean => classes[content.charCodeAt(offset)] === 1;
  let count = 0, offset = 0;
  // Streaming the legacy grammar keeps long mixed runs independent of regex stack limits.
  while (offset < content.length) {
    if (digit(offset) || grouped(offset)) {
      count++;
      do {
        if (digit(offset)) {
          do { offset++; } while (digit(offset));
          while ((content[offset] === "." || content[offset] === ",") && digit(offset + 1)) {
            offset++; do { offset++; } while (digit(offset));
          }
        } else { do { offset++; } while (offset < content.length && grouped(offset)); }
      } while (offset < content.length && (digit(offset) || grouped(offset)));
    } else { if (classes[content.charCodeAt(offset)] === 2) { count++; } offset++; }
  }
  return count;
}

export function sourcePositions(content: string): (from: number, to: number) => Pos {
  const lines = [0];
  for (let index = 0; index < content.length; index++) {
    if (content[index] === "\n") {
      lines.push(index + 1);
    }
  }
  const location = (offset: number): Loc => {
    let low = 0;
    let high = lines.length;
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2);
      if (lines[middle] <= offset) {
        low = middle;
      } else {
        high = middle;
      }
    }
    return { line: low, ch: offset - lines[low], offset };
  };
  return (from, to) => ({ start: location(from), end: location(to) });
}

/**
 * Lezer treats CR as content, even on otherwise blank CRLF lines. Its logical
 * parse view uses equal-width whitespace so HTML/code/list boundaries see an
 * ordinary blank line while every node offset still indexes the original text.
 * Only the grammar reads this view; cache values, ranges and writes use source.
 */
export function markdownParseSource(content: string): string {
  return content.includes("\r\n") ? content.replace(/\r(?=\n)/g, " ") : content;
}

function frontmatterBounds(content: string): (Omit<Frontmatter, "doc" | "error"> & { closed: boolean }) | null {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(content);
  if (!opening) {
    return null;
  }
  const closing = /^---[ \t]*(?:\r?\n|$)/gm;
  closing.lastIndex = opening[0].length;
  const end = closing.exec(content);
  const bodyTo = end?.index ?? content.length;
  return { from: 0, to: end ? end.index + end[0].length : content.length, bodyFrom: opening[0].length, bodyTo, closed: Boolean(end) };
}

function frontmatter(content: string): Frontmatter | null {
  const bounds = frontmatterBounds(content); if (!bounds) { return null; }
  const doc = parseDocument(content.slice(bounds.bodyFrom, bounds.bodyTo), { keepSourceTokens: true, uniqueKeys: true });
  const error = bounds.closed ? doc.errors.map(issue => issue.message).join("\n") : "Frontmatter has no closing --- delimiter.";
  return { from: bounds.from, to: bounds.to, bodyFrom: bounds.bodyFrom, bodyTo: bounds.bodyTo, doc, error: error || undefined };
}

export function frontmatterPropertyPosition(content: string, name: string): Pos | null {
  const header = frontmatter(content);
  if (!header || header.error || !isMap(header.doc.contents)) { return null; }
  const key = header.doc.contents.items.find(pair => isScalar(pair.key) && String(pair.key.value) === name)?.key;
  if (!isScalar(key) || !key.range) { return null; }
  return sourcePositions(content)(header.bodyFrom + key.range[0], header.bodyFrom + key.range[1]);
}

export function getFrontMatterInfo(content: string): { exists: boolean; frontmatter: string; from: number; to: number; contentStart: number } {
  const opening = /^---\r?\n/.exec(content);
  const closing = opening ? /^---(?:\r?\n|$)/m.exec(content.slice(opening[0].length)) : null;
  if (!opening || !closing) { return { exists: false, frontmatter: "", from: 0, to: 0, contentStart: 0 }; }
  const from = opening[0].length, to = from + closing.index;
  return { exists: true, frontmatter: content.slice(from, to), from, to, contentStart: to + closing[0].length };
}

export function markdownSlides(content: string): string[] {
  const body = content.slice(frontmatter(content)?.to ?? 0);
  const rules: SourceRange[] = [];
  const definitions: string[] = [];
  for (let node = markdownLanguage.parser.parse(markdownParseSource(body)).topNode.firstChild; node; node = node.nextSibling) {
    if (node.name === "HorizontalRule") { rules.push({ from: node.from, to: node.to }); }
    else if (node.name === "LinkReference") { definitions.push(body.slice(node.from, node.to)); }
  }

  let start = 0;
  const slides: string[] = [];
  for (const rule of rules) {
    slides.push(body.slice(start, rule.from));
    start = rule.to;
  }
  slides.push(body.slice(start));
  const populated = slides.filter(slide => slide.trim());
  const references = definitions.length ? "\n\n" + definitions.join("\n") : "";
  return populated.length ? populated.map(slide => slide + references) : [""];
}

export function composerHeading(content: string, line: number, cache: Pick<CachedMetadata, "headings"> = parseMarkdown(content)): { heading: string; from: number; to: number } | null {
  const headings = cache.headings;
  const index = headings.findIndex(heading => heading.position.start.line === line);
  if (index < 0) { return null; }
  const heading = headings[index];
  const next = headings.slice(index + 1).find(candidate => candidate.level <= heading.level);
  const from = heading.position.start.offset;
  let to = next?.position.start.offset ?? content.length;
  if (next) { to -= /(?:\r?\n[ \t]*)+$/.exec(content.slice(from, to))?.[0].length ?? 0; }
  return { heading: heading.heading.trim(), from, to };
}

export function composerTemplate(content: string, template: string, fromTitle: string, newTitle: string): string {
  if (!template) { return content; }
  const format = template.includes("{{content}}") ? template : template + "\n\n{{content}}";
  const header = frontmatter(content);
  const variables: Record<string, string> = { fromTitle, newTitle, content: content.slice(header?.to ?? 0) };
  const rendered = format.replace(/\{\{(fromTitle|newTitle|content)\}\}/g, (_literal, key: string) => variables[key]);
  return header ? insertMarkdown(content.slice(0, header.to), rendered) : rendered;
}

function composerDefinitions(content: string): Map<string, { from: number; to: number; text: string }> {
  const definitions = new Map<string, { from: number; to: number; text: string }>();
  const ignored = parseMarkdown(content).ignored;
  markdownLanguage.parser.parse(markdownParseSource(content)).iterate({ enter(node) {
    if (node.name !== "LinkReference" || overlaps(ignored, node.from, node.to)) { return; }
    const label = node.node.getChild("LinkLabel");
    if (!label) { return; }
    const key = content.slice(label.from + 1, label.to - 1).trim().toLowerCase().replace(/\s+/g, " ");
    if (!key.startsWith("^")) { definitions.set(key, { from: node.from, to: node.to, text: content.slice(node.from, node.to) }); }
  } });
  return definitions;
}

export function composerFragment(content: string, from: number, to: number): string {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > content.length) {
    throw new Error("Choose a nonempty selection within the source note.");
  }
  const cache = parseMarkdown(content);
  const definitions = composerDefinitions(content);
  const references = [...cache.links, ...cache.embeds].filter(reference => reference.kind === "reference");
  const ranges: SourceRange[] = [{ from, to }];
  const additions = new Set<string>();
  const contains = (range: SourceRange, position: Pos): boolean => position.start.offset >= range.from && position.end.offset <= range.to;
  const include = (range: SourceRange): void => {
    if (ranges.some(included => range.from >= included.from && range.to <= included.to)) { return; }
    additions.add(content.slice(range.from, range.to));
    ranges.push(range);
  };
  for (let index = 0; index < ranges.length; index++) {
    const range = ranges[index];
    for (const reference of references.filter(reference => contains(range, reference.position))) {
      const position = reference.targetPosition;
      if (!position || ranges.some(included => contains(included, position))) { continue; }
      const definition = [...definitions.values()].find(entry => position.start.offset >= entry.from && position.end.offset <= entry.to);
      if (!definition) { throw new Error("A selected reference link has no transferable definition."); }
      include(definition);
    }
    for (const reference of cache.footnoteRefs.filter(reference => contains(range, reference.position))) {
      const definitions = cache.footnotes.filter(definition => definition.id === reference.id);
      if (definitions.length !== 1) { throw new Error("Resolve missing or duplicate footnote definitions before extracting: " + reference.id); }
      const definition = definitions[0];
      if (!definition.inline) { include({ from: definition.position.start.offset, to: definition.position.end.offset }); }
    }
  }
  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  return content.slice(from, to) + (additions.size ? newline + newline + [...additions].join(newline + newline) : "");
}

export function insertMarkdown(target: string, insertion: string, placement: "append" | "prepend" = "append"): string {
  const bom = target.startsWith("\ufeff") ? "\ufeff" : "";
  const destination = target.replace(/^\ufeff/, "");
  const incoming = insertion.replace(/^\ufeff/, "");
  const original = frontmatter(destination);
  const added = frontmatter(incoming);
  if (original) { frontmatterValue(original); }
  if (added) { frontmatterValue(added); }
  const definitions = composerDefinitions(destination);
  for (const [key, definition] of composerDefinitions(incoming)) {
    const previous = definitions.get(key);
    if (previous && previous.text !== definition.text) { throw new Error("Resolve conflicting reference-link definitions before combining notes: " + key); }
  }
  const footnotes = parseMarkdown(destination).footnotes;
  for (const definition of parseMarkdown(incoming).footnotes.filter(definition => !definition.inline)) {
    const previous = footnotes.find(note => note.id === definition.id && !note.inline);
    if (previous && previous.content !== definition.content) { throw new Error("Resolve conflicting footnote definitions before combining notes: " + definition.id); }
  }
  const newline = destination.includes("\r\n") || !destination && incoming.includes("\r\n") ? "\r\n" : "\n";
  let prefix = original ? destination.slice(0, original.to) : "";
  if (added && isMap(added.doc.contents) && added.doc.contents.items.length) {
    visit(added.doc, (_key, node) => {
      if (isAlias(node) || isNode(node) && "anchor" in node && node.anchor) {
        throw new Error("Resolve YAML aliases/anchors in inserted metadata before combining notes; the original notes were retained.");
      }
    });
    const doc: Document = original?.doc ?? parseDocument("{}");
    if (doc.contents === null) { doc.contents = doc.createNode({}); }
    if (!isMap(doc.contents)) { throw new Error("Note properties must be a YAML mapping."); }
    mergeComposerProperties(doc.contents, added.doc.contents);
    doc.contents.flow = false;
    retainNumericLexemes(doc);
    doc.toJS({ maxAliasCount: 50 });
    const serialized = serializeFrontmatter(destination, original, doc, newline);
    const header = frontmatter(serialized);
    if (!header) { throw new Error("The combined note properties could not be serialized."); }
    frontmatterValue(header);
    prefix = serialized.slice(0, header.to);
  }
  const body = destination.slice(original?.to ?? 0);
  const fragment = incoming.slice(added?.to ?? 0).replace(/\r?\n/g, newline);
  const first = placement === "prepend" ? fragment : body;
  const last = placement === "prepend" ? body : fragment;
  let separator = "";
  if (first && last && !first.endsWith(newline + newline) && !last.startsWith(newline + newline)) {
    const boundaries = Number(first.endsWith(newline)) + Number(last.startsWith(newline));
    separator = newline.repeat(2 - boundaries);
  }
  return bom + prefix + first + separator + last;
}

function mergeComposerProperties(target: YAMLMap, incoming: YAMLMap): void {
  for (const pair of incoming.items) {
    if (!isScalar(pair.key) || typeof pair.key.value !== "string") { throw new Error("Note properties must use text keys."); }
    const key = pair.key.value;
    const previous = target.get(key, true);
    const previousValue = isScalar(previous) ? previous.value : previous;
    if ((pair.value === null || isScalar(pair.value) && pair.value.value === null) && previousValue) { continue; }
    if (isMap(previous) && isMap(pair.value)) {
      mergeComposerProperties(previous, pair.value);
    } else if (isSeq(previous) && isSeq(pair.value)) {
      for (const value of pair.value.items) {
        const exists = previous.items.some(prior => {
          if (!isScalar(prior) || !isScalar(value)) { return prior === null && value === null; }
          return Object.is(prior.value, value.value) && (typeof prior.value !== "number" || prior.source === value.source);
        });
        if (!exists) { previous.items.push(isNode(value) ? value.clone() : value); }
      }
    } else {
      if (isMap(previous) && isSeq(pair.value) || isSeq(previous) && isMap(pair.value)) { throw new Error("Resolve incompatible list/mapping property types before combining notes: " + key); }
      target.set(key, isNode(pair.value) ? pair.value.clone() : pair.value);
    }
  }
}

export const markdownFormatConversions = [
  "roam-tags", "roam-highlights", "roam-todos", "bear-highlights",
  "zettelkasten-links", "zettelkasten-aliases", "frontmatter",
] as const;
export type MarkdownFormatConversion = typeof markdownFormatConversions[number];

export function convertMarkdownFormats(content: string, formats: readonly MarkdownFormatConversion[], resolve: (id: string) => { link: string; title: string; format?: (alias?: string) => string } | null = () => null): { content: string; replacements: number } {
  if (formats.some(format => !markdownFormatConversions.includes(format))) {
    throw new Error("An unknown Markdown conversion was selected.");
  }
  const selected = new Set(formats);
  let replacements = 0;
  const replacement = (before: string, after: string): string => {
    if (before !== after) { replacements++; }
    return after;
  };
  if (selected.has("roam-tags")) {
    content = content.replace(/(^|\s)#([^\s#]+)/g, (original: string, prefix: string, rest: string) => {
      let tag = "";
      for (const character of rest) {
        const point = character.codePointAt(0)!;
        if (point < 128 ? !/[A-Za-z0-9_/-]/.test(character) : point >= 0x2000 && point <= 0x206f || point >= 0x2e00 && point <= 0x2e7f) { break; }
        tag += character;
      }
      return tag && !/^\d+$/.test(tag) ? replacement(original, prefix + "[[" + tag + "]]" + rest.slice(tag.length)) : original;
    });
    content = content.replace(/#\[\[([\w \t]*)\]\]/g, (original: string, title: string, offset: number, source: string) =>
      offset > 0 && /\w/.test(source[offset - 1]) ? original : replacement(original, "[[" + title + "]]"));
  }
  if (selected.has("roam-highlights")) {
    content = content.replace(/\^\^(\S(?:[^\r\n]*?\S)?)\^\^/g, (original: string, text: string) => replacement(original, "==" + text + "=="));
  }
  if (selected.has("roam-todos")) {
    content = content.replace(/\{\{\[\[(TODO|DONE)\]\]\}\}/g, (original: string, task: string) => replacement(original, task === "TODO" ? "[ ]" : "[x]"));
  }
  if (selected.has("bear-highlights")) {
    content = content.replace(/::(\S(?:[^\r\n]*?\S)?)::/g, (original: string, text: string) => replacement(original, "==" + text + "=="));
  }
  for (const format of ["zettelkasten-links", "zettelkasten-aliases"] as const) {
    if (!selected.has(format)) { continue; }
    content = content.replace(/\[\[(\d+)\]\]/g, (original: string, id: string) => {
      const destination = resolve(id);
      if (!destination) { return original; }
      const alias = destination.title.replace(id, "").trim();
      if (destination.format) {
        const link = destination.format(format === "zettelkasten-aliases" ? alias : undefined);
        if (typeof link !== "string" || !link || /[\r\n]/.test(link)) { throw new Error("The numeric-link formatter must return one nonempty link."); }
        return replacement(original, link);
      }
      if (!destination.link || /[#^[\]|\r\n]/.test(destination.link) || format === "zettelkasten-aliases" && /[[\]|\r\n]/.test(alias)) {
        throw new Error("The numeric-link destination cannot be represented safely as a wiki link: " + destination.link);
      }
      return replacement(original, "[[" + destination.link + (format === "zettelkasten-aliases" ? "|" + alias : "") + "]]");
    });
  }
  if (selected.has("frontmatter") && frontmatter(content)) {
    for (const [singular, plural] of [["alias", "aliases"], ["tag", "tags"], ["cssclass", "cssclasses"]]) {
      const properties = frontmatterValue(frontmatter(content)!);
      const sources = Object.keys(properties).filter(key => key.toLowerCase() === singular);
      const targets = Object.keys(properties).filter(key => key.toLowerCase() === plural);
      if (sources.length > 1 || targets.length > 1) { throw new Error("Resolve case-ambiguous frontmatter before converting " + plural + "."); }
      let key = targets[0];
      if (!key && sources.length) {
        key = plural;
        content = renameFrontmatterProperty(content, sources[0], key);
        replacements++;
      }
      const value = key ? frontmatterValue(frontmatter(content)!)[key] : undefined;
      if (typeof value === "string") {
        const values = value.split(plural === "aliases" ? /[,\n]/ : /[ ,\n]/).map(value => value.trim()).filter(Boolean);
        content = updateFrontmatter(content, data => { data[key] = values; });
        replacements++;
      }
    }
  }
  return { content, replacements };
}

function propertyObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function frontmatterValue(header: Frontmatter): Record<string, unknown> {
  if (header.error) {
    throw new Error(header.error);
  }
  if (header.doc.contents !== null && !isMap(header.doc.contents)) {
    throw new Error("Frontmatter must be a mapping of property names to values.");
  }
  const value: unknown = header.doc.toJS({ maxAliasCount: 50 });
  if (value === null) {
    return {};
  }
  if (!propertyObject(value)) {
    throw new Error("Frontmatter must be a mapping of property names to values.");
  }
  return value;
}

export function sameValue(left: unknown, right: unknown, seen = new WeakMap<object, Set<object>>()): boolean {
  if (Object.is(left, right)) {
    return true;
  }
  if (left !== null && right !== null && typeof left === "object" && typeof right === "object") {
    const matches = seen.get(left) ?? new Set<object>();
    if (matches.has(right)) {
      return true;
    }
    matches.add(right);
    seen.set(left, matches);
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => sameValue(value, right[index], seen));
  }
  if (propertyObject(left) && propertyObject(right)) {
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && sameValue(left[key], right[key], seen));
  }
  return false;
}

export function updateFrontmatter(content: string, change: (properties: Record<string, unknown>) => void): string {
  const header = frontmatter(content);
  const original = header ? frontmatterValue(header) : {};
  const properties = structuredClone(original);
  change(properties);
  if (sameValue(original, properties)) {
    return content;
  }
  const doc = header?.doc ?? parseDocument("{}");
  retainNumericLexemes(doc);
  for (const key of Object.keys(original)) {
    if (!Object.hasOwn(properties, key)) {
      doc.delete(key);
    }
  }
  for (const [key, value] of Object.entries(properties)) {
    if (!sameValue(original[key], value) || !Object.hasOwn(original, key)) {
      if (value === undefined || typeof value === "function" || typeof value === "symbol") {
        throw new Error(`Property "${key}" is not a YAML value.`);
      }
      doc.set(key, editYamlNode(doc, doc.get(key, true), original[key], value));
    }
  }
  if (isMap(doc.contents)) {
    doc.contents.flow = false;
  }
  if (!sameValue(doc.toJS({ maxAliasCount: 50 }), properties)) {
    throw new Error("This property edit would also change YAML aliases or unsupported values. Edit the source to control those changes explicitly.");
  }
  return serializeFrontmatter(content, header, doc);
}

function serializeFrontmatter(content: string, header: Frontmatter | null, doc: Document, newline = content.includes("\r\n") ? "\r\n" : "\n"): string {
  const yaml = doc.toString({ lineWidth: 0 }).replaceAll("\n", newline);
  if (!header) {
    return `---${newline}${yaml}---${newline}${content}`;
  }
  return content.slice(0, header.bodyFrom) + yaml + content.slice(header.bodyTo);
}

function editYamlNode(doc: Document, node: unknown, original: unknown, value: unknown, edited = new WeakSet<object>()): unknown {
  if (sameValue(original, value) && isNode(node)) { return node; }
  if (isNode(node)) {
    if (edited.has(node)) { return node; }
    edited.add(node);
  }
  if (isAlias(node)) {
    const target = node.resolve(doc);
    if (!target || editYamlNode(doc, target, original, value, edited) !== target) { throw new Error("Change aliased YAML value types in the source editor."); }
    return node;
  }
  if (isMap(node) && propertyObject(original) && propertyObject(value)) {
    for (const key of Object.keys(original)) { if (!Object.hasOwn(value, key)) { node.delete(key); } }
    for (const [key, entry] of Object.entries(value)) {
      if (!Object.hasOwn(original, key) || !sameValue(original[key], entry)) { node.set(key, editYamlNode(doc, node.get(key, true), original[key], entry, edited)); }
    }
    return node;
  }
  if (isSeq(node) && Array.isArray(original) && Array.isArray(value)) {
    const items = node.items.slice();
    const used = new Set<number>();
    const matches = value.map((entry, index) => {
      if (index < original.length && sameValue(original[index], entry)) { used.add(index); return index; }
      return -1;
    });
    for (let index = 0; index < value.length; index++) {
      if (matches[index] >= 0) { continue; }
      matches[index] = original.findIndex((entry, prior) => !used.has(prior) && sameValue(entry, value[index]));
      if (matches[index] >= 0) { used.add(matches[index]); }
    }
    node.items = value.map((entry, index) => {
      if (matches[index] >= 0) { return items[matches[index]]; }
      if (index < original.length && !used.has(index)) { used.add(index); return editYamlNode(doc, items[index], original[index], entry, edited); }
      return doc.createNode(entry);
    });
    return node;
  }
  if (isScalar(node) && (value === null || ["string", "boolean", "number"].includes(typeof value))) {
    if (node.tag && typeof node.value !== typeof value) { throw new Error("Change explicitly tagged YAML value types in the source editor."); }
    node.value = value;
    return node;
  }
  const replacement = doc.createNode(value);
  if (isNode(node)) {
    replacement.commentBefore = node.commentBefore;
    replacement.comment = node.comment;
    replacement.spaceBefore = node.spaceBefore;
  }
  return replacement;
}

function retainNumericLexemes(doc: Document): void {
  const sources = new WeakMap<object, { value: unknown; source: string }>();
  visit(doc, { Scalar(_key, node) {
    if (typeof node.value === "number" && node.source !== undefined) { sources.set(node, { value: node.value, source: node.source }); }
  } });
  const schema = doc.schema.clone();
  schema.tags = schema.tags.map(tag => {
    const stringify = tag.stringify;
    if (!["tag:yaml.org,2002:int", "tag:yaml.org,2002:float"].includes(tag.tag) || !stringify) { return tag; }
    return { ...tag, stringify(item, context, onComment, onChompKeep) {
      const original = sources.get(item);
      if (original && Object.is(item.value, original.value)) { return original.source; }
      return stringify(item, context, onComment, onChompKeep);
    } };
  });
  doc.schema = schema;
}

export function renameFrontmatterProperty(content: string, oldName: string, newName: string): string {
  const header = frontmatter(content);
  if (!header) { return content; }
  const original = frontmatterValue(header);
  if (!isMap(header.doc.contents)) { return content; }
  const matches = header.doc.contents.items.filter(pair => isScalar(pair.key) && typeof pair.key.value === "string" && pair.key.value.toLowerCase() === oldName.toLowerCase());
  if (!matches.length) { return content; }
  if (matches.length > 1) { throw new Error("This note contains multiple case variants of the property; resolve them before renaming it."); }
  const target = header.doc.contents.items.find(pair => isScalar(pair.key) && typeof pair.key.value === "string" && pair.key.value.toLowerCase() === newName.toLowerCase());
  if (target && target !== matches[0]) { throw new Error("The destination property already exists in this note: " + newName); }
  const key = matches[0].key;
  if (!isScalar(key)) { throw new Error("Only text property names can be renamed."); }
  if (key.value === newName) { return content; }
  const properties = { ...original };
  delete properties[String(key.value)];
  Object.defineProperty(properties, newName, { value: original[String(key.value)], enumerable: true, writable: true, configurable: true });
  retainNumericLexemes(header.doc);
  key.value = newName;
  if (!sameValue(header.doc.toJS({ maxAliasCount: 50 }), properties)) {
    throw new Error("This property rename would also change YAML aliases. Edit the source to control those changes explicitly.");
  }
  return serializeFrontmatter(content, header, header.doc);
}

/** Reorder existing root properties without replacing their YAML nodes or values. */
export function reorderFrontmatterProperties(content: string, orderedNames: readonly string[]): string {
  if (!Array.isArray(orderedNames)) { throw new Error("Property order must be a list of property names."); }
  const requested = new Set<string>();
  for (let index = 0; index < orderedNames.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(orderedNames, index);
    const name: unknown = descriptor && "value" in descriptor ? descriptor.value : undefined;
    if (typeof name !== "string" || !name.trim() || /[\0\r\n]/.test(name)) { throw new Error("Property order must contain nonempty text property names."); }
    if (requested.has(name)) { throw new Error("Property order contains a duplicate property name: " + name); }
    requested.add(name);
  }
  const header = frontmatter(content);
  if (!header) { return content; }
  const map = header.doc.contents;
  if (!isMap(map)) { frontmatterValue(header); return content; }
  const existing = map.items, byName = new Map<string, (typeof existing)[number]>();
  for (const pair of existing) {
    if (!isScalar(pair.key) || typeof pair.key.value !== "string" || !pair.key.value.trim() || /[\0\r\n]/.test(pair.key.value)) {
      throw new Error("Only nonempty text property names can be reordered.");
    }
    if (byName.has(pair.key.value)) { throw new Error("Frontmatter contains a duplicate property name: " + pair.key.value); }
    byName.set(pair.key.value, pair);
  }
  const original = frontmatterValue(header);
  const reordered = [...requested].flatMap(name => { const pair = byName.get(name); return pair ? [pair] : []; });
  for (const [name, pair] of byName) { if (!requested.has(name)) { reordered.push(pair); } }
  if (reordered.every((pair, index) => pair === existing[index])) { return content; }
  // Anchor names may be reused. Keep the exact resolved node, even when a
  // different anchor happens to hold an equal value after reordering.
  const aliases = new Map<object, unknown>();
  visit(header.doc, { Alias(_key, node) { aliases.set(node, node.resolve(header.doc)); } });
  retainNumericLexemes(header.doc);
  map.items = reordered;
  visit(header.doc, { Alias(_key, node) {
    const target = node.resolve(header.doc);
    if (!target || target !== aliases.get(node)) {
      throw new Error("This property order would change YAML aliases or put an alias before its anchor. Edit the source to control those changes explicitly.");
    }
  } });
  if (!sameValue(header.doc.toJS({ maxAliasCount: 50 }), original)) {
    throw new Error("This property order would also change YAML values. Edit the source to control those changes explicitly.");
  }
  const newline = content.slice(0, header.bodyFrom).endsWith("\r\n") ? "\r\n" : "\n";
  const result = serializeFrontmatter(content, header, header.doc, newline), verified = frontmatter(result);
  if (!verified || !sameValue(frontmatterValue(verified), original)) {
    throw new Error("The reordered frontmatter could not preserve its original YAML values.");
  }
  return result;
}

/** Clear a valid properties header while retaining the BOM and exact Markdown body. */
export function clearFrontmatterProperties(content: string): string {
  const header = frontmatter(content);
  if (!header) { return content; }
  frontmatterValue(header);
  return (content.startsWith("\uFEFF") ? "\uFEFF" : "") + content.slice(header.to);
}

export function isEscaped(content: string, offset: number): boolean {
  let slashes = 0;
  while (offset > 0 && content[--offset] === "\\") {
    slashes++;
  }
  return slashes % 2 === 1;
}

export function mergeRanges(ranges: SourceRange[]): SourceRange[] {
  const result: SourceRange[] = [];
  for (const range of ranges.sort((left, right) => left.from - right.from || left.to - right.to)) {
    const last = result.at(-1);
    if (last && range.from <= last.to) {
      last.to = Math.max(last.to, range.to);
    } else {
      result.push({ ...range });
    }
  }
  return result;
}

export function overlaps(ranges: readonly SourceRange[], from: number, to = from + 1): boolean {
  let low = 0;
  let high = ranges.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (ranges[middle].to <= from) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low < ranges.length && ranges[low].from < to;
}

export function parseFrontMatterEntry(frontmatter: unknown, key: string | RegExp): unknown {
  if (!frontmatter || typeof frontmatter !== "object") { return null; }
  if (typeof key === "string") {
    return Object.hasOwn(frontmatter, key) ? Reflect.get(frontmatter, key) : null;
  }
  for (const name of Object.keys(frontmatter)) {
    if (key.test(name)) { return Reflect.get(frontmatter, name); }
  }
  return null;
}

export function parseFrontMatterStringArray(frontmatter: unknown, key: string | RegExp): string[] | null {
  const value = parseFrontMatterEntry(frontmatter, key);
  if (!value) { return null; }
  const values = typeof value === "string" ? [value] : Array.isArray(value) ? value : null;
  if (!values) { return null; }
  return values.filter((entry): entry is string => typeof entry === "string").map(entry => entry.trim());
}

export function parseFrontMatterAliases(frontmatter: unknown): string[] | null {
  const aliases = parseFrontMatterStringArray(frontmatter, /^aliases$/i);
  return aliases?.filter(alias => alias.length > 0) ?? null;
}

export function parseFrontMatterTags(frontmatter: unknown): string[] | null {
  const tags = parseFrontMatterStringArray(frontmatter, /^tags$/i);
  if (!tags) { return null; }
  return tags.filter(tag => tag.length > 0 && !tag.includes(" ")).map(tag => tag.startsWith("#") ? tag : "#" + tag);
}

export function allTags(cache: CachedMetadata): string[] {
  const result = cache.tags.map(entry => entry.tag);
  const tags = cache.frontmatter?.tags;
  const values = Array.isArray(tags) ? tags : typeof tags === "string" ? tags.split(/[,\s]+/) : [];
  for (const value of values) {
    if (typeof value === "string") {
      const tag = value.replace(/^#/, "");
      if (validTag(tag)) {
        result.push("#" + tag);
      }
    }
  }
  return result;
}

export interface UnlinkedTarget {
  path: string;
  basename: string;
  cache: CachedMetadata | null;
}

export function outgoingMentions(text: string, cache: CachedMetadata, sourcePath: string, files: readonly UnlinkedTarget[]): { path: string; matches: SourceRange[] }[] {
  const excluded = mergeRanges([
    ...cache.ignored,
    ...[...cache.links, ...cache.embeds].map(link => ({ from: link.position.start.offset, to: link.position.end.offset })),
  ]);
  const result: { path: string; matches: SourceRange[] }[] = [];
  for (const file of files) {
    if (file.path === sourcePath) {
      continue;
    }
    const aliases = file.cache?.frontmatter?.aliases;
    const names = [file.basename, ...(Array.isArray(aliases) ? aliases : typeof aliases === "string" ? [aliases] : [])]
      .filter((name): name is string => typeof name === "string" && name.trim().length > 0);
    const matches = new Map<string, SourceRange>();
    for (const name of new Set(names.map(name => name.trim()))) {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const expression = new RegExp(`(?<![\\p{L}\\p{N}_])${escaped}(?![\\p{L}\\p{N}_])`, "giu");
      for (const match of text.matchAll(expression)) {
        const from = match.index;
        const to = from + match[0].length;
        if (!overlaps(excluded, from, to) && !isEscaped(text, from)) {
          matches.set(`${from}:${to}`, { from, to });
        }
      }
    }
    if (matches.size) {
      result.push({ path: file.path, matches: mergeRanges([...matches.values()]) });
    }
  }
  return result;
}

export function plainMarkdown(text: string): string {
  return text.replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_original: string, link: string, alias?: string) => alias ?? link)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\\([\\`*_[\]{}()#+.!|>~-])/g, "$1")
    .replace(/[*_`~]/g, "").replace(/<[^>]*>/g, "").trim();
}

export function validTag(tag: string): boolean {
  return /^[\p{L}\p{N}_/-]+$/u.test(tag) && /[\p{L}_-]/u.test(tag);
}

function externalLink(link: string): boolean {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(link);
}

function markdownTarget(value: string): string {
  return value.replace(/^<([\s\S]*)>$/, "$1").replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, "$1")
    .replace(/&(?:amp|quot|apos|lt|gt);|&#(?:x[\da-f]+|\d+);/gi, entity => {
      const named: Record<string, string> = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">" };
      if (Object.hasOwn(named, entity.toLowerCase())) {
        return named[entity.toLowerCase()];
      }
      const number = entity.slice(2, -1);
      const code = number[0].toLowerCase() === "x" ? Number.parseInt(number.slice(1), 16) : Number.parseInt(number, 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "\uFFFD";
    });
}

/**
 * Exact raw matches of (!?)\[\[([^\]\r\n]+)\]\], without restarting
 * a failed suffix for every unclosed [[. Escapes, target validation and source
 * masks belong to the metadata consumer; match spans remain raw UTF-16.
 */
export function* wikiLinkMatches(content: string): IterableIterator<RegExpExecArray> {
  let opening = -1;
  for (let at = 0; at < content.length; at++) {
    const character = content[at];
    if (character === "\r" || character === "\n") { opening = -1; }
    else if (opening < 0 && character === "[" && content[at + 1] === "[") { opening = at; at++; }
    else if (opening >= 0 && character === "]") {
      if (at > opening + 2 && content[at + 1] === "]") {
        const from = content[opening - 1] === "!" ? opening - 1 : opening, to = at + 2;
        yield Object.assign([content.slice(from, to), from < opening ? "!" : "", content.slice(opening + 2, at)] as [string, string, string], { index: from, input: content, groups: undefined });
        at++;
      }
      opening = -1;
    }
  }
}

function wikiTarget(value: string): { target: string; alias?: string } {
  for (let index = 0; index < value.length; index++) {
    if (value[index] === "|" && !isEscaped(value, index)) {
      return { target: value.slice(0, index), alias: value.slice(index + 1).replace(/\\([|\\])/g, "$1") };
    }
  }
  return { target: value };
}

export interface InlineFootnote extends SourceRange { content: string; }
export const MAX_INLINE_FOOTNOTE_SOURCE = 65_536;

function inlineFootnoteBlock(name: string): boolean {
  return name === "Paragraph" || name === "TableCell" || /^(?:ATX|Setext)Heading[1-6]$/.test(name);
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

/** Balanced ^[...] within one Markdown inline block, bounded in raw UTF-16 units. Nested inline notes stay literal. */
export function scanInlineFootnotes(text: string, literalRanges: readonly SourceRange[], openerRanges: readonly SourceRange[] = [], blockRanges?: readonly SourceRange[], barrierRanges: readonly SourceRange[] = []): InlineFootnote[] {
  if (!text.includes("^[")) { return []; }
  // Direct consumers use the same block grammar as parseMarkdown. The parser
  // passes its existing tree's ranges, avoiding another parse of the document.
  if (!blockRanges) {
    const blocks: SourceRange[] = [];
    markdownLanguage.parser.parse(markdownParseSource(text)).iterate({ enter(node) {
      if (inlineFootnoteBlock(node.name)) { blocks.push({ from: node.from, to: node.to }); }
    } });
    blockRanges = blocks;
  }
  const blocks = [...blockRanges].sort((a, b) => a.from - b.from || a.to - b.to);
  const barriers = merged(barrierRanges), literal = merged([...literalRanges, ...barriers]), protectedOpeners = merged(openerRanges), result: InlineFootnote[] = [];
  const brackets: number[] = [], linkLabels: SourceRange[] = [];
  let ignored = 0, protectedIndex = 0, block = 0, barrier = 0, start = -1, end = 0, bracketEnd = 0, depth = 0;
  let multiline = false, bracketMultiline = false, nested = false, discarded = false;
  for (let index = 0; index < text.length; index++) {
    while (block < blocks.length && blocks[block].to <= index) { block++; }
    while (barrier < barriers.length && barriers[barrier].to <= index) { barrier++; }
    if (start >= 0 && index >= end) { start = -1; brackets.length = 0; }
    if (index >= bracketEnd) { brackets.length = 0; }
    if (start >= 0 && index - start >= MAX_INLINE_FOOTNOTE_SOURCE) { discarded = true; }
    while (ignored < literal.length && literal[ignored].to <= index) { ignored++; }
    while (protectedIndex < protectedOpeners.length && protectedOpeners[protectedIndex].to <= index) { protectedIndex++; }
    const range = literal[ignored];
    if (range && range.from <= index) {
      if (start >= 0 && range.to > end) { start = -1; brackets.length = 0; }
      index = range.to - 1; continue;
    }
    const protectedRange = protectedOpeners[protectedIndex];
    if (start < 0 && protectedRange && protectedRange.from <= index) { index = protectedRange.to - 1; continue; }
    const character = text[index];
    if (character === "\r" || character === "\n") {
      // A soft line break is part of the raw body; block ranges terminate a
      // candidate at blank lines, headings, lists, code and other block starts.
      if (!multiline || character === "\r" && text[index + 1] !== "\n") { start = -1; }
      if (!bracketMultiline || character === "\r" && text[index + 1] !== "\n") { brackets.length = 0; }
      continue;
    }
    if (character === "\\") { if (text[index + 1] !== "\r" && text[index + 1] !== "\n") { index++; } continue; }
    if (start < 0) {
      if (character === "^" && text[index + 1] === "[") {
        start = index; depth = 1; nested = false; discarded = false;
        // Outside a known inline block retain single-line recognition only.
        multiline = blocks[block]?.from <= index;
        end = multiline ? blocks[block].to : text.length;
        if (barriers[barrier]?.from > index) { end = Math.min(end, barriers[barrier].from); }
        index++;
      }
      else if (character === "[") {
        bracketMultiline = blocks[block]?.from <= index; bracketEnd = bracketMultiline ? blocks[block].to : text.length;
        brackets.push(index);
      }
      else if (character === "]") {
        const from = brackets.pop();
        if (from !== undefined && (text[index + 1] === "(" || text[index + 1] === "[")) { linkLabels.push({ from, to: index + 1 }); }
      }
      continue;
    }
    if (character === "^" && text[index + 1] === "[") { nested = true; }
    if (character === "[") { depth++; }
    else if (character === "]" && --depth === 0) {
      if (!discarded && !nested && index + 1 - start <= MAX_INLINE_FOOTNOTE_SOURCE) {
        const content = text.slice(start + 2, index);
        if (content.trim()) { result.push({ from: start, to: index + 1, content }); }
      }
      start = -1;
    }
  }
  const labels = merged(linkLabels);
  let label = 0;
  return result.filter(note => {
    while (label < labels.length && labels[label].to <= note.from) { label++; }
    return !labels[label] || labels[label].from > note.from;
  });
}

function readFootnotes(content: string, position: (from: number, to: number) => Pos, excluded: readonly SourceRange[]): FootnoteDefinition[] {
  const result: FootnoteDefinition[] = [];
  const definitions = /^[ \t]{0,3}\[\^([^\]\r\n]+)\]:[ \t]*(.*)\r?$/gm;
  for (const match of content.matchAll(definitions)) {
    if (overlaps(excluded, match.index) || isEscaped(content, match.index)) {
      continue;
    }
    let end = match.index + match[0].replace(/\r$/, "").length;
    let cursor = content.indexOf("\n", end);
    const body = [match[2].replace(/\r$/, "")];
    while (cursor >= 0 && cursor < content.length - 1) {
      const nextLine = cursor + 1;
      const nextEnd = content.indexOf("\n", nextLine);
      const text = content.slice(nextLine, nextEnd < 0 ? content.length : nextEnd).replace(/\r$/, "");
      if (/^(?: {4}|\t)/.test(text)) {
        body.push(text.replace(/^(?: {4}|\t)/, ""));
        end = nextLine + text.length;
        cursor = nextEnd;
      } else if (!text.trim() && nextEnd >= 0 && /^(?: {4}|\t)/.test(content.slice(nextEnd + 1))) {
        body.push("");
        cursor = nextEnd;
      } else {
        break;
      }
    }
    const labelFrom = match.index + match[0].indexOf("[^");
    result.push({ id: match[1], content: body.join("\n"), position: position(match.index, end), labelPosition: position(labelFrom, labelFrom + match[1].length + 3) });
  }
  return result;
}

export function parseMarkdown(content: string): CachedMetadata {
  return collectMarkdown(content);
}

const structuralTrees = new WeakMap<CachedMetadata, Tree>();
/** Reuse the metadata collector's exact existing parse without forcing editor grammar work. */
export function markdownStructuralTree(cache: CachedMetadata): Tree | null { return structuralTrees.get(cache) ?? null; }

/** Internal formatting projection of this exact, already complete editor tree. */
export function markdownFormattingMetadata(content: string, tree: Tree): Pick<CachedMetadata, "links" | "embeds" | "tags" | "footnotes" | "footnoteRefs" | "frontmatterPosition"> {
  if (tree.length !== content.length || tree.topNode.name !== "Document") { throw new Error("Formatting metadata requires this complete document tree."); }
  return collectMarkdown(content, tree);
}

function collectMarkdown(content: string, formattingTree?: Tree): CachedMetadata {
  const position = sourcePositions(content);
  const cache: CachedMetadata = { headings: [], links: [], embeds: [], tags: [], blocks: Object.create(null), frontmatterLinks: [], footnotes: [], footnoteRefs: [], sections: [], listItems: [], ignored: [], literal: [], math: [], errors: [] };
  const topLevelSections: CachedMetadata["sections"] = [];
  const fullHeader = formattingTree ? null : frontmatter(content), header = fullHeader ?? (formattingTree ? frontmatterBounds(content) : null);
  const excluded: SourceRange[] = header ? [{ from: header.from, to: header.to }] : [];
  for (const comment of content.matchAll(/<!--[\s\S]*?(?:-->|$)/g)) {
    excluded.push({ from: comment.index, to: comment.index + comment[0].length });
  }
  if (header) {
    cache.frontmatterPosition = position(header.from, header.to);
    try {
      if (fullHeader) { cache.frontmatter = frontmatterValue(fullHeader); }
    } catch (error) {
      cache.errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  const source = formattingTree ? content : markdownParseSource(header ? content.slice(0, header.to).replace(/[^\r\n]/g, " ") + content.slice(header.to) : content);
  const tree = formattingTree ?? markdownLanguage.parser.parse(source);
  // The GFM extension rejects a delimiter's final pipe followed by whitespace.
  // For table ownership only, use its equivalent optional-pipe spelling and
  // equal-width spaces. Ordinary syntax keeps its logical-line tree.
  const tableSource = !formattingTree && source.includes("|") ? source.replace(/^[ \t|:-]+$/gm, line => {
      let end = line.length;
      while (end > 0 && (line[end - 1] === " " || line[end - 1] === "\t")) { end--; }
      return end < line.length && line[end - 1] === "|" && line.includes("-")
        ? line.slice(0, end - 1) + " " + line.slice(end) : line;
    }) : source;
  const tableTree = tableSource === source ? tree : markdownLanguage.parser.parse(tableSource);
  const tables: SourceRange[] = [];
  if (!formattingTree) { tableTree.iterate({ enter(node) {
    if (node.name === "Table" && node.node.parent?.name === "Document") { tables.push({ from: node.from, to: node.to }); return false; }
  } }); }
  const code: SourceRange[] = [];
  tree.iterate({
    enter(node) {
      if (formattingTree && node.name === "Frontmatter") { return false; }
      if (["FencedCode", "CodeBlock", "InlineCode", "HTMLBlock", "HTMLTag", "CommentBlock"].includes(node.name)) {
        code.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  const initial = mergeRanges([...excluded, ...code.filter(range => !/^[ \t]/.test(content.slice(range.from, range.to)))]);
  cache.footnotes = readFootnotes(content, position, initial);
  const formattingNotes = formattingTree ? mergeRanges(cache.footnotes.map(note => ({ from: note.position.start.offset, to: note.position.end.offset }))) : [];
  const inFormattingNote = (from: number, to: number): boolean => {
    let low = 0, high = formattingNotes.length;
    while (low < high) { const middle = (low + high) >>> 1; if (formattingNotes[middle].to <= from) { low = middle + 1; } else { high = middle; } }
    const note = formattingNotes[low]; return Boolean(note && note.from < from && note.to >= to - 1);
  };
  for (const range of code) {
    const lineStart = content.lastIndexOf("\n", range.from - 1) + 1;
    const indentation = content.slice(lineStart, range.from);
    const continuation = /^(?: {4}|\t)$/.test(indentation) && (formattingTree ? inFormattingNote(range.from, range.to) : cache.footnotes.some(note => note.position.start.offset < range.from && note.position.end.offset >= range.to - 1));
    if (!continuation) {
      excluded.push(range);
    }
  }
  cache.literal = mergeRanges(excluded);
  const wikiAtoms: { match: RegExpMatchArray; target: string; alias?: string }[] = [];
  for (const match of wikiLinkMatches(content)) {
    if (isEscaped(content, match.index) || overlaps(cache.literal, match.index, match.index + match[0].length)) { continue; }
    const { target, alias } = wikiTarget(match[2]);
    if (target.trim() && !externalLink(target)) { wikiAtoms.push({ match, target, alias }); }
  }
  const atomRanges = wikiAtoms.map(({ match }) => ({ from: match.index!, to: match.index! + match[0].length }));
  cache.math = scanMath(content, cache.literal, atomRanges).map(span => ({ from: span.from, to: span.to }));
  cache.ignored = mergeRanges([...excluded, ...cache.math]);
  const definitions = new Map<string, { link: string; range: SourceRange }>();
  const labelKey = (value: string): string => value.replace(/^\[|\]$/g, "").trim().replace(/\s+/g, " ").toLowerCase();
  tree.iterate({
    enter(node) {
      if (node.name === "LinkReference" && !overlaps(cache.ignored, node.from) && !/^[ \t]*\[\^/.test(content.slice(node.from, node.to))) {
        const label = node.node.getChild("LinkLabel");
        const url = node.node.getChild("URL");
        if (label && url) {
          definitions.set(labelKey(content.slice(label.from, label.to)), { link: markdownTarget(content.slice(url.from, url.to)), range: { from: url.from, to: url.to } });
        }
      }
    },
  });
  const wikiRanges: SourceRange[] = [];
  for (const { match, target, alias } of wikiAtoms) {
    const index = match.index!;
    if (overlaps(cache.ignored, index, index + match[0].length)) {
      continue;
    }
    const from = index + match[1].length + 2;
    const entry: LinkCache = {
      kind: "wiki", link: target.trim(), original: match[0], displayText: alias,
      position: position(index, index + match[0].length), targetPosition: position(from, from + target.length),
    };
    (match[1] ? cache.embeds : cache.links).push(entry);
    wikiRanges.push({ from: index, to: index + match[0].length });
  }
  const wikiIgnored = mergeRanges(wikiRanges);
  tree.iterate({
    enter(node) {
      if (!formattingTree && ["FencedCode", "CodeBlock"].includes(node.name) && node.from >= (header?.to ?? 0)) {
        const section = { type: "code", position: position(node.from, node.to) };
        cache.sections.push(section);
        if (node.node.parent?.name === "Document") { topLevelSections.push(section); }
      }
      if (overlaps(cache.ignored, node.from)) {
        return;
      }
      const heading = formattingTree ? null : /^(?:ATX|Setext)Heading([1-6])$/.exec(node.name);
      if (heading) {
        const text = content.slice(node.from, node.to).replace(/\r$/, "");
        const value = node.name.startsWith("ATX")
          ? text.replace(/^#{1,6}[ \t]*/, "").replace(/[ \t]+#+[ \t]*$/, "").trim()
          : text.replace(/\r?\n {0,3}[=-]+[ \t]*$/, "").replace(/\r?\n/g, " ").trim();
        cache.headings.push({ heading: value, level: Number(heading[1]), position: position(node.from, node.to) });
      }
      if (!formattingTree && (["Paragraph", "FencedCode", "CodeBlock", "Blockquote", "BulletList", "OrderedList"].includes(node.name) || heading)) {
        const section = { type: heading ? "heading" : node.name === "Paragraph" ? "paragraph" : node.name.endsWith("Code") || node.name === "CodeBlock" ? "code" : node.name.toLowerCase(), position: position(node.from, node.to) };
        cache.sections.push(section);
        if (node.node.parent?.name === "Document") { topLevelSections.push(section); }
      }
      if (!formattingTree && node.name === "ListItem") {
        const task = /^[*+-][ \t]+\[([ xX])\]/.exec(content.slice(node.from, node.to));
        let parent = node.node.parent;
        while (parent && parent.name !== "ListItem") {
          parent = parent.parent;
        }
        cache.listItems.push({ position: position(node.from, node.to), parent: parent?.from ?? -1, task: task?.[1] });
      }
      if (node.name !== "Link" && node.name !== "Image") {
        return;
      }
      if (overlaps(wikiIgnored, node.from, node.to)) {
        return;
      }
      const raw = content.slice(node.from, node.to);
      if (/^\[\^/.test(raw)) {
        return;
      }
      const url = node.node.getChild("URL");
      let link: string | undefined;
      let range: SourceRange | undefined;
      let kind: LinkCache["kind"] = "markdown";
      if (url) {
        link = markdownTarget(content.slice(url.from, url.to));
        range = { from: url.from, to: url.to };
      } else {
        const label = node.node.getChild("LinkLabel");
        const target = label ? content.slice(label.from, label.to) : /^\[([^\]]+)\]/.exec(raw)?.[1];
        const definition = target === undefined ? undefined : definitions.get(labelKey(target));
        if (definition) {
          link = definition.link;
          range = definition.range;
          kind = "reference";
        }
      }
      if (!link || !range || externalLink(link)) {
        return;
      }
      if (content[range.from] === "<" && content[range.to - 1] === ">") {
        range = { from: range.from + 1, to: range.to - 1 };
      }
      const entry: LinkCache = {
        kind, link, original: raw, displayText: /^!?\[([^\]]*)\]/.exec(raw)?.[1],
        position: position(node.from, node.to), targetPosition: position(range.from, range.to),
      };
      (node.name === "Image" ? cache.embeds : cache.links).push(entry);
    },
  });
  const ordinaryTables = tables.filter(table => !overlaps(cache.ignored, table.from)
    && !cache.footnotes.some(note => note.position.start.offset < table.to && note.position.end.offset > table.from));
  if (ordinaryTables.length) {
    const tableParagraph = (section: CachedMetadata["sections"][number]): boolean => {
      if (section.type !== "paragraph") { return false; }
      let low = 0, high = ordinaryTables.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (ordinaryTables[middle].from <= section.position.start.offset) { low = middle + 1; } else { high = middle; }
      }
      return low > 0 && ordinaryTables[low - 1].to >= section.position.end.offset;
    };
    // CRLF table source is a Paragraph in the unprojected tree. Give its whole
    // source one canonical table owner, shared by metadata and ID authoring.
    cache.sections = cache.sections.filter(section => !tableParagraph(section));
    for (let index = topLevelSections.length - 1; index >= 0; index--) { if (tableParagraph(topLevelSections[index])) { topLevelSections.splice(index, 1); } }
    for (const table of ordinaryTables) {
      const section = { type: "table", position: position(table.from, table.to) };
      cache.sections.push(section); topLevelSections.push(section);
    }
    cache.sections.sort((left, right) => left.position.start.offset - right.position.start.offset);
    topLevelSections.sort((left, right) => left.position.start.offset - right.position.start.offset);
  }
  const formattingLinks = formattingTree ? mergeRanges([...cache.links, ...cache.embeds].map(link => ({ from: link.position.start.offset, to: link.position.end.offset }))) : [];
  for (const match of content.matchAll(/#[\p{L}\p{N}_/-]+/gu)) {
    const previous = Array.from(content.slice(Math.max(0, match.index - 2), match.index)).at(-1) ?? "";
    if (validTag(match[0].slice(1)) && !/[\p{L}\p{N}_/#(]/u.test(previous) && !isEscaped(content, match.index) && !overlaps(cache.ignored, match.index, match.index + match[0].length)) {
      const inLink = formattingTree ? overlaps(formattingLinks, match.index) : [...cache.links, ...cache.embeds].some(link => match.index >= link.position.start.offset && match.index < link.position.end.offset);
      if (!inLink) {
        cache.tags.push({ tag: match[0], position: position(match.index, match.index + match[0].length) });
      }
    }
  }
  if (!formattingTree) { for (const match of content.matchAll(/(?:^|[ \t])\^([A-Za-z0-9-]+)[ \t]*\r?$/gm)) {
    const from = match.index + match[0].indexOf("^");
    if (overlaps(cache.ignored, from) || isEscaped(content, from)) {
      continue;
    }
    const lineStart = content.lastIndexOf("\n", from - 1) + 1;
    const ownLine = !content.slice(lineStart, from).trim();
    // A standalone marker follows a complete top-level block. The final nested
    // paragraph of a list/quote is later in the preorder section cache, but it
    // does not own a marker outside that container. Inline IDs keep their
    // established innermost-section behavior.
    const section = ownLine
      ? topLevelSections.filter(entry => entry.position.end.offset <= lineStart).at(-1)
      : cache.sections.filter(entry => entry.position.start.offset <= from && entry.position.end.offset >= from).at(-1);
    const start = section?.position.start.offset ?? lineStart;
    const end = section?.position.end.offset ?? from;
    cache.blocks[match[1]] = { id: match[1], position: position(start, end), idPosition: position(from, from + match[1].length + 1) };
  } }
  const formattingLabels = formattingTree ? new Set(cache.footnotes.map(note => note.labelPosition.start.offset)) : null;
  for (const match of content.matchAll(/\[\^([^\]\r\n]+)\]/g)) {
    if (!isEscaped(content, match.index) && !overlaps(cache.ignored, match.index, match.index + match[0].length) && !(formattingLabels ? formattingLabels.has(match.index) : cache.footnotes.some(note => note.labelPosition.start.offset === match.index))) {
      cache.footnoteRefs.push({ id: match[1], position: position(match.index, match.index + match[0].length) });
    }
  }
  const inlineLiterals: SourceRange[] = [...cache.ignored, ...cache.footnotes.map(note => ({ from: note.position.start.offset, to: note.position.end.offset }))];
  const inlineOpeners: SourceRange[] = [...wikiRanges];
  const inlineBlocks: SourceRange[] = [];
  tree.iterate({ enter(node) {
    if (inlineFootnoteBlock(node.name)) { inlineBlocks.push({ from: node.from, to: node.to }); }
    if (["URL", "Autolink", "LinkReference"].includes(node.name)) { inlineLiterals.push({ from: node.from, to: node.to }); }
    if (["Link", "Image"].includes(node.name)) { inlineOpeners.push({ from: node.from, to: node.to }); }
  } });
  const inlineCommentLiterals = mergeRanges(inlineLiterals);
  let inlineComment = -1;
  for (const marker of content.matchAll(/%%/g)) {
    if (isEscaped(content, marker.index) || overlaps(inlineCommentLiterals, marker.index, marker.index + 2)) { continue; }
    if (inlineComment < 0) { inlineComment = marker.index; }
    else { inlineLiterals.push({ from: inlineComment, to: marker.index + 2 }); inlineComment = -1; }
  }
  if (inlineComment >= 0) { inlineLiterals.push({ from: inlineComment, to: content.length }); }
  const reservedFootnotes = new Set([...cache.footnotes.map(note => note.id), ...cache.footnoteRefs.map(note => note.id)]);
  for (const inline of scanInlineFootnotes(content, inlineLiterals, inlineOpeners, inlineBlocks,
    cache.footnotes.map(note => ({ from: note.position.start.offset, to: note.position.end.offset })))) {
    const prefix = "inline:" + inline.from;
    let id = prefix;
    for (let index = 1; reservedFootnotes.has(id); index++) { id = prefix + ":" + index; }
    reservedFootnotes.add(id);
    const span = position(inline.from, inline.to);
    cache.footnotes.push({ id, content: inline.content, position: span, labelPosition: span, inline: true });
  }
  cache.footnotes.sort((a, b) => a.position.start.offset - b.position.start.offset);
  if (fullHeader && cache.frontmatter) {
    const visited = new WeakSet<object>();
    const collect = (value: unknown, path: (string | number)[]): void => {
      if (value !== null && typeof value === "object") {
        if (visited.has(value)) {
          return;
        }
        visited.add(value);
      }
      if (typeof value === "string") {
        const node = fullHeader.doc.getIn(path, true);
        const range = isScalar(node) ? node.range : undefined;
        const from = fullHeader.bodyFrom + (range?.[0] ?? 0);
        const to = fullHeader.bodyFrom + (range?.[1] ?? fullHeader.bodyTo - fullHeader.bodyFrom);
        for (const match of value.matchAll(/\[\[([^\]\r\n]+)\]\]/g)) {
          const { target, alias } = wikiTarget(match[1]);
          if (!target.trim() || externalLink(target)) {
            continue;
          }
          const found = content.indexOf(match[0], from);
          const exact = found >= from && found + match[0].length <= to;
          cache.frontmatterLinks.push({
            kind: "frontmatter", link: target.trim(), original: match[0], displayText: alias, propertyPath: path,
            position: exact ? position(found, found + match[0].length) : position(from, to),
          });
        }
      } else if (Array.isArray(value)) {
        value.forEach((entry, index) => collect(entry, [...path, index]));
      } else if (propertyObject(value)) {
        Object.entries(value).forEach(([key, entry]) => collect(entry, [...path, key]));
      }
    };
    Object.entries(cache.frontmatter).forEach(([key, value]) => collect(value, [key]));
  }
  cache.links.sort((left, right) => left.position.start.offset - right.position.start.offset);
  cache.embeds.sort((left, right) => left.position.start.offset - right.position.start.offset);
  structuralTrees.set(cache, tree);
  return cache;
}
