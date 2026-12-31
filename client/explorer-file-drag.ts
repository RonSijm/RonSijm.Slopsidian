import type { App } from "./app";
import { MAX_EXPLORER_SELECTION, type ExplorerOpenSelection } from "./file-explorer-model";
import { captureFileMove } from "./file-move";
import { openFileCopy } from "./file-copy-modal";
import { leafMenuIntent } from "./leaf-menu-intent";
import { eligibleMoveFolder } from "./file-move-model";
import { EXPLORER_FILE_DRAG, publishExplorerNoteDrag, type ExplorerNoteDrag, type ExplorerFileDropAction } from "./explorer-note-drag";
import { TAbstractFile, TFolder } from "./vault";
import type { WorkspaceLeaf } from "./workspace";

export interface MixedExplorerDragSource {
  readonly source: object;
  readonly plan: ExplorerOpenSelection<TAbstractFile>;
  readonly document: Document;
  readonly leaf?: WorkspaceLeaf;
  /** Live gesture ownership; it may end normally before the queued review opens. */
  readonly gestureCurrent: () => boolean;
  /** Monotonic selection intent and original owner, also valid during its own acknowledged move. */
  readonly leaseCurrent: () => boolean;
  readonly refused?: (message: string) => void;
}

/** Platform copy intent belongs to the exact accepted drop, so it may change during a gesture. */
export function explorerFileDropAction(event: Pick<DragEvent, "ctrlKey" | "altKey">, platform = globalThis.navigator?.platform ?? ""): ExplorerFileDropAction {
  return (/Mac|iPhone|iPad/.test(platform) ? event.altKey : event.ctrlKey) ? "copy" : "move";
}

/** Mixed gestures carry only an app-local token; ordinary reviewed FileManager paths own all storage. */
export function beginMixedExplorerDrag(app: App, transfer: DataTransfer, source: MixedExplorerDragSource): ExplorerNoteDrag | null {
  const plan = source.plan;
  if (!plan.items.length || plan.items.length > MAX_EXPLORER_SELECTION || plan.items.some(item => item.path !== item.file.path)) { return null; }
  let phase: "dragging" | "offered" | "reviewed" | "retired" = "dragging";
  let destination: TFolder | null = null, destinationCurrent: () => boolean = () => true, action: ExplorerFileDropAction = "move";
  const captured = captureFileMove(app, plan.items.map(item => item.file), source.document, source.leaf,
    () => phase !== "retired" && source.leaseCurrent() && destinationCurrent());
  if (!captured?.current()) { return null; }
  const refuse = (): void => { phase = "retired";source.refused?.("The dragged files or destination changed. Select the files and review the transfer again."); };
  const drag: ExplorerNoteDrag = {
    source: source.source,leaf: source.leaf,root: app.vault.rootPath!,token: crypto.randomUUID(),mime: EXPLORER_FILE_DRAG,plan,cleanups: new Set(),
    current: () => phase === "dragging" && source.gestureCurrent() && captured.current(),
    leaseCurrent: source.leaseCurrent,
    acceptDrop: (folder, current, choice = "move") => {
      if (!["move", "copy"].includes(choice) || !drag.current() || !eligibleExplorerDropFolder(app, drag, folder) || !current()) { refuse();return false; }
      destination = folder;destinationCurrent = current;action = choice;phase = "offered";return true;
    },
    review: (folder, current) => {
      if (phase !== "offered" || destination !== folder || destinationCurrent !== current || !current() || !captured.current()) { refuse();return; }
      phase = "reviewed";
      try { if (action === "copy") { openFileCopy(captured, folder); } else { captured.open(folder); } } catch { refuse(); }
    },
  };
  drag.cleanups.add(() => { if (phase === "dragging") { phase = "retired"; } });
  try {
    transfer.clearData("text/plain");transfer.clearData("text/uri-list");
    transfer.effectAllowed = "copyMove";transfer.setData(EXPLORER_FILE_DRAG, drag.token);
    publishExplorerNoteDrag(app, drag);return drag;
  } catch { refuse();return null; }
}

export function eligibleExplorerDropFolder(app: App, drag: ExplorerNoteDrag, folder: TFolder): boolean {
  return drag.root === app.vault.rootPath && !app.vault.readOnly && folder instanceof TFolder && folder.vault === app.vault
    && app.vault.getFolderByPath(folder.path) === folder
    && eligibleMoveFolder(drag.plan.items.map(item => ({path:item.path,kind:item.file instanceof TFolder ? "folder" : "file"})), folder.path);
}

/** A receiving surface is independent of its own selection and permits this operation's file barrier. */
export function captureExplorerDropTarget(app: App, folder: TFolder, surface: HTMLElement, owned: () => boolean, leaf?: WorkspaceLeaf): () => boolean {
  const vault = app.vault,workspace = app.workspace,core = app.core,root = vault.rootPath,node = vault.getRoot(),adapter = vault.adapter,adapterOwner = vault.getAdapterOwner(),configDir = vault.configDir;
  const document = surface.ownerDocument,win = document.defaultView,path = folder.path,parent = folder.parent,provider = core.getPluginById("file-explorer");
  const view = leaf?.view,tabs = leaf?.parent,tree = leaf?.getRoot(),pinned = leaf?.pinned,group = leaf ? workspace.getGroup(leaf) : null,intent = leafMenuIntent(leaf);
  let retired = false;
  return () => {
    if (retired) { return false; }
    const current = owned() && app.vault === vault && app.workspace === workspace && app.core === core && vault.rootPath === root
      && vault.getRoot() === node && vault.adapter === adapter && vault.getAdapterOwner() === adapterOwner && vault.configDir === configDir && !vault.readOnly && !app.changingVault && !workspace.isChangingLayout && !core.busy
      && core.isEnabled("file-explorer") && core.getPluginById("file-explorer") === provider && surface.isConnected && surface.ownerDocument === document
      && document.defaultView === win && Boolean(win) && !win?.closed && surface.checkVisibility()
      && folder.path === path && folder.parent === parent && vault.getFolderByPath(path) === folder
      && (!leaf || workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === tabs && leaf.getRoot() === tree
        && leafMenuIntent(leaf) === intent && leaf.pinned === pinned && workspace.getGroup(leaf) === group && leaf.isVisible() && Boolean(view?.isLoaded) && view?.containerEl.ownerDocument === document);
    if (!current) { retired = true; }return current;
  };
}
