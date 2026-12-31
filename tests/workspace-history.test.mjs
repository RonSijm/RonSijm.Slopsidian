import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { root } from "./host.mjs";

let directory, Workspace, FileView, history;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime", "workspace-history-tests-"));
  const output = join(directory, "history.cjs");
  await build({ stdin: { contents: 'export { Workspace } from "./client/workspace"; export {FileView} from "./client/views"; export * as history from "./client/workspace-history";', resolveDir: root }, outfile: output, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  ({ Workspace, FileView, history } = createRequire(import.meta.url)(output));
});
after(async () => {
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/workspace-history-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

const note = (file, eState) => ({ type: "markdown", state: { file, mode: "source" }, ...(eState ? { eState } : {}) });

test("recording seeds the outgoing location, truncates forward entries, de-duplicates and caps the list", () => {
  const list = [];
  let index = history.recordNavigation(list, -1, { type: "markdown", state: { file: "a.md" }, eState: { scroll: 9 } }, { type: "markdown", state: { file: "b.md" } });
  assert.deepEqual(list.map(entry => entry.state.file), ["a.md", "b.md"]); assert.equal(index, 1); assert.equal(list[0].eState.scroll, 9);
  index = history.recordNavigation(list, 1, note("b.md", { scroll: 4 }), note("b.md"));
  assert.equal(list.length, 2); assert.equal(list[1].eState.scroll, 4);
  index = history.recordNavigation(list, 0, note("a.md"), note("c.md"));
  assert.deepEqual(list.map(entry => entry.state.file), ["a.md", "c.md"]); assert.equal(index, 1);
  const empty = []; assert.equal(history.recordNavigation(empty, -1, { type: "empty", state: {} }, note("x.md")), 0); assert.equal(empty.length, 1);
  const big = [];
  for (let i = 0; i < history.HISTORY_LIMIT + 10; i++) { index = history.recordNavigation(big, big.length - 1, note("n" + Math.max(0, i - 1) + ".md"), note("n" + i + ".md")); }
  assert.equal(big.length, history.HISTORY_LIMIT); assert.equal(index, history.HISTORY_LIMIT - 1); assert.equal(big.at(-1).state.file, "n" + (history.HISTORY_LIMIT + 9) + ".md");
});

test("stepping skips and reports unavailable entries and prunes with a coherent remapped index", () => {
  const list = [note("a.md"), note("gone.md"), note("also-gone.md"), note("d.md")];
  const step = history.stepHistory(list, 3, -1, entry => !entry.state.file.includes("gone"));
  assert.deepEqual(step, { target: 0, dropped: [2, 1] });
  const [index, target] = history.pruneEntries(list, step.dropped, 3, step.target);
  assert.deepEqual([index, target], [1, 0]); assert.deepEqual(list.map(entry => entry.state.file), ["a.md", "d.md"]);
  assert.equal(history.stepHistory(list, 0, -1, () => true).target, -1);
  assert.deepEqual(history.stepHistory([note("a.md"), note("gone.md")], 0, 1, () => false), { target: -1, dropped: [1] });
});

test("locations round-trip, clamp to the live document and reject malformed values", () => {
  const state = history.locationState([{ anchor: { line: 1, ch: 2 }, head: { line: 3, ch: 4 } }, { anchor: { line: 0, ch: 0 }, head: { line: 0, ch: 1 } }], 1, 123.4);
  assert.deepEqual(state.cursor, { from: { line: 0, ch: 0 }, to: { line: 0, ch: 1 } }); assert.equal(state.scroll, 123);
  const lengths = [3, 5, 2];
  const read = history.readLocation(state, 3, line => lengths[line]);
  assert.equal(read.main, 1); assert.deepEqual(read.selections[0], { anchor: { line: 1, ch: 2 }, head: { line: 2, ch: 2 } });
  assert.equal(history.readLocation({ selections: [{ anchor: { line: "x" } }] }, 3, () => 1), null);
  assert.equal(history.readLocation({ scroll: -5 }, 3, () => 1), null);
  assert.deepEqual(history.readLocation({ cursor: { from: { line: 9, ch: 9 }, to: { line: 9, ch: 9 } } }, 2, () => 4).selections[0].head, { line: 1, ch: 4 });
  assert.equal(history.readLocation(state, 0, () => 0), null);
});

test("saved histories keep unknown keys, ignore malformed leaves and never carry control characters in view types", () => {
  const raw = { version: 1, future: { kept: true }, leaves: {
    a: { index: 1, keep: "leaf", entries: [note("a.md"), { ...note("b.md", { scroll: 3 }), extra: 5 }] },
    bad: { index: 4, entries: [note("a.md")] }, worse: { index: 0, entries: [{ type: "bad\u0001" }] }, nothing: "x",
  } };
  const parsed = history.parseHistory(raw);
  assert.deepEqual([...parsed.leaves.keys()], ["a"]); assert.equal(parsed.leaves.get("a").entries[1].extra, 5);
  const out = history.serializeHistory([{ id: "a", history: parsed.leaves.get("a").entries, historyIndex: 1 }, { id: "unused", history: [], historyIndex: -1 }], parsed);
  assert.deepEqual(out.future, { kept: true }); assert.equal(out.leaves.a.keep, "leaf"); assert.equal(out.leaves.a.entries[1].extra, 5); assert.equal(out.leaves.unused, undefined);
  assert.deepEqual(history.parseHistory(null).leaves.size, 0);
});

test("actual view presentation survives refresh and persistence with independent unknown data", () => {
  const view = { getDisplayText: () => 'Search: title:"Café"', getIcon: () => "search" }, diagnostics = [];
  const entry = history.captureEntry("search", { query: "Café" }, { scroll: 9 }, message => diagnostics.push(message), history.capturePresentation(view));
  assert.equal(entry.title, view.getDisplayText()); assert.equal(entry.icon, "search");
  const refreshed = history.refreshEntry({ ...entry, future: { keep: [1, false] }, title: "Older search", icon: "file" }, entry);
  const saved = history.serializeHistory([{ id: "custom", history: [refreshed], historyIndex: 0 }], history.parseHistory(null));
  const parsed = history.parseHistory(JSON.parse(JSON.stringify(saved))).leaves.get("custom").entries[0];
  assert.deepEqual(parsed, refreshed); assert.deepEqual(parsed.future, { keep: [1, false] }); assert.deepEqual(diagnostics, []);
  assert.equal(history.refreshEntry(refreshed, history.captureEntry("search", { query: "updated" })).title, entry.title);
});

test("presentation limits do not discard navigation state or execute a destination view", () => {
  const warnings = [], entry = history.captureEntry("custom", { literal: "keep" }, undefined, message => warnings.push(message), { title: "λ".repeat(5000), icon: "x".repeat(300) });
  assert.equal(entry.title.length, 4096); assert.equal(entry.icon.length, 256); assert.equal(warnings.length, 2); assert.deepEqual(entry.state, { literal: "keep" });
  assert.deepEqual(history.captureEntry("custom", {}, undefined, undefined, { title: "bad\u0000title", icon: "bad\nicon" }), { type: "custom", state: {} });
  assert.deepEqual(history.capturePresentation({ getDisplayText: () => null, getIcon: () => ({}) }), {});
});

function copyFixture() {
  const f = { events: [], created: [], registered: new Map(), files: new Map(), onSave: null, onApply: null, blocked: false };
  for (const path of ["a.md", "b.md", "c.md", "d.md"]) f.files.set(path, { path, basename: path.slice(0, -3) });
  const document = { defaultView: { closed: false } }, vaultRoot = {}, tree = {}, sourceParent = {}, workspace = Object.create(Workspace.prototype);
  const vault = { rootPath: "vault", readOnly: false, adapter: {}, getRoot: () => vaultRoot, getFileByPath: path => f.files.get(path) ?? null }, app = { vault, workspace, core: { busy: false } };
  const view = (type, file = null) => Object.assign(Object.create(file ? FileView.prototype : Object.prototype), {
    file, containerEl: { ownerDocument: document, isConnected: true }, getViewType: () => type,
    getDisplayText: () => file?.basename ?? "New tab", getIcon: () => file ? "file-text" : "file",
    getEphemeralState: () => ({ scroll: 77 }), setEphemeralState: value => f.events.push(["location", structuredClone(value)]), windowMoveRefusal: () => null,
  });
  const leaf = (id, parent, type, path) => {
    const value = { id, workspace, parent, pinned: id === "source", history: [], historyIndex: -1, view: view(type, f.files.get(path)), session: null, isBusy: false,
      getRoot: () => tree, isVisible: () => true, updateHeader() {}, getViewState: () => ({ type: value.view.getViewType(), state: value.view.file ? { file: value.view.file.path, mode: "source" } : {}, pinned: value.pinned }),
      run: operation => Promise.resolve().then(operation),
    };
    f.registered.set(id, value); return value;
  };
  const source = leaf("source", sourceParent, "markdown", "c.md");
  source.history.push(...["a.md", "b.md", "c.md", "d.md"].map((path, index) => ({ ...note(path, { scroll: index + 10 }), title: path.slice(0, -3), icon: "file-text", future: { keep: [index] } })));
  source.historyIndex = 2; source.session = { save: async () => { f.events.push("source-save"); await f.onSave?.(); } };
  const reserve = (mode, parent) => { f.events.push(["reserve", mode]); const created = leaf("new-" + f.created.length, parent, "empty"); f.created.push(created); if (mode === "window") workspace.activeLeaf = created; return created; };
  Object.assign(workspace, { app, changingLayout: false, changingFiles: false, changingViews: 0, restoring: false, paneResize: null, viewCreators: new Map(), extensions: new Map(), fileViewTypes: new Set(["markdown"]),
    stateRequests: new WeakMap(), closingLeaves: new Set(), activeLeaf: source, canUseLeaf: value => !f.blocked && f.registered.get(value.id) === value,
    getLeafById: id => f.registered.get(id), leaves: () => [...f.registered.values()], getGroup: value => value === source ? "linked" : null,
    createTab: parent => reserve("tab", parent), createLeafBySplit: value => { assert.equal(value, source); return reserve("split", {}); }, getLeaf: mode => { assert.equal(mode, "window"); return reserve(mode, {}); },
    setActiveLeaf(value) { workspace.activeLeaf = value; workspace.activationRequest = Symbol(); f.events.push(["activate", value.id]); },
    async applyLeafState(value, state, _unavailable, record) { assert.equal(record, false); if (f.applyError) throw f.applyError; f.events.push(["apply", value.id, state.type, state.state.file]); value.view = view(state.type, f.files.get(state.state.file)); await f.onApply?.(value); },
    requestSaveLayout: async () => { f.events.push("layout-save"); }, closeLeaf: async value => { f.events.push(["close", value.id]); f.registered.delete(value.id); },
  });
  return Object.assign(f, { app, workspace, vault, source, document, tree, sourceParent, view });
}

test("modified history destinations copy both branches and location without mutating pinned linked sources", async () => {
  for (const mode of ["tab", "split", "window"]) {
    const f = copyFixture(), original = JSON.stringify(f.source.history), references = [...f.source.history], view = f.source.view;
    await f.workspace.navigateToHistory(f.source, 0, () => true, mode);
    const created = f.created[0]; assert.equal(created.historyIndex, 0); assert.equal(created.history.length, 4); assert.equal(created.pinned, false);
    assert.equal(created.view.file, f.files.get("a.md")); assert.deepEqual(f.events.find(event => Array.isArray(event) && event[0] === "location"), ["location", { scroll: 10 }]);
    assert.deepEqual(created.history[2].eState, { scroll: 77 }); assert.equal(created.history[2].title, "c");
    created.history[0].future.keep.push("independent"); created.history[1].state.mode = "preview";
    assert.equal(JSON.stringify(f.source.history), original); assert.ok(f.source.history.every((entry, index) => entry === references[index])); assert.equal(f.source.historyIndex, 2); assert.equal(f.source.view, view); assert.equal(f.source.pinned, true); assert.equal(f.workspace.getGroup(f.source), "linked");
    if (mode === "tab") assert.equal(created.parent, f.sourceParent);
    assert.equal(f.events.filter(event => Array.isArray(event) && event[0] === "apply").length, 1);
  }
});

test("modified buttons select the nearest available target without pruning the source branch", async () => {
  for (const direction of [-1, 1]) {
    const f = copyFixture(); if (direction === -1) f.files.delete("b.md"); const before = JSON.stringify(f.source.history);
    await f.workspace.navigate(f.source, direction, "tab", () => true);
    assert.equal(f.created[0].view.file.path, direction === -1 ? "a.md" : "d.md"); assert.equal(JSON.stringify(f.source.history), before); assert.equal(f.source.historyIndex, 2);
  }
  const edge = copyFixture(); edge.source.historyIndex = 0; await edge.workspace.navigate(edge.source, -1, "tab"); assert.equal(edge.created.length, 0);
});

test("a modified history window is reserved before awaiting the source queue or save", async () => {
  const f = copyFixture(); let resume; f.source.run = operation => new Promise(resolve => { resume = () => resolve(operation()); });
  const pending = f.workspace.navigateToHistory(f.source, 0, () => true, "window"); assert.equal(f.created.length, 1); assert.deepEqual(f.events[0], ["reserve", "window"]); assert.ok(!f.events.includes("source-save"));
  resume(); await pending; assert.equal(f.created[0].historyIndex, 0);
});

test("foreign or retired workspaces and a retiring window hook refuse before creating any destination", async () => {
  for (const kind of ["foreign", "retired", "hook"]) {
    const f = copyFixture(), original = JSON.stringify(f.source.history);
    if (kind === "foreign") f.source.workspace = { ...f.workspace };
    if (kind === "retired") f.app.workspace = {};
    if (kind === "hook") f.source.view.windowMoveRefusal = () => { f.app.workspace = {}; return null; };
    await assert.rejects(f.workspace.navigateToHistory(f.source, 0, () => true, "window"));
    assert.equal(f.created.length, 0); assert.deepEqual(f.events, []); assert.equal(JSON.stringify(f.source.history), original); assert.equal(f.source.historyIndex, 2);
  }
});

test("stale sources, permissions, history, target identities and providers refuse queued copies", async () => {
  const mutations = [f => f.app.vault = { ...f.vault }, f => f.vault.rootPath = "different", f => f.vault.adapter = {}, f => f.vault.readOnly = true,
    f => f.source.view = { ...f.source.view }, f => f.source.parent = {}, f => f.source.historyIndex--, f => f.source.history[0].eState.scroll++, f => f.files.set("a.md", { path: "a.md" }),
    f => f.workspace.viewCreators.set("markdown", {}), f => f.app.core.busy = true, f => f.blocked = true];
  for (const mutate of mutations) {
    const f = copyFixture(), adapter = f.vault.adapter; f.onSave = () => mutate(f); await assert.rejects(f.workspace.navigateToHistory(f.source, 0, () => true, "tab"));
    assert.equal(f.events.some(event => Array.isArray(event) && event[0] === "apply"), false); assert.ok(!f.events.includes("layout-save"));
    if (f.app.vault === f.vault && f.vault.rootPath === "vault" && f.vault.adapter === adapter) assert.equal(f.registered.has("new-0"), false);
  }
});

test("failed history loads retire only their unchanged clean destination", async () => {
  const failed = copyFixture(); failed.applyError = Error("load refused"); await assert.rejects(failed.workspace.navigateToHistory(failed.source, 0, () => true, "split"), /load refused/); assert.equal(failed.registered.has("new-0"), false);
  for (const state of ["request", "pin", "dirty", "group"]) {
    const f = copyFixture(); f.onApply = created => { if (state === "request") f.workspace.stateRequests.set(created, Symbol()); if (state === "pin") created.pinned = true; if (state === "dirty") { created.session = { dirty: true }; } if (state === "group") f.workspace.getGroup = value => value === f.source ? "linked" : "new-user-group"; };
    await assert.rejects(f.workspace.navigateToHistory(f.source, 0, () => true, "tab")); assert.equal(f.registered.get("new-0"), f.created[0], state); assert.equal(f.source.historyIndex, 2);
  }
});

test("view-provider replacement during load cannot publish a copied history or steal newer activation", async () => {
  const f = copyFixture(); f.source.history[0] = { type: "custom", state: { title: "Target" }, title: "Custom target", icon: "sparkles" }; const provider = { closing: false }; f.workspace.viewCreators.set("custom", provider);
  f.onApply = () => f.workspace.viewCreators.set("custom", { closing: false }); await assert.rejects(f.workspace.navigateToHistory(f.source, 0, () => true, "tab")); assert.equal(f.registered.has("new-0"), false); assert.equal(f.source.historyIndex, 2);
  const newer = copyFixture(); const peer = { id: "user-peer" }; newer.onApply = () => { newer.workspace.activeLeaf = peer; newer.workspace.activationRequest = Symbol(); };
  await newer.workspace.navigateToHistory(newer.source, 0, () => true, "tab"); assert.equal(newer.workspace.activeLeaf, peer); assert.equal(newer.created[0].historyIndex, 0);
});

function fixture(files, entries, index, live) {
  const events = []; const workspace = Object.create(Workspace.prototype);
  let current = live ?? structuredClone(entries[index]);
  const leaf = { id: "leaf", history: entries, historyIndex: index, run: operation => operation(), updateHeader() {}, view: { getEphemeralState: () => ({ scroll: 77 }), setEphemeralState: state => events.push(["eState", state]) },
    getViewState: () => ({ type: current.type, state: structuredClone(current.state), pinned: false }) };
  Object.assign(workspace, { app: { changingVault: false, vault: { rootPath: "vault", getFileByPath: path => files.has(path) ? { path } : null } }, changingLayout: false, changingFiles: false, paneResize: null,
    extensions: new Map(), fileViewTypes: new Set(["markdown"]), savedHistory: { extras: {}, leaves: new Map() }, restoring: false, changingViews: 0,
    leaves: () => [leaf], requestSaveLayout: async () => { events.push("save"); }, track: value => value,
    applyLeafState: async (target, state) => { assert.equal(target, leaf); events.push(["apply", state.state.file]); current = structuredClone(state); } });
  return { workspace, leaf, events, current: () => current };
}

test("Back and Forward capture the outgoing location, restore the target location and persist the new index", async () => {
  const { workspace, leaf, events } = fixture(new Set(["a.md", "b.md"]), [note("a.md", { scroll: 5 }), note("b.md")], 1);
  await workspace.navigate(leaf, -1);
  assert.equal(leaf.historyIndex, 0); assert.deepEqual(leaf.history[1].eState, { scroll: 77 });
  assert.deepEqual(events, [["apply", "a.md"], ["eState", { scroll: 5 }], "save"]);
  assert.equal(workspace.canNavigate(leaf, 1), true); assert.equal(workspace.canNavigate(leaf, -1), false);
});

test("navigation refuses entries for deleted notes without overwriting the remaining history", async () => {
  const { workspace, leaf, events } = fixture(new Set(["a.md", "c.md"]), [note("a.md"), note("gone.md"), note("c.md")], 2);
  await workspace.navigate(leaf, -1);
  assert.deepEqual(leaf.history.map(entry => entry.state.file), ["a.md", "c.md"]); assert.equal(leaf.historyIndex, 0);
  assert.deepEqual(events[0], ["apply", "a.md"]);
  const stuck = fixture(new Set(["b.md"]), [note("gone.md"), note("b.md")], 1);
  await stuck.workspace.navigate(stuck.leaf, -1);
  assert.deepEqual(stuck.leaf.history.map(entry => entry.state.file), ["b.md"]); assert.equal(stuck.leaf.historyIndex, 0);
  assert.equal(stuck.events.some(event => Array.isArray(event)), false);
});

test("navigation is fenced by vault changes and leaves a failed target's history intact", async () => {
  const changing = fixture(new Set(["a.md", "b.md"]), [note("a.md"), note("b.md")], 1);
  changing.workspace.app.changingVault = true;
  await assert.rejects(changing.workspace.navigate(changing.leaf, -1), /changing vaults/);
  const failing = fixture(new Set(["a.md", "b.md"]), [note("a.md"), note("b.md")], 1);
  failing.workspace.applyLeafState = async () => { throw new Error("view failed"); };
  await assert.rejects(failing.workspace.navigate(failing.leaf, -1), /view failed/);
  assert.equal(failing.leaf.historyIndex, 1); assert.equal(failing.leaf.history.length, 2);
});

test("a selected history entry opens once, captures the outgoing location and retains forward entries", async () => {
  const { workspace, leaf, events } = fixture(new Set(["a.md", "b.md", "c.md", "d.md"]), [note("a.md", { scroll: 5 }), note("b.md"), note("c.md"), note("d.md")], 3);
  await workspace.navigateToHistory(leaf, 0, () => true);
  assert.equal(leaf.historyIndex, 0);
  assert.equal(leaf.history.length, 4);
  assert.deepEqual(leaf.history[3].eState, { scroll: 77 });
  assert.deepEqual(events, [["apply", "a.md"], ["eState", { scroll: 5 }], "save"]);
  assert.equal(workspace.canNavigate(leaf, 1), true);
  events.length = 0;
  await workspace.navigateToHistory(leaf, 2, () => true);
  assert.equal(leaf.historyIndex, 2);
  assert.deepEqual(events, [["apply", "c.md"], "save"]);
});

test("history selection refuses stale owners, deleted targets and invalid slots before applying or saving", async () => {
  for (const index of [-1, 0.5, 1, 2, NaN]) {
    const f = fixture(new Set(["a.md", "b.md"]), [note("a.md"), note("b.md")], 1);
    assert.equal(f.workspace.canNavigateToHistory(f.leaf, index), false);
    await assert.rejects(f.workspace.navigateToHistory(f.leaf, index, () => true), /history changed/);
    assert.deepEqual(f.events, []);
  }
  for (const current of [() => false, () => true]) {
    const f = fixture(new Set(current() ? ["b.md"] : ["a.md", "b.md"]), [note("a.md"), note("b.md")], 1);
    await assert.rejects(f.workspace.navigateToHistory(f.leaf, 0, current), /history changed/);
    assert.equal(f.leaf.historyIndex, 1); assert.deepEqual(f.events, []);
  }
});

test("history selection rechecks its owner and exact entry after waiting for the leaf queue", async () => {
  for (const change of [f => f.stillCurrent = false, f => f.leaf.history[0] = note("a.md"), f => f.workspace.app.vault.getFileByPath = () => null]) {
    const f = fixture(new Set(["a.md", "b.md"]), [note("a.md"), note("b.md")], 1);
    f.stillCurrent = true;
    let queued;
    f.leaf.run = operation => { queued = operation; return Promise.resolve().then(() => queued()); };
    const pending = f.workspace.navigateToHistory(f.leaf, 0, () => f.stillCurrent);
    change(f);
    await assert.rejects(pending, /history changed/);
    assert.deepEqual(f.events, []); assert.equal(f.leaf.historyIndex, 1);
  }
});

test("failed direct history navigation leaves its selected and current slots available for retry", async () => {
  const f = fixture(new Set(["a.md", "b.md", "c.md"]), [note("a.md"), note("b.md"), note("c.md")], 2);
  f.workspace.applyLeafState = async () => { throw Error("close/save refused"); };
  await assert.rejects(f.workspace.navigateToHistory(f.leaf, 0, () => true), /close\/save refused/);
  assert.equal(f.leaf.historyIndex, 2); assert.equal(f.leaf.history.length, 3); assert.deepEqual(f.events, []);
});

test("layout serialization refreshes the live location, restores matching records only and keeps saved unknown keys", () => {
  const { workspace, leaf } = fixture(new Set(["a.md", "b.md"]), [note("a.md"), note("b.md", { scroll: 1 })], 1);
  workspace.savedHistory = history.parseHistory({ future: 1, leaves: { leaf: { index: 0, keep: true, entries: [note("a.md")] } } });
  const saved = workspace.serializeHistories();
  assert.equal(saved.future, 1); assert.equal(saved.leaves.leaf.keep, true); assert.deepEqual(saved.leaves.leaf.entries[1].eState, { scroll: 77 });
  const hydrated = fixture(new Set(["a.md", "b.md"]), [], -1, note("b.md"));
  hydrated.workspace.savedHistory = history.parseHistory(saved);
  hydrated.workspace.hydrateHistories();
  assert.equal(hydrated.leaf.historyIndex, 1); assert.equal(hydrated.leaf.history.length, 2);
  assert.deepEqual(hydrated.events, [["eState", { scroll: 77 }]]);
  const mismatched = fixture(new Set(["a.md", "b.md"]), [], -1, note("a.md"));
  mismatched.workspace.savedHistory = history.parseHistory(saved);
  mismatched.workspace.hydrateHistories();
  assert.equal(mismatched.leaf.historyIndex, -1); assert.equal(mismatched.leaf.history.length, 0);
  const deleted = fixture(new Set(["b.md"]), [], -1, note("b.md"));
  deleted.workspace.savedHistory = history.parseHistory(saved);
  deleted.workspace.hydrateHistories();
  assert.deepEqual(deleted.leaf.history.map(entry => entry.state.file), ["b.md"]); assert.equal(deleted.leaf.historyIndex, 0);
});

test("a 64-selection location far into a document is retained whole and oversized ones shrink instead of vanishing", () => {
  const ranges = Array.from({ length: 70 }, (_, i) => ({ anchor: { line: 100000 + i, ch: 3 }, head: { line: 100000 + i, ch: 9 } }));
  const state = history.locationState(ranges, 63, 1234);
  assert.equal(state.selections.length, 64);
  const issues = [];
  const kept = history.captureEntry("markdown", { file: "a.md" }, state, message => issues.push(message));
  assert.deepEqual(kept.eState, state); assert.deepEqual(issues, []);
  const huge = { ...state, selections: state.selections.map(range => ({ anchor: { ...range.anchor, extra: "x".repeat(300) }, head: range.head })) };
  const reduced = history.captureEntry("markdown", { file: "a.md" }, huge, message => issues.push(message));
  assert.ok(reduced.eState && reduced.eState.scroll === 1234 && reduced.eState.selections.length >= 1 && reduced.eState.selections.length < 64);
  assert.equal(reduced.eState.main, 0); assert.equal(issues.length, 1);
});

test("refreshing an entry keeps unknown entry, state and location keys while replacing the owned fields", () => {
  const list = [{ type: "markdown", futureEntry: { keep: 1 }, state: { file: "a.md", mode: "source", futureState: [1] }, eState: { scroll: 1, selections: [], futureLocation: true } }];
  history.recordNavigation(list, 0, { type: "markdown", state: { file: "a.md", mode: "preview" }, eState: { scroll: 77 } }, { type: "markdown", state: { file: "b.md" } });
  assert.deepEqual(list[0], { type: "markdown", futureEntry: { keep: 1 }, state: { file: "a.md", mode: "preview", futureState: [1] }, eState: { futureLocation: true, scroll: 77 } });
  const same = [{ type: "markdown", futureEntry: "k", state: { file: "a.md", futureState: 2 } }];
  history.recordNavigation(same, 0, { type: "markdown", state: { file: "a.md" } }, { type: "markdown", state: { file: "a.md", mode: "source" } });
  assert.equal(same[0].futureEntry, "k"); assert.equal(same[0].state.futureState, 2); assert.equal(same[0].state.mode, "source");
  const refreshed = history.refreshEntry(list[0], { type: "markdown", state: { file: "a.md" }, eState: { scroll: 5 } });
  assert.equal(refreshed.futureEntry.keep, 1); assert.equal(refreshed.eState.scroll, 5); assert.equal(list[0].eState.scroll, 77);
});

test("malformed saved records are recovered individually and reported", () => {
  const issues = [];
  const parsed = history.parseHistory({ leaves: { bad: { entries: "x" }, range: { index: 9, entries: [note("a.md")] }, ctrl: { index: 0, entries: [{ type: "bad\u0001" }] }, ok: { index: 0, entries: [note("a.md")] } } }, message => issues.push(message));
  assert.deepEqual([...parsed.leaves.keys()], ["ok"]); assert.ok(issues.length >= 3);
});
