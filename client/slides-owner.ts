import type { App } from "./app";
import type { Slides } from "./slides";
import type { TFile } from "./vault";
import type { WorkspaceLeaf } from "./workspace";

export interface SlidesOwner {
  readonly app: App;
  readonly file: TFile;
  readonly document: Document;
  readonly leaf?: WorkspaceLeaf;
  current(): boolean;
}

/** Checking an offer inspects ownership only: no source reads, parsing, focus or saves. */
export function captureSlidesOwner(slides: Slides, file: TFile, document: Document, leaf?: WorkspaceLeaf, command = false): SlidesOwner | null {
  const { app } = slides, workspace = app.workspace, vault = app.vault, core = app.core, generation = slides.generation;
  const root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly, path = file.path, fileParent = file.parent;
  const mainDocument = workspace.rootSplit.containerEl.ownerDocument, hostWindow = workspace.windows.find(win => win.surface?.document === document), hostSurface = hostWindow?.surface;
  if (document !== mainDocument && !hostWindow) { return null; }
  const active = workspace.activeLeaf, view = leaf?.view, parent = leaf?.parent, tree = leaf?.getRoot(), pinned = leaf?.pinned, group = leaf ? workspace.getGroup(leaf) : null;
  const viewFile = (view as { file?: unknown } | undefined)?.file, creator = view ? workspace.registeredViewCreators[view.getViewType()] : undefined;
  const windowTree = tree as (NonNullable<typeof tree> & { surface?: { isClosed(): boolean } | null; closeRequested?: boolean; releasing?: boolean }) | undefined, surface = windowTree?.surface;
  const current = (): boolean => app.workspace === workspace && app.vault === vault && app.core === core && slides.generation === generation
    && Boolean(root) && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
    && !app.changingVault && !core.busy && !workspace.isChangingLayout && !workspace.isChangingFiles
    && core.isEnabled("slides") && core.getEnabledPluginById("slides") === slides
    && file.vault === vault && file.path === path && file.parent === fileParent && file.extension.toLowerCase() === "md" && vault.getFileByPath(path) === file
    && Boolean(document.defaultView) && !document.defaultView?.closed
    && (hostWindow ? workspace.windows.includes(hostWindow) && !hostWindow.closeRequested && !hostWindow.releasing && hostWindow.surface === hostSurface && Boolean(hostSurface && hostSurface.document === document && !hostSurface.isClosed()) : workspace.rootSplit.containerEl.ownerDocument === mainDocument && document === mainDocument)
    && (!command || workspace.activeLeaf === active && workspace.getActiveFile() === file)
    && (!leaf || leaf.workspace === workspace && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree
      && !leaf.isBusy && workspace.canUseLeaf(leaf) && leaf.isVisible() && leaf.pinned === pinned && workspace.getGroup(leaf) === group
      && Boolean(view?.isLoaded) && Boolean(view?.containerEl.isConnected) && view?.containerEl.ownerDocument === document
      && (view as { file?: unknown }).file === viewFile && workspace.registeredViewCreators[view!.getViewType()] === creator
      && !windowTree?.closeRequested && !windowTree?.releasing && windowTree?.surface === surface && (!windowTree || !("surface" in windowTree) || Boolean(surface && !surface.isClosed())));
  return current() ? { app, file, document, leaf, current } : null;
}

export interface SlidesSource {
  readonly owner: SlidesOwner;
  current(): boolean;
  read(): Promise<string>;
}

/** Capture the offered note's own live buffer, otherwise read its real saved content. */
export function captureSlidesSource(owner: SlidesOwner): SlidesSource {
  if (!owner.current()) { throw new Error("This presentation's source or window changed. Start it again."); }
  const { app, file } = owner, workspace = app.workspace, path = file.path;
  const session = workspace.sessions.get(path), saved = session?.document, sessionText = session?.text;
  const view = owner.leaf?.view as { file?: TFile | null; getViewData?(): string; editor?: { cm?: { state?: { doc?: unknown; selection?: { eq(other: unknown): boolean } } } } } | undefined;
  const sourceView = view?.file === file && typeof view.getViewData === "function" ? view : undefined;
  const text = sourceView ? sourceView.getViewData!() : sessionText;
  const editor = sourceView?.editor, cm = editor?.cm, editorState = cm?.state, editorDocument = editorState?.doc;
  const editorSelection = typeof editorState?.selection?.eq === "function" ? editorState.selection : undefined;
  const { size, mtime, ctime } = file.stat;
  if (text !== undefined && typeof text !== "string") { throw new Error("The presentation source must be Markdown text."); }
  const current = (): boolean => owner.current() && workspace.sessions.get(path) === session && session?.document === saved && session?.text === sessionText
    && (!sourceView || sourceView.getViewData!() === text) && sourceView?.editor === editor && editor?.cm === cm
    && (!editorState || cm?.state?.doc === editorDocument && (!editorSelection || cm?.state?.selection?.eq?.(editorSelection) === true))
    && file.stat.size === size && file.stat.mtime === mtime && file.stat.ctime === ctime;
  return { owner, current, async read(): Promise<string> {
    if (!current()) { throw new Error("This presentation's note changed before it could be read. Start it again."); }
    const content = text ?? await app.vault.cachedRead(file);
    if (!current()) { throw new Error("This presentation's source changed while it was loading. Start it again."); }
    return content;
  } };
}
