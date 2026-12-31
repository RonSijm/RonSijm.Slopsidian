import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { root } from "./host.mjs";
let directory, Bookmarks, BookmarkClipboard, readBookmarkClipboard, BOOKMARK_CLIPBOARD, Events;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime/bookmark-clipboard-tests-"));
  const outfile = join(directory, "feature.cjs");
  await build({ stdin: { contents: 'export {Bookmarks} from "./client/bookmarks";export * from "./client/bookmark-clipboard";export {Events} from "./client/events";', resolveDir: root }, outfile, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  ({ Bookmarks, BookmarkClipboard, readBookmarkClipboard, BOOKMARK_CLIPBOARD, Events } = createRequire(import.meta.url)(outfile));
});
after(async () => { if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/bookmark-clipboard-tests-[^/]+$/); await rm(directory, { recursive: true }); } });
const records = () => [{ type: "file", path: "Notes/One.md", subpath: "#Heading λ", ctime: 1, opaque: { keep: [false, "Ω"] } },
  { type: "group", title: "Group", ctime: 2, opaque: true, items: [{ type: "file", path: "Missing.md", ctime: 3 }] },
  { type: "future-target", key: "opaque", ctime: 4, path: "not a file capability", opaque: { type: "future" } }];
function fixture() {
  const state = { visible: true, usable: true, root: {}, tree: {}, group: null, enabled: true, epoch: {}, selected: [[0]], focused: [0], selection: 0, available: true };
  const tasks = new Set(), writes = [], errors = [], commits = [], data = new Map();
  const vault = Object.assign(new Events(), { rootPath: "vault", readOnly: false, adapter: {}, configDir: ".obsidian", getRoot: () => state.root, getAdapterOwner: () => state.epoch });
  const core = { busy: false, isEnabled: () => state.enabled, getEnabledPluginById: () => state.enabled ? host : null, run: callback => Promise.resolve().then(callback) };
  const app = { vault, core, changingVault: false }, document = { defaultView: { closed: false } }, containerEl = { ownerDocument: document, isConnected: true };
  const view = { app, isLoaded: true, containerEl }, leaf = view.leaf = { id: "source", view, parent: {}, pinned: false, getRoot: () => state.tree, isVisible: () => state.visible };
  const workspace = app.workspace = Object.assign(new Events(), { canUseLeaf: () => state.usable, getLeafById: id => id === leaf.id ? leaf : null, getGroup: () => state.group,
    track(task) { tasks.add(task); void task.then(() => tasks.delete(task)); return task; } }); leaf.workspace = workspace;
  const host = new Bookmarks(app); host.document = { root: "vault", version: "v1", data: { futureRoot: { keep: [1, false] }, items: records() } };
  app.configuration = { getOwner() { return this; }, write: async (source, next) => { writes.push(structuredClone(next)); return { ...source, version: "v" + (writes.length + 1), data: structuredClone(next) }; } };
  const surface = { view, host, available: () => state.available && !host.busy && !core.busy,
    selection: () => { const paths = structuredClone(state.selected), focused = state.focused ? [...state.focused] : null, revision = state.selection;
      return { paths, focused, current: () => revision === state.selection && JSON.stringify(focused) === JSON.stringify(state.focused) }; },
    committed: () => commits.push(true), error: message => errors.push(message) };
  const clipboard = new BookmarkClipboard(surface), event = () => ({ defaultPrevented: false, clipboardData: { setData: (key, value) => data.set(key, value), getData: key => data.get(key) ?? "" },
    preventDefault() { this.defaultPrevented = true; } });
  const settle = async () => { while (tasks.size) { await Promise.all([...tasks]); } };
  return { state, app, host, leaf, view, document, clipboard, event, data, writes, errors, commits, settle };
}

test("copy uses exact selected order, native MIME and complete nested/opaque data without a write", () => {
  const f = fixture(), before = structuredClone(f.host.document); f.state.selected = [[2], [1]];
  const event = f.event(); f.clipboard.copy(event);
  assert.equal(BOOKMARK_CLIPBOARD, "obsidian/bookmarks"); assert.equal(event.defaultPrevented, true);
  assert.deepEqual(JSON.parse(f.data.get(BOOKMARK_CLIPBOARD)), [before.data.items[2], before.data.items[1]]);
  assert.deepEqual(f.host.document, before); assert.equal(f.writes.length, 0); assert.deepEqual(f.errors, []);
});
test("read-only cache Copy does not fetch files, acquire a writer or alter configuration", () => {
  const f = fixture(); f.app.vault.readOnly = true; f.app.vault.getAbstractFileByPath = () => assert.fail("Copy must remain metadata-only");
  f.app.configuration.write = () => assert.fail("Read-only copy cannot write"); const before = structuredClone(f.host.document);
  f.clipboard.copy(f.event()); assert.deepEqual(JSON.parse(f.data.get(BOOKMARK_CLIPBOARD)), [before.data.items[0]]); assert.deepEqual(f.host.document, before);
});
test("cut confirms event clipboard data before one exact batch removal, retaining unknown root fields", async () => {
  const f = fixture(), before = structuredClone(f.host.document.data); f.state.selected = [[1], [1, 0], [0]];
  f.clipboard.copy(f.event(), true); await f.settle();
  assert.equal(f.writes.length, 1); assert.deepEqual(f.host.document.data, { ...before, items: [before.items[2]] });
  assert.deepEqual(JSON.parse(f.data.get(BOOKMARK_CLIPBOARD)), [before.items[1], before.items[1].items[0], before.items[0]]);
});
test("unconfirmed or throwing clipboard writes cannot remove a bookmark", async () => {
  for (const kind of ["refused", "throws"]) { const f = fixture(), before = structuredClone(f.host.document), event = f.event();
    if (kind === "refused") { event.clipboardData.setData = () => {}; } else { event.clipboardData.setData = () => { throw Error("clipboard denied"); }; }
    f.clipboard.copy(event, true); await f.settle(); assert.deepEqual(f.host.document, before); assert.equal(f.writes.length, 0); assert.equal(f.errors.length, 1);
  }
});
test("failed cut keeps the original data and complete clipboard so recovery never invents success", async () => {
  const f = fixture(), before = structuredClone(f.host.document); f.app.configuration.write = async () => { throw Error("exact version conflict"); };
  f.clipboard.copy(f.event(), true); await f.settle(); assert.deepEqual(f.host.document, before); assert.equal(f.commits.length, 0);
  assert.deepEqual(JSON.parse(f.data.get(BOOKMARK_CLIPBOARD)), [before.data.items[0]]); assert.match(f.errors[0], /exact version conflict/);
});
test("paste appends ordered roots into focused groups and preserves nested times and unknown fields", async () => {
  const f = fixture(), before = structuredClone(f.host.document.data), payload = records(); f.state.focused = [1]; f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify(payload));
  const event = f.event(), start = Date.now(); f.clipboard.paste(event); await f.settle(); const added = f.host.items[1].items.slice(1);
  assert.equal(event.defaultPrevented, true); assert.equal(f.writes.length, 1); assert.equal(added.length, 3);
  assert.ok(added[0].ctime >= start); assert.equal(new Set(added.map(item => item.ctime)).size, 1); assert.equal(added[1].items[0].ctime, payload[1].items[0].ctime);
  assert.deepEqual(added.map(({ ctime, ...item }) => item), payload.map(({ ctime, ...item }) => item)); assert.deepEqual(f.host.document.data.futureRoot, before.futureRoot);
  payload[0].opaque.keep.push("after"); assert.deepEqual(added[0].opaque.keep, [false, "Ω"]);
});
test("a focused file pastes into its parent, with no focus pasting at top level", async () => {
  for (const focused of [[1, 0], null]) { const f = fixture(); f.state.focused = focused; f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify([{ type: "folder", path: "" }]));
    f.clipboard.paste(f.event()); await f.settle(); assert.equal(f.writes.length, 1);
    assert.equal((focused ? f.host.items[1].items : f.host.items).at(-1).type, "folder"); assert.equal(f.errors.length, 0);
  }
});
test("all supplied native target schemas plus unknown records survive typed clipboard parsing", () => {
  const input = [{ type: "file", path: "N.md", subpath: "#^block", future: { keep: false } }, { type: "folder", path: "A" }, { type: "search", query: "" },
    { type: "graph", options: { future: [1, false] } }, { type: "url", url: "https://example.invalid/path?q=λ", unknown: true }, { type: "url", url: "mailto:fixture@example.invalid" },
    { type: "group", items: records(), title: "Nested" }, { type: "future-target", options: ["opaque"], items: "opaque" }];
  assert.deepEqual(readBookmarkClipboard(JSON.stringify(input)), input);
});
const malformed = ["{", "{}", "null", "[]", '[null]', '[{"type":3}]', '[{"type":""}]',
  '[{"type":"file"}]', '[{"type":"file","path":"../Outside.md"}]', '[{"type":"file","path":"A//One.md"}]', '[{"type":"file","path":"A\\\\One.md"}]',
  '[{"type":"file","path":"A.md","subpath":1}]', '[{"type":"folder","path":"/"}]', '[{"type":"group"}]', '[{"type":"group","items":{}}]',
  '[{"type":"search","query":1}]', '[{"type":"graph","options":[]}]', '[{"type":"url","url":"javascript:alert(1)"}]', '[{"type":"url","url":"file:///secret"}]'];
for (const [index, text] of malformed.entries()) {
  test(`invalid clipboard payload ${index + 1} refuses the entire paste without changing data`, async () => {
    const f = fixture(), before = structuredClone(f.host.document); f.data.set(BOOKMARK_CLIPBOARD, text); f.clipboard.paste(f.event()); await f.settle();
    assert.deepEqual(f.host.document, before); assert.equal(f.writes.length, 0); assert.equal(f.errors.length, 1);
  });
}
test("clipboard limits reject excessive payloads and groups without partial writes", () => {
  assert.throws(() => readBookmarkClipboard(" ".repeat(1_048_577)), /exceeds/);
  assert.throws(() => readBookmarkClipboard(JSON.stringify(Array.from({ length: 4097 }, () => ({ type: "future" })))), /4,096/);
  let item = { type: "future" }; for (let i = 0; i < 80; i++) { item = { type: "group", items: [item] }; }
  assert.throws(() => readBookmarkClipboard(JSON.stringify([item])), /nesting/);
});
test("opaque JSON keys remain own data and cannot modify Object prototypes", () => {
  const value = readBookmarkClipboard('[{"type":"future","__proto__":{"polluted":true},"constructor":{"name":"opaque"}}]')[0];
  assert.equal(Object.hasOwn(value, "__proto__"), true); assert.equal(value.__proto__.polluted, true); assert.equal({}.polluted, undefined); assert.equal(value.constructor.name, "opaque");
});
test("readonly Cut and Paste refuse with zero writes while ordinary MIME and missing events are untouched", async () => {
  const f = fixture(), before = structuredClone(f.host.document); f.app.vault.readOnly = true; f.clipboard.copy(f.event(), true);
  f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify(records())); f.clipboard.paste(f.event()); await f.settle(); assert.equal(f.errors.length, 2); assert.deepEqual(f.host.document, before); assert.equal(f.writes.length, 0);
  const other = fixture(), event = other.event(); other.data.set("text/plain", "ordinary text"); other.clipboard.paste(event); assert.equal(event.defaultPrevented, false); assert.deepEqual(other.errors, []);
  other.clipboard.copy({ defaultPrevented: false, clipboardData: null }); assert.equal(other.writes.length, 0);
});
test("queued writes refuse replaced items and exact source/configuration/selection owners", async () => {
  const changes = [f => { f.host.items[0] = structuredClone(f.host.items[0]); }, f => { f.host.dataRevision++; }, f => { f.host.document = { ...f.host.document }; },
    f => { f.state.selection++; }, f => { f.state.focused = [1]; }, f => { f.leaf.pinned = true; }, f => { f.leaf.parent = {}; }, f => { f.state.group = {}; },
    f => { f.state.visible = false; }, f => { f.state.epoch = {}; }, f => { f.app.vault.adapter = {}; }, f => { f.state.root = {}; }, f => { f.app.vault.readOnly = true; },
    f => { f.state.enabled = false; }, f => { f.view.containerEl.isConnected = false; }, f => { f.document.defaultView.closed = true; }, f => { f.clipboard.dispose(); }];
  for (const change of changes) { const f = fixture(); f.clipboard.copy(f.event(), true); change(f); await f.settle(); assert.equal(f.writes.length, 0); assert.equal(f.commits.length, 0); }
});
test("paste destination replacement and a second gesture cannot inherit a queued writer", async () => {
  const f = fixture(); f.state.focused = [1]; f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify(records())); f.clipboard.paste(f.event()); f.host.items[1] = structuredClone(f.host.items[1]);
  await f.settle(); assert.equal(f.writes.length, 0);
  const g = fixture(); g.clipboard.copy(g.event(), true); g.clipboard.copy(g.event()); await g.settle(); assert.equal(g.writes.length, 0); assert.equal(g.commits.length, 1);
});
test("held writes never publish into a replacement pane or after disposal", async () => {
  for (const close of [f => { f.clipboard.dispose(); }, f => { f.leaf.view = {}; }, f => { f.app.vault.rootPath = "different"; }]) {
    const f = fixture(); let reject; f.app.configuration.write = () => new Promise((_resolve, fail) => { reject = fail; }); f.clipboard.copy(f.event(), true);
    await new Promise(resolve => setImmediate(resolve)); assert.equal(typeof reject, "function"); close(f); reject(Error("late writer failure")); await f.settle();
    assert.deepEqual(f.errors, []); assert.deepEqual(f.commits, []);
  }
});

test("focused-child paste cannot acquire a replacement parent that retains the exact child object", async () => {
  const f = fixture(); f.state.focused = [1, 0]; const parent = f.host.items[1], child = parent.items[0];
  f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify([{ type: "file", path: "Notes/One.md" }])); f.clipboard.paste(f.event());
  const replacement = f.host.items[1] = { ...parent, title: "Replacement group", ctime: 999, items: [child] };
  const before = structuredClone(f.host.document); await f.settle();
  assert.equal(f.writes.length, 0); assert.deepEqual(f.host.document, before); assert.deepEqual(parent.items, [child]); assert.deepEqual(replacement.items, [child]);
  assert.equal(f.commits.length, 0); assert.match(f.errors[0], /target|configuration changed/);
});

test("queued paste retains the actual destination child-array identity even when its JSON and focused child are unchanged", async () => {
  const f = fixture(); f.state.focused = [1, 0]; const parent = f.host.items[1], original = parent.items;
  f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify([{ type: "future", opaque: true }])); f.clipboard.paste(f.event()); parent.items = [...original];
  const before = structuredClone(f.host.document); await f.settle(); assert.equal(f.writes.length, 0); assert.deepEqual(f.host.document, before); assert.equal(original.length, 1); assert.equal(f.errors.length, 1);
});

test("same-version root-array and data replacements cannot inherit a queued root paste", async () => {
  for (const replace of [f => { f.host.document.data.items = [...f.host.items]; }, f => { f.host.document.data = { ...f.host.document.data }; }]) {
    const f = fixture(); f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify([{ type: "future" }])); f.clipboard.paste(f.event()); replace(f);
    const before = structuredClone(f.host.document); await f.settle(); assert.equal(f.writes.length, 0); assert.deepEqual(f.host.document, before); assert.equal(f.errors.length, 1);
  }
});

test("an in-place change to the offered parent cannot redirect the focused child's paste", async () => {
  const f = fixture(); f.state.focused = [1, 0]; f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify([{ type: "future" }])); f.clipboard.paste(f.event());
  f.host.items[1].opaque = { newlyOffered: true }; const before = structuredClone(f.host.document); await f.settle();
  assert.equal(f.writes.length, 0); assert.deepEqual(f.host.document, before); assert.equal(f.errors.length, 1);
});

test("a genuinely missing or empty root can still accept paste while replacement empty roots refuse", async () => {
  for (const missing of [false, true]) {
    const f = fixture(); f.host.document.data = missing ? { futureRoot: { keep: true } } : { items: [], futureRoot: { keep: true } }; f.state.focused = null; f.state.selected = [];
    f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify([{ type: "future", opaque: true }])); f.clipboard.paste(f.event()); await f.settle();
    assert.equal(f.writes.length, 1); assert.deepEqual(f.host.document.data.futureRoot, { keep: true }); assert.equal(f.host.items[0].type, "future"); assert.deepEqual(f.errors, []);
  }
  const f = fixture(); f.host.document.data.items = []; f.state.focused = null; f.state.selected = []; f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify([{ type: "future" }]));
  f.clipboard.paste(f.event()); f.host.document.data.items = []; await f.settle(); assert.equal(f.writes.length, 0); assert.equal(f.errors.length, 1);
});

test("a nested destination group retains its own identity and complete JSON before deferred paste", async () => {
  for (const replace of [group => ({ ...group, items: [...group.items] }), group => { group.opaque.future = false; return group; }]) {
    const f = fixture(), child = f.host.items[1].items[0], nested = { type: "group", title: "Nested", items: [child], opaque: { future: true } };
    f.host.items[1].items = [nested]; f.state.focused = [1, 0, 0]; f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify([{ type: "future", key: "incoming" }]));
    f.clipboard.paste(f.event()); f.host.items[1].items[0] = replace(nested); const before = structuredClone(f.host.document); await f.settle();
    assert.equal(f.writes.length, 0); assert.deepEqual(f.host.document, before); assert.equal(f.errors.length, 1);
  }
});

test("an acknowledged paste receipt is retained when its offering pane changes after IO starts", async () => {
  const f = fixture(); let finish, saved; f.app.configuration.write = (source, data) => {
    saved = { ...source, version: "acknowledged-v2", data: structuredClone(data) }; return new Promise(resolve => { finish = resolve; });
  };
  f.data.set(BOOKMARK_CLIPBOARD, JSON.stringify([{ type: "future", opaque: { keep: true } }])); f.clipboard.paste(f.event());
  await new Promise(resolve => setImmediate(resolve)); assert.equal(typeof finish, "function"); f.leaf.view = {}; finish(saved); await f.settle();
  assert.equal(f.host.version, "acknowledged-v2"); assert.deepEqual(f.host.document.data, saved.data); assert.equal(f.host.items.at(-1).type, "future");
  assert.deepEqual(f.commits, []); assert.deepEqual(f.errors, []);
});
