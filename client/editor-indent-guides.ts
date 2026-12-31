import type { EditorState, Extension } from "@codemirror/state";
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";

export interface EditorIndentGuide { readonly from: number; readonly to: number; readonly kind: "guide" | "active" | "spacing" }
const listPrefix = /^([>\s]*)(([*+-] |(\d+)([.)] ))(?:\[(.)\] )?)?/;

/** Native1.12.7 guides use leading tabs/four-space groups, including code, and skip quote markers. */
export function editorIndentationGuides(state: EditorState, from: number, to: number): EditorIndentGuide[] {
  const document = state.doc, result: EditorIndentGuide[] = [];
  let selected = document.lineAt(state.selection.main.from), indent = "", marker = "";
  const match = listPrefix.exec(selected.text);
  if (match?.[0]) {
    indent = match[1];
    if (match[2]) { marker = " ".repeat(match[2].length); }
    else {
      for (let number = selected.number - 1; number > 0; number--) {
        const line = document.line(number), previous = listPrefix.exec(line.text);
        if (!previous?.[0]) { break; }
        if (previous[2] || previous[1] !== indent) {
          const prefix = previous[1] || "";
          if (previous[2] && indent.startsWith(prefix) && previous[0].length <= indent.length) {
            selected = line; indent = previous[1]; marker = " ".repeat(previous[2].length);
          }
          break;
        }
      }
    }
  }
  let end = selected.number + 1;
  while (end <= document.lines) {
    let text = document.line(end).text;
    if (!text.startsWith(indent)) { break; }
    text = text.slice(indent.length);
    if (marker) { if (text.startsWith(marker)) { end++; continue; } marker = ""; }
    if (!/^(\t| {4})/.test(text)) { break; }
    end++;
  }
  const first = document.lineAt(Math.max(0, Math.min(from, document.length))).number;
  const last = document.lineAt(Math.max(0, Math.min(to, document.length))).number;
  for (let number = first; number <= last; number++) {
    const line = document.line(number), leading = /^[\s>]+/.exec(line.text)?.[0];
    if (!leading) { continue; }
    const continuation = selected.number < number && number < end;
    for (let cursor = 0; cursor < leading.length;) {
      const character = leading[cursor], start = cursor, active = continuation && cursor === indent.length;
      if (character === ">") { cursor++; if (leading[cursor] === " ") { cursor++; } continue; }
      if (character === "\t") { cursor++; }
      else {
        let complete = true;
        for (let offset = cursor, limit = cursor + 4; offset < limit; offset++) {
          if (leading[offset] !== " ") { cursor = offset; complete = false; break; }
        }
        if (!complete) { result.push({ from: line.from + start, to: line.from + cursor, kind: "spacing" }); cursor++; continue; }
        cursor += 4;
      }
      result.push({ from: line.from + start, to: line.from + cursor, kind: active ? "active" : "guide" });
    }
  }
  return result;
}

export function indentationGuides(): Extension {
  const decorations = (view: EditorView): DecorationSet => {
    const ranges = new Map<string, EditorIndentGuide>();
    for (const range of view.visibleRanges) { for (const mark of editorIndentationGuides(view.state, range.from, range.to)) { ranges.set(mark.from + ":" + mark.to, mark); } }
    return Decoration.set([...ranges.values()].filter(mark => mark.to > mark.from).map(mark => Decoration.mark({
      class: mark.kind === "spacing" ? "cm-indent-spacing" : "cm-indent" + (mark.kind === "active" ? " cm-active-indent" : ""),
    }).range(mark.from, mark.to)), true);
  };
  return ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    constructor(view: EditorView) { this.decorations = decorations(view); }
    update(update: ViewUpdate): void {
      if (update.docChanged || update.viewportChanged || update.selectionSet) { this.decorations = decorations(update.view); }
    }
  }, { decorations: value => value.decorations });
}
