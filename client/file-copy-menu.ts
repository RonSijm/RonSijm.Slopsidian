import type { App } from "./app";
import { getBrowserHost } from "./contracts";
import { filesystemCopyPath, obsidianFileUrl, vaultCopyPath } from "./file-copy-path";
import { Menu } from "./menu";
import { activeDoc } from "./realm";
import { Notice } from "./ui";
import { FileSystemAdapter, TAbstractFile, TFile, TFolder } from "./vault";
import { webViewerIpc } from "./webviewer-bridge";
import type { WorkspaceLeaf } from "./workspace";

export interface FileCopyOptions {
  /** Explicit environment boundary for model checks; the application checks its actual desktop bridge. */
  isDesktopApp?: () => boolean;
  /** Fixtures acknowledge exact renderer writes here and never touch the OS clipboard. */
  writeText?: (text: string, document: Document) => void | Promise<void>;
  notice?: (message: string, document: Document) => void;
}

type CopyKind = "uri" | "vault" | "system";
interface CapturedFileCopy {
  file: TAbstractFile;
  path: string;
  vaultName: string;
  systemPath: string | null;
  current(): boolean;
}

interface FileCopyRegistration {
  append(menu: unknown, entry: unknown, candidate: unknown): void;
  dispose(): void;
}

const fileCopyRegistrations = new WeakMap<App, FileCopyRegistration>();

function desktopApp(options: FileCopyOptions): boolean {
  return !getBrowserHost() && (options.isDesktopApp?.() ?? Boolean(webViewerIpc()));
}

/** A FileSystemAdapter instance used by a readonly repository is not a local filesystem capability. */
export function nativeFilesystemCopyPath(app: App, file: TAbstractFile, options: FileCopyOptions = {}): string | null {
  const vault = app.vault, adapter = vault.adapter;
  if (!desktopApp(options) || vault.readOnly || !(adapter instanceof FileSystemAdapter)
    || (adapter as unknown as { vault?: unknown }).vault !== vault || file.vault !== vault) { return null; }
  try {
    const base = adapter.getBasePath();
    return base === vault.rootPath ? filesystemCopyPath(base, file.path) : null;
  } catch { return null; }
}

function captureFileCopy(app: App, file: TAbstractFile, candidate: unknown, options: FileCopyOptions, alive: () => boolean): CapturedFileCopy | null {
  const workspace = app.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const path = file.path, parent = file.parent, vaultName = vault.getName();
  if (!root || file.vault !== vault || vault.getAbstractFileByPath(path) !== file) { return null; }
  const leaf = candidate as WorkspaceLeaf | null | undefined;
  if (leaf != null && (typeof leaf !== "object" || leaf.workspace !== workspace || workspace.getLeafById(leaf.id) !== leaf || !leaf.parent)) { return null; }
  const view = leaf?.view, paneParent = leaf?.parent, tree = leaf?.getRoot(), document = view?.containerEl.ownerDocument;
  const viewFile = (view as { file?: unknown } | undefined)?.file;
  const captured: CapturedFileCopy = {
    file, path, vaultName, systemPath: nativeFilesystemCopyPath(app, file, options),
    current: () => alive() && !app.changingVault && app.workspace === workspace && app.vault === vault && vault.rootPath === root
      && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly && vault.getName() === vaultName
      && file.vault === vault && file.path === path && file.parent === parent && vault.getAbstractFileByPath(path) === file
      && (!leaf || workspace.getLeafById(leaf.id) === leaf && leaf.workspace === workspace && leaf.view === view && leaf.parent === paneParent && leaf.getRoot() === tree
        && Boolean(view?.isLoaded) && Boolean(view?.containerEl.isConnected) && view?.containerEl.ownerDocument === document
        && (view as { file?: unknown } | undefined)?.file === viewFile),
  };
  return captured.current() ? captured : null;
}

function notify(message: string, document: Document, options: FileCopyOptions): void {
  if (!document.defaultView || document.defaultView.closed) { return; }
  if (options.notice) { options.notice(message, document); }
  else if (activeDoc() === document) { new Notice(message); }
}

function writeText(text: string, document: Document, options: FileCopyOptions): void | Promise<void> {
  if (options.writeText) { return options.writeText(text, document); }
  const clipboard = document.defaultView?.navigator.clipboard;
  if (!clipboard?.writeText) { throw new Error("Clipboard access is unavailable in this window."); }
  return clipboard.writeText(text);
}

async function copyCaptured(app: App, captured: CapturedFileCopy, kind: CopyKind, document: Document, options: FileCopyOptions): Promise<boolean> {
  try {
    const window = document.defaultView;
    if (!captured.current() || !window || window.closed) { throw new Error("The file or vault changed."); }
    const text = kind === "uri" ? obsidianFileUrl(captured.vaultName, captured.path) : kind === "vault" ? vaultCopyPath(captured.path) : captured.systemPath;
    if (text === null || kind === "system" && nativeFilesystemCopyPath(app, captured.file, options) !== text || !captured.current()) {
      throw new Error("The copied path is no longer available.");
    }
    await writeText(text, document, options);
    // A completed clipboard request cannot be undone; never report it as a new owner's action.
    if (!captured.current() || document.defaultView !== window || window.closed) { return false; }
    notify(kind === "uri" ? "URL copied to your clipboard" : "Copied to your clipboard", document, options);
    return true;
  } catch {
    notify("Unable to copy to your clipboard", document, options);
    return false;
  }
}

/** Native App.copyObsidianUrl's one-file operation, with an explicit clipboard-owning document. */
export async function copyObsidianFileUrl(app: App, file: TFile, document: Document, options: FileCopyOptions = {}): Promise<boolean> {
  const captured = file instanceof TFile ? captureFileCopy(app, file, undefined, options, () => true) : null;
  if (!captured) { notify("Unable to copy to your clipboard", document, options); return false; }
  return copyCaptured(app, captured, "uri", document, options);
}

/** A hidden file tab receives only this core contribution, without publishing hidden pane/plugin hooks. */
export function appendFileCopyTabMenu(app: App, menu: Menu, leaf: WorkspaceLeaf): void {
  const file = (leaf.view as unknown as { file?: unknown }).file;
  if (!leaf.isVisible() && file instanceof TFile) { fileCopyRegistrations.get(app)?.append(menu, file, leaf); }
}

/** App-lifetime shared hook: pane, tab, Explorer and plugin file menus share these native rows. */
export function registerFileCopyMenu(app: App, options: FileCopyOptions = {}): () => void {
  fileCopyRegistrations.get(app)?.dispose();
  const workspace = app.workspace;
  let disposed = false;
  let registration: FileCopyRegistration;
  const current = (): boolean => !disposed && fileCopyRegistrations.get(app) === registration && app.workspace === workspace;
  const append = (value: unknown, entry: unknown, candidate: unknown): void => {
    if (!current() || !(value instanceof Menu) || !(entry instanceof TFile || entry instanceof TFolder)) { return; }
    const captured = captureFileCopy(app, entry, candidate, options, current);
    if (!captured) { return; }
    value.setSectionSubmenu("info.copy", { title: "Copy path", icon: "lucide-clipboard" });
    const add = (kind: CopyKind, title: string, icon: string): void => {
      value.addItem(item => item.setSection("info.copy").setTitle(title).setIcon(icon)
        .onClick(() => copyCaptured(app, captured, kind, value.dom.ownerDocument, options)));
    };
    if (entry instanceof TFile) { add("uri", "as Obsidian URL", "lucide-link"); }
    if (!(entry instanceof TFolder && entry.isRoot())) {
      add("vault", "from vault folder", "vault");
      if (captured.systemPath !== null) { add("system", "from system root", "lucide-hard-drive"); }
    }
  };
  const reference = workspace.on("file-menu", (value: unknown, entry: unknown, _source: unknown, candidate: unknown) => append(value, entry, candidate));
  registration = { append, dispose: () => {
    if (!disposed) {
      disposed = true; workspace.offref(reference);
      if (fileCopyRegistrations.get(app) === registration) { fileCopyRegistrations.delete(app); }
    }
  } };
  fileCopyRegistrations.set(app, registration);
  return registration.dispose;
}
