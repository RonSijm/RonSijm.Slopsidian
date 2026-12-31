import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { discriminateShutdown, parseKernelJson } from "./shutdown-discriminator.mjs";

const owned = import.meta.dirname, privateRoot = resolve(owned, ".."), root = resolve(owned, "../../.."), sha = value => createHash("sha256").update(value).digest("hex"), exec = promisify(execFile);
const baseline = JSON.parse(await readFile(join(owned, "baseline.json"), "utf8"));
const { coreVerificationInputs } = await import(pathToFileURL(join(root, "tools/core-verification-inputs.mjs")));
const model = await coreVerificationInputs(privateRoot); assert.equal(model.sourceFingerprint, "48b2424b9cc48a7c04bdbdf1df695185be31225a275928753f886e83bb110429"); assert.equal(model.sources.length, 1389); assert.deepEqual(await coreVerificationInputs(root), model);
const files = [], inspect = async path => { const bytes = await readFile(path); const value = { path, bytes: bytes.length, sha256: sha(bytes) }; files.push(value); return value; };
const originalRoot = join(root, ".runtime/continuation-adapters-2026-12-30b/.runtime");
const original = {
  failed: await inspect(join(originalRoot, "apps-3/report.json")),
  finding: await inspect(join(originalRoot, "native-shutdown-finding-c3.json")),
  timingPerturbedDiagnostic: await inspect(join(originalRoot, "native-exit-diagnostic-2/report.json")),
};
assert.equal(original.failed.sha256, "c81c507f3703041ab9319bcc0c5942f80e04704a04227449c3a6766277577483");
assert.equal(original.finding.sha256, "327bed3f42c4f0d51af36b85fffe058386ca7960442cb9f1ddb7ccb2ebe02179");
assert.equal(original.timingPerturbedDiagnostic.sha256, "8d14623fe387bedca519bd734399350ee70c922096c565b85ba1ab721c798494");
const observations = [], captures = [], pids = new Set();
for (const name of ["shutdown-apps-1", "shutdown-immediate-1"]) {
  const directory = join(owned, name), reportPath = join(directory, "report.json"), report = JSON.parse(await readFile(reportPath, "utf8"));
  await inspect(reportPath); await inspect(join(owned, name + "-launch.log")); await inspect(join(directory, "executed-shutdown-runtime-diagnostic.mjs"));
  assert.equal(report.status, "passed"); assert.equal(report.sourceFingerprint, model.sourceFingerprint); assert.equal(report.sourceInputs, 1389);
  for (const [phase, value] of Object.entries(report.hosts.native.processes)) {
    const phasePath = join(directory, "native", phase), logPath = join(phasePath, "session/host.log"), sessionPath = join(phasePath, "session/session.json"), timelinePath = join(phasePath, "native-shutdown-timeline.json"), kernelPath = join(phasePath, "kernel-observer-summary.json");
    const session = JSON.parse(await readFile(sessionPath, "utf8")), log = await readFile(logPath, "utf8"), timeline = JSON.parse(await readFile(timelinePath, "utf8")), kernel = parseKernelJson(await readFile(kernelPath, "utf8"));
    const verdict = discriminateShutdown({ session, hostLog: log, timeline, kernel }); assert.equal(verdict.normalExitVerified, true); assert.equal(verdict.fixed, false); assert.deepEqual(session, value.session);
    const audit = session.errorLogAudit; assert.equal(audit.includesFinalTeardown, true); assert.equal(audit.records, 0); assert.equal(audit.expected, 0); assert.deepEqual(audit.unexpected, []);
    assert.deepEqual(session.exceptions, []); assert.deepEqual(session.consoleErrors, []); assert.deepEqual(session.dialogs, []);
    const finalWindows = new Map(); for (const window of session.windows.states) { assert.equal(window.isVisible, false); assert.equal(window.isFocused, false); assert.equal(window.events.show, 0); assert.equal(window.events.focus, 0); finalWindows.set(window.id, window); } assert.equal(finalWindows.size, 1); for (const window of finalWindows.values()) assert.equal(window.destroyed, true);
    for (const path of [sessionPath, logPath, timelinePath, kernelPath, join(phasePath, "kernel-observer-ready.json"), join(phasePath, "kernel-observer-spec.json"), join(phasePath, "kernel-timeline.jsonl"), join(phasePath, "kernel-observer.log"), join(phasePath, "executed-kernel-exit-trace.mjs"), join(phasePath, "executed-KernelExitObserver.cs"), join(phasePath, "executed-KernelExitObserver.csproj"), audit.path, ...(audit.nativePaths ?? [])]) await inspect(path);
    pids.add(timeline.observerPid); for (const actor of kernel.actors) pids.add(actor.pid);
    observations.push({ id: name + "-" + phase, sourceFingerprint: report.sourceFingerprint, sourceInputs: 1389, diagnosticOnly: true, phase, session: sessionPath, hostLog: logPath, kernelSummary: kernelPath, timeline: timelinePath, shutdownMilliseconds: session.shutdown.elapsedMs, windows: finalWindows.size, errorRecords: 0, observerAttachedBeforeWorkflow: value.observerAttachedBeforeWorkflow, discriminator: value.discriminator ?? null, verdict,
      kernelIdentityPrecision: name === "shutdown-apps-1" ? "Raw v1 FILETIME JSON integers are decoded by JSON.parse context.source into decimal strings; the old embedded JavaScript-rounded copies are not used as exact FILETIME evidence. UTC creation strings and raw OS times remain retained." : "v2 FILETIME values are decimal strings end to end.",
    });
  }
  for (const [index, capture] of report.hosts.native.captures.entries()) {
    const file = await inspect(capture.path); assert.equal(file.sha256, capture.sha256);
    captures.push({ ...file, report: reportPath, capturePointer: "/hosts/native/captures/" + index + "/path", reviewed: true, review: "Actual 1280×900 dark Source editor inspected: synthetic raw note and complete text fit the viewport, no clipping or covering dialog. Current captures retain transient workspace-import notices at lower right; restart image is unobstructed. Image proves the local state only, not the shutdown cause or a fix.", caption: capture.caption });
  }
}
const ids = [...pids].sort((a, b) => a - b); assert.equal(ids.length, 24);
const query = `$ownedIds = @(${ids.join(",")}); $found = @(Get-Process -Id $ownedIds -ErrorAction SilentlyContinue | ForEach-Object { [pscustomobject]@{ pid = $_.Id; createdUtc = $_.StartTime.ToUniversalTime().ToString('o'); processName = $_.ProcessName } }); ConvertTo-Json -InputObject ([pscustomobject]@{ observedUtc = [DateTime]::UtcNow.ToString('o'); queriedPids = $ownedIds; remaining = $found }) -Depth 5 -Compress`;
const result = await exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query], { windowsHide: true }), absence = JSON.parse(result.stdout); assert.deepEqual(absence.remaining, []);
await writeFile(join(owned, "owner-exit-final.json"), JSON.stringify({ status: "all-owned-identities-retired", kernelEvidence: "All 20 launcher/backend/renderer/GPU/network process handles signalled; all four observer children independently exited code0. This later absence query is supplemental and is not substituted for retained-handle identity.", ...absence }, null, 2) + "\n", { flag: "wx" }); await inspect(join(owned, "owner-exit-final.json"));
const portable = JSON.parse(await readFile(join(owned, "diagnostic-portable-2.json"), "utf8")); await inspect(join(owned, "diagnostic-portable-2.json"));
for (const item of portable.before) {
  const originalBytes = await readFile(join(portable.source, item.path)); assert.equal(sha(originalBytes), item.sha256, "Original accepted artifact remains byte exact");
  const expected = portable.changes.find(row => row.path === item.path) ?? item; assert.equal(sha(await readFile(join(portable.target, item.path))), expected.sha256);
}
for (const path of ["shutdown-runtime-diagnostic.mjs", "shutdown-immediate-diagnostic.mjs", "kernel-exit-trace.mjs", "kernel-exit-trace-v2.mjs", "kernel-exit-observer/Program.cs", "kernel-exit-observer-v2/Program.cs", "kernel-exit-observer/KernelExitObserver.csproj", "kernel-exit-observer-v2/KernelExitObserver.csproj", "kernel-exit-observer/bin/Release/net10.0/KernelExitObserver.dll", "kernel-exit-observer-v2/bin/Release/net10.0/KernelExitObserver.dll", "shutdown-discriminator.mjs", "shutdown-discriminator.test.mjs", "focused-tests-1.log", "observer-selfcheck-1.log", "observer-selfcheck-2.log", "observer-v2-build.log", "prepare-snapshot.mjs", "prepare-diagnostic.mjs", "diagnostic-driver-origin.json", "baseline.json", "finalize-diagnostic.mjs"]) await inspect(join(owned, path));
assert.deepEqual(await coreVerificationInputs(privateRoot), model); assert.deepEqual(await coreVerificationInputs(root), model);
const report = { schemaVersion: 1, status: "diagnostic-complete-cause-unresolved", issue: "Slopsidian-b98.9.2", sourceFingerprint: model.sourceFingerprint, sourceInputs: 1389, productionChanges: [], original, observations, captures, files,
  checks: { focusedTests: 15, pass: 15, fail: 0, observerPureSelfchecks: 2, nativeDiagnosticSessions: 4, strictNormalDeadlineMs: 10000, hiddenWindows: 4, show: 0, focus: 0, errorRecords: 0, retainedKernelProcessIdentities: 20, observerProcessesNormallyExited: 4, actorAbsencePids: ids.length, mainAndPrivateCoreUnchanged: true, acceptedArtifactMembersUnchanged: 1134, instrumentedCopyChangedMembers: 1 },
  result: "Bounded stage/exit-event discriminator established without observer startup between final capture and close. Full raw current/restart and immediate-restored-workspace timing probes all completed normally. They do not reproduce the original C3 timeout or establish its cause. No production correction is demonstrated; the issue and blocked raw-adapter acceptance must remain open.",
  nextDiscriminator: "If the original timeout recurs under this probe, compare backend retained-kernel exit FILETIME with backend-node-exit and app-quit-request stages before any cleanup. A genuinely late backend requires managed Stop/Dispose stage instrumentation in a separately labelled build; a backend already exited points to child-event delivery or subsequent launcher/Chromium drain. Do not select either hypothesis from passing runs.",
  limits: ["Original C3 failure has no stage or retained-kernel timeline; its lingering actor cannot be retroactively identified.", "The new app copy has timestamp-only desktop instrumentation, so these are diagnostic epochs, not unmodified-artifact fix acceptance.", "Observer attaches before workflow but instrumentation and observing still affect scheduling. Immediate-close cohort removes probe/capture/frame waits after ready; it cannot prove the original race absent.", "No new managed-host instrumentation, production fix, forced normal pass, timeout relaxation, foreground action, machine-policy change or tracker mutation occurred.", "Graph coverage remains unknown: exact private checkout was not indexed and indexing was rejected by the configured allowed roots. Focused source inspection was used."],
};
await writeFile(join(owned, "diagnostic-final.json"), JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
await writeFile(join(owned, "delta.json"), JSON.stringify({ sourceFingerprint: model.sourceFingerprint, sourceInputs: 1389, changedSourceFiles: [], diagnosticOnly: true, evidence: "diagnostic-final.json", issueMustRemainOpen: true }, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: report.status, sessions: observations.length, shutdownMilliseconds: observations.map(row => row.shutdownMilliseconds), focusedTests: 15, trackedKernelIdentities: 20, remainingOwnedPids: absence.remaining.length, productionChanges: 0 }));
