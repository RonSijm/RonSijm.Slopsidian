import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDocument } from "yaml";
import { clearFrontmatterProperties, reorderFrontmatterProperties } from "../client/markdown.ts";

const headerText = source => /^\uFEFF?---[^\n]*\n([\s\S]*?)^---[^\n]*(?:\n|$)/m.exec(source)?.[1];
const properties = source => parseDocument(headerText(source), { uniqueKeys: true }).toJS({ maxAliasCount: 50 });
const propertyNames = source => parseDocument(headerText(source)).contents.items.map(pair => pair.key.value);

test("root ordering retains structured values, comments, exact numeric tokens, BOM, CRLF and body bytes", () => {
  const body = "\r\n# Body Ω 😀\r\nKeep --- inline and final bytes\r\n";
  const source = "\ufeff---  \r\n# Heading comment\r\namount: 9007199254740993 # integer comment\r\nfraction: 0.1234567890123456789\r\nstructured: { nested: [one, false, null, 1.50, -0] } # subtree\r\nquoted: 'Keep: exact' # text comment\r\n---\t\r\n" + body;
  const result = reorderFrontmatterProperties(source, ["quoted", "structured", "amount", "fraction"]);
  assert.deepEqual(propertyNames(result), ["quoted", "structured", "amount", "fraction"]);
  assert.deepEqual(properties(result), properties(source));
  for (const token of ["9007199254740993", "0.1234567890123456789", "1.50", "-0", "# Heading comment", "# integer comment", "# subtree", "# text comment"]) {
    assert.equal(result.split(token).length - 1, 1, token);
  }
  assert.ok(Object.is(properties(result).structured.nested.at(-1), -0));
  assert.ok(result.startsWith("\ufeff---  \r\n"));
  assert.ok(result.endsWith("---\t\r\n" + body));
  assert.ok(!/(?<!\r)\n/.test(result));
});

test("partial ordering ignores missing requested keys and appends other existing properties in original order", () => {
  const source = "---\nfirst: 1\nsecond: false\nthird: null\nfourth: [exact]\n---\nBody";
  const result = reorderFrontmatterProperties(source, ["missing", "third"]);
  assert.deepEqual(propertyNames(result), ["third", "first", "second", "fourth"]);
  assert.deepEqual(properties(result), properties(source));
  assert.equal(Object.hasOwn(properties(result), "missing"), false);
  assert.ok(result.endsWith("---\nBody"));
});

test("unchanged, empty and absent orders return the exact source without YAML reformatting", () => {
  const source = '\ufeff---\r\n{ first: 1.50, "second": [a,b] } # Keep spaces\r\n---  \r\nBody\n';
  for (const order of [[], ["first"], ["missing"], ["missing", "first", "second"]]) {
    assert.equal(reorderFrontmatterProperties(source, order), source);
  }
  for (const empty of ["---\n---\nBody", "---\n# Comment only\n---\nBody", "---\n{}\n---\nBody", "\ufeff# No YAML\r\n"]) {
    assert.equal(reorderFrontmatterProperties(empty, ["missing"]), empty);
  }
});

test("ordering uses exact names and preserves case variants and special own property names", () => {
  const source = '---\nAlpha: one\nalpha: two\n__proto__: { safe: true }\nconstructor: original\n" spaced ": value\n---\nBody\n';
  const result = reorderFrontmatterProperties(source, ["constructor", "__proto__", "alpha", " spaced "]);
  assert.deepEqual(propertyNames(result), ["constructor", "__proto__", "alpha", " spaced ", "Alpha"]);
  assert.deepEqual(properties(result), properties(source));
  assert.equal(Object.hasOwn(properties(result), "__proto__"), true);
});

test("ordering follows the header newline convention independently of body newlines", () => {
  for (const [newline, body] of [["\n", "Body\r\nExact\r\n"], ["\r\n", "Body\nExact\n"]]) {
    const source = ["---", "first: 1", "second: false", "---", ""].join(newline) + body;
    const result = reorderFrontmatterProperties(source, ["second"]);
    assert.equal(result.slice(0, result.length - body.length), ["---", "second: false", "first: 1", "---", ""].join(newline));
    assert.ok(result.endsWith(body));
  }
});

test("safe anchor groups and cyclic aliases retain their node sharing while unrelated properties move", () => {
  const source = "---\nfirst: before\nshared: &shared\n  value: 1.50\n  self: *shared\ncopy: *shared\nlast: after\n---\nBody\n";
  const result = reorderFrontmatterProperties(source, ["last", "shared", "copy", "first"]), value = properties(result);
  assert.deepEqual(propertyNames(result), ["last", "shared", "copy", "first"]);
  assert.equal(value.shared, value.copy);
  assert.equal(value.shared.self, value.shared);
  assert.match(result, /value: 1\.50/);
  assert.match(result, /copy: \*shared/);
  assert.ok(result.endsWith("---\nBody\n"));
});

test("ordering refuses forward aliases without returning altered source", () => {
  const source = "---\nshared: &shared { value: kept }\ncopy: *shared\nlast: after\n---\nBody\n";
  assert.throws(() => reorderFrontmatterProperties(source, ["copy", "shared"]), /alias|anchor/i);
  assert.equal(properties(source).copy.value, "kept");
});

test("ordering refuses alias rebinding even when reused anchors hold equal values", () => {
  for (const second of ["{ value: kept }", "{ value: changed }"]) {
    const source = `---\nfirst: &same { value: kept }\ncopy: *same\nsecond: &same ${second}\n---\nBody\n`;
    assert.throws(() => reorderFrontmatterProperties(source, ["first", "second", "copy"]), /alias|anchor/i);
    const value = properties(source);
    assert.equal(value.copy, value.first);
    assert.notEqual(value.copy, value.second);
  }
});

test("malformed orders, duplicate names, holes and accessor entries are rejected before use", () => {
  const source = "---\nfirst: 1\nsecond: false\n---\nBody\n";
  const accessor = ["first"]; let reads = 0;
  Object.defineProperty(accessor, 0, { get() { reads++; return "second"; } });
  for (const order of [null, {}, "first", [1], [null], [""], ["  "], ["line\nbreak"], ["nul\0name"], ["first", "first"], new Array(1), accessor]) {
    assert.throws(() => reorderFrontmatterProperties(source, order), /property|order|text/i);
  }
  assert.equal(reads, 0);
});

test("malformed or duplicate YAML and unsupported property names cannot be reordered", () => {
  for (const yaml of ["first: [broken", "first: one\nfirst: two", "- list", "scalar", "1: value\nsecond: false", '"": value\nsecond: false', '? [complex, key]\n: value\nsecond: false']) {
    assert.throws(() => reorderFrontmatterProperties(`---\n${yaml}\n---\nBody\n`, ["second"]));
  }
  assert.throws(() => reorderFrontmatterProperties("---\nfirst: 1\n", ["first"]), /closing/);
  assert.throws(() => reorderFrontmatterProperties("---\ncopy: *missing\n---\nBody\n", ["copy"]), /alias|anchor/i);
});

test("Clear removes the whole valid YAML header and preserves BOM and every body byte", () => {
  const body = "\r\n# Exact body 😀\n\n---\nMore body\r\n";
  const source = "\ufeff--- \r\n# Keep until explicit Clear\r\nshared: &shared { value: 1.50 }\r\ncopy: *shared\r\n---\t\r\n" + body;
  assert.equal(clearFrontmatterProperties(source), "\ufeff" + body);
  assert.equal(clearFrontmatterProperties(source.slice(1)), body);
});

test("Clear handles empty/comment-only headers and a closing delimiter at EOF", () => {
  for (const yaml of ["", "# Empty properties\n", "{}\n"]) { assert.equal(clearFrontmatterProperties(`---\n${yaml}---\nBody`), "Body"); }
  assert.equal(clearFrontmatterProperties("---\nfirst: 1\n---"), "");
  assert.equal(clearFrontmatterProperties("\ufeff---\nfirst: 1\n---"), "\ufeff");
  for (const source of ["", "\ufeff", "--- horizontal rule\nBody", "# No YAML\r\n", "Body\n---\nfirst: 1\n---\n"]) { assert.equal(clearFrontmatterProperties(source), source); }
});

test("Clear rejects malformed, duplicate, nonmapping or unresolved-alias properties", () => {
  for (const source of ["---\nfirst: [broken\n---\nBody", "---\nfirst: one\nfirst: two\n---\nBody", "---\nfirst: 1\n", "---\n- list\n---\nBody", "---\nscalar\n---\nBody", "---\ncopy: *missing\n---\nBody"]) {
    assert.throws(() => clearFrontmatterProperties(source));
  }
});
