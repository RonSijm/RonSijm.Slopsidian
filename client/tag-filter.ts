type Operator = "AND" | "OR" | "NOT";
type Token = { kind: "term"; text: string; tag: boolean } | { kind: Operator | "(" | ")" };
const precedence = { OR: 1, AND: 2, NOT: 3 } as const;

/** Bounded literal Boolean filters. Regex evaluation remains in the isolated Search worker. */
export function compileTagFilter(query: string): (tag: string) => boolean {
  if (typeof query !== "string" || query.length > 1024) { throw new Error("Tag filters need at most 1,024 characters."); }
  if (!query.trim()) { return () => true; }
  const tokens: Token[] = [];
  for (let at = 0; at < query.length;) {
    if (/\s/.test(query[at])) { at++; continue; }
    const character = query[at];
    if (character === "(" || character === ")") { tokens.push({ kind: character }); at++; continue; }
    if (character === "-") { tokens.push({ kind: "NOT" }); at++; continue; }
    const tag = query.slice(at, at + 4).toLowerCase() === "tag:"; if (tag) { at += 4; }
    if (query[at] === "/") { throw new Error("Tag filters accept literal terms, AND, OR, NOT and parentheses. Use Search for regular expressions."); }
    let text = "", quoted = false;
    if (query[at] === '"' || query[at] === "'") {
      const quote = query[at++]; quoted = true; let closed = false;
      for (; at < query.length; at++) {
        if (query[at] === "\\" && [quote, "\\"].includes(query[at + 1])) { text += query[++at]; }
        else if (query[at] === quote) { at++; closed = true; break; }
        else { text += query[at]; }
      }
      if (!closed) { throw new Error("Close the quoted tag filter."); }
    } else {
      while (at < query.length && !/[\s()]/.test(query[at])) {
        if (query[at] === "\\" && at + 1 < query.length) { at++; } text += query[at++];
      }
    }
    if (!text) { throw new Error("Enter a tag filter term."); }
    tokens.push(!quoted && !tag && ["AND", "OR", "NOT"].includes(text) ? { kind: text as Operator } : { kind: "term", text: text.toLowerCase(), tag });
    if (tokens.length > 128) { throw new Error("Narrow the tag filter to at most 128 terms and operators."); }
  }
  if (tokens.length > 128) { throw new Error("Narrow the tag filter to at most 128 terms and operators."); }
  const input: Token[] = []; let ends = false;
  for (const token of tokens) {
    if (ends && ["term", "(", "NOT"].includes(token.kind)) { input.push({ kind: "AND" }); }
    input.push(token); ends = token.kind === "term" || token.kind === ")";
  }
  const output: Token[] = [], operators: (Operator | "(")[] = []; let operand = true, depth = 0;
  for (const token of input) {
    if (token.kind === "term") { if (!operand) { throw new Error("Separate tag filter terms."); } output.push(token); operand = false; }
    else if (token.kind === "(") { if (!operand || ++depth > 16) { throw new Error("Tag filters support at most 16 nested groups."); } operators.push("("); }
    else if (token.kind === ")") {
      if (operand || depth-- <= 0) { throw new Error("Complete the tag filter group."); }
      while (operators.at(-1) !== "(") { output.push({ kind: operators.pop()! as Operator }); } operators.pop(); operand = false;
    } else if (token.kind === "NOT") { if (!operand) { throw new Error("Place NOT before a tag filter term."); } operators.push("NOT"); }
    else {
      if (operand) { throw new Error("Complete the tag filter expression."); }
      while (operators.length && operators.at(-1) !== "(" && precedence[operators.at(-1) as Operator] >= precedence[token.kind]) { output.push({ kind: operators.pop()! as Operator }); }
      operators.push(token.kind); operand = true;
    }
  }
  if (operand || depth) { throw new Error("Complete the tag filter expression."); }
  while (operators.length) { output.push({ kind: operators.pop()! as Operator }); }
  return value => {
    const tag = value.toLowerCase(), values: boolean[] = [];
    for (const token of output) {
      if (token.kind === "term") {
        const wanted = token.tag ? token.text.replace(/^#/, "") : token.text;
        values.push(token.tag ? tag.slice(1) === wanted || tag.slice(1).startsWith(wanted + "/") : tag.includes(wanted));
      } else if (token.kind === "NOT") { values.push(!values.pop()!); }
      else { const right = values.pop()!, left = values.pop()!; values.push(token.kind === "AND" ? left && right : left || right); }
    }
    return values[0] ?? false;
  };
}
