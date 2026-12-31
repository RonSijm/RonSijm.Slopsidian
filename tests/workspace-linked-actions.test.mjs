import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { root } from "./host.mjs";

let directory, Workspace, WorkspaceLeaf, MarkdownView, FileView, EmptyView, Events, TFile;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime", "linked-workspace-actions-tests-"));
  const output = join(directory, "bundle.cjs");
  await build({ stdin: { contents: 'export {Workspace,WorkspaceLeaf,MarkdownView} from "./client/workspace";export {FileView,EmptyView} from "./client/views";export {Events} from "./client/events";export {TFile} from "./client/vault";', resolveDir: root }, outfile: output, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  ({ Workspace, WorkspaceLeaf, MarkdownView, FileView, EmptyView, Events, TFile } = createRequire(import.meta.url)(output));
});
after(async () => {
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/linked-workspace-actions-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});
const gate = () => { let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release }; };
function fixture() {
  const changes = [], leaves = [], rootNode = {}, files = new Map(), vaultRoot = {};
  const vault = Object.assign(new Events(), { rootPath: "D:\\Linked vault", readOnly: false, getRoot: () => vaultRoot,
    getFileByPath: path => files.get(path) ?? null, getAbstractFileByPath: path => files.get(path) ?? null });
  for (const path of ["One.md", "Two.md"]) { files.set(path, new TFile(vault, { path, basename: path.slice(0, -3), extension: "md", stat: { size: 10, mtime: 1, ctime: 1 } })); }
  const app = { vault, changingVault: false, configuration: { read: async () => ({ root: vault.rootPath, data: {} }) } };
  const workspace = Object.assign(Object.create(Workspace.prototype), new Events(), { app, rootSplit: rootNode, layoutReady: true,
    restoring: false, changingViews: 0, changingLayout: false, changingFiles: false, groupLinks: new Map(), linkIntent: new Map(), followers: new WeakSet(),
    fileViewTypes: new Set(["markdown"]), extensions: new Map(), viewCreators: new Map([["localgraph", { owner: "graph", create() {}, closing: false }]]),
    leaves: () => [...leaves], getLeafById: id => leaves.find(leaf => leaf.id === id) ?? null, requireInteractive() {},
    refreshGroups() {}, layoutChanged() { changes.push("layout"); }, setActiveLeaf(leaf) { this.activationRequest = Symbol(); this.activeLeaf = leaf; changes.push(["active", leaf.id]); },
    closeLeaf: async leaf => { leaves.splice(leaves.indexOf(leaf), 1); workspace.groupLinks.delete(leaf.id); changes.push(["close", leaf.id]); },
  });
  app.workspace = workspace;
  const create = (id, path = "One.md", type = "markdown", base = FileView) => {
    const leaf = Object.assign(Object.create(WorkspaceLeaf.prototype), new Events(), { id, workspace, pinned: false, running: 0,
      parent: { getRoot: () => rootNode, children: [], currentTab: 0 }, updateHeader() { changes.push(["header", id]); }, run: operation => operation() });
    const containerEl = { isConnected: true, ownerDocument: {}, checkVisibility: () => true };
    leaf.view = Object.assign(Object.create(base.prototype), new Events(), { leaf, app, _loaded: true, containerEl, file: path ? files.get(path) : null,
      getViewType: () => type, getState() { return this.file ? { file: this.file.path } : {}; }, getEphemeralState: () => ({}) });
    Object.defineProperty(leaf.view, "isLoaded", { value: true, configurable: true });
    leaf.parent.children = [leaf]; leaves.push(leaf); return leaf;
  };
  const source = create("source"); workspace.activeLeaf = source;
  workspace.createLeafBySplit = (_source, direction) => { changes.push(["split", direction]); return create("created", null, "empty", EmptyView); };
  workspace.applyLeafState = async (leaf, state) => {
    leaf.view = Object.assign(Object.create(FileView.prototype), new Events(), { leaf, app, _loaded: true, containerEl: leaf.view.containerEl,
      file: files.get(state.state.file), getViewType: () => state.type, getState() { return { file: this.file.path }; } });
    Object.defineProperty(leaf.view, "isLoaded", { value: true, configurable: true });
  };
  return { workspace, app, vault, source, leaves, changes, files, create };
}

test("setGroupMember joins the target group without merging either group's other members", () => {
  const f = fixture(), target = f.create("target"), oldPeer = f.create("old-peer"), targetPeer = f.create("target-peer");
  f.workspace.groupLinks = new Map([[f.source.id, "old"], [oldPeer.id, "old"], [target.id, "target"], [targetPeer.id, "target"]]);
  f.source.setGroupMember(target);
  assert.deepEqual([...f.workspace.groupLinks], [["source", "target"], ["old-peer", "old"], ["target", "target"], ["target-peer", "target"]]);
  f.source.setGroupMember(null); assert.equal(f.source.getGroup(), null); assert.equal(targetPeer.getGroup(), "target");
});

test("joining a pinned group inherits pinning and later pin changes reach every group member", () => {
  const f = fixture(), target = f.create("target"), peer = f.create("peer");
  target.pinned = peer.pinned = true; f.workspace.groupLinks = new Map([[target.id, "g"], [peer.id, "g"]]);
  f.source.setGroupMember(target); assert.equal(f.source.pinned, true);
  const seen = []; for (const leaf of [f.source, target, peer]) { leaf.on("pinned-change", value => seen.push([leaf.id, value])); }
  f.source.setPinned(false);
  assert.deepEqual([f.source.pinned, target.pinned, peer.pinned], [false, false, false]);
  assert.deepEqual(seen.sort(), [["peer", false], ["source", false], ["target", false]]);
});

test("pinning emits on the requested tab without repeating unchanged siblings' events", () => {
  const f = fixture(), target = f.create("target"); f.source.setGroupMember(target);
  const events = []; f.source.on("pinned-change", value => events.push(["source", value])); target.on("pinned-change", value => events.push(["target", value]));
  f.source.setPinned(false); assert.deepEqual(events, [["source", false]]);
  f.source.setPinned(true); assert.deepEqual(events.slice(1), [["source", true], ["target", true]]);
});

test("base FileView descendants follow explicit group navigation through their registered file-opening route", async () => {
  const f = fixture(), peer = f.create("file-provider", "One.md", "custom-file", FileView), calls = [];
  f.source.setGroupMember(peer);
  f.workspace.openInLeaf = async (leaf, file, active, automatic) => { calls.push({ leaf, file, active, automatic }); };
  const group = f.source.getGroup(), token = Symbol(); f.workspace.linkIntent.set(group, token);
  await f.workspace.followLinked(f.source, "Two.md", { group, root: f.vault.rootPath, links: f.workspace.groupLinks, token });
  assert.deepEqual(calls, [{ leaf: peer, file: f.files.get("Two.md"), active: false, automatic: true }]);
  assert.deepEqual(f.workspace.lastLinkedNavigation.navigated, [peer.id]);
});

function navigationFixture() {
  const f = fixture(), peer = f.create("linked-provider"), followed = [], locations = [], apply = f.workspace.applyLeafState;
  f.source.view.file = f.files.get("Two.md");
  f.source.history = [{ type: "markdown", state: { file: "One.md" }, eState: { scroll: 11 } }, { type: "markdown", state: { file: "Two.md" }, eState: { scroll: 22 } }];
  f.source.historyIndex = 1;
  f.source.view.getEphemeralState = () => ({ scroll: 27 });
  f.workspace.applyLeafState = async (...args) => {
    assert.equal(args[3], false, "history replay must not append another history entry");
    await apply(...args);
    args[0].view.getEphemeralState = () => ({ scroll: 13 });
    args[0].view.setEphemeralState = state => locations.push(structuredClone(state));
  };
  f.workspace.requestSaveLayout = async () => {};
  peer.view.onLinkedNavigation = async (source, file, current) => {
    assert.equal(source, f.source); assert.equal(current(), true);
    followed.push(file.path); peer.view.file = file;
  };
  f.source.setGroupMember(peer);
  return { ...f, peer, followed, locations };
}

test("Back and Forward follow linked providers while retaining the source's history and saved locations", async () => {
  const f = navigationFixture();
  await f.workspace.navigate(f.source, -1);
  assert.deepEqual(f.followed, ["One.md"]); assert.equal(f.source.historyIndex, 0);
  assert.equal(f.source.history.length, 2); assert.equal(f.source.history[1].eState.scroll, 27);
  assert.deepEqual(f.locations, [{ scroll: 11 }]);
  await f.workspace.navigate(f.source, 1);
  assert.deepEqual(f.followed, ["One.md", "Two.md"]); assert.equal(f.source.historyIndex, 1);
  assert.equal(f.source.history.length, 2); assert.equal(f.source.history[0].eState.scroll, 13);
  assert.deepEqual(f.locations, [{ scroll: 11 }, { scroll: 27 }]);
  assert.equal(f.workspace.lastLinkedNavigation.path, "Two.md");
});

for (const change of ["unlink", "new-intent", "replace-links"]) {
  test(`a held Back navigation cannot fan out after ${change}`, async () => {
    const f = navigationFixture(), held = gate(), apply = f.workspace.applyLeafState;
    f.workspace.applyLeafState = async (...args) => { await held.promise; return apply(...args); };
    const operation = f.workspace.navigate(f.source, -1);
    if (change === "unlink") { f.source.setGroupMember(null); }
    if (change === "new-intent") { f.workspace.linkIntent.set(f.source.getGroup(), Symbol()); }
    if (change === "replace-links") { f.workspace.groupLinks = new Map(f.workspace.groupLinks); }
    held.release(); await operation;
    assert.equal(f.source.view.file.path, "One.md"); assert.deepEqual(f.followed, []);
  });
}

test("Back with no target or no changed file never redirects a linked provider", async () => {
  const f = navigationFixture(); f.source.historyIndex = 0; f.source.view.file = f.files.get("One.md");
  await f.workspace.navigate(f.source, -1); assert.deepEqual(f.followed, []);
  f.source.history[1].state.file = "One.md";
  await f.workspace.navigate(f.source, 1); assert.deepEqual(f.followed, []);
  assert.equal(f.source.historyIndex, 1);
});

for (const change of ["file-path", "view", "parent", "vault-root", "vault", "workspace", "closed"]) {
  test(`Split refuses ${change} changes while its actual Markdown save is held`, async () => {
    const f = fixture(), held = gate(), view = f.source.view;
    Object.setPrototypeOf(view, MarkdownView.prototype); view.session = { save: () => held.promise }; view.getState = () => ({ file: "One.md", mode: "source", source: true });
    const operation = f.workspace.duplicateLeaf(f.source); const refused = assert.rejects(operation, /selected tab, file or workspace changed/);
    if (change === "file-path") { view.file.path = "Renamed.md"; }
    if (change === "view") { f.source.view = f.create("replacement").view; }
    if (change === "parent") { f.source.parent = { getRoot: () => f.workspace.rootSplit }; }
    if (change === "vault-root") { f.vault.rootPath = "D:\\Other"; }
    if (change === "vault") { f.app.vault = { ...f.vault }; }
    if (change === "workspace") { f.app.workspace = {}; }
    if (change === "closed") { f.leaves.splice(f.leaves.indexOf(f.source), 1); }
    held.release(); await refused; assert.equal(f.changes.some(change => Array.isArray(change) && change[0] === "split"), false);
  });
}

test("Open linked view creates the requested split/file, commits its group and activates only after loading", async () => {
  const f = fixture(), held = gate(), apply = f.workspace.applyLeafState;
  f.workspace.applyLeafState = async (...args) => { await held.promise; return apply(...args); };
  const operation = f.workspace.openLinkedView(f.source, "localgraph", "horizontal"), created = f.leaves.find(leaf => leaf.id === "created");
  assert.ok(created); assert.equal(f.source.getGroup(), null); assert.equal(created.getGroup(), null); assert.equal(f.workspace.activeLeaf, f.source);
  held.release(); assert.equal(await operation, created);
  assert.equal(created.view.file, f.source.view.file); assert.equal(created.getGroup(), f.source.getGroup()); assert.ok(created.getGroup());
  assert.equal(f.workspace.activeLeaf, created); assert.equal(Object.hasOwn(created.getViewState(), "group"), false);
  assert.deepEqual(f.changes.find(change => Array.isArray(change) && change[0] === "split"), ["split", "horizontal"]);
});

test("Open linked view refuses a retired provider before creating a split", async () => {
  const f = fixture(); f.workspace.viewCreators.get("localgraph").closing = true;
  await assert.rejects(f.workspace.openLinkedView(f.source, "localgraph"), /provider is unavailable/);
  assert.equal(f.leaves.length, 1); assert.equal(f.changes.length, 0);
});

test("a source change during linked loading cannot publish a group, and retires only its owned pane", async () => {
  const f = fixture(), held = gate(), apply = f.workspace.applyLeafState;
  f.workspace.applyLeafState = async (...args) => { await held.promise; return apply(...args); };
  const operation = f.workspace.openLinkedView(f.source, "localgraph"), refused = assert.rejects(operation, /selected tab, file or workspace changed/);
  f.source.view.file = f.files.get("Two.md"); held.release(); await refused;
  assert.equal(f.source.getGroup(), null); assert.deepEqual(f.leaves.map(leaf => leaf.id), ["source"]); assert.equal(f.workspace.activeLeaf, f.source);
});

test("a newer request for the created pane prevents old linked-load cleanup from closing it", async () => {
  const f = fixture(), held = gate(), apply = f.workspace.applyLeafState;
  f.workspace.applyLeafState = async (...args) => { await held.promise; return apply(...args); };
  const operation = f.workspace.openLinkedView(f.source, "localgraph"), refused = assert.rejects(operation, /changed while loading|superseded/);
  const created = f.leaves.find(leaf => leaf.id === "created"), newer = f.workspace.setLeafState(created, { type: "localgraph", state: { file: "Two.md" }, active: false });
  held.release(); await newer; await refused;
  assert.equal(f.workspace.getLeafById(created.id), created); assert.equal(created.view.file.path, "Two.md"); assert.equal(f.source.getGroup(), null);
});

for (const invalid of [null, "group-name", {}, "self", "foreign"]) {
  test(`view-state group rejects ${String(invalid)} before a view is changed`, async () => {
    const f = fixture(), before = f.source.view, target = invalid === "self" ? f.source : invalid === "foreign" ? fixture().source : invalid;
    await assert.rejects(f.workspace.setLeafState(f.source, { type: "localgraph", state: { file: "One.md" }, group: target }), /another live leaf/);
    assert.equal(f.source.view, before); assert.equal(f.source.getGroup(), null); assert.equal(f.changes.length, 0);
  });
}

test("new Markdown views apply saved defaults while explicit and existing per-leaf modes remain authoritative", async () => {
  const f = fixture(); let reads = 0, data = { defaultViewMode: "preview", livePreview: true };
  f.app.configuration.read = async () => { reads++; return { data }; };
  const view = Object.assign(Object.create(MarkdownView.prototype), { app: f.app, leaf: f.source, file: null, mode: "source", sourceEditing: true,
    cancelSave() {}, loadFile: async file => { view.file = file; return true; }, setMode(mode) { this.mode = mode; } });
  f.workspace.loadMarkdownView = async () => true;
  await view.setState({ file: "One.md" }, { history: false });
  assert.equal(view.getMode(), "preview"); assert.equal(view.isSourceMode, false); assert.equal(reads, 1);
  data = { defaultViewMode: "source", livePreview: false };
  await view.setState({ file: "Two.md" }, { history: false });
  assert.equal(view.getMode(), "preview"); assert.equal(view.isSourceMode, false); assert.equal(reads, 1);
  await view.setState({ file: "One.md", mode: "source", source: true }, { history: false });
  assert.equal(view.getMode(), "source"); assert.equal(view.isSourceMode, true); assert.equal(reads, 1);
});

for (const change of ["vault", "root", "file"]) {
  test(`reading a new view's defaults refuses a held ${change} replacement before loading source`, async () => {
    const f = fixture(), held = gate(); let loaded = 0;
    f.app.configuration.read = async () => { await held.promise; return { data: { livePreview: true } }; };
    const view = Object.assign(Object.create(MarkdownView.prototype), { app: f.app, leaf: f.source, file: null, mode: "source", sourceEditing: true, cancelSave() {} });
    f.workspace.loadMarkdownView = async () => { loaded++; return true; };
    const operation = view.setState({ file: "One.md" }, { history: false }), refused = assert.rejects(operation, /changed while reading its editing defaults/);
    if (change === "vault") { f.app.vault = { ...f.vault }; }
    if (change === "root") { f.vault.rootPath = "D:\\Other"; }
    if (change === "file") { f.files.set("One.md", f.files.get("Two.md")); }
    held.release(); await refused; assert.equal(loaded, 0); assert.equal(view.file, null); assert.equal(view.isSourceMode, true);
  });
}

test("an explicit editing default updates and persists Reading's future editing state without rendering it", () => {
  const f = fixture(), document = {}, selection = {}, editor = { document, selection };
  const view = Object.assign(Object.create(MarkdownView.prototype), { app: f.app, leaf: f.source, file: f.files.get("One.md"), mode: "preview", sourceEditing: true, editor });
  Object.defineProperty(view, "isLoaded", { value: true }); f.source.view = view;
  f.workspace.applyDefaultEditingMode(true);
  assert.equal(view.getMode(), "preview"); assert.equal(view.isSourceMode, false);
  assert.equal(editor.document, document); assert.equal(editor.selection, selection);
  assert.equal(f.source.getViewState().state.source, false); assert.deepEqual(f.changes, ["layout"]);
});

function gestureFixture() {
  const f = fixture(), target = f.create("target");
  const listeners = new Map();
  class WindowEvents extends EventTarget {
    addEventListener(type, listener, options) { if (!listeners.has(type)) { listeners.set(type, new Set()); } listeners.get(type).add(listener); super.addEventListener(type, listener, options); }
    removeEventListener(type, listener, options) { listeners.get(type)?.delete(listener); super.removeEventListener(type, listener, options); }
  }
  const win = new WindowEvents(), doc = { defaultView: win, elementFromPoint() { return this.hit; }, createElement() { return new NodeBox(); } };
  win.document = doc;
  class NodeBox {
    ownerDocument = doc; parentElement = null; children = []; dataset = {}; style = {}; hidden = false;
    classes = new Set(); classList = { contains: name => this.classes.has(name), add: name => this.classes.add(name), remove: name => this.classes.delete(name) };
    get isConnected() { return this === doc.body || Boolean(this.parentElement?.isConnected); }
    append(child) { child.remove(); this.children.push(child); child.parentElement = this; }
    remove() { if (this.parentElement) { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); this.parentElement = null; } }
    contains(child) { for (let node = child; node; node = node.parentElement) { if (node === this) { return true; } } return false; }
    setAttribute() {}
    checkVisibility() { return this.isConnected && !this.hidden; }
    getBoundingClientRect() { return { left: 20, top: 30, width: 100, height: 80 }; }
  }
  doc.body = new NodeBox();
  for (const leaf of f.leaves) {
    leaf.parent.containerEl = new NodeBox(); doc.body.append(leaf.parent.containerEl);
    leaf.containerEl = new NodeBox(); leaf.parent.containerEl.append(leaf.containerEl);
    leaf.view.containerEl = new NodeBox(); leaf.containerEl.append(leaf.view.containerEl);
  }
  const emit = (type, key) => {
    const event = new Event(type, { cancelable: true });
    Object.defineProperties(event, { view: { value: win }, clientX: { value: 50 }, clientY: { value: 50 }, button: { value: 0 }, key: { value: key }, isComposing: { value: false } });
    win.dispatchEvent(event); return event;
  };
  const overlays = () => doc.body.children.filter(node => node.dataset.workspaceLinkTarget);
  const listenerCount = () => [...listeners.values()].reduce((sum, values) => sum + values.size, 0);
  return { ...f, target, doc, win, emit, overlays, listenerCount, NodeBox };
}

test("Link tab previews the visible target and retires observers before its group change", () => {
  const f = gestureFixture(); f.doc.hit = f.target.view.containerEl;
  f.workspace.onStartLink(f.source); assert.ok(f.listenerCount() > 0);
  assert.equal(f.emit("mousemove").defaultPrevented, true);
  assert.equal(f.overlays().length, 1); assert.equal(f.overlays()[0].dataset.workspaceLinkTarget, f.target.id);
  assert.equal(f.overlays()[0].style.transform, "translate(20px, 30px)");
  let committed = 0;
  f.source.on("group-change", () => { committed++; assert.equal(f.overlays().length, 0); assert.equal(f.listenerCount(), 0); });
  f.emit("mouseup"); assert.equal(committed, 1); assert.equal(f.source.getGroup(), f.target.getGroup()); assert.ok(f.source.getGroup());
  assert.equal(f.workspace.activeLeaf, f.source, "linking does not activate an unrelated pane");
});

for (const cancel of ["Escape", "blur", "layout", "source-file", "source-group", "vault"]) {
  test(`Link tab cancellation on ${cancel} removes its overlay/listeners and cannot link a later release`, () => {
    const f = gestureFixture(); f.doc.hit = f.target.view.containerEl;
    f.workspace.onStartLink(f.source); f.emit("mousemove");
    if (cancel === "Escape") { f.emit("keydown", "Escape"); }
    if (cancel === "blur") { f.emit("blur"); }
    if (cancel === "layout") { f.source.parent = { ...f.source.parent }; f.workspace.trigger("layout-change"); }
    if (cancel === "source-file") { f.source.view.file = f.files.get("Two.md"); }
    if (cancel === "source-group") { f.source.setGroup("independent"); }
    if (cancel === "vault") { f.vault.rootPath = "D:\\Different"; }
    f.emit("mouseup"); assert.equal(f.overlays().length, 0); assert.equal(f.listenerCount(), 0); assert.equal(f.target.getGroup(), null);
  });
}

test("Link tab resolves tab-group chrome to its selected visible child and permits a hidden source", () => {
  const f = gestureFixture(), header = new f.NodeBox();
  f.target.parent.containerEl.append(header); f.doc.hit = header;
  f.source.parent.currentTab = 1; assert.equal(f.source.isVisible(), false);
  f.workspace.onStartLink(f.source); f.emit("mousemove"); assert.equal(f.overlays()[0].dataset.workspaceLinkTarget, f.target.id);
  f.emit("mouseup"); assert.ok(f.source.getGroup()); assert.equal(f.source.getGroup(), f.target.getGroup());
});

test("Link tab refuses its source or a hidden target without changing groups", () => {
  const f = gestureFixture();
  f.workspace.onStartLink(f.source); f.doc.hit = f.source.view.containerEl; f.emit("mousemove"); assert.equal(f.overlays().length, 0);
  f.doc.hit = f.target.view.containerEl; f.target.parent.currentTab = 1; f.emit("mousemove"); f.emit("mouseup");
  assert.equal(f.source.getGroup(), null); assert.equal(f.target.getGroup(), null); assert.equal(f.listenerCount(), 0);
});

test("activating the target on mousedown does not cancel the pending Link tab release", () => {
  const f = gestureFixture(); f.doc.hit = f.target.view.containerEl;
  f.workspace.onStartLink(f.source); f.emit("mousemove");
  f.workspace.activeLeaf = f.target; f.workspace.trigger("active-leaf-change", f.target); f.workspace.trigger("layout-change");
  assert.ok(f.listenerCount() > 0); f.emit("mouseup");
  assert.ok(f.source.getGroup()); assert.equal(f.source.getGroup(), f.target.getGroup()); assert.equal(f.listenerCount(), 0);
});

test("Link tab uses the currently eligible pane on release, matching the native final hit test", () => {
  const f = gestureFixture(); f.doc.hit = f.target.containerEl;
  f.workspace.onStartLink(f.source); f.emit("mousemove");
  const old = f.target.view, replacement = Object.assign(Object.create(FileView.prototype), new Events(), { leaf: f.target, app: f.app,
    file: f.files.get("Two.md"), containerEl: new f.NodeBox() });
  Object.defineProperty(replacement, "isLoaded", { value: true });
  old.containerEl.remove(); f.target.containerEl.append(replacement.containerEl); f.target.view = replacement;
  f.emit("mouseup"); assert.ok(f.source.getGroup()); assert.equal(f.source.getGroup(), f.target.getGroup());
  assert.equal(f.source.view.file.path, "One.md"); assert.equal(f.target.view.file.path, "Two.md");
});

test("redirected provider file survives a failed older linked-open owner", async () => {
  const f=fixture(), apply=f.workspace.applyLeafState;
  f.workspace.applyLeafState=async(...args)=>{await apply(...args);args[0].view.onLinkedViewCreated=function(){this.file=f.files.get("Two.md");f.source.view.file=f.files.get("Two.md");};};
  await assert.rejects(f.workspace.openLinkedView(f.source,"localgraph"),/selected tab, file or workspace changed/);
  const created=f.workspace.getLeafById("created");assert.ok(created,"a provider redirected to the newer source must not be closed");assert.equal(created.view.file.path,"Two.md");assert.ok(created.getGroup());assert.equal(created.getGroup(),f.source.getGroup());
});
test("failed post-commit hook removes only its newly owned singleton source group", async () => {
  const f=fixture(), apply=f.workspace.applyLeafState;
  f.workspace.applyLeafState=async(...args)=>{await apply(...args);args[0].view.onLinkedViewCreated=()=>{throw Error("provider rejected ownership");};};
  await assert.rejects(f.workspace.openLinkedView(f.source,"localgraph"),/provider rejected ownership/);
  assert.deepEqual(f.leaves.map(leaf=>leaf.id),["source"]);assert.equal(f.source.getGroup(),null,"failed helper must not leave its new group on the source");
});
test("a failed hook does not undo a newer explicitly changed source group", async () => {
  const f=fixture(), apply=f.workspace.applyLeafState;
  f.workspace.applyLeafState=async(...args)=>{await apply(...args);args[0].view.onLinkedViewCreated=()=>{f.source.setGroup("newer-group");throw Error("provider rejected ownership");};};
  await assert.rejects(f.workspace.openLinkedView(f.source,"localgraph"),/provider rejected ownership/);
  assert.equal(f.source.getGroup(),"newer-group");assert.deepEqual(f.leaves.map(leaf=>leaf.id),["source"]);
});

test("later activation remains authoritative while the linked provider loads", async () => {
  const f=fixture(), held=gate(), apply=f.workspace.applyLeafState, later=f.create("later");
  f.workspace.applyLeafState=async(...args)=>{await held.promise;return apply(...args);};
  const opening=f.workspace.openLinkedView(f.source,"localgraph");
  f.workspace.setActiveLeaf(later);held.release();const created=await opening;
  assert.equal(f.workspace.activeLeaf,later,"the older load cannot steal the later pane selection");assert.equal(created.getGroup(),f.source.getGroup());
});
test("a failed helper preserves an existing source group", async () => {
  const f=fixture(), peer=f.create("peer"), apply=f.workspace.applyLeafState;
  f.source.setGroupMember(peer);const original=f.source.getGroup();
  f.workspace.applyLeafState=async(...args)=>{await apply(...args);args[0].view.onLinkedViewCreated=()=>{throw Error("provider rejected ownership");};};
  await assert.rejects(f.workspace.openLinkedView(f.source,"localgraph"),/provider rejected ownership/);
  assert.equal(f.source.getGroup(),original);assert.equal(peer.getGroup(),original);assert.equal(f.workspace.getLeafById("created"),null);
});

test("an externally assigned group during a refused pending load is never rolled back", async () => {
  const f=fixture(),held=gate(),apply=f.workspace.applyLeafState;
  f.workspace.applyLeafState=async(...args)=>{await apply(...args);await held.promise;};
  const operation=f.workspace.openLinkedView(f.source,"localgraph"),refused=assert.rejects(operation,/linked group changed/);
  const created=f.workspace.getLeafById("created");f.source.setGroup("user-group");created.setGroup("user-group");
  const owner=created.view;held.release();await refused;assert.equal(f.source.getGroup(),"user-group");
  assert.equal(f.workspace.getLeafById(created.id),created,"a later explicitly regrouped pane must survive old request cleanup");assert.equal(created.view,owner);assert.equal(created.getGroup(),"user-group");assert.equal(created.view.file.path,"One.md");assert.equal(f.changes.some(change=>Array.isArray(change)&&change[0]==="close"),false);
});

test("a later explicit created-pane regroup after loading survives a failed creation hook", async () => {
  for(const existing of [false,true]){
    const f=fixture(),apply=f.workspace.applyLeafState;let created,owner,sourceGroup;
    if(existing){const peer=f.create("existing-peer");f.source.setGroupMember(peer);}
    f.workspace.applyLeafState=async(...args)=>{await apply(...args);created=args[0];owner=created.view;owner.onLinkedViewCreated=()=>{sourceGroup=f.source.getGroup();created.setGroup("later-created-group");throw Error("provider rejected ownership");};};
    await assert.rejects(f.workspace.openLinkedView(f.source,"localgraph"),/provider rejected ownership/);
    assert.equal(f.workspace.getLeafById(created.id),created,"a newer group gesture adopts the actual created pane");assert.equal(created.view,owner);assert.equal(created.view.file.path,"One.md");
    assert.equal(created.getGroup(),"later-created-group");assert.equal(f.source.getGroup(),sourceGroup);assert.equal(f.changes.some(change=>Array.isArray(change)&&change[0]==="close"),false);
  }
});


let outlineLeaseClass;
async function heldLinkedOutline() {
  if (!outlineLeaseClass) {
    const output = join(directory, "outline-lease.cjs");
    await build({ stdin: { contents: 'export {OutlineView} from "./client/outline-view";', resolveDir: root }, outfile: output, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
    outlineLeaseClass = createRequire(import.meta.url)(output).OutlineView;
  }
  const f = fixture(), target = f.create("held-outline"), sourceView = f.source.view, held = gate();
  f.source.view.file = f.files.get("Two.md");
  f.app.core = { busy: false, isEnabled: id => id === "outline" };
  f.app.metadataCache = { getDocument: () => null };
  f.workspace.viewCreators.set("outline", { owner: "outline", create() {}, closing: false });
  f.workspace.requestSaveLayout = async () => {};
  // A same-type source state reuses the real source view. Loading/DOM are outside this fixture.
  f.workspace.applyLeafState = async (leaf, state) => { assert.equal(leaf, f.source); leaf.view.file = f.files.get(state.state.file); };
  f.source.history = [{ type: "markdown", state: { file: "Two.md" } }]; f.source.historyIndex = 0;
  let rendered = 0, read = false;
  const view = Object.assign(Object.create(outlineLeaseClass.prototype), { app: f.app, leaf: target, _loaded: true,
    sourceRoot: f.vault.rootPath, containerEl: target.view.containerEl, options: { file: "One.md", followActiveFile: true },
    request: 0, revision: 0, snapshot: null, nodes: [], filteredFolds: new Set(), tree: { replaceChildren() {}, querySelectorAll: () => [] }, status: {},
    updateControls() {}, renderTree() { rendered++; } });
  Object.defineProperty(view, "isLoaded", { value: true, configurable: true });
  target.view = view; f.source.setGroupMember(target);
  const group = f.source.getGroup(), token = Symbol("accepted Outline read"); f.workspace.linkIntent.set(group, token);
  f.vault.read = async file => { assert.equal(file, f.files.get("Two.md")); read = true; await held.promise; return "# Accepted Two\n"; };
  const current = () => f.workspace.linkIntent.get(group) === token;
  const pending = view.onLinkedNavigation(f.source, f.files.get("Two.md"), current);
  await Promise.resolve(); assert.equal(read, true, "the actual Outline refresh is held inside its vault read");
  return { ...f, target, sourceView, view, pending, current, release: () => held.release(), rendered: () => rendered };
}

test("an accepted held Outline read completes for its exact current linked note", async () => {
  const f = await heldLinkedOutline(); f.release(); await f.pending;
  assert.equal(f.view.snapshot?.file, f.files.get("Two.md")); assert.equal(f.view.snapshot?.text, "# Accepted Two\n"); assert.equal(f.rendered(), 1);
});

for (const action of ["no-target Back", "same-file state"]) test(action + " preserves an actual pending linked Outline read", async () => {
  const f = await heldLinkedOutline();
  if (action === "no-target Back") await f.workspace.navigate(f.source, -1);
  else await f.workspace.setLeafState(f.source, { type: "markdown", state: { file: "Two.md" }, active: false });
  assert.equal(f.current(), true, "no-op navigation keeps the accepted provider lease");
  assert.equal(f.source.view, f.sourceView); assert.equal(f.source.view.file, f.files.get("Two.md")); assert.equal(f.source.getGroup(), f.target.getGroup());
  f.release(); await f.pending;
  assert.equal(f.view.snapshot?.file, f.files.get("Two.md")); assert.equal(f.view.snapshot?.text, "# Accepted Two\n"); assert.equal(f.rendered(), 1);
});

test("a changed linked source still revokes an actual pending Outline read", async () => {
  const f = await heldLinkedOutline(); f.source.view.file = f.files.get("One.md"); f.release(); await f.pending;
  assert.equal(f.view.snapshot, null); assert.equal(f.rendered(), 0); assert.equal(f.source.view.file, f.files.get("One.md"));
});

test("queued B then A state requests compare the actual serialized file and follow both changes", async () => {
  const f = fixture(), peer = f.create("queued-follower"), held = gate(), entered = gate(), apply = f.workspace.applyLeafState, applied = [], followed = [];
  f.source.setGroupMember(peer);
  // Use the production leaf queue; only the workspace-wide task collector is outside this model.
  f.source.pending = Promise.resolve(); f.source.run = WorkspaceLeaf.prototype.run; f.workspace.track = operation => operation;
  f.workspace.applyLeafState = async (...args) => {
    const path = args[1].state.file; applied.push(path);
    if (path === "Two.md") { entered.release(); await held.promise; }
    return apply(...args);
  };
  peer.view.onLinkedNavigation = async (source, file, current) => { assert.equal(source, f.source); assert.equal(current(), true); followed.push(file.path); peer.view.file = file; };
  const first = f.workspace.setLeafState(f.source, { type: "markdown", state: { file: "Two.md" }, active: false });
  await entered.promise; assert.equal(f.source.isBusy, true); assert.equal(f.source.view.file.path, "One.md");
  const second = f.workspace.setLeafState(f.source, { type: "markdown", state: { file: "One.md" }, active: false });
  assert.deepEqual(applied, ["Two.md"], "the second request waits behind the real leaf queue");
  held.release(); await Promise.all([first, second]);
  assert.deepEqual(applied, ["Two.md", "One.md"]); assert.deepEqual(followed, ["Two.md", "One.md"]);
  assert.equal(f.source.isBusy, false); assert.equal(f.source.view.file.path, "One.md"); assert.equal(peer.view.file.path, "One.md"); assert.equal(f.workspace.lastLinkedNavigation.path, "One.md");
});

test("Link tab keeps its preview and commits after captured descendant blur during target activation", () => {
  for (const tagName of ["INPUT", "DIV"]) {
    const f = gestureFixture(), focused = new f.NodeBox(); focused.tagName = tagName;
    f.source.view.containerEl.append(focused); f.doc.hit = f.target.view.containerEl;
    f.workspace.onStartLink(f.source); f.emit("mousemove");
    const overlay = f.overlays()[0]; assert.equal(overlay.dataset.workspaceLinkTarget, f.target.id);
    // The native DOM captures nonbubbling element blur at Window too. Supply
    // that event boundary to the actual registered Window/EventTarget handler;
    // no browser or physical focus is used by this model.
    const blur = new Event("blur", { bubbles: false });
    Object.defineProperty(blur, "target", { value: focused });
    let observed; const observe = function (event) { observed = { target: event.target, receiver: this, bubbles: event.bubbles }; };
    f.win.addEventListener("blur", observe, true); f.win.dispatchEvent(blur); f.win.removeEventListener("blur", observe, true);
    assert.equal(observed.target, focused); assert.equal(observed.receiver, f.win); assert.equal(observed.bubbles, false);
    assert.equal(f.overlays().length, 1, tagName + " blur must retain the original preview"); assert.equal(f.overlays()[0], overlay);
    f.workspace.setActiveLeaf(f.target); f.emit("mouseup");
    assert.ok(f.source.getGroup()); assert.equal(f.source.getGroup(), f.target.getGroup());
    assert.equal(f.workspace.activeLeaf, f.target); assert.equal(f.overlays().length, 0); assert.equal(f.listenerCount(), 0);
  }
});

test("an actual Window blur still cancels Link tab after a descendant blur was ignored", () => {
  const f = gestureFixture(), focused = new f.NodeBox(); f.source.view.containerEl.append(focused); f.doc.hit = f.target.view.containerEl;
  f.workspace.onStartLink(f.source); f.emit("mousemove");
  const elementBlur = new Event("blur", { bubbles: false }); Object.defineProperty(elementBlur, "target", { value: focused }); f.win.dispatchEvent(elementBlur);
  assert.equal(f.overlays().length, 1); const windowBlur = f.emit("blur"); assert.equal(windowBlur.target, f.win);
  assert.equal(f.overlays().length, 0); assert.equal(f.listenerCount(), 0); f.emit("mouseup");
  assert.equal(f.source.getGroup(), null); assert.equal(f.target.getGroup(), null);
});
