import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { errorLogStub } from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url)); let folder, api;
before(async () => {
  folder = await mkdtemp(join(root, ".runtime/discovery-controller-tests-")); const output = join(folder, "feature.mjs");
  await build({ stdin: { contents: 'export {TagsPaneView} from "./client/tags-pane-view"; export {OutlineView} from "./client/outline-view"; export {DesktopUI} from "./client/desktop-ui"; export {WordCountController} from "./client/word-count-controller"; export {MetadataCache} from "./client/metadata"; export {tagsPaneState,countTagOccurrences} from "./client/tags-pane-model"; export * from "./client/discovery-tree"; export {compileTagFilter} from "./client/tag-filter"; export {parseMarkdown} from "./client/markdown";', resolveDir: root }, outfile: output, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", plugins: [errorLogStub] });
  api = await import(pathToFileURL(output));
});
after(async () => { if (folder) { await rm(folder, { recursive: true }); } });

// Small DOM/metadata ports execute the production controllers. Browser layout,
// trusted input, assistive technology and cache transport remain runtime checks.
function environment(run) {
  const prior = Object.fromEntries(["Element", "document"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const dataKey = name => name.replace(/-([a-z])/g, (_, character) => character.toUpperCase());
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.parentElement = null; this.dataset = {}; this.attributes = new Map(); this.textContent = ""; this.style = { setProperty() {} }; this.classList = { add() {}, toggle() {}, remove() {} }; this.namespaceURI = "http://www.w3.org/2000/svg"; }
    append(...items) { for (const item of items) { if (item.tag === "fragment") { this.append(...item.children); } else { item.parentElement = this; this.children.push(item); } } }
    appendChild(item) { this.append(item); return item; }
    replaceChildren(...items) { for (const item of this.children) { item.parentElement = null; } this.children = []; this.append(...items); }
    get isConnected() { return this === document.body || Boolean(this.parentElement?.isConnected); }
    contains(target) { for (let node = target; node; node = node.parentElement) { if (node === this) { return true; } } return false; }
    matches(selector) { const data = /^\[data-([^\]]+)\]$/.exec(selector); return data ? Object.hasOwn(this.dataset, dataKey(data[1])) : selector === this.tag; }
    closest(selector) { for (let node = this; node; node = node.parentElement) { if (node.matches(selector)) { return node; } } return null; }
    querySelectorAll(selector) { const result = [], stack = [...this.children].reverse(); while (stack.length) { const node = stack.pop(); if (node.matches(selector)) { result.push(node); } stack.push(...[...node.children].reverse()); } return result; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    focus() { document.activeElement = this; }
    scrollIntoView() {}
  }
  const document = { body: null, activeElement: null, createElement: tag => new Element(tag), createElementNS: (_namespace, tag) => new Element(tag), createDocumentFragment: () => new Element("fragment"), createTextNode: text => Object.assign(new Element("text"), { textContent: text }), getElementById: id => document.body.querySelectorAll("div").find(node => node.id === id) ?? null };
  document.body = new Element("body");
  for (const [key, value] of Object.entries({ Element, document })) { Object.defineProperty(globalThis, key, { configurable: true, value }); }
  try { return run({ document, Element }); } finally { for (const key of Object.keys(prior)) { if (prior[key]) { Object.defineProperty(globalThis, key, prior[key]); } else { delete globalThis[key]; } } }
}
function key(target, name, values = {}) { return { target, key: name, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...values }; }
function pane(kind, count, document) {
  const tree = document.createElement("div"), pager = document.createElement("div"), status = document.createElement("p"); document.body.append(tree, pager, status);
  const tags = kind === "tags", text = Array.from({ length: count }, (_, index) => "# Heading " + index + "\n").join(""), headings = tags ? [] : api.parseMarkdown(text).headings;
  const counts = Object.fromEntries(Array.from({ length: count }, (_, index) => ["#Tag" + String(index).padStart(5, "0"), 1]));
  const file = { path: "N.md" }, cached = { missing: false, cache: { headings } }, storage = [];
  const app = { vault: { readOnly: true, rootPath: "cached-readonly", getFileByPath: () => file }, metadataCache: { getTags: () => counts, getDocument: () => cached }, saveLocalStorage: (...args) => storage.push(args), loadLocalStorage: () => ["#ROOT"] };
  const view = Object.assign(Object.create((tags ? api.TagsPaneView : api.OutlineView).prototype), { app, tree, pager, status, snapshot: { id: 7, file, path: file.path, text, headings }, options: tags ? api.tagsPaneState({ sortOrder: "alphabetical" }) : { file: file.path, showSearch: false, searchQuery: "", foldedHeadings: [] }, nodes: [], visibleNodes: [], pageStart: 0, focusKey: "", filteredFolds: new Set(), revision: 0, message: "", sourceRoot: app.vault.rootPath, interactive: () => true, owned: () => true, save() {}, updateControls() {}, highlight() {}, run(action) { return action(); } });
  (tags ? view.render : view.renderTree).call(view);
  return { view, tree, pager, cached, app, storage };
}

test("large Tags and Outline panes page every logical item and keyboard End/Home crosses the DOM bound", () => environment(({ document }) => {
  for (const kind of ["tags", "outline"]) {
    const { view, tree, pager } = pane(kind, 6217, document), field = kind === "tags" ? "tagKey" : "outlineNode";
    assert.equal(tree.children.length, 3000); assert.equal(pager.hidden, false); assert.match(view.status.textContent, /of 6217/);
    assert.equal(tree.children[0].getAttribute("aria-setsize"), "6217"); const first = tree.children[0];
    view.key(key(first, "End")); assert.equal(view.pageStart, 6000); assert.equal(tree.children.length, 217); assert.equal(document.activeElement.dataset[field], view.visibleNodes.at(-1).key);
    assert.equal(tree.children.at(-1).getAttribute("aria-posinset"), "6217");
    view.key(key(document.activeElement, "Home")); assert.equal(view.pageStart, 0); assert.equal(document.activeElement.dataset[field], view.visibleNodes[0].key);
    const stale = key(first, "End"); view.key(stale); assert.equal(stale.defaultPrevented, false, "detached previous page rows must be inert");
    view.page(1); assert.equal(view.pageStart, 3000); assert.equal(document.activeElement.dataset[field], view.visibleNodes[3000].key);
  }
}));

test("tree controllers expose detached paged data, typed filters and current-generation focus", () => environment(({ document }) => {
  const tags = pane("tags", 6001, document).view, tagPage = tags.getTree(6000, 1);
  assert.equal(tagPage.total, 6001); assert.equal(tagPage.items[0].key, "#tag06000"); tagPage.items[0].children.push("bad"); tagPage.items[0].tag = "changed";
  assert.equal(tags.getTree(6000, 1).items[0].tag, "#Tag06000"); assert.equal(tags.focusTag("#TAG06000", tagPage.generation - 1), false); assert.equal(tags.focusTag("#TAG06000", tagPage.generation), true);
  tags.setFilter("tag:#Tag06000 OR Tag00001"); assert.equal(tags.getFilter(), "tag:#Tag06000 OR Tag00001"); assert.equal(tags.visibleNodes.length, 2);
  const before = tags.getFilter(); assert.throws(() => tags.setFilter("(invalid")); assert.equal(tags.getFilter(), before);
  const { view: outline, cached } = pane("outline", 6001, document), outlinePage = outline.getTree(6000, 1), original = structuredClone(cached.cache.headings[0]);
  assert.equal(outlinePage.items[0].line, 6000); assert.equal(outline.focusHeading(6000, 6), false); assert.equal(outline.focusHeading(6000, 7), true);
  const headings = outline.getHeadings(); headings[0].position.start.offset = 900; headings[0].heading = "changed"; assert.deepEqual(cached.cache.headings[0], original);
  outline.setFilter("Heading 6000"); assert.equal(outline.visibleNodes.length, 1); assert.equal(outline.getTree(6000, 1).items[0].label, "Heading 6000");
  for (const view of [tags, outline]) { assert.throws(() => view.getTree(-1)); assert.throws(() => view.getTree(0, 3001)); view.owned = () => false; assert.throws(() => view.getTree()); }
}));

test("Tags and Outline composition and stale rows cannot navigate while Meta+Enter dispatches current nodes", () => environment(({ document }) => {
  for (const kind of ["tags", "outline"]) {
    const { view, tree } = pane(kind, 3, document), calls = []; view.open = (...args) => calls.push(args); view.navigate = (...args) => calls.push(args);
    const row = tree.children[0];
    for (const values of [{ isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }]) { view.key(key(row, "Enter", values)); view.key(key(row, "End", values)); }
    assert.deepEqual(calls, []); assert.equal(view.pageStart, 0);
    view.key(key(row, "Enter", { metaKey: true })); assert.equal(calls.length, 1); assert.equal(calls[0].at(-1), true);
    if (kind === "tags") { row.dataset.tagsGeneration = "-1"; } else { row.dataset.outlineGeneration = "-1"; }
    view.key(key(row, "Enter")); assert.equal(calls.length, 1);
  }
}));

test("Tags shared fold import is validated, explicit leaf state takes precedence and readonly folds remain usable", () => environment(({ document }) => {
  const { view, app, storage } = pane("tags", 2, document); assert.deepEqual(view.sharedFolds(), ["#root"]);
  app.loadLocalStorage = () => ["bad tag"]; assert.equal(view.sharedFolds(), null);
  app.metadataCache.getTags = () => ({ "#Root": 3, "#Root/Child": 2 }); view.render(); assert.equal(view.setCollapsed("#ROOT", true), true);
  assert.equal(view.visibleNodes.length, 1); assert.deepEqual(storage.at(-1), ["tag-pane-fold", ["#root"]]);
  app.saveLocalStorage = () => { throw Error("storage denied"); }; assert.equal(view.setCollapsed("#ROOT", false), true); assert.equal(view.visibleNodes.length, 2); assert.match(view.status.textContent, /preferences are unavailable/);
  view.setFilter("Root"); view.setCollapsed("#root", true); assert.deepEqual(view.options.foldedTags, []); assert.equal(storage.length, 1, "filtered folds must not overwrite normal stored folds");
}));

test("imported Tags layouts use shared folds only when the leaf did not explicitly save its own folds", async () => {
  const view = Object.assign(Object.create(api.TagsPaneView.prototype), { app: { vault: { rootPath: "cached" }, loadLocalStorage: () => ["#WORK"] }, sourceRoot: "cached", owned: () => true, filteredFolds: new Set(), updateControls() {}, schedule() {} });
  const state = { showSearch: true, searchQuery: "Work", opaque: { retained: [1] } }, before = structuredClone(state);
  await view.setState(state, {}); assert.deepEqual(view.options.foldedTags, ["#work"]); assert.deepEqual(state, before);
  await view.setState({ ...state, foldedTags: [] }, {}); assert.deepEqual(view.options.foldedTags, [], "an explicitly expanded leaf must not inherit the shared collapse");
  const old = view.options; await assert.rejects(() => view.setState({ searchQuery: "broken AND" }, {})); assert.equal(view.options, old);
});

test("bounded literal tag filters handle Boolean precedence, quoting and malformed expressions without regex execution", () => {
  const query = api.compileTagFilter('(tag:#Work OR "home/urgent") AND NOT archive');
  assert.equal(query("#WORK/Now"), true); assert.equal(query("#home/urgent"), true); assert.equal(query("#work/archive"), false); assert.equal(query("#unrelated"), false);
  assert.equal(api.compileTagFilter('NOT NOT work')("#work"), true); assert.equal(api.compileTagFilter('"OR"')("#word"), true);
  for (const invalid of ["OR work", "work AND", "()", "work )", "\"unfinished", "/(a+)+/", "(".repeat(17) + "work" + ")".repeat(17), "-".repeat(129) + "work", "a ".repeat(513)]) { assert.throws(() => api.compileTagFilter(invalid), invalid); }
});

test("Metadata Tags count authored occurrences and frontmatter-first case through dirty/cache-only documents", () => {
  const source = '---\ntags: [Work/Child, work]\n---\n#work/child #WORK/Child #work/child #work\n', cache = api.parseMarkdown(source), dirty = { document: { file: { path: "Dirty.md" } }, text: source, cache, dirty: true };
  const readonly = { document: { file: { path: "Cached.md" } }, text: "#Cache", cache: api.parseMarkdown("#Cache"), dirty: false };
  const metadata = Object.assign(Object.create(api.MetadataCache.prototype), { getDocuments: () => [dirty, readonly], isUserIgnored: path => path === "Cached.md" });
  assert.deepEqual({ ...metadata.getTags() }, { "#work": 6, "#work/child": 4 });
  readonly.document.file.path = "Available.md"; assert.equal(metadata.getTags()["#Cache"], 1); assert.equal(dirty.text, source);
});

test("Tags count/case/ancestor results match six retained native method vectors within the supported tag grammar", async () => {
  const fixture = JSON.parse(await readFile(new URL("./fixtures/tags-count-reference-1.15.1.json", import.meta.url), "utf8"));
  assert.equal(fixture.cases.length, 6);
  for (const vector of fixture.cases) { assert.deepEqual({ ...api.countTagOccurrences(vector.documents) }, vector.counts, vector.name); }
});

test("word-count instance emits detached count observations without writes and reflects live settings", () => {
  const settings = { opaque: true }, app = { core: { state: () => ({ settings }) } }, counter = new api.WordCountController(app), changes = [];
  counter.on("changed", snapshot => { changes.push(snapshot); snapshot.words = 999; });
  assert.equal(counter.options, settings); assert.deepEqual(counter.updateCount("rock’n’roll 中文 😀", true, "N.md"), { words: 3, characters: 17, selection: true, path: "N.md" });
  counter.updateCount("rock’n’roll 中文 😀", true, "N.md"); assert.equal(changes.length, 1); assert.equal(counter.wordCount, 3); assert.equal(counter.charCount, 17);
  const snapshot = counter.getCounts(); snapshot.path = "changed"; assert.equal(counter.getCounts().path, "N.md");
  counter.updateCount("rock’n’roll 中文 😀", false, "Other.md"); assert.equal(changes.length, 2); counter.reset(); assert.deepEqual(counter.getCounts(), { words: 0, characters: 0, selection: false, path: "" });
  for (const values of [[null], ["text", 1], ["text", false, 1]]) { assert.throws(() => counter.updateCount(...values)); }
});

test("actual footer controller counts Source/LP raw selection, Reading whole source and frontmatter exclusion without mutation", () => environment(({ document }) => {
  const footer = document.createElement("div"); footer.id = "editor-statistics"; document.body.append(footer);
  const text = "---\r\ntitle: Hidden words\r\n---\r\n# Visible **body** 中文\r\n", source = { mode: "source", selected: "**body**", file: { path: "N.md" }, editor: { getValue: () => text, getSelection() { return source.selected; } }, getMode() { return source.mode; } };
  const app = { workspace: { getActiveViewOfType: () => source }, core: { enabled: true, isEnabled() { return this.enabled; }, state: () => ({ settings: {} }) }, metadataCache: { getDocument: () => ({ text, cache: api.parseMarkdown(text) }) } };
  const desktop = Object.assign(Object.create(api.DesktopUI.prototype), { app, wordCounter: null });
  desktop.updateWordCount(); assert.equal(desktop.wordCounter.getCounts().selection, true); assert.equal(desktop.wordCounter.charCount, 8);
  source.mode = "preview"; desktop.updateWordCount(); assert.equal(desktop.wordCounter.getCounts().selection, false); assert.equal(desktop.wordCounter.wordCount, 4); assert.ok(desktop.wordCounter.charCount < text.length); assert.match(footer.textContent, /^4 words/);
  app.core.enabled = false; desktop.updateWordCount(); assert.equal(footer.textContent, ""); assert.equal(desktop.wordCounter.wordCount, 0); assert.equal(source.editor.getValue(), text); assert.equal(source.selected, "**body**");
}));
