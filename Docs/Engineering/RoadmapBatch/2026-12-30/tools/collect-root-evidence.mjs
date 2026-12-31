import assert from "node:assert/strict";
import { constants } from "node:fs";
import { copyFile, lstat, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DOCS, InputStore, TOOL_NAMES, fileHash, filesIn, guide, parse, sha, validateRootEvidence, verifyGuide, verifyPayload, within } from "./root-evidence-lib.mjs";

export async function collectRootEvidence({ root, configFile, collect = false }) {
  assert.equal(collect, true, "Collection requires the explicit --collect flag after Root supplies final accepted gates/results");
  root = await realpath(root); const configPath = within(root, configFile), configBytes = await readFile(configPath.absolute), config = parse(configBytes);
  const docs = within(root, DOCS).absolute;
  try { await lstat(docs); throw Error("Refusing to overwrite an existing Docs evidence directory: " + docs); } catch (error) { if (error.code !== "ENOENT") { throw error; } }
  const store = new InputStore(root, { externalLogs: config.externalLogs });
  const validation = await validateRootEvidence(root, config, store);
  const control = await store.capture(configPath.name, "control"); store.inputs.set(control.origin, { origin: control.origin, target: "config.json", bytes: control.bytes, sha256: control.sha256 });
  const tools = [];
  for (const name of TOOL_NAMES) {
    const origin = relative(root, join(import.meta.dirname, name)).replaceAll("\\", "/"), file = await store.capture(origin, "tooling");
    const entry = { origin: file.origin, target: "tools/" + name, bytes: file.bytes, sha256: file.sha256 }; store.inputs.set(file.origin, entry); tools.push({ name, ...entry });
  }
  for (const image of validation.images) { const entry = store.inputs.get(image.origin); assert.ok(entry); store.inputs.set(image.origin, { ...entry, target: image.target }); }
  const bindings = store.lists(); assert.equal(new Set(bindings.inputs.map(entry => entry.target)).size, bindings.inputs.length);
  // All expensive/live checks precede the first final-Docs write. mkdir is an
  // atomic no-overwrite claim; any later failure leaves an incomplete directory
  // without a receipt for review, never a silently overwritten earlier campaign.
  await mkdir(join(root, "Docs", "Engineering", "RoadmapBatch"), { recursive: true });
  const actualParent = await realpath(dirname(docs)); within(root, actualParent);
  await mkdir(docs);
  for (const entry of bindings.inputs) {
    const target = within(docs, entry.target).absolute; await mkdir(dirname(target), { recursive: true });
    await copyFile(store.physical.get(entry.origin), target, constants.COPYFILE_EXCL);
    const actual = await fileHash(target); assert.equal(actual.bytes, entry.bytes); assert.equal(actual.sha256, entry.sha256);
  }
  await writeFile(join(docs, "README.md"), guide(config, validation, bindings.inputs), { flag: "wx" });
  const manifest = { schemaVersion: 1, sourceFingerprint: validation.source.fingerprint, files: [] };
  for (const path of await filesIn(docs)) { manifest.files.push({ path, ...await fileHash(join(docs, path)) }); }
  await verifyPayload(docs, manifest);
  const durable = new InputStore(root, { docs, inputs: bindings.inputs, externals: bindings.externals, externalLogs: config.externalLogs });
  const copiedConfig = await durable.json(configPath.name, "control"); assert.deepEqual(copiedConfig, config);
  const rechecked = await validateRootEvidence(root, copiedConfig, durable); assert.deepEqual(rechecked, validation, "Durable logical evidence must independently reproduce every pre-copy verdict");
  await verifyGuide(root, docs, config, validation, bindings.inputs);
  for (const tool of tools) { await durable.capture(tool.origin, "tooling"); }
  assert.deepEqual(durable.lists(), bindings, "All declared logical inputs and external members must be consumed by validation");
  const manifestBytes = Buffer.from(JSON.stringify(manifest, null, 2) + "\n");
  await writeFile(join(docs, "manifest.json"), manifestBytes, { flag: "wx" });
  const receipt = { schemaVersion: 1, status: "verified-scoped-root-evidence", independentVerificationRequired: true, docs: DOCS, configOrigin: configPath.name, configSha256: sha(configBytes), manifestSha256: sha(manifestBytes), tools, ...bindings, validation };
  const bytes = Buffer.from(JSON.stringify(receipt, null, 2) + "\n"); await writeFile(join(docs, "receipt.json"), bytes, { flag: "wx" });
  return { status: "collected-awaiting-independent-verification", docs: DOCS, receiptSha256: sha(bytes), manifestSha256: sha(manifestBytes), sourceFingerprint: validation.source.fingerprint, files: manifest.files.length, distinctDefaultAndGithubTests: validation.gates.distinctDefaultAndGithub, focusedOverlappingTests: validation.gates.tests.focusedOverlapping.tests, acceptedCohorts: validation.cohorts.length, images: validation.images.length, priorReceipts: validation.git.priorReceipts.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const value = key => process.argv.find(argument => argument.startsWith("--" + key + "="))?.slice(key.length + 3);
  assert.ok(value("config"), "Use --root=<Code> --config=<explicit final config> --collect");
  process.stdout.write(JSON.stringify(await collectRootEvidence({ root: resolve(value("root") ?? process.cwd()), configFile: value("config"), collect: process.argv.includes("--collect") })) + "\n");
}
