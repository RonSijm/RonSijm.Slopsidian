import { EditorState } from "@codemirror/state";
import { leafMenuIntent } from "./leaf-menu-intent";
import { editorInputConfiguration } from "./editor-barrier";
import { formatMarkdown, markdownFormatChecked, type MarkdownFormat } from "./editor-formatting";
import type { Menu } from "./menu";
import type { MarkdownView } from "./workspace";
import { captureMarkdownCellFormatting, hasMarkdownCellFormatting, type MarkdownCellFormatting } from "./editor-formatting-cell";

export interface MarkdownFormatDefinition { action: MarkdownFormat; id: string; title: string; name: string; icon: string; section: "format" | "format.danger" | "paragraph.list" | "paragraph.heading" | "paragraph.block" | "selection-link" | "insert.basic" | "insert.advanced" }
const define = (action: MarkdownFormat, id: string, title: string, icon: string, section: MarkdownFormatDefinition["section"] = "format", name = title): MarkdownFormatDefinition => ({ action, id: "editor:" + id, title, name, icon, section });
export const MARKDOWN_FORMAT_ACTIONS: readonly MarkdownFormatDefinition[] = [
  define("bold", "toggle-bold", "Bold", "bold", "format", "Toggle bold"),
  define("italic", "toggle-italics", "Italic", "italic", "format", "Toggle italics"),
  define("strikethrough", "toggle-strikethrough", "Strikethrough", "strikethrough", "format", "Toggle strikethrough"),
  define("highlight", "toggle-highlight", "Highlight", "highlighter", "format", "Toggle highlight"),
  define("code", "toggle-code", "Code", "code-2", "format", "Toggle inline code"),
  define("math", "toggle-inline-math", "Math", "sigma", "format", "Toggle inline math"),
  define("comment", "toggle-comments", "Comment", "percent", "format", "Toggle comment"),
  define("clear-formatting", "clear-formatting", "Clear formatting", "eraser", "format.danger"),
  define("bullet-list", "toggle-bullet-list", "Bullet list", "list", "paragraph.list", "Toggle bullet list"),
  define("numbered-list", "toggle-numbered-list", "Numbered list", "list-ordered", "paragraph.list", "Toggle numbered list"),
  define("checklist", "toggle-checklist", "Task list", "check-square", "paragraph.list", "Toggle task list"),
  ...([1, 2, 3, 4, 5, 6, 0] as const).map(level => define(`heading-${level}`, `set-heading-${level}`, level ? `Heading ${level}` : "Body", level ? `heading-${level}` : "text", "paragraph.heading", level ? `Set as heading ${level}` : "Remove heading")),
  define("blockquote", "toggle-blockquote", "Quote", "quote", "paragraph.block", "Toggle blockquote"),
  define("internal-link", "insert-wikilink", "Add link", "link", "selection-link", "Add internal link"),
  define("external-link", "insert-link", "Add external link", "external-link", "selection-link", "Add external link"),
  define("table", "insert-table", "Table", "table", "insert.basic", "Insert table"),
  define("callout", "insert-callout", "Callout", "quote", "insert.basic", "Insert callout"),
  define("horizontal-rule", "insert-horizontal-rule", "Horizontal rule", "minus", "insert.basic", "Insert horizontal rule"),
  define("code-block", "insert-codeblock", "Code block", "code", "insert.advanced", "Insert code block"),
  define("math-block", "insert-mathblock", "Math block", "sigma-square", "insert.advanced", "Insert math block"),
];

/** No activation, focus, disk reads or mutation during menu/command availability. */
export function canFormatMarkdownView(view: MarkdownView): boolean {
  const { app, leaf, editor, file } = view, workspace = app.workspace;
  return Boolean(file && view.isLoaded && view.session && view.getMode() === "source" && view.currentMode === editor
    && !app.changingVault && !app.core.busy && !workspace.isChangingLayout && !workspace.isChangingFiles && !leaf.isBusy
    && workspace.canUseLeaf(leaf) && leaf.view === view && workspace.getLeafById(leaf.id) === leaf
    && app.vault.getFileByPath(file.path) === file && !app.vault.readOnly && !editor.cm.state.facet(EditorState.readOnly)
    && !editor.cm.composing && !editor.cm.compositionStarted && view.containerEl.isConnected);
}

/** Capture one offered local edit; changing/restoring a draft, selection or pane intent retires it. */
export function captureEditorMenuOwner(view: MarkdownView): () => boolean {
  const { app, leaf, editor, file, session } = view, workspace = app.workspace, vault = app.vault, core = app.core;
  const root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, path = file?.path;
  const adapterOwner = vault.getAdapterOwner?.(), configDir = vault.configDir, configuration = app.configuration, configurationOwner = configuration?.getOwner?.();
  const parent = leaf.parent, tree = leaf.getRoot(), document = view.containerEl.ownerDocument, intent = leafMenuIntent(leaf);
  const state = editor.cm.state, doc = state.doc, selection = state.selection, mode = view.isSourceMode;
  const inputEpoch = state.field(editorInputConfiguration, false);
  let retired = false;
  return () => {
    if (retired) { return false; }
    const current = Boolean(file && session && app.workspace === workspace && app.vault === vault && app.core === core
      && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.getFileByPath(path!) === file && file.path === path
      && vault.getAdapterOwner?.() === adapterOwner && vault.configDir === configDir && app.configuration === configuration && configuration?.getOwner?.() === configurationOwner
      && !app.changingVault && !core.busy && !workspace.isChangingFiles && !workspace.isChangingLayout && !leaf.isBusy
      && workspace.canUseLeaf(leaf) && workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === parent && leaf.getRoot() === tree
      && leafMenuIntent(leaf) === intent && view.file === file && view.session === session && view.isLoaded && view.getMode() === "source" && view.isSourceMode === mode
      && view.containerEl.isConnected && view.containerEl.ownerDocument === document && document.defaultView && !document.defaultView.closed
      && editor.cm.state.doc === doc && editor.cm.state.selection === selection && !editor.cm.composing && !editor.cm.compositionStarted);
    const configured = editor.cm.state.field(editorInputConfiguration, false) === inputEpoch;
    if (!current || !configured) { retired = true; }
    return current && configured;
  };
}

/** Active projected fields are authoritative; a raw-source table caret is not a cell editor. */
export function isMarkdownFormattingTableCell(view: MarkdownView): boolean {
  return hasMarkdownCellFormatting(view.editor.cm);
}

export function markdownFormatAvailable(view: MarkdownView, action: MarkdownFormat, tableCell = isMarkdownFormattingTableCell(view), cell = tableCell ? captureMarkdownCellFormatting(view.editor.cm) : null): boolean {
  if (!canFormatMarkdownView(view)) { return false; }
  if (tableCell && (!cell || !cell.current())) { return false; }
  const state = cell?.state ?? view.editor.cm.state;
  if (tableCell && (action.startsWith("heading-") || ["bullet-list", "numbered-list", "checklist", "blockquote", "callout", "horizontal-rule", "code-block", "math-block", "table"].includes(action))) { return false; }
  return (action !== "callout" || state.selection.ranges.length === 1) && (!["code", "math", "internal-link", "external-link"].includes(action)
    || state.selection.ranges.every(range => !/[\r\n]/.test(state.doc.sliceString(range.from, range.to))));
}

export function appendMarkdownFormattingMenu(menu: Menu, view: MarkdownView, current: () => boolean, options: { formatting?: boolean; tableCell?: boolean; tableCellField?: HTMLElement } = {}): void {
  const tableCell = options.tableCell ?? isMarkdownFormattingTableCell(view);
  const cell: MarkdownCellFormatting | null = tableCell ? captureMarkdownCellFormatting(view.editor.cm, options.tableCellField) : null;
  const enabled = canFormatMarkdownView(view) && (!tableCell || Boolean(cell?.current())), state = cell?.state ?? view.editor.cm.state;
  if (enabled && cell) { cell.retainMenu(menu); }
  menu.addSections(["selection-link", "selection", "selection.format", "selection.paragraph.list", "selection.paragraph.heading", "selection.paragraph.block", "selection.insert.basic", "selection.insert.advanced", "clipboard", ""]);
  menu.setSectionSubmenu("selection.paragraph", { title: "Paragraph", icon: "pilcrow", disabled: !enabled || tableCell });
  menu.setSectionSubmenu("selection.insert", { title: "Insert", icon: "list-plus", disabled: !enabled || tableCell });
  // Keep the hierarchy in the shared Menu, including keyboard, popup and source guards.
  let formatMenu: Menu | null = null;
  if (options.formatting !== false) { menu.addItem(item => { item.setSection("selection.format").setTitle("Format").setIcon("paintbrush").setDisabled(!enabled); formatMenu = item.setSubmenu(); }); }
  for (const definition of MARKDOWN_FORMAT_ACTIONS) {
    const formatting = definition.section.startsWith("format");
    if (formatting && options.formatting === false) { continue; }
    const target = formatting ? formatMenu! : menu;
    const actionEnabled = markdownFormatAvailable(view, definition.action, tableCell, cell);
    target.addItem(item => {
      item.setTitle(definition.title).setIcon(definition.icon).setSection(formatting ? definition.section === "format.danger" ? "danger" : "basic" : definition.section === "selection-link" ? "selection-link" : "selection." + definition.section).setDisabled(!actionEnabled);
      if (definition.section === "format" || definition.section === "paragraph.heading") { item.setChecked(markdownFormatChecked(state, definition.action)); }
      item.onClick(() => {
        if (!current() || !markdownFormatAvailable(view, definition.action, tableCell, cell)) { cell?.retire(); throw new Error("This editor, selection, table context or pane changed. Open its menu again."); }
        if (!(cell ? cell.format(definition.action) : formatMarkdown(view.editor, definition.action))) { return; }
        if (!cell && view.app.workspace.activeLeaf === view.leaf && canFormatMarkdownView(view)) { view.editor.focus(); }
      });
    });
  }
}
