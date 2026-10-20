import { Marked } from "marked";
import { BASE_EXPORT_MAX_BYTES, serializeBaseExport, type BaseExportTable } from "./bases-export";

export type BaseClipboardPayload = Readonly<Record<"text/plain" | "text/markdown" | "text/html" | "obsidian/table", string>>;
const markdown = new Marked({ gfm: true, breaks: false, async: false });

/** Native table representations retain the displayed text, including formula markers. */
export function baseClipboardPayload(table: BaseExportTable): BaseClipboardPayload {
  const plain = serializeBaseExport(table, "tsv", false).text;
  const header = table.headers.map(text => text.replaceAll("|", "\\|"));
  const rows = table.rows.map(row => row.map(cell => cell.text.replaceAll("|", "\\|")));
  const widths = header.map((cell, column) => Math.max(cell.length, ...rows.map(row => row[column].length)) + 2);
  // A sparse very wide cell pads every row in native Markdown. Bound that
  // expansion before allocating it, in addition to the complete UTF-8 check.
  const markdownUnits = (widths.reduce((sum, width) => sum + width + 1, 1) + 1) * (rows.length + 2);
  if (markdownUnits > BASE_EXPORT_MAX_BYTES) throw Error("The complete rich table exceeds the 2 MiB clipboard limit. Narrow this view before copying.");
  const line = (cells: readonly string[]): string => "|" + cells.map((cell, column) => {
    const space = widths[column] - cell.length, left = Math.floor(space / 2);
    return " ".repeat(left) + cell + " ".repeat(space - left) + "|";
  }).join("");
  const md = [line(header), "|" + widths.map(width => " " + "-".repeat(width - 2) + " |").join(""), ...rows.map(line)].join("\n");
  const payload = { "text/plain": plain, "text/markdown": md, "text/html": markdown.parse(md, { async: false }),
    "obsidian/table": JSON.stringify({ header: [...table.headers], rows: table.rows.map(row => row.map(cell => cell.text)), alignment: table.headers.map(() => null) }) };
  const encoder = new TextEncoder();
  if (Object.values(payload).reduce((bytes, value) => bytes + encoder.encode(value).byteLength, 0) > BASE_EXPORT_MAX_BYTES) throw Error("The complete rich table exceeds the 2 MiB clipboard limit. Narrow this view before copying.");
  return Object.freeze(payload);
}

/** The command is a declared renderer boundary in tests; production uses the native copy event. */
export function copyBasePayload(document: Document, payload: BaseClipboardPayload, current: () => boolean,
  command: () => boolean = () => document.execCommand("copy")): boolean {
  if (!current() || !document.body.isConnected) throw Error("This base changed before copying.");
  const previous = document.activeElement as HTMLElement | null, selection = document.getSelection?.();
  const ranges = selection && previous && previous !== document.body ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index))
    .filter(range => previous.contains(range.commonAncestorContainer)).map(range => range.cloneRange()) : [];
  const inputSelection = previous && "selectionStart" in previous ? { start: (previous as HTMLInputElement).selectionStart, end: (previous as HTMLInputElement).selectionEnd } : null;
  const textarea = document.createElement("textarea"); textarea.value = payload["text/plain"];
  textarea.dataset.basesCopyBoundary = ""; textarea.setAttribute("aria-hidden", "true");
  Object.assign(textarea.style, { position: "fixed", top: "0", left: "0", opacity: "0", pointerEvents: "none" });
  let published = false;
  const listener = (event: ClipboardEvent): void => {
    if (event.target !== textarea || document.activeElement !== textarea) return;
    event.preventDefault();
    if (!current() || !event.clipboardData) return;
    for (const [mime, text] of Object.entries(payload)) event.clipboardData.setData(mime, text);
    published = true;
  };
  document.body.append(textarea); document.addEventListener("copy", listener, { capture: true });
  try {
    if (!current()) throw Error("This base changed before copying.");
    textarea.focus({ preventScroll: true }); textarea.select();
    if (!current()) throw Error("This base changed before copying.");
    return command() && published;
  } finally {
    document.removeEventListener("copy", listener, { capture: true });
    const restore = current() && document.activeElement === textarea && previous?.isConnected && previous.ownerDocument === document;
    textarea.remove();
    if (restore) {
      previous.focus({ preventScroll: true });
      if (inputSelection && inputSelection.start !== null && inputSelection.end !== null) (previous as HTMLInputElement).setSelectionRange(inputSelection.start, inputSelection.end);
      else if (selection && ranges.length && ranges.every(range => range.commonAncestorContainer.isConnected)) { selection.removeAllRanges(); for (const range of ranges) selection.addRange(range); }
    }
  }
}

export function inlineBaseCsvFilename(name: string): string {
  const safe = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").slice(0, 120);
  return (safe || "Untitled") + ".csv";
}
