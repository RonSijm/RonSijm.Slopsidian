import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const q = JSON.stringify, invoke = (fn, value) => `(${fn.toString()})(${q(value)})`;

function installExportBoundary({ leafId, key }) {
  const leaf = app.workspace.getLeafById(leafId), view = leaf?.view, doc = view?.containerEl.ownerDocument;
  if (!view?.isLoaded || !doc || globalThis.__basesInlineExportBoundary) throw Error("Export fixture owner unavailable");
  const prototype = doc.defaultView.HTMLAnchorElement.prototype, urlOwner = doc.defaultView.URL;
  const p = { key, leaf, view, doc, prototype, urlOwner, source: view.getViewData(), version: view.savedDocument.version,
    copyDescriptor: Object.getOwnPropertyDescriptor(doc, "execCommand"), linkDescriptor: Object.getOwnPropertyDescriptor(prototype, "click"),
    urlDescriptor: Object.getOwnPropertyDescriptor(urlOwner, "createObjectURL"), createUrl: urlOwner.createObjectURL, blobs: new Map(), copy: null, csv: null };
  p.current = () => app.workspace.getLeafById(leafId) === leaf && leaf.view === view && view.isLoaded && view.getViewData() === p.source && view.savedDocument.version === p.version;
  p.copyCommand = command => {
    if (command !== "copy" || !p.current()) throw Error("Unowned copy command");
    const target = doc.activeElement;
    if (!target?.matches("[data-bases-copy-boundary]")) throw Error("Missing declared table copy boundary");
    const data = new doc.defaultView.DataTransfer(), event = new doc.defaultView.ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData: data });
    target.dispatchEvent(event);
    p.copy = { payload: Object.fromEntries([...data.types].map(type => [type, data.getData(type)])), prevented: event.defaultPrevented,
      popoverClosed: !doc.querySelector("[data-bases-inline-popover]"), physicalClipboard: false };
    return event.defaultPrevented;
  };
  p.urlCommand = function(blob) {
    const url = Reflect.apply(p.createUrl, this, [blob]);
    if (p.current() && blob?.type === "text/csv;charset=utf-8") p.blobs.set(url, blob);
    return url;
  };
  p.linkCommand = function() {
    if (!p.current() || this.ownerDocument !== doc || !this.download || !this.href.startsWith("blob:")) throw Error("Unowned download command");
    const capture = p.csv = { filename: this.download, url: this.href,
      popoverClosed: !doc.querySelector("[data-bases-inline-popover]"), physicalDownload: false, capture: "actual Blob.text at URL/anchor boundary" };
    try {
      const blob = p.blobs.get(this.href), origin = new urlOwner(this.href).origin;
      if (!blob || origin !== doc.location.origin) throw Error("The actual CSV Blob does not belong to this document's origin");
      Object.assign(capture, { origin, mime: blob.type, size: blob.size });
      // No network fetch is needed or permitted by the native connect-src policy.
      // Observe the producer's real Blob and keep rejection handled immediately.
      capture.promise = blob.text().then(text => { capture.text = text; return text; }, error => { capture.error = String(error); return null; });
    } catch (error) { capture.error = String(error); throw error; }
  };
  const installed = [];
  try {
    for (const [owner, name, value, descriptor] of [[doc, "execCommand", p.copyCommand, p.copyDescriptor], [urlOwner, "createObjectURL", p.urlCommand, p.urlDescriptor], [prototype, "click", p.linkCommand, p.linkDescriptor]]) {
      Object.defineProperty(owner, name, { configurable: true, writable: true, value });
      installed.push({ owner, name, descriptor, installedDescriptor: Object.getOwnPropertyDescriptor(owner, name) });
    }
  } catch (error) {
    for (const { owner, name, descriptor } of installed.reverse()) {
      if (descriptor) Object.defineProperty(owner, name, descriptor); else delete owner[name];
    }
    throw error;
  }
  p.leases = installed;
  globalThis.__basesInlineExportBoundary = p;
}

async function readExportBoundary(key) {
  const p = globalThis.__basesInlineExportBoundary;
  if (p?.key !== key || !p.current()) throw Error("Export source changed");
  const copy = p.copy, csv = p.csv;
  if (!copy || !csv) throw Error("Export receipt missing");
  await csv.promise;
  if (globalThis.__basesInlineExportBoundary !== p || !p.current() || p.copy !== copy || p.csv !== csv) throw Error("Export boundary changed while reading");
  if (csv.error) throw Error(csv.error);
  const parsed = new p.doc.defaultView.DOMParser().parseFromString(copy.payload["text/html"], "text/html");
  return { copy, csv: { filename: csv.filename, text: csv.text, origin: csv.origin, mime: csv.mime, size: csv.size,
    popoverClosed: csv.popoverClosed, physicalDownload: false, capture: csv.capture },
    html: { tables: parsed.querySelectorAll("table").length, rows: parsed.querySelectorAll("tbody tr").length, headers: parsed.querySelectorAll("th").length },
    sourceUnchanged: p.view.getViewData() === p.source, versionUnchanged: p.view.savedDocument.version === p.version };
}

function restoreExportBoundary(key) {
  const p = globalThis.__basesInlineExportBoundary;
  if (p?.key !== key) throw Error("Export boundary owner changed");
  for (const { owner, name, installedDescriptor } of p.leases) {
    const descriptor = Object.getOwnPropertyDescriptor(owner, name);
    if (!descriptor || Reflect.ownKeys(descriptor).length !== Reflect.ownKeys(installedDescriptor).length
      || Reflect.ownKeys(installedDescriptor).some(key => descriptor[key] !== installedDescriptor[key])) throw Error("A foreign export boundary replaced this fixture");
  }
  if (p.copyDescriptor) Object.defineProperty(p.doc, "execCommand", p.copyDescriptor); else delete p.doc.execCommand;
  if (p.linkDescriptor) Object.defineProperty(p.prototype, "click", p.linkDescriptor); else delete p.prototype.click;
  if (p.urlDescriptor) Object.defineProperty(p.urlOwner, "createObjectURL", p.urlDescriptor); else delete p.urlOwner.createObjectURL;
  p.blobs.clear(); delete globalThis.__basesInlineExportBoundary;
  return { copyCommandRestored: true, anchorClickRestored: true, blobUrlFactoryRestored: true };
}

/** Actual Results actions, with declared renderer-only copy/download sinks.
 * The real CSV Blob is inspected without network fetch, OS download or picker. */
export async function checkInlineBaseExports(tools, { leafId, headers, rows, title }) {
  const key = "bases-inline-export-" + randomUUID(), pane = `[data-bases-view=${q(leafId)}]`;
  await tools.evaluate(invoke(installExportBoundary, { leafId, key }));
  let primary = null, result;
  try {
    for (const action of ["copy", "csv"]) {
      await tools.click(pane + ' [data-bases-toolbar-control="results"]');
      await tools.wait('document.querySelector("[data-bases-inline-' + action + ']")?.checkVisibility()', "current Results " + action + " action");
      await tools.click('[data-bases-inline-' + action + ']');
      await tools.wait("Boolean(globalThis.__basesInlineExportBoundary?." + action + ")", "declared renderer " + action + " receipt");
    }
    result = await tools.evaluate(invoke(readExportBoundary, key));
    assert.equal(result.sourceUnchanged, true); assert.equal(result.versionUnchanged, true);
    assert.deepEqual(Object.keys(result.copy.payload).sort(), ["obsidian/table", "text/html", "text/markdown", "text/plain"]);
    assert.deepEqual(JSON.parse(result.copy.payload["obsidian/table"]), { header: headers, rows, alignment: headers.map(() => null) });
    const text = delimiter => [headers, ...rows].map(row => row.map(cell => cell.includes(delimiter) || /["\r\n]/.test(cell) ? '"' + cell.replaceAll('"', '""') + '"' : cell).join(delimiter)).join("\n");
    assert.equal(result.copy.payload["text/plain"], text("\t")); assert.equal(result.csv.text, text(","));
    assert.equal(result.csv.filename, title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, "").slice(0, 120) + ".csv");
    assert.equal(result.csv.mime, "text/csv;charset=utf-8"); assert.equal(result.csv.size, Buffer.byteLength(result.csv.text));
    assert.deepEqual(result.html, { tables: 1, rows: rows.length, headers: headers.length });
    assert.equal(result.copy.prevented, true); assert.equal(result.copy.popoverClosed, true); assert.equal(result.copy.physicalClipboard, false); assert.equal(result.csv.popoverClosed, true);
  } catch (error) { primary = error; }
  finally {
    try { const cleanup = await tools.evaluate(invoke(restoreExportBoundary, key)); if (result) result.cleanup = cleanup; }
    catch (error) { primary = primary ? new AggregateError([primary, error], "Export interaction and boundary cleanup failed") : error; }
  }
  if (primary) throw primary;
  return result;
}
