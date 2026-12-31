import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createHash } from "node:crypto";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let temporary, GitHubReader, GitHubVaultHost;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); temporary = await mkdtemp(join(root, ".runtime", "github-config-directory-tests-"));
  const outfile = join(temporary, "provider.mjs"), sourceRoot = process.env.SLOPSIDIAN_PROVIDER_SOURCE_ROOT ?? root;
  await build({ stdin: { contents: 'export {GitHubReader} from "./plugins/github-vault/provider";export {GitHubVaultHost} from "./client/github-vault";', resolveDir: sourceRoot }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
  ({ GitHubReader, GitHubVaultHost } = await import(pathToFileURL(outfile).href));
});
after(async () => { if (temporary) { assert.equal(resolve(dirname(temporary)), resolve(root, ".runtime")); assert.match(temporary.slice(dirname(temporary).length + 1), /^github-config-directory-tests-[^\\/]+$/); await rm(temporary, { recursive: true }); } });

class Cache {
  values = new Map();
  writes = [];
  read = null;
  failure = null;
  beforeSave = null;
  async get(key) { if (this.read) await this.read(key); return structuredClone(this.values.get(key)); }
  async put(key, value) { if (this.failure) throw this.failure; this.writes.push(key); this.values.set(key, structuredClone(value)); }
  async list(prefix) { return [...this.values].filter(([key]) => key.startsWith(prefix)).map(([, value]) => structuredClone(value)); }
  async compareAndPut(key, value, expectedOwner) { if (this.beforeSave) await this.beforeSave(key, value); if (this.failure) throw this.failure; if ((this.values.get(key)?.configurationOwner ?? null) !== expectedOwner) return false; this.writes.push(key); this.values.set(key, structuredClone(value)); return true; }
}
const location = { repository: "Synthetic/ConfigDirectory", ref: "main", folder: "Vault" }, commitSha = "1".repeat(40), treeSha = "2".repeat(40);
const blobSha = bytes => createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex"), raw = value => Buffer.from("\ufeff" + JSON.stringify(value, null, 2) + "\r\n");
const value = response => { assert.equal(response.status, 200, response.error); return response.value; };
const gate = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const definition = { id: "backlink", name: "Backlinks", implemented: true, configuredEnabled: true, enabled: true, settingsSupport: "implemented", fields: [], settings: {} };
async function fixture() {
  const cache = new Cache(), calls = [], files = new Map([["Keep.md", Buffer.from("# Kept\r\nCafe\u0301\n")], [".private/secret.json", Buffer.from("never import")]]);
  for (const [dir, marker] of [[".obsidian", "default"], [".alternate", "alternate"]]) {
    files.set(dir + "/app.json", raw({ marker, future: { keep: ["λ", true] } }));
    files.set(dir + "/appearance.json", raw({ cssTheme: "Local", future: { marker } }));
    files.set(dir + "/core-plugins.json", raw({ backlink: marker === "default" }));
    files.set(dir + "/community-plugins.json", raw(["portable"]));
    files.set(dir + "/workspace.json", raw({ marker, originalWorkspace: true }));
    files.set(dir + "/plugins/portable/manifest.json", raw({ id: "portable", name: "Portable", version: "1", description: "Synthetic local fixture", isDesktopOnly: false }));
    files.set(dir + "/plugins/portable/main.js", Buffer.from("module.exports = {};"));
    files.set(dir + "/plugins/portable/data.json", raw({ marker }));
    files.set(dir + "/themes/Local/theme.css", Buffer.from("body{--fixture:" + marker + "}"));
    files.set(dir + "/opaque.bin", Buffer.from([0, 255, marker === "default" ? 17 : 18]));
  }
  const fetcher = async (input, options) => {
    assert.equal(options.method, "GET"); assert.equal(options.credentials, "omit"); const url = new URL(input); calls.push(input);
    if (url.hostname === "api.github.com") {
      if (url.pathname.endsWith("/commits/main")) return Response.json({ sha: commitSha, commit: { tree: { sha: treeSha } } });
      assert.equal(url.pathname.split("/").at(-1), treeSha);
      return Response.json({ truncated: false, tree: [...files].map(([path, bytes]) => ({ path: "Vault/" + path, type: "blob", mode: "100644", sha: blobSha(bytes), size: bytes.length })) });
    }
    assert.equal(url.hostname, "raw.githubusercontent.com"); assert.ok(url.pathname.includes("/" + commitSha + "/Vault/"));
    const path = decodeURIComponent(url.pathname.split("/" + commitSha + "/Vault/")[1]); return files.has(path) ? new Response(files.get(path)) : new Response("missing", { status: 404 });
  };
  const reader = new GitHubReader(cache, fetcher), host = new GitHubVaultHost(reader), snapshot = await host.open({ url: location.repository, folder: location.folder }, [definition]); host.select(snapshot.root);
  const request = (path, method = "GET", body, owner) => host.request(path, method, body, owner === undefined ? undefined : { configurationOwner: owner });
  return { cache, calls, files, reader, host, snapshot, request };
}
const prepare = (f, name, owner = f.snapshot.configurationOwner) => f.request("/api/vault/config-directory/prepare", "POST", { root: f.host.root, configDir: name, configurationOwner: owner }, owner);
const commit = (f, prepared, owner = prepared.configurationOwner) => f.request("/api/vault/config-directory/commit", "POST", { root: f.host.root, token: prepared.token, configurationOwner: owner }, owner);
const config = (f, name = "app", owner) => f.request("/api/configuration/" + name + "?root=" + encodeURIComponent(f.host.root), "GET", undefined, owner);
const blobs = cache => [...cache.values].filter(([key]) => key.startsWith("blob:")).sort(([a], [b]) => a.localeCompare(b));
async function cacheBoth(f) { const alternate = await f.reader.discover(location, ".alternate"); assert.equal((await f.reader.download(alternate)).state, "complete"); const defaults = await f.reader.discover(location); assert.equal((await f.reader.download(defaults)).state, "complete"); return { alternate, defaults }; }
async function offline(f) { const calls = []; const host = new GitHubVaultHost(new GitHubReader(f.cache, async url => { calls.push(url); throw Error("Cache-only must never fetch"); })), snapshot = await host.open({ url: location.repository, folder: location.folder, cached: true }, [definition]); host.select(snapshot.root); return { ...f, host, snapshot, calls, request: (path, method = "GET", body, owner) => host.request(path, method, body, owner === undefined ? undefined : { configurationOwner: owner }) }; }

test("GitHub snapshots bind an effective directory and owner while keeping unrelated hidden files out of inventory", async () => {
  const f = await fixture(); assert.equal(f.snapshot.configDir, ".obsidian"); assert.equal(typeof f.snapshot.configurationOwner, "string"); assert.ok(f.snapshot.configurationOwner);
  assert.deepEqual(f.snapshot.files.map(file => file.path), ["Keep.md"]);
  const alternate = await f.reader.discover(location, ".alternate"); assert.equal(alternate.configDir, ".alternate"); assert.ok(alternate.configurationFiles.length);
  assert.equal(alternate.configurationFiles.every(file => file.path.startsWith(".alternate/")), true); assert.equal(alternate.configurationFiles.some(file => file.path.startsWith(".obsidian/") || file.path.includes("secret")), false);
});

test("online alternate selection is explicit and persists across a fresh host without changing repository bytes", async () => {
  const f = await fixture(), before = [...f.files].map(([path, bytes]) => [path, Buffer.from(bytes)]), prepared = value(await prepare(f, ".alternate"));
  assert.equal(prepared.exists, true); const snapshot = value(await commit(f, prepared)); assert.equal(snapshot.configDir, ".alternate"); assert.notEqual(snapshot.configurationOwner, f.snapshot.configurationOwner);
  assert.equal(value(await config(f, "app", snapshot.configurationOwner)).data.marker, "alternate"); assert.deepEqual([...f.files], before);
  const restarted = await offline(f); assert.equal(restarted.snapshot.configDir, ".alternate"); assert.equal(value(await config(restarted)).data.marker, "alternate"); assert.deepEqual(restarted.calls, []);
});

test("cache-only alternate switching requires a bound cached inventory and never discovers or substitutes default settings", async () => {
  const f = await fixture(); await cacheBoth(f); const cached = await offline(f), before = blobs(cached.cache), prepared = value(await prepare(cached, ".alternate"));
  const snapshot = value(await commit(cached, prepared)); assert.equal(snapshot.configDir, ".alternate"); assert.equal(value(await config(cached)).data.marker, "alternate");
  assert.deepEqual(cached.calls, []); assert.deepEqual(blobs(cached.cache), before);
});

test("cached adapter acknowledgements follow the exact selected config inventory and restart owner without a default-folder fallback", async () => {
  const f = await fixture(); await cacheBoth(f); const cached = await offline(f), before = blobs(cached.cache);
  const binary = (host, snapshot, path, owner = snapshot.configurationOwner) => host.request("/api/adapter/file?" + new URLSearchParams({ root: snapshot.root, path }), "GET", undefined, { configurationOwner: owner });
  const defaults = value(await binary(cached.host, cached.snapshot, ".obsidian/opaque.bin"));
  assert.deepEqual(Buffer.from(defaults.base64, "base64"), f.files.get(".obsidian/opaque.bin"));
  const alternate = value(await commit(cached, value(await prepare(cached, ".alternate"))));
  assert.equal((await binary(cached.host, alternate, ".obsidian/opaque.bin")).status, 404);
  assert.equal((await binary(cached.host, alternate, ".alternate/opaque.bin", cached.snapshot.configurationOwner)).status, 409);
  const selected = value(await binary(cached.host, alternate, ".alternate/opaque.bin"));
  assert.deepEqual(Buffer.from(selected.base64, "base64"), f.files.get(".alternate/opaque.bin"));
  assert.equal(selected.version, createHash("sha256").update(f.files.get(".alternate/opaque.bin")).digest("hex"));
  const restarted = await offline(cached); assert.equal(restarted.snapshot.configDir, ".alternate");
  assert.notEqual(restarted.snapshot.configurationOwner, alternate.configurationOwner);
  assert.deepEqual(value(await binary(restarted.host, restarted.snapshot, ".alternate/opaque.bin")), selected);
  assert.equal((await binary(restarted.host, restarted.snapshot, ".obsidian/opaque.bin")).status, 404);
  assert.deepEqual(cached.calls, []); assert.deepEqual(restarted.calls, []); assert.deepEqual(blobs(f.cache), before);
});

test("a cache-only missing alternate inventory is an explicit unavailable error and retains the current configuration", async () => {
  const f = await fixture(); const defaults = await f.reader.cached(location); await f.reader.download(defaults); const cached = await offline(f), before = blobs(cached.cache);
  const response = await prepare(cached, ".alternate"); assert.equal(response.status, 503); assert.match(response.error, /cached inventory|cache-only|unavailable/i);
  assert.equal(value(await config(cached)).data.marker, "default"); assert.deepEqual(cached.calls, []); assert.deepEqual(blobs(cached.cache), before);
});

test("missing cached configuration bytes fail instead of silently adopting empty/default app data", async () => {
  const f = await fixture(), { alternate } = await cacheBoth(f), app = alternate.configurationFiles.find(file => file.path === ".alternate/app.json"); f.cache.values.delete("blob:" + app.sha);
  const cached = await offline(f); const response = await prepare(cached, ".alternate"); assert.equal(response.status, 503); assert.match(response.error, /not cached/i); assert.equal(value(await config(cached)).data.marker, "default"); assert.deepEqual(cached.calls, []);
});

test("read-only remote providers refuse unavailable/new folders and invalid names without a .obsidian fallback", async () => {
  const f = await fixture(); assert.equal((await prepare(f, ".not-in-repository")).status, 404);
  for (const name of ["plain", ".", "..", ".a/b", ".a\\b", ".bad?", ".end.", ".nul\0"]) assert.equal((await prepare(f, name)).status, 400, name);
  assert.equal(value(await config(f)).data.marker, "default");
});

test("Cancel, stale owners and one-use tokens cannot adopt or mutate a remote selection", async () => {
  const f = await fixture(), prepared = value(await prepare(f, ".alternate"));
  assert.equal(value(await f.request("/api/vault/config-directory/cancel", "POST", { root: f.host.root, token: prepared.token, configurationOwner: prepared.configurationOwner }, prepared.configurationOwner)).cancelled, true);
  assert.equal((await commit(f, prepared)).status, 409); assert.equal((await prepare(f, ".alternate", "retired-owner")).status, 409);
  const current = value(await prepare(f, ".alternate")); value(await commit(f, current)); assert.equal((await commit(f, current)).status, 409);
});

test("local overlays are namespaced per folder and every settings/plugin/workspace/theme consumer follows the selected directory", async () => {
  const f = await fixture(); await cacheBoth(f); let document = value(await config(f));
  value(await f.request("/api/configuration/app", "PUT", { root: f.host.root, version: document.version, data: { marker: "default-overlay", future: { exact: "default" } } }, f.snapshot.configurationOwner));
  const snapshot = value(await commit(f, value(await prepare(f, ".alternate")))), owner = snapshot.configurationOwner;
  assert.equal(value(await config(f)).data.marker, "alternate"); assert.equal(snapshot.plugins[0].dir, ".alternate/plugins/portable");
  assert.equal(value(await f.request("/api/core", "GET", undefined, owner)).plugins[0].enabled, false);
  assert.deepEqual(value(await f.request("/api/community-plugins", "GET", undefined, owner)).enabled, ["portable"]);
  assert.equal(value(await f.request("/api/workspace/original", "GET", undefined, owner)).data.marker, "alternate");
  assert.deepEqual(value(await f.request("/api/plugins/portable/data", "GET", undefined, owner)), { marker: "alternate" });
  assert.equal((await f.request("/api/plugins/portable/data", "PUT", { overlay: "alternate" }, owner)).status, 204);
  const css = value(await f.request("/api/appearance/css?" + new URLSearchParams({ root: f.host.root, path: ".alternate/themes/Local/theme.css" }), "GET", undefined, owner)); assert.equal(css.content, "body{--fixture:alternate}");
  assert.equal((await f.request("/api/appearance/css?path=.obsidian/themes/Local/theme.css", "GET", undefined, owner)).status, 400);
  document = value(await config(f)); value(await f.request("/api/configuration/app", "PUT", { root: f.host.root, version: document.version, data: { marker: "alternate-overlay" } }, owner));
  const reset = value(await commit(f, value(await prepare(f, "", owner)))); assert.equal(reset.configDir, ".obsidian"); assert.equal(value(await config(f)).data.marker, "default-overlay");
  const again = value(await commit(f, value(await prepare(f, ".alternate", reset.configurationOwner)))); assert.equal(value(await config(f)).data.marker, "alternate-overlay"); assert.deepEqual(value(await f.request("/api/plugins/portable/data", "GET", undefined, again.configurationOwner)), { overlay: "alternate" });
});

test("failed persistent acknowledgement retains the current selection, complete overlays and immutable cached blobs", async () => {
  const f = await fixture(); await cacheBoth(f); const prepared = value(await prepare(f, ".alternate")), before = blobs(f.cache); f.cache.failure = new Error("Synthetic cache write failure");
  assert.ok((await commit(f, prepared)).status >= 400); f.cache.failure = null;
  assert.equal(value(await f.request("/api/vault")).configDir, ".obsidian"); assert.equal(value(await config(f)).data.marker, "default"); assert.deepEqual(blobs(f.cache), before);
});

test("same-root fresh open invalidates prepared tokens and old configuration requests", async () => {
  const f = await fixture(), prepared = value(await prepare(f, ".alternate")), reopened = await f.host.open({ url: location.repository, folder: location.folder }, [definition]); f.host.select(reopened.root);
  assert.notEqual(reopened.configurationOwner, f.snapshot.configurationOwner); assert.equal((await commit(f, prepared)).status, 409); assert.equal((await config(f, "app", f.snapshot.configurationOwner)).status, 409);
  assert.equal(value(await config(f, "app", reopened.configurationOwner)).data.marker, "default");
});

test("a held earlier configuration read cannot publish after a cache-only folder switch", async () => {
  const f = await fixture(), { defaults } = await cacheBoth(f), cached = await offline(f), app = defaults.configurationFiles.find(file => file.path === ".obsidian/app.json"), hold = gate(), started = gate();
  cached.cache.read = async key => { if (key === "blob:" + app.sha) { started.resolve(); await hold.promise; } };
  const pending = config(cached, "app", cached.snapshot.configurationOwner); await started.promise;
  const next = value(await commit(cached, value(await prepare(cached, ".alternate")))); hold.resolve();
  assert.equal((await pending).status, 409); cached.cache.read = null; assert.equal(value(await config(cached, "app", next.configurationOwner)).data.marker, "alternate"); assert.deepEqual(cached.calls, []);
});

test("explicit snapshot adoption preserves its minted owner; plain same-root reselection retires tokens and cached capabilities", async () => {
  const f = await fixture(); await cacheBoth(f); const cached = await offline(f), prepared = value(await prepare(cached, ".alternate")), capability = cached.host.cachedContent();
  cached.host.select(cached.snapshot.root, cached.snapshot.configurationOwner); assert.equal(cached.host.snapshot().configurationOwner, cached.snapshot.configurationOwner);
  assert.throws(() => cached.host.select(cached.snapshot.root, "foreign-snapshot-owner"), /retired configuration owner/);
  cached.host.select(cached.snapshot.root); const next = cached.host.snapshot(); assert.notEqual(next.configurationOwner, cached.snapshot.configurationOwner);
  assert.equal((await commit(cached, prepared)).status, 409); assert.equal((await config(cached, "app", cached.snapshot.configurationOwner)).status, 409); await assert.rejects(capability.readFile("Keep.md"), /changed|cancelled/);
  assert.equal(value(await config(cached, "app", next.configurationOwner)).data.marker, "default"); assert.deepEqual(cached.calls, []);
});

test("same-root reselection during index progress cannot publish old-session index state", async () => {
  const f = await fixture(); await cacheBoth(f); const cached = await offline(f), owner = cached.snapshot.configurationOwner;
  await assert.rejects(cached.host.prepareIndex(() => cached.host.select(cached.host.root)), /cancelled|changed/i);
  const next = cached.host.snapshot(); assert.notEqual(next.configurationOwner, owner); assert.equal(next.indexComplete, false); assert.equal(next.lazy, true); assert.equal((await cached.host.indexStatus()).state, "none"); assert.deepEqual(cached.calls, []);
});

test("a source changed during persistent commit restores the owned saved selection without adopting into the replacement provider", async () => {
  const f = await fixture(); await cacheBoth(f); const prepared = value(await prepare(f, ".alternate")), key = "configuration-directory:" + f.host.root, before = structuredClone(f.cache.values.get(key)), hold = gate(), started = gate();
  f.cache.beforeSave = async (_key, record) => { if (record.configDir === ".alternate") { started.resolve(); await hold.promise; } };
  const pending = commit(f, prepared); await started.promise; f.host.select("browser-vault:replacement", "owned-local-snapshot"); hold.resolve();
  assert.equal((await pending).status, 409); assert.equal(f.host.active, false); assert.deepEqual(f.cache.values.get(key), before);
  f.host.select(f.snapshot.root, f.snapshot.configurationOwner); assert.equal(value(await config(f)).data.marker, "default");
});

test("unknown selection fields survive ordinary opens and config switches, while cached repository blobs remain exact", async () => {
  const f = await fixture(); await cacheBoth(f); const key = "configuration-directory:" + f.host.root, previous = f.cache.values.get(key), future = { keep: ["λ", true, { exact: "Cafe\u0301" }] }; f.cache.values.set(key, { ...previous, future });
  const opened = await f.host.open({ url: location.repository, folder: location.folder, cached: true }, [definition]); f.host.select(opened.root, opened.configurationOwner); f.snapshot = opened;
  assert.deepEqual(f.cache.values.get(key).future, future); const before = blobs(f.cache); value(await commit(f, value(await prepare(f, ".alternate")))); assert.deepEqual(f.cache.values.get(key).future, future); assert.deepEqual(blobs(f.cache), before);
});

test("a changed prepared inventory and a missing transactional cache cannot mutate the current selection", async () => {
  for (const change of ["inventory", "writer"]) {
    const f = await fixture(); await cacheBoth(f); const cached = await offline(f), prepared = value(await prepare(cached, ".alternate")), key = "configuration-directory:" + cached.host.root, before = structuredClone(cached.cache.values.get(key));
    if (change === "writer") cached.cache.compareAndPut = undefined;
    else {
      const variant = [...cached.cache.values].find(([key, record]) => key.startsWith("configuration-mount:") && record.configDir === ".alternate");
      const changed = structuredClone(variant[1]); changed.configurationFiles[0].sha = "f".repeat(40); cached.cache.values.set(variant[0], changed);
    }
    const response = await commit(cached, prepared); assert.equal(response.status, change === "writer" ? 501 : 409, response.error); assert.deepEqual(cached.cache.values.get(key), before); assert.equal(value(await config(cached)).data.marker, "default"); assert.deepEqual(cached.calls, []);
  }
});

test("an exact decomposed Unicode configuration folder keeps its own raw namespace and immutable repository paths", async () => {
  const f = await fixture(), directory = ".Cafe\u0301";
  for (const [path, content] of [...f.files]) if (path.startsWith(".alternate/")) { f.files.delete(path); f.files.set(directory + path.slice(".alternate".length), content); }
  const prepared = value(await prepare(f, directory)), snapshot = value(await commit(f, prepared)); assert.equal(snapshot.configDir, directory); assert.equal(snapshot.plugins[0].dir, directory + "/plugins/portable");
  assert.equal(value(await config(f)).data.marker, "alternate"); assert.equal((await f.reader.cached(location, directory)).configurationFiles.every(file => file.path.startsWith(directory + "/") && file.repositoryPath.startsWith("Vault/" + directory + "/")), true);
});

test("truncated remote discovery walks only the explicitly selected hidden config folder", async () => {
  const calls = [], configSha = "3".repeat(40), app = Buffer.from('{"marker":"alternate"}'), note = Buffer.from("# Kept"), rootLocation = { ...location, folder: "" };
  const reader = new GitHubReader(new Cache(), async (input, options) => {
    calls.push(input); assert.equal(options.method, "GET"); const url = new URL(input);
    if (url.pathname.endsWith("/commits/main")) return Response.json({ sha: commitSha, commit: { tree: { sha: treeSha } } });
    if (url.searchParams.get("recursive") === "1") return Response.json({ tree: [], truncated: true });
    const id = url.pathname.split("/").at(-1);
    if (id === treeSha) return Response.json({ truncated: false, tree: [{ path: "Keep.md", type: "blob", mode: "100644", sha: blobSha(note), size: note.length }, ...[".alternate", ".obsidian", ".private"].map(path => ({ path, type: "tree", mode: "040000", sha: path === ".alternate" ? configSha : "f".repeat(40) }))] });
    assert.equal(id, configSha, "Unselected hidden directories cannot be traversed"); return Response.json({ truncated: false, tree: [{ path: "app.json", type: "blob", mode: "100644", sha: blobSha(app), size: app.length }] });
  });
  const mount = await reader.discover(rootLocation, ".alternate"); assert.deepEqual(mount.configurationFiles.map(file => file.path), [".alternate/app.json"]); assert.deepEqual(mount.files.map(file => file.path), ["Keep.md"]); assert.equal(calls.some(url => url.includes("/" + "f".repeat(40))), false);
});
