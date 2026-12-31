import { Facet, Prec, type Extension } from "@codemirror/state";
import { EditorView, keymap, type KeyBinding } from "@codemirror/view";
import { indentLess, indentMore } from "@codemirror/commands";

/** Additional application ownership/suggestion checks; standalone editors need only CM's guards. */
export const editorIndentationPermission = Facet.define<() => boolean, readonly (() => boolean)[]>({ combine: values => values });
function available(view: EditorView): boolean {
  return !view.state.readOnly && view.state.facet(EditorView.editable) && !view.composing && !view.compositionStarted
    && view.state.facet(editorIndentationPermission).every(current => current());
}
export const editorIndentKeymap: readonly KeyBinding[] = [{ key: "Tab", run: view => {
  if (!available(view)) { return false; } indentMore(view); return true;
}, shift: view => {
  if (!available(view)) { return false; } indentLess(view); return true;
} }];
/** Popup, completion, table and plugin bindings get first refusal. */
export const editorIndentationKeys: Extension = Prec.lowest(keymap.of(editorIndentKeymap));
