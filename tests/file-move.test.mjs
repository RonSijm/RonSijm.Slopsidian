import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { root } from "./host.mjs";
const require = createRequire(import.meta.url);
let api, directory;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/file-move-tests-"));
  const outfile = join(directory, "move.cjs");
  await build({ stdin: { contents: 'export * from "./client/file-move-model"; export * from "./client/file-move"; export {Vault,TFile,TFolder} from "./client/vault";', resolveDir: root, loader: "ts" }, outfile, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  api = require(outfile);
});
after(async () => { assert.ok(resolve(directory).startsWith(resolve(root, ".runtime") + (process.platform === "win32" ? "\\" : "/"))); await rm(directory, { recursive: true, force: true }); });
const entry = (path, kind = "file") => ({ path, kind });
test("relative destination grammar accepts root, literal Unicode and completed folder slashes", () => {
  for (const [value, expected] of [["", "/"], ["/", "/"], ["Folder Ω", "Folder Ω"], ["Folder Ω/", "Folder Ω"], ["A/B", "A/B"], ["report <literal>", null]]) {
    if (expected === null) assert.throws(() => api.moveFolderPath(value)); else assert.equal(api.moveFolderPath(value), expected);
  }
});
for (const path of ["/outside", "C:/outside", "\\\\server\\x", "a\\b", "a//b", "a/../b", "a/./b", ".obsidian", "a/.hidden", "CON", "lpt1.md", "com¹.bin", "trailing.", "trailing ", "a\u0000b", "a\nb", "https://host", "a/".repeat(600)]) {
  test("typed move refuses unsafe destination " + JSON.stringify(path), () => assert.throws(() => api.moveFolderPath(path)));
}
test("mixed selection deduplicates selected descendants without a twenty-item selection cap", () => {
  const folder = entry("Tree", "folder"), file = entry("Tree/Child.bin"), other = entry("Peer.bin"), many = Array.from({ length: 31 }, (_, i) => entry("Items/" + i + ".md"));
  assert.deepEqual(api.topLevelMoveEntries([file, folder, other, folder, ...many]), [folder, other, ...many]);
  assert.equal(api.planFileMoves(many, "/", many).length, 31);
});
test("ambiguous selection and root cannot enter a move plan", () => {
  assert.throws(() => api.topLevelMoveEntries([entry("/", "folder")]));
  assert.throws(() => api.topLevelMoveEntries([entry("A.md"), entry("a.md")]));
  assert.throws(() => api.topLevelMoveEntries([]));
});
test("whole-batch collision preflight refuses a later conflicting item", () => {
  const selected = [entry("From/First.md"), entry("Else/Last.bin")];
  assert.throws(() => api.planFileMoves(selected, "To", [...selected, entry("To/last.bin")]), /already exists/);
  assert.throws(() => api.planFileMoves([entry("A/Same.md"), entry("B/Same.md")], "To", []), /same destination/);
});
test("plans preserve names, binary extensions, root targets and explicit current-folder no-ops", () => {
  const folder = entry("Tree", "folder"), bin = entry("From/Raw.fixturebin"), stay = entry("To/Already.md");
  assert.deepEqual(api.planFileMoves([folder, bin, stay], "To", [folder, bin, stay]).map(({ from, to, noop }) => ({ from, to, noop })), [
    { from: "Tree", to: "To/Tree", noop: false }, { from: "From/Raw.fixturebin", to: "To/Raw.fixturebin", noop: false }, { from: "To/Already.md", to: "To/Already.md", noop: true },
  ]);
  assert.equal(api.planFileMoves([bin], "/", [bin])[0].to, "Raw.fixturebin");
  for (const target of ["Tree", "Tree/Sub", "tree/sub/Deep"]) assert.throws(() => api.planFileMoves([folder], target, [folder]), /itself/);
});

function fixture({ folder = false, readOnly = false } = {}) {
  const vault = new api.Vault(async () => assert.fail("Capturing a move must not read or save note contents"));
  vault.setSnapshot({ root: "C:/Owned vault", name: "Owned vault", files: [
    { path: "Source/Note.md", name: "Note.md", basename: "Note", extension: "md", stat: { mtime: 1, ctime: 1, size: 10 } },
    { path: "Source/Sub/Raw.bin", name: "Raw.bin", basename: "Raw", extension: "bin", stat: { mtime: 2, ctime: 2, size: 8 } },
  ], folders: ["Source", "Source/Sub", "Destination"] });
  Object.defineProperty(vault, "readOnly", { configurable: true, get: () => readOnly });
  const document = { defaultView: { closed: false }, body: { isConnected: true } }, parent = {}, tree = {}, group = {}, mutation = {}, creators = {}, file = vault.getFileByPath("Source/Note.md");
  let owned = true, type = "markdown";
  const view = { file, isLoaded: true, containerEl: { isConnected: true, ownerDocument: document } };
  const leaf = { id: "owned", view, parent, pinned: true, getRoot: () => tree, isVisible: () => true };
  const workspace = { windows: [], registeredViewCreators: creators, isChangingLayout: false, isChangingFiles: false, getLeafById: id => id === leaf.id && owned ? leaf : null,
    getGroup: () => group, viewTypeForExtension: extension => extension === "md" ? type : null, ownsFileMutation: value => value === mutation };
  leaf.workspace = workspace;
  const app = { workspace, vault, core: { busy: false }, changingVault: false }, selection = [folder ? vault.getAbstractFileByPath("Source") : file];
  const offer = api.captureFileMove(app, selection, document, leaf);
  assert.ok(offer);
  return { app, workspace, vault, file, document, parent, tree, group, view, leaf, selection, mutation, offer, setOwned: value => owned = value, setType: value => type = value };
}
test("move offer captures a writable source without reading, saving or activating it", () => { const f = fixture(); assert.equal(f.offer.current(), true); assert.equal(f.view.file, f.file); });
for (const mode of ["app workspace", "app vault", "root", "adapter", "core", "busy", "changing vault", "layout", "foreign mutation", "selection", "file path", "parent", "name", "mtime", "size", "ctime", "provider", "creator", "leaf", "view", "pin", "group", "tree", "hidden", "window", "document", "disconnected"]) {
  test("captured move refuses retired " + mode + " before any writes", () => {
    const f = fixture();
    if (mode === "app workspace") f.app.workspace = {};
    if (mode === "app vault") f.app.vault = {};
    if (mode === "root") f.vault.rootPath = "different";
    if (mode === "adapter") f.vault.adapter = {};
    if (mode === "core") f.app.core = {};
    if (mode === "busy") f.app.core.busy = true;
    if (mode === "changing vault") f.app.changingVault = true;
    if (mode === "layout") f.workspace.isChangingLayout = true;
    if (mode === "foreign mutation") f.workspace.isChangingFiles = true;
    if (mode === "selection") f.selection.push(f.file);
    if (mode === "file path") f.file.path = "else.md";
    if (mode === "parent") f.file.parent = {};
    if (mode === "name") f.file.name = "Else.md";
    if (mode === "mtime") f.file.stat.mtime++;
    if (mode === "ctime") f.file.stat.ctime++;
    if (mode === "size") f.file.stat.size++;
    if (mode === "provider") f.setType("plugin-view");
    if (mode === "creator") f.workspace.registeredViewCreators.markdown = () => {};
    if (mode === "leaf") f.setOwned(false);
    if (mode === "view") f.leaf.view = {};
    if (mode === "pin") f.leaf.pinned = false;
    if (mode === "group") f.workspace.getGroup = () => ({});
    if (mode === "tree") f.leaf.getRoot = () => ({});
    if (mode === "hidden") f.leaf.isVisible = () => false;
    if (mode === "window") f.document.defaultView.closed = true;
    if (mode === "document") f.view.containerEl.ownerDocument = {};
    if (mode === "disconnected") f.view.containerEl.isConnected = false;
    assert.equal(f.offer.current(), false);
    assert.throws(() => f.offer.open(), /changed/);
  });
}
test("only the exact workspace-owned mutation token passes a queued move guard", () => {
  const f = fixture(); f.workspace.isChangingFiles = true;
  assert.equal(f.offer.current(f.mutation), true); assert.equal(f.offer.current({}), false); assert.equal(f.offer.current(f.mutation), false);
});
test("cached read-only captures stay disabled and refuse forced invocation", () => { const f = fixture({ readOnly: true }); assert.equal(f.offer.current(), false); assert.throws(() => f.offer.open()); });
test("folder captures include descendant object and metadata identities", () => {
  const f = fixture({ folder: true }); assert.equal(f.offer.current(), true);
  f.vault.getFileByPath("Source/Sub/Raw.bin").stat.size++; assert.equal(f.offer.current(), false);
});
test("an acknowledgement cannot silently adopt a changed unrelated selected file", () => {
  const f = fixture(), second = f.vault.getFileByPath("Source/Sub/Raw.bin"), selection = [f.file, second];
  const offer = api.captureFileMove(f.app, selection, f.document, f.leaf); assert.ok(offer);
  second.stat.size++;
  offer.acknowledge(offer.entries[0], f.file.path, f.file.path, []);
  assert.equal(offer.current(), false);
});
