import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ChangeSet, EditorState, Text } from "@codemirror/state";
import { history, historyField, undo, redo } from "@codemirror/commands";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, feature, storage;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime/live-callout-fold-state-tests-"));
  await build({ entryPoints: { state: join(root, "client/live-callout-fold-state.ts"), storage: join(root, "client/fold-state-storage.ts") }, outdir: directory,
    outExtension: { ".js": ".mjs" }, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent",
    plugins: [{ name: "declared-model-notice-port", setup(builder) {
      builder.onResolve({ filter: /^\.\/ui$/ }, args => args.importer.endsWith("fold-state-storage.ts") ? { path: "notice-port", namespace: "notice-port" } : undefined);
      builder.onLoad({ filter: /.*/, namespace: "notice-port" }, () => ({ contents: "export class Notice {}" }));
    } }] });
  feature = await import(pathToFileURL(join(directory, "state.mjs")).href);
  storage = await import(pathToFileURL(join(directory, "storage.mjs")).href);
});
after(async () => {
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/live-callout-fold-state-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

// These are explicit parser-output data fixtures, not a second Markdown parser.
function descriptor(source, header, occurrence = 0, ownerKind = "Blockquote") {
  let at = -1;
  for (let index = 0; index <= occurrence; index++) { at = source.indexOf(header, at + 1); }
  assert(at >= 0);
  const end = source.indexOf("\n\n", at), marker = header.indexOf("[!");
  return { from: at + header.indexOf(">"), to: end < 0 ? source.length : end, headerFrom: at, headerTo: at + header.length,
    line: [...source.slice(0, at).matchAll(/\r\n|\n|\r/g)].length, type: "note", metadata: undefined,
    fold: header[header.indexOf("]", marker) + 1] === "+" ? "+" : "-", ownerKind };
}
const source = "intro\n> [!note]- Alpha\n> body\n\nend\n";
const header = "> [!note]- Alpha";
const entries = text => [descriptor(text, header)];
function fixture(initial = source, raw = initial) {
  const values = new Map(), writes = [], loads = [];
  let owned = true, currentPath = "A.md", currentRaw = raw, onLoad, onSave, predicate, denied = false, throws = false;
  const port = {
    load(path, text) { loads.push({ path, text }); onLoad?.(); const row = values.get(path); return row?.source === text ? structuredClone(row.value) : null; },
    save(path, text, value) { writes.push({ path, source: text, value: [...value] }); if (throws) { throw Error("storage unavailable"); } if (denied) { return false; } values.set(path, { source: text, value: [...value] }); onSave?.(); return true; },
  };
  const state = new feature.LiveCalloutFoldState(port, (path, text) => predicate ? predicate(path, text) : owned && path === currentPath && text === currentRaw);
  return { state, values, writes, loads, port, bind(text = initial, es = entries(text), persist = text, restore = true) { return state.bind("A.md", text, es, restore, persist); },
    owned(value) { owned = value; }, owner(path, text) { currentPath = path; currentRaw = text; }, raw(text) { currentRaw = text; }, denied(value) { denied = value; }, throws(value) { throws = value; },
    onLoad(value) { onLoad = value; }, onSave(value) { onSave = value; }, predicate(value) { predicate = value; } };
}
function change(before, specs) { const changes = ChangeSet.of(specs, before.length); return { changes, after: changes.apply(Text.of(before.split("\n"))).toString() }; }

test("Markdown defaults, explicit expansion/collapse and new-view restoration use profile preferences only", () => {
  const f = fixture(); assert.equal(f.bind(), true); const target = f.state.offer(entries(source)[0]);
  assert.equal(target.expanded, false); assert.equal(target.setExpanded(true), true); assert.deepEqual(f.writes[0], { path: "A.md", source, value: [] });
  const other = new feature.LiveCalloutFoldState(f.port, () => true); other.bind("A.md", source, entries(source)); assert.equal(other.offer(entries(source)[0]).expanded, true);
  assert.equal(other.offer(entries(source)[0]).setExpanded(false), true); assert.deepEqual(f.writes.at(-1).value, [1]);
});
test("a dedicated LP channel preserves every delivered generic/Reading channel and exact-source/root guards", () => {
  let selected = "root-A"; const catalogs = new Map();
  const backend = { root: () => selected, busy: () => false, load: () => structuredClone(catalogs.get(selected)), save: value => catalogs.set(selected, structuredClone(value)) };
  const existing = ["editor", "reading-headings", "reading-lists", "reading-callouts"];
  for (const kind of existing) assert.equal(storage.createFoldStatePort(backend, kind).save("A.md", source, kind === "editor" ? [{ from: 1, to: 4 }] : [1]), true);
  const port = storage.createFoldStatePort(backend, "editor-callouts"), state = new feature.LiveCalloutFoldState(port, () => true);
  state.bind("A.md", source, entries(source)); state.offer(entries(source)[0]).setExpanded(true);
  for (const kind of existing) assert.deepEqual(storage.createFoldStatePort(backend, kind).load("A.md", source), kind === "editor" ? [{ from: 1, to: 4 }] : [1]);
  assert.deepEqual(storage.createFoldStatePort(backend, "editor-callouts").load("A.md", source), []);
  assert.equal(port.load("A.md", source + "x"), null); selected = "root-B"; assert.equal(port.load("A.md", source), null); assert.equal(port.save("A.md", source, []), false);
});
test("untouched headers map through a real CM insertion before them and restore after reopening the new exact source", () => {
  const f = fixture(); f.bind(); const old = f.state.offer(entries(source)[0]); old.setExpanded(true);
  const next = change(source, { from: 0, insert: "added\n" }); f.state.update(source, next.after, next.changes, entries(next.after));
  assert.equal(old.current(), false); assert.equal(old.setExpanded(false), false); assert.equal(f.state.offer(entries(next.after)[0]).expanded, true);
  f.raw(next.after); assert.equal(f.state.flush("A.md", next.after), true); assert.deepEqual(f.writes.at(-1).value, []);
  const second = new feature.LiveCalloutFoldState(f.port, () => true); second.bind("A.md", next.after, entries(next.after)); assert.equal(second.offer(entries(next.after)[0]).expanded, true);
});
test("body edits preserve title intent but pure mapping waits for the real source listener before saving", () => {
  const f = fixture(); f.bind(); f.state.offer(entries(source)[0]).setExpanded(true); const count = f.writes.length;
  const from = source.indexOf("body"), next = change(source, { from, to: from + 4, insert: "changed body" });
  assert.equal(f.state.update(source, next.after, next.changes, entries(next.after)), true); assert.equal(f.writes.length, count);
  assert.equal(f.state.flush("A.md", next.after), false); assert.equal(f.writes.length, count); assert.equal(f.state.offer(entries(next.after)[0]).expanded, true);
  f.raw(next.after); assert.equal(f.state.synchronize("A.md", next.after), true); assert.equal(f.writes.length, count + 1); assert.equal(f.state.flush("A.md", next.after), false);
});
test("rewritten header text retires old offers and resets only that callout to its authored default", () => {
  const f = fixture(); f.bind(); const old = f.state.offer(entries(source)[0]); old.setExpanded(true);
  const from = source.indexOf("Alpha"), next = change(source, { from, to: from + 5, insert: "Beta" }), es = [descriptor(next.after, header.replace("Alpha", "Beta"))];
  f.state.update(source, next.after, next.changes, es); f.raw(next.after); assert.equal(old.setExpanded(true), false); assert.equal(f.state.offer(es[0]).expanded, false); f.state.flush("A.md", next.after); assert.deepEqual(f.writes.at(-1).value, [1]);
});
test("an identical-text full rewrite cannot revive a previous header's explicit expansion", () => {
  const f = fixture(); f.bind(); const old = f.state.offer(entries(source)[0]); old.setExpanded(true);
  const next = change(source, { from: 0, to: source.length, insert: source }); assert.equal(next.after, source); f.state.update(source, source, next.changes, entries(source));
  assert.equal(old.setExpanded(false), false); assert.equal(f.state.offer(entries(source)[0]).expanded, false); assert.equal(f.state.flush("A.md", source), true); assert.deepEqual(f.writes.at(-1).value, [1]);
});
test("deleting a duplicate header never transfers its choice to an adjacent identical callout", () => {
  const text = "> [!note]- Same\n> body\n\n> [!note]- Same\n> body\n", h = "> [!note]- Same", es = [descriptor(text, h, 0), descriptor(text, h, 1)];
  const f = fixture(text); f.bind(text, es); f.state.offer(es[0]).setExpanded(true);
  const next = change(text, { from: 0, to: text.indexOf(h, 1), insert: "" }), after = [descriptor(next.after, h)]; f.state.update(text, next.after, next.changes, after); assert.equal(f.state.offer(after[0]).expanded, false);
});
test("newly inserted callouts keep their own +/- defaults instead of borrowing another callout's choice", () => {
  const f = fixture(); f.bind(); f.state.offer(entries(source)[0]).setExpanded(true);
  const next = change(source, { from: 0, insert: "> [!note]- New\n> body\n\n" }), es = [descriptor(next.after, "> [!note]- New"), descriptor(next.after, header)];
  f.state.update(source, next.after, next.changes, es); assert.equal(f.state.offer(es[0]).expanded, false); assert.equal(f.state.offer(es[1]).expanded, true);
});
test("changed parser owner kind invalidates a header even with identical text and coordinates", () => {
  const f = fixture(); f.bind(); f.state.offer(entries(source)[0]).setExpanded(true); const next = entries(source).map(x => ({ ...x, ownerKind: "BulletList" }));
  f.state.update(source, source, ChangeSet.empty(source.length), next); assert.equal(f.state.offer(next[0]).expanded, false);
});
test("stale path/source queued flushes and closing peers do not write newer state", () => {
  const f = fixture(); f.bind(); const old = f.state.offer(entries(source)[0]); old.setExpanded(true); const before = f.writes.length;
  f.state.bind("B.md", source, entries(source), false); f.owner("B.md", source); assert.equal(old.setExpanded(false), false); assert.equal(f.state.flush("A.md", source), false); f.state.detach(); assert.equal(f.writes.length, before); assert.equal(f.state.flush("B.md", source), false);
});
test("an action refused during ownership loss cannot replay after the predicate becomes true", () => {
  const f = fixture(); f.bind(); const old = f.state.offer(entries(source)[0]); f.owned(false); assert.equal(old.setExpanded(true), false); f.owned(true); assert.equal(old.setExpanded(true), false); assert.equal(f.writes.length, 0); assert.equal(f.state.offer(entries(source)[0]).setExpanded(true), true);
});
test("load reentrancy cannot overwrite a newly installed owner", () => {
  const f = fixture(); f.onLoad(() => { f.owner("B.md", source); f.state.bind("B.md", source, entries(source), false); });
  assert.equal(f.bind(), false); assert.equal(f.state.offer(entries(source)[0]).setExpanded(true), true); assert.equal(f.writes[0].path, "B.md");
});
test("effectful owner predicate rechecks exact binding before an old offer mutates or saves", () => {
  const f = fixture(); f.bind(); const old = f.state.offer(entries(source)[0]); let once = false;
  f.predicate(() => { if (!once) { once = true; f.state.bind("B.md", source, entries(source), false); } return true; });
  assert.equal(old.setExpanded(true), false); assert.equal(f.writes.length, 0); assert.equal(f.state.offer(entries(source)[0]).expanded, false);
});
test("save reentrancy cannot clear or retarget replacement owner intent", () => {
  const f = fixture(); f.bind(); f.onSave(() => { f.onSave(undefined); f.owner("B.md", source); f.state.bind("B.md", source, entries(source), false); });
  assert.equal(f.state.offer(entries(source)[0]).setExpanded(true), true); assert.equal(f.writes[0].path, "A.md"); assert.equal(f.state.offer(entries(source)[0]).expanded, false); assert.equal(f.state.flush("B.md", source), false);
});
test("storage denial or exception keeps local intent and leaves a later guarded flush possible", () => {
  const f = fixture(); f.bind(); f.denied(true); assert.equal(f.state.offer(entries(source)[0]).setExpanded(true), true); assert.equal(f.state.offer(entries(source)[0]).expanded, true);
  f.denied(false); assert.equal(f.state.flush("A.md", source), true); f.throws(true); assert.equal(f.state.offer(entries(source)[0]).setExpanded(false), true); f.throws(false); assert.equal(f.state.flush("A.md", source), true);
});
test("malformed saved line payloads do not collapse or expand unrelated headers", () => {
  for (const value of [[1, 1], [999], [-1], [1.5], null, "1"]) { const f = fixture(); f.values.set("A.md", { source, value }); assert.equal(f.bind(), true); assert.equal(f.state.offer(entries(source)[0]).expanded, false); assert.equal(f.writes.length, 0); }
});
test("malformed/oversized source inventories and changes refuse without source or storage operations", () => {
  const f = fixture(); assert.equal(f.bind(source, [{ ...entries(source)[0], headerTo: source.length }]), false); assert.equal(f.bind("x".repeat(feature.MAX_LIVE_CALLOUT_SOURCE + 1), []), false);
  f.bind(); const old = f.state.offer(entries(source)[0]); assert.equal(f.state.update(source, source, { length: 0, newLength: 0 }, entries(source)), false); assert.equal(old.setExpanded(true), false); assert.equal(f.writes.length, 0);
});
test("mismatched update-before retires stale offers without persisting an unknown transition", () => {
  const f = fixture(); f.bind(); const old = f.state.offer(entries(source)[0]);
  assert.equal(f.state.update(source + "stale", source, ChangeSet.empty(source.length), entries(source)), false);
  assert.equal(old.current(), false); assert.equal(old.setExpanded(true), false); assert.equal(f.state.offer(entries(source)[0]), null); assert.equal(f.writes.length, 0);
});
test("row/change bounds retire only current offers and never perform a preference write", () => {
  const f = fixture(); assert.equal(f.bind(source, Array(513).fill(entries(source)[0])), false); f.bind(); const old = f.state.offer(entries(source)[0]);
  const excessive = { length: source.length, newLength: source.length, mapPos: position => position,
    iterChangedRanges(callback) { for (let index = 0; index < 4097; index++) { callback(0, 0, 0, 0); } } };
  assert.equal(f.state.update(source, source, excessive, entries(source)), false); assert.equal(old.setExpanded(true), false); assert.equal(f.writes.length, 0);
});
test("unavailable profile persistence never disables a currently owned readonly or unsaved view", () => {
  let allowed = false; const writes = [], port = { load: () => null, save: (...args) => { writes.push(args); return true; } };
  const state = new feature.LiveCalloutFoldState(port, () => true, () => allowed); state.bind("A.md", source, entries(source));
  const target = state.offer(entries(source)[0]); assert.equal(target.current(), true); assert.equal(target.setExpanded(true), true); assert.equal(target.expanded, true); assert.equal(writes.length, 0);
  allowed = true; assert.equal(state.flush("A.md", source), true); assert.equal(writes.length, 1);
  const local = new feature.LiveCalloutFoldState(null, () => true); local.bind("Embedded.md", source, entries(source)); assert.equal(local.offer(entries(source)[0]).setExpanded(true), true); assert.equal(local.offer(entries(source)[0]).expanded, true);
});
test("reentrant persistence availability cannot write an old snapshot into a replacement binding", () => {
  const writes = [], port = { load: () => null, save: (...args) => { writes.push(args); return true; } }; let once = false;
  const state = new feature.LiveCalloutFoldState(port, () => true, () => { if (!once) { once = true; state.bind("B.md", source, entries(source), false); } return true; });
  state.bind("A.md", source, entries(source)); assert.equal(state.offer(entries(source)[0]).setExpanded(true), true); assert.equal(writes.length, 0); assert.equal(state.offer(entries(source)[0]).expanded, false);
});
test("raw CRLF storage identity stays separate from real CM LF coordinates and independent Undo/selection", () => {
  const raw = source.replaceAll("\n", "\r\n"), initial = EditorState.create({ doc: raw, selection: { anchor: 2, head: 1 }, extensions: [EditorState.lineSeparator.of("\r\n"), history()] });
  const f = fixture(initial.doc.toString(), raw); f.bind(initial.doc.toString(), entries(initial.doc.toString()), initial.sliceDoc()); f.state.offer(entries(initial.doc.toString())[0]).setExpanded(true); assert.equal(f.writes[0].source, raw);
  const before = initial.doc.toString(), at = before.indexOf("body"), transaction = initial.update({ changes: { from: at, to: at + 4, insert: "changed" } }), edited = transaction.state;
  const selection = edited.selection.toJSON(), historyValue = edited.field(historyField), document = edited.doc;
  f.state.update(before, edited.doc.toString(), transaction.changes, entries(edited.doc.toString()), edited.sliceDoc()); f.raw(edited.sliceDoc()); assert.equal(f.state.flush("A.md", edited.sliceDoc()), true); assert.equal(f.writes.at(-1).source.includes("\r\n"), true);
  assert.equal(edited.doc, document); assert.equal(edited.field(historyField), historyValue); assert.deepEqual(edited.selection.toJSON(), selection);
  let current = edited;
  const view = { get state() { return current; }, dispatch(value) { current = value.state; } }; assert.equal(undo(view), true); assert.equal(view.state.sliceDoc(), raw); assert.equal(redo(view), true); assert.equal(view.state.sliceDoc(), edited.sliceDoc());
});
