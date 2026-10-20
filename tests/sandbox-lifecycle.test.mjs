import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { build } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile, symlink, unlink, stat } from "node:fs/promises";
import { resolve, join, relative, dirname, basename } from "node:path";
import { pathToFileURL } from "node:url";

const { CHANNEL, createOwnedSandbox, readSandboxBootstrap, removeOwnedSandbox, createSandboxController, installSandboxChildControl } = createRequire(import.meta.url)("../desktop/sandbox.cjs");
let directory, next = 0, pid = 4000;
before(async () => { directory = await mkdtemp(resolve(".runtime/sandbox-lifecycle-tests-")); });
after(async () => { assert.equal(dirname(directory), resolve(".runtime")); assert.match(relative(resolve(".runtime"), directory), /^sandbox-lifecycle-tests-[^/\\]+$/); await rm(directory, { recursive: true }); });
async function application() { const root = join(directory, "application-" + ++next); await mkdir(root); return root; }
const tick = () => new Promise(resolve => setImmediate(resolve));

class Child extends EventEmitter {
  constructor() { super(); this.pid = ++pid; this.exitCode = null; this.signalCode = null; this.connected = true; this.stdout = new PassThrough(); this.stderr = new PassThrough(); this.sent = []; this.kills = []; }
  send(value) { this.sent.push(value); this.onSend?.(value); }
  kill(signal = "SIGTERM") { this.kills.push(signal); this.finish(null, signal); return true; }
  finish(code = 0, signal = null) { this.exitCode = code; this.signalCode = signal; this.connected = false; this.stdout.end(); this.stderr.end(); this.emit("close", code, signal); }
}
async function fixture(options = {}) {
  const root = await application(), children = [], calls = [], logs = [];
  const controller = createSandboxController({ root, executable: "owned-electron", smoke: true, env: { PATH: "owned-tools", ELECTRON_RUN_AS_NODE: "1", NODE_OPTIONS: "--inspect", SLOPSIDIAN_SMOKE_FOREGROUND: "1" }, startupTimeoutMs: 2000, closeTimeoutMs: 1000,
    spawnChild(executable, args, config) { const child = new Child(); children.push(child); calls.push({ executable, args, config }); return child; }, log: line => logs.push(line), ...options });
  const bootstrap = () => readSandboxBootstrap({ root, argv: calls.at(-1).args, env: calls.at(-1).config.env });
  const ready = (overrides = {}) => { const child = children.at(-1), owned = bootstrap(), log = join(owned.profile, "logs/errors.jsonl"); mkdirSync(dirname(log), { recursive: true }); if (options.writeErrorLog !== false) { writeFileSync(log, ""); } child.stdout.write("ERROR_LOG " + log + "\n"); child.emit("message", { channel: CHANNEL, operation: "ready", id: owned.id, electronPid: child.pid, dotnetPid: child.pid + 100, endpoint: "http://127.0.0.1:55551", profile: owned.profile, vault: owned.vault, ...overrides }); return owned; };
  return { root, controller, children, calls, logs, bootstrap, ready };
}

test("the sandbox seeds only its own temporary notes, opens Welcome and keeps its profile independent", async () => {
  const root = await application(); await mkdir(join(root, ".runtime/profile"), { recursive: true }); await writeFile(join(root, ".runtime/profile/keep.txt"), "original-profile");
  const own = createOwnedSandbox(root);
  assert.equal(basename(own.vault), "Sandbox (temporary)");
  assert.equal(dirname(own.directory), join(root, ".runtime/sandboxes")); assert.match(own.id, /^sandbox-[a-f0-9]{32}$/); assert.deepEqual(await readdir(own.profile), []);
  assert.match(await readFile(join(own.vault, "Welcome.md"), "utf8"), /Changes in this sandbox are temporary/); assert.equal(await readFile(join(root, ".runtime/profile/keep.txt"), "utf8"), "original-profile");
  const workspace = JSON.parse(await readFile(join(own.vault, ".obsidian/vault-dotnet-workspace.json"), "utf8")), tabs = workspace.main.children[0], welcome = tabs.children[0];
  assert.equal(workspace.version, 1); assert.equal(tabs.currentTab, 0); assert.equal(workspace.active, welcome.id); assert.equal(workspace.active, "sandbox-welcome");
  assert.deepEqual(welcome.state, { type: "markdown", pinned: false, state: { file: "Welcome.md", mode: "preview", source: false } });
  assert.deepEqual(workspace.left, { width: 280, collapsed: false }); assert.deepEqual(workspace.right, { width: 280, collapsed: true });
  assert.deepEqual(workspace.views, { "workspace-recent-files": { paths: ["Welcome.md"] } }); await assert.rejects(stat(join(own.vault, ".obsidian/workspace.json")), { code: "ENOENT" });
  assert.equal(JSON.parse(await readFile(join(own.vault, ".obsidian/appearance.json"))).showRibbon, false); assert.deepEqual(JSON.parse(await readFile(join(own.vault, ".obsidian/community-plugins.json"))), []);
  assert.deepEqual(readSandboxBootstrap({ root, argv: ["--sandbox=" + own.directory, "--vault=" + own.vault], env: { SLOPSIDIAN_SANDBOX_TOKEN: own.token } }), own);
  await removeOwnedSandbox(root, own); await assert.rejects(stat(own.directory), { code: "ENOENT" }); assert.equal(await readFile(join(root, ".runtime/profile/keep.txt"), "utf8"), "original-profile");
});

test("the actual Sandbox seed starts as a saved native workspace without original import or changing another vault", async () => {
  const root = await application(), original = join(root, "existing-vault/.obsidian/workspace.json"), originalBytes = Buffer.from('\ufeff{"main":{"opaque":"retained original workspace"},"future":[1,2]}\r\n');
  await mkdir(dirname(original), { recursive: true }); await writeFile(original, originalBytes);
  const own = createOwnedSandbox(root), nativePath = join(own.vault, ".obsidian/vault-dotnet-workspace.json"), nativeBytes = await readFile(nativePath), layout = JSON.parse(nativeBytes);
  const output = join(directory, "sandbox-startup.mjs");
  await build({ entryPoints: [resolve("client/workspace-startup.ts")], outfile: output, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
  const { startupWorkspace } = await import(pathToFileURL(output).href); let savedReads = 0;
  const result = await startupWorkspace(own.vault, {
    async saved(requestedRoot) { assert.equal(requestedRoot, own.vault); savedReads++; return JSON.parse(await readFile(nativePath, "utf8")); },
    original() { assert.fail("The Sandbox's native seed must not read or import an original workspace."); },
    validate() { assert.fail("Saved native workspaces are already validated by their host."); },
  });
  assert.deepEqual(result, { layout, source: "local", warnings: [] }); assert.equal(savedReads, 1);
  assert.deepEqual(await readFile(nativePath), nativeBytes); await assert.rejects(stat(join(own.vault, ".obsidian/workspace.json")), { code: "ENOENT" });
  assert.deepEqual(await readFile(original), originalBytes); await removeOwnedSandbox(root, own); assert.deepEqual(await readFile(original), originalBytes);
});

test("normal bootstrap is read-only while missing tokens, foreign roots, duplicate flags and conflicting vaults refuse", async () => {
  const root = await application(); assert.equal(readSandboxBootstrap({ root, argv: [], env: {} }), null); assert.deepEqual(await readdir(root), []);
  const own = createOwnedSandbox(root), env = { SLOPSIDIAN_SANDBOX_TOKEN: own.token }, flag = "--sandbox=" + own.directory;
  for (const argv of [["--sandbox"], [flag, "--sandbox"], [flag, flag], [flag, "--vault=" + root], ["--sandbox=" + root]]) assert.throws(() => readSandboxBootstrap({ root, argv, env }));
  assert.throws(() => readSandboxBootstrap({ root, argv: [flag], env: {} }), /token/); assert.throws(() => readSandboxBootstrap({ root, argv: [flag], env: { SLOPSIDIAN_SANDBOX_TOKEN: "f".repeat(64) } }), /ownership/);
  const marker = join(own.directory, "sandbox-owner.json"), original = await readFile(marker); await writeFile(marker, JSON.stringify({ version: 1, kind: "slopsidian-sandbox", token: own.token, directory: own.directory, profile: root, vault: own.vault }));
  await assert.rejects(removeOwnedSandbox(root, own), /ownership/); assert.equal((await stat(own.vault)).isDirectory(), true); await writeFile(marker, original); await removeOwnedSandbox(root, own);
});

test("cleanup refuses a redirected descendant and preserves both the owned sandbox and the outside fixture", async () => {
  const root = await application(), own = createOwnedSandbox(root), outside = join(root, "outside"); await mkdir(outside); await writeFile(join(outside, "keep.txt"), "keep");
  const link = join(own.vault, "linked"); await symlink(outside, link, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(removeOwnedSandbox(root, own), /redirected/); assert.equal(await readFile(join(outside, "keep.txt"), "utf8"), "keep"); assert.equal((await stat(own.directory)).isDirectory(), true);
  await unlink(link); await removeOwnedSandbox(root, own); assert.equal(await readFile(join(outside, "keep.txt"), "utf8"), "keep");
});

test("hidden launch builds independent arguments and strips inherited Node/backend flags without a user vault/profile", async () => {
  const f = await fixture(), opening = f.controller.open(), owned = f.bootstrap(), call = f.calls[0];
  assert.equal(call.executable, "owned-electron"); assert.deepEqual(call.args.slice(0, 3), [f.root, "--sandbox=" + owned.directory, "--vault=" + owned.vault]); assert.ok(call.args.includes("--smoke")); assert.ok(!call.args.some(arg => arg.includes("foreground")));
  assert.equal(call.config.cwd, f.root); assert.equal(call.config.windowsHide, true); assert.deepEqual(call.config.stdio, ["ignore", "pipe", "pipe", "ipc"]); assert.equal(call.config.env.SLOPSIDIAN_SMOKE_FOREGROUND, "0"); assert.equal(call.config.env.PATH, "owned-tools");
  for (const key of ["ELECTRON_RUN_AS_NODE", "NODE_OPTIONS", "SLOPSIDIAN_VAULT", "SLOPSIDIAN_TOKEN", "SLOPSIDIAN_PARENT"]) assert.equal(call.config.env[key], undefined);
  f.ready(); assert.equal((await opening).reused, false); const closing = f.controller.close(); f.children[0].finish(); assert.equal((await closing).cleanup, "removed");
});

test("startup captures loopback endpoints, owned logs and PID-namespaced window observations without parent audit collisions", async () => {
  const f = await fixture(), opening = f.controller.open(), child = f.children[0], own = f.bootstrap();
  child.stderr.write("DevTools listening on ws://127.0.0.1:55552/devtools/browser/owned\n"); child.stdout.write("DOTNET_HOST_"); child.stdout.write("PID " + (child.pid + 100) + "\nERROR_LOG " + join(own.profile, "logs/errors.jsonl") + "\n");
  child.stdout.write('SMOKE_WINDOW_STATE {"id":1,"background":true,"isVisible":false,"isFocused":false,"events":{"show":0,"focus":0}}\n');
  f.ready(); const result = await opening; assert.equal(result.endpoint, "http://127.0.0.1:55551"); assert.equal(result.debugEndpoint, "http://127.0.0.1:55552"); assert.equal(result.errorLogPath, join(own.profile, "logs/errors.jsonl")); assert.equal(result.windowStates[0].electronPid, child.pid); assert.equal(result.windowStates[0].sandboxId, own.id); assert.equal(result.windowStates[0].id, 1); assert.equal(result.windowAuditTruncated, false);
  assert.ok(f.logs.every(line => line.startsWith("SANDBOX_PROCESS "))); const closing = f.controller.close(); child.finish(); await closing;
});

test("concurrent and repeated Open share the live instance, and close waits for actual exit rather than an acknowledgement", async () => {
  const f = await fixture(), first = f.controller.open(), second = f.controller.open(); assert.equal(f.children.length, 1); f.ready(); const a = await first, b = await second; assert.equal(a.electronPid, b.electronPid); assert.equal(b.reused, true);
  assert.equal((await f.controller.open()).electronPid, a.electronPid); assert.equal(f.children.length, 1); assert.equal(f.children[0].sent.filter(message => message.operation === "focus").length, 2);
  let finished = false; const closing = f.controller.close().then(value => { finished = true; return value; }); const request = f.children[0].sent.at(-1); f.children[0].emit("message", { ...request, operation: "close-result", closed: true }); await tick(); assert.equal(finished, false); assert.equal((await stat(a.vault)).isDirectory(), true);
  f.children[0].finish(); const result = await closing; assert.equal(result.phase, "closed"); assert.equal(result.exitCode, 0); assert.equal(result.cleanup, "removed"); assert.deepEqual(f.children[0].kills, []);
});

test("a close veto keeps the same process and notes intact, and an explicit retry can close normally", async () => {
  const f = await fixture(), opening = f.controller.open(); f.ready(); const own = await opening, child = f.children[0];
  const closing = f.controller.close(), request = child.sent.at(-1); child.emit("message", { ...request, operation: "close-result", closed: false, error: "Unsaved note stays open" }); await assert.rejects(closing, /Unsaved/);
  assert.equal(f.controller.status().current.phase, "ready"); assert.equal((await stat(own.vault)).isDirectory(), true); assert.deepEqual(child.kills, []); assert.equal((await f.controller.open()).electronPid, child.pid);
  const retry = f.controller.close(); child.finish(); assert.equal((await retry).cleanup, "removed");
});

test("a close observation timeout is not terminal and cannot start a replacement for the still-live sandbox", async () => {
  const f = await fixture({ closeTimeoutMs: 15 }), opening = f.controller.open(); f.ready(); const own = await opening;
  await assert.rejects(f.controller.close(), /same sandbox process has not confirmed/); assert.equal(f.controller.status().current.phase, "closing"); assert.deepEqual(f.children[0].kills, []); assert.equal((await stat(own.vault)).isDirectory(), true);
  await assert.rejects(f.controller.open(), /existing sandbox/); assert.equal(f.children.length, 1); f.children[0].finish(); const closed = await f.controller.close(); assert.equal(closed.cleanup, "removed");
});

test("a malformed startup acknowledgement refuses acceptance and preserves diagnostics even after cooperative exit", async () => {
  const f = await fixture(), opening = f.controller.open(); f.ready({ profile: f.root }); await assert.rejects(opening, /ownership acknowledgement/); const own = f.controller.status().current;
  const closing = f.controller.close(); f.children[0].finish(); const result = await closing; assert.equal(result.phase, "closed"); assert.equal(result.cleanup, "retained"); assert.equal((await stat(own.vault)).isDirectory(), true); assert.deepEqual(f.children[0].kills, []);
});

test("only a directly owned hidden never-ready child is terminated on startup deadline, with its files retained", async () => {
  const f = await fixture({ startupTimeoutMs: 15 }), opening = f.controller.open(); await assert.rejects(opening, /startup/); const result = await f.controller.close();
  assert.deepEqual(f.children[0].kills, ["SIGTERM"]); assert.equal(result.cleanup, "retained"); assert.equal((await stat(result.directory)).isDirectory(), true); assert.equal(result.signal, "SIGTERM");
});

test("production startup timeout never kills a potentially interactive sandbox and it can still close through its guard", async () => {
  const f = await fixture({ smoke: false, background: false, startupTimeoutMs: 15 }), opening = f.controller.open(); await assert.rejects(opening, /startup/); assert.deepEqual(f.children[0].kills, []);
  const closing = f.controller.close(); f.children[0].finish(); assert.equal((await closing).cleanup, "retained");
});

test("a failed child exit or retained cleanup directory does not permanently block normal parent shutdown", async () => {
  const f = await fixture(), opening = f.controller.open(); f.ready(); await opening; f.children[0].finish(1); const result = await f.controller.close(); assert.equal(result.phase, "failed"); assert.equal(result.cleanup, "retained");
  const g = await fixture({ removeWorkspace: async () => { throw Error("Owned temporary file is busy"); } }), pending = g.controller.open(); g.ready(); await pending; const closing = g.controller.close(); g.children[0].finish(); const retained = await closing; assert.equal(retained.cleanup, "retained"); assert.match(retained.error, /busy/);
});

test("a reported local-host crash retains the sandbox even if its later Electron close exits zero", async () => {
  const f = await fixture(), opening = f.controller.open(); f.ready(); await opening;
  f.children[0].stderr.write("The .NET host exited unexpectedly: code=1, signal=null\n"); f.children[0].finish(); const result = await f.controller.close();
  assert.deepEqual(result.backendFailure, { code: 1, signal: null }); assert.equal(result.exitCode, 0); assert.equal(result.phase, "failed"); assert.equal(result.cleanup, "retained"); assert.equal((await stat(result.directory)).isDirectory(), true);
});

test("an IPC error after readiness is not misreported as startup failure and clean exit still has bounded cleanup", async () => {
  const f = await fixture(), opening = f.controller.open(); f.ready(); await opening;
  const closing = f.controller.close(); f.children[0].emit("error", Error("IPC channel closed during send")); await assert.rejects(closing, /control channel failed/); assert.deepEqual(f.children[0].kills, []);
  f.children[0].finish(); const result = await f.controller.close(); assert.equal(result.phase, "closed"); assert.equal(result.cleanup, "removed"); assert.match(result.error, /control channel/);
});

test("child controls validate their session, suppress all hidden focus calls and deliver the real close result", async () => {
  const host = new EventEmitter(); host.pid = 7000; host.connected = true; host.sent = []; host.send = message => host.sent.push(message); let shown = 0, focused = 0, closed = 0;
  const control = installSandboxChildControl({ bootstrap: { id: "sandbox-owned", profile: "owned-profile", vault: "owned-vault" }, getWindow: () => ({ isDestroyed: () => false, show: () => shown++, focus: () => focused++ }), background: true, endpoint: "http://127.0.0.1:1", dotnetPid: 7001, processHost: host, close: async () => { closed++; return false; } });
  assert.equal(host.sent[0].operation, "ready"); assert.equal(host.sent[0].electronPid, host.pid);
  host.emit("message", { channel: CHANNEL, id: "wrong", operation: "focus", requestId: 1 }); host.emit("message", { channel: CHANNEL, id: "sandbox-owned", operation: "focus", requestId: 2 }); host.emit("message", { channel: CHANNEL, id: "sandbox-owned", operation: "close", requestId: "bad" }); assert.equal(shown + focused + closed, 0);
  host.emit("message", { channel: CHANNEL, id: "sandbox-owned", operation: "close", requestId: 3 }); await tick(); assert.equal(closed, 1); assert.equal(host.sent.at(-1).closed, false); assert.equal(host.sent.at(-1).requestId, 3); control.dispose(); assert.equal(host.listenerCount("message"), 0); assert.equal(host.listenerCount("disconnect"), 0);
});

test("normal child focus reuses its window, concurrent close requests share one save operation, and a later close can recover", async () => {
  const host = new EventEmitter(); host.pid = 8000; host.connected = true; host.send = () => {}; let calls = 0, shows = 0, focus = 0, release;
  const held = new Promise(resolve => { release = resolve; });
  const control = installSandboxChildControl({ bootstrap: { id: "owned", profile: "profile", vault: "vault" }, getWindow: () => ({ isDestroyed: () => false, show: () => shows++, focus: () => focus++ }), endpoint: "http://127.0.0.1:1", dotnetPid: 8001, processHost: host, close: async () => { calls++; return held; } });
  const message = (operation, requestId) => host.emit("message", { channel: CHANNEL, id: "owned", operation, requestId }); message("focus", 1); assert.equal(shows, 1); assert.equal(focus, 1); message("close", 2); message("close", 3); await tick(); assert.equal(calls, 1); release(false); await tick(); message("close", 4); await tick(); assert.equal(calls, 2); control.dispose();
});

test("parent disconnect still uses the child's ordinary close guard and disposing stops further control", async () => {
  const host = new EventEmitter(); host.pid = 9000; host.connected = false; let closes = 0;
  const control = installSandboxChildControl({ bootstrap: { id: "owned", profile: "profile", vault: "vault" }, getWindow: () => null, background: true, endpoint: "http://127.0.0.1:1", dotnetPid: 9001, processHost: host, close: async () => { closes++; return false; } });
  host.emit("disconnect"); await tick(); assert.equal(closes, 1); control.dispose(); host.emit("disconnect"); await tick(); assert.equal(closes, 1);
});

test("Sandbox Open from an existing sandbox reuses that window without recursive profiles or child processes", async () => {
  const root = await application(), own = createOwnedSandbox(root); let focuses = 0;
  const controller = createSandboxController({ root, bootstrap: own, getWindow: () => ({ isDestroyed: () => false, show() {}, focus() { focuses++; } }), spawnChild() { assert.fail("Must not recursively spawn another sandbox"); } });
  const result = await controller.open(); assert.equal(result.alreadySandbox, true); assert.equal(result.vault, own.vault); assert.equal(focuses, 1); assert.equal(await controller.close(), null);
  const hidden = createSandboxController({ root, bootstrap: own, smoke: true, getWindow() { assert.fail("Hidden reuse must not even request native focus"); } }); await hidden.open(); await removeOwnedSandbox(root, own);
});

const diagnostic = (id = "final", message = "Late teardown fixture") => ({ schemaVersion: 1, id, source: "host", timestamp: "2026-11-29T00:00:00.000Z", error: { name: "Fixture", message, stack: "Fixture: " + message } });
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

test("the final log is read after actual close, including an empty log created only during late teardown", async () => {
  const f = await fixture({ writeErrorLog: false }), opening = f.controller.open(); f.ready(); const own = await opening;
  assert.equal(own.errorLogAudit, null); await assert.rejects(stat(own.errorLogPath), { code: "ENOENT" });
  const closing = f.controller.close(); await writeFile(own.errorLogPath, ""); f.children[0].finish(); const result = await closing, audit = result.errorLogAudit;
  assert.equal(audit.status, "passed"); assert.equal(audit.path, own.errorLogPath); assert.equal(audit.bytes, 0); assert.equal(audit.sha256, sha(Buffer.alloc(0))); assert.equal(audit.recordCount, 0); assert.deepEqual(audit.records, []); assert.equal(audit.includesFinalTeardown, true); assert.equal(audit.truncated, false); assert.equal(result.cleanup, "removed"); await assert.rejects(stat(own.directory), { code: "ENOENT" });
});

test("a late teardown error survives returned metadata after the temporary log/profile have been removed", async () => {
  const f = await fixture(), opening = f.controller.open(); f.ready(); const own = await opening, child = f.children[0]; let settled = false;
  const closing = f.controller.close().then(value => { settled = true; return value; }), request = child.sent.at(-1); child.emit("message", { ...request, operation: "close-result", closed: true }); await tick(); assert.equal(settled, false);
  const record = diagnostic(), bytes = Buffer.from(JSON.stringify(record) + "\n"); await writeFile(own.errorLogPath, bytes); child.finish(); const result = await closing, audit = result.errorLogAudit;
  assert.equal(audit.status, "records-present"); assert.equal(audit.includesFinalTeardown, true); assert.equal(audit.bytes, bytes.length); assert.equal(audit.sha256, sha(bytes)); assert.equal(audit.recordCount, 1); assert.equal(audit.parsedRecordCount, 1); assert.deepEqual(audit.records, [record]); assert.equal(audit.truncated, false); assert.equal(result.cleanup, "removed"); await assert.rejects(stat(own.errorLogPath), { code: "ENOENT" });
  audit.records[0].error.message = "changed caller copy"; assert.equal(f.controller.status().sessions[0].errorLogAudit.records[0].error.message, record.error.message);
});

test("missing, malformed, invalid-UTF8 and oversized final logs never claim cleanliness and retain their owned files", async () => {
  const cases = [
    { bytes: null, reason: /missing/, size: null, digest: null },
    { bytes: Buffer.from(JSON.stringify(diagnostic("prefix")) + "\n{broken\n"), reason: /invalid JSONL/, prefix: 1 },
    { bytes: Buffer.from([0xff, 10]), reason: /UTF-8/ },
    { bytes: Buffer.alloc(4 * 1024 * 1024 + 1, 120), reason: /bounded audit size/, digest: null, truncated: true },
  ];
  for (const item of cases) {
    const f = await fixture({ writeErrorLog: false }), opening = f.controller.open(); f.ready(); const own = await opening;
    if (item.bytes !== null) { await writeFile(own.errorLogPath, item.bytes); }
    const closing = f.controller.close(); f.children[0].finish(); const result = await closing, audit = result.errorLogAudit;
    assert.equal(audit.status, "unverified"); assert.equal(audit.includesFinalTeardown, true); assert.equal(audit.recordCount, null); assert.match(audit.error, item.reason); assert.equal(result.cleanup, "retained"); assert.equal((await stat(own.directory)).isDirectory(), true);
    assert.equal(audit.bytes, item.bytes?.length ?? null); assert.equal(audit.sha256, item.digest === null ? null : sha(item.bytes)); assert.equal(audit.parsedRecordCount, item.prefix ?? 0); assert.equal(audit.records.length, item.prefix ?? 0); assert.equal(audit.truncated, item.truncated ?? false);
    if (item.bytes !== null) { assert.deepEqual(await readFile(own.errorLogPath), item.bytes); }
  }
});

test("the final-log audit rejects redirected ancestors without reading an outside file or deleting the sandbox", async () => {
  const f = await fixture(), opening = f.controller.open(); f.ready(); const own = await opening, logs = dirname(own.errorLogPath), outside = join(f.root, "outside-log");
  assert.equal(dirname(logs), own.profile); await rm(logs, { recursive: true }); await mkdir(outside); await writeFile(join(outside, "errors.jsonl"), "outside content must not be read"); await symlink(outside, logs, process.platform === "win32" ? "junction" : "dir");
  const closing = f.controller.close(); f.children[0].finish(); const result = await closing, audit = result.errorLogAudit;
  assert.equal(audit.status, "unverified"); assert.equal(audit.bytes, null); assert.equal(audit.sha256, null); assert.deepEqual(audit.records, []); assert.equal(result.cleanup, "retained"); assert.equal(await readFile(join(outside, "errors.jsonl"), "utf8"), "outside content must not be read"); await unlink(logs);
});

test("returned final-log records obey byte/count budgets, retain full-file identity and preserve omitted diagnostics on disk", async () => {
  for (const records of [Array.from({ length: 129 }, (_, i) => diagnostic("row-" + i)), [diagnostic("large", "x".repeat(600000))]]) {
    const f = await fixture(), opening = f.controller.open(); f.ready(); const own = await opening, bytes = Buffer.from(records.map(value => JSON.stringify(value)).join("\n") + "\n"); await writeFile(own.errorLogPath, bytes);
    const closing = f.controller.close(); f.children[0].finish(); const result = await closing, audit = result.errorLogAudit;
    assert.equal(audit.status, "records-present"); assert.equal(audit.recordCount, records.length); assert.equal(audit.parsedRecordCount, records.length); assert.equal(audit.bytes, bytes.length); assert.equal(audit.sha256, sha(bytes)); assert.equal(audit.truncated, true); assert.equal(audit.omittedRecords, records.length - audit.records.length); assert.ok(audit.records.length <= 128); assert.ok(Buffer.byteLength(audit.records.map(value => JSON.stringify(value)).join("")) <= 1024 * 1024); assert.equal(result.cleanup, "retained"); assert.deepEqual(await readFile(own.errorLogPath), bytes);
  }
});

test("an external runtime owns Sandbox storage and bootstrap even when the code root is a virtual app.asar", async () => {
  const holder = await application(), root = join(holder, "read-only-install", "app.asar"), runtimeRoot = join(holder, "writable-data", "runtime");
  const owned = createOwnedSandbox(root, { runtimeRoot }), argv = ["--sandbox=" + owned.directory, "--vault=" + owned.vault], env = { SLOPSIDIAN_SANDBOX_TOKEN: owned.token, SLOPSIDIAN_DATA_DIR: runtimeRoot };
  assert.equal(dirname(owned.directory), join(runtimeRoot, "sandboxes")); assert.equal(owned.application, root); assert.equal(owned.runtimeRoot, runtimeRoot); await assert.rejects(stat(join(holder, "read-only-install")), { code: "ENOENT" });
  assert.deepEqual(readSandboxBootstrap({ root, runtimeRoot, argv, env }), owned);
  assert.throws(() => readSandboxBootstrap({ root: join(holder, "other-app.asar"), runtimeRoot, argv, env }), /ownership/); assert.throws(() => readSandboxBootstrap({ root, runtimeRoot: holder, argv, env }), /conflicts/);
  await assert.rejects(removeOwnedSandbox(root, owned), /outside/); assert.equal((await stat(owned.vault)).isDirectory(), true);
  await removeOwnedSandbox(root, owned, { runtimeRoot }); await assert.rejects(stat(owned.directory), { code: "ENOENT" }); await assert.rejects(stat(join(holder, "read-only-install")), { code: "ENOENT" });
});

test("the independent child keeps its code entry and executable cwd while profile, logs and cleanup use writable runtime storage", async () => {
  const holder = await application(), installation = join(holder, "installation"), runtimeRoot = join(holder, "writable-data"); await mkdir(installation);
  const root = join(installation, "app.asar"), executable = join(installation, "Slopsidian.exe"), source = Buffer.from("unchanged packaged source"), binary = Buffer.from("unchanged executable fixture"); await writeFile(root, source); await writeFile(executable, binary);
  let call; const child = new Child(), controller = createSandboxController({ root, runtimeRoot, executable, smoke: true, env: { SLOPSIDIAN_DATA_DIR: runtimeRoot, PATH: "runtime-tools" }, spawnChild(command, args, config) { call = { command, args, config }; return child; } });
  const opening = controller.open(), owned = readSandboxBootstrap({ root, runtimeRoot, argv: call.args, env: call.config.env });
  assert.equal(call.command, executable); assert.equal(call.args[0], root); assert.equal(call.config.cwd, installation); assert.equal(call.config.env.SLOPSIDIAN_DATA_DIR, runtimeRoot); assert.equal(call.config.env.SLOPSIDIAN_SMOKE_FOREGROUND, "0"); assert.equal(dirname(owned.directory), join(runtimeRoot, "sandboxes"));
  const log = join(owned.profile, "logs/errors.jsonl"); await mkdir(dirname(log)); await writeFile(log, ""); child.stdout.write("ERROR_LOG " + log + "\n");
  child.emit("message", { channel: CHANNEL, operation: "ready", id: owned.id, electronPid: child.pid, dotnetPid: child.pid + 100, endpoint: "http://127.0.0.1:55551", profile: owned.profile, vault: owned.vault });
  const ready = await opening; assert.equal(ready.applicationRoot, root); assert.equal(ready.runtimeRoot, runtimeRoot);
  const closing = controller.close(); child.finish(); const result = await closing; assert.equal(result.cleanup, "removed"); assert.equal(result.errorLogAudit.status, "passed"); await assert.rejects(stat(owned.directory), { code: "ENOENT" });
  assert.deepEqual(await readFile(root), source); assert.deepEqual(await readFile(executable), binary); assert.deepEqual((await readdir(installation)).sort(), ["Slopsidian.exe", "app.asar"].sort());
});

test("conflicting data-root environment and redirected missing runtime parents refuse before launch or outside writes", async () => {
  const holder = await application(), root = join(holder, "application.asar"), runtimeRoot = join(holder, "data");
  const controller = createSandboxController({ root, runtimeRoot, env: { SLOPSIDIAN_DATA_DIR: join(holder, "different-data") }, spawnChild() { assert.fail("Conflicting storage must refuse before spawning"); } });
  await assert.rejects(controller.open(), /conflicts/); await assert.rejects(stat(runtimeRoot), { code: "ENOENT" }); assert.equal(readSandboxBootstrap({ root, runtimeRoot, argv: [], env: { SLOPSIDIAN_DATA_DIR: "relative" } }), null); assert.throws(() => createOwnedSandbox(root, { runtimeRoot: "relative" }), /absolute/);
  const outside = join(holder, "outside-runtime"), redirect = join(holder, "redirected-runtime"); await mkdir(outside); await symlink(outside, redirect, process.platform === "win32" ? "junction" : "dir");
  assert.throws(() => createOwnedSandbox(root, { runtimeRoot: join(redirect, "not-created") }), /redirected/); await assert.rejects(stat(join(outside, "not-created")), { code: "ENOENT" }); await unlink(redirect);
});
