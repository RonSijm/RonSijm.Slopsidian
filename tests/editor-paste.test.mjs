import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { EditorSelection, EditorState, StateEffect, StateField, Transaction } from "@codemirror/state";
import { undo, redo, undoDepth } from "@codemirror/commands";
import { inputApi, inputFixture, Transfer, inputEvent, parseHtml } from "./editor-input-fixture.mjs";
let tools, api;
before(async () => { tools = await inputApi(); api = tools.api; }); after(async () => { await tools?.close(); });

test("ordinary paste wraps the actual single-line selection with a URL in one source Undo", () => {
  const f = inputFixture(api), before = f.text(), at = f.view.state.doc.toString().indexOf("Docs"); f.cursor(at + 4, at); const selection = f.view.state.selection;
  const result = f.paste(new Transfer({ "text/plain": "https://example.test/a" })); assert.equal(result.handled, true); assert.equal(result.event.defaultPrevented, true);
  assert.equal(f.text(), before.replace("Docs", "[Docs](https://example.test/a)")); assert.equal(f.view.last.annotation(Transaction.userEvent), "input.paste"); assert.equal(undoDepth(f.view.state), 1);
  assert.equal(undo(f.view), true); assert.equal(f.text(), before); assert.ok(f.view.state.selection.eq(selection)); assert.equal(redo(f.view), true); assert.deepEqual(f.writes, []);
});

test("URL recognition matches native construction while refusing executable schemes and literal spaces", () => {
  for (const value of ["https://example.test", "mailto:person@example.test", "file:///C:/Notes/file.md", "obsidian://open?vault=Example", "tel:+1234"]) assert.equal(api.editorPasteUrl(value), true, value);
  for (const value of ["", "example.test", "https://example.test/a b", "javascript:alert(1)", "data:text/plain,text", "vbscript:run"]) assert.equal(api.editorPasteUrl(value), false, value);
});

test("multiple selections wrap one shared URL or matched per-selection URL lines, retaining empty carets", () => {
  for (const text of ["https://one.test", "https://one.test\r\nhttps://two.test\r\nhttps://three.test"]) {
    const f = inputFixture(api, "One Two\r\nend"); f.view.dispatch({ selection: EditorSelection.create([EditorSelection.range(0, 3), EditorSelection.range(4, 7), EditorSelection.cursor(11)], 1) });
    f.paste(new Transfer({ "text/plain": text })); assert.equal(f.text(), text.includes("\r") ? "[One](https://one.test) [Two](https://two.test)\r\nendhttps://three.test" : "[One](https://one.test) [Two](https://one.test)\r\nendhttps://one.test");
    assert.equal(undoDepth(f.view.state), 1); assert.equal(undo(f.view), true); assert.equal(f.text(), "One Two\r\nend");
  }
});

test("multiline selections, unmatched URL vectors and ordinary plain text remain native paste fallbacks", () => {
  for (const [text, from, to] of [["https://example.test", 0, 6], ["literal value", 0, 3], ["https://one.test\nhttps://two.test", 0, 3]]) {
    const f = inputFixture(api, "One\r\nTwo"); f.cursor(from, to); const state = f.view.state, result = f.paste(new Transfer({ "text/plain": text }));
    assert.equal(result.handled, false); assert.equal(result.event.defaultPrevented, false); assert.ok(f.view.state === state);
  }
});

test("text/markdown takes priority over HTML and plain text even with conversion disabled", () => {
  const f = inputFixture(api, ""); f.config.set("autoConvertHtml", false); f.paste(new Transfer({ "text/markdown": "## Exact **Markdown**", "text/html": "<b>HTML</b>", "text/plain": "Plain" }));
  assert.equal(f.text(), "## Exact **Markdown**"); assert.equal(f.parses(), 0); assert.equal(undoDepth(f.view.state), 1);
});

test("the original Obsidian copy marker preserves raw Markdown and suppresses rich flavor conversion", () => {
  const f = inputFixture(api, ""), state = f.view.state; const result = f.paste(new Transfer({ "text/plain": "**author Markdown**", "text/html": "<!-- obsidian --><strong>author Markdown</strong>", "text/markdown": "Changed" }));
  assert.equal(result.handled, false); assert.ok(f.view.state === state); assert.equal(f.parses(), 0);
});

test("the current saved HTML preference is read on every gesture without rebuilding the editor", () => {
  const f = inputFixture(api, ""), data = new Transfer({ "text/html": "<h2>Heading</h2><p><strong>Bold</strong> and <em>emphasis</em></p>", "text/plain": "Heading Bold and emphasis" });
  const initial = f.view.state; f.config.set("autoConvertHtml", false); assert.equal(f.paste(data).handled, false); assert.ok(f.view.state === initial); assert.equal(f.parses(), 0);
  f.config.set("autoConvertHtml", true); assert.equal(f.paste(data).handled, true); assert.equal(f.text(), "## Heading\n\n**Bold** and _emphasis_"); assert.equal(f.parses(), 1);
});

test("inert HTML conversion preserves native inline styles, links, media and plain text without mounting source nodes", () => {
  const root = parseHtml('<p>A <strong>bold</strong> <em>word</em> <s>old</s> <mark>mark</mark> <a href="Notes/a (b).md" title="Shown">label</a><br/>next <img src="images/a b.png" alt="Picture"/></p><script>globalThis.executed=true</script><iframe src="https://never.test"></iframe><p><a href="javascript:bad()">literal label</a></p>');
  assert.equal(api.editorHtmlMarkdown(root), 'A **bold** _word_ ~~old~~ ==mark== [label](Notes/a%20\\(b\\).md "Shown")  \nnext ![Picture](images/a%20b.png)\n\nliteral label');
  assert.equal(globalThis.executed, undefined); assert.equal(root.getElementsByTagName("script").length, 1, "source tree is only read");
});

test("inert HTML list/task/quote/code/table conversion retains meaningful Markdown structure", () => {
  const root = parseHtml('<blockquote><p>Quoted</p></blockquote><ol start="3"><li>Third</li><li><input type="checkbox" checked="checked"/>Done</li></ol><pre><code class="language-js">a &lt; b;\n</code></pre><table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td>x</td><td>y | z</td></tr></tbody></table>');
  const text = api.editorHtmlMarkdown(root); assert.ok(text.includes("> Quoted")); assert.ok(text.includes("3. Third\n4. [x] Done")); assert.ok(text.includes("```js\na < b;\n```")); assert.ok(text.includes("|A|B|\n|---|---|\n|x|y \\| z|"));
});

test("native HTML table headers, alignment, colspan and missing headers retain the selected converter rules", () => {
  assert.equal(api.editorHtmlMarkdown(parseHtml('<table><tr><th align="center">A</th><th align="right" colspan="2">B</th></tr><tr><td>x</td><td>y</td><td>z</td></tr></table>')), "|A|B|   |\n|:-:|--:|--:|\n|x|y|z|");
  assert.equal(api.editorHtmlMarkdown(parseHtml('<table><tr><td>One</td><td>Two</td></tr></table>')), "|   |   |\n|---|---|\n|One|Two|");
});

test("plain URI/title transfer creates a link while equivalent URI text remains unconverted", () => {
  const f = inputFixture(api, ""); f.paste(new Transfer({ "text/plain": "Shown page", "text/uri-list": "https://example.test/page" })); assert.equal(f.text(), "[Shown page](https://example.test/page)");
  const g = inputFixture(api, ""); assert.equal(g.paste(new Transfer({ "text/plain": "https://example.test/a b", "text/uri-list": "https://example.test/a%20b" })).handled, false);
});

test("unclaimed Ctrl/Cmd Shift V bypasses rich flavors once and does not swallow the native shortcut", () => {
  for (const modifier of ["ctrlKey", "metaKey"]) {
    const f = inputFixture(api, ""), handlers = api.editorDocumentHandlers(f.owner), event = inputEvent("keydown", null, { key: "v", keyCode: 86, shiftKey: true, [modifier]: true });
    assert.equal(handlers.keydown(event, f.view), false); assert.equal(event.defaultPrevented, false);
    const data = new Transfer({ "text/plain": "Plain", "text/html": "<b>Rich</b>", "text/markdown": "**Markdown**" }); assert.equal(f.paste(data).handled, false); assert.equal(f.parses(), 0); assert.equal(f.text(), "");
    assert.equal(f.paste(data).handled, true); assert.equal(f.text(), "**Markdown**");
  }
});

test("plain-paste intent retires on keyup, blur, another key or a changed document/selection", () => {
  for (const revoke of [(f, h) => h.keyup({ key: "v" }, f.view), (f, h) => h.blur({}, f.view), (f, h) => h.keydown({ key: "x" }, f.view), f => f.cursor(0), f => f.view.dispatch({ changes: { from: 0, insert: "later" } })]) {
    const f = inputFixture(api, "value"), h = api.editorDocumentHandlers(f.owner); f.cursor(5); h.keydown(inputEvent("keydown", null, { key: "v", keyCode: 86, shiftKey: true, ctrlKey: true }), f.view); revoke(f, h);
    assert.equal(f.paste(new Transfer({ "text/html": "<b>Rich</b>", "text/plain": "Plain" })).handled, true); assert.ok(f.text().includes("**Rich**"));
  }
});

test("handled and composing keys never arm a plain-paste intent", () => {
  for (const patch of [{ defaultPrevented: true }, { isComposing: true }, { keyCode: 229 }, { altKey: true }]) {
    const f = inputFixture(api, ""), h = api.editorDocumentHandlers(f.owner); h.keydown(inputEvent("keydown", null, { key: "v", keyCode: 86, shiftKey: true, ctrlKey: true, ...patch }), f.view);
    assert.equal(f.paste(new Transfer({ "text/html": "<b>Rich</b>" })).handled, true); assert.equal(f.text(), "**Rich**");
  }
});

test("workspace paste plugins can prevent default or change the source without a second built-in edit", () => {
  const f = inputFixture(api, "value"), data = new Transfer({ "text/html": "<b>Rich</b>" }); f.workspace.on("editor-paste", (event, editor, owner) => { assert.ok(editor === f.owner.editor && owner === f.owner); event.preventDefault(); });
  assert.equal(f.paste(data).handled, true); assert.equal(f.text(), "value"); assert.equal(f.parses(), 0);
  const g = inputFixture(api, "value"); g.workspace.on("editor-paste", () => g.view.dispatch({ changes: { from: 0, insert: "plugin" } })); assert.equal(g.paste(data).handled, true); assert.equal(g.text(), "pluginvalue"); assert.equal(g.parses(), 0);
});

test("retired source ownership refuses before dispatching an editable plugin paste callback", () => {
  const f = inputFixture(api, "value"); let called = 0; f.workspace.on("editor-paste", () => { called++; f.view.dispatch({ changes: { from: 0, insert: "unexpected" } }); });
  f.owner.mode = "preview"; assert.equal(f.paste(new Transfer({ "text/plain": "text" })).handled, true); assert.equal(called, 0); assert.equal(f.text(), "value");
});

test("a transfer getter that changes document/selection cannot apply its retained rich-paste plan", () => {
  const f = inputFixture(api, "value"), data = new Transfer({ "text/html": "<b>Rich</b>" }), get = data.getData.bind(data); let changed = false;
  data.getData = type => { if (!changed) { changed = true; f.view.dispatch({ changes: { from: 0, insert: "newer " } }); } return get(type); };
  assert.equal(f.paste(data).handled, true); assert.equal(f.text(), "newer value"); assert.equal(undoDepth(f.view.state), 1);
});

test("a prevented attachment event is untouched and a single image-file flavor stays attachment-owned", () => {
  const f = inputFixture(api, ""), data = new Transfer({ "text/html": '<img src="image.png"/>', "text/plain": "Image" }, [{}]); let plugins = 0; f.workspace.on("editor-paste", () => plugins++);
  assert.equal(f.paste(data, { defaultPrevented: true }).handled, true); assert.equal(plugins, 0); assert.equal(f.parses(), 0);
  assert.equal(f.paste(data).handled, false); assert.equal(f.text(), ""); assert.equal(f.parses(), 0); assert.equal(undoDepth(f.view.state), 0);
});

for (const [name, revoke] of [
  ["readonly vault", f => f.vault.readOnly = true], ["state readonly", f => f.view.dispatch({ effects: StateEffect.appendConfig.of(EditorState.readOnly.of(true)) })],
  ["composition", f => f.view.composing = true], ["composition start", f => f.view.compositionStarted = true], ["pending source operation", f => f.workspace.isChangingFiles = true],
  ["layout operation", f => f.workspace.isChangingLayout = true], ["pending core operation", f => f.app.core.busy = true], ["root", f => f.vault.rootPath = "retired"],
  ["session", f => f.workspace.sessions.set(f.file.path, { ...f.session })], ["mode", f => f.owner.mode = "preview"], ["detached pane", f => f.workspace.getLeafById = () => null],
  ["source agreement", f => f.session.text = "newer"], ["hidden source", f => f.owner.sourceEl.hidden = true], ["inert source", f => f.owner.containerEl.inert = true],
  ["another focused field", f => f.view.hasFocus = false],
]) test(`paste refuses ${name} without conversion or source/history changes`, () => {
  const f = inputFixture(api, "value"); revoke(f); const state = f.view.state; const result = f.paste(new Transfer({ "text/html": "<b>Rich</b>" }));
  assert.equal(result.handled, true); assert.equal(result.event.defaultPrevented, true); assert.ok(f.view.state === state); assert.equal(f.parses(), 0); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.view.state), 0);
});

test("converted paste isolates one Undo from a preexisting dirty edit and preserves CRLF/BOM/plugin fields", () => {
  const f = inputFixture(api), original = f.text(), field = StateField.define({ create: () => ({ retained: true }), update: value => value }); f.view.dispatch({ effects: StateEffect.appendConfig.of(field) }); const plugin = f.view.state.field(field);
  f.view.dispatch({ changes: { from: f.view.state.doc.length, insert: "Dirty tail" }, userEvent: "input.type" });
  const dirty = f.text(), at = f.view.state.doc.toString().indexOf("Docs"); f.cursor(at, at + 4); f.paste(new Transfer({ "text/html": "<strong>Changed λ</strong>" }));
  assert.equal(f.text(), dirty.replace("Docs", "**Changed λ**")); assert.ok(f.view.state.field(field) === plugin); assert.equal(undoDepth(f.view.state), 2); assert.equal(undo(f.view), true); assert.equal(f.text(), dirty); assert.equal(undo(f.view), true); assert.equal(f.text(), original);
});

test("ignored rich flavors do not impose a size limit on a valid higher-priority or disabled-conversion paste", () => {
  const f = inputFixture(api, ""), large = "x".repeat(api.EDITOR_PASTE_LIMITS.html + 1); f.config.set("autoConvertHtml", false);
  assert.equal(f.paste(new Transfer({ "text/plain": "plain", "text/html": large })).handled, false);
  f.paste(new Transfer({ "text/markdown": "**small**", "text/html": large })); assert.equal(f.text(), "**small**");
});

test("over-limit consumed HTML, output and deep trees refuse before a source transaction", () => {
  const f = inputFixture(api, ""), state = f.view.state;
  assert.throws(() => f.paste(new Transfer({ "text/html": "x".repeat(api.EDITOR_PASTE_LIMITS.html + 1) })), /large/);
  assert.throws(() => f.paste(new Transfer({ "text/markdown": "x".repeat(api.EDITOR_PASTE_LIMITS.text + 1) })), /large/);
  assert.throws(() => api.editorHtmlMarkdown(parseHtml("<div>".repeat(70) + "deep" + "</div>".repeat(70))), /large/);
  assert.ok(f.view.state === state); assert.equal(undoDepth(f.view.state), 0);
});

test("multiple selections cannot amplify a bounded rich or URL paste beyond its total output limit", () => {
  const f = inputFixture(api, "A B C"), state = f.view.state; f.view.dispatch({ selection: EditorSelection.create([EditorSelection.range(0, 1), EditorSelection.range(2, 3), EditorSelection.range(4, 5)]) });
  const selected = f.view.state, text = "https://example.test/" + "x".repeat(700_000);
  assert.throws(() => f.paste(new Transfer({ "text/plain": text })), /too much/); assert.ok(f.view.state === selected);
  assert.throws(() => f.paste(new Transfer({ "text/markdown": "x".repeat(700_000) })), /too much/); assert.ok(f.view.state === selected); assert.equal(undoDepth(state), 0);
});
