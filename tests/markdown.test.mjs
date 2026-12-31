import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { errorLogStub } from "./error-log-stub.mjs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Compartment, EditorSelection, EditorState, Prec, StateEffect } from "@codemirror/state";
import { StreamLanguage } from "@codemirror/language";
import { markdown as markdownEditor, markdownLanguage } from "@codemirror/lang-markdown";
import { EditorView, ViewPlugin } from "@codemirror/view";
import { history, redo, undo } from "@codemirror/commands";
import DOMPurify from "dompurify";
import { allTags, composerFragment, composerHeading, composerTemplate, convertMarkdownFormats, countWords, getFrontMatterInfo, insertMarkdown, markdownSlides, outgoingMentions, parseFrontMatterAliases, parseFrontMatterEntry, parseFrontMatterStringArray, parseFrontMatterTags, parseMarkdown, renameFrontmatterProperty, sourcePositions, updateFrontmatter } from "../client/markdown.ts";
import { browserPromiseTimers, debounce } from "../client/timers.ts";

const linksRuntime = fileURLToPath(new URL("../.runtime/", import.meta.url));
await mkdir(linksRuntime, { recursive: true });
const linksDirectory = await mkdtemp(join(linksRuntime, "link-tests-"));
let links, livePreviewDecorations, markdownTagDecorations, prepareFuzzySearch, Cli, ValueComponent, HotkeyManager, Keymap, Scope, Component, Plugin, ItemView, FileView, TFile, Vault, MetadataCache, FileManager, DesktopUI, Bookmarks, ownedDebounce, configureBrowserHost, callableConstructor, ReadingView;
let markdownSupport, tokenClassNodeProp;
try {
  const outfile = join(linksDirectory, "links.mjs");
  await build({
    entryPoints: [fileURLToPath(new URL("../client/links.ts", import.meta.url)), fileURLToPath(new URL("../client/live-preview.ts", import.meta.url)), fileURLToPath(new URL("../client/suggestions.ts", import.meta.url)), fileURLToPath(new URL("../client/cli.ts", import.meta.url)), fileURLToPath(new URL("../client/ui.ts", import.meta.url)), fileURLToPath(new URL("../client/legacy-constructors.ts", import.meta.url))],
    stdin: { contents: 'export { Component, Plugin } from "./client/plugin"; export { ItemView, FileView } from "./client/views"; export { TFile, Vault } from "./client/vault"; export { MetadataCache } from "./client/metadata"; export { FileManager } from "./client/file-manager"; export { DesktopUI } from "./client/desktop-ui"; export { Bookmarks } from "./client/bookmarks"; export { debounce } from "./client/timers"; export { configureBrowserHost } from "./client/contracts"; export { ReadingView } from "./client/reading"; export { markdownSupport, tokenClassNodeProp } from "./client/editor-language";', resolveDir: fileURLToPath(new URL("../", import.meta.url)), loader: "ts" },
    outdir: linksDirectory, outExtension: { ".js": ".mjs" },
    bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub],
  });
  links = await import(pathToFileURL(outfile).href);
  ({ livePreviewDecorations, markdownTagDecorations } = await import(pathToFileURL(join(linksDirectory, "live-preview.mjs")).href));
  ({ prepareFuzzySearch } = await import(pathToFileURL(join(linksDirectory, "suggestions.mjs")).href));
  ({ Cli } = await import(pathToFileURL(join(linksDirectory, "cli.mjs")).href));
  ({ ValueComponent, HotkeyManager, Keymap, Scope } = await import(pathToFileURL(join(linksDirectory, "ui.mjs")).href));
  ({ Component, Plugin, ItemView, FileView, TFile, Vault, MetadataCache, FileManager, DesktopUI, Bookmarks, debounce: ownedDebounce, configureBrowserHost, ReadingView } = await import(pathToFileURL(join(linksDirectory, "stdin.mjs")).href));
  ({ markdownSupport, tokenClassNodeProp } = await import(pathToFileURL(join(linksDirectory, "stdin.mjs")).href));
  ({ callableConstructor } = await import(pathToFileURL(join(linksDirectory, "legacy-constructors.mjs")).href));
} finally {
  await rm(linksDirectory, { recursive: true });
}
const { createLinkResolver, fileLinktext, linkDestination, newLinkedNotePath, outgoingLinks, parseLinktext, relativeVaultPath, relocateMarkdownLinks, resolveSubpath, rewriteFileLinks, rewriteSectionLinks } = links;
let pluginDataRequest;
configureBrowserHost({ request: (...args) => pluginDataRequest(...args) });

test("plugin-private body fields cannot redirect ItemView content and retain obsolete preview actions", () => {
  const previous = globalThis.document;
  let focused;
  const node = () => ({
    children: [],
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    focus() { focused = this; },
  });
  globalThis.document = { createElement: node };
  try {
    class Preview extends ItemView {
      getViewType() { return "preview"; }
      getDisplayText() { return "Preview"; }
      render() {
        this.contentEl.replaceChildren();
        const actions = node(), body = node();
        this.contentEl.append(actions, body);
        this.bodyEl = body;
        return { actions, body };
      }
    }
    const preview = new Preview({ workspace: { app: {} } }), content = preview.contentEl;
    preview.render();
    const latest = preview.render();
    assert.equal(preview.contentEl, content);
    assert.equal(preview.containerEl.children[1], content);
    assert.deepEqual(content.children, [latest.actions, latest.body], "A second render must remove the original action controls, not nest inside the previous diff body.");
    preview.focus();
    assert.equal(focused, content, "The default focus target must remain the real owned content, not a plugin's private body field.");
  } finally {
    if (previous === undefined) { delete globalThis.document; } else { globalThis.document = previous; }
  }
});

test("file switches and close dispatch the plugin loadFile override before its per-file hooks", async () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ append() {}, replaceChildren() {}, remove() {} }) };
  try {
    const files = new Map(), owners = new Map(), events = [];
    const vault = { getAbstractFileByPath: path => files.get(path) };
    for (const path of ["First.md", "Second.md"]) {
      files.set(path, new TFile(vault, { path, basename: path.slice(0, -3), extension: "md", stat: {} }));
    }
    class Board extends FileView {
      getViewType() { return "board"; }
      async loadFile(file) {
        events.push(["switch", this.file?.path ?? null, file?.path ?? null]);
        if (this.file) { owners.delete(this.file); }
        return super.loadFile(file);
      }
      async onLoadFile(file) { events.push(["load", file.path]); owners.set(file, this); }
      async onUnloadFile(file) { events.push(["unload", file.path]); }
    }
    const view = new Board({ workspace: { app: { vault } } });
    await view.openView();
    const result = {};
    await view.setState({ file: "First.md" }, result);
    await view.setState({ file: "Second.md" }, result);
    await view.setState({ file: "Second.md" }, {});
    assert.deepEqual([...owners.keys()].map(file => file.path), ["Second.md"], "The reused view must not remain registered against its previous file.");
    assert.equal(result.history, true);
    await view.closeView();
    assert.equal(owners.size, 0);
    assert.equal(view.file, null);
    assert.deepEqual(events, [
      ["switch", null, "First.md"], ["load", "First.md"],
      ["switch", "First.md", "Second.md"], ["unload", "First.md"], ["load", "Second.md"],
      ["switch", "Second.md", null], ["unload", "Second.md"],
    ]);
  } finally {
    if (previous === undefined) { delete globalThis.document; } else { globalThis.document = previous; }
  }
});

test("direct file loading rejects foreign files and restores the previous file while surfacing a failed transition", async () => {
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ append() {}, replaceChildren() {} }) };
  try {
    const files = new Map(), events = [];
    const vault = { getAbstractFileByPath: path => files.get(path) };
    for (const path of ["First.md", "Broken.md"]) {
      files.set(path, new TFile(vault, { path, basename: path.slice(0, -3), extension: "md", stat: {} }));
    }
    class Board extends FileView {
      getViewType() { return "board"; }
      async onLoadFile(file) {
        events.push(["load", file.path]);
        if (file.path === "Broken.md") { throw new Error("Board parsing failed."); }
      }
      async onUnloadFile(file) { events.push(["unload", file.path]); }
    }
    const view = new Board({ workspace: { app: { vault } } }), first = files.get("First.md");
    assert.equal(await view.loadFile(first), true);
    assert.equal(await view.loadFile(first), false);
    const foreign = new TFile({}, { path: "Foreign.md", basename: "Foreign", extension: "md", stat: {} });
    await assert.rejects(view.loadFile(foreign), /own vault/);
    await assert.rejects(view.setState({ file: "Broken.md" }, {}), /Board parsing failed/);
    assert.equal(view.file, first);
    assert.deepEqual(events, [
      ["load", "First.md"], ["unload", "First.md"], ["load", "Broken.md"],
      ["unload", "Broken.md"], ["load", "First.md"],
    ]);
    assert.equal(await view.loadFile(null), true);
    assert.equal(await view.loadFile(null), false);
  } finally {
    if (previous === undefined) { delete globalThis.document; } else { globalThis.document = previous; }
  }
});

test("owned lifecycle awaits asynchronous child cleanup even when native-style unload overrides discard the superclass promise", async () => {
  const phases = [];
  let release;
  class NativeUnload extends Component {
    unload() { super.unload(); }
  }
  class Child extends NativeUnload {
    async onunload() {
      phases.push("child start");
      await new Promise(resolve => { release = resolve; });
      phases.push("child finished");
    }
  }
  class Parent extends NativeUnload {
    onunload() { phases.push("parent finished"); }
  }
  const parent = new Parent(), child = parent.addChild(new Child());
  parent.register(() => phases.push("parent registered cleanup"));
  await parent.load();
  const closing = parent.unloadAndWait();
  let settled = false;
  closing.then(() => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(phases, ["child start"]);
  assert.equal(settled, false);
  release();
  await closing;
  assert.deepEqual(phases, ["child start", "child finished", "parent registered cleanup", "parent finished"]);
  assert.equal(parent._loaded, false);
  assert.equal(child._loaded, false);
  await parent.unloadAndWait();
  assert.equal(phases.length, 4);
});

test("owned lifecycle rejects an unload override that leaves its shared component loaded", async () => {
  class BrokenUnload extends Component {
    unload() {}
  }
  const component = new BrokenUnload();
  await component.load();
  await assert.rejects(component.unloadAndWait(), /must call its shared superclass/);
  await Component.prototype.unload.call(component);
});

test("removing a child detaches it once and parent teardown still drains its in-flight unload", async () => {
  const phases = [];
  let release;
  class Child extends Component {
    async onunload() {
      phases.push("child started");
      await new Promise(resolve => { release = resolve; });
      phases.push("child finished");
    }
  }
  const parent = new Component(), child = parent.addChild(new Child()), foreign = new Child();
  await parent.load();
  await foreign.load();
  assert.equal(parent.removeChild(foreign), foreign);
  assert.equal(foreign.isLoaded, true, "Removing a non-child must not unload someone else's component.");
  assert.equal(parent.removeChild(child), child);
  assert.equal(parent.removeChild(child), child);
  const closing = parent.unloadAndWait();
  let settled = false;
  closing.then(() => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(phases, ["child started"]);
  assert.equal(settled, false);
  release();
  await closing;
  assert.deepEqual(phases, ["child started", "child finished"]);
  assert.equal(child.isLoaded, false);
  foreign.onunload = () => {};
  await foreign.unloadAndWait();
});

test("native writable _loaded state cannot skip owned initialization or shared teardown", async () => {
  const phases = [];
  class NativeFlags extends Component {
    onload() { phases.push("load"); this._loaded = false; }
    onunload() { phases.push("unload"); }
  }
  const component = new NativeFlags();
  component._loaded = true;
  component.register(() => phases.push("cleanup"));
  await component.load();
  assert.equal(component.isLoaded, true);
  assert.equal(component._loaded, false);
  await component.unloadAndWait();
  assert.deepEqual(phases, ["load", "cleanup", "unload"]);
  class BrokenFlags extends Component {
    unload() { this._loaded = false; }
  }
  const broken = new BrokenFlags();
  await broken.load();
  await assert.rejects(broken.unloadAndWait(), /must call its shared superclass/);
  await Component.prototype.unload.call(broken);
});

test("ES5 superclass calls construct branded shared instances through multiple legacy inheritance levels", async () => {
  const Base = callableConstructor(Component), phases = [];
  function LegacyParent() { const self = Base.apply(this, arguments); self.parent = true; return self; }
  Object.setPrototypeOf(LegacyParent, Base);
  LegacyParent.prototype = Object.create(Base.prototype, { constructor: { value: LegacyParent, writable: true } });
  function LegacyLeaf() { const self = LegacyParent.apply(this, arguments); self.leaf = true; return self; }
  Object.setPrototypeOf(LegacyLeaf, LegacyParent);
  LegacyLeaf.prototype = Object.create(LegacyParent.prototype, { constructor: { value: LegacyLeaf, writable: true } });
  const instance = new LegacyLeaf();
  assert.ok(instance instanceof Component && instance instanceof Base && instance instanceof LegacyParent && instance instanceof LegacyLeaf);
  assert.equal(instance.parent && instance.leaf, true);
  instance.register(async () => { await Promise.resolve(); phases.push("cleanup"); });
  await instance.load();
  await instance.unloadAndWait();
  assert.deepEqual(phases, ["cleanup"]);
  class Modern extends Base {}
  const modern = new Modern();
  await modern.load();
  await modern.unloadAndWait();
  assert.throws(() => Base.call({}), /requires an instance/);
});

test("owned lifecycle finishes started cleanup before propagating an unload override's failure", async () => {
  const failure = new Error("Failure after shared teardown started");
  let release, finished = false, settled = false;
  class FailedUnload extends Component {
    unload() { super.unload(); throw failure; }
    async onunload() {
      await new Promise(resolve => { release = resolve; });
      finished = true;
    }
  }
  const component = new FailedUnload();
  await component.load();
  const closing = component.unloadAndWait();
  const rejected = assert.rejects(closing, error => error === failure);
  closing.then(() => { settled = true; }, () => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false);
  assert.equal(finished, false);
  release();
  await rejected;
  assert.equal(finished, true);
  assert.equal(component._loaded, false);
});

test("owned lifecycle flushes actual SDK-debounced methods before and after unload and awaits their asynchronous work", async context => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const phases = [];
  let before, after;
  class DeferredSettings extends Component {
    save = ownedDebounce(async function (value) {
      phases.push([this === component, value, "started"]);
      await new Promise(resolve => { if (value === "before") { before = resolve; } else { after = resolve; } });
      phases.push([this === component, value, "finished"]);
    }, 5000);
    onunload() { this.save("after"); }
  }
  const component = new DeferredSettings();
  Object.defineProperty(component, "unrelatedGetter", { get() { throw new Error("Teardown must not evaluate arbitrary getters."); } });
  component.unrelated = Object.assign(() => {}, { run() { throw new Error("Teardown must not invoke unbranded lookalikes."); } });
  await component.load();
  component.save("superseded");
  component.save("before");
  const closing = component.unloadAndWait();
  let settled = false;
  closing.then(() => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(phases, [[true, "before", "started"]]);
  assert.equal(settled, false);
  before();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(phases, [[true, "before", "started"], [true, "before", "finished"], [true, "after", "started"]]);
  assert.equal(settled, false);
  after();
  await closing;
  context.mock.timers.tick(10000);
  assert.deepEqual(phases, [[true, "before", "started"], [true, "before", "finished"], [true, "after", "started"], [true, "after", "finished"]]);
});

test("plugin data teardown awaits started writes and rejects disposed or stale vault owners before transport", async () => {
  const calls = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  pluginDataRequest = async (path, method, body) => {
    calls.push({ path, method, body });
    if (method === "GET") { return { status: 200, value: null }; }
    await gate;
    return { status: 204 };
  };
  const app = { vault: { rootPath: "vault-a" }, plugins: { selectionVersion: 1 }, protocols: { createOwner: () => ({}) } };
  const manifest = { id: "owned-data", name: "Owned data", version: "1.0.0" };
  const plugin = new Plugin(app, manifest);
  await plugin.load();
  assert.equal(await plugin.loadData(), null);
  const saving = plugin.saveData({ value: "persist before exit" });
  const closing = plugin.unloadAndWait();
  let settled = false;
  closing.then(() => { settled = true; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false);
  release();
  await Promise.all([saving, closing]);
  await assert.rejects(plugin.saveData({ value: "too late" }), /finished unloading/);
  await assert.rejects(plugin.loadData(), /finished unloading/);
  const reselected = new Plugin(app, manifest);
  app.plugins.selectionVersion++;
  await assert.rejects(reselected.saveData({ value: "old selection" }), /no longer belongs/);
  await assert.rejects(reselected.loadData(), /no longer belongs/);
  const oldRoot = new Plugin(app, manifest);
  app.vault.rootPath = "vault-b";
  await assert.rejects(oldRoot.saveData({ value: "wrong vault" }), /no longer belongs/);
  await assert.rejects(oldRoot.loadData(), /no longer belongs/);
  assert.deepEqual(calls, [
    { path: "/api/plugins/owned-data/data", method: "GET", body: undefined },
    { path: "/api/plugins/owned-data/data", method: "PUT", body: { value: "persist before exit" } },
  ]);
});

test("failed plugin teardown work is reported while remaining debounced and in-flight writes finish", async context => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const errors = [], writes = [], banner = { textContent: "", append() {} };
  context.mock.method(console, "error", error => errors.push(error));
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { getElementById: id => id === "client-errors" ? banner : null, createElement: () => ({ dataset: {}, setAttribute() {}, addEventListener() {} }) } });
  context.after(() => {
    if (originalDocument) { Object.defineProperty(globalThis, "document", originalDocument); }
    else { delete globalThis.document; }
  });
  const transportFailure = new Error("Expected owned write rejection");
  const deferredFailure = new Error("Expected owned debouncer rejection");
  let rejectWrite, releaseWrite;
  pluginDataRequest = async (_path, _method, body) => {
    writes.push(body.value);
    if (body.value === "failed") { await new Promise((_resolve, reject) => { rejectWrite = reject; }); }
    if (body.value === "pending") { await new Promise(resolve => { releaseWrite = resolve; }); }
    return { status: 204 };
  };
  class DeferredPlugin extends Plugin {
    failed = ownedDebounce(async () => { throw deferredFailure; }, 5000);
    remaining = ownedDebounce(async function () { await this.saveData({ value: "remaining" }); }, 5000);
    onunload() { this.failed(); this.remaining(); }
  }
  const app = { vault: { rootPath: "vault-a" }, plugins: { selectionVersion: 1 }, protocols: { createOwner: () => ({}) } };
  const plugin = new DeferredPlugin(app, { id: "failed-owned-data", name: "Failed owned data", version: "1.0.0" });
  await plugin.load();
  const failed = plugin.saveData({ value: "failed" });
  const rejected = assert.rejects(failed, error => error === transportFailure);
  const saving = plugin.saveData({ value: "pending" });
  const closing = plugin.unloadAndWait();
  let settled = false;
  closing.then(() => { settled = true; }, () => { settled = true; });
  context.after(async () => {
    rejectWrite(transportFailure);
    releaseWrite();
    await Promise.allSettled([failed, saving, closing, rejected]);
  });
  await new Promise(resolve => setImmediate(resolve));
  rejectWrite(transportFailure);
  await rejected;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false, "One failure must not release teardown while another owned write is pending.");
  releaseWrite();
  await Promise.all([saving, closing]);
  context.mock.timers.tick(10000);
  assert.deepEqual(writes, ["failed", "pending", "remaining"]);
  assert.ok(errors.includes(transportFailure));
  assert.ok(errors.includes(deferredFailure));
  assert.match(banner.textContent, /Expected owned .* rejection/);
  await assert.rejects(plugin.saveData({ value: "disposed" }), /finished unloading/);
});

test("editor Markdown syntax exposes actual link, destination and formatting token classes", () => {
  const text = "[A note](Folder/Note.md) and <https://example.invalid> with `literal [not](a-link)`";
  const parsed = markdownSupport.language.parser.parse(text), tokens = [];
  parsed.iterate({ enter(node) {
    const classes = node.type.prop(tokenClassNodeProp);
    if (classes) { tokens.push([classes, text.slice(node.from, node.to)]); }
  } });
  assert.ok(tokens.some(([classes, value]) => classes === "link" && value === "[A note](Folder/Note.md)"));
  assert.ok(tokens.some(([classes, value]) => classes === "url" && value === "Folder/Note.md"));
  assert.ok(tokens.some(([classes, value]) => classes === "url" && value === "https://example.invalid"));
  assert.ok(tokens.some(([classes, value]) => classes === "formatting-link" && value === "["));
  assert.ok(!tokens.some(([, value]) => value.includes("[not]") || value === "a-link"));
});

test("plugin debounce keeps the first deadline and the latest arguments and receiver", context => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const delayed = debounce(function (...args) { calls.push([this.id, args]); }, 50);
  const first = { id: "first", delayed }, last = { id: "last", delayed };
  assert.equal(first.delayed("old"), delayed);
  context.mock.timers.tick(30);
  last.delayed("new", 0);
  context.mock.timers.tick(20);
  assert.deepEqual(calls, [["last", ["new", 0]]]);
  context.mock.timers.tick(100);
  assert.equal(calls.length, 1);
  assert.equal(delayed.run(), undefined);
  delayed("cancelled");
  assert.equal(delayed.cancel(), delayed);
  context.mock.timers.tick(100);
  assert.equal(calls.length, 1);
});

test("plugin aliases and string arrays preserve native trimming without splitting values or mutating metadata", () => {
  const entries = [" First ", "", "  ", "Two, together", 42, false];
  const frontmatter = { ALIASES: entries };
  assert.deepEqual(parseFrontMatterStringArray(frontmatter, /^aliases$/i), ["First", "", "", "Two, together"]);
  assert.deepEqual(parseFrontMatterAliases(frontmatter), ["First", "Two, together"]);
  assert.deepEqual(entries, [" First ", "", "  ", "Two, together", 42, false]);
  assert.deepEqual(parseFrontMatterAliases({ aliases: " First, Second " }), ["First, Second"]);
  assert.deepEqual(parseFrontMatterAliases({ aliases: [] }), []);
  assert.deepEqual(parseFrontMatterAliases({ aliases: "  " }), []);
  for (const value of [null, undefined, {}, { alias: "singular" }, { aliases: "" }, { aliases: 42 }, Object.create({ aliases: ["inherited"] })]) {
    assert.equal(parseFrontMatterAliases(value), null);
  }
});

test("plugin frontmatter tags retain the observed case-insensitive, trimmed, nonsplitting SDK contract", () => {
  assert.deepEqual(parseFrontMatterTags({ TAGS: [" foo ", "#bar", "", "two words", 42, "nested/tag"] }), ["#foo", "#bar", "#nested/tag"]);
  assert.deepEqual(parseFrontMatterTags({ tags: "foo,bar" }), ["#foo,bar"]);
  assert.deepEqual(parseFrontMatterTags({ tags: "two words" }), []);
  assert.deepEqual(parseFrontMatterTags({ tags: [] }), []);
  for (const value of [null, undefined, {}, { tags: "" }, { tags: 42 }]) { assert.equal(parseFrontMatterTags(value), null); }
  assert.equal(parseFrontMatterTags(Object.create({ tags: "not-own" })), null);
});

test("plugin frontmatter entry lookup preserves own values, exact string keys and first matching regular-expression keys", () => {
  const frontmatter = Object.assign(Object.create({ title: "inherited" }), { Title: ["original"], TITLE: "later", zero: 0, off: false, empty: "", unset: undefined });
  Object.defineProperty(frontmatter, "hidden", { value: "own non-enumerable" });
  Object.defineProperty(frontmatter, "unrelated", { enumerable: true, get() { throw new Error("Unmatched properties must not be read"); } });
  assert.equal(parseFrontMatterEntry(frontmatter, "Title"), frontmatter.Title);
  assert.equal(parseFrontMatterEntry(frontmatter, /^title$/i), frontmatter.Title);
  assert.equal(parseFrontMatterEntry(frontmatter, "title"), null);
  assert.equal(parseFrontMatterEntry(frontmatter, "hidden"), "own non-enumerable");
  assert.equal(parseFrontMatterEntry(frontmatter, /^hidden$/), null);
  for (const key of ["zero", "off", "empty", "unset"]) { assert.equal(parseFrontMatterEntry(frontmatter, key), frontmatter[key]); }
  for (const value of [null, undefined, {}]) { assert.equal(parseFrontMatterEntry(value, "missing"), null); }
});

test("plugin debounce resets deadlines, flushes results and supports reentrant scheduling", context => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const calls = [];
  const delayed = debounce(value => { calls.push(value); if (value === "reenter") { delayed("next"); } return value.length; }, 50, true);
  delayed("old");
  context.mock.timers.tick(30);
  delayed("latest");
  context.mock.timers.tick(49);
  assert.deepEqual(calls, []);
  context.mock.timers.tick(1);
  assert.deepEqual(calls, ["latest"]);
  delayed("reenter");
  assert.equal(delayed.run(), 7);
  context.mock.timers.tick(50);
  assert.deepEqual(calls, ["latest", "reenter", "next"]);
  const failure = new Error("callback failure"), failing = debounce(() => { throw failure; });
  failing();
  assert.throws(() => failing.run(), error => error === failure);
  assert.equal(failing.run(), undefined);
});

test("browser promise timers resolve values and remove listeners on completion and abort", async context => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const controller = new AbortController(), signal = controller.signal;
  const remove = context.mock.method(signal, "removeEventListener");
  const value = { preserved: true }, completed = browserPromiseTimers.setTimeout(20, value, { signal });
  context.mock.timers.tick(20);
  assert.equal(await completed, value);
  assert.equal(remove.mock.callCount(), 1);
  const cancelled = browserPromiseTimers.setTimeout(50, "not returned", { signal });
  const reason = new Error("cancelled by plugin");
  controller.abort(reason);
  await assert.rejects(cancelled, error => error.name === "AbortError" && error.code === "ABORT_ERR" && error.cause === reason);
  assert.equal(remove.mock.callCount(), 2);
  context.mock.timers.tick(100);
  await assert.rejects(browserPromiseTimers.setTimeout(1, undefined, { signal }), error => error.cause === reason);
  await assert.rejects(browserPromiseTimers.setTimeout(1, undefined, { ref: false }), /process-liveness/);
});

test("custom plugin value controls bind option listeners to the live component and retain falsy values", () => {
  class CustomControl extends ValueComponent {
    value = "initial";
    getValue() { return this.value; }
    setValue(value) { this.value = value; return this; }
  }
  const control = new CustomControl(), listeners = {};
  assert.equal(control.then(component => component.registerOptionListener(listeners, "font")), control);
  const callback = listeners.font;
  assert.equal(callback(), "initial");
  assert.equal(callback(""), "");
  assert.equal(control.getValue(), "");
  assert.equal(callback(false), false);
  control.setValue("external update");
  assert.equal(callback(), "external update");
});

test("plugin hotkeys retain exact modifiers, availability priority and cleanup without consuming unavailable commands", () => {
  const enabled = new Set(), dispatched = [];
  const manager = new HotkeyManager(id => { if (!enabled.has(id)) { return false; } dispatched.push(id); return true; });
  const bindings = [{ modifiers: ["Ctrl"], key: "s" }];
  manager.addDefaultHotkeys("first", bindings);
  manager.addDefaultHotkeys("drawing", bindings);
  bindings[0].key = "x";
  function key(shift = false) {
    const event = new Event("keydown", { cancelable: true });
    Object.assign(event, { key: "s", code: "KeyS", ctrlKey: true, metaKey: false, altKey: false, shiftKey: shift, isComposing: false });
    return event;
  }
  let event = key();
  assert.equal(manager.handle(event), false);
  assert.equal(event.defaultPrevented, false);
  enabled.add("first");
  assert.equal(manager.handle(key()), true);
  enabled.add("drawing");
  assert.equal(manager.handle(key(true)), false);
  event = key();
  assert.equal(manager.handle(event), true);
  assert.equal(event.defaultPrevented, true);
  assert.throws(() => manager.addDefaultHotkeys("drawing", [{ modifiers: ["Unsupported"], key: "s" }]), /supported modifiers/);
  assert.equal(manager.handle(key()), true, "A rejected replacement must retain the existing binding.");
  manager.removeDefaultHotkeys("drawing");
  assert.equal(manager.handle(key()), true);
  assert.deepEqual(dispatched, ["first", "drawing", "drawing", "first"]);
  manager.removeDefaultHotkeys("first");
  assert.equal(manager.handle(key()), false);
});

test("root-scope overrides retain native ordering, browser default behavior and owned removal", () => {
  const scope = new Scope(), keymap = new Keymap(scope), calls = [];
  scope.register(null, null, () => { calls.push("application"); return false; });
  const override = scope.register(["Ctrl"], "f", () => { calls.push("drawing"); return true; });
  scope.keys.unshift(scope.keys.pop());
  function key() {
    const event = new Event("keydown", { cancelable: true });
    Object.assign(event, { key: "f", code: "KeyF", ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, isComposing: false });
    return event;
  }
  const event = key();
  assert.equal(keymap.handle(event), true);
  assert.equal(event.defaultPrevented, false, "The plugin may deliberately delegate to the native canvas/browser without running application shortcuts.");
  assert.deepEqual(calls, ["drawing"]);
  scope.unregister(override);
  scope.unregister(override);
  const fallback = key();
  assert.equal(keymap.handle(fallback), true);
  assert.equal(fallback.defaultPrevented, true);
  assert.deepEqual(calls, ["drawing", "application"]);
});

test("keymap scopes inherit explicitly and remove inactive scopes without disturbing the active scope", () => {
  const root = new Scope(), keymap = new Keymap(root), calls = [];
  const first = new Scope(root), second = new Scope(root);
  root.register([], "x", () => { calls.push("root"); return false; });
  first.register([], "x", () => { calls.push("first"); return false; });
  second.register([], "y", () => { calls.push("second"); return false; });
  function key(value) {
    const event = new Event("keydown", { cancelable: true });
    Object.assign(event, { key: value, code: "Key" + value.toUpperCase(), ctrlKey: false, metaKey: false, altKey: false, shiftKey: false });
    return event;
  }
  keymap.pushScope(first);
  keymap.pushScope(first);
  keymap.pushScope(second);
  keymap.popScope(first);
  keymap.popScope(root);
  keymap.handle(key("y"));
  keymap.handle(key("x"));
  keymap.popScope(second);
  keymap.handle(key("x"));
  assert.deepEqual(calls, ["second", "root", "root"]);
  const isolated = new Scope();
  isolated.register([], "x", () => {});
  keymap.pushScope(isolated);
  assert.equal(keymap.handle(key("x")), false);
  assert.deepEqual(calls, ["second", "root", "root"], "A specific undefined-returning handler must not fall through to a parent or application binding.");
});

test("plugin CLI dispatch validates flags, awaits real callbacks and cleans up by callback identity", async () => {
  const app = { changingVault: false }, cli = new Cli(app), received = [];
  const flags = { file: { description: "Output path", value: "<path>", required: true }, open: { description: "Open output" } };
  const handler = async parameters => { await Promise.resolve(); received.push(parameters); return parameters.file; };
  cli.registerHandler("probe:create", "Create a note", flags, handler);
  flags.file.required = false;
  cli.listHandlers()[0].flags.file.required = false;
  await assert.rejects(cli.dispatch("probe:create"), /parameter is required: file/);
  await assert.rejects(cli.dispatch("probe:create", { file: "Note.md", toString: "true" }), /Unknown CLI parameter: toString/);
  await assert.rejects(cli.dispatch("probe:create", { file: "Note.md", open: "invalid" }), /boolean parameter/);
  assert.equal(await cli.dispatch("probe:create", { file: "Note.md", open: "false" }), "Note.md");
  assert.deepEqual(received, [{ file: "Note.md", open: "false" }]);
  assert.throws(() => cli.registerHandler("probe:create", "Duplicate", null, handler), /Duplicate CLI/);
  cli.unregisterHandler("probe:create", () => "");
  assert.equal(await cli.dispatch("probe:create", { file: "Next.md" }), "Next.md");
  app.changingVault = true;
  await assert.rejects(cli.dispatch("probe:create", { file: "No.md" }), /vault change/);
  app.changingVault = false;
  cli.unregisterHandler("probe:create", handler);
  await assert.rejects(cli.dispatch("probe:create", { file: "No.md" }), /unavailable/);
});

test("plugin CLI failures reject instead of becoming success-shaped results", async () => {
  const cli = new Cli({ changingVault: false });
  cli.registerHandler("probe:reject", "Reject", null, async () => { throw new Error("Actual handler rejection"); });
  cli.registerHandler("probe:invalid", "Invalid result", null, () => ({ not: "text" }));
  await assert.rejects(cli.dispatch("probe:reject"), /Actual handler rejection/);
  await assert.rejects(cli.dispatch("probe:invalid"), /did not return text/);
  await assert.rejects(cli.dispatch("probe:reject", { invalid: true }), /record of string values/);
});

test("plugin fuzzy suggestions prefer contiguous matches and retain exact source ranges", () => {
  const search = prepareFuzzySearch("ab");
  assert.deepEqual(search("aab").matches, [[1, 3]]);
  assert.deepEqual(search("a_b").matches, [[0, 1], [2, 3]]);
  assert.ok(search("ab").score > search("a_b").score);
  assert.equal(search("another"), null);
  assert.deepEqual(prepareFuzzySearch("")("any item"), { score: 0, matches: [] });
});

test("plugin fuzzy suggestion ranges remain original UTF-16 offsets after Unicode case folding", () => {
  const text = "\u0130nbox \u{1f680}";
  const result = prepareFuzzySearch("i\u{1f680}")(text);
  assert.deepEqual(result.matches, [[0, 1], [6, 8]]);
  assert.deepEqual(result.matches.map(([from, to]) => text.slice(from, to)), ["\u0130", "\u{1f680}"]);
  assert.deepEqual(prepareFuzzySearch("i\u0307")("\u0130").matches, [[0, 1]]);
});

test("plugin frontmatter boundaries preserve exact CRLF contents and reject missing/unterminated headers", () => {
  const content = "---\r\nname: [invalid YAML\r\n---\r\n\r\nBody\r\n";
  const info = getFrontMatterInfo(content);
  assert.equal(info.exists, true);
  assert.equal(info.frontmatter, "name: [invalid YAML\r\n");
  assert.equal(content.slice(info.from, info.to), info.frontmatter);
  assert.equal(content.slice(info.contentStart), "\r\nBody\r\n");
  for (const absent of ["Body\n---\n", "---\nname: value\n", "\ufeff---\nname: value\n---\n"]) {
    assert.deepEqual(getFrontMatterInfo(absent), { exists: false, frontmatter: "", from: 0, to: 0, contentStart: 0 });
  }
});

test("Live Preview keeps genuine GFM formatting when a plugin installs another stream language", () => {
  const content = "# Heading\n\n**Visible strong**\n\nEnd";
  const stream = StreamLanguage.define({ token(input) { input.skipToEnd(); return null; } });
  const state = EditorState.create({
    doc: content, selection: { anchor: content.length },
    extensions: [markdownEditor({ base: markdownLanguage }), Prec.high(stream)],
  });
  assert.equal(stream.isActiveAt(state, 0), true);
  const ranges = [];
  livePreviewDecorations(state, { path: "Fixture.md", root: "fixture", leaf: null, isCurrent: () => false }).between(0, state.doc.length, (from, to, decoration) => {
    ranges.push({ text: state.doc.sliceString(from, to), ...decoration.spec });
  });
  assert.ok(ranges.some(range => range.class === "cm-live-strong" && range.text === "Visible strong"));
  assert.ok(ranges.some(range => range.class === "cm-live-heading cm-live-heading-1"));
});

function previewRanges(content, anchor = content.length) {
  const state = EditorState.create({ doc: content, selection: { anchor }, extensions: [markdownEditor({ base: markdownLanguage })] });
  const ranges = [];
  livePreviewDecorations(state, { path: "Fixture.md", root: "fixture", leaf: null, isCurrent: () => false }).between(0, state.doc.length, (from, to, decoration) => {
    ranges.push({ from, to, text: state.doc.sliceString(from, to), ...decoration.spec });
  });
  return ranges;
}

test("editor tags retain the native split hash/name chips without replacing editable source", () => {
  const text = "---\ntags: [property]\n---\n\nPlain #project/nested #under_score #\u65e5\u672c\u8a9e #123abc #trailing/ #double//slash.\n\n\\#escaped `#code` (#bracket) **#bold** [#label](https://example.invalid/#fragment) foo#word #123\n\n```\n#fenced\n```\n";
  const stream = StreamLanguage.define({ token(input) { input.skipToEnd(); return "comment"; } });
  for (const extensions of [[markdownSupport], [markdownSupport, Prec.high(stream)]]) {
    const state = EditorState.create({ doc: text, extensions });
    const names = [], hashes = [];
    markdownTagDecorations(state).between(0, state.doc.length, (from, to, decoration) => {
      assert.equal(decoration.spec.widget, undefined);
      assert.equal(decoration.spec.attributes.spellcheck, "false");
      assert.equal(state.sliceDoc(from, to), decoration.spec.class.includes("cm-hashtag-begin") ? "#" : decoration.spec.attributes["data-markdown-tag"].slice(1));
      (decoration.spec.class.includes("cm-hashtag-begin") ? hashes : names).push(state.sliceDoc(from, to));
    });
    assert.deepEqual(names, ["project/nested", "under_score", "\u65e5\u672c\u8a9e", "123abc", "trailing/", "double//slash"]);
    assert.equal(hashes.length, names.length);
    assert.equal(state.sliceDoc(), text);
  }
});

test("native parenthesized tag boundaries agree with Reading while external link labels remain indexed", () => {
  const text = "Plain #project (#bracket) ( #spaced) [#label](https://example.invalid) **#bold** #日本語 `#code` \\#escaped";
  assert.deepEqual(parseMarkdown(text).tags.map(entry => entry.tag), ["#project", "#spaced", "#label", "#bold", "#日本語"]);
});

test("Live Preview properties hide valid BOM/CRLF frontmatter without changing bytes or hiding invalid YAML", () => {
  for (const prefix of ["", "\ufeff"]) for (const ending of ["\n", "\r\n"]) {
    const text = prefix + ["---", "tags: [project]", "status: review", "---", "# Body", "", "**visible**"].join(ending);
    const state = EditorState.create({ doc: text, selection: { anchor: text.replace(/\r\n/g, "\n").length }, extensions: [markdownSupport] });
    const context = enabled => ({ path: "Fixture.md", root: "fixture", leaf: { app: { configuration: { get: () => undefined }, core: { isEnabled: () => enabled } } }, isCurrent: () => true });
    const capture = enabled => { const ranges = []; livePreviewDecorations(state, context(enabled)).between(0, state.doc.length, (from, to, value) => ranges.push({ from, to, ...value.spec })); return ranges; };
    const hidden = capture(true).find(range => range.block && !range.widget);
    assert.equal(hidden.from, 0);
    assert.match(state.doc.sliceString(hidden.from, hidden.to), /status: review\n---$/);
    assert.ok(capture(true).some(range => range.class === "cm-live-strong"));
    assert.equal(capture(false).some(range => range.block && !range.widget), false);
    assert.equal(state.doc.toString(), text.replace(/\r\n/g, "\n"));
  }
  assert.equal(previewRanges("---\ntags: [invalid\n---\nBody").some(range => range.block && !range.widget), false);
});

test("live preview formats mixed inline syntax and wiki aliases, revealing only the selected source markers", () => {
  const text = "# Heading\n\n**Strong** with `code`, *emphasis*, ~~removed~~, ==highlight== and [[Target|Alias]].\n\nEnd";
  const passive = previewRanges(text);
  for (const [className, content] of [["cm-live-strong", "Strong"], ["cm-live-inline-code", "code"], ["cm-live-emphasis", "emphasis"], ["cm-live-strike", "removed"], ["cm-live-highlight", "highlight"]]) {
    assert.ok(passive.some(range => range.class === className && range.text === content), className + " renders its real content");
  }
  assert.ok(passive.some(range => range.attributes?.["data-live-link"] === "Target" && range.text === "Alias"));
  const hiddenStrong = range => !range.class && !range.widget && range.text === "**";
  assert.equal(passive.filter(hiddenStrong).length, 2);
  const active = previewRanges(text, text.indexOf("Strong") + 2);
  assert.equal(active.filter(hiddenStrong).length, 0);
  assert.ok(active.some(range => !range.class && !range.widget && range.text === "[[Target|"));
  assert.ok(active.some(range => range.class === "cm-live-strong" && range.text === "Strong"));
});

test("live preview leaves frontmatter, fenced code, comments and escaped highlights literal while keeping surrounding formatting", () => {
  const text = "---\ntitle: '**YAML**'\n---\n\nReal **bold** beside `**inline literal**`.\n\n```md\n**fenced literal**\n[[Not a link]]\n```\n\n<!-- **comment literal** -->\n\\==escaped== and ==visible==\n\nEnd";
  const ranges = previewRanges(text);
  assert.deepEqual(ranges.filter(range => range.class === "cm-live-strong").map(range => range.text), ["bold"]);
  assert.deepEqual(ranges.filter(range => range.class === "cm-live-highlight").map(range => range.text), ["visible"]);
  assert.equal(ranges.some(range => range.attributes?.["data-live-link"]), false);
  const frontmatterEnd = text.indexOf("---", 4) + 3;
  assert.equal(ranges.some(range => range.from < frontmatterEnd), false);
  const literal = text.indexOf("**fenced literal**");
  assert.equal(ranges.some(range => range.from >= literal && range.to <= literal + 18 && range.to > range.from), false);
});

test("live preview callouts replace complete passive quote owners and delegate all nested Markdown unchanged", () => {
  for (const type of ["note", "WARNING", "custom_kind-2"]) {
    const quote = `> [!${type}]+ **Rich title**\n> Body *emphasis* and [[Target|Alias]].\n>\n> > [!tip]- Nested title\n> > ![[Pixel.png]] and $x$.\n>\n> <img src=evil onerror=evil()>`;
    const text = "Before\n\n" + quote + "\n\nAfter";
    const ranges = previewRanges(text);
    const callouts = ranges.filter(range => range.widget?.source === quote);
    assert.equal(callouts.length, 1, type + " uses one complete rich quote widget");
    assert.equal(callouts[0].block, true);
    assert.equal(callouts[0].from, text.indexOf(quote));
    assert.equal(callouts[0].to, text.indexOf(quote) + quote.length);
    assert.equal(ranges.some(range => range !== callouts[0] && range.from >= callouts[0].from && range.to <= callouts[0].to), false,
      "nested links, images, math and quote markers belong to the one ReadingView render");
  }
});

test("live preview nested callouts retain the complete outer quote instead of reconstructing partial quote prefixes", () => {
  const quote = "> An ordinary outer quote.\n>\n> > [!note] Nested\n> > **Body**";
  const ranges = previewRanges(quote + "\n\nAfter");
  assert.deepEqual(ranges.filter(range => range.widget?.source).map(range => range.widget.source), [quote]);
});

test("live preview callout editing intersects the whole owner including either edge and every selection range", () => {
  const quote = "> [!note] Title\n> Body\n>\n> > [!warning] Nested\n> > Content";
  const text = "Before\n\n" + quote + "\n\nAfter", from = text.indexOf(quote), to = from + quote.length;
  for (const anchor of [from, from + 3, text.indexOf("Body"), text.indexOf("Content"), to]) {
    assert.equal(previewRanges(text, anchor).some(range => range.widget?.source === quote), false, "caret " + anchor + " reveals the full owning quote");
  }
  for (const ranges of [[EditorSelection.cursor(0), EditorSelection.cursor(text.indexOf("Body"))], [EditorSelection.range(from - 1, to + 1)]]) {
    const state = EditorState.create({ doc: text, selection: EditorSelection.create(ranges), extensions: [markdownSupport, EditorState.allowMultipleSelections.of(true)] });
    const widgets = [];
    livePreviewDecorations(state, { path: "Fixture.md", root: "fixture", leaf: null, isCurrent: () => false }).between(0, state.doc.length, (_from, _to, value) => { if (value.spec.widget) widgets.push(value.spec.widget); });
    assert.equal(widgets.some(widget => widget.source === quote), false);
    assert.equal(state.sliceDoc(), text);
  }
});

test("live preview callout detection requires a genuine quote header and keeps literal or malformed lookalikes as source", () => {
  for (const quote of ["> ordinary quote\n> [!note] Later text", "> [!] Invalid", "> [!note]no-boundary", "> \\[!note] Escaped", "    > [!note] Code", "```md\n> [!note] Literal\n```", "<!--\n> [!note] Comment\n-->"]) {
    const ranges = previewRanges(quote + "\n\nAfter");
    assert.equal(ranges.some(range => range.widget?.source?.includes("[!")), false, quote);
  }
});

test("live preview callout detection shares metadata, spaced-type and numeric marker grammar with Reading", () => {
  for (const marker of ["[!Custom Type| exact | metadata ]-", "[!123]+", "[!7-β]", "[!  Long Type  |]"]) {
    const quote = "> " + marker + " **Title**\n> Body with [[Target|Alias]] and `code`.\n> - [ ] Task";
    const text = "Before\n\n" + quote + "\n\nAfter", ranges = previewRanges(text);
    const callouts = ranges.filter(range => range.widget?.source);
    assert.equal(callouts.length, 1, marker); assert.equal(callouts[0].widget.source, quote); assert.equal(callouts[0].text, quote);
    assert.equal(previewRanges(text, text.indexOf("Body")).some(range => range.widget?.source === quote), false);
  }
});

test("live preview actual task items omit only their own redundant list marker while ordinary nested bullets remain", () => {
  const text = "- [ ] Task\n- Ordinary\n  + [x] Nested task\n  * Nested ordinary\n\n1. [X] Ordered task\n\nAfter";
  const ranges = previewRanges(text);
  assert.deepEqual(ranges.filter(range => typeof range.widget?.checked === "boolean").map(range => [range.text, range.widget.checked]), [["[ ]", false], ["[x]", true], ["[X]", true]]);
  assert.deepEqual(ranges.filter(range => range.widget && /^[*+-]$/.test(range.text)).map(range => range.from), [text.indexOf("- Ordinary"), text.indexOf("* Nested ordinary")]);
  for (const marker of ["- ", "+ ", "1. "]) {
    const from = marker === "- " ? 0 : text.indexOf(marker);
    assert.ok(ranges.some(range => range.from === from && range.text === marker && !range.widget && !range.class), marker + " is hidden only for its own actual TaskMarker");
  }
  const selected = previewRanges(text, text.indexOf("[ ]") + 1);
  assert.equal(selected.some(range => range.from === text.indexOf("[ ]") && range.widget), false, "editing a task marker still reveals its literal syntax");
});

test("live preview invalid task-like text and non-task ordered items retain their actual list syntax", () => {
  const text = "- [y] Invalid\n- [ ]Missing separator\n- Ordinary [ ] text\n\n2. Ordered ordinary\n\nAfter";
  const ranges = previewRanges(text);
  assert.equal(ranges.some(range => typeof range.widget?.checked === "boolean"), false);
  assert.deepEqual(ranges.filter(range => range.widget && range.text === "-").map(range => range.from), [0, text.indexOf("- [ ]Missing"), text.indexOf("- Ordinary")]);
  assert.equal(ranges.some(range => range.from === text.indexOf("2. ") && !range.class), false);
});

test("live preview task prefix suppression never hides an interior whitespace caret or another selected range", () => {
  for (const text of ["-   [ ] Task\n\nAfter", "+\t [x] Task\n\nAfter", "12.   [X] Task\n\nAfter"]) {
    const task = text.indexOf("["), prefix = text.slice(0, task), interior = prefix.search(/\s/) + 1;
    assert.ok(interior < task, text);
    const hidden = ranges => ranges.some(range => range.from < task && range.to === task && !range.class && !range.widget);
    assert.equal(hidden(previewRanges(text, interior)), false, "the whitespace caret must remain in real source: " + JSON.stringify(prefix));
    for (const selection of [EditorSelection.create([EditorSelection.cursor(interior), EditorSelection.cursor(text.length)]), EditorSelection.single(interior, task - 1)]) {
      const state = EditorState.create({ doc: text, selection, extensions: [markdownSupport, EditorState.allowMultipleSelections.of(true)] }), ranges = [];
      livePreviewDecorations(state, { leaf: null, path: "Fixture.md", root: "fixture", isCurrent: () => false }).between(0, state.doc.length, (from, to, value) => ranges.push({ from, to, ...value.spec }));
      assert.equal(hidden(ranges), false, "secondary and spanning selections retain the whole affected source prefix");
      assert.equal(state.sliceDoc(), text);
    }
  }
});

// Original DOM identities are modelled only for the interaction bridge. The
// separate renderer test below calls the real ReadingView/Marked pipeline.
const livePreviewDomOwners = new WeakSet();
function livePreviewDom(t) {
  if (!livePreviewDomOwners.has(t)) {
    livePreviewDomOwners.add(t);
    const previous = new Map(["document", "Element", "MutationObserver", "livePreviewReadingFixture", "CSS", "getComputedStyle", "calloutStyleTestIcon"].map(key => [key, globalThis[key]]));
    t.after(() => { for (const [key, value] of previous) if (value === undefined) delete globalThis[key]; else globalThis[key] = value; });
  }
  const observers = [];
  class Observer {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe(root, options) { this.root = root; this.options = options; } disconnect() { this.disconnected = true; }
    flush() { if (!this.disconnected) this.callback([]); }
  }
  const timerWindow = () => {
    const timers = new Map(), cancelled = []; let serial = 0;
    const flushTimers = () => { for (let count = 0; timers.size && count < 1024; count++) { const [id, callback] = timers.entries().next().value; timers.delete(id); callback(); } assert.equal(timers.size, 0); };
    const view = { MutationObserver: Observer, setTimeout(callback) { const id = ++serial; timers.set(id, callback); return id; }, clearTimeout(id) { cancelled.push(id); timers.delete(id); }, flushTestTimers: flushTimers };
    return { view, timers, cancelled, flushTimers };
  };
  const clock = timerWindow(), { timers, flushTimers } = clock;
  const document = { defaultView: clock.view, getElementById: () => null };
  const all = node => [node, ...node.children.flatMap(all)];
  const dataKey = raw => raw.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
  const matches = (node, selector) => {
    const tag = /^[a-z][a-z0-9-]*/i.exec(selector)?.[0];
    if (tag && node.tagName !== tag.toUpperCase()) return false;
    for (const match of selector.matchAll(/\.([\w-]+)/g)) if (!node.classList.contains(match[1])) return false;
    for (const match of selector.matchAll(/\[data-([\w-]+)\]/g)) if (!Object.hasOwn(node.dataset, dataKey(match[1]))) return false;
    if (selector.includes("[contenteditable=true]") && node.getAttribute("contenteditable") !== "true") return false;
    return true;
  };
  class Node {
    constructor(tag) {
      this.nodeType = 1; this.tagName = tag.toUpperCase(); this.ownerDocument = document; this.children = []; this.parentElement = null;
      this.dataset = {}; this.attributes = new Map(); this.listeners = new Map(); this.className = "";
      this.style = { getPropertyValue(name) { return typeof this[name] === "string" ? this[name] : ""; }, getPropertyPriority() { return ""; }, setProperty(name, value) { this[name] = value; }, removeProperty(name) { delete this[name]; } }; this.inert = false;
      this.type = ""; this.checked = false; this.disabled = false; this.indeterminate = false; this.hidden = false; this.open = true;
      this.classList = {
        contains: name => this.className.split(/\s+/).includes(name),
        add: (...names) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...names])].join(" "); },
        remove: (...names) => { this.className = this.className.split(/\s+/).filter(value => !names.includes(value)).join(" "); },
        toggle: (name, force) => { const on = force ?? !this.className.split(/\s+/).includes(name); this.className = [...this.className.split(/\s+/).filter(value => value && value !== name), ...(on ? [name] : [])].join(" "); return on; },
      };
    }
    get isConnected() { return this.root || Boolean(this.parentElement?.isConnected); }
    get childElementCount() { return this.children.length; }
    get firstElementChild() { return this.children[0] ?? null; }
    get lastElementChild() { return this.children.at(-1) ?? null; }
    get textContent() { return (this.text ?? "") + this.children.map(node => node.textContent).join(""); }
    set textContent(text) { this.text = String(text); this.replaceChildren(); }
    append(...nodes) { for (const node of nodes) { node.remove(); node.parentElement = this; this.children.push(node); } }
    prepend(...nodes) { for (const node of [...nodes].reverse()) { node.remove(); node.parentElement = this; this.children.unshift(node); } }
    appendChild(node) { this.append(node); return node; }
    replaceChildren(...nodes) { for (const node of this.children) node.parentElement = null; this.children = []; this.append(...nodes); }
    remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(node => node !== this); this.parentElement = null; }
    contains(node) { return node === this || this.children.some(child => child.contains(node)); }
    setAttribute(name, value) { this.attributes.set(name, String(value)); if (name.startsWith("data-")) this.dataset[dataKey(name.slice(5))] = String(value); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    hasAttribute(name) { return this.attributes.has(name); }
    toggleAttribute(name, force) { if (force ?? !this.hasAttribute(name)) { this.setAttribute(name, ""); return true; } this.removeAttribute(name); return false; }
    removeAttribute(name) { this.attributes.delete(name); if (name.startsWith("data-")) delete this.dataset[dataKey(name.slice(5))]; }
    matches(selector) { return selector.split(",").some(part => matches(this, part.trim())); }
    closest(selector) { for (let node = this; node; node = node.parentElement) if (selector.split(",").some(part => matches(node, part.trim()))) return node; return null; }
    querySelectorAll(selector) {
      return all(this).slice(1).filter(node => selector.split(",").some(group => {
        const parts = group.trim().split(/\s*>\s*/); let current = node;
        for (let index = parts.length - 1; index >= 0; index--) {
          if (!current || (parts[index] === ":scope" ? current !== this : !matches(current, parts[index]))) return false;
          current = current.parentElement;
        }
        return true;
      }));
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    addEventListener(type, listener, options) {
      const values = this.listeners.get(type) ?? new Set(); values.add(listener); this.listeners.set(type, values);
      options?.signal?.addEventListener("abort", () => values.delete(listener), { once: true });
    }
    removeEventListener(type, listener) { this.listeners.get(type)?.delete(listener); }
    focus() { this.ownerDocument.activeElement = this; }
    emit(type, extra = {}) {
      const event = { type, target: this, button: 0, isTrusted: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
      for (const listener of [...this.listeners.get(type) ?? []]) listener(event);
      if (type === "click" && extra.flush !== false) this.ownerDocument.defaultView.flushTestTimers();
      return event;
    }
    checkVisibility() { for (let node = this; node; node = node.parentElement) if (node.hidden || node.style.display === "none" || node.tagName === "DETAILS" && !node.open && !node.firstElementChild?.contains(this)) return false; return this.isConnected; }
    getClientRects() { return this.checkVisibility() ? [{}] : []; }
    getBoundingClientRect() { return { top: 0, left: 0, bottom: 20, height: 20, width: 20 }; }
    get outerHTML() {
      const escape = value => String(value).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
      return "<" + this.tagName.toLowerCase() + [...this.attributes].map(([name, value]) => " " + name + '="' + escape(value) + '"').join("") + (this.className ? ' class="' + escape(this.className) + '"' : "") + ">" + escape(this.text ?? "") + this.children.map(node => node.outerHTML).join("") + "</" + this.tagName.toLowerCase() + ">";
    }
  }
  document.defaultView.Element = Node;
  document.createElement = tag => new Node(tag);
  document.createElementNS = (namespace, tag) => { const node = new Node(tag); node.namespaceURI = namespace; return node; };
  document.createTreeWalker = root => { const nodes = all(root).slice(1); let index = 0; return { nextNode: () => nodes[index++] ?? null }; };
  const createDocument = () => {
    const clock = timerWindow(), adopted = { ...document, activeElement: null, defaultView: clock.view };
    class AdoptedElement extends Node { constructor(tag) { super(tag); this.ownerDocument = adopted; } }
    adopted.defaultView.Element = AdoptedElement; adopted.createElement = tag => new AdoptedElement(tag);
    return { document: adopted, ...clock, adopt(root) { for (const node of all(root)) node.ownerDocument = adopted; } };
  };
  globalThis.document = document; globalThis.Element = Node; globalThis.MutationObserver = Observer;
  return { document, Node, all, observers, timers, flushTimers, createDocument, cancelledTimers: clock.cancelled };
}

let livePreviewControls;
async function livePreviewControlApi() {
  if (livePreviewControls) return livePreviewControls;
  const directory = await mkdtemp(join(linksRuntime, "live-preview-controls-"));
  try {
    const outfile = join(directory, "controls.mjs");
    await build({ entryPoints: [fileURLToPath(new URL("../client/live-preview.ts", import.meta.url))], outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub, {
      name: "live-preview-original-dom", setup(build) {
        build.onResolve({ filter: /^\.\/reading$/ }, () => ({ path: "reading", namespace: "live-preview-original-dom" }));
        build.onLoad({ filter: /.*/, namespace: "live-preview-original-dom" }, () => ({ contents: 'export class ReadingView { constructor(leaf,content,keep){this.content=content;this.record={leaf,keep,clears:0,reading:this};} render(source,path){const key=JSON.stringify([source,path]);if(this.key===key&&!this.refresh)return;this.key=key;this.refresh=false;this.content.replaceChildren();this.record.source=source;this.record.path=path;this.record.scope=this.embedScope;this.record.shared=this.shareEmbedBudget;this.frame=globalThis.livePreviewReadingFixture(source,this.content,this.record);} whenReady(){return Promise.resolve();} clear(){this.key=null;this.record.clears++;this.content.replaceChildren();return Promise.resolve();} } export function openMarkdownLink(){} export function openTagSearch(){}' }));
      },
    }] });
    livePreviewControls = await import(pathToFileURL(outfile).href);
    return livePreviewControls;
  } finally { await rm(directory, { recursive: true }); }
}

let calloutStyleControls;
async function calloutStyleApi() {
  if (calloutStyleControls) return calloutStyleControls;
  const directory = await mkdtemp(join(linksRuntime, "callout-style-controls-"));
  try {
    const outfile = join(directory, "styles.mjs");
    await build({ entryPoints: [fileURLToPath(new URL("../client/callout-styles.ts", import.meta.url))], outfile, bundle: true, platform: "node", format: "esm", logLevel: "silent", plugins: [{
      name: "callout-style-icons", setup(build) {
        build.onResolve({ filter: /^\.\/icons$/ }, () => ({ path: "icons", namespace: "callout-style-icons" }));
        build.onLoad({ filter: /.*/, namespace: "callout-style-icons" }, () => ({ contents: "export const getIcon=name=>globalThis.calloutStyleTestIcon(name);" }));
      },
    }] });
    calloutStyleControls = await import(pathToFileURL(outfile).href);
    return calloutStyleControls;
  } finally { await rm(directory, { recursive: true }); }
}

function calloutStyleFixture(t) {
  const dom = livePreviewDom(t), root = dom.document.createElement("div"), requested = [];
  root.root = true;
  globalThis.CSS = { supports: (_property, value) => /^(?:#[\da-f]+|rgb\(|red$)/i.test(value) };
  globalThis.getComputedStyle = node => ({ getPropertyValue: name => node.properties?.[name] ?? "" });
  globalThis.calloutStyleTestIcon = name => { requested.push(name); const svg = dom.document.createElement("svg"); svg.dataset.icon = name; return svg; };
  const make = (type, owned = true) => {
    const callout = dom.document.createElement("div"), title = dom.document.createElement("div"), glyph = dom.document.createElement("span");
    callout.className = "callout"; callout.dataset.callout = type; callout.properties = { "--callout-color": "8, 109, 221", "--callout-icon": "" };
    title.className = "callout-title"; glyph.className = "callout-icon";
    if (owned) glyph.dataset.slopsidianCalloutIcon = "edit";
    title.append(glyph); callout.append(title); root.append(callout);
    return { callout, title, glyph };
  };
  return { ...dom, root, requested, make };
}

test("callout type defaults use canonical Lucide names and unknown types retain the note pencil", async () => {
  const { defaultCalloutIcon } = await calloutStyleApi();
  for (const [types, expected] of [
    [["note", "custom_kind-2", "constructor", "__proto__", "", undefined], "lucide-pencil"],
    [["abstract", "summary", "tldr"], "lucide-clipboard-list"], [["info"], "lucide-info"], [["todo"], "lucide-circle-check"],
    [["important", "tip", "hint", "TIP"], "lucide-flame"], [["success", "check", "done"], "lucide-check"],
    [["question", "help", "faq"], "lucide-circle-help"], [["warning", "caution", "attention"], "lucide-triangle-alert"],
    [["failure", "fail", "missing"], "lucide-x"], [["danger", "error"], "lucide-zap"], [["bug"], "lucide-bug"],
    [["example"], "lucide-list"], [["quote", "cite"], "quote-glyph"],
  ]) for (const type of types) assert.equal(defaultCalloutIcon(type), expected, String(type));
});

test("callout styles use detached type defaults then resolve attached custom CSS without taking over plugin glyphs", async t => {
  const f = calloutStyleFixture(t), { observeCalloutStyles } = await calloutStyleApi();
  const tip = f.make("tip"), warning = f.make("warning"), unknown = f.make("custom_kind"), custom = f.make("tip"), plugin = f.make("warning", false);
  custom.callout.properties["--callout-icon"] = '"my-plugin-icon"';
  const cleanup = observeCalloutStyles(f.root); t.after(cleanup);
  assert.deepEqual([tip, warning, unknown, custom].map(item => item.glyph.dataset.slopsidianCalloutIcon), ["lucide-flame", "lucide-triangle-alert", "lucide-pencil", "my-plugin-icon"]);
  assert.equal(plugin.glyph.children.length, 0); assert.equal(plugin.title.firstElementChild, plugin.glyph);
  tip.callout.properties["--callout-icon"] = "lucide-star";
  await Promise.resolve();
  assert.equal(tip.glyph.dataset.slopsidianCalloutIcon, "lucide-star", "same-turn attachment CSS is read without an ancestor observer");
  tip.callout.properties["--callout-icon"] = ""; tip.callout.dataset.callout = "warning";
  f.observers[0].flush(); assert.equal(tip.glyph.dataset.slopsidianCalloutIcon, "lucide-triangle-alert");
  assert.equal(tip.callout.properties["--callout-color"], "8, 109, 221");
  assert.equal(f.observers[0].root, f.root); assert.deepEqual(f.observers[0].options.attributeFilter, ["class", "style", "data-callout"]);
});

test("disposed callout styles leave queued attachment and stale observer work inert", async t => {
  const f = calloutStyleFixture(t), { observeCalloutStyles } = await calloutStyleApi(), tip = f.make("tip");
  const cleanup = observeCalloutStyles(f.root), glyph = tip.glyph.firstElementChild, calls = f.requested.length;
  tip.callout.properties["--callout-icon"] = "lucide-star"; cleanup(); cleanup();
  await Promise.resolve(); f.observers[0].callback([]);
  assert.equal(tip.glyph.firstElementChild, glyph); assert.equal(tip.glyph.dataset.slopsidianCalloutIcon, "lucide-flame");
  assert.equal(f.requested.length, calls); assert.equal(f.observers[0].disconnected, true);
});

test("callout styles reflect original fold state without adopting replaced chrome or bodies", async t => {
  const f = calloutStyleFixture(t), { observeCalloutStyles } = await calloutStyleApi(), tip = f.make("tip");
  tip.callout.classList.add("is-collapsible", "is-collapsed");
  const body = f.document.createElement("div"), fold = f.document.createElement("div");
  body.className = "callout-content"; fold.className = "callout-fold"; fold.dataset.slopsidianCalloutFold = "";
  tip.title.append(fold); tip.callout.append(body);
  const cleanup = observeCalloutStyles(f.root); t.after(cleanup);
  assert.equal(tip.callout.classList.contains("is-collapsed"), true); assert.equal(fold.classList.contains("is-collapsed"), true);
  tip.callout.classList.remove("is-collapsed"); f.observers[0].flush();
  assert.equal(tip.callout.classList.contains("is-collapsed"), false); assert.equal(fold.classList.contains("is-collapsed"), false);
  const replacement = f.document.createElement("span"); replacement.dataset.slopsidianCalloutIcon = "plugin";
  tip.glyph.remove(); tip.title.prepend(replacement); tip.callout.properties["--callout-icon"] = "lucide-star";
  const calls = f.requested.length; f.observers[0].flush();
  assert.equal(replacement.children.length, 0); assert.equal(replacement.dataset.slopsidianCalloutIcon, "plugin"); assert.equal(f.requested.length, calls);
  const plugin = f.make("warning"); f.observers[0].flush();
  assert.equal(plugin.glyph.children.length, 0, "new postprocessor chrome never acquires a captured glyph lifecycle");
  body.remove(); tip.callout.append(f.document.createElement("div")); tip.callout.classList.add("is-collapsed"); f.observers[0].flush();
  assert.equal(tip.callout.classList.contains("is-collapsed"), true); assert.equal(fold.classList.contains("is-collapsed"), false);
  assert.notEqual(tip.callout.children[1], body);
});

test("callout styles use their owning document realm and preserve plugin color properties", async t => {
  const f = calloutStyleFixture(t), { observeCalloutStyles } = await calloutStyleApi(), tip = f.make("tip");
  tip.callout.properties["--callout-color"] = "oklch(70% 0.2 140)";
  f.document.defaultView.getComputedStyle = node => ({ getPropertyValue: name => node.properties?.[name] ?? "" });
  f.document.defaultView.CSS = { supports: (property, value) => property === "color" && value.startsWith("oklch(") };
  globalThis.getComputedStyle = () => { throw Error("wrong document realm"); };
  globalThis.CSS = { supports() { throw Error("wrong document CSS realm"); } };
  const cleanup = observeCalloutStyles(f.root); t.after(cleanup);
  assert.equal(tip.callout.hasAttribute("data-slopsidian-color-value"), true);
  assert.equal(tip.callout.properties["--callout-color"], "oklch(70% 0.2 140)");
  await Promise.resolve();
});

test("an original callout glyph can hand its lifecycle to a plugin by releasing its host marker", async t => {
  const f = calloutStyleFixture(t), { observeCalloutStyles } = await calloutStyleApi(), tip = f.make("tip");
  const cleanup = observeCalloutStyles(f.root); t.after(cleanup);
  const svg = tip.glyph.firstElementChild, calls = f.requested.length;
  delete tip.glyph.dataset.slopsidianCalloutIcon; tip.callout.properties["--callout-icon"] = "lucide-star";
  f.observers[0].flush(); await Promise.resolve();
  assert.equal(tip.glyph.firstElementChild, svg); assert.equal(tip.glyph.dataset.slopsidianCalloutIcon, undefined); assert.equal(f.requested.length, calls);
});

test("shared Reading callout chrome uses original DIV titles, fold defaults and the two-child owner topology", t => {
  const dom = livePreviewDom(t), fragment = dom.document.createElement("fragment"), owners = [];
  for (const [type, collapsible, open] of [["tip", true, true], ["warning", true, false], ["custom_kind", false, true]]) {
    const callout = dom.document.createElement("div"), title = dom.document.createElement("div"), body = dom.document.createElement("div"), inner = dom.document.createElement("div");
    callout.className = "callout" + (collapsible ? " is-collapsible" : ""); callout.dataset.callout = type; if (collapsible) callout.dataset.calloutFold = open ? "+" : "-";
    title.className = "callout-title"; inner.className = "callout-title-inner"; inner.textContent = "A wrapping title"; body.className = "callout-content";
    title.append(inner); callout.append(title, body); fragment.append(callout); owners.push({ callout, title, body, inner, collapsible, open });
  }
  const raw = dom.document.createElement("details"), rawTitle = dom.document.createElement("summary"), rawBody = dom.document.createElement("div");
  owners[0].callout.dataset.calloutMetadata = "keep|meta"; // The sanitizer trims data attributes before the original UUID mapping is restored.
  raw.className = "callout is-collapsible"; raw.dataset.slopsidianSource = "forged"; raw.dataset.callout = "tip";
  rawTitle.className = "callout-title"; rawBody.className = "callout-content"; raw.append(rawTitle, rawBody); fragment.append(raw);
  const original = DOMPurify.sanitize, stop = new Error("Captured shared Reading chrome"), app = { vault: { rootPath: "fixture" }, configuration: { get: () => undefined } }, host = dom.document.createElement("div");
  app.workspace = { app }; DOMPurify.sanitize = html => {
    const mapped = [...html.matchAll(/<(?:details|div) data-slopsidian-source="([^"]+)" class="callout(?: is-collapsible)?" data-callout="([^"]+)"/g)];
    for (const { callout } of owners) { callout.dataset.slopsidianSource = mapped.find(match => match[2] === callout.dataset.callout)?.[1]; }
    return fragment;
  };
  t.after(() => { if (original === undefined) delete DOMPurify.sanitize; else DOMPurify.sanitize = original; });
  const replace = host.replaceChildren.bind(host);
  host.replaceChildren = (...nodes) => { if (nodes[0]?.classList.contains("markdown-preview-section")) throw stop; replace(...nodes); };
  const reading = new ReadingView(app, host);
  assert.throws(() => reading.render("> [!tip|  keep|meta ]+ Title\n> Body\n\n> [!warning]- Warning\n> Body\n\n> [!custom_kind] Custom\n> Body", "Fixture.md"), error => error === stop);
  for (const [index, { callout, title, body, inner, collapsible, open }] of owners.entries()) {
    assert.deepEqual(callout.children, [title, body]); assert.equal(callout.tagName, "DIV"); assert.equal(title.tagName, "DIV");
    assert.equal(title.getAttribute("role"), collapsible ? "button" : null); assert.equal(title.getAttribute("tabindex"), collapsible ? "0" : null); assert.equal(title.children[1], inner);
    assert.equal(title.firstElementChild.dataset.slopsidianCalloutIcon, ["lucide-flame", "lucide-triangle-alert", "lucide-pencil"][index]);
    const folds = title.querySelectorAll(".callout-fold"); assert.equal(folds.length, collapsible ? 1 : 0);
    if (collapsible) {
      assert.equal(folds[0].getAttribute("aria-hidden"), "true"); assert.match(folds[0].querySelector("use").getAttribute("href"), /lucide-icons\.svg#chevron-down$/);
      assert.equal(callout.classList.contains("is-collapsed"), !open); assert.equal(folds[0].classList.contains("is-collapsed"), !open);
      assert.equal(title.getAttribute("aria-expanded"), String(open)); assert.equal(body.inert, !open); assert.equal(body.style.display === "none", !open);
    }
  }
  assert.equal(rawTitle.children.length, 0, "raw HTML lookalikes never acquire original renderer chrome");
  assert.equal(owners[0].callout.dataset.calloutMetadata, "  keep|meta ", "only renderer-owned metadata recovers authored whitespace after sanitization");
});

test("the actual Reading mount presents source Properties as literal BOM/CRLF YAML while Hidden and Visible retain their separate panel contract", t => {
  const dom = livePreviewDom(t), original = DOMPurify.sanitize;
  const header = "\ufeff---\r\nlabel: '<script>unsafe</script> Ω'\r\n---\r\n", source = header + "\r\nBody\r\n";
  DOMPurify.sanitize = () => dom.document.createElement("fragment");
  t.after(() => { if (original === undefined) delete DOMPurify.sanitize; else DOMPurify.sanitize = original; });
  for (const propertiesInDocument of ["visible", "hidden", "source"]) {
    const data = { propertiesInDocument, rightToLeft: true, showIndentGuide: false }, app = { vault: { rootPath: "fixture" }, configuration: { get: (_scope, key) => data[key] } };
    app.workspace = { app };
    const host = dom.document.createElement("div"), stop = new Error("Captured actual section before resource/postprocessor mounting"); let section;
    host.replaceChildren = node => { if (node?.classList.contains("markdown-preview-section")) { section = node; throw stop; } };
    const reading = new ReadingView(app, host);
    assert.throws(() => reading.render(source, "Properties.md"), error => error === stop);
    const blocks = section.querySelectorAll("pre").filter(node => node.classList.contains("metadata-source-block"));
    assert.equal(blocks.length, propertiesInDocument === "source" ? 1 : 0);
    if (blocks.length) {
      assert.equal(blocks[0].children.length, 1); assert.equal(blocks[0].children[0].tagName, "CODE");
      assert.equal(blocks[0].children[0].textContent, header); assert.equal(blocks[0].children[0].children.length, 0);
      assert.equal(blocks[0].getAttribute("aria-label"), "Properties source");
    }
    assert.equal(host.getAttribute("dir"), "rtl"); assert.equal(host.classList.contains("rtl"), true);
    assert.equal(host.classList.contains("show-indentation-guide"), false); assert.equal(source, header + "\r\nBody\r\n");
  }
});

function capturedCalloutMarkup(t, source) {
  const dom = livePreviewDom(t), original = DOMPurify.sanitize, stop = new Error("Captured callout sanitizer boundary"), app = { vault: { rootPath: "fixture" }, configuration: { get: () => undefined } };
  app.workspace = { app };
  let captured;
  DOMPurify.sanitize = (html, options) => { captured = { html, options }; throw stop; };
  t.after(() => { if (original === undefined) delete DOMPurify.sanitize; else DOMPurify.sanitize = original; });
  const reading = new ReadingView(app, dom.document.createElement("div"));
  assert.throws(() => reading.render(source, "Fixture.md"), error => error === stop);
  return captured;
}

test("Reading callout metadata and normalized custom titles keep rich body rendering inside the sanitizer boundary", t => {
  const source = ['> [!  Custom Type |  meta|flag ]- **Rich** `title`', '> Body *emphasis* and [[Target|Alias]].', '> - [ ] Original task', '>', '> > [!TIP]+ Nested', '> > Deep **body**'].join("\r\n");
  const { html, options } = capturedCalloutMarkup(t, source);
  assert.match(html, /class="callout is-collapsible" data-callout="custom-type" data-callout-fold="-" data-callout-metadata="  meta\|flag "/);
  assert.match(html, /<div class="callout-title-inner"><strong>Rich<\/strong> <code>title<\/code><\/div>/);
  assert.match(html, /<em>emphasis<\/em>/); assert.match(html, /type="checkbox"/); assert.match(html, /data-callout="tip" data-callout-fold="\+"/); assert.doesNotMatch(html, /<details|<summary|\bopen\b/);
  assert.equal(options.RETURN_DOM_FRAGMENT, true); assert.equal(options.FORBID_ATTR.includes("style"), true);
  const fallback = capturedCalloutMarkup(t, "> [!Custom-Long-Type]\n> Body").html;
  assert.match(fallback, /class="callout-title-inner">Custom long type<\/div>/);
  assert.equal(source.includes("\r\n> - [ ] Original task\r\n"), true);
});

test("Reading title-only callouts have no fold target and hard breaks leave the title line", t => {
  for (const marker of ["", "+", "-"]) {
    const { html } = capturedCalloutMarkup(t, "> [!note]" + marker + " **Only a title**");
    assert.match(html, /class="callout" data-callout="note"/); assert.match(html, /<strong>Only a title<\/strong>/);
    assert.doesNotMatch(html, /<details|<summary|callout-content|is-collapsible/);
  }
  const { html } = capturedCalloutMarkup(t, "> [!note]+ Title  \n> Body after the hard break");
  assert.match(html, /class="callout-title-inner">Title<\/div>/);
  assert.match(html, /class="callout-content"><p>Body after the hard break<\/p>/);
});

test("Reading callout type and metadata cannot escape their attributes before sanitization", t => {
  const { html } = capturedCalloutMarkup(t, '> [!Foo" Bar|"><img src=x onerror=evil>]- Safe title\n> Safe body');
  assert.match(html, /data-callout="foo&quot;-bar"/);
  assert.match(html, /data-callout-metadata="&quot;&gt;&lt;img src=x onerror=evil&gt;"/);
  assert.doesNotMatch(html, /<img\b|<script\b/);
  assert.match(html, /class="callout-title-inner">Safe title<\/div>/);
});

test("the actual Reading renderer maps list-contained and repeated callouts to their exact physical source lines", t => {
  const dom = livePreviewDom(t), original = DOMPurify.sanitize;
  t.after(() => { if (original === undefined) delete DOMPurify.sanitize; else DOMPurify.sanitize = original; });
  for (const ending of ["\n", "\r\n", "\r"]) for (const rows of [
    ["- > [!note]+ Same", "  > Body", "- > [!note]+ Same", "  > Body"],
    ["12. Parent", "", "    > [!note]+ Outer", "    > Body", "    >", "    > - > [!tip]- Inner", "    >   > Body", "13. Sibling"],
    ["- [ ] Parent task", "  > [!warning]+ Task child", "  > - [ ] Child task"],
    ["> - > [!note]+ Quoted list", ">   > Body", "> - Sibling"],
  ]) {
    const source = ["\ufeff---", "opaque: 'λ 😀'", "---", "", ...rows, "", "After"].join(ending), fragment = dom.document.createElement("fragment"), generated = [];
    DOMPurify.sanitize = html => {
      for (const match of html.matchAll(/<div data-slopsidian-source="([^"]+)" class="callout(?: is-collapsible)?" data-callout="([^"]+)"(?: data-callout-fold="([+-])")?/g)) {
        const node = dom.document.createElement("div"), title = dom.document.createElement("div"), inner = dom.document.createElement("div"), body = dom.document.createElement("div");
        node.className = "callout is-collapsible"; node.dataset.slopsidianSource = match[1]; node.dataset.callout = match[2]; node.dataset.calloutFold = match[3];
        title.className = "callout-title"; inner.className = "callout-title-inner"; body.className = "callout-content"; title.append(inner); node.append(title, body); fragment.append(node); generated.push(node);
      }
      return fragment;
    };
    const app = { vault: { rootPath: "fixture" }, configuration: { get: () => undefined } }; app.workspace = { app };
    const host = dom.document.createElement("div"), stop = new Error("Captured actual source mapping before resource mounting");
    host.replaceChildren = node => { if (node?.classList.contains("markdown-preview-section")) throw stop; };
    const reading = new ReadingView(app, host);
    assert.throws(() => reading.render(source, "Lists.md"), error => error === stop);
    const expected = rows.flatMap((line, index) => line.includes("[!") ? [index + 4] : []);
    assert.deepEqual(generated.map(node => Number(node.dataset.sourceLine)).sort((a, b) => a - b), expected, JSON.stringify(rows));
    assert.equal(generated.every(node => node.children[0].classList.contains("callout-title") && node.children[1].classList.contains("callout-content")), true);
  }
});

const liveQuote = ["> [!note]+ Rich title", "> Body **bold** with [[Target|Alias]].", "> - [ ] Task one", ">   - [X] Nested task", "> - [x] Task two", ">", "> > [!warning]- Nested", "> > - [ ] Deep task", ">", '> <input type="checkbox">'].join("\n");
const calloutExpanded = element => !element.classList.contains("is-collapsed");
async function liveCalloutFixture(t, { ending = "\n", editable = true, initialSessionText, container = "quote", intents = false, profile = new Map() } = {}) {
  const dom = livePreviewDom(t), api = await livePreviewControlApi(), frames = [];
  const create = (tag, classes = "", line) => { const node = dom.document.createElement(tag); node.className = classes; if (line !== undefined) node.dataset.sourceLine = String(line); return node; };
  const prefix = container === "bullet" ? "- " : container === "ordered" ? "12. " : "";
  const projectedSource = liveQuote.split("\n").map((line, index) => prefix ? (index ? " ".repeat(prefix.length) : prefix) + line : line).join("\n");
  const source = ("\ufeff# Before\n\n" + projectedSource + "\n\nAfter").replaceAll("\n", ending);
  globalThis.livePreviewReadingFixture = (text, content, record) => {
    content.classList.add("markdown-preview-view");
    const chrome = (title, collapsed, text) => { const glyph = create("div", "callout-icon"), inner = create("div", "callout-title-inner"), fold = create("div", "callout-fold"); inner.textContent = text; fold.dataset.slopsidianCalloutFold = ""; if (collapsed) fold.classList.add("is-collapsed"); title.append(glyph, inner, fold); title.setAttribute("role", "button"); title.setAttribute("tabindex", "0"); title.setAttribute("aria-expanded", String(!collapsed)); };
    const section = create("div", "markdown-preview-section"), outer = create("div", "callout is-collapsible", 0), summary = create("div", "callout-title"), body = create("div", "callout-content");
    outer.dataset.callout = "note"; outer.dataset.calloutFold = "+"; chrome(summary, false, "Rich title"); outer.append(summary, body);
    if (prefix) { const list = create(container === "ordered" ? "ol" : "ul"), item = create("li", "", 0); list.append(item); item.append(outer); section.append(list); }
    else { section.append(outer); }
    content.append(section);
    const list = create("ul"), tasks = [];
    const task = (parent, line, _checked, label) => { const item = create("li", "task-list-item", line), input = create("input"), labelNode = create("span", "reading-task-label"); input.type = "checkbox"; input.checked = /\[[xX]\]/.test(text.split("\n")[line]); input.disabled = true; labelNode.textContent = label; item.append(input, labelNode); parent.append(item); const result = { item, input, text: labelNode }; tasks.push(result); return result; };
    body.append(list); const first = task(list, 2, false, "Task one"), nested = create("ul"); first.item.append(nested); task(nested, 3, true, "Nested task"); task(list, 4, true, "Task two");
    const inner = create("div", "callout is-collapsible is-collapsed", 6), innerSummary = create("div", "callout-title"), innerBody = create("div", "callout-content"), innerList = create("ul");
    inner.dataset.callout = "warning"; inner.dataset.calloutFold = "-"; chrome(innerSummary, true, "Nested"); innerBody.style.display = "none"; innerBody.inert = true; inner.append(innerSummary, innerBody); innerBody.append(innerList); body.append(inner); task(innerList, 7, false, "Deep task");
    const raw = create("input"); raw.type = "checkbox"; raw.disabled = true; body.append(raw);
    const frame = { content, section, outer, summary, body, inner, innerSummary, tasks, raw, record, renderedSource: text }; frames.push(frame); return frame;
  };
  const editableSlot = new Compartment(), readonlySlot = new Compartment();
  const cm = { state: EditorState.create({ doc: source, selection: { anchor: source.replaceAll("\r\n", "\n").length }, extensions: [markdownSupport, history(), EditorState.lineSeparator.of(ending), editableSlot.of(EditorView.editable.of(editable)), readonlySlot.of(EditorState.readOnly.of(false))] }), composing: false, dom: create("div") };
  cm.dom.root = true;
  let storedSessionText = initialSessionText;
  const calls = [], file = { path: "Fixture.md" }, session = { originRoot: "fixture", get text() { return initialSessionText === undefined ? cm.state.sliceDoc() : storedSessionText; }, set text(value) { storedSessionText = value; } };
  let lifecycle;
  cm.dispatch = spec => { const before = cm.state; calls.push(spec); cm.state = cm.state.update(spec).state; lifecycle?.update?.({ docChanged: before.doc !== cm.state.doc }); };
  cm.focus = () => { cm.focused = (cm.focused ?? 0) + 1; };
  const owner = { file, session, editor: { cm, getValue: () => cm.state.sliceDoc() } }, app = { vault: { rootPath: "fixture", getFileByPath: () => file } }, leaf = { app, view: owner };
  const control = { current: true }, context = { leaf, path: file.path, root: "fixture", isCurrent: () => control.current };
  const saved = [], intentSlot = new Compartment();
  if (intents && profile) {
    app.loadLocalStorage = key => profile.get(key) ?? null;
    app.saveLocalStorage = (key, value) => { profile.set(key, structuredClone(value)); saved.push(structuredClone(value)); };
  }
  const createLifecycle = extension => {
    // Controlled ViewPlugin host port: actual intent constructor/update/destroy,
    // with no global pointer dispatch. Actual DOM and native hosts are separate acceptance.
    cm.scrollDOM = cm.dom; dom.document.addEventListener ??= () => {}; dom.document.defaultView.addEventListener ??= () => {};
    const plugin = extension.find(part => part instanceof ViewPlugin); return plugin?.create(cm);
  };
  if (intents) { const extension = api.livePreview(context); cm.state = cm.state.update({ effects: StateEffect.appendConfig.of(intentSlot.of(extension)) }).state; lifecycle = createLifecycle(extension); }
  const cycleIntentMode = () => {
    assert.equal(intents, true); control.current = false; lifecycle?.destroy(); lifecycle = null;
    cm.state = cm.state.update({ effects: intentSlot.reconfigure([]) }).state; control.current = true;
    const extension = api.livePreview(context); cm.state = cm.state.update({ effects: intentSlot.reconfigure(extension) }).state; lifecycle = createLifecycle(extension);
  };
  let mounted;
  const mount = async () => {
    if (mounted) { mounted.widget.destroy(mounted.host); mounted.host.remove(); }
    const widgets = [];
    api.livePreviewDecorations(cm.state, context).between(0, cm.state.doc.length, (_from, _to, value) => { if (value.spec.widget?.source?.startsWith(projectedSource.split("\n")[0])) widgets.push(value.spec.widget); });
    assert.equal(widgets.length, 1);
    const widget = widgets[0], host = widget.toDOM(cm); cm.dom.append(host); mounted = { widget, host, frame: frames.at(-1) };
    await Promise.resolve(); await Promise.resolve(); return mounted;
  };
  await mount();
  t.after(() => { mounted?.widget.destroy(mounted.host); lifecycle?.destroy(); });
  return { ...dom, api, source, cm, calls, file, session, owner, app, leaf, context, control, frames, create, mount, editableSlot, readonlySlot, profile, saved, cycleIntentMode, syncSession() { session.text = cm.state.sliceDoc(); }, get mounted() { return mounted; } };
}

test("live preview rich callouts use the real ReadingView renderer and its full sanitization boundary", t => {
  const dom = livePreviewDom(t), content = "Before\n\n" + liveQuote + "\n\nAfter", app = { vault: { rootPath: "fixture" }, configuration: { get: () => undefined } };
  app.workspace = { app };
  const leaf = { id: "real-reading", workspace: app.workspace, getViewState() {} }, state = EditorState.create({ doc: content, selection: { anchor: content.length }, extensions: [markdownSupport] });
  const cm = { state, dom: dom.document.createElement("div") }, file = { path: "Fixture.md" }, session = { originRoot: "fixture", text: content };
  leaf.app = app; leaf.view = { file, session, editor: { cm, getValue: () => state.sliceDoc() } }; app.vault.getFileByPath = () => file;
  const widgets = []; livePreviewDecorations(state, { leaf, path: "Fixture.md", root: "fixture", isCurrent: () => true }).between(0, state.doc.length, (_from, _to, value) => { if (value.spec.widget?.source === liveQuote) widgets.push(value.spec.widget); });
  assert.equal(widgets.length, 1);
  const original = DOMPurify.sanitize, stop = new Error("Captured real sanitization boundary"); let captured;
  DOMPurify.sanitize = (html, options) => { captured = { html, options }; throw stop; };
  t.after(() => { if (original === undefined) delete DOMPurify.sanitize; else DOMPurify.sanitize = original; });
  assert.throws(() => widgets[0].toDOM(cm), error => error === stop);
  assert.match(captured.html, /class="callout is-collapsible" data-callout="note" data-callout-fold="\+"/); assert.doesNotMatch(captured.html, /<details|<summary/);
  assert.match(captured.html, /class="callout is-collapsible" data-callout="warning"/);
  assert.match(captured.html, /<strong>bold<\/strong>/);
  assert.match(captured.html, /class="callout-title-inner">Rich title/);
  assert.equal(captured.options.RETURN_DOM_FRAGMENT, true);
  for (const tag of ["script", "iframe", "object", "form", "button"]) assert.ok(captured.options.FORBID_TAGS.includes(tag));
  for (const attr of ["style", "src", "srcset", "srcdoc", "autofocus"]) assert.ok(captured.options.FORBID_ATTR.includes(attr));
  assert.equal(state.sliceDoc(), content);
});

test("live preview rich callout multiple nested tasks preserve source caret, uppercase markers, BOM CRLF and isolated Undo", async t => {
  const f = await liveCalloutFixture(t, { ending: "\r\n" }), original = f.cm.state.sliceDoc(), caret = f.cm.state.selection.toJSON();
  assert.equal(f.mounted.frame.record.source, liveQuote); assert.equal(f.mounted.frame.record.keep, true); assert.equal(f.mounted.frame.record.shared, true);
  for (const index of [0, 1, 2, 3]) {
    if (index === 3) f.mounted.frame.innerSummary.emit("click");
    const { input } = f.mounted.frame.tasks[index], before = f.cm.state.sliceDoc(), from = Number(input.dataset.liveQuoteTask), beforeCharacter = f.cm.state.doc.sliceString(from + 1, from + 2);
    assert.equal(input.disabled, false); assert.match(input.getAttribute("aria-label"), /task/i);
    assert.equal(input.emit("mousedown").defaultPrevented, true); input.checked = !input.checked; input.emit("change");
    const insert = beforeCharacter === " " ? "x" : " ";
    assert.equal(f.cm.state.doc.sliceString(from + 1, from + 2), insert);
    assert.deepEqual(f.cm.state.selection.toJSON(), caret);
    const after = f.cm.state.sliceDoc(), normalizedBefore = before.replaceAll("\r\n", "\n");
    assert.equal(after, (normalizedBefore.slice(0, from + 1) + insert + normalizedBefore.slice(from + 2)).replaceAll("\n", "\r\n"), "only the exact one checkbox character changes in the complete BOM/CRLF source");
    assert.equal(undo(f.cm), true); assert.equal(f.cm.state.sliceDoc(), before); assert.deepEqual(f.cm.state.selection.toJSON(), caret);
    assert.equal(redo(f.cm), true); assert.equal(f.cm.state.sliceDoc(), after);
    await f.mount();
  }
  assert.ok(f.cm.state.sliceDoc().startsWith("\ufeff# Before\r\n\r\n"));
  assert.equal(f.cm.state.sliceDoc().includes("\n") && !f.cm.state.sliceDoc().replaceAll("\r\n", "").includes("\n"), true);
  for (let index = 0; index < 4; index++) assert.equal(undo(f.cm), true);
  assert.equal(f.cm.state.sliceDoc(), original);
});

test("live preview rich callout task bridge never adopts raw HTML, plugin-created or replaced checkbox identities", async t => {
  const f = await liveCalloutFixture(t), frame = f.mounted.frame, original = f.cm.state.sliceDoc();
  assert.equal(frame.raw.disabled, true); assert.equal(frame.raw.dataset.liveQuoteTask, undefined); frame.raw.checked = true; frame.raw.emit("change");
  const old = frame.tasks[0].input, replacement = f.create("input"); replacement.type = "checkbox"; replacement.checked = false; replacement.dataset.liveQuoteTask = old.dataset.liveQuoteTask;
  old.remove(); frame.tasks[0].item.children.unshift(replacement); replacement.parentElement = frame.tasks[0].item;
  replacement.checked = true; replacement.emit("change"); old.checked = true; old.emit("change");
  const pluginItem = f.create("li"), pluginInput = f.create("input"); pluginItem.dataset.sourceLine = "2"; pluginInput.type = "checkbox"; pluginInput.dataset.liveQuoteTask = old.dataset.liveQuoteTask; pluginItem.append(pluginInput); frame.body.append(pluginItem); pluginInput.checked = true; pluginInput.emit("change");
  assert.equal(old.checked, false); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.length, 0);
  for (const observer of f.observers) observer.flush();
  assert.equal(old.disabled, true); assert.equal(replacement.listeners.get("change")?.size ?? 0, 0);
});

test("live preview rich callout controls refuse retired, moved, reordered and foreign-source DOM before observer delivery", async t => {
  for (const transition of ["retired", "moved", "reordered", "source-line", "marker-attribute", "document"]) {
    const f = await liveCalloutFixture(t), { input, item } = f.mounted.frame.tasks[0], original = f.cm.state.sliceDoc(), checked = input.checked;
    if (transition === "retired") f.mounted.widget.destroy(f.mounted.host);
    if (transition === "moved") f.create("div").append(item);
    if (transition === "reordered") item.parentElement.children.reverse();
    if (transition === "source-line") item.dataset.sourceLine = "4";
    if (transition === "marker-attribute") input.dataset.liveQuoteTask = "0";
    if (transition === "document") { const foreign = { ...f.document }; input.ownerDocument = foreign; }
    input.checked = !checked; input.emit("change");
    assert.equal(f.cm.state.sliceDoc(), original, transition); assert.equal(f.calls.length, 0, transition);
  }
});

test("live preview rich callout task ownership includes exact doc, root, file, session and editable non-composing context", async t => {
  for (const transition of ["doc", "root", "file", "session", "owner", "inactive", "editable", "readonly", "vault-readonly", "reloading", "composing", "composition-started", "hidden"]) {
    const f = await liveCalloutFixture(t), input = f.mounted.frame.tasks[0].input;
    if (transition === "doc") f.cm.state = f.cm.state.update({ changes: { from: f.cm.state.doc.length, insert: " external" } }).state;
    if (transition === "root") f.app.vault.rootPath = "replacement";
    if (transition === "file") f.owner.file = { ...f.file };
    if (transition === "session") f.owner.session = { ...f.session };
    if (transition === "owner") f.leaf.view = { ...f.owner };
    if (transition === "inactive") f.control.current = false;
    if (transition === "editable") f.cm.state = f.cm.state.update({ effects: f.editableSlot.reconfigure(EditorView.editable.of(false)) }).state;
    if (transition === "readonly") f.cm.state = f.cm.state.update({ effects: f.readonlySlot.reconfigure(EditorState.readOnly.of(true)) }).state;
    if (transition === "vault-readonly") f.app.vault.readOnly = true;
    if (transition === "reloading") f.session.isReloading = true;
    if (transition === "composing") f.cm.composing = true;
    if (transition === "composition-started") f.cm.compositionStarted = true;
    if (transition === "hidden") input.hidden = true;
    const expected = f.cm.state.sliceDoc(); input.checked = true; input.emit("change");
    assert.equal(input.checked, false, transition); assert.equal(f.cm.state.sliceDoc(), expected, transition); assert.equal(f.calls.length, 0, transition);
  }
});

test("live preview rich callout task checkbox rolls back when the real CodeMirror change filter refuses mutation", async t => {
  const f = await liveCalloutFixture(t), input = f.mounted.frame.tasks[0].input, original = f.cm.state.sliceDoc();
  f.cm.state = f.cm.state.update({ effects: StateEffect.appendConfig.of(EditorState.changeFilter.of(() => false)) }).state;
  input.checked = true; input.emit("change");
  assert.equal(input.checked, false); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(undo(f.cm), false);
});

test("live preview closing callout tasks refuse held changes throughout visible animation geometry", async t => {
  const f = await liveCalloutFixture(t), frame = f.mounted.frame, input = frame.tasks[0].input, original = f.cm.state.sliceDoc();
  input.checkVisibility = () => true; input.getClientRects = () => [{}];
  for (const mode of ["collapsed", "inert"]) {
    frame.outer.classList.toggle("is-collapsed", mode === "collapsed"); frame.body.inert = mode === "inert";
    input.checked = true; input.emit("change"); assert.equal(input.checked, false); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.length, 0); assert.equal(undo(f.cm), false);
  }
  frame.body.inert = false; input.checked = true; input.emit("change"); assert.equal(f.calls.length, 1); assert.equal(undo(f.cm), true); assert.equal(f.cm.state.sliceDoc(), original);
});

test("live preview canonical callout title mousedown retains editor selection until deferred folding", async t => {
  for (const targetName of ["title", "title-inner"]) {
    await t.test(targetName, async t => {
      const f = await liveCalloutFixture(t), frame = f.mounted.frame, doc = f.cm.state.doc, selection = f.cm.state.selection, source = f.cm.state.sliceDoc();
      const title = frame.summary, target = targetName === "title" ? title : title.children[1], nodes = f.all(frame.content);
      assert.equal(title.tagName, "DIV");
      const down = title.emit("mousedown", { target, detail: 1 });
      // Model only the unclaimed browser default with a real CM selection transaction.
      if (!down.defaultPrevented) { f.cm.dispatch({ selection: { anchor: f.cm.state.doc.toString().indexOf(liveQuote) } }); }
      const widgets = [];
      f.api.livePreviewDecorations(f.cm.state, f.context).between(0, f.cm.state.doc.length, (_from, _to, value) => { if (value.spec.widget?.source === liveQuote) widgets.push(value.spec.widget); });
      assert.deepEqual({ prevented: down.defaultPrevented, sameSelection: f.cm.state.selection.eq(selection), previewRetained: widgets.length === 1 },
        { prevented: true, sameSelection: true, previewRetained: true }, "the owned title claims the native caret default before its widget can become source");
      assert.equal(f.mounted.widget.eq(widgets[0]), true);
      title.emit("click", { target, flush: false });
      assert.equal(calloutExpanded(frame.outer), true, "title folding remains deferred until descendant click handlers finish");
      assert.equal(f.timers.size, 1); f.flushTimers();
      assert.equal(calloutExpanded(frame.outer), false);
      assert.equal(f.mounted.frame, frame); assert.equal(frame.outer.children[0], title); assert.deepEqual(f.all(frame.content), nodes);
      assert.equal(f.cm.state.doc, doc); assert.equal(f.cm.state.selection, selection); assert.equal(f.cm.state.sliceDoc(), source);
      assert.equal(f.calls.length, 0); assert.equal(undo(f.cm), false);
    });
  }
});

test("live preview callout title mousedown refuses untrusted inactive and replaced owners", async t => {
  for (const state of ["untrusted", "inactive", "replaced-body"]) {
    await t.test(state, async t => {
      const f = await liveCalloutFixture(t), frame = f.mounted.frame, source = f.cm.state.sliceDoc(), doc = f.cm.state.doc, selection = f.cm.state.selection;
      if (state === "inactive") f.control.current = false;
      if (state === "replaced-body") { frame.outer.children[1].remove(); frame.outer.append(f.create("div", "callout-content")); }
      const down = frame.summary.emit("mousedown", { detail: 1, isTrusted: state !== "untrusted" });
      assert.equal(down.defaultPrevented, false, "a stale or untrusted title handler cannot claim the pointer default");
      assert.equal(f.cm.state.doc, doc); assert.equal(f.cm.state.selection, selection); assert.equal(f.cm.state.sliceDoc(), source); assert.equal(f.calls.length, 0);
    });
  }
});

test("live preview rich callout summaries fold only their captured current trusted target and preserve source/history", async t => {
  const f = await liveCalloutFixture(t), frame = f.mounted.frame, original = f.cm.state.sliceDoc(), caret = f.cm.state.selection.toJSON();
  assert.equal(calloutExpanded(frame.inner), false); assert.equal(frame.innerSummary.emit("mousedown").defaultPrevented, true);
  frame.innerSummary.emit("click", { isTrusted: false }); assert.equal(calloutExpanded(frame.inner), false);
  frame.innerSummary.emit("click"); assert.equal(calloutExpanded(frame.inner), true); assert.equal(frame.tasks[3].input.checkVisibility(), true);
  frame.innerSummary.emit("click"); assert.equal(calloutExpanded(frame.inner), false);
  f.control.current = false; frame.innerSummary.emit("click"); assert.equal(calloutExpanded(frame.inner), false);
  assert.equal(f.cm.state.sliceDoc(), original); assert.deepEqual(f.cm.state.selection.toJSON(), caret); assert.equal(f.calls.length, 0);
});

test("live preview rich callout summary refuses a replaced original body before mutation-observer delivery", async t => {
  const f = await liveCalloutFixture(t), frame = f.mounted.frame, original = f.cm.state.sliceDoc(), replacement = f.create("div", "callout-content");
  frame.inner.children[1].remove(); frame.inner.append(replacement);
  frame.innerSummary.emit("click");
  assert.equal(calloutExpanded(frame.inner), false, "the original summary cannot toggle a replacement body");
  assert.equal(frame.tasks.every(({ input }) => input.disabled), true, "a replaced folding inventory retires its retained controls synchronously");
  assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.length, 0);
});

test("live preview rich callout summary respects canceled clicks and additive interactive title controls inside the CM editor", async t => {
  const f = await liveCalloutFixture(t), frame = f.mounted.frame, original = f.cm.state.sliceDoc();
  f.cm.dom.setAttribute("contenteditable", "true"); f.mounted.host.setAttribute("contenteditable", "false");
  for (const tag of ["a", "button", "input", "select", "textarea", "span"]) {
    const control = f.create(tag); if (tag === "span") control.setAttribute("contenteditable", "true"); frame.innerSummary.children[1].append(control);
    assert.equal(frame.innerSummary.emit("mousedown", { target: control }).defaultPrevented, false, tag + " retains its pointer default");
    assert.equal(frame.innerSummary.emit("click", { target: control }).defaultPrevented, false, tag + " owns its click");
    assert.equal(calloutExpanded(frame.inner), false); control.remove();
  }
  frame.innerSummary.emit("click", { defaultPrevented: true }); assert.equal(calloutExpanded(frame.inner), false);
  frame.innerSummary.emit("click"); assert.equal(calloutExpanded(frame.inner), true, "CM's outer contenteditable ancestor cannot suppress a genuine summary click");
  assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.length, 0);
});

test("live preview rich callout body and owned Edit reveal exact source without document or history changes", async t => {
  const f = await liveCalloutFixture(t), original = f.cm.state.sliceDoc(), start = f.cm.state.doc.toString().indexOf(liveQuote);
  f.mounted.frame.content.emit("mousedown", { target: f.mounted.frame.body });
  assert.equal(f.cm.state.selection.main.from, start); assert.equal(f.cm.state.selection.main.to, start + liveQuote.length); assert.equal(f.cm.state.sliceDoc(), original);
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].changes, undefined); assert.equal(undo(f.cm), false);
  const visible = []; f.api.livePreviewDecorations(f.cm.state, f.context).between(0, f.cm.state.doc.length, (_from, _to, value) => { if (value.spec.widget?.source === liveQuote) visible.push(value); });
  assert.equal(visible.length, 0, "the complete selected callout is source, including its header and body");
  f.cm.state = f.cm.state.update({ selection: { anchor: f.cm.state.doc.length } }).state;
  await f.mount(); f.mounted.host.children.at(-1).emit("click");
  assert.equal(f.cm.state.selection.main.head, start); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.at(-1).changes, undefined);
});

test("list callout tasks edit only their raw marker and nested body selection uses its exact quote span", async t => {
  for (const container of ["bullet", "ordered"]) for (const ending of ["\n", "\r\n"]) {
    const f = await liveCalloutFixture(t, { container, ending }), original = f.cm.state.sliceDoc(), input = f.mounted.frame.tasks[0].input;
    assert.equal(input.disabled, false); input.checked = true; input.emit("change");
    assert.equal(f.cm.state.sliceDoc(), original.replace("[ ] Task one", "[x] Task one"));
    assert.equal(f.calls.length, 1); assert.equal(f.calls[0].changes.to - f.calls[0].changes.from, 1);
    assert.equal(undo(f.cm), true); assert.equal(f.cm.state.sliceDoc(), original); await f.mount();
    const coordinate = f.cm.state.doc.toString(); let expected;
    markdownSupport.language.parser.parse(coordinate).iterate({ enter(node) {
      const paragraph = node.name === "Blockquote" && node.node.getChild("Paragraph");
      if (paragraph && coordinate.slice(paragraph.from).startsWith("[!warning]- Nested")) expected = { from: node.from, to: node.to };
    } });
    assert.ok(expected); f.mounted.frame.content.emit("mousedown", { target: f.mounted.frame.inner.children[1] });
    assert.equal(f.cm.state.selection.main.from, expected.from); assert.equal(f.cm.state.selection.main.to, expected.to);
    assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.at(-1).changes, undefined); assert.equal(undo(f.cm), false);
  }
});

test("callout source handoff cannot adopt remapped or replaced chrome, retired owners or an embedded renderer", async t => {
  for (const mutation of ["remap", "replace-body", "retired-owner", "embedded-renderer"]) {
    const f = await liveCalloutFixture(t, { container: "bullet" }), original = f.cm.state.sliceDoc(), frame = f.mounted.frame;
    let target = frame.inner.children[1];
    if (mutation === "remap") frame.inner.dataset.sourceLine = "0";
    if (mutation === "replace-body") { target.remove(); target = f.create("div", "callout-content"); frame.inner.append(target); }
    if (mutation === "retired-owner") f.leaf.view = { ...f.owner };
    if (mutation === "embedded-renderer") { const embedded = f.create("div", "markdown-preview-view"); target.append(embedded); target = f.create("p"); embedded.append(target); }
    frame.content.emit("mousedown", { target });
    assert.equal(f.calls.length, 0, mutation); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(undo(f.cm), false);
  }
});

test("LP callout widget intent survives unrelated edits, mode recreation and Undo without borrowing source history", async t => {
  for (const ending of ["\n", "\r\n"]) {
    const f = await liveCalloutFixture(t, { ending, intents: true }), original = f.cm.state.sliceDoc(), doc = f.cm.state.doc, selection = f.cm.state.selection;
    f.mounted.frame.summary.emit("click", { target: f.mounted.frame.summary.children[2] });
    assert.equal(calloutExpanded(f.mounted.frame.outer), false); assert.equal(f.cm.state.doc, doc); assert.equal(f.cm.state.selection, selection); assert.equal(undo(f.cm), false);
    const savedAfterToggle = f.saved.length;
    f.cm.dispatch({ changes: { from: 0, insert: "Unrelated line" + ending } }); await f.mount();
    assert.equal(calloutExpanded(f.mounted.frame.outer), false, "document replacement retains mapped widget intent");
    assert.equal(savedAfterToggle, 1); assert.ok(f.saved[0].records.some(record => record.channel === "editor-callouts"));
    assert.equal(f.cm.state.sliceDoc(), "Unrelated line" + ending + original);
    f.cycleIntentMode(); await f.mount(); assert.equal(calloutExpanded(f.mounted.frame.outer), false, "new LP binding restores exact-source profile intent");
    assert.equal(undo(f.cm), true); await f.mount(); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(calloutExpanded(f.mounted.frame.outer), false);
    assert.equal(undo(f.cm), false); assert.equal(f.calls.filter(call => call.changes).length, 2, "one explicit document edit plus its Undo");
  }
});

test("read-only and no-profile LP callouts retain usable in-memory folding without source or selection writes", async t => {
  for (const editable of [true, false]) {
    const f = await liveCalloutFixture(t, { intents: true, profile: null, editable }), doc = f.cm.state.doc, selection = f.cm.state.selection;
    f.mounted.frame.summary.emit("click", { target: f.mounted.frame.summary.children[2] }); await f.mount();
    assert.equal(calloutExpanded(f.mounted.frame.outer), false); assert.equal(f.saved.length, 0); assert.equal(f.calls.length, 0);
    assert.equal(f.cm.state.doc, doc); assert.equal(f.cm.state.selection, selection); assert.equal(undo(f.cm), false);
    f.cycleIntentMode(); await f.mount(); assert.equal(calloutExpanded(f.mounted.frame.outer), true, "unavailable profile is explicitly nonpersistent across new bindings");
    f.mounted.frame.summary.emit("click", { target: f.mounted.frame.summary.children[2] }); assert.equal(calloutExpanded(f.mounted.frame.outer), false);
  }
});

test("rewritten callout headers retire old widget offers and replacement file owners cannot persist them", async t => {
  const f = await liveCalloutFixture(t, { intents: true }), previous = f.mounted.frame;
  previous.summary.emit("click", { target: previous.summary.children[2] }); assert.equal(calloutExpanded(previous.outer), false);
  const from = f.cm.state.doc.toString().indexOf("> [!note]+ Rich title"), text = "> [!note]+ Rich title";
  f.cm.dispatch({ changes: { from, to: from + text.length, insert: text } }); await Promise.resolve();
  const writes = f.saved.length; previous.summary.emit("click", { target: previous.summary.children[2] }); assert.equal(f.saved.length, writes);
  await f.mount(); assert.equal(calloutExpanded(f.mounted.frame.outer), true, "an explicit same-spelling header rewrite starts at Markdown defaults");
  f.owner.file = { ...f.file }; f.mounted.frame.summary.emit("click", { target: f.mounted.frame.summary.children[2] });
  assert.equal(calloutExpanded(f.mounted.frame.outer), true); assert.equal(f.saved.length, writes);
});

test("live preview rich callout read-only tasks stay disabled while view-only summaries work and explicit editable remount restores inputs", async t => {
  const f = await liveCalloutFixture(t, { editable: false }), original = f.cm.state.sliceDoc(), before = f.mounted.widget;
  assert.equal(f.mounted.frame.tasks.every(({ input }) => input.disabled), true);
  f.mounted.frame.innerSummary.emit("click"); assert.equal(calloutExpanded(f.mounted.frame.inner), true);
  f.mounted.frame.tasks[0].input.checked = true; f.mounted.frame.tasks[0].input.emit("change"); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.length, 0);
  f.cm.state = f.cm.state.update({ effects: f.editableSlot.reconfigure(EditorView.editable.of(true)) }).state;
  await f.mount(); assert.equal(before.eq(f.mounted.widget), false); assert.equal(f.mounted.frame.tasks[0].input.disabled, false);
});

test("live preview rich callout equality remounts a completed parser task inventory for the same source and CM document", async t => {
  const f = await liveCalloutFixture(t), complete = f.mounted.widget, Constructor = complete.constructor;
  const candidate = markers => new Constructor(complete.source, complete.from, complete.to, f.context, f.cm.state.doc, true, markers);
  assert.equal(complete.eq(candidate(complete.taskMarkers.map(marker => ({ ...marker })))), true);
  assert.equal(complete.eq(candidate(complete.taskMarkers.slice(0, 1))), false, "a partial syntax tree cannot retain its incomplete passive task bridge");
  for (const key of ["from", "line", "checked"]) {
    const markers = complete.taskMarkers.map(marker => ({ ...marker })); markers[0][key] = key === "checked" ? !markers[0][key] : markers[0][key] + 1;
    assert.equal(complete.eq(candidate(markers)), false, key + " is part of the source-backed task inventory");
  }
});

test("live preview rich callout task ownership follows an intact editor adopted into another document", async t => {
  const f = await liveCalloutFixture(t), input = f.mounted.frame.tasks[0].input, from = Number(input.dataset.liveQuoteTask), original = f.cm.state.sliceDoc(), caret = f.cm.state.selection.toJSON();
  const adoptedDocument = { ...f.document };
  for (const node of f.all(f.cm.dom)) node.ownerDocument = adoptedDocument;
  for (const observer of f.observers) observer.flush();
  assert.equal(input.disabled, false); input.checked = true; input.emit("change");
  assert.equal(f.cm.state.sliceDoc(), original.slice(0, from + 1) + "x" + original.slice(from + 2));
  assert.deepEqual(f.cm.state.selection.toJSON(), caret); assert.equal(undo(f.cm), true); assert.equal(f.cm.state.sliceDoc(), original);
});

test("live preview callouts reject modified and composing Space releases and retire the armed gesture", async t => {
  for (const flag of ["isComposing", "ctrlKey", "metaKey", "altKey"]) {
    await t.test(flag, async t => {
      const f = await liveCalloutFixture(t), frame = f.mounted.frame, source = f.cm.state.sliceDoc(), doc = f.cm.state.doc, selection = f.cm.state.selection;
      frame.innerSummary.focus();
      assert.equal(frame.innerSummary.emit("keydown", { key: " " }).defaultPrevented, true);
      assert.equal(calloutExpanded(frame.inner), false);
      assert.equal(frame.innerSummary.emit("keyup", { key: " ", [flag]: true }).defaultPrevented, false);
      assert.equal(calloutExpanded(frame.inner), false, "a refused release cannot change the rendered fold");
      frame.innerSummary.emit("keyup", { key: " " });
      assert.equal(calloutExpanded(frame.inner), false, "the refused release retires the previous Space arm");
      frame.innerSummary.emit("keydown", { key: " " }); frame.innerSummary.emit("keyup", { key: " " });
      assert.equal(calloutExpanded(frame.inner), true, "a fresh ordinary Space gesture still expands");
      assert.equal(f.cm.state.doc, doc); assert.equal(f.cm.state.selection, selection); assert.equal(f.cm.state.sliceDoc(), source);
      assert.equal(f.calls.length, 0); assert.equal(undo(f.cm), false);
    });
  }
});

test("live preview callout original titles and chevrons keep working after an intact document and window adoption", async t => {
  const f = await liveCalloutFixture(t), frame = f.mounted.frame, original = f.cm.state.sliceDoc(), doc = f.cm.state.doc, caret = f.cm.state.selection.toJSON();
  frame.innerSummary.emit("click"); assert.equal(calloutExpanded(frame.inner), true);
  const adopted = f.createDocument(); adopted.adopt(f.cm.dom);
  assert.equal(frame.innerSummary instanceof adopted.document.defaultView.Element, false, "adoption retains each original JS object and prototype");
  for (const observer of f.observers) observer.flush();
  assert.equal(calloutExpanded(frame.inner), true, "verified handoff preserves the current expanded choice");
  frame.innerSummary.emit("click"); assert.equal(calloutExpanded(frame.inner), false);
  frame.innerSummary.emit("click", { target: frame.innerSummary.children[2] }); assert.equal(calloutExpanded(frame.inner), true);
  frame.innerSummary.focus(); frame.innerSummary.emit("keydown", { key: "Enter" }); assert.equal(calloutExpanded(frame.inner), false);
  frame.innerSummary.emit("keydown", { key: " " }); frame.innerSummary.emit("keyup", { key: " " }); assert.equal(calloutExpanded(frame.inner), true);
  assert.equal(frame.tasks[3].input.checkVisibility(), true); assert.equal(f.cm.state.doc, doc); assert.deepEqual(f.cm.state.selection.toJSON(), caret);
  assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.length, 0); assert.equal(undo(f.cm), false);
});

test("live preview callout adoption revokes old-window deferred titles and armed Space without cancelling new-window work", async t => {
  const f = await liveCalloutFixture(t), frame = f.mounted.frame, original = f.cm.state.sliceDoc();
  frame.innerSummary.focus(); frame.innerSummary.emit("keydown", { key: " " });
  frame.innerSummary.emit("click", { flush: false }); assert.equal(f.timers.size, 1); const oldCallbacks = [...f.timers.values()];
  const adopted = f.createDocument(); let sentinel = 0;
  const newTimer = adopted.view.setTimeout(() => sentinel++); assert.equal(newTimer, [...f.timers.keys()][0], "timer IDs may collide across windows");
  adopted.adopt(f.cm.dom); for (const observer of f.observers) observer.flush();
  assert.equal(f.timers.size, 0); assert.equal(adopted.timers.has(newTimer), true); frame.innerSummary.focus(); frame.innerSummary.emit("keyup", { key: " " });
  assert.equal(calloutExpanded(frame.inner), false, "Space armed in the old document cannot activate the new owner");
  for (const callback of oldCallbacks) callback(); f.flushTimers(); adopted.flushTimers();
  assert.equal(sentinel, 1); assert.equal(calloutExpanded(frame.inner), false, "a held deferred old-document callback cannot follow adoption");
  frame.innerSummary.emit("keydown", { key: " " }); frame.innerSummary.emit("keyup", { key: " " }); assert.equal(calloutExpanded(frame.inner), true);
  assert.equal(f.calls.length, 0); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(undo(f.cm), false);
});

test("live preview callout adoption still refuses foreign parents and incomplete document handoffs before source edits", async t => {
  for (const mode of ["foreign-parent", "partial-document", "replaced-file-owner"]) {
    const f = await liveCalloutFixture(t), frame = f.mounted.frame, original = f.cm.state.sliceDoc(), adopted = f.createDocument();
    adopted.adopt(mode === "partial-document" ? frame.content : f.cm.dom);
    if (mode === "foreign-parent") { const foreign = adopted.document.createElement("div"); foreign.root = true; foreign.append(frame.inner); }
    if (mode === "replaced-file-owner") f.owner.file = { ...f.file };
    for (const observer of f.observers) observer.flush();
    frame.summary.emit("click"); frame.innerSummary.emit("click", { target: frame.innerSummary.children[2] });
    assert.equal(frame.tasks.every(({ input }) => input.disabled), true, mode); assert.equal(frame.summary.listeners.get("click")?.size ?? 0, 0, mode);
    frame.tasks[0].input.checked = true; frame.tasks[0].input.emit("change"); assert.equal(f.calls.length, 0, mode); assert.equal(f.cm.state.sliceDoc(), original, mode); assert.equal(undo(f.cm), false);
  }
});

test("live preview adopted callouts keep the closing-window synthetic task guard even while geometry stays visible", async t => {
  const f = await liveCalloutFixture(t), frame = f.mounted.frame, original = f.cm.state.sliceDoc(), adopted = f.createDocument();
  adopted.adopt(f.cm.dom); for (const observer of f.observers) observer.flush(); const input = frame.tasks[0].input;
  input.checkVisibility = () => true; input.getClientRects = () => [{}];
  for (const mode of ["collapsed", "inert"]) {
    frame.outer.classList.toggle("is-collapsed", mode === "collapsed"); frame.body.inert = mode === "inert"; input.checked = true; input.emit("change");
    assert.equal(input.checked, false); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.length, 0); assert.equal(undo(f.cm), false);
  }
});

test("live preview rich callout genuine ReadingView refresh rebinds fresh renderer tasks and retires original identities", async t => {
  const f = await liveCalloutFixture(t), previous = f.mounted.frame, reading = previous.record.reading, original = f.cm.state.sliceDoc();
  reading.refresh = true; reading.render(liveQuote, "Fixture.md"); await Promise.resolve(); await Promise.resolve();
  const next = f.frames.at(-1), oldInput = previous.tasks[0].input, input = next.tasks[0].input;
  assert.notEqual(next.section, previous.section); assert.equal(oldInput.disabled, true); assert.equal(oldInput.dataset.liveQuoteTask, undefined);
  assert.equal(input.disabled, false); oldInput.checked = true; oldInput.emit("change"); assert.equal(f.calls.length, 0);
  const from = Number(input.dataset.liveQuoteTask); input.checked = true; input.emit("change");
  assert.equal(f.cm.state.sliceDoc(), original.slice(0, from + 1) + "x" + original.slice(from + 2));
  assert.equal(undo(f.cm), true); assert.equal(f.cm.state.sliceDoc(), original);
});

test("live preview rich callout cached renderer calls cannot adopt plugin replacements or resurrect a destroyed widget", async t => {
  const f = await liveCalloutFixture(t), previous = f.mounted.frame, reading = previous.record.reading, input = previous.tasks[0].input, original = f.cm.state.sliceDoc();
  const replacement = f.create("input"); replacement.type = "checkbox"; replacement.dataset.liveQuoteTask = input.dataset.liveQuoteTask;
  input.remove(); previous.tasks[0].item.append(replacement); for (const observer of f.observers) observer.flush();
  reading.render(liveQuote, "Fixture.md"); await Promise.resolve();
  assert.equal(f.frames.length, 1, "same-section cached render cannot bless a plugin-created input");
  replacement.checked = true; replacement.emit("change"); assert.equal(f.calls.length, 0); assert.equal(f.cm.state.sliceDoc(), original);
  f.mounted.widget.destroy(f.mounted.host); reading.refresh = true; reading.render(liveQuote, "Fixture.md");
  assert.equal(f.frames.length, 1, "a retained renderer reference cannot restart a destroyed preview's work");
});

test("live preview rich callout retained ReadingView refresh cannot capture a replacement non-Markdown owner", async t => {
  const f = await liveCalloutFixture(t), previous = f.mounted.frame, reading = previous.record.reading, original = f.cm.state.sliceDoc();
  f.leaf.view = { getViewType: () => "empty" };
  reading.refresh = true; assert.doesNotThrow(() => reading.render(liveQuote, "Fixture.md"));
  await Promise.resolve(); for (const observer of f.observers) observer.flush();
  assert.equal(f.frames.length, 1, "the original Markdown owner is fixed for the widget lifetime");
  assert.equal(previous.tasks[0].input.disabled, true); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.calls.length, 0);
});

test("live preview rich callout initial rendering survives the session update-listener lag while mutations require full source agreement", async t => {
  const f = await liveCalloutFixture(t, { initialSessionText: "Previous session snapshot" });
  assert.equal(f.frames.length, 1, "CM toDOM renders its exact current document before the session listener synchronizes");
  const input = f.mounted.frame.tasks[0].input, original = f.cm.state.sliceDoc();
  assert.equal(f.mounted.host.contains(f.mounted.frame.section), true); assert.ok(input.dataset.liveQuoteTask);
  input.checked = true; input.emit("change"); assert.equal(input.checked, false); assert.equal(f.calls.length, 0); assert.equal(f.cm.state.sliceDoc(), original);
  f.syncSession(); input.checked = true; input.emit("change");
  const from = Number(input.dataset.liveQuoteTask); assert.equal(f.cm.state.sliceDoc(), original.slice(0, from + 1) + "x" + original.slice(from + 2));
});

test("live preview rich callout task edit and Undo remount before session synchronization without losing the rich section", async t => {
  const f = await liveCalloutFixture(t, { ending: "\r\n", initialSessionText: "Previous session snapshot" });
  assert.equal(f.frames.length, 1); f.syncSession();
  const original = f.cm.state.sliceDoc(), caret = f.cm.state.selection.toJSON();
  f.mounted.frame.tasks[0].input.checked = true; f.mounted.frame.tasks[0].input.emit("change");
  const changed = f.cm.state.sliceDoc(); assert.notEqual(changed, original); assert.equal(f.session.text, original);
  await f.mount(); assert.equal(f.mounted.host.contains(f.mounted.frame.section), true, "new Text remounts render before onChange/session.edit");
  const changedInput = f.mounted.frame.tasks[0].input; assert.equal(changedInput.checked, true);
  changedInput.checked = false; changedInput.emit("change"); assert.equal(changedInput.checked, true); assert.equal(f.cm.state.sliceDoc(), changed, "pending model synchronization still refuses another write");
  f.syncSession(); assert.equal(undo(f.cm), true); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(f.session.text, changed);
  await f.mount(); assert.equal(f.mounted.host.contains(f.mounted.frame.section), true, "Undo's toDOM phase also retains the rich section");
  const undoneInput = f.mounted.frame.tasks[0].input; assert.equal(undoneInput.checked, false); assert.ok(undoneInput.dataset.liveQuoteTask);
  f.syncSession(); undoneInput.checked = true; undoneInput.emit("change"); assert.equal(f.cm.state.sliceDoc(), changed); assert.deepEqual(f.cm.state.selection.toJSON(), caret);
});

test("live preview rich callout legitimate renderer refresh survives transient session text lag without blessing foreign owners", async t => {
  const f = await liveCalloutFixture(t, { initialSessionText: "Previous session snapshot" });
  assert.equal(f.frames.length, 1); f.syncSession();
  const previous = f.mounted.frame, reading = previous.record.reading, original = f.cm.state.sliceDoc();
  f.session.text = "Transient pre-listener text"; reading.refresh = true; reading.render(liveQuote, "Fixture.md"); await Promise.resolve(); await Promise.resolve();
  const next = f.frames.at(-1); assert.notEqual(next.section, previous.section); assert.equal(previous.tasks[0].input.disabled, true);
  const input = next.tasks[0].input; assert.ok(input.dataset.liveQuoteTask); input.checked = true; input.emit("change"); assert.equal(f.cm.state.sliceDoc(), original); assert.equal(input.checked, false);
  f.syncSession(); const frames = f.frames.length, session = f.owner.session; f.owner.session = { ...f.session };
  reading.refresh = true; reading.render(liveQuote, "Fixture.md"); assert.equal(f.frames.length, frames, "a different session identity is still refused");
  f.owner.session = session; input.checked = true; input.emit("change"); assert.notEqual(f.cm.state.sliceDoc(), original);
});

test("live preview rich callout lifetime clears its original ReadingView once and releases only owned control attributes", async t => {
  const f = await liveCalloutFixture(t), first = f.mounted, input = first.frame.tasks[0].input;
  input.setAttribute("aria-label", "Plugin label"); first.widget.destroy(first.host); first.widget.destroy(first.host);
  assert.equal(first.frame.record.clears, 1); assert.equal(input.disabled, true); assert.equal(input.dataset.liveQuoteTask, undefined); assert.equal(input.getAttribute("aria-label"), "Plugin label");
  const selection = f.cm.state.selection.toJSON(); await f.mount();
  assert.notEqual(f.mounted.frame.tasks[0].input, input); input.checked = true; input.emit("change");
  assert.equal(f.calls.length, 0); assert.deepEqual(f.cm.state.selection.toJSON(), selection);
  const outside = f.cm.state.update({ changes: { from: f.cm.state.doc.length, insert: "Changed" } }).state, widgets = [];
  f.api.livePreviewDecorations(outside, f.context).between(0, outside.doc.length, (_from, _to, value) => { if (value.spec.widget?.source === liveQuote) widgets.push(value.spec.widget); });
  assert.equal(f.mounted.widget.eq(widgets[0]), false, "unchanged callout source remounts when its containing CM document changes");
});

test("word counts distinguish numeric groups, letter runs and apostrophe/hyphen punctuation", () => {
  assert.equal(countWords("alpha beta.gamma 1,234.5 42abc don't l'esprit rock\u2019n\u2019roll co-op --- '\u2019 \u{1f600}"), 11);
  assert.equal(countWords(" \r\n\t# * _ \u{1f600}"), 0);
});

test("word counts preserve native mixed numeric/letter tokens and individual CJK/kana boundaries", () => {
  // The original 1.15.1 worker and real footer agree on these exact unselected files.
  for (const [text, expected] of [
    ["42abc", 1], ["abc42", 1], ["one1,234.5two", 1],
    ["42-abc 42'abc 42\u2019abc", 3], ["abc.42 42.abc abc,42 42,abc", 8], ["\u4e2d\u658742abc\u304b\u306a", 5],
  ]) assert.equal(countWords(text), expected, JSON.stringify(text));
});

test("word counts use individual CJK/kana and Tibetan letters, grouped Korean/Tamil and no emoji words", () => {
  assert.equal(countWords("\u4e2d\u6587 \u65e5\u672c\u8a9e \u304b\u306a \u30ab\u30bf\u30ab\u30ca \ud55c\uae00 \u0ba4\u0bae\u0bbf\u0bb4\u0bcd \u0f56\u0f7c\u0f51 \u{1f600}"), 15);
  assert.equal(countWords("\u03bb caf\u00e9 \u{1f680}"), 2);
});

test("word counts scan oversized letter and numeric runs without recursive regex stack growth", () => {
  assert.equal(countWords("x".repeat(8 * 1024 * 1024 + 1024)), 1);
  assert.equal(countWords("1,".repeat(1024 * 1024) + "1"), 1);
  assert.equal(countWords("\u03bb".repeat(1024 * 1024)), 1);
  assert.equal(countWords("x1.2".repeat(2 * 1024 * 1024 + 256)), 1);
});

test("bounded word scanning matches numeric/letter alternation and separate individual-script characters", () => {
  const individual = /[\u0f00\u0f40-\u0f47\u0f49-\u0f6c\u0f88-\u0f8c\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff\u4e00-\u9fd5]/u;
  const grouped = `(?:(?!${individual.source})(?=[\\u0000-\\uffff])\\p{L}|[-'\\u2019\\u0b80-\\u0bff])`;
  const reference = new RegExp(`(?:[0-9]+(?:[.,][0-9]+)*|${grouped})+|${individual.source}`, "gu");
  const alphabet = ["a", "Z", "0", "7", ".", ",", "-", "'", "\u2019", " ", "_", "\n", "\u03bb", "\u4e2d", "\u304b", "\u0ba4", "\u0301", "\u{1f600}", "\u{20000}"];
  let seed = 17;
  for (let sample = 0; sample < 512; sample++) {
    let text = "";
    for (let index = 0; index < 64; index++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      text += alphabet[seed % alphabet.length];
    }
    assert.equal(countWords(text), [...text.matchAll(reference)].length, JSON.stringify(text));
  }
});

test("word counts: supported Unicode variants and characterized gaps (no native-equivalence claim)", () => {
  // Supported: precomposed letters, Hebrew/Arabic/Thai/Greek runs, ligature letters, CRLF/CR separators.
  assert.equal(countWords("caf\u00e9 \u05e9\u05dc\u05d5\u05dd \u0645\u0631\u062d\u0628\u0627 \u0e44\u0e17\u0e22 \u03bb"), 5);
  assert.equal(countWords("one\r\ntwo\rthree\u2028four"), 4);
  assert.equal(countWords("\u00c0\u00c9"), 1);
  // Characterized gaps: combining marks split runs and supplementary-plane ideographs are not counted.
  // These document current behavior only; native equivalence for them is unverified.
  assert.equal(countWords("e\u0301te\u0301"), 2);
  assert.equal(countWords("\u0939\u093f\u0928\u094d\u0926\u0940"), 3);
  assert.equal(countWords("\u{20000}\u{20001}"), 0);
  assert.equal(countWords("a\u200bb"), 2);
});

test("composition appends/prepends bodies, merges structured metadata and retains BOM, CRLF and distinct exact numeric tokens", () => {
  const target = "\ufeff---\r\n# Retain this comment\r\ncount: 9007199254740993\r\nlist: [9007199254740992, keep]\r\nobject: { retained: true }\r\nempty: false\r\n---\r\nOriginal\r\n";
  const incoming = "---\r\nlist: [9007199254740993, keep, added]\r\nobject: null\r\nempty: null\r\nnested: { source: true }\r\n---\r\nInserted\r\n";
  const result = insertMarkdown(target, incoming);
  assert.ok(result.startsWith("\ufeff---\r\n"));
  assert.ok(!/(?<!\r)\n/.test(result));
  assert.match(result, /# Retain this comment/);
  assert.match(result, /count: 9007199254740993/);
  assert.match(result, /list: \[ 9007199254740992, keep, 9007199254740993, added \]/);
  assert.deepEqual(parseMarkdown(result).frontmatter.object, { retained: true });
  assert.equal(parseMarkdown(result).frontmatter.empty, null);
  assert.deepEqual(parseMarkdown(result).frontmatter.nested, { source: true });
  assert.ok(result.endsWith("---\r\nOriginal\r\n\r\nInserted\r\n"));
  assert.equal(insertMarkdown("Original\n", "Inserted", "prepend"), "Inserted\n\nOriginal\n");
  assert.equal(insertMarkdown("Original\n\n", "\nInserted"), "Original\n\n\nInserted");
  const fresh = insertMarkdown("", "---\r\ncount: 9007199254740993\r\n---\r\nBody\r\n");
  assert.ok(fresh.startsWith("---\r\n"));
  assert.ok(!/(?<!\r)\n/.test(fresh));
  assert.match(fresh, /count: 9007199254740993/);
});

test("composition headings include their children, exclude frontmatter/code and use raw CRLF selection boundaries", () => {
  const text = "---\r\ntitle: Keep\r\n---\r\n# Before\r\n\r\n## Move\r\nBody Ω\r\n\r\n### Child\r\nNested\r\n\r\n## Stay\r\n```md\r\n# Not a heading\r\n```\r\n";
  const section = composerHeading(text, 5);
  assert.equal(section.heading, "Move");
  assert.equal(section.from, text.indexOf("## Move"));
  assert.equal(text.slice(section.from, section.to), "## Move\r\nBody Ω\r\n\r\n### Child\r\nNested");
  assert.equal(composerHeading(text, 13), null);
  assert.equal(composerHeading(text, 1), null);
  const last = composerHeading(text, 11);
  assert.equal(last.to, text.length);
  assert.equal(composerHeading("Underlined\r\n==========\r\nLast", 0).to, "Underlined\r\n==========\r\nLast".length);
});

test("composer template substitution is literal and one-pass, and a missing content slot is appended", () => {
  assert.equal(composerTemplate("{{newTitle}} $&", "{{newTitle}} / {{fromTitle}}\n{{content}}", "$`source", "$& target"), "$& target / $`source\n{{newTitle}} $&");
  assert.equal(composerTemplate("Text", "# {{newTitle}}", "Source", "Target"), "# Target\n\nText");
  assert.equal(composerTemplate("\ufeffText\r\n", "", "Source", "Target"), "\ufeffText\r\n");
  const properties = composerTemplate("---\r\nprecise: 9007199254740993\r\ntags: [source]\r\n---\r\nBody", "---\ntags: [template]\nfrom: '{{fromTitle}}'\n---\n# {{newTitle}}\n{{content}}", "Source", "Target");
  assert.match(properties, /precise: 9007199254740993/);
  assert.deepEqual(parseMarkdown(properties).frontmatter.tags, ["source", "template"]);
  assert.equal(parseMarkdown(properties).frontmatter.from, "Source");
  assert.ok(properties.endsWith("# Target\r\nBody"));
  assert.equal((properties.match(/^---/gm) ?? []).length, 2);
});

test("selection extraction carries reference/image and transitive footnote definitions without changing surrounding source", () => {
  const text = "Before\r\n[Note][note] ![Image][image] [^first]\r\nAfter\r\n\r\n[note]: Target.md \"Title\"\r\n[image]: Assets/image.png\r\n\r\n[^first]: Footnote [^second] and [Note][note]\r\n[^second]: Nested footnote\r\n";
  const from = text.indexOf("[Note]");
  const to = text.indexOf("\r\nAfter");
  const fragment = composerFragment(text, from, to);
  assert.ok(fragment.startsWith(text.slice(from, to) + "\r\n\r\n"));
  assert.match(fragment, /\[note\]: Target.md "Title"/);
  assert.match(fragment, /\[image\]: Assets\/image.png/);
  assert.match(fragment, /\[\^first\]: Footnote \[\^second\]/);
  assert.match(fragment, /\[\^second\]: Nested footnote/);
  assert.equal((fragment.match(/\[note\]:/g) ?? []).length, 1);
  assert.ok(!fragment.includes("Before") && !fragment.includes("\r\nAfter"));
  assert.ok(!/(?<!\r)\n/.test(fragment));
  assert.throws(() => composerFragment("Text", -1, 2), /nonempty selection/);
  assert.throws(() => composerFragment("Missing [^unknown]", 0, 18), /missing or duplicate footnote/);
});

test("composition refuses invalid YAML, unsafe inserted aliases and conflicting reference/footnote definitions", () => {
  assert.throws(() => insertMarkdown("Original", "---\nx: [bad\n---\nText"), /YAML|flow|expected/i);
  assert.throws(() => insertMarkdown("Original", "---\nx: &value One\ny: *value\n---\nText"), /aliases\/anchors/);
  assert.throws(() => insertMarkdown("[ref]: First.md", "[ref]: Second.md"), /conflicting reference-link/);
  assert.throws(() => insertMarkdown("[^ref]: First", "[^ref]: Second"), /conflicting footnote/);
});

test("composition relocates relative links and preserves original self references when content is copied", () => {
  const files = ["Notes/Source.md", "Notes/Related.md", "Assets/space image.png", "Deep/Folder/Target.md"].map(path => ({ path }));
  const text = "[Related](Related.md) ![Image](../Assets/space%20image.png) [[#Stay]]";
  const moved = relocateMarkdownLinks(text, parseMarkdown(text), files, "Notes/Source.md", "Deep/Folder/Target.md");
  assert.equal(moved, "[Related](../../Notes/Related.md) ![Image](../../Assets/space%20image.png) [[Notes/Source#Stay]]");
  const self = "[[Source#Moved]] [[#Stay]]";
  assert.equal(rewriteFileLinks(self, parseMarkdown(self), files, "Notes/Source.md", "Notes/Source.md", "Deep/Folder/Target.md"), "[[Deep/Folder/Target#Moved]] [[#Stay]]");
  assert.equal(fileLinktext([...files, { path: "Other/Target.md" }], "Deep/Folder/Target.md", "Notes/Source.md"), "Deep/Folder/Target");
});

function linkPreferenceFixture(paths, preferences = {}, readOnly = false) {
  const settings = { newLinkFormat: "shortest", useMarkdownLinks: false, ...preferences }, texts = new Map(), opened = [];
  const vault = new Vault(async () => {}, undefined, key => settings[key]);
  vault.setSnapshot({
    root: "link-preferences-fixture", name: "Link preferences", readOnly,
    files: paths.map(path => {
      const name = path.split("/").at(-1), dot = name.lastIndexOf(".");
      return { path, name, basename: name.slice(0, dot), extension: name.slice(dot + 1), stat: { ctime: 1, mtime: 1, size: 0 } };
    }),
  });
  const app = {
    vault, changingVault: false, switcherEnabled: true, bookmarksEnabled: false,
    switcherSettings: { showExistingOnly: true, showAttachments: true, showAllFileTypes: false },
    workspace: { sessions: new Map(), getRecentFiles: () => [], viewTypeForExtension: extension => extension === "png" ? "image" : extension === "canvas" ? "canvas" : null },
    core: {
      state: () => ({ settings: app.switcherSettings }),
      isEnabled: id => id === "bookmarks" ? app.bookmarksEnabled : app.switcherEnabled,
      getEnabledPluginById: id => id === "bookmarks" && app.bookmarksEnabled ? app.bookmarks : null,
      run: async callback => callback(),
    },
    openFile: async (path, newTab) => { opened.push([path, newTab]); },
  };
  app.metadataCache = new MetadataCache(app);
  app.metadataCache.getFileCache = file => texts.has(file.path) ? parseMarkdown(texts.get(file.path)) : null;
  app.fileManager = new FileManager(app);
  app.bookmarks = new Bookmarks(app);
  return { app, settings, texts, opened, items: () => DesktopUI.prototype.switcherItems.call({ app }) };
}

test("configured link formats retain exact targets with extensions and root-shadowing paths", () => {
  const files = ["Target.md", "Notes/Source.md", "Notes/Target.md", "Sub/Target.md", "Notes/Sub/Target.md", "Assets/image.png"].map(path => ({ path }));
  assert.equal(fileLinktext(files, "Notes/Sub/Target.md", "Notes/Source.md", true, "relative"), "./Sub/Target");
  assert.equal(fileLinktext(files, "Target.md", "Notes/Source.md", true, "absolute"), "/Target");
  assert.equal(fileLinktext(files, "Assets/image.png", "Notes/Source.md", true, "relative"), "../Assets/image.png");
  assert.equal(fileLinktext(files, "Assets/image.png", "Notes/Source.md", false, "absolute"), "Assets/image.png");
  for (const format of ["shortest", "relative", "absolute"]) {
    for (const path of files.map(file => file.path)) {
      for (const omit of [true, false]) {
        const text = fileLinktext(files, path, "Notes/Source.md", omit, format);
        assert.equal(createLinkResolver(files)(text, "Notes/Source.md").file.path, path);
      }
    }
  }
  assert.throws(() => fileLinktext(files, "Target.md", "Notes/Source.md", true, "unknown"), /new-link format/);
});

test("generated Markdown and wiki links honor imported formats, real fragments and escaped labels", () => {
  const { app, settings } = linkPreferenceFixture(["Notes/Source.md", "Deep/Target.md", "Other/Target.md", "Assets/space (é)% #.png"]);
  const target = app.vault.getFileByPath("Deep/Target.md"), source = "Notes/Source.md";
  assert.equal(app.fileManager.generateMarkdownLink(target, source), "[[Deep/Target]]");
  settings.newLinkFormat = "relative";
  assert.equal(app.metadataCache.fileToLinktext(target, source), "../Deep/Target");
  assert.equal(app.fileManager.generateMarkdownLink(target, source, "#Heading", "Caption"), "[[../Deep/Target#Heading|Caption]]");
  settings.useMarkdownLinks = true;
  assert.equal(app.fileManager.generateMarkdownLink(target, source, "#Heading", "Caption [kept]"), "[Caption \\[kept\\]](../Deep/Target.md#Heading)");
  settings.newLinkFormat = "absolute";
  assert.equal(app.fileManager.generateMarkdownLink(target, source), "[Target](Deep/Target.md)");
  const image = app.vault.getFileByPath("Assets/space (é)% #.png");
  const link = app.fileManager.generateMarkdownLink(image, source, "#^block", "Image [one]");
  assert.equal(link, "[Image \\[one\\]](Assets/space%20%28%C3%A9%29%25%20%23.png#%5Eblock)");
  const reference = parseMarkdown(link).links[0];
  assert.equal(linkDestination(app.vault.getFiles(), reference, source).file, image);
  assert.equal(parseLinktext(reference.link, true).subpath, "#^block");
  assert.equal(app.fileManager.generateMarkdownLink(app.vault.getFileByPath(source), source, "#Same note"), "[Source](#Same%20note)");
  settings.useMarkdownLinks = false;
  assert.equal(app.fileManager.generateMarkdownLink(app.vault.getFileByPath(source), source, "#Same note"), "[[#Same note]]");
});

test("link generation refuses invalid supported preferences without changing them", () => {
  const { app, settings } = linkPreferenceFixture(["Source.md", "Target.md"]);
  const file = app.vault.getFileByPath("Target.md");
  settings.newLinkFormat = null;
  assert.throws(() => app.metadataCache.fileToLinktext(file, "Source.md"), /new-link format/);
  assert.throws(() => app.fileManager.generateMarkdownLink(file, "Source.md"), /new-link format/);
  assert.equal(settings.newLinkFormat, null);
  delete settings.newLinkFormat;
  settings.useMarkdownLinks = "yes";
  assert.equal(app.metadataCache.fileToLinktext(file, "Source.md"), "Target");
  assert.throws(() => app.fileManager.generateMarkdownLink(file, "Source.md"), /must be a Boolean/);
  assert.equal(settings.useMarkdownLinks, "yes");
  delete settings.useMarkdownLinks;
  assert.equal(app.fileManager.generateMarkdownLink(file, "Source.md"), "[[Target]]");
  assert.throws(() => app.fileManager.generateMarkdownLink(file, "Source.md", {}), /must be text/);
});

test("read-only link APIs remain pure and reject foreign or replaced file identities", () => {
  const { app } = linkPreferenceFixture(["Source.md", "Target.md"], { useMarkdownLinks: true }, true);
  const file = app.vault.getFileByPath("Target.md"), snapshot = () => app.vault.getFiles().map(entry => [entry.path, { ...entry.stat }]), before = snapshot();
  assert.equal(app.metadataCache.fileToLinktext(file, "Source.md", false), "Target.md");
  assert.equal(app.fileManager.generateMarkdownLink(file, "Source.md"), "[Target](Target.md)");
  assert.deepEqual(snapshot(), before);
  const foreign = new TFile({}, { path: file.path, basename: file.basename, extension: file.extension, stat: file.stat });
  assert.throws(() => app.fileManager.generateMarkdownLink(foreign, "Source.md"), /not in the selected vault/);
  app.vault.setSnapshot({ root: "replacement-fixture", name: "Replacement", files: [] });
  assert.throws(() => app.metadataCache.fileToLinktext(file, "Source.md"), /not in the selected vault/);
  assert.throws(() => app.fileManager.generateMarkdownLink(file, "Source.md"), /not in the selected vault/);
});

test("Quick switcher aliases retain distinct file owners and literal names without duplicating one alias", async () => {
  const { app, texts, opened, items } = linkPreferenceFixture(["Notes/First.md", "Other/Second.md", "image.png", "unsupported.xyz"]);
  texts.set("Notes/First.md", '---\naliases: ["Shared alias", "Shared alias", "<b>literal</b>", ""]\n---\nFirst\n');
  texts.set("Other/Second.md", "---\naliases: Shared alias\n---\nSecond\n");
  const results = items(), aliases = results.filter(item => item.alias === "Shared alias");
  assert.deepEqual(aliases.map(item => item.path), ["Notes/First.md", "Other/Second.md"]);
  assert.equal(new Set(aliases.map(item => item.id)).size, 2);
  assert.ok(results.some(item => item.alias === "<b>literal</b>" && item.name === "<b>literal</b>"));
  assert.ok(results.some(item => item.path === "image.png"));
  assert.ok(!results.some(item => item.path === "unsupported.xyz"));
  await aliases[1].action(true);
  assert.deepEqual(opened, [["Other/Second.md", "tab"]]);
  assert.equal(app.vault.getFiles().length, 4);
});

test("obsolete Quick switcher aliases and file owners cannot open changed or disabled vault targets", async () => {
  const { app, texts, opened, items } = linkPreferenceFixture(["First.md"]);
  texts.set("First.md", "---\naliases: Original alias\n---\n");
  const results = items(), alias = results.find(item => item.alias), file = results.find(item => !item.alias);
  texts.set("First.md", "---\naliases: Replacement alias\n---\n");
  await assert.rejects(alias.action(false), /alias changed/);
  app.switcherEnabled = false;
  await assert.rejects(file.action(false), /no longer available/);
  app.switcherEnabled = true;
  app.vault.setSnapshot({ root: "foreign-fixture", name: "Other vault", files: [] });
  await assert.rejects(file.action(false), /no longer available/);
  assert.deepEqual(opened, []);
});

test("Quick switcher read-only targets preserve split/window intent and recheck actual registered viewer changes", async () => {
  const { app, items, opened } = linkPreferenceFixture(["First.md", "plugin.custom", "unsupported.xyz"], {}, true);
  let custom = "third-party-view";
  app.workspace.viewTypeForExtension = extension => extension === "custom" ? custom : null;
  const rows = items(), note = rows.find(row => row.path === "First.md"), viewer = rows.find(row => row.path === "plugin.custom");
  assert.ok(viewer); assert.ok(!rows.some(row => row.path === "unsupported.xyz"));
  await note.action("split"); await viewer.action("window"); assert.deepEqual(opened, [["First.md", "split"], ["plugin.custom", "window"]]);
  custom = null; await assert.rejects(viewer.action("tab"), /no longer available/); assert.equal(opened.length, 2);
  assert.equal(app.vault.readOnly, true); assert.deepEqual(app.vault.getFiles().map(file => file.path), ["First.md", "plugin.custom", "unsupported.xyz"]);
});

test("Quick switcher unresolved suggestions deduplicate globally while retaining the first exact creation owner", () => {
  const { app, items } = linkPreferenceFixture(["A.md", "B.md"]); app.switcherSettings.showExistingOnly = false;
  app.metadataCache.getDocument = path => ({ outgoing: [{ destination: null, link: { link: "Missing", kind: "wiki" } }, { destination: null, link: { link: path + " other", kind: "wiki" } }] });
  const rows = items().filter(row => row.unresolved !== undefined);
  assert.deepEqual(rows.map(row => row.unresolved), ["Missing", "A.md other", "B.md other"]); assert.equal(rows[0].detail, "Unresolved link in A.md");
});

test("Quick switcher keeps recent-file order separate from aliases, unresolved links and bookmark suggestions", () => {
  const { app, texts, items } = linkPreferenceFixture(["First.md", "Last.md", "board.canvas", "image.png"]);
  texts.set("First.md", "---\naliases: Shared alias\n---\n");
  app.workspace.getRecentFiles = () => ["Last.md", "missing.md", "First.md"];
  app.bookmarksEnabled = true;
  app.bookmarks.document = { version: "v1", data: { items: [{ type: "file", path: "First.md", title: "Saved first" }] } };
  const results = items(), recent = results.filter(item => item.recent !== undefined).sort((a, b) => a.recent - b.recent);
  assert.deepEqual(recent.map(item => item.path), ["Last.md", "First.md"]);
  assert.ok(results.some(item => item.alias) && results.some(item => item.bookmark !== undefined));
  assert.ok(results.filter(item => item.alias || item.bookmark !== undefined).every(item => item.recent === undefined));
  app.switcherSettings.showAttachments = false;
  assert.ok(items().some(item => item.path === "board.canvas"), "Registered Canvas documents are not hidden by attachment visibility.");
  assert.ok(!items().some(item => item.path === "image.png"));
});

test("Quick switcher searches nested bookmark titles and dispatches actual bookmarked files with new-tab intent", async () => {
  const { app, items, opened } = linkPreferenceFixture(["First.md", "image.png", "board.canvas"]);
  const data = { future: { retained: true }, items: [{ type: "group", title: "<Work>", items: [
    { type: "file", path: "First.md", title: "Important" },
    { type: "group", title: "Nested", items: [
      { type: "search", query: "tag:#todo", title: "Find work" },
      { type: "graph", title: "Saved graph", options: { search: "path:Work" } },
      { type: "folder", path: "", title: "Vault folder" },
      { type: "url", url: "https://example.invalid/", title: "Site" },
    ] },
    { type: "file", path: "missing.md", title: "Missing file" },
    { type: "file", path: "image.png", title: "Hidden image" },
    { type: "file", path: "missing.md", subpath: "#Point", title: "Missing point" },
  ] }] };
  app.bookmarks.document = { version: "v1", data };
  app.bookmarksEnabled = true;
  app.switcherSettings.showAttachments = false;
  const before = structuredClone(data), results = items().filter(item => item.bookmark !== undefined);
  assert.deepEqual(results.map(item => item.name), ["<Work>/Important", "<Work>/Nested/Find work", "<Work>/Nested/Saved graph", "<Work>/Nested/Vault folder", "<Work>/Nested/Site", "<Work>/Missing point"]);
  assert.equal(results[1].detail, "tag:#todo");
  await results[0].action(true);
  assert.deepEqual(opened, [["First.md", "tab"]]);
  await assert.rejects(results.at(-1).action(false), /bookmarked file is missing/);
  assert.deepEqual(data, before);
});

test("obsolete Quick switcher bookmarks reject changed documents, in-place targets, disabled owners and replacement files", async () => {
  const { app, items, opened } = linkPreferenceFixture(["First.md", "Other.md"]);
  const item = { type: "file", path: "First.md", title: "Saved" };
  app.bookmarks.document = { version: "v1", data: { items: [item] } };
  app.bookmarksEnabled = true;
  const result = () => items().find(item => item.bookmark !== undefined);
  let stale = result();
  app.bookmarks.document.version = "v2";
  await assert.rejects(stale.action(false), /bookmark result changed/);
  stale = result(); item.path = "Other.md";
  await assert.rejects(stale.action(false), /bookmark result changed/);
  stale = result(); app.bookmarksEnabled = false;
  await assert.rejects(stale.action(false), /bookmark result changed/);
  app.bookmarksEnabled = true; stale = result(); app.bookmarks.document.data.items = [];
  await assert.rejects(stale.action(false), /bookmark result changed/);
  app.bookmarks.document.data.items = [item]; stale = result();
  app.vault.setSnapshot({ root: "replacement-fixture", name: "Other", files: [] });
  await assert.rejects(stale.action(false), /bookmark result changed/);
  assert.deepEqual(opened, []);
});

test("extraction retargets only moved heading/block links and safely merges references into an already existing destination", () => {
  const files = ["Notes/Source.md", "Deep/Target.md", "Incoming.md"].map(path => ({ path }));
  const text = "---\r\nrelated: \"[[Source#Moved]]\"\r\ncount: 9007199254740993\r\n---\r\n[[Source]] [[Source#Moved|Caption]] [[Source#Stay]] [[Source#^block]] [Heading](Notes/Source.md#Moved)\r\n";
  const updated = rewriteSectionLinks(text, parseMarkdown(text), files, "Incoming.md", "Notes/Source.md", "Deep/Target.md", ["#Moved", "#^block"]);
  assert.equal(parseMarkdown(updated).frontmatter.related, "[[Deep/Target#Moved]]");
  assert.ok(updated.includes("[[Source]] [[Deep/Target#Moved|Caption]] [[Source#Stay]] [[Deep/Target#^block]] [Heading](./Deep/Target.md#Moved)"), updated);
  assert.match(updated, /count: 9007199254740993/);
  assert.ok(!/(?<!\r)\n/.test(updated));
  const fragment = "[[#Moved]] [[#Stay]]";
  assert.equal(rewriteSectionLinks(fragment, parseMarkdown(fragment), files, "Notes/Source.md", "Notes/Source.md", "Deep/Target.md", ["#Moved"], "Deep/Target.md"), "[[#Moved]] [[Notes/Source#Stay]]");
  const merge = "[[Source]] [[Target]]";
  assert.equal(rewriteFileLinks(merge, parseMarkdown(merge), files, "Incoming.md", "Notes/Source.md", "Deep/Target.md"), "[[Deep/Target]] [[Target]]");
});

test("moving content refuses unresolved relative wiki, Markdown, image, reference and property targets instead of changing their future location", () => {
  const files = ["Notes/Source.md", "Deep/Target.md"].map(path => ({ path }));
  for (const text of [
    "[[Missing]]", "[[../Missing#Heading|Keep caption]]", "[Missing](./Missing.md)",
    "![Missing](Assets/Missing.png)", "[Missing][ref]\n\n[ref]: ../Missing.md",
    '---\nrelated: "[[Missing]]"\n---\nBody',
  ]) {
    assert.throws(() => relocateMarkdownLinks(text, parseMarkdown(text), files, "Notes/Source.md", "Deep/Target.md"), /Resolve this unresolved link/);
    assert.throws(() => rewriteFileLinks(text, parseMarkdown(text), files, "Notes/Source.md", "Notes/Source.md", "Deep/Target.md"), /Resolve this unresolved link/);
    assert.equal(relocateMarkdownLinks(text, parseMarkdown(text), files, "Notes/Source.md", "Notes/Other.md"), text);
  }
});

test("moving content preserves explicit missing vault-root targets and external URLs while refusing malformed relative URLs", () => {
  const files = ["Notes/Source.md", "Deep/Target.md"].map(path => ({ path }));
  const text = '[[/Future#Heading|Caption]] ![Future](/Assets/Missing.png) [External](https://example.invalid/bad%XX)\n---\n';
  assert.equal(relocateMarkdownLinks(text, parseMarkdown(text), files, "Notes/Source.md", "Deep/Target.md"), text);
  const invalid = "[Malformed](bad%XX.md)";
  assert.throws(() => relocateMarkdownLinks(invalid, parseMarkdown(invalid), files, "Notes/Source.md", "Deep/Target.md"), /Correct invalid URL encoding/);
  assert.equal(relocateMarkdownLinks(invalid, parseMarkdown(invalid), files, "Notes/Source.md", "Notes/Other.md"), invalid);
});

test("slides split only on top-level Markdown thematic breaks, not frontmatter, Setext headings, nested rules or code", () => {
  const source = "\ufeff---\r\ntitle: Deck\r\n---\r\n# First\r\n\r\nSetext\r\n------\r\n\r\n> Quote\r\n>\r\n> ---\r\n\r\n```md\r\n---\r\n```\r\n\r\n---\r\n\r\n# Second\r\n\r\n***\r\n\r\n# Third\r\n\r\n___\r\n";
  const slides = markdownSlides(source);
  assert.equal(slides.length, 3);
  assert.match(slides[0], /^# First\r\n/);
  assert.match(slides[0], /Setext\r\n------/);
  assert.match(slides[0], /> ---/);
  assert.match(slides[0], /```md\r\n---\r\n```/);
  assert.match(slides[1], /# Second/);
  assert.match(slides[2], /# Third/);
  assert.deepEqual(markdownSlides("---\n---\n\n"), [""]);
  assert.deepEqual(markdownSlides(""), [""]);
});

test("slides retain document-wide link reference definitions in each independently rendered slide", () => {
  const slides = markdownSlides("# First\n\n[Next][note]\n\n---\n\n# Second\n\n[note]: Target.md \"A note\"\n");
  assert.equal(slides.length, 2);
  assert.match(slides[0], /\[Next\]\[note\]/);
  assert.match(slides[0], /\[note\]: Target\.md "A note"/);
  assert.match(slides[1], /# Second/);
});

test("legacy Markdown conversion handles selected Roam and Bear syntax while preserving raw CRLF, Unicode and unrelated text", () => {
  const source = "\ufeff# Heading\r\n#topic #123 #[[Two words]] #日本語 #topic/sub, foo#keep \\#escaped\r\n^^a highlight^^ ::Bear text:: ^^ invalid^^ ::invalid ::\r\n- {{[[TODO]]}} work\r\n- {{[[DONE]]}} done\r\n`^^raw code^^`\r\nUnrelated Ω text.\r\n";
  const result = convertMarkdownFormats(source, ["roam-tags", "roam-highlights", "roam-todos", "bear-highlights"]);
  assert.equal(result.content, "\ufeff# Heading\r\n[[topic]] #123 [[Two words]] [[日本語]] [[topic/sub]], foo#keep \\#escaped\r\n==a highlight== ==Bear text== ^^ invalid^^ ::invalid ::\r\n- [ ] work\r\n- [x] done\r\n`==raw code==`\r\nUnrelated Ω text.\r\n");
  assert.equal(result.replacements, 9);
  assert.deepEqual(convertMarkdownFormats(source, []), { content: source, replacements: 0 });
  assert.equal(convertMarkdownFormats(source, ["roam-todos"]).content, source.replace("{{[[TODO]]}}", "[ ]").replace("{{[[DONE]]}}", "[x]"));
});

test("numeric legacy links use resolved destinations, distinguish link and alias modes and leave unresolved IDs intact", () => {
  const source = "[[20200101]] and [[404]] and [[20200101|Keep caption]].\r\n";
  const resolve = id => id === "20200101" ? { link: "Folder/20200101 Topic", title: "20200101 Topic" } : null;
  assert.equal(convertMarkdownFormats(source, ["zettelkasten-links"], resolve).content, "[[Folder/20200101 Topic]] and [[404]] and [[20200101|Keep caption]].\r\n");
  assert.equal(convertMarkdownFormats(source, ["zettelkasten-aliases"], resolve).content, "[[Folder/20200101 Topic|Topic]] and [[404]] and [[20200101|Keep caption]].\r\n");
  assert.throws(() => convertMarkdownFormats(source, ["zettelkasten-links"], () => { throw new Error("Ambiguous numeric target"); }), /Ambiguous/);
  assert.throws(() => convertMarkdownFormats(source, ["zettelkasten-links"], () => ({ link: "Invalid#filename", title: "Title" })), /safely/);
});

test("legacy frontmatter migration preserves original precision, anchors, comments, BOM and exact Markdown body", () => {
  const body = "# Body\r\n\r\nUnrelated text and ^^untouched^^.\r\n";
  const source = "\ufeff---\r\n# Keep comment\r\nAlias: First name, Second name\r\ntag: one two,three\r\ncssclass: first second\r\nprecise: 9007199254740993\r\nvalue: &keep { child: yes }\r\ncopy: *keep\r\n---\r\n" + body;
  const result = convertMarkdownFormats(source, ["frontmatter"]);
  const properties = parseMarkdown(result.content).frontmatter;
  assert.deepEqual(properties.aliases, ["First name", "Second name"]);
  assert.deepEqual(properties.tags, ["one", "two", "three"]);
  assert.deepEqual(properties.cssclasses, ["first", "second"]);
  assert.equal(properties.Alias, undefined);
  assert.ok(result.content.startsWith("\ufeff---\r\n"));
  assert.ok(result.content.endsWith("---\r\n" + body));
  assert.match(result.content, /# Keep comment\r\n/);
  assert.match(result.content, /precise: 9007199254740993\r\n/);
  assert.match(result.content, /&keep/);
  assert.match(result.content, /\*keep/);
  assert.equal(result.replacements, 6);
  assert.deepEqual(convertMarkdownFormats(result.content, ["frontmatter"]), { content: result.content, replacements: 0 });
  assert.deepEqual(convertMarkdownFormats(body, ["frontmatter"]), { content: body, replacements: 0 });
});

test("legacy migration rejects malformed, case-ambiguous and unsafe aliased properties without returning rewritten data", () => {
  assert.throws(() => convertMarkdownFormats("---\nalias: A\nalias: B\n---\nBody", ["frontmatter"]), /unique/);
  assert.throws(() => convertMarkdownFormats("---\nAliases: A\naliases: B\n---\nBody", ["frontmatter"]), /case-ambiguous/);
  assert.throws(() => convertMarkdownFormats("---\naliases: &value A\ncopy: *value\n---\nBody", ["frontmatter"]), /alias/i);
  assert.throws(() => convertMarkdownFormats("Unchanged", ["unknown"]), /unknown Markdown conversion/);
  const source = "---\nalias: Keep singular\naliases: [Existing]\n---\nBody";
  assert.deepEqual(convertMarkdownFormats(source, ["frontmatter"]), { content: source, replacements: 0 });
});

test("client saves and metadata observations deliver one event without losing no-op writes or external version transitions", async t => {
  const runtime = fileURLToPath(new URL("../.runtime/", import.meta.url));
  await mkdir(runtime, { recursive: true });
  const directory = await mkdtemp(join(runtime, "event-tests-"));
  let client;
  try {
    const outfile = join(directory, "client.mjs");
    await build({
      stdin: {
        contents: 'export { Vault } from "./client/vault"; export { MetadataCache } from "./client/metadata"; export { configureBrowserHost } from "./client/contracts";',
        resolveDir: fileURLToPath(new URL("../", import.meta.url)),
      },
      outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent",
    });
    client = await import(pathToFileURL(outfile).href);
  } finally {
    await rm(directory, { recursive: true });
  }
  const { Vault, MetadataCache, configureBrowserHost } = client;
  let content = "AAAA";
  let revision = 1;
  let observeBeforeAcknowledgement = false;
  let present = true;
  let attachment = null;
  const file = () => ({ path: "Note.md", name: "Note.md", basename: "Note", extension: "md", stat: { ctime: 1, mtime: 1, size: content.length } });
  const document = () => ({ file: file(), content, version: content });
  const snapshot = () => ({ root: "fixture", name: "Fixture", files: [...(present === true ? [file()] : []), ...(attachment ? [attachment] : [])], plugins: [], folders: present === "folder" ? ["Note.md"] : [] });
  const app = {
    workspace: { sessions: new Map(), acceptExternalDocuments() {} },
    dotNet: { async invokeMethodAsync() {} },
    async notifyEditor() {},
  };
  configureBrowserHost({
    async request(path, method, body) {
      const route = new URL(path, "http://fixture.invalid").pathname;
      let value;
      if (route === "/api/binary" && method === "POST") {
        attachment = { path: body.path, name: "Image.png", basename: "Image", extension: "png", stat: { ctime: 1, mtime: ++revision, size: Buffer.from(body.base64, "base64").length } };
        value = { root: "fixture", file: attachment, version: body.base64 };
        if (observeBeforeAcknowledgement) {
          await app.metadataCache.refresh();
        }
      } else if (route === "/api/file" && method === "PUT") {
        content = body.content;
        revision++;
        value = document();
        if (observeBeforeAcknowledgement) {
          await app.metadataCache.refresh();
        }
      } else if (route === "/api/file") {
        value = document();
      } else if (route === "/api/vault") {
        value = snapshot();
      } else if (route === "/api/metadata/documents") {
        value = { root: "fixture", revision, documents: present === true ? [document()] : [], errors: [] };
      } else if (route === "/api/vault/revision") {
        value = { root: "fixture", revision };
      } else {
        throw new Error("Unexpected fixture request: " + path);
      }
      return { status: 200, value: structuredClone(value) };
    },
  });
  app.vault = new Vault(async () => {});
  app.vault.setSnapshot(snapshot());
  app.metadataCache = new MetadataCache(app);
  t.after(() => app.metadataCache.pause());
  await app.metadataCache.initialize("fixture");
  app.metadataCache.resume();
  const events = [];
  for (const name of ["create", "modify", "delete"]) {
    app.vault.on(name, file => events.push(`${name}:${file.path}`));
  }
  await app.vault.modify(app.vault.getAbstractFileByPath("Note.md"), "BBBB");
  await app.metadataCache.refresh();
  assert.deepEqual(events.splice(0), ["modify:Note.md"], "local write plus index observation must not duplicate the notification");
  observeBeforeAcknowledgement = true;
  await app.vault.modify(app.vault.getAbstractFileByPath("Note.md"), "CCCC");
  assert.deepEqual(events.splice(0), ["modify:Note.md"], "an observation arriving before the write acknowledgement must also count once");
  await app.vault.modify(app.vault.getAbstractFileByPath("Note.md"), "CCCC");
  await app.vault.modify(app.vault.getAbstractFileByPath("Note.md"), "CCCC");
  assert.deepEqual(events.splice(0), ["modify:Note.md", "modify:Note.md"], "successful explicit writes are not suppressed just because content/stat values match");
  for (const value of ["AAAA", "CCCC"]) {
    content = value;
    revision++;
    await app.metadataCache.refresh();
    assert.equal(app.metadataCache.getDocument("Note.md").text, value);
  }
  assert.deepEqual(events.splice(0), ["modify:Note.md", "modify:Note.md"], "A-B-A external changes remain visible even with unchanged size/timestamps");
  present = false;
  await app.metadataCache.refresh();
  present = true;
  await app.metadataCache.refresh();
  assert.deepEqual(events.splice(0), ["delete:Note.md", "create:Note.md"], "recreating a deleted path must not reuse its acknowledgement");
  present = "folder";
  await app.metadataCache.refresh();
  present = true;
  await app.metadataCache.refresh();
  assert.deepEqual(events.splice(0), ["delete:Note.md", "create:Note.md", "delete:Note.md", "create:Note.md"], "replacing a file with a folder and back must balance both entities and clear the file's acknowledgement");
  observeBeforeAcknowledgement = false;
  await app.vault.createBinary("Image.png", new Uint8Array([0, 255, 1]).buffer);
  await app.metadataCache.refresh();
  assert.deepEqual(events.splice(0), ["create:Image.png"], "binary creation plus a later index observation counts once");
  attachment.stat = { ...attachment.stat, mtime: ++revision, size: 7 };
  await app.vault.refresh();
  await app.metadataCache.refresh();
  assert.deepEqual(events.splice(0), ["modify:Image.png"], "an inventory refresh must not consume an external attachment modification");
  await app.metadataCache.refresh();
  assert.deepEqual(events.splice(0), [], "unchanged attachments do not emit repeated modifications");
  attachment = null;
  revision++;
  await app.vault.refresh();
  await app.metadataCache.refresh();
  assert.deepEqual(events.splice(0), ["delete:Image.png"], "an inventory refresh must not consume an external attachment deletion");
  observeBeforeAcknowledgement = true;
  await app.vault.createBinary("Image.png", new Uint8Array([1, 255, 0]).buffer);
  await app.metadataCache.refresh();
  assert.deepEqual(events, ["create:Image.png"], "an attachment observed before its binary-write acknowledgement also counts once");
});

test("metadata retains raw CRLF/UTF-16 positions, heading levels, aliases, embeds and block targets", () => {
  const content = [
    "---",
    "tags: [frontmatter, project/nested]",
    'related: "[[Target|Property alias]]"',
    "---",
    "# First `heading`",
    "",
    "Setext heading",
    "--------------",
    "",
    "Emoji \u{1f680} [[Target#A heading|Alias]] ![[image.png]]",
    "",
    "A paragraph ^block-id",
    "",
  ].join("\r\n");
  const cache = parseMarkdown(content);
  assert.deepEqual(cache.errors, []);
  assert.deepEqual(cache.headings.map(({ heading, level }) => ({ heading, level })), [
    { heading: "First `heading`", level: 1 }, { heading: "Setext heading", level: 2 },
  ]);
  const link = cache.links[0];
  assert.equal(link.link, "Target#A heading");
  assert.equal(link.displayText, "Alias");
  assert.equal(link.position.start.offset, content.indexOf("[[Target#"));
  assert.deepEqual(link.position.start, { line: 9, ch: 9, offset: content.indexOf("[[Target#") });
  assert.equal(content.slice(link.targetPosition.start.offset, link.targetPosition.end.offset), "Target#A heading");
  assert.equal(cache.embeds[0].link, "image.png");
  assert.equal(cache.frontmatterLinks[0].link, "Target");
  assert.deepEqual(cache.frontmatterLinks[0].propertyPath, ["related"]);
  assert.deepEqual(allTags(cache), ["#frontmatter", "#project/nested"]);
  assert.equal(resolveSubpath(cache, "#First heading").start.line, 4);
  assert.equal(resolveSubpath(cache, "#^block-id").start.line, 11);
  assert.equal(resolveSubpath(cache, "#absent"), null);
});

test("Setext metadata strips only actual heading underlines with zero through three spaces and keeps raw resolver positions", () => {
  for (const ending of ["\n", "\r\n"]) for (const indent of ["", " ", "  ", "   "]) for (const [marker, level] of [["======", 1], ["------", 2]]) {
    const content = ["\ufeff---", "status: Keep λ 😀", "---", "", "  Parent λ 😀", indent + marker + " \t", "", "### Child Ω", "", "Keep original body.", ""].join(ending);
    const cache = parseMarkdown(content), heading = cache.headings[0];
    assert.deepEqual(cache.headings.map(({ heading, level }) => ({ heading, level })), [{ heading: "Parent λ 😀", level }, { heading: "Child Ω", level: 3 }]);
    assert.deepEqual(heading.position.start, { line: 4, ch: 2, offset: content.indexOf("Parent") });
    assert.equal(heading.position.end.line, 5); assert.ok(content.slice(heading.position.start.offset, heading.position.end.offset).includes(indent + marker));
    assert.equal(resolveSubpath(cache, "#PARENT λ 😀").start.offset, content.indexOf("Parent"));
    assert.equal(resolveSubpath(cache, "#Parent λ 😀#Child Ω").start.offset, content.indexOf("### Child Ω"));
    const actual = [];
    markdownLanguage.parser.parse(content).iterate({ enter(node) { if (node.name === "SetextHeading" + level && node.node.parent?.name === "Document" && node.from >= cache.frontmatterPosition.end.offset) actual.push([node.from, node.to]); } });
    assert.deepEqual(actual, [[heading.position.start.offset, heading.position.end.offset]], "metadata offsets must remain the actual raw syntax-node span");
  }
});

test("multiline Setext titles resolve without underline text and four-space code or container text is not promoted", () => {
  const content = "\ufeffFirst λ\r\nsecond 😀\r\n   ======\r\n\r\n## Child Ω\r\n";
  const cache = parseMarkdown(content);
  assert.equal(cache.headings[0].heading, "First λ second 😀");
  assert.equal(resolveSubpath(cache, "#First λ second 😀#Child Ω").start.offset, content.indexOf("## Child Ω"));
  for (const text of ["    Parent\n    ======\n", "Parent\n    ======\n", "```md\nParent\n======\n```\n", "Parent\n  ==-==\n"]) {
    assert.deepEqual(parseMarkdown(text).headings, []); assert.equal(resolveSubpath(parseMarkdown(text), "#Parent"), null);
  }
  for (const text of ["> Parent\n> ======\n", "- Parent\n  ======\n"]) {
    const documentHeadings = [];
    markdownLanguage.parser.parse(text).iterate({ enter(node) { if (/SetextHeading[12]/.test(node.name) && node.node.parent?.name === "Document") documentHeadings.push(node.from); } });
    assert.deepEqual(documentHeadings, [], "quote/list syntax never becomes a document-level Setext ancestor");
  }
});

test("metadata excludes code, comments, escaped markup and numeric tags, including false headings", () => {
  const content = [
    "# Real [[Target]]",
    "\\[[Escaped]] \\#escaped #real/nested #123",
    "`[[Inline]] #inline`",
    "```markdown",
    "# False",
    "[[Fenced]] #fenced",
    "[^fake]: Hidden",
    "```",
    "",
    "    [[Indented]] #indented",
    "",
    "<!-- [[Comment]] #comment",
    "# Also not a heading",
    "-->",
    "[Display](Target.md#Section) ![Image](image.png)",
    "[Web](https://example.invalid/) [Email](mailto:test@example.invalid)",
    "",
  ].join("\n");
  const cache = parseMarkdown(content);
  assert.deepEqual(cache.headings.map(entry => entry.heading), ["Real [[Target]]"]);
  assert.deepEqual(cache.links.map(entry => entry.link), ["Target", "Target.md#Section"]);
  assert.deepEqual(cache.embeds.map(entry => entry.link), ["image.png"]);
  assert.deepEqual(allTags(cache), ["#real/nested"]);
  assert.deepEqual(cache.footnotes, []);
});

test("footnote definitions, multiline contents and multiple references have navigable positions", () => {
  const content = "One [^alpha] and two [^alpha].\r\n\r\n[^alpha]: Definition [[Target]]\r\n    continuation #tag\r\n\r\nNext paragraph.";
  const cache = parseMarkdown(content);
  assert.deepEqual(cache.footnoteRefs.map(reference => reference.id), ["alpha", "alpha"]);
  assert.equal(cache.footnotes.length, 1);
  assert.equal(cache.footnotes[0].content, "Definition [[Target]]\ncontinuation #tag");
  assert.equal(cache.footnotes[0].position.start.line, 2);
  assert.equal(cache.footnotes[0].position.end.line, 3);
  assert.equal(cache.links[0].link, "Target");
  assert.deepEqual(allTags(cache), ["#tag"]);
  assert.equal(content.slice(cache.footnoteRefs[1].position.start.offset, cache.footnoteRefs[1].position.end.offset), "[^alpha]");
});

test("Markdown reference links share the actual definition destination range", () => {
  const content = "[One][ref] and [Two][ref].\n\n[ref]: <Folder/Target%20note.md#Heading> \"Title\"\n";
  const cache = parseMarkdown(content);
  assert.equal(cache.links.length, 2);
  assert.deepEqual(cache.links.map(entry => entry.link), ["Folder/Target%20note.md#Heading", "Folder/Target%20note.md#Heading"]);
  assert.deepEqual(cache.links[0].targetPosition, cache.links[1].targetPosition);
  const { start, end } = cache.links[0].targetPosition;
  assert.equal(content.slice(start.offset, end.offset), "Folder/Target%20note.md#Heading");
});

test("YAML edits preserve comments, unknown structured properties, CRLF and the exact Markdown body", () => {
  const body = "\r\n# Body\r\n[[Target]]\r\n";
  const content = "---\r\n# keep me\r\ntitle: Old\r\nunknown: { nested: [one, two] }\r\ntags:\r\n  - project/nested\r\n---\r\n" + body;
  assert.equal(updateFrontmatter(content, () => {}), content);
  const updated = updateFrontmatter(content, properties => { properties.title = "New"; properties.complete = true; });
  assert.ok(updated.includes("# keep me\r\n"));
  assert.ok(!/(?<!\r)\n/.test(updated));
  assert.equal(updated.slice(updated.indexOf("---\r\n", 4) + 5), body);
  const cache = parseMarkdown(updated);
  assert.equal(cache.frontmatter.title, "New");
  assert.equal(cache.frontmatter.complete, true);
  assert.deepEqual(cache.frontmatter.unknown, { nested: ["one", "two"] });
  assert.deepEqual(cache.frontmatter.tags, ["project/nested"]);
  const removed = updateFrontmatter(updated, properties => { delete properties.title; });
  assert.ok(!Object.hasOwn(parseMarkdown(removed).frontmatter, "title"));
  assert.ok(removed.endsWith(body));
});

test("invalid or duplicate YAML is reported and never overwritten by a property edit", () => {
  for (const content of ["---\nkey: [broken\n---\n# Body\n", "---\nkey: one\nkey: two\n---\n# Body\n", "---\nkey: value\n"]) {
    assert.ok(parseMarkdown(content).errors.length > 0);
    assert.throws(() => updateFrontmatter(content, properties => { properties.title = "No write"; }));
  }
  const created = updateFrontmatter("# Body\n", properties => { properties.tags = ["created"]; });
  assert.equal(parseMarkdown(created).frontmatter.tags[0], "created");
  assert.ok(created.endsWith("# Body\n"));
});

test("YAML aliases cannot make link extraction or unchanged property editing recurse forever", () => {
  const content = "---\nrelated: &related\n  note: '[[Target]]'\n  self: *related\ncopy: *related\n---\nBody\n";
  const cache = parseMarkdown(content);
  assert.deepEqual(cache.errors, []);
  assert.equal(cache.frontmatterLinks.length, 1);
  assert.equal(cache.frontmatterLinks[0].link, "Target");
  assert.equal(updateFrontmatter(content, () => {}), content);
  const updated = updateFrontmatter(content, properties => { properties.title = "Safe"; });
  assert.equal(parseMarkdown(updated).frontmatter.title, "Safe");
});

test("property renaming retains original numeric literals, YAML anchors/comments and exact CRLF body while rejecting collisions", () => {
  const body = "\r\n# Untouched body\r\n\r\n[[Target]] \u03bb\r\n";
  const original = "---\r\n# keep heading\r\namount: 9007199254740993 # keep inline\r\nfraction: 0.1234567890123456789\r\nshared: &original {keep: true}\r\ncopy: *original\r\n---\r\n" + body;
  const updated = renameFrontmatterProperty(original, "AMOUNT", "renamed");
  assert.match(updated, /renamed: 9007199254740993 # keep inline/);
  assert.match(updated, /fraction: 0\.1234567890123456789/);
  assert.match(updated, /shared: &original/);
  assert.match(updated, /copy: \*original/);
  assert.ok(updated.includes("# keep heading\r\n"));
  assert.ok(updated.endsWith(body));
  assert.ok(!/(?<!\r)\n/.test(updated));
  assert.equal(renameFrontmatterProperty(original, "missing", "other"), original);
  assert.throws(() => renameFrontmatterProperty(original, "amount", "fraction"), /already exists/);
  assert.throws(() => renameFrontmatterProperty("---\nstatus: one\nSTATUS: two\n---\nBody\n", "status", "state"), /multiple case variants/);
});

test("editing an anchored scalar cannot silently change a different property", () => {
  const original = "---\nstatus: &status old\nmirror: *status\n---\nBody\n";
  assert.throws(() => updateFrontmatter(original, value => { value.status = "new"; }), /YAML aliases/);
  assert.equal(parseMarkdown(original).frontmatter.mirror, "old");
  assert.throws(() => renameFrontmatterProperty("---\n&name status: old\nmirror: *name\n---\nBody\n", "status", "state"), /YAML aliases/);
});

test("nested edits retain cyclic YAML aliases and exact numeric tokens instead of expanding a rounded copy", () => {
  const original = "---\r\nsettings: &settings\r\n  title: old\r\n  precise: 9007199254740993 # exact\r\n  self: *settings\r\nmirror: *settings\r\n---\r\nExact body\r\n";
  const updated = updateFrontmatter(original, properties => { properties.settings.title = "new"; });
  assert.match(updated, /title: new/);
  assert.match(updated, /precise: 9007199254740993 # exact/);
  assert.match(updated, /self: \*settings/);
  assert.match(updated, /mirror: \*settings/);
  assert.ok(updated.endsWith("---\r\nExact body\r\n"));
  const properties = parseMarkdown(updated).frontmatter;
  assert.equal(properties.settings, properties.mirror);
  assert.equal(properties.settings.self, properties.settings);
});

test("ordinary and nested property edits retain untouched exact numeric tokens, including moved sequence entries", () => {
  const original = "---\r\ntitle: Old\r\namount: 9007199254740993 # integer\r\nunknown:\r\n  fraction: 0.1234567890123456789 # fraction\r\n  enabled: false\r\nsequence: [remove, 9007199254740995, 0.1234567890123456789]\r\nchange: 1.2500\r\n---\r\n\r\n# Exact body\r\n";
  const updated = updateFrontmatter(original, properties => {
    properties.title = "New";
    properties.unknown.enabled = true;
    properties.sequence.shift();
    properties.change = 2.5;
  });
  assert.match(updated, /amount: 9007199254740993 # integer/);
  assert.match(updated, /fraction: 0\.1234567890123456789 # fraction/);
  assert.match(updated, /sequence: \[ 9007199254740995, 0\.1234567890123456789 \]/);
  assert.equal(parseMarkdown(updated).frontmatter.unknown.enabled, true);
  assert.equal(parseMarkdown(updated).frontmatter.change, 2.5);
  assert.ok(updated.endsWith("---\r\n\r\n# Exact body\r\n"));
});

test("link resolution handles relative paths, encoded Markdown links, same-note anchors and ambiguous basenames", () => {
  const files = ["Root.md", "Folder/Source.md", "Folder/Target.md", "Other/Target.md", "Folder/space note.md", "image.png", "One/Duplicate.md", "Two/Duplicate.md"].map(path => ({ path }));
  const resolve = createLinkResolver(files);
  assert.equal(resolve("Target", "Folder/Source.md").file.path, "Folder/Target.md");
  assert.equal(resolve("../Root#Heading", "Folder/Source.md").file.path, "Root.md");
  assert.equal(resolve("#Heading", "Folder/Source.md").file.path, "Folder/Source.md");
  assert.equal(resolve("space%20note.md#Heading", "Folder/Source.md", true).file.path, "Folder/space note.md");
  assert.equal(resolve("/image.png", "Folder/Source.md").file.path, "image.png");
  assert.equal(resolve("Duplicate", "Root.md").ambiguous, true);
  assert.deepEqual(resolve("Duplicate", "Root.md").candidates.map(file => file.path), ["One/Duplicate.md", "Two/Duplicate.md"]);
  assert.equal(resolve("../../outside", "Folder/Source.md"), null);
  assert.equal(resolve("https://example.invalid", "Root.md"), null);
  assert.equal(resolve("Missing", "Root.md"), null);
  assert.throws(() => resolve("bad%XX.md", "Root.md", true), URIError);
  assert.deepEqual(parseLinktext("Target.md#^block", true), { path: "Target.md", subpath: "#^block" });
  assert.equal(relativeVaultPath("Folder/Source.md", "Other/Target.md"), "../Other/Target.md");
  const cache = parseMarkdown("[Target](space%20note.md#Heading)");
  assert.equal(linkDestination(files, cache.links[0], "Folder/Source.md").file.path, "Folder/space note.md");
});

test("file rename reference planning retains captions, headings, blocks, shared definitions, precise YAML and non-link text", () => {
  const files = ["Folder/Source.md", "Folder/Target.md", "Assets/image.png"].map(path => ({ path }));
  const original = [
    "---", 'related: "[[Target#^block|Property caption]]"', "amount: 9007199254740993 # exact", "---", "",
    "[[Target#Section|Wiki caption]] [Markdown caption](Target.md#Section \"Keep title\")",
    "[One][shared] and [Two][shared].", "", '[shared]: Target.md#Section "Reference title"', "",
    "![[Assets/image.png]] [[Missing]] `[[Target]]` Plain Target is unchanged.", "",
  ].join("\r\n");
  const updated = rewriteFileLinks(original, parseMarkdown(original), files, "Folder/Source.md", "Folder/Target.md", "Archive/New.md");
  assert.match(updated, /\[\[Archive\/New#Section\|Wiki caption\]\]/);
  assert.match(updated, /\[Markdown caption\]\(\.\.\/Archive\/New\.md#Section "Keep title"\)/);
  assert.match(updated, /\[shared\]: \.\.\/Archive\/New\.md#Section "Reference title"/);
  assert.equal(parseMarkdown(updated).frontmatter.related, "[[Archive/New#^block|Property caption]]");
  assert.match(updated, /amount: 9007199254740993 # exact/);
  assert.ok(updated.includes("![[Assets/image.png]] [[Missing]] `[[Target]]` Plain Target is unchanged."));
  assert.ok(!/(?<!\r)\n/.test(updated));
});

test("moving a note repairs its relative attachment/note links, keeps same-note anchors and rejects affected ambiguous links", () => {
  const files = ["Folder/Source.md", "Folder/Target.md", "Assets/space image.png"].map(path => ({ path }));
  const original = "[Target](Target.md#Heading) ![Image](../Assets/space%20image.png) [Self](#Heading)\n";
  const updated = rewriteFileLinks(original, parseMarkdown(original), files, "Folder/Source.md", "Folder/Source.md", "Archive/Deep/Moved.md");
  assert.equal(updated, "[Target](../../Folder/Target.md#Heading) ![Image](../../Assets/space%20image.png) [Self](#Heading)\n");
  const ambiguous = ["Source.md", "One/Duplicate.md", "Two/Duplicate.md"].map(path => ({ path }));
  assert.throws(() => rewriteFileLinks("[[Duplicate]]", parseMarkdown("[[Duplicate]]"), ambiguous, "Source.md", "One/Duplicate.md", "Renamed.md"), /ambiguous link/);
});

test("position conversion uses raw UTF-16 offsets without normalizing Windows newlines", () => {
  const content = "A\u{1f680}\r\nSecond\r\nLast";
  const position = sourcePositions(content);
  assert.deepEqual(position(content.indexOf("Second"), content.length), {
    start: { line: 1, ch: 0, offset: 5 }, end: { line: 2, ch: 4, offset: content.length },
  });
});

test("outgoing targets include property links and embeds in source order, deduplicate destinations and retain distinct subpaths", () => {
  const content = [
    "---", 'related: "[[Target#Heading]]"', "---",
    "[[Target#Heading|Alias]] [same](Target.md#Heading) [[Target#^block]]",
    "![[pixel.png]] [[Missing]] [[Missing#Heading]] [broken](bad%XX.md)",
    "[web](https://example.invalid/) `[[Ignored]]`",
  ].join("\n");
  const files = ["Source.md", "Target.md", "pixel.png"].map(path => ({ path }));
  const resolve = createLinkResolver(files);
  const links = outgoingLinks(parseMarkdown(content), (reference, source) => resolve(reference.link, source, reference.kind === "markdown" || reference.kind === "reference"), "Source.md");
  assert.deepEqual(links.map(link => [link.destination?.path ?? null, link.target?.path ?? null, link.target?.subpath ?? null, link.occurrences]), [
    ["Target.md", "Target", "#Heading", 3],
    ["Target.md", "Target", "#^block", 1],
    ["pixel.png", "pixel.png", "", 1],
    [null, "Missing", "", 1],
    [null, "Missing", "#Heading", 1],
    [null, null, null, 1],
  ]);
  assert.match(links.at(-1).error, /Invalid URL encoding/);
  assert.equal(links[0].reference.kind, "frontmatter");
  const mixed = outgoingLinks(parseMarkdown("[[bad%XX.md]] [invalid](bad%XX.md)"), (reference, source) => resolve(reference.link, source, reference.kind === "markdown"), "Source.md");
  assert.equal(mixed.length, 2, "A malformed URI must not disable a separate valid wiki target with the same literal name.");
  assert.equal(mixed[0].error, null);
  assert.match(mixed[1].error, /Invalid URL encoding/);
});

test("unlinked outgoing mentions match note names and aliases without treating code, links, frontmatter or word fragments as mentions", () => {
  const text = [
    "---", "title: Target", "---",
    "Target and Alias. Targeted should not match. \u4e2d\u6587.",
    "[[Target]] [Alias](Target.md) `Target Alias`",
    "```", "Target Alias", "```", "<!-- Target -->", "\\Alias",
  ].join("\n");
  const files = [
    { path: "Source.md", basename: "Source", cache: null },
    { path: "Target.md", basename: "Target", cache: parseMarkdown("---\naliases: [Alias, Target]\n---\n") },
    { path: "Unicode.md", basename: "\u4e2d\u6587", cache: null },
  ];
  const mentions = outgoingMentions(text, parseMarkdown(text), "Source.md", files);
  assert.deepEqual(mentions.map(mention => [mention.path, mention.matches.map(match => text.slice(match.from, match.to))]), [
    ["Target.md", ["Target", "Alias"]], ["Unicode.md", ["\u4e2d\u6587"]],
  ]);
});

test("missing linked-note paths stay inside the vault and cannot overwrite an attachment or create a hidden/reserved file", () => {
  for (const [link, path] of [
    ["New note#Heading", "New note.md"], ["Folder/New.md", "Folder/New.md"],
    ["./New", "Folder/New.md"], ["../New", "New.md"], ["/Root note", "Root note.md"],
    ["space%20note.md", "space note.md"],
  ]) {
    assert.equal(newLinkedNotePath(parseLinktext(link, link.includes("%")), "Folder/Source.md"), path);
  }
  for (const link of ["../../outside", ".obsidian/private", ".hidden", "CON", "Folder/NUL.md", "Bad?.md", "image.png", "#Heading", "https://example.invalid"]) {
    assert.throws(() => newLinkedNotePath(parseLinktext(link), "Folder/Source.md"), /cannot|valid|attachments/i, link);
  }
});
