import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { root } from "./host.mjs";

let api, browserApi, directory, doc, win;
const globals = ["window", "document", "Node", "Element", "HTMLElement", "SVGSVGElement", "MouseEvent", "KeyboardEvent"], saved = new Map();
class FixtureElement extends EventTarget {
  children = []; parentElement = null; dataset = {}; style = {}; attributes = new Map(); classes = new Set(); disabled = false; hidden = false;
  constructor(tag, ownerDocument) { super(); this.tagName = tag.toUpperCase(); this.ownerDocument = ownerDocument; }
  get className() { return [...this.classes].join(" "); }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  get classList() { return { add: (...values) => values.forEach(v => this.classes.add(v)), remove: (...values) => values.forEach(v => this.classes.delete(v)), contains: value => this.classes.has(value), toggle: (value, on = !this.classes.has(value)) => { if (on) this.classes.add(value); else this.classes.delete(value); return on; } }; }
  get textContent() { return this.children.length ? this.children.map(child => child.textContent).join("") : this.text ?? ""; }
  set textContent(value) { this.replaceChildren(); this.text = value; }
  append(...children) { for (const child of children) { child.remove(); child.parentElement = this; this.children.push(child); child.adopt(this.ownerDocument); } }
  appendChild(child) { this.append(child); return child; }
  replaceChildren(...children) { for (const child of this.children) child.parentElement = null; this.children = []; this.text = ""; this.append(...children); }
  remove() { if (this.parentElement) { this.parentElement.children = this.parentElement.children.filter(child => child !== this); this.parentElement = null; } }
  adopt(document) { this.ownerDocument = document; this.children.forEach(child => child.adopt(document)); }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  contains(node) { return this === node || this.children.some(child => child.contains(node)); }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  removeAttribute(name) { this.attributes.delete(name); }
  closest(selector) { return selector === "dialog[open]" && this.tagName === "DIALOG" && this.attributes.has("open") ? this : this.parentElement?.closest(selector) ?? null; }
  querySelectorAll(selector) { assert.equal(selector, "button:not(:disabled)"); return this.children.flatMap(child => [...(child.tagName === "BUTTON" && !child.disabled ? [child] : []), ...child.querySelectorAll(selector)]); }
  focus() { if (!this.disabled && this.isConnected) { this.ownerDocument.activeElement = this; this.dispatchEvent(new Event("focus")); } }
  scrollIntoView() {}
  getBoundingClientRect() { const left = parseFloat(this.style.left) || 0, top = parseFloat(this.style.top) || 0, width = 210, height = this.classList.contains("menu") ? this.children.length * 26 + 12 : 26; return { left, top, right: left + width, bottom: top + height, width, height }; }
}
class FixtureMouse extends Event { constructor(type, { bubbles = false, cancelable = false, ...options } = {}) { super(type, { bubbles, cancelable }); Object.assign(this, options); } }
class FixtureKeyboard extends Event { constructor(type, key) { super(type, { bubbles: true, cancelable: true }); this.key = key; } }
function documentFixture() {
  const timers = new Map(); let sequence = 0;
  const window = Object.assign(new EventTarget(), { innerWidth: 900, innerHeight: 700, closed: false, navigator: {}, setTimeout: fn => { const id = ++sequence; timers.set(id, fn); return id; }, clearTimeout: id => timers.delete(id) });
  const document = Object.assign(new EventTarget(), { defaultView: window, createElement(tag) { return new FixtureElement(tag, this); }, createElementNS(namespaceURI, tag) { return Object.assign(this.createElement(tag), { namespaceURI }); } });
  document.body = document.createElement("body"); document.activeElement = document.body; window.document = document;
  return { document, window };
}
const drain = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const items = menu => menu.entries.filter(item => item instanceof api.MenuItem || item instanceof browserApi.MenuItem);
const titles = menu => items(menu).map(item => item.dom.dataset.menuTitle);
const named = (menu, title) => items(menu).find(item => item.dom.dataset.menuTitle === title);
const key = (menu, value) => menu.dom.dispatchEvent(new FixtureKeyboard("keydown", value));

function fixture({ module = api, readOnly = false, rootPath = "C:/Owned vault", name = "Owned & λ", desktop = true } = {}) {
  const vault = new module.Vault(async () => {}), workspace = new module.Events(), leaves = new Map(), writes = [], notices = [], parent = { children: [] }, tree = {};
  vault.setSnapshot({ root: rootPath, name, readOnly, folders: ["Folder.md"], files: [
    { path: "Folder.md/Note.MD", name: "Note.MD", basename: "Note", extension: "md", stat: { size: 10, mtime: 1, ctime: 1 } },
    { path: "Other.txt", name: "Other.txt", basename: "Other", extension: "txt", stat: { size: 1, mtime: 1, ctime: 1 } },
  ] });
  const file = vault.getFileByPath("Folder.md/Note.MD"), other = vault.getFileByPath("Other.txt"), folder = vault.getAbstractFileByPath("Folder.md");
  const containerEl = doc.createElement("div"); doc.body.append(containerEl);
  const view = { file, containerEl, isLoaded: true }, leaf = { id: "copy-source", workspace, parent, view, getRoot: () => tree };
  leaves.set(leaf.id, leaf); parent.children.push(leaf); workspace.getLeafById = id => leaves.get(id) ?? null;
  const active = { id: "unrelated-active-peer" }; workspace.activeLeaf = active; workspace.setActiveLeaf = () => assert.fail("Copy must not activate its source");
  const app = { vault, workspace, changingVault: false }, options = { isDesktopApp: () => desktop, writeText: async (text, document) => { writes.push({ text, document }); }, notice: (message, document) => notices.push({ message, document }) };
  const dispose = module.registerFileCopyMenu(app, options);
  const menu = (entry = file, source = "more-options", candidate = leaf) => { const value = new module.Menu(); workspace.trigger("file-menu", value, entry, source, candidate); return value; };
  return { module, app, vault, workspace, file, other, folder, view, leaf, parent, tree, leaves, writes, notices, active, options, dispose, menu };
}

function tabFixture(options = {}) {
  const f = fixture(options), module = f.module, hooks = [], calls = [];
  Object.setPrototypeOf(f.view, module.FileView.prototype); Object.assign(f.view, { app: f.app, leaf: f.leaf, editor: { text: "exact original source", doc: {}, selection: {}, undo: 2, redo: 1 } });
  Object.assign(f.workspace, { app: f.app, rootSplit: f.tree, canMoveLeaf: () => true, tabDestination: () => null, rootDestination: () => null, canDockLeaf: () => false,
    closeLeaf: leaf => calls.push(["close", leaf]), getGroup: () => null, popoutSupport: () => ({ ok: false, reason: "Copy-path fixture has no popup host" }) });
  f.leaf.tabHeaderEl = doc.createElement("div"); doc.body.append(f.leaf.tabHeaderEl);
  f.leaf.pinned = false; f.leaf.togglePinned = () => { f.leaf.pinned = !f.leaf.pinned; calls.push(["pin", f.leaf]); };
  let visible = false;
  f.leaf.isVisible = () => visible;
  const originalPaneMenu = module.FileView.prototype.onPaneMenu;
  f.view.onPaneMenu = function(...args) { hooks.push("pane"); return originalPaneMenu.apply(this, args); };
  for (const name of ["file-menu", "leaf-menu"]) f.workspace.on(name, () => hooks.push(name));
  const drag = new module.WorkspaceTabDrag(f.workspace); drag.installLeaf(f.leaf);
  const open = () => {
    const event = new FixtureMouse("contextmenu", { cancelable: true, clientX: 20, clientY: 30 });
    f.leaf.tabHeaderEl.dispatchEvent(event);
    assert.equal(event.defaultPrevented, true); assert.equal(event.isTrusted, false, "explicit model event; actual trusted input is covered by the held renderer scenario");
    const menu = module.Menu.forEvent(event); assert.equal(menu.dom.dataset.tabMenu, f.leaf.id); return menu;
  };
  return { ...f, hooks, calls, open, visible: value => { visible = value; } };
}

before(async () => {
  for (const name of globals) saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  directory = await mkdtemp(join(root, ".runtime/file-copy-menu-tests-"));
  const native = join(directory, "copy.cjs"), browser = join(directory, "copy-browser.cjs");
  await build({ stdin: { contents: 'export * from "./client/file-copy-path";export * from "./client/file-copy-menu";export {Events} from "./client/events";export {Menu,MenuItem} from "./client/menu";export {Vault,TFile,TFolder,FileSystemAdapter} from "./client/vault";export {configureBrowserHost} from "./client/contracts";export {FileView} from "./client/views";export {WorkspaceTabDrag} from "./client/workspace-tab-drag";', resolveDir: root, loader: "ts" }, outfile: native, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  await writeFile(browser, await readFile(native));
  const require = createRequire(import.meta.url); api = require(native); browserApi = require(browser);
  browserApi.configureBrowserHost({ request() { assert.fail("The clipboard model must never request storage"); } });
});
beforeEach(() => {
  ({ document: doc, window: win } = documentFixture());
  for (const [name, value] of Object.entries({ document: doc, window: win, Node: FixtureElement, Element: FixtureElement, HTMLElement: FixtureElement, SVGSVGElement: FixtureElement, MouseEvent: FixtureMouse, KeyboardEvent: FixtureKeyboard })) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
});
afterEach(() => { api.Menu.dismiss(); browserApi.Menu.dismiss(); });
after(async () => {
  for (const name of globals) { const descriptor = saved.get(name); if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name]; }
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/file-copy-menu-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

test("vault copy spelling matches native basename extension rules, including folders and dot names", () => {
  for (const [input, expected] of [["Folder/Note.md", "Folder/Note"], ["Folder/Note.Md", "Folder/Note"], ["Folder.md", "Folder"], ["Folder/.md", "Folder/.md"], [".md", ".md"], [".hidden.md", ".hidden"], ["Folder.md/No extension", "Folder.md/No extension"], ["Folder/Note.md.txt", "Folder/Note.md.txt"], ["Folder/Ends.", "Folder/Ends."]]) assert.equal(api.vaultCopyPath(input), expected, input);
});
test("Obsidian URL uses exact component encoding and retains non-Markdown extensions", () => {
  assert.equal(api.obsidianFileUrl("A&B λ /", "a #?%/NÖTE.MD"), "obsidian://open?vault=A%26B%20%CE%BB%20%2F&file=a%20%23%3F%25%2FN%C3%96TE");
  assert.equal(api.obsidianFileUrl("O'Brien (work)", "Folder/Other.txt"), "obsidian://open?vault=O'Brien%20(work)&file=Folder%2FOther.txt");
});
test("system paths retain extensions with native Windows, UNC and POSIX absolute bases", () => {
  assert.equal(api.filesystemCopyPath("C:/Vault λ/", "Folder/Note.MD"), "C:\\Vault λ\\Folder\\Note.MD");
  assert.equal(api.filesystemCopyPath("\\\\server\\share\\Vault", "Other.txt"), "\\\\server\\share\\Vault\\Other.txt");
  assert.equal(api.filesystemCopyPath("/owned/vault/", "Folder/Note.md"), "/owned/vault/Folder/Note.md");
  assert.equal(api.filesystemCopyPath("/", "Note.md"), "/Note.md");
  for (const base of ["opfs:owned", "github://owner/repo", "Vault", "C:relative", ""]) assert.equal(api.filesystemCopyPath(base, "Note.md"), null);
  assert.equal(api.filesystemCopyPath("C:/Vault", "../outside.md"), null);
});
test("actual shared Menu contributes exact native copy rows, order, section and icon references", async () => {
  const f = fixture(), menu = f.menu();
  assert.deepEqual(titles(menu), ["as Obsidian URL", "from vault folder", "from system root"]);
  assert.deepEqual(menu.sectionSubmenus.get("info.copy"), { title: "Copy path", icon: "lucide-clipboard" });
  assert.ok(items(menu).every(item => item.dom.dataset.section === "info.copy"));
  assert.deepEqual(items(menu).map(item => item.dom.children[0].children[0].children[0].getAttribute("href")), ["lucide-icons.svg#link", "lucide-icons.svg#vault", "lucide-icons.svg#hard-drive"]);
  for (const item of items(menu)) assert.equal(await item.callback(), true);
  assert.deepEqual(f.writes.map(w => w.text), ["obsidian://open?vault=Owned%20%26%20%CE%BB&file=Folder.md%2FNote", "Folder.md/Note", "C:\\Owned vault\\Folder.md\\Note.MD"]);
  assert.deepEqual(f.notices.map(n => n.message), ["URL copied to your clipboard", "Copied to your clipboard", "Copied to your clipboard"]);
  assert.equal(f.workspace.activeLeaf, f.active); f.dispose();
});
test("actual Menu keyboard activation opens Copy path and invokes only the selected captured row", async () => {
  const f = fixture(), menu = f.menu(); menu.showAtPosition({ x: 20, y: 30 });
  assert.deepEqual(menu.dom.children.map(row => row.dataset.menuTitle), ["Copy path"]);
  key(menu, "ArrowDown"); key(menu, "ArrowRight"); const child = menu.childMenu;
  assert.deepEqual(child.dom.children.map(row => row.dataset.menuTitle), ["as Obsidian URL", "from vault folder", "from system root"]);
  key(child, "ArrowDown"); key(child, "Enter"); await drain();
  assert.deepEqual(f.writes.map(w => w.text), ["Folder.md/Note"]); assert.equal(menu.dom.isConnected, false); f.dispose();
});
test("nonroot folders copy vault/system paths without a URI; root never renders an empty Copy wrapper", async () => {
  const f = fixture(), menu = f.menu(f.folder, "file-explorer", undefined);
  assert.deepEqual(titles(menu), ["from vault folder", "from system root"]);
  await named(menu, "from vault folder").callback(); assert.equal(f.writes[0].text, "Folder");
  await named(menu, "from system root").callback(); assert.equal(f.writes[1].text, "C:\\Owned vault\\Folder.md");
  const rootMenu = f.menu(f.vault.getRoot(), "file-explorer", undefined); assert.deepEqual(titles(rootMenu), []);
  rootMenu.showAtPosition({ x: 20, y: 30 }); assert.deepEqual(rootMenu.dom.children, []); f.dispose();
});
test("native readonly repository keeps URI/vault Copy and offers no fabricated filesystem path", async () => {
  const f = fixture({ readOnly: true, rootPath: "github://owner/repo" }), menu = f.menu();
  assert.ok(f.vault.adapter instanceof api.FileSystemAdapter); assert.deepEqual(titles(menu), ["as Obsidian URL", "from vault folder"]);
  for (const item of items(menu)) assert.equal(await item.callback(), true);
  assert.equal(f.writes.length, 2); f.dispose();
});
test("actual browser adapter omits system root for writable OPFS and readonly cache", async () => {
  for (const readOnly of [false, true]) {
    const f = fixture({ module: browserApi, readOnly, rootPath: readOnly ? "github://owner/repo" : "opfs:owned" }), menu = f.menu();
    assert.equal(f.vault.adapter instanceof browserApi.FileSystemAdapter, false);
    assert.deepEqual(titles(menu), ["as Obsidian URL", "from vault folder"]);
    assert.equal(await named(menu, "from vault folder").callback(), true); assert.equal(f.writes[0].text, "Folder.md/Note"); f.dispose();
  }
});
test("a non-desktop local adapter and an opaque writable root do not acquire native full-path capability", () => {
  const web = fixture({ desktop: false }), opaque = fixture({ rootPath: "repository:owned" });
  assert.deepEqual(titles(web.menu()), ["as Obsidian URL", "from vault folder"]);
  assert.deepEqual(titles(opaque.menu()), ["as Obsidian URL", "from vault folder"]); web.dispose(); opaque.dispose();
});
test("another real Vault's filesystem adapter cannot supply this Vault's system path", () => {
  const f = fixture(), other = fixture(); Object.defineProperty(f.vault, "adapter", { value: other.vault.adapter });
  assert.equal(api.nativeFilesystemCopyPath(f.app, f.file, f.options), null);
  assert.deepEqual(titles(f.menu()), ["as Obsidian URL", "from vault folder"]); f.dispose(); other.dispose();
});

for (const [label, retire] of [
  ["renamed target path", f => { f.file.path = "Renamed.md"; }],
  ["deleted/replaced target identity", f => { f.vault.setSnapshot({ root: f.vault.rootPath, name: f.vault.getName(), files: [], folders: [] }); }],
  ["different selected root", f => { f.vault.rootPath = "C:/Another vault"; }],
  ["new vault root object after a round trip", f => { f.vault.setSnapshot({ root: "C:/Other", name: "Other", files: [], folders: [] }); f.vault.setSnapshot({ root: "C:/Owned vault", name: "Owned & λ", files: [], folders: [] }); }],
  ["changed adapter", f => { Object.defineProperty(f.vault, "adapter", { value: {} }); }],
  ["changed readonly policy", f => { f.vault.readOnly = true; }],
  ["changed vault name", f => { f.vault.setSnapshot({ root: f.vault.rootPath, name: "Renamed vault", files: [f.file], folders: [] }); }],
  ["changed App Vault", f => { f.app.vault = {}; }],
  ["changed App workspace", f => { f.app.workspace = {}; }],
  ["changed target parent", f => { f.file.parent = f.vault.getRoot(); }],
  ["closed source leaf", f => { f.leaves.delete(f.leaf.id); }],
  ["replaced source view", f => { f.leaf.view = { ...f.view }; }],
  ["moved source parent", f => { f.leaf.parent = {}; }],
  ["moved source root", f => { f.leaf.getRoot = () => ({}); }],
  ["adopted source document", f => { documentFixture().document.body.append(f.view.containerEl); }],
  ["disconnected source", f => { f.view.containerEl.remove(); }],
  ["unloaded source", f => { f.view.isLoaded = false; }],
  ["changed source file", f => { f.view.file = f.other; }],
]) test("captured Copy refuses " + label + " before the clipboard boundary", async () => {
  const f = fixture(), action = named(f.menu(), "as Obsidian URL"); retire(f);
  assert.equal(await action.callback(), false); assert.deepEqual(f.writes, []); assert.equal(f.notices[0].message, "Unable to copy to your clipboard"); f.dispose();
});

test("foreign files and foreign optional source leaves never receive captured actions", () => {
  const f = fixture(), other = fixture(); assert.deepEqual(titles(f.menu(other.file)), []); assert.deepEqual(titles(f.menu(f.file, "more-options", other.leaf)), []);
  assert.deepEqual(titles(f.menu(f.file, "file-explorer", null)), ["as Obsidian URL", "from vault folder", "from system root"]); f.dispose(); other.dispose();
});
test("system-path action repeats the native capability check immediately before copying", async () => {
  const f = fixture(), action = named(f.menu(), "from system root"); f.options.isDesktopApp = () => false;
  assert.equal(await action.callback(), false); assert.deepEqual(f.writes, []); f.dispose();
});
test("disposal retires already offered actions and unregisters the shared provider", async () => {
  const f = fixture(), held = named(f.menu(), "from vault folder"); f.dispose(); f.dispose();
  assert.equal(await held.callback(), false); assert.deepEqual(f.writes, []); assert.deepEqual(titles(f.menu()), []);
});
test("a late clipboard acknowledgement cannot announce a changed or disposed owner", async () => {
  const f = fixture(); let acknowledge; f.options.writeText = (text, document) => { f.writes.push({ text, document }); return new Promise(resolve => { acknowledge = resolve; }); };
  const pending = named(f.menu(), "from vault folder").callback(); assert.equal(f.writes.length, 1); f.dispose(); acknowledge();
  assert.equal(await pending, false); assert.deepEqual(f.notices, []);
});
test("clipboard refusal is local, does not announce success and never changes source", async () => {
  const f = fixture(), path = f.file.path; f.options.writeText = () => Promise.reject(new Error("Declared renderer clipboard refusal"));
  assert.equal(await named(f.menu(), "from vault folder").callback(), false); assert.equal(f.file.path, path); assert.deepEqual(f.writes, []);
  assert.deepEqual(f.notices.map(n => n.message), ["Unable to copy to your clipboard"]); f.dispose();
});
test("a closing or retired clipboard document cannot announce a pending request", async () => {
  for (const retire of [() => { win.closed = true; }, () => { doc.defaultView = null; }]) {
    ({ document: doc, window: win } = documentFixture()); globalThis.document = doc; globalThis.window = win;
    const f = fixture(); let acknowledge; f.options.writeText = () => new Promise(resolve => { acknowledge = resolve; });
    const request = named(f.menu(), "from vault folder").callback(); retire(); acknowledge();
    assert.equal(await request, false); assert.deepEqual(f.notices, []); f.dispose();
  }
});
test("missing renderer clipboard capability reports refusal without invoking another document or OS fallback", async () => {
  const f = fixture(); f.options.writeText = undefined; assert.equal(win.navigator.clipboard, undefined);
  assert.equal(await named(f.menu(), "from vault folder").callback(), false); assert.deepEqual(f.writes, []);
  assert.deepEqual(f.notices.map(n => n.message), ["Unable to copy to your clipboard"]); f.dispose();
});
test("default writer uses the clipboard of the actual menu document after cross-document adoption", async () => {
  const f = fixture(), foreign = documentFixture(), receipts = [];
  f.options.writeText = undefined; win.navigator.clipboard = { writeText() { assert.fail("Main document clipboard must not be used"); } };
  foreign.window.navigator.clipboard = { writeText(text) { assert.equal(this, foreign.window.navigator.clipboard); receipts.push(text); return Promise.resolve(); } };
  const menu = f.menu(f.file, "file-explorer", null); menu.showAtPosition({ x: 20, y: 30 }, foreign.document);
  assert.equal(await named(menu, "from vault folder").callback(), true); assert.deepEqual(receipts, ["Folder.md/Note"]); assert.equal(f.notices[0].document, foreign.document); f.dispose();
});
test("native App-copy delegate preserves readonly URI availability and validates the target identity", async () => {
  const f = fixture({ readOnly: true, rootPath: "github://owner/repo" });
  assert.equal(await api.copyObsidianFileUrl(f.app, f.file, doc, f.options), true); assert.equal(f.writes[0].text, "obsidian://open?vault=Owned%20%26%20%CE%BB&file=Folder.md%2FNote");
  f.file.path = "No longer present.md"; assert.equal(await api.copyObsidianFileUrl(f.app, f.file, doc, f.options), false); assert.equal(f.writes.length, 1); f.dispose();
});

test("the actual inactive file-tab contextmenu offers registered Copy without hidden pane/file/leaf hooks or activation", async () => {
  const f = tabFixture(), editor = f.view.editor, state = { ...editor }, menu = f.open();
  assert.deepEqual(titles(menu).filter(title => title.startsWith("from ") || title === "as Obsidian URL"), ["as Obsidian URL", "from vault folder", "from system root"]);
  assert.ok(named(menu, "Close")); assert.ok(named(menu, "Pin")); assert.ok(named(menu, "Move tab")); assert.ok(named(menu, "Link tab"));
  for (const title of ["as Obsidian URL", "from vault folder", "from system root"]) assert.equal(await named(menu, title).callback(), true);
  assert.deepEqual(f.writes.map(write => write.text), ["obsidian://open?vault=Owned%20%26%20%CE%BB&file=Folder.md%2FNote", "Folder.md/Note", "C:\\Owned vault\\Folder.md\\Note.MD"]);
  assert.ok(f.writes.every(write => write.document === doc)); assert.equal(f.workspace.activeLeaf, f.active); assert.deepEqual(f.hooks, []); assert.deepEqual(f.calls, []);
  assert.equal(f.view.editor, editor); assert.deepEqual(editor, state); f.dispose();
});

test("the actual visible file-tab retains its pane and public hooks exactly once with no duplicate Copy rows", async () => {
  const f = tabFixture(); f.visible(true); const menu = f.open();
  assert.deepEqual(f.hooks, ["pane", "file-menu", "leaf-menu"]);
  assert.equal(items(menu).filter(item => item.dom.dataset.section === "info.copy").length, 3);
  assert.equal(await named(menu, "from vault folder").callback(), true); assert.equal(f.writes.length, 1); assert.equal(f.workspace.activeLeaf, f.active); f.dispose();
});

test("inactive tab Copy retains actual browser/readonly host capability boundaries", async () => {
  for (const options of [{ module: browserApi, rootPath: "opfs:owned" }, { readOnly: true, rootPath: "github://owner/repo" }]) {
    const f = tabFixture(options), menu = f.open();
    assert.deepEqual(titles(menu).filter(title => title.startsWith("from ") || title === "as Obsidian URL"), ["as Obsidian URL", "from vault folder"]);
    assert.equal(await named(menu, "as Obsidian URL").callback(), true); assert.equal(await named(menu, "from vault folder").callback(), true);
    assert.equal(f.writes.length, 2); assert.equal(f.workspace.activeLeaf, f.active); assert.deepEqual(f.hooks, []); f.dispose();
  }
});

test("inactive tab Copy registration disposal removes future rows and retires held callbacks", async () => {
  const f = tabFixture(), held = named(f.open(), "from vault folder"); assert.ok(held);
  f.dispose(); assert.equal(await held.callback(), false); assert.deepEqual(f.writes, []);
  assert.equal(named(f.open(), "from vault folder"), undefined); assert.deepEqual(f.hooks, []); assert.equal(f.workspace.activeLeaf, f.active);
});

test("replacement registration retires old visible and inactive callbacks, and an old disposer cannot remove the replacement", async () => {
  const f = tabFixture(), heldHidden = named(f.open(), "from vault folder"), heldVisible = named(f.menu(), "from vault folder"); assert.ok(heldHidden);
  const writes = [], replacement = api.registerFileCopyMenu(f.app, { ...f.options, writeText: text => writes.push(text) });
  assert.equal(await heldHidden.callback(), false); assert.equal(await heldVisible.callback(), false); assert.deepEqual(f.writes, []);
  f.dispose(); const menu = f.open(); assert.equal(await named(menu, "from vault folder").callback(), true); assert.deepEqual(writes, ["Folder.md/Note"]);
  assert.equal(items(f.menu()).filter(item => item.dom.dataset.section === "info.copy").length, 3);
  replacement(); assert.equal(named(f.open(), "from vault folder"), undefined);
});

test("inactive captured Copy refuses retired source/file/document/root owners before writing", async () => {
  for (const retire of [f => { f.file.path = "Renamed.md"; }, f => { f.leaves.delete(f.leaf.id); }, f => { f.leaf.view = {}; },
    f => { f.view.containerEl.remove(); }, f => { f.view.isLoaded = false; }, f => { f.vault.rootPath = "C:/Other"; },
    f => { f.app.workspace = {}; }, f => { documentFixture().document.body.append(f.view.containerEl); }]) {
    const f = tabFixture(), held = named(f.open(), "from vault folder"); assert.ok(held); retire(f);
    assert.equal(await held.callback(), false); assert.deepEqual(f.writes, []); assert.equal(f.workspace.activeLeaf, f.active); assert.deepEqual(f.hooks, []); f.dispose();
  }
});

test("inactive tab actions preserve Close/Pin/Move guards and a retired tab cannot receive Copy rows", () => {
  const f = tabFixture(), menu = f.open(); named(menu, "Pin").callback(); assert.equal(f.leaf.pinned, true); assert.deepEqual(f.calls, [["pin", f.leaf]]);
  f.leaf.parent = { children: [f.leaf] }; assert.throws(() => named(menu, "Close").callback(), /tab or workspace changed/);
  assert.throws(() => named(menu, "Pin").callback(), /tab or workspace changed/);
  const movement = named(menu, "Move tab").submenu; assert.ok(movement); const move = items(movement).find(item => item.dom.dataset.tabMove);
  assert.throws(() => move.callback(), /tab or workspace changed/); f.leaves.delete(f.leaf.id); assert.equal(named(f.open(), "from vault folder"), undefined); f.dispose();
});
