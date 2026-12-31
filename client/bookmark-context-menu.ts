import type { BookmarkItem, Bookmarks } from "./bookmarks";
import type { BookmarkDialogOwner } from "./bookmark-file-actions";
import { leafMenuIntent } from "./leaf-menu-intent";
import type { Menu } from "./menu";
import { TFile, TFolder } from "./vault";
import type { ItemView } from "./views";
import type { PaneType, WorkspaceLeaf } from "./workspace";

export interface BookmarkContextOwner extends BookmarkDialogOwner {
  leaf: WorkspaceLeaf;
  path?: number[];
  item?: BookmarkItem;
  selection?: readonly { path: number[]; item: BookmarkItem }[];
  beginNavigation(): void;
}

/** Pane ownership can survive its own acknowledged configuration change, but never a replacement pane. */
export function captureBookmarkPaneOwner(view: ItemView, host: Bookmarks, intent: () => boolean): BookmarkContextOwner | null {
  const { app, leaf } = view, workspace = app.workspace, vault = app.vault, core = app.core;
  const root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const owner = vault.getAdapterOwner(), configDir = vault.configDir, configuration = app.configuration, configurationOwner = configuration.getOwner();
  const parent = leaf.parent, tree = leaf.getRoot(), pinned = leaf.pinned, group = workspace.getGroup(leaf), leafIntent = leafMenuIntent(leaf);
  const document = view.containerEl.ownerDocument;
  let retired = false, navigating = false;
  const current = (): boolean => {
    if (retired) { return false; }
    const same = Boolean(root) && app.workspace === workspace && app.vault === vault && app.core === core
      && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
      && vault.getAdapterOwner() === owner && vault.configDir === configDir && app.configuration === configuration && configuration.getOwner() === configurationOwner
      && !app.changingVault && core.isEnabled("bookmarks") && core.getEnabledPluginById("bookmarks") === host
      && host.isSourceCurrent()
      && intent()
      && leaf.workspace === workspace && workspace.getLeafById(leaf.id) === leaf && workspace.canUseLeaf(leaf)
      && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree && leaf.pinned === pinned
      && workspace.getGroup(leaf) === group && leafMenuIntent(leaf) === leafIntent && (navigating || leaf.isVisible())
      && view.isLoaded && view.containerEl.isConnected && view.containerEl.ownerDocument === document
      && Boolean(document.defaultView) && !document.defaultView?.closed;
    if (!same) { retired = true; }
    return same;
  };
  return current() ? { leaf, document, current, beginNavigation() {
    if (!current()) { throw new Error("This bookmark pane changed before navigation. Reopen its controls."); }
    navigating = true;
  } } : null;
}

/** A menu cannot acquire a replacement item, provider, vault or window after it was offered. */
export function captureBookmarkContextOwner(view: ItemView, host: Bookmarks, intent: () => boolean, path?: readonly number[]): BookmarkContextOwner | null {
  const pane = captureBookmarkPaneOwner(view, host, intent); if (!pane) { return null; }
  const revision = host.revision, version = host.version, at = path ? [...path] : undefined, location = at?.join(".");
  const item = at ? host.entries().find(entry => entry.address.join(".") === location)?.item : undefined;
  if (at && !item) { return null; }
  const serialized = item ? JSON.stringify(item) : null; let retired = false;
  const current = (): boolean => {
    if (retired) { return false; }
    const same = pane.current() && host.revision === revision && host.version === version
      && (!at || host.entries().some(entry => entry.address.join(".") === location && entry.item === item && JSON.stringify(entry.item) === serialized));
    if (!same) { retired = true; } return same;
  };
  return current() ? { ...pane, current, path: at, item, beginNavigation() {
    if (!current()) { throw new Error("This bookmark pane changed before navigation. Reopen its controls."); } pane.beginNavigation();
  } } : null;
}

export interface BookmarkContextActions {
  rename(owner: BookmarkContextOwner): void;
  add(owner: BookmarkContextOwner, group: boolean): void;
  foldAll(collapse: boolean): void;
}

/** Native per-target actions plus the existing explicit ordering controls in a submenu. */
export function populateBookmarkContextMenu(menu: Menu, host: Bookmarks, owner: BookmarkContextOwner, actions: BookmarkContextActions): void {
  const { app } = host, workspace = app.workspace, { item, path } = owner;
  const run = (action: () => unknown, write = false): (() => unknown) => () => {
    if (!owner.current() || app.core.busy || host.busy || write && app.vault.readOnly) {
      throw new Error("This bookmark, pane or configuration changed. Reopen its controls.");
    }
    return action();
  };
  menu.setSourceGuard(owner.current).addSections(["open", "action", "view", "order", "danger"]);
  const add = (title: string, glyph: string, section: string, action: () => unknown, write = false, disabled = false): void => {
    menu.addItem(row => row.setTitle(title).setIcon(glyph).setSection(section).setDisabled(disabled || app.core.busy || host.busy || write && app.vault.readOnly)
      .setWarning(section === "danger").onClick(run(action, write)));
  };
  if (owner.selection && owner.selection.length > 1) {
    const selected = owner.selection.map(entry => entry.item), entries = host.openableItems(selected);
    const targets = entries.map(entry => ({ entry, file: entry.type === "file" ? app.vault.getFileByPath(String(entry.path)) : null,
      provider: entry.type === "graph" ? app.core.getEnabledPluginById("graph") : undefined }));
    const available = targets.length > 0 && targets.every(target => target.entry.type === "graph" ? Boolean(target.provider) : target.file instanceof TFile && Boolean(workspace.viewTypeForExtension(target.file.extension)));
    const open = (mode: PaneType): unknown => {
      if (!available || !targets.every(target => target.entry.type === "graph" ? app.core.getEnabledPluginById("graph") === target.provider : target.file instanceof TFile && app.vault.getFileByPath(String(target.entry.path)) === target.file)) {
        throw new Error("A selected bookmark target changed. Reopen the selection menu.");
      }
      return host.openBookmarks(entries, mode, owner);
    };
    add("Open in new tab", "file-plus", "open", () => open("tab"), false, !available);
    add("Open to the right", "separator-vertical", "open", () => open("split"), false, !available);
    if (workspace.popoutSupport().ok) { add("Open in new window", "picture-in-picture-2", "open", () => open("window"), false, !available); }
    add("Remove", "trash-2", "danger", () => host.removeManyDialog(owner.selection!.map(entry => entry.path), owner), true);
    workspace.trigger("bookmarks:bookmarks-menu", menu, selected); return;
  }
  if (!item || item.type === "group") {
    add("New bookmark", "bookmark-plus", "action", () => actions.add(owner, false), true);
    add("New bookmark group", "folder-plus", "action", () => actions.add(owner, true), true);
  }
  if (!item) {
    add("Collapse all", "chevrons-up", "view", () => actions.foldAll(true));
    add("Expand all", "chevrons-down", "view", () => actions.foldAll(false));
    return;
  }
  if (item.type === "file" || item.type === "graph" || item.type === "group") {
    const entries = item.type === "group" ? host.openableItems(item.items ?? []) : [item];
    const targets = entries.map(entry => ({ entry, file: entry.type === "file" && typeof entry.path === "string" ? app.vault.getFileByPath(entry.path) : null,
      provider: entry.type === "graph" ? app.core.getEnabledPluginById("graph") : undefined }));
    const available = targets.length > 0 && targets.every(target => target.entry.type === "graph" ? Boolean(target.provider) : target.file instanceof TFile && Boolean(workspace.viewTypeForExtension(target.file.extension)));
    const open = (mode: PaneType): unknown => {
      if (!available || !targets.every(target => target.entry.type === "graph" ? app.core.getEnabledPluginById("graph") === target.provider
        : target.file instanceof TFile && app.vault.getFileByPath(String(target.entry.path)) === target.file)) {
        throw new Error("The bookmarked target or view provider changed. Reopen its menu.");
      }
      return item.type === "group" ? host.openBookmarks(entries, mode, owner) : host.openBookmark(item, mode, owner);
    };
    add("Open in new tab", "file-plus", "open", () => open("tab"), false, !available);
    add("Open to the right", "separator-vertical", "open", () => open("split"), false, !available);
    if (workspace.popoutSupport().ok) { add("Open in new window", "picture-in-picture-2", "open", () => open("window"), false, !available); }
  }
  add("Rename", "pencil", "action", () => actions.rename(owner), true);
  if (item.type !== "group") { add("Edit...", "wrench", "action", () => host.editDialog(path, undefined, owner), true); }
  if (item.type === "file" || item.type === "folder") {
    const target = typeof item.path === "string" ? app.vault.getAbstractFileByPath(item.path) : null;
    if (target instanceof TFile || target instanceof TFolder) {
      const provider = app.core.getEnabledPluginById("file-explorer"), targetPath = target.path;
      add("Reveal in Files", "folder-open", "view", () => {
        if (!provider || app.core.getEnabledPluginById("file-explorer") !== provider || app.vault.getAbstractFileByPath(targetPath) !== target || target.path !== targetPath) {
          throw new Error("The bookmarked file or Files provider changed. Reopen its menu.");
        }
        return host.revealBookmark(target, owner);
      }, false, !provider);
    }
  }
  const entries = host.entries(), parent = path!.slice(0, -1), siblings = parent.length
    ? entries.find(entry => entry.address.join(".") === parent.join("."))?.item.items ?? [] : host.items;
  menu.addItem(row => {
    row.setTitle("Move").setIcon("arrow-up-down").setSection("order").setDisabled(app.vault.readOnly || host.busy || app.core.busy);
    const submenu = row.setSubmenu();
    for (const [title, delta] of [["Move up", -1], ["Move down", 1]] as const) {
      submenu.addItem(option => option.setTitle(title).setIcon(delta < 0 ? "arrow-up" : "arrow-down")
        .setDisabled(delta < 0 ? path!.at(-1) === 0 : path!.at(-1) === siblings.length - 1)
        .onClick(run(() => host.move(path!, parent, delta, host.version, owner.current), true)));
    }
    submenu.addSeparator();
    const destinations = [{ title: "Top level", address: [] as number[] }, ...entries.filter(entry => entry.item.type === "group"
      && !(item.type === "group" && path!.every((value, index) => entry.address[index] === value)))
      .map(entry => ({ title: entry.address.map((_, index) => host.getItemTitle(entries.find(candidate => candidate.address.join(".") === entry.address.slice(0, index + 1).join("."))!.item)).join(" / "), address: entry.address }))];
    for (const destination of destinations) {
      const selected = destination.address.join(".") === parent.join(".");
      submenu.addItem(option => option.setTitle(destination.title).setIcon("folder").setChecked(selected).setDisabled(selected)
        .onClick(run(() => host.move(path!, destination.address, null, host.version, owner.current), true)));
    }
  });
  add("Remove", "trash-2", "danger", () => host.removeDialog(path!, owner), true);
  workspace.trigger("bookmarks:bookmarks-menu", menu, [item]);
}
