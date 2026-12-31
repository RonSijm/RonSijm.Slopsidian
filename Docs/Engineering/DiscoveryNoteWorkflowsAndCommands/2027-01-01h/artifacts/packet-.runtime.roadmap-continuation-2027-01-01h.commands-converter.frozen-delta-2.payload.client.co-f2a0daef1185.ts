import { prepareNavigationFuzzySearch } from "./navigation-fuzzy";
import type { Command } from "./app";

export interface PaletteCommand { readonly id: string; readonly name: string }
export interface CommandChoiceStore {
  loadLocalStorage(key: string): unknown;
  saveLocalStorage(key: string, value: unknown): void;
}
export interface CommandMatch<T> {
  readonly item: T;
  readonly match: { readonly score: number; readonly matches: readonly (readonly [number, number])[] };
}

export const RECENT_COMMAND_LIMIT = 100;
const commandNameCompare = new Intl.Collator(undefined, { usage: "sort", sensitivity: "base", numeric: true }).compare;

export function commandChoiceUnchanged(command: Command): () => boolean {
  const { id, name, callback, checkCallback, editorCallback, editorCheckCallback, requiresFile } = command;
  return () => command.id === id && command.name === name && command.callback === callback && command.checkCallback === checkCallback
    && command.editorCallback === editorCallback && command.editorCheckCallback === editorCheckCallback && command.requiresFile === requiresFile;
}

export function recentCommandIds(value: unknown): string[] {
  if (!Array.isArray(value)) { return []; }
  return [...new Set(value.filter((id): id is string => typeof id === "string" && id.length > 0))].slice(0, RECENT_COMMAND_LIMIT);
}

/** Pinned order, then recent order, then names. Unknown stored IDs remain harmless. */
export function commandPaletteOrder<T extends PaletteCommand>(commands: readonly T[], pinned: unknown, recent: unknown): T[] {
  if (pinned != null && (!Array.isArray(pinned) || !pinned.every(id => typeof id === "string"))) {
    throw new Error("Pinned commands must be an array of command identifiers or null.");
  }
  const pins = new Map<string, number>((pinned ?? []).map((id: string, index: number) => [id, index]));
  const recents = new Map(recentCommandIds(recent).map((id, index) => [id, index]));
  return [...commands].sort((left, right) => {
    const leftPin = pins.get(left.id), rightPin = pins.get(right.id);
    if (leftPin !== undefined || rightPin !== undefined) { return (leftPin ?? Infinity) - (rightPin ?? Infinity); }
    return (recents.get(left.id) ?? Infinity) - (recents.get(right.id) ?? Infinity) || commandNameCompare(left.name, right.name);
  });
}

/** Search only command names. Shortcut labels are presentation, not search terms. */
export function commandMatches<T extends PaletteCommand>(commands: readonly T[], query: string, palette = true): CommandMatch<T>[] {
  const match = prepareNavigationFuzzySearch(query), result: CommandMatch<T>[] = [];
  for (const item of commands) {
    const found = match(item.name);
    if (!found) { continue; }
    // The retained native palette adjusts only positive scores. Slash does not.
    const score = palette && found.score > 0 ? found.score + item.name.length / 10_000 : found.score;
    result.push({ item, match: { score, matches: found.matches } });
  }
  return result.sort((left, right) => right.match.score - left.match.score);
}

export function rememberCommandChoice(store: CommandChoiceStore, id: string): void {
  const previous = recentCommandIds(store.loadLocalStorage("recent-commands"));
  store.saveLocalStorage("recent-commands", [id, ...previous.filter(value => value !== id)].slice(0, RECENT_COMMAND_LIMIT));
}
