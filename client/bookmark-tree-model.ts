import type { BookmarkItem } from "./bookmarks";

export type BookmarkPath = readonly number[];
export interface BookmarkDropLocation { parent: number[]; index: number; }
export interface BookmarkDropRow { path: number[]; group: boolean; collapsed: boolean; top: number; bottom: number; }
export interface BookmarkDropPreview extends BookmarkDropLocation {
  row: number[] | null; overGroup: number[] | null; placement: "before" | "after"; y: number;
}
const contains = (parent: BookmarkPath, path: BookmarkPath): boolean => parent.length <= path.length && parent.every((part, index) => path[index] === part);
const same = (left: BookmarkPath, right: BookmarkPath): boolean => left.length === right.length && contains(left, right);
function children(items: BookmarkItem[], path: BookmarkPath): BookmarkItem[] {
  let result = items;
  for (const index of path) {
    const item = Number.isSafeInteger(index) && index >= 0 ? result[index] : undefined;
    if (!item || item.type !== "group" || !Array.isArray(item.items)) { throw new Error("The bookmark group changed. Drag the current item again."); }
    result = item.items;
  }
  return result;
}
function entry(items: BookmarkItem[], path: BookmarkPath): { item: BookmarkItem; siblings: BookmarkItem[] } {
  const index = path.at(-1), siblings = children(items, path.slice(0, -1));
  const item = index !== undefined && Number.isSafeInteger(index) && index >= 0 ? siblings[index] : undefined;
  if (!item) { throw new Error("The dragged bookmark changed. Drag the current item again."); }
  return { item, siblings };
}
function destination(items: BookmarkItem[], location: BookmarkDropLocation): BookmarkItem[] {
  const target = children(items, location.parent);
  if (!Number.isSafeInteger(location.index) || location.index < 0 || location.index > target.length) { throw new Error("The bookmark insertion position changed. Drag again."); }
  return target;
}
function pathsOf(items: BookmarkItem[], targets: Set<BookmarkItem>): number[][] {
  const paths: number[][] = [];
  const visit = (items: BookmarkItem[], parent: number[]): void => items.forEach((item, index) => {
    const path = [...parent, index]; if (targets.has(item)) { paths.push(path); }
    if (item.type === "group") { visit(item.items ?? [], path); }
  });
  visit(items, []); return paths;
}

/** Execute the observed constant-index native moves in visible tree order, including nested selections. */
export function relocateBookmarks(items: BookmarkItem[], paths: readonly BookmarkPath[], location: BookmarkDropLocation): { changed: boolean; paths: number[][] } {
  if (!paths.length) { throw new Error("Select a bookmark before dragging it."); }
  const ordered = [...paths].sort((a, b) => {
    for (let index = 0; index < Math.min(a.length, b.length); index++) { if (a[index] !== b[index]) { return a[index] - b[index]; } }
    return a.length - b.length;
  });
  const targets = ordered.map(path => entry(items, path)), selected = new Set(targets.map(target => target.item));
  if (selected.size !== paths.length) { throw new Error("A bookmark cannot occur twice in the same drag."); }
  if (ordered.some(path => contains(path, location.parent))) { throw new Error("A bookmark group cannot be moved inside itself."); }
  const target = destination(items, location), before = JSON.stringify(items);
  for (const source of targets) {
    const from = source.siblings.indexOf(source.item);
    let index = location.index;
    if (source.siblings === target && from < index) { index--; }
    source.siblings.splice(from, 1); target.splice(index, 0, source.item);
  }
  return { changed: JSON.stringify(items) !== before, paths: pathsOf(items, selected) };
}

/** Incoming app-owned entries become bookmarks; their vault files are never moved. */
export function insertBookmarks(items: BookmarkItem[], additions: readonly BookmarkItem[], location: BookmarkDropLocation): number[][] {
  if (!additions.length) { throw new Error("This drag has no supported bookmark targets."); }
  const target = destination(items, location);
  for (const item of additions) { target.splice(location.index, 0, item); }
  return pathsOf(items, new Set(additions));
}

export function removeBookmarks(items: BookmarkItem[], paths: readonly BookmarkPath[]): void {
  const targets = paths.map(path => entry(items, path));
  for (const target of targets) { const index = target.siblings.indexOf(target.item); if (index >= 0) { target.siblings.splice(index, 1); } }
}

/** The supplied tree's upper/lower edges and central group hover zone, expressed without DOM globals. */
export function bookmarkDropPreview(rows: readonly BookmarkDropRow[], rootItems: number, selected: readonly BookmarkPath[], y: number, emptyTop = 0): BookmarkDropPreview | null {
  if (!Number.isFinite(y)) { return null; }
  const first = rows[0], last = rows.at(-1);
  if (!first || y < first.top) { return { parent: [], index: 0, row: null, overGroup: null, placement: "before", y: first?.top ?? emptyTop }; }
  if (last && y > last.bottom) { return { parent: [], index: rootItems, row: null, overGroup: null, placement: "after", y: last.bottom }; }
  let result: BookmarkDropPreview | null = null;
  for (const row of rows) {
    if (selected.some(path => contains(path, row.path)) || y < row.top) { continue; }
    const half = (row.bottom - row.top) / 2, middle = row.top + half;
    const overlap = row.group && half > 0 && Math.abs(y - middle) / half < .9;
    const placement = overlap || y > middle ? "after" : "before";
    const inside = row.group && !row.collapsed && placement === "after";
    result = { parent: inside ? [...row.path] : row.path.slice(0, -1), index: inside ? 0 : row.path.at(-1)! + (placement === "after" ? 1 : 0),
      row: [...row.path], overGroup: overlap ? [...row.path] : null, placement, y: placement === "before" ? row.top : row.bottom };
  }
  return result;
}

export function bookmarkDropIsNoop(paths: readonly BookmarkPath[], location: BookmarkDropLocation): boolean {
  const path = paths[0];
  return paths.length === 1 && same(path.slice(0, -1), location.parent) && (location.index === path.at(-1) || location.index === path.at(-1)! + 1);
}

/** Native Bookmarks uses Alt to toggle and Shift to extend; Mod-click remains navigation. */
export class BookmarkTreeSelection {
  private readonly chosen = new Set<BookmarkItem>();
  private anchor: BookmarkItem | null = null;
  revision = 0;
  has(item: BookmarkItem): boolean { return this.chosen.has(item); }
  selected(visible: readonly BookmarkItem[]): BookmarkItem[] { return visible.filter(item => this.chosen.has(item)); }
  insertion(current: readonly BookmarkItem[]): BookmarkItem[] { const available = new Set(current); return [...this.chosen].filter(item => available.has(item)); }
  reconcile(visible: readonly BookmarkItem[]): void {
    const available = new Set(visible); let changed = false;
    for (const item of this.chosen) { if (!available.has(item)) { this.chosen.delete(item); changed = true; } }
    if (this.anchor && !available.has(this.anchor)) { this.anchor = null; changed = true; }
    if (changed) { this.revision++; }
  }
  clear(): void { if (this.chosen.size || this.anchor) { this.chosen.clear(); this.anchor = null; this.revision++; } }
  click(visible: readonly BookmarkItem[], item: BookmarkItem, modifiers: { alt: boolean; shift: boolean; mod: boolean }, current = visible): boolean {
    this.reconcile(current); if (!visible.includes(item)) { return false; }
    this.revision++;
    if (!modifiers.mod && modifiers.alt && !modifiers.shift) {
      if (this.chosen.has(item)) { this.chosen.delete(item); }
      else { if (this.anchor) { this.chosen.add(this.anchor); } this.chosen.add(item); this.anchor = item; }
      return true;
    }
    if (!modifiers.mod && modifiers.shift) {
      const start = this.anchor ? visible.indexOf(this.anchor) : -1, end = visible.indexOf(item);
      for (const value of visible.slice(Math.min(start < 0 ? end : start, end), Math.max(start < 0 ? end : start, end) + 1)) { this.chosen.add(value); }
      return true;
    }
    this.chosen.clear(); this.anchor = item; return false;
  }
  extend(previous: BookmarkItem | null, next: BookmarkItem): void {
    if (previous) { this.chosen.add(previous); } this.chosen.add(next); this.revision++;
  }
  drag(visible: readonly BookmarkItem[], item: BookmarkItem): BookmarkItem[] {
    this.reconcile(visible);
    if (!this.chosen.has(item)) { this.chosen.clear(); this.chosen.add(item); this.anchor = item; this.revision++; }
    return this.selected(visible);
  }
  restore(items: readonly BookmarkItem[]): void { this.chosen.clear(); for (const item of items) { this.chosen.add(item); } this.anchor = items[0] ?? null; this.revision++; }
  remap(acknowledged: ReadonlyMap<BookmarkItem, BookmarkItem>): void {
    const selected = [...this.chosen].map(item => acknowledged.get(item)).filter((item): item is BookmarkItem => Boolean(item));
    const anchor = this.anchor ? acknowledged.get(this.anchor) ?? null : null;
    this.chosen.clear(); for (const item of selected) { this.chosen.add(item); } this.anchor = anchor; this.revision++;
  }
}
