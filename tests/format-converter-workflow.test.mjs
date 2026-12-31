import assert from "node:assert/strict";
import {after, afterEach, test} from "node:test";
import {mkdtemp, rm} from "node:fs/promises";
import {join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {build} from "esbuild";
import {errorLogStub} from "./error-log-stub.mjs";
import {environment} from "./command-converter-dom.mjs";
const root = fileURLToPath(new URL("../", import.meta.url)), directory = await mkdtemp(join(root, ".runtime/converter-ui-tests-")), outfile = join(directory, "converter.mjs");
await build({stdin: {contents: 'export {FormatConverter} from "./client/format-converter"; export {FileManager} from "./client/file-manager"; export {TFile} from "./client/vault"; export {parseMarkdown,convertMarkdownFormats} from "./client/markdown"; export {configureBrowserHost} from "./client/contracts";', loader: "ts", resolveDir: root}, outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub]});
const api = await import(pathToFileURL(outfile).href);
after(async () => {assert.equal(resolve(directory, ".."), resolve(root, ".runtime")); await rm(directory, {recursive: true, force: true});});
const globals = ["document", "window", "Node", "HTMLElement", "HTMLInputElement", "HTMLTextAreaElement", "HTMLSelectElement", "HTMLDialogElement", "SVGSVGElement"];
const original = Object.fromEntries(globals.map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
afterEach(() => {for (const key of globals) {if (original[key]) Object.defineProperty(globalThis, key, original[key]); else delete globalThis[key];}});
const deferred = () => {let resolve; const promise = new Promise(done => resolve = done); return {promise, resolve};};
function fixture(inputs = {"B.md": "^^B^^\r\nΩ😀", "A.md": "^^A^^\r\nΩ😀", "C.md": "plain\r\n"}) {
  const doc = environment(), saved = new Map(), files = new Map(), writes = [], accepted = [], config = {useMarkdownLinks: false, newLinkFormat: "shortest"};
  const f = {doc, writes, accepted, files, saved, config, dirty: false, owner: {}, refreshes: 0, enabled: true};
  const vault = f.vault = {rootPath: "converter-fixture", readOnly: false, getAdapterOwner: () => f.owner, getFiles: () => [...files.values()], getFileByPath: path => files.get(path),
    getConfig: key => config[key], assertWritable() {if (this.readOnly) throw Error("Read-only vault");},
    async writeDocument(path, content, version, create, ack, options) {
      writes.push({path, content, version, create, options: options && {...options}});
      assert.equal(create, false); assert.equal(saved.get(path).version, version, "optimistic saved version");
      await f.beforeWrite?.(path);
      if (f.writeError) throw f.writeError;
      const value = {file: {...saved.get(path).file}, content, version: "v" + writes.length}; saved.set(path, value); ack?.(structuredClone(value));
      await f.afterAck?.(path); return value;
    }};
  for (const [path, content] of Object.entries(inputs)) {
    const name = path.split("/").at(-1), entry = {path, name, basename: name.slice(0, -3), extension: "md", stat: {ctime: 123, mtime: 456, size: Buffer.byteLength(content)}};
    files.set(path, new api.TFile(vault, entry)); saved.set(path, {file: entry, content, version: "old-" + path});
  }
  const app = f.app = {vault, changingVault: false,
    workspace: {get hasUnsavedChanges() {return f.dirty;}, async withFileMutation(action) {return action({});}, acceptExternalDocuments(values) {accepted.push(...structuredClone(values)); f.onAccept?.();}},
    metadataCache: {async refresh() {f.refreshes++; await f.onRefresh?.();}, async pause() {}, resume() {},
      getDocuments: () => [...saved.values()].map(document => ({document, text: document.content, cache: api.parseMarkdown(document.content)})),
      getDocument: path => {const document = saved.get(path); return document && {document, text: document.content, cache: api.parseMarkdown(document.content)};},
      getIssues: () => f.issues ?? [], fileToLinktext: file => file.basename},
    core: {isEnabled: () => f.enabled, state: () => ({settings: {}}), run: action => Promise.resolve().then(action)},
  };
  app.fileManager = new api.FileManager(app); f.converter = new api.FormatConverter(app);
  f.open = () => {f.converter.open(); return f.converter.modal;};
  f.control = (name, value) => [...f.converter.modal.contentEl.querySelectorAll("*")].find(node => name in node.dataset && (value === undefined || node.dataset[name] === value));
  f.click = action => f.control("formatAction", action).fire("click");
  f.check = (name, value, checked = true) => {const node = f.control(name, value); assert.ok(node, name + ":" + value); node.checked = checked; f.converter.modal.contentEl.children.find(node => node.tagName === "FIELDSET").fire("change", {target: node}); return node;};
  f.wait = async () => {for (let i = 0; f.converter.busy && i < 50; i++) await new Promise(resolve => setImmediate(resolve)); assert.equal(f.converter.busy, false, "owned operation settles");};
  f.preview = async (sequential = true) => {f.open(); f.check("formatOption", "roam-highlights"); if (sequential) f.check("formatSequential"); f.click("preview"); await f.wait();};
  f.confirm = () => {const node = f.control("formatConfirm"); node.checked = true; node.fire("change");};
  return f;
}

test("actual converter previews all saved notes in path order without writing and default batch remains atomic", async () => {
  const f = fixture(); await f.preview(false); assert.equal(f.writes.length, 0);
  assert.deepEqual(f.converter.modal.contentEl.querySelectorAll("details").map(node => node.dataset.formatPath), ["A.md", "B.md"]);
  assert.match(f.control("formatStatus").textContent, /3 Markdown files inspected; 2 would change/);
  let edits; f.app.fileManager.applyMarkdownEdits = async (root, values) => {assert.equal(root, f.vault.rootPath); edits = values; return values.map(edit => ({...f.saved.get(edit.path), content: edit.content, version: "atomic"}));};
  f.confirm(); f.click("apply"); await f.wait(); assert.equal(edits.length, 2); assert.equal(f.writes.length, 0); assert.equal(f.control("formatAction", "undo").hidden, false);
});
test("actual sequential UI Cancel retains in-flight ACK, exact partial counts and reopen Undo", async () => {
  const f = fixture(); await f.preview(); f.confirm(); const entered = deferred(), release = deferred();
  f.beforeWrite = async () => {entered.resolve(); await release.promise;}; f.click("apply"); await entered.promise;
  assert.equal(f.control("formatAction", "cancel").disabled, false); f.click("cancel"); release.resolve(); await f.wait();
  assert.deepEqual(f.writes.map(row => row.path), ["A.md"]); assert.equal(f.saved.get("A.md").content, "==A==\r\nΩ😀"); assert.equal(f.saved.get("B.md").content, "^^B^^\r\nΩ😀");
  const status = f.control("formatStatus"); assert.equal(status.dataset.formatStatus, "apply-cancelled"); assert.equal(status.dataset.formatModified, "1"); assert.equal(status.dataset.formatRemaining, "1");
  f.converter.modal.close(); f.open(); assert.match(f.control("formatStatus").textContent, /1 confirmed changes/);
  f.beforeWrite = null; f.click("undo"); await f.wait(); assert.equal(f.saved.get("A.md").content, "^^A^^\r\nΩ😀"); assert.equal(f.writes[1].version, "v1");
  assert.equal(f.control("formatAction", "undo").hidden, true);
});
test("post-ACK error is visibly partial, retains receipt, and stops without retry", async () => {
  const f = fixture(); await f.preview(); f.confirm(); f.afterAck = () => {throw Error("inventory unavailable");}; f.click("apply"); await f.wait();
  assert.equal(f.writes.length, 1); assert.equal(f.control("formatStatus").dataset.formatStatus, "apply-error"); assert.match(f.control("formatError").textContent, /save acknowledged; retained for Undo/);
  assert.equal(f.control("formatAction", "undo").hidden, false); assert.equal(f.saved.get("A.md").content, "==A==\r\nΩ😀");
});
test("keeping confirmed changes explicitly clears only the receipt and permits a new preview", async () => {
  const f = fixture(); await f.preview(); f.confirm(); f.click("apply"); await f.wait();
  assert.equal(f.writes.length, 2); f.click("keep"); assert.equal(f.writes.length, 2);
  assert.equal(f.control("formatStatus").dataset.formatStatus, "kept"); assert.equal(f.control("formatAction", "undo").hidden, true);
  assert.equal(f.control("formatAction", "preview").disabled, false); assert.equal(f.saved.get("A.md").content, "==A==\r\nΩ😀");
});
test("inverse conversion refuses an externally changed note and retains its exact remaining receipt", async () => {
  const f = fixture(); await f.preview(); f.confirm(); f.click("apply"); await f.wait();
  f.saved.set("B.md", {...f.saved.get("B.md"), version: "external", content: "External draft\r\n"});
  f.click("undo"); await f.wait();
  assert.equal(f.saved.get("B.md").content, "External draft\r\n"); assert.equal(f.saved.get("A.md").content, "==A==\r\nΩ😀");
  assert.equal(f.control("formatStatus").dataset.formatStatus, "undo-error"); assert.equal(f.converter.batch.run.undoCount, 2);
});
test("closing an in-flight sequential dialog retains its old ACK and clears only its old busy state", async () => {
  const f = fixture(); await f.preview(); f.confirm(); const entered = deferred(), release = deferred();
  f.beforeWrite = async () => {entered.resolve(); await release.promise;}; f.click("apply"); await entered.promise;
  const old = f.converter.modal; old.close(); assert.equal(old.isOpen, false); release.resolve(); await f.wait();
  assert.equal(f.converter.modal, null); assert.equal(f.writes.length, 1); f.open(); assert.equal(f.control("formatAction", "undo").hidden, false);
});
test("changing link preferences during refresh or after preview refuses instead of adopting them", async () => {
  const f = fixture(); f.onRefresh = () => {f.config.useMarkdownLinks = true;}; await assert.rejects(f.converter.prepare(["roam-highlights"], true, false), /link preferences changed/);
  f.onRefresh = null; await f.preview(); f.confirm(); f.config.newLinkFormat = "absolute"; f.click("apply"); await f.wait(); assert.equal(f.writes.length, 0); assert.match(f.control("formatError").textContent, /link preferences changed/);
});
test("numeric conversion uses actual FileManager Markdown/wiki preferences without touching existing captioned links", async () => {
  const f = fixture({"Folder/20200101 Topic.md": "target", "Source.md": "[[20200101]] and [[20200101|Keep]]\r\n"});
  f.config.useMarkdownLinks = true; f.config.newLinkFormat = "absolute";
  const plan = await f.converter.prepare(["zettelkasten-aliases"], true, false);
  assert.equal(plan.changes.length, 1); assert.equal(plan.changes[0].content, "[Topic](Folder/20200101%20Topic.md) and [[20200101|Keep]]\r\n");
  const legacy = api.convertMarkdownFormats("[[1]]", ["zettelkasten-links"], () => ({link: "Folder/1 Name", title: "1 Name"})); assert.equal(legacy.content, "[[Folder/1 Name]]");
  assert.throws(() => api.convertMarkdownFormats("[[1]]", ["zettelkasten-links"], () => ({link: "x", title: "x", format: () => "bad\nlink"})), /one nonempty link/);
});
test("native timestamp retention is explicit and captures original values through apply and Undo", async () => {
  const f = fixture(); await f.preview(); f.check("formatTimestamps"); f.click("preview"); await f.wait(); f.confirm(); f.click("apply"); await f.wait();
  assert.equal(f.writes.length, 2); assert.deepEqual(f.writes.map(row => row.options), [{ctime: 123, mtime: 456}, {ctime: 123, mtime: 456}]);
  f.click("undo"); await f.wait(); assert.equal(f.writes.length, 4); assert.deepEqual(f.writes.slice(2).map(row => row.options), [{ctime: 123, mtime: 456}, {ctime: 123, mtime: 456}]);
});
test("single-note guard rechecks dirty views after metadata await before any write", async () => {
  const f = fixture(); f.onRefresh = () => {f.dirty = true;}; const before = f.saved.get("A.md");
  await assert.rejects(f.app.fileManager.applyMarkdownEdit(f.vault.rootPath, {path: "A.md", version: before.version, content: "new"}), /open view changed/); assert.equal(f.writes.length, 0); assert.equal(f.accepted.length, 0);
});
test("single-note ACK survives newer dirty view or root replacement without overwriting its draft", async () => {
  for (const mutation of [f => {f.dirty = true;}, f => {f.owner = {};}, f => {f.vault.rootPath = "different";}]) {
    const f = fixture(), before = f.saved.get("A.md"), receipts = []; f.afterAck = () => mutation(f);
    await assert.rejects(f.app.fileManager.applyMarkdownEdit(f.vault.rootPath, {path: "A.md", version: before.version, content: "new"}, undefined, {current: () => true, acknowledged: value => receipts.push(value)}), /saved/);
    assert.equal(receipts.length, 1); assert.equal(receipts[0].content, "new"); assert.equal(f.accepted.length, 0);
  }
});
test("single-note refusal preserves default write options, owner/version/create guards and workspace acknowledgement", async () => {
  const f = fixture(), before = f.saved.get("A.md"), receipts = [];
  await assert.rejects(f.app.fileManager.applyMarkdownEdit(f.vault.rootPath, {path: "A.md", version: null, create: true, content: "new"}), /existing Markdown/);
  const result = await f.app.fileManager.applyMarkdownEdit(f.vault.rootPath, {path: "A.md", version: before.version, content: "new"}, undefined, {current: () => true, acknowledged: value => receipts.push(value)});
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0].options, undefined); assert.equal(receipts[0].version, result.version); assert.equal(f.accepted[0].version, result.version);
});
test("frontmatter conversion preserves unknown data and byte-sensitive untouched notes", async () => {
  const f = fixture({"A.md": "---\r\nalias: One\r\nfuture: {keep: [false, 0, Ω]}\r\n---\r\n^^body^^\r\n", "Untouched.md": "\ufeffplain\r\nΩ😀\r\n"});
  const plan = await f.converter.prepare(["frontmatter"], true, false); assert.equal(plan.changes.length, 1);
  assert.deepEqual(api.parseMarkdown(plan.changes[0].content).frontmatter.future, {keep: [false, 0, "Ω"]});
  assert.equal(plan.changes[0].content.slice(plan.changes[0].content.indexOf("\r\n---\r\n") + 7), "^^body^^\r\n");
  assert.equal(f.saved.get("Untouched.md").content, "\ufeffplain\r\nΩ😀\r\n"); assert.equal(f.writes.length, 0);
});
test("browser timestamp retention is unavailable and refuses before the first write", async () => {
  api.configureBrowserHost({request: async () => {throw Error("not an API test");}});
  const f = fixture(); await f.preview(); assert.equal(f.control("formatTimestamps").disabled, true);
  await assert.rejects(f.converter.prepare(["roam-highlights"], true, true), /cannot set physical file timestamps/);
  const before = f.saved.get("A.md"); await assert.rejects(f.app.fileManager.applyMarkdownEdit(f.vault.rootPath, {path: "A.md", version: before.version, content: "new"}, {mtime: 10}), /cannot set physical/); assert.equal(f.writes.length, 0);
});

test("Cancel during single-note planning remains cancellation and stops after that attempted note", async () => {
  const f = fixture(); await f.preview(); f.confirm(); const entered = deferred(), release = deferred(); let held = false;
  f.onRefresh = async () => {if (!held) {held = true; entered.resolve(); await release.promise;}};
  f.click("apply"); await entered.promise; f.click("cancel"); release.resolve(); await f.wait();
  const state = f.control("formatStatus"); assert.equal(state.dataset.formatStatus, "apply-cancelled");
  assert.ok(f.writes.length <= 1); assert.equal(f.control("formatError").textContent, "");
});
