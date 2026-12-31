import assert from "node:assert/strict";
import { before, after, afterEach, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { errorLogStub } from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url)), originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
let temporary, SettingTab, FileSettings;
before(async () => {
  temporary = await mkdtemp(join(root, ".runtime/settings-custom-disabled-tests-"));
  const outfile = join(temporary, "actual.mjs");
  await build({ stdin: { contents: 'export {SettingTab} from "./client/settings";export {FileSettings} from "./client/file-settings";', resolveDir: root }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", plugins: [errorLogStub] });
  ({ SettingTab, FileSettings } = await import(pathToFileURL(outfile).href));
});
afterEach(() => { if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument); else delete globalThis.document; });
after(async () => { if (temporary) { assert.match(relative(root, temporary).replaceAll("\\", "/"), /^\.runtime\/settings-custom-disabled-tests-[^/]+$/); await rm(temporary, { recursive: true }); } });

// Document nodes and input events are declared ports. SettingTab, Setting,
// TextComponent, ButtonComponent and FileSettings render bodies are real source.
class NodePort extends EventTarget {
  constructor(document, tag, text = "") { super(); this.ownerDocument = document; this.tagName = tag.toUpperCase(); this.children = []; this.parentElement = null; this.dataset = {}; this.attributes = new Map(); this.style = {}; this.className = ""; this.ownText = text; this.value = ""; this.disabled = false; }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  get textContent() { return this.ownText + this.children.map(node => node.textContent).join(""); }
  set textContent(value) { this.replaceChildren(String(value)); }
  get classList() { return { contains: value => this.className.split(/\s+/).includes(value), add: (...values) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...values])].join(" "); }, remove: (...values) => { this.className = this.className.split(/\s+/).filter(value => !values.includes(value)).join(" "); }, toggle: (value, force) => { const add = force ?? !this.classList.contains(value); this.classList[add ? "add" : "remove"](value); return add; } }; }
  append(...nodes) { for (let node of nodes) { if (typeof node === "string") node = new NodePort(this.ownerDocument, "#text", node); node.remove(); node.parentElement = this; this.children.push(node); } }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { for (const node of [...this.children]) node.remove(); this.ownText = ""; this.append(...nodes); }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(node => node !== this); this.parentElement = null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  contains(node) { return node === this || this.children.some(child => child.contains(node)); }
  matches(selector) { return selector.split(",").some(part => { part = part.trim(); return part.startsWith("[") ? this.attributes.has(part.slice(1, -1)) : this.tagName === part.toUpperCase(); }); }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
}
function fixture() {
  const document = { defaultView: { closed: false }, createElement(tag) { return new NodePort(this, tag); } }; document.body = document.createElement("body");
  Object.defineProperty(globalThis, "document", { configurable: true, value: document });
  const rootNode = {}, app = { changingVault: false, vault: { rootPath: "/synthetic", configDir: ".obsidian", getRoot: () => rootNode }, registerLeaveGuard() {} };
  return { document, app, mount(tab) { document.body.append(tab.containerEl); } };
}

test("real config-folder controls retain unchanged, invalid, busy and retired disabled states across Settings refreshes", async () => {
  const f = fixture(), tab = new FileSettings(f.app, async () => { assert.fail("Rendering and refreshing must not restart"); });
  tab.getSettingDefinitions = () => [{ name: "Override config folder", render: setting => tab.renderConfigDirectory(setting) }];
  tab.owner = () => true; f.mount(tab); await tab.showSettings();
  const [input] = tab.containerEl.querySelectorAll("input"), [button] = tab.containerEl.querySelectorAll("button");
  assert.equal(input.disabled, false); assert.equal(button.disabled, true, "Unchanged default folder must not offer Relaunch");
  input.value = ".alternate"; input.dispatchEvent(new Event("input")); tab.refreshDomState(); assert.equal(button.disabled, false);
  input.value = "../outside"; input.dispatchEvent(new Event("input")); tab.refreshDomState(); assert.equal(button.disabled, true);
  input.value = ".alternate"; input.dispatchEvent(new Event("input")); tab.configurationRestart = true; tab.publish(); tab.refreshDomState(); assert.equal(input.disabled, true); assert.equal(button.disabled, true);
  tab.configurationRestart = false; tab.owner = () => false; tab.publish(); tab.refreshDomState(); assert.equal(input.disabled, true); assert.equal(button.disabled, true);
});

test("custom component disabled state is locally owned when no row policy is declared", async () => {
  const f = fixture(); let input, button;
  const tab = new SettingTab(f.app); tab.getSettingDefinitions = () => [{ name: "Synthetic custom state", render: setting => setting.addText(component => { input = component; component.setDisabled(true); }).addButton(component => { button = component; component.setDisabled(false); }) }];
  f.mount(tab); await tab.showSettings(); for (let count = 0; count < 3; count++) tab.refreshDomState();
  assert.equal(input.disabled, true); assert.equal(input.inputEl.disabled, true); assert.equal(button.disabled, false); assert.equal(button.buttonEl.disabled, false);
});

test("explicit row disabled predicates continue to disable and enable the actual components", async () => {
  const f = fixture(); let disabled = true, input, button;
  const tab = new SettingTab(f.app); tab.getSettingDefinitions = () => [{ name: "Synthetic row policy", disabled: () => disabled, render: setting => setting.addText(component => { input = component; }).addButton(component => { button = component; }) }];
  f.mount(tab); await tab.showSettings(); assert.equal(input.inputEl.disabled, true); assert.equal(button.buttonEl.disabled, true);
  disabled = false; tab.refreshDomState(); assert.equal(input.inputEl.disabled, false); assert.equal(button.buttonEl.disabled, false);
  disabled = true; tab.refreshDomState(); assert.equal(input.inputEl.disabled, true); assert.equal(button.buttonEl.disabled, true);
});

test("a host without a config restart callback keeps Relaunch unavailable after a valid draft and refresh", async () => {
  const f = fixture(), tab = new FileSettings(f.app); tab.getSettingDefinitions = () => [{ name: "Override config folder", render: setting => tab.renderConfigDirectory(setting) }]; tab.owner = () => true;
  f.mount(tab); await tab.showSettings(); const [input] = tab.containerEl.querySelectorAll("input"), [button] = tab.containerEl.querySelectorAll("button");
  input.value = ".alternate"; input.dispatchEvent(new Event("input")); tab.refreshDomState(); assert.equal(input.disabled, false); assert.equal(button.disabled, true);
});
