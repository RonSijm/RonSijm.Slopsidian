import assert from "node:assert/strict";
import {after, beforeEach, test} from "node:test";
import {mkdir, mkdtemp, rm} from "node:fs/promises";
import {join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {build} from "esbuild";
import {EditorState, EditorSelection, StateEffect} from "@codemirror/state";
import {EditorView} from "@codemirror/view";
import {history, undo, redo, undoDepth} from "@codemirror/commands";
import {errorLogStub} from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
await mkdir(join(root, ".runtime"), {recursive: true});
const directory = await mkdtemp(join(root, ".runtime/palette-slash-tests-"));
const outfile = join(directory, "commands.mjs");
// CM document/selection/history and production completion/command code are real.
// Only the autocomplete visible-list/close operation and publication/focus/DOM
// owner are declared UI ports. This is not a browser or completion-widget test.
await build({
  stdin: {contents: 'export * from "./client/command-palette-model"; export {SlashCommands} from "./client/slash-commands";', resolveDir: root, loader: "ts"},
  outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent",
  plugins: [errorLogStub, {name: "completion-ui-port", setup(builder) {
    builder.onResolve({filter: /^@codemirror\/autocomplete$/}, args => args.importer.endsWith("slash-commands.ts") ? {path: "completion-ui-port", namespace: "completion-port"} : null);
    builder.onLoad({filter: /.*/, namespace: "completion-port"}, () => ({contents: `
      export {autocompletion,pickedCompletion} from ${JSON.stringify(join(root, "node_modules/@codemirror/autocomplete/dist/index.js").replaceAll("\\", "/"))};
      export function currentCompletions(state){return globalThis.__slashUiPort.active(state)}
      export function closeCompletion(view){globalThis.__slashUiPort.closed.push(view);return true}
    `, loader: "js", resolveDir: root}));
    builder.onResolve({filter: /^\.\/dom$/}, args => args.importer.endsWith("slash-commands.ts") ? {path: "slash-error-port", namespace: "slash-error-port"} : null);
    builder.onLoad({filter: /.*/, namespace: "slash-error-port"}, () => ({contents: 'export function reportError(error){globalThis.__slashUiPort.errors.push(error)}', loader: "js"}));
    builder.onResolve({filter: /^\.\/workspace$/}, args => args.importer.endsWith("slash-commands.ts") ? {path: "workspace-type-port", namespace: "workspace-type-port"} : null);
    builder.onLoad({filter: /.*/, namespace: "workspace-type-port"}, () => ({contents: "export class MarkdownView {}", loader: "js"}));
  }}],
});
const api = await import(pathToFileURL(outfile).href);
after(async () => {delete globalThis.__slashUiPort; assert.equal(resolve(directory, ".."), resolve(root, ".runtime")); await rm(directory, {recursive: true, force: true});});
beforeEach(() => {globalThis.__slashUiPort = {options: [], closed: [], errors: [], active() {return this.options;}};});

function fixture(text = "Lead /Open\r\nTail Ω😀", extra = []) {
  const lf = text.replaceAll("\r\n", "\n"), pos = lf.indexOf("/Open") + 5;
  let state = EditorState.create({doc: lf, selection: {anchor: pos}, extensions: [history(), EditorState.allowMultipleSelections.of(true), ...extra]});
  const document = {defaultView: {closed: false}, createElement(tag) {return {tag, className: "", textContent: "", children: [], append(...nodes) {this.children.push(...nodes);}};}}, file = {path: "Note.md"}, adapter = {};
  const f = {root: "fixture", text, file, editorEnabled: true, publications: [], ran: [], recents: null, document, adapter, statuses: null};
  const view = f.view = {hasFocus: true, dom: {ownerDocument: document, isConnected: true}, get state() {return state;}, dispatch(value) {
    const transaction = value.startState ? value : state.update(value);
    assert.equal(transaction.startState, state); state = transaction.state; f.publications.push(transaction); f.afterPublish?.(transaction);
  }};
  const editor = {editor: {cm: view}, file};
  const command = {id: "open", name: "Open note", callback() {}};
  const app = f.app = {
    changingVault: false,
    vault: {rootPath: "fixture", readOnly: false, getAdapterOwner: () => adapter, getFileByPath: path => path === file.path ? file : null},
    core: {isEnabled: () => f.editorEnabled, state: id => ({settings: id === "command-palette" ? {pinned: []} : {}})},
    workspace: {activeEditor: editor},
    commands: {commands: {open: command}, status() {f.onStatus?.(); return f.statuses ?? Object.values(this.commands).map(c => ({id: c.id, name: c.name, enabled: true}));}, async execute(id) {f.ran.push({id, text: state.doc.toString()});}},
    hotkeyManager: {getActiveHotkeys: () => [{modifiers: ["Mod"], key: "o"}]},
    loadLocalStorage: () => f.recents,
    saveLocalStorage(_key, value) {f.recents = value; f.afterRemember?.();},
  };
  f.slash = new api.SlashCommands(app);
  f.offer = () => {const result = f.slash.complete({view, state, pos: state.selection.main.head}); __slashUiPort.options = result?.options ?? []; return result;};
  f.accept = async (result, from = result.from, to = result.to) => {
    const chosen = result.options[0]; chosen.apply(view, chosen, from, to); await new Promise(resolve => setImmediate(resolve));
  };
  return f;
}

test("command base order preserves pinned sequence, recent sequence and alphabetic remainder", () => {
  const commands = [{id: "b", name: "Beta"}, {id: "z", name: "Zulu"}, {id: "a", name: "Alpha"}, {id: "r", name: "Recent"}];
  assert.deepEqual(api.commandPaletteOrder(commands, ["missing", "z", "b"], ["r", "z"]).map(c => c.id), ["z", "b", "r", "a"]);
  assert.deepEqual(commands.map(c => c.id), ["b", "z", "a", "r"]);
  assert.throws(() => api.commandPaletteOrder(commands, "bad", []), /Pinned commands/);
});
test("native command collation is numeric and base-sensitive with stable accent/case ties", () => {
  const commands = [{id: "10", name: "Command10"}, {id: "2", name: "Command2"}, {id: "1", name: "Command1"}, {id: "e", name: "éclair"}, {id: "E", name: "Eclair"}];
  assert.deepEqual(api.commandPaletteOrder(commands, [], []).map(c => c.id), ["1", "2", "10", "e", "E"]);
});
test("command name score wins over pin strength; shortcut labels are not search terms", () => {
  const commands = api.commandPaletteOrder([{id: "pin", name: "Another Open command", detail: "Ctrl+P"}, {id: "exact", name: "Open"}], ["pin"], []);
  assert.equal(api.commandMatches(commands, "Open")[0].item.id, "exact");
  assert.deepEqual(api.commandMatches(commands, "Ctrl+P"), []);
  assert.deepEqual(api.commandMatches(commands, "").map(c => c.item.id), ["pin", "exact"]);
});
test("recent choices move to front, stay unique and persist at100 without rewriting settings", () => {
  let value = Array.from({length: 120}, (_, i) => "command-" + i), writes = 0;
  const store = {loadLocalStorage(key) {assert.equal(key, "recent-commands"); return value;}, saveLocalStorage(key, next) {assert.equal(key, "recent-commands"); value = JSON.parse(JSON.stringify(next)); writes++;}};
  api.rememberCommandChoice(store, "command-50"); assert.equal(value.length, 100); assert.equal(value[0], "command-50"); assert.equal(new Set(value).size, 100);
  api.rememberCommandChoice(store, "new"); assert.equal(value[0], "new"); assert.equal(writes, 2);
  assert.deepEqual(api.recentCommandIds(null), []);
});
test("a live Slash choice removes exactly its query once, keeps Unicode tail and has one isolated Undo/Redo", async () => {
  const f = fixture(), before = f.view.state, result = f.offer(); assert.ok(result);
  await f.accept(result);
  assert.equal(f.view.state.doc.toString(), "Lead \nTail Ω😀"); assert.equal(f.view.state.selection.main.head, 5);
  assert.equal(f.publications.length, 1); assert.equal(undoDepth(f.view.state), 1); assert.deepEqual(f.ran, [{id: "open", text: "Lead \nTail Ω😀"}]);
  assert.equal(f.recents, null, "Slash leaves palette-only recent choices unchanged."); assert.equal(undo(f.view), true); assert.equal(f.view.state.doc.toString(), before.doc.toString());
  assert.deepEqual(f.view.state.selection.toJSON(), before.selection.toJSON()); assert.equal(redo(f.view), true); assert.equal(f.view.state.doc.toString(), "Lead \nTail Ω😀");
});
test("autocomplete-only state effects may change EditorState while the exact doc/selection offer remains usable", async () => {
  const f = fixture(), result = f.offer(), effect = StateEffect.define(); f.view.dispatch({effects: effect.of(true)});
  const before = f.publications.length; await f.accept(result); assert.equal(f.ran.length, 1); assert.equal(f.publications.length, before + 1);
});
test("a retained Slash offer cannot consume a newer same-position query", async () => {
  const f = fixture(), result = f.offer(); f.view.dispatch({changes: {from: result.from, to: result.to, insert: "Other"}, selection: {anchor: result.from + 5}});
  const text = f.view.state.doc.toString(), publications = f.publications.length; await f.accept(result);
  assert.equal(f.view.state.doc.toString(), text); assert.equal(f.publications.length, publications); assert.deepEqual(f.ran, []); assert.equal(__slashUiPort.errors.length, 1);
});
test("changed selection/range or a dismissed completion refuses the retained callback", async () => {
  for (const [change, extraRange] of [[f => f.view.dispatch({selection: {anchor: 0}}), 0], [() => {__slashUiPort.options = [];}, 0], [() => {}, 1]]) {
    const f = fixture(), result = f.offer(); change(f); const text = f.view.state.doc.toString(), count = f.publications.length;
    await f.accept(result, result.from, result.to + extraRange);
    assert.equal(f.view.state.doc.toString(), text); assert.equal(f.publications.length, count); assert.equal(f.ran.length, 0);
  }
});
test("Slash exposes stable pre-ranked matches and current user hotkeys, including an explicit empty override", () => {
  const f = fixture(), result = f.offer(); assert.equal(result.filter, false); assert.ok(result.getMatch(result.options[0]).length > 0);
  let auxiliary = f.slash.renderAuxiliary(result.options[0], f.view.state, f.view);
  assert.deepEqual(auxiliary.children.map(node => node.textContent), ["Ctrl+O"]);
  f.app.hotkeyManager.getActiveHotkeys = () => []; const none = f.offer(); auxiliary = f.slash.renderAuxiliary(none.options[0], f.view.state, f.view);
  assert.deepEqual(auxiliary.children, []);
});
test("source root, adapter, file, focus and document retirement cannot retarget an old Slash choice", async () => {
  for (const retire of [f => {f.app.vault.rootPath = "other";}, f => {f.app.vault.getAdapterOwner = () => ({});}, f => {f.app.workspace.activeEditor.file = {path: "Note.md"};}, f => {f.view.hasFocus = false;}, f => {f.document.defaultView.closed = true;}, f => {f.view.dom.isConnected = false;}]) {
    const f = fixture(), result = f.offer(); retire(f); await f.accept(result); assert.equal(f.publications.length, 0); assert.equal(f.ran.length, 0);
  }
});
test("a replaced or disabled command is not executed and its query is retained", async () => {
  for (const change of [f => {f.app.commands.commands.open = {id: "open", name: "Open note", callback() {}};}, f => {f.statuses = [{id: "open", name: "Open note", enabled: false}];}]) {
    const f = fixture(), result = f.offer(); change(f); await f.accept(result); assert.equal(f.publications.length, 0); assert.equal(f.ran.length, 0);
  }
});
test("reentrant command availability cannot cause an old query to consume newer source", async () => {
  const f = fixture(), result = f.offer(); let once = false;
  f.onStatus = () => {if (!once) {once = true; f.view.dispatch({changes: {from: f.view.state.doc.length, insert: " newer"}});}};
  await f.accept(result); assert.equal(f.publications.length, 1); assert.ok(f.view.state.doc.toString().endsWith(" newer")); assert.equal(f.ran.length, 0);
});
test("rejected or same-text rewritten removal filters cause no publication and no command", async () => {
  for (const filter of [tr => tr.docChanged ? [] : tr, tr => tr.docChanged ? {changes: {from: 0, to: tr.startState.doc.length, insert: tr.newDoc.toString()}, selection: tr.newSelection, annotations: tr.annotations} : tr]) {
    const f = fixture(undefined, [EditorState.transactionFilter.of(filter)]), result = f.offer(); await f.accept(result); assert.equal(f.publications.length, 0); assert.equal(f.ran.length, 0); assert.equal(__slashUiPort.errors.length > 0, true);
  }
});
test("a filter that installs newer source prevents an outer publication", async () => {
  let f, nested = false; const filter = tr => {if (tr.docChanged && !nested) {nested = true; f.view.dispatch({changes: {from: f.view.state.doc.length, insert: " independent"}});} return tr;};
  f = fixture(undefined, [EditorState.transactionFilter.of(filter)]); const result = f.offer(); await f.accept(result);
  assert.equal(f.publications.length, 1); assert.ok(f.view.state.doc.toString().endsWith(" independent")); assert.equal(f.ran.length, 0);
});
test("post-publication source replacement prevents command execution", async () => {
  const f = fixture(), result = f.offer(); f.afterPublish = () => {f.app.vault.rootPath = "replacement";}; await f.accept(result);
  assert.equal(f.publications.length, 1); assert.equal(f.ran.length, 0); assert.equal(f.view.state.doc.toString(), "Lead \nTail Ω😀");
});

test("Slash consumes palette order without changing palette-only recent choices", async () => {
  const f = fixture(); f.recents = ["previous"];
  f.app.saveLocalStorage = () => {throw Error("The retained native Slash selector does not write palette recents");};
  const result = f.offer(); await f.accept(result); assert.equal(f.ran.length, 1); assert.deepEqual(f.recents, ["previous"]);
});
test("readonly/blurred/multiselection/nonempty selection and ignored Markdown contexts have no Slash offer", () => {
  for (const setup of [f => {f.view.hasFocus = false;}, f => {f.app.vault.readOnly = true;}, f => {f.app.workspace.activeEditor = null;}, f => f.view.dispatch({selection: EditorSelection.create([EditorSelection.cursor(1), EditorSelection.cursor(10)])}), f => f.view.dispatch({selection: {anchor: 5, head: 10}})]) {
    const f = fixture(); setup(f); assert.equal(f.offer(), null);
  }
  for (const extensions of [[EditorState.readOnly.of(true)], [EditorView.editable.of(false)]]) assert.equal(fixture(undefined, extensions).offer(), null);
  for (const text of ["`/Open`", "```md\n/Open\n```", "<!-- /Open -->"]) {
    const f = fixture(text); assert.equal(f.offer(), null);
  }
});
