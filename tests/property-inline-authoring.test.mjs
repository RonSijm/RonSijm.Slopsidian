import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { installPropertySelection } from "./property-dom-selection-fixture.mjs";
import { EditorState } from "@codemirror/state";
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
const { parseMarkdown } = await import("../client/markdown.ts");
const { propertyNameChoices } = await import("../client/property-name-suggestions.ts");
const {propertyInputValue: readInput,setPropertyInputValue: writeInput,propertyInputSelection: selectionOf,setPropertyInputSelection: selectInput} = await import("../client/property-input.ts");
const original = "\uFEFF---  \r\n# Keep heading λ\r\nstatus: Open # retain\r\namount: 9007199254740993 # exact integer\r\nfraction: 0.1234567890123456789\r\n---\t\r\n\r\n# Body 😀\r\nKeep every body byte.\r\n";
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

async function fixture(action, text = original) {
  const dom = fakeDocument(), globals = ["document", "window", "Node", "Element", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "HTMLAnchorElement", "CSS", "propertyInlineReported"];
  const prior = Object.fromEntries(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.assign(globalThis, { document: dom.document, window: dom.window, Node: dom.Node, Element: dom.Node, HTMLElement: dom.Node, HTMLInputElement: dom.Node, HTMLTextAreaElement: dom.Node, HTMLAnchorElement: dom.Node, CSS: { escape: value => value }, propertyInlineReported: [] });
  const files = new Map(), documents = new Map(), sessions = new Map(), writes = [], pending = new Set();
  const state = { owned: true, registered: true, epoch: 1, enabled: true, version: 1, queues: 0, afterMetadata: 0 }, assigned = new Map();
  const catalog = { status: { name: "status", widget: "text", occurrences: 1 }, summary: { name: "summary", widget: "text", occurrences: 2 }, aliases: { name: "aliases", widget: "aliases", occurrences: 1 }, due: { name: "due", widget: "date", occurrences: 1 } };
  const app = { changingVault: false, vault: { rootPath: "inline-authoring", readOnly: false }, workspace: { sessions, isChangingFiles: false, isChangingLayout: false }, core: { busy: false, isEnabled: () => state.enabled, run: action => Promise.resolve().then(action) }, metadataTypeManager: { getAssignedWidget: name => assigned.get(name.toLowerCase()) ?? (name.toLowerCase() === "aliases" ? "aliases" : null), getAllProperties: () => catalog } };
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
  app.metadataCache = { getDocument: path => documents.get(path), getDocuments: () => [...documents.values()], async refresh() { index(); } };
  app.fileManager = new FileManager(app); const process = app.fileManager.processFrontMatter;
  app.fileManager.processFrontMatter = function(...args) { state.queues++; return process.apply(this, args); };
  const properties = f.properties = new Properties(app);
  const metadata = f.metadata = new MetadataEditor(properties, () => state.file, { inDocument: true, isCurrent: () => state.owned, handoffEpoch: () => state.epoch, focusAfter: () => { state.afterMetadata++; noteBody.focus(); }, onVisibilityChange: () => { metadata.contentEl.hidden = !metadata.shouldShowInDocument; } });
  view.metadataEditor = metadata; view.containerEl.append(metadata.contentEl); metadata.render();
  f.input = () => metadata.contentEl.querySelector("[data-property-name-draft-input]"); f.draft = () => metadata.contentEl.querySelector("[data-property-name-draft]");
  f.popup = () => dom.document.body.querySelector("[data-property-name-suggestions]"); f.error = () => f.draft()?.querySelector(".metadata-property-error")?.textContent;
  f.type = value => { const input = f.input(); input.value = value; input.fire("input"); return input; };
  f.key = (key, patch) => f.input().fire("keydown", { key, ...patch }); f.settle = async () => { for (let index = 0; index < 16; index++) { await drain(); } };
  try { await action(f); } finally { metadata.clear(); for (const [key, descriptor] of Object.entries(prior)) { if (descriptor) { Object.defineProperty(globalThis, key, descriptor); } else { delete globalThis[key]; } } }
}

test("Add opens one unsaved inline key row in an empty visible note and Escape never inserts metadata", async () => fixture(async f => {
  assert.equal(f.metadata.shouldShowInDocument, false); const doc = f.cm.state.doc;
  assert.equal(f.metadata.addProperty(), true); const row = f.draft(), input = f.input();
  assert.equal(f.metadata.shouldShowInDocument, true); assert.equal(f.metadata.contentEl.hidden, false); assert.equal(f.dom.document.activeElement, input);
  assert.equal(f.metadata.rendered.includes(row), false); assert.equal(f.metadata.rendered.length, 0); assert.equal(f.cm.state.doc, doc); assert.equal(f.state.queues, 0);
  assert.equal(f.metadata.addProperty(), true); assert.equal(f.draft(), row); assert.equal(f.input(), input);
  assert.equal(f.popup().querySelector(".is-selected").dataset.propertyNameChoice, "status");
  f.key("Escape"); assert.equal(f.popup(), null); assert.equal(f.draft(), row);
  f.key("Escape"); assert.equal(f.draft(), null); await f.settle(); assert.equal(f.metadata.contentEl.dataset.propertyCount, "0"); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(f.editor.getValue(), "No frontmatter 😀\r\n"); assert.equal(undoDepth(f.cm.state), 0);
}, "No frontmatter 😀\r\n"));

test("empty Enter/Tab stays in the key field; empty blur and composing keys never save", async () => fixture(async f => {
  for (const key of ["Enter", "Tab"]) {
    f.metadata.addProperty(); const input = f.type(" "); f.key(key);
    assert.equal(f.input(), input); assert.equal(f.dom.document.activeElement, input); assert.match(f.error(), /empty/); assert.equal(f.state.queues, 0);
    input.blur(); await f.settle(); assert.equal(f.draft(), null);
  }
  f.metadata.addProperty(); const input = f.type("fresh"); input.fire("compositionstart"); f.key("Enter"); assert.equal(f.state.queues, 0); input.fire("compositionend");
  f.key("Escape"); assert.equal(f.draft(), null); assert.deepEqual(f.writes, []);
}));

test("name picker retains unused catalog order, fuzzy matching, no fallback and literal Shift+Enter", async () => fixture(async f => {
  assert.deepEqual(propertyNameChoices(f.app, ["STATUS"], "").map(choice => choice.name), ["summary", "aliases", "due"]);
  assert.deepEqual(propertyNameChoices(f.app, [], "smy").map(choice => choice.name), ["summary"]);
  assert.deepEqual(propertyNameChoices(f.app, [], "brand-new"), []);
  f.metadata.addProperty(); f.type("sum"); assert.equal(f.popup().querySelector(".is-selected").dataset.propertyNameChoice, "summary");
  f.key("Enter", { shiftKey: true }); await f.settle(); assert.equal(Object.hasOwn(f.properties.values(f.file), "sum"), true); assert.equal(Object.hasOwn(f.properties.values(f.file), "summary"), false);
  assert.equal(f.properties.values(f.file).sum, null); assert.equal(f.dom.document.activeElement, f.metadata.rendered.find(row => row.entry.key === "sum").valueEl.querySelector("[data-metadata-input]"));
}));

test("the name picker wraps arrows and Ctrl+P/N, honors Home/End, and commits the clicked original option", async () => fixture(async f => {
  f.metadata.addProperty(); const selected = () => f.popup().querySelector(".is-selected").dataset.propertyNameChoice;
  assert.equal(selected(), "summary"); f.key("ArrowUp"); assert.equal(selected(), "due");
  f.key("n", { ctrlKey: true }); assert.equal(selected(), "summary"); f.key("p", { ctrlKey: true }); assert.equal(selected(), "due");
  f.key("Home"); assert.equal(selected(), "summary"); f.key("End"); assert.equal(selected(), "due");
  const option = f.popup().querySelector('[data-property-name-choice="aliases"]');
  assert.equal(option.fire("mousedown").defaultPrevented, true); assert.equal(f.dom.document.activeElement, f.input());
  assert.equal(option.fire("click").defaultPrevented, true); await f.settle();
  const row = f.metadata.rendered.find(row => row.entry.key === "aliases"), input = row.valueEl.querySelector(".multi-select-input");
  assert.ok(input); assert.equal(f.properties.values(f.file).aliases, null); assert.equal(f.dom.document.activeElement, input);
  assert.equal(input.tagName.toLowerCase(),"div"); writeInput(input,"Friendly"); input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle(); assert.deepEqual(f.properties.values(f.file).aliases, ["Friendly"]); assert.equal(undoDepth(f.cm.state), 2);
}));

for (const [key, name] of [["Enter", "summary"], ["Tab", "sum"]]) test(`${key} commits its original name choice, focuses the value and shares Source Undo without numeric loss`, async () => fixture(async f => {
  const before = f.editor.getValue(), selection = f.cm.state.selection;
  f.metadata.addProperty(); const old = f.input(); f.type("sum"); assert.equal(f.key(key).defaultPrevented, true); await f.settle();
  assert.equal(f.draft(), null); assert.equal(f.properties.values(f.file)[name], null); assert.equal(f.state.queues, 1); assert.equal(f.writes.length, 1);
  const value = f.metadata.rendered.find(row => row.entry.key === name).valueEl.querySelector("[data-metadata-input]"); assert.equal(f.dom.document.activeElement, value);
  assert.deepEqual(f.cm.state.selection.toJSON(), selection.toJSON()); assert.equal(undoDepth(f.cm.state), 1); assert.equal(redoDepth(f.cm.state), 0);
  const result = f.editor.getValue(); for (const token of ["\uFEFF---  \r\n", "# Keep heading λ", "9007199254740993", "0.1234567890123456789", "# retain", "---\t\r\n\r\n# Body 😀\r\nKeep every body byte.\r\n"]) { assert.ok(result.includes(token), token); }
  assert.equal(/(?<!\r)\n/.test(result), false); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), before); f.metadata.render(true);
  old.value = "retired"; old.fire("keydown", { key: "Enter" }); old.fire("blur"); await f.settle(); assert.equal(f.state.queues, 1); assert.equal(f.editor.getValue(), before);
  assert.equal(redo(f.cm), true); assert.equal(f.editor.getValue(), result);
}));

test("new-header creation retains a leading BOM, CRLF and exact body bytes", async () => fixture(async f => {
  f.metadata.addProperty(); f.type("new field"); f.key("Enter", { shiftKey: true }); await f.settle();
  assert.ok(f.editor.getValue().startsWith("\uFEFF---\r\n")); assert.ok(f.editor.getValue().endsWith("---\r\n# Original 😀\r\n"));
  assert.equal(f.editor.getValue().split("\uFEFF").length, 2); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), "\uFEFF# Original 😀\r\n");
}, "\uFEFF# Original 😀\r\n"));

test("nonempty key blur commits without stealing another field's focus", async () => fixture(async f => {
  f.metadata.addProperty(); f.type("new field"); const outside = f.dom.document.createElement("input"); f.view.containerEl.append(outside); outside.focus();
  await f.settle(); assert.equal(f.properties.values(f.file)["new field"], null); assert.equal(f.dom.document.activeElement, outside); assert.equal(f.state.queues, 1);
}));

test("repeat Add during an acknowledged name commit opens exactly one fresh blank draft", async () => fixture(async f => {
  f.metadata.addProperty(); f.type("first new"); const gate = deferred(); f.beforeReload = () => gate.promise;
  f.metadata.addPropertyButtonEl.focus(); f.metadata.addPropertyButtonEl.click(); await drain();
  assert.equal(f.input().readOnly, true); assert.equal(f.state.queues, 1); assert.equal(f.properties.values(f.file)["first new"], undefined);
  gate.resolve(); await f.settle(); assert.equal(f.properties.values(f.file)["first new"], null); assert.equal(f.input().value, ""); assert.equal(f.dom.document.activeElement, f.input()); assert.equal(f.state.queues, 1);
  const blank = f.draft(); f.metadata.addProperty(); assert.equal(f.draft(), blank); assert.equal(f.state.queues, 1);
}));

test("the draft stays out of committed row actions until its source save is acknowledged", async () => fixture(async f => {
  const gate = deferred(); let saves = 0; f.beforeSave = () => ++saves === 2 ? gate.promise : undefined;
  f.metadata.addProperty(); f.type("awaiting save"); f.key("Enter", { shiftKey: true }); await drain();
  assert.equal(f.properties.values(f.file)["awaiting save"], null); assert.equal(f.writes.length, 0); f.metadata.render(true);
  assert.equal(f.metadata.rendered.some(row => row.entry.key === "awaiting save"), false); assert.ok(f.draft());
  gate.resolve(); await f.settle(); assert.equal(f.metadata.rendered.filter(row => row.entry.key === "awaiting save").length, 1); assert.equal(f.draft(), null); assert.equal(f.writes.length, 1);
}));

test("forced rerenders retain a dirty key and its cursor while another property is acknowledged", async () => fixture(async f => {
  f.metadata.addProperty(); const input = f.type("unfinished λ"); input.setSelectionRange(3, 8); const row = f.draft();
  f.metadata.render(true); assert.equal(f.input(), input); assert.equal(f.draft(), row); assert.equal(f.dom.document.activeElement, input); assert.equal(input.value, "unfinished λ"); assert.equal(input.selectionStart, 3); assert.equal(input.selectionEnd, 8);
  f.cm.dispatch({ changes: { from: f.cm.state.doc.length, insert: "Later body Ω.\r\n" } }); f.metadata.render(true);
  assert.equal(f.input(), input); assert.equal(input.value, "unfinished λ"); f.key("Enter", { shiftKey: true }); await f.settle();
  assert.match(f.error(), /changed/); assert.equal(Object.hasOwn(f.properties.values(f.file), "unfinished λ"), false); assert.equal(f.editor.getValue().endsWith("Later body Ω.\r\n"), true);
}));

test("case-insensitive collisions and invalid or empty keys cannot enqueue a source write", async () => fixture(async f => {
  f.metadata.addProperty(); f.type("STATUS"); f.key("Enter", { shiftKey: true }); await f.settle(); assert.match(f.error(), /already exists/); assert.equal(f.state.queues, 0);
  f.type("bad\u0000name"); f.key("Enter", { shiftKey: true }); await f.settle(); assert.match(f.error(), /control/); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}));

for (const [label, change] of [
  ["retired pane", f => { f.state.registered = false; }], ["replaced view", f => { f.pane.view = {}; }], ["moved pane", f => { f.pane.parent = {}; }],
  ["replaced session", f => { f.sessions.set(f.file.path, { ...f.session }); }], ["stale pane epoch", f => { f.state.epoch++; }],
  ["different vault", f => { f.app.vault.rootPath = "elsewhere"; }], ["read-only", f => { f.app.vault.readOnly = true; }], ["disabled core", f => { f.state.enabled = false; }],
  ["retired editor", f => { f.metadata.clear(); }], ["changed source", f => { f.cm.dispatch({ changes: { from: f.cm.state.doc.length, insert: "Changed source\r\n" } }); }],
]) test(`an asynchronous draft from a ${label} cannot create a property`, async () => fixture(async f => {
  f.metadata.addProperty(); const input = f.type("queued property"), gate = deferred(); f.beforeReload = () => gate.promise;
  f.key("Enter", { shiftKey: true }); await drain(); assert.equal(f.state.queues, 1); change(f); gate.resolve(); await f.settle();
  assert.equal(f.writes.length, 0); assert.equal(Object.hasOwn(parseMarkdown(f.editor.getValue()).frontmatter ?? {}, "queued property"), false);
  input.value = "retired callback"; input.fire("keydown", { key: "Enter" }); input.fire("blur"); await f.settle(); assert.equal(f.state.queues, 1);
}));

for (const [label, revoke] of [
  ["changed query", f => f.type("changed")], ["removed popup", f => f.popup().remove()],
  ["reparented popup", f => { const alien = f.dom.document.createElement("div"); f.dom.document.body.append(alien); alien.append(f.popup()); }],
]) test(`held name suggestions cannot accept after a ${label}`, async () => fixture(async f => {
  f.metadata.addProperty(); f.type("sum"); const held = f.popup().querySelector("[data-property-name-choice]"); revoke(f); held.click(); await f.settle(); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}));

test("read-only rendering locks an unfinished key and Add command keeps the dialog fallback for Source", async () => fixture(async f => {
  const dialogs = []; f.properties.editDialog = file => dialogs.push(file);
  f.properties.openAddProperty(f.file, f.view); assert.ok(f.draft()); assert.equal(dialogs.length, 0);
  f.app.vault.readOnly = true; f.metadata.render(); assert.equal(f.input().readOnly, true); assert.equal(f.metadata.addPropertyButtonEl.disabled, true); f.key("Enter"); await f.settle(); assert.equal(f.state.queues, 0);
  f.app.vault.readOnly = false; f.metadata.render(); f.key("Escape"); assert.equal(f.draft(), null);
  f.view.sourceEditing = true; f.properties.openAddProperty(f.file, f.view); assert.deepEqual(dialogs, [f.file]); assert.equal(f.draft(), null);
}));

for (const [label, change] of [
  ["retired metadata editor", f => f.metadata.clear()], ["hidden note", f => { f.view.containerEl.hidden = true; }],
  ["busy core", f => { f.app.core.busy = true; }], ["inactive metadata scope", f => { f.state.owned = false; }],
  ["retired pane", f => { f.state.registered = false; }],
]) test(`Add cannot turn a ${label} refusal into a modal fallback`, async () => fixture(async f => {
  const dialogs = []; f.properties.editDialog = file => dialogs.push(file); change(f); f.properties.openAddProperty(f.file, f.view);
  assert.deepEqual(dialogs, []); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}));

test("a reentrant render that retires the Add owner cannot create a draft or open a modal", async () => fixture(async f => {
  const dialogs = []; f.properties.editDialog = file => dialogs.push(file); const render = f.metadata.render.bind(f.metadata);
  f.metadata.render = (...args) => { render(...args); f.state.owned = false; };
  f.properties.openAddProperty(f.file, f.view); assert.equal(f.draft(), null); assert.deepEqual(dialogs, []); assert.equal(f.state.queues, 0);
}));

test("row focus keys preserve single-row selection modes and leave multiple row selections intact", async () => fixture(async f => {
  const row = f.metadata.rendered.find(row => row.entry.key === "status"), value = row.valueEl.querySelector("[data-metadata-input]"), name = row.containerEl.querySelector(".metadata-property-key-input");
  row.containerEl.focus(); row.containerEl.fire("keydown", { key: "i" }); assert.equal(f.dom.document.activeElement, value); assert.deepEqual(selectionOf(value), { from: 0, to: 0, anchor: 0, head: 0 });
  row.containerEl.focus(); row.containerEl.fire("keydown", { key: "A" }); assert.deepEqual(selectionOf(value), { from: 4, to: 4, anchor: 4, head: 4 });
  row.containerEl.focus(); row.containerEl.fire("keydown", { key: "Enter" }); assert.deepEqual(selectionOf(value), { from: 0, to: 4, anchor: 0, head: 4 });
  row.containerEl.focus(); row.containerEl.fire("keydown", { key: "h" }); assert.equal(f.dom.document.activeElement, name);
  row.containerEl.focus(); row.containerEl.fire("keydown", { key: "l" }); assert.equal(f.dom.document.activeElement, value);
  row.containerEl.focus(); row.containerEl.fire("keydown", { key: "a", ctrlKey: true }); assert.equal(f.metadata.clipboard.selectedCount, 3);
  row.containerEl.fire("keydown", { key: "Enter" }); assert.equal(f.dom.document.activeElement, row.containerEl); assert.equal(f.metadata.clipboard.selectedCount, 3);
  row.containerEl.fire("keydown", { key: "Escape" }); assert.equal(f.metadata.clipboard.selectedCount, 0); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}));

test("committed row clipboard wiring uses one guarded queue and the same Source Undo history", async () => fixture(async f => {
  const row = f.metadata.rendered.find(row => row.entry.key === "status"), data = new Map(), clipboardData = { getData: type => data.get(type) ?? "", setData: (type, value) => data.set(type, value) };
  row.containerEl.focus(); const copy = row.containerEl.fire("copy", { clipboardData }); assert.equal(copy.defaultPrevented, true); assert.equal(data.get("obsidian/properties"), '{"status":"Open"}'); assert.equal(f.state.queues, 0);
  data.set("obsidian/properties", '{"new copied key":null}'); assert.equal(row.containerEl.fire("paste", { clipboardData }).defaultPrevented, true); await f.metadata.clipboard.whenIdle(); await f.settle();
  assert.equal(f.properties.values(f.file)["new copied key"], null); assert.equal(f.state.queues, 1); assert.equal(f.writes.length, 1); assert.equal(undoDepth(f.cm.state), 1);
  row.containerEl.focus(); row.containerEl.fire("keydown", { key: "z", ctrlKey: true }); assert.equal(f.editor.getValue(), original);
  row.containerEl.fire("keydown", { key: "z", ctrlKey: true, shiftKey: true }); assert.equal(f.properties.values(f.file)["new copied key"], null);
}));

for (const [label, fields] of [["sole", "status: Open\r\n"], ["all selected", "status: Open\r\naliases: [kept]\r\n"]]) {
  const source = "\uFEFF---\r\n# Owned metadata\r\n" + fields + "---\r\n\r\n# Exact body 😀\r\n";
  test(`Cut consumes the ${label} acknowledged rows, hides the empty projection and focuses the note body`, async () => fixture(async f => {
    const rows = [...f.metadata.rendered], focused = rows.at(-1), data = new Map();
    const clipboardData = { getData: type => data.get(type) ?? "", setData: (type, value) => data.set(type, value) };
    focused.containerEl.focus(); if (rows.length > 1) { focused.containerEl.fire("keydown", { key: "a", ctrlKey: true }); assert.equal(f.metadata.clipboard.selectedCount, rows.length); }
    assert.equal(focused.containerEl.fire("cut", { clipboardData }).defaultPrevented, true);
    await f.metadata.clipboard.whenIdle(); await f.settle();
    assert.equal(f.editor.getValue(), "\uFEFF\r\n# Exact body 😀\r\n"); assert.equal(f.state.queues, 1); assert.equal(f.writes.length, 1); assert.equal(undoDepth(f.cm.state), 1);
    assert.equal(f.metadata.rendered.length, 0); assert.equal(f.metadata.contentEl.dataset.propertyCount, "0"); assert.equal(f.metadata.shouldShowInDocument, false); assert.equal(f.metadata.contentEl.hidden, true);
    assert.equal(f.metadata.clipboard.selectedCount, 0); assert.equal(rows.every(row => !row.containerEl.isConnected), true); assert.equal(f.dom.document.activeElement, f.noteBody); assert.equal(f.state.afterMetadata, 1);
    assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source); f.metadata.render(true); assert.equal(f.metadata.rendered.length, rows.length);
    data.set("obsidian/properties", '{"retired row":null}'); focused.containerEl.fire("paste", { clipboardData }); await f.settle(); assert.equal(f.state.queues, 1); assert.equal(f.editor.getValue(), source);
  }, source));
}

test("Paste refreshes a focused aliases row while preserving an unrelated explicit multiline list draft", async () => fixture(async f => {
  const aliases = f.metadata.rendered.find(row => row.entry.key === "aliases"), status = f.metadata.rendered.find(row => row.entry.key === "status");
  status.valueEl.querySelector('[data-property-edit-value="1"]').click(); const draft = status.valueEl.querySelector("[data-property-multiline-input]");
  assert.ok(draft); draft.value = "Keep unrelated\nunfinished λ"; draft.fire("input"); aliases.containerEl.focus(); assert.equal(status.hasDraft(), true);
  const clipboardData = { getData: type => type === "obsidian/properties" ? '{"aliases":["fresh"]}' : "", setData() {} };
  assert.equal(aliases.containerEl.fire("paste", { clipboardData }).defaultPrevented, true); await f.metadata.clipboard.whenIdle(); await f.settle();
  const fresh = f.metadata.rendered.find(row => row.entry.key === "aliases"); assert.notEqual(fresh, aliases); assert.equal(aliases.containerEl.isConnected, false); assert.deepEqual(fresh.entry.value, ["kept", "fresh"]);
  assert.deepEqual(f.properties.values(f.file).aliases, ["kept", "fresh"]); assert.equal(fresh.valueEl.querySelectorAll(".multi-select-pill").length, 2); assert.equal(f.dom.document.activeElement, fresh.containerEl);
  assert.equal(f.metadata.rendered.find(row => row.entry.key === "status"), status); assert.equal(status.valueEl.querySelector("[data-property-multiline-input]"), draft); assert.equal(draft.value, "Keep unrelated\nunfinished λ"); assert.equal(status.hasDraft(), true);
  assert.deepEqual(f.properties.values(f.file).status, ["Open", "First\nSecond"]); assert.equal(f.state.queues, 1); assert.equal(f.writes.length, 1); assert.equal(undoDepth(f.cm.state), 1);
}, '---\r\nstatus: [Open, "First\\nSecond"]\r\naliases: [kept]\r\n---\r\nBody\r\n'));

test("Paste consumes every actually changed selected row and restores the focused replacement", async () => fixture(async f => {
  const before = [...f.metadata.rendered], aliases = before.find(row => row.entry.key === "aliases");
  aliases.containerEl.focus(); aliases.containerEl.fire("keydown", { key: "a", ctrlKey: true }); assert.equal(f.metadata.clipboard.selectedCount, 2);
  const clipboardData = { getData: type => type === "obsidian/properties" ? '{"status":"Done","aliases":["fresh"]}' : "", setData() {} };
  aliases.containerEl.fire("paste", { clipboardData }); await f.metadata.clipboard.whenIdle(); await f.settle();
  assert.equal(before.every(row => !row.containerEl.isConnected), true); assert.equal(f.metadata.clipboard.selectedCount, 0);
  assert.equal(readInput(f.metadata.rendered.find(row => row.entry.key === "status").valueEl.querySelector("[data-metadata-input]")), "Done");
  const fresh = f.metadata.rendered.find(row => row.entry.key === "aliases"); assert.deepEqual(fresh.entry.value, ["kept", "fresh"]); assert.equal(f.dom.document.activeElement, fresh.containerEl);
  assert.equal(f.state.queues, 1); assert.equal(f.writes.length, 1); assert.equal(undoDepth(f.cm.state), 1);
}, "---\r\nstatus: Open\r\naliases: [kept]\r\n---\r\nBody\r\n"));

test("an intervening gesture after a cut dispatch prevents post-save focus restoration", async () => fixture(async f => {
  const gate = deferred(); let saves = 0; f.beforeSave = () => ++saves === 2 ? gate.promise : undefined;
  const row = f.metadata.rendered[0], clipboardData = { getData: () => "", setData() {} }; row.containerEl.focus(); row.containerEl.fire("cut", { clipboardData }); await drain();
  assert.equal(Object.keys(f.properties.values(f.file)).length, 0); assert.equal(f.writes.length, 0);
  f.noteBody.fire("pointerdown", { button: 0 }); f.noteBody.focus(); gate.resolve(); await f.metadata.clipboard.whenIdle(); await f.settle();
  assert.equal(f.metadata.rendered.length, 0); assert.equal(f.metadata.contentEl.hidden, true); assert.equal(f.dom.document.activeElement, f.noteBody); assert.equal(f.state.afterMetadata, 0);
  assert.equal(f.writes.length, 1); assert.equal(f.state.queues, 1);
}, "---\r\nstatus: Open\r\n---\r\nBody\r\n"));

test("shared Undo refreshes a clean focused aliases row before the next guarded Paste", async () => fixture(async f => {
  const source = f.editor.getValue(), selection = f.cm.state.selection.toJSON();
  const aliases = () => f.metadata.rendered.find(row => row.entry.key === "aliases");
  let copied = '{"aliases":["First"]}';
  const clipboardData = { getData: type => type === "obsidian/properties" ? copied : "", setData() {} };
  aliases().containerEl.focus(); aliases().containerEl.fire("paste", { clipboardData });
  await f.metadata.clipboard.whenIdle(); await f.settle();
  const accepted = aliases(); assert.deepEqual(accepted.entry.value, ["Second", "First"]); assert.equal(f.dom.document.activeElement, accepted.containerEl);
  assert.equal(undoDepth(f.cm.state), 1); f.editor.undo(); await f.session.save(); f.metadata.render();
  const restored = aliases(); assert.equal(f.editor.getValue(), source); assert.equal(f.disk(), source); assert.notEqual(restored, accepted); assert.equal(accepted.containerEl.isConnected, false);
  assert.deepEqual(restored.entry.value, ["Second"]); assert.equal(restored.valueEl.querySelectorAll(".multi-select-pill").length, 1); assert.equal(restored.valueEl.textContent.includes("First"), false);
  assert.equal(f.dom.document.activeElement, restored.containerEl, "shared Undo keeps row clipboard focus on the replacement row");
  copied = '{"aliases":["Third"]}'; assert.equal(restored.containerEl.fire("paste", { clipboardData }).defaultPrevented, true);
  await f.metadata.clipboard.whenIdle(); await f.settle();
  assert.deepEqual(f.properties.values(f.file).aliases, ["Second", "Third"]); assert.deepEqual(aliases().entry.value, ["Second", "Third"]);
  assert.equal(aliases().valueEl.textContent.includes("First"), false); assert.equal(f.dom.document.activeElement, aliases().containerEl);
  assert.equal(f.metadata.contentEl.querySelector("[data-property-structured-handoff-status]").textContent, "");
  assert.equal(f.state.queues, 2); assert.equal(undoDepth(f.cm.state), 1); assert.deepEqual(f.cm.state.selection.toJSON(), selection);
  assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}, "\uFEFF---\r\n# Keep aliases comment\r\naliases: [Second]\r\n---\r\n# Exact body 😀\r\n"));

test("a clean focused scalar takes the new Source value without restoring its obsolete input snapshot", async () => fixture(async f => {
  const row = f.metadata.rendered.find(row => row.entry.key === "status"), input = row.valueEl.querySelector("[data-metadata-input]");
  input.focus(); selectInput(input, 1, 3);
  const at = f.cm.state.doc.toString().indexOf("Open"); f.cm.dispatch({ changes: { from: at, to: at + 4, insert: "Done now" } }); await f.session.save(); f.metadata.render();
  const fresh = f.metadata.rendered.find(row => row.entry.key === "status"), field = fresh.valueEl.querySelector("[data-metadata-input]");
  assert.notEqual(fresh, row); assert.equal(row.containerEl.isConnected, false); assert.equal(readInput(field), "Done now"); assert.equal(f.dom.document.activeElement, field);
  assert.deepEqual(selectionOf(field), { from: 1, to: 3, anchor: 1, head: 3 }); assert.equal(f.state.queues, 0);
  field.blur(); await f.settle(); assert.equal(f.state.queues, 0); assert.equal(f.properties.values(f.file).status, "Done now");
}));

for (const [name, before, after, expected] of [
  ["amount", "9007199254740993", "9007199254740995", "9007199254740995"],
  ["enabled", "false", "true", true],
  ["aliases", "[]", "[fresh]", ["fresh"]],
]) test(`a clean focused ${name} control refreshes from Source using its exact original display baseline`, async () => fixture(async f => {
  const row = f.metadata.rendered[0], input = row.valueEl.querySelector("[data-metadata-input]"); input.focus();
  if (name === "amount") { assert.equal(input.value, String(Number(before))); }
  const at = f.cm.state.doc.toString().indexOf(before); f.cm.dispatch({ changes: { from: at, to: at + before.length, insert: after } }); await f.session.save(); f.metadata.render();
  const fresh = f.metadata.rendered[0], field = fresh.valueEl.querySelector("[data-metadata-input]"); assert.notEqual(fresh, row); assert.equal(f.dom.document.activeElement, field);
  if (name === "amount") { assert.equal(field.value, String(Number(expected))); assert.ok(f.editor.getValue().includes("amount: " + after + "\r\n")); } else if (name === "enabled") { assert.equal(field.checked, expected); }
  else { assert.deepEqual(fresh.entry.value, expected); assert.equal(field.value, ""); assert.equal(fresh.valueEl.querySelectorAll(".multi-select-pill").length, 1); }
  field.blur(); await f.settle(); assert.equal(f.state.queues, 0); assert.equal(f.writes.length, 1);
}, `---\r\n${name}: ${before}\r\n---\r\nBody\r\n`));

test("a dirty scalar retains its immutable old value and cursor when Source changes", async () => fixture(async f => {
  const row = f.metadata.rendered.find(row => row.entry.key === "status"), input = row.valueEl.querySelector("[data-metadata-input]");
  input.focus(); writeInput(input, "Unfinished λ"); selectInput(input, 2, 7); input.fire("input");
  const at = f.cm.state.doc.toString().indexOf("Open"); f.cm.dispatch({ changes: { from: at, to: at + 4, insert: "External" } }); await f.session.save(); f.metadata.render();
  assert.equal(f.metadata.rendered.find(row => row.entry.key === "status"), row); assert.equal(row.entry.value, "Open"); assert.equal(readInput(input), "Unfinished λ");
  assert.deepEqual(selectionOf(input), { from: 2, to: 7, anchor: 2, head: 7 }); assert.equal(f.dom.document.activeElement, input);
  input.blur(); await f.settle(); assert.equal(f.properties.values(f.file).status, "External"); assert.match(row.containerEl.querySelector(".metadata-property-error").textContent, /changed/i);
  assert.equal(f.state.queues, 0, "the known stale property refuses before entering the save queue"); assert.equal(f.writes.length, 1);
}));

test("an in-flight scalar save keeps its own row until acknowledgement even after its field loses focus", async () => fixture(async f => {
  const row = f.metadata.rendered.find(row => row.entry.key === "status"), input = row.valueEl.querySelector("[data-metadata-input]"), gate = deferred();
  let saves = 0; f.beforeSave = () => ++saves === 2 ? gate.promise : undefined;
  input.focus(); writeInput(input, "Accepted"); input.fire("input"); input.blur(); await drain();
  assert.equal(f.properties.values(f.file).status, "Accepted"); assert.equal(f.writes.length, 0); assert.equal(row.hasDraft(), true);
  f.metadata.render(); assert.equal(f.metadata.rendered.find(row => row.entry.key === "status"), row); assert.equal(f.dom.document.activeElement, f.dom.document.body);
  gate.resolve(); await f.settle(); const fresh = f.metadata.rendered.find(row => row.entry.key === "status");
  assert.notEqual(fresh, row); assert.equal(fresh.entry.value, "Accepted"); assert.equal(readInput(fresh.valueEl.querySelector("[data-metadata-input]")), "Accepted");
  assert.equal(f.state.queues, 1); assert.equal(f.writes.length, 1); assert.equal(undoDepth(f.cm.state), 1);
}));

test("external removal retires a clean focused last row and hides its empty inline projection", async () => fixture(async f => {
  const row = f.metadata.rendered[0]; row.containerEl.focus();
  f.cm.dispatch({ changes: { from: 0, to: f.cm.state.doc.length, insert: "# Unchanged body 😀\r\n" } }); await f.session.save(); f.metadata.render();
  assert.equal(f.metadata.rendered.length, 0); assert.equal(row.containerEl.isConnected, false); assert.equal(f.metadata.contentEl.dataset.propertyCount, "0");
  assert.equal(f.metadata.shouldShowInDocument, false); assert.equal(f.metadata.contentEl.hidden, true); assert.equal(f.dom.document.activeElement, f.noteBody); assert.equal(f.state.afterMetadata, 1);
  const clipboardData = { getData: () => '{"retired":null}', setData() {} }; row.containerEl.fire("paste", { clipboardData }); await f.settle(); assert.equal(f.state.queues, 0);
  assert.equal(f.editor.getValue(), "# Unchanged body 😀\r\n"); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), "---\r\nstatus: Open\r\n---\r\n# Unchanged body 😀\r\n");
}, "---\r\nstatus: Open\r\n---\r\n# Unchanged body 😀\r\n"));
