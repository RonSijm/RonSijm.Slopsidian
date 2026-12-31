import { MAX_BINARY_BYTES } from "./binary";
import type { VaultTrashItem, VaultTrashItemInspection, VaultTrashItemListing, VaultTrashItemReviewItem, VaultTrashItemRestoreResult } from "./trash-recovery-contracts";

export const TRASH_ITEM_LIMITS = Object.freeze({ roots: 500, listed: 4096, selection: 20, files: 4096, entries: 16384, bytes: 512 * 1024 * 1024, previewBytes: 1024 * 1024, copyBytes: MAX_BINARY_BYTES });
const version = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
export function trashRelativePath(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 4096 && !value.includes("\\") && value.split("/").every(part => part.length > 0 && part.length <= 255 && !part.startsWith(".")
    && !/[. ]$|[<>:"|?*\x00-\x1f]/.test(part) && !/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])($|\.)/i.test(part));
}
export function listedTrashPath(value: unknown): value is string { return typeof value === "string" && value.startsWith(".trash/") && !value.slice(7).includes("/") && trashRelativePath(value.slice(7)); }
export function assertTrashItem(entry: VaultTrashItem): void {
  if (!entry || !listedTrashPath(entry.path) || entry.name !== entry.path.slice(7) || !["file", "folder"].includes(entry.kind)
    || typeof entry.token !== "string" || !entry.token || entry.token.length > 128
    || entry.mtime !== null && !Number.isSafeInteger(entry.mtime)
    || (entry.kind === "file" ? !Number.isSafeInteger(entry.size) || entry.size! < 0 || entry.size! > TRASH_ITEM_LIMITS.bytes : entry.size !== null)) throw new Error("The listed trash item is invalid. Refresh vault trash.");
}
export function assertTrashItemListing(result: VaultTrashItemListing, root: string): void {
  if (!result || result.root !== root || !Array.isArray(result.entries) || result.entries.length > TRASH_ITEM_LIMITS.roots || !Number.isInteger(result.ignored) || result.ignored < 0 || result.ignored > TRASH_ITEM_LIMITS.listed
    || typeof result.canRestore !== "boolean" || result.maxCopyBytes !== MAX_BINARY_BYTES || !Number.isSafeInteger(result.maxReviewBytes) || result.maxReviewBytes < 1 || result.maxReviewBytes > TRASH_ITEM_LIMITS.bytes) throw new Error("The trash listing belongs to a different or unsupported vault.");
  const paths = new Set<string>();
  for (const entry of result.entries) { assertTrashItem(entry); const key = entry.path.toLowerCase(); if (paths.has(key)) throw new Error("The trash listing contains ambiguous names."); paths.add(key); }
}
export function assertTrashItemInspection(result: VaultTrashItemInspection, root: string, entry: VaultTrashItem): void {
  assertTrashItem(entry);
  if (!result || result.root !== root || !result.entry || ["path", "name", "kind", "size", "mtime", "token"].some(key => result.entry[key as keyof VaultTrashItem] !== entry[key as keyof VaultTrashItem])
    || !version(result.version) || !Array.isArray(result.files) || !Array.isArray(result.folders) || result.files.length > TRASH_ITEM_LIMITS.files || result.files.length + result.folders.length > TRASH_ITEM_LIMITS.entries
    || result.content !== null && typeof result.content !== "string" || typeof result.hasBom !== "boolean") throw new Error("The inspected trash item or complete manifest is invalid.");
  const names = new Set<string>(), folders = new Set<string>(); let bytes = 0;
  for (const path of result.folders) {
    if (typeof path !== "string" || !path.startsWith(entry.path + "/") || !trashRelativePath(path.slice(7)) || names.has(path.toLowerCase())) throw new Error("The complete trash folder list is invalid.");
    names.add(path.toLowerCase()); folders.add(path);
  }
  for (const file of result.files) {
    if (!file || typeof file.path !== "string" || !(entry.kind === "file" ? file.path === entry.path : file.path.startsWith(entry.path + "/")) || !trashRelativePath(file.path.slice(7))
      || !version(file.version) || !Number.isSafeInteger(file.size) || file.size < 0 || names.has(file.path.toLowerCase())) throw new Error("The saved trash file manifest is invalid.");
    names.add(file.path.toLowerCase()); bytes += file.size;
  }
  for (const path of [...result.folders, ...result.files.map(file => file.path)]) {
    let parent = path.slice(0, path.lastIndexOf("/"));
    while (parent.length > entry.path.length) { if (!folders.has(parent)) throw new Error("The trash tree omits an ancestor folder."); parent = parent.slice(0, parent.lastIndexOf("/")); }
  }
  if (bytes > TRASH_ITEM_LIMITS.bytes || entry.kind === "file" && (result.files.length !== 1 || result.folders.length !== 0 || result.files[0].size !== entry.size || result.version !== result.files[0].version)
    || result.content !== null && (entry.kind !== "file" || !/\.md$/i.test(entry.name) || bytes > TRASH_ITEM_LIMITS.previewBytes)) throw new Error("The inspected content exceeds its reviewed file/tree boundary.");
}
export function assertTrashRestoreResult(result: VaultTrashItemRestoreResult, root: string, item: VaultTrashItemReviewItem): void {
  if (!result || result.snapshot?.root !== root || result.trashPath !== item.trashPath || result.newPath !== item.newPath || result.kind !== item.kind || result.version !== item.version
    || !Array.isArray(result.files) || !Array.isArray(result.folders) || result.files.length !== item.files.length || result.folders.length !== item.folders.length) throw new Error("The host's restored-item acknowledgement is incomplete. Inspect both locations before retrying.");
  const map = (path: string): string => item.newPath + path.slice(item.trashPath.length);
  if (result.files.some((file, i) => file.path !== map(item.files[i].path) || file.version !== item.files[i].version || file.size !== item.files[i].size || !result.snapshot.files.some(saved => saved.path === file.path && saved.stat.size === file.size))
    || result.folders.some((path, i) => path !== map(item.folders[i]) || !result.snapshot.folders?.includes(path))
    || item.kind === "folder" && !result.snapshot.folders?.includes(item.newPath)) throw new Error("The restored files, saved versions or empty directories could not be acknowledged. Inspect both locations.");
}
