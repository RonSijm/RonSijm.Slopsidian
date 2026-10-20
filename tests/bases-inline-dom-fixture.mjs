// In-process DOM/event and expected-version storage model. This never starts an
// application, browser, OS clipboard, picker, native window or query worker.
// CodeMirror's optional boundary models drawing/events only; State/history and
// the production page/actor/planners are real. Runtime acceptance is separate.
import assert from "node:assert/strict";
import { after } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { errorLogStub } from "./error-log-stub.mjs";
import { installPropertySelection } from "./property-dom-selection-fixture.mjs";

const repository = fileURLToPath(new URL("../", import.meta.url)), temporary = [], lifetimes = new WeakMap();
export async function loadInlineApi(_t, exports, { editorBoundary = false } = {}) {
  await mkdir(join(repository, ".runtime"), { recursive: true });
  const directory = await mkdtemp(join(repository, ".runtime/bases-inline-dom-tests-")), output = join(directory, "api.mjs"); temporary.push(directory);
  await build({ stdin: { contents: exports + ';export {BaseDocument,queryBase} from "./client/bases-model";export {BaseInlineAuthoring} from "./client/bases-inline-authoring";export {propertyInputValue as inlinePropertyInputValue,setPropertyInputValue as inlineSetPropertyInputValue} from "./client/property-input";export {undo,redo,undoDepth,redoDepth} from "@codemirror/commands";', resolveDir: repository }, outfile: output, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", plugins: [errorLogStub, { name: "inline-page-drawing-and-storage-model", setup(builder) {
    builder.onResolve({ filter: /^\.\/icons$/ }, args => /(?:bases-inline-[^/\\]+|menu)\.ts$/.test(args.importer) ? { path: "icons", namespace: "inline-page-model" } : null);
    builder.onLoad({ filter: /^icons$/, namespace: "inline-page-model" }, () => ({ contents: 'export function icon(name){const svg=document.createElement("svg");svg.dataset.icon=name;return svg}' }));
    builder.onResolve({ filter: /^\.\/ui$/ }, () => ({ path: "ui", namespace: "inline-page-model" }));
    builder.onLoad({ filter: /^ui$/, namespace: "inline-page-model" }, () => ({ contents: "export class Modal {} export class Notice {}" }));
    if (editorBoundary) {
      builder.onResolve({ filter: /^@codemirror\/(?:view|state)$/ }, args => args.namespace === "inline-page-model" ? { path: args.path, external: true } : args.path === "@codemirror/view" && /bases-inline-(?:filters|properties)\.ts$/.test(args.importer) ? { path: "editor", namespace: "inline-page-model" } : null);
      builder.onLoad({ filter: /^editor$/, namespace: "inline-page-model" }, () => ({ contents: `import {Facet} from '@codemirror/state';import {EditorView as Actual,keymap,placeholder} from '@codemirror/view';export {keymap,placeholder};const handlers=Facet.define({combine:values=>Object.assign({},...values)});export class EditorView {
        static lineWrapping=Actual.lineWrapping;static editable=Actual.editable;static contentAttributes=Actual.contentAttributes;static updateListener=Actual.updateListener;static domEventHandlers(value){return handlers.of(value)}
        constructor(options){this.state=options.state;this.dispatch=this.dispatch.bind(this);this.root=options.root??options.parent.ownerDocument;assertOwner(this.root,options.parent);this.parent=options.parent;this.dom=this.root.createElement('div');this.dom.className='cm-editor';this.contentDOM=this.root.createElement('div');this.contentDOM.className='cm-content';this.dom.append(this.contentDOM);this.parent.append(this.dom);this.destroyed=false;this.composing=false;this.abort=new AbortController();for(const name of ['blur','focus','keydown','input','compositionstart','compositionend'])this.contentDOM.addEventListener(name,event=>{if(name==='compositionstart')this.composing=true;if(name==='compositionend')this.composing=false;this.state.facet(handlers)[name]?.(event,this)},{signal:this.abort.signal});this.draw();globalThis.inlineEditors.push(this)}
        draw(){for(const attrs of this.state.facet(Actual.contentAttributes)){const data=typeof attrs==='function'?attrs(this):attrs;for(const[key,value]of Object.entries(data))this.contentDOM.setAttribute(key,value)}this.contentDOM.contentEditable=String(this.state.facet(Actual.editable));this.contentDOM.textContent=this.state.doc.toString()}
        dispatch(...specs){const startState=this.state,transaction=specs.length===1&&specs[0].startState?specs[0]:this.state.update(...specs);if(transaction.startState!==startState)throw Error('Wrong CodeMirror transaction owner');this.state=transaction.state;this.draw();for(const listener of this.state.facet(Actual.updateListener))listener({view:this,state:this.state,startState,docChanged:transaction.docChanged,transactions:[transaction]})}
        focus(){this.contentDOM.focus()}get hasFocus(){return this.root.activeElement===this.contentDOM}destroy(){this.destroyed=true;this.abort.abort();this.dom.remove()}
      }function assertOwner(doc,parent){if(parent.ownerDocument!==doc)throw Error('Wrong editor owner document')}` }));
    }
  } }] });
  return import(pathToFileURL(output).href);
}
export const loadApi = (exports, formula = false) => loadInlineApi(null, exports, { editorBoundary: formula });
after(async () => { for (const directory of temporary) { assert.match(relative(repository, directory).replaceAll("\\", "/"), /^\.runtime\/bases-inline-dom-tests-[^/]+$/); await rm(directory, { recursive: true }); } });

export class Surface {
  listeners = new Map();
  addEventListener(type, callback, options = {}) { if (options?.signal?.aborted) return; const values = this.listeners.get(type) ?? []; values.push({ callback, capture: options === true || Boolean(options?.capture), once: Boolean(options?.once), signal: options?.signal }); this.listeners.set(type, values); }
  removeEventListener(type, callback, options = {}) { const capture = options === true || Boolean(options?.capture); this.listeners.set(type, (this.listeners.get(type) ?? []).filter(item => item.callback !== callback || item.capture !== capture)); }
  fire(type, values = {}) {
    const event = { type, target: this, currentTarget: null, key: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, isTrusted: false, defaultPrevented: false, stopped: false, immediate: false, ...values, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.immediate = this.stopped = true; } };
    const path = []; for (let node = this; node; node = node.parentNode ?? node.ownerDocument ?? node.defaultView) { if (path.includes(node)) break; path.push(node); } event.composedPath = () => path;
    for (const capture of [true, false]) for (const node of capture ? [...path].reverse() : path) { event.currentTarget = node; for (const record of [...(node.listeners.get(type) ?? [])]) { if (record.capture !== capture || record.signal?.aborted) continue; record.callback(event); if (record.once) node.removeEventListener(type, record.callback, { capture }); if (event.immediate) break; } if (event.stopped || !capture && values.bubbles === false) return event; }
    return event;
  }
}
export class TextNode extends Surface {
  nodeType = 3; parentNode = null;
  constructor(text, document) { super(); this.textContent = String(text); this.ownerDocument = document; }
  get parentElement() { return this.parentNode; } get isConnected() { return Boolean(this.parentNode?.isConnected); }
  contains(node) { return node === this; }
  remove() { if (this.parentNode) { this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1); this.parentNode = null; } }
}
export class Element extends Surface {
  nodeType = 1; childNodes = []; parentNode = null; dataset = {}; attributes = new Map(); hidden = false; tabIndex = -1; clientHeight = 280; clientWidth = 240;
  style = { setProperty(name, value) { this[name] = String(value); }, getPropertyValue(name) { return this[name] ?? ""; }, removeProperty(name) { const value = this[name] ?? ""; delete this[name]; return value; } };
  constructor(tag, document) { super(); this.tagName = tag.toUpperCase(); this.ownerDocument = document; this.className = ""; }
  set className(value) { this.classes = new Set(value.split(/\s+/).filter(Boolean)); } get className() { return [...this.classes].join(" "); }
  get classList() { return { add: (...keys) => keys.forEach(key => this.classes.add(key)), remove: (...keys) => keys.forEach(key => this.classes.delete(key)), contains: key => this.classes.has(key), toggle: (key, enabled = !this.classes.has(key)) => { enabled ? this.classes.add(key) : this.classes.delete(key); return enabled; } }; }
  get children() { return this.childNodes.filter(node => node.nodeType === 1); } get parentElement() { return this.parentNode; } get firstElementChild() { return this.children[0] ?? null; } get lastElementChild() { return this.children.at(-1) ?? null; } get lastChild() { return this.childNodes.at(-1) ?? null; } get firstChild() { return this.childNodes[0] ?? null; }
  get nextElementSibling() { const nodes = this.parentElement?.children ?? []; return nodes[nodes.indexOf(this) + 1] ?? null; }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentNode?.isConnected); }
  set textContent(value) { this.replaceChildren(); if (value !== "") this.append(this.ownerDocument.createTextNode(String(value))); } get textContent() { return this.childNodes.map(node => node.textContent).join(""); }
  append(...nodes) { for (let node of nodes) { if (typeof node === "string") node = this.ownerDocument.createTextNode(node); this.insertBefore(node, null); } }
  prepend(...nodes) { for (const node of [...nodes].reverse()) this.insertBefore(node, this.firstChild); }
  insertBefore(node, next) { if (node === next) return node; assert.ok(next === null || this.childNodes.includes(next), "insertBefore needs a current direct child"); node.remove(); const at = next === null ? this.childNodes.length : this.childNodes.indexOf(next); node.parentNode = this; this.childNodes.splice(at, 0, node); return node; }
  remove() { if (this.parentNode) { if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body; this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1); this.parentNode = null; } }
  replaceChildren(...nodes) { for (const node of [...this.childNodes]) node.remove(); this.append(...nodes); }
  contains(node) { return node === this || this.childNodes.some(child => child.contains(node)); }
  setAttribute(key, value) { this.attributes.set(key, String(value)); if (key.startsWith("data-")) this.dataset[key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = String(value); if (key === "tabindex") this.tabIndex = Number(value); }
  getAttribute(key) { if (key.startsWith("data-")) { const name = key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()); if (Object.hasOwn(this.dataset, name)) return this.dataset[name]; } if (key === "type" && "type" in this) return this.type; if (key === "tabindex" && this.tabIndex >= 0) return String(this.tabIndex); return this.attributes.get(key) ?? null; }
  hasAttribute(key) { return this.getAttribute(key) !== null; } removeAttribute(key) { this.attributes.delete(key); if (key.startsWith("data-")) delete this.dataset[key.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())]; }
  matches(selector) {
    selector = selector.trim(); if (selector === ":disabled") return Boolean(this.disabled); if (selector === ":enabled") return "disabled" in this && !this.disabled; if (selector.includes(",")) return selector.split(",").some(part => this.matches(part));
    const not = /:not\(([^)]+)\)/.exec(selector); if (not) { if (this.matches(not[1])) return false; selector = selector.replace(not[0], ""); }
    const bare = selector.replace(/\[[^\]]*\]/g, ""), tag = /^[a-z][\w-]*/i.exec(bare)?.[0]; if (tag && this.tagName !== tag.toUpperCase()) return false;
    for (const match of bare.matchAll(/\.([\w-]+)/g)) if (!this.classList.contains(match[1])) return false;
    for (const match of selector.matchAll(/\[([^\]=]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/g)) { const value = this.getAttribute(match[1]); if (value === null || match[2] !== undefined && value !== match[2] || match[3] !== undefined && value !== match[3] || match[4] !== undefined && value !== match[4]) return false; }
    return true;
  }
  closest(selector) { for (let node = this; node?.nodeType === 1; node = node.parentElement) if (node.matches(selector)) return node; return null; }
  querySelectorAll(selector) { return all(this).filter(node => node !== this && node.nodeType === 1 && node.matches(selector)); } querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  checkVisibility() { return this.isConnected && !this.hidden && (!this.parentNode || this.parentNode.checkVisibility()); }
  focus() { if (this.disabled || !this.checkVisibility() || this.ownerDocument.activeElement === this) return; const old = this.ownerDocument.activeElement; this.ownerDocument.activeElement = this; old?.fire("blur", { relatedTarget: this, bubbles: false }); old?.fire("focusout", { relatedTarget: this }); this.fire("focus", { relatedTarget: old, bubbles: false }); this.fire("focusin", { relatedTarget: old }); }
  blur() { if (this.ownerDocument.activeElement === this) this.ownerDocument.body.focus(); }
  click() { if (this.disabled) return; this.fire("pointerdown"); const down = this.fire("mousedown"); if (!down.defaultPrevented) this.focus(); const before = this.checked; if (this.type === "checkbox") this.checked = !this.checked; this.fire("mouseup"); const event = this.fire("click"); if (this.type === "checkbox") { if (event.defaultPrevented) this.checked = before; else { this.fire("input"); this.fire("change"); } } }
  scrollIntoView() {} getBoundingClientRect() { return { left: 20, top: 30, right: 340, bottom: 58, width: 320, height: 28 }; } getRootNode() { return this.isConnected ? this.ownerDocument : this; }
}
export class ControlElement extends Element {
  _value = ""; type = "text"; disabled = false; readOnly = false; checked = false; indeterminate = false; validity = { badInput: false }; selectionStart = 0; selectionEnd = 0;
  get value() { return this._value; } set value(value) { this._value = String(value); if (this.validity) this.validity.badInput = false; }
  get options() { return this.children; } add(option) { this.append(option); } select() { this.selectionStart = 0; this.selectionEnd = this.value.length; } setSelectionRange(from, to) { this.selectionStart = from; this.selectionEnd = to; }
}
export const all = node => [node, ...(node.childNodes ?? []).flatMap(all)];
export const byData = (node, key, value) => all(node).find(item => item.dataset && Object.hasOwn(item.dataset, key) && (value === undefined || item.dataset[key] === value));
export const byLabel = (node, label) => all(node).find(item => item.getAttribute?.("aria-label") === label);
export function createDocument() {
  const timers = new Map(); let timer = 0;
  const win = Object.assign(new Surface(), { innerWidth: 1000, innerHeight: 800, Node: Surface, Element, HTMLElement: Element, HTMLInputElement: ControlElement, setTimeout(fn, ms) { const id = ++timer; timers.set(id, { fn, ms }); return id; }, clearTimeout(id) { timers.delete(id); }, requestAnimationFrame(fn) { return this.setTimeout(() => fn(0), 16); }, cancelAnimationFrame(id) { this.clearTimeout(id); } });
  const doc = Object.assign(new Surface(), { nodeType: 9, defaultView: win }); doc.createElement = tag => ["input", "select", "option", "textarea", "button"].includes(tag.toLowerCase()) ? new ControlElement(tag, doc) : new Element(tag, doc); doc.createElementNS = (_namespace, tag) => doc.createElement(tag); doc.createTextNode = text => new TextNode(text, doc); doc.body = doc.createElement("body"); doc.documentElement = doc.body; doc.activeElement = doc.body; doc.querySelectorAll = selector => doc.body.querySelectorAll(selector); doc.querySelector = selector => doc.body.querySelector(selector); doc.adoptNode = node => { node.remove(); for (const child of all(node)) child.ownerDocument = doc; return node; }; doc.contains = node => doc.body.contains(node); win.document = doc; installPropertySelection(doc); win.getSelection = () => doc.getSelection();
  return { doc, win, timers, tick(ms = Infinity) { for (const [id, task] of [...timers]) if (task.ms <= ms && timers.delete(id)) task.fn(); } };
}
export const sampleSource = '\uFEFF# exact λ\r\nopaque: {integer: 9007199254740993, decimal: 1.234567890123456789}\r\nviews:\r\n  - name: Main\r\n    type: table\r\n    order: [file.name, note.amount, note.status]\r\n    groupBy: {property: note.status, direction: DESC}\r\n  - name: Other\r\n    type: list\r\n    order: [file.name]\r\ntail: {kept: 0012}\r\n';
export function createInlineFixture(t, api, page, options = {}) {
  if (typeof options === "string") options = { source: options };
  let lifetime = lifetimes.get(t); if (!lifetime) { lifetime = { globals: new Map(["document", "window", "inlineEditors", "Node", "Element", "HTMLElement", "HTMLInputElement", "HTMLSelectElement", "HTMLButtonElement"].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)])), cleanups: [] }; lifetimes.set(t, lifetime); t.after(async () => { for (const cleanup of [...lifetime.cleanups].reverse()) await cleanup(); for (const [key, descriptor] of lifetime.globals) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } }); }
  const original = options.source ?? sampleSource, { doc, win, timers, tick } = createDocument(), editors = []; Object.assign(globalThis, { document: doc, window: win, inlineEditors: editors, Node: Surface, Element, HTMLElement: Element, HTMLInputElement: ControlElement, HTMLSelectElement: ControlElement, HTMLButtonElement: ControlElement });
  const files = options.files ?? [{ path: "A.md", name: "A.md", basename: "A", extension: "md", stat: { ctime: 1, mtime: 1, size: 1 }, properties: { amount: 2, status: "open", date: "2026-11-30", done: false }, types: { amount: "number", status: "text", date: "date", done: "checkbox" }, tags: [], links: [] }];
  const contextFile = options.context ?? { path: "Catalog.base", name: "Catalog.base", basename: "Catalog", extension: "base", stat: { ctime: 1, mtime: 1, size: original.length }, properties: {}, tags: [], links: [] };
  const commits = [], errors = [], reports = [], stack = [], calls = [], gates = new Set(), owner = {}, file = {}, view = {}, session = {}, state = { root: "fixture-root", file, view, session, registered: true, provider: true, busy: false, changing: false, readOnly: Boolean(options.readOnly), retired: false, physical: { source: original, version: "v1", hasBom: original.startsWith("\ufeff") }, data: null, verifyGate: null, saveGate: null, confirm: true };
  let version = 1;
  const update = source => { state.data = { source, model: new api.BaseDocument(source), selected: options.selected ?? "Main", version: "v" + version, hasBom: original.startsWith("\ufeff"), suggestions: options.suggestions ?? ["file.name", "file.path", "file.folder", "file.size", "file.ctime", "note.amount", "note.status", "note.date", "note.done", "note.aliases", "note.extra"], files, context: contextFile }; }; update(original);
  const capture = () => ({ data: state.data, token: state.data });
  const authority = { document: doc, readOnly: Boolean(options.readOnly), describeProperty(key) { const type = options.types?.[key] ?? ({ "file.size": "number", "file.ctime": "datetime", "file.mtime": "datetime", "note.amount": "number", "note.date": "date", "note.done": "checkbox", "note.aliases": "aliases" })[key] ?? "text"; return { type, icon: type === "number" ? "lucide-hash" : type === "date" || type === "datetime" ? "lucide-calendar" : type === "checkbox" ? "lucide-check-square" : "lucide-text" }; }, capture,
    current(expected) { return !state.retired && state.root === "fixture-root" && state.file === file && state.view === view && state.session === session && state.registered && state.provider && !state.busy && !state.changing && state.readOnly === Boolean(options.readOnly) && expected.token === state.data; },
    async verify(expected) { calls.push({ type: "read", owner, source: expected.data.source, version: expected.data.version }); if (state.verifyGate) await state.verifyGate; if (state.physical.source !== expected.data.source || state.physical.version !== expected.data.version || state.physical.hasBom !== expected.data.hasBom) throw Error("The saved base changed on disk."); },
    async save(expected, plan) { if (state.saveGate) await state.saveGate; if (!this.current(expected)) throw Error("The base owner changed before saving."); if (state.physical.version !== expected.data.version || state.physical.source !== expected.data.source) throw Error("The expected saved version changed."); commits.push({ before: state.physical.source, after: plan.source, expectedVersion: expected.data.version }); calls.push({ type: "write", owner, source: plan.source }); version++; state.physical = { source: plan.source, version: "v" + version, hasBom: state.physical.hasBom }; update(plan.source); return state.confirm ? capture() : { data: { ...state.data, version: expected.data.version }, token: state.data }; }, report(error) { reports.push(error); errors.push(String(error)); } };
  const context = new api.BaseInlineAuthoring(authority);
  function mount(page) {
    const abort = new AbortController(), contentEl = doc.createElement("div"); doc.body.append(contentEl); const previous = stack.at(-1); if (previous) { previous.focus = doc.activeElement; previous.host.contentEl.hidden = true; }
    const host = { document: doc, contentEl, signal: abort.signal, context, layout() {}, status(text, error) { if (error) errors.push(text); }, ownOverlay(element, close) { assert.equal(element.ownerDocument, doc); const dispose = () => { close(); }; abort.signal.addEventListener("abort", dispose, { once: true }); return () => { abort.signal.removeEventListener("abort", dispose); }; },
      push(next) { if (!abort.signal.aborted && context.current()) mount(next); }, replace(next) { if (abort.signal.aborted || !context.current() || stack.at(-1)?.host !== host) return; const removed = stack.pop(); removed.page.beforeClose?.("switch"); removed.abort.abort(); removed.host.contentEl.remove(); mount(next); }, back() { if (stack.length < 2) return; const removed = stack.pop(); removed.page.beforeClose?.("switch"); removed.abort.abort(); removed.host.contentEl.remove(); const parent = stack.at(-1); parent.host.contentEl.hidden = false; if (parent.focus?.isConnected && parent.host.contentEl.contains(parent.focus)) parent.focus.focus(); },
      close(reason = "outside") { for (const entry of [...stack].reverse()) entry.page.beforeClose?.(reason); for (const entry of stack) { entry.abort.abort(); entry.host.contentEl.remove(); } stack.length = 0; void context.close(); },
      mutate(builder, saved) { if (abort.signal.aborted || !context.current()) return; void context.mutate(builder).then(snapshot => { if (!abort.signal.aborted) saved?.(snapshot); }, error => { if (!abort.signal.aborted) errors.push(error.message); }); },
      watch(listener) { const remove = context.subscribe(listener); abort.signal.addEventListener("abort", remove, { once: true }); } };
    stack.push({ page, abort, host, focus: null }); page.render(host); return host;
  }
  const host = mount(page), result = { doc, document: doc, win, window: win, timers, tick, host, context, state, stack, commits, calls, errors, reports, files, original,
    get source() { return state.physical.source; }, get snapshot() { return state.data; }, get currentHost() { return stack.at(-1)?.host; }, get editors() { return editors; },
    data(key, value) { return byData(doc.body, key, value); }, label(name) { return byLabel(doc.body, name); }, find(selector) { return doc.querySelector(selector); }, all(selector) { return selector ? doc.querySelectorAll(selector) : all(doc.body); },
    value(input) { return api.inlinePropertyInputValue(input); }, setValue(input, value) { api.inlineSetPropertyInputValue(input, value); },
    async drain() { do { await context.settled(); await Promise.resolve(); await Promise.resolve(); } while (context.pending); }, async settled() { await this.drain(); },
    hold(kind = "verify") { let release; const promise = new Promise(resolve => { release = resolve; }); state[kind + "Gate"] = promise; const done = () => { gates.delete(done); state[kind + "Gate"] = null; release(); }; gates.add(done); return done; },
    retire() { state.retired = true; context.current(); }, readonly() { state.readOnly = true; context.current(); },
    async choose(marker, value) { const control = byData(doc.body, marker); assert.ok(control, marker); control.click(); const choice = all(doc.body).find(node => node.dataset?.basesPickerChoice === value && node.checkVisibility()); assert.ok(choice, "Visible choice " + value); choice.click(); await this.drain(); }, close(reason = "outside") { host.close(reason); } };
  lifetime.cleanups.push(async () => { for (const release of [...gates]) release(); for (const entry of [...stack].reverse()) { entry.page.beforeClose?.("dispose"); entry.abort.abort(); entry.host.contentEl.remove(); } context.dispose(); await result.drain(); });
  return result;
}
export const fixture = (t, api, page, source) => createInlineFixture(t, api, page, source);
