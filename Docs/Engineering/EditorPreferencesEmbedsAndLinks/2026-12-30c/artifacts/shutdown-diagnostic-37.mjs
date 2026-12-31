import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { dirname, join, relative, resolve, isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
import { beginKernelTrace } from "./kernel-exit-trace-v2.mjs";

const owned = import.meta.dirname, root = resolve(owned, "../../.."), q = JSON.stringify;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const args = Object.fromEntries(process.argv.slice(2).filter(value => /^--[^=]+=/.test(value)).map(value => { const at = value.indexOf("="); return [value.slice(2, at), value.slice(at + 1)]; }));
assert.ok(process.argv.includes("--root-authorized"), "Actual hosts require the parent's fresh runtime-ready authorization");
assert.ok(args.runtime && args.output, "Supply --runtime=<runtime-hosts.json> --output=<fresh owned directory> --host=native|opfs|readonly|all --root-authorized");
const output = resolve(args.output), difference = relative(owned, output);
assert.ok(difference && !difference.startsWith("..") && !isAbsolute(difference), "Output stays under this private ignored evidence directory");
const hosts = args.host === "all" || !args.host ? ["native", "opfs", "readonly"] : [args.host];
assert.ok(hosts.every(host => ["native", "opfs", "readonly"].includes(host)));
assert.deepEqual(hosts, ["native"], "This isolated instrumented collector observes only the native diagnostic cohort");
const runtime = JSON.parse(await readFile(resolve(args.runtime), "utf8")); assert.equal(runtime.runtimeReady, true);
const source = JSON.parse(await readFile(runtime.sourceManifest, "utf8"));
const portable = JSON.parse(await readFile(join(owned, "diagnostic-portable-2.json"), "utf8"));
assert.equal(source.sourceFingerprint, portable.sourceFingerprint);
runtime.native = join(portable.target, "Slopsidian.exe");
const { coreVerificationInputs } = await import(pathToFileURL(join(root, "tools/core-verification-inputs.mjs")));
assert.deepEqual(await coreVerificationInputs(root), source); assert.equal(runtime.fingerprint, source.sourceFingerprint); assert.equal(runtime.sourceInputs, source.sources.length);
assert.deepEqual(await coreVerificationInputs(resolve(owned, "..")), source);
for (const catalog of [join(dirname(runtime.native), "resources/app/src/RonSijm.Slopsidian/wwwroot/core-verification.json"), join(runtime.web, "wwwroot/core-verification.json")]) assert.equal(JSON.parse(await readFile(catalog, "utf8")).sourceFingerprint, source.sourceFingerprint);
const helper = join(root, ".runtime/roadmap-next-2026-12-30/hidden-session.mjs"), helperSha = sha(await readFile(helper));
const { launchPerformanceSession } = await import(pathToFileURL(helper));
async function launchDiagnosticSession(options) {
  const nonce = randomUUID(), old = process.env.SLOPSIDIAN_SHUTDOWN_TRACE_NONCE;
  process.env.SLOPSIDIAN_SHUTDOWN_TRACE_NONCE = nonce;
  try { const session = await launchPerformanceSession(options); session.shutdownNonce = nonce; return session; }
  finally { if (old === undefined) delete process.env.SLOPSIDIAN_SHUTDOWN_TRACE_NONCE; else process.env.SLOPSIDIAN_SHUTDOWN_TRACE_NONCE = old; }
}
const { startWebServer } = await import(pathToFileURL(join(root, "tools/serve-web.mjs")));
const { prepareBrowserFixture } = await import(pathToFileURL(join(root, "tools/performance/browser-fixture.mjs")));
await mkdir(output); await copyFile(import.meta.filename, join(output, "executed-shutdown-runtime-diagnostic.mjs"));
const raw = "\ufeff\ufeff# Adapter raw Ω\r\nUnicode 😀 and embedded \ufeff marker.\r\n", plain = "# Exact caller text Ω\r\nBOM removal is explicit.\r\n";
const json = value => "\ufeff" + q(value, null, 2) + "\r\n";
const workspace = { main: { id: "raw-root", type: "split", direction: "vertical", children: [{ id: "raw-tabs", type: "tabs", children: [{ id: "raw-leaf", type: "leaf", state: { type: "markdown", state: { file: "Home.md", mode: "source" } } }] }] }, active: "raw-leaf" };
const seed = [["Home.md", "# Synthetic adapter validation\r\nAll content belongs to this local fixture.\r\n"], ["Raw.md", raw], ["VaultLogical.md", "\ufeff# Logical original\r\n"]];
for (const configDir of [".obsidian", ".alternate"]) seed.push(
  [configDir + "/app.json", json({ settingsPopoutWindow: false, markdownAutosave: false, livePreview: false, marker: configDir, future: { keep: [null, "Ω", { exact: "Cafe\u0301" }] } })],
  [configDir + "/core-plugins.json", json(["file-explorer"])], [configDir + "/appearance.json", json({ theme: "obsidian" })],
  [configDir + "/workspace.json", json(workspace)], [configDir + "/adapter-raw/Hidden.txt", raw],
);
const seedManifest = seed.map(([path, text]) => ({ path, bytes: Buffer.byteLength(text), sha256: sha(text) }));
const mutable = new Set(["Raw.md", "VaultLogical.md", ".alternate/app.json", ".alternate/adapter-raw/Hidden.txt"]);
const report = { status: "running", sourceFingerprint: source.sourceFingerprint, sourceInputs: source.sources.length, runtime: resolve(args.runtime), driverSha256: sha(await readFile(import.meta.filename)), helper: { path: helper, sha256: helperSha }, fixture: "Synthetic local native/genuine OPFS/verified cached Git blobs; original1.12.7 static component evidence is separate. No original full-app or deployment claim.", seed: seedManifest, hosts: {} };
const save = () => writeFile(join(output, "report.json"), q(report, null, 2) + "\n"); await save();

function boundary() {
  if (globalThis.__adapterBoundary) return;
  const state = globalThis.__adapterBoundary = { externalFetches: [], pickerCalls: 0, clipboardCalls: [], externalOpens: [], internalSettingsPopupRefusals: [] }, fetcher = globalThis.fetch;
  globalThis.fetch = function(input, options) { const url = new URL(typeof input === "string" ? input : input.url ?? String(input), location.href); if (["http:", "https:"].includes(url.protocol) && url.origin !== location.origin) { state.externalFetches.push(url.href); throw Error("No external fetch in the owned adapter fixture"); } return fetcher.call(this, input, options); };
  Object.defineProperty(window, "showDirectoryPicker", { configurable: true, writable: true, value: () => { state.pickerCalls++; throw Error("No OS picker in the owned fixture"); } });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: Object.fromEntries(["read", "readText", "write", "writeText"].map(name => [name, () => { state.clipboardCalls.push(name); throw Error("No OS clipboard in the owned fixture"); }])) });
  window.open = (url, name) => { if (url === "about:blank" && name === "slopsidian-settings") { state.internalSettingsPopupRefusals.push({ url, name }); return null; } state.externalOpens.push(String(url)); throw Error("No external window in the owned fixture"); };
}
async function seedRecent(name, id) {
  const handle = await (await navigator.storage.getDirectory()).getDirectoryHandle(name); if (!(handle instanceof FileSystemDirectoryHandle)) throw Error("A genuine OPFS directory is required");
  const request = indexedDB.open("vault-dotnet:" + new URL(document.baseURI).pathname, 1); request.onupgradeneeded = () => request.result.createObjectStore("vaults", { keyPath: "id" });
  const db = await new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });
  try { await new Promise((ok, no) => { const tx = db.transaction("vaults", "readwrite"); tx.objectStore("vaults").put({ id, name: "Synthetic adapter OPFS", handle, configDir: ".obsidian", openedAt: Date.now() }); tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error); }); } finally { db.close(); }
  return { genuineOPFS: true, id };
}
function cacheFixture(label) {
  const repository = "Synthetic/Adapter-" + label, id = "github-vault:" + encodeURIComponent(q([repository.toLowerCase(), "main", ""])), commit = "1".repeat(40);
  const files = seed.map(([path, text]) => { const bytes = Buffer.from(text); return { path, repositoryPath: path, sha: createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex"), size: bytes.length }; });
  const mounts = [".obsidian", ".alternate"].map(configDir => ({ id, repository, ref: "main", folder: "", commit, configDir, savedAt: Date.now(), files: files.filter(file => !file.path.startsWith(".")), configurationFiles: files.filter(file => file.path.startsWith(configDir + "/")) }));
  const blobs = files.map(file => ({ key: "blob:" + file.sha, base64: Buffer.from(seed.find(([path]) => path === file.path)[1]).toString("base64"), bytes: file.size, sha256: sha(seed.find(([path]) => path === file.path)[1]) }));
  return { repository, id, mounts, blobs: [...new Map(blobs.map(blob => [blob.key, blob])).values()] };
}
async function seedCache(cache) {
  const request = indexedDB.open("slopsidian-github-vault-v1", 1); request.onupgradeneeded = () => request.result.createObjectStore("entries", { keyPath: "key" });
  const db = await new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });
  try { await new Promise((ok, no) => { const tx = db.transaction("entries", "readwrite"), store = tx.objectStore("entries"); for (const blob of cache.blobs) store.put({ key: blob.key, value: Uint8Array.from(atob(blob.base64), char => char.charCodeAt(0)).buffer }); for (const mount of cache.mounts) store.put({ key: "configuration-mount:" + mount.id + ":" + encodeURIComponent(mount.configDir), value: mount }); store.put({ key: "mount:" + cache.id, value: cache.mounts[0] }); tx.oncomplete = ok; tx.onabort = tx.onerror = () => no(tx.error); }); } finally { db.close(); }
  return { inventories: cache.mounts.length, blobs: cache.blobs.length };
}
async function opfsInventory(name) {
  const root = await (await navigator.storage.getDirectory()).getDirectoryHandle(name), files = [];
  const walk = async (directory, prefix) => { for await (const [name, handle] of directory.entries()) { const path = prefix + name; if (handle.kind === "directory") await walk(handle, path + "/"); else { const buffer = await (await handle.getFile()).arrayBuffer(); files.push({ path, bytes: buffer.byteLength, sha256: [...new Uint8Array(await crypto.subtle.digest("SHA-256", buffer))].map(byte => byte.toString(16).padStart(2, "0")).join("") }); } } };
  await walk(root, ""); return { genuineOPFS: root instanceof FileSystemDirectoryHandle, files: files.sort((a, b) => a.path.localeCompare(b.path)) };
}
async function cacheInventory() {
  const request = indexedDB.open("slopsidian-github-vault-v1", 1), db = await new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });
  try { const rows = await new Promise((ok, no) => { const request = db.transaction("entries").objectStore("entries").getAll(); request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); }); const blobs = []; for (const row of rows.filter(row => row.key.startsWith("blob:"))) blobs.push({ key: row.key, bytes: row.value.byteLength, sha256: [...new Uint8Array(await crypto.subtle.digest("SHA-256", row.value))].map(byte => byte.toString(16).padStart(2, "0")).join("") }); return { blobs: blobs.sort((a, b) => a.key.localeCompare(b.key)) }; } finally { db.close(); }
}
async function probe({ raw, plain, phase, expected }) {
  const check = (condition, label) => { if (!condition) throw Error(label); }, adapter = app.vault.adapter, encoder = new TextEncoder(), checks = [], paths = ["Raw.md", ".alternate/adapter-raw/Hidden.txt"];
  const exact = async (path, text) => { check(await adapter.read(path) === text, "Exact raw text: " + path); const actual = new Uint8Array(await adapter.readBinary(path)), bytes = encoder.encode(text); check(actual.length === bytes.length && actual.every((byte, index) => byte === bytes[index]), "Exact raw bytes: " + path); };
  check(app.vault.configDir === ".alternate", "Selected physical configuration namespace");
  const result = { root: app.vault.rootPath, configurationOwner: app.vault.configurationOwner, configDir: app.vault.configDir, readOnly: app.vault.readOnly, phase, checks, expected: expected ?? {} };
  if (phase === "restart") {
    for (const [path, text] of Object.entries(expected)) await exact(path, text);
    checks.push("A fresh process reads every acknowledged raw file byte exactly without reseeding.");
  } else {
    for (const path of paths) await exact(path, raw);
    check(await app.vault.read(app.vault.getFileByPath("Raw.md")) === raw.slice(1), "Ordinary Vault logical read remains unchanged");
    check(app.vault.getAbstractFileByPath(paths[1]) === null, "Hidden adapter reads do not manufacture TFiles");
    checks.push("Actual public adapter text/binary reads retain both leading markers and embedded Unicode while ordinary Vault stays logical.");
    if (app.vault.readOnly) {
      let called = false;
      for (const action of [() => adapter.write(paths[1], "blocked"), () => adapter.append(paths[1], "blocked"), () => adapter.writeBinary(paths[1], new ArrayBuffer(0)), () => adapter.process(paths[1], () => { called = true; return "blocked"; })]) {
        let error; try { await action(); } catch (caught) { error = caught; } check(error?.name === "ReadOnlyVaultError" && error.code === "VAULT_READ_ONLY", "Readonly public mutation refuses explicitly");
      }
      check(called === false, "Readonly process callback is never invoked");
      for (const path of paths) { await exact(path, raw); result.expected[path] = raw; }
      checks.push("Actual cache-only public writes/append/process/binary writes refuse before callbacks and retain exact original bytes.");
    } else {
      for (const path of paths) {
        let observed; const processed = raw.replace("Adapter raw", "Adapter processed");
        check(await adapter.process(path, text => { observed = text; return text.replace("Adapter raw", "Adapter processed"); }) === processed && observed === raw, "Process receives the entire raw string"); await exact(path, processed);
        await adapter.write(path, "\ufeff\ufeff" + plain); await exact(path, "\ufeff\ufeff" + plain);
        await adapter.write(path, plain); await exact(path, plain);
        const addition = "\ufeffAppended Ω\r\n";
        await Promise.all([adapter.append(path, addition), adapter.process(path, text => text + "Processed FIFO\r\n"), adapter.appendBinary(path, encoder.encode("\ufeff").buffer)]);
        await exact(path, plain + addition + "Processed FIFO\r\n\ufeff");
        const final = plain + "Completed raw adapter operations without changing the note through its editor.\r\n"; await adapter.write(path, final); await exact(path, final); result.expected[path] = final;
      }
      checks.push("Actual public process sees raw BOMs; exact writes add/remove them, and text/process/binary append share byte-exact FIFO.");
      const logicalPath = "VaultLogical.md", logical = "# Logical edit preserves its existing marker\r\n";
      await app.vault.modify(app.vault.getFileByPath(logicalPath), logical); await exact(logicalPath, "\ufeff" + logical); check(await app.vault.read(app.vault.getFileByPath(logicalPath)) === logical, "Ordinary Vault writes retain their prior BOM convention"); result.expected[logicalPath] = "\ufeff" + logical;
      const config = await app.configuration.read("app"), data = { ...config.data, adapterRaw: "acknowledged", opaqueAdapter: { keep: [null, "Ω", "Cafe\u0301"] } }, text = JSON.stringify(data) + "\r\n", path = ".alternate/app.json";
      await adapter.write(path, text); await exact(path, text); check(JSON.stringify((await app.configuration.read("app")).data) === JSON.stringify(data), "Configuration consumer adopts the complete raw adapter acknowledgement"); result.expected[path] = text;
      checks.push("Ordinary Vault writes remain logical/BOM-preserving; complete opaque configuration adopts the exact public adapter bytes.");
    }
  }
  if (app.vault.readOnly) {
    let refused; try { await adapter.read(".obsidian/adapter-raw/Hidden.txt"); } catch (error) { refused = error; }
    check(refused?.status === 404, "Cache-only selected inventory never falls back to default config bytes");
  } else await exact(".obsidian/adapter-raw/Hidden.txt", raw);
  await app.openFile("Raw.md"); await app.workspace.whenIdle(); await app.configuration.whenIdle(); await app.plugins.whenIdle();
  check(!app.workspace.hasUnsavedChanges, "The owned app has no dirty document at teardown");
  result.ordinaryLogicalText = await app.vault.read(app.vault.getFileByPath("Raw.md")); result.hiddenHasTFile = !!app.vault.getFileByPath(paths[1]); result.boundary = globalThis.__adapterBoundary;
  return result;
}
async function normal(session, sessionOutput) {
  const value = session.report; assert.equal(value.status, "passed"); assert.equal(value.shutdown.forced, false); assert.equal(value.shutdown.exited, true); assert.equal(value.errorLogAudit.includesFinalTeardown, true); assert.equal(value.errorLogAudit.records, 0); assert.equal(value.errorLogAudit.expected, 0);
  const last = new Map(); for (const state of value.windows.states) { assert.equal(state.isVisible, false); assert.equal(state.isFocused, false); assert.equal(state.events.show, 0); assert.equal(state.events.focus, 0); last.set(state.id, state); } for (const state of last.values()) assert.ok(state.closed === true || state.destroyed === true);
  if (value.host === "browser") { assert.equal(value.shutdown.acknowledged, true); assert.equal(value.shutdown.deadlineHit, false); const log = await readFile(join(sessionOutput, "host.log"), "utf8"), acks = [...log.matchAll(/^WEB_QUIT_ACK (.+)\r?$/gm)].map(match => match[1].trim()); assert.equal(acks.length, 1); const traces = [...log.matchAll(/^WEB_QUIT_TRACE (.+)\r?$/gm)].map(match => JSON.parse(match[1])); assert.ok(traces.length); for (const trace of traces) assert.equal(trace.nonce, acks[0]); }
  return { windows: last.size, finalTeardown: true, normalUnforcedShutdown: true, errorRecords: 0 };
}
let server;
try {
  if (hosts.some(host => host !== "native")) server = await startWebServer({ port: 0, output: runtime.web });
  for (const host of hosts) {
    const directory = join(output, host), fixture = join(directory, "fixture"), profile = join(directory, "profile"), dataDirectory = join(directory, "owned-data"), name = "Budget-" + randomUUID(), localId = "browser-vault:" + randomUUID(), cache = cacheFixture(randomUUID());
    await mkdir(fixture, { recursive: true }); for (const [path, text] of seed) { const file = join(fixture, path); await mkdir(dirname(file), { recursive: true }); await writeFile(file, text); }
    const state = report.hosts[host] = { diagnosticOnly: true, instrumentation: portable.instrumentation, status: "running", fixture, profile, name, localId, cache: host === "readonly" ? cache : null, processes: {}, captures: [] }; let expected, firstOwner;
    for (const phase of ["current", "restart"]) {
      const phaseOutput = join(directory, phase); await mkdir(phaseOutput);
      const sessionOutput = join(phaseOutput, "session"), session = await launchDiagnosticSession({ root, host: host === "native" ? "native" : "browser", executable: host === "native" ? runtime.native : join(root, "node_modules/electron/dist/electron.exe"), vault: fixture, profile, dataDirectory, url: server?.endpoint, output: sessionOutput }), page = session.page;
      const phaseState = state.processes[phase] = { status: "running", sourceFingerprint: source.sourceFingerprint, externalRequests: [], shutdownNonce: session.shutdownNonce }; let trace;
      const evaluate = (fn, ...values) => page.evaluate("(" + fn.toString() + ")(" + values.map(q).join(",") + ")");
      const expectedRoot = host === "native" ? fixture : host === "opfs" ? localId : cache.id;
      const ready = async () => {
        await page.wait(`app.vault.rootPath===${q(expectedRoot)}&&app.workspace.isReadyForStartup&&!!app.workspace.activeLeaf?.view?.editor&&!app.changingVault&&!app.core.busy&&!app.metadataCache.pending&&!app.metadataCache.error&&!app.settingsController.closing&&!app.settingsController.committing&&!document.body.classList.contains("vault-changing")`, "selected root, restored editor/layout, idle core/metadata and Settings lifecycle readiness");
        await page.evaluate("(async()=>{await app.settingsController.selected?.whenIdle?.();await app.configuration.whenIdle();await app.workspace.whenIdle();await app.core.whenIdle();await app.plugins.whenIdle();await app.appearance.whenIdle()})()");
      };
      try {
        trace = await beginKernelTrace(session, phaseOutput, source.sourceFingerprint, session.shutdownNonce);
        phaseState.observerAttachedBeforeWorkflow = true;
        await page.send("Network.enable"); await page.send("Network.setBlockedURLs", { urls: ["https://*"] });
        const allowedOrigin = await page.evaluate("location.origin");
        page.onEvent(message => { if (message.method === "Network.requestWillBeSent") { const url = new URL(message.params.request.url); if (["http:", "https:"].includes(url.protocol) && url.origin !== allowedOrigin) phaseState.externalRequests.push({ url: url.href, method: message.params.request.method }); } });
        await page.send("Page.addScriptToEvaluateOnNewDocument", { source: "(" + boundary.toString() + ")()" }); await evaluate(boundary);
        if (host !== "native") {
          if (phase === "current") {
            phaseState.preparation = await evaluate(prepareBrowserFixture, name, seed, seedManifest); await page.wait("__budgetMount.ready||__budgetMount.error", "genuine OPFS fixture seeding"); assert.equal(await page.evaluate("__budgetMount.error"), null); await page.evaluate("__budgetMount.restorePicker()");
            assert.equal(await page.evaluate("__budgetMount.pickerCalls"), 0); await evaluate(seedRecent, name, localId); await evaluate(seedCache, cache);
          }
          await page.send("Page.reload");
          await session.until(async () => { try { return await page.evaluate('typeof app!=="undefined"&&app.workspace&&app.settingsController&&typeof slopsidianDiagnostics!=="undefined"&&!document.querySelector(".web-loading")'); } catch (error) { if (/Cannot find context|Execution context was destroyed|Inspected target navigated/.test(error.message)) return false; throw error; } }, "fresh provider shell");
          // Home.OnAfterRenderAsync shows the chooser only after LoadVaultAsync
          // finishes. The earlier JS shell can appear before that modal opens.
          await page.wait('document.querySelector("#vault-dialog")?.open===true&&document.querySelector("#vault-dialog")?.dataset.busy!=="true"&&!app.changingVault', "completed initial no-vault lifecycle and actual vault chooser");
          if (host === "opfs") {
            await page.wait(`(()=>{const d=document.querySelector('#vault-dialog'),b=document.querySelector('[data-recent-vault="${localId}"]');return d?.open===true&&d.dataset.busy!=='true'&&!!b&&!b.disabled&&b.checkVisibility()})()`, "enabled genuine OPFS Reconnect");
            await page.click(`[data-recent-vault="${localId}"]`); await page.wait(`app.vault.rootPath===${q(localId)}&&!app.changingVault&&document.querySelector('#vault-dialog')?.open===false`, "actual OPFS mount without a picker");
          } else {
            await page.evaluate(`app.githubVaults.open({url:${q(cache.repository)},cached:true})`); await page.wait(`app.vault.rootPath===${q(cache.id)}&&app.vault.readOnly&&!app.changingVault`, "actual verified cache-only mount");
          }
        }
        await ready();
        if (phase === "restart") {
          assert.equal(await page.evaluate("app.vault.configDir"), ".alternate");
          phaseState.discriminator = { scope: "Close immediately after restored root/layout/metadata/Settings are ready; no adapter probe, screenshot or animation-frame wait is inserted before close.", sourceChanged: false, note: "Diagnostic timing cohort only, not a second raw-adapter acceptance proof." };
          trace.closeRequested();
          try { await session.close(); }
          finally { phaseState.nativeExitTrace = await trace.finish({ sessionStatus: session.report.status, error: session.report.error ?? null }); }
          phaseState.session = session.report; phaseState.teardown = await normal(session, sessionOutput); phaseState.status = "passed"; await save();
          continue;
        }
        if (await page.evaluate("app.vault.configDir") !== ".alternate") {
          await page.evaluate('app.settingsController.open("files")'); await page.wait('Boolean(document.querySelector("[data-setting-key=configDir] input"))', "actual config-folder control");
          await page.click("[data-setting-key=configDir] input"); await page.press("a", "KeyA", 65, 2); await page.send("Input.insertText", { text: ".alternate" }); await page.wait('!document.querySelector("[data-setting-key=configDir] button").disabled', "enabled Relaunch");
          await page.evaluate("(()=>{globalThis.__adapterSettingsOwner=app.settingsController.selected.owner})()"); await page.click("[data-setting-key=configDir] button");
          await page.wait('app.vault.configDir===".alternate"&&!app.changingVault&&!__adapterSettingsOwner.configurationRestart&&!document.body.classList.contains("vault-changing")', "acknowledged selected config relaunch", 90000); await ready(); await page.evaluate("app.settingsController.close()");
        }
        await page.evaluate("app.markdownAutosave.suspend()");
        phaseState.probe = await evaluate(probe, { raw, plain, phase, expected }); expected = phaseState.probe.expected;
        const current = phaseState.probe;
        assert.deepEqual(current.boundary.externalFetches, []); assert.equal(current.boundary.pickerCalls, 0); assert.deepEqual(current.boundary.clipboardCalls, []); assert.deepEqual(current.boundary.externalOpens, []); assert.deepEqual(phaseState.externalRequests, []); assert.equal(current.hiddenHasTFile, false);
        if (phase === "restart") assert.notEqual(current.configurationOwner, firstOwner); else firstOwner = current.configurationOwner;
        if (host === "native") {
          phaseState.stored = [];
          for (const [path, text] of [...seed.filter(([path]) => !mutable.has(path)), ...Object.entries(expected)]) { const bytes = await readFile(join(fixture, path)); assert.equal(sha(bytes), sha(text), path); phaseState.stored.push({ path, bytes: bytes.length, sha256: sha(bytes) }); }
          const fileUrl = await page.evaluate('app.vault.adapter.getFilePath("Raw.md")'); assert.equal(fileUrl, pathToFileURL(join(fixture, "Raw.md")).href); phaseState.nativeFileUrl = fileUrl;
        } else if (host === "opfs") {
          phaseState.stored = await evaluate(opfsInventory, name); assert.equal(phaseState.stored.genuineOPFS, true);
          for (const [path, text] of [...seed.filter(([path]) => !mutable.has(path)), ...Object.entries(expected)]) { const file = phaseState.stored.files.find(file => file.path === path); assert.equal(file?.bytes, Buffer.byteLength(text), path); assert.equal(file.sha256, sha(text), path); }
        } else {
          phaseState.stored = await evaluate(cacheInventory); assert.deepEqual(phaseState.stored.blobs, cache.blobs.map(({ key, bytes, sha256 }) => ({ key, bytes, sha256 })).sort((a, b) => a.key.localeCompare(b.key)));
        }
        const geometry = await page.evaluate('(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const e=app.workspace.activeLeaf.view.editor.cm.dom,b=e.getBoundingClientRect();return{x:b.x,y:b.y,width:b.width,height:b.height,viewport:{width:innerWidth,height:innerHeight},text:e.innerText}})()');
        assert.ok(geometry.x >= 0 && geometry.y >= 0 && geometry.width > 100 && geometry.height > 100 && geometry.x + geometry.width <= geometry.viewport.width && geometry.y + geometry.height <= geometry.viewport.height, "Actual Source editor capture is within the viewport");
        const imagePath = join(phaseOutput, "raw-adapter-source.png"), bytes = Buffer.from((await page.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false })).data, "base64"); await writeFile(imagePath, bytes);
        const capture = { path: imagePath, sha256: sha(bytes), bytes: bytes.length, geometry, reviewed: false, caption: "Synthetic local " + host + " " + phase + ": actual Source editor after public adapter raw-byte checks. Full BOM/byte, configuration and readonly results are in the bound probe/report; image alone does not establish backend parity or deployment." }; state.captures.push(capture); phaseState.capture = capture;
        trace.closeRequested();
        try { await session.close(); }
        finally { phaseState.nativeExitTrace = await trace.finish({ sessionStatus: session.report.status, error: session.report.error ?? null }); }
        phaseState.session = session.report; phaseState.teardown = await normal(session, sessionOutput); phaseState.status = "passed"; await save();
      } catch (error) {
        phaseState.status = "failed"; phaseState.error = error.stack;
        try { phaseState.failureDom = await page.evaluate('({url:location.href,root:app?.vault?.rootPath,changingVault:app?.changingVault,coreBusy:app?.core?.busy,layoutReady:app?.workspace?.isReadyForStartup,metadataPending:!!app?.metadataCache?.pending,metadataError:app?.metadataCache?.error,settingsClosing:!!app?.settingsController?.closing,settingsCommitting:!!app?.settingsController?.committing,dialogs:[...document.querySelectorAll("dialog[open]")].map(e=>({id:e.id,busy:e.dataset.busy,text:e.innerText.slice(0,600)})),header:(()=>{const e=document.querySelector("#open-vault"),r=e?.getBoundingClientRect();return e&&r?{disabled:e.disabled,top:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML?.slice(0,700)}:null})()})'); } catch (observation) { phaseState.failureDomError = String(observation); }
        try { if (session.report.status === "running") await session.abort(error); } catch (cleanup) { phaseState.cleanupError = cleanup.stack; }
        if (trace) { try { phaseState.nativeExitTrace = await trace.finish({ sessionStatus: session.report.status, error: session.report.error ?? null }); } catch (observation) { phaseState.observerFailure = observation.stack; } }
        phaseState.session = session.report; await save(); throw error;
      }
      assert.deepEqual(await coreVerificationInputs(root), source);
    }
    state.status = "passed"; await save();
  }
  assert.equal(sha(await readFile(helper)), helperSha); assert.deepEqual(await coreVerificationInputs(root), source); report.status = "passed"; await save();
  console.log(q({ status: report.status, sourceFingerprint: source.sourceFingerprint, sourceInputs: source.sources.length, hosts: Object.fromEntries(Object.entries(report.hosts).map(([host, state]) => [host, { phases: Object.keys(state.processes), checks: Object.values(state.processes).reduce((sum, phase) => sum + (phase.probe?.checks.length ?? 0), 0), captures: state.captures.length }])) }));
} catch (error) { report.status = "failed"; report.error = error.stack; await save(); throw error; }
finally { if (server) await server.close(); }
