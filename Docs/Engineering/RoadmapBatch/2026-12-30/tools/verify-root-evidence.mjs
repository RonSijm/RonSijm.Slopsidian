import assert from "node:assert/strict";
import { readFile, realpath } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DOCS, InputStore, TOOL_NAMES, parse, sha, validateRootEvidence, verifyGuide, verifyPayload, within } from "./root-evidence-lib.mjs";

/** Read-only: no file writes, host/build/test launches, tracker calls or commands
 * from configuration. The only subprocesses are fixed read-only Git queries. */
export async function verifyRootEvidence({ root, docs = DOCS, receiptSha256 }) {
  assert.match(receiptSha256, /^[a-f0-9]{64}$/, "Supply the receipt hash independently recorded from collection");
  root = await realpath(root); docs = within(root, docs).absolute;
  const receiptBytes = await readFile(join(docs, "receipt.json")); assert.equal(sha(receiptBytes), receiptSha256);
  const receipt = parse(receiptBytes); assert.equal(receipt.schemaVersion, 1); assert.equal(receipt.status, "verified-scoped-root-evidence"); assert.equal(receipt.docs, DOCS);
  const manifestBytes = await readFile(join(docs, "manifest.json")); assert.equal(sha(manifestBytes), receipt.manifestSha256);
  const manifest = parse(manifestBytes); await verifyPayload(docs, manifest); assert.equal(manifest.sourceFingerprint, receipt.validation.source.fingerprint);
  assert.deepEqual(receipt.tools.map(tool => tool.name), TOOL_NAMES);
  for (const tool of receipt.tools) { assert.equal(sha(await readFile(join(import.meta.dirname, tool.name))), tool.sha256, "Executing evidence tooling changed after publication"); }
  const configBytes = await readFile(join(docs, "config.json")); assert.equal(sha(configBytes), receipt.configSha256); const config = parse(configBytes);
  const store = new InputStore(root, { docs, inputs: receipt.inputs, externals: receipt.externals, externalLogs: config.externalLogs });
  assert.deepEqual(await store.json(receipt.configOrigin, "control"), config);
  const current = await validateRootEvidence(root, config, store); assert.deepEqual(current, receipt.validation, "Read-only logical validation must reproduce the published verdict");
  await verifyGuide(root, docs, config, current, receipt.inputs);
  for (const tool of receipt.tools) { await store.capture(tool.origin, "tooling"); }
  assert.deepEqual(store.lists(), { inputs: receipt.inputs, externals: receipt.externals });
  return { status: "verified", sourceFingerprint: current.source.fingerprint, sourceInputs: current.source.inputs, receiptSha256, manifestSha256: receipt.manifestSha256, payloadFiles: manifest.files.length, portableMembers: current.package.members, distinctDefaultAndGithubTests: current.gates.distinctDefaultAndGithub, focusedOverlappingTests: current.gates.tests.focusedOverlapping.tests, acceptedCohorts: current.cohorts.length, acceptedHostRuns: current.cohorts.reduce((sum, cohort) => sum + cohort.hosts.length, 0), strictHiddenWindows: current.cohorts.flatMap(cohort => cohort.hosts).reduce((sum, host) => sum + host.session.windows, 0), reviewedImages: current.images.length, retainedPriorReceipts: current.git.priorReceipts.length, originalDirtyRecordsRetained: current.git.originalDirtyRecords, gitIndexEmpty: true, noWritesOrHostLaunches: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const value = key => process.argv.find(argument => argument.startsWith("--" + key + "="))?.slice(key.length + 3);
  process.stdout.write(JSON.stringify(await verifyRootEvidence({ root: resolve(value("root") ?? process.cwd()), docs: value("docs") ?? DOCS, receiptSha256: value("receipt-sha256") })) + "\n");
}
