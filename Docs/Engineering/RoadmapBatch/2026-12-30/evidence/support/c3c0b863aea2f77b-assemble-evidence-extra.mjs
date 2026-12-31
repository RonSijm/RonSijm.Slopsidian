import assert from "node:assert/strict";
import { readFile, readdir, writeFile, stat } from "node:fs/promises";
import { resolve, relative, dirname, basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { InputStore, assertions, pointer, within, auditSession } from "../root-evidence-lib.mjs";

const campaign = dirname(fileURLToPath(import.meta.url));
const root = resolve(campaign, "../../..");
const name = path => relative(root, path).replaceAll("\\", "/");
const prefix = name(campaign);
const source = "90b33c2c45d592267e24b65bc9339612e1dbff4fe133d4c90117fd2d1654784f";
const json = async path => JSON.parse((await readFile(resolve(root, path), "utf8")).replace(/^\uFEFF/, ""));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const mapping = await json(prefix + "/root-cohort-map.json");
assert.equal(mapping.source, source);
assert.equal(mapping.inputs, 1360);
assert.equal(mapping.cohorts.length, 9);
const extra = { cohorts: [], images: [], excluded: [], externalLogs: [], attachments: [] };
const rawByCohort = new Map();
const selected = {
  parity: ["pointer", "sorts", "drags", "preserved", "visualStyles", "bytesBefore", "bytesAfter", "epoch", "freshEpochReview", "forcedReadonly", "narrow", "inputs"],
  copy: ["preserved", "retiredSource", "retiredReceiver", "storageRefusals", "partial", "products", "retry", "rootReview", "creationReview", "dragReview", "retainedDragSource", "forcedReadonly", "allRecordedProductInputsTrusted", "originals", "finalCopies"],
  move: ["preserved", "collision", "products", "partial", "created", "retiredMenu", "retired", "dirtyReference", "readonlyForced", "readonlyEngine", "narrow"]
};
const readonly = [];
for (const item of mapping.cohorts) {
  const raw = await json(item.rawReport), detail = raw[item.detail];
  assert.equal(sha(await readFile(resolve(root, item.rawReport))), item.rawReportSha256);
  assert.equal(raw.status, "passed");
  assert.equal(raw.sourceFingerprint, source);
  assert.equal(detail.status, "passed");
  assert.equal(detail.checks.length, item.featureGroups);
  assert.equal(detail.initial.readOnly, item.environment === "readonly");
  for (const group of [detail.ownerCleanup, detail.cleanup]) for (const value of Object.values(group)) assert.equal(value, true);
  if (item.case === "parity") assert.deepEqual(detail.bytesAfter, detail.bytesBefore);
  const p = "/" + item.detail;
  const a = [
    { pointer: p + "/status", equals: "passed" },
    { pointer: p + "/checks", equals: detail.checks },
    { pointer: p + "/initial/readOnly", equals: item.environment === "readonly" },
    { pointer: p + "/ownerCleanup", equals: detail.ownerCleanup },
    { pointer: p + "/cleanup", equals: detail.cleanup },
    { pointer: "/errorLogAudit/expected", equals: 0 },
    { pointer: "/errorLogAudit/records", equals: 0 },
    { pointer: "/errorLogAudit/unexpected", equals: [] },
    { pointer: "/errorLogAudit/includesFinalTeardown", equals: true }
  ];
  for (const key of selected[item.case]) if (Object.hasOwn(detail, key)) a.push({ pointer: p + "/" + key, equals: detail[key] });
  if (item.environment === "readonly") {
    for (const field of ["cachedMount", "cachedMountAfter"]) {
      assert.equal(raw[field].cached, true); assert.equal(raw[field].readOnly, true);
      assert.equal(raw[field].counters.api, 0); assert.equal(raw[field].counters.raw, 0);
      a.push({ pointer: "/" + field, equals: raw[field] });
    }
    assert.equal(raw.cachedMount.root, raw.cachedMountAfter.root);
    readonly.push({ case: item.case, report: item.rawReport, sourceFingerprint: source, detail: item.detail, featureGroups: item.featureGroups, windows: item.windowCount, readOnly: detail.initial.readOnly, checks: detail.checks, cachedMount: raw.cachedMount, cachedMountAfter: raw.cachedMountAfter, ownerCleanup: detail.ownerCleanup, cleanup: detail.cleanup, errorRecords: raw.errorLogAudit.records, normalShutdown: raw.browserShutdown });
  }
  const id = "files-current-" + item.environment + "-" + item.case;
  const log = item.host === "native" ? join(dirname(item.rawReport), "navigation-controls-smoke.log").replaceAll("\\", "/") : name(raw.hostLog);
  const session = { pointer: "", kind: "files-smoke", host: item.host, provider: item.provider, case: item.case, sourceFingerprint: source, file: item.rawReport, log, windows: item.windowCount, groups: item.featureGroups };
  extra.cohorts.push({ id, family: "files", scope: "current", case: item.case, report: item.rawReport, sourcePointer: "/sourceFingerprint", reviewed: true,
    reviewNotes: "Actual combined MAIN candidate2 synthetic " + item.environment + " " + item.case + " workflow. Binds exact mixed-selection/transfer outcomes, owner/byte cleanup, actual quiet error journals and normal hidden teardown. Native comparison is limited to the exact supplied Obsidian 1.12.7 components, with physical cross-window OS drag transport and mobile equivalence not claimed. Dirty reference rewrites are explicitly refused before movement; the broader limitation remains tracked separately.",
    assertions: [{ pointer: "/status", equals: "passed" }, { pointer: "/sourceFingerprint", equals: source }],
    hosts: [{ id: item.environment, pointer: "", checksPointer: p + "/checks", checks: item.featureGroups, assertions: a, session }] });
  rawByCohort.set(id, raw);
}
const imageReview = await json(prefix + "/image-review-final.json");
assert.equal(imageReview.images.length, 5);
for (const image of imageReview.images) {
  const cohort = image.path.includes("/readonly-parity-1/") ? "files-current-readonly-parity" : "files-current-native-parity";
  const raw = rawByCohort.get(cohort);
  const key = cohort.includes("-native-") ? "mixedCopyToCaptures" : "captures";
  const index = raw[key].findIndex(entry => within(root, entry.path).name === within(root, image.path).name);
  assert.ok(index >= 0, "An inspected image must have its exact raw capture path");
  const capture = raw[key][index], bytes = await readFile(resolve(root, image.path));
  assert.equal(bytes.length, image.bytes); assert.equal(sha(bytes), image.sha256);
  assert.equal(capture.sha256, image.sha256); assert.equal(capture.bytes, image.bytes);
  extra.images.push({ cohort, source: image.path, target: "files-c2-" + basename(image.path), sha256: image.sha256, caption: image.fixture + ". " + image.caption, reviewed: true, inspection: image.inspection + ". " + image.caption, capturePointer: "/" + key + "/" + index + "/path" });
}

const revisions = (await readdir(join(campaign, "revisions"), { withFileTypes: true })).filter(entry => entry.isFile()).map(entry => prefix + "/revisions/" + entry.name);
const failedDefinitions = [
  { index: 1, id: "files-excluded-native-parity-1", folder: null, reason: "Collector preparation failed before application launch: obsolete package/web manifest locators caused a missing config import. Original failed log and both locator revisions are retained; no runtime acceptance is assigned." },
  { index: 2, id: "files-excluded-opfs-parity-1", folder: "opfs-parity-1", reason: "Collector cleanup guard still named the old fixture parent after relocation. The overall run remains failed and excluded despite four completed groups and normal shutdown; the exact paired parent/prefix correction and failed report/journals are retained. The retained fixture/profile tree is not published." },
  { index: 3, id: "files-excluded-native-copy-1", folder: "native-copy-1", reason: "Copied test fixture helper rejected the fresh nested fixture path before the first copy feature group. Original failed report, normal-exit/error journals and narrow copied-helper revisions are retained. No production source, original safety assertions or error allowance changed." }
];
for (const entry of failedDefinitions) {
  const descriptor = await json(prefix + "/excluded-attempts-" + entry.index + ".json");
  const files = [prefix + "/excluded-attempts-" + entry.index + ".json", prefix + "/" + (entry.folder ?? "native-parity-1") + ".log", ...revisions];
  if (entry.folder) {
    const dir = join(campaign, "runs", entry.folder);
    for (const file of await readdir(dir, { withFileTypes: true })) if (file.isFile() && /\.(json|jsonl|log|txt)$/i.test(file.name)) files.push(name(join(dir, file.name)));
    if (descriptor.report) assert.ok(files.includes(descriptor.report));
  }
  extra.excluded.push({ id: entry.id, reason: entry.reason, files: [...new Set(files)] });
}
const readonlyPath = prefix + "/readonly-evidence-summary.json";
await writeFile(resolve(root, readonlyPath), JSON.stringify({ status: "three-actual-readonly-cohorts", sourceFingerprint: source, inputs: 1360, cohorts: readonly, groups: 7, windows: 6, limits: "Actual cache-only synthetic repository with no API/raw network reads. Increased cache-hit counts are expected reads, not writes. Physical permissions, remote repository behavior, mobile hosts and OS transport are not inferred." }, null, 2) + "\n", { flag: "wx" });

for (const file of await readdir(campaign, { withFileTypes: true })) if (file.isFile() && /\.(mjs|json|log|md)$/i.test(file.name) && !["evidence-config-extra.json", "evidence-extra-self-verification.json"].includes(file.name)) extra.attachments.push(name(join(campaign, file.name)));
extra.attachments.push(...revisions);
for (const item of mapping.cohorts) extra.attachments.push(item.rawReport, item.driverLog, item.launcherReceipt);
extra.attachments = [...new Set(extra.attachments)].sort();

const store = new InputStore(root, { externalLogs: [] }), audited = [];
for (const cohort of extra.cohorts) {
  const raw = await store.json(cohort.report, "cohorts"); assertions(raw, cohort.assertions);
  const host = cohort.hosts[0]; assertions(raw, host.assertions);
  assert.equal(pointer(raw, host.checksPointer).length, host.checks);
  const result = await auditSession(root, store, host.session, pointer(raw, host.session.pointer));
  audited.push({ id: cohort.id, checks: host.checks, windows: host.session.windows, session: result });
}
for (const image of extra.images) {
  const raw = rawByCohort.get(image.cohort);
  assert.equal(within(root, pointer(raw, image.capturePointer)).name, within(root, image.source).name);
  assert.equal(sha(await store.bytes(image.source, "images")), image.sha256);
}
const accepted = new Set(extra.cohorts.map(cohort => cohort.report));
for (const entry of extra.excluded) for (const path of entry.files) { assert.ok(!accepted.has(path)); await store.capture(path, "excluded"); }
for (const path of extra.attachments) await store.capture(path, "attachments");
assert.equal(new Set(extra.cohorts.map(cohort => cohort.id)).size, 9);
assert.equal(new Set(extra.images.map(image => image.target)).size, 5);
assert.equal(audited.reduce((sum, entry) => sum + entry.checks, 0), 49);
assert.equal(audited.reduce((sum, entry) => sum + entry.windows, 0), 18);
const output = JSON.stringify(extra, null, 2) + "\n";
await writeFile(join(campaign, "evidence-config-extra.json"), output, { flag: "wx" });
const verification = { status: "passed", scope: "Files fragment only; no global-root acceptance or collection", sourceFingerprint: source, inputs: 1360, cohorts: audited, groups: 49, windows: 18, images: 5, excludedAttempts: 3, attachments: extra.attachments.length, externalLogs: [], inputFiles: store.lists().inputs.length, extraSha256: sha(output), extraBytes: Buffer.byteLength(output), readonlySummary: readonlyPath, limits: "Read-only verification of retained evidence; no new application, test suite, build, source, Docs or tracker writes." };
await writeFile(join(campaign, "evidence-extra-self-verification.json"), JSON.stringify(verification, null, 2) + "\n", { flag: "wx" });
console.log(JSON.stringify({ status: "passed", file: prefix + "/evidence-config-extra.json", sha256: verification.extraSha256, bytes: verification.extraBytes, cohorts: 9, groups: 49, windows: 18, images: 5, excluded: 3, attachments: extra.attachments.length, inputs: verification.inputFiles }));
