import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import vm from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, Menu, MenuItem, WorkspaceTabDrag, SidebarViews, SidebarExplorer, FileManager, FileExplorerView, TFile, TFolder, installHistoryMenu, historyMenuTargets, historyMenuOwner, registerFileWindowMenu, registerFileMoveMenus, CapturedFileMove, setFileMenuSource, doc, win;
const globals = ["window", "document", "navigator", "Node", "Element", "HTMLElement", "menuErrors"], saved = new Map();

class Surface {
  listeners = new Map();
  addEventListener(type, callback, options = {}) {
    const item = { callback, signal: options?.signal, capture: options === true || Boolean(options?.capture) };
    if (!item.signal?.aborted) { const list = this.listeners.get(type) ?? []; list.push(item); this.listeners.set(type, list); }
  }
  removeEventListener(type, callback, options = {}) {
    const capture = options === true || Boolean(options?.capture);
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter(item => item.callback !== callback || item.capture !== capture));
  }
  fire(type, event = {}, bubble = true) {
    event.type = type; event.target ??= this; event.preventDefault ??= function () { this.defaultPrevented = true; };
    event.stopPropagation ??= function () { this.stopped = true; };
    event.stopImmediatePropagation ??= function () { this.immediateStopped = this.stopped = true; };
    for (const item of [...this.listeners.get(type) ?? []].sort((a, b) => Number(b.capture) - Number(a.capture))) {
      if (!item.signal?.aborted) { item.callback(event); if (event.immediateStopped) { break; } }
    }
    if (bubble && !event.stopped) { this.parentElement?.fire(type, event); }
    return event;
  }
}
class Element extends Surface {
  nodeType = 1; parentElement = null; children = []; dataset = {}; style = {}; attributes = new Map(); disabled = false; hidden = false;
  constructor(tag, ownerDocument) { super(); this.tagName = tag.toUpperCase(); this.ownerDocument = ownerDocument; }
  get className() { return [...this.classes ?? []].join(" "); }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  get classList() { return { add: value => (this.classes ??= new Set()).add(value), remove: value => this.classes?.delete(value), contains: value => Boolean(this.classes?.has(value)), toggle: (value, enabled) => { enabled ??= !this.classes?.has(value); if (enabled) { (this.classes ??= new Set()).add(value); } else { this.classes?.delete(value); } return enabled; } }; }
  get textContent() { return this.children.length ? this.children.map(child => child.textContent).join("") : this.text ?? ""; }
  set textContent(value) { this.replaceChildren(); this.text = value; }
  append(...children) { for (const child of children) { child.remove(); child.parentElement = this; this.children.push(child); child.adopt(this.ownerDocument); } }
  adopt(ownerDocument) { this.ownerDocument = ownerDocument; for (const child of this.children) { child.adopt(ownerDocument); } }
  replaceChildren(...children) { for (const child of this.children) { child.parentElement = null; } this.children = []; this.text = ""; this.append(...children); }
  remove() { if (this.parentElement) { this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; } }
  get lastElementChild() { return this.children.at(-1) ?? null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  contains(target) { return this === target || this.children.some(child => child.contains(target)); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  closest(selector) { if (selector === "dialog[open]" && this.tagName === "DIALOG" && this.attributes.has("open")) { return this; } return this.parentElement?.closest(selector) ?? null; }
  querySelectorAll(selector) { return this.children.flatMap(child => [...(selector === "button:not(:disabled)" && child.tagName === "BUTTON" && !child.disabled ? [child] : []), ...child.querySelectorAll(selector)]); }
  focus() { if (this.disabled || !this.isConnected || this.ownerDocument.activeElement === this) { return; } this.ownerDocument.activeElement = this; this.fire("focus", {}, false); }
  getBoundingClientRect() { const left = Number.parseFloat(this.style.left) || 0, top = Number.parseFloat(this.style.top) || 0, width = this.classList.contains("menu") ? 210 : 180, height = this.classList.contains("menu") ? this.children.length * 26 + 12 : 26; return { left, top, width, height, right: left + width, bottom: top + height }; }
  checkVisibility() { return this.isConnected && !this.hidden && (!this.parentElement || this.parentElement.checkVisibility()); }
  scrollIntoView() {}
}
function documentFixture() {
  let now = 0, sequence = 0;
  const timers = new Map(), window = Object.assign(new Surface(), { innerWidth: 800, innerHeight: 600,
    setTimeout(callback, delay) { const id = ++sequence; timers.set(id, { callback, at: now + delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
    tick(ms) { const until = now + ms; for (;;) { const next = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) { break; } now = next[1].at; timers.delete(next[0]); next[1].callback(); } now = until; }, timers,
  });
  const document = Object.assign(new Surface(), { defaultView: window, activeElement: null, createElement(tag) { return new Element(tag, this); } });
  document.body = document.createElement("body"); document.activeElement = document.body; window.document = document;
  document.getElementById = id => { const find = element => element.id === id ? element : element.children.map(find).find(Boolean); return find(document.body) ?? null; };
  return { document, window };
}
const items = menu => menu.entries.filter(entry => entry instanceof MenuItem);
const named = (menu, title) => items(menu).find(item => item.dom.dataset.menuTitle === title);
const rows = menu => menu.dom.children.map(child => child.dataset.menuTitle ?? "|");
const selected = menu => items(menu).filter(item => item.dom.classList.contains("selected")).map(item => item.dom.dataset.menuTitle);
const key = (menu, value) => menu.dom.fire("keydown", { key: value });
const pointer = item => item.dom.fire("pointermove");
const drain = async () => { await Promise.resolve(); await Promise.resolve(); };
const event = target => ({ target, detail: 1, clientX: 40, clientY: 60, preventDefault() { this.defaultPrevented = true; } });

test("section submenus combine actual provider rows and support keyboard activation", async () => {
  const called = [], menu = new Menu().addSections(["pane", "view", "system", ""]);
  menu.setSectionSubmenu("view.linked", { title: "Open linked view", icon: "lucide-link" });
  for (const title of ["Local graph", "Backlinks", "Outgoing links", "Outline", "File properties"]) {
    menu.addItem(item => item.setTitle(title).setSection("view.linked").onClick(() => called.push(title)));
  }
  menu.showAtPosition({ x: 20, y: 30 }); assert.deepEqual(rows(menu), ["Open linked view"]);
  key(menu, "ArrowDown"); key(menu, "ArrowRight");
  const submenu = menu.childMenu; assert.ok(submenu); assert.deepEqual(rows(submenu), ["Local graph", "Backlinks", "Outgoing links", "Outline", "File properties"]);
  assert.equal(doc.activeElement, named(submenu, "Local graph").dom);
  key(submenu, "ArrowDown"); key(submenu, "Enter"); await drain();
  assert.deepEqual(called, ["Backlinks"]); assert.equal(menu.dom.isConnected, false); assert.equal(submenu.dom.isConnected, false);
});

test("section submenu prefixes preserve child sections, omit empty wrappers and retire old event handlers", async () => {
  let calls = 0; const menu = new Menu().addSections(["view", ""]);
  menu.setSectionSubmenu("view.linked", { title: "Linked" }).setSectionSubmenu("unused", { title: "Empty" });
  menu.addItem(item => item.setTitle("Local").setSection("view.linked.local").onClick(() => calls++));
  menu.addItem(item => item.setTitle("References").setSection("view.linked.references").onClick(() => calls++));
  for (let run = 0; run < 2; run++) {
    menu.showAtPosition({ x: 20, y: 30 }); assert.deepEqual(rows(menu), ["Linked"]);
    key(menu, "ArrowDown"); key(menu, "Enter"); const submenu = menu.childMenu;
    assert.deepEqual(rows(submenu), ["Local", "|", "References"]); key(submenu, "Enter"); await drain();
    assert.equal(calls, run + 1);
  }
});

test("disabled section submenus cannot be opened by pointer or keyboard", () => {
  const menu = new Menu().setSectionSubmenu("view.linked", { title: "Unavailable", disabled: true });
  menu.addItem(item => item.setSection("view.linked").setTitle("Must not run").onClick(() => assert.fail("Disabled section callback")));
  menu.showAtPosition({ x: 20, y: 30 }); assert.deepEqual(rows(menu), ["Unavailable"]);
  const wrapper = menu.renderedItems[0]; assert.equal(wrapper.dom.disabled, true); pointer(wrapper); win.tick(300); key(menu, "ArrowRight"); assert.equal(menu.childMenu, null);
});

before(async () => {
  for (const name of globals) { saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name)); }
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime/menu-ux-tests-"));
  const output = join(directory, "menus.mjs");
  const keymapOutput = join(directory, "keymap.mjs");
  await build({ stdin: { contents: 'export {Keymap,Scope} from "./client/ui";', resolveDir: root }, outfile: keymapOutput, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
  const noop = names => names.map(name => `export function ${name}(){}`).join("\n");
  const stubs = {
    "./plugin": "export class Component {}",
    "./dom": "export function reportError(error){globalThis.menuErrors.push(error)}export function element(id){const value=document.getElementById(id);if(!value)throw Error('Missing fixture host '+id);return value}",
    "./icons": 'export function icon(name){const svg=document.createElement("svg");svg.dataset.icon=name;return svg} export function setIcon(node,name){node.replaceChildren(icon(name))} export function iconButton(name,label,action){const button=document.createElement("button");button.type="button";button.className="clickable-icon";button.title=label;button.setAttribute("aria-label",label);button.append(icon(name));button.addEventListener("click",action);return button}',
    "./realm": "export function activeDoc(){return document} export function ownerDoc(event){return event.target?.ownerDocument??document}",
    "./markdown": noop(["composerFragment", "composerHeading", "composerTemplate", "insertMarkdown", "parseMarkdown", "renameFrontmatterProperty", "updateFrontmatter"]),
    "./property-types": noop(["propertyName"]),
    "./contracts": "export const copyViewData=value=>structuredClone(value);export function getVaultSourceEpoch(){return 0}export function getBrowserHost(){return null}export function requestJson(){throw Error('Menu fixtures must not perform host requests')}export class HostError extends Error{constructor(status,message){super('Host '+status+': '+message);this.status=status}}",
    "./vault": 'export const normalizePath=value=>value; export class TAbstractFile{constructor(path){this.path=path}} export class TFile extends TAbstractFile{extension="md"} export class TFolder extends TAbstractFile{isRoot(){return this.path==="/"}} export class FileSystemAdapter{}',
    "./views": "export class FileView{} export class TextFileView{} export class ItemView{}",
    "./workspace": "export class MarkdownView{}",
    "./links": noop(["createLinkResolver", "fileLinktext", "linkTextFormat", "newLinkedNotePath", "relocateMarkdownLinks", "resolveSubpath", "rewriteFileLinks", "rewriteFolderLinks", "rewriteSectionLinks"]) + "export function createLinkRewriteContext(){return {assertCurrent(){}}}",
    "./ui": "export class Modal{} export class Notice{} export {Keymap,Scope} from " + JSON.stringify(keymapOutput.replaceAll("\\", "/")),
    "./canvas-model": noop(["rewriteCanvasFolderReferences", "rewriteCanvasReferences"]),
    "./explorer-move-modal": "export class ExplorerMoveModal{}", "./explorer-rename-modal": "export class ExplorerRenameModal{}",
    "./explorer-trash-modal": "export class ExplorerTrashModal{}", "./explorer-trash-recovery-modal": "export class ExplorerTrashRecoveryModal{}",
  };
  await build({ stdin: { contents: 'export {Menu,MenuItem} from "./client/menu"; export {installHistoryMenu,historyMenuTargets,historyMenuOwner} from "./client/workspace-history-menu"; export {WorkspaceTabDrag} from "./client/workspace-tab-drag"; export {SidebarViews} from "./client/sidebars"; export {SidebarExplorer} from "./client/sidebar-explorer"; export {registerFileWindowMenu} from "./client/file-window-menu"; export {FileManager} from "./client/file-manager";export {registerFileMoveMenus,CapturedFileMove} from "./client/file-move";export {setFileMenuSource} from "./client/file-menu-source"; export {FileExplorerView} from "./client/file-explorer-view"; export {TFile,TFolder} from "./client/vault";', resolveDir: root, loader: "ts" }, outfile: output, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", plugins: [{ name: "menu-boundaries", setup(plugin) {
    plugin.onResolve({ filter: /keymap\.mjs$/ }, () => ({ path: keymapOutput, namespace: "file" }));
    plugin.onResolve({ filter: /^\.\// }, args => {
      const name = args.path === "./client/vault" ? "./vault" : args.path;
      if (Object.hasOwn(stubs, name)) { return { path: name, namespace: "menu-boundary" }; }
    });
    plugin.onLoad({ filter: /.*/, namespace: "menu-boundary" }, args => ({ contents: stubs[args.path], loader: "js" }));
  } }] });
  ({ Menu, MenuItem, registerFileWindowMenu, registerFileMoveMenus, CapturedFileMove, setFileMenuSource, installHistoryMenu, historyMenuTargets, historyMenuOwner, WorkspaceTabDrag, SidebarViews, SidebarExplorer, FileManager, FileExplorerView, TFile, TFolder } = await import(pathToFileURL(output).href));
});
beforeEach(() => {
  ({ document: doc, window: win } = documentFixture());
  for (const [name, value] of Object.entries({ document: doc, window: win, navigator: { platform: "Win32" }, Node: Element, Element, HTMLElement: Element, menuErrors: [] })) { Object.defineProperty(globalThis, name, { value, writable: true, configurable: true }); }
});
afterEach(() => { Menu.dismiss(); assert.deepEqual(globalThis.menuErrors, []); assert.equal(win.timers.size, 0); });
after(async () => {
  for (const [name, descriptor] of saved) { if (descriptor) { Object.defineProperty(globalThis, name, descriptor); } else { delete globalThis[name]; } }
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/menu-ux-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

test("pointer opens are neutral; keyboard intent and first arrows select enabled edge rows", () => {
  const menu = new Menu().addItem(item => item.setTitle("Heading").setIsLabel(true)).addItem(item => item.setTitle("Unavailable").setDisabled(true).onClick(() => {}))
    .addItem(item => item.setTitle("First").onClick(() => {})).addItem(item => item.setTitle("Last").onClick(() => {}));
  menu.showAtMouseEvent(event(doc.body)); assert.equal(doc.activeElement, menu.dom); assert.deepEqual(selected(menu), []);
  key(menu, "ArrowUp"); assert.deepEqual(selected(menu), ["Last"]); key(menu, "ArrowDown"); assert.deepEqual(selected(menu), ["First"]);
  menu.showAtPosition({ x: 30, y: 40 }); key(menu, "ArrowDown"); assert.deepEqual(selected(menu), ["First"]);
  menu.showAtMouseEvent({ ...event(doc.body), detail: 0, clientX: 0, clientY: 0 }); assert.deepEqual(selected(menu), ["First"]);
  assert.equal(named(menu, "Heading").dom.getAttribute("role"), "presentation"); assert.equal(named(menu, "Heading").dom.classList.contains("is-disabled"), false);
  assert.equal(named(menu, "Unavailable").dom.classList.contains("is-disabled"), true);
});

test("checks use SVG, toggle independently of submenu arrows, and retain checkbox ARIA", () => {
  const item = new MenuItem().setTitle("Checked parent").setIcon("file").setChecked(true); item.setSubmenu();
  const check = item.dom.children.find(child => child.className === "menu-item-check"), arrow = item.dom.children.find(child => child.className === "menu-item-submenu");
  assert.equal(check.firstElementChild.tagName, "SVG"); assert.equal(check.firstElementChild.dataset.icon, "check"); assert.equal(arrow.firstElementChild.dataset.icon, "chevron-right");
  assert.equal(item.dom.getAttribute("role"), "menuitemcheckbox"); assert.equal(item.dom.getAttribute("aria-checked"), "true");
  item.setChecked(false); assert.equal(check.hidden, true); assert.equal(check.children.length, 0); assert.equal(arrow.hidden, false); assert.equal(item.dom.getAttribute("aria-checked"), "false");
  item.setChecked(true); assert.equal(check.hidden, false); assert.equal(check.children.length, 1); item.setChecked(null); assert.equal(item.dom.getAttribute("aria-checked"), null);
});

test("section order keeps extensions before destructive actions and removes edge or duplicate separators", () => {
  const menu = new Menu().addSections(["open", "action", "", "danger"]).addSections(["plugin", "plugin"]).addSeparator().addSeparator();
  for (const [title, section] of [["Delete", "danger"], ["Rename", "action"], ["Ordinary", ""], ["Plugin", "plugin"], ["Open", "open"], ["Open again", "open"]]) { menu.addItem(item => item.setTitle(title).setSection(section).onClick(() => {})); }
  menu.addSeparator().addSeparator().addItem(item => item.setTitle("Final").onClick(() => {})).addSeparator().addSeparator().showAtPosition({ x: 10, y: 10 });
  assert.deepEqual(rows(menu), ["Open", "Open again", "|", "Rename", "|", "Plugin", "|", "Ordinary", "|", "Delete", "|", "Final"]);
  assert.throws(() => menu.addSections(["late"]), /before showing/);
});

function nested() {
  const menu = new Menu(); let child;
  menu.addItem(item => { item.setTitle("Parent"); child = item.setSubmenu().addItem(row => row.setTitle("Child").onClick(() => {})); });
  menu.addItem(item => item.setTitle("Sibling").onClick(() => {})); menu.showAtPosition({ x: 20, y: 20 });
  return { menu, child, parent: named(menu, "Parent"), sibling: named(menu, "Sibling") };
}
test("submenu hover waits once for 250ms while keyboard navigation opens immediately", () => {
  const f = nested(); pointer(f.parent); win.tick(200); pointer(f.parent); win.tick(49); assert.equal(f.child.dom.isConnected, false);
  win.tick(1); assert.equal(f.child.dom.isConnected, true); assert.equal(doc.activeElement, f.parent.dom); assert.deepEqual(selected(f.menu), ["Parent"]);
  key(f.menu, "ArrowRight"); assert.equal(doc.activeElement, named(f.child, "Child").dom); assert.equal(f.parent.dom.getAttribute("aria-expanded"), "true");
  key(f.child, "ArrowLeft"); assert.equal(f.child.dom.isConnected, false); assert.equal(doc.activeElement, f.parent.dom); assert.equal(f.parent.dom.getAttribute("aria-expanded"), "false");
  key(f.menu, "ArrowRight"); assert.equal(f.child.dom.isConnected, true); assert.equal(win.timers.size, 0);
});
test("crossing a sibling into the child preserves its owner highlight and cancels delayed closure", () => {
  const f = nested(); pointer(f.parent); win.tick(250); pointer(f.sibling); win.tick(100); assert.equal(f.child.dom.isConnected, true);
  f.child.dom.fire("pointerenter", {}, false); pointer(named(f.child, "Child")); win.tick(500);
  assert.equal(f.child.dom.isConnected, true); assert.deepEqual(selected(f.menu), ["Parent"]); assert.deepEqual(selected(f.child), ["Child"]);
  pointer(f.sibling); win.tick(249); assert.equal(f.child.dom.isConnected, true); win.tick(1); assert.equal(f.child.dom.isConnected, false);
  assert.deepEqual(selected(f.menu), ["Sibling"]);
});
test("handled and composing menu keys preserve pending hover, selection and callbacks", async () => {
  for (const guard of [{ defaultPrevented: true }, { isComposing: true }]) {
    const f = nested(); let calls = 0; named(f.child, "Child").onClick(() => calls++);
    pointer(f.parent);
    for (const value of ["ArrowDown", "Enter", "ArrowRight", "Escape"]) { f.menu.dom.fire("keydown", { key: value, ...guard }); }
    assert.equal(f.menu.dom.isConnected, true); assert.equal(f.child.dom.isConnected, false); assert.deepEqual(selected(f.menu), ["Parent"]); assert.equal(win.timers.size, 1);
    win.tick(250); assert.equal(f.child.dom.isConnected, true); named(f.child, "Child").dom.focus();
    f.child.dom.fire("keydown", { key: "Enter", ...guard }); await drain(); assert.equal(calls, 0); assert.equal(f.child.dom.isConnected, true); f.menu.hide();
  }
});
test("entering submenu padding restores its visually selected owner without stealing child focus", async () => {
  const f = nested(), calls = []; f.sibling.onClick(() => calls.push("sibling")); named(f.child, "Child").onClick(() => calls.push("child"));
  pointer(f.parent); win.tick(250); pointer(f.sibling); win.tick(100); f.child.dom.fire("pointerenter", {}, false);
  assert.deepEqual(selected(f.menu), ["Parent"]); assert.equal(doc.activeElement, f.parent.dom); assert.equal(win.timers.size, 0);
  key(f.menu, "Enter"); await drain(); assert.deepEqual(calls, []); assert.equal(doc.activeElement, named(f.child, "Child").dom);
  f.child.dom.fire("pointerenter", {}, false); assert.equal(doc.activeElement, named(f.child, "Child").dom, "a focused child row retains ownership when the pointer reenters its container");
});
test("an asynchronously disabled or label ancestor retires child activation without a callback", async () => {
  for (const block of [item => item.setDisabled(true), item => item.setIsLabel(true)]) { for (const depth of [1, 2]) { for (const input of ["keyboard", "pointer"]) {
    const f = nested(); let calls = 0, targetMenu = f.child, target = named(f.child, "Child");
    if (depth === 2) { targetMenu = target.setSubmenu().addItem(item => item.setTitle("Grandchild").onClick(() => calls++)); target = named(targetMenu, "Grandchild"); }
    else { target.onClick(() => calls++); }
    pointer(f.parent); win.tick(250); key(f.menu, "ArrowRight"); if (depth === 2) { key(f.child, "ArrowRight"); }
    await Promise.resolve(); block(f.parent); if (input === "keyboard") { key(targetMenu, "Enter"); } else { target.dom.fire("click"); }
    await drain(); assert.equal(calls, 0); assert.equal(targetMenu.dom.isConnected, false);
  } } }
});
test("pending hover is retired on leave, keyboard, hide/reopen, disable and window dismissal", () => {
  for (const retire of [f => f.menu.dom.fire("pointerleave", {}, false), f => key(f.menu, "ArrowDown"), f => { f.menu.hide(); f.menu.showAtPosition({ x: 10, y: 10 }); }, f => f.parent.setDisabled(true), () => win.fire("blur"), () => win.fire("resize")]) {
    const f = nested(); pointer(f.parent); retire(f); win.tick(500); assert.equal(f.child.dom.isConnected, false); f.menu.hide();
  }
});
test("activation dismisses the whole tree before invoking once, restores focus, and ignores blocked actions", async () => {
  const anchor = doc.createElement("button"); doc.body.append(anchor); anchor.focus(); let count = 0, child;
  const menu = new Menu().addItem(item => { item.setTitle("Parent"); child = item.setSubmenu().addItem(row => row.setTitle("Run").onClick(() => { assert.equal(menu.dom.isConnected, false); assert.equal(child.dom.isConnected, false); count++; })); })
    .addItem(item => item.setTitle("Blocked").setDisabled(true).onClick(() => { count += 100; }));
  menu.showAtPosition({ x: 10, y: 10 }); named(menu, "Blocked").dom.fire("click"); await drain(); assert.equal(count, 0);
  key(menu, "ArrowDown"); key(menu, "ArrowRight"); key(child, "Enter"); await drain(); assert.equal(count, 1); assert.equal(doc.activeElement, anchor);
  named(child, "Run").dom.fire("click"); await drain(); assert.equal(count, 1, "aborted listeners cannot invoke a retired row");
});
test("outside dismissal, Escape, Tab, history and unload retain cleanup and focus restoration", () => {
  for (const dismiss of [menu => doc.fire("pointerdown", { target: doc.body }), menu => key(menu, "Escape"), menu => key(menu, "Tab"), menu => menu.onHistoryBack(), menu => menu.onunload()]) {
    const anchor = doc.createElement("button"); doc.body.append(anchor); anchor.focus(); const f = nested(); pointer(f.parent); win.tick(250); let hidden = 0; f.menu.onHide(() => hidden++);
    dismiss(f.menu); assert.equal(f.menu.dom.isConnected, false); assert.equal(f.child.dom.isConnected, false); assert.equal(doc.activeElement, anchor); assert.equal(hidden, 1);
  }
});
test("a menu hosted in another document uses that owner's hover clock, dismissal and focus", () => {
  const foreign = documentFixture(), anchor = foreign.document.createElement("button"); foreign.document.body.append(anchor); anchor.focus();
  let child; const menu = new Menu().setParentElement(foreign.document.body).addItem(item => { item.setTitle("Parent"); child = item.setSubmenu().addItem(row => row.setTitle("Child").onClick(() => {})); });
  menu.showAtPosition({ x: 10, y: 10 }, doc); pointer(named(menu, "Parent")); win.tick(500); assert.equal(child.dom.isConnected, false);
  assert.equal(menu.dom.ownerDocument, foreign.document); foreign.window.tick(250); assert.equal(child.dom.ownerDocument, foreign.document); assert.equal(child.dom.isConnected, true);
  foreign.document.fire("pointerdown", { target: foreign.document.body }); assert.equal(menu.dom.isConnected, false); assert.equal(child.dom.isConnected, false); assert.equal(foreign.document.activeElement, anchor); assert.equal(foreign.window.timers.size, 0); assert.equal(doc.activeElement, doc.body);
});
test("shared pending event menus retire before their microtask and still reject invalid or detached placement", async () => {
  const invocation = event(doc.body), menu = Menu.forEvent(invocation); assert.equal(Menu.forEvent(invocation), menu); assert.equal(invocation.defaultPrevented, true);
  menu.addItem(item => item.setTitle("Retired").onClick(() => {})); menu.onHistoryBack(); await drain(); assert.equal(menu.dom.isConnected, false);
  assert.throws(() => new Menu().showAtPosition({ x: NaN, y: 0 }), /finite/);
  assert.throws(() => new Menu().showAtPosition({ x: 0, y: 0, width: -1 }), /finite/);
  assert.throws(() => new Menu().setParentElement(doc.createElement("div")).showAtPosition({ x: 0, y: 0 }), /no longer attached/);
});

function tabFixture() {
  const calls = [], group = { children: [] }, leaf = { parent: group, view: { onPaneMenu() {} }, visible: true, isVisible() { return this.visible; }, getRoot() { return workspace.rootSplit; }, pinned: false, tabHeaderEl: doc.createElement("button"), togglePinned() { this.pinned = !this.pinned; calls.push("pin"); } }; group.children.push(leaf); doc.body.append(leaf.tabHeaderEl);
  const workspace = { rootSplit: {}, app: { vault: { rootPath: "vault-a" } }, on() {}, trigger() {}, canMoveLeaf: () => true, tabDestination: (_leaf, direction, pane) => direction < 0 && !pane ? null : ({ parent: group, index: 0 }),
    rootDestination: (_leaf, area) => area === "main" ? null : group, canDockLeaf: (_leaf, _group, edge) => edge !== "top", moveLeaf: () => { calls.push("move"); return true; }, moveLeafToRoot: () => { calls.push("root"); return true; }, dockLeaf: () => { calls.push("dock"); return true; }, closeLeaf: () => { calls.push("close"); return true; } };
  new WorkspaceTabDrag(workspace).installLeaf(leaf);
  const open = async () => { const invocation = event(leaf.tabHeaderEl); leaf.tabHeaderEl.fire("contextmenu", invocation); const menu = Menu.forEvent(invocation); await drain(); return menu; };
  return { workspace, leaf, group, calls, open };
}

test("tab view hooks and file-style sections preserve Close/Pin/Move before the composed pane actions", async () => {
  const f=tabFixture(),seen=[];
  f.leaf.view.onPaneMenu=(menu,source)=>{seen.push([source,menu]);menu.addSections(["open","action","","navigation","danger"]);menu.addItem(item=>item.setTitle("Split right").setSection("open").onClick(()=>{}));menu.addItem(item=>item.setTitle("Find...").setSection("find").onClick(()=>{}))};
  f.workspace.trigger=(...args)=>seen.push(args);
  const menu=await f.open(),titles=rows(menu).filter(title=>title!=="|");assert.deepEqual(titles.slice(0,3),["Close","Pin","Move tab"]);assert.ok(titles.indexOf("Split right")>2);assert.ok(titles.indexOf("Find...")>2);
  assert.deepEqual(seen[0],["tab-header",menu]);assert.deepEqual(seen[1],["leaf-menu",menu,f.leaf]);
});
test("tab inventory starts with Close and Pin, with every existing move/dock action and icon in one submenu", async () => {
  const f = tabFixture(), menu = await f.open(); assert.deepEqual(rows(menu), ["Close", "|", "Pin", "|", "Move tab"]);
  for (const item of items(menu)) { assert.equal(item.dom.children[0].firstElementChild.tagName, "SVG"); }
  const movement = named(menu, "Move tab").submenu; assert.deepEqual(items(movement).map(item => item.dom.dataset.tabMove ?? item.dom.dataset.tabDock), ["left", "right", "previous-pane", "next-pane", "to-left-sidebar", "to-right-sidebar", "to-main", "dock-left", "dock-right", "dock-top", "dock-bottom"]);
  assert.deepEqual(items(movement).filter(item => item.dom.disabled).map(item => item.dom.dataset.tabMove ?? item.dom.dataset.tabDock), ["left", "to-main", "dock-top"]);
  for (const item of items(movement)) { assert.equal(item.dom.children[0].firstElementChild.tagName, "SVG"); }
  named(menu, "Pin").dom.fire("click"); await drain(); assert.deepEqual(f.calls, ["pin"]); assert.equal(f.leaf.pinned, true);
  const pinned = await f.open(); assert.equal(named(pinned, "Unpin").dom.children[0].firstElementChild.dataset.icon, "pin-off");
});

test("hidden tab menus keep tab actions without invoking pane or leaf hooks or changing the active pane", async () => {
  const f = tabFixture(), active = f.workspace.activeLeaf = { id: "another-pane" }, seen = [];
  f.leaf.visible = false; f.leaf.view.onPaneMenu = (...args) => seen.push(args); f.workspace.trigger = (...args) => seen.push(args);
  const menu = await f.open();
  assert.deepEqual(rows(menu), ["Close", "|", "Pin", "|", "Move tab"]); assert.deepEqual(seen, []); assert.equal(f.workspace.activeLeaf, active);
  assert.equal(items(named(menu, "Move tab").submenu).length, 11); menu.hide();
});
test("real tab chrome composes reference bulk-close labels/icons and dispatches pointer activation after dismissal",async()=>{
 const f=tabFixture(),active=f.workspace.activeLeaf={id:"active-peer"};f.workspace.layoutReady=true;
 f.workspace.getTabCloseAction=(_leaf,mode)=>({count:mode==="all"?3:2,includesOwner:mode==="all",run:async()=>{assert.equal(Menu.active,null);f.calls.push("bulk:"+mode)}});
 f.leaf.visible=false;const menu=await f.open();assert.deepEqual(items(menu).slice(0,4).map(i=>i.dom.dataset.menuTitle),["Close","Close others","Close tabs after","Close all"]);
 for(const mode of ["others","after","all"]){const item=items(menu).find(i=>i.dom.dataset.tabClose===mode);assert.equal(item.dom.children[0].firstElementChild.dataset.icon,"x")}
 assert.equal(f.workspace.activeLeaf,active);assert.deepEqual(f.calls,[]);named(menu,"Close others").dom.fire("click");await drain();assert.deepEqual(f.calls,["bulk:others"]);assert.equal(f.workspace.activeLeaf,active);
});
test("bulk-close menu rows use actual keyboard selection and dispatch exactly once",async()=>{
 const f=tabFixture();f.workspace.layoutReady=true;f.workspace.getTabCloseAction=(_leaf,mode)=>mode==="after"?{count:1,includesOwner:false,run:async()=>f.calls.push("bulk:after")}:null;
 const menu=await f.open();key(menu,"Home");key(menu,"ArrowDown");key(menu,"Enter");await drain();assert.deepEqual(f.calls,["bulk:after"]);assert.equal(Menu.active,null);
});
test("a sole unpinned owner omits menu Close all while one unpinned sibling of a pinned owner retains it",async()=>{
 for(const includesOwner of [true,false]){const f=tabFixture();f.workspace.layoutReady=true;f.workspace.getTabCloseAction=(_leaf,mode)=>mode==="all"?{count:1,includesOwner,run:async()=>{}}:null;const menu=await f.open();assert.equal(Boolean(named(menu,"Close all")),!includesOwner);menu.hide()}
});

test("a visible inactive split contributes its pane hooks without activation and sidebar hooks use the public source", async () => {
  for (const side of [null, "leftSplit", "rightSplit"]) {
    const f = tabFixture(), active = f.workspace.activeLeaf = { id: "active-peer" }, seen = [];
    if (side) f.workspace[side] = f.workspace.rootSplit;
    f.leaf.view.onPaneMenu = (menu, source) => seen.push([menu, source]); f.workspace.trigger = (...args) => seen.push(args);
    const menu = await f.open();
    assert.deepEqual(seen, [[menu, side ? "sidebar-context-menu" : "tab-header"], ["leaf-menu", menu, f.leaf]]);
    assert.equal(f.workspace.activeLeaf, active); assert.deepEqual(f.calls, []); menu.hide();
  }
});
test("tab actions keep source/order/view/vault and current-destination guards after regrouping", async () => {
  for (const change of [f => { f.workspace.rootSplit = {}; }, f => { f.workspace.app.vault.rootPath = "vault-b"; }, f => { f.leaf.view = {}; }, f => { f.leaf.parent = { children: [f.leaf] }; }, f => { f.group.children.push({}); }, f => { f.workspace.canMoveLeaf = () => false; }]) {
    const f = tabFixture(), menu = await f.open(), movement = named(menu, "Move tab").submenu; change(f);
    for (const item of [named(menu, "Close"), named(menu, "Pin"), ...items(movement)]) { assert.throws(() => item.callback(), /changed/); }
    assert.deepEqual(f.calls, []); menu.hide();
  }
  const f = tabFixture(), menu = await f.open(), movement = named(menu, "Move tab").submenu;
  f.workspace.tabDestination = () => null; items(movement).find(item => item.dom.dataset.tabMove === "right").callback(); assert.deepEqual(f.calls, []);
  f.workspace.canDockLeaf = () => false; assert.throws(() => items(movement).find(item => item.dom.dataset.tabDock === "dock-right").callback(), /changed/); assert.deepEqual(f.calls, []);
});

test("public tab hooks run for hidden tabs before visible pane hooks and retain plugin rows", async () => {
  for (const visible of [false, true]) {
    const f = tabFixture(), calls = []; f.leaf.visible = visible;
    f.leaf.view.onTabMenu = menu => { calls.push("tab"); menu.addItem(item => item.setTitle("Plugin tab action").setSection("view").onClick(() => {})); };
    f.leaf.view.onPaneMenu = () => calls.push("pane"); f.workspace.trigger = () => calls.push("leaf");
    const menu = await f.open(); assert.deepEqual(calls, visible ? ["tab", "pane", "leaf"] : ["tab"]); assert.ok(named(menu, "Plugin tab action")); menu.hide();
  }
});

test("Context Menu and Shift F10 open the real tab menu and Escape restores its header focus", () => {
  for (const event of [{key:"ContextMenu"}, {key:"F10",shiftKey:true}]) {
    const f = tabFixture(); f.leaf.tabHeaderEl.focus(); f.leaf.tabHeaderEl.fire("keydown", event);
    const menu = Menu.active; assert.ok(menu instanceof Menu); assert.deepEqual(rows(menu), ["Close", "|", "Pin", "|", "Move tab"]);
    key(menu,"Home"); assert.deepEqual(selected(menu),["Close"]); key(menu,"Escape"); assert.equal(doc.activeElement,f.leaf.tabHeaderEl);
  }
  for (const event of [{key:"F10"}, {key:"F10",shiftKey:true,isComposing:true}, {key:"ContextMenu",ctrlKey:true}]) {
    const f=tabFixture();f.leaf.tabHeaderEl.fire("keydown",event);assert.equal(Menu.active,null);
  }
});

test("throwing or reentrant tab hooks cancel their pending partial menu before it can appear", async () => {
  const f=tabFixture();f.leaf.view.onTabMenu=()=>{throw Error("Tab hook failed")};
  const menu=await f.open();assert.equal(Menu.active,null);assert.equal(menu.dom.isConnected,false);assert.equal(globalThis.menuErrors.pop().message,"Tab hook failed");
  const next=tabFixture();next.leaf.view.onTabMenu=()=>{next.leaf.view={}};const retired=await next.open();assert.equal(Menu.active,null);assert.equal(retired.dom.isConnected,false);assert.deepEqual(next.calls,[]);
});

function sidebarFixture(builder) {
  for(const id of ["left-view-tabs","right-view-tabs","left-core-views","right-core-views"]){const node=doc.createElement("div");node.id=id;doc.body.append(node)}
  const listeners=new Map(),leave=[],calls=[],active={id:"original-editor"};
  const on=(name,callback)=>{const entries=listeners.get(name)??[];entries.push(callback);listeners.set(name,entries);return{}};
  const app={vault:{rootPath:"vault-a",rootObject:{},getRoot(){return this.rootObject},on},changingVault:false,core:{busy:false,on,run:fn=>Promise.resolve().then(fn)},workspace:{activeLeaf:active,layoutReady:true,isChangingLayout:false,isChangingFiles:false,on,setViewOptions:(...args)=>calls.push(args),leftSplit:{expand(){}},rightSplit:{expand(){}}},registerLeaveGuard:guard=>{leave.push(guard);return()=>{}}};
  const sidebar=new SidebarViews(app),panel=doc.createElement("section");doc.getElementById("left-core-views").append(panel);
  const dispose=sidebar.register("file-explorer","Files","left",panel,undefined,builder??((menu,current)=>{menu.addItem(item=>item.setTitle("Refresh files").setIcon("refresh").onClick(()=>{if(!current())throw Error("Retired owner");calls.push("refresh")}))}));
  const tab=sidebar.views.get("file-explorer").tab;
  return{app,sidebar,panel,tab,dispose,leave,calls,active,emit:name=>{for(const callback of listeners.get(name)??[])callback()},open(){tab.focus();tab.fire("contextmenu",event(tab));return sidebar.menu?.menu}};
}

test("selected sidebar tabs open an owned real menu without activating the editor and restore focus on Escape",()=>{
  const f=sidebarFixture(),menu=f.open();assert.ok(menu instanceof Menu);assert.equal(menu.dom.parentElement,doc.body);assert.equal(f.tab.contains(menu.dom),false);assert.equal(menu.dom.dataset.sidebarPaneMenu,"file-explorer");assert.equal(f.tab.getAttribute("aria-haspopup"),"menu");assert.equal(f.tab.getAttribute("aria-expanded"),"true");assert.equal(f.app.workspace.activeLeaf,f.active);assert.deepEqual(f.calls,[]);
  key(menu,"Escape");assert.equal(f.tab.getAttribute("aria-expanded"),"false");assert.equal(doc.activeElement,f.tab);assert.equal(f.sidebar.menu,null);
});

test("sidebar keyboard menus use the same owned popup and an action runs after dismissal",async()=>{
  const f=sidebarFixture((menu,current)=>menu.addItem(item=>item.setTitle("Toggle filter").onClick(()=>{assert.equal(current(),true);assert.equal(Menu.active,null);assert.equal(f.tab.getAttribute("aria-expanded"),"false");f.calls.push("filter")})));
  for(const event of [{key:"ContextMenu"},{key:"F10",shiftKey:true}]){f.tab.focus();f.tab.fire("keydown",event);const menu=Menu.active;assert.equal(menu.dom.dataset.sidebarPaneMenu,"file-explorer");key(menu,"Home");key(menu,"Enter");assert.equal(doc.activeElement,f.tab);await drain()}assert.deepEqual(f.calls,["filter","filter"]);
});

test("sidebar menus dismiss for root, layout, busy, hidden and unloaded owners before retained callbacks dispatch",()=>{
  for(const change of [f=>f.app.vault.rootPath="vault-b",f=>f.app.vault.rootObject={},f=>f.app.vault={rootPath:"vault-a"},f=>f.app.changingVault=true,f=>f.app.workspace.layoutReady=false,f=>f.app.workspace.isChangingLayout=true,f=>f.app.workspace.isChangingFiles=true,f=>f.app.core.busy=true,f=>f.panel.hidden=true,f=>f.panel.remove(),f=>f.tab.remove()]){
    const f=sidebarFixture(),menu=f.open(),callback=named(menu,"Refresh files").callback;change(f);f.emit("layout-change");assert.equal(Menu.active,null);assert.equal(f.tab.getAttribute("aria-expanded"),"false");assert.throws(()=>callback(),/Retired owner/);assert.deepEqual(f.calls,[]);f.dispose();
  }
});

test("sidebar replacement invalidates the exact old registration and repeated cleanup preserves the new owner",()=>{
  const f=sidebarFixture(),callback=named(f.open(),"Refresh files").callback;f.dispose();const nextPanel=doc.createElement("section");doc.getElementById("left-core-views").append(nextPanel);
  const remove=f.sidebar.register("file-explorer","Files","left",nextPanel,undefined,menu=>menu.addItem(item=>item.setTitle("New owner").onClick(()=>{}))),next=f.sidebar.views.get("file-explorer");f.dispose();assert.equal(f.sidebar.views.get("file-explorer"),next);assert.throws(()=>callback(),/Retired owner/);assert.equal(next.tab.isConnected,true);remove();
});

test("sidebar builder failures and synchronous retirement leave no partial popup or expanded state",()=>{
  const failed=sidebarFixture(menu=>{menu.addItem(item=>item.setTitle("Partial").onClick(()=>{}));throw Error("Sidebar build failed")});assert.equal(failed.open(),undefined);assert.equal(Menu.active,null);assert.equal(failed.tab.getAttribute("aria-expanded"),"false");assert.equal(globalThis.menuErrors.pop().message,"Sidebar build failed");failed.dispose();
  let current;const retired=sidebarFixture((menu,guard)=>{current=guard;menu.addItem(item=>item.setTitle("Partial").onClick(()=>{}));retired.app.vault.rootPath="changed"});assert.equal(retired.open(),undefined);assert.equal(current(),false);assert.equal(Menu.active,null);assert.equal(retired.tab.getAttribute("aria-expanded"),"false");
});

function fileFixture(folder = false, system = true) {
  const calls = [], navigation = [], file = new (folder ? TFolder : TFile)(folder ? "Folder" : "Note.md"), app = { changingVault: false, vault: { rootPath: "vault-a", supportsSystemTrash: system, readOnly: false, getAbstractFileByPath: path => path === file.path ? file : null }, workspace: { isChangingFiles: false, isChangingLayout: false, registeredViewCreators: {}, viewTypeForExtension: () => "markdown", trigger(_name, menu) { menu.addItem(item => item.setTitle("Plugin action").setSection("plugin").onClick(() => calls.push("plugin"))); } } };
  file.vault = app.vault;
  const adapterOwner = {}; app.vault.adapter = {}; app.vault.configDir = ".obsidian"; app.vault.getAdapterOwner = () => adapterOwner;
  const vaultRoot = {}; app.vault.getRoot = () => vaultRoot;
  app.workspace.popoutSupport = () => ({ok:true});
  app.workspace.getMostRecentLeaf = () => null;
  app.workspace.openFileInNewWindow = (selected, current) => {assert.equal(current(),true);navigation.push({path:selected.path,mode:"window"});return Promise.resolve();};
  const explorer = { app, revealInFolder(selected) { navigation.push({ reveal: selected }); } };
  app.core = app.internalPlugins = { busy: false, getEnabledPluginById: id => id === "file-explorer" ? explorer : null };
  app.core.isEnabled = () => true;
  app.openFile = (path, mode) => { navigation.push({ path, mode }); return Promise.resolve(); };
  const manager = new FileManager(app); manager.editDialog = (...args) => calls.push(args); app.fileManager = manager;
  return { app, file, calls, navigation, explorer, manager, menu: () => manager.fileMenu(file.path, new Menu(), "test") };
}

function attachExplorerMenuOwner(view, f) {
  const tree = doc.createElement("div"), parent = {}, root = {}; doc.body.append(tree);
  const leaf = { id: "menu-owner", workspace: f.app.workspace, parent, view, pinned: false, getRoot: () => root };
  Object.assign(view, { tree, containerEl: tree, leaf, sourceRoot: f.app.vault.rootPath });
  Object.defineProperty(view, "isLoaded", { value: true });
  f.app.workspace.layoutReady = true; f.app.workspace.getGroup = () => null;
  f.app.workspace.getLeafById = id => id === leaf.id ? leaf : null;
}

function reviewedMoveFixture() {
  const f=fileFixture(),callbacks=new Map(),mutation={},parent={},tree={},view={containerEl:doc.createElement("div"),isLoaded:true},leaf={id:"reviewed-source",parent,pinned:false,getRoot:()=>tree,isVisible:()=>true,view};doc.body.append(view.containerEl);
  let owned=true;const source={leaf,current:()=>owned};Object.assign(f.file,{name:"Note.md",stat:{mtime:1,ctime:1,size:4},parent:null});
  Object.assign(f.app.workspace,{windows:[],getLeafById:id=>id===leaf.id?leaf:null,getGroup:()=>null,ownsFileMutation:value=>value===mutation,
    on(name,callback){callbacks.set(name,callback);return{name}},offref(ref){callbacks.delete(ref.name)},trigger(name,...args){if(name==="file-menu")callbacks.get(name)?.(...args)}});leaf.workspace=f.app.workspace;
  f.app.vault.getAllLoadedFiles=()=>[f.file];f.app.core.getPluginById=()=>f.explorer;const dispose=registerFileMoveMenus(f.app);
  return{...f,source,leaf,mutation,dispose,setOwned:value=>owned=value,open(){return f.manager.fileMenu(f.file.path,new Menu(),"file-explorer",source).showAtPosition({x:10,y:10})}};
}

test("an accepted Files Move review keeps its pane lease through its own mutation and exact acknowledgement",async()=>{
  const original=CapturedFileMove.prototype.open;let captured;CapturedFileMove.prototype.open=function(){captured=this;return{}};
  const f=reviewedMoveFixture();
  try{
    const menu=f.open(),row=items(menu).find(item=>item.dom.dataset.fileMoveAction);assert.ok(row);assert.equal(row.dom.disabled,false);row.dom.fire("click");await drain();assert.ok(captured);assert.equal(Menu.active,null);
    f.app.workspace.isChangingFiles=true;assert.equal(menu.isSourceCurrent(),false,"The menu's pre-action availability guard correctly closes during file mutation.");assert.equal(captured.current(f.mutation),true,"Its accepted review uses the stable original pane lease plus its own mutation token.");
    const from=f.file.path;f.file.path="Moved.md";f.file.name="Moved.md";captured.acknowledge(captured.entries[0],from,"Moved.md",[]);f.app.workspace.isChangingFiles=false;assert.equal(captured.current(),true);
    f.setOwned(false);assert.equal(captured.current(),false);f.setOwned(true);assert.equal(captured.current(),false,"A retired real source cannot revive after the guard value is restored.");
  }finally{f.dispose();CapturedFileMove.prototype.open=original;Menu.dismiss()}
});

test("Files Move handoff still rejects a changed source, pin or menu-source association",async()=>{
  const original=CapturedFileMove.prototype.open;
  try{for(const kind of ["source","pin","association"]){let captured;CapturedFileMove.prototype.open=function(){captured=this;return{}};const f=reviewedMoveFixture(),menu=f.open();
    try{items(menu).find(item=>item.dom.dataset.fileMoveAction).dom.fire("click");await drain();assert.ok(captured);if(kind==="source")f.setOwned(false);if(kind==="pin")f.leaf.pinned=true;if(kind==="association")setFileMenuSource(menu,{leaf:f.leaf,current:()=>true});f.app.workspace.isChangingFiles=true;assert.equal(captured.current(f.mutation),false,kind)}finally{f.dispose();Menu.dismiss()}
  }}finally{CapturedFileMove.prototype.open=original}
});
test("file icons and sections preserve every supported removal choice with destructive actions last", () => {
  for (const folder of [false, true]) { const f = fileFixture(folder), menu = f.menu().showAtPosition({ x: 10, y: 10 });
    assert.deepEqual(rows(menu), folder ? ["Make a copy", "New note", "New folder", "Rename or move folder", "|", "Plugin action", "|", "Reveal in file navigation", "|", "Delete", "Move folder to vault trash", "Move folder to system trash", "Delete folder permanently"] : ["Open in new tab", "Open to the right", "Open in new window", "|", "Make a copy", "Rename or move", "|", "Plugin action", "|", "Reveal in file navigation", "|", "Delete", "Move to vault trash", "Move to system trash"]);
    const configured = named(menu, "Delete"); assert.equal(configured.dom.dataset.fileAction, "delete-configured"); assert.equal(configured.dom.dataset.section, "danger");
    for (const item of items(menu).filter(item => item.dom.dataset.fileAction)) { assert.equal(item.dom.children[0].firstElementChild.tagName, "SVG"); assert.equal(item.dom.classList.contains("is-warning"), ["delete-configured", "trash", "system-trash", "delete"].includes(item.dom.dataset.fileAction)); }
    menu.hide();
  }
  const f = fileFixture(false, false); assert.deepEqual(items(f.menu()).map(item => item.dom.dataset.fileAction).filter(Boolean), ["delete-configured", "rename", "trash"]);
});

test("entry copy menus retain the files icon, original owner and platform modifier after pointer dismissal", async () => {
  for (const platform of ["Win32", "MacIntel"]) for (const folder of [false, true]) {
    navigator.platform = platform; const f = fileFixture(folder); f.app.workspace.layoutReady = true; f.app.workspace.track = value => Promise.resolve(value);
    f.manager.makeCopy = (file, newTab, current) => { assert.equal(Menu.active, null); assert.equal(current(), true); f.calls.push({ file, newTab }); };
    const menu = f.menu().showAtPosition({ x: 10, y: 10 }), row = named(menu, platform === "MacIntel" ? "Duplicate" : "Make a copy");
    assert.equal(row.dom.disabled, false); assert.equal(row.dom.children[0].firstElementChild.dataset.icon, "files"); assert.equal(row.dom.dataset.section, "action");
    row.dom.fire("click", { [platform === "MacIntel" ? "metaKey" : "ctrlKey"]: true }); await drain(); assert.deepEqual(f.calls, [{ file: f.file, newTab: true }]);
    assert.throws(() => row.callback({}), /changed or already used/);
  }
});

test("entry copy rows remain available for unregistered files and folders, with read-only and stale guards", () => {
  for (const folder of [false, true]) {
    const f = fileFixture(folder); f.app.workspace.layoutReady = true; f.app.workspace.viewTypeForExtension = () => null;
    const title = /Mac/.test(navigator.platform) ? "Duplicate" : "Make a copy", row = named(f.menu(), title); assert.equal(row.dom.disabled, false);
    f.manager.makeCopy = () => assert.fail("A stale copy was dispatched"); f.app.vault.readOnly = true; assert.throws(() => row.callback({}), /changed/);
    const disabled = named(f.menu(), title); assert.equal(disabled.dom.disabled, true); assert.throws(() => disabled.callback({}), /changed/);
  }
  for (const mutate of [f => f.app.vault.rootPath = "replaced", f => f.app.vault.adapter = {}, f => f.file.path = "Moved.md", f => f.app.core.busy = true, f => f.app.workspace.layoutReady = false]) {
    const f = fileFixture(); f.app.workspace.layoutReady = true; const row = items(f.menu()).find(item => item.dom.dataset.entryCopy === "copy"); f.manager.makeCopy = () => assert.fail("A stale copy was dispatched"); mutate(f); assert.throws(() => row.callback({}), /changed|already used/);
  }
  const root = fileFixture(true); root.file.path = "/"; assert.equal(items(root.menu()).some(item => item.dom.dataset.entryCopy), false);
});

test("entry copy keyboard activation uses the exact menu row and keeps unrelated navigation untouched", async () => {
  navigator.platform = "Win32"; const f = fileFixture(); f.app.workspace.layoutReady = true; f.app.workspace.track = value => Promise.resolve(value);
  f.manager.makeCopy = (file, newTab = false, current) => { assert.equal(Menu.active, null); assert.equal(current(), true); f.calls.push({ file, newTab }); };
  const menu = f.menu().showAtPosition({ x: 10, y: 10 }); key(menu, "Home");
  for (let n = 0; doc.activeElement !== named(menu, "Make a copy").dom && n < 20; n++) { key(menu, "ArrowDown"); }
  assert.equal(doc.activeElement, named(menu, "Make a copy").dom); key(menu, "Enter"); await drain(); assert.deepEqual(f.calls, [{ file: f.file, newTab: false }]); assert.deepEqual(f.navigation, []);
});
test("file menu callbacks keep identity, path, vault and transition guards", () => {
  for (const change of [f => { f.app.vault.rootPath = "vault-b"; }, f => { f.file.path = "Moved.md"; }, f => { f.app.vault.getAbstractFileByPath = () => new TFile("Note.md"); }, f => { f.app.changingVault = true; }]) {
    const f = fileFixture(), menu = f.menu(); change(f); for (const item of items(menu).filter(item => item.dom.dataset.fileAction)) { assert.throws(() => item.callback(), /changed/); } assert.deepEqual(f.calls, []);
  }
  const f = fileFixture(); f.app.workspace.isChangingFiles = true; assert.throws(() => f.menu(), /Wait/); assert.deepEqual(f.calls, []);
});

test("current-file menus retain read-only navigation while disabling and rechecking every write action",()=>{
  const f=fileFixture();f.app.vault.readOnly=true;const menu=f.menu(),writes=items(menu).filter(item=>item.dom.dataset.fileAction),navigation=items(menu).filter(item=>item.dom.dataset.fileNavigate);
  assert.ok(writes.length>=2);assert.ok(navigation.length>=2);assert.ok(navigation.every(item=>!item.dom.disabled));
  for(const item of writes){assert.equal(item.dom.disabled,true);assert.throws(()=>item.callback(),/read-only/)}assert.deepEqual(f.calls,[]);
  f.app.vault.readOnly=false;const retained=named(f.menu(),"Rename or move");f.app.vault.readOnly=true;assert.throws(()=>retained.callback(),/read-only/);assert.deepEqual(f.calls,[]);
});
test("explorer Open actions retain icons, shared sections, readonly availability and live-file refusal", async () => {
  for (const readOnly of [false, true]) {
    const f = fileFixture(), view = Object.create(FileExplorerView.prototype), row = doc.createElement("button"); row.dataset.explorerPath = f.file.path; doc.body.append(row); f.app.vault.readOnly = readOnly;
    const originalTrigger = f.app.workspace.trigger; f.app.workspace.trigger = (...args) => { originalTrigger(...args); };
    let live = true; Object.assign(view, { app: f.app, interactive: () => live, activate: (path, tab) => f.calls.push([path, tab]) });
    attachExplorerMenuOwner(view, f);
    const invocation = event(row); view.menu(invocation, row); const menu = Menu.forEvent(invocation); await drain();
    assert.deepEqual(rows(menu).slice(0, 5), ["Open", "Open in new tab", "Open to the right", "Open in new window", "|"]); assert.equal(named(menu, "Open").dom.children[0].firstElementChild.dataset.icon, "file"); assert.equal(named(menu, "Open in new tab").dom.children[0].firstElementChild.dataset.icon, "file-plus");
    assert.ok(items(menu).some(item => item.dom.dataset.fileAction)); for (const item of items(menu).filter(item => item.dom.dataset.fileAction)) assert.equal(item.dom.disabled, readOnly); await named(menu, "Open in new tab").callback(); assert.deepEqual(f.navigation, [{ path: "Note.md", mode: "tab" }]);
    live = false; assert.throws(() => named(menu, "Open").callback(), /changed/); f.app.vault.getAbstractFileByPath = () => new TFile("Note.md"); live = true; assert.throws(() => named(menu, "Open").callback(), /changed/); assert.deepEqual(f.navigation, [{ path: "Note.md", mode: "tab" }]); assert.deepEqual(f.calls, []); menu.hide();
  }
});

test("file navigation targets the selected note rather than the active editor and never calls file mutations", async () => {
  const f = fileFixture(), active = new TFile("Another.md"), dirty = { text: "Unsaved peer", dirty: true, history: ["before", "after"] };
  f.app.workspace.getActiveFile = () => active;
  f.app.workspace.activeLeaf = { file: active, session: dirty };
  f.app.commands = { execute() { throw Error("An active-file command must not substitute for selected-file navigation."); } };
  const menu = f.menu();
  assert.deepEqual(items(menu).filter(item => item.dom.dataset.fileNavigate).map(item => [item.dom.dataset.fileNavigate, item.dom.dataset.menuTitle]), [
    ["tab", "Open in new tab"], ["split", "Open to the right"], ["window", "Open in new window"], ["reveal", "Reveal in file navigation"],
  ]);
  await named(menu, "Open in new tab").callback(); await named(menu, "Open to the right").callback(); named(menu, "Reveal in file navigation").callback();
  assert.deepEqual(f.navigation, [{ path: "Note.md", mode: "tab" }, { path: "Note.md", mode: "split" }, { reveal: f.file }]);
  assert.deepEqual(dirty, { text: "Unsaved peer", dirty: true, history: ["before", "after"] }); assert.deepEqual(f.calls, []);
});

test("retained navigation refuses changed file, vault, core and workspace ownership before dispatch", () => {
  const changes = [
    f => { f.app.vault.rootPath = "vault-b"; },
    f => { f.file.path = "Moved.md"; },
    f => { f.app.vault.getAbstractFileByPath = () => new TFile("Note.md"); },
    f => { f.app.vault = { ...f.app.vault }; },
    f => { f.app.workspace = { ...f.app.workspace }; },
    f => { f.app.vault.getRoot = () => ({}); },
    f => { f.app.vault.adapter = {}; },
    f => { f.file.vault = {}; },
    f => { f.app.changingVault = true; },
    f => { f.app.core.busy = true; },
    f => { f.app.core = { ...f.app.core }; },
    f => { f.app.workspace.isChangingFiles = true; },
    f => { f.app.workspace.isChangingLayout = true; },
  ];
  for (const change of changes) {
    const f = fileFixture(), menu = f.menu(); change(f);
    for (const item of items(menu).filter(item => item.dom.dataset.fileNavigate)) { assert.throws(() => item.callback(), /changed/); }
    assert.deepEqual(f.navigation, []); assert.deepEqual(f.calls, []);
  }
});

test("saved-file window actions paint the retained icon, use the offered file and dismiss before pointer/keyboard dispatch", async () => {
  for(const keyboard of [false,true]){
    const f=fileFixture();f.app.vault.readOnly=true;let opened=0;
    f.app.workspace.openFileInNewWindow=(file,current)=>{assert.equal(file,f.file);assert.equal(current(),true);assert.equal(Menu.active,null);opened++;return Promise.resolve()};
    const menu=f.menu().showAtPosition({x:10,y:10}),action=named(menu,"Open in new window");assert.equal(action.dom.dataset.fileNavigate,"window");assert.equal(action.dom.disabled,false);assert.equal(action.dom.children[0].firstElementChild.dataset.icon,"picture-in-picture-2");
    if(keyboard){key(menu,"Home");key(menu,"ArrowDown");key(menu,"ArrowDown");key(menu,"Enter");}else action.dom.fire("click");await drain();assert.equal(opened,1);assert.deepEqual(f.calls,[]);
  }
});

test("file window actions omit folders/unsupported hosts and refuse retired capabilities and providers",()=>{
  const folder=fileFixture(true);assert.equal(named(folder.menu(),"Open in new window"),undefined);
  const unsupported=fileFixture();unsupported.app.workspace.popoutSupport=()=>({ok:false,reason:"Unsupported host"});assert.equal(named(unsupported.menu(),"Open in new window"),undefined);
  for(const change of [f=>f.app.workspace.popoutSupport=()=>({ok:false}),f=>f.app.workspace.viewTypeForExtension=()=>null,f=>f.app.workspace.registeredViewCreators.markdown=()=>{}]){
    const f=fileFixture(),action=named(f.menu(),"Open in new window");change(f);assert.throws(()=>action.callback(),/unavailable|provider changed/);assert.deepEqual(f.navigation,[]);
  }
});

function fileWindowFixture(){
  const f=fileFixture(),listeners=new Map(),old=f.app.workspace.trigger,root={},container=doc.createElement("div");doc.body.append(container);
  const leaf={id:"source",workspace:f.app.workspace,parent:{},pinned:false,getRoot:()=>root,isVisible:()=>true,view:{file:f.file,isLoaded:true,containerEl:container}};
  Object.assign(f.app.workspace,{on:(name,fn)=>{const ref={name,fn};listeners.set(ref,ref);return ref},offref:ref=>listeners.delete(ref),
    trigger(name,...args){old(name,...args);for(const ref of listeners.values())if(ref.name===name)ref.fn(...args)},getLeafById:id=>id===leaf.id?leaf:null,canUseLeaf:()=>true,getGroup:()=>null});
  const dispose=registerFileWindowMenu(f.app),offer=(candidate=leaf,target=f.file)=>{const menu=new Menu();f.app.workspace.trigger("file-menu",menu,target,"tab-header",candidate);return menu};
  return{...f,leaf,listeners,dispose,offer};
}

test("shared file hooks add one window row for visible inactive file and nonfile contexts without publishing hidden pane actions", async()=>{
  const f=fileWindowFixture(),active=f.app.workspace.activeLeaf={id:"peer"};
  for(const graph of [false,true]){f.leaf.view.file=graph?undefined:f.file;const menu=f.offer(),action=named(menu,"Open in new window");assert.ok(action);assert.equal(items(menu).filter(item=>item.dom.dataset.fileNavigate==="window").length,1);assert.equal(f.app.workspace.activeLeaf,active);await action.callback();}
  const composed=f.menu();assert.equal(items(composed).filter(item=>item.dom.dataset.fileNavigate==="window").length,1);
  f.leaf.isVisible=()=>false;assert.equal(named(f.offer(),"Open in new window"),undefined);assert.equal(named(f.offer(null,new TFolder("Folder")),"Open in new window"),undefined);f.dispose();
});

test("shared file-window callbacks retain the offered pane/file/document/group and lifecycle owner",()=>{
  for(const change of [f=>f.leaf.view={},f=>f.leaf.parent={},f=>f.leaf.getRoot=()=>({}),f=>f.leaf.pinned=true,f=>f.leaf.isVisible=()=>false,
    f=>f.leaf.view.file=new TFile("Other.md"),f=>f.leaf.view.containerEl.remove(),f=>f.leaf.view.containerEl.ownerDocument={},f=>f.app.workspace.canUseLeaf=()=>false,
    f=>f.app.workspace.getGroup=()=>"new",f=>f.dispose(),f=>f.app.fileManager={...f.manager}]){
    const f=fileWindowFixture(),action=named(f.offer(),"Open in new window");change(f);assert.throws(()=>action.callback(),/changed/);assert.deepEqual(f.navigation,[]);f.dispose();
  }
});

test("replacement file-window registration retires old callbacks while repeated old disposal preserves the new registration",async()=>{
  const f=fileWindowFixture(),old=named(f.offer(),"Open in new window"),next=registerFileWindowMenu(f.app);f.dispose();f.dispose();
  assert.throws(()=>old.callback(),/changed/);assert.equal(f.listeners.size,1);await named(f.offer(),"Open in new window").callback();assert.deepEqual(f.navigation,[{path:"Note.md",mode:"window"}]);next();assert.equal(f.listeners.size,0);
});

test("file navigation rechecks the registered view type and exact creator before opening a tab or split", async () => {
  for (const replace of [f => { f.app.workspace.viewTypeForExtension = () => null; }, f => { f.app.workspace.registeredViewCreators.probe = () => {}; }]) {
    const f = fileFixture(); f.file.extension = "probe"; f.app.workspace.viewTypeForExtension = () => "probe"; f.app.workspace.registeredViewCreators.probe = () => {};
    const menu = f.menu(); replace(f);
    assert.throws(() => named(menu, "Open in new tab").callback(), /provider changed/); assert.throws(() => named(menu, "Open to the right").callback(), /provider changed/); assert.deepEqual(f.navigation, []);
  }
  const f = fileFixture(); f.file.extension = "probe"; f.app.workspace.viewTypeForExtension = () => "probe"; f.app.workspace.registeredViewCreators.probe = () => {};
  await named(f.menu(), "Open to the right").callback(); assert.deepEqual(f.navigation, [{ path: "Note.md", mode: "split" }]);
});

test("unsupported file types and folders retain their existing actions without creating empty navigation targets", () => {
  for (const type of [null, "unregistered"]) {
    const f = fileFixture(); f.file.extension = "bin"; f.app.workspace.viewTypeForExtension = () => type;
    const menu = f.menu(); assert.equal(items(menu).some(item => ["tab", "split"].includes(item.dom.dataset.fileNavigate)), false);
    assert.deepEqual(items(menu).filter(item => item.dom.dataset.fileAction).map(item => item.dom.dataset.fileAction), ["delete-configured", "rename", "trash", "system-trash"]);
    assert.ok(named(menu, "Reveal in file navigation")); assert.deepEqual(f.navigation, []);
  }
  const f = fileFixture(true), menu = f.menu(); assert.equal(items(menu).some(item => ["tab", "split"].includes(item.dom.dataset.fileNavigate)), false); named(menu, "Reveal in file navigation").callback(); assert.deepEqual(f.navigation, [{ reveal: f.file }]);
});

test("Reveal is shown only for a live explorer capability and refuses disabled or replaced providers", () => {
  for (const change of [f => { f.app.internalPlugins.getEnabledPluginById = () => null; }, f => { f.app.internalPlugins.getEnabledPluginById = () => ({ ...f.explorer }); }, f => { f.explorer.revealInFolder = () => {}; }, f => { f.explorer.app = {}; }]) {
    const f = fileFixture(), menu = f.menu(); change(f); assert.throws(() => named(menu, "Reveal in file navigation").callback(), /explorer changed/); assert.deepEqual(f.navigation, []);
  }
  for (const provider of [null, { app: {} }, { app: {}, revealInFolder() {} }]) {
    const f = fileFixture(); f.app.internalPlugins.getEnabledPluginById = () => provider;
    assert.equal(Boolean(named(f.menu(), "Reveal in file navigation")), false);
  }
});

test("navigation composed during a layout or core transition is visibly disabled and cannot dispatch a retained callback", () => {
  for (const busy of [f => { f.app.workspace.isChangingLayout = true; }, f => { f.app.core.busy = true; }]) {
    const f = fileFixture(); busy(f); const menu = f.menu(), navigation = items(menu).filter(item => item.dom.dataset.fileNavigate);
    assert.equal(navigation.length, 4);
    for (const item of navigation) { assert.equal(item.dom.disabled, true); assert.throws(() => item.callback(), /changed/); }
    assert.deepEqual(f.navigation, []);
  }
});

test("a readonly Files pane composes each navigation action once while keeping plugin rows and refusing its retired owner", async () => {
  for (const readOnly of [false, true]) {
    const f = fileFixture(), view = Object.create(FileExplorerView.prototype), row = doc.createElement("button"); row.dataset.explorerPath = f.file.path; doc.body.append(row); f.app.vault.readOnly = readOnly;
    let current = true; Object.assign(view, { app: f.app, interactive: () => current, activate: (path, tab = false) => f.calls.push([path, tab]) });
    attachExplorerMenuOwner(view, f);
    const invocation = event(row); view.menu(invocation, row); const menu = Menu.forEvent(invocation); await drain();
    for (const action of ["open", "tab", "split", "reveal"]) { const entries = items(menu).filter(item => item.dom.dataset.fileNavigate === action); assert.equal(entries.length, 1); assert.equal(entries[0].dom.disabled, false); }
    assert.equal(items(menu).filter(item => item.dom.dataset.menuTitle === "Plugin action").length, 1);
    await named(menu, "Open").callback(); await named(menu, "Open to the right").callback(); named(menu, "Reveal in file navigation").callback();
    assert.deepEqual(f.calls, [["Note.md", false]]); assert.deepEqual(f.navigation, [{ path: "Note.md", mode: "split" }, { reveal: f.file }]);
    current = false; for (const item of items(menu).filter(item => item.dom.dataset.fileNavigate)) { assert.throws(() => item.callback(), /changed/); }
    menu.hide();
  }
});

async function movementScenario(kind, failure = "") {
  const config = kind === "move" ? { file: "tab-movement-scenarios.mjs", name: "menu", next: "unchangedFiles", attribute: "data-tab-move", action: "next-pane" }
    : { file: "workspace-docking-scenarios.mjs", name: "menuDock", next: "run", attribute: "data-tab-dock", action: "to-left-sidebar" };
  const source = await readFile(new URL("../tools/" + config.file, import.meta.url), "utf8"), start = source.indexOf(`  async function ${config.name}(id, action) {`), end = source.indexOf(`  async function ${config.next}(`, start);
  assert.ok(start >= 0 && end > start, "Execute the actual scoped scenario helper, without reproducing its body in the test.");
  const calls = []; let menus = 0, expanded = false, settled = 0;
  const owner = { getAttribute: name => name === "aria-expanded" ? String(expanded) : null };
  const document = {
    querySelectorAll(selector) { assert.equal(selector, ".menu"); return Array(menus).fill({}); },
    querySelector(selector) {
      if (selector === '.menu [data-menu-title="Move tab"]:not(:disabled)' || selector === '.menu [data-menu-title="Move tab"]') { return menus ? owner : null; }
      if (selector === `.menu [${config.attribute}]`) { return menus === 2 ? {} : null; }
      throw Error("Unexpected scenario query: " + selector);
    },
  };
  const context = vm.createContext({ document, Boolean, point: async selector => { calls.push(["point", selector]); return { x: 30, y: 40 }; }, header: id => "header:" + id,
    command: async (method, parameters) => { calls.push([method, parameters.type, parameters.button]); if (parameters.type === "mouseReleased" && failure !== "root") { menus = 1; } },
    click: async selector => {
      calls.push(["click", selector]);
      if (selector === '.menu [data-menu-title="Move tab"]') { assert.equal(menus, 1); expanded = failure !== "child"; if (expanded) { menus = 2; } }
      else { assert.equal(selector, `[${config.attribute}="${config.action}"]`); assert.equal(menus, 2, "An action can only be clicked after its visible submenu opens."); }
    },
    wait: async (expression, label) => { calls.push(["wait", label]); if (!vm.runInContext(expression, context)) { throw Error("Not ready: " + label); } },
    settled: async () => { settled++; },
  });
  const helper = vm.runInContext("(" + source.slice(start, end).trim() + ")", context);
  return { run: () => helper("owned-tab", config.action), calls, config, settled: () => settled };
}
test("actual tab/docking scenario helpers reveal Move tab through the supplied pointer helper before action dispatch", async () => {
  for (const kind of ["move", "dock"]) {
    const f = await movementScenario(kind); await f.run();
    assert.deepEqual(f.calls.filter(call => call[0] === "click"), [["click", '.menu [data-menu-title="Move tab"]'], ["click", `[${f.config.attribute}="${f.config.action}"]`]]);
    assert.deepEqual(f.calls.filter(call => call[0] === "Input.dispatchMouseEvent").map(call => call.slice(1)), [["mousePressed", "right"], ["mouseReleased", "right"]]);
    assert.equal(f.calls.filter(call => call[0] === "wait").length, 2); assert.equal(f.settled(), 1);
  }
});
test("actual tab/docking scenario helpers refuse missing roots and unrevealed children before movement", async () => {
  for (const kind of ["move", "dock"]) { for (const failure of ["root", "child"]) {
    const f = await movementScenario(kind, failure); await assert.rejects(f.run(), /Not ready/);
    assert.deepEqual(f.calls.filter(call => call[0] === "click"), failure === "root" ? [] : [["click", '.menu [data-menu-title="Move tab"]']]); assert.equal(f.settled(), 0);
  } }
});


test("Files sort popups stay outside their opener and a checked choice dismisses without reopening",async()=>{
  for(const legacy of [true,false]){
    const button=doc.createElement("button");doc.body.append(button);let opens=0,saves=0;
    const view=Object.create((legacy?SidebarExplorer:FileExplorerView).prototype),vault={getRoot:()=>vault,rootPath:"vault-a"};
    Object.assign(view,{app:{vault,dotNet:{invokeMethodAsync:async()=>{}}},fileSelection:{retireOffers(){}},root:"vault-a",leaf:{id:"files-pane"},buttons:new Map([["sort",button]]),options:{sortOrder:"alphabetical"},usable:()=>true,interactive:()=>true,paneMenuAction:fn=>fn,run:fn=>fn(),save:()=>saves++,syncButtons(){},render(){}});
    button.addEventListener("click",event=>{opens++;if(legacy)view.openSort(event);else view.showSort(event)});button.focus();button.fire("click",event(button));await drain();
    const menu=Menu.active;assert.ok(menu);assert.equal(menu.dom.parentElement,doc.body);assert.equal(button.contains(menu.dom),false);assert.equal(named(menu,"Name A–Z").dom.getAttribute("aria-checked"),"true");
    named(menu,"Name A–Z").dom.fire("click");await drain();assert.equal(Menu.active,null);assert.equal(menu.dom.isConnected,false);assert.equal(opens,1);assert.equal(saves,1);assert.equal(doc.activeElement,button);button.remove();
  }
});

function historyFixture(direction = -1, document = doc) {
  const files = new Map(["One.md", "Two.md", "Three.md", "Four.md"].map(path => [path, { path, basename: path.slice(0, -3) }]));
  const vaultRoot = {}, tree = {}, calls = [], containerEl = document.createElement("div"), button = document.createElement("button");
  document.body.append(containerEl); containerEl.append(button);
  const vault = { rootPath: "vault", readOnly: false, adapter: {}, getRoot: () => vaultRoot, getFileByPath: path => files.get(path) ?? null };
  const app = { vault, core: { busy: false } }, workspace = { app, canUseLeaf: () => true, getGroup: () => null,
    canNavigateToHistory: (leaf, index) => index !== leaf.historyIndex && index >= 0 && index < leaf.history.length && files.has(leaf.history[index].state.file),
    navigateToHistory: (leaf, index, current, mode) => { assert.equal(current(), true); calls.push({ leaf, index, closed: Menu.active === null, ...(mode ? { mode } : {}) }); },
    navigate: (leaf, direction, mode, current) => { assert.equal(current(), true); calls.push({ leaf, direction, mode, closed: Menu.active === null }); },
  };
  app.workspace = workspace;
  const leaf = { id: "owned", workspace, parent: {}, getRoot: () => tree, isVisible: () => true, historyIndex: 3,
    history: ["One.md", "Two.md", "Missing.md", "Three.md", "Four.md"].map(file => ({ type: "markdown", state: { file } })),
    view: { file: files.get("Three.md"), containerEl },
  };
  const active = workspace.activeLeaf = { id: "unrelated-active-pane" };
  installHistoryMenu(button, leaf, direction);
  return { app, workspace, vault, leaf, button, files, calls, active };
}

test("history menus list available entries nearest first without opening or activating them", async () => {
  const f = historyFixture(), before = JSON.stringify(f.leaf.history);
  assert.deepEqual(historyMenuTargets(f.leaf, -1).map(target => [target.index, target.title]), [[1, "Two"], [0, "One"]]);
  assert.deepEqual(historyMenuTargets(f.leaf, 1).map(target => target.title), ["Four"]);
  f.button.focus(); const open = f.button.fire("contextmenu");
  assert.equal(open.defaultPrevented, true); const menu = Menu.active;
  assert.deepEqual(rows(menu), ["Two", "One"]); assert.equal(f.button.getAttribute("aria-expanded"), "true");
  assert.equal(f.workspace.activeLeaf, f.active); assert.deepEqual(f.calls, []); assert.equal(JSON.stringify(f.leaf.history), before);
  key(menu, "ArrowDown"); key(menu, "ArrowDown"); key(menu, "Enter"); await drain();
  assert.deepEqual(f.calls, [{ leaf: f.leaf, index: 0, closed: true }]); assert.equal(f.button.getAttribute("aria-expanded"), "false"); assert.equal(doc.activeElement, f.button);
});

test("history menus support each keyboard opener, Escape and forward selection in read-only panes", async () => {
  const f = historyFixture(1); f.vault.readOnly = true;
  for (const opener of [{ key: "ContextMenu" }, { key: "F10", shiftKey: true }, { key: "ArrowDown" }]) {
    f.button.focus(); f.button.fire("keydown", opener); assert.deepEqual(rows(Menu.active), ["Four"]);
    key(Menu.active, "Escape"); assert.equal(Menu.active, null); assert.equal(doc.activeElement, f.button);
  }
  f.button.fire("keydown", { key: "ArrowDown", altKey: true }); assert.equal(Menu.active, null);
  f.button.fire("keydown", { key: "ArrowDown", isComposing: true }); assert.equal(Menu.active, null);
  f.button.fire("contextmenu"); key(Menu.active, "ArrowDown"); key(Menu.active, "Enter"); await drain();
  assert.equal(f.calls[0].index, 4); assert.equal(f.workspace.activeLeaf, f.active);
});

test("history menu owner fences data, target identity, provider, document, tree and vault changes", () => {
  const mutations = [f => f.app.workspace = {}, f => f.app.vault = { ...f.vault }, f => f.vault.rootPath = "other", f => f.vault.getRoot = () => ({}),
    f => f.vault.adapter = {}, f => f.vault.readOnly = true, f => f.app.core.busy = true, f => f.workspace.canUseLeaf = () => false,
    f => f.leaf.view = { ...f.leaf.view }, f => f.leaf.parent = {}, f => f.leaf.getRoot = () => ({}), f => f.leaf.isVisible = () => false,
    f => f.leaf.pinned = true, f => f.workspace.getGroup = () => "new-linked-group",
    f => f.leaf.view.containerEl.ownerDocument = {}, f => f.leaf.view.file = {}, f => f.leaf.history = [...f.leaf.history], f => f.leaf.historyIndex--,
    f => f.leaf.history[0].eState = { scroll: 8 }, f => f.leaf.history[0] = structuredClone(f.leaf.history[0]), f => f.files.set("One.md", { path: "One.md" }),
    f => f.files.delete("Two.md"), f => f.leaf.history.reverse()];
  for (const mutate of mutations) {
    const f = historyFixture(), current = historyMenuOwner(f.leaf); assert.equal(current(), true);
    f.button.fire("contextmenu"); const menu = Menu.active, row = named(menu, "One"); mutate(f);
    assert.equal(current(), false); assert.throws(() => row.callback({}), /history changed/); assert.deepEqual(f.calls, []);
    menu.hide();
  }
});

test("holding a history button opens a menu and suppresses only the release click", () => {
  const f = historyFixture(); let steps = 0;
  f.button.addEventListener("click", () => steps++);
  f.button.fire("pointerdown", { button: 0, clientX: 20, clientY: 30 }); win.tick(499); assert.equal(Menu.active, null);
  win.tick(1); assert.ok(Menu.active); f.button.fire("pointerup"); f.button.fire("click", { detail: 1 }); assert.equal(steps, 0);
  key(Menu.active, "Escape"); f.button.fire("click", { detail: 0 }); assert.equal(steps, 1);
  f.button.fire("pointerdown", { button: 0, clientX: 20, clientY: 30 }); f.button.fire("pointerup"); f.button.fire("click", { detail: 1 }); assert.equal(steps, 2);
});

test("history holds cancel on motion, leave, release, cancellation, dragging or changed view", () => {
  for (const type of ["pointermove", "pointerleave", "pointerup", "pointercancel", "lostpointercapture", "dragstart", "replace"]) {
    const f = historyFixture(); f.button.fire("pointerdown", { button: 0, clientX: 20, clientY: 30 });
    if (type === "replace") { f.leaf.view = { ...f.leaf.view }; } else { f.button.fire(type, { clientX: 40, clientY: 30 }); }
    win.tick(600); assert.equal(Menu.active, null, type);
  }
  const f = historyFixture(); f.button.disabled = true; f.button.fire("contextmenu"); assert.equal(Menu.active, null);
  f.button.disabled = false; f.leaf.historyIndex = 0; f.button.fire("contextmenu"); assert.equal(Menu.active, null);
});

test("history holds stop on window blur or an outside pointer release and remove temporary listeners", () => {
  for (const type of ["blur", "pointerup", "pointercancel"]) {
    const f = historyFixture(); f.button.fire("pointerdown", { button: 0, clientX: 20, clientY: 30 });
    win.fire(type); win.tick(600); assert.equal(Menu.active, null);
    for (const name of ["blur", "pointerup", "pointercancel"]) { assert.equal((win.listeners.get(name) ?? []).length, 0); }
  }
});

test("history opener pointer events never bubble into the leaf's general activation listener", () => {
  const f = historyFixture(); let activations = 0;
  f.leaf.view.containerEl.addEventListener("pointerdown", () => activations++);
  for (const button of [0, 1, 2]) {
    f.button.fire("pointerdown", { button, clientX: 20, clientY: 30 });
    f.button.fire("pointerup");
  }
  assert.equal(activations, 0); assert.equal(f.workspace.activeLeaf, f.active); assert.deepEqual(f.calls, []);
});

test("history presentation uses captured literal custom-view titles/icons with safe legacy fallbacks", () => {
  const f = historyFixture(); f.workspace.canNavigateToHistory = (_leaf, index) => index >= 0 && index < 3;
  f.leaf.history[0] = { type: "custom", state: { literal: "keep" }, title: '<script>literal & Café</script>', icon: "custom-star" };
  f.leaf.history[1].title = "Original captured title"; f.leaf.history[1].icon = "database"; f.files.get("Two.md").basename = "Renamed live basename";
  f.leaf.history[2] = { type: "empty", state: {}, title: "bad\u0000title", icon: "bad\nicon" };
  const targets = historyMenuTargets(f.leaf, -1); assert.deepEqual(targets.map(target => [target.title, target.icon]), [["New tab", "file"], ["Original captured title", "database"], ['<script>literal & Café</script>', "custom-star"]]);
  f.button.fire("contextmenu"); const item = named(Menu.active, '<script>literal & Café</script>'); assert.equal(item.titleEl.textContent, '<script>literal & Café</script>'); assert.equal(item.iconEl.firstElementChild.dataset.icon, "custom-star"); assert.deepEqual(f.calls, []);
});

test("platform modifiers and middle-click route actual history buttons through one independent navigation", async () => {
  for (const platform of ["Win32", "MacIntel"]) for (const [input, mode] of [["mod", "tab"], ["alt", "split"], ["shift-alt", "window"], ["middle", "tab"], ["keyboard", "split"]]) {
    navigator.platform = platform; const f = historyFixture(), mods = { [platform === "MacIntel" ? "metaKey" : "ctrlKey"]: true, ...(input.includes("alt") || input === "keyboard" ? { altKey: true } : {}), ...(input === "shift-alt" ? { shiftKey: true } : {}) }; let ordinary = 0;
    f.button.addEventListener("click", () => ordinary++);
    if (input === "keyboard") f.button.fire("keydown", { key: "Enter", ...mods });
    else { f.button.fire("pointerdown", { button: input === "middle" ? 1 : 0, ...mods }); f.button.fire(input === "middle" ? "auxclick" : "click", { button: input === "middle" ? 1 : 0, detail: 1, ...mods }); }
    await drain(); assert.equal(ordinary, 0); assert.equal(f.calls.length, 1); assert.equal(f.calls[0].mode, mode); assert.equal(f.calls[0].direction, -1); assert.equal(f.calls[0].leaf, f.leaf); assert.equal(f.workspace.activeLeaf, f.active); assert.equal(win.timers.size, 0);
  }
});

test("modified menu pointer, keyboard and opted-in middle actions dispatch after dismissal", async () => {
  for (const input of ["tab", "split", "window", "middle", "keyboard"]) {
    const f = historyFixture(); f.button.fire("contextmenu"); const menu = Menu.active, row = named(menu, "One"), mods = { ctrlKey: true, ...(input === "split" || input === "window" ? { altKey: true } : {}), ...(input === "window" ? { shiftKey: true } : {}) };
    menu.dom.fire("keydown", { key: "Control", ctrlKey: true }); assert.equal(Menu.active, menu);
    if (input === "keyboard") { row.dom.focus(); menu.dom.fire("keydown", { key: "Enter", ...mods }); }
    else row.dom.fire(input === "middle" ? "auxclick" : "click", { button: input === "middle" ? 1 : 0, ...mods });
    await drain(); assert.equal(Menu.active, null); assert.equal(f.calls.length, 1); assert.equal(f.calls[0].index, 0); assert.equal(f.calls[0].mode, input === "middle" || input === "keyboard" ? "tab" : input); assert.equal(f.calls[0].closed, true);
  }
});

test("middle activation is opt-in and still refuses disabled, retired and unrelated mouse actions", async () => {
  for (const type of ["ordinary", "disabled", "right", "retired"]) {
    let calls = 0; const menu = new Menu().addItem(item => item.setTitle("Action").onClick(() => calls++, { middleClick: type !== "ordinary" }).setDisabled(type === "disabled"));
    menu.showAtPosition({ x: 20, y: 30 }); const row = named(menu, "Action"); if (type === "retired") menu.hide();
    row.dom.fire("auxclick", { button: type === "right" ? 2 : 1 }); await drain(); assert.equal(calls, 0, type); menu.hide();
  }
  let calls = 0, parent, child; const outer = new Menu().addItem(item => { parent = item.setTitle("Parent"); child = item.setSubmenu(); child.addItem(row => row.setTitle("Child").onClick(() => calls++, { middleClick: true })); });
  outer.showAtPosition({ x: 20, y: 30 }); key(outer, "Home"); key(outer, "ArrowRight"); parent.setDisabled(true); named(child, "Child").dom.fire("auxclick", { button: 1 }); await drain(); assert.equal(calls, 0); assert.equal(Menu.active, null);
});

test("a modified history pointer cannot adopt a changed owner and keyboard repeats do not create copies", async () => {
  const f = historyFixture(); f.button.fire("pointerdown", { button: 0, ctrlKey: true }); f.leaf.history[0].eState = { scroll: 9 }; f.button.fire("click", { button: 0, ctrlKey: true, detail: 1 }); await drain();
  assert.deepEqual(f.calls, []); assert.match(globalThis.menuErrors.splice(0, 1)[0].message, /history changed/);
  const repeat = historyFixture(); repeat.button.fire("keydown", { key: "Enter", ctrlKey: true, repeat: true }); await drain(); assert.deepEqual(repeat.calls, []); assert.equal(Menu.active, null);
});

test("a source lease guards nested pointer and keyboard dispatch and never revives after retirement",async()=>{
  for(const keyboard of[false,true]){
    let active=true,calls=0,child;const menu=new Menu().setSourceGuard(()=>active).addItem(item=>{item.setTitle("Group");child=item.setSubmenu();child.addItem(row=>row.setTitle("Apply").onClick(()=>calls++))});
    menu.showAtPosition({x:20,y:30});key(menu,"Home");key(menu,"ArrowRight");active=false;
    if(keyboard)key(child,"Enter");else named(child,"Apply").dom.fire("click");await drain();assert.equal(calls,0);assert.equal(Menu.active,null);active=true;assert.equal(menu.isSourceCurrent(),false);
  }
});
test("normal menu dismissal preserves a still-current review lease and composed guards both apply",async()=>{
  let epoch=0,provider=true,ran=0,ownedAfterHide=false;const captured=epoch;
  const menu=new Menu().setSourceGuard(()=>epoch===captured).setSourceGuard(()=>provider).addItem(item=>item.setTitle("Review").onClick(()=>{ran++;ownedAfterHide=menu.isSourceCurrent()}));
  menu.showAtPosition({x:20,y:30});named(menu,"Review").dom.fire("click");await drain();assert.equal(ran,1);assert.equal(ownedAfterHide,true);assert.equal(Menu.active,null);
  epoch++;epoch++;assert.equal(menu.isSourceCurrent(),false);provider=false;assert.equal(menu.isSourceCurrent(),false);
});
