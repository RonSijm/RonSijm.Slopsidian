/** The original file suggestion categories are independent of registered views. */
const suggestionImages = new Set(["bmp", "png", "jpg", "jpeg", "gif", "svg", "webp", "avif"]);

export function supportedFileType(extension: string, showUnsupportedFiles: unknown, registered: (extension: string) => unknown): boolean {
  return Boolean(showUnsupportedFiles) || Boolean(registered(extension));
}

/** Global visibility controls the plugin setting's availability, not its saved value. */
export function switcherFileType(extension: string, options: { showAttachments: boolean; showAllFileTypes: boolean }, registered: (extension: string) => unknown): boolean {
  if (extension === "md" || extension === "canvas" || extension === "base") { return true; }
  if (suggestionImages.has(extension)) { return options.showAttachments; }
  return options.showAllFileTypes || options.showAttachments && Boolean(registered(extension));
}
