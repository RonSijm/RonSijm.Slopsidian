import type { WorkspaceLeaf, WorkspaceTabs } from "./workspace";
import { iconButton } from "./icons";
import { Menu } from "./menu";
import { reportError } from "./dom";
import { TAbstractFile } from "./vault";

export interface TabGroupOwner {
  readonly group: WorkspaceTabs;
  readonly children: readonly WorkspaceLeaf[];
  readonly document: Document;
  readonly sidebar: boolean;
  current(): boolean;
}

/** Inspect the offered group, including hidden tabs, without activating or loading a view. */
export function captureTabGroupOwner(group: WorkspaceTabs): TabGroupOwner | null {
  const workspace = group.workspace, app = workspace.app, vault = app.vault, core = app.core, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const tree = group.getRoot(), parent = group.parent, children = [...group.children], selected = group.currentTab, stacked = Boolean(group.isStacked), document = group.containerEl.ownerDocument;
  const mainDocument = workspace.rootSplit.containerEl.ownerDocument, win = workspace.windows.find(win => win.surface?.document === document), surface = win?.surface;
  const tabs = children.map(leaf => { const view = leaf.view, type = view.getViewType(), value = (view as unknown as { file?: unknown }).file, file = value instanceof TAbstractFile ? value : null;
    return { leaf, view, type, creator: workspace.registeredViewCreators[type], pinned: leaf.pinned, linked: workspace.getGroup(leaf), session: leaf.session, value, file, path: file?.path, fileParent: file?.parent }; });
  const current = (): boolean => app.workspace === workspace && app.vault === vault && app.core === core && Boolean(root) && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
    && !app.changingVault && !core.busy && workspace.layoutReady && !workspace.isChangingLayout && !workspace.isChangingFiles
    && workspace.leaves().some(leaf => leaf.parent === group) && group.parent === parent && group.getRoot() === tree && group.currentTab === selected && Boolean(group.isStacked) === stacked
    && group.containerEl.isConnected && group.containerEl.ownerDocument === document && group.containerEl.checkVisibility() && Boolean(document.defaultView) && !document.defaultView?.closed
    && children.length > 0 && children.length === group.children.length && children.every((leaf, i) => group.children[i] === leaf)
    && tabs.every(({ leaf, view, type, creator, pinned, linked, session, value, file, path, fileParent }) => leaf.workspace === workspace && workspace.getLeafById(leaf.id) === leaf && leaf.parent === group && leaf.getRoot() === tree
      && leaf.view === view && view.isLoaded && !leaf.isBusy && workspace.canUseLeaf(leaf) && leaf.pinned === pinned && workspace.getGroup(leaf) === linked && leaf.session === session
      && view.containerEl.isConnected && view.containerEl.ownerDocument === document && view.getViewType() === type && workspace.registeredViewCreators[type] === creator
      && (view as unknown as { file?: unknown }).file === value && (!file || file.vault === vault && file.path === path && file.parent === fileParent && vault.getAbstractFileByPath(path!) === file))
    && (win ? workspace.windows.includes(win) && !win.closeRequested && !win.releasing && win.surface === surface && Boolean(surface && surface.document === document && !surface.isClosed()) : document === mainDocument && workspace.rootSplit.containerEl.ownerDocument === mainDocument);
  return current() ? { group, children, document, sidebar: tree === workspace.leftSplit || tree === workspace.rightSplit, current } : null;
}

export function tabGroupMenuButton(group: WorkspaceTabs): HTMLButtonElement {
  const button = iconButton("chevron-down", "Tab list", event => showTabGroupMenu(group, button, event));
  button.classList.add("workspace-tab-list", "clickable-icon"); button.dataset.tabGroupMenu = group.id;
  button.setAttribute("aria-haspopup", "menu"); button.setAttribute("aria-expanded", "false");
  button.addEventListener("contextmenu", event => { event.preventDefault(); showTabGroupMenu(group, button, event); });
  button.addEventListener("keydown", event => { if (!event.isComposing && (event.key === "ArrowDown" || event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) { event.preventDefault(); showTabGroupMenu(group, button, event); } });
  return button;
}

function showTabGroupMenu(group: WorkspaceTabs, button: HTMLButtonElement, event: Event): void {
  event.preventDefault(); if (button.getAttribute("aria-expanded") === "true") { return; }
  const owner = captureTabGroupOwner(group); if (!owner || button.ownerDocument !== owner.document) { return; }
  const workspace = group.workspace, menu = new Menu(); let used = false;
  const once = (action: () => unknown): (() => unknown) => () => { if (used || !owner.current()) { throw new Error("This tab group, its tabs or workspace changed. Reopen its menu."); } used = true; return action(); };
  menu.dom.classList.add("mod-tab-list"); menu.dom.dataset.tabGroupActions = group.id; menu.addSections(["action", "close", "", "tablist"]);
  if (!owner.sidebar) {
    menu.addItem(item => { item.setSection("action").setTitle(group.isStacked ? "Unstack tabs" : "Stack tabs").setIcon("layers").setDisabled(!workspace.canStackTabs(group)).onClick(once(() => group.setStacked(!group.isStacked))); item.dom.dataset.tabGroupAction = "stack"; });
    const close = workspace.getTabCloseAction(owner.children[group.currentTab], "all");
    menu.addItem(item => { item.setSection("close").setTitle("Close all").setIcon("x").setDisabled(!close).onClick(once(() => close?.run())); item.dom.dataset.tabGroupAction = "close-all"; });
  }
  workspace.trigger("tab-group-menu", menu, group);
  for (const [index, leaf] of owner.children.entries()) menu.addItem(item => {
    item.setSection("tablist").setTitle(leaf.view.getDisplayText()).setIcon(leaf.view.getIcon()).setChecked(index === group.currentTab).onClick(once(() => workspace.setActiveLeaf(leaf)));
    item.dom.dataset.tabGroupTarget = leaf.id; item.dom.title = (leaf.view as unknown as { file?: { path?: string } }).file?.path ?? leaf.view.getDisplayText();
  });
  if (!owner.current()) { menu.hide(); return; }
  const invalidate = (): void => { if (!owner.current()) { menu.hide(); } }, refs = [workspace.on("layout-change", invalidate), workspace.on("layout-ready", invalidate), workspace.app.core.on("changed", invalidate)];
  menu.onHide(() => { button.setAttribute("aria-expanded", "false"); refs.splice(0).forEach(ref => ref.emitter.offref(ref)); });
  button.setAttribute("aria-expanded", "true"); const rect = button.getBoundingClientRect();
  try { menu.setParentElement(owner.document.body).showAtPosition({ x: rect.right, y: rect.bottom, left: true }, owner.document); }
  catch (error) { refs.splice(0).forEach(ref => ref.emitter.offref(ref)); button.setAttribute("aria-expanded", "false"); menu.hide(); reportError(error); }
}
