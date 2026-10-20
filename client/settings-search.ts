import type { SettingDefinitionItem } from "./settings";

export interface SettingsSearchTab {
  id: string;
  name: string;
  icon?: string;
  definitions?: readonly SettingDefinitionItem[];
}

export interface SettingsSearchResult {
  tabId: string;
  tabName: string;
  kind: "tab" | "page" | "preference";
  name: string;
  description: string;
  pagePath: string[];
  definition: SettingDefinitionItem | null;
  /** Array indices at every level, including otherwise invisible group/list wrappers. */
  definitionPath: number[];
  score: number;
}

export interface SettingsSearchGroup extends SettingsSearchResult {
  kind: "tab" | "page";
  icon?: string;
  /** All matching preferences; presentation decides how many to initially reveal. */
  results: SettingsSearchResult[];
}

/** Bounds for exceptional plugin metadata, rather than a presentation result limit. */
export const SETTINGS_SEARCH_LIMITS = Object.freeze({
  maxTabs: 1_000,
  maxDefinitions: 50_000,
  maxDefinitionsPerTab: 10_000,
  maxDepth: 64,
  maxTextLength: 16_384,
  maxIndexedCharacters: 2_000_000,
  maxAliases: 128,
  maxQueryLength: 200,
});

type Metadata = Record<string, unknown>;
interface TextBudget { remaining: number }
interface SearchText { name: string; description: string; aliases: string[] }
interface SearchMetadata extends SearchText { originalName: string }
interface Frame {
  items: readonly unknown[];
  length: number;
  index: number;
  path: number[];
  pagePath: string[];
  page: SettingsSearchResult | null;
  ancestors: ReadonlySet<object>;
}
const UNREADABLE = Symbol("unreadable settings metadata");

function read(object: object, key: PropertyKey): unknown {
  try { return Reflect.get(object, key); }
  catch { return UNREADABLE; }
}

function isObject(value: unknown): value is Metadata {
  return value !== null && typeof value === "object";
}

function isArray(value: unknown): value is readonly unknown[] {
  try { return Array.isArray(value); }
  catch { return false; }
}

function arrayLength(items: readonly unknown[]): number {
  const length = read(items, "length");
  return typeof length === "number" && Number.isSafeInteger(length) && length >= 0 ? length : 0;
}

function permitted(object: Metadata): boolean {
  for (const key of ["visible", "searchable"]) {
    const value = read(object, key);
    if (value === undefined || value === true) { continue; }
    if (typeof value !== "function") { return false; }
    // A failed visibility decision cannot make an otherwise hidden preference discoverable.
    try {
      const outcome: unknown = value();
      if (outcome !== true) {
        // Predicates are synchronous. Observe a rejected native Promise without invoking a foreign thenable.
        if (isObject(outcome)) {
          try { Promise.prototype.then.call(outcome, undefined, () => {}); }
          catch { /* Non-Promise objects remain unsupported predicate results. */ }
        }
        return false;
      }
    }
    catch { return false; }
  }
  return true;
}

function text(value: unknown, budget: TextBudget): string {
  if (typeof value !== "string") { return ""; }
  const length = Math.min(value.length, SETTINGS_SEARCH_LIMITS.maxTextLength);
  if (length > budget.remaining) { return ""; }
  budget.remaining -= length;
  return value.slice(0, length);
}

function searchText(object: Metadata, budget: TextBudget): SearchMetadata | null {
  const rawName = read(object, "name");
  if (typeof rawName !== "string") { return null; }
  const name = text(rawName, budget), rawDescription = read(object, "desc");
  // DocumentFragment works across realms and in a DOM-free host. Never parse or mount its HTML.
  const description = text(isObject(rawDescription) && read(rawDescription, "nodeType") === 11
    ? read(rawDescription, "textContent") : rawDescription, budget);
  const aliases: string[] = [], rawAliases = read(object, "aliases");
  if (isArray(rawAliases)) {
    const length = Math.min(arrayLength(rawAliases), SETTINGS_SEARCH_LIMITS.maxAliases);
    for (let index = 0; index < length && budget.remaining > 0; index++) {
      const alias = text(read(rawAliases, index), budget);
      if (alias) { aliases.push(alias); }
    }
  }
  return { name, description, aliases, originalName: rawName };
}

function fold(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase();
}

function matchScore(value: SearchText, query: string, words: readonly string[]): number {
  let best = -Infinity;
  for (const source of [value.name, value.description, ...value.aliases]) {
    const candidate = fold(source);
    let positions = 0, matches = true;
    for (const word of words) {
      const position = candidate.indexOf(word);
      if (position < 0) { matches = false; break; }
      positions += position;
    }
    if (matches) {
      // Prefer exact, then contiguous prefix matches, followed by compact earlier matches.
      const bonus = candidate === query ? 100_000 : candidate.startsWith(query) ? 10_000 : 0;
      best = Math.max(best, 1_000_000 + bonus - candidate.length * 2 - positions);
    }
  }
  return best;
}

function comparePaths(left: readonly number[], right: readonly number[]): number {
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    const difference = left[index] - right[index];
    if (difference) { return difference; }
  }
  return left.length - right.length;
}

/** Search metadata only: factories, render/actions and control values are never inspected. */
export function searchSettings(tabs: readonly SettingsSearchTab[], query: string): SettingsSearchGroup[] {
  if (!isArray(tabs) || typeof query !== "string" || query.length > SETTINGS_SEARCH_LIMITS.maxQueryLength) { return []; }
  const normalized = fold(query).trim().replace(/\s+/gu, " ");
  if (!normalized) { return []; }
  const words = [...new Set(normalized.split(" "))];
  const groups: { value: SettingsSearchGroup; tabIndex: number }[] = [];
  const budget: TextBudget = { remaining: SETTINGS_SEARCH_LIMITS.maxIndexedCharacters };
  let remaining = SETTINGS_SEARCH_LIMITS.maxDefinitions;
  const tabCount = Math.min(arrayLength(tabs), SETTINGS_SEARCH_LIMITS.maxTabs);
  for (let tabIndex = 0; tabIndex < tabCount; tabIndex++) {
    const tab: unknown = read(tabs, tabIndex);
    if (!isObject(tab)) { continue; }
    const id = read(tab, "id"), tabName = read(tab, "name"), icon = read(tab, "icon");
    if (typeof id !== "string" || !id || typeof tabName !== "string") { continue; }
    // A malformed tab's definitions must not consume the labels of unrelated tabs.
    const tabText: SearchText = { name: tabName.slice(0, SETTINGS_SEARCH_LIMITS.maxTextLength), description: "", aliases: [] };
    const tabResult: SettingsSearchResult = {
      tabId: id, tabName, kind: "tab", name: tabText.name, description: "", pagePath: [],
      definition: null, definitionPath: [], score: matchScore(tabText, normalized, words),
    };
    const byPage = new Map<string, SettingsSearchGroup>();
    const include = (header: SettingsSearchResult, preference?: SettingsSearchResult): void => {
      const key = header.definitionPath.join("/");
      let group = byPage.get(key);
      if (!group) {
        group = { ...header, kind: header.kind === "page" ? "page" : "tab", pagePath: [...header.pagePath],
          definitionPath: [...header.definitionPath], ...(typeof icon === "string" ? { icon } : {}), results: [] };
        byPage.set(key, group);
        groups.push({ value: group, tabIndex });
      }
      group.score = Math.max(group.score, preference?.score ?? header.score);
      if (preference) { group.results.push(preference); }
    };
    if (tabResult.score > -Infinity) { include(tabResult); }
    const definitions = read(tab, "definitions");
    if (!isArray(definitions)) { continue; }
    const stack: Frame[] = [{ items: definitions, length: arrayLength(definitions), index: 0,
      path: [], pagePath: [], page: null, ancestors: new Set() }];
    let visited = 0;
    while (stack.length && visited < SETTINGS_SEARCH_LIMITS.maxDefinitionsPerTab && remaining > 0) {
      const frame = stack[stack.length - 1];
      if (frame.index >= frame.length) { stack.pop(); continue; }
      const index = frame.index++, definition: unknown = read(frame.items, index);
      visited++; remaining--;
      if (!isObject(definition) || frame.ancestors.has(definition) || !permitted(definition)) { continue; }
      const type = read(definition, "type"), path = [...frame.path, index];
      if (type !== undefined && type !== "page" && type !== "group" && type !== "list") { continue; }
      let page = frame.page, pagePath = frame.pagePath;
      if (type !== "group" && type !== "list") {
        const metadata = searchText(definition, budget);
        if (!metadata) { continue; }
        const score = matchScore(metadata, normalized, words);
        if (type === "page") {
          pagePath = [...pagePath, metadata.originalName];
          page = { tabId: id, tabName, kind: "page", name: metadata.name, description: metadata.description,
            pagePath: [...pagePath], definition: definition as unknown as SettingDefinitionItem, definitionPath: path, score };
          if (score > -Infinity) { include(page); }
        } else if (score > -Infinity) {
          include(page ?? tabResult, { tabId: id, tabName, kind: "preference", name: metadata.name,
            description: metadata.description, pagePath: [...pagePath], definition: definition as unknown as SettingDefinitionItem,
            definitionPath: path, score });
        }
      }
      if ((type === "page" || type === "group" || type === "list") && stack.length < SETTINGS_SEARCH_LIMITS.maxDepth) {
        const children = read(definition, "items");
        if (isArray(children)) {
          const ancestors = new Set(frame.ancestors); ancestors.add(definition);
          stack.push({ items: children, length: arrayLength(children), index: 0, path, pagePath, page, ancestors });
        }
      }
    }
  }
  for (const { value } of groups) {
    value.results.sort((left, right) => right.score - left.score || comparePaths(left.definitionPath, right.definitionPath));
  }
  groups.sort((left, right) => right.value.score - left.value.score || left.tabIndex - right.tabIndex
    || comparePaths(left.value.definitionPath, right.value.definitionPath));
  return groups.map(group => group.value);
}
