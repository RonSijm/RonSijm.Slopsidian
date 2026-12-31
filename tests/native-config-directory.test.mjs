import assert from "node:assert/strict";
import { after, test } from "node:test";
import { spawn } from "node:child_process";
import { randomBytes, createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, writeFile, rm, rename, symlink, stat } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const temporary = await mkdtemp(join(root, ".runtime", "native-config-tests-"));
const dll = process.env.SLOPSIDIAN_CONFIG_TEST_DLL ?? join(root, "src/RonSijm.Slopsidian/bin/Debug/net10.0/RonSijm.Slopsidian.dll");
const sessions = [];
after(async () => {
  if (process.env.SLOPSIDIAN_CONFIG_TEST_REPORT) await writeFile(resolve(process.env.SLOPSIDIAN_CONFIG_TEST_REPORT), JSON.stringify({ dll, sessions }, null, 2) + "\n");
  assert.equal(dirname(temporary), resolve(root, ".runtime"));
  await rm(temporary, { recursive: true, force: true });
});

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
async function inventory(path) {
  const entries = [];
  async function walk(directory) {
    for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const location = join(directory, entry.name), name = relative(path, location).replaceAll("\\", "/");
      if (entry.isSymbolicLink()) { entries.push({ name, link: true }); }
      else if (entry.isDirectory()) { entries.push({ name, directory: true }); await walk(location); }
      else { const bytes = await readFile(location); entries.push({ name, bytes: bytes.length, sha256: hash(bytes) }); }
    }
  }
  await walk(path); return entries;
}
const layout = label => ({ version: 1, main: { id: "root", type: "split", direction: "horizontal", children: [{ id: "tabs", type: "tabs", children: [{ id: "leaf", type: "leaf", state: { type: "empty", state: { label } } }] }] }, active: "leaf" });
async function seed(directory, configDir, label) {
  const base = join(directory, configDir);
  await mkdir(join(base, "plugins", "owned"), { recursive: true }); await mkdir(join(base, "snippets"));
  await mkdir(join(base, "themes", "Owned"), { recursive: true });
  for (const [path, content] of Object.entries({
    "app.json": "\ufeff" + JSON.stringify({ label, future: { keep: [1, null, "Ω"] } }) + "\r\n",
    "appearance.json": JSON.stringify({ theme: "obsidian", cssTheme: "Owned", opaque: label }),
    "templates.json": "\ufeff" + JSON.stringify({ folder: label, future: [true, "Ω"] }),
    "vault-dotnet-workspace.json": JSON.stringify(layout(label)),
    "workspace.json": JSON.stringify({ label, main: { type: "split", children: [] } }),
    "community-plugins.json": '["owned"]',
    "plugins/owned/manifest.json": JSON.stringify({ id: "owned", name: label, version: "1.0.0", description: label, isDesktopOnly: true }),
    "plugins/owned/main.js": "module.exports = " + JSON.stringify(label) + ";\r\n",
    "plugins/owned/data.json": JSON.stringify({ label, opaque: [false, null] }),
    "themes/Owned/theme.css": "body { --proof: " + label + "; }\r\n",
    "themes/Owned/manifest.json": JSON.stringify({ name: "Owned", version: "1.0.0", author: label }),
    "snippets/owned.css": "body { --snippet: " + label + "; }\r\n"
  })) await writeFile(join(base, ...path.split("/")), content);
  return base;
}

async function fixture(t, { profile = true, initial = true } = {}) {
  const base = await mkdtemp(join(temporary, "fixture-")), vault = join(base, "Vault Ω"), profilePath = join(base, "profile");
  await mkdir(vault); await mkdir(profilePath);
  await seed(vault, ".obsidian", "default");
  const note = Buffer.from("\ufeff# Native note Ω\r\nExact stored bytes\r\n");
  await writeFile(join(vault, "Note.md"), note);
  let host;
  const f = { base, vault, profile: profilePath, note, owner: undefined, selected: vault, get host() { return host; } };
  async function start(selected) {
    const token = randomBytes(32).toString("hex");
    const env = { ...process.env, ASPNETCORE_ENVIRONMENT: "Development", SLOPSIDIAN_TOKEN: token, SLOPSIDIAN_PARENT: "1", SLOPSIDIAN_VAULT: selected ?? "" };
    if (profile) env.SLOPSIDIAN_PROFILE = profilePath; else delete env.SLOPSIDIAN_PROFILE;
    const child = spawn("dotnet", [dll, "--urls", "http://127.0.0.1:0"], { cwd: dirname(dll), env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    let output = "", endpoint, finished = false, exit, failure;
    const terminal = new Promise(resolve => child.once("close", (code, signal) => { finished = true; exit = { code, signal }; resolve(); }));
    child.once("error", error => { failure = error; });
    for (const stream of [child.stdout, child.stderr]) { stream.setEncoding("utf8"); stream.on("data", text => { output += text; endpoint ??= output.match(/^VAULT_READY (http:\/\/127\.0\.0\.1:[1-9]\d*)\r?$/m)?.[1]; }); }
    const started = Date.now(); while (!endpoint && !finished && !failure && Date.now() - started < 20000) await delay(10);
    let stopped;
    const stop = () => stopped ??= (async () => {
      if (!finished) child.stdin.end("shutdown\n");
      const normal = await Promise.race([terminal.then(() => true), delay(5000).then(() => false)]);
      if (!normal) { child.kill(); await terminal; }
      sessions.push({ pid: child.pid, dll, vault: selected ?? null, profile: profile ? profilePath : null, normal, exit, log: output });
      assert.equal(normal, true, output); assert.deepEqual(exit, { code: 0, signal: null }, output);
    })();
    t.after(stop);
    assert.ok(endpoint && !finished && !failure, failure?.stack ?? output);
    return { stop, log: () => output, async request(path, method = "GET", body, owner = f.owner) {
      const response = await fetch(endpoint + path, { method, headers: { "X-Vault-Token": token, ...(owner == null ? {} : { "X-Vault-Configuration-Owner": owner }), ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const text = await response.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
      return { status: response.status, data };
    } };
  }
  host = await start(initial ? vault : null);
  f.call = (...args) => host.request(...args);
  f.snapshot = async () => { const r = await f.call("/api/vault"); assert.equal(r.status, 200, JSON.stringify(r)); f.owner = r.data.configurationOwner; f.selected = r.data.root; return r.data; };
  f.prepare = (configDir, owner = f.owner, selected = f.selected) => f.call("/api/vault/config-directory/prepare", "POST", { root: selected, configDir, configurationOwner: owner }, owner);
  f.commit = async review => { const r = await f.call("/api/vault/config-directory/commit", "POST", { root: review.root, configurationOwner: review.configurationOwner, token: review.token }, review.configurationOwner); if (r.status === 200) { f.owner = r.data.configurationOwner; f.selected = r.data.root; } return r; };
  f.cancel = review => f.call("/api/vault/config-directory/cancel", "POST", { root: review.root, configurationOwner: review.configurationOwner, token: review.token }, review.configurationOwner);
  f.open = async path => { const r = await f.call("/api/vault/open", "POST", { path }); if (r.status === 200) { f.owner = r.data.configurationOwner; f.selected = r.data.root; } return r; };
  f.restart = async () => { await host.stop(); host = await start(f.selected); return f.snapshot(); };
  f.read = (id = "app", owner = f.owner) => f.call("/api/configuration/" + id + "?" + new URLSearchParams({ root: f.selected }), "GET", undefined, owner);
  f.initial = await f.snapshot();
  return f;
}
async function review(f, value) { const result = await f.prepare(value); assert.equal(result.status, 200, JSON.stringify(result)); return result.data; }
async function changed(f, selected) { const result = await f.commit(await review(f, selected)); assert.equal(result.status, 200, JSON.stringify(result)); return result.data; }

test("native snapshot publishes the actual configuration owner, and same-root reselection rotates it", async t => {
  const f = await fixture(t);
  assert.equal(f.initial.configDir, ".obsidian"); assert.match(f.owner, /^[0-9a-f]{32}$/);
  const owner = f.owner, next = await f.open(f.vault); assert.equal(next.status, 200); assert.notEqual(f.owner, owner);
  assert.equal(next.data.configDir, ".obsidian"); assert.deepEqual(await readFile(join(f.vault, "Note.md")), f.note);
});

test("prepare and cancel are read-only, one-use reviews and never copy or create a missing config folder", async t => {
  const f = await fixture(t), before = await inventory(f.base), owner = f.owner;
  const prepared = await review(f, ".alternate Ω"); assert.equal(prepared.exists, false); assert.equal(prepared.configDir, ".alternate Ω");
  assert.equal(prepared.configurationOwner, owner); assert.deepEqual(await inventory(f.base), before);
  assert.equal((await f.cancel(prepared)).status, 200); assert.equal((await f.cancel(prepared)).status, 409);
  assert.equal((await f.commit(prepared)).status, 409); assert.deepEqual(await inventory(f.base), before);
  assert.equal((await f.read()).data.data.label, "default");
});

test("commit creates only the reviewed empty folder, persists outside the vault, and survives a clean backend restart", async t => {
  const f = await fixture(t), old = await inventory(join(f.vault, ".obsidian")), owner = f.owner;
  const next = await changed(f, ".fresh Ω"); assert.equal(next.configDir, ".fresh Ω"); assert.notEqual(f.owner, owner);
  assert.deepEqual(await readdir(join(f.vault, ".fresh Ω")), []);
  assert.deepEqual(await inventory(join(f.vault, ".obsidian")), old); assert.deepEqual(await readFile(join(f.vault, "Note.md")), f.note);
  assert.equal((await f.read()).data.version, null); assert.deepEqual((await f.read()).data.data, {});
  const preference = (await readdir(join(f.profile, "configuration-directories"))).find(name => name.endsWith(".json"));
  const persisted = JSON.parse(await readFile(join(f.profile, "configuration-directories", preference), "utf8"));
  assert.deepEqual(persisted, { version: 1, root: f.vault, configDir: ".fresh Ω" });
  const restarted = await f.restart(); assert.equal(restarted.configDir, ".fresh Ω"); assert.notEqual(f.owner, next.configurationOwner);
  assert.deepEqual(await readdir(join(f.vault, ".fresh Ω")), []);
});

test("an existing configuration is adopted without copying and every native config/core/workspace/plugin/theme consumer uses it", async t => {
  const f = await fixture(t); await seed(f.vault, ".alternate", "alternate");
  const before = await inventory(f.vault), oldOwner = f.owner;
  const next = await changed(f, ".alternate"); assert.equal(next.plugins[0].name, "alternate"); assert.deepEqual(await inventory(f.vault), before);
  assert.equal((await f.read()).data.data.label, "alternate");
  const core = await f.call("/api/core"); assert.equal(core.status, 200, JSON.stringify(core)); assert.equal(core.data.plugins.find(p => p.id === "templates").settings.folder, "alternate");
  const workspace = await f.call("/api/workspace?" + new URLSearchParams({ root: f.vault })); assert.equal(workspace.status, 200); assert.equal(workspace.data.main.children[0].children[0].state.state.label, "alternate");
  const original = await f.call("/api/workspace/original?" + new URLSearchParams({ root: f.vault })); assert.equal(original.data.data.label, "alternate");
  const plugin = await f.call("/api/plugins/owned"); assert.equal(plugin.status, 200); assert.equal(plugin.data.manifest.name, "alternate"); assert.match(plugin.data.code, /alternate/);
  const data = await f.call("/api/plugins/owned/data"); assert.equal(data.data.label, "alternate");
  const community = await f.call("/api/community-plugins?" + new URLSearchParams({ root: f.vault })); assert.equal(community.status, 200); assert.deepEqual(community.data.enabled, ["owned"]);
  const css = await f.call("/api/appearance/css?" + new URLSearchParams({ root: f.vault, path: ".alternate/themes/Owned/theme.css" })); assert.equal(css.status, 200, JSON.stringify(css)); assert.match(css.data.content, /alternate/);
  assert.equal((await f.call("/api/appearance/css?" + new URLSearchParams({ root: f.vault, path: ".obsidian/themes/Owned/theme.css" }))).status, 400);
  assert.equal((await f.read("app", oldOwner)).status, 409); assert.deepEqual(await inventory(f.vault), before);
  const app = await f.read(); app.data.data.edited = true;
  assert.equal((await f.call("/api/configuration/app", "PUT", { root: f.vault, version: app.data.version, data: app.data.data })).status, 200);
  const stored = await readFile(join(f.vault, ".alternate", "app.json")); assert.deepEqual([...stored.subarray(0, 3)], [239, 187, 191]);
  assert.deepEqual(JSON.parse(stored.subarray(3).toString()), { label: "alternate", future: { keep: [1, null, "Ω"] }, edited: true });
  assert.equal(JSON.parse((await readFile(join(f.vault, ".obsidian", "app.json"), "utf8")).replace(/^\uFEFF/, "")).edited, undefined);
  const reset = await changed(f, ""); assert.equal(reset.configDir, ".obsidian"); assert.equal((await f.read()).data.data.label, "default");
});

test("all configuration-sensitive HTTP surfaces require the current owner while ordinary note reads remain compatible", async t => {
  const f = await fixture(t);
  const endpoints = ["/api/configuration/app?", "/api/core?", "/api/workspace?", "/api/plugins/owned?", "/api/community-plugins?", "/api/appearance/css?path=.obsidian%2Fsnippets%2Fowned.css&", "/api/adapter/stat?path=.obsidian%2Fapp.json&"];
  for (const endpoint of endpoints) {
    const path = endpoint + new URLSearchParams({ root: f.vault });
    assert.equal((await f.call(path, "GET", undefined, null)).status, 428, endpoint);
    assert.equal((await f.call(path, "GET", undefined, "retired-owner")).status, 409, endpoint);
  }
  assert.equal((await f.call("/api/file?" + new URLSearchParams({ root: f.vault, path: "Note.md" }), "GET", undefined, null)).status, 200);
});

test("same-root open and a foreign vault retire prepared transitions before filesystem or profile mutations", async t => {
  const f = await fixture(t), prepared = await review(f, ".retired");
  const owner = f.owner; assert.equal((await f.open(f.vault)).status, 200); assert.notEqual(f.owner, owner);
  const before = await inventory(f.base); assert.equal((await f.commit(prepared)).status, 409); assert.deepEqual(await inventory(f.base), before);
  const other = join(f.base, "Other vault"); await mkdir(other); await seed(other, ".obsidian", "other");
  const second = await review(f, ".foreign"); assert.equal((await f.open(other)).status, 200);
  const otherBefore = await inventory(f.base); assert.equal((await f.commit(second)).status, 409); assert.deepEqual(await inventory(f.base), otherBefore);
  assert.equal((await f.read()).data.data.label, "other");
});

for (const mode of ["changed bytes", "new empty child", "replaced directory", "new missing destination"]) test("review refuses " + mode + " and consumes the stale token without selecting it", async t => {
  const f = await fixture(t), name = ".reviewed";
  if (mode !== "new missing destination") await seed(f.vault, name, "reviewed");
  const prepared = await review(f, name), target = join(f.vault, name), owner = f.owner;
  if (mode === "changed bytes") await writeFile(join(target, "app.json"), '{"external":true}');
  if (mode === "new empty child") await mkdir(join(target, "external empty"));
  if (mode === "replaced directory") { await rename(target, target + "-original"); await seed(f.vault, name, "reviewed"); }
  if (mode === "new missing destination") { await mkdir(target); await writeFile(join(target, "external.bin"), Buffer.from([0, 255, 13, 10])); }
  const before = await inventory(f.base);
  assert.equal((await f.commit(prepared)).status, 409); assert.equal((await f.commit(prepared)).status, 409);
  assert.deepEqual(await inventory(f.base), before); assert.equal((await f.snapshot()).configDir, ".obsidian"); assert.equal(f.owner, owner);
  assert.equal((await f.read()).data.data.label, "default");
});

test("invalid hidden-child names, file targets and directory junctions refuse without touching their bytes", async t => {
  const f = await fixture(t), before = await inventory(f.base);
  for (const name of [".", "..", "visible", ".a/b", ".a\\b", ".a:", ".a*", ".a?", ".a\"", ".a<", ".a>", ".a|", ".a\n", ".a\u007f", ".a\u0085", ".a ", ".a.", "." + "x".repeat(255)]) assert.equal((await f.prepare(name)).status, 400, JSON.stringify(name));
  assert.deepEqual(await inventory(f.base), before);
  await writeFile(join(f.vault, ".file"), "exact bytes"); assert.equal((await f.prepare(".file")).status, 409);
  const outside = join(f.base, "outside"); await mkdir(outside); await writeFile(join(outside, "owned.bin"), Buffer.from([255, 0, 239]));
  await symlink(outside, join(f.vault, ".junction"), "junction"); const linked = await inventory(f.base);
  assert.notEqual((await f.prepare(".junction")).status, 200); assert.deepEqual(await inventory(f.base), linked);
});

test("a profile CAS conflict refuses an older review and preserves the currently usable configuration", async t => {
  const f = await fixture(t); await seed(f.vault, ".one", "one"); await changed(f, ".one");
  const prepared = await review(f, ".two"), parent = join(f.profile, "configuration-directories");
  const path = join(parent, (await readdir(parent)).find(name => name.endsWith(".json")));
  const external = Buffer.from(JSON.stringify({ version: 1, root: f.vault, configDir: ".external", opaque: [true] })); await writeFile(path, external);
  const before = await inventory(f.base);
  assert.equal((await f.commit(prepared)).status, 409); assert.deepEqual(await inventory(f.base), before);
  assert.equal((await f.snapshot()).configDir, ".one"); assert.equal((await f.read()).data.data.label, "one"); assert.deepEqual(await readFile(path), external);
});

test("corrupt profile preferences are explicit failures and never overwrite a current selection or the bad bytes", async t => {
  const f = await fixture(t); await changed(f, ".one"); const parent = join(f.profile, "configuration-directories");
  const path = join(parent, (await readdir(parent)).find(name => name.endsWith(".json"))); await writeFile(path, "{corrupt");
  const before = await inventory(f.base), owner = f.owner;
  assert.equal((await f.prepare(".two")).status, 422); assert.equal((await f.open(f.vault)).status, 422);
  assert.deepEqual(await inventory(f.base), before); assert.equal(f.owner, owner); assert.equal((await f.snapshot()).configDir, ".one");
});
test("an empty stored override resets to the default folder without exposing vault-root settings", async t => {
  const f = await fixture(t); await changed(f, ".one");
  const parent = join(f.profile, "configuration-directories"), path = join(parent, (await readdir(parent)).find(name => name.endsWith(".json")));
  const saved = JSON.parse(await readFile(path, "utf8")); saved.configDir = "";
  const bytes = Buffer.from(JSON.stringify(saved)); await writeFile(path, bytes);
  await writeFile(join(f.vault, "app.json"), '{"label":"vault-root-must-not-be-config"}');
  const before = await inventory(f.base), reopened = await f.open(f.vault);
  assert.equal(reopened.status, 200, JSON.stringify(reopened)); assert.equal(reopened.data.configDir, ".obsidian");
  assert.equal((await f.read()).data.data.label, "default"); assert.deepEqual(await readFile(path), bytes);
  assert.deepEqual(await inventory(f.base), before);
});

test("a host without its explicit owned profile refuses persistence while retaining default config and note access", async t => {
  const f = await fixture(t, { profile: false }), before = await inventory(f.base);
  assert.equal((await f.prepare(".alternate")).status, 501); assert.deepEqual(await inventory(f.base), before);
  assert.equal((await f.read()).data.data.label, "default"); assert.equal((await f.snapshot()).configDir, ".obsidian");
});

test("switching one vault never changes another vault's independent persisted selection", async t => {
  const f = await fixture(t), other = join(f.base, "Other"); await mkdir(other); await seed(other, ".obsidian", "other");
  await changed(f, ".first"); assert.equal((await f.open(other)).data.configDir, ".obsidian");
  await changed(f, ".second"); assert.equal((await f.open(f.vault)).data.configDir, ".first");
  assert.equal((await f.open(other)).data.configDir, ".second");
  assert.deepEqual(await readdir(join(f.vault, ".first")), []); assert.deepEqual(await readdir(join(other, ".second")), []);
});

test("a lost commit response reconciles through authoritative snapshot using the old header without replaying commit", async t => {
  const f = await fixture(t), offered = await review(f, ".committed"), oldOwner = f.owner;
  const acknowledged = await f.call("/api/vault/config-directory/commit", "POST", { root: offered.root, configurationOwner: offered.configurationOwner, token: offered.token });
  assert.equal(acknowledged.status, 200); assert.equal(f.owner, oldOwner, "simulate a caller that never adopts the commit response");
  const before = await inventory(f.base);
  const authoritative = await f.call("/api/vault", "GET", undefined, oldOwner);
  assert.equal(authoritative.status, 200); assert.equal(authoritative.data.configDir, ".committed"); assert.notEqual(authoritative.data.configurationOwner, oldOwner);
  assert.deepEqual(authoritative.data, acknowledged.data); assert.equal((await f.read()).status, 409);
  assert.equal((await f.commit(offered)).status, 409); assert.deepEqual(await inventory(f.base), before);
  f.owner = authoritative.data.configurationOwner; assert.equal((await f.read()).status, 200);
});

test("physical replacement of an adopted configuration folder retires configuration access until an explicit reopen", async t => {
  const f = await fixture(t); await seed(f.vault, ".selected", "selected"); await changed(f, ".selected"); const oldOwner = f.owner;
  await rename(join(f.vault, ".selected"), join(f.vault, ".selected-retained")); await seed(f.vault, ".selected", "replacement");
  const before = await inventory(f.base);
  assert.equal((await f.read()).status, 409); assert.equal((await f.prepare(".other")).status, 409);
  assert.equal((await f.call("/api/file?" + new URLSearchParams({ root: f.vault, path: "Note.md" }), "GET", undefined, null)).status, 200);
  assert.deepEqual(await inventory(f.base), before);
  const reopened = await f.open(f.vault); assert.equal(reopened.status, 200); assert.notEqual(f.owner, oldOwner); assert.equal((await f.read()).data.data.label, "replacement");
  assert.deepEqual(await inventory(f.base), before);
});

test("configuration writes, theme installation and note transactions stay in the selected folder and preserve the old one", async t => {
  const f = await fixture(t); await seed(f.vault, ".selected", "selected"); const old = await inventory(join(f.vault, ".obsidian"));
  await changed(f, ".selected");
  const core = (await f.call("/api/core")).data.plugins.find(p => p.id === "templates");
  assert.equal((await f.call("/api/core/templates/settings", "PUT", { root: f.vault, version: core.settingsVersion, values: { folder: "Changed" } })).status, 200);
  const template = await readFile(join(f.vault, ".selected", "templates.json")); assert.deepEqual([...template.subarray(0, 3)], [239, 187, 191]);
  assert.deepEqual(JSON.parse(template.subarray(3).toString()), { folder: "Changed", future: [true, "Ω"] });
  assert.equal((await f.call("/api/workspace?" + new URLSearchParams({ root: f.vault }), "PUT", layout("changed"))).status, 204);
  assert.equal((await f.call("/api/plugins/owned/data", "PUT", { changed: true, opaque: [false, null] })).status, 204);
  const community = await f.call("/api/community-plugins?" + new URLSearchParams({ root: f.vault }));
  assert.equal((await f.call("/api/community-plugins", "PUT", { root: f.vault, version: community.data.version, enabled: [] })).status, 200);
  const css = Buffer.from("body { --created: yes; }\r\n"), manifest = Buffer.from('{"name":"Created","version":"1.0.0"}');
  const installed = await f.call("/api/appearance/theme", "PUT", { root: f.vault, name: "Created", cssBase64: css.toString("base64"), manifestBase64: manifest.toString("base64"), expectedVersion: null, expectedManifestVersion: null });
  assert.equal(installed.status, 200, JSON.stringify(installed)); assert.equal(installed.data.path, ".selected/themes/Created/theme.css");
  assert.deepEqual(await readFile(join(f.vault, ".selected/themes/Created/theme.css")), css);
  const renamed = await f.call("/api/files/rename", "POST", { root: f.vault, path: "Note.md", newPath: "Renamed.md", version: hash(f.note), edits: [] });
  assert.equal(renamed.status, 200, JSON.stringify(renamed)); assert.equal(renamed.data.snapshot.configDir, ".selected");
  assert.deepEqual(await readFile(join(f.vault, "Renamed.md")), f.note);
  assert.deepEqual(await readdir(join(f.vault, ".selected", "vault-dotnet-transactions")), []);
  assert.deepEqual(await inventory(join(f.vault, ".obsidian")), old);
});

async function holdFile(path) {
  const literalPath = path.startsWith("\\\\?\\") ? path : "\\\\?\\" + resolve(path);
  const script = "$ErrorActionPreference='Stop';$nativeConfigHandle=[IO.File]::Open('" + literalPath.replaceAll("'", "''") + "','Open','Read','Read');[Console]::Out.WriteLine('HELD');[Console]::In.ReadLine()|Out-Null;$nativeConfigHandle.Dispose()";
  const child = spawn("powershell.exe", ["-NoProfile", "-Command", script], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  let output = "", finished = false, exit;
  const terminal = new Promise(resolve => child.once("close", (code, signal) => { finished = true; exit = { code, signal }; resolve(); }));
  for (const stream of [child.stdout, child.stderr]) { stream.setEncoding("utf8"); stream.on("data", text => output += text); }
  const started = Date.now(); while (!output.includes("HELD") && !finished && Date.now() - started < 10000) await delay(10);
  assert.ok(output.includes("HELD"), output);
  return async () => { if (!finished) child.stdin.end("\n"); const normal = await Promise.race([terminal.then(() => true), delay(5000).then(() => false)]); if (!normal) { child.kill(); await terminal; } assert.equal(normal, true, output); assert.deepEqual(exit, { code: 0, signal: null }, output); };
}

test("a denied profile replacement keeps its prior selected configuration and supports a fresh explicit retry", async t => {
  const f = await fixture(t); await seed(f.vault, ".one", "one"); await seed(f.vault, ".two", "two"); await changed(f, ".one");
  const parent = join(f.profile, "configuration-directories"), path = join(parent, (await readdir(parent)).find(name => name.endsWith(".json")));
  const prepared = await review(f, ".two"), before = await inventory(f.base), owner = f.owner, release = await holdFile(path);
  try { const result = await f.commit(prepared); assert.notEqual(result.status, 200); }
  finally { await release(); }
  assert.deepEqual(await inventory(f.base), before); assert.equal((await f.snapshot()).configDir, ".one"); assert.equal(f.owner, owner); assert.equal((await f.read()).data.data.label, "one");
  assert.equal((await f.commit(prepared)).status, 409);
  assert.equal((await changed(f, ".two")).configDir, ".two"); assert.equal((await f.read()).data.data.label, "two");
});

const invalidBootDocuments = [
  { label: "malformed app JSON", path: "app.json", content: '\ufeff{"future":', status: 422 },
  { label: "non-object app document", path: "app.json", content: '["unsupported"]', status: 422 },
  { label: "unsafe opaque app number", path: "app.json", content: '{"future":{"keep":9007199254740993}}', status: 422 },
  { label: "non-Boolean core enablement", path: "core-plugins.json", content: '{"templates":"yes"}', status: 422 },
  { label: "invalid legacy core list", path: "core-plugins.json", content: '["templates",1]', status: 422 },
  { label: "malformed implemented core settings", path: "templates.json", content: '{"folder":[]}', status: 400 },
  { label: "non-object implemented core settings", path: "templates.json", content: '["not settings"]', status: 422 },
  { label: "invalid disabled core settings", path: "templates.json", content: '{"folder":false}', enablement: '{"templates":false}', status: 400 },
  { label: "invalid legacy migration shape", path: "core-plugins-migration.json", content: '[]', enablement: '["templates"]', status: 422 },
  { label: "malformed managed workspace JSON", path: "vault-dotnet-workspace.json", content: '{"version":', status: 422 },
  { label: "invalid managed workspace schema", path: "vault-dotnet-workspace.json", content: '{"version":99,"main":{"id":"root","type":"split","children":[]},"active":"none"}', status: 400 }
];
for (const sample of invalidBootDocuments) test("target boot refuses " + sample.label + " before profile/token adoption and retains exact bytes", async t => {
  const f = await fixture(t); await seed(f.vault, ".target", "target");
  await writeFile(join(f.vault, ".target", sample.path), sample.content);
  if (sample.enablement) await writeFile(join(f.vault, ".target", "core-plugins.json"), sample.enablement);
  const before = await inventory(f.base), owner = f.owner;
  const result = await f.prepare(".target"); assert.equal(result.status, sample.status, JSON.stringify(result));
  assert.equal(result.data.token, undefined); assert.deepEqual(await inventory(f.base), before);
  const current = await f.snapshot(); assert.equal(current.configDir, ".obsidian"); assert.equal(current.configurationOwner, owner);
  assert.equal((await f.read()).data.data.label, "default"); assert.equal((await f.call("/api/core")).status, 200);
  assert.deepEqual(await readFile(join(f.vault, "Note.md")), f.note);
});

test("target boot accepts legacy core flags, raw app imports and managed workspace without opening writes", async t => {
  const f = await fixture(t); await seed(f.vault, ".target", "target");
  const app = Buffer.from('\ufeff{"showUnsupportedFiles":{"raw":[false,null]},"label":"target","future":["Ω",{"keep":true}]}\r\n');
  await writeFile(join(f.vault, ".target", "app.json"), app);
  await writeFile(join(f.vault, ".target", "core-plugins.json"), '["templates","file-explorer"]');
  await writeFile(join(f.vault, ".target", "core-plugins-migration.json"), '{"unknown-future":false}');
  const before = await inventory(f.vault), prepared = await review(f, ".target"); assert.equal(prepared.exists, true);
  assert.deepEqual(await inventory(f.vault), before); assert.deepEqual(await readdir(f.profile), []);
  const accepted = await f.commit(prepared); assert.equal(accepted.status, 200, JSON.stringify(accepted)); assert.equal(accepted.data.configDir, ".target");
  assert.deepEqual(await inventory(f.vault), before); assert.deepEqual(await readFile(join(f.vault, ".target", "app.json")), app);
  assert.equal((await f.read()).data.data.label, "target");
  const core = await f.call("/api/core"); assert.equal(core.status, 200, JSON.stringify(core)); assert.equal(core.data.plugins.find(plugin => plugin.id === "templates").settings.folder, "target");
  const workspace = await f.call("/api/workspace?" + new URLSearchParams({ root: f.vault })); assert.equal(workspace.status, 200); assert.equal(workspace.data.main.children[0].children[0].state.state.label, "target");
});

test("target boot rechecks an altered reviewed target before commit and leaves its old profile/config usable", async t => {
  const f = await fixture(t); await seed(f.vault, ".target", "target");
  const prepared = await review(f, ".target"), owner = f.owner;
  await writeFile(join(f.vault, ".target", "templates.json"), '{"folder":null}');
  const before = await inventory(f.base);
  assert.equal((await f.commit(prepared)).status, 409); assert.deepEqual(await inventory(f.base), before);
  assert.equal((await f.snapshot()).configurationOwner, owner); assert.equal((await f.read()).data.data.label, "default");
  assert.equal((await f.prepare(".target")).status, 400); assert.deepEqual(await inventory(f.base), before);
});
