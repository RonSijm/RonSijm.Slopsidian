import type { App } from "./app";
import { leafMenuIntent } from "./leaf-menu-intent";
import type { WorkspaceLeaf } from "./workspace";
import type { Menu } from "./menu";
import { TAbstractFile, TFile, TFolder } from "./vault";
import type { FileRemovalReceipt } from "./file-removal-model";

export interface FileMenuSource {
  current(): boolean; leaf?: WorkspaceLeaf; document?: Document;
  /** Called only by the reviewed writer after its verified receipt and prepared view commit. */
  acknowledgeRemovalTransition?(file: TAbstractFile, receipt: FileRemovalReceipt): void;
}
const sources = new WeakMap<Menu, FileMenuSource>();
/** A reviewed operation retains the pane lease while its own acknowledged file paths change. */
export function setFileMenuSource(menu: Menu, source: FileMenuSource | undefined): void { if (source) { sources.set(menu, source); } else { sources.delete(menu); } }
export function getFileMenuSource(menu: Menu): FileMenuSource | undefined { return sources.get(menu); }

/** A Files context belongs to its original tree and pane, including across queued creation. */
export function captureFileMenuSource(app: App, anchor: HTMLElement, leaf?: WorkspaceLeaf, available: () => boolean = () => true): FileMenuSource {
  const vault = app.vault, workspace = app.workspace, core = app.core, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, adapterOwner = vault.getAdapterOwner(), configDir = vault.configDir, readOnly = vault.readOnly;
  const document = anchor.ownerDocument, window = document.defaultView, plugin = app.internalPlugins.getEnabledPluginById("file-explorer");
  let view = leaf?.view, viewFile = (view as { file?: unknown } | undefined)?.file;
  let viewFilePath = viewFile instanceof TFile ? viewFile.path : null;
  const parent = leaf?.parent, tree = leaf?.getRoot(), pinned = leaf?.pinned, group = leaf ? workspace.getGroup(leaf) : null, intent = leafMenuIntent(leaf);
  let type = view?.getViewType(), creator = type ? workspace.registeredViewCreators[type] : undefined;
  const windowTree = tree as { closeRequested?: boolean; releasing?: boolean } | undefined;
  let retired = false;
  const owns = (candidateAnchor = anchor): boolean => Boolean(root && app.vault === vault && app.workspace === workspace && app.core === core && vault.rootPath === root && vault.getRoot() === vaultRoot
    && vault.adapter === adapter && vault.getAdapterOwner() === adapterOwner && vault.configDir === configDir && vault.readOnly === readOnly && !app.changingVault && workspace.layoutReady && !workspace.isChangingLayout && !core.busy
    && core.isEnabled("file-explorer") && app.internalPlugins.getEnabledPluginById("file-explorer") === plugin && available()
    && candidateAnchor.isConnected && candidateAnchor.ownerDocument === document && document.body.isConnected && window && !window.closed && document.defaultView === window
    && !windowTree?.closeRequested && !windowTree?.releasing
    && (!leaf || workspace.getLeafById(leaf.id) === leaf && leaf.workspace === workspace && leaf.parent === parent && leaf.getRoot() === tree
      && leaf.pinned === pinned && workspace.getGroup(leaf) === group && leafMenuIntent(leaf) === intent));
  const source: FileMenuSource = { leaf, document, current(): boolean {
    if (retired) return false;
    const current = owns() && (!leaf || leaf.view === view && view?.isLoaded && view.containerEl.isConnected && view.containerEl.ownerDocument === document && view.getViewType() === type
      && (!type || workspace.registeredViewCreators[type] === creator));
    if (!current) retired = true;
    return current;
  }, acknowledgeRemovalTransition(file, receipt): void {
    const affected = leaf && viewFile instanceof TFile && viewFile.path === viewFilePath && (viewFile === file || file instanceof TFolder && viewFilePath!.startsWith(file.path + "/"));
    if (!affected) { if (!source.current()) { throw new Error("The file menu owner changed during removal."); } return; }
    const next = leaf!.view;
    const candidateAnchor = !anchor.isConnected && view!.containerEl.contains(anchor) ? next.containerEl : anchor;
    if (retired || !owns(candidateAnchor) || receipt.path !== file.path || receipt.kind !== (file instanceof TFolder ? "folder" : "file")
      || !["vault", "system", "permanent"].includes(receipt.mode) || receipt.mode === "vault" && !receipt.storedPath?.startsWith(".trash/") || receipt.mode === "permanent" && receipt.storedPath !== null
      || vault.getAbstractFileByPathInsensitive(receipt.path) || type && workspace.registeredViewCreators[type] !== creator
      || next === view || next.getViewType() !== "empty" || !next.isLoaded || !next.containerEl.isConnected || next.containerEl.ownerDocument !== document) {
      retired = true; throw new Error("The acknowledged file removal or its menu owner changed. The replacement view was retained.");
    }
    anchor = candidateAnchor; view = next; viewFile = (view as { file?: unknown }).file; viewFilePath = viewFile instanceof TFile ? viewFile.path : null;
    type = view.getViewType(); creator = workspace.registeredViewCreators[type];
  } };
  return source;
}
