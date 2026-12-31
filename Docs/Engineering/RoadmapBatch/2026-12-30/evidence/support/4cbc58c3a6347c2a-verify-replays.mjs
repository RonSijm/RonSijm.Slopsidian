import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coreVerificationInputs } from '../../../tools/core-verification-inputs.mjs';
const directory = fileURLToPath(new URL('./', import.meta.url)), root = fileURLToPath(new URL('../../../', import.meta.url));
const manifest = JSON.parse(await readFile(join(directory, 'port-manifest.json'))), sha = b => createHash('sha256').update(b).digest('hex');
assert.equal(manifest.sourceFingerprint, '90b33c2c45d592267e24b65bc9339612e1dbff4fe133d4c90117fd2d1654784f');
const outputName = process.argv[2]; assert.match(outputName ?? '', /^summary-[a-zA-Z0-9-]+\.json$/);
const names = process.argv.slice(3); assert.ok(names.length, 'Pass the actual fresh case folder names under runs/');
const seen = new Set(), cohorts = []; let groups = 0, windows = 0;
for (const name of names) {
  assert.match(name, /^[a-z0-9-]+$/); const output = join(directory, 'runs', name);
  const launcher = JSON.parse(await readFile(join(output, 'files-main-execution.json'))), target = manifest.cases[launcher.case];
  assert.ok(target); assert.equal(seen.has(launcher.case), false); seen.add(launcher.case); assert.equal(launcher.sourceFingerprint, manifest.sourceFingerprint); assert.equal(launcher.exit.code, 0); assert.equal(launcher.exit.signal, null);
  const native = launcher.case.startsWith('native-'), host = launcher.case.startsWith('opfs-') ? 'opfs' : 'readonly';
  const reportName = native ? 'navigation-controls-smoke.json' : (launcher.case.endsWith('-move') ? 'file-move-' : 'mixed-copyto-') + host + '-web-smoke.json';
  const path = join(output, reportName), bytes = await readFile(path), r = JSON.parse(bytes);
  assert.equal(r.status, 'passed', launcher.case); assert.equal(r.sourceFingerprint, manifest.sourceFingerprint);
  assert.equal(r.errorLogAudit.status, 'passed'); assert.equal(r.errorLogAudit.records, 0); assert.deepEqual(r.errorLogAudit.unexpected, []); assert.equal(r.errorLogAudit.includesFinalTeardown, true);
  const journal = isAbsolute(r.errorLogAudit.path) ? r.errorLogAudit.path : join(output, r.errorLogAudit.path), journalBytes = await readFile(journal); assert.equal(journalBytes.length, 0); assert.equal(sha(journalBytes), r.errorLogAudit.sha256);
  if (native) {
    assert.equal(r.exitCode, 0); assert.equal(r.exitSignal, null); assert.deepEqual(r.browserErrors, []); assert.deepEqual(r.consoleErrors, []); assert.ok(r.processes.length);
    for (const p of r.processes) { assert.equal(p.exitCode, 0); assert.equal(p.exitSignal, null); assert.equal(p.deadlineExpired, false); }
  } else {
    assert.equal(r.identities.sourceBefore, manifest.sourceFingerprint); assert.equal(r.identities.sourceAfter, manifest.sourceFingerprint); assert.equal(r.identities.unchanged, true); assert.deepEqual(r.identities.artifactsBefore, r.identities.artifactsAfter);
    assert.equal(r.browserShutdown.exitCode, 0); assert.equal(r.browserShutdown.signal, null); assert.equal(r.browserShutdown.forced, false); assert.equal(r.browserShutdown.quit.acknowledged, true); assert.equal(r.browserShutdown.quit.exited, true); assert.equal(r.browserShutdown.quit.deadlineHit, false);
    assert.equal(r.nativeWindowAudit.status, 'passed'); for (const key of ['exceptions', 'consoleErrors', 'javascriptDialogs']) assert.deepEqual(r[key], []);
  }
  const states = r.nativeWindowStates ?? r.windowExecution?.states; assert.ok(states?.length);
  for (const state of states) { assert.equal(state.isVisible, false); assert.equal(state.isFocused, false); assert.equal(state.events.show, 0); assert.equal(state.events.focus, 0); }
  const d = r[target.detail]; assert.equal(d.status, 'passed'); assert.ok(d.checks.length >= target.minimumGroups); for (const value of Object.values(d.cleanup ?? {})) assert.equal(value, true);
  if (target.detail === 'filesParity') {
    assert.equal(d.pointer.length, 6); assert.equal(d.sorts.length, 12); assert.deepEqual(d.bytesAfter, d.bytesBefore); assert.ok(d.inputs.every(e => e.trusted)); assert.equal(d.visualStyles.length, 4);
    for (const p of d.visualStyles) { assert.ok(p.actual.length >= 2); for (const actual of p.actual) { assert.equal(actual.background, p.expected.background); assert.equal(actual.color, p.expected.color); } }
    if (!d.initial.readOnly) { assert.equal(d.drags.length, 6); assert.equal(d.epoch.newEpoch, true); assert.equal(d.epoch.sameFile, true); assert.equal(d.freshEpochReview.enabled, true); assert.ok(d.owners.dirty.every(Boolean)); }
  }
  if (target.detail === 'mixedCopyTo' && !d.initial.readOnly) { assert.equal(d.storageRefusals.length, 2); assert.match(d.partial, /Completed copies/); assert.ok(d.gestures.length); if (host === 'opfs' && !native) assert.ok(d.fixtureCleanupScans.some(e => e.phase === 'prior-in-flight-scan-drained-before-owned-removal')); }
  const windowCount = new Set(states.map(state => state.id)).size; groups += d.checks.length; windows += windowCount;
  cohorts.push({ case: launcher.case, output: relative(root, output).replaceAll('\\', '/'), report: relative(root, path).replaceAll('\\', '/'), reportSha256: sha(bytes), journalSha256: sha(journalBytes), groups: d.checks.length, windows: windowCount, source: r.sourceFingerprint, normalUnforcedExit: true, errors: 0, show: 0, focus: 0 });
}
const current = await coreVerificationInputs(root); assert.equal(current.sourceFingerprint, manifest.sourceFingerprint); assert.equal(current.sources.length, 1360);
const complete = Object.keys(manifest.cases).every(name => seen.has(name)); if (complete) { assert.equal(groups, 49); assert.equal(windows, 18); }
const report = { status: complete ? 'all-nine-files-cohorts-passed' : 'selected-cohorts-passed-not-complete', source: current.sourceFingerprint, coreInputs: current.sources.length, groups, windows, allOwnedHostsNormalTerminal: true, errors: 0, show: 0, focus: 0, cohorts, remaining: Object.keys(manifest.cases).filter(name => !seen.has(name)), limits: 'Finite exact supplied1.12.7 component comparison and actual synthetic hidden Windows/OPFS/cache-only data; not full original bootstrap/latest/physical OS input or unrelated parent closure.' };
await writeFile(join(directory, outputName), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); console.log(JSON.stringify(report, null, 2));
