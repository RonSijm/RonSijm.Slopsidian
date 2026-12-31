import type { App } from "./app";
import type { BookmarkItem, Bookmarks } from "./bookmarks";
import { captureBookmarkContextOwner, captureBookmarkPaneOwner } from "./bookmark-context-menu";
import { bookmarkDropIsNoop, bookmarkDropPreview, type BookmarkDropPreview, type BookmarkPath } from "./bookmark-tree-model";
import { EXPLORER_FILE_DRAG, currentExplorerNoteDrag, retireExplorerNoteDrag } from "./explorer-note-drag";
import { capturePropertyNoteDragItems } from "./property-note-drag";
import { TFile, TFolder, type TAbstractFile } from "./vault";
import type { ItemView } from "./views";

export const BOOKMARK_TREE_DRAG = "application/x-slopsidian-bookmark-tree";
const EXPLORER_NOTE_DRAG = "application/x-slopsidian-selected-notes";
const active = new WeakMap<App, TreeSource>();
const safe = (current: () => boolean): boolean => { try { return current() === true; } catch { return false; } };
interface DropSource {
  key: string; paths: readonly BookmarkPath[]; additions: readonly BookmarkItem[] | null;
  current(): boolean; retire(): void; onRetire(callback: () => void): () => void;
}
interface TreeSource extends DropSource { token: string; available(): boolean; }
interface Surface {
  view: ItemView; host: Bookmarks; tree: HTMLElement;
  available(): boolean;
  expand(path: BookmarkPath): void;
  committed(paths: readonly BookmarkPath[]): void;
  error(message: string): void;
}
const pathOf = (row: HTMLElement): number[] => row.dataset.bookmarkAddress!.split(".").map(Number);

/** Every accepted write retains immutable source/destination leases independently of dragend. */
export class BookmarkTreeDrag {
  private lifetime: object = {};
  private sourceIntent: object = {};
  private dropIntent: object = {};
  private source: TreeSource | null = null;
  private hover: { key: string; source: DropSource; current: () => boolean; preview: BookmarkDropPreview; row: HTMLElement | null; y: number; unsubscribe: () => void; timer: ReturnType<typeof setTimeout> | null } | null = null;
  private readonly marker: HTMLElement;
  private readonly events = new AbortController();
  constructor(private readonly surface: Surface) {
    const { tree, view } = surface;
    this.marker = tree.ownerDocument.createElement("div"); this.marker.className = "bookmark-drop-indicator"; this.marker.setAttribute("aria-hidden", "true");
    for (const type of ["dragenter", "dragover"]) { tree.addEventListener(type, event => this.over(event as DragEvent), { signal: this.events.signal }); }
    tree.addEventListener("drop", event => this.drop(event as DragEvent), { signal: this.events.signal });
    tree.addEventListener("dragleave", event => { const target = (event as DragEvent).relatedTarget as Node | null; if (!target || !tree.contains(target)) { this.clearHover(); } }, { signal: this.events.signal });
    tree.ownerDocument.addEventListener("dragend", () => { this.clearHover(); this.end(); }, { signal: this.events.signal, capture: true });
    tree.ownerDocument.addEventListener("keydown", event => { if (event.key === "Escape" && !event.isComposing) { this.clearHover(); this.end(); } }, { signal: this.events.signal, capture: true });
    view.register(() => this.dispose());
  }
  invalidate(): void { this.lifetime = {}; this.dropIntent = {}; const source = this.hover?.source; this.clearHover(); this.end(); source?.retire(); }
  rendered(): void { const source = this.hover?.source; this.clearHover(); this.end(); source?.retire(); }
  end(): void { this.source?.retire(); this.source = null; }
  dispose(): void { this.invalidate(); this.events.abort(); this.marker.remove(); }

  begin(transfer: DataTransfer, row: HTMLElement, paths: readonly BookmarkPath[], selectionCurrent: () => boolean): boolean {
    this.end(); const { view, host, tree } = this.surface, app = view.app;
    if (!this.available() || !paths.length || !tree.contains(row)) { return false; }
    active.get(app)?.retire(); const intent = this.sourceIntent = {}, lifetime = this.lifetime;
    const owner = captureBookmarkContextOwner(view, host, () => this.lifetime === lifetime && this.sourceIntent === intent && selectionCurrent());
    if (!owner) { return false; }
    const captured = paths.map(path => { const entry = host.entries().find(entry => entry.address.join(".") === path.join("."));
      if (!entry) { throw new Error("The dragged bookmark changed. Drag again."); } return { path: [...path], item: entry.item, json: JSON.stringify(entry.item) }; });
    const rows = [...tree.querySelectorAll<HTMLElement>("[data-bookmark-address]")].filter(row => captured.some(entry => entry.path.join(".") === row.dataset.bookmarkAddress));
    let retired = false, leaseRetired = false; const cleanups = new Set<() => void>();
    const current = (): boolean => {
      if (leaseRetired) { return false; }
      const current = owner.current() && captured.every(source => host.entries().some(entry => entry.address.join(".") === source.path.join(".") && entry.item === source.item && JSON.stringify(entry.item) === source.json));
      if (!current) { leaseRetired = true; } return current;
    };
    const token = crypto.randomUUID();
    const drag: TreeSource = { token, key: token, paths: captured.map(entry => Object.freeze(entry.path)), additions: null, current,
      available: () => !retired && current() && rows.every(row => tree.contains(row)) && this.available(),
      retire: () => { if (retired) { return; } retired = true; if (active.get(app) === drag) { active.delete(app); } if (this.source === drag) { this.source = null; }
        rows.forEach(row => row.classList.remove("is-being-dragged")); const tasks = [...cleanups]; cleanups.clear(); tasks.forEach(task => task()); },
      onRetire: callback => { cleanups.add(callback); return () => { cleanups.delete(callback); }; }
    };
    try { transfer.effectAllowed = "all"; transfer.setData(BOOKMARK_TREE_DRAG, token); } catch { return false; }
    rows.forEach(row => row.classList.add("is-being-dragged")); active.set(app, drag); this.source = drag; return true;
  }
  private available(): boolean {
    const { view, host, tree } = this.surface, { app, leaf } = view;
    return this.surface.available() && view.isLoaded && leaf.view === view && leaf.isVisible() && tree.isConnected && !app.changingVault && !app.vault.readOnly && !host.busy && !app.core.busy
      && !app.workspace.isChangingFiles && !app.workspace.isChangingLayout && app.core.getEnabledPluginById("bookmarks") === host;
  }
  private read(transfer: DataTransfer, accept: boolean): DropSource | null {
    const { view, host } = this.surface, app = view.app, types = Array.from(transfer.types);
    if (types.includes(BOOKMARK_TREE_DRAG)) {
      const drag = active.get(app); if (!drag?.available()) { drag?.retire(); return null; }
      let token = ""; try { token = transfer.getData(BOOKMARK_TREE_DRAG); } catch { if (accept) { return null; } }
      return (accept ? token === drag.token : !token || token === drag.token) ? drag : null;
    }
    const property = capturePropertyNoteDragItems(app, transfer, accept);
    if (property) {
      const files = property.items.map(item => "file" in item ? { file: item.file, subpath: item.subpath, title: item.alias } : null);
      if (files.some(item => !item)) { return null; }
      const sourceView = app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(property.source))?.view;
      const pane = sourceView ? captureBookmarkPaneOwner(sourceView as ItemView, host, () => true) : null;
      return this.filesSource(property.token, files as { file: TAbstractFile; subpath?: string; title?: string }[],
        () => property.current() && (!sourceView || Boolean(pane?.current())), property.retire, property.onRetire);
    }
    const explorer = currentExplorerNoteDrag(app);
    if (!explorer?.leaseCurrent || !types.includes(explorer.mime ?? EXPLORER_NOTE_DRAG) || explorer.root !== app.vault.rootPath) { return null; }
    if (![EXPLORER_FILE_DRAG, EXPLORER_NOTE_DRAG].includes(explorer.mime ?? EXPLORER_NOTE_DRAG)) { return null; }
    let token = ""; try { token = transfer.getData(explorer.mime ?? EXPLORER_NOTE_DRAG); } catch { if (accept) { return null; } }
    if (accept ? token !== explorer.token : Boolean(token) && token !== explorer.token) { return null; }
    const sourceView = explorer.leaf?.view;
    const pane = sourceView ? captureBookmarkPaneOwner(sourceView as ItemView, host, () => true) : null;
    return this.filesSource(explorer.token, explorer.plan.items.map(item => ({ file: item.file })),
      () => explorer.leaseCurrent!() && (!sourceView || Boolean(pane?.current())),
      () => retireExplorerNoteDrag(app, explorer), callback => { explorer.cleanups.add(callback); return () => { explorer.cleanups.delete(callback); }; });
  }
  private filesSource(key: string, entries: readonly { file: TAbstractFile; subpath?: string; title?: string }[], owned: () => boolean,
    retire: () => void, onRetire: DropSource["onRetire"]): DropSource | null {
    const app = this.surface.view.app, vault = app.vault, root = vault.rootPath, node = vault.getRoot(), adapter = vault.adapter;
    if (!entries.length || entries.some(entry => !(entry.file instanceof TFile || entry.file instanceof TFolder) || entry.file === node)) { return null; }
    const snapshots = entries.map(entry => ({ ...entry, path: entry.file.path })); let retired = false;
    const current = (): boolean => {
      if (retired) { return false; }
      const current = safe(owned) && app.vault === vault && vault.rootPath === root && vault.getRoot() === node && vault.adapter === adapter && !app.changingVault
        && snapshots.every(entry => entry.file.vault === vault && entry.file.path === entry.path && vault.getAbstractFileByPath(entry.path) === entry.file);
      if (!current) { retired = true; } return current;
    };
    if (!current()) { return null; }
    // The supplied Bookmarks controller reduces selected descendants using its path-prefix rule.
    const additions = snapshots.filter(entry => !snapshots.some(parent => parent.file !== entry.file && parent.file instanceof TFolder && entry.path.startsWith(parent.path))).map(entry => {
      return { type: entry.file instanceof TFolder ? "folder" : "file", ctime: Date.now(), path: entry.path,
        ...(entry.subpath ? { subpath: entry.subpath } : {}), ...(entry.title !== undefined ? { title: entry.title } : {}) };
    });
    return { key, paths: [], additions, current, retire, onRetire };
  }
  private preview(source: DropSource, y: number): BookmarkDropPreview | null {
    const { tree, host } = this.surface;
    const rows = [...tree.querySelectorAll<HTMLElement>("[data-bookmark-address]")].map(row => {
      const bounds = row.getBoundingClientRect();return { path: pathOf(row), group: row.dataset.bookmarkType === "group", collapsed: row.getAttribute("aria-expanded") === "false", top: bounds.top, bottom: bounds.bottom };
    });
    return bookmarkDropPreview(rows, host.items.length, source.paths, y, tree.getBoundingClientRect().top + 8);
  }
  private clearHover(): void {
    const hover = this.hover; this.hover = null;
    if (hover) { hover.unsubscribe(); if (hover.timer !== null) { clearTimeout(hover.timer); } hover.row?.classList.remove("is-being-dragged-over"); }
    this.marker.remove(); this.surface.tree.classList.remove("is-bookmark-root-drop");
  }
  private over(event: DragEvent): void {
    if (event.defaultPrevented || !event.dataTransfer) { return; }
    const source = this.available() ? this.read(event.dataTransfer, false) : null;
    const preview = source && this.preview(source, event.clientY);
    if (this.hover && !this.hover.current()) { this.clearHover(); source?.retire(); event.preventDefault(); event.dataTransfer.dropEffect = "none"; return; }
    if (!source || !preview) { this.clearHover(); event.preventDefault(); event.dataTransfer.dropEffect = "none"; return; }
    event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = source.additions ? "copy" : "move";
    const { tree } = this.surface, key = preview.overGroup?.join(".");
    if (!this.hover || this.hover.key !== source.key || this.hover.preview.overGroup?.join(".") !== key || this.hover.preview.row?.join(".") !== preview.row?.join(".")) {
      this.clearHover(); const row = preview.overGroup ? [...tree.querySelectorAll<HTMLElement>("[data-bookmark-address]")].find(row => row.dataset.bookmarkAddress === key) ?? null : null;
      const lifetime = this.lifetime, owner = captureBookmarkContextOwner(this.surface.view, this.surface.host, () => this.lifetime === lifetime, preview.row ?? undefined);
      if (!owner) { source.retire(); event.dataTransfer.dropEffect = "none"; return; }
      const hover = this.hover = { key: source.key, source, current: owner.current, preview, row, y: event.clientY, unsubscribe: () => {}, timer: null as ReturnType<typeof setTimeout> | null };
      hover.unsubscribe = source.onRetire(() => this.clearHover());
      if (row) {
        row.classList.add("is-being-dragged-over");
        if (row.getAttribute("aria-expanded") === "false") { hover.timer = setTimeout(() => {
          hover.timer = null;
          if (this.hover === hover && this.available() && source.current() && hover.current() && tree.contains(row)) {
            this.surface.expand(preview.overGroup!); const next = this.preview(source, hover.y); if (next) { hover.preview = next; }
          }
        }, 750); }
      }
    }
    this.hover!.preview = preview; this.hover!.y = event.clientY;
    this.marker.remove();
    if (!preview.overGroup && !bookmarkDropIsNoop(source.paths, preview)) {
      const bounds = tree.getBoundingClientRect();this.marker.style.top = `${preview.y - bounds.top + tree.scrollTop}px`;this.marker.style.left = `${6 + preview.parent.length * 12}px`;tree.append(this.marker);
    }
    tree.classList.toggle("is-bookmark-root-drop", preview.row === null);
  }
  private drop(event: DragEvent): void {
    if (event.defaultPrevented || !event.dataTransfer) { return; }
    event.preventDefault(); event.stopPropagation();
    const offered = this.hover, source = this.available() ? this.read(event.dataTransfer, true) : null, preview = source && this.preview(source, event.clientY);
    const accepted = offered && source && preview && offered.key === source.key && offered.current()
      && offered.preview.row?.join(".") === preview.row?.join(".") && offered.preview.parent.join(".") === preview.parent.join(".") && offered.preview.index === preview.index;
    this.clearHover();
    if (!accepted || !source || !preview) { source?.retire(); this.surface.error("The dragged bookmark, source or destination changed. Drag again from the current tree."); return; }
    const { view, host } = this.surface, app = view.app, lifetime = this.lifetime, intent = this.dropIntent = {};
    const pane = captureBookmarkPaneOwner(view, host, () => this.lifetime === lifetime && this.dropIntent === intent);
    const owner = captureBookmarkContextOwner(view, host, () => Boolean(pane?.current()));
    if (!pane || !owner) { source.retire(); return; }
    const version = host.version; let retired = false;
    const current = (): boolean => {
      if (retired) { return false; } const current = owner.current() && source.current(); if (!current) { retired = true; } return current;
    };
    const refs = [app.vault.on("rename", () => current()), app.vault.on("delete", () => current()), app.vault.on("snapshot-changed", () => current()), app.workspace.on("layout-change", () => current())];
    source.retire();
    void host.dropItems(source.paths, source.additions, { parent: [...preview.parent], index: preview.index }, version, current).then(result => {
      if (pane.current() && host.revision === result.revision && host.version === result.version && !app.vault.readOnly) { this.surface.committed(result.paths); }
    }).catch(error => { if (view.isLoaded && view.containerEl.isConnected) { this.surface.error(error instanceof Error ? error.message : String(error)); } })
      .finally(() => refs.forEach(ref => ref.emitter.offref(ref)));
  }
}
