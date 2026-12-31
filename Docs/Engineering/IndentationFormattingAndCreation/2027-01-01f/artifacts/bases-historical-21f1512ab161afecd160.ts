import { isAlias, isMap, isNode, parseDocument } from "yaml";
import type { App } from "./app";
import { BaseDocument } from "./bases-model";
import { newLinkedNotePath } from "./links";
import type { BaseViewManagementAuthority, BaseViewPlan } from "./bases-view-management";
import type { TFile } from "./vault";

export interface BaseCreationSettings { folder: string; template: string }
const keys = { folder: "newItemFolder", template: "newItemTemplate" } as const;
/** Native cu/uu/tu spelling for supported folder paths; keep the saved YAML raw. */
const creationFolderPath = (path: string): string => path.replace(/\/+/g, "/").replace(/^\/|\/$/g, "").replace(/[\u00a0\u202f]/g, " ").normalize("NFC");
export function validateBaseCreationSettings(value: BaseCreationSettings): BaseCreationSettings {
  for (const key of ["folder", "template"] as const) {
    const path = value[key];
    if (typeof path !== "string" || path.length > 4096) throw new Error("Choose a supported vault folder and Markdown template path.");
    if (!path || key === "folder" && path === "/") continue;
    const folder = key === "folder" ? creationFolderPath(path) : "";
    const target = key === "folder" ? (folder ? folder + "/" : "") + "__base_new__.md" : path;
    if (path.includes("\\") || key === "template" && path.startsWith("/") || newLinkedNotePath({ path: target, subpath: "" }, "") !== target || key === "template" && !/\.md$/i.test(path)) throw new Error("Use a safe vault-relative folder and an exact .md template path; / selects the root folder.");
  }
  return { folder: value.folder, template: value.template };
}
export function readBaseCreationSettings(source: string): BaseCreationSettings {
  const data = parseDocument(source.replace(/^\ufeff/, ""), { uniqueKeys: true, intAsBigInt: true }).toJS({ maxAliasCount: 32 });
  return validateBaseCreationSettings({ folder: data.newItemFolder ?? "", template: data.newItemTemplate ?? "" });
}
/** Obsidian's New menu: configured folder, existing template parent, inferred nonempty folder, then normal preference. */
export function baseCreationFolder(settings: BaseCreationSettings, templatePath: string | null, inferred: string | null): string | null {
  if (settings.folder) return creationFolderPath(settings.folder);
  if (templatePath !== null) return templatePath.includes("/") ? templatePath.slice(0, templatePath.lastIndexOf("/")) : "";
  return inferred === "/" ? "" : inferred || null;
}
function equal(a: unknown, b: unknown, seen = new WeakMap<object, object>()): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const prior = seen.get(a); if (prior) return prior === b; seen.set(a, b);
  const names = Object.keys(a); return names.length === Object.keys(b).length && names.every(key => Object.hasOwn(b, key) && equal(Reflect.get(a, key), Reflect.get(b, key), seen));
}
/** Change only the two owned top-level values; keep the rest of the saved YAML byte-for-byte. */
export function planBaseCreationSettings(source: string, selected: string, draft: BaseCreationSettings): BaseViewPlan {
  const settings = validateBaseCreationSettings(draft), model = new BaseDocument(source), bom = source.startsWith("\ufeff") ? "\ufeff" : "", body = source.slice(bom.length);
  if (!model.views.some(view => view.name === selected)) throw new Error("The selected view changed. Reopen its current new-note settings.");
  const doc = parseDocument(body, { keepSourceTokens: true, uniqueKeys: true, intAsBigInt: true }), map = doc.contents;
  if (!isMap(map) || !map.range) throw new Error("Edit this base's new-note settings in source.");
  const before = doc.toJS({ maxAliasCount: 32 }), expected = { ...before }, edits: { from: number; to: number; insert: string }[] = [], additions: string[] = [];
  const eol = body.includes("\r\n") ? "\r\n" : "\n";
  for (const field of ["folder", "template"] as const) {
    const key = keys[field], value = settings[field], old = map.get(key, true);
    if (before[key] === value || !map.has(key) && !value) continue;
    expected[key] = value;
    if (!map.has(key)) { additions.push(key + ": " + JSON.stringify(value)); continue; }
    if (!old || isAlias(old) || !old.range || "anchor" in old && old.anchor) throw new Error("An aliased or anchored new-note setting needs source review before replacement.");
    edits.push({ from: old.range[0], to: old.range[1], insert: (body[old.range[0] - 1] === ":" ? " " : "") + JSON.stringify(value) + (body[old.range[1]] === "#" ? " " : "") });
  }
  if (additions.length) {
    if (map.flow) {
      const at = map.range[1] - 1; if (body[at] !== "}") throw new Error("This flow mapping needs source editing.");
      const last = map.items.at(-1)?.value; let trailingComma = false, comment = false;
      for (let position = isNode(last) ? last.range![1] : at; position < at; position++) { if (body[position] === "\n") comment = false; else if (!comment && body[position] === "#") comment = true; else if (!comment && body[position] === ",") trailingComma = true; }
      edits.push({ from: at, to: at, insert: (map.items.length && !trailingComma ? ", " : "") + additions.join(", ") });
    } else {
      const at = map.range[2]; edits.push({ from: at, to: at, insert: (at && body[at - 1] !== "\n" ? eol : "") + additions.join(eol) + eol });
    }
  }
  let changed = body;
  for (const edit of edits.sort((a, b) => b.from - a.from)) changed = changed.slice(0, edit.from) + edit.insert + changed.slice(edit.to);
  const result = parseDocument(changed, { uniqueKeys: true, intAsBigInt: true });
  if (result.errors.length || result.warnings.length || !equal(result.toJS({ maxAliasCount: 32 }), expected)) throw new Error("Changing these settings would affect other YAML values. Edit the base source explicitly.");
  const next = bom + changed; new BaseDocument(next);
  if (next === source) throw new Error("These new-note settings are unchanged.");
  let from = 0, end = source.length, nextEnd = next.length;
  while (from < end && from < nextEnd && source[from] === next[from]) from++;
  while (end > from && nextEnd > from && source[end - 1] === next[nextEnd - 1]) { end--; nextEnd--; }
  return Object.freeze({ source: next, selected, names: Object.freeze(model.views.map(view => view.name)), description: "Configure new-note folder and template properties for every view of this base.", edit: Object.freeze({ from, to: end, insert: next.slice(from, nextEnd) }) });
}

export class BaseCreationSettingsReview {
  readonly plan: BaseViewPlan;
  private readonly root: string | null;
  private readonly path: string;
  private readonly vault: App["vault"];
  private readonly adapter: App["vault"]["adapter"];
  private readonly baseline: { version: string; content: string; hasBom: boolean };
  private started = false;
  private closed = false;
  attempted = false;
  completed = false;
  applying = false;
  constructor(private readonly app: App, private readonly file: TFile, source: string, selected: string, draft: BaseCreationSettings, private readonly authority: BaseViewManagementAuthority) {
    this.root = app.vault.rootPath; this.path = file.path; this.vault = app.vault; this.adapter = app.vault.adapter;
    const saved = authority.savedSource();
    if (!saved || saved.file.path !== this.path || saved.content !== source) throw new Error("Save or reload the current base before configuring new notes.");
    this.baseline = { version: saved.version, content: saved.content, hasBom: Boolean(saved.hasBom) };
    this.guard(); this.plan = planBaseCreationSettings(source, selected, draft);
  }
  close(): void { this.closed = true; }
  private guard(): void {
    this.app.vault.assertWritable("modify", this.path); const saved = this.authority.savedSource();
    if (this.closed || !this.root || this.app.vault !== this.vault || this.vault.adapter !== this.adapter || this.app.vault.rootPath !== this.root || this.app.changingVault || this.app.workspace.isChangingFiles || this.file.extension.toLowerCase() !== "base" || this.file.path !== this.path || this.app.vault.getFileByPath(this.path) !== this.file || !this.authority.current()
      || !saved || saved.file.path !== this.path || saved.version !== this.baseline.version || saved.content !== this.baseline.content || Boolean(saved.hasBom) !== this.baseline.hasBom) throw new Error("The base, saved source or settings owner changed. Start a fresh review.");
  }
  async apply(): Promise<void> {
    if (this.started) throw new Error("This settings review was already attempted. Inspect the base before another change.");
    this.started = true; this.guard(); this.applying = true;
    try {
      const actual = await this.app.vault.readDocument(this.path); this.guard();
      if (actual.file.path !== this.path || actual.version !== this.baseline.version || actual.content !== this.baseline.content || Boolean(actual.hasBom) !== this.baseline.hasBom) throw new Error("The saved base changed on disk. Reload it before changing its new-note settings.");
      this.attempted = true; await this.authority.save(this.plan); this.completed = true;
    } finally { this.applying = false; }
  }
}
