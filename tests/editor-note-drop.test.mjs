import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { EditorState, StateEffect } from "@codemirror/state";
import { undo, redo, undoDepth } from "@codemirror/commands";
import { inputApi, inputFixture, Transfer, inputEvent } from "./editor-input-fixture.mjs";
let tools, api;
before(async () => { tools = await inputApi(); api = tools.api; }); after(async () => { await tools?.close(); });

test("an authenticated note drop inserts at actual CM coordinates rather than the existing selection", () => {
  const f = inputFixture(api), original = f.text(); f.cursor(3, 8); const selection = f.view.state.selection;
  f.view.dropAt = f.view.state.doc.toString().indexOf("and body"); const at = f.view.dropAt, link = f.app.fileManager.generateMarkdownLink(f.sourceFile, f.file.path);
  const { transfer, retire } = f.start(); assert.deepEqual(transfer.types, [api.PROPERTY_NOTE_DRAG]); assert.equal(transfer.getData("text/plain"), "");
  const result = f.drop(transfer); retire(); assert.equal(result.handled, true); assert.equal(result.event.defaultPrevented, true); assert.deepEqual(f.calls, [{ x: 20, y: 30 }]);
  const before = f.view.state.toText(original).sliceString(0, at, "\r\n"), after = f.view.state.toText(original).sliceString(at, undefined, "\r\n");
  assert.equal(f.text(), before + link + after); assert.equal(f.view.state.selection.main.head, at + link.length); assert.equal(undoDepth(f.view.state), 1); assert.equal(f.view.focused, 1);
  assert.equal(undo(f.view), true); assert.equal(f.text(), original); assert.ok(f.view.state.selection.eq(selection)); assert.equal(redo(f.view), true); assert.deepEqual(f.writes, []);
});

test("all native link formats and saved syntax are applied through the real FileManager", () => {
  for (const markdown of [false, true]) for (const format of ["shortest", "relative", "absolute"]) {
    const f = inputFixture(api, "Body\r\n"); f.config.set("useMarkdownLinks", markdown); f.config.set("newLinkFormat", format); f.view.dropAt = 2;
    const expected = f.app.fileManager.generateMarkdownLink(f.sourceFile, f.file.path, "#Heading λ", "Shown Ω"); const { transfer } = f.start([{ file: f.sourceFile, subpath: "#Heading λ", alias: "Shown Ω" }]);
    f.drop(transfer); assert.equal(f.text(), "Bo" + expected + "dy\r\n"); assert.equal(undoDepth(f.view.state), 1); assert.equal(undo(f.view), true); assert.equal(f.text(), "Body\r\n");
  }
});

test("a mixed batch preserves order and duplicates, ignores folders, embeds supported media and uses one Undo", () => {
  const f = inputFixture(api, "Body\r\n"), image = f.add("Images/Picture.png"), folder = new api.TFolder(f.vault, "Source"); f.view.dropAt = 0;
  const items = [{ file: f.sourceFile }, { file: folder }, { file: image }, { file: f.sourceFile }, { url: "https://example.test" }, { linktext: "Missing#Heading" }];
  const expected = [f.app.fileManager.generateMarkdownLink(f.sourceFile, f.file.path), "!" + f.app.fileManager.generateMarkdownLink(image, f.file.path), f.app.fileManager.generateMarkdownLink(f.sourceFile, f.file.path), "https://example.test", "Missing#Heading"].join("\r\n");
  f.drop(f.start(items).transfer); assert.equal(f.text(), expected + "Body\r\n"); assert.equal(undoDepth(f.view.state), 1); assert.equal(undo(f.view), true); assert.equal(f.text(), "Body\r\n"); assert.equal(folder.children.length, 0);
});

test("the retained native embed extension set includes audio/video/PDF/Bases/Canvas, not Markdown", () => {
  for (const extension of ["png", "avif", "mp3", "opus", "mp4", "mkv", "pdf", "base", "canvas", "md"]) {
    const f = inputFixture(api, ""), file = f.add("Media/Target." + extension), expected = f.app.fileManager.generateMarkdownLink(file, f.file.path); f.drop(f.start([{ file }]).transfer);
    assert.equal(f.text(), (extension === "md" ? "" : "!") + expected, extension);
  }
});

test("consumption cannot be replayed or forged by transfer text, pathname or a foreign application", () => {
  const f = inputFixture(api, "Body"), g = inputFixture(api, "Other"), started = f.start();
  assert.equal(g.drop(started.transfer).handled, true); assert.equal(g.text(), "Other");
  const forged = new Transfer({ [api.PROPERTY_NOTE_DRAG]: "forged", "text/plain": "Source/Source.md" }); assert.equal(f.drop(forged).handled, true); assert.equal(f.text(), "Body");
  f.drop(started.transfer); const accepted = f.text(); f.drop(started.transfer); assert.equal(f.text(), accepted); assert.equal(undoDepth(f.view.state), 1);
  const plain = new Transfer({ "text/plain": "Source/Source.md" }); assert.equal(f.drop(plain).handled, false); assert.equal(f.text(), accepted);
});

test("protected hover data is accepted only for the live source; drop still requires the exact token", () => {
  const f = inputFixture(api, "Body"), { transfer } = f.start(), read = transfer.getData.bind(transfer); transfer.getData = () => "";
  const over = inputEvent("dragover", transfer); assert.equal(api.editorNoteDragOver(over, f.view, f.owner), true); assert.equal(transfer.dropEffect, "link");
  assert.equal(f.drop(transfer).handled, true); assert.equal(f.text(), "Body"); transfer.getData = read; f.drop(transfer); assert.notEqual(f.text(), "Body");
});

for (const [name, revoke] of [
  ["readonly vault", f => f.vault.readOnly = true], ["readonly CM", f => f.view.dispatch({ effects: StateEffect.appendConfig.of(EditorState.readOnly.of(true)) })],
  ["composition", f => f.view.composing = true], ["composition start", f => f.view.compositionStarted = true], ["pending source", f => f.workspace.isChangingFiles = true],
  ["pending layout", f => f.workspace.isChangingLayout = true], ["core lock", f => f.app.core.busy = true], ["root", f => f.vault.rootPath = "retired"],
  ["source lease", f => f.leaseCurrent(false)], ["source gesture", f => f.sourceCurrent(false)], ["source renamed", f => f.sourceFile.path = "Changed.md"],
  ["source replaced", f => f.files.set(f.sourceFile.path, f.file)], ["target session", f => f.workspace.sessions.set(f.file.path, { ...f.session })],
  ["target mode", f => f.owner.mode = "preview"], ["target registration", f => f.workspace.getLeafById = () => null], ["inert target", f => f.owner.containerEl.inert = true],
  ["hidden target", f => f.owner.sourceEl.hidden = true],
]) test(`authenticated drop refuses ${name} before any source change`, () => {
  const f = inputFixture(api, "Body"), { transfer } = f.start(); revoke(f); const state = f.view.state; const result = f.drop(transfer);
  assert.equal(result.handled, true); assert.equal(result.event.defaultPrevented, true); assert.ok(f.view.state === state); assert.equal(f.view.focused, 0); assert.equal(undoDepth(f.view.state), 0); assert.deepEqual(f.writes, []);
});

test("invalid actual CM positions cannot fall back to the caret or mutate the note", () => {
  for (const at of [null, -1, 999, 1.5]) { const f = inputFixture(api, "Body"), { transfer } = f.start(); f.view.dropAt = at; f.view.posAtCoords = () => at; const state = f.view.state; f.drop(transfer); assert.ok(f.view.state === state); assert.equal(f.view.focused, 0); }
});

test("reentrant transfer reads, link formatting and activation cannot rebase a drop onto changed source or owners", () => {
  for (const change of [
    f => { const format = f.app.fileManager.generateMarkdownLink; f.app.fileManager.generateMarkdownLink = function(...args) { f.view.dispatch({ changes: { from: 0, insert: "Intervening " } }); return format.apply(this, args); }; },
    f => { const activate = f.workspace.setActiveLeaf; f.workspace.setActiveLeaf = function(leaf, options) { activate.call(this, leaf, options); f.leaf.parent = {}; }; },
    f => { const format = f.app.fileManager.generateMarkdownLink; f.app.fileManager.generateMarkdownLink = function(...args) { f.config.set("useMarkdownLinks", true); return format.apply(this, args); }; },
  ]) {
    const f = inputFixture(api, "Body"), { transfer } = f.start(); change(f);
    try { f.drop(transfer); } catch (error) { assert.match(String(error), /changed/); }
    assert.equal(f.text().includes("[[Source]]"), false); assert.equal(f.text().includes("[Source]("), false); assert.equal(f.view.focused, 0); assert.deepEqual(f.writes, []);
  }
});

test("a consumed immutable source lease survives dragend but detects later source/config/formatter changes", () => {
  for (const revoke of [f => f.leaseCurrent(false), f => f.sourceFile.path = "Renamed.md", f => f.config.set("newLinkFormat", "absolute"), f => f.app.fileManager.generateMarkdownLink = () => "changed"]) {
    const f = inputFixture(api), { transfer, retire } = f.start(), copy = api.consumePropertyNoteDrag(f.app, transfer, f.file.path); assert.ok(copy); retire(); assert.equal(copy.current(), true);
    revoke(f); assert.equal(copy.current(), false); assert.equal(api.consumePropertyNoteDrag(f.app, transfer, f.file.path), null); assert.deepEqual(f.writes, []);
  }
});

test("workspace plugin ownership and already-handled events prevent built-in drop writes", () => {
  const f = inputFixture(api, "Body"), { transfer } = f.start(); f.workspace.on("editor-drop", event => event.preventDefault()); assert.equal(f.drop(transfer).handled, true); assert.equal(f.text(), "Body");
  const g = inputFixture(api, "Body"), drag = g.start(); assert.equal(g.drop(drag.transfer, { defaultPrevented: true }).handled, true); assert.equal(g.text(), "Body");
});

test("one drop Undo preserves preexisting dirty source and does not steal later listener focus", () => {
  const f = inputFixture(api, "Body\r\n"); f.view.dispatch({ changes: { from: 0, insert: "Dirty " }, userEvent: "input.type" }); const dirty = f.text(), { transfer } = f.start();
  f.view.onDispatch = () => { f.workspace.activeLeaf = { id: "later-gesture" }; }; f.view.dropAt = 2; f.drop(transfer); assert.equal(undoDepth(f.view.state), 2); assert.equal(f.view.focused, 0);
  f.view.onDispatch = null; assert.equal(undo(f.view), true); assert.equal(f.text(), dirty); assert.equal(undo(f.view), true); assert.equal(f.text(), "Body\r\n");
});

test("webpage HTML/text-markdown drops convert at actual position with the saved preference, while Files remain attachment-owned", () => {
  const f = inputFixture(api, "Body\r\n"); f.view.dropAt = 2; f.cursor(0, 4); f.drop(new Transfer({ "text/html": "<strong>Web</strong>", "text/plain": "Web" })); assert.equal(f.text(), "Bo**Web**dy\r\n"); assert.equal(undoDepth(f.view.state), 1); assert.equal(undo(f.view), true);
  f.config.set("autoConvertHtml", false); assert.equal(f.drop(new Transfer({ "text/html": "<b>Web</b>", "text/plain": "Web" })).handled, false); assert.equal(f.text(), "Body\r\n");
  f.drop(new Transfer({ "text/markdown": "**MD**", "text/html": "<b>Web</b>" })); assert.equal(f.text(), "Bo**MD**dy\r\n");
  const state = f.view.state; assert.equal(f.drop(new Transfer({ "text/html": "<img src='pic.png'/>" }, [{}])).handled, false); assert.ok(f.view.state === state);
});

test("multiline converted webpage drops retain the actual CRLF document newline convention", () => {
  const f = inputFixture(api, "Body\r\n"); f.view.dropAt = 2; f.drop(new Transfer({ "text/html": "<h2>Heading</h2><p>Paragraph</p>" }));
  assert.equal(f.text(), "Bo## Heading\r\n\r\nParagraphdy\r\n"); assert.equal(f.text().replaceAll("\r\n", "").includes("\n"), false); assert.equal(undo(f.view), true); assert.equal(f.text(), "Body\r\n");
});
