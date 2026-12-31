import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const root = fileURLToPath(new URL("../", import.meta.url));
let temporary, BrowserVault, VaultConfiguration, clientHost;
before(async () => {
  temporary = await mkdtemp(join(root, ".runtime", "browser-configuration-snapshot-tests-"));
  const outfile = join(temporary, "configuration.mjs");
  await build({ stdin: { contents: 'export {BrowserVault} from "./client/browser-vault"; export {VaultConfiguration} from "./client/configuration"; export {configureBrowserHost} from "./client/contracts";', resolveDir: root }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
  const module = await import(pathToFileURL(outfile).href);
  ({ BrowserVault, VaultConfiguration } = module);
  module.configureBrowserHost({ request: (...args) => clientHost.request(...args) });
});
after(async () => {
  if (temporary) {
    assert.equal(resolve(dirname(temporary)), resolve(root, ".runtime"));
    assert.match(temporary.slice(dirname(temporary).length + 1), /^browser-configuration-snapshot-tests-[^\\/]+$/);
    await rm(temporary, { recursive: true });
  }
});

// Declared FSA/configuration ports. Real Chromium snapshot invalidation and
// normal hidden-host teardown are exercised separately in the owned campaign.
class Folder {
  kind = "directory";
  children = new Map();
  constructor(name, root) { this.name = name; this.root = root ?? this; this.writes = 0; this.lookups = []; }
  async isSameEntry(other) { return this === other; }
  async queryPermission() { return "granted"; }
  async requestPermission() { return "granted"; }
  async *entries() { yield* this.children; }
  async getDirectoryHandle(name, options = {}) { return this.child(name, "directory", options.create); }
  async getFileHandle(name, options = {}) { this.lookups.push(name); return this.child(name, "file", options.create); }
  child(name, kind, create) {
    let child = this.children.get(name);
    if (!child && create) {
      child = kind === "directory" ? new Folder(name, this.root) : new DiskFile(name, this.root);
      this.children.set(name, child);
    }
    if (!child) throw new DOMException("Missing fixture entry: " + name, "NotFoundError");
    if (child.kind !== kind) throw new DOMException("Wrong fixture entry kind: " + name, "TypeMismatchError");
    return child;
  }
}
class DiskFile {
  kind = "file";
  calls = 0;
  modified = 1;
  bytes = new Uint8Array();
  read = null;
  constructor(name, root) { this.name = name; this.root = root; }
  async isSameEntry(other) { return this === other; }
  set(value) { this.bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value); this.modified++; }
  snapshot() { return new File([this.bytes], this.name, { lastModified: this.modified }); }
  async getFile() { this.calls++; return this.read ? this.read(this) : this.snapshot(); }
  async createWritable() {
    this.root.writes++;
    let content;
    return { write: async bytes => { content = bytes; }, close: async () => { this.set(content); }, abort: async () => {} };
  }
}
const initial = { promptDelete: true, future: { keep: ["λ", true, 9001] } };
const latest = { promptDelete: false, future: { keep: ["Ω", false, 9002], external: { exact: "Cafe\u0301" } } };
const raw = data => "\ufeff" + JSON.stringify(data, null, 2) + "\r\n";
const hash = text => createHash("sha256").update(text).digest("hex");
const gate = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };
function value(response) { assert.equal(response.status, 200, response.error); return response.value; }
async function fixture() {
  const folder = new Folder("Configuration fixture"), records = new Map();
  const host = new BrowserVault([], [], { list: async () => [...records.values()], put: async record => { records.set(record.id, record); } });
  await host.initialize();
  const id = await host.select(folder);
  value(await host.request("/api/vault/open", "POST", { path: id }));
  const configurationFolder = await folder.getDirectoryHandle(".obsidian", { create: true });
  const file = await configurationFolder.getFileHandle("app.json", { create: true });
  file.set(raw(initial)); configurationFolder.lookups.length = 0;
  const request = (name = "app") => host.request(`/api/configuration/${encodeURIComponent(name)}?root=${encodeURIComponent(id)}`);
  return { host, id, folder, configurationFolder, file, request };
}
function replace(f, data = latest) {
  const replacement = new DiskFile("app.json", f.folder);
  replacement.set(raw(data)); replacement.modified += 100;
  f.configurationFolder.children.set("app.json", replacement);
  return replacement;
}
function client(f) {
  clientHost = f.host;
  const app = { vault: { rootPath: f.id, adapter: f.folder, configDir: ".obsidian" } };
  const configuration = new VaultConfiguration(app);
  configuration.pollMilliseconds = 0;
  app.configuration = configuration;
  return { app, configuration };
}

test("an initially missing configuration retains empty/null semantics and never creates a preference file", async () => {
  const f = await fixture(), before = [...f.configurationFolder.children];
  assert.deepEqual(value(await f.request("hotkeys")), { root: f.id, id: "hotkeys", data: {}, version: null });
  assert.deepEqual([...f.configurationFolder.children], before);
  assert.equal(f.folder.writes, 0);
});

for (const name of ["NotFoundError", "NotReadableError"]) {
  for (const phase of ["getFile", "arrayBuffer"]) {
    test(`a post-presence ${name} at ${phase} recovers the complete fresh configuration and exact byte version`, async () => {
      const f = await fixture(); let current;
      const fail = () => { current = replace(f); throw new DOMException("Declared stale configuration " + phase, name); };
      f.file.read = file => {
        if (phase === "getFile") return fail();
        const snapshot = file.snapshot(); snapshot.arrayBuffer = async () => fail(); return snapshot;
      };
      const document = value(await f.request());
      assert.deepEqual(document, { root: f.id, id: "app", data: latest, version: hash(raw(latest)) });
      assert.equal(f.file.calls, 1);
      assert.equal(current.calls, 1);
      assert.equal(f.configurationFolder.lookups.length, 2);
      assert.equal(f.folder.writes, 0);
    });
  }
}

test("persistent disappearance after a present handle fails instead of publishing an empty default document", async () => {
  const f = await fixture(), { configuration } = client(f);
  await configuration.read("app");
  const failure = new DOMException("Removed after the configuration handle was observed", "NotFoundError");
  f.file.read = () => { f.configurationFolder.children.delete("app.json"); throw failure; };
  await assert.rejects(configuration.read("app"), error => error.status === 404 && error.message.includes(failure.message));
  assert.deepEqual(configuration.get("app", "future"), initial.future);
  assert.equal(f.file.calls, 2);
  assert.equal(f.folder.writes, 0);
});

for (const name of ["NotFoundError", "NotReadableError"]) test(`persistent ${name} has a finite fresh-read budget and preserves an explicit failure`, async () => {
  const f = await fixture();
  f.file.read = () => { throw new DOMException("Persistent configuration snapshot failure", name); };
  const response = await f.request();
  assert.equal(response.status, name === "NotFoundError" ? 404 : 409);
  assert.match(response.error, /Persistent configuration snapshot failure/);
  assert.equal(f.file.calls, 2);
  assert.equal(f.configurationFolder.lookups.length, 2);
  assert.equal(f.folder.writes, 0);
});

for (const [name, status] of [["NotAllowedError", 403], ["SecurityError", 403], ["AbortError", 409]]) test(`${name} is preserved without retrying a configuration read`, async () => {
  const f = await fixture();
  f.file.read = () => { throw new DOMException("Declared permission or cancellation failure", name); };
  const response = await f.request();
  assert.equal(response.status, status);
  assert.match(response.error, /Declared permission or cancellation failure/);
  assert.equal(f.file.calls, 1);
  assert.equal(f.configurationFolder.lookups.length, 1);
});

test("a generic error named like a stale DOM exception is not retried or replaced", async () => {
  const f = await fixture(), failure = new Error("Ordinary reader failure");
  failure.name = "NotFoundError";
  f.file.read = () => { throw failure; };
  await assert.rejects(f.request(), error => error === failure);
  assert.equal(f.file.calls, 1);
  assert.equal(f.configurationFolder.lookups.length, 1);
});

test("a stale-read-looking error before any file handle was observed is not given a post-presence retry", async () => {
  const f = await fixture(); let calls = 0;
  f.configurationFolder.getFileHandle = async () => { calls++; throw new DOMException("Directory read unavailable", "NotReadableError"); };
  const response = await f.request();
  assert.equal(response.status, 409);
  assert.match(response.error, /Directory read unavailable/);
  assert.equal(calls, 1);
  assert.equal(f.file.calls, 0);
});

for (const content of ["{broken json", "[]", "null"]) test(`malformed or non-object configuration ${content} is not normalized or retried`, async () => {
  const f = await fixture(); f.file.set(content);
  const response = await f.request();
  assert.equal(response.status, 422);
  assert.equal(f.file.calls, 1);
  assert.equal(f.configurationFolder.lookups.length, 1);
  assert.equal(new TextDecoder().decode(f.file.bytes), content);
  assert.equal(f.folder.writes, 0);
});

test("a malformed complete replacement remains a parse failure after recovery, retaining its exact bytes", async () => {
  const f = await fixture(); let replacement;
  f.file.read = () => { replacement = replace(f); replacement.set("{broken replacement"); throw new DOMException("Old snapshot invalid", "NotReadableError"); };
  const response = await f.request();
  assert.equal(response.status, 422);
  assert.equal(f.file.calls, 1);
  assert.equal(replacement.calls, 1);
  assert.equal(new TextDecoder().decode(replacement.bytes), "{broken replacement");
  assert.equal(f.folder.writes, 0);
});

test("replacement with a directory remains an explicit wrong-kind error rather than absence", async () => {
  const f = await fixture();
  f.file.read = () => { f.configurationFolder.children.set("app.json", new Folder("app.json", f.folder)); throw new DOMException("Old entry removed", "NotFoundError"); };
  const response = await f.request();
  assert.equal(response.status, 409);
  assert.match(response.error, /Wrong fixture entry kind/);
  assert.equal(f.file.calls, 1);
  assert.equal(f.folder.writes, 0);
});

test("unsupported configuration IDs stay rejected before file lookup", async () => {
  const f = await fixture();
  const response = await f.request("unknown-configuration");
  assert.equal(response.status, 404);
  assert.match(response.error, /Unsupported vault configuration/);
  assert.equal(f.configurationFolder.lookups.length, 0);
  assert.equal(f.file.calls, 0);
});

for (const [name, retire] of [
  ["same-root configuration clear", (app, configuration) => configuration.clear()],
  ["root change", app => { app.vault.rootPath = "browser-vault:replacement"; }],
  ["adapter reselection with lifecycle reset", (app, configuration) => { app.vault.adapter = {}; configuration.clear(); }],
  ["configuration-directory switch with lifecycle reset", (app, configuration) => { app.vault.configDir = ".alternate"; configuration.clear(); }],
  ["configuration owner replacement", (app, configuration) => { configuration.clear(); app.configuration = new VaultConfiguration(app); }],
]) test(`${name} cannot accept a recovered old configuration request`, async () => {
  const f = await fixture(), { app, configuration } = client(f), entered = gate(), release = gate();
  await configuration.read("app");
  f.file.read = async () => { entered.resolve(); await release.promise; replace(f); throw new DOMException("Held stale snapshot", "NotReadableError"); };
  const pending = configuration.read("app"); pending.catch(() => {});
  await entered.promise; retire(app, configuration); release.resolve();
  await assert.rejects(pending, /vault changed while reading/i);
  assert.throws(() => configuration.get("app", "future"), /Load the selected vault/);
  assert.equal(f.folder.writes, 0);
});

test("a held earlier recovered response cannot replace a newer accepted read", async () => {
  const f = await fixture(), { configuration } = client(f), entered = gate(), release = gate();
  f.file.read = () => { replace(f); throw new DOMException("Old snapshot replaced", "NotFoundError"); };
  let first = true;
  clientHost = { request: async (...args) => { const response = await f.host.request(...args); if (first) { first = false; entered.resolve(); await release.promise; } return response; } };
  const older = configuration.read("app"); await entered.promise;
  const newest = { ...latest, future: { keep: "newest accepted read" } }; replace(f, newest);
  const accepted = await configuration.read("app"); release.resolve();
  assert.deepEqual((await older).data, newest);
  assert.deepEqual(accepted.data, newest);
  assert.deepEqual(configuration.get("app", "future"), newest.future);
  assert.equal(f.folder.writes, 0);
});

test("a held recovered response cannot roll back a newer acknowledged preference write", async () => {
  const f = await fixture(), { configuration } = client(f), entered = gate(), release = gate();
  await configuration.read("app");
  f.file.read = () => { replace(f); throw new DOMException("Old snapshot replaced", "NotReadableError"); };
  let first = true;
  clientHost = { request: async (...args) => { const response = await f.host.request(...args); if (first) { first = false; entered.resolve(); await release.promise; } return response; } };
  const older = configuration.read("app"); await entered.promise;
  const accepted = await configuration.update("app", data => { data.promptDelete = true; data.future.explicit = "acknowledged"; });
  release.resolve();
  assert.deepEqual((await older).data, accepted.data);
  assert.deepEqual(configuration.get("app", "future"), { ...latest.future, explicit: "acknowledged" });
  assert.equal(f.folder.writes, 1);
});

test("a recovered PUT baseline still rejects an older client version without writing over the replacement", async () => {
  const f = await fixture(), baseline = value(await f.request()); let replacement;
  f.file.read = () => { replacement = replace(f); throw new DOMException("Original baseline replaced", "NotFoundError"); };
  const response = await f.host.request("/api/configuration/app", "PUT", { root: f.id, version: baseline.version, data: { promptDelete: true } });
  assert.equal(response.status, 409);
  assert.match(response.error, /changed on disk/);
  assert.deepEqual(Buffer.from(replacement.bytes), Buffer.from(raw(latest)));
  assert.equal(f.folder.writes, 0);
});

test("configuration polling recovers a transient snapshot without error callbacks or accidental writes", async () => {
  const f = await fixture(), { configuration } = client(f), entered = gate(), release = gate(), published = gate(), errors = [], changes = [];
  await configuration.read("app"); configuration.pollMilliseconds = 1;
  f.file.read = async () => { entered.resolve(); await release.promise; replace(f); throw new DOMException("Polling snapshot replaced", "NotReadableError"); };
  const stop = configuration.watch("app", document => { changes.push(document); published.resolve(); }, error => errors.push(error));
  let deadline;
  try {
    await entered.promise; release.resolve();
    await Promise.race([published.promise, new Promise((_, no) => { deadline = setTimeout(() => no(Error("No recovered polling document")), 1000); })]);
    assert.deepEqual(errors, []);
    assert.deepEqual(changes[0], { root: f.id, id: "app", data: latest, version: hash(raw(latest)) });
    assert.deepEqual(configuration.get("app", "future"), latest.future);
    assert.equal(f.folder.writes, 0);
  } finally { clearTimeout(deadline); stop(); configuration.clear(); }
});
