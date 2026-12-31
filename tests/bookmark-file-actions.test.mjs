import assert from "node:assert/strict";
import { before, after, beforeEach, afterEach, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { root } from "./host.mjs";

let directory, Bookmarks, BookmarksView, Menu, FileView, TFile, TFolder, Events, Graphs, GraphView, SearchView, registerBookmarkFileActions, registerBookmarkViewActions, bookmarkCurrentView, doc;
const globals = new Map(), names = ["document", "Option", "bookmarkErrors", "MouseEvent"];
class Element {
  children = []; listeners = new Map(); attributes = new Map(); dataset = {}; classes = new Set(); value = ""; disabled = false;
  constructor(tag, ownerDocument) { this.tagName = tag; this.ownerDocument = ownerDocument; }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  get classList() { return { add: (...values) => values.forEach(value => this.classes.add(value)), contains: value => this.classes.has(value), toggle: (value, yes) => { if (yes) this.classes.add(value); else this.classes.delete(value); } }; }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  append(...children) { for (const child of children) { child.remove(); child.parentElement = this; const adopt = element => { element.ownerDocument = this.ownerDocument; element.children.forEach(adopt); }; adopt(child); this.children.push(child); } }
  prepend(child) { child.remove(); child.parentElement = this; this.children.unshift(child); }
  add(child) { this.append(child); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  addEventListener(type, callback, options = {}) { const entries = this.listeners.get(type) ?? []; entries.push({ callback, signal: options.signal }); this.listeners.set(type, entries); }
  removeEventListener(type, callback) { this.listeners.set(type, (this.listeners.get(type) ?? []).filter(entry => entry.callback !== callback)); }
  fire(type, event = {}) { event.preventDefault ??= function () { this.defaultPrevented = true; }; event.stopPropagation ??= function () { this.stopped = true; }; for (const entry of this.listeners.get(type) ?? []) if (!entry.signal?.aborted) entry.callback(event); if (!event.stopped) this.parentElement?.fire(type, event); return event; }
  focus() { this.ownerDocument.activeElement = this; }
  checkVisibility() { return this.isConnected && !this.hidden; }
}
const descendants = element => [element, ...element.children.flatMap(descendants)];
const control = (f, name) => descendants(f.bookmarks.modal.contentEl).find(element => element.dataset.bookmarkField === name);
const form = f => descendants(f.bookmarks.modal.contentEl).find(element => element.tagName === "form");
const dialogError = f => descendants(f.bookmarks.modal.contentEl).find(element => Object.hasOwn(element.dataset, "bookmarkError"))?.textContent ?? "";
const settle = () => new Promise(resolve => setImmediate(resolve));

before(async () => {
  for (const name of names) globals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  directory = await mkdtemp(join(root, ".runtime/bookmark-file-actions-tests-"));
  const outfile = join(directory, "bundle.mjs");
  const stubs = {
    "./contracts": "export const copyViewData=value=>structuredClone(value);export const getBrowserHost=()=>null;",
    "./dom": "export const reportError=error=>bookmarkErrors.push(error);export const element=id=>document.body;",
    "./views": "export class ItemView{} export class FileView extends ItemView{}",
    "./workspace": "export class MarkdownView{}",
    "./graph": "export class Graphs{} export class GraphView{}",
    "./graph-model": "export const readGraphOptions=value=>structuredClone(value);",
    "./discovery-views": "export class GlobalSearch{}",
    "./file-explorer-view": "export class FileExplorerView{}",
    "./search-view": "export class SearchView{}",
    "./search-pane-model": "export const mergeSearchQuery=()=>'';",
    "./links": "export const resolveSubpath=()=>null;",
    "./property-note-drag": "export const beginPropertyNoteDrag=()=>{};export const capturePropertyNoteDragOwner=()=>{};export const capturePropertyNoteDragItems=()=>null;",
    "./native-file-actions": "export const captureNativeFileAction=()=>null;export const canUseNativeFiles=()=>false;",
    "./icons": "export const icon=()=>document.createElement('svg');export function iconButton(name,label,action){const e=document.createElement('button');e.title=label;e.addEventListener('click',action);return e}",
    "./vault": "export const normalizePath=()=>{throw Error('Rename processing is outside this declared file-actions fixture')};export class TAbstractFile{constructor(vault,path){this.vault=vault;this.path=path}}export class TFile extends TAbstractFile{}export class TFolder extends TAbstractFile{isRoot(){return !this.path||this.path==='/'}}",
    "./menu": "export class Menu{static forEvent(){return new Menu()}items=[];dom=document.createElement('div');setParentElement(v){this.parent=v;return this}setSourceGuard(v){this.guard=v;return this}addSections(){return this}addSeparator(){return this}hide(){this.dom.remove();return this}showAtMouseEvent(){this.parent.append(this.dom);return this}showAtPosition(){this.parent.append(this.dom);return this}addItem(callback){const item={dom:document.createElement('button'),setTitle(v){this.title=v;return this},setSection(v){this.section=v;return this},setIcon(v){this.icon=v;return this},setDisabled(v){this.disabled=v;return this},setWarning(){return this},setChecked(v){this.checked=v;return this},setSubmenu(){return this.submenu=new Menu()},onClick(v){this.callback=v;return this}};callback(item);this.items.push(item);return this}}",
    "./ui": "export const Keymap={isModifier(){throw Error('Opening gestures are outside this declared file-actions fixture')},isModEvent(){throw Error('Opening gestures are outside this declared file-actions fixture')}};export class Modal{containerEl=document.createElement('div');modalEl=document.createElement('div');contentEl=document.createElement('div');constructor(app){this.app=app;this.containerEl.append(this.modalEl);this.modalEl.append(this.contentEl)}setTitle(value){this.title=value;return this}open(owner=document){owner.body.append(this.containerEl)}close(){this.containerEl.remove();this.onClose?.()}}",
  };
  await build({ stdin: { contents: 'export {Bookmarks,BookmarksView} from "./client/bookmarks";export {registerBookmarkFileActions,captureBookmarkFile} from "./client/bookmark-file-actions";export {registerBookmarkViewActions,bookmarkCurrentView} from "./client/bookmark-view-actions";export {Events} from "./client/events";export {Menu} from "./menu";export {FileView} from "./views";export {TFile,TFolder} from "./vault";export {Graphs,GraphView} from "./graph";export {SearchView} from "./search-view";', resolveDir: root }, outfile, bundle: true, format: "esm", platform: "node", logLevel: "silent", plugins: [{ name: "bookmark-boundaries", setup(plugin) {
    plugin.onResolve({ filter: /^\.\// }, args => Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: "boundary" } : undefined);
    plugin.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ contents: stubs[args.path], loader: "js" }));
  } }] });
  ({ Bookmarks, BookmarksView, Menu, FileView, TFile, TFolder, Events, Graphs, GraphView, SearchView, registerBookmarkFileActions, registerBookmarkViewActions, bookmarkCurrentView } = await import(pathToFileURL(outfile)));
});
beforeEach(() => {
  doc = { createElement: tag => new Element(tag, doc), defaultView: { closed: false }, activeElement: null }; doc.body = doc.createElement("body");
  Object.defineProperties(globalThis, { document: { value: doc, configurable: true }, Option: { value: class extends Element { constructor(title, value) { super("option", doc); this.textContent = title; this.value = value; } }, configurable: true }, bookmarkErrors: { value: [], configurable: true } });
  Object.defineProperty(globalThis, "MouseEvent", { configurable: true, value: class { preventDefault() { this.defaultPrevented = true; } stopPropagation() { this.stopped = true; } } });
});
afterEach(() => { assert.deepEqual(bookmarkErrors, []); });
after(async () => { for (const [name, descriptor] of globals) if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name]; if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/bookmark-file-actions-tests-[^/]+$/); await rm(directory, { recursive: true }); } });

function fixture(items = []) {
  const files = new Map(), vaultRoot = {}, tree = {}, writes = [];
  const vault = { rootPath: "vault", readOnly: false, adapter: {}, configDir: ".obsidian", getAdapterOwner() { return this.adapter; }, getRoot: () => vaultRoot, getAbstractFileByPath: path => files.get(path) ?? null };
  const file = new TFile(vault, "One.md"), peerFile = new TFile(vault, "Two.md"), folder = new TFolder(vault, "Folder"), rootFolder = new TFolder(vault, "");
  for (const value of [file, peerFile, folder, rootFolder]) files.set(value.path, value);
  let enabled = true, provider;
  const core = Object.assign(new Events(), { busy: false, isEnabled: () => enabled, getEnabledPluginById: () => provider, run: action => Promise.resolve().then(action) });
  const app = { vault, core, changingVault: false }, leaves = [], workspace = Object.assign(new Events(), { app, isChangingFiles: false, isChangingLayout: false, canUseLeaf: () => true, leaves: () => [...leaves], getLeafById: id => leaves.find(leaf => leaf.id === id) ?? null });
  app.workspace = workspace;
  const containerEl = doc.createElement("div"), actionsEl = doc.createElement("div"); containerEl.append(actionsEl); doc.body.append(containerEl);
  const view = Object.assign(new FileView(), { containerEl, actionsEl, isLoaded: true, file });
  const leaf = { id: "source", workspace, parent: {}, getRoot: () => tree, view, isVisible: () => true }; leaves.push(leaf); view.leaf = leaf;
  const active = workspace.activeLeaf = { id: "unrelated-active-pane", view: { file: peerFile } };
  const bookmarks = new Bookmarks(app); provider = bookmarks;
  bookmarks.document = { id: "bookmarks", root: "vault", version: "v1", data: { items: structuredClone(items), future: { keep: [1, false] } } };
  app.configuration = { getOwner() { return this; }, write: async (source, data) => { writes.push({ source, data: structuredClone(data) }); return { ...source, version: "v" + (writes.length + 1), data: structuredClone(data) }; } };
  const dispose = registerBookmarkFileActions(bookmarks);
  const menu = (target = file, owner = leaf) => { const menu = new Menu(); workspace.trigger("file-menu", menu, target, "test", owner); return menu; };
  return { app, vault, workspace, core, file, peerFile, folder, rootFolder, files, view, leaf, active, bookmarks, writes, menu, dispose, enabled: value => { enabled = value; }, provider: value => { provider = value; } };
}

test("bookmark tree menus portal to their own document so pointer presses cannot activate or resize the source leaf", () => {
  const f = fixture([{ type: "file", path: "One.md", ctime: 1 }]), containerEl = doc.createElement("div"), tree = doc.createElement("div"), row = doc.createElement("div");
  row.dataset.bookmarkAddress = "0"; tree.append(row); containerEl.append(tree); doc.body.append(containerEl);
  tree.contains = candidate => descendants(tree).includes(candidate);
  tree.querySelectorAll = () => [row];
  const view = Object.assign(Object.create(BookmarksView.prototype), { app: f.app, leaf: f.leaf, bookmarks: f.bookmarks, sourceRoot: f.vault.rootPath, isLoaded: true, containerEl, tree, selection: { insertion: () => [] }, menuIntent: {}, context: null, stopRename: null });
  f.leaf.view = view; f.workspace.getGroup = () => null; f.workspace.popoutSupport = () => ({ ok: false }); f.workspace.viewTypeForExtension = () => "markdown"; f.vault.getFileByPath = path => f.files.get(path) ?? null;
  let activations = 0; containerEl.addEventListener("pointerdown", () => activations++);
  const event = new MouseEvent(); view.showContext(event, row);
  assert.equal(event.defaultPrevented, true); assert.equal(view.context.parent, doc.body); assert.equal(view.context.dom.ownerDocument, doc); assert.equal(view.context.guard(), true);
  view.context.dom.fire("pointerdown"); assert.equal(activations, 0, "The actual leaf's pointerdown activation/dismissal path cannot consume a menu click.");
  view.context.hide(); f.dispose();
});

function viewFixture(type = "graph", items = [], popup = false) {
  const f = fixture(items); f.dispose();
  const graph = new Graphs(), search = {}, provider = f.core.getEnabledPluginById.bind(f.core), enabled = f.core.isEnabled.bind(f.core);
  f.core.getEnabledPluginById = id => id === "graph" ? graph : id === "global-search" ? search : provider(id);
  f.core.isEnabled = id => enabled(id);
  f.workspace.getGroup = leaf => leaf.group ?? null;
  f.workspace.registeredViewCreators = { graph: () => {}, webviewer: () => {}, search: () => {}, markdown: () => {} };
  f.workspace.rootSplit = { containerEl: doc.body }; f.workspace.windows = [];
  const viewDoc = popup ? { createElement: tag => new Element(tag, viewDoc), defaultView: { closed: false }, activeElement: null } : doc;
  if (popup) { viewDoc.body = viewDoc.createElement("body"); f.workspace.windows.push({ surface: { document: viewDoc, isClosed: () => false }, closeRequested: false, releasing: false }); }
  const containerEl = viewDoc.createElement("div"), actionsEl = viewDoc.createElement("div"); containerEl.append(actionsEl); viewDoc.body.append(containerEl);
  const options = { search: "tag:#original", showAttachments: true, future: { keep: [1, false] } }, page = { url: "https://example.test/article", title: "Offered page", navigation: 1, loading: false }, query = { value: "  tag:#captured  " };
  const view = Object.assign(type === "graph" ? new GraphView() : type === "search" ? new SearchView() : type === "file" ? new FileView() : {}, {
    containerEl, actionsEl, isLoaded: true, getViewType: () => type === "file" ? "markdown" : type, graphs: graph, getOptions: () => structuredClone(options), getQuery: () => query.value,
    getBookmarkTarget: () => { const url = page.url, title = page.title, navigation = page.navigation; return !page.loading && /^https?:/.test(url) ? { url, title, current: () => page.url === url && page.title === title && page.navigation === navigation && !page.loading } : null; },
    ...(type === "file" ? { file: f.file } : {}),
  });
  Object.assign(f.leaf, { view, pinned: true, isBusy: false }); view.leaf = f.leaf; f.workspace.activeLeaf = f.active;
  const dispose = registerBookmarkViewActions(f.bookmarks), menu = () => { const menu = new Menu(); f.workspace.trigger("leaf-menu", menu, f.leaf); return menu; };
  return { ...f, view, viewDoc, graph, options, page, query, dispose, menu };
}

function searchResultsFixture(legacy = false, popup = false) {
  const f = viewFixture("search", [], popup); f.query.value = 'path:"Notes" tag:#captured'; f.sourceCurrent = true;
  f.view.app = f.app;
  f.view.captureSearchMenuOwner = () => { const query = f.query.value; return { query, document: f.viewDoc, current: () => f.sourceCurrent && f.query.value === query }; };
  if (legacy) { const provider = f.core.getEnabledPluginById; f.core.getEnabledPluginById = id => id === "global-search" ? f.view : provider(id); }
  f.resultsMenu = (source = f.view) => { const menu = new Menu(); f.workspace.trigger("search:results-menu", menu, source); return menu; };
  return f;
}

function tabGroupFixture(types = ["file", "file"], items = [], popup = false) {
  const f = viewFixture("file", items, popup), tree = f.leaf.getRoot(), group = { workspace: f.workspace, id: "source-group", parent: {}, isStacked: false, currentTab: 0, children: [], containerEl: f.viewDoc.createElement("section"), getRoot: () => tree };
  f.viewDoc.body.append(group.containerEl); f.workspace.layoutReady = true;
  for (const [index, type] of types.entries()) {
    const containerEl = f.viewDoc.createElement("div"), actionsEl = f.viewDoc.createElement("div"); containerEl.append(actionsEl); group.containerEl.append(containerEl);
    const view = Object.assign(type === "file" ? new FileView() : type === "search" ? new SearchView() : type === "graph" ? new GraphView() : {}, { app: f.app, containerEl, actionsEl, isLoaded: true, getViewType: () => type === "file" ? "markdown" : type, getDisplayText: () => type + " " + index, getIcon: () => "file", getQuery: () => f.query.value, graphs: f.graph, getOptions: () => structuredClone(f.options),
      getBookmarkTarget: () => { const url = f.page.url, title = f.page.title, nav = f.page.navigation; return !f.page.loading ? { url, title, current: () => f.page.url === url && f.page.title === title && f.page.navigation === nav && !f.page.loading } : null; }, ...(type === "file" ? { file: f.file } : {}) });
    const leaf = index ? { id: "group-" + index, workspace: f.workspace, pinned: false, isBusy: false } : f.leaf; Object.assign(leaf, { parent: group, view, getRoot: () => tree, isVisible: () => group.children[group.currentTab] === leaf }); view.leaf = leaf; group.children.push(leaf); f.workspace.registeredViewCreators[view.getViewType()] ??= () => {};
  }
  f.workspace.leaves = () => [...group.children]; f.workspace.getLeafById = id => group.children.find(l => l.id === id); f.group = group;
  f.groupMenu = () => { const menu = new Menu(); f.workspace.trigger("tab-group-menu", menu, group); return menu; }; return f;
}

test("built-in Markdown file tabs need no registered plugin creator and a later creator replacement invalidates the captured group", async () => {
  const f = tabGroupFixture(["file", "file", "search", "graph"]); delete f.workspace.registeredViewCreators.markdown;
  const row = f.groupMenu().items[0]; assert.equal(row.title, "Bookmark 4 tabs..."); row.callback(); form(f).fire("submit"); await settle();
  assert.deepEqual(f.writes[0].data.items[0].items.map(item => item.type), ["file", "file", "search", "graph"]); f.dispose();
  const g = tabGroupFixture(); delete g.workspace.registeredViewCreators.markdown; const stale = g.groupMenu().items[0]; g.workspace.registeredViewCreators.markdown = () => {}; assert.throws(() => stale.callback(), /changed/); assert.deepEqual(g.writes, []); g.dispose();
});

test("Bookmark N tabs captures hidden duplicate file, Search, Graph and Web targets in order and saves one independent group", async () => {
  const existing = [{ type: "group", title: "Pinned", ctime: 1, items: [{ type: "file", path: "One.md", title: "Original saved note", ctime: 2 }], future: [true] }], f = tabGroupFixture(["file", "file", "search", "graph", "webviewer", "unsupported"], existing), row = f.groupMenu().items[0];
  assert.deepEqual([row.title, row.icon, row.section, row.disabled], ["Bookmark 5 tabs...", "bookmark", "action", false]); assert.equal(f.workspace.activeLeaf, f.active); row.callback(); assert.equal(f.bookmarks.modal.title, "Add 5 bookmarks"); assert.equal(doc.activeElement, control(f, "title")); assert.equal(control(f, "target"), undefined);
  const preview = descendants(f.bookmarks.modal.contentEl).find(e => Object.hasOwn(e.dataset, "bookmarkGroupTargets")); assert.equal(preview.children.length, 5); preview.children[0].textContent = "DOM text cannot retarget the captured note"; control(f, "title").value = "Research Ω"; control(f, "group").value = "0"; form(f).fire("submit"); await settle();
  assert.equal(f.writes.length, 1); const data = f.writes[0].data, saved = data.items[0].items[1]; assert.deepEqual(data.items[0].items[0], existing[0].items[0]); assert.deepEqual(data.items[0].future, [true]); assert.deepEqual(data.future, { keep: [1, false] }); assert.equal(saved.type, "group"); assert.equal(saved.title, "Research Ω"); assert.deepEqual(saved.items.map(i => i.type), ["file", "file", "search", "graph", "url"]); assert.deepEqual(saved.items.slice(0, 2).map(i => i.path), ["One.md", "One.md"]); assert.notEqual(saved.items[0], saved.items[1]); assert.equal(saved.items[2].query, f.query.value); assert.deepEqual(saved.items[3].options, f.options); assert.equal(saved.items[4].url, f.page.url); assert.equal(f.workspace.activeLeaf, f.active); assert.throws(() => row.callback(), /changed/); f.dispose();
});

test("group review uses the offered popup document and blank names use its visible timestamp placeholder", async () => {
  const f = tabGroupFixture(["file", "search"], [], true); f.groupMenu().items[0].callback(); const modal = f.bookmarks.modal; assert.equal(modal.containerEl.ownerDocument, f.viewDoc); assert.equal(f.viewDoc.activeElement, control(f, "title")); assert.equal(doc.activeElement, null); const fallback = control(f, "title").placeholder; assert.ok(fallback); form(f).fire("submit"); await settle(); assert.equal(f.writes[0].data.items[0].title, fallback); assert.equal(f.workspace.activeLeaf, f.active); f.dispose();
});

test("unsupported groups omit the action and genuine read-only group rows refuse a writer", () => {
  const empty = tabGroupFixture(["unsupported"]); assert.equal(empty.groupMenu().items.length, 0); empty.dispose(); const f = tabGroupFixture(); f.vault.readOnly = true; const row = f.groupMenu().items[0]; assert.equal(row.disabled, true); assert.throws(() => row.callback(), /changed/); assert.equal(f.bookmarks.modal, null); assert.deepEqual(f.writes, []); f.dispose();
});

test("retained group bookmark rows refuse changed child order, target data, provider and configuration before opening", () => {
  for (const change of [f => f.group.children.reverse(), f => f.group.currentTab = 1, f => f.group.isStacked = true, f => f.group.parent = {}, f => f.query.value = "changed query", f => f.options.search = "changed options", f => f.page.navigation++, f => f.group.children[0].pinned = false, f => f.provider({}), f => f.enabled(false), f => f.bookmarks.dataRevision++, f => f.bookmarks.document.version = "changed", f => f.vault.adapter = {}, f => f.app.changingVault = true]) {
    const f = tabGroupFixture(["file", "search", "graph", "webviewer"]), row = f.groupMenu().items[0]; change(f); assert.throws(() => row.callback(), /changed/); assert.equal(f.bookmarks.modal, null); assert.deepEqual(f.writes, []); f.dispose();
  }
});

test("queued group saving retires a changed source, retains its edited draft inline and adds no partial group", async () => {
  const f = tabGroupFixture(["file", "search"]); f.groupMenu().items[0].callback(); const modal = f.bookmarks.modal; control(f, "title").value = "Retained group title"; let queued;
  f.core.run = action => new Promise((ok, no) => { queued = () => Promise.resolve().then(action).then(ok, no); }); form(f).fire("submit"); f.query.value = "changed after submit"; queued(); await settle(); assert.equal(f.bookmarks.modal, modal); assert.equal(control(f, "title").value, "Retained group title"); assert.equal(control(f, "title").disabled, false); assert.deepEqual(f.writes, []); assert.match(descendants(modal.contentEl).find(e => Object.hasOwn(e.dataset, "bookmarkGroupError")).textContent, /changed/); modal.close(); f.dispose();
});

test("a transient group write failure is inline and retryable; cancellation cannot create a late group", async () => {
  const f = tabGroupFixture(); f.groupMenu().items[0].callback(); const modal = f.bookmarks.modal, write = f.app.configuration.write; control(f, "title").value = "Retry group Ω"; f.app.configuration.write = async () => { throw Error("Synthetic configuration unavailable"); }; form(f).fire("submit"); await settle(); assert.equal(f.bookmarks.modal, modal); assert.deepEqual(f.writes, []); assert.match(descendants(modal.contentEl).find(e => Object.hasOwn(e.dataset, "bookmarkGroupError")).textContent, /unavailable/); f.app.configuration.write = write; form(f).fire("submit"); await settle(); assert.equal(f.writes.length, 1); assert.equal(f.writes[0].data.items[0].title, "Retry group Ω"); f.dispose();
  const g = tabGroupFixture(); g.groupMenu().items[0].callback(); let queued; g.core.run = action => new Promise((ok, no) => { queued = () => Promise.resolve().then(action).then(ok, no); }); form(g).fire("submit"); g.bookmarks.modal.close(); queued(); await settle(); assert.deepEqual(g.writes, []); g.dispose();
});

test("Search results and default-sidebar Bookmark capture a new fixed query with title focus and preserved unknown configuration", async () => {
  for (const legacy of [false, true]) {
    const f = searchResultsFixture(legacy), row = f.resultsMenu().items[0]; assert.deepEqual([row.title, row.icon, row.section, row.disabled], ["Bookmark...", "bookmark", "action", false]);
    row.callback(); assert.equal(f.bookmarks.modal.title, "Add bookmark"); assert.equal(doc.activeElement, control(f, "title")); assert.equal(control(f, "target").value, f.query.value); assert.equal(control(f, "target").readOnly, true); assert.equal(control(f, "type").disabled, true);
    control(f, "target").value = "wrong query"; control(f, "type").value = "url"; control(f, "title").value = "Captured search Ω"; form(f).fire("submit"); await settle();
    assert.equal(f.writes.length, 1); assert.equal(f.writes[0].data.items[0].type, "search"); assert.equal(f.writes[0].data.items[0].query, f.query.value); assert.equal(f.writes[0].data.items[0].title, "Captured search Ω"); assert.deepEqual(f.writes[0].data.future, { keep: [1, false] }); assert.equal(f.workspace.activeLeaf, f.active); assert.throws(() => row.callback(), /no longer available/); f.dispose();
  }
});

test("Search results Bookmark opens only in its captured popup; read-only rows and foreign Search sources cannot write", () => {
  const f = searchResultsFixture(false, true); f.resultsMenu().items[0].callback(); assert.equal(f.bookmarks.modal.containerEl.ownerDocument, f.viewDoc); assert.equal(f.viewDoc.activeElement, control(f, "title")); assert.equal(doc.activeElement, null); f.bookmarks.modal.close();
  f.vault.readOnly = true; const row = f.resultsMenu().items[0]; assert.equal(row.disabled, true); assert.throws(() => row.callback(), /changed/); assert.equal(f.bookmarks.modal, null); assert.deepEqual(f.writes, []);
  assert.equal(f.resultsMenu({ app: f.app, captureSearchMenuOwner: f.view.captureSearchMenuOwner }).items.length, 0); assert.equal(f.resultsMenu({ ...f.view, app: {} }).items.length, 0); f.dispose(); assert.equal(f.resultsMenu().items.length, 0);
});

test("retained Search result bookmarks reject retired queries, owners, providers and configuration revisions", () => {
  for (const change of [f => f.query.value = "changed", f => f.sourceCurrent = false, f => f.bookmarks.dataRevision++, f => f.bookmarks.document.version = "new", f => f.provider({}), f => f.enabled(false), f => f.core.busy = true, f => f.bookmarks.busy = true, f => f.workspace.isChangingFiles = true, f => f.workspace.isChangingLayout = true, f => f.vault.readOnly = true]) {
    const f = searchResultsFixture(), row = f.resultsMenu().items[0]; change(f); assert.throws(() => row.callback(), /changed/); assert.equal(f.bookmarks.modal, null); assert.deepEqual(f.writes, []); f.dispose();
  }
});

test("queued Search bookmark saving rechecks the captured query and retains the edited title on refusal", async () => {
  const f = searchResultsFixture(true); f.resultsMenu().items[0].callback(); const modal = f.bookmarks.modal; control(f, "title").value = "Retained Search title"; let queued;
  f.core.run = action => new Promise((ok, no) => { queued = () => Promise.resolve().then(action).then(ok, no); }); form(f).fire("submit"); f.query.value = "different query"; queued(); await settle();
  assert.equal(f.bookmarks.modal, modal); assert.equal(control(f, "title").value, "Retained Search title"); assert.deepEqual(f.writes, []); assert.match(dialogError(f), /changed/); assert.deepEqual(bookmarkErrors, []); modal.close(); f.dispose();
});

test("Graph leaf menus capture independent options without activating the peer or inventing an existing graph identity", async () => {
  const f = viewFixture("graph", [{ type: "graph", title: "Previous", options: { search: "tag:#original" }, ctime: 1 }]), row = f.menu().items[0];
  assert.deepEqual([row.title, row.icon, row.section, row.disabled], ["Bookmark...", "bookmark", "action", false]); assert.equal(f.workspace.activeLeaf, f.active); assert.equal(f.view.actionsEl.children.length, 0);
  row.callback(); assert.equal(f.bookmarks.modal.title, "Add bookmark"); assert.equal(doc.activeElement, control(f, "title")); control(f, "title").value = "Snapshot"; control(f, "type").value = "url"; form(f).fire("submit"); await settle();
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0].data.items.length, 2); assert.deepEqual(f.writes[0].data.items[1].options, f.options); assert.equal(f.writes[0].data.items[1].type, "graph"); assert.equal(f.writes[0].data.items[0].title, "Previous"); assert.deepEqual(f.writes[0].data.future, { keep: [1, false] }); assert.equal(f.workspace.activeLeaf, f.active); assert.throws(() => row.callback(), /no longer available/); f.dispose();
});

test("URL menus edit the last exact nested bookmark and ignore attempted target/type retargeting", async () => {
  const items = [{ type: "url", url: "https://example.test/article", title: "First", ctime: 1 }, { type: "group", title: "Work", ctime: 2, items: [{ type: "url", url: "https://example.test/article", title: "Last", ctime: 3, future: { keep: [2] } }] }];
  const f = viewFixture("webviewer", items), row = f.menu().items[0]; assert.equal(row.title, "Edit bookmark..."); row.callback();
  assert.equal(control(f, "target").value, f.page.url); assert.equal(control(f, "target").readOnly, true); assert.equal(control(f, "type").disabled, true); control(f, "target").value = "https://wrong.test/"; control(f, "type").value = "file"; control(f, "title").value = "Edited";
  form(f).fire("submit"); await settle(); assert.equal(f.writes.length, 1); assert.deepEqual(f.writes[0].data.items[0], items[0]); assert.equal(f.writes[0].data.items[1].items[0].url, f.page.url); assert.equal(f.writes[0].data.items[1].items[0].title, "Edited"); assert.deepEqual(f.writes[0].data.items[1].items[0].future, { keep: [2] }); f.dispose();
});

test("an inactive popup's actual target opens its title-focused dialog in that source document", () => {
  const f = viewFixture("webviewer", [], true); f.menu().items[0].callback();
  assert.equal(f.bookmarks.modal.containerEl.ownerDocument, f.viewDoc); assert.equal(f.viewDoc.activeElement, control(f, "title")); assert.equal(doc.activeElement, null); assert.equal(f.workspace.activeLeaf, f.active); assert.deepEqual(f.writes, []); f.bookmarks.modal.close(); f.dispose();
});

test("saved URL header indicators reflect the current URL and preserve peer activation", async () => {
  const f = viewFixture("webviewer", [{ type: "url", url: "https://example.test/article", title: "Saved", ctime: 1 }]), button = f.view.actionsEl.children[0]; let activations = 0;
  f.view.containerEl.addEventListener("pointerdown", () => activations++); assert.equal(button.getAttribute("aria-pressed"), "true"); assert.equal(button.title, "Bookmarked"); assert.equal(button.classList.contains("mod-filled"), true);
  button.fire("pointerdown"); button.fire("click"); await settle(); assert.equal(activations, 0); assert.equal(f.workspace.activeLeaf, f.active); assert.equal(f.bookmarks.modal.title, "Edit bookmark"); f.bookmarks.modal.close();
  f.page.url = "https://example.test/other"; f.page.navigation++; f.workspace.trigger("layout-change"); assert.equal(button.getAttribute("aria-pressed"), "false"); assert.equal(button.classList.contains("mod-filled"), false); assert.equal(button.title, "Bookmark"); f.dispose(); assert.equal(f.view.actionsEl.children.length, 0);
});

test("header pointer ownership cannot silently adopt a later page or bookmark revision", async () => {
  for (const change of [f => { f.page.navigation++; }, f => { f.bookmarks.dataRevision++; f.bookmarks.trigger("changed"); }]) {
    const f = viewFixture("webviewer", [{ type: "url", url: "https://example.test/article", ctime: 1 }]), button = f.view.actionsEl.children[0]; button.fire("pointerdown"); change(f); button.fire("click"); await settle();
    assert.equal(f.bookmarks.modal, null); assert.deepEqual(f.writes, []); assert.equal(bookmarkErrors.length, 1); assert.match(bookmarkErrors.pop().message, /changed/); f.dispose();
  }
});

test("retained Graph/Web rows refuse changed target, provider, vault, bookmark and window owners", () => {
  for (const type of ["graph", "webviewer"]) for (const change of [f => f.app.vault = { ...f.vault }, f => f.vault.rootPath = "other", f => f.vault.adapter = {}, f => f.vault.getRoot = () => ({}), f => f.app.workspace = {},
    f => f.leaf.view = {}, f => f.leaf.parent = {}, f => f.leaf.getRoot = () => ({}), f => f.leaf.pinned = false, f => f.leaf.group = {}, f => f.leaf.isVisible = () => false, f => f.leaf.isBusy = true,
    f => f.view.containerEl.ownerDocument = {}, f => f.view.isLoaded = false, f => f.provider({}), f => f.enabled(false), f => f.bookmarks.dataRevision++, f => f.bookmarks.document.version = "changed",
    f => f.core.busy = true, f => f.bookmarks.busy = true, f => f.workspace.isChangingFiles = true, f => f.workspace.isChangingLayout = true, f => f.workspace.canUseLeaf = () => false,
    f => f.workspace.registeredViewCreators[f.view.getViewType()] = () => {}, f => type === "graph" ? f.options.search = "different" : f.page.navigation++]) {
    const f = viewFixture(type), row = f.menu().items[0]; change(f); assert.throws(() => row.callback(), /changed/); assert.equal(f.bookmarks.modal, null); assert.deepEqual(f.writes, []); f.dispose();
  }
  for (const change of [f => f.workspace.windows[0].closeRequested = true, f => f.workspace.windows[0].releasing = true, f => f.workspace.windows[0].surface = { document: f.viewDoc, isClosed: () => false }, f => f.workspace.windows = []]) {
    const f = viewFixture("webviewer", [], true), row = f.menu().items[0]; change(f); assert.throws(() => row.callback(), /changed/); assert.equal(f.bookmarks.modal, null); f.dispose();
  }
});

test("Graph/Web queued dialog saves recheck target identity and retain the draft on refusal", async () => {
  for (const type of ["graph", "webviewer"]) {
    const f = viewFixture(type); f.menu().items[0].callback(); const modal = f.bookmarks.modal; control(f, "title").value = "Retained title"; let queued;
    f.core.run = action => new Promise((ok, no) => { queued = () => Promise.resolve().then(action).then(ok, no); }); form(f).fire("submit"); if (type === "graph") f.options.search = "later options"; else f.page.navigation++; queued(); await settle();
    assert.deepEqual(f.writes, []); assert.equal(f.bookmarks.modal, modal); assert.equal(control(f, "title").value, "Retained title"); assert.match(dialogError(f), /changed/); assert.deepEqual(bookmarkErrors, []); modal.close(); f.dispose();
  }
});

test("read-only Graph/Web rows and saved URL headers are disabled and writing commands are unavailable", () => {
  for (const type of ["graph", "webviewer"]) {
    const f = viewFixture(type, [{ type: "url", url: "https://example.test/article", ctime: 1 }]); f.vault.readOnly = true; f.bookmarks.trigger("changed"); const row = f.menu().items[0]; assert.equal(row.disabled, true); assert.throws(() => row.callback(), /changed/);
    f.workspace.activeLeaf = f.leaf; assert.equal(bookmarkCurrentView(f.bookmarks, true), false); assert.equal(bookmarkCurrentView(f.bookmarks, false), false); assert.equal(bookmarkCurrentView(f.bookmarks, true, true), false); if (type === "webviewer") assert.equal(f.view.actionsEl.children[0].disabled, true); assert.equal(f.bookmarks.modal, null); assert.deepEqual(f.writes, []); f.dispose();
  }
});

test("current-view commands edit existing file/URL items, capture Search text and offer reviewed URL removal", async () => {
  for (const type of ["file", "webviewer", "search"]) {
    const items = [{ type: "file", path: "One.md", title: "Saved file", ctime: 1 }, { type: "url", url: "https://example.test/article", title: "Saved URL", ctime: 2 }], f = viewFixture(type, items); f.workspace.activeLeaf = f.leaf;
    const command = f.bookmarks.commands().find(c => c.id === "bookmarks:bookmark-current-view"); assert.equal(command.checkCallback(true), true); assert.equal(f.bookmarks.modal, null); assert.equal(command.checkCallback(false), true);
    assert.equal(f.bookmarks.modal.title, type === "search" ? "Add bookmark" : "Edit bookmark");
    if (type === "search") { control(f, "target").value = "wrong"; control(f, "title").value = "Search"; form(f).fire("submit"); await settle(); assert.equal(f.writes[0].data.items.at(-1).query, f.query.value); }
    else { f.bookmarks.modal.close(); }
    if (type === "webviewer") {
      const remove = f.bookmarks.commands().find(c => c.id === "bookmarks:unbookmark-current-view"); assert.equal(remove.name, "Remove bookmark for current view"); assert.equal(remove.checkCallback(false), true); assert.equal(f.bookmarks.modal.title, "Remove bookmark");
      descendants(f.bookmarks.modal.contentEl).find(e => e.dataset.bookmarkAction === "confirm-remove").fire("click"); await settle(); assert.deepEqual(f.writes[0].data.items, [items[0]]); assert.deepEqual(f.writes[0].data.future, { keep: [1, false] });
    }
    f.dispose();
  }
});

test("hidden panes omit Graph/Web contributions and disposed providers leave no live header or menu hook", () => {
  for (const type of ["graph", "webviewer"]) {
    const f = viewFixture(type); f.leaf.isVisible = () => false; f.workspace.trigger("layout-change"); assert.equal(f.menu().items.length, 0); assert.equal(f.view.actionsEl.children.length, 0); f.leaf.isVisible = () => true; f.workspace.trigger("layout-change"); f.dispose(); assert.equal(f.menu().items.length, 0); assert.equal(f.view.actionsEl.children.length, 0);
  }
});

test("the selected file offers Bookmark without activating a peer and opens a fixed-target title-focused dialog", () => {
  const f = fixture([{ type: "file", path: "One.md", subpath: "#Heading", ctime: 1 }]), menu = f.menu();
  assert.equal(menu.items.length, 1); const row = menu.items[0]; assert.deepEqual([row.title, row.section, row.icon, row.disabled], ["Bookmark...", "action", "bookmark", false]);
  row.callback(); assert.equal(f.bookmarks.modal.title, "Add bookmark"); assert.equal(control(f, "target").value, "One.md"); assert.equal(control(f, "target").readOnly, true); assert.equal(control(f, "type").disabled, true); assert.equal(doc.activeElement, control(f, "title"));
  assert.equal(f.workspace.activeLeaf, f.active); assert.deepEqual(f.writes, []); f.bookmarks.modal.close(); f.dispose();
});

test("whole-file lookup follows native last-entry selection without conflating heading or block bookmarks", async () => {
  const items = [{ type: "file", path: "One.md", title: "First", ctime: 1 }, { type: "group", title: "Work", ctime: 2, items: [{ type: "file", path: "One.md", title: "Actual last", ctime: 3, future: { keep: [2] } }] }, { type: "file", path: "One.md", subpath: "#^block", ctime: 4 }];
  const f = fixture(items); assert.deepEqual(f.bookmarks.findFileBookmark(f.file).address, [1, 0]);
  const row = f.menu().items[0]; assert.equal(row.title, "Edit bookmark..."); row.callback(); control(f, "title").value = "Renamed"; form(f).fire("submit"); await settle();
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0].data.items[1].items[0].title, "Renamed"); assert.deepEqual(f.writes[0].data.items[1].items[0].future, { keep: [2] }); assert.deepEqual(f.writes[0].data.items[0], items[0]); assert.deepEqual(f.writes[0].data.items[2], items[2]); assert.deepEqual(f.writes[0].data.future, { keep: [1, false] }); assert.equal(f.bookmarks.modal, null); f.dispose();
});

test("non-root folders get their actual target and roots or unsupported entries add no row", () => {
  const f = fixture(); const menu = f.menu(f.folder, null); assert.equal(menu.items.length, 1); menu.items[0].callback(); assert.equal(control(f, "target").value, "Folder"); assert.equal(control(f, "type").value, "folder");
  assert.equal(f.menu(f.rootFolder, null).items.length, 0); assert.equal(f.menu({}, null).items.length, 0); f.bookmarks.modal.close(); f.dispose();
});

test("read-only context controls and existing header indicators cannot open a writer", () => {
  const f = fixture([{ type: "file", path: "One.md", ctime: 1 }]); f.vault.readOnly = true; f.bookmarks.trigger("changed");
  const row = f.menu().items[0]; assert.equal(row.disabled, true); assert.throws(() => row.callback(), /target or provider changed/);
  const button = f.view.actionsEl.children[0]; assert.equal(button.getAttribute("aria-pressed"), "true"); assert.equal(button.disabled, true); assert.equal(f.bookmarks.modal, null); assert.deepEqual(f.writes, []); f.dispose();
});

test("retained file rows refuse changed file, vault, leaf, provider and data owners before opening", () => {
  for (const change of [f => f.app.vault = { ...f.vault }, f => f.vault.rootPath = "other", f => f.vault.adapter = {}, f => f.vault.getRoot = () => ({}), f => f.app.workspace = {},
    f => f.file.path = "Other.md", f => f.file.parent = {}, f => f.files.set("One.md", new TFile(f.vault, "One.md")), f => f.leaf.view = {}, f => f.leaf.parent = {}, f => f.leaf.getRoot = () => ({}),
    f => f.leaf.isVisible = () => false, f => f.view.containerEl.ownerDocument = {}, f => f.view.file = f.peerFile, f => f.provider({}), f => f.enabled(false), f => f.bookmarks.dataRevision++, f => f.bookmarks.document.version = "changed",
    f => f.core.busy = true, f => f.bookmarks.busy = true, f => f.workspace.isChangingFiles = true, f => f.workspace.isChangingLayout = true, f => f.workspace.canUseLeaf = () => false]) {
    const f = fixture(), row = f.menu().items[0]; change(f); assert.throws(() => row.callback(), /target or provider changed/); assert.equal(f.bookmarks.modal, null); assert.deepEqual(f.writes, []); f.dispose();
  }
});

test("header actions open the saved source's edit dialog without bubbling pane activation", async () => {
  const f = fixture([{ type: "file", path: "One.md", title: "Owned", ctime: 1 }]), button = f.view.actionsEl.children[0]; let activations = 0;
  f.view.containerEl.addEventListener("pointerdown", () => activations++);
  assert.equal(button.classList.contains("mod-bookmarked"), true); assert.equal(button.classList.contains("mod-filled"), true); assert.equal(button.title, "Bookmarked");
  button.fire("pointerdown"); button.fire("click"); await settle(); assert.equal(activations, 0); assert.equal(f.workspace.activeLeaf, f.active); assert.equal(f.bookmarks.modal.title, "Edit bookmark"); assert.equal(control(f, "target").value, "One.md"); f.bookmarks.modal.close(); f.dispose();
});

test("header owners retire when hidden or unloaded and disposal removes the hook and nodes", async () => {
  const f = fixture([{ type: "file", path: "One.md", ctime: 1 }]), old = f.view.actionsEl.children[0]; f.leaf.isVisible = () => false; f.workspace.trigger("layout-change"); assert.equal(old.isConnected, false);
  old.fire("click"); await settle(); assert.equal(f.bookmarks.modal, null);
  f.leaf.isVisible = () => true; f.workspace.trigger("layout-change"); assert.equal(f.view.actionsEl.children.length, 1); assert.notEqual(f.view.actionsEl.children[0], old);
  f.dispose(); assert.equal(f.view.actionsEl.children.length, 0); assert.equal(f.menu().items.length, 0);
});

test("header pointer ownership cannot silently adopt a later data revision", async () => {
  const f = fixture([{ type: "file", path: "One.md", ctime: 1 }]), button = f.view.actionsEl.children[0]; button.fire("pointerdown"); f.bookmarks.dataRevision++; f.bookmarks.trigger("changed"); button.fire("click"); await settle();
  assert.equal(f.bookmarks.modal, null); assert.equal(bookmarkErrors.length, 1); assert.match(bookmarkErrors.pop().message, /target or provider changed/); assert.deepEqual(f.writes, []); f.dispose();
});

test("pending-close availability disables an existing header and only a live provider may offer new rows", () => {
  const f = fixture([{ type: "file", path: "One.md", ctime: 1 }]), button = f.view.actionsEl.children[0];
  f.workspace.canUseLeaf = () => false; f.workspace.trigger("layout-change"); assert.equal(button.disabled, true); assert.equal(f.menu().items.length, 0);
  f.workspace.canUseLeaf = () => true; f.workspace.trigger("layout-change"); assert.equal(button.disabled, false);
  f.provider({}); assert.equal(f.menu().items.length, 0); f.dispose();
});

test("a contextual dialog ignores synthetic target/type/subpath retargeting and preserves unknown data", async () => {
  const f = fixture(); f.menu().items[0].callback(); control(f, "title").value = "My note"; control(f, "type").value = "folder"; control(f, "target").value = "Two.md"; control(f, "subpath").value = "#wrong";
  form(f).fire("submit"); await settle(); assert.equal(f.writes.length, 1); const saved = f.writes[0].data.items[0]; assert.equal(saved.type, "file"); assert.equal(saved.path, "One.md"); assert.equal(saved.subpath, undefined); assert.equal(saved.title, "My note"); f.dispose();
});

test("open dialogs refuse same-version reloads, file replacement, permission and provider changes", async () => {
  for (const change of [f => { f.bookmarks.document = structuredClone(f.bookmarks.document); f.bookmarks.dataRevision++; }, f => f.files.set("One.md", new TFile(f.vault, "One.md")), f => f.vault.readOnly = true, f => f.provider({}), f => f.leaf.isVisible = () => false]) {
    const f = fixture(); f.menu().items[0].callback(); const modal = f.bookmarks.modal, draft = control(f, "title"); draft.value = "Retained draft"; change(f); form(f).fire("submit"); await settle();
    assert.deepEqual(f.writes, []); assert.equal(f.bookmarks.modal, modal); assert.equal(draft.value, "Retained draft"); assert.match(dialogError(f), /changed/); assert.deepEqual(bookmarkErrors, []); modal.close(); f.dispose();
  }
});

test("an already queued dialog rechecks its modal and vault ownership before the write", async () => {
  const f = fixture(); f.menu().items[0].callback(); const oldForm = form(f); let queued;
  f.core.run = action => new Promise((ok, no) => { queued = () => Promise.resolve().then(action).then(ok, no); });
  oldForm.fire("submit"); f.bookmarks.modal.close(); queued(); await settle(); assert.deepEqual(f.writes, []); assert.deepEqual(bookmarkErrors, []); f.dispose();
});

test("a refused write keeps its modal draft editable and allows a guarded retry", async () => {
  const f = fixture(); f.menu().items[0].callback(); const modal = f.bookmarks.modal, originalWrite = f.app.configuration.write;
  control(f, "title").value = "Retry me"; f.app.configuration.write = async () => { throw Error("version conflict"); }; form(f).fire("submit"); await settle();
  assert.equal(f.bookmarks.modal, modal); assert.equal(form(f).inert, false); assert.equal(control(f, "title").value, "Retry me"); assert.equal(f.bookmarks.revision, 0); assert.equal(dialogError(f), "version conflict"); assert.deepEqual(bookmarkErrors, []);
  f.app.configuration.write = originalWrite; form(f).fire("submit"); await settle(); assert.equal(f.bookmarks.modal, null); assert.equal(f.bookmarks.revision, 1); assert.equal(f.writes[0].data.items[0].title, "Retry me"); f.dispose();
});
