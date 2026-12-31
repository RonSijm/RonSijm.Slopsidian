import type { App } from "./app";
import { getBrowserHost } from "./contracts";
import { Menu } from "./menu";
import { activeDoc } from "./realm";
import { FileSystemAdapter, TAbstractFile, TFile, TFolder } from "./vault";
import { webViewerIpc } from "./webviewer-bridge";
import type { WorkspaceLeaf } from "./workspace";

export type NativeFileAction = "open" | "reveal";
export interface NativeFileOptions {
  /** Test boundary: real application always uses the actual Electron bridge. */
  ipc?: () => { invoke(channel: string, operation: string, value: unknown): Promise<unknown> } | null;
  writeText?: (text: string, document: Document) => Promise<void>;
}
const channel = "vault:native-file";
const unavailable = (): Error => new Error("The native file target or its owning window changed. Reopen its actions.");
const registrations = new WeakMap<App, { dispose(): void }>();
const bridge = (options: NativeFileOptions) => options.ipc ? options.ipc() : webViewerIpc();

/** A browser directory handle or cached repository is never an OS filesystem capability. */
export function canUseNativeFiles(app: App, options: NativeFileOptions = {}): boolean {
  const vault = app.vault, adapter = vault.adapter;
  try {
    return !getBrowserHost() && !app.changingVault && !vault.readOnly && Boolean(vault.rootPath) && adapter instanceof FileSystemAdapter
      && (adapter as unknown as { vault?: unknown }).vault === vault && adapter.getBasePath() === vault.rootPath && Boolean(bridge(options));
  } catch { return false; }
}

/** Capture one offered entry without selecting it or reading/saving any document. */
export function captureNativeFileAction(app: App, file: TAbstractFile, action: NativeFileAction, document: Document,
  leaf?: WorkspaceLeaf, options: NativeFileOptions = {}, originCurrent: () => boolean = () => true): { current(): boolean; run(): Promise<boolean> } | null {
  if (!canUseNativeFiles(app, options) || !(file instanceof TFile || file instanceof TFolder) || action === "open" && !(file instanceof TFile)) { return null; }
  const workspace = app.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter;
  const entryPath = file.path, path = file instanceof TFolder && file.isRoot() ? "" : entryPath;
  const parent = file.parent, kind = file instanceof TFile ? "file" : "folder", window = document.defaultView, ipc = bridge(options);
  const stat = file instanceof TFile ? { mtime: file.stat.mtime, size: file.stat.size, ctime: file.stat.ctime } : null;
  const view = leaf?.view, paneParent = leaf?.parent, tree = leaf?.getRoot(), pinned = leaf?.pinned, group = leaf ? workspace.getGroup(leaf) : null;
  const windowTree = tree as { closeRequested?: boolean; releasing?: boolean } | undefined;
  const viewFile = (view as { file?: unknown } | undefined)?.file;
  const type = file instanceof TFile ? workspace.viewTypeForExtension(file.extension) : null;
  const creator = type ? workspace.registeredViewCreators[type] : undefined;
  let used = false;
  const current = (): boolean => originCurrent() && canUseNativeFiles(app, options) && bridge(options) === ipc
    && app.workspace === workspace && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
    && !workspace.isChangingLayout && !workspace.isChangingFiles && file.vault === vault && file.path === entryPath && file.parent === parent
    && (path === "" ? vault.getRoot() === file : vault.getAbstractFileByPath(path) === file)
    && (!(file instanceof TFile) || workspace.viewTypeForExtension(file.extension) === type && (!type || workspace.registeredViewCreators[type] === creator))
    && (!stat || file instanceof TFile && file.stat.mtime === stat.mtime && file.stat.size === stat.size && file.stat.ctime === stat.ctime)
    && Boolean(window) && !window?.closed && document.defaultView === window
    && !windowTree?.closeRequested && !windowTree?.releasing
    && (!leaf || workspace.getLeafById(leaf.id) === leaf && leaf.workspace === workspace && leaf.parent === paneParent && leaf.getRoot() === tree
      && leaf.view === view && leaf.pinned === pinned && workspace.getGroup(leaf) === group && Boolean(view?.isLoaded) && Boolean(view?.containerEl.isConnected)
      && view?.containerEl.ownerDocument === document && (view as { file?: unknown } | undefined)?.file === viewFile);
  if (!current() || !ipc) { return null; }
  return { current, async run() {
    if (!current()) { return false; }
    if (used) { throw unavailable(); }
    used = true;
    try {
      const ticket = await ipc.invoke(channel, "prepare", { root, path, kind, action, stat });
      if (typeof ticket !== "string") { throw unavailable(); }
      if (!current()) { await ipc.invoke(channel, "cancel", ticket).catch(() => undefined); return false; }
      await ipc.invoke(channel, "dispatch", ticket);
      // Delivery cannot be undone. Never acknowledge it as an action belonging to a newer owner.
      return current();
    } catch (error) { if (!current()) { return false; } throw error; }
  } };
}

export async function runNativeFileAction(app: App, path: string, action: NativeFileAction, document = activeDoc(), leaf?: WorkspaceLeaf): Promise<void> {
  if (typeof path !== "string" || path !== "" && path.split("/").some(s => !s || s.startsWith(".") || /[\\:<>"|?*\x00-\x1f\x7f]/.test(s) || /[. ]$/.test(s))) { throw new Error("Choose a relative path in the current native vault."); }
  const file = path === "" ? app.vault.getRoot() : app.vault.getAbstractFileByPath(path);
  const captured = file ? captureNativeFileAction(app, file, action, document, leaf) : null;
  if (!captured) { throw new Error("This action requires an existing entry in a native filesystem vault."); }
  await captured.run();
}

export function nativeRevealTitle(): string { return /Mac/.test(globalThis.navigator?.platform ?? "") ? "Reveal in Finder" : "Show in system explorer"; }

export function registerNativeFileMenus(app: App, options: NativeFileOptions = {}): () => void {
  registrations.get(app)?.dispose();
  const workspace = app.workspace;
  let disposed = false, registration: { dispose(): void };
  const alive = (): boolean => !disposed && registrations.get(app) === registration && app.workspace === workspace;
  const reference = workspace.on("file-menu", (value: unknown, target: unknown, _source: unknown, candidate: unknown) => {
    if (!alive() || !(value instanceof Menu) || !(target instanceof TFile || target instanceof TFolder)) { return; }
    const leaf = candidate as WorkspaceLeaf | undefined;
    if (leaf != null && (typeof leaf !== "object" || leaf.workspace !== workspace || workspace.getLeafById(leaf.id) !== leaf || !leaf.isVisible())) { return; }
    const document = leaf?.view.containerEl.ownerDocument ?? value.dom.ownerDocument;
    const add = (action: NativeFileAction, title: string): void => {
      const captured = captureNativeFileAction(app, target, action, document, leaf, options, alive);
      if (!captured) { return; }
      value.addSections(["system"]);
      value.addItem(item => {
        item.setTitle(title).setIcon("lucide-arrow-up-right").setSection("system").onClick(() => workspace.track(captured.run()));
        item.dom.dataset.nativeFileAction = action;
      });
    };
    if (target instanceof TFile) { add("open", "Open in default app"); }
    add("reveal", nativeRevealTitle());
  });
  registration = { dispose() { if (disposed) { return; } disposed = true; workspace.offref(reference); if (registrations.get(app) === registration) { registrations.delete(app); } } };
  registrations.set(app, registration);
  return () => registration.dispose();
}

/** Root chrome owns a separate compact context. The empty relative path means this captured vault root. */
export function showNativeVaultMenu(app: App, element: HTMLElement, event: MouseEvent | KeyboardEvent, options: NativeFileOptions = {}): boolean {
  if (!canUseNativeFiles(app, options) || app.core.busy || !app.workspace.layoutReady) { return false; }
  const document = element.ownerDocument, file = app.vault.getRoot(), root = app.vault.rootPath;
  if (!root) { return false; }
  const captured = captureNativeFileAction(app, file, "reveal", document, undefined, options, () => element.isConnected && !element.hasAttribute("disabled"));
  if (!captured) { return false; }
  event.preventDefault();
  const menu = new Menu(); menu.dom.dataset.nativeVaultMenu = "root"; menu.addSections(["open", "action"]);
  menu.addItem(item => { item.setSection("open").setTitle(nativeRevealTitle()).setIcon("lucide-arrow-up-right").onClick(() => app.workspace.track(captured.run())); item.dom.dataset.nativeFileAction = "reveal"; });
  let copied = false;
  menu.addItem(item => { item.setSection("action").setTitle("Copy path").setIcon("lucide-clipboard").onClick(async () => {
    if (copied || !captured.current()) { throw unavailable(); }
    copied = true;
    if (options.writeText) { await options.writeText(root, document); }
    else {
      const clipboard = document.defaultView?.navigator.clipboard;
      if (!clipboard?.writeText) { throw new Error("Clipboard access is unavailable in this window."); }
      await clipboard.writeText(root);
    }
  }); item.dom.dataset.nativeFileAction = "copy-root"; });
  if (event.type === "contextmenu") { menu.showAtMouseEvent(event as MouseEvent); }
  else { const bounds = element.getBoundingClientRect(); menu.showAtPosition({ x: bounds.left, y: bounds.bottom }, document); }
  return true;
}
