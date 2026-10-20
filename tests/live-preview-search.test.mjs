import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { history, undoDepth, redoDepth } from "@codemirror/commands";
import { closeSearchPanel as closeNativeSearchPanel, openSearchPanel, SearchQuery, setSearchQuery } from "@codemirror/search";
import { errorLogStub } from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, api;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime", "live-preview-search-tests-"));
  const outfile = join(directory, "feature.mjs");
  await build({ stdin: { contents: 'export { livePreview } from "./client/live-preview"; export { editorSearch, findNext, findAllEditorMatches, closeSearchPanel, editorSearchActiveMatch, editorSearchHighlightedRanges } from "./client/editor-search";', resolveDir: root, loader: "ts" },
    outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub] });
  api = await import(pathToFileURL(outfile).href);
});
after(async () => { if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/live-preview-search-tests-[^/]+$/); await rm(directory, { recursive: true }); } });

function fixture(source, { properties = false } = {}) {
  const context = { leaf: { app: { core: { isEnabled: id => properties && id === "properties" } } }, path: "Fixture.md", root: "fixture", isCurrent: () => false, isFocused: () => false };
  let state = EditorState.create({ doc: source, selection: { anchor: source.length }, extensions: [history(), api.editorSearch(), api.livePreview(context)] });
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
