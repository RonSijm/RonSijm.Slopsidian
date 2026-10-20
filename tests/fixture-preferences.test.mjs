import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { captureFixturePreferences } from "../tools/fixture-preferences.mjs";

function fixture(entries = []) {
  const vaultRoot = {}, files = new Map(), vault = { rootPath: "fixture-root", adapter: {}, getRoot: () => vaultRoot, getAbstractFileByPath: path => files.get(path) ?? null };
  const options = new Map(entries), sidebar = { preferred: { left: "file-explorer", right: "outline" } }, workspace = { viewOptions: options, isChangingFiles: false, isChangingLayout: false, changed: 0, layoutChanged() { this.changed++; } };
  const app = { vault, workspace, sidebars: sidebar, core: { busy: false }, changingVault: false };
  const capture = settings => captureFixturePreferences(app, { scope: "pure owned fixture", createdFolders: ["UI fixture", "UI fixture/Child"], ...settings });
  return { app, vault, vaultRoot, files, options, sidebar, workspace, capture };
}

test("absent Files preferences may materialize actual defaults plus successfully created folder folds, then restore exact absence", () => {
  const f = fixture(), owner = f.capture(); owner.created(["UI fixture", "UI fixture/Child"]);
  f.options.set("file-explorer-sidebar", { sortOrder: "alphabetical", autoReveal: false, showSearch: false, searchQuery: "", collapsedFolders: ["UI fixture/Child"] });
  assert.equal(owner.validate().status, "passed"); assert.equal(owner.restore().restored, true);
  assert.equal(f.options.has("file-explorer-sidebar"), false); assert.equal(f.options.has("sidebars"), false); assert.equal(f.workspace.changed, 1);
});

test("original opaque keys, exact presence, unknown arrays and original fold spelling survive cleanup", () => {
  const initial = { sortOrder: "alphabeticalReverse", collapsedFolders: ["z", "a"], future: { values: [3, 1, 2], absent: undefined } };
  const f = fixture([["file-explorer-sidebar", initial], ["sidebars", { left: "file-explorer", future: { keep: true } }]]), owner = f.capture();
  owner.created(["UI fixture"]); f.options.set("file-explorer-sidebar", { ...structuredClone(initial), autoReveal: false, showSearch: false, searchQuery: "", collapsedFolders: ["a", "UI fixture", "z"] });
  assert.equal(owner.restore().restored, true); assert.deepEqual(f.options.get("file-explorer-sidebar"), initial);
  assert.deepEqual(f.options.get("sidebars"), { left: "file-explorer", future: { keep: true } });
});

for (const [name, changed] of [
  ["sort", { sortOrder: "byModifiedTime" }], ["search", { searchQuery: "another writer" }], ["search visibility", { showSearch: true }], ["auto reveal", { autoReveal: true }],
  ["opaque value", { future: { values: [1, 3, 2] } }], ["opaque deletion", {}], ["opaque addition", { future: { values: [1, 2, 3] }, other: 1 }],
  ["unrelated folder fold", { collapsedFolders: ["Other folder"] }],
]) {
  test("an unrelated " + name + " change refuses before preference writes", () => {
    const initial = { future: { values: [1, 2, 3] } }, f = fixture([["file-explorer-sidebar", initial]]), owner = f.capture(); owner.created(["UI fixture"]);
    const value = name === "opaque deletion" ? changed : { ...initial, ...changed }; f.options.set("file-explorer-sidebar", structuredClone(value));
    assert.throws(() => owner.restore(), /Unrelated Files/); assert.deepEqual(f.options.get("file-explorer-sidebar"), value); assert.equal(f.workspace.changed, 0);
  });
}

for (const [name, change] of [
  ["Sidebar entry presence", f => f.options.set("sidebars", {})], ["Sidebar opaque key", f => f.options.set("sidebars", { opaque: 1 })],
  ["Sidebar selected view", f => { f.sidebar.preferred.left = "global-search"; }], ["Sidebar preferred opaque key", f => { f.sidebar.preferred.other = "keep"; }],
]) {
  test(name + " changes are never masked by layout projection", () => {
    const f = fixture(), owner = f.capture(); change(f);
    assert.throws(() => owner.project({ views: Object.fromEntries(f.options) }), /Unrelated Sidebar/); assert.equal(f.workspace.changed, 0);
  });
}

for (const [name, change] of [
  ["workspace", f => { f.app.workspace = { ...f.workspace }; }], ["vault", f => { f.app.vault = { ...f.vault }; }], ["root", f => { f.vault.rootPath = "other"; }],
  ["vault root", f => { f.vault.getRoot = () => ({}); }], ["adapter", f => { f.vault.adapter = {}; }], ["options Map", f => { f.workspace.viewOptions = new Map(); }],
  ["Sidebar owner", f => { f.app.sidebars = { preferred: { ...f.sidebar.preferred } }; }], ["vault transition", f => { f.app.changingVault = true; }],
  ["file mutation", f => { f.workspace.isChangingFiles = true; }], ["layout mutation", f => { f.workspace.isChangingLayout = true; }], ["core mutation", f => { f.app.core.busy = true; }],
]) {
  test("changed " + name + " ownership refuses before cleanup", () => {
    const f = fixture(), owner = f.capture(); change(f); assert.throws(() => owner.restore(), /owner changed/); assert.equal(f.workspace.changed, 0);
  });
}

test("declaration alone never permits a folder preference; only actual successful creation receipts do", () => {
  const f = fixture(), owner = f.capture(); f.options.set("file-explorer-sidebar", { collapsedFolders: ["UI fixture"] });
  assert.throws(() => owner.validate(), /Unrelated Files/); owner.created(["UI fixture"]); assert.equal(owner.validate().status, "passed");
  assert.throws(() => owner.created(["UI fixture"]), /once/); assert.throws(() => owner.created(["Other"]), /declared/);
});

test("an original retained fold or existing vault folder cannot be claimed by a fixture", () => {
  const f = fixture([["file-explorer-sidebar", { collapsedFolders: ["UI fixture"] }]]); assert.throws(() => f.capture(), /retained fold/);
  const g = fixture(); g.files.set("UI fixture", {}); assert.throws(() => g.capture(), /already exists/);
});

test("projection removes only the verified Files defaults/owned fold drift, retaining every unrelated layout field", () => {
  const f = fixture(), owner = f.capture(); owner.created(["UI fixture"]);
  f.options.set("file-explorer-sidebar", { collapsedFolders: ["UI fixture"] });
  const original = { views: { opaque: { ordered: [2, 1] }, "file-explorer-sidebar": f.options.get("file-explorer-sidebar") }, main: { owner: "original" }, future: "retained" };
  const projected = owner.project(original); assert.deepEqual(projected.layout, { views: { opaque: { ordered: [2, 1] } }, main: { owner: "original" }, future: "retained" });
  assert.equal(original.views["file-explorer-sidebar"].collapsedFolders[0], "UI fixture"); assert.equal(f.workspace.changed, 0);
});

test("explicit undefined entry presence, lifecycle retirement and one-use restoration remain exact", () => {
  const f = fixture([["file-explorer-sidebar", undefined]]), owner = f.capture(); owner.restore();
  assert.equal(f.options.has("file-explorer-sidebar"), true); assert.equal(f.options.get("file-explorer-sidebar"), undefined); assert.throws(() => owner.restore(), /already restored/);
  const g = fixture(), retired = g.capture(); retired.dispose(); assert.throws(() => retired.restore(), /owner changed/); assert.equal(g.workspace.changed, 0);
});

test("the exact renderer-serialized factory retains its guards without module closures", () => {
  const f = fixture(), factory = new vm.Script("(" + captureFixturePreferences.toString() + ")").runInThisContext();
  const owner = factory(f.app, { scope: "serialized", createdFolders: ["UI fixture"] }); owner.created(["UI fixture"]);
  f.options.set("file-explorer-sidebar", { collapsedFolders: ["UI fixture"] }); assert.equal(owner.validate().status, "passed");
  f.options.get("file-explorer-sidebar").searchQuery = "unrelated"; assert.throws(() => owner.restore(), /Unrelated Files/); assert.equal(f.workspace.changed, 0);
});
