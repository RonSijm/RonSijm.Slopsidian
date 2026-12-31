import assert from "node:assert/strict";
import test from "node:test";
import { discriminateShutdown, parseKernelJson } from "./shutdown-discriminator.mjs";
const sourceFingerprint = "test-owned-epoch", nonce = "owned-nonce", base = "2026-12-30T12:00:00.000Z";
const fileTime = milliseconds => ((BigInt(Date.parse(base) + milliseconds) + 11644473600000n) * 10000n).toString();
function fixture() {
  const names = ["renderer-prepare-start", "renderer-prepare-complete", "window-close-allowed", "window-closed", "backend-stop-request", "backend-node-exit", "backend-drained-app-quit-request", "app-quit-event"];
  const rows = names.map((stage, index) => ({ stage, nonce, pid: 101, monotonicMs: index * 10, utc: new Date(Date.parse(base) + index * 10).toISOString(), ...(["backend-stop-request", "backend-node-exit"].includes(stage) ? { backendPid: 102 } : {}), ...(stage === "backend-node-exit" ? { code: 0, signal: null } : {}) }));
  const actors = [{ pid: 101, roles: ["launcher"] }, { pid: 102, roles: ["backend"] }].map(actor => ({ ...actor, createdFileTime: fileTime(-1000), createdUtc: new Date(Date.parse(base) - 1000).toISOString(), exitFileTime: fileTime(actor.pid === 101 ? 90 : 49), exited: true, exitCode: 0 }));
  return { session: { pid: 101, status: "passed", exit: { exitCode: 0, signal: null }, shutdown: { exited: true, forced: false, deadlineMs: 10000, elapsedMs: 100 } }, timeline: { nonce, sourceFingerprint, ready: { actors: structuredClone(actors) }, events: [{ kind: "normal-close-request", utc: base }] }, kernel: { status: "all-owned-kernel-handles-signalled", nonce, sourceFingerprint, actors }, hostLog: rows.map(row => "SHUTDOWN_STAGE " + JSON.stringify(row)).join("\n") };
}
const truncate = (value, last) => { const lines = value.hostLog.split("\n"), index = lines.findIndex(line => JSON.parse(line.slice(15)).stage === last); value.hostLog = lines.slice(0, index + 1).join("\n"); return value; };
const failed = () => { const value = fixture(); value.session.status = "failed"; value.session.error = "10-second normal-exit gate"; delete value.session.shutdown; return value; };

test("raw numeric FILETIME remains exact beyond JavaScript safe integer; v2 strings stay identical", () => {
  const value = parseKernelJson('{"createdFileTime":134431396202155417,"exitFileTime":134431396247621872,"pid":42}');
  assert.equal(value.createdFileTime, "134431396202155417"); assert.equal(value.exitFileTime, "134431396247621872"); assert.equal(value.pid, 42);
  assert.deepEqual(parseKernelJson(JSON.stringify(value)), value);
});
test("an observed successful exit cannot establish a fix or underlying cause", () => {
  const result = discriminateShutdown(fixture()); assert.equal(result.normalExitVerified, true); assert.equal(result.fixed, false); assert.equal(result.causeEstablished, false); assert.equal(result.phaseMilliseconds.backendRequestToNodeExit, 10);
});
test("the original uninstrumented failure stays unresolved rather than inheriting a later successful discriminator", () => {
  assert.deepEqual(discriminateShutdown({ session: { status: "failed" }, hostLog: "Application is shutting down...\n" }), { status: "unresolved", observedPhase: "missing-stage-discriminator", causeEstablished: false, fixed: false, normalExitVerified: false });
});
test("a slow actual backend kernel exit is distinguished from a missing Node exit event", () => {
  const value = truncate(failed(), "backend-stop-request"); value.kernel.actors[1].exitFileTime = fileTime(12000);
  assert.equal(discriminateShutdown(value).observedPhase, "backend-kernel-exit-after-normal-deadline");
  value.kernel.actors[1].exitFileTime = fileTime(100); assert.equal(discriminateShutdown(value).observedPhase, "backend-exit-event-unconfirmed");
});
test("confirmed backend exit and app quit request distinguish a late launcher kernel exit", () => {
  const value = failed(); value.kernel.actors[0].exitFileTime = fileTime(12000);
  assert.equal(discriminateShutdown(value).observedPhase, "launcher-kernel-exit-after-normal-deadline");
});
test("a still-open prepared window cannot be blamed on backend draining", () => {
  assert.equal(discriminateShutdown(truncate(failed(), "window-close-allowed")).observedPhase, "window-close-unconfirmed");
});
test("foreign nonces and reused PIDs with a different creation identity are rejected", () => {
  const value = fixture(); value.kernel.nonce = "foreign"; assert.throws(() => discriminateShutdown(value));
  const reused = fixture(); reused.timeline.ready.actors[1].createdUtc = base; assert.throws(() => discriminateShutdown(reused));
});
test("force cleanup, incomplete stages or nonzero actual kernel exit cannot become normal success", () => {
  const forced = fixture(); forced.session.shutdown.forced = true; assert.equal(discriminateShutdown(forced).normalExitVerified, false);
  assert.throws(() => discriminateShutdown(truncate(fixture(), "window-closed")));
  const abnormal = fixture(); abnormal.kernel.actors[1].exitCode = 1; assert.throws(() => discriminateShutdown(abnormal));
});
