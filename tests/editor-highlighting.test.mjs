import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { EditorSelection, EditorState, Compartment, StateField } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { HighlightStyle, foldable, ensureSyntaxTree, highlightingFor, syntaxHighlighting, syntaxTree } from "@codemirror/language";
import { highlightTree, tags } from "@lezer/highlight";
import { javascriptLanguage } from "@codemirror/lang-javascript";
import { undoDepth, redoDepth } from "@codemirror/commands";
import { errorLogStub } from "./error-log-stub.mjs";

let directory, feature;
before(async () => {
  directory = await mkdtemp(resolve(".runtime/editor-highlighting-tests-")); const output = join(directory, "feature.mjs");
  await build({ stdin: { contents: 'export { editorBaseSetup, editorHighlightStyle, editorPreferences, EDITOR_PREFERENCE_DEFAULTS } from "./client/editor-preferences"; export { markdownSupport } from "./client/editor-language"; export { markdownSourceDecorations, markdownTagDecorations, markdownTags } from "./client/live-preview";', resolveDir: process.cwd() }, outfile: output, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub] });
  feature = await import(pathToFileURL(output).href);
});
after(async () => { if (directory) { assert.equal(dirname(directory), resolve(".runtime")); assert.match(directory.slice(dirname(directory).length + 1), /^editor-highlighting-tests-/); await rm(directory, { recursive: true }); } });
const ranges = (state, decorations) => { const result = []; decorations.between(0, state.doc.length, (from, to, value) => result.push({ from, to, class: value.spec.class, attributes: value.spec.attributes })); return result; };
const tokens = state => { const result = []; highlightTree(syntaxTree(state), feature.editorHighlightStyle, (from, to, classes) => result.push({ text: state.doc.sliceString(from, to), from, to, classes })); return result; };
const grammar = text => { const tree = feature.markdownSupport.language.parser.parse(text), spans = []; highlightTree(tree, feature.editorHighlightStyle, (from, to, classes) => spans.push({ text: text.slice(from, to), from, to, classes })); return { tree, spans }; };

test("the actual Markdown grammar keeps raw formatting and explicit link/code semantics without the light-only library styles", () => {
  const text = "# Plain **strong** *italic* ~~removed~~ [label](Target.md) `mono`\n", state = EditorState.create({ doc: text, extensions: [feature.markdownSupport, feature.editorBaseSetup] }), spans = tokens(state);
  for (const [text, cls] of [["strong", "cm-strong"], ["italic", "cm-em"], ["removed", "cm-strikethrough"], ["label", "cm-link"], ["Target.md", "cm-url"], ["mono", "cm-monospace"], ["#", "cm-formatting"]]) assert.ok(spans.some(s => s.text.includes(text) && s.classes.split(" ").includes(cls)), text + " uses " + cls);
  assert.ok(spans.some(s => s.text.includes("Plain") && s.classes.includes("cm-header")));
  assert.equal(highlightingFor(state, [tags.heading1]), "cm-header"); assert.equal(highlightingFor(state, [tags.url]), "cm-url");
  assert.equal(state.doc.toString(), text); assert.ok(feature.editorHighlightStyle.specs.every(spec => typeof spec.class === "string" && !Object.hasOwn(spec, "color") && !Object.hasOwn(spec, "textDecoration")));
});

test("all ATX levels and Setext headings use original source lines while YAML, fences, indented and escaped lookalikes stay literal", () => {
  const text = ["---", "title: '# YAML'", "---", "# One", "## Two", "### Three", "#### Four", "##### Five", "###### Six", "", "Setext one", "===", "", "Setext two", "---", "", "```md", "# Fenced", "```", "", "    # Indented", "\\# Escaped", "`# Inline`", ""].join("\n");
  const state = EditorState.create({ doc: text, extensions: [feature.markdownSupport] }), heads = ranges(state, feature.markdownSourceDecorations(state)).filter(r => r.class.includes("HyperMD-header"));
  assert.deepEqual(heads.map(r => [state.doc.lineAt(r.from).number - 1, r.class]), [[3, "HyperMD-header HyperMD-header-1"], [4, "HyperMD-header HyperMD-header-2"], [5, "HyperMD-header HyperMD-header-3"], [6, "HyperMD-header HyperMD-header-4"], [7, "HyperMD-header HyperMD-header-5"], [8, "HyperMD-header HyperMD-header-6"], [10, "HyperMD-header HyperMD-header-1"], [13, "HyperMD-header HyperMD-header-2"]]);
  assert.ok(heads.every(r => r.from === r.to && state.doc.lineAt(r.from).from === r.from)); assert.equal(state.doc.toString(), text);
});

test("source heading presentation keeps the existing split hashtag chips, attributes and Unicode source ranges", () => {
  const state = EditorState.create({ doc: "# Heading λ 😀\n\n#project/nested #日本語\n", extensions: [feature.markdownSupport] });
  const previous = ranges(state, feature.markdownTagDecorations(state)), combined = ranges(state, feature.markdownSourceDecorations(state));
  assert.equal(combined.filter(r => r.class.includes("HyperMD-header")).length, 1); assert.deepEqual(combined.filter(r => r.class.includes("cm-hashtag")), previous);
  assert.ok(previous.every(r => r.attributes.spellcheck === "false"));
});

test("caret movement reuses the actual source decoration field while source edits rebuild it for the correct new heading level", () => {
  let state = EditorState.create({ doc: "# Original\n\nBody\n", extensions: [feature.markdownSupport, feature.markdownTags({}), feature.editorBaseSetup] });
  const source = value => value.facet(EditorView.decorations).find(set => typeof set?.between === "function" && ranges(value, set).some(r => r.class.includes("HyperMD-header")));
  const original = source(state), doc = state.doc;
  state = state.update({ selection: EditorSelection.cursor(3) }).state; assert.equal(source(state), original); assert.equal(state.doc, doc);
  state = state.update({ changes: { from: 0, to: 1, insert: "###" }, annotations: [] }).state;
  assert.notEqual(source(state), original); assert.ok(ranges(state, source(state)).some(r => r.class === "HyperMD-header HyperMD-header-3")); assert.equal(state.doc.toString(), "### Original\n\nBody\n");
});

test("a real plugin highlighter supersedes the fallback and survives preference reconfiguration with its field and history intact", () => {
  const preferences = new Compartment(), plugin = HighlightStyle.define([{ tag: tags.heading, class: "plugin-heading" }, { tag: tags.url, class: "plugin-url" }]), field = StateField.define({ create: () => ({ owner: "plugin" }), update: value => value });
  let state = EditorState.create({ doc: "# Original\n", extensions: [feature.markdownSupport, feature.editorBaseSetup, preferences.of(feature.editorPreferences(feature.EDITOR_PREFERENCE_DEFAULTS)), syntaxHighlighting(plugin), field] });
  state = state.update({ changes: { from: state.doc.length, insert: "Body\n" } }).state;
  const before = { doc: state.doc, selection: state.selection, plugin: state.field(field), undo: undoDepth(state), redo: redoDepth(state) };
  state = state.update({ effects: preferences.reconfigure(feature.editorPreferences({ ...feature.EDITOR_PREFERENCE_DEFAULTS, showLineNumber: true, readableLineLength: false })) }).state;
  assert.equal(highlightingFor(state, [tags.heading1]), "plugin-heading"); assert.equal(highlightingFor(state, [tags.url]), "plugin-url"); assert.equal(highlightingFor(state, [tags.string]), null);
  assert.equal(state.doc, before.doc); assert.equal(state.selection, before.selection); assert.equal(state.field(field), before.plugin); assert.equal(undoDepth(state), before.undo); assert.equal(redoDepth(state), before.redo);
});

test("the same theme-token fallback classifies actual JavaScript comments, values, strings and functions without evaluating source", () => {
  const text = 'const value = "text"; // comment\nfunction demo() { return 42; }\n', state = EditorState.create({ doc: text, extensions: [javascriptLanguage, feature.editorBaseSetup] }), spans = tokens(state);
  for (const [word, cls] of [["const", "cm-keyword"], ['"text"', "cm-string"], ["// comment", "cm-comment"], ["42", "cm-number"], ["demo", "cm-function"]]) assert.ok(spans.some(s => s.text.includes(word) && s.classes.split(" ").includes(cls)), word + " uses " + cls);
  assert.equal(state.doc.toString(), text);
});

test("real code grammars distinguish variables, properties, attributes, operators and punctuation for their theme tokens", () => {
  const text = '```js\nconst result = object.answer + demo(42);\n```\n\n```html\n<a title="text">Link</a>\n```\n', { spans } = grammar(text);
  for (const [word, cls] of [["result", "cm-variable"], ["object", "cm-variable"], ["answer", "cm-property"], ["demo", "cm-function"], ["+", "cm-operator"], [";", "cm-punctuation"], ["title", "cm-attribute"]]) {
    assert.ok(spans.some(span => span.text === word && span.classes.split(" ").includes(cls)), word + " uses " + cls);
  }
  assert.ok(spans.every(span => text.slice(span.from, span.to) === span.text));
});

test("code edges follow complete original blocks while quoted and list code keep container ownership through edits", () => {
  const text = ['```js', 'const root = 42;', '```', '', '> ```js', '> const quoted = 42;', '> ```', '', '- ```js', '  const listed = 42;', '  ```', '', 'Outside list', '', '    indented λ 😀', ''].join('\r\n');
  let state = EditorState.create({ doc: text, extensions: [feature.markdownSupport, feature.editorBaseSetup] });
  const rows = current => ranges(current, feature.markdownSourceDecorations(current)).filter(row => row.class.split(' ').includes('HyperMD-codeblock'));
  const first = rows(state);assert.equal(new Set(first.map(row => row.from)).size, first.length);
  for (const [line, begin, end, nested] of [[1,true,false,false],[2,false,false,false],[3,false,true,false],[5,true,false,true],[6,false,false,true],[7,false,true,true],[9,true,false,true],[10,false,false,true],[11,false,true,true],[15,true,true,false]]) {
    const row = first.find(row => state.doc.lineAt(row.from).number === line);assert.ok(row, 'Original code line ' + line);
    assert.equal(row.class.includes('HyperMD-codeblock-begin'), begin);assert.equal(row.class.includes('HyperMD-codeblock-end'), end);assert.equal(row.class.includes('HyperMD-codeblock-container'), nested);assert.equal(row.from, row.to);
  }
  const saved = state.doc, field = StateField.define({create:()=>({owner:'plugin'}),update:value=>value}), preference = new Compartment();
  state = EditorState.create({doc:text,extensions:[feature.markdownSupport,feature.editorBaseSetup,field,preference.of(feature.editorPreferences(feature.EDITOR_PREFERENCE_DEFAULTS))]});const plugin=state.field(field), document=state.doc;
  state=state.update({effects:preference.reconfigure(feature.editorPreferences({...feature.EDITOR_PREFERENCE_DEFAULTS,showLineNumber:true}))}).state;assert.equal(state.doc,document);assert.equal(state.field(field),plugin);assert.deepEqual(rows(state),first);
  state=state.update({changes:{from:state.doc.line(3).from,to:state.doc.line(3).to,insert:'not a closer'}}).state;
  const edited=rows(state);assert.equal(edited.filter(row=>row.class.includes('HyperMD-codeblock-begin')).length,2);assert.ok(!edited.some(row=>row.class.includes('HyperMD-codeblock-container')));assert.ok(edited.some(row=>state.doc.lineAt(row.from).number===11&&row.class.includes('HyperMD-codeblock-end')));assert.equal(saved.sliceString(0,saved.length,'\r\n'),text);assert.equal(state.field(field),plugin);assert.equal(undoDepth(state),1);
});

test("frontmatter uses the actual YAML grammar rather than heading/emphasis/link parsing, preserving every token offset", () => {
  const text = '---\ntitle: "# Literal **text** [link](file)"\ncount: 42\nenabled: true\n# comment\n---\n# Actual heading\n', { tree, spans } = grammar(text);
  const header = tree.topNode.getChild("Frontmatter"), end = text.indexOf("\n---", 4) + 4;
  assert.equal(header.from, 0); assert.equal(header.to, end); assert.equal(header.getChildren("FrontmatterMark").length, 2);
  assert.equal(tree.topNode.getChild("ATXHeading1").from, text.indexOf("# Actual"));
  for (const [word, cls] of [["title", "cm-atom"], ['"# Literal **text** [link](file)"', "cm-string"], ["42", "cm-number"], ["true", "cm-keyword"], ["# comment", "cm-comment"]]) assert.ok(spans.some(s => s.text === word && s.classes === cls), word);
  assert.ok(spans.filter(s => s.from < end).every(s => !/cm-header|cm-strong|cm-em|cm-link/.test(s.classes)));
  assert.ok(spans.every(s => text.slice(s.from, s.to) === s.text && s.to > s.from && s.to <= text.length));
});

test("only the first exact delimiter opens frontmatter, including BOM/CRLF and trailing horizontal whitespace", () => {
  for (const newline of ["\n", "\r\n"]) for (const bom of ["", "\ufeff"]) {
    const text = bom + ["--- \t", "title: λ 😀", "---\t", "# Body", ""].join(newline), { tree } = grammar(text);
    assert.ok(tree.topNode.getChild("Frontmatter")); assert.equal(tree.topNode.getChild("ATXHeading1").from, text.indexOf("# Body"));
  }
  for (const text of ["---", "\n---\nkey: value\n---\n", "Before\n\n---\nkey: value\n---\n", "> ---\n> key: value\n> ---\n", "    ---\nkey: value\n---\n", "---extra\nkey: value\n---\n"]) assert.equal(grammar(text).tree.topNode.getChild("Frontmatter"), null, JSON.stringify(text));
  assert.ok(grammar("---").tree.topNode.getChild("HorizontalRule")); assert.ok(grammar("---\n").tree.topNode.getChild("Frontmatter"));
});

test("unclosed and malformed YAML stays opaque without swallowing a valid following Markdown body", () => {
  for (const text of ['---\ntitle: "unfinished\n# Not a heading\n', '---\nopaque: [broken\n# Still YAML\n---\n# Body\n']) {
    const { tree, spans } = grammar(text), header = tree.topNode.getChild("Frontmatter"); assert.ok(header);
    assert.ok(spans.filter(s => s.from < header.to).every(s => !s.classes.includes("cm-header")));
    assert.equal(tree.topNode.getChild("ATXHeading1")?.from ?? null, text.includes("# Body") ? text.indexOf("# Body") : null);
  }
});

test("frontmatter line ownership, tag ranges and folds remain bound to the exact immutable source", () => {
  const text = '--- \t\nkey: "# Literal"\n---\t\n# Heading\n\n#project/nested\n', state = EditorState.create({ doc: text, extensions: [feature.markdownSupport, feature.editorBaseSetup] });
  assert.ok(ensureSyntaxTree(state, state.doc.length, 200));
  const rows = ranges(state, feature.markdownSourceDecorations(state));
  assert.deepEqual(rows.filter(r => r.class === "cm-hmd-frontmatter").map(r => state.doc.lineAt(r.from).number), [1, 2, 3]);
  assert.deepEqual(rows.filter(r => r.class.includes("cm-hashtag")), ranges(state, feature.markdownTagDecorations(state)));
  assert.deepEqual(foldable(state, 0, state.doc.line(1).to), { from: state.doc.line(1).to, to: state.doc.line(3).from });
  assert.equal(state.doc.toString(), text);
});

test("fenced aliases use actual JavaScript, JSON, YAML and Python tokens without evaluating their text", () => {
  const fixtures = [
    ["JS extra", 'const value = "text"; // comment\nfunction demo() { return 42; }\nglobalThis.__sourceGrammarExecuted = true;', [["const", "cm-keyword"], ['"text"', "cm-string"], ["42", "cm-number"], ["demo", "cm-function"]]],
    ["json", '{"count": 42, "ready": true}', [["42", "cm-number"], ["true", "cm-atom"]]],
    ["yml", 'name: "yaml"\ncount: 42', [["name", "cm-atom"], ['"yaml"', "cm-string"], ["42", "cm-number"]]],
    ["python3", 'def demo():\n    return "text" # comment', [["def", "cm-keyword"], ['"text"', "cm-string"], ["# comment", "cm-comment"]]],
  ];
  assert.equal(globalThis.__sourceGrammarExecuted, undefined);
  for (const [language, body, expected] of fixtures) {
    const text = "```" + language + "\n" + body + "\n```\n", { tree, spans } = grammar(text); assert.ok(tree.topNode.getChild("FencedCode"));
    for (const [word, cls] of expected) assert.ok(spans.some(s => s.text.includes(word) && s.classes.split(" ").includes(cls)), language + " " + word);
  }
  assert.equal(globalThis.__sourceGrammarExecuted, undefined);
});

test("quote/list markers and CRLF Unicode ranges remain outside embedded fenced-language overlays", () => {
  const text = '> ```js\r\n> const title = "λ 😀"; // kept\r\n> ```\r\n\r\n- Item\r\n\r\n  ~~~yml\r\n  key: "value"\r\n  ~~~\r\n', { spans } = grammar(text);
  assert.ok(spans.some(s => s.text === "const" && s.classes.includes("cm-keyword"))); assert.ok(spans.some(s => s.text === '"λ 😀"' && s.classes.includes("cm-string")));
  assert.ok(spans.some(s => s.text === '"value"' && s.classes.includes("cm-string"))); assert.ok(spans.filter(s => s.classes.includes("cm-keyword") || s.classes.includes("cm-string")).every(s => !s.text.includes("> ") && !s.text.includes("~~~")));
});

test("unknown, oversized and over-budget fences remain exact readable code with a fresh budget for each document parse", () => {
  for (const [language, body] of [["made-up", "const plain = 42;"], ["js", 'const huge = "' + "x".repeat(65536) + '";']]) {
    const text = "```" + language + "\n" + body + "\n```\n", { tree, spans } = grammar(text); assert.equal(tree.length, text.length); assert.ok(tree.topNode.getChild("FencedCode")); assert.ok(!spans.some(s => /cm-keyword|cm-number|cm-string/.test(s.classes)));
  }
  const text = Array.from({ length: 65 }, (_, i) => "```js\nconst value" + i + " = 42;\n```\n").join("\n");
  for (let attempt = 0; attempt < 2; attempt++) { const { spans } = grammar(text); assert.equal(spans.filter(s => s.text === "const" && s.classes.includes("cm-keyword")).length, 64); }
});

test("adding/removing a frontmatter closer reparses the real document without replacing plugin fields or changing history ownership", () => {
  const field = StateField.define({ create: () => ({}), update: value => value });
  let state = EditorState.create({ doc: '---\ntitle: "value"\n# YAML comment\n', extensions: [feature.markdownSupport, feature.editorBaseSetup, feature.markdownTags({}), field] });
  const plugin = state.field(field), original = state.doc, before = undoDepth(state); assert.equal(syntaxTree(state).topNode.getChild("ATXHeading1"), null);
  const at = state.doc.line(3).from; state = state.update({ changes: { from: at, insert: "---\n" } }).state;
  assert.equal(state.field(field), plugin); assert.equal(undoDepth(state), before + 1); assert.notEqual(state.doc, original); assert.equal(syntaxTree(state).topNode.getChild("ATXHeading1").from, at + 4);
  const doc = state.doc, selection = state.selection; state = state.update({}).state; assert.equal(state.doc, doc); assert.equal(state.selection, selection); assert.equal(state.field(field), plugin);
  state = state.update({ changes: { from: at, to: at + 4 } }).state;
  assert.equal(state.doc.toString(), original.toString()); assert.equal(state.field(field), plugin); assert.equal(syntaxTree(state).topNode.getChild("ATXHeading1"), null);
  assert.ok(syntaxTree(state).topNode.getChild("Frontmatter"));
});
