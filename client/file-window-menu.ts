import type { App } from "./app";
import { Menu } from "./menu";
import { TFile } from "./vault";
import type { WorkspaceLeaf } from "./workspace";

const registrations = new WeakMap<App, { dispose(): void }>();

/** Use the offered file and optional visible pane, without selecting that pane while composing a menu. */
export function registerFileWindowMenu(app: App): () => void {
  registrations.get(app)?.dispose();
  const workspace = app.workspace, manager = app.fileManager;
  let disposed = false, registration: { dispose(): void };
  const alive = (): boolean => !disposed && registrations.get(app) === registration && app.workspace === workspace && app.fileManager === manager;
  const reference = workspace.on("file-menu", (value: unknown, target: unknown, _source: unknown, candidate: unknown) => {
    if (!alive() || !(value instanceof Menu) || !(target instanceof TFile)) { return; }
    const leaf = candidate as WorkspaceLeaf | null | undefined;
    if (leaf != null && (typeof leaf !== "object" || leaf.workspace !== workspace || workspace.getLeafById(leaf.id) !== leaf || !leaf.isVisible())) { return; }
    const view = leaf?.view, parent = leaf?.parent, tree = leaf?.getRoot(), doc = view?.containerEl.ownerDocument;
    const file = (view as { file?: unknown } | undefined)?.file, pinned = leaf?.pinned, group = leaf ? workspace.getGroup(leaf) : null;
    const current = (): boolean => alive() && (!leaf || workspace.canUseLeaf(leaf) && leaf.isVisible() && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree
      && leaf.pinned === pinned && workspace.getGroup(leaf) === group && Boolean(view?.isLoaded) && Boolean(view?.containerEl.isConnected)
      && view?.containerEl.ownerDocument === doc && Boolean(doc?.defaultView) && !doc?.defaultView?.closed
      && (view as { file?: unknown } | undefined)?.file === file);
    manager.addFileWindowAction(value, target, current);
  });
  registration = { dispose() {
    if (disposed) { return; }
    disposed = true; workspace.offref(reference);
    if (registrations.get(app) === registration) { registrations.delete(app); }
  } };
  registrations.set(app, registration);
  return () => registration.dispose();
}
