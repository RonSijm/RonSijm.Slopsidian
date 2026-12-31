import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { build } from "esbuild";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import vm from "node:vm";

const owned = import.meta.dirname, root = resolve(owned, "../../../.."), privateRoot = resolve(owned, "../.."), output = join(owned, "native-ports-2"), hash = value => createHash("sha256").update(value).digest("hex");
await mkdir(output); await copyFile(import.meta.filename, join(output, "executed-native-comparison.mjs"));
const campaign = join(root, ".runtime/roadmap-continuation-2026-12-30c"), registry = JSON.parse(await readFile(join(campaign, "native-link-menu-methods.json"), "utf8"));
const asar = await readFile(join(root, ".runtime/obsidian-1.12.7/app/resources/obsidian.asar")), header = JSON.parse(asar.subarray(16, 16 + asar.readUInt32LE(12))), entry = header.files["app.js"], begin = 8 + asar.readUInt32LE(4) + Number(entry.offset), app = asar.subarray(begin, begin + entry.size).toString("utf8");
assert.equal(hash(app), "cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851"); assert.equal(hash(app), registry.appJsSha256);
const methods = {};
for (const name of ["getClickableTokenAt", "getClickableTokenHref"]) {
  const raw = (await readFile(join(campaign, "native-" + name + ".raw.js"), "utf8")).trimEnd(), expected = registry.methods.find(method => method.name === name);
  assert.equal(hash(raw), expected.sha256); assert.equal(app.slice(expected.offset, expected.offset + expected.length), raw); methods[name] = raw;
}
const helpers = {};
for (const name of ["YC", "QC", "XC", "MT", "tu", "su"]) {
  const start = app.indexOf("function " + name + "("), end = app.indexOf("}function ", start);
  assert.ok(start > 0 && end > start); helpers[name] = app.slice(start, end + 1);
}
await writeFile(join(output, "selected-reference.json"), JSON.stringify({ appJsSha256: registry.appJsSha256, methods, helpers, helpersSha256: Object.fromEntries(Object.entries(helpers).map(([name, text]) => [name, hash(text)])) }, null, 2) + "\n", { flag: "wx" });
const outfile = join(output, "subject.mjs");
await build({ entryPoints: [join(privateRoot, "client/markdown-context.ts")], outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
const { markdownContextAt } = await import(pathToFileURL(outfile).href), normalizationLogs = [];
const context = vm.createContext({ URL, decodeURI, encodeURI, console: { log: value => normalizationLogs.push(String(value)) } });
vm.runInContext('Array.prototype.contains=function(value){return this.includes(value)};String.prototype.contains=function(value){return this.includes(value)};var eu=/\\u00A0|\\u202F/g;var Vy=[];function zx(){return false}function Zc(value){return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(value)}', context);
for (const text of Object.values(helpers)) vm.runInContext(text, context);
const key = Symbol("declared-token-class"); context.$d = key;
const location = (text, offset) => ({ line: text.slice(0, offset).split("\n").length - 1, ch: offset - text.lastIndexOf("\n", offset - 1) - 1 });
context.IA = (doc, point) => doc.line(point.line + 1).from + point.ch;
context.OA = (doc, offset) => location(doc.text, offset);
context.tp = state => ({ iterate({ from, to, enter }) { for (const token of state.tokens) if (token.to >= from && token.from <= to) enter({ from: token.from, to: token.to, type: { prop(value) { assert.equal(value, key); return token.style; } } }); } });
const nativeAt = vm.runInContext("(" + methods.getClickableTokenAt + ")", context), nativeHref = vm.runInContext("(" + methods.getClickableTokenHref + ")", context);
const token = (from, to, style) => ({ from, to, style }), cases = [];
function wiki(text) {
  const from = text.indexOf(text.includes("![[") ? "![[" : "[["), body = from + (text[from] === "!" ? 3 : 2), to = text.indexOf("]]", body) + 2;
  cases.push({ id: "wiki-" + cases.length, text, click: body + 1, tokens: [token(from, body, "formatting-link"), token(body, to - 2, "hmd-internal-link"), token(to - 2, to, "formatting-link")], edit: "native-body" });
}
for (const text of ["prefix [[Note#Heading|Alias Ω]]", "![[Embed.md|Label]]", String.raw`[[Note\|Visible alias]]`, "[[A%23B.md#Heading]]", String.raw`[[A\]B.md#Heading|Alias]]`]) wiki(text);
function inline(text) {
  const from = text.indexOf("["), start = text.indexOf("](") + 2, end = text.lastIndexOf(")");
  cases.push({ id: "markdown-" + cases.length, text, click: from + 2, tokens: [token(from, start, "link"), token(start, end, "string url"), token(end, end + 1, "formatting-link")], edit: "native-url" });
}
for (const text of ["[caption](A%20B.md#Heading)", "[caption](A%2520.md)", "[caption](A%23B.md)", "[caption](https://EXAMPLE.com/Ω)", "[caption](mailto:person@example.com)"]) inline(text);
for (const text of ["https://EXAMPLE.com/path", "www.example.com", "person@example.com"]) cases.push({ id: "autolink-" + cases.length, text, click: 2, tokens: [token(0, text.length, "url")], edit: "native-url" });
cases.push({ id: "tag", text: "#Nested/Ωmega", click: 3, tokens: [token(0, 13, "hashtag")], edit: "native-tag-name" });
cases[cases.length - 1].tokens[0].to = cases[cases.length - 1].text.length;
cases.push({ id: "footref", text: "[^NoTe]", click: 3, tokens: [token(0, 2, "footref formatting-link-start"), token(2, 6, "footref"), token(6, 7, "footref formatting-link-end")], edit: "native-owner" });
cases.push({ id: "blockid", text: "^same", click: 2, tokens: [token(0, 5, "blockid")], edit: "native-owner" });
for (const [label, href] of [["MiXeD", "https://EXAMPLE.com/first"], ["Relative", "Other%20note.md#Part"]]) {
  const text = "[caption][" + label + "]\n\n[" + label.toLowerCase() + "]: " + href, from = text.indexOf(label), to = from + label.length;
  cases.push({ id: "reference-" + cases.length, text, click: 2, tokens: [token(0, from, "link"), token(from, to, "string url hmd-footref2"), token(to, to + 1, "formatting-link")], referenceLinks: [{ id: label, link: href }], edit: "no-reference-edit" });
}
const results = [];
for (const item of cases) {
  const starts = [0]; for (let cursor = 0; cursor < item.text.length; cursor++) if (item.text[cursor] === "\n") starts.push(cursor + 1);
  const doc = { text: item.text, line(number) { const from = starts[number - 1], newline = item.text.indexOf("\n", from); return { from, to: newline < 0 ? item.text.length : newline }; }, sliceString(from, to) { return item.text.slice(from, to); } };
  const subject = { cm: { state: { doc, tokens: item.tokens } }, file: { path: "Synthetic.md" }, app: { metadataCache: { getFileCache() { return { referenceLinks: item.referenceLinks ?? [] }; } } } };
  const native = nativeAt.call(subject, location(item.text, item.click)), actual = markdownContextAt(item.text, item.click);
  assert.ok(native && actual, item.id); assert.equal(actual.type, native.type, item.id + " native type"); assert.equal(actual.text, native.text, item.id + " native presentation text");
  const nativeFrom = context.IA(doc, native.start), nativeTo = context.IA(doc, native.end);
  if (item.edit !== "no-reference-edit") { assert.equal(actual.editFrom, nativeFrom + (item.edit === "native-tag-name" ? 1 : 0), item.id + " edit start"); assert.equal(actual.editTo, nativeTo, item.id + " edit end"); }
  let href = null;
  if (actual.type === "external-link" || actual.type === "external-ref-link") { href = nativeHref.call(subject, native); assert.equal(actual.href, context.QC(href), item.id + " resolved normalized href"); }
  results.push({ id: item.id, native: { type: native.type, text: native.text, from: nativeFrom, to: nativeTo, href }, actual, declaredTokens: item.tokens, status: "passed" });
}
const report = { status: "passed", sourceBinding: { appJsSha256: registry.appJsSha256, methods: registry.methods.filter(method => methods[method.name]), modelRawSha256: hash(await readFile(join(privateRoot, "client/markdown-context.ts"))), helperRawSha256: hash(await readFile(import.meta.filename)) }, cases: results.length, results, normalizationLogs,
  scope: "Exact selected native getClickableTokenAt/getClickableTokenHref and six source-extracted native helpers executed with explicitly declared grammar-class and metadata ports. Compares type/text/native edit span and QC-normalized href; the local model separately owns full clicked source spans and structured destinations. No original full-app/native lexer, user input, OS delivery or runtime parity claim.",
  declaredPorts: ["tp iterates the listed style spans; these are not claimed to be original native lexer output", "IA/OA/doc implement raw UTF-16 line/offset access for these LF fixtures", "$d identifies declared style props", "Array/String contains aliases are local to the isolated VM", "Zc is a finite email predicate port for the one basic accepted email case", "Vy empty and zx false omit native media-alias presentation, which is not asserted", "referenceLinks contains the listed already-associated original label and definition URI; first-definition grammar resolution is separately tested by actual Lezer fixtures"],
};
await writeFile(join(output, "report.json"), JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, cases: report.cases, selectedNativeMethods: 2, exactNativeHelpers: 6, scope: "declared-token-and-cache ports; not native lexer or full application" }));
