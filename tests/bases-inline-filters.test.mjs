import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDocument } from "yaml";
import { all, byData, createInlineFixture, loadInlineApi, sampleSource } from "./bases-inline-dom-fixture.mjs";

const api = await loadInlineApi(null, 'export {baseFiltersPage} from "./client/bases-inline-filters";export {readBaseInlineFilterState} from "./client/bases-inline-filter-plan";', { editorBoundary: true });
const source = sampleSource.replace("views:", 'filters: file.ext == "md" # global kept\r\nviews:').replace('    groupBy: {property: note.status, direction: DESC}', '    filters: status == "open" # view kept\r\n    groupBy: {property: note.status, direction: DESC}');
const data = source => parseDocument(source.replace(/^\uFEFF/, ""), { intAsBigInt: true }).toJS();
const fixture = (t, options = {}) => createInlineFixture(t, api, api.baseFiltersPage(), { source, ...options });
const scope = (f, name = "view") => f.data("basesFilterScope", name);
const inputs = (f, name = "view") => all(scope(f, name)).filter(node => Object.hasOwn(node.dataset ?? {}, "basesFilterValue"));
const rows = (f, name = "view") => all(scope(f, name)).filter(node => Object.hasOwn(node.dataset ?? {}, "basesFilterNode"));
const add = (f, kind = "condition", name = "view") => all(scope(f, name)).find(node => node.dataset?.basesFilterAdd === kind);
const set = async (f, input, value) => { input.focus(); f.setValue(input, value); input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.drain(); };
const firstExpression = tree => typeof tree === "string" ? tree : firstExpression(Object.values(tree)[0][0]);

test("Filter opens passively with All views collapsed and This view expanded, retaining the exact source and widgets", t => {
  const f = fixture(t); assert.equal(scope(f, "global").querySelector(".bases-toolbar-section-content").hidden, true); assert.equal(scope(f).querySelector(".bases-toolbar-section-content").hidden, false);
  assert.equal(inputs(f)[0].tagName, "DIV"); assert.equal(inputs(f)[0].getAttribute("contenteditable"), "true"); assert.equal("value" in inputs(f)[0], false); assert.equal(f.value(inputs(f)[0]), "open"); assert.equal(f.source, source); assert.equal(f.commits.length, 0); assert.equal(f.calls.length, 0); assert.deepEqual(f.reports, []);
});
test("an accepted Text widget change saves inline and keeps the same focused input through repeated own acknowledgements", async t => {
  const f = fixture(t), input = inputs(f)[0]; input.focus(); input.blur(); await f.drain(); assert.equal(f.source, source); assert.equal(f.commits.length, 0);
  await set(f, input, "closed λ"); assert.equal(inputs(f)[0], input); assert.equal(f.document.activeElement, input); assert.match(firstExpression(data(f.source).views[0].filters), /"closed λ"/); assert.equal(f.commits.length, 1);
  await set(f, input, "open"); assert.equal(inputs(f)[0], input); assert.equal(f.document.activeElement, input); assert.equal(f.commits.length, 2); assert.ok(f.source.includes('filters: file.ext == "md" # global kept')); assert.ok(f.source.includes("integer: 9007199254740993")); assert.deepEqual(f.reports, []);
});
test("rapid numeric intents including a return to the original value compose against fresh own acknowledgements", async t => {
  const numeric = source.replace('status == "open" # view kept', 'amount >= 2 # view kept'), f = fixture(t, { source: numeric }), input = inputs(f)[0], release = f.hold(); assert.equal(input.type, "number"); input.focus();
  input.value = "3"; input.fire("keydown", { key: "Enter" }); input.value = "2"; input.fire("keydown", { key: "Enter" }); assert.equal(input.readOnly, false); assert.equal(f.context.pending, true); release(); await f.drain();
  assert.equal(f.commits.length, 2); assert.match(firstExpression(data(f.source).views[0].filters), />= 2$/); assert.equal(f.document.activeElement, input); assert.equal(inputs(f)[0], input); assert.deepEqual(f.reports, []);
});
test("the real Checkbox widget change saves a boolean rather than display text", async t => {
  const inputSource = source.replace('status == "open" # view kept', 'done == false # view kept'), f = fixture(t, { source: inputSource }), input = inputs(f)[0]; assert.equal(input.type, "checkbox"); assert.equal(input.checked, false); input.click(); await f.drain();
  assert.match(firstExpression(data(f.source).views[0].filters), /== true$/); assert.equal(f.commits.length, 1); assert.equal(inputs(f)[0], input); assert.deepEqual(f.reports, []);
});
test("Date comparisons use the assigned native Date widget and date() expression rather than string comparison", async t => {
  const inputSource = source.replace('status == "open" # view kept', 'note.date >= date("2026-11-29") # view kept'), f = fixture(t, { source: inputSource }), input = inputs(f)[0]; assert.equal(input.type, "date"); input.focus(); input.blur(); await f.drain(); assert.equal(f.source, inputSource);
  await set(f, input, "2026-11-30"); assert.match(firstExpression(data(f.source).views[0].filters), />= date\("2026-11-30"\)$/); assert.equal(f.commits.length, 1); assert.equal(api.queryBase({ text: f.source, files: f.files, context: f.snapshot.context, view: "Main", search: "", page: 0 }).rows.length, 1);
});
test("authored datetime offset projections remain byte-exact and Escape cannot remove their source-edit protection", async t => {
  const inputSource = source.replace('status == "open" # view kept', 'note.date >= date("2026-11-29T13:14:15+02:00") # view kept'), f = fixture(t, { source: inputSource, types: { "note.date": "datetime" } }), input = inputs(f)[0]; assert.equal(input.type, "datetime-local"); input.focus(); input.blur(); await f.drain(); assert.equal(f.source, inputSource);
  input.focus(); input.value = "2026-11-30T13:14"; input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.commits.length, 0); assert.match(f.errors.join(" "), /Source|source/); input.fire("keydown", { key: "Escape" }); assert.equal(input.value, "2026-11-29T13:14:15"); input.value = "2026-12-01T13:14"; input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.source, inputSource); assert.equal(f.commits.length, 0);
});
test("blank conditions and groups remain local until meaningful; an empty-check operator persists immediately", async t => {
  const f = fixture(t); add(f).click(); add(f, "group").click(); await f.drain(); assert.equal(f.commits.length, 0); const blank = rows(f).find(node => !node.classList.contains("mod-group") && node.querySelector?.(".combobox-button-label")?.textContent === ""); assert.ok(blank);
  const picker = byData(blank, "basesFilterProperty"); picker.click(); const choice = all(f.document.body).find(node => node.dataset?.basesPickerChoice === "note.extra" && node.checkVisibility()); choice.click(); await f.drain(); assert.equal(f.commits.length, 0);
  const operator = byData(blank, "basesFilterOperator"); operator.value = "empty"; operator.fire("change"); await f.drain(); assert.equal(f.commits.length, 1); assert.match(JSON.stringify(data(f.source).views[0].filters), /isEmpty/); assert.equal(JSON.stringify(data(f.source).views[0].filters).includes('"expression":""'), false);
});
test("nested group conjunctions, Alt reorder and moving a condition to All views use actual tree ownership", async t => {
  // Use YAML's ordinary quoted expression encoding, not HTML or executable input.
  const inputSource = source.replace('status == "open" # view kept', JSON.stringify({ and: ["amount >= 1", { or: ['status == "open"', "done == false"] }] }) + ' # view kept'), f = fixture(t, { source: inputSource });
  const conjunctions = all(scope(f)).filter(node => Object.hasOwn(node.dataset ?? {}, "basesFilterConjunction")); conjunctions[1].value = "not"; conjunctions[1].fire("change"); await f.drain(); assert.ok(data(f.source).views[0].filters.and[1].not);
  const condition = rows(f).find(node => node.querySelector?.("[data-bases-filter-value]")?.value === "1"); condition.focus(); condition.fire("keydown", { key: "ArrowDown", altKey: true }); await f.drain(); assert.equal(typeof data(f.source).views[0].filters.and[0], "object");
  condition.fire("contextmenu", { clientX: 30, clientY: 50 }); f.data("menuTitle", "Move to All views").click(); await f.drain(); assert.match(JSON.stringify(data(f.source).filters), /amount/); assert.equal(JSON.stringify(data(f.source).views[0].filters).includes("amount"), false); assert.equal(scope(f, "global").querySelector(".bases-toolbar-section-content").hidden, false); assert.deepEqual(f.reports, []);
});
test("the actual advanced controller uses real State/history, buffers until blur, and persists invalid text with an inline error", async t => {
  const inputSource = source.replace('status == "open" # view kept', 'amount + 1 > 2 # view kept'), f = fixture(t, { source: inputSource }), editor = f.editors.find(view => view.contentDOM.checkVisibility()); assert.ok(editor); editor.focus();
  editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: "amount >" }, userEvent: "input.type" }); assert.equal(f.commits.length, 0); assert.equal(api.undoDepth(editor.state), 1); assert.equal(api.undo(editor), true); assert.equal(editor.state.doc.toString(), "amount + 1 > 2"); assert.equal(api.redo(editor), true); assert.equal(editor.state.doc.toString(), "amount >");
  editor.contentDOM.blur(); await f.drain(); assert.match(JSON.stringify(data(f.source).views[0].filters), /amount >/); assert.equal(f.commits.length, 1); assert.equal(editor.destroyed, false); assert.equal(f.editors[0], editor); assert.ok(all(scope(f)).some(node => node.classList?.contains("filter-row-error") && !node.hidden));
  editor.focus(); editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: "amount >= 1" } }); editor.contentDOM.blur(); await f.drain(); assert.equal(f.commits.length, 2); assert.equal(editor.destroyed, false); assert.equal(f.context.current(), true); assert.deepEqual(f.reports, []);
});
test("composition keeps both basic and advanced buffers unsaved until a later accepted field event", async t => {
  const f = fixture(t), input = inputs(f)[0]; input.focus(); input.fire("compositionstart"); f.setValue(input, "組み立て"); assert.equal(input.fire("keydown", { key: "Enter", isComposing: true }).defaultPrevented, false); input.fire("change"); await f.drain(); assert.equal(f.commits.length, 0); input.fire("compositionend"); input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.commits.length, 1);
  add(f).click(); byData(rows(f).at(-1), "basesFilterAdvanced").click(); const editor = f.editors.at(-1); editor.contentDOM.fire("compositionstart"); editor.dispatch({ changes: { from: 0, insert: "amount >" } }); editor.contentDOM.blur(); await f.drain(); assert.equal(f.commits.length, 1); editor.contentDOM.fire("compositionend"); editor.focus(); editor.contentDOM.blur(); await f.drain(); assert.equal(f.commits.length, 2);
});
test("outside close flushes an advanced buffer through the actor, while dispose cancels unsubmitted text and retires its blur listener", async t => {
  const advancedSource = source.replace('status == "open" # view kept', 'amount + 1 > 2 # view kept'), f = fixture(t, { source: advancedSource }), editor = f.editors[0]; editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: "amount >= 1" } }); f.close("outside"); await f.drain(); assert.equal(f.commits.length, 1); assert.equal(editor.destroyed, true); assert.equal(f.context.isClosed, true);
  const g = fixture(t, { source: advancedSource }), other = g.editors[0]; other.dispatch({ changes: { from: 0, to: other.state.doc.length, insert: "amount >= 3" } }); g.close("dispose"); other.contentDOM.fire("blur"); await g.drain(); assert.equal(g.commits.length, 0); assert.equal(g.source, advancedSource); assert.equal(other.destroyed, true);
});
test("unsafe decimal and badInput drafts keep focus; Escape restores the acknowledged value and clears the visible error without IO", async t => {
  const numeric = source.replace('status == "open" # view kept', 'amount >= 2 # view kept'), f = fixture(t, { source: numeric }), input = inputs(f)[0]; input.focus(); input.value = "9007199254740993"; input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.document.activeElement, input); assert.equal(f.source, numeric); assert.equal(f.calls.length, 0);
  input.value = "0.10000000000000001"; input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.calls.length, 0); assert.match(f.errors.join(" "), /precision/);
  input.value = ""; input.validity.badInput = true; input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.calls.length, 0); assert.equal(input.fire("keydown", { key: "Escape" }).defaultPrevented, true); assert.equal(input.value, "2"); assert.equal(input.validity.badInput, false); assert.ok(all(scope(f)).filter(node => node.classList?.contains("filter-row-error")).every(node => node.hidden));
});
test("a Source-only global scope remains exact while the independent current-view filter remains editable", async t => {
  const anchored = source.replace('file.ext == "md" # global kept', '&kept {and: ["true", "amount >"]} # global kept'), f = fixture(t, { source: anchored }); assert.ok(f.data("basesFilterSourceOnly")); await set(f, inputs(f)[0], "closed"); assert.equal(f.commits.length, 1); assert.ok(f.source.includes('filters: &kept {and: ["true", "amount >"]} # global kept')); assert.deepEqual(f.reports, []);
});
test("held physical conflicts and retired owners retain refused buffers without adopting a newer source", async t => {
  const f = fixture(t), input = inputs(f)[0], release = f.hold(); input.focus(); f.setValue(input, "refused"); input.fire("keydown", { key: "Enter" }); await Promise.resolve(); const external = source + "# external owned write\r\n"; f.state.physical = { ...f.state.physical, source: external, version: "external" }; release(); await f.drain(); assert.equal(f.commits.length, 0); assert.equal(f.source, external); assert.equal(inputs(f)[0], input); assert.equal(f.value(input), "refused"); assert.ok(f.context.error);
  const g = fixture(t), old = inputs(g)[0], done = g.hold(); g.setValue(old, "retired"); old.fire("keydown", { key: "Enter" }); await Promise.resolve(); g.retire(); done(); await g.drain(); assert.equal(g.commits.length, 0); assert.equal(g.source, source); assert.deepEqual(g.reports, []);
});
test("later focus gestures survive a held successful save, and readonly/disposed retained controls cannot mutate", async t => {
  const f = fixture(t), input = inputs(f)[0], release = f.hold(), other = f.document.createElement("input"); f.document.body.append(other); input.focus(); f.setValue(input, "closed"); input.fire("keydown", { key: "Enter" }); other.click(); release(); await f.drain(); assert.equal(f.document.activeElement, other); assert.equal(inputs(f)[0], input); assert.equal(f.commits.length, 1);
  f.readonly(); f.setValue(input, "blocked"); input.fire("keydown", { key: "Enter" }); await f.drain(); assert.equal(f.commits.length, 1); const held = add(f); f.close("dispose"); held.click(); input.fire("blur"); await f.drain(); assert.equal(f.commits.length, 1); assert.deepEqual(f.reports, []);
});
test("ordinary Filter Text is a multiline contenteditable with bounded plain paste and unclaimed Shift Enter", async t => {
  const f = fixture(t), input = inputs(f)[0]; input.focus(); f.setValue(input, "Line one"); assert.equal(input.fire("keydown", { key: "Enter", shiftKey: true }).defaultPrevented, false); assert.equal(f.commits.length, 0);
  // Declared renderer editing boundary: native newline generation is covered by
  // the actual hidden-host scenario, not invented by this DOM model.
  f.setValue(input, "Line one\n"); const range = f.document.createRange(); range.setStart(input.firstChild, input.firstChild.textContent.length); range.collapse(true); f.document.getSelection().addRange(range);
  const pasted = input.fire("paste", { clipboardData: { getData: type => type === "text/plain" ? "Second λ" : '<img src="unsafe">' } }); assert.equal(pasted.defaultPrevented, true); assert.equal(f.value(input), "Line one\nSecond λ"); assert.equal(input.querySelector("img"), null); input.fire("keydown", { key: "Enter" }); await f.drain(); assert.match(firstExpression(data(f.source).views[0].filters), /Line one\\nSecond λ/); assert.equal(f.commits.length, 1); assert.equal(f.document.activeElement, input); assert.deepEqual(f.reports, []);
});
test("an initially read-only Filter page permits passive scope expansion but no field or callback mutation", async t => {
  const f = fixture(t, { readOnly: true }), input = inputs(f)[0]; assert.equal(f.context.current(), true); assert.equal(input.getAttribute("contenteditable"), "false"); assert.equal(byData(scope(f), "basesFilterProperty").getAttribute("aria-disabled"), "true"); scope(f, "global").querySelector(".bases-toolbar-section-header").click(); assert.equal(scope(f, "global").querySelector(".bases-toolbar-section-content").hidden, false);
  f.setValue(input, "forced"); input.fire("keydown", { key: "Enter" }); add(f).click(); await f.drain(); assert.equal(f.source, source); assert.equal(f.calls.length, 0); assert.equal(f.commits.length, 0); assert.deepEqual(f.reports, []);
});
