import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Compartment, EditorState, StateField } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { undoDepth, redoDepth } from "@codemirror/commands";
import { errorLogStub } from "../../../tests/error-log-stub.mjs";
const root = resolve(import.meta.dirname, "../../.."), q = value => JSON.stringify(value, null, 2), sha = value => createHash("sha256").update(value).digest("hex");
const outputArg = process.argv.find(argument => argument.startsWith("--out=")); assert.ok(outputArg, "Supply a NEW --out=<campaign directory>; no app hosts run.");
const out = resolve(root, outputArg.slice(6)), name = relative(import.meta.dirname, out); assert.ok(name && !name.startsWith("..") && !isAbsolute(name)); await mkdir(out);
const product = join(out, "editor.mjs");
await build({ stdin: { contents: 'export {Editor} from "./client/editor";export {MutationLock} from "./client/editor-barrier";export {markdownSourceDecorations} from "./client/live-preview";', resolveDir: root, loader: "ts" }, outfile: product, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub] });
const { Editor, MutationLock, markdownSourceDecorations } = await import(pathToFileURL(product).href), marker = {};
function fixture(content) {
  const api = Object.create(Editor.prototype), plugin = StateField.define({ create: () => marker, update: value => value });
  const owner = { app: { vault: { readOnly: false }, configuration: { get() {} } }, contentEl: { scrollTop: 0 }, getEditingMode: () => "source", getMode: () => "source" };
  const view = { state: null, scrollDOM: owner.contentEl, dom: {}, contentDOM: {}, focus() {}, requestMeasure() {}, dispatch(...specs) { const transaction = specs[0]?.startState ? specs[0] : this.state.update(...specs); this.state = transaction.state; } }; view.dispatch = view.dispatch.bind(view);
  Object.assign(api, { cm: view, owner, darkMode: false, plugins: new Map([["owned-probe", [plugin]]]), mutationLock: new MutationLock(), previewExtension: [], synchronizing: false, foldState: null, columnLayout: { measure() {} } });
  for (const key of ["pluginCompartment", "editableCompartment", "lineSeparatorCompartment", "previewCompartment", "themeCompartment", "spellcheckCompartment", "preferencesCompartment"]) api[key] = new Compartment();
  view.state = api.state(content, true); return { api, view, plugin };
}
const actualFixture = await readFile(join(root, ".runtime/roadmap-config-references-2026-12-30a/browser-apps-6/opfs/fixture/Default.md"), "utf8");
const result = { status: "observed", scope: "Actual Editor.state, Editor.syncValue and source decorations with actual installed CM fields/transactions; rendering/physical CR display remain separate actual-host evidence.", productSource: { path: "client/editor.ts", sha256: sha(await readFile(join(root, "client/editor.ts"))) }, fixtureSha256: sha(actualFixture), cases: [] };
for (const [id, source] of [["exact-failed-driver7-fixture", actualFixture], ["mixed-lf-then-crlf", "---\ntags: [fixture]\n---\n# Heading\r\n\nTail Ω\n"], ["mixed-crlf-then-lf", "# First\r\n\n## Second\nTail\r\n"], ["uniform-lf", "# First\n\n## Second\nTail\n"], ["uniform-crlf", "# First\r\n\r\n## Second\r\nTail\r\n"], ["standalone-cr-existing-policy", "# CR only\rTail Ω\r"]]) {
  const row = { id, source, sourceSha256: sha(source) }; result.cases.push(row);
  try { const f = fixture(source), originalDoc = f.view.state.doc, originalSelection = f.view.state.selection; row.lines = f.view.state.doc.lines; row.separator = f.view.state.lineBreak; row.rawRoundTrip = f.api.getValue() === source; assert.equal(row.rawRoundTrip, true); f.api.syncValue(source, true); assert.equal(f.view.state.doc, originalDoc); assert.equal(f.view.state.selection, originalSelection); assert.equal(f.view.state.field(f.plugin), marker); markdownSourceDecorations(f.view.state); const offset = f.api.posToOffset({ line: 0, ch: 1 }); f.api.replaceRange("OWNED Ω ", { line: 0, ch: 1 }); row.edited = f.api.getValue(); assert.equal(f.api.posToOffset({ line: 0, ch: 1 }), offset); assert.equal(undoDepth(f.view.state), 1); f.api.undo(); assert.equal(f.api.getValue(), source); assert.equal(redoDepth(f.view.state), 1); row.status = "passed"; }
  catch (error) { row.status = "failed"; row.error = error.stack; }
}
for (const [id, before, after] of [["sync-uniform-crlf-to-mixed", "# Old\r\nTail\r\n", actualFixture], ["sync-uniform-lf-to-mixed", "# Old\nTail\n", actualFixture]]) {
  const row = { id, before, after }; result.cases.push(row); try { const f = fixture(before); f.api.syncValue(after, true); assert.equal(f.api.getValue(), after); assert.equal(f.view.state.field(f.plugin), marker); markdownSourceDecorations(f.view.state); row.lines = f.view.state.doc.lines; row.separator = f.view.state.lineBreak; row.status = "passed"; } catch (error) { row.status = "failed"; row.error = error.stack; }
}
result.passed = result.cases.filter(row => row.status === "passed").length; result.failed = result.cases.length - result.passed; await writeFile(join(out, "report.json"), q(result) + "\n", { flag: "wx" }); process.stdout.write(q({ output: relative(root, out), passed: result.passed, failed: result.failed, cases: result.cases.map(({ id, status, error, lines, separator }) => ({ id, status, error, lines, separator })) }) + "\n");
