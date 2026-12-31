import { getBrowserHost } from "./contracts";

/** Lexical path helpers do not read disk or claim that a file exists. */
export function adapterFullPath(base: string, relative: string): string {
  const windows = /^[A-Za-z]:[\\/]/.test(base) || /^\\\\[^\\]+\\[^\\]+/.test(base);
  if (!windows && !base.startsWith("/")) { throw new Error("The vault has no absolute native filesystem path."); }
  if (relative === "/" || relative === "") { return base; }
  if (relative.split("/").some(segment => !segment || segment === "." || segment === ".." || segment.length > 255
    || /[. ]$|[\\<>:"|?*\x00-\x1f]/.test(segment) || /^(CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])($|\.)/i.test(segment))) {
    throw new Error("Use a valid relative native vault path without traversal or reserved segments.");
  }
  const separator = windows ? "\\" : "/";
  return base.replace(/[\\/]+$/, "") + separator + (windows ? relative.replaceAll("/", "\\") : relative);
}

export function adapterFileUrl(full: string): string {
  let path = full.replaceAll("\\", "/");
  // Windows' extended-length prefix belongs to the OS path, never a URL host
  // or query. Keep the mounted path intact and normalize only its URL form.
  if (/^\/\/\?\/UNC\//i.test(path)) { path = "//" + path.slice(8); }
  else if (/^\/\/\?\/[A-Za-z]:\//.test(path)) { path = path.slice(4); }
  if (path.startsWith("//")) {
    const parts = path.slice(2).split("/"), host = parts.shift()!;
    return new URL("file://" + host + "/" + parts.map(encodeURIComponent).join("/")).href;
  }
  if (/^[A-Za-z]:\//.test(path)) { return "file:///" + path.slice(0, 2) + "/" + path.slice(3).split("/").map(encodeURIComponent).join("/"); }
  if (path.startsWith("/")) { return "file:///" + path.slice(1).split("/").map(encodeURIComponent).join("/"); }
  throw new Error("An absolute native filesystem path is required.");
}

function nativeModules(): { fs: typeof import("node:fs/promises"); path: typeof import("node:path") } {
  // An esbuild require shim alone is not a native filesystem capability.
  const loader = typeof window !== "undefined" ? (window as unknown as { require?: (id: string) => unknown }).require : undefined;
  if (getBrowserHost() || typeof loader !== "function" || !(loader("node:process") as NodeJS.Process).versions.electron) {
    throw new Error("Static filesystem APIs require the native Electron host; they are unavailable in a standalone browser.");
  }
  return { fs: loader("node:fs/promises") as typeof import("node:fs/promises"), path: loader("node:path") as typeof import("node:path") };
}

/** SDK static APIs address explicit absolute OS paths, independently of a mounted vault. */
export async function readNativeLocalFile(path: string): Promise<ArrayBuffer> {
  const native = nativeModules();
  if (typeof path !== "string" || !native.path.isAbsolute(path) || path.includes("\0")) { throw new Error("An absolute native filesystem path is required."); }
  const bytes = await native.fs.readFile(path);
  return Uint8Array.from(bytes).buffer;
}
export async function makeNativeDirectory(path: string): Promise<void> {
  const native = nativeModules();
  if (typeof path !== "string" || !native.path.isAbsolute(path) || path.includes("\0")) { throw new Error("An absolute native filesystem path is required."); }
  await native.fs.mkdir(path, { recursive: true });
}
