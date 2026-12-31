import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { auditSession, InputStore } from "./root-evidence-lib.mjs";
import { coreVerificationInputs } from "../../tools/core-verification-inputs.mjs";

const root = resolve(import.meta.dirname, "../.."), fingerprint = "90b33c2c45d592267e24b65bc9339612e1dbff4fe133d4c90117fd2d1654784f";
const sha = bytes => createHash("sha256").update(bytes).digest("hex"), read = async path => JSON.parse((await readFile(path, "utf8")).replace(/^\uFEFF/, "")), rel = path => relative(root, path).replaceAll("\\", "/");
const source = await read(join(import.meta.dirname, "candidate-2/source.json")); assert.equal(source.sourceFingerprint, fingerprint); assert.equal(source.sources.length, 1360); assert.deepEqual(await coreVerificationInputs(root), source);
const report = { status: "runtime-verified-awaiting-final-default-gate", sourceFingerprint: fingerprint, sourceInputs: 1360, fullDefaultGateClaimed: false, accepted: [], selectedImages: [], excluded: [{ directory: "folding-native-1", reason: "The tiny initial fixture completed parsing by its second transaction. Its strict pending assertion refused acceptance; it was force-aborted and frontend/backend PIDs were confirmed exited. The same strict assertion passed on a larger owned multiline fixture in retained revision2." }] };
const selected = new Map([
  ["folding-native-2/canonical-recovered-gutter", { target: "folding-native-canonical-recovered.png", caption: "Synthetic local native candidate2, default light theme: canonical Markdown recovered actual heading, nested-list and fenced-code gutter markers after parser/state-only progress.", inspection: "Viewed at1280x900. ATX heading, list, code fence, setext heading, gutter and paused-autosave status are readable and unclipped. Long synthetic continuation text extends normally below the viewport." }],
  ["folding-native-2/stream-disabled-heading-list-code-retained", { target: "folding-native-stream-guards.png", caption: "Synthetic local native StreamLanguage fixture: heading/list fold controls are disabled while the fenced code remains folded and source/selection/Undo/plugin state are retained.", inspection: "Viewed at1280x900. The absent heading/list chevrons and retained code chevron/placeholder are visible without clipping. Muted text is the intentional comment token style of the registered synthetic stream highlighter." }],
  ["folding-native-2/oversized-conservative", { target: "folding-native-large-conservative.png", caption: "Synthetic local native note above1MiB: disabled-kind guards conservatively refuse folding; actual Undo later restores the original clean seed bytes.", inspection: "Viewed at1280x900. Header, list, fenced code and setext targets are readable and unclipped; the fold gutter is empty as expected. The deliberately long owned continuation is outside the viewport." }],
  ["folding-opfs-1/canonical-recovered-gutter", { target: "folding-opfs-canonical-recovered.png", caption: "Synthetic local WASM/genuine OPFS candidate2: canonical Markdown gutter recovery on the actual Workspace editor; source and provider bytes are verified separately in the report.", inspection: "Viewed at1280x900. Heading/list/fence/setext targets, gutter and the browser/OPFS shell are readable without principal-target clipping. The long continuation scrolls below the viewport normally." }],
  ["folding-opfs-1/stream-recovered-gutter", { target: "folding-opfs-stream-recovered.png", caption: "Synthetic local WASM/genuine OPFS StreamLanguage fixture: the highest-priority registered stream grammar remains active while actual Markdown fold kinds recover.", inspection: "Viewed at1280x900. All principal semantic targets and gutter markers are visible and unclipped. Muted source text is the intentional comment style of the synthetic highlighter, with the folding controls still visible." }],
  ["folding-opfs-1/stream-disabled-heading-list-code-retained", { target: "folding-opfs-stream-guards.png", caption: "Synthetic local WASM/genuine OPFS StreamLanguage fixture: disabled heading/list folding leaves the real fenced-code fold enabled and preserves the same Text/selection/Undo/plugin state.", inspection: "Viewed at1280x900. Absent heading/list chevrons and the retained collapsed-code control are visible without clipping; intentional comment-token dimming is identified rather than presented as a default-theme change." }],
]);
for (const [directory, host] of [["folding-native-2", "native"], ["folding-opfs-1", "opfs"]]) {
  const folder = join(import.meta.dirname, directory), value = await read(join(folder, "report.json")), command = await read(join(import.meta.dirname, directory + ".command.json"));
  assert.equal(command.exitCode, 0); assert.equal(value.status, "passed"); assert.equal(value.sourceFingerprint, fingerprint); assert.equal(value.collectorRevision, "2-multiline-deadline-fixture"); assert.equal(value.checks.length, 3); assert.equal(value.captures.length, 5); assert.equal(value.seedNoteBytesExact, true); assert.deepEqual(value.externalFetches, []);
  assert.equal(value.result.ownedExtensionRemoved, true); assert.equal(value.result.dirty, false);
  const executed = await readFile(join(folder, "executed-check-folding-apps.mjs")); assert.equal(sha(executed), "1f165345850a429c403dbcbb65b3079fa188f24e97ad6b975030b94abe3dbffb");
  const sessionDescriptor = { pointer: "/session", file: rel(join(folder, "session/session.json")), log: rel(join(folder, "session/host.log")), windows: 1 };
  const session = await auditSession(root, new InputStore(root), sessionDescriptor, value.session);
  for (const entry of value.checks) {
    assert.equal(entry.clockRestored, true); assert.equal(entry.actualModuleConstructors, true); assert.equal(entry.initial.codeFoldRefused, true);
    const keep = state => { for (const key of ["sameText", "sameSelection", "sourceExact", "samePluginField", "sameSession", "autosaveSuspended"]) { assert.equal(state[key], true); } assert.ok(state.undoDepth > 0); assert.equal(state.redoDepth, 0); };
    keep(entry.initialPreservation);
    if (entry.name !== "oversized") {
      assert.equal(entry.initial.realParserComplete, false); assert.equal(entry.recovery.ensureSyntaxTreeBudgetMs, 50); assert.equal(entry.recovery.realParserComplete, true); assert.equal(entry.recovery.codeFoldAllowed, true); assert.deepEqual(entry.recovery.disabledGuards, { atx: true, list: true, setext: true }); keep(entry.recovery.preservation); keep(entry.enabledGutter.preservation); keep(entry.disabledGutter.preservation);
      assert.equal(entry.recovery.frontmatterOther.allowedWithHeadingsAndListsDisabled, true);
      assert.deepEqual(entry.enabledGutter.observed.map(value => value.actual), ["heading", "list", "other", "heading"]); assert.deepEqual(entry.disabledGutter.observed.map(value => value.actual), [null, null, "other", null]); assert.equal(entry.disabledGutter.codeRemainsFolded, true);
    } else { assert.ok(entry.boundary.actualLength > entry.boundary.limit); assert.equal(entry.boundary.limit, 1048576); assert.equal(entry.boundary.conservativeAcrossUpdates, true); assert.equal(entry.boundary.noExplicitParserCompletion, true); keep(entry.boundary.preservation); }
    assert.equal(entry.cleanup.restoredViaActualUndo, true); assert.equal(entry.cleanup.sourceExact, true); assert.equal(entry.cleanup.dirty, false);
  }
  if (host === "opfs") { assert.equal(value.opfs.length, 3); }
  for (const [index, capture] of value.captures.entries()) {
    const bytes = await readFile(capture.path); assert.equal(sha(bytes), capture.sha256); const spec = selected.get(directory + "/" + capture.name);
    if (spec) { report.selectedImages.push({ cohort: directory, source: rel(capture.path), target: spec.target, sha256: capture.sha256, caption: spec.caption, reviewed: true, inspection: spec.inspection, capturePointer: "/captures/" + index + "/path", width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }); }
  }
  const errors = [value.session.errorLogAudit.path, ...value.session.errorLogAudit.nativePaths];
  report.accepted.push({ id: directory, family: "folding", scope: "current", host, report: rel(join(folder, "report.json")), reportSha256: sha(await readFile(join(folder, "report.json"))), checks: 3, captures: 5, strictHiddenWindows: 1, session: sessionDescriptor, auditedSession: session, executedCollectorSha256: sha(executed), errors: await Promise.all(errors.map(async path => { const bytes = await readFile(path); assert.equal(bytes.length, 0); return { path: rel(path), bytes: 0, sha256: sha(bytes) }; })), phases: value.checks.map(entry => ({ name: entry.name, initialLength: entry.initial.documentLength, initialParserComplete: entry.initial.realParserComplete, recoveryStateOnlySteps: entry.recovery?.stateOnlySteps ?? null, undoDepth: entry.initialPreservation.undoDepth, seedRestored: entry.cleanup.sourceExact })) });
}
assert.equal(report.selectedImages.length, 6); assert.deepEqual(await coreVerificationInputs(root), source);
report.acceptedCases = report.accepted.reduce((sum, entry) => sum + entry.checks, 0); report.strictHiddenWindows = 2; report.acceptedErrorRecords = 0;
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
