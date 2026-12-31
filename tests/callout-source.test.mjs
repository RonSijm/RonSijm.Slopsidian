import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, api;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/callout-source-tests-"));
  const outfile = join(directory, "source.mjs");
  await build({ stdin: { contents: 'export * from "./client/callout-source"; export { markdownSupport } from "./client/editor-language";', resolveDir: root }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
  api = await import(pathToFileURL(outfile).href);
});
after(async () => { if (directory) await rm(directory, { recursive: true }); });
const spans = source => api.calloutSources(source, api.markdownSupport.language.parser.parse(source.replace(/\r\n|\r/g, ending => ending.length === 2 ? " \n" : "\n")));

test("callout spans keep exact UTF16 physical headers, nested quote offsets and whole outer list owners", () => {
  for (const ending of ["\n", "\r\n", "\r"]) {
    const before = ["\ufeff---", "opaque: 'λ 😀'", "---", "Before 😀", ""].join(ending) + ending;
    const owner = ["12. Parent task", "", "    > [!  Custom Type |  meta|flag ]+ **Outer λ**", "    > Body 😀", "    >", "    > - > [!tip]- Inner", "    >   > Inner body", "13. Sibling"].join(ending);
    const source = before + owner + ending + ending + "After exact  \t", entries = spans(source);
    assert.equal(entries.length, 2);
    assert.deepEqual(entries.map(row => [row.type, row.metadata, row.fold, row.line, row.ownerKind]), [["custom-type", "  meta|flag ", "+", 7, "OrderedList"], ["tip", undefined, "-", 10, "OrderedList"]]);
    for (const row of entries) {
      assert.equal(source[row.from], ">"); assert.equal(source.slice(row.markerFrom, row.markerFrom + 2), "[!");
      assert.equal(source.slice(row.headerFrom, row.headerTo), source.split(/\r\n|\n|\r/)[row.line]);
      assert.equal(row.ownerFrom, before.length); assert.ok(row.ownerTo >= before.length + owner.length && row.ownerTo <= before.length + owner.length + (ending === "\r\n" ? 1 : 0));
      assert.equal(source.slice(row.headerFrom, row.markerFrom).includes(">"), true);
    }
    assert.equal(source.slice(entries[0].from, entries[0].headerTo), "> [!  Custom Type |  meta|flag ]+ **Outer λ**");
    assert.equal(source.slice(entries[1].from, entries[1].headerTo), "> [!tip]- Inner");
    assert.equal(source, before + owner + ending + ending + "After exact  \t");
  }
});

test("only first-line quote paragraphs become callouts; code, HTML, YAML and escaped lookalikes stay source", () => {
  const hidden = ["\ufeff---", "raw: |", "  > [!note]+ YAML", "---", "", "```md", "> [!note]+ Fenced", "```", "", "    > [!note]+ Indented", "", "<div>", "> [!note]+ HTML", "</div>", "", "\\> [!note]+ Escaped", "", "> Ordinary", "> [!note]+ Not first", "", "- [ ] > [!note]+ Mid-paragraph", "", "> [!note]+ Real", "> Body"].join("\r\n");
  const entries = spans(hidden);
  assert.equal(entries.length, 1); assert.equal(entries[0].line, 22); assert.equal(hidden.slice(entries[0].markerFrom, entries[0].headerTo), "[!note]+ Real");
});

test("mixed endings and repeated headers retain separate parser identities without nested duplicate owners", () => {
  const source = "- > [!note]+ Same\r\n  > Body\n  >\r  > > [!tip]- Same\r\n  > > Body\n- Other\r\n\r\n> [!note]+ Same\n> Body";
  const entries = spans(source);
  assert.deepEqual(entries.map(row => [row.type, row.line, row.ownerKind]), [["note", 0, "BulletList"], ["tip", 3, "BulletList"], ["note", 7, "Blockquote"]]);
  assert.equal(entries[0].ownerFrom, entries[1].ownerFrom); assert.notEqual(entries[1].ownerFrom, entries[2].ownerFrom);
  assert.equal(new Set(entries.map(row => row.from)).size, 3); assert.ok(Object.isFrozen(entries)); assert.ok(entries.every(Object.isFrozen));
  assert.equal(api.calloutSources("x".repeat(api.MAX_CALLOUT_SOURCE + 1), null).length, 0);
  assert.equal(spans(Array.from({ length: api.MAX_CALLOUTS + 1 }, () => "> [!note]+ Many\n> Body").join("\n\n")).length, 0);
});

test("large/offviewport and incomplete-tree projections cannot start or force parser work", () => {
  const source = "ordinary paragraph\n\n".repeat(16_000) + "- > [!tip]+ Far callout\n  > Body\n\nOutside", parser = api.markdownSupport.language.parser;
  const tree = parser.parse(source), original = parser.parse; let calls = 0;
  parser.parse = () => { calls++; throw Error("projection must use the held parse"); };
  try {
    const entries = api.calloutSources(source, tree); assert.equal(entries.length, 1); assert.ok(entries[0].from > 300_000);
    assert.equal(api.calloutSources(source, tree), entries);
    assert.deepEqual(api.calloutSources(source, null), []); assert.deepEqual(api.calloutSources(source + " changed", tree), []);
    assert.equal(calls, 0);
  } finally { parser.parse = original; }
});
