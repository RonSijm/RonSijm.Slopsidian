import assert from "node:assert/strict";
import { before, after, beforeEach, afterEach, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { createContext, runInContext } from "node:vm";
import { readFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative, dirname } from "node:path";
import { createDocument, Element, Surface } from "./bases-inline-dom-fixture.mjs";
import { errorLogStub } from "./error-log-stub.mjs";
import { root } from "./host.mjs";

// Real controller, view, row listeners, selection, keymap, target planning,
// lifecycle and versioned writes. Only DOM/event, leaf/storage and optional
// provider ports are in memory. Application/hidden-window acceptance is separate.
let temporary, api, document, errors, nativeApiSources;
const globals = new Map(), names = ["document", "window", "Node", "Element", "HTMLElement", "navigator"];
const consoleError = console.error;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  temporary = await mkdtemp(join(root, ".runtime/bookmark-targets-tests-"));
  const outfile = join(temporary, "feature.cjs"), plugins = [errorLogStub];
  if (process.env.BOOKMARK_TARGET_BASELINE) {
    plugins.push({ name: "declared-before-source", setup(builder) {
      builder.onLoad({ filter: /[\\/]client[\\/]bookmarks\.ts$/ }, async args => ({ contents: await readFile(process.env.BOOKMARK_TARGET_BASELINE, "utf8"), loader: "ts", resolveDir: dirname(args.path) }));
    } });
  }
  await build({ stdin: { contents: 'export {Bookmarks,BookmarksView} from "./client/bookmarks";export {TFile,TFolder,Vault} from "./client/vault";export {VaultConfiguration} from "./client/configuration";export {FileView} from "./client/views";export {MarkdownView} from "./client/workspace";export {GlobalSearch} from "./client/discovery-views";export {FileExplorerView} from "./client/file-explorer-view";export {Events} from "./client/events";', resolveDir: root },
    outfile, bundle: true, platform: "node", format: "cjs", logLevel: "silent", plugins });
  api = createRequire(import.meta.url)(outfile);
  const reference = join(root, "Docs/Engineering/BookmarkTargetContract/2026-12-30/reference");
  const report = JSON.parse(await readFile(join(reference, "report.json"), "utf8"));
  assert.equal(report.version, "1.12.7");
  assert.equal(report.artifactSha256, "2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712");
  nativeApiSources = {};
  for (const name of ["loadData", "rebuildBookmarkCache", "H2", "y", "b"]) {
    const record = report.records.find(entry => entry.name === name), bytes = await readFile(join(reference, record.file), "utf8");
    const source = bytes.endsWith("\n") ? bytes.slice(0, -1) : bytes;
    assert.equal(createHash("sha256").update(source).digest("hex"), record.sha256, name + " exact supplied body");
    nativeApiSources[name] = source;
  }
  for (const name of names) { globals.set(name, Object.getOwnPropertyDescriptor(globalThis, name)); }
});
beforeEach(() => {
  ({ doc: document } = createDocument());
  document.getElementById = id => document.querySelector(`[id="${id}"]`);
  Element.prototype.appendChild ??= function (node) { this.append(node); return node; };
  errors = []; console.error = error => errors.push(error);
  for (const [name, value] of Object.entries({ document, window: document.defaultView, Node: Surface, Element, HTMLElement: Element, navigator: { platform: "Win32" } })) {
    Object.defineProperty(globalThis, name, { value, configurable: true });
  }
});
afterEach(() => { console.error = consoleError; });
after(async () => {
  for (const [name, descriptor] of globals) { if (descriptor) { Object.defineProperty(globalThis, name, descriptor); } else { delete globalThis[name]; } }
  if (temporary) { assert.match(relative(root, temporary).replaceAll("\\", "/"), /^\.runtime\/bookmark-targets-tests-[^/]+$/); await rm(temporary, { recursive: true }); }
});

const position = line => ({ start: { line, col: 0, offset: line * 10 }, end: { line, col: 8, offset: line * 10 + 8 } });
const records = () => [{ type: "file", path: "Notes/One.md", ctime: 1, opaque: { keep: [false, "Ω"] } },
  { type: "file", path: "Notes/One.md", subpath: "#Heading λ", ctime: 2 }, { type: "file", path: "Notes/One.md", subpath: "#^block", ctime: 3 },
  { type: "folder", path: "Notes", ctime: 4 }, { type: "search", query: "tag:#todo", ctime: 5 },
  { type: "graph", options: { search: "path:Notes", futureGraph: [false, "λ"] }, ctime: 6 },
  { type: "url", url: "https://example.invalid/fixture", ctime: 7 },
  { type: "group", title: "Group", ctime: 8, opaque: true, items: [{ type: "future-target", opaque: { path: "not a file capability" }, ctime: 9 }] }];

async function fixture(items = records()) {
  const { Bookmarks, BookmarksView, TFile, TFolder, MarkdownView, GlobalSearch, FileExplorerView, Events } = api;
  const state = { visible: true, usable: true, graph: true, window: true, query: "path:Work", root: {}, enabled: true }, files = new Map(), writes = [], calls = [], tasks = new Set(), leaves = [];
  const vault = Object.assign(new Events(), { rootPath: "vault", readOnly: false, adapter: {}, configDir: ".obsidian", getAdapterOwner() { return this.adapter; }, getRoot: () => state.root, getName: () => "Owned vault", getConfig: () => true,
    getAbstractFileByPath: path => files.get(path) ?? null, getFileByPath: path => files.get(path) instanceof TFile ? files.get(path) : null });
  const file = Object.assign(Object.create(TFile.prototype), { vault, path: "Notes/One.md", extension: "md" });
  const folder = Object.assign(Object.create(TFolder.prototype), { vault, path: "Notes" }); files.set(file.path, file); files.set(folder.path, folder);
  const providers = new Map(), core = { busy: false, isEnabled: id => state.enabled && providers.has(id), getEnabledPluginById: id => providers.get(id),
    run(callback) { const task = Promise.resolve().then(callback); tasks.add(task); void task.then(() => tasks.delete(task), () => tasks.delete(task)); return task; } };
  const app = { vault, core, changingVault: false, metadataCache: { updateOpenDocuments() {}, getFileCache: () => ({ headings: [{ heading: "Heading λ", level: 1, position: position(2) }], blocks: { block: { position: position(4) } } }) } };
  const tree = { children: [] }, tabs = { children: [] }, sidebar = { children: [] };
  const workspace = app.workspace = Object.assign(new Events(), { app, rootSplit: tree, leftSplit: sidebar, rightSplit: {}, isChangingFiles: false, isChangingLayout: false,
    getGroup: leaf => leaf.group ?? null, canUseLeaf: () => state.usable, getLeafById: id => leaves.find(leaf => leaf.id === id),
    popoutSupport: () => ({ ok: state.window }), viewTypeForExtension: extension => extension === "md" ? "markdown" : null,
    layoutChanged() { calls.push(["layout"]); }, setActiveLeaf(leaf) { this.activeLeaf = leaf; calls.push(["active", leaf]); },
    track(task) { tasks.add(task); void task.then(() => tasks.delete(task), () => tasks.delete(task)); return task; } });
  const destination = (kind, parent = tabs, navigation = true) => {
    const containerEl = document.createElement("div"); document.body.append(containerEl);
    const leaf = { id: "leaf-" + leaves.length, workspace, parent, pinned: false, getRoot: () => tree, isVisible: () => true,
      view: { navigation, containerEl }, async openFile(target) { calls.push(["open", kind, target]); this.view = Object.assign(Object.create(MarkdownView.prototype), { file: target, containerEl, revealLine: line => calls.push(["line", line]) }); },
      async setViewState(value) { calls.push(["state", kind, value]); this.view = { containerEl, navigation: true, state: value }; } };
    parent.children.push(leaf); leaves.push(leaf); if (kind !== "existing") { calls.push(["create", kind]); } return leaf;
  };
  const content = destination("existing");
  workspace.activeLeaf = content; workspace.getMostRecentLeaf = () => content;
  workspace.createTab = parent => destination("tab", parent); workspace.createLeafBySplit = () => destination("split", { children: [] });
  workspace.getLeaf = mode => destination(mode || "tab", mode === "window" ? { children: [] } : tabs);
  const leaf = { id: "bookmarks", workspace, parent: sidebar, pinned: false, getRoot: () => sidebar, isVisible: () => state.visible }; leaves.push(leaf);
  const host = new Bookmarks(app); providers.set("bookmarks", host); providers.set("graph", {}); providers.set("file-explorer", {});
  const search = Object.assign(Object.create(GlobalSearch.prototype), { getGlobalSearchQuery: () => state.query, openGlobalSearch: query => { calls.push(["search", query]); state.query = query; } }); providers.set("global-search", search);
  const filesLeaf = { view: Object.assign(Object.create(FileExplorerView.prototype), { revealInFolder: value => calls.push(["reveal", value]) }) };
  workspace.getLeavesOfType = type => type === "file-explorer" ? [filesLeaf] : []; workspace.revealLeaf = async () => {};
  host.document = { id: "bookmarks", root: "vault", version: "v1", data: { futureRoot: { keep: [1, false] }, items: structuredClone(items) } };
  app.configuration = { getOwner() { return this; }, write: async (source, data) => { writes.push({ source, data: structuredClone(data) }); return { ...source, version: "v" + (writes.length + 1), data: structuredClone(data) }; } };
  const view = new BookmarksView(leaf, host); leaf.view = view; document.body.append(view.containerEl); view.contentEl.append(view.status, view.tree); await view.load(); view.render();
  const rows = () => [...view.tree.querySelectorAll("[data-bookmark-address]")], row = path => rows().find(row => row.dataset.bookmarkAddress === String(path));
  const settle = async () => { while (tasks.size) { await Promise.allSettled([...tasks]); } await new Promise(resolve => setImmediate(resolve)); };
  const key = (path, values = {}) => { const event = { target: row(path), key: "Enter", defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...values }; view.key(event); return event; };
  return { app, vault, host, view, leaf, content, workspace, files, file, folder, providers, state, writes, calls, rows, row, settle, key };
}

// Only the declared original storage port and compiler helpers are supplied.
// These are retained original bodies, not a reconstruction of native behavior.
function nativeApi(read) {
  const context = createContext({ read, Promise, FJ: Symbol("native-parent") });
  return runInContext(`${nativeApiSources.y};${nativeApiSources.b};${nativeApiSources.H2};
    const native = { items: [], hasValidData: false, bookmarkLookup: {}, urlBookmarkLookup: {}, plugin: { loadData: read } };
    native.loadData = (${nativeApiSources.loadData}); native.rebuildBookmarkCache = (${nativeApiSources.rebuildBookmarkCache}); native;`, context);
}
const jsonValue = value => JSON.parse(JSON.stringify(value));
const deferred = () => { let resolve, reject; const promise = new Promise((ok, no) => { resolve = ok; reject = no; }); return { promise, resolve, reject }; };

test("native loadData exposes presence and Boolean result with exact nested and opaque data", async () => {
  for (const data of [undefined, {}, { futureRoot: { keep: [false, "λ"] }, items: records() }]) {
    const original = nativeApi(async () => data === undefined ? undefined : structuredClone(data)), expected = await original.loadData();
    const f = await fixture(); f.app.configuration.read = async () => ({ id: "bookmarks", root: "vault", version: data === undefined ? null : "loaded-v2", data: structuredClone(data ?? {}) });
    assert.equal(f.host.hasValidData, false, "A manually seeded, not-yet-loaded controller has no acknowledged presence observation");
    assert.equal(await f.host.loadData(), expected); assert.equal(f.host.hasValidData, original.hasValidData);
    assert.deepEqual(f.host.items, jsonValue(original.items)); assert.deepEqual(f.host.document.data, data ?? {});
    assert.deepEqual(f.writes, []); assert.deepEqual(errors, []);
  }
});

test("native cache rebuild publishes last depth-first file/folder and URL targets without heading/block or opaque coercion", async () => {
  const data = { items: [{ type: "file", path: "Notes/One.md", ctime: 1 }, { type: "group", title: "Nested", items: [{ type: "folder", path: "Notes", ctime: 2 }, { type: "file", path: "Notes/One.md", ctime: 3 }, { type: "url", url: "https://example.invalid/fixture", ctime: 4 }] }, { type: "file", path: "Notes/One.md", subpath: "#Heading λ" }, { type: "future", path: "opaque", url: "opaque" }] };
  const original = nativeApi(async () => structuredClone(data)); await original.loadData(); const f = await fixture(data.items);
  assert.equal(f.host.rebuildBookmarkCache(), original.rebuildBookmarkCache());
  const snapshot = host => ({ paths: Object.entries(host.bookmarkLookup).map(([key, item]) => [key, item.ctime]), urls: Object.entries(host.urlBookmarkLookup).map(([key, item]) => [key, item.ctime]) });
  assert.deepEqual(snapshot(f.host), jsonValue(snapshot(original))); assert.deepEqual(f.writes, []);
  original.items[1].items[1].path = "Notes/Changed.md"; f.host.items[1].items[1].path = "Notes/Changed.md";
  original.rebuildBookmarkCache(); f.host.rebuildBookmarkCache(); assert.deepEqual(snapshot(f.host), jsonValue(snapshot(original)));
  assert.equal(f.host.bookmarkLookup["Notes/Changed.md"], f.host.items[1].items[1]); assert.equal(f.host.bookmarkLookup["Notes/One.md"], f.host.items[0]); assert.deepEqual(f.writes, []);
});

test("native cache mutability is explicitly isolated: host lookup dictionaries cannot replace authoritative item identity", async () => {
  const original = nativeApi(async () => ({ items: records() })); await original.loadData(); const f = await fixture();
  f.host.rebuildBookmarkCache(); const nativeBefore = original.bookmarkLookup, offered = f.host.bookmarkLookup, replacement = { type: "file", path: f.file.path, opaque: true };
  nativeBefore[f.file.path] = replacement; offered[f.file.path] = replacement;
  assert.equal(original.bookmarkLookup[f.file.path], replacement, "The retained native dictionary is mutable until rebuild");
  assert.equal(f.host.bookmarkLookup[f.file.path], f.host.items[0], "Host dictionary edits never mint an item capability");
  original.rebuildBookmarkCache(); f.host.rebuildBookmarkCache(); assert.notEqual(original.bookmarkLookup, nativeBefore); assert.equal(original.bookmarkLookup[f.file.path], original.items[0]);
  assert.equal(Object.getPrototypeOf(f.host.bookmarkLookup), null); assert.equal(Object.getPrototypeOf(f.host.urlBookmarkLookup), null); assert.deepEqual(f.writes, []);
});

test("owned cache detects same-JSON item, root-array and child-array replacements and live edits without an IO or a write", async () => {
  const f = await fixture(), first = f.host.bookmarkLookup, original = f.host.items[0]; f.host.items[0] = structuredClone(original);
  assert.notEqual(f.host.bookmarkLookup[f.file.path], original); assert.equal(f.host.bookmarkLookup[f.file.path], f.host.items[0]); assert.equal(first[f.file.path], original);
  f.host.document.data.items = [...f.host.items]; f.host.items[7].items = [...f.host.items[7].items]; f.host.items[7].items.push({ type: "url", url: "https://example.invalid/new" });
  assert.equal(f.host.urlBookmarkLookup["https://example.invalid/new"], f.host.items[7].items.at(-1));
  f.host.items[0].path = "Notes/Changed.md"; assert.equal(f.host.bookmarkLookup["Notes/Changed.md"], f.host.items[0]); assert.equal(Object.hasOwn(f.host.bookmarkLookup, f.file.path), false); assert.deepEqual(f.writes, []);
});

test("successful native loadData invalidates held indexes and read-only cache rebuild never obtains a writer", async () => {
  const f = await fixture(), prior = f.host.bookmarkLookup, saved = f.host.document; f.vault.readOnly = true;
  const replacement = { ...saved, version: "reloaded-v2", data: { futureRoot: [false, "λ"], items: [{ type: "file", path: "Notes/Two.md" }] } };
  f.app.configuration.read = async () => replacement; f.app.configuration.write = () => assert.fail("Read-only load/rebuild cannot write");
  assert.equal(await f.host.loadData(), true); assert.equal(f.host.hasValidData, true); assert.equal(f.host.version, "reloaded-v2");
  assert.equal(prior[f.file.path], saved.data.items[0]); assert.equal(Object.hasOwn(f.host.bookmarkLookup, f.file.path), false); assert.equal(f.host.bookmarkLookup["Notes/Two.md"], replacement.data.items[0]);
  f.host.rebuildBookmarkCache(); assert.deepEqual(f.host.document.data, replacement.data); assert.deepEqual(f.writes, []);
});

test("native loadData waits for its real read and propagates the exact error while retaining last good document, presence and indexes", async () => {
  const f = await fixture(), source = f.host.document; f.app.configuration.read = async () => source; await f.host.loadData();
  const offered = f.host.bookmarkLookup, gate = deferred(), failure = Error("declared configuration read denied"); let settled = false;
  f.app.configuration.read = () => gate.promise; const operation = f.host.loadData(); operation.then(() => { settled = true; }, () => { settled = true; });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(settled, false); assert.equal(f.host.busy, true); gate.reject(failure);
  await assert.rejects(operation, error => error === failure); assert.equal(f.host.document, source); assert.equal(f.host.hasValidData, true); assert.equal(f.host.busy, false); assert.equal(f.host.bookmarkLookup[f.file.path], offered[f.file.path]); assert.deepEqual(f.writes, []);
  const original = nativeApi(async () => { throw failure; }); await assert.rejects(original.loadData(), error => error === failure); assert.equal(original.hasValidData, false);
});

test("native missing reload retention differs explicitly from an authoritative host missing document", async () => {
  let present = true; const original = nativeApi(async () => present ? { items: records() } : undefined); await original.loadData(); present = false; assert.equal(await original.loadData(), true); assert.equal(original.hasValidData, false); assert.equal(original.items.length, records().length);
  const f = await fixture(); f.app.configuration.read = async () => ({ id: "bookmarks", root: "vault", version: null, data: {} });
  assert.equal(await f.host.loadData(), true); assert.equal(f.host.hasValidData, false); assert.deepEqual(f.host.items, [], "Host reads authoritative absence instead of republishing an earlier document"); assert.deepEqual(Object.keys(f.host.bookmarkLookup), []); assert.deepEqual(f.writes, []);
});

test("malformed native loadData keeps the host last-good presence, bytes and cache while native permissive shape handling is recorded", async () => {
  const f = await fixture(), source = f.host.document; f.app.configuration.read = async () => source; await f.host.loadData(); const offered = f.host.bookmarkLookup;
  for (const data of [{ items: {} }, { items: [{ type: "group", items: null }] }, { items: [{ type: "file", path: 3 }] }]) {
    f.app.configuration.read = async () => ({ ...source, version: "malformed", data }); await assert.rejects(f.host.loadData());
    assert.equal(f.host.document, source); assert.equal(f.host.hasValidData, true); assert.equal(f.host.bookmarkLookup[f.file.path], offered[f.file.path]); assert.equal(f.host.busy, false);
  }
  const original = nativeApi(async () => ({ items: {} })); assert.equal(await original.loadData(), true); assert.equal(original.hasValidData, true); assert.deepEqual(jsonValue(original.items), []); assert.deepEqual(f.writes, []);
});

test("native loadData refuses overlap with an owned acknowledgement and rebuilt indexes retain the saved clones", async () => {
  const f = await fixture(), gate = deferred(); let saved;
  f.app.configuration.write = async (source, data) => { saved = { ...source, version: "ack-v2", data: structuredClone(data) }; f.writes.push(saved); return gate.promise; };
  const held = f.host.addItem({ type: "file", path: "Notes/Two.md", opaque: { retained: true } }); await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(f.host.loadData(), /current bookmark change/); assert.equal(f.host.busy, true); gate.resolve(saved); await held;
  f.host.rebuildBookmarkCache(); assert.equal(f.host.hasValidData, true); assert.equal(f.host.bookmarkLookup["Notes/Two.md"], saved.data.items.at(-1)); assert.equal(f.writes.length, 1);
});

for (const [name, modifiers, mode] of [["ordinary", {}, null], ["Mod", { ctrlKey: true }, "tab"], ["Mod+Alt", { ctrlKey: true, altKey: true }, "split"], ["Mod+Alt+Shift", { ctrlKey: true, altKey: true, shiftKey: true }, "window"]]) {
  test(`actual file row ${name} click uses the offered pane and native destination`, async () => {
    const f = await fixture(), before = structuredClone(f.host.document), event = f.row(0).fire("click", { button: 0, ...modifiers }); await f.settle();
    assert.equal(event.defaultPrevented, true); assert.deepEqual(f.calls.filter(call => call[0] === "create").map(call => call[1]), mode ? [mode] : []);
    assert.equal(f.calls.find(call => call[0] === "open")?.[2], f.file); assert.deepEqual(f.host.document, before); assert.deepEqual(f.writes, []); assert.deepEqual(errors, []);
  });
}
test("middle mouse opens a file once in a new tab; right and mismatched click buttons do nothing", async () => {
  const f = await fixture(); f.row(0).fire("click", { button: 1 }); f.row(0).fire("auxclick", { button: 2 }); assert.deepEqual(f.calls, []);
  const event = f.row(0).fire("auxclick", { button: 1 }); await f.settle(); assert.equal(event.defaultPrevented, true);
  assert.deepEqual(f.calls.filter(call => call[0] === "create").map(call => call[1]), ["tab"]); assert.equal(f.calls.filter(call => call[0] === "open").length, 1); assert.deepEqual(errors, []);
});
test("platform Mod follows the shared keymap while Alt/Shift retain native selection and middle mouse never folds a group", async () => {
  const f = await fixture(); navigator.platform = "MacIntel"; f.row(0).fire("click", { button: 0, metaKey: true, altKey: true }); await f.settle();
  assert.ok(f.calls.some(call => call[0] === "create" && call[1] === "split")); f.calls.length = 0;
  f.row(0).fire("click", { button: 0, altKey: true }); f.row(1).fire("click", { button: 0, shiftKey: true });
  assert.equal(f.row(0).getAttribute("aria-selected"), "true"); assert.equal(f.row(1).getAttribute("aria-selected"), "true"); assert.deepEqual(f.calls, []);
  f.row(7).fire("auxclick", { button: 1 }); await f.settle(); assert.equal(f.row(7).getAttribute("aria-expanded"), "true"); assert.deepEqual(f.calls, []);
});
for (const [modifiers, mode] of [[{ ctrlKey: true }, "tab"], [{ ctrlKey: true, altKey: true }, "split"], [{ ctrlKey: true, altKey: true, shiftKey: true }, "window"]]) {
  test(`keyboard activation routes ${mode} through the same actual owned target planner`, async () => {
    for (const key of ["Enter", " "]) { const f = await fixture(), event = f.key(1, { key, ...modifiers }); await f.settle();
      assert.equal(event.defaultPrevented, true); assert.deepEqual(f.calls.filter(call => call[0] === "create").map(call => call[1]), [mode]); assert.ok(f.calls.some(call => call[0] === "line" && call[1] === 2)); assert.deepEqual(errors, []); }
  });
}
test("prevented, composing, unavailable-window and unmodified Alt gestures cannot acquire a destination", async () => {
  const f = await fixture(); f.row(0).fire("click", { button: 0, defaultPrevented: true });
  f.key(0, { isComposing: true }); f.key(0, { defaultPrevented: true }); f.key(0, { altKey: true }); f.key(0, { key: "ArrowDown", altKey: true, ctrlKey: true }); await f.settle(); assert.deepEqual(f.calls, []);
  f.state.window = false; f.row(0).fire("click", { button: 0, ctrlKey: true, altKey: true, shiftKey: true }); await f.settle();
  assert.deepEqual(f.calls, []); assert.match(errors.pop()?.message, /window is unavailable/); assert.deepEqual(errors, []);
});
test("a stale rendered row cannot open a replacement bookmark and a queued gesture cannot outlive its exact source owner", async () => {
  const f = await fixture(), old = f.row(0); f.host.items[0] = structuredClone(f.host.items[0]); old.fire("auxclick", { button: 1 }); await f.settle(); assert.deepEqual(f.calls, []);
  const g = await fixture(); g.row(0).fire("click", { button: 0, ctrlKey: true }); g.leaf.parent = {}; await g.settle(); assert.deepEqual(g.calls, []); assert.match(errors.pop()?.message, /bookmark changed/); assert.deepEqual(errors, []);
});
test("file hover publishes the actual heading/block target and owning row without reading files or writing", async () => {
  const f = await fixture(), events = []; f.workspace.on("hover-link", event => events.push(event)); f.vault.read = f.vault.readBinary = () => assert.fail("Hover dispatch must use the registered preview consumer");
  f.row(1).fire("mouseover"); f.row(2).fire("mouseover");
  assert.deepEqual(events.map(event => [event.source, event.linktext, event.sourcePath]), [["bookmarks", "Notes/One.md#Heading λ", ""], ["bookmarks", "Notes/One.md#^block", ""]]);
  assert.equal(events[0].targetEl, f.row(1)); assert.equal(events[0].hoverParent, f.view.hoverParent); assert.deepEqual(f.writes, []);
  f.row(1).fire("mouseover", { relatedTarget: f.row(1).querySelector("span") }); f.row(3).fire("mouseover"); f.row(7).fire("mouseover"); assert.equal(events.length, 2);
});
test("missing, foreign, malformed and replaced file rows never publish a hover capability", async () => {
  for (const change of [f => f.files.delete(f.file.path), f => { f.file.vault = {}; }, f => { f.host.items[1].subpath = 1; }, f => { f.host.items[1] = structuredClone(f.host.items[1]); }, f => { f.view.containerEl.remove(); }]) {
    const f = await fixture(), events = []; f.workspace.on("hover-link", event => events.push(event)); change(f); f.row(1).fire("mouseover"); assert.deepEqual(events, []); assert.deepEqual(f.writes, []);
  }
});
test("render retirement owns and drains the shared hover component cleanup", async () => {
  const f = await fixture(); let finish, calls = 0; const pending = new Promise(resolve => { finish = resolve; });
  f.view.hoverParent.hoverPopover = { unloadAndWait: () => { calls++; return pending; } }; f.view.render(); assert.equal(calls, 1);
  let closed = false; const closing = f.view.unload().then(() => { closed = true; }); await new Promise(resolve => setImmediate(resolve)); assert.equal(closed, false);
  f.view.hoverParent.hoverPopover = null; finish(); await closing; assert.equal(closed, true); assert.deepEqual(errors, []);
});
test("native path and URL lookup uses last depth-first record, excludes subpaths and safely retains opaque keys", async () => {
  const f = await fixture([{ type: "file", path: "Notes/One.md", ctime: 1 }, { type: "group", items: [{ type: "file", path: "Notes/One.md", ctime: 2 }, { type: "url", url: "__proto__", opaque: true }] },
    { type: "file", path: "Notes/One.md", subpath: "#Heading λ", ctime: 3 }, { type: "folder", path: "constructor" }, { type: "future-target", path: "opaque", url: "opaque" }]);
  const path = f.host.bookmarkLookup, url = f.host.urlBookmarkLookup;
  assert.equal(Object.getPrototypeOf(path), null); assert.equal(Object.getPrototypeOf(url), null); assert.equal(path[f.file.path], f.host.items[1].items[0]);
  assert.equal(path.constructor, f.host.items[3]); assert.equal(Object.hasOwn(path, "opaque"), false); assert.equal(url.__proto__, f.host.items[1].items[1]);
  path[f.file.path] = f.host.items[0]; assert.equal(f.host.bookmarkLookup[f.file.path], f.host.items[1].items[0]); assert.deepEqual(f.writes, []);
});
test("read-only view lookup handles real FileView and a declared Web target port without navigation or guest access", async () => {
  const f = await fixture(); f.vault.readOnly = true; f.app.configuration.write = () => assert.fail("No writer in cache lookup");
  const fileView = Object.assign(Object.create(api.FileView.prototype), { file: f.file }); assert.equal(f.host.findBookmarkByView(fileView), f.host.items[0]);
  const web = { getViewType: () => "webviewer", getBookmarkTarget: visible => { assert.equal(visible, false); return { url: "https://example.invalid/fixture" }; } };
  assert.equal(f.host.findBookmarkByView(web), f.host.items[6]); web.getBookmarkTarget = () => null; assert.equal(f.host.findBookmarkByView(web), undefined);
  assert.equal(f.host.findBookmarkByView({ getViewType: () => "graph" }), null); assert.deepEqual(f.calls, []); assert.deepEqual(f.writes, []);
});
test("known target labels use their own schema while mismatched unknown fields remain untouched", async () => {
  const f = await fixture(), items = [{ type: "graph", query: "opaque query", url: "opaque URL" }, { type: "group", query: "opaque", items: [] },
    { type: "url", query: "opaque", url: "https://example.invalid/" }, { type: "future", query: "opaque", url: "opaque" }, { type: "search", query: "", url: "opaque" }], before = structuredClone(items);
  assert.deepEqual(items.map(item => f.host.getItemTitle(item)), ["Untitled graph", "Untitled group", "https://example.invalid/", "Unsupported future bookmark", ""]);
  for (const item of items) { assert.equal(f.host.getItemTitle({ ...item, title: "Explicit Ω" }), "Explicit Ω"); } assert.deepEqual(items, before);
});
test("every supported stored schema and opaque record survives an exact acknowledged edit and reload", async () => {
  const f = await fixture(), before = structuredClone(f.host.document.data), expected = structuredClone(before); expected.items[0].title = "Renamed title Ω";
  await f.host.rename([0], "Renamed title Ω", "v1", () => true); assert.equal(f.writes.length, 1); assert.deepEqual(f.writes[0].data, expected); assert.deepEqual(f.host.document.data, expected);
  f.app.configuration.read = async () => structuredClone(f.host.document); await f.host.reload(); assert.deepEqual(f.host.document.data, expected); assert.equal(f.host.getBookmarks().at(-1).type, "future-target");
  assert.equal(f.host.bookmarkLookup[f.file.path], f.host.items[0]); assert.deepEqual(f.writes.length, 1);
});
test("invalid stored subpaths never downgrade to a whole file, and invalid targets allocate no pane and make no configuration write", async () => {
  const bad = [{ type: "file", path: "Notes/One.md", subpath: 7 }, { type: "file", path: "Notes/One.md", subpath: "#Missing" }, { type: "file", path: "Notes/One.md", subpath: "#^missing" },
    { type: "file", path: "Missing.md" }, { type: "file", path: "Notes" }, { type: "graph", options: [] }, { type: "graph", options: { nodeSizeMultiplier: -1 } }];
  for (const item of bad) { const f = await fixture([item]), before = structuredClone(f.host.document), owner = f.view.captureOwner([0]);
    await assert.rejects(f.host.openBookmark(f.host.items[0], "tab", owner)); assert.deepEqual(f.calls, []); assert.deepEqual(f.host.document, before); assert.deepEqual(f.writes, []);
  }
});
test("unsupported, invalid URL and malformed search targets refuse without coercing opaque data or contacting an opener", async () => {
  const f = await fixture();
  for (const item of [{ type: "future-target", path: f.file.path, opaque: true }, { type: "url", url: "javascript:alert(1)" }, { type: "url", url: 3 }, { type: "search", query: 3 }]) {
    const before = structuredClone(item); await assert.rejects(f.host.openBookmark(item)); assert.deepEqual(item, before); assert.deepEqual(f.calls, []); assert.deepEqual(f.writes, []);
  }
});
test("cache-only read-only navigation supports file/subpath, folder, search and graph while all metadata stays identical", async () => {
  const f = await fixture(), before = structuredClone(f.host.document); f.vault.readOnly = true; f.app.configuration.write = () => assert.fail("Cache-only navigation cannot acquire a writer");
  for (const path of [0, 1, 2, 3, 4, 5]) { const owner = f.view.captureOwner([path]); await f.host.openBookmark(f.host.items[path], path === 0 ? "tab" : false, owner); }
  assert.ok(f.calls.some(call => call[0] === "line" && call[1] === 2)); assert.ok(f.calls.some(call => call[0] === "line" && call[1] === 4));
  assert.ok(f.calls.some(call => call[0] === "reveal" && call[1] === f.folder)); assert.ok(f.calls.some(call => call[0] === "search")); assert.ok(f.calls.some(call => call[0] === "state" && call[2].type === "graph"));
  await assert.rejects(f.host.rename([0], "Refused", f.host.version, () => true), /read-only/); assert.deepEqual(f.host.document, before); assert.deepEqual(f.writes, []);
});

test("closing a view drains a live shared preview even when no render retired it", async () => {
  const f = await fixture(); let finish; const pending = new Promise(resolve => { finish = resolve; }); let started = false, closed = false;
  f.view.hoverParent.hoverPopover = { unloadAndWait: () => { started = true; return pending; } };
  const closing = f.view.unload().then(() => { closed = true; }); await new Promise(resolve => setImmediate(resolve)); assert.equal(started, true); assert.equal(closed, false);
  f.view.hoverParent.hoverPopover = null; finish(); await closing; assert.equal(closed, true);
});

test("native-shaped add/edit/move/remove controller calls acknowledge exact writes and retain unknown root/group/item fields", async () => {
  const f = await fixture(), initial = structuredClone(f.host.document.data), incoming = { type: "future-target", ctime: 10, opaque: { untouched: [false, "λ"] } };
  await f.host.addItem(incoming, f.host.items[7]); assert.equal(f.writes.length, 1); assert.deepEqual(f.host.items[7].items.at(-1), incoming);
  incoming.opaque.untouched.push("outside mutation"); assert.deepEqual(f.host.items[7].items.at(-1).opaque.untouched, [false, "λ"]);
  const edited = f.host.items[7].items[1]; edited.title = "Edited native item Ω"; await f.host.editItem(edited); assert.equal(f.writes.length, 2);
  const old = edited; await f.host.moveItem(f.host.items[7].items[1], null, 0); assert.equal(f.writes.length, 3); assert.equal(f.host.items[0].title, "Edited native item Ω");
  await assert.rejects(f.host.removeItem(old), /current item/); assert.equal(f.writes.length, 3);
  await f.host.removeItem(f.host.items[0]); assert.equal(f.writes.length, 4); assert.deepEqual(f.host.document.data, initial);
  for (const write of f.writes) { assert.deepEqual(write.data.futureRoot, initial.futureRoot); assert.equal(write.data.items.find(item => item.type === "group").opaque, true); }
});

test("controller moves use native same-list insertion adjustment and refuse descendant, stale, malformed and ambiguous targets", async () => {
  const f = await fixture(), first = f.host.items[0]; await f.host.moveItem(first, null, 2); assert.equal(f.host.items[1].ctime, first.ctime);
  assert.equal(f.writes.length, 1); await f.host.moveItem(f.host.items[1], null, 2); assert.equal(f.writes.length, 1, "A same-position move should not write");
  await assert.rejects(f.host.moveItem(f.host.items[7], f.host.items[7], 0), /inside itself/);
  for (const index of [-1, 100, NaN, 1.5]) { await assert.rejects(f.host.moveItem(f.host.items[0], null, index), /position/); }
  await assert.rejects(f.host.addItem({ type: "file" }), /text path/); await assert.rejects(f.host.addItem({ type: "future" }, f.host.items[0]), /current group/);
  await assert.rejects(f.host.editItem(structuredClone(f.host.items[0])), /current item/); assert.equal(f.writes.length, 1);
  const shared = f.host.items[0]; f.host.items.push(shared); await assert.rejects(f.host.removeItem(shared), /unambiguous/); assert.equal(f.writes.length, 1);
});

test("queued native controller calls cannot inherit same-JSON data/root/parent/child-array/item replacements", async () => {
  const changes = [f => { f.host.document = { ...f.host.document }; }, f => { f.host.document.data = { ...f.host.document.data }; },
    f => { f.host.document.data.items = [...f.host.items]; }, f => { f.host.items[7] = { ...f.host.items[7] }; },
    f => { f.host.items[7].items = [...f.host.items[7].items]; }, f => { f.host.items[7].items[0] = structuredClone(f.host.items[7].items[0]); },
    f => { f.host.items[0].opaque.keep.push("changed"); }];
  for (const change of changes) { const f = await fixture(), operation = f.host.addItem({ type: "future", opaque: true }, f.host.items[7]); change(f);
    const before = structuredClone(f.host.document); await assert.rejects(operation, /configuration changed/); assert.deepEqual(f.host.document, before); assert.deepEqual(f.writes, []); }
});

test("read-only controller calls never write; refused acknowledgements retain the offered data and are not retried", async () => {
  const f = await fixture(), initial = structuredClone(f.host.document); f.vault.readOnly = true;
  for (const operation of [() => f.host.addItem({ type: "future" }), () => f.host.editItem(f.host.items[0]), () => f.host.removeItem(f.host.items[0]), () => f.host.moveItem(f.host.items[0], null, 2)]) {
    await assert.rejects(operation(), /read-only/); assert.deepEqual(f.host.document, initial); assert.deepEqual(f.writes, []);
  }
  f.vault.readOnly = false; let attempts = 0; f.app.configuration.write = async () => { attempts++; throw Error("exact version conflict"); };
  await assert.rejects(f.host.addItem({ type: "future" }), /exact version conflict/); await f.settle(); assert.equal(attempts, 1); assert.deepEqual(f.host.document, initial);
});

test("controller acknowledgements survive later caller changes but never publish into a replacement document", async () => {
  const f = await fixture(); let finish, saved; f.app.configuration.write = async (source, data) => { saved = { ...source, version: "ack-v2", data: structuredClone(data) }; return new Promise(resolve => { finish = resolve; }); };
  const operation = f.host.addItem({ type: "future", opaque: true }); await new Promise(resolve => setImmediate(resolve)); f.leaf.view = {}; finish(saved); await operation;
  assert.equal(f.host.version, "ack-v2"); assert.equal(f.host.items.at(-1).type, "future");
  const g = await fixture(); let release; g.app.configuration.write = async (source, data) => new Promise(resolve => { release = () => resolve({ ...source, version: "old-owner-ack", data }); });
  const earlier = g.host.addItem({ type: "future" }); await new Promise(resolve => setImmediate(resolve)); const replacement = g.host.document = structuredClone(g.host.document); release();
  await assert.rejects(earlier, /earlier owner/); assert.equal(g.host.document, replacement); assert.equal(g.host.version, "v1");
});

function realScopeFixture() {
  const vault = new api.Vault(async () => {}), snapshot = { root: "vault", name: "Owned vault", files: [{ path: "Notes/One.md", name: "One.md", basename: "One", extension: "md", stat: { ctime: 1, mtime: 1, size: 1 } }], folders: ["Notes"] };
  vault.setSnapshot(snapshot); const writes = [], app = { vault, changingVault: false }, host = new api.Bookmarks(app);
  app.core = { isEnabled: () => true, getEnabledPluginById: () => host, run: callback => Promise.resolve().then(callback) };
  app.configuration = new api.VaultConfiguration(app);
  app.configuration.write = async (source, data) => { const saved = { ...source, version: "ack-v2", data: structuredClone(data) }; writes.push(saved); return saved; };
  host.document = { id: "bookmarks", root: "vault", version: "v1", data: { futureRoot: { keep: [false, "λ"] }, items: records() } };
  return { app, vault, host, writes, snapshot };
}

test("native loadData and both cached lookups cannot publish through a retired real vault/configuration owner", async () => {
  const changes = [f => { f.vault.beginSelection(); f.vault.setSnapshot(f.snapshot); }, f => f.app.configuration.clear(),
    f => { f.app.configuration = new api.VaultConfiguration(f.app); }, f => { Object.defineProperty(f.vault, "configDir", { value: ".different-configuration" }); }];
  for (const change of changes) {
    const f = realScopeFixture(), source = f.host.document; f.app.configuration.read = async () => source; await f.host.loadData();
    const offered = f.host.bookmarkLookup, before = structuredClone(source), gate = deferred(); f.app.configuration.read = () => gate.promise;
    const loading = f.host.loadData(); change(f); gate.resolve({ ...source, version: "retired-read", data: structuredClone(source.data) });
    await assert.rejects(loading, /scope|selection|configuration changed/); assert.equal(f.host.document, source); assert.deepEqual(f.host.document, before); assert.equal(f.host.busy, false);
    assert.throws(() => f.host.rebuildBookmarkCache(), /scope|selection/); assert.throws(() => f.host.bookmarkLookup, /scope|selection/); assert.throws(() => f.host.urlBookmarkLookup, /scope|selection/);
    assert.equal(offered["Notes/One.md"], source.data.items[0]); assert.deepEqual(f.writes, []);
  }
});

test("native loadData cannot overwrite a replaced document or its newer revision while its physical read is pending", async () => {
  for (const change of [f => { f.host.document = structuredClone(f.host.document); }, f => { f.host.dataRevision++; }]) {
    const f = await fixture(), source = f.host.document, gate = deferred(); f.app.configuration.read = () => gate.promise;
    const loading = f.host.loadData(); change(f); const retained = f.host.document, revision = f.host.revision;
    gate.resolve({ ...source, version: "obsolete-read", data: { items: [] } }); await assert.rejects(loading, /scope|selection|configuration changed/);
    assert.equal(f.host.document, retained); assert.equal(f.host.revision, revision); assert.equal(f.host.hasValidData, false); assert.equal(f.host.busy, false); assert.deepEqual(f.writes, []);
  }
});

test("all queued controllers refuse a real same-root beginSelection even when the identical snapshot retains every other identity", async () => {
  for (const action of [f => f.host.addItem({ type: "future" }), f => f.host.editItem(f.host.items[0]), f => f.host.removeItem(f.host.items[0]), f => f.host.moveItem(f.host.items[0], null, 2)]) {
    const f = realScopeFixture(), root = f.vault.getRoot(), file = f.vault.getFileByPath("Notes/One.md"), adapter = f.vault.adapter, source = f.host.document, before = structuredClone(source), epoch = f.vault.getAdapterOwner();
    const pending = action(f); f.vault.beginSelection(); f.vault.setSnapshot(f.snapshot);
    assert.notEqual(f.vault.getAdapterOwner(), epoch); assert.equal(f.vault.getRoot(), root); assert.equal(f.vault.adapter, adapter); assert.equal(f.vault.getFileByPath(file.path), file); assert.equal(f.host.document, source); assert.equal(f.app.changingVault, false);
    await assert.rejects(pending, /target|configuration|scope|selection/); assert.deepEqual(f.writes, []); assert.deepEqual(f.host.document, before);
  }
});

test("same-object configuration clear, replaced configuration provider and changed config directory retire queued controller writes", async () => {
  for (const change of [f => f.app.configuration.clear(), f => { const old = f.app.configuration; f.app.configuration = new api.VaultConfiguration(f.app); f.app.configuration.write = old.write; }, f => { Object.defineProperty(f.vault, "configDir", { value: ".different-configuration" }); }]) {
    const f = realScopeFixture(), before = structuredClone(f.host.document), pending = f.host.addItem({ type: "future" }, f.host.items[7]); change(f);
    await assert.rejects(pending, /target|configuration|scope|selection/); assert.deepEqual(f.writes, []); assert.deepEqual(f.host.document, before);
  }
});

test("acknowledged writes retain their receipt but cannot adopt into a same-root replacement selection or configuration owner", async () => {
  for (const change of [f => { f.vault.beginSelection(); f.vault.setSnapshot(f.snapshot); }, f => f.app.configuration.clear(), f => { Object.defineProperty(f.vault, "configDir", { value: ".different-configuration" }); }]) {
    const f = realScopeFixture(), source = f.host.document, before = structuredClone(source); let finish;
    f.app.configuration.write = async (original, data) => { const saved = { ...original, version: "earlier-selection-ack", data: structuredClone(data) }; f.writes.push(saved); return new Promise(resolve => { finish = () => resolve(saved); }); };
    const pending = f.host.addItem({ type: "future", opaque: { acknowledged: true } }); await new Promise(resolve => setImmediate(resolve)); assert.equal(f.writes.length, 1); change(f); finish();
    await assert.rejects(pending, /earlier owner/); assert.equal(f.host.document, source); assert.deepEqual(f.host.document, before); assert.equal(f.writes[0].data.items.at(-1).opaque.acknowledged, true);
  }
});

test("an earlier same-root configuration read cannot republish into a new vault or configuration selection", async () => {
  for (const change of [f => { f.vault.beginSelection(); f.vault.setSnapshot(f.snapshot); }, f => f.app.configuration.clear()]) {
    const f = realScopeFixture(), source = f.host.document; let finish;
    f.app.configuration.read = async () => new Promise(resolve => { finish = () => resolve({ ...source, version: "stale-read", data: structuredClone(source.data) }); });
    const pending = f.host.reload(); change(f); finish(); await assert.rejects(pending, /scope|selection|configuration changed/); assert.equal(f.host.document, source); assert.equal(f.host.busy, false); assert.deepEqual(f.writes, []);
  }
});

test("a loaded provider cannot acquire a later same-root scope for a new controller call or navigation", async () => {
  for (const change of [f => { f.vault.beginSelection(); f.vault.setSnapshot(f.snapshot); }, f => f.app.configuration.clear()]) {
    const f = realScopeFixture(); f.app.configuration.read = async () => structuredClone(f.host.document); await f.host.reload(); assert.equal(f.host.isSourceCurrent(), true);
    change(f); assert.equal(f.host.isSourceCurrent(), false); const before = structuredClone(f.host.document);
    await assert.rejects(f.host.addItem({ type: "future" }), /scope|selection/); await assert.rejects(f.host.openBookmark({ type: "graph", options: {} }), /scope|selection/);
    assert.deepEqual(f.writes, []); assert.deepEqual(f.host.document, before);
  }
});

test("queued actual row navigation retires the captured adapter/configuration owner before allocating a destination", async () => {
  for (const kind of ["adapter", "configuration"]) {
    const f = await fixture(), real = realScopeFixture(); f.app.vault = real.vault; const configuration = f.app.configuration = new api.VaultConfiguration(f.app);
    f.row(0).fire("auxclick", { button: 1 });
    if (kind === "adapter") { real.vault.beginSelection(); real.vault.setSnapshot(real.snapshot); } else { configuration.clear(); }
    await f.settle(); assert.deepEqual(f.calls, []); assert.deepEqual(f.writes, []); assert.match(errors.pop()?.message, /bookmark changed/); assert.deepEqual(errors, []);
  }
});
