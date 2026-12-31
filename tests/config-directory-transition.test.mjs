import assert from "node:assert/strict";
import { before, after, afterEach, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { errorLogStub } from "./error-log-stub.mjs";
const root = fileURLToPath(new URL("../", import.meta.url)), realFetch = globalThis.fetch;
let directory, api;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime/config-directory-transition-tests-"));
  const outfile = join(directory, "config.mjs");
  await build({ stdin: { contents: 'export * from "./client/config-directory"; export * from "./client/config-directory-transition"; export * from "./client/contracts"; export { Vault } from "./client/vault"; export { VaultConfiguration } from "./client/configuration";', resolveDir: root }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent", plugins: [errorLogStub] });
  api = await import(pathToFileURL(outfile).href);
});
afterEach(() => { globalThis.fetch = realFetch; api.configureVaultSource(null); api.configureVaultConfiguration(null); });
after(async () => {
  assert.equal(resolve(dirname(directory)), resolve(root, ".runtime")); assert.match(directory.slice(dirname(directory).length + 1), /^config-directory-transition-tests-[^\\/]+$/);
  await rm(directory, { recursive: true });
});
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const snapshot = (owner = "old", configDir = ".obsidian", root = "/vault") => ({ root, name: "Fixture", files: [], plugins: [], configDir, configurationOwner: owner });
function fixture() {
  const calls = [], state = { selection: snapshot(), authoritative: snapshot(), owned: true, prepareGate: null, leaveGate: null, fail: null };
  const fail = key => { if (state.fail === key) throw Error(key + " failed"); };
  const lifecycle = {
    current: () => state.selection,
    prepare: async (selection, configDir) => { calls.push("prepare"); if (state.prepareGate) await state.prepareGate.promise; fail("prepare"); return { ...selection, configDir, token: "one-use", exists: true }; },
    cancel: async () => { calls.push("cancel"); fail("cancel"); },
    leave: async () => { calls.push("leave"); if (state.leaveGate) await state.leaveGate.promise; fail("leave"); },
    commit: async preparation => { calls.push("commit"); fail("commit"); state.authoritative = snapshot("new", preparation.configDir); return state.authoritative; },
    reconcile: async () => { calls.push("reconcile"); fail("reconcile"); return state.authoritative; },
    accept: async value => { calls.push("accept"); fail("accept"); state.selection = value; },
    resume: async () => { calls.push("resume"); fail("resume"); },
    lock: message => { calls.push("lock"); state.lock = message; },
  };
  return { state, calls, lifecycle, change: new api.ConfigurationDirectoryChange(lifecycle), run(value = ".alternate") { return this.change.run(value, () => state.owned); } };
}
test("valid config names and empty reset preserve their intended child folder", () => {
  for (const value of [".alternate", ".vault settings", ".日本語-Ω"]) assert.equal(api.configurationDirectoryName(value), value);
  assert.equal(api.configurationDirectoryName(""), ".obsidian");
  for (const value of [null, "plain", ".", "..", "../outside", ".bad\\name", ".bad?", '.bad"', ".bad|", ".bad:", ".bad\0", ".bad\n", ".bad\u007f", ".bad\ud800", ".bad.", ".bad ", "." + "x".repeat(255)]) assert.throws(() => api.configurationDirectoryName(value));
});
test("restart drains before committing once and accepting the fresh scope", async () => {
  const f = fixture(); await f.run(); assert.deepEqual(f.calls, ["prepare", "leave", "commit", "accept"]);
  assert.equal(f.state.selection.configDir, ".alternate"); assert.equal(f.state.selection.configurationOwner, "new"); assert.equal(f.change.busy, false);
});
test("unchanged, invalid and inactive choices perform no storage work", async () => {
  const f = fixture(); await f.run(""); assert.deepEqual(f.calls, []); await assert.rejects(f.run("bad"), /starts with a dot/);
  f.state.owned = false; await assert.rejects(f.run(), /current vault/); assert.deepEqual(f.calls, []);
});
for (const mutation of ["page", "root", "owner", "folder"]) test(`a ${mutation} change during prepare retires the old restart without closing or switching`, async () => {
  const f = fixture(); f.state.prepareGate = deferred(); const changing = f.run();
  if (mutation === "page") f.state.owned = false;
  if (mutation === "root") f.state.selection = snapshot("other", ".obsidian", "/other");
  if (mutation === "owner") f.state.selection = snapshot("newer");
  if (mutation === "folder") f.state.selection = snapshot("old", ".other");
  f.state.prepareGate.resolve(); await assert.rejects(changing, /page or vault changed|selected vault or provider changed/);
  assert.deepEqual(f.calls, mutation === "page" ? ["prepare", "cancel"] : ["prepare"]);
});
test("duplicate restart cannot issue a second preparation", async () => {
  const f = fixture(); f.state.prepareGate = deferred(); const changing = f.run(); await assert.rejects(f.run(".other"), /already in progress/);
  f.state.prepareGate.resolve(); await changing; assert.equal(f.calls.filter(value => value === "commit").length, 1);
});
test("a failed save or close cancels and restores the current workspace", async () => {
  const f = fixture(); f.state.fail = "leave"; await assert.rejects(f.run(), /leave failed/);
  assert.deepEqual(f.calls, ["prepare", "leave", "cancel", "resume"]); assert.equal(f.state.selection.configDir, ".obsidian");
});
test("changing the root while draining cannot commit or resume consumers in another vault", async () => {
  const f = fixture(); f.state.leaveGate = deferred(); const changing = f.run(); await Promise.resolve();
  f.state.selection = snapshot("other", ".obsidian", "/other"); f.state.leaveGate.resolve();
  await assert.rejects(changing, /vault.*changed/); assert.deepEqual(f.calls, ["prepare", "leave"]);
});
test("lost commit response reconciles the authoritative new scope without retry", async () => {
  const f = fixture(); f.lifecycle.commit = async () => { f.calls.push("commit"); f.state.authoritative = snapshot("new", ".alternate"); throw Error("response lost"); };
  await assert.rejects(f.run(), /response lost/);
  assert.deepEqual(f.calls, ["prepare", "leave", "commit", "reconcile", "accept"]); assert.equal(f.state.selection.configurationOwner, "new");
});
test("rejected commit resumes old consumers only after confirming the old scope", async () => {
  const f = fixture(); f.state.fail = "commit"; await assert.rejects(f.run(), /commit failed/);
  assert.deepEqual(f.calls, ["prepare", "leave", "commit", "reconcile", "resume"]);
});
test("unconfirmed commit failure keeps editing locked and never retries", async () => {
  const f = fixture(); f.lifecycle.commit = async () => { f.calls.push("commit"); throw Error("lost"); }; f.state.fail = "reconcile";
  await assert.rejects(f.run(), /could not be confirmed/);
  assert.deepEqual(f.calls, ["prepare", "leave", "commit", "reconcile", "lock"]); assert.match(f.state.lock, /Reload/);
});
test("failure after a commit receipt locks the new scope without rolling back", async () => {
  const f = fixture(); f.state.fail = "accept"; await assert.rejects(f.run(), /restoring its workspace failed/);
  assert.deepEqual(f.calls, ["prepare", "leave", "commit", "accept", "lock"]); assert.equal(f.state.authoritative.configDir, ".alternate");
});
test("snapshots change config folder, root object and adapter lease together", () => {
  const vault = new api.Vault(async () => {}); vault.setSnapshot(snapshot()); const oldRoot = vault.getRoot(), oldOwner = vault.getAdapterOwner();
  vault.setSnapshot(snapshot()); assert.equal(vault.getRoot(), oldRoot); assert.equal(vault.getAdapterOwner(), oldOwner);
  assert.throws(() => vault.setSnapshot(snapshot("new", ".alternate")), /configuration selection changed/);
  assert.equal(vault.configDir, ".obsidian");
  vault.setSnapshot(snapshot("new", ".alternate"), { select: true }); assert.equal(vault.configDir, ".alternate"); assert.equal(vault.configurationOwner, "new");
  assert.notEqual(vault.getRoot(), oldRoot); assert.notEqual(vault.getAdapterOwner(), oldOwner);
  assert.throws(() => vault.setSnapshot(snapshot("unsafe", "../outside"))); assert.equal(vault.configDir, ".alternate");
});
test("the serialized unselected WASM snapshot accepts null owner and clears a previous scope", async () => {
  const vault = new api.Vault(async () => {}), requests = [];
  api.configureVaultConfiguration("/previous", "previous-owner");
  globalThis.fetch = async (path, init) => { requests.push(init); return new Response(JSON.stringify({ root: null, plugins: [] })); };
  vault.setSnapshot({ root: null, name: "No vault selected", files: [], plugins: [], configDir: ".obsidian", configurationOwner: null });
  assert.equal(vault.rootPath, null); assert.equal(vault.configurationOwner, null); assert.equal(vault.configDir, ".obsidian");
  await api.requestJson("/api/core"); assert.equal(requests[0].headers["X-Vault-Configuration-Owner"], undefined);
  vault.setSnapshot({ root: null, name: "No vault selected", files: [], plugins: [], configDir: ".obsidian", configurationOwner: "native-bootstrap-owner" });
  await api.requestJson("/api/core"); assert.equal(requests[1].headers["X-Vault-Configuration-Owner"], "native-bootstrap-owner");
  assert.throws(() => vault.setSnapshot({ ...snapshot(), configurationOwner: null }), /invalid configuration selection/);
});
test("HTTP config reads capture owner and reject old-folder acknowledgements", async () => {
  const gate = deferred(), requests = []; api.configureVaultConfiguration("/vault", "old");
  globalThis.fetch = async (path, init) => { requests.push({ path, init }); await gate.promise; return { ok: true, status: 200, text: async () => JSON.stringify({ root: "/vault", id: "app", data: {}, version: null }) }; };
  const reading = api.requestJson("/api/configuration/app?root=%2Fvault");
  api.configureVaultConfiguration("/vault", "new"); gate.resolve(); await assert.rejects(reading, /selection changed/);
  assert.equal(requests[0].init.headers["X-Vault-Configuration-Owner"], "old");
});
test("provider transports receive the same captured configuration owner", async () => {
  const requests = []; api.configureVaultConfiguration("remote", "remote-owner");
  api.configureVaultSource({ request: async (...args) => { requests.push(args); return { status: 200, value: { enabled: [] } }; } });
  await api.requestJson("/api/core"); await api.writeJson("/api/workspace", { root: "remote" });
  assert.equal(requests[0][3].configurationOwner, "remote-owner"); assert.equal(requests[1][3].configurationOwner, "remote-owner");
});
test("adapter changes refresh the selected config folder and ignore an inactive folder", async () => {
  const app = { vault: { rootPath: "/vault", configDir: ".alternate" } }, configuration = new api.VaultConfiguration(app), calls = [];
  globalThis.fetch = async path => { calls.push(path); return { ok: true, status: 200, text: async () => JSON.stringify({ root: "/vault", id: "app", data: {}, version: null }) }; };
  await configuration.read("app"); calls.length = 0;
  await configuration.adapterChanged("/vault", ".obsidian/app.json"); assert.equal(calls.length, 0);
  await configuration.adapterChanged("/vault", ".alternate/app.json"); assert.equal(calls.length, 1); configuration.clear();
});
