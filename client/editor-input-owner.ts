import { EditorView } from "@codemirror/view";
import type { MarkdownView, WorkspaceFileMutation } from "./workspace";

/** One gesture owns this exact source and selection; only its attachment transaction may admit its own file lock. */
export function captureEditorInput(view: EditorView, owner: MarkdownView): ((mutation?: WorkspaceFileMutation) => boolean) | null {
  const app = owner.app, vault = app.vault, workspace = app.workspace, leaf = owner.leaf, file = owner.file, session = owner.session;
  const root = vault.rootPath, adapter = vault.adapter, path = file?.path, core = app.core, parent = leaf.parent, tree = leaf.getRoot(), state = view.state;
  const document = view.dom.ownerDocument, source = owner.sourceEl, container = owner.containerEl, editing = owner.getEditingMode(), content = state.sliceDoc();
  const current = (mutation?: WorkspaceFileMutation): boolean => {
    const owned = Boolean(mutation && typeof mutation === "object" && typeof workspace.ownsFileMutation === "function" && workspace.ownsFileMutation(mutation) && mutation.ownsEditor(owner.editor));
    const inert = view.dom.closest("[inert]");
    return Boolean(root && file && session && app.vault === vault && app.workspace === workspace && vault.rootPath === root && vault.adapter === adapter
    && app.core === core && !vault.readOnly && !app.changingVault && !core.busy && (!workspace.isChangingFiles || owned) && !workspace.isChangingLayout
    && owner.isLoaded && owner.file === file && file.path === path && vault.getFileByPath(path!) === file && owner.session === session
    && session.originRoot === root && !session.isReloading && workspace.sessions.get(path!) === session && session.text === content
    && leaf.view === owner && workspace.getLeafById(leaf.id) === leaf && leaf.parent === parent && leaf.getRoot() === tree
    && owner.editor.cm === view && owner.getMode() === "source" && owner.getEditingMode() === editing
    && owner.sourceEl === source && owner.containerEl === container && container.contains(source) && source.ownerDocument === document
    && view.dom.ownerDocument === document && view.dom.isConnected && source.contains(view.dom)
    && (source.checkVisibility?.() ?? true) && (!inert || owned && mutation!.ownsInertRoot(inert)) && !view.composing && !view.compositionStarted
    && (!view.state.readOnly || owned) && (view.state.facet(EditorView.editable) || owned) && view.state.doc === state.doc && view.state.selection.eq(state.selection));
  };
  try { return current() ? current : null; } catch { return null; }
}
