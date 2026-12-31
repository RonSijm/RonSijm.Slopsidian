import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, SidebarExplorer, SidebarFileSelection, Menu;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/sidebar-explorer-tests-"));
  const outfile = join(directory, "sidebar.mjs");
  const sources = {
    "./dom": 'export function element(id){const node=document.getElementById(id);if(!node)throw Error("Missing owned host "+id);return node} export function reportError(error){globalThis.sidebarTestErrors.push(error)}',
    "./icons": 'export function icon(name){const node=document.createElement("svg");node.dataset.icon=name;return node} export function setIcon(node,name){node.replaceChildren(icon(name))} export function iconButton(name,label,action){const node=document.createElement("button");node.type="button";node.className="clickable-icon";node.title=label;node.setAttribute("aria-label",label);node.append(icon(name));node.addEventListener("click",action);return node}',
    "./menu": 'export class Menu{constructor(){this.items=[];this.dom={dataset:{}};globalThis.sidebarTestMenus.push(this)}static forEvent(event){const menu=new Menu();menu.eventTarget=event.target;return menu}addItem(callback){const item={dom:{dataset:{}},setTitle(value){this.title=value;return this},setChecked(value){this.checked=value;return this},setIcon(value){this.icon=value;return this},setSection(value){this.section=value;return this},setDisabled(value){this.disabled=value;return this},setSubmenu(){return this.submenu??=new Menu()},onClick(action){this.action=action;return this}};callback(item);this.items.push(item);return this}setParentElement(parent){this.parent=parent;return this}showAtPosition(point){this.point=point;this.visible=true;return this}hide(){this.visible=false}}',
  };
  await build({ stdin: {contents:'export {SidebarExplorer} from "./client/sidebar-explorer";export {SidebarFileSelection} from "./client/sidebar-file-selection";export {Menu} from "./menu";',resolveDir:root}, outfile, bundle: true, platform: "node", format: "esm", logLevel: "silent",
    plugins: [{ name: "sidebar-explorer-boundaries", setup(builder) {
      builder.onResolve({ filter: /^\.\/(dom|icons|menu)$/ }, args => ({ path: args.path, namespace: "sidebar-boundary" }));
      builder.onLoad({ filter: /.*/, namespace: "sidebar-boundary" }, args => ({ contents: sources[args.path] }));
    } }],
  });
  ({ SidebarExplorer, SidebarFileSelection, Menu } = await import(pathToFileURL(outfile).href));
});
after(async () => {
  if (directory) {
    assert.equal(resolve(dirname(directory)), resolve(root, ".runtime"));
    assert.match(directory.slice(dirname(directory).length + 1), /^sidebar-explorer-tests-[^\\/]+$/);
    await rm(directory, { recursive: true, force: true });
  }
});

// Node, event and external App/.NET boundaries. This does not model Razor rendering or native geometry.
class NodeModel {
  constructor(doc, tag) {
    this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.parentElement = null; this.childNodes = [];
    this.attrs = new Map(); this.events = new Map(); this.ownText = ""; this.disabled = false; this.open = false; this.isConnected = true;
    this.dataset = new Proxy({}, { get: (_, key) => this.attrs.get(dataKey(key)), set: (_, key, value) => { this.attrs.set(dataKey(key), String(value)); return true; } });
    this.classList = {
      contains: name => this.className.split(/\s+/).includes(name),
      toggle: (name, force) => { const value = force ?? !this.classList.contains(name); const names = this.className.split(/\s+/).filter(item => item && item !== name); if (value) names.push(name); this.className = names.join(" "); return value; },
    };
  }
  get id() { return this.getAttribute("id") ?? ""; } set id(value) { this.setAttribute("id", value); }
  get className() { return this.getAttribute("class") ?? ""; } set className(value) { this.setAttribute("class", value); }
  get children() { return this.childNodes.filter(node => node.tagName !== "#TEXT"); }
  get firstChild() { return this.childNodes[0] ?? null; }
  get textContent() { return this.ownText + this.childNodes.map(node => node.textContent).join(""); }
  set textContent(value) { this.replaceChildren(); this.ownText = String(value); }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  removeAttribute(name) { this.attrs.delete(name); }
  append(...nodes) {
    for (let node of nodes) {
      if (typeof node === "string") { const text = new NodeModel(this.ownerDocument, "#text"); text.ownText = node; node = text; }
      node.remove(); node.parentElement = this; this.childNodes.push(node);
    }
  }
  replaceChildren(...nodes) { for (const node of [...this.childNodes]) node.remove(); this.ownText = ""; this.append(...nodes); }
  remove() { if (this.parentElement) { const nodes = this.parentElement.childNodes; nodes.splice(nodes.indexOf(this), 1); this.parentElement = null; } }
  contains(node) { for (; node; node = node.parentElement) if (node === this) return true; return false; }
  matches(selector) {
    if (selector.startsWith(".")) return this.classList.contains(selector.slice(1));
    if (selector.startsWith("#")) return this.id === selector.slice(1);
    const combined = /^([a-z]+)(\[.+\])$/.exec(selector); if (combined) return this.matches(combined[1]) && this.matches(combined[2]);
    const attribute = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(selector);
    if (attribute) return this.attrs.has(attribute[1]) && (attribute[2] === undefined || this.getAttribute(attribute[1]) === attribute[2]);
    return this.tagName === selector.toUpperCase();
  }
  querySelectorAll(selector) { return this.childNodes.flatMap(node => [...(node.matches(selector) ? [node] : []), ...node.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
  addEventListener(type, listener) { this.events.set(type, [...(this.events.get(type) ?? []), listener]); }
  emit(type) { const event = { target: this, preventDefault() {}, stopPropagation() {} }; for (let node = this; node; node = node.parentElement) for (const listener of node.events.get(type) ?? []) listener(event); }
  focus() { this.ownerDocument.activeElement = this; }
  scrollIntoView(options) { this.scrolled = options; }
  getBoundingClientRect() { return { left: 0, bottom: 16 }; } // Anchor API only; no layout assertions.
  checkVisibility() { return this.isConnected && !this.hidden; } // Availability boundary; real details geometry is exercised by smoke.
}
class DetailsModel extends NodeModel { constructor(doc) { super(doc, "details"); } }
const dataKey = key => "data-" + String(key).replace(/[A-Z]/g, character => "-" + character.toLowerCase());
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };

async function fixture(t, options = {}) {
  const saved = new Map(["document", "HTMLDetailsElement", "MutationObserver", "CSS", "sidebarTestErrors", "sidebarTestMenus"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const doc = { defaultView: {closed:false,addEventListener(){}}, addEventListener() {}, createElement(tag) { return tag === "details" ? new DetailsModel(this) : new NodeModel(this, tag); }, getElementById(id) { return this.body.querySelector("#" + id); } };
  doc.body = doc.createElement("body"); doc.activeElement = doc.body;
  const host = doc.createElement("div"); host.id = "sidebar-file-controls";
  const section = doc.createElement("section"); section.id = "file-explorer-view";
  const tree = doc.createElement("nav"); tree.className = "file-tree"; section.append(host, tree); doc.body.append(section);
  const outer = doc.createElement("details"), inner = doc.createElement("details"), row = doc.createElement("button");
  outer.dataset.folderPath = "Folder"; inner.dataset.folderPath = "Folder/Nested"; row.dataset.notePath = "Folder/Nested/Note.md";
  outer.append(inner); inner.append(row); tree.append(outer);
  const errors = [], menus = [], events = new Map(), leave = [], calls = { commands: [], sorts: [], saves: [], commandFocus: [] };
  Object.assign(globalThis, { document: doc, HTMLDetailsElement: DetailsModel, MutationObserver: class { observe() {} }, CSS: { escape: value => String(value) }, sidebarTestErrors: errors, sidebarTestMenus: menus });
  const f = { doc, host, section, tree, outer, inner, row, errors, menus, calls, leave, sortGate: null, sortHeld: null,
    activeFile: { path: "Folder/Nested/Note.md", extension: "md" }, preferences: { showUnsupportedFiles: false }, configWatchers: new Set(), viewTypes: new Set(["md"]), stored: new Map([["vault-a", { opaque: { keep: true }, ...options }]]) };
  const on = (name, listener) => { events.set(name, [...(events.get(name) ?? []), listener]); return {}; };
  const app = f.app = {
    vault: { rootPath: "vault-a", readOnly: false, on, getConfig: key => f.preferences[key], getRoot: () => f.rootObject ??= {}, getAbstractFileByPath: path => f.activeFile?.path === path ? f.activeFile : null, getFileByPath: path => f.activeFile?.path === path ? f.activeFile : null }, changingVault: false,
    configuration: { watch(id, callback) { assert.equal(id, "app"); f.configWatchers.add(callback); return () => f.configWatchers.delete(callback); } },
    workspace: { layoutReady: true, isChangingLayout: false, isChangingFiles: false, on, viewTypeForExtension: extension => f.viewTypes.has(extension) ? "fixture-view" : null,
      getActiveFile: () => f.activeFile,
      getViewOptions: () => structuredClone(f.stored.get(app.vault.rootPath) ?? {}),
      setViewOptions(id, value) { calls.saves.push({ root: app.vault.rootPath, id, value: structuredClone(value) }); f.stored.set(app.vault.rootPath, structuredClone(value)); },
    },
    core: { busy: false, getPluginById: () => f.pluginObject??={}, isEnabled: () => true, on, run: action => Promise.resolve().then(action) },
    commands: { async executeCommandById(id) { calls.commands.push(id); calls.commandFocus.push(doc.activeElement); if (id === "file-explorer:file-actions") { f.menuFocus = doc.createElement("button"); doc.body.append(f.menuFocus); f.menuFocus.focus(); } } },
    dotNet: { async invokeMethodAsync(method, root, order) { calls.sorts.push({ method, root, order }); if (f.sortGate && order === "alphabeticalReverse") { f.sortHeld?.resolve(); await f.sortGate.promise; } } },
    registerLeaveGuard(guard) { leave.push(guard); return () => {}; },
  };
  f.emit = name => { for (const listener of events.get(name) ?? []) listener(); };
  f.controller = new SidebarExplorer(app);
  t.after(async () => {
    try { f.sortGate?.resolve(); await flush(); await f.controller.pending.catch(() => {}); for (const guard of leave) await guard().catch(() => {}); }
    finally { for (const [key, descriptor] of saved) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } }
  });
  await flush();
  // Native details queues toggle events for programmatic changes; deliver their completion at this boundary.
  outer.emit("toggle"); inner.emit("toggle");
  return f;
}

test("legacy Files applies acknowledged visibility and dynamic registration without replacing Razor rows or saved folds", async t => {
  const f = await fixture(t), row = f.row, file = f.activeFile, parent = row.parentElement, before = f.calls.saves.length; file.extension = "xyz";
  for (const notify of f.configWatchers) notify(); await flush(); assert.equal(row.hidden, true); assert.equal(row.parentElement, parent); assert.equal(f.app.vault.getFileByPath(file.path), file);
  f.preferences.showUnsupportedFiles = true; for (const notify of f.configWatchers) notify(); await flush(); assert.equal(row.hidden, false);
  f.preferences.showUnsupportedFiles = false; f.viewTypes.add("xyz"); f.emit("extensions-changed"); await flush(); assert.equal(row.hidden, false);
  f.viewTypes.delete("xyz"); f.emit("extensions-changed"); await flush(); assert.equal(row.hidden, true); assert.equal(row.parentElement, parent); assert.equal(f.calls.saves.length, before);
  assert.equal(f.configWatchers.size, 1); f.emit("layout-ready"); await flush(); assert.equal(f.configWatchers.size, 1, "A new layout renews the selection-owned watch without duplicate observers"); assert.deepEqual(f.errors, []);
});

test("the actual legacy capture guard stops hidden click, context, keyboard and drag gestures before managed delegation", async t => {
  const f = await fixture(t); f.activeFile.extension = "xyz";
  for (const type of ["click", "dblclick", "contextmenu", "keydown", "dragstart"]) {
    let prevented = 0, stopped = 0; const event = { target: f.row, preventDefault() { prevented++; }, stopImmediatePropagation() { stopped++; } };
    f.tree.events.get(type)[0](event); assert.equal(prevented, 1, type); assert.equal(stopped, 1, type);
    f.preferences.showUnsupportedFiles = true; prevented = stopped = 0; f.tree.events.get(type)[0](event); assert.equal(prevented, 0); assert.equal(stopped, 0); f.preferences.showUnsupportedFiles = false;
  }
  assert.deepEqual(f.calls.commands, []); assert.deepEqual(f.errors, []);
});

test("legacy Files renders canonical controls into the JS island while retaining the original tree", async t => {
  const f = await fixture(t), c = f.controller, toolbar = f.host.querySelector(".navigation-controls");
  assert.equal(f.tree.parentElement, f.section); assert.equal(f.outer.parentElement, f.tree); assert.equal(c.tree, f.tree);
  assert.deepEqual(toolbar.children.map(node => node.dataset.sidebarExplorerAction), ["new-note", "new-folder", "sort", "auto-reveal", "collapse"]);
  assert.deepEqual(toolbar.children.map(node => node.firstChild.dataset.icon), ["edit", "folder-plus", "sort-asc", "gallery-vertical", "chevrons-down-up"]);
  assert.equal(c.buttons.get("new-note").id, "new-note"); assert.equal(c.buttons.get("new-folder").id, "new-folder");
  assert.deepEqual(f.calls.sorts, [{ method: "OnFileExplorerSortChanged", root: "vault-a", order: "alphabetical" }]);
  assert.equal(c.buttons.get("auto-reveal").getAttribute("aria-pressed"), "false");
  c.buttons.get("new-note").emit("click"); c.buttons.get("new-folder").emit("click"); await flush();
  assert.deepEqual(f.calls.commands, ["workspace:new-file", "file-explorer:new-folder"]); assert.deepEqual(f.errors, []);
});

test("legacy combined fold updates real details and persists detached options without note writes", async t => {
  const f = await fixture(t), c = f.controller, button = c.buttons.get("collapse");
  button.emit("click"); await flush(); assert.equal(f.outer.open, false); assert.equal(f.inner.open, false);
  assert.equal(button.title, "Expand all folders"); assert.equal(button.firstChild.dataset.icon, "chevrons-up-down");
  assert.deepEqual(f.stored.get("vault-a").collapsedFolders, ["Folder", "Folder/Nested"]); assert.deepEqual(f.stored.get("vault-a").opaque, { keep: true });
  button.emit("click"); await flush(); assert.equal(f.outer.open, true); assert.equal(f.inner.open, true); assert.equal(button.title, "Collapse all folders");
  assert.deepEqual(f.stored.get("vault-a").collapsedFolders, []); assert.deepEqual(f.calls.commands, []);
});

test("legacy sort menu checks the current order and stale async completion cannot save into a new vault", async t => {
  const f = await fixture(t), c = f.controller; c.buttons.get("sort").emit("click");
  const menu = f.menus.at(-1); assert.equal(menu.eventTarget, c.buttons.get("sort"));
  assert.deepEqual(menu.items.map(item => item.title), ["Name A–Z", "Name Z–A", "Modified newest first", "Modified oldest first", "Created newest first", "Created oldest first"]);
  assert.deepEqual(menu.items.map(item => item.checked), [true, false, false, false, false, false]);
  f.sortGate = deferred(); f.sortHeld = deferred(); menu.items[1].action(); await f.sortHeld.promise;
  f.app.vault.rootPath = "vault-b"; f.emit("snapshot-changed"); await flush(); f.sortGate.resolve(); await flush();
  assert.equal(f.calls.saves.length, 0); assert.equal(c.options.sortOrder, "alphabetical"); assert.equal(menu.visible, false);
  c.buttons.get("sort").emit("click"); f.menus.at(-1).items[2].action(); await flush();
  assert.equal(f.stored.get("vault-b").sortOrder, "byModifiedTime");
  assert.deepEqual(f.calls.sorts.at(-1), { method: "OnFileExplorerSortChanged", root: "vault-b", order: "byModifiedTime" });
});

test("legacy pane choices preserve original command dispatch and reveal focus", async t => {
  const f = await fixture(t), c = f.controller, focus=f.doc.createElement("input");f.doc.body.append(focus);focus.focus();
  legacyItem(f,"file-actions").action();await flush();assert.equal(f.calls.commands.at(-1),"file-explorer:file-actions");assert.equal(f.calls.commandFocus.at(-1),focus);assert.equal(f.doc.activeElement,f.menuFocus);
  c.foldAll(true);legacyItem(f,"reveal").action();await flush();assert.equal(f.doc.activeElement,f.row);assert.equal(f.outer.open,true);assert.equal(f.inner.open,true);assert.deepEqual(f.row.scrolled,{block:"nearest"});
  focus.focus();legacyItem(f,"refresh").action();await flush();assert.equal(f.doc.activeElement,focus);assert.equal(f.calls.commands.at(-1),"file-explorer:refresh");
});

test("legacy read-only and transition guards refuse forced mutations and queued stale controls", async t => {
  const f = await fixture(t), c = f.controller; f.app.vault.readOnly = true; c.syncButtons();
  assert.equal(c.buttons.get("new-note").disabled, true); assert.equal(c.buttons.get("new-folder").disabled, true);
  for (const id of ["sort", "auto-reveal", "collapse"]) assert.equal(c.buttons.get(id).disabled, false, id);for(const id of["refresh","reveal","file-actions"])assert.equal(legacyItem(f,id).disabled,false,id);
  c.buttons.get("new-note").emit("click"); c.buttons.get("new-folder").emit("click"); await flush(); assert.deepEqual(f.calls.commands, []);
  assert.equal(f.errors.length, 2); assert.ok(f.errors.every(error => /read-only/.test(error.message)));
  f.app.vault.readOnly = false; c.buttons.get("new-note").emit("click"); f.app.vault.rootPath = "replacement"; await flush();
  assert.deepEqual(f.calls.commands, []); assert.match(f.errors.at(-1).message, /inactive vault/);
  f.app.vault.rootPath = "vault-a"; f.app.workspace.isChangingLayout = true; c.syncButtons();
  assert.ok([...c.buttons.values()].every(button => button.disabled));
  c.buttons.get("new-note").emit("click"); await flush(); assert.deepEqual(f.calls.commands, []); assert.match(f.errors.at(-1).message, /inactive vault/);
});

test("legacy auto reveal tracks the active path without taking focus and retains its saved toggle", async t => {
  const f = await fixture(t), c = f.controller; c.foldAll(true);
  const other = f.doc.createElement("input"); f.doc.body.append(other); other.focus();
  c.buttons.get("auto-reveal").emit("click"); await flush();
  assert.equal(f.doc.activeElement, other); assert.equal(f.outer.open, true); assert.equal(f.inner.open, true);
  assert.equal(c.buttons.get("auto-reveal").getAttribute("aria-pressed"), "true"); assert.equal(f.stored.get("vault-a").autoReveal, true);
  c.foldAll(true); f.emit("file-open"); await flush(); assert.equal(f.doc.activeElement, other); assert.equal(f.outer.open, true);
});

test("a reported old-root refusal does not poison the registered leave guard after the new owner settles", async t => {
  const f = await fixture(t), c = f.controller;
  c.buttons.get("new-note").emit("click"); f.app.vault.rootPath = "vault-b"; await flush();
  assert.deepEqual(f.calls.commands, []); assert.equal(f.errors.length, 1); assert.match(f.errors[0].message, /inactive vault/);
  f.emit("snapshot-changed"); await flush();
  assert.equal(c.root, "vault-b"); assert.equal(c.usable(), true);
  assert.deepEqual(f.calls.sorts.at(-1), { method: "OnFileExplorerSortChanged", root: "vault-b", order: "alphabetical" });
  assert.equal(f.leave.length, 1); await assert.doesNotReject(f.leave[0]()); await assert.doesNotReject(f.leave[0]());
  assert.equal(f.errors.length, 1); assert.equal(f.calls.saves.length, 0);
});

test("leave waits for a held UI command but drains after its failure is reported exactly once", async t => {
  const f = await fixture(t), c = f.controller;
  let refuse;
  const held = new Promise((_resolve, reject) => { refuse = reject; });
  f.app.commands.executeCommandById = async id => { f.calls.commands.push(id); await held; };
  legacyItem(f,"refresh").action(); await flush();
  assert.deepEqual(f.calls.commands, ["file-explorer:refresh"]); assert.equal(f.errors.length, 0);
  let finished = false;
  const leaving = f.leave[0]().then(() => { finished = true; }); await flush();
  assert.equal(finished, false, "A live command remains part of the leave drain.");
  refuse(new Error("refresh command refused")); await leaving; await flush();
  assert.equal(finished, true); assert.equal(f.errors.length, 1); assert.equal(f.errors[0].message, "refresh command refused");
  assert.equal(f.calls.saves.length, 0); await assert.doesNotReject(f.leave[0]()); assert.equal(f.errors.length, 1);
});


function legacyMenu(f, current=()=>true){const menu=new Menu();f.controller.onPaneMenu(menu,current);return menu}
function legacyItem(f,id,current){const row=legacyMenu(f,current).items.find(item=>item.dom.dataset.sidebarExplorerAction===id);assert.ok(row,id);return row}

test("legacy panes remove the disclosure while exposing checked sort, reveal, refresh and explicit folding choices",async t=>{
 const f=await fixture(t),menu=legacyMenu(f);assert.deepEqual([...f.controller.buttons.keys()],["new-note","new-folder","sort","auto-reveal","collapse"]);assert.equal(f.host.querySelector("details"),null);
 assert.deepEqual(menu.items.map(row=>row.title),["Sort files","Refresh files","Reveal active file","Current file actions","Recover vault trash","Auto-reveal active file","Collapse all folders","Expand all folders","Select files"]);assert.equal(legacyItem(f,"auto-reveal").checked,false);assert.equal(menu.items[0].submenu.items.length,6);
 const selection=menu.items.at(-1);assert.equal(selection.dom.dataset.sidebarExplorerAction,"select-files");assert.equal(selection.checked,false);assert.equal(selection.disabled,false);assert.equal(selection.icon,"check");assert.equal(typeof selection.action,"function");
 legacyItem(f,"collapse").action();await flush();assert.equal(f.outer.open,false);legacyItem(f,"expand").action();await flush();assert.equal(f.outer.open,true);assert.equal(f.inner.open,true);assert.deepEqual(f.calls.commands,[]);
});
test("old sidebar registrations and replaced vault roots reject retained pane and submenu callbacks",async t=>{
 const f=await fixture(t);let current=true;const menu=legacyMenu(f,()=>current),refresh=menu.items.find(row=>row.dom.dataset.sidebarExplorerAction==="refresh"),sort=menu.items[0].submenu.items[1];current=false;
 assert.throws(()=>refresh.action(),/inactive vault/);assert.throws(()=>sort.action(),/inactive vault/);const retained=legacyItem(f,"refresh");f.rootObject={};assert.throws(()=>retained.action(),/inactive vault/);assert.deepEqual(f.calls.commands,[]);assert.equal(f.calls.saves.length,0);
});
test("queued current-file choices refuse a changed note before invoking its command",async t=>{
 const f=await fixture(t);legacyItem(f,"file-actions").action();f.activeFile={path:"Another.md"};await flush();assert.deepEqual(f.calls.commands,[]);assert.match(f.errors.at(-1).message,/current file changed/);assert.equal(f.calls.saves.length,0);
});

test("selected sidebar Right arrow stays on an expanded empty folder",()=>{
 let focused='Tree/Empty';const empty={tagName:'SUMMARY',parentElement:{open:true},getAttribute:name=>name==='aria-level'?'2':null,focus(){focused='Tree/Empty'}},peer={tagName:'BUTTON',getAttribute:name=>name==='aria-level'?'2':null,focus(){focused='Tree/Peer.md'}};
 const controller=Object.create(SidebarFileSelection.prototype);Object.assign(controller,{current:()=>true,row:()=>empty,rows:()=>[empty,peer],sync(){}});
 const event={key:'ArrowRight',target:empty,altKey:false,metaKey:false,ctrlKey:false,shiftKey:false,isComposing:false,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},stopImmediatePropagation(){}};
 controller.key(event);assert.equal(event.defaultPrevented,true);assert.equal(focused,'Tree/Empty');
});
test("selected sidebar Left on an empty folder goes directly to its parent",()=>{
 let focused='Tree/Empty';const parent={focus(){focused='Tree'}},empty={tagName:'SUMMARY',parentElement:{open:true},getAttribute:name=>name==='aria-level'?'2':null,closest(){return{parentElement:{querySelector(){return parent}}}}};
 const controller=Object.create(SidebarFileSelection.prototype);Object.assign(controller,{current:()=>true,row:()=>empty,rows:()=>[empty],sync(){}});controller.key({key:'ArrowLeft',target:empty,altKey:false,metaKey:false,ctrlKey:false,shiftKey:false,isComposing:false,defaultPrevented:false,preventDefault(){},stopImmediatePropagation(){}});assert.equal(focused,'Tree');
});
