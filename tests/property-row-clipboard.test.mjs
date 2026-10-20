import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { EditorState } from "@codemirror/state";
import { history, undo, redo, undoDepth } from "@codemirror/commands";
import { errorLogStub } from "./error-log-stub.mjs";

const require = createRequire(import.meta.url), root = fileURLToPath(new URL("../", import.meta.url));
const { CHANNEL, installPropertyClipboard } = require("../desktop/property-clipboard.cjs");
let output, feature;
before(async () => {
  output = await mkdtemp(join(root, ".runtime", "property-row-clipboard-tests-"));
  const module = join(output, "feature.mjs");
  await build({ stdin: { contents: 'export * from "./client/property-row-clipboard"; export { parseMarkdown } from "./client/markdown"; export { FileManager } from "./client/file-manager"; export { Editor } from "./client/editor";', resolveDir: root, loader: "ts" }, outfile: module, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub] });
  feature = await import(pathToFileURL(module).href);
});
after(async () => { if (output) { assert.match(relative(root, output).replaceAll("\\", "/"), /^\.runtime\/property-row-clipboard-tests-[^/]+$/); await rm(output, { recursive: true }); } });

class Classes {
  values = new Set();
  add(value) { this.values.add(value); } remove(value) { this.values.delete(value); }
  contains(value) { return this.values.has(value); }
  toggle(value, on = !this.values.has(value)) { on ? this.add(value) : this.remove(value); }
}
class Events {
  listeners = new Map();
  addEventListener(type, callback, capture = false) { const values = this.listeners.get(type) ?? []; values.push({ callback, capture }); this.listeners.set(type, values); }
  removeEventListener(type, callback, capture = false) { this.listeners.set(type, (this.listeners.get(type) ?? []).filter(value => value.callback !== callback || value.capture !== capture)); }
  emit(type, event, capture) { for (const listener of [...this.listeners.get(type) ?? []]) { if (capture === undefined || capture === listener.capture) { listener.callback(event); } } }
}
class Element extends Events {
  constructor(document, parent = null) { super(); this.ownerDocument = document; this.parentElement = parent; this.classList = new Classes(); this.connected = true; }
  get isConnected() { return this.connected && (!this.parentElement || this.parentElement.isConnected); }
  checkVisibility() { return this.isConnected && !this.hidden && (!this.parentElement || this.parentElement.checkVisibility()); }
  contains(element) { for (let current = element; current; current = current.parentElement) { if (current === this) return true; } return false; }
  focus() { this.ownerDocument.activeElement = this; this.ownerDocument.dispatch("focusin", event(this)); }
}
class Document extends Events {
  defaultView = { navigator: { platform: "Win32" } };
  constructor() { super(); this.body = new Element(this); this.activeElement = this.body; }
  dispatch(type, value) {
    this.emit(type, value, true); const path = []; for (let item = value.target; item; item = item.parentElement) path.push(item);
    for (const item of [...path].reverse()) { if (!value.stopped) item.emit(type, value, true); }
    for (const item of path) { if (!value.stopped) item.emit(type, value, false); }
    if (!value.stopped) this.emit(type, value, false);
    return value;
  }
}
function event(target, values = {}) { return { target, defaultPrevented: false, stopped: false, isComposing: false, key: "", button: 0, altKey: false, shiftKey: false, ctrlKey: false, metaKey: false,
  preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...values }; }
class DataTransfer {
  data = new Map(); writes = [];
  constructor(custom) { if (custom !== undefined) this.data.set("obsidian/properties", custom); }
  getData(type) { return this.data.get(type) ?? ""; }
  setData(type, value) { this.writes.push(type); this.data.set(type, value); }
}
const original = "\ufeff---\r\ntext: Exact λ\r\nnumber: 1.50 # numeric identity\r\nflag: false\r\nempty: null\r\naliases: [One, Two]\r\nnested: {a: 1, list: [old]}\r\nhex: 0x1F # unchanged\r\n---\r\n# Body\r\nExact λ 😀.\r\n";
function fixture(source = original) {
  const document = new Document(), host = new Element(document, document.body), container = new Element(document, host), errors = [], changes = [], committed = [];
  const file = { path: "Note.md", extension: "md" }, files = new Map([[file.path, file]]), sessions = new Map();
  let rows = [], owned = true, epoch = 0, gate = null, entered = null, refreshes = 0;
  const cm = { state: EditorState.create({ doc: source, extensions: [history(), EditorState.lineSeparator.of(source.includes("\r\n") ? "\r\n" : "\n")] }), dispatch(spec) {
    const transaction = spec.startState ? spec : this.state.update(spec); this.state = transaction.state;
    if (transaction.docChanged) { changes.push(transaction); session.text = editor.getValue(); }
  } }; cm.dispatch = cm.dispatch.bind(cm);
  const editor = Object.assign(Object.create(feature.Editor.prototype), { cm });
  const session = { text: source, originRoot: "vault", document: { content: source, version: "initial" }, leaves: new Set([{ editor }]),
    async save() { if (gate) { const held = gate; gate = null; entered?.(); await held; } this.document = { content: this.text, version: "saved" }; }, async reload() {} };
  sessions.set(file.path, session);
  const app = { changingVault: false, core: { isEnabled: () => true }, vault: { rootPath: "vault", readOnly: false,
    getFileByPath: path => files.get(path), getAbstractFileByPath: path => files.get(path), assertWritable() { if (this.readOnly) throw Error("read-only"); } },
    workspace: { sessions, leaves: () => [], isChangingFiles: false, isChangingLayout: false, track: value => value },
    metadataCache: { getDocument: path => files.has(path) ? { text: sessions.get(path)?.text } : undefined, async refresh() {} } };
  app.fileManager = new feature.FileManager(app);
  const render = () => {
    const values = feature.parseMarkdown(session.text).frontmatter ?? {};
    for (const row of rows) row.containerEl.connected = false;
    rows = Object.entries(values).map(([key, value]) => ({ entry: { key, value }, containerEl: new Element(document, container) })); refreshes++;
  }; render();
  const options = { app, container, rows: () => rows, getFile: () => file, current: () => owned, captureOwner: () => { const captured = epoch; return () => epoch === captured; },
    refresh: keys => { committed.push([...keys]); render(); }, error: error => errors.push(error), native: null, add: () => { f.added++; }, focusBefore: () => { f.before++; }, focusEnd: () => { f.end++; }, focusAfter: () => { f.after++; } };
  const controller = new feature.PropertyRowClipboard(options);
  const f = { document, host, container, file, files, sessions, session, editor, cm, app, errors, changes, committed, controller, options, added: 0, before: 0, end: 0, after: 0,
    get rows() { return rows; }, get refreshes() { return refreshes; }, row: key => rows.find(row => row.entry.key === key), source: () => editor.getValue(),
    owner(value) { owned = value; }, advanceEpoch() { epoch++; }, render, focus(key) { f.row(key).containerEl.focus(); },
    clipboard(operation, data = new DataTransfer()) { const e = event(document.activeElement, { clipboardData: data }); document.dispatch(operation, e); return { event: e, data }; },
    key(key, values = {}) { const e = event(document.activeElement, { key, ...values }); document.dispatch("keydown", e); return e; },
    holdSave() { let release, ready; gate = new Promise(resolve => { release = resolve; }); const started = new Promise(resolve => { ready = resolve; }); entered = ready; return { release, started }; },
  };
  return f;
}

test("all scalar/null rows copy exact Text and custom values without invented type metadata", () => {
  const f = fixture();
  for (const key of ["text", "number", "flag", "empty", "aliases", "nested"]) {
    f.focus(key); const { event: e, data } = f.clipboard("copy"); assert.equal(e.defaultPrevented, true); assert.deepEqual(data.writes, ["Text", "obsidian/properties"]);
    assert.deepEqual(JSON.parse(data.getData("obsidian/properties")), { [key]: f.row(key).entry.value }); assert.equal(Object.hasOwn(JSON.parse(data.getData("obsidian/properties")), "widget"), false);
  }
  assert.equal(f.errors.length, 0); assert.equal(f.source(), original); assert.equal(undoDepth(f.cm.state), 0);
});

test("precision checks inspect raw JSON numbers before rounding and preserve canonical finite scalars", () => {
  for (const raw of ['{"n":9007199254740993}', '{"n":0.100000000000000005}', '{"n":1e-999}', '{"n":1e999}', '{"n":-0}', '{"n":[0.1234567890123456789]}']) assert.throws(() => feature.decodePropertyClipboard(raw));
  assert.deepEqual(feature.decodePropertyClipboard('{"a":1.50,"b":1e2,"c":false,"d":null,"e":"λ"}'), { a: 1.5, b: 100, c: false, d: null, e: "λ" });
  for (const value of [Infinity, NaN, -0, 9007199254740992, undefined, 2n, () => {}]) assert.throws(() => feature.encodePropertyClipboard([{ entry: { key: "bad", value } }]));
  const cycle = {}; cycle.self = cycle; assert.throws(() => feature.encodePropertyClipboard([{ entry: { key: "bad", value: cycle } }]));
  assert.throws(() => feature.decodePropertyClipboard('{"__proto__":{"polluted":true}}')); assert.equal({}.polluted, undefined);
});

test("copy checks selected original YAML number lexemes, including nested aliases, rather than copying rounded JS values", () => {
  for (const [source, key] of [
    [original.replace("number: 1.50", "number: 0.100000000000000005"), "number"],
    ['---\nanchor: &n {value: 0.100000000000000005}\ncopy: *n\n---\nBody', "copy"],
    ['---\nnested: {value: 1e-999}\n---\nBody', "nested"],
  ]) {
    const f = fixture(source); f.focus(key); const copied = f.clipboard("copy"); assert.equal(copied.event.defaultPrevented, true); assert.deepEqual(copied.data.writes, []); assert.equal(f.errors.length, 1); assert.equal(f.source(), source);
  }
  const safe = fixture(); safe.focus("hex"); assert.deepEqual(JSON.parse(safe.clipboard("copy").data.getData("obsidian/properties")), { hex: 31 }); assert.equal(safe.errors.length, 0);
});

test("Alt toggles, Shift ranges toggle by endpoints, keyboard extends/contracts and Mod+A/Escape retain row focus", () => {
  const f = fixture(), [a, b, c] = f.rows; a.containerEl.focus();
  assert.equal(f.controller.handleItemSelection({ altKey: true, shiftKey: false }, a), true); assert.equal(f.controller.selectedCount, 1);
  f.controller.handleItemSelection({ altKey: false, shiftKey: true }, c); assert.equal(f.controller.selectedCount, 3);
  f.controller.handleItemSelection({ altKey: false, shiftKey: true }, a); assert.equal(f.controller.selectedCount, 0);
  f.key("ArrowDown", { shiftKey: true }); assert.equal(f.document.activeElement, b.containerEl); assert.equal(f.controller.selectedCount, 2);
  f.key("ArrowUp", { shiftKey: true }); assert.equal(f.document.activeElement, a.containerEl); assert.equal(f.controller.selectedCount, 1);
  f.key("a", { ctrlKey: true }); assert.equal(f.controller.selectedCount, f.rows.length); f.key("Escape"); assert.equal(f.controller.selectedCount, 0);
  f.key("ArrowUp"); assert.equal(f.before, 1); f.key("o"); assert.equal(f.added, 1); f.key("Home"); assert.equal(f.after, 1);
});

test("normal input clipboard and editing keys remain untouched even with a custom Properties payload", async () => {
  const f = fixture(); f.focus("text"); f.key("a", { ctrlKey: true }); const input = new Element(f.document, f.row("text").containerEl); input.focus();
  assert.equal(f.controller.selectedCount, 0);
  for (const operation of ["copy", "cut", "paste"]) assert.equal(f.clipboard(operation, new DataTransfer('{"text":"wrong"}')).event.defaultPrevented, false);
  assert.equal(f.key("Delete").defaultPrevented, false); assert.equal(f.key("a", { ctrlKey: true }).defaultPrevented, false);
  await f.controller.whenIdle(); assert.equal(f.source(), original); assert.equal(f.errors.length, 0);
});

test("multirow Cut uses the real whole-note writer and one isolated Undo step, retaining BOM/CRLF/body/numeric lexemes", async () => {
  const f = fixture(); f.focus("text"); f.controller.handleItemSelection({ altKey: true, shiftKey: false }, f.row("text")); f.controller.handleItemSelection({ altKey: true, shiftKey: false }, f.row("aliases"));
  const copied = f.clipboard("cut"); await f.controller.whenIdle(); assert.equal(f.errors.length, 0); assert.deepEqual(Object.keys(JSON.parse(copied.data.getData("obsidian/properties"))), ["text", "aliases"]);
  assert.equal(f.changes.length, 1); assert.equal(undoDepth(f.cm.state), 1); assert.match(f.source(), /number: 1\.50 # numeric identity\r\n/); assert.match(f.source(), /hex: 0x1F # unchanged/); assert.ok(f.source().endsWith("---\r\n# Body\r\nExact λ 😀.\r\n"));
  assert.equal(f.document.activeElement, f.row("empty").containerEl, "Cut focuses the adjusted remaining row");
  assert.deepEqual(f.committed, [["text", "aliases"]]);
  assert.equal(undo(f.cm), true); assert.equal(f.source(), original); assert.equal(redo(f.cm), true); assert.equal(Object.hasOwn(feature.parseMarkdown(f.source()).frontmatter, "text"), false);
});

test("Cutting all rows removes the complete header with body and BOM exact and restores it through Undo", async () => {
  const f = fixture(); f.focus("text"); f.key("a", { ctrlKey: true }); f.clipboard("cut"); await f.controller.whenIdle();
  assert.equal(f.errors.length, 0); assert.equal(f.source(), "\ufeff# Body\r\nExact λ 😀.\r\n"); assert.equal(f.after, 1); assert.equal(undoDepth(f.cm.state), 1); assert.equal(undo(f.cm), true); assert.equal(f.source(), original);
});

test("custom Paste merges arrays, nested mappings, null and falsy values with original xg semantics in one Undo step", async () => {
  const f = fixture(); f.focus("text"); f.clipboard("paste", new DataTransfer('{"text":null,"flag":null,"aliases":["Two","Three"],"nested":{"b":2,"list":["old","new"]},"new":false}'));
  await f.controller.whenIdle(); assert.equal(f.errors.length, 0);
  const values = feature.parseMarkdown(f.source()).frontmatter;
  assert.equal(values.text, "Exact λ"); assert.equal(values.flag, null); assert.deepEqual(values.aliases, ["One", "Two", "Three"]); assert.deepEqual(values.nested, { a: 1, b: 2, list: ["old", "new"] }); assert.equal(values.new, false);
  assert.equal(f.document.activeElement, f.row("text").containerEl, "Paste retains the actual focused property after rendering");
  assert.deepEqual(f.committed, [["flag", "aliases", "nested", "new"]], "a truthy existing title ignores incoming null and is not consumed as a changed row");
  assert.equal(undoDepth(f.cm.state), 1); assert.equal(undo(f.cm), true); assert.equal(f.source(), original);
});

test("read-only Copy remains available while Cut, Paste and Delete refuse without history or writes", async () => {
  const f = fixture(); f.app.vault.readOnly = true; f.focus("text"); assert.equal(f.clipboard("copy").event.defaultPrevented, true);
  assert.equal(f.clipboard("cut").event.defaultPrevented, true); assert.equal(f.clipboard("paste", new DataTransfer('{"text":"changed"}')).event.defaultPrevented, true); f.key("Delete");
  await f.controller.whenIdle(); assert.equal(f.errors.length, 3); assert.equal(f.source(), original); assert.equal(undoDepth(f.cm.state), 0);
});

test("plain text paste is left to its normal handler and malformed custom JSON never edits source", async () => {
  const f = fixture(); f.focus("text"); const plain = new DataTransfer(); plain.setData("Text", "text: other"); assert.equal(f.clipboard("paste", plain).event.defaultPrevented, false);
  for (const raw of ["{", "[]", "null", '{"text":0.100000000000000005}']) assert.equal(f.clipboard("paste", new DataTransfer(raw)).event.defaultPrevented, true);
  await f.controller.whenIdle(); assert.equal(f.errors.length, 4); assert.equal(f.source(), original); assert.equal(undoDepth(f.cm.state), 0);
});

test("a queued multirow cut refuses a changed selection and a queued paste refuses changed focus", async () => {
  for (const operation of ["cut", "paste"]) {
    const f = fixture(); f.focus("text"); f.controller.handleItemSelection({ altKey: true, shiftKey: false }, f.row("text")); f.controller.handleItemSelection({ altKey: true, shiftKey: false }, f.row("aliases"));
    const hold = f.holdSave(); f.clipboard(operation, new DataTransfer('{"new":"paste"}')); await hold.started;
    if (operation === "cut") f.controller.clearSelection(); else new Element(f.document, f.row("aliases").containerEl).focus();
    hold.release(); await f.controller.whenIdle(); assert.equal(f.source(), original); assert.equal(f.errors.length, 1); assert.equal(undoDepth(f.cm.state), 0);
  }
});

test("an explicit paste commits the captured deferred display order without observing later mutable-array changes", async () => {
  const f = fixture(), order = [...f.rows.map(row => row.entry.key)].reverse(); f.options.order = () => order; f.focus("text");
  const intended = [...order], hold = f.holdSave(); f.clipboard("paste", new DataTransfer('{"new":"added"}')); await hold.started; order.reverse(); hold.release(); await f.controller.whenIdle();
  assert.equal(f.errors.length, 0); assert.deepEqual(Object.keys(feature.parseMarkdown(f.source()).frontmatter), [...intended, "new"]); assert.equal(undoDepth(f.cm.state), 1);
});

test("post-write focus restoration yields to intervening pointer input and a retired owner", async () => {
  for (const boundary of ["pointer", "owner"]) {
    const f = fixture(); f.focus("text"); const hold = f.holdSave(); f.clipboard("paste", new DataTransfer('{"new":"added"}')); await hold.started;
    if (boundary === "pointer") f.document.dispatch("pointerdown", event(f.document.body));
    if (boundary === "owner") f.app.metadataCache.refresh = async () => f.owner(false);
    hold.release(); await f.controller.whenIdle(); assert.equal(f.errors.length, 0); assert.equal(feature.parseMarkdown(f.source()).frontmatter.new, "added");
    if (boundary === "pointer") assert.notEqual(f.document.activeElement, f.row("text").containerEl);
    if (boundary === "owner") assert.equal(f.refreshes, 1, "a completed old transaction cannot refresh a retired pane");
    assert.equal((f.document.listeners.get("pointerdown") ?? []).length, 0); assert.equal((f.document.listeners.get("keydown") ?? []).length, 0);
  }
});

test("accepted all-row Cut can self-hide the projection and focus the same host, while hidden initial commands refuse", async () => {
  const f = fixture(); f.options.refresh = keys => { f.committed.push([...keys]); f.render(); f.container.hidden = f.rows.length === 0; };
  f.focus("text"); f.key("a", { ctrlKey: true }); f.clipboard("cut"); await f.controller.whenIdle();
  assert.equal(f.errors.length, 0); assert.equal(f.container.checkVisibility(), false); assert.equal(f.after, 1); assert.equal(f.committed[0].length, 7);
  const g = fixture(); g.focus("text"); g.container.hidden = true; const copied = g.clipboard("copy");
  assert.equal(copied.event.defaultPrevented, true); assert.deepEqual(copied.data.writes, []); assert.equal(g.errors.length, 1); assert.equal(g.source(), original);
});

for (const scenario of ["source", "root", "session", "file", "row", "closed", "hidden", "hidden-row", "read-only", "epoch", "parent"]) test(`a queued Cut revalidates its captured ${scenario} before the real writer can edit`, async () => {
  const f = fixture(); f.focus("text"); const hold = f.holdSave(); f.clipboard("cut"); await hold.started;
  if (scenario === "source") f.editor.replaceExpected(original, original.length, original.length, "external");
  if (scenario === "root") f.app.vault.rootPath = "other";
  if (scenario === "session") f.sessions.set(f.file.path, { ...f.session });
  if (scenario === "file") f.files.delete(f.file.path);
  if (scenario === "row") f.render();
  if (scenario === "closed") f.container.connected = false;
  if (scenario === "hidden") f.container.hidden = true;
  if (scenario === "hidden-row") f.row("text").containerEl.hidden = true;
  if (scenario === "read-only") f.app.vault.readOnly = true;
  if (scenario === "epoch") f.advanceEpoch();
  if (scenario === "parent") f.container.parentElement = new Element(f.document, f.document.body);
  const retained = f.source(); hold.release(); await f.controller.whenIdle(); assert.equal(f.source(), retained); assert.equal(f.errors.length, 1); assert.equal(f.changes.length, scenario === "source" ? 1 : 0);
});

test("retired native capture listeners cannot consume a later text-input clipboard event", async () => {
  for (const boundary of ["dispose", "clear", "focus", "rows"]) {
    const f = fixture(); let release; f.options.native = { invoke: () => new Promise(resolve => { release = resolve; }) }; f.focus("text"); const action = f.controller.nativeAction("copy");
    assert.equal(f.document.listeners.get("copy").length, 1);
    if (boundary === "dispose") f.controller.dispose(); if (boundary === "clear") f.controller.clear();
    if (boundary === "rows") { f.render(); f.controller.sync(); }
    const input = new Element(f.document, f.container); input.focus();
    assert.equal(f.document.listeners.get("copy").length, 0, boundary);
    const actual = f.clipboard("copy"); assert.equal(actual.event.defaultPrevented, false); release(true); assert.equal(await action, false); assert.equal(f.errors.length, 0);
  }
});

function nativeFixture() {
  const handlers = new Map(), calls = [], contents = new EventEmitter(); let closing = false, destroyed = false;
  Object.assign(contents, { mainFrame: { url: "file:///owned/app.html" }, isDestroyed: () => false, cut() { calls.push("cut"); }, copy() { calls.push("copy"); }, paste() { calls.push("paste"); } });
  const owner = Object.assign(new EventEmitter(), { webContents: contents, isDestroyed: () => destroyed }), peers = new Map();
  const dispose = installPropertyClipboard({ owner, ipcMain: { handle: (name, handler) => handlers.set(name, handler), removeHandler: name => handlers.delete(name) }, localUrl: url => url === "file:///owned/app.html", popouts: { names: () => [...peers.keys()], get: name => peers.get(name) }, isClosing: () => closing });
  return { contents, owner, peers, calls, handlers, dispose, event: { sender: contents, senderFrame: contents.mainFrame }, invoke: (...args) => handlers.get(CHANNEL)(...args), closing(value) { closing = value; }, destroyed(value) { destroyed = value; } };
}

test("native bridge permits only the exact main/popout frame and three argument-free edit commands", () => {
  const f = nativeFixture(); for (const operation of ["cut", "copy", "paste"]) assert.equal(f.invoke(f.event, operation), true); assert.deepEqual(f.calls, ["cut", "copy", "paste"]);
  const peer = { ...f.contents, mainFrame: { url: "about:blank" }, isDestroyed: () => false, copy: () => f.calls.push("peer") }; f.peers.set("peer", { webContents: peer }); assert.equal(f.invoke({ sender: peer, senderFrame: peer.mainFrame }, "copy"), true);
  for (const operation of ["read", "write", "toString", undefined]) assert.throws(() => f.invoke(f.event, operation));
  assert.throws(() => f.invoke(f.event, "copy", "payload")); assert.throws(() => f.invoke({ ...f.event, senderFrame: { url: "file:///owned/app.html" } }, "copy"));
  assert.throws(() => f.invoke({ sender: { ...f.contents }, senderFrame: f.contents.mainFrame }, "copy"));
  f.contents.mainFrame.url = "https://unowned.invalid"; assert.throws(() => f.invoke(f.event, "copy")); f.contents.mainFrame.url = "file:///owned/app.html";
  f.closing(true); assert.throws(() => f.invoke(f.event, "copy")); f.closing(false); f.destroyed(true); assert.throws(() => f.invoke(f.event, "copy"));
  f.owner.emit("closed"); assert.equal(f.handlers.has(CHANNEL), false); f.dispose();
});

test("native read-only mutations and bridge rejections leave normal clipboard listeners and source intact", async () => {
  const f = fixture(); let calls = 0; f.options.native = { invoke: async () => { calls++; throw Error("bridge refused"); } }; f.focus("text");
  f.app.vault.readOnly = true; assert.equal(await f.controller.nativeAction("cut"), false); assert.equal(await f.controller.nativeAction("paste"), false); assert.equal(calls, 0);
  assert.equal(await f.controller.nativeAction("copy"), false); assert.equal(calls, 1); assert.equal(f.document.listeners.get("copy").length, 0);
  const input = new Element(f.document, f.container); input.focus(); assert.equal(f.clipboard("copy").event.defaultPrevented, false); assert.equal(f.source(), original); assert.equal(f.errors.length, 3);
});

test("native menu delegation reaches actual row ClipboardEvents through an injected sender without OS access", async () => {
  const f = fixture(), native = nativeFixture(); native.contents.copy = () => f.clipboard("copy");
  f.options.native = { invoke: async (channel, operation) => { assert.equal(channel, CHANNEL); return native.invoke(native.event, operation); } }; f.focus("text");
  assert.equal(await f.controller.nativeAction("copy"), true); assert.equal(f.document.listeners.get("copy").length, 0); assert.equal(f.errors.length, 0); assert.equal(f.source(), original); native.dispose();
});
