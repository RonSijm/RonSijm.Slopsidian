import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { EditorState, EditorSelection, Compartment } from "@codemirror/state";
import { history, undo, redo, undoDepth } from "@codemirror/commands";
import { root } from "./host.mjs";
import { errorLogStub } from "./error-log-stub.mjs";
let temporary, subject;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); temporary = await mkdtemp(join(root, ".runtime/editor-formatting-tests-"));
  const output = join(temporary, "formatting.mjs");
  await build({ stdin: { contents: 'export * from "./client/editor-formatting"; export * from "./client/editor-formatting-menu"; export * from "./client/editor-formatting-commands"; export {MarkdownView} from "./client/workspace"; export {markdownSupport} from "./client/editor-language"; export {retireLeafMenuIntent} from "./client/leaf-menu-intent"; export {editorInputConfiguration} from "./client/editor-barrier";', resolveDir: root }, outfile: output, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub] });
  subject = await import(pathToFileURL(output).href);
});
after(async () => { if (temporary) { assert.match(relative(root, temporary).replaceAll("\\", "/"), /^\.runtime\/editor-formatting-tests-[^/]+$/); await rm(temporary, { recursive: true }); } });

function fixture(value = "alpha", ranges = [[0, value.length]], separator = "\n") {
  const lock = new Compartment(), events = [];
  const cm = { state: EditorState.create({ doc: value, selection: EditorSelection.create(ranges.map(([a, h]) => EditorSelection.range(a, h))), extensions: [EditorState.allowMultipleSelections.of(true), EditorState.lineSeparator.of(separator), subject.markdownSupport, subject.editorInputConfiguration, history(), lock.of([])] }), composing: false, compositionStarted: false, focused: 0,
    focus() { this.focused++; }, dispatch(...specs) { const transaction = specs[0]?.startState ? specs[0] : this.state.update(...specs); this.state = transaction.state; events.push(transaction); } };
  cm.dispatch = cm.dispatch.bind(cm);
  return { cm, events, lock, editor: { cm, focus: () => cm.focus() }, text: () => cm.state.sliceDoc(), selected: () => cm.state.sliceDoc(cm.state.selection.main.from, cm.state.selection.main.to) };
}
const apply = (f, action) => subject.formatMarkdown(f.editor, action);

for (const [action, marker] of [["bold", "**"], ["italic", "*"], ["strikethrough", "~~"], ["highlight", "=="], ["code", "`"], ["math", "$"], ["comment", "%%"]]) {
  test(`${action} is a real reversible, separately undoable editor transaction`, () => {
    const f = fixture(); assert.equal(apply(f, action), true); assert.equal(f.text(), marker + "alpha" + marker); assert.equal(f.selected(), "alpha");
    assert.equal(subject.markdownFormatChecked(f.cm.state, action), true); assert.equal(apply(f, action), true); assert.equal(f.text(), "alpha");
    assert.equal(undoDepth(f.cm.state), 2); assert.equal(undo(f.cm), true); assert.equal(f.text(), marker + "alpha" + marker); assert.equal(undo(f.cm), true); assert.equal(f.text(), "alpha");
    assert.equal(redo(f.cm), true); assert.equal(f.text(), marker + "alpha" + marker);
  });
}
test("inline edits preserve backwards selections and independent multiple selections", () => {
  const f = fixture("alpha beta", [[5, 0], [6, 10]]); apply(f, "bold"); assert.equal(f.text(), "**alpha** **beta**");
  assert.ok(f.cm.state.selection.ranges[0].anchor > f.cm.state.selection.ranges[0].head); assert.equal(f.cm.state.selection.ranges.length, 2);
  apply(f, "bold"); assert.equal(f.text(), "alpha beta"); assert.deepEqual(f.cm.state.selection.ranges.map(r => [r.anchor, r.head]), [[5, 0], [6, 10]]);
});
test("caret formatting expands the local word and unwraps a containing parsed span", () => {
  const f = fixture("word tail", [[2, 2]]); apply(f, "bold"); assert.equal(f.text(), "**word** tail"); assert.equal(f.cm.state.selection.main.head, 6);
  f.cm.dispatch({ selection: { anchor: 4 } }); apply(f, "bold"); assert.equal(f.text(), "word tail"); assert.equal(f.cm.state.selection.main.head, 2);
});
test("literal escaped punctuation is not treated as an enclosing formatting span", () => {
  const f = fixture("\\*word*", [[2, 6]]); assert.equal(subject.markdownFormatChecked(f.cm.state, "italic"), false); apply(f, "bold"); assert.equal(f.text(), "\\***word***");
});
test("code spans choose a fence that can contain literal backticks", () => {
  const f = fixture("a`b"); apply(f, "code"); assert.equal(f.text(), "``a`b``"); apply(f, "code"); assert.equal(f.text(), "a`b");
});
test("inline code padding preserves literal edge backticks and spaces through a full toggle roundtrip", () => {
  for (const value of ["`alpha", "alpha`", "`alpha`", "`", "``", " alpha ", "  alpha  ", "   "]) {
    const f = fixture(value), wasCode = subject.markdownFormatChecked(f.cm.state, "code"); apply(f, "code"); if (!wasCode) { assert.equal(f.selected(), value); }
    apply(f, "code"); assert.equal(f.text(), value, JSON.stringify(value)); undo(f.cm); undo(f.cm); assert.equal(f.text(), value);
  }
});
test("an empty inline formatting placeholder toggles off without accumulating delimiters", () => {
  for (const action of ["bold", "italic", "strikethrough", "highlight", "code", "math", "comment"]) {
    const f = fixture("", [[0, 0]]); apply(f, action); assert.equal(subject.markdownFormatChecked(f.cm.state, action), true, action);
    apply(f, action); assert.equal(f.text(), "", action); assert.equal(f.cm.state.selection.main.head, 0); undo(f.cm); assert.ok(f.text().length); undo(f.cm); assert.equal(f.text(), "");
  }
});
test("checked formatting follows parsed nesting and real complete code fences", () => {
  const strong = fixture("**alpha**"); assert.equal(subject.markdownFormatChecked(strong.cm.state, "italic"), false); apply(strong, "italic"); assert.equal(strong.text(), "***alpha***");
  const code = fixture("``a`b``"); apply(code, "code"); assert.equal(code.text(), "a`b");
  for (const [action, marker] of [["highlight", "=="], ["math", "$"], ["comment", "%%"]]) {
    const f = fixture(marker + "alpha" + marker, [[marker.length + 2, marker.length + 2]]); assert.equal(subject.markdownFormatChecked(f.cm.state, action), true); apply(f, action); assert.equal(f.text(), "alpha");
  }
});
test("overlapping word expansion refuses atomically without changing any selection or history", () => {
  const f = fixture("alphabet", [[2, 2], [6, 6]]), state = f.cm.state;
  assert.throws(() => apply(f, "bold"), /overlap|same Markdown span/i); assert.equal(f.cm.state, state); assert.equal(f.events.length, 0);
});
test("all heading levels preserve quote/indent prefixes and transform endpoint lines once", () => {
  for (let level = 0; level <= 6; level++) {
    const f = fixture("> ## alpha\n\n  beta", [[0, 17]]); apply(f, `heading-${level}`);
    assert.equal(f.text(), "> " + (level ? "#".repeat(level) + " " : "") + "alpha\n\n  " + (level ? "#".repeat(level) + " " : "") + "beta");
    assert.equal(subject.markdownFormatChecked(f.cm.state, `heading-${level}`), level === 0, "the included blank line remains normal text");
    undo(f.cm); assert.equal(f.text(), "> ## alpha\n\n  beta");
  }
});
test("line formatting includes a selected endpoint at column zero and deduplicates overlapping lines", () => {
  const f = fixture("one\ntwo\nthree", [[0, 4], [6, 8]]); apply(f, "bullet-list"); assert.equal(f.text(), "- one\n- two\n- three");
});
test("bullet and numbered list conversion retains nested quotes and uses the original all-one numbering", () => {
  const f = fixture("> - alpha\n> 2. beta"); apply(f, "numbered-list"); assert.equal(f.text(), "> 1. alpha\n> 1. beta"); apply(f, "numbered-list"); assert.equal(f.text(), "> alpha\n> beta");
  apply(f, "bullet-list"); assert.equal(f.text(), "> - alpha\n> - beta"); apply(f, "bullet-list"); assert.equal(f.text(), "> alpha\n> beta");
});
test("task lists retain their bullet style and cycle unchecked, checked and unchecked again", () => {
  const f = fixture("* alpha\n2. beta"); apply(f, "checklist"); assert.equal(f.text(), "* [ ] alpha\n2. [ ] beta");
  apply(f, "checklist"); assert.equal(f.text(), "* [x] alpha\n2. [x] beta"); apply(f, "checklist"); assert.equal(f.text(), "* [ ] alpha\n2. [ ] beta");
});
test("quote applies missing markers and removes existing quote prefixes in a second action", () => {
  const f = fixture("one\n> two\n\nthree"); apply(f, "blockquote"); assert.equal(f.text(), "> one\n> two\n> \n> three"); apply(f, "blockquote"); assert.equal(f.text(), "one\ntwo\n\nthree");
});
test("nested quotes lose one native quote layer and column-zero heading carets follow the native prefix delta", () => {
  const f = fixture("> > nested"); apply(f, "blockquote"); assert.equal(f.text(), "> nested");
  const heading = fixture("> ## alpha", [[0, 0]]); apply(heading, "heading-4"); assert.equal(heading.text(), "> #### alpha"); assert.equal(heading.cm.state.selection.main.head, 2);
});
test("link insertions retain selected labels and place the caret in the actual editable destination", () => {
  const external = fixture(); apply(external, "external-link"); assert.equal(external.text(), "[alpha]()"); assert.equal(external.cm.state.selection.main.head, 8);
  const internal = fixture(); apply(internal, "internal-link"); assert.equal(internal.text(), "[[alpha]]"); assert.equal(internal.cm.state.selection.main.head, 7);
});
for (const [action, result] of [["code-block", "```\nalpha\n```"], ["math-block", "$$\nalpha\n$$"], ["callout", "> [!NOTE]\n> alpha"], ["horizontal-rule", "\n---\n"]]) {
  test(`${action} changes the local complete lines and supports ordinary undo`, () => { const f = fixture(); apply(f, action); assert.equal(f.text(), result); undo(f.cm); assert.equal(f.text(), "alpha"); });
}
test("fenced blocks containing triple backticks remain valid and independent multiple blocks stay separate", () => {
  const f = fixture("a```b\nmiddle\ntail", [[0, 5], [13, 17]]); apply(f, "code-block"); assert.equal(f.text(), "````\na```b\n````\nmiddle\n```\ntail\n```");
});
test("callout selects its actual NOTE type and empty-line defaults match the supplied native shape", () => {
  const f = fixture("alpha\nbeta"); apply(f, "callout"); assert.equal(f.text(), "> [!NOTE]\n> alpha\n> beta"); assert.equal(f.selected(), "NOTE");
  const empty = fixture("", [[0, 0]]); apply(empty, "callout"); assert.equal(empty.text(), "\n> [!NOTE] Title\n> Contents\n"); assert.equal(empty.selected(), "NOTE");
});
test("unknown actions and unsupported multi-selection callouts cannot write", () => {
  const f = fixture("alpha beta", [[0, 5], [6, 10]]), state = f.cm.state; assert.equal(apply(f, "callout"), false); assert.equal(f.cm.state, state);
  assert.throws(() => apply(f, "made-up-action"), /Unknown Markdown/); assert.equal(f.cm.state, state);
});
test("uniform CRLF serialization and existing mixed literal CR bytes survive edits and undo", () => {
  for (const [value, separator] of [["alpha\r\nbeta", "\r\n"], ["alpha\r\nbeta\ntail", "\n"]]) {
    const f = fixture(value, [[0, 5]], separator); apply(f, "bold"); assert.equal(f.text(), "**alpha**" + value.slice(5)); undo(f.cm); assert.equal(f.text(), value);
  }
});
test("readonly facets, temporary locks, composing input and single-line-only actions refuse without a transaction", () => {
  for (const change of [f => f.cm.dispatch({ effects: f.lock.reconfigure(EditorState.readOnly.of(true)) }), f => { f.cm.composing = true; }, f => { f.cm.compositionStarted = true; }]) {
    const f = fixture(); change(f); const state = f.cm.state, count = f.events.length; assert.equal(apply(f, "bold"), false); assert.equal(f.cm.state, state); assert.equal(f.events.length, count);
  }
  for (const action of ["code", "math", "internal-link", "external-link"]) { const f = fixture("one\ntwo"); assert.equal(apply(f, action), false); assert.equal(f.text(), "one\ntwo"); }
});

function ownerFixture() {
  const f = fixture(), view = Object.create(subject.MarkdownView.prototype), vaultRoot = {}, tree = {}, doc = { defaultView: { closed: false } }, parent = {}, file = { path: "A.md" };
  const vault = { rootPath: "fixture-vault", readOnly: false, adapter: {}, getRoot: () => vaultRoot, getFileByPath: path => path === file.path ? file : null };
  const workspace = { isChangingFiles: false, isChangingLayout: false, canUseLeaf: () => true, getLeafById: () => leaf };
  const app = { workspace, vault, core: { busy: false }, changingVault: false }, leaf = { id: "A", workspace, parent, view, isBusy: false, getRoot: () => tree };
  workspace.leaves = () => [leaf];
  f.editor.getValue = f.text; f.editor.getSelection = f.selected;
  workspace.activeLeaf = leaf;
  Object.assign(view, { app, leaf, file, session: {}, mode: "source", sourceEditing: true, editor: f.editor });
  Object.defineProperties(view, { isLoaded: { value: true, writable: true }, containerEl: { value: { isConnected: true, ownerDocument: doc } } });
  return { ...f, view, app, leaf, workspace, vault, file, doc };
}
test("editor action queries and menu leases remain passive for a visible inactive pane", () => {
  const f = ownerFixture(); f.workspace.activeLeaf = { view: {} }; const state = f.cm.state;
  assert.equal(subject.canFormatMarkdownView(f.view), true); assert.equal(subject.captureEditorMenuOwner(f.view)(), true);
  assert.equal(f.cm.state, state); assert.equal(f.cm.focused, 0); assert.notEqual(f.workspace.activeLeaf, f.leaf);
});
class MenuFixture {
  items = []; groups = new Map();
  addSections() { return this; }
  setSectionSubmenu(name, value) { this.groups.set(name, value); return this; }
  addItem(callback) {
    const item = { disabled: false, checked: null, setTitle(value) { this.title = value; return this; }, setIcon(value) { this.icon = value; return this; }, setSection(value) { this.section = value; return this; }, setDisabled(value) { this.disabled = value; return this; }, setChecked(value) { this.checked = value; return this; }, onClick(value) { this.callback = value; return this; }, setSubmenu() { return this.submenu ??= new MenuFixture(); } };
    callback(item); this.items.push(item); return this;
  }
  row(name) { const item = this.items.find(item => item.title === name); assert.ok(item, name); return item; }
}
test("the actual context menu composes icon/checked/disabled Formatting, Paragraph and Insert actions passively", () => {
  const f = ownerFixture(), menu = new MenuFixture(), current = subject.captureEditorMenuOwner(f.view), state = f.cm.state;
  f.workspace.activeLeaf = { view: {} }; subject.appendMarkdownFormattingMenu(menu, f.view, current);
  assert.equal(f.cm.state, state); assert.equal(f.cm.focused, 0); assert.notEqual(f.workspace.activeLeaf, f.leaf);
  assert.equal(menu.items.filter(item => item.title === "Format").length, 1);
  const bold = menu.row("Format").submenu.row("Bold"); assert.equal(bold.icon, "bold"); assert.equal(bold.checked, false); bold.callback();
  assert.equal(f.text(), "**alpha**"); assert.notEqual(f.workspace.activeLeaf, f.leaf, "formatting the offered editor does not activate the peer");
  assert.equal(f.cm.focused, 0, "formatting the offered inactive editor retains active peer DOM focus");
  assert.equal(menu.groups.get("selection.paragraph").title, "Paragraph"); assert.equal(menu.groups.get("selection.insert").title, "Insert");
  assert.throws(() => menu.row("Heading 1").callback(), /changed/, "the original document/selection lease cannot edit the later draft");
});
test("readonly and changed owners disable or retire every formatting menu writer", () => {
  for (const change of [f => { f.vault.readOnly = true; }, f => { f.leaf.view = {}; }, f => { f.workspace.isChangingFiles = true; }, f => { f.app.core.busy = true; }]) {
    const f = ownerFixture(), current = subject.captureEditorMenuOwner(f.view), menu = new MenuFixture(); subject.appendMarkdownFormattingMenu(menu, f.view, current); const state = f.cm.state;
    change(f); assert.throws(() => menu.row("Format").submenu.row("Bold").callback(), /changed/); assert.equal(f.cm.state, state);
  }
  const f = ownerFixture(); f.vault.readOnly = true; const menu = new MenuFixture(); subject.appendMarkdownFormattingMenu(menu, f.view, subject.captureEditorMenuOwner(f.view));
  assert.equal(menu.row("Format").disabled, true); assert.equal(menu.row("Format").submenu.row("Bold").disabled, true); assert.equal(menu.groups.get("selection.paragraph").disabled, true); assert.equal(menu.groups.get("selection.insert").disabled, true);
});
test("menu leases retire changed/restored document, selection, pane intent, file, root, provider and realm owners", () => {
  const changes = [f => { f.leaf.view = {}; }, f => { f.leaf.parent = {}; }, f => { f.leaf.getRoot = () => ({}); }, f => { f.vault.adapter = {}; }, f => { f.vault.getRoot = () => ({}); }, f => { f.file.path = "B.md"; }, f => { f.view.session = {}; }, f => { f.view.sourceEditing = false; }, f => { f.view.containerEl.ownerDocument = { defaultView: {} }; }, f => { f.doc.defaultView.closed = true; }, f => { subject.retireLeafMenuIntent(f.leaf); }, f => { f.cm.dispatch({ selection: { anchor: 1 } }); }, f => { f.cm.dispatch({ changes: { from: 0, insert: "X" } }); }];
  for (const change of changes) { const f = ownerFixture(), current = subject.captureEditorMenuOwner(f.view); assert.equal(current(), true); change(f); assert.equal(current(), false); assert.equal(f.cm.focused, 0); }
  const f = ownerFixture(), current = subject.captureEditorMenuOwner(f.view); const original = f.view.session; f.view.session = {}; assert.equal(current(), false); f.view.session = original; assert.equal(current(), false);
});
test("temporary input locks and configuration changes retire a held menu even after restoration", () => {
  const f = ownerFixture(), current = subject.captureEditorMenuOwner(f.view);
  f.cm.dispatch({ effects: f.lock.reconfigure(EditorState.readOnly.of(true)) }); f.cm.dispatch({ effects: f.lock.reconfigure([]) });
  assert.equal(subject.canFormatMarkdownView(f.view), true); assert.equal(current(), false); assert.equal(f.text(), "alpha");
});
test("held clipboard paste and cut cannot cross a mutation lock, new selection, adapter or retired owner", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  try {
    for (const action of ["paste", "cut"]) for (const change of [f => { f.cm.dispatch({ effects: f.lock.reconfigure(EditorState.readOnly.of(true)) }); }, f => { f.cm.dispatch({ selection: { anchor: 2 } }); }, f => { f.vault.adapter = {}; }, f => { f.leaf.view = {}; }]) {
      let release; const held = new Promise(resolve => { release = resolve; });
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: () => held, writeText: () => held } });
      const f = ownerFixture(), current = subject.captureEditorMenuOwner(f.view), operation = f.view.editClipboard(action, current); change(f); release("incoming");
      await assert.rejects(operation, /editor or selection changed/); assert.equal(f.text(), "alpha");
    }
  } finally { if (descriptor) Object.defineProperty(navigator, "clipboard", descriptor); else delete navigator.clipboard; }
});
test("accepted clipboard text mutations use the captured editor and readonly Copy remains local-only", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard"), delivered = [];
  try {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: async () => "replacement", writeText: async value => { delivered.push(value); } } });
    const paste = ownerFixture(); await paste.view.editClipboard("paste", subject.captureEditorMenuOwner(paste.view)); assert.equal(paste.text(), "replacement"); undo(paste.cm); assert.equal(paste.text(), "alpha");
    const cut = ownerFixture(); await cut.view.editClipboard("cut", subject.captureEditorMenuOwner(cut.view)); assert.equal(cut.text(), ""); assert.equal(delivered.at(-1), "alpha");
    const copy = ownerFixture(); copy.vault.readOnly = true; await copy.view.editClipboard("copy", subject.captureEditorMenuOwner(copy.view)); assert.equal(copy.text(), "alpha"); assert.equal(delivered.at(-1), "alpha");
    await assert.rejects(copy.view.editClipboard("cut", subject.captureEditorMenuOwner(copy.view)), /no longer available/); assert.equal(copy.text(), "alpha");
  } finally { if (descriptor) Object.defineProperty(navigator, "clipboard", descriptor); else delete navigator.clipboard; }
});
test("accepted inactive clipboard edits preserve peer focus after a held acknowledgement", async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  try {
    for (const action of ["cut", "paste"]) {
      let release; const held = new Promise(resolve => { release = resolve; }); Object.defineProperty(navigator, "clipboard", { configurable: true, value: { readText: () => held, writeText: () => held } });
      const f = ownerFixture(), operation = f.view.editClipboard(action, subject.captureEditorMenuOwner(f.view)), peer = { view: {} }; f.workspace.activeLeaf = peer;
      release("incoming"); await operation; assert.equal(f.workspace.activeLeaf, peer); assert.equal(f.cm.focused, 0);
      assert.equal(f.text(), action === "cut" ? "" : "incoming");
    }
  } finally { if (descriptor) Object.defineProperty(navigator, "clipboard", descriptor); else delete navigator.clipboard; }
});
test("formatting command completion cannot steal focus after a synchronous editor listener changes the active pane", () => {
  const f = ownerFixture(), peer = { view: {} }; let commands; f.app.commands = { install(list) { commands = list; return () => {}; } }; subject.registerEditorFormattingCommands(f.app);
  const dispatch = f.cm.dispatch; f.cm.dispatch = (...args) => { dispatch(...args); f.workspace.activeLeaf = peer; };
  commands.find(c => c.id === "editor:toggle-bold").checkCallback(false); assert.equal(f.text(), "**alpha**"); assert.equal(f.workspace.activeLeaf, peer); assert.equal(f.cm.focused, 0);
});
test("all actual palette registrations guard the live active editor and preserve readonly/Reading/queued owners", () => {
  const f = ownerFixture(); let commands; f.app.commands = { install(list) { commands = list; return () => {}; } }; subject.registerEditorFormattingCommands(f.app);
  assert.equal(commands.length, 26); assert.equal(new Set(commands.map(c => c.id)).size, commands.length);
  const bold = commands.find(c => c.id === "editor:toggle-bold"); assert.equal(bold.checkCallback(true), true); assert.equal(f.text(), "alpha"); assert.equal(bold.checkCallback(false), true); assert.equal(f.text(), "**alpha**");
  f.vault.readOnly = true; assert.equal(bold.checkCallback(true), false); f.vault.readOnly = false; f.view.mode = "preview"; assert.equal(bold.checkCallback(false), false);
  f.view.mode = "source"; f.leaf.isBusy = true; assert.equal(bold.checkCallback(false), false); f.leaf.isBusy = false; f.workspace.activeLeaf = { view: {} }; assert.equal(bold.checkCallback(true), false);
});
