import { Transaction, type ChangeSpec } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import type { Menu } from "./menu";
import type { MarkdownView } from "./workspace";
import { canFormatMarkdownView } from "./editor-formatting-menu";
import { markdownContextAt, type MarkdownContextToken } from "./markdown-context";
import { captureMarkdownLinkContext, setLinkContextSource } from "./link-context-menu";

/** Metadata and source tokens use raw offsets; CodeMirror positions use its logical line separator. */
export function markdownRawPosition(text: string, offset: number): { line: number; ch: number } {
  if (!Number.isInteger(offset) || offset < 0 || offset > text.length) { throw new Error("This Markdown source position is unavailable."); }
  let line = 0, from = 0;
  for (let at = 0; at < offset; at++) { if (text[at] === "\n") { line++; from = at + 1; } }
  return { line, ch: offset - from };
}
export function markdownRawOffset(text: string, position: { line: number; ch: number }): number {
  if (!Number.isInteger(position.line) || position.line < 0 || !Number.isInteger(position.ch) || position.ch < 0) { throw new Error("This editor position is unavailable."); }
  let line = 0, from = 0;
  while (line < position.line) { const next = text.indexOf("\n", from); if (next < 0) { throw new Error("This editor line is unavailable."); } from = next + 1; line++; }
  const end = text.indexOf("\n", from), length = (end < 0 ? text.length : end) - from;
  if (position.ch > length) { throw new Error("This editor column is unavailable."); }
  return from + position.ch;
}

export function editorContextToken(view: MarkdownView, event: MouseEvent): MarkdownContextToken | null {
  const cm = view.editor.cm, content = cm.contentDOM, target = event.target as Node | null;
  if (!target || !content.contains(target)) { return null; }
  const offset = event.clientX === 0 && event.clientY === 0 ? cm.state.selection.main.head : cm.posAtCoords({ x: event.clientX, y: event.clientY });
  if (offset === null) { return null; }
  const text = view.editor.getValue(), raw = markdownRawOffset(text, view.editor.offsetToPos(offset));
  return markdownContextAt(text, raw);
}

/** The original operation removes the clicked reference and its first definition, never unrelated references. */
export function deleteEditorFootnote(view: MarkdownView, token: MarkdownContextToken, current: () => boolean): boolean {
  if (!current() || !canFormatMarkdownView(view) || token.type !== "footref" || !token.footnote) { throw new Error("This footnote or editor changed. Open its menu again."); }
  const text = view.editor.getValue(), actual = markdownContextAt(text, token.from);
  if (!actual || actual.type !== "footref" || actual.from !== token.from || actual.to !== token.to || actual.text !== token.text
    || actual.footnote?.from !== token.footnote.from || actual.footnote.to !== token.footnote.to) { throw new Error("This footnote's reference or definition changed."); }
  let from = token.footnote.from;
  if (from && text[from - 1] === "\n") { from -= text[from - 2] === "\r" ? 2 : 1; }
  const ranges = [{ from: token.from, to: token.to }, { from, to: token.footnote.to }].sort((a, b) => a.from - b.from);
  const merged: { from: number; to: number }[] = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (previous && range.from <= previous.to) { previous.to = Math.max(previous.to, range.to); } else { merged.push({ ...range }); }
  }
  const changes: ChangeSpec[] = merged.map(range => ({ from: view.editor.posToOffset(markdownRawPosition(text, range.from)), to: view.editor.posToOffset(markdownRawPosition(text, range.to)), insert: "" }));
  view.editor.cm.dispatch({ changes, annotations: [Transaction.userEvent.of("delete.footnote"), isolateHistory.of("full")] });
  if (view.app.workspace.activeLeaf === view.leaf && canFormatMarkdownView(view)) { view.editor.focus(); }
  return true;
}

/** Compose only the clicked syntax owner's actions; parsing/composition never changes focus or selection. */
export function appendMarkdownTokenMenu(menu: Menu, view: MarkdownView, event: MouseEvent, current: () => boolean): MarkdownContextToken | null {
  const token = editorContextToken(view, event);
  if (!token || !view.file) { return null; }
  const source = captureMarkdownLinkContext(view);
  setLinkContextSource(menu, { ...source, destination: token.target });
  menu.addSections(["open", "selection", "action", "info"]);
  if (token.type === "internal-link" || token.type === "external-link" || token.type === "tag") {
    menu.addItem(item => item.setSection("selection").setTitle(token.type === "tag" ? "Edit tag" : "Edit link").setIcon("text-cursor-input").onClick(() => {
      if (!current() || !source.current()) { throw new Error("This clicked token or editor changed. Open its menu again."); }
      const text = view.editor.getValue(), from = markdownRawPosition(text, token.editFrom), to = markdownRawPosition(text, token.editTo);
      view.app.workspace.setActiveLeaf(view.leaf, { focus: false });
      view.editor.setSelection(from, to); view.editor.focus();
    }));
  }
  if (token.type === "internal-link") { view.app.workspace.handleLinkContextMenu(menu, token.text, view.file.path, view.leaf); }
  else if (token.type === "external-link" || token.type === "external-ref-link") { if (token.href ?? token.text) { view.app.workspace.handleExternalLinkContextMenu(menu, token.href ?? token.text); } }
  else if (token.type === "footref" && token.footnote) {
    menu.addItem(item => item.setSection("action").setTitle("Delete footnote and reference").setIcon("file-signature").setDisabled(!canFormatMarkdownView(view))
      .onClick(() => deleteEditorFootnote(view, token, current)));
  }
  return token;
}
