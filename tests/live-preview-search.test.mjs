import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { markdownLanguage } from "@codemirror/lang-markdown";
import { syntaxTree } from "@codemirror/language";
import { history, undoDepth, redoDepth } from "@codemirror/commands";
import { closeSearchPanel as closeNativeSearchPanel, openSearchPanel, SearchQuery, setSearchQuery } from "@codemirror/search";
import { errorLogStub } from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, api;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime", "live-preview-search-tests-"));
  const outfile = join(directory, "feature.mjs");
  await build({ stdin: { contents: 'export { livePreview } from "./client/live-preview"; export { markdownSupport } from "./client/editor-language"; export { editorSearch, findNext, findAllEditorMatches, closeSearchPanel, editorSearchActiveMatch, editorSearchHighlightedRanges } from "./client/editor-search";', resolveDir: root, loader: "ts" },
    outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub] });
  api = await import(pathToFileURL(outfile).href);
});
after(async () => { if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/live-preview-search-tests-[^/]+$/); await rm(directory, { recursive: true }); } });

function fixture(source, { properties = false, language = false } = {}) {
  const context = { leaf: { app: { configuration: { get: () => undefined }, core: { isEnabled: id => properties && id === "properties" } } }, path: "Fixture.md", root: "fixture", isCurrent: () => false, isFocused: () => false };
  let state = EditorState.create({ doc: source, selection: { anchor: source.length }, extensions: [EditorState.lineSeparator.of("\n"), history(), api.editorSearch(), language ? api.markdownSupport : [], api.livePreview(context)] });
  const doc = state.doc, selection = state.selection, undo = undoDepth(state), redo = redoDepth(state);
  const view = { get state() { return state; }, dom: { ownerDocument: { activeElement: null }, querySelector() { return null; } }, root: { activeElement: null }, plugin() { return null; }, focus() {},
    dispatch(spec) { state = spec.startState ? spec.state : state.update(spec).state; } };
  const rows = () => {
    const result = [];
    for (const decorations of state.facet(EditorView.decorations)) {
      if (typeof decorations === "function") continue;
      decorations.between(0, state.doc.length, (from, to, value) => result.push({ from, to, spec: value.spec }));
    }
    return result;
  };
  return { view, get state() { return state; }, rows,
    hidden(needle, from = source.indexOf(needle)) { assert.ok(from >= 0, "fixture contains " + needle); return rows().some(row => row.from <= from && row.to >= from + needle.length && !row.spec.class && row.from < row.to); },
    find(query) { openSearchPanel(view); view.dispatch({ effects: setSearchQuery.of(new SearchQuery({ search: query, literal: true })) }); assert.equal(api.findNext(view), true); },
    close(native = false) { assert.equal((native ? closeNativeSearchPanel : api.closeSearchPanel)(view), true); },
    unchanged() { assert.equal(state.doc, doc); assert.equal(state.selection, selection); assert.equal(undoDepth(state), undo); assert.equal(redoDepth(state), redo); assert.equal(state.doc.toString(), source); },
  };
}

test("list-contained callouts replace one whole parser container while preserving exact source and selection", () => {
  for (const ending of ["\n", "\r\n"]) for (const lines of [
    ["- > [!note]+ List λ", "  > Body 😀", "- Sibling"],
    ["12. Parent", "", "    > [!tip]- Nested", "    > Body", "13. Sibling"],
    ["- [ ] Parent task", "  > [!warning]+ Task child", "  > Body"],
    ["> - > [!note]+ In quoted list", ">   > Body", "> - Sibling"],
  ]) {
    const owner = lines.join(ending), source = owner + ending + ending + "Outside", f = fixture(source);
    const projected = f.rows().filter(row => row.spec.widget?.constructor.name.endsWith("CalloutWidget"));
    assert.equal(projected.length, 1, JSON.stringify({ owner, widgets: f.rows().filter(row => row.spec.widget).map(row => ({ from: row.from, to: row.to, name: row.spec.widget.constructor.name })) }));
    const last = lines.findIndex(line => /Sibling/.test(line));
    assert.equal(projected[0].from, 0); assert.equal(projected[0].to, f.state.doc.line(last < 0 ? lines.length : last).to);
    assert.equal(projected[0].spec.block, true); f.unchanged();
    f.view.dispatch({ selection: { anchor: source.indexOf("Body") } });
    assert.equal(f.rows().filter(row => row.spec.widget?.constructor.name.endsWith("CalloutWidget")).length, 0, "source selection exposes its whole owned container");
    assert.equal(f.state.doc.toString(), source); assert.equal(undoDepth(f.state), 0);
  }
});

test("mixed ordinary and task siblings keep independent source editing while other callouts stay rendered", () => {
  const source = ["- Ordinary sibling", "- > [!note]+ First", "  > First body", "- [ ] Task sibling", "- > [!tip]- Second", "  > Second body", "", "Outside"].join("\r\n"), f = fixture(source);
  const projected = () => f.rows().filter(row => row.spec.widget?.constructor.name.endsWith("CalloutWidget"));
  assert.deepEqual(projected().map(row => [row.from, row.to]), [[f.state.doc.line(2).from, f.state.doc.line(3).to], [f.state.doc.line(5).from, f.state.doc.line(6).to]]);
  for (const needle of ["Ordinary", "[ ]", "Task sibling"]) {
    const anchor = source.indexOf(needle) + 1; f.view.dispatch({ selection: { anchor } });
    assert.equal(projected().length, 2, needle + " can be edited without removing sibling callouts");
    assert.equal(projected().some(row => row.from <= anchor && row.to >= anchor), false);
  }
  f.view.dispatch({ selection: { anchor: source.indexOf("First body") } });
  assert.equal(projected().length, 1); assert.equal(projected()[0].from, f.state.doc.line(5).from);
  assert.equal(f.state.doc.toString(), source); assert.equal(undoDepth(f.state), 0); assert.equal(redoDepth(f.state), 0);
});

test("large offviewport callouts reuse existing metadata parse without forcing the editor parser on updates", () => {
  const source = "ordinary paragraph\n\n".repeat(16_000) + "- > [!tip]+ Far callout\n  > Body\n\nOutside", f = fixture(source, { language: true });
  const metadataParser = markdownLanguage.parser, editorParser = api.markdownSupport.language.parser;
  const originalMetadata = metadataParser.parse, originalEditor = editorParser.parse, callers = []; let metadataCalls = 0, editorCalls = 0;
  metadataParser.parse = function (...args) { metadataCalls++; callers.push(new Error().stack?.includes("collectMarkdown") ? "metadata" : new Error().stack?.includes("tableSources") ? "existing-table-owner" : "unexpected"); return originalMetadata.apply(this, args); };
  editorParser.parse = () => { editorCalls++; throw Error("LP projection must not force a full editor parse"); };
  try {
    const readyBefore = syntaxTree(f.state).length;
    f.view.dispatch({ changes: { from: 0, insert: "unrelated " } });
    assert.equal(metadataCalls, 2, "the existing metadata and table-owner collectors parse the changed document");
    assert.deepEqual(callers, ["metadata", "existing-table-owner"], "callout projection adds no parser caller");
    assert.equal(editorCalls, 0); assert.ok(readyBefore < source.length, "the offviewport owner is beyond the editor's current partial tree");
    assert.equal(f.rows().filter(row => row.spec.widget?.constructor.name.endsWith("CalloutWidget")).length, 1);
    f.view.dispatch({ selection: { anchor: 5 } });
    assert.equal(metadataCalls, 2); assert.equal(editorCalls, 0, "selection updates add no grammar parse");
    assert.equal(f.state.doc.toString(), "unrelated " + source);
  } finally { metadataParser.parse = originalMetadata; editorParser.parse = originalEditor; }
});

test("independent Find reveals hidden strong/emphasis markers and Markdown link URI without moving source selection or history", () => {
  for (const [source, query] of [
    ["Before **strong needle** after.\n\nUnrelated **still hidden**.\n\nTail", "**"],
    ["Before *emphasis needle* after.\n\nUnrelated *still hidden*.\n\nTail", "*"],
    ["Before [label](https://example.test/private) after.\n\nTail", "example.test/private"],
  ]) {
    const f = fixture(source); assert.equal(f.hidden(query), true, query + " starts hidden");
    f.find(query); assert.deepEqual(api.editorSearchActiveMatch(f.state), { from: source.indexOf(query), to: source.indexOf(query) + query.length });
    assert.equal(f.hidden(query), false, "the Find-owned source range exposes the matching syntax"); f.unchanged();
    if (source.includes("still hidden")) { const marker = source.includes("**") ? "**" : "*", offset = source.indexOf(marker, source.indexOf("Unrelated")); assert.equal(f.hidden(marker, offset), true, "an unrelated format span stays rendered"); }
    f.close(); assert.equal(f.hidden(query), true, "closing from outside a search field restores rendered syntax"); assert.deepEqual(api.editorSearchHighlightedRanges(f.state), []); f.unchanged();
  }
});

test("Find exposes callout, inline/block math and embed source one range at a time while unrelated widgets stay rendered", () => {
  const source = "> [!tip] Hidden title\n> callout payload\n\nInline $x^2+1$ here.\n\n$$\nE=mc^2\n$$\n\n![[Assets/Hidden.png]]\n\nTail";
  const needles = ["callout payload", "x^2+1", "E=mc^2", "Assets/Hidden.png"], f = fixture(source);
  for (const query of needles) assert.equal(f.hidden(query), true, query + " starts inside its rendered widget");
  for (const query of needles) {
    f.find(query); assert.equal(f.hidden(query), false, query + " exposes its literal source");
    for (const other of needles.filter(value => value !== query)) assert.equal(f.hidden(other), true, other + " retains its unrelated widget");
    f.unchanged(); f.close(); for (const other of needles) assert.equal(f.hidden(other), true, other + " restores its widget after close"); f.unchanged();
  }
});

test("Find all reveals matched format spans across a large note and native close restores them with the source caret stationary", () => {
  const source = Array.from({ length: 300 }, (_, index) => `Paragraph ${index}: **hit**.`).join("\n\n") + "\n\nTail", f = fixture(source);
  const first = source.indexOf("**"), last = source.lastIndexOf("**"); assert.equal(f.hidden("**", first), true); assert.equal(f.hidden("**", last), true);
  f.find("hit"); assert.equal(f.hidden("**", first), false); assert.equal(f.hidden("**", last), true); f.unchanged();
  assert.equal(api.findAllEditorMatches(f.view), true); assert.equal(api.editorSearchHighlightedRanges(f.state).length, 300);
  assert.equal(f.hidden("**", first), false); assert.equal(f.hidden("**", last), false); f.unchanged();
  f.close(true); assert.equal(f.hidden("**", first), true); assert.equal(f.hidden("**", last), true); assert.deepEqual(api.editorSearchHighlightedRanges(f.state), []); f.unchanged();
});

test("ordinary caret editing remains authoritative and frontmatter stays owned by Properties during Find", () => {
  const source = "---\ntitle: metadata needle\n---\n\nBody **strong**.\n\nTail", f = fixture(source, { properties: true }), marker = source.indexOf("**");
  assert.equal(f.hidden("**"), true); f.view.dispatch({ selection: { anchor: marker + 3 } }); assert.equal(f.hidden("**"), false, "a real caret still reveals formatting with Find closed");
  f.view.dispatch({ selection: { anchor: source.length } }); assert.equal(f.hidden("**"), true);
  f.find("metadata needle"); assert.equal(api.editorSearchHighlightedRanges(f.state).length, 1); assert.equal(f.hidden("metadata needle"), true, "Find does not expose the separately owned frontmatter block");
  assert.equal(f.hidden("**"), true); f.close();
  assert.equal(f.state.doc.toString(), source); assert.equal(f.state.selection.main.head, source.length); assert.equal(undoDepth(f.state), 0); assert.equal(redoDepth(f.state), 0);
});
