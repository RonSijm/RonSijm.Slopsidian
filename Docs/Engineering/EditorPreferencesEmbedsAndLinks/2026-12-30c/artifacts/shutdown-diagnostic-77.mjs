import assert from "node:assert/strict";

/** Preserve raw Win32 FILETIME integers from v1 JSON before JavaScript can round them. */
export function parseKernelJson(text) {
  return JSON.parse(text, (key, value, context) => /FileTime$/.test(key) && typeof value === "number" && /^[0-9]+$/.test(context?.source ?? "") ? context.source : value);
}

/** Identify an observed phase, never infer an underlying cause or repair from a successful repeat. */
export function discriminateShutdown({ session, hostLog, timeline, kernel }) {
  const stages = hostLog.split(/\r?\n/).filter(line => line.startsWith("SHUTDOWN_STAGE ")).map(line => JSON.parse(line.slice(15)));
  if (!stages.length) return { status: "unresolved", observedPhase: "missing-stage-discriminator", causeEstablished: false, fixed: false, normalExitVerified: false };
  assert.ok(timeline?.nonce && Number.isInteger(session.pid));
  for (const stage of stages) { assert.equal(stage.nonce, timeline.nonce, "Every stage belongs to the exact owned nonce"); assert.equal(stage.pid, session.pid); assert.ok(Number.isFinite(stage.monotonicMs)); }
  assert.equal(kernel.nonce, timeline.nonce); assert.equal(kernel.sourceFingerprint, timeline.sourceFingerprint);
  const launcher = kernel.actors.find(actor => actor.roles.includes("launcher")), backend = kernel.actors.find(actor => actor.roles.includes("backend"));
  assert.ok(launcher && backend); assert.equal(launcher.pid, session.pid);
  for (const actor of kernel.actors) {
    assert.ok(typeof actor.createdFileTime === "string" && /^\d+$/.test(actor.createdFileTime) && BigInt(actor.createdFileTime) > 0n);
    assert.ok(Number.isFinite(Date.parse(actor.createdUtc)));
    if (actor.exitFileTime !== null) assert.ok(typeof actor.exitFileTime === "string" && BigInt(actor.exitFileTime) > BigInt(actor.createdFileTime));
    const ready = timeline.ready.actors.find(row => row.pid === actor.pid);
    assert.ok(ready); assert.equal(ready.createdUtc, actor.createdUtc, "Kernel creation identity is stable across observation");
  }
  const first = name => stages.find(stage => stage.stage === name), time = (start, end) => first(start) && first(end) ? first(end).monotonicMs - first(start).monotonicMs : null;
  const backendExited = first("backend-node-exit"), request = first("backend-stop-request");
  if (request) assert.equal(request.backendPid, backend.pid);
  if (backendExited) { assert.equal(backendExited.backendPid, backend.pid); assert.equal(backendExited.code, backend.exitCode); assert.equal(backendExited.signal, null); }
  const normal = session.status === "passed" && session.shutdown?.exited === true && session.shutdown.forced === false && session.shutdown.deadlineMs === 10000 && session.shutdown.elapsedMs <= 10000 && session.exit?.exitCode === 0 && session.exit.signal === null;
  let observedPhase = "missing-stage-discriminator";
  if (normal) {
    assert.equal(kernel.status, "all-owned-kernel-handles-signalled");
    for (const actor of kernel.actors) { assert.equal(actor.exited, true); assert.equal(actor.exitCode, 0); assert.ok(actor.exitFileTime); }
    assert.ok(first("renderer-prepare-complete") && first("window-closed") && backendExited && first("backend-drained-app-quit-request") && first("app-quit-event"));
    assert.ok(time("window-closed", "backend-node-exit") >= 0 && time("backend-node-exit", "backend-drained-app-quit-request") >= 0);
    observedPhase = "all-observed-phases-completed-within-normal-budget";
  } else {
    const close = timeline.events.find(event => event.kind === "normal-close-request"), deadline = close ? Date.parse(close.utc) + 10000 : null;
    const exitUtc = actor => actor.exitFileTime ? Number(BigInt(actor.exitFileTime) / 10000n - 11644473600000n) : null;
    if (!first("renderer-prepare-complete")) observedPhase = "renderer-preparation-unconfirmed";
    else if (!first("window-closed")) observedPhase = "window-close-unconfirmed";
    else if (!request) observedPhase = "between-window-close-and-backend-request";
    else if (deadline !== null && (!backend.exited || exitUtc(backend) > deadline)) observedPhase = "backend-kernel-exit-after-normal-deadline";
    else if (!backendExited) observedPhase = "backend-exit-event-unconfirmed";
    else if (!first("backend-drained-app-quit-request")) observedPhase = "between-backend-event-and-app-quit";
    else if (deadline !== null && (!launcher.exited || exitUtc(launcher) > deadline)) observedPhase = "launcher-kernel-exit-after-normal-deadline";
    else observedPhase = "normal-exit-gate-failed-with-incomplete-stage-evidence";
  }
  return { status: normal ? "diagnostic-normal-exit" : "unresolved", observedPhase, causeEstablished: false, fixed: false, normalExitVerified: normal, nonce: timeline.nonce, launcherPid: launcher.pid, backendPid: backend.pid, kernelActors: kernel.actors.length,
    phaseMilliseconds: { rendererPrepare: time("renderer-prepare-start", "renderer-prepare-complete"), windowClose: time("window-close-allowed", "window-closed"), backendRequestToNodeExit: time("backend-stop-request", "backend-node-exit"), backendNodeExitToQuitRequest: time("backend-node-exit", "backend-drained-app-quit-request"), quitRequestToAppQuitEvent: time("backend-drained-app-quit-request", "app-quit-event") },
    scope: "Observed stage and retained-process identity only. A passing diagnostic does not establish a fix for the original C3 failure." };
}
