import type { Bookmarks, BookmarkItem } from "./bookmarks";
import { captureBookmarkFile, type FileBookmarkLocation } from "./bookmark-file-actions";
import { reportError } from "./dom";
import { GraphView } from "./graph";
import { iconButton } from "./icons";
import { Menu } from "./menu";
import { SearchView } from "./search-view";
import type { SearchResultsSource } from "./search-results-menu";
import { TFile } from "./vault";
import { FileView, type View } from "./views";
import type { WebViewerView } from "./web-viewer";
import type { WorkspaceLeaf, WorkspaceTabs } from "./workspace";
import { captureTabGroupOwner } from "./workspace-tab-group";

export interface BookmarkViewTarget {
  readonly initial: BookmarkItem;
  readonly location: FileBookmarkLocation | null;
  readonly document: Document;
  current(): boolean;
}

function webView(view: View): view is WebViewerView {
  return view.getViewType?.() === "webviewer" && typeof (view as WebViewerView).getBookmarkTarget === "function";
}

function writable(host: Bookmarks): boolean {
  const { app } = host;
  return !app.vault.readOnly && !app.changingVault && !app.core.busy && !host.busy && !app.workspace.isChangingFiles && !app.workspace.isChangingLayout;
}

/** Snapshot an offered view; lookup never queries a native guest or changes the active leaf. */
export function captureBookmarkView(host: Bookmarks, leaf: WorkspaceLeaf, requireVisible = true): BookmarkViewTarget | null {
  const { app } = host, workspace = app.workspace, vault = app.vault, core = app.core, view = leaf.view;
  const root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const parent = leaf.parent, tree = leaf.getRoot(), pinned = leaf.pinned, group = workspace.getGroup(leaf), document = view.containerEl.ownerDocument;
  const revision = host.revision, version = host.version, creator = workspace.registeredViewCreators[view.getViewType()];
  const builtinMarkdown = view instanceof FileView && view.getViewType() === "markdown" && creator === undefined;
  const mainDocument = workspace.rootSplit.containerEl.ownerDocument, window = workspace.windows.find(win => win.surface?.document === document), surface = window?.surface;
  let initial: BookmarkItem, location: FileBookmarkLocation | null = null, targetCurrent: () => boolean;
  if (view instanceof GraphView) {
    const graph = view.graphs, options = view.getOptions(), encoded = JSON.stringify(options);
    initial = { type: "graph", title: "Graph view", options };
    targetCurrent = () => core.getEnabledPluginById("graph") === graph && core.isEnabled("graph") && JSON.stringify(view.getOptions()) === encoded;
  } else if (webView(view)) {
    const target = view.getBookmarkTarget(requireVisible); if (!target) { return null; }
    initial = { type: "url", url: target.url, title: target.title };
    location = host.entries().findLast(entry => entry.item.type === "url" && entry.item.url === target.url) ?? null;
    targetCurrent = target.current;
  } else if (view instanceof SearchView) {
    const query = view.getQuery(), provider = core.getEnabledPluginById("global-search"); if (!query || !provider) { return null; }
    initial = { type: "search", query };
    targetCurrent = () => core.isEnabled("global-search") && core.getEnabledPluginById("global-search") === provider && view.getQuery() === query;
  } else if (view instanceof FileView && view.file instanceof TFile) {
    const file = view.file, current = captureBookmarkFile(host, file, leaf, requireVisible); if (!current) { return null; }
    initial = { type: "file", path: file.path }; location = host.findFileBookmark(file); targetCurrent = current;
  } else { return null; }
  const current = (): boolean => app.workspace === workspace && app.vault === vault && app.core === core && leaf.workspace === workspace
    && Boolean(root) && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
    && !app.changingVault && !workspace.isChangingLayout && !workspace.isChangingFiles && !leaf.isBusy && workspace.canUseLeaf(leaf)
    && core.isEnabled("bookmarks") && core.getEnabledPluginById("bookmarks") === host && host.revision === revision && host.version === version
    && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree && leaf.pinned === pinned && workspace.getGroup(leaf) === group
    && view.isLoaded && (!requireVisible || leaf.isVisible()) && view.containerEl.isConnected && view.containerEl.ownerDocument === document
    && (builtinMarkdown || typeof creator === "function") && workspace.registeredViewCreators[view.getViewType()] === creator && Boolean(document.defaultView) && !document.defaultView?.closed
    && (window ? workspace.windows.includes(window) && !window.closeRequested && !window.releasing && window.surface === surface && Boolean(surface && surface.document === document && !surface.isClosed()) : document === mainDocument && workspace.rootSplit.containerEl.ownerDocument === mainDocument)
    && targetCurrent();
  return current() ? { initial, location, document, current } : null;
}

function openTarget(host: Bookmarks, target: BookmarkViewTarget, remove = false): void {
  if (!writable(host) || !target.current()) { throw new Error("This bookmark view, target or provider changed. Reopen its controls."); }
  const owner = { current: target.current, document: target.document, fixedTarget: true };
  if (remove) {
    if (!target.location) { throw new Error("This view has no existing bookmark to remove."); }
    host.removeDialog(target.location.address, owner);
  } else { host.editDialog(target.location?.address, target.location ? undefined : target.initial, owner); }
}

/** Current-view commands share the same target, permission and dialog ownership as menus. */
export function bookmarkCurrentView(host: Bookmarks, checking: boolean, remove = false): boolean {
  const target = captureBookmarkView(host, host.app.workspace.activeLeaf);
  if (!target || !writable(host) || remove && !target.location) { return false; }
  if (!checking) { openTarget(host, target, remove); }
  return true;
}

export function registerBookmarkViewActions(host: Bookmarks): () => void {
  const { app } = host, workspace = app.workspace;
  const headers = new Map<View, { leaf: WorkspaceLeaf; target: BookmarkViewTarget; button: HTMLButtonElement; pressed: BookmarkViewTarget | null; dispose(): void }>();
  let alive = true;
  const menuRef = workspace.on("leaf-menu", (value: unknown, candidate: unknown) => {
    if (!alive || !(value instanceof Menu) || !candidate || typeof candidate !== "object" || !("getRoot" in candidate)) { return; }
    const leaf = candidate as WorkspaceLeaf, view = leaf.view;
    if (!(view instanceof GraphView) && !webView(view)) { return; }
    const target = captureBookmarkView(host, leaf); if (!target) { return; }
    let used = false;
    value.addItem(item => {
      item.setSection("action").setTitle(target.location ? "Edit bookmark..." : "Bookmark...").setIcon("bookmark").setDisabled(!writable(host)).onClick(() => {
        if (!alive || used) { throw new Error("This bookmark menu is no longer available."); }
        used = true; openTarget(host, target);
      });
      item.dom.dataset.bookmarkViewAction = target.location ? "edit" : "add";
    });
  });
  const searchRef = workspace.on("search:results-menu", (value: unknown, candidate: unknown) => {
    if (!alive || !(value instanceof Menu) || !candidate || typeof candidate !== "object") { return; }
    const source = candidate as SearchResultsSource;
    if (source.app !== app || typeof source.captureSearchMenuOwner !== "function" || !(candidate instanceof SearchView) && candidate !== app.core.getEnabledPluginById("global-search")) { return; }
    const owner = source.captureSearchMenuOwner(); if (!owner?.query) { return; }
    const revision = host.revision, version = host.version, provider = app.core.getEnabledPluginById("bookmarks");
    const current = (): boolean => alive && owner.current() && host.revision === revision && host.version === version && app.core.isEnabled("bookmarks") && app.core.getEnabledPluginById("bookmarks") === provider && provider === host;
    if (!current()) { return; }
    const target: BookmarkViewTarget = { initial: { type: "search", query: owner.query }, location: null, document: owner.document, current }; let used = false;
    value.addItem(item => {
      item.setSection("action").setTitle("Bookmark...").setIcon("bookmark").setDisabled(!writable(host)).onClick(() => { if (used) { throw new Error("This search bookmark menu is no longer available."); } used = true; openTarget(host, target); });
      item.dom.dataset.bookmarkSearchAction = "add";
    });
  });
  const groupRef = workspace.on("tab-group-menu", (value: unknown, candidate: unknown) => {
    if (!alive || !(value instanceof Menu) || !candidate || typeof candidate !== "object" || !workspace.leaves().some(leaf => leaf.parent === candidate)) { return; }
    const owner = captureTabGroupOwner(candidate as WorkspaceTabs); if (!owner || owner.group.workspace !== workspace) { return; }
    const targets = owner.children.map(leaf => captureBookmarkView(host, leaf, false)).filter((target): target is BookmarkViewTarget => target !== null);
    if (!targets.length) { return; }
    let used = false; const current = (): boolean => alive && owner.current() && targets.every(target => target.current());
    value.addItem(item => {
      item.setSection("action").setTitle(`Bookmark ${targets.length} tab${targets.length === 1 ? "" : "s"}...`).setIcon("bookmark").setDisabled(!writable(host)).onClick(() => {
        if (used || !writable(host) || !current()) { throw new Error("This tab group, its bookmark targets or provider changed. Reopen its menu."); }
        used = true; host.addGroupDialog(targets.map(target => target.initial), { current, document: owner.document, fixedTarget: true });
      });
      item.dom.dataset.bookmarkTabGroupAction = "add";
    });
  });
  const refresh = (): void => {
    const leaves = workspace.leaves();
    for (const [view, entry] of headers) {
      if (!alive || !leaves.includes(entry.leaf) || entry.leaf.view !== view || !entry.leaf.isVisible() || !webView(view) || !view.isLoaded || !view.containerEl.isConnected) { entry.dispose(); headers.delete(view); }
    }
    if (!alive || app.workspace !== workspace) { return; }
    for (const leaf of leaves) {
      const view = leaf.view; if (!webView(view) || !view.isLoaded || !view.containerEl.isConnected || !leaf.isVisible()) { continue; }
      const target = captureBookmarkView(host, leaf);
      let entry = headers.get(view);
      if (!target) { if (entry) { entry.button.disabled = true; } continue; }
      if (!entry) {
        const action = (): void => {
          const record = headers.get(view); if (!alive || !record) { return; }
          const captured = record.pressed ?? record.target; record.pressed = null;
          Promise.resolve().then(() => { if (!alive) { throw new Error("The bookmark provider changed."); } openTarget(host, captured); }).catch(reportError);
        };
        const button = iconButton("bookmark", "Bookmark", action), controller = new AbortController();
        button.classList.add("view-action", "mod-bookmark"); button.dataset.bookmarkViewHeader = leaf.id;
        button.addEventListener("pointerdown", event => { event.stopPropagation(); const record = headers.get(view); if (record) { record.pressed = record.target; } }, { signal: controller.signal });
        button.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { const record = headers.get(view); if (record) { record.pressed = record.target; } } }, { signal: controller.signal });
        button.addEventListener("pointercancel", () => { const record = headers.get(view); if (record) { record.pressed = null; } }, { signal: controller.signal });
        view.actionsEl.prepend(button);
        entry = { leaf, target, button, pressed: null, dispose: () => { controller.abort(); button.removeEventListener("click", action); button.remove(); } }; headers.set(view, entry);
      }
      entry.target = target;
      const bookmarked = Boolean(target.location), label = bookmarked ? "Bookmarked" : "Bookmark";
      entry.button.classList.toggle("mod-bookmarked", bookmarked); entry.button.classList.toggle("mod-filled", bookmarked);
      entry.button.title = label; entry.button.setAttribute("aria-label", label); entry.button.setAttribute("aria-pressed", String(bookmarked)); entry.button.disabled = !writable(host);
    }
  };
  const refs = [menuRef, searchRef, groupRef, host.on("changed", refresh), app.core.on("changed", refresh), ...["layout-ready", "layout-change", "file-open", "stacked-tab-visibility-change"].map(name => workspace.on(name, refresh))];
  refresh();
  return () => { alive = false; refs.forEach(ref => ref.emitter.offref(ref)); for (const entry of headers.values()) { entry.dispose(); } headers.clear(); };
}
