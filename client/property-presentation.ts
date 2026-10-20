import type { App } from "./app";
import { parsePropertyValue } from "./property-types";

export interface PropertyTypeChoice { type: string; name: string; icon: string }
const choices: readonly PropertyTypeChoice[] = [
  { type: "checkbox", name: "Checkbox", icon: "lucide-check-square" },
  { type: "date", name: "Date", icon: "lucide-calendar" },
  { type: "datetime", name: "Date & time", icon: "lucide-clock" },
  { type: "multitext", name: "List", icon: "lucide-list" },
  { type: "number", name: "Number", icon: "lucide-binary" },
  { type: "text", name: "Text", icon: "lucide-text" },
];
const reserved: Readonly<Record<string, PropertyTypeChoice>> = {
  aliases: { type: "aliases", name: "Aliases", icon: "lucide-forward" },
  tags: { type: "tags", name: "Tags", icon: "lucide-tags" },
  cssclasses: choices[3],
};
export function reservedPropertyType(name: string): boolean { return Object.hasOwn(reserved, name.toLowerCase()); }
export function propertyTypeChoices(name: string): readonly PropertyTypeChoice[] {
  return reservedPropertyType(name) ? [reserved[name.toLowerCase()]] : choices;
}
export function propertyTypePresentation(type: string): PropertyTypeChoice {
  return [...choices, reserved.aliases, reserved.tags].find(choice => choice.type === type)
    ?? { type, name: type, icon: "lucide-file-question" };
}

/** Changing a widget preference never silently converts its underlying YAML value. */
export function propertyValueMatchesType(type: string, value: unknown): boolean {
  if (value === null || value === undefined) { return true; }
  if (["multitext", "aliases", "tags"].includes(type)) { return Array.isArray(value) && Object.keys(value).length === value.length && value.every(item => typeof item === "string"); }
  if (type === "checkbox") { return typeof value === "boolean"; }
  if (type === "number") { return typeof value === "number" && Number.isFinite(value); }
  if (type === "text") { return typeof value === "string"; }
  if ((type === "date" || type === "datetime") && typeof value === "string") {
    try { return parsePropertyValue(type, value) === value; } catch { return false; }
  }
  return false;
}

const compare = new Intl.Collator(undefined, { usage: "sort", sensitivity: "base", numeric: true }).compare;
export function sortedPropertyNames(names: readonly string[], reverse = false): string[] {
  return [...names].sort((left, right) => (reverse ? -1 : 1) * compare(left, right));
}

export interface MetadataCollapseState { load(path: string): boolean; save(path: string, collapsed: boolean): boolean }
const COLLAPSE_KEY = "metadata-collapse-v1", MAX_RECORDS = 128;
const validPath = (path: unknown): path is string => typeof path === "string" && path.length > 0 && path.length <= 2048
  && !/[\\\u0000-\u001f:]/.test(path) && !path.startsWith("/") && path.split("/").every(part => Boolean(part) && part !== "." && part !== "..");
function collapseRecords(value: unknown): { path: string; collapsed: boolean }[] | null {
  if (value === undefined || value === null) { return []; }
  if (!value || typeof value !== "object" || !("version" in value) || value.version !== 1 || !("records" in value)
    || !Array.isArray(value.records) || value.records.length > MAX_RECORDS || Object.keys(value).some(key => !["version", "records"].includes(key))) { return null; }
  const seen = new Set<string>(), records: { path: string; collapsed: boolean }[] = [];
  for (const item of value.records) {
    if (!item || typeof item !== "object" || !validPath(item.path) || typeof item.collapsed !== "boolean" || seen.has(item.path)
      || Object.keys(item).some(key => !["path", "collapsed"].includes(key))) { return null; }
    seen.add(item.path); records.push({ path: item.path, collapsed: item.collapsed });
  }
  return records;
}

/** Metadata's single top-level fold is per-file, independent of body offsets and note writes. */
export function metadataCollapseState(app: App): MetadataCollapseState {
  const root = app.vault.rootPath, current = (): boolean => Boolean(root && root === app.vault.rootPath && !app.changingVault);
  return {
    load(path) {
      if (!current() || !validPath(path)) { return false; }
      try { const records = collapseRecords(app.loadLocalStorage(COLLAPSE_KEY)); return current() && records?.find(record => record.path === path)?.collapsed === true; }
      catch { return false; }
    },
    save(path, collapsed) {
      if (!current() || !validPath(path) || typeof collapsed !== "boolean") { return false; }
      try {
        const previous = collapseRecords(app.loadLocalStorage(COLLAPSE_KEY));
        if (!previous) { return false; }
        const records = previous.filter(record => record.path !== path);
        records.push({ path, collapsed }); while (records.length > MAX_RECORDS) { records.shift(); }
        if (!current()) { return false; }
        app.saveLocalStorage(COLLAPSE_KEY, { version: 1, records }); return true;
      } catch { return false; }
    },
  };
}

/** Called only after a confirmed file move; a reused path cannot inherit the old note's fold. */
export function moveMetadataCollapsePreferences(app: App, oldPath: string, newPath: string): boolean {
  const root = app.vault.rootPath;
  if (!root || app.changingVault || !validPath(oldPath) || !validPath(newPath) || oldPath === newPath || !app.vault.getFileByPath(newPath)) { return false; }
  try {
    const previous = collapseRecords(app.loadLocalStorage(COLLAPSE_KEY));
    if (!previous) { return false; }
    const moved = previous.find(record => record.path === oldPath);
    if (!moved && !previous.some(record => record.path === newPath)) { return false; }
    const records = previous.filter(record => record.path !== oldPath && record.path !== newPath);
    if (moved) { records.push({ path: newPath, collapsed: moved.collapsed }); }
    if (root !== app.vault.rootPath || app.changingVault) { return false; }
    app.saveLocalStorage(COLLAPSE_KEY, { version: 1, records }); return true;
  } catch { return false; }
}
