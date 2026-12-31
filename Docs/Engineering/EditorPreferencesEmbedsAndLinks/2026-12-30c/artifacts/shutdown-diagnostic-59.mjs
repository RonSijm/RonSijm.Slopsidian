import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, writeFile, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export async function beginKernelTrace(session, output, sourceFingerprint, nonce) {
  const hash = bytes => createHash("sha256").update(bytes).digest("hex"), observer = join(import.meta.dirname, "kernel-exit-observer-v2/bin/Release/net10.0/KernelExitObserver.dll");
  const paths = [import.meta.filename, observer, join(import.meta.dirname, "kernel-exit-observer-v2/Program.cs"), join(import.meta.dirname, "kernel-exit-observer-v2/KernelExitObserver.csproj")];
  const helpers = await Promise.all(paths.map(async path => ({ path, sha256: hash(await readFile(path)) })));
  await copyFile(import.meta.filename, join(output, "executed-kernel-exit-trace.mjs"));
  await copyFile(paths[2], join(output, "executed-KernelExitObserver.cs")); await copyFile(paths[3], join(output, "executed-KernelExitObserver.csproj"));
  const info = await session.browser.send("SystemInfo.getProcessInfo"), log = await readFile(join(output, "session/host-live.log"), "utf8");
  const backend = Number(log.match(/^DOTNET_HOST_PID (\d+)\r?$/m)?.[1]);
  assert.ok(Number.isInteger(backend) && backend > 0);
  const actors = new Map();
  const add = (pid, role) => { pid = Number(pid); assert.ok(Number.isInteger(pid) && pid > 0); const actor = actors.get(pid) ?? { pid, roles: [] }; if (!actor.roles.includes(role)) actor.roles.push(role); actors.set(pid, actor); };
  add(session.child.pid, "launcher"); add(backend, "backend"); for (const actor of info.processInfo) add(actor.id, "cdp-" + actor.type);
  const spec = { sourceFingerprint, nonce, actors: [...actors.values()] };
  await writeFile(join(output, "kernel-observer-spec.json"), JSON.stringify(spec, null, 2) + "\n", { flag: "wx" });
  const dotnetRoot = resolve(import.meta.dirname, "../.runtime/dotnet"), dotnet = join(dotnetRoot, "dotnet.exe");
  const watcher = spawn(dotnet, [observer, join(output, "kernel-observer-spec.json"), output], { windowsHide: true, env: { ...process.env, DOTNET_ROOT: dotnetRoot }, stdio: ["ignore", "pipe", "pipe"] });
  let text = "", exit, spawnError; const terminal = new Promise(resolve => { watcher.once("exit", (code, signal) => { exit = { code, signal }; }); watcher.once("close", resolve); watcher.once("error", error => { spawnError = String(error); resolve(); }); });
  for (const stream of [watcher.stdout, watcher.stderr]) stream.on("data", bytes => { text += bytes; });
  let ready;
  for (const deadline = performance.now() + 10000; performance.now() < deadline;) {
    if (exit || spawnError) throw Error("Kernel observer did not initialize: " + JSON.stringify({ exit, spawnError, text }));
    try { ready = JSON.parse(await readFile(join(output, "kernel-observer-ready.json"), "utf8")); break; } catch (error) { if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error; }
    await delay(25);
  }
  assert.equal(ready?.status, "observing"); assert.equal(ready.nonce, nonce);
  for (const role of ["launcher", "backend"]) assert.ok(ready.actors.some(actor => actor.roles.includes(role) && Number.isFinite(Date.parse(actor.createdUtc)) && typeof actor.createdFileTime === "string" && BigInt(actor.createdFileTime) > 0n), "Exact retained kernel identity required for " + role);
  const timeline = { sourceFingerprint, nonce, observerPid: watcher.pid, ready, helpers, clock: "Node performance.now milliseconds; kernel observer has its own stopwatch and UTC", attachStage: "before actual adapter/configuration workflow; never between final capture and close", events: [] };
  const record = value => timeline.events.push({ ...value, atMs: performance.now(), utc: new Date().toISOString() });
  const observeLog = stream => {
    let buffered = "";
    const listener = bytes => { buffered += bytes.toString(); const lines = buffered.split(/\r?\n/); buffered = lines.pop(); for (const line of lines) if (/^SHUTDOWN_STAGE |^SMOKE_WINDOW_STATE |Application is shutting down|did not stop gracefully/.test(line)) record({ kind: "owned-host-log", line }); };
    stream.on("data", listener); return () => stream.removeListener("data", listener);
  };
  const removeLogs = [observeLog(session.child.stdout), observeLog(session.child.stderr)];
  session.child.once("exit", (code, signal) => record({ kind: "launcher-node-exit", code, signal }));
  let finishing;
  return {
    closeRequested() { record({ kind: "normal-close-request" }); },
    finish(result) {
      if (finishing) return finishing;
      finishing = (async () => {
        record({ kind: "close-helper-returned", result });
        let timer;
        try { await Promise.race([terminal, new Promise((_, no) => { timer = setTimeout(() => no(Error("Kernel observer exceeded its independent 35-second observation budget")), 40000); })]); }
        finally { clearTimeout(timer); }
        await writeFile(join(output, "kernel-observer.log"), text);
        timeline.observerExit = exit ?? null; timeline.observerSpawnError = spawnError ?? null;
        timeline.summary = JSON.parse(await readFile(join(output, "kernel-observer-summary.json"), "utf8"));
        for (const remove of removeLogs) remove();
        for (const helper of helpers) assert.equal(hash(await readFile(helper.path)), helper.sha256, "Diagnostic helper unchanged during observation");
        await writeFile(join(output, "native-shutdown-timeline.json"), JSON.stringify(timeline, null, 2) + "\n", { flag: "wx" });
        assert.deepEqual(exit, { code: 0, signal: null }); assert.equal(timeline.summary.status, "all-owned-kernel-handles-signalled");
        return timeline;
      })();
      return finishing;
    },
  };
}
