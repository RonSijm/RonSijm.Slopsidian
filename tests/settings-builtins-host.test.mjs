import assert from "node:assert/strict";
import { after, afterEach, before, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { errorLogStub } from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, CoreSettings, CommunitySettings;
const globals = { document: globalThis.document, model: globalThis.__settingsBuiltinsDOM, error: console.error };
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/settings-builtins-host-tests-"));
  const outfile = join(directory, "builtins.mjs");
  const stubs = {
    dom: 'export const element=id=>globalThis.__settingsBuiltinsDOM.getElementById(id); export function clearError(){}',
    "core-verification": 'export async function loadCoreVerification(){return {catalog:{},source:"fixture-build"}} export function verifiedCoreWorkflows(){return null}',
    "webviewer-bridge": "export function webViewerIpc(){return null}",
    "web-clip-policy": "export function clipDefaults(value){return value}",
    "web-reader-appearance": "export function readerAppearance(value){return value}",
    "community-browser": 'export class CommunityBrowser{constructor(app){this.app=app}open(){this.app.browsed++}} export async function confirmCommunityUninstall(plugins,review){plugins.uninstalled.push(review)}',
  };
  await build({ stdin: { contents: 'export {CoreSettings} from "./client/core-settings"; export {CommunitySettings} from "./client/community-settings";', resolveDir: root },
    outfile, bundle: true, platform: "node", format: "esm", logLevel: "silent", plugins: [errorLogStub, { name: "builtin-host-boundaries", setup(builder) {
      builder.onResolve({ filter: /^\.\/(dom|core-verification|webviewer-bridge|web-clip-policy|web-reader-appearance|community-browser)$/ }, args => ({ path: args.path.slice(2), namespace: "builtin-host-boundaries" }));
      builder.onLoad({ filter: /.*/, namespace: "builtin-host-boundaries" }, args => ({ contents: stubs[args.path] }));
    } }] });
  ({ CoreSettings, CommunitySettings } = await import(pathToFileURL(outfile).href));
});
afterEach(() => { globalThis.document = globals.document; globalThis.__settingsBuiltinsDOM = globals.model; console.error = globals.error; });
after(async () => {
  if (directory) { assert.equal(resolve(dirname(directory)), resolve(root, ".runtime")); assert.match(directory.slice(dirname(directory).length + 1), /^settings-builtins-host-tests-[^\\/]+$/); await rm(directory, { recursive: true, force: true }); }
});

// Document/adoption/event ownership only. Actual browser layout and separate-window policy are integration checks.
class Element extends EventTarget {
  constructor(doc, tag) { super(); this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.children = []; this.parentElement = null; this.dataset = {}; this.attrs = new Map(); this.value = ""; this.checked = false; this.disabled = false; this.hidden = false; this.type = tag === "button" ? "submit" : ""; this.className = ""; this.id = ""; this._text = ""; this.scrolled = 0; }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(""); }
  set textContent(value) { this.replaceChildren(); this._text = String(value); }
  getAttribute(name) { if (name === "id") return this.id || null; if (name === "class") return this.className || null; if (name.startsWith("data-")) return this.dataset[name.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] ?? null; return this.attrs.get(name) ?? null; }
  setAttribute(name, value) { if (name === "id") this.id = String(value); else if (name === "class") this.className = String(value); else this.attrs.set(name, String(value)); }
  matches(selector) {
    return selector.split(",").some(part => {
      let wanted = part.trim();
      if (wanted === ":disabled") return this.disabled;
      if (wanted.endsWith(":not(:disabled)")) { if (this.disabled) return false; wanted = wanted.slice(0, -":not(:disabled)".length); }
      if (wanted.startsWith("#")) return this.id === wanted.slice(1);
      if (wanted.startsWith(".")) return this.className.split(/\s+/).includes(wanted.slice(1));
      const match = /^(\w+)?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/.exec(wanted);
      if (!match) throw Error("Unmodeled selector: " + wanted);
      return (!match[1] || this.tagName === match[1].toUpperCase()) && (!match[2] || this.getAttribute(match[2]) !== null && (match[3] === undefined || this.getAttribute(match[2]) === match[3]));
    });
  }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  adopt(doc) { this.ownerDocument = doc; for (const child of this.children) child.adopt(doc); }
  append(...nodes) { for (const node of nodes) { node.remove(); node.parentElement = this; node.adopt(this.ownerDocument); this.children.push(node); } }
  appendChild(node) { this.append(node); return node; }
  prepend(...nodes) { for (const node of [...nodes].reverse()) { node.remove(); node.parentElement = this; node.adopt(this.ownerDocument); this.children.unshift(node); } }
  replaceChildren(...nodes) { for (const child of [...this.children]) child.remove(); this._text = ""; this.append(...nodes); }
  remove() { if (this.parentElement) { this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; } }
  checkVisibility() { return this.isConnected && !this.closestHidden(); }
  closestHidden() { for (let node = this; node; node = node.parentElement) if (node.hidden) return true; return false; }
  focus() { this.ownerDocument.activeElement = this; }
  scrollIntoView() { this.scrolled++; }
  setCustomValidity(message) { this.validationMessage = message; }
  reportValidity() { return !this.validationMessage; }
  dispatchEvent(event) {
    if (!Object.hasOwn(event, "target")) Object.defineProperty(event, "target", { value: this });
    const result = super.dispatchEvent(event);
    if (event.bubbles && !event.cancelBubble && this.parentElement) this.parentElement.dispatchEvent(event);
    return result;
  }
  click() { if (!this.disabled) this.dispatchEvent(new Event("click", { bubbles: true, cancelable: true })); }
}
function documentModel(name) {
  const doc = { name, confirmations: [], createElement(tag) { return new Element(this, tag); }, getElementById(id) { return this.body.querySelector("#" + id); } };
  doc.body = doc.createElement("body"); doc.activeElement = doc.body;
  doc.defaultView = { confirm(message) { doc.confirmations.push(message); return true; } };
  return doc;
}
const fire = (node, type) => node.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
const field = (adapter, key) => [...adapter.containerEl.querySelectorAll("[data-core-field]")].find(node => node.dataset.coreField === key);
async function fixture() {
  const main = documentModel("main"), popup = documentModel("popup"); globalThis.__settingsBuiltinsDOM = main;
  // Rendering after adoption must not reach this unrelated/global document.
  globalThis.document = { createElement() { throw Error("Global document used for an owned Settings render"); } };
  const coreHome = main.createElement("section"), communityHome = main.createElement("section"); coreHome.id = "core-settings-host"; communityHome.id = "community-settings-host";
  const mainHost = main.createElement("main"), popupHost = popup.createElement("main"); main.body.append(coreHome, communityHome, mainHost); popup.body.append(popupHost);
  const callbacks = [], observers = [], writes = [], state = { id: "templates", name: "Templates", implemented: true, settingsSupport: "implemented", settingsVersion: "baseline-v1", fields: [
    { key: "folder", label: "Template folder", type: "text" }, { key: "enabled", label: "Use template", type: "checkbox" },
    { key: "choice", label: "Placement", type: "select", options: ["current", "root"] }, { key: "count", label: "Count", type: "number", minimum: 2, maximum: 8, step: 2 },
    { key: "width", label: "Width", type: "range", minimum: 0, maximum: 10, step: 1 }, { key: "pinned", label: "Pinned commands", type: "commands" },
    { key: "private", label: "Hidden field", type: "text", visible: false } ], settings: { folder: "Original", enabled: false, choice: "current", count: 4, width: 0, pinned: null, private: "Hidden" } };
  const second = { id: "other", name: "Other", implemented: true, settingsSupport: "implemented", settingsVersion: null, fields: [{ key: "text", label: "Other text", type: "text" }], settings: { text: "Other" } };
  const app = { vault: { rootPath: "/vault", readOnly: false }, changingVault: false, browsed: 0, settingsTabs: new Map(), commands: { listCommands: () => [{ id: "test:command", name: "Test command" }] }, dotNet: { invokeMethodAsync: async () => {} } };
  const enabled = new Set(["templates", "other"]), core = { app, busy: false, states: [state, second], on(event, callback) { callbacks.push(callback); }, state(id) { return this.states.find(item => item.id === id); }, isEnabled(id) { return enabled.has(id); },
    async setEnabled(id, value) { if (value) enabled.add(id); else enabled.delete(id); callbacks.forEach(callback => callback()); },
    async saveSettings(id, values, baseline) { writes.push({ id, values, baseline }); if (this.saving) await this.saving; }, async whenIdle() {} };
  app.core = core;
  const plugins = { selectionVersion: 1, isManaging: false, isRestricted: false, configurationError: "", installedPlugins: [{ id: "alpha", name: "Alpha", description: "First", version: "1.0.0" }, { id: "beta", name: "Beta", description: "Second", version: "1.0.0" }], configuredPlugins: new Set(), uninstalled: [], forgotten: [],
    observe(callback) { observers.push(callback); }, getPlugin() { return null; }, unavailable() { return null; }, errorFor() { return null; }, async whenIdle() {},
    async refreshInstalled() { if (this.reload) await this.reload; if (this.reloadError) throw this.reloadError; }, async setRestricted(value) { this.isRestricted = value; }, async disablePluginAndSave(id) { this.forgotten.push(id); }, async enablePluginAndSave() {}, async reviewInstalled(id) { return { id }; } };
  const coreSettings = new CoreSettings(core), communitySettings = new CommunitySettings(app, plugins); await Promise.resolve();
  return { main, popup, mainHost, popupHost, coreHome, communityHome, app, core, plugins, state, second, enabled, writes, coreSettings, communitySettings,
    changed() { callbacks.forEach(callback => callback()); }, pluginChanged() { observers.forEach(callback => callback()); } };
}

test("built-ins move only their owned inner nodes and keep Razor hosts and verification identity intact", async () => {
  const f = await fixture(), core = f.coreSettings.containerEl, community = f.communitySettings.containerEl;
  assert.equal(f.coreHome.children[0], core); assert.equal(f.communityHome.children[0], community);
  assert.equal(f.coreHome.dataset.coreVerificationSource, "fixture-build"); assert.equal(core.dataset.coreVerificationSource, "fixture-build");
  const coreControls = [...core.children], communityControls = [...community.children];
  f.coreSettings.mount(f.popupHost); f.communitySettings.mount(f.mainHost); f.coreSettings.mount(f.popupHost);
  assert.equal(f.coreHome.parentElement, f.main.body); assert.equal(f.communityHome.parentElement, f.main.body);
  assert.deepEqual(f.coreHome.children, []); assert.deepEqual(f.communityHome.children, []);
  assert.deepEqual(core.children, coreControls); assert.deepEqual(community.children, communityControls); assert.equal(core.ownerDocument, f.popup);
  f.coreSettings.mount(f.mainHost); f.communitySettings.mount(f.popupHost);
  assert.equal(core.ownerDocument, f.main); assert.equal(community.ownerDocument, f.popup); assert.deepEqual(f.writes, []);
  assert.throws(() => f.coreSettings.mount(core), /own content/); assert.throws(() => f.communitySettings.mount(community), /own content/);
});

test("core metadata uses current visible typed fields, stable identities, and refuses stale field/root/enablement routes", async () => {
  const f = await fixture(), adapter = f.coreSettings, definitions = adapter.getSearchDefinitions();
  assert.equal(adapter.getSearchDefinitions(), definitions); assert.equal(definitions[0].name, "Templates");
  assert.deepEqual(definitions[0].items.map(item => item.name), ["Template folder", "Use template", "Placement", "Count", "Width", "Pinned commands"]);
  assert.deepEqual(definitions[0].items.slice(0, 5).map(item => item.control.type), ["text", "toggle", "dropdown", "number", "slider"]);
  assert.deepEqual(definitions[0].items[2].control.options, { current: "Current", root: "Root" }); assert.equal(definitions[0].items[3].control.min, 2); assert.equal(definitions[0].items[3].control.max, 8); assert.equal(definitions[0].items[3].control.step, 2);
  assert.equal(definitions[0].items[5].control, undefined, "Commands stay their actual compound widget, not an invented typed input");
  f.coreSettings.mount(f.popupHost); assert.equal(adapter.getSearchDefinitions(), definitions); assert.deepEqual(f.writes, []);
  const expected = definitions[0].items[0]; f.state.fields[0].label = "New folder label";
  assert.equal(adapter.navigateToSearchResult([0, 0], expected), false, "Even an unannounced field change invalidates the exported route");
  const next = adapter.getSearchDefinitions(); assert.notEqual(next, definitions); assert.equal(adapter.navigateToSearchResult([0, 0], expected), false);
  f.changed(); assert.equal(adapter.navigateToSearchResult([0, 0], next[0].items[0]), false, "Core generation invalidates a saved result before re-export");
  const current = adapter.getSearchDefinitions(); f.enabled.delete("templates"); assert.equal(adapter.navigateToSearchResult([0, 0], current[0].items[0]), false);
  assert.equal(adapter.getSearchDefinitions()[0].items[0].disabled(), true);
  f.enabled.add("templates"); adapter.getSearchDefinitions(); f.app.vault.rootPath = "/other"; assert.equal(adapter.navigateToSearchResult([0, 0]), false); assert.deepEqual(f.writes, []);
});

test("same-plugin navigation preserves the edited form across document moves and refuses a stale submission before IO", async () => {
  const f = await fixture(), adapter = f.coreSettings, definitions = adapter.getSearchDefinitions();
  assert.equal(adapter.navigateToSearchResult([0, 0], definitions[0].items[0]), true);
  const form = adapter.containerEl.querySelector("[data-core-form]"), input = field(adapter, "folder"); input.value = "Unsaved draft"; fire(input, "input");
  adapter.mount(f.popupHost); const mainFocus = f.main.activeElement;
  assert.equal(adapter.navigateToSearchResult([0, 1], definitions[0].items[1]), true); assert.equal(f.popup.activeElement, field(adapter, "enabled")); assert.equal(f.main.activeElement, mainFocus);
  assert.equal(adapter.containerEl.querySelector("[data-core-form]"), form); assert.equal(field(adapter, "folder"), input); assert.equal(input.value, "Unsaved draft");
  f.state.settingsVersion = "external-v2"; f.state.settings.folder = "External"; f.changed();
  const notice = adapter.containerEl.querySelector("[data-core-stale]"); assert.ok(notice); assert.equal(notice.ownerDocument, f.popup);
  adapter.mount(f.mainHost); assert.equal(adapter.containerEl.querySelector("[data-core-stale]"), notice); assert.equal(field(adapter, "folder"), input);
  const renewed = adapter.getSearchDefinitions(); assert.equal(adapter.navigateToSearchResult([0, 0], renewed[0].items[0]), true); assert.equal(input.value, "Unsaved draft");
  fire(form, "submit"); await adapter.whenIdle(); assert.deepEqual(f.writes, []); assert.equal(input.value, "Unsaved draft"); assert.equal(form.querySelector("[data-core-save]").disabled, true); assert.equal(f.state.settings.folder, "External");
});

test("a field visibility change at the same plugin version hides stale controls, retains other drafts and requires explicit reopen", async () => {
  const f = await fixture(), adapter = f.coreSettings; adapter.getSearchDefinitions(); adapter.navigateToSearchResult([0, 0]);
  const form = adapter.containerEl.querySelector("[data-core-form]"), input = field(adapter, "folder"), conditional = field(adapter, "enabled"); input.value = "Retain λ"; fire(input, "input");
  f.state.fields[1].visible = false; f.changed(); assert.equal(conditional.parentElement.hidden, true); assert.equal(field(adapter, "folder"), input); assert.equal(input.value, "Retain λ"); assert.ok(adapter.containerEl.querySelector("[data-core-stale]"));
  assert.equal(adapter.getSearchDefinitions()[0].items.some(item => item.name === "Use template"), false); fire(form, "submit"); await adapter.whenIdle(); assert.deepEqual(f.writes, []);
  f.state.fields[1].visible = true; f.changed(); assert.equal(conditional.parentElement.hidden, false); assert.equal(form.querySelector("[data-core-save]").disabled, true); assert.equal(input.value, "Retain λ");
  adapter.containerEl.querySelector("#core-settings-back").click(); adapter.getSearchDefinitions(); adapter.navigateToSearchResult([0, 0]); const fresh = adapter.containerEl.querySelector("[data-core-form]"); assert.notEqual(fresh, form); assert.equal(fresh.querySelector("[data-core-save]").disabled, false);
  field(adapter, "folder").value = "Explicit fresh choice"; fire(fresh, "submit"); await adapter.whenIdle(); assert.equal(f.writes.length, 1); assert.equal(f.writes[0].baseline, "baseline-v1"); assert.equal(f.writes[0].values.folder, "Explicit fresh choice");
});

test("retained core forms and a replaced root, vault, adapter or config directory cannot dispatch into their replacement owner", async () => {
  for (const replace of [f => { f.app.vault.rootPath = "/replacement"; }, f => { f.app.vault = { ...f.app.vault }; }, f => { f.app.vault.adapter = {}; }, f => { f.app.vault.configDir = ".other"; }]) {
    const f = await fixture(), adapter = f.coreSettings; adapter.getSearchDefinitions(); adapter.navigateToSearchResult([0, 0]); const form = adapter.containerEl.querySelector("[data-core-form]"); replace(f); fire(form, "submit"); await adapter.whenIdle(); assert.deepEqual(f.writes, []);
  }
  const f = await fixture(), adapter = f.coreSettings; adapter.getSearchDefinitions(); adapter.navigateToSearchResult([0, 0]); const form = adapter.containerEl.querySelector("[data-core-form]"); adapter.navigateToSearchResult([1, 0]); fire(form, "submit"); await adapter.whenIdle(); assert.deepEqual(f.writes, []);
});

test("core navigation keeps busy/hidden/enabled guards and cross-plugin manual navigation never saves implicitly", async () => {
  const f = await fixture(), adapter = f.coreSettings, definitions = adapter.getSearchDefinitions();
  assert.equal(adapter.navigateToSearchResult([0, 0]), true); const input = field(adapter, "folder"); input.value = "Draft"; fire(input, "input");
  f.core.busy = true; assert.equal(adapter.navigateToSearchResult([1, 0]), false); assert.equal(field(adapter, "folder"), input);
  f.core.busy = false; input.parentElement.hidden = true; assert.equal(adapter.navigateToSearchResult([0, 0]), false); input.parentElement.hidden = false;
  assert.equal(adapter.navigateToSearchResult([0, 5], definitions[0].items[5]), true); assert.equal(f.main.activeElement.dataset.coreCommandInput, "");
  assert.equal(adapter.navigateToSearchResult([1, 0], definitions[1].items[0]), true); assert.equal(field(adapter, "text").value, "Other"); assert.deepEqual(f.writes, []);
  assert.equal(adapter.navigateToSearchResult([-1]), false); assert.equal(adapter.navigateToSearchResult([0, 99]), false);
});

test("core whenIdle waits for its already captured save while the same form moves hosts", async () => {
  const f = await fixture(), adapter = f.coreSettings; adapter.getSearchDefinitions(); adapter.navigateToSearchResult([0, 0]);
  const form = adapter.containerEl.querySelector("[data-core-form]"), input = field(adapter, "folder"); input.value = "Saving"; fire(input, "input");
  let release; f.core.saving = new Promise(resolve => { release = resolve; }); fire(form, "submit");
  let idle = false; const pending = adapter.whenIdle().then(() => { idle = true; }); await Promise.resolve(); assert.equal(idle, false);
  adapter.mount(f.popupHost); assert.equal(field(adapter, "folder"), input); assert.equal(input.value, "Saving"); assert.equal(adapter.containerEl.querySelector("[data-core-form]"), form);
  release(); await pending; assert.equal(idle, true); assert.equal(f.writes[0].baseline, "baseline-v1");
});

test("Community mount preserves query/error/control identity and later renders and confirms in the owning document", async () => {
  const f = await fixture(), adapter = f.communitySettings; console.error = () => {};
  const search = adapter.containerEl.querySelector("#community-plugin-search"); search.value = "Beta"; fire(search, "input");
  f.plugins.reloadError = Error("Reload refused"); adapter.containerEl.querySelector("#community-plugin-reload").click(); await adapter.whenIdle();
  const liveSearch = adapter.containerEl.querySelector("#community-plugin-search"), error = adapter.containerEl.querySelector("#community-settings-error"), controls = [...adapter.containerEl.children];
  assert.equal(liveSearch.value, "Beta"); assert.equal(error.textContent, "Reload refused"); adapter.mount(f.popupHost);
  assert.equal(adapter.containerEl.querySelector("#community-plugin-search"), liveSearch); assert.equal(adapter.containerEl.querySelector("#community-settings-error"), error); assert.deepEqual(adapter.containerEl.children, controls);
  f.plugins.configuredPlugins.add("missing"); f.pluginChanged(); assert.equal(adapter.containerEl.querySelector("#community-plugin-search").value, "Beta");
  assert.equal(adapter.containerEl.querySelector("#community-settings-error").ownerDocument, f.popup);
  const missing = adapter.containerEl.querySelector('[data-missing-plugin="missing"]'); missing.querySelector("button").click(); await adapter.whenIdle();
  assert.equal(f.popup.confirmations.length, 1); assert.equal(f.main.confirmations.length, 0); assert.deepEqual(f.plugins.forgotten, ["missing"]);
  f.app.vault.readOnly = true; f.pluginChanged(); assert.equal(adapter.containerEl.querySelector('[data-uninstall-plugin="beta"]').disabled, true);
  f.plugins.isManaging = true; f.pluginChanged(); assert.equal(adapter.containerEl.querySelector("#community-plugin-reload").disabled, true);
  f.plugins.isManaging = false; f.plugins.selectionVersion++; f.pluginChanged(); assert.equal(adapter.containerEl.querySelector("#community-plugin-search").value, "", "A real vault/plugin selection change still clears the old query");
});

test("Community whenIdle drains an in-flight action and displays its failure in the mounted document", async () => {
  const f = await fixture(), adapter = f.communitySettings; console.error = () => {};
  let reject; f.plugins.reload = new Promise((_, fail) => { reject = fail; }); adapter.containerEl.querySelector("#community-plugin-reload").click();
  let idle = false; const pending = adapter.whenIdle().then(() => { idle = true; }); await Promise.resolve(); assert.equal(idle, false);
  adapter.mount(f.popupHost); reject(Error("Held reload failed")); await pending;
  assert.equal(idle, true); const error = adapter.containerEl.querySelector("#community-settings-error"); assert.equal(error.textContent, "Held reload failed"); assert.equal(error.ownerDocument, f.popup); assert.deepEqual(f.communityHome.children, []);
});

test("Community plugin Settings navigation does not await itself when destination opening closes this page", async () => {
  const f = await fixture(), adapter = f.communitySettings, requests = [], idleCalls = [];
  let releaseNavigation, navigationSettled = false;
  const navigation = new Promise(resolve => { releaseNavigation = resolve; });
  f.app.settingsTabs.set("alpha", {});
  f.app.dotNet.invokeMethodAsync = async (...args) => { requests.push(args); await navigation; navigationSettled = true; };
  f.plugins.whenIdle = async includeSettingsQueue => { idleCalls.push(includeSettingsQueue); };
  f.pluginChanged(); adapter.mount(f.popupHost);
  const button = adapter.containerEl.querySelector('[data-settings-plugin="alpha"]');
  assert.equal(button.disabled, false); button.click();
  assert.deepEqual(requests, [["OnCommunityPluginSettings", "alpha"]]);
  const idle = adapter.whenIdle();
  try {
    // Reaching the plugin-management barrier is synchronous when navigation is
    // excluded. The old self-await stops before this barrier until navigation ends.
    assert.deepEqual(idleCalls, [false]);
    await idle;
    assert.equal(navigationSettled, false, "page close may finish while the destination still awaits navigation");
  } finally { releaseNavigation(); await idle; }
});

test("Community close still waits for an actual plugin enablement save", async () => {
  const f = await fixture(), adapter = f.communitySettings, idleCalls = [], writes = [];
  let releaseSave, persisted = false;
  const saving = new Promise(resolve => { releaseSave = resolve; });
  f.plugins.enablePluginAndSave = async id => { writes.push(id); await saving; persisted = true; };
  f.plugins.whenIdle = async includeSettingsQueue => { idleCalls.push(includeSettingsQueue); };
  adapter.containerEl.querySelector('[data-toggle-plugin="alpha"]').click();
  assert.deepEqual(writes, ["alpha"]);
  let settled = false; const idle = adapter.whenIdle().then(() => { settled = true; });
  try {
    await Promise.resolve(); assert.equal(settled, false); assert.equal(persisted, false); assert.deepEqual(idleCalls, []);
    releaseSave(); await idle;
    assert.equal(persisted, true); assert.equal(settled, true); assert.deepEqual(idleCalls, [false]);
  } finally { releaseSave(); await idle; }
});
