// ../continuation-context-menus-2026-12-30d/client/editor-formatting-context.ts
import { Text } from "@codemirror/state";
import { ensureSyntaxTree, language, StreamLanguage } from "@codemirror/language";
import { parser as htmlParser } from "@lezer/html";

// ../continuation-context-menus-2026-12-30d/client/markdown.ts
import { markdownLanguage } from "@codemirror/lang-markdown";
import { isAlias, isMap, isNode, isScalar, isSeq, parseDocument, visit } from "yaml";
var displayPattern = /\$\$(?!\$)((?:\\[\s\S]|(?!\$\$)[^\\\n])+?)\$\$/y;
var inlinePattern = /\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/y;
var closerPattern = /\$\$[ \t]*(?=\r?\n|$)/g;
var blankPattern = /\r?\n[ \t]*\r?\n/g;
function allMatches(pattern, text, from = 0) {
  const result = [];
  pattern.lastIndex = from;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    result.push({ index: match.index, end: match.index + match[0].length });
  }
  return result;
}
function firstAtLeast(items, position) {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = low + high >> 1;
    if (items[middle].index < position) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return items[low];
}
function matchInlineMath(src, offset = 0) {
  displayPattern.lastIndex = offset;
  const display = displayPattern.exec(src);
  if (display && display[1].trim() && !display[1].includes("`")) {
    return { raw: display[0], tex: display[1].trim(), display: true, block: false };
  }
  inlinePattern.lastIndex = offset;
  const inline = inlinePattern.exec(src);
  if (inline && !inline[1].includes("`")) {
    return { raw: inline[0], tex: inline[1], display: false, block: false };
  }
  return null;
}
function scanMath(text, excluded = [], atoms = []) {
  const spans = [];
  const blocked = mergeRanges([...excluded]);
  const atomic = [...atoms].sort((left, right) => left.from - right.from);
  const firstEnding = (ranges, position) => {
    let low = 0;
    let high = ranges.length;
    while (low < high) {
      const middle = low + high >> 1;
      if (ranges[middle].to <= position) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  };
  const within = (ranges, index2) => {
    const range = ranges[firstEnding(ranges, index2)];
    return range && range.from <= index2 ? range : void 0;
  };
  const closers = allMatches(closerPattern, text);
  const blanks = allMatches(blankPattern, text);
  let lineStart = 0;
  let lineEnd = -1;
  let index = 0;
  while (index < text.length) {
    const jump = within(blocked, index) ?? within(atomic, index);
    if (jump) {
      index = Math.max(jump.to, index + 1);
      continue;
    }
    const character = text[index];
    if (character === "\\") {
      index += 2;
      continue;
    }
    if (character !== "$") {
      index++;
      continue;
    }
    if (index > lineEnd) {
      lineStart = text.lastIndexOf("\n", index - 1) + 1;
      const newline = text.indexOf("\n", index);
      lineEnd = newline < 0 ? text.length : newline;
    }
    let match = null;
    let start = index;
    if (text[index + 1] === "$" && index - lineStart <= 3 && /^ *$/.test(text.slice(lineStart, index))) {
      const bodyStart = index + 2;
      const closer = firstAtLeast(closers, bodyStart);
      const blank = firstAtLeast(blanks, bodyStart);
      if (closer && !(blank && blank.index < closer.index)) {
        const tex = text.slice(bodyStart, closer.index).trim();
        if (tex) {
          match = { raw: text.slice(lineStart, closer.end), tex, display: true, block: true };
          start = lineStart;
        }
      }
      if (match && overlaps(blocked, index, start + match.raw.length)) {
        match = null;
        start = index;
      }
    }
    if (!match) {
      match = matchInlineMath(text, index);
    }
    if (match) {
      const to = start + match.raw.length;
      let partial = false;
      for (let at = firstEnding(atomic, start); at < atomic.length && atomic[at].from < to; at++) {
        if (!(start <= atomic[at].from && atomic[at].to <= to)) {
          partial = true;
          break;
        }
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
var individualWordCharacter = /[\u0f00\u0f40-\u0f47\u0f49-\u0f6c\u0f88-\u0f8c\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff\u4e00-\u9fd5]/u;
var groupedWordCharacter = new RegExp(`(?!${individualWordCharacter.source})(?=[\\u0000-\\uffff])\\p{L}|[-'\\u2019\\u0b80-\\u0bff]`, "u");
function sourcePositions(content) {
  const lines = [0];
  for (let index = 0; index < content.length; index++) {
    if (content[index] === "\n") {
      lines.push(index + 1);
    }
  }
  const location = (offset) => {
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
function markdownParseSource(content) {
  return content.includes("\r\n") ? content.replace(/\r(?=\n)/g, " ") : content;
}
function frontmatter(content) {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(content);
  if (!opening) {
    return null;
  }
  const closing = /^---[ \t]*(?:\r?\n|$)/gm;
  closing.lastIndex = opening[0].length;
  const end = closing.exec(content);
  const bodyTo = end?.index ?? content.length;
  const doc = parseDocument(content.slice(opening[0].length, bodyTo), { keepSourceTokens: true, uniqueKeys: true });
  const error = end ? doc.errors.map((issue) => issue.message).join("\n") : "Frontmatter has no closing --- delimiter.";
  return { from: 0, to: end ? end.index + end[0].length : content.length, bodyFrom: opening[0].length, bodyTo, doc, error: error || void 0 };
}
function propertyObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function frontmatterValue(header) {
  if (header.error) {
    throw new Error(header.error);
  }
  if (header.doc.contents !== null && !isMap(header.doc.contents)) {
    throw new Error("Frontmatter must be a mapping of property names to values.");
  }
  const value = header.doc.toJS({ maxAliasCount: 50 });
  if (value === null) {
    return {};
  }
  if (!propertyObject(value)) {
    throw new Error("Frontmatter must be a mapping of property names to values.");
  }
  return value;
}
function isEscaped(content, offset) {
  let slashes = 0;
  while (offset > 0 && content[--offset] === "\\") {
    slashes++;
  }
  return slashes % 2 === 1;
}
function mergeRanges(ranges) {
  const result = [];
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
function overlaps(ranges, from, to = from + 1) {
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
function validTag(tag) {
  return /^[\p{L}\p{N}_/-]+$/u.test(tag) && /[\p{L}_-]/u.test(tag);
}
function externalLink(link) {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(link);
}
function markdownTarget(value) {
  return value.replace(/^<([\s\S]*)>$/, "$1").replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, "$1").replace(/&(?:amp|quot|apos|lt|gt);|&#(?:x[\da-f]+|\d+);/gi, (entity) => {
    const named = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">" };
    if (Object.hasOwn(named, entity.toLowerCase())) {
      return named[entity.toLowerCase()];
    }
    const number = entity.slice(2, -1);
    const code = number[0].toLowerCase() === "x" ? Number.parseInt(number.slice(1), 16) : Number.parseInt(number, 10);
    return code > 0 && code <= 1114111 ? String.fromCodePoint(code) : "\uFFFD";
  });
}
function wikiTarget(value) {
  for (let index = 0; index < value.length; index++) {
    if (value[index] === "|" && !isEscaped(value, index)) {
      return { target: value.slice(0, index), alias: value.slice(index + 1).replace(/\\([|\\])/g, "$1") };
    }
  }
  return { target: value };
}
var MAX_INLINE_FOOTNOTE_SOURCE = 65536;
function inlineFootnoteBlock(name) {
  return name === "Paragraph" || name === "TableCell" || /^(?:ATX|Setext)Heading[1-6]$/.test(name);
}
function merged(ranges) {
  const result = [];
  for (const range of [...ranges].sort((a, b) => a.from - b.from || b.to - a.to)) {
    const previous = result.at(-1);
    if (previous && range.from <= previous.to) {
      previous.to = Math.max(previous.to, range.to);
    } else {
      result.push({ ...range });
    }
  }
  return result;
}
function scanInlineFootnotes(text, literalRanges, openerRanges = [], blockRanges, barrierRanges = []) {
  if (!text.includes("^[")) {
    return [];
  }
  if (!blockRanges) {
    const blocks2 = [];
    markdownLanguage.parser.parse(markdownParseSource(text)).iterate({ enter(node) {
      if (inlineFootnoteBlock(node.name)) {
        blocks2.push({ from: node.from, to: node.to });
      }
    } });
    blockRanges = blocks2;
  }
  const blocks = [...blockRanges].sort((a, b) => a.from - b.from || a.to - b.to);
  const barriers = merged(barrierRanges), literal = merged([...literalRanges, ...barriers]), protectedOpeners = merged(openerRanges), result = [];
  const brackets = [], linkLabels = [];
  let ignored = 0, protectedIndex = 0, block = 0, barrier = 0, start = -1, end = 0, bracketEnd = 0, depth = 0;
  let multiline = false, bracketMultiline = false, nested = false, discarded = false;
  for (let index = 0; index < text.length; index++) {
    while (block < blocks.length && blocks[block].to <= index) {
      block++;
    }
    while (barrier < barriers.length && barriers[barrier].to <= index) {
      barrier++;
    }
    if (start >= 0 && index >= end) {
      start = -1;
      brackets.length = 0;
    }
    if (index >= bracketEnd) {
      brackets.length = 0;
    }
    if (start >= 0 && index - start >= MAX_INLINE_FOOTNOTE_SOURCE) {
      discarded = true;
    }
    while (ignored < literal.length && literal[ignored].to <= index) {
      ignored++;
    }
    while (protectedIndex < protectedOpeners.length && protectedOpeners[protectedIndex].to <= index) {
      protectedIndex++;
    }
    const range = literal[ignored];
    if (range && range.from <= index) {
      if (start >= 0 && range.to > end) {
        start = -1;
        brackets.length = 0;
      }
      index = range.to - 1;
      continue;
    }
    const protectedRange = protectedOpeners[protectedIndex];
    if (start < 0 && protectedRange && protectedRange.from <= index) {
      index = protectedRange.to - 1;
      continue;
    }
    const character = text[index];
    if (character === "\r" || character === "\n") {
      if (!multiline || character === "\r" && text[index + 1] !== "\n") {
        start = -1;
      }
      if (!bracketMultiline || character === "\r" && text[index + 1] !== "\n") {
        brackets.length = 0;
      }
      continue;
    }
    if (character === "\\") {
      if (text[index + 1] !== "\r" && text[index + 1] !== "\n") {
        index++;
      }
      continue;
    }
    if (start < 0) {
      if (character === "^" && text[index + 1] === "[") {
        start = index;
        depth = 1;
        nested = false;
        discarded = false;
        multiline = blocks[block]?.from <= index;
        end = multiline ? blocks[block].to : text.length;
        if (barriers[barrier]?.from > index) {
          end = Math.min(end, barriers[barrier].from);
        }
        index++;
      } else if (character === "[") {
        bracketMultiline = blocks[block]?.from <= index;
        bracketEnd = bracketMultiline ? blocks[block].to : text.length;
        brackets.push(index);
      } else if (character === "]") {
        const from = brackets.pop();
        if (from !== void 0 && (text[index + 1] === "(" || text[index + 1] === "[")) {
          linkLabels.push({ from, to: index + 1 });
        }
      }
      continue;
    }
    if (character === "^" && text[index + 1] === "[") {
      nested = true;
    }
    if (character === "[") {
      depth++;
    } else if (character === "]" && --depth === 0) {
      if (!discarded && !nested && index + 1 - start <= MAX_INLINE_FOOTNOTE_SOURCE) {
        const content = text.slice(start + 2, index);
        if (content.trim()) {
          result.push({ from: start, to: index + 1, content });
        }
      }
      start = -1;
    }
  }
  const labels = merged(linkLabels);
  let label = 0;
  return result.filter((note) => {
    while (label < labels.length && labels[label].to <= note.from) {
      label++;
    }
    return !labels[label] || labels[label].from > note.from;
  });
}
function readFootnotes(content, position, excluded) {
  const result = [];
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
function parseMarkdown(content) {
  const position = sourcePositions(content);
  const cache = { headings: [], links: [], embeds: [], tags: [], blocks: /* @__PURE__ */ Object.create(null), frontmatterLinks: [], footnotes: [], footnoteRefs: [], sections: [], listItems: [], ignored: [], literal: [], math: [], errors: [] };
  const topLevelSections = [];
  const header = frontmatter(content);
  const excluded = header ? [{ from: header.from, to: header.to }] : [];
  for (const comment of content.matchAll(/<!--[\s\S]*?(?:-->|$)/g)) {
    excluded.push({ from: comment.index, to: comment.index + comment[0].length });
  }
  if (header) {
    cache.frontmatterPosition = position(header.from, header.to);
    try {
      cache.frontmatter = frontmatterValue(header);
    } catch (error) {
      cache.errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  const source = markdownParseSource(header ? content.slice(0, header.to).replace(/[^\r\n]/g, " ") + content.slice(header.to) : content);
  const tree = markdownLanguage.parser.parse(source);
  const tableSource = source.includes("|") ? source.replace(/^[ \t|:-]+$/gm, (line) => {
    let end = line.length;
    while (end > 0 && (line[end - 1] === " " || line[end - 1] === "	")) {
      end--;
    }
    return end < line.length && line[end - 1] === "|" && line.includes("-") ? line.slice(0, end - 1) + " " + line.slice(end) : line;
  }) : source;
  const tableTree = tableSource === source ? tree : markdownLanguage.parser.parse(tableSource);
  const tables = [];
  tableTree.iterate({ enter(node) {
    if (node.name === "Table" && node.node.parent?.name === "Document") {
      tables.push({ from: node.from, to: node.to });
      return false;
    }
  } });
  const code = [];
  tree.iterate({
    enter(node) {
      if (["FencedCode", "CodeBlock", "InlineCode", "HTMLBlock", "HTMLTag", "CommentBlock"].includes(node.name)) {
        code.push({ from: node.from, to: node.to });
        return false;
      }
    }
  });
  const initial = mergeRanges([...excluded, ...code.filter((range) => !/^[ \t]/.test(content.slice(range.from, range.to)))]);
  cache.footnotes = readFootnotes(content, position, initial);
  for (const range of code) {
    const lineStart = content.lastIndexOf("\n", range.from - 1) + 1;
    const indentation = content.slice(lineStart, range.from);
    const continuation = /^(?: {4}|\t)$/.test(indentation) && cache.footnotes.some((note) => note.position.start.offset < range.from && note.position.end.offset >= range.to - 1);
    if (!continuation) {
      excluded.push(range);
    }
  }
  cache.literal = mergeRanges(excluded);
  const wikiAtoms = [];
  for (const match of content.matchAll(/(!?)\[\[([^\]\r\n]+)\]\]/g)) {
    if (isEscaped(content, match.index) || overlaps(cache.literal, match.index, match.index + match[0].length)) {
      continue;
    }
    const { target, alias } = wikiTarget(match[2]);
    if (target.trim() && !externalLink(target)) {
      wikiAtoms.push({ match, target, alias });
    }
  }
  const atomRanges = wikiAtoms.map(({ match }) => ({ from: match.index, to: match.index + match[0].length }));
  cache.math = scanMath(content, cache.literal, atomRanges).map((span) => ({ from: span.from, to: span.to }));
  cache.ignored = mergeRanges([...excluded, ...cache.math]);
  const definitions = /* @__PURE__ */ new Map();
  const labelKey = (value) => value.replace(/^\[|\]$/g, "").trim().replace(/\s+/g, " ").toLowerCase();
  tree.iterate({
    enter(node) {
      if (node.name === "LinkReference" && !overlaps(cache.ignored, node.from) && !/^[ \t]*\[\^/.test(content.slice(node.from, node.to))) {
        const label = node.node.getChild("LinkLabel");
        const url = node.node.getChild("URL");
        if (label && url) {
          definitions.set(labelKey(content.slice(label.from, label.to)), { link: markdownTarget(content.slice(url.from, url.to)), range: { from: url.from, to: url.to } });
        }
      }
    }
  });
  const wikiRanges = [];
  for (const { match, target, alias } of wikiAtoms) {
    const index = match.index;
    if (overlaps(cache.ignored, index, index + match[0].length)) {
      continue;
    }
    const from = index + match[1].length + 2;
    const entry = {
      kind: "wiki",
      link: target.trim(),
      original: match[0],
      displayText: alias,
      position: position(index, index + match[0].length),
      targetPosition: position(from, from + target.length)
    };
    (match[1] ? cache.embeds : cache.links).push(entry);
    wikiRanges.push({ from: index, to: index + match[0].length });
  }
  const wikiIgnored = mergeRanges(wikiRanges);
  tree.iterate({
    enter(node) {
      if (["FencedCode", "CodeBlock"].includes(node.name) && node.from >= (header?.to ?? 0)) {
        const section = { type: "code", position: position(node.from, node.to) };
        cache.sections.push(section);
        if (node.node.parent?.name === "Document") {
          topLevelSections.push(section);
        }
      }
      if (overlaps(cache.ignored, node.from)) {
        return;
      }
      const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(node.name);
      if (heading) {
        const text = content.slice(node.from, node.to).replace(/\r$/, "");
        const value = node.name.startsWith("ATX") ? text.replace(/^#{1,6}[ \t]*/, "").replace(/[ \t]+#+[ \t]*$/, "").trim() : text.replace(/\r?\n {0,3}[=-]+[ \t]*$/, "").replace(/\r?\n/g, " ").trim();
        cache.headings.push({ heading: value, level: Number(heading[1]), position: position(node.from, node.to) });
      }
      if (["Paragraph", "FencedCode", "CodeBlock", "Blockquote", "BulletList", "OrderedList"].includes(node.name) || heading) {
        const section = { type: heading ? "heading" : node.name === "Paragraph" ? "paragraph" : node.name.endsWith("Code") || node.name === "CodeBlock" ? "code" : node.name.toLowerCase(), position: position(node.from, node.to) };
        cache.sections.push(section);
        if (node.node.parent?.name === "Document") {
          topLevelSections.push(section);
        }
      }
      if (node.name === "ListItem") {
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
      let link;
      let range;
      let kind = "markdown";
      if (url) {
        link = markdownTarget(content.slice(url.from, url.to));
        range = { from: url.from, to: url.to };
      } else {
        const label = node.node.getChild("LinkLabel");
        const target = label ? content.slice(label.from, label.to) : /^\[([^\]]+)\]/.exec(raw)?.[1];
        const definition = target === void 0 ? void 0 : definitions.get(labelKey(target));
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
      const entry = {
        kind,
        link,
        original: raw,
        displayText: /^!?\[([^\]]*)\]/.exec(raw)?.[1],
        position: position(node.from, node.to),
        targetPosition: position(range.from, range.to)
      };
      (node.name === "Image" ? cache.embeds : cache.links).push(entry);
    }
  });
  const ordinaryTables = tables.filter((table) => !overlaps(cache.ignored, table.from) && !cache.footnotes.some((note) => note.position.start.offset < table.to && note.position.end.offset > table.from));
  if (ordinaryTables.length) {
    const tableParagraph = (section) => {
      if (section.type !== "paragraph") {
        return false;
      }
      let low = 0, high = ordinaryTables.length;
      while (low < high) {
        const middle = low + high >> 1;
        if (ordinaryTables[middle].from <= section.position.start.offset) {
          low = middle + 1;
        } else {
          high = middle;
        }
      }
      return low > 0 && ordinaryTables[low - 1].to >= section.position.end.offset;
    };
    cache.sections = cache.sections.filter((section) => !tableParagraph(section));
    for (let index = topLevelSections.length - 1; index >= 0; index--) {
      if (tableParagraph(topLevelSections[index])) {
        topLevelSections.splice(index, 1);
      }
    }
    for (const table of ordinaryTables) {
      const section = { type: "table", position: position(table.from, table.to) };
      cache.sections.push(section);
      topLevelSections.push(section);
    }
    cache.sections.sort((left, right) => left.position.start.offset - right.position.start.offset);
    topLevelSections.sort((left, right) => left.position.start.offset - right.position.start.offset);
  }
  for (const match of content.matchAll(/#[\p{L}\p{N}_/-]+/gu)) {
    const previous = Array.from(content.slice(Math.max(0, match.index - 2), match.index)).at(-1) ?? "";
    if (validTag(match[0].slice(1)) && !/[\p{L}\p{N}_/#(]/u.test(previous) && !isEscaped(content, match.index) && !overlaps(cache.ignored, match.index, match.index + match[0].length)) {
      const inLink = [...cache.links, ...cache.embeds].some((link) => match.index >= link.position.start.offset && match.index < link.position.end.offset);
      if (!inLink) {
        cache.tags.push({ tag: match[0], position: position(match.index, match.index + match[0].length) });
      }
    }
  }
  for (const match of content.matchAll(/(?:^|[ \t])\^([A-Za-z0-9-]+)[ \t]*\r?$/gm)) {
    const from = match.index + match[0].indexOf("^");
    if (overlaps(cache.ignored, from) || isEscaped(content, from)) {
      continue;
    }
    const lineStart = content.lastIndexOf("\n", from - 1) + 1;
    const ownLine = !content.slice(lineStart, from).trim();
    const section = ownLine ? topLevelSections.filter((entry) => entry.position.end.offset <= lineStart).at(-1) : cache.sections.filter((entry) => entry.position.start.offset <= from && entry.position.end.offset >= from).at(-1);
    const start = section?.position.start.offset ?? lineStart;
    const end = section?.position.end.offset ?? from;
    cache.blocks[match[1]] = { id: match[1], position: position(start, end), idPosition: position(from, from + match[1].length + 1) };
  }
  for (const match of content.matchAll(/\[\^([^\]\r\n]+)\]/g)) {
    if (!isEscaped(content, match.index) && !overlaps(cache.ignored, match.index, match.index + match[0].length) && !cache.footnotes.some((note) => note.labelPosition.start.offset === match.index)) {
      cache.footnoteRefs.push({ id: match[1], position: position(match.index, match.index + match[0].length) });
    }
  }
  const inlineLiterals = [...cache.ignored, ...cache.footnotes.map((note) => ({ from: note.position.start.offset, to: note.position.end.offset }))];
  const inlineOpeners = [...wikiRanges];
  const inlineBlocks = [];
  tree.iterate({ enter(node) {
    if (inlineFootnoteBlock(node.name)) {
      inlineBlocks.push({ from: node.from, to: node.to });
    }
    if (["URL", "Autolink", "LinkReference"].includes(node.name)) {
      inlineLiterals.push({ from: node.from, to: node.to });
    }
    if (["Link", "Image"].includes(node.name)) {
      inlineOpeners.push({ from: node.from, to: node.to });
    }
  } });
  const inlineCommentLiterals = mergeRanges(inlineLiterals);
  let inlineComment = -1;
  for (const marker of content.matchAll(/%%/g)) {
    if (isEscaped(content, marker.index) || overlaps(inlineCommentLiterals, marker.index, marker.index + 2)) {
      continue;
    }
    if (inlineComment < 0) {
      inlineComment = marker.index;
    } else {
      inlineLiterals.push({ from: inlineComment, to: marker.index + 2 });
      inlineComment = -1;
    }
  }
  if (inlineComment >= 0) {
    inlineLiterals.push({ from: inlineComment, to: content.length });
  }
  const reservedFootnotes = /* @__PURE__ */ new Set([...cache.footnotes.map((note) => note.id), ...cache.footnoteRefs.map((note) => note.id)]);
  for (const inline of scanInlineFootnotes(
    content,
    inlineLiterals,
    inlineOpeners,
    inlineBlocks,
    cache.footnotes.map((note) => ({ from: note.position.start.offset, to: note.position.end.offset }))
  )) {
    const prefix = "inline:" + inline.from;
    let id = prefix;
    for (let index = 1; reservedFootnotes.has(id); index++) {
      id = prefix + ":" + index;
    }
    reservedFootnotes.add(id);
    const span = position(inline.from, inline.to);
    cache.footnotes.push({ id, content: inline.content, position: span, labelPosition: span, inline: true });
  }
  cache.footnotes.sort((a, b) => a.position.start.offset - b.position.start.offset);
  if (header && cache.frontmatter) {
    const visited = /* @__PURE__ */ new WeakSet();
    const collect = (value, path) => {
      if (value !== null && typeof value === "object") {
        if (visited.has(value)) {
          return;
        }
        visited.add(value);
      }
      if (typeof value === "string") {
        const node = header.doc.getIn(path, true);
        const range = isScalar(node) ? node.range : void 0;
        const from = header.bodyFrom + (range?.[0] ?? 0);
        const to = header.bodyFrom + (range?.[1] ?? header.bodyTo - header.bodyFrom);
        for (const match of value.matchAll(/\[\[([^\]\r\n]+)\]\]/g)) {
          const { target, alias } = wikiTarget(match[1]);
          if (!target.trim() || externalLink(target)) {
            continue;
          }
          const found = content.indexOf(match[0], from);
          const exact = found >= from && found + match[0].length <= to;
          cache.frontmatterLinks.push({
            kind: "frontmatter",
            link: target.trim(),
            original: match[0],
            displayText: alias,
            propertyPath: path,
            position: exact ? position(found, found + match[0].length) : position(from, to)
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
  return cache;
}

// ../continuation-context-menus-2026-12-30d/client/editor-formatting-context.ts
var MAX_CLEAR_SOURCE = 1048576;
var horizontal = (value) => value === " " || value === "	";
var punctuation = (value) => /[\p{P}\p{S}]/u.test(value);
function hasMarkdownFormattingGrammar(state) {
  const active = state.facet(language);
  return Boolean(active && !(active instanceof StreamLanguage) && active.name === "markdown");
}
function insertMarkdownTable(state) {
  let at = state.selection.main.anchor;
  const line = state.doc.lineAt(at), prefix = line.text.length ? "\n\n" : "\n";
  if (line.text.length) {
    at = line.to;
  }
  return { changes: { from: at, insert: Text.of((prefix + "|     |     |\n| --- | --- |\n|     |     |\n").split("\n")) }, selection: { anchor: at + prefix.length + 1 } };
}
function clearMarkdownFormatting(state) {
  const selected = state.selection.ranges.filter((range) => !range.empty);
  if (!selected.length || state.doc.length > MAX_CLEAR_SOURCE || !hasMarkdownFormattingGrammar(state)) {
    return null;
  }
  const tree = ensureSyntaxTree(state, state.doc.length, 50);
  if (!tree || tree.length !== state.doc.length || tree.topNode.name !== "Document") {
    return null;
  }
  const source = state.doc.toString(), cache = parseMarkdown(source), marks = [], literal = [];
  const html = [], rawHtml = [], destinations = [];
  const atoms = [...cache.links, ...cache.embeds].filter((link) => link.kind === "wiki").map((link) => ({ from: link.position.start.offset, to: link.position.end.offset }));
  const footnotes = [...cache.footnoteRefs.map((reference) => reference.position), ...cache.footnotes.map((note) => note.labelPosition)];
  const footnoteAtoms = footnotes.map((position) => ({ from: position.start.offset, to: position.end.offset }));
  const inlineFootnoteBrackets = new Set(cache.footnotes.filter((note) => note.inline).flatMap((note) => [note.position.start.offset + 1, note.position.end.offset - 1]));
  const add = (from, to) => {
    if (to > from) {
      marks.push({ from, to });
    }
  };
  const skip = (from, to) => {
    literal.push({ from, to });
  };
  const quoteAncestor = (node) => {
    for (let parent = node.parent; parent; parent = parent.parent) {
      if (parent.name === "Blockquote") {
        return true;
      }
    }
    return false;
  };
  const htmlBlock = (from, to) => {
    const value = source.slice(from, to);
    htmlParser.parse(value).iterate({ enter(node) {
      if (node.name === "Element") {
        const opening = node.node.getChild("OpenTag"), markdown2 = opening?.getChildren("Attribute").some((attribute) => {
          const name = attribute.getChild("AttributeName"), content = attribute.getChild("AttributeValue");
          return name && content && value.slice(name.from, name.to).toLowerCase() === "markdown" && value.slice(content.from, content.to).replace(/^['"]|['"]$/g, "") === "1";
        });
        if (!markdown2) {
          skip(from + node.from, from + node.to);
          rawHtml.push({ from: from + node.from, to: from + node.to });
          return false;
        }
      }
      if (["OpenTag", "CloseTag", "SelfClosingTag", "Comment", "ProcessingInst", "DoctypeDecl"].includes(node.name)) {
        skip(from + node.from, from + node.to);
        rawHtml.push({ from: from + node.from, to: from + node.to });
        return false;
      }
    } });
  };
  tree.iterate({ enter(node) {
    if (overlaps(atoms, node.from, node.to) && atoms.some((atom) => atom.from <= node.from && atom.to >= node.to)) {
      return false;
    }
    if (["Frontmatter", "CodeBlock"].includes(node.name)) {
      skip(node.from, node.to);
      return false;
    }
    if (node.name === "HTMLBlock" || node.name === "CommentBlock") {
      htmlBlock(node.from, node.to);
      return false;
    }
    if (node.name === "HTMLTag") {
      html.push({ from: node.from, to: node.to, text: source.slice(node.from, node.to) });
      skip(node.from, node.to);
      return false;
    }
    if (node.name === "FencedCode" || node.name === "InlineCode") {
      for (const mark of node.node.getChildren("CodeMark")) {
        const to = node.name === "FencedCode" ? state.doc.lineAt(mark.from).to : mark.to;
        add(mark.from, to);
      }
      skip(node.from, node.to);
      return false;
    }
    if (node.name === "URL" || node.name === "LinkTitle") {
      destinations.push({ from: node.from, to: node.to });
      return false;
    }
    if (node.name === "HeaderMark" || node.name === "QuoteMark" || node.name === "ListMark") {
      if ((node.name === "HeaderMark" || node.name === "ListMark") && quoteAncestor(node.node)) {
        skip(node.from, node.to);
        return false;
      }
      let to = node.to;
      if (node.name === "HeaderMark") {
        if (node.node.parent?.name.startsWith("ATXHeading") && node.node.parent.firstChild?.from === node.from && horizontal(source[to])) {
          to++;
        }
      } else {
        while (horizontal(source[to])) {
          to++;
        }
      }
      add(node.from, to);
      skip(node.from, to);
      return false;
    }
    if (node.name === "TaskMarker") {
      if (!quoteAncestor(node.node)) {
        add(node.from, node.to);
        skip(node.from, node.to);
      }
      return false;
    }
    if (node.name === "LinkMark" && !overlaps(footnoteAtoms, node.from, node.to) && !inlineFootnoteBrackets.has(node.from)) {
      if (source.slice(node.from, node.to) === "![") {
        add(node.from, node.from + 1);
        add(node.from + 1, node.to);
      } else {
        add(node.from, node.to);
      }
    }
    if (node.name === "LinkLabel" && node.node.parent?.name === "LinkReference" && !overlaps(footnoteAtoms, node.from, node.to)) {
      add(node.from, node.from + 1);
      add(node.to - 1, node.to + (source[node.to] === ":" ? 1 : 0));
    }
  } });
  const elements = [];
  const empty = /* @__PURE__ */ new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
  for (const tag of html) {
    const match = /^<(\/?)([a-z][\w:-]*)\b/i.exec(tag.text);
    if (!match) {
      continue;
    }
    const name = match[2].toLowerCase();
    if (match[1]) {
      const index = elements.findLastIndex((element) => element.name === name);
      if (index < 0) {
        continue;
      }
      const opening = elements[index];
      elements.splice(index);
      if (!opening.markdown) {
        skip(opening.from, tag.to);
        rawHtml.push({ from: opening.from, to: tag.to });
      }
    } else if (!empty.has(name) && !/\/\s*>$/.test(tag.text)) {
      elements.push({ name, from: tag.from, markdown: /\bmarkdown\s*=\s*['"]?1(?:['"\s>]|$)/i.test(tag.text) });
    }
  }
  for (const element of elements) {
    if (!element.markdown) {
      skip(element.from, source.length);
      rawHtml.push({ from: element.from, to: source.length });
    }
  }
  if (cache.frontmatterPosition) {
    skip(cache.frontmatterPosition.start.offset, cache.frontmatterPosition.end.offset);
  }
  for (const match of source.matchAll(/!?\[\[[^\r\n]*?\]\]/g)) {
    const from = match.index, to = from + match[0].length;
    if (!isEscaped(source, from) && !overlaps(literal, from, to) && !atoms.some((atom) => atom.from === from && atom.to === to)) {
      atoms.push({ from, to });
    }
  }
  literal.push(...atoms);
  const math = scanMath(source, literal, [...atoms, ...destinations]), opaque = mergeRanges([...rawHtml, ...atoms, ...math]);
  const ordinaryMarks = marks.filter((mark) => !overlaps(opaque, mark.from, mark.to));
  marks.length = 0;
  marks.push(...ordinaryMarks);
  for (const span of math) {
    const from = source.indexOf("$", span.from), size = source.startsWith("$$", from) ? 2 : 1;
    add(from, from + size);
    add(span.to - size, span.to);
    skip(span.from, span.to);
  }
  literal.push(...destinations);
  for (const reference of cache.footnoteRefs) {
    if (overlaps(literal, reference.position.start.offset, reference.position.end.offset)) {
      continue;
    }
    add(reference.position.start.offset, reference.position.start.offset + 2);
    add(reference.position.end.offset - 1, reference.position.end.offset);
    skip(reference.position.start.offset, reference.position.end.offset);
  }
  for (const note of cache.footnotes) {
    if (note.inline || overlaps(literal, note.labelPosition.start.offset, note.labelPosition.end.offset)) {
      continue;
    }
    add(note.labelPosition.start.offset, note.labelPosition.start.offset + 2);
    const to = note.labelPosition.end.offset;
    add(to - 1, to + (source[to] === ":" ? 1 : 0));
  }
  const tagStarts = new Set(cache.tags.map((tag) => tag.position.start.offset));
  const blocked = mergeRanges(literal), inlineMarks = [];
  const wikiStarts = new Map(atoms.map((atom) => [atom.from, atom]));
  let block = 0, emphasis = "", strong = "", highlight = false, strike = false, linkText = false;
  const flanking = (at, end) => {
    const before = source[at - 1] ?? " ", after = source[end] ?? " ";
    return { before, after, left: !/\s/.test(after) && (!punctuation(after) || /\s/.test(before) || punctuation(before)), right: !/\s/.test(before) && (!punctuation(before) || /\s/.test(after) || punctuation(after)) };
  };
  const wikiFormatting = (atom) => {
    for (let at = atom.from + (source[atom.from] === "!" ? 3 : 2); at < atom.to - 2; at++) {
      const character = source[at];
      if (character === "\\") {
        at++;
        continue;
      }
      let end = at + 1;
      while (end - at < 3 && source[end] === character) {
        end++;
      }
      const count = end - at, side = flanking(at, end);
      const em = count % 2 && (!emphasis && side.left && (character === "*" || !side.right || punctuation(side.before)) || emphasis === character && side.right && (character === "*" || !side.left || punctuation(side.after)));
      const bold = count > 1 && (!strong && side.left && (character === "*" || !side.right || punctuation(side.before)) || strong === character && side.right && (character === "*" || !side.left || punctuation(side.after)));
      if ((character === "*" || character === "_") && (em || bold) || character === "`") {
        inlineMarks.push({ from: at, to: at + 1 });
      } else if ((character === "=" || character === "~") && count >= 2 && ((character === "=" ? highlight : strike) || !/\s/.test(side.after) && (character !== "=" || side.after !== ">"))) {
        inlineMarks.push({ from: at, to: at + 1 });
      } else if (character === "%" && source[at + 1] === "%") {
        inlineMarks.push({ from: at, to: at + 2 });
        at++;
      }
    }
  };
  for (let at = 0; at < source.length; ) {
    while (block < blocked.length && blocked[block].to <= at) {
      block++;
    }
    if (block < blocked.length && blocked[block].from <= at) {
      const wiki = wikiStarts.get(at);
      if (wiki && !overlaps(rawHtml, wiki.from, wiki.to)) {
        wikiFormatting(wiki);
        at = wiki.to;
      } else {
        at = blocked[block].to;
      }
      continue;
    }
    const character = source[at];
    if (character === "\n") {
      const next = source.indexOf("\n", at + 1), line = source.slice(at + 1, next < 0 ? source.length : next);
      if (!line.trim()) {
        emphasis = strong = "";
        highlight = strike = linkText = false;
      }
      at++;
      continue;
    }
    if (character === "\\") {
      at += 2;
      continue;
    }
    if (character === "!" && source[at + 1] === "[") {
      inlineMarks.push({ from: at, to: at + 1 });
      at++;
      continue;
    }
    if ((character === "[" || character === "]") && inlineFootnoteBrackets.has(at)) {
      at++;
      continue;
    }
    if (character === "[") {
      inlineMarks.push({ from: at, to: at + 1 });
      linkText = true;
      at++;
      continue;
    }
    if (character === "]" && linkText) {
      inlineMarks.push({ from: at, to: at + 1 });
      linkText = false;
      const opener = source[at + 1], closer = opener === "(" ? ")" : opener === "[" ? "]" : "";
      if (closer) {
        let depth = 1, end = at + 2;
        for (; end < source.length && source[end] !== "\n"; end++) {
          globalThis.__clearReviewCounts.linkVisits++;
          if (source[end] === "\\") {
            end++;
            continue;
          }
          if (source[end] === opener) {
            depth++;
          } else if (source[end] === closer && --depth === 0) {
            break;
          }
        }
        if (depth === 0) {
          inlineMarks.push({ from: at + 1, to: at + 2 }, { from: end, to: end + 1 });
          at = end + 1;
          continue;
        }
      }
      at++;
      continue;
    }
    if (character === "#" && tagStarts.has(at) && !linkText) {
      inlineMarks.push({ from: at, to: at + 1 });
      at++;
      continue;
    }
    if (character === "`" && !isEscaped(source, at)) {
      let end = at + 1;
      while (source[end] === "`") {
        end++;
      }
      inlineMarks.push({ from: at, to: end });
      const newline = source.indexOf("\n", end);
      at = newline < 0 ? source.length : newline;
      continue;
    }
    if (character === "%" && source[at + 1] === "%") {
      inlineMarks.push({ from: at, to: at + 2 });
      at += 2;
      continue;
    }
    if (character === "=" || character === "~") {
      let end = at + 1;
      while (source[end] === character) {
        end++;
      }
      if (end - at >= 2) {
        const active = character === "=" ? highlight : strike, after = source[end] ?? " ";
        if (active || !/\s/.test(after) && (character !== "=" || after !== ">")) {
          inlineMarks.push({ from: at, to: end });
          if (character === "=") {
            highlight = !highlight;
          } else {
            strike = !strike;
          }
        }
      }
      at = end;
      continue;
    }
    if (character === "*" || character === "_") {
      let end = at + 1;
      while (end - at < 3 && source[end] === character) {
        end++;
      }
      const count = end - at, { before, after, left, right } = flanking(at, end);
      let changed = false;
      if (count % 2) {
        if (!emphasis && left && (character === "*" || !right || punctuation(before))) {
          emphasis = character;
          changed = true;
        } else if (emphasis === character && right && (character === "*" || !left || punctuation(after))) {
          emphasis = "";
          changed = true;
        }
      }
      if (count > 1) {
        if (!strong && left && (character === "*" || !right || punctuation(before))) {
          strong = character;
          changed = true;
        } else if (strong === character && right && (character === "*" || !left || punctuation(after))) {
          strong = "";
          changed = true;
        }
      }
      if (changed) {
        inlineMarks.push({ from: at, to: end });
      }
      at = end;
      continue;
    }
    at++;
  }
  marks.push(...inlineMarks);
  const changes = mergeRanges(marks.filter((mark) => {
    let low = 0, high = selected.length;
    while (low < high) {
      const middle = low + high >>> 1;
      if (selected[middle].to < mark.from) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low < selected.length && selected[low].from <= mark.to;
  }));
  return changes.length ? { changes: changes.map((range) => ({ ...range, insert: "" })) } : null;
}

// ../continuation-context-menus-2026-12-30d/client/editor-language.ts
import { markdown, markdownLanguage as markdownLanguage3 } from "@codemirror/lang-markdown";
import { NodeProp, parseMixed as parseMixed2 } from "@lezer/common";

// ../continuation-context-menus-2026-12-30d/client/code-highlighting.ts
import { highlightTree, tagHighlighter, tags } from "@lezer/highlight";
import { cssLanguage } from "@codemirror/lang-css";
import { htmlLanguage } from "@codemirror/lang-html";
import { javascriptLanguage, jsxLanguage, tsxLanguage, typescriptLanguage } from "@codemirror/lang-javascript";
import { markdownLanguage as markdownLanguage2 } from "@codemirror/lang-markdown";
import { StreamLanguage as StreamLanguage2 } from "@codemirror/language";
import { c, cpp, csharp, dart, java, kotlin, objectiveC, scala } from "@codemirror/legacy-modes/mode/clike";
import { clojure } from "@codemirror/legacy-modes/mode/clojure";
import { cmake } from "@codemirror/legacy-modes/mode/cmake";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { erlang } from "@codemirror/legacy-modes/mode/erlang";
import { go } from "@codemirror/legacy-modes/mode/go";
import { haskell } from "@codemirror/legacy-modes/mode/haskell";
import { julia } from "@codemirror/legacy-modes/mode/julia";
import { groovy } from "@codemirror/legacy-modes/mode/groovy";
import { pascal } from "@codemirror/legacy-modes/mode/pascal";
import { vb } from "@codemirror/legacy-modes/mode/vb";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { nginx } from "@codemirror/legacy-modes/mode/nginx";
import { perl } from "@codemirror/legacy-modes/mode/perl";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { python } from "@codemirror/legacy-modes/mode/python";
import { r } from "@codemirror/legacy-modes/mode/r";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { rust } from "@codemirror/legacy-modes/mode/rust";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { standardSQL } from "@codemirror/legacy-modes/mode/sql";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { xml } from "@codemirror/legacy-modes/mode/xml";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
var MAX_CODE_HIGHLIGHT_CHARACTERS = 65536;
var MAX_CODE_HIGHLIGHT_VIEW_CHARACTERS = 262144;
var MAX_CODE_HIGHLIGHT_BLOCKS = 64;
var languages = /* @__PURE__ */ new Map();
function findLanguage(info) {
  return languages.get(info.trim().split(/\s+/)[0].toLowerCase());
}
function codeLanguageParser(info) {
  return findLanguage(info)?.parser ?? null;
}
function register(name, parser, aliases) {
  for (const alias of [name, ...aliases]) {
    languages.set(alias, { name, parser });
  }
}
register("javascript", javascriptLanguage.parser, ["js", "mjs", "cjs"]);
register("typescript", typescriptLanguage.parser, ["ts", "mts", "cts"]);
register("jsx", jsxLanguage.parser, []);
register("tsx", tsxLanguage.parser, []);
register("json", javascriptLanguage.parser.configure({ top: "SingleExpression" }), ["jsonc"]);
register("html", htmlLanguage.parser, ["htm"]);
register("css", cssLanguage.parser, []);
register("markdown", markdownLanguage2.parser, ["md"]);
register("c", StreamLanguage2.define(c).parser, ["h"]);
register("cpp", StreamLanguage2.define(cpp).parser, ["c++", "cc", "cxx", "hpp", "hxx"]);
register("csharp", StreamLanguage2.define(csharp).parser, ["cs", "c#"]);
register("java", StreamLanguage2.define(java).parser, []);
register("python", StreamLanguage2.define(python).parser, ["py", "python3"]);
register("rust", StreamLanguage2.define(rust).parser, ["rs"]);
register("shell", StreamLanguage2.define(shell).parser, ["sh", "bash"]);
register("powershell", StreamLanguage2.define(powerShell).parser, ["ps1", "pwsh"]);
register("yaml", StreamLanguage2.define(yaml).parser, ["yml"]);
register("sql", StreamLanguage2.define(standardSQL).parser, []);
register("go", StreamLanguage2.define(go).parser, ["golang"]);
register("kotlin", StreamLanguage2.define(kotlin).parser, ["kt", "kts"]);
register("swift", StreamLanguage2.define(swift).parser, []);
register("ruby", StreamLanguage2.define(ruby).parser, ["rb"]);
register("lua", StreamLanguage2.define(lua).parser, []);
register("dockerfile", StreamLanguage2.define(dockerFile).parser, ["docker"]);
register("ini", StreamLanguage2.define({ ...properties, tokenTable: { quote: tags.string } }).parser, ["properties"]);
register("toml", StreamLanguage2.define(toml).parser, []);
register("diff", StreamLanguage2.define(diff).parser, ["patch"]);
register("xml", StreamLanguage2.define(xml).parser, ["rss", "atom"]);
register("dart", StreamLanguage2.define(dart).parser, []);
register("clojure", StreamLanguage2.define(clojure).parser, ["clj", "cljs", "cljc", "edn"]);
register("haskell", StreamLanguage2.define(haskell).parser, ["hs"]);
register("r", StreamLanguage2.define(r).parser, ["rscript"]);
register("perl", StreamLanguage2.define(perl).parser, ["pl", "pm"]);
register("erlang", StreamLanguage2.define(erlang).parser, ["erl"]);
register("scala", StreamLanguage2.define(scala).parser, []);
register("cmake", StreamLanguage2.define(cmake).parser, []);
register("nginx", StreamLanguage2.define(nginx).parser, []);
register("objectivec", StreamLanguage2.define(objectiveC).parser, ["objective-c", "objc"]);
register("julia", StreamLanguage2.define(julia).parser, ["jl"]);
register("groovy", StreamLanguage2.define(groovy).parser, ["gvy"]);
register("pascal", StreamLanguage2.define(pascal).parser, ["pas"]);
register("vb", StreamLanguage2.define(vb).parser, ["vbnet", "visualbasic"]);
var highlighter = tagHighlighter([
  { tag: tags.comment, class: "token comment" },
  { tag: tags.keyword, class: "token keyword" },
  { tag: tags.string, class: "token string" },
  { tag: tags.number, class: "token number" },
  { tag: tags.bool, class: "token boolean" },
  { tag: [tags.null, tags.atom], class: "token constant" },
  { tag: tags.regexp, class: "token regex" },
  { tag: tags.escape, class: "token entity" },
  { tag: tags.typeName, class: "token class-name" },
  { tag: tags.tagName, class: "token tag" },
  { tag: tags.attributeName, class: "token attr-name" },
  { tag: tags.attributeValue, class: "token attr-value" },
  { tag: tags.propertyName, class: "token property" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: "token function" },
  { tag: tags.variableName, class: "token variable" },
  { tag: tags.operator, class: "token operator" },
  { tag: tags.punctuation, class: "token punctuation" },
  { tag: tags.meta, class: "token meta" },
  { tag: tags.heading, class: "token heading" },
  { tag: tags.link, class: "token url" },
  { tag: tags.strong, class: "token bold" },
  { tag: tags.emphasis, class: "token italic" },
  { tag: tags.strikethrough, class: "token strikethrough" },
  // Retain diff semantics while using the existing theme's green/red colors.
  { tag: tags.inserted, class: "token inserted string" },
  { tag: tags.deleted, class: "token deleted tag" },
  { tag: tags.invalid, class: "token error" }
]);
function codeHighlightBudget() {
  return { characters: MAX_CODE_HIGHLIGHT_VIEW_CHARACTERS, blocks: MAX_CODE_HIGHLIGHT_BLOCKS };
}

// ../continuation-context-menus-2026-12-30d/client/editor-frontmatter.ts
import { StreamLanguage as StreamLanguage3, foldNodeProp } from "@codemirror/language";
import { yaml as yaml2 } from "@codemirror/legacy-modes/mode/yaml";
import { parseMixed } from "@lezer/common";
import { tags as tags2 } from "@lezer/highlight";
var yamlLanguage = StreamLanguage3.define(yaml2);
var markdownFrontmatter = {
  defineNodes: [
    { name: "Frontmatter", block: true },
    "FrontmatterBody",
    { name: "FrontmatterMark", style: tags2.processingInstruction }
  ],
  parseBlock: [{
    name: "Frontmatter",
    before: "HorizontalRule",
    parse(context, line) {
      if (context.lineStart !== 0 || context.depth !== 1 || !/^\uFEFF?---[ \t]*\r?$/.test(line.text)) {
        return false;
      }
      const start = context.lineStart, openingEnd = line.text.length, bom = line.text.startsWith("\uFEFF");
      const children = [context.elt("FrontmatterMark", start, openingEnd)];
      if (!context.nextLine()) {
        context.addElement(context.elt(bom ? "Paragraph" : "HorizontalRule", start, openingEnd));
        return true;
      }
      const bodyFrom = context.lineStart;
      let bodyTo = openingEnd, end = openingEnd;
      do {
        end = context.lineStart + line.text.length;
        if (/^---[ \t]*\r?$/.test(line.text)) {
          bodyTo = context.lineStart - 1;
          if (bodyTo > bodyFrom) {
            children.push(context.elt("FrontmatterBody", bodyFrom, bodyTo));
          }
          children.push(context.elt("FrontmatterMark", context.lineStart, end));
          context.nextLine();
          context.addElement(context.elt("Frontmatter", start, end, children));
          return true;
        }
        bodyTo = end;
      } while (context.nextLine());
      if (bodyTo > bodyFrom) {
        children.push(context.elt("FrontmatterBody", bodyFrom, bodyTo));
      }
      context.addElement(context.elt("Frontmatter", start, end, children));
      return true;
    }
  }],
  props: [foldNodeProp.add({
    Frontmatter(node) {
      const marks = node.getChildren("FrontmatterMark"), from = marks[0]?.to ?? node.from, to = marks[1]?.from ?? node.to;
      return to > from ? { from, to } : null;
    }
  })],
  wrap: parseMixed((node) => node.name === "FrontmatterBody" && node.to - node.from <= MAX_CODE_HIGHLIGHT_CHARACTERS ? { parser: yamlLanguage.parser } : null)
};

// ../continuation-context-menus-2026-12-30d/client/editor-language.ts
var fencedLanguages = {
  wrap(inner, input, fragments, ranges) {
    const budget = codeHighlightBudget();
    return parseMixed2((node, source) => {
      if (node.name !== "FencedCode") {
        return null;
      }
      const info = node.node.getChild("CodeInfo"), text = node.node.getChildren("CodeText");
      const parser = info ? codeLanguageParser(source.read(info.from, info.to)) : null;
      const characters = text.reduce((length, part) => length + part.to - part.from, 0);
      if (!parser || !characters || characters > MAX_CODE_HIGHLIGHT_CHARACTERS || characters > budget.characters || budget.blocks <= 0) {
        return null;
      }
      budget.characters -= characters;
      budget.blocks--;
      return { parser, overlay: (child) => child.name === "CodeText", bracketed: true };
    })(inner, input, fragments, ranges);
  }
};
var tokenClassNodeProp = new NodeProp();
var markdownSupport = markdown({
  base: markdownLanguage3,
  addKeymap: false,
  extensions: [markdownFrontmatter, fencedLanguages, {
    props: [tokenClassNodeProp.add({
      Link: "link",
      Autolink: "link",
      URL: "url",
      LinkMark: "formatting-link"
    })]
  }]
});
export {
  clearMarkdownFormatting,
  hasMarkdownFormattingGrammar,
  insertMarkdownTable,
  markdownSupport
};
