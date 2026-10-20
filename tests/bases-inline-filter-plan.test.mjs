import assert from "node:assert/strict";
import { after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseDocument } from "yaml";
import { errorLogStub } from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
await mkdir(join(root, ".runtime"), { recursive: true });
const directory = await mkdtemp(join(root, ".runtime/bases-inline-filter-plan-tests-")), output = join(directory, "api.mjs");
await build({ stdin: { contents: 'export * from "./client/bases-inline-filter-plan";export {readBaseFilterState,planBaseFilters} from "./client/bases-filters";export {BaseDocument,queryBase} from "./client/bases-model";', resolveDir: root }, outfile: output, platform: "node", format: "esm", bundle: true, packages: "external", logLevel: "silent", plugins: [errorLogStub, { name: "inline-filter-pure-boundary", setup(builder) { builder.onResolve({ filter: /^\.\/ui$/ }, () => ({ path: "ui", namespace: "inline-filter-pure" })); builder.onLoad({ filter: /.*/, namespace: "inline-filter-pure" }, () => ({ contents: "export class Modal {} export class Notice {}" })); } }] });
const { readBaseInlineFilterState: read, planBaseInlineFilters: plan, baseInlineFilterValue: value, readBaseFilterState: strictRead, planBaseFilters: strictPlan, BaseDocument, queryBase } = await import(pathToFileURL(output).href);
after(async () => { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/bases-inline-filter-plan-tests-[^/]+$/); await rm(directory, { recursive: true }); });
const expression = expression => ({ kind: "expression", expression }), group = (operator, ...children) => ({ kind: "group", operator, children });
const source = '\uFEFF# exact owner λ\r\nopaque: &keep {integer: 9007199254740993, decimal: 1.234567890123456789}\r\ncopy: *keep\r\nfilters: file.ext == "md" # global\r\nviews:\r\n  - type: table\r\n    name: Main\r\n    order: [file.name, note.amount]\r\n    filters: amount > 0 # view\r\n    future: [true,false]\r\n  - type: list\r\n    name: Other\r\n    order: [file.name]\r\ntail: {kept: true}\r\n';
const data = source => parseDocument(source.replace(/^\uFEFF/, ""), { intAsBigInt: true }).toJS({ maxAliasCount: 32 });
const proved = (before, result) => { assert.equal(result.source, before.slice(0, result.edit.from) + result.edit.insert + before.slice(result.edit.to)); let rebuilt = before; for (const edit of [...result.edits].sort((a, b) => b.from - a.from)) rebuilt = rebuilt.slice(0, edit.from) + edit.insert + rebuilt.slice(edit.to); assert.equal(rebuilt, result.source); assert.equal(result.source.startsWith("\uFEFF"), true); assert.equal(result.source.replaceAll("\r\n", "").includes("\n"), false); assert.ok(Object.isFrozen(result) && Object.isFrozen(result.edits)); return result; };

test("the raw reader retains valid, invalid and empty expressions without treating source text as code", () => {
  for (const text of ['amount > 0', 'amount >', '', 'globalThis.compromised = true']) {
    const input = source.replace('amount > 0 # view', JSON.stringify(text) + ' # view'), state = read(input, "Main");
    assert.equal(state.view.editable, true); assert.deepEqual(state.view.draft, expression(text)); assert.equal(globalThis.compromised, undefined);
  }
});
test("advanced invalid text saves only the proved filter scalar and the real query reports an inert error", () => {
  const result = proved(source, plan(source, "Main", { view: expression("amount >") }));
  assert.equal(result.source, source.replace("amount > 0 # view", '"amount >" # view')); assert.equal(data(result.source).opaque.integer, 9007199254740993n);
  const file = { path: "A.md", name: "A.md", basename: "A", extension: "md", stat: { ctime: 1, mtime: 1, size: 1 }, properties: { amount: 4 }, tags: [], links: [] }, resultQuery = queryBase({ text: result.source, files: [file], context: file, view: "Main", search: "", page: 0 });
  assert.equal(resultQuery.rows.length, 0); assert.match(resultQuery.errors.join(" "), /filter|expression|expected|unexpected/i); assert.equal(new BaseDocument(result.source).source, result.source);
});
test("a later acknowledged invalid expression remains editable and can be corrected through the same raw planner", () => {
  const invalid = plan(source, "Main", { view: expression("amount >") }).source;
  assert.equal(strictRead(invalid, "Main").view.editable, false); const fixed = proved(invalid, plan(invalid, "Main", { view: expression("amount >= 2") })); assert.deepEqual(read(fixed.source, "Main").view.draft, expression("amount >= 2"));
});
test("empty raw formula data is distinct from removing the complete filter scope", () => {
  const empty = proved(source, plan(source, "Main", { view: expression("") })); assert.equal(data(empty.source).views[0].filters, "");
  const removed = proved(empty.source, plan(empty.source, "Main", { view: null })); assert.equal(data(removed.source).views[0].filters, null); assert.match(removed.source, /filters: null # view/);
});
test("nested AND OR NOT trees retain invalid expression strings and typed compiler output exactly", () => {
  const next = group("not", expression('note["literal λ"] == "# true"'), group("or", expression("amount >"), expression("false")));
  const result = proved(source, plan(source, "Main", { view: next })); assert.deepEqual(read(result.source, "Main").view.draft, next); assert.deepEqual(data(result.source).views[0].filters, value(next));
});
test("two previously absent filter fields sharing an insertion boundary preserve view and root ownership", () => {
  const input = '\uFEFF# shared\r\nviews:\r\n  - type: table\r\n    name: Main\r\n    order: [file.name]\r\n', result = proved(input, plan(input, "Main", { global: expression("global >"), view: expression("view >") }));
  assert.equal(data(result.source).filters, "global >"); assert.equal(data(result.source).views[0].filters, "view >"); assert.deepEqual(Object.keys(data(result.source)), ["views", "filters"]);
});
test("placeholder-like authored strings cannot cascade into another expression while restoring raw data", () => {
  const input = source.replace('file.ext == "md" # global', JSON.stringify('"inline-filter-1"') + ' # global'), next = group("and", expression('"inline-filter-0"'), expression('"inline-filter-1"'), expression("amount >"));
  const result = proved(input, plan(input, "Main", { global: next, view: expression('"inline-filter-2"') })); assert.deepEqual(read(result.source, "Main").global.draft, next); assert.deepEqual(read(result.source, "Main").view.draft, expression('"inline-filter-2"'));
});
test("no-op raw changes refuse a plan and never materialize absent defaults", () => {
  assert.throws(() => plan(source, "Main", { view: expression("amount > 0") }), /Change|filter/i);
  const input = '\uFEFFviews:\r\n  - type: table\r\n    name: Main\r\n'; assert.throws(() => plan(input, "Main", { global: null, view: null }), /Change|filter/i); assert.equal(data(input).filters, undefined);
});
test("raw expression shape, Unicode and work budgets are validated independently of parser validity", () => {
  for (const next of [expression("x".repeat(4097)), expression("\ud800"), expression("a\0b"), { kind: "expression", expression: "true", extra: true }]) assert.throws(() => plan(source, "Main", { view: next }));
  const cycle = group("and"); cycle.children.push(cycle); assert.throws(() => plan(source, "Main", { view: cycle }));
  assert.throws(() => plan(source, "Main", { view: group("and", ...Array.from({ length: 65 }, () => expression("true"))) }), /64|entries|levels/);
});
test("commented or anchored filter collections stay Source-only while an independent scope remains editable", () => {
  const input = source.replace('file.ext == "md" # global', '{and: ["true", # internal\r\n  "amount >"]} # global');
  assert.equal(read(input, "Main").global.editable, false); assert.throws(() => plan(input, "Main", { global: null }), /comment|source|filter/i);
  const result = proved(input, plan(input, "Main", { view: expression("amount >") })); assert.equal(result.source, input.replace('amount > 0 # view', '"amount >" # view'));
});
test("strict historical review APIs continue to reject invalid expressions", () => {
  assert.throws(() => strictPlan(source, "Main", { view: expression("amount >") })); assert.equal(strictRead(source.replace('amount > 0 # view', '"amount >" # view'), "Main").view.editable, false);
});
test("unsupported, ambiguous and implicit view ownership cannot acquire a raw filter edit", () => {
  for (const input of [source.replace("type: table", "type: future-layout"), source.replace("name: Other", "name: MAIN"), '\uFEFFfilters: "true"\r\n']) assert.throws(() => plan(input, "Main", { view: expression("amount >") }));
});
