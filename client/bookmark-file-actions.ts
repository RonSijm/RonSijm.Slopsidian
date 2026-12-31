import type { App } from "./app";
import type { BookmarkItem } from "./bookmarks";
import type { CorePluginInstance } from "./core-plugins";
import { reportError } from "./dom";
import type { Events } from "./events";
import { iconButton } from "./icons";
import { Menu } from "./menu";
import { TAbstractFile, TFile, TFolder } from "./vault";
import { FileView } from "./views";
import type { View } from "./views";
import type { WorkspaceLeaf } from "./workspace";

export interface BookmarkDialogOwner { current(): boolean; document: Document; fixedTarget?: boolean; group?: readonly number[] }
export interface FileBookmarkLocation { item: BookmarkItem; address: number[] }
export interface BookmarkFileActions extends Events, CorePluginInstance {
  readonly app: App;
  readonly revision: number;
  readonly version: string | null;
  readonly busy: boolean;
  findFileBookmark(file: TAbstractFile): FileBookmarkLocation | null;
  editDialog(path?: number[], initial?: BookmarkItem, owner?: BookmarkDialogOwner): void;
}

/** A selected Explorer target may differ from the file currently open in its owning leaf. */
export function captureBookmarkFile(host: BookmarkFileActions, file: TAbstractFile, leaf?: WorkspaceLeaf, requireVisible = true): (() => boolean) | null {
  const { app } = host, workspace = app.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const path = file.path, parent = file.parent, revision = host.revision, version = host.version;
  const provider = app.core.getEnabledPluginById("bookmarks"), view = leaf?.view, paneParent = leaf?.parent, tree = leaf?.getRoot(), document = view?.containerEl.ownerDocument;
  const viewFile = (view as View & { file?: unknown } | undefined)?.file;
  if (!root || provider !== host || !(file instanceof TFile || file instanceof TFolder) || file instanceof TFolder && file.isRoot()) { return null; }
  const current = (): boolean => app.workspace === workspace && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
    && host.revision === revision && host.version === version && app.core.isEnabled("bookmarks") && app.core.getEnabledPluginById("bookmarks") === provider
    && !app.changingVault && !workspace.isChangingLayout && !workspace.isChangingFiles && file.vault === vault && file.path === path && file.parent === parent && vault.getAbstractFileByPath(path) === file
    && (!leaf || leaf.workspace === workspace && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === paneParent && leaf.getRoot() === tree
      && workspace.canUseLeaf(leaf) && (!requireVisible || leaf.isVisible()) && Boolean(view?.isLoaded) && Boolean(view?.containerEl.isConnected) && view?.containerEl.ownerDocument === document && (view as View & { file?: unknown }).file === viewFile);
  return current() ? current : null;
}

/** App-lifetime core contributions, with no publication of hidden pane hooks. */
export function registerBookmarkFileActions(host: BookmarkFileActions): () => void {
  const { app } = host, workspace = app.workspace, headers = new Map<View, { leaf: WorkspaceLeaf; file: TFile; button: HTMLButtonElement; current(): boolean; pressed: (() => boolean) | null; dispose(): void }>();
  let alive = true;
  const writable = (): boolean => alive && !app.vault.readOnly && !app.changingVault && !app.core.busy && !host.busy && !workspace.isChangingFiles && !workspace.isChangingLayout;
  const open = (file: TAbstractFile, current: () => boolean, document: Document): void => {
    if (!alive || !writable() || !current() || !document.defaultView || document.defaultView.closed) { throw new Error("This bookmark target or provider changed. Reopen its controls."); }
    const found = host.findFileBookmark(file);
    host.editDialog(found?.address, found ? undefined : { type: file instanceof TFolder ? "folder" : "file", path: file.path }, { current: () => alive && current(), document, fixedTarget: true });
  };
  const fileMenu = workspace.on("file-menu", (value: unknown, target: unknown, _source: unknown, candidate: unknown) => {
    if (!alive || !(value instanceof Menu) || !(target instanceof TFile || target instanceof TFolder)) { return; }
    const leaf = candidate == null ? undefined : candidate as WorkspaceLeaf;
    if (leaf && (typeof leaf !== "object" || typeof leaf.getRoot !== "function")) { return; }
    const current = captureBookmarkFile(host, target, leaf); if (!current) { return; }
    const found = host.findFileBookmark(target);
    value.addItem(item => {
      item.setSection("action").setTitle(found ? "Edit bookmark..." : "Bookmark...").setIcon("bookmark").setDisabled(!writable()).onClick(() => open(target, current, value.dom.ownerDocument));
      item.dom.dataset.bookmarkFileAction = found ? "edit" : "add";
    });
  });
  const refresh = (): void => {
    const leaves = workspace.leaves();
    for (const [view, entry] of headers) {
      if (!alive || !leaves.includes(entry.leaf) || entry.leaf.view !== view || !entry.leaf.isVisible() || !(view instanceof FileView) || view.file !== entry.file || !view.isLoaded || !view.containerEl.isConnected) {
        entry.dispose(); headers.delete(view);
      }
    }
    if (!alive || app.workspace !== workspace) { return; }
    for (const leaf of leaves) {
      const view = leaf.view;
      if (!(view instanceof FileView) || !(view.file instanceof TFile) || !view.isLoaded || !view.containerEl.isConnected) { continue; }
      const file = view.file, current = captureBookmarkFile(host, file, leaf); if (!current) { const old = headers.get(view); if (old) { old.button.disabled = true; } continue; }
      let entry = headers.get(view);
      if (!entry) {
        const action = (): void => {
          const record = headers.get(view); if (!record) { return; }
          const owner = record.pressed ?? record.current; record.pressed = null;
          Promise.resolve().then(() => open(record.file, owner, record.button.ownerDocument)).catch(reportError);
        };
        const button = iconButton("bookmark", "Bookmark", action);
        button.classList.add("view-action", "mod-bookmark");
        button.dataset.bookmarkHeader = leaf.id;
        const controller = new AbortController();
        button.addEventListener("pointerdown", event => { event.stopPropagation(); const record = headers.get(view); if (record) { record.pressed = record.current; } }, { signal: controller.signal });
        button.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { const record = headers.get(view); if (record) { record.pressed = record.current; } } }, { signal: controller.signal });
        button.addEventListener("pointercancel", () => { const record = headers.get(view); if (record) { record.pressed = null; } }, { signal: controller.signal });
        view.actionsEl.prepend(button);
        entry = { leaf, file, button, current, pressed: null, dispose: () => { controller.abort(); button.removeEventListener("click", action); button.remove(); } };
        headers.set(view, entry);
      }
      entry.current = current;
      const bookmarked = Boolean(host.findFileBookmark(file)), label = bookmarked ? "Bookmarked" : "Bookmark";
      entry.button.classList.toggle("mod-bookmarked", bookmarked);
      entry.button.classList.toggle("mod-filled", bookmarked);
      entry.button.title = label; entry.button.setAttribute("aria-label", label); entry.button.setAttribute("aria-pressed", String(bookmarked)); entry.button.disabled = !writable();
    }
  };
  const refs = [fileMenu, host.on("changed", refresh), app.core.on("changed", refresh),
    ...["layout-ready", "layout-change", "file-open"].map(name => workspace.on(name, refresh))];
  refresh();
  return () => { alive = false; refs.forEach(ref => ref.emitter.offref(ref)); for (const entry of headers.values()) { entry.dispose(); } headers.clear(); };
}
