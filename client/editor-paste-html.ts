export const EDITOR_PASTE_LIMITS = Object.freeze({ html: 1_000_000, text: 2_000_000, nodes: 20_000, depth: 64 });
const tag = (node: Node | null): string => (node as Element | null)?.tagName?.toLowerCase() ?? "";
const attribute = (node: Node, name: string): string => (node as Element).getAttribute?.(name) ?? "";
const refusal = (): never => { throw new Error("This paste is too large to convert safely. Paste a smaller selection or use plain text."); };

function code(value: string, block = false): string {
  const text = value.replace(/\r\n?/g, "\n"); let length = block ? 3 : 1;
  for (const run of text.matchAll(/`+/g)) { length = Math.max(length, run[0].length + 1); }
  const fence = "`".repeat(length);
  if (block) { return "\n\n" + fence + "\n" + text.replace(/\n$/, "") + "\n" + fence + "\n\n"; }
  const inline = text.replace(/\n/g, " "), pad = /^`|`$|^ .* $/.test(inline) && inline.trim() ? " " : "";
  return fence + pad + inline + pad + fence;
}

function destination(value: string): string | null {
  if (!value || value.length > 16_384 || /[\u0000-\u001f\u007f]/.test(value) || /^(?:javascript|vbscript|data):/i.test(value.trim())) { return null; }
  return value.replace(/ /g, "%20").replace(/[()]/g, value => "\\" + value);
}

/** Reads an inert, detached HTML tree. No source node or resource is mounted. */
export function editorHtmlMarkdown(root: Node): string {
  let nodes = 0;
  const inspect = (node: Node, depth: number): void => { if (++nodes > EDITOR_PASTE_LIMITS.nodes || depth > EDITOR_PASTE_LIMITS.depth) { refusal(); } for (const child of node.childNodes) { inspect(child, depth + 1); } };
  inspect(root, 0);
  const join = (node: Node): string => Array.from(node.childNodes, render).reduce((text, part) => {
    if (part.startsWith("\n\n")) { text = text.replace(/[ \t]+$/, ""); }
    if (text.endsWith("\n\n")) { part = part.trim() ? part.replace(/^\n+/, "") : ""; }
    return text + part;
  }, "");
  const title = (node: Node): string => { const value = attribute(node, "title").replace(/(\n+\s*)+/g, "\n"); return value ? ' "' + value.replace(/"/g, '\\"') + '"' : ""; };
  const table = (node: Node): string => {
    const result: { cells: Node[]; header: boolean }[] = [];
    const rows = (parent: Node): void => {
      for (const child of parent.childNodes) {
        if (tag(child) === "table") { throw new Error("Nested pasted tables cannot be represented as Markdown."); }
        if (tag(child) !== "tr") { rows(child); continue; }
        const cells = Array.from(child.childNodes).filter(cell => ["td", "th"].includes(tag(cell)));
        if (result.length >= 1000 || cells.length > 100) { refusal(); }
        result.push({ cells, header: tag(parent) === "thead" || result.length === 0 && cells.every(cell => tag(cell) === "th") });
      }
    };
    rows(node); if (!result.length) { return ""; }
    const columns = (cell: Node): number => { const count = Number.parseInt(attribute(cell, "colspan")) || 1; if (!Number.isSafeInteger(count) || count > 1000) { refusal(); } return Math.max(1, count); };
    const lines: string[] = [];
    if (!result[0].header) { const count = result[0].cells.reduce((count, cell) => count + columns(cell), 0); if (count > 1000) { refusal(); } lines.push("|" + "   |".repeat(count), "|" + "---|".repeat(count)); }
    for (const row of result) {
      lines.push("|" + row.cells.map(cell => join(cell).trim().replace(/\|+/g, "\\|").replace(/\n\r?/g, "<br>") + "|" + "   |".repeat(columns(cell) - 1)).join(""));
      if (row.header) { lines.push("|" + row.cells.map(cell => { const alignment = attribute(cell, "align").toLowerCase(), marker = alignment === "left" ? ":--" : alignment === "right" ? "--:" : alignment === "center" ? ":-:" : "---"; return (marker + "|").repeat(columns(cell)); }).join("")); }
    }
    return "\n\n" + lines.join("\n") + "\n\n";
  };
  const render = (node: Node): string => {
    if (node.nodeType === 3) { return (node.textContent ?? "").replace(/[\t\r\n ]+/g, " "); }
    if (node.nodeType !== 1 && node !== root) { return ""; }
    const name = tag(node);
    if (["script", "style", "title", "iframe", "object", "embed", "form", "template", "svg", "math", "noscript"].includes(name)) { return ""; }
    const highlighted = name === "div" ? /highlight-(?:text|source)-([a-z0-9]+)/.exec(attribute(node, "class")) : null;
    if (name === "pre" || highlighted && tag(node.firstChild) === "pre") { const language = highlighted?.[1] || /(?:language-|lang-)([\w+-]+)/.exec(attribute(node.firstChild ?? node, "class"))?.[1] || ""; return code(node.textContent ?? "", true).replace(/^(\n\n`+)\n/, "$1" + language + "\n"); }
    if (name === "code" || name === "kbd") { return code(node.textContent ?? ""); }
    if (name === "table") { return table(node); }
    if (name === "img") { const url = destination(attribute(node, "src")); return url ? "![" + attribute(node, "alt").replace(/(\n+\s*)+/g, "\n") + "](" + url + title(node) + ")" : ""; }
    if (name === "input") { return tag(node.parentNode!) === "li" && attribute(node, "type").toLowerCase() === "checkbox" ? "[" + ((node as Element).hasAttribute("checked") ? "x" : " ") + "] " : ""; }
    if (name === "ul" || name === "ol") {
      const items = Array.from(node.childNodes).filter(child => tag(child) === "li"), start = attribute(node, "start");
      const first = /^\d+$/.test(start) && Number.isSafeInteger(Number(start)) ? Number(start) : 1;
      return "\n\n" + items.map((item, index) => (name === "ol" ? first + index + ". " : "- ") + join(item).replace(/^\n+/, "").replace(/\n+$/, "\n").replace(/\n(?=.)/g, "\n    ")).join("\n") + "\n\n";
    }
    const text = join(node);
    if (/^h[1-6]$/.test(name)) { return "\n\n" + "#".repeat(Number(name[1])) + " " + text.trim() + "\n\n"; }
    if (name === "blockquote") { return "\n\n" + text.trim().split("\n").map(line => "> " + line).join("\n") + "\n\n"; }
    if (name === "br") { return "  \n"; }
    if (name === "hr") { return "\n\n---\n\n"; }
    if (name === "a") { const url = destination(attribute(node, "href")); return url ? "[" + text + "](" + url + title(node) + ")" : text; }
    const marker = ["strong", "b"].includes(name) ? "**" : ["em", "i"].includes(name) ? "_" : ["del", "s", "strike"].includes(name) ? "~~" : name === "mark" ? "==" : "";
    if (marker) { return text.trim() ? text.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_all, before: string, value: string, after: string) => before + marker + value + marker + after) : text; }
    return ["p", "div", "section", "article", "header", "footer", "figure", "figcaption", "dl", "dt", "dd"].includes(name) ? "\n\n" + text.trim() + "\n\n" : text;
  };
  const result = join(root).trim(); if (result.length > EDITOR_PASTE_LIMITS.text) { refusal(); } return result;
}

export function convertEditorHtml(html: string, document: Document): string {
  if (html.length > EDITOR_PASTE_LIMITS.html) { refusal(); }
  // Template contents remain inert even for resource-bearing elements. Never
  // append this template or any source child to an active document.
  const template = document.createElement("template"); template.innerHTML = html;
  return editorHtmlMarkdown(template.content);
}
