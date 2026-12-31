import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { join, resolve, relative, isAbsolute } from "node:path";
import { startWebServer } from "../../tools/serve-web.mjs";
import { prepareBrowserFixture } from "../../tools/performance/browser-fixture.mjs";
import { coreVerificationInputs } from "../../tools/core-verification-inputs.mjs";
import { launchPerformanceSession } from "../roadmap-next-2026-12-30/hidden-session.mjs";

const root = resolve(import.meta.dirname, "../.."), q = JSON.stringify;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const args = Object.fromEntries(process.argv.slice(2).filter(value => value.startsWith("--") && value.includes("=")).map(value => { const at = value.indexOf("="); return [value.slice(2, at), value.slice(at + 1)]; }));
assert.ok(process.argv.includes("--root-authorized"), "Actual hosts require the parent's runtime-ready authorization");
assert.ok(args.candidate && args.output, "Supply --candidate=<directory> --output=<fresh directory> --host=opfs|readonly|all --root-authorized");
const candidate = resolve(root, args.candidate), out = resolve(root, args.output), hosts = args.host === "all" || !args.host ? ["opfs", "readonly"] : [args.host];
assert.ok(hosts.every(host => ["opfs", "readonly"].includes(host)));
const difference = relative(import.meta.dirname, out); assert.ok(difference && !difference.startsWith("..") && !isAbsolute(difference), "Output must be a fresh owned campaign child");
await mkdir(out); await copyFile(import.meta.filename, join(out, "executed-browser-validation.mjs"));
const source = JSON.parse(await readFile(join(candidate, "source.json"), "utf8"));
assert.deepEqual(await coreVerificationInputs(root), source);
const published = join(candidate, "published-web");
assert.equal(JSON.parse(await readFile(join(published, "wwwroot/core-verification.json"), "utf8")).sourceFingerprint, source.sourceFingerprint);
const hiddenHelper = join(root, ".runtime/roadmap-next-2026-12-30/hidden-session.mjs"), helperSha = sha(await readFile(hiddenHelper));
await copyFile(hiddenHelper, join(out, "executed-hidden-session.mjs"));
const report = { status: "running", sourceFingerprint: source.sourceFingerprint, sourceInputs: source.sources.length, candidate, published, driverSha256: sha(await readFile(import.meta.filename)), hiddenHelperSha256: helperSha, scope: "Actual wholly hidden WASM with genuine OPFS/IndexedDB, local synthetic plugins/styles/notes and explicitly bound cache-only inventories. Existing fixture config chooses in-page Settings; a new folder's exact internal Settings about:blank popup request is refused without opening a window, exercising the existing in-page fallback. No original full bootstrap, live GitHub, OS picker/clipboard/input or URI delivery. Fresh process restart reuses the same owned profile and local origin without reseeding.", hosts: {} };
const save = () => writeFile(join(out, "report.json"), q(report, null, 2) + "\n");
await save();

function layout(marker) { return { version: 1, main: { id: marker + "-main", type: "split", direction: "vertical", children: [{ id: marker + "-tabs", type: "tabs", currentTab: 0, children: [{ id: marker + "-note", type: "leaf", state: { type: "markdown", state: { file: marker === "default" ? "Default.md" : "Alternate.md", mode: "source" } } }] }] }, active: marker + "-note", views: { "configuration-synthetic-fixture": { marker, future: [true, "Ω"] } } }; }
const pluginCode = `const {Plugin,PluginSettingTab}=require("obsidian");
module.exports=class ConfigurationProbe extends Plugin{
 async onload(){this.initialData=await this.loadData();this.app.__configurationProbeLoads??=[];this.app.__configurationProbeLoads.push({dir:this.manifest.dir,data:this.initialData});const plugin=this;this.addSettingTab(new(class extends PluginSettingTab{constructor(app,p){super(app,p);this.name="Synthetic configuration probe"}display(){this.containerEl.replaceChildren();const h=document.createElement("h2");h.textContent="Synthetic local configuration probe";this.containerEl.append(h);for(const[label,text]of[["Config folder",this.app.vault.configDir],["Plugin directory",plugin.manifest.dir],["Stored marker",plugin.initialData?.marker??"none"]]){const p=document.createElement("p");p.textContent=label+": "+text;this.containerEl.append(p)}this.containerEl.dataset.configProbeDir=this.app.vault.configDir;}})(this.app,this));}
};\n`;
const seed = [["Default.md", "# Default configuration\r\n\nSynthetic local default workspace.\n"], ["Alternate.md", "# Alternate configuration\r\n\nSynthetic local alternate workspace.\n"], ["Peer.md", "# Unrelated peer\r\n\nExact Cafe\u0301 and Ω bytes remain saved.\n"], [".occupied", "Synthetic file occupies this config-folder name.\r\n"]];
for (const [dir, marker] of [[".obsidian", "default"], [".alternate", "alternate"]]) {
  const json = (path, value) => seed.push([dir + "/" + path, "\ufeff" + q(value, null, 2) + "\r\n"]);
  json("app.json", { livePreview: false, markdownAutosave: false, showLineNumber: true, promptDelete: true, uriCallbacks: false, settingsPopoutWindow: false, configurationFixture: marker, futureConfiguration: { keep: ["λ", true, { exact: "Cafe\u0301" }] } });
  json("appearance.json", { theme: marker === "default" ? "moonstone" : "obsidian", cssTheme: "ConfigProbe", enabledCssSnippets: ["configuration-probe"], futureAppearance: { marker, keep: "Ω" } });
  json("core-plugins.json", { "file-explorer": true, "global-search": true, "command-palette": true, switcher: true, bookmarks: true, "word-count": true, backlink: marker === "default" });
  json("community-plugins.json", ["config-probe"]);
  json("plugins/config-probe/manifest.json", { id: "config-probe", name: "Synthetic configuration probe", version: "1.0.0", minAppVersion: "1.0.0", author: "Local synthetic fixture", description: "Shows the actual selected configuration namespace and stored plugin data.", isDesktopOnly: false });
  seed.push([dir + "/plugins/config-probe/main.js", pluginCode]);
  json("plugins/config-probe/data.json", { marker, futurePluginData: { keep: [true, "Ω", { decomposed: "Cafe\u0301" }] } });
  json("themes/ConfigProbe/manifest.json", { name: "ConfigProbe", version: "1.0.0", minAppVersion: "1.0.0", author: "Local synthetic fixture" });
  seed.push([dir + "/themes/ConfigProbe/theme.css", "body{--configuration-fixture-theme:cfg-" + marker + ";}\r\n"]);
  seed.push([dir + "/snippets/configuration-probe.css", "body{--configuration-fixture-snippet:cfg-" + marker + ";}\r\n"]);
  json("workspace.json", { main: layout(marker).main, active: layout(marker).active, lastOpenFiles: [marker === "default" ? "Default.md" : "Alternate.md"], futureWorkspace: { marker, keep: [false, "λ"] } });
  seed.push([dir + "/unknown/future.dat", "\u0000Opaque unsupported " + marker + " bytes Ω\r\n"]);
}
const seedManifest = seed.map(([path, text]) => ({ path, bytes: Buffer.byteLength(text), sha256: sha(text) }));
const managed = path => /\/(?:app\.json|vault-dotnet-workspace\.json|plugins\/config-probe\/data\.json)$/.test(path);

// Executed inside the owned renderer. These guard ports never call OS APIs.
function installBoundary() {
  if (globalThis.__configurationBoundary) return;
  const state = globalThis.__configurationBoundary = { externalFetches: [], pickerCalls: 0, clipboardCalls: [], externalOpens: [], internalSettingsPopupRefusals: [] };
  const previous = globalThis.fetch;
  globalThis.fetch = function(input, options) { const url = new URL(typeof input === "string" ? input : input.url ?? String(input), location.href); if (["http:", "https:"].includes(url.protocol) && url.origin !== location.origin) { state.externalFetches.push(url.href); throw Error("External fetch refused by owned configuration fixture"); } return previous.call(this, input, options); };
  Object.defineProperty(window, "showDirectoryPicker", { configurable: true, writable: true, value: () => { state.pickerCalls++; throw Error("OS picker is forbidden in this owned fixture"); } });
  const clipboard = Object.fromEntries(["read", "readText", "write", "writeText"].map(name => [name, () => { state.clipboardCalls.push(name); throw Error("OS clipboard is forbidden in this owned fixture"); }]));
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: clipboard });
  window.open = (url, name) => { if (url === "about:blank" && name === "slopsidian-settings") { state.internalSettingsPopupRefusals.push({ url, name }); return null; } state.externalOpens.push(String(url)); throw Error("External windows are forbidden in this owned fixture"); };
}
async function seedRecent(name, id) {
  const handle = (await navigator.storage.getDirectory()).getDirectoryHandle(name), real = await handle;
  if (!(real instanceof FileSystemDirectoryHandle)) throw Error("Expected a genuine OPFS directory handle");
  const request = indexedDB.open("vault-dotnet:" + new URL(document.baseURI).pathname, 1);
  request.onupgradeneeded = () => request.result.createObjectStore("vaults", { keyPath: "id" });
  const db = await new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });
  try { await new Promise((ok, no) => { const tx = db.transaction("vaults", "readwrite"); tx.objectStore("vaults").put({ id, name: "Synthetic OPFS configuration vault", handle: real, openedAt: Date.now(), configDir: ".obsidian" }); tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error); }); } finally { db.close(); }
  return { id, genuineOPFS: true, pickerCalls: __configurationBoundary.pickerCalls };
}
async function seedCache(mounts, blobs) {
  const request = indexedDB.open("slopsidian-github-vault-v1", 1); request.onupgradeneeded = () => request.result.createObjectStore("entries", { keyPath: "key" });
  const db = await new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });
  try { await new Promise((ok, no) => { const tx = db.transaction("entries", "readwrite"), store = tx.objectStore("entries"); for (const blob of blobs) store.put({ key: blob.key, value: Uint8Array.from(atob(blob.base64), c => c.charCodeAt(0)).buffer }); for (const mount of mounts) store.put({ key: "configuration-mount:" + mount.id + ":" + encodeURIComponent(mount.configDir), value: mount }); store.put({ key: "mount:" + mounts[0].id, value: mounts[0] }); tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error); }); } finally { db.close(); }
  return { inventories: mounts.map(mount => ({ id: mount.id, configDir: mount.configDir, files: mount.files.length, configurationFiles: mount.configurationFiles.length })), blobs: blobs.length };
}
async function opfsInventory(name) {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(name), files = [], folders = [];
  const walk = async (directory, prefix) => { for await (const [name, handle] of directory.entries()) { const path = prefix + name; if (handle.kind === "directory") { folders.push(path); await walk(handle, path + "/"); } else { const file = await handle.getFile(), buffer = await file.arrayBuffer(), digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buffer))].map(byte => byte.toString(16).padStart(2, "0")).join(""); const entry = { path, bytes: buffer.byteLength, sha256: digest }; if (path.endsWith(".json")) { entry.text = new TextDecoder().decode(buffer); try { entry.data = JSON.parse(entry.text.replace(/^\ufeff/, "")); } catch { entry.invalidJson = true; } } files.push(entry); } } };
  await walk(root, ""); return { genuineOPFS: root instanceof FileSystemDirectoryHandle, files: files.sort((a, b) => a.path.localeCompare(b.path)), folders: folders.sort() };
}
async function cacheInventory() {
  const request = indexedDB.open("slopsidian-github-vault-v1", 1), db = await new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });
  try { const rows = await new Promise((ok, no) => { const request = db.transaction("entries").objectStore("entries").getAll(); request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); }); const result = { blobs: [], records: [] }; for (const row of rows) { if (row.key.startsWith("blob:")) result.blobs.push({ key: row.key, bytes: row.value.byteLength, sha256: [...new Uint8Array(await crypto.subtle.digest("SHA-256", row.value))].map(byte => byte.toString(16).padStart(2, "0")).join("") }); else result.records.push(row); } result.blobs.sort((a, b) => a.key.localeCompare(b.key)); result.records.sort((a, b) => a.key.localeCompare(b.key)); return result; } finally { db.close(); }
}
async function appState() {
  await app.settingsController.selected?.whenIdle?.(); await app.configuration.whenIdle(); await app.core.whenIdle(); await app.plugins.whenIdle(); await app.workspace.whenIdle(); await app.appearance.whenIdle();
  const configuration = await app.configuration.read("app"), appearance = await app.configuration.read("appearance"), plugin = app.plugins.plugins["config-probe"], path = app.vault.configDir + "/workspace.json";
  // The actual Workspace startup/managed-layout consumer is checked below. Its
  // original source is observed independently through the owned storage, not
  // the deliberately unsupported VaultConfiguration workspace-ID endpoint.
  let bytes = null, version = null;
  if (app.vault.readOnly) {
    const request = indexedDB.open("slopsidian-github-vault-v1", 1), db = await new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });
    const get = key => new Promise((ok, no) => { const request = db.transaction("entries").objectStore("entries").get(key); request.onsuccess = () => ok(request.result?.value); request.onerror = () => no(request.error); });
    try { const mount = await get("configuration-mount:" + app.vault.rootPath + ":" + encodeURIComponent(app.vault.configDir)); if (!mount || mount.configDir !== app.vault.configDir || mount.id !== app.vault.rootPath) throw Error("Missing bound owned workspace inventory"); const file = mount.configurationFiles.find(file => file.path === path); if (file) { bytes = await get("blob:" + file.sha); if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== file.size) throw Error("Missing owned workspace blob bytes"); const header = new TextEncoder().encode("blob " + bytes.byteLength + "\0"), hashInput = new Uint8Array(header.byteLength + bytes.byteLength); hashInput.set(header); hashInput.set(new Uint8Array(bytes), header.byteLength); const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-1", hashInput))].map(byte => byte.toString(16).padStart(2, "0")).join(""); if (sha !== file.sha) throw Error("Owned workspace blob hash mismatch"); version = "git:" + file.sha; } } finally { db.close(); }
  } else {
    try { const handle = await (await navigator.storage.getDirectory()).getDirectoryHandle(__configurationContext.name), folder = await handle.getDirectoryHandle(app.vault.configDir), file = await (await folder.getFileHandle("workspace.json")).getFile(); bytes = await file.arrayBuffer(); version = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(byte => byte.toString(16).padStart(2, "0")).join(""); }
    catch (error) { if (error.name !== "NotFoundError") throw error; }
  }
  const original = { root: app.vault.rootPath, id: "workspace", path, version, data: bytes === null ? {} : JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\ufeff/, "")), observation: app.vault.readOnly ? "Independent bound cached-inventory/blob read with Git SHA verification" : "Independent genuine OPFS handle/raw-byte read" };
  return { root: app.vault.rootPath, configDir: app.vault.configDir, configurationOwner: app.vault.configurationOwner, adapterOwnerPresent: !!app.vault.getAdapterOwner(), readOnly: app.vault.readOnly, changingVault: app.changingVault, configuration, appearance, originalWorkspace: original, layout: app.workspace.getLayout(), activeFile: app.workspace.getActiveFile()?.path ?? null, files: app.vault.getFiles().map(file => file.path).sort(), backlink: app.core.isEnabled("backlink"), plugin: plugin ? { dir: plugin.manifest.dir, data: await plugin.loadData(), initialData: plugin.initialData } : null, loads: structuredClone(app.__configurationProbeLoads ?? []), theme: getComputedStyle(document.body).getPropertyValue("--configuration-fixture-theme").trim(), snippet: getComputedStyle(document.body).getPropertyValue("--configuration-fixture-snippet").trim(), stylePaths: [...document.querySelectorAll("style[data-appearance-style]")].map(style => style.dataset.appearanceStyle), dirty: app.workspace.hasUnsavedChanges, boundary: structuredClone(__configurationBoundary) };
}
function installAbort(root, target, readOnly) {
  if (globalThis.__configurationAbort) throw Error("Owned storage failure already installed");
  const original = IDBObjectStore.prototype.put, state = globalThis.__configurationAbort = { calls: 0, restore() { if (IDBObjectStore.prototype.put !== state.put) throw Error("Storage hook owner changed"); IDBObjectStore.prototype.put = original; } };
  state.put = function(record, ...args) { const selected = readOnly ? this.name === "entries" && record?.key === "configuration-directory:" + root && record.value?.configDir === target : this.name === "vaults" && record?.id === root && record.configDir === target; const result = original.call(this, record, ...args); if (selected) { state.calls++; const tx = this.transaction; queueMicrotask(() => tx.abort()); } return result; };
  IDBObjectStore.prototype.put = state.put; return { root, target, readOnly, kind: "owned real IndexedDB transaction abort before commit" };
}
function makeCache(label) {
  const repository = "slopsidian-fixtures/config-directory-" + label + "-" + randomUUID(), id = "github-vault:" + encodeURIComponent(q([repository, "main", ""]));
  const visible = seed.filter(([path]) => !path.split("/").some(part => part.startsWith("."))), blobs = new Map(), file = ([path, text]) => { const bytes = Buffer.from(text), digest = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex"); blobs.set("blob:" + digest, { key: "blob:" + digest, base64: bytes.toString("base64"), bytes: bytes.length, sha256: sha(bytes) }); return { path, repositoryPath: path, sha: digest, size: bytes.length }; };
  const mounts = [".obsidian", ".alternate"].map(configDir => ({ repository, id, ref: "main", folder: "", commit: "c".repeat(40), savedAt: Date.now(), configDir, files: visible.map(file), configurationFiles: seed.filter(([path]) => path.startsWith(configDir + "/") && path.slice(configDir.length + 1).split("/").every(part => !part.startsWith("."))).map(file) }));
  return { repository, id, mounts, blobs: [...blobs.values()] };
}
function assertBoundary(value) { assert.deepEqual(value.externalFetches, []); assert.equal(value.pickerCalls, 0); assert.deepEqual(value.clipboardCalls, []); assert.deepEqual(value.externalOpens, []); }
function assertSeed(storage, allowManaged = true) { assert.equal(storage.genuineOPFS, true); for (const entry of seedManifest.filter(entry => !allowManaged || !managed(entry.path))) { const actual = storage.files.find(file => file.path === entry.path); assert.ok(actual, "Missing original OPFS file " + entry.path); assert.equal(actual.bytes, entry.bytes, entry.path); assert.equal(actual.sha256, entry.sha256, entry.path); } }
function assertBlobs(storage, cached) { assert.deepEqual(storage.blobs, cached.blobs.map(({ key, bytes, sha256 }) => ({ key, bytes, sha256 })).sort((a, b) => a.key.localeCompare(b.key))); }
function assertConfigured(state, directory, marker, readOnly, { saved = false, firstWorkspace = false } = {}) {
  assert.equal(state.configDir, directory); assert.ok(state.configurationOwner); assert.equal(state.readOnly, readOnly); assert.equal(state.changingVault, false); assert.equal(state.adapterOwnerPresent, true); assert.equal(state.configuration.data.configurationFixture, marker); assert.deepEqual(state.configuration.data.futureConfiguration, { keep: ["λ", true, { exact: "Cafe\u0301" }] });
  assert.equal(state.appearance.data.futureAppearance.marker, marker); assert.equal(state.originalWorkspace.data.futureWorkspace.marker, marker); assert.equal(state.plugin?.dir, directory + "/plugins/config-probe"); assert.equal(state.plugin?.data.marker, saved ? marker + "-saved" : marker); assert.deepEqual(state.plugin.data.futurePluginData, { keep: [true, "Ω", { decomposed: "Cafe\u0301" }] });
  assert.equal(state.theme, "cfg-" + marker); assert.equal(state.snippet, "cfg-" + marker); assert.ok(state.stylePaths.includes(directory + "/themes/ConfigProbe/theme.css")); assert.ok(state.stylePaths.includes(directory + "/snippets/configuration-probe.css")); assert.equal(state.backlink, marker === "default"); assert.equal(state.dirty, false); assertBoundary(state.boundary);
  if (firstWorkspace) { assert.equal(state.activeFile, marker === "default" ? "Default.md" : "Alternate.md"); assert.equal(state.layout.views["workspace-startup"]?.source, directory + "/workspace.json"); assert.equal(state.layout.views["workspace-startup"]?.version, state.originalWorkspace.version); }
}
async function auditNormal(session, dir) {
  assert.equal(session.report.status, "passed"); assert.equal(session.report.shutdown.forced, false); assert.equal(session.report.shutdown.deadlineHit, false); assert.equal(session.report.shutdown.acknowledged, true); assert.equal(session.report.shutdown.exited, true); assert.equal(session.report.errorLogAudit.includesFinalTeardown, true); assert.equal(session.report.errorLogAudit.records, 0); assert.equal(session.report.errorLogAudit.expected, 0);
  const last = new Map(); for (const state of session.report.windows.states) { assert.equal(state.isVisible, false); assert.equal(state.isFocused, false); assert.equal(state.events.show, 0); assert.equal(state.events.focus, 0); last.set(state.id, state); } for (const state of last.values()) assert.ok(state.closed === true || state.destroyed === true, "Every owned browser window must have a final closed/destroyed sample");
  const log = await readFile(join(dir, "session/host.log"), "utf8"), acks = [...log.matchAll(/^WEB_QUIT_ACK (.+)\r?$/gm)].map(match => match[1].trim()); assert.equal(acks.length, 1); const traces = [...log.matchAll(/^WEB_QUIT_TRACE (.+)\r?$/gm)].map(match => JSON.parse(match[1])); assert.ok(traces.length); for (const trace of traces) assert.equal(trace.nonce, acks[0]);
  return { normalUnforcedShutdown: true, finalTeardown: true, windows: last.size, errorRecords: 0, ackNonce: acks[0], log: join(dir, "session/host.log"), session: join(dir, "session/session.json") };
}

const server = await startWebServer({ port: 0, output: published });
try {
  for (const host of hosts) {
    const dir = join(out, host); await mkdir(dir); const fixture = join(dir, "fixture"); await mkdir(fixture);
    for (const [path, text] of seed) { const target = join(fixture, path); await mkdir(resolve(target, ".."), { recursive: true }); await writeFile(target, text); }
    const cache = makeCache(host), name = "Budget-" + randomUUID(), localId = "browser-vault:" + randomUUID(), profile = join(dir, "profile");
    const state = report.hosts[host] = { status: "running", genuineOPFS: true, cacheOnly: host === "readonly", fixture, profile, name, localId, cached: cache, seed: seedManifest, checks: [], captures: [], processes: {} };
    const pass = async message => { state.checks.push(message); await save(); };
    let firstStorage, firstState;
    for (const phase of ["current", "restart"]) {
      const phaseDir = join(dir, phase); await mkdir(phaseDir);
      const session = await launchPerformanceSession({ root, host: "browser", executable: join(root, "node_modules/electron/dist/electron.exe"), vault: fixture, profile, dataDirectory: join(phaseDir, "data"), url: server.endpoint, output: join(phaseDir, "session") }), page = session.page;
      const phaseState = state.processes[phase] = { status: "running", checks: [], screenshots: [], profile, fixture, sourceFingerprint: source.sourceFingerprint };
      phaseState.externalRequests = [];
      page.onEvent(message => { if (message.method === "Network.requestWillBeSent") { const url = new URL(message.params.request.url); if (["http:", "https:"].includes(url.protocol) && url.origin !== new URL(server.endpoint).origin) phaseState.externalRequests.push({ url: url.href, method: message.params.request.method, type: message.params.type }); } });
      const evaluate = (fn, ...args) => page.evaluate("(" + fn.toString() + ")(" + args.map(q).join(",") + ")");
      const ready = () => page.evaluate("(async()=>{await app.settingsController.selected?.whenIdle?.();await app.configuration.whenIdle();await app.workspace.whenIdle();await app.core.whenIdle();await app.plugins.whenIdle();await app.appearance.whenIdle()})()");
      const settings = async () => { await page.evaluate('app.settingsController.open("files")'); await page.wait('Boolean(document.querySelector("[data-setting-key=configDir] input"))', "actual Override config folder row"); await ready(); };
      const closeSettings = async () => { await page.evaluate("app.settingsController.close()"); await ready(); };
      const fill = async text => { await page.click("[data-setting-key=configDir] input"); await page.press("a", "KeyA", 65, 2); if (text) await page.send("Input.insertText", { text }); else await page.press("Backspace", "Backspace", 8); };
      const capture = async (name, caption, selector = "[data-setting-key=configDir]") => {
        const geometry = await page.evaluate(`(async()=>{const row=document.querySelector(${q(selector)});if(!row)throw Error('Missing capture region');row.scrollIntoView({block:'center'});row.querySelector('input')?.blur();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const r=row.getBoundingClientRect();const controls=[...row.querySelectorAll('input,button,[role=status]')].filter(e=>e.checkVisibility()).map(e=>{const b=e.getBoundingClientRect();return{text:e.textContent??e.getAttribute('aria-label'),x:b.x,y:b.y,width:b.width,height:b.height,visible:b.width>0&&b.height>0&&b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight}});return{x:r.x,y:r.y,width:r.width,height:r.height,viewport:{width:innerWidth,height:innerHeight},controls}})()`);
        assert.ok(geometry.x >= 0 && geometry.y >= 0 && geometry.x + geometry.width <= geometry.viewport.width && geometry.y + geometry.height <= geometry.viewport.height, "Principal region fits the actual viewport"); assert.ok(geometry.controls.every(control => control.visible), "Principal controls/status must be unclipped");
        const path = join(phaseDir, name + ".png"), bytes = Buffer.from((await page.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false })).data, "base64"); await writeFile(path, bytes); const item = { name, path, sha256: sha(bytes), bytes: bytes.length, caption, geometry, reviewed: false }; state.captures.push(item); phaseState.screenshots.push(item); await save();
      };
      const switchTo = async (value, effective) => {
        await settings(); await fill(value); await page.wait('!document.querySelector("[data-setting-key=configDir] button").disabled', "enabled actual Relaunch button"); const previous = await evaluate(appState);
        await page.evaluate('(()=>{globalThis.__oldConfigurationRow={input:document.querySelector("[data-setting-key=configDir] input"),button:document.querySelector("[data-setting-key=configDir] button"),owner:app.settingsController.selected.owner}})()');
        await page.click("[data-setting-key=configDir] button"); await page.wait(`app.vault.configDir===${q(effective)}&&app.vault.configurationOwner!==${q(previous.configurationOwner)}&&!app.changingVault&&!__oldConfigurationRow.owner.configurationRestart&&!document.body.classList.contains('vault-changing')`, "acknowledged actual config relaunch", 90000); await ready();
        const current = await evaluate(appState); assert.equal(current.root, previous.root); assert.equal(current.configDir, effective); assert.notEqual(current.configurationOwner, previous.configurationOwner);
        await page.evaluate('__oldConfigurationRow.input.value=".retired-handler";__oldConfigurationRow.input.dispatchEvent(new Event("input",{bubbles:true}));__oldConfigurationRow.button.click()'); await ready(); assert.equal(await page.evaluate("app.vault.configDir"), effective); return current;
      };
      const reconnect = async () => { if (!await page.evaluate('document.querySelector("#vault-dialog")?.open===true')) await page.click("#open-vault"); await page.wait(`Boolean(document.querySelector('[data-recent-vault="${localId}"]'))`, "owned genuine OPFS recent handle"); await page.click(`[data-recent-vault="${localId}"]`); await page.wait(`app.vault.rootPath===${q(localId)}&&!app.changingVault&&!app.core.busy`, "actual OPFS reconnect without a picker"); await ready(); };
      const mountRemote = async () => { await page.evaluate(`app.githubVaults.open({url:${q(cache.repository)},cached:true})`); await page.wait(`app.vault.rootPath===${q(cache.id)}&&app.vault.readOnly&&!app.changingVault`, "actual cache-only Blazor mount"); await ready(); };
      const storage = () => host === "opfs" ? evaluate(opfsInventory, name) : evaluate(cacheInventory);
      try {
        await page.send("Network.enable"); await page.send("Network.setBlockedURLs", { urls: ["https://*"] });
        await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "(" + installBoundary.toString() + ")()" }); await evaluate(installBoundary);
        if (phase === "current") {
          phaseState.preparation = await evaluate(prepareBrowserFixture, name, seed, seedManifest); await page.wait("__budgetMount.ready||__budgetMount.error", "owned genuine OPFS seeding"); assert.equal(await page.evaluate("__budgetMount.error"), null); assert.equal(await page.evaluate("__budgetMount.pickerCalls"), 0); await page.evaluate("__budgetMount.restorePicker()");
          phaseState.recent = await evaluate(seedRecent, name, localId); phaseState.cache = await evaluate(seedCache, cache.mounts, cache.blobs);
          await page.send("Page.reload");
          await session.until(async () => { try { return await page.evaluate('typeof app!=="undefined"&&app.workspace&&app.settingsController&&typeof slopsidianDiagnostics!=="undefined"&&!document.querySelector(".web-loading")'); } catch (error) { if (/Cannot find context|Execution context was destroyed|Inspected target navigated/.test(error.message)) return false; throw error; } }, "fresh shell reads stored OPFS recent handle");
        } else {
          await page.send("Page.reload");
          await session.until(async () => { try { return await page.evaluate('typeof app!=="undefined"&&app.workspace&&app.settingsController&&typeof slopsidianDiagnostics!=="undefined"&&!document.querySelector(".web-loading")'); } catch (error) { if (/Cannot find context|Execution context was destroyed|Inspected target navigated/.test(error.message)) return false; throw error; } }, "fresh restarted shell installs boundary before provider construction");
          phaseState.preparation = await evaluate(prepareBrowserFixture, name, [], seedManifest.filter(entry => !managed(entry.path)), true); await page.wait("__budgetMount.ready||__budgetMount.error", "owned OPFS restart handle"); assert.equal(await page.evaluate("__budgetMount.error"), null); assert.equal(await page.evaluate("__budgetMount.pickerCalls"), 0); await page.evaluate("__budgetMount.restorePicker()");
        }
        await page.evaluate(`globalThis.__configurationContext={name:${q(name)}}`);
        if (host === "opfs") await reconnect(); else await mountRemote();
        phaseState.initial = await evaluate(appState); assertBoundary(phaseState.initial.boundary);
        if (phase === "restart") {
          assertConfigured(phaseState.initial, ".alternate", "alternate", host === "readonly", { saved: true }); assert.notEqual(phaseState.initial.configurationOwner, firstState.configurationOwner); assert.equal(phaseState.initial.configuration.data.uriCallbacks, true); assert.deepEqual(phaseState.initial.configuration.data, firstState.configuration.data); assert.deepEqual(phaseState.initial.plugin.data, firstState.plugin.data); assert.deepEqual(phaseState.initial.appearance.data, firstState.appearance.data);
          phaseState.storage = await storage(); if (host === "opfs") { assertSeed(phaseState.storage); for (const file of firstStorage.files.filter(file => !file.path.endsWith("/vault-dotnet-workspace.json"))) assert.equal(phaseState.storage.files.find(current => current.path === file.path)?.sha256, file.sha256, "Fresh process stored bytes: " + file.path); } else assertBlobs(phaseState.storage, cache);
          await settings(); await capture("restarted-alternate-dark", "Synthetic local fresh-process " + host + ": the saved alternate config folder, complete preferences, plugin data and styles restored without reseeding or network."); await closeSettings();
          phaseState.checks.push("Fresh process reopened the prior per-vault alternate selection with a new owner and exact saved config/plugin/style bytes."); await pass(host + " fresh-process restart retained alternate selection, complete documents and verified immutable bytes without network or picker.");
        } else {
          assertConfigured(phaseState.initial, ".obsidian", "default", host === "readonly", { firstWorkspace: true }); phaseState.baselineStorage = await storage(); if (host === "opfs") assertSeed(phaseState.baselineStorage, false); else assertBlobs(phaseState.baselineStorage, cache);
          await settings(); await capture("default-config-light", "Synthetic local " + host + ", default light theme: Override config folder initially uses the default .obsidian folder; Relaunch is disabled until a valid different choice.");
          await fill("not-hidden"); assert.equal(await page.evaluate('document.querySelector("[data-setting-key=configDir] button").disabled'), true); assert.match(await page.evaluate('document.querySelector("[data-setting-key=configDir] [role=status]").textContent'), /starts with a dot|valid folder/i); await capture("invalid-config-folder", "Synthetic local " + host + ": invalid folder input is explained inline and cannot relaunch.");
          await fill(".alternate"); await closeSettings(); assert.equal((await evaluate(appState)).configurationOwner, phaseState.initial.configurationOwner); await pass(host + " valid staging and Cancel/close do not persist a folder selection; invalid names disable Relaunch inline.");
          if (host === "opfs") {
            await page.evaluate('(async()=>{await app.openFile("Peer.md");await app.markdownAutosave.suspend();const leaf=app.workspace.activeLeaf,cm=leaf.view.editor.cm;cm.dispatch({changes:{from:cm.state.doc.length,insert:"\\nCONTROLLED UNSAVED CONFIG GUARD Ω"}});globalThis.__configurationPeer={leaf,view:leaf.view,editor:leaf.view.editor,session:leaf.view.session,cm,doc:cm.state.doc,selection:cm.state.selection,text:leaf.view.editor.getValue(),undo:app.plugins.modules["@codemirror/commands"].undoDepth(cm.state)}})()');
            await page.wait("app.workspace.hasUnsavedChanges", "controlled actual editor draft"); await settings(); await fill(".occupied"); await page.click("[data-setting-key=configDir] button"); await page.wait('document.querySelector("[data-setting-key=configDir] [role=status]")?.textContent.includes("file")', "actual file-target refusal");
            assert.equal(await page.evaluate('(()=>{const s=__configurationPeer;return app.vault.configDir===".obsidian"&&s.leaf.view===s.view&&s.view.editor===s.editor&&s.view.session===s.session&&s.editor.cm===s.cm&&s.cm.state.doc===s.doc&&s.cm.state.selection===s.selection&&s.editor.getValue()===s.text&&app.plugins.modules["@codemirror/commands"].undoDepth(s.cm.state)===s.undo&&s.session.dirty})()'), true); await capture("file-target-retains-dirty-peer", "Synthetic local genuine OPFS: an existing file cannot be used as a config folder; the unrelated controlled dirty editor, selection and Undo remain exact.");
            await closeSettings(); await page.evaluate('(()=>{if(!app.plugins.modules["@codemirror/commands"].undo(__configurationPeer.cm))throw Error("Controlled Undo missing");if(app.workspace.hasUnsavedChanges)throw Error("Controlled draft did not return to exact saved text")})()'); await pass("Actual file-target preparation refuses before leave/save and preserves the dirty peer's exact editor/document/selection/Undo identity.");
          }
          phaseState.alternate = await switchTo(".alternate", ".alternate"); assertConfigured(phaseState.alternate, ".alternate", "alternate", host === "readonly", { firstWorkspace: true }); await settings(); await capture("alternate-config-dark", "Synthetic local " + host + ", default dark palette: actual Relaunch selected the existing .alternate folder and its config, plugin, workspace and styles.");
          await page.evaluate('app.settingsController.open("plugin:config-probe")'); await page.wait(`Boolean(document.querySelector(${q('[data-config-probe-dir=".alternate"]')}))`, "actual synthetic SDK plugin settings"); await capture("alternate-plugin-consumer", "Synthetic local SDK plugin settings on " + host + ": the real plugin instance reports its .alternate directory and stored data; theme/snippet custom properties are checked separately.", "[data-config-probe-dir]"); await closeSettings();
          await page.evaluate('(async()=>{const p=app.plugins.plugins["config-probe"],data=await p.loadData();await p.saveData({...data,marker:"alternate-saved"});p.initialData=await p.loadData()})()'); await settings(); await page.click("[data-setting-key=uriCallbacks] button"); await ready(); assert.equal((await evaluate(appState)).configuration.data.uriCallbacks, true); await closeSettings();
          await settings(); await page.send("Emulation.setDeviceMetricsOverride", { width: 780, height: 760, deviceScaleFactor: 1, mobile: false }); await capture("alternate-config-narrow-dark", "Synthetic local " + host + ", narrow dark viewport: the complete config-folder row and Relaunch control remain readable and within the viewport."); await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false }); await closeSettings();
          await pass(host + " existing-folder Relaunch replaces all actual config/core/plugin/workspace/theme/snippet consumers, keeps opaque fields and retires detached Settings handlers.");
          if (host === "opfs") {
            phaseState.fresh = await switchTo(".fresh-config", ".fresh-config"); assert.deepEqual(phaseState.fresh.configuration.data, {}); assert.equal(phaseState.fresh.plugin, null); assert.equal(phaseState.fresh.theme, ""); assert.equal(phaseState.fresh.snippet, ""); const inventory = await evaluate(opfsInventory, name); assert.equal(inventory.files.some(file => file.path.startsWith(".fresh-config/") && file.path !== ".fresh-config/vault-dotnet-workspace.json"), false); assertSeed(inventory); await settings(); await capture("new-config-folder-light", "Synthetic local genuine OPFS: a new config folder starts with defaults and no copied app/plugin/theme files; existing config folders remain exact."); await closeSettings(); await pass("A new genuine OPFS folder starts with defaults and does not copy or delete existing configuration/plugin/theme files.");
          } else {
            await settings(); await fill(".unavailable-config"); await page.click("[data-setting-key=configDir] button"); await page.wait('Boolean(document.querySelector("[data-setting-key=configDir] [role=status]")?.textContent.match(/cached inventory|cache-only|unavailable/i))', "explicit cache-only unavailable folder"); assert.equal((await evaluate(appState)).configDir, ".alternate"); await capture("uncached-config-unavailable", "Synthetic local cache-only host: an alternate folder with no bound cached inventory is unavailable, with no network/default-folder fallback."); await closeSettings(); await pass("A cache-only unavailable/new folder is refused explicitly and retains the actual alternate configuration without fetching.");
          }
          phaseState.reset = await switchTo("", ".obsidian"); assertConfigured(phaseState.reset, ".obsidian", "default", host === "readonly"); assert.equal(phaseState.reset.configuration.data.uriCallbacks, false); phaseState.returned = await switchTo(".alternate", ".alternate"); assertConfigured(phaseState.returned, ".alternate", "alternate", host === "readonly", { saved: true }); assert.equal(phaseState.returned.configuration.data.uriCallbacks, true);
          await pass(host + " empty reset reopens untouched default configuration, while returning to the alternate retains its independently saved complete preferences/plugin data.");
          const beforeFailure = await evaluate(appState), target = host === "opfs" ? ".failure-config" : ".obsidian";
          phaseState.failurePort = await evaluate(installAbort, beforeFailure.root, target, host === "readonly"); await settings(); await fill(target); await page.click("[data-setting-key=configDir] button");
          await page.wait('Boolean(document.querySelector("[data-setting-key=configDir] [role=status]")?.textContent.match(/interrupted|could not be saved|configuration selection/i))&&!app.changingVault', "owned real IndexedDB abort and reconciled active selection", 90000); phaseState.failureCalls = await page.evaluate("__configurationAbort.calls"); assert.equal(phaseState.failureCalls, 1); await page.evaluate("__configurationAbort.restore();delete globalThis.__configurationAbort");
          phaseState.afterFailure = await evaluate(appState); assert.equal(phaseState.afterFailure.configurationOwner, beforeFailure.configurationOwner); assert.deepEqual(phaseState.afterFailure.configuration.data, beforeFailure.configuration.data); assert.deepEqual(phaseState.afterFailure.plugin.data, beforeFailure.plugin.data); assert.equal(phaseState.afterFailure.configDir, ".alternate"); await capture("storage-abort-retains-selection", "Synthetic local " + host + ": an owned IndexedDB transaction abort refuses the selection, reconciles the prior usable config and reports the failure inline. No transport retry or folder copy occurs."); await closeSettings();
          await pass(host + " actual IndexedDB transaction abort retains/reconciles the previous owned selection and complete preferences/plugin data without a second commit.");
          if (host === "opfs") { await mountRemote(); const remote = await evaluate(appState); assertConfigured(remote, ".obsidian", "default", true, { firstWorkspace: true }); await reconnect(); }
          else { await reconnect(); const local = await evaluate(appState); assertConfigured(local, ".obsidian", "default", false, { firstWorkspace: true }); await mountRemote(); }
          phaseState.afterProvider = await evaluate(appState); assertConfigured(phaseState.afterProvider, ".alternate", "alternate", host === "readonly", { saved: true }); await pass(host + " switches to the other actual provider and back without crossing vault/config namespaces or losing the per-vault selection.");
          const priorOwner = phaseState.afterProvider.configurationOwner, priorDir = phaseState.afterProvider.configDir; await page.evaluate("app.metadataCache.refresh()"); phaseState.ordinaryInventory = await evaluate(appState); assert.equal(phaseState.ordinaryInventory.configurationOwner, priorOwner); assert.equal(phaseState.ordinaryInventory.configDir, priorDir);
          firstState = phaseState.final = phaseState.ordinaryInventory; firstStorage = phaseState.storage = await storage(); if (host === "opfs") assertSeed(firstStorage); else assertBlobs(firstStorage, cache); await settings(); await capture("final-alternate-dark", "Synthetic local " + host + ": the alternate selection remains after reset, storage failure, provider switch and ordinary metadata refresh; restart follows in a fresh hidden process."); await closeSettings();
          await pass(host + " ordinary inventory preserves the owner and selected directory; all immutable seed documents/cached blobs remain exact.");
        }
        phaseState.final = await evaluate(appState); assertBoundary(phaseState.final.boundary); assert.equal(phaseState.final.dirty, false); assert.deepEqual(phaseState.externalRequests, []);
        await session.close(); phaseState.session = session.report; phaseState.teardown = await auditNormal(session, phaseDir); phaseState.status = "passed"; await save();
      } catch (error) { phaseState.status = "failed"; phaseState.error = error.stack; try { if (session.report.status === "running") await session.abort(error); } catch (cleanup) { phaseState.cleanupError = cleanup.stack; } finally { phaseState.session = session.report; await save(); } throw error; }
    }
    state.status = "passed"; await save();
  }
  assert.equal(sha(await readFile(hiddenHelper)), helperSha); assert.deepEqual(await coreVerificationInputs(root), source); report.status = "passed"; await save();
  process.stdout.write(q({ status: report.status, sourceFingerprint: report.sourceFingerprint, hosts: Object.fromEntries(Object.entries(report.hosts).map(([name, value]) => [name, { checks: value.checks.length, captures: value.captures.length, processes: Object.fromEntries(Object.entries(value.processes).map(([phase, result]) => [phase, { status: result.status, windows: result.teardown.windows, errorRecords: result.teardown.errorRecords, normalUnforcedShutdown: result.teardown.normalUnforcedShutdown }])) }])) }) + "\n");
} catch (error) { report.status = "failed"; report.error = error.stack; await save(); throw error; }
finally { await server.close(); }
