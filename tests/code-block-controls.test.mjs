import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, controls, ReadingView, MarkdownPreviewRenderer, registerCodeBlockProcessor;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime", "code-block-controls-tests-"));
  const actualControls = join(root, "client/code-block-controls.ts").replaceAll("\\", "/");
  const fixturePlugin = { name: "code-control-inert-dom", setup(builder) {
    builder.onResolve({ filter: /^\.\/code-block-controls$/ }, args => args.importer.endsWith("reading.ts")
      ? { path: "bounded-reading-writer", namespace: "code-control-fixture" } : undefined);
    builder.onResolve({ filter: /^(?:dompurify|\.\/(?:dom|icons|callout-styles|mermaid-renderer|note-embed|base-embed|plugin))$/ }, args => ({ path: args.path, namespace: "code-control-fixture" }));
    builder.onLoad({ filter: /.*/, namespace: "code-control-fixture" }, args => ({ resolveDir: root, contents: args.path === "bounded-reading-writer"
      ? `export * from ${JSON.stringify(actualControls)};import {mountCodeBlockControl as mount} from ${JSON.stringify(actualControls)};export const mountCodeBlockControl=options=>mount({...options,writeText:source=>globalThis.codeControlsFixture.writeText(source)});`
      : {
        dompurify: "export default {sanitize:html=>globalThis.codeControlsFixture.sanitize(html)};",
        "./dom": "export const reportError=error=>{globalThis.codeControlsFixture.errors.push(error)};export const element=()=>{throw Error('Unexpected workspace UI in isolated code control fixture')};",
        "./icons": "export const icon=name=>{const svg=document.createElement('svg');svg.setAttribute('data-icon',name);svg.setAttribute('aria-hidden','true');return svg};export const iconButton=()=>{throw Error('Unexpected workspace toolbar in isolated code control fixture')};",
        "./callout-styles": "export const defaultCalloutIcon=()=>\"lucide-pencil\";export const observeCalloutStyles=()=>()=>{};",
        "./mermaid-renderer": "export const mountMermaid=(host,source)=>{host.className='mermaid';host.textContent='Rendered diagram';return ()=>{}};",
        "./note-embed": "export class NoteEmbed{};export const newEmbedScope=()=>({depth:0,chain:[],budget:{used:0}});",
        "./base-embed": "export class BaseEmbed{constructor(options){this.ready=Promise.resolve();options.host.textContent='Rendered base';}dispose(){return Promise.resolve()}};",
        "./plugin": "export class Component{};export class MarkdownRenderChild extends Component{};",
      }[args.path] }));
  } };
  const output = join(directory, "controls.mjs");
  await build({ entryPoints: [actualControls], outfile: output, bundle: true, format: "esm", platform: "node", packages: "external", logLevel: "silent", plugins: [fixturePlugin] });
  controls = await import(pathToFileURL(output).href);
  const readingOutput = join(directory, "reading.mjs");
  await build({ stdin: { contents: 'export {ReadingView} from "./client/reading";export {MarkdownPreviewRenderer,registerCodeBlockProcessor} from "./client/markdown-postprocessors";', resolveDir: root }, outfile: readingOutput, bundle: true, format: "esm", platform: "node", packages: "external", logLevel: "silent", plugins: [fixturePlugin] });
  ({ ReadingView, MarkdownPreviewRenderer, registerCodeBlockProcessor } = await import(pathToFileURL(readingOutput).href));
});
after(async () => {
  if (directory) {
    assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/code-block-controls-tests-[^/]+$/);
    await rm(directory, { recursive: true });
  }
});

class Node {
  constructor(document, tag, text) { this.ownerDocument = document; this.tagName = tag?.toUpperCase(); this.nodeType = tag ? 1 : 3; this.parentNode = null; this.childNodes = []; this.data = text ?? ""; this.attributes = new Map(); this.dataset = {}; this.listeners = new Map(); }
  get parentElement() { return this.parentNode; }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); }
  get childElementCount() { return this.children.length; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get firstElementChild() { return this.children[0] ?? null; }
  get isConnected() { return this.documentRoot || Boolean(this.parentNode?.isConnected); }
  get textContent() { return this.nodeType === 3 ? this.data : this.childNodes.map(node => node.textContent).join(""); }
  set textContent(text) { if (this.nodeType === 3) { this.data = text; } else { this.replaceChildren(this.ownerDocument.createTextNode(text)); } }
  get className() { return this.attributes.get("class") ?? ""; }
  set className(value) { this.attributes.set("class", value); }
  get classList() { const node = this; return {
    contains(name) { return node.className.split(/\s+/).includes(name); },
    add(...names) { node.className = [...new Set([...node.className.split(/\s+/).filter(Boolean), ...names])].join(" "); },
    toggle(name, force) { const on = force ?? !this.contains(name); const names = node.className.split(/\s+/).filter(value => value && value !== name); if (on) { names.push(name); } node.className = names.join(" "); return on; },
    [Symbol.iterator]() { return node.className.split(/\s+/).filter(Boolean)[Symbol.iterator](); },
  }; }
  setAttribute(name, value) { this.attributes.set(name, String(value)); if (name.startsWith("data-")) { this.dataset[name.slice(5).replace(/-([a-z])/g, (_all, letter) => letter.toUpperCase())] = String(value); } }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  append(...nodes) { for (const node of nodes) { if (node.tagName === "FRAGMENT") { this.append(...[...node.childNodes]); } else { node.remove(); node.parentNode = this; this.childNodes.push(node); } } }
  appendChild(node) { this.append(node); return node; }
  replaceChildren(...nodes) { for (const node of [...this.childNodes]) { node.remove(); } this.append(...nodes); }
  remove() { if (this.parentNode) { const siblings = this.parentNode.childNodes; siblings.splice(siblings.indexOf(this), 1); this.parentNode = null; } }
  replaceWith(node) { const parent = this.parentNode, index = parent.childNodes.indexOf(this); node.remove(); this.remove(); parent.childNodes.splice(index, 0, node); node.parentNode = parent; }
  contains(target) { return target === this || this.childNodes.some(node => node.contains(target)); }
  addEventListener(name, handler) { const handlers = this.listeners.get(name) ?? new Set(); handlers.add(handler); this.listeners.set(name, handlers); }
  removeEventListener(name, handler) { this.listeners.get(name)?.delete(handler); }
  click() { const event = { type: "click", target: this, button: 0, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} }; for (const handler of [...this.listeners.get("click") ?? []]) { handler(event); } return event; }
  querySelectorAll(selector) {
    const found = [], data = /^\[data-([a-z-]+)\]$/.exec(selector)?.[1]?.replace(/-([a-z])/g, (_all, letter) => letter.toUpperCase());
    const visit = node => { for (const child of node.children) {
      if (data && child.dataset[data] !== undefined || selector === "pre[data-source-line] > code" && child.tagName === "CODE" && child.parentElement?.tagName === "PRE" && child.parentElement.dataset.sourceLine !== undefined
        || selector === "pre > code" && child.tagName === "CODE" && child.parentElement?.tagName === "PRE" || selector === "button.copy-code-button" && child.classList.contains("copy-code-button")) { found.push(child); }
      visit(child);
    } }; visit(this); return found;
  }
  closest() { return null; }
  get outerHTML() {
    const encode = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
    if (this.nodeType === 3) { return encode(this.data); }
    const attrs = new Map(this.attributes);
    for (const [key, value] of Object.entries(this.dataset)) { attrs.set("data-" + key.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase()), value); }
    return "<" + this.tagName.toLowerCase() + [...attrs].map(([key, value]) => ` ${key}="${encode(value)}"`).join("") + ">" + this.childNodes.map(node => node.outerHTML).join("") + "</" + this.tagName.toLowerCase() + ">";
  }
}
function dom() {
  const observers = [], windowListeners = new Map(), document = { defaultView: {
    MutationObserver: class { constructor(callback) { this.callback = callback; observers.push(this); } observe() {} disconnect() { this.disconnected = true; } },
    addEventListener(name, callback) { windowListeners.set(name, callback); }, removeEventListener(name) { windowListeners.delete(name); },
  } };
  document.createElement = tag => new Node(document, tag);
  document.createTextNode = text => new Node(document, null, text);
  document.createDocumentFragment = () => document.createElement("fragment");
  document.createTreeWalker = root => { const nodes = []; const visit = node => { for (const child of node.children) { nodes.push(child); visit(child); } }; visit(root); return { nextNode: () => nodes.shift() ?? null }; };
  const root = document.createElement("div"); root.documentRoot = true;
  const owner = document.createElement("pre"); root.append(owner);
  return { document, root, owner, observers, windowListeners, notify() { for (const observer of [...observers]) { if (!observer.disconnected) { observer.callback(); } } } };
}
function boundWriter(expected, limit = 1, outcome = () => Promise.resolve()) {
  const calls = [];
  const writeText = source => { assert.equal(source, expected, "Only this synthetic fixture payload may reach the explicit writer."); assert.ok(calls.length < limit, "The clipboard fixture has a strict call bound."); calls.push(source); return outcome(calls.length); };
  return { calls, writeText };
}
function clock(t) {
  const originalSet = globalThis.setTimeout, originalClear = globalThis.clearTimeout, pending = new Map(); let next = 0;
  globalThis.setTimeout = (callback, ms) => { const id = ++next; pending.set(id, { callback, ms }); return id; };
  globalThis.clearTimeout = id => pending.delete(id);
  t.after(() => { globalThis.setTimeout = originalSet; globalThis.clearTimeout = originalClear; });
  return { pending, tick() { const tasks = [...pending]; pending.clear(); for (const [, { callback }] of tasks) { callback(); } } };
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };
function withDocument(t, document) { const previous = globalThis.document; globalThis.document = document; t.after(() => { if (previous === undefined) { delete globalThis.document; } else { globalThis.document = previous; } }); }
function mount(t, options = {}) { const fixture = dom(); withDocument(t, fixture.document); const writer = boundWriter("fixture source\r\n\n"); const control = controls.mountCodeBlockControl({ ...fixture, kind: "reading", source: "fixture source\r\n\n", current: () => true, writeText: writer.writeText, ...options }); t.after(() => control.dispose()); return { ...fixture, ...writer, ...control }; }

test("Reading copy drops exactly one presentation LF and preserves every other character", () => {
  for (const [input, output] of [["", ""], ["\n", ""], ["value", "value"], ["value\n", "value"], ["value\n\n", "value\n"], ["value\r\n", "value\r"], ["\tλ😀 <svg>&\n\n", "\tλ😀 <svg>&\n"]]) { assert.equal(controls.codeBlockCopySource(input), output); }
});

test("flair labels use language names and aliases without guessing from filename extensions", () => {
  for (const [language, label] of [["js", "JavaScript"], ["NODE", "JavaScript"], ["tsx", "TypeScript-JSX"], ["cs", "C#"], ["sh", "Shell"], ["yml", "YAML"], ["ini", "Properties files"], ["py", "py"], ["ps1", "ps1"], ["md", "md"], ["jsonc", "jsonc"], ["__proto__", "__proto__"], ["<svg/onload=fixture>", "<svg/onload=fixture>"], ["", ""]]) { assert.equal(controls.codeBlockLanguageLabel(language, "<html/>"), label); }
});

test("Reading copies its captured source and shows a bounded check icon after acknowledgement", async t => {
  const time = clock(t), f = mount(t), event = f.element.click();
  assert.equal(event.defaultPrevented, true); assert.equal(f.element.tagName, "BUTTON"); assert.equal(f.element.type, "button");
  await flush(); assert.deepEqual(f.calls, ["fixture source\r\n\n"]); assert.equal(f.element.dataset.copyState, "copied"); assert.equal(f.element.firstChild.getAttribute("data-icon"), "lucide-check");
  assert.equal([...time.pending.values()][0].ms, 1000); time.tick(); assert.equal(f.element.dataset.copyState, "idle"); assert.equal(f.element.firstChild.getAttribute("data-icon"), "lucide-copy");
});

test("Live Preview keeps its inert text flair and reports only the latest clipboard acknowledgement", async t => {
  const time = clock(t); let successes = 0, failures = 0;
  const f = mount(t, { kind: "live-preview", language: "<svg/onload=fixture>", onCopied: () => successes++, onCopyFailed: () => failures++ });
  assert.equal(f.element.tagName, "SPAN"); assert.equal(f.element.getAttribute("role"), null); assert.equal(f.element.tabIndex, undefined);
  assert.equal(f.element.textContent, "<svg/onload=fixture>"); assert.equal(f.element.childElementCount, 0);
  assert.equal(f.element.click().defaultPrevented, false); await flush();
  assert.equal(successes, 1); assert.equal(failures, 0); assert.equal(f.element.textContent, "<svg/onload=fixture>"); assert.equal(f.element.title, "Copy"); assert.equal(time.pending.size, 0);
});

test("language-free Live Preview uses the copy icon without introducing label text into its payload", async t => {
  const f = mount(t, { kind: "live-preview", language: "" }); assert.equal(f.element.firstChild.getAttribute("data-icon"), "lucide-copy");
  f.element.click(); await flush(); assert.equal(f.calls.length, 1); assert.equal(f.element.textContent, "");
});

test("repeated Reading activations cannot let an older completion replace the latest feedback", async t => {
  const time = clock(t), deferred = []; let successes = 0;
  const writer = boundWriter("fixture source\r\n\n", 2, () => new Promise((resolve, reject) => deferred.push({ resolve, reject })));
  const f = mount(t, { writeText: writer.writeText, onCopied: () => successes++ });
  f.element.click(); f.element.click(); deferred[1].resolve(); await flush();
  assert.equal(f.element.dataset.copyState, "copied"); assert.equal(successes, 1); assert.equal(time.pending.size, 1);
  deferred[0].reject(Error("fixture secret details")); await flush(); assert.equal(f.element.dataset.copyState, "copied"); assert.equal(successes, 1); assert.equal(time.pending.size, 1); assert.equal(writer.calls.length, 2);
});

test("failed writes produce generic Reading feedback, and a retry clears the failure timer", async t => {
  const time = clock(t), writer = boundWriter("fixture source\r\n\n", 2, attempt => { if (attempt === 1) { throw Error("fixture secret details"); } return Promise.resolve(); });
  const f = mount(t, { writeText: writer.writeText }); f.element.click(); await flush();
  assert.equal(f.element.dataset.copyState, "error"); assert.equal(f.element.title, "Copy failed"); assert.equal(f.element.textContent.includes("secret"), false); assert.equal(time.pending.size, 1);
  f.element.click(); await flush(); assert.equal(f.element.dataset.copyState, "copied"); assert.equal(time.pending.size, 1); time.tick(); assert.equal(f.element.title, "Copy");
});

test("Live Preview failure callbacks stay generic and do not replace the reference language label", async t => {
  const time = clock(t), writer = boundWriter("fixture source\r\n\n", 1, () => Promise.reject(Error("fixture secret details"))); let failures = 0;
  const f = mount(t, { kind: "live-preview", language: "js", writeText: writer.writeText, onCopyFailed: () => failures++ }); f.element.click(); await flush();
  assert.equal(failures, 1); assert.equal(f.element.textContent, "JavaScript"); assert.equal(f.element.title, "Copy"); assert.equal(time.pending.size, 0);
});

test("disposal retires pending writes and timers before any success callback can run", async t => {
  const time = clock(t); let release, copied = 0;
  const writer = boundWriter("fixture source\r\n\n", 1, () => new Promise(resolve => { release = resolve; }));
  const f = mount(t, { writeText: writer.writeText, onCopied: () => copied++ }); f.element.click(); f.dispose(); release(); await flush();
  assert.equal(copied, 0); assert.equal(time.pending.size, 0); assert.equal(f.element.parentElement, null); assert.equal(f.element.listeners.get("click").size, 0); assert.equal(f.observers[0].disconnected, true);
});

test("a result callback may retire Reading without installing a late feedback timer", async t => {
  const time = clock(t); let f;
  f = mount(t, { onCopied: () => f.dispose() }); f.element.click(); await flush();
  assert.equal(f.element.parentElement, null); assert.equal(f.element.dataset.copyState, "idle"); assert.equal(time.pending.size, 0);
});

for (const loss of ["owner", "root", "document", "control"]) test(`original ${loss} loss blocks a pending clipboard completion and retires its control`, async t => {
  const time = clock(t); let release, copied = 0;
  const writer = boundWriter("fixture source\r\n\n", 1, () => new Promise(resolve => { release = resolve; }));
  const f = mount(t, { writeText: writer.writeText, onCopied: () => copied++ }); f.element.click();
  if (loss === "owner") { f.owner.remove(); } else if (loss === "root") { f.root.documentRoot = false; } else if (loss === "document") { f.owner.ownerDocument = dom().document; } else { f.element.remove(); }
  f.notify(); release(); await flush(); assert.equal(copied, 0); assert.equal(time.pending.size, 0); assert.equal(f.element.parentElement, null); f.element.click(); assert.equal(writer.calls.length, 1);
});

test("current-source guards apply before invocation and after an asynchronous write", async t => {
  let current = false, release, copied = 0;
  const writer = boundWriter("fixture source\r\n\n", 1, () => new Promise(resolve => { release = resolve; }));
  const f = mount(t, { current: () => current, writeText: writer.writeText, onCopied: () => copied++ }); f.element.click(); assert.equal(writer.calls.length, 0);
  current = true; f.element.click(); current = false; release(); await flush(); assert.equal(copied, 0); assert.equal(f.element.dataset.copyState, "idle");
});

test("widgets may mount before insertion, then retire permanently when their attached owner leaves", async t => {
  const f = dom(); withDocument(t, f.document); f.owner.remove(); const writer = boundWriter("fixture");
  const control = controls.mountCodeBlockControl({ owner: f.owner, root: f.root, kind: "live-preview", source: "fixture", current: () => true, writeText: writer.writeText }); t.after(() => control.dispose());
  f.notify(); assert.equal(control.element.parentElement, f.owner); control.element.click(); assert.equal(writer.calls.length, 0);
  f.root.append(f.owner); f.notify(); control.element.click(); await flush(); assert.equal(writer.calls.length, 1);
  f.owner.remove(); f.notify(); f.root.append(f.owner); control.element.click(); assert.equal(writer.calls.length, 1); assert.equal(control.element.parentElement, null);
});

test("all controls in one document share removal observation and retire on page exit", t => {
  const f = dom(); withDocument(t, f.document); const writer = boundWriter("fixture");
  const options = { owner: f.owner, root: f.root, source: "fixture", kind: "reading", current: () => true, writeText: writer.writeText };
  const first = controls.mountCodeBlockControl(options), second = controls.mountCodeBlockControl(options);
  assert.equal(f.observers.length, 1); first.dispose(); assert.equal(f.observers[0].disconnected, undefined);
  f.windowListeners.get("pagehide")(); assert.equal(second.element.parentElement, null); assert.equal(f.observers[0].disconnected, true); assert.equal(f.windowListeners.size, 0);
});

function decode(text) { return text.replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&"); }
function readingFixture(t, markdown, expected, limit = 1) {
  const f = dom(); withDocument(t, f.document); f.owner.remove(); const writer = boundWriter(expected, limit), errors = [], file = { path: "Fixture.md" };
  const app = { changingVault: false, vault: { rootPath: "fixture-root", getFileByPath: () => file }, metadataCache: { getDocument: () => ({ text: markdown }) }, configuration: { get: () => false } };
  const workspace = app.workspace = { app, isChangingFiles: false, getLeafById: () => leaf };
  const view = { isLoaded: true, editor: { getValue: () => markdown }, session: { text: markdown, originRoot: "fixture-root" }, file };
  const leaf = { id: "fixture-leaf", workspace, view, getViewState() {} };
  const previousFixture = globalThis.codeControlsFixture;
  globalThis.codeControlsFixture = { writeText: writer.writeText, errors, sanitize(html) {
    const fragment = f.document.createDocumentFragment();
    for (const match of html.matchAll(/<pre\b([^>]*)><code\b([^>]*)>([\s\S]*?)<\/code><\/pre>/g)) {
      const pre = f.document.createElement("pre"), code = f.document.createElement("code");
      for (const [node, attributes] of [[pre, match[1]], [code, match[2]]]) { for (const attribute of attributes.matchAll(/([\w-]+)="([^"]*)"/g)) { node.setAttribute(attribute[1], decode(attribute[2])); } }
      code.textContent = decode(match[3]); pre.append(code); fragment.append(pre);
    }
    return fragment;
  } };
  const reading = new ReadingView(leaf, f.root); view.currentMode = reading;
  t.after(async () => { await reading.clear(); if (previousFixture === undefined) { delete globalThis.codeControlsFixture; } else { globalThis.codeControlsFixture = previousFixture; } });
  return { ...f, ...writer, app, leaf, view, reading, errors, render() { reading.render(markdown, file.path); return reading.whenReady(); } };
}

for (const sample of [
  { name: "CRLF source", markdown: "```js\r\nconst value = 'λ😀';\r\n\r\n```\r\n", payload: "const value = 'λ😀';\n" },
  { name: "closed EOF fence", markdown: "```unknown\n<svg/onload=fixture> & λ😀\n```", payload: "<svg/onload=fixture> & λ😀" },
  { name: "unclosed EOF fence", markdown: "```js\nconst value = 42;", payload: "const value = 42;" },
  { name: "unclosed final LF", markdown: "```js\nconst value = 42;\n", payload: "const value = 42;" },
  { name: "empty language-free fence", markdown: "```\n```", payload: "" },
  { name: "language-free blank body", markdown: "```\n\n\n```", payload: "\n" },
]) test(`real Reading renderer copies exact captured content for ${sample.name}`, async t => {
  const f = readingFixture(t, sample.markdown, sample.payload); await f.render();
  const code = f.root.querySelectorAll("pre[data-source-line] > code")[0], pre = code.parentElement, control = f.root.querySelectorAll("button.copy-code-button")[0];
  assert.ok(control); assert.equal(pre.firstChild, code); assert.equal(pre.dataset.sourceLine, "0"); assert.equal(control.parentElement, pre);
  assert.equal(code.textContent, sample.payload + "\n"); control.click(); await flush(); assert.deepEqual(f.calls, [sample.payload]); assert.equal(f.errors.length, 0);
  f.reading.render(sample.markdown, "Fixture.md"); await f.reading.whenReady(); assert.equal(f.root.querySelectorAll("button.copy-code-button").length, 1); assert.equal(f.root.querySelectorAll("pre[data-source-line] > code")[0], code);
});

test("Reading waits for processors and never mounts controls on their same-text replacement nodes", async t => {
  let release, start; const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { start = resolve; });
  const processor = async section => { const code = section.querySelectorAll("pre > code")[0]; start(); await gate; const span = code.ownerDocument.createElement("span"); span.textContent = code.textContent; code.replaceChildren(span); };
  MarkdownPreviewRenderer.registerPostProcessor(processor);
  const f = readingFixture(t, "```js\nconst value = 42;\n```", "unreachable", 0);
  try {
    const ready = f.render(); await started; assert.equal(f.root.querySelectorAll("button.copy-code-button").length, 0); release(); await ready;
    assert.equal(f.root.querySelectorAll("button.copy-code-button").length, 0); assert.equal(f.root.querySelectorAll("pre > code")[0].firstChild.tagName, "SPAN"); assert.equal(f.calls.length, 0);
  } finally { release(); await f.reading.clear(); MarkdownPreviewRenderer.unregisterPostProcessor(processor); }
});

test("custom code processors, Mermaid and Bases retain their rendered output without source controls", async t => {
  const registration = registerCodeBlockProcessor("fixture-custom", (_source, host) => { host.textContent = "Rendered custom content"; });
  const f = readingFixture(t, "```fixture-custom\nprivate synthetic config\n```\n\n```mermaid\ngraph TD; A-->B\n```\n\n```base\nviews:\n  - type: table\n```", "unreachable", 0);
  try { await f.render(); assert.equal(f.root.querySelectorAll("button.copy-code-button").length, 0); assert.match(f.root.textContent, /Rendered custom content/); assert.match(f.root.textContent, /Rendered diagram/); assert.match(f.root.textContent, /Rendered base/); assert.equal(f.calls.length, 0); assert.equal(f.errors.length, 0); }
  finally { await f.reading.clear(); registration.dispose(); }
});

test("Reading rejects a same-text code topology replacement made after its highlighter finished", async t => {
  const f = readingFixture(t, "```js\nconst value = 42;\n```", "unreachable", 0); await f.render();
  const code = f.root.querySelectorAll("pre > code")[0], button = f.root.querySelectorAll("button.copy-code-button")[0]; assert.equal(code.dataset.codeHighlighted, "javascript");
  const text = code.textContent; code.textContent = text; button.click(); await flush(); assert.equal(f.calls.length, 0); assert.equal(button.dataset.copyState, "idle");
});

test("Reading rejects controls when a later processor takes over their pre container", async t => {
  const f = readingFixture(t, "```js\nconst value = 42;\n```", "unreachable", 0); await f.render();
  const button = f.root.querySelectorAll("button.copy-code-button")[0], ownedOutput = f.document.createElement("div"); ownedOutput.textContent = "Processor-owned output"; button.parentElement.append(ownedOutput);
  button.click(); await flush(); assert.equal(f.calls.length, 0); assert.equal(ownedOutput.textContent, "Processor-owned output"); assert.equal(button.dataset.copyState, "idle");
});

test("a retired Reading render cannot install a control after a deferred processor completes", async t => {
  let release, start; const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { start = resolve; });
  const processor = async () => { start(); await gate; }; MarkdownPreviewRenderer.registerPostProcessor(processor);
  const f = readingFixture(t, "```js\nconst value = 42;\n```", "unreachable", 0);
  try { const ready = f.render(); await started; const cleared = f.reading.clear(); release(); await Promise.all([ready, cleared]); assert.equal(f.root.querySelectorAll("button.copy-code-button").length, 0); assert.equal(f.root.textContent, ""); assert.equal(f.calls.length, 0); }
  finally { release(); await f.reading.clear(); MarkdownPreviewRenderer.unregisterPostProcessor(processor); }
});

test("Reading Copy requires its original file, session, current mode and original document", async t => {
  const f = readingFixture(t, "```js\nconst value = 42;\n```", "unreachable", 0); await f.render(); const button = f.root.querySelectorAll("button.copy-code-button")[0];
  const session = f.view.session; f.view.session = { ...session }; button.click(); f.view.session = session;
  const file = f.view.file; f.view.file = { ...file }; button.click(); f.view.file = file;
  f.view.currentMode = {}; button.click(); f.view.currentMode = f.reading;
  f.app.changingVault = true; button.click(); f.app.changingVault = false;
  f.root.ownerDocument = dom().document; button.click(); await flush(); assert.equal(f.calls.length, 0);
});
