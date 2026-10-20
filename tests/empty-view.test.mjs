import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { inspect } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const originalDocument = globalThis.document;
let directory, EmptyView, Events, Vault, HotkeyManager;
const fixtures = [];
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/empty-view-tests-"));
  const outfile = join(directory, "empty.mjs");
  // Real EmptyView, View/Component lifecycle, vault snapshots, events and hotkey formatting.
  // SVG/catalog loading and error UI are document boundaries, not layout or native-input emulation.
  await build({ stdin: { contents: 'export { EmptyView } from "./client/views"; export { Events } from "./client/events"; export { Vault } from "./client/vault"; export { HotkeyManager } from "./client/hotkeys";', resolveDir: root },
    outfile, bundle: true, platform: "node", format: "esm", logLevel: "silent", plugins: [{ name: "empty-view-document-boundaries", setup(builder) {
      builder.onResolve({ filter: /^\.\/(dom|icons)$/ }, args => ({ path: args.path.slice(2), namespace: "empty-view-document-boundaries" }));
      builder.onLoad({ filter: /.*/, namespace: "empty-view-document-boundaries" }, args => ({ contents: args.path === "dom"
        ? 'export function reportError(error){globalThis.document.errors.push(error)} export function element(id){return document.getElementById(id)}'
        : 'export function getIcon(){return null} export function addIcon(){} export function icon(name){const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.dataset.icon=name;svg.setAttribute("aria-hidden","true");return svg} export function iconButton(name,label,action){const button=document.createElement("button");button.append(icon(name));button.addEventListener("click",action);return button}' }));
    } }] });
  ({ EmptyView, Events, Vault, HotkeyManager } = await import(pathToFileURL(outfile).href));
});
afterEach(async () => {
  for (const fixture of fixtures.splice(0)) {
    await fixture.view.closeView();
    assert.deepEqual(fixture.main.errors, []);
    assert.equal(fixture.coreListeners.size, 0);
    assert.equal(fixture.vaultListeners.size, 0);
    assert.equal(fixture.workspaceListeners.size, 0);
    assert.equal(fixture.configurationListeners.size, 0);
  }
  globalThis.document = originalDocument;
});
after(async () => {
  if (directory) {
    assert.equal(resolve(dirname(directory)), resolve(root, ".runtime"));
    assert.match(directory.slice(dirname(directory).length + 1), /^empty-view-tests-[^\\/]+$/);
    await rm(directory, { recursive: true, force: true });
  }
});

class Element extends EventTarget {
  constructor(doc, tag) {
    super(); this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.children = []; this.parentElement = null;
    this.dataset = {}; this.attrs = new Map(); this.className = ""; this.disabled = false; this.hidden = false; this.type = ""; this._text = "";
  }
  [inspect.custom]() { return `<${this.tagName.toLowerCase()}${this.dataset.emptyCommand ? ` data-empty-command="${this.dataset.emptyCommand}"` : ""}>`; }
  get classList() { return { add: (...names) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...names])].join(" "); }, contains: name => this.className.split(/\s+/).includes(name) }; }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(""); }
  set textContent(value) { this.replaceChildren(); this._text = String(value); }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  adopt(doc) { this.ownerDocument = doc; this.children.forEach(child => child.adopt(doc)); }
  append(...nodes) { nodes.forEach(node => this.insertBefore(node, null)); }
  appendChild(node) { this.append(node); return node; }
  insertBefore(node, reference) {
    if (node === reference) return node;
    if (reference && reference.parentElement !== this) throw Error("Reference is not a child");
    // Real DOM insertion moves a connected node; it does not synthesize blur/focus.
    if (node.parentElement) node.parentElement.children.splice(node.parentElement.children.indexOf(node), 1);
    node.parentElement = this; node.adopt(this.ownerDocument);
    this.children.splice(reference ? this.children.indexOf(reference) : this.children.length, 0, node); return node;
  }
  replaceChildren(...nodes) { [...this.children].forEach(child => child.remove()); this._text = ""; this.append(...nodes); }
  remove() {
    if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body;
    if (this.parentElement) this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1);
    this.parentElement = null;
  }
  focus(options) {
    if (this.disabled || !this.isConnected) return;
    this.ownerDocument.activeElement = this; this.focusOptions = options;
    for (let node = this; node; node = node.parentElement) node.dispatchEvent(new Event("focusin"));
  }
  querySelectorAll(selector) {
    const match = node => selector[0] === "." ? node.classList.contains(selector.slice(1)) : node.tagName === selector.toUpperCase();
    return this.children.flatMap(child => [...(match(child) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
class Document {
  constructor() { this.errors = []; this.body = new Element(this, "body"); this.activeElement = this.body; }
  createElement(tag) { return new Element(this, tag); }
  createElementNS(_namespace, tag) { return new Element(this, tag); }
}
function tracked(emitter) {
  const references = new Set(), on = emitter.on.bind(emitter), offref = emitter.offref.bind(emitter);
  emitter.on = (...args) => { const reference = on(...args); references.add(reference); return reference; };
  emitter.offref = reference => { references.delete(reference); offref(reference); };
  return references;
}
const fileEntry = path => ({ path, name: path.split("/").at(-1), basename: path.replace(/\.[^.]+$/, ""), extension: path.split(".").at(-1), stat: { mtime: 1, ctime: 1, size: 10 } });
async function fixture({ files = ["Welcome.md"], folders = [], enabled = ["bases", "canvas"], readOnly = false } = {}) {
  const main = new Document(); globalThis.document = main;
  const vault = new Vault(async () => {});
  vault.setSnapshot({ root: "owned-vault", name: "Owned vault", files: files.map(fileEntry), folders, readOnly });
  const core = Object.assign(new Events(), { enabled: new Set(enabled), busy: false, isEnabled(id) { return this.enabled.has(id); } });
  const workspace = Object.assign(new Events(), { isChangingFiles: false, activeLeaf: null, activations: [], setActiveLeaf(leaf, options) { this.activeLeaf = leaf; this.activations.push(options); } });
  const configurationListeners = new Set();
  const registry = Object.fromEntries(["workspace:new-file", "bases:new-file", "canvas:new-file", "switcher:open"].map(id => [id, { id }]));
  const available = new Set(Object.keys(registry)), calls = [];
  const commands = { commands: registry, isRunnable: id => Boolean(registry[id]) && available.has(id), executeCommandById: id => { calls.push({ id, leaf: workspace.activeLeaf, root: vault.rootPath }); return true; } };
  const hotkeyManager = new HotkeyManager(() => false);
  hotkeyManager.addDefaultHotkeys("workspace:new-file", [{ modifiers: ["Mod"], key: "n" }]);
  hotkeyManager.addDefaultHotkeys("switcher:open", [{ modifiers: ["Mod"], key: "o" }]);
  const app = { vault, core, workspace, hotkeyManager, commands, changingVault: false, configuration: { watch(id, callback) { assert.equal(id, "hotkeys"); configurationListeners.add(callback); return () => configurationListeners.delete(callback); } } };
  workspace.app = app;
  const leaf = { workspace, containerEl: main.createElement("div"), view: null };
  main.body.append(leaf.containerEl);
  const view = new EmptyView(leaf); leaf.view = view; leaf.containerEl.append(view.containerEl); workspace.activeLeaf = leaf;
  const coreListeners = tracked(core), vaultListeners = tracked(vault), workspaceListeners = tracked(workspace);
  const value = { main, vault, core, workspace, app, leaf, view, registry, available, calls, configurationListeners, coreListeners, vaultListeners, workspaceListeners,
    buttons: () => view.contentEl.querySelectorAll("button"), button: id => view.contentEl.querySelectorAll("button").find(button => button.dataset.emptyCommand === id),
    snapshot(options = {}) { vault.setSnapshot({ root: vault.rootPath, name: "Owned vault", files: vault.getFiles().map(file => fileEntry(file.path)), readOnly: vault.readOnly, ...options }); },
    hotkeysChanged() { configurationListeners.forEach(callback => callback({ id: "hotkeys" })); },
  };
  fixtures.push(value); await view.openView(); return value;
}
const click = button => button.dispatchEvent(new Event("click"));
const ids = fixture => fixture.buttons().map(button => button.dataset.emptyCommand);

test("a nonempty default vault exposes the observed four native icon actions without a heading or palette action", async () => {
  const f = await fixture();
  assert.equal(f.view.getViewType(), "empty"); assert.equal(f.view.getDisplayText(), "New tab");
  assert.deepEqual(ids(f), ["workspace:new-file", "bases:new-file", "canvas:new-file", "switcher:open"]);
  assert.equal(f.view.contentEl.querySelector("h2"), null);
  assert.deepEqual(f.buttons().map(button => button.querySelector(".text-button-label").textContent), ["New note", "New base", "New canvas", "Go to file"]);
  assert.deepEqual(f.buttons().map(button => button.querySelector("svg").dataset.icon), ["lucide-square-pen", "lucide-layout-list", "lucide-layout-dashboard", "lucide-search"]);
  for (const button of f.buttons()) {
    assert.equal(button.type, "button"); assert.equal(button.disabled, false);
    assert.equal(button.getAttribute("aria-label"), button.querySelector(".text-button-label").textContent);
    assert.equal(button.dataset.tooltip, button.getAttribute("aria-label"));
    assert.equal(button.title, undefined, "Renderer tooltip eligibility controls compact labels without a duplicate native title");
    assert.equal(button.querySelector("svg").getAttribute("aria-hidden"), "true");
  }
  assert.equal(f.button("workspace:new-file").querySelector(".empty-state-hotkey").textContent, "Ctrl+N");
  assert.equal(f.button("bases:new-file").querySelector(".empty-state-hotkey").hidden, true);
});

test("a clean vault hides Go to file; file and folder snapshots update that action without replacing other controls", async () => {
  const f = await fixture({ files: [] }), note = f.button("workspace:new-file");
  assert.deepEqual(ids(f), ["workspace:new-file", "bases:new-file", "canvas:new-file"]);
  f.snapshot({ files: [fileEntry("Created.md")] }); assert.ok(f.button("switcher:open"));
  f.snapshot({ files: [], folders: ["Folder"] }); assert.ok(f.button("switcher:open"), "the original vault isEmpty also counts folders");
  f.snapshot({ files: [], folders: [] }); assert.equal(f.button("switcher:open"), undefined);
  assert.equal(f.button("workspace:new-file"), note);
});

test("core changes preserve surviving controls and focus, and give removed focused actions a nearby enabled target", async () => {
  const f = await fixture(), go = f.button("switcher:open"), note = f.button("workspace:new-file");
  go.focus(); f.core.enabled.delete("bases"); f.core.trigger("changed");
  assert.equal(f.main.activeElement, go); assert.equal(f.button("workspace:new-file"), note);
  f.core.enabled.add("bases"); f.core.trigger("changed"); assert.equal(f.main.activeElement, go);
  const canvas = f.button("canvas:new-file"); canvas.focus(); f.core.enabled.delete("canvas"); f.core.trigger("changed");
  assert.equal(f.main.activeElement, go); assert.equal(go.focusOptions.preventScroll, true);
  click(canvas); assert.equal(f.calls.length, 0);
});

test("read-only snapshots disable every writing action dynamically while keeping file navigation available", async () => {
  const f = await fixture(), note = f.button("workspace:new-file"); note.focus();
  f.snapshot({ readOnly: true });
  assert.equal(f.main.activeElement, f.button("switcher:open"));
  for (const id of ["workspace:new-file", "bases:new-file", "canvas:new-file"]) {
    const button = f.button(id); assert.equal(button.disabled, true); button.disabled = false; click(button);
  }
  assert.equal(f.calls.length, 0);
  click(f.button("switcher:open")); assert.equal(f.calls.at(-1).id, "switcher:open");
  f.snapshot({ readOnly: false }); assert.equal(f.button("workspace:new-file"), note); assert.equal(note.disabled, false);
});

test("command availability is authoritative at input time, including enabled plugins with an unavailable command", async () => {
  const f = await fixture(), base = f.button("bases:new-file");
  f.available.delete("bases:new-file"); f.core.trigger("changed"); assert.equal(base.disabled, true);
  base.disabled = false; click(base); assert.equal(f.calls.length, 0);
  f.available.add("bases:new-file"); f.core.trigger("changed"); click(base);
  assert.equal(f.calls.at(-1).id, "bases:new-file");
  delete f.registry["workspace:new-file"]; f.workspace.trigger("layout-change"); assert.equal(f.button("workspace:new-file").disabled, true);
});

test("Web viewer appears only with its enabled implementation and real command, and removed controls become inert", async () => {
  const f = await fixture(); f.core.enabled.add("webviewer"); f.core.trigger("changed");
  assert.equal(f.button("webviewer:open"), undefined);
  f.registry["webviewer:open"] = { id: "webviewer:open" }; f.available.add("webviewer:open"); f.core.trigger("changed");
  const web = f.button("webviewer:open"); assert.ok(web); assert.equal(web.querySelector("svg").dataset.icon, "lucide-globe-2");
  click(web); assert.equal(f.calls.at(-1).id, "webviewer:open");
  const count = f.calls.length; delete f.registry["webviewer:open"]; f.core.trigger("changed"); click(web); assert.equal(f.calls.length, count);
});

test("vault root identity prevents an old view from acting in a different vault or a later same-path vault", async () => {
  const f = await fixture(), note = f.button("workspace:new-file");
  f.snapshot({ root: "different-vault", files: [fileEntry("Other.md")] });
  assert.equal(note.disabled, true); note.disabled = false; click(note); assert.equal(f.calls.length, 0);
  f.snapshot({ root: "owned-vault" }); note.disabled = false; click(note); assert.equal(f.calls.length, 0);
});

test("vault/core/file transitions are checked again even if a retained control was not refreshed", async () => {
  const f = await fixture(), note = f.button("workspace:new-file");
  for (const [owner, key] of [[f.app, "changingVault"], [f.core, "busy"], [f.workspace, "isChangingFiles"]]) {
    owner[key] = true; click(note); assert.equal(f.calls.length, 0); owner[key] = false;
  }
  click(note); assert.equal(f.calls.length, 1);
});

test("detached, reparented and replaced-owner controls cannot activate a leaf or run commands", async () => {
  const f = await fixture(), note = f.button("workspace:new-file"), list = note.parentElement;
  note.remove(); click(note); f.main.body.append(note); click(note); list.append(note);
  const owner = f.leaf.view; f.leaf.view = {}; click(note); f.leaf.view = owner;
  const content = list.parentElement; f.main.body.append(list); click(note); content.append(list);
  const parent = f.view.containerEl.parentElement; f.main.body.append(f.view.containerEl); click(note); parent.append(f.view.containerEl);
  assert.equal(f.calls.length, 0); assert.equal(f.workspace.activations.length, 0);
});

test("saved and unsaved hotkey overrides refresh from the manager without replacing focused buttons", async () => {
  const f = await fixture(), note = f.button("workspace:new-file"), hint = note.querySelector(".empty-state-hotkey");
  note.focus(); f.app.hotkeyManager.setHotkeys("workspace:new-file", [{ modifiers: ["Alt"], key: "j" }]); f.hotkeysChanged();
  assert.equal(hint.textContent, "Alt+J"); assert.equal(f.main.activeElement, note); assert.equal(f.button("workspace:new-file"), note);
  f.app.hotkeyManager.disableHotkeys("workspace:new-file"); f.view.contentEl.querySelector(".empty-state-action-list").dispatchEvent(new Event("pointerenter"));
  assert.equal(hint.hidden, true); assert.equal(hint.textContent, "");
  f.app.hotkeyManager.removeHotkeys("workspace:new-file"); note.focus(); assert.equal(hint.textContent, "Ctrl+N"); assert.equal(hint.hidden, false);
});

test("adopted view focus belongs to its current document and updates never steal focus outside the action list", async () => {
  const f = await fixture(), popup = new Document(), outside = f.main.createElement("input"); f.main.body.append(outside); outside.focus();
  popup.body.append(f.leaf.containerEl); f.view.onWindowMoved(popup);
  const canvas = f.button("canvas:new-file"); canvas.focus(); f.core.enabled.delete("canvas"); f.core.trigger("changed");
  assert.equal(popup.activeElement, f.button("switcher:open")); assert.equal(f.main.activeElement, outside);
  const other = popup.createElement("input"); popup.body.append(other); other.focus();
  f.core.enabled.delete("bases"); f.core.trigger("changed"); assert.equal(popup.activeElement, other);
});

test("an action selects its owning leaf before invoking the existing command", async () => {
  const f = await fixture(); f.workspace.activeLeaf = { unrelated: true };
  click(f.button("workspace:new-file"));
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].leaf, f.leaf); assert.equal(f.calls[0].root, "owned-vault");
  assert.deepEqual(f.workspace.activations, [{ focus: false }]);
});

test("synchronous leaf-activation listeners cannot leave an action running after its control was removed", async () => {
  const f = await fixture(), note = f.button("workspace:new-file");
  f.workspace.setActiveLeaf = leaf => { f.workspace.activeLeaf = leaf; note.remove(); };
  click(note); assert.equal(f.calls.length, 0);
});

test("close disposes every watcher and detached control listener; reopening creates one fresh owned set", async () => {
  const f = await fixture(), note = f.button("workspace:new-file"), list = note.parentElement;
  assert.equal(f.coreListeners.size, 1); assert.equal(f.configurationListeners.size, 1);
  await f.view.closeView();
  assert.equal(f.coreListeners.size, 0); assert.equal(f.vaultListeners.size, 0); assert.equal(f.workspaceListeners.size, 0); assert.equal(f.configurationListeners.size, 0);
  f.leaf.containerEl.append(f.view.containerEl); list.append(note); click(note); f.core.trigger("changed");
  assert.equal(f.calls.length, 0);
  await f.view.openView(); assert.equal(f.coreListeners.size, 1); assert.equal(f.configurationListeners.size, 1);
  const fresh = f.button("workspace:new-file"); assert.notEqual(fresh, note); click(note); assert.equal(f.calls.length, 0);
  click(fresh); assert.equal(f.calls.length, 1);
});
