import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
let directory, api;
before(async () => {
  await mkdir(join(repo, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(repo, ".runtime", "property-native-values-tests-"));
  const outfile = join(directory, "native.mjs");
  await build({ stdin: { contents: 'export * from "./client/property-native-values"; export {parseMarkdown,updateFrontmatter} from "./client/markdown"; export {numericLexemes} from "./client/properties-lexemes";', resolveDir: repo, loader: "ts" }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
  api = await import(pathToFileURL(outfile).href);
});
after(async () => {
  if (directory) { assert.match(relative(repo, directory).replaceAll("\\", "/"), /^\.runtime\/property-native-values-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

const model = (type, value, source) => { const result = api.nativePropertyValue(type, value, source); assert.ok(result); return result; };
const parse = (type, original, text) => api.parseNativePropertyValue(model(type, original), text);

test("native Number presentation uses decimal fields and retains an immutable authored baseline", () => {
  for (const [value, source, display] of [[31, "0x1F", "31"], [15, "0o17", "15"], [1.5, "1.50", "1.5"], [1000, "1E3", "1000"], [0.1, "0.10000000000000001", "0.1"], [-0, "-0", "0"], [12345678901234567000, "12345678901234567890", "12345678901234567000"]]) {
    const control = model("number", value, source);
    assert.equal(control.inputType, "number"); assert.equal(control.inputMode, "decimal"); assert.equal(control.step, "any"); assert.equal(control.value, display);
    assert.ok(Object.isFrozen(control)); assert.ok(control.sourceHint.includes(source));
    assert.deepEqual(api.parseNativePropertyValue(control, display), { changed: false });
  }
});

test("empty native values do not invent an initial edit and deliberate clears produce null", () => {
  for (const type of ["number", "date", "datetime"]) {
    for (const value of [null, undefined]) { assert.deepEqual(api.parseNativePropertyValue(model(type, value), ""), { changed: false }); }
    const value = type === "number" ? 7 : type === "date" ? "2028-02-29" : "2028-02-29T12:34:56";
    assert.deepEqual(parse(type, value, ""), { changed: true, value: null });
  }
});

test("only an explicit edit clears authored empty strings to null while untouched source stays exact", () => {
  const source = '\ufeff---\r\ndate: "" # retain unless edited\r\ntime: \'\'\r\nother: 1.50\r\n---\r\nBody λ 😀\r\n';
  for (const [type, key] of [["date", "date"], ["datetime", "time"]]) {
    const control = model(type, "");
    assert.deepEqual(api.parseNativePropertyValue(control, ""), { changed: false });
    assert.deepEqual(api.parseNativePropertyValue(control, "", false), { changed: false });
    const cleared = api.parseNativePropertyValue(control, "", true); assert.deepEqual(cleared, { changed: true, value: null });
    const next = api.updateFrontmatter(source, draft => { draft[key] = cleared.value; });
    assert.equal(api.parseMarkdown(next).frontmatter[key], null); assert.ok(next.includes("other: 1.50\r\n")); assert.ok(next.endsWith("Body λ 😀\r\n"));
    assert.deepEqual(api.parseNativePropertyValue(control, ""), { changed: false }, "the immutable original baseline remains unchanged after planning a clear");
  }
  for (const type of ["number", "date", "datetime"]) assert.deepEqual(api.parseNativePropertyValue(model(type, null), "", true), { changed: false });
});

test("native Number edits accept finite safe decimals including small scientific values", () => {
  for (const [text, value] of [["0", 0], ["-0", -0], ["+12", 12], [".25", .25], ["-12.5", -12.5], ["1.", 1], ["1.50e2", 150], ["5e-324", 5e-324], ["9007199254740991", Number.MAX_SAFE_INTEGER], ["-9007199254740991", Number.MIN_SAFE_INTEGER]]) {
    const result = parse("number", null, text); assert.equal(result.changed, true); assert.ok(Object.is(result.value, value), text);
  }
  assert.deepEqual(parse("number", 31, "31.00"), { changed: false });
  assert.deepEqual(parse("number", .25, "25e-2"), { changed: false });
});

test("native Number rejects radix input, whitespace, unsafe integers, overflow, underflow and rounded decimals", () => {
  for (const text of [" ", " 1", "1 ", "1\n", "0x20", "0o20", "0b10", "1_000", "1,5", "Infinity", "NaN", ".inf", "1e309", "9007199254740992", "-9007199254740992", "0.10000000000000001", "1.0000000000000001", "1e-324", "1.234567890123456789", "1 2", "+", "-", "."]) {
    assert.throws(() => parse("number", null, text), /finite decimal|lose precision/, text);
  }
  assert.throws(() => parse("number", null, "1".repeat(4097)), /too long/);
});

test("native scalar models decline incompatible authored values without coercion or fabricated blanks", () => {
  const hostile = { toString() { throw Error("do not coerce"); }, valueOf() { throw Error("do not coerce"); } };
  for (const type of ["number", "date", "datetime"]) {
    for (const value of [false, true, [], {}, hostile, new Number(2), new String("2028-02-29")]) { assert.equal(api.nativePropertyValue(type, value), null); }
  }
  for (const value of [NaN, Infinity, -Infinity, "31"]) { assert.equal(api.nativePropertyValue("number", value), null); }
  assert.equal(api.nativePropertyValue("text", "2028-02-29"), null);
  assert.throws(() => api.parseNativePropertyValue({ type: "number", value: "31" }, "31"), /control.*valid/);
});

test("native Date controls retain the exact maximum and Gregorian leap boundaries", () => {
  for (const value of ["0001-01-01", "2000-02-29", "2028-02-29", "2400-02-29", "9999-12-31"]) {
    const control = model("date", value); assert.equal(control.inputType, "date"); assert.equal(control.max, "9999-12-31"); assert.equal(control.value, value);
    assert.deepEqual(api.parseNativePropertyValue(control, value), { changed: false });
    assert.deepEqual(parse("date", null, value), { changed: true, value });
  }
  for (const value of ["0000-01-01", "10000-01-01", "1900-02-29", "2027-02-29", "2028-04-31", "2028-00-01", "2028-01-00", "2028-13-01", "2028-2-9", "02/29/2028", "2028-02-29Z", "2028-02-29 "]) {
    assert.equal(api.nativePropertyValue("date", value), null, value); assert.throws(() => parse("date", null, value), /valid YYYY-MM-DD/, value);
  }
});

test("native DateTime preserves untouched T, space, minute and second source forms", () => {
  for (const [authored, displayed] of [["2028-02-29T12:34", "2028-02-29T12:34"], ["2028-02-29 12:34", "2028-02-29T12:34"], ["2028-02-29T12:34:00", "2028-02-29T12:34"], ["2028-02-29 12:34:56", "2028-02-29T12:34:56"]]) {
    const control = model("datetime", authored); assert.equal(control.inputType, "datetime-local"); assert.equal(control.max, "9999-12-31T23:59"); assert.equal(control.step, undefined);
    assert.equal(control.value, displayed); assert.equal(control.requiresSourceEdit, false); assert.deepEqual(api.parseNativePropertyValue(control, displayed), { changed: false });
    assert.deepEqual(api.parseNativePropertyValue(control, "2028-03-01T01:02"), { changed: true, value: "2028-03-01T01:02:00" });
  }
  assert.deepEqual(parse("datetime", "2028-02-29 12:34", "2028-02-29T12:34:00"), { changed: false });
  assert.deepEqual(parse("datetime", null, "2028-02-29T12:34:56"), { changed: true, value: "2028-02-29T12:34:56" });
});

test("native DateTime enforces local shape, calendar, clock and exact maximum without timezone coercion", () => {
  assert.deepEqual(parse("datetime", null, "9999-12-31T23:59"), { changed: true, value: "9999-12-31T23:59:00" });
  for (const value of ["0000-01-01T00:00", "10000-01-01T00:00", "2027-02-29T12:34", "2028-02-29T24:00", "2028-02-29T23:60", "2028-02-29T23:59:60", "2028-02-29 12:34", "2028-02-29T12:34Z", "2028-02-29T12:34:56.1", "2028-02-29T12:34+01:00", "9999-12-31T23:59:01", "2028-02-29T12:34 "]) {
    assert.throws(() => parse("datetime", null, value), /valid local date and time/, value);
  }
  for (const value of ["2028-02-29T12:34+24:00", "2028-02-29T12:34+01:60", "2028-02-29T12:34:61", "2028-02-29"]) { assert.equal(api.nativePropertyValue("datetime", value), null); }
});

test("advanced authored DateTimes project written wall time and refuse silent suffix conversion", () => {
  for (const authored of ["2028-01-01T00:15Z", "2028-01-01 00:15:05-11:30", "2028-01-01T00:15:05+0530", "2028-01-01T00:15:05.123456789+05:30", "2028-01-01T00:15:00.000"]) {
    const control = model("datetime", authored);
    assert.equal(control.value, "2028-01-01T00:15" + (authored.includes(":05") ? ":05" : ""));
    assert.equal(control.requiresSourceEdit, true); assert.ok(control.sourceHint.includes(authored));
    assert.deepEqual(api.parseNativePropertyValue(control, control.value), { changed: false });
    assert.throws(() => api.parseNativePropertyValue(control, "2028-01-02T00:15"), /Source.*timezone or fractional seconds/);
    assert.deepEqual(api.parseNativePropertyValue(control, ""), { changed: true, value: null });
  }
});

test("native projections do not depend on process locale or local Date normalization", () => {
  const original = globalThis.Date;
  globalThis.Date = class { constructor() { throw Error("native wall-clock values must not use Date"); } static UTC() { throw Error("no UTC coercion"); } };
  try {
    assert.equal(model("date", "2028-02-29").value, "2028-02-29");
    assert.equal(model("datetime", "2028-12-31T23:59:05-11:30").value, "2028-12-31T23:59:05");
    assert.deepEqual(parse("datetime", "2028-03-26T01:30", "2028-03-26T02:30"), { changed: true, value: "2028-03-26T02:30:00" });
  } finally { globalThis.Date = original; }
});

test("native no-ops preserve actual YAML radix, precision, comments, date spelling, BOM and CRLF", () => {
  const source = '\ufeff---\r\nhex: 0x1F # radix\r\nfloat: 1.50\r\nbig: 12345678901234567890\r\nrounded: 0.10000000000000001\r\ndate: 2028-02-29\r\ntime: "2028-02-29 12:34:00" # source spelling\r\nzone: "2028-02-29T12:34:56.123456789+05:30"\r\n---\r\n# Body λ 😀\r\n';
  const values = api.parseMarkdown(source).frontmatter, lexemes = api.numericLexemes(source);
  for (const [name, value] of Object.entries(values)) {
    const type = name === "date" ? "date" : ["time", "zone"].includes(name) ? "datetime" : "number", control = model(type, value, lexemes.get(name));
    const result = api.parseNativePropertyValue(control, control.value);
    assert.deepEqual(result, { changed: false });
    const next = result.changed ? api.updateFrontmatter(source, draft => { draft[name] = result.value; }) : source;
    assert.equal(next, source);
  }
  const changed = api.parseNativePropertyValue(model("number", values.hex, lexemes.get("hex")), "32");
  const next = api.updateFrontmatter(source, draft => { draft.hex = changed.value; });
  assert.equal(next, source.replace("0x1F # radix", "0x20 # radix"));
  const cleared = api.parseNativePropertyValue(model("date", values.date), "");
  const empty = api.updateFrontmatter(source, draft => { draft.date = cleared.value; });
  assert.equal(api.parseMarkdown(empty).frontmatter.date, null); assert.ok(empty.endsWith("# Body λ 😀\r\n"));
  assert.ok(empty.includes("rounded: 0.10000000000000001\r\n")); assert.ok(empty.startsWith("\ufeff---\r\n"));
});
