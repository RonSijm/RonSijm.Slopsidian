import assert from "node:assert/strict";
import { test } from "node:test";
import { loadInlineApi, createDocument } from "./bases-inline-dom-fixture.mjs";
const api = await loadInlineApi(null, 'export {baseClipboardPayload,copyBasePayload,inlineBaseCsvFilename} from "./client/bases-inline-export"; export {serializeBaseExport} from "./client/bases-export"');
const table = (headers, rows) => ({ headers, rows: rows.map(row => row.map(text => ({ text, number: false }))), matched: rows.length, warnings: [] });
test("Copy includes exact native TSV, centered pipe-escaped Markdown, HTML and typed table JSON", () => {
  const payload = api.baseClipboardPayload(table(["A", "B"], [["a|b", "**bold**"], ["=x", "λ"]]));
  assert.deepEqual(Object.keys(payload), ["text/plain", "text/markdown", "text/html", "obsidian/table"]);
  assert.equal(payload["text/plain"], "A\tB\na|b\t**bold**\n=x\tλ");
  assert.equal(payload["text/markdown"], "|  A   |    B     |\n| ---- | -------- |\n| a\\|b | **bold** |\n|  =x  |    λ     |");
  assert.match(payload["text/html"], /<table>/); assert.match(payload["text/html"], /<strong>bold<\/strong>/); assert.match(payload["text/html"], /a\|b/);
  assert.deepEqual(JSON.parse(payload["obsidian/table"]), { header: ["A", "B"], rows: [["a|b", "**bold**"], ["=x", "λ"]], alignment: [null, null] });
});
test("CSV default retains formula text and uses delimiter-aware LF quoting", () => {
  const result = api.serializeBaseExport(table(["=header", "Second"], [["=SUM(A1)", 'comma,quote"\r\nline']]), "csv", false);
  assert.equal(result.text, '=header,Second\n=SUM(A1),"comma,quote""\r\nline"'); assert.equal(result.protectedCells, 0);
});
test("Rich serialization bounds the complete payload without partial representations", () => {
  assert.throws(() => api.baseClipboardPayload(table(["A"], Array.from({ length: 60 }, () => ["x".repeat(20000)]))), /2 MiB/);
});
test("Sparse wide values refuse native Markdown padding before allocating a multi-megabyte table", () => {
  const rows = [["x".repeat(6000)], ...Array.from({ length: 1000 }, () => ["x"])];
  assert.ok(api.serializeBaseExport(table(["A"], rows), "tsv", false).bytes < 10000);
  assert.throws(() => api.baseClipboardPayload(table(["A"], rows)), /2 MiB/);
});
test("Native CSV uses the view filename and strips filesystem-only characters", () => {
  assert.equal(api.inlineBaseCsvFilename("Reading list"), "Reading list.csv"); assert.equal(api.inlineBaseCsvFilename('a/b: .'), "a_b_.csv"); assert.equal(api.inlineBaseCsvFilename("..."), "Untitled.csv");
});
test("The declared renderer copy command publishes all MIME data and restores only owned DOM selection", () => {
  const { doc } = createDocument(), input = doc.createElement("input"); doc.body.append(input); input.value = "retained"; input.focus(); input.setSelectionRange(2, 5);
  const data = {}, payload = api.baseClipboardPayload(table(["A"], [["B"]])); let commands = 0;
  assert.equal(api.copyBasePayload(doc, payload, () => true, () => { commands++; const target = doc.activeElement; assert.equal(target.tagName, "TEXTAREA"); const event = target.fire("copy", { clipboardData: { setData(key, value) { data[key] = value; } } }); assert.equal(event.defaultPrevented, true); return true; }), true);
  assert.deepEqual(data, payload); assert.equal(commands, 1); assert.equal(doc.activeElement, input); assert.equal(input.selectionStart, 2); assert.equal(input.selectionEnd, 5); assert.equal(doc.querySelector("[data-bases-copy-boundary]"), null);
});
test("Copying from a toolbar anchor never rewrites a foreign pane's document Selection", () => {
  const { doc } = createDocument(), anchor = doc.createElement("button"), foreign = doc.createElement("div"); doc.body.append(anchor, foreign); anchor.focus(); let clones = 0, removes = 0, adds = 0;
  doc.getSelection = () => ({ rangeCount: 1, getRangeAt: () => ({ commonAncestorContainer: foreign, cloneRange() { clones++; return this; } }), removeAllRanges() { removes++; }, addRange() { adds++; } });
  assert.equal(api.copyBasePayload(doc, api.baseClipboardPayload(table(["A"], [["B"]])), () => true, () => { doc.activeElement.fire("copy", { clipboardData: { setData() {} } }); return true; }), true);
  assert.equal(doc.activeElement, anchor); assert.deepEqual({ clones, removes, adds }, { clones: 0, removes: 0, adds: 0 });
});
test("A source retired inside the owned command cancels stale default textarea copying", () => {
  const { doc } = createDocument(); let current = true, writes = 0;
  assert.equal(api.copyBasePayload(doc, api.baseClipboardPayload(table(["A"], [["B"]])), () => current, () => { current = false; const event = doc.activeElement.fire("copy", { clipboardData: { setData() { writes++; } } }); assert.equal(event.defaultPrevented, true); return true; }), false);
  assert.equal(writes, 0); assert.equal(doc.querySelector("[data-bases-copy-boundary]"), null);
});
test("An unrelated newer input copy keeps its default behavior and current focus", () => {
  const { doc } = createDocument(), newer = doc.createElement("input"); doc.body.append(newer); let current = true, writes = 0;
  assert.equal(api.copyBasePayload(doc, api.baseClipboardPayload(table(["A"], [["B"]])), () => current, () => { current = false; newer.focus(); const event = newer.fire("copy", { clipboardData: { setData() { writes++; } } }); assert.equal(event.defaultPrevented, false); return true; }), false);
  assert.equal(writes, 0); assert.equal(doc.activeElement, newer); assert.equal(doc.querySelector("[data-bases-copy-boundary]"), null);
});
test("A failed or throwing command leaves no listener or temporary textarea", () => {
  const { doc } = createDocument(), payload = api.baseClipboardPayload(table(["A"], []));
  assert.equal(api.copyBasePayload(doc, payload, () => true, () => false), false);
  assert.throws(() => api.copyBasePayload(doc, payload, () => true, () => { throw Error("copy refused"); }), /copy refused/);
  assert.equal(doc.querySelector("[data-bases-copy-boundary]"), null); assert.equal((doc.listeners.get("copy") ?? []).length, 0);
});
test("A stale owner refuses copy before touching renderer focus or the command", () => {
  const { doc } = createDocument(); let commands = 0; assert.throws(() => api.copyBasePayload(doc, api.baseClipboardPayload(table(["A"], [])), () => false, () => { commands++; return true; }), /changed/);
  assert.equal(commands, 0); assert.equal(doc.activeElement, doc.body); assert.equal(doc.body.childNodes.length, 0);
});
