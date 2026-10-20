import { Marked, type Token } from "marked";

// Outline labels use an isolated tokenizer. Rendering, processors, links and
// embeds are never mounted, and the raw HeadingCache text remains authoritative.
const markdown = new Marked({
  gfm: true,
  breaks: true,
  tokenizer: {
    reflink(source, links) {
      const match = /^(!?)\[([^\[\]\r\n]+)\](?:\[([^\]\r\n]*)\])?/.exec(source);
      if (!match || Object.hasOwn(links, (match[3] || match[2]).replace(/\s+/g, " ").toLowerCase())) { return false; }
      // The original Outline also flattens unresolved reference labels, such
      // as [label](unfinished, while leaving the unfinished target literal.
      return { type: "link", raw: match[0], href: "", title: null, text: match[2], tokens: this.lexer.inlineTokens(match[2]) };
    },
  },
  extensions: [{
    name: "outlineWiki",
    level: "inline",
    start(source) { const at = source.indexOf("[["); return at > 0 && source[at - 1] === "!" ? at - 1 : at; },
    tokenizer(source) {
      const match = /^(!?)\[\[([^\]\r\n]+)\]\]/.exec(source);
      if (!match) { return; }
      const separator = match[2].indexOf("|"), aliased = separator > 0;
      const target = (aliased ? match[2].slice(0, separator) : match[2]).trim();
      const text = match[1] ? target : aliased ? match[2].slice(separator + 1).trim() : target.split("#").filter(Boolean).join(" > ");
      return { type: "outlineWiki", raw: match[0], text: match[1] ? text.replace(/\u00a0/g, " ").normalize("NFC") : text };
    },
  }, {
    name: "outlineHighlight",
    level: "inline",
    start(source) { return source.indexOf("=="); },
    tokenizer(source) {
      const match = /^==(\S(?:[^\r\n]*?\S)?)==/.exec(source);
      if (match) { return { type: "outlineHighlight", raw: match[0], tokens: this.lexer.inlineTokens(match[1]) }; }
    },
  }, {
    name: "outlineComment",
    level: "inline",
    start(source) { return source.indexOf("%%"); },
    tokenizer(source) {
      const match = /^%%[^\r\n]*?(?:%%|$)/.exec(source);
      if (match) { return { type: "outlineComment", raw: match[0] }; }
    },
  }],
});

function entities(text: string): string {
  let decoder: HTMLTextAreaElement | undefined;
  return text.replace(/&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});/g, entity => {
    // Only one allowlisted character reference enters this detached RCDATA
    // element, never heading text or HTML. Decoded text is never parsed again.
    decoder ??= document.createElement("textarea");
    decoder.innerHTML = entity;
    return decoder.value;
  });
}

function internal(path: string): boolean { return path.startsWith("./") || path.startsWith("../") || !path.includes(":"); }
function imagePath(path: string): string {
  try { path = decodeURI(path); } catch { /* Preserve malformed escapes as text. */ }
  return path.replace(/\u00a0/g, " ").trim().normalize("NFC");
}
function imageAlt(text: string): string {
  // Image alt text retains formatting delimiters in the original Outline.
  return text.replace(/\\([!-/:-@\[-`{-~])|&(?:#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});/g, (match, escaped: string | undefined) => escaped ?? entities(match));
}

function plain(tokens: readonly Token[]): string {
  const pending: (Token | string)[] = [...tokens].reverse(), parts: string[] = [];
  while (pending.length) {
    const token = pending.pop()!;
    if (typeof token === "string") { parts.push(token); continue; }
    if (["html", "outlineComment", "space", "def", "hr", "checkbox"].includes(token.type)) { continue; }
    if (token.type === "escape" || token.type === "codespan" || token.type === "outlineWiki") { parts.push(token.text); continue; }
    if (token.type === "br") { parts.push("\n"); continue; }
    if (token.type === "code") { parts.push(token.text, "\n"); continue; }
    if (token.type === "image") { parts.push(token.href && internal(token.href) ? imagePath(token.href) : imageAlt(token.text || token.title || "")); continue; }
    if (token.type === "link" && token.href && !internal(token.href) && token.title) { parts.push(entities(token.title)); continue; }
    if (token.type === "list" && token.ordered) { parts.push(String(token.start), ". "); }
    if (token.type === "paragraph" || token.type === "heading") { pending.push("\n"); }
    const children = "tokens" in token && Array.isArray(token.tokens) ? token.tokens as Token[] : null;
    if (children) { for (let index = children.length - 1; index >= 0; index--) { pending.push(children[index]); } }
    else if ("items" in token && Array.isArray(token.items)) { for (let index = token.items.length - 1; index >= 0; index--) { pending.push(token.items[index]); } }
    else if (token.type === "text") { parts.push(entities(token.raw)); }
    else if ("text" in token && typeof token.text === "string") { parts.push(entities(token.text)); }
  }
  return parts.join("").replace(/\n$/, "");
}

/** Plain display text only; never use this label for heading identity or edits. */
export function outlineLabel(source: string): string {
  if (!/[\\&`*_[\]~=<%#!>\r\n]/.test(source) && !/^\s*(?:[-+][ \t]|\d+[.)][ \t])/.test(source)) { return source; }
  try { return plain(markdown.lexer(source)) || source; }
  catch { return source; }
}
