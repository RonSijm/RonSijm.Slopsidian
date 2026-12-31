import { EditorState, Text, type TransactionSpec } from "@codemirror/state";
import { syntaxTree, syntaxTreeAvailable, language, StreamLanguage } from "@codemirror/language";
import { parser as htmlParser } from "@lezer/html";
import type { SyntaxNode } from "@lezer/common";
import { isEscaped, mergeRanges, overlaps, markdownFormattingMetadata, scanMath, type SourceRange } from "./markdown";

const MAX_CLEAR_SOURCE = 1_048_576;
const horizontal = (value: string): boolean => value === " " || value === "\t";
const punctuation = (value: string): boolean => /[\p{P}\p{S}]/u.test(value);

/** These actions belong to Markdown, never to an unrelated overriding mode. */
export function hasMarkdownFormattingGrammar(state: EditorState): boolean {
  const active = state.facet(language);
  return Boolean(active && !(active instanceof StreamLanguage) && active.name === "markdown");
}

/** Native insertion uses the primary anchor's line; a selection is not replaced. */
export function insertMarkdownTable(state: EditorState): TransactionSpec {
  let at = state.selection.main.anchor;
  const line = state.doc.lineAt(at), prefix = line.text.length ? "\n\n" : "\n";
  if (line.text.length) { at = line.to; }
  return { changes: { from: at, insert: Text.of((prefix + "|     |     |\n| --- | --- |\n|     |     |\n").split("\n")) }, selection: { anchor: at + prefix.length + 1 } };
}

/**
 * Clear removes formatting tokens, not the selected Markdown or its contents.
 * Container/code/link ownership comes from the current grammar and metadata;
 * inline token states follow the measured original Markdown/HyperMD rules.
 * Wiki/embed atoms deliberately keep their punctuation: native classes there
 * are formatting-link, without the separate formatting class Clear requires.
 */
export function clearMarkdownFormatting(state: EditorState): TransactionSpec | null {
  const selected = state.selection.ranges.filter(range => !range.empty);
  if (!selected.length || state.doc.length > MAX_CLEAR_SOURCE || !hasMarkdownFormattingGrammar(state)) { return null; }
  // The action never forces a parser run. In particular a malformed link must
  // not restart the grammar's suffix work synchronously from a menu callback.
  if (!syntaxTreeAvailable(state, state.doc.length)) { return null; }
  const tree = syntaxTree(state);
  if (tree.length !== state.doc.length || tree.topNode.name !== "Document") { return null; }
  const source = state.doc.toString(), cache = markdownFormattingMetadata(source, tree), marks: SourceRange[] = [], literal: SourceRange[] = [];
  const html: { from: number; to: number; text: string }[] = [], rawHtml: SourceRange[] = [], destinations: SourceRange[] = [];
  const atoms = [...cache.links, ...cache.embeds].filter(link => link.kind === "wiki").map(link => ({ from: link.position.start.offset, to: link.position.end.offset }));
  const footnotes = [...cache.footnoteRefs.map(reference => reference.position), ...cache.footnotes.map(note => note.labelPosition)];
  const footnoteAtoms = footnotes.map(position => ({ from: position.start.offset, to: position.end.offset }));
  const treeAtoms = mergeRanges([...atoms]), footnoteRanges = mergeRanges(footnoteAtoms);
  const withinAtom = (from: number, to: number): boolean => {
    let low = 0, high = treeAtoms.length;
    while (low < high) { const middle = (low + high) >>> 1; if (treeAtoms[middle].to <= from) { low = middle + 1; } else { high = middle; } }
    const atom = treeAtoms[low]; return Boolean(atom && atom.from <= from && atom.to >= to);
  };
  const inlineFootnoteBrackets = new Set(cache.footnotes.filter(note => note.inline).flatMap(note => [note.position.start.offset + 1, note.position.end.offset - 1]));
  const add = (from: number, to: number): void => { if (to > from) { marks.push({ from, to }); } };
  const skip = (from: number, to: number): void => { literal.push({ from, to }); };
  const quoteAncestor = (node: SyntaxNode): boolean => { for (let parent = node.parent; parent; parent = parent.parent) { if (parent.name === "Blockquote") { return true; } } return false; };
  const htmlBlock = (from: number, to: number): void => {
    const value = source.slice(from, to);
    htmlParser.parse(value).iterate({ enter(node) {
      if (node.name === "Element") {
        const opening = node.node.getChild("OpenTag"), markdown = opening?.getChildren("Attribute").some(attribute => {
          const name = attribute.getChild("AttributeName"), content = attribute.getChild("AttributeValue");
          return name && content && value.slice(name.from, name.to).toLowerCase() === "markdown" && value.slice(content.from, content.to).replace(/^['"]|['"]$/g, "") === "1";
        });
        if (!markdown) { skip(from + node.from, from + node.to); rawHtml.push({ from: from + node.from, to: from + node.to }); return false; }
      }
      if (["OpenTag", "CloseTag", "SelfClosingTag", "Comment", "ProcessingInst", "DoctypeDecl"].includes(node.name)) {
        skip(from + node.from, from + node.to); rawHtml.push({ from: from + node.from, to: from + node.to }); return false;
      }
    } });
  };
  tree.iterate({ enter(node) {
    if (withinAtom(node.from, node.to)) { return false; }
    if (["Frontmatter", "CodeBlock"].includes(node.name)) { skip(node.from, node.to); return false; }
    if (node.name === "HTMLBlock" || node.name === "CommentBlock") { htmlBlock(node.from, node.to); return false; }
    if (node.name === "HTMLTag") { html.push({ from: node.from, to: node.to, text: source.slice(node.from, node.to) }); skip(node.from, node.to); return false; }
    if (node.name === "FencedCode" || node.name === "InlineCode") {
      for (const mark of node.node.getChildren("CodeMark")) {
        const to = node.name === "FencedCode" ? state.doc.lineAt(mark.from).to : mark.to;
        add(mark.from, to);
      }
      skip(node.from, node.to); return false;
    }
    if (node.name === "URL" || node.name === "LinkTitle") { destinations.push({ from: node.from, to: node.to }); return false; }
    if (node.name === "HeaderMark" || node.name === "QuoteMark" || node.name === "ListMark") {
      if ((node.name === "HeaderMark" || node.name === "ListMark") && quoteAncestor(node.node)) { skip(node.from, node.to); return false; }
      let to = node.to;
      if (node.name === "HeaderMark") {
        if (node.node.parent?.name.startsWith("ATXHeading") && node.node.parent.firstChild?.from === node.from && horizontal(source[to])) { to++; }
      } else { while (horizontal(source[to])) { to++; } }
      add(node.from, to); skip(node.from, to); return false;
    }
    if (node.name === "TaskMarker") { if (!quoteAncestor(node.node)) { add(node.from, node.to); skip(node.from, node.to); } return false; }
    if (node.name === "LinkMark" && !overlaps(footnoteRanges, node.from, node.to) && !inlineFootnoteBrackets.has(node.from)) {
      // The image marker and bracket are distinct original tokens.
      if (source.slice(node.from, node.to) === "![") { add(node.from, node.from + 1); add(node.from + 1, node.to); }
      else { add(node.from, node.to); }
    }
    if (node.name === "LinkLabel" && node.node.parent?.name === "LinkReference" && !overlaps(footnoteRanges, node.from, node.to)) {
      add(node.from, node.from + 1); add(node.to - 1, node.to + (source[node.to] === ":" ? 1 : 0));
    }
  } });
  // The original HTML mode owns the contents of a raw element as well as its
  // tags; a Markdown-looking word inside it must not become a regex edit.
  const elements: { name: string; from: number; markdown: boolean }[] = [];
  const empty = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
  for (const tag of html) {
    const match = /^<(\/?)([a-z][\w:-]*)\b/i.exec(tag.text); if (!match) { continue; }
    const name = match[2].toLowerCase();
    if (match[1]) {
      const index = elements.findLastIndex(element => element.name === name); if (index < 0) { continue; }
      const opening = elements[index]; elements.splice(index);
      if (!opening.markdown) { skip(opening.from, tag.to); rawHtml.push({ from: opening.from, to: tag.to }); }
    } else if (!empty.has(name) && !/\/\s*>$/.test(tag.text)) {
      elements.push({ name, from: tag.from, markdown: /\bmarkdown\s*=\s*['"]?1(?:['"\s>]|$)/i.test(tag.text) });
    }
  }
  for (const element of elements) { if (!element.markdown) { skip(element.from, source.length); rawHtml.push({ from: element.from, to: source.length }); } }
  if (cache.frontmatterPosition) { skip(cache.frontmatterPosition.start.offset, cache.frontmatterPosition.end.offset); }
  // A failed opener must not restart a regexp over every remaining suffix.
  // This is the same non-greedy, physical-line ownership (including empty
  // wiki atoms), with one monotonic pass even for a line of unclosed [[.
  const knownWiki = new Set(atoms.map(atom => `${atom.from}:${atom.to}`)), wikiLiteral = mergeRanges([...literal]);
  let wikiFrom = -1;
  for (let at = 0; at < source.length; at++) {
    if (source[at] === "\r" || source[at] === "\n") { wikiFrom = -1; }
    else if (wikiFrom < 0 && source[at] === "[" && source[at + 1] === "[") { wikiFrom = source[at - 1] === "!" ? at - 1 : at; at++; }
    else if (wikiFrom >= 0 && source[at] === "]" && source[at + 1] === "]") {
      const from = wikiFrom, to = at + 2, key = `${from}:${to}`;
      if (!isEscaped(source, from) && !overlaps(wikiLiteral, from, to) && !knownWiki.has(key)) { atoms.push({ from, to }); knownWiki.add(key); }
      wikiFrom = -1; at++;
    }
  }
  for (const atom of atoms) { literal.push(atom); }
  const htmlRanges = mergeRanges(rawHtml), math = scanMath(source, literal, [...atoms, ...destinations]), opaque = mergeRanges([...htmlRanges, ...atoms, ...math]);
  const ordinaryMarks = marks.filter(mark => !overlaps(opaque, mark.from, mark.to)); marks.length = 0; for (const mark of ordinaryMarks) { marks.push(mark); }
  for (const span of math) {
    const from = source.indexOf("$", span.from), size = source.startsWith("$$", from) ? 2 : 1;
    add(from, from + size); add(span.to - size, span.to); skip(span.from, span.to);
  }
  for (const destination of destinations) { literal.push(destination); }
  const footnoteLiteral = mergeRanges([...literal]);
  for (const reference of cache.footnoteRefs) {
    if (overlaps(footnoteLiteral, reference.position.start.offset, reference.position.end.offset)) { continue; }
    add(reference.position.start.offset, reference.position.start.offset + 2); add(reference.position.end.offset - 1, reference.position.end.offset);
    skip(reference.position.start.offset, reference.position.end.offset);
  }
  for (const note of cache.footnotes) {
    if (note.inline || overlaps(footnoteLiteral, note.labelPosition.start.offset, note.labelPosition.end.offset)) { continue; }
    add(note.labelPosition.start.offset, note.labelPosition.start.offset + 2);
    const to = note.labelPosition.end.offset; add(to - 1, to + (source[to] === ":" ? 1 : 0));
  }
  const tagStarts = new Set(cache.tags.map(tag => tag.position.start.offset));
  const blocked = mergeRanges(literal), inlineMarks: SourceRange[] = [];
  const wikiStarts = new Map(atoms.map(atom => [atom.from, atom]));
  let linkClosers: Uint32Array | undefined;
  const linkEnd = (opening: number): number => {
    if (!linkClosers) {
      // Match each delimiter once. Independent stacks preserve the original
      // same-kind depth rule; escaped characters and LF end that line's scan.
      linkClosers = new Uint32Array(source.length);
      const round: number[] = [], square: number[] = [];
      for (let at = 0; at < source.length; at++) {
        const character = source[at];
        if (character === "\\") { at++; continue; }
        if (character === "\n") { round.length = square.length = 0; continue; }
        if (character === "(") { round.push(at); }
        else if (character === "[") { square.push(at); }
        else if (character === ")" || character === "]") {
          const start = (character === ")" ? round : square).pop();
          if (start !== undefined) { linkClosers[start] = at + 1; }
        }
      }
    }
    return linkClosers[opening];
  };
  let block = 0, emphasis = "", strong = "", highlight = false, strike = false, linkText = false;
  const flanking = (at: number, end: number): { left: boolean; right: boolean; before: string; after: string } => {
    const before = source[at - 1] ?? " ", after = source[end] ?? " ";
    return { before, after, left: !/\s/.test(after) && (!punctuation(after) || /\s/.test(before) || punctuation(before)), right: !/\s/.test(before) && (!punctuation(before) || /\s/.test(after) || punctuation(after)) };
  };
  const wikiFormatting = (atom: SourceRange): void => {
    // HyperMD prefetches the base token against a copied state, but advances
    // only one wiki-body character. Preserve that measured classification,
    // including its asymmetric partial emphasis in an alias.
    for (let at = atom.from + (source[atom.from] === "!" ? 3 : 2); at < atom.to - 2; at++) {
      const character = source[at]; if (character === "\\") { at++; continue; }
      let end = at + 1; while (end - at < 3 && source[end] === character) { end++; }
      const count = end - at, side = flanking(at, end);
      const em = count % 2 && (!emphasis && side.left && (character === "*" || !side.right || punctuation(side.before)) || emphasis === character && side.right && (character === "*" || !side.left || punctuation(side.after)));
      const bold = count > 1 && (!strong && side.left && (character === "*" || !side.right || punctuation(side.before)) || strong === character && side.right && (character === "*" || !side.left || punctuation(side.after)));
      if ((character === "*" || character === "_") && (em || bold) || character === "`") { inlineMarks.push({ from: at, to: at + 1 }); }
      else if ((character === "=" || character === "~") && count >= 2 && ((character === "=" ? highlight : strike) || !/\s/.test(side.after) && (character !== "=" || side.after !== ">"))) { inlineMarks.push({ from: at, to: at + 1 }); }
      else if (character === "%" && source[at + 1] === "%") { inlineMarks.push({ from: at, to: at + 2 }); at++; }
    }
  };
  for (let at = 0; at < source.length;) {
    while (block < blocked.length && blocked[block].to <= at) { block++; }
    if (block < blocked.length && blocked[block].from <= at) {
      const wiki = wikiStarts.get(at); if (wiki && !overlaps(htmlRanges, wiki.from, wiki.to)) { wikiFormatting(wiki); at = wiki.to; }
      else { at = blocked[block].to; }
      continue;
    }
    const character = source[at];
    if (character === "\n") {
      const next = source.indexOf("\n", at + 1), line = source.slice(at + 1, next < 0 ? source.length : next);
      if (!line.trim()) { emphasis = strong = ""; highlight = strike = linkText = false; }
      at++; continue;
    }
    if (character === "\\") { at += 2; continue; }
    if (character === "!" && source[at + 1] === "[") { inlineMarks.push({ from: at, to: at + 1 }); at++; continue; }
    if ((character === "[" || character === "]") && inlineFootnoteBrackets.has(at)) { at++; continue; }
    if (character === "[") { inlineMarks.push({ from: at, to: at + 1 }); linkText = true; at++; continue; }
    if (character === "]" && linkText) {
      inlineMarks.push({ from: at, to: at + 1 }); linkText = false;
      const opener = source[at + 1];
      if (opener === "(" || opener === "[") {
        const end = linkEnd(at + 1);
        if (end) { inlineMarks.push({ from: at + 1, to: at + 2 }, { from: end - 1, to: end }); at = end; continue; }
      }
      at++; continue;
    }
    if (character === "#" && tagStarts.has(at) && !linkText) { inlineMarks.push({ from: at, to: at + 1 }); at++; continue; }
    if (character === "`" && !isEscaped(source, at)) {
      let end = at + 1; while (source[end] === "`") { end++; }
      inlineMarks.push({ from: at, to: end });
      // Unclosed inline code still has an original formatting opener; the
      // remaining literal line is not scanned for unrelated punctuation.
      const newline = source.indexOf("\n", end); at = newline < 0 ? source.length : newline; continue;
    }
    if (character === "%" && source[at + 1] === "%") { inlineMarks.push({ from: at, to: at + 2 }); at += 2; continue; }
    if (character === "=" || character === "~") {
      let end = at + 1; while (source[end] === character) { end++; }
      if (end - at >= 2) {
        const active = character === "=" ? highlight : strike, after = source[end] ?? " ";
        if (active || !/\s/.test(after) && (character !== "=" || after !== ">")) {
          inlineMarks.push({ from: at, to: end }); if (character === "=") { highlight = !highlight; } else { strike = !strike; }
        }
      }
      at = end; continue;
    }
    if (character === "*" || character === "_") {
      let end = at + 1; while (end - at < 3 && source[end] === character) { end++; }
      const count = end - at, { before, after, left, right } = flanking(at, end);
      let changed = false;
      if (count % 2) {
        if (!emphasis && left && (character === "*" || !right || punctuation(before))) { emphasis = character; changed = true; }
        else if (emphasis === character && right && (character === "*" || !left || punctuation(after))) { emphasis = ""; changed = true; }
      }
      if (count > 1) {
        if (!strong && left && (character === "*" || !right || punctuation(before))) { strong = character; changed = true; }
        else if (strong === character && right && (character === "*" || !left || punctuation(after))) { strong = ""; changed = true; }
      }
      if (changed) { inlineMarks.push({ from: at, to: end }); }
      at = end; continue;
    }
    at++;
  }
  for (const mark of inlineMarks) { marks.push(mark); }
  // Native Tree.iterate includes tokens which touch a nonempty selection's
  // endpoints. Merge only after that test, preserving distinct token borders.
  const changes = mergeRanges(marks.filter(mark => {
    let low = 0, high = selected.length;
    while (low < high) { const middle = (low + high) >>> 1; if (selected[middle].to < mark.from) { low = middle + 1; } else { high = middle; } }
    return low < selected.length && selected[low].from <= mark.to;
  }));
  return changes.length ? { changes: changes.map(range => ({ ...range, insert: "" })) } : null;
}
