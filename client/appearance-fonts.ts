import { appearanceFontCss, appearanceFontList } from "./appearance-model";
import { localFontName } from "./font-family";

export interface AppearanceFontEntry { readonly id: number; readonly name: string }

/** A dialog owns this draft; only the caller's acknowledged Save publishes it. */
export class AppearanceFontDraft {
  private nextId = 0;
  readonly entries: AppearanceFontEntry[];
  constructor(value: string) {
    const names = appearanceFontList(value);
    this.entries = names ? names.split(", ").map(name => ({ id: this.nextId++, name })) : [];
  }
  add(value: string): boolean {
    const name = localFontName(value, "local Appearance font family");
    if (this.entries.some(entry => entry.name === name)) { return false; }
    appearanceFontList([...this.entries.map(entry => entry.name), name].join(", "));
    this.entries.push({ id: this.nextId++, name });
    return true;
  }
  remove(id: number): boolean {
    const index = this.entries.findIndex(entry => entry.id === id);
    if (index < 0) { return false; }
    this.entries.splice(index, 1);
    return true;
  }
  move(id: number, index: number): boolean {
    const from = this.entries.findIndex(entry => entry.id === id);
    if (from < 0 || !Number.isInteger(index) || index < 0 || index >= this.entries.length || from === index) { return false; }
    this.entries.splice(index, 0, this.entries.splice(from, 1)[0]);
    return true;
  }
  value(): string { return appearanceFontList(this.entries.map(entry => entry.name).join(", ")); }
}

/** Common local candidates; these are measured rather than asserted to be installed. */
export const COMMON_APPEARANCE_FONTS: readonly string[] = [
  "Arial", "Arial Black", "Avenir", "Avenir Next", "Bahnschrift", "Calibri", "Cambria", "Candara", "Cascadia Code", "Cascadia Mono", "Charter",
  "Consolas", "Constantia", "Corbel", "Courier New", "DejaVu Sans", "DejaVu Sans Mono", "DejaVu Serif", "Fira Code", "Georgia", "Helvetica", "Helvetica Neue",
  "Inter", "Inter Variable", "JetBrains Mono", "Liberation Mono", "Liberation Sans", "Liberation Serif", "Lucida Console", "Menlo", "Monaco", "Noto Sans", "Noto Serif",
  "Palatino Linotype", "Roboto", "Roboto Mono", "Segoe UI", "Segoe UI Emoji", "Segoe UI Symbol", "SF Pro Text", "Source Code Pro", "Tahoma", "Times New Roman", "Trebuchet MS", "Ubuntu", "Verdana",
];

/** Width detection is a hint, not a proof about every glyph or installed face. */
export function detectLocalFont(value: string, context: Pick<CanvasRenderingContext2D, "font" | "measureText"> | null): boolean {
  const name = localFontName(value, "local Appearance font family");
  if (["serif", "sans-serif", "monospace", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "cursive", "fantasy"].includes(name.toLowerCase())) { return true; }
  if (!context) { return false; }
  const text = "mmmmmmmmlliiWWWW0123456789", family = appearanceFontCss(name), previous = context.font;
  try {
    for (const fallback of ["monospace", "serif"]) {
      context.font = "72px " + fallback;
      const baseline = context.measureText(text).width;
      context.font = "72px " + family + "," + fallback;
      if (Math.abs(context.measureText(text).width - baseline) > .01) { return true; }
    }
    return false;
  } finally { context.font = previous; }
}

/** Read metadata only; FontData.blob() and font bytes are never requested. */
export function appearanceFontInventory(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 20000) { throw new Error("The installed font list is too large or could not be read. You can still add a font by name."); }
  const families = new Set<string>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || typeof entry.family !== "string") { throw new Error("The installed font list could not be read. You can still add a font by name."); }
    try { families.add(localFontName(entry.family, "local Appearance font family")); }
    catch (error) { if (!(error instanceof RangeError)) { throw error; } }
    if (families.size > 4000) { throw new Error("The installed font list is too large. You can still add a font by name."); }
  }
  return [...families].sort((a, b) => a.localeCompare(b));
}

export function appearanceFontSuggestions(query: string, names: readonly string[], selected: readonly AppearanceFontEntry[]): string[] {
  const needle = query.trim().toLocaleLowerCase(), used = new Set(selected.map(entry => entry.name));
  return [...new Set(names)].filter(name => !used.has(name) && name.toLocaleLowerCase().includes(needle)).slice(0, 40);
}
