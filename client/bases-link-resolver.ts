/** Bases file functions use the metadata lookup's path rules. They do not parse
 * Markdown URLs, decode URI escapes, trim text or normalize arbitrary paths. */
export function createBaseLinkResolver<T extends { path: string }>(files: readonly T[]): (path: string, source: string, spend?: (work: number) => void) => T[] {
  type Entry = { file: T; path: string; key: string };
  const index = new Map<string, Entry[]>(), byPath = new Map<string, Entry>();
  const basename = (path: string): string => path.slice(path.lastIndexOf("/") + 1);
  const parent = (path: string): string => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  for (const file of files) { const entry = { file, path: file.path, key: file.path.toLowerCase() }, name = basename(entry.key); let entries = index.get(name); if (!entries) { entries = []; index.set(name, entries); } entries.push(entry); byPath.set(entry.path, entry); }
  const current = (entry: Entry): boolean => entry.file.path === entry.path;
  return (path, source, spend = () => {}): T[] => {
    if (path === "" && source) { const entry = byPath.get(source); return entry && current(entry) ? [entry.file] : []; }
    let key = path.toLowerCase(), name = basename(key), candidates = name.includes(".") ? index.get(name) : undefined;
    if (!candidates) { key = (path + ".md").toLowerCase(); name = basename(key); candidates = index.get(name); }
    if (!candidates) return [];
    if (name === key && candidates.length === 1) { spend(1); return current(candidates[0]) ? [candidates[0].file] : []; }
    let folder = parent(source).toLowerCase();
    if (key.startsWith("./") || key.startsWith("../")) {
      if (key.startsWith("./../")) key = key.slice(2);
      if (key.startsWith("./")) { if (folder) folder += "/"; key = folder + key.slice(2); }
      else { while (key.startsWith("../")) { spend(1); key = key.slice(3); folder = parent(folder); } if (folder) folder += "/"; key = folder + key; }
      for (const entry of candidates) { spend(1); if (current(entry) && entry.key === key) return [entry.file]; }
    }
    if (key.startsWith("/")) key = key.slice(1);
    for (const entry of candidates) { spend(1); if (current(entry) && entry.key === key) return [entry.file]; }
    if (path.startsWith("/")) return [];
    const nearby: Entry[] = [], elsewhere: Entry[] = [];
    for (const entry of candidates) { spend(1); if (current(entry) && entry.key.endsWith(key)) (entry.key.startsWith(folder) ? nearby : elsewhere).push(entry); }
    // Equal-length candidates retain catalog order, including case-equivalent names.
    const sort = (left: Entry, right: Entry): number => { spend(1); return left.path.length - right.path.length; };
    return nearby.sort(sort).concat(elsewhere.sort(sort)).map(entry => entry.file);
  };
}
/** Global file(), Link.resolve/asFile and File.hasLink remove the first subpath. */
export const baseLinkpath = (path: string): string => path.includes("#") ? path.slice(0, path.indexOf("#")) : path;
