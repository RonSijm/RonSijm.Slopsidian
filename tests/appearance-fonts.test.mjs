import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { root } from "./host.mjs";

let temporary, feature;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); temporary = await mkdtemp(join(root, ".runtime", "appearance-font-tests-"));
  const outfile = join(temporary, "feature.mjs");
  await build({ stdin: { contents: 'export * from "./client/appearance-fonts"; export { Appearance } from "./client/appearance";', resolveDir: root }, outfile, bundle: true, format: "esm", platform: "node", external: ["electron"], banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' }, logLevel: "silent", plugins: [{ name: "declared-font-dialog-boundary", setup(b) {
    b.onResolve({ filter: /^\.\/appearance-font-modal$/ }, () => ({ path: "font-dialog", namespace: "fixture" }));
    b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: 'export class AppearanceFontModal { constructor(app, options) {this.app=app;this.options=options;this.isOpen=false} open(document) {this.document=document;this.isOpen=true} dispose() {if(this.isOpen){this.isOpen=false;this.options.closed()}} }' }));
  } }] });
  feature = await import(pathToFileURL(outfile));
});
after(async () => { if (temporary) { assert.match(relative(root, temporary).replaceAll("\\", "/"), /^\.runtime\/appearance-font-tests-[^/]+$/); await rm(temporary, { recursive: true }); } });

test("font drafts retain order and opaque entry identities while changes remain detached from the saved list", () => {
  const saved = "Georgia, Courier New, Arial", d = new feature.AppearanceFontDraft(saved), entries = [...d.entries];
  assert.equal(d.move(entries[2].id, 0), true); assert.equal(d.entries[0], entries[2]); assert.equal(d.value(), "Arial, Georgia, Courier New");
  assert.equal(d.remove(entries[0].id), true); assert.equal(d.value(), "Arial, Courier New"); assert.equal(saved, "Georgia, Courier New, Arial");
  assert.equal(d.move(9001, 0), false); assert.equal(d.move(entries[2].id, -1), false); assert.equal(d.move(entries[2].id, 2), false); assert.equal(d.move(entries[2].id, .5), false);
});
test("font drafts normalize only names, preserve imported repeats and ignore exact duplicate additions", () => {
  const d = new feature.AppearanceFontDraft("  Georgia , Georgia , Courier New "); assert.equal(d.value(), "Georgia, Georgia, Courier New");
  assert.equal(d.add(" Georgia "), false); assert.equal(d.add("georgia"), true); assert.equal(d.value(), "Georgia, Georgia, Courier New, georgia");
  const old = d.entries[0]; d.remove(old.id); d.add("Café Ω"); assert.ok(d.entries.every(e => e.id !== old.id));
});
test("draft limits and invalid names refuse atomically and an emptied draft means theme defaults", () => {
  const d = new feature.AppearanceFontDraft(Array.from({ length: 8 }, (_, i) => "Font " + i).join(", ")), original = d.value();
  for (const bad of ["Ninth", "Arial, Georgia", "url(font)", "Arial; color:red", "</style>", "\u0000Arial", "", "A".repeat(101)]) { assert.throws(() => d.add(bad)); assert.equal(d.value(), original); }
  for (const entry of [...d.entries]) { d.remove(entry.id); } assert.equal(d.value(), "");
});
test("font inventories use only bounded family metadata, deduplicate faces and retain validated Unicode names", () => {
  const blob = () => { throw Error("Font bytes must not be read"); };
  assert.deepEqual(feature.appearanceFontInventory([{ family: "Georgia", blob }, { family: "Georgia", blob }, { family: "Café Ω", blob }, { family: "Bad;Font", blob }]), ["Café Ω", "Georgia"]);
  for (const bad of [null, {}, [{ family: 7 }], [null], Array(20001).fill({ family: "A" }), Array.from({ length: 4001 }, (_, i) => ({ family: "Font " + i }))]) { assert.throws(() => feature.appearanceFontInventory(bad)); }
});
test("suggestions are bounded substring matches, omit already selected names and keep deterministic source priority", () => {
  const d = new feature.AppearanceFontDraft("Georgia"), names = ["Georgia", "Arial", "Arial", "Arial Black", "Café Ω", ...Array.from({ length: 100 }, (_, i) => "Font " + i)];
  assert.deepEqual(feature.appearanceFontSuggestions("  ARI ", names, d.entries), ["Arial", "Arial Black"]);
  assert.deepEqual(feature.appearanceFontSuggestions("ω", names, d.entries), ["Café Ω"]); assert.equal(feature.appearanceFontSuggestions("", names, d.entries).length, 40);
});
test("font width detection tries independent fallbacks, restores the canvas font and does not assert availability from a fallback", () => {
  const calls = [], ctx = { font: "original", measureText() { calls.push(this.font); return { width: this.font.includes('"Installed"') ? 150 : this.font.endsWith("serif") ? 120 : 100 }; } };
  assert.equal(feature.detectLocalFont("Missing", ctx), false); assert.equal(feature.detectLocalFont("Installed", ctx), true); assert.equal(ctx.font, "original");
  assert.ok(calls.includes('72px "Missing",monospace')); assert.ok(calls.includes('72px "Missing",serif'));
  assert.equal(feature.detectLocalFont("ui-monospace", null), true); assert.equal(feature.detectLocalFont("Georgia", null), false);
  assert.throws(() => feature.detectLocalFont("Georgia", { font: "original", measureText() { throw Error("Measurement failed"); } }), /Measurement failed/);
});

const gate = () => { let resolve, reject; const promise = new Promise((ok, no) => { resolve = ok; reject = no; }); return { promise, resolve, reject }; };
function fixture() {
  const doc = { defaultView: { closed: false } }, button = { ownerDocument: doc }, rootNode = {}, app = { vault: { rootPath: "A", adapter: {}, readOnly: false, getRoot: () => rootNode }, configuration: {}, changingVault: false };
  const original = { root: "A", id: "appearance", version: "1", data: { textFontFamily: "Georgia", theme: "moonstone", future: { keep: [false, "λ"] } } }, writes = [];
  const a = Object.assign(Object.create(feature.Appearance.prototype), { app, document: original, containerEl: { isConnected: true, ownerDocument: doc, contains: value => value === button }, assetEpoch: 1, pageEpoch: 1, fontManager: null, fontManagerButton: null, writes: Promise.resolve(), updates: 0, rowUpdates: 0, update() { this.updates++; } });
  const controls = { fail: null, hold: null };
  a.change = update => {
    const operation = a.writes.then(async () => { if (controls.hold) { await controls.hold.promise; } const data = structuredClone(a.document.data); update(data); if (controls.fail) { throw controls.fail; } const saved = { ...a.document, data, version: String(writes.length + 2) }; writes.push(saved); a.document = saved; });
    a.writes = operation; return operation;
  };
  a.manageFonts("textFontFamily", "Text font", button, () => { a.rowUpdates++; });
  return { a, app, original, writes, controls, doc, button, dialog: a.fontManager };
}
test("the actual Appearance owner publishes only Save's font role and retains unrelated preference data", async () => {
  const f = fixture(); assert.equal(f.dialog.isOpen, true); assert.equal(f.dialog.options.current(), true); assert.deepEqual(f.writes, []);
  await f.dialog.options.save("Courier New, Georgia"); assert.equal(f.writes.length, 1); assert.deepEqual(f.writes[0].data, { textFontFamily: "Courier New, Georgia", theme: "moonstone", future: { keep: [false, "λ"] } });
  assert.equal(f.original.data.textFontFamily, "Georgia"); assert.equal(f.dialog.isOpen, false); assert.equal(f.a.fontManager, null); assert.equal(f.a.updates, 0); assert.equal(f.a.rowUpdates, 1);
});
test("closing a managed draft calls no configuration or style operation", () => { const f = fixture(); f.dialog.dispose(); assert.deepEqual(f.writes, []); assert.equal(f.a.updates, 0); assert.equal(f.original.data.textFontFamily, "Georgia"); });

for (const [label, change] of Object.entries({
  "vault object": f => f.app.vault = { ...f.app.vault }, "root": f => f.app.vault.rootPath = "B", "root node": f => f.app.vault.getRoot = () => ({}),
  "adapter": f => f.app.vault.adapter = {}, "provider policy": f => f.app.vault.readOnly = true, "configuration service": f => f.app.configuration = {},
  "asset epoch": f => f.a.assetEpoch++, "page epoch": f => f.a.pageEpoch++, "configuration reference": f => f.a.document = structuredClone(f.a.document),
  "configuration version": f => f.a.document.version = "2", "same-version target edit": f => f.a.document.data.textFontFamily = "Arial",
  "page disconnected": f => f.a.containerEl.isConnected = false, "page document": f => f.a.containerEl.ownerDocument = {}, "button removed": f => f.a.containerEl.contains = () => false,
  "button document": f => f.button.ownerDocument = {}, "window closed": f => f.doc.defaultView.closed = true, "vault transition": f => f.app.changingVault = true,
})) test("retained font Save refuses a replaced " + label + " before a write", async () => {
  const f = fixture(); change(f); assert.equal(f.dialog.options.current(), false); await assert.rejects(f.dialog.options.save("Courier New"), /preferences changed/); assert.deepEqual(f.writes, []); await f.a.writes.catch(() => {}); f.dialog.dispose();
});
test("a source change while Save waits in the actual controller queue is rechecked at its update boundary", async () => {
  const f = fixture(), g = gate(); f.controls.hold = g; const pending = f.dialog.options.save("Arial"); f.a.document = { ...f.a.document, version: "new" }; g.resolve(); await assert.rejects(pending, /preferences changed/); assert.deepEqual(f.writes, []); await f.a.writes.catch(() => {}); f.dialog.dispose();
});
test("a still-owned inline Save failure retires only its exact handled queue tail, leaving the draft and current saved document", async () => {
  const f = fixture(), failure = Error("Controlled save conflict"); f.controls.fail = failure;
  await assert.rejects(f.dialog.options.save("Arial"), error => error === failure); await f.a.whenIdle(); assert.equal(f.dialog.isOpen, true); assert.equal(f.a.document, f.original); assert.deepEqual(f.writes, []); f.dialog.dispose();
});
test("handling a font Save failure cannot clear a later watcher failure", async () => {
  const f = fixture(), g = gate(), first = Error("Controlled font failure"), later = Error("Later watcher failure"); f.controls.hold = g; f.controls.fail = first;
  const pending = f.dialog.options.save("Arial"), op = f.a.writes; f.a.writes = op.then(() => { throw later; }, () => { throw later; }); f.a.writes.catch(() => {}); g.resolve();
  await assert.rejects(pending, error => error === first); await assert.rejects(f.a.whenIdle(), error => error === later); assert.deepEqual(f.writes, []); f.dialog.dispose();
});
test("a failed font Save without its original page retains the unhandled failure for teardown", async () => {
  const f = fixture(), g = gate(), failure = Error("Lost owner's write failed"); f.controls.hold = g; f.controls.fail = failure; const pending = f.dialog.options.save("Arial");
  f.a.containerEl.isConnected = false; g.resolve(); await assert.rejects(pending); await assert.rejects(f.a.whenIdle()); assert.deepEqual(f.writes, []); f.dialog.dispose();
});
