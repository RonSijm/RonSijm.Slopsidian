export interface EditorDefaultPreferences {
  defaultViewMode: "source" | "preview";
  livePreview: boolean;
  autoConvertHtml: boolean;
}

/** Native defaults apply only where a tab has no explicit saved view/editing state. */
export const EDITOR_DEFAULT_PREFERENCES: Readonly<EditorDefaultPreferences> = Object.freeze({
  defaultViewMode: "source", livePreview: true, autoConvertHtml: true,
});

export function isEditorDefaultPreference(key: string): key is keyof EditorDefaultPreferences {
  return Object.hasOwn(EDITOR_DEFAULT_PREFERENCES, key);
}

export function editorDefaultPreference<K extends keyof EditorDefaultPreferences>(key: K, raw: unknown): { value: EditorDefaultPreferences[K]; valid: boolean } {
  const valid = raw === undefined || (key === "defaultViewMode" ? raw === "source" || raw === "preview" : typeof raw === "boolean");
  return { value: valid && raw !== undefined ? raw as EditorDefaultPreferences[K] : EDITOR_DEFAULT_PREFERENCES[key], valid };
}

export function readEditorDefaultPreferences(data: Readonly<Record<string, unknown>>): EditorDefaultPreferences {
  return {
    defaultViewMode: editorDefaultPreference("defaultViewMode", data.defaultViewMode).value,
    livePreview: editorDefaultPreference("livePreview", data.livePreview).value,
    autoConvertHtml: editorDefaultPreference("autoConvertHtml", data.autoConvertHtml).value,
  };
}

export function validateEditorDefaultPreference(key: string, value: unknown): void {
  if (!isEditorDefaultPreference(key)) { throw new Error("This editor default is not supported."); }
  if (value === undefined || !editorDefaultPreference(key, value).valid) {
    throw new Error(key === "defaultViewMode" ? "Choose Editing view or Reading view." : "This editor default must be Boolean.");
  }
}
