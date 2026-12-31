import { prepareNavigationFuzzySearch, type NavigationMatch } from "./navigation-fuzzy";

export const QUICK_SWITCHER_LIMIT = 20;
export interface SwitcherCandidate {
  readonly id: string; readonly name: string; readonly path?: string;
  readonly alias?: string; readonly bookmark?: string; readonly unresolved?: string;
  readonly recent?: number; readonly downranked?: boolean;
}
export interface RankedSwitcherItem<T> { item: T; match: NavigationMatch | null; nameOffset: number }

/** File matching prefers the basename; a path-only match receives the original one-point penalty. */
export function matchSwitcherFile(path: string, search: (text: string) => NavigationMatch | null): NavigationMatch | null {
  const label = /\.md$/i.test(path) ? path.slice(0, -3) : path, offset = label.lastIndexOf("/") + 1;
  const name = search(label.slice(offset));
  if (name) { return { score: name.score, matches: name.matches.map(([from, to]) => [from + offset, to + offset]) }; }
  const match = search(label); return match ? { score: match.score - 1, matches: match.matches.map(range => [...range]) } : null;
}

export function rankSwitcherItems<T extends SwitcherCandidate>(items: readonly T[], query: string, limit = QUICK_SWITCHER_LIMIT): RankedSwitcherItem<T>[] {
  if (!Number.isSafeInteger(limit) || limit < 0 || limit > 10000) { throw new Error("Quick switcher limits must be integers between 0 and 10,000."); }
  const text = query.trim(), search = prepareNavigationFuzzySearch(text);
  const matches: (RankedSwitcherItem<T> & { score: number; index: number })[] = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (!text) {
      if (item.recent === undefined || item.downranked || item.alias !== undefined || item.bookmark !== undefined || item.unresolved !== undefined) { continue; }
      matches.push({ item, index, match: null, nameOffset: 0, score: -item.recent }); continue;
    }
    const file = item.path !== undefined && item.alias === undefined && item.bookmark === undefined;
    const match = file ? matchSwitcherFile(item.path!, search) : search(item.name);
    if (match) {
      const ranked = { score: match.score - (item.downranked ? 10 : 0), matches: match.matches.map(range => [...range] as [number, number]) };
      matches.push({ item, index, match: ranked, score: ranked.score, nameOffset: file ? item.path!.lastIndexOf("/") + 1 : 0 });
    }
  }
  matches.sort((left, right) => right.score - left.score || left.index - right.index);
  return matches.slice(0, limit).map(({ item, match, nameOffset }) => ({ item, match, nameOffset }));
}
