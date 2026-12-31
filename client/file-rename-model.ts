import type { SelectedNoteRenameOptions } from "./explorer-rename";
import { MAX_EXPLORER_SELECTION } from "./file-explorer-model";
import { moveFolderPath, topLevelMoveEntries, type MoveEntry } from "./file-move-model";

export type FileRenameOptions = SelectedNoteRenameOptions;
export interface PlannedFileRename<T extends MoveEntry> { readonly entry: T; readonly from: string; readonly to: string; readonly noop: boolean }
export const fileRenameOptionKeys = ["find", "replace", "prefix", "suffix"] as const;

export function fileRenameOptions(value: FileRenameOptions): FileRenameOptions {
  if (!value || fileRenameOptionKeys.some(key => typeof value[key] !== "string" || value[key].length > 256)) {
    throw new Error("Rename fields must be text no longer than 256 characters each.");
  }
  if (!value.find && value.replace) { throw new Error("Enter text to find before entering its replacement."); }
  return Object.freeze(Object.fromEntries(fileRenameOptionKeys.map(key => [key, value[key]]))) as unknown as FileRenameOptions;
}

export function sameFileRenameOptions(left: FileRenameOptions, right: FileRenameOptions): boolean {
  return fileRenameOptionKeys.every(key => left[key] === right[key]);
}

function safeName(name: string): boolean {
  return Boolean(name.trim()) && name.length <= 255 && !name.startsWith(".") && !/[ .]$/.test(name)
    && !/[\/\\\x00-\x1f\x7f<>:"|?*]/.test(name)
    && !/^(?:con|prn|aux|nul|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])(?:\.|$)/i.test(name)
    && !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(name);
}

function supportedLinkPath(path: string): boolean {
  return path.split("/").every(name => {
    if (name.trim() !== name || /[\]`]/.test(name)) { return false; }
    let depth = 0;
    for (const character of name) {
      if (character === "(") { depth++; }
      else if (character === ")" && --depth < 0) { return false; }
    }
    return depth === 0;
  });
}

/** Literal naming rules match the existing note workflow; file extensions and source parents stay fixed. */
export function planFileRenames<T extends MoveEntry>(entries: readonly T[], options: FileRenameOptions, inventory: readonly MoveEntry[]): readonly PlannedFileRename<T>[] {
  if (!entries.length || entries.length > MAX_EXPLORER_SELECTION) { throw new Error("Select 1–64 files and folders to rename."); }
  const reviewed = fileRenameOptions(options), selection = topLevelMoveEntries(entries);
  const occupied = new Set(inventory.map(item => item.path.toLowerCase())), targets = new Set<string>();
  return Object.freeze(selection.map(entry => {
    const from = entry.path, slash = from.lastIndexOf("/"), name = from.slice(slash + 1), dot = name.lastIndexOf(".");
    const extension = entry.kind === "file" && dot > 0 ? name.slice(dot) : "", stem = extension ? name.slice(0, -extension.length) : name;
    const changedStem = reviewed.prefix + (reviewed.find ? stem.split(reviewed.find).join(reviewed.replace) : stem) + reviewed.suffix;
    if (changedStem.trim() !== changedStem) { throw new Error('The new path for "' + from + '" has an unsupported link name with surrounding spaces.'); }
    const changed = changedStem + extension;
    if (!safeName(changed)) { throw new Error('The new name for "' + from + '" is empty or unsafe. Use a filename without folders.'); }
    const to = from.slice(0, slash + 1) + changed;
    if (moveFolderPath(to) !== to || !supportedLinkPath(to)) {
      throw new Error('The new path for "' + from + '" has an unsupported link name. Avoid closing brackets, backticks, surrounding spaces and unbalanced parentheses.');
    }
    const key = to.toLowerCase(), noop = to === from;
    // Sources remain occupied. Swaps, chains and case-only replacements never create temporary names.
    if (targets.has(key) || !noop && occupied.has(key)) { throw new Error('The destination "' + to + '" is occupied or duplicated. Choose unused names; batch renames cannot replace existing entries.'); }
    targets.add(key);
    return Object.freeze({ entry, from, to, noop });
  }));
}
