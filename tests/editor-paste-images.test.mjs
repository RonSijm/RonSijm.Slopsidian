import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { Compartment, EditorSelection, EditorState, Prec, StateEffect } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { undo, undoDepth } from "@codemirror/commands";
import { inputApi, inputFixture, parseHtml, Transfer } from "./editor-input-fixture.mjs";
import { readFile } from "node:fs/promises";

const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";
const uri = "data:image/png;base64," + png;
let embeddedImagePaste, input, bindActualVaultEvents;
const inputErrorsDescriptor = Object.getOwnPropertyDescriptor(globalThis, "editorInputErrors");
const document = { createElement(name) { assert.equal(name, "template"); return { set innerHTML(html) { this.content = parseHtml(html); } }; } };
before(async () => {
  const result = await build({ entryPoints: ["client/editor-paste-images.ts"], bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent" });
  ({ embeddedImagePaste } = await import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].text).toString("base64")));
  input = await inputApi();
  // Execute the exact constructor binding block on the existing focused model:
  // it mounts real Events callbacks without constructing unrelated desktop UI.
  const workspaceSource = await readFile(new URL("../client/workspace.ts", import.meta.url), "utf8");
  const block = workspaceSource.match(/for \(const name of \["create", "modify", "delete", "rename"\]\) \{[\s\S]*?\n    \}(?=\r?\n    for \(const reference)/)?.[0];
  assert.ok(block, "The actual MarkdownView vault-event registration block is captured"); bindActualVaultEvents = new Function(block);
});
after(async () => { try { await input?.close(); } finally { if (inputErrorsDescriptor) Object.defineProperty(globalThis, "editorInputErrors", inputErrorsDescriptor); else delete globalThis.editorInputErrors; } });

test("mixed HTML extracts exact PNG/JPEG bytes and keeps text, formatting, image order and labels", async () => {
  const jpeg = Buffer.from([255, 216, 255, 224, 0, 2, 255, 217]).toString("base64");
  const plan = embeddedImagePaste('<p><strong>Before</strong><img src="' + uri + '" alt="One" title="Title"/>between<img src="data:image/jpeg;base64,' + jpeg + '" alt="Two"/>after</p>', document);
  assert.deepEqual(plan.files.map(file => file.name), ["Pasted image.png", "Pasted image.jpg"]);
  assert.deepEqual(Buffer.from(await plan.files[0].arrayBuffer()), Buffer.from(png, "base64"));
  assert.deepEqual(Buffer.from(await plan.files[1].arrayBuffer()), Buffer.from(jpeg, "base64"));
  const markdown = plan.markdown(["Attachments/Pasted image.png", "Attachments/Pasted image 1.jpg"], "Notes/Source.md");
  assert.equal(markdown, '**Before**![One](../Attachments/Pasted%20image.png "Title")between![Two](../Attachments/Pasted%20image%201.jpg)after');
  assert.doesNotMatch(markdown, /data:|slopsidian-pasted-image/);
  assert.throws(() => plan.markdown(["One.png"], "Source.md"), /receipts/);
});
test("data images inside ignored or literal HTML never create attachment work", () => {
  for (const tag of ["pre", "code", "script", "style", "template", "svg", "noscript", "form"]) {
    assert.equal(embeddedImagePaste("<" + tag + '><img src="' + uri + '"/></' + tag + ">", document), null, tag);
  }
  assert.equal(embeddedImagePaste('<p>Text<img src="https://example.test/remote.png"/></p>', document), null);
  assert.equal(embeddedImagePaste('<img src="data:image/svg+xml;base64,PHN2Zz4="/>', document), null);
});
test("eleven distinct image destinations cannot consume each other's placeholder prefixes", () => {
  const plan = embeddedImagePaste(Array.from({ length: 11 }, (_, index) => '<img src="' + uri + '" alt="image ' + index + '"/>').join(""), document);
  assert.equal(plan.files.length, 11);
  const paths = Array.from({ length: 11 }, (_, index) => "Images/Actual " + index + ".png");
  assert.equal(plan.markdown(paths, "Source.md"), paths.map((_path, index) => "![image " + index + "](./Images/Actual%20" + index + ".png)").join(""));
});
test("malformed, noncanonical, mismatched and excessive inline images refuse before any files exist", () => {
  for (const source of ["data:image/png;base64,", "data:image/png;base64,====", "data:image/png;base64,SGVsbG8=", "data:image/jpeg;base64," + png, "data:image/png;charset=utf8;base64," + png]) {
    assert.throws(() => embeddedImagePaste('<img src="' + source + '"/>', document), /Base64|format/);
  }
  assert.throws(() => embeddedImagePaste(('<img src="' + uri + '"/>').repeat(21), document), /20 embedded/);
  assert.throws(() => embeddedImagePaste('<img src="' + uri + '"/>' + "x".repeat(1_000_001), document), /too large/);
});
test("the production paste handler invokes its guarded async attachment route after plugin interception", async () => {
  const f = inputFixture(input.api, "Before\r\nafter"), calls = [];
  f.cursor(f.view.state.doc.line(2).from, f.view.state.doc.length); const original = f.text(), selection = f.view.state.selection;
  f.app.attachments = { importEmbeddedImages: async (owner, plan, current) => {
    calls.push({ owner, plan, current }); assert.equal(current(), true);
    const text = plan.markdown(["Pasted image.png"], owner.file.path).replace(/\n/g, f.view.state.lineBreak);
    f.view.dispatch({ ...f.view.state.replaceSelection(text), userEvent: "input.attach" });
  } };
  const result = f.paste(new Transfer({ "text/html": '<p>Text<img src="' + uri + '" alt="alt"/></p>', "text/plain": "fallback" }));
  assert.equal(result.handled, true); assert.equal(result.event.defaultPrevented, true); await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1); assert.equal(calls[0].owner, f.owner); assert.equal(undoDepth(f.view.state), 1);
  assert.equal(undo(f.view), true); assert.equal(f.text(), original); assert.ok(f.view.state.selection.eq(selection));
});
test("plain, Markdown, copied-Obsidian and conversion-disabled pastes do not import inline images", () => {
  const flavors = [
    { "text/markdown": "**Markdown**", "text/html": '<img src="' + uri + '"/>' },
    { "text/plain": "**exact**", "text/html": '<!-- obsidian --><img src="' + uri + '"/>' },
  ];
  for (const data of flavors) {
    const f = inputFixture(input.api, ""); f.app.attachments = { importEmbeddedImages() { assert.fail("native Markdown priority must bypass images"); } }; f.paste(new Transfer(data));
  }
  const f = inputFixture(input.api, ""); f.config.set("autoConvertHtml", false);
  f.app.attachments = { importEmbeddedImages() { assert.fail("conversion is disabled"); } };
  assert.equal(f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>', "text/plain": "plain" })).handled, false);
});
test("the async owner guard rejects foreign file locks, path changes and post-paste state changes", () => {
  const f = inputFixture(input.api, "text"); const current = input.api.captureEditorInput(f.view, f.owner); assert.equal(current(), true);
  f.workspace.isChangingFiles = true; assert.equal(current(), false); assert.equal(current(true), false); assert.equal(current({}), false);
  f.workspace.isChangingFiles = false; const path = f.file.path; f.file.path = "Changed.md"; assert.equal(current(true), false); f.file.path = path;
  f.view.dispatch({ selection: EditorSelection.single(1) }); assert.equal(current(true), false);
});

function attachmentFixture(text = "Before\r\nafter") {
  const f = inputFixture(input.api, text), imported = [], feedback = [];
  const inertElement = f.document.createElement;
  f.document.createElement = name => name === "button" ? { dataset: {}, addEventListener() {} } : inertElement(name);
  f.owner.focus = () => f.view.focus();
  Object.setPrototypeOf(f.owner, input.api.MarkdownView.prototype);
  const editable = new Compartment(), mutationLock = new input.api.MutationLock();
  f.view.dispatch({ effects: StateEffect.appendConfig.of([Prec.highest(editable.of(EditorView.editable.of(true))), mutationLock.extension(), input.api.editorInputConfiguration]) });
  f.owner.editor = Object.assign(Object.create(input.api.Editor.prototype), { cm: f.view, editableCompartment: editable, mutationLock });
  Object.setPrototypeOf(f.workspace, input.api.Workspace.prototype);
  delete f.workspace.isChangingFiles;
  Object.assign(f.workspace, { app: f.app, changingFiles: false, tasks: new Set(), layoutWrite: Promise.resolve(), windows: [], layoutChanged() {}, requestSaveLayout: async () => { await f.afterUnlock?.(); } });
  f.config.set("attachmentFolderPath", "/");
  f.vault.assertWritable = () => { if (f.vault.readOnly) { throw Error("read-only"); } };
  f.vault.getAllLoadedFiles = () => [...f.files.values()]; f.vault.refresh = async () => {};
  f.app.saveAll = async () => { assert.fail("Importing binary attachments must not save unrelated manual drafts"); };
  f.app.markdownAutosave = { whenIdle: async () => {} };
  f.workspace.withFileMutation = action => {
    const previous = globalThis.document; globalThis.document = { getElementById: id => id === "desktop-shell" ? f.document.body : null };
    try { return input.api.Workspace.prototype.withFileMutation.call(f.workspace, action); } finally { globalThis.document = previous; }
  };
  f.vault.createBinary = async (path, bytes) => { imported.push({ path, bytes: Buffer.from(bytes) }); const file = f.add(path); await f.afterCreate?.(file); return file; };
  const importer = Object.assign(Object.create(input.api.Attachments.prototype), { app: f.app, operation: null, status: { textContent: "", replaceChildren() {}, append() {} }, update() {}, review() { feedback.push(this.last); } });
  f.app.attachments = importer;
  return Object.assign(f, { importer, imported, feedback });
}
async function settleImport(f) { const pending = f.importer.operation; assert.ok(pending, "production attachment operation started"); await pending; }

for (const [markdown, format, expected] of [
  [false, "shortest", "![[Photo \\# λ.png]]"],
  [false, "relative", "![[../Photo \\# λ.png]]"],
  [false, "absolute", "![[Photo \\# λ.png]]"],
  [true, "shortest", "![Photo # λ.png](Photo%20%23%20%CE%BB.png)"],
  [true, "relative", "![Photo # λ.png](../Photo%20%23%20%CE%BB.png)"],
  [true, "absolute", "![Photo # λ.png](Photo%20%23%20%CE%BB.png)"],
]) test(`actual attachment import respects ${markdown ? "Markdown" : "Wikilinks"} ${format} policy and preserves manual drafts`, async () => {
  const f = attachmentFixture(), original = f.text();
  f.config.set("useMarkdownLinks", markdown); f.config.set("newLinkFormat", format);
  const manual = { dirty: true, document: { bytes: "opaque peer" }, save() { assert.fail("Independent manual draft was saved"); } };
  f.workspace.sessions.set("Manual.md", manual);
  await f.importer.import([new File([Buffer.from(png, "base64")], "Photo # λ.png", { type: "image/png" })], f.importer.capture(f.owner));
  assert.equal(f.importer.last.error, ""); assert.equal(f.importer.last.inserted, true);
  assert.equal(f.importer.last.confirmed[0].markdown, expected); assert.equal(f.text(), expected + original);
  assert.deepEqual(f.imported.map(file => file.path), ["Photo # λ.png"]); assert.deepEqual(f.imported[0].bytes, Buffer.from(png, "base64"));
  assert.equal(undoDepth(f.view.state), 1); assert.equal(undo(f.view), true); assert.equal(f.text(), original);
  assert.equal(f.workspace.sessions.get("Manual.md"), manual); assert.equal(manual.dirty, true); assert.deepEqual(manual.document, { bytes: "opaque peer" });
});

function vaultPreviewFixture(mode = "live-preview") {
  const f = attachmentFixture(), preview = new Compartment(), refreshes = [], references = [];
  f.listenerErrors = []; globalThis.editorInputErrors = f.listenerErrors;
  f.leaf.workspace = f.workspace;
  f.view.dispatch({ effects: StateEffect.appendConfig.of(preview.of([])) });
  Object.assign(f.owner, { sourceEditing: mode === "source", editing: mode, previewKey: mode === "source" ? "off" : JSON.stringify([f.vault.rootPath, f.file.path]), registerEvent: reference => references.push(reference) });
  f.owner.editor.previewCompartment = preview;
  f.owner.editor.setLivePreview = function(extension) { refreshes.push({ changingFiles: f.workspace.isChangingFiles, locked: this.isMutationLocked }); return input.api.Editor.prototype.setLivePreview.call(this, extension); };
  bindActualVaultEvents.call(f.owner);
  return Object.assign(f, { refreshes, references, createEvents(file, names = ["create"]) { for (const name of names) f.vault.trigger(name, file); } });
}

test("actual Source vault-create callbacks leave the owned attachment lease intact", async () => {
  const f = vaultPreviewFixture("source"); f.afterCreate = file => f.createEvents(file);
  f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>' })); await settleImport(f);
  assert.equal(f.imported.length, 1); assert.equal(f.importer.last.inserted, true); assert.equal(f.importer.last.error, ""); assert.deepEqual(f.refreshes, []); assert.deepEqual(f.listenerErrors, []);
});

test("actual Live Preview vault-create callbacks defer until the accepted paste and lease release, preserving one Undo", async () => {
  const f = vaultPreviewFixture(), original = f.text(), selection = f.view.state.selection, samples = [];
  f.afterCreate = file => { const mutation = f.workspace.fileMutation, before = f.owner.editor.inputConfigurationVersion; f.createEvents(file); samples.push({ before, after: f.owner.editor.inputConfigurationVersion, owned: mutation.ownsEditor(f.owner.editor), refreshes: f.refreshes.length }); };
  f.paste(new Transfer({ "text/html": '<p><strong>rich</strong><img src="' + uri + '"/></p>' })); await settleImport(f);
  assert.equal(f.importer.last.inserted, true); assert.equal(f.importer.last.error, ""); assert.equal(f.importer.last.confirmed.length, 1); assert.deepEqual(f.imported[0].bytes, Buffer.from(png, "base64"));
  assert.deepEqual(samples, [{ before: samples[0].before, after: samples[0].before, owned: true, refreshes: 0 }]);
  assert.deepEqual(f.refreshes, [{ changingFiles: false, locked: false }]); assert.equal(undoDepth(f.view.state), 1);
  assert.equal(undo(f.view), true); assert.equal(f.text(), original); assert.ok(f.view.state.selection.eq(selection));
  assert.deepEqual(f.listenerErrors, []);
});

test("multiple real vault events across two image creates coalesce to one post-lock Live Preview refresh", async () => {
  const f = vaultPreviewFixture(); f.afterCreate = file => f.createEvents(file, ["create", "modify", "rename", "delete"]);
  f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/><img src="' + uri + '"/>' })); await settleImport(f);
  assert.equal(f.imported.length, 2); assert.equal(f.importer.last.confirmed.length, 2); assert.equal(f.importer.last.inserted, true); assert.equal(undoDepth(f.view.state), 1);
  assert.deepEqual(f.refreshes, [{ changingFiles: false, locked: false }]);
  assert.deepEqual(f.listenerErrors, []);
});

test("independent configuration changes after an actual image create still retire its lease", async () => {
  const f = vaultPreviewFixture(), original = f.text();
  f.afterCreate = file => { f.createEvents(file); f.view.dispatch({ effects: StateEffect.appendConfig.of(Prec.highest(EditorState.readOnly.of(true))) }); };
  f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>' })); await settleImport(f);
  assert.equal(f.imported.length, 1); assert.equal(f.importer.last.confirmed.length, 1); assert.equal(f.importer.last.inserted, false); assert.match(f.importer.last.error, /changed/);
  assert.equal(f.text(), original); assert.equal(f.view.state.readOnly, true); assert.equal(undoDepth(f.view.state), 0);
  assert.deepEqual(f.listenerErrors, []);
});

test("queued vault presentation refresh cannot follow a closed, replaced or changed-root Markdown owner", async () => {
  for (const retire of [f => { f.owner.isLoaded = false; }, f => { f.leaf.view = {}; }, f => { f.vault.rootPath = "other-root"; },
    f => { f.leaf.parent = {}; }, f => { const document = {}; f.owner.containerEl.ownerDocument = document; f.owner.sourceEl.ownerDocument = document; f.view.dom.ownerDocument = document; }, f => { f.owner.session = { ...f.session }; }, f => { f.files.set(f.file.path, {}); }]) {
    const f = vaultPreviewFixture(), original = f.text(); f.afterCreate = file => { f.createEvents(file); retire(f); };
    f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>' })); await settleImport(f);
    assert.equal(f.imported.length, 1); assert.equal(f.importer.last.inserted, false); assert.equal(f.text(), original); assert.deepEqual(f.refreshes, []);
    assert.deepEqual(f.listenerErrors, []);
  }
});

test("idle actual vault events refresh Live Preview immediately without a mutation lease", () => {
  const f = vaultPreviewFixture(), before = f.owner.editor.inputConfigurationVersion; f.createEvents(f.file);
  assert.deepEqual(f.refreshes, [{ changingFiles: false, locked: false }]); assert.equal(f.owner.editor.inputConfigurationVersion, before + 1);
  assert.deepEqual(f.listenerErrors, []);
});

test("actual Attachments imports mixed HTML once, uses collision-safe paths and inserts one CRLF Undo transaction", async () => {
  const f = attachmentFixture(); f.add("Pasted image.png"); f.cursor(f.view.state.doc.line(2).from, f.view.state.doc.length);
  const original = f.text(), selection = f.view.state.selection;
  const result = f.paste(new Transfer({ "text/html": '<p><strong>rich</strong><img src="' + uri + '" alt="one"/></p><p>end</p>' }));
  assert.equal(result.handled, true); await settleImport(f);
  assert.deepEqual(f.imported.map(item => item.path), ["Pasted image 1.png"]); assert.deepEqual(f.imported[0].bytes, Buffer.from(png, "base64"));
  assert.equal(f.text(), "Before\r\n**rich**![one](../Pasted%20image%201.png)\r\n\r\nend");
  assert.equal(f.importer.last.inserted, true); assert.equal(f.importer.last.error, ""); assert.equal(f.feedback.length, 0); assert.equal(undoDepth(f.view.state), 1);
  assert.equal(undo(f.view), true); assert.equal(f.text(), original); assert.ok(f.view.state.selection.eq(selection)); assert.ok(f.files.has("Pasted image 1.png"), "Undo removes links, never confirmed files");
});
test("actual async attachment preparation refuses a changed selection before creating a file", async () => {
  const f = attachmentFixture(), original = f.text(); let release;
  f.vault.refresh = () => new Promise(resolve => { release = resolve; });
  f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>' })); const pending = f.importer.operation;
  while (!release) { await new Promise(resolve => setImmediate(resolve)); }
  f.cursor(1); release();
  const old = globalThis.document; globalThis.document = { createElement: () => ({ dataset: {}, addEventListener() {} }) };
  try { await pending; } finally { globalThis.document = old; }
  assert.deepEqual(f.imported, []); assert.equal(f.text(), original); assert.equal(f.importer.last.inserted, false); assert.match(f.importer.last.error, /changed/); assert.equal(f.feedback.length, 1);
});
test("a source retirement after one real create retains its exact receipt and inserts no partial paste", async () => {
  const f = attachmentFixture(), original = f.text();
  f.afterCreate = () => { f.owner.isLoaded = false; };
  const old = globalThis.document; globalThis.document = { createElement: () => ({ dataset: {}, addEventListener() {} }) };
  try {
    f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/><img src="' + uri + '"/>' })); await settleImport(f);
  } finally { globalThis.document = old; }
  assert.equal(f.imported.length, 1); assert.equal(f.text(), original); assert.equal(f.importer.last.confirmed.length, 1); assert.equal(f.importer.last.inserted, false); assert.match(f.importer.last.error, /changed/); assert.ok(f.files.has("Pasted image.png"));
});
test("the actual workspace lease admits only its own inert/editable/readOnly suppression", async () => {
  const f = attachmentFixture(), current = input.api.captureEditorInput(f.view, f.owner);
  f.vault.refresh = async () => {
    assert.equal(f.document.body.inert, true); assert.equal(f.view.state.readOnly, true); assert.equal(f.view.state.facet(EditorView.editable), false);
    assert.equal(current(), false); assert.equal(current(true), false); assert.equal(current({ ownsEditor: () => true, ownsInertRoot: () => true }), false);
    assert.equal(current(f.workspace.fileMutation), true);
  };
  f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>' })); await settleImport(f);
  assert.equal(f.imported.length, 1); assert.equal(f.importer.last.inserted, true); assert.equal(f.document.body.inert, false);
  assert.equal(f.view.state.readOnly, false); assert.equal(f.view.state.facet(EditorView.editable), true); assert.equal(f.workspace.ownsFileMutation(f.workspace.fileMutation), false);
});
test("an independent readonly configuration inside the real lock refuses before any file is created", async () => {
  const f = attachmentFixture(), original = f.text();
  f.vault.refresh = async () => { f.view.dispatch({ effects: StateEffect.appendConfig.of(Prec.highest(EditorState.readOnly.of(true))) }); };
  f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>' })); await settleImport(f);
  assert.deepEqual(f.imported, []); assert.equal(f.text(), original); assert.equal(f.importer.last.inserted, false); assert.match(f.importer.last.error, /changed/);
  assert.equal(f.view.state.readOnly, true, "the workspace releases its own lock and retains the independently authored readonly facet");
});
test("an independently inert source cannot borrow its containing workspace shell's lease", async () => {
  const f = attachmentFixture(), original = f.text(); f.vault.refresh = async () => { f.owner.sourceEl.inert = true; };
  f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>' })); await settleImport(f);
  assert.deepEqual(f.imported, []); assert.equal(f.text(), original); assert.match(f.importer.last.error, /changed/); assert.equal(f.owner.sourceEl.inert, true);
});
test("a completed import does not reclaim focus after an intervening gesture during the actual post-lock layout save", async () => {
  const f = attachmentFixture(); let release;
  f.afterUnlock = () => new Promise(resolve => { release = resolve; });
  f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>' })); const pending = f.importer.operation;
  while (!release) { await new Promise(resolve => setImmediate(resolve)); }
  assert.equal(f.workspace.isChangingFiles, false); assert.equal(f.document.body.inert, false); assert.equal(f.imported.length, 1);
  f.workspace.activeLeaf = { id: "user-selected-another-pane" }; f.document.dispatchEvent(new Event("pointerdown")); release(); await pending;
  assert.equal(f.importer.last.inserted, true); assert.equal(f.view.focused, 0, "no delayed source focus after the user's new activity");
});
test("a detached document retires the exact original blur listener and cannot receive delayed source focus", async () => {
  const f = attachmentFixture(), win = f.document.defaultView, listeners = new Set(); let release;
  const add = win.addEventListener.bind(win), remove = win.removeEventListener.bind(win);
  win.addEventListener = (type, fn, options) => { if (type === "blur") listeners.add(fn); add(type, fn, options); };
  win.removeEventListener = (type, fn, options) => { if (type === "blur") listeners.delete(fn); remove(type, fn, options); };
  f.afterUnlock = () => new Promise(resolve => { release = resolve; });
  f.paste(new Transfer({ "text/html": '<img src="' + uri + '"/>' })); const pending = f.importer.operation;
  while (!release) { await new Promise(resolve => setImmediate(resolve)); }
  assert.equal(listeners.size, 1); f.document.defaultView = null; release(); await pending;
  assert.equal(f.importer.last.inserted, true); assert.equal(f.view.focused, 0); assert.equal(listeners.size, 0);
});
