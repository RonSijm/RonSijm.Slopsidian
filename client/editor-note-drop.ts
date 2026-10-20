import { EditorSelection, Transaction } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import type { EditorView } from "@codemirror/view";
import type { MarkdownView } from "./workspace";
import { captureEditorInput } from "./editor-input-owner";
import { consumePropertyNoteDrag, propertyNoteDragAvailable, PROPERTY_NOTE_DRAG } from "./property-note-drag";

export function editorNoteDragOver(event: DragEvent, view: EditorView, owner: MarkdownView): boolean {
  if (!event.dataTransfer?.types.includes(PROPERTY_NOTE_DRAG) || event.defaultPrevented) { return false; }
  event.preventDefault(); event.dataTransfer.dropEffect = captureEditorInput(view, owner) && propertyNoteDragAvailable(owner.app, event.dataTransfer) ? "link" : "none";
  return true;
}

/** Insert an authenticated source at the actual CM drop point in one Undo. */
export function editorNoteDrop(event: DragEvent, view: EditorView, owner: MarkdownView): boolean {
  const transfer = event.dataTransfer;
  if (!transfer?.types.includes(PROPERTY_NOTE_DRAG)) { return false; }
  if (event.defaultPrevented) { return true; }
  event.preventDefault();
  const current = captureEditorInput(view, owner); if (!current || !propertyNoteDragAvailable(owner.app, transfer)) { return true; }
  const state = view.state, at = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (at === null || !Number.isSafeInteger(at) || at < 0 || at > state.doc.length || !current()) { return true; }
  const copy = consumePropertyNoteDrag(owner.app, transfer, owner.file!.path); if (!copy) { return true; }
  insertEditorDrop(view, owner, copy.values.join(state.lineBreak), at, current, copy.current);
  return true;
}

export function insertEditorDrop(view: EditorView, owner: MarkdownView, text: string, at: number, current: () => boolean, sourceCurrent: () => boolean = () => true): void {
  if (!text || text.length > 2_000_000) { return; }
  if (!current() || !sourceCurrent()) { throw new Error("The dragged source or editor changed before its links could be inserted."); }
  const { app, leaf, session, file, sourceEl } = owner, vault = app.vault, root = vault.rootPath, adapter = vault.adapter, parent = leaf.parent, tree = leaf.getRoot(), mode = owner.getEditingMode(), document = view.dom.ownerDocument;
  app.workspace.setActiveLeaf(leaf, { focus: false });
  if (!current() || !sourceCurrent()) { throw new Error("The editor owner changed while accepting the dragged links."); }
  const insert = view.state.toText(text.replace(/\r\n?|\n/g, view.state.lineBreak)), selection = EditorSelection.single(at + insert.length);
  const transaction = view.state.update({ changes: { from: at, insert }, selection, scrollIntoView: true, annotations: [Transaction.userEvent.of("input.drop"), isolateHistory.of("full")] });
  view.dispatch(transaction);
  // Source and target validation precedes the synchronous transaction. Focus
  // only the still-live original view; a reentrant listener may retire it.
  if (app.vault === vault && vault.rootPath === root && vault.adapter === adapter && !app.changingVault && !vault.readOnly && !app.workspace.isChangingFiles && !app.workspace.isChangingLayout
    && owner.isLoaded && leaf.view === owner && owner.editor.cm === view && owner.file === file && vault.getFileByPath(file!.path) === file && owner.session === session && app.workspace.sessions.get(file!.path) === session
    && session?.text === view.state.sliceDoc() && owner.sourceEl === sourceEl && sourceEl.contains(view.dom) && (sourceEl.checkVisibility?.() ?? true) && view.dom.isConnected && view.dom.ownerDocument === document
    && app.workspace.getLeafById(leaf.id) === leaf && app.workspace.activeLeaf === leaf && leaf.parent === parent && leaf.getRoot() === tree
    && owner.getMode() === "source" && owner.getEditingMode() === mode && view.state.doc === transaction.state.doc && view.state.selection.eq(selection)) { view.focus(); }
}
