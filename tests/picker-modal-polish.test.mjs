import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build, transform } from "esbuild";
import { errorLogStub } from "./error-log-stub.mjs";

// Execute the production picker methods, Modal shell, focus policy and HotkeyManager.
// This light DOM model supplies events/ownership, not browser layout or native UI.
const runtime = fileURLToPath(new URL("../.runtime/", import.meta.url));
const directory = await mkdtemp(join(runtime, "picker-modal-polish-tests-"));
let DesktopUI, Modal, HotkeyManager, MetadataEditor, Properties, pickerMatchRanges, appendPickerText, renderPickerInstructions;
try {
  const outfile = join(directory, "picker.mjs");
  await build({
    stdin: { contents: 'export {DesktopUI} from "./client/desktop-ui"; export {Modal} from "./client/ui"; export {HotkeyManager} from "./client/hotkeys"; export {MetadataEditor,Properties} from "./client/properties"; export {pickerMatchRanges,appendPickerText,renderPickerInstructions} from "./client/picker-presentation";', resolveDir: fileURLToPath(new URL("../", import.meta.url)), loader: "ts" },
    outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub],
  });
  ({ DesktopUI, Modal, HotkeyManager, MetadataEditor, Properties, pickerMatchRanges, appendPickerText, renderPickerInstructions } = await import(pathToFileURL(outfile).href));
} finally {
  assert.equal(resolve(dirname(directory)), resolve(runtime), "Only remove this test's owned runtime directory.");
  await rm(directory, { recursive: true, force: true });
}

// Install the actual constructor registration on the light picker owner. This
// includes the production callback, rather than reproducing its focus policy.
const desktopSource = await readFile(new URL("../client/desktop-ui.ts", import.meta.url), "utf8");
const closeStart = desktopSource.indexOf('    this.picker.addEventListener("close",');
const closeEnd = desktopSource.indexOf("    this.registerCommands();", closeStart);
assert.ok(closeStart >= 0 && closeEnd > closeStart);
const installPickerClose = new Function(desktopSource.slice(closeStart, closeEnd));

const globals = ["document", "window", "Node", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "HTMLSelectElement", "HTMLDialogElement", "SVGSVGElement"];
const previous = Object.fromEntries(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
afterEach(() => { for (const key of globals) { if (previous[key]) Object.defineProperty(globalThis, key, previous[key]); else delete globalThis[key]; } });

class ModelNode {}
class ModelText extends ModelNode {
  constructor(text, document) { super(); this.textContent = String(text); this.ownerDocument = document; this.parentElement = null; }
}
class ModelElement extends ModelNode {
  constructor(tag, document) {
    super(); this.tagName = tag.toUpperCase(); this.ownerDocument = document; this.parentElement = null;
    this.childNodes = []; this.attributes = new Map(); this.dataset = {}; this.listeners = new Map();
    this.className = ""; this.type = tag === "input" ? "text" : ""; this.value = ""; this.hidden = false; this.disabled = false; this.readOnly = false; this.style = {};
    this.classList = {
      contains: name => this.className.split(/\s+/).includes(name),
      add: (...names) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...names])].join(" "); },
      remove: (...names) => { this.className = this.className.split(/\s+/).filter(name => !names.includes(name)).join(" "); },
      toggle: (name, value) => { const active = value ?? !this.classList.contains(name); this.classList[active ? "add" : "remove"](name); return active; },
    };
  }
  get children() { return Object.defineProperty(this.childNodes.filter(node => node instanceof ModelElement), "item", { value(index) { return this[index] ?? null; } }); }
  get lastElementChild() { return this.children.at(-1) ?? null; }
  get textContent() { return this.childNodes.map(node => node.textContent).join(""); }
  set textContent(text) { this.replaceChildren(new ModelText(text, this.ownerDocument)); }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  get tabIndex() { return this.attributes.has("tabindex") ? Number(this.attributes.get("tabindex")) : ["INPUT", "BUTTON", "SELECT", "TEXTAREA"].includes(this.tagName) ? 0 : -1; }
  set tabIndex(value) { this.setAttribute("tabindex", String(value)); }
  get isContentEditable() { return this.attributes.has("contenteditable") && this.attributes.get("contenteditable") !== "false"; }
  setAttribute(key, value) { this.attributes.set(key, String(value)); }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  hasAttribute(key) { return this.attributes.has(key); }
  removeAttribute(key) { this.attributes.delete(key); }
  contains(node) { return this === node || this.childNodes.some(child => child instanceof ModelElement && child.contains(node)); }
  adopt(document) { this.ownerDocument = document; for (const child of this.childNodes) { if (child instanceof ModelElement) child.adopt(document); else child.ownerDocument = document; } }
  appendChild(node) {
    if (node.parentElement) { node.parentElement.childNodes = node.parentElement.childNodes.filter(child => child !== node); }
    node.parentElement = this;
    if (node instanceof ModelElement) node.adopt(this.ownerDocument); else node.ownerDocument = this.ownerDocument;
    this.childNodes.push(node); return node;
  }
  append(...nodes) { for (const node of nodes) this.appendChild(typeof node === "string" ? new ModelText(node, this.ownerDocument) : node); }
  insertBefore(node, present) { this.appendChild(node); if (present && node !== present) { this.childNodes.pop(); this.childNodes.splice(this.childNodes.indexOf(present), 0, node); } return node; }
  replaceChildren(...nodes) { for (const child of this.childNodes) child.parentElement = null; this.childNodes = []; this.append(...nodes); }
  remove() {
    if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body;
    if (this.parentElement) this.parentElement.childNodes = this.parentElement.childNodes.filter(child => child !== this);
    this.parentElement = null;
  }
  matches(selector) {
    return selector.split(",").some(part => {
      part = part.trim();
      if (part === ":disabled") return this.disabled;
      if (part.includes(":popover-open")) return false;
      const tag = /^[a-z]+/i.exec(part)?.[0];
      if (tag && this.tagName !== tag.toUpperCase()) return false;
      const cls = /\.([\w-]+)/.exec(part)?.[1];
      if (cls && !this.classList.contains(cls)) return false;
      for (const [, key, value] of part.matchAll(/\[([\w-]+)(?:=["']?([^\]"']+)["']?)?\]/g)) {
        const present = key === "open" ? this.open : key === "hidden" ? this.hidden || this.hasAttribute(key) : this.hasAttribute(key);
        if (!present || value !== undefined && this.getAttribute(key) !== value) return false;
      }
      return true;
    });
  }
  querySelectorAll(selector) { return this.children.flatMap(child => [...child.matches(selector) ? [child] : [], ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; }
  checkVisibility() { return !this.closest("[hidden],[inert]") && this.layout !== false; }
  getClientRects() { return this.layout === false ? [] : [{}]; }
  focus(options) {
    if (this.refuseFocus || this.ownerDocument.activeElement === this) return;
    const before = this.ownerDocument.activeElement; this.ownerDocument.activeElement = this; this.focusOptions = options;
    before?.fire("blur", { relatedTarget: this }); this.fire("focus", { relatedTarget: before }); this.ownerDocument.defaultView.fire("focusin", { target: this });
  }
  scrollIntoView(options) { this.scrollOptions = options; }
  addEventListener(type, callback) { const listeners = this.listeners.get(type) ?? new Set(); listeners.add(callback); this.listeners.set(type, listeners); }
  removeEventListener(type, callback) { this.listeners.get(type)?.delete(callback); }
  fire(type, event = {}) { event.target ??= this; for (const callback of [...this.listeners.get(type) ?? []]) callback(event); }
  showModal() { this.open = true; }
  close() { this.open = false; this.fire("close"); }
}
class ModelInput extends ModelElement {}
class ModelTextArea extends ModelElement {}
class ModelSelect extends ModelElement {}
class ModelDialog extends ModelElement {
  close() {
    if (!this.ownerDocument.dialogTasks) { return super.close(); }
    if (!this.open) { return; }
    this.open = false; this.ownerDocument.dialogTasks.push(() => this.fire("close"));
  }
}
class ModelSvg extends ModelElement {}
function modelDocument() {
  const document = {
    createElement(tag) { const Constructor = { input: ModelInput, textarea: ModelTextArea, select: ModelSelect, dialog: ModelDialog }[tag] ?? ModelElement; return new Constructor(tag, this); },
    createElementNS(namespace, tag) { const element = new ModelSvg(tag, this); element.namespaceURI = namespace; return element; },
    createTextNode(text) { return new ModelText(text, this); },
    querySelectorAll(selector) { return this.body.querySelectorAll(selector); }, querySelector(selector) { return this.body.querySelector(selector); },
    getElementById(id) { return this.body.querySelectorAll("*").find(element => element.id === id) ?? null; },
  };
  document.body = document.createElement("body"); document.activeElement = document.body;
  document.defaultView = { document, listeners: new Map(), addEventListener: ModelElement.prototype.addEventListener, removeEventListener: ModelElement.prototype.removeEventListener, fire: ModelElement.prototype.fire };
  return document;
}
function environment() {
  const document = modelDocument();
  const constructors = { Node: ModelNode, HTMLElement: ModelElement, HTMLInputElement: ModelInput, HTMLTextAreaElement: ModelTextArea, HTMLSelectElement: ModelSelect, HTMLDialogElement: ModelDialog, SVGSVGElement: ModelSvg };
  for (const [key, value] of Object.entries({ ...constructors, document, window: document.defaultView })) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  return document;
}
function key(key, options = {}) { return { key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...options }; }
function pickerFixture(commands = []) {
  const document = environment(), executed = [], created = [];
  const owner = {};
  const hotkeyManager = new HotkeyManager({ dispatch: () => false });
  const picker = Object.create(DesktopUI.prototype);
  Object.assign(picker, {
    app: { hotkeyManager, vault: {rootPath: null, getAdapterOwner: () => owner}, workspace: {activeLeaf: {view: {}}}, commands: { commands: Object.fromEntries(commands.map(command => [command.id, command])), status: () => commands.map(command => ({ enabled: true, ...command })), execute: async id => executed.push(id) }, core: { isEnabled: () => true, state: () => ({ settings: { pinned: [] } }) } },
    picker: document.createElement("dialog"), input: document.createElement("input"), results: document.createElement("div"), caption: document.createElement("h2"), instructions: document.createElement("div"),
    items: [], visible: [], selection: 0, createSwitcherNote: async (...args) => created.push(args),
  });
  const errors = document.createElement("div"); errors.id = "client-errors"; document.body.append(errors, picker.picker);
  picker.picker.append(picker.caption, picker.input, picker.results, picker.instructions);
  return { document, picker, hotkeyManager, executed, created };
}

function queuedPickerFixture() {
  const f = pickerFixture(); f.document.dialogTasks = []; f.picker.app.current = true;
  const content = f.document.createElement("div"); content.tabIndex = 0; f.document.body.append(content);
  f.focuses = 0; f.picker.app.workspace = { activeLeaf: { view: { focus: () => { f.focuses++; content.focus(); } } } };
  f.content = content; installPickerClose.call(f.picker);
  f.flushClose = async () => { await Promise.resolve(); for (const task of f.document.dialogTasks.splice(0)) { task(); await Promise.resolve(); } };
  f.picker.picker.showModal(); f.picker.input.focus(); return f;
}

test("a queued palette close cannot blur and cancel the actual newly opened empty Properties draft", async () => {
  const f = queuedPickerFixture(), text = "# Empty note\r\n", file = { path: "Empty.md", extension: "md" }, root = {}, parent = {};
  const app = f.picker.app; let writes = 0;
  Object.assign(app, {
    vault: { rootPath: "picker-properties", readOnly: false, getFileByPath: path => path === file.path ? file : null }, changingVault: false,
    core: { busy: false, isEnabled: () => true, run: action => Promise.resolve().then(action) },
    metadataCache: { getDocument: () => ({ text, cache: { frontmatter: {}, errors: [] } }) },
    metadataTypeManager: { getAllProperties: () => ({}) }, fileManager: { processFrontMatter() { writes++; throw Error("An empty draft must not write"); } },
  });
  const view = app.workspace.activeLeaf.view; Object.assign(view, { containerEl: f.content, file, getEditingMode: () => "live-preview" });
  const leaf = app.workspace.activeLeaf; Object.assign(leaf, { id: "empty-note", workspace: app.workspace, parent, getRoot: () => root });
  Object.assign(app.workspace, { sessions: new Map([[file.path, { text }]]), leaves: () => [leaf], getLeafById: id => id === leaf.id ? leaf : null, isChangingFiles: false, isChangingLayout: false });
  const properties = new Properties(app); let metadata;
  metadata = new MetadataEditor(properties, () => file, { inDocument: true, onVisibilityChange: () => { metadata.contentEl.hidden = !metadata.shouldShowInDocument; } });
  view.metadataEditor = metadata; view.containerEl.append(metadata.contentEl); metadata.render(); assert.equal(metadata.contentEl.hidden, true);
  f.picker.visible = [{ action: () => app.core.run(() => properties.openAddProperty(file, view)) }];
  try {
    await f.picker.choose(0, false); const draft = metadata.nameDraft, input = draft?.input;
    assert.ok(input?.isConnected); assert.equal(f.document.activeElement, input); assert.equal(metadata.contentEl.hidden, false); assert.equal(f.document.dialogTasks.length, 1);
    await f.flushClose();
    assert.equal(metadata.nameDraft, draft, "the delayed close must not trigger the real empty-key blur cancellation");
    assert.equal(input.isConnected, true); assert.equal(f.document.activeElement, input); assert.equal(f.focuses, 0); assert.equal(writes, 0);
    f.content.focus(); assert.equal(metadata.nameDraft, null, "ordinary later blur still cancels the empty Properties draft");
    assert.equal(metadata.contentEl.hidden, true); assert.equal(writes, 0); assert.equal(app.workspace.sessions.get(file.path).text, text);
  } finally { metadata.clear(); }
});

test("a queued close preserves chosen-action focus and a later user focus outside the closed picker", async () => {
  const f = queuedPickerFixture(), target = f.document.createElement("textarea"), later = f.document.createElement("button"); f.document.body.append(target, later);
  f.picker.visible = [{ action: async () => { await Promise.resolve(); target.focus(); } }];
  await f.picker.choose(0, false); await f.flushClose(); assert.equal(f.document.activeElement, target); assert.equal(f.focuses, 0);
  f.picker.picker.showModal(); f.picker.input.focus(); f.picker.picker.close(); later.focus(); await f.flushClose();
  assert.equal(f.document.activeElement, later); assert.equal(f.focuses, 0);
});

for (const kind of ["body", "closed picker", "disconnected", "hidden", "inert", "disabled"]) {
  test(`picker cancellation retains the note fallback when focus is ${kind}`, async () => {
    const f = queuedPickerFixture(); f.picker.picker.close();
    if (kind === "body") { f.document.body.focus(); }
    else if (kind !== "closed picker") {
      const target = f.document.createElement("input"); f.document.body.append(target); target.focus();
      if (kind === "disconnected") { target.parentElement.childNodes = target.parentElement.childNodes.filter(node => node !== target); target.parentElement = null; }
      else if (kind === "hidden") { target.hidden = true; }
      else if (kind === "inert") { target.setAttribute("inert", ""); }
      else { target.disabled = true; }
    }
    await f.flushClose(); assert.equal(f.focuses, 1); assert.equal(f.document.activeElement, f.content);
  });
}

for (const kind of ["dialog", "modal", "menu", "retired app"]) {
  test(`queued picker close preserves the existing ${kind} owner guard`, async () => {
    const f = queuedPickerFixture(); f.picker.picker.close(); f.document.body.focus();
    if (kind === "retired app") { f.picker.app.current = false; }
    else { const owner = f.document.createElement(kind === "dialog" ? "dialog" : "div"); owner.className = kind === "modal" ? "modal-container" : kind; f.document.body.append(owner); if (kind === "dialog") { owner.showModal(); } }
    await f.flushClose(); assert.equal(f.focuses, 0); assert.equal(f.document.activeElement, f.document.body);
  });
}

test("Picker composition, handled events and closed owners cannot navigate, choose or create", async () => {
  const f = pickerFixture([{ id: "one", name: "One" }, { id: "two", name: "Two" }]); f.picker.openPicker("commands");
  for (const input of [key("ArrowDown", { isComposing: true }), key("ArrowUp", { isComposing: true }), key("Enter", { isComposing: true }), key("Enter", { defaultPrevented: true })]) f.picker.onPickerKeyDown(input);
  assert.equal(f.picker.selection, 0); assert.deepEqual(f.executed, []); assert.equal(f.picker.picker.open, true);
  f.picker.picker.dataset.picker = "files"; f.picker.onPickerKeyDown(key("Enter", { shiftKey: true, isComposing: true }));
  assert.deepEqual(f.created, []); assert.equal(f.picker.picker.open, true);
  f.picker.picker.close(); f.picker.onPickerKeyDown(key("Enter")); assert.deepEqual(f.executed, []);
});

test("Ordinary picker arrows wrap and Enter retains command, new-tab and explicit creation actions", async () => {
  const f = pickerFixture([{ id: "one", name: "One" }, { id: "two", name: "Two" }]); f.picker.openPicker("commands");
  f.picker.onPickerKeyDown(key("ArrowUp")); assert.equal(f.picker.selection, 1);
  f.picker.onPickerKeyDown(key("ArrowDown")); assert.equal(f.picker.selection, 0);
  f.picker.onPickerKeyDown(key("Enter")); assert.deepEqual(f.executed, ["one"]); assert.equal(f.picker.picker.open, false);
  let newTab; f.picker.picker.dataset.picker = "files"; f.picker.picker.showModal(); f.picker.visible = [{ action: async value => { newTab = value; } }];
  f.picker.onPickerKeyDown(key("Enter", { ctrlKey: true })); assert.equal(newTab, "tab");
  f.picker.picker.showModal(); f.picker.input.value = "New <literal>"; f.picker.onPickerKeyDown(key("Enter", { shiftKey: true }));
  assert.deepEqual(f.created, [["New <literal>", false]]);
});

test("Quick switcher uses native tab, split and window modifier intents without treating modified window-open as creation", async () => {
  const f = pickerFixture(), opened = []; f.picker.picker.dataset.picker = "files";
  for (const [values, expected] of [[{}, false], [{ ctrlKey: true }, "tab"], [{ ctrlKey: true, altKey: true }, "split"], [{ ctrlKey: true, altKey: true, shiftKey: true }, "window"]]) {
    f.picker.picker.showModal(); f.picker.visible = [{ action: async pane => opened.push(pane) }]; f.picker.onPickerKeyDown(key("Enter", values)); await Promise.resolve();
    assert.equal(opened.at(-1), expected);
  }
  f.picker.picker.showModal(); f.picker.input.value = "Explicit new note"; f.picker.onPickerKeyDown(key("Enter", { ctrlKey: true, shiftKey: true }));
  assert.deepEqual(f.created, [["Explicit new note", "tab"]]); assert.equal(opened.length, 4);
});

test("Quick switcher actual result rows dispatch middle-click and modifier intent once with current row ownership", async () => {
  const f = pickerFixture(), opened = []; f.picker.picker.dataset.picker = "files"; f.picker.picker.showModal();
  f.picker.items = [{ id: "file", name: "Note", path: "Note.md", detail: "Note.md", action: async pane => opened.push(pane) }]; f.picker.input.value = "Note"; f.picker.renderResults();
  const row = f.picker.results.children[0], middle = { button: 1, preventDefault() { this.prevented = true; } }; assert.equal(row.dataset.switcherPath, "Note.md"); row.fire("auxclick", middle); await Promise.resolve(); assert.equal(middle.prevented, true); assert.deepEqual(opened, ["tab"]);
  row.fire("click", { ctrlKey: true, altKey: true }); await Promise.resolve(); assert.deepEqual(opened, ["tab"], "closed owner blocks a second dispatch");
  f.picker.picker.showModal(); f.picker.renderResults(); f.picker.results.children[0].fire("click", { ctrlKey: true, altKey: true }); await Promise.resolve(); assert.deepEqual(opened, ["tab", "split"]);
});

test("Current custom, disabled, restored and plugin hotkeys are rendered from the real manager", () => {
  const f = pickerFixture([{ id: "command", name: "Command" }, { id: "plugin:run", name: "Plugin action" }]);
  f.hotkeyManager.addDefaultHotkeys("command", [{ modifiers: ["Ctrl"], key: "P" }]); f.hotkeyManager.addDefaultHotkeys("plugin:run", [{ modifiers: ["Alt"], key: "K" }]);
  f.picker.openPicker("commands");
  const labels = id => f.picker.results.children.find(row => row.dataset.commandId === id).querySelectorAll("kbd").map(node => node.textContent);
  assert.deepEqual(labels("command"), ["Ctrl+P"]); assert.deepEqual(labels("plugin:run"), ["Alt+K"]);
  f.hotkeyManager.setHotkeys("command", [{ modifiers: ["Ctrl", "Shift"], key: "L" }, { modifiers: ["Alt"], key: "Q" }]); f.picker.renderResults();
  assert.deepEqual(labels("command"), ["Ctrl+Shift+L", "Alt+Q"]);
  f.picker.input.value = "shift"; f.picker.renderResults();
  assert.equal(f.picker.visible.length, 0, "Shortcut labels remain auxiliary; the native palette matches command names.");
  f.picker.input.value = "";
  f.hotkeyManager.disableHotkeys("command"); f.picker.renderResults(); assert.deepEqual(labels("command"), []);
  f.hotkeyManager.removeHotkeys("command"); f.picker.renderResults(); assert.deepEqual(labels("command"), ["Ctrl+P"]);
  f.hotkeyManager.removeDefaultHotkeys("plugin:run"); f.picker.renderResults(); assert.deepEqual(labels("plugin:run"), []);
});

test("Longest accepted plugin shortcut remains literal and has bounded wrapping group/pill contracts", async () => {
  const f = pickerFixture([{ id: "plugin:long", name: "Plugin long key" }]);
  const longKey = "VeryLongPluginKey".padEnd(64, "X");
  f.hotkeyManager.addDefaultHotkeys("plugin:long", [{ modifiers: ["Ctrl", "Alt", "Shift"], key: longKey }, { modifiers: ["Ctrl"], key: "Q" }]);
  f.picker.openPicker("commands");
  const labels = f.picker.results.querySelectorAll("kbd").map(node => node.textContent);
  assert.deepEqual(labels, ["Ctrl+Alt+Shift+" + longKey, "Ctrl+Q"]);
  assert.equal(f.picker.results.querySelector(".suggestion-hotkeys").title, labels.join(" / "));

  // Default verification reads the merged production stylesheet. The component
  // owner can select its not-yet-merged private fragment for focused checks.
  const cssPath = process.env.SLOPSIDIAN_PICKER_CSS ?? fileURLToPath(new URL("../src/RonSijm.Slopsidian/wwwroot/app.css", import.meta.url));
  const { code } = await transform(await readFile(cssPath, "utf8"), { loader: "css", logLevel: "silent" });
  const declarations = name => {
    const block = code.match(new RegExp("^#desktop-picker \\." + name + "\\s*\\{([^}]+)\\}", "m"))?.[1];
    assert.ok(block, "The merged picker must declare its base " + name + " layout.");
    return new Map(block.split(";").flatMap(part => { const colon = part.indexOf(":"); return colon < 0 ? [] : [[part.slice(0, colon).trim(), part.slice(colon + 1).trim()]]; }));
  };
  const group = declarations("suggestion-hotkeys"), pill = declarations("suggestion-hotkey");
  for (const [name, style] of [["group", group], ["pill", pill]]) {
    const bound = style.get("max-inline-size") ?? style.get("max-width") ?? "";
    assert.match(bound, /^\d+(?:\.\d+)?%$/, name + " must fit its available inline size.");
    assert.ok(Number.parseFloat(bound) > 0 && Number.parseFloat(bound) <= 100);
    assert.equal(Number.parseFloat(style.get("min-inline-size") ?? style.get("min-width")), 0, name + " must be able to shrink below its long token's intrinsic width.");
  }
  assert.ok(Number.parseFloat(group.get("flex-shrink")) > 0, "The group must yield space rather than force clipping.");
  assert.match(pill.get("white-space") ?? "", /^(normal|pre-wrap|break-spaces)$/, "A long accepted key must be able to wrap.");
  assert.match(pill.get("overflow-wrap") ?? "", /^(anywhere|break-word)$/, "An unbroken key token must have a wrapping opportunity.");
});

test("Picker instruction modes are honest and result options preserve input focus and stale-row refusal", () => {
  const f = pickerFixture([{ id: "workspace:save-file", name: "Save file" }]); f.picker.openPicker("commands");
  assert.match(f.picker.instructions.textContent, /run command/); assert.doesNotMatch(f.picker.instructions.textContent, /Ctrl\+Enter|Shift\+Enter|create/);
  const row = f.picker.results.children[0]; assert.equal(row.tabIndex, -1); const down = key("", { button: 0 }); row.fire("mousedown", down);
  assert.equal(down.defaultPrevented, true); assert.equal(f.document.activeElement, f.picker.input);
  f.picker.renderResults(); row.fire("click", { ctrlKey: false }); assert.deepEqual(f.executed, []);
  f.picker.openPicker("pane"); assert.match(f.picker.instructions.textContent, /run action/); assert.doesNotMatch(f.picker.instructions.textContent, /create|new tab/);
  renderPickerInstructions(f.picker.instructions, "files"); assert.match(f.picker.instructions.textContent, /Ctrl\+Enter.*new tab/); assert.match(f.picker.instructions.textContent, /Shift\+Enter.*create/);
});

test("Literal highlighting preserves ranking, complete labels, file paths and selection ownership", () => {
  const f = pickerFixture([{ id: "long", name: "Open daily note" }, { id: "short", name: "Open note" }, { id: "literal", name: "<img src=x onerror=alert(1)>" }]);
  f.picker.openPicker("commands"); f.picker.input.value = "open note"; f.picker.renderResults();
  assert.deepEqual(f.picker.visible.map(item => item.id), ["short", "long"]);
  assert.deepEqual(f.picker.results.children[0].querySelectorAll(".suggestion-highlight").map(node => node.textContent), ["Open", "note"]);
  f.picker.input.value = "<img"; f.picker.renderResults(); const literal = f.picker.results.children[0];
  assert.equal(literal.querySelector(".suggestion-title").textContent, "<img src=x onerror=alert(1)>"); assert.equal(literal.querySelectorAll("img,script").length, 0);
  f.picker.picker.dataset.picker = "files"; f.picker.items = [{ id: "path", name: "Note", path: "Folder/Note.md", detail: "Folder/Note.md", action: async () => {} }];
  f.picker.input.value = "folder note"; f.picker.renderResults();
  assert.equal(f.picker.results.children[0].querySelector(".suggestion-note").textContent, "Folder/Note.md"); assert.equal(f.picker.input.getAttribute("aria-activedescendant"), "desktop-suggestion-0");
});

test("Unicode folded matches stay on original code points and overlapping words merge safely", () => {
  const document = environment(), target = document.createElement("div"), text = "İ 😀 <b>literal</b>";
  const ranges = pickerMatchRanges(text, "i 😀"); appendPickerText(target, text, ranges);
  assert.equal(target.textContent, text); assert.deepEqual(target.querySelectorAll(".suggestion-highlight").map(node => node.textContent), ["İ", "😀"]);
  assert.deepEqual(pickerMatchRanges("banana", "ban ana"), [[0, 4]]); assert.deepEqual(pickerMatchRanges("name", "missing"), []);
  const split = document.createElement("span"), combined = "Name Folder/Name.md"; appendPickerText(split, "Folder/Name.md", pickerMatchRanges(combined, "folder"), 5);
  assert.equal(split.textContent, "Folder/Name.md"); assert.equal(split.querySelector(".suggestion-highlight").textContent, "Folder");
});

test("Shared Modal exposes a compact labelled X and focuses an available editable input after onOpen", () => {
  const document = environment(), before = document.createElement("button"); document.body.append(before); before.focus();
  const modal = new Modal({}); let input;
  modal.onOpen = () => { input = document.createElement("input"); modal.contentEl.append(input); }; modal.open();
  const close = modal.modalEl.querySelector(".modal-close-button"); assert.equal(close.type, "button"); assert.equal(close.getAttribute("aria-label"), "Close dialog");
  assert.equal(close.classList.contains("clickable-icon"), true); assert.equal(close.textContent, ""); assert.equal(close.querySelector("svg").getAttribute("aria-hidden"), "true");
  assert.equal(document.activeElement, input); assert.deepEqual(input.focusOptions, { preventScroll: true });
  close.fire("click"); assert.equal(modal.isOpen, false); assert.equal(document.activeElement, before);
});

test("Modal initial focus skips unavailable/readonly/negative stops and respects autofocus and explicit onOpen focus", () => {
  const document = environment(), modal = new Modal({}); let available;
  modal.onOpen = () => {
    for (const configure of [node => { node.disabled = true; }, node => { node.hidden = true; }, node => { node.readOnly = true; }, node => { node.tabIndex = -1; }, node => { node.setAttribute("inert", ""); }, node => { node.layout = false; }]) { const node = document.createElement("input"); configure(node); modal.contentEl.append(node); }
    available = document.createElement("textarea"); modal.contentEl.append(available);
  }; modal.open(); assert.equal(document.activeElement, available); modal.close();
  const explicit = new Modal({}); let button; explicit.onOpen = () => { const input = document.createElement("input"); button = document.createElement("button"); explicit.contentEl.append(input, button); button.focus(); };
  explicit.open(); assert.equal(document.activeElement, button); explicit.close();
  const autofocus = new Modal({}); autofocus.onOpen = () => { const input = document.createElement("input"); button = document.createElement("button"); button.setAttribute("autofocus", ""); autofocus.contentEl.append(input, button); };
  autofocus.open(); assert.equal(document.activeElement, button); autofocus.close();
});

test("Nested, self-closing and failed onOpen dialogs retain focus/disposal ownership without backdrop dismissal", () => {
  const document = environment(), parent = new Modal({}), child = new Modal({}); let childInput;
  child.onOpen = () => { childInput = document.createElement("input"); child.contentEl.append(childInput); };
  parent.onOpen = () => { parent.contentEl.append(document.createElement("input")); child.open(); };
  parent.open(); assert.equal(document.activeElement, childInput); assert.equal(parent.isOpen, true);
  parent.containerEl.fire("click", { target: parent.containerEl }); assert.equal(parent.isOpen, true);
  child.close(); parent.close(); assert.ok([...document.defaultView.listeners.values()].every(listeners => !listeners.size));
  const closed = new Modal({}); closed.onOpen = () => { closed.contentEl.append(document.createElement("input")); closed.close(); }; closed.open(); assert.equal(closed.isOpen, false); assert.equal(document.activeElement, document.body);
  const failed = new Modal({}); failed.onOpen = () => { throw new Error("Open failed"); }; assert.throws(() => failed.open(), /Open failed/); assert.equal(failed.isOpen, false);
  assert.ok([...document.defaultView.listeners.values()].every(listeners => !listeners.size));
});

test("A read-only review without an editable field keeps dialog focus and its actions unchanged", () => {
  const document = environment(), modal = new Modal({}); let preview, apply;
  modal.onOpen = () => {
    preview = document.createElement("textarea"); preview.readOnly = true; preview.value = "Exact review text";
    apply = document.createElement("button"); apply.disabled = true; apply.textContent = "Apply";
    modal.contentEl.append(preview, apply);
  };
  modal.open(); assert.equal(document.activeElement, modal.modalEl); assert.equal(preview.value, "Exact review text"); assert.equal(apply.disabled, true);
  modal.close(); assert.equal(preview.value, "Exact review text"); assert.equal(apply.disabled, true);
});

test("Modal initial focus uses the adopted active document and keeps existing keyboard trapping/restoration", () => {
  const original = environment(), modal = new Modal({}), active = modelDocument(); let input;
  globalThis.window = active.defaultView;
  const before = active.createElement("button"); active.body.append(before); before.focus();
  modal.onOpen = () => { input = active.createElement("input"); modal.contentEl.append(input); }; modal.open();
  assert.equal(modal.modalEl.ownerDocument, active); assert.equal(active.activeElement, input); assert.equal(original.activeElement, original.body);
  const tab = key("Tab"); active.defaultView.fire("keydown", tab); assert.equal(tab.defaultPrevented, true); assert.equal(active.activeElement, modal.modalEl.querySelector(".modal-close-button"));
  modal.close(); assert.equal(active.activeElement, before); assert.ok([...active.defaultView.listeners.values()].every(listeners => !listeners.size));
});

test("palette inventory, native name matching and pin/recent precedence retain current shortcut auxiliaries", async () => {
  const commands = [{id: "z", name: "Zed"}, {id: "r", name: "Recent"}, {id: "short", name: "Open note"}, {id: "long", name: "Open daily note"}, {id: "disabled", name: "Disabled", enabled: false}];
  const f = pickerFixture(commands), app = f.picker.app; app.vault.rootPath = "palette";
  app.core.state = () => ({settings: {pinned: ["z", "long"]}}); let recent = ["r"]; app.loadLocalStorage = () => recent; app.saveLocalStorage = (_key, value) => {recent = value;};
  f.hotkeyManager.addDefaultHotkeys("short", [{modifiers: ["Ctrl"], key: "Q"}]);
  f.picker.openPicker("commands"); assert.deepEqual(f.picker.visible.map(item => item.id), ["z", "long", "r", "short"]);
  assert.equal(f.picker.results.children[0].dataset.pinned, "true");
  f.picker.input.value = "open note"; f.picker.renderResults(); assert.deepEqual(f.picker.visible.map(item => item.id), ["short", "long"]);
  f.picker.input.value = "Ctrl+Q"; f.picker.renderResults(); assert.equal(f.picker.visible.length, 0);
  f.picker.input.value = "open note"; f.picker.renderResults(); await f.picker.choose(0, false); assert.deepEqual(f.executed, ["short"]); assert.deepEqual(recent, ["short", "r"]);
});
test("palette retained results refuse replacement command, source owner, active view and persistence reentrancy", async () => {
  for (const change of [
    f => {f.picker.app.commands.commands.run = {id: "run", name: "Replacement"};},
    f => {f.picker.app.vault.getAdapterOwner = () => ({});},
    f => {f.picker.app.workspace.activeLeaf.view = {};},
    f => {f.picker.app.vault.rootPath = "different";},
    f => {f.document.defaultView.closed = true;},
  ]) {
    const f = pickerFixture([{id: "run", name: "Run"}]); f.picker.openPicker("commands"); const offered = f.picker.items[0]; change(f);
    await assert.rejects(offered.action(false), /changed context/); assert.deepEqual(f.executed, []);
  }
  const f = pickerFixture([{id: "run", name: "Run"}]); f.picker.app.vault.rootPath = "palette";
  f.picker.app.loadLocalStorage = () => []; f.picker.app.saveLocalStorage = () => {f.picker.app.workspace.activeLeaf.view = {};};
  f.picker.openPicker("commands"); await assert.rejects(f.picker.items[0].action(false), /context changed/); assert.deepEqual(f.executed, []);
});
test("palette editor result retains exact source, selection and file identity through public execution", async () => {
  for (const change of [editor => {editor.editor.cm.state = {...editor.editor.cm.state, doc: {}};}, editor => {editor.editor.cm.state = {...editor.editor.cm.state, selection: {}};}, editor => {editor.file = {path: "Replacement.md"};}]) {
    const f = pickerFixture([{id: "edit", name: "Editor action", editorCallback() {}}]), file = {path: "Source.md"};
    const editor = {editor: {cm: {state: {doc: {}, selection: {}}}}, file}; f.picker.app.workspace.activeEditor = editor;
    f.picker.app.vault.getFileByPath = path => path === file.path ? file : null; f.picker.openPicker("commands"); const offered = f.picker.items[0]; change(editor);
    await assert.rejects(offered.action(false), /changed context/); assert.deepEqual(f.executed, []);
  }
});
test("palette Tab is contained while composed/default-handled keys retain their existing policy", () => {
  const f = pickerFixture([{id: "run", name: "Run"}]); f.picker.openPicker("commands");
  const tab = key("Tab"); f.picker.onPickerKeyDown(tab); assert.equal(tab.defaultPrevented, true); assert.equal(f.document.activeElement, f.picker.input);
  const composed = key("Tab", {isComposing: true}); f.picker.onPickerKeyDown(composed); assert.equal(composed.defaultPrevented, false);
});
test("palette category prefixes retain the complete literal label and original match offsets", () => {
  const f = pickerFixture([{id: "format", name: "Editor: Bold Ω"}]); f.picker.openPicker("commands");
  f.picker.input.value = "bold"; f.picker.renderResults();
  const title = f.picker.results.querySelector(".suggestion-title");
  assert.equal(title.textContent, "Editor: Bold Ω"); assert.equal(title.querySelector(".suggestion-prefix").textContent, "Editor: ");
  assert.deepEqual(title.querySelectorAll(".suggestion-highlight").map(node => node.textContent), ["Bold"]);
});

test("generic palette actions retain the pre-inventory document and selection lease", async () => {
  for (const phase of ["during-inventory", "after-offer"]) {
    const f = pickerFixture([{id: "format", name: "Format", checkCallback: () => true}]), file = {path: "Source.md"};
    const editor = {editor: {cm: {state: {doc: {}, selection: {}}}}, file}; f.picker.app.workspace.activeEditor = editor;
    f.picker.app.vault.getFileByPath = path => path === file.path ? file : null;
    const status = f.picker.app.commands.status;
    if (phase === "during-inventory") f.picker.app.commands.status = () => {editor.editor.cm.state = {...editor.editor.cm.state, doc: {}}; return status();};
    f.picker.openPicker("commands"); const offered = f.picker.items[0];
    if (phase === "after-offer") editor.editor.cm.state = {...editor.editor.cm.state, selection: {}};
    let error; try {await offered.action(false);} catch (issue) {error = issue;}
    assert.deepEqual(f.executed, [], phase + " must not retarget a generic editor command"); assert.match(error?.message ?? "", /changed context/);
  }
});
