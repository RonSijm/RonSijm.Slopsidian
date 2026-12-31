import { reportError } from "./dom";
import { Menu } from "./menu";
import { Keymap } from "./ui";
import type { WorkspaceLeaf } from "./workspace";
import type { NavigationEntry } from "./workspace-history";

export interface HistoryMenuTarget { index: number; entry: NavigationEntry; title: string; icon: string }

/** Read the offered leaf without activating it or visiting intermediate history entries. */
export function historyMenuTargets(leaf: WorkspaceLeaf, direction: -1 | 1): HistoryMenuTarget[] {
  const result: HistoryMenuTarget[] = [], workspace = leaf.workspace;
  for (let index = leaf.historyIndex + direction; index >= 0 && index < leaf.history.length; index += direction) {
    if (!workspace.canNavigateToHistory(leaf, index)) { continue; }
    const entry = leaf.history[index], path = entry.state?.file;
    const file = typeof path === "string" ? workspace.app.vault.getFileByPath(path) : null;
    const label = typeof entry.title === "string" && entry.title && !/[\x00-\x1f\x7f-\x9f]/.test(entry.title) ? entry.title.slice(0, 4096) : null;
    const glyph = typeof entry.icon === "string" && entry.icon && !/[\x00-\x1f\x7f-\x9f]/.test(entry.icon) ? entry.icon.slice(0, 256) : null;
    const title = label || file?.basename || (typeof path === "string" ? path : entry.type === "empty" ? "New tab" : entry.type);
    result.push({ index, entry, title, icon: glyph || (entry.type === "markdown" ? "file-text" : entry.type === "canvas" ? "layout-dashboard" : entry.type === "bases" ? "database" : "file") });
  }
  return result;
}

/** An open history menu never retargets a new owner or a changed history slot. */
export function historyMenuOwner(leaf: WorkspaceLeaf, requireVisible = true): () => boolean {
  const workspace = leaf.workspace, app = workspace.app, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter;
  const view = leaf.view, parent = leaf.parent, tree = leaf.getRoot(), document = view.containerEl.ownerDocument;
  const pinned = leaf.pinned, group = workspace.getGroup(leaf);
  const history = leaf.history, index = leaf.historyIndex, entries = [...history], state = JSON.stringify(history);
  const file = (view as typeof view & { file?: unknown }).file, readOnly = vault.readOnly;
  const targets = history.map(entry => typeof entry.state?.file === "string" ? { path: entry.state.file, file: vault.getFileByPath(entry.state.file) } : null);
  return () => app.workspace === workspace && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
    && vault.readOnly === readOnly && !app.core.busy && workspace.canUseLeaf(leaf) && (!requireVisible || leaf.isVisible()) && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree
    && leaf.pinned === pinned && workspace.getGroup(leaf) === group
    && view.containerEl.ownerDocument === document && Boolean(document.defaultView) && !document.defaultView?.closed && (view as typeof view & { file?: unknown }).file === file
    && leaf.history === history && leaf.historyIndex === index && history.length === entries.length && history.every((entry, i) => entry === entries[i]) && JSON.stringify(history) === state
    && targets.every(target => !target || vault.getFileByPath(target.path) === target.file);
}

/** Shared DOM menus work in the main document and in an owned popout document. */
export function installHistoryMenu(button: HTMLButtonElement, leaf: WorkspaceLeaf, direction: -1 | 1): void {
  button.dataset.workspaceAction = direction === -1 ? "history-back" : "history-forward";
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  let hold: { win: Window; timer: number; x: number; y: number } | null = null, suppressClick = false;
  let pressed: (() => boolean) | null = null;
  const cancel = (): void => {
    if (!hold) { return; }
    const { win, timer } = hold; hold = null; win.clearTimeout(timer);
    win.removeEventListener("blur", cancel);
    win.removeEventListener("pointerup", cancel, true);
    win.removeEventListener("pointercancel", cancel, true);
  };
  const open = (): boolean => {
    cancel();
    if (button.disabled || !button.isConnected || !leaf.workspace.canUseLeaf(leaf) || !leaf.isVisible() || leaf.workspace.app.core.busy) { return false; }
    const current = historyMenuOwner(leaf), targets = historyMenuTargets(leaf, direction);
    if (!targets.length || !current()) { return false; }
    const menu = new Menu();
    menu.dom.dataset.historyMenu = leaf.id;
    menu.dom.dataset.historyDirection = direction === -1 ? "back" : "forward";
    for (const target of targets) {
      menu.addItem(item => {
        item.setTitle(target.title.length > 50 ? target.title.slice(0, 49) + "…" : target.title).setIcon(target.icon).onClick(event => {
          if (!current()) { throw new Error("This pane or its history changed. Reopen its history menu."); }
          return leaf.workspace.navigateToHistory(leaf, target.index, current, Keymap.isModEvent(event));
        }, { middleClick: true });
        item.dom.title = typeof target.entry.state?.file === "string" ? target.entry.state.file : target.title;
        item.dom.dataset.historyIndex = String(target.index);
      });
    }
    menu.onHide(() => button.setAttribute("aria-expanded", "false"));
    const bounds = button.getBoundingClientRect();
    try { menu.showAtPosition({ x: bounds.left, y: bounds.bottom }, button.ownerDocument); }
    catch (error) { menu.hide(); throw error; }
    button.setAttribute("aria-expanded", "true");
    return true;
  };
  const safelyOpen = (): boolean => { try { return open(); } catch (error) { reportError(error); return false; } };
  const copy = (event: MouseEvent | KeyboardEvent, mode: "tab" | "split" | "window"): void => {
    event.preventDefault(); event.stopImmediatePropagation();
    const current = pressed ?? historyMenuOwner(leaf); pressed = null;
    Promise.resolve().then(() => {
      if (button.disabled || !button.isConnected || !current()) { throw new Error("This pane or its history changed. Reopen its history controls."); }
      return leaf.workspace.navigate(leaf, direction, mode, current);
    }).catch(reportError);
  };
  button.addEventListener("contextmenu", event => { event.preventDefault(); cancel(); safelyOpen(); });
  button.addEventListener("keydown", event => {
    if (!event.isComposing && (event.key === "Enter" || event.key === " ")) {
      pressed = historyMenuOwner(leaf);
      const mode = Keymap.isModEvent(event);
      if (mode) { event.preventDefault(); if (!event.repeat) { copy(event, mode); } return; }
    }
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) { return; }
    if (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey || event.key === "ArrowDown" && !event.shiftKey) {
      event.preventDefault(); cancel(); safelyOpen();
    }
  });
  // Capture before the ordinary Back/Forward click listener: releasing a hold must not also navigate.
  button.addEventListener("click", event => {
    if (suppressClick && event.detail !== 0) { suppressClick = false; pressed = null; event.preventDefault(); event.stopImmediatePropagation(); return; }
    const mode = Keymap.isModEvent(event);
    if (mode && event.button === 0) { copy(event, mode); } else { pressed = null; }
  }, true);
  button.addEventListener("auxclick", event => { if (event.button === 1) { copy(event, "tab"); } });
  button.addEventListener("pointerdown", event => {
    // The leaf's general pointer listener activates its pane. A menu/hold must stay neutral until an action is chosen.
    event.stopPropagation();
    cancel(); suppressClick = false;
    pressed = !button.disabled && (event.button === 0 || event.button === 1) ? historyMenuOwner(leaf) : null;
    if (event.button === 1) { event.preventDefault(); }
    const win = button.ownerDocument.defaultView;
    if (!win || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || button.disabled) { return; }
    const current = historyMenuOwner(leaf);
    const timer = win.setTimeout(() => { cancel(); if (current()) { suppressClick = safelyOpen(); } }, 500);
    hold = { win, timer, x: event.clientX, y: event.clientY };
    win.addEventListener("blur", cancel);
    win.addEventListener("pointerup", cancel, true);
    win.addEventListener("pointercancel", cancel, true);
  });
  button.addEventListener("pointermove", event => { if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 5) { cancel(); } });
  for (const type of ["pointerup", "pointercancel", "pointerleave", "lostpointercapture", "dragstart"]) { button.addEventListener(type, cancel); }
  for (const type of ["pointercancel", "lostpointercapture", "dragstart", "blur"]) { button.addEventListener(type, () => { pressed = null; }); }
}
