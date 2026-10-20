import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, SettingTab;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/settings-routes-tests-"));
  const outfile = join(directory, "settings.mjs");
  const ui = `
    export class ExtraButtonComponent {
      constructor(container){this.buttonEl=container.ownerDocument.createElement("button");this.buttonEl.type="button";container.append(this.buttonEl)}
      setIcon(){return this}setTooltip(){return this}onClick(callback){this.buttonEl.addEventListener("click",callback);return this}
    }
    class TextComponent {
      constructor(container){this.inputEl=container.ownerDocument.createElement("input");this.inputEl.type="text";container.append(this.inputEl)}
      setPlaceholder(value){this.inputEl.placeholder=value;return this}setValue(value){this.inputEl.value=value;return this}
      onChange(callback){this.inputEl.addEventListener("input",()=>callback(this.inputEl.value));return this}
    }
    export class Setting {
      constructor(container){const doc=container.ownerDocument;this.settingEl=doc.createElement("div");this.settingEl.className="setting-item";
        this.infoEl=doc.createElement("div");this.nameEl=doc.createElement("div");this.nameEl.className="setting-item-name";
        this.descEl=doc.createElement("div");this.controlEl=doc.createElement("div");this.controlEl.className="setting-item-control";
        this.infoEl.append(this.nameEl,this.descEl);this.settingEl.append(this.infoEl,this.controlEl);container.append(this.settingEl)}
      setName(value){this.nameEl.textContent=value;return this}setVisibility(value){this.settingEl.hidden=!value;return this}
      setDisabled(value){this.settingEl.classList.toggle("is-disabled",value);for(const node of this.controlEl.querySelectorAll("input,button"))node.disabled=value;return this}
      addText(callback){callback(new TextComponent(this.controlEl));return this}
      addExtraButton(callback){callback(new ExtraButtonComponent(this.controlEl));return this}
    }
    export class SearchComponent{} export class SecretComponent{}
  `;
  await build({ entryPoints: [join(root, "client/settings.ts")], outfile, bundle: true, format: "esm", platform: "node", logLevel: "silent",
    plugins: [{ name: "settings-route-ui-boundaries", setup(builder) {
      builder.onResolve({ filter: /^\.\/(ui|vault|dom)$/ }, args => ({ path: args.path, namespace: "settings-route-ui-boundaries" }));
      builder.onLoad({ filter: /.*/, namespace: "settings-route-ui-boundaries" }, args => ({ contents: args.path === "./ui" ? ui
        : args.path === "./vault" ? "export class TFile{} export class TFolder{}" : "export function reportError(error){globalThis.__settingsRouteErrors.push(error)}" }));
    } }] });
  ({ SettingTab } = await import(pathToFileURL(outfile).href));
});
after(async () => {
  if (directory) { assert.equal(resolve(dirname(directory)), resolve(root, ".runtime")); assert.match(directory.slice(dirname(directory).length + 1), /^settings-routes-tests-[^\\/]+$/); await rm(directory, { recursive: true, force: true }); }
});

// Node/event/focus ownership model only. Routing and SettingTab rendering are the real implementation.
class Element extends EventTarget {
  constructor(doc, tag) {
    super(); this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.nodeType = tag === "#text" ? 3 : 1;
    this.children = []; this.parentElement = null; this.attrs = new Map(); this.ownText = ""; this.value = ""; this.hidden = false; this.disabled = false;
    this.dataset = new Proxy({}, { get: (_, key) => this.attrs.get(dataAttribute(key)), set: (_, key, value) => { this.attrs.set(dataAttribute(key), String(value)); return true; } });
    this.classList = { add: (...values) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...values])].join(" "); },
      remove: (...values) => { this.className = this.className.split(/\s+/).filter(value => value && !values.includes(value)).join(" "); },
      contains: value => this.className.split(/\s+/).includes(value), toggle: (value, force) => { const next = force ?? !this.classList.contains(value); this.classList[next ? "add" : "remove"](value); return next; } };
  }
  get className() { return this.attrs.get("class") ?? ""; }
  set className(value) { this.attrs.set("class", String(value)); }
  get textContent() { return this.ownText + this.children.map(child => child.textContent).join(""); }
  set textContent(value) { this.replaceChildren(); this.ownText = String(value ?? ""); }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { if (name === "hidden") return this.hidden ? "" : null; return this.attrs.get(name) ?? null; }
  hasAttribute(name) { return this.getAttribute(name) !== null; }
  append(...nodes) {
    for (let node of nodes) {
      if (typeof node === "string") { const text = new Element(this.ownerDocument, "#text"); text.ownText = node; node = text; }
      node.remove(); node.parentElement = this; this.children.push(node);
    }
  }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { for (const child of [...this.children]) child.remove(); this.ownText = ""; this.append(...nodes); }
  remove() { if (this.parentElement) { this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; } }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  matches(selector) {
    if (this.nodeType !== 1) return false;
    if (selector === ":disabled") return this.disabled;
    if (selector.endsWith(":not(:disabled)")) return !this.disabled && this.matches(selector.slice(0, -":not(:disabled)".length));
    if (selector.startsWith(".")) return this.classList.contains(selector.slice(1));
    const attribute = /^(\w+)?\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(selector);
    if (attribute) return (!attribute[1] || this.tagName === attribute[1].toUpperCase()) && this.hasAttribute(attribute[2]) && (attribute[3] === undefined || this.getAttribute(attribute[2]) === attribute[3]);
    return this.tagName === selector.toUpperCase();
  }
  querySelectorAll(selector) { const selectors = selector.split(",").map(value => value.trim()); return this.children.flatMap(child => [...(selectors.some(value => child.matches(value)) ? [child] : []), ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { for (let node = this; node; node = node.parentElement) if (node.matches(selector)) return node; return null; }
  focus() { this.ownerDocument.activeElement = this; }
  scrollIntoView(options) { this.scrolled = options; }
  click() { this.dispatchEvent(new Event("click", { bubbles: true, cancelable: true })); }
}
const dataAttribute = key => "data-" + String(key).replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());

function preferences(suffix = "original") {
  const alpha = { name: "Alpha preference", control: { type: "text", key: "alpha", defaultValue: "Alpha " + suffix } };
  const beta = { name: "Beta preference", control: { type: "text", key: "beta", defaultValue: "Beta " + suffix } };
  const first = { type: "page", name: "Shared settings", items: [alpha] }, second = { type: "page", name: "Shared settings", items: [beta] };
  return { alpha, beta, first, second, items: [{ type: "group", heading: "First branch", items: [first] }, { type: "group", heading: "Second branch", items: [second] }] };
}
function nestedPreferences(suffix = "original") {
  const base = preferences(suffix);
  base.first.name = base.second.name = "Repeated child";
  const parentA = { type: "page", name: "Repeated parent", items: [{ type: "group", heading: "Same group", items: [base.first] }] };
  const parentB = { type: "page", name: "Repeated parent", items: [{ type: "group", heading: "Same group", items: [base.second] }] };
  return { ...base, parentA, parentB, items: [{ type: "group", items: [parentA] }, { type: "group", items: [parentB] }] };
}
async function fixture(t, tree = preferences()) {
  const globals = new Map(["document", "window", "Element", "HTMLElement", "__settingsRouteErrors"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const timers = new Map(), errors = [], writes = [], data = {}; let serial = 0;
  const doc = { createElement(tag) { return new Element(this, tag); } };
  doc.defaultView = { setTimeout(callback) { const id = ++serial; timers.set(id, callback); return id; }, clearTimeout(id) { timers.delete(id); } };
  doc.body = doc.createElement("body"); doc.activeElement = doc.body;
  Object.assign(globalThis, { document: doc, window: doc.defaultView, Element, HTMLElement: Element, __settingsRouteErrors: errors });
  const app = { changingVault: false, vault: { rootPath: "/settings-route-vault", getConfig: key => data[key] }, configuration: { async update(id, change) { assert.equal(id, "app"); change(data); writes.push({ ...data }); } } };
  let current = tree;
  const tab = new (class extends SettingTab { getSettingDefinitions() { return current.items; } })(app);
  doc.body.append(tab.containerEl); await tab.showSettings(); await tab.whenIdle();
  t.after(async () => {
    try { await tab.closeSettings(); assert.equal(timers.size, 0, "All route highlight timers were disposed"); assert.deepEqual(errors, [], "No routed render/action reported an error"); }
    finally { for (const [key, descriptor] of globals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } }
  });
  const input = key => tab.containerEl.querySelector(`[data-setting-key="${key}"]`)?.querySelector("input") ?? null;
  return { app, doc, tab, tree, input, data, writes, refresh(next) { current = next; tab.update(); }, title() { return tab.containerEl.querySelector(".setting-page-title")?.textContent ?? null; } };
}
function onlyBeta(f, expected = "Beta original") {
  assert.ok(f.input("beta"), "The requested second branch's preference is rendered");
  assert.equal(f.input("beta").value, expected); assert.equal(Boolean(f.input("alpha")), false, "No same-label sibling preference is substituted");
  assert.equal(f.title(), "Shared settings");
}

test("numeric preference navigation selects the second same-label page and focuses/edits its actual control", async t => {
  const f = await fixture(t);
  assert.equal(f.tab.navigateToDefinition([1, 0, 0], f.tree.beta), true); onlyBeta(f);
  assert.equal(f.doc.activeElement, f.input("beta"));
  const row = f.input("beta").closest(".setting-item"); assert.equal(f.tab.renderedDefinitions.get(f.tree.beta), row); assert.equal(row.classList.contains("settings-search-highlight"), true);
  f.input("beta").value = "Second route only"; f.input("beta").dispatchEvent(new Event("input")); await f.tab.whenIdle();
  assert.deepEqual(f.writes, [{ beta: "Second route only" }]); assert.deepEqual(f.data, { beta: "Second route only" });
});

test("numeric page navigation opens the second duplicate page rather than the first name match", async t => {
  const f = await fixture(t);
  assert.equal(f.tab.navigateToDefinition([1, 0], f.tree.second), true); onlyBeta(f);
  const titlebar = f.tab.containerEl.querySelector(".setting-page-titlebar"); assert.equal(titlebar.classList.contains("settings-search-highlight"), true); assert.equal(f.doc.activeElement, titlebar.querySelector("button"));
});

test("refresh with fresh declarative objects retains the exact second numeric page route", async t => {
  const f = await fixture(t); assert.equal(f.tab.navigateToDefinition([1, 0, 0]), true);
  const fresh = preferences("refreshed"); f.refresh(fresh); onlyBeta(f, "Beta refreshed");
  assert.equal(f.tab.navigateToDefinition([1, 0, 0], fresh.beta), true); assert.equal(f.doc.activeElement, f.input("beta")); assert.deepEqual(f.writes, []);
});

test("refresh follows the retained page object when duplicate pages exchange numeric routes", async t => {
  const f = await fixture(t); assert.equal(f.tab.navigateToDefinition([1, 0, 0]), true);
  f.refresh({ items: [{ type: "group", items: [f.tree.second] }, { type: "group", items: [f.tree.first] }] }); onlyBeta(f);
  assert.equal(f.tab.navigateToDefinition([0, 0, 0], f.tree.beta), true); assert.equal(f.doc.activeElement, f.input("beta"));
});

test("removing the selected page closes it without falling back to an identically named sibling", async t => {
  const f = await fixture(t); assert.equal(f.tab.navigateToDefinition([1, 0, 0]), true);
  f.refresh({ items: [{ type: "group", items: [f.tree.first] }, { type: "group", items: [] }] });
  assert.equal(f.title(), null); assert.equal(Boolean(f.input("alpha")), false); assert.equal(Boolean(f.input("beta")), false);
  assert.equal(f.tab.navigateToDefinition([1, 0, 0], f.tree.beta), false); assert.deepEqual(f.writes, []);
});

for (const replacement of ["renamed page", "non-page at the old route"]) test(`a changed route (${replacement}) closes the selected page instead of substituting a sibling`, async t => {
  const f = await fixture(t); assert.equal(f.tab.navigateToDefinition([1, 0, 0]), true);
  const changed = replacement === "renamed page" ? { type: "page", name: "Different settings", items: [f.tree.beta] } : { type: "group", heading: "No longer a page", items: [] };
  f.refresh({ items: [{ type: "group", items: [f.tree.first] }, { type: "group", items: [changed] }] });
  assert.equal(f.title(), null); assert.equal(Boolean(f.input("alpha")), false); assert.equal(Boolean(f.input("beta")), false); assert.deepEqual(f.writes, []);
});

test("hiding an ancestor invalidates the exact route even while the selected page object survives", async t => {
  const f = await fixture(t); assert.equal(f.tab.navigateToDefinition([1, 0, 0]), true);
  f.tree.items[1].visible = false; f.refresh(f.tree);
  assert.equal(f.title(), null); assert.equal(Boolean(f.input("alpha")), false); assert.equal(Boolean(f.input("beta")), false);
  assert.equal(f.tab.navigateToDefinition([1, 0, 0], f.tree.beta), false);
});

test("duplicate parent and child labels retain their complete numeric route through fresh metadata and branch removal", async t => {
  const f = await fixture(t, nestedPreferences());
  assert.equal(f.tab.navigateToDefinition([1, 0, 0, 0, 0], f.tree.beta), true); assert.equal(f.title(), "Repeated child"); assert.equal(f.doc.activeElement, f.input("beta")); assert.equal(Boolean(f.input("alpha")), false);
  const fresh = nestedPreferences("refreshed"); f.refresh(fresh); assert.equal(f.title(), "Repeated child"); assert.equal(f.input("beta").value, "Beta refreshed"); assert.equal(Boolean(f.input("alpha")), false);
  fresh.parentB.items[0].items = []; f.refresh(fresh);
  assert.equal(f.title(), "Repeated parent", "Only the now-unavailable child branch closes"); assert.equal(Boolean(f.input("alpha")), false); assert.equal(Boolean(f.input("beta")), false);
});

test("manual page-row activation captures the selected duplicate route before a refresh", async t => {
  const f = await fixture(t), pages = f.tab.containerEl.querySelectorAll(".is-clickable"); assert.equal(pages.length, 2);
  pages[1].click(); await f.tab.whenIdle(); onlyBeta(f);
  f.refresh(preferences("refreshed")); onlyBeta(f, "Beta refreshed"); assert.deepEqual(f.writes, []);
});

test("the public names-only page API retains its first-match semantics and then keeps that captured route", async t => {
  const f = await fixture(t); f.tab.navigateToPagePath(["Shared settings"]);
  assert.ok(f.input("alpha")); assert.equal(Boolean(f.input("beta")), false);
  f.refresh(preferences("refreshed")); assert.equal(f.input("alpha").value, "Alpha refreshed"); assert.equal(Boolean(f.input("beta")), false);
  assert.equal(f.tab.navigateToDefinition([1, 0, 0]), true); onlyBeta(f, "Beta refreshed");
});
