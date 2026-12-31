import type { App } from "./app";
import { MarkdownView } from "./workspace";
import { MARKDOWN_FORMAT_ACTIONS, canFormatMarkdownView, markdownFormatAvailable } from "./editor-formatting-menu";
import { formatMarkdown } from "./editor-formatting";
import { captureMarkdownCellFormatting, hasMarkdownCellFormatting } from "./editor-formatting-cell";

export function registerEditorFormattingCommands(app: App): () => void {
  return app.commands.install(MARKDOWN_FORMAT_ACTIONS.map(definition => ({
    id: definition.id, name: definition.name,
    checkCallback: (checking: boolean): boolean => {
      const leaf = app.workspace.activeLeaf, view = leaf?.view;
      if (!(view instanceof MarkdownView) || !canFormatMarkdownView(view)) { return false; }
      const tableCell = hasMarkdownCellFormatting(view.editor.cm), cell = tableCell ? captureMarkdownCellFormatting(view.editor.cm) : null;
      if (!markdownFormatAvailable(view, definition.action, tableCell, cell)) { return false; }
      if (definition.action === "clear-formatting" && !(cell?.state ?? view.editor.cm.state).selection.ranges.some(range => !range.empty)) { return false; }
      if (!checking) { if (cell) { cell.format(definition.action); } else { formatMarkdown(view.editor, definition.action); } if (!cell && app.workspace.activeLeaf === leaf && canFormatMarkdownView(view)) { view.editor.focus(); } }
      return true;
    },
  })));
}
