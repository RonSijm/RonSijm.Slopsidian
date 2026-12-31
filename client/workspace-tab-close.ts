import type { Workspace, WorkspaceLeaf } from "./workspace";
import { FileView, TextFileView } from "./views";

export type TabCloseMode = "others" | "after" | "all" | "window-others";
export const tabCloseCommands = [
  { id: "workspace:close-others", name: "Close all other tabs", mode: "window-others" },
  { id: "workspace:close-tab-group", name: "Close this tab group", mode: "all" },
  { id: "workspace:close-others-tab-group", name: "Close others in tab group", mode: "others" },
] as const;
export interface TabCloseAction {
  readonly count: number;
  readonly includesOwner: boolean;
  run(): Promise<number>;
}

/** Freeze the offered tabs; later changes can refuse the action, never broaden its targets. */
export function createTabCloseAction(workspace: Workspace, owner: WorkspaceLeaf, mode: TabCloseMode): TabCloseAction | null {
  if (!["others", "after", "all", "window-others"].includes(mode)) { throw new Error("Choose a supported tab closing action."); }
  if (!workspace.layoutReady || !workspace.canCloseLeaf(owner) || owner.isBusy || workspace.app.core.busy
    || !workspace.canMoveLeaf(owner, owner.parent, owner.parent.children.length)) { return null; }
  const tree = owner.getRoot();
  if (tree === workspace.leftSplit || tree === workspace.rightSplit) { return null; }
  const app = workspace.app, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const main = workspace.rootSplit, left = workspace.leftSplit, right = workspace.rightSplit;
  const scope = mode === "window-others" ? workspace.leaves().filter(leaf => leaf.getRoot() === tree) : [...owner.parent.children];
  const after = owner.parent.children.slice(owner.parent.children.indexOf(owner) + 1);
  const targets = scope.filter(leaf => !leaf.pinned && (mode === "all" || leaf !== owner) && (mode !== "after" || after.includes(leaf)));
  if (!targets.length || scope.some(leaf => !workspace.canCloseLeaf(leaf) || leaf.isBusy)) { return null; }
  const tabs = scope.map(leaf => {
    const view = leaf.view, file = view instanceof FileView ? view.file : null;
    return { leaf, view, file, path: file?.path, parent: leaf.parent, pinned: leaf.pinned, group: workspace.getGroup(leaf),
      session: leaf.session, document: view.containerEl.ownerDocument, loaded: view.isLoaded };
  });
  const parents = [...new Set(scope.map(leaf => leaf.parent))].map(parent => ({ parent, children: [...parent.children] }));
  const completed = new Set<WorkspaceLeaf>();
  let closing: WorkspaceLeaf | null = null, started = false;
  const current = (): boolean => app.workspace === workspace && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot
    && vault.adapter === adapter && vault.readOnly === readOnly && workspace.rootSplit === main && workspace.leftSplit === left && workspace.rightSplit === right
    && !app.changingVault && !app.core.busy && workspace.layoutReady && !workspace.isChangingLayout && !workspace.isChangingFiles
    && (mode !== "window-others" || (() => {
      const live = workspace.leaves().filter(leaf => leaf.getRoot() === tree), expected = scope.filter(leaf => !completed.has(leaf));
      return live.length === expected.length && live.every((leaf, index) => leaf === expected[index]);
    })())
    && parents.every(({ parent, children }) => {
      const expected = children.filter(leaf => !completed.has(leaf));
      return parent.children.length === expected.length && parent.children.every((leaf, index) => leaf === expected[index]);
    })
    && tabs.every(({ leaf, view, file, path, parent, pinned, group, session, document, loaded }) => completed.has(leaf) || (
      workspace.getLeafById(leaf.id) === leaf && leaf.workspace === workspace && leaf.parent === parent && leaf.getRoot() === tree && leaf.view === view
      && leaf.pinned === pinned && workspace.getGroup(leaf) === group && leaf.session === session && view.isLoaded === loaded
      && view.containerEl.isConnected && view.containerEl.ownerDocument === document && Boolean(document.defaultView) && !document.defaultView?.closed
      && (!(view instanceof FileView) || view.file === file && (!file || file.path === path && file.vault === vault && vault.getFileByPath(path!) === file))
      && (leaf === closing || !leaf.isBusy && workspace.canCloseLeaf(leaf))
    ));
  const requireCurrent = (): void => { if (!current()) { throw new Error("The offered tabs, pins, files or workspace changed. Reopen the tab actions."); } };
  const requireSaved = (): void => {
    requireCurrent();
    if (targets.some(leaf => !completed.has(leaf) && (leaf.session?.dirty || leaf.view instanceof TextFileView && !leaf.view.isReadOnly && leaf.view.hasUnsavedChanges))) {
      throw new Error("A tab changed after close preparation. Keep the new draft and reopen the tab actions.");
    }
  };
  return {
    count: targets.length, includesOwner: targets.includes(owner),
    run(): Promise<number> {
      if (started) { return Promise.reject(new Error("This tab closing action was already used. Reopen the tab actions.")); }
      started = true;
      const execute = async (): Promise<number> => {
        const prepared: typeof tabs = [];
        try {
          requireCurrent();
          for (const leaf of targets) {
            const snapshot = tabs.find(tab => tab.leaf === leaf)!;
            requireCurrent(); await leaf.session?.save(); requireCurrent();
            // Record the owned preparation before awaiting its hook, so refusal is cancelled too.
            prepared.push(snapshot); await snapshot.view.prepareClose(); requireCurrent();
          }
          requireSaved();
          for (const leaf of targets) {
            requireSaved(); closing = leaf;
            try { await workspace.closeLeaf(leaf, requireSaved); }
            catch (error) {
              if (!workspace.leaves().includes(leaf) && !leaf.view.isLoaded) { completed.add(leaf); }
              throw error;
            }
            finally { closing = null; }
            completed.add(leaf);
          }
          return completed.size;
        } catch (error) {
          if (completed.size) { throw new Error(`Closed ${completed.size} of ${targets.length} offered tabs before a later close was refused. Remaining tabs were kept.`, { cause: error }); }
          throw error;
        } finally {
          for (const { leaf, view } of prepared) {
            if (!completed.has(leaf) && leaf.view === view && workspace.getLeafById(leaf.id) === leaf) { view.cancelPreparedClose(); }
          }
        }
      };
      return workspace.track(execute());
    },
  };
}
