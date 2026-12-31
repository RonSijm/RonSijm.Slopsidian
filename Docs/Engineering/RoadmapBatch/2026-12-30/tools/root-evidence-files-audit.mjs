import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { isAbsolute, relative, resolve } from "node:path";

const sha = value => createHash("sha256").update(value).digest("hex");
const requiredArray = (object, key) => { assert.ok(Object.hasOwn(object, key) && Array.isArray(object[key]), "Missing actual Files array: " + key); return object[key]; };
const detailNames = { parity: "filesParity", copy: "mixedCopyTo", move: "fileMove" };

/** Explicit adapter over retained Files smoke reports. No performanceSession,
 * host, exceptions, forced or dialog fields are manufactured for native runs.
 * descriptor: {kind:'files-smoke',host:'native'|'browser',provider:'native'|
 * 'opfs'|'readonly',case:'parity'|'copy'|'move',sourceFingerprint,file,log,
 * windows,groups}. file/log are root-bound logical inputs through store. */
export async function auditFilesSession(root, store, descriptor, embedded) {
  assert.equal(descriptor.kind, "files-smoke"); assert.ok(["native", "browser"].includes(descriptor.host));
  assert.ok(["native", "opfs", "readonly"].includes(descriptor.provider)); assert.ok(Object.hasOwn(detailNames, descriptor.case));
  assert.match(descriptor.sourceFingerprint, /^[a-f0-9]{64}$/); assert.ok(Number.isSafeInteger(descriptor.windows) && descriptor.windows > 0); assert.ok(Number.isSafeInteger(descriptor.groups) && descriptor.groups > 0);
  const file = relative(root, resolve(root, descriptor.file)).replaceAll("\\", "/"); assert.ok(file && !isAbsolute(file) && !file.startsWith("../") && !/^[a-z]:/i.test(file));
  const report = await store.json(descriptor.file, "cohorts"); assert.deepEqual(report, embedded, "Standalone raw Files report must equal its bound embedded report");
  assert.equal(report.status, "passed"); assert.equal(report.sourceFingerprint, descriptor.sourceFingerprint, "Raw Files source is required");
  const detail = report[detailNames[descriptor.case]]; assert.ok(detail); assert.equal(detail.status, "passed");
  assert.equal(requiredArray(detail, "checks").length, descriptor.groups); assert.equal(detail.initial.readOnly, descriptor.provider === "readonly");
  assert.ok(detail.cleanup && Object.keys(detail.cleanup).length); for (const value of Object.values(detail.cleanup)) { assert.equal(value, true); }
  const log = (await store.bytes(descriptor.log, "cohorts")).toString("utf8");
  if (descriptor.host === "native") {
    assert.equal(descriptor.provider, "native"); if (Object.hasOwn(report, "host")) { assert.equal(report.host, "native"); }
    assert.equal(report.exitCode, 0); assert.equal(report.exitSignal, null); assert.deepEqual(requiredArray(report, "browserErrors"), []); assert.deepEqual(requiredArray(report, "consoleErrors"), []);
    if (Object.hasOwn(report, "controlledShutdownConsoleErrors")) { assert.deepEqual(report.controlledShutdownConsoleErrors, []); }
    if (Object.hasOwn(report, "javascriptDialogs")) { assert.deepEqual(report.javascriptDialogs, []); }
    const processes = requiredArray(report, "processes"); assert.ok(processes.length);
    for (const process of processes) { for (const key of ["launcherPid", "electronPid", "dotnetPid"]) { assert.ok(Number.isSafeInteger(process[key]) && process[key] > 0); } assert.equal(process.exitCode, 0); assert.equal(process.exitSignal, null); assert.equal(process.deadlineExpired, false); if (Object.hasOwn(process, "forced")) { assert.equal(process.forced, false); } }
    assert.equal(report.windowExecution.mode, "background"); assert.equal(report.artifactStability, "verified-through-scenario");
  } else {
    assert.equal(report.host, "browser"); assert.ok(["opfs", "readonly"].includes(descriptor.provider));
    for (const key of ["exceptions", "consoleErrors", "javascriptDialogs", "badResponses", "failedLoads"]) { assert.deepEqual(requiredArray(report, key), []); }
    assert.equal(report.identities.sourceBefore, descriptor.sourceFingerprint); assert.equal(report.identities.sourceAfter, descriptor.sourceFingerprint); assert.equal(report.identities.unchanged, true); assert.deepEqual(report.identities.artifactsBefore, report.identities.artifactsAfter); assert.equal(report.identities.artifactsBefore.embeddedSourceFingerprint, descriptor.sourceFingerprint);
    const shutdown = report.browserShutdown, quit = shutdown.quit;
    assert.equal(shutdown.exitCode, 0); assert.equal(shutdown.signal, null); assert.equal(shutdown.forced, false); assert.equal(shutdown.rejected, null);
    for (const key of ["committed", "acknowledged", "exited"]) { assert.equal(quit[key], true); }
    for (const key of ["forced", "early", "deadlineHit"]) { assert.equal(quit[key], false); }
    assert.equal(quit.deadlineMs, 10000); assert.equal(quit.drain.drained, true); assert.equal(quit.drain.app, true); assert.equal(quit.drain.polls, 0);
    assert.ok(quit.drain.preparedClose === true || quit.drain.opfsCleanup?.preparedClose === true, "Actual prepareClose acknowledgement is required");
    assert.deepEqual(quit.timeline.map(event => event.phase), ["drain-started", "drain-finished", "request-dispatched", "acknowledged", "process-exited"]);
    assert.equal(quit.timeline.at(-1).exitCode, 0); assert.equal(quit.timeline.at(-1).signal, null); assert.ok(quit.timeline.at(-1).elapsedMs <= 10000);
    assert.match(report.quitNonce, /^[a-f0-9-]{36}$/); const nonce = report.quitNonce;
    const acknowledgements = [...log.matchAll(/^WEB_QUIT_ACK ([a-f0-9-]{36})\r?$/gm)]; assert.equal(acknowledgements.length, 1); assert.equal(acknowledgements[0][1], nonce);
    const traces = log.split(/\r?\n/).filter(line => line.startsWith("WEB_QUIT_TRACE ")).map(line => JSON.parse(line.slice(15)));
    assert.ok(traces.length); assert.ok(traces.every(trace => trace.nonce === nonce)); assert.deepEqual(traces, report.quitLifecycle.records); assert.equal(report.quitLifecycle.status, "recorded");
    assert.equal(traces[0].phase, "request-accepted"); assert.ok(traces.some(trace => trace.phase === "ack-flushed")); assert.ok(traces.some(trace => trace.phase === "process-exit" && trace.code === 0));
    assert.ok(traces.some(trace => trace.phase === "contents-destroyed" && trace.windows.length === 0 && trace.contents.length === 0));
    // Files' older sender can observe the owned socket closing after its exact
    // nonce was acknowledged. Preserve that raw field and accept only these
    // known transport-close texts under the complete protocol proof above.
    if (quit.requestError !== null) { assert.ok(quit.requestError === "main CDP socket error" || quit.requestError === 'Owned CDP target closed: Runtime.evaluate; owned expression: console.log("SLOPSIDIAN_QUIT ' + nonce + '")', "Unrelated Files quit request error"); }
  }
  const prefix = descriptor.host === "native" ? "SMOKE_WINDOW_STATE " : "WEB_SMOKE_WINDOW_STATE ";
  const windows = log.split(/\r?\n/).filter(line => line.startsWith(prefix)).map(line => JSON.parse(line.slice(prefix.length)));
  const recordedWindows = report.nativeWindowStates ?? report.windowExecution?.states; assert.ok(Array.isArray(recordedWindows) && recordedWindows.length); assert.deepEqual(windows, recordedWindows);
  assert.equal(new Set(windows.map(window => window.id)).size, descriptor.windows);
  for (const window of windows) { assert.equal(window.background, true); assert.equal(window.isVisible, false); assert.equal(window.isFocused, false); assert.equal(window.events.show, 0); assert.equal(window.events.focus, 0); }
  for (const id of new Set(windows.map(window => window.id))) { assert.ok(windows.some(window => window.id === id && window.reason === "closed" && window.destroyed === true), "Every Files window must finish closing"); }
  if (descriptor.host === "browser") { assert.equal(report.nativeWindowAudit.status, "passed"); assert.equal(report.nativeWindowAudit.records, windows.length); assert.equal(report.nativeWindowAudit.windows, descriptor.windows); assert.equal(report.nativeWindowAudit.show, 0); assert.equal(report.nativeWindowAudit.focus, 0); }
  const audit = report.errorLogAudit; assert.equal(audit.status, "passed"); assert.equal(audit.includesFinalTeardown, true); assert.deepEqual(audit.unexpected, []);
  const bytes = await store.bytes(audit.path, "cohorts"); assert.equal(sha(bytes), audit.sha256);
  const records = bytes.toString("utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); assert.equal(new Set(records.map(record => record.id)).size, records.length); assert.equal(records.length, audit.records);
  if (audit.expected === 0) { assert.deepEqual(records, []); if (Object.hasOwn(report, "expectedDiagnostics")) { assert.deepEqual(report.expectedDiagnostics, []); } }
  else {
    const expected = requiredArray(report, "expectedDiagnostics"); assert.equal(expected.length, audit.expected); assert.equal(expected.length, records.length);
    for (const item of expected) { assert.ok(item.reason); const record = records.find(record => record.id === item.id); assert.ok(record); assert.equal(record.source, item.source); assert.equal(record.error.message, item.message); assert.ok(record.error.stack); if (item.stackIncludes) { assert.ok(record.error.stack.includes(item.stackIncludes)); } }
  }
  const nativePaths = [...new Set([...log.matchAll(/^ERROR_LOG (.+)\r?$/gm)].map(match => match[1].trim()))]; assert.deepEqual(nativePaths, audit.nativePaths);
  if (descriptor.host === "browser") {
    // The legacy browser runner retained each native log before removing its
    // owned Temp profile. Original names remain bound to the raw ERROR_LOG
    // records; retained bytes/hashes are explicit fields in this same report.
    const retained = requiredArray(report, "retainedNativeErrorLogs"); assert.equal(retained.length, nativePaths.length);
    for (const copy of retained) {
      assert.match(copy.sha256, /^[a-f0-9]{64}$/); const bytes = await store.bytes(copy.path, "cohorts"); assert.equal(bytes.length, copy.bytes); assert.equal(sha(bytes), copy.sha256);
      const nativeRecords = bytes.toString("utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
      for (const record of nativeRecords) { assert.deepEqual(record, records.find(item => item.id === record.id)); }
    }
  } else {
    for (const path of nativePaths) { const nativeRecords = (await store.bytes(path, "cohorts")).toString("utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); for (const record of nativeRecords) { assert.deepEqual(record, records.find(item => item.id === record.id)); } }
  }
  return { file, host: descriptor.host, windows: descriptor.windows, errorRecords: records.length, finalTeardown: true, normalUnforcedShutdown: true, protocol: "files-smoke" };
}
