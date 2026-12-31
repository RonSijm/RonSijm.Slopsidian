import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const runtime = fileURLToPath(new URL("../.runtime/", import.meta.url));
await mkdir(runtime, { recursive: true });
const directory = await mkdtemp(join(runtime, "markdown-context-test-")), outfile = join(directory, "context.mjs");
await build({ entryPoints: [fileURLToPath(new URL("../client/markdown-context.ts", import.meta.url))], outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
const { markdownContextAt: at } = await import(pathToFileURL(outfile).href);
const click = (text, needle, shift = 1) => at(text, text.indexOf(needle) + shift);
const span = (text, needle) => ({ from: text.indexOf(needle), to: text.indexOf(needle) + needle.length });
function exact(text, needle, expected, shift = 1) {
  const token = click(text, needle, shift); assert.ok(token, "Clickable source " + needle); assert.deepEqual(token, { ...span(text, needle), editFrom: text.indexOf(needle), editTo: text.indexOf(needle) + needle.length, ...expected }); return token;
}

test("wiki owners include all brackets while native editing selects the body including alias", () => {
  const text = "😀 [[Folder/Note#Heading|Visible alias Ω]] then ![[Drawing.canvas|300]]";
  for (const [needle, target] of [["[[Folder/Note#Heading|Visible alias Ω]]", "Folder/Note#Heading"], ["![[Drawing.canvas|300]]", "Drawing.canvas"]]) {
    exact(text, needle, { type: "internal-link", text: target, wiki: true, editFrom: text.indexOf(needle) + (needle.startsWith("!") ? 3 : 2), editTo: text.indexOf(needle) + needle.length - 2 });
  }
});
test("inline Markdown URL owns its label, title and delimiters but only the destination is edited", () => {
  const text = 'before [label Ω](<Folder/Other%20note.md#Part> "Retain title") after', needle = '[label Ω](<Folder/Other%20note.md#Part> "Retain title")', url = "Folder/Other%20note.md#Part";
  const token = exact(text, needle, { type: "internal-link", text: "Folder/Other note.md#Part", wiki: false, editFrom: text.indexOf(url), editTo: text.indexOf(url) + url.length });
  assert.deepEqual(at(text, text.indexOf("Retain title") + 3), token);
});
test("external Markdown links normalize URL hosts, Unicode and entities without changing edit offsets", () => {
  const needle = '[label](https://EXAMPLE.com/Ω?q=1&amp;x=2 "title")', url = "https://EXAMPLE.com/Ω?q=1&amp;x=2";
  exact(needle, needle, { type: "external-link", text: "https://example.com/%CE%A9?q=1&x=2", href: "https://example.com/%CE%A9?q=1&x=2", editFrom: needle.indexOf(url), editTo: needle.indexOf(url) + url.length });
});
test("escaped balanced destination delimiters are decoded only in their semantic value", () => {
  const text = String.raw`[internal](Folder/A\(B\).md) [external](https://example.com/a\(b\))`, internal = String.raw`[internal](Folder/A\(B\).md)`, external = String.raw`[external](https://example.com/a\(b\))`;
  exact(text, internal, { type: "internal-link", text: "Folder/A(B).md", wiki: false, editFrom: text.indexOf("Folder"), editTo: text.indexOf("Folder") + String.raw`Folder/A\(B\).md`.length });
  exact(text, external, { type: "external-link", text: "https://example.com/a(b)", href: "https://example.com/a(b)", editFrom: text.indexOf("https:"), editTo: text.indexOf("https:") + String.raw`https://example.com/a\(b\)`.length });
});
test("bare and angle autolinks support URL and mail tokens with source-specific destinations", () => {
  for (const [needle, text, edited] of [["https://EXAMPLE.com/path", "https://example.com/path", "https://EXAMPLE.com/path"], ["www.example.com", "https://www.example.com/", "www.example.com"], ["<https://EXAMPLE.com>", "https://example.com/", "https://EXAMPLE.com"], ["<person+label@example.com>", "mailto:person+label@example.com", "person+label@example.com"], ["person@example.com", "mailto:person@example.com", "person@example.com"]]) {
    const source = "before " + needle + " after", from = source.indexOf(edited);
    exact(source, needle, { type: "external-link", text, href: text, editFrom: from, editTo: from + edited.length });
  }
});
test("explicit, collapsed and shortcut references resolve first mixed-case definition without editing it", () => {
  const text = '[Label][MiXeD] and [mixed][] and [MIXED]\n\n[mixed]: <https://EXAMPLE.com/first> "title"\n[MIXED]: https://example.com/second\n';
  for (const needle of ["[Label][MiXeD]", "[mixed][]", "[MIXED]"]) {
    const token = exact(text, needle, { type: "external-ref-link", text: "mixed", href: "https://example.com/first" });
    assert.ok(token.editTo < text.indexOf("[mixed]:"), "No targetPosition from the definition is offered for editing");
  }
});
test("relative reference destinations retain native external-ref classification and literal href normalization", () => {
  const text = "[source][Relative]\n\n[relative]: <Other%20note.md#Part>\n";
  exact(text, "[source][Relative]", { type: "external-ref-link", text: "relative", href: "Other%20note.md#Part" });
});
test("reference labels use Unicode case folding and collapsed internal whitespace", () => {
  const text = "[caption][ Ω\tMiXeD ]\n\n[ω mixed]: https://example.com/ref\n";
  exact(text, "[caption][ Ω\tMiXeD ]", { type: "external-ref-link", text: "ω mixed", href: "https://example.com/ref" });
});
test("unresolved references and malformed percent-encoded internal links remain ordinary text", () => {
  for (const text of ["[caption][missing]", "[missing]", "[caption](A%ZZ.md)"]) assert.equal(at(text, 3), null);
});
test("tags preserve the hashtag owner and select only the editable name", () => {
  const text = "😀 #Nested/Ωmega and #second";
  exact(text, "#Nested/Ωmega", { type: "tag", text: "#Nested/Ωmega", editFrom: text.indexOf("#Nested") + 1 });
  exact(text, "#second", { type: "tag", text: "#second", editFrom: text.indexOf("#second") + 1 });
  assert.equal(click("#123", "#123"), null);
});
test("tags and footnote-shaped strings in a real URL belong to the URL token", () => {
  const text = "[caption](https://example.com/#fragment)";
  assert.equal(at(text, text.indexOf("#fragment") + 3)?.type, "external-link");
  assert.equal(click("https://example.com/#fragment", "#fragment")?.type, "external-link");
});
test("footrefs find the first case-folded definition and expose only its exact raw definition span", () => {
  const text = "Before [^NoTe] after.\r\n\r\n[^note]: First Ω\r\n    continued 😀\r\n\r\n[^NOTE]: Second\r\n";
  const definition = "[^note]: First Ω\r\n    continued 😀", token = exact(text, "[^NoTe]", { type: "footref", text: "note", footnote: span(text, definition) });
  assert.equal(text.slice(token.footnote.from, token.footnote.to), definition);
});
test("missing footnote definitions do not disable the clicked ref token or borrow another definition", () => {
  exact("See [^missing].", "[^missing]", { type: "footref", text: "missing" });
  assert.equal(at("[^note]: Definition only", 3), null);
});
test("block IDs at repeated positions keep the exact clicked marker rather than the cache's last duplicate", () => {
  const text = "First ^same\n\nSecond ^same";
  const a = at(text, text.indexOf("^same") + 2), b = at(text, text.lastIndexOf("^same") + 2);
  assert.equal(a.type, "blockid"); assert.equal(a.text, "^same"); assert.equal(a.from, text.indexOf("^same")); assert.equal(a.to, a.from + 5);
  assert.equal(b.from, text.lastIndexOf("^same")); assert.equal(b.to, b.from + 5);
});
test("code, raw HTML, YAML, math and closed or unclosed comments never manufacture clicked links/tags/refs", () => {
  const hidden = "[[Hidden]] #hidden [^hidden] https://example.com/hidden";
  const fixtures = ["`" + hidden + "`", "```md\n" + hidden + "\n```", "    " + hidden, "<div>\n" + hidden + "\n</div>", '<a href="[[Hidden]]">literal</a>', "---\nlabel: '" + hidden + "'\n---\n", "$" + hidden + "$", "$$\n" + hidden + "\n$$", "<!-- " + hidden + " -->", "%% " + hidden + " %%", "%% " + hidden];
  for (const text of fixtures) for (const needle of ["[[Hidden]]", "#hidden", "[^hidden]", "https://example.com/hidden"]) {
    const index = text.indexOf(needle); if (index >= 0) assert.equal(at(text, index + 2), null, text + " @ " + needle);
  }
});
test("escaped markup stays plain while valid atoms outside comments and code remain available", () => {
  const text = String.raw`\[[Escaped]] \#escaped \[^escaped] 
%% [[Comment]] %% [[Visible]] and \` + "`literal` #visible";
  for (const needle of ["[[Escaped]]", "#escaped", "[^escaped]", "[[Comment]]"]) assert.equal(click(text, needle), null);
  assert.equal(click(text, "[[Visible]]")?.text, "Visible"); assert.equal(click(text, "#visible")?.text, "#visible");
});
test("wiki-like strings in URL/title and footrefs in inline footnotes cannot retarget another owner", () => {
  const text = '[url](https://example.com/[[NotWiki]] "[[NotWikiEither]]") and ^[inline [^missing]]';
  assert.equal(click(text, "[[NotWiki]]")?.type, "external-link"); assert.equal(click(text, "[[NotWikiEither]]")?.type, "external-link"); assert.equal(click(text, "[^missing]"), null);
});
test("mixed line endings and astral Unicode preserve original UTF-16 owner and edit ranges", () => {
  const text = "😀 before\r\n\r\n<details>raw</details>\n\n[λ😀](Other%20note.md)\r\n[[Ω#^block|alias😀]]\n#tag";
  for (const needle of ["[λ😀](Other%20note.md)", "[[Ω#^block|alias😀]]", "#tag"]) {
    const value = click(text, needle); assert.ok(value); assert.equal(value.from, text.indexOf(needle)); assert.equal(value.to, text.indexOf(needle) + needle.length); assert.ok(value.editFrom >= value.from && value.editTo <= value.to);
  }
});
test("adjacent duplicate owners and endpoint offsets select a deterministic exact source occurrence", () => {
  const text = "[[Same]][[Same]]", left = at(text, 2), right = at(text, 10);
  assert.equal(left.from, 0); assert.equal(right.from, 8); assert.deepEqual(at(text, 8), left); assert.deepEqual(at(text, text.length), right);
  for (const offset of [-1, text.length + 1, NaN, Infinity, 1.5]) assert.equal(at(text, offset), null);
  assert.equal(at("plain", 3), null); assert.equal(at("", 0), null);
});
