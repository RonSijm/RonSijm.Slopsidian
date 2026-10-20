import assert from "node:assert/strict";
import { after, before, test as runTest } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const test = (name, body) => runTest(name, { timeout: 5_000 }, body);
let directory, SettingsController, PopoutError, App;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/settings-controller-tests-"));
  const outfile = join(directory, "controller.mjs");
  const sources = {
    "./contracts": "export function getBrowserHost(){return null}",
    "./dom": "export function reportError(error){globalThis.__settingsControllerReports.push(error)}",
    "./icons": 'export function icon(name){const node=document.createElement("svg");node.dataset.icon=name;return node}',
    "./ui": `export class ToggleComponent {
      constructor(container){this.toggleEl=document.createElement("button");this.toggleEl.type="button";this.toggleEl.className="checkbox-container";this.toggleEl.setAttribute("role","switch");this.setValue(false);this.toggleEl.addEventListener("click",()=>this.setValue(!this.getValue()));container.append(this.toggleEl)}
      getValue(){return this.toggleEl.getAttribute("aria-checked")==="true"}
      setValue(value){this.toggleEl.classList.toggle("is-enabled",value);this.toggleEl.setAttribute("aria-checked",String(value));return this}
      setDisabled(value){this.toggleEl.disabled=value;return this}
      setTooltip(value){this.toggleEl.title=value;this.toggleEl.setAttribute("aria-label",value);return this}
      onChange(callback){this.toggleEl.addEventListener("click",()=>{try{Promise.resolve(callback(this.getValue())).catch(error=>globalThis.__settingsControllerReports.push(error))}catch(error){globalThis.__settingsControllerReports.push(error)}});return this}
    }`,
    "./tooltips": "export function installTooltips(doc){doc.tooltipInstalls++;return{dispose(){doc.tooltipDisposals++}}}",
    "./workspace-window": 'export class PopoutError extends Error{constructor(reason,message){super(message);this.reason=reason}}; export function createSettingsWindowHost(){throw Error("Inject a window host in model tests")}',
  };
  // Only App's real guard registration/prepareLeave methods run; unrelated application services are not constructed.
  const appDependencyNames = "getBrowserHost TFile Vault reportError BUILTIN_HOTKEYS HotkeyManager Keymap Scope MarkdownView Workspace WorkspaceLeaf WorkspaceSplit WorkspaceTabs WorkspaceSidedock CorePlugins MetadataCache SidebarViews OutgoingLinks registerDiscoveryViews TextFileView VaultConfiguration validateFileSetting InterfaceSettings Ribbon Bookmarks NamedWorkspaces FileManager MetadataTypeManager Properties Graphs Canvases PagePreviews SlashCommands Slides FormatConverter NoteComposer WebViewers Bases FileRecovery AudioRecorder registerImageView EditorStatus EditorSuggestions registerBuiltinSuggestions registerEditorSearchCommands registerEditorFoldCommands registerEditorSpellcheck refreshEditorPreferences ReadingView registerPrintExportCommands Cli ObsidianProtocolRegistry EmbedRegistry MarkdownAutosave Attachments Appearance SecretStorage copyObsidianFileUrl registerFileCopyMenu obsidianFileUrl activeDoc".split(" ");
  await build({
    stdin: { contents: 'export {SettingsController} from "./client/settings-controller"; export {PopoutError} from "./client/workspace-window"; export {App} from "./client/app";', resolveDir: root },
    outfile, bundle: true, format: "esm", platform: "node", logLevel: "silent",
    plugins: [{ name: "settings-controller-host-model", setup(builder) {
      builder.onResolve({ filter: /^\.\// }, args => args.importer.replaceAll("\\", "/").endsWith("/client/app.ts") && args.path !== "./editor-defaults"
        ? { path: args.path, namespace: "settings-controller-app-dependency" } : undefined);
      builder.onResolve({ filter: /^\.\/(contracts|dom|icons|ui|tooltips|workspace-window)$/ }, args => ({ path: args.path, namespace: "settings-controller-host-model" }));
      builder.onResolve({ filter: /^\.\/client\/workspace-window$/ }, () => ({ path: "./workspace-window", namespace: "settings-controller-host-model" }));
      builder.onLoad({ filter: /.*/, namespace: "settings-controller-host-model" }, args => ({ contents: sources[args.path] }));
      builder.onLoad({ filter: /.*/, namespace: "settings-controller-app-dependency" }, () => ({ contents: appDependencyNames.map(name => `export const ${name}=class {};`).join("\n") }));
    } }],
  });
  ({ SettingsController, PopoutError, App } = await import(pathToFileURL(outfile).href));
});
after(async () => {
  if (directory) {
    assert.equal(resolve(dirname(directory)), resolve(root, ".runtime"));
    assert.match(directory.slice(dirname(directory).length + 1), /^settings-controller-tests-[^\\/]+$/);
    await rm(directory, { recursive: true, force: true });
  }
});

// Event, node adoption and ownership model only; native geometry, focus and rendering require host smoke coverage.
class Element extends EventTarget {
  constructor(doc, tag) {
    super(); this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.parentElement = null;
    this.children = []; this.attributes = new Map(); this.ownText = ""; this.value = ""; this.hidden = false;
    this.disabled = false; this.checked = false; this.inert = false; this.scrollTop = 0; this.focuses = 0;
    this.dataset = new Proxy({}, {
      get: (_target, key) => this.attributes.get(dataAttribute(key)),
      set: (_target, key, value) => { this.attributes.set(dataAttribute(key), String(value)); return true; },
    });
    this.classList = {
      add: (...values) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...values])].join(" "); },
      remove: (...values) => { this.className = this.className.split(/\s+/).filter(value => value && !values.includes(value)).join(" "); },
      contains: value => this.className.split(/\s+/).includes(value),
      toggle: (value, force) => { const next = force ?? !this.classList.contains(value); this.classList[next ? "add" : "remove"](value); return next; },
    };
  }
  get id() { return this.attributes.get("id") ?? ""; }
  set id(value) { this.attributes.set("id", value); }
  get className() { return this.attributes.get("class") ?? ""; }
  set className(value) { this.attributes.set("class", value); }
  get childNodes() { return this.children; }
  get hidden() { return this.hasAttribute("hidden"); }
  set hidden(value) { if (value) this.setAttribute("hidden", ""); else this.attributes.delete("hidden"); }
  get inert() { return this.hasAttribute("inert"); }
  set inert(value) { if (value) this.setAttribute("inert", ""); else this.attributes.delete("inert"); }
  get textContent() { return this.ownText + this.children.map(child => child.textContent).join(""); }
  set textContent(value) { this.replaceChildren(); this.ownText = String(value ?? ""); }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  hasAttribute(name) { return this.attributes.has(name); }
  append(...nodes) {
    for (const node of nodes) { node.remove(); node.adopt(this.ownerDocument); node.parentElement = this; this.children.push(node); }
  }
  adopt(doc) { this.ownerDocument = doc; for (const child of this.children) child.adopt(doc); }
  cloneNode(deep = false) {
    const copy = this.ownerDocument.createElement(this.tagName.toLowerCase());
    for (const [name, value] of this.attributes) copy.setAttribute(name, value);
    copy.ownText = this.ownText;
    if (deep) copy.append(...this.childNodes.map(child => child.cloneNode(true)));
    return copy;
  }
  replaceChildren(...nodes) { for (const child of [...this.children]) child.remove(); this.ownText = ""; this.append(...nodes); }
  remove() {
    if (this.parentElement) {
      if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body;
      const siblings = this.parentElement.children; siblings.splice(siblings.indexOf(this), 1); this.parentElement = null;
    }
  }
  contains(node) { return this === node || this.children.some(child => child.contains(node)); }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (selector.split(",").some(value => node.matches(value))) return node; return null; }
  matches(selector) {
    if (selector.includes(":")) return false;
    if (selector.startsWith("#")) return this.id === selector.slice(1);
    if (selector.startsWith(".")) return this.classList.contains(selector.slice(1));
    const tagAttribute = /^([a-z][a-z0-9-]*)(\[.+\])$/i.exec(selector);
    if (tagAttribute) return this.matches(tagAttribute[1]) && this.matches(tagAttribute[2]);
    const attribute = /^\[([^=\]]+)(?:=(?:"([^"]*)"|([^\]]+)))?\]$/.exec(selector);
    if (attribute) { const value = attribute[2] ?? attribute[3]; return this.hasAttribute(attribute[1]) && (value === undefined || this.getAttribute(attribute[1]) === value); }
    return this.tagName === selector.toUpperCase();
  }
  querySelectorAll(selector) {
    const selectors = selector.split(",").map(value => value.trim());
    return this.children.flatMap(child => [...(selectors.some(value => child.matches(value)) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  focus() { this.focuses++; this.ownerDocument.activeElement = this; }
  select() { this.selections = (this.selections ?? 0) + 1; }
  scrollIntoView(options) { this.lastScroll = options; }
  click() { if (!this.disabled && !this.inert) this.dispatchEvent(new Event("click", { bubbles: true, cancelable: true })); }
}
const dataAttribute = key => "data-" + String(key).replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());
class Dialog extends Element {
  constructor(doc) { super(doc, "dialog"); this.open = false; this.showCalls = 0; }
  showModal() { this.open = true; this.showCalls++; }
  close() { if (this.open) { this.open = false; this.dispatchEvent(new Event("close")); } }
}
class Template extends Element {
  constructor(doc) { super(doc, "template"); this.content = new Element(doc, "#document-fragment"); this.content.nodeType = 11; }
}
class DocumentModel {
  constructor(name) {
    this.name = name; this.defaultView = new EventTarget(); this.defaultView.document = this;
    this.body = new Element(this, "body"); this.activeElement = this.body; this.tooltipInstalls = 0; this.tooltipDisposals = 0;
    this.timers = [];
    this.defaultView.setTimeout = (callback, delay) => { const timer = { callback, delay }; this.timers.push(timer); return timer; };
    this.defaultView.clearTimeout = timer => { this.timers = this.timers.filter(value => value !== timer); };
  }
  createElement(tag) { return tag === "dialog" ? new Dialog(this) : tag === "template" ? new Template(this) : new Element(this, tag); }
  getElementById(id) { return this.body.querySelector("#" + id); }
  querySelector(selector) { return this.body.querySelector(selector); }
  adoptNode(node) { node.remove(); node.adopt(this); return node; }
}
class Bridge {
  listeners = new Map(); sent = [];
  on(channel, listener) { const listeners = this.listeners.get(channel) ?? []; listeners.push(listener); this.listeners.set(channel, listeners); }
  send(channel, ...args) { this.sent.push({ channel, args }); }
  emit(channel, ...args) { for (const listener of this.listeners.get(channel) ?? []) listener({}, ...args); }
  approvals() { return this.sent.filter(item => item.channel === "slopsidian:settings-close-approved"); }
}
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const leaveApp = properties => Object.assign(Object.create(App.prototype), { leaveGuards: new Set(), firstLeaveGuards: new Set() }, properties);

function fixture(t, { preference, native = false, blocked = false, initializationFailures = [], browserCloseDeferred = false, beforeController } = {}) {
  const saved = new Map(["document", "window", "HTMLElement", "HTMLDialogElement", "__settingsControllerReports"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const doc = new DocumentModel("main"), opener = doc.createElement("button"), dialog = doc.createElement("dialog");
  dialog.id = "settings-dialog";
  const dialogHost = doc.createElement("div"); dialogHost.id = "settings-dialog-host"; dialog.append(dialogHost);
  const originalHosts = doc.createElement("div"); originalHosts.id = "settings-original-hosts";
  const sentinels = ["core", "community", "file", "appearance", "editor", "hotkey", "plugin"].map(id => {
    const host = doc.createElement("div"); host.id = id + "-settings-host"; originalHosts.append(host); return host;
  });
  doc.body.append(opener, dialog, originalHosts); opener.focus();
  const errors = [], bridge = native ? new Bridge() : null, trace = [], config = {};
  if (preference !== undefined) config.settingsPopoutWindow = preference;
  Object.assign(globalThis, { document: doc, window: doc.defaultView, HTMLElement: Element, HTMLDialogElement: Dialog, __settingsControllerReports: errors });
  const f = { doc, opener, dialog, dialogHost, originalHosts, sentinels, errors, bridge, trace, config,
    surfaces: [], hostCalls: [], activations: [], initializationFailures: [...initializationFailures], browserCloseDeferred,
    updateGate: null, editorCloseGate: null, editorOpenGate: null, editorIdleGate: null,
    editorCloseEntered: deferred(), editorOpenEntered: deferred(), editorIdleEntered: deferred(), editorOpens: 0, editorCloses: 0,
    editorIdles: 0, fileOpens: 0, fileCloses: 0,
    editorReadsConfiguration: false, readFailure: null, readCalls: 0, editorCloseFailure: null, editorIdleFailure: null, aboutTemplate: null,
    definitions: [{ name: "Use spaces", desc: "Convert whitespace indentation", aliases: ["tab expansion"] }], navigated: [],
  };
  const app = f.app = leaveApp({
    vault: { rootPath: "vault-a", getConfig: key => config[key] }, changingVault: false,
    configuration: { async read() { f.readCalls++; if (f.readFailure) throw f.readFailure; return { root: app.vault.rootPath, data: {} }; }, update(_name, mutate) {
      trace.push("write:start");
      return (f.updateGate?.promise ?? Promise.resolve()).then(() => { mutate(config); trace.push("write:done"); });
    } },
  });
  const host = {
    support: () => ({ ok: true }),
    open(id, bounds, title) {
      f.hostCalls.push({ id, bounds, title });
      if (blocked) throw new PopoutError("blocked", "Popup blocked");
      const auxiliary = new DocumentModel("settings"), root = auxiliary.createElement("div"); auxiliary.body.append(root);
      const listeners = [], initializationFailure = f.initializationFailures.shift();
      if (initializationFailure === "append") {
        const append = root.append;
        root.append = function(...nodes) { append.call(this, ...nodes); throw new PopoutError("unsupported", "Auxiliary DOM initialization failed"); };
      }
      const surface = { document: auxiliary, window: auxiliary.defaultView, root, name: "slopsidian-settings", closed: false, closeCalls: 0, request: 0,
        close() {
          this.closeCalls++;
          if (bridge) {
            bridge.emit("slopsidian:settings-close-request", this.name, ++this.request);
            if (initializationFailure) this.confirmClosed();
          } else if (!f.browserCloseDeferred) { this.confirmClosed(); }
        },
        confirmClosed() {
          this.closed = true;
          if (bridge) bridge.emit("slopsidian:settings-closed", this.name);
          for (const listener of listeners) listener();
        },
        isClosed() { return this.closed; },
        onClosed(listener) { listeners.push(listener); if (initializationFailure === "callback") throw new PopoutError("unsupported", "Auxiliary observer initialization failed"); },
        onResized() {}, focus() {},
        bounds: () => ({ x: 0, y: 0, width: 900, height: 700 }),
      };
      f.surfaces.push(surface); return surface;
    },
  };
  const widget = f.widget = doc.createElement("textarea"); widget.value = "Draft before search";
  const general = { id: "general", name: "General", icon: "settings", owner: {},
    definitions: () => f.controller.generalDefinitions, open: container => f.controller.renderGeneral(container, f.aboutTemplate),
    whenIdle: () => { trace.push("general:idle"); }, close: () => { trace.push("general:close"); }, navigate: result => f.controller.navigateGeneral(result) };
  const editor = f.editor = { id: "editor", name: "Editor", icon: "pen", owner: {}, definitions: () => f.definitions,
    async open(container) { f.editorOpens++; trace.push("editor:open"); if (f.editorReadsConfiguration) await app.configuration.read("app");
      container.append(widget); f.editorOpenEntered.resolve(); if (f.editorOpenGate) await f.editorOpenGate.promise; },
    async close() { f.editorCloses++; trace.push("editor:close:start"); f.editorCloseEntered.resolve(); if (f.editorCloseGate) await f.editorCloseGate.promise;
      if (f.editorCloseFailure) throw f.editorCloseFailure;
      trace.push("editor:saved:" + widget.value); },
    async whenIdle() { f.editorIdles++; trace.push("editor:flush:start"); f.editorIdleEntered.resolve(); if (f.editorIdleGate) await f.editorIdleGate.promise;
      if (f.editorIdleFailure) throw f.editorIdleFailure;
      trace.push("editor:flushed:" + widget.value); },
    navigate(result) { f.navigated.push(result); return f.definitions.includes(result.definition); } };
  const files = { id: "files", name: "Files and links", icon: "folder", owner: {},
    open(container) { f.fileOpens++; trace.push("files:open"); const row = doc.createElement("input"); container.append(row); },
    whenIdle() {}, close() { f.fileCloses++; trace.push("files:close"); } };
  f.pages = [general, editor, files];
  beforeController?.(app, f);
  // The real adapter factory creates new wrappers while retaining each page's underlying owner.
  f.controller = new SettingsController(app, () => f.pages.map(page => ({ ...page })), { bridge, windowHost: host });
  const activate = f.controller.activate;
  f.controller.activate = function(result) { f.activations.push(result); return activate.call(this, result); };
  f.query = value => { const input = f.controller.containerEl.querySelector("[data-settings-nav-search]"); input.value = value; input.dispatchEvent(new Event("input")); return input; };
  f.result = () => f.controller.containerEl.querySelectorAll("[data-settings-search-result]").find(button => button.dataset.settingsSearchResult === "preference");
  f.status = () => f.controller.containerEl.querySelector("[data-settings-status]");
  t.after(async () => {
    try {
      f.updateGate?.resolve(); f.editorCloseGate?.resolve(); f.editorOpenGate?.resolve(); f.editorIdleGate?.resolve();
      f.editorCloseFailure = null; f.editorIdleFailure = null;
      const closing = f.controller.close().catch(() => {}); await flush();
      for (const surface of f.surfaces) if (!surface.closed) surface.confirmClosed();
      await closing;
    } finally {
      for (const [key, descriptor] of saved) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key];
      }
    }
  });
  return f;
}

test("default Settings uses one auxiliary surface and reuses its page without moving Razor hosts", async t => {
  const f = fixture(t), c = f.controller;
  const parents = f.sentinels.map(node => node.parentElement);
  await c.open("editor"); const surface = f.surfaces[0];
  assert.deepEqual(f.hostCalls, [{ id: "settings", bounds: null, title: "Settings" }]);
  assert.equal(c.isOpen, true); assert.equal(c.hostDocument, surface.document); assert.equal(c.containerEl.parentElement, surface.root);
  assert.equal(f.dialog.open, false); assert.equal(surface.document.activeElement.dataset.settingsNavSearch, "");
  assert.equal(f.editorOpens, 1); await c.open("editor"); await c.open();
  assert.equal(f.hostCalls.length, 1); assert.equal(f.editorOpens, 1); assert.equal(f.editorCloses, 0);
  assert.equal(f.dialog.ownerDocument, f.doc); assert.equal(f.dialogHost.parentElement, f.dialog);
  f.sentinels.forEach((node, index) => { assert.equal(node.ownerDocument, f.doc); assert.equal(node.parentElement, parents[index]); });
  await c.close();
  assert.equal(c.isOpen, false); assert.equal(c.containerEl.ownerDocument, f.doc); assert.equal(c.containerEl.isConnected, false);
  assert.equal(f.doc.activeElement, f.opener); assert.equal(surface.document.tooltipInstalls, 1); assert.equal(surface.document.tooltipDisposals, 1);
  assert.deepEqual(f.errors, []);
});

test("an explicit false preference uses the existing dialog and host exclusively", async t => {
  const f = fixture(t, { preference: false }); await f.controller.open("editor");
  assert.equal(f.hostCalls.length, 0); assert.equal(f.dialog.open, true); assert.equal(f.dialog.showCalls, 1);
  assert.equal(f.controller.containerEl.parentElement, f.dialogHost); assert.equal(f.controller.hostDocument, f.doc);
  await f.controller.open("editor"); assert.equal(f.dialog.showCalls, 1);
  await f.controller.close(); assert.equal(f.dialog.open, false); assert.equal(f.editorCloses, 1);
});

test("a blocked popup falls back to the original dialog with an explicit usable status", async t => {
  const f = fixture(t, { blocked: true }); await f.controller.open("editor");
  assert.equal(f.hostCalls.length, 1); assert.equal(f.dialog.open, true); assert.equal(f.controller.hostDocument, f.doc);
  assert.equal(f.controller.containerEl.parentElement, f.dialogHost); assert.equal(f.editorOpens, 1);
  assert.match(f.status().textContent, /separate window was unavailable/); assert.equal(f.status().hidden, false);
  assert.equal(f.status().getAttribute("role"), "status"); assert.deepEqual(f.errors, []);
});

test("search and activation retain the current draft/form and query without rerendering the page", async t => {
  const f = fixture(t, { preference: false }); await f.controller.open("editor");
  const parent = f.widget.parentElement; f.widget.value = "Unsaved exact draft\r\nwith indentation";
  const input = f.query("tab expansion");
  assert.equal(f.widget.parentElement, parent); assert.equal(f.editorOpens, 1); assert.equal(f.editorCloses, 0);
  f.result().click(); await flush();
  assert.equal(f.activations.length, 1); assert.equal(f.navigated.length, 1); assert.equal(f.navigated[0].definition, f.definitions[0]);
  assert.equal(f.controller.selectedPage, "editor"); assert.equal(input.value, "tab expansion");
  assert.equal(f.controller.containerEl.querySelector("[data-settings-search-results]").hidden, false);
  assert.equal(f.controller.containerEl.querySelector("#settings-nav-options").hidden, true);
  assert.equal(f.widget.parentElement, parent); assert.equal(f.widget.value, "Unsaved exact draft\r\nwith indentation");
  assert.equal(f.editorOpens, 1); assert.equal(f.editorCloses, 0); assert.deepEqual(f.errors, []);
});

test("Show more reveals remaining real matches without touching the selected form", async t => {
  const f = fixture(t, { preference: false }); f.definitions = Array.from({ length: 7 }, (_, index) => ({ name: "Needle " + index }));
  await f.controller.open("editor"); const parent = f.widget.parentElement; f.query("needle");
  assert.equal(f.controller.containerEl.querySelectorAll(".settings-search-result").length, 3);
  const more = f.controller.containerEl.querySelector("[data-settings-search-more]"); more.focus(); more.click();
  assert.equal(f.controller.containerEl.querySelectorAll(".settings-search-result").length, 7);
  assert.equal(f.controller.containerEl.querySelector("[data-settings-search-more]"), null);
  assert.equal(more.isConnected, false); assert.equal(f.doc.activeElement, f.controller.containerEl.querySelector("[data-settings-nav-search]"));
  assert.equal(f.widget.parentElement, parent); assert.equal(f.editorOpens, 1); assert.equal(f.editorCloses, 0);
});

test("page transitions are serialized behind the current page save", async t => {
  const f = fixture(t, { preference: false }); await f.controller.open("editor");
  f.editorIdleGate = deferred(); f.editorCloseGate = deferred();
  const first = f.controller.open("files"); await f.editorIdleEntered.promise;
  const second = f.controller.open("editor"); await flush();
  assert.equal(f.editorCloses, 0); assert.equal(f.fileOpens, 0); assert.equal(f.editorOpens, 1); assert.equal(f.controller.selectedPage, "editor");
  assert.equal(f.widget.isConnected, true);
  f.editorIdleGate.resolve(); await f.editorCloseEntered.promise; assert.equal(f.fileOpens, 0);
  f.editorCloseGate.resolve(); await Promise.all([first, second]);
  assert.deepEqual(f.trace, ["editor:open", "editor:flush:start", "editor:flushed:Draft before search", "editor:close:start", "editor:saved:Draft before search", "files:open", "files:close", "editor:open"]);
  assert.equal(f.controller.selectedPage, "editor");
});

test("owned search results reject replaced plugin owners, changed vaults and reopened epochs", async t => {
  const f = fixture(t, { preference: false }), owner = {}, definition = { name: "Plugin needle" };
  const plugin = { id: "plugin:fixture", name: "Fixture plugin", icon: "puzzle", owner, plugin: true,
    definitions: () => [definition], open(container) { container.append(f.doc.createElement("input")); }, whenIdle() {}, close() {}, navigate: () => true };
  f.pages.push(plugin); await f.controller.open(); f.query("plugin needle"); f.result().click(); await flush();
  const result = f.activations[0]; assert.equal(f.controller.selectedPage, plugin.id);
  f.pages[f.pages.length - 1] = { ...plugin, owner: {} };
  await assert.rejects(f.controller.activate(result), /stale/);
  f.pages[f.pages.length - 1] = plugin; f.app.vault.rootPath = "vault-b";
  await assert.rejects(f.controller.activate(result), /stale/);
  f.app.vault.rootPath = "vault-a"; await f.controller.close(); await f.controller.open();
  await assert.rejects(f.controller.activate(result), /stale/);
});

test("a queued page request cannot cross a vault change", async t => {
  const f = fixture(t, { preference: false }); f.editorOpenGate = deferred();
  const opening = f.controller.open("editor"), openingRejected = assert.rejects(opening, /inactive vault/); await f.editorOpenEntered.promise;
  const next = f.controller.open("files"), rejection = assert.rejects(next, /inactive window or vault/);
  f.app.vault.rootPath = "vault-b"; f.editorOpenGate.resolve(); await openingRejected; await rejection;
  assert.equal(f.fileOpens, 0); assert.equal(f.controller.selectedPage, null); f.app.vault.rootPath = "vault-a";
});

test("changed preference navigation is refused and reported while preserving the visible draft", async t => {
  const f = fixture(t, { preference: false }); await f.controller.open("editor"); f.query("tab expansion");
  const button = f.result(); f.definitions = [{ name: "Replacement row" }]; button.click(); await flush();
  assert.equal(f.navigated.length, 1); assert.match(f.status().textContent, /preference changed or is no longer available/);
  assert.equal(f.status().getAttribute("role"), "alert"); assert.equal(f.widget.value, "Draft before search");
  assert.equal(f.editorOpens, 1); assert.equal(f.errors.length, 1);
});

test("native close approval waits for the selected page flush, defers cleanup and ignores foreign requests", async t => {
  const f = fixture(t, { native: true }); await f.controller.open("editor"); f.editorIdleGate = deferred();
  const surface = f.surfaces[0]; f.bridge.emit("slopsidian:settings-close-request", "foreign", 1);
  f.bridge.emit("slopsidian:settings-close-request", "slopsidian-settings", -1);
  assert.equal(f.editorCloses, 0); assert.equal(f.bridge.approvals().length, 0);
  f.bridge.emit("slopsidian:settings-close-request", "slopsidian-settings", 7); await f.editorIdleEntered.promise;
  assert.equal(f.controller.containerEl.inert, true); assert.equal(f.bridge.approvals().length, 0); assert.equal(f.controller.isOpen, true);
  assert.equal(f.editorCloses, 0); assert.equal(f.controller.selectedPage, "editor");
  f.editorIdleGate.resolve(); await flush();
  assert.deepEqual(f.bridge.approvals(), [{ channel: "slopsidian:settings-close-approved", args: ["slopsidian-settings", 7] }]);
  assert.ok(f.trace.includes("editor:flushed:Draft before search")); assert.equal(f.controller.isOpen, true); assert.equal(f.editorCloses, 0);
  surface.confirmClosed(); await flush(); assert.equal(f.controller.isOpen, false); assert.equal(f.editorCloses, 1);
});

test("General preference writes drain before native close approval", async t => {
  const f = fixture(t, { native: true }); await f.controller.open("general"); f.updateGate = deferred();
  const toggle = f.controller.containerEl.querySelector("[data-settings-popout]");
  assert.equal(toggle.tagName, "BUTTON"); assert.equal(toggle.getAttribute("role"), "switch"); assert.equal(toggle.getAttribute("aria-checked"), "true");
  toggle.click(); assert.equal(toggle.getAttribute("aria-checked"), "false");
  let finished = false;
  const closing = f.controller.close().then(() => { finished = true; }); await flush();
  assert.equal(toggle.disabled, true); assert.equal(f.bridge.approvals().length, 0); assert.equal(f.surfaces[0].closeCalls, 0);
  f.updateGate.resolve(); await flush();
  assert.equal(f.config.settingsPopoutWindow, false); assert.equal(f.surfaces[0].closeCalls, 1);
  assert.equal(f.bridge.approvals().length, 1); assert.deepEqual(f.trace, ["write:start", "write:done", "general:idle"]);
  assert.equal(finished, false, "Approval does not resolve the owning close waiter before CLOSED.");
  f.surfaces[0].confirmClosed(); await closing; assert.equal(f.controller.isOpen, false); assert.equal(finished, true);
  assert.deepEqual(f.trace, ["write:start", "write:done", "general:idle", "general:close"]);
});

test("a native close failure rejects its waiter, retains page ownership and drains new edits on retry", async t => {
  const f = fixture(t, { native: true }); await f.controller.open("editor");
  const surface = f.surfaces[0], parent = f.widget.parentElement;
  f.widget.value = "Draft held across native veto"; const input = f.query("tab expansion");
  let rejectedFinished = false;
  const closing = f.controller.close(), rejected = assert.rejects(closing, /native close veto/).then(() => { rejectedFinished = true; }); await flush();
  assert.equal(f.bridge.approvals().length, 1); assert.equal(f.editorCloses, 0); assert.equal(f.editorIdles, 1);
  f.bridge.emit("slopsidian:settings-close-failed", "slopsidian-settings", "foreign failure", surface.request + 1); await flush();
  assert.equal(rejectedFinished, false); assert.equal(f.controller.containerEl.inert, true);
  f.bridge.emit("slopsidian:settings-close-failed", "slopsidian-settings", "native close veto", surface.request); await rejected;
  assert.equal(f.controller.isOpen, true); assert.equal(f.controller.containerEl.inert, false);
  assert.equal(f.controller.selectedPage, "editor"); assert.equal(f.widget.parentElement, parent); assert.equal(f.widget.isConnected, true);
  assert.equal(f.widget.value, "Draft held across native veto"); assert.equal(input.value, "tab expansion");
  assert.match(f.status().textContent, /native close veto/);
  f.widget.value = "New edits after native veto";
  const retry = f.controller.close(); await flush();
  assert.equal(f.editorCloses, 0); assert.equal(f.editorIdles, 2); assert.ok(f.trace.includes("editor:flushed:New edits after native veto"));
  assert.equal(f.bridge.approvals().length, 2); surface.confirmClosed(); await retry;
  assert.equal(f.controller.isOpen, false); assert.equal(f.editorCloses, 1); assert.equal(f.doc.activeElement, f.opener);
});

test("failed auxiliary setup cleanup cannot close its fallback or a later replacement surface", async t => {
  const f = fixture(t, { native: true, initializationFailures: ["append", "callback"] });
  // Cover partial DOM adoption and an observer that registers its callback before throwing.
  for (let index = 0; index < 2; index++) {
    const priorApprovals = f.bridge.approvals().length;
    await f.controller.open("editor"); const failed = f.surfaces[index], parent = f.widget.parentElement;
    f.widget.value = "Fallback draft " + index;
    assert.equal(failed.closeCalls, 1); assert.equal(failed.closed, true);
    assert.equal(f.controller.isOpen, true); assert.equal(f.controller.selectedPage, "editor");
    assert.equal(f.controller.hostDocument, f.doc); assert.equal(f.controller.containerEl.parentElement, f.dialogHost);
    assert.equal(f.dialog.open, true); assert.equal(f.controller.containerEl.inert, false); assert.equal(f.editorCloses, index);
    assert.match(f.status().textContent, /separate window was unavailable/);
    assert.deepEqual(f.bridge.approvals().slice(priorApprovals), [
      { channel: "slopsidian:settings-close-approved", args: [failed.name, failed.request] },
    ]);
    // Delayed or duplicate native cleanup still refers to the failed surface, not this usable fallback.
    f.bridge.emit("slopsidian:settings-close-request", failed.name, ++failed.request);
    failed.confirmClosed(); await flush();
    assert.equal(f.controller.isOpen, true); assert.equal(f.controller.selectedPage, "editor");
    assert.equal(f.dialog.open, true); assert.equal(f.controller.containerEl.inert, false);
    assert.equal(f.widget.parentElement, parent); assert.equal(f.widget.value, "Fallback draft " + index);
    assert.equal(f.widget.isConnected, true); assert.equal(f.editorCloses, index);
    await f.controller.close();
  }
  await f.controller.open("editor");
  const replacement = f.surfaces[2], parent = f.widget.parentElement, closedPages = f.editorCloses;
  f.widget.value = "Replacement draft";
  for (const failed of f.surfaces.slice(0, 2)) failed.confirmClosed();
  await flush();
  assert.equal(f.controller.isOpen, true); assert.equal(f.controller.selectedPage, "editor");
  assert.equal(f.controller.hostDocument, replacement.document); assert.equal(f.controller.containerEl.parentElement, replacement.root);
  assert.equal(replacement.closed, false); assert.equal(replacement.closeCalls, 0); assert.equal(replacement.document.tooltipDisposals, 0);
  assert.equal(f.widget.parentElement, parent); assert.equal(f.widget.value, "Replacement draft"); assert.equal(f.widget.isConnected, true);
  assert.equal(f.editorCloses, closedPages); assert.equal(f.controller.containerEl.inert, false); assert.deepEqual(f.errors, []);
});

test("browser close waits for confirmed closure and a beforeunload veto retains the form for retry", async t => {
  const f = fixture(t, { browserCloseDeferred: true }); await f.controller.open("editor");
  const surface = f.surfaces[0], parent = f.widget.parentElement, input = f.query("tab expansion");
  f.widget.value = "Browser draft before veto";
  let firstSettled = false;
  const closing = f.controller.close(); closing.then(() => { firstSettled = true; }, () => { firstSettled = true; });
  await flush();
  assert.equal(surface.closeCalls, 1); assert.equal(surface.closed, false); assert.equal(firstSettled, false);
  assert.equal(f.controller.isOpen, true); assert.equal(f.controller.selectedPage, "editor"); assert.equal(f.controller.containerEl.inert, true);
  assert.equal(f.editorCloses, 0); assert.equal(surface.document.tooltipDisposals, 0); assert.equal(f.widget.parentElement, parent);
  const rejected = assert.rejects(closing, /close was cancelled/);
  const veto = new Event("beforeunload", { cancelable: true });
  Object.defineProperty(veto, "returnValue", { value: "", writable: true });
  veto.preventDefault(); surface.window.dispatchEvent(veto); await rejected;
  assert.equal(f.controller.isOpen, true); assert.equal(f.controller.containerEl.inert, false); assert.equal(f.controller.selectedPage, "editor");
  assert.equal(f.widget.parentElement, parent); assert.equal(f.widget.isConnected, true); assert.equal(f.widget.value, "Browser draft before veto");
  assert.equal(input.value, "tab expansion"); assert.equal(f.editorCloses, 0); assert.equal(surface.document.tooltipDisposals, 0);
  f.widget.value = "Browser edits after veto";
  let retryFinished = false;
  const retry = f.controller.close().then(() => { retryFinished = true; }); await flush();
  assert.equal(surface.closeCalls, 2); assert.equal(surface.closed, false); assert.equal(retryFinished, false);
  assert.equal(f.editorIdles, 2); assert.ok(f.trace.includes("editor:flushed:Browser edits after veto"));
  assert.equal(f.editorCloses, 0); assert.equal(surface.document.tooltipDisposals, 0);
  surface.confirmClosed(); await retry;
  assert.equal(retryFinished, true); assert.equal(f.controller.isOpen, false); assert.equal(f.editorCloses, 1);
  assert.equal(surface.document.tooltipDisposals, 1); assert.equal(f.doc.activeElement, f.opener); assert.deepEqual(f.errors, []);
});

test("App guard registration preserves ordinary Set order, duplicates, unregister and additions during leave", async () => {
  const app = leaveApp(), calls = [];
  const first = () => { calls.push("first"); app.registerLeaveGuard(added); }, second = () => calls.push("second"), added = () => calls.push("added");
  const unregisterFirst = app.registerLeaveGuard(first); app.registerLeaveGuard(first); app.registerLeaveGuard(second);
  const removeUnused = app.registerLeaveGuard(() => calls.push("removed")); removeUnused();
  await app.prepareLeave(); assert.deepEqual(calls, ["first", "second", "added"]);
  unregisterFirst(); calls.length = 0;
  const priority = () => calls.push("priority"), removePriority = app.registerLeaveGuard(priority, { first: true });
  app.registerLeaveGuard(priority);
  await app.prepareLeave(); assert.deepEqual(calls, ["priority", "second", "added"]);
  removePriority(); calls.length = 0; await app.prepareLeave(); assert.deepEqual(calls, ["second", "added"]);
});

test("actual App.prepareLeave keeps earlier destructive guards behind native Settings approval and veto", async t => {
  const ordinary = [];
  const f = fixture(t, { native: true, beforeController(app, model) {
    app.registerLeaveGuard(() => { ordinary.push("page"); model.widget.remove(); });
    app.registerLeaveGuard(() => { ordinary.push("later"); });
  } });
  await f.controller.open("editor"); const surface = f.surfaces[0], parent = f.widget.parentElement;
  f.widget.value = "Draft protected by App leave ordering"; const input = f.query("tab expansion");
  const leaving = f.app.prepareLeave(), rejected = assert.rejects(leaving, /leave veto/); await flush();
  assert.equal(f.bridge.approvals().length, 1); assert.deepEqual(ordinary, []); assert.equal(f.editorCloses, 0);
  f.bridge.emit("slopsidian:settings-close-failed", surface.name, "leave veto", surface.request); await rejected;
  assert.deepEqual(ordinary, []); assert.equal(f.controller.selectedPage, "editor"); assert.equal(f.controller.containerEl.inert, false);
  assert.equal(f.widget.parentElement, parent); assert.equal(f.widget.isConnected, true); assert.equal(f.widget.value, "Draft protected by App leave ordering");
  assert.equal(input.value, "tab expansion");
  const retry = f.app.prepareLeave(); await flush(); assert.deepEqual(ordinary, []); assert.equal(f.editorCloses, 0);
  surface.confirmClosed(); await retry;
  assert.equal(f.controller.isOpen, false); assert.equal(f.editorCloses, 1); assert.deepEqual(ordinary, ["page", "later"]);
  assert.equal(f.widget.isConnected, false);
});

test("a failed page read cleans partial setup, preserves its original error and permits same-page retry", async t => {
  const f = fixture(t, { preference: false }); await f.controller.open("files");
  f.editorReadsConfiguration = true; f.readFailure = new Error("configuration read failed");
  f.editorCloseFailure = new Error("partial setup cleanup failed");
  await assert.rejects(f.controller.open("editor"), /configuration read failed/);
  assert.equal(f.controller.selectedPage, null); assert.equal(f.editorOpens, 1); assert.equal(f.editorCloses, 1); assert.equal(f.fileCloses, 1);
  assert.equal(f.widget.isConnected, false); assert.equal(f.errors[0], f.editorCloseFailure);
  f.readFailure = null; f.editorCloseFailure = null;
  await f.controller.open("editor");
  assert.equal(f.readCalls, 2); assert.equal(f.editorOpens, 2); assert.equal(f.controller.selectedPage, "editor");
  assert.equal(f.widget.isConnected, true); assert.equal(f.widget.value, "Draft before search"); assert.equal(f.fileCloses, 1);
});

test("a previous page close failure retains its owner and form before another page opens", async t => {
  const f = fixture(t, { preference: false }); await f.controller.open("editor");
  const parent = f.widget.parentElement; f.widget.value = "Draft retained after failed close";
  f.editorCloseFailure = new Error("previous page close failed");
  await assert.rejects(f.controller.open("files"), /previous page close failed/);
  assert.equal(f.controller.selectedPage, "editor"); assert.equal(f.fileOpens, 0); assert.equal(f.widget.parentElement, parent);
  assert.equal(f.widget.isConnected, true); assert.equal(f.widget.value, "Draft retained after failed close");
  f.editorCloseFailure = null; await f.controller.open("files"); assert.equal(f.controller.selectedPage, "files");
});

test("native closure during an asynchronous page open cannot publish a retired page owner", async t => {
  const f = fixture(t, { native: true }); f.editorOpenGate = deferred();
  const opening = f.controller.open("editor"), rejected = assert.rejects(opening, /inactive vault/);
  await f.editorOpenEntered.promise;
  // An actual CLOSED notification can arrive independently of the currently awaited adapter.open.
  f.surfaces[0].confirmClosed(); await flush();
  assert.equal(f.controller.isOpen, false); assert.equal(f.controller.selectedPage, null);
  f.editorOpenGate.resolve(); await rejected;
  assert.equal(f.controller.selectedPage, null); assert.equal(f.widget.isConnected, false); assert.equal(f.editorCloses, 1);
  await f.controller.open("editor");
  assert.equal(f.controller.isOpen, true); assert.equal(f.controller.selectedPage, "editor"); assert.equal(f.editorOpens, 2);
  assert.equal(f.controller.hostDocument, f.surfaces[1].document);
});

test("a failed page-switch flush preserves the selected form before any destructive close", async t => {
  const f = fixture(t, { preference: false }); await f.controller.open("editor");
  const parent = f.widget.parentElement; f.widget.value = "Draft with a rejected pending save";
  f.editorIdleFailure = new Error("pending save flush failed");
  await assert.rejects(f.controller.open("files"), /pending save flush failed/);
  assert.equal(f.controller.selectedPage, "editor"); assert.equal(f.editorCloses, 0); assert.equal(f.fileOpens, 0);
  assert.equal(f.widget.parentElement, parent); assert.equal(f.widget.isConnected, true); assert.equal(f.widget.value, "Draft with a rejected pending save");
  f.editorIdleFailure = null; await f.controller.open("files");
  assert.equal(f.editorIdles, 2); assert.equal(f.editorCloses, 1); assert.equal(f.controller.selectedPage, "files");
});

function aboutTemplate(doc, directChildren = false) {
  const template = doc.createElement("template"), brand = doc.createElement("h2"), compatibility = doc.createElement("p");
  brand.dataset.aboutBrand = ""; brand.textContent = "Slopsidian";
  compatibility.dataset.aboutCompatibility = ""; compatibility.textContent = "Independent compatibility build; plugin API coverage remains partial.";
  const source = directChildren ? template : template.content; source.append(brand, compatibility); doc.body.append(template);
  return { template, source, brand, compatibility };
}

test("General clones populated template.content and preserves original brand/compatibility nodes", async t => {
  const f = fixture(t, { preference: false }), about = aboutTemplate(f.doc);
  const ignored = f.doc.createElement("p"); ignored.textContent = "Direct children must not replace populated content"; about.template.append(ignored);
  f.aboutTemplate = about.template; await f.controller.open("general");
  const brand = f.controller.containerEl.querySelector("[data-about-brand]"), compatibility = f.controller.containerEl.querySelector("[data-about-compatibility]");
  assert.ok(brand); assert.ok(compatibility); assert.notEqual(brand, about.brand); assert.notEqual(compatibility, about.compatibility);
  assert.equal(brand.textContent, "Slopsidian"); assert.match(compatibility.textContent, /Independent compatibility build/);
  assert.equal(brand.isConnected, true); assert.equal(compatibility.isConnected, true);
  assert.equal(about.brand.parentElement, about.source); assert.equal(about.compatibility.parentElement, about.source);
  assert.equal(about.source.childNodes.length, 2); assert.equal(ignored.parentElement, about.template);
  assert.doesNotMatch(f.controller.containerEl.textContent, /Direct children must not replace/);
});

test("General clones Razor direct template children when template.content is empty", async t => {
  const f = fixture(t), about = aboutTemplate(f.doc, true); f.aboutTemplate = about.template;
  assert.equal(about.template.content.childNodes.length, 0); await f.controller.open("general");
  const brand = f.controller.containerEl.querySelector("[data-about-brand]"), compatibility = f.controller.containerEl.querySelector("[data-about-compatibility]");
  assert.ok(brand); assert.ok(compatibility); assert.notEqual(brand, about.brand); assert.notEqual(compatibility, about.compatibility);
  assert.equal(brand.textContent, "Slopsidian"); assert.match(compatibility.textContent, /plugin API coverage remains partial/);
  assert.equal(brand.ownerDocument, f.surfaces[0].document); assert.equal(compatibility.ownerDocument, f.surfaces[0].document);
  assert.equal(about.brand.parentElement, about.template); assert.equal(about.compatibility.parentElement, about.template);
  assert.equal(about.brand.ownerDocument, f.doc); assert.equal(about.compatibility.ownerDocument, f.doc); assert.equal(about.template.childNodes.length, 2);
});

test("General preference search focuses the shared switch without changing it or clearing the query", async t => {
  const f = fixture(t); await f.controller.open("general");
  const toggle = f.controller.containerEl.querySelector("[data-settings-popout]"), input = f.query("popout");
  f.result().click(); await flush();
  assert.equal(f.controller.hostDocument.activeElement, toggle); assert.equal(toggle.tagName, "BUTTON");
  assert.equal(toggle.getAttribute("role"), "switch"); assert.equal(toggle.getAttribute("aria-checked"), "true");
  assert.equal(input.value, "popout"); assert.equal(f.controller.selectedPage, "general");
  assert.equal(f.trace.includes("write:start"), false); assert.deepEqual(f.errors, []);
  const row = toggle.parentElement.parentElement; assert.deepEqual(row.lastScroll, { block: "center" });
});

test("ordinary General and plugin navigation preserves equivalent rebuilt page-button focus", async t => {
  const f = fixture(t, { preference: false });
  let pluginOpens = 0;
  const plugin = { id: "plugin:focus-fixture", name: "Focus fixture", icon: "puzzle", owner: {}, plugin: true,
    open(container) { pluginOpens++; container.append(f.doc.createElement("textarea")); }, whenIdle() {}, close() {} };
  f.pages.push(plugin); await f.controller.open("editor");
  for (const [label, pageId] of [["General", "general"], ["Focus fixture", plugin.id]]) {
    const before = f.controller.containerEl.querySelector(`[data-settings-nav-label="${label}"]`);
    // Pointer focus precedes the click dispatch in the real host; HTMLElement.click itself does not focus.
    before.focus(); before.click(); await flush();
    const after = f.controller.containerEl.querySelector(`[data-settings-nav-label="${label}"]`);
    assert.notEqual(after, before); assert.equal(before.isConnected, false); assert.equal(f.controller.selectedPage, pageId);
    assert.equal(f.doc.activeElement, after); assert.equal(after.dataset.settingsNavPage, pageId); assert.equal(after.getAttribute("aria-current"), "page");
    const page = f.controller.containerEl.querySelector("[data-settings-page-host]"), control = page.children[0];
    after.click(); await flush();
    assert.equal(f.doc.activeElement, f.controller.containerEl.querySelector(`[data-settings-nav-label="${label}"]`));
    assert.equal(page.children[0], control, "Reselecting the same page retains its original control.");
  }
  assert.equal(pluginOpens, 1); assert.deepEqual(f.errors, []);
});

test("navigation completion preserves focus the user moved during a held asynchronous open", async t => {
  const f = fixture(t, { preference: false }); await f.controller.open("general"); f.editorOpenGate = deferred();
  const button = f.controller.containerEl.querySelector('[data-settings-nav-label="Editor"]');
  button.focus(); button.click(); await f.editorOpenEntered.promise;
  const close = f.controller.containerEl.querySelector(".settings-close"); close.focus();
  f.editorOpenGate.resolve(); await flush();
  assert.equal(f.controller.selectedPage, "editor"); assert.equal(button.isConnected, false); assert.equal(f.doc.activeElement, close);
  f.controller.refresh(); assert.equal(f.doc.activeElement, close); assert.deepEqual(f.errors, []);
});

test("removing the focused navigation page falls back to the stable search control", async t => {
  const f = fixture(t, { preference: false });
  const plugin = { id: "plugin:removed-focus", name: "Removed focus", icon: "puzzle", owner: {}, plugin: true, open() {}, whenIdle() {}, close() {} };
  f.pages.push(plugin); await f.controller.open("general");
  const button = f.controller.containerEl.querySelector('[data-settings-nav-label="Removed focus"]'); button.focus();
  f.pages = f.pages.filter(page => page !== plugin); f.controller.refresh();
  assert.equal(button.isConnected, false); assert.equal(f.doc.activeElement, f.controller.containerEl.querySelector("[data-settings-nav-search]"));
  assert.equal(f.controller.selectedPage, "general"); assert.deepEqual(f.errors, []);
});

test("a navigation callback still refuses a replacement owner registered under the same page ID", async t => {
  const f = fixture(t, { preference: false }); let opened = 0;
  const plugin = { id: "plugin:stale-focus", name: "Stale focus", icon: "puzzle", owner: {}, plugin: true,
    open() { opened++; }, whenIdle() {}, close() {} };
  f.pages.push(plugin); await f.controller.open("general");
  const button = f.controller.containerEl.querySelector('[data-settings-nav-label="Stale focus"]');
  f.pages[f.pages.length - 1] = { ...plugin, owner: {} };
  button.focus(); button.click(); await flush();
  assert.equal(opened, 0); assert.equal(f.controller.selectedPage, "general");
  assert.equal(f.errors.length, 1); assert.match(f.status().textContent, /no longer registered/);
});

test("search navigation retains rebuilt header focus and lets preference navigation focus its control", async t => {
  const f = fixture(t, { preference: false });
  f.editor.navigate = result => { f.navigated.push(result); f.widget.focus(); return f.definitions.includes(result.definition); };
  await f.controller.open("editor"); f.query("editor");
  const header = f.controller.containerEl.querySelector(".settings-search-heading"); header.focus(); header.click(); await flush();
  const rebuilt = f.controller.containerEl.querySelector(".settings-search-heading");
  assert.notEqual(rebuilt, header); assert.equal(header.isConnected, false); assert.equal(f.doc.activeElement, rebuilt);
  const input = f.query("tab expansion"), result = f.result(); result.focus(); result.click(); await flush();
  assert.equal(result.isConnected, false); assert.equal(f.doc.activeElement, f.widget); assert.equal(input.value, "tab expansion");
  assert.equal(f.navigated.length, 1); assert.equal(f.editorOpens, 1); assert.equal(f.widget.value, "Draft before search"); assert.deepEqual(f.errors, []);
});
