import type { EditorState, Text } from "@codemirror/state";
import { editorSearchHighlightedRanges } from "./editor-search";
import type { SyntaxNode } from "@lezer/common";

export interface LiveCodeBlockPlan {
  from: number;
  to: number;
  openingFrom: number;
  openingTo: number;
  closingFrom: number;
  closingTo: number;
  language: string;
  rawBody: string;
}

const openingFence = /^\s*(~~~+|```+)[ \t]*([\w\/+#-]*)[^\n`]*$/;
const listPrefix = /^([>\s]*)(([*+-] |(\d+)([.)] ))(?:\[(.)\] )?)?/;

/** A completed fence retains both LF boundaries; only marker-line text is hidden. */
export function liveCodeBlockPlan(document: Text, node: SyntaxNode): LiveCodeBlockPlan | null {
  if (node.name !== "FencedCode") { return null; }
  const marks = node.getChildren("CodeMark");
  if (marks.length !== 2) { return null; }
  const opening = document.lineAt(marks[0].from), closing = document.lineAt(marks[1].from);
  if (opening.number >= document.lines || closing.number <= opening.number) { return null; }
  let listed = false;
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.name === "ListItem") { listed = true; break; }
  }
  let openingFrom = opening.from, source = opening.text;
  if (listed) {
    const prefix = source.match(listPrefix)?.[0] ?? "";
    openingFrom += prefix.length; source = source.slice(prefix.length);
  }
  const bodyFrom = document.line(opening.number + 1).from;
  const bodyTo = Math.max(bodyFrom, document.line(closing.number - 1).to);
  return {
    from: opening.from, to: closing.to, openingFrom, openingTo: opening.to,
    closingFrom: closing.from, closingTo: closing.to,
    language: source.match(openingFence)?.[2] ?? "", rawBody: document.sliceString(bodyFrom, bodyTo),
  };
}

/** Find highlights own their revealed source independently of the editor caret. */
export function liveCodeBlockEditing(state: EditorState, from: number, to: number, focused: boolean): boolean {
  const overlapping = state.selection.ranges.filter(range => range.from <= to && range.to >= from);
  if (focused && overlapping.length) { return true; }
  return editorSearchHighlightedRanges(state).some(range => range.from <= to && range.to >= from);
}
