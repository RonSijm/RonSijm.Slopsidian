import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
const require = createRequire(import.meta.url);
const quit = require("../tools/web-smoke-quit.cjs"), tracing = require("../tools/web-smoke-quit-trace.cjs");
const { assertCleanExit, acknowledgedQuit } = quit;
const { PREFIX, createQuitTrace, readQuitTrace } = tracing;

function fixture() {
  let tick = 0, output = "", windows = [{ id: 1, destroyed: false, visible: false, focused: false }], contents = [{ id: 1, type: "offscreen" }];
  const trace = createQuitTrace({ nonce: "run-1", write: text => output += text, snapshot: () => ({ windows, contents }), clock: () => tick++, now: () => "2026-12-28T00:00:00.000Z" });
  return { trace, read: () => readQuitTrace(output, "run-1"), output: () => output,
    closed() { windows = []; }, destroyed() { contents = []; } };
}

test("pre-request window destruction is not confused with an accepted quit", () => {
  const f = fixture(); f.trace.record("window-closed");
  assert.equal(f.output(), ""); assert.equal(f.read().status, "missing");
  f.trace.begin(); assert.deepEqual(f.read().records.map(r => r.phase), ["request-accepted"]);
});

test("ACK flushing, exit entry, JS exit and remaining native contents stay distinct", () => {
  const f = fixture(); f.trace.begin(); f.trace.record("ack-flushed"); f.trace.record("app-exit-requested", { code: 0 });
  f.closed(); f.trace.record("window-closed", { windowId: 1 }); f.trace.record("process-exit", { code: 0 }); f.trace.record("app-quit", { code: 0 }); f.trace.record("app-exit-returned", { code: 0 });
  f.destroyed(); f.trace.record("contents-destroyed", { contentsId: 1 });
  const { records } = f.read();
  assert.deepEqual(records.map(r => r.phase), ["request-accepted", "ack-flushed", "app-exit-requested", "window-closed", "process-exit", "app-quit", "app-exit-returned", "contents-destroyed"]);
  assert.deepEqual(records[0].windows.map(w => w.id), [1]); assert.deepEqual(records[3].windows, []);
  assert.deepEqual(records[4].contents, [{ id: 1, type: "offscreen" }]); assert.deepEqual(records.at(-1).contents, []);
  assert.equal(records[4].code, 0); assert.ok(records.every((r, i) => r.sequence === i + 1 && (!i || r.elapsedMs >= records[i - 1].elapsedMs)));
});

test("even a complete code-zero JS lifecycle cannot turn an actually forced process exit into success", () => {
  const f = fixture(); f.trace.begin(); for (const phase of ["ack-flushed", "app-exit-requested", "process-exit", "app-quit", "app-exit-returned"]) f.trace.record(phase, { code: 0 });
  assert.equal(f.read().status, "recorded");
  assert.throws(() => assertCleanExit({ exitCode: null, signal: "SIGTERM", forced: true }), /did not exit cleanly/);
  assert.throws(() => assertCleanExit({ exitCode: 0, signal: null, forced: true }), /did not exit cleanly/);
});

test("retained partial traces identify the last observed stage without manufacturing successful exit", () => {
  const f = fixture(); f.trace.begin(); f.trace.record("ack-flushed");
  const partial = f.read(); assert.equal(partial.lastPhase, "ack-flushed");
  assert.equal(partial.records.some(r => r.phase === "process-exit"), false); assert.equal(Object.hasOwn(partial, "exited"), false);
});

test("run binding, ordering, timestamps, elapsed time and malformed records are validated", () => {
  const f = fixture(); f.trace.begin(); f.trace.record("ack-flushed"); const { records } = f.read();
  const encode = rows => rows.map(r => PREFIX + JSON.stringify(r)).join("\n") + "\n";
  assert.throws(() => readQuitTrace(f.output(), "another-run"), /Invalid/);
  for (const change of [r => r.sequence++, r => r.schemaVersion++, r => r.phase = "os-exit-success", r => r.at = "invalid", r => r.elapsedMs = -1, r => r.windows = null, r => r.contents = null]) {
    const altered = structuredClone(records); change(altered[1]); assert.throws(() => readQuitTrace(encode(altered), "run-1"), /Invalid/);
  }
  assert.throws(() => readQuitTrace(PREFIX + "{bad\n", "run-1"), SyntaxError);
  assert.equal(readQuitTrace("ordinary\nWEB_QUIT_ACK run-1\n", "run-1").status, "missing");
});

test("a missing nonce cannot start an acknowledged trace and diagnostics never invent a quit stage", () => {
  const trace = createQuitTrace({ write: () => assert.fail("no accepted request"), snapshot: () => ({ windows: [], contents: [] }) });
  assert.throws(() => trace.begin(), /run nonce/);
  const f = fixture(); f.trace.begin(); assert.throws(() => f.trace.record("os-exit-success"), /Unknown/);
});

const deferred = () => { let resolve; const promise = new Promise(r => resolve = r); return { promise, resolve }; };

test("the parent records actual ACK and process events in order without replacing the existing verdict", async () => {
  const ack = deferred(), exit = deferred();
  const closing = acknowledgedQuit({ drain: async () => ({ drained: true }), sendRequest: async () => { ack.resolve(true); setImmediate(() => exit.resolve({ exitCode: 0, signal: null })); }, acked: ack.promise, exited: exit.promise, kill: () => assert.fail("normal exit"), deadlineMs: 200 });
  const result = await closing;
  assert.equal(result.acknowledged && result.exited && !result.forced, true);
  assert.equal(result.deadlineMs, 200);
  assert.deepEqual(result.timeline.map(item => item.phase), ["drain-started", "drain-finished", "request-dispatched", "acknowledged", "process-exited"]);
  assert.equal(result.timeline.at(-1).exitCode, 0); assert.equal(result.timeline.at(-1).signal, null);
  assert.ok(result.timeline.every((item, index, rows) => Number.isFinite(Date.parse(item.at)) && (!index || item.elapsedMs >= rows[index - 1].elapsedMs)));
});

test("ACK followed by no actual exit retains the original absolute deadline and forced-stop evidence", async () => {
  const ack = deferred(), exit = deferred();
  const result = await acknowledgedQuit({ drain: async () => ({ drained: true }), sendRequest: async () => ack.resolve(true), acked: ack.promise, exited: exit.promise,
    kill: async () => exit.resolve({ exitCode: null, signal: "SIGTERM" }), deadlineMs: 30 });
  assert.equal(result.acknowledged, true); assert.equal(result.exited, false); assert.equal(result.forced, true); assert.equal(result.deadlineHit, true);
  const phases = result.timeline.map(item => item.phase);
  assert.ok(phases.indexOf("deadline") > phases.indexOf("acknowledged"));
  assert.ok(phases.indexOf("process-exited") > phases.indexOf("forced-stop-started"));
  assert.equal(result.timeline.find(item => item.phase === "process-exited").signal, "SIGTERM");
});

test("a failed drain still never sends the quit request and records only owned cleanup", async () => {
  const never = new Promise(() => {});
  const result = await acknowledgedQuit({ drain: async () => ({ drained: false }), sendRequest: () => assert.fail("drain failed"), acked: never, exited: never, kill: async () => {} });
  assert.equal(result.committed, false); assert.equal(result.cleanup, "killed-after-failed-drain");
  assert.deepEqual(result.timeline.map(item => item.phase), ["drain-started", "drain-finished", "forced-stop-started", "forced-stop-finished"]);
  assert.equal(result.deadlineMs, 10000);
});

test("a false ACK cannot become acknowledgement and late promises cannot mutate returned evidence", async () => {
  const exit = deferred(), ack = deferred();
  const result = await acknowledgedQuit({ drain: async () => ({ drained: true }), sendRequest: async () => ack.resolve(false), acked: ack.promise, exited: exit.promise,
    kill: async () => {}, deadlineMs: 20 });
  assert.equal(result.acknowledged, false); assert.equal(result.forced, true);
  const saved = structuredClone(result.timeline); exit.resolve({ exitCode: null, signal: "SIGTERM" }); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(result.timeline, saved); assert.equal(result.timeline.some(item => item.phase === "acknowledged"), false);
});

const hostSource = await readFile(new URL("../tools/web-smoke-host.cjs", import.meta.url), "utf8");

// Execute the actual host source. Electron, process/stdout and clocks are declared
// native boundaries; these tests do not model Chromium teardown or OS termination.
async function hostFixture({ deferAck = false, exitMode = "normal" } = {}) {
  const site = "http://127.0.0.1:1234/", nonce = "owned-run-1", windows = [], contents = [], exits = [], options = [];
  let stdout = "", tick = 0, ackCallback;
  const app = new EventEmitter(), process = new EventEmitter();
  Object.assign(process, { pid: 123, argv: ["electron", "host.cjs", "--site=" + site, "--profile=D:/fixture/profile", "--fixture=D:/fixture", "--quit-nonce=" + nonce], env: {},
    stdin: Object.assign(new EventEmitter(), { setEncoding() {} }), stdout: { write(text, callback) { stdout += text; if (deferAck) ackCallback = callback; else callback?.(); return true; } } });
  class BrowserWindow extends EventEmitter {
    static getAllWindows() { return windows.filter(w => !w.destroyed); }
    constructor(value) {
      super(); this.id = 1; this.destroyed = false; options.push(value); windows.push(this);
      const content = this.webContents = Object.assign(new EventEmitter(), { id: 21, mainFrame: { url: site }, setWindowOpenHandler() {}, getType: () => "offscreen", debugger: { isAttached: () => false } });
      contents.push(content); app.emit("browser-window-created", {}, this);
    }
    getTitle() { return ""; } isDestroyed() { return this.destroyed; } isVisible() { return false; } isFocused() { return false; }
    loadURL() { return Promise.resolve(); }
    show() { assert.fail("hidden fixture must never show"); } focus() { assert.fail("hidden fixture must never focus"); }
  }
  Object.assign(app, { commandLine: { appendSwitch() {} }, setPath() {}, whenReady: () => Promise.resolve(),
    quit() {}, exit(code) {
      exits.push(code);
      if (exitMode === "return-only") return;
      for (const window of windows) { window.destroyed = true; window.emit("closed"); }
      process.emit("exit", code); app.emit("quit", {}, code);
      queueMicrotask(() => { for (const content of contents.splice(0)) content.emit("destroyed"); });
    } });
  const electron = { app, BrowserWindow, webContents: { getAllWebContents: () => [...contents] }, session: { defaultSession: { setPermissionCheckHandler() {}, setPermissionRequestHandler() {} } } };
  const dependencies = {
    electron, "node:path": path, "node:fs": { existsSync: () => false, writeSync(fd, text) { assert.equal(fd, 1); stdout += text; } },
    "./web-smoke-quit.cjs": quit, "./web-smoke-quit-trace.cjs": tracing,
    "../desktop/error-log.cjs": { createErrorLog: () => ({ path: "D:/fixture/profile/errors.jsonl" }), installRendererDiagnostics() {} },
    "./web-smoke-popup-policy.cjs": require("../tools/web-smoke-popup-policy.cjs"),
  };
  vm.runInNewContext(hostSource, { process, URL, console: { log: text => stdout += text + "\n", error: error => { throw error; } },
    require(name) { assert.ok(Object.hasOwn(dependencies, name), "undeclared host dependency " + name); return dependencies[name]; },
    setTimeout() { return { unref() {} }; }, performance: { now: () => tick++ } }, { filename: "actual-web-smoke-host.cjs" });
  await new Promise(resolve => setImmediate(resolve));
  const window = windows[0]; assert.ok(window);
  return { exits, options, process, window, stdout: () => stdout, read: () => tracing.readQuitTrace(stdout, nonce), flushAck: () => ackCallback(),
    request(overrides = {}) { window.webContents.emit("console-message", { message: quit.request(nonce), frame: window.webContents.mainFrame, ...overrides }); } };
}

test("the actual host does not request exit until its own ACK write callback runs", async () => {
  const f = await hostFixture({ deferAck: true }); f.request();
  assert.ok(f.stdout().includes("WEB_QUIT_ACK owned-run-1\n")); assert.deepEqual(f.exits, []);
  assert.deepEqual(f.read().records.map(r => r.phase), ["request-accepted"]);
  f.flushAck(); await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.exits, [0]);
  const records = f.read().records;
  assert.deepEqual(records.slice(0, 3).map(r => r.phase), ["request-accepted", "ack-flushed", "app-exit-requested"]);
  assert.equal(records.find(r => r.phase === "process-exit").code, 0);
  assert.deepEqual(records.find(r => r.phase === "window-closed").windows, []);
  assert.equal(records.find(r => r.phase === "contents-destroyed").contentsId, 21, "native window and webContents IDs are distinct");
  assert.equal(f.options[0].show, false); assert.equal(f.options[0].focusable, false); assert.equal(f.options[0].webPreferences.offscreen, true);
});

test("wrong nonce, unrelated output, foreign frame and wrong-origin main frame cannot start a quit trace", async () => {
  const f = await hostFixture();
  f.request({ message: "ordinary console output" });
  f.request({ message: quit.request("another-run") });
  f.request({ frame: { url: "http://127.0.0.1:1234/" } });
  f.window.webContents.mainFrame.url = "https://different.example/"; f.request();
  assert.deepEqual(f.exits, []); assert.equal(f.read().status, "missing");
  assert.ok(f.stdout().includes("WEB_QUIT_REJECTED wrong-nonce")); assert.ok(f.stdout().includes("WEB_QUIT_REJECTED not-main-frame")); assert.ok(f.stdout().includes("WEB_QUIT_REJECTED wrong-origin"));
});

test("an exit request that returns without teardown retains its exact incomplete stage", async () => {
  const f = await hostFixture({ exitMode: "return-only" }); f.request();
  assert.deepEqual(f.exits, [0]);
  assert.equal(f.read().lastPhase, "app-exit-returned"); assert.equal(f.read().records.some(r => r.phase === "process-exit"), false);
  assert.equal(f.read().records.at(-1).windows[0].id, 1);
});

test("legacy stdin shutdown remains separate and cannot manufacture nonce evidence", async () => {
  const f = await hostFixture(); f.process.stdin.emit("data", "quit");
  assert.deepEqual(f.exits, [0]); assert.equal(f.read().status, "missing");
  assert.equal(f.stdout().includes("WEB_QUIT_ACK "), false);
});
