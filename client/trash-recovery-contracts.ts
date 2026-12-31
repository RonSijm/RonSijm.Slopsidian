import type { VaultSnapshot } from "./contracts";

export interface VaultTrashItem { path: string; name: string; kind: "file" | "folder"; size: number | null; mtime: number | null; token: string }
export interface VaultTrashItemListing { root: string; entries: VaultTrashItem[]; ignored: number; canRestore: boolean; maxCopyBytes: number; maxReviewBytes: number }
export interface VaultTrashFileVersion { path: string; version: string; size: number }
export interface VaultTrashItemInspection { root: string; entry: VaultTrashItem; version: string; files: VaultTrashFileVersion[]; folders: string[]; content: string | null; hasBom: boolean }
export interface VaultTrashItemCopy { root: string; entry: VaultTrashItem; version: string; base64: string }
export interface VaultTrashItemReviewItem { trashPath: string; newPath: string; kind: "file" | "folder"; version: string; files: VaultTrashFileVersion[]; folders: string[] }
export interface VaultTrashItemsReview { root: string; token: string; folder: string; items: VaultTrashItemReviewItem[] }
export interface VaultTrashItemRestoreResult { snapshot: VaultSnapshot; trashPath: string; newPath: string; kind: "file" | "folder"; version: string; files: VaultTrashFileVersion[]; folders: string[] }
