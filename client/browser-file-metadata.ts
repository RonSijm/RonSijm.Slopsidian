/** Actual observable file state, not a physical file-ID or an overlay timestamp. */
export interface BrowserFileMetadata { readonly size: number; readonly modified: number }
export interface BrowserWriteReceipt {
  readonly handle: FileSystemFileHandle;
  readonly version: string;
  /** Null until the committed location and bytes have been read back. Retain unconfirmed outputs. */
  metadata: BrowserFileMetadata | null;
}
export function observeBrowserFile(file: Pick<File,"size"|"lastModified">): BrowserFileMetadata {
  return Object.freeze({ size: file.size, modified: file.lastModified });
}
export function matchesBrowserFile(file: Pick<File,"size"|"lastModified">, metadata: BrowserFileMetadata): boolean {
  return file.size === metadata.size && file.lastModified === metadata.modified;
}
