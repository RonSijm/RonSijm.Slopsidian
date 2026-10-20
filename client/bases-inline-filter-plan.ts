import { isMap, isScalar, isSeq, parseDocument, type Node } from "yaml";
import { BaseDocument } from "./bases-model";
import { baseFilterLimits, baseFilterStructure, planBaseFilters, readBaseFilterState, type BaseFilterChanges, type BaseFilterDraft, type BaseFilterPlan, type BaseFilterScope, type BaseFilterState } from "./bases-filters";

type Edit = { from: number; to: number; insert: string };
const quote = (value: unknown): string => JSON.stringify(value).replace(/[\u0085\u2028\u2029]/g, character => "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));
const unicode = (value: string): boolean => !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(value);
const issue = (error: unknown): string => error instanceof Error ? error.message : String(error);

/** Advanced editor contents are data, including empty or invalid expressions. Never execute them. */
export function baseInlineFilterValue(draft: BaseFilterDraft | null): unknown {
  baseFilterStructure(draft);
  const visit = (node: BaseFilterDraft | null): unknown => {
    if (node === null) { return null; }
    if (node.kind === "expression") {
      if (Object.keys(node).sort().join(",") !== "expression,kind" || typeof node.expression !== "string" || node.expression.length > baseFilterLimits.expression || !unicode(node.expression) || node.expression.includes("\0")) { throw new Error("A filter expression needs at most 4,096 characters of valid Unicode without NUL."); }
      return node.expression;
    }
    if (node.kind !== "group" || Object.keys(node).sort().join(",") !== "children,kind,operator" || !["and", "or", "not"].includes(node.operator)) { throw new Error("Choose All, Any or None for the filter group."); }
    return { [node.operator]: node.children.map(visit) };
  };
  return visit(draft);
}

function draft(value: unknown, depth = 0, work = { nodes: 0 }, seen = new WeakSet<object>()): BaseFilterDraft | null {
  if (value == null && depth === 0) { return null; }
  if (++work.nodes > baseFilterLimits.nodes || depth >= baseFilterLimits.depth) { throw new Error("This filter exceeds 64 entries or eight nested levels. Edit its source explicitly."); }
  if (typeof value === "string") { const result: BaseFilterDraft = { kind: "expression", expression: value }; baseInlineFilterValue(result); return result; }
  if (!value || typeof value !== "object" || Array.isArray(value) || seen.has(value) || Object.keys(value).length !== 1) { throw new Error("This filter structure needs source editing."); }
  seen.add(value); const operator = Object.keys(value)[0]; if (!["and", "or", "not"].includes(operator) || !Array.isArray(Reflect.get(value, operator))) { throw new Error("This filter structure needs source editing."); }
  return { kind: "group", operator: operator as "and" | "or" | "not", children: (Reflect.get(value, operator) as unknown[]).map(child => { const result = draft(child, depth + 1, work, seen); if (!result) { throw new Error("A nested filter entry cannot be null."); } return result; }) };
}

function inspect(source: string, selected: string) {
  const model = new BaseDocument(source), bom = source.startsWith("\ufeff") ? 1 : 0, body = source.slice(bom), document = parseDocument(body, { uniqueKeys: true, keepSourceTokens: true, intAsBigInt: true });
  if (document.errors.length || document.warnings.length) { throw new Error("Keep invalid YAML in source editing."); }
  const sequence = document.get("views", true), index = model.views.findIndex(view => view.name === selected), root = document.contents, owner = isSeq(sequence) ? sequence.items[index] : null;
  if (!isMap(root) || !isMap(owner)) { throw new Error("Choose an explicit saved named view before editing filters."); }
  const data = document.toJS({ maxAliasCount: 32 }) as Record<string, unknown> & { views: Record<string, unknown>[] };
  const nodes = { global: root.get("filters", true) as Node | undefined, view: owner.get("filters", true) as Node | undefined };
  const values = { global: data.filters, view: data.views[index].filters };
  return { source, model, bom, body, nodes, values, data };
}

function placeholders(state: ReturnType<typeof inspect>) {
  const rawToSafe = new Map<string, string>(), safeToRaw = new Map<string, string>(), masks: Edit[] = [];
  const safe = (raw: string): string => { let value = rawToSafe.get(raw); if (!value) { value = quote("inline-filter-" + rawToSafe.size); rawToSafe.set(raw, value); safeToRaw.set(value, raw); } return value; };
  const walk = (node: unknown, depth = 0): void => {
    if (depth >= baseFilterLimits.depth) { return; }
    if (isScalar(node) && typeof node.value === "string" && node.range) { masks.push({ from: state.bom + node.range[0], to: state.bom + node.range[1], insert: quote(safe(node.value)) + (state.body.slice(node.range[0], node.range[1]).match(/\r?\n$/)?.[0] ?? "") }); }
    else if (isMap(node)) { const keys = node.items.filter(pair => isScalar(pair.key)).map(pair => String((pair.key as { value: unknown }).value)); if (keys.length === 1 && ["and", "or", "not"].includes(keys[0])) { const children = node.get(keys[0], true); if (isSeq(children)) { children.items.forEach(child => walk(child, depth + 1)); } } }
  };
  walk(state.nodes.global); walk(state.nodes.view); masks.sort((a, b) => a.from - b.from);
  let text = state.source; for (const mask of [...masks].reverse()) { text = text.slice(0, mask.from) + mask.insert + text.slice(mask.to); }
  const originalOffset = (offset: number): number => { let delta = 0; for (const mask of masks) { const start = mask.from + delta, end = start + mask.insert.length; if (offset <= start) { break; } if (offset < end) { throw new Error("A filter edit crossed a masked scalar boundary. Its source was retained."); } delta += mask.insert.length - (mask.to - mask.from); } return offset - delta; };
  const maskedDraft = (node: BaseFilterDraft | null): BaseFilterDraft | null => node === null ? null : node.kind === "expression" ? { kind: "expression", expression: safe(node.expression) } : { kind: "group", operator: node.operator, children: node.children.map(child => maskedDraft(child)!) };
  const unmask = (insert: string): string => { const replacements = new Map([...safeToRaw].map(([safeValue, raw]) => [quote(safeValue), quote(raw)])); if (!replacements.size) { return insert; } const pattern = new RegExp([...replacements.keys()].map(value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g"); return insert.replace(pattern, value => replacements.get(value)!); };
  return { text, originalOffset, maskedDraft, unmask };
}

export function readBaseInlineFilterState(source: string, selected: string): BaseFilterState {
  const state = inspect(source, selected), mask = placeholders(state), guarded = readBaseFilterState(mask.text, selected);
  const read = (scope: BaseFilterScope) => {
    const node = state.nodes[scope], text = node?.range ? state.body.slice(node.range[0], node.range[1]) : "No filter";
    try { if (!guarded[scope].editable) { throw new Error(guarded[scope].issue); } const value = draft(state.values[scope]); baseInlineFilterValue(value); return Object.freeze({ draft: value, editable: true, source: text, issue: "" }); }
    catch (error) { return Object.freeze({ draft: null, editable: false, source: text, issue: issue(error) }); }
  };
  return Object.freeze({ global: read("global"), view: read("view") });
}

/** Reuse the strict structural planner, then restore raw formula strings only inside its proved edits. */
export function planBaseInlineFilters(source: string, selected: string, changes: BaseFilterChanges): BaseFilterPlan {
  if (!changes || typeof changes !== "object" || Object.keys(changes).some(key => !["global", "view"].includes(key))) { throw new Error("Choose All views or This view filters."); }
  const state = inspect(source, selected), initial = readBaseInlineFilterState(source, selected), mask = placeholders(state), wanted: BaseFilterChanges = {}, expected = structuredClone(state.data);
  for (const scope of ["global", "view"] as const) {
    if (!Object.hasOwn(changes, scope)) { continue; } const value = baseInlineFilterValue(changes[scope]!);
    if (JSON.stringify(value) === JSON.stringify(baseInlineFilterValue(initial[scope].draft)) && initial[scope].editable) { continue; }
    if (!initial[scope].editable) { throw new Error(initial[scope].issue); }
    wanted[scope] = mask.maskedDraft(changes[scope]!); const owner = scope === "global" ? expected : expected.views[state.model.view(selected).index]; owner.filters = value;
  }
  const structural = planBaseFilters(mask.text, selected, wanted), edits = structural.edits.map(edit => Object.freeze({ from: mask.originalOffset(edit.from), to: mask.originalOffset(edit.to), insert: mask.unmask(edit.insert) }));
  let output = source; for (const edit of [...edits].sort((a, b) => b.from - a.from)) { output = output.slice(0, edit.from) + edit.insert + output.slice(edit.to); }
  if (output.length > 1024 * 1024) { throw new Error("The base would exceed its 1 MiB source limit."); }
  const result = inspect(output, selected), seen = new WeakMap<object, WeakSet<object>>(), pending: { a: unknown; b: unknown; depth: number }[] = [{ a: expected, b: result.data, depth: 0 }]; let work = 0;
  while (pending.length) {
    const { a, b, depth } = pending.pop()!; if (++work > 25000 || depth > 64) { throw new Error("This source exceeds bounded filter YAML review. Edit its configuration in Source."); } if (Object.is(a, b)) { continue; }
    if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) { throw new Error("This filter edit would change unrelated YAML or alias ownership. Its source was retained."); }
    const prior = seen.get(a); if (prior?.has(b)) { continue; } if (prior) { prior.add(b); } else { seen.set(a, new WeakSet([b])); }
    const keys = Object.keys(a); if (keys.length !== Object.keys(b).length || keys.some(key => !Object.hasOwn(b, key))) { throw new Error("This filter edit would change unrelated YAML or alias ownership. Its source was retained."); } for (const key of keys) { pending.push({ a: Reflect.get(a, key), b: Reflect.get(b, key), depth: depth + 1 }); }
  }
  const from = Math.min(...edits.map(edit => edit.from)), to = Math.max(...edits.map(edit => edit.to)), edit = Object.freeze({ from, to, insert: output.slice(from, output.length - (source.length - to)) });
  return Object.freeze({ source: output, selected, names: Object.freeze(state.model.views.map(view => view.name)), description: "Change inline filters in “" + selected + "” while retaining every unrelated source span.", edits: Object.freeze(edits), edit, changes: Object.freeze(structural.changes.map(change => Object.freeze({ scope: change.scope, before: initial[change.scope].source, after: quote(baseInlineFilterValue(changes[change.scope]!)) }))) });
}
