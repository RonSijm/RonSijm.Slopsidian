import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { installPropertySelection } from "./property-dom-selection-fixture.mjs";
import { EditorState } from "@codemirror/state";
import { isMap, isScalar, parseDocument } from "yaml";
import { EditorView } from "@codemirror/view";
import { history, undo, redo, undoDepth, redoDepth } from "@codemirror/commands";

registerHooks({
  resolve(specifier, context, next) {
    try { return next(specifier, context); } catch (error) {
      if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier)) { return next(specifier + ".ts", context); }
      throw error;
    }
  },
  load(url, context, next) {
    if (url.endsWith("/client/error-log.ts")) { return { format: "module", shortCircuit: true, source: 'export function recordError(error){return {error:{message:String(error)}}} export async function downloadErrorLog(){}' }; }
    if (!url.includes("/client/") || !url.endsWith(".ts")) { return next(url, context); }
    let source = readFileSync(fileURLToPath(url), "utf8");
    if (url.endsWith("/dom.ts")) { source = source.replace(/export function reportError\(error: unknown\): void \{[\s\S]*?\n\}/, "export function reportError(error: unknown): void { globalThis.propertyInlineReported.push(error); }"); }
    return { format: "module", shortCircuit: true, source: stripTypeScriptTypes(source, { mode: "transform" }) };
  },
});

const { Properties, MetadataEditor } = await import("../client/properties.ts");
const { FileManager } = await import("../client/file-manager.ts");
const { Editor } = await import("../client/editor.ts");
const { MarkdownView } = await import("../client/workspace.ts");
const { TFile } = await import("../client/vault.ts");
const { parseMarkdown, updateFrontmatter } = await import("../client/markdown.ts");
const { preserveListPropertySource } = await import("../client/property-list-source.ts");
const { MetadataCache } = await import("../client/metadata.ts");
const { propertyNameChoices } = await import("../client/property-name-suggestions.ts");
const { PropertyValueSuggestions, propertyValueChoices } = await import("../client/property-value-suggestions.ts");
const {propertyInputValue: readInput,setPropertyInputValue: writeInput,propertyInputSelection: selectionOf,setPropertyInputSelection: selectInput} = await import("../client/property-input.ts");
const original = "﻿---  \r\n# Keep list comment λ\r\nlabels: [Alpha, Beta] # list comment\r\naliases: [Main alias, Other alias]\r\ntags: [work/project, alpha]\r\namount: 9007199254740993 # exact integer\r\nfraction: 0.1234567890123456789\r\n---\t\r\n\r\n# Body 😀\r\nKeep every body byte.\r\n";
const drain = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const collection = () => Object.defineProperty([], "item", { value(index) { return this[index] ?? null; } });

function fakeDocument() {
  const events = new Map(), window = { AbortController, navigator: { platform: "Win32" }, innerWidth: 1200, innerHeight: 900, getComputedStyle: () => ({ paddingTop: "0px" }), addEventListener(type, listener, options = {}) {
    const entry = { listener }; const list = events.get(type) ?? []; list.push(entry); events.set(type, list);
    options.signal?.addEventListener("abort", () => events.set(type, (events.get(type) ?? []).filter(value => value !== entry)), { once: true });
  } };
  const document = { defaultView: window, activeElement: null, listeners: new Map(), createElement: tag => new Node(tag), createElementNS: (_ns, tag) => new Node(tag), createTextNode: text => Object.assign(new Node("#text"), { textContent: text }),
    addEventListener(type, listener, options = {}) { const list = this.listeners.get(type) ?? []; list.push({ listener, options }); this.listeners.set(type, list); },
    removeEventListener(type, listener) { this.listeners.set(type, (this.listeners.get(type) ?? []).filter(entry => entry.listener !== listener)); } };
  class Node {
    constructor(tag) { this.tagName = tag; this.nodeType = tag === "#text" ? 3 : 1; this.ownerDocument = document; this.children = collection(); this.parentElement = null; this.dataset = {}; this.attributes = new Map(); this.listeners = new Map(); this.style = {}; this.hidden = false; this.disabled = false; this.readOnly = false; this.value = ""; this.checked = false; this.type = "text"; this._text = ""; this.selectionStart = this.selectionEnd = 0; this.clientHeight = 200; this.classes = new Set(); this.classList = { add: (...names) => names.forEach(name => this.classes.add(name)), remove: (...names) => names.forEach(name => this.classes.delete(name)), contains: name => this.classes.has(name), toggle: (name, on = !this.classes.has(name)) => on ? this.classes.add(name) : this.classes.delete(name) }; }
    set className(value) { this.classes = new Set(value.split(" ")); } get className() { return [...this.classes].join(" "); }
    get isConnected() { return this === document.body || Boolean(this.parentElement?.isConnected); }
    get parentNode() { return this.parentElement; }
    get childNodes() { return this.children; } get firstChild() { return this.children[0] ?? null; }
    get firstElementChild() { return this.children[0] ?? null; } get lastElementChild() { return this.children.at(-1) ?? null; }
    get textContent() { return this._text + this.children.map(child => child.textContent).join(""); } set textContent(value) { this.replaceChildren(); if (this.nodeType === 3) { this._text = String(value); } else if (String(value)) { this.append(document.createTextNode(String(value))); } }
    append(...nodes) { for (const node of nodes) { node.remove(); node.parentElement = this; this.children.push(node); } }
    appendChild(node) { this.append(node); return node; }
    insertBefore(node, present) { if (node === present) { return; } node.remove(); const index = this.children.indexOf(present); node.parentElement = this; this.children.splice(index < 0 ? this.children.length : index, 0, node); }
    remove() { if (this.parentElement) { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); this.parentElement = null; } }
    replaceChildren(...nodes) { for (const child of this.children) { child.parentElement = null; } this.children = collection(); this._text = ""; this.append(...nodes); }
    contains(node) { for (let current = node; current; current = current.parentElement) { if (current === this) { return true; } } return false; }
    setAttribute(key, value) { this.attributes.set(key, String(value)); } getAttribute(key) { return this.attributes.get(key) ?? null; } removeAttribute(key) { this.attributes.delete(key); }
    addEventListener(type, listener, options = {}) { const entry = { listener, options }, list = this.listeners.get(type) ?? []; list.push(entry); this.listeners.set(type, list); options.signal?.addEventListener("abort", () => this.listeners.set(type, (this.listeners.get(type) ?? []).filter(value => value !== entry)), { once: true }); }
    removeEventListener(type, listener) { this.listeners.set(type, (this.listeners.get(type) ?? []).filter(value => value.listener !== listener)); }
    fire(type, patch = {}) {
      const event = { type, target: this, defaultPrevented: false, stopped: false, immediate: false, key: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.immediate = this.stopped = true; }, ...patch };
      const ancestors = []; for (let node = this.parentElement; node; node = node.parentElement) { ancestors.push(node); } ancestors.push(document);
      const deliver = (node, capture) => { event.currentTarget = node; for (const entry of [...node.listeners.get(type) ?? []]) { if (Boolean(entry.options === true || entry.options?.capture) !== capture) { continue; } entry.listener(event); if (event.immediate) { break; } } };
      for (const node of [...ancestors].reverse()) { deliver(node, true); if (event.stopped) { return event; } }
      deliver(this, true); if (!event.immediate) { deliver(this, false); }
      if (!["focus", "blur"].includes(type) && !event.stopped) { for (const node of ancestors) { deliver(node, false); if (event.stopped) { break; } } }
      return event;
    }
    dispatchEvent(event) { const result = this.fire(event.type, { isComposing: event.isComposing, inputType: event.inputType, data: event.data }); if (result.defaultPrevented) { event.preventDefault(); } return !result.defaultPrevented; }
    focus() { if (document.activeElement === this) { return; } const prior = document.activeElement; document.activeElement = this; prior?.fire("blur"); prior?.fire("focusout"); this.fire("focus"); this.fire("focusin"); }
    blur() { if (document.activeElement === this) { document.body.focus(); } }
    click() { if (!this.disabled) { this.fire("click", { button: 0 }); } }
    select() { this.setSelectionRange(0, this.value.length); } setSelectionRange(from, to) { this.selectionStart = from; this.selectionEnd = to; }
    matches(selector) { const tag = /^[a-z]+/i.exec(selector)?.[0]; if (tag && this.tagName !== tag.toLowerCase()) { return false; } for (const match of selector.matchAll(/\.([\w-]+)/g)) { if (!this.classes.has(match[1])) { return false; } } for (const match of selector.matchAll(/\[([^\]=]+)(?:=["']?([^\]"']*)["']?)?\]/g)) { const data = match[1].startsWith("data-"), key = match[1].slice(5).replace(/-([a-z])/g, (_all, letter) => letter.toUpperCase()), value = data ? this.dataset[key] : this.getAttribute(match[1]); if (value == null || match[2] !== undefined && String(value) !== match[2]) { return false; } } return Boolean(tag || selector.startsWith(".") || selector.startsWith("[")); }
    closest(selector) { for (let node = this; node; node = node.parentElement) { if (selector.split(",").some(value => node.matches(value))) { return node; } } return null; }
    querySelectorAll(selector) { const direct = selector.startsWith(":scope > "), selectors = selector.replace(/^:scope > /, "").split(","), nodes = direct ? this.children : this.children.flatMap(child => [child, ...child.querySelectorAll("*")]); return nodes.filter(node => selectors.includes("*") || selectors.some(value => node.matches(value))); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    getBoundingClientRect() { return { left: 80, top: 100, width: 240, height: 30, right: 320, bottom: 130 }; }
    checkVisibility() { return this.isConnected && !this.hidden && !this.parentElement?.hidden && (!this.parentElement || this.parentElement.checkVisibility()); }
    scrollIntoView() {}
  }
  document.body = new Node("body"); document.activeElement = document.body; window.document = document; installPropertySelection(document);
  return { document, window, Node };
}

async function fixture(action, text = original, localPane = false) {
  const dom = fakeDocument(), globals = ["document", "window", "Node", "Element", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "HTMLAnchorElement", "CSS", "propertyInlineReported"];
  const prior = Object.fromEntries(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.assign(globalThis, { document: dom.document, window: dom.window, Node: dom.Node, Element: dom.Node, HTMLElement: dom.Node, HTMLInputElement: dom.Node, HTMLTextAreaElement: dom.Node, HTMLAnchorElement: dom.Node, CSS: { escape: value => value }, propertyInlineReported: [] });
  const files = new Map(), documents = new Map(), sessions = new Map(), writes = [], pending = new Set();
  const state = { owned: true, registered: true, epoch: 1, enabled: true, version: 1, queues: 0, afterMetadata: 0 }, assigned = new Map();
  const catalog = { status: { name: "status", widget: "text", occurrences: 1 }, summary: { name: "summary", widget: "text", occurrences: 2 }, aliases: { name: "aliases", widget: "aliases", occurrences: 1 }, due: { name: "due", widget: "date", occurrences: 1 } };
  const app = { changingVault: false, vault: { rootPath: "inline-authoring", readOnly: false }, workspace: { sessions, isChangingFiles: false, isChangingLayout: false }, core: { busy: false, isEnabled: () => state.enabled, run: action => Promise.resolve().then(action) }, metadataTypeManager: { getAssignedWidget: name => assigned.get(name.toLowerCase()) ?? (["aliases", "tags"].includes(name.toLowerCase()) ? name.toLowerCase() : null), getAllProperties: () => catalog } };
  const file = new TFile(app.vault, { path: "Source.md", basename: "Source", extension: "md", stat: { size: text.length, mtime: 1, ctime: 1 } }); files.set(file.path, file); state.file = file;
  let disk = text, saved = { file: { path: file.path }, content: disk, version: state.version++, hasBom: text.startsWith("\uFEFF") };
  const index = () => documents.set(file.path, { document: saved, text: disk, cache: parseMarkdown(disk), missing: false }); index();
  const editor = Object.create(Editor.prototype), cm = { hasFocus: false, state: EditorState.create({ doc: text, extensions: [history(), EditorState.lineSeparator.of("\r\n"), EditorView.editable.of(true)] }) };
  let session;
  cm.dispatch = spec => { cm.state = (spec.startState ? spec : cm.state.update(spec)).state; session.text = editor.getValue(); }; editor.cm = cm;
  const view = Object.assign(Object.create(MarkdownView.prototype), { editor, file, mode: "source", sourceEditing: false, containerEl: dom.document.createElement("div") }); dom.document.body.append(view.containerEl);
  const noteBody = dom.document.createElement("div"); noteBody.className = "note-body"; view.containerEl.append(noteBody);
  const parent = {}, workspaceRoot = {}, pane = { id: "authoring-note", workspace: app.workspace, parent, view, getRoot: () => workspaceRoot }; view.leaf = pane;
  const f = { app, file, editor, cm, view, pane, dom, noteBody, state, catalog, assigned, writes, documents, sessions, disk: () => disk, external(value) { disk = value; saved = { ...saved, content: value, version: state.version++ }; index(); } };
  session = { originRoot: app.vault.rootPath, text, isReloading: false, document: saved, leaves: new Set([view]), get dirty() { return this.text !== disk; }, async save() { await f.beforeSave?.(); if (this.text !== disk) { disk = this.text; writes.push(disk); saved = { ...saved, content: disk, version: state.version++ }; } this.document = saved; index(); }, async reload() { await f.beforeReload?.(); if (disk !== this.text) { cm.state = EditorState.create({ doc: disk, extensions: [history(), EditorState.lineSeparator.of("\r\n")] }); this.text = disk; } this.document = saved; index(); } }; view.session = session; sessions.set(file.path, session); f.session = session;
  Object.assign(app.vault, { getFileByPath: path => files.get(path) ?? null, getAbstractFileByPath: path => files.get(path) ?? null, getFiles: () => [...files.values()], getConfig: () => undefined, assertWritable() { if (this.readOnly) { throw Error("Read-only vault"); } }, async readDocument() { return saved; }, async writeDocument(path, next, version) { assert.equal(path, file.path); assert.equal(version, saved.version); f.external(next); writes.push(next); return saved; } });
  Object.assign(app.workspace, { activeLeaf: pane, leaves: () => state.registered ? [pane] : [], getLeafById: id => state.registered && id === pane.id ? pane : null, track(operation) { pending.add(operation); operation.then(() => pending.delete(operation), () => pending.delete(operation)); return operation; }, trigger() {}, getActiveFile: () => state.file });
  app.metadataCache = { isUserIgnored: () => false, getDocument: path => documents.get(path), getDocuments: () => [...documents.values()], async refresh() { index(); } };
  app.metadataCache.getTags = MetadataCache.prototype.getTags;
  f.addNote = (path, content) => {
    const contributor = new TFile(app.vault, { path, basename: path.slice(0, -3), extension: "md", stat: { size: content.length, mtime: 1, ctime: 1 } });
    files.set(path, contributor); documents.set(path, { document: { file: { path }, content, version: 1, hasBom: content.startsWith("\uFEFF") }, text: content, cache: parseMarkdown(content), missing: false });
    return contributor;
  };
  app.fileManager = new FileManager(app); const process = app.fileManager.processFrontMatter;
  app.fileManager.processFrontMatter = function(...args) { state.queues++; return process.apply(this, args); };
  const properties = f.properties = new Properties(app);
  if (localPane) { sessions.delete(file.path); pane.view = { containerEl: view.containerEl, getViewType: () => "file-properties" }; }
  const metadata = f.metadata = new MetadataEditor(properties, () => state.file, { inDocument: true, isCurrent: () => state.owned, handoffEpoch: () => state.epoch, focusAfter: () => { state.afterMetadata++; noteBody.focus(); }, onVisibilityChange: () => { metadata.contentEl.hidden = !metadata.shouldShowInDocument; } });
  view.metadataEditor = metadata; view.containerEl.append(metadata.contentEl); metadata.render();
  f.input = () => metadata.contentEl.querySelector("[data-property-name-draft-input]"); f.draft = () => metadata.contentEl.querySelector("[data-property-name-draft]");
  f.popup = () => dom.document.body.querySelector("[data-property-name-suggestions]"); f.error = () => f.draft()?.querySelector(".metadata-property-error")?.textContent;
  f.type = value => { const input = f.input(); input.value = value; input.fire("input"); return input; };
  f.key = (key, patch) => f.input().fire("keydown", { key, ...patch }); f.settle = async () => { for (let index = 0; index < 16; index++) { await drain(); } };
  try { await action(f); } finally { metadata.clear(); for (const [key, descriptor] of Object.entries(prior)) { if (descriptor) { Object.defineProperty(globalThis, key, descriptor); } else { delete globalThis[key]; } } }
}

const control = (f, name) => f.metadata.rendered.find(row => row.entry.key === name)?.valueEl.querySelector("[data-metadata-input]");
const widget = (f, name) => f.metadata.rendered.find(row => row.entry.key === name);

const root = (f, name = "labels") => widget(f, name).valueEl.querySelector(".multi-select-container") ?? widget(f, name).valueEl;
const addField = (f, name = "labels") => root(f, name).querySelector('[data-property-list-input="add"]') ?? root(f, name).querySelector(".multi-select-input");
const pill = (f, index, name = "labels") => root(f, name).querySelectorAll(".multi-select-pill")[index];
const editField = (f, name = "labels") => root(f, name).querySelector('[data-property-edit-index]');
const type = (input, value) => { writeInput(input, value); input.fire("input"); };

test("List, tags and aliases use canonical child containers, focusable pills and one genuine add contenteditable", async () => fixture(async f => {
  for (const name of ["labels", "tags", "aliases"]) {
    const container = root(f, name), input = addField(f, name);
    assert.equal(input.tagName.toLowerCase(), "div"); assert.equal(input.getAttribute("contenteditable"), "true"); assert.equal(input.getAttribute("role"), "textbox");
    assert.ok(container.parentElement === widget(f, name).valueEl); assert.equal(container.tabIndex, -1); assert.equal(input.tabIndex, 0);
    for (const item of container.querySelectorAll(".multi-select-pill")) { assert.equal(item.tagName.toLowerCase(), "div"); assert.equal(item.tabIndex, 0); assert.equal(item.querySelector(".multi-select-pill-content").tagName.toLowerCase(), "div"); assert.equal(item.querySelector(".multi-select-pill-remove-button").tagName.toLowerCase(), "div"); }
    assert.equal(container.querySelector(".metadata-value-edit"), null); assert.equal(container.querySelector("[data-property-apply-value]"), null);
    input.focus(); input.blur(); await f.settle();
  }
  assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(f.editor.getValue(), original);
}));

test("empty Backspace and original pill arrow keys navigate without a source transaction", async () => fixture(async f => {
  const input = addField(f); input.focus(); assert.equal(input.fire("keydown", { key: "Backspace" }).defaultPrevented, true); assert.ok(f.dom.document.activeElement === pill(f, 1));
  pill(f, 1).fire("keydown", { key: "ArrowLeft" }); assert.ok(f.dom.document.activeElement === pill(f, 0));
  pill(f, 0).fire("keydown", { key: "ArrowRight" }); assert.ok(f.dom.document.activeElement === pill(f, 1));
  pill(f, 1).fire("keydown", { key: "ArrowRight" }); assert.ok(f.dom.document.activeElement === input);
  pill(f, 1).focus(); pill(f, 1).fire("keydown", { key: "ArrowUp" }); assert.ok(f.dom.document.activeElement === pill(f, 0));
  pill(f, 0).fire("keydown", { key: "ArrowDown" }); assert.ok(f.dom.document.activeElement === input);
  for (const key of ["Delete", "Home", "End"]) { pill(f, 0).focus(); assert.equal(pill(f, 0).fire("keydown", { key }).defaultPrevented, false); }
  assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.cm.state), 0);
}));

test("ordinary List accepts duplicate values and keeps punctuation as one literal value", async () => fixture(async f => {
  const source = f.editor.getValue(); let input = addField(f); input.focus(); type(input, "Alpha"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.deepEqual(f.properties.values(f.file).labels, ["Alpha", "Beta", "Alpha"]); assert.ok(f.dom.document.activeElement === addField(f)); assert.equal(undoDepth(f.cm.state), 1);
  input = addField(f); type(input, "comma, space; literal"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.deepEqual(f.properties.values(f.file).labels, ["Alpha", "Beta", "Alpha", "comma, space; literal"]); assert.equal(undoDepth(f.cm.state), 2);
  assert.ok(f.editor.getValue().includes("9007199254740993 # exact integer")); assert.equal(undo(f.cm), true); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}));

test("pill Enter edits in place and accepted Enter focuses the acknowledged replacement pill", async () => fixture(async f => {
  const source = f.editor.getValue(); pill(f, 1).focus(); pill(f, 1).fire("keydown", { key: "Enter" }); const input = editField(f); assert.ok(input);
  assert.equal(input.tagName.toLowerCase(), "div"); assert.equal(readInput(input), "Beta"); assert.ok(f.dom.document.activeElement === input); assert.equal(root(f).children[1], input);
  type(input, "Changed λ"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.deepEqual(f.properties.values(f.file).labels, ["Alpha", "Changed λ"]); assert.ok(f.dom.document.activeElement === pill(f, 1)); assert.equal(editField(f), null); assert.equal(undoDepth(f.cm.state), 1);
  assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}));

test("pill Escape restores its original pill without saving, while nonempty blur accepts the edit", async () => fixture(async f => {
  const originalPill = pill(f, 0); originalPill.fire("dblclick"); let input = editField(f); assert.ok(input); type(input, "Cancelled"); input.fire("keydown", { key: "Escape" }); await f.settle();
  assert.ok(pill(f, 0) === originalPill); assert.ok(f.dom.document.activeElement === originalPill); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
  originalPill.fire("dblclick"); input = editField(f); type(input, "Blur accepted"); input.blur(); await f.settle();
  assert.deepEqual(f.properties.values(f.file).labels, ["Blur accepted", "Beta"]); assert.equal(undoDepth(f.cm.state), 1);
}));

test("tags preserve a supplied leading hash and aliases refuse exact duplicates without clearing the draft", async () => fixture(async f => {
  let input = addField(f, "tags"); input.focus(); type(input, "#new/sub"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.deepEqual(f.properties.values(f.file).tags, ["work/project", "alpha", "#new/sub"]);
  const queues = f.state.queues; input = addField(f, "aliases"); input.focus(); type(input, "Main alias"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.equal(readInput(input), "Main alias"); assert.equal(f.state.queues, queues); assert.equal(pill(f, 0, "aliases").classList.contains("multi-select-duplicate"), true);
}));

test("read-only List keeps real CE readonly and never mutates through forced edit/remove/input events", async () => fixture(async f => {
  f.app.vault.readOnly = true; f.metadata.render(true); const input = addField(f), first = pill(f, 0);
  assert.equal(input.getAttribute("contenteditable"), "false"); first.fire("dblclick"); first.fire("keydown", { key: "Backspace" });
  type(input, "Forced"); input.fire("keydown", { key: "Enter" }); input.fire("blur"); first.querySelector(".multi-select-pill-remove-button").fire("click"); await f.settle();
  assert.equal(editField(f), null); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(f.editor.getValue(), original);
}));

test("blank edit blur restores the authored pill; unchanged padded aliases do not normalize or save", async () => fixture(async f => {
  const source = f.editor.getValue(), first = pill(f, 0, "aliases"); first.fire("dblclick"); let input = editField(f, "aliases"); assert.equal(readInput(input), " padded ");
  input.fire("keydown", { key: "Enter" }); await f.settle(); assert.ok(pill(f, 0, "aliases") === first); assert.equal(f.state.queues, 0);
  first.fire("dblclick"); input = editField(f, "aliases"); type(input, ""); input.blur(); await f.settle(); assert.ok(pill(f, 0, "aliases") === first);
  assert.equal(f.editor.getValue(), source); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.cm.state), 0);
}, original.replace("Main alias", '" padded "')));

test("new aliases trim while ordinary List whitespace is a deliberate literal, and empty last removal writes null", async () => fixture(async f => {
  const source = f.editor.getValue(); let input = addField(f, "aliases"); input.focus(); type(input, "  New alias  "); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.deepEqual(f.properties.values(f.file).aliases, ["Main alias", "Other alias", "New alias"]);
  input = addField(f); input.focus(); type(input, "  literal list  "); input.fire("keydown", { key: "Enter" }); await f.settle(); assert.equal(f.properties.values(f.file).labels.at(-1), "  literal list  ");
  assert.equal(undo(f.cm), true); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}));

test("keyboard removal uses one shared Undo and the final pill clears to null", async () => fixture(async f => {
  f.assigned.set("labels", "multitext"); f.metadata.render();
  const source = f.editor.getValue(); pill(f, 0).focus(); pill(f, 0).fire("keydown", { key: "Backspace" }); await f.settle();
  assert.deepEqual(f.properties.values(f.file).labels, ["Beta"]); assert.ok(f.dom.document.activeElement === pill(f, 0));
  pill(f, 0).fire("keydown", { key: "Backspace" }); await f.settle(); assert.equal(f.properties.values(f.file).labels, null); assert.ok(f.dom.document.activeElement === addField(f));
  assert.equal(undoDepth(f.cm.state), 2); assert.equal(undo(f.cm), true); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}));

test("an owned remove acknowledgement preserves a separate unfinished add draft without saving it", async () => fixture(async f => {
  const input = addField(f); input.focus(); type(input, "Unfinished add");
  const remove = pill(f, 0).querySelector(".multi-select-pill-remove-button"); remove.fire("mousedown"); remove.fire("click"); await f.settle();
  assert.deepEqual(f.properties.values(f.file).labels, ["Beta"]); assert.equal(readInput(addField(f)), "Unfinished add"); assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1);
  addField(f).fire("keydown", { key: "Escape" }); await f.settle(); assert.deepEqual(f.properties.values(f.file).labels, ["Beta"]); assert.equal(f.state.queues, 1);
}));

test("literal paste is inert plain text and creates one multiline member with a retained explicit editor", async () => fixture(async f => {
  const input = addField(f); input.focus(); type(input, "ab"); selectInput(input, 1);
  const event = input.fire("paste", { clipboardData: { getData: type => type === "text/plain" ? "<b>plain</b>\r\nnext" : type === "text/html" ? "<b>HTML</b>" : "" } });
  assert.equal(event.defaultPrevented, true); assert.equal(readInput(input), "a<b>plain</b>\nnextb"); assert.equal(input.querySelector("b"), null); assert.equal(f.state.queues, 0);
  input.fire("keydown", { key: "Enter" }); await f.settle(); assert.deepEqual(f.properties.values(f.file).labels, ["Alpha", "Beta", "a<b>plain</b>\nnextb"]);
  const explicit = pill(f, 2).querySelector("button[data-property-edit-value]"); assert.ok(explicit); explicit.click(); assert.ok(widget(f, "labels").valueEl.querySelector("textarea[data-property-multiline-input]"));
}));

test("global tag completion selects none on empty query, Tab fills without saving, and Enter accepts the chosen tag", async () => fixture(async f => {
  f.addNote("Tagged.md", "# Tagged\r\n#work/planning/sub #new/area\r\n"); const input = addField(f, "tags"); input.focus();
  let suggestions = f.dom.document.body.querySelector("[data-property-tag-suggestions]"); assert.equal(suggestions.hidden, false);
  assert.equal(suggestions.querySelectorAll('[aria-selected="true"]').length, 0); type(input, "new/a");
  assert.equal(input.fire("keydown", { key: "Tab" }).defaultPrevented, true); assert.equal(readInput(input), "new/area"); assert.equal(f.state.queues, 0);
  input.fire("keydown", { key: "Enter" }); await f.settle(); assert.deepEqual(f.properties.values(f.file).tags, ["work/project", "alpha", "new/area"]); assert.equal(undoDepth(f.cm.state), 1);
}));

test("invalid tags and hash-equivalent duplicates retain the draft and never enter the source queue", async () => fixture(async f => {
  const input = addField(f, "tags"); input.focus(); type(input, "two words"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.match(widget(f, "tags").containerEl.querySelector(".metadata-property-error").textContent, /valid tag/i); assert.ok(f.dom.document.activeElement === input); assert.equal(readInput(input), "two words");
  input.fire("keydown", { key: "Escape" }); input.focus(); type(input, "#alpha"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.equal(readInput(input), "#alpha"); assert.equal(pill(f, 1, "tags").classList.contains("multi-select-duplicate"), true); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}));

test("ordinary List keeps known-value completion and Shift Enter literal acceptance on its genuine CE", async () => fixture(async f => {
  f.addNote("Contributes.md", "---\r\nlabels: [Candidate]\r\n---\r\nBody\r\n"); let input = addField(f); input.focus(); type(input, "Can");
  const choices = widget(f, "labels").valueEl.querySelector("[data-property-value-suggestions]"); assert.equal(choices.hidden, false);
  input.fire("keydown", { key: "Enter", shiftKey: true }); await f.settle(); assert.deepEqual(f.properties.values(f.file).labels, ["Alpha", "Beta", "Can"]);
  pill(f, 0).fire("dblclick"); input = editField(f); type(input, "Can"); const choice = widget(f, "labels").valueEl.querySelector('[data-property-value-choice="Candidate"]'); assert.ok(choice); choice.fire("click"); await f.settle();
  assert.deepEqual(f.properties.values(f.file).labels, ["Candidate", "Beta", "Can"]); assert.ok(f.dom.document.activeElement === pill(f, 0));
}));

test("composition does not save, remove or cancel a live pill editor", async () => fixture(async f => {
  pill(f, 0).fire("dblclick"); const input = editField(f); input.fire("compositionstart"); type(input, "Composing");
  for (const key of ["Enter", "Escape", "Backspace"]) { input.fire("keydown", { key, isComposing: true }); }
  assert.ok(editField(f) === input); assert.equal(readInput(input), "Composing"); input.fire("blur", { isComposing: true }); await f.settle(); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
  input.fire("compositionend"); input.focus(); input.fire("keydown", { key: "Escape" }); assert.equal(editField(f), null);
}));

test("an external Properties-pane list update retains the old editor baseline, refuses Enter, and Escape shows current data", async () => fixture(async f => {
  pill(f, 0).fire("dblclick"); const input = editField(f), old = widget(f, "labels"), state = f.cm.state; type(input, "Retained stale draft");
  const newer = original.replace("[Alpha, Beta]", "[External, Current]"); f.external(newer); await f.app.metadataCache.refresh(); f.metadata.render(); assert.ok(widget(f, "labels") === old);
  input.fire("keydown", { key: "Enter" }); await f.settle(); assert.ok(f.dom.document.activeElement === input); assert.match(old.containerEl.querySelector(".metadata-property-error").textContent, /changed/i);
  input.fire("keydown", { key: "Escape" }); await f.settle(); assert.equal(editField(f), null); assert.equal(pill(f, 0).querySelector(".multi-select-pill-content").textContent, "External"); assert.ok(f.dom.document.activeElement === pill(f, 0));
  assert.equal(f.disk(), newer); assert.ok(f.cm.state === state); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}, original, true));

test("cancelling a stale list draft reveals an acknowledged current Text widget without a write", async () => fixture(async f => {
  pill(f, 0).fire("dblclick"); const input = editField(f), state = f.cm.state; type(input, "Discard");
  const newer = original.replace("[Alpha, Beta]", "Current text"); f.external(newer); await f.app.metadataCache.refresh(); f.metadata.render(); input.fire("keydown", { key: "Escape" }); await f.settle();
  assert.equal(widget(f, "labels").valueEl.dataset.propertyType, "text"); assert.equal(readInput(control(f, "labels")), "Current text"); assert.ok(f.dom.document.activeElement === widget(f, "labels").containerEl);
  assert.equal(f.disk(), newer); assert.ok(f.cm.state === state); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}, original, true));

test("pending list acknowledgement locks CEs and cannot steal focus after an intervening gesture", async () => fixture(async f => {
  pill(f, 0).fire("dblclick"); const input = editField(f), gate = deferred(); let saves = 0; f.beforeSave = () => ++saves === 2 ? gate.promise : undefined;
  type(input, "Accepted"); input.fire("keydown", { key: "Enter" }); await drain(); assert.equal(input.getAttribute("contenteditable"), "false");
  f.noteBody.fire("pointerdown"); f.noteBody.focus(); gate.resolve(); await f.settle(); assert.deepEqual(f.properties.values(f.file).labels, ["Accepted", "Beta"]); assert.ok(f.dom.document.activeElement === f.noteBody); assert.equal(undoDepth(f.cm.state), 1);
}));

test("a queued list mutation repeats its pane guard and cannot write after the pane moves", async () => fixture(async f => {
  const input = addField(f), source = f.editor.getValue(), gate = deferred(); f.beforeReload = () => gate.promise; input.focus(); type(input, "Late"); input.fire("keydown", { key: "Enter" }); await drain();
  f.pane.parent = {}; gate.resolve(); await f.settle(); assert.equal(f.editor.getValue(), source); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.cm.state), 0); assert.match(widget(f, "labels").containerEl.querySelector(".metadata-property-error").textContent, /changed|inactive/i);
}));

test("pill copy owns only plain renderer clipboard data and does not alter source", async () => fixture(async f => {
  const values = new Map(), first = pill(f, 0); first.focus(); const event = first.fire("copy", { clipboardData: { setData: (type, value) => values.set(type, value) } });
  assert.equal(event.defaultPrevented, true); assert.equal(values.get("text/plain"), "Alpha"); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(f.editor.getValue(), original);
}));

test("authored empty and single-string reserved lists mount without a passive conversion", async () => fixture(async f => {
  assert.equal(root(f, "aliases").querySelectorAll(".multi-select-pill").length, 0); assert.equal(root(f, "tags").querySelectorAll(".multi-select-pill").length, 1);
  assert.equal(pill(f, 0, "tags").querySelector(".multi-select-pill-content").textContent, "single/tag");
  for (const name of ["aliases", "tags"]) { const input = addField(f, name); input.focus(); input.blur(); }
  await f.settle(); assert.equal(f.properties.values(f.file).aliases, ""); assert.equal(f.properties.values(f.file).tags, "#single/tag"); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}, original.replace("aliases: [Main alias, Other alias]", 'aliases: ""').replace("tags: [work/project, alpha]", 'tags: "#single/tag"')));

test("external List URLs retain the existing application opener and pill navigation without editing source", async () => fixture(async f => {
  const opened = []; f.app.workspace.app = f.app; f.app.core.getEnabledPluginById = () => null; f.dom.window.open = (...args) => { opened.push(args); };
  const anchor = pill(f, 0).querySelector("a"); assert.ok(anchor); anchor.fire("click"); await f.settle();
  assert.deepEqual(opened, [["https://example.test/path", "_blank", "noopener,noreferrer"]]); assert.equal(editField(f), null); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}, original.replace("[Alpha, Beta]", '["https://example.test/path", Beta]')));


function maskListSource(source, name) {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(source); assert.ok(opening);
  const closing = /^---[ \t]*(?:\r?\n|$)/gm; closing.lastIndex = opening[0].length; const end = closing.exec(source); assert.ok(end);
  const doc = parseDocument(source.slice(opening[0].length, end.index), { uniqueKeys: true, keepSourceTokens: true }); assert.deepEqual(doc.errors, []); assert.ok(isMap(doc.contents));
  const pair = doc.contents.items.find(pair => isScalar(pair.key) && pair.key.value === name); assert.ok(pair?.value?.range);
  const from = opening[0].length + pair.key.range[0], lineEnd = source.indexOf("\n", from) + 1;
  const to = Math.max(lineEnd, opening[0].length + pair.value.range[2]); assert.ok(to > from && to <= end.index);
  return source.slice(0, from) + "# owned property omitted\r\n" + source.slice(to);
}
const compactLists = original.replace("labels: [Alpha, Beta]", "labels: [Alpha,Beta]").replace("aliases: [Main alias, Other alias]", 'aliases: ["Main alias","Other alias"]').replace("tags: [work/project, alpha]", 'tags: ["work/project",alpha]').replace("amount:", 'list_links: ["[[Target]]","https://example.test"]\r\nopaque: {nested:[one,two],quoted:"keep"} # foreign syntax\r\namount:');

test("actual List edit, add and remove preserve every unrelated compact YAML lexeme and one shared Undo", async () => {
  for (const kind of ["edit", "add", "remove"]) { await fixture(async f => {
    const source = f.editor.getValue(), at = source.indexOf("Keep every body byte.") + 5; f.cm.dispatch({ selection: { anchor: at } });
    if (kind === "edit") { pill(f, 1).fire("dblclick"); const input = editField(f); type(input, "Changed λ"); input.fire("keydown", { key: "Enter" }); }
    if (kind === "add") { const input = addField(f); input.focus(); type(input, "Added Ω"); input.fire("keydown", { key: "Enter" }); }
    if (kind === "remove") { pill(f, 0).focus(); pill(f, 0).fire("keydown", { key: "Backspace" }); }
    await f.settle(); const changed = f.editor.getValue();
    assert.deepEqual(f.properties.values(f.file).labels, kind === "edit" ? ["Alpha", "Changed λ"] : kind === "add" ? ["Alpha", "Beta", "Added Ω"] : ["Beta"]);
    assert.equal(maskListSource(changed, "labels"), maskListSource(source, "labels"));
    assert.equal(changed.slice(changed.indexOf("---\t\r\n")), source.slice(source.indexOf("---\t\r\n")));
    assert.equal(f.cm.state.selection.main.anchor, changed.indexOf("Keep every body byte.") + 5);
    assert.equal(f.state.queues, 1); assert.equal(f.writes.length, 1); assert.equal(undoDepth(f.cm.state), 1);
    assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
  }, compactLists); }
});

test("actual aliases and tags mutations preserve other Lists, source comments and unsafe numeric spellings", async () => {
  for (const name of ["aliases", "tags"]) { await fixture(async f => {
    const source = f.editor.getValue(), input = addField(f, name); input.focus(); type(input, name === "aliases" ? "New alias" : "#new/sub"); input.fire("keydown", { key: "Enter" }); await f.settle();
    const changed = f.editor.getValue(); assert.equal(maskListSource(changed, name), maskListSource(source, name));
    assert.equal(f.properties.values(f.file)[name].at(-1), name === "aliases" ? "New alias" : "#new/sub");
    assert.equal(f.writes.length, 1); assert.equal(undoDepth(f.cm.state), 1); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
  }, compactLists); }
});

test("actual null, empty and single-string Lists can change shape without rewriting unrelated YAML", async () => {
  for (const raw of ["null", '""', '"Single"']) { await fixture(async f => {
    f.assigned.set("labels", "multitext"); f.metadata.render();
    const source = f.editor.getValue(), input = addField(f); input.focus(); type(input, "Added"); input.fire("keydown", { key: "Enter" }); await f.settle();
    assert.deepEqual(f.properties.values(f.file).labels, raw === '"Single"' ? ["Single", "Added"] : ["Added"]);
    assert.equal(maskListSource(f.editor.getValue(), "labels"), maskListSource(source, "labels"));
    assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
  }, compactLists.replace("[Alpha,Beta]", raw)); }
});

test("actual top-level flow-map List editing preserves the other mapping entries and delimiters", async () => fixture(async f => {
  const source = f.editor.getValue(); pill(f, 1).fire("dblclick"); const input = editField(f); type(input, "Changed"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.deepEqual(f.properties.values(f.file).labels, ["Alpha", "Changed"]);
  const changed = f.editor.getValue(); assert.ok(changed.startsWith("\uFEFF---  \r\n{ labels: "));
  assert.ok(changed.endsWith(', aliases: ["Main","Other"], tags: [work,alpha], amount: 9007199254740993 }\r\n---\t\r\n# Body\r\n'));
  assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}, '\uFEFF---  \r\n{ labels: [Alpha,Beta], aliases: ["Main","Other"], tags: [work,alpha], amount: 9007199254740993 }\r\n---\t\r\n# Body\r\n'));

test("List source preservation keeps an approved same-note body transform alongside exact foreign YAML", () => {
  const tail = "\r\n## Created λ\r\n", approved = updateFrontmatter(compactLists, data => { data.labels.push("[[#Created λ]]"); }) + tail;
  const result = preserveListPropertySource(approved, compactLists, "labels");
  assert.deepEqual(parseMarkdown(result).frontmatter.labels, ["Alpha", "Beta", "[[#Created λ]]"]);
  assert.ok(result.endsWith("Keep every body byte.\r\n" + tail));
  assert.equal(maskListSource(result.slice(0, -tail.length), "labels"), maskListSource(compactLists, "labels"));
  assert.equal(result.replaceAll("\r\n", "").includes("\n"), false);
});

test("List source preservation refuses to silently discard another property changed by a transform", () => {
  const approved = updateFrontmatter(compactLists, data => { data.labels = ["Changed"]; data.aliases = ["Unexpected change"]; });
  assert.throws(() => preserveListPropertySource(approved, compactLists, "labels"), /cannot preserve the other YAML values/);
  assert.equal(parseMarkdown(compactLists).frontmatter.labels[0], "Alpha");
});

test("flow-map preservation retains newline spelling for a deliberately multiline List member", () => {
  const source = '\uFEFF---\r\n{ labels: [Alpha,Beta], aliases: ["Main","Other"] }\r\n---\r\n# Body\r\n';
  const approved = updateFrontmatter(source, data => { data.labels = ["Alpha\nline", "Beta"]; });
  const result = preserveListPropertySource(approved, source, "labels");
  assert.deepEqual(parseMarkdown(result).frontmatter.labels, ["Alpha\nline", "Beta"]);
  assert.ok(result.startsWith("\uFEFF---\r\n{ labels: "));
  assert.ok(result.endsWith(', aliases: ["Main","Other"] }\r\n---\r\n# Body\r\n'));
  assert.equal(result.replaceAll("\r\n", "").includes("\n"), false);
});

test("cancelling a type-changed List draft stabilizes its focused read-only array presentation", async () => fixture(async f => {
  pill(f, 0).fire("dblclick"); const input = editField(f), previous = widget(f, "labels"), state = f.cm.state, saved = f.session.document;
  type(input, "Discard obsolete List draft"); f.assigned.set("labels", "text"); f.metadata.render(true);
  assert.ok(widget(f, "labels") === previous); assert.ok(editField(f) === input);
  input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.ok(f.dom.document.activeElement === input); assert.match(previous.containerEl.querySelector(".metadata-property-error").textContent, /changed/i);
  input.fire("keydown", { key: "Escape" });
  const current = widget(f, "labels"), active = f.dom.document.activeElement;
  assert.notEqual(current, previous); assert.equal(current.valueEl.dataset.propertyType, "text"); assert.equal(editField(f), null);
  assert.ok(active === current.containerEl); assert.equal(current.valueEl.querySelector("[data-property-text]"), null);
  assert.deepEqual(current.entry.value, ["Alpha", "Beta"]);
  // Each queued focusout redraw must reuse this acknowledged fallback. An
  // incompatible assigned Text widget must not invent a structured edit model.
  for (let index = 0; index < 4; index++) { f.metadata.render(); assert.ok(widget(f, "labels") === current); assert.ok(f.dom.document.activeElement === active); }
  await f.settle(); assert.ok(widget(f, "labels") === current); assert.ok(f.dom.document.activeElement === active);
  assert.equal(f.editor.getValue(), original); assert.equal(f.disk(), original); assert.ok(f.cm.state === state); assert.ok(f.session.document === saved);
  assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.cm.state), 0);
}, original, true));
