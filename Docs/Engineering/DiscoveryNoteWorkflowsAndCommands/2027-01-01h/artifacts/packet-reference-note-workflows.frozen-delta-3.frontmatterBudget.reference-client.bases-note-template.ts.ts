import { isMap, isNode, isScalar, parseDocument, type YAMLMap } from "yaml";
import type { App } from "./app";
import type { VaultDocument } from "./contracts";
import { parsePropertyValue, propertyName } from "./property-types";
import type { BaseNotePropertyDraft } from "./bases-note-creation";
import type { TFile } from "./vault";

export interface BaseNoteTemplateSeed {
  readonly frontmatter: string;
  readonly properties: readonly BaseNotePropertyDraft[];
  readonly preserved: readonly string[];
  readonly names: readonly string[];
}
const MAX_TEMPLATE_FRONTMATTER = 262_144;
function safeName(name: unknown): string {
  if (typeof name !== "string") throw new Error("Template property names must be strings.");
  propertyName(name);
  if (["__proto__", "prototype", "constructor", "<<"].includes(name.toLowerCase())) throw new Error("The template contains an unsupported property name: " + name);
  return name;
}
function same(a: unknown, b: unknown, seen = new WeakMap<object, object>()): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const prior = seen.get(a); if (prior) return prior === b; seen.set(a, b);
  const keys = Object.keys(a); return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && same(Reflect.get(a, key), Reflect.get(b, key), seen));
}
function parsed(frontmatter: string): { map: YAMLMap | null; doc: ReturnType<typeof parseDocument>; data: Record<string, unknown> } {
  if (new TextEncoder().encode(frontmatter).byteLength > MAX_TEMPLATE_FRONTMATTER) throw new Error("Template properties exceed the 256 KiB new-note limit.");
  const doc = parseDocument(frontmatter, { uniqueKeys: true, keepSourceTokens: true, intAsBigInt: true });
  if (doc.errors.length || doc.warnings.length || doc.contents && !isMap(doc.contents)) throw new Error("The saved template needs valid mapping frontmatter before its properties can be copied.");
  const map = isMap(doc.contents) ? doc.contents : null, data = doc.toJS({ maxAliasCount: 32 }) ?? {};
  if (map) for (const pair of map.items) { if (!isScalar(pair.key)) throw new Error("Template property names must be literal strings."); safeName(pair.key.value); }
  if (map) for (const pair of map.items) { const node = pair.value; if (isScalar(pair.key) && isScalar(node) && typeof node.source === "string" && Object.is(Number(node.source), -0)) data[String(pair.key.value)] = -0; }
  // Recursive aliases have no finite property value and cannot form a new-note defaults snapshot.
  const ancestors = new Set<object>(); let nodes = 0;
  const visit = (value: unknown, depth = 0): void => {
    if (++nodes > 65536 || depth > 64) throw new Error("Template property values exceed the supported review depth or size.");
    if (!value || typeof value !== "object") return;
    if (ancestors.has(value)) throw new Error("Recursive template aliases need source editing.");
    ancestors.add(value); for (const child of Object.values(value)) visit(child, depth + 1); ancestors.delete(value);
  }; visit(data);
  return { map, doc, data };
}
/** Copy saved properties, retaining their raw YAML; never copy the template body or expand template variables. */
export function readBaseNoteTemplate(content: string, assigned: (name: string) => string | null): BaseNoteTemplateSeed {
  const text = content.replace(/^\ufeff/, ""), open = /^---\r?\n/.exec(text), close = open ? /^---(?:\r?\n|$)/m.exec(text.slice(open[0].length)) : null;
  const frontmatter = open && close ? text.slice(open[0].length, open[0].length + close.index) : "", { map, data } = parsed(frontmatter);
  const names = map?.items.map(pair => safeName(isScalar(pair.key) ? pair.key.value : null)) ?? [], properties: BaseNotePropertyDraft[] = [], preserved: string[] = [];
  const identities = new Map<string, number>(); for (const name of names) { const key = name.toLowerCase(); identities.set(key, (identities.get(key) ?? 0) + 1); }
  for (const name of names) {
    const raw = data[name], value = typeof raw === "bigint" && raw >= BigInt(Number.MIN_SAFE_INTEGER) && raw <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(raw) : raw;
    try {
      if (properties.length >= 16 || identities.get(name.toLowerCase())! > 1) throw new Error();
      const type = assigned(name) ?? (typeof value === "string" ? "text" : typeof value === "number" ? "number" : typeof value === "boolean" ? "checkbox" : Array.isArray(value) && value.every(item => typeof item === "string") ? "multitext" : "unknown");
      const field = { name, type, text: Array.isArray(value) ? value.join("\n") : typeof value === "string" ? value : Object.is(value, -0) ? "-0" : String(value), checked: value === true };
      if (field.text.length > 16384 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(field.text)) throw new Error();
      if (!same(parsePropertyValue(type, field.text, field.checked), value)) throw new Error();
      if (Array.isArray(value) && (value.length > 256 || new Set(value.map(item => String(item).toLowerCase())).size !== value.length)) throw new Error();
      const node = map?.get(name, true);
      if (type === "number" && isScalar(node) && typeof node.source === "string") parsePropertyValue("number", node.source);
      properties.push(Object.freeze(field));
    } catch { preserved.push(name); }
  }
  return Object.freeze({ frontmatter, names: Object.freeze(names), properties: Object.freeze(properties), preserved: Object.freeze(preserved) });
}

/** Exact property spans change; untouched nested data, numeric lexemes, comments and styles remain intact. */
export function mergeBaseNoteTemplate(seed: BaseNoteTemplateSeed, fields: readonly { draft: BaseNotePropertyDraft; value: unknown }[], removed: readonly string[], eol: "\n" | "\r\n"): string {
  const { map, data } = parsed(seed.frontmatter), expected = { ...data }, edits: { from: number; to: number; insert: string }[] = [], additions: string[] = [];
  const names = new Set<string>(); for (const name of removed) { safeName(name); if (!seed.names.includes(name)) throw new Error("Only a displayed template property can be removed."); names.add(name); delete expected[name]; }
  const changed = fields.filter(({ draft }) => {
    const old = seed.properties.find(field => field.name === draft.name);
    return names.has(draft.name) || !old || old.type !== draft.type || old.text !== draft.text || old.checked !== draft.checked;
  });
  for (const { draft, value } of changed) { names.delete(draft.name); expected[draft.name] = value; }
  const source = seed.frontmatter, entries = map?.items ?? [];
  const yamlLiteral = (value: unknown): string => (Object.is(value, -0) ? "-0" : JSON.stringify(value)).replaceAll("\u0085", "\\u0085").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
  const comma = (from: number, to: number): number => { let comment = false; for (let at = from; at < to; at++) { if (source[at] === "\n") comment = false; else if (!comment && source[at] === "#") comment = true; else if (!comment && source[at] === ",") return at; } return -1; };
  if (map?.flow) for (let index = 0; index < entries.length; index++) {
    const key = entries[index].key; if (!isScalar(key) || !names.has(String(key.value))) continue;
    const first = index; while (index + 1 < entries.length && isScalar(entries[index + 1].key) && names.has(String((entries[index + 1].key as { value: unknown }).value))) index++;
    const last = entries[index], value = last.value, lastKey = last.key;
    let from = key.range![0], to = isNode(value) ? value.range![1] : isNode(lastKey) ? lastKey.range![1] : key.range![1];
    const trailing = index === entries.length - 1 ? comma(to, map.range![1] - 1) : -1;
    if (index + 1 < entries.length) { const next = entries[index + 1].key, separator = comma(to, isNode(next) ? next.range![0] : to); if (separator < 0) throw new Error("This flow template needs source editing."); to = separator + 1; }
    else if (first) { const previous = entries[first - 1].value, start = isNode(previous) ? previous.range![1] : 0, separator = comma(start, from); if (separator < 0) throw new Error("This flow template needs source editing."); from = separator; }
    if (trailing >= 0) to = trailing + 1;
    edits.push({ from, to, insert: "" });
  }
  for (let index = 0; index < entries.length; index++) {
    const pair = entries[index], key = isScalar(pair.key) ? safeName(pair.key.value) : "", field = changed.find(item => item.draft.name === key), node = map!.get(key, true);
    if (!names.has(key) && !field) continue;
    if (!pair.key || !isScalar(pair.key) || !pair.key.range) throw new Error("This template property needs editing in its source.");
    if (names.has(key)) {
      if (map!.flow) continue;
      let from = pair.key.range[0], to = node?.range?.[2] ?? pair.key.range[2];
      from = source.lastIndexOf("\n", from - 1) + 1;
      if (source.slice(to, to + 2) === "\r\n") to += 2; else if (source[to] === "\n") to++;
      edits.push({ from, to, insert: "" });
    } else if (field) {
      if (!node || !node.range) throw new Error("This template property's value needs source editing.");
      const literal = yamlLiteral(field.value);
      edits.push({ from: node.range[0], to: node.range[1], insert: (source[node.range[0] - 1] === ":" ? " " : "") + literal + (source[node.range[1]] === "#" ? " " : "") });
    }
  }
  for (const field of changed) if (!seed.names.includes(field.draft.name)) additions.push(yamlLiteral(field.draft.name) + ": " + yamlLiteral(field.value));
  if (additions.length) {
    const at = map?.flow ? map.range![1] - 1 : map?.range?.[2] ?? source.length;
    const remaining = entries.filter(pair => !isScalar(pair.key) || !names.has(String(pair.key.value))).length;
    const last = entries.at(-1), lastValue = last?.value, trailingComma = map?.flow && last && isScalar(last.key) && !names.has(String(last.key.value)) && isNode(lastValue) && comma(lastValue.range![1], at) >= 0;
    edits.push({ from: at, to: at, insert: map?.flow ? (remaining && !trailingComma ? ", " : "") + additions.join(", ") : (at && source[at - 1] !== "\n" ? eol : "") + additions.join(eol) + eol });
  }
  const removals: { from: number; to: number; insert: string }[] = [];
  for (const edit of edits.filter(edit => !edit.insert).sort((a, b) => a.from - b.from)) { const previous = removals.at(-1); if (previous && edit.from <= previous.to) previous.to = Math.max(previous.to, edit.to); else removals.push({ ...edit }); }
  let result = source, end = source.length;
  for (const edit of [...edits.filter(edit => edit.insert), ...removals].sort((a, b) => b.from - a.from || b.to - a.to)) {
    if (edit.to > end) throw new Error("Overlapping template changes need a fresh explicit review.");
    result = result.slice(0, edit.from) + edit.insert + result.slice(edit.to); end = edit.from;
  }
  result = result.replace(/\r\n?/g, "\n").replaceAll("\n", eol);
  const actual = parsed(result).data;
  // YAML uses BigInt for integer source lexemes; compare those with explicit safely parsed integers.
  const normalized = (value: unknown): unknown => typeof value === "number" && Number.isSafeInteger(value) && !Object.is(value, -0) ? BigInt(value)
    : Array.isArray(value) ? value.map(normalized) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalized(item)])) : value;
  if (!same(normalized(actual), normalized(expected))) throw new Error("These changes would affect another template value or alias. Edit the saved template or review a simpler draft.");
  return result;
}

/** A saved template or a witnessed missing path stays bound through queued creation. */
export class BaseNoteTemplateBinding {
  readonly seed: BaseNoteTemplateSeed | null;
  readonly path: string;
  private readonly root: string | null;
  private readonly vault: App["vault"];
  private readonly adapter: App["vault"]["adapter"];
  private readonly file: TFile | null;
  private readonly baseline: VaultDocument | null;
  private readonly assigned: readonly { name: string; type: string | null }[];
  private readonly refs: ReturnType<App["vault"]["on"]>[] = [];
  private retired = false;
  private constructor(private readonly app: App, path: string, file: TFile | null, saved: VaultDocument | null) {
    this.path = path; this.vault = app.vault; this.root = app.vault.rootPath; this.adapter = app.vault.adapter; this.file = file; this.baseline = saved ? structuredClone(saved) : null;
    this.seed = saved ? readBaseNoteTemplate(saved.content, name => app.metadataTypeManager.getAssignedWidget(name)) : null;
    this.assigned = this.seed?.names.map(name => ({ name, type: app.metadataTypeManager.getAssignedWidget(name) })) ?? [];
    for (const event of ["create", "modify", "delete", "rename"] as const) this.refs.push(app.vault.on(event, changed => { if (changed === this.file || changed && typeof changed === "object" && "path" in changed && changed.path === this.path) this.retired = true; }));
    this.refs.push(app.workspace.on("editor-change", (_editor, view) => { if (view && typeof view === "object" && "file" in view && (view.file as { path?: string } | null)?.path === this.path) this.retired = true; }));
  }
  static async load(app: App, path: string, current: () => boolean): Promise<BaseNoteTemplateBinding> {
    const vault = app.vault, adapter = vault.adapter, root = vault.rootPath, file = vault.getFileByPath(path);
    const valid = (): boolean => current() && app.vault === vault && vault.adapter === adapter && vault.rootPath === root && vault.getFileByPath(path) === file;
    const session = app.workspace.sessions.get(path);
    if (!valid() || session?.dirty || session?.isSaving) throw new Error("Save or reload the template before reviewing its properties.");
    const saved = file ? await vault.readDocument(path) : null;
    if (!valid() || app.workspace.sessions.get(path)?.dirty || app.workspace.sessions.get(path)?.isSaving || saved && saved.file.path !== path) throw new Error("The template or its owner changed while loading. Reopen New.");
    if (!file && await adapter.exists(path)) throw new Error("The template appeared outside the current inventory. Refresh the vault and review again.");
    if (!valid()) throw new Error("The template selection changed while loading.");
    return new BaseNoteTemplateBinding(app, path, file, saved);
  }
  current(): boolean {
    const session = this.app.workspace.sessions.get(this.path);
    return !this.retired && this.app.vault === this.vault && this.vault.rootPath === this.root && this.vault.adapter === this.adapter && this.vault.getFileByPath(this.path) === this.file
      && !session?.dirty && !session?.isSaving && this.assigned.every(item => this.app.metadataTypeManager.getAssignedWidget(item.name) === item.type);
  }
  async verify(): Promise<void> {
    if (!this.current()) throw new Error("The saved template, assigned types or its selection changed. Reopen New.");
    if (this.baseline) {
      const actual = await this.vault.readDocument(this.path);
      if (!this.current() || actual.file.path !== this.path || actual.version !== this.baseline.version || actual.content !== this.baseline.content || actual.hasBom !== this.baseline.hasBom) throw new Error("The physical saved template changed. No note was created; review its current properties again.");
    } else if (await this.adapter.exists(this.path) || !this.current()) throw new Error("The missing template appeared before creation. Refresh and review its properties first.");
  }
  close(): void { this.retired = true; this.refs.splice(0).forEach(ref => ref.emitter.offref(ref)); }
}
