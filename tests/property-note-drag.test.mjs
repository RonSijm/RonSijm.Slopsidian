import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, api;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime/property-note-drag-tests-"));
  const output = join(directory, "feature.cjs");
  await build({ stdin: { contents: 'export * from "./client/property-note-drag";export {TFile,TFolder} from "./client/vault";export {FileManager} from "./client/file-manager";export {Events} from "./client/events";export {FileExplorerView} from "./client/file-explorer-view";export {ExplorerSelection} from "./client/file-explorer-model";export {propertyNoteMarkup,propertyNoteBareMarkup} from "./client/reading";', resolveDir: root }, outfile: output, bundle: true, packages: "external", platform: "node", format: "cjs", logLevel: "silent", plugins: [{ name: "expose-real-reading-link-owner", setup(plugin) { plugin.onLoad({ filter: /[\\/]client[\\/]reading\.ts$/ }, async ({ path }) => ({ loader: "ts", contents: await readFile(path, "utf8") + '\nexport {sourceMarkup as propertyNoteMarkup};export const propertyNoteBareMarkup=(content:string)=>markdown.parse(content);' })); } }] });
  api = createRequire(import.meta.url)(output);
});
after(async () => { if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/property-note-drag-tests-[^/]+$/); await rm(directory, { recursive: true }); } });
const drain = () => new Promise(resolve => setImmediate(resolve));

class Element extends EventTarget {
  constructor(document, tag = "div") { super(); this.ownerDocument = document; this.tagName = tag.toUpperCase(); this.parentElement = null; this.children = []; this.dataset = {}; this.attributes = new Map(); this.classes = new Set(); this.hidden = false; this.inert = false; this.textContent = ""; this.classList = { add: (...names) => names.forEach(name => this.classes.add(name)), remove: (...names) => names.forEach(name => this.classes.delete(name)), contains: name => this.classes.has(name) }; }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); } get className() { return [...this.classes].join(" "); }
  get isConnected() { return Boolean(this.connected || this.parentElement?.isConnected); }
  append(...values) { for (const child of values) { child.remove(); child.parentElement = this; this.children.push(child); } }
  remove() { if (this.parentElement) { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); } this.parentElement = null; }
  contains(value) { for (let node = value; node; node = node.parentElement) { if (node === this) { return true; } } return false; }
  matches(selector) { if (selector === "[inert]") { return this.inert; } if (selector.startsWith(".")) { return this.classList.contains(selector.slice(1)); } const match = /^\[data-([\w-]+)\]$/.exec(selector); return Boolean(match && Object.hasOwn(this.dataset, match[1].replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()))); }
  closest(selector) { for (let node = this; node; node = node.parentElement) { if (node.matches(selector)) { return node; } } return null; }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
  getAttribute(name) { if (this.attributes.has(name)) { return this.attributes.get(name); } if (name.startsWith("data-")) { const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()); return Object.hasOwn(this.dataset, key) ? String(this.dataset[key]) : null; } return null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); if (name.startsWith("data-")) { this.dataset[name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = String(value); } }
  removeAttribute(name) { this.attributes.delete(name); if (name.startsWith("data-")) { delete this.dataset[name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())]; } }
  get draggable() { return this.getAttribute("draggable") === "true"; } set draggable(value) { this.setAttribute("draggable", String(value)); }
  checkVisibility() { for (let node = this; node; node = node.parentElement) { if (node.hidden || node.inert) { return false; } } return this.isConnected; }
  get outerHTML() { const escape = value => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;"); const attributes = new Map(this.attributes); if (this.href !== undefined) { attributes.set("href", this.href); } if (this.className) { attributes.set("class", this.className); } for (const [name, value] of Object.entries(this.dataset)) { attributes.set("data-" + name.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase()), value); } return "<" + this.tagName.toLowerCase() + [...attributes].map(([name, value]) => " " + name + '="' + escape(value) + '"').join("") + ">" + (this.children.length ? this.children.map(child => child.outerHTML).join("") : escape(this.textContent)) + "</" + this.tagName.toLowerCase() + ">"; }
}
class Document extends EventTarget { constructor() { super(); this.defaultView = new EventTarget(); this.defaultView.AbortController = AbortController; this.body = new Element(this, "body"); this.body.connected = true; this.documentElement = this.body; this.hidden = false; } createElement(tag) { return new Element(this, tag); } }
class Transfer { constructor() { this.data = new Map(); this.effectAllowed = "uninitialized"; this.dropEffect = "none"; } get types() { return [...this.data.keys()]; } setData(name, value) { this.data.set(name, value); } getData(name) { return this.data.get(name) ?? ""; } }
const event = (type, transfer, values = {}) => Object.assign(new Event(type, { cancelable: true }), { dataTransfer: transfer, relatedTarget: null, ...values });

function fixture() {
  const document = new Document(), files = new Map(), config = new Map([["useMarkdownLinks", false], ["newLinkFormat", "shortest"]]);
  const vault = Object.assign(new api.Events(), { rootPath: "owned-vault", adapter: {}, readOnly: false, getFileByPath: path => files.get(path) instanceof api.TFile ? files.get(path) : null, getAbstractFileByPath: path => files.get(path) ?? null, getFiles: () => [...files.values()].filter(file => file instanceof api.TFile), getConfig: name => config.get(name) });
  const panes = new Map(), tree = {}, workspace = Object.assign(new api.Events(), { isChangingFiles: false, isChangingLayout: false, sessions: new Map(), leaves: () => [...panes.values()], getLeafById: id => panes.get(id) ?? null, viewTypeForExtension: extension => extension === "md" ? "markdown" : null });
  const app = { vault, workspace, changingVault: false, core: { busy: false, isEnabled: () => true } }; workspace.app = app;
  app.fileManager = new api.FileManager(app);
  const add = path => { const file = new api.TFile(vault, { path, basename: path.split("/").at(-1).replace(/\.[^.]+$/, ""), extension: path.split(".").at(-1), stat: { ctime: 1, mtime: 1, size: 0 } }); files.set(path, file); return file; };
  const sourceFile = add("Notes/Source.md"), targetFile = add("Properties/Values.md");
  const view = (id, file) => { const containerEl = document.createElement("div"), leaf = { id, parent: tree, getRoot: () => tree }; const value = { app, leaf, file, containerEl, isLoaded: true, mode: "preview", editing: "preview", getMode() { return this.mode; }, getEditingMode() { return this.editing; } }; leaf.view = value; panes.set(id, leaf); document.body.append(containerEl); return value; };
  const sourceView = view("source", sourceFile), targetView = view("target", targetFile), source = document.createElement("a"); sourceView.containerEl.append(source);
  const row = document.createElement("div"), value = document.createElement("div"), target = document.createElement("div"), status = document.createElement("div"); row.className = "metadata-property"; row.dataset.propertyKey = "links"; value.className = "metadata-property-value"; target.className = "multi-select-container"; status.className = "metadata-property-error"; value.append(target); row.append(value, status); targetView.containerEl.append(row);
  const calls = [], pending = [], writes = [], extra = []; let binding = null, targetOwned = true;
  const append = (values, guard) => { guard("exact target source"); calls.push([...values]); return new Promise((resolve, reject) => pending.push({ values: [...values], guard, resolve, reject })); };
  const dispose = api.bindDrop(app, target, targetFile.path, append, () => targetOwned);
  const start = (items = [{ file: sourceFile }], custom = {}) => { binding?.(); const stable = api.capturePropertyNoteDragOwner(sourceView); binding = api.bindPropertyNoteDragSource(app, source, "internal-link", () => ({ items, current: () => !app.core.busy && !workspace.isChangingFiles && stable(), leaseCurrent: custom.leaseCurrent ?? stable })); const transfer = new Transfer(), started = event("dragstart", transfer); source.dispatchEvent(started); return { transfer, started }; };
  const over = transfer => { const value = event("dragover", transfer); target.dispatchEvent(value); return value; };
  const drop = transfer => { const value = event("drop", transfer); target.dispatchEvent(value); return value; };
  const end = transfer => source.dispatchEvent(event("dragend", transfer));
  const finish = async () => { const task = pending.shift(); assert.ok(task, "accepted drop reached its one owned queue"); app.core.busy = true; workspace.isChangingFiles = true; try { task.guard("exact target source"); writes.push(task.values); task.resolve(true); } catch (issue) { task.reject(issue); } finally { app.core.busy = false; workspace.isChangingFiles = false; } await drain(); };
  const close = () => { binding?.(); dispose(); extra.forEach(dispose => dispose()); };
  return { app, vault, workspace, document, files, config, panes, add, sourceFile, targetFile, sourceView, targetView, source, row, value, target, status, calls, pending, writes, extra, start, over, drop, end, finish, close, dispose, own: value => { targetOwned = value; } };
}

test("a real source gesture publishes only an opaque app-local token; hover writes nothing", () => {
  const f = fixture(); try { const { transfer, started } = f.start(); assert.equal(started.defaultPrevented, false); assert.equal(transfer.effectAllowed, "all"); assert.deepEqual(transfer.types, [api.PROPERTY_NOTE_DRAG]); assert.match(transfer.getData(api.PROPERTY_NOTE_DRAG), /^[a-f0-9-]{36}$/); assert.equal(transfer.getData("text/plain"), ""); assert.equal(f.over(transfer).defaultPrevented, true); assert.equal(transfer.dropEffect, "copy"); assert.equal(f.value.classList.contains("is-being-dragged-over"), true); assert.deepEqual(f.calls, []); assert.deepEqual(f.writes, []); f.end(transfer); assert.equal(f.value.classList.contains("is-being-dragged-over"), false); f.drop(transfer); assert.deepEqual(f.calls, []); } finally { f.close(); }
});

test("one consumed drop survives normal dragend and the core/file queue, but cannot be replayed", async () => {
  const f = fixture(); try { const { transfer } = f.start(); f.over(transfer); f.drop(transfer); f.end(transfer); assert.equal(f.value.classList.contains("is-being-dragged-over"), false); assert.deepEqual(f.calls, [[f.app.fileManager.generateMarkdownLink(f.sourceFile, f.targetFile.path)]]); f.drop(transfer); assert.equal(f.calls.length, 1); await f.finish(); assert.deepEqual(f.writes, f.calls); } finally { f.close(); }
});

test("a mixed batch ignores folders, retains order and duplicates, and enters one queue transaction", async () => {
  const f = fixture(); try { const other = f.add("Other/Second.md"), folder = new api.TFolder(f.vault, "Other"), items = [{ file: f.sourceFile }, { file: folder }, { file: other }, { file: f.sourceFile }]; const { transfer } = f.start(items); f.drop(transfer); assert.deepEqual(f.calls, [["[[Source]]", "[[Second]]", "[[Source]]"]]); assert.equal(f.pending.length, 1); await f.finish(); assert.equal(f.writes.length, 1); assert.equal(folder.children.length, 0); } finally { f.close(); }
});

test("real FileManager formatting is shared by file, heading, labelled bookmark and URL sources", async () => {
  for (const markdown of [false, true]) for (const format of ["shortest", "relative", "absolute"]) { const f = fixture(); try { f.config.set("useMarkdownLinks", markdown); f.config.set("newLinkFormat", format); const items = [{ file: f.sourceFile }, { file: f.sourceFile, subpath: "#Heading λ" }, { file: f.sourceFile, subpath: "#Heading λ", alias: "Saved label Ω" }, { url: "https://example.com/path?x=1" }, { linktext: "Missing note#Original" }]; const expected = [f.app.fileManager.generateMarkdownLink(f.sourceFile, f.targetFile.path), f.app.fileManager.generateMarkdownLink(f.sourceFile, f.targetFile.path, "#Heading λ"), f.app.fileManager.generateMarkdownLink(f.sourceFile, f.targetFile.path, "#Heading λ", "Saved label Ω"), "https://example.com/path?x=1", "Missing note#Original"]; const { transfer } = f.start(items); f.drop(transfer); await f.finish(); assert.deepEqual(f.writes, [expected]); } finally { f.close(); } }
});

test("external/plaintext, forged, foreign-app and replayed transfers cannot append or fall through to native text drop", () => {
  const f = fixture(), other = fixture(); try { const plain = new Transfer(); plain.setData("text/plain", "Notes/Source.md"); plain.setData("text/uri-list", "file:///private.md"); for (const transfer of [plain, (() => { const t = new Transfer(); t.setData(api.PROPERTY_NOTE_DRAG, "forged"); return t; })()]) { assert.equal(f.over(transfer).defaultPrevented, true); assert.equal(transfer.dropEffect, "none"); assert.equal(f.drop(transfer).defaultPrevented, true); } const { transfer } = f.start(); other.drop(transfer); assert.deepEqual(other.calls, []); transfer.setData(api.PROPERTY_NOTE_DRAG, "changed token"); f.drop(transfer); assert.deepEqual(f.calls, []); assert.deepEqual(f.writes, []); } finally { f.close(); other.close(); }
});

for (const [name, revoke, visibleError = true] of [
  ["root", f => { f.vault.rootPath = "different"; }], ["adapter", f => { f.vault.adapter = {}; }], ["file identity", f => { f.files.set(f.sourceFile.path, f.targetFile); }], ["rename", f => { f.sourceFile.path = "Renamed.md"; }],
  ["source pane", f => { f.sourceView.leaf.view = {}; }], ["source parent", f => { f.sourceView.leaf.parent = {}; }], ["source file", f => { f.sourceView.file = f.targetFile; }], ["source mode", f => { f.sourceView.mode = "source"; }], ["source unload", f => { f.sourceView.isLoaded = false; }],
  ["target pane", f => { f.targetView.leaf.view = {}; }], ["target mode", f => { f.targetView.mode = "source"; }], ["target document", f => { f.target.ownerDocument = new Document(); }, false], ["target topology", f => { f.target.remove(); }, false], ["readonly", f => { f.vault.readOnly = true; }],
  ["format preference", f => { f.config.set("newLinkFormat", "relative"); }], ["link syntax preference", f => { f.config.set("useMarkdownLinks", true); }], ["formatter", f => { f.app.fileManager.generateMarkdownLink = () => "changed"; }], ["new ambiguous filename", f => { f.add("Else/Source.md"); }], ["target disposal", f => { f.dispose(); }, false]
]) test(`accepted source lease refuses ${name} changes inside the queue`, async () => {
  const f = fixture(); try { const { transfer } = f.start(); f.drop(transfer); f.end(transfer); revoke(f); await f.finish(); assert.deepEqual(f.writes, []); if (visibleError) { assert.match(f.status.textContent, /changed|owner|current|vault/i); } else { assert.equal(f.status.textContent, "", "retired controls do not update error UI"); } } finally { f.close(); }
});

test("a captured source-specific proof is rechecked after drop rather than the ephemeral drag state", async () => {
  const f = fixture(); let current = true; try { const { transfer } = f.start([{ file: f.sourceFile, subpath: "#Heading" }], { leaseCurrent: () => current }); f.drop(transfer); f.end(transfer); current = false; await f.finish(); assert.deepEqual(f.writes, []); } finally { f.close(); }
});

test("readonly/inert/stale targets refuse before append; Escape, leave and source disposal remove hover", () => {
  for (const block of [f => { f.vault.readOnly = true; }, f => { f.row.inert = true; }, f => { f.own(false); }]) { const f = fixture(); try { const { transfer } = f.start(); block(f); f.over(transfer); f.drop(transfer); assert.deepEqual(f.calls, []); assert.equal(f.value.classList.contains("is-being-dragged-over"), false); } finally { f.close(); } }
  const f = fixture(); try { const { transfer } = f.start(); f.over(transfer); f.target.dispatchEvent(event("dragleave", transfer)); assert.equal(f.value.classList.contains("is-being-dragged-over"), false); f.over(transfer); f.document.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape", isComposing: false })); assert.equal(f.value.classList.contains("is-being-dragged-over"), false); f.drop(transfer); assert.deepEqual(f.calls, []); const next = f.start(); f.over(next.transfer); f.close(); assert.equal(f.value.classList.contains("is-being-dragged-over"), false); assert.equal(f.source.draggable, false); } finally { f.close(); }
});

test("invalid URL protocols and folder-only sources fail closed without a token", () => {
  const f = fixture(); try { for (const items of [[{ url: "javascript:alert(1)" }], [{ url: "file:///private.md" }], [{ file: new api.TFolder(f.vault, "Folder") }]]) { const { transfer, started } = f.start(items); assert.equal(started.defaultPrevented, true); assert.deepEqual(transfer.types, []); f.drop(transfer); assert.deepEqual(f.calls, []); } } finally { f.close(); }
});

function explorer(f, selected) {
  const leaf = f.sourceView.leaf, tree = f.document.createElement("div"), rows = [], selection = new api.ExplorerSelection(); f.sourceView.containerEl.append(tree);
  const view = Object.assign(Object.create(api.FileExplorerView.prototype), { app: f.app, leaf, sourceRoot: f.vault.rootPath, containerEl: f.sourceView.containerEl, tree, fileItems: Object.create(null), refreshing: false, openingSelection: null, mutatingSelection: null, noteDrag: null, linkDrag: null, noteDragHover: null, selectionMode: selected, selection }); Object.defineProperty(view, "isLoaded", { value: true, writable: true }); leaf.view = view;
  for (const file of [f.sourceFile, f.targetFile]) { const row = f.document.createElement("button"); row.dataset.explorerPath = file.path; tree.append(row); rows.push(row); view.fileItems[file.path] = { file, titleEl: row }; }
  view.rows = () => rows; view.say = message => { view.message = message; };
  if (selected) for (const file of [f.sourceFile, f.targetFile]) selection.choose(view.visibleEntries(), { path: file.path, file }, true);
  f.extra.push(() => view.clearNoteDrag()); return { view, rows };
}
test("actual Files single-row source needs no selection mode and selected-note copy retains its move channel", async () => {
  for (const selected of [false, true]) { const f = fixture(); try { const { view, rows } = explorer(f, selected), transfer = new Transfer(); assert.equal(selected ? view.beginNoteDrag(rows[0], transfer) : view.beginLinkDrag(rows[0], transfer), true); assert.equal(transfer.effectAllowed, "all"); assert.match(transfer.getData(api.PROPERTY_NOTE_DRAG), /^[a-f0-9-]{36}$/); if (selected) { assert.match(transfer.getData("application/x-slopsidian-selected-notes"), /^[a-f0-9-]{36}$/); } f.drop(transfer); view.clearNoteDrag(); await f.finish(); assert.deepEqual(f.writes[0], selected ? ["[[Source]]", "[[Values]]"] : ["[[Source]]"]); } finally { f.close(); } }
});

test("the real Reading renderer maps only generated Markdown/wiki anchors, excluding raw HTML marker spoofing", () => {
  const prior = globalThis.document; globalThis.document = new Document();
  try {
    const result = api.propertyNoteMarkup('[[Target#Heading|Visible label]]\n\n[Markdown](Other.md#Section)\n\n<a data-slopsidian-note-link="forged" href="Hidden.md">Spoof</a>\n', 0);
    assert.deepEqual([...result.noteLinks.values()], [{ href: "Target#Heading", wiki: true }, { href: "Other.md#Section", wiki: false }]);
    assert.equal(result.noteLinks.has("forged"), false); assert.equal(result.noteLinks.size, 2);
    assert.ok([...result.noteLinks.keys()].every(key => /^[a-f0-9-]{36}$/.test(key)));
    assert.match(result.html, /data-slopsidian-note-link="forged"/);
    for (const id of result.noteLinks.keys()) { assert.ok(result.html.includes('data-slopsidian-note-link="' + id + '"')); }
  } finally { if (prior === undefined) { delete globalThis.document; } else { globalThis.document = prior; } }
});

test("Reading source-link capture is reset before independent Markdown rendering", () => {
  const prior = globalThis.document; globalThis.document = new Document();
  try { api.propertyNoteMarkup("[[Captured]]", 0); const bare = api.propertyNoteBareMarkup("[[Independent]]"); assert.match(bare, /data-slopsidian-link="Independent"/); assert.doesNotMatch(bare, /data-slopsidian-note-link/); }
  finally { if (prior === undefined) { delete globalThis.document; } else { globalThis.document = prior; } }
});
