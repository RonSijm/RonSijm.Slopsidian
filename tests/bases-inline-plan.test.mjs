import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { parseDocument } from "yaml";
const root = fileURLToPath(new URL("../", import.meta.url)); let directory, plan, layout, BaseDocument, queryBase;
before(async () => { directory = await mkdtemp(join(root, ".runtime/bases-inline-plan-tests-")); const output = join(directory, "module.mjs"); await build({ stdin: { contents: 'export {planBaseInlineViewFields,planBaseInlineLayoutOptions} from "./client/bases-inline-plan";export {BaseDocument,queryBase} from "./client/bases-model";', resolveDir: root, loader: "ts" }, outfile: output, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent" }); ({ planBaseInlineViewFields: plan, planBaseInlineLayoutOptions: layout, BaseDocument, queryBase } = await import(pathToFileURL(output).href)); });
after(async () => { if (directory) await rm(directory, { recursive: true }); });
const eol = "\r\n", source = ["\ufeff# exact λ", "future: &f {integer: 9007199254740993, decimal: 0.123456789012345678901}", "copy: *f", "views:", "  - type: table # keep layout comment", "    name: Main", "    order: [file.name, note.status]", "    groupBy: {property: note.status, direction: DESC, future: 0010}", "    groupOrder: [open, false, null]", "    rowHeight: medium", "    cardSize: 220", "    markers: bullet", "    unknown: {keep: *f}", "  - type: list", "    name: Other", "    future: 0002", "tail: unchanged", ""].join(eol);
const data = text => parseDocument(text.replace(/^\ufeff/, ""), { intAsBigInt: true }).toJS();
function proof(input, output) { assert.equal(input.slice(0, output.edit.from) + output.edit.insert + input.slice(output.edit.to), output.source); assert.equal(output.selected, "Main"); assert.deepEqual(output.names, ["Main", "Other"]); assert.equal(Object.isFrozen(output), true); assert.equal(Object.isFrozen(output.edit), true); assert.equal(new BaseDocument(output.source).source, output.source); for (const text of ["future: &f {integer: 9007199254740993, decimal: 0.123456789012345678901}", "copy: *f", "unknown: {keep: *f}", "    future: 0002", "tail: unchanged"]) assert.ok(output.source.includes(text), text); }
const file = (path, status) => ({ path, name: path, basename: path, extension: "md", stat: { size: 1, ctime: 0, mtime: 0 }, properties: { status }, tags: [], links: [] });
const query = text => { const files = [file("A.md", "open"), file("B.md", false), file("C.md", null)]; return queryBase({ text, files, context: files[0], view: "Main", search: "", page: 0 }); };

test("layout switches retain every old layout field, opaque token and BOM/CRLF", () => {
  for (const type of ["table", "list", "cards"]) { const initial = source.replace("type: table #", "type: " + (type === "table" ? "cards" : "table") + " #"), result = plan(initial, "Main", { type }); proof(initial, result); assert.equal(result.source, initial.replace(/type: (?:table|cards) #/, 'type: "' + type + '" #')); const view = data(result.source).views[0]; assert.equal(view.rowHeight, "medium"); assert.equal(view.cardSize, 220n); assert.equal(view.markers, "bullet"); assert.deepEqual(data(result.source).views[1], data(initial).views[1]); }
});
test("changing a manual grouping property resets the array to explicit all-hidden and keeps direction", () => {
  const result = plan(source, "Main", { groupBy: { property: "note.next", direction: "DESC" } }); proof(source, result); assert.equal(result.source, source.replace("property: note.status", 'property: "note.next"').replace("[open, false, null]", "[]")); assert.deepEqual(new BaseDocument(result.source).view("Main").groupOrder, []); assert.equal(query(result.source).total, 0);
});
test("automatic property changes keep automatic grouping without materializing a manual field", () => {
  const initial = source.replace("    groupOrder: [open, false, null]\r\n", ""), result = plan(initial, "Main", { groupBy: { property: "note.next", direction: "ASC" } }); proof(initial, result); assert.equal(result.source, initial.replace("property: note.status", 'property: "note.next"').replace("direction: DESC", 'direction: "ASC"')); assert.equal(result.source.includes("groupOrder:"), false);
});
test("same-property direction changes preserve the exact manual list and opaque group mapping", () => {
  const result = plan(source, "Main", { groupBy: { property: "status", direction: "ASC" } }); proof(source, result); assert.equal(result.source, source.replace("direction: DESC", 'direction: "ASC"')); assert.deepEqual(new BaseDocument(result.source).view("Main").groupOrder, ["open", false, null]);
});
test("manual-to-auto removes only groupOrder and preserves the actual ASC/DESC direction", () => {
  const result = plan(source, "Main", { groupBy: { property: "note.status", direction: "DESC" }, groupOrder: null }); proof(source, result); assert.equal(result.source, source.replace("    groupOrder: [open, false, null]\r\n", "")); assert.equal(new BaseDocument(result.source).view("Main").groupBy.direction, "DESC");
});
test("manual empty arrays remain all-hidden in Table, List and Cards", () => {
  for (const type of ["table", "list", "cards"]) { const initial = source.replace("type: table #", "type: " + type + " #"), result = plan(initial, "Main", { groupOrder: [] }); proof(initial, result); assert.equal(query(result.source).total, 0); assert.deepEqual(query(result.source).rows, []); assert.deepEqual(new BaseDocument(result.source).view("Main").groupOrder, []); }
});
test("removing grouping atomically removes its manual order while layout changes retain the rest", () => {
  const result = plan(source, "Main", { type: "cards", groupBy: null }); proof(source, result); assert.equal(result.source, source.replace("type: table #", 'type: "cards" #').replace("    groupBy: {property: note.status, direction: DESC, future: 0010}\r\n", "").replace("    groupOrder: [open, false, null]\r\n", "")); assert.equal(query(result.source).total, 3);
});
test("adding grouping respects EOF without newline and combines adjacent source insertions", () => {
  for (const ending of ["", "\n"]) { const input = "views:\n  - type: table\n    name: Main" + ending, result = plan(input, "Main", { groupBy: { property: "note.status", direction: "DESC" }, groupOrder: [] }); assert.equal(input.slice(0, result.edit.from) + result.edit.insert + input.slice(result.edit.to), result.source); assert.deepEqual(new BaseDocument(result.source).view("Main").groupBy, { property: "note.status", direction: "DESC" }); assert.deepEqual(new BaseDocument(result.source).view("Main").groupOrder, []); }
});
test("missing directions are inserted into block and single-line flow maps without rewriting future fields", () => {
  for (const group of ["{property: note.status, future: 0010}", "\n      property: note.status\n      future: 0010"]) { const input = "views:\n  - type: table\n    name: Main\n    groupBy: " + group + "\n    tail: 0002\n", result = plan(input, "Main", { groupBy: { property: "note.status", direction: "DESC" } }); assert.ok(result.source.includes("future: 0010")); assert.ok(result.source.includes("tail: 0002")); assert.equal(new BaseDocument(result.source).view("Main").groupBy.direction, "DESC"); }
});
test("scalar inline comments and mixed line endings remain exact during grouping direction edits", () => {
  const input = source.replace("{property: note.status, direction: DESC, future: 0010}", "\r\n      property: note.status # property owner\n      direction: DESC # direction owner\r\n      future: 0010"); const result = plan(input, "Main", { groupBy: { property: "note.status", direction: "ASC" } }); proof(input, result); assert.equal(result.source, input.replace("direction: DESC #", 'direction: "ASC" #'));
});
test("manual value reordering delegates to exact typed scalar-token preservation", () => {
  const input = source.replace("[open, false, null]", "[0010, -0.0, false, null]"), result = plan(input, "Main", { groupOrder: [null, false, 0, 10] }); proof(input, result); assert.equal(result.source, input.replace("[0010, -0.0, false, null]", "[null, false, -0.0, 0010]"));
});
test("unmodified aliases inside grouping remain owned when editing another scalar", () => {
  const input = source.replace("views:\r\n", "property: &p note.status\r\nviews:\r\n").replace("property: note.status,", "property: *p,"), result = plan(input, "Main", { groupBy: { property: "note.status", direction: "ASC" } }); assert.equal(result.source, input.replace("direction: DESC", 'direction: "ASC"')); assert.ok(result.source.includes("property: *p"));
});
test("plain flow-view layout scalar edits work without normalizing the flow collection", () => {
  const input = 'views: [{type: table, name: Main, future: 0010}]\ncopy: retained\n', result = plan(input, "Main", { type: "list" }); assert.equal(result.source, input.replace("type: table", 'type: "list"')); assert.equal(data(result.source).views[0].future, 10n);
});
test("no-op fields do not save or normalize canonical property spelling and defaults", () => {
  for (const patch of [{}, { type: "table" }, { groupBy: { property: "status", direction: "DESC" } }, { groupOrder: ["open", false, null] }]) assert.throws(() => plan(source, "Main", patch), /Change a view field/);
  const input = source.replace("direction: DESC, ", ""); assert.throws(() => plan(input, "Main", { groupBy: { property: "note.status", direction: "ASC" } }), /Change a view field/);
});
test("invalid patch fields, prototypes and accessors refuse without evaluating getters", () => {
  let reads = 0; const accessor = Object.defineProperty({}, "type", { enumerable: true, get() { reads++; return "list"; } });
  for (const patch of [null, [], { type: "kanban" }, { type: undefined }, { extra: true }, Object.create({ type: "list" }), accessor, { [Symbol("type")]: "list" }]) assert.throws(() => plan(source, "Main", patch)); assert.equal(reads, 0);
});
test("invalid grouping properties and directions retain prototype and Unicode fences", () => {
  for (const groupBy of [{ property: "note.__proto__", direction: "ASC" }, { property: "constructor", direction: "ASC" }, { property: "note.\ud800", direction: "ASC" }, { property: "note.a\nb", direction: "ASC" }, { property: "note.x", direction: "MANUAL" }, { property: "note.x", direction: "ASC", extra: 1 }]) assert.throws(() => plan(source, "Main", { groupBy }));
});
test("manual arrays reject unsafe typed values, holes, duplicate identities and accessor entries", () => {
  let reads = 0; const accessor = Object.defineProperty([], "0", { enumerable: true, configurable: true, get() { reads++; return "open"; } }); accessor.length = 1;
  for (const groupOrder of [[0, -0], [Number.MAX_SAFE_INTEGER + 1], [Infinity], [new Date()], [["open"]], Array(1), accessor, Array(129).fill("x")]) assert.throws(() => plan(source, "Main", { groupOrder })); assert.equal(reads, 0);
});
test("group removal and property changes never carry an old manual cache into another owner", () => {
  assert.throws(() => plan(source, "Main", { groupBy: null, groupOrder: [] }), /Remove manual/);
  assert.throws(() => plan(source, "Main", { groupBy: { property: "note.next", direction: "ASC" }, groupOrder: ["open"] }), /resets manual/);
  const input = source.replace("    groupBy: {property: note.status, direction: DESC, future: 0010}\r\n", "").replace("    groupOrder: [open, false, null]\r\n", ""); assert.throws(() => plan(input, "Main", { groupOrder: [] }), /Choose a grouping/);
});
test("ambiguous view names and missing selected owners never fall back to the first view", () => {
  assert.throws(() => plan(source, "Missing", { type: "list" }), /selected named view/);
  assert.throws(() => plan(source.replace("name: Other", "name: MAIN"), "Main", { type: "list" }), /ambiguous/);
  assert.throws(() => plan(source.replace("name: Other", 'name: "Ｍａｉｎ"'), "Main", { type: "list" }), /ambiguous/);
});
test("changed anchored or aliased type/group fields refuse while unrelated anchors remain exact", () => {
  for (const input of [source.replace("type: table #", "type: &layout table #"), source.replace("  - type: table #", "  - &v type: table #")]) assert.throws(() => plan(input, "Main", { type: "list" }), /Source/);
  const input = source.replace("views:\r\n", "group: &g {property: note.status, direction: DESC}\r\nviews:\r\n").replace("groupBy: {property: note.status, direction: DESC, future: 0010}", "groupBy: *g"); assert.throws(() => plan(input, "Main", { groupBy: { property: "note.next", direction: "ASC" } }), /Source/);
});
test("removing commented group fields or changing a commented manual array is Source-only", () => {
  for (const input of [source.replace("future: 0010}", "future: 0010} # owned"), source.replace("    groupBy:", "    # owned grouping comment\r\n    groupBy:"), source.replace("[open, false, null]", "[open, # owned item\r\n      false, null]")]) assert.throws(() => plan(input, "Main", { groupBy: null }), /Source/);
  assert.throws(() => plan(source.replace("[open, false, null]", "[open, # owned item\r\n      false, null]"), "Main", { groupOrder: [] }), /Source/);
});
test("caller drafts remain immutable across successful and refused plans", () => {
  const patch = { type: "cards", groupBy: { property: "note.next", direction: "DESC" }, groupOrder: [] }, saved = structuredClone(patch); plan(source, "Main", patch); assert.deepEqual(patch, saved);
  const invalid = { groupOrder: [false, false] }, before = structuredClone(invalid); assert.throws(() => plan(source, "Main", invalid)); assert.deepEqual(invalid, before);
});


test("inline Table height changes retain old Cards/List keys and exact comments", () => {
  const result = layout(source, "Main", {rowHeight:"extra"}); proof(source,result); assert.equal(result.source,source.replace('rowHeight: medium','rowHeight: "extra"')); assert.equal(new BaseDocument(result.source).view('Main').table.rowHeight,'extra');
});
test("short rows remove only an unambiguous field and preserve mixed EOL/BOM", () => {
  const input=source.replace('    rowHeight: medium\r\n','    rowHeight: medium\n'),result=layout(input,'Main',{rowHeight:null});proof(input,result);assert.equal(result.source,input.replace('    rowHeight: medium\n',''));assert.equal(new BaseDocument(result.source).view('Main').table.rowHeight,'');
});
test("Cards options commit all native bounds without losing other layouts or precision", () => {
  const input=source.replace('type: table #','type: cards #'),result=layout(input,'Main',{cardSize:800,image:'note.cover',imageFit:'contain',imageAspectRatio:0.25});proof(input,result);const view=new BaseDocument(result.source).view('Main');assert.deepEqual(view.cards,{cardSize:800,image:'note.cover',imageFit:'contain',imageAspectRatio:0.25});assert.ok(result.source.includes('rowHeight: medium'));assert.ok(result.source.includes('markers: bullet'));assert.equal(data(result.source).views[0].cardSize,800n);
});
test("Cards clear removes image and fit while retaining exact former type fields", () => {
  const input=source.replace('type: table #','type: cards #').replace('    rowHeight: medium','    image: file.file\r\n    imageFit: contain\r\n    rowHeight: medium'),result=layout(input,'Main',{image:null,imageFit:null});proof(input,result);assert.equal(result.source,input.replace('    image: file.file\r\n','').replace('    imageFit: contain\r\n',''));assert.equal(new BaseDocument(result.source).view('Main').cards.image,'');
});
test("List controls retain authored empty separator while rendering the native fallback", () => {
  const input=source.replace('type: table #','type: list #'),result=layout(input,'Main',{markers:'number',indentProperties:true,separator:''});proof(input,result);assert.equal(data(result.source).views[0].separator,'');assert.deepEqual(new BaseDocument(result.source).view('Main').list,{markers:'number',indentProperties:true,separator:', '});
});
test("List literal newline and Unicode separators stay a single scalar", () => {
  const input=source.replace('type: table #','type: list #'),value=' λ\r\n→ \t',result=layout(input,'Main',{separator:value});proof(input,result);assert.equal(new BaseDocument(result.source).view('Main').list.separator,value);assert.equal(data(result.source).views[0].separator,value);
});
test("layout inserts support scalar flow maps and EOF without newline", () => {
  for(const input of ['views: [{type: cards, name: Main, future: 0010, }]\n','views: [{type: cards, name: Main, future: 0010}]\n','views:\n  - type: cards\n    name: Main']) {const result=layout(input,'Main',{cardSize:50,imageAspectRatio:2.5});assert.equal(input.slice(0,result.edit.from)+result.edit.insert+input.slice(result.edit.to),result.source);assert.equal(new BaseDocument(result.source).view('Main').cards.cardSize,50);assert.equal(new BaseDocument(result.source).view('Main').cards.imageAspectRatio,2.5);if(input.includes('0010'))assert.ok(result.source.includes('future: 0010'));}
});
test("layout controls refuse queued fields belonging to a different current renderer", () => {
  for(const patch of [{cardSize:200},{markers:'number'},{image:null}])assert.throws(()=>layout(source,'Main',patch),/another view layout/);assert.throws(()=>layout(source,'Gone',{rowHeight:'tall'}),/current named/);assert.throws(()=>layout(source.replace('name: Other','name: MAIN'),'Main',{rowHeight:'tall'}),/ambiguous/);
});
test("native option validation rejects unsupported, unsafe and accessor candidates", () => {
  const cards=source.replace('type: table #','type: cards #'),list=source.replace('type: table #','type: list #');let reads=0;const getter=Object.defineProperty({},'cardSize',{get(){reads++;return 200;},enumerable:true});
  for(const patch of [{cardSize:49},{cardSize:801},{cardSize:NaN},{cardSize:Infinity},{cardSize:'200'},{imageAspectRatio:0.249},{imageAspectRatio:2.501},{image:'file.name'},{image:'note.__proto__'},{image:'note.\ud800'},{image:''},{imageFit:'cover'},getter,Object.create({cardSize:200})])assert.throws(()=>layout(cards,'Main',patch));
  for(const patch of [{separator:'x'.repeat(257)},{separator:'a\0b'},{separator:'\ud800'},{indentProperties:1},{markers:'ordered'},{unknown:true}])assert.throws(()=>layout(list,'Main',patch));assert.equal(reads,0);
});
test("unchanged numeric spellings are preserved and no-op removal never materializes defaults", () => {
  const cards=source.replace('type: table #','type: cards #').replace('cardSize: 220','cardSize: 0220');assert.throws(()=>layout(cards,'Main',{cardSize:220}),/Change a layout/);assert.throws(()=>layout(source,'Main',{}),/Change a layout/);assert.throws(()=>layout(source.replace('    rowHeight: medium\r\n',''),'Main',{rowHeight:null}),/Change a layout/);
});
test("changed alias or anchored options refuse while unrelated aliases remain exact", () => {
  for(const input of [source.replace('rowHeight: medium','rowHeight: &height medium'),source.replace('views:\r\n','height: &height medium\r\nviews:\r\n').replace('rowHeight: medium','rowHeight: *height')])assert.throws(()=>layout(input,'Main',{rowHeight:'tall'}),/Source/);const result=layout(source,'Main',{rowHeight:'tall'});assert.ok(result.source.includes('copy: *f'));
});
test("field removal refuses inline and leading comments or flow-map ownership", () => {
  for(const input of [source.replace('rowHeight: medium','rowHeight: medium # owner'),source.replace('    rowHeight: medium','    # owner\r\n    rowHeight: medium'),'views: [{type: table, name: Main, rowHeight: medium}]\n'])assert.throws(()=>layout(input,'Main',{rowHeight:null}),/Source/);
});
test("existing inline comments survive scalar replacement and candidates are never mutated", () => {
  const input=source.replace('rowHeight: medium','rowHeight: medium # owner'),patch={rowHeight:'tall'},result=layout(input,'Main',patch);assert.equal(result.source,input.replace('rowHeight: medium #','rowHeight: "tall" #'));assert.deepEqual(patch,{rowHeight:'tall'});
});
