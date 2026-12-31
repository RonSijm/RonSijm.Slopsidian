import assert from "node:assert/strict";
import { before, after, beforeEach, afterEach, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { root } from "./host.mjs";
let directory, api, doc;
const globals = new Map(), settle = () => new Promise(resolve => setImmediate(resolve));
class Element {
  children = []; listeners = new Map(); attributes = new Map(); dataset = {}; classes = new Set(); value = ""; checked = false; disabled = false; hidden = false;
  constructor(tag, ownerDocument) { this.tagName = tag; this.ownerDocument = ownerDocument; }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); }
  get classList() { return { add: (...values) => values.forEach(v => this.classes.add(v)), contains: v => this.classes.has(v), toggle: (v, yes) => yes ? this.classes.add(v) : this.classes.delete(v) }; }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  append(...children) { for (let child of children) { if (typeof child === "string") child = Object.assign(new Element("text", this.ownerDocument), { textContent: child }); child.remove(); child.parentElement = this; const adopt = e => { e.ownerDocument = this.ownerDocument; e.children.forEach(adopt); }; adopt(child); this.children.push(child); } }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(e => e !== this); this.parentElement = null; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  addEventListener(type, callback) { this.listeners.set(type, [...(this.listeners.get(type) ?? []), callback]); }
  fire(type, event = {}) { if (type === "click" && this.disabled) return; event.preventDefault ??= () => {}; for (const listener of this.listeners.get(type) ?? []) listener(event); }
  focus() { this.ownerDocument.activeElement = this; }
  select() { this.selectionStart = 0; this.selectionEnd = this.value.length; }
  checkVisibility() { return this.isConnected && !this.hidden && (!this.parentElement || this.parentElement.checkVisibility()); }
  getBoundingClientRect() { return { right: 100, bottom: 60 }; }
}
const descendants = e => [e, ...e.children.flatMap(descendants)];
const field = (f, name) => descendants(f.review().contentEl).find(e => Object.hasOwn(e.dataset, name));
function makeDocument() { const d = { defaultView: { closed: false, navigator: {} }, createElement: tag => new Element(tag, d), activeElement: null }; d.body = d.createElement("body"); return d; }
before(async () => {
  for (const key of ["document", "searchMenuErrors"]) globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  directory = await mkdtemp(join(root, ".runtime/search-results-menu-tests-")); const outfile = join(directory, "bundle.mjs");
  const stubs = {
    "./dom": "export const reportError=e=>searchMenuErrors.push(e);",
    "./icons": "export function iconButton(name,label,action){const e=document.createElement('button');e.title=label;e.addEventListener('click',action);return e}",
    "./contracts": "export const copyViewData=value=>structuredClone(value);",
    "./vault": "export class TFile{constructor(path){this.path=path;this.name=path.split('/').at(-1);const dot=this.name.lastIndexOf('.');this.basename=this.name.slice(0,dot);this.extension=this.name.slice(dot+1);this.parent={};this.stat={ctime:1,mtime:2}}}",
    "./ui": "export class Modal{containerEl=document.createElement('div');modalEl=document.createElement('div');contentEl=document.createElement('div');isOpen=false;constructor(app){this.app=app;this.containerEl.append(this.modalEl);this.modalEl.append(this.contentEl);app.lastModal=this}setTitle(t){this.title=t;return this}open(doc=document){doc.body.append(this.containerEl);this.isOpen=true;this.onOpen?.()}close(){if(!this.isOpen)return;this.isOpen=false;this.containerEl.remove();this.onClose?.()}}",
    "./menu": "export class Menu{items=[];dom=document.createElement('div');hidden=[];constructor(){globalThis.latestSearchMenu=this}addSections(){return this}addItem(build){const menu=this,row={dom:document.createElement('button'),setTitle(v){this.title=v;return this},setIcon(v){this.icon=v;return this},setSection(v){this.section=v;return this},setDisabled(v){this.dom.disabled=v;return this},onClick(v){this.callback=v;this.dom.addEventListener('click',()=>{menu.hide();v()});return this}};build(row);this.items.push(row);this.dom.append(row.dom);return this}onHide(f){this.hidden.push(f);return this}setParentElement(e){this.parent=e;return this}showAtPosition(p,d){(this.parent??d.body).append(this.dom);return this}hide(){this.dom.remove();this.hidden.splice(0).forEach(f=>f())}}",
  };
  await build({ stdin: { contents: 'export * from "./client/search-results-copy";export * from "./client/search-results-menu";export {Events} from "./client/events";export {TFile} from "./vault";', resolveDir: root }, outfile, bundle: true, format: "esm", platform: "node", logLevel: "silent", plugins: [{ name: "search-menu-boundaries", setup(b) { b.onResolve({ filter: /^\.\// }, args => Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: "boundary" } : undefined); b.onLoad({ filter: /.*/, namespace: "boundary" }, args => ({ contents: stubs[args.path], loader: "js" })); } }] });
  api = await import(pathToFileURL(outfile));
});
beforeEach(() => { doc = makeDocument(); Object.defineProperties(globalThis, { document: { value: doc, configurable: true }, searchMenuErrors: { value: [], configurable: true } }); });
afterEach(() => { assert.deepEqual(searchMenuErrors, []); delete globalThis.latestSearchMenu; });
after(async () => { for (const [key, descriptor] of globals) if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/search-results-menu-tests-[^/]+$/); await rm(directory, { recursive: true }); } });

function fixture({ popup = false, legacy = false, readOnly = false } = {}) {
  doc = makeDocument(); Object.defineProperty(globalThis, "document", { value: doc, configurable: true });
  const viewDoc = popup ? makeDocument() : doc, files = new Map(["Folder/Note.md", "Other/Note.md", "Asset.png"].map(path => [path, new api.TFile(path)])), entries = [...files.values()].map(file => ({ document: { file: { path: file.path }, version: "v1" }, text: "needle " + file.path }));
  const workspace = Object.assign(new api.Events(), { rootSplit: { containerEl: doc.body }, windows: [], registeredViewCreators: { search: () => {} }, sessions: new Map(), isChangingLayout: false, isChangingFiles: false, canUseLeaf: () => true, getGroup: l => l.group });
  const rootNode = {}, vault = { rootPath: "vault", adapter: {}, readOnly, lazy: readOnly, indexComplete: !readOnly, getRoot: () => rootNode, getFileByPath: path => files.get(path) ?? null }, core = Object.assign(new api.Events(), { busy: false, isEnabled: () => true }), metadataCache = Object.assign(new api.Events(), { getDocuments: () => entries, getUserIgnoreKey: () => "null", isUserIgnored: () => false });
  const app = { workspace, vault, core, metadataCache, changingVault: false }, source = { app, isLoaded: true, query: "needle", revision: 1 }, element = viewDoc.createElement("section"); viewDoc.body.append(element);
  const provider = legacy ? source : {}, parent = {}, tree = {}, leaf = legacy ? undefined : { id: "source", workspace, parent, view: source, pinned: false, group: null, isBusy: false, isVisible: () => true, getRoot: () => tree };
  workspace.getLeafById = () => leaf; core.getEnabledPluginById = () => provider;
  let configuration = { id: "global-search", root: "vault", version: "v1", data: { showFullPath: false, linkStyle: "none", listStyle: "none", future: { keep: [1, false] } } };
  const writes = [], copies = []; core.state = () => ({ settings: structuredClone(configuration.data) }); core.refreshSettings = async () => { core.trigger("changed"); return ["global-search"]; };
  app.configuration = { read: async () => structuredClone(configuration), write: async (before, data) => { assert.equal(before.version, configuration.version); writes.push(structuredClone(data)); configuration = { ...configuration, version: "v" + (writes.length + 1), data: structuredClone(data) }; return structuredClone(configuration); } };
  viewDoc.defaultView.navigator.clipboard = { writeText: async text => { copies.push(text); } };
  if (popup) workspace.windows.push({ surface: { document: viewDoc, isClosed: () => false }, closeRequested: false, releasing: false });
  source.captureSearchMenuOwner = () => { const query = source.query, revision = source.revision; return api.captureSearchMenuOwner(app, source, element, query, () => source.query === query && source.revision === revision, leaf); };
  source.captureSearchCopy = () => { const owner = source.captureSearchMenuOwner(); return owner ? api.captureSearchCopy(app, owner, [...files.keys()].slice(0, 2).map(path => ({ path, matches: [] })), entries) : null; };
  const button = api.searchResultsMoreButton(source); element.append(button);
  const open = async () => { button.fire("click"); globalThis.latestSearchMenu.items[0].dom.fire("click"); await settle(); return app.lastModal; };
  return { app, workspace, vault, core, metadataCache, files, entries, source, element, leaf, provider, viewDoc, button, writes, copies, open, review: () => app.lastModal, changed: () => metadataCache.trigger("finished"), config: () => configuration };
}

test("the 24 retained path/link/list formats have exact ordered text with duplicate short names and non-Markdown names", () => {
  const files = [new api.TFile("Folder/Note.md"), new api.TFile("Other/Note.md"), new api.TFile("Asset.png")];
  const expected = [
    [false,"none","none","Note\nNote\nAsset.png"],[false,"none","-","- Note\n- Note\n- Asset.png"],[false,"none","*","* Note\n* Note\n* Asset.png"],[false,"none","num","1. Note\n2. Note\n3. Asset.png"],
    [false,"wikilink","none","[[Note]]\n[[Note]]\n[[Asset.png]]"],[false,"wikilink","-","- [[Note]]\n- [[Note]]\n- [[Asset.png]]"],[false,"wikilink","*","* [[Note]]\n* [[Note]]\n* [[Asset.png]]"],[false,"wikilink","num","1. [[Note]]\n2. [[Note]]\n3. [[Asset.png]]"],
    [false,"markdown","none","[Note](Note)\n[Note](Note)\n[Asset](Asset.png)"],[false,"markdown","-","- [Note](Note)\n- [Note](Note)\n- [Asset](Asset.png)"],[false,"markdown","*","* [Note](Note)\n* [Note](Note)\n* [Asset](Asset.png)"],[false,"markdown","num","1. [Note](Note)\n2. [Note](Note)\n3. [Asset](Asset.png)"],
    [true,"none","none","Folder/Note.md\nOther/Note.md\nAsset.png"],[true,"none","-","- Folder/Note.md\n- Other/Note.md\n- Asset.png"],[true,"none","*","* Folder/Note.md\n* Other/Note.md\n* Asset.png"],[true,"none","num","1. Folder/Note.md\n2. Other/Note.md\n3. Asset.png"],
    [true,"wikilink","none","[[Folder/Note.md]]\n[[Other/Note.md]]\n[[Asset.png]]"],[true,"wikilink","-","- [[Folder/Note.md]]\n- [[Other/Note.md]]\n- [[Asset.png]]"],[true,"wikilink","*","* [[Folder/Note.md]]\n* [[Other/Note.md]]\n* [[Asset.png]]"],[true,"wikilink","num","1. [[Folder/Note.md]]\n2. [[Other/Note.md]]\n3. [[Asset.png]]"],
    [true,"markdown","none","[Note](Folder/Note.md)\n[Note](Other/Note.md)\n[Asset](Asset.png)"],[true,"markdown","-","- [Note](Folder/Note.md)\n- [Note](Other/Note.md)\n- [Asset](Asset.png)"],[true,"markdown","*","* [Note](Folder/Note.md)\n* [Note](Other/Note.md)\n* [Asset](Asset.png)"],[true,"markdown","num","1. [Note](Folder/Note.md)\n2. [Note](Other/Note.md)\n3. [Asset](Asset.png)"],
  ];
  for (const [showFullPath, linkStyle, listStyle, text] of expected) assert.equal(api.copySearchResultText(files, { showFullPath, linkStyle, listStyle }), text);
  assert.equal(api.copySearchResultText([], api.searchCopyPreferences({})), ""); const unsafe = [new api.TFile("A [literal] Ω.md")]; assert.equal(api.copySearchResultText(unsafe, { showFullPath: false, linkStyle: "markdown", listStyle: "none" }), "[A [literal] Ω](A [literal] Ω)");
  assert.equal(api.copySearchResultText(Array.from({ length: 501 }, (_, i) => new api.TFile("Note " + i + ".md")), { showFullPath: true, linkStyle: "none", listStyle: "num" }).split("\n").length, 501);
});
test("unknown formatting choices use the native empty-choice fallback without rewriting their source object", () => {
  const input = { showFullPath: "native truthy value", linkStyle: "future", listStyle: "future", future: [1] }, original = structuredClone(input); assert.deepEqual(api.searchCopyPreferences(input), { showFullPath: true, linkStyle: "none", listStyle: "none" }); assert.deepEqual(input, original);
});
test("query corpus capture includes nonmatches and refuses stale files, text, stats, versions, sessions and new index entries", () => {
  for (const change of [f => f.entries[2].text += " changed", f => f.entries[2] = structuredClone(f.entries[2]), f => f.entries.push({ document: { file: { path: "New.md" } }, text: "needle" }), f => f.files.set("Folder/Note.md", new api.TFile("Folder/Note.md")), f => f.files.get("Folder/Note.md").parent = {}, f => f.files.get("Folder/Note.md").stat.mtime++, f => f.workspace.sessions.set("Other/Note.md", { text: "new unsaved source" }), f => f.source.revision++]) {
    const f = fixture(), snapshot = f.source.captureSearchCopy(); assert.ok(snapshot); assert.equal(snapshot.files.length, 2); change(f); assert.equal(snapshot.current(), false);
  }
  const f = fixture(), owner = f.source.captureSearchMenuOwner(); assert.equal(api.captureSearchCopy(f.app, owner, [{ path: "missing.md", matches: [] }], f.entries), null); assert.equal(api.captureSearchCopy(f.app, owner, [{ path: "Folder/Note.md" }, { path: "Folder/Note.md" }], f.entries), null);
});
test("workspace and default-sidebar owners retain exact provider, pane, root, document and popup identities", () => {
  for (const change of [f => f.app.vault = {}, f => f.app.workspace = {}, f => f.app.core = {}, f => f.vault.rootPath = "other", f => f.vault.adapter = {}, f => f.vault.readOnly = true, f => f.vault.getRoot = () => ({}), f => f.core.getEnabledPluginById = () => ({}), f => f.core.isEnabled = () => false, f => f.workspace.registeredViewCreators.search = () => {}, f => f.leaf.view = {}, f => f.leaf.parent = {}, f => f.leaf.getRoot = () => ({}), f => f.leaf.pinned = true, f => f.leaf.group = {}, f => f.leaf.isVisible = () => false, f => f.element.hidden = true, f => f.element.remove(), f => f.viewDoc.defaultView.closed = true, f => f.source.query = "changed"]) {
    const f = fixture(), owner = f.source.captureSearchMenuOwner(); assert.ok(owner); assert.equal(owner.partial, false); change(f); assert.equal(owner.current(), false);
  }
  assert.ok(fixture({ legacy: true }).source.captureSearchMenuOwner());
  assert.equal(fixture({ readOnly: true }).source.captureSearchMenuOwner().partial, true);
  for (const change of [f => f.workspace.windows[0].closeRequested = true, f => f.workspace.windows[0].releasing = true, f => f.workspace.windows[0].surface = {}, f => f.workspace.windows = []]) { const f = fixture({ popup: true }), owner = f.source.captureSearchMenuOwner(); assert.ok(owner); change(f); assert.equal(owner.current(), false); }
});
test("the actual More binding supports keyboard/menu extensions, opens in its source popup and performs no initial write", async () => {
  const f = fixture({ popup: true }); f.workspace.on("search:results-menu", (menu, source) => { assert.equal(source, f.source); menu.addItem(i => i.setTitle("Extension")); }); f.button.fire("keydown", { key: "ArrowDown" });
  assert.equal(f.button.getAttribute("aria-expanded"), "true"); assert.equal(globalThis.latestSearchMenu.dom.parentElement, f.viewDoc.body); assert.equal(globalThis.latestSearchMenu.items[0].title, "Copy search results"); assert.equal(globalThis.latestSearchMenu.items[0].icon, "lucide-copy"); assert.equal(globalThis.latestSearchMenu.items.length, 2); globalThis.latestSearchMenu.items[0].dom.fire("click"); await settle();
  assert.equal(f.review().containerEl.ownerDocument, f.viewDoc); assert.equal(field(f, "searchCopyPreview").value, "Note\nNote"); assert.equal(f.viewDoc.activeElement, field(f, "searchCopyPreview")); assert.deepEqual(f.writes, []); assert.deepEqual(f.copies, []); f.review().close();
});
test("editable preview copying uses the source document's exact final text and waits for acknowledgement", async () => {
  const f = fixture({ popup: true }); let acknowledge; f.viewDoc.defaultView.navigator.clipboard.writeText = text => { f.copies.push(text); return new Promise(resolve => { acknowledge = resolve; }); }; await f.open();
  field(f, "searchCopyPreview").value = "Reviewed Ω\nExact edited text"; field(f, "searchCopyAction").fire("click"); assert.deepEqual(f.copies, ["Reviewed Ω\nExact edited text"]); assert.equal(field(f, "searchCopyAction").disabled, true); assert.doesNotMatch(field(f, "searchCopyStatus").textContent, /Copied/); acknowledge(); await settle(); assert.match(field(f, "searchCopyStatus").textContent, /Copied to clipboard/); f.review().close();
});
test("format preferences save only after a real change, preserve unknown fields/version and survive a new review", async () => {
  const f = fixture(); await f.open(); assert.deepEqual(f.writes, []); field(f, "searchCopyFullPath").checked = true; field(f, "searchCopyFullPath").fire("change"); await settle();
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0].showFullPath, true); assert.deepEqual(f.writes[0].future, { keep: [1, false] }); assert.equal(field(f, "searchCopyPreview").value, "Folder/Note.md\nOther/Note.md"); f.review().close(); await f.open(); assert.equal(field(f, "searchCopyFullPath").checked, true); assert.equal(field(f, "searchCopyAction").disabled, false); f.review().close();
});
test("read-only reviews keep all formatting/copy choices usable without saving preferences", async () => {
  const f = fixture({ readOnly: true }); await f.open(); field(f, "searchCopyLinkStyle").value = "wikilink"; field(f, "searchCopyLinkStyle").fire("change"); await settle(); assert.equal(field(f, "searchCopyPreview").value, "[[Note]]\n[[Note]]"); assert.match(field(f, "searchCopyStatus").textContent, /temporary/); field(f, "searchCopyAction").fire("click"); await settle(); assert.deepEqual(f.copies, ["[[Note]]\n[[Note]]"]); assert.deepEqual(f.writes, []); f.review().close();
});
test("preference refusals retain the draft; an acknowledged save is not reported as unsaved when shared refresh fails", async () => {
  const f = fixture(); await f.open(); f.app.configuration.write = async () => { throw Error("version conflict"); }; field(f, "searchCopyListStyle").value = "num"; field(f, "searchCopyListStyle").fire("change"); await settle(); assert.equal(field(f, "searchCopyPreview").value, "1. Note\n2. Note"); assert.match(field(f, "searchCopyError").textContent, /not saved.*version conflict/); assert.deepEqual(f.writes, []); assert.equal(field(f, "searchCopyAction").disabled, false); f.review().close();
  const g = fixture(); await g.open(); g.core.refreshSettings = async () => { throw Error("refresh offline"); }; field(g, "searchCopyFullPath").checked = true; field(g, "searchCopyFullPath").fire("change"); await settle(); assert.equal(g.writes.length, 1); assert.match(field(g, "searchCopyError").textContent, /were saved, but/); g.review().close();
});
test("clipboard denial is inline and retryable; an unavailable port leaves review text accessible", async () => {
  const f = fixture(); await f.open(); const preview = field(f, "searchCopyPreview"); f.viewDoc.defaultView.navigator.clipboard.writeText = async () => { throw Error("permission denied"); }; field(f, "searchCopyAction").fire("click"); await settle(); assert.match(field(f, "searchCopyError").textContent, /permission denied/); assert.equal(preview.value, "Note\nNote"); assert.equal(field(f, "searchCopyAction").disabled, false);
  f.viewDoc.defaultView.navigator.clipboard.writeText = async text => f.copies.push(text); field(f, "searchCopyAction").fire("click"); await settle(); assert.deepEqual(f.copies, ["Note\nNote"]); f.review().close();
  const g = fixture(); delete g.viewDoc.defaultView.navigator.clipboard; await g.open(); assert.equal(field(g, "searchCopyAction").disabled, true); assert.equal(field(g, "searchCopyPreview").disabled, false); g.review().close();
});
test("source retirement is sticky and a late clipboard acknowledgement cannot become a new owner's success", async () => {
  const f = fixture(); let acknowledge; f.viewDoc.defaultView.navigator.clipboard.writeText = text => { f.copies.push(text); return new Promise(resolve => { acknowledge = resolve; }); }; await f.open(); field(f, "searchCopyAction").fire("click"); f.source.revision++; f.changed(); acknowledge(); await settle(); assert.doesNotMatch(field(f, "searchCopyStatus").textContent, /Copied/); assert.match(field(f, "searchCopyError").textContent, /source changed/); assert.equal(field(f, "searchCopyPreview").value, "Note\nNote"); assert.equal(field(f, "searchCopyAction").disabled, true); f.source.revision--; f.changed(); assert.equal(field(f, "searchCopyAction").disabled, true); f.review().close();
});
test("disposing a Search source closes only its own review and releases event subscriptions", async () => {
  const f = fixture(), g = fixture({ popup: true }); await f.open(); const first = f.review(); await g.open(); api.closeSearchCopyReview(f.source); assert.equal(first.isOpen, false); assert.equal(g.review().isOpen, true); api.closeSearchCopyReview(g.source); assert.equal(g.review().isOpen, false); assert.equal(f.button.getAttribute("aria-expanded"), "false");
});

test("an exclusion change retires a copy review even while its complete metadata corpus is unchanged", () => {
  const f = fixture(); let key = "null"; f.metadataCache.getUserIgnoreKey = () => key;
  const snapshot = f.source.captureSearchCopy(); assert.ok(snapshot); key = '["Folder/"]'; assert.equal(snapshot.current(), false); assert.deepEqual(f.copies, []);
});

test("a filtered search copy retains the complete nonmatching corpus and refuses an excluded result", () => {
  const f = fixture(); f.metadataCache.isUserIgnored = path => path.startsWith("Other/");
  const owner = f.source.captureSearchMenuOwner();
  assert.equal(f.source.captureSearchCopy(), null);
  const snapshot = api.captureSearchCopy(f.app, owner, [{ path: "Folder/Note.md", matches: [] }], f.entries); assert.ok(snapshot); assert.equal(snapshot.current(), true); assert.equal(snapshot.files.length, 1);
  f.entries.push({ document: { file: { path: "Added.md" } }, text: "future match" }); assert.equal(snapshot.current(), false);
});
