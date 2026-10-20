import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, installSettingsNavigation, settingsNavigationMatches;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/settings-navigation-tests-"));
  const outfile = join(directory, "navigation.mjs");
  await build({ entryPoints: [join(root, "client/settings-navigation.ts")], outfile, bundle: true, format: "esm", platform: "node", logLevel: "silent" });
  ({ installSettingsNavigation, settingsNavigationMatches } = await import(pathToFileURL(outfile).href));
});
after(async () => {
  if (directory) {
    assert.equal(resolve(dirname(directory)), resolve(root, ".runtime"));
    assert.match(directory.slice(dirname(directory).length + 1), /^settings-navigation-tests-[^\\/]+$/);
    await rm(directory, { recursive: true, force: true });
  }
});

// An event/ownership model, not browser layout. Root validation uses actual app controls.
class Element extends EventTarget {
  constructor(doc, tag = "div", attrs = {}) {
    super(); this.ownerDocument = doc; this.tagName = tag.toUpperCase(); this.attrs = new Map(Object.entries(attrs));
    this.children = []; this.parentElement = null; this.hidden = false; this.disabled = false; this.value = ""; this.textContent = ""; this.clicks = 0;
  }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  hasAttribute(name) { return this.attrs.has(name); }
  append(...nodes) {
    for (const node of nodes) { node.remove(); node.parentElement = this; node.adopt(this.ownerDocument); this.children.push(node); }
  }
  adopt(doc) { this.ownerDocument = doc; for (const child of this.children) child.adopt(doc); }
  remove() { if (this.parentElement) { this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; } }
  matches(selector) {
    if (selector.startsWith("#")) return this.getAttribute("id") === selector.slice(1);
    if (selector.startsWith(".")) return (this.getAttribute("class") ?? "").split(/\s+/).includes(selector.slice(1));
    if (/^\[[\w-]+\]$/.test(selector)) return this.hasAttribute(selector.slice(1, -1));
    throw Error("Unknown model selector " + selector);
  }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  focus() { this.ownerDocument.activeElement = this; }
  click() { this.clicks++; this.dispatchEvent(new Event("click")); }
}

function environment(pluginNames = ["Café tools", "Export helper"]) {
  const doc = { observers: new Set(), activeElement: null, querySelector(selector) { return this.body.querySelector(selector); } };
  const win = new EventTarget(); doc.defaultView = win;
  win.MutationObserver = class {
    constructor(callback) { this.callback = callback; this.active = false; this.disconnects = 0; }
    observe(target, options) { this.target = target; this.options = options; this.active = true; doc.observers.add(this); }
    disconnect() { this.disconnects++; this.active = false; doc.observers.delete(this); }
  };
  doc.mutate = () => { for (const observer of [...doc.observers]) observer.callback([]); };
  doc.body = new Element(doc, "body"); doc.activeElement = doc.body;
  const dialog = new Element(doc, "dialog", { id: "settings-dialog" }); dialog.open = true;
  const navigation = new Element(doc, "aside", { class: "settings-navigation" });
  const input = new Element(doc, "input", { "data-settings-nav-search": "" });
  const empty = new Element(doc, "p", { "data-settings-nav-empty": "" }); empty.textContent = "No matching settings pages."; empty.hidden = true;
  const options = new Element(doc, "section", { "data-settings-nav-group": "options" });
  const plugins = new Element(doc, "section", { "data-settings-nav-group": "plugins" });
  const calls = [], content = new Element(doc, "section", { id: "plugin-settings-host" });
  const widget = new Element(doc, "textarea"); widget.value = "Unsaved plugin widget content"; content.append(widget);
  const button = (label, group = options) => {
    const result = new Element(doc, "button", { "data-settings-nav-item": "", "data-settings-nav-label": label }); result.textContent = label;
    result.addEventListener("click", () => calls.push(label)); group.append(result); return result;
  };
  const pages = ["About this build", "Appearance", "Editor", "Files and links", "Hotkeys", "Core plugins", "Community plugins"].map(label => button(label));
  pages[1].setAttribute("aria-current", "page"); pages[1].setAttribute("class", "is-active");
  const pluginButtons = pluginNames.map(label => button(label, plugins));
  navigation.append(input, options, plugins, empty); dialog.append(navigation, content); doc.body.append(dialog);
  const query = value => { input.value = value; input.dispatchEvent(new Event("input")); };
  const key = (name, extra = {}) => { const event = new Event("keydown", { cancelable: true, bubbles: true }); Object.assign(event, { key: name, ...extra }); input.dispatchEvent(event); return event; };
  const visible = () => navigation.querySelectorAll("[data-settings-nav-item]").filter(item => !item.hidden).map(item => item.textContent);
  return { doc, win, dialog, navigation, input, empty, options, plugins, pages, pluginButtons, calls, content, widget, button, query, key, visible };
}

test("Page-name filtering handles case, folded accents, whitespace, multiple words and literal text", () => {
  assert.equal(settingsNavigationMatches("Files and links", "  LINKS  files "), true);
  assert.equal(settingsNavigationMatches("Café 中文 tools", "CAFE 中文"), true);
  assert.equal(settingsNavigationMatches("Appearance", "editor"), false);
  assert.equal(settingsNavigationMatches("<literal> plugin", "<literal>"), true);
  assert.equal(settingsNavigationMatches("Appearance", " \n\t "), true);
  assert.equal(settingsNavigationMatches("a".repeat(200), "a".repeat(201)), true, "Programmatic input is bounded to the same maximum as the search field.");
});

test("Filtering changes only existing navigation visibility and preserves active page, callbacks and plugin content", () => {
  const f = environment(), api = installSettingsNavigation(f.doc), active = f.pages[1], widget = f.widget;
  assert.equal(f.visible().length, 9); assert.equal(f.plugins.hidden, false); assert.equal(f.empty.hidden, true);
  f.input.focus(); f.query("appearance");
  assert.deepEqual(f.visible(), ["Appearance"]); assert.equal(f.options.hidden, false); assert.equal(f.plugins.hidden, true);
  assert.equal(f.doc.activeElement, f.input); assert.deepEqual(f.calls, []);
  assert.equal(active.getAttribute("aria-current"), "page"); assert.equal(active.getAttribute("class"), "is-active");
  assert.equal(f.content.children[0], widget); assert.equal(widget.value, "Unsaved plugin widget content");
  f.query("cafe"); assert.deepEqual(f.visible(), ["Café tools"]); assert.equal(f.options.hidden, true); assert.equal(f.plugins.hidden, false);
  f.pluginButtons[0].click(); assert.deepEqual(f.calls, ["Café tools"]); assert.equal(widget.value, "Unsaved plugin widget content");
  api.dispose();
});

test("Empty groups and unmatched searches show a bounded empty state without switching the current page", () => {
  const f = environment([]), api = installSettingsNavigation(f.doc);
  assert.equal(f.plugins.hidden, true); f.query("No such <page>");
  assert.deepEqual(f.visible(), []); assert.equal(f.options.hidden, true); assert.equal(f.plugins.hidden, true); assert.equal(f.empty.hidden, false);
  assert.equal(f.empty.textContent, "No matching settings pages."); assert.deepEqual(f.calls, []);
  const enter = f.key("Enter"); assert.equal(enter.defaultPrevented, false); assert.deepEqual(f.calls, []);
  f.query(""); assert.equal(f.empty.hidden, true); assert.equal(f.visible().length, 7); assert.equal(f.plugins.hidden, true);
  api.dispose();
});

test("Dynamic plugin insertion, renaming and removal refresh the active filter without replacing its content", () => {
  const f = environment([]), api = installSettingsNavigation(f.doc); f.query("cafe");
  const added = f.button("Café plugin", f.plugins); f.doc.mutate();
  assert.deepEqual(f.visible(), ["Café plugin"]); assert.equal(f.plugins.hidden, false); assert.equal(f.empty.hidden, true);
  added.textContent = "Different plugin"; added.setAttribute("data-settings-nav-label", "Different plugin"); f.doc.mutate();
  assert.deepEqual(f.visible(), []); assert.equal(f.empty.hidden, false);
  added.remove(); f.doc.mutate(); assert.equal(f.plugins.hidden, true); assert.equal(f.widget.value, "Unsaved plugin widget content");
  const observer = [...f.doc.observers][0]; assert.deepEqual(observer.options.attributeFilter, ["data-settings-nav-label"]); assert.equal(observer.options.characterData, true);
  api.dispose();
});

test("Enter opens the first available matched page while ArrowDown only moves focus", () => {
  const f = environment(), api = installSettingsNavigation(f.doc); f.query("plugins");
  f.pages[5].disabled = true;
  const down = f.key("ArrowDown"); assert.equal(down.defaultPrevented, true); assert.equal(f.doc.activeElement, f.pages[6]); assert.deepEqual(f.calls, []);
  const enter = f.key("Enter"); assert.equal(enter.defaultPrevented, true); assert.equal(f.doc.activeElement, f.pages[6]); assert.deepEqual(f.calls, ["Community plugins"]);
  api.dispose();
});

test("Composing, handled and modified keys do not activate a page or change the query", () => {
  const f = environment(), api = installSettingsNavigation(f.doc); f.query("appearance"); f.input.focus();
  for (const extra of [{ isComposing: true }, { ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    const enter = f.key("Enter", extra), escape = f.key("Escape", extra); assert.equal(enter.defaultPrevented, false); assert.equal(escape.defaultPrevented, false);
  }
  const handled = new Event("keydown", { cancelable: true }); Object.assign(handled, { key: "Enter" }); handled.preventDefault(); f.input.dispatchEvent(handled);
  assert.deepEqual(f.calls, []); assert.equal(f.doc.activeElement, f.input); assert.equal(f.input.value, "appearance");
  api.dispose();
});

test("Escape clears a query before native dialog dismissal, and close resets filtering without activation", () => {
  const f = environment(), api = installSettingsNavigation(f.doc); f.query("appearance");
  assert.equal(f.key("Escape").defaultPrevented, true); assert.equal(f.input.value, ""); assert.equal(f.visible().length, 9); assert.equal(f.dialog.open, true);
  assert.equal(f.key("Escape").defaultPrevented, false, "An empty search leaves Escape to the existing native dialog behavior.");
  f.query("hotkeys"); f.dialog.open = false; f.dialog.dispatchEvent(new Event("close"));
  assert.equal(f.input.value, ""); assert.equal(f.visible().length, 9); assert.deepEqual(f.calls, []);
  api.dispose();
});

test("Retained search events cannot activate pages in a closed, detached, or adopted navigation", () => {
  for (const transition of [f => { f.dialog.open = false; }, f => { f.navigation.remove(); }, f => { const other = environment(); other.doc.body.append(f.dialog); }]) {
    const f = environment(), api = installSettingsNavigation(f.doc); f.query("appearance"); transition(f);
    const enter = f.key("Enter"), down = f.key("ArrowDown"); assert.equal(enter.defaultPrevented, false); assert.equal(down.defaultPrevented, false); assert.deepEqual(f.calls, []);
    api.dispose();
  }
});

test("Each document owns one live observer and retained old disposers cannot remove a replacement", () => {
  const a = environment(), b = environment(), first = installSettingsNavigation(a.doc), secondDoc = installSettingsNavigation(b.doc);
  assert.equal(installSettingsNavigation(a.doc), first); assert.equal(a.doc.observers.size, 1); assert.equal(b.doc.observers.size, 1); assert.notEqual(first, secondDoc);
  a.query("editor"); b.query("cafe"); assert.deepEqual(a.visible(), ["Editor"]); assert.deepEqual(b.visible(), ["Café tools"]);
  const originalObserver = [...a.doc.observers][0]; first.dispose(); assert.equal(originalObserver.disconnects, 1); assert.equal(a.doc.observers.size, 0);
  const replacement = installSettingsNavigation(a.doc); first.dispose(); assert.equal(installSettingsNavigation(a.doc), replacement); assert.equal(a.doc.observers.size, 1); assert.equal(originalObserver.disconnects, 1);
  a.win.dispatchEvent(new Event("pagehide")); assert.equal(a.doc.observers.size, 0); assert.equal(b.doc.observers.size, 1);
  const before = a.visible(); a.query("appearance"); assert.deepEqual(a.visible(), before, "Disposed input listeners do not filter or activate retained nodes.");
  replacement.dispose(); secondDoc.dispose(); assert.equal(b.doc.observers.size, 0);
});

test("Missing navigation is a harmless no-op and a later real installation still works", () => {
  const f = environment(); f.navigation.remove(); const absent = installSettingsNavigation(f.doc); absent.refresh(); absent.dispose(); assert.equal(f.doc.observers.size, 0);
  f.dialog.append(f.navigation); const installed = installSettingsNavigation(f.doc); assert.equal(f.doc.observers.size, 1); f.query("appearance"); assert.deepEqual(f.visible(), ["Appearance"]); installed.dispose();
});

test("Razor leaves Settings controls with one document-aware client owner and retains its external callbacks", async () => {
  const home = await readFile(join(root, "src/RonSijm.Slopsidian/Components/Pages/Home.razor"), "utf8");
  const code = await readFile(join(root, "src/RonSijm.Slopsidian/Components/Pages/Home.razor.cs"), "utf8");
  const client = await readFile(join(root, "client/editor-host.ts"), "utf8");
  const controller = await readFile(join(root, "client/settings-controller.ts"), "utf8");
  for (const id of ["settings-dialog", "settings-dialog-host", "settings-renderer-stash", "core-settings-stash", "community-settings-stash", "settings-about-template"]) {
    assert.equal(home.split('id="' + id + '"').length - 1, 1, "One static initialization host: " + id);
  }
  assert.doesNotMatch(home, /SetSettingsSection|settingsSection|settingsPlugin|<aside class="settings-navigation"/);
  assert.match(code, /OnCommunityPluginSettings/); assert.match(code, /InvokeVoidAsync\("showSettings", id\)/);
  assert.match(code, /InvokeVoidAsync\("openSettings"\)/);
  for (const name of ["showFileSettings", "showEditorSettings", "showAppearanceSettings", "showHotkeySettings"]) assert.ok(client.includes("export async function " + name));
  for (const id of ["file-settings-host", "appearance-settings-host", "editor-settings-host", "hotkey-settings-host", "community-settings-host", "core-settings-host", "plugin-settings-host"]) {
    assert.ok(controller.includes('"' + id + '"'), "The active client page retains its host identifier: " + id);
    assert.ok(!home.includes('id="' + id + '"'), "Razor must not retain a competing live control host: " + id);
  }
  assert.match(controller, /aria-current/); assert.match(controller, /data-close-dialog|closeDialog/);
});
