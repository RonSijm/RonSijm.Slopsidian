import { EditorState, type Extension } from "@codemirror/state";
import { crosshairCursor, drawSelection, dropCursor, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers, rectangularSelection } from "@codemirror/view";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { lintKeymap } from "@codemirror/lint";
import type { App } from "./app";
import type { Editor } from "./editor";
import type { MarkdownView } from "./workspace";
import { editorFolding, editorFoldingPreferences, editorFoldKeymap } from "./editor-folding";
import { editorBracketKeymap, editorTyping } from "./editor-typing";
import { editorMarkdownPairKeymap } from "./editor-markdown-pairing";
import { EDITOR_OPTIONS, refreshEditorOptionViews } from "./editor-options";
import { indentationGuides } from "./editor-indent-guides";
import { EDITOR_INDENTATION, editorIndentUnit } from "./editor-indentation";
import { editorIndentationKeys } from "./editor-indent-keymap";
export { editorIndentationGuides } from "./editor-indent-guides";

export interface EditorPreferences {
  showLineNumber: boolean;
  lineWrap: boolean;
  readableLineLength: boolean;
  tabSize: number;
  useTab: boolean;
  foldHeading: boolean;
  foldIndent: boolean;
  autoPairBrackets: boolean;
  autoPairMarkdown: boolean;
  smartIndentList: boolean;
  showIndentGuide: boolean;
  rightToLeft: boolean;
}

/** Preserve existing visual defaults; invalid stored values use these bounded defaults. */
export const EDITOR_PREFERENCE_DEFAULTS: Readonly<EditorPreferences> = Object.freeze({
  showLineNumber: false, lineWrap: true, readableLineLength: true, ...EDITOR_INDENTATION, foldHeading: true, foldIndent: true, autoPairBrackets: true, autoPairMarkdown: true, smartIndentList: true,
  showIndentGuide: EDITOR_OPTIONS.showIndentGuide, rightToLeft: EDITOR_OPTIONS.rightToLeft,
});
export const EDITOR_PREFERENCE_KEYS = Object.freeze(Object.keys(EDITOR_PREFERENCE_DEFAULTS) as (keyof EditorPreferences)[]);

export function isEditorPreference(key: string): key is keyof EditorPreferences {
  return Object.hasOwn(EDITOR_PREFERENCE_DEFAULTS, key);
}

export function editorPreference<K extends keyof EditorPreferences>(key: K, value: unknown): { value: EditorPreferences[K]; valid: boolean } {
  const valid = value === undefined || (key === "tabSize" ? Number.isInteger(value) && (value as number) >= 2 && (value as number) <= 8 : typeof value === "boolean");
  return { value: valid && value !== undefined ? value as EditorPreferences[K] : EDITOR_PREFERENCE_DEFAULTS[key], valid };
}

export function validateEditorPreference(key: string, value: unknown): void {
  if (!isEditorPreference(key)) { throw new Error("Editor preferences require a supported Boolean control or integer tab size."); }
  if (key === "tabSize") {
    if (!Number.isInteger(value) || (value as number) < 2 || (value as number) > 8) { throw new Error("Tab size must be an integer from 2 to 8."); }
  } else if (typeof value !== "boolean") { throw new Error("This editor preference must be Boolean."); }
}

export function readEditorPreferences(editor: Editor): EditorPreferences {
  const configuration = editor.editorComponent?.app.configuration;
  const read = <K extends keyof EditorPreferences>(key: K): EditorPreferences[K] => {
    try { return editorPreference(key, configuration?.get("app", key)).value; }
    catch { return EDITOR_PREFERENCE_DEFAULTS[key]; }
  };
  return { showLineNumber: read("showLineNumber"), lineWrap: read("lineWrap"), readableLineLength: read("readableLineLength"), tabSize: read("tabSize"), useTab: read("useTab"), foldHeading: read("foldHeading"), foldIndent: read("foldIndent"), autoPairBrackets: read("autoPairBrackets"), autoPairMarkdown: read("autoPairMarkdown"), smartIndentList: read("smartIndentList"), showIndentGuide: read("showIndentGuide"), rightToLeft: read("rightToLeft") };
}

/** A single theme-token fallback, rather than the library's light-only default colors. */
export const editorHighlightStyle = HighlightStyle.define([
  { tag: tags.heading, class: "cm-header" },
  { tag: tags.strong, class: "cm-strong" },
  { tag: tags.emphasis, class: "cm-em" },
  { tag: tags.strikethrough, class: "cm-strikethrough" },
  { tag: tags.link, class: "cm-link" },
  { tag: tags.url, class: "cm-url" },
  { tag: tags.processingInstruction, class: "cm-formatting" },
  { tag: tags.monospace, class: "cm-monospace" },
  { tag: tags.comment, class: "cm-comment" },
  { tag: tags.keyword, class: "cm-keyword" },
  { tag: [tags.atom, tags.bool, tags.literal], class: "cm-atom" },
  { tag: tags.number, class: "cm-number" },
  { tag: tags.string, class: "cm-string" },
  { tag: [tags.regexp, tags.escape, tags.character], class: "cm-string-2" },
  { tag: [tags.typeName, tags.namespace, tags.className], class: "cm-type" },
  { tag: [tags.variableName, tags.labelName], class: "cm-variable" },
  { tag: tags.propertyName, class: "cm-property" },
  { tag: tags.attributeName, class: "cm-attribute" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: "cm-function" },
  { tag: tags.tagName, class: "cm-tag" },
  { tag: tags.operator, class: "cm-operator" },
  { tag: tags.punctuation, class: "cm-punctuation" },
  { tag: tags.meta, class: "cm-meta" },
  { tag: tags.inserted, class: "cm-inserted" },
  { tag: tags.deleted, class: "cm-deleted" },
  { tag: tags.invalid, class: "cm-error" },
]);

/** Explicit basic editor setup keeps optional line-number extensions in their own compartment. */
export const editorBaseSetup: Extension = [
  highlightSpecialChars(), history(), editorFolding, drawSelection(), dropCursor(),
  EditorState.allowMultipleSelections.of(true), indentOnInput(), syntaxHighlighting(editorHighlightStyle, { fallback: true }),
  bracketMatching(), autocompletion(), rectangularSelection(), crosshairCursor(), highlightActiveLine(),
  highlightSelectionMatches(), keymap.of([...editorMarkdownPairKeymap, ...editorBracketKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...editorFoldKeymap, ...completionKeymap, ...lintKeymap]),
  editorIndentationKeys,
];

/** Reconfiguration preserves the document, selection, plugin extensions and existing history field. */
export function editorPreferences(preferences: EditorPreferences): Extension {
  return [
    preferences.showLineNumber ? [lineNumbers(), highlightActiveLineGutter()] : [],
    preferences.lineWrap ? EditorView.lineWrapping : [],
    EditorState.tabSize.of(preferences.tabSize), indentUnit.of(editorIndentUnit(preferences.useTab)),
    editorFoldingPreferences.of({ foldHeading: preferences.foldHeading !== false, foldIndent: preferences.foldIndent !== false }),
    editorTyping(preferences),
    preferences.showIndentGuide !== false ? indentationGuides() : [],
    EditorView.editorAttributes.of({ "data-editor-line-numbers": String(preferences.showLineNumber), "data-editor-line-wrap": String(preferences.lineWrap),
      dir: preferences.rightToLeft === true ? "rtl" : "ltr", "data-editor-indent-guides": String(preferences.showIndentGuide !== false),
      "data-editor-readable-width": String(preferences.readableLineLength), "data-editor-tab-size": String(preferences.tabSize), "data-editor-use-tabs": String(preferences.useTab),
      "data-editor-fold-headings": String(preferences.foldHeading !== false), "data-editor-fold-lists": String(preferences.foldIndent !== false),
      "data-editor-auto-pairs": String(preferences.autoPairBrackets !== false), "data-editor-markdown-pairs": String(preferences.autoPairMarkdown !== false), "data-editor-smart-lists": String(preferences.smartIndentList !== false) }),
    EditorView.theme({ "&": { direction: preferences.rightToLeft === true ? "rtl" : "ltr" }, ".cm-content": { maxWidth: preferences.readableLineLength ? "var(--file-line-width)" : "none" } }),
  ];
}

export function refreshEditorPreferences(app: App): void {
  for (const leaf of app.workspace.getLeavesOfType("markdown")) {
    const view = leaf.view as MarkdownView;
    view.editor?.refreshPreferences();
    view.refreshEditorPresentation();
  }
  refreshEditorOptionViews(app);
}
