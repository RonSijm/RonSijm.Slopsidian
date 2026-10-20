import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, mkdir, readFile, rm } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, relative } from "node:path";
import { createRequire } from "node:module";
import { EditorSelection, EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { history } from "@codemirror/commands";
import { errorLogStub } from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const Parser = createRequire(import.meta.url)("@mozilla/readability/JSDOMParser.js");
export const parseHtml = text => new Parser().parse("<html><head></head><body>" + text + "</body></html>").body;
export async function inputApi() {
  await mkdir(join(root, ".runtime"), { recursive: true }); const directory = await mkdtemp(join(root, ".runtime/editor-input-tests-")), path = join(directory, "input.mjs");
  await build({ stdin: { contents: 'export * from "./client/editor-paste";export * from "./client/editor-paste-html";export * from "./client/editor-note-drop";export * from "./client/editor-input-owner";export * from "./client/property-note-drag";export {TFile,TFolder} from "./client/vault";export {FileManager} from "./client/file-manager";export {Events} from "./client/events";export {Attachments} from "./client/attachments";export {Workspace,MarkdownView} from "./client/workspace";export {Editor} from "./client/editor";export {editorInputConfiguration,MutationLock} from "./client/editor-barrier";', resolveDir: root }, outfile: path, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", plugins: [errorLogStub, { name: "input-error-ui-only", setup(plugin) {
    plugin.onResolve({ filter: /^\.\/ui$/ }, args => args.importer.replaceAll("\\", "/").endsWith("/client/attachments.ts") ? { path: "attachment-feedback", namespace: "input-feedback" } : undefined);
    plugin.onLoad({ filter: /.*/, namespace: "input-feedback" }, () => ({ contents: "export class Notice{};export class Modal{};", loader: "js" }));
    plugin.onLoad({ filter: /[\\/]client[\\/]dom\.ts$/ }, async ({ path }) => ({ loader: "ts", contents: (await readFile(path, "utf8")).replace(/export function reportError\(error: unknown\): void \{[\s\S]*?\n\}/, "export function reportError(error: unknown): void { globalThis.editorInputErrors?.push(error); }") }));
  } }] });
  return { api: await import(pathToFileURL(path).href), async close() { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/editor-input-tests-[^/]+$/); await rm(directory, { recursive: true }); } };
}

export class Transfer {
  data = new Map(); files = []; items = []; effectAllowed = "none"; dropEffect = "none";
  constructor(data = {}, files = []) { Object.entries(data).forEach(([key, value]) => this.setData(key, value)); this.files = files; }
  get types() { return [...this.data.keys()]; }
  getData(type) { return this.data.get(type === "Text" ? "text/plain" : type) ?? ""; }
  setData(type, value) { this.data.set(type, String(value)); }
}
export function inputEvent(type, transfer, patch = {}) { return { type, clipboardData: transfer, dataTransfer: transfer, clientX: 20, clientY: 30, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...patch }; }

class Element extends EventTarget {
  constructor(document) { super(); this.ownerDocument = document; this.parentElement = null; this.children = []; this.inert = false; this.hidden = false; }
  get isConnected() { return Boolean(this.connected || this.parentElement?.isConnected); }
  append(child) { child.parentElement = this; this.children.push(child); }
  contains(child) { for (let node = child; node; node = node.parentElement) if (node === this) return true; return false; }
  closest(selector) { if (selector === "[inert]") for (let node = this; node; node = node.parentElement) if (node.inert) return node; return null; }
  checkVisibility() { return this.isConnected && !this.hidden && (!this.parentElement || this.parentElement.checkVisibility()); }
}

export function inputFixture(api, text = "\uFEFF---\r\nopaque: 9007199254740993 # retain\r\n---\r\nDocs and body λ 😀.\r\n") {
  let parses = 0; const document = new EventTarget(); document.defaultView = new EventTarget(); document.defaultView.AbortController = AbortController;
  document.createElement = name => { if (name !== "template") throw Error("Only inert template parsing is available"); return { set innerHTML(html) { parses++; this.content = parseHtml(html); } }; };
  document.body = new Element(document); document.body.connected = true; document.documentElement = document.body;
  const config = new Map([["useMarkdownLinks", false], ["newLinkFormat", "shortest"]]), files = new Map(), sessions = new Map(), panes = new Map(), calls = [], writes = [];
  const vault = Object.assign(new api.Events(), { rootPath: "editor-input", adapter: {}, readOnly: false, getConfig: key => config.get(key), getFileByPath: path => files.get(path) ?? null, getAbstractFileByPath: path => files.get(path) ?? null, getFiles: () => [...files.values()] });
  const workspace = Object.assign(new api.Events(), { sessions, isChangingFiles: false, isChangingLayout: false, getLeafById: id => panes.get(id) ?? null, leaves: () => [...panes.values()], setActiveLeaf(leaf) { this.activeLeaf = leaf; } });
  const app = { vault, workspace, changingVault: false, core: { busy: false, isEnabled: () => true }, metadataCache: { getDocument: () => null } };
  app.fileManager = new api.FileManager(app);
  const add = path => { const file = new api.TFile(vault, { path, basename: path.slice(path.lastIndexOf("/") + 1).replace(/\.[^.]*$/, ""), extension: path.split(".").at(-1), stat: { size: 1, mtime: 1, ctime: 1 } }); files.set(path, file); return file; };
  const file = add("Notes/Target.md"), sourceFile = add("Source/Source.md"), tree = {}, parent = {}, containerEl = new Element(document), sourceEl = new Element(document), dom = new Element(document), contentDOM = new Element(document);
  document.body.append(containerEl); containerEl.append(sourceEl); sourceEl.append(dom); dom.append(contentDOM);
  const session = { originRoot: vault.rootPath, text, isReloading: false, document: { version: 1, content: text } }; sessions.set(file.path, session);
  const owner = { app, file, session, isLoaded: true, containerEl, sourceEl, mode: "source", editing: "live-preview", getMode() { return this.mode; }, getEditingMode() { return this.editing; } };
  const leaf = { id: "target", parent, view: owner, getRoot: () => tree }; owner.leaf = leaf; panes.set(leaf.id, leaf); workspace.activeLeaf = leaf;
  const view = { dom, contentDOM, composing: false, compositionStarted: false, focused: 0, state: EditorState.create({ doc: text, extensions: [history(), EditorState.allowMultipleSelections.of(true), EditorState.lineSeparator.of(text.includes("\r\n") ? "\r\n" : "\n"), EditorView.editable.of(true)] }), posAtCoords(coords) { calls.push(coords); return this.dropAt ?? 0; }, focus() { this.focused++; }, dispatch(spec) { const transaction = spec?.startState ? spec : this.state.update(spec); this.last = transaction; this.state = transaction.state; session.text = this.state.sliceDoc(); this.onDispatch?.(transaction); } };
  view.hasFocus = true; view.dispatch = view.dispatch.bind(view);
  owner.editor = { cm: view }; const sourceElDrag = new Element(document); document.body.append(sourceElDrag);
  let sourceCurrent = true, leaseCurrent = true;
  const start = (items = [{ file: sourceFile }]) => { const transfer = new Transfer(); const retire = api.beginPropertyNoteDrag(app, transfer, items, { source: sourceElDrag, current: () => sourceCurrent, leaseCurrent: () => leaseCurrent }); assert.ok(retire); return { transfer, retire }; };
  return { api, app, owner, view, vault, workspace, leaf, parent, tree, document, config, files, file, sourceFile, session, sourceElDrag, calls, writes, add, start,
    parses: () => parses, sourceCurrent: value => { sourceCurrent = value; }, leaseCurrent: value => { leaseCurrent = value; },
    cursor(from, to = from) { view.dispatch({ selection: EditorSelection.single(from, to) }); }, text: () => view.state.sliceDoc(),
    paste(transfer, patch) { const event = inputEvent("paste", transfer, patch); return { event, handled: api.handleEditorPaste(event, view, owner) }; },
    drop(transfer, patch) { const event = inputEvent("drop", transfer, patch); return { event, handled: api.handleEditorDrop(event, view, owner) }; },
  };
}
