import { BrowserVaultError } from "./browser-vault";
import { configurationDirectoryName } from "./config-directory";

interface ConfigurationEntry {
  path: string;
  handle: FileSystemHandle;
  version?: string;
  size?: number;
  modified?: number;
}
export interface BrowserConfigurationTree {
  directory: FileSystemDirectoryHandle | null;
  entries: ConfigurationEntry[];
}

export function browserConfigurationDirectory(value: unknown): string {
  if (typeof value !== "string") { throw new BrowserVaultError(400, "A configuration folder name is required."); }
  try { return configurationDirectoryName(value); }
  catch (error) { throw new BrowserVaultError(400, error instanceof Error ? error.message : String(error)); }
}

/** Review raw bytes and physical handles, including opaque/hidden configuration entries. */
export async function inspectBrowserConfigurationDirectory(root: FileSystemDirectoryHandle, name: string, current: () => void): Promise<BrowserConfigurationTree> {
  current();
  let directory: FileSystemDirectoryHandle;
  try { directory = await root.getDirectoryHandle(name); }
  catch (error) {
    current();
    if (error instanceof DOMException && error.name === "NotFoundError") { return { directory: null, entries: [] }; }
    if (error instanceof DOMException && error.name === "TypeMismatchError") { throw new BrowserVaultError(409, "A file occupies the requested configuration folder. It was retained."); }
    throw error;
  }
  current();
  let exact = false;
  for await (const [actual, handle] of root.entries()) {
    current();
    if (actual === name && handle.kind === "directory" && await handle.isSameEntry(directory)) { exact = true; break; }
  }
  if (!exact) { throw new BrowserVaultError(409, "The configuration folder's actual name or identity differs. Select its exact name."); }
  const entries: ConfigurationEntry[] = [];
  let bytes = 0;
  const walk = async (parent: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
    for await (const [name, handle] of parent.entries()) {
      current();
      if (entries.length >= 16384) { throw new BrowserVaultError(413, "Reviewing this configuration folder exceeds 16384 entries. No configuration was switched."); }
      const path = prefix + name;
      if (handle.kind === "directory") {
        entries.push({ path, handle });
        await walk(handle as FileSystemDirectoryHandle, path + "/");
        const latest = await parent.getDirectoryHandle(name); current();
        if (!await latest.isSameEntry(handle)) { throw new BrowserVaultError(409, "A configuration directory was replaced during review: " + path); }
      } else {
        const file = await (handle as FileSystemFileHandle).getFile(); current();
        bytes += file.size;
        if (file.size > 16 * 1024 * 1024 || bytes > 256 * 1024 * 1024) { throw new BrowserVaultError(413, "Reviewing this configuration folder supports files up to 16 MiB and 256 MiB in total. Its bytes were retained."); }
        const content = await file.arrayBuffer(); current();
        if (content.byteLength !== file.size) { throw new BrowserVaultError(409, "Configuration file bytes changed during review: " + path); }
        const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", content)); current();
        const version = Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
        const latest = await (handle as FileSystemFileHandle).getFile(); current();
        if (latest.size !== file.size || latest.lastModified !== file.lastModified) { throw new BrowserVaultError(409, "Configuration file metadata changed during review: " + path); }
        const occupant = await parent.getFileHandle(name); current();
        if (!await occupant.isSameEntry(handle)) { throw new BrowserVaultError(409, "A configuration file was replaced during review: " + path); }
        entries.push({ path, handle, version, size: file.size, modified: file.lastModified });
      }
    }
  };
  await walk(directory, ""); current();
  const final = await root.getDirectoryHandle(name); current();
  if (!await final.isSameEntry(directory)) { throw new BrowserVaultError(409, "The configuration folder changed during review. No configuration was switched."); }
  return { directory, entries: entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0) };
}

export async function assertBrowserConfigurationDirectory(before: BrowserConfigurationTree, after: BrowserConfigurationTree): Promise<void> {
  const conflict = (): never => { throw new BrowserVaultError(409, "The prepared configuration folder changed. Review it again; all existing bytes were retained."); };
  if (Boolean(before.directory) !== Boolean(after.directory) || before.entries.length !== after.entries.length) { conflict(); }
  if (before.directory && after.directory && !await before.directory.isSameEntry(after.directory)) { conflict(); }
  for (let index = 0; index < before.entries.length; index++) {
    const left = before.entries[index], right = after.entries[index];
    if (left.path !== right.path || left.handle.kind !== right.handle.kind || left.version !== right.version || left.size !== right.size || left.modified !== right.modified || !await left.handle.isSameEntry(right.handle)) { conflict(); }
  }
}

/** Run the existing appearance security policy over the selected configuration namespace. */
export function browserConfigurationAppearancePath(configDir: string, value: unknown, validate: (path: unknown) => string): string {
  if (typeof value !== "string" || !value.startsWith(configDir + "/")) { throw new BrowserVaultError(400, "Appearance resources must belong to the selected configuration folder."); }
  const validated = validate(".obsidian/" + value.slice(configDir.length + 1));
  return configDir + validated.slice(".obsidian".length);
}
