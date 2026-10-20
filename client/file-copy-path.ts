/** The native vault/URI copy form removes a final Markdown extension. */
export function vaultCopyPath(path: string): string {
  const basename = path.slice(path.lastIndexOf("/") + 1);
  return basename.length > 3 && /\.md$/i.test(basename) ? path.slice(0, -3) : path;
}

/** Use encodeURIComponent, rather than form encoding, to match Obsidian URLs. */
export function obsidianFileUrl(vaultName: string, path: string): string {
  return "obsidian://open?vault=" + encodeURIComponent(vaultName) + "&file=" + encodeURIComponent(vaultCopyPath(path));
}

/** A real adapter supplies an absolute base; opaque browser/repository roots have no system path. */
export function filesystemCopyPath(base: string, path: string): string | null {
  const windows = /^[A-Za-z]:[\\/]/.test(base) || /^\\\\[^\\]+\\[^\\]+/.test(base);
  if (!windows && !base.startsWith("/") || !path || /^[\\/]/.test(path) || path.split("/").some(part => part === "." || part === "..")) { return null; }
  const separator = windows ? "\\" : "/";
  const root = windows ? base.replaceAll("/", separator) : base;
  return root.replace(/[\\/]+$/, "") + separator + (windows ? path.replaceAll("/", separator) : path);
}
