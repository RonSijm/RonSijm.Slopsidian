import assert from "node:assert/strict";
import {after, test} from "node:test";
import {mkdtemp, rm} from "node:fs/promises";
import {join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {build} from "esbuild";
const root = fileURLToPath(new URL("../", import.meta.url));
const directory = await mkdtemp(join(root, ".runtime/conversion-run-tests-")), outfile = join(directory, "run.mjs");
await build({entryPoints: [join(root, "client/format-conversion-run.ts")], outfile, bundle: true, format: "esm", platform: "node", logLevel: "silent"});
const {FormatConversionRun} = await import(pathToFileURL(outfile).href);
after(async () => {assert.equal(resolve(directory, ".."), resolve(root, ".runtime")); await rm(directory, {recursive: true, force: true});});
const edits = () => ["A", "B", "C"].map((id, i) => ({path: id + ".md", version: "old-" + id, before: "before" + id + "\r\nΩ😀", content: "after" + id + "\r\nΩ😀", timestamps: {ctime: 100 + i, mtime: 200 + i}}));
const control = () => ({cancelled: false, current: () => true});
const document = (edit, version = "saved-" + edit.path) => ({file: {path: edit.path}, content: edit.content, version});

test("sequential writes follow the reviewed order and inverse uses ACK versions in reverse order", async () => {
  const source = edits(), run = new FormatConversionRun(source), calls = [], progress = [];
  const writer = async (edit, ack) => {calls.push(structuredClone(edit)); const value = document(edit); ack(value); return value;};
  const applied = await run.apply(writer, control(), value => progress.push(value));
  assert.equal(applied.reason, "complete"); assert.equal(applied.confirmed, 3); assert.equal(applied.remaining, 0); assert.equal(run.undoCount, 3);
  assert.deepEqual(calls.map(e => e.path), ["A.md", "B.md", "C.md"]);
  const restored = await run.undo(writer, control()); assert.equal(restored.confirmed, 3); assert.equal(run.undoCount, 0);
  assert.deepEqual(calls.slice(3).map(e => [e.path, e.version, e.content, e.timestamps]), source.toReversed().map(e => [e.path, "saved-" + e.path, e.before, e.timestamps]));
  assert.equal(progress[0].attempted, 0); assert.ok(progress.every(Object.isFrozen));
});
test("Cancel during an in-flight save retains that ACK and stops before the next note", async () => {
  const run = new FormatConversionRun(edits()), c = control(), calls = [];
  const result = await run.apply(async (edit, ack) => {calls.push(edit.path); c.cancelled = true; ack(document(edit)); return document(edit);}, c);
  assert.deepEqual(calls, ["A.md"]); assert.equal(result.reason, "cancelled"); assert.equal(result.confirmed, 1); assert.equal(result.remaining, 2); assert.equal(run.undoCount, 1);
});
test("cancelled or retired before a run performs no writes", async () => {
  for (const c of [{cancelled: true, current: () => true}, {cancelled: false, current: () => false}]) {
    const run = new FormatConversionRun(edits()); let calls = 0;
    const result = await run.apply(async () => {calls++; throw Error("unexpected");}, c);
    assert.equal(calls, 0); assert.equal(result.attempted, 0); assert.equal(run.undoCount, 0);
  }
});
test("first pre-ACK error stops without retry and Undo covers only confirmed prefix", async () => {
  const run = new FormatConversionRun(edits()), calls = [];
  const result = await run.apply(async (edit, ack) => {calls.push(edit.path); if (edit.path === "B.md") throw Error("external version conflict"); ack(document(edit)); return document(edit);}, control());
  assert.equal(result.reason, "error"); assert.equal(result.attempted, 2); assert.equal(result.confirmed, 1); assert.equal(result.remaining, 2);
  assert.deepEqual(result.errors, [{path: "B.md", afterAcknowledgement: false, message: "external version conflict"}]);
  assert.deepEqual(calls, ["A.md", "B.md"]); const inverses = [];
  await run.undo(async (edit, ack) => {inverses.push(edit); ack(document(edit)); return document(edit);}, control());
  assert.equal(inverses.length, 1); assert.equal(inverses[0].path, "A.md");
});
test("post-ACK refresh failure retains saved content/version and exposes acknowledged error", async () => {
  const run = new FormatConversionRun(edits());
  const result = await run.apply(async (edit, ack) => {ack(document(edit)); throw Error("inventory unavailable");}, control());
  assert.equal(result.confirmed, 1); assert.equal(result.errors[0].afterAcknowledgement, true); assert.equal(run.undoCount, 1);
  const undone = await run.undo(async (edit, ack) => {assert.equal(edit.version, "saved-A.md"); ack(document(edit)); throw Error("after Undo ACK");}, control());
  assert.equal(undone.confirmed, 1); assert.equal(run.undoCount, 0); assert.equal(undone.errors[0].afterAcknowledgement, true);
});
test("owner retirement after ACK stops next write without forgetting original-vault receipt", async () => {
  const run = new FormatConversionRun(edits()), c = control(); let current = true; c.current = () => current;
  const result = await run.apply(async (edit, ack) => {ack(document(edit)); current = false; return document(edit);}, c);
  assert.equal(result.reason, "retired"); assert.equal(result.confirmed, 1); assert.deepEqual(run.confirmedPaths, ["A.md"]);
});
test("partial Undo cancellation leaves remaining exact inverses available without replay", async () => {
  const run = new FormatConversionRun(edits()), writer = async (edit, ack) => {ack(document(edit)); return document(edit);};
  await run.apply(writer, control()); const c = control(), calls = [];
  const first = await run.undo(async (edit, ack) => {calls.push(edit.path); ack(document(edit)); c.cancelled = true; return document(edit);}, c);
  assert.equal(first.reason, "cancelled"); assert.deepEqual(calls, ["C.md"]); assert.equal(run.undoCount, 2);
  await run.undo(async (edit, ack) => {calls.push(edit.path); return writer(edit, ack);}, control());
  assert.deepEqual(calls, ["C.md", "B.md", "A.md"]); assert.equal(run.undoCount, 0);
});
test("captured inputs/timestamps are immutable and failed apply cannot be automatically replayed", async () => {
  const source = edits(), run = new FormatConversionRun(source); source[0].content = "changed"; source[0].timestamps.mtime = 999;
  await run.apply(async (edit, ack) => {assert.equal(edit.content, "afterA\r\nΩ😀"); assert.equal(edit.timestamps.mtime, 200); ack(document(edit)); throw Error("stop");}, control());
  await assert.rejects(run.apply(async () => {throw Error("no replay");}, control()), /already attempted/);
  assert.throws(() => new FormatConversionRun([edits()[0], {...edits()[0], path: "a.md"}]), /twice/);
});
test("an ACK mismatch is an explicit failure and never invents an inverse", async () => {
  const run = new FormatConversionRun(edits());
  const result = await run.apply(async (edit, ack) => {ack({...document(edit), content: "unexpected"}); return document(edit);}, control());
  assert.equal(result.reason, "error"); assert.equal(result.errors[0].afterAcknowledgement, true); assert.equal(result.confirmed, 0); assert.equal(run.undoCount, 0);
});
test("concurrent operations are refused while the exact pending run retains its own receipt", async () => {
  const run = new FormatConversionRun(edits()); let release; const wait = new Promise(resolve => release = resolve);
  const applying = run.apply(async (edit, ack) => {await wait; ack(document(edit)); throw Error("stop after first");}, control());
  await assert.rejects(run.undo(async () => {throw Error("no overlap");}, control()), /current conversion/);
  release(); await applying; assert.equal(run.undoCount, 1);
});
