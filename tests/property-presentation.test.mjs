import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
let directory, feature;
before(async () => {
  await mkdir(join(repo, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(repo, ".runtime", "property-presentation-tests-"));
  const outfile = join(directory, "presentation.mjs");
  await build({ entryPoints: [join(repo, "client/property-presentation.ts")], outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
  feature = await import(pathToFileURL(outfile).href);
});
after(async () => {
  if (directory) {
    assert.match(relative(repo, directory).replaceAll("\\", "/"), /^\.runtime\/property-presentation-tests-[^/]+$/);
    await rm(directory, { recursive: true });
  }
});

const canonical = [
  { type: "checkbox", name: "Checkbox", icon: "lucide-check-square" },
  { type: "date", name: "Date", icon: "lucide-calendar" },
  { type: "datetime", name: "Date & time", icon: "lucide-clock" },
  { type: "multitext", name: "List", icon: "lucide-list" },
  { type: "number", name: "Number", icon: "lucide-binary" },
  { type: "text", name: "Text", icon: "lucide-text" },
];
const special = [
  ["aliases", { type: "aliases", name: "Aliases", icon: "lucide-forward" }],
  ["tags", { type: "tags", name: "Tags", icon: "lucide-tags" }],
  ["cssclasses", canonical[3]],
];

test("property type menus retain the original canonical order, labels and icons", () => {
  for (const name of ["status", "Status", "constructor", "toString", "__proto__", " tags", "tags "]) {
    assert.equal(feature.reservedPropertyType(name), false, name);
    assert.deepEqual(feature.propertyTypeChoices(name), canonical, name);
  }
  for (const choice of canonical) { assert.deepEqual(feature.propertyTypePresentation(choice.type), choice); }
});

test("reserved property names use their one fixed type and icon across authored casing", () => {
  for (const [name, choice] of special) {
    for (const spelling of [name, name.toUpperCase(), name[0].toUpperCase() + name.slice(1)]) {
      assert.equal(feature.reservedPropertyType(spelling), true, spelling);
      assert.deepEqual(feature.propertyTypeChoices(spelling), [choice], spelling);
    }
  }
  assert.deepEqual(feature.propertyTypePresentation("aliases"), special[0][1]);
  assert.deepEqual(feature.propertyTypePresentation("tags"), special[1][1]);
});

test("unknown property types retain their exact identity and an explicit unknown icon", () => {
  for (const type of ["plugin:future-widget", "<custom λ>", "constructor", "__proto__", "", "TEXT"]) {
    assert.deepEqual(feature.propertyTypePresentation(type), { type, name: type, icon: "lucide-file-question" });
    assert.equal(feature.propertyValueMatchesType(type, "kept value"), false);
  }
});

test("empty YAML values can change presentation type without inventing a converted value", () => {
  for (const type of [...canonical.map(choice => choice.type), "aliases", "tags", "plugin:future-widget"]) {
    assert.equal(feature.propertyValueMatchesType(type, null), true, type);
    assert.equal(feature.propertyValueMatchesType(type, undefined), true, type);
  }
});

test("scalar type compatibility accepts exact value kinds without coercing their contents", () => {
  const hostile = Object.freeze({ toString() { throw Error("must not coerce"); }, valueOf() { throw Error("must not coerce"); } });
  for (const value of [true, false]) { assert.equal(feature.propertyValueMatchesType("checkbox", value), true); }
  for (const value of [0, -0, 1.25, -12, Number.MAX_VALUE]) { assert.equal(feature.propertyValueMatchesType("number", value), true); }
  for (const value of ["", "false", "001.50", "[[Target|Alias]]", "Line one\nLine two λ 😀"]) { assert.equal(feature.propertyValueMatchesType("text", value), true); }
  for (const value of [0, 1, "true", "false", [], {}, new Boolean(true), hostile]) { assert.equal(feature.propertyValueMatchesType("checkbox", value), false); }
  for (const value of [NaN, Infinity, -Infinity, "1", true, 1n, [], {}, new Number(1), hostile]) { assert.equal(feature.propertyValueMatchesType("number", value), false); }
  for (const value of [0, false, [], {}, new String("text"), hostile]) { assert.equal(feature.propertyValueMatchesType("text", value), false); }
});

test("list, aliases and tags compatibility requires dense string arrays and leaves original entries untouched", () => {
  const original = Object.freeze([" exact spaces ", "#tag", "[[Target|Alias]]", "λ 😀"]);
  for (const type of ["multitext", "aliases", "tags"]) {
    assert.equal(feature.propertyValueMatchesType(type, []), true);
    assert.equal(feature.propertyValueMatchesType(type, original), true);
    for (const [label, value] of [["scalar", "scalar"], ["number item", [1]], ["boolean item", [true]], ["null item", [null]], ["undefined item", [undefined]], ["nested array", [[]]], ["object item", [{}]], ["all holes", new Array(1)], ["interior hole", ["a", , "b"]]]) {
      assert.equal(feature.propertyValueMatchesType(type, value), false, type + ": " + label);
    }
  }
  assert.deepEqual(original, [" exact spaces ", "#tag", "[[Target|Alias]]", "λ 😀"]);
});

test("date and datetime choices require strict valid authored strings rather than a lossy conversion", () => {
  for (const value of ["2024-02-29", "2000-02-29", "2026-11-29"]) { assert.equal(feature.propertyValueMatchesType("date", value), true, value); }
  for (const value of ["2024-02-29T23:59", "2024-02-29 23:59:05", "2024-02-29T23:59:05.123Z", "2024-02-29T23:59:05+01:30"]) {
    assert.equal(feature.propertyValueMatchesType("datetime", value), true, value);
  }
  for (const value of ["2023-02-29", "1900-02-29", "2024-13-01", "2024-1-02", "2024-02-29T00:00", " 2024-02-29 ", "", 20240229, new Date("2024-02-29T00:00:00Z")]) {
    assert.equal(feature.propertyValueMatchesType("date", value), false, String(value));
  }
  for (const value of ["2023-02-29T10:30", "2024-02-29T25:00", "2024-02-29T12:60", "2024-02-29", "2024-02-29T1:02", " 2024-02-29T12:30 ", "", 42, new Date("2024-02-29T00:00:00Z")]) {
    assert.equal(feature.propertyValueMatchesType("datetime", value), false, String(value));
  }
});

test("property sorting compares numeric suffixes and case-insensitive names while preserving ties and source order", () => {
  const names = Object.freeze(["item10", "ITEM2", "alpha", "Alpha", "item1", "BETA", "beta"]);
  assert.deepEqual(feature.sortedPropertyNames(names), ["alpha", "Alpha", "BETA", "beta", "item1", "ITEM2", "item10"]);
  assert.deepEqual(feature.sortedPropertyNames(names, true), ["item10", "ITEM2", "item1", "BETA", "beta", "alpha", "Alpha"]);
  assert.deepEqual(names, ["item10", "ITEM2", "alpha", "Alpha", "item1", "BETA", "beta"]);
  assert.deepEqual(feature.sortedPropertyNames(["same", "same"]), ["same", "same"]);
  const empty = []; assert.notEqual(feature.sortedPropertyNames(empty), empty); assert.deepEqual(feature.sortedPropertyNames(empty), []);
});

const KEY = "metadata-collapse-v1", ABSENT = Symbol("absent profile");
function profileFixture(initial = ABSENT) {
  const storage = new Map(), files = new Map(), reads = [], writes = [];
  if (initial !== ABSENT) { storage.set("vault-A", JSON.stringify(initial)); }
  const f = { storage, files, reads, writes, failRead: false, failWrite: false };
  const app = {
    changingVault: false,
    vault: { rootPath: "vault-A", readOnly: false, getFileByPath: path => files.get(path) ?? null,
      writeDocument() { throw Error("profile preferences must not write note text"); },
      getConfig() { throw Error("profile preferences must not access vault configuration"); },
    },
    loadLocalStorage(key) {
      assert.equal(key, KEY); reads.push({ key, root: app.vault.rootPath });
      if (f.failRead) { throw Error("denied profile read"); }
      f.onRead?.();
      const raw = storage.get(app.vault.rootPath);
      return raw === undefined ? null : JSON.parse(raw);
    },
    saveLocalStorage(key, value) {
      assert.equal(key, KEY); writes.push({ key, root: app.vault.rootPath, value: structuredClone(value) });
      if (f.failWrite) { throw Error("profile quota"); }
      storage.set(app.vault.rootPath, JSON.stringify(value));
    },
    saveAll() { throw Error("profile preferences must not save documents"); },
  };
  return Object.assign(f, { app, port: () => feature.metadataCollapseState(app), raw: (root = app.vault.rootPath) => storage.get(root),
    payload: (root = app.vault.rootPath) => storage.has(root) ? JSON.parse(storage.get(root)) : undefined,
    move: (oldPath, newPath) => feature.moveMetadataCollapsePreferences(app, oldPath, newPath),
  });
}
const catalog = records => ({ version: 1, records });
const record = (path, collapsed = true) => ({ path, collapsed });

test("metadata collapse starts from the real missing-profile null and restores per-file explicit choices in fresh owners", () => {
  const f = profileFixture(), p = f.port();
  assert.equal(p.load("Notes/A.md"), false); assert.equal(f.writes.length, 0);
  assert.equal(p.save("Notes/A.md", true), true); assert.equal(p.save("Notes/B.md", false), true);
  assert.equal(f.port().load("Notes/A.md"), true); assert.equal(f.port().load("Notes/B.md"), false); assert.equal(p.load("Other.md"), false);
  assert.equal(p.save("Notes/A.md", false), true); assert.equal(f.port().load("Notes/A.md"), false);
  assert.deepEqual(f.payload(), catalog([record("Notes/B.md", false), record("Notes/A.md", false)]));
  assert.equal(f.payload().records.length, 2);
  const undefinedBackend = profileFixture(); undefinedBackend.app.loadLocalStorage = () => undefined;
  assert.equal(undefinedBackend.port().save("A.md", true), true);
});

test("metadata collapse remains a local navigation preference in read-only vaults", () => {
  const f = profileFixture(), p = f.port(); f.app.vault.readOnly = true;
  assert.equal(p.save("Read only/λ 😀.md", true), true); assert.equal(f.port().load("Read only/λ 😀.md"), true);
  assert.deepEqual(f.payload(), catalog([record("Read only/λ 😀.md")]));
  assert.equal(f.writes[0].key, KEY);
});

test("metadata collapse refuses invalid paths and nonboolean values before touching profile storage", () => {
  const f = profileFixture(), p = f.port();
  for (const path of [undefined, null, 1, "", ".", "..", "../A.md", "A/../B.md", "A/./B.md", "./A.md", "A//B.md", "/A.md", "A/", "C:/A.md", "A\\B.md", "A\0.md", "A\n.md", "x".repeat(2049)]) {
    assert.equal(p.load(path), false, String(path)); assert.equal(p.save(path, true), false, String(path));
  }
  for (const value of [undefined, null, 0, 1, "false", "true", {}, new Boolean(true)]) { assert.equal(p.save("A.md", value), false); }
  assert.equal(f.reads.length, 0); assert.equal(f.writes.length, 0);
  const boundary = "x".repeat(2045) + ".md";
  assert.equal(boundary.length, 2048); assert.equal(p.save(boundary, true), true); assert.equal(p.load(boundary), true);
});

test("malformed, future and extended profile data stays byte-for-byte intact after load, save and confirmed moves", () => {
  const payloads = [
    false, 1, "future", [], {}, { version: 0, records: [] }, { version: "1", records: [] }, { version: 2, records: [record("A.md")] },
    { version: 1, records: {} }, { version: 1, records: [], future: { opaque: "keep λ" } },
    catalog([{ ...record("A.md"), future: ["keep", 42] }]), catalog([record("A.md"), record("A.md", false)]),
    catalog([null]), catalog([{ path: "A.md" }]), catalog([{ collapsed: true }]), catalog([{ path: "A.md", collapsed: "true" }]),
    catalog([record("../A.md")]), catalog(Array.from({ length: 129 }, (_, index) => record(`Notes/${index}.md`))),
  ];
  for (const payload of payloads) {
    const f = profileFixture(payload), p = f.port();
    f.storage.set("vault-A", " \n" + JSON.stringify(payload, null, 2) + "\n");
    f.files.set("B.md", { path: "B.md" });
    const raw = f.raw();
    assert.equal(p.load("A.md"), false); assert.equal(p.save("New.md", true), false); assert.equal(f.move("A.md", "B.md"), false);
    assert.equal(f.raw(), raw); assert.equal(f.writes.length, 0);
  }
});

test("unreadable JSON and denied profile access never overwrite existing preferences or throw", () => {
  const f = profileFixture(); f.storage.set("vault-A", '{"version":2, unfinished');
  const original = f.raw(), p = f.port();
  assert.equal(p.load("A.md"), false); assert.equal(p.save("A.md", true), false); assert.equal(f.raw(), original); assert.equal(f.writes.length, 0);
  f.failRead = true; assert.equal(p.load("A.md"), false); assert.equal(p.save("A.md", true), false); assert.equal(f.writes.length, 0);
  f.failRead = false; f.storage.set("vault-A", JSON.stringify(catalog([record("A.md")]))); f.failWrite = true;
  const before = f.raw(); assert.equal(p.save("A.md", false), false); assert.equal(f.raw(), before); assert.equal(p.load("A.md"), true);
});

test("bounded collapse records retain recent actions and update existing paths without duplicates", () => {
  const f = profileFixture(), p = f.port();
  for (let index = 0; index < 128; index++) { assert.equal(p.save(`Notes/${index}.md`, true), true); }
  assert.equal(p.save("Notes/10.md", false), true); assert.equal(f.payload().records.length, 128);
  assert.equal(p.save("Notes/128.md", true), true);
  const records = f.payload().records;
  assert.equal(records.length, 128); assert.equal(new Set(records.map(entry => entry.path)).size, 128);
  assert.equal(records.some(entry => entry.path === "Notes/0.md"), false);
  assert.equal(records.some(entry => entry.path === "Notes/1.md"), true); assert.equal(p.load("Notes/128.md"), true);
  assert.deepEqual(records.at(-2), record("Notes/10.md", false)); assert.deepEqual(records.at(-1), record("Notes/128.md"));
});

test("stale vault owners and changing-vault state refuse profile restoration and saves without reading another root", () => {
  const f = profileFixture(catalog([record("A.md")])), p = f.port();
  f.app.changingVault = true; assert.equal(p.load("A.md"), false); assert.equal(p.save("A.md", false), false);
  f.app.changingVault = false; f.app.vault.rootPath = "vault-B";
  assert.equal(p.load("A.md"), false); assert.equal(p.save("A.md", false), false); assert.equal(f.reads.length, 0); assert.equal(f.writes.length, 0);
  assert.equal(f.port().load("A.md"), false); assert.equal(f.port().save("B.md", true), true);
  assert.deepEqual(f.payload("vault-A"), catalog([record("A.md")]));
  assert.deepEqual(f.payload("vault-B"), catalog([record("B.md")]));
  f.app.vault.rootPath = null; assert.equal(f.port().load("A.md"), false); assert.equal(f.port().save("A.md", true), false);
});

test("a vault transition during profile access prevents a save to the replacement root", () => {
  for (const transition of [f => { f.app.vault.rootPath = "vault-B"; }, f => { f.app.changingVault = true; }]) {
    const f = profileFixture(catalog([record("A.md")])), p = f.port(), before = f.raw("vault-A");
    f.onRead = () => transition(f);
    assert.equal(p.save("A.md", false), false); assert.equal(f.writes.length, 0); assert.equal(f.raw("vault-A"), before); assert.equal(f.raw("vault-B"), undefined);
  }
});

test("confirmed file moves transfer collapse state while retaining unrelated files and retiring both prior path records", () => {
  for (const collapsed of [true, false]) {
    const f = profileFixture(catalog([record("Old/A.md", collapsed), record("New/A.md", !collapsed), record("Other.md")]));
    f.files.set("New/A.md", { path: "New/A.md" });
    assert.equal(f.move("Old/A.md", "New/A.md"), true);
    assert.deepEqual(f.payload(), catalog([record("Other.md"), record("New/A.md", collapsed)]));
    assert.equal(f.port().load("Old/A.md"), false); assert.equal(f.port().load("New/A.md"), collapsed); assert.equal(f.port().load("Other.md"), true);
  }
});

test("confirmed moves without saved source state clear an obsolete destination preference", () => {
  const f = profileFixture(catalog([record("Reused.md"), record("Other.md")])); f.files.set("Reused.md", { path: "Reused.md" });
  assert.equal(f.move("No saved state.md", "Reused.md"), true);
  assert.deepEqual(f.payload(), catalog([record("Other.md")]));
  const writes = f.writes.length; assert.equal(f.move("No saved state.md", "Reused.md"), false); assert.equal(f.writes.length, writes);
});

test("preference moves require a confirmed destination and current valid paths, and survive read-only navigation", () => {
  for (const [oldPath, newPath] of [["A.md", "A.md"], ["../A.md", "B.md"], ["A.md", "../B.md"], ["A.md", "Missing.md"]]) {
    const f = profileFixture(catalog([record("A.md")])); f.files.set("B.md", { path: "B.md" });
    assert.equal(f.move(oldPath, newPath), false); assert.equal(f.reads.length, 0); assert.equal(f.writes.length, 0);
  }
  const f = profileFixture(catalog([record("A.md")])); f.files.set("B.md", { path: "B.md" });
  f.app.changingVault = true; assert.equal(f.move("A.md", "B.md"), false); assert.equal(f.reads.length, 0);
  f.app.changingVault = false; f.app.vault.readOnly = true;
  assert.equal(f.move("A.md", "B.md"), true); assert.deepEqual(f.payload(), catalog([record("B.md")]));
});

test("failed storage and vault transitions cannot partially apply a confirmed preference move", () => {
  for (const transition of [f => { f.failRead = true; }, f => { f.failWrite = true; }, f => { f.onRead = () => { f.app.vault.rootPath = "vault-B"; }; }, f => { f.onRead = () => { f.app.changingVault = true; }; }]) {
    const f = profileFixture(catalog([record("A.md"), record("Other.md")])); f.files.set("B.md", { path: "B.md" });
    const before = f.raw("vault-A"); transition(f);
    assert.equal(f.move("A.md", "B.md"), false); assert.equal(f.raw("vault-A"), before); assert.equal(f.raw("vault-B"), undefined);
  }
});
