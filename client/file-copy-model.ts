import { eligibleMoveFolder, moveFolderPath, topLevelMoveEntries, type MoveEntry } from "./file-move-model";

export interface PlannedFileCopy<T extends MoveEntry> { readonly entry: T; readonly from: string; readonly to: string }

/** Reserve the complete ordered group once. Copies never overwrite, merge, or reuse a planned sibling name. */
export function planFileCopies<T extends MoveEntry>(entries: readonly T[], destination: string, inventory: readonly MoveEntry[]): readonly PlannedFileCopy<T>[] {
  if (!entries.length || entries.length > 64) { throw new Error("Choose from 1 to 64 current files and folders to copy."); }
  const folder = moveFolderPath(destination), selected = topLevelMoveEntries(entries);
  if (!eligibleMoveFolder(selected, folder)) { throw new Error("A selected folder cannot be copied into itself or one of its descendants."); }
  const occupied = new Set([...inventory, ...selected].map(entry => entry.path.toLowerCase())), plans: PlannedFileCopy<T>[] = [];
  for (const entry of selected) {
    const name = entry.path.split("/").at(-1)!, dot = entry.kind === "file" ? name.lastIndexOf(".") : -1;
    const stem = dot > 0 ? name.slice(0, dot) : name, extension = dot > 0 ? name.slice(dot) : "", parent = folder === "/" ? "" : folder + "/";
    let target: string | null = null;
    for (let index = 0; index <= 4096; index++) {
      const basename = stem + (index ? " " + index : "") + extension, candidate = parent + basename;
      if (basename.length > 255 || candidate.length > 1024 || /[\ud800-\udfff]/u.test(candidate)) { throw new Error("A reviewed copy name is too long or contains invalid text. Choose a shorter destination or source name."); }
      if (!occupied.has(candidate.toLowerCase())) { target = candidate; break; }
    }
    if (!target) { throw new Error("Too many sibling names are occupied. Choose another copy destination."); }
    occupied.add(target.toLowerCase()); plans.push(Object.freeze({ entry, from: entry.path, to: target }));
  }
  return Object.freeze(plans);
}
