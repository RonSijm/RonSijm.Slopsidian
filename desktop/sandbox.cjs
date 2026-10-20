"use strict";

const { spawn } = require("node:child_process");
const { randomBytes, createHash } = require("node:crypto");
const { mkdirSync, writeFileSync, readFileSync, lstatSync, realpathSync, readdirSync } = require("node:fs");
const { rm } = require("node:fs/promises");
const path = require("node:path");

const CHANNEL = "slopsidian:sandbox";
const MARKER = "sandbox-owner.json";
const DIRECTORY = /^sandbox-[a-f0-9]{32}$/;
const TOKEN = /^[a-f0-9]{64}$/;
const MAX_FINAL_LOG_BYTES = 4 * 1024 * 1024;
const MAX_RETAINED_LOG_BYTES = 1024 * 1024;
const MAX_RETAINED_LOG_RECORDS = 128;
const samePath = (left, right) => path.relative(path.resolve(left), path.resolve(right)) === "";
const live = child => child.exitCode === null && child.signalCode === null;
const failureText = error => error instanceof Error ? error.message : String(error);

function plainDirectory(directory) {
  const info = lstatSync(directory);
  if (!info.isDirectory() || info.isSymbolicLink() || !samePath(realpathSync(directory), directory)) {
    throw new Error("Sandbox ownership requires an ordinary directory without a redirected path.");
  }
}

function runtimeLocation(root, runtimeRoot) {
  const application = path.resolve(root), selected = runtimeRoot ?? path.join(application, ".runtime");
  if (typeof selected !== "string" || !path.isAbsolute(selected)) { throw new Error("Sandbox runtime storage must be an absolute directory."); }
  return { application, runtime: path.resolve(selected) };
}

function ensureRuntimeDirectory(runtime) {
  const missing = []; let current = runtime;
  for (;;) {
    try { lstatSync(current); break; }
    catch (error) {
      if (error.code !== "ENOENT") { throw error; }
      missing.push(current); const parent = path.dirname(current);
      if (parent === current) { throw new Error("The sandbox runtime location has no existing directory ancestor."); }
      current = parent;
    }
  }
  plainDirectory(current);
  for (const directory of missing.reverse()) { mkdirSync(directory); plainDirectory(directory); }
}

function assertRuntimeEnvironment(env, runtime) {
  const configured = env.SLOPSIDIAN_DATA_DIR;
  if (configured !== undefined && (typeof configured !== "string" || !path.isAbsolute(configured) || !samePath(configured, runtime))) {
    throw new Error("The inherited sandbox data directory conflicts with the selected runtime storage.");
  }
}

function locations(root, directory, runtimeRoot) {
  const { application, runtime } = runtimeLocation(root, runtimeRoot), container = path.join(runtime, "sandboxes");
  if (typeof directory !== "string" || !path.isAbsolute(directory) || !samePath(directory, path.resolve(directory))
    || !samePath(path.dirname(directory), container) || !DIRECTORY.test(path.basename(directory))) {
    throw new Error("The sandbox directory is outside the application's owned sandbox container.");
  }
  for (const current of [runtime, container, directory]) { plainDirectory(current); }
  return { application, runtimeRoot: runtime, directory: path.resolve(directory), profile: path.join(directory, "profile"), vault: path.join(directory, "Sandbox (temporary)") };
}

function readOwnership(root, directory, token, runtimeRoot) {
  const owned = locations(root, directory, runtimeRoot);
  if (typeof token !== "string" || !TOKEN.test(token)) { throw new Error("The sandbox ownership token is invalid."); }
  const marker = path.join(owned.directory, MARKER), info = lstatSync(marker);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 4096) { throw new Error("The sandbox ownership record is invalid."); }
  const value = JSON.parse(readFileSync(marker, "utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.application !== "string" || typeof value.runtimeRoot !== "string" || typeof value.directory !== "string" || typeof value.profile !== "string" || typeof value.vault !== "string"
    || value.version !== 1 || value.kind !== "slopsidian-sandbox" || value.token !== token
    || !samePath(value.application, owned.application) || !samePath(value.runtimeRoot, owned.runtimeRoot)
    || !samePath(value.directory, owned.directory) || !samePath(value.profile, owned.profile) || !samePath(value.vault, owned.vault)) {
    throw new Error("The sandbox ownership record does not match this application instance.");
  }
  plainDirectory(owned.profile); plainDirectory(owned.vault);
  return { ...owned, token, id: path.basename(owned.directory) };
}

const seedFiles = Object.freeze({
  "Welcome.md": "# Welcome to the sandbox\n\nThis is a temporary Slopsidian vault for trying notes, links, panes and settings. Your other vault is open in its own application window.\n\n**Changes in this sandbox are temporary and are removed after its window closes.** To keep a note, copy its contents into your own vault before closing.\n\n- Open [[Formatting]] to try Markdown.\n- Follow [[Projects/Plan]] to explore a linked note.\n- Try the Files, Outline and command palette controls.\n\n> [!tip] Try it here\n> Edit a note, create a link or rearrange a pane. This sandbox has its own profile, history and settings.\n",
  "Formatting.md": "# Formatting\n\nTry **bold**, *emphasis*, `inline code`, and a [[Welcome|link back to the start]].\n\n## A checklist\n\n- [ ] Write a note\n- [ ] Follow a link\n- [ ] Open another pane\n\n```javascript\nconst message = 'Hello from the sandbox';\nconsole.log(message);\n```\n",
  "Projects/Plan.md": "---\nstatus: draft\ntags:\n  - sandbox\n---\n\n# A small project\n\nThis note is an example. Return to [[Welcome]] or try adding another note in this folder.\n",
  ".obsidian/appearance.json": JSON.stringify({ showRibbon: false }, null, 2) + "\n",
  ".obsidian/community-plugins.json": "[]\n",
  ".obsidian/vault-dotnet-workspace.json": JSON.stringify({
    version: 1,
    main: { id: "sandbox-main", type: "split", direction: "vertical", children: [{ id: "sandbox-tabs", type: "tabs", currentTab: 0, children: [{ id: "sandbox-welcome", type: "leaf", state: { type: "markdown", pinned: false, state: { file: "Welcome.md", mode: "preview", source: false } } }] }] },
    left: { width: 280, collapsed: false },
    right: { width: 280, collapsed: true },
    active: "sandbox-welcome", views: { "workspace-recent-files": { paths: ["Welcome.md"] } },
  }, null, 2) + "\n",
});

/** Creates only application-authored samples and an empty, independent profile. */
function createOwnedSandbox(root, { runtimeRoot } = {}) {
  const { application, runtime } = runtimeLocation(root, runtimeRoot); ensureRuntimeDirectory(runtime);
  const container = path.join(runtime, "sandboxes"); mkdirSync(container, { recursive: true }); plainDirectory(container);
  const directory = path.join(container, "sandbox-" + randomBytes(16).toString("hex")), token = randomBytes(32).toString("hex");
  mkdirSync(directory, { mode: 0o700 });
  const owned = { application, runtimeRoot: runtime, directory, profile: path.join(directory, "profile"), vault: path.join(directory, "Sandbox (temporary)"), token, id: path.basename(directory) };
  mkdirSync(owned.profile); mkdirSync(owned.vault);
  writeFileSync(path.join(directory, MARKER), JSON.stringify({ version: 1, kind: "slopsidian-sandbox", application, runtimeRoot: runtime, directory, profile: owned.profile, vault: owned.vault, token }), { flag: "wx", mode: 0o600 });
  for (const [relative, contents] of Object.entries(seedFiles)) {
    const target = path.join(owned.vault, ...relative.split("/"));
    mkdirSync(path.dirname(target), { recursive: true }); writeFileSync(target, contents, { flag: "wx" });
  }
  return readOwnership(root, directory, token, runtime);
}

function rejectLinkedDescendants(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name), info = lstatSync(target);
    if (info.isSymbolicLink()) { throw new Error("The sandbox contains a redirected path; it was retained instead of removed."); }
    if (info.isDirectory()) { rejectLinkedDescendants(target); }
  }
}

/** Called only after the owned application has actually exited; never accepts a user vault path. */
async function removeOwnedSandbox(root, owned, { runtimeRoot } = {}) {
  const checked = readOwnership(root, owned.directory, owned.token, runtimeRoot);
  rejectLinkedDescendants(checked.directory);
  await rm(checked.directory, { recursive: true, maxRetries: 3, retryDelay: 100 });
}

/** Preserve final diagnostics before deleting the exited child's private profile. Never follows a linked log path. */
function auditFinalErrorLog(root, owned, location, runtimeRoot) {
  const audit = { status: "unverified", path: location, observedAt: new Date().toISOString(), includesFinalTeardown: true,
    bytes: null, sha256: null, recordCount: null, parsedRecordCount: 0, records: [], truncated: false, omittedRecords: 0, error: null,
    limits: { fileBytes: MAX_FINAL_LOG_BYTES, retainedBytes: MAX_RETAINED_LOG_BYTES, retainedRecords: MAX_RETAINED_LOG_RECORDS } };
  try {
    readOwnership(root, owned.directory, owned.token, runtimeRoot);
    if (typeof location !== "string" || !path.isAbsolute(location)) { throw new Error("The child did not report an owned final error-log path."); }
    const relative = path.relative(owned.profile, location);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) { throw new Error("The final error log is outside the sandbox's owned profile."); }
    let current = owned.profile;
    for (const segment of relative.split(path.sep).slice(0, -1)) { current = path.join(current, segment); plainDirectory(current); }
    const before = lstatSync(location);
    if (!before.isFile() || before.isSymbolicLink() || !samePath(realpathSync(location), location)) { throw new Error("The final error log is not an ordinary owned file."); }
    audit.bytes = before.size;
    if (before.size > MAX_FINAL_LOG_BYTES) { audit.truncated = true; throw new Error("The final error log exceeds the bounded audit size and was retained for inspection."); }
    const bytes = readFileSync(location), after = lstatSync(location);
    audit.sha256 = createHash("sha256").update(bytes).digest("hex");
    if (bytes.length !== before.size || !after.isFile() || after.dev !== before.dev || after.ino !== before.ino || after.size !== before.size || after.mtimeMs !== before.mtimeMs || after.isSymbolicLink() || !samePath(realpathSync(location), location)) {
      throw new Error("The final error log changed during its audit and was retained for inspection.");
    }
    let text;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
    catch { throw new Error("The final error log is not valid UTF-8 and was retained for inspection."); }
    let count = 0, retainedBytes = 0, lineNumber = 0;
    for (const line of text.split(/\r?\n/)) {
      lineNumber++; if (!line.trim()) { continue; }
      let record;
      try { record = JSON.parse(line); }
      catch { throw new Error("The final error log contains invalid JSONL at line " + lineNumber + " and was retained for inspection."); }
      if (!record || typeof record !== "object" || Array.isArray(record)) { throw new Error("The final error log contains a non-record JSON value at line " + lineNumber + " and was retained for inspection."); }
      count++; audit.parsedRecordCount = count;
      const size = Buffer.byteLength(JSON.stringify(record));
      if (audit.records.length < MAX_RETAINED_LOG_RECORDS && retainedBytes + size <= MAX_RETAINED_LOG_BYTES) { audit.records.push(record); retainedBytes += size; }
      else { audit.truncated = true; audit.omittedRecords++; }
    }
    audit.recordCount = count; audit.status = count ? "records-present" : "passed";
  } catch (error) { audit.error = error.code === "ENOENT" ? "The reported final error-log file is missing; its cleanliness could not be verified." : failureText(error); }
  return audit;
}

/** Early bootstrap, before Electron selects userData. Ordinary application launches perform no sandbox I/O. */
function readSandboxBootstrap({ root, runtimeRoot, argv = process.argv, env = process.env }) {
  if (argv.includes("--sandbox")) { throw new Error("Sandbox startup requires one owned directory argument."); }
  const flags = argv.filter(argument => typeof argument === "string" && argument.startsWith("--sandbox="));
  if (!flags.length) {
    return null;
  }
  if (flags.length !== 1) { throw new Error("Supply one sandbox directory."); }
  const { runtime } = runtimeLocation(root, runtimeRoot); assertRuntimeEnvironment(env, runtime);
  const owned = readOwnership(root, flags[0].slice("--sandbox=".length), env.SLOPSIDIAN_SANDBOX_TOKEN, runtime);
  const vaults = argv.filter(argument => typeof argument === "string" && argument.startsWith("--vault="));
  if (vaults.length > 1 || vaults.length === 1 && (!path.isAbsolute(vaults[0].slice(8)) || !samePath(vaults[0].slice(8), owned.vault))) {
    throw new Error("Sandbox startup cannot select another vault.");
  }
  return owned;
}

function cleanChildEnvironment(env, owned, hidden, runtimeRoot) {
  const child = { ...env, SLOPSIDIAN_SANDBOX_TOKEN: owned.token, SLOPSIDIAN_DATA_DIR: runtimeRoot };
  for (const key of ["ELECTRON_RUN_AS_NODE", "NODE_OPTIONS", "NODE_CHANNEL_FD", "NODE_CHANNEL_SERIALIZATION_MODE", "SLOPSIDIAN_VAULT", "SLOPSIDIAN_TOKEN", "SLOPSIDIAN_PARENT"]) { delete child[key]; }
  if (hidden) { child.SLOPSIDIAN_SMOKE_FOREGROUND = "0"; }
  return child;
}

/** Owns one independent application process; closing uses that application's ordinary save/close guards. */
function createSandboxController({ root, runtimeRoot, executable = process.execPath, env = process.env, smoke = false, background = false, bootstrap = null, getWindow = () => null,
  spawnChild = spawn, createWorkspace = createOwnedSandbox, removeWorkspace = removeOwnedSandbox, startupTimeoutMs = 45000, closeTimeoutMs = 20000, log = () => {} } = {}) {
  const { application, runtime } = runtimeLocation(root, runtimeRoot), hidden = Boolean(smoke || background), records = [];
  let current = null, serial = 0;
  const snapshot = record => record ? {
    id: record.owned.id, applicationRoot: application, runtimeRoot: runtime, directory: record.owned.directory, profile: record.owned.profile, vault: record.owned.vault,
    electronPid: record.child.pid ?? null, dotnetPid: record.dotnetPid, endpoint: record.endpoint, debugEndpoint: record.debugEndpoint, errorLogPath: record.errorLogPath,
    backendFailure: record.backendFailure, errorLogAudit: record.errorLogAudit ? { ...record.errorLogAudit, records: record.errorLogAudit.records.map(value => structuredClone(value)) } : null,
    phase: record.phase, background: hidden, startedAt: record.startedAt, readyAt: record.readyAt, completedAt: record.completedAt,
    exitCode: record.exitCode, signal: record.signal, error: record.error, cleanup: record.cleanup, windowStates: record.windowStates.map(state => ({ ...state })), windowAuditTruncated: record.windowAuditTruncated,
    outputTruncated: record.outputTruncated, outputTail: record.outputTail,
  } : null;
  const status = () => ({ available: true, isSandbox: Boolean(bootstrap), current: snapshot(current), sessions: records.map(snapshot) });
  const report = record => log("SANDBOX_PROCESS " + JSON.stringify({ ...snapshot(record), outputTail: undefined }));
  const send = (record, operation, requestId) => {
    if (!live(record.child) || !record.child.connected) { throw new Error("The sandbox control channel is unavailable. Its window was not force-closed."); }
    record.child.send({ channel: CHANNEL, operation, requestId, id: record.owned.id });
  };
  // An already exited failed child or retained diagnostic directory must not prevent the parent from quitting.
  // Its abnormal exit/cleanup status remains explicit for the caller and acceptance audit.
  const completed = record => record.closed.then(() => snapshot(record));
  async function open() {
    assertRuntimeEnvironment(env, runtime);
    if (bootstrap) {
      if (!hidden) { const own = getWindow(); if (own && !own.isDestroyed()) { own.show(); own.focus(); } }
      return { alreadySandbox: true, reused: true, applicationRoot: application, runtimeRoot: runtime, electronPid: process.pid, profile: bootstrap.profile, vault: bootstrap.vault, background: hidden };
    }
    if (current && live(current.child)) {
      if (current.phase === "closing" || current.phase === "startup-timeout") { throw new Error("The existing sandbox has not confirmed closing. Wait for that same window before opening another."); }
      await current.ready;
      send(current, "focus", ++serial);
      return { ...snapshot(current), reused: true };
    }
    const owned = createWorkspace(application, { runtimeRoot: runtime }), args = [application, "--sandbox=" + owned.directory, "--vault=" + owned.vault];
    if (hidden) { args.push("--smoke", "--error-log-run=" + owned.id, "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0"); }
    let child;
    try { child = spawnChild(executable, args, { cwd: path.isAbsolute(executable) ? path.dirname(executable) : application, env: cleanChildEnvironment(env, owned, hidden, runtime), windowsHide: true, stdio: ["ignore", "pipe", "pipe", "ipc"] }); }
    catch (error) { throw new Error("The independent sandbox could not start. Its temporary files were retained at " + owned.directory + ".", { cause: error }); }
    let resolveReady, rejectReady, resolveClosed;
    const record = current = { owned, child, phase: "starting", startedAt: new Date().toISOString(), readyAt: null, completedAt: null,
      dotnetPid: null, endpoint: null, debugEndpoint: null, errorLogPath: null, errorLogAudit: null, backendFailure: null, exitCode: null, signal: null, error: null, cleanup: "pending",
      windowStates: [], windowAuditTruncated: false, outputTail: "", outputTruncated: false, closeRequest: null, closePromise: null, startupFailed: false,
      ready: new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; }), closed: new Promise(resolve => { resolveClosed = resolve; }) };
    records.push(record);
    const failReady = error => { record.startupFailed = true; record.error = failureText(error); rejectReady(error); report(record); };
    const deadline = setTimeout(() => {
      record.phase = "startup-timeout"; failReady(new Error("The independent sandbox did not confirm startup. Its current state was retained."));
      // Only a hidden, never-ready, directly spawned child may be terminated on startup failure.
      if (hidden && live(child) && child.pid === record.child.pid) { child.kill(); }
    }, startupTimeoutMs);
    let stdout = "", stderr = "";
    function line(text) {
      const failedBackend = /^The \.NET host exited unexpectedly: code=([^,]+), signal=(.+)$/.exec(text);
      if (failedBackend) { record.backendFailure = { code: /^\d+$/.test(failedBackend[1]) ? Number(failedBackend[1]) : null, signal: failedBackend[2] === "null" ? null : failedBackend[2] }; record.error = "The sandbox's local host stopped unexpectedly. Its temporary files were retained."; }
      if (text.startsWith("DOTNET_HOST_PID ")) { const pid = Number(text.slice(16)); if (Number.isSafeInteger(pid) && pid > 0) { record.dotnetPid = pid; } }
      if (text.startsWith("ERROR_LOG ")) { const location = text.slice(10).trim(); if (path.isAbsolute(location) && !path.relative(owned.profile, location).startsWith("..") && !path.isAbsolute(path.relative(owned.profile, location))) { record.errorLogPath = location; } }
      const debug = /^DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(text);
      if (debug && Number(debug[1]) > 0 && Number(debug[1]) <= 65535) { record.debugEndpoint = "http://127.0.0.1:" + debug[1]; }
      if (text.startsWith("SMOKE_WINDOW_STATE ")) {
        try {
          const value = JSON.parse(text.slice(19));
          if (record.windowStates.length < 2048) { record.windowStates.push({ ...value, electronPid: child.pid, sandboxId: owned.id }); }
          else { record.windowAuditTruncated = true; }
        } catch { record.error = "The sandbox emitted an invalid native-window observation."; record.windowAuditTruncated = true; }
      }
    }
    for (const [name, stream] of [["stdout", child.stdout], ["stderr", child.stderr]]) {
      stream?.setEncoding("utf8");
      stream?.on("data", chunk => {
        const text = String(chunk), joined = record.outputTail + text; record.outputTruncated ||= joined.length > 32768; record.outputTail = joined.slice(-32768);
        if (name === "stdout") { stdout += text; for (;;) { const at = stdout.indexOf("\n"); if (at < 0) { break; } line(stdout.slice(0, at).replace(/\r$/, "")); stdout = stdout.slice(at + 1); } }
        else { stderr += text; for (;;) { const at = stderr.indexOf("\n"); if (at < 0) { break; } line(stderr.slice(0, at).replace(/\r$/, "")); stderr = stderr.slice(at + 1); } }
        if (stdout.length > 65536) { stdout = stdout.slice(-65536); record.outputTruncated = true; }
        if (stderr.length > 65536) { stderr = stderr.slice(-65536); record.outputTruncated = true; }
      });
    }
    child.on("message", message => {
      if (!message || message.channel !== CHANNEL || message.id !== owned.id) { return; }
      if (message.operation === "ready") {
        try {
          const address = typeof message.endpoint === "string" ? /^http:\/\/127\.0\.0\.1:(\d+)$/.exec(message.endpoint) : null;
          if (message.electronPid !== child.pid || !Number.isSafeInteger(message.dotnetPid) || message.dotnetPid < 1
            || !address || Number(address[1]) < 1 || Number(address[1]) > 65535
            || !samePath(message.profile, owned.profile) || !samePath(message.vault, owned.vault)) { throw new Error("The sandbox startup ownership acknowledgement is invalid."); }
          clearTimeout(deadline); record.dotnetPid = message.dotnetPid; record.endpoint = message.endpoint; record.readyAt = new Date().toISOString();
          if (record.startupFailed) { send(record, "close", ++serial); return; }
          record.phase = "ready"; resolveReady(); report(record);
        } catch (error) { clearTimeout(deadline); record.phase = "startup-failed"; failReady(error); }
      } else if (message.operation === "close-result" && message.requestId === record.closeRequest?.id && message.closed === false) {
        record.phase = "ready"; record.closeRequest.refuse(new Error(message.error || "The sandbox kept its window open. The parent application was not closed."));
      }
    });
    child.on("error", error => {
      if (!record.readyAt) { clearTimeout(deadline); record.phase = "failed"; failReady(new Error("The sandbox process could not start.", { cause: error })); return; }
      record.error = "The sandbox control channel failed before its next action was confirmed. Its window was not force-closed.";
      record.closeRequest?.refuse(new Error(record.error)); report(record);
    });
    child.once("close", (code, signal) => {
      clearTimeout(deadline); if (stdout) { line(stdout); } if (stderr) { line(stderr); }
      record.completedAt = new Date().toISOString(); record.exitCode = code; record.signal = signal ?? null;
      if (!record.readyAt) { failReady(new Error("The sandbox application exited before confirming startup.")); }
      record.phase = code === 0 && !signal && !record.backendFailure ? "closed" : "failed";
      record.errorLogAudit = auditFinalErrorLog(application, owned, record.errorLogPath, runtime);
      const logRetained = record.errorLogAudit.status === "unverified" || record.errorLogAudit.truncated;
      if (logRetained && !record.error) { record.error = record.errorLogAudit.error || "The final sandbox diagnostics were retained because their complete contents exceeded the returned audit budget."; }
      const cleanup = !record.startupFailed && !record.backendFailure && !logRetained && code === 0 && !signal ? removeWorkspace(application, owned, { runtimeRoot: runtime }).then(() => { record.cleanup = "removed"; }, error => { record.cleanup = "retained"; record.error = failureText(error); }) : Promise.resolve().then(() => { record.cleanup = "retained"; });
      cleanup.finally(() => { report(record); resolveClosed(); });
    });
    report(record); await record.ready;
    return { ...snapshot(record), reused: false };
  }
  async function close() {
    const record = current;
    if (!record) { return null; }
    if (!live(record.child)) { return completed(record); }
    if (record.closePromise) { return record.closePromise; }
    if (record.phase === "starting") { await record.ready; }
    const id = ++serial; record.phase = "closing";
    const operation = new Promise((resolve, reject) => {
      let finished = false;
      const finish = (error, value) => { if (finished) { return; } finished = true; clearTimeout(timer); if (record.closeRequest?.id === id) { record.closeRequest = null; } error ? reject(error) : resolve(value); };
      const timer = setTimeout(() => finish(new Error("The same sandbox process has not confirmed closing. It was not force-closed; keep or retry that window.")), closeTimeoutMs);
      record.closeRequest = { id, refuse: error => finish(error) };
      completed(record).then(value => finish(null, value), error => finish(error));
      try { send(record, "close", id); } catch (error) { finish(error); }
    });
    record.closePromise = operation;
    try { return await operation; } finally { if (record.closePromise === operation) { record.closePromise = null; } }
  }
  return { open, status, close };
}

/** Installed only in a validated sandbox child. The parent cannot bypass this app's ordinary close guards. */
function installSandboxChildControl({ bootstrap, getWindow, close, background = false, endpoint, dotnetPid, processHost = process }) {
  if (!bootstrap) { return { dispose() {} }; }
  let closing = null;
  const send = message => { if (processHost.connected && typeof processHost.send === "function") { processHost.send({ channel: CHANNEL, id: bootstrap.id, ...message }); } };
  const listener = message => {
    if (!message || message.channel !== CHANNEL || message.id !== bootstrap.id || !Number.isSafeInteger(message.requestId)) { return; }
    if (message.operation === "focus") {
      const own = getWindow(); if (!background && own && !own.isDestroyed()) { own.show(); own.focus(); }
    } else if (message.operation === "close") {
      closing ??= Promise.resolve().then(close).finally(() => { closing = null; });
      closing.then(closed => send({ operation: "close-result", requestId: message.requestId, closed: closed === true, ...(closed === true ? {} : { error: "The sandbox kept its window open to preserve its current work." }) }),
        () => send({ operation: "close-result", requestId: message.requestId, closed: false, error: "The sandbox could not complete its normal close. Its window was kept open." }));
    }
  };
  processHost.on("message", listener);
  const disconnect = () => { if (!closing) { closing = Promise.resolve().then(close).catch(() => false).finally(() => { closing = null; }); } };
  processHost.on("disconnect", disconnect);
  send({ operation: "ready", electronPid: processHost.pid, dotnetPid, endpoint, profile: bootstrap.profile, vault: bootstrap.vault });
  return { dispose() { processHost.removeListener("message", listener); processHost.removeListener("disconnect", disconnect); } };
}

module.exports = { CHANNEL, createOwnedSandbox, readSandboxBootstrap, removeOwnedSandbox, createSandboxController, installSandboxChildControl };
