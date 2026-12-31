export interface MoveEntry { path: string; kind: "file" | "folder" }
export interface PlannedFileMove<T extends MoveEntry> { entry: T; from: string; to: string; noop: boolean }
const fold = (path: string): string => path.toLowerCase();
const reserved = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;

/** A folder choice is relative to this vault; slash alone denotes its root. */
export function moveFolderPath(value: string): string {
  if (typeof value !== "string") { throw new Error("Enter a relative folder path."); }
  if (value === "" || value === "/") { return "/"; }
  const path = value.endsWith("/") ? value.slice(0, -1) : value;
  if (path.length > 1024 || path.split("/").some(part => !part || part.startsWith(".") || reserved.test(part)
    || /[\\:<>"|?*\x00-\x1f\x7f]/.test(part) || /[. ]$/.test(part))) {
    throw new Error("Use a relative folder path without hidden, reserved, empty or traversal segments.");
  }
  return path;
}

/** A selected ancestor owns its descendants, which must never be moved twice. */
export function topLevelMoveEntries<T extends MoveEntry>(entries: readonly T[]): T[] {
  if (!entries.length) { throw new Error("Choose at least one file or folder to move."); }
  const seen = new Map<string, T>();
  for (const entry of entries) {
    if (!entry || !["file", "folder"].includes(entry.kind) || moveFolderPath(entry.path) !== entry.path || entry.path === "/") {
      throw new Error("The vault root and unsafe entries cannot be moved.");
    }
    const key = fold(entry.path), old = seen.get(key);
    if (old && old !== entry) { throw new Error("The selection contains ambiguous paths."); }
    seen.set(key, entry);
  }
  const unique = [...seen.values()];
  return unique.filter(entry => !unique.some(parent => parent !== entry && parent.kind === "folder" && fold(entry.path).startsWith(fold(parent.path) + "/")));
}

export function eligibleMoveFolder(entries: readonly MoveEntry[], path: string): boolean {
  return !entries.some(entry => entry.kind === "folder" && (fold(path) === fold(entry.path) || fold(path).startsWith(fold(entry.path) + "/")));
}

/** Plan the entire batch before performing the first filesystem operation. */
export function planFileMoves<T extends MoveEntry>(entries: readonly T[], destination: string, inventory: readonly MoveEntry[]): PlannedFileMove<T>[] {
  const folder = moveFolderPath(destination), selection = topLevelMoveEntries(entries);
  if (!eligibleMoveFolder(selection, folder)) { throw new Error("A selected folder cannot move into itself or one of its descendants."); }
  const targets = new Set<string>();
  return selection.map(entry => {
    const to = (folder === "/" ? "" : folder + "/") + entry.path.split("/").at(-1)!;
    const key = fold(to), noop = to === entry.path;
    if (targets.has(key)) { throw new Error("Selected entries would have the same destination: " + to); }
    targets.add(key);
    if (!noop && inventory.some(other => fold(other.path) === key)) { throw new Error("A file or folder already exists at the destination: " + to); }
    return { entry, from: entry.path, to, noop };
  });
}
