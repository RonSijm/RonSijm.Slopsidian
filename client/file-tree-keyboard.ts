import { foldNavigationSearch } from "./navigation-search";

export interface FileTreeKeyEntry { path: string; level: number; expanded?: boolean; }
export type FileTreeKeyAction = { action: "focus" | "expand" | "collapse"; path: string } | { action: "none" };

/** A visible-order tree decision; folders without a visible child never fall through to a sibling. */
export function fileTreeKeyAction(entries: readonly FileTreeKeyEntry[], path: string | null, key: string): FileTreeKeyAction | null {
  if (!["ArrowDown", "ArrowUp", "Home", "End", "ArrowRight", "ArrowLeft"].includes(key)) return null;
  const index = entries.findIndex(entry => entry.path === path), current = entries[index];
  let target: FileTreeKeyEntry | undefined;
  if (key === "ArrowDown") target = entries[Math.min(index + 1, entries.length - 1)];
  else if (key === "ArrowUp") target = entries[Math.max(index - 1, 0)];
  else if (key === "Home") target = entries[0];
  else if (key === "End") target = entries.at(-1);
  else if (current && key === "ArrowRight") {
    if (current.expanded === false) return { action: "expand", path: current.path };
    const child = entries[index + 1];
    if (current.expanded === true && child?.level > current.level && child.path.startsWith(current.path + "/")) target = child;
  } else if (current && key === "ArrowLeft") {
    if (current.expanded === true) return { action: "collapse", path: current.path };
    const slash = current.path.lastIndexOf("/");
    if (slash >= 0) target = entries.find(entry => entry.path === current.path.slice(0, slash));
  }
  return target ? { action: "focus", path: target.path } : { action: "none" };
}

type TypeaheadKey = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "isComposing" | "keyCode" | "defaultPrevented"> & Partial<Pick<KeyboardEvent, "getModifierState">>;
export function fileTreeTypeaheadKey(event: TypeaheadKey): boolean {
  return !event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey && !event.isComposing && event.keyCode !== 229
    && !event.getModifierState?.("AltGraph") && [...event.key].length === 1 && !/[\p{C}\p{Z}]/u.test(event.key)
    && foldNavigationSearch(event.key).length > 0;
}

export function fileTreeEditableTarget(target: EventTarget | null): boolean {
  return typeof Element !== "undefined" && target instanceof Element
    && Boolean(target.closest("input,textarea,select,[contenteditable]:not([contenteditable='false']),[role=textbox],[role=combobox]"));
}

export interface FileTreeNameEntry<T extends object> { path: string; file: T; label: string; }
export const FILE_TREE_TYPEAHEAD_DELAY = 1000;

/** Transient focus-only intent, bound to the exact visible order, labels and model identities. */
export class FileTreeTypeahead<T extends object> {
  private keys: string[] = [];
  private at = -Infinity;
  private entries: FileTreeNameEntry<T>[] = [];
  private current: { path: string; file: T } | null = null;
  get prefix(): string { return this.keys.join(""); }
  reset(): void { this.keys = []; this.at = -Infinity; this.entries = []; this.current = null; }

  search(key: string, entries: readonly FileTreeNameEntry<T>[], currentPath: string | null, now = performance.now()): FileTreeNameEntry<T> | null {
    if (!Number.isFinite(now) || [...key].length !== 1 || /[\p{C}\p{Z}]/u.test(key)) { this.reset(); return null; }
    const folded = foldNavigationSearch(key); if (!folded) { this.reset(); return null; }
    const current = entries.find(entry => entry.path === currentPath) ?? null;
    const same = entries.length === this.entries.length && entries.every((entry, index) => {
      const old = this.entries[index]; return entry.path === old.path && entry.file === old.file && entry.label === old.label;
    });
    if (!same || now < this.at || now - this.at > FILE_TREE_TYPEAHEAD_DELAY || current?.path !== this.current?.path || current?.file !== this.current?.file) this.reset();
    this.at = now; this.entries = entries.map(entry => ({ ...entry }));
    if (this.keys.length >= 64) this.keys = [];
    this.keys.push(folded);
    const cycling = this.keys.every(value => value === folded), prefix = cycling ? folded : this.prefix;
    const index = entries.findIndex(entry => entry.path === currentPath), start = cycling || this.keys.length === 1 ? index + 1 : Math.max(0, index);
    for (let offset = 0; offset < entries.length; offset++) {
      const entry = entries[(start + offset + entries.length) % entries.length];
      if (foldNavigationSearch(entry.label).startsWith(prefix)) { this.current = { path: entry.path, file: entry.file }; return entry; }
    }
    this.current = current ? { path: current.path, file: current.file } : null; return null;
  }
}
