import assert from "node:assert/strict";
import { test } from "node:test";
import { loadInlineApi, createInlineFixture, sampleSource } from "./bases-inline-dom-fixture.mjs";
const api = await loadInlineApi(null, 'export {baseResultsPage} from "./client/bases-inline-results"');
function fixture(t, source = sampleSource, readOnly = false) {
  const actions = [], f = createInlineFixture(t, api, api.baseResultsPage({ copy: () => actions.push("copy"), csv: () => actions.push("csv"), advanced: () => actions.push("advanced") }), { source, readOnly });
  return Object.assign(f, { actions, input: f.data("basesInlineLimit"), show: f.data("basesInlineShowAll") });
}
test("Results starts unlimited with the native number field and no maximum", t => {
  const f = fixture(t); assert.equal(f.input.value, ""); assert.equal(f.input.type, "number"); assert.equal(f.input.min, "1"); assert.equal(f.input.step, "1"); assert.equal(f.input.max, undefined); assert.equal(f.show.hidden, true); assert.equal(f.commits.length, 0);
});
test("Limits save immediately without replacing the focused input or opaque source", async t => {
  const f = fixture(t); f.input.focus(); f.input.value = "15000"; f.input.fire("input"); await f.drain();
  assert.equal(f.snapshot.model.view("Main").limit, 15000); assert.equal(f.doc.activeElement, f.input); assert.equal(f.data("basesInlineLimit"), f.input); assert.equal(f.show.hidden, false); assert.equal(f.commits.length, 1);
  assert.ok(f.source.includes("decimal: 1.234567890123456789")); assert.ok(f.source.endsWith("tail: {kept: 0012}\r\n"));
});
test("Zero and blank mean unlimited and redundant unlimited input writes nothing", async t => {
  const f = fixture(t); for (const text of ["0", ""]) { f.input.value = text; f.input.fire("input"); await f.drain(); }
  assert.equal(f.commits.length, 0); assert.equal(f.snapshot.model.view("Main").limit, null);
  f.input.value = "2"; f.input.fire("input"); await f.drain(); f.input.value = "0"; f.input.fire("input"); await f.drain();
  assert.equal(f.commits.length, 2); assert.equal(f.snapshot.model.view("Main").limit, null); assert.equal(f.show.hidden, true);
});
test("An earlier acknowledgement cannot overwrite a later queued zero draft", async t => {
  const f = fixture(t), release = f.hold(); f.input.focus(); f.input.value = "2"; f.input.fire("input"); f.input.value = "0"; f.input.fire("input");
  assert.equal(f.context.pending, true); assert.equal(f.show.hidden, true); release(); await f.drain();
  assert.equal(f.commits.length, 2); assert.equal(f.input.value, "0"); assert.equal(f.show.hidden, true); assert.equal(f.doc.activeElement, f.input); assert.equal(f.snapshot.model.view("Main").limit, null);
});
test("Negative and nonnumeric drafts remain correctable without a source write", async t => {
  const f = fixture(t); for (const text of ["-1", "nonsense"]) { f.input.value = text; f.input.fire("input"); await f.drain(); assert.equal(f.input.getAttribute("aria-invalid"), "true"); }
  assert.equal(f.commits.length, 0); f.input.value = "3"; f.input.fire("input"); await f.drain(); assert.equal(f.snapshot.model.view("Main").limit, 3); assert.equal(f.input.getAttribute("aria-invalid"), "false");
});
test("Show all closes its page and drains the accepted unlimited save", async t => {
  const f = fixture(t, sampleSource.replace("    type: table", "    type: table\r\n    limit: 3")); f.show.click(); await f.drain();
  assert.equal(f.stack.length, 0); assert.equal(f.snapshot.model.view("Main").limit, null); assert.equal(f.commits.length, 1);
});
for (const [marker, action] of [["basesInlineCopy", "copy"], ["basesInlineCsv", "csv"], ["basesAction", "advanced"]]) test(action + " closes before invoking its action without adding a review step", t => {
  const f = fixture(t); const button = marker === "basesAction" ? f.data(marker, "export") : f.data(marker); button.click(); assert.equal(f.stack.length, 0); assert.deepEqual(f.actions, [action]); assert.equal(f.commits.length, 0);
});
test("Enter closes even an invalid draft, while composition keeps the page", t => {
  const f = fixture(t); f.input.value = "-1"; f.input.fire("input"); f.input.fire("keydown", { key: "Enter", isComposing: true }); assert.equal(f.stack.length, 1);
  f.input.fire("keydown", { key: "Enter" }); assert.equal(f.stack.length, 0); assert.equal(f.commits.length, 0);
});
test("A retired source refuses held limit callbacks", async t => {
  const f = fixture(t); f.retire(); f.input.value = "9"; f.input.fire("input"); await f.drain(); assert.equal(f.commits.length, 0); assert.equal(f.source, sampleSource);
});
test("Readonly Results disables only limit mutations and keeps Copy, CSV and advanced export reachable", async t => {
  const f = fixture(t, sampleSource, true); assert.equal(f.context.readOnly, true); assert.equal(f.input.disabled, true); assert.equal(f.show.disabled, true); assert.equal(f.show.hidden, true);
  f.input.value = "7"; f.input.fire("input"); f.show.fire("click"); await f.drain(); assert.equal(f.commits.length, 0); assert.equal(f.stack.length, 1);
  for (const key of ["basesInlineCopy", "basesInlineCsv"]) assert.equal(f.data(key).disabled, false);
  assert.equal(f.data("basesAction", "export").disabled, false); f.data("basesInlineCopy").click(); assert.deepEqual(f.actions, ["copy"]); assert.equal(f.commits.length, 0);
});
