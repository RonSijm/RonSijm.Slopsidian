// Published WASM and disposable cache-only GitHub acceptance. This runner never opens a native folder picker.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { startWebServer } from "./serve-web.mjs";
import { coreVerificationInputs } from "./core-verification-inputs.mjs";
import { mountCachedGitHub, assertCachedBlobsUnchanged } from "./cached-github-fixture.mjs";
import { createErrorLogAudit } from "./error-log-audit.mjs";
import { checkSettingsWorkflow } from "./settings-workflow-scenarios.mjs";
import { connectSettingsTarget } from "./settings-target.mjs";
import { checkBrowserNavigation } from "./navigation-browser-scenarios.mjs";
import { EDITOR_SYNTAX_SOURCE } from "./editor-syntax-scenarios.mjs";
import { CODE_CONTROLS_PATH, CODE_CONTROLS_SOURCE } from "./ribbon-code-scenarios.mjs";
import { checkReadOnlyDocumentControls, READONLY_DOCUMENT_CONTROLS_PATH, READONLY_DOCUMENT_CONTROLS_SOURCE } from "./document-controls-browser-scenarios.mjs";
import { checkReadOnlyBasesInline, READONLY_BASES_INLINE_PATH, READONLY_BASES_INLINE_SOURCE } from "./bases-inline-readonly-scenarios.mjs";

const { acknowledgedQuit, assertCleanExit, fixtureDrainScript, request: quitRequest, ack: quitAck } = createRequire(import.meta.url)("./web-smoke-quit.cjs");
const root = fileURLToPath(new URL("../", import.meta.url));
const arguments_ = process.argv.slice(2);
assert.ok(arguments_.every(value => value.startsWith("--output=") || value === "--navigation-controls"), "Usage: node tools/settings-web-smoke.mjs [--navigation-controls] [--output=<directory>] (background only)");
const outputArguments = arguments_.filter(value => value.startsWith("--output="));
assert.ok(outputArguments.length <= 1 && arguments_.filter(value => value === "--navigation-controls").length <= 1, "Supply each option at most once");
const navigationMode = arguments_.includes("--navigation-controls");
const output = resolve(root, outputArguments[0]?.slice("--output=".length) || ".runtime/evidence");
const published = join(root, ".runtime/web"), name = navigationMode ? "navigation-web-smoke" : "settings-web-smoke";
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
await mkdir(output, { recursive: true });
await mkdir(join(root, ".runtime"), { recursive: true });
const fixture = await mkdtemp(join(root, ".runtime/settings-web-fixture-"));
const shortHome = await mkdtemp(join(tmpdir(), "settings-web-"));
const profile = join(shortHome, "profile");
await mkdir(profile);
const report = {
  schemaVersion: 1, status: "running", scope: navigationMode ? "published-WASM cached-GitHub navigation and read-only document controls" : "published-WASM cached-GitHub Settings and local preferences", host: "browser", mode: "background",
  startedAt: new Date().toISOString(), checks: [], captures: [], fixtureDirectory: fixture, profile,
  rendererNodeIntegration: false, realExternalDirectoryPicker: false, physicalClipboardTested: false, osForegroundTested: false,
  limits: [
    "Real published WASM mounted from disposable IndexedDB through the cache-only GitHub adapter; notes and repository blobs remain read-only. This does not test external-folder access or a native picker.",
    "Trusted renderer input uses CDP focus emulation in hidden offscreen windows. No OS focus, physical clipboard, OS drag, microphone or system-dialog acceptance is claimed.",
    navigationMode ? "Navigation uses genuine read-only cached files and real source owners; no editable browser-folder, mutation, full search, or physical-focus coverage is inferred." : "The Settings workflow uses an in-memory Plugin/PluginSettingTab save-delivery probe. No community package, complete plugin or native close-approval IPC parity is claimed.",
    ...(navigationMode ? ["Document controls cover actual read-only published-WASM Source, Live Preview and Reading only. Writable browser-folder, replacements, property mutations and OS picker acceptance are outside this scope."] : []),
    ...(navigationMode ? ["Readonly inline Bases covers real cached Views/Results and Advanced export cancellation. Copy/CSV controls are inspected without publishing clipboard or download data; explicit disabled-handler probes are renderer event boundaries."] : []),
  ],
};
const errorAudit = createErrorLogAudit(output, name);
const exceptions = [], badResponses = [], failedLoads = [], javascriptDialogs = [], consoleErrors = [];
const connections = new Set();
let server, child, main, debugEndpoint, sourceBefore, artifactsBefore, seeded, processError;
let log = "", stdout = "", exitRecord = null, forceStopped = false;
let resolveExit, resolveClose, resolveAck;
const exited = new Promise(resolve_ => { resolveExit = resolve_; });
const processClosed = new Promise(resolve_ => { resolveClose = resolve_; });
const acknowledged = new Promise(resolve_ => { resolveAck = resolve_; });

async function until(predicate, label, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (processError) throw processError;
    if (exitRecord) throw Error("The owned browser exited while waiting for " + label);
    if (await predicate()) return;
    await delay(40);
  }
  throw Error("Timed out waiting for " + label);
}
async function treeIdentity(directory) {
  const files = [];
  async function walk(folder) {
    for (const entry of (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) await walk(path);
      else files.push({ path: relative(directory, path).replaceAll("\\", "/"), sha256: sha256(await readFile(path)) });
    }
  }
  await walk(directory);
  const core = JSON.parse(await readFile(join(directory, "wwwroot/core-verification.json"), "utf8"));
  const manifest = JSON.parse(await readFile(join(directory, "wwwroot/offline-manifest.json"), "utf8"));
  const publish = JSON.parse(await readFile(join(directory, "publish-info.json"), "utf8"));
  assert.equal(publish.offlineVersion, manifest.version, "Published site and offline manifest must identify the same build");
  const worker = await readFile(join(directory, "wwwroot/service-worker.js"));
  assert.equal(sha256(worker), manifest.serviceWorker.sha256, "Published worker bytes match the manifest");
  return { files: files.length, sha256: sha256(JSON.stringify(files)), embeddedSourceFingerprint: core.sourceFingerprint,
    offlineVersion: manifest.version, basePath: publish.basePath, manifestSha256: sha256(await readFile(join(directory, "wwwroot/offline-manifest.json"))) };
}
async function targets() {
  const response = await fetch(debugEndpoint + "/json/list", { signal: AbortSignal.timeout(5000) });
  assert.equal(response.ok, true, "Owned CDP target inventory is available"); return response.json();
}
async function connect(target, label, emulateFocus = true) {
  const socket = new WebSocket(target.webSocketDebuggerUrl), pending = new Map();
  let sequence = 0;
  const closed = new Promise(resolve_ => socket.addEventListener("close", resolve_, { once: true }));
  const rejectPending = error => { for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(error); } pending.clear(); };
  const command = (method, params = {}, timeout = 30000) => new Promise((resolve_, reject) => {
    assert.notEqual(method, "Page.bringToFront", "Background Settings validation must never activate a native window");
    if (socket.readyState !== WebSocket.OPEN) { reject(Error(label + " CDP is not open: " + method)); return; }
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(label + " CDP timed out: " + method)); }, timeout);
    pending.set(id, { resolve: resolve_, reject, timer });
    try { socket.send(JSON.stringify({ id, method, params })); }
    catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
  });
  socket.addEventListener("message", event => {
    let message;
    try { message = JSON.parse(event.data); errorAudit.onEvent(message); }
    catch (error) { processError ??= error; return; }
    const entry = pending.get(message.id);
    if (entry) { pending.delete(message.id); clearTimeout(entry.timer); message.error ? entry.reject(Error(JSON.stringify(message.error))) : entry.resolve(message.result); return; }
    if (message.method === "Runtime.exceptionThrown") exceptions.push({ label, details: message.params.exceptionDetails });
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") consoleErrors.push({ label, args: message.params.args, stackTrace: message.params.stackTrace });
    if (message.method === "Network.responseReceived" && message.params.response.status >= 400) badResponses.push({ label, url: message.params.response.url, status: message.params.response.status });
    if (message.method === "Network.loadingFailed") failedLoads.push({ label, ...message.params });
    if (message.method === "Page.javascriptDialogOpening") {
      javascriptDialogs.push({ label, ...message.params });
      void command("Page.handleJavaScriptDialog", { accept: false }).catch(error => { processError ??= error; });
    }
  });
  socket.addEventListener("close", () => rejectPending(Error(label + " CDP closed")));
  socket.addEventListener("error", () => rejectPending(Error(label + " CDP socket error")));
  await new Promise((resolve_, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(Error(label + " CDP open timed out")); }, 10000);
    socket.addEventListener("open", () => { clearTimeout(timer); resolve_(); }, { once: true });
    socket.addEventListener("error", () => { clearTimeout(timer); reject(Error(label + " CDP connection failed")); }, { once: true });
  });
  const evaluate = async expression => {
    const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, 60000);
    assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description ?? result.exceptionDetails?.text);
    return result.result.value;
  };
  const wait = (expression, label_ = expression, timeout) => until(() => evaluate("Boolean(" + expression + ")"), label_, timeout);
  const click = async selector => {
    const point = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled)throw Error("Missing or disabled original control");e.scrollIntoView({block:"center",inline:"center"});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,reachable:r.width>0&&r.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&e.contains(document.elementFromPoint(x,y))}})()`);
    assert.equal(point.reachable, true, "Original control is visible and unobscured: " + selector);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }) });
  };
  const press = async (key, code, keyCode, modifiers = 0) => {
    const text = !modifiers && (key === "Enter" ? "\r" : key === " " ? " " : "");
    for (const type of ["keyDown", "keyUp"]) await command("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers, ...(type === "keyDown" && text ? { text, unmodifiedText: text } : {}) });
  };
  const connection = { target, socket, command, evaluate, wait, click, press, closed, disconnect() { socket.close(); } };
  connections.add(connection);
  await command("Runtime.enable"); await command("Page.enable"); await command("Network.enable");
  if (emulateFocus) await command("Emulation.setFocusEmulationEnabled", { enabled: true });
  return connection;
}
async function capture(label, options = {}) {
  assert.match(label, /^[a-z0-9_-]+$/i);
  const result = await (options.command ?? main.command)("Page.captureScreenshot", { format: "png", fromSurface: true });
  const bytes = Buffer.from(result.data, "base64");
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "The hidden target produced a real PNG");
  const path = join(output, name + "-" + label + ".png"); await writeFile(path, bytes);
  report.captures.push({ label, path, bytes: bytes.length, sha256: sha256(bytes) });
}
async function stopOwned() {
  forceStopped = true;
  if (child && !exitRecord && child.pid) child.kill();
  if (child) await Promise.race([processClosed, delay(5000).then(() => { throw Error("Owned browser did not stop after termination"); })]);
}

try {
  sourceBefore = await coreVerificationInputs(root); artifactsBefore = await treeIdentity(published);
  report.sourceFingerprint = sourceBefore.sourceFingerprint; report.sources = sourceBefore.sources;
  report.identities = { sourceBefore: sourceBefore.sourceFingerprint, artifactsBefore };
  if (process.env.SMOKE_SOURCE_FINGERPRINT) assert.equal(sourceBefore.sourceFingerprint, process.env.SMOKE_SOURCE_FINGERPRINT);
  assert.equal(artifactsBefore.embeddedSourceFingerprint, sourceBefore.sourceFingerprint, "Rebuild published WASM from these exact current inputs before running Settings acceptance");
  server = await startWebServer({ port: 0, output: published }); report.endpoint = server.endpoint;
  const nonce = randomUUID(); report.quitNonce = nonce;
  child = spawn(join(root, "node_modules/electron/dist/electron.exe"), [join(root, "tools/web-smoke-host.cjs"), "--site=" + server.endpoint,
    "--profile=" + profile, "--fixture=" + fixture, "--quit-nonce=" + nonce, "--allow-settings-window",
    "--disable-features=CalculateNativeWinOcclusion", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  { cwd: root, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, SLOPSIDIAN_SMOKE_FOREGROUND: "0" } });
  report.hostPid = child.pid;
  child.once("error", error => { processError = error; });
  child.once("exit", (exitCode, signal) => { exitRecord = { exitCode, signal }; resolveExit(exitRecord); });
  child.once("close", (exitCode, signal) => { exitRecord ??= { exitCode, signal }; resolveClose(); });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", data => {
    const text = data.toString(); log += text;
    if (stream === child.stdout) { stdout += text; if (stdout.split(/\r?\n/).includes(quitAck(nonce))) resolveAck(true); }
    const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(log); if (match) debugEndpoint = "http://127.0.0.1:" + match[1];
  });
  await until(() => Boolean(debugEndpoint), "owned browser debugging endpoint");
  let target;
  await until(async () => { const pages = (await targets()).filter(page => page.type === "page" && page.url.startsWith(server.endpoint)); assert.ok(pages.length <= 1); target = pages[0]; return Boolean(target); }, "published WASM main target");
  main = await connect(target, "main"); report.mainTarget = { id: target.id, url: target.url };
  await main.wait('typeof app!=="undefined"&&Boolean(app.githubVaults)&&Boolean(app.settingsController)&&typeof slopsidianDiagnostics!=="undefined"&&!document.querySelector(".web-loading")', "real published WASM application boot", 120000);
  await main.wait('document.querySelector("#core-settings-stash")?.dataset.coreVerificationSource===' + JSON.stringify(sourceBefore.sourceFingerprint), "current compiled source identity");
  report.boot = await main.evaluate('({browser:document.body.classList.contains("is-browser"),node:typeof require,source:document.querySelector("#core-settings-stash")?.dataset.coreVerificationSource,wasm:performance.getEntriesByType("resource").map(entry=>entry.name).filter(url=>/\\/dotnet\\.native[^/]*\\.wasm(?:\\?|$)/.test(url))})');
  assert.equal(report.boot.browser, true); assert.equal(report.boot.node, "undefined"); assert.equal(report.boot.source, sourceBefore.sourceFingerprint);
  assert.ok(report.boot.wasm.length > 0, "The actual published dotnet.native WASM runtime was loaded");
  const inputs = [["Welcome.md", "# Welcome\n\nA vault on the real filesystem.\n"], ["CRLF.md", Buffer.concat([Buffer.from([239, 187, 191]), Buffer.from("# CRLF note\r\n\r\nKeep the original bytes.\r\n")])],
    ["Attachment.bin", Buffer.from([255, 0, 128, 9])], [".obsidian/app.json", navigationMode ? '{"settingsPopoutWindow":false}\n' : "{}\n"], [".obsidian/community-plugins.json", "[]\n"], [".obsidian/core-plugins.json", navigationMode ? '["file-explorer","switcher","command-palette","outline","word-count","canvas","bases","properties"]\n' : '["file-explorer","command-palette","outline","word-count"]\n'],
    ...(navigationMode ? [["Navigation 2.md", "# Two\n"], ["Navigation 10.md", "# Ten\n"], ["Łódź.md", "# Łódź\n"], ["Folder/Nested.md", "# Root\n\n## Café\n\n### Straße\n\n## Other\n"], ["Syntax.md", Buffer.from("\ufeff" + EDITOR_SYNTAX_SOURCE)], [CODE_CONTROLS_PATH, Buffer.from("\ufeff" + CODE_CONTROLS_SOURCE)], [READONLY_DOCUMENT_CONTROLS_PATH, Buffer.from("\ufeff" + READONLY_DOCUMENT_CONTROLS_SOURCE)]] : [])];
  if (navigationMode && !inputs.some(([path]) => /\.base$/i.test(path))) inputs.push([READONLY_BASES_INLINE_PATH, Buffer.from(READONLY_BASES_INLINE_SOURCE)]);
  seeded = await mountCachedGitHub(main.evaluate, navigationMode ? "navigation-controls" : "settings-workflow", inputs);
  report.fixture = { mount: seeded.mount, inputs: inputs.map(([path, value]) => { const bytes = Buffer.from(value); return { path, bytes: bytes.length, sha256: sha256(bytes), base64: bytes.toString("base64") }; }) };
  await main.wait('app.githubVaults.state()?.cached===true&&app.vault.readOnly&&!app.changingVault&&app.workspace.layoutReady', "idle cache-only GitHub mount", 60000);
  assert.equal(await main.evaluate("app.vault.rootPath"), seeded.mount.id);
  if (!navigationMode) {
    await main.evaluate('app.openFile("Welcome.md")');
    await main.wait('app.workspace.getActiveFile()?.path==="Welcome.md"&&!app.workspace.hasUnsavedChanges&&!app.core.busy', "original Welcome editor owner");
  }
  report.cachedMount = await main.evaluate('({cached:app.githubVaults.state().cached,counters:app.githubVaults.state().counters,root:app.vault.rootPath,readOnly:app.vault.readOnly})');
  assert.equal(report.cachedMount.counters.raw + report.cachedMount.counters.api, 0, "Cached fixture must not fall back to GitHub network reads");
  await assertCachedBlobsUnchanged(main.evaluate, seeded.blobs);
  if (navigationMode) {
    await checkBrowserNavigation({ report, evaluate: main.evaluate, command: main.command, click: main.click, press: main.press, wait: main.wait, capture });
    assert.equal(report.navigationConsistency.status, "passed");
    await checkReadOnlyDocumentControls({ report, evaluate: main.evaluate, command: main.command, click: main.click, press: main.press, wait: main.wait, capture });
    assert.equal(report.readOnlyDocumentControls.status, "passed");
    const [basePath, baseBytes] = inputs.find(([path]) => /\.base$/i.test(path));
    await checkReadOnlyBasesInline({ report, evaluate: main.evaluate, command: main.command, press: main.press, wait: main.wait, capture,
      fixture: { path: basePath, base64: Buffer.from(baseBytes).toString("base64") } });
    assert.equal(report.readOnlyBasesInline.status, "passed");
  } else {
    await checkSettingsWorkflow({ host: "browser", report, evaluate: main.evaluate, command: main.command, click: main.click, press: main.press, wait: main.wait, until, targets, capture,
    connectSettingsTarget: async () => {
      const remote = await connectSettingsTarget(debugEndpoint, { background: true });
      await connect(remote.target, "settings-monitor", false); return remote;
    }, pass(message) { report.checks.push(message); console.log("PASS " + message); } });
  assert.equal(report.settingsWorkflow.status, "passed"); assert.ok(report.checks.length > 0);
  }
  await assertCachedBlobsUnchanged(main.evaluate, seeded.blobs); report.fixture.cachedBlobsUnchanged = true;
  report.cachedMountAfter = await main.evaluate('({cached:app.githubVaults.state().cached,counters:app.githubVaults.state().counters,root:app.vault.rootPath,readOnly:app.vault.readOnly})');
  assert.equal(report.cachedMountAfter.counters.raw + report.cachedMountAfter.counters.api, 0);
  report.status = "passed";
} catch (error) {
  report.status = "failed"; report.error = error.stack ?? String(error); console.error(error);
  if (main?.socket.readyState === WebSocket.OPEN) { try { await capture("failure"); } catch (captureError) { report.captureError = String(captureError); } }
} finally {
  if (main?.socket.readyState === WebSocket.OPEN) {
    try { await errorAudit.flush(main.evaluate); } catch (error) { report.status = "failed"; report.error ??= error.stack; }
  }
  let quit;
  if (child && !processError && !exitRecord) {
    try {
      quit = await acknowledgedQuit({ drain: async () => {
        if (!main) return { drained: false, error: "No owned main renderer connection" };
        try { await main.evaluate("app.settingsController.close()"); await errorAudit.flush(main.evaluate); return await main.evaluate(fixtureDrainScript()); }
        catch (error) { return { drained: false, error: String(error) }; }
      }, sendRequest: () => main.command("Runtime.evaluate", { expression: "console.debug(" + JSON.stringify(quitRequest(report.quitNonce)) + ")" }), acked: acknowledged, exited, kill: stopOwned, deadlineMs: 10000 });
    } catch (error) { report.status = "failed"; report.error ??= error.stack; try { await stopOwned(); } catch (cleanupError) { report.cleanupError = String(cleanupError); } }
  } else if (child && !exitRecord) { try { await stopOwned(); } catch (error) { report.cleanupError = String(error); } }
  if (child) { try { await Promise.race([processClosed, delay(5000).then(() => { throw Error("Browser output did not close"); })]); } catch (error) { report.status = "failed"; report.error ??= error.stack; } }
  report.browserShutdown = { exitCode: exitRecord?.exitCode ?? null, signal: exitRecord?.signal ?? null, forced: forceStopped || Boolean(quit?.forced), quit: quit ?? null,
    rejected: /WEB_QUIT_REJECTED \S+/.exec(stdout)?.[0] ?? null };
  try { assertCleanExit(report.browserShutdown, name); assert.ok(quit?.committed && quit.acknowledged && quit.exited && !report.browserShutdown.rejected, "Owned browser must drain and acknowledge its nonce before clean exit"); }
  catch (error) { report.status = "failed"; report.error ??= error.stack; }
  for (const connection of connections) { await errorAudit.drain(connection.socket); connection.disconnect(); }
  report.exceptions = exceptions; report.consoleErrors = consoleErrors; report.badResponses = badResponses; report.failedLoads = failedLoads; report.javascriptDialogs = javascriptDialogs;
  try {
    assert.deepEqual(exceptions, [], "No uncaught renderer exceptions, including teardown"); assert.deepEqual(badResponses, [], "No failed HTTP responses");
    assert.deepEqual(failedLoads, [], "No failed resource loads"); assert.deepEqual(javascriptDialogs, [], "No browser/system dialog was used");
    assert.ok(stdout.split(/\r?\n/).includes("WEB_HOST_MODE background"));
    report.nativeWindowStates = stdout.split(/\r?\n/).filter(line => line.startsWith("WEB_SMOKE_WINDOW_STATE ")).map(line => JSON.parse(line.slice("WEB_SMOKE_WINDOW_STATE ".length)));
    assert.ok(new Set(report.nativeWindowStates.map(item => item.id)).size >= (navigationMode ? 1 : 2), "The native audit includes the main window and any required Settings windows");
    for (const item of report.nativeWindowStates) { assert.equal(item.background, true); assert.equal(item.isVisible, false); assert.equal(item.isFocused, false); assert.equal(item.events.show, 0); assert.equal(item.events.focus, 0); }
    report.nativeWindowAudit = { status: "passed", records: report.nativeWindowStates.length, windows: new Set(report.nativeWindowStates.map(item => item.id)).size, show: 0, focus: 0 };
  } catch (error) { report.status = "failed"; report.error ??= error.stack; }
  errorAudit.finish(report, log);
  report.retainedNativeErrorLogs = [];
  for (const source of [...new Set([...log.matchAll(/^ERROR_LOG (.+)\r?$/gm)].map(match => match[1].trim()))]) {
    try {
      const difference = relative(profile, source); assert.ok(difference && !difference.startsWith("..") && !isAbsolute(difference));
      const bytes = await readFile(source), path = join(output, name + "-native-errors.jsonl"); await writeFile(path, bytes);
      report.retainedNativeErrorLogs.push({ path, bytes: bytes.length, sha256: sha256(bytes) });
    } catch (error) { report.status = "failed"; report.error ??= error.stack; }
  }
  if (server) { try { await server.close(); } catch (error) { report.status = "failed"; report.error ??= error.stack; } }
  try {
    const sourceAfter = await coreVerificationInputs(root), artifactsAfter = await treeIdentity(published);
    assert.equal(sourceAfter.sourceFingerprint, sourceBefore?.sourceFingerprint, "Source inputs changed during the run"); assert.deepEqual(artifactsAfter, artifactsBefore, "Published WASM artifacts changed during the run");
    Object.assign(report.identities ??= {}, { sourceAfter: sourceAfter.sourceFingerprint, artifactsAfter, unchanged: true });
  } catch (error) { report.status = "failed"; report.error ??= error.stack; }
  report.hostLog = join(output, name + ".log"); await writeFile(report.hostLog, log);
  for (const [directory, parent, prefix] of [[fixture, join(root, ".runtime"), "settings-web-fixture-"], [shortHome, tmpdir(), "settings-web-"]]) {
    try {
      const absolute = resolve(directory);
      assert.equal(dirname(absolute), resolve(parent), "Recursive cleanup is confined to the exact owned temporary parent");
      assert.ok(basename(absolute).startsWith(prefix) && basename(absolute).length > prefix.length, "Recursive cleanup requires the freshly generated fixture name");
      assert.ok(!child || exitRecord, "Do not remove a profile while its owned browser is still running");
      await rm(absolute, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
    catch (error) { report.status = "failed"; (report.cleanupErrors ??= []).push(String(error)); }
  }
  report.completedAt = new Date().toISOString();
  const reportPath = join(output, name + (report.status === "passed" ? ".json" : "-failed.json"));
  await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n"); console.log("REPORT " + reportPath);
  if (report.status !== "passed") process.exitCode = 1;
}
