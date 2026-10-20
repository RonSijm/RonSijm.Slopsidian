import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

let directory, BaseInlineAuthoring;
before(async () => {
  const runtime = resolve(".runtime"); await mkdir(runtime, { recursive: true });
  directory = await mkdtemp(join(runtime, "bases-inline-authoring-tests-"));
  const output = join(directory, "authoring.mjs");
  await build({ entryPoints: ["client/bases-inline-authoring.ts"], outfile: output, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
  ({ BaseInlineAuthoring } = await import(pathToFileURL(output).href));
});
after(async () => {
  if (directory) { assert.match(relative(resolve(".runtime"), directory), /^bases-inline-authoring-tests-[^/\\]+$/); await rm(directory, { recursive: true }); }
});

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
function fixture(readOnly = false) {
  const document = {}, owner = {}, calls = [], events = [], reports = [];
  let activeOwner = owner, version = 1, view, physical, readGate, saveGate, failSave, corrupt;
  const state = (source, selected = "Table", currentVersion = String(version)) => ({
    data: { source, selected, version: currentVersion, hasBom: true, model: { source, view: name => ({ name }) }, suggestions: [], files: [], context: { path: "Catalog.base" } },
    token: owner,
  });
  view = state("one"); physical = { source: "one", version: "1", hasBom: true };
  const authority = {
    document, readOnly, describeProperty: () => ({ type: "text", icon: "text" }), capture: () => view,
    current: (expected, staged) => activeOwner === owner && expected.token === owner && (view === expected
      || staged && view.data.source === staged.source && view.data.selected === staged.selected),
    async verify(expected) {
      calls.push(["read", expected.data.source, expected.data.version]); await readGate?.promise;
      assert.deepEqual(physical, { source: expected.data.source, version: expected.data.version, hasBom: expected.data.hasBom }, "physical version/content/BOM match");
    },
    async save(expected, plan) {
      calls.push(["write", plan.source, expected.data.version]); view = state(plan.source, plan.selected, expected.data.version);
      await saveGate?.promise;
      if (failSave) throw Error("Save was not confirmed");
      physical = { source: plan.source, version: String(++version), hasBom: true };
      view = state(plan.source, plan.selected, physical.version); if (corrupt) view = corrupt(view, expected);
      return view;
    },
    report: error => reports.push(error),
  };
  const context = new BaseInlineAuthoring(authority); context.subscribe(event => events.push(event));
  return { context, authority, calls, events, reports, get view() { return view; }, get physical() { return physical; },
    gateRead: gate => { readGate = gate; }, gateSave: gate => { saveGate = gate; }, fail: () => { failSave = true; },
    retire: () => { activeOwner = {}; }, external: () => { physical = { ...physical, version: "external" }; },
    corrupt: callback => { corrupt = callback; }, replace: source => { view = state(source); } };
}
const plan = (snapshot, source) => ({ source, selected: snapshot.selected, names: [snapshot.selected], description: "Edit one field", edit: { from: 0, to: snapshot.source.length, insert: source } });

test("a second queued user intent plans from the first confirmed source and version", async () => {
  const f = fixture(), gate = deferred(), seen = []; f.gateSave(gate);
  const first = f.context.mutate(snapshot => { seen.push(snapshot.source); return plan(snapshot, "two"); });
  const second = f.context.mutate(snapshot => { seen.push(snapshot.source); return plan(snapshot, snapshot.source + " three"); });
  await new Promise(setImmediate); assert.equal(f.context.pending, true); assert.equal(f.context.snapshot().source, "one"); assert.equal(f.context.current(), true);
  gate.resolve(); assert.equal((await first).source, "two"); assert.equal((await second).source, "two three");
  assert.deepEqual(seen, ["one", "two"]); assert.deepEqual(f.calls, [["read", "one", "1"], ["write", "two", "1"], ["read", "two", "2"], ["write", "two three", "2"]]);
  assert.equal(f.context.pending, false); assert.equal(f.context.snapshot().source, "two three");
});

test("closing the popover drains already submitted edits and refuses later callbacks", async () => {
  const f = fixture(), gate = deferred(); f.gateRead(gate);
  const write = f.context.mutate(snapshot => plan(snapshot, "two")); const closed = f.context.close();
  await assert.rejects(f.context.mutate(snapshot => plan(snapshot, "late")), /changed/); gate.resolve();
  await write; await closed; assert.equal(f.physical.source, "two"); assert.equal(f.events.filter(event => event.type === "closed").length, 1);
});

test("file or root retirement during physical preflight refuses without staging source", async () => {
  const f = fixture(), gate = deferred(); f.gateRead(gate);
  const write = f.context.mutate(snapshot => plan(snapshot, "two")); await new Promise(setImmediate); f.retire(); gate.resolve();
  await assert.rejects(write, /changed/); assert.equal(f.calls.some(call => call[0] === "write"), false); assert.equal(f.view.data.source, "one");
});

test("a physical version conflict cancels queued intents without adopting external bytes", async () => {
  const f = fixture(), gate = deferred(); f.gateRead(gate);
  const first = f.context.mutate(snapshot => plan(snapshot, "two")), second = f.context.mutate(snapshot => plan(snapshot, "three"));
  const refused = Promise.allSettled([first, second]); await new Promise(setImmediate); f.external(); gate.resolve();
  assert.ok((await refused).every(result => result.status === "rejected")); assert.equal(f.calls.some(call => call[0] === "write"), false); assert.equal(f.context.current(), false);
});

test("failed saves retain staged source and never replay or roll it back", async () => {
  const f = fixture(); f.fail(); const first = f.context.mutate(snapshot => plan(snapshot, "two")), second = f.context.mutate(snapshot => plan(snapshot, "three"));
  assert.ok((await Promise.allSettled([first, second])).every(result => result.status === "rejected"));
  assert.equal(f.view.data.source, "two"); assert.equal(f.physical.source, "one"); assert.equal(f.calls.filter(call => call[0] === "write").length, 1); assert.equal(f.context.current(), false);
});

test("an invalid local draft can be corrected in the same panel without a source write", async () => {
  const f = fixture(); await assert.rejects(f.context.mutate(() => { throw Error("Enter a whole number"); }), /whole number/);
  assert.deepEqual(f.calls, []); assert.equal(f.context.current(), true); await f.context.mutate(snapshot => plan(snapshot, "corrected")); assert.equal(f.physical.source, "corrected");
});

test("a source span prepared for another baseline is rejected before physical access", async () => {
  const f = fixture(); await assert.rejects(f.context.mutate(snapshot => ({ ...plan(snapshot, "two"), edit: { from: 0, to: 0, insert: "two" } })), /no longer matches/);
  assert.deepEqual(f.calls, []); assert.equal(f.context.current(), true);
});

test("a redundant source action is a no-op and view navigation cannot masquerade as a write", async () => {
  const f = fixture(); await f.context.mutate(snapshot => plan(snapshot, snapshot.source)); assert.deepEqual(f.calls, []);
  await assert.rejects(f.context.mutate(snapshot => ({ ...plan(snapshot, snapshot.source), selected: "Other", names: ["Other"] })), /no longer matches/); assert.deepEqual(f.calls, []);
});

for (const [name, corrupt] of [
  ["source", value => ({ ...value, data: { ...value.data, source: "wrong" } })],
  ["saved version", (value, prior) => ({ ...value, data: { ...value.data, version: prior.data.version } })],
  ["BOM", value => ({ ...value, data: { ...value.data, hasBom: false } })],
  ["model source", value => ({ ...value, data: { ...value.data, model: { source: "wrong", view: name => ({ name }) } } })],
]) test("an acknowledgement with a different " + name + " never authorizes a second edit", async () => {
  const f = fixture(); f.corrupt(corrupt);
  const first = f.context.mutate(snapshot => plan(snapshot, "two")), second = f.context.mutate(snapshot => plan(snapshot, "three"));
  assert.ok((await Promise.allSettled([first, second])).every(result => result.status === "rejected")); assert.equal(f.calls.filter(call => call[0] === "write").length, 1);
});

test("disposal before a queued gesture reaches preflight prevents all writes", async () => {
  const f = fixture(), write = f.context.mutate(snapshot => plan(snapshot, "two")); f.context.dispose();
  await assert.rejects(write, /changed/); assert.deepEqual(f.calls, []); assert.equal(f.context.current(), false);
});

test("listener failure is reported without undoing an acknowledged source save", async () => {
  const f = fixture(), failure = Error("detached status control"); f.context.subscribe(event => { if (event.type === "saved") throw failure; });
  await f.context.mutate(snapshot => plan(snapshot, "two")); assert.equal(f.physical.source, "two"); assert.deepEqual(f.reports, [failure]); assert.equal(f.context.current(), true);
});

test("an owner replaced before another gesture is never refreshed into a new authority", async () => {
  const f = fixture(); f.replace("foreign"); assert.equal(f.context.current(), false);
  await assert.rejects(f.context.mutate(snapshot => plan(snapshot, "two")), /changed/); assert.deepEqual(f.calls, []); assert.equal(f.view.data.source, "foreign");
});

test("settled notifications expose pending false after both saves and correctable local errors", async () => {
  const f = fixture(), events = [];
  f.context.subscribe(event => events.push([event.type, f.context.pending]));
  await f.context.mutate(snapshot => plan(snapshot, "two"));
  assert.deepEqual(events, [["pending", true], ["saved", true], ["settled", false]]);
  events.length = 0;
  await assert.rejects(f.context.mutate(() => { throw Error("Local draft"); }), /Local draft/);
  assert.deepEqual(events, [["pending", true], ["error", true], ["settled", false]]);
  assert.equal(f.context.current(), true);
});

test("a readable readonly owner preserves passive navigation and refuses before planning or physical IO", async () => {
  const f = fixture(true); assert.equal(f.context.readOnly, true); assert.equal(f.context.current(), true); assert.equal(f.context.snapshot().selected, "Table");
  await assert.rejects(f.context.mutate(() => assert.fail("Readonly draft was planned")), /read-only/);
  assert.deepEqual(f.calls, []); assert.equal(f.context.current(), true); assert.equal(f.context.pending, false); assert.equal(f.context.error, null); assert.equal(f.physical.source, "one");
});
