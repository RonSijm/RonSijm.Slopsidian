import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { frontmatterPropertyPosition } from "../client/markdown.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, propertiesPaneState, sortedProperties, MetadataTypeManager, numericLexemes, numberText, parsePropertyValue, updateFrontmatter, composingKey, MetadataEditor, Properties, parseMarkdown, Menu;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime", "properties-pane-tests-"));
  const outfile = join(directory, "properties.mjs");
  await build({ stdin: { contents: 'export * from "./client/properties-pane-model"; export { MetadataTypeManager, parsePropertyValue } from "./client/property-types"; export { updateFrontmatter } from "./client/markdown"; export * from "./client/properties-lexemes";', resolveDir: root }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
  ({ propertiesPaneState, sortedProperties, MetadataTypeManager, numericLexemes, numberText, parsePropertyValue, updateFrontmatter, composingKey } = await import(pathToFileURL(outfile).href));
  // Exercise the actual MetadataEditor/Properties methods without starting a
  // workspace or testing the shared Modal's separate focus/layout policy again.
  const source = await readFile(join(root, "client/properties.ts"), "utf8"), helpers = source.indexOf("function editable("), row = source.indexOf("function inlinePropertyRow("), metadata = source.indexOf("export class MetadataEditor {"), pane = source.indexOf("\nclass PropertiesView extends ItemView");
  assert.ok(helpers >= 0 && row > helpers && metadata > row && pane > metadata);
  const editorFile = join(directory, "metadata-editor.mjs");
  const shell = `
    import { Events } from "./client/events";
    import { MetadataCollapseMotion } from "./client/metadata-collapse-motion";
    import { registerLinkedViewMenu } from "./client/linked-view-menu";
    import { MarkdownView } from "./client/workspace";
    import { clearFrontmatterProperties, parseMarkdown, renameFrontmatterProperty, reorderFrontmatterProperties, sameValue } from "./client/markdown";
    import { propertyTextControl as textControl } from "./client/multiline-properties";
    import { focusPropertyInput,propertyInput,propertyInputSelection,propertyInputValue,propertyTextInput,setPropertyInputSelection } from "./client/property-input";
    import { checkedStructuredPropertySnapshot } from "./client/structured-properties";
    import { inferPropertyType, propertyName, propertyTypes, parsePropertyValue } from "./client/property-types";
    import { propertyTypeChoices, propertyTypePresentation, propertyValueMatchesType, reservedPropertyType, sortedPropertyNames } from "./client/property-presentation";
    import { PropertyNameSuggestions, propertyNameChoices } from "./client/property-name-suggestions";
    import { PropertyRowClipboard } from "./client/property-row-clipboard";
    import { numericLexemes, numberText } from "./client/properties-lexemes";
    import { Menu } from "./client/menu";
    export { parseMarkdown, Menu };
    const icon = () => document.createElement("svg"), element = id => document.getElementById(id), reportError = error => globalThis.propertiesVisibilityReported.push(error);
    const inlinePropertyRow = (...args) => globalThis.propertiesVisibilityRowFactory(...args), PropertiesView = class {};
    class Modal {
      constructor(app) { this.app = app; this.modalEl = document.createElement("div"); this.contentEl = document.createElement("div"); this.modalEl.append(this.contentEl); globalThis.propertiesVisibilityModal = this; }
      setTitle(title) { this.title = title; return this; }
      open() { document.body.append(this.modalEl); }
      close() { this.modalEl.remove(); this.onClose?.(); }
    }
  `;
  const menuBoundaries = {
    "./plugin": "export class Component {}",
    "./dom": "export function reportError(error){globalThis.propertiesVisibilityReported.push(error)}",
    "./icons": 'export function icon(name){const svg=document.createElement("svg");svg.dataset.icon=name;return svg}',
    "./realm": "export function activeDoc(){return document}export function ownerDoc(event){return event.target?.ownerDocument??document}",
  };
  await build({ stdin: { contents: shell + source.slice(helpers, row) + source.slice(metadata, pane), resolveDir: root, loader: "ts" }, outfile: editorFile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", plugins: [{ name: "properties-menu-boundaries", setup(plugin) {
    plugin.onResolve({ filter: /^\.\// }, args => args.importer.replaceAll("\\", "/").endsWith("/client/menu.ts") && Object.hasOwn(menuBoundaries, args.path) ? { path: args.path, namespace: "properties-menu-boundary" } : undefined);
    plugin.onLoad({ filter: /.*/, namespace: "properties-menu-boundary" }, args => ({ contents: menuBoundaries[args.path], loader: "js" }));
  } }] });
  ({ MetadataEditor, Properties, parseMarkdown, Menu } = await import(pathToFileURL(editorFile).href));
});
after(async () => {
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/properties-pane-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

test("Properties imports retain independent filters, targets and catalog folds with legacy file pinning", () => {
  const input = { file: "Notes/Source.md", query: "<literal>", sort: "frequency", expandedProperties: ["Title", "TITLE"], opaque: { keep: true } }, before = structuredClone(input);
  const first = propertiesPaneState(input), second = propertiesPaneState(input);
  assert.equal(first.followActiveFile, false); assert.deepEqual(first.expandedProperties, ["title"]);
  first.file = "Other.md"; first.expandedProperties.push("other");
  assert.deepEqual(second.expandedProperties, ["title"]); assert.equal(second.file, input.file); assert.deepEqual(input, before);
  assert.equal(propertiesPaneState({}).followActiveFile, true);
  assert.equal(propertiesPaneState({ file: input.file, followActiveFile: true }).followActiveFile, true);
});
test("malformed Properties state refuses rather than coercing paths, filters, sorts or folds", () => {
  for (const state of [
    { query: null }, { query: "x".repeat(1025) }, { sort: "__proto__" }, { sort: null }, { followActiveFile: null }, { followActiveFile: 0 },
    { expandedProperties: null }, { expandedProperties: [""] }, { expandedProperties: Array(1025).fill("a") },
    ...["/note.md", "../note.md", ".obsidian/app.json", "a//b.md", "a\\b.md", "a\u0000b.md", ""].map(file => ({ file })),
  ]) { assert.throws(() => propertiesPaneState(state)); }
});
test("Properties filtering and four sorts preserve source entries and deterministic frequency ties", () => {
  const entries = [{ name: "Beta", occurrences: 2 }, { name: "alpha", occurrences: 3 }, { name: "gamma", occurrences: 2 }], before = structuredClone(entries);
  const names = (sort, query = "") => sortedProperties(entries, query, sort).map(entry => entry.name);
  assert.deepEqual(names("name"), ["alpha", "Beta", "gamma"]);
  assert.deepEqual(names("nameReverse"), ["gamma", "Beta", "alpha"]);
  assert.deepEqual(names("frequency"), ["alpha", "Beta", "gamma"]);
  assert.deepEqual(names("frequencyReverse"), ["Beta", "gamma", "alpha"]);
  assert.deepEqual(names("name", "ALP"), ["alpha"]); assert.deepEqual(entries, before);
});
test("property catalog occurrences count notes once even with case-distinct YAML keys", () => {
  const app = { vault: { rootPath: "fixture" }, metadataCache: { on() {}, isUserIgnored: () => false, getDocuments: () => [
    { document: { file: { extension: "md" } }, cache: { frontmatter: { Label: "one", label: "two", title: "First" } } },
    { document: { file: { extension: "md" } }, cache: { frontmatter: { LABEL: 3 } } },
  ] } };
  const manager = new MetadataTypeManager(app);
  manager.accept({ root: "fixture", id: "types", version: null, data: {} });
  assert.deepEqual(manager.getPropertyInfo("label"), { name: "Label", widget: "unknown", occurrences: 2 });
  assert.equal(manager.getPropertyInfo("title").occurrences, 1);
});
test("number controls retain original YAML literals only while they match the current value", () => {
  const text = "\ufeff---\r\nbig: 12345678901234567890\r\nfloat: 1.50\r\nexp: 1E3\r\nhex: 0x1F\r\nname: 7\r\nnested:\r\n  deep: 1.0\r\n---\r\n";
  const lexemes = numericLexemes(text);
  assert.deepEqual([...lexemes], [["big", "12345678901234567890"], ["float", "1.50"], ["exp", "1E3"], ["hex", "0x1F"], ["name", "7"]]);
  assert.equal(numberText(12345678901234567000, lexemes.get("big")), "12345678901234567890");
  assert.equal(numberText(1.5, "1.50"), "1.50"); assert.equal(numberText(1000, "1E3"), "1E3");
  assert.equal(numberText(31, "0x1F"), "0x1F"); assert.equal(numberText(8, "7"), "8"); assert.equal(numberText(3, undefined), "3");
  assert.equal(numberText(32, "0x1F"), "32"); assert.equal(numberText(16, "0o17"), "16"); assert.equal(numberText(15, "0o17"), "0o17");
  assert.equal(numberText(-5, "-5"), "-5"); assert.equal(numberText(5, "-5"), "5"); assert.equal(numberText(7, "+7"), "+7");
  assert.equal(numberText(12345678901234567000, "12345678901234567891"), "12345678901234567891");
  assert.equal(numberText(1, "12345678901234567890"), "1"); assert.equal(numberText(1, "not a number"), "1");
});
test("non-decimal numeric edits preserve unchanged bytes and reject unsafe values", () => {
  assert.equal(parsePropertyValue("number", "0x20"), 32); assert.equal(parsePropertyValue("number", "0o20"), 16);
  for (const bad of ["0x", "0xZZ", "0o8", "-0x1", "0b1", "0X1G", "0x20000000000000", "9007199254740993", "12345678901234567890", "1_000", ".inf", "NaN", "1 2", ""]) {
    assert.throws(() => parsePropertyValue("number", bad), undefined, bad);
  }
  const text = "\ufeff---\r\nh: 0x1F # keep\r\no: 0o17\r\nbig: 12345678901234567890\r\nf: 1.50\r\nafter:\r\n  - a\r\n---\r\nbody\r\n";
  const edit = (key, value) => updateFrontmatter(text, values => { values[key] = parsePropertyValue("number", value); });
  assert.equal(edit("h", "0x1F"), text); assert.equal(edit("h", "31"), text);
  assert.equal(edit("h", "0x20"), text.replace("0x1F #", "0x20 #"));
  assert.equal(edit("o", "0o20"), text.replace("0o17", "0o20"));
  assert.equal(edit("f", "2.5"), text.replace("1.50", "2.50"));
  assert.equal(edit("o", "1.5"), text.replace("0o17", "1.5"));
  assert.equal(edit("big", "12"), text.replace("12345678901234567890", "12"));
  assert.ok(edit("h", "0x20").startsWith("\ufeff---\r\n") && !edit("h", "0x20").replaceAll("\r\n", "").includes("\n"));
});
test("literal-only changes update display text and composition keys stay distinguishable", () => {
  assert.equal(numberText(1.5, "1.50"), "1.50"); assert.equal(numberText(1.5, "1.500"), "1.500");
  assert.notEqual(numberText(1.5, "1.50"), numberText(1.5, "1.500"));
  assert.equal(composingKey({ isComposing: true, keyCode: 13 }), true);
  assert.equal(composingKey({ isComposing: false, keyCode: 229 }), true);
  assert.equal(composingKey({ isComposing: false, keyCode: 13 }), false);
});
test("catalog navigation selects actual top-level YAML key ranges including quoted CRLF keys", () => {
  const text = '\ufeff---\r\n# Keep comment\r\n"project: label": Alpha\r\nnested: {title: keep}\r\n---\r\n# Body\r\n';
  const location = frontmatterPropertyPosition(text, "project: label");
  assert.equal(text.slice(location.start.offset, location.end.offset), '"project: label"');
  assert.equal(location.start.line, 2);
  assert.equal(frontmatterPropertyPosition(text, "title"), null);
  assert.equal(frontmatterPropertyPosition("---\nbroken: [\n---\n", "broken"), null);
});

function visibilityDom() {
  class Surface {
    listeners = new Map();
    addEventListener(type, callback, options = {}) {
      const listeners = this.listeners.get(type) ?? []; listeners.push({ callback, signal: options?.signal }); this.listeners.set(type, listeners);
    }
    fire(type, event = {}, bubble = true) {
      event.type = type; event.target ??= this; event.currentTarget = this;
      event.preventDefault ??= function () { this.defaultPrevented = true; };
      event.stopPropagation ??= function () { this.stopped = true; };
      for (const { callback, signal } of this.listeners.get(type) ?? []) { if (!signal?.aborted) callback(event); }
      if (bubble && !event.stopped) this.parentElement?.fire(type, event);
      return event;
    }
  }
  class MouseEvent { constructor(type, init = {}) { this.type = type; Object.assign(this, init); } }
  const window = Object.assign(new Surface(), { innerWidth: 800, innerHeight: 600, MouseEvent, setTimeout, clearTimeout });
  const document = Object.assign(new Surface(), { defaultView: window, activeElement: null, createElement: tag => new Node(tag), createTextNode: text => Object.assign(new Node("#text"), { textContent: text }) });
  class Node extends Surface {
    constructor(tag) { super(); this.tagName = tag; this.ownerDocument = document; this.children = []; this.children.item = index => this.children[index] ?? null; this.parentElement = null; this.dataset = {}; this.attributes = new Map(); this.value = ""; this.className = ""; this.hidden = false; this.disabled = false; this.style = {}; }
    get className() { return [...this.classes ?? []].join(" "); }
    set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
    get classList() { return { add: (...names) => names.forEach(name => this.classes.add(name)), remove: (...names) => names.forEach(name => this.classes.delete(name)), contains: name => this.classes.has(name), toggle: (name, enabled = !this.classes.has(name)) => { if (enabled) this.classes.add(name); else this.classes.delete(name); return enabled; } }; }
    get textContent() { return (this.text ?? "") + this.children.map(child => child.textContent).join(""); }
    set textContent(value) { this.replaceChildren(); this.text = String(value); }
    get isConnected() { return this === document.body || Boolean(this.parentElement?.isConnected); }
    get lastElementChild() { return this.children.at(-1) ?? null; }
    contains(node) { for (; node; node = node.parentElement) if (node === this) return true; return false; }
    append(...children) { for (const child of children) this.insertBefore(child, null); }
    add(child) { this.append(child); }
    insertBefore(child, present) { child.remove(); const at = this.children.indexOf(present); child.parentElement = this; this.children.splice(at < 0 ? this.children.length : at, 0, child); }
    remove() { if (this.parentElement) this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); this.parentElement = null; }
    replaceChildren(...children) { for (const child of this.children) child.parentElement = null; this.children.splice(0); this.text = ""; this.append(...children); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    focus() { if (!this.disabled && this.isConnected) { document.activeElement = this; this.fire("focus", {}, false); } }
    click() { if (!this.disabled) this.fire("click", { button: 0 }); }
    setSelectionRange(from, to) { this.selectionStart = from; this.selectionEnd = to; }
    matches(selector) {
      if (selector === "button:not(:disabled)") return this.tagName === "button" && !this.disabled;
      if (selector === "dialog[open]") return this.tagName === "dialog" && this.attributes.has("open");
      const tag = /^[a-z]+/i.exec(selector)?.[0]; if (tag && this.tagName !== tag.toLowerCase()) return false;
      for (const match of selector.matchAll(/\.([a-z0-9_-]+)/gi)) if (!this.classList.contains(match[1])) return false;
      for (const match of selector.matchAll(/\[([^\]=]+)(?:="([^"]*)")?\]/g)) {
        const data = match[1].startsWith("data-"), key = match[1].slice(5).replace(/-([a-z])/g, (_all, letter) => letter.toUpperCase());
        const value = data ? this.dataset[key] : this.getAttribute(match[1]);
        if (value == null || match[2] !== undefined && value !== match[2]) return false;
      }
      return Boolean(tag || selector.startsWith(".") || selector.startsWith("["));
    }
    closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
    querySelectorAll(selector) { const candidates = selector.startsWith(":scope > ") ? this.children : descendants(this), selectors = selector.replace(/^:scope > /, "").split(","); return candidates.filter(node => selectors.some(choice => node.matches(choice))); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    getBoundingClientRect() { const left = Number.parseFloat(this.style.left) || 0, top = Number.parseFloat(this.style.top) || 0, width = this.classList.contains("menu") ? 210 : 180, height = this.classList.contains("menu") ? this.children.length * 26 + 12 : 26; return { left, top, width, height, right: left + width, bottom: top + height }; }
    checkVisibility() { return this.isConnected && !this.hidden && (!this.parentElement || this.parentElement.checkVisibility()); }
    scrollIntoView() {}
  }
  document.body = new Node("body");
  window.document = document;
  const status = new Node("div"); document.body.append(status); document.getElementById = id => id === "plugin-status-bar" ? status : null;
  return { document, window, Node };
}

function descendants(root) { return root.children.flatMap(child => [child, ...descendants(child)]); }

function menuItem(menu, title) {
  const item = menu.entries.find(entry => entry.dom.dataset.menuTitle === title);
  assert.ok(item, "Expected menu item " + title); return item;
}
function editorMenu(f) {
  const heading = f.editor.contentEl.querySelector(":scope > .metadata-properties-heading"); assert.ok(heading);
  const event = heading.fire("contextmenu", { button: 2, clientX: 30, clientY: 40 }); assert.equal(event.defaultPrevented, true);
  const [name, menu, file] = f.calls.events.at(-1); assert.equal(name, "markdown-properties-menu"); assert.equal(file, f.file);
  assert.equal(menu.dom.isConnected, true); return menu;
}

async function withVisibilityFixture(text, action) {
  const dom = visibilityDom(), globals = ["document", "window", "Node", "Element", "HTMLElement", "CSS", "Option", "propertiesVisibilityReported", "propertiesVisibilityRowFactory", "propertiesVisibilityModal"], prior = Object.fromEntries(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const files = new Map(), documents = new Map(), sessions = new Map(), config = new Map(), assigned = new Map(), collapsed = new Map(), calls = { writes: [], frontmatter: [], rows: [], commands: [], removed: [], typeStarted: [], types: [], events: [], folds: [], closeViews: 0, visibility: [] };
  const file = { path: "Welcome.md", extension: "md" }, leaf = { id: "markdown-owner", view: {} }, state = { file, leaf, current: true, enabled: true, registered: true, deferred: null, typeDeferred: null, onTypeAccepted: null, beforeFrontmatterRead: null, beforeFrontmatterCommit: null }, pending = new Set();
  files.set(file.path, file); documents.set(file.path, { text, cache: parseMarkdown(text), missing: false });
  const session = { text }; sessions.set(file.path, session);
  const reference = () => ({ emitter: { offref() {} } });
  const core = { busy: false, isEnabled: () => state.enabled, register: (_id, activate) => { state.activate = activate; }, installViews: async () => () => { calls.closeViews++; },
    run: action => { const operation = Promise.resolve().then(async () => { if (state.deferred) await state.deferred; return action(); }); pending.add(operation); operation.then(() => pending.delete(operation), () => pending.delete(operation)); return operation; } };
  const app = { changingVault: false, core, vault: { rootPath: "properties-visibility", readOnly: false, getFileByPath: path => files.get(path) ?? null, getConfig: key => config.get(key), assertWritable() { if (this.readOnly) throw Error("This vault is read-only"); } },
    workspace: { sessions, activeLeaf: leaf, isChangingFiles: false, isChangingLayout: false, getActiveFile: () => state.file, getLeafById: id => state.registered && id === state.leaf.id ? state.leaf : null, on: reference, trigger: (...event) => calls.events.push(event) },
    metadataCache: { getDocument: path => documents.get(path), getFileCache: target => documents.get(target.path)?.cache }, metadataTypeManager: { getAssignedWidget: name => assigned.get(name.toLowerCase()) ?? null, on: reference,
      async setType(name, widget) { app.vault.assertWritable(); calls.typeStarted.push([name, widget]); await state.typeDeferred?.promise; app.vault.assertWritable(); assigned.set(name.toLowerCase(), widget); calls.types.push([name, widget]); state.onTypeAccepted?.(); },
      async unsetType(name) { app.vault.assertWritable(); calls.typeStarted.push([name, null]); await state.typeDeferred?.promise; app.vault.assertWritable(); assigned.delete(name.toLowerCase()); calls.types.push([name, null]); state.onTypeAccepted?.(); } },
    commands: { install: commands => { calls.commands = commands; return () => { calls.removed.push(...commands.map(command => command.id)); }; } } };
  leaf.workspace = app.workspace;
  // Model FileManager's guard/change/transform boundaries and final session
  // ownership checks. A fixture write must never skip a supplied source guard
  // or commit the generic YAML candidate instead of the requested transform.
  app.fileManager = { async processFrontMatter(target, edit, options, guard, transform) {
    if (app.workspace.isChangingFiles) throw Error("Wait for the current file operation before editing its properties.");
    if (options && Object.keys(options).length) throw Error("Custom timestamps are unsupported.");
    if (target.extension.toLowerCase() !== "md") throw Error("Frontmatter can only be edited in Markdown files.");
    const root = app.vault.rootPath, path = target.path, receipt = { target, guards: 0, transformed: false }; calls.frontmatter.push(receipt);
    await Promise.resolve(); app.vault.assertWritable();
    if (!root || root !== app.vault.rootPath || app.changingVault || app.workspace.isChangingLayout || files.get(path) !== target) throw Error("The note or selected vault changed before its properties could be edited.");
    const currentSession = sessions.get(path), document = documents.get(path);
    const check = content => { receipt.guards++; const result = guard?.(content); if (result && typeof result.then === "function") throw Error("A frontmatter guard must finish synchronously."); };
    if (guard) check(currentSession?.text ?? document.text);
    await state.beforeFrontmatterRead?.();
    const content = currentSession?.text ?? documents.get(path).text;
    let next = updateFrontmatter(content, values => { check(content); const result = edit(values); if (result && typeof result.then === "function") throw Error("A frontmatter callback must finish synchronously."); });
    if (transform) { check(content); next = transform(next, content); receipt.transformed = true; if (typeof next !== "string") throw Error("A frontmatter source transform must return Markdown text."); check(content); }
    await state.beforeFrontmatterCommit?.();
    if (next === content) return;
    app.vault.assertWritable();
    if (root !== app.vault.rootPath || app.changingVault || path !== target.path || files.get(path) !== target) throw Error("The vault changed before its properties could be saved.");
    if (currentSession ? sessions.get(path) !== currentSession || currentSession.text !== content : documents.get(path) !== document || document.text !== content) throw Error("The note changed or closed while editing its properties.");
    calls.writes.push(next); if (currentSession) currentSession.text = next;
    documents.set(path, { ...document, text: next, cache: parseMarkdown(next) });
  } };
  Object.assign(globalThis, { document: dom.document, window: dom.window, Node: dom.Node, Element: dom.Node, HTMLElement: dom.Node, CSS: { escape: value => value }, Option: class extends dom.Node { constructor(label, value) { super("option"); this.textContent = label; this.value = value; } }, propertiesVisibilityReported: [], propertiesVisibilityModal: null,
    propertiesVisibilityRowFactory: (properties, target, key, value, refresh, current, source, _review, order) => {
      const containerEl = dom.document.createElement("div"), valueEl = dom.document.createElement("div"), input = dom.document.createElement("input"), state = { draft: false, cleanups: 0 };
      containerEl.dataset.propertyKey = key; containerEl.dataset.readOnly = String(properties.app.vault.readOnly); valueEl.dataset.propertyType = properties.app.metadataTypeManager.getAssignedWidget(key) ?? (typeof value === "number" ? "number" : "text");
      input.dataset.metadataInput = ""; input.value = String(value); input.setAttribute("aria-label", "Property " + key); valueEl.append(input); containerEl.append(valueEl);
      const row = { entry: { key, value }, source, containerEl, valueEl, input, state, current, refresh, order, hasDraft: () => state.draft, cleanup: () => { state.cleanups++; } }; calls.rows.push(row); return row;
    } });
  const properties = new Properties(app), editor = new MetadataEditor(properties, () => state.file, { inDocument: true, isCurrent: () => state.current,
    collapseState: { load: path => collapsed.get(path) ?? false, save(path, value) { collapsed.set(path, value); calls.folds.push([path, value]); return true; } },
    onVisibilityChange: () => { editor.contentEl.hidden = !editor.shouldShowInDocument; calls.visibility.push(editor.shouldShowInDocument); } }); dom.document.body.append(editor.contentEl);
  const settle = async () => { for (let index = 0; index < 6; index++) { await Promise.allSettled([...pending]); await Promise.resolve(); } };
  const activate = async () => { properties.register(core); state.cleanup = await state.activate(); return calls.commands.find(command => command.id === "properties:add-property"); };
  const field = name => descendants(globalThis.propertiesVisibilityModal.contentEl).find(node => node.dataset.propertyField === name);
  const submit = async () => { descendants(globalThis.propertiesVisibilityModal.contentEl).find(node => node.tagName === "form").fire("submit"); await settle(); };
  try { await action({ ...dom, app, file, leaf, state, files, documents, sessions, session, config, assigned, collapsed, properties, editor, calls, settle, activate, field, submit }); }
  finally {
    state.deferred = null; state.typeDeferred?.release(); state.typeDeferred = null; await settle(); Menu.dismiss(); await state.cleanup?.(); for (const row of editor.rendered) row.cleanup?.();
    for (const key of globals) { if (prior[key]) Object.defineProperty(globalThis, key, prior[key]); else delete globalThis[key]; }
  }
}

test("an absent frontmatter block hides only the in-note Properties surface without writing or interpreting unsupported preferences", async () => {
  await withVisibilityFixture("# Welcome\n\nUnchanged body.\n", async f => {
    const imported = { future: ["source", "hidden"] }; f.config.set("propertiesInDocument", imported);
    f.editor.render(); assert.equal(f.editor.shouldShowInDocument, false); assert.equal(f.editor.rendered.length, 0);
    const dedicated = new MetadataEditor(f.properties, () => f.file, { isCurrent: () => true, entries: values => Object.entries(values) }); f.document.body.append(dedicated.contentEl); dedicated.render();
    assert.equal(dedicated.shouldShowInDocument, true, "dedicated Properties panes retain their empty Add property surface");
    assert.equal(dedicated.addPropertyButtonEl.isConnected, true); assert.equal(dedicated.addPropertyButtonEl.disabled, false);
    f.app.vault.readOnly = true; dedicated.render(); assert.equal(dedicated.shouldShowInDocument, true); assert.equal(dedicated.addPropertyButtonEl.disabled, true);
    f.editor.render(); assert.equal(f.editor.shouldShowInDocument, false); assert.deepEqual(f.calls.writes, []); assert.equal(f.config.get("propertiesInDocument"), imported);
  });
});

test("explicit empty or comment-only frontmatter and malformed YAML remain visible from the current unsaved source", async () => {
  await withVisibilityFixture("# Welcome\n", async f => {
    f.editor.render(); assert.equal(f.editor.shouldShowInDocument, false);
    for (const source of ["---\n---\n# Welcome\n", "\ufeff--- \t\r\n# Retain comment λ\r\n---\r\nBody\r\n"]) {
      f.session.text = source; f.editor.render(); assert.equal(f.editor.shouldShowInDocument, true); assert.equal(f.editor.rendered.length, 0);
    }
    for (const source of ["---\nbroken: [\n---\nBody\n", "---\n# No closing delimiter\n"]) {
      f.session.text = source; f.editor.render(); assert.equal(f.editor.shouldShowInDocument, true);
      assert.match(f.editor.contentEl.children[0].textContent, /Fix this note's YAML/); assert.equal(f.editor.contentEl.children[0].getAttribute("role"), "alert");
    }
    f.session.text = "# Unsaved body without metadata\n"; f.editor.render(); assert.equal(f.editor.shouldShowInDocument, false); assert.deepEqual(f.calls.writes, []);
  });
});

test("removing metadata in Source preserves a focused or explicit property draft until it is released", async () => {
  await withVisibilityFixture("---\nstatus: Open\n---\nBody\n", async f => {
    f.editor.render(); const row = f.editor.rendered[0]; row.input.value = "Retain my draft"; row.input.focus();
    f.session.text = "Body with metadata removed in Source\n"; f.editor.render(true);
    assert.equal(f.editor.shouldShowInDocument, true); assert.equal(f.editor.rendered[0], row); assert.equal(row.input.value, "Retain my draft"); assert.equal(f.document.activeElement, row.input);
    row.state.draft = true; f.document.activeElement = null; f.editor.render(true); assert.equal(f.editor.shouldShowInDocument, true); assert.equal(f.editor.rendered[0], row);
    row.state.draft = false; f.editor.render(true); assert.equal(f.editor.shouldShowInDocument, false); assert.equal(f.editor.rendered.length, 0); assert.equal(row.state.cleanups, 1); assert.deepEqual(f.calls.writes, []);
  });
});

test("queued focusout hides the last externally removed row after its focused draft is released", async () => {
  await withVisibilityFixture("---\nstatus: Open\n---\nBody\n", async f => {
    assert.deepEqual(f.calls.visibility, [], "constructor must not notify before its host has assigned the editor");
    f.editor.render(); assert.equal(f.editor.contentEl.hidden, false); assert.deepEqual(f.calls.visibility, [true]);
    const row = f.editor.rendered[0]; row.input.value = "Unsaved field"; row.input.focus(); f.session.text = "Body after external metadata removal\n"; f.editor.render(true);
    assert.equal(f.editor.contentEl.hidden, false); assert.equal(f.editor.rendered[0], row); assert.deepEqual(f.calls.visibility, [true]);
    f.document.activeElement = null; f.editor.contentEl.fire("focusout"); await f.settle();
    assert.equal(f.editor.rendered.length, 0); assert.equal(f.editor.shouldShowInDocument, false); assert.equal(f.editor.contentEl.hidden, true); assert.deepEqual(f.calls.visibility, [true, false]);
    f.editor.render(); assert.deepEqual(f.calls.visibility, [true, false], "unchanged visibility does not notify or reenter rendering"); assert.deepEqual(f.calls.writes, []);
    f.session.text = "---\nbroken: [\n---\n"; f.editor.render(); assert.equal(f.editor.contentEl.hidden, false); assert.deepEqual(f.calls.visibility, [true, false, true]);
  });
});

test("Add without a visible metadata owner preserves its dialog fallback and ordinary edit flow", async () => {
  const body = "# Welcome λ\r\n\r\nUntouched body 😀.\r\n";
  await withVisibilityFixture(body, async f => {
    f.editor.render(); assert.equal(f.editor.shouldShowInDocument, false);
    const command = await f.activate(); assert.ok(command); assert.deepEqual(f.calls.commands.slice(1).map(command => command.id), ["properties:open", "properties:open-local", "properties:open-tab", "properties:open-local-tab"]);
    assert.equal(command.checkCallback(true), true); assert.equal(globalThis.propertiesVisibilityModal, null); assert.deepEqual(f.calls.writes, []);
    assert.equal(command.checkCallback(false), true); await f.settle(); assert.equal(globalThis.propertiesVisibilityModal.title, "Add property"); assert.equal(f.document.activeElement, f.field("name"));
    f.field("name").value = "status"; f.field("value").value = "Open"; await f.submit();
    f.editor.render(); assert.equal(f.editor.shouldShowInDocument, true); assert.equal(parseMarkdown(f.session.text).frontmatter.status, "Open"); assert.ok(f.session.text.endsWith(body)); assert.equal(f.calls.writes.length, 1);
    f.properties.editDialog(f.file, "status"); assert.equal(globalThis.propertiesVisibilityModal.title, "Edit property"); assert.equal(f.document.activeElement, f.field("value")); f.field("value").value = "Done"; await f.submit();
    f.editor.render(); assert.equal(f.editor.shouldShowInDocument, true); assert.equal(parseMarkdown(f.session.text).frontmatter.status, "Done"); assert.ok(f.session.text.endsWith(body)); assert.equal(f.calls.writes.length, 2); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

test("cancelling the fallback Add dialog leaves the empty note hidden and source bytes unchanged", async () => {
  const body = "\ufeff# Welcome\r\n\r\nExact body.\r\n";
  await withVisibilityFixture(body, async f => {
    const command = await f.activate(); command.checkCallback(false); await f.settle(); f.field("name").value = "Cancelled"; f.field("value").value = "Draft only"; globalThis.propertiesVisibilityModal.close();
    f.editor.render(); assert.equal(f.editor.shouldShowInDocument, false); assert.equal(f.session.text, body); assert.deepEqual(f.calls.writes, []); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

test("Add property availability refuses readonly, inactive, disabled and changing owners", async () => {
  const changes = [f => { f.app.vault.readOnly = true; }, f => { f.app.changingVault = true; }, f => { f.app.core.busy = true; }, f => { f.properties.busy = true; }, f => { f.state.enabled = false; }, f => { f.app.workspace.isChangingFiles = true; }, f => { f.app.workspace.isChangingLayout = true; }, f => { f.state.registered = false; }, f => { f.state.file = null; }, f => { f.files.clear(); }, f => { f.file.extension = "txt"; }];
  for (const change of changes) await withVisibilityFixture("Body\n", async f => {
    const command = await f.activate(); change(f); assert.equal(command.checkCallback(true), false); assert.equal(command.checkCallback(false), false); await f.settle(); assert.equal(globalThis.propertiesVisibilityModal, null); assert.deepEqual(f.calls.writes, []);
  });
});

test("a queued Add property command rechecks note, pane, vault and mutation ownership before opening", async () => {
  const changes = [f => { f.app.vault.readOnly = true; }, f => { f.app.changingVault = true; }, f => { f.app.core.busy = true; }, f => { f.properties.busy = true; }, f => { f.state.enabled = false; }, f => { f.app.workspace.isChangingFiles = true; }, f => { f.app.workspace.isChangingLayout = true; }, f => { f.state.registered = false; }, f => { f.app.workspace.activeLeaf = { id: "replacement", view: {} }; }, f => { f.leaf.view = {}; }, f => { f.state.file = { ...f.file }; }, f => { f.files.set(f.file.path, { ...f.file }); }, f => { f.app.vault.rootPath = "different-vault"; }, f => { const previous = f.file.path; f.file.path = "Moved.md"; f.files.delete(previous); f.files.set(f.file.path, f.file); }];
  for (const change of changes) await withVisibilityFixture("Body\n", async f => {
    const command = await f.activate(); assert.equal(command.checkCallback(false), true); change(f); await f.settle();
    assert.equal(globalThis.propertiesVisibilityModal, null); assert.deepEqual(f.calls.writes, []); assert.equal(globalThis.propertiesVisibilityReported.length, 1); assert.match(globalThis.propertiesVisibilityReported[0].message, /active note, pane or vault changed/);
  });
});

test("Properties header wrappers fold the owned rows and save only a view preference", async () => {
  await withVisibilityFixture("---\nstatus: Open\n---\nBody\n", async f => {
    f.editor.render();
    const heading = f.editor.contentEl.querySelector(":scope > .metadata-properties-heading"), body = f.editor.contentEl.querySelector(":scope > .metadata-content"), rows = body.querySelector(".metadata-properties"), row = f.editor.rendered[0];
    assert.equal(heading.tabIndex, 0); assert.equal(heading.textContent, "Properties"); assert.equal(f.editor.contentEl.tabIndex, -1);
    assert.equal(f.editor.contentEl.dataset.propertyCount, "1"); assert.equal(row.containerEl.parentElement, rows);
    assert.equal(f.editor.addPropertyButtonEl.parentElement, body); assert.equal(f.editor.addPropertyButtonEl.textContent, "Add property");
    assert.deepEqual(f.editor.addPropertyButtonEl.children.map(child => child.className), ["text-button-icon", "text-button-label"]);
    heading.fire("keydown", { key: "ArrowLeft" });
    assert.equal(body.hidden, true); assert.equal(heading.getAttribute("aria-expanded"), "false");
    for (const node of [f.editor.contentEl, heading, heading.querySelector(".collapse-icon")]) assert.equal(node.classList.contains("is-collapsed"), true);
    heading.fire("keydown", { key: "ArrowRight" });
    assert.equal(body.hidden, false); assert.equal(heading.getAttribute("aria-expanded"), "true"); assert.equal(f.editor.rendered[0], row);
    assert.deepEqual(f.calls.folds, [[f.file.path, true], [f.file.path, false]]);
    f.state.current = false; heading.click(); assert.equal(body.hidden, false); assert.equal(f.calls.folds.length, 2);
    f.state.current = true; f.editor.contentEl.remove(); heading.click(); assert.equal(body.hidden, false); assert.equal(f.calls.folds.length, 2);
    assert.deepEqual(f.calls.writes, []); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

test("renaming a property applies its original-source transform and retains numeric spelling, comments and body bytes", async () => {
  const body = "\r\n# Unchanged body λ 😀\r\n", source = "\ufeff---\r\namount: 9007199254740993 # exact integer\r\nfraction: 0.1234567890123456789\r\nstatus: Open\r\n---  \r\n" + body;
  await withVisibilityFixture(source, async f => {
    const prior = f.properties.values(f.file).amount; let guards = 0;
    await f.properties.renameProperty(f.file, "amount", "  renamed  ", prior, "number", () => { guards++; if (!f.state.current) throw Error("Inactive pane"); });
    assert.equal(f.session.text, source.replace("amount:", "renamed:"));
    assert.equal(f.calls.writes.length, 1); assert.equal(f.calls.frontmatter[0].transformed, true); assert.ok(guards >= 4);
    assert.equal(parseMarkdown(f.session.text).frontmatter.renamed, prior); assert.ok(f.session.text.endsWith(body));
    await f.properties.renameProperty(f.file, "renamed", "renamed", prior, "number");
    assert.equal(f.calls.frontmatter.length, 1, "An unchanged key must not start another source mutation");
  });
});

test("renaming rejects duplicate, malformed, stale-value and stale-type choices without writing", async () => {
  const source = "---\nstatus: Open\nExisting: Keep\n---\nBody\n";
  for (const [next, change, message] of [
    ["existing", () => {}, /already exists/], ["  ", () => {}, /property name/i], ["bad\nname", () => {}, /property name/i],
    ["state", f => { f.session.text = source.replace("Open", "Changed elsewhere"); }, /property changed/i],
    ["state", f => { f.assigned.set("status", "number"); }, /property changed/i],
  ]) await withVisibilityFixture(source, async f => {
    change(f); const current = f.session.text;
    await assert.rejects(f.properties.renameProperty(f.file, "status", next, "Open", "text"), message);
    assert.equal(f.session.text, current); assert.deepEqual(f.calls.writes, []);
  });
});

test("property rename checks current pane and writable ownership before and after the asynchronous source read", async () => {
  const source = "---\nstatus: Open\n---\nBody\n";
  const changes = [
    f => { f.app.vault.readOnly = true; }, f => { f.state.current = false; }, f => { f.app.changingVault = true; },
    f => { f.app.core.busy = true; }, f => { f.properties.busy = true; }, f => { f.state.enabled = false; },
    f => { f.files.set(f.file.path, { ...f.file }); }, f => { f.app.vault.rootPath = "replacement-vault"; },
    f => { f.file.path = "Moved.md"; },
  ];
  for (const delayed of [false, true]) for (const change of changes) await withVisibilityFixture(source, async f => {
    const owned = () => { if (!f.state.current) throw Error("This Properties pane is no longer current."); };
    if (delayed) f.state.beforeFrontmatterRead = () => change(f); else change(f);
    // A changed root is captured only after method entry in the delayed case.
    // The initial root/file pair is otherwise a valid owner for this helper.
    if (!delayed && f.app.vault.rootPath === "replacement-vault") { f.app.vault.rootPath = "properties-visibility"; f.state.beforeFrontmatterRead = () => change(f); }
    if (!delayed && f.file.path === "Moved.md") { f.file.path = "Welcome.md"; f.state.beforeFrontmatterRead = () => change(f); }
    await assert.rejects(f.properties.renameProperty(f.file, "status", "state", "Open", "text", owned));
    assert.equal(f.session.text, source); assert.deepEqual(f.calls.writes, []);
  });
});

test("a replacement session or changed source cannot receive a completed rename transform", async () => {
  const source = "---\nstatus: Open\n---\nBody\n";
  for (const change of [f => f.sessions.set(f.file.path, { text: source }), f => { f.session.text = source + "New body\n"; }]) await withVisibilityFixture(source, async f => {
    f.state.beforeFrontmatterCommit = () => change(f);
    await assert.rejects(f.properties.renameProperty(f.file, "status", "state", "Open", "text"), /changed or closed/);
    assert.deepEqual(f.calls.writes, []); assert.equal(f.calls.frontmatter[0].transformed, true);
    assert.ok(!f.session.text.includes("state:"));
  });
});

test("property Remove uses the guarded mutation and clears the complete header when removing the final property", async () => {
  const body = "\r\n# Exact body\r\n", source = "\ufeff---\r\n# Comment belongs to metadata\r\nstatus: Open\r\n---\r\n" + body;
  await withVisibilityFixture(source, async f => {
    f.editor.render(); const row = f.editor.rendered[0]; let refreshed = 0;
    const menu = f.properties.propertyMenu(f.file, "status", "Open", "text", () => row.containerEl.isConnected && f.state.current, () => { refreshed++; });
    menu.showAtPosition({ x: 20, y: 20 }, f.document); menuItem(menu, "Remove").dom.click(); await f.settle();
    assert.equal(f.session.text, "\ufeff" + body); assert.equal(f.calls.writes.length, 1); assert.equal(refreshed, 1);
    assert.ok(f.calls.frontmatter[0].guards >= 4); assert.equal(f.calls.frontmatter[0].transformed, true); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

test("held property Remove choices cannot remove a stale, inactive or read-only property", async () => {
  const source = "---\nstatus: Open\n---\nBody\n";
  for (const change of [f => { f.state.current = false; }, f => { f.app.vault.readOnly = true; }, f => { f.session.text = source.replace("Open", "Changed"); }, f => { f.assigned.set("status", "number"); }]) await withVisibilityFixture(source, async f => {
    f.editor.render(); const row = f.editor.rendered[0]; let refreshed = 0;
    const menu = f.properties.propertyMenu(f.file, "status", "Open", "text", () => row.containerEl.isConnected && f.state.current, () => { refreshed++; });
    menu.showAtPosition({ x: 20, y: 20 }, f.document); menuItem(menu, "Remove").dom.click(); change(f); const current = f.session.text; await f.settle();
    assert.equal(f.session.text, current); assert.deepEqual(f.calls.writes, []); assert.equal(refreshed, 0);
    assert.equal(globalThis.propertiesVisibilityReported.length, 1); assert.match(globalThis.propertiesVisibilityReported[0].message, /inactive|read-only|changed/i);
  });
});

test("Clear properties removes the complete metadata header while preserving exact BOM/body bytes", async () => {
  const body = "\r\n# Exact body 😀\n\n---\nKeep this body divider\r\n", source = "\ufeff---\r\n# Metadata comment\r\nstatus: Open\r\nunknown: { nested: [false, null, 1.50] }\r\n---\t\r\n" + body;
  await withVisibilityFixture(source, async f => {
    f.editor.render(); const menu = editorMenu(f); menuItem(menu, "Clear properties").dom.click(); await f.settle();
    assert.equal(f.session.text, "\ufeff" + body); assert.equal(parseMarkdown(f.session.text).frontmatter, undefined);
    assert.equal(f.calls.writes.length, 1); assert.equal(f.calls.frontmatter[0].transformed, true); assert.ok(f.calls.frontmatter[0].guards >= 4);
    assert.equal(f.editor.rendered.length, 0); assert.equal(f.editor.shouldShowInDocument, false); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

test("Clear rechecks the complete menu snapshot, current pane and read-only state before changing source", async () => {
  const source = "---\nstatus: Open\nunknown: { keep: true }\n---\nBody\n";
  for (const change of [f => { f.session.text = source.replace("Open", "Changed"); }, f => { f.session.text = source.replace("unknown:", "extra: Added\nunknown:"); }, f => { f.session.text = source.replace("status: Open", "status: 'Open' # newer exact source"); }, f => { f.state.current = false; }, f => { f.app.vault.readOnly = true; }, f => { f.editor.contentEl.remove(); }]) await withVisibilityFixture(source, async f => {
    f.editor.render(); const menu = editorMenu(f); menuItem(menu, "Clear properties").dom.click(); change(f); const current = f.session.text; await f.settle();
    assert.equal(f.session.text, current); assert.deepEqual(f.calls.writes, []); assert.equal(globalThis.propertiesVisibilityReported.length, 1);
    assert.match(globalThis.propertiesVisibilityReported[0].message, /changed|inactive|read-only/i);
  });
});

test("read-only Properties menus keep display sorting available and disable source mutations", async () => {
  const source = "---\nBeta: second\nalpha: first\n---\nBody\n";
  await withVisibilityFixture(source, async f => {
    f.app.vault.readOnly = true; f.editor.render(); const menu = editorMenu(f);
    assert.equal(menuItem(menu, "Add property").dom.disabled, true); assert.equal(menuItem(menu, "Clear properties").dom.disabled, true);
    const sort = menuItem(menu, "Sort"); assert.equal(sort.dom.disabled, false); sort.dom.click(); menuItem(sort.submenu, "Name (A to Z)").dom.click(); await f.settle();
    assert.deepEqual(f.editor.rendered.map(row => row.entry.key), ["alpha", "Beta"]); assert.equal(f.session.text, source);
    assert.deepEqual(f.calls.writes, []); assert.deepEqual(f.calls.frontmatter, []); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

test("sorting changes only the displayed order until an explicit later value save persists it", async () => {
  const body = "\r\n# Exact body Ω\r\n", source = "\ufeff---\r\nitem10: 10\r\nstatus: Open\r\nitem2: 2\r\nalpha: first\r\n---\r\n" + body;
  await withVisibilityFixture(source, async f => {
    f.editor.render(); const menu = editorMenu(f), sort = menuItem(menu, "Sort"); sort.dom.click(); menuItem(sort.submenu, "Name (A to Z)").dom.click(); await f.settle();
    assert.deepEqual(f.editor.rendered.map(row => row.entry.key), ["alpha", "item2", "item10", "status"]);
    assert.equal(f.session.text, source); assert.deepEqual(f.calls.writes, []); assert.deepEqual(f.calls.frontmatter, []);
    const row = f.editor.rendered.find(row => row.entry.key === "status"); assert.deepEqual(row.order(), ["alpha", "item2", "item10", "status"]);
    f.properties.editDialog(f.file, "status", false, row.order()); f.field("value").value = "Done"; await f.submit();
    assert.deepEqual(Object.keys(parseMarkdown(f.session.text).frontmatter), ["alpha", "item2", "item10", "status"]);
    assert.equal(parseMarkdown(f.session.text).frontmatter.status, "Done"); assert.equal(f.calls.writes.length, 1); assert.equal(f.calls.frontmatter[0].transformed, true);
    assert.ok(f.session.text.startsWith("\ufeff---\r\n")); assert.ok(f.session.text.endsWith(body)); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

function typeGate() {
  let release; const promise = new Promise(resolve => { release = resolve; }); return { promise, release };
}
async function typeStarted(f) {
  for (let index = 0; index < 20 && !f.calls.typeStarted.length; index++) await Promise.resolve();
  assert.equal(f.calls.typeStarted.length, 1, "The real menu action reached the awaited type write");
}
function typeChoices(f, row, widget, refresh) {
  const menu = f.properties.propertyMenu(f.file, "status", row.entry.value, widget,
    () => row.containerEl.isConnected && f.editor.current(f.file), refresh, row.order(), () => f.editor.current(f.file));
  menu.showAtPosition({ x: 20, y: 20 }, f.document); const types = menuItem(menu, "Property type"); types.dom.click(); return types.submenu;
}

test("awaited type choices cannot open conversion or refresh a closed, switched, deleted or changed Properties owner", async () => {
  const source = "---\nstatus: Open\n---\nBody\n";
  const changes = [
    f => f.editor.contentEl.remove(),
    f => { const replacement = { path: "Other.md", extension: "md" }; f.files.set(replacement.path, replacement); f.documents.set(replacement.path, { text: source, cache: parseMarkdown(source) }); f.sessions.set(replacement.path, { text: source }); f.state.file = replacement; f.editor.render(); },
    f => f.files.delete(f.file.path),
    f => { f.session.text = source.replace("Open", "Changed elsewhere"); },
    f => { f.session.text = "Body after the property was removed\n"; },
  ];
  for (const automatic of [false, true]) for (const change of changes) await withVisibilityFixture(source, async f => {
    if (automatic) f.assigned.set("status", "text");
    f.editor.render(); const row = f.editor.rendered[0], gate = typeGate(); f.state.typeDeferred = gate; let refreshed = 0;
    const types = typeChoices(f, row, "text", () => { refreshed++; f.editor.render(true); });
    const choice = automatic ? types.entries.find(entry => entry.dom.dataset.menuTitle?.startsWith("Automatic")) : menuItem(types, "Number");
    choice.dom.click(); await typeStarted(f); change(f); const current = f.session.text;
    gate.release(); await f.settle();
    assert.deepEqual(f.calls.types, [["status", automatic ? null : "number"]], "The already accepted global type choice may complete independently of its former pane");
    assert.equal(refreshed, 0); assert.equal(globalThis.propertiesVisibilityModal, null); assert.equal(f.session.text, current);
    assert.deepEqual(f.calls.writes, []); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

test("same-pane row replacement during a type write retains conversion and refresh for the stable owner", async () => {
  const source = "---\nstatus: Open\n---\nBody\n";
  for (const automatic of [false, true]) await withVisibilityFixture(source, async f => {
    if (automatic) f.assigned.set("status", "number");
    f.editor.render(); const row = f.editor.rendered[0], gate = typeGate(); f.state.typeDeferred = gate; let refreshed = 0;
    f.state.onTypeAccepted = () => f.editor.render(true);
    const types = typeChoices(f, row, automatic ? "number" : "text", () => { refreshed++; f.editor.render(true); });
    const choice = automatic ? menuItem(types, "Automatic") : menuItem(types, "Number");
    choice.dom.click(); await typeStarted(f); gate.release(); await f.settle();
    assert.equal(row.containerEl.isConnected, false, "The type-change event retired the original row before the menu continuation");
    assert.notEqual(f.editor.rendered[0], row); assert.equal(f.editor.current(f.file), true); assert.equal(refreshed, 1);
    if (automatic) assert.equal(globalThis.propertiesVisibilityModal, null);
    else { assert.equal(globalThis.propertiesVisibilityModal.title, "Edit property"); assert.equal(f.document.activeElement, f.field("value")); }
    assert.equal(f.session.text, source); assert.deepEqual(f.calls.writes, []); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

test("Clear supports valid shared/cyclic YAML aliases and unsafe numeric literals without expanding or rewriting the body", async () => {
  const body = "\r\n# Unchanged body λ 😀\r\n", source = "\ufeff---\r\n# Entire header is intentionally cleared\r\namount: 9007199254740993 # preserve until Clear\r\nshared: &shared\r\n  fraction: 0.1234567890123456789\r\n  self: *shared\r\ncopy: *shared\r\n--- \r\n" + body;
  await withVisibilityFixture(source, async f => {
    const values = f.properties.values(f.file); assert.equal(values.shared, values.copy); assert.equal(values.shared.self, values.shared);
    assert.ok(values.amount > Number.MAX_SAFE_INTEGER); f.editor.render();
    const menu = editorMenu(f); assert.equal(menuItem(menu, "Clear properties").dom.disabled, false);
    menuItem(menu, "Clear properties").dom.click(); await f.settle();
    assert.equal(f.session.text, "\ufeff" + body); assert.equal(f.calls.writes.length, 1); assert.equal(f.calls.frontmatter[0].transformed, true);
    assert.ok(f.calls.frontmatter[0].guards >= 4); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});

test("retained Properties headings cannot save fold preferences after render failure or retired motion DOM", async () => {
  const source = "\ufeff---\r\n# Keep comment λ\r\nstatus: Open\r\namount: 9007199254740993\r\n---\r\nBody 😀\r\n";
  await withVisibilityFixture(source, async f => {
    f.editor.render(); const heading = f.editor.contentEl.querySelector(":scope > .metadata-properties-heading"), body = f.editor.contentEl.querySelector(":scope > .metadata-content"), focused = f.document.activeElement;
    assert.ok(heading); assert.ok(body); const values = f.properties.values;
    f.properties.values = () => { throw Error("Current metadata is unavailable"); }; f.editor.render(); f.properties.values = values;
    assert.equal(heading.isConnected, false); assert.equal(body.isConnected, false); assert.equal(f.editor.contentEl.children[0].getAttribute("role"), "alert");
    heading.click(); for (const key of ["ArrowLeft", " ", "Enter", "ArrowRight"]) heading.fire("keydown", { key });
    assert.deepEqual(f.calls.folds, []); assert.equal(f.collapsed.has(f.file.path), false); assert.equal(f.editor.collapsed, false); assert.equal(f.document.activeElement, focused);
    f.editor.render(true); assert.ok(heading.isConnected); assert.ok(body.isConnected);
    heading.classList.remove("metadata-properties-heading"); heading.click();
    assert.deepEqual(f.calls.folds, [], "a declined motion cannot persist an unowned target"); assert.equal(f.editor.collapsed, false);
    heading.classList.add("metadata-properties-heading"); f.editor.render(true); heading.click();
    assert.deepEqual(f.calls.folds, [[f.file.path, true]], "a recovered, current heading still accepts an explicit fold"); assert.equal(body.hidden, true);
    assert.equal(f.session.text, source); assert.deepEqual(f.calls.writes, []); assert.deepEqual(f.calls.frontmatter, []); assert.deepEqual(globalThis.propertiesVisibilityReported, []);
  });
});
