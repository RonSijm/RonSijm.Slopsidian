import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, writeFile, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export async function beginNativeExitTrace(session, output, sourceFingerprint) {
  const hash = bytes => createHash("sha256").update(bytes).digest("hex"), observer = join(import.meta.dirname, "native-exit-observer/bin/Release/net10.0/NativeExitObserver.dll");
  const helperPaths = [import.meta.filename, observer, join(import.meta.dirname, "native-exit-observer/Program.cs"), join(import.meta.dirname, "native-exit-observer/NativeExitObserver.csproj")];
  const helpers = await Promise.all(helperPaths.map(async path => ({ path, sha256: hash(await readFile(path)) })));
  await copyFile(import.meta.filename, join(output, "executed-native-exit-trace.mjs"));
  await copyFile(helperPaths[2], join(output, "executed-NativeExitObserver.cs")); await copyFile(helperPaths[3], join(output, "executed-NativeExitObserver.csproj"));
  const info = await session.browser.send("SystemInfo.getProcessInfo"), log = await readFile(join(output, "session/host-live.log"), "utf8");
  const backend = Number(log.match(/^DOTNET_HOST_PID (\d+)\r?$/m)?.[1]);
  assert.ok(Number.isInteger(backend) && backend > 0);
  const actors = new Map();
  const add = (pid, role) => { pid = Number(pid); assert.ok(Number.isInteger(pid) && pid > 0); const actor = actors.get(pid) ?? { pid, roles: [] }; if (!actor.roles.includes(role)) actor.roles.push(role); actors.set(pid, actor); };
  add(session.child.pid, "launcher"); add(backend, "backend"); for (const actor of info.processInfo) add(actor.id, "cdp-" + actor.type);
  const spec = { sourceFingerprint, actors: [...actors.values()] };
  await writeFile(join(output, "process-observer-spec.json"), JSON.stringify(spec, null, 2) + "\n", { flag: "wx" });
  const dotnetRoot = resolve(import.meta.dirname, "../../../.runtime/dotnet"), dotnet = join(dotnetRoot, "dotnet.exe");
  const watcher = spawn(dotnet, [observer, join(output, "process-observer-spec.json"), output], { windowsHide: true, env: { ...process.env, DOTNET_ROOT: dotnetRoot }, stdio: ["ignore", "pipe", "pipe"] });
  let text = "", exit, spawnError; const terminal = new Promise(resolve => { watcher.once("exit", (code, signal) => { exit = { code, signal }; }); watcher.once("close", resolve); watcher.once("error", error => { spawnError = String(error); resolve(); }); });
  for (const stream of [watcher.stdout, watcher.stderr]) stream.on("data", bytes => { text += bytes; });
  let ready;
  for (const deadline = performance.now() + 10000; performance.now() < deadline;) {
    if (exit || spawnError) throw Error("Process observer did not initialize: " + JSON.stringify({ exit, spawnError, text }));
    try { ready = JSON.parse(await readFile(join(output, "process-observer-ready.json"), "utf8")); break; } catch (error) { if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error; }
    await delay(50);
  }
  assert.equal(ready?.status, "observing");
  for (const role of ["launcher", "backend"]) assert.ok(ready.actors.some(actor => actor.roles.includes(role) && Number.isFinite(Date.parse(actor.createdUtc))), "Exact kernel identity required for " + role);
  const timeline = { sourceFingerprint, observerPid: watcher.pid, ready, helpers, clock: "Node performance.now milliseconds; Windows observer has its own stopwatch and UTC", events: [] };
  const record = value => timeline.events.push({ ...value, atMs: performance.now(), utc: new Date().toISOString() });
  const observeLog = stream => {
    let buffered = "";
    const listener = bytes => { buffered += bytes.toString(); const lines = buffered.split(/\r?\n/); buffered = lines.pop(); for (const line of lines) if (/^SMOKE_WINDOW_STATE |Application is shutting down|did not stop gracefully/.test(line)) record({ kind: "owned-host-log", line }); };
    stream.on("data", listener); return () => stream.removeListener("data", listener);
  };
  const removeLogs = [observeLog(session.child.stdout), observeLog(session.child.stderr)];
  session.child.once("exit", (code, signal) => timeline.events.push({ kind: "launcher-node-exit", atMs: performance.now(), utc: new Date().toISOString(), code, signal }));
  return {
    closeRequested() { timeline.events.push({ kind: "normal-close-request", atMs: performance.now(), utc: new Date().toISOString() }); },
    async finish(result) {
      timeline.events.push({ kind: "close-helper-returned", atMs: performance.now(), utc: new Date().toISOString(), result });
      let timer;
      try { await Promise.race([terminal, new Promise((_, no) => { timer = setTimeout(() => no(Error("Owned process observer did not terminate within its independent 35-second observation budget")), 40000); })]); }
      finally { clearTimeout(timer); }
      await writeFile(join(output, "process-observer.log"), text);
      timeline.observerExit = exit ?? null; timeline.observerSpawnError = spawnError ?? null;
      timeline.summary = JSON.parse(await readFile(join(output, "process-observer-summary.json"), "utf8"));
      for (const remove of removeLogs) remove();
      for (const helper of helpers) assert.equal(hash(await readFile(helper.path)), helper.sha256, "Diagnostic helper unchanged during observation");
      await writeFile(join(output, "native-shutdown-timeline.json"), JSON.stringify(timeline, null, 2) + "\n", { flag: "wx" });
      assert.deepEqual(exit, { code: 0, signal: null }); assert.equal(timeline.summary.status, "all-owned-kernel-handles-exited");
      return timeline;
    },
  };
}
