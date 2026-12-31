import type { CanvasView } from "./canvas";

/** A captured Canvas owner; only conversion's own file barrier may be crossed. */
export function createCanvasCommandAction(view: CanvasView, ready: (ownedMutation: boolean) => boolean, action: (current: (ownedMutation?: boolean) => boolean) => void): { enabled: boolean; run(): void } {
  const { app, leaf } = view, workspace = app.workspace, vault = app.vault, core = app.core, plugin = view.plugin;
  const root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly, file = view.file, path = file?.path;
  const parent = leaf.parent, tree = leaf.getRoot(), document = view.containerEl.ownerDocument, pinned = leaf.pinned, group = workspace.getGroup(leaf);
  const windowTree = tree as typeof tree & { surface?: { isClosed(): boolean } | null; closeRequested?: boolean; releasing?: boolean }, surface = windowTree.surface;
  const current = (ownedMutation = false): boolean => app.workspace === workspace && leaf.workspace === workspace && app.vault === vault && app.core === core
    && Boolean(root && file) && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
    && !app.changingVault && !core.busy && !workspace.isChangingLayout && !leaf.isBusy
    && (ownedMutation && workspace.isChangingFiles || workspace.canUseLeaf(leaf))
    && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree && leaf.pinned === pinned && workspace.getGroup(leaf) === group
    && view.isLoaded && view.contentEl.isConnected && view.containerEl.isConnected && view.containerEl.ownerDocument === document && Boolean(document.defaultView) && !document.defaultView?.closed
    && !windowTree.closeRequested && !windowTree.releasing && windowTree.surface === surface && (!("surface" in windowTree) || Boolean(surface && !surface.isClosed()))
    && view.file === file && file?.path === path && file?.vault === vault && vault.getFileByPath(path!) === file && core.getEnabledPluginById("canvas") === plugin && ready(ownedMutation);
  let used = false;
  return {
    enabled: current(),
    run(): void {
      if (used || !current()) { throw new Error("This Canvas command's pane, selection or source changed. Run it again on its current owner."); }
      used = true;
      action(current);
    },
  };
}
