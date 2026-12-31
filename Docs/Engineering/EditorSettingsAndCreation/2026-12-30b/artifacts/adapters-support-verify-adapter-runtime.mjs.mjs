import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, lstat } from "node:fs/promises";
import { join, resolve, relative, isAbsolute } from "node:path";
import { pathToFileURL } from "node:url";
const owned = import.meta.dirname, root = resolve(owned, "../../.."), sha = bytes => createHash("sha256").update(bytes).digest("hex");
const sourcePath = resolve(root, ".runtime/roadmap-continuation-2026-12-30b/candidate-3/source.json"), source = JSON.parse(await readFile(sourcePath, "utf8"));
const { coreVerificationInputs } = await import(pathToFileURL(join(root, "tools/core-verification-inputs.mjs")));
assert.deepEqual(await coreVerificationInputs(root), source);
const expectedSource = "91560f21fd8605fed5c50deee8870e7d4b8089d087dc9f21ccd5c08a04b5c583"; assert.equal(source.sourceFingerprint, expectedSource); assert.equal(source.sources.length, 1389);
const delta = JSON.parse(await readFile(join(owned, "delta-2.json"), "utf8")); for (const file of delta.changedFiles) assert.equal(sha(await readFile(join(root, file.path))), file.final.raw);
const anchor = async path => { const stat = await lstat(path); assert.ok(stat.isFile() && !stat.isSymbolicLink()); const bytes = await readFile(path); return { path, bytes: bytes.length, sha256: sha(bytes) }; };
const allowed = path => { const name = relative(owned, path); assert.ok(name && !name.startsWith("..") && !isAbsolute(name), "Only owned fixture/evidence paths"); return path; };
const parse = path => readFile(path, "utf8").then(JSON.parse);
const accepted = [{ host: "native", path: "native-exit-diagnostic-2/report.json", groups: 4, diagnosticRepeat: true }, { host: "opfs", path: "apps-5/report.json", groups: 4 }, { host: "readonly", path: "apps-6/report.json", groups: 3 }];
const raw = "\ufeff\ufeff# Adapter raw Ω\r\nUnicode 😀 and embedded \ufeff marker.\r\n", plain = "# Exact caller text Ω\r\nBOM removal is explicit.\r\n", final = plain + "Completed raw adapter operations without changing the note through its editor.\r\n";
const sessions = [], reports = [], captures = []; let groups = 0;
for (const descriptor of accepted) {
  const file = join(owned, descriptor.path), report = await parse(file), state = report.hosts[descriptor.host];
  assert.equal(report.status, "passed"); assert.equal(report.sourceFingerprint, expectedSource); assert.equal(report.sourceInputs, 1389); assert.equal(state.status, "passed");
  const executed = join(resolve(file, ".."), "executed-adapter-runtime-validation.mjs"); assert.equal((await anchor(executed)).sha256, report.driverSha256);
  assert.deepEqual(Object.keys(state.processes), ["current", "restart"]);
  const first = state.processes.current.probe, restart = state.processes.restart.probe;
  assert.equal(first.root, restart.root); assert.notEqual(first.configurationOwner, restart.configurationOwner); assert.equal(first.configDir, ".alternate"); assert.equal(restart.configDir, ".alternate"); assert.deepEqual(restart.expected, first.expected);
  assert.equal(first.readOnly, descriptor.host === "readonly"); assert.equal(restart.readOnly, descriptor.host === "readonly");
  assert.equal(first.expected["Raw.md"], descriptor.host === "readonly" ? raw : final); assert.equal(first.expected[".alternate/adapter-raw/Hidden.txt"], descriptor.host === "readonly" ? raw : final);
  if (descriptor.host !== "readonly") {
    assert.equal(first.expected["VaultLogical.md"], "\ufeff# Logical edit preserves its existing marker\r\n");
    const config = JSON.parse(first.expected[".alternate/app.json"]); assert.equal(config.marker, ".alternate"); assert.equal(config.adapterRaw, "acknowledged"); assert.deepEqual(config.opaqueAdapter, { keep: [null, "Ω", "Cafe\u0301"] }); assert.deepEqual(config.future, { keep: [null, "Ω", { exact: "Cafe\u0301" }] });
    assert.equal(config.settingsPopoutWindow, false); assert.equal(config.markdownAutosave, false); assert.equal(config.livePreview, false); assert.equal(first.expected[".alternate/app.json"].startsWith("\ufeff"), false);
  }
  let hostGroups = 0;
  for (const phase of ["current", "restart"]) {
    const entry = state.processes[phase], phaseRoot = resolve(file, "..", descriptor.host, phase), sessionFile = join(phaseRoot, "session/session.json"), session = await parse(sessionFile);
    assert.equal(entry.status, "passed"); assert.deepEqual(entry.session, session); assert.equal(session.status, "passed"); assert.deepEqual(session.exceptions, []); assert.deepEqual(session.consoleErrors, []); assert.deepEqual(session.dialogs, []);
    assert.equal(session.shutdown.exited, true); assert.equal(session.shutdown.forced, false); assert.equal(session.shutdown.deadlineMs, 10000);
    const logPath = join(phaseRoot, "session/host.log"), log = await readFile(logPath, "utf8"), prefix = descriptor.host === "native" ? "SMOKE_WINDOW_STATE " : "WEB_SMOKE_WINDOW_STATE ";
    const windows = log.split(/\r?\n/).filter(line => line.startsWith(prefix)).map(line => JSON.parse(line.slice(prefix.length))); assert.deepEqual(windows, session.windows.states); const last = new Map();
    for (const window of windows) { assert.equal(window.isVisible, false); assert.equal(window.isFocused, false); assert.equal(window.events.show, 0); assert.equal(window.events.focus, 0); last.set(window.id, window); }
    assert.equal(last.size, 1); for (const window of last.values()) assert.ok(window.destroyed === true || window.closed === true);
    if (descriptor.host === "native") { assert.deepEqual(session.exit, { exitCode: 0, signal: null }); assert.ok(session.shutdown.elapsedMs <= 10000); }
    else {
      assert.equal(session.shutdown.committed, true); assert.equal(session.shutdown.acknowledged, true); assert.equal(session.shutdown.early, false); assert.equal(session.shutdown.deadlineHit, false); assert.equal(session.shutdown.drain.drained, true); assert.equal(session.shutdown.drain.preparedClose, true);
      const acks = [...log.matchAll(/^WEB_QUIT_ACK (.+)\r?$/gm)].map(match => match[1].trim()); assert.equal(acks.length, 1);
      const traces = [...log.matchAll(/^WEB_QUIT_TRACE (.+)\r?$/gm)].map(match => JSON.parse(match[1])); assert.ok(traces.length);
      for (const [index, trace] of traces.entries()) { assert.equal(trace.nonce, acks[0]); assert.equal(trace.sequence, index + 1); }
      for (const required of ["request-accepted", "ack-flushed", "process-exit", "contents-destroyed"]) assert.ok(traces.some(trace => trace.phase === required));
      for (const trace of traces.filter(trace => trace.phase === "process-exit")) assert.equal(trace.code, 0);
      const finalTrace = traces.at(-1); assert.equal(finalTrace.phase, "contents-destroyed"); assert.deepEqual(finalTrace.windows, []); assert.deepEqual(finalTrace.contents, []);
      const quitExit = session.shutdown.timeline.find(trace => trace.phase === "process-exited"); assert.equal(quitExit.exitCode, 0); assert.equal(quitExit.signal, null); assert.ok(quitExit.elapsedMs <= 10000);
      if (session.shutdown.requestError !== null) assert.equal(session.shutdown.requestError, 'Owned CDP target closed: Runtime.evaluate; owned expression: console.log("SLOPSIDIAN_QUIT ' + acks[0] + '")', "Only the exact acknowledged own-sender target-close is accepted; raw text stays preserved");
    }
    const audit = session.errorLogAudit; assert.equal(audit.status, "passed"); assert.equal(audit.records, 0); assert.equal(audit.expected, 0); assert.deepEqual(audit.unexpected, []); assert.equal(audit.includesFinalTeardown, true);
    const journals = []; for (const path of [audit.path, ...audit.nativePaths]) { const record = await anchor(allowed(path)); assert.equal(record.bytes, 0); assert.equal(record.sha256, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"); journals.push(record); }
    assert.equal(audit.sha256, journals[0].sha256);
    const probe = entry.probe; assert.equal(probe.hiddenHasTFile, false); assert.deepEqual(entry.externalRequests, []); assert.deepEqual(probe.boundary.externalFetches, []); assert.equal(probe.boundary.pickerCalls, 0); assert.deepEqual(probe.boundary.externalOpens, []); assert.deepEqual(probe.boundary.clipboardCalls, []);
    for (const refusal of probe.boundary.internalSettingsPopupRefusals) assert.deepEqual(refusal, { url: "about:blank", name: "slopsidian-settings" });
    const expected = new Map(report.seed.map(seed => [seed.path, { bytes: seed.bytes, sha256: seed.sha256 }]));
    for (const [path, content] of Object.entries(probe.expected)) expected.set(path, { bytes: Buffer.byteLength(content), sha256: sha(content) });
    if (descriptor.host === "native") {
      for (const [path, value] of expected) { const bytes = await readFile(join(allowed(state.fixture), path)); assert.equal(bytes.length, value.bytes); assert.equal(sha(bytes), value.sha256); const record = entry.stored.find(file => file.path === path); assert.equal(record?.bytes, value.bytes); assert.equal(record.sha256, value.sha256); }
      assert.equal(entry.nativeFileUrl, pathToFileURL(join(state.fixture, "Raw.md")).href);
    } else if (descriptor.host === "opfs") {
      assert.equal(entry.stored.genuineOPFS, true); for (const [path, value] of expected) { const record = entry.stored.files.find(file => file.path === path); assert.equal(record?.bytes, value.bytes, path); assert.equal(record.sha256, value.sha256, path); }
    } else assert.deepEqual(entry.stored.blobs, state.cache.blobs.map(({ key, bytes, sha256 }) => ({ key, bytes, sha256 })).sort((a, b) => a.key.localeCompare(b.key)));
    const capture = entry.capture, image = await anchor(allowed(capture.path)); assert.equal(image.bytes, capture.bytes); assert.equal(image.sha256, capture.sha256); captures.push({ host: descriptor.host, phase, ...image });
    hostGroups += probe.checks.length; groups += probe.checks.length;
    sessions.push({ host: descriptor.host, phase, report: file, reportPointer: "/hosts/" + descriptor.host + "/processes/" + phase, session: await anchor(sessionFile), log: await anchor(logPath), journals, groups: probe.checks.length, windows: last.size, diagnosticRepeat: descriptor.diagnosticRepeat === true, nativeShutdownMs: descriptor.host === "native" ? session.shutdown.elapsedMs : null });
  }
  assert.equal(hostGroups, descriptor.groups); reports.push(await anchor(file));
}
assert.equal(sessions.length, 6); assert.equal(groups, 11);
const failed = await parse(join(owned, "apps-3/report.json")); assert.equal(failed.status, "failed"); assert.match(failed.error, /10-second normal-exit gate/); assert.equal(failed.hosts.native.processes.restart.status, "failed");
assert.deepEqual(await coreVerificationInputs(root), source);
console.log(JSON.stringify({ status: "verified-supported-adapter-runtime-cases", issue: "Slopsidian-6rz.5.2.5", sourceFingerprint: expectedSource, sourceInputs: 1389, groups, sessions: sessions.length, windows: 6, errorRecords: 0, reports, cohorts: sessions, captures, unresolved: { nativeShutdownFailure: "apps-3 native restart exceeded10s; retained failed/excluded. Instrumented unmodified-artifact repeat passed, which does not establish cause or fix.", disposition: "Root owns final acceptance and tracking; this verifier does not close the shutdown finding." } }));
