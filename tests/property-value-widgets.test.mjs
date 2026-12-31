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
const { PropertyValueSuggestions, propertyValueChoices } = await import("../client/property-value-suggestions.ts");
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
  app.metadataCache = { isUserIgnored: () => false, getDocument: path => documents.get(path), getDocuments: () => [...documents.values()], async refresh() { index(); } };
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

test("ordinary single-line and multiline Text share one real contenteditable surface without permanent edit chrome", async () => fixture(async f => {
  for (const name of ["status", "description"]) {
    const input = control(f, name); assert.equal(input?.tagName.toLowerCase(), "div"); assert.equal(input.getAttribute("contenteditable"), "true");
    assert.equal(input.getAttribute("role"), "textbox"); assert.equal(input.getAttribute("aria-multiline"), "true"); assert.equal(input.getAttribute("aria-label"), `Property ${name}`);
    assert.equal(input.classList.contains("metadata-input-longtext"), true); assert.equal(input.getAttribute("placeholder"), "Empty");
    assert.equal(widget(f, name).valueEl.querySelector("[data-property-edit-multiline]"), null); assert.equal(widget(f, name).valueEl.querySelector("textarea"), null);
    input.focus(); input.blur(); await f.settle();
  }
  assert.equal(readInput(control(f, "description")), "First\nSecond\n"); assert.equal(f.editor.getValue(), f.disk()); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}, "\uFEFF---\r\nstatus: 'Keep trailing  '\r\ndescription: |\r\n  First\r\n  Second\r\namount: 9007199254740993 # exact\r\n---\r\nBody 😀\r\n"));

test("Shift+Enter can add a multiline Text draft; ordinary Enter saves once and returns to its row", async () => fixture(async f => {
  const source = f.editor.getValue(), input = control(f, "status"); assert.equal(input.tagName.toLowerCase(), "div"); input.focus();
  const newline = input.fire("keydown", { key: "Enter", shiftKey: true }); assert.equal(newline.defaultPrevented, false);
  input.textContent = "Open\nSecond λ"; input.fire("input"); assert.equal(f.state.queues, 0);
  assert.equal(input.fire("keydown", { key: "Enter" }).defaultPrevented, true); await f.settle();
  assert.equal(f.properties.values(f.file).status, "Open\nSecond λ"); assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1);
  assert.equal(f.dom.document.activeElement, widget(f, "status").containerEl); assert.ok(f.editor.getValue().includes("amount: 9007199254740993 # exact integer\r\n"));
  assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}));

for (const selected of [false, true]) {
  test(`ordinary Text Shift+Enter closes an actually open ${selected ? "selected" : "unselected"} completion and leaves multiline editing unclaimed`, async () => fixture(async f => {
    f.addNote("Known.md", "---\r\nstatus: Original completion\r\n---\r\nKnown value.\r\n");
    const input = control(f, "status"), row = widget(f, "status"), state = f.cm.state;
    input.focus(); writeInput(input, "Original"); input.fire("input"); selectInput(input, 4);
    const list = row.valueEl.querySelector("[data-property-value-suggestions]");
    assert.equal(list.hidden, false); assert.equal(input.getAttribute("aria-expanded"), "true");
    assert.equal(list.children[0].dataset.propertyValueChoice, "Original completion");
    if (selected) {
      assert.equal(input.fire("keydown", { key: "ArrowDown" }).defaultPrevented, true);
      assert.equal(list.children[0].getAttribute("aria-selected"), "true");
    }
    const newline = input.fire("keydown", { key: "Enter", shiftKey: true });
    assert.equal(newline.defaultPrevented, false, "the actual completion controller must leave the native newline default unclaimed");
    assert.equal(newline.stopped, false); assert.equal(list.hidden, true); assert.equal(input.getAttribute("aria-expanded"), "false");
    assert.ok(f.dom.document.activeElement === input, "closing a completion retains this Text control's focus");
    assert.equal(readInput(input), "Original"); assert.deepEqual(selectionOf(input), { from: 4, to: 4, anchor: 4, head: 4 });
    await f.settle(); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.ok(f.cm.state === state); assert.equal(f.editor.getValue(), original); assert.equal(undoDepth(f.cm.state), 0);
    // Model the browser's unclaimed editing default with real text/BR nodes.
    const tail = f.dom.document.createTextNode("inal");
    input.replaceChildren(f.dom.document.createTextNode("Orig"), f.dom.document.createElement("br"), tail);
    f.dom.document.getSelection().setBaseAndExtent(tail, 0, tail, 0); input.fire("input");
    assert.equal(readInput(input), "Orig\ninal"); assert.equal(selectionOf(input).from, 5);
    assert.ok(f.dom.document.activeElement === input); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.ok(f.cm.state === state);
  }));
}

test("composing Shift+Enter cannot close or accept an open ordinary Text completion", async () => fixture(async f => {
  f.addNote("Known.md", "---\r\nstatus: Original completion\r\n---\r\nKnown value.\r\n");
  const input = control(f, "status"), state = f.cm.state; input.focus(); writeInput(input, "Original"); input.fire("input");
  const list = widget(f, "status").valueEl.querySelector("[data-property-value-suggestions]"); assert.equal(list.hidden, false);
  const key = input.fire("keydown", { key: "Enter", shiftKey: true, isComposing: true });
  assert.equal(key.defaultPrevented, false); assert.equal(key.stopped, false); assert.equal(list.hidden, false); assert.ok(f.dom.document.activeElement === input);
  input.fire("compositionstart"); assert.equal(list.hidden, true); input.fire("keydown", { key: "Enter", shiftKey: true });
  await f.settle(); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.ok(f.cm.state === state); assert.equal(readInput(input), "Original");
}));

for (const literal of [false, true]) {
  test(`legacy native-input Shift+Enter retains ${literal ? "literal" : "selected-completion"} acceptance`, async () => fixture(async f => {
    f.addNote("Known.md", "---\r\nstatus: Original completion\r\n---\r\nKnown value.\r\n");
    const input = f.dom.document.createElement("input"), container = f.dom.document.createElement("div"), accepted = [];
    container.append(input); f.dom.document.body.append(container); let literals = 0;
    const controller = new PropertyValueSuggestions({ input, container, current: () => true,
      choices: query => propertyValueChoices(f.app, f.file, "status", "text", [], query),
      accept: async choice => { accepted.push(choice.value); return true; }, literal: literal ? () => { literals++; } : undefined,
      error: message => assert.fail(message) });
    try {
      input.focus(); input.value = "Original"; input.fire("input"); assert.equal(controller.isOpen, true);
      input.fire("keydown", { key: "ArrowDown" });
      const key = input.fire("keydown", { key: "Enter", shiftKey: true }); await f.settle();
      assert.equal(key.defaultPrevented, true); assert.equal(key.stopped, true); assert.equal(controller.isOpen, false);
      assert.equal(literals, Number(literal)); assert.deepEqual(accepted, literal ? [] : ["Original completion"]);
      assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(f.editor.getValue(), original);
    } finally { controller.dispose(); }
  }));
}

test("Escape discards a dirty ordinary Text draft and restores row focus without a source write", async () => fixture(async f => {
  const input = control(f, "status"), row = widget(f, "status"); assert.equal(input.tagName.toLowerCase(), "div"); input.focus(); input.textContent = "Discard\nthis"; input.fire("input");
  input.fire("keydown", { key: "Escape" }); await f.settle(); assert.equal(control(f, "status").textContent, "Open"); assert.ok(f.dom.document.activeElement === row.containerEl);
  assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(f.editor.getValue(), original);
}));

for (const [name, type, value] of [["amount", "number", "31"], ["due", "date", "2026-11-29"], ["created", "datetime-local", "2026-11-29T12:34:56"]]) {
  test(`${name} uses its native ${type} control; deliberate clear saves null in one guarded Undo`, async () => fixture(async f => {
    const input = control(f, name), source = f.editor.getValue(); assert.equal(input.type, type);
    for (const className of name === "amount" ? ["metadata-input", "metadata-input-number"] : ["metadata-input", "metadata-input-text", name === "due" ? "mod-date" : "mod-datetime"]) { assert.equal(input.classList.contains(className), true, `the real native control owns ${className}`); }
    input.focus(); input.value = ""; input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
    assert.equal(f.properties.values(f.file)[name], null); assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1); assert.ok(f.dom.document.activeElement === widget(f, name).containerEl);
    assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
  }, `---\r\n${name}: ${value}\r\n---\r\nBody\r\n`));
}

test("clearing an ordinary Text value writes null rather than an empty string", async () => fixture(async f => {
  const input = control(f, "status"); assert.equal(input.tagName.toLowerCase(), "div"); input.focus(); input.textContent = ""; input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.equal(f.properties.values(f.file).status, null); assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), original);
}));

test("a null checkbox is indeterminate; Enter and Escape only return row focus", async () => fixture(async f => {
  f.assigned.set("done", "checkbox"); f.metadata.render(true); const input = control(f, "done"), row = widget(f, "done");
  assert.equal(input.type, "checkbox"); assert.equal(input.checked, false); assert.equal(input.dataset.indeterminate, "true");
  for (const key of ["Enter", "Escape"]) { input.focus(); assert.equal(input.fire("keydown", { key }).defaultPrevented, true); assert.ok(f.dom.document.activeElement === row.containerEl); }
  assert.equal(f.state.queues, 0); input.focus(); input.checked = true; input.fire("change"); await f.settle();
  assert.equal(f.properties.values(f.file).done, true); assert.equal(control(f, "done").dataset.indeterminate, "false"); assert.equal(f.state.queues, 1);
}, "---\r\ndone: null\r\n---\r\nBody\r\n"));

test("a dirty focused contenteditable keeps its old baseline and refuses a newer Source value", async () => fixture(async f => {
  const row = widget(f, "status"), input = control(f, "status"); assert.equal(input.tagName.toLowerCase(), "div"); input.focus(); input.textContent = "Unfinished\nλ"; input.fire("input");
  const at = f.cm.state.doc.toString().indexOf("Open"); f.cm.dispatch({ changes: { from: at, to: at + 4, insert: "External" } }); await f.session.save(); f.metadata.render();
  assert.equal(widget(f, "status"), row); assert.equal(input.textContent, "Unfinished\nλ"); assert.equal(row.entry.value, "Open");
  input.fire("keydown", { key: "Enter" }); await f.settle(); assert.equal(f.properties.values(f.file).status, "External"); assert.match(row.containerEl.querySelector(".metadata-property-error").textContent, /changed/i);
  f.metadata.render(); assert.ok(widget(f, "status") === row, "ordinary refresh retains the refused dirty Text and its immutable baseline"); assert.ok(control(f, "status") === input); assert.equal(readInput(input), "Unfinished\nλ");
  assert.equal(f.state.queues, 0, "the known stale Source refuses before entering the save queue"); assert.equal(f.writes.length, 1);
}));

test("read-only Text is an actual noneditable textbox and forced key/blur events never write", async () => fixture(async f => {
  f.app.vault.readOnly = true; f.metadata.render(true); const input = control(f, "status"); assert.equal(input?.tagName.toLowerCase(), "div");
  assert.equal(input.getAttribute("contenteditable"), "false"); assert.equal(input.getAttribute("aria-readonly"), "true"); input.textContent = "Forced"; input.focus(); input.fire("input"); input.fire("keydown", { key: "Enter" }); input.blur(); await f.settle();
  assert.equal(input.fire("contextmenu").defaultPrevented, false, "read-only text retains its ordinary text context menu");
  assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(f.editor.getValue(), original);
}));

test("native paragraph/BR normalization preserves a backwards middle selection and inline spans", async () => fixture(async f => {
  const input = control(f, "status"); input.focus(); const document = f.dom.document;
  const first = document.createTextNode("ab"), block = document.createElement("div"), middle = document.createTextNode("cd"), last = document.createTextNode("ef"), inline = document.createElement("span");
  block.append(middle, document.createElement("br"), last); inline.textContent = "gh"; input.replaceChildren(first, block, inline);
  document.getSelection().setBaseAndExtent(last, 2, middle, 1); input.fire("input");
  assert.equal(readInput(input), "ab\ncd\nefgh"); assert.equal(input.childNodes.length, 1); assert.deepEqual(selectionOf(input), { from: 4, to: 8, anchor: 8, head: 4 }); assert.equal(f.state.queues, 0);
}));

test("middle Shift+Enter and bounded plain-text paste retain the insertion point for subsequent typing", async () => fixture(async f => {
  const input = control(f, "status"), document = f.dom.document; input.focus(); writeInput(input, "abcd"); selectInput(input, 2);
  assert.equal(input.fire("keydown", { key: "Enter", shiftKey: true }).defaultPrevented, false);
  const tail = document.createTextNode("cd"); input.replaceChildren(document.createTextNode("ab"), document.createElement("br"), tail); document.getSelection().setBaseAndExtent(tail, 0, tail, 0); input.fire("input");
  assert.equal(readInput(input), "ab\ncd"); assert.equal(selectionOf(input).from, 3);
  const paste = text => input.fire("paste", { clipboardData: { getData: type => type === "text/plain" ? text : "" } });
  assert.equal(paste("Ω\r\n").defaultPrevented, true); assert.equal(readInput(input), "ab\nΩ\ncd"); assert.equal(selectionOf(input).from, 5);
  paste("Z"); assert.equal(readInput(input), "ab\nΩ\nZcd"); assert.equal(selectionOf(input).from, 6);
  input.fire("keydown", { key: "Enter" }); await f.settle(); assert.equal(f.properties.values(f.file).status, "ab\nΩ\nZcd"); assert.equal(undoDepth(f.cm.state), 1);
  assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), original);
}));

for (const breaks of [1, 2, 3]) {
  test(`${breaks} native end line break${breaks === 1 ? "" : "s"} omit only the final browser filler and keep the editing DOM intact`, async () => fixture(async f => {
    const input = control(f, "status"), document = f.dom.document, source = f.editor.getValue(), sourceSelection = f.cm.state.selection.toJSON();
    input.focus(); writeInput(input, "Original"); input.fire("input");
    const originalText = document.createTextNode("Original"), lines = Array.from({ length: breaks + 1 }, () => document.createTextNode("\n"));
    input.replaceChildren(originalText, ...lines); document.getSelection().setBaseAndExtent(lines.at(-1), 0, lines.at(-1), 0);
    input.fire("input", { isTrusted: true, inputType: "insertLineBreak" });
    assert.equal(readInput(input), "Original" + "\n".repeat(breaks), "the final browser filler is not an authored line break");
    assert.ok(input.firstChild === originalText, "normal input must retain the browser-owned edit nodes for native draft Undo");
    assert.ok(lines.every(line => line.parentElement === input)); assert.equal(selectionOf(input).from, 8 + breaks);
    assert.equal(f.editor.getValue(), source); assert.equal(f.state.queues, 0); assert.equal(undoDepth(f.cm.state), 0);
    const tail = lines.at(-1); tail.textContent = "Line two λ"; document.getSelection().setBaseAndExtent(tail, tail.textContent.length, tail, tail.textContent.length);
    input.fire("input", { isTrusted: true, inputType: "insertText" });
    assert.equal(readInput(input), "Original" + "\n".repeat(breaks) + "Line two λ");
    input.fire("keydown", { key: "Enter" }); await f.settle();
    assert.equal(f.properties.values(f.file).status, "Original" + "\n".repeat(breaks) + "Line two λ");
    assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1); assert.deepEqual(f.cm.state.selection.toJSON(), sourceSelection);
    assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
  }));
}

test("authored trailing and repeated text-node newlines remain exact on no-op and deliberate Enter save", async () => fixture(async f => {
  const source = f.editor.getValue(), input = control(f, "status"); input.focus(); assert.equal(readInput(input), "Original\n\n"); input.blur(); await f.settle();
  assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(f.editor.getValue(), source);
  input.focus(); writeInput(input, "Changed\n\n\n"); input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.equal(f.properties.values(f.file).status, "Changed\n\n\n"); assert.equal(undoDepth(f.cm.state), 1); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}, "\uFEFF---\r\nstatus: |+\r\n  Original\r\n\r\n---\r\nBody 😀\r\n"));

test("composition leaves native text DOM and selection intact and pending saves lock contenteditable", async () => fixture(async f => {
  const input = control(f, "status"), document = f.dom.document; input.focus(); input.fire("compositionstart");
  const span = document.createElement("span"); span.textContent = "Composed"; input.replaceChildren(span); document.getSelection().setBaseAndExtent(span.firstChild, 3, span.firstChild, 3);
  input.fire("input", { isComposing: true }); input.fire("keydown", { key: "Enter", isComposing: true }); assert.equal(input.firstChild, span); assert.equal(selectionOf(input).from, 3); assert.equal(f.state.queues, 0);
  input.fire("compositionend"); input.fire("input"); const gate = deferred(); let saves = 0; f.beforeSave = () => ++saves === 2 ? gate.promise : undefined;
  input.fire("keydown", { key: "Enter" }); await drain();
  try { assert.equal(input.getAttribute("contenteditable"), "false"); assert.equal(input.getAttribute("aria-readonly"), "true"); assert.equal(input.fire("keydown", { key: "Escape" }).defaultPrevented, false); assert.equal(readInput(input), "Composed"); }
  finally { gate.resolve(); }
  await f.settle(); assert.equal(f.properties.values(f.file).status, "Composed"); assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1);
}));

for (const trailing of [1, 2]) {
  test(`authored ${trailing} trailing LF${trailing === 1 ? "" : "s"} keep their identity when a native end break edits before the owned filler`, async () => fixture(async f => {
    const input = control(f, "status"), document = f.dom.document, authored = "Original" + "\n".repeat(trailing), source = f.editor.getValue();
    input.focus(); assert.equal(readInput(input), authored); assert.equal(input.childNodes.length, 2);
    const initial = input.firstChild, filler = input.childNodes[1]; assert.equal(initial.textContent, authored); assert.equal(filler.textContent, "\n");
    selectInput(input, authored.length); assert.equal(document.getSelection().anchorNode, initial); assert.equal(document.getSelection().anchorOffset, authored.length);
    const added = document.createTextNode("\n"); input.insertBefore(added, filler); document.getSelection().setBaseAndExtent(filler, 0, filler, 0); input.fire("input", { isTrusted: true, inputType: "insertLineBreak" });
    assert.equal(readInput(input), authored + "\n"); assert.ok(initial === input.firstChild); assert.equal(selectionOf(input).from, authored.length + 1);
    filler.textContent = "After"; document.getSelection().setBaseAndExtent(filler, 5, filler, 5); input.fire("input", { isTrusted: true, inputType: "insertText" });
    assert.equal(readInput(input), authored + "\nAfter");
    // Native Undo/Redo restores these same browser-owned nodes. Reading and
    // selection must follow their restored content without another DOM write.
    filler.textContent = "\n"; added.remove(); document.getSelection().setBaseAndExtent(initial, authored.length, initial, authored.length); input.fire("input", { isTrusted: true, inputType: "historyUndo" });
    assert.equal(readInput(input), authored); assert.ok(input.firstChild === initial); assert.ok(input.childNodes[1] === filler);
    input.insertBefore(added, filler); filler.textContent = "After"; document.getSelection().setBaseAndExtent(filler, 5, filler, 5); input.fire("input", { isTrusted: true, inputType: "historyRedo" });
    assert.equal(readInput(input), authored + "\nAfter"); assert.equal(f.editor.getValue(), source); assert.equal(undoDepth(f.cm.state), 0); assert.deepEqual(f.writes, []);
    input.fire("keydown", { key: "Enter" }); await f.settle(); assert.equal(f.properties.values(f.file).status, authored + "\nAfter");
    assert.equal(undoDepth(f.cm.state), 1); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
  }, "\uFEFF---\r\nstatus: |+\r\n  Original\r\n" + "\r\n".repeat(trailing - 1) + "---\r\nBody 😀\r\n"));
}

test("a native BR end filler is excluded by identity while middle/backwards ranges stay logical", async () => fixture(async f => {
  const input = control(f, "status"), document = f.dom.document; input.focus();
  const first = document.createTextNode("ab"), middle = document.createTextNode("cd"), line = document.createElement("br"), end = document.createElement("br");
  input.replaceChildren(first, line, middle, document.createElement("br"), end); document.getSelection().setBaseAndExtent(input, 4, input, 4); input.fire("input", { isTrusted: true, inputType: "insertLineBreak" });
  assert.equal(readInput(input), "ab\ncd\n"); assert.equal(selectionOf(input).from, 6); assert.ok(first === input.firstChild);
  selectInput(input, 1, 5, true); assert.deepEqual(selectionOf(input), { from: 1, to: 5, anchor: 5, head: 1 });
  assert.equal(document.getSelection().anchorNode, middle); assert.equal(document.getSelection().anchorOffset, 2);
  assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}));

test("native badInput is refused while a deliberate edited empty authored date becomes null", async () => fixture(async f => {
  f.assigned.set("due", "date"); f.metadata.render(true); const input = control(f, "due"); input.focus(); input.blur(); await f.settle(); assert.equal(f.state.queues, 0);
  input.focus(); input.value = ""; input.validity = { badInput: true }; input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle(); assert.equal(f.state.queues, 0); assert.equal(f.properties.values(f.file).due, "");
  input.validity = { badInput: false }; input.focus(); input.value = "2026-11-29"; input.fire("input"); input.value = ""; input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.equal(f.properties.values(f.file).due, null); assert.equal(f.state.queues, 1); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), '---\r\ndue: "" # exact empty\r\n---\r\nBody\r\n');
}, '---\r\ndue: "" # exact empty\r\n---\r\nBody\r\n'));

test("recognized HTTPS display uses edit flair and the same underlying multiline Text editor", async () => fixture(async f => {
  const row = widget(f, "site"), link = row.valueEl.querySelector("[data-property-text-link]"), flair = row.valueEl.querySelector("[data-property-text-edit]");
  assert.ok(link); assert.ok(flair); assert.equal(control(f, "site"), null); assert.equal(link.querySelector("a").textContent, "https://example.test/path"); assert.equal(flair.getAttribute("aria-label"), "Edit property site");
  flair.fire("click"); const input = control(f, "site"); assert.ok(input); assert.equal(readInput(input), "https://example.test/path"); assert.ok(f.dom.document.activeElement === input);
  writeInput(input, "Discarded"); input.fire("input"); input.fire("keydown", { key: "Escape" }); await f.settle(); assert.ok(row.valueEl.querySelector("[data-property-text-link]")); assert.ok(f.dom.document.activeElement === row.containerEl); assert.deepEqual(f.writes, []);
}, "---\r\nsite: https://example.test/path\r\n---\r\nBody\r\n"));

test("a recognized external link uses the existing opener without entering edit mode or writing Source", async () => fixture(async f => {
  const opened = []; f.app.workspace.app = f.app; f.app.core.getEnabledPluginById = () => null; f.dom.window.open = (...args) => { opened.push(args); };
  const row = widget(f, "site"), link = row.valueEl.querySelector("[data-property-text-link]"), anchor = link.querySelector("a");
  assert.equal(anchor.fire("click").defaultPrevented, true); await f.settle(); assert.deepEqual(opened, [["https://example.test/path", "_blank", "noopener,noreferrer"]]);
  assert.equal(control(f, "site"), null); assert.equal(row.valueEl.querySelector("[data-property-text-link]"), link); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
  row.containerEl.remove(); anchor.fire("click"); await f.settle(); assert.equal(opened.length, 1);
}, "---\r\nsite: https://example.test/path\r\n---\r\nBody\r\n"));

test("every ordinary native widget is disabled in read-only and a stale link flair cannot reveal editing", async () => fixture(async f => {
  const oldFlair = widget(f, "site").valueEl.querySelector("[data-property-text-edit]");
  f.app.vault.readOnly = true; f.metadata.render(true);
  for (const name of ["amount", "due", "created", "done"]) {
    const input = control(f, name); assert.equal(input.disabled, true); input.value = ""; input.checked = true; input.fire("input"); input.fire("change"); input.fire("keydown", { key: "Enter" }); input.blur();
  }
  const row = widget(f, "site"), flair = row.valueEl.querySelector("[data-property-text-edit]"); assert.equal(flair.getAttribute("aria-disabled"), "true");
  flair.fire("click"); oldFlair.fire("click"); await f.settle(); assert.equal(control(f, "site"), null); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}, "---\r\nsite: https://example.test/path\r\namount: 31\r\ndue: 2026-11-29\r\ncreated: 2026-11-29T12:34:56\r\ndone: false\r\n---\r\nBody\r\n"));

test("chosen-day Date action follows plugin enablement and validates the actual current input", async () => fixture(async f => {
  let enabled = false; const opened = []; f.app.core.isEnabled = id => id === "daily-notes" ? enabled : f.state.enabled;
  f.app.core.notes = { dailyNotePath: date => date === "2026-11-29" ? "Daily/2026-11-29.md" : null, async openDailyDate(date, mode, current) { assert.equal(current(), true); opened.push({ date, mode }); } };
  f.metadata.render(true); assert.equal(widget(f, "due").valueEl.querySelector("[data-property-daily-note]"), null);
  enabled = true; f.metadata.render(); let action = widget(f, "due").valueEl.querySelector("[data-property-daily-note]"); assert.ok(action); assert.equal(action.hidden, false); assert.equal(action.getAttribute("aria-label"), "Open daily note for 2026-11-29");
  action.fire("click"); await f.settle(); assert.deepEqual(opened, [{ date: "2026-11-29", mode: false }]); assert.equal(f.state.queues, 0);
  const old = action; enabled = false; f.metadata.render(); assert.equal(widget(f, "due").valueEl.querySelector("[data-property-daily-note]"), null); old.fire("click"); await f.settle(); assert.equal(opened.length, 1);
  enabled = true; f.metadata.render(); action = widget(f, "due").valueEl.querySelector("[data-property-daily-note]"); const input = control(f, "due"); input.value = "bad"; input.fire("input"); assert.equal(action.hidden, true); action.fire("click"); await f.settle(); assert.equal(opened.length, 1); assert.deepEqual(f.writes, []);
}, "---\r\ndue: 2026-11-29\r\n---\r\nBody\r\n"));

test("a reused clean Text row starts a fresh exact draft after an earlier unrelated dirty body edit", async () => fixture(async f => {
  const row = widget(f, "status"), input = control(f, "status"), extra = "Earlier body edit Ω.\r\n";
  f.cm.dispatch({ changes: { from: f.cm.state.doc.length, insert: extra } }); const dirty = f.editor.getValue(), selection = f.cm.state.selection.toJSON();
  f.metadata.render(); assert.equal(widget(f, "status"), row); assert.equal(control(f, "status"), input); assert.equal(f.writes.length, 0); assert.equal(undoDepth(f.cm.state), 1);
  input.focus(); writeInput(input, "Open\nFresh text λ"); input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.equal(f.properties.values(f.file).status, "Open\nFresh text λ"); assert.ok(f.editor.getValue().endsWith(extra)); assert.ok(f.editor.getValue().includes("9007199254740993 # exact integer"));
  assert.equal(f.state.queues, 1); assert.equal(f.writes.length, 2); assert.equal(undoDepth(f.cm.state), 2); assert.deepEqual(f.cm.state.selection.toJSON(), selection);
  assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), dirty); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), original);
}));

test("first beforeinput can start a fresh draft in an already focused clean Text control", async () => fixture(async f => {
  const row = widget(f, "status"), input = control(f, "status"); input.focus();
  f.cm.dispatch({ changes: { from: f.cm.state.doc.length, insert: "Unrelated body update.\r\n" } }); const dirty = f.editor.getValue(); f.metadata.render(); assert.equal(widget(f, "status"), row);
  input.fire("beforeinput", { inputType: "insertText" }); writeInput(input, "Open\nAfter the body update"); input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.equal(f.properties.values(f.file).status, "Open\nAfter the body update"); assert.equal(f.state.queues, 1); assert.equal(f.writes.length, 2); assert.equal(undoDepth(f.cm.state), 2);
  assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), dirty); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), original);
}));

test("refocusing and beforeinput never rebase an already dirty Text draft onto newer source", async () => fixture(async f => {
  const row = widget(f, "status"), input = control(f, "status"); input.focus(); writeInput(input, "Held\ndraft"); input.fire("input");
  f.cm.dispatch({ changes: { from: f.cm.state.doc.length, insert: "Newer dirty body Ω.\r\n" } }); const newer = f.editor.getValue(); f.metadata.render(); assert.equal(widget(f, "status"), row);
  input.blur(); input.focus(); input.fire("beforeinput", { inputType: "insertText" }); writeInput(input, "Held\ndraft again"); input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.equal(f.editor.getValue(), newer); assert.equal(f.properties.values(f.file).status, "Open"); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.match(row.containerEl.querySelector(".metadata-property-error").textContent, /changed/i);
}));

test("a clean Text control cannot refresh its authoring authority after its pane parent changes", async () => fixture(async f => {
  const row = widget(f, "status"), input = control(f, "status"); input.focus(); f.pane.parent = {};
  input.fire("beforeinput", { inputType: "insertText" }); writeInput(input, "New\nwrong owner"); input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.equal(f.editor.getValue(), original); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.match(row.containerEl.querySelector(".metadata-property-error").textContent, /changed/i);
}));

test("unsafe native decimal Enter retains its editable dirty field and Escape restores31 and row focus", async () => fixture(async f => {
  const input = control(f, "amount"), row = widget(f, "amount"), source = f.editor.getValue(); input.focus(); input.value = "9007199254740993"; input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.ok(f.dom.document.activeElement === input); assert.equal(input.readOnly, false); assert.equal(row.hasDraft(), true); assert.ok(row.containerEl.querySelector(".metadata-property-error").textContent);
  assert.equal(f.editor.getValue(), source); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.cm.state), 0);
  input.fire("keydown", { key: "Escape" }); await f.settle(); assert.equal(input.value, "31"); assert.equal(row.containerEl.querySelector(".metadata-property-error").textContent, ""); assert.ok(f.dom.document.activeElement === row.containerEl); assert.equal(row.hasDraft(), false); assert.equal(f.editor.getValue(), source);
}, "---\r\namount: 31 # exact original\r\n---\r\nBody\r\n"));

test("native badInput Enter keeps focus for Escape instead of treating a refused empty value as clean", async () => fixture(async f => {
  const input = control(f, "due"), row = widget(f, "due"), source = f.editor.getValue(); input.focus(); input.value = ""; input.validity = { badInput: true }; input.fire("input"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.ok(f.dom.document.activeElement === input); assert.equal(input.readOnly, false); assert.equal(row.hasDraft(), true); assert.match(row.containerEl.querySelector(".metadata-property-error").textContent, /valid/i);
  assert.equal(f.editor.getValue(), source); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.cm.state), 0);
  input.fire("keydown", { key: "Escape" }); await f.settle(); assert.equal(input.value, "2026-11-29"); assert.equal(row.containerEl.querySelector(".metadata-property-error").textContent, ""); assert.ok(f.dom.document.activeElement === row.containerEl); assert.equal(row.hasDraft(), false);
}, "---\r\ndue: 2026-11-29\r\n---\r\nBody\r\n"));

test("badInput on an initially null native Number is refused before the unchanged-empty fast path", async () => fixture(async f => {
  f.assigned.set("amount", "number"); f.metadata.render(true); const input = control(f, "amount"), row = widget(f, "amount"); assert.equal(input.value, "");
  input.focus(); input.validity = { badInput: true }; input.fire("input"); assert.equal(row.hasDraft(), true, "partial native input is dirty before Enter"); input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.ok(f.dom.document.activeElement === input); assert.equal(row.hasDraft(), true); assert.match(row.containerEl.querySelector(".metadata-property-error").textContent, /valid/i); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.cm.state), 0);
  input.fire("keydown", { key: "Escape" }); await f.settle(); assert.equal(input.value, ""); assert.equal(row.containerEl.querySelector(".metadata-property-error").textContent, ""); assert.ok(f.dom.document.activeElement === row.containerEl); assert.equal(row.hasDraft(), false); assert.equal(f.properties.values(f.file).amount, null);
}, "---\r\namount: null\r\n---\r\nBody\r\n"));

test("an unrelated metadata refresh retains a focused initially-null Date with native badInput before Enter", async () => fixture(async f => {
  let daily = false; f.app.core.isEnabled = id => id === "daily-notes" ? daily : f.state.enabled;
  f.app.core.notes = { dailyNotePath: () => null, async openDailyDate() { throw Error("No date is available"); } }; f.assigned.set("due", "date"); f.metadata.render(true);
  const input = control(f, "due"), row = widget(f, "due"), source = f.editor.getValue(); input.focus(); input.validity = { badInput: true }; input.fire("input");
  assert.equal(input.value, ""); assert.equal(row.hasDraft(), true); daily = true; f.metadata.render();
  assert.ok(widget(f, "due") === row, "the real renderer preserves the dirty partial control despite its stale unrelated affordance"); assert.ok(control(f, "due") === input); assert.ok(f.dom.document.activeElement === input);
  input.fire("keydown", { key: "Escape" }); f.metadata.render(); await f.settle(); assert.equal(widget(f, "due").hasDraft(), false); assert.equal(control(f, "due").value, ""); assert.equal(widget(f, "due").containerEl.querySelector(".metadata-property-error").textContent, "");
  assert.equal(f.editor.getValue(), source); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.cm.state), 0);
}, "---\r\ndue: null\r\n---\r\nBody\r\n"));

test("a native value queue repeats its captured pane guard after the real session reload", async () => fixture(async f => {
  const input = control(f, "amount"), gate = deferred(), source = f.editor.getValue(); f.beforeReload = () => gate.promise;
  input.focus(); input.value = "32"; input.fire("input"); input.fire("keydown", { key: "Enter" }); await drain();
  f.pane.parent = {}; gate.resolve(); await f.settle();
  assert.equal(f.editor.getValue(), source); assert.equal(f.properties.values(f.file).amount, 31); assert.deepEqual(f.writes, []); assert.equal(undoDepth(f.cm.state), 0); assert.match(widget(f, "amount").containerEl.querySelector(".metadata-property-error").textContent, /changed|inactive/i);
}, "---\r\namount: 31\r\n---\r\nBody\r\n"));

test("acknowledged native Enter does not steal focus after an intervening gesture", async () => fixture(async f => {
  const input = control(f, "amount"), gate = deferred(), source = f.editor.getValue(); let saves = 0; f.beforeSave = () => ++saves === 2 ? gate.promise : undefined;
  input.focus(); input.value = "32"; input.fire("input"); input.fire("keydown", { key: "Enter" }); await drain();
  f.noteBody.fire("pointerdown", { button: 0 }); f.noteBody.focus(); gate.resolve(); await f.settle();
  assert.equal(f.properties.values(f.file).amount, 32); assert.equal(f.dom.document.activeElement, f.noteBody); assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1); assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}, "---\r\namount: 31\r\n---\r\nBody\r\n"));

test("a refused Properties-pane Text Enter retains its field and Escape shows the acknowledged external value without a write", async () => fixture(async f => {
  const input = control(f, "status"), row = widget(f, "status"), sourceState = f.cm.state; input.focus(); writeInput(input, "Retained draft"); input.fire("input");
  const newer = original.replace("status: Open", "status: External title"); f.external(newer); await f.app.metadataCache.refresh(); f.metadata.render();
  const acknowledged = f.documents.get(f.file.path); assert.ok(widget(f, "status") === row); assert.equal(readInput(input), "Retained draft");
  input.fire("keydown", { key: "Enter" }); await f.settle();
  assert.ok(f.dom.document.activeElement === input, "refused Enter leaves Escape with the real Text draft"); assert.equal(input.getAttribute("contenteditable"), "true");
  assert.equal(row.hasDraft(), true); assert.match(row.containerEl.querySelector(".metadata-property-error").textContent, /changed/i);
  input.fire("keydown", { key: "Escape" }); await f.settle();
  const fresh = widget(f, "status"); assert.ok(fresh !== row); assert.equal(readInput(control(f, "status")), "External title"); assert.ok(f.dom.document.activeElement === fresh.containerEl);
  assert.equal(fresh.hasDraft(), false); assert.equal(fresh.containerEl.querySelector(".metadata-property-error").textContent, "");
  assert.equal(f.disk(), newer); assert.ok(f.documents.get(f.file.path) === acknowledged); assert.ok(f.cm.state === sourceState); assert.equal(undoDepth(f.cm.state), 0); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}, original, true));

test("Escape consumes a dirty Text row and presents the current acknowledged type instead of its old baseline", async () => fixture(async f => {
  const input = control(f, "status"), old = widget(f, "status"), sourceState = f.cm.state; input.focus(); writeInput(input, "Discard this draft"); input.fire("input");
  const newer = original.replace("status: Open", "status: 31"); f.external(newer); await f.app.metadataCache.refresh(); f.metadata.render();
  assert.ok(widget(f, "status") === old); input.fire("keydown", { key: "Escape" }); await f.settle();
  const row = widget(f, "status"), current = control(f, "status"); assert.ok(row !== old); assert.equal(row.valueEl.dataset.propertyType, "number"); assert.equal(current.type, "number"); assert.equal(current.value, "31");
  assert.ok(f.dom.document.activeElement === row.containerEl); assert.equal(row.hasDraft(), false); assert.equal(f.disk(), newer); assert.ok(f.cm.state === sourceState); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}, original, true));

test("acknowledged Text Enter does not steal focus after a later gesture", async () => fixture(async f => {
  const input = control(f, "status"), source = f.editor.getValue(), gate = deferred(); let saves = 0; f.beforeSave = () => ++saves === 2 ? gate.promise : undefined;
  input.focus(); writeInput(input, "Accepted Text λ"); input.fire("input"); input.fire("keydown", { key: "Enter" }); await drain();
  assert.equal(input.getAttribute("contenteditable"), "false"); f.noteBody.fire("pointerdown", { button: 0 }); f.noteBody.focus(); gate.resolve(); await f.settle();
  assert.equal(f.properties.values(f.file).status, "Accepted Text λ"); assert.ok(f.dom.document.activeElement === f.noteBody); assert.equal(f.state.queues, 1); assert.equal(undoDepth(f.cm.state), 1);
  assert.equal(undo(f.cm), true); assert.equal(f.editor.getValue(), source);
}));

test("a queued Text refusal cannot refocus its field after its owner and focus changed", async () => fixture(async f => {
  const input = control(f, "status"), sourceState = f.cm.state, gate = deferred(); f.beforeReload = () => gate.promise;
  input.focus(); writeInput(input, "Obsolete Text"); input.fire("input"); input.fire("keydown", { key: "Enter" }); await drain();
  f.noteBody.fire("pointerdown", { button: 0 }); f.noteBody.focus(); f.pane.parent = {}; gate.resolve(); await f.settle();
  assert.ok(f.dom.document.activeElement === f.noteBody); assert.ok(f.cm.state === sourceState); assert.equal(f.properties.values(f.file).status, "Open"); assert.equal(undoDepth(f.cm.state), 0); assert.deepEqual(f.writes, []);
  assert.match(widget(f, "status").containerEl.querySelector(".metadata-property-error").textContent, /changed|inactive/i);
}));

test("Escape can discard a local Text draft after its source session retires without a source operation", async () => fixture(async f => {
  const input = control(f, "status"), row = widget(f, "status"), sourceState = f.cm.state, disk = f.disk();
  input.focus(); writeInput(input, "Discard after source closes"); input.fire("input"); f.sessions.delete(f.file.path); f.metadata.render();
  assert.ok(widget(f, "status") === row); input.fire("keydown", { key: "Escape" }); await f.settle();
  assert.equal(readInput(control(f, "status")), "Open"); assert.ok(f.dom.document.activeElement === widget(f, "status").containerEl);
  assert.equal(widget(f, "status").hasDraft(), false); assert.ok(f.cm.state === sourceState); assert.equal(f.disk(), disk); assert.equal(f.state.queues, 0); assert.deepEqual(f.writes, []);
}));

