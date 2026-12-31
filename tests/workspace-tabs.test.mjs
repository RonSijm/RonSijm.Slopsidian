import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { root } from "./host.mjs";

let directory, Workspace, WorkspaceLeaf, WorkspaceTabs, WorkspaceSplit, MarkdownView, FileView, TFile, Vault, RecentFiles, dockZone, dockPreview, dockActions, canRunDockAction, runDockAction;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime", "workspace-tabs-tests-"));
  const output = join(directory, "workspace.cjs");
  await build({ stdin: { contents: 'export { Workspace, WorkspaceLeaf, WorkspaceTabs, WorkspaceSplit, MarkdownView } from "./client/workspace"; export { FileView } from "./client/views"; export { TFile, Vault } from "./client/vault"; export { RecentFiles } from "./client/recent-files"; export { dockZone, dockPreview, dockActions, canRunDockAction, runDockAction } from "./client/workspace-dock";', resolveDir: root }, outfile: output, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  ({ Workspace, WorkspaceLeaf, WorkspaceTabs, WorkspaceSplit, MarkdownView, FileView, TFile, Vault, RecentFiles, dockZone, dockPreview, dockActions, canRunDockAction, runDockAction } = createRequire(import.meta.url)(output));
});
after(async () => {
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/workspace-tabs-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

function fixture(groups = [["a", "b", "c"], ["d", "e"]]) {
  const workspace = Object.create(Workspace.prototype), events = [];
  Object.assign(workspace, { app: { changingVault: false, vault: { rootPath: "test-vault", getAbstractFileByPath: () => null }, saveAll: () => { throw Error("Moving tabs must not save notes"); } },
    restoring: false, changingViews: 0, changingLayout: false, changingFiles: false, tasks: new Set(), recentLeaves: [], groupLinks: new Map(), followers: new Set(), linkIntent: new Map(), lastFile: null, lastNotifiedFile: null });
  const split = parent => Object.assign(Object.create(WorkspaceSplit.prototype), { workspace, parent, children: [] });
  workspace.rootSplit = split(null); workspace.leftSplit = split(null); workspace.rightSplit = split(null);
  workspace.render = () => events.push("render"); workspace.notifyEditor = () => {};
  workspace.trigger = event => events.push(event); workspace.layoutChanged = () => events.push("layout-change");
  const tabs = groups.map(ids => {
    const parent = Object.assign(Object.create(WorkspaceTabs.prototype), { workspace, parent: workspace.rootSplit, children: [], currentTab: 0, render() {}, select() {} });
    parent.children.push(...ids.map(id => Object.assign(Object.create(WorkspaceLeaf.prototype), { workspace, parent, id, pinned: id === "b", history: [{ type: "markdown", state: { file: id + ".md" } }], historyIndex: 0,
      view: { owner: id, editor: { dirty: true }, onClose: () => { throw Error("Moving must not close a view"); } } })));
    return parent;
  });
  workspace.rootSplit.children.push(...tabs); workspace.activeLeaf = tabs[0].children[0];
  return { workspace, tabs, events, split };
}
const ids = group => group.children.map(leaf => leaf.id);

function stackingFixture() {
  const f = fixture([["a", "b"], ["peer"]]); Object.assign(f.workspace, { layoutReady: true, windows: [], canUseLeaf: () => true }); f.workspace.app.core = { busy: false };
  for (const group of f.tabs) { group.isStacked = false; for (const leaf of group.children) { leaf.serialize = () => ({ id: leaf.id, type: "leaf", state: { type: "empty", state: {}, pinned: leaf.pinned } }); } }
  return f;
}

test("stacking is a live main-group preference, preserves owners/proportions and remains available read-only", () => {
  const { workspace, tabs, events } = stackingFixture(), group = tabs[0], before = group.children.map(leaf => ({ leaf, view: leaf.view, history: leaf.history })); group.dimension = 61.5; const peer = workspace.activeLeaf = tabs[1].children[0]; workspace.app.vault.readOnly = true;
  assert.equal(workspace.canStackTabs(group), true); group.setStacked(true); assert.equal(group.isStacked, true); assert.equal(group.serialize().stacked, true); assert.equal(group.serialize().dimension, 61.5); assert.equal(workspace.activeLeaf, peer);
  for (const [i, old] of before.entries()) { assert.equal(group.children[i], old.leaf); assert.equal(old.leaf.view, old.view); assert.equal(old.leaf.history, old.history); } assert.ok(events.includes("resize"));
  group.setStacked(false); assert.equal(Object.hasOwn(group.serialize(), "stacked"), false); assert.equal(group.dimension, 61.5); assert.equal(workspace.activeLeaf, peer);
});

test("stacking rejects sidebar, foreign, closing and changing owners without changing preference", () => {
  for (const change of [f => f.workspace.app.changingVault = true, f => f.workspace.app.core.busy = true, f => f.workspace.layoutReady = false, f => f.workspace.restoring = true, f => f.workspace.changingLayout = true, f => f.workspace.changingFiles = true, f => f.workspace.changingViews = 1, f => f.workspace.canUseLeaf = () => false, f => f.tabs[0].children[0].running = 1, f => { f.workspace.rootSplit.children.shift(); f.workspace.leftSplit.children.push(f.tabs[0]); f.tabs[0].parent = f.workspace.leftSplit; }]) {
    const f = stackingFixture(), group = f.tabs[0]; change(f); assert.equal(f.workspace.canStackTabs(group), false); assert.throws(() => group.setStacked(true), /live main or popup/); assert.equal(group.isStacked, false);
  }
  const { workspace, tabs } = stackingFixture(); assert.equal(workspace.canStackTabs({ ...tabs[0] }), false); assert.throws(() => tabs[0].setStacked("true"), /Boolean/);
});

test("a failed stack transition rolls back the exact tree, preference, active leaf and dimensions", () => {
  const { workspace, tabs } = stackingFixture(), group = tabs[0], children = [...group.children], active = workspace.activeLeaf; group.dimension = 55;
  group.render = () => { if (group.isStacked) { group.dimension = 10; group.children.reverse(); workspace.activeLeaf = tabs[1].children[0]; throw Error("Synthetic layout refusal"); } };
  assert.throws(() => group.setStacked(true), /Synthetic layout refusal/); assert.equal(group.isStacked, false); assert.deepEqual(group.children, children); assert.equal(group.dimension, 55); assert.equal(workspace.activeLeaf, active);
});

test("recent files follow departed active files rather than initial loading or background tabs, and stay vault-owned", async () => {
  const { workspace } = fixture(), vault = new Vault(async () => {});
  vault.setSnapshot({ root: "test-vault", name: "Test", files: ["First.md", "Second.md", "Third.md"].map(path => ({
    path, name: path, basename: path.slice(0, -3), extension: "md", stat: { ctime: 1, mtime: 1, size: 0 },
  })) });
  Object.assign(workspace, { recentFiles: new RecentFiles(), recentFilesRoot: "test-vault", layoutReady: true, restorationFailed: false });
  workspace.app.vault = vault;
  const saved = [];
  workspace.requestSaveLayout = async () => { saved.push(workspace.recentFiles.serialize()); };
  const open = path => {
    workspace.activeLeaf.view = Object.assign(Object.create(FileView.prototype), { navigation: true, file: vault.getFileByPath(path) });
    workspace.notifyActiveFile();
  };
  open("First.md"); assert.deepEqual(workspace.getRecentFiles(), []);
  open("Second.md"); open("Third.md"); open("First.md");
  assert.deepEqual(workspace.getRecentFiles(), ["Third.md", "Second.md", "First.md"]);
  workspace.addRecentFile(vault.getFileByPath("Second.md"));
  assert.deepEqual(workspace.getLastOpenFiles(), ["Second.md", "Third.md", "First.md"]);
  assert.throws(() => workspace.addRecentFile(new TFile({}, { path: "Second.md", stat: {} })), /live file/);
  workspace.app.changingVault = true;
  assert.deepEqual(workspace.getRecentFiles(), []);
  assert.throws(() => workspace.addRecentFile(vault.getFileByPath("First.md")), /finish loading/);
  workspace.app.changingVault = false;
  workspace.recentFilesRoot = "other-vault";
  assert.deepEqual(workspace.getLastOpenFiles(), []);
  await Promise.resolve();
  assert.equal(saved.length, 4);
});

test("recent-file restoration, rename and typed limits preserve meaningful history without leaking mutable storage", () => {
  const recent = new RecentFiles();
  const extensionless = ["md", "canvas", "base", "png", ".md"];
  recent.load(["Work/First.md", "image.png", "board.canvas", "table.base", "sound.mp3", ...extensionless, "Work/First.md"]);
  assert.deepEqual(recent.getRecentFiles(), ["Work/First.md", "board.canvas", "table.base"]);
  assert.deepEqual(recent.getRecentFiles({ showImages: true, maxCount: 2 }), ["Work/First.md", "image.png"]);
  assert.deepEqual(recent.getRecentFiles({ showMarkdown: false, showNonAttachments: false, showNonImageAttachments: true }), ["sound.mp3", ...extensionless]);
  recent.rename("Work", "Moved");
  const saved = recent.serialize(), reloaded = new RecentFiles();
  reloaded.load(saved); saved[0] = "Replacement.md";
  assert.deepEqual(reloaded.getRecentFiles(), ["Moved/First.md", "board.canvas", "table.base"]);
  for (const options of [null, [], { showImages: 1 }, { maxCount: -1 }, { maxCount: 1.5 }]) { assert.throws(() => recent.getRecentFiles(options), /options|limit/); }
  const before = recent.serialize();
  for (const value of [null, {}, [1], ["../Other.md"], ["/absolute.md"], ["Work\\Other.md"]]) {
    assert.throws(() => recent.load(value), /vault-relative/);
    assert.deepEqual(recent.serialize(), before);
  }
  assert.deepEqual(recent.getRecentFiles({ maxCount: 0 }), []);
  for (let index = 0; index < 32; index++) { recent.collect(`Note ${index}.md`); }
  assert.equal(recent.getRecentFiles({ showNonAttachments: false, maxCount: 512 }).length, 26);
  for (let index = 0; index < 14; index++) { recent.collect(`Canvas ${index}.canvas`); }
  assert.equal(recent.serialize().filter(path => path.endsWith(".canvas")).length, 11);
  assert.equal(recent.getRecentFiles({ showNonAttachments: false, maxCount: 512 }).length, 25);
});

test("closing the selected last tab records history only after repairing the saved tab index and active leaf", async () => {
  const { workspace, tabs } = fixture([["a", "b"]]), vault = new Vault(async () => {});
  vault.setSnapshot({ root: "test-vault", name: "Test", files: ["a.md", "b.png"].map(path => ({
    path, name: path, basename: path.split(".")[0], extension: path.split(".")[1], stat: { ctime: 1, mtime: 1, size: 0 },
  })) });
  Object.assign(workspace, { recentFiles: new RecentFiles(), recentFilesRoot: "test-vault", layoutReady: true, restorationFailed: false });
  workspace.app.vault = vault; workspace.app.notifyEditor = async () => {}; workspace.app.pluginsChanged = async () => {};
  const [remaining, closed] = tabs[0].children;
  for (const [leaf, path] of [[remaining, "a.md"], [closed, "b.png"]]) {
    leaf.view = Object.assign(Object.create(FileView.prototype), { file: vault.getFileByPath(path), navigation: true,
      getViewType: () => path.endsWith(".md") ? "markdown" : "image", getState: () => ({ file: path }), getEphemeralState: () => ({}), closeView: async () => {}, focus() {} });
    leaf.run = action => action();
  }
  workspace.activeLeaf = closed; tabs[0].currentTab = 1; workspace.recentLeaves.push(remaining, closed); workspace.lastNotifiedFile = closed.view.file;
  const snapshots = [];
  workspace.requestSaveLayout = async () => { snapshots.push({ groups: workspace.groups().map(group => ({ children: ids(group), currentTab: group.currentTab })), active: workspace.activeLeaf }); };
  await workspace.closeLeaf(closed);
  assert.ok(snapshots.length > 0);
  for (const snapshot of snapshots) {
    assert.equal(snapshot.active, remaining);
    for (const group of snapshot.groups) { assert.ok(group.currentTab >= 0 && group.currentTab < group.children.length, "Every history-triggered layout save needs a valid selected tab."); }
  }
  assert.deepEqual(workspace.getLastOpenFiles(), ["b.png"]); assert.deepEqual(ids(tabs[0]), ["a"]);
});

test("opening a file respects a real FileView provider accepting that extension", async () => {
  const { workspace } = fixture(), leaf = workspace.activeLeaf, file = { vault: workspace.app.vault, path: "Note.md", extension: "md" }, opened = [];
  workspace.app.vault.getAbstractFileByPath = () => file; workspace.viewTypeForExtension = () => "markdown";
  leaf.view = Object.assign(Object.create(FileView.prototype), { navigation: false, getViewType: () => "footnotes", canAcceptExtension: extension => extension === "md" });
  leaf.setViewState = async state => { opened.push(state); };
  await workspace.openInLeaf(leaf, file, false);
  assert.deepEqual(opened, [{ type: "footnotes", state: { file: "Note.md" }, active: false }]);
  leaf.view.canAcceptExtension = () => false; await workspace.openInLeaf(leaf, file);
  assert.equal(opened[1].type, "markdown");
});
test("file opening keeps existing Markdown mode behavior and refuses foreign files before provider selection", async () => {
  const { workspace } = fixture(), leaf = workspace.activeLeaf, file = { vault: workspace.app.vault, path: "Other.md", extension: "md" }, opened = [];
  workspace.app.vault.getAbstractFileByPath = () => file; workspace.viewTypeForExtension = () => "markdown";
  leaf.view = Object.assign(Object.create(MarkdownView.prototype), { leaf, getMode: () => "preview" }); Object.defineProperty(leaf.view, "isSourceMode", { value: false });
  leaf.setViewState = async state => { opened.push(state); }; await workspace.openInLeaf(leaf, file);
  assert.deepEqual(opened[0], { type: "markdown", state: { file: "Other.md", mode: "preview", source: false }, active: true });
  await assert.rejects(workspace.openInLeaf(leaf, { ...file, vault: {} }), /current vault/); assert.equal(opened.length, 1);
});

function activationFixture() {
  const { workspace, tabs } = fixture([["first", "later", "selected"]]);
  const leaves = tabs[0].children, focused = [];
  Object.assign(workspace, {
    fileViewTypes: new Set(), extensions: new Map(),
    notifyActiveFile() {}, unsetActiveEditor() {},
  });
  workspace.app.notifyEditor = async () => {};
  workspace.app.pluginsChanged = async () => {};
  for (const leaf of leaves) {
    let data = {};
    leaf.run = action => action();
    leaf.updateHeader = () => {};
    leaf.view = {
      _loaded: true,
      getViewType: () => "activation-test",
      getState: () => data,
      getEphemeralState: () => ({}),
      setState: async value => { data = value; },
      focus: () => focused.push(leaf.id),
    };
  }
  const hold = leaf => {
    let release, started;
    const ready = new Promise(resolve => { started = resolve; });
    const gate = new Promise(resolve => { release = resolve; });
    const setState = leaf.view.setState;
    leaf.view.setState = async value => { started(); await gate; await setState(value); };
    return { ready, release };
  };
  const open = (leaf, active = true) => workspace.setLeafState(leaf, { type: "activation-test", state: { requested: leaf.id }, active });
  return { workspace, leaves, focused, hold, open };
}

test("a late view load cannot reactivate its tab after a newer request or user selection", async () => {
  const { workspace, leaves: [first, later, selected], focused, hold, open } = activationFixture();
  const pending = hold(first), opening = open(first);
  await pending.ready;
  await open(later);
  assert.equal(workspace.activeLeaf, later);
  pending.release(); await opening;
  assert.equal(workspace.activeLeaf, later);
  assert.deepEqual(focused, ["later"]);

  const next = hold(first), reloading = open(first);
  await next.ready;
  workspace.setActiveLeaf(selected, { focus: false });
  next.release(); await reloading;
  assert.equal(workspace.activeLeaf, selected);
  assert.deepEqual(focused, ["later"]);
});

test("the newest activation request wins even if its older peer finishes first", async () => {
  const { workspace, leaves: [first, later], focused, hold, open } = activationFixture();
  const firstLoad = hold(first), firstOpening = open(first);
  await firstLoad.ready;
  const laterLoad = hold(later), laterOpening = open(later);
  await laterLoad.ready;
  firstLoad.release(); await firstOpening;
  assert.deepEqual(focused, []);
  laterLoad.release(); await laterOpening;
  assert.equal(workspace.activeLeaf, later);
  assert.deepEqual(focused, ["later"]);
});

test("a background view update does not cancel the requested foreground activation", async () => {
  const { workspace, leaves: [first, later], focused, hold, open } = activationFixture();
  const pending = hold(first), opening = open(first);
  await pending.ready;
  await open(later, false);
  pending.release(); await opening;
  assert.equal(workspace.activeLeaf, first);
  assert.deepEqual(focused, ["first"]);
});

test("non-navigating FileViews retain the most recent note instead of becoming their own follow target", () => {
  const { workspace, tabs } = fixture(), note = tabs[0].children[0], pane = tabs[1].children[0];
  const file = Object.assign(Object.create(TFile.prototype), { path: "Note.md" }), other = Object.assign(Object.create(TFile.prototype), { path: "Other.md" });
  note.view = Object.assign(Object.create(FileView.prototype), { navigation: true, file });
  pane.view = Object.assign(Object.create(FileView.prototype), { navigation: false, file: other });
  workspace.app.vault.getAbstractFileByPath = path => path === file.path ? file : other;
  workspace.setActiveLeaf(note, { focus: false }); workspace.setActiveLeaf(pane, { focus: false });
  assert.equal(workspace.getActiveFileView(), note.view); assert.equal(workspace.getActiveFile(), file); assert.equal(workspace.lastFile, file.path);
  pane.view.file = file; workspace.setActiveLeaf(note, { focus: false }); note.view.file = other;
  assert.equal(workspace.getActiveFileView(), note.view); assert.equal(workspace.getActiveFile(), other);
});

test("active-file fallback ignores detached and non-navigating leaves without skipping a navigable non-file view", () => {
  const { workspace, tabs } = fixture(), pane = workspace.activeLeaf, note = tabs[1].children[0], detached = tabs[0].children[1];
  pane.view.navigation = false;
  note.view = Object.assign(Object.create(FileView.prototype), { navigation: true, file: {} });
  detached.view = Object.assign(Object.create(FileView.prototype), { navigation: true, file: {} });
  tabs[0].children.splice(1, 1); workspace.recentLeaves.push(note, detached, pane);
  assert.equal(workspace.getActiveFileView(), note.view);
  const empty = tabs[1].children[1]; empty.view.navigation = true; workspace.recentLeaves.push(empty);
  assert.equal(workspace.getActiveFileView(), null, "A newer navigable non-file view must not reveal an older FileView.");
  workspace.activeLeaf = empty; assert.equal(workspace.getActiveFileView(), null);
});

test("active embedded editor overrides retain their real owner and release only for that owner or a leaf change", () => {
  const { workspace, tabs } = fixture();
  const markdown = Object.assign(Object.create(MarkdownView.prototype), { file: {}, editor: {}, getMode: () => "source" });
  workspace.activeLeaf.view = markdown;
  const owner = { app: workspace.app, file: {}, editor: { cm: { dom: { isConnected: true } } } }, other = { ...owner };
  assert.equal(workspace.activeEditor, markdown);
  workspace.activeEditor = owner;
  assert.equal(workspace.activeEditor, owner);
  workspace.activeEditor = markdown;
  workspace.unsetActiveEditor(other);
  assert.equal(workspace.activeEditor, owner, "A different editor owner must not clear the active embedded editor.");
  workspace.unsetActiveEditor(owner);
  assert.equal(workspace.activeEditor, markdown);
  workspace.activeEditor = owner;
  workspace.setActiveLeaf(tabs[1].children[0], { focus: false });
  assert.equal(workspace.activeEditor, null, "Activating another leaf must not retain an editor from the previous view.");
});

test("a detached or fileless embedded owner cannot outlive a reused leaf's view", () => {
  const { workspace } = fixture();
  const markdown = Object.assign(Object.create(MarkdownView.prototype), { file: {}, editor: {}, getMode: () => "source" });
  workspace.activeLeaf.view = markdown;
  for (const reason of ["detached", "fileless"]) {
    const owner = { app: workspace.app, file: {}, editor: { cm: { dom: { isConnected: true } } } };
    workspace.activeEditor = owner;
    assert.equal(workspace.activeEditor, owner);
    if (reason === "detached") { owner.editor.cm.dom.isConnected = false; } else { owner.file = null; }
    assert.equal(workspace.activeEditor, markdown, "Late embedded cleanup must reveal the real current editor instead of passing an obsolete owner to commands.");
    workspace.activeEditor = owner;
    assert.equal(workspace.activeEditor, markdown, "A delayed plugin focus callback must not reinstall an obsolete owner.");
  }
  workspace.activeLeaf.view = {};
  workspace.activeEditor = { app: workspace.app, file: null, editor: { cm: { dom: { isConnected: true } } } };
  assert.equal(workspace.activeEditor, null);
});

test("pane resizing changes only adjacent proportions and retains active views, buffers, history and pins", () => {
  const { workspace, tabs, events } = fixture([["a", "b"], ["c"], ["d"]]);
  tabs.forEach((tab, index) => { tab.dimension = [20, 30, 50][index]; });
  const active = workspace.activeLeaf, view = active.view, history = active.history;
  assert.equal(workspace.resizeSplit(workspace.rootSplit, 0, .8), true);
  assert.deepEqual(tabs.map(tab => tab.dimension), [40, 10, 50]);
  assert.equal(workspace.activeLeaf, active); assert.equal(active.view, view); assert.equal(active.history, history);
  assert.equal(active.view.editor.dirty, true); assert.equal(tabs[0].children[1].pinned, true);
  assert.deepEqual(events, ["resize", "layout-change"]);
  assert.equal(workspace.resizeSplit(workspace.rootSplit, 0, .8), false);
  assert.deepEqual(events, ["resize", "layout-change"]);
});

test("resizing rejects detached, foreign, sidedock and malformed requests without changing dimensions", () => {
  const { workspace, tabs, events, split } = fixture(), other = fixture(), detached = split(null);
  detached.children.push(...tabs);
  for (const [parent, index, fraction] of [[other.workspace.rootSplit, 0, .5], [workspace.leftSplit, 0, .5], [detached, 0, .5], [workspace.rootSplit, -1, .5], [workspace.rootSplit, .5, .5], [workspace.rootSplit, 1, .5], [workspace.rootSplit, 0, 0], [workspace.rootSplit, 0, NaN]]) {
    assert.throws(() => workspace.resizeSplit(parent, index, fraction));
  }
  assert.deepEqual(tabs.map(tab => tab.dimension), [undefined, undefined]); assert.deepEqual(events, []);
});

test("a resize constrained to its existing visible position does not overwrite stored proportions", () => {
  const { workspace, tabs, events } = fixture(); tabs[0].dimension = 10; tabs[1].dimension = 90;
  workspace.paneResize = { dimensions: () => [50, 50], cancel() {}, update() { throw new Error("An unchanged boundary must not update panes"); } };
  assert.equal(workspace.resizeSplit(workspace.rootSplit, 0, .5), false);
  assert.deepEqual(tabs.map(tab => tab.dimension), [10, 90]); assert.deepEqual(events, []);
});

test("vault, file, view and layout transitions gate resizing while read-only content still permits local layout changes", () => {
  for (const state of ["restoring", "changingLayout", "changingFiles", "changingViews", "tasks", "changingVault", "root"]) {
    const { workspace, tabs, events } = fixture();
    if (state === "tasks") workspace.tasks.add(Promise.resolve());
    else if (state === "changingVault") workspace.app.changingVault = true;
    else if (state === "root") workspace.app.vault.rootPath = null;
    else workspace[state] = state === "changingViews" ? 1 : true;
    assert.equal(workspace.canResizeSplit(workspace.rootSplit, 0), false, state);
    assert.throws(() => workspace.resizeSplit(workspace.rootSplit, 0, .6));
    assert.deepEqual(tabs.map(tab => tab.dimension), [undefined, undefined]); assert.deepEqual(events, []);
  }
  const { workspace, tabs } = fixture(); workspace.app.vault.readOnly = true;
  assert.equal(workspace.resizeSplit(workspace.rootSplit, 0, .7), true);
  assert.deepEqual(tabs.map(tab => tab.dimension), [70, 30]);
});

test("compacting a removed nested pane retains its wrapper's proportion in the outer split", () => {
  const { workspace, tabs, split } = fixture([["a"], ["b"], ["c"]]);
  const nested = split(workspace.rootSplit); nested.dimension = 65;
  workspace.rootSplit.children.splice(0, 2, nested); nested.children.push(tabs[0], tabs[1]);
  tabs[0].parent = nested; tabs[1].parent = nested; tabs[0].dimension = 40; tabs[1].dimension = 60; tabs[2].dimension = 35;
  workspace.moveLeaf(tabs[0].children[0], tabs[2], 1);
  assert.deepEqual(workspace.rootSplit.children, [tabs[1], tabs[2]]);
  assert.equal(tabs[1].dimension, 65); assert.equal(tabs[2].dimension, 35);
});

test("tab insertion gaps reorder in both directions without replacing a live view, history or pin", () => {
  const { workspace, tabs, events } = fixture(), leaf = tabs[0].children[1], view = leaf.view, history = leaf.history;
  assert.equal(workspace.moveLeaf(leaf, tabs[0], 3), true);
  assert.deepEqual(ids(tabs[0]), ["a", "c", "b"]); assert.equal(tabs[0].currentTab, 2);
  assert.equal(workspace.activeLeaf, leaf); assert.equal(leaf.view, view); assert.equal(leaf.history, history); assert.equal(leaf.pinned, true);
  assert.equal(workspace.moveLeaf(leaf, tabs[0], 0), true); assert.deepEqual(ids(tabs[0]), ["b", "a", "c"]);
  assert.equal(events.filter(event => event === "layout-change").length, 2);
});

test("moving a background tab across panes retains the source's selected sibling and selects the existing destination leaf", () => {
  const { workspace, tabs } = fixture(); tabs[0].currentTab = 2; workspace.activeLeaf = tabs[0].children[2];
  const selected = workspace.activeLeaf, leaf = tabs[0].children[1];
  workspace.moveLeaf(leaf, tabs[1], 1);
  assert.deepEqual(ids(tabs[0]), ["a", "c"]); assert.equal(tabs[0].children[tabs[0].currentTab], selected);
  assert.deepEqual(ids(tabs[1]), ["d", "b", "e"]); assert.equal(leaf.parent, tabs[1]); assert.equal(tabs[1].currentTab, 1);
  assert.equal(workspace.activeLeaf, leaf); assert.equal(leaf.view.editor.dirty, true);
});

test("moving the last nested tab removes empty ancestors and preserves the main root identity", () => {
  const { workspace, tabs, split } = fixture([["a"], ["b"]]), root = workspace.rootSplit, outer = split(root), inner = split(outer);
  root.children.splice(0, 1, outer); outer.children.push(inner); inner.children.push(tabs[0]); tabs[0].parent = inner;
  workspace.moveLeaf(tabs[0].children[0], tabs[1], 1);
  assert.equal(workspace.rootSplit, root); assert.deepEqual(root.children, [tabs[1]]); assert.equal(tabs[1].parent, root);
  assert.deepEqual(ids(tabs[1]), ["b", "a"]); assert.equal(workspace.leaves().length, 2);
});

test("adjacent insertion gaps are genuine no-ops with no layout write or activation", () => {
  const { workspace, tabs, events } = fixture(), leaf = tabs[0].children[1], active = workspace.activeLeaf;
  for (const index of [1, 2]) assert.equal(workspace.moveLeaf(leaf, tabs[0], index), false);
  assert.deepEqual(ids(tabs[0]), ["a", "b", "c"]); assert.equal(workspace.activeLeaf, active); assert.deepEqual(events, []);
});

test("invalid insertion positions and detached/foreign tabs reject, while sidebar tabs move like any live tab without changing the live tree", () => {
  const { workspace, tabs, events } = fixture(), before = tabs.map(ids), other = fixture();
  for (const index of [-1, 0.5, 4, NaN]) assert.throws(() => workspace.moveLeaf(tabs[0].children[0], tabs[0], index), /live tab/);
  assert.throws(() => workspace.moveLeaf(tabs[0].children[0], other.tabs[0], 0), /live tab/);
  workspace.leftSplit.children.push(tabs[1]); workspace.rootSplit.children.pop(); tabs[1].parent = workspace.leftSplit;
  assert.equal(workspace.moveLeaf(tabs[1].children[0], tabs[0], 0), true);
  assert.throws(() => workspace.moveLeaf(tabs[0].children[0], Object.assign(Object.create(WorkspaceTabs.prototype), { workspace, parent: workspace.rootSplit, children: [] }), 0), /live tab/);
  assert.equal(events.at(-1), "layout-change");
});

test("vault/layout/file/view transitions and pending leaf operations refuse tab movement", () => {
  for (const state of ["restoring", "changingLayout", "changingFiles", "changingViews", "tasks", "changingVault", "root"]) {
    const { workspace, tabs, events } = fixture();
    if (state === "tasks") workspace.tasks.add(Promise.resolve());
    else if (state === "changingVault") workspace.app.changingVault = true;
    else if (state === "root") workspace.app.vault.rootPath = null;
    else workspace[state] = state === "changingViews" ? 1 : true;
    assert.equal(workspace.canMoveLeaf(tabs[0].children[0], tabs[1], 0), false, state);
    assert.throws(() => workspace.moveLeaf(tabs[0].children[0], tabs[1], 0), /live tab/);
    assert.deepEqual(ids(tabs[0]), ["a", "b", "c"]); assert.deepEqual(events, []);
  }
});

test("keyboard/menu destinations respect pane and tab boundaries and remain available in a read-only vault", () => {
  const { workspace, tabs } = fixture(); workspace.app.vault.readOnly = true;
  const first = tabs[0].children[0], last = tabs[0].children.at(-1);
  assert.equal(workspace.tabDestination(first, -1), null); assert.equal(workspace.tabDestination(last, 1), null);
  assert.equal(workspace.tabDestination(first, -1, true), null);
  assert.deepEqual(workspace.tabDestination(first, 1, true), { parent: tabs[1], index: 2 });
  workspace.moveLeaf(first, tabs[1], 2); assert.deepEqual(ids(tabs[1]), ["d", "e", "a"]);
});

function dockable(options = {}) {
  const result = fixture(options.groups);
  const { workspace, split } = result, created = [];
  workspace.rootSplit.direction = "vertical"; workspace.leftSplit.direction = "horizontal"; workspace.rightSplit.direction = "horizontal";
  const panel = { left: 0, right: 0 };
  workspace.leftSplit.syncPanel = () => { panel.left++; }; workspace.rightSplit.syncPanel = () => { panel.right++; };
  workspace.newGroup = parent => { const group = Object.assign(Object.create(WorkspaceTabs.prototype), { workspace, parent, children: [], currentTab: 0, render() {}, select() {} }); created.push(group); return group; };
  workspace.newSplit = (parent, direction) => Object.assign(split(parent), { direction });
  workspace.newEmptyLeaf = group => Object.assign(Object.create(WorkspaceLeaf.prototype), { workspace, parent: group, id: "empty", history: [], historyIndex: -1, view: { empty: true } });
  return { ...result, created, panel };
}

test("edge zones choose the nearest pane edge or the centre and preview the occupied half", () => {
  const rect = { left: 100, top: 50, width: 400, height: 200 };
  assert.equal(dockZone(rect, 110, 150), "left"); assert.equal(dockZone(rect, 490, 150), "right");
  assert.equal(dockZone(rect, 300, 55), "top"); assert.equal(dockZone(rect, 300, 245), "bottom");
  assert.equal(dockZone(rect, 300, 150), "center"); assert.equal(dockZone(rect, 99, 150), null);
  assert.equal(dockZone(rect, NaN, 150), null); assert.equal(dockZone({ ...rect, width: 0 }, 100, 100), null);
  assert.deepEqual(dockPreview(rect, "right"), { left: 300, top: 50, width: 200, height: 200 });
  assert.deepEqual(dockPreview(rect, "top"), { left: 100, top: 50, width: 400, height: 100 });
});

test("docking to a pane edge creates a proportional split around the same live leaf", () => {
  const { workspace, tabs, events } = dockable(), leaf = tabs[0].children[1], view = leaf.view, history = leaf.history;
  tabs[0].dimension = 60; tabs[1].dimension = 40;
  assert.equal(workspace.dockLeaf(leaf, tabs[0], "right"), true);
  const root = workspace.rootSplit, created = root.children[1];
  assert.deepEqual(root.children, [tabs[0], created, tabs[1]]);
  assert.deepEqual(ids(tabs[0]), ["a", "c"]); assert.deepEqual(ids(created), ["b"]);
  assert.equal(leaf.parent, created); assert.equal(leaf.view, view); assert.equal(leaf.history, history); assert.equal(leaf.pinned, true); assert.equal(leaf.view.editor.dirty, true);
  assert.deepEqual([tabs[0].dimension, created.dimension, tabs[1].dimension], [30, 30, 40]);
  assert.equal(workspace.activeLeaf, leaf); assert.ok(events.includes("layout-change"));
  workspace.dockLeaf(tabs[1].children[0], created, "left");
  assert.deepEqual(root.children.map(group => ids(group)), [["a", "c"], ["d"], ["b"], ["e"]]);
});

test("docking above or below nests a perpendicular split and compaction restores it when the pane closes", () => {
  const { workspace, tabs } = dockable(), root = workspace.rootSplit;
  workspace.dockLeaf(tabs[0].children[2], tabs[0], "bottom");
  const nested = root.children[0];
  assert.equal(nested.direction, "horizontal"); assert.equal(nested.parent, root);
  assert.deepEqual(nested.children.map(ids), [["a", "b"], ["c"]]); assert.equal(tabs[0].parent, nested);
  workspace.moveLeaf(nested.children[1].children[0], tabs[0], 0);
  assert.deepEqual(root.children, [tabs[0], tabs[1]]); assert.equal(tabs[0].parent, root); assert.deepEqual(ids(tabs[0]), ["c", "a", "b"]);
});

test("docking the only tab of another pane removes the emptied source and wrappers", () => {
  const { workspace, tabs } = dockable({ groups: [["a", "b"], ["c"]] }), root = workspace.rootSplit;
  workspace.dockLeaf(tabs[1].children[0], tabs[0], "left");
  assert.equal(root.children.length, 2); assert.ok(!root.children.includes(tabs[1]));
  assert.deepEqual(root.children.map(ids), [["c"], ["a", "b"]]);
  assert.equal(workspace.leaves().length, 3);
});

test("a pane cannot dock its only tab to itself, and docking rejects sidebar targets, bad edges and busy workspaces", () => {
  const { workspace, tabs, events } = dockable({ groups: [["a"], ["b", "c"]] });
  assert.equal(workspace.canDockLeaf(tabs[0].children[0], tabs[0], "left"), false);
  assert.throws(() => workspace.dockLeaf(tabs[0].children[0], tabs[0], "left"), /Dock a live tab/);
  assert.equal(workspace.canDockLeaf(tabs[1].children[0], tabs[1], "center"), false);
  const side = Object.assign(Object.create(WorkspaceTabs.prototype), { workspace, parent: workspace.leftSplit, children: [] });
  workspace.leftSplit.children.push(side);
  assert.equal(workspace.canDockLeaf(tabs[1].children[0], side, "left"), false);
  for (const state of ["restoring", "changingLayout", "changingFiles", "changingViews"]) {
    workspace[state] = state === "changingViews" ? 1 : true;
    assert.equal(workspace.canDockLeaf(tabs[1].children[0], tabs[0], "left"), false, state);
    workspace[state] = state === "changingViews" ? 0 : false;
  }
  workspace.tasks.add(Promise.resolve());
  assert.equal(workspace.canDockLeaf(tabs[1].children[0], tabs[0], "left"), false);
  assert.deepEqual(workspace.rootSplit.children, tabs); assert.deepEqual(events, []);
});

test("a failed dock restores the exact live tree, selection and activation", async () => {
  const { workspace, tabs, events } = dockable(), leaf = tabs[0].children[1], active = workspace.activeLeaf, before = tabs.map(ids);
  tabs[0].currentTab = 1; tabs[0].dimension = 70;
  let renders = 0; workspace.render = () => { if (renders++ === 0) throw new Error("render veto"); };
  assert.throws(() => workspace.dockLeaf(leaf, tabs[0], "right"), /render veto/);
  assert.deepEqual(workspace.rootSplit.children, tabs); assert.deepEqual(tabs.map(ids), before);
  assert.equal(leaf.parent, tabs[0]); assert.equal(tabs[0].currentTab, 1); assert.equal(tabs[0].dimension, 70);
  assert.equal(workspace.activeLeaf, active); assert.ok(!events.includes("layout-change"));
  assert.equal(renders, 2);
});

test("moving a tab to a sidebar creates its group on use, keeps the live leaf and expands through activation", () => {
  const { workspace, tabs, created, panel } = dockable(), leaf = tabs[1].children[0], view = leaf.view;
  assert.equal(workspace.rootDestination(leaf, "left"), "create"); assert.equal(workspace.rootDestination(leaf, "main"), null);
  workspace.moveLeafToRoot(leaf, "left");
  const group = workspace.leftSplit.children[0];
  assert.deepEqual(created, [group]); assert.equal(panel.left, 1); assert.deepEqual(ids(group), ["d"]); assert.equal(leaf.parent, group); assert.equal(leaf.view, view);
  assert.equal(workspace.activeLeaf, leaf); assert.deepEqual(ids(tabs[1]), ["e"]);
  assert.deepEqual(workspace.rootDestination(leaf, "left"), null); assert.equal(workspace.rootDestination(tabs[0].children[0], "left"), group);
  workspace.moveLeafToRoot(tabs[0].children[0], "left"); assert.deepEqual(ids(group), ["d", "a"]); assert.equal(created.length, 1);
});

test("emptying the only main pane keeps a fresh empty leaf, while emptying a sidebar group or other main pane removes it", () => {
  const { workspace, tabs } = dockable({ groups: [["a"]] }), leaf = tabs[0].children[0];
  workspace.moveLeafToRoot(leaf, "right");
  assert.deepEqual(workspace.rootSplit.children, [tabs[0]]); assert.deepEqual(ids(tabs[0]), ["empty"]);
  assert.deepEqual(ids(workspace.rightSplit.children[0]), ["a"]);
  workspace.moveLeafToRoot(leaf, "main");
  assert.deepEqual(workspace.rightSplit.children, []); assert.deepEqual(ids(tabs[0]), ["empty", "a"]); assert.equal(workspace.activeLeaf, leaf);
  const two = dockable();
  two.workspace.moveLeafToRoot(two.tabs[1].children[0], "left"); two.workspace.moveLeafToRoot(two.tabs[1].children[0], "right");
  assert.deepEqual(two.workspace.rootSplit.children, [two.tabs[0]]); assert.equal(two.tabs[0].dimension, undefined);
});

test("sidebar tabs reorder, move between panes and return to the most recent main pane", () => {
  const { workspace, tabs } = dockable({ groups: [["a", "b"], ["c"]] });
  workspace.recentLeaves.push(tabs[1].children[0]);
  workspace.moveLeafToRoot(tabs[0].children[0], "left"); workspace.moveLeafToRoot(tabs[0].children[0], "left");
  const group = workspace.leftSplit.children[0], [a, b] = group.children;
  assert.deepEqual(ids(group), ["a", "b"]); assert.deepEqual(workspace.rootSplit.children, [tabs[1]]);
  workspace.moveLeaf(b, group, 0); assert.deepEqual(ids(group), ["b", "a"]);
  workspace.moveLeaf(a, tabs[1], 0); assert.deepEqual(ids(tabs[1]), ["a", "c"]); assert.deepEqual(ids(group), ["b"]);
  workspace.moveLeafToRoot(b, "main"); assert.deepEqual(workspace.leftSplit.children, []); assert.deepEqual(ids(tabs[1]), ["a", "c", "b"]);
  assert.equal(b.pinned, true); assert.equal(b.view.editor.dirty, true);
});

test("keyboard destinations stay inside a sidebar and menu actions mirror drag availability", () => {
  const { workspace, tabs } = dockable({ groups: [["a", "b"], ["c"]] }), [b] = [tabs[0].children[1]];
  const state = leaf => Object.fromEntries(dockActions.map(action => [action.id, canRunDockAction(workspace, leaf, action)]));
  assert.deepEqual(state(b), { "to-left-sidebar": true, "to-right-sidebar": true, "to-main": false, "dock-left": true, "dock-right": true, "dock-top": true, "dock-bottom": true });
  assert.equal(state(tabs[1].children[0])["dock-left"], false);
  runDockAction(workspace, b, dockActions.find(action => action.id === "to-left-sidebar"));
  assert.equal(state(b)["to-main"], true); assert.equal(state(b)["dock-left"], false);
  assert.equal(workspace.tabDestination(b, 1, true), null);
  workspace.moveLeafToRoot(tabs[0].children[0], "left");
  assert.deepEqual(workspace.tabDestination(workspace.leftSplit.children[0].children[0], 1), { parent: workspace.leftSplit.children[0], index: 2 });
});

function closeOpenGate() {
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  return { promise, release };
}

function closeOpenFixture({ available = true, pinned = false } = {}) {
  const { workspace, tabs } = fixture([["closing", "destination"]]);
  const vault = new Vault(async () => {}, undefined, () => undefined);
  vault.setSnapshot({ root: "test-vault", name: "Test", files: ["Closing.md", "Destination.md", "Target.md"].map(path => ({ path, name: path, basename: path.slice(0, -3), extension: "md", stat: { ctime: 1, mtime: 1, size: 0 } })) });
  workspace.app.vault = vault;
  workspace.app.notifyEditor = async () => {};
  workspace.app.pluginsChanged = async () => {};
  workspace.notifyActiveFile = () => {};
  workspace.fileViewTypes = new Set(["close-open-test"]);
  workspace.extensions = new Map();
  workspace.viewTypeForExtension = () => "close-open-test";
  const make = (leaf, file) => {
    Object.assign(leaf, { app: workspace.app, pending: Promise.resolve(), running: 0, pinned: false, history: [], historyIndex: -1, updateHeader() {} });
    const view = Object.assign(Object.create(FileView.prototype), {
      leaf, app: workspace.app, file, _loaded: true, navigation: true,
      getViewType: () => "close-open-test", canAcceptExtension: () => true,
      getState: () => view.file ? { file: view.file.path } : {}, getEphemeralState: () => ({}), setEphemeralState() {},
      setState: async (data, result) => { view.file = vault.getFileByPath(data.file); result.history = true; },
      closeView: async () => { view._loaded = false; view.file = null; }, cancelPreparedClose() {}, focus() {},
    });
    leaf.view = view;
    return leaf;
  };
  const [closing, destination] = tabs[0].children;
  make(closing, vault.getFileByPath("Closing.md")); make(destination, vault.getFileByPath("Destination.md"));
  destination.pinned = pinned;
  destination.view.navigation = available;
  const created = [];
  workspace.createTab = (parent = (workspace.getMostRecentLeaf() ?? workspace.activeLeaf).parent) => {
    const leaf = make(Object.assign(Object.create(WorkspaceLeaf.prototype), { workspace, parent, id: "created-" + created.length }), null);
    parent.children.push(leaf); created.push(leaf); return leaf;
  };
  workspace.recentLeaves.push(destination, closing); workspace.activeLeaf = closing;
  const hold = closeOpenGate(), entered = closeOpenGate();
  closing.view.closeView = async () => { entered.release(); await hold.promise; closing.view._loaded = false; closing.view.file = null; };
  return { workspace, tabs, vault, closing, destination, target: vault.getFileByPath("Target.md"), created, hold, entered };
}

async function closeOpenDuringHeldClose(options) {
  const f = closeOpenFixture(options), { workspace, closing, target, hold, entered } = f;
  const closingOperation = workspace.closeLeaf(closing);
  await entered.promise;
  assert.equal(workspace.leaves().includes(closing), true);
  assert.equal(workspace.getMostRecentLeaf(), closing, "public recency remains unchanged while close is pending");
  const selected = workspace.getLeaf(false);
  const opening = selected.openFile(target).then(() => ({ status: "fulfilled" }), error => ({ status: "rejected", error }));
  // A different leaf can complete independently while the original close is
  // held. The old implementation selects the closing leaf and queues here.
  if (selected !== closing) { await opening; }
  const stale = closing.openFile(target, { active: false }).then(() => ({ status: "fulfilled" }), error => ({ status: "rejected", error }));
  hold.release();
  await closingOperation;
  const [opened, direct] = await Promise.all([opening, stale]);
  assert.equal(direct.status, "rejected"); assert.match(direct.error.message, /outside this workspace/);
  assert.equal(opened.status, "fulfilled", opened.error?.stack);
  assert.notEqual(selected, closing);
  assert.equal(workspace.leaves().includes(closing), false);
  assert.equal(selected.view.file, target);
  assert.equal(workspace.activeLeaf, selected);
  await assert.rejects(selected.openFile({ ...target, vault: {} }), /current vault/);
  return { ...f, selected };
}

test("generic open during a held close fulfills on a live destination while direct stale leaf.openFile still rejects", async () => {
  const { selected, destination, created } = await closeOpenDuringHeldClose();
  assert.equal(selected, destination); assert.deepEqual(created, []);
});

test("held-close generic open creates an unpinned destination in the same live group without reusing a pinned tab", async () => {
  const { selected, destination, created, tabs } = await closeOpenDuringHeldClose({ pinned: true });
  assert.equal(created.length, 1); assert.equal(selected, created[0]); assert.equal(selected.parent, tabs[0]);
  assert.equal(selected.pinned, false); assert.equal(destination.pinned, true); assert.equal(destination.view.file.path, "Destination.md");
});

test("generic navigation excludes a closing leaf from the older unpinned fallback without changing explicit tab destinations", async () => {
  const f = closeOpenFixture(), { workspace, closing, destination, hold, entered, target, created, tabs } = f;
  destination.pinned = true; workspace.activeLeaf = destination; workspace.recentLeaves.splice(0, workspace.recentLeaves.length, closing, destination);
  const closingOperation = workspace.closeLeaf(closing); await entered.promise;
  let selected, outcome;
  try {
    selected = workspace.getLeaf(false);
    const opening = selected.openFile(target).then(() => ({ status: "fulfilled" }), error => ({ status: "rejected", error }));
    if (selected !== closing) { await opening; }
    hold.release(); await closingOperation; outcome = await opening;
    assert.equal(outcome.status, "fulfilled", outcome.error?.stack); assert.notEqual(selected, closing); assert.equal(selected.parent, tabs[0]);
    assert.equal(destination.pinned, true); assert.equal(destination.view.file.path, "Destination.md");
    const tab = workspace.getLeaf("tab"); assert.equal(tab, created.at(-1)); assert.equal(tab.parent, tabs[0]);
  } finally { hold.release(); await closingOperation; }
});

test("duplicate failed close requests keep the leaf excluded until both queued requests settle, then permit normal reuse", async () => {
  const { workspace, closing, destination } = closeOpenFixture();
  const first = closeOpenGate(), second = closeOpenGate(), firstEntered = closeOpenGate(), secondEntered = closeOpenGate();
  const errors = [new Error("first close failed"), new Error("second close failed")]; let attempts = 0, cancelled = 0;
  closing.view.closeView = async () => { const at = attempts++; (at ? secondEntered : firstEntered).release(); await (at ? second : first).promise; throw errors[at]; };
  closing.view.cancelPreparedClose = () => { cancelled++; };
  const one = workspace.closeLeaf(closing).then(() => null, error => error), two = workspace.closeLeaf(closing).then(() => null, error => error);
  try {
    await firstEntered.promise;
    assert.equal(workspace.getLeaf(false), destination);
    first.release(); assert.equal(await one, errors[0]); await secondEntered.promise;
    assert.equal(workspace.getLeaf(false), destination, "the earlier finally must not unmark a later queued close");
    second.release(); assert.equal(await two, errors[1]);
    assert.equal(workspace.getLeaf(false), closing, "failed closes restore generic selection eligibility");
    assert.equal(closing.view.file.path, "Closing.md"); assert.equal(closing.view._loaded, true);
    assert.equal(attempts, 2); assert.equal(cancelled, 2);
  } finally { first.release(); second.release(); await Promise.all([one, two]); }
});
