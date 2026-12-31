import type { ItemView } from "./views";

/** Capture one native Web pane without selecting it or querying its guest. */
export function captureWebPaneOwner(view: ItemView, provider: object, requireVisible = true): { document: Document; current(ownedMutation?: boolean): boolean } {
  const { app, leaf } = view, workspace = app.workspace, vault = app.vault, core = app.core;
  const root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const parent = leaf.parent, tree = leaf.getRoot(), document = view.containerEl.ownerDocument, pinned = leaf.pinned, group = workspace.getGroup(leaf);
  const creator = workspace.registeredViewCreators[view.getViewType()], mainDocument = workspace.rootSplit.containerEl.ownerDocument;
  const hostWindow = workspace.windows.find(win => win.surface?.document === document), hostSurface = hostWindow?.surface;
  const current = (ownedMutation = false): boolean => app.workspace === workspace && leaf.workspace === workspace && app.vault === vault && app.core === core
    && Boolean(root) && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
    && !app.changingVault && !core.busy && !workspace.isChangingLayout && !leaf.isBusy
    && (ownedMutation && workspace.isChangingFiles || workspace.canUseLeaf(leaf))
    && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree && leaf.pinned === pinned && workspace.getGroup(leaf) === group
    && view.isLoaded && (!requireVisible || leaf.isVisible()) && view.contentEl.isConnected && view.containerEl.isConnected && view.containerEl.ownerDocument === document
    && typeof creator === "function" && Boolean(document.defaultView) && !document.defaultView?.closed && workspace.registeredViewCreators[view.getViewType()] === creator
    && core.getEnabledPluginById("webviewer") === provider
    && (hostWindow ? workspace.windows.includes(hostWindow) && !hostWindow.closeRequested && !hostWindow.releasing && hostWindow.surface === hostSurface && Boolean(hostSurface && hostSurface.document === document && !hostSurface.isClosed()) : document === mainDocument && workspace.rootSplit.containerEl.ownerDocument === mainDocument);
  return { document, current };
}
