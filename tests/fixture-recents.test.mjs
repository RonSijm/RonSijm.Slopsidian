import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { captureFixtureRecents } from "../tools/fixture-recents.mjs";
import { mixedOwnersExact } from "../tools/mixed-files-owners.mjs";
import { root } from "./host.mjs";

let directory, api;

function mixedCopyRecentsProof({ prior, created, actual, alter }) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "__bookmarkFileCase"), model = new api.RecentFiles(); model.load(actual);
  const leaf = { id: "owned-copy" }, workspace = { activeLeaf: leaf, recentFiles: model };
  const state = { active: leaf, stamps: [], initialPaths: new Map(), recents: prior, createdRecentPaths: created, recentModel: model, recentConstructor: api.RecentFiles, recentMethods: ["load", "serialize", "collect", "rename"].map(key => [key, model[key]]) };
  globalThis.__bookmarkFileCase = { w: workspace, mixedFiles: state }; alter?.(workspace, model);
  try { return mixedOwnersExact(() => ({ exact: true }), leaf.id); }
  finally { if (descriptor) Object.defineProperty(globalThis, "__bookmarkFileCase", descriptor); else delete globalThis.__bookmarkFileCase; }
}

test("mixed-copy owner checks retain normal binary-category eviction and the exact older Markdown order", () => {
  const prior = ["Original.md", "Peer.md"], created = Array.from({ length: 12 }, (_, i) => "Copied/" + (i + 1) + ".bin"), actual = [...created.slice(1).reverse(), ...prior];
  const proof = mixedCopyRecentsProof({ prior, created, actual }); assert.equal(proof.exact, true); assert.equal(proof.recentsRespectCategoryLimits, true);
});

test("mixed-copy owner checks retain the real independent image and attachment category limits", () => {
  const prior = ["Original.md"], images = Array.from({ length: 12 }, (_, i) => "Image " + (i + 1) + ".PNG"), binaries = Array.from({ length: 12 }, (_, i) => "Raw " + (i + 1) + ".bin"), created = [...images, ...binaries];
  // The final attachment is newest; previous images/attachments each retain their original category allowance.
  const actual = [...binaries.slice(1).reverse(), ...images.slice(2).reverse(), ...prior]; assert.equal(mixedCopyRecentsProof({ prior, created, actual }).exact, true);
});

test("mixed-copy owner checks refuse unexpected loss below capacity", () => {
  assert.throws(() => mixedCopyRecentsProof({ prior: ["Original.md", "Peer.md"], created: ["Copied.md"], actual: ["Copied.md", "Original.md"] }), /Recent files changed beyond/);
});

test("mixed-copy owner checks refuse unacknowledged entries and reordering after category eviction", () => {
  const prior = ["Original.md", "Peer.md"], created = Array.from({ length: 12 }, (_, i) => "Copied/" + (i + 1) + ".bin"), actual = [...created.slice(1).reverse(), ...prior];
  assert.throws(() => mixedCopyRecentsProof({ prior, created, actual: ["Foreign.bin", ...actual.slice(1)] }), /Recent files changed beyond/);
  assert.throws(() => mixedCopyRecentsProof({ prior, created, actual: [...actual.slice(0, -2), "Peer.md", "Original.md"] }), /Recent files changed beyond/);
});

test("mixed-copy owner checks refuse a replaced collection even when its visible paths are identical", () => {
  const actual = ["Copied.md", "Original.md"];
  assert.throws(() => mixedCopyRecentsProof({ prior: ["Original.md"], created: ["Copied.md"], actual, alter: workspace => { workspace.recentFiles = new api.RecentFiles(); workspace.recentFiles.load(actual); } }), /collection owner or producer changed/);
});

test("mixed-copy owner checks refuse a replaced producer rather than replaying through a modified policy", () => {
  assert.throws(() => mixedCopyRecentsProof({ prior: ["Original.md"], created: [], actual: ["Original.md"], alter: (_workspace, model) => { const collect = model.collect; model.collect = function (...args) { return collect.apply(this, args); }; } }), /collection owner or producer changed/);
});
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime", "fixture-recents-tests-"));
  const output = join(directory, "actual-model.cjs");
  await build({ stdin: { contents: 'export {Workspace} from "./client/workspace";export {FileView} from "./client/views";export {TFile} from "./client/vault";export {RecentFiles} from "./client/recent-files";export {Events} from "./client/events";export {EditorState} from "@codemirror/state";export {history,undoDepth,redoDepth} from "@codemirror/commands";', resolveDir: root },
    outfile: output, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  api = createRequire(import.meta.url)(output);
});
after(async () => {
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/fixture-recents-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

function fixture({ original = "CRLF note.md", paths = [], ownMethod = false } = {}) {
  const files = new Map(), leaves = [], rootNode = {}, vaultRoot = {}, document = {}, calls = [];
  const vault = { rootPath: "owned-vault", adapter: {}, getRoot: () => vaultRoot, getAbstractFileByPath: path => files.get(path) ?? null,
    getFileByPath: path => files.get(path) ?? null, readBinary: async file => file.bytes.buffer.slice(file.bytes.byteOffset, file.bytes.byteOffset + file.bytes.byteLength) };
  const create = path => { const file = new api.TFile(vault, { path, stat: { ctime: 1, mtime: 1, size: 9 } }); files.set(path, file); return file; };
  const app = { vault, changingVault: false, plugins: { modules: { "@codemirror/commands": api } }, attachments: { last: null } };
  const workspace = Object.assign(Object.create(api.Workspace.prototype), new api.Events(), { app, rootSplit: rootNode,
    layoutReady: true, restoring: false, restorationFailed: false, recentFiles: new api.RecentFiles(), recentFilesRoot: vault.rootPath,
    recentFilesState: { future: { keep: ["opaque", 9001] } }, leaves: () => [...leaves], getLeafById: id => leaves.find(leaf => leaf.id === id) ?? null,
    requestSaveLayout: async () => { calls.push("save-layout"); } });
  app.workspace = workspace; workspace.recentFiles.load(paths);
  const leafFor = (file, id = "leaf-" + leaves.length) => {
    const leaf = { id, parent: {}, getRoot: () => rootNode };
    const cm = { state: api.EditorState.create({ doc: "Exact original λ\r\nbody", extensions: [api.history()] }) }, editor = { cm, getValue: () => cm.state.doc.toString() };
    const session = { document: { content: editor.getValue(), version: "v1", hasBom: true } };
    leaf.view = Object.assign(Object.create(api.FileView.prototype), { navigation: true, file, editor, session, containerEl: { ownerDocument: document, isConnected: true }, getMode: () => "source" });
    leaves.push(leaf); return leaf;
  };
  const source = leafFor(create(original), "original"); workspace.activeLeaf = source; workspace.lastNotifiedFile = source.view.file;
  if (ownMethod) Object.defineProperty(workspace, "addRecentFile", { configurable: true, writable: false, enumerable: true, value: api.Workspace.prototype.addRecentFile });
  const descriptor = Object.getOwnPropertyDescriptor(workspace, "addRecentFile"), renameDescriptor = Object.getOwnPropertyDescriptor(workspace.recentFiles, "rename");
  const begin = createdPaths => captureFixtureRecents(app, { scope: "actual-workspace-model", createdPaths });
  const activate = leaf => { workspace.activeLeaf = leaf; workspace.notifyActiveFile(); };
  const seed = (lease, names) => { lease.created(names); return names.map(path => { const file = create(path); workspace.addRecentFile(file); return file; }); };
  const depart = (lease, file) => { const target = leafFor(file); lease.departTo(target, file); activate(target); lease.endDeparture(); return target; };
  return { app, workspace, vault, files, leaves, create, leafFor, source, begin, seed, depart, activate, calls, descriptor, renameDescriptor };
}

for (const original of ["CRLF note.md", "Welcome.md"]) {
  test(`actual Workspace departure of ${original} is replayed and exact empty recents are restored`, () => {
    const f = fixture({ original }), names = ["Owned/Alpha.md", "Owned/Beta.md", "Owned/Catalog.base"], lease = f.begin(names);
    const [alpha, beta, base] = f.seed(lease, names), target = f.depart(lease, base);
    assert.deepEqual(f.workspace.recentFiles.serialize(), [original, base.path, beta.path, alpha.path]);
    f.workspace.addRecentFile(base); f.workspace.addRecentFile(base);
    f.leaves.splice(f.leaves.indexOf(target), 1); f.workspace.activeLeaf = f.source;
    const proof = lease.restore();
    assert.equal(proof.effects.filter(effect => effect.kind === "original-departure").length, 1);
    assert.ok(proof.effects.every(effect => effect.admitted)); assert.equal(proof.descriptorRestored, true);
    assert.deepEqual(proof.after, []); assert.deepEqual(f.workspace.recentFiles.serialize(), []);
    assert.equal(Object.getOwnPropertyDescriptor(f.workspace, "addRecentFile"), undefined);
    assert.equal(Object.getOwnPropertyDescriptor(f.workspace.recentFiles, "rename"), undefined);
  });
}

test("an original already in recents is moved by the actual producer and restored in its exact prior order", () => {
  const before = ["Other.md", "CRLF note.md", "Older.md"], f = fixture({ paths: before }), lease = f.begin(["Owned/One.md"]);
  const [file] = f.seed(lease, ["Owned/One.md"]); f.depart(lease, file);
  assert.equal(f.workspace.recentFiles.serialize()[0], "CRLF note.md"); lease.restore();
  assert.deepEqual(f.workspace.recentFiles.serialize(), before);
});

test("the original RecentFiles category limits and eviction are replayed rather than filtering original paths", () => {
  const before = Array.from({ length: 40 }, (_, index) => "Original " + index + ".md"), f = fixture({ paths: before }), lease = f.begin(["Owned/One.md"]);
  const [file] = f.seed(lease, ["Owned/One.md"]); f.depart(lease, file);
  assert.ok(f.workspace.recentFiles.serialize().length < before.length); lease.restore(); assert.deepEqual(f.workspace.recentFiles.serialize(), before);
});

test("an explicitly owned readonly-style tab may target an existing TFile without pretending it was created", () => {
  const f = fixture(), file = f.create("Existing.md"), lease = f.begin([]); f.vault.readOnly = true;
  f.depart(lease, file); f.workspace.addRecentFile(file); const proof = lease.restore();
  assert.deepEqual(proof.created, []); assert.equal(proof.effects.at(-1).kind, "owned-target"); assert.deepEqual(proof.after, []);
});

test("exact own and inherited producer descriptors are restored, including nonwritable/enumerable flags", () => {
  const f = fixture({ ownMethod: true }), lease = f.begin([]); const original = f.workspace.recentFiles.serialize(); lease.restore();
  assert.deepEqual(Object.getOwnPropertyDescriptor(f.workspace, "addRecentFile"), f.descriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(f.workspace.recentFiles, "rename"), f.renameDescriptor);
  assert.deepEqual(f.workspace.recentFiles.serialize(), original);
});

for (const mutation of ["unrelated-add", "original-reorder", "original-loss", "unobserved-collect"]) {
  test(`cleanup refuses ${mutation} and leaves that actual newer state untouched`, () => {
    const f = fixture({ paths: ["Keep.md", "Older.md"] }), lease = f.begin([]);
    if (mutation === "unrelated-add") f.workspace.addRecentFile(f.create("Unrelated.md"));
    if (mutation === "original-reorder") f.workspace.recentFiles.load(["Older.md", "Keep.md"]);
    if (mutation === "original-loss") f.workspace.recentFiles.load(["Keep.md"]);
    if (mutation === "unobserved-collect") f.workspace.recentFiles.collect("Unrelated.md");
    const current = f.workspace.recentFiles.serialize(); assert.throws(() => lease.restore(), /Unrelated|unowned/);
    assert.deepEqual(f.workspace.recentFiles.serialize(), current); lease.dispose();
  });
}

for (const mutation of ["model", "root", "vault-root-object", "adapter", "opaque-owner", "opaque-field", "opaque-undefined-field", "prototype", "collect-method"]) {
  test(`cleanup refuses a changed ${mutation} owner without adopting its paths`, () => {
    const f = fixture({ paths: ["Keep.md"] }), lease = f.begin([]), model = f.workspace.recentFiles;
    if (mutation === "model") f.workspace.recentFiles = new api.RecentFiles();
    if (mutation === "root") f.vault.rootPath = "other-vault";
    if (mutation === "vault-root-object") f.vault.getRoot = () => ({});
    if (mutation === "adapter") f.vault.adapter = {};
    if (mutation === "opaque-owner") f.workspace.recentFilesState = structuredClone(f.workspace.recentFilesState);
    if (mutation === "opaque-field") f.workspace.recentFilesState.future.keep.push("changed");
    if (mutation === "opaque-undefined-field") f.workspace.recentFilesState.future.unrelated = undefined;
    if (mutation === "prototype") Object.setPrototypeOf(model, Object.create(Object.getPrototypeOf(model)));
    if (mutation === "collect-method") model.collect = () => false;
    const current = f.workspace.recentFiles.serialize(); assert.throws(() => lease.restore(), /owner changed/);
    assert.deepEqual(f.workspace.recentFiles.serialize(), current); lease.dispose();
  });
}

for (const mutation of ["leaf", "view", "parent", "file-identity", "document", "session", "saved", "doc", "selection", "mode"]) {
  test(`the exact original ${mutation} cannot be rebased by recent cleanup`, () => {
    const f = fixture({ paths: ["Keep.md"] }), lease = f.begin([]), owner = f.source.view;
    if (mutation === "leaf") f.leaves.splice(0, 1, { ...f.source });
    if (mutation === "view") f.source.view = { ...owner };
    if (mutation === "parent") f.source.parent = {};
    if (mutation === "file-identity") f.create(owner.file.path);
    if (mutation === "document") owner.containerEl.ownerDocument = {};
    if (mutation === "session") owner.session = { ...owner.session };
    if (mutation === "saved") owner.session.document = { ...owner.session.document };
    if (mutation === "doc") owner.editor.cm.state = owner.editor.cm.state.update({ changes: { from: 0, insert: "dirty" } }).state;
    if (mutation === "selection") owner.editor.cm.state = owner.editor.cm.state.update({ selection: { anchor: 2 } }).state;
    if (mutation === "mode") owner.getMode = () => "preview";
    assert.throws(() => lease.restore(), /source\/session\/document owner changed/); assert.deepEqual(f.workspace.recentFiles.serialize(), ["Keep.md"]); lease.dispose();
  });
}

test("an unexpected producer still delegates once and preserves its actual return value and mutation", () => {
  const f = fixture(), method = f.workspace.addRecentFile; let count = 0; const result = {};
  Object.defineProperty(f.workspace, "addRecentFile", { configurable: true, value(file) { count++; method.call(this, file); return result; } });
  const lease = f.begin([]), file = f.create("Unrelated.md"); assert.equal(f.workspace.addRecentFile(file), result); assert.equal(count, 1);
  assert.equal(f.workspace.recentFiles.serialize()[0], file.path); assert.match(lease.diagnostics().effects[0].error, /unowned/);
  assert.throws(() => lease.restore(), /Unrelated|unowned/); lease.dispose();
});

test("an original producer error is rethrown unchanged and cannot authorize cleanup", () => {
  const f = fixture(), error = new Error("Original failure"); Object.defineProperty(f.workspace, "addRecentFile", { configurable: true, value() { throw error; } });
  const lease = f.begin(["Owned.md"]); lease.created(["Owned.md"]); const file = f.create("Owned.md");
  assert.throws(() => f.workspace.addRecentFile(file), issue => issue === error); assert.throws(() => lease.restore(), /Original failure/); lease.dispose();
});

test("a failed diagnostic read cannot block the real producer or replace its original error", () => {
  const f = fixture(), result = {}, error = new Error("Original thrown after corruption"); let calls = 0, throws = false;
  Object.defineProperty(f.workspace, "addRecentFile", { configurable: true, value() { calls++; if (throws) throw error; return result; } });
  const lease = f.begin([]); f.workspace.recentFiles.paths = null;
  assert.equal(f.workspace.addRecentFile(f.source.view.file), result); assert.equal(calls, 1);
  throws = true; assert.throws(() => f.workspace.addRecentFile(f.source.view.file), issue => issue === error); assert.equal(calls, 2);
  assert.ok(lease.diagnostics().effects.every(effect => effect.before.snapshotError && effect.after.snapshotError)); lease.dispose();
});

test("a later producer or rename observer is never overwritten on failure/disposal", () => {
  const f = fixture(), lease = f.begin([]), add = () => {}, rename = () => false;
  f.workspace.addRecentFile = add; f.workspace.recentFiles.rename = rename;
  assert.throws(() => lease.restore(), /observer owner changed/); assert.throws(() => lease.dispose(), /newer/);
  assert.equal(f.workspace.addRecentFile, add); assert.equal(f.workspace.recentFiles.rename, rename);
});

for (const name of ["addRecentFile", "rename"]) {
  test(`a newer ${name} descriptor is preserved even when its function identity is unchanged`, () => {
    const f = fixture(), lease = f.begin([]), owner = name === "rename" ? f.workspace.recentFiles : f.workspace;
    Object.defineProperty(owner, name, { ...Object.getOwnPropertyDescriptor(owner, name), enumerable: true });
    const descriptor = Object.getOwnPropertyDescriptor(owner, name); assert.throws(() => lease.restore(), /observer owner changed/);
    assert.throws(() => lease.dispose(), /newer/); assert.deepEqual(Object.getOwnPropertyDescriptor(owner, name), descriptor);
  });
}

for (const name of ["addRecentFile", "rename"]) {
  test(`a changed inherited ${name} producer cannot hide behind the temporary own observer`, () => {
    const f = fixture({ paths: ["Keep.md"] }), lease = f.begin([]), owner = name === "rename" ? api.RecentFiles.prototype : api.Workspace.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(owner, name), newer = () => false;
    try {
      Object.defineProperty(owner, name, { ...descriptor, value: newer });
      assert.throws(() => lease.restore(), /owner changed/); assert.deepEqual(f.workspace.recentFiles.serialize(), ["Keep.md"]); lease.dispose();
      assert.equal(owner[name], newer);
    } finally { Object.defineProperty(owner, name, descriptor); }
  });
}

for (const mutation of ["unarmed", "wrong-active", "wrong-notification", "replaced-target", "second-departure"]) {
  test(`an original departure is refused when ${mutation}`, () => {
    const f = fixture(), file = f.create("Existing.md"), lease = f.begin([]), target = f.leafFor(file);
    if (mutation !== "unarmed") lease.departTo(target, file);
    f.workspace.activeLeaf = mutation === "wrong-active" ? f.source : target;
    f.workspace.lastNotifiedFile = mutation === "wrong-notification" ? f.source.view.file : file;
    if (mutation === "replaced-target") f.create(file.path);
    f.workspace.addRecentFile(f.source.view.file);
    if (mutation === "second-departure") { lease.endDeparture(); f.workspace.addRecentFile(f.source.view.file); }
    assert.throws(() => lease.restore(), /Unrelated|unowned|retired/); assert.ok(lease.diagnostics().effects.some(effect => !effect.admitted)); lease.dispose();
  });
}

test("an unfinished owned activation refuses restoration", () => {
  const f = fixture(), file = f.create("Existing.md"), lease = f.begin([]); lease.departTo(f.leafFor(file), file);
  assert.throws(() => lease.restore(), /unfinished/); lease.dispose();
});

test("the real RecentFiles rename is replayed only under an exact owned file/from/to lease", () => {
  const before = ["Keep.md"], f = fixture({ paths: before }), lease = f.begin(["Owned.md"]), [file] = f.seed(lease, ["Owned.md"]);
  for (const [from, to] of [["Owned.md", "Moved.md"], ["Moved.md", "Owned.md"]]) {
    lease.expectRename(file, from, to); f.files.delete(from); file.path = to; f.files.set(to, file); f.workspace.recentFiles.rename(from, to); lease.endRename();
  }
  assert.deepEqual(lease.restore().after, before);
});

test("an acknowledged exclusive write may bind its real post-refresh TFile without a create notification", () => {
  const f = fixture({ paths: ["Keep.md"] }), lease = f.begin(["Owned.md"]); lease.created(["Owned.md"]);
  const file = f.create("Owned.md"); lease.confirmCreated(file.path, file); lease.expectRename(file, file.path, "Moved.md");
  f.files.delete(file.path); file.path = "Moved.md"; f.files.set(file.path, file);
  assert.equal(f.workspace.recentFiles.rename("Owned.md", file.path), false); lease.endRename();
  assert.deepEqual(lease.restore().after, ["Keep.md"]);
});

for (const mutation of ["undeclared", "duplicate", "existing", "reused-identity", "missing-identity"]) {
  test(`exclusive creation enrollment refuses ${mutation}`, () => {
    const f = fixture(), lease = f.begin(["Owned.md"]);
    if (mutation === "undeclared") assert.throws(() => lease.created(["Other.md"]), /exclusive/);
    if (mutation === "duplicate") assert.throws(() => lease.created(["Owned.md", "Owned.md"]), /exclusive/);
    if (mutation === "existing") { f.create("Owned.md"); assert.throws(() => lease.created(["Owned.md"]), /exclusive/); }
    if (mutation === "reused-identity") {
      const [file] = f.seed(lease, ["Owned.md"]); f.create(file.path); assert.throws(() => lease.confirmCreated(file.path, f.files.get(file.path)), /identity/);
      assert.throws(() => lease.restore(), /replaced/);
    }
    if (mutation === "missing-identity") { lease.created(["Owned.md"]); f.create("Owned.md"); assert.throws(() => lease.restore(), /never acknowledged/); }
    lease.dispose();
  });
}

for (const mutation of ["unarmed", "wrong-path", "replacement", "unobserved"]) {
  test(`a rename lease refuses ${mutation} without erasing its recent effect`, () => {
    const f = fixture(), lease = f.begin(["Owned.md"]), [file] = f.seed(lease, ["Owned.md"]);
    if (mutation !== "unarmed") lease.expectRename(file, "Owned.md", "Moved.md");
    if (mutation !== "unobserved") {
      f.files.delete("Owned.md"); file.path = "Moved.md"; f.files.set(file.path, file);
      if (mutation === "replacement") f.create(file.path);
      f.workspace.recentFiles.rename("Owned.md", mutation === "wrong-path" ? "Other.md" : "Moved.md");
    }
    const current = f.workspace.recentFiles.serialize(); assert.throws(() => lease.restore(), /Unrelated|unowned|unfinished/);
    assert.deepEqual(f.workspace.recentFiles.serialize(), current); lease.dispose();
  });
}

async function importFixture() {
  const f = fixture(), path = "Pasted image.png", sourceFile = f.create("Owned source.md"), lease = f.begin([path]), source = f.leafFor(sourceFile), bytes = Uint8Array.of(137, 80, 78, 71);
  let current = true;
  lease.provisionImport(path, source.view, btoa(String.fromCharCode(...bytes)), () => current);
  const file = f.create(path); file.bytes = bytes; f.workspace.addRecentFile(file);
  f.app.attachments.last = { root: f.vault.rootPath, note: sourceFile.path, inserted: true, error: "", confirmed: [{ path, markdown: "![image](" + path + ")" }] };
  return { ...f, lease, path, file, source, revoke: () => { current = false; } };
}
test("a genuine provisional attachment create requires accepted receipt plus exact actual binary before restoration", async () => {
  const f = await importFixture(); await f.lease.confirmImport(f.path); const proof = f.lease.restore();
  assert.equal(proof.imports[0].confirmed, true); assert.equal(proof.effects[0].kind, "provisional-import"); assert.deepEqual(proof.after, []);
});

test("a provisional import cannot enroll a path outside the original absent-path declaration", () => {
  const f = fixture(), lease = f.begin(["Planned.png"]), source = f.leafFor(f.create("Owned source.md"));
  assert.throws(() => lease.provisionImport("Unplanned.png", source.view, "AQ==", () => true), /image-create lease/); lease.dispose();
});

test("confirmed imported file replacement is refused before paths can be restored", async () => {
  const f = await importFixture(); await f.lease.confirmImport(f.path); f.create(f.path);
  assert.throws(() => f.lease.restore(), /replaced/); assert.deepEqual(f.workspace.recentFiles.serialize(), [f.path]); f.lease.dispose();
});

for (const mutation of ["unconfirmed", "bytes", "receipt", "attachment-owner", "source-owner", "current", "held-read-current"]) {
  test(`provisional import refuses ${mutation} and retains actual recents`, async () => {
    const f = await importFixture();
    if (mutation === "bytes") f.file.bytes = Uint8Array.of(1, 2);
    if (mutation === "receipt") f.app.attachments.last.inserted = false;
    if (mutation === "attachment-owner") f.app.attachments = { last: f.app.attachments.last };
    if (mutation === "source-owner") f.source.view.session = { ...f.source.view.session };
    if (mutation === "current") f.revoke();
    if (mutation === "held-read-current") { const read = f.vault.readBinary; f.vault.readBinary = async file => { const bytes = await read(file); f.revoke(); return bytes; }; }
    if (mutation !== "unconfirmed") await assert.rejects(f.lease.confirmImport(f.path), /receipt|source|bytes/);
    const paths = f.workspace.recentFiles.serialize(); assert.throws(() => f.lease.restore(), /unfinished/); assert.deepEqual(f.workspace.recentFiles.serialize(), paths); f.lease.dispose();
  });
}

test("the renderer factory is self-contained when compiled from toString", () => {
  const f = fixture(), factory = Function("return (" + captureFixtureRecents.toString() + ")")(), lease = factory(f.app, { scope: "serialized", createdPaths: [] });
  assert.equal(lease.restore().scope, "serialized");
});
