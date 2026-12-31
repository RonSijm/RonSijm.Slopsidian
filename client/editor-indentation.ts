/** Supplied 1.12.7 keeps the inserted space unit independent of visual tab width. */
export const EDITOR_INDENTATION = Object.freeze({ useTab: true, tabSize: 4 });
export type EditorIndentationKey = keyof typeof EDITOR_INDENTATION;
export function isEditorIndentation(key: string): key is EditorIndentationKey { return Object.hasOwn(EDITOR_INDENTATION, key); }
export function validateEditorIndentation(key: EditorIndentationKey, value: unknown): void {
  if (key === "tabSize") {
    if (!Number.isInteger(value) || (value as number) < 2 || (value as number) > 8) { throw new Error("Tab size must be an integer from 2 to 8."); }
  } else if (typeof value !== "boolean") { throw new Error("Indent using tabs must be Boolean."); }
}
export function editorIndentUnit(useTab: boolean): string { return useTab ? "\t" : "    "; }
