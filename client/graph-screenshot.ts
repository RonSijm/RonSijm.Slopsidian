import { graphExportLimits } from "./graph-export";

export interface GraphScreenshot { readonly text: string; readonly width: number; readonly height: number; readonly bytes: number }
const snapshots = new WeakSet<GraphScreenshot>();
const tags = new Set(["svg", "g", "defs", "marker", "path", "line", "circle", "text", "title"]);
const attributes = new Set(["id", "viewBox", "preserveAspectRatio", "transform", "x", "y", "x1", "x2", "y1", "y2", "cx", "cy", "r", "d", "refX", "refY", "markerWidth", "markerHeight", "markerUnits", "orient", "marker-end"]);
const paint = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "opacity", "font-family", "font-size", "font-weight", "font-style", "letter-spacing", "text-anchor", "dominant-baseline", "paint-order", "visibility", "display", "vector-effect", "shape-rendering"];

function dimensions(surface: SVGSVGElement): { width: number; height: number } {
  const document = surface.ownerDocument, win = document.defaultView, bounds = surface.getBoundingClientRect(), ratio = win?.devicePixelRatio ?? 1;
  const width = Math.round(bounds.width * ratio), height = Math.round(bounds.height * ratio);
  if (!surface.isConnected || !win || win.closed || ![bounds.width, bounds.height, ratio].every(n => Number.isFinite(n) && n > 0) || width < 1 || height < 1) { throw new Error("A visible rendered graph is required for a screenshot."); }
  if (width > graphExportLimits.dimension || height > graphExportLimits.dimension || width * height > graphExportLimits.pixels) { throw new Error("The graph screenshot exceeds 4,096 pixels per side or 16,000,000 pixels. Resize its pane before copying."); }
  return { width, height };
}
function clipboardPort(document: Document): { clipboard: Clipboard; Item: typeof ClipboardItem } {
  const win = document.defaultView as (Window & { ClipboardItem?: typeof ClipboardItem }) | null;
  const clipboard = win?.navigator.clipboard, Item = win?.ClipboardItem;
  if (!win || win.closed || !clipboard?.write || !Item || Item.supports && !Item.supports("image/png")) { throw new Error("PNG clipboard access is unavailable in this window."); }
  return { clipboard, Item };
}
export function canCopyGraphScreenshot(surface: SVGSVGElement): boolean {
  try { dimensions(surface); clipboardPort(surface.ownerDocument); return true; } catch { return false; }
}

/** Freeze the actual rendered SVG and its computed paint; no model rebuild or resource fetch. */
export function captureGraphScreenshot(surface: SVGSVGElement): GraphScreenshot {
  const size = dimensions(surface), document = surface.ownerDocument, win = document.defaultView!;
  const originals = [surface, ...surface.querySelectorAll("*")];
  if (originals.length > 100_000) { throw new Error("The rendered graph has too many elements to copy."); }
  if ((surface.textContent?.length ?? 0) > graphExportLimits.bytes) { throw new Error("The rendered graph's labels exceed the screenshot limit."); }
  const clone = surface.cloneNode(true) as SVGSVGElement, copies = [clone, ...clone.querySelectorAll("*")];
  const ids = new Set(originals.map(node => node.getAttribute("id")).filter((id): id is string => Boolean(id)));
  originals.forEach((source, index) => {
    const target = copies[index];
    if (source.namespaceURI !== "http://www.w3.org/2000/svg" || !tags.has(source.localName)) { throw new Error("The rendered graph contains unsupported screenshot content."); }
    for (const attr of Array.from(target.attributes)) {
      if (!attributes.has(attr.name)) { target.removeAttributeNode(attr); }
      else if (attr.name === "marker-end" && (!/^url\(#[\w-]+\)$/.test(attr.value) || !ids.has(attr.value.slice(5, -1)))) { throw new Error("The graph contains a nonlocal screenshot resource."); }
      else if (attr.name !== "marker-end" && /url\s*\(|javascript:|data:|[<>]/i.test(attr.value)) { throw new Error("The graph contains unsupported screenshot attributes."); }
    }
    const style = win.getComputedStyle(source);
    for (const property of paint) {
      const value = style.getPropertyValue(property);
      if (/url\s*\(|@import|[<>]/i.test(value)) { throw new Error("The graph contains a nonlocal screenshot paint resource."); }
      if (value) { target.setAttribute(property, value); }
    }
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg"); clone.setAttribute("width", String(size.width)); clone.setAttribute("height", String(size.height));
  const text = new XMLSerializer().serializeToString(clone), bytes = new TextEncoder().encode(text).byteLength;
  if (bytes > graphExportLimits.bytes) { throw new Error("The rendered graph screenshot exceeds 8 MiB. Narrow its visible graph before copying."); }
  const result = Object.freeze({ ...size, text, bytes }); snapshots.add(result); return result;
}

export async function renderGraphScreenshot(source: GraphScreenshot, options: { document: Document; signal: AbortSignal; current(): boolean }): Promise<Blob> {
  if (!snapshots.has(source)) { throw new Error("Capture the actual graph before preparing its screenshot."); }
  if (options.signal.aborted || !options.current()) { throw new Error("The graph screenshot owner changed before preparation."); }
  const image = options.document.createElement("img"), canvas = options.document.createElement("canvas");
  let url: string | null = null, timer: ReturnType<typeof setTimeout> | null = null, rejectWork: ((reason: Error) => void) | null = null;
  const abort = (): void => rejectWork?.(new Error("The graph changed before its screenshot was ready. Copy it again."));
  try {
    return await new Promise<Blob>((resolve, reject) => {
      rejectWork = reject; options.signal.addEventListener("abort", abort, { once: true });
      timer = setTimeout(() => reject(new Error("Graph screenshot preparation exceeded five seconds.")), graphExportLimits.milliseconds);
      image.onload = () => {
        try {
          if (options.signal.aborted || !options.current()) { abort(); return; }
          canvas.width = source.width; canvas.height = source.height;
          const context = canvas.getContext("2d"); if (!context) { throw new Error("PNG rendering is unavailable in this window."); }
          context.clearRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, source.width, source.height);
          canvas.toBlob(blob => {
            if (options.signal.aborted || !options.current()) { abort(); return; }
            if (!blob || blob.type !== "image/png" || !blob.size || blob.size > graphExportLimits.bytes) { reject(new Error("The graph screenshot PNG is unavailable or exceeds 8 MiB.")); return; }
            resolve(blob);
          }, "image/png");
        } catch (error) { reject(error); }
      };
      image.onerror = () => reject(new Error("The rendered graph could not be decoded for its screenshot."));
      url = URL.createObjectURL(new Blob([source.text], { type: "image/svg+xml;charset=utf-8" })); image.src = url;
    });
  } finally {
    rejectWork = null; image.onload = image.onerror = null; image.removeAttribute("src"); options.signal.removeEventListener("abort", abort);
    if (timer !== null) { clearTimeout(timer); } if (url !== null) { URL.revokeObjectURL(url); } canvas.width = canvas.height = 0;
  }
}

/** Platform acknowledgement is reported separately from late owner retirement; never rewrite clipboard state. */
export async function copyGraphScreenshot(surface: SVGSVGElement, options: { signal: AbortSignal; current(): boolean }): Promise<{ copied: true; sourceCurrent: boolean }> {
  if (options.signal.aborted || !options.current()) { throw new Error("The graph screenshot owner changed before copying."); }
  const document = surface.ownerDocument, { clipboard, Item } = clipboardPort(document), source = captureGraphScreenshot(surface);
  const blob = await renderGraphScreenshot(source, { ...options, document });
  if (options.signal.aborted || !options.current() || surface.ownerDocument !== document) { throw new Error("The graph changed before its screenshot could be copied."); }
  await clipboard.write([new Item({ "image/png": blob })]);
  return { copied: true, sourceCurrent: !options.signal.aborted && options.current() && surface.ownerDocument === document };
}
