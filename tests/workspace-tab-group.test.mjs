import assert from "node:assert/strict";
import { before, after, beforeEach, afterEach, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { root } from "./host.mjs";
let directory, api, doc;
const globals = new Map(), settle = () => new Promise(resolve => setImmediate(resolve));
class Style {
  fields = new Map();
  getPropertyValue(name) { return this.fields.get(name)?.value ?? ""; }
  getPropertyPriority(name) { return this.fields.get(name)?.priority ?? ""; }
  setProperty(name, value, priority = "") { this.fields.set(name, { value, priority }); }
  removeProperty(name) { this.fields.delete(name); }
}
class Element {
  children = []; listeners = new Map(); attributes = new Map(); dataset = {}; classes = new Set(); style = new Style(); disabled = false; hidden = false; clientWidth = 900; offsetWidth = 700; scrollLeft = 0;
  constructor(tag, ownerDocument) { this.tagName = tag; this.ownerDocument = ownerDocument; }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  get classList() { return { add: (...values) => values.forEach(v => this.classes.add(v)), remove: (...values) => values.forEach(v => this.classes.delete(v)), contains: v => this.classes.has(v), toggle: (v, yes) => yes ? this.classes.add(v) : this.classes.delete(v) }; }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  append(...children) { for (const child of children) { child.remove(); child.parentElement = this; const adopt = e => { e.ownerDocument = this.ownerDocument; e.children.forEach(adopt); }; adopt(child); this.children.push(child); } }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(e => e !== this); this.parentElement = null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  addEventListener(type, callback) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), callback]); }
  fire(type, event = {}) { if (type === "click" && this.disabled) return; event.preventDefault ??= () => {}; for (const listener of this.listeners.get(type) ?? []) listener(event); }
  focus() { this.ownerDocument.activeElement = this; }
  checkVisibility() { return this.isConnected && !this.hidden && (!this.parentElement || this.parentElement.checkVisibility()); }
  getBoundingClientRect() { return { width: this.offsetWidth, right: 140, bottom: 56 }; }
}
function makeDocument() { const d = { defaultView: { closed: false }, createElement: tag => new Element(tag, d), activeElement: null }; d.body = d.createElement("body"); return d; }
before(async () => {
  for (const key of ["document", "tabGroupErrors"]) globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  directory = await mkdtemp(join(root, ".runtime/workspace-tab-group-tests-")); const outfile = join(directory, "bundle.mjs");
  const stubs = {
    "./dom": "export const reportError=e=>tabGroupErrors.push(e);",
    "./icons": "export function iconButton(name,label,action){const e=document.createElement('button');e.title=label;e.addEventListener('click',action);return e}",
    "./vault": "export class TAbstractFile{constructor(vault,path){this.vault=vault;this.path=path;this.parent={}}}",
    "./menu": "export class Menu{items=[];dom=document.createElement('div');hidden=[];constructor(){globalThis.latestTabGroupMenu=this}addSections(v){this.sections=v;return this}addItem(build){const row={dom:document.createElement('button'),setTitle(v){this.title=v;return this},setIcon(v){this.icon=v;return this},setChecked(v){this.checked=v;return this},setSection(v){this.section=v;return this},setDisabled(v){this.dom.disabled=v;return this},onClick(v){this.callback=v;return this}};build(row);this.items.push(row);this.dom.append(row.dom);return this}onHide(f){this.hidden.push(f);return this}setParentElement(e){this.parent=e;return this}showAtPosition(p,d){(this.parent??d.body).append(this.dom);return this}hide(){this.dom.remove();this.hidden.splice(0).forEach(f=>f());return this}}",
  };
  await build({ stdin: { contents: 'export * from "./client/workspace-tab-group";export * from "./client/workspace-stacked-tabs";export {Events} from "./client/events";export {TAbstractFile} from "./vault";', resolveDir: root }, outfile, bundle: true, format: "esm", platform: "node", logLevel: "silent", plugins: [{ name: "group-ui-boundaries", setup(b) { b.onResolve({ filter: /^\.\// }, args => Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: "boundary" } : undefined); b.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ contents: stubs[args.path], loader: "js" })); } }] }); api = await import(pathToFileURL(outfile));
});
beforeEach(() => Object.defineProperty(globalThis, "tabGroupErrors", { value: [], configurable: true }));
afterEach(() => { assert.deepEqual(tabGroupErrors, []); delete globalThis.latestTabGroupMenu; });
after(async () => { for (const [key, descriptor] of globals) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/workspace-tab-group-tests-[^/]+$/); await rm(directory, { recursive: true }); } });

function fixture({ popup = false, sidebar = false, readOnly = false } = {}) {
  doc = makeDocument(); Object.defineProperty(globalThis, "document", { value: doc, configurable: true }); const sourceDoc = popup ? makeDocument() : doc, files = new Map(), vaultRoot = {}, tree = {};
  const vault = { rootPath: "vault", readOnly, adapter: {}, getRoot: () => vaultRoot, getAbstractFileByPath: path => files.get(path) }, core = Object.assign(new api.Events(), { busy: false });
  const workspace = Object.assign(new api.Events(), { rootSplit: { containerEl: doc.body }, windows: [], leftSplit: sidebar ? tree : {}, rightSplit: {}, registeredViewCreators: { markdown: () => {} }, layoutReady: true, isChangingLayout: false, isChangingFiles: false, getGroup: leaf => leaf.linked, canUseLeaf: () => true, activeLeaf: { peer: true } });
  const app = { workspace, vault, core, changingVault: false }; workspace.app = app;
  const group = { workspace, id: "offered", parent: {}, getRoot: () => tree, currentTab: 0, isStacked: false, containerEl: sourceDoc.createElement("section"), children: [] }; sourceDoc.body.append(group.containerEl);
  for (const id of ["a", "b", "c"]) { const file = new api.TAbstractFile(vault, id + ".md"); files.set(file.path, file); const view = { file, containerEl: sourceDoc.createElement("div"), isLoaded: true, getViewType: () => "markdown", getDisplayText: () => "Title " + id, getIcon: () => "file" }, leaf = { id, workspace, parent: group, view, session: {}, pinned: id === "a", linked: null, isBusy: false, getRoot: () => tree, tabHeaderEl: sourceDoc.createElement("div"), containerEl: sourceDoc.createElement("div"), onResize() {} }; leaf.tabHeaderEl.offsetWidth = 40; leaf.containerEl.append(view.containerEl); group.children.push(leaf); group.containerEl.append(leaf.containerEl); }
  workspace.leaves = () => [...group.children]; workspace.getLeafById = id => group.children.find(l => l.id === id); const actions = [];
  workspace.canStackTabs = () => true; group.setStacked = value => { actions.push(["stack", value]); group.isStacked = value; workspace.trigger("layout-change"); };
  workspace.getTabCloseAction = (leaf, mode) => { actions.push(["offered-close", leaf.id, mode]); return group.children.every(l => l.pinned) ? null : { run: () => { actions.push(["close"]); return Promise.resolve(2); } }; };
  workspace.setActiveLeaf = leaf => { actions.push(["select", leaf.id]); workspace.activeLeaf = leaf; group.currentTab = group.children.indexOf(leaf); workspace.trigger("layout-change"); };
  if (popup) workspace.windows.push({ surface: { document: sourceDoc, isClosed: () => false }, releasing: false, closeRequested: false });
  const button = api.tabGroupMenuButton(group); group.containerEl.append(button); const menu = () => { button.fire("click"); return globalThis.latestTabGroupMenu; };
  return { app, workspace, vault, core, group, files, sourceDoc, actions, button, menu };
}

test("group menu exposes native sections, labels, icons, ordered checked targets and the public extension point", () => {
  const f = fixture(), peer = f.workspace.activeLeaf; f.workspace.on("tab-group-menu", (menu, group) => { assert.equal(group, f.group); menu.addItem(i => i.setSection("action").setTitle("Extension")); }); const menu = f.menu();
  assert.deepEqual(menu.sections, ["action", "close", "", "tablist"]); assert.equal(menu.dom.parentElement, f.sourceDoc.body); assert.equal(f.button.getAttribute("aria-expanded"), "true"); assert.equal(menu.items[0].title, "Stack tabs"); assert.equal(menu.items[0].icon, "layers");
  const rows = menu.items.filter(i => i.dom.dataset.tabGroupTarget); assert.deepEqual(rows.map(i => [i.dom.dataset.tabGroupTarget, i.title, i.icon, i.checked]), [["a", "Title a", "file", true], ["b", "Title b", "file", false], ["c", "Title c", "file", false]]); assert.equal(menu.items.some(i => i.title === "Extension"), true); assert.equal(f.workspace.activeLeaf, peer); assert.deepEqual(f.actions, [["offered-close", "a", "all"]]); menu.hide(); assert.equal(f.button.getAttribute("aria-expanded"), "false");
});
test("keyboard popup menus use their source document and select the exact offered hidden tab once", () => {
  const f = fixture({ popup: true }); f.button.fire("keydown", { key: "ArrowDown" }); const menu = globalThis.latestTabGroupMenu; assert.equal(menu.dom.parentElement, f.sourceDoc.body); const row = menu.items.find(i => i.dom.dataset.tabGroupTarget === "c"); row.callback(); assert.equal(f.workspace.activeLeaf, f.group.children[2]); assert.deepEqual(f.actions.at(-1), ["select", "c"]); assert.throws(() => row.callback(), /changed/);
});
test("read-only groups retain stack and pin-aware prepared closing; sidebars contain only targets and extension actions", async () => {
  const f = fixture({ readOnly: true }); let menu = f.menu(); assert.equal(menu.items[0].dom.disabled, false); menu.items[0].callback(); assert.equal(f.group.isStacked, true); menu = f.menu(); assert.equal(menu.items[0].title, "Unstack tabs"); await menu.items.find(i => i.dom.dataset.tabGroupAction === "close-all").callback(); assert.deepEqual(f.actions.at(-1), ["close"]);
  const side = fixture({ sidebar: true }); menu = side.menu(); assert.equal(menu.items.some(i => i.dom.dataset.tabGroupAction), false); assert.equal(menu.items.length, 3); assert.deepEqual(side.actions, []);
});
test("all-pinned closing and unavailable stacking are visibly disabled without preparing anything", () => {
  const f = fixture(); f.group.children.forEach(l => l.pinned = true); f.workspace.canStackTabs = () => false; const menu = f.menu(); assert.equal(menu.items[0].dom.disabled, true); assert.equal(menu.items[1].dom.disabled, true); assert.equal(f.group.isStacked, false); assert.deepEqual(f.actions, [["offered-close", "a", "all"]]);
});
test("retained group rows refuse replaced vault, provider, group, children, files, sessions and popup owners", () => {
  for (const change of [f => f.app.workspace = {}, f => f.app.vault = {}, f => f.app.core = {}, f => f.vault.rootPath = "other", f => f.vault.getRoot = () => ({}), f => f.vault.adapter = {}, f => f.vault.readOnly = true, f => f.app.changingVault = true, f => f.core.busy = true, f => f.workspace.isChangingLayout = true, f => f.workspace.isChangingFiles = true, f => f.workspace.layoutReady = false, f => f.group.currentTab = 1, f => f.group.isStacked = true, f => f.group.parent = {}, f => f.group.getRoot = () => ({}), f => f.group.children.reverse(), f => f.group.children[0].view = {}, f => f.group.children[0].pinned = false, f => f.group.children[0].linked = {}, f => f.group.children[0].session = {}, f => f.group.children[0].isBusy = true, f => f.group.children[0].view.isLoaded = false, f => f.workspace.canUseLeaf = () => false, f => f.group.children[0].view.file.parent = {}, f => f.files.set("a.md", {}), f => f.workspace.registeredViewCreators.markdown = () => {}, f => f.group.containerEl.hidden = true, f => f.group.containerEl.remove(), f => f.sourceDoc.defaultView.closed = true]) {
    const f = fixture(), row = f.menu().items[0]; change(f); assert.throws(() => row.callback(), /changed/); assert.equal(f.actions.some(a => a[0] === "stack"), false);
  }
  for (const change of [f => f.workspace.windows[0].closeRequested = true, f => f.workspace.windows[0].releasing = true, f => f.workspace.windows[0].surface = {}, f => f.workspace.windows = []]) { const f = fixture({ popup: true }), row = f.menu().items[0]; change(f); assert.throws(() => row.callback(), /changed/); }
});
test("owner invalidation closes the actual menu and releases its expanded state; opaque plugin fields are not mistaken for vault files", () => {
  const f = fixture(); f.group.children[0].view.file = { pluginOpaque: true }; const owner = api.captureTabGroupOwner(f.group); assert.ok(owner); const menu = f.menu(); f.group.children[0].pinned = false; f.workspace.trigger("layout-change"); assert.equal(menu.dom.isConnected, false); assert.equal(f.button.getAttribute("aria-expanded"), "false");
});
test("stack geometry reserves all rails and supports narrow and variable-width groups without mutating input", () => {
  const rails = [40, 35, 45], before = [...rails]; assert.deepEqual(api.stackedTabGeometry(900, rails), { minimum: 260, maximum: 780, offsets: [{ left: 0, right: 80 }, { left: 40, right: 45 }, { left: 75, right: 0 }] }); assert.deepEqual(rails, before); assert.equal(api.stackedTabGeometry(200, [40, 40, 40]).maximum, 300); assert.deepEqual(api.stackedTabGeometry(0, []), { minimum: 300, maximum: 300, offsets: [] });
  for (const args of [[-1, []], [Infinity, []], [500, [-1]], [500, [NaN]]]) assert.throws(() => api.stackedTabGeometry(...args), /finite nonnegative/);
});
test("stack presentation preserves live editor/frame nodes, scrolls selection and restores only its own style fields", async () => {
  const f = fixture(), track = f.sourceDoc.createElement("div"); f.group.containerEl.append(track); f.group.isStacked = true; const first = f.group.children[0]; first.containerEl.style.setProperty("left", "7px", "important"); first.containerEl.style.setProperty("color", "red"); const frame = f.sourceDoc.createElement("iframe"); first.view.containerEl.append(frame); const children = [...first.view.containerEl.children]; for (const l of f.group.children) track.append(l.tabHeaderEl, l.containerEl);
  const presentation = new api.StackedTabsPresentation(f.group, track); presentation.sync(); await settle(); assert.equal(first.containerEl.style.getPropertyValue("left"), "40px"); assert.equal(first.containerEl.style.getPropertyValue("max-width"), "780px"); assert.equal(first.view.containerEl.children[0], frame); f.group.currentTab = 1; presentation.sync(); await settle(); assert.ok(track.scrollLeft > 0);
  first.containerEl.style.setProperty("max-width", "432px"); f.group.isStacked = false; presentation.sync(); assert.equal(first.containerEl.style.getPropertyValue("left"), "7px"); assert.equal(first.containerEl.style.getPropertyPriority("left"), "important"); assert.equal(first.containerEl.style.getPropertyValue("max-width"), "432px"); assert.equal(first.containerEl.style.getPropertyValue("color"), "red"); assert.deepEqual(first.view.containerEl.children, children);
});
test("moving a retained pane between stacked presentations transfers style ownership without the previous group erasing new geometry", async () => {
  const f = fixture(), g = fixture(), track = f.sourceDoc.createElement("div"), second = g.sourceDoc.createElement("div"); f.group.containerEl.append(track); g.group.containerEl.append(second); f.group.isStacked = g.group.isStacked = true; const leaf = f.group.children[0]; track.append(leaf.tabHeaderEl, leaf.containerEl); const a = new api.StackedTabsPresentation(f.group, track), b = new api.StackedTabsPresentation(g.group, second); a.sync(); await settle();
  f.group.children.shift(); g.group.children.push(leaf); leaf.parent = g.group; second.append(leaf.tabHeaderEl, leaf.containerEl); b.sync(); await settle(); const owned = leaf.containerEl.style.getPropertyValue("left"); a.sync(); assert.equal(leaf.containerEl.style.getPropertyValue("left"), owned); g.group.isStacked = false; b.sync(); assert.equal(leaf.containerEl.style.getPropertyValue("left"), "");
});

test("a restored selection follows a resized stack viewport while ordinary horizontal scrolling stays under user control", async () => {
  const f = fixture(), track = f.sourceDoc.createElement('div'); f.group.containerEl.append(track); f.group.isStacked = true; f.group.currentTab = 2; track.clientWidth = 2400;
  for (const leaf of f.group.children) track.append(leaf.tabHeaderEl, leaf.containerEl);
  const presentation = new api.StackedTabsPresentation(f.group, track); presentation.sync(); await settle(); assert.equal(track.scrollLeft, 0);
  track.clientWidth = 900; presentation.update(); assert.ok(track.scrollLeft > 0, 'Narrowing must reveal the retained selected pane');
  track.scrollLeft = 10; track.fire('scroll'); presentation.update(); assert.equal(track.scrollLeft, 10, 'An unchanged geometry must not undo manual scrolling');
});

test("a not-yet-measurable restored stack does not consume its selected-pane reveal", async () => {
  const f = fixture(), track = f.sourceDoc.createElement('div'); f.group.containerEl.append(track); f.group.isStacked = true; f.group.currentTab = 2; track.clientWidth = 0;
  for (const leaf of f.group.children) track.append(leaf.tabHeaderEl, leaf.containerEl);
  const presentation = new api.StackedTabsPresentation(f.group, track); presentation.sync(); await settle(); assert.equal(track.scrollLeft, 0);
  track.clientWidth = 900; presentation.update(); assert.ok(track.scrollLeft > 0, 'The first real viewport must reveal the saved selection');
});
