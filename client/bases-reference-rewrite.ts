import { isAlias, isMap, isScalar, isSeq, parseDocument, type Scalar, type YAMLMap } from "yaml";
import { parseBaseExpression, parseBaseExpressionSource, type BaseExpression } from "./bases-expression";
import { baseLinkpath, createBaseLinkResolver } from "./bases-link-resolver";
import { BaseDocument, baseProperty } from "./bases-model";
import type { BaseViewPlan } from "./bases-view-management";

export type BaseReferenceChange = { readonly kind: "formula"; readonly from: string; readonly to: string }
  | { readonly kind: "property"; readonly from: string; readonly to: string; readonly files?: readonly { path: string }[]; readonly unrenamedFiles?: readonly string[] }
  | { readonly kind: "files"; readonly files: readonly { path: string }[]; readonly moves: ReadonlyMap<string, string>; readonly sourcePath: string; readonly folder?: { from: string; to: string } };
export interface BaseReferenceEdit { readonly from: number; readonly to: number; readonly insert: string }
export interface BaseReferencePlan extends BaseViewPlan { readonly edits: readonly BaseReferenceEdit[]; readonly changes: readonly string[]; readonly warnings: readonly string[] }
const q = (value: string): string => JSON.stringify(value).replace(/[\u0085\u2028\u2029]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
const reserved = new Set(["file", "note", "this", "formula", "values"]);
const fold = (value: string): string => value.toLowerCase();
const identifier = (value: string): boolean => { try { const ast = parseBaseExpression(value); return ast.type === "name" && ast.name === value; } catch { return false; } };
const literal = (value: BaseExpression): string | null => value.type === "literal" && typeof value.value === "string" ? value.value : null;
const named = (value: BaseExpression, name: string): boolean => value.type === "name" && fold(value.name) === name;
function member(value: BaseExpression, name: string): boolean { return value.type === "member" && fold(literal(value.key) ?? "") === name; }
function formulaObject(value: BaseExpression): boolean { return named(value, "formula") || member(value, "formula") && value.type === "member" && named(value.object, "this"); }
function fileObject(value: BaseExpression): boolean { return named(value, "file") || member(value, "file") && value.type === "member" && named(value.object, "this") || value.type === "call" && (named(value.callee, "file") || member(value.callee, "asfile")); }
function children(value: BaseExpression): BaseExpression[] {
  switch (value.type) { case "member": return [value.object, value.key]; case "call": return [value.callee, ...value.args]; case "binary": return [value.left, value.right]; case "unary": return [value.operand]; case "list": return value.items; default: return []; }
}
function apply(source: string, edits: readonly BaseReferenceEdit[]): string {
  let end = source.length, result = source;
  for (const edit of [...edits].sort((a, b) => b.from - a.from)) { if (!Number.isSafeInteger(edit.from) || edit.from < 0 || edit.to < edit.from || edit.to > end) throw new Error("Reference edits overlap or have no proved source span."); result = result.slice(0, edit.from) + edit.insert + result.slice(edit.to); end = edit.from; }
  return result;
}
function constant(value: BaseExpression): string | null {
  const text = literal(value); if (text !== null) return text;
  if (value.type === "binary" && value.op === "+") { const left = constant(value.left), right = constant(value.right); if (left !== null && right !== null) return left + right; }
  return null;
}
/** Use ordinary original-language list/lazy/if expressions. The key is evaluated
 * once outside the lazy binding, so enclosing value/index/acc/key remain scoped. */
function mappedKey(source: string, from: string, to: string): string {
  return "[" + source + "].map(if(value.isType(\"String\") && value.lower() == " + q(fold(from)) + ", " + q(to) + ", value))[0]";
}
function checked(change: BaseReferenceChange): void {
  if (change.kind === "files") { if (change.files.length > 10000 || change.moves.size > 256) throw new Error("Reference planning supports 10,000 catalog files and 256 moved files."); return; }
  for (const name of [change.from, change.to]) { if (typeof name !== "string" || !name.trim() || name.trim() !== name || /[\x00-\x1f\x7f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(name)) throw new Error("Choose complete, unambiguous Unicode reference names."); baseProperty((change.kind === "formula" ? "formula." : "note.") + name); }
  if (change.from === change.to) throw new Error("Choose a different reference name.");
}

/** No string search is used to classify expression references: parser nodes own
 * exact spans. Ordinary string/regex contents and method names stay untouched. */
export function rewriteBaseExpressionReferences(source: string, change: BaseReferenceChange, definitions: ReadonlyMap<string, string> = new Map()): { source: string; edits: readonly BaseReferenceEdit[]; dynamic: number } {
  checked(change); const { expression, ranges } = parseBaseExpressionSource(source), edits: BaseReferenceEdit[] = []; let dynamic = 0, work = 0;
  const span = (node: BaseExpression) => { const range = ranges.get(node); if (!range) throw new Error("This expression reference has no proved source span."); return range; };
  const edit = (node: BaseExpression, insert: string): void => { const range = span(node); if (source.slice(range.from, range.to) !== insert) edits.push({ ...range, insert }); };
  const changeKey = (node: Extract<BaseExpression, { type: "member" }>): void => {
    if (change.kind === "property" && proof(node.object).kind === "this" && ["file", "note", "formula", "this"].includes(fold(change.from))) return;
    const key = literal(node.key);
    if (key !== null) { if (change.kind !== "files" && fold(key) === fold(change.from)) {
      if (node.computed) edit(node.key, q(change.to));
      else if (identifier(change.to)) edit(node.key, change.to);
      else { const object = span(node.object), keyRange = span(node.key); edits.push({ from: object.to, to: keyRange.to, insert: "[" + q(change.to) + "]" }); }
    } } else if (change.kind !== "files") { const key = source.slice(span(node.key).from, span(node.key).to), rewritten = rewriteBaseExpressionReferences(key, change, definitions); edit(node.key, mappedKey(rewritten.source, change.from, change.to)); dynamic += rewritten.dynamic + 1; }
  };
  const before = change.kind === "files" ? createBaseLinkResolver(change.files) : null;
  const possibleStrings = (node: BaseExpression, visiting = new Set<string>()): (string | null)[] | null => {
    if (++work > 250000) throw new Error("Reference traversal exceeds its supported work limit.");
    const text = constant(node); if (text !== null) return [text]; if (node.type === "literal" && node.value === null) return [null];
    if (node.type === "call" && named(node.callee, "if") && node.args.length >= 2) { const yes = possibleStrings(node.args[1], visiting), no = node.args[2] ? possibleStrings(node.args[2], visiting) : [null]; return yes && no ? [...new Set([...yes, ...no])] : null; }
    if (node.type === "member" && formulaObject(node.object)) {
      const key = literal(node.key), entry = key === null ? undefined : [...definitions].find(([name]) => fold(name) === fold(key));
      if (!entry || visiting.has(entry[0]) || visiting.size >= 128) return null;
      const nested = new Set(visiting); nested.add(entry[0]); return possibleStrings(parseBaseExpression(entry[1]), nested);
    }
    return null;
  };
  type Origin = { node: BaseExpression; contextual: boolean };
  type Proof = { kind: "file" | "note" | "this" | "data" | "list" | "empty" | "unknown"; origins: Origin[] };
  const parsedDefinitions = new Map<string, BaseExpression>(), noProof = (kind: Proof["kind"]): Proof => ({ kind, origins: [] });
  const definition = (key: string): [string, string] | undefined => definitions.has(key) ? [key, definitions.get(key)!] : [...definitions].find(([name]) => fold(name) === fold(key));
  const merge = (values: Proof[]): Proof => {
    const present = values.filter(value => value.kind !== "empty"); if (!present.length) return noProof("empty");
    if (present.some(value => value.kind !== present[0].kind)) return noProof("unknown");
    return { kind: present[0].kind, origins: present.flatMap(value => value.origins) };
  };
  /** Only branded File/note provenance can own a metadata-key rewrite. Metadata
   * objects stay data; unresolved formula/function owners are never guessed. */
  const proof = (node: BaseExpression, visiting = new Set<string>(), contextual = false): Proof => {
    if (++work > 250000) throw new Error("Property reference provenance exceeds its supported work limit.");
    if (node.type === "member" && formulaObject(node.object)) {
      const keys = possibleStrings(node.key); if (!keys) return noProof("unknown");
      return merge(keys.map(key => {
        if (key === null) return noProof("empty"); const entry = definition(key), context = contextual || node.object.type === "member", identity = (context ? "context:" : "row:") + entry?.[0];
        if (!entry || visiting.has(identity) || visiting.size >= 128) return noProof("unknown");
        let body = parsedDefinitions.get(entry[0]); if (!body) { body = parseBaseExpression(entry[1]); parsedDefinitions.set(entry[0], body); }
        const next = new Set(visiting); next.add(identity); return proof(body, next, context);
      }));
    }
    if (named(node, "file")) return { kind: "file", origins: [{ node, contextual }] };
    if (named(node, "note")) return { kind: "note", origins: [{ node, contextual }] };
    if (named(node, "this")) return { kind: "this", origins: [{ node, contextual: true }] };
    if (node.type === "call") {
      if (named(node.callee, "if") && node.args.length >= 2) return merge([proof(node.args[1], visiting, contextual), node.args[2] ? proof(node.args[2], visiting, contextual) : noProof("empty")]);
      if (named(node.callee, "file")) { const input = node.args[0] && proof(node.args[0], visiting, contextual); return input && ["file", "this"].includes(input.kind) ? input : { kind: "file", origins: [{ node, contextual }] }; }
      if (member(node.callee, "asfile")) return { kind: "file", origins: [{ node, contextual }] };
      if (named(node.callee, "list")) return noProof("list");
      if (node.callee.type === "name" && ["now", "today", "random", "date", "duration", "number", "min", "max", "link", "image", "icon", "html", "escapehtml"].includes(fold(node.callee.name))) return noProof("data");
      return noProof("unknown");
    }
    if (node.type === "member") {
      const owner = proof(node.object, visiting, contextual), key = fold(literal(node.key) ?? "");
      if (owner.kind === "this" && key === "file") return { kind: "file", origins: owner.origins };
      if (owner.kind === "this" && key === "note" || owner.kind === "file" && ["properties", "note"].includes(key)) return { kind: "note", origins: owner.origins };
      if (owner.kind === "file" && key === "file") return owner;
      if (node.object.type === "list" && node.key.type === "literal" && typeof node.key.value === "number" && Number.isInteger(node.key.value)) { const index = node.key.value < 0 ? node.object.items.length + node.key.value : node.key.value; return node.object.items[index] ? proof(node.object.items[index], visiting, contextual) : noProof("empty"); }
      return ["data", "note", "this", "file", "empty"].includes(owner.kind) ? noProof("data") : noProof("unknown");
    }
    if (node.type === "literal") return noProof(node.value === null ? "empty" : "data");
    return noProof(node.type === "list" ? "list" : "data");
  };
  const propertyIsRenamed = (owner: Proof): boolean => {
    if (change.kind !== "property" || !change.unrenamedFiles?.length) return true;
    if (!change.files) throw new Error("The property reference has no complete migration catalog.");
    const resolver = createBaseLinkResolver(change.files), skipped = new Set(change.unrenamedFiles), outcomes = new Set<boolean>();
    for (const origin of owner.origins) {
      const node = origin.node;
      if (named(node, "file") || named(node, "note") || named(node, "this")) {
        if (origin.contextual) throw new Error("A contextual property reference may target an excluded note. Review this owner explicitly in Source before renaming.");
        outcomes.add(true); continue;
      }
      let argument: BaseExpression | undefined;
      if (node.type === "call" && named(node.callee, "file")) argument = node.args[0];
      else if (node.type === "call" && node.callee.type === "member" && member(node.callee, "asfile")) argument = node.callee.object;
      const linked = argument?.type === "call" && named(argument.callee, "link");
      const alternatives = argument && possibleStrings(linked && argument.type === "call" ? argument.args[0] : argument);
      if (!alternatives) throw new Error("A computed file-property reference may target an excluded note whose property is not renamed. Make its file alternatives explicit in Source first.");
      for (let text of alternatives) if (text !== null) { if (linked && text.startsWith("[[") && text.endsWith("]]")) { text = text.slice(2, -2); const pipe = text.lastIndexOf("|"); if (pipe >= 0) text = text.slice(0, pipe); } const target = resolver(baseLinkpath(text), "")[0]; if (target) outcomes.add(!skipped.has(target.path)); }
    }
    if (outcomes.size > 1) throw new Error("This file-property reference mixes renamed and excluded notes. Review the property migration explicitly in Source.");
    return outcomes.has(true);
  };
  const mapPath = (text: string, mode: "file" | "image" | "link" | "hasLink"): string => {
    if (change.kind !== "files") return text;
    let path = text, prefix = "", suffix = "";
    if (mode === "link" && text.startsWith("[[") && text.endsWith("]]")) { prefix = "[["; path = text.slice(2, -2); const pipe = path.lastIndexOf("|"); if (pipe >= 0) { suffix = path.slice(pipe) + "]]"; path = path.slice(0, pipe); } else suffix = "]]"; }
    const subpath = mode === "image" ? "" : path.slice(baseLinkpath(path).length), lookup = mode === "image" ? path : baseLinkpath(path);
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(lookup)) return text;
    const candidates = before!(lookup, ""), target = candidates[0], moved = target && change.moves.get(target.path);
    if (!moved) return text;
    if (candidates.length > 1) throw new Error("The file reference “" + text + "” has multiple native destinations. Review its intended target explicitly.");
    if (mode === "hasLink") {
      for (const file of change.files) { if (++work > 250000) throw new Error("The reference proof exceeds its catalog budget."); const resolved = before!(lookup, file.path)[0]; if (resolved && resolved !== target) throw new Error("This hasLink spelling depends on the row's folder: " + text + ". Use an explicit vault path before moving it."); }
    }
    return prefix + moved + subpath + suffix;
  };
  const pathArgument = (node: BaseExpression, mode: "file" | "image" | "link" | "hasLink"): void => {
    const text = constant(node);
    if (text !== null) { const next = mapPath(text, mode); if (text !== next) edit(node, q(next)); return; }
    if (node.type === "call" && named(node.callee, "if") && node.args.length >= 2) { visit(node.args[0], node); pathArgument(node.args[1], mode); if (node.args[2]) pathArgument(node.args[2], mode); return; }
    if (node.type === "literal" && node.value === null) return;
    const alternatives = possibleStrings(node);
    if (alternatives) {
      const mappings = alternatives.filter((text): text is string => text !== null).map(text => [text, mapPath(text, mode)]).filter(([from, to]) => from !== to);
      if (mappings.length) { let mapped = "value"; for (const [from, to] of mappings.reverse()) mapped = "if(value == " + q(from) + ", " + q(to) + ", " + mapped + ")"; edit(node, "[" + source.slice(span(node).from, span(node).to) + "].map(" + mapped + ")[0]"); dynamic++; }
      return;
    }
    throw new Error("Dynamic " + mode + " reference cannot prove which moved path it uses. Keep the operation without link updates or first make its path alternatives explicit in Source.");
  };
  const visit = (node: BaseExpression, parent?: BaseExpression, lazy = new Set<string>()): void => {
    if (++work > 250000) throw new Error("Reference traversal exceeds its supported work limit.");
    if (change.kind !== "files") {
      if (change.kind === "formula" && node.type === "member" && formulaObject(node.object)) { changeKey(node); visit(node.object, node, lazy); return; }
      if (change.kind === "property") {
        if (node.type === "member" && !(parent?.type === "call" && parent.callee === node)) {
          const owner = proof(node.object), affected = node.key.type !== "literal" || typeof node.key.value === "string" && fold(node.key.value) === fold(change.from);
          if (affected && owner.kind === "unknown") throw new Error("The affected property reference owner cannot be proved to be File metadata or ordinary data. Review this formula dependency explicitly in Source.");
          if (["note", "this"].includes(owner.kind)) { if (affected && propertyIsRenamed(owner)) changeKey(node); visit(node.object, node, lazy); return; }
        }
        if (node.type === "call" && node.callee.type === "member" && node.args.length === 1) {
          const method = literal(node.callee.key), argument = node.args[0], key = literal(argument), affected = argument.type !== "literal" || typeof argument.value === "string" && fold(argument.value) === fold(change.from);
          if (affected && (method === null || fold(method) === "hasproperty")) {
            const owner = proof(node.callee.object);
            if (owner.kind === "unknown" || method === null && ["file", "this"].includes(owner.kind)) throw new Error("The affected File property-method owner/name is ambiguous. Review its dependency explicitly in Source.");
            if (["file", "this"].includes(owner.kind) && propertyIsRenamed(owner)) {
              if (key !== null) edit(argument, q(change.to));
              else { const raw = source.slice(span(argument).from, span(argument).to), nested = rewriteBaseExpressionReferences(raw, change, definitions); edit(argument, mappedKey(nested.source, change.from, change.to)); dynamic += nested.dynamic + 1; }
              visit(node.callee.object, node.callee, lazy); return;
            }
          }
        }
      }
      if (change.kind === "property" && node.type === "name" && fold(node.name) === fold(change.from) && !reserved.has(fold(node.name)) && !lazy.has(node.name) && !(parent?.type === "call" && parent.callee === node)) { edit(node, identifier(change.to) && !reserved.has(fold(change.to)) ? change.to : "note[" + q(change.to) + "]"); return; }
    } else if (node.type === "binary" && ["==", "!="].includes(node.op)) {
      for (const [field, value] of [[node.left, node.right], [node.right, node.left]]) if (field.type === "member" && fileObject(field.object) && literal(value) !== null) {
        const key = fold(literal(field.key) ?? ""), input = literal(value)!, outputs = new Set<string>();
        const part = (path: string): string => { const name = path.split("/").at(-1)!, dot = name.lastIndexOf("."), ext = dot > 0 ? name.slice(dot + 1) : ""; return key === "path" ? path : key === "folder" ? path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "/" : key === "fullname" ? name : key === "name" && ext !== "md" ? name : dot > 0 ? name.slice(0, dot) : name; };
        if (["path", "name", "basename", "fullname", "folder"].includes(key)) {
          for (const file of change.files) if (part(file.path) === input) outputs.add(part(change.moves.get(file.path) ?? file.path));
          if (outputs.size > 1) throw new Error("This file-field comparison names multiple targets with different rename outcomes: " + input);
          const output = [...outputs][0]; if (output !== undefined && output !== input) edit(value, q(output));
        }
      }
    } else if (node.type === "call") {
      if (node.callee.type === "name" && ["file", "link", "image"].includes(fold(node.callee.name)) && node.args[0]) {
        const argument = node.args[0];
        if (fileObject(argument) || argument.type === "call" && named(argument.callee, "link")) visit(argument, node, lazy);
        else pathArgument(argument, fold(node.callee.name) as "file" | "link" | "image");
        for (const arg of node.args.slice(1)) visit(arg, node, lazy); return;
      }
      if (node.callee.type === "member" && fold(literal(node.callee.key) ?? "") === "haslink" && node.args[0]) { pathArgument(node.args[0], "hasLink"); visit(node.callee.object, node.callee, lazy); return; }
      if (change.folder && node.callee.type === "member" && fold(literal(node.callee.key) ?? "") === "infolder" && literal(node.args[0]) !== null) { const value = literal(node.args[0])!, { from, to } = change.folder; if (value === from || value.startsWith(from + "/")) edit(node.args[0], q(to + value.slice(from.length))); return; }
    }
    if (node.type === "call" && node.callee.type === "member" && ["map", "filter", "reduce"].includes(fold(literal(node.callee.key) ?? ""))) {
      visit(node.callee.object, node.callee, lazy); const inner = new Set([...lazy, "value", "index", "key", ...(fold(literal(node.callee.key) ?? "") === "reduce" ? ["acc"] : [])]); node.args.forEach((arg, index) => visit(arg, node, index === 0 ? inner : lazy)); return;
    }
    for (const child of children(node)) visit(child, node, lazy);
  };
  visit(expression); const result = apply(source, edits); parseBaseExpression(result);
  return { source: result, edits, dynamic };
}

function sameData(a: unknown, b: unknown): boolean {
  const pending: [unknown, unknown][] = [[a, b]], seen = new WeakMap<object, WeakSet<object>>(); let work = 0;
  while (pending.length) { if (++work > 250000) return false; const [left, right] = pending.pop()!; if (Object.is(left, right)) continue; if (!left || !right || typeof left !== "object" || typeof right !== "object" || Array.isArray(left) !== Array.isArray(right)) return false; const prior = seen.get(left); if (prior?.has(right)) continue; if (prior) prior.add(right); else seen.set(left, new WeakSet([right])); const keys = Object.keys(left); if (keys.length !== Object.keys(right).length) return false; for (const key of keys) { if (!Object.hasOwn(right, key)) return false; pending.push([Reflect.get(left, key), Reflect.get(right, key)]); } }
  return true;
}
function safePlainScalar(value: string): boolean {
  if (/[\r\n]/.test(value)) return false;
  const parsed = parseDocument("value: " + value + "\n", { uniqueKeys: true });
  if (parsed.errors.length || parsed.warnings.length || !isMap(parsed.contents) || parsed.contents.items.length !== 1 || parsed.get("value") !== value) return false;
  const flow = parseDocument("value: [" + value + "]\n", { uniqueKeys: true }), sequence = flow.get("value", true);
  return !flow.errors.length && !flow.warnings.length && isSeq(sequence) && sequence.items.length === 1 && isScalar(sequence.items[0]) && sequence.items[0].value === value;
}
function scalarSpans(body: string, node: Scalar): { map(from: number, to: number): { from: number; to: number }; encode(value: string): string } {
  if (!node.range || !node.srcToken || node.anchor || node.tag || typeof node.value !== "string") throw new Error("This reference scalar has an alias/anchor/tag or no proved source span.");
  const raw = body.slice(node.range[0], node.range[1]), starts: number[] = [], ends: number[] = []; let decoded = "", encode = (value: string) => value;
  const add = (value: string, from: number, to: number): void => { decoded += value; for (let i = 0; i < value.length; i++) { starts.push(from); ends.push(to); } };
  if (raw.startsWith('"') && !/[\r\n]/.test(raw)) {
    encode = value => q(value).slice(1, -1);
    for (let at = 1; at < raw.length - 1;) { const from = at; if (raw[at] !== "\\") { add(raw[at], at, ++at); continue; } const match = /^\\(?:U[\da-fA-F]{8}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|.)/u.exec(raw.slice(at)); if (!match) throw new Error("Unsupported YAML escape in a reference scalar."); at += match[0].length; const value = parseDocument('v: "' + match[0] + '"').get("v"); if (typeof value !== "string") throw new Error("Unsupported YAML escape."); add(value, from, at); }
  } else if (raw.startsWith("'") && !/[\r\n]/.test(raw)) {
    encode = value => value.replaceAll("'", "''"); for (let at = 1; at < raw.length - 1;) { const from = at, character = raw[at++]; if (character === "'" && raw[at] === "'") at++; add(character, from, at); }
  } else {
    // Plain and block scalars only fold whitespace. Match every non-whitespace
    // character, retaining original indentation/newlines/header comments outside
    // an affected token. Reparse and complete-data equality prove the candidate.
    const token = node.srcToken, source = token.type === "block-scalar" ? token.source : raw, offset = token.type === "block-scalar" ? raw.length - source.length : 0;
    const actual = [...source.matchAll(/\S/gu)], expected = [...node.value.matchAll(/\S/gu)];
    if (actual.map(x => x[0]).join("") !== expected.map(x => x[0]).join("")) throw new Error("This folded/quoted reference cannot be mapped to exact source characters.");
    decoded = node.value; for (const [index, item] of expected.entries()) { for (let unit = 0; unit < item[0].length; unit++) { starts[item.index! + unit] = offset + actual[index].index! + unit; ends[item.index! + unit] = offset + actual[index].index! + unit + 1; } }
  }
  if (decoded !== node.value) throw new Error("The reference scalar's decoded source does not match its parser value.");
  return { encode, map(from, to) { if (from >= to || starts[from] === undefined || ends[to - 1] === undefined) throw new Error("Reference token boundaries are ambiguous in this YAML scalar."); return { from: node.range![0] + starts[from], to: node.range![0] + ends[to - 1] }; } };
}
function cycleCheck(data: Record<string, unknown>, renamed: string): void {
  const definitions = data.formulas as Record<string, unknown>, visiting = new Set<string>(), done = new Set<string>(), resolve = (key: string) => Object.keys(definitions).find(name => fold(name) === fold(key));
  function visit(name: string): void { if (visiting.has(name)) throw new Error("Renaming would retain or introduce a formula dependency cycle involving “" + name + "”."); if (done.has(name)) return; const value = definitions[name]; if (typeof value !== "string") throw new Error("A referenced formula has an invalid definition: " + name); visiting.add(name); const ast = parseBaseExpression(value); const walk = (node: BaseExpression): void => { if (node.type === "member" && formulaObject(node.object)) { const key = literal(node.key); if (key !== null) { const target = resolve(key); if (!target) throw new Error("A referenced formula is missing: " + key); visit(target); } } children(node).forEach(walk); }; walk(ast); visiting.delete(name); done.add(name); }
  visit(renamed);
}

/** Explicit preserve-references extension. Original1.12.7 name UI rekeys only the
 * definition and active order; it does not rewrite expression source. */
export function planBaseReferenceRewrite(source: string, selected: string, change: BaseReferenceChange): BaseReferencePlan {
  checked(change); const model = new BaseDocument(source), bom = source.startsWith("\ufeff") ? 1 : 0, body = source.slice(bom), doc = parseDocument(body, { uniqueKeys: true, keepSourceTokens: true, intAsBigInt: true });
  if (doc.errors.length || doc.warnings.length || !isMap(doc.contents)) throw new Error("Repair the base YAML before rewriting references.");
  if (!model.views.some(view => view.name === selected)) throw new Error("Choose the current saved view before rewriting references.");
  const expected = structuredClone(doc.toJS({ maxAliasCount: 32 })) as Record<string, unknown>, edits: BaseReferenceEdit[] = [], changes: string[] = [], warnings: string[] = [], known = new WeakSet<object>(); let work = 0;
  const definitions = doc.get("formulas", true), expressionDefinitions = new Map<string, string>();
  if (isMap(definitions)) for (const pair of definitions.items) if (isScalar(pair.key) && typeof pair.key.value === "string" && isScalar(pair.value) && typeof pair.value.value === "string") expressionDefinitions.set(pair.key.value, pair.value.value);
  const valueAt = (path: readonly (string | number)[]): unknown => path.reduce<unknown>((object, key) => Reflect.get(object as object, key), expected);
  const set = (path: readonly (string | number)[], value: unknown): void => { const object = valueAt(path.slice(0, -1)); Reflect.set(object as object, path.at(-1)!, value); };
  const scalar = (node: unknown, path: (string | number)[], expression = false): void => {
    if (!isScalar(node) || typeof node.value !== "string") { if (expression && node != null) throw new Error("This expression is not an ordinary string: " + path.join(" / ") + ". Repair its definition in Source before rewriting references."); return; }
    known.add(node); let next = node.value, tokenEdits: readonly BaseReferenceEdit[] = [];
    if (expression) { const result = rewriteBaseExpressionReferences(node.value, change, expressionDefinitions); next = result.source; tokenEdits = result.edits; if (result.dynamic) warnings.push("Preserve " + result.dynamic + " computed reference(s) with a single-evaluation mapping in " + path.join(" / ") + "."); }
    else if (change.kind !== "files") { const property = baseProperty(node.value); if (property.kind === (change.kind === "formula" ? "formula" : "note") && fold(property.name) === fold(change.from)) { next = (change.kind === "formula" ? "formula." : node.value.startsWith("note.") ? "note." : "") + change.to; tokenEdits = [{ from: 0, to: node.value.length, insert: next }]; } }
    if (next === node.value) return;
    const raw = node.range ? body.slice(node.range[0], node.range[1]) : "", mapping = scalarSpans(body, node);
    if (!/^["'|>]/.test(raw) && !/[\r\n]/.test(raw) && !safePlainScalar(next)) edits.push({ from: node.range![0], to: node.range![1], insert: q(next) });
    else for (const token of tokenEdits) edits.push({ ...mapping.map(token.from, token.to), insert: mapping.encode(token.insert) });
    set(path, next); changes.push(path.join(" / ") + ": " + q(node.value) + " → " + q(next));
  };
  const renameMapKey = (owner: YAMLMap, path: (string | number)[], from: string, to: string): void => {
    const pair = owner.items.find(item => isScalar(item.key) && item.key.value === from); if (!pair || !isScalar(pair.key)) throw new Error("The reference map key changed."); known.add(pair.key);
    const current = valueAt(path) as Record<string, unknown>; if (Object.keys(current).some(key => key !== from && fold(key) === fold(to))) throw new Error("The renamed property/formula already has a configuration at “" + to + "”.");
    const mapping = scalarSpans(body, pair.key), raw = body.slice(pair.key.range![0], pair.key.range![1]);
    edits.push(!/^["']/.test(raw) && !safePlainScalar(to) ? { from: pair.key.range![0], to: pair.key.range![1], insert: q(to) } : { ...mapping.map(0, from.length), insert: mapping.encode(to) });
    const next = Object.fromEntries(Object.entries(current).map(([key, value]) => [key === from ? to : key, value])); set(path, next);
  };
  if (change.kind === "formula") {
    if (!isMap(definitions)) throw new Error("There are no formula definitions to rename."); const keys = definitions.items.map(item => isScalar(item.key) ? String(item.key.value) : ""), key = keys.find(key => key === change.from);
    if (!key || keys.some(key => key !== change.from && key.normalize("NFKC").toLowerCase() === change.to.normalize("NFKC").toLowerCase())) throw new Error("Choose an existing formula and a distinct, unambiguous destination name.");
    renameMapKey(definitions, ["formulas"], change.from, change.to);
  }
  const expressionMap = (node: unknown, path: (string | number)[]): void => { if (node == null || isScalar(node) && node.value == null) return; if (!isMap(node) || node.anchor || node.tag) throw new Error("Aliased/anchored expression definitions need explicit Source review."); for (const pair of node.items) { if (!isScalar(pair.key) || typeof pair.key.value !== "string") throw new Error("Unproved expression key."); known.add(pair.key); scalar(pair.value, [...path, change.kind === "formula" && path[0] === "formulas" && pair.key.value === change.from ? change.to : pair.key.value], true); } };
  expressionMap(definitions, ["formulas"]); expressionMap(doc.get("summaries", true), ["summaries"]);
  const filters = (node: unknown, path: (string | number)[]): void => { if (++work > 25000) throw new Error("The reference traversal exceeds its supported work budget."); if (node == null) return; if (isScalar(node)) { if (typeof node.value === "string") scalar(node, path, true); return; } if (isSeq(node)) { if (node.anchor || node.tag) throw new Error("Anchored filter lists require Source review."); node.items.forEach((child, index) => filters(child, [...path, index])); } else if (isMap(node)) { if (node.anchor || node.tag) throw new Error("Anchored filters require Source review."); for (const pair of node.items) { if (!isScalar(pair.key) || !["and", "or", "not"].includes(String(pair.key.value))) throw new Error("Unknown filter grammar cannot prove its references."); known.add(pair.key); filters(pair.value, [...path, String(pair.key.value)]); } } else throw new Error("Aliased filters cannot be safely rewritten."); };
  filters(doc.get("filters", true), ["filters"]);
  const propertyMap = (owner: unknown, path: (string | number)[]): void => { if (!isMap(owner)) return; if (owner.anchor || owner.tag) throw new Error("Anchored property maps require Source review."); for (const pair of owner.items) if (isScalar(pair.key) && typeof pair.key.value === "string") { known.add(pair.key); if (change.kind === "files") continue; const prop = baseProperty(pair.key.value); if (prop.kind === (change.kind === "formula" ? "formula" : "note") && fold(prop.name) === fold(change.from)) renameMapKey(owner, path, pair.key.value, (change.kind === "formula" ? "formula." : pair.key.value.startsWith("note.") ? "note." : "") + change.to); } };
  const properties = doc.get("properties", true); propertyMap(properties, ["properties"]);
  if (isMap(properties)) for (const pair of properties.items) if (isMap(pair.value)) { const displayName = pair.value.get("displayName", true); if (isScalar(displayName)) known.add(displayName); }
  const views = doc.get("views", true); if (!isSeq(views) || views.anchor || views.tag) throw new Error("Unproved saved views cannot be reference-rewritten.");
  views.items.forEach((view, index) => {
    if (!isMap(view) || view.anchor || view.tag) throw new Error("Aliased saved views require Source review."); const path = ["views", index];
    if (!model.views[index] || !["table", "list", "cards"].includes(model.views[index].type)) throw new Error("An unsupported view may own unknown reference settings.");
    filters(view.get("filters", true), [...path, "filters"]);
    const order = view.get("order", true); if (isSeq(order)) order.items.forEach((node, at) => scalar(node, [...path, "order", at]));
    const sort = view.get("sort", true); if (isSeq(sort)) sort.items.forEach((node, at) => { if (isMap(node)) scalar(node.get("property", true), [...path, "sort", at, "property"]); });
    const group = view.get("groupBy", true); if (isMap(group)) scalar(group.get("property", true), [...path, "groupBy", "property"]);
    scalar(view.get("image", true), [...path, "image"]); propertyMap(view.get("summaries", true), [...path, "summaries"]); propertyMap(view.get("columnSize", true), [...path, "columnSize"]);
    // Native primitive groupOrder entries are literal row values, even when
    // their spelling resembles a property identifier. Complex/aliased owners
    // retain the conservative unknown-setting check below.
    const groupOrder = view.get("groupOrder", true); if (isSeq(groupOrder) && !groupOrder.anchor && !groupOrder.tag) for (const value of groupOrder.items) if (isScalar(value) && !value.anchor && !value.tag) known.add(value);
  });
  const suspicious = (text: string): boolean => {
    if (change.kind !== "files") return new RegExp("\\b" + (change.kind === "formula" ? "formula" : "note|properties") + "\\b", "iu").test(text) && fold(text).includes(fold(change.from));
    if ([...change.moves.keys()].some(path => text.includes(path))) return true;
    if (/\b(?:file|link|image|hasLink|inFolder)\s*\(/i.test(text)) { try { return rewriteBaseExpressionReferences(text, change, expressionDefinitions).source !== text; } catch { return true; } }
    return false;
  };
  const inspected = new WeakMap<object, Set<boolean>>();
  const inspect = (node: unknown, anchored = false, location = "Base"): void => {
    if (++work > 25000) throw new Error("The source reference proof exceeds its supported work budget.");
    if (node && typeof node === "object") { const previous = inspected.get(node); if (previous?.has(anchored)) return; if (previous) previous.add(anchored); else inspected.set(node, new Set([anchored])); }
    if (isAlias(node)) { const resolved = node.resolve(doc); if (resolved) inspect(resolved, true, location + " / alias"); return; }
    if (isScalar(node)) { if (!known.has(node) && typeof node.value === "string" && suspicious(node.value)) throw new Error("An unknown setting mentions the changed reference at " + location + ": " + node.value + ". Review its meaning in Source first."); if (anchored && node.range && edits.some(edit => edit.from >= node.range![0] && edit.to <= node.range![1])) throw new Error("An anchored parent shares the affected reference with another owner at " + location + "."); }
    else if (isMap(node)) { for (const pair of node.items) { const key = isScalar(pair.key) ? String(pair.key.value) : "unknown key"; inspect(pair.key, anchored || Boolean(node.anchor || node.tag), location + " / " + key); inspect(pair.value, anchored || Boolean(node.anchor || node.tag), location + " / " + key); } }
    else if (isSeq(node)) node.items.forEach((child, index) => inspect(child, anchored || Boolean(node.anchor || node.tag), location + " / " + index));
  }; inspect(doc.contents);
  const outputBody = apply(body, edits), output = source.slice(0, bom) + outputBody, after = parseDocument(outputBody, { uniqueKeys: true, intAsBigInt: true });
  if (after.errors.length || after.warnings.length || !sameData(after.toJS({ maxAliasCount: 32 }), expected)) throw new Error("The exact source splice would alter other YAML/alias data. Review this layout explicitly in Source.");
  const next = new BaseDocument(output); if (change.kind === "formula") cycleCheck(expected, change.to);
  const exact = edits.map(edit => Object.freeze({ ...edit, from: edit.from + bom, to: edit.to + bom })).sort((a, b) => a.from - b.from), first = exact[0]?.from ?? 0, last = Math.max(first, ...exact.map(edit => edit.to));
  return Object.freeze({ source: output, selected, names: Object.freeze(next.views.map(view => view.name)), description: "Preserve references with explicit, source-aware Bases refactoring. This is an extension to the supplied original name UI. Review every changed span; note data and unrelated YAML are retained.", edits: Object.freeze(exact), changes: Object.freeze(changes), warnings: Object.freeze(warnings), edit: Object.freeze({ from: first, to: last, insert: output.slice(first, output.length - (source.length - last)) }) });
}
