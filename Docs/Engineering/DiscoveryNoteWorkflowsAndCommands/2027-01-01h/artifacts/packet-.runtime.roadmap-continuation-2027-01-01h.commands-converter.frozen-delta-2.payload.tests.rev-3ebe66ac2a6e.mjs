import assert from "node:assert/strict";
import {test} from "node:test";
import {readFile} from "node:fs/promises";
import {transform} from "esbuild";

// Execute the actual Commands class. Only its TextFileView type marker,
// default-hotkey table and error sink are declared ports, not a full App boot.
const source = await readFile(new URL("../client/app.ts", import.meta.url), "utf8");
const from = source.indexOf("export class Commands {"), to = source.indexOf("export class App {", from);
assert.ok(from >= 0 && to > from);
const {code} = await transform(source.slice(from, to), {loader: "ts", format: "cjs", target: "es2022"});
class TextFileView {}
const errors = [], module = {exports: {}};
new Function("module", "exports", "TextFileView", "BUILTIN_HOTKEYS", "reportError", code)(module, module.exports, TextFileView, {}, error => errors.push(error));
const {Commands} = module.exports;
function fixture(command) {
  const first = {editor: {name: "first"}, file: {path: "First.md"}}, second = {editor: {name: "replacement"}, file: {path: "Replacement.md"}};
  const app = {changingVault: false, vault: {readOnly: false}, workspace: {activeEditor: first, getActiveViewOfType: () => first}, hotkeyManager: {addDefaultHotkeys() {}, removeDefaultHotkeys() {}}};
  const commands = new Commands(app); commands.addCommand(command);
  return {app, commands, first, second, review: {command, current: () => true}};
}

test("ordinary calls retain callback receiver, async completion and editor call signatures", async () => {
  let done = false;
  const ordinary = {id: "ordinary", name: "Ordinary", async callback() {assert.equal(this, ordinary); await Promise.resolve(); done = true;}};
  const f = fixture(ordinary); await f.commands.execute("ordinary"); assert.equal(done, true);
  const editor = {id: "editor", name: "Editor", editorCallback(actual, view) {assert.equal(this, editor); assert.equal(actual, f.first.editor); assert.equal(view, f.first);}};
  f.commands.addCommand(editor); await f.commands.execute("editor");
});
test("ordinary availability and declining checks retain their original checking order", async () => {
  const calls = [], command = {id: "checked", name: "Checked", checkCallback(checking) {calls.push(checking); return checking;}};
  const f = fixture(command); await assert.rejects(f.commands.execute(command.id), /declined/); assert.deepEqual(calls, [true, false]);
  command.checkCallback = checking => {calls.push(checking); return false;};
  await assert.rejects(f.commands.execute(command.id), /unavailable/); assert.deepEqual(calls, [true, false, true]);
});
test("ordinary readonly and vault-change guards still refuse before execution", async () => {
  let ran = 0; const f = fixture({id: "edit", name: "Edit", editorCallback() {ran++;}});
  f.app.vault.readOnly = true; await assert.rejects(f.commands.execute("edit"), /unavailable/);
  f.app.vault.readOnly = false; f.app.changingVault = true; await assert.rejects(f.commands.execute("edit"), /vault change/); assert.equal(ran, 0);
});
test("ordinary executeCommandById stays synchronous boolean and dispatches once", async () => {
  let ran = 0; const f = fixture({id: "callback", name: "Callback", callback() {ran++;}});
  assert.equal(f.commands.executeCommandById("missing"), false); assert.equal(f.commands.executeCommandById("callback"), true);
  await Promise.resolve(); assert.equal(ran, 1);
});
test("reviewed editor command refuses availability callback that replaces active editor", async () => {
  let f, actual = [];
  const command = {id: "edit", name: "Edit", editorCheckCallback(checking, editor) {if (checking) {f.app.workspace.activeEditor = f.second;} else {actual.push(editor.name);} return true;}};
  f = fixture(command); await assert.rejects(f.commands.execute("edit", f.review), /changed context/); assert.deepEqual(actual, []);
});
test("reviewed callback refuses availability callback that replaces the command", async () => {
  let f, ran = 0; const command = {id: "edit", name: "Edit", checkCallback(checking) {if (checking) {f.commands.addCommand({id: "edit", name: "Replacement", callback() {ran++;}});} else {ran++;} return true;}};
  f = fixture(command); await assert.rejects(f.commands.execute("edit", f.review), /changed context/); assert.equal(ran, 0);
});
test("reviewed callback captures function identity through user availability checks", async () => {
  let f, ran = 0; const command = {id: "edit", name: "Edit", checkCallback(checking) {if (checking) {command.checkCallback = () => {ran++; return true;};} else {ran++;} return true;}};
  f = fixture(command); await assert.rejects(f.commands.execute("edit", f.review), /changed context/); assert.equal(ran, 0);
});
test("reviewed availability cannot change readonly policy or replace the vault before execution", async () => {
  for (const change of [f => {f.app.vault.readOnly = true;}, f => {f.app.vault = {readOnly: false};}]) {
    let f, ran = 0;
    const command = {id: "edit", name: "Edit", editorCheckCallback(checking) {if (checking) change(f); else ran++; return true;}};
    f = fixture(command); await assert.rejects(f.commands.execute("edit", f.review), /changed context/); assert.equal(ran, 0);
  }
});
test("effectful review predicate cannot retarget or invoke a newer editor callback", async () => {
  let ran = 0; const command = {id: "edit", name: "Edit", editorCallback() {ran++;}};
  const f = fixture(command); f.review.current = () => {f.app.workspace.activeEditor = f.second; return true;};
  await assert.rejects(f.commands.execute("edit", f.review), /changed context/); assert.equal(ran, 0);
});
test("review recheck runs after availability and immediately before the captured callback", async () => {
  const calls = []; let live = true;
  const command = {id: "edit", name: "Edit", checkCallback(checking) {calls.push(checking ? "available" : "action"); if (checking) live = false; return true;}};
  const f = fixture(command); f.review.current = () => {calls.push("lease"); return live;};
  await assert.rejects(f.commands.execute("edit", f.review), /changed context/); assert.deepEqual(calls, ["lease", "available", "lease"]);
});
test("successful reviewed action uses captured receiver/editor once and may change its own source", async () => {
  let ran = 0; const command = {id: "edit", name: "Edit", editorCheckCallback(checking, editor, view) {assert.equal(this, command); assert.equal(editor, f.first.editor); assert.equal(view, f.first); if (!checking) {ran++; f.first.editor.text = "new source";} return true;}};
  const f = fixture(command); f.review.current = () => !f.first.editor.text;
  await f.commands.execute("edit", f.review); assert.equal(ran, 1); assert.equal(f.first.editor.text, "new source");
});
test("review requires an exact true lease and preserves application error identity", async () => {
  let ran = 0; const failure = new Error("actual callback failure"), command = {id: "run", name: "Run", callback() {ran++; throw failure;}};
  const f = fixture(command); f.review.current = () => 1;
  await assert.rejects(f.commands.execute("run", f.review), /changed context/); assert.equal(ran, 0);
  f.review.current = () => true; await assert.rejects(f.commands.execute("run", f.review), error => error === failure); assert.equal(ran, 1);
});

test("reviewed generic checks cannot replace the captured active editor during availability", async () => {
  let f, ran = 0;
  const command = {id: "format", name: "Format", checkCallback(checking) {if (checking) f.app.workspace.activeEditor = f.second; else ran++; return true;}};
  f = fixture(command); let error; try {await f.commands.execute("format", f.review);} catch (issue) {error = issue;}
  assert.equal(ran, 0, "Generic editor actions must not act in a replacement context"); assert.match(error?.message ?? "", /changed context/);
});
