import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { root } from "./host.mjs";

let directory, Bookmarks, TFile, TFolder, FileExplorerView, captureBookmarkContextOwner, populateBookmarkContextMenu, retireLeafMenuIntent;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime/bookmark-context-menu-tests-"));
  const outfile = join(directory, "bundle.cjs");
  await build({ stdin: { contents: 'export {Bookmarks} from "./client/bookmarks";export {TFile,TFolder} from "./client/vault";export {FileExplorerView} from "./client/file-explorer-view";export {captureBookmarkContextOwner,populateBookmarkContextMenu} from "./client/bookmark-context-menu";export {retireLeafMenuIntent} from "./client/leaf-menu-intent";', resolveDir: root }, outfile, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  ({ Bookmarks, TFile, TFolder, FileExplorerView, captureBookmarkContextOwner, populateBookmarkContextMenu, retireLeafMenuIntent } = createRequire(import.meta.url)(outfile));
});
after(async () => { if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/bookmark-context-menu-tests-[^/]+$/); await rm(directory, { recursive: true }); } });

class MenuFixture {
  items = []; sections = []; dom = { dataset: {} };
  setSourceGuard(value) { this.guard = value; return this; }
  addSections(value) { this.sections.push(...value); return this; }
  addSeparator() { return this; }
  addItem(callback) {
    const row = { disabled: false, dom: { dataset: {} }, setTitle(value) { this.title = value; return this; }, setIcon(value) { this.icon = value; return this; }, setSection(value) { this.section = value; return this; }, setWarning(value) { this.warning = value; return this; }, setDisabled(value) { this.disabled = value; return this; }, setChecked(value) { this.checked = value; return this; }, setSubmenu() { return this.submenu = new MenuFixture(); }, onClick(value) { this.callback = value; return this; } };
    callback(row); this.items.push(row); return this;
  }
  row(title) { const row = this.items.find(row => row.title === title); assert.ok(row, title); return row; }
}
function fixture(items = [{ type: "file", path: "Notes/One.md", ctime: 1, future: { keep: [false, "λ"] } }]) {
  const state = { visible: true, usable: true, intent: {}, tree: {}, group: null, vaultRoot: {}, provider: true }, files = new Map(), writes = [], calls = [], providers = new Map();
  const vault = { rootPath: "vault", readOnly: false, adapter: {}, configDir: ".obsidian", getAdapterOwner() { return this.adapter; }, getRoot: () => state.vaultRoot, getConfig: () => state.focusNewTab, getFileByPath: path => files.get(path) instanceof TFile ? files.get(path) : null, getAbstractFileByPath: path => files.get(path) ?? null };
  const file = Object.assign(Object.create(TFile.prototype), { vault, path: "Notes/One.md", extension: "md" });
  const folder = Object.assign(Object.create(TFolder.prototype), { vault, path: "Notes" }); files.set(file.path, file); files.set(folder.path, folder);
  const core = { busy: false, isEnabled: id => state.provider && providers.has(id), getEnabledPluginById: id => providers.get(id) ?? null, run: callback => Promise.resolve().then(callback) };
  const app = { vault, core, changingVault: false, metadataCache: { updateOpenDocuments() {}, getFileCache: () => null } };
  const document = { defaultView: { closed: false } }, parent = { children: [] }, view = { app, isLoaded: true, navigation: false, containerEl: { isConnected: true, ownerDocument: document } };
  const workspace = app.workspace = { app, leftSplit: {}, rightSplit: {}, rootSplit: state.tree, getGroup: () => state.group, canUseLeaf: () => state.usable,
    getLeafById: id => id === leaf.id ? leaf : targets.find(target => target.id === id) ?? null, popoutSupport: () => ({ ok: true }), viewTypeForExtension: extension => extension === "md" ? "markdown" : null,
    trigger: (...args) => calls.push(["event", ...args]), setActiveLeaf: value => { workspace.activeLeaf = value; calls.push(["active", value]); }, getMostRecentLeaf: () => leaf };
  const leaf = view.leaf = { id: "source", workspace, parent, view, pinned: false, getRoot: () => state.tree, isVisible: () => state.visible }; parent.children.push(leaf);
  workspace.activeLeaf = { id: "unrelated", view: { file: { path: "Dirty.md" } } };
  const bookmarks = new Bookmarks(app); providers.set("bookmarks", bookmarks); providers.set("graph", {}); providers.set("file-explorer", {});
  bookmarks.document = { root: "vault", version: "v1", data: { items, future: { format: [1, false] } } };
  app.configuration = { getOwner() { return this; }, write: async (source, data) => { writes.push({ source, data: structuredClone(data) }); return { ...source, version: "v" + (writes.length + 1), data: structuredClone(data) }; } };
  const capture = path => { const intent = state.intent; return captureBookmarkContextOwner(view, bookmarks, () => state.intent === intent, path); };
  const open = path => {
    const menu = new MenuFixture(), owner = capture(path);
    assert.ok(owner); populateBookmarkContextMenu(menu, bookmarks, owner, { rename: value => calls.push(["rename", value]), add: (value, group) => calls.push(["add", value, group]), foldAll: value => calls.push(["fold", value]) }); return { menu, owner };
  };
  const targets = [];
  const destination = (kind, targetParent = parent) => {
    const target = { id: "target-" + targets.length, parent: targetParent, pinned: false, getRoot: () => state.tree, view: { containerEl: { isConnected: true, ownerDocument: document } }, async openFile(value, options) { calls.push(["open", target, value, options]); this.view = { file: value, containerEl: this.view.containerEl }; await state.afterOpen?.(target); }, async setViewState(value) { calls.push(["state", target, value]); this.view = { type: value.type, containerEl: this.view.containerEl }; await state.afterOpen?.(target); } };
    targetParent.children.push(target); targets.push(target); calls.push(["create", kind, targetParent]); return target;
  };
  workspace.createTab = value => destination("tab", value); workspace.createLeafBySplit = value => destination("split", { source: value, children: [] }); workspace.getLeaf = mode => destination(mode, mode === "window" ? { children: [] } : parent);
  return { app, vault, file, folder, files, core, providers, state, document, parent, view, leaf, workspace, bookmarks, writes, calls, capture, open, targets };
}

test("row menus bind actual bookmarks without activating an unrelated pane or writing configuration", () => {
  const f = fixture(), active = f.workspace.activeLeaf, { menu, owner } = f.open([0]);
  assert.equal(owner.item, f.bookmarks.items[0]); assert.equal(menu.guard(), true);
  assert.deepEqual(menu.items.filter(row => row.section === "open").map(row => row.title), ["Open in new tab", "Open to the right", "Open in new window"]);
  for (const title of ["Rename", "Edit...", "Reveal in Files", "Move", "Remove"]) assert.ok(menu.row(title));
  assert.equal(menu.row("Remove").warning, true); assert.equal(f.workspace.activeLeaf, active); assert.deepEqual(f.writes, []);
  assert.deepEqual(f.calls, [["event", "bookmarks:bookmarks-menu", menu, [f.bookmarks.items[0]]]]);
});

test("selected bookmark menus expose native batch actions and pass the actual selected items in their offered order", () => {
  const f=fixture([{type:"file",path:"Notes/One.md",ctime:1},{type:"graph",options:{},ctime:2},{type:"url",url:"https://example.invalid/",ctime:3}]);
  const owner=f.capture([0]);owner.selection=[{path:[1],item:f.bookmarks.items[1]},{path:[0],item:f.bookmarks.items[0]},{path:[2],item:f.bookmarks.items[2]}];
  const menu=new MenuFixture(),opened=[];f.bookmarks.openBookmarks=(entries,mode,current)=>opened.push({entries,mode,current});
  populateBookmarkContextMenu(menu,f.bookmarks,owner,{rename:()=>assert.fail("Batch rename must not target one row"),add:()=>assert.fail("Batch creation is not a native action"),foldAll:()=>{}});
  assert.deepEqual(menu.items.map(row=>row.title),["Open in new tab","Open to the right","Open in new window","Remove"]);
  menu.row("Open in new tab").callback();assert.deepEqual(opened[0].entries,[f.bookmarks.items[1],f.bookmarks.items[0]]);
  assert.deepEqual(f.calls.at(-1),["event","bookmarks:bookmarks-menu",menu,owner.selection.map(entry=>entry.item)]);assert.deepEqual(f.writes,[]);
});
test("cache-only read-only batch menus disable every writer and never invent an openable target", () => {
  const f=fixture([{type:"future",ctime:1},{type:"url",url:"https://example.invalid/",ctime:2}]);f.vault.readOnly=true;
  const owner=f.capture([0]);owner.selection=f.bookmarks.items.map((item,index)=>({path:[index],item}));const menu=new MenuFixture();
  populateBookmarkContextMenu(menu,f.bookmarks,owner,{rename(){},add(){},foldAll(){}});
  assert.ok(menu.items.every(row=>row.disabled));assert.throws(()=>menu.row("Remove").callback(),/changed/);assert.deepEqual(f.writes,[]);
});

test("context owners retire across current source, provider, configuration and window changes", () => {
  const changes = [f => { f.app.vault = { ...f.vault }; }, f => { f.app.workspace = { ...f.workspace }; }, f => { f.app.core = { ...f.core }; },
    f => { f.vault.rootPath = "elsewhere"; }, f => { f.state.vaultRoot = {}; }, f => { f.vault.adapter = {}; }, f => { f.vault.readOnly = true; }, f => { f.app.changingVault = true; },
    f => { f.providers.set("bookmarks", {}); }, f => { f.state.provider = false; }, f => { f.bookmarks.dataRevision++; }, f => { f.bookmarks.document.version = "v2"; },
    f => { f.leaf.view = {}; }, f => { f.leaf.parent = {}; }, f => { f.state.tree = {}; }, f => { f.leaf.pinned = true; }, f => { f.state.group = {}; },
    f => { f.state.visible = false; }, f => { f.state.usable = false; }, f => { f.view.isLoaded = false; }, f => { f.view.containerEl.isConnected = false; },
    f => { f.view.containerEl.ownerDocument = { defaultView: { closed: false } }; }, f => { f.document.defaultView.closed = true; }, f => { f.state.intent = {}; },
    f => { f.bookmarks.items[0] = { ...f.bookmarks.items[0] }; }, f => { f.bookmarks.items[0].future.keep.push(2); }, f => { f.bookmarks.items.splice(0, 1); }];
  for (const change of changes) { const f = fixture(), owner = f.capture([0]); assert.ok(owner); change(f); assert.equal(owner.current(), false, change.toString()); assert.equal(owner.current(), false); }
});

test("pin/group intent cycles remain retired even when their visible values were restored", () => {
  const f = fixture(), owner = f.capture([0]); retireLeafMenuIntent(f.leaf); assert.equal(owner.current(), false);
  const next = f.capture([0]); assert.ok(next); f.leaf.pinned = true; assert.equal(next.current(), false); f.leaf.pinned = false; assert.equal(next.current(), false);
});

test("a legitimate navigation can hide its offering tab without adopting a new row or window", () => {
  const f = fixture(), owner = f.capture([0]); owner.beginNavigation(); f.state.visible = false; assert.equal(owner.current(), true);
  f.leaf.parent = {}; assert.equal(owner.current(), false);
});

test("configuration busy notifications do not invalidate a mutation's exact source lease", () => {
  const f = fixture(), owner = f.capture([0]); f.bookmarks.busy = true; f.core.busy = true; assert.equal(owner.current(), true);
});

test("native per-target menus omit irrelevant open, edit and reveal actions", () => {
  for (const type of ["file", "folder", "search", "url", "graph", "group", "future"]) {
    const item = { type, path: type === "folder" ? "Notes" : "Notes/One.md", query: "tag:#todo", url: "https://example.test/", options: {}, items: [{ type: "file", path: "Notes/One.md" }] };
    const f = fixture([item]), { menu } = f.open([0]);
    assert.equal(menu.items.some(row => row.title === "Edit..."), type !== "group", type);
    assert.equal(menu.items.some(row => row.title === "Open in new tab"), ["file", "graph", "group"].includes(type), type);
    assert.equal(menu.items.some(row => row.title === "Reveal in Files"), type === "file" || type === "folder", type);
    assert.equal(menu.items.some(row => row.title === "New bookmark group"), type === "group", type);
  }
});

test("empty backgrounds expose creation and folding without file or removal actions", () => {
  const f = fixture([]), { menu } = f.open();
  assert.deepEqual(menu.items.map(row => row.title), ["New bookmark", "New bookmark group", "Collapse all", "Expand all"]);
  menu.row("New bookmark group").callback(); assert.equal(f.calls.at(-1)[2], true); menu.row("Collapse all").callback(); assert.deepEqual(f.calls.at(-1), ["fold", true]);
});

test("read-only rows retain navigation while every configuration writer is disabled and forced callbacks refuse", () => {
  const f = fixture(); f.vault.readOnly = true; const { menu } = f.open([0]);
  for (const title of ["Rename", "Edit...", "Move", "Remove"]) assert.equal(menu.row(title).disabled, true, title);
  for (const title of ["Rename", "Edit...", "Remove"]) assert.throws(() => menu.row(title).callback(), /changed/);
  for (const title of ["Open in new tab", "Open to the right", "Reveal in Files"]) assert.equal(menu.row(title).disabled, false, title);
  assert.deepEqual(f.writes, []);
});

test("a stale menu cannot rename, remove, reorder, add or navigate after the actual item changes", () => {
  const f = fixture(), { menu } = f.open([0]); f.bookmarks.items[0].title = "Changed";
  for (const row of menu.items.filter(row => row.callback)) assert.throws(() => row.callback(), /changed/);
  for (const row of menu.row("Move").submenu.items) assert.throws(() => row.callback(), /changed/);
  assert.equal(f.targets.length, 0); assert.deepEqual(f.writes, []);
});

test("captured file opening refuses a same-path replacement and a replaced Graph provider", async () => {
  const f = fixture(), { menu } = f.open([0]); f.files.set(f.file.path, Object.assign(Object.create(TFile.prototype), f.file));
  assert.throws(() => menu.row("Open in new tab").callback(), /target or view provider changed/); assert.equal(f.targets.length, 0);
  const g = fixture([{ type: "graph", options: {} }]), graphMenu = g.open([0]).menu; g.providers.set("graph", {});
  assert.throws(() => graphMenu.row("Open in new tab").callback(), /target or view provider changed/); assert.equal(g.targets.length, 0);
});

test("unsupported or missing file views and empty/directly unopenable groups disable menu opening", () => {
  for (const item of [{ type: "file", path: "Missing.md" }, { type: "group", items: [] }, { type: "group", items: [{ type: "group", items: [{ type: "file", path: "Notes/One.md" }] }, { type: "search", query: "x" }] }]) {
    const f = fixture([item]), { menu } = f.open([0]); assert.equal(menu.row("Open in new tab").disabled, true);
  }
  const f = fixture(); f.workspace.popoutSupport = () => ({ ok: false, reason: "Unavailable" }); assert.equal(f.open([0]).menu.items.some(row => row.title === "Open in new window"), false);
});

test("ordering submenus preserve parent state and exclude a group's entire descendant subtree", () => {
  const f = fixture([{ type: "group", title: "Parent", items: [{ type: "group", title: "Child", items: [] }] }, { type: "group", title: "Other", items: [] }]);
  const move = f.open([0]).menu.row("Move").submenu;
  assert.equal(move.row("Move up").disabled, true); assert.equal(move.row("Move down").disabled, false); assert.equal(move.row("Top level").checked, true);
  assert.equal(move.items.some(row => row.title.includes("Parent")), false); assert.ok(move.row("Other"));
  const child = f.open([0, 0]).menu.row("Move").submenu;
  assert.equal(child.row("Parent").checked, true); assert.equal(child.row("Parent").disabled, true);
});

test("inline rename persists only the captured display name and preserves unknown data and identities", async () => {
  const f = fixture(), item = structuredClone(f.bookmarks.items[0]), owner = f.capture([0]);
  await f.bookmarks.rename([0], "  Renamed λ  ", f.bookmarks.version, owner.current);
  assert.equal(f.writes.length, 1); assert.deepEqual(f.bookmarks.items[0], { ...item, title: "Renamed λ" }); assert.deepEqual(f.bookmarks.document.data.future, { format: [1, false] });
  assert.equal(f.bookmarks.revision, 1); assert.equal(owner.current(), false);
});

test("empty inline names leave configuration untouched and queued stale renames/moves refuse before writing", async () => {
  const f = fixture(), owner = f.capture([0]); await f.bookmarks.rename([0], "  ", f.bookmarks.version, owner.current); assert.deepEqual(f.writes, []);
  const pending = f.bookmarks.rename([0], "Stale", f.bookmarks.version, owner.current); f.state.intent = {}; await assert.rejects(pending, /target or configuration changed/); assert.deepEqual(f.writes, []);
  const next = fixture([{ type: "file", path: "Notes/One.md" }, { type: "group", title: "Dest", items: [] }]), moveOwner = next.capture([0]);
  const moving = next.bookmarks.move([0], [1], null, next.bookmarks.version, moveOwner.current); next.leaf.parent = {}; await assert.rejects(moving, /target or configuration changed/); assert.deepEqual(next.writes, []);
});

test("reordering and group moves use the ordinary guarded acknowledgement and retain full item data", async () => {
  const f = fixture([{ type: "file", path: "Notes/One.md", future: { keep: true } }, { type: "group", title: "Dest", items: [], future: 4 }]);
  await f.open([0]).menu.row("Move").submenu.row("Dest").callback();
  assert.equal(f.writes.length, 1); assert.deepEqual(f.bookmarks.items, [{ type: "group", title: "Dest", items: [{ type: "file", path: "Notes/One.md", future: { keep: true } }], future: 4 }]);
});

test("file bookmark new tabs and splits belong to their offered parent and never save the unrelated active view", async () => {
  for (const mode of ["tab", "split", "window"]) {
    const f = fixture(), owner = f.capture([0]), active = f.workspace.activeLeaf;
    active.view.save = () => { throw Error("An unrelated dirty view must never be saved."); };
    await f.bookmarks.openBookmark(f.bookmarks.items[0], mode, owner);
    assert.equal(f.targets.length, 1); assert.equal(f.calls.find(call => call[0] === "create")[1], mode);
    if (mode === "tab") assert.equal(f.targets[0].parent, f.parent);
    if (mode === "split") assert.equal(f.targets[0].parent.source, f.leaf);
    assert.equal(f.workspace.activeLeaf, f.targets[0]); assert.deepEqual(f.calls.find(call => call[0] === "open").slice(2), [f.file, { active: false }]); assert.deepEqual(f.writes, []);
  }
});

test("group opening uses direct file/graph children in one destination group and selects its first tab", async () => {
  const f = fixture(), items = [{ type: "file", path: "Notes/One.md" }, { type: "search", query: "x" }, { type: "graph", options: { search: "tag:#test" } }, { type: "group", items: [{ type: "file", path: "Missing.md" }] }];
  await f.bookmarks.openBookmarks(items, "split", f.capture());
  assert.equal(f.targets.length, 2); assert.equal(f.targets[0].parent, f.targets[1].parent); assert.equal(f.workspace.activeLeaf, f.targets[0]);
  assert.equal(f.calls.find(call => call[0] === "state")[2].state.options.search, "tag:#test");
  assert.deepEqual(f.calls.filter(call => call[0] === "create").map(call => call[1]), ["split", "tab"]);
});

test("group planning validates every target before allocating tabs and stops after source retirement", async () => {
  const f = fixture(); await assert.rejects(f.bookmarks.openBookmarks([{ type: "file", path: "Notes/One.md" }, { type: "file", path: "Missing.md" }], "tab", f.capture()), /missing/); assert.equal(f.targets.length, 0);
  const g = fixture(); g.state.afterOpen = () => { g.state.intent = {}; };
  await assert.rejects(g.bookmarks.openBookmarks([{ type: "file", path: "Notes/One.md" }, { type: "graph", options: {} }], "tab", g.capture()), /Completed tabs were retained/);
  assert.equal(g.calls.filter(call => call[0] === "open").length, 1); assert.equal(g.calls.some(call => call[0] === "state"), false); assert.deepEqual(g.writes, []);
});

test("readonly rename and stale window capability refuse before configuration writes or allocation", async () => {
  const f = fixture(), owner = f.capture([0]); f.vault.readOnly = true; await assert.rejects(f.bookmarks.rename([0], "No", f.bookmarks.version, owner.current), /read-only/); assert.deepEqual(f.writes, []);
  const g = fixture(); g.workspace.popoutSupport = () => ({ ok: false }); await assert.rejects(g.bookmarks.openBookmark(g.bookmarks.items[0], "window", g.capture([0])), /unavailable/); assert.equal(g.targets.length, 0);
});

test("group opening respects the stored focus preference and refuses a reserved destination changed between loads", async () => {
  const f = fixture(), active = f.workspace.activeLeaf; f.state.focusNewTab = false;
  await f.bookmarks.openBookmarks([{ type: "file", path: "Notes/One.md" }], "tab", f.capture()); assert.equal(f.workspace.activeLeaf, active);
  const g = fixture(); g.state.afterOpen = () => { g.targets[1].view = { file: { path: "User-owned.md" }, containerEl: { isConnected: true, ownerDocument: g.document } }; };
  await assert.rejects(g.bookmarks.openBookmarks([{ type: "file", path: "Notes/One.md" }, { type: "graph", options: {} }], "tab", g.capture()), /reserved bookmark tab changed/);
  assert.equal(g.calls.some(call => call[0] === "state"), false); assert.equal(g.targets[1].view.file.path, "User-owned.md");
});

test("captured Reveal in Files reuses its actual Files view without saving the independent active draft", async () => {
  const f = fixture(), revealed = [], existing = { id: "files", view: Object.assign(Object.create(FileExplorerView.prototype), { revealInFolder: value => revealed.push(value) }) };
  f.workspace.getLeavesOfType = () => [existing]; f.workspace.revealLeaf = async () => { throw Error("Legacy reveal would unconditionally save the unrelated active session."); };
  await f.open([0]).menu.row("Reveal in Files").callback();
  assert.equal(f.workspace.activeLeaf, existing); assert.deepEqual(revealed, [f.file]); assert.deepEqual(f.writes, []);
});
