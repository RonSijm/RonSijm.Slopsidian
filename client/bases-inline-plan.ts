import { isAlias, isMap, isNode, isScalar, isSeq, parseDocument, type Node, type YAMLMap } from "yaml";
import { BaseDocument, MAX_BASE_LIST_SEPARATOR, baseProperty, supportedBaseView, type BaseSort } from "./bases-model";
import { planBaseGroupOrder } from "./bases-group-order";
import { readBaseGroupOrderValues, type BaseGroupOrderValue } from "./bases-group-order-values";
import type { BaseViewPlan } from "./bases-view-management";

export interface BaseInlineViewFieldsPatch {
  readonly type?: "table" | "list" | "cards";
  readonly groupBy?: BaseSort | null;
  readonly groupOrder?: readonly BaseGroupOrderValue[] | null;
}

export interface BaseInlineLayoutOptionsPatch {
  readonly rowHeight?: null | "medium" | "tall" | "extra";
  readonly cardSize?: number;
  readonly image?: string | null;
  readonly imageFit?: null | "contain";
  readonly imageAspectRatio?: number;
  readonly markers?: "bullet" | "number" | "none";
  readonly indentProperties?: boolean;
  readonly separator?: string;
}

/** Native layout controls alter only their own scalar, never the other layout's data. */
export function planBaseInlineLayoutOptions(source: string, selected: string, patch: BaseInlineLayoutOptionsPatch): BaseViewPlan {
  const layoutKeys = { table: ["rowHeight"], cards: ["cardSize", "image", "imageFit", "imageAspectRatio"], list: ["markers", "indentProperties", "separator"] };
  const fields = dataFields(patch, Object.values(layoutKeys).flat()), model = new BaseDocument(source), view = model.views.find(view => view.name === selected);
  if (!view || !supportedBaseView(view.type)) { throw new Error("Choose the current named Table, List or Cards view."); }
  const allowed = layoutKeys[view.type as keyof typeof layoutKeys];
  for (const [key, value] of Object.entries(fields)) {
    if (!allowed.includes(key)) { throw new Error("This control belongs to another view layout. Reopen its current configuration."); }
    switch (key) {
      case "rowHeight": if (value !== null && !["medium", "tall", "extra"].includes(value as string)) { throw new Error("Choose short, medium, tall or extra tall rows."); } break;
      case "cardSize": case "imageAspectRatio": {
        const [minimum, maximum] = key === "cardSize" ? [50, 800] : [0.25, 2.5];
        if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) { throw new Error("Choose a supported Cards " + key + " from " + minimum + " to " + maximum + "."); } break;
      }
      case "image": {
        if (value === null) { break; }
        if (typeof value !== "string" || !value || /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(value)) { throw new Error("Choose a supported cover property, or clear it."); }
        const property = baseProperty(value); if (property.kind === "file" && property.name !== "file") { throw new Error("Choose a note/formula cover property or file.file."); } break;
      }
      case "imageFit": if (value !== null && value !== "contain") { throw new Error("Choose cover or contain image fit."); } break;
      case "markers": if (!["bullet", "number", "none"].includes(value as string)) { throw new Error("Choose bullet, number or no List markers."); } break;
      case "indentProperties": if (typeof value !== "boolean") { throw new Error("Choose whether to indent List properties."); } break;
      case "separator": if (typeof value !== "string" || value.length > MAX_BASE_LIST_SEPARATOR || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(value)) { throw new Error("Choose a List separator of at most " + MAX_BASE_LIST_SEPARATOR + " characters without unsupported control characters."); } break;
    }
  }
  const bom = source.startsWith("\ufeff") ? 1 : 0, body = source.slice(bom), doc = parseDocument(body, { keepSourceTokens: true, uniqueKeys: true, intAsBigInt: true });
  const root = doc.contents, views = doc.get("views", true), node = isSeq(views) ? views.items[view.index] : null;
  const identities = model.views.map(view => view.name.normalize("NFKC").toLowerCase());
  if (new Set(identities).size !== identities.length) { throw new Error("These named views are ambiguous. Rename them in Source first."); }
  if (!isMap(root) || root.anchor || root.tag || !isSeq(views) || views.anchor || views.tag || !isMap(node) || node.anchor || node.tag || !node.range) { throw refuse(); }
  scalar(node.get("name", true)); scalar(node.get("type", true));
  const expected = structuredClone(doc.toJS({ maxAliasCount: 32 })) as { views: Record<string, unknown>[] }, target = expected.views[view.index], edits: Edit[] = [];
  const endOfLine = (at: number): string => { const end = body.indexOf("\n", at); return end >= 0 ? body[end - 1] === "\r" ? "\r\n" : "\n" : body.includes("\r\n") ? "\r\n" : "\n"; };
  for (const [key, value] of Object.entries(fields)) {
    const original = target[key], equivalent = typeof original === "bigint" && typeof value === "number" ? Number.isSafeInteger(value) && original === BigInt(value) : Object.is(original, value);
    if (value === null && !Object.hasOwn(target, key) || value !== null && equivalent) { continue; }
    const pair = node.items.find(pair => isScalar(pair.key) && pair.key.value === key);
    if (pair) {
      scalar(pair.key); scalar(pair.value);
      if (value === null) {
        if (node.srcToken?.type !== "block-map" || pair.key.commentBefore || pair.key.comment || pair.value.commentBefore || pair.value.comment) { throw refuse(); }
        const from = body.lastIndexOf("\n", pair.key.range[0] - 1) + 1, to = pair.value.range[2], previous = body.lastIndexOf("\n", Math.max(0, from - 2)) + 1;
        if (!/^ *$/.test(body.slice(from, pair.key.range[0])) || /^\s*#/.test(body.slice(previous, from)) || to < body.length && body[to - 1] !== "\n") { throw refuse(); }
        edits.push({ from, to, insert: "" });
      } else { edits.push({ from: pair.value.range[0], to: pair.value.range[1], insert: JSON.stringify(value) }); }
    } else if (value !== null) {
      const literal = key + ": " + JSON.stringify(value);
      if (node.srcToken?.type === "block-map") {
        const at = node.range[2], eol = endOfLine(at);
        if (node.srcToken.indent > 64 || at < body.length && body[at - 1] !== "\n") { throw refuse(); }
        edits.push({ from: at, to: at, insert: (body[at - 1] === "\n" ? "" : eol) + " ".repeat(node.srcToken.indent) + literal + eol });
      } else if (node.srcToken?.type === "flow-collection" && node.srcToken.start.type === "flow-map-start") {
        const close = node.srcToken.end.find(token => token.type === "flow-map-end");
        if (!close || body.slice(node.range[0], close.offset).includes("\n")) { throw refuse(); }
        const before = body.slice(node.range[0] + 1, close.offset).trim();
        const appended = edits.some(edit => edit.from === close.offset && edit.to === close.offset);
        edits.push({ from: close.offset, to: close.offset, insert: (appended || before && !before.endsWith(",") ? ", " : before ? " " : "") + literal });
      } else { throw refuse(); }
    }
    if (value === null) { delete target[key]; } else { target[key] = typeof value === "number" && Number.isInteger(value) ? BigInt(value) : value; }
  }
  const combined: Edit[] = [];
  for (const edit of edits) { const prior = combined.find(prior => prior.from === edit.from && prior.to === edit.to && edit.from === edit.to); if (prior) { prior.insert += edit.insert; } else { combined.push({ ...edit }); } }
  let output = body, end = body.length;
  for (const edit of combined.sort((a, b) => b.from - a.from || b.to - a.to)) { if (edit.from < 0 || edit.to < edit.from || edit.to > end) { throw refuse(); } output = output.slice(0, edit.from) + edit.insert + output.slice(edit.to); end = edit.from; }
  const check = parseDocument(output, { uniqueKeys: true, intAsBigInt: true });
  if (check.errors.length || check.warnings.length || !same(expected, check.toJS({ maxAliasCount: 32 }))) { throw new Error("This change would alter another YAML or alias owner. Edit this field in Source."); }
  output = source.slice(0, bom) + output;
  if (output === source) { throw new Error("Change a layout option before saving."); }
  const result = new BaseDocument(output); let from = 0, to = source.length, nextEnd = output.length;
  while (from < to && from < nextEnd && source[from] === output[from]) { from++; }
  while (to > from && nextEnd > from && source[to - 1] === output[nextEnd - 1]) { to--; nextEnd--; }
  return Object.freeze({ source: output, selected, names: Object.freeze(result.views.map(view => view.name)), description: "Change layout options; retain other layout data and note contents.", edit: Object.freeze({ from, to, insert: output.slice(from, nextEnd) }) });
}
type Edit = { from: number; to: number; insert: string };
const refuse = (): Error => new Error("These view fields need Source editing. Keep explicit named view mappings and unambiguous, unanchored changed fields; existing source was retained.");
const canonical = (key: string): string => { const value = baseProperty(key); return value.kind + "." + value.name; };
function dataFields(value: unknown, names: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) { throw new Error("Choose explicit supported view fields."); }
  const descriptors = Object.getOwnPropertyDescriptors(value), keys = Reflect.ownKeys(value);
  if (keys.some(key => typeof key !== "string" || !names.includes(key) || !Object.hasOwn(descriptors[key], "value"))) { throw new Error("Unsupported view field or property accessor."); }
  return Object.fromEntries(keys.map(key => [key, descriptors[key as string].value]));
}
function same(a: unknown, b: unknown, seen = new WeakMap<object, WeakSet<object>>()): boolean {
  if (Object.is(a, b)) { return true; }
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) { return false; }
  const prior = seen.get(a); if (prior?.has(b)) { return true; }
  if (prior) { prior.add(b); } else { seen.set(a, new WeakSet([b])); }
  const keys = Object.keys(a); return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && same(Reflect.get(a, key), Reflect.get(b, key), seen));
}
function scalar(node: unknown): asserts node is Node & { range: [number, number, number] } {
  if (!isScalar(node) || !node.range || node.range[1] <= node.range[0] || node.anchor || node.tag || !node.srcToken
    || !["scalar", "single-quoted-scalar", "double-quoted-scalar"].includes(node.srcToken.type)) { throw refuse(); }
}

/** Native layout/group field edits, with the existing typed group-order planner. */
export function planBaseInlineViewFields(source: string, selected: string, patch: BaseInlineViewFieldsPatch): BaseViewPlan {
  const fields = dataFields(patch, ["type", "groupBy", "groupOrder"]), initial = new BaseDocument(source), current = initial.views.find(view => view.name === selected);
  if (!current) { throw new Error("The selected named view changed. Choose its current view first."); }
  if (Object.hasOwn(fields, "type") && (typeof fields.type !== "string" || !supportedBaseView(fields.type))) { throw new Error("Choose Table, List or Cards. This layout is not implemented."); }
  let groupBy: BaseSort | null | undefined;
  if (Object.hasOwn(fields, "groupBy")) {
    if (fields.groupBy === null) { groupBy = null; }
    else {
      const group = dataFields(fields.groupBy, ["property", "direction"]);
      if (typeof group.property !== "string" || /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(group.property)
        || group.direction !== "ASC" && group.direction !== "DESC") { throw new Error("Grouping needs a supported property and ASC or DESC direction."); }
      baseProperty(group.property); groupBy = { property: group.property, direction: group.direction };
    }
  }
  const changedProperty = Boolean(groupBy && canonical(groupBy.property) !== (current.groupBy ? canonical(current.groupBy.property) : null));
  let order: BaseGroupOrderValue[] | null | undefined;
  if (Object.hasOwn(fields, "groupOrder")) {
    if (fields.groupOrder === null) { order = null; }
    else {
      const values = fields.groupOrder;
      if (!Array.isArray(values) || values.length > 128) { throw new Error("Choose a bounded typed group-order array."); }
      const descriptors = Object.getOwnPropertyDescriptors(values), copy: unknown[] = [];
      for (let index = 0; index < values.length; index++) { if (!Object.hasOwn(descriptors[index] ?? {}, "value")) { throw new Error("Group order needs dense data values without accessors."); } copy.push(descriptors[index].value); }
      order = readBaseGroupOrderValues(copy);
    }
  }
  if (groupBy === null) {
    if (order !== undefined && order !== null) { throw new Error("Remove manual group order when removing grouping."); }
    order = null;
  } else if (changedProperty && order === undefined && current.groupOrder !== null) { order = []; }
  if (changedProperty && order?.length) { throw new Error("Changing the grouping property resets manual order. Choose its new values after that change."); }
  if (order !== undefined && order !== null && !(groupBy ?? current.groupBy)) { throw new Error("Choose a grouping property before manual group order."); }
  if ((order !== undefined || changedProperty) && current.groupOrderIssue) { throw new Error(current.groupOrderIssue); }

  const bom = source.startsWith("\ufeff") ? 1 : 0, body = source.slice(bom), doc = parseDocument(body, { keepSourceTokens: true, uniqueKeys: true, intAsBigInt: true });
  const root = doc.contents, views = doc.get("views", true), index = initial.views.findIndex(view => view.name === selected), node = isSeq(views) ? views.items[index] : null;
  const names = initial.views.map(view => view.name.normalize("NFKC").toLowerCase());
  if (new Set(names).size !== names.length) { throw new Error("These view names are ambiguous after Unicode normalization or case. Rename them in Source first."); }
  if (!isMap(root) || root.anchor || root.tag || !isSeq(views) || views.anchor || views.tag || !isMap(node) || node.anchor || node.tag || !node.range) { throw refuse(); }
  scalar(node.get("name", true)); scalar(node.get("type", true));
  const data = doc.toJS({ maxAliasCount: 32 }) as { views: Record<string, unknown>[] }, expected = structuredClone(data), target = expected.views[index], edits: Edit[] = [];
  const eolAt = (at: number): string => { const end = body.indexOf("\n", at); return end >= 0 ? body[end - 1] === "\r" ? "\r\n" : "\n" : body.includes("\r\n") ? "\r\n" : "\n"; };
  const set = (owner: YAMLMap, key: string, value: string): void => {
    if (owner.anchor || owner.tag || !owner.range) { throw refuse(); }
    const pair = owner.items.find(pair => isScalar(pair.key) && pair.key.value === key);
    if (pair) { scalar(pair.key); scalar(pair.value); edits.push({ from: pair.value.range[0], to: pair.value.range[1], insert: value }); return; }
    if (owner.srcToken?.type === "block-map") {
      const at = owner.range[2], eol = eolAt(at);
      if (owner.srcToken.indent > 64 || at < body.length && body[at - 1] !== "\n") { throw refuse(); }
      edits.push({ from: at, to: at, insert: (body[at - 1] === "\n" ? "" : eol) + " ".repeat(owner.srcToken.indent) + key + ": " + value + eol });
    } else if (owner.srcToken?.type === "flow-collection" && owner.srcToken.start.type === "flow-map-start") {
      const close = owner.srcToken.end.find(token => token.type === "flow-map-end");
      if (!close || body.slice(owner.range[0], close.offset).includes("\n")) { throw refuse(); }
      const prefix = body.slice(owner.range[0] + 1, close.offset).trim();
      edits.push({ from: close.offset, to: close.offset, insert: (prefix && !prefix.endsWith(",") ? ", " : prefix ? " " : "") + key + ": " + value });
    } else { throw refuse(); }
  };
  const remove = (key: string): void => {
    const pair = node.items.find(pair => isScalar(pair.key) && pair.key.value === key);
    if (!pair) { return; }
    scalar(pair.key); const value = pair.value;
    if (node.srcToken?.type !== "block-map" || !isNode(value) || !value.range || isAlias(value) || pair.key.commentBefore || pair.key.comment || value.commentBefore || value.comment) { throw refuse(); }
    const pending: Node[] = [value];
    while (pending.length) { const part = pending.pop()!; if (isAlias(part) || part.tag || "anchor" in part && part.anchor || part.comment || part.commentBefore) { throw refuse(); } if (isMap(part)) { for (const entry of part.items) { if (isNode(entry.key)) { pending.push(entry.key); } if (isNode(entry.value)) { pending.push(entry.value); } } } else if (isSeq(part)) { for (const entry of part.items) { if (isNode(entry)) { pending.push(entry); } } } }
    const from = body.lastIndexOf("\n", pair.key.range[0] - 1) + 1, to = value.range[2], previous = body.lastIndexOf("\n", Math.max(0, from - 2)) + 1;
    if (!/^ *$/.test(body.slice(from, pair.key.range[0])) || /^\s*#/.test(body.slice(previous, from)) || to < body.length && body[to - 1] !== "\n") { throw refuse(); }
    edits.push({ from, to, insert: "" }); delete target[key];
  };
  const changed: string[] = [];
  if (typeof fields.type === "string" && fields.type !== current.type) { set(node, "type", JSON.stringify(fields.type)); target.type = fields.type; changed.push("layout type"); }
  if (groupBy === null) {
    if (Object.hasOwn(target, "groupBy")) { remove("groupBy"); changed.push("grouping"); }
    if (Object.hasOwn(target, "groupOrder")) { remove("groupOrder"); changed.push("manual group order"); }
  } else if (groupBy) {
    const old = current.groupBy, group = node.get("groupBy", true);
    if (isMap(group)) {
      const next = { ...(target.groupBy as Record<string, unknown>) };
      if (!old || canonical(groupBy.property) !== canonical(old.property)) { set(group, "property", JSON.stringify(groupBy.property)); next.property = groupBy.property; changed.push("grouping property"); }
      if (!old || groupBy.direction !== old.direction) { set(group, "direction", JSON.stringify(groupBy.direction)); next.direction = groupBy.direction; changed.push("grouping direction"); }
      target.groupBy = next;
    } else if (!old || canonical(groupBy.property) !== canonical(old.property) || groupBy.direction !== old.direction) {
      set(node, "groupBy", JSON.stringify(groupBy)); target.groupBy = groupBy; changed.push("grouping");
    }
  }
  let output = body, end = body.length;
  const combined: Edit[] = [];
  for (const edit of edits) { const prior = combined.find(prior => prior.from === edit.from && prior.to === edit.to && edit.from === edit.to); if (prior) { prior.insert += edit.insert; } else { combined.push({ ...edit }); } }
  for (const edit of combined.sort((a, b) => b.from - a.from || b.to - a.to)) { if (edit.from < 0 || edit.to < edit.from || edit.to > end) { throw refuse(); } output = output.slice(0, edit.from) + edit.insert + output.slice(edit.to); end = edit.from; }
  const actual = parseDocument(output, { uniqueKeys: true, intAsBigInt: true });
  if (actual.errors.length || actual.warnings.length || !same(expected, actual.toJS({ maxAliasCount: 32 }))) { throw new Error("This change would alter another YAML or alias owner. Edit these fields in Source."); }
  output = source.slice(0, bom) + output;
  if (groupBy !== null && order !== undefined) {
    const next = new BaseDocument(output).view(selected);
    if (!same(next.groupOrder, order)) { output = planBaseGroupOrder(output, selected, order === null ? { mode: "automatic" } : { mode: "manual", values: order }).source; changed.push("manual group order"); }
  }
  if (output === source) { throw new Error("Change a view field before saving."); }
  const result = new BaseDocument(output); let from = 0, to = source.length, nextEnd = output.length;
  while (from < to && from < nextEnd && source[from] === output[from]) { from++; }
  while (to > from && nextEnd > from && source[to - 1] === output[nextEnd - 1]) { to--; nextEnd--; }
  return Object.freeze({ source: output, selected, names: Object.freeze(result.views.map(view => view.name)), description: "Change " + changed.join(", ") + "; keep other layout data and note contents.", edit: Object.freeze({ from, to, insert: output.slice(from, nextEnd) }) });
}
