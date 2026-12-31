import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { errorLogStub } from "./error-log-stub.mjs";

// In-process DOM/event model and the actual BasesView constructor. No app,
// browser, native host, storage adapter, clipboard or query worker is started.
const repository = fileURLToPath(new URL("../", import.meta.url));
let temporary, api;
const viewShell = `export class TextFileView {
 constructor(leaf){this.leaf=leaf;this.app=leaf.app;this.cleanups=[];this.containerEl=document.createElement('div');this.headerEl=document.createElement('div');this.contentEl=document.createElement('div');this.containerEl.append(this.headerEl,this.contentEl);this.isLoaded=true;this.isDirty=false;this.isSaving=false;}
 get savedDocument(){return this.document} get isReadOnly(){return this.app.vault.readOnly} get isReadOnlyForMutation(){return this.isReadOnly||this.app.workspace.isChangingFiles}
 register(fn){this.cleanups.push(fn);return fn} registerEvent(ref){this.register(()=>ref.emitter.offref(ref));return ref} registerDomEvent(node,type,fn,options){node.addEventListener(type,fn,options);this.register(()=>node.removeEventListener(type,fn,options))}
 getState(){return{file:this.file?.path}} async setState(){} async save(){} requestSave(){} onPaneMenu(){} }
`;
before(async () => {
  await mkdir(join(repository, ".runtime"), { recursive: true }); temporary = await mkdtemp(join(repository, ".runtime", "bases-controls-tests-"));
  const entry = join(temporary, "api.mjs");
  await build({ stdin: { contents: 'export {BasesView} from "./client/bases";export {BaseDocument,queryBase} from "./client/bases-model";export {Events} from "./client/events";export {BaseInlineAuthoring} from "./client/bases-inline-authoring";export {planBaseViewConfiguration} from "./client/bases-view-configuration";', resolveDir: repository },
    outfile: entry, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub, {
      name: "bases-controls-owner-shell", setup(builder) {
        builder.onResolve({ filter: /^\.\/views$/ }, args => args.importer.endsWith("bases.ts") ? { path: "views", namespace: "bases-controls-shell" } : null);
        builder.onLoad({ filter: /.*/, namespace: "bases-controls-shell" }, () => ({ contents: viewShell }));
        builder.onResolve({ filter: /^\.\/icons$/ }, args => /bases(?:-controls)?\.ts$/.test(args.importer) ? { path: "icons", namespace: "bases-controls-icons" } : null);
        builder.onLoad({ filter: /.*/, namespace: "bases-controls-icons" }, () => ({ contents: `export function icon(name){const node=document.createElement('svg');node.dataset.icon=name;return node} export function iconButton(name,label,action){const button=document.createElement('button');button.append(icon(name));button.setAttribute('aria-label',label);button.addEventListener('click',action);return button}` }));
        if (process.env.BASES_CONTROLS_BASELINE) builder.onLoad({ filter: /[\\/]client[\\/]bases\.ts$/ }, async () => ({ contents: await readFile(process.env.BASES_CONTROLS_BASELINE, "utf8"), loader: "ts" }));
      },
    }] });
  api = await import(pathToFileURL(entry).href);
});
after(async () => { if (temporary) { assert.ok(relative(repository, temporary).startsWith(".runtime" + sep)); await rm(temporary, { recursive: true }); } });

class Surface {
  listeners = new Map();
  addEventListener(type, callback, options = {}) {
    if (options?.signal?.aborted) return;
    const records = this.listeners.get(type) ?? []; records.push({ callback, capture: options === true || Boolean(options?.capture), signal: options?.signal }); this.listeners.set(type, records);
  }
  removeEventListener(type, callback, options = {}) { const capture = options === true || Boolean(options?.capture); this.listeners.set(type, (this.listeners.get(type) ?? []).filter(record => record.callback !== callback || record.capture !== capture)); }
  fire(type, values = {}) {
    const event = { type, target: this, defaultPrevented: false, stopped: false, immediate: false, key: "", isComposing: false, ...values,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.immediate = this.stopped = true; } };
    const path = []; for (let node = this; node; node = node.parentElement ?? (node === node.ownerDocument?.body ? node.ownerDocument : node.defaultView ?? null)) path.push(node);
    event.composedPath = () => path;
    const invoke = (node, capture) => { for (const record of node.listeners.get(type) ?? []) { if (record.capture === capture && !record.signal?.aborted) { record.callback(event); if (event.immediate) break; } } };
    for (const node of [...path].reverse()) { invoke(node, true); if (event.stopped) return event; }
    for (const node of path) { invoke(node, false); if (event.stopped) break; }
    return event;
  }
}
class Element extends Surface {
  parentElement = null; children = []; dataset = {}; attributes = new Map();
  style = { setProperty(name, value) { this[name] = String(value); }, getPropertyValue(name) { return this[name] ?? ""; }, removeProperty(name) { const old = this[name] ?? ""; delete this[name]; return old; } };
  hidden = false; disabled = false; tabIndex = 0; value = "";
  constructor(tag, document) { super(); this.tagName = tag.toUpperCase(); this.ownerDocument = document; this.className = ""; }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); } get className() { return [...this.classes].join(" "); }
  get classList() { return { contains: value => this.classes.has(value), add: (...values) => values.forEach(value => this.classes.add(value)), remove: (...values) => values.forEach(value => this.classes.delete(value)), toggle: (value, enabled = !this.classes.has(value)) => { if (enabled) this.classes.add(value); else this.classes.delete(value); return enabled; } }; }
  set textContent(value) { this.replaceChildren(); this.text = String(value); } get textContent() { return (this.text ?? "") + this.children.map(child => child.textContent).join(""); }
  append(...children) { for (const child of children) { child.remove(); child.parentElement = this; this.children.push(child); } }
  prepend(...children) { for (const child of [...children].reverse()) { child.remove(); child.parentElement = this; this.children.unshift(child); } }
  replaceChildren(...children) { for (const child of this.children) child.parentElement = null; this.children = []; this.text = ""; this.append(...children); }
  remove() { if (this.parentElement) { this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; } }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  contains(node) { return this === node || this.children.some(child => child.contains(node)); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); } getAttribute(name) { return this.attributes.get(name) ?? null; } removeAttribute(name) { this.attributes.delete(name); }
  checkVisibility() { return this.isConnected && !this.hidden && (!this.parentElement || this.parentElement.checkVisibility()); }
  focus() { if (!this.disabled && this.checkVisibility() && this.ownerDocument.activeElement !== this) { const old = this.ownerDocument.activeElement; this.ownerDocument.activeElement = this; old?.fire("focusout", { relatedTarget: this }); this.fire("focusin", { relatedTarget: old }); } }
  select() { this.selectionStart = 0; this.selectionEnd = this.value.length; }
  click() { if (!this.disabled) { this.focus(); this.fire("click"); } }
  getBoundingClientRect() { return { left: 10, top: 10, right: 210, bottom: 42, width: 200, height: 32 }; }
  add(option) { this.append(option); } get options() { return this.children; }
  matches(selector) {
    const parts = selector.trim().split(/\s+/);
    if (parts.length > 1) {
      if (!this.matches(parts.pop())) return false;
      let parent = this.parentElement;
      while (parts.length) { const part = parts.pop(); while (parent && !parent.matches(part)) parent = parent.parentElement; if (!parent) return false; parent = parent.parentElement; }
      return true;
    }
    if (selector.startsWith(".")) return this.classList.contains(selector.slice(1));
    const data = /^\[data-([\w-]+)(?:="([^"]*)")?\]$/.exec(selector);
    if (data) { const key = data[1].replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()); return Object.hasOwn(this.dataset, key) && (data[2] === undefined || this.dataset[key] === data[2]); }
    return this.tagName === selector.toUpperCase();
  }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
const all = node => [node, ...node.children.flatMap(all)];
function fixture(t, { readOnly = false, inline = false } = {}) {
  const saved = new Map(["document", "window", "Option", "HTMLElement", "Element", "Node"].map(key => [key, globalThis[key]]));
  const win = Object.assign(new Surface(), { innerWidth: 800, innerHeight: 600 }), doc = Object.assign(new Surface(), { defaultView: win, activeElement: null });
  doc.createElement = tag => new Element(tag, doc); doc.body = doc.createElement("body"); doc.activeElement = doc.body;
  doc.querySelector = selector => doc.body.querySelector(selector); doc.querySelectorAll = selector => doc.body.querySelectorAll(selector); win.document = doc;
  Object.assign(globalThis, { document: doc, window: win, HTMLElement: Element, Element, Node: Element,
    Option: class extends Element { constructor(text, value) { super("option", doc); this.textContent = text; this.value = value; } } });
  const workspace = Object.assign(new api.Events(), { isChangingFiles: false, layoutChanged() { calls.layout++; }, getGroup: () => null, getLeafById: id => id === leaf.id ? leaf : null });
  const calls = { layout: 0, refresh: 0, schedule: 0, actions: [], saved: 0 }, file = { path: "Catalog.base" }, tree = {};
  const app = { workspace, changingVault: false, vault: { readOnly, rootPath: "owned-vault", adapter: {}, getRoot: () => tree, getFileByPath: path => path === file.path ? file : null, assertWritable() { if (this.readOnly) throw Error("read-only"); } },
    core: Object.assign(new api.Events(), { busy: false, isEnabled: () => true }), metadataCache: Object.assign(new api.Events(), { isUserIgnored: () => false }), metadataTypeManager: new api.Events() };
  const leaf = { id: "owned-bases", app, parent: {}, getRoot: () => tree }, view = new api.BasesView(leaf, { app }); leaf.view = view; doc.body.append(view.containerEl); view.file = file;
  app.core.getEnabledPluginById = () => view.provider;
  // Preserve every legacy adapter assertion below over the actual retained
  // fallback. New constructor routing is checked separately; real inline
  // pages/actor/popover and native+OPFS acceptance have dedicated suites.
  if (!inline) view.controls.options.openInline = undefined;
  const source = '\uFEFF# exact\r\nviews:\r\n  - name: Main\r\n    type: table\r\n    order: [file.name, note.status]\r\n  - name: Cards\r\n    type: cards\r\n    order: [file.name]\r\n';
  view.document = { content: source, version: "saved1", hasBom: true }; view.refresh = () => { calls.refresh++; }; view.schedule = () => { calls.schedule++; };
  view.requestSave = () => { calls.saved++; }; view.setViewData(source, false);
  const controls = name => all(view.contentEl).find(node => node.dataset.basesToolbarControl === name);
  const menu = () => all(doc.body).find(node => Object.hasOwn(node.dataset, "basesMenu"));
  const action = name => menu() && all(menu()).find(node => node.dataset.basesAction === name);
  t.after(() => { for (const cleanup of [...view.cleanups].reverse()) cleanup(); for (const [key, value] of saved) { if (value === undefined) delete globalThis[key]; else globalThis[key] = value; } });
  return { app, workspace, doc, win, leaf, view, file, source, calls, controls, menu, action };
}

test("the actual Bases constructor mounts one compact native header and keeps advanced actions out of its row", t => {
  const f = fixture(t), header = f.view.contentEl.querySelector(".bases-header"), toolbar = header?.querySelector(".bases-toolbar");
  assert.ok(header && toolbar, "Bases uses the original header/toolbar hierarchy");
  assert.deepEqual(all(toolbar).filter(node => node.dataset.basesToolbarControl).map(node => node.dataset.basesToolbarControl), ["views", "results", "sort", "group", "filter", "properties", "search", "new"]);
  assert.equal(all(toolbar).filter(node => Object.hasOwn(node.dataset, "basesAction")).length, 0);
  assert.equal(f.view.contentEl.querySelector(".bases-search-row").hidden, true);
  assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});
test("New keeps its primary creation action while its auxiliary defaults button and keyboard routes honor availability and owner teardown", t => {
  const f = fixture(t), settings = all(f.view.contentEl).find(node => Object.hasOwn(node.dataset, "basesNewSettings")), primary = f.controls("new"), calls = [];
  assert.ok(settings); assert.equal(settings.getAttribute("aria-label"), "New note defaults"); assert.equal(settings.getAttribute("aria-haspopup"), "dialog");
  f.view.openCreationSettings = () => calls.push("settings"); f.view.openNoteCreation = () => calls.push("create");
  // The query worker is not started in this DOM model; supply its existing available-action state.
  f.view.noteCreationButton.disabled = false; f.view.controls.syncActions();
  settings.click(); primary.fire("keydown", { key: "ArrowDown" }); primary.fire("keydown", { key: "ContextMenu" }); primary.fire("contextmenu"); primary.click();
  assert.deepEqual(calls, ["settings", "settings", "settings", "settings", "create"]);
  f.view.noteCreationButton.disabled = true; f.view.controls.syncActions(); assert.equal(settings.disabled, false); settings.click(); primary.fire("keydown", { key: "ArrowDown" }); assert.equal(calls.length, 6, "settings remain repairable while creation is unavailable");
  f.view.viewConfigurationButton.disabled = true; f.view.controls.syncActions(); assert.equal(settings.disabled, true); settings.click(); assert.equal(calls.length, 6);
  f.view.noteCreationButton.disabled = f.view.viewConfigurationButton.disabled = false; f.view.controls.syncActions(); f.view.containerEl.remove(); settings.click(); primary.fire("contextmenu"); assert.equal(calls.length, 6);
  assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

test("the actual constructor delegates all six primary controls to persistent inline pages", t => {
  const f = fixture(t, { inline: true }), routed = [];
  f.view.openInlineControls = (...args) => { routed.push(args); return Promise.resolve(); };
  for (const name of ["views", "results", "sort", "group", "filter", "properties"]) {
    f.controls(name).click(); const [kind, anchor, keyboard] = routed.at(-1); assert.equal(kind, name); assert.equal(anchor, f.controls(name)); assert.equal(keyboard, false); assert.equal(f.menu(), undefined);
  }
  assert.equal(routed.length, 6); assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

test("keyboard and Views context-menu routing preserve their native configuration intent", t => {
  const f = fixture(t, { inline: true }), routed = [];
  f.view.openInlineControls = (...args) => { routed.push(args); return Promise.resolve(); };
  f.controls("properties").fire("keydown", { key: "ArrowDown" }); assert.equal(routed.at(-1)[0], "properties"); assert.equal(routed.at(-1)[2], true);
  f.controls("views").fire("contextmenu"); assert.equal(routed.at(-1)[0], "views"); assert.equal(routed.at(-1)[3], true);
  f.controls("views").fire("keydown", { key: "ArrowDown", isComposing: true }); assert.equal(routed.length, 2);
  assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

function paneMenuFixture(f) {
  const entries = [];
  const menu = { addItem(build) { const item = { dom: f.doc.createElement("button"), title: "", disabled: false,
    setTitle(value) { this.title = value; return this; }, setIcon() { return this; }, setSection() { return this; },
    setDisabled(value) { this.disabled = value; return this; }, onClick(callback) { this.invoke = callback; return this; }, setSubmenu() { return menu; } };
    build(item); entries.push(item); return menu; } };
  f.view.onPaneMenu(menu, "more-options"); return entries;
}
function attachInlineActor(f) {
  let version = 1, owned;
  const capture = () => owned;
  const update = () => { owned = { data: { source: f.view.getViewData(), selected: f.view.getState().view, model: new api.BaseDocument(f.view.getViewData()), version: f.view.document.version, hasBom: true, files: [], suggestions: [], context: { path: f.file.path } }, token: f.view.model }; };
  update();
  const actor = new api.BaseInlineAuthoring({ document: f.doc, capture, describeProperty: () => ({ type: "text", icon: "text" }), report: error => assert.fail(String(error)),
    current(expected, staged) { return expected === owned && (f.view.model === expected.token && f.view.getViewData() === expected.data.source || staged && f.view.getViewData() === staged.source); },
    async verify(expected) { assert.equal(f.view.document.version, expected.data.version); assert.equal(f.view.document.content, expected.data.source); },
    async save(_expected, plan) { f.view.commitSource(plan.source, plan.selected); f.view.document = { ...f.view.document, content: plan.source, version: "saved" + ++version }; update(); return capture(); } });
  f.view.inlineAuthoring = actor; return actor;
}
test("a real Bases pane action follows only the same inline actor's acknowledged blur save", async t => {
  const f = fixture(t, { inline: true }), actor = attachInlineActor(f); let flushed = false;
  f.view.sourceDialog = () => f.calls.actions.push("source");
  f.view.inlinePopover = { close(reason) { if (reason === "dispose" || flushed) return; flushed = true;
    void actor.mutate(snapshot => api.planBaseViewConfiguration(snapshot.source, snapshot.selected, { order: [...snapshot.model.view(snapshot.selected).order], sort: [], limit: "3" }));
  } };
  const source = paneMenuFixture(f).find(item => item.dom.dataset.basesAction === "source"); assert.equal(source.disabled, false); source.invoke();
  await actor.settled(); await new Promise(setImmediate);
  assert.equal(flushed, true); assert.equal(f.view.model.view("Main").limit, 3); assert.equal(f.view.document.version, "saved2"); assert.deepEqual(f.calls.actions, ["source"]); assert.equal(f.calls.saved, 1);
});
test("the same pane action refuses an unrelated later model instead of adopting its source", async t => {
  const f = fixture(t, { inline: true }), actor = attachInlineActor(f); f.view.sourceDialog = () => f.calls.actions.push("source");
  const source = paneMenuFixture(f).find(item => item.dom.dataset.basesAction === "source"), foreign = f.source + "# external\r\n";
  f.view.setViewData(foreign, false); source.invoke(); await actor.settled(); await new Promise(setImmediate);
  assert.deepEqual(f.calls.actions, []); assert.equal(f.view.getViewData(), foreign); assert.equal(f.calls.saved, 0);
});
test("a held pane action cannot acquire a newer inline UI owner with unchanged source", async t => {
  const f = fixture(t, { inline: true }), actor = attachInlineActor(f); f.view.sourceDialog = () => f.calls.actions.push("source");
  const source = paneMenuFixture(f).find(item => item.dom.dataset.basesAction === "source"); f.view.inlineRequest++; source.invoke(); await actor.settled(); await new Promise(setImmediate);
  assert.deepEqual(f.calls.actions, []); assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});
test("Advanced List and Cards rows invoke the exact retained per-column callbacks once and refuse detached rows", async t => {
  const f = fixture(t, { inline: true }), group = f.doc.createElement("div"); group.className = "bases-list-properties"; f.view.table.append(group);
  for (const [kind, marker] of [["sort", "basesSort"], ["summary", "basesSummarize"]]) {
    const button = f.doc.createElement("button"); button.title = kind + " amount"; button.dataset[marker] = "note.amount"; group.append(button); f.view.bindControl(button, () => f.calls.actions.push(kind), false);
    const row = paneMenuFixture(f).find(item => item.dom.dataset[kind === "sort" ? "basesSortChoice" : "basesSummaryChoice"] === "note.amount");
    assert.ok(row); assert.equal(row.title, kind + " amount"); assert.equal(row.disabled, false); row.invoke(); await new Promise(setImmediate); assert.equal(f.calls.actions.filter(value => value === kind).length, 1);
    button.remove(); row.invoke(); await new Promise(setImmediate); assert.equal(f.calls.actions.filter(value => value === kind).length, 1);
  }
  assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

test("the real view picker changes only view state and preserves exact base source", t => {
  const f = fixture(t); f.controls("views").click();
  const choice = all(f.menu()).find(node => node.dataset.basesViewChoice === "Cards"); assert.ok(choice); choice.click();
  assert.equal(f.view.getState().view, "Cards"); assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0); assert.equal(f.calls.layout, 1);
  assert.equal(f.menu(), undefined); assert.equal(f.doc.activeElement, f.controls("views"));
});

test("search opens the actual input, keeps bounded query state and clears through Escape", t => {
  const f = fixture(t), input = f.view.searchInput; f.controls("search").click();
  assert.equal(f.doc.activeElement, input); assert.equal(f.view.contentEl.querySelector(".bases-search-row").hidden, false); assert.equal(input.placeholder, "Find...");
  input.value = "Ω query"; input.fire("input"); assert.equal(f.view.getState().search, "Ω query"); assert.equal(f.calls.schedule, 1);
  const event = input.fire("keydown", { key: "Escape" }); assert.equal(event.defaultPrevented, true); assert.equal(f.view.getState().search, "");
  assert.equal(f.view.contentEl.querySelector(".bases-search-row").hidden, true); assert.equal(f.doc.activeElement, f.controls("search"));
  assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

test("every retained source/export/authoring action remains reachable and delegates to its original control", async t => {
  const f = fixture(t), mapping = [
    ["views", "source", "sourceDialog"], ["views", "refresh", "refresh"], ["views", "reload", "reload"],
    ["views", "manage-views", "openViewManagement"], ["views", "configure-view", "openViewConfiguration"],
    ["results", "export", "openExport"], ["filter", "filters", "openFilters"],
    ["properties", "formulas-labels", "openFormulasLabels"], ["properties", "manage-summaries", "openSummaryAuthoring"],
    ["properties", "table-presentation", "openTablePresentation"],
  ];
  for (const [control, action, method] of mapping) {
    f.view[method] = () => { f.calls.actions.push(action); return Promise.resolve(); };
    if (action === "export") f.view.exportButton.disabled = false;
    f.controls(control).click(); const row = f.action(action); assert.ok(row, action); assert.equal(row.disabled, false, action); row.click();
    await Promise.resolve(); await Promise.resolve(); assert.equal(f.calls.actions.at(-1), action);
  }
  f.controls("group").click(); assert.ok(f.action("group-order")); assert.equal(f.action("group-order").disabled, true); f.view.controls.close(true);
  f.view.openNoteCreation = () => f.calls.actions.push("new-note"); f.view.noteCreationButton.disabled = false; f.view.controls.syncActions(); f.controls("new").click();
  assert.equal(f.calls.actions.at(-1), "new-note"); assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

test("view search filters real named choices and supports ArrowDown, Escape and inert composition", t => {
  const f = fixture(t); f.controls("views").fire("keydown", { key: "ArrowDown" });
  const popup = f.menu(), search = all(popup).find(node => Object.hasOwn(node.dataset, "basesMenuSearch"));
  assert.equal(f.doc.activeElement, search); search.value = "CAR"; search.fire("input");
  const main = all(popup).find(node => node.dataset.basesViewChoice === "Main"), cards = all(popup).find(node => node.dataset.basesViewChoice === "Cards");
  assert.equal(main.hidden, true); assert.equal(cards.hidden, false);
  const composing = search.fire("keydown", { key: "Escape", isComposing: true }); assert.equal(composing.defaultPrevented, false); assert.equal(f.menu(), popup);
  const shortcut = search.fire("keydown", { key: "a", ctrlKey: true }); assert.equal(shortcut.defaultPrevented, false);
  const down = search.fire("keydown", { key: "ArrowDown" }); assert.equal(down.defaultPrevented, true); assert.equal(f.doc.activeElement, cards);
  const escape = cards.fire("keydown", { key: "Escape" }); assert.equal(escape.defaultPrevented, true); assert.equal(f.menu(), undefined); assert.equal(f.doc.activeElement, f.controls("views"));
  assert.equal(f.view.getState().view, "Main"); assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

test("Enter from the view search selects its filtered actual choice without a source transaction", t => {
  const f = fixture(t); f.controls("views").click(); const input = all(f.menu()).find(node => Object.hasOwn(node.dataset, "basesMenuSearch"));
  input.value = "Cards"; input.fire("input"); assert.equal(input.fire("keydown", { key: "Enter" }).defaultPrevented, true);
  assert.equal(f.view.getState().view, "Cards"); assert.equal(f.calls.saved, 0); assert.equal(f.view.getViewData(), f.source);
});

test("popup keyboard wrap, Home and End stay inside enabled real rows", t => {
  const f = fixture(t); f.controls("results").fire("keydown", { key: "ArrowDown" });
  const limit = f.action("configure-view"), exporting = f.action("export"); assert.equal(exporting.disabled, true); assert.equal(f.doc.activeElement, limit);
  for (const key of ["ArrowUp", "ArrowDown", "Home", "End"]) { limit.fire("keydown", { key }); assert.equal(f.doc.activeElement, limit); }
  limit.fire("keydown", { key: "Escape" }); assert.equal(f.doc.activeElement, f.controls("results")); assert.equal(f.calls.saved, 0);
});

test("readonly Bases retains view/search navigation while mutation adapters and forced menu handlers refuse", async t => {
  const f = fixture(t, { readOnly: true });
  for (const name of ["sort", "group", "filter", "properties", "new"]) { assert.equal(f.controls(name).disabled, true, name); f.controls(name).fire("click"); assert.equal(f.menu(), undefined); }
  f.controls("views").click(); assert.equal(f.action("source").disabled, true); assert.equal(f.action("configure-view").disabled, true);
  f.action("source").fire("click"); await Promise.resolve(); assert.equal(f.view.error.hidden, true);
  all(f.menu()).find(node => node.dataset.basesViewChoice === "Cards").click(); assert.equal(f.view.getState().view, "Cards");
  f.controls("search").click(); f.view.searchInput.value = "readonly query"; f.view.searchInput.fire("input"); f.view.searchInput.fire("keydown", { key: "Escape" });
  assert.equal(f.view.getState().search, ""); assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

test("stale menu rows cannot select a view or rebase after an external source refresh", t => {
  const f = fixture(t); f.controls("views").click(); const old = all(f.menu()).find(node => node.dataset.basesViewChoice === "Cards"), newer = f.source.replace("# exact", "# external exact");
  f.view.setViewData(newer, false); assert.equal(f.menu(), undefined); old.fire("click");
  assert.equal(f.view.getState().view, "Main"); assert.equal(f.view.getViewData(), newer); assert.equal(f.calls.saved, 0); assert.equal(f.calls.layout, 0);
});

test("same-path file replacement revokes a held menu action", t => {
  const f = fixture(t); f.controls("views").click(); const row = all(f.menu()).find(node => node.dataset.basesViewChoice === "Cards");
  f.app.vault.getFileByPath = () => ({ path: f.file.path }); row.fire("click"); f.view.controls.syncActions();
  assert.equal(f.menu(), undefined); assert.equal(f.view.getState().view, "Main"); assert.equal(f.calls.saved, 0); assert.equal(f.view.getViewData(), f.source);
});

test("a queued original source action cannot run after the view changes before its callback", async t => {
  const f = fixture(t); f.view.sourceDialog = () => f.calls.actions.push("stale-source"); f.controls("views").click(); f.action("source").click();
  const newer = f.source.replace("# exact", "# newer"); f.view.setViewData(newer, false); await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(f.calls.actions, []); assert.equal(f.view.getViewData(), newer); assert.equal(f.calls.saved, 0);
});

test("outside focus dismisses without stealing focus back to a retired popup anchor", t => {
  const f = fixture(t); f.controls("properties").click(); const popup = f.menu(), foreign = f.doc.createElement("input"); f.doc.body.append(foreign); foreign.focus();
  assert.equal(f.menu(), undefined); assert.equal(popup.isConnected, false); assert.equal(f.doc.activeElement, foreign);
  f.view.controls.close(true); f.view.controls.syncActions(); assert.equal(f.doc.activeElement, foreign); assert.equal(f.calls.saved, 0);
});

test("provider retirement and container handoff revoke live rows without a focus or source change", t => {
  const f = fixture(t); f.controls("views").click(); const row = all(f.menu()).find(node => node.dataset.basesViewChoice === "Cards");
  const host = f.doc.createElement("div"); f.doc.body.append(host); host.append(f.view.containerEl); row.fire("click"); f.view.controls.syncActions();
  assert.equal(f.menu(), undefined); assert.equal(f.view.getState().view, "Main"); assert.equal(f.calls.saved, 0);
  f.controls("views").click(); assert.ok(f.menu()); f.app.core.isEnabled = () => false; all(f.menu()).find(node => node.dataset.basesViewChoice === "Cards").fire("click"); f.view.controls.syncActions();
  assert.equal(f.menu(), undefined); assert.equal(f.view.getState().view, "Main"); assert.equal(f.view.getViewData(), f.source);
});

test("search preserves literal shortcuts/composition and can close by its actual toggle without source edits", t => {
  const f = fixture(t); f.controls("search").click(); const input = f.view.searchInput;
  input.value = "literal\\path"; input.fire("input"); assert.equal(input.maxLength, 1024);
  assert.equal(input.fire("keydown", { key: "Escape", isComposing: true }).defaultPrevented, false); assert.equal(f.view.contentEl.querySelector(".bases-search-row").hidden, false);
  assert.equal(input.fire("keydown", { key: "a", ctrlKey: true }).defaultPrevented, false);
  f.controls("search").click(); assert.equal(f.view.getState().search, ""); assert.equal(f.view.contentEl.querySelector(".bases-search-row").hidden, true);
  assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

test("real empty query rendering updates the native result control and retains full accessible diagnostics", t => {
  const f = fixture(t), result = api.queryBase({ text: f.source, files: [], view: "Main", search: "", page: 0 });
  f.view.render(result); assert.equal(f.controls("results").textContent, "0 results"); assert.equal(f.controls("results").getAttribute("aria-label"), "0 results. Results and export");
  assert.equal(f.view.status.textContent, "0 rows · Page 1 of 1"); assert.equal(f.view.getViewData(), f.source); assert.equal(f.calls.saved, 0);
});

test("clear and dispose retire owned popup listeners and leave later controls untouched", t => {
  const f = fixture(t); f.controls("views").click(); const popup = f.menu(); f.view.clear();
  assert.equal(popup.isConnected, false); assert.equal(f.menu(), undefined); assert.equal(f.controls("views").disabled, true); assert.equal(f.view.getViewData(), "");
  f.view.controls.dispose(); assert.ok((f.doc.listeners.get("pointerdown") ?? []).every(record => record.signal?.aborted));
  f.controls("views").fire("click"); assert.equal(f.menu(), undefined); assert.equal(f.calls.saved, 0);
});
