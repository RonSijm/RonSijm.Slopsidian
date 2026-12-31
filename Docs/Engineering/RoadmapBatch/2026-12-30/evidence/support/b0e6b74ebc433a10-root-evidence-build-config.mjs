// Configuration builder only. It never runs hosts, gates, collection, Git or
// Beads, and writes only its explicitly owned runtime configuration/status files.
import assert from "node:assert/strict";
import { readFile, writeFile, readdir, stat } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DOCS, HEAD, PREVIOUS, PREVIOUS_SHA, fileHash, norm, parse, pointer, sha, testCounts, within } from "./root-evidence-lib.mjs";

export const FINAL_SOURCE = "90b33c2c45d592267e24b65bc9339612e1dbff4fe133d4c90117fd2d1654784f";
export const FINAL_INPUTS = 1360;
export const ARCHIVE_SHA = "c1db35e1c0730a2fc019caa932b39f9caf7c12daa057cb876765705b3ba33eeb";
export const REQUIRED_GATES = ["typecheck", "debug-build", "focused-tests", "github-tests", "default-tests", "package", "publish-web", "verify-web"];
const CAMPAIGN = ".runtime/roadmap-next-2026-12-30";
const REQUIRED_ISSUES = ["Slopsidian-v16.15.6", "Slopsidian-dej.19", "Slopsidian-6rz.4", "Slopsidian-tyv.21", "Slopsidian-0iw.39", "Slopsidian-rwb"];
const SELECTED_ISSUES = new Set([...REQUIRED_ISSUES, "Slopsidian-v16.15"]);
const INITIAL_CONTRACTS = [CAMPAIGN + "/parent-contracts.json", CAMPAIGN + "/beads-settings-contract.json", CAMPAIGN + "/beads-folding-contract.json"];
const FRAGMENTS = { cohorts: "root-evidence-cohorts.json", excluded: "root-evidence-excluded.json", externalLogs: "root-evidence-external-logs.json", images: "root-evidence-root-images.json" };

export function passedCounts(bytes) {
  const result = testCounts(bytes);
  assert.ok(result.tests > 0 && result.pass === result.tests, "The complete suite must pass");
  for (const key of ["fail", "cancelled", "skipped", "todo"]) assert.equal(result[key], 0, "Nonzero " + key);
  return result;
}
export function snapshotEntries(value) {
  if (Array.isArray(value)) return value.map((issue, index) => ({ issue, pointer: "/" + index }));
  if (value && typeof value === "object" && typeof value.id === "string") return [{ issue: value, pointer: "" }];
  if (value && typeof value === "object" && Array.isArray(value.issues)) return value.issues.map((issue, index) => ({ issue, pointer: "/issues/" + index }));
  if (value && typeof value === "object" && Object.keys(value).length && Object.values(value).every(issue => issue && typeof issue === "object" && typeof issue.id === "string")) {
    return Object.entries(value).map(([key, issue]) => ({ issue, pointer: "/" + key.replaceAll("~", "~0").replaceAll("/", "~1") }));
  }
  throw new Error("Use a complete issue object, array, {issues:[...]}, or issue-keyed object; summaries and nested dependencies are not fresh contracts.");
}
function unique(entries, key, label) { assert.equal(new Set(entries.map(key)).size, entries.length, label); }
function validArgs(label, args, modelPaths) {
  assert.ok(Array.isArray(args) && args.length && args.every(value => typeof value === "string"));
  if (label === "typecheck") assert.deepEqual(args, ["node_modules/typescript/bin/tsc", "--noEmit"]);
  else if (label === "debug-build") assert.deepEqual(args, ["build", "src/RonSijm.Slopsidian/RonSijm.Slopsidian.csproj", "--configuration", "Debug", "--nologo"]);
  else if (label === "default-tests") assert.deepEqual(args, ["tools/test.mjs"]);
  else if (label === "github-tests") assert.deepEqual(args, ["--test", "tests/github-vault.test.mjs"]);
  else if (label === "focused-tests") {
    assert.deepEqual(args.slice(0, 2), ["--test", "--test-concurrency=1"]); assert.ok(args.length > 2);
    for (const path of args.slice(2)) assert.ok(path.startsWith("tests/") && path.endsWith(".test.mjs") && modelPaths.has(path), "Focused argument must be a frozen source test: " + path);
  }
  else if (label === "package") assert.deepEqual(args, ["tools/package-desktop.mjs", "--isolated-work", "--no-installer"]);
  else if (label === "publish-web") { assert.equal(args.length, 3); assert.deepEqual(args.slice(0, 2), ["tools/publish-web.mjs", "--out"]); }
  else if (label === "verify-web") { assert.equal(args.length, 2); assert.equal(args[0], "tools/verify-web.mjs"); assert.ok(args[1].startsWith("--out=")); }
  else throw new Error("Unexpected final gate label: " + label);
}
function disposition(issue) {
  const common = { issue: issue.id, status: issue.status };
  if (issue.id === "Slopsidian-v16.15.6") return { ...common, verification: "Bounded Excluded files, URI permission/callback routing and metadata rebuild evidence is retained; Override config folder remains unimplemented", scope: "The full four-control child stays in progress; broader Settings work is separate." };
  if (issue.id === "Slopsidian-dej.19") return { ...common, verification: "Versioned Value/function/context/link/query evidence is retained; dynamic reference source rewrites remain incomplete", scope: "The Bases parent stays in progress. Metadata/query refresh is not expression/source rewriting." };
  if (issue.id === "Slopsidian-rwb") return { ...common, verification: "The successful C2 WASM publish emitted the recorded NU1903 package advisory warning", scope: "Open follow-up for verified pinned remediation; this batch made no dependency/SDK change and makes no exploit or security-clean claim." };
  return { ...common, verification: "The bounded root evidence and private evidence remain separately bound; this status is copied verbatim from the supplied full tracker snapshot", scope: "No status is inferred from test counts or changed by this builder. Final acceptance/closure belongs to Root." };
}

export async function buildConfig({ root, contracts, extras = [], runtimeAdditions, draft = false }) {
  root = resolve(root); const blockers = [], pins = new Map(), attachments = new Set();
  const name = path => within(root, path).name;
  async function bytes(path) { const result = await readFile(within(root, path).absolute); pins.set(name(path), { path: name(path), bytes: result.length, sha256: sha(result) }); return result; }
  async function json(path) { return parse(await bytes(path)); }
  async function optional(path, reason) { try { return await json(path); } catch (error) { if (error.code !== "ENOENT") throw error; blockers.push({ input: name(path), reason }); return null; } }
  async function attach(path, required = true) { try { await bytes(path); attachments.add(name(path)); } catch (error) { if (error.code !== "ENOENT" || required) throw error; } }
  const config = await json(CAMPAIGN + "/root-evidence-config.template.json");
  config.readyForCollection = false;
  config.title = "Roadmap batch evidence — 2026-12-30";
  config.scope = "Source-bound combined C2 evidence for bounded Files operations, Bookmarks targets/API/lifecycle, folding readiness, Bases Value/context/link/query semantics, Excluded files/URI permission/cache-rebuild controls. Native and standalone OPFS/cache-only hosts use synthetic local fixtures and strictly hidden windows. Original comparison is pinned to supplied Obsidian1.12.7 selected components and declared ports, not a universal latest/full-app/platform/deployment claim. Private deliveries stay separate. The full four-control Settings child remains in progress for config-folder override; the Bases parent remains in progress for dynamic reference source rewriting.";
  config.reproduction = "Use the existing pinned dependencies/SDK. Exact normal gate arguments/logs are in gates.commandGroups. Root C2 collectors and accepted report/session/log/image paths are explicitly bound below; their fixtures are synthetic and local. No OS clipboard, foreground host, external callback delivery or hosted/deployment evidence is implied. Run collect-root-evidence only after this builder returns a ready final config and Root has independently reviewed/accepted all inputs; collection and Beads mutations are separate Root actions.";
  const modelPath = CAMPAIGN + "/candidate-2/source.json", model = await json(modelPath), modelPaths = new Set(model.sources.map(entry => entry.path));
  assert.equal(model.sourceFingerprint, FINAL_SOURCE); assert.equal(model.sources.length, FINAL_INPUTS); assert.equal(sha(JSON.stringify(model.sources)), FINAL_SOURCE);
  const archiveReceipt = CAMPAIGN + "/candidate-2-source-archive.json", archive = await json(archiveReceipt), archivePath = CAMPAIGN + "/candidate-2-source.zip";
  assert.equal(archive.sourceFingerprint, FINAL_SOURCE); assert.equal(archive.sha256, ARCHIVE_SHA); assert.equal(archive.entries.length, FINAL_INPUTS);
  for (const key of ["allInputs", "crc32", "rawSha256", "normalizedSha256", "sourceUnchanged"]) assert.equal(archive.verified[key], true);
  assert.equal((await fileHash(within(root, archivePath).absolute)).sha256, ARCHIVE_SHA);
  config.source = { model: modelPath, fingerprint: FINAL_SOURCE, inputs: FINAL_INPUTS, archive: archivePath, archiveReceipt, archiveSha256: ARCHIVE_SHA, modelSha256: pins.get(modelPath).sha256 };
  const before = await json(config.before.model), baseline = await json(config.git.baseline);
  assert.equal(before.sourceFingerprint, config.before.fingerprint); assert.equal(before.sources.length, config.before.inputs); assert.equal(baseline.head, HEAD); assert.equal(baseline.originalDirtyRecords, 2803); assert.equal(baseline.previousReceiptSha256, PREVIOUS_SHA); assert.equal(baseline.sourceFingerprint, before.sourceFingerprint);
  const previousBytes = await bytes(PREVIOUS); assert.equal(sha(previousBytes), PREVIOUS_SHA); const prior = [{ path: PREVIOUS, sha256: PREVIOUS_SHA }, ...parse(previousBytes).preservedReceipts]; assert.equal(prior.length, 29); unique(prior, row => row.path, "29 preserved receipt paths");
  for (const row of prior) assert.equal((await fileHash(within(root, row.path).absolute)).sha256, row.sha256);
  const gitStatus = await bytes(config.git.status); assert.equal(gitStatus.toString("utf8").split("\0").filter(Boolean).length, 2803);

  const journalGroups = [{ file: "preflight-commands.json", labels: ["typecheck", "debug-build", "focused-tests", "github-tests"] }, { file: "builds-commands.json", labels: ["package", "publish-web", "verify-web"] }, { file: "full-commands.json", labels: ["default-tests"] }];
  const gateRows = new Map(); config.gates.commandGroups = [];
  for (const group of journalGroups) {
    const file = CAMPAIGN + "/candidate-2/" + group.file, rows = await optional(file, "The normal command journal is not yet terminal/available.");
    if (!rows) continue;
    assert.ok(Array.isArray(rows)); assert.ok(rows.every(row => group.labels.includes(row.label))); unique(rows, row => row.label, file);
    if (JSON.stringify(rows.map(row => row.label)) !== JSON.stringify(group.labels)) blockers.push({ input: file, reason: "The complete expected ordered gate group is not present.", expected: group.labels, actual: rows.map(row => row.label) });
    const steps = [];
    for (const row of rows) {
      validArgs(row.label, row.args, modelPaths); assert.ok(typeof row.exe === "string" && row.exe); assert.ok(!gateRows.has(row.label));
      const log = CAMPAIGN + "/candidate-2/" + row.label + ".log"; let logBytes;
      try { logBytes = await bytes(log); } catch (error) { if (error.code !== "ENOENT") throw error; blockers.push({ input: log, reason: "The gate log does not exist." }); }
      if (row.exitCode !== 0) blockers.push({ input: file, reason: "Gate is failed or not terminal: " + row.label, exitCode: row.exitCode ?? null });
      steps.push({ label: row.label, log, args: [...row.args] }); gateRows.set(row.label, { ...row, log, logBytes });
    }
    config.gates.commandGroups.push({ file, steps });
  }
  for (const label of REQUIRED_GATES) if (!gateRows.has(label)) blockers.push({ input: "gate:" + label, reason: "Required terminal gate is missing." });
  config.gates.typecheckLog = CAMPAIGN + "/candidate-2/typecheck.log"; config.gates.debugLog = CAMPAIGN + "/candidate-2/debug-build.log"; config.gates.verifyWebLog = CAMPAIGN + "/candidate-2/verify-web.log";
  if (gateRows.get("typecheck")?.logBytes) assert.equal(gateRows.get("typecheck").logBytes.toString("utf8").trim(), "");
  if (gateRows.get("debug-build")?.logBytes) { assert.match(gateRows.get("debug-build").logBytes.toString("utf8"), /Build succeeded\./); assert.match(gateRows.get("debug-build").logBytes.toString("utf8"), /0 Error\(s\)/); }
  if (gateRows.get("verify-web")?.logBytes) assert.match(gateRows.get("verify-web").logBytes.toString("utf8"), /Verified standalone WASM/);
  config.gates.tests = [];
  for (const [id, label] of [["default", "default-tests"], ["github", "github-tests"], ["focusedOverlapping", "focused-tests"]]) {
    const row = gateRows.get(label); let expected = null;
    if (row?.logBytes) try { expected = passedCounts(row.logBytes); } catch (error) { blockers.push({ input: row.log, reason: "No complete all-passed terminal suite summary: " + error.message }); }
    config.gates.tests.push({ id, log: CAMPAIGN + "/candidate-2/" + label + ".log", expected });
  }
  const defaultSource = (await bytes("tools/default-test-files.mjs")).toString("utf8"); assert.ok(!defaultSource.includes('"tests/github-vault.test.mjs"'));

  const work = ".runtime/package/run-k0zLfV", manifestPath = work + "/out/release-manifest.json", release = await json(manifestPath), portable = work + "/out/" + release.artifacts.portableZip.file;
  assert.equal(release.source.coreVerificationInputs, FINAL_SOURCE); assert.equal(release.sourceUnchangedDuringBuild, true); assert.equal(release.artifacts.portableZip.entries, 1134);
  assert.equal((await stat(within(root, portable).absolute)).size, release.artifacts.portableZip.bytes);
  const stage = work + "/stage/Slopsidian", stageCore = stage + "/resources/app/src/RonSijm.Slopsidian/wwwroot/core-verification.json", webCore = CAMPAIGN + "/candidate-2/published-web/wwwroot/core-verification.json";
  for (const path of [stageCore, webCore]) assert.equal((await json(path)).sourceFingerprint, FINAL_SOURCE);
  config.package = { manifest: manifestPath, portable, stage, stageCore, webCore, members: release.artifacts.portableZip.entries };
  const runtimePath = name(runtimeAdditions ?? CAMPAIGN + "/root-evidence-builder-package-runtime.json"), runtime = await optional(runtimePath, "Pin post-build Data/ additions only after all app actors are terminal; never delete or silently ignore them.");
  config.package.runtimeAdditions = null;
  if (runtime) {
    assert.equal(runtime.status, "terminal-runtime-additions-pinned"); assert.equal(runtime.actorsTerminalAcknowledged, true); assert.equal(runtime.stableTwoReads, true); assert.equal(runtime.sourceFingerprint, FINAL_SOURCE); assert.equal(runtime.stage, stage); assert.equal(runtime.portable, portable); assert.equal(runtime.portableSha256, release.artifacts.portableZip.sha256); assert.equal(runtime.zipPayloadMembers, config.package.members); assert.equal(runtime.entries.length, runtime.runtimeFiles); assert.equal(runtime.actualStageFiles, runtime.zipPayloadMembers + runtime.entries.length);
    unique(runtime.entries, row => row.path, "Runtime additions must be unique");
    for (const row of runtime.entries) { assert.ok(row.path.startsWith("Data/") && !row.path.includes("\\") && row.path.split("/").every(part => part && part !== "." && part !== "..")); assert.ok(Number.isSafeInteger(row.bytes) && row.bytes >= 0); assert.match(row.sha256, /^[a-f0-9]{64}$/); }
    config.package.runtimeAdditions = runtime.entries.map(row => ({ ...row })); config.package.runtimeAdditionsReceipt = runtimePath; attachments.add(runtimePath);
  }

  for (const [key, file] of Object.entries(FRAGMENTS)) { const path = CAMPAIGN + "/" + file, value = await optional(path, "The peer-owned accepted fragment is not yet complete."); config[key] = value ?? []; if (value) { assert.ok(Array.isArray(value), key + " fragment must be a raw array"); attachments.add(path); } }
  const basesImageExtra = CAMPAIGN + "/root-evidence-builder-bases-images-extra.json";
  const automaticExtras = [];
  try { await bytes(basesImageExtra); automaticExtras.push(basesImageExtra); } catch (error) { if (error.code !== "ENOENT") throw error; blockers.push({ input: basesImageExtra, reason: "Preserve the actually reviewed current Bases captures when source-bound pointers are available." }); }
  for (const input of [...new Set([...automaticExtras, ...extras.map(name)])]) {
    const path = name(input), value = await json(path); assert.ok(value && typeof value === "object" && !Array.isArray(value), "Extra fragment is an explicit object of arrays");
    for (const [key, entries] of Object.entries(value)) { assert.ok(["cohorts", "excluded", "externalLogs", "images", "attachments"].includes(key)); assert.ok(Array.isArray(entries)); if (key === "attachments") for (const file of entries) await attach(file); else config[key].push(...entries); }
    attachments.add(path);
  }
  unique(config.cohorts, row => row.id, "Duplicate cohort id"); unique(config.excluded, row => row.id, "Duplicate excluded id"); unique(config.images, row => row.target, "Duplicate image target"); unique(config.images, row => name(row.source), "Duplicate source image"); unique(config.externalLogs, row => row.path, "Duplicate external log");
  const filesCohorts = config.cohorts.filter(row => row.family === "files"); if (filesCohorts.length !== 9) blockers.push({ input: "cohorts:files", reason: "Root's nine final Files cohorts are required; do not infer them from private results.", expected: 9, actual: filesCohorts.length });
  const requiredCoverage = [["advanced", "before", ["native", "opfs", "readonly"]], ["advanced", "current", ["native", "opfs", "readonly"]], ["bookmarks-apps", "current", ["native", "opfs", "readonly"]], ["bookmarks-restart", "current", ["native", "opfs", "readonly"]], ["bookmarks-epochs", "current", ["native", "opfs", "readonly"]], ["folding", "current", ["native", "opfs"]], ["bases", "current", ["native", "opfs"]]];
  for (const [family, scope, expected] of requiredCoverage) { const actual = [...new Set(config.cohorts.filter(row => row.family === family && row.scope === scope).flatMap(row => row.hosts.map(host => host.id)))].sort(); if (JSON.stringify(actual) !== JSON.stringify([...expected].sort())) blockers.push({ input: "coverage:" + family + ":" + scope, reason: "Required accepted host coverage is incomplete.", expected, actual }); }
  if (!config.images.length) blockers.push({ input: "images", reason: "Actual Root-reviewed principal captures are required." });
  if (!config.excluded.length) blockers.push({ input: "excluded", reason: "Failed/intermediate attempts must be retained separately." });
  for (const row of config.cohorts) { assert.equal(row.reviewed, true); assert.ok(row.reviewNotes && row.hosts.length); const report = await json(row.report); assert.equal(report.status, "passed"); assert.equal(pointer(report, row.sourcePointer), row.scope === "current" ? FINAL_SOURCE : before.sourceFingerprint); }
  for (const image of config.images) { assert.equal(image.reviewed, true); assert.ok(image.inspection && image.caption); const cohort = config.cohorts.find(row => row.id === image.cohort); assert.ok(cohort, "Image must bind an accepted cohort"); const report = await json(cohort.report); assert.equal(name(pointer(report, image.capturePointer)), name(image.source)); assert.equal(sha(await bytes(image.source)), image.sha256); }
  const tooling = (await bytes(CAMPAIGN + "/root-evidence-lib.mjs")).toString("utf8");
  for (const row of config.cohorts) if (!tooling.includes('"' + row.family + '"')) blockers.push({ input: "tooling-family:" + row.family, reason: "The peer fragment requires a Root-owned schema/lib compatibility update." });

  config.unitEvidence = [];
  for (const [id, base, redKey, greenKey, baselineCopies, rowsKey] of [
    ["folding-readiness", ".runtime/editor-fold-readiness-2026-12-30", "redBefore", "focusedAfter", [["editor-folding.before.ts", "client/editor-folding.ts"], ["editor-folding.before.test.mjs", "tests/editor-folding.test.mjs"]], "delta"],
    ["cache-rebuild-queue", ".runtime/cache-rebuild-queue-2026-12-30", "redBefore", "greenAfter", [["metadata.ts.before", "client/metadata.ts"], ["files-advanced-preferences.test.mjs.before", "tests/files-advanced-preferences.test.mjs"]], "ownedPaths"],
  ]) {
    const reportPath = base + "/report.json", reportBytes = await bytes(reportPath), report = parse(reportBytes), rows = report[rowsKey], sourceFiles = [];
    for (const [file, current] of baselineCopies) { const row = rows.find(row => row.path === current), b = await bytes(base + "/" + file); assert.equal(sha(b), row.baseline.raw); sourceFiles.push({ file: base + "/" + file, sha256: sha(b), normalized: sha(norm(b)) }); }
    for (const row of rows) { const b = await bytes(row.path); assert.equal(sha(b), row.final.raw); sourceFiles.push({ file: row.path, sha256: sha(b), normalized: sha(norm(b)), currentPath: row.path }); }
    const logs = [];
    for (const key of [redKey, greenKey]) { const spec = report[key], path = base + "/" + spec.path, b = await bytes(path), expected = testCounts(b); assert.equal(sha(b), spec.sha256); for (const count of ["tests", "pass", "fail", "cancelled", "skipped", "todo"]) assert.equal(expected[count], spec[count]); logs.push({ file: path, expected }); }
    config.unitEvidence.push({ id, report: reportPath, reportSha256: sha(reportBytes), assertions: [{ pointer: "/sourceFrozen", equals: true }, { pointer: id === "folding-readiness" ? "/newReadinessTests" : "/regressions/count", equals: id === "folding-readiness" ? 6 : 7 }], logs, sourceFiles });
    for (const file of await readdir(within(root, base).absolute)) if (/\.(?:json|log|mjs)$/.test(file)) await attach(base + "/" + file);
  }

  config.privateDeliveries = [];
  for (const [id, directory, file, fingerprintKey, description] of [
    ["bookmarks", "Docs/Engineering/BookmarkTargetContract/2026-12-30", "manifest.json", "sourceFingerprint", "Promoted private Bookmarks evidence remains separate from combined C2. Its full default gate passed 7292/7293 and failed overall; the isolated 13/14 folding diagnosis and all red/green/history are preserved. No private runtime/test count is added to combined acceptance."],
    ["files", "Docs/Engineering/FilesBatches/2026-12-30", "manifest.json", "finalSource", "Promoted private FilesBatches campaign preserves accepted/excluded outcomes and original payload bindings. Its 270 files are separate evidence, not the nine current root Files cohorts."],
    ["bases", "Docs/Engineering/BasesValueFamilies/2026-12-30", "payload-manifest.json", "sourceFingerprint", "The promoted private C6 Bases delivery (51 payload files) remains byte-identical and separate from main C2. Its private C5 default run recorded 6919/7293 passes and 374 failures with missing Debug-host errors; original failed runs and the owned-before-layout correction are retained. The private 12438 Bases tests/corpora are not extra combined current test counts."],
  ]) {
    const path = directory + "/" + file, b = await bytes(path), manifest = parse(b); assert.ok(Array.isArray(manifest.files) && manifest.files.length); assert.match(manifest[fingerprintKey], /^[a-f0-9]{64}$/);
    config.privateDeliveries.push({ id, scope: "private", description, sourceFingerprint: manifest[fingerprintKey], manifest: path, sha256: sha(b), directory, files: manifest.files.length, entriesPointer: "/files", pathKey: "path", hashKey: "sha256", bytesKey: "bytes" });
  }

  config.contracts = []; config.dispositions = [];
  const contractSources = [];
  if (contracts) {
    const path = name(contracts); assert.ok(!INITIAL_CONTRACTS.includes(path), "Final --contracts must name a fresh archived snapshot, not an initial snapshot."); contractSources.push({ path, value: await json(path) }); attachments.add(path);
  } else {
    blockers.push({ input: "--contracts", reason: "Supply an explicit fresh full contract snapshot path after Root's final acceptance/status updates. Draft alone may retain initial IP snapshots." });
    for (const path of INITIAL_CONTRACTS) contractSources.push({ path, value: await json(path) });
  }
  const advisoryPath = CAMPAIGN + "/build-advisory-bead.json", advisory = await json(advisoryPath); assert.equal(advisory.id, "Slopsidian-rwb"); assert.equal(advisory.status, "open");
  if (!contractSources.some(source => snapshotEntries(source.value).some(row => row.issue.id === "Slopsidian-rwb"))) contractSources.push({ path: advisoryPath, value: advisory });
  attachments.add(advisoryPath);
  for (const { path, value } of contractSources) for (const entry of snapshotEntries(value)) {
    const issue = entry.issue; assert.ok(issue && typeof issue.id === "string" && typeof issue.status === "string" && typeof issue.description === "string" && issue.description.trim(), "Full raw issue required");
    if (!SELECTED_ISSUES.has(issue.id)) continue;
    assert.ok(!config.contracts.some(row => row.issue === issue.id), "Duplicate full contract " + issue.id);
    config.contracts.push({ issue: issue.id, file: path, sha256: pins.get(path).sha256, pointer: entry.pointer, status: issue.status }); config.dispositions.push(disposition(issue));
  }
  for (const id of REQUIRED_ISSUES) if (!config.contracts.some(row => row.issue === id)) blockers.push({ input: "contract:" + id, reason: "Required complete issue is missing from the supplied snapshot." });
  for (const id of ["Slopsidian-v16.15.6", "Slopsidian-dej.19"]) { const spec = config.contracts.find(row => row.issue === id); if (spec) assert.equal(spec.status, "in_progress", "Preserve the unfinished parent contract: " + id); }
  if (config.contracts.some(row => row.issue === "Slopsidian-rwb")) assert.equal(config.contracts.find(row => row.issue === "Slopsidian-rwb").status, "open", "The build-reported warning remains an open follow-up on this unchanged source");
  config.remaining.push({ issue: "Slopsidian-rwb", description: "C2 publish reported NU1903 for pinned Microsoft.Extensions.Validation10.0.13 / GHSA-rqwp-67g9-2w53. Keep the warning and full open follow-up; future verified pinned remediation must rerun the established gates. No dependency/SDK change or exploit claim belongs to this batch." });

  const extraAttachments = [
    ...INITIAL_CONTRACTS, "root-evidence-schema.md", "root-evidence-config.template.json", "root-evidence-preparation.json", "root-evidence-verifier-revision.json", "root-evidence-ack-test.log",
    "bookmarks-api-evidence.json", "bookmarks-api-before.json", "bookmarks-api-red-before-1.log", "bookmarks-api-green-1.log", "bookmarks-api-focused-final-1.log", "bookmarks-api-bases-fixtures-final-1.log", "bookmarks-api-initial-load-clarification.json", "bookmarks-api-initial-load-constructor.js", "bookmarks-api-initial-load-probe.mjs", "bookmarks-api-initial-load-probe.log",
    "bookmarks-check-apps.mjs", "bookmarks-check-restart.mjs", "bookmarks-check-epochs.mjs", "bookmarks-fixture.mjs", "bookmarks-hidden-session.mjs", "bookmarks-replay-drivers.json", "bookmarks-target.json", "promoted-bookmarks.json", "bookmarks-promoted-verification.log",
    "bases-current-check-apps.mjs", "bases-main-c2-hosts.json", "bases-c2-collector-revision.json", "bases-c2-readonly-verification.mjs", "bases-c2-readonly-verification.log", "bases-docs-promotion-receipt.json", "bases-promoted-readonly-verification.log", "bases-c2-integration-paths.json", "bases-worker-final-report.json", "bases-c2-image-review.json",
    "root-progress-beads-journal.json", "root-progress-comment.txt", "root-progress-source.json", "record-root-progress.mjs", "full-failure-diagnosis-1.log", "inspect-failed-default.mjs", "settings-fixture-final-1.log", "candidate-1-source-archive.json", "candidate-1-source.zip",
    "build-advisory-bead.json", "build-advisory-beads-journal.json", "beads-advisory-search.json", "record-build-advisory.mjs", "root-evidence-package-runtime.mjs", "root-evidence-builder-package-runtime.log",
    "root-evidence-builder-usage.md", "root-evidence-builder-selftest.mjs", "root-evidence-builder-selftest.log",
    "candidate-1/source.json", "candidate-1/full-commands.json", "candidate-1/default-tests.log", "candidate-1/preflight-commands.json", "candidate-1/builds-commands.json",
    "test-fixtures-c1/before.json", "test-fixtures-c1/edit-plan.json", "test-fixtures-c1/final.json", "test-fixtures-c1/focused-final-1.log", "test-fixtures-c1/red-diagnostics.txt",
  ];
  for (const path of extraAttachments) await attach(path.startsWith(".runtime/") ? path : CAMPAIGN + "/" + path, false);
  for (const file of await readdir(within(root, CAMPAIGN).absolute)) {
    if (/^beads-(?:comments|children)-Slopsidian-(?:dej\.19|tyv\.21|6rz\.4|v16\.15)/.test(file)
      || /^(?:check-|hidden-session|native-files-reference|retain-advanced-reference|bind-replay-target|files-main-prepare|files-main-preparation|folding-|promoted-files|parent-acceptance-audit|merge-|candidate-1-failure-map|graph-inspection|inspection-commands|integration-|root-focused|exclusions-|bases-exclusions|affected-views|advanced-new|before-advanced|advanced-current|advanced-details|editor-folding-main|contracts-|beads-.*(?:disposition|contract)|record-.*(?:closure|disposition)|.*-cas-)/.test(file) && /\.(?:mjs|json|log|md)$/.test(file)
      || /^root-evidence-(?:files-|ack-test|builder-selftest)/.test(file) && /\.(?:mjs|json|log)$/.test(file)) await attach(CAMPAIGN + "/" + file);
  }
  async function attachReference(prefix) { for (const entry of await readdir(within(root, prefix).absolute, { withFileTypes: true })) { const path = prefix + "/" + entry.name; if (entry.isDirectory()) await attachReference(path); else if (/\.(?:mjs|js|json|txt)$/.test(entry.name)) await attach(path); } }
  await attachReference(CAMPAIGN + "/reference");
  await attach(CAMPAIGN + "/root-evidence-build-config.mjs");
  for (const row of config.unitEvidence) for (const file of row.sourceFiles) attachments.delete(name(file.file));
  config.attachments = [...attachments].sort();
  assert.ok(config.attachments.every(path => !/-portable\.zip$/i.test(path)), "Portable ZIPs are external package bindings, never copied attachments");
  const knownCounts = Object.fromEntries(config.gates.tests.map(row => [row.id, row.expected]));
  config.builder = { id: "root-evidence-build-config-v1", mode: draft ? "draft" : "final", sourceModel: { path: modelPath, sha256: pins.get(modelPath).sha256 }, explicitFreshContracts: contracts ? { path: name(contracts), sha256: pins.get(name(contracts)).sha256 } : null, terminalRuntimeAdditions: runtime ? { path: runtimePath, sha256: pins.get(runtimePath).sha256, files: runtime.runtimeFiles, bytes: runtime.runtimeBytes } : null, inputs: [...pins.values()].sort((a, b) => a.path.localeCompare(b.path)), parsedGateCounts: knownCounts, requiredGateLabels: REQUIRED_GATES, preservedAnchors: { head: HEAD, stagedEntriesRequired: 0, originalDirtyRecords: 2803, priorReceipts: 29, previousReceiptSha256: PREVIOUS_SHA }, suppliedFilesCohorts: filesCohorts.length, blockers, collectionPerformed: false, trackerMutations: false, privateEvidenceIsNotCombinedAcceptance: true };
  config.readyForCollection = !draft && blockers.length === 0;
  return { config, blockers };
}

export async function writeConfig({ root, contracts, extras = [], runtimeAdditions, draft = false, output }) {
  root = resolve(root); const result = await buildConfig({ root, contracts, extras, runtimeAdditions, draft });
  const defaultOutput = CAMPAIGN + (draft ? "/root-evidence-config.draft.json" : "/root-evidence-builder-final-config.json"), target = within(root, output ?? defaultOutput);
  assert.equal(dirname(target.name).replaceAll("\\", "/"), CAMPAIGN); assert.ok(target.name === CAMPAIGN + "/root-evidence-config.draft.json" || /^root-evidence-builder-[a-zA-Z0-9._-]+\.json$/.test(basename(target.name)), "Builder writes only its owned runtime config names");
  if (!draft && result.blockers.length) return { status: "blocked", readyForCollection: false, outputWritten: false, blockers: result.blockers };
  const data = Buffer.from(JSON.stringify(result.config, null, 2) + "\n");
  if (draft) { try { const old = parse(await readFile(target.absolute)); assert.equal(old.builder?.id, "root-evidence-build-config-v1", "Do not overwrite a foreign draft"); } catch (error) { if (error.code !== "ENOENT") throw error; } }
  await writeFile(target.absolute, data, { flag: draft ? "w" : "wx" });
  return { status: draft ? "draft-unready" : "ready-for-root-review", readyForCollection: result.config.readyForCollection, path: target.name, sha256: sha(data), sourceFingerprint: FINAL_SOURCE, sourceInputs: FINAL_INPUTS, gateCounts: result.config.builder.parsedGateCounts, acceptedCohorts: result.config.cohorts.length, filesCohorts: result.config.builder.suppliedFilesCohorts, privateDeliveries: result.config.privateDeliveries.map(row => ({ id: row.id, files: row.files })), contracts: result.config.contracts.map(row => ({ issue: row.issue, status: row.status })), blockers: result.blockers, collectionPerformed: false };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2), value = key => args.find(argument => argument.startsWith("--" + key + "="))?.slice(key.length + 3);
  for (const arg of args) assert.ok(arg === "--draft" || /^(?:--root|--contracts|--extra|--runtime-additions|--out)=/.test(arg), "Unknown builder argument " + arg);
  const result = await writeConfig({ root: resolve(value("root") ?? process.cwd()), contracts: value("contracts"), extras: args.filter(arg => arg.startsWith("--extra=")).map(arg => arg.slice(8)), runtimeAdditions: value("runtime-additions"), draft: args.includes("--draft"), output: value("out") });
  process.stdout.write(JSON.stringify(result) + "\n"); if (result.status === "blocked") process.exitCode = 2;
}
