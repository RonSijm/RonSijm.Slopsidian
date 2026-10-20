import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, searchSettings, limits;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/settings-search-tests-"));
  const outfile = join(directory, "search.mjs");
  await build({ entryPoints: [join(root, "client/settings-search.ts")], outfile, bundle: true, format: "esm", platform: "node", logLevel: "silent" });
  ({ searchSettings, SETTINGS_SEARCH_LIMITS: limits } = await import(pathToFileURL(outfile).href));
});
after(async () => {
  if (directory) {
    assert.equal(resolve(dirname(directory)), resolve(root, ".runtime"));
    assert.match(directory.slice(dirname(directory).length + 1), /^settings-search-tests-[^\\/]+$/);
    await rm(directory, { recursive: true, force: true });
  }
});
const tab = (definitions = [], name = "Editor", id = "editor") => ({ id, name, definitions });
const preferences = groups => groups.flatMap(group => group.results);

test("empty queries preserve normal navigation and imperative tabs match only their labels", () => {
  const tabs = [{ id: "legacy", name: "Legacy plugin", icon: "puzzle" }, tab()];
  for (const query of ["", " \n\t ", "\u0301"]) assert.deepEqual(searchSettings(tabs, query), []);
  assert.deepEqual(searchSettings(tabs, "not present"), []);
  const [group] = searchSettings(tabs, "LEGACY");
  assert.equal(group.kind, "tab"); assert.equal(group.name, "Legacy plugin");
  assert.equal(group.tabId, "legacy"); assert.equal(group.tabName, "Legacy plugin"); assert.equal(group.icon, "puzzle");
  assert.equal(group.definition, null); assert.deepEqual(group.definitionPath, []); assert.deepEqual(group.pagePath, []);
  assert.deepEqual(group.results, []);
});

test("preference names, descriptions and aliases support accent/case/Unicode and multiword search", () => {
  const accent = { name: "Café display" }, description = { name: "Placement", desc: "Choose the attachment folder" };
  const alias = { name: "Word wrapping", aliases: ["line break", "文字の折り返し"] };
  const compatible = { name: "Ｆｏｎｔ ﬃ" };
  const tabs = [tab([accent, description, alias, compatible])];
  for (const [query, expected] of [["cafe\u0301 DISPLAY", accent], ["FOLDER attachment", description], ["LINE break", alias],
    ["文字の折り返し", alias], ["font ffi", compatible]]) {
    const [match] = preferences(searchSettings(tabs, query)); assert.equal(match.definition, expected, query);
    assert.equal(match.kind, "preference"); assert.equal(match.tabId, "editor");
  }
  assert.equal(preferences(searchSettings([tab([{ name: "First", desc: "Second" }])], "first second")).length, 0);
  assert.equal(preferences(searchSettings(tabs, "attachment missing")).length, 0);
});

test("nested page groups preserve original definition identities and every group/list index", () => {
  const setting = { name: "Attachment location", desc: "Keep imported images here" };
  const inner = { type: "page", name: "Advanced", desc: "Extra options", items: [{ type: "list", items: [setting] }] };
  const outer = { type: "page", name: "Files", items: [{ type: "group", items: [inner] }] };
  const [group] = searchSettings([tab([{ type: "group", items: [outer] }])], "imported images");
  assert.equal(group.kind, "page"); assert.equal(group.name, "Advanced"); assert.equal(group.description, "Extra options");
  assert.equal(group.definition, inner); assert.deepEqual(group.pagePath, ["Files", "Advanced"]);
  assert.deepEqual(group.definitionPath, [0, 0, 0, 0]);
  const [match] = group.results;
  assert.equal(match.definition, setting); assert.equal(match.description, "Keep imported images here");
  assert.deepEqual(match.pagePath, ["Files", "Advanced"]); assert.deepEqual(match.definitionPath, [0, 0, 0, 0, 0, 0]);
  match.pagePath.push("changed"); assert.deepEqual(group.pagePath, ["Files", "Advanced"]);
});

test("page and tab label results remain navigable without matching preference rows", () => {
  const page = { type: "page", name: "Advanced tools", aliases: ["special controls"], desc: "Extra configuration", items: [{ name: "Unrelated" }] };
  const [pageGroup] = searchSettings([tab([page])], "advanced");
  assert.equal(pageGroup.definition, page); assert.deepEqual(pageGroup.results, []);
  assert.deepEqual(pageGroup.pagePath, ["Advanced tools"]); assert.deepEqual(pageGroup.definitionPath, [0]);
  assert.equal(searchSettings([tab([page])], "special controls")[0].definition, page);
  assert.equal(searchSettings([tab([page])], "extra configuration")[0].definition, page);
  const [tabGroup] = searchSettings([tab([page])], "editor");
  assert.equal(tabGroup.kind, "tab"); assert.deepEqual(tabGroup.results, []);
});

test("visible/searchable predicates exclude preferences and whole ancestor groups/pages", () => {
  let visible = false, childCalls = 0;
  const excludedChild = () => ({ name: "Needle", visible: () => { childCalls++; return true; } });
  const definitions = [
    { type: "group", visible: false, items: [excludedChild()] },
    { type: "group", searchable: false, items: [excludedChild()] },
    { type: "page", name: "Needle page", visible: () => false, items: [excludedChild()] },
    { type: "page", name: "Needle page", searchable: () => false, items: [excludedChild()] },
    { name: "Needle hidden", visible: false }, { name: "Needle excluded", searchable: false },
    { name: "Needle dynamic", visible: () => visible }, { name: "Needle disabled", disabled: true },
  ];
  assert.deepEqual(preferences(searchSettings([tab(definitions)], "needle")).map(result => result.name), ["Needle disabled"]);
  assert.equal(childCalls, 0);
  visible = true;
  assert.deepEqual(preferences(searchSettings([tab(definitions)], "needle")).map(result => result.name), ["Needle dynamic", "Needle disabled"]);
});

test("throwing and malformed predicates fail closed without aborting unrelated results", () => {
  const throws = () => { throw Error("unsupported predicate"); };
  const bad = { name: "Needle getter" }; Object.defineProperty(bad, "visible", { get: throws });
  const definitions = [bad, { name: "Needle first", visible: throws }, { name: "Needle second", searchable: throws },
    { type: "group", visible: throws, items: [{ name: "Needle child" }] },
    { name: "Needle invalid", searchable: "false" }, { name: "Needle async", visible: async () => true },
    { name: "Needle rejected", visible: async () => { throw Error("unsupported async predicate"); } },
    { name: "Needle valid" }];
  assert.deepEqual(preferences(searchSettings([tab(definitions)], "needle")).map(result => result.name), ["Needle valid"]);
});

test("compact exact/prefix matches rank first and equal matches retain source/tab order", () => {
  const a = { name: "Needle" }, b = { name: "Needle elsewhere" }, c = { name: "Elsewhere needle" };
  const groups = searchSettings([tab([c, b, a]), tab([{ name: "Needle" }], "Other", "other")], "needle");
  assert.deepEqual(groups.map(group => group.tabId), ["editor", "other"]);
  assert.deepEqual(groups[0].results.map(result => result.definition), [a, b, c]);
  assert.ok(groups[0].results[0].score > groups[0].results[1].score);
  const duplicate = { name: "Same" };
  const definitions = [duplicate, { type: "group", items: [duplicate] }, { name: "Same" }];
  const matches = preferences(searchSettings([tab(definitions)], "same"));
  assert.deepEqual(matches.map(result => result.definitionPath), [[0], [1, 0], [2]]);
  assert.equal(matches[0].definition, matches[1].definition); assert.notEqual(matches[1].definition, matches[2].definition);
});

test("duplicate page labels produce distinct groups and model returns every preference", () => {
  const first = { type: "page", name: "Repeated", items: Array.from({ length: 7 }, (_, index) => ({ name: `Needle ${index}` })) };
  const second = { type: "page", name: "Repeated", items: [{ name: "Needle 7" }] };
  const groups = searchSettings([tab([first, second])], "needle");
  assert.equal(groups.length, 2); assert.equal(groups[0].definition, first); assert.equal(groups[1].definition, second);
  assert.deepEqual(groups.map(group => group.definitionPath), [[0], [1]]);
  assert.equal(groups[0].results.length, 7); assert.equal(preferences(groups).length, 8);
});

test("indexing never reads control values or invokes factories/render/actions", () => {
  const forbidden = () => { throw Error("must not render or read a control"); };
  const setting = { name: "Needle", render: forbidden, action: forbidden };
  for (const key of ["control", "disabled"]) Object.defineProperty(setting, key, { get: forbidden });
  const page = { type: "page", name: "Container", items: [setting], page: forbidden, displayValue: forbidden };
  const group = { type: "group", items: [page], extraButtons: [forbidden], addItem: { name: "Add", action: forbidden }, search: { match: forbidden } };
  const [match] = preferences(searchSettings([tab([group])], "needle"));
  assert.equal(match.definition, setting);
});

test("DocumentFragment descriptions are text only, including foreign-realm fragment objects", () => {
  let reads = 0;
  const fragment = { nodeType: 11, get textContent() { reads++; return "Attachment destination <unsafe>"; },
    get innerHTML() { throw Error("HTML must not be inspected"); }, cloneNode() { throw Error("must not mount"); } };
  const setting = { name: "Location", desc: fragment };
  const [match] = preferences(searchSettings([tab([setting])], "attachment destination"));
  assert.equal(match.definition, setting); assert.equal(match.description, "Attachment destination <unsafe>"); assert.equal(reads, 1);
  assert.equal(preferences(searchSettings([tab([{ name: "Other", desc: { textContent: "Attachment destination" } }])], "attachment")).length, 0);
});

test("ancestor cycles are cut while a shared subtree remains discoverable at both paths", () => {
  const shared = { name: "Needle" }, cyclic = { type: "group", items: [] };
  cyclic.items.push(cyclic, shared);
  const definitions = [cyclic, { type: "page", name: "Second", items: [cyclic] }];
  const matches = preferences(searchSettings([tab(definitions)], "needle"));
  assert.equal(matches.length, 2); assert.ok(matches.every(match => match.definition === shared));
  assert.deepEqual(matches.map(match => match.definitionPath), [[0, 1], [1, 0, 1]]);
});

test("deep, sparse and malformed definitions are bounded without starving another ordinary tab", () => {
  let deep = { name: "Needle unreachable" };
  for (let index = 0; index < 5_000; index++) deep = { type: "group", items: [deep] };
  const revoked = Proxy.revocable([], {}); revoked.revoke();
  const unreadable = new Proxy({}, { get() { throw Error("bad metadata"); } });
  const badItems = { type: "group", get items() { throw Error("bad children"); } };
  const sparse = new Array(limits.maxDefinitionsPerTab + 10); sparse[sparse.length - 1] = { name: "Needle beyond bound" };
  const groups = searchSettings([tab([null, undefined, 1, revoked.proxy, unreadable, badItems, deep, { type: "unexpected", name: "Needle" }]),
    tab(sparse, "Sparse", "sparse"), tab([{ name: "Needle valid" }], "Valid", "valid")], "needle");
  assert.deepEqual(preferences(groups).map(match => match.name), ["Needle valid"]);
  assert.deepEqual(searchSettings([tab([{ name: "Needle" }])], "x".repeat(limits.maxQueryLength + 1)), []);
});

test("frozen input metadata stays unchanged and returned paths are independent", () => {
  const setting = Object.freeze({ name: "Needle", aliases: Object.freeze(["Pin"]) });
  const page = Object.freeze({ type: "page", name: "Page", items: Object.freeze([setting]) });
  const definitions = Object.freeze([page]), tabs = Object.freeze([Object.freeze(tab(definitions))]);
  const first = searchSettings(tabs, "pin"), second = searchSettings(tabs, "pin");
  assert.deepEqual(first, second); assert.equal(first[0].results[0].definition, setting);
  first[0].definitionPath.push(99); first[0].results[0].definitionPath.push(98);
  assert.deepEqual(second[0].definitionPath, [0]); assert.deepEqual(second[0].results[0].definitionPath, [0, 0]);
  assert.deepEqual(definitions, [page]);
});

test("page navigation and its label use the same single metadata name read", () => {
  let reads = 0;
  const page = { type: "page", get name() { return ++reads === 1 ? "First page" : "Changed page"; }, items: [{ name: "Needle" }] };
  const [group] = searchSettings([tab([page])], "needle");
  assert.equal(reads, 1); assert.equal(group.name, "First page");
  assert.deepEqual(group.pagePath, ["First page"]); assert.deepEqual(group.results[0].pagePath, ["First page"]);
});
