import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let temporary, BrowserVault;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  temporary = await mkdtemp(join(root, ".runtime", "browser-config-directory-tests-"));
  const outfile = join(temporary, "provider.mjs");
  await build({ stdin: { contents: 'export {BrowserVault} from "./client/browser-vault";', resolveDir: process.env.SLOPSIDIAN_PROVIDER_SOURCE_ROOT ?? root }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
  ({ BrowserVault } = await import(pathToFileURL(outfile).href));
});
after(async () => {
  if (temporary) {
    assert.equal(resolve(dirname(temporary)), resolve(root, ".runtime"));
    assert.match(temporary.slice(dirname(temporary).length + 1), /^browser-config-directory-tests-[^\\/]+$/);
    await rm(temporary, { recursive: true });
  }
});

// Declared FSA/OPFS ports: file and directory handles retain physical identity,
// bytes, metadata and permission failures. Actual Chromium persistence is a
// separate hidden application cohort; these tests never touch OS folders.
class Folder {
  kind = "directory";
  children = new Map();
  constructor(name, root) { this.name = name; this.root = root ?? this; this.root.creates ??= 0; this.root.writes ??= 0; this.root.permission ??= "granted"; }
  check() { if (this.root.permission !== "granted") throw new DOMException("Permission revoked", "NotAllowedError"); }
  async isSameEntry(other) { return this === other; }
  async queryPermission() { return this.root.permission; }
  async requestPermission() { return this.root.permission; }
  async *entries() { this.check(); yield* this.children; }
  async getDirectoryHandle(name, options = {}) { return this.child(name, "directory", options.create); }
  async getFileHandle(name, options = {}) { return this.child(name, "file", options.create); }
  async removeEntry(name) { this.check(); const child = this.children.get(name); if (!child) throw new DOMException("Missing", "NotFoundError"); if (child.kind === "directory" && child.children.size) throw new DOMException("Not empty", "InvalidModificationError"); this.children.delete(name); }
  child(name, kind, create) {
    this.check(); let child = this.children.get(name);
    if (!child && create) { this.root.creates++; child = kind === "directory" ? new Folder(name, this.root) : new DiskFile(name, this.root); this.children.set(name, child); }
    if (!child) throw new DOMException("Missing: " + name, "NotFoundError");
    if (child.kind !== kind) throw new DOMException("Wrong kind: " + name, "TypeMismatchError");
    return child;
  }
}
class DiskFile {
  kind = "file";
  bytes = new Uint8Array();
  modified = 1;
  read = null;
  constructor(name, root) { this.name = name; this.root = root; }
  async isSameEntry(other) { return this === other; }
  set(value) { this.bytes = typeof value === "string" ? new TextEncoder().encode(value) : new Uint8Array(value); this.modified++; }
  async getFile() { this.root.check(); if (this.read) await this.read(); return new File([this.bytes], this.name, { lastModified: this.modified }); }
  async createWritable() { this.root.check(); this.root.writes++; let bytes; return { write: async value => { bytes = new Uint8Array(value); }, close: async () => { this.root.check(); this.set(bytes); }, abort: async () => {} }; }
}
async function put(root, path, value) { const parts = path.split("/"); let folder = root; for (const part of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(part, { create: true }); const file = await folder.getFileHandle(parts.at(-1), { create: true }); file.set(value); return file; }
async function bytes(root, path) { const parts = path.split("/"); let folder = root; for (const part of parts.slice(0, -1)) folder = await folder.getDirectoryHandle(part); return new Uint8Array(await (await (await folder.getFileHandle(parts.at(-1))).getFile()).arrayBuffer()); }
async function inventory(root, prefix = "") { const result = []; for await (const [name, entry] of root.entries()) { const path = prefix + name; if (entry.kind === "directory") result.push(...await inventory(entry, path + "/")); else result.push([path, Buffer.from(await bytes(root, name)).toString("base64")]); } return result.sort(([a], [b]) => a.localeCompare(b)); }
const raw = value => "\ufeff" + JSON.stringify(value, null, 2) + "\r\n";
const value = response => { assert.equal(response.status, 200, response.error); return response.value; };
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const definition = { id: "backlink", name: "Backlinks", defaultOn: true, implemented: true, settingsSupport: "implemented", fields: [{ key: "showAllLinks", label: "All links", type: "checkbox" }], settings: { showAllLinks: true } };
async function fixture() {
  const folder = new Folder("Config fixture"), records = new Map(), store = {
    failure: null, beforeSave: null,
    list: async () => [...records.values()],
    put: async record => { if (store.failure) throw store.failure; records.set(record.id, record); },
    compareAndPut: async (record, expectedOwner) => { if (store.beforeSave) await store.beforeSave(record); if (store.failure) throw store.failure; if ((records.get(record.id)?.configurationOwner ?? null) !== expectedOwner) return false; records.set(record.id, record); return true; },
  };
  await put(folder, "Keep.md", "# Keep\r\nExact Cafe\u0301\n");
  await put(folder, ".obsidian/app.json", raw({ marker: "default", future: { keep: [true, "Ω"] } }));
  await put(folder, ".alternate/app.json", raw({ marker: "alternate", future: { keep: [false, "λ"] } }));
  await put(folder, ".obsidian/opaque.bin", [0, 255, 17]);
  await put(folder, ".alternate/opaque.bin", [255, 0, 18]);
  const host = new BrowserVault([definition], [], store); await host.initialize();
  const id = await host.select(folder), snapshot = value(await host.request("/api/vault/open", "POST", { path: id }));
  const request = (path, method = "GET", body, owner) => host.request(path, method, body, owner === undefined ? undefined : { configurationOwner: owner });
  return { host, folder, store, records, id, snapshot, request };
}
const prepare = (f, name, owner = f.snapshot.configurationOwner) => f.request("/api/vault/config-directory/prepare", "POST", { root: f.id, configDir: name, configurationOwner: owner }, owner);
const commit = (f, prepared, owner = prepared.configurationOwner) => f.request("/api/vault/config-directory/commit", "POST", { root: f.id, token: prepared.token, configurationOwner: owner }, owner);
const config = (f, name = "app", owner) => f.request("/api/configuration/" + name + "?root=" + encodeURIComponent(f.id), "GET", undefined, owner);

test("real browser snapshots expose effective config directory and a rotating opaque owner without setup writes", async () => {
  const f = await fixture(), before = await inventory(f.folder), writes = f.folder.writes;
  assert.equal(f.snapshot.configDir, ".obsidian"); assert.equal(typeof f.snapshot.configurationOwner, "string"); assert.ok(f.snapshot.configurationOwner);
  const reopened = value(await f.request("/api/vault/open", "POST", { path: f.id }));
  assert.notEqual(reopened.configurationOwner, f.snapshot.configurationOwner); assert.equal(reopened.configDir, ".obsidian");
  assert.deepEqual(await inventory(f.folder), before); assert.equal(f.folder.writes, writes);
});

test("prepare and Cancel have no vault or registry writes and cancelled tokens cannot commit", async () => {
  const f = await fixture(), before = await inventory(f.folder), record = f.records.get(f.id), creates = f.folder.creates;
  const prepared = value(await prepare(f, ".new")); assert.equal(prepared.exists, false); assert.equal(prepared.configDir, ".new"); assert.equal(prepared.configurationOwner, f.snapshot.configurationOwner);
  assert.equal(f.records.get(f.id), record); assert.equal(f.folder.creates, creates); assert.deepEqual(await inventory(f.folder), before);
  const cancelled = value(await f.request("/api/vault/config-directory/cancel", "POST", { root: f.id, token: prepared.token, configurationOwner: prepared.configurationOwner }, prepared.configurationOwner));
  assert.equal(cancelled.cancelled, true); assert.equal((await commit(f, prepared)).status, 409); assert.equal(f.records.get(f.id), record);
});

test("an existing configuration adopts exact imported bytes without copying, removing or rewriting either folder", async () => {
  const f = await fixture(), before = await inventory(f.folder), writes = f.folder.writes, creates = f.folder.creates;
  const prepared = value(await prepare(f, ".alternate")); assert.equal(prepared.exists, true);
  const snapshot = value(await commit(f, prepared)); assert.equal(snapshot.configDir, ".alternate"); assert.notEqual(snapshot.configurationOwner, f.snapshot.configurationOwner);
  assert.equal(value(await config(f, "app", snapshot.configurationOwner)).data.marker, "alternate");
  assert.deepEqual(await inventory(f.folder), before); assert.equal(f.folder.writes, writes); assert.equal(f.folder.creates, creates);
  assert.equal(f.records.get(f.id).configDir, ".alternate"); assert.equal((await commit(f, prepared)).status, 409);
});

test("a missing configuration creates only its empty selected folder on acknowledged commit", async () => {
  const f = await fixture(), before = await inventory(f.folder), creates = f.folder.creates;
  const prepared = value(await prepare(f, ".fresh")); assert.equal(f.folder.children.has(".fresh"), false);
  const snapshot = value(await commit(f, prepared)); assert.equal(snapshot.configDir, ".fresh"); assert.equal(f.folder.creates, creates + 1);
  assert.deepEqual([...f.folder.children.get(".fresh").children], []); assert.deepEqual(value(await config(f, "app", snapshot.configurationOwner)).data, {}); assert.deepEqual(await inventory(f.folder), before);
});

test("restart and reconnect preserve each vault's selected folder, and empty resets to the untouched default", async () => {
  const f = await fixture(); const switched = value(await commit(f, value(await prepare(f, ".alternate"))));
  const restarted = new BrowserVault([definition], [], f.store); await restarted.initialize(); await restarted.reconnect(f.id);
  const snapshot = value(await restarted.request("/api/vault/open", "POST", { path: f.id })); assert.equal(snapshot.configDir, ".alternate"); assert.notEqual(snapshot.configurationOwner, switched.configurationOwner);
  assert.equal(value(await restarted.request("/api/configuration/app?root=" + encodeURIComponent(f.id))).data.marker, "alternate");
  f.host = restarted; f.request = (...args) => restarted.request(args[0], args[1], args[2], args[3] === undefined ? undefined : { configurationOwner: args[3] });
  const reset = value(await commit(f, value(await prepare(f, "", snapshot.configurationOwner)))); assert.equal(reset.configDir, ".obsidian"); assert.equal(value(await config(f)).data.marker, "default");
});

for (const name of ["plain", ".", "..", "../escape", ".a/b", ".a\\b", ".bad?", ".bad:", ".end.", ".end ", ".nul\0", "." + "x".repeat(255), ".\ud800"]) {
  test("invalid override is refused before storage mutation: " + JSON.stringify(name), async () => {
    const f = await fixture(), record = f.records.get(f.id), before = await inventory(f.folder), creates = f.folder.creates;
    const response = await prepare(f, name); assert.equal(response.status, 400, response.error); assert.deepEqual(await inventory(f.folder), before); assert.equal(f.folder.creates, creates); assert.equal(f.records.get(f.id), record);
  });
}

test("file targets, changed directories, changed raw bytes and newly appeared targets invalidate the read-only preparation", async () => {
  for (const change of ["file", "directory", "bytes", "appeared"]) {
    const f = await fixture(), name = change === "appeared" ? ".new" : ".alternate", old = f.records.get(f.id);
    if (change === "file") { f.folder.children.set(name, new DiskFile(name, f.folder)); assert.equal((await prepare(f, name)).status, 409); continue; }
    const prepared = value(await prepare(f, name));
    if (change === "directory") f.folder.children.set(name, new Folder(name, f.folder));
    if (change === "bytes") await put(f.folder, name + "/opaque.bin", [9, 8, 7]);
    if (change === "appeared") await f.folder.getDirectoryHandle(name, { create: true });
    assert.equal((await commit(f, prepared)).status, 409, change); assert.equal(f.records.get(f.id), old); assert.equal(value(await config(f)).data.marker, "default");
  }
});

test("failed acknowledgement, revoked permissions and a newer persisted owner retain prior usable state", async () => {
  for (const failure of ["save", "permission", "owner"]) {
    const f = await fixture(), prepared = value(await prepare(f, ".alternate")), before = await inventory(f.folder);
    if (failure === "save") f.store.failure = new DOMException("Owned fixture quota failure", "QuotaExceededError");
    if (failure === "permission") f.folder.permission = "denied";
    if (failure === "owner") f.records.set(f.id, { ...f.records.get(f.id), configurationOwner: "newer-tab-owner" });
    assert.ok((await commit(f, prepared)).status >= 400, failure);
    f.store.failure = null; f.folder.permission = "granted";
    assert.deepEqual(await inventory(f.folder), before);
    if (failure === "owner") { assert.equal((await config(f)).status, 409, "A retired tab cannot write through a newer persisted owner"); }
    else { assert.equal(value(await config(f)).data.marker, "default"); }
    assert.equal(value(await f.request("/api/vault")).configDir, ".obsidian");
  }
});

test("same-root reopen and owner changes reject old prepared tokens and requests queued behind a commit", async () => {
  const f = await fixture(), prepared = value(await prepare(f, ".alternate"));
  const reopened = value(await f.request("/api/vault/open", "POST", { path: f.id })); assert.notEqual(reopened.configurationOwner, f.snapshot.configurationOwner);
  assert.equal((await commit(f, prepared)).status, 409); assert.equal((await config(f, "app", f.snapshot.configurationOwner)).status, 409);
  const next = value(await prepare(f, ".alternate", reopened.configurationOwner));
  const switched = commit(f, next), queued = f.request("/api/configuration/app", "PUT", { root: f.id, version: null, data: { stale: true } }, reopened.configurationOwner);
  const snapshot = value(await switched); assert.equal((await queued).status, 409); assert.equal(value(await config(f, "app", snapshot.configurationOwner)).data.marker, "alternate");
});

test("a held operation drains before switching and an old request cannot follow a new selected root", async () => {
  const f = await fixture(), file = f.folder.children.get(".obsidian").children.get("app.json"), hold = gate(), started = gate();
  file.read = async () => { started.resolve(); await hold.promise; }; const reading = config(f, "app", f.snapshot.configurationOwner); await started.promise;
  const prepared = prepare(f, ".alternate"), nextFolder = new Folder("Other vault"), nextId = await f.host.select(nextFolder), opening = f.request("/api/vault/open", "POST", { path: nextId });
  const stale = config(f, "app", f.snapshot.configurationOwner); hold.resolve(); value(await reading); value(await prepared); value(await opening);
  assert.equal((await stale).status, 409); assert.equal(f.records.get(f.id).configDir, ".obsidian");
});

test("all configuration consumers use the selected folder and preserve the original folder byte for byte", async () => {
  const f = await fixture(), source = await inventory(f.folder.children.get(".obsidian"));
  await put(f.folder, ".alternate/core-plugins.json", "{\"backlink\":false}");
  await put(f.folder, ".alternate/backlink.json", "{\"showAllLinks\":false}");
  await put(f.folder, ".alternate/community-plugins.json", "[\"portable\"]");
  await put(f.folder, ".alternate/workspace.json", raw({ original: "alternate workspace" }));
  await put(f.folder, ".alternate/plugins/portable/manifest.json", JSON.stringify({ id: "portable", name: "Portable", version: "1", description: "Synthetic local fixture", isDesktopOnly: false }));
  await put(f.folder, ".alternate/plugins/portable/main.js", "module.exports = {};");
  await put(f.folder, ".alternate/plugins/portable/data.json", "{\"fromAlternate\":true}");
  await put(f.folder, ".alternate/themes/Local/theme.css", "body {color:purple}");
  const snapshot = value(await commit(f, value(await prepare(f, ".alternate")))), owner = snapshot.configurationOwner;
  assert.equal(snapshot.plugins[0].dir, ".alternate/plugins/portable");
  const core = value(await f.request("/api/core", "GET", undefined, owner)); assert.equal(core.plugins[0].enabled, false); assert.equal(core.plugins[0].settings.showAllLinks, false);
  assert.deepEqual(value(await f.request("/api/community-plugins?root=" + encodeURIComponent(f.id), "GET", undefined, owner)).enabled, ["portable"]);
  assert.deepEqual(value(await f.request("/api/workspace/original?root=" + encodeURIComponent(f.id), "GET", undefined, owner)).data, { original: "alternate workspace" });
  assert.deepEqual(value(await f.request("/api/plugins/portable/data", "GET", undefined, owner)), { fromAlternate: true });
  assert.equal((await f.request("/api/plugins/portable/data", "PUT", { saved: "alternate" }, owner)).status, 204);
  assert.equal(value(await f.request("/api/appearance/css?" + new URLSearchParams({ root: f.id, path: ".alternate/themes/Local/theme.css" }), "GET", undefined, owner)).content, "body {color:purple}");
  assert.equal((await f.request("/api/appearance/css?" + new URLSearchParams({ root: f.id, path: ".obsidian/themes/Local/theme.css" }), "GET", undefined, owner)).status, 400);
  const layout = { version: 1, main: { id: "main", type: "split", direction: "vertical", children: [{ id: "tabs", type: "tabs", currentTab: 0, children: [{ id: "empty", type: "leaf", state: { type: "empty", state: {} } }] }] }, active: "empty" };
  assert.equal((await f.request("/api/workspace", "PUT", layout, owner)).status, 204);
  assert.deepEqual(value(await f.request("/api/workspace", "GET", undefined, owner)), layout);
  assert.deepEqual(await inventory(f.folder.children.get(".obsidian")), source); assert.equal(f.folder.children.get(".obsidian").children.has("vault-dotnet-workspace.json"), false);
});

test("malformed imported target configuration is refused without replacing its exact raw bytes or active selection", async () => {
  const f = await fixture(), malformed = Buffer.from([0xef, 0xbb, 0xbf, 123, 34, 120, 34, 58, 13, 10]), file = await put(f.folder, ".alternate/app.json", malformed), record = f.records.get(f.id);
  assert.equal((await prepare(f, ".alternate")).status, 422); assert.deepEqual(file.bytes, new Uint8Array(malformed)); assert.equal(f.records.get(f.id), record); assert.equal(value(await config(f)).data.marker, "default");
});

test("a target changed after registry persistence rolls back only the owned selection and retains the external target bytes", async () => {
  const f = await fixture(), before = f.records.get(f.id), prepared = value(await prepare(f, ".alternate"));
  f.store.beforeSave = async record => { if (record.configDir === ".alternate") await put(f.folder, ".alternate/opaque.bin", [9, 8, 7]); };
  assert.equal((await commit(f, prepared)).status, 409); assert.deepEqual(f.records.get(f.id), before); assert.equal(value(await config(f)).data.marker, "default"); assert.deepEqual(await bytes(f.folder, ".alternate/opaque.bin"), new Uint8Array([9, 8, 7]));
});

test("separate browser instances share physical vault identity and retired tabs cannot override a newer selection", async () => {
  const f = await fixture(), second = new BrowserVault([definition], [], f.store); await second.initialize();
  assert.equal(await second.select(f.folder), f.id); const secondSnapshot = value(await second.request("/api/vault/open", "POST", { path: f.id }));
  assert.equal((await prepare(f, ".alternate")).status, 409);
  const body = { root: f.id, configDir: ".alternate", configurationOwner: secondSnapshot.configurationOwner }, options = { configurationOwner: secondSnapshot.configurationOwner };
  const prepared = value(await second.request("/api/vault/config-directory/prepare", "POST", body, options)); value(await second.request("/api/vault/config-directory/commit", "POST", { ...body, token: prepared.token }, options));
  const reopened = value(await f.request("/api/vault/open", "POST", { path: f.id })); assert.equal(reopened.configDir, ".alternate"); assert.equal(value(await config(f, "app", reopened.configurationOwner)).data.marker, "alternate");
});

test("a host without a transactional selection writer refuses before creating a missing folder", async () => {
  const f = await fixture(), prepared = value(await prepare(f, ".new")), before = await inventory(f.folder), creates = f.folder.creates;
  delete f.store.compareAndPut; assert.equal((await commit(f, prepared)).status, 501); assert.equal(f.folder.creates, creates); assert.equal(f.folder.children.has(".new"), false); assert.deepEqual(await inventory(f.folder), before);
});

test("an owner replaced while waiting for the cross-tab lock is rejected before target creation or registry writes", async () => {
  const f = await fixture(), prepared = value(await prepare(f, ".new")), started = gate(), hold = gate(), oldLocks = Object.getOwnPropertyDescriptor(navigator, "locks"), before = await inventory(f.folder);
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: async (_key, operation) => { started.resolve(); await hold.promise; return operation(); } } });
  try { const pending = commit(f, prepared); await started.promise; const replacement = { ...f.records.get(f.id), configurationOwner: "new-owner-while-locked" }; f.records.set(f.id, replacement); hold.resolve(); assert.equal((await pending).status, 409); assert.equal(f.records.get(f.id), replacement); assert.equal(f.folder.children.has(".new"), false); assert.deepEqual(await inventory(f.folder), before); }
  finally { hold.resolve(); if (oldLocks) Object.defineProperty(navigator, "locks", oldLocks); else delete navigator.locks; }
});

test("plugin and theme installation stage and publish only inside the selected configuration folder", async () => {
  const f = await fixture(), original = await inventory(f.folder.children.get(".obsidian")), snapshot = value(await commit(f, value(await prepare(f, ".alternate")))), owner = snapshot.configurationOwner;
  const manifest = { id: "installed", name: "Installed", version: "1", description: "Synthetic local fixture", isDesktopOnly: false }, encode = value => Buffer.from(value).toString("base64");
  value(await f.request("/api/community-plugins/installed", "POST", { root: f.id, version: null, manifestBase64: encode(JSON.stringify(manifest)), codeBase64: encode("module.exports = {};"), cssBase64: null }, owner));
  assert.deepEqual(JSON.parse(new TextDecoder().decode(await bytes(f.folder, ".alternate/plugins/installed/manifest.json"))), manifest);
  const installed = value(await f.request("/api/appearance/theme", "PUT", { root: f.id, name: "Synthetic", cssBase64: encode("body{color:purple}"), manifestBase64: encode(JSON.stringify({ name: "Synthetic", version: "1", minAppVersion: "1", author: "Local fixture" })), expectedVersion: null, expectedManifestVersion: null }, owner));
  assert.equal(installed.path, ".alternate/themes/Synthetic/theme.css"); assert.deepEqual(await inventory(f.folder.children.get(".obsidian")), original); assert.equal(f.folder.children.get(".obsidian").children.has("vault-dotnet-transactions"), false);
  const staging = f.folder.children.get(".alternate").children.get("vault-dotnet-transactions"); assert.ok(staging); assert.equal(staging.children.size, 0);
});
