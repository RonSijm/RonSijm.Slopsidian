import type { ItemView } from "./views";
import type { TFile } from "./vault";

/** Image actions keep their offered pane without selecting it or saving its files. */
export function createViewImageAction(view: ItemView, ready: () => boolean, action: (current: () => boolean) => unknown): { enabled: boolean; run(): unknown } {
  const { app, leaf } = view, workspace = app.workspace, vault = app.vault, core = app.core, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const parent = leaf.parent, tree = leaf.getRoot(), document = view.containerEl.ownerDocument, pinned = leaf.pinned, group = workspace.getGroup(leaf);
  const fileView = view as ItemView & { file?: TFile | null }, file = fileView.file, path = file?.path;
  const current = (): boolean => app.workspace === workspace && leaf.workspace === workspace && app.vault === vault && app.core === core
    && Boolean(root) && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
    && !app.changingVault && !core.busy && !workspace.isChangingFiles && !workspace.isChangingLayout
    && workspace.canUseLeaf(leaf)
    && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree && leaf.pinned === pinned && workspace.getGroup(leaf) === group
    && view.isLoaded && view.containerEl.isConnected && view.containerEl.ownerDocument === document && Boolean(document.defaultView) && !document.defaultView?.closed
    && fileView.file === file && (!file || file.path === path && file.vault === vault && vault.getFileByPath(path!) === file);
  let used = false;
  return {
    enabled: current() && ready(),
    run(): unknown {
      if (used || !current() || !ready()) { throw new Error("This image action's pane, file or scene changed. Open its menu again."); }
      used = true;
      return action(current);
    },
  };
}
