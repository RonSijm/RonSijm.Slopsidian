import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { mkdtemp, mkdir, writeFile, readFile, lstat, rename, rm, symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { root, startHost } from "./host.mjs";
const require = createRequire(import.meta.url);
const { createNativeFileActions, validPath } = require("../desktop/native-file-actions.cjs");
let directory, api;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/native-file-tests-"));
  const file = join(directory, "client.cjs");
  await build({ stdin: { contents: 'export * from "./client/native-file-actions";export {Vault,TFile,TFolder} from "./client/vault";export {configureBrowserHost} from "./client/contracts";', resolveDir: root, loader: "ts" }, outfile: file, platform: "node", bundle: true, format: "cjs", logLevel: "silent" });
  api = require(file);
});
after(async () => { assert.ok(resolve(directory).startsWith(resolve(root, ".runtime") + "\\") || resolve(directory).startsWith(resolve(root, ".runtime") + "/")); await rm(directory, { recursive: true, force: true }); });

async function nativeFixture(t) {
  const base = await mkdtemp(join(directory, "vault-")), relative = "Folder Ω/Stored.bin", full = join(base, ...relative.split("/"));
  await mkdir(join(base, "Folder Ω")); const bytes = Buffer.from([0xef, 0xbb, 0xbf, 0, 255, 13, 10]); await writeFile(full, bytes);
  const sender = new EventEmitter(), frame = { url: "http://127.0.0.1:123/" }, event = { sender, senderFrame: frame };
  sender.mainFrame = frame; let closing = false, selected = base, clock = 0, calls = 0, denied = false;
  const records = [];
  const resolveTarget = async (targetRoot, path) => {
    calls++;
    if (targetRoot !== selected) throw Error("selected vault changed");
    const fullPath = join(targetRoot, ...path.split("/")), stat = await lstat(fullPath);
    return { root: targetRoot, path, fullPath, stat: { type: stat.isDirectory() ? "folder" : "file", mtime: Math.trunc(stat.mtimeMs), size: stat.isFile() ? stat.size : 0 } };
  };
  const actions = createNativeFileActions({ authorize: e => !closing && e.sender === sender && e.senderFrame === frame, resolveTarget,
    now: () => clock, shell: { openPath: path => { records.push({ action: "open", path }); return denied ? "No associated application" : ""; }, showItemInFolder: path => records.push({ action: "reveal", path }) } });
  t.after(() => actions.dispose());
  const stat = await lstat(full), request = { root: base, path: relative, kind: "file", action: "open", stat: { mtime: Math.trunc(stat.mtimeMs), size: stat.size } };
  return { base, full, bytes, event, sender, records, request, actions, prepare: value => actions.handle(event, "prepare", value ?? request),
    dispatch: id => actions.handle(event, "dispatch", id), select: value => selected = value, close: () => closing = true,
    expire: () => clock = 30001, deny: () => denied = true, calls: () => calls };
}

test("native relative path grammar refuses ambiguous, hidden, absolute, URL and reserved targets", () => {
  for (const value of ["", "Folder Ω/Stored.bin", "a b.md"]) assert.equal(validPath(value), true);
  for (const value of [null, 1, "/file", "C:/file", "https://site", "\\\\server\\file", "a\\b", "a//b", "a/../b", ".obsidian/app.json", "a.", "a ", "CON", "lpt1.txt", "com¹.bin", "a\u0000b", "a\nb"]) assert.equal(validPath(value), false, String(value));
});
test("real native file and folder/root targets reach only the final declared shell boundary; bytes stay exact", async t => {
  const f = await nativeFixture(t);
  const id = await f.prepare(); assert.deepEqual(f.records, []); await f.dispatch(id);
  await assert.rejects(f.dispatch(id));
  for (const path of ["Folder Ω", ""]) await f.dispatch(await f.prepare({ root: f.base, path, action: "reveal", kind: "folder" }));
  assert.deepEqual(f.records, [{ action: "open", path: f.full }, { action: "reveal", path: join(f.base, "Folder Ω") }, { action: "reveal", path: f.base }]);
  assert.deepEqual(await readFile(f.full), f.bytes);
});
for (const mode of ["vault", "content", "replacement", "parent", "navigation", "destroyed", "crashed", "closing", "expired", "cancelled"]) test("native prepared ticket refuses " + mode + " before OS delivery", async t => {
  const f = await nativeFixture(t), id = await f.prepare();
  if (mode === "vault") f.select("foreign-root");
  if (mode === "content") await writeFile(f.full, "changed stored bytes");
  if (mode === "replacement") { await rename(f.full, f.full + ".original"); await writeFile(f.full, f.bytes); }
  if (mode === "parent") { await rename(join(f.base, "Folder Ω"), join(f.base, "old")); await mkdir(join(f.base, "Folder Ω")); await writeFile(f.full, f.bytes); }
  if (mode === "navigation") f.sender.emit("did-start-navigation", {}, "http://127.0.0.1:123/new", false, true);
  if (mode === "destroyed") f.sender.emit("destroyed");
  if (mode === "crashed") f.sender.emit("render-process-gone");
  if (mode === "closing") f.close();
  if (mode === "expired") f.expire();
  if (mode === "cancelled") await f.actions.handle(f.event, "cancel", id);
  await assert.rejects(f.dispatch(id)); assert.deepEqual(f.records, []);
});
test("foreign sender, subframe and forged ticket cannot dispatch or consume an owner's action", async t => {
  const f = await nativeFixture(t), id = await f.prepare();
  await assert.rejects(f.actions.handle({ sender: new EventEmitter(), senderFrame: f.event.senderFrame }, "dispatch", id));
  await assert.rejects(f.actions.handle({ sender: f.sender, senderFrame: {} }, "dispatch", id));
  await assert.rejects(f.dispatch("forged")); await f.dispatch(id); assert.equal(f.records.length, 1);
});
test("real directory junction is refused before any file delivery", async t => {
  const f = await nativeFixture(t), foreign = await mkdtemp(join(directory, "foreign-")); await writeFile(join(foreign, "foreign.bin"), f.bytes);
  await symlink(foreign, join(f.base, "Alias"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(f.prepare({ ...f.request, path: "Alias/foreign.bin" })); assert.deepEqual(f.records, []);
});
test("OS refusal is propagated and the consumed ticket cannot be retried", async t => {
  const f = await nativeFixture(t), id = await f.prepare(); f.deny(); await assert.rejects(f.dispatch(id), /No associated application/); await assert.rejects(f.dispatch(id)); assert.equal(f.records.length, 1);
});

function clientFixture() {
  const vault = new api.Vault(async () => assert.fail("Native action must not read or save note contents"));
  vault.setSnapshot({ root: "C:/Owned vault", name: "Owned vault", files: [{ path: "Folder/Note.md", name: "Note.md", basename: "Note", extension: "md", stat: { mtime: 1, ctime: 1, size: 10 } }], folders: ["Folder"] });
  const file = vault.getFileByPath("Folder/Note.md"), document = { defaultView: { closed: false } }, parent = {}, tree = {}, records = [];
  const workspace = { registeredViewCreators: {}, viewTypeForExtension: () => "markdown", getGroup: () => null, isChangingLayout: false, isChangingFiles: false };
  const leaf = { id: "source", workspace, parent, pinned: true, getRoot: () => tree, view: { file, isLoaded: true, containerEl: { isConnected: true, ownerDocument: document } } };
  workspace.getLeafById = id => id === leaf.id ? leaf : null;
  const ipc = { async invoke(_channel, operation, value) { records.push({ operation, value }); if (operation === "prepare") { if (f.waitPrepare) await f.waitPrepare; return "ticket"; } return true; } };
  const app = { vault, workspace, changingVault: false }, options = { ipc: () => ipc };
  const f = { app, vault, workspace, file, leaf, tree, parent, document, records, options,
    capture: (action = "open", target = file) => api.captureNativeFileAction(app, target, action, document, leaf, options) };
  return f;
}
test("client capture is passive and single-use; it never activates or saves its offered pane", async () => {
  const f = clientFixture(), action = f.capture(); assert.ok(action); assert.deepEqual(f.records, []); assert.equal(await action.run(), true);
  assert.deepEqual(f.records.map(r => r.operation), ["prepare", "dispatch"]); assert.equal(f.records[0].value.path, f.file.path); await assert.rejects(action.run());
  assert.equal(f.capture("open", f.vault.getRoot()), null);
  const rootAction = f.capture("reveal", f.vault.getRoot()); await rootAction.run(); assert.equal(f.records[2].value.path, "");
});
for (const mode of ["pin", "view", "tree", "parent", "document", "closed", "file", "stat", "provider", "adapter", "root", "readOnly", "layout", "closingWindow", "releasingWindow"]) test("client cancels queued preparation after " + mode + " ownership change", async () => {
  const f = clientFixture(); let release; f.waitPrepare = new Promise(r => release = r); const action = f.capture(), pending = action.run();
  if (mode === "pin") f.leaf.pinned = false;
  if (mode === "view") f.leaf.view = { ...f.leaf.view };
  if (mode === "tree") f.leaf.getRoot = () => ({});
  if (mode === "parent") f.leaf.parent = {};
  if (mode === "document") f.leaf.view.containerEl.ownerDocument = {};
  if (mode === "closed") f.document.defaultView.closed = true;
  if (mode === "file") f.file.path = "Other.md";
  if (mode === "stat") f.file.stat = { ...f.file.stat, size: 20 };
  if (mode === "provider") f.workspace.registeredViewCreators.markdown = () => {};
  if (mode === "adapter") f.vault.adapter = {};
  if (mode === "root") f.vault.rootPath = "C:/Other";
  if (mode === "readOnly") f.vault.readOnly = true;
  if (mode === "layout") f.workspace.isChangingLayout = true;
  if (mode === "closingWindow") f.tree.closeRequested = true;
  if (mode === "releasingWindow") f.tree.releasing = true;
  release(); assert.equal(await pending, false); assert.deepEqual(f.records.map(r => r.operation), ["prepare", "cancel"]);
});
test("a late native acknowledgement or refusal cannot report a retired owner as successful", async () => {
  for (const denied of [false, true]) {
    const f = clientFixture(); let release;
    const invoke = f.options.ipc().invoke;
    f.options.ipc().invoke = async (...args) => { if (args[1] === "dispatch") { await new Promise(r => release = r); if (denied) throw Error("Late OS refusal"); return true; } return invoke(...args); };
    const action = f.capture(), pending = action.run(); for (let i=0;i<8;i++) await Promise.resolve();
    assert.equal(typeof release, "function"); f.leaf.view = { ...f.leaf.view }; release(); assert.equal(await pending, false);
  }
});
test("readonly and browser directory mounts do not advertise native filesystem actions", () => {
  const f = clientFixture(); f.vault.readOnly = true; assert.equal(api.canUseNativeFiles(f.app, f.options), false); assert.equal(f.capture(), null);
  f.vault.readOnly = false; api.configureBrowserHost({ request() { assert.fail("Browser capability inspection must not request storage"); } });
  assert.equal(api.canUseNativeFiles(f.app, f.options), false); assert.equal(f.capture(), null);
});

test("authenticated backend resolves file/folder/root metadata without decoding text or changing bytes", async t => {
  const f = await nativeFixture(t), host = await startHost(f.base); t.after(() => host.stop());
  const query = path => "/api/files/native-target?" + new URLSearchParams({ root: f.base, path });
  for (const [path, type] of [[f.request.path, "file"], ["Folder Ω", "folder"], ["", "folder"]]) {
    const response = await host.request(query(path)), body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body)); assert.equal(body.root, f.base); assert.equal(body.path, path); assert.equal(body.stat.type, type);
  }
  for (const path of ["../escape", ".obsidian/workspace.json", "Folder Ω\\Stored.bin", "/", "missing.bin"]) assert.notEqual((await host.request(query(path))).status, 200, path);
  assert.notEqual((await host.request("/api/files/native-target?" + new URLSearchParams({ root: f.base + "other", path: f.request.path }))).status, 200);
  assert.deepEqual(await readFile(f.full), f.bytes);
});
