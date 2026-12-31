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
    export class SearchComponent extends TextComponent {constructor(container){super(container);this.inputEl.type="search"}}
    export class SecretComponent{}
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
  closest(selector) { for (let node = this; node; node = node.parentElement) if (selector.split(",").some(value => node.matches(value.trim()))) return node; return null; }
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
  const row = f.input("beta").closest(".setting-item"); assert.deepEqual(row.scrolled, { block: "center", behavior: "instant" }); assert.equal(row.classList.contains("settings-search-highlight"), true);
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

const filterGroup = (heading, items) => ({ type: "list", heading, search: { placeholder: "Filter " + heading, match: (definition, query) => definition.name.includes(query) }, items });
const setLocalQuery = async (f, input, query) => { input.value = query; input.dispatchEvent(new Event("input")); await f.tab.whenIdle(); };

test("an exact global result clears only its blocking local filter and retains actual draft/control identities", async t => {
  const target = { name: "Target", control: { type: "text", key: "target", defaultValue: "Saved target" } };
  const peer = { name: "Peer", control: { type: "text", key: "peer", defaultValue: "Saved peer" } };
  const other = { name: "Other", control: { type: "text", key: "other", defaultValue: "Saved other" } };
  const f = await fixture(t, { items: [filterGroup("Main", [target, peer]), filterGroup("Other", [other])] });
  const [mainSearch, otherSearch] = f.tab.containerEl.querySelectorAll("input").filter(input => input.type === "search");
  const targetInput = f.input("target"), peerInput = f.input("peer"); targetInput.value = "Unsubmitted target draft"; peerInput.value = "Unsubmitted peer draft";
  await setLocalQuery(f, mainSearch, "Peer"); await setLocalQuery(f, otherSearch, "no-local-match");
  assert.equal(targetInput.closest(".setting-item").hidden, true);
  assert.equal(f.tab.navigateToDefinition([0, 0], target), true);
  assert.equal(mainSearch.value, ""); assert.equal(otherSearch.value, "no-local-match");
  assert.equal(f.input("target"), targetInput); assert.equal(f.input("peer"), peerInput);
  assert.equal(targetInput.value, "Unsubmitted target draft"); assert.equal(peerInput.value, "Unsubmitted peer draft");
  assert.equal(f.doc.activeElement, targetInput); assert.equal(targetInput.closest(".setting-item").hidden, false); assert.deepEqual(f.writes, []);
});

test("global navigation never clears filters to reveal an explicitly hidden or changed preference", async t => {
  const target = { name: "Target", visible: false, control: { type: "text", key: "target" } };
  const f = await fixture(t, { items: [filterGroup("Main", [target])] });
  const search = f.tab.containerEl.querySelectorAll("input").find(input => input.type === "search");
  await setLocalQuery(f, search, "keep this filter");
  assert.equal(f.tab.navigateToDefinition([0, 0], target), false); assert.equal(search.value, "keep this filter");
  target.visible = true;
  assert.equal(f.tab.navigateToDefinition([0, 0], { ...target, name: "Old target" }), false); assert.equal(search.value, "keep this filter"); assert.deepEqual(f.writes, []);
});

test("local filters belong to their exact duplicate page route", async t => {
  const first = { type: "page", name: "Repeated", items: [filterGroup("Same list", [{ name: "First target" }])] };
  const second = { type: "page", name: "Repeated", items: [filterGroup("Same list", [{ name: "Second target" }])] };
  const f = await fixture(t, { items: [first, second] });
  assert.equal(f.tab.navigateToDefinition([0], first), true);
  let search = f.tab.containerEl.querySelectorAll("input").find(input => input.type === "search");
  await setLocalQuery(f, search, "First");
  assert.equal(f.tab.navigateToDefinition([1], second), true);
  search = f.tab.containerEl.querySelectorAll("input").find(input => input.type === "search"); assert.equal(search.value, "");
  await setLocalQuery(f, search, "Second");
  assert.equal(f.tab.navigateToDefinition([0], first), true);
  search = f.tab.containerEl.querySelectorAll("input").find(input => input.type === "search"); assert.equal(search.value, "First"); assert.deepEqual(f.writes, []);
});

test("manual nested navigation focuses Back and restores the exact duplicate origin on return", async t => {
  const f = await fixture(t, nestedPreferences());
  const parents = f.tab.containerEl.querySelectorAll(".is-clickable"); parents[1].focus(); parents[1].click(); await f.tab.whenIdle();
  let title = f.tab.containerEl.querySelector(".setting-page-titlebar"); assert.equal(f.doc.activeElement, title.querySelector("button"));
  let children = f.tab.containerEl.querySelectorAll(".is-clickable"); assert.equal(children.length, 1); children[0].focus(); children[0].click(); await f.tab.whenIdle();
  title = f.tab.containerEl.querySelector(".setting-page-titlebar"); assert.equal(f.doc.activeElement, title.querySelector("button"));
  title.querySelector("button").click(); await f.tab.whenIdle();
  children = f.tab.containerEl.querySelectorAll(".is-clickable"); assert.equal(f.doc.activeElement, children[0]); assert.equal(f.title(), "Repeated parent");
  f.tab.containerEl.querySelector(".setting-page-titlebar").querySelector("button").click(); await f.tab.whenIdle();
  const after = f.tab.containerEl.querySelectorAll(".is-clickable"); assert.equal(f.doc.activeElement, after[1]); assert.equal(f.title(), null); assert.deepEqual(f.writes, []);
});

test("preference focus skips hidden custom controls and reaches the enabled visible action", async t => {
  let hidden, disabled, action;
  const target = { name: "Custom target", render: setting => { const doc = setting.controlEl.ownerDocument;
    hidden = doc.createElement("input"); hidden.type = "hidden"; disabled = doc.createElement("button"); disabled.disabled = true;
    action = doc.createElement("button"); action.textContent = "Manage"; setting.controlEl.append(hidden, disabled, action);
  } };
  const f = await fixture(t, { items: [target] });
  assert.equal(f.tab.navigateToDefinition([0], target), true); assert.equal(f.doc.activeElement, action); assert.equal(hidden.type, "hidden"); assert.deepEqual(f.writes, []);
});

test("shared preference objects still focus the exact numeric occurrence", async t => {
  const shared = { name: "Shared target", control: { type: "text", key: "shared", defaultValue: "Saved" } };
  const f = await fixture(t, { items: [filterGroup("First list", [shared]), filterGroup("Second list", [shared])] });
  const inputs = f.tab.containerEl.querySelectorAll('[data-setting-key="shared"]').map(row => row.querySelector("input"));
  inputs[0].value = "First unsubmitted draft"; inputs[1].value = "Second unsubmitted draft";
  assert.equal(f.tab.navigateToDefinition([0, 0], shared), true); assert.ok(f.doc.activeElement === inputs[0], "First numeric occurrence receives focus");
  assert.equal(f.tab.navigateToDefinition([1, 0], shared), true); assert.ok(f.doc.activeElement === inputs[1], "Second numeric occurrence receives focus");
  assert.equal(inputs[0].value, "First unsubmitted draft"); assert.equal(inputs[1].value, "Second unsubmitted draft"); assert.deepEqual(f.writes, []);
});

test("shared page objects retain their exact origin and independent local query", async t => {
  const shared = { type: "page", name: "Shared page", items: [filterGroup("One list", [{ name: "Target" }])] };
  const f = await fixture(t, { items: [filterGroup("First branch", [shared]), filterGroup("Second branch", [shared])] });
  assert.equal(f.tab.navigateToDefinition([1, 0], shared), true);
  let search = f.tab.containerEl.querySelectorAll("input").find(input => input.type === "search"); await setLocalQuery(f, search, "Second-only query");
  f.tab.closePage(); let rows = f.tab.containerEl.querySelectorAll(".is-clickable"); assert.ok(f.doc.activeElement === rows[1], "Back returns to the selected occurrence");
  assert.equal(f.tab.navigateToDefinition([0, 0], shared), true); search = f.tab.containerEl.querySelectorAll("input").find(input => input.type === "search"); assert.equal(search.value, "");
  assert.equal(f.tab.navigateToDefinition([1, 0], shared), true); search = f.tab.containerEl.querySelectorAll("input").find(input => input.type === "search"); assert.equal(search.value, "Second-only query");
  assert.deepEqual(f.writes, []);
});

test("the exact shared-list occurrence clears its own search without unfiltering its sibling", async t => {
  const target = { name: "Target", control: { type: "text", key: "target", defaultValue: "Saved" } }, shared = filterGroup("Shared list", [target]);
  const f = await fixture(t, { items: [{ type: "group", items: [shared] }, { type: "group", items: [shared] }] });
  const searches = f.tab.containerEl.querySelectorAll("input").filter(input => input.type === "search");
  const rows = f.tab.containerEl.querySelectorAll('[data-setting-key="target"]');
  await setLocalQuery(f, searches[0], "Hide first"); await setLocalQuery(f, searches[1], "Hide second");
  assert.equal(f.tab.navigateToDefinition([0, 0, 0], target), true);
  assert.equal(searches[0].value, ""); assert.equal(searches[1].value, "Hide second"); assert.equal(rows[0].hidden, false); assert.equal(rows[1].hidden, true);
  assert.ok(f.doc.activeElement === rows[0].querySelector("input")); assert.deepEqual(f.writes, []);
});

test("disabled or hidden custom descendants cannot receive preference focus even with tabindex zero", async t => {
  let disabled, visible;
  const target = { name: "Target", render: setting => { const doc = setting.controlEl.ownerDocument;
    disabled = doc.createElement("button"); disabled.disabled = true; disabled.setAttribute("tabindex", "0");
    const wrapper = doc.createElement("div"); wrapper.hidden = true; wrapper.append(doc.createElement("input"));
    visible = doc.createElement("button"); setting.controlEl.append(disabled, wrapper, visible);
  } };
  const f = await fixture(t, { items: [target] }); assert.equal(f.tab.navigateToDefinition([0], target), true);
  assert.ok(f.doc.activeElement === visible, "Only the visible enabled control receives focus"); assert.equal(disabled.disabled, true); assert.deepEqual(f.writes, []);
});

test("detached or closed preference routes do not change a retained local filter", async t => {
  const target = { name: "Target" }, f = await fixture(t, { items: [filterGroup("Main", [target])] });
  const search = f.tab.containerEl.querySelectorAll("input").find(input => input.type === "search"); await setLocalQuery(f, search, "Retain filter");
  f.tab.containerEl.remove(); assert.equal(f.tab.navigateToDefinition([0, 0], target), false); assert.equal(search.value, "Retain filter");
  f.doc.body.append(f.tab.containerEl); await f.tab.closeSettings(); assert.equal(f.tab.navigateToDefinition([0, 0], target), false); assert.equal(search.value, "Retain filter"); assert.deepEqual(f.writes, []);
});

const queryPage = name => ({ type: "page", name, items: [filterGroup("Same list", [{ name: "Target", control: { type: "text", key: "target" } }])] });
const localInput = f => f.tab.containerEl.querySelectorAll("input").find(input => input.type === "search");
for (const inPlace of [false, true]) test(`a retained named page keeps its local query through ${inPlace ? "in-place" : "new-array"} reordering`, async t => {
  const first = queryPage("First"), second = queryPage("Second"), tree = { items: [first, second] }, f = await fixture(t, tree);
  assert.equal(f.tab.navigateToDefinition([1], second), true); await setLocalQuery(f, localInput(f), "Second query");
  if (inPlace) { tree.items.reverse(); } else { tree.items = [second, first]; }
  f.refresh(tree); assert.equal(f.title(), "Second"); assert.equal(localInput(f).value, "Second query"); assert.deepEqual(f.writes, []);
});

test("cached sibling queries are remapped atomically when retained pages exchange positions", async t => {
  const first = queryPage("First"), second = queryPage("Second"), tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0], first); await setLocalQuery(f, localInput(f), "First query");
  f.tab.navigateToDefinition([1], second); await setLocalQuery(f, localInput(f), "Second query");
  tree.items = [second, first]; f.refresh(tree); assert.equal(localInput(f).value, "Second query");
  f.tab.navigateToDefinition([1], first); assert.equal(localInput(f).value, "First query");
  f.tab.navigateToDefinition([0], second); assert.equal(localInput(f).value, "Second query"); assert.deepEqual(f.writes, []);
});

test("a shared group follows its unambiguous retained page owner without merging sibling queries", async t => {
  const shared = filterGroup("Shared filter", [{ name: "Target" }]), first = { type: "page", name: "First", items: [shared] }, second = { type: "page", name: "Second", items: [shared] }, tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0], first); await setLocalQuery(f, localInput(f), "First owner"); f.tab.navigateToDefinition([1], second); await setLocalQuery(f, localInput(f), "Second owner");
  tree.items.reverse(); f.refresh(tree); assert.equal(localInput(f).value, "Second owner"); f.tab.navigateToDefinition([1], first); assert.equal(localInput(f).value, "First owner"); assert.deepEqual(f.writes, []);
});

test("shared page occurrences follow distinct retained ancestor branches through a move", async t => {
  const shared = queryPage("Repeated"), first = { type: "group", heading: "First", items: [shared] }, second = { type: "group", heading: "Second", items: [shared] }, tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0, 0], shared); await setLocalQuery(f, localInput(f), "First occurrence"); f.tab.navigateToDefinition([1, 0], shared); await setLocalQuery(f, localInput(f), "Second occurrence");
  tree.items = [second, first]; f.refresh(tree); assert.equal(localInput(f).value, "Second occurrence");
  f.tab.closePage(); assert.ok(f.doc.activeElement === f.tab.containerEl.querySelectorAll(".is-clickable")[0], "Back follows the retained owning branch to its new occurrence");
  f.tab.navigateToDefinition([0, 0], shared); assert.equal(localInput(f).value, "Second occurrence");
  f.tab.navigateToDefinition([1, 0], shared); assert.equal(localInput(f).value, "First occurrence"); assert.deepEqual(f.writes, []);
});

test("fresh same-route metadata retains independent queries after an ordinary refresh", async t => {
  const make = () => ({ items: [queryPage("First"), queryPage("Second")] }), tree = make(), f = await fixture(t, tree);
  f.tab.navigateToDefinition([0], tree.items[0]); await setLocalQuery(f, localInput(f), "First fresh query"); f.tab.navigateToDefinition([1], tree.items[1]); await setLocalQuery(f, localInput(f), "Second fresh query");
  const fresh = make(); f.refresh(fresh); assert.equal(localInput(f).value, "Second fresh query"); f.tab.navigateToDefinition([0], fresh.items[0]); assert.equal(localInput(f).value, "First fresh query"); assert.deepEqual(f.writes, []);
});

test("a retained group move wins over a removed sibling's otherwise matching numeric fallback", async t => {
  const retained = filterGroup("Same", [{ name: "Retained" }]), removed = filterGroup("Same", [{ name: "Removed" }]), f = await fixture(t, { items: [retained, removed] });
  let inputs = f.tab.containerEl.querySelectorAll("input").filter(input => input.type === "search"); await setLocalQuery(f, inputs[0], "Retained owner"); await setLocalQuery(f, inputs[1], "Removed owner");
  f.refresh({ items: [filterGroup("Same", [{ name: "Replacement" }]), retained] }); inputs = f.tab.containerEl.querySelectorAll("input").filter(input => input.type === "search");
  assert.equal(inputs[0].value, ""); assert.equal(inputs[1].value, "Retained owner"); assert.deepEqual(f.writes, []);
});

test("replacing a local filter with a semantically different owner does not inherit its stale query", async t => {
  const f = await fixture(t, { items: [filterGroup("Old scope", [{ name: "Old" }])] }); await setLocalQuery(f, localInput(f), "Old owner query");
  f.refresh({ items: [filterGroup("New scope", [{ name: "New" }])] }); assert.equal(localInput(f).value, ""); assert.deepEqual(f.writes, []);
});

test("an inactive page with unreadable optional child metadata does not break the visible page", async t => {
  const inactive = { type: "page", name: "Not opened" }; Object.defineProperty(inactive, "items", { get() { throw Error("Inactive plugin metadata unavailable"); } });
  const f = await fixture(t, { items: [filterGroup("Visible", [{ name: "Visible target", control: { type: "text", key: "visible", defaultValue: "Kept" } }]), inactive] });
  assert.equal(f.input("visible").value, "Kept"); assert.equal(f.tab.navigateToDefinition([0, 0]), true); assert.ok(f.doc.activeElement === f.input("visible")); assert.deepEqual(f.writes, []);
});

for (const cached of ["removed", "both", "survivor"]) test(`a removed shared group occurrence cannot leak or clobber its surviving sibling (${cached} cached)`, async t => {
  const shared = filterGroup("Shared", [{ name: "Target" }]), first = { type: "page", name: "A", items: [shared] }, second = { type: "page", name: "B", items: [shared] }, tree = { items: [first, second] }, f = await fixture(t, tree);
  if (cached !== "survivor") { f.tab.navigateToDefinition([0], first); await setLocalQuery(f, localInput(f), "Removed query"); }
  if (cached !== "removed") { f.tab.navigateToDefinition([1], second); await setLocalQuery(f, localInput(f), "Surviving query"); }
  first.items = []; tree.items = [second, first]; f.refresh(tree); f.tab.navigateToDefinition([0], second);
  assert.equal(localInput(f).value, cached === "removed" ? "" : "Surviving query"); assert.deepEqual(f.writes, []);
});

for (const cached of ["removed", "both"]) test(`removing a shared page retires its selected occurrence rather than adopting the displaced sibling (${cached})`, async t => {
  const shared = queryPage("Repeated"), first = { type: "group", heading: "A", items: [shared] }, second = { type: "group", heading: "B", items: [shared] }, tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0, 0], shared); await setLocalQuery(f, localInput(f), "Removed page query");
  if (cached === "both") { f.tab.navigateToDefinition([1, 0], shared); await setLocalQuery(f, localInput(f), "Surviving page query"); f.tab.navigateToDefinition([0, 0], shared); }
  first.items = []; tree.items = [second, first]; f.refresh(tree); assert.equal(f.title(), null, "The selected owning branch lost this page"); assert.equal(localInput(f), undefined);
  f.tab.navigateToDefinition([0, 0], shared); assert.equal(localInput(f).value, cached === "both" ? "Surviving page query" : ""); f.tab.closePage(); assert.ok(f.doc.activeElement === f.tab.containerEl.querySelector(".is-clickable")); assert.deepEqual(f.writes, []);
});

test("the surviving shared page retains its query and Back origin when another occurrence disappears", async t => {
  const shared = queryPage("Repeated"), first = { type: "group", heading: "A", items: [shared] }, second = { type: "group", heading: "B", items: [shared] }, tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([1, 0], shared); await setLocalQuery(f, localInput(f), "B query"); first.items = []; tree.items.reverse(); f.refresh(tree);
  assert.equal(f.title(), "Repeated"); assert.equal(localInput(f).value, "B query"); f.tab.closePage(); assert.ok(f.doc.activeElement === f.tab.containerEl.querySelector(".is-clickable")); assert.deepEqual(f.writes, []);
});

test("two shared ordinal filters stay separate inside an unambiguously moved owner", async t => {
  const shared = filterGroup("Shared", [{ name: "Target" }]), owner = { type: "page", name: "A", items: [shared, shared] }, peer = queryPage("B"), tree = { items: [owner, peer] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0], owner); let inputs = f.tab.containerEl.querySelectorAll("input").filter(input => input.type === "search"); await setLocalQuery(f, inputs[0], "First ordinal"); await setLocalQuery(f, inputs[1], "Second ordinal");
  tree.items.reverse(); f.refresh(tree); inputs = f.tab.containerEl.querySelectorAll("input").filter(input => input.type === "search"); assert.equal(inputs[0].value, "First ordinal"); assert.equal(inputs[1].value, "Second ordinal"); assert.deepEqual(f.writes, []);
});

test("fresh same-route parent objects can retain separately shared child queries", async t => {
  const shared = filterGroup("Shared", [{ name: "Target" }]), make = () => ({ items: [{ type: "page", name: "A", items: [shared] }, { type: "page", name: "B", items: [shared] }] }), tree = make(), f = await fixture(t, tree);
  f.tab.navigateToDefinition([0], tree.items[0]); await setLocalQuery(f, localInput(f), "A fresh parent"); f.tab.navigateToDefinition([1], tree.items[1]); await setLocalQuery(f, localInput(f), "B fresh parent"); const fresh = make(); f.refresh(fresh);
  assert.equal(localInput(f).value, "B fresh parent"); f.tab.navigateToDefinition([0], fresh.items[0]); assert.equal(localInput(f).value, "A fresh parent"); assert.deepEqual(f.writes, []);
});

test("fresh filter descendants remain in their retained owning pages when those pages move", async t => {
  const first = queryPage("A"), second = queryPage("B"), tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0], first); await setLocalQuery(f, localInput(f), "A refreshed child"); f.tab.navigateToDefinition([1], second); await setLocalQuery(f, localInput(f), "B refreshed child");
  first.items = queryPage("A").items; second.items = queryPage("B").items; tree.items.reverse(); f.refresh(tree); assert.equal(localInput(f).value, "B refreshed child"); f.tab.navigateToDefinition([1], first); assert.equal(localInput(f).value, "A refreshed child"); assert.deepEqual(f.writes, []);
});

for (const cached of ["removed", "both"]) test(`a removed equal-label owner cannot borrow a shared descendant from a looser retained ancestor (${cached})`, async t => {
  const shared = filterGroup("Shared", [{ name: "Target" }]), firstPage = { type: "page", name: "Repeated", items: [shared] }, secondPage = { type: "page", name: "Repeated", items: [shared] };
  const first = { type: "group", heading: "Outer A", items: [firstPage] }, second = { type: "group", heading: "Outer B", items: [secondPage] }, tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0, 0], firstPage); await setLocalQuery(f, localInput(f), "Removed nested owner");
  if (cached === "both") { f.tab.navigateToDefinition([1, 0], secondPage); await setLocalQuery(f, localInput(f), "Surviving nested owner"); }
  first.items = [secondPage]; second.items = []; f.refresh(tree); f.tab.navigateToDefinition([0, 0], secondPage);
  assert.equal(localInput(f).value, cached === "both" ? "Surviving nested owner" : ""); assert.deepEqual(f.writes, []);
});

test("removing an equal-label parent retires the selected shared subpage without following its sibling", async t => {
  const shared = queryPage("Shared child"), firstPage = { type: "page", name: "Repeated parent", items: [shared] }, secondPage = { type: "page", name: "Repeated parent", items: [shared] };
  const first = { type: "group", heading: "Outer A", items: [firstPage] }, second = { type: "group", heading: "Outer B", items: [secondPage] }, tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0, 0, 0], shared); await setLocalQuery(f, localInput(f), "Removed parent query"); f.tab.navigateToDefinition([1, 0, 0], shared); await setLocalQuery(f, localInput(f), "Surviving parent query"); f.tab.navigateToDefinition([0, 0, 0], shared);
  first.items = [secondPage]; second.items = []; f.refresh(tree); assert.equal(f.title(), null); assert.equal(localInput(f), undefined);
  f.tab.navigateToDefinition([0, 0, 0], shared); assert.equal(localInput(f).value, "Surviving parent query"); assert.deepEqual(f.writes, []);
});

test("the retained equal-label parent and its shared subpage keep Back focus after moving containers", async t => {
  const shared = queryPage("Shared child"), firstPage = { type: "page", name: "Repeated parent", items: [shared] }, secondPage = { type: "page", name: "Repeated parent", items: [shared] };
  const first = { type: "group", heading: "Outer A", items: [firstPage] }, second = { type: "group", heading: "Outer B", items: [secondPage] }, tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([1, 0, 0], shared); await setLocalQuery(f, localInput(f), "Retained parent query"); first.items = [secondPage]; second.items = []; f.refresh(tree);
  assert.equal(f.title(), "Shared child"); assert.equal(localInput(f).value, "Retained parent query"); f.tab.closePage(); assert.equal(f.title(), "Repeated parent"); assert.ok(f.doc.activeElement === f.tab.containerEl.querySelector(".is-clickable")); f.tab.closePage(); assert.equal(f.title(), null); assert.ok(f.doc.activeElement === f.tab.containerEl.querySelector(".is-clickable")); assert.deepEqual(f.writes, []);
});

test("a newly shared filter keeps its original uniquely retained page's query", async t => {
  const shared = filterGroup("Shared", [{ name: "Target" }]), first = { type: "page", name: "A", items: [shared] }, second = { type: "page", name: "B", items: [shared] }, tree = { items: [first] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0], first); await setLocalQuery(f, localInput(f), "Original A owner"); tree.items.push(second); f.refresh(tree);
  assert.equal(f.title(), "A"); assert.equal(localInput(f).value, "Original A owner"); f.tab.navigateToDefinition([1], second); assert.equal(localInput(f).value, ""); f.tab.navigateToDefinition([0], first); assert.equal(localInput(f).value, "Original A owner"); assert.deepEqual(f.writes, []);
});

test("a newly shared page retains the original ancestor, local query and Back origin", async t => {
  const shared = queryPage("Shared page"), first = { type: "group", heading: "A", items: [shared] }, second = { type: "group", heading: "B", items: [shared] }, tree = { items: [first] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0, 0], shared); await setLocalQuery(f, localInput(f), "Original shared-page owner"); tree.items.push(second); f.refresh(tree);
  assert.equal(f.title(), "Shared page"); assert.equal(localInput(f).value, "Original shared-page owner"); f.tab.closePage(); assert.ok(f.doc.activeElement === f.tab.containerEl.querySelectorAll(".is-clickable")[0]);
  f.tab.navigateToDefinition([1, 0], shared); assert.equal(localInput(f).value, ""); f.tab.navigateToDefinition([0, 0], shared); assert.equal(localInput(f).value, "Original shared-page owner"); assert.deepEqual(f.writes, []);
});

test("removing then restoring a shared occurrence preserves its survivor without resurrecting the retired query", async t => {
  const shared = queryPage("Shared"), first = { type: "group", heading: "A", items: [shared] }, second = { type: "group", heading: "B", items: [shared] }, tree = { items: [first, second] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0, 0], shared); await setLocalQuery(f, localInput(f), "Retire A"); f.tab.navigateToDefinition([1, 0], shared); await setLocalQuery(f, localInput(f), "Keep B");
  first.items = []; tree.items = [second, first]; f.refresh(tree); assert.equal(localInput(f).value, "Keep B");
  first.items = [shared]; tree.items = [first, second]; f.refresh(tree); assert.equal(f.title(), "Shared"); assert.equal(localInput(f).value, "Keep B"); f.tab.closePage(); assert.ok(f.doc.activeElement === f.tab.containerEl.querySelectorAll(".is-clickable")[1]);
  f.tab.navigateToDefinition([0, 0], shared); assert.equal(localInput(f).value, ""); f.tab.navigateToDefinition([1, 0], shared); assert.equal(localInput(f).value, "Keep B"); assert.deepEqual(f.writes, []);
});

test("fresh filter descendants keep their original context while their parent becomes shared", async t => {
  const page = queryPage("Shared"), first = { type: "group", heading: "A", items: [page] }, second = { type: "group", heading: "B", items: [page] }, tree = { items: [first] }, f = await fixture(t, tree);
  f.tab.navigateToDefinition([0, 0], page); await setLocalQuery(f, localInput(f), "A fresh child"); page.items = queryPage("Shared").items; tree.items.push(second); f.refresh(tree);
  assert.equal(f.title(), "Shared"); assert.equal(localInput(f).value, "A fresh child"); f.tab.navigateToDefinition([1, 0], page); assert.equal(localInput(f).value, ""); f.tab.navigateToDefinition([0, 0], page); assert.equal(localInput(f).value, "A fresh child"); assert.deepEqual(f.writes, []);
});
