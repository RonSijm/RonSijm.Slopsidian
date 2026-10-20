import type { App } from "./app";
import type { MarkdownView } from "./workspace";

/** Evaluate the offered note without selecting it or loading the export UI. */
export function canExportNote(app: App, view: MarkdownView | null): boolean {
  return Boolean(view?.isLoaded && view.file && view.session && view.contentEl.ownerDocument === document
    && view.leaf.workspace === app.workspace && view.leaf.view === view && app.workspace.getLeafById(view.leaf.id) === view.leaf
    && !app.changingVault && !app.workspace.isChangingFiles && !app.workspace.isChangingLayout
    && app.vault.getFileByPath(view.file.path) === view.file);
}
