import { EditorSelection, EditorState, Prec, Transaction, type Extension, type TransactionSpec } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import type { MarkdownView } from "./workspace";
import { reportError } from "./dom";
import { captureEditorInput } from "./editor-input-owner";
import { editorNoteDragOver, editorNoteDrop, insertEditorDrop } from "./editor-note-drop";
import { convertEditorHtml, EDITOR_PASTE_LIMITS } from "./editor-paste-html";
import { embeddedImagePaste } from "./editor-paste-images";

/** Native qm/pc: URL construction, no literal spaces, and no executable scheme. */
export function editorPasteUrl(value: string): boolean {
  if (!value || value.includes(" ")) { return false; }
  try { return !["javascript:", "vbscript:", "data:"].includes(new URL(value).protocol); } catch { return false; }
}

export function editorTransferText(transfer: Pick<DataTransfer, "getData" | "files">, document: Document, convertHtml = true, plainText = false): { text: string; converted: boolean } {
  const plain = transfer.getData("text/plain"), html = plainText ? "" : transfer.getData("text/html"), markdown = plainText ? "" : transfer.getData("text/markdown");
  const copiedMarkdown = Boolean(html.includes("<!-- obsidian -->") && plain);
  let converted = !copiedMarkdown ? markdown : "";
  if (!converted && !copiedMarkdown && html && convertHtml) {
    // The existing ancestor image-file handler owns this clipboard shape.
    if (transfer.files.length && /^\s*<img\b[^>]+>\s*$/i.test(html)) { return { text: plain, converted: false }; }
    converted = convertEditorHtml(html, document);
  }
  const uri = plainText ? "" : transfer.getData("text/uri-list");
  if (!converted && !copiedMarkdown && !html && uri && plain && uri.toLowerCase() !== plain.toLowerCase()) {
    let same = false; try { same = decodeURIComponent(uri.toLowerCase()) === plain.toLowerCase(); } catch { /* A malformed URI must not break ordinary paste. */ }
    if (!same && editorPasteUrl(uri)) {
      let image = false; try { image = ["bmp", "png", "jpg", "jpeg", "gif", "svg", "webp", "avif"].includes(new URL(uri).pathname.split(".").at(-1) ?? ""); } catch { /* URL recognition already declined malformed input. */ }
      converted = `${image ? "!" : ""}[${plain}](${uri})`;
    }
  }
  const text = converted || plain || uri;
  if (text.length > EDITOR_PASTE_LIMITS.text) { throw new Error("This paste is too large. Paste a smaller selection."); }
  return { text, converted: Boolean(converted || !plain && uri) };
}

export function editorPastePlan(state: EditorState, transfer: Pick<DataTransfer, "getData" | "files">, document: Document, convertHtml = true, plainText = false): TransactionSpec | null {
  const { text, converted } = editorTransferText(transfer, document, convertHtml, plainText);
  const ranges = state.selection.ranges;
  if (ranges.some(range => !range.empty) && ranges.every(range => range.empty || state.doc.lineAt(range.from).number === state.doc.lineAt(range.to).number)) {
    const normalized = text.replace(/\r\n?/g, "\n"), lines = normalized.split("\n");
    const urls = !normalized.includes("\n") && editorPasteUrl(normalized) ? ranges.map(() => normalized)
      : lines.length === ranges.length && lines.every(editorPasteUrl) ? lines : null;
    if (urls) {
      if (ranges.reduce((length, range, index) => length + urls[index].length + (range.empty ? 0 : range.to - range.from + 4), 0) > EDITOR_PASTE_LIMITS.text) { throw new Error("This paste would create too much text across the selections."); }
      return { changes: ranges.map((range, index) => ({ from: range.from, to: range.to, insert: range.empty ? urls[index] : `[${state.sliceDoc(range.from, range.to)}](${urls[index]})` })), annotations: [Transaction.userEvent.of("input.paste"), isolateHistory.of("full")] };
    }
  }
  if (!converted) { return null; }
  if (text.length * ranges.length > EDITOR_PASTE_LIMITS.text) { throw new Error("This paste would create too much text across the selections."); }
  return { ...state.replaceSelection(text.replace(/\r\n?|\n/g, state.lineBreak)), annotations: [Transaction.userEvent.of("input.paste"), isolateHistory.of("full")], scrollIntoView: true };
}

interface PlainPaste { readonly document: Document; readonly doc: EditorState["doc"]; readonly selection: EditorSelection; readonly at: number }
const plainPastes = new WeakMap<EditorView, PlainPaste>();

export function handleEditorPaste(event: ClipboardEvent, view: EditorView, owner: MarkdownView): boolean {
  const intent = plainPastes.get(view); plainPastes.delete(view);
  if (event.defaultPrevented) { return true; }
  if (!view.hasFocus) { event.preventDefault(); return true; }
  const current = captureEditorInput(view, owner);
  if (!current) { event.preventDefault(); return true; }
  owner.app.workspace.trigger("editor-paste", event, owner.editor, owner);
  if (event.defaultPrevented) { return true; }
  if (!current()) { event.preventDefault(); return true; }
  if (!event.clipboardData) { return false; }
  const plain = Boolean(intent && Date.now() - intent.at < 1000 && intent.document === view.dom.ownerDocument && intent.doc === view.state.doc && intent.selection.eq(view.state.selection));
  const convertHtml = owner.app.vault.getConfig("autoConvertHtml") !== false, transfer = event.clipboardData;
  const html = transfer.getData("text/html");
  if (!plain && convertHtml && !transfer.files.length && !transfer.getData("text/markdown") && !(html.includes("<!-- obsidian -->") && transfer.getData("text/plain"))) {
    const images = embeddedImagePaste(html, view.dom.ownerDocument);
    if (images) {
      event.preventDefault();
      if (!current()) { return true; }
      void owner.app.attachments.importEmbeddedImages(owner, images, current).catch(reportError);
      return true;
    }
  }
  const plan = editorPastePlan(view.state, transfer, view.dom.ownerDocument, convertHtml, plain);
  if (!current()) { event.preventDefault(); return true; }
  if (!plan) { return false; }
  event.preventDefault(); view.dispatch(plan); return true;
}

export function handleEditorDrop(event: DragEvent, view: EditorView, owner: MarkdownView): boolean {
  if (event.defaultPrevented) { return true; }
  const current = captureEditorInput(view, owner);
  if (!current) { event.preventDefault(); return true; }
  owner.app.workspace.trigger("editor-drop", event, owner.editor, owner);
  if (event.defaultPrevented) { return true; }
  if (!current()) { event.preventDefault(); return true; }
  if (editorNoteDrop(event, view, owner)) { return true; }
  if (!event.dataTransfer || event.shiftKey || event.dataTransfer.files.length) { return false; }
  const { text, converted } = editorTransferText(event.dataTransfer, view.dom.ownerDocument, owner.app.vault.getConfig("autoConvertHtml") !== false);
  if (!converted) { return false; }
  event.preventDefault(); const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (at === null || !Number.isSafeInteger(at) || at < 0 || at > view.state.doc.length || !current()) { return true; }
  insertEditorDrop(view, owner, text, at, current);
  return true;
}

export function editorDocumentHandlers(owner: MarkdownView) {
  return {
    keydown(event: KeyboardEvent, view: EditorView): boolean {
      plainPastes.delete(view);
      if (!event.defaultPrevented && !event.isComposing && event.keyCode !== 229 && !event.altKey && event.shiftKey && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v" && captureEditorInput(view, owner)) {
        plainPastes.set(view, { document: view.dom.ownerDocument, doc: view.state.doc, selection: view.state.selection, at: Date.now() });
      }
      return false;
    },
    keyup(event: KeyboardEvent, view: EditorView): boolean { if (event.key.toLowerCase() === "v") { plainPastes.delete(view); } return false; },
    blur(_event: FocusEvent, view: EditorView): boolean { plainPastes.delete(view); return false; },
    paste(event: ClipboardEvent, view: EditorView): boolean { try { return handleEditorPaste(event, view, owner); } catch (error) { event.preventDefault(); reportError(error); return true; } },
    dragover(event: DragEvent, view: EditorView): boolean {
      if (editorNoteDragOver(event, view, owner)) { return true; }
      const transfer = event.dataTransfer;
      if (event.defaultPrevented || !transfer || transfer.types.includes("Files") || !transfer.types.some(type => ["text/html", "text/markdown", "text/uri-list"].includes(type))) { return false; }
      event.preventDefault(); transfer.dropEffect = captureEditorInput(view, owner) ? "copy" : "none"; return true;
    },
    drop(event: DragEvent, view: EditorView): boolean { try { return handleEditorDrop(event, view, owner); } catch (error) { event.preventDefault(); reportError(error); return true; } },
  };
}

/** Plugin handlers keep their precedence; native attachment capture runs first. */
export function editorDocumentInput(owner: MarkdownView): Extension {
  return Prec.low(EditorView.domEventHandlers(editorDocumentHandlers(owner)));
}
