import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let temporary, feature;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); temporary = await mkdtemp(join(root, ".runtime/editor-fold-readiness-tests-"));
  const outfile = join(temporary, "folding.cjs"), plugins = [];
  if (process.env.FOLDING_SOURCE_BEFORE) { plugins.push({ name: "declared-folding-before-source", setup(builder) {
    builder.onLoad({ filter: /[\\/]client[\\/]editor-folding\.ts$/ }, async args => ({ contents: await readFile(process.env.FOLDING_SOURCE_BEFORE, "utf8"), loader: "ts", resolveDir: dirname(args.path) }));
  } }); }
  await build({ stdin: { contents: 'export * from "./client/editor-folding";export {markdownSupport}from"./client/editor-language";export{EditorState,EditorSelection,StateField,Compartment,Prec}from"@codemirror/state";export{ensureSyntaxTree,syntaxTreeAvailable,syntaxTree,StreamLanguage,foldService,foldable,language}from"@codemirror/language";export{history,undoDepth,redoDepth}from"@codemirror/commands";', resolveDir: root }, outfile, bundle: true, platform: "node", format: "cjs", logLevel: "silent", plugins });
  feature = createRequire(import.meta.url)(outfile);
});
after(async () => { if (temporary) { assert.match(relative(root, temporary).replaceAll("\\", "/"), /^\.runtime\/editor-fold-readiness-tests-[^/]+$/); await rm(temporary, { recursive: true }); } });

const source = '---\r\nopaque: [ kept ]\r\n---\r\n# Heading λ\r\nBody 😀.\r\n\r\n## Child\r\nChild body.\r\n\r\n- Parent\r\n  - Child\r\n    - Grandchild\r\n\r\n```md\r\n# Literal heading\r\n- Literal item\r\ncode body\r\n```\r\n\r\nLast heading\r\n============\r\nLast body.\r\n';
const line = (state, text) => { for (let n = 1; n <= state.doc.lines; n++) { const line = state.doc.line(n); if (line.text === text) { return line; } } throw Error("Missing owned fixture line: " + text); };
function expiryPort(callback) {
  const original = Date.now; let ticks = 0;
  // Only this synchronous in-memory parser operation sees the clock port. It
  // expires the actual CodeMirror Date.now deadline, without sleeping or faking
  // the production classification result. Other processes/windows are untouched.
  Date.now = () => ticks += 100;
  try { return callback(() => ticks); } finally { Date.now = original; }
}
function completeParser(state) {
  let tree = null;
  for (let step = 0; !tree && step < 64; step++) { tree = feature.ensureSyntaxTree(state, state.doc.length, 50); }
  assert.ok(tree && tree.length === state.doc.length, "Establish complete real parser readiness before semantic assertions");
  return tree;
}
function ready(state) {
  completeParser(state);
  const result = state.update({}).state; assert.equal(feature.syntaxTreeAvailable(result, result.doc.length), true); return result;
}
function stateFor(extra = []) { return feature.EditorState.create({ doc: source, extensions: [feature.EditorState.lineSeparator.of("\r\n"), feature.markdownSupport, feature.editorFolding, feature.markdownStreamFolding, ...extra] }); }

test("a completed canonical Markdown tree is reused without starting another parser or touching owner state", () => {
  const plugin = feature.StateField.define({ create: () => ({ retained: true }), update: value => value });
  const state = ready(stateFor([plugin, feature.history()])), doc = state.doc, selection = state.selection, retained = state.field(plugin), tree = feature.syntaxTree(state), parser = feature.markdownSupport.language.parser;
  const descriptor = Object.getOwnPropertyDescriptor(parser, "startParse"), original = parser.startParse; let starts = 0;
  parser.startParse = function (...args) { starts++; return original.apply(this, args); };
  try {
    assert.equal(feature.editorFoldKind(state, line(state, "# Heading λ").to), "heading");
    assert.equal(feature.editorFoldKind(state, line(state, "- Parent").to), "list");
    assert.equal(feature.editorFoldKind(state, line(state, "# Literal heading").to), "other");
  } finally { if (descriptor) { Object.defineProperty(parser, "startParse", descriptor); } else { delete parser.startParse; } }
  assert.equal(starts, 0, "A ready canonical tree must not trigger an independent parse");
  assert.equal(state.doc, doc); assert.equal(state.selection, selection); assert.equal(state.field(plugin), retained); assert.equal(feature.syntaxTree(state), tree);
  assert.equal(feature.undoDepth(state), 0); assert.equal(feature.redoDepth(state), 0); assert.equal(state.sliceDoc(), source);
});

test("a deadline-pending classification recovers on the same immutable Text after actual canonical parser progress", () => {
  let state;
  expiryPort(() => {
    state = stateFor([feature.editorFoldingPreferences.of({ foldHeading: false, foldIndent: false })]);
    assert.equal(feature.editorFoldKind(state, line(state, "# Heading λ").to), "unknown");
    assert.equal(feature.editorFoldAllowed(state, line(state, "# Heading λ").to), false);
  });
  const doc = state.doc, selection = state.selection, caller = state;
  completeParser(state);
  assert.equal(feature.editorFoldKind(state, line(state, "# Heading λ").to), "heading", "Completed real parser context is reusable before its next state transaction");
  assert.equal(state, caller); state = ready(state);
  assert.equal(state.doc, doc); assert.equal(state.selection, selection); assert.equal(state.sliceDoc(), source);
  assert.equal(feature.editorFoldKind(state, line(state, "# Heading λ").to), "heading");
  assert.equal(feature.editorFoldKind(state, line(state, "  - Child").to), "list");
  assert.equal(feature.editorFoldKind(state, line(state, "# Literal heading").to), "other");
  assert.equal(feature.editorFoldKind(state, line(state, "opaque: [ kept ]").to), "other");
  assert.equal(feature.editorFoldAllowed(state, line(state, "# Heading λ").to), false);
});

test("pending stream fallback does no per-row retry and resumes bounded work on a later state without source edits", () => {
  const stream = feature.StreamLanguage.define({ token(input) { input.skipToEnd(); return "comment"; } });
  let state;
  expiryPort(ticks => {
    state = stateFor([feature.Prec.highest(stream)]); assert.equal(state.facet(feature.language), stream);
    assert.equal(feature.editorFoldKind(state, line(state, "# Heading λ").to), "unknown"); const first = ticks();
    for (let row = 0; row < 32; row++) { assert.equal(feature.editorFoldKind(state, line(state, "- Parent").to), "unknown"); }
    assert.equal(ticks(), first, "Gutter rows in the same update share one pending attempt");
    const doc = state.doc; state = state.update({}).state; assert.equal(state.doc, doc); const progressed = ticks();
    feature.editorFoldKind(state, line(state, "# Heading λ").to); assert.ok(ticks() > progressed, "A later update must resume the pending independent parser");
  });
  const doc = state.doc; state = ready(state); assert.equal(state.doc, doc);
  assert.equal(feature.editorFoldKind(state, line(state, "# Heading λ").to), "heading");
  assert.equal(feature.editorFoldKind(state, line(state, "- Parent").to), "list");
  assert.equal(feature.editorFoldKind(state, line(state, "- Literal item").to), "other");
  assert.ok(feature.availableEditorFold(state, line(state, "# Heading λ").from, line(state, "# Heading λ").to));
  assert.equal(state.facet(feature.language), stream); assert.equal(state.sliceDoc(), source);
});

test("alternating a ready canonical view cannot restart a pending stream parser for each row of the same Text", () => {
  const stream = feature.StreamLanguage.define({ token(input) { input.skipToEnd(); return "comment"; } }); let pending;
  expiryPort(() => { pending = stateFor([feature.Prec.highest(stream)]); assert.equal(feature.editorFoldKind(pending, line(pending, "# Heading λ").to), "unknown"); });
  const canonical = ready(feature.EditorState.create({ doc: pending.doc, extensions: [feature.markdownSupport] })); assert.equal(canonical.doc, pending.doc);
  expiryPort(ticks => {
    const first = ticks();
    for (let row = 0; row < 16; row++) {
      assert.equal(feature.editorFoldKind(canonical, line(canonical, "# Heading λ").to), "heading");
      assert.ok(["unknown", "heading"].includes(feature.editorFoldKind(pending, line(pending, "# Heading λ").to)));
    }
    assert.equal(ticks(), first, "Canonical reuse and pending fallback must retain independent caches");
  });
});

test("a stream view never borrows a canonical view's plugin fold services or owner state", () => {
  const mode = new feature.Compartment(), stream = feature.StreamLanguage.define({ token(input) { input.skipToEnd(); return "comment"; } }); let foreignCalls = 0, pluginCreates = 0;
  const plugin = feature.StateField.define({ create: () => { pluginCreates++; return { owner: "caller" }; }, update: value => value });
  const service = feature.foldService.of((_state, from, to) => { foreignCalls++; return { from: to, to: to + 1 + from }; });
  let state = ready(feature.EditorState.create({ doc: source, extensions: [feature.EditorState.lineSeparator.of("\r\n"), mode.of(feature.markdownSupport), feature.editorFolding, feature.markdownStreamFolding, feature.Prec.lowest(service), plugin, feature.history()] }));
  assert.equal(feature.editorFoldKind(state, line(state, "# Heading λ").to), "heading");
  const doc = state.doc, retained = state.field(plugin); state = ready(state.update({ effects: mode.reconfigure(stream) }).state);
  const start = line(state, "# Heading λ"), range = feature.availableEditorFold(state, start.from, start.to);
  assert.ok(range && range.to > start.to + 1); assert.equal(foreignCalls, 0, "The independent Markdown fallback owns its own native fold service");
  assert.equal(pluginCreates, 1); assert.equal(state.field(plugin), retained); assert.equal(state.doc, doc); assert.equal(state.sliceDoc(), source); assert.equal(feature.undoDepth(state), 0); assert.equal(feature.redoDepth(state), 0);
});

test("the 1MiB boundary remains conservative and does not start fallback parser work", () => {
  const state = feature.EditorState.create({ doc: "# Heading\n" + "x".repeat(feature.MAX_FOLDING_DOCUMENT), extensions: [feature.editorFoldingPreferences.of({ foldHeading: false, foldIndent: false })] });
  expiryPort(ticks => { assert.equal(feature.editorFoldKind(state, 9), "unknown"); assert.equal(feature.editorFoldAllowed(state, 9), false); assert.equal(ticks(), 0); });
});
