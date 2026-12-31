import type { BookmarkItem, Bookmarks } from "./bookmarks";
import { captureBookmarkContextOwner, captureBookmarkPaneOwner } from "./bookmark-context-menu";
import { copyViewData } from "./contracts";
import type { ItemView } from "./views";
import { normalizePath } from "./vault";

export const BOOKMARK_CLIPBOARD = "obsidian/bookmarks";
const MAX_TEXT = 1_048_576, MAX_ITEMS = 4096;
export interface BookmarkClipboardSelection {
  readonly paths: readonly (readonly number[])[];
  readonly focused: readonly number[] | null;
  current(): boolean;
}
interface ClipboardSurface {
  view: ItemView;
  host: Bookmarks;
  available(): boolean;
  selection(): BookmarkClipboardSelection;
  committed(): void;
  error(message: string): void;
}

/** Read the native MIME schema without acquiring a vault file or executing an opaque target. */
export function readBookmarkClipboard(text: string): BookmarkItem[] {
  if (!text || text.length > MAX_TEXT) { throw new Error("The bookmark clipboard is empty or exceeds 1 Mi characters."); }
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error("The clipboard does not contain valid bookmark JSON."); }
  if (!Array.isArray(value) || !value.length) { throw new Error("The bookmark clipboard must contain a nonempty array."); }
  const items = copyViewData({ items: value }, 64).items as BookmarkItem[];
  const pending: unknown[] = [...items]; let count = 0;
  while (pending.length) {
    const item = pending.pop();
    if (++count > MAX_ITEMS) { throw new Error("Paste at most 4,096 bookmarks at once."); }
    if (!item || typeof item !== "object" || Array.isArray(item) || !("type" in item) || typeof item.type !== "string" || !item.type) {
      throw new Error("Every clipboard bookmark needs a text target type.");
    }
    const entry = item as BookmarkItem;
    if (entry.type === "group") {
      if (!Array.isArray(entry.items)) { throw new Error("A clipboard bookmark group needs an items array."); }
      pending.push(...entry.items);
    }
    if (entry.type === "file" || entry.type === "folder") {
      const path = entry.path;
      if (typeof path !== "string" || entry.type === "file" && !path || path !== "" && (/[\u0000-\u001f]/.test(path)
        || path.split("/").some(part => part === "." || part === "..") || normalizePath(path) !== path || path === "/")) {
        throw new Error("A clipboard bookmark needs an exact relative vault path.");
      }
      if (entry.type === "file" && entry.subpath !== undefined && typeof entry.subpath !== "string") {
        throw new Error("A clipboard file bookmark's heading or block must be text.");
      }
    }
    if (entry.type === "search" && typeof entry.query !== "string") { throw new Error("A clipboard search bookmark needs a text query."); }
    if (entry.type === "graph" && (!entry.options || typeof entry.options !== "object" || Array.isArray(entry.options))) {
      throw new Error("A clipboard graph bookmark needs an options object.");
    }
    if (entry.type === "url") {
      let url: URL;
      try { if (typeof entry.url !== "string") { throw new Error(); } url = new URL(entry.url); }
      catch { throw new Error("A clipboard URL bookmark needs a valid URL."); }
      if (!["http:", "https:", "mailto:"].includes(url.protocol)) { throw new Error("This clipboard URL protocol is not supported."); }
    }
  }
  return items;
}

/** Clipboard events stay synchronous; optional writes are owned, tracked and reported in their pane. */
export class BookmarkClipboard {
  private active = true;
  private intent: object = {};
  constructor(private readonly surface: ClipboardSurface) {}
  dispose(): void { this.active = false; this.intent = {}; }

  copy(event: ClipboardEvent, cut = false): void {
    const { surface } = this, { host, view } = surface;
    if (event.defaultPrevented || !event.clipboardData || !this.active || !surface.available()) { return; }
    const selection = surface.selection();
    if (!selection.paths.length) { return; }
    const intent = this.intent = {}, owner = captureBookmarkContextOwner(view, host, () => this.active && this.intent === intent && selection.current());
    if (!owner) { return; }
    try {
      if (cut && view.app.vault.readOnly) { event.preventDefault(); throw new Error("This vault is read-only. Copy bookmarks instead of cutting them."); }
      const entries = host.entries(), selected = selection.paths.map(path => {
        const entry = entries.find(entry => samePath(entry.address, path));
        if (!entry) { throw new Error("The selected bookmarks changed. Copy from the current tree."); }
        return { ...entry, json: JSON.stringify(entry.item) };
      });
      const text = JSON.stringify(selected.map(entry => entry.item));
      if (text.length > MAX_TEXT) { throw new Error("The selected bookmarks exceed the clipboard size limit."); }
      const current = this.owned(owner.current, () => selected.every(entry => host.entries().some(next => samePath(next.address, entry.address)
        && next.item === entry.item && JSON.stringify(next.item) === entry.json)));
      if (!current()) { throw new Error("The selected bookmark owner changed before copying."); }
      event.clipboardData.setData(BOOKMARK_CLIPBOARD, text);
      // Losing bookmarks is worse than refusing a cut when a host cannot confirm this event's data.
      if (cut && event.clipboardData.getData(BOOKMARK_CLIPBOARD) !== text) { throw new Error("The clipboard could not confirm the bookmarks. Nothing was cut."); }
      event.preventDefault();
      if (!cut) { surface.committed(); return; }
      const publish = captureBookmarkPaneOwner(view, host, () => this.active && this.intent === intent);
      if (!publish) { throw new Error("The bookmark pane changed before cutting."); }
      const operation = host.cutItems(selection.paths, host.version, current);
      this.track(operation, publish.current);
    } catch (error) { surface.error(message(error)); }
  }

  paste(event: ClipboardEvent): void {
    const { surface } = this, { host, view } = surface;
    if (event.defaultPrevented || !event.clipboardData || !this.active || !surface.available()) { return; }
    let text: string;
    try { text = event.clipboardData.getData(BOOKMARK_CLIPBOARD); } catch (error) { surface.error(message(error)); return; }
    if (!text) { return; }
    event.preventDefault();
    const selection = surface.selection(), intent = this.intent = {};
    const owner = captureBookmarkContextOwner(view, host, () => this.active && this.intent === intent && selection.current(), selection.focused ?? undefined);
    if (!owner) { surface.error("The bookmark destination changed. Paste into the current tree."); return; }
    try {
      if (view.app.vault.readOnly) { throw new Error("This vault is read-only. Bookmarks were not pasted."); }
      const items = readBookmarkClipboard(text), parent = owner.item?.type === "group" ? owner.path! : owner.path?.slice(0, -1) ?? [];
      const current = this.owned(owner.current, () => true);
      const publish = captureBookmarkPaneOwner(view, host, () => this.active && this.intent === intent);
      if (!publish) { throw new Error("The bookmark pane changed before pasting."); }
      const operation = host.pasteItems(items, parent, host.version, current);
      this.track(operation, publish.current);
    } catch (error) { surface.error(message(error)); }
  }

  private owned(owner: () => boolean, target: () => boolean): () => boolean {
    const vault = this.surface.view.app.vault, epoch = vault.getAdapterOwner?.(); let retired = false;
    return () => {
      if (retired) { return false; }
      const current = owner() && vault.getAdapterOwner?.() === epoch && target();
      if (!current) { retired = true; } return current;
    };
  }
  private track(operation: Promise<void>, publish: () => boolean): void {
    const work = operation.then(() => {
      if (publish()) { this.surface.committed(); }
    }, error => {
      if (publish()) { this.surface.error(message(error)); }
    });
    void this.surface.view.app.workspace.track(work);
  }
}
const samePath = (a: readonly number[], b: readonly number[]): boolean => a.length === b.length && a.every((value, index) => value === b[index]);
const message = (error: unknown): string => error instanceof Error ? error.message : String(error);
