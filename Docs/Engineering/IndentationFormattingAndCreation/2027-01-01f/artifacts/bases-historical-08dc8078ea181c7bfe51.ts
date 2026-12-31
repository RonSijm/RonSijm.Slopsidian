import { parseDocument } from "yaml";
import { BaseEvaluator, baseDateText, isBaseDate, isBaseLink, isBaseUrl, isBaseTag, isBaseRichValue, isBaseRegExp, isBaseFormulas, baseValueString, localBaseValueKind, parseBaseExpression, type BaseFile, type BaseLink } from "./bases-expression";
import { baseDurationText, isBaseDuration } from "./bases-duration";
import { readBaseCollection } from "./bases-value-collections";
import { baseProperty, type BaseDocument } from "./bases-model";
import { readBaseNoteTemplate, type BaseNoteTemplateSeed } from "./bases-note-template";
import type { BaseNotePropertyDraft } from "./bases-note-creation";
import { newLinkedNotePath } from "./links";
import { parsePropertyValue, propertyName } from "./property-types";

type Expression = ReturnType<typeof parseBaseExpression>;
type Value = null | string | number | boolean | Value[] | { [key: string]: Value };
export interface BaseNoteInferenceContext {
  readonly context: BaseFile;
  readonly files: readonly BaseFile[];
  readonly now: number;
  readonly types: readonly { readonly name: string; readonly type: string }[];
  readonly newFile?: (folder: string | null) => BaseFile;
  readonly linkText?: (value: BaseLink) => { text: string; path?: string };
}
export interface BaseNoteDefaults {
  readonly properties: readonly BaseNotePropertyDraft[];
  /** "/" is an explicit root request; null or "" retains the ordinary preference. */
  readonly folder: string | null;
  readonly warnings: readonly string[];
  readonly seed?: BaseNoteTemplateSeed;
  readonly dependencies?: readonly string[];
  readonly fileDependent?: boolean;
  /** Complete widget registry used by a native fallback Note/This prototype. */
  readonly prototypeTypes?: readonly { readonly name: string; readonly type: string }[];
}
function target(node: Expression): { kind: "note" | "file" | "formula"; name: string } | null {
  if (node.type === "call" && node.callee.type === "name" && node.callee.name === "list" && node.args.length === 1) return target(node.args[0]);
  if (node.type === "name") return { kind: node.name === "file" ? "file" : "note", name: node.name };
  if (node.type !== "member" || node.object.type !== "name" || node.key.type !== "literal") return null;
  const namespace = ["note", "file", "formula"].includes(node.object.name);
  // The native classifier stringifies primitive literal indexes only for these
  // namespaces. A computed access into an ordinary note value is not a target.
  if (node.computed ? !namespace || !["string", "number", "boolean"].includes(typeof node.key.value) : typeof node.key.value !== "string") return null;
  const name = String(node.key.value);
  return namespace ? { kind: node.object.name as "note" | "file" | "formula", name }
    : { kind: "note", name: node.object.name + "." + name };
}
function safeName(name: string): string {
  if (propertyName(name) !== name || ["__proto__", "prototype", "constructor", "<<"].includes(name.toLowerCase())) throw new Error("Choose a safe, exact property name.");
  return name;
}
function text(value: string): string {
  if (value.length > 16384 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(value)) throw new Error("The inferred value exceeds the supported text/Unicode limit.");
  return JSON.stringify(value).replaceAll("\u0085", "\\u0085").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
}
/** Flow YAML retains signed zero recursively instead of rounding/coercing values. */
function yaml(value: Value, depth = 0, budget = { remaining: 65536 }): string {
  if (--budget.remaining < 0 || depth > 64) throw new Error("The inferred value exceeds the review depth or size.");
  if (value === null) return "null";
  if (typeof value === "string") return text(value);
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number") { if (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) throw new Error("An inferred number is not exactly representable."); return Object.is(value, -0) ? "-0" : String(value); }
  if (Array.isArray(value)) { if (value.length > 1024) throw new Error("An inferred list exceeds 1,024 values."); return "[" + value.map(item => yaml(item, depth + 1, budget)).join(", ") + "]"; }
  return "{" + Object.entries(value).map(([key, item]) => text(key) + ": " + yaml(item, depth + 1, budget)).join(", ") + "}";
}

/** Positive-rule suggestions; review remains authoritative, not a promise that every filter matches. */
export function inferBaseNoteDefaults(model: BaseDocument, viewName: string, assigned: (name: string) => string | null, context?: BaseNoteInferenceContext): BaseNoteDefaults {
  const warnings = new Set<string>(), values = new Map<string, { name: string; value: Value }>(), equalities = new Map<string, string>(), conflicts = new Set<string>();
  const dependencies = new Set<string>(), folders: { path: string; exact: boolean }[] = [], types = new Map(context?.types.map(info => [info.name.toLowerCase(), info]) ?? []);
  const warn = (message: string): void => { if (warnings.size < 32) warnings.add(message); };
  const skipped = (): void => warn("Some filters need values entered manually. OR, negated rules, strict comparisons and unsupported expressions do not supply defaults.");
  const type = (name: string): string => types.get(name.toLowerCase())?.type ?? assigned(name) ?? "text";
  const addFolder = (path: string, exact: boolean): void => {
    // Keep the native explicit-root sentinel distinct from its empty fallback.
    const folder = /^\/+$/u.test(path) ? "/" : exact ? path : path.replace(/^\/+|\/+$/g, "");
    if (!exact && !folder) return;
    try { const destination = (folder && folder !== "/" ? folder + "/" : "") + "__bases_default__.md"; if (folder.includes("\\") || newLinkedNotePath({ path: destination, subpath: "" }, "") !== destination) throw new Error(); folders.push({ path: folder, exact }); }
    catch { warn("A folder filter does not identify a supported vault folder. Choose the destination manually."); }
  };
  const assign = (name: string, value: Value, equality = false, missingOnly = false): void => {
    safeName(name); const key = name.toLowerCase(), previous = values.get(key), encoded = yaml(value);
    if (previous && previous.name !== name) conflicts.add(key);
    if (equality) { const prior = equalities.get(key); if (prior !== undefined && prior !== encoded) conflicts.add(key); else equalities.set(key, encoded); }
    if (!missingOnly || !previous) values.set(key, { name, value });
  };
  let count = 0;
  let fileDependent = false;
  let prototypesUsed = false;
  const placement = (): string | null => {
    if (!folders.length) return null;
    const length = (path: string): number => path === "/" ? 0 : path.length;
    const candidate = [...folders].sort((a, b) => length(b.path) - length(a.path) || Number(b.path === "/") - Number(a.path === "/"))[0].path;
    if (folders.every(value => value.exact ? value.path === candidate : !value.path || value.path === "/" || value.path === candidate || candidate.startsWith(value.path + "/"))) return candidate;
    warn("Folder filters conflict. Choose an existing destination manually."); return null;
  };
  const next = (): void => { if (++count > 2048) throw new Error("These filters exceed the default-inference review limit. Enter the new note explicitly."); };
  try {
    const data = parseDocument(model.source.replace(/^\ufeff/, ""), { intAsBigInt: true }).toJS({ maxAliasCount: 32 });
    const formulas = new Map<string, Expression>();
    for (const [name, source] of Object.entries(data.formulas ?? {})) {
      try { formulas.set(name, parseBaseExpression(String(source), literal => { parsePropertyValue("number", literal); })); }
      catch { /* Exact-value errors stay local to expressions using this formula. */ }
    }
    const now = context?.now ?? Date.now(), empty: BaseFile = { path: "", name: "", basename: "", extension: "", stat: { ctime: 0, mtime: 0, size: 0 }, properties: {}, tags: [], links: [] };
    if (!Number.isFinite(now)) throw new Error("The inference preview needs a valid clock snapshot.");
    const active = context?.context ?? empty, catalog = new Map((context?.files ?? []).map(file => [file.path, file])), budget = { remaining: 100000 };
    const observedLink = (file: BaseFile | null): void => { if (file?.path) dependencies.add(file.path); };
    const fallback = BaseEvaluator.inferredDefaults(active, [...types.values()], formulas, catalog, budget, now, observedLink, () => { prototypesUsed = true; });
    let phase: "folder" | "properties" = "folder", evaluator = fallback;
    let remainingValues = 65536;
    const convert = (value: unknown, depth = 0): Value => {
      if (--remainingValues < 0 || depth > 64) throw new Error("An inferred value exceeds the supported depth or size.");
      const kind = value && typeof value === "object" ? localBaseValueKind(value) : null;
      if (kind === "duration" && isBaseDuration(value)) return baseDurationText(value);
      if (kind === "date" && isBaseDate(value)) return baseDateText(value);
      if (kind === "url" && isBaseUrl(value)) return value.url;
      if (kind === "tag" && isBaseTag(value)) return value.tag;
      if (isBaseRichValue(value)) return value.data;
      if (isBaseRegExp(value) || isBaseFormulas(value)) return baseValueString(value);
      if (kind === "link" && isBaseLink(value) || kind === "file") {
        const link = isBaseLink(value) ? value : { kind: "base-link" as const, path: (value as unknown as { file: BaseFile }).file.path, display: "" };
        if (!context?.linkText) throw new Error("A file/link default needs the current vault resolver.");
        const result = context.linkText(link); if (result.path) dependencies.add(result.path); return result.text;
      }
      if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value as Value;
      if (Array.isArray(value)) { if (value.length > 1024) throw new Error("An inferred list exceeds 1,024 values."); return Array.from({ length: value.length }, (_, index) => convert(readBaseCollection(value, index), depth + 1)); }
      if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).map(key => [key, convert(readBaseCollection(value, key), depth + 1)]));
      throw new Error("This expression does not supply serializable note properties.");
    };
    const evaluate = (node: Expression): Value => {
      const visitedFormulas = new Set<string>();
      const visit = (value: Expression): void => {
        next();
        if (value.type === "name" && ["this", "file"].includes(value.name.toLowerCase())) {
          if (!context || !active.path) throw new Error("This default needs a saved query context.");
          if (value.name.toLowerCase() === "file" && phase === "properties") fileDependent = true; else dependencies.add(active.path);
        }
        if (value.type === "member") {
          if (phase === "properties" && value.object.type === "name" && value.object.name.toLowerCase() === "file" && value.key.type === "literal" && ["ctime", "mtime"].includes(String(value.key.value).toLowerCase())) warn("New-file time defaults use this preview's time; actual filesystem timestamps can differ.");
          if (value.object.type === "name" && value.object.name.toLowerCase() === "formula") { const requested = evaluator.evaluate(value.key); if (typeof requested === "string") { const key = formulas.has(requested) ? requested : [...formulas.keys()].find(name => name.toLowerCase() === requested.toLowerCase()) ?? requested; if (!visitedFormulas.has(key)) { visitedFormulas.add(key); const formula = formulas.get(key); if (formula) visit(formula); } } }
          visit(value.object); visit(value.key);
        } else if (value.type === "call") { visit(value.callee); value.args.forEach(visit); }
        else if (value.type === "list") value.items.forEach(visit);
        else if (value.type === "unary") visit(value.operand);
        else if (value.type === "binary") { visit(value.left); visit(value.right); }
      };
      visit(node); let value: unknown;
      if (evaluator === fallback) value = fallback.evaluateDefault(node);
      else try { value = evaluator.evaluate(node); } catch { value = fallback.evaluateDefault(node); }
      const result = convert(value); yaml(result); return result;
    };
    const expression = (node: Expression): void => {
      next();
      if (node.type === "binary" && node.op === "&&") { for (const child of [node.left, node.right]) { try { expression(child); } catch (error) { if (count > 2048) throw error; warn("A filter cannot supply exact supported defaults. Enter its values manually."); } } return; }
      if (node.type === "unary" && node.op === "!" && node.operand.type === "call" && node.operand.callee.type === "member" && node.operand.callee.key.type === "literal" && node.operand.callee.key.value === "isEmpty" && !node.operand.args.length) {
        if (phase === "folder") return;
        const property = target(node.operand.callee.object); if (property?.kind === "note") { assign(property.name, "", false, true); return; }
      }
      if (node.type === "binary" && ["==", ">=", "<="].includes(node.op)) {
        // Retain the delivered reversed-equality extension; inclusive bounds use the native left-hand target.
        for (const [left, right] of node.op === "==" ? [[node.left, node.right], [node.right, node.left]] : [[node.left, node.right]]) {
          const property = target(left); if (!property) continue;
          const folderRule = property.kind === "file" && property.name === "folder" && node.op === "==";
          if (phase === "folder" ? !folderRule : folderRule) continue;
          const value = evaluate(right);
          if (property.kind === "note") { assign(property.name, value, node.op === "=="); return; }
          if (property.kind === "file" && property.name === "folder" && node.op === "==" && typeof value === "string") { addFolder(value, true); return; }
          if (property.kind === "file" && property.name === "ext" && value === "md" && node.op === "==") return;
        }
      }
      if (node.type === "call" && node.callee.type === "member" && node.callee.key.type === "literal" && typeof node.callee.key.value === "string" && node.args.length) {
        const property = target(node.callee.object), method = node.callee.key.value;
        if (property) {
          const folderRule = property.kind === "file" && method === "inFolder";
          if (phase === "folder" ? !folderRule : folderRule) return;
          const args = node.args.map(evaluate); let value = args.length === 1 ? args[0] : args;
          if (property.kind === "note" && ["startsWith", "endsWith", "contains", "containsAny", "containsAll"].includes(method)) { if (type(property.name) === "multitext" && !Array.isArray(value)) value = [value]; assign(property.name, value); return; }
          if (property.kind === "file" && typeof value === "string") {
            if (method === "inFolder") { addFolder(value, false); return; }
            if (method === "hasProperty") { assign(value, null, false, true); return; }
            if (method === "hasTag") { const previous = values.get("tags"); if (!previous || Array.isArray(previous.value)) assign("tags", [...(previous?.value as Value[] ?? []), value]); return; }
          }
        }
      }
      if (node.type === "literal" && node.value === true) return;
      if (phase === "properties") skipped();
    };
    const expressions: Expression[] = [];
    const filter = (value: unknown, depth = 0): void => {
      next(); if (depth > 24) throw new Error("These filters exceed the default-inference nesting limit. Enter the new note explicitly.");
      if (value == null) return;
      if (typeof value === "string") {
        try { expressions.push(parseBaseExpression(value, literal => { parsePropertyValue("number", literal); })); }
        catch (error) { if (count > 2048) throw error; warn("A filter cannot supply exact supported defaults. Enter its values manually."); }
        return;
      }
      if (typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 1 && Object.hasOwn(value, "and")) {
        const children = Reflect.get(value, "and"); if (Array.isArray(children)) { for (const child of children) filter(child, depth + 1); return; }
      }
      skipped();
    };
    filter(data.filters); filter(data.views?.[model.view(viewName).index]?.filters);
    const apply = (): void => { for (const node of expressions) try { expression(node); } catch (error) { if (count > 2048) throw error; warn("A filter cannot supply exact supported defaults. Enter its values manually."); } };
    apply();
    const folder = placement(), proposed = context?.newFile?.(folder) ?? { ...empty, path: (folder && folder !== "/" ? folder + "/" : "") + "New note.md", name: "New note.md", basename: "New note", extension: "md", stat: { ctime: now, mtime: now, size: 0 } };
    phase = "properties"; evaluator = new BaseEvaluator({ ...proposed, properties: {}, types: {} }, active, formulas, catalog, budget, now, observedLink); apply();
    for (const key of model.view(viewName).order) { const property = baseProperty(key); if (property.kind === "note") { try { assign(property.name, null, false, true); } catch { warn("A visible property cannot supply a safe empty default."); } } }
  } catch (error) {
    return Object.freeze({ properties: Object.freeze([]), folder: null, warnings: Object.freeze([error instanceof Error ? error.message : "Unable to infer these defaults. Enter the note explicitly."]) });
  }
  const lines: string[] = [];
  for (const [key, entry] of values) {
    if (conflicts.has(key)) { warn(`Conflicting filters for "${entry.name}". Enter that property manually.`); continue; }
    try { lines.push(text(entry.name) + ": " + yaml(entry.value)); }
    catch { warn(`"${entry.name}" cannot supply an exact supported default. Enter it manually.`); }
  }
  let seed: BaseNoteTemplateSeed;
  try { seed = readBaseNoteTemplate(lines.length ? "---\n" + lines.join("\n") + "\n---\n" : "", assigned); }
  catch { return Object.freeze({ properties: Object.freeze([]), folder: null, warnings: Object.freeze(["These inferred defaults exceed the supported complete review. Enter the note explicitly."]) }); }
  return Object.freeze({ properties: seed.properties, folder: placement(), seed, dependencies: Object.freeze([...dependencies].sort()), fileDependent,
    prototypeTypes: prototypesUsed ? Object.freeze([...types.values()].map(info => Object.freeze({ ...info }))) : undefined, warnings: Object.freeze([...warnings]) });
}
