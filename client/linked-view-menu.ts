import type { App } from "./app";
import { reportError } from "./dom";
import type { Menu } from "./menu";
import { TFile } from "./vault";
import type { ItemView } from "./views";
import type { WorkspaceLeaf } from "./workspace";

export interface LinkedViewMenu {
  id: string; type: string; title: string; icon: string; direction: "horizontal" | "vertical"; markdownOnly?: boolean;
}

/** Core activations contribute to the ordinary file-menu hook, just as plugins do. */
export function registerLinkedViewMenu(app: App, definition: LinkedViewMenu): () => void {
  let active = true;
  const reference = app.workspace.on("file-menu", (value: unknown, file: unknown, source: unknown, candidate: unknown) => {
    if (!value || typeof value !== "object" || typeof (value as Menu).setSectionSubmenu !== "function" || typeof (value as Menu).addItem !== "function") { return; }
    const menu = value as Menu;
    if (!active || source === "sidebar-context-menu" || !(file instanceof TFile) || !candidate || typeof candidate !== "object") { return; }
    const leaf = candidate as WorkspaceLeaf, workspace = app.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter;
    if (leaf.workspace !== workspace || typeof leaf.getRoot !== "function" || !leaf.isVisible?.() || definition.markdownOnly && file.extension.toLowerCase() !== "md") { return; }
    const view = leaf.view, parent = leaf.parent, tree = leaf.getRoot(), path = file.path, document = view.containerEl.ownerDocument;
    const provider = app.core.getEnabledPluginById(definition.id), creator = workspace.registeredViewCreators[definition.type];
    const current = (): boolean => active && app.workspace === workspace && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
      && Boolean(root) && !app.changingVault && !app.core.busy && !workspace.isChangingFiles && !workspace.isChangingLayout
      && app.core.isEnabled(definition.id) && app.core.getEnabledPluginById(definition.id) === provider && Boolean(creator) && workspace.registeredViewCreators[definition.type] === creator
      && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree && leaf.isVisible()
      && view.containerEl.isConnected && view.containerEl.ownerDocument === document && (view as ItemView & { file?: TFile | null }).file === file
      && file.path === path && vault.getFileByPath(path) === file;
    if (!current()) { return; }
    menu.setSectionSubmenu("view.linked", { title: "Open linked view", icon: "lucide-link" });
    menu.addItem(item => item.setSection("view.linked").setTitle(definition.title).setIcon(definition.icon).onClick(() => {
      if (!current()) { throw new Error("The note, pane or linked view provider changed. Reopen its menu."); }
      return workspace.openLinkedView(leaf, definition.type, definition.direction);
    }));
  });
  return () => { active = false; reference.emitter.offref(reference); };
}

export function hasLinkedGroup(view: ItemView): boolean { return Boolean(view.app.workspace.getGroup?.(view.leaf)); }

export function unlinkedNavigationCurrent(view: ItemView, file: TFile): () => boolean {
  const app = view.app, workspace = app.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter;
  const leaf = view.leaf, parent = leaf.parent, tree = leaf.getRoot(), document = view.containerEl.ownerDocument, path = file.path;
  return () => app.workspace === workspace && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
    && !app.changingVault && !app.core.busy && !workspace.isChangingFiles && !workspace.isChangingLayout && !hasLinkedGroup(view) && !leaf.pinned
    && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && view.isLoaded && leaf.parent === parent && leaf.getRoot() === tree && view.containerEl.isConnected && view.containerEl.ownerDocument === document
    && workspace.getActiveFile() === file && file.path === path && vault.getFileByPath(path) === file;
}

/** A follower may be pinned; explicit group navigation still follows its source. */
export function linkedNavigationCurrent(view: ItemView, source: WorkspaceLeaf, file: TFile, navigationCurrent: () => boolean = () => true): () => boolean {
  const app = view.app, workspace = app.workspace, vault = app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const leaf = view.leaf, parent = leaf.parent, tree = leaf.getRoot(), document = view.containerEl.ownerDocument;
  const sourceView = source.view, sourceParent = source.parent, sourceTree = source.getRoot(), sourceDocument = sourceView.containerEl.ownerDocument, path = file.path;
  const group = workspace.getGroup(source), type = view.getViewType(), creator = workspace.registeredViewCreators[type];
  return () => Boolean(group) && navigationCurrent() && app.workspace === workspace && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
    && !app.changingVault && !app.core.busy && !workspace.isChangingFiles && !workspace.isChangingLayout && workspace.registeredViewCreators[type] === creator
    && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && view.isLoaded && leaf.parent === parent && leaf.getRoot() === tree && view.containerEl.isConnected && view.containerEl.ownerDocument === document
    && workspace.getLeafById(source.id) === source && source.view === sourceView && source.parent === sourceParent && source.getRoot() === sourceTree && sourceView.isLoaded
    && sourceView.containerEl.isConnected && sourceView.containerEl.ownerDocument === sourceDocument && (sourceView as ItemView & { file?: TFile | null }).file === file
    && workspace.getGroup(leaf) === group && workspace.getGroup(source) === group && file.path === path && vault.getFileByPath(path) === file;
}

/** Group changes synchronize a bound view; ordinary global-follow handlers remain separate. */
export function bindLinkedViewFollowing(view: ItemView, apply: (source: WorkspaceLeaf, file: TFile, current: () => boolean) => unknown, unlinked: () => void): () => void {
  const workspace = view.app.workspace, leaf = view.leaf; let generation = 0, previous = workspace.getGroup?.(leaf) ?? null, disposed = false;
  const synchronize = (): void => {
    const token = ++generation, group = workspace.getGroup?.(leaf) ?? null, prior = previous; previous = group;
    if (disposed || !view.isLoaded || leaf.view !== view || !view.containerEl.isConnected || view.app.workspace !== workspace) { return; }
    if (!group) { if (prior) { unlinked(); } return; }
    const source = workspace.getGroupLeaves(group).find(candidate => candidate !== leaf && (candidate.view as ItemView & { file?: unknown }).file instanceof TFile);
    const file = source && (source.view as ItemView & { file?: TFile | null }).file;
    if (!source || !file) { return; }
    const current = linkedNavigationCurrent(view, source, file, () => !disposed && generation === token);
    if (!current()) { return; }
    try { Promise.resolve(apply(source, file, current)).catch(error => { if (current()) { reportError(error); } }); }
    catch (error) { if (current()) { reportError(error); } }
  };
  const refs = [workspace.on("layout-ready", synchronize), workspace.on("layout-change", () => { if ((workspace.getGroup?.(leaf) ?? null) !== previous) { synchronize(); } })];
  if (typeof leaf.on === "function") { refs.push(leaf.on("group-change", synchronize)); }
  return () => { disposed = true; generation++; refs.forEach(reference => reference.emitter.offref(reference)); };
}
