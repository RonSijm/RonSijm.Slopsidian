export interface EditorOptions {
  focusNewTab: boolean;
  strictLineBreaks: boolean;
  propertiesInDocument: "visible" | "hidden" | "source";
  showIndentGuide: boolean;
  rightToLeft: boolean;
}

/** Supplied desktop1.12.7 defaults; projection never rewrites an imported value. */
export const EDITOR_OPTIONS: Readonly<EditorOptions> = Object.freeze({
  focusNewTab: true, strictLineBreaks: false, propertiesInDocument: "visible", showIndentGuide: true, rightToLeft: false,
});

export function isEditorOption(key: string): key is keyof EditorOptions { return Object.hasOwn(EDITOR_OPTIONS, key); }

export function editorOption<K extends keyof EditorOptions>(key: K, raw: unknown): { value: EditorOptions[K]; valid: boolean } {
  const valid = raw === undefined || (key === "propertiesInDocument" ? raw === "visible" || raw === "hidden" || raw === "source" : typeof raw === "boolean");
  return { value: valid && raw !== undefined ? raw as EditorOptions[K] : EDITOR_OPTIONS[key], valid };
}

export function validateEditorOption(key: string, value: unknown): void {
  if (!isEditorOption(key)) { throw new Error("This Editor option is not supported."); }
  if (value === undefined || !editorOption(key, value).valid) {
    throw new Error(key === "propertiesInDocument" ? "Choose Visible, Hidden or Source for properties." : "This Editor option must be Boolean.");
  }
}

export function readEditorOptions(read: (key: keyof EditorOptions) => unknown): EditorOptions {
  return { focusNewTab: editorOption("focusNewTab", read("focusNewTab")).value, strictLineBreaks: editorOption("strictLineBreaks", read("strictLineBreaks")).value,
    propertiesInDocument: editorOption("propertiesInDocument", read("propertiesInDocument")).value, showIndentGuide: editorOption("showIndentGuide", read("showIndentGuide")).value,
    rightToLeft: editorOption("rightToLeft", read("rightToLeft")).value };
}

const presentations = new WeakMap<object, Set<WeakRef<() => void>>>();

/** Renderers own the callback strongly; the application registry cannot keep a removed renderer alive. */
export function observeEditorOptions(app: object, refresh: () => void): () => void {
  let views = presentations.get(app);
  if (!views) { views = new Set(); presentations.set(app, views); }
  const reference = new WeakRef(refresh); views.add(reference);
  return () => { views.delete(reference); };
}

export function refreshEditorOptionViews(app: object): void {
  const views = presentations.get(app);
  if (!views) { return; }
  for (const reference of [...views]) {
    const refresh = reference.deref();
    if (refresh) { refresh(); } else { views.delete(reference); }
  }
}
