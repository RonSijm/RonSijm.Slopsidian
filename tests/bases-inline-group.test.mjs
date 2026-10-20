import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDocument } from "yaml";
import { all, byData, createInlineFixture, loadInlineApi, sampleSource } from "./bases-inline-dom-fixture.mjs";

const api = await loadInlineApi(null, 'export {baseGroupPage} from "./client/bases-inline-group";');
const data = source => parseDocument(source.replace(/^\uFEFF/, ""), { intAsBigInt: true }).toJS();
const manual = (values = '["open", "closed"]') => sampleSource.replace('    groupBy: {property: note.status, direction: DESC}\r\n', '    groupBy: {property: note.status, direction: DESC}\r\n    groupOrder: ' + values + '\r\n');
const file = (name, status, amount = 1, types = {}) => ({ path: name + ".md", name: name.split("/").at(-1) + ".md", basename: name.split("/").at(-1), extension: "md", stat: { ctime: 1, mtime: 1, size: 1 }, properties: { status, amount }, types, tags: [], links: [] });
const files = [file("A", "open", 1), file("B", "closed", 2), file("C", "waiting", 3)];
const fixture = (t, options = {}) => createInlineFixture(t, api, api.baseGroupPage(), { files, ...options });
const row = (f, value) => f.data("basesGroupValue", JSON.stringify(value === null ? ["null"] : [typeof value, value]));
const checkbox = (f, value) => byData(row(f, value), "basesGroupVisible");

test("Group opens passively and the real property combobox excludes aliases and native-ineligible file fields", async t => {
  const f = fixture(t); assert.equal(f.source, sampleSource); assert.equal(f.commits.length, 0); assert.equal(f.data("basesGroupDirection").textContent, "Descending");
  f.data("basesGroupProperty").click(); const choices = all(f.document.body).filter(node => Object.hasOwn(node.dataset ?? {}, "basesPickerChoice")).map(node => node.dataset.basesPickerChoice);
  assert.ok(choices.includes("note.status") && choices.includes("file.size")); assert.equal(choices.includes("note.aliases"), false); assert.equal(choices.includes("file.path"), false); assert.equal(choices.includes("file.name"), false); assert.equal(choices.includes("file.ctime"), false);
  f.label("Search group by").fire("keydown", { key: "Escape" }); await f.drain(); assert.equal(f.commits.length, 0); assert.deepEqual(f.reports, []);
});
test("first Manual selection writes an explicit empty allow-list while retaining the actual DESC direction", async t => {
  const f = fixture(t); await f.choose("basesGroupDirection", "MANUAL"); const view = data(f.source).views[0]; assert.deepEqual(view.groupOrder, []); assert.deepEqual(view.groupBy, { property: "note.status", direction: "DESC" });
  assert.equal(f.commits.length, 1); assert.equal(f.data("basesGroupToggleAll").textContent, "Show all"); assert.equal(checkbox(f, "open").checked, false); assert.equal(api.queryBase({ text: f.source, files, context: files[0], view: "Main", search: "", page: 0 }).rows.length, 0);
  assert.ok(f.source.includes("integer: 9007199254740993")); assert.ok(f.source.endsWith("tail: {kept: 0012}\r\n"));
});
test("automatic then Manual restores typed values only within the same property and preserves unrelated scalar lexemes", async t => {
  const source = manual('[false, 0x10, "16", null, "No value"]'), typedFiles = [file("A", false), file("B", 16), file("C", "16"), file("D", null)];
  const f = fixture(t, { source, files: typedFiles }); await f.choose("basesGroupDirection", "ASC"); assert.equal(data(f.source).views[0].groupOrder, undefined); await f.choose("basesGroupDirection", "MANUAL");
  assert.deepEqual(data(f.source).views[0].groupOrder, [false, 16n, "16", null, "No value"]); assert.deepEqual(f.snapshot.model.view("Main").groupOrder, [false, 16, "16", null, "No value"]); assert.equal(data(f.source).views[0].groupBy.direction, "ASC"); assert.equal(f.commits.length, 2); assert.ok(row(f, false) && row(f, 16) && row(f, "16") && row(f, null)); assert.ok(f.source.includes("integer: 9007199254740993")); assert.deepEqual(f.reports, []);
});
test("changing the property while Manual resets its order and cannot restore a prior property's cached values", async t => {
  const f = fixture(t, { source: manual() }); await f.choose("basesGroupDirection", "ASC"); await f.choose("basesGroupProperty", "note.amount"); await f.choose("basesGroupDirection", "MANUAL");
  assert.equal(data(f.source).views[0].groupBy.property, "note.amount"); assert.deepEqual(data(f.source).views[0].groupOrder, []); assert.ok(row(f, 1) && row(f, 2)); assert.equal(row(f, "open"), undefined);
});
test("two rapid visibility intents compose by typed identity against fresh acknowledgements", async t => {
  const f = fixture(t, { source: manual() }), release = f.hold(); checkbox(f, "open").click(); checkbox(f, "closed").click(); assert.equal(f.context.pending, true); assert.equal(checkbox(f, "open").checked, false); assert.equal(checkbox(f, "closed").checked, false);
  release(); await f.drain(); assert.deepEqual(data(f.source).views[0].groupOrder, []); assert.equal(f.commits.length, 2); assert.equal(checkbox(f, "open").checked, false); assert.equal(checkbox(f, "closed").checked, false); assert.deepEqual(f.reports, []);
});
test("Add group uses the actual typed input and Enter acknowledgement, and adding an already visible value is a byte-exact no-op", async t => {
  const f = fixture(t, { source: manual() }); f.data("basesGroupAdd").click(); const input = f.data("basesGroupAddValue"); assert.equal(input.tagName, "DIV"); assert.equal(input.getAttribute("contenteditable"), "true"); assert.equal("value" in input, false); f.setValue(input, "Future λ"); input.fire("keydown", { key: "Enter" }); await f.drain();
  assert.deepEqual(data(f.source).views[0].groupOrder, ["open", "closed", "Future λ"]); assert.equal(f.data("basesGroupAddRow"), undefined); assert.equal(row(f, "Future λ").querySelector(".bases-group-row-count").textContent, "0"); const source = f.source, version = f.snapshot.version;
  f.data("basesGroupAdd").click(); f.setValue(f.data("basesGroupAddValue"), "Future λ"); f.data("basesGroupAddValue").fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.source, source); assert.equal(f.snapshot.version, version); assert.equal(f.commits.length, 1);
});
test("unsafe and native badInput numbers retain the draft; Escape cancels with no IO and returns to Add", async t => {
  const f = fixture(t, { source: manual().replace("property: note.status", "property: note.amount") }); f.data("basesGroupAdd").click(); const input = f.data("basesGroupAddValue"); assert.equal(input.type, "number"); input.value = "9007199254740993"; input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.commits.length, 0); assert.equal(f.document.activeElement, input); assert.match(f.errors.join(" "), /unsafe|safe|number/i);
  input.value = "0.10000000000000001"; input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.calls.length, 0); assert.match(f.errors.join(" "), /precision/);
  input.value = ""; input.validity.badInput = true; input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.calls.length, 0); const event = input.fire("keydown", { key: "Escape" }); assert.equal(event.defaultPrevented, true); assert.equal(f.document.activeElement, f.data("basesGroupAdd")); assert.equal(f.source, manual().replace("property: note.status", "property: note.amount"));
});
test("Alt reorder keeps the same row, uses its typed identity, and never steals a later user's focus after a held acknowledgement", async t => {
  const f = fixture(t, { source: manual() }), open = row(f, "open"); open.focus(); open.fire("keydown", { key: "ArrowDown", altKey: true }); await f.drain(); assert.deepEqual(data(f.source).views[0].groupOrder, ["closed", "open"]); assert.equal(row(f, "open"), open); assert.equal(f.document.activeElement, open);
  const release = f.hold(), other = f.document.createElement("input"); f.document.body.append(other); open.fire("keydown", { key: "ArrowUp", altKey: true }); other.click(); release(); await f.drain(); assert.deepEqual(data(f.source).views[0].groupOrder, ["open", "closed"]); assert.equal(f.document.activeElement, other); assert.deepEqual(f.reports, []);
});
test("a linked query context is used for group discovery rather than a fabricated base-file context", t => {
  const groupedFiles = [file("Rows/A", "owned"), file("Elsewhere/B", "foreign")], source = manual('[]').replace("views:", 'filters: file.folder == this.file.folder\r\nviews:');
  const f = fixture(t, { source, files: groupedFiles, context: groupedFiles[0] }); assert.ok(row(f, "owned")); assert.equal(row(f, "foreign"), undefined); assert.equal(f.commits.length, 0);
});
test("held physical conflict keeps the exact newer bytes and the refused Add draft without a false save", async t => {
  const f = fixture(t, { source: manual() }), release = f.hold(); f.data("basesGroupAdd").click(); const input = f.data("basesGroupAddValue"); f.setValue(input, "Retained draft"); input.fire("keydown", { key: "Enter" }); await Promise.resolve();
  const external = f.source + "# external exact\r\n"; f.state.physical = { ...f.state.physical, source: external, version: "outside" }; release(); await f.drain(); assert.equal(f.source, external); assert.equal(f.commits.length, 0); assert.equal(f.data("basesGroupAddValue"), input); assert.equal(f.value(input), "Retained draft"); assert.ok(f.context.error); assert.deepEqual(f.reports, []);
});
test("read-only and retired owners reject controls and held operations without authoring IO", async t => {
  const f = fixture(t, { source: manual() }); f.readonly(); checkbox(f, "open").click(); await f.drain(); assert.equal(f.commits.length, 0); assert.equal(f.calls.length, 0); assert.equal(f.source, manual());
  const g = fixture(t, { source: manual() }), release = g.hold(); checkbox(g, "open").click(); await Promise.resolve(); g.retire(); release(); await g.drain(); assert.equal(g.commits.length, 0); assert.equal(g.source, manual()); assert.ok(g.context.error);
});
test("unsupported date groups refuse Manual and a failed acknowledgement cannot be reused by another edit", async t => {
  const dateSource = sampleSource.replace("property: note.status", "property: note.date"), dateFile = { ...files[0], properties: { ...files[0].properties, date: "2026-11-30" }, types: { date: "date" } }, f = fixture(t, { source: dateSource, files: [dateFile] }); await f.choose("basesGroupDirection", "MANUAL"); assert.equal(f.source, dateSource); assert.equal(f.commits.length, 0); assert.match(f.errors.join(" "), /date|link|source/i);
  const g = fixture(t, { source: manual() }); g.state.confirm = false; checkbox(g, "open").click(); await g.drain(); assert.equal(g.commits.length, 1); const actual = g.source; checkbox(g, "closed").click(); await g.drain(); assert.equal(g.source, actual); assert.equal(g.commits.length, 1); assert.ok(g.context.error);
});
test("Text Add group preserves multiline plain text, composing input and Shift Enter through the real helper", async t => {
  const f = fixture(t, { source: manual() }); f.data("basesGroupAdd").click(); const input = f.data("basesGroupAddValue"); input.fire("compositionstart"); f.setValue(input, "Line one"); input.fire("keydown", { key: "Enter", isComposing: true }); await f.drain(); assert.equal(f.commits.length, 0); input.fire("compositionend"); assert.equal(input.fire("keydown", { key: "Enter", shiftKey: true }).defaultPrevented, false);
  f.setValue(input, "Line one\n"); const range = f.document.createRange(); range.setStart(input.firstChild, input.firstChild.textContent.length); range.collapse(true); f.document.getSelection().addRange(range); input.fire("paste", { clipboardData: { getData: type => type === "text/plain" ? "Second λ" : "<b>ignored</b>" } }); assert.equal(f.value(input), "Line one\nSecond λ"); input.fire("keydown", { key: "Enter" }); await f.drain(); assert.deepEqual(data(f.source).views[0].groupOrder, ["open", "closed", "Line one\nSecond λ"]); assert.equal(f.commits.length, 1); assert.deepEqual(f.reports, []);
});
test("initial readonly ownership stays valid for passive display while all Group authoring remains inert", async t => {
  const f = fixture(t, { source: manual(), readOnly: true }); assert.equal(f.context.current(), true); assert.equal(f.data("basesGroupProperty").getAttribute("aria-disabled"), "true"); assert.equal(checkbox(f, "open").disabled, true); assert.equal(f.data("basesGroupAdd").disabled, true); checkbox(f, "open").fire("change"); f.data("basesGroupAdd").fire("click"); await f.drain(); assert.equal(f.source, manual()); assert.equal(f.calls.length, 0); assert.equal(f.commits.length, 0); assert.deepEqual(f.reports, []);
});
test("only a locally owned visible grip can initiate a group reorder, and retirement cancels its drop", async t => {
  const f = fixture(t, { source: manual() }), open = row(f, "open"), closed = row(f, "closed"); closed.fire("drop", { dataTransfer: { getData: () => "owned" } }); await f.drain(); assert.equal(f.commits.length, 0);
  byData(open, "basesGroupGrip").fire("dragstart", { dataTransfer: { setData() {} } }); closed.fire("drop"); await f.drain(); assert.deepEqual(data(f.source).views[0].groupOrder, ["closed", "open"]); assert.equal(f.commits.length, 1);
  byData(closed, "basesGroupGrip").fire("dragstart", { dataTransfer: { setData() {} } }); f.retire(); open.fire("drop"); await f.drain(); assert.equal(f.commits.length, 1); assert.deepEqual(f.reports, []);
});
