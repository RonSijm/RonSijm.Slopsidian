import type { App, Command } from "./app";
import type { CorePlugins } from "./core-plugins";
import { copyViewData, getBrowserHost, type VaultConfigurationDocument, type ViewStateResult } from "./contracts";
import { GlobalSearch } from "./discovery-views";
import { element, reportError } from "./dom";
import { Events } from "./events";
import { FileExplorerView } from "./file-explorer-view";
import { Graphs } from "./graph";
import { readGraphOptions } from "./graph-model";
import { icon, iconButton } from "./icons";
import { resolveSubpath } from "./links";
import { beginPropertyNoteDrag, capturePropertyNoteDragOwner, type PropertyNoteDragItem } from "./property-note-drag";
import { mergeSearchQuery } from "./search-pane-model";
import { SearchView } from "./search-view";
import { Keymap, Modal } from "./ui";
import { TAbstractFile, TFile, TFolder } from "./vault";
import { FileView, ItemView, type View } from "./views";
import { MarkdownView, type WorkspaceLeaf } from "./workspace";
import { registerBookmarkFileActions, type BookmarkDialogOwner, type FileBookmarkLocation } from "./bookmark-file-actions";
import { bookmarkCurrentView, registerBookmarkViewActions } from "./bookmark-view-actions";
import { captureBookmarkContextOwner, populateBookmarkContextMenu, type BookmarkContextOwner } from "./bookmark-context-menu";
import { Menu } from "./menu";
import type { PaneType } from "./workspace";
import { captureNativeFileAction } from "./native-file-actions";
import { leafMenuIntent } from "./leaf-menu-intent";
import { BookmarkTreeSelection, relocateBookmarks, insertBookmarks, removeBookmarks, type BookmarkDropLocation, type BookmarkPath } from "./bookmark-tree-model";
import { BookmarkTreeDrag } from "./bookmark-tree-drag";
import { BookmarkRenameQueue } from "./bookmark-renames";
import { BookmarkClipboard } from "./bookmark-clipboard";
import type { HoverParent } from "./hover";
import type { WebViewerView } from "./web-viewer";

export interface BookmarkItem extends Record<string, unknown> {
  type: string;
  items?: BookmarkItem[];
}

export function bookmarkGroupKeys(items: readonly BookmarkItem[]): Map<string, string> {
  const counts = new Map<number, number>();
  const timestamp = (item: BookmarkItem): number | null => typeof item.ctime === "number" && Number.isSafeInteger(item.ctime) && item.ctime >= 0 ? item.ctime : null;
  const count = (items: readonly BookmarkItem[]): void => {
    for (const item of items) {
      if (item.type !== "group") { continue; }
      const time = timestamp(item);
      if (time !== null) { counts.set(time, (counts.get(time) ?? 0) + 1); }
      count(item.items ?? []);
    }
  };
  count(items);
  const keys = new Map<string, string>();
  const visit = (items: readonly BookmarkItem[], parent: readonly string[], path: number[]): void => {
    const occurrences = new Map<string, number>();
    items.forEach((item, index) => {
      if (item.type !== "group") { return; }
      const time = timestamp(item), identity = JSON.stringify([typeof item.title === "string" ? item.title : "", time]);
      const occurrence = occurrences.get(identity) ?? 0;
      occurrences.set(identity, occurrence + 1);
      const fixed = time !== null && counts.get(time) === 1;
      const lineage = fixed ? ["ctime:" + time] : [...parent, identity + ":" + occurrence];
      const key = fixed ? lineage[0] : "group:" + JSON.stringify(lineage);
      const next = [...path, index];
      keys.set(next.join("."), key);
      visit(item.items ?? [], lineage, next);
    });
  };
  visit(items, [], []);
  return keys;
}

function bookmarkItems(data: Record<string, unknown>): BookmarkItem[] {
  function validate(value: unknown): asserts value is BookmarkItem[] {
    if (!Array.isArray(value)) {
      throw new Error("Bookmarks must contain an items array.");
    }
    const entries: unknown[] = value;
    for (const entry of entries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry) || !("type" in entry) || typeof entry.type !== "string") {
        throw new Error("Every bookmark must be an object with a type.");
      }
      if (entry.type === "group") {
        if (!("items" in entry)) {
          throw new Error("A bookmark group must retain its items array.");
        }
        validate(entry.items);
      }
      const required = entry.type === "file" || entry.type === "folder" ? "path" : entry.type === "search" ? "query" : entry.type === "url" ? "url" : null;
      if (required && (!(required in entry) || typeof Reflect.get(entry, required) !== "string")) {
        throw new Error(`A ${entry.type} bookmark needs a text ${required}.`);
      }
    }
  }
  const items = data.items === undefined ? [] : data.items;
  validate(items);
  return items;
}

function bookmarkSubpath(item: BookmarkItem): string {
  if (item.subpath === undefined) { return ""; }
  if (typeof item.subpath !== "string") { throw new Error("A file bookmark's heading or block must be text; its stored data was preserved."); }
  return item.subpath;
}

function address(value: string): number[] {
  if (!value) {
    return [];
  }
  const result = value.split(".").map(Number);
  if (result.some(index => !Number.isSafeInteger(index) || index < 0)) {
    throw new Error("Invalid bookmark address.");
  }
  return result;
}

function children(items: BookmarkItem[], path: readonly number[]): BookmarkItem[] {
  let result = items;
  for (const index of path) {
    const group = result[index];
    if (group?.type !== "group" || !group.items) {
      throw new Error("The bookmark group changed. Refresh bookmarks before retrying.");
    }
    result = group.items;
  }
  return result;
}

function itemAt(items: BookmarkItem[], path: readonly number[]): BookmarkItem {
  const item = children(items, path.slice(0, -1))[path.at(-1) ?? -1];
  if (!item) {
    throw new Error("The bookmark changed. Refresh bookmarks before retrying.");
  }
  return item;
}

interface BookmarkLookupCache {
  document: VaultConfigurationDocument;
  data: Record<string, unknown>;
  roots: unknown;
  revision: number;
  version: string | null;
  encoded: string;
  entries: { item: BookmarkItem; children: BookmarkItem[] | undefined }[];
  current(): boolean;
  paths: Record<string, BookmarkItem>;
  urls: Record<string, BookmarkItem>;
}

export class Bookmarks extends Events {
  readonly id = "bookmarks";
  private document: VaultConfigurationDocument | null = null;
  private documentSource: (() => boolean) | null = null;
  private modal: Modal | null = null;
  private dataRevision = 0;
  private lookupCache: BookmarkLookupCache | null = null;
  hasValidData = false;
  busy = false;
  private readonly mutations = new Set<Promise<void>>();
  private renames: BookmarkRenameQueue | null = null;
  renameWarning = "";

  constructor(readonly app: App) { super(); }

  get options(): Record<string, unknown> { return this.app.core.state(this.id).settings; }
  get items(): BookmarkItem[] {
    if (!this.document) {
      throw new Error("Enable Bookmarks before using its data.");
    }
    return bookmarkItems(this.document.data);
  }
  get version(): string | null { return this.document?.version ?? null; }
  get revision(): number { return this.dataRevision; }
  isSourceCurrent(): boolean { return this.document !== null && (this.documentSource?.() ?? true); }

  /** Native lookup order is depth-first, with the last whole-path item winning. */
  get bookmarkLookup(): Record<string, BookmarkItem> {
    return Object.assign(Object.create(null), this.currentLookupCache().paths);
  }
  get urlBookmarkLookup(): Record<string, BookmarkItem> {
    return Object.assign(Object.create(null), this.currentLookupCache().urls);
  }

  /** Rebuild real derived indexes without writing, changing items or granting a stale owner. */
  rebuildBookmarkCache(): void {
    const source = this.document;
    if (!source || !this.isSourceCurrent()) { throw new Error("The Bookmarks configuration scope or vault selection changed. Read the current bookmarks before rebuilding their cache."); }
    const data = source.data, roots = data.items, revision = this.dataRevision, version = source.version, current = this.captureSource(), encoded = JSON.stringify(data);
    const entries = this.entries().map(({ item }) => ({ item, children: item.type === "group" ? item.items : undefined }));
    const paths: Record<string, BookmarkItem> = Object.create(null), urls: Record<string, BookmarkItem> = Object.create(null);
    for (const { item } of entries) {
      if ((item.type === "folder" || item.type === "file" && !item.subpath) && typeof item.path === "string") { paths[item.path] = item; }
      else if (item.type === "url" && typeof item.url === "string") { urls[item.url] = item; }
    }
    if (!current() || !this.isSourceCurrent() || this.document !== source || source.data !== data || data.items !== roots || this.dataRevision !== revision || source.version !== version || JSON.stringify(data) !== encoded) {
      throw new Error("The Bookmarks configuration changed while rebuilding its cache.");
    }
    this.lookupCache = { document: source, data, roots, revision, version, current, encoded, entries, paths, urls };
  }

  private currentLookupCache(): BookmarkLookupCache {
    const cache = this.lookupCache, source = this.document;
    if (!source || !this.isSourceCurrent()) { throw new Error("The Bookmarks configuration scope or vault selection changed. Read the current bookmarks before using their cache."); }
    const entries = this.entries();
    if (!cache || cache.document !== source || cache.data !== source.data || cache.roots !== source.data.items || cache.revision !== this.dataRevision || cache.version !== source.version || !cache.current()
      || cache.encoded !== JSON.stringify(source.data) || cache.entries.length !== entries.length || entries.some(({ item }, index) => item !== cache.entries[index].item || item.type === "group" && item.items !== cache.entries[index].children)) {
      this.rebuildBookmarkCache();
    }
    return this.lookupCache!;
  }

  /** Metadata lookup does not activate a leaf, contact a guest, or grant a writer. */
  findBookmarkByView(view: View): BookmarkItem | null | undefined {
    if (view instanceof FileView && view.file) { return this.bookmarkLookup[view.file.path]; }
    if (view.getViewType?.() === "webviewer" && typeof (view as WebViewerView).getBookmarkTarget === "function") {
      const target = (view as WebViewerView).getBookmarkTarget(false);
      return target ? this.urlBookmarkLookup[target.url] : undefined;
    }
    return null;
  }

  /** Native whole-file/folder lookup leaves heading/block bookmarks independent. */
  findFileBookmark(file: TAbstractFile): FileBookmarkLocation | null {
    const type = file instanceof TFolder ? "folder" : "file";
    return this.entries().findLast(entry => entry.item.type === type && entry.item.path === file.path && !entry.item.subpath) ?? null;
  }

  register(core: CorePlugins): void { core.register(this.id, () => this.activate(), this); }

  private captureSource(): () => boolean {
    const app = this.app, vault = app.vault, configuration = app.configuration, core = app.core;
    const root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, owner = vault.getAdapterOwner();
    const configDir = vault.configDir, configurationOwner = configuration.getOwner();
    return () => app.vault === vault && app.configuration === configuration && app.core === core
      && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.getAdapterOwner() === owner
      && vault.configDir === configDir && configuration.getOwner() === configurationOwner;
  }

  private async activate(): Promise<() => Promise<void>> {
    await this.reload();
    const removeCommands = this.app.commands.install(this.commands());
    let closeViews: () => void | Promise<void>;
    try {
      closeViews = await this.app.core.installViews(this.id, { bookmarks: leaf => new BookmarksView(leaf, this) });
    } catch (error) {
      removeCommands();
      throw error;
    }
    const renames = this.renames = new BookmarkRenameQueue({ app: this.app, provider: this, items: () => this.getBookmarks(),
      idle: async () => { while (this.mutations.size) { await Promise.allSettled([...this.mutations]); } },
      write: (changes, current) => {
        const entries = this.entries(), plans = changes.map(change => ({ ...change, address: entries.find(entry => entry.item === change.item)!.address }));
        return this.mutate(items => { for (const plan of plans) { itemAt(items, plan.address).path = plan.to; } }, this.version, current);
      }, warning: message => { this.renameWarning = message; this.trigger("changed"); } });
    const rename = this.app.vault.on("rename", (file, oldPath) => renames.observe(file, oldPath));
    const ribbon = iconButton("bookmark", "Show bookmarks", () => this.app.commands.execute("bookmarks:open").catch(reportError));
    ribbon.dataset.coreRibbon = this.id;
    element("core-ribbon").append(ribbon);
    const removeRibbon = this.app.ribbon?.register(this.id, "Show bookmarks", "bookmark", ribbon);
    const removeFileActions = registerBookmarkFileActions(this);
    const removeViewActions = registerBookmarkViewActions(this);
    this.app.workspace.registerHoverLinkSource(this.id, { display: "Bookmarks", defaultMod: true });
    return async () => {
      this.app.workspace.unregisterHoverLinkSource(this.id);
      removeViewActions();
      removeFileActions();
      removeRibbon?.();
      await closeViews();
      this.modal?.close();
      rename.emitter.offref(rename);
      renames.dispose(); if (this.renames === renames) { this.renames = null; }
      removeCommands();
      ribbon.remove();
      this.document = null;
      this.documentSource = null;
      this.lookupCache = null;
      this.hasValidData = false;
      this.dataRevision++;
    };
  }

  private commands(): Command[] {
    return [
      { id: "bookmarks:open", name: "Show bookmarks", callback: () => this.app.core.run(() => this.open()) },
      { id: "bookmarks:open-view", name: "Open Bookmarks in a tab", callback: () => this.app.core.run(async () => {
        await this.app.workspace.getLeaf("tab").setViewState({ type: "bookmarks", state: {}, active: true });
      }) },
      {
        id: "bookmarks:bookmark-current-view", name: "Bookmark current view",
        checkCallback: checking => bookmarkCurrentView(this, checking),
      },
      {
        id: "bookmarks:bookmark-current-heading", name: "Bookmark current heading",
        editorCallback: (editor, view) => {
          if (!(view instanceof MarkdownView) || !view.file) { throw new Error("Activate a Markdown source note before bookmarking a heading."); }
          this.app.metadataCache.updateOpenDocuments();
          const heading = this.app.metadataCache.getFileCache(view.file!)?.headings.findLast(entry => entry.position.start.line <= editor.getCursor().line);
          if (!heading) { throw new Error("There is no heading at the current cursor."); }
          this.editDialog(undefined, { type: "file", path: view.file!.path, subpath: "#" + heading.heading });
        },
      },
      {
        id: "bookmarks:bookmark-current-section", name: "Bookmark current block",
        editorCallback: async (editor, view) => {
          if (!(view instanceof MarkdownView) || !view.file) { throw new Error("Activate a Markdown source note before bookmarking a block."); }
          this.app.metadataCache.updateOpenDocuments();
          const line = editor.getCursor().line;
          const cache = this.app.metadataCache.getFileCache(view.file!);
          const block = Object.values(cache?.blocks ?? {}).find(entry => entry.position.start.line <= line && entry.position.end.line >= line);
          let id = block?.id;
          if (!id) {
            const section = cache?.sections.find(entry => entry.type === "paragraph" && entry.position.start.line <= line && entry.position.end.line >= line);
            if (!section) { throw new Error("Place the cursor in a paragraph to create a block bookmark, or add an explicit ^block-id to another block type."); }
            do { id = crypto.randomUUID().replaceAll("-", "").slice(0, 6); } while (cache?.blocks[id]);
            const end = section.position.end;
            editor.replaceRange(" ^" + id, { line: end.line, ch: Math.min(end.ch, editor.getLine(end.line).length) });
            await view.save();
            await this.app.metadataCache.refresh();
            if (!this.app.metadataCache.getFileCache(view.file!)?.blocks[id]) { throw new Error("The new block ID could not be indexed. Its saved source was retained."); }
          }
          this.editDialog(undefined, { type: "file", path: view.file!.path, subpath: "#^" + id });
        },
      },
      {
        id: "bookmarks:bookmark-current-search", name: "Bookmark current search",
        checkCallback: checking => {
          const search = this.app.core.getEnabledPluginById("global-search");
          const view = this.app.workspace.activeLeaf.view;
          const query = view instanceof SearchView ? view.getQuery() : search instanceof GlobalSearch ? search.getGlobalSearchQuery() : "";
          if (!query) { return false; }
          if (!checking) { this.editDialog(undefined, { type: "search", query }); }
          return true;
        },
      },
      {
        id: "bookmarks:unbookmark-current-view", name: "Remove bookmark for current view",
        checkCallback: checking => bookmarkCurrentView(this, checking, true),
      },
    ];
  }

  async reload(): Promise<void> {
    if (this.busy) { throw new Error("Wait for the current bookmark change before reloading."); }
    const configuration = this.app.configuration, current = this.captureSource(), source = this.document, revision = this.dataRevision;
    this.busy = true;
    if (this.document) { this.trigger("changed"); }
    try {
      const document = await configuration.read(this.id);
      if (!current() || this.document !== source || this.dataRevision !== revision) { throw new Error("The Bookmarks configuration scope or vault selection changed while loading. Reload the current selection."); }
      bookmarkItems(document.data);
      this.document = document;
      this.documentSource = current;
      this.dataRevision++;
      this.lookupCache = null;
      this.hasValidData = document.version !== null;
      this.renames?.reset(); this.renameWarning = "";
    } finally {
      this.busy = false;
      if (this.document && current()) { this.trigger("changed"); }
    }
  }

  /** Native load result; host reads preserve authoritative absence and reject invalid/stale data. */
  async loadData(): Promise<boolean> {
    await this.reload();
    this.rebuildBookmarkCache();
    return Boolean(this.items);
  }

  async open(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType("bookmarks")[0];
    const leaf = existing ?? this.app.workspace.getLeftLeaf();
    if (!existing) { await leaf.setViewState({ type: "bookmarks", active: true }); }
    await this.app.workspace.revealLeaf(leaf);
  }

  private walk(items: BookmarkItem[], visit: (item: BookmarkItem, path: number[]) => void, path: number[] = []): void {
    items.forEach((item, index) => {
      const next = [...path, index];
      visit(item, next);
      if (item.type === "group" && item.items) {
        this.walk(item.items, visit, next);
      }
    });
  }

  entries(): { item: BookmarkItem; address: number[] }[] {
    const result: { item: BookmarkItem; address: number[] }[] = [];
    this.walk(this.items, (item, address) => result.push({ item, address }));
    return result;
  }
  getBookmarks(): BookmarkItem[] { return this.entries().map(entry => entry.item); }
  getItemTitle(item: BookmarkItem): string {
    if (typeof item.title === "string" && item.title) { return item.title; }
    if (item.type === "folder" && item.path === "") { return this.app.vault.getName(); }
    if (item.type === "file" || item.type === "folder") {
      const path = String(item.path), name = path.split("/").at(-1) ?? "", short = name.endsWith(".md") ? name.slice(0, -3) : name;
      if (item.type === "file" && typeof item.subpath === "string" && item.subpath) { return short + item.subpath; }
      const file = this.app.vault.getAbstractFileByPath?.(path);
      return file instanceof TFile ? file.extension === "md" ? file.basename : file.name : file instanceof TFolder ? file.name : short;
    }
    return item.type === "search" && typeof item.query === "string" ? item.query : item.type === "url" && typeof item.url === "string" ? item.url : item.type === "group" ? "Untitled group" : item.type === "graph" ? "Untitled graph" : `Unsupported ${item.type} bookmark`;
  }

  async openBookmark(item: BookmarkItem, newTab: PaneType = false, owner?: BookmarkContextOwner): Promise<void> {
    if (this.documentSource && !this.documentSource()) { throw new Error("This Bookmarks configuration scope or vault selection changed. Use the current provider."); }
    const subpath = item.type === "file" ? bookmarkSubpath(item) : "";
    if (owner && item.type === "file" && !newTab && typeof item.path === "string") {
      const file = this.app.vault.getFileByPath(item.path);
      if (file && !this.app.workspace.viewTypeForExtension(file.extension)) {
        const action = captureNativeFileAction(this.app, file, "open", owner.document, owner.leaf, {}, owner.current);
        if (!action) { throw new Error("This bookmark has no enabled preview or native file capability."); }
        await action.run(); return;
      }
    }
    if (owner && (item.type === "file" || item.type === "graph")) { await this.openBookmarks([item], newTab, owner); return; }
    if (owner) { owner.beginNavigation(); }
    if (item.type === "search") {
      if (typeof item.query !== "string") { throw new Error("A saved search needs a text query; its stored data was preserved."); }
      const search = this.app.core.getEnabledPluginById("global-search");
      if (!(search instanceof GlobalSearch)) {
        throw new Error("Enable Search before opening a saved search.");
      }
      const query = String(item.query), current = search.getGlobalSearchQuery();
      search.openGlobalSearch(mergeSearchQuery(current, query, Boolean(newTab)));
      return;
    }
    if (item.type === "graph") {
      if (!this.app.core.isEnabled("graph")) { throw new Error("Enable Graph view before opening a graph bookmark."); }
      if (!item.options || typeof item.options !== "object" || Array.isArray(item.options)) { throw new Error("A graph bookmark needs an options object."); }
      const options = readGraphOptions(item.options);
      await this.app.workspace.getLeaf(newTab === true ? "tab" : newTab).setViewState({ type: "graph", state: { options }, active: true });
      return;
    }
    if (item.type === "url") {
      if (typeof item.url !== "string") { throw new Error("A URL bookmark needs a text URL; its stored data was preserved."); }
      const url = new URL(item.url);
      if (!["https:", "http:", "mailto:"].includes(url.protocol)) {
        throw new Error("This bookmark's URL protocol is not supported.");
      }
      if (!getBrowserHost() && typeof require === "function") {
        await require("electron").shell.openExternal(url.href);
      } else {
        window.open(url.href, "_blank", "noopener,noreferrer");
      }
      return;
    }
    const file = typeof item.path === "string" ? this.app.vault.getAbstractFileByPath(item.path) : null;
    if (item.type === "folder") {
      if (!(file instanceof TFolder)) { throw new Error(`The bookmarked folder is missing: ${String(item.path)}`); }
      if (!this.app.core.isEnabled("file-explorer")) { throw new Error("Enable Files before opening a folder bookmark."); }
      await this.revealBookmark(file, owner);
      return;
    }
    if (item.type !== "file") { throw new Error(`Opening ${item.type} bookmarks is not implemented; its stored data was preserved.`); }
    if (!(file instanceof TFile)) { throw new Error(`The bookmarked file is missing: ${String(item.path)}`); }
    this.app.metadataCache.updateOpenDocuments();
    const cache = this.app.metadataCache.getFileCache(file);
    const position = subpath && cache ? resolveSubpath(cache, subpath) : null;
    if (subpath && !position) { throw new Error(`The bookmarked heading or block is missing: ${file.path}${subpath}`); }
    await this.app.openFile(file.path, newTab === true ? "tab" : newTab);
    if (position) {
      const view = this.app.workspace.activeLeaf.view;
      if (!(view instanceof MarkdownView)) { throw new Error("This view cannot reveal Markdown headings or blocks."); }
      view.revealLine(position.start.line);
    }
  }

  /** Group opening follows the native direct-child file/graph inventory. */
  openableItems(items: readonly BookmarkItem[]): BookmarkItem[] { return items.filter(item => item.type === "file" || item.type === "graph"); }

  async revealBookmark(file: TAbstractFile, owner?: BookmarkContextOwner): Promise<void> {
    const app = this.app, workspace = app.workspace, vault = app.vault, root = vault.rootPath, adapter = vault.adapter, path = file.path;
    const provider = app.core.getEnabledPluginById("file-explorer");
    if (!app.core.isEnabled("file-explorer") || owner && !owner.current()) { throw new Error("Enable Files and reopen the current bookmark before revealing it."); }
    owner?.beginNavigation();
    const leaf = workspace.getLeavesOfType("file-explorer").find(leaf => leaf.view instanceof FileExplorerView) ?? workspace.getLeftLeaf();
    if (!(leaf.view instanceof FileExplorerView)) { await leaf.setViewState({ type: "file-explorer", state: {}, active: true }); }
    // A captured menu reveals navigation without the legacy activation helper's unconditional draft save.
    if (owner) { workspace.setActiveLeaf(leaf, { focus: false }); }
    else { await workspace.revealLeaf(leaf); }
    if (app.workspace !== workspace || app.vault !== vault || vault.rootPath !== root || vault.adapter !== adapter || file.path !== path
      || vault.getAbstractFileByPath(path) !== file || app.core.getEnabledPluginById("file-explorer") !== provider
      || !(leaf.view instanceof FileExplorerView) || owner && !owner.current()) {
      throw new Error("The selected vault, folder or Files pane changed before the bookmark could be revealed.");
    }
    leaf.view.revealInFolder(file);
  }

  /** New destinations belong to the offering window; loading never saves an unrelated dirty view. */
  async openBookmarks(items: readonly BookmarkItem[], mode: PaneType, owner: BookmarkContextOwner): Promise<void> {
    const app = this.app, workspace = app.workspace, vault = app.vault, root = vault.rootPath, adapter = vault.adapter;
    const plans = this.openableItems(items).map(item => {
      if (item.type === "graph") {
        const provider = app.core.getEnabledPluginById("graph");
        if (!provider || !app.core.isEnabled("graph") || !item.options || typeof item.options !== "object" || Array.isArray(item.options)) { throw new Error("Enable Graph view and provide valid options before opening a graph bookmark."); }
        return { item, provider, options: readGraphOptions(item.options), file: null, path: null, position: null, type: "graph" };
      }
      const file = typeof item.path === "string" ? vault.getFileByPath(item.path) : null;
      if (!(file instanceof TFile)) { throw new Error(`The bookmarked file is missing: ${String(item.path)}`); }
      const type = workspace.viewTypeForExtension(file.extension);
      if (!type) { throw new Error("This file has no enabled in-app view. Use its Files actions to open it externally."); }
      app.metadataCache.updateOpenDocuments();
      const subpath = bookmarkSubpath(item), cache = app.metadataCache.getFileCache(file);
      const position = subpath && cache ? resolveSubpath(cache, subpath) : null;
      if (subpath && !position) { throw new Error(`The bookmarked heading or block is missing: ${file.path}${subpath}`); }
      return { item, provider: app.core.getEnabledPluginById(type), options: null, file, path: file.path, position, type };
    });
    if (!plans.length) { return; }
    const current = (): boolean => app.workspace === workspace && app.vault === vault && vault.rootPath === root && vault.adapter === adapter && owner.current()
      && plans.every(plan => plan.file ? plan.file.path === plan.path && vault.getFileByPath(plan.path!) === plan.file
        && workspace.viewTypeForExtension(plan.file.extension) === plan.type && app.core.getEnabledPluginById(plan.type) === plan.provider
        : app.core.isEnabled("graph") && app.core.getEnabledPluginById("graph") === plan.provider);
    if (!current() || app.core.busy || this.busy) { throw new Error("The bookmarked targets or source pane changed before opening."); }
    if (mode === "window" && !workspace.popoutSupport().ok) { throw new Error("A new window is unavailable now. Reopen the bookmark menu."); }
    owner.beginNavigation();
    const sourceTree = owner.leaf.getRoot(), source = sourceTree === workspace.leftSplit || sourceTree === workspace.rightSplit
      ? workspace.getMostRecentLeaf() ?? owner.leaf : owner.leaf;
    const first = mode === "window" ? workspace.getLeaf("window") : mode === "split" ? workspace.createLeafBySplit(source)
      : mode || source.pinned || !source.view.navigation ? workspace.createTab(source.parent) : source;
    const targets = [first, ...plans.slice(1).map(() => workspace.createTab(first.parent))];
    const destinations = targets.map(target => ({ target, view: target.view, parent: target.parent, root: target.getRoot(), pinned: target.pinned,
      group: workspace.getGroup(target), intent: leafMenuIntent(target), document: target.view.containerEl.ownerDocument }));
    for (let index = 0; index < plans.length; index++) {
      const plan = plans[index], destination = destinations[index], { target } = destination;
      if (!current()) { throw new Error("The bookmarked targets or source pane changed while opening. Completed tabs were retained."); }
      if (workspace.getLeafById(target.id) !== target || target.view !== destination.view || target.parent !== destination.parent || target.getRoot() !== destination.root
        || target.pinned !== destination.pinned || workspace.getGroup(target) !== destination.group || leafMenuIntent(target) !== destination.intent
        || !target.view.containerEl.isConnected || target.view.containerEl.ownerDocument !== destination.document || !destination.document.defaultView || destination.document.defaultView.closed) {
        throw new Error("A reserved bookmark tab changed before loading. Its current contents were retained.");
      }
      if (plan.file) {
        await target.openFile(plan.file, { active: false });
        if (plan.position) {
          if (!(target.view instanceof MarkdownView) || target.view.file !== plan.file) { throw new Error("This bookmark target cannot reveal Markdown headings or blocks."); }
          target.view.revealLine(plan.position.start.line);
        }
      } else { await target.setViewState({ type: "graph", state: { options: plan.options }, active: false }); }
      if (!current()) { throw new Error("The bookmarked targets or source pane changed while opening. Completed tabs were retained."); }
    }
    if (vault.getConfig("focusNewTab") !== false) { workspace.setActiveLeaf(first); }
  }

  private mutate(change: (items: BookmarkItem[]) => void | boolean, expected?: string | null, current: () => boolean = () => true): Promise<void> {
    const source = this.document, revision = this.dataRevision, configuration = this.app.configuration, scope = this.captureSource();
    const operation = this.app.core.run(async () => {
      if (!this.app.core.isEnabled(this.id) || !this.document) { throw new Error("Enable Bookmarks before changing its data."); }
      if (this.app.vault.readOnly) { throw new Error("This vault is read-only. Bookmarks were not changed."); }
      if (this.busy) { throw new Error("Wait for the current bookmark change to finish."); }
      const owned = (): boolean => scope() && this.isSourceCurrent() && this.document === source && this.dataRevision === revision && !this.app.changingVault && current();
      if (!owned()) { throw new Error("The bookmark target or configuration changed. Reopen its controls."); }
      if (expected !== undefined && expected !== this.document.version) { throw new Error("Bookmarks changed while this control was open. Close it and reopen the current item."); }
      this.busy = true;
      this.trigger("changed");
      try {
        const data = copyViewData(this.document.data, 256);
        const items = bookmarkItems(data);
        const originals = this.items, copiedSources = new Map<BookmarkItem, BookmarkItem>();
        this.walk(items, (item, path) => copiedSources.set(item, itemAt(originals, path)));
        if (change(items) === false) { return; }
        data.items = items;
        bookmarkItems(data);
        if (!owned() || this.app.vault.readOnly) { throw new Error("The bookmark target or configuration changed before saving."); }
        const saved = await configuration.write(this.document, data);
        if (!scope() || this.document !== source || this.dataRevision !== revision) { throw new Error("Bookmarks were saved for an earlier owner. Reload before continuing."); }
        this.document = saved;
        this.dataRevision++;
        this.lookupCache = null;
        this.hasValidData = saved.version !== null;
        // Only a known acknowledged clone can carry transient selection/focus identities forward.
        // Equal paths, timestamps or JSON after a reload never establish this relationship.
        if (JSON.stringify(saved.data) === JSON.stringify(data)) {
          const acknowledged = new Map<BookmarkItem, BookmarkItem>(), savedItems = bookmarkItems(saved.data);
          this.walk(items, (item, path) => { const original = copiedSources.get(item); if (original) { acknowledged.set(original, itemAt(savedItems, path)); } });
          this.renames?.remap(acknowledged);
          this.trigger("items-acknowledged", acknowledged);
        }
      } finally {
        this.busy = false;
        if (scope()) { this.trigger("changed"); }
      }
    });
    this.mutations.add(operation);
    const remove = (): void => { this.mutations.delete(operation); }; void operation.then(remove, remove);
    return operation;
  }

  private itemAddress(item: BookmarkItem): number[] {
    const matches = this.entries().filter(entry => entry.item === item);
    if (matches.length !== 1) { throw new Error("This bookmark is no longer an unambiguous current item. Read the current bookmarks before changing it."); }
    return [...matches[0].address];
  }

  /** Object-based controller calls cannot inherit equal-JSON replacement ancestors. */
  private captureMutation(): () => boolean {
    if (!this.isSourceCurrent()) { throw new Error("The Bookmarks configuration scope or vault selection changed. Read the current bookmarks before changing them."); }
    const source = this.document, data = source?.data, roots = data?.items, encoded = JSON.stringify(data), scope = this.captureSource();
    const entries = this.entries().map(entry => ({ ...entry, children: entry.item.type === "group" ? entry.item.items : null }));
    return (): boolean => {
      if (!scope() || this.document !== source || source?.data !== data || data?.items !== roots || JSON.stringify(data) !== encoded) { return false; }
      try {
        const items = this.items;
        return entries.every(entry => itemAt(items, entry.address) === entry.item && (entry.item.type !== "group" || entry.item.items === entry.children));
      } catch { return false; }
    };
  }

  /** Native item/controller shapes, with promises acknowledging this host's exact-version writes. */
  async addItem(item: BookmarkItem, parent?: BookmarkItem | null): Promise<void> {
    const destination = parent ? this.itemAddress(parent) : [];
    if (parent && parent.type !== "group") { throw new Error("Add bookmarks to a current group or the top level."); }
    const captured = copyViewData({ item }, 256).item as BookmarkItem;
    bookmarkItems({ items: [captured] });
    const current = this.captureMutation();
    await this.mutate(items => { children(items, destination).push(captured); }, this.version, current);
  }

  /** Like native editItem, this saves the caller's edited live item; await acknowledgement or reload after failure. */
  async editItem(item: BookmarkItem): Promise<void> {
    this.itemAddress(item);
    await this.mutate(() => {}, this.version, this.captureMutation());
  }

  async removeItem(item?: BookmarkItem | null): Promise<void> {
    if (!item) { return; }
    const path = this.itemAddress(item), current = this.captureMutation();
    await this.mutate(items => { removeBookmarks(items, [path]); }, this.version, current);
  }

  async moveItem(item: BookmarkItem, parent: BookmarkItem | null | undefined, index: number): Promise<void> {
    const path = this.itemAddress(item), destination = parent ? this.itemAddress(parent) : [];
    if (parent && parent.type !== "group") { throw new Error("Move bookmarks into a current group or the top level."); }
    const current = this.captureMutation();
    await this.mutate(items => relocateBookmarks(items, [path], { parent: destination, index }).changed, this.version, current);
  }

  rename(path: number[], title: string, expected: string | null, current: () => boolean): Promise<void> {
    if (!title.trim()) { return Promise.resolve(); }
    return this.mutate(items => { itemAt(items, path).title = title.trim(); }, expected, current);
  }

  cutItems(paths: readonly (readonly number[])[], expected: string | null, current: () => boolean): Promise<void> {
    const captured = paths.map(path => [...path]);
    return this.mutate(items => { if (!captured.length) { return false; } removeBookmarks(items, captured); }, expected, current);
  }

  pasteItems(additions: readonly BookmarkItem[], parent: readonly number[], expected: string | null, current: () => boolean): Promise<void> {
    const captured = copyViewData({ items: additions }, 64).items as BookmarkItem[], destination = [...parent], now = Date.now();
    const source = this.document, data = source?.data, roots = data?.items, offered = this.items;
    const group = destination.length ? itemAt(offered, destination) : null, container = children(offered, destination);
    const snapshot = JSON.stringify(group ?? container);
    const owned = (): boolean => {
      if (!current() || this.document !== source || source?.data !== data || data?.items !== roots) { return false; }
      try {
        const items = this.items, owner = destination.length ? itemAt(items, destination) : null;
        return owner === group && (!group || group.items === container) && JSON.stringify(owner ?? items) === snapshot;
      } catch { return false; }
    };
    return this.mutate(items => {
      if (!captured.length) { return false; }
      const target = children(items, destination);
      // Native paste refreshes each selected root, retaining creation times inside copied groups.
      target.push(...captured.map(item => ({ ...item, ctime: now })));
    }, expected, owned);
  }

  async dropItems(paths: readonly BookmarkPath[], additions: readonly BookmarkItem[] | null, location: BookmarkDropLocation, expected: string | null, current: () => boolean): Promise<{ paths: number[][]; revision: number; version: string | null }> {
    let result: number[][] = [];
    await this.mutate(items => {
      if (additions) { result = insertBookmarks(items, copyViewData({ items: additions }, 256).items as BookmarkItem[], location); }
      else { const moved = relocateBookmarks(items, paths, location); result = moved.paths; return moved.changed; }
    }, expected, current);
    return { paths: result, revision: this.revision, version: this.version };
  }

  move(path: number[], destination: number[], delta: number | null, expected: string | null, current: () => boolean = () => true): Promise<void> {
    return this.mutate(items => {
      const source = children(items, path.slice(0, -1));
      const item = itemAt(items, path);
      if (delta !== null) {
        const from = path.at(-1)!;
        const to = from + delta;
        if (to < 0 || to >= source.length) { throw new Error("The bookmark cannot move beyond its group."); }
        source.splice(from, 1);
        source.splice(to, 0, item);
      } else {
        if (destination.length >= path.length && path.every((index, position) => destination[position] === index)) {
          throw new Error("A bookmark group cannot be moved inside itself.");
        }
        const target = children(items, destination);
        source.splice(path.at(-1)!, 1);
        target.push(item);
      }
    }, expected, current);
  }

  private createModal(title: string): Modal {
    this.modal?.close();
    const modal = new Modal(this.app).setTitle(title);
    modal.modalEl.dataset.coreDialog = "bookmarks";
    modal.modalEl.setAttribute("aria-label", title);
    modal.onClose = () => { if (this.modal === modal) { this.modal = null; } };
    this.modal = modal;
    return modal;
  }

  /** A queued dialog cannot adopt a new vault or an identically versioned reload. */
  private dialogOwner(owner?: BookmarkDialogOwner): () => boolean {
    const app = this.app, workspace = app.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, source = this.document, revision = this.dataRevision;
    const current = (): boolean => app.workspace === workspace && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
      && Boolean(source) && source?.root === root && !app.changingVault && !vault.readOnly && app.core.isEnabled(this.id) && this.document === source && this.dataRevision === revision && (!owner || owner.current());
    if (!current()) { throw new Error("The bookmark target or configuration changed. Reopen its controls."); }
    return current;
  }

  removeDialog(path: number[], owner?: BookmarkDialogOwner): void {
    if (this.app.core.busy || !this.app.core.isEnabled(this.id)) { throw new Error("Wait for Bookmarks to finish loading before editing it."); }
    const current = this.dialogOwner(owner);
    const item = itemAt(this.items, path);
    const version = this.version;
    const modal = this.createModal("Remove bookmark");
    const text = document.createElement("p");
    text.textContent = `Remove "${this.getItemTitle(item)}"${item.type === "group" ? " and the bookmarks inside this group" : ""}? Vault files will not be removed.`;
    const remove = document.createElement("button");
    const error = document.createElement("p"); error.dataset.bookmarkError = ""; error.className = "plugin-error"; error.setAttribute("role", "alert");
    remove.type = "button";
    remove.dataset.bookmarkAction = "confirm-remove";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      remove.disabled = true; error.textContent = "";
      this.mutate(items => { children(items, path.slice(0, -1)).splice(path.at(-1)!, 1); }, version, () => this.modal === modal && modal.containerEl.isConnected && current())
        .then(() => modal.close(), failure => {
          if (this.modal !== modal || !modal.containerEl.isConnected) { return; }
          remove.disabled = false; error.textContent = failure instanceof Error ? failure.message : String(failure);
        });
    });
    modal.contentEl.append(text, error, remove);
    modal.open(owner?.document);
  }

  removeManyDialog(paths: readonly BookmarkPath[], owner: BookmarkDialogOwner): void {
    if (paths.length === 1) { this.removeDialog([...paths[0]], owner); return; }
    if (!paths.length || this.app.core.busy || this.busy) { throw new Error("Review the current bookmark selection before removing it."); }
    const current = this.dialogOwner(owner), captured = paths.map(path => [...path]), version = this.version;
    const items = captured.map(path => itemAt(this.items, path));
    const modal = this.createModal("Remove bookmarks"), text = document.createElement("p"), list = document.createElement("ul"), error = document.createElement("p"), remove = document.createElement("button");
    text.textContent = `Remove ${items.length} selected bookmarks? Bookmarks inside selected groups will also be removed. Vault files will not be removed.`;
    list.className = "bookmark-group-review"; for (const item of items) { const row = document.createElement("li"); row.textContent = this.getItemTitle(item); list.append(row); }
    error.className = "plugin-error"; error.dataset.bookmarkError = ""; error.setAttribute("role", "alert");
    remove.type = "button"; remove.className = "mod-warning"; remove.dataset.bookmarkAction = "confirm-remove-many"; remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      remove.disabled = true; error.textContent = "";
      this.mutate(items => removeBookmarks(items, captured), version, current).then(() => modal.close()).catch(failure => {
        if (modal.containerEl.isConnected) { remove.disabled = false; error.textContent = failure instanceof Error ? failure.message : String(failure); }
      });
    });
    modal.contentEl.append(text, list, error, remove); modal.open(owner.document);
    if (modal.containerEl.ownerDocument !== owner.document) { modal.close(); throw new Error("The bookmark selection moved to another window. Reopen its controls there."); }
  }

  /** One captured tab list becomes one group in one guarded configuration mutation. */
  addGroupDialog(initial: readonly BookmarkItem[], owner: BookmarkDialogOwner): void {
    if (this.app.core.busy || !this.app.core.isEnabled(this.id) || !initial.length) { throw new Error("Wait for Bookmarks to finish loading and select bookmarkable tabs."); }
    const current = this.dialogOwner(owner), captured = initial.map(item => copyViewData(item) as BookmarkItem), version = this.version;
    const modal = this.createModal(`Add ${captured.length} bookmarks`); modal.modalEl.dataset.bookmarkGroupReview = "";
    const form = document.createElement("form"), titleLabel = document.createElement("label"), title = document.createElement("input");
    titleLabel.textContent = "Display name"; title.dataset.bookmarkField = "title";
    const fallback = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(new Date()); title.placeholder = fallback; titleLabel.append(title);
    const review = document.createElement("ol"); review.className = "bookmark-group-review"; review.dataset.bookmarkGroupTargets = "";
    for (const item of captured) { const row = document.createElement("li"); row.textContent = this.getItemTitle(item); row.dataset.bookmarkType = item.type; review.append(row); }
    const groupLabel = document.createElement("label"), group = document.createElement("select"); groupLabel.textContent = "Group"; group.dataset.bookmarkField = "group"; group.add(new Option("Top level", ""));
    for (const entry of this.entries().filter(entry => entry.item.type === "group")) { group.add(new Option(this.getItemTitle(entry.item), entry.address.join("."))); } groupLabel.append(group);
    const error = document.createElement("p"); error.className = "plugin-error bookmark-group-error"; error.dataset.bookmarkGroupError = ""; error.setAttribute("role", "alert");
    const actions = document.createElement("div"), save = document.createElement("button"), cancel = document.createElement("button"); actions.className = "modal-button-container";
    save.type = "submit"; save.textContent = "Save"; save.className = "mod-cta"; save.dataset.bookmarkAction = "save";
    cancel.type = "button"; cancel.textContent = "Cancel"; cancel.dataset.bookmarkAction = "cancel"; cancel.addEventListener("click", () => modal.close()); actions.append(cancel, save);
    form.append(titleLabel, review, groupLabel, error, actions); modal.contentEl.append(form);
    form.addEventListener("submit", event => {
      event.preventDefault(); if (save.disabled) { return; }
      title.disabled = group.disabled = save.disabled = true; error.textContent = ""; form.setAttribute("aria-busy", "true");
      const name = title.value.trim() || fallback, destination = group.value;
      this.mutate(items => {
        const now = Date.now(), next: BookmarkItem = { type: "group", title: name, ctime: now, items: captured.map(item => ({ ...copyViewData(item), type: item.type, ctime: now } as BookmarkItem)) };
        children(items, address(destination)).push(next);
      }, version, () => this.modal === modal && modal.containerEl.isConnected && current()).then(() => { if (this.modal === modal) { modal.close(); } }, failure => {
        if (this.modal !== modal || !modal.containerEl.isConnected) { return; }
        title.disabled = group.disabled = save.disabled = false; form.setAttribute("aria-busy", "false"); error.textContent = failure instanceof Error ? failure.message : String(failure);
      });
    });
    modal.open(owner.document); if (modal.containerEl.ownerDocument !== owner.document) { modal.close(); throw new Error("The bookmark group moved to another window. Reopen it there."); } title.focus();
  }

  editDialog(path?: number[], initial?: BookmarkItem, owner?: BookmarkDialogOwner): void {
    if (this.app.core.busy || !this.app.core.isEnabled(this.id)) { throw new Error("Wait for Bookmarks to finish loading before editing it."); }
    const current = this.dialogOwner(owner);
    const existing = path ? itemAt(this.items, path) : null;
    const item = existing ?? initial ?? { type: "file", path: this.app.workspace.getActiveFile()?.path ?? "" };
    const version = this.version;
    const modal = this.createModal(existing ? "Edit bookmark" : "Add bookmark");
    const form = document.createElement("form");
    const type = document.createElement("select");
    type.dataset.bookmarkField = "type";
    for (const name of ["file", "folder", "search", "url", "graph", "group", ...(["file", "folder", "search", "url", "graph", "group"].includes(item.type) ? [] : [item.type])]) {
      type.add(new Option(name, name));
    }
    type.value = item.type;
    type.disabled = Boolean(existing) || Boolean(owner?.fixedTarget);
    const field = (name: string, title: string, value: unknown): HTMLInputElement => {
      const label = document.createElement("label");
      label.textContent = title;
      const input = document.createElement("input");
      input.dataset.bookmarkField = name;
      input.value = typeof value === "string" ? value : "";
      label.append(input);
      form.append(label);
      return input;
    };
    const typeLabel = document.createElement("label");
    typeLabel.textContent = "Target type";
    typeLabel.append(type);
    form.append(typeLabel);
    const title = field("title", "Display name", item.title);
    if (owner?.fixedTarget) { title.placeholder = this.getItemTitle(item); }
    const target = field("target", owner?.fixedTarget ? item.type === "folder" ? "Folder" : item.type === "url" ? "URL" : item.type === "search" ? "Search query" : "File" : "File/folder path, search query, or URL", item.path ?? item.query ?? item.url);
    const subpath = field("subpath", "Heading or #^block-id (files only)", item.subpath);
    if (owner?.fixedTarget) { typeLabel.hidden = true; target.readOnly = true; subpath.parentElement!.hidden = true; }
    const group = document.createElement("select");
    group.dataset.bookmarkField = "group";
    group.add(new Option("Top level", ""));
    for (const entry of this.entries().filter(entry => entry.item.type === "group")) {
      if (!path || !path.every((index, position) => entry.address[position] === index)) {
        group.add(new Option(this.getItemTitle(entry.item), entry.address.join(".")));
      }
    }
    group.value = path?.slice(0, -1).join(".") ?? owner?.group?.join(".") ?? "";
    group.disabled = Boolean(existing);
    const groupLabel = document.createElement("label");
    groupLabel.textContent = "Group";
    groupLabel.append(group);
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "mod-cta";
    save.dataset.bookmarkAction = "save";
    save.textContent = existing ? "Save bookmark" : "Add bookmark";
    const error = document.createElement("p"); error.dataset.bookmarkError = ""; error.className = "plugin-error"; error.setAttribute("role", "alert");
    const updateFields = (): void => {
      target.parentElement!.hidden = type.value === "group" || !["file", "folder", "search", "url"].includes(type.value);
      subpath.parentElement!.hidden = Boolean(owner?.fixedTarget) || type.value !== "file";
    };
    type.addEventListener("change", updateFields);
    updateFields();
    form.append(groupLabel, error, save);
    form.addEventListener("submit", event => {
      event.preventDefault();
      form.inert = true; error.textContent = ""; form.setAttribute("aria-busy", "true");
      this.mutate(items => {
        const next: BookmarkItem = path ? itemAt(items, path) : { type: owner?.fixedTarget ? item.type : type.value, ctime: Date.now() };
        const value = owner?.fixedTarget ? String(item.path ?? item.query ?? item.url ?? "") : target.value.trim();
        if (next.type === "file" || next.type === "folder") {
          const relative = value === existing?.path ? value : value.replaceAll("\\", "/");
          const entry = this.app.vault.getAbstractFileByPath(relative);
          if ((!existing || relative !== existing.path) && !(next.type === "folder" ? entry instanceof TFolder : entry instanceof TFile)) {
            throw new Error("Select an existing vault " + next.type + ": " + relative);
          }
          next.path = relative;
          if (next.type === "file") {
            const section = (owner?.fixedTarget ? String(item.subpath ?? "") : subpath.value).trim();
            if (section) { next.subpath = section.startsWith("#") ? section : "#" + section; }
            else { delete next.subpath; }
          }
        } else if (next.type === "search") {
          if (!value) { throw new Error("Enter a search query."); }
          next.query = value;
        } else if (next.type === "url") {
          const url = new URL(value);
          if (!["http:", "https:", "mailto:"].includes(url.protocol)) { throw new Error("Use an HTTP, HTTPS, or mailto URL."); }
          next.url = url.href;
        } else if (next.type === "graph" && !path) {
          const graph = this.app.core.getEnabledPluginById("graph");
          if (!(graph instanceof Graphs)) { throw new Error("Enable Graph view before adding a graph bookmark."); }
          next.options = readGraphOptions(initial?.type === "graph" ? initial.options : graph.options);
        } else if (next.type === "group") {
          next.items ??= [];
        }
        if (title.value.trim() || next.type === "group") { next.title = title.value.trim() || "Untitled group"; }
        else { delete next.title; }
        if (!path) { children(items, address(group.value)).push(next); }
      }, version, () => this.modal === modal && modal.containerEl.isConnected && current()).then(() => modal.close(), failure => {
        if (this.modal !== modal || !modal.containerEl.isConnected) { return; }
        form.inert = false; form.setAttribute("aria-busy", "false"); error.textContent = failure instanceof Error ? failure.message : String(failure);
      });
    });
    modal.contentEl.append(form);
    modal.open(owner?.document);
    if (owner && modal.containerEl.ownerDocument !== owner.document) { modal.close(); throw new Error("The bookmark control moved to another window. Reopen it there."); }
    (owner?.fixedTarget || item.type === "group" || item.type === "graph" ? title : target).focus();
  }
}

export class BookmarksView extends ItemView {
  override icon = "bookmark";
  private filter = "";
  private readonly tree = document.createElement("div");
  private readonly status = document.createElement("p");
  private shownRenameWarning = "";
  private readonly sourceRoot: string | null;
  private collapsed = new Set<string>();
  private readonly filteredCollapsed = new Set<string>();
  private focusAddress = "";
  private focusedItem: BookmarkItem | null = null;
  private focusedCreationTime: number | null = null;
  private restoreTreeFocus = false;
  private linkDrag: (() => void) | null = null;
  private context: Menu | null = null;
  private menuIntent: object = {};
  private stopRename: ((commit: boolean, focus?: boolean) => void) | null = null;
  private readonly writeActions: HTMLButtonElement[] = [];
  private readonly selection = new BookmarkTreeSelection();
  private treeDrag: BookmarkTreeDrag | null = null;
  private clipboard: BookmarkClipboard | null = null;
  private expandForDrop: ((path: BookmarkPath) => void) | null = null;
  private readonly hoverParent: HoverParent = { hoverPopover: null };

  constructor(leaf: WorkspaceLeaf, private readonly bookmarks: Bookmarks) {
    super(leaf); this.sourceRoot = this.app.vault.rootPath; this.contentEl.dataset.bookmarkPane = leaf.id;
    this.register(() => this.hoverParent.hoverPopover?.unloadAndWait());
  }
  getViewType(): string { return "bookmarks"; }
  getDisplayText(): string { return "Bookmarks"; }
  override getState(): Record<string, unknown> { return { ...super.getState(), filter: this.filter, collapsedGroups: [...this.collapsed] }; }
  override async setState(value: unknown, result: ViewStateResult): Promise<void> {
    const state = copyViewData(value);
    if (state.filter != null && typeof state.filter !== "string") { throw new Error("A saved bookmark filter must be text."); }
    const collapsed = state.collapsedGroups === undefined ? [] : state.collapsedGroups;
    if (!Array.isArray(collapsed) || collapsed.length > 4096 || collapsed.some(key => typeof key !== "string" || key.length > 8192)) {
      throw new Error("Saved bookmark folds must contain at most 4,096 text group keys of at most 8,192 characters.");
    }
    await super.setState(state, result);
    this.retireMenus(); this.stopRename?.(false); this.treeDrag?.invalidate(); this.selection.clear();
    this.filter = typeof state.filter === "string" ? state.filter : "";
    this.collapsed = new Set(collapsed);
    this.filteredCollapsed.clear();
    const input = this.contentEl.querySelector<HTMLInputElement>("[data-bookmark-filter]");
    if (input) { input.value = this.filter; }
    this.render();
  }

  protected override async onOpen(): Promise<void> {
    this.contentEl.classList.add("bookmarks-pane", "core-organizer");
    const add = (group: boolean): void => { const owner = this.captureOwner(); if (owner) { this.addBookmark(owner, group); } };
    this.writeActions.push(this.addAction("bookmark-plus", "Add bookmark", () => add(false)) as HTMLButtonElement,
      this.addAction("folder-plus", "Add bookmark group", () => add(true)) as HTMLButtonElement);
    this.addAction("collapse", "Collapse all bookmark groups", () => this.act(() => this.foldAll(true)));
    this.tree.setAttribute("role", "tree");
    this.tree.setAttribute("aria-label", "Bookmarks");
    this.tree.setAttribute("aria-multiselectable", "true");
    this.tree.tabIndex = 0;
    this.registerDomEvent(this.tree, "focusin", event => {
      const row = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-bookmark-address]") : null;
      if (row) {
        this.focusAddress = row.dataset.bookmarkAddress!;
        this.focusedItem = itemAt(this.bookmarks.items, address(this.focusAddress));
        const time = this.focusedItem.ctime;
        this.focusedCreationTime = typeof time === "number" && Number.isSafeInteger(time) && time >= 0
          && this.bookmarks.entries().filter(entry => entry.item.ctime === time).length === 1 ? time : null;
        this.roving();
      }
    });
    this.registerDomEvent(this.tree, "keydown", event => { if (event instanceof KeyboardEvent) { this.key(event); } });
    this.clipboard = new BookmarkClipboard({ view: this, host: this.bookmarks,
      available: () => this.interactive() && !this.stopRename,
      selection: () => {
        const entries = this.bookmarks.entries(), selected = this.selection.insertion(entries.map(entry => entry.item));
        const focus = entries.find(entry => entry.item === this.focusedItem), revision = this.selection.revision, focused = this.focusedItem;
        return { paths: (selected.length ? selected.map(item => entries.find(entry => entry.item === item)!.address) : focus ? [focus.address] : []),
          focused: focus?.address ?? null, current: () => this.selection.revision === revision && this.focusedItem === focused };
      },
      committed: () => { this.status.textContent = ""; }, error: message => { this.status.textContent = message; } });
    this.registerDomEvent(this.tree, "copy", event => this.clipboard?.copy(event as ClipboardEvent));
    this.registerDomEvent(this.tree, "cut", event => this.clipboard?.copy(event as ClipboardEvent, true));
    this.registerDomEvent(this.tree, "paste", event => this.clipboard?.paste(event as ClipboardEvent));
    this.register(() => { this.clipboard?.dispose(); this.clipboard = null; });
    this.registerDomEvent(this.tree, "pointerdown", event => { if (event instanceof MouseEvent && event.button === 2) { event.stopPropagation(); } });
    this.registerDomEvent(this.tree, "contextmenu", event => {
      if (!(event instanceof MouseEvent) || event.defaultPrevented) { return; }
      const row = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-bookmark-address]") : null;
      this.showContext(event, row && this.tree.contains(row) ? row : null);
    });
    this.installTreeDrag();
    this.registerDomEvent(this.tree, "dragstart", event => {
      const transfer = (event as DragEvent).dataTransfer, row = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-bookmark-address]") : null;
      this.linkDrag?.(); this.linkDrag = null;
      if (!transfer || !row || !this.tree.contains(row) || !this.interactive() || this.app.vault.readOnly || this.stopRename) { event.preventDefault(); return; }
      const item = itemAt(this.bookmarks.items, address(row.dataset.bookmarkAddress!)), all = this.bookmarks.entries();
      const selected = this.selection.drag(all.map(entry => entry.item), item), epoch = this.selection.revision;
      const entries = all.filter(entry => selected.includes(entry.item)), version = this.bookmarks.version, revision = this.bookmarks.revision;
      this.paintSelection();
      if (!this.treeDrag?.begin(transfer, row, entries.map(entry => entry.address), () => this.selection.revision === epoch)) { event.preventDefault(); return; }
      const snapshots = entries.map(entry => ({ ...entry, json: JSON.stringify(entry.item) }));
      const items: PropertyNoteDragItem[] = [];
      for (const { item } of entries) {
        const file = item.type === "file" && typeof item.path === "string" ? this.app.vault.getFileByPath(item.path) : null;
        if (file instanceof TFile) { items.push({ file, subpath: typeof item.subpath === "string" ? item.subpath : "", alias: typeof item.title === "string" ? item.title : undefined }); }
        else if (item.type === "url" && typeof item.url === "string") { items.push({ url: item.url }); }
      }
      if (items.length !== entries.length) { return; }
      const owned = capturePropertyNoteDragOwner(this, "bookmarks");
      const sameItem = (): boolean => { try { return this.selection.revision === epoch && this.bookmarks.version === version && this.bookmarks.revision === revision
        && snapshots.every(entry => itemAt(this.bookmarks.items, entry.address) === entry.item && JSON.stringify(entry.item) === entry.json); } catch { return false; } };
      this.linkDrag = beginPropertyNoteDrag(this.app, transfer, items, { source: row,
        current: () => this.interactive() && this.tree.contains(row) && sameItem(), leaseCurrent: () => owned() && sameItem(),
        onRetire: () => { row.classList.remove("is-dragging"); this.linkDrag = null; },
      });
      if (this.linkDrag) { row.classList.add("is-dragging"); }
    });
    this.registerDomEvent(this.tree, "dragend", () => { this.treeDrag?.end(); this.linkDrag?.(); this.linkDrag = null; });
    this.registerDomEvent(this.tree, "click", event => { if (event.target === this.tree) { this.selection.clear(); this.paintSelection(); } });
    this.register(() => { this.retireMenus(); this.stopRename?.(false); this.treeDrag?.dispose(); this.linkDrag?.(); this.linkDrag = null; });
    const input = document.createElement("input");
    input.type = "search";
    input.placeholder = "Filter bookmarks";
    input.setAttribute("aria-label", "Filter bookmarks");
    input.dataset.bookmarkFilter = "";
    input.value = this.filter;
    input.addEventListener("input", () => {
      if (!this.interactive()) { return; }
      this.retireMenus(); this.stopRename?.(false); this.treeDrag?.invalidate(); this.selection.clear();
      this.filter = input.value;
      this.filteredCollapsed.clear();
      this.leaf.workspace.layoutChanged();
      this.render();
    });
    this.status.className = "plugin-error bookmark-status"; this.status.dataset.bookmarkViewError = ""; this.status.setAttribute("role", "alert");
    this.contentEl.append(input, this.status, this.tree);
    this.registerEvent(this.bookmarks.on("items-acknowledged", mapping => {
      if (!(mapping instanceof Map)) { return; }
      this.selection.remap(mapping);
      if (this.focusedItem) { this.focusedItem = mapping.get(this.focusedItem) ?? null; if (!this.focusedItem) { this.focusedCreationTime = null; } }
    }));
    this.registerEvent(this.bookmarks.on("changed", () => this.render()));
    this.render();
  }

  override onPaneMenu(menu: Menu, source: string): void {
    super.onPaneMenu(menu, source);
    const owner = this.captureOwner(); if (!owner) { return; }
    menu.dom.dataset.bookmarkPaneMenu = this.leaf.id;
    populateBookmarkContextMenu(menu, this.bookmarks, owner, this.menuActions());
    menu.addItem(row => row.setTitle("Reload bookmarks from disk").setIcon("refresh-cw").setSection("view").setDisabled(this.bookmarks.busy || this.app.core.busy)
      .onClick(() => {
        if (!owner.current() || this.bookmarks.busy || this.app.core.busy) { throw new Error("This bookmark pane changed. Reopen its menu."); }
        return this.app.core.run(() => this.bookmarks.reload());
      }));
  }

  override onWindowMoved(_document: Document): void { this.retireMenus(); this.stopRename?.(false); this.treeDrag?.dispose(); this.installTreeDrag(); this.render(); }
  protected override async onClose(): Promise<void> { this.clipboard?.dispose(); this.retireMenus(); this.stopRename?.(false); this.treeDrag?.invalidate(); await this.hoverParent.hoverPopover?.unloadAndWait(); }

  private retireHover(): void {
    const preview = this.hoverParent.hoverPopover;
    if (preview) { this.trackOperation(preview.unloadAndWait()).catch(reportError); }
  }

  private installTreeDrag(): void {
    this.treeDrag = new BookmarkTreeDrag({ view: this, host: this.bookmarks, tree: this.tree, available: () => this.interactive() && !this.stopRename,
      expand: path => this.expandForDrop?.(path), error: message => { this.status.textContent = message; },
      committed: () => { this.paintSelection(); this.status.textContent = ""; } });
  }

  private retireMenus(): void { this.menuIntent = {}; this.context?.hide(); this.context = null; }
  private captureOwner(path?: readonly number[]): BookmarkContextOwner | null {
    const intent = this.menuIntent;
    return captureBookmarkContextOwner(this, this.bookmarks, () => this.menuIntent === intent, path);
  }
  private captureSelectionOwner(row: HTMLElement): BookmarkContextOwner | null {
    const owner = this.captureOwner(address(row.dataset.bookmarkAddress!)); if (!owner) { return null; }
    const all = this.bookmarks.entries(), selected = this.selection.insertion(all.map(entry => entry.item));
    if (!owner.item || !selected.includes(owner.item) || selected.length < 2) { return owner; }
    const epoch = this.selection.revision, captures = selected.map(item => { const entry = all.find(entry => entry.item === item)!; return { path: [...entry.address], item, json: JSON.stringify(item) }; });
    let retired = false;
    const current = (): boolean => {
      if (retired) { return false; }
      const same = owner.current() && this.selection.revision === epoch && captures.every(entry => {
        try { return itemAt(this.bookmarks.items, entry.path) === entry.item && JSON.stringify(entry.item) === entry.json; } catch { return false; }
      }); if (!same) { retired = true; } return same;
    };
    return { ...owner, current, selection: captures.map(({ path, item }) => ({ path, item })) };
  }
  private menuActions() {
    return { rename: (owner: BookmarkContextOwner) => this.startRename(owner), add: (owner: BookmarkContextOwner, group: boolean) => this.addBookmark(owner, group),
      foldAll: (collapse: boolean) => this.foldAll(collapse) };
  }
  private addBookmark(owner: BookmarkContextOwner, group: boolean): void {
    if (!owner.current() || this.app.vault.readOnly || this.app.core.busy || this.bookmarks.busy) { throw new Error("This bookmark pane changed or is read-only. Reopen its controls."); }
    this.bookmarks.editDialog(undefined, group ? { type: "group", title: "" } : undefined,
      { current: owner.current, document: owner.document, group: owner.item?.type === "group" ? owner.path : undefined });
  }
  private showContext(event: MouseEvent | KeyboardEvent, row: HTMLElement | null): void {
    if (!this.interactive() || row && !this.tree.contains(row)) { return; }
    this.stopRename?.(false);
    const owner = row ? this.captureSelectionOwner(row) : this.captureOwner(); if (!owner) { return; }
    event.preventDefault(); event.stopPropagation();
    this.context?.hide(); row?.focus();
    const menu = this.context = event instanceof MouseEvent ? Menu.forEvent(event) : new Menu();
    // Keep pointer presses in the menu's document portal, outside the leaf activation/resize path.
    menu.setParentElement(owner.document.body); menu.dom.dataset.bookmarkContextMenu = row?.dataset.bookmarkAddress ?? "root";
    populateBookmarkContextMenu(menu, this.bookmarks, owner, this.menuActions());
    if (event instanceof MouseEvent) { menu.showAtMouseEvent(event); }
    else { const box = (row ?? this.tree).getBoundingClientRect(); menu.showAtPosition({ x: box.left, y: box.bottom }, owner.document); }
  }
  private startRename(owner: BookmarkContextOwner): void {
    if (!owner.path || !owner.item || !owner.current() || this.app.vault.readOnly || this.app.core.busy || this.bookmarks.busy) { throw new Error("This bookmark cannot be renamed now. Reopen its controls."); }
    const row = this.rows().find(row => row.dataset.bookmarkAddress === owner.path!.join(".")), title = row?.querySelector<HTMLElement>("[data-bookmark-title]");
    if (!row || !title) { throw new Error("The bookmark row changed. Reopen its controls."); }
    this.stopRename?.(false);
    const document = owner.document, original = title.textContent ?? "", version = this.bookmarks.version, events = new AbortController();
    this.status.textContent = "";
    row.classList.add("is-being-renamed"); title.contentEditable = "plaintext-only"; title.setAttribute("role", "textbox"); title.setAttribute("aria-label", "Bookmark name");
    let active = true;
    const finish = (commit: boolean, focus = false): void => {
      if (!active) { return; } active = false;
      const value = title.textContent?.trim() ?? "";
      events.abort(); title.removeAttribute("contenteditable"); title.removeAttribute("role"); title.removeAttribute("aria-label"); row.classList.remove("is-being-renamed"); this.stopRename = null;
      title.textContent = original;
      if (focus && row.isConnected) { row.focus(); }
      if (commit && value) {
        this.app.core.run(() => this.bookmarks.rename(owner.path!, value, version, owner.current)).catch(error => {
          if (this.isLoaded && this.containerEl.isConnected) { this.status.textContent = error instanceof Error ? error.message : String(error); }
        });
      }
    };
    this.stopRename = finish;
    title.addEventListener("blur", () => finish(true), { signal: events.signal });
    title.addEventListener("keydown", event => {
      event.stopPropagation();
      if (event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey) { return; }
      if (event.key === "Enter" || event.key === "Escape") { event.preventDefault(); finish(event.key === "Enter", true); }
    }, { signal: events.signal });
    title.focus(); const range = document.createRange(); range.selectNodeContents(title); const selection = document.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
  }

  private interactive(): boolean {
    return this.isLoaded && this.sourceRoot === this.app.vault.rootPath && !this.app.changingVault
      && this.leaf.view === this && this.containerEl.isConnected && this.app.core.isEnabled("bookmarks")
      && this.bookmarks.isSourceCurrent()
      && !this.bookmarks.busy && !this.app.core.busy && !this.app.workspace.isChangingFiles && !this.app.workspace.isChangingLayout;
  }
  private act(callback: () => unknown, version = this.bookmarks.version): void {
    if (!this.interactive()) { return; }
    this.app.core.run(() => {
      if (!this.interactive()) { return; }
      if (version !== this.bookmarks.version) { throw new Error("Bookmarks changed while this control was open. Use the current item instead."); }
      return callback();
    }).catch(reportError);
  }
  private rows(): HTMLElement[] { return [...this.tree.querySelectorAll<HTMLElement>("[data-bookmark-address]")]; }
  private visibleEntries(): { item: BookmarkItem; address: number[] }[] {
    return this.rows().map(row => { const at = address(row.dataset.bookmarkAddress!); return { item: itemAt(this.bookmarks.items, at), address: at }; });
  }
  private paintSelection(): void {
    for (const row of this.rows()) { const selected = this.selection.has(itemAt(this.bookmarks.items, address(row.dataset.bookmarkAddress!)));
      row.classList.toggle("is-selected", selected); row.setAttribute("aria-selected", String(selected)); }
  }
  private syncFocus(entries: readonly { item: BookmarkItem; address: readonly number[] }[]): void {
    let entry = entries.find(entry => entry.item === this.focusedItem);
    if (!entry && this.focusedCreationTime !== null) {
      const matches = entries.filter(entry => entry.item.ctime === this.focusedCreationTime);
      if (matches.length === 1) { entry = matches[0]; }
    }
    this.focusedItem = entry?.item ?? null;
    this.focusAddress = entry?.address.join(".") ?? "";
    if (!entry) { this.focusedCreationTime = null; }
  }
  private roving(): void {
    const rows = this.rows(), selected = rows.find(row => row.dataset.bookmarkAddress === this.focusAddress) ?? rows[0];
    this.tree.tabIndex = rows.length ? -1 : 0;
    rows.forEach(row => { row.tabIndex = row === selected ? 0 : -1; });
  }
  private toggle(key: string): void {
    this.retireMenus(); this.stopRename?.(false); this.treeDrag?.invalidate();
    const collapsed = this.filter.trim() ? this.filteredCollapsed : this.collapsed;
    if (!collapsed.has(key) && (collapsed.size >= 4096 || key.length > 8192)) { throw new Error("Expand a group before storing more bookmark folds."); }
    collapsed.has(key) ? collapsed.delete(key) : collapsed.add(key);
    this.leaf.workspace.layoutChanged();
    this.render();
  }
  private foldAll(collapse: boolean): void {
    this.retireMenus(); this.stopRename?.(false); this.treeDrag?.invalidate();
    const keys = collapse ? [...bookmarkGroupKeys(this.bookmarks.items).values()] : [];
    if (keys.length > 4096 || keys.some(key => key.length > 8192)) { throw new Error("Collapse all exceeds the saved bookmark fold limits."); }
    const target = this.filter.trim() ? this.filteredCollapsed : this.collapsed;
    target.clear(); keys.forEach(key => target.add(key));
    this.leaf.workspace.layoutChanged(); this.render();
  }
  private key(event: KeyboardEvent): void {
    if (!this.interactive() || event.defaultPrevented || event.isComposing || event.keyCode === 229 || !(event.target instanceof HTMLElement)
      || event.altKey && !(Keymap.isModifier(event, "Mod") && (event.key === "Enter" || event.key === " "))) { return; }
    if ((event.target === this.tree || event.target.matches("[data-bookmark-address]")) && (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) {
      this.showContext(event, event.target === this.tree ? null : event.target); return;
    }
    if (event.target === this.tree && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      (event.key === "ArrowUp" || event.key === "End" ? this.rows().at(-1) : this.rows()[0])?.focus();
      return;
    }
    if (!event.target.matches("[data-bookmark-address]")) { return; }
    const row = event.target, rows = this.rows(), index = rows.indexOf(row), path = row.dataset.bookmarkAddress!, group = row.dataset.bookmarkGroup;
    const folded = row.getAttribute("aria-expanded") === "false";
    let target: HTMLElement | undefined;
    if (event.key === "ArrowDown") { target = rows[index + 1]; }
    else if (event.key === "ArrowUp") { target = rows[index - 1]; }
    else if (event.key === "Home") { target = rows[0]; }
    else if (event.key === "End") { target = rows.at(-1); }
    else if (event.key === "ArrowRight" && group) {
      if (folded) { this.act(() => this.toggle(group)); } else { target = rows[index + 1]?.dataset.bookmarkAddress?.startsWith(path + ".") ? rows[index + 1] : undefined; }
    } else if (event.key === "ArrowLeft") {
      if (group && !folded) { this.act(() => this.toggle(group)); }
      else { target = rows.find(row => row.dataset.bookmarkAddress === path.split(".").slice(0, -1).join(".")); }
    } else if (event.key === "Enter" || event.key === " ") {
      const owner = this.captureOwner(address(path));
      if (owner) { this.act(() => group ? this.toggle(group) : this.bookmarks.openBookmark(owner.item!, Keymap.isModEvent(event), owner)); }
    } else if (event.key === "F2" || event.key === "Delete") {
      const owner = event.key === "F2" ? this.captureOwner(address(path)) : this.captureSelectionOwner(row);
      if (owner && !this.app.vault.readOnly) { this.act(() => event.key === "F2" ? this.startRename(owner) : owner.selection ? this.bookmarks.removeManyDialog(owner.selection.map(entry => entry.path), owner) : this.bookmarks.removeDialog(owner.path!, owner)); }
    }
    else { return; }
    event.preventDefault();
    if (target && event.shiftKey && !event.ctrlKey && !event.metaKey && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      this.selection.extend(itemAt(this.bookmarks.items, address(path)), itemAt(this.bookmarks.items, address(target.dataset.bookmarkAddress!))); this.paintSelection();
    }
    target?.focus();
  }
  override focus(): void { (this.rows().find(row => row.dataset.bookmarkAddress === this.focusAddress) ?? this.rows()[0] ?? this.tree).focus(); }

  private render(): void {
    const document = this.containerEl.ownerDocument;
    const hadFocus = this.tree.contains(document.activeElement);
    this.retireHover();
    this.treeDrag?.rendered(); this.expandForDrop = null;
    this.stopRename?.(false);
    this.restoreTreeFocus ||= hadFocus;
    this.contentEl.inert = this.bookmarks.busy;
    if (this.bookmarks.renameWarning || this.shownRenameWarning) {
      this.status.textContent = this.bookmarks.renameWarning; this.shownRenameWarning = this.bookmarks.renameWarning;
    }
    for (const action of this.writeActions) { action.disabled = this.app.vault.readOnly || !this.interactive(); }
    this.tree.replaceChildren();
    const query = this.filter.trim().toLocaleLowerCase();
    const entries = this.bookmarks.entries();
    this.syncFocus(entries);
    const keys = bookmarkGroupKeys(this.bookmarks.items);
    const folded = query ? this.filteredCollapsed : this.collapsed;
    const visible = (item: BookmarkItem): boolean => !query || this.bookmarks.getItemTitle(item).toLocaleLowerCase().includes(query) || item.type === "group" && Boolean(item.items?.some(visible));
    const append = (items: BookmarkItem[], parent: HTMLElement, path: number[]): void => {
      const list = document.createElement("ul");
      list.className = "bookmark-list";
      list.setAttribute("role", "group");
      for (let index = 0; index < items.length; index++) {
        const item = items[index];
        if (!visible(item)) { continue; }
        const current = [...path, index];
        const li = document.createElement("li");
        const row = document.createElement("div");
        row.className = "bookmark-row";
        row.dataset.bookmarkAddress = current.join(".");
        row.dataset.bookmarkType = item.type;
        if (!this.app.vault.readOnly) { row.draggable = true; if (item.type === "file" || item.type === "url") { row.dataset.propertyNoteDragSource = "bookmark"; } }
        row.setAttribute("role", "treeitem");
        row.setAttribute("aria-level", String(current.length));
        row.setAttribute("aria-label", this.bookmarks.getItemTitle(item));
        if (typeof item.path === "string") { row.dataset.bookmarkTarget = item.path + (typeof item.subpath === "string" ? item.subpath : ""); }
        if (item.type === "group") {
          const key = keys.get(current.join("."))!;
          row.dataset.bookmarkGroup = key;
          row.setAttribute("aria-expanded", String(!folded.has(key)));
          const fold = document.createElement("button"); fold.type = "button"; fold.tabIndex = -1; fold.dataset.bookmarkAction = "fold";
          fold.title = "Toggle bookmark group: " + this.bookmarks.getItemTitle(item); fold.setAttribute("aria-label", fold.title);
          fold.addEventListener("click", event => { event.stopPropagation(); if (this.tree.contains(fold)) { const owner = this.captureOwner(current); if (owner) { this.act(() => { if (owner.current()) { this.toggle(key); } }); } } });
          fold.className = "clickable-icon bookmark-fold";
          fold.replaceChildren(icon(folded.has(key) ? "chevron-right" : "chevron-down"));
          row.append(fold);
        } else {
          const glyph = item.type === "file" ? String(item.path).endsWith(".canvas") ? "layout-dashboard" : String(item.subpath ?? "").startsWith("#^") ? "toy-brick" : item.subpath ? "heading" : "file"
            : item.type === "folder" ? "folder" : item.type === "search" ? "search" : item.type === "graph" ? "git-fork" : item.type === "url" ? "globe-2" : "bookmark";
          const symbol = document.createElement("span"); symbol.className = "bookmark-icon"; symbol.setAttribute("aria-hidden", "true"); symbol.append(icon(glyph)); row.append(symbol);
        }
        const title = document.createElement("span"); title.className = "bookmark-target"; title.dataset.bookmarkTitle = ""; title.textContent = this.bookmarks.getItemTitle(item); title.title = title.textContent;
        if (item.type !== "group") { title.dataset.bookmarkAction = "open"; }
        row.append(title);
        const open = (event: MouseEvent): void => {
          if (event.defaultPrevented || !this.interactive() || !this.tree.contains(row) || this.stopRename || event.target instanceof Element && event.target.closest(".menu")) { return; }
          const owner = this.captureOwner(current); if (!owner || owner.item !== item) { return; }
          const consumed = this.selection.click(this.visibleEntries().map(entry => entry.item), item, { alt: event.altKey, shift: event.shiftKey, mod: Keymap.isModifier(event, "Mod") }, this.bookmarks.entries().map(entry => entry.item));
          this.paintSelection(); if (consumed) { event.preventDefault(); row.focus(); return; }
          if (item.type === "group" && event.button !== 0) { return; }
          event.preventDefault(); row.focus();
          this.act(() => { if (!owner.current()) { throw new Error("This bookmark changed. Use its current row."); } return item.type === "group" ? this.toggle(keys.get(current.join("."))!) : this.bookmarks.openBookmark(item, Keymap.isModEvent(event), owner); });
        };
        row.addEventListener("click", event => { if (event.button === 0) { open(event); } });
        row.addEventListener("auxclick", event => { if (event.button === 1) { open(event); } });
        row.addEventListener("mouseover", event => {
          if (event.defaultPrevented || !this.interactive() || this.stopRename || !this.tree.contains(row) || item.type !== "file"
            || event.relatedTarget instanceof Node && row.contains(event.relatedTarget)) { return; }
          const owner = this.captureOwner(current), file = typeof item.path === "string" ? this.app.vault.getFileByPath(item.path) : null;
          if (!owner || owner.item !== item || !(file instanceof TFile) || file.vault !== this.app.vault || item.subpath !== undefined && typeof item.subpath !== "string") { return; }
          this.app.workspace.trigger("hover-link", { event, source: "bookmarks", hoverParent: this.hoverParent, targetEl: row,
            linktext: file.path + (typeof item.subpath === "string" ? item.subpath : ""), sourcePath: "" });
        });
        li.append(row);
        if (item.type === "group" && item.items && !folded.has(keys.get(current.join("."))!)) { append(item.items, li, current); }
        list.append(li);
      }
      parent.append(list);
    };
    append(this.bookmarks.items, this.tree, []);
    const renderedVersion = this.bookmarks.version, renderedRevision = this.bookmarks.revision;
    this.expandForDrop = path => {
      if (!this.interactive() || renderedVersion !== this.bookmarks.version || renderedRevision !== this.bookmarks.revision) { return; }
      const row = this.rows().find(row => row.dataset.bookmarkAddress === path.join(".")), key = keys.get(path.join("."));
      if (!row?.parentElement || !key || row.getAttribute("aria-expanded") !== "false") { return; }
      const item = itemAt(this.bookmarks.items, path); if (item.type !== "group") { return; }
      folded.delete(key); row.setAttribute("aria-expanded", "true"); row.querySelector(".bookmark-fold")?.replaceChildren(icon("chevron-down"));
      append(item.items ?? [], row.parentElement, [...path]); this.roving(); this.paintSelection(); this.leaf.workspace.layoutChanged();
    };
    this.selection.reconcile(entries.map(entry => entry.item)); this.paintSelection();
    if (!this.tree.querySelector("li")) {
      const empty = document.createElement("p");
      empty.className = "empty-outline";
      empty.textContent = query ? "No matching bookmarks." : "Use Add bookmark to save a file, folder, heading, block, graph, search, or URL.";
      this.tree.append(empty);
    }
    this.roving();
    if (!this.bookmarks.busy) {
      if (hadFocus || this.restoreTreeFocus && document.activeElement === document.body) {
        const focused = this.rows().find(row => row.dataset.bookmarkAddress === this.focusAddress);
        (focused ?? this.tree).focus();
      }
      this.restoreTreeFocus = false;
    }
  }
}
