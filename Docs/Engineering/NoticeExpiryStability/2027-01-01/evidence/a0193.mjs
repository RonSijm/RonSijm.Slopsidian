import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { coreVerificationInputs } from "../../tools/core-verification-inputs.mjs";
import { sourceFingerprint } from "../../tools/release/lib.mjs";
import { listFiles, readZipEntries, sha256File } from "../../tools/release/zip.mjs";

// Read-only inputs, one explicitly requested NEW report. No builds, subprocess
// launches apart from the existing read-only Git source-fingerprint helper,
// archive extraction, repair, package cleanup, hosts, or tracker operations.
const root = resolve(import.meta.dirname, "../.."), digest = bytes => createHash("sha256").update(bytes).digest("hex");
const parameters = new Map();
for (const argument of process.argv.slice(2)) {
  const match = /^--(runtime|out)=(.+)$/.exec(argument);
  assert.ok(match && !parameters.has(match[1]), "Use exactly --runtime=<runtime-hosts JSON> --out=<NEW report JSON>");
  parameters.set(match[1], match[2]);
}
assert.equal(parameters.size, 2, "Both explicit --runtime and --out are required; this verifier never selects a candidate automatically.");
function local(value, base = root) {
  assert.equal(typeof value, "string"); assert.ok(value);
  const absolute = resolve(base, value), name = relative(root, absolute).replaceAll("\\", "/");
  assert.ok(name && name !== ".." && !name.startsWith("../") && !isAbsolute(name), "Evidence input must stay inside this checkout: " + value);
  return absolute;
}
const runtimePath = local(parameters.get("runtime")), output = local(parameters.get("out"));
assert.ok(relative(import.meta.dirname, output) && !relative(import.meta.dirname, output).startsWith("..") && !isAbsolute(relative(import.meta.dirname, output)), "Output must be a NEW JSON file inside this campaign.");
assert.equal(output.endsWith(".json"), true);
const outputParent = await realpath(dirname(output));
assert.equal(outputParent.toLowerCase(), dirname(output).toLowerCase(), "Output parent must not traverse a junction or symbolic link.");
await assert.rejects(lstat(output), error => error.code === "ENOENT", "Refusing to overwrite an existing report");
const report = { schemaVersion: 1, status: "running", protocol: "independent-source-archive-and-exact-package-runtime", scope: "Current whole core model, source archive CRC/raw/normalized bytes, successful source-bound preflight/build commands, portable ZIP SHA/every CRC/member byte and exact staged membership, native/web source catalogs. Full default tests and feature acceptance are separate Root-owned gates.", runtime: relative(root, runtimePath).replaceAll("\\", "/"), readOnlyInputs: true, sourceRepairs: 0, deletedPaths: 0, launchedHosts: 0, anchors: [] };
const anchors = new Map();
async function anchor(path) {
  path = local(path);
  const info = await stat(path); assert.ok(info.isFile(), "Required evidence must be a regular file: " + path);
  const entry = { path: relative(root, path).replaceAll("\\", "/"), bytes: info.size, sha256: await sha256File(path) };
  const previous = anchors.get(path); if (previous) assert.deepEqual(entry, previous, "Evidence input changed while verifying: " + entry.path);
  else anchors.set(path, entry);
  return entry;
}
async function json(path) { await anchor(path); return JSON.parse(await readFile(path, "utf8")); }
function uniqueNames(entries, label) {
  const names = entries.map(entry => entry.name);
  assert.equal(new Set(names).size, names.length, label + " contains duplicate member names");
  assert.equal(new Set(names.map(name => name.toLowerCase())).size, names.length, label + " contains case-colliding Windows member names");
  for (const entry of entries) { assert.ok([0, 8].includes(entry.method), "Unsupported ZIP compression method"); assert.ok(entry.size >= 0); }
  return names.sort();
}
try {
  const runtime = await json(runtimePath); assert.equal(runtime.runtimeReady, true); assert.match(runtime.fingerprint, /^[a-f0-9]{64}$/);
  const candidate = local(runtime.candidate), sourcePath = local(runtime.sourceManifest), web = local(runtime.web), native = local(runtime.native), stage = dirname(native), work = dirname(dirname(stage));
  assert.equal(sourcePath, join(candidate, "source.json")); assert.equal(web, join(candidate, "published-web")); assert.equal(basename(native), "Slopsidian.exe"); assert.equal(stage, join(work, "stage", "Slopsidian"));
  const source = await json(sourcePath); assert.equal(source.sourceFingerprint, runtime.fingerprint); assert.equal(source.sources.length, runtime.sourceInputs);
  const initialCore = await coreVerificationInputs(root); assert.deepEqual(initialCore, source, "Whole current core model differs from the declared frozen source");
  report.sourceFingerprint = source.sourceFingerprint; report.sourceInputs = source.sources.length;
  const sourceByPath = new Map(source.sources.map(entry => [entry.path, entry.sha256])); assert.equal(sourceByPath.size, source.sources.length);
  const archiveManifestPath = join(dirname(candidate), basename(candidate) + "-source-archive.json"), archiveManifest = await json(archiveManifestPath), archivePath = local(archiveManifest.archive);
  assert.equal(archiveManifest.sourceFingerprint, source.sourceFingerprint); assert.equal(archivePath, join(dirname(candidate), basename(candidate) + "-source.zip"));
  const sourceArchive = await anchor(archivePath); assert.equal(sourceArchive.sha256, archiveManifest.sha256);
  const sourceMembers = await readZipEntries(archivePath); uniqueNames(sourceMembers, "Source archive");
  assert.deepEqual(sourceMembers.map(entry => entry.name).sort(), [...sourceByPath.keys()].sort(), "Source ZIP must have exactly the declared whole-core inputs");
  assert.equal(archiveManifest.entries.length, sourceMembers.length); const archived = new Map(archiveManifest.entries.map(entry => [entry.path, entry])); assert.equal(archived.size, sourceMembers.length);
  report.sourceArchive = { ...sourceArchive, crcVerifiedMembers: sourceMembers.length, rawAndNormalizedCurrentEquality: true, manifest: relative(root, archiveManifestPath).replaceAll("\\", "/"), entries: [] };
  for (const entry of sourceMembers) {
    const frozen = archived.get(entry.name); assert.ok(frozen, "Missing source ZIP manifest entry: " + entry.name);
    assert.equal(entry.size, frozen.bytes); assert.equal(entry.sha256, frozen.sha256);
    const bytes = await readFile(local(entry.name)), raw = digest(bytes), normalized = digest(bytes.toString("utf8").replaceAll("\r\n", "\n"));
    assert.equal(raw, entry.sha256, "Current raw source changed: " + entry.name); assert.equal(normalized, frozen.normalized, "Archived normalized source mismatch: " + entry.name); assert.equal(normalized, sourceByPath.get(entry.name), "Core source input mismatch: " + entry.name);
    report.sourceArchive.entries.push({ path: entry.name, bytes: entry.size, sha256: raw, normalized });
  }
  report.commands = [];
  for (const [group, required] of [["preflight", ["typecheck", "ui-build", "debug-build"]], ["builds", ["package", "publish-web", "verify-web"]]]) {
    const path = join(candidate, group + "-commands.json"), records = await json(path); assert.ok(Array.isArray(records));
    assert.equal(new Set(records.map(record => record.label)).size, records.length); for (const label of required) assert.equal(records.filter(record => record.label === label).length, 1, "Missing terminal required command: " + label);
    for (const record of records) {
      assert.equal(record.exitCode, 0, record.label + " did not pass"); assert.equal(record.signal, null); assert.equal(record.sourceFingerprint, source.sourceFingerprint); assert.equal(typeof record.exe, "string"); assert.ok(Array.isArray(record.args));
      const log = await anchor(join(candidate, record.label + ".log")); report.commands.push({ group, ...record, log });
    }
  }
  const packageLog = await readFile(join(candidate, "package.log"), "utf8"), packageWork = [...packageLog.matchAll(/^PACKAGE_WORK (.+)\r?$/gm)].map(match => local(match[1].trim())), packageReady = [...packageLog.matchAll(/^PACKAGE_READY (.+)\r?$/gm)].map(match => local(match[1].trim()));
  assert.deepEqual(packageWork, [work]); assert.deepEqual(packageReady, [join(work, "out")]);
  const releasePath = join(work, "out/release-manifest.json"), release = await json(releasePath); assert.equal(release.schemaVersion, 1); assert.equal(release.product, "Slopsidian"); assert.equal(release.sourceUnchangedDuringBuild, true); assert.ok(Number.isFinite(Date.parse(release.completedUtc))); assert.equal(release.source.coreVerificationInputs, source.sourceFingerprint); assert.equal(release.contentScan.violations, 0);
  const packageSourceRoot=local(runtime.packageSourceRoot);assert.equal(packageSourceRoot,join(import.meta.dirname,'build-source'));
  assert.deepEqual(await coreVerificationInputs(packageSourceRoot),source,'Package source copy must have the complete identical current core');
  const packageEnvironment=await json(join(import.meta.dirname,'build-source-environment.json'));
  assert.equal(packageEnvironment.cwd,packageSourceRoot);assert.equal(packageEnvironment.environment.GIT_WORK_TREE,packageSourceRoot);assert.equal(packageEnvironment.environment.GIT_DIR,join(root,'.git'));
  async function packageFingerprint(){const previous={};for(const key of ['GIT_DIR','GIT_WORK_TREE','GIT_OPTIONAL_LOCKS']){previous[key]=process.env[key];process.env[key]=packageEnvironment.environment[key]}try{return await sourceFingerprint(packageSourceRoot)}finally{for(const key of Object.keys(previous))if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key]}}
  const currentBroader = await packageFingerprint(); assert.deepEqual(currentBroader, release.source, "Broader isolated-package source bytes changed since its successful build");
  report.packageSourceRoot=relative(root,packageSourceRoot).replaceAll('\\','/');report.broaderSourceScope='Selected isolated build inputs; exact whole-core equality with Main independently verified. Not the broader full Main worktree.';
  const portable = release.artifacts.portableZip; assert.ok(portable && portable.file === basename(portable.file)); const zipPath = join(work, "out", portable.file), portableAnchor = await anchor(zipPath); assert.equal(portableAnchor.sha256, portable.sha256); assert.equal(portableAnchor.bytes, portable.bytes);
  const payload = await readZipEntries(zipPath), payloadNames = uniqueNames(payload, "Portable ZIP"), stageNames = await listFiles(stage);
  assert.equal(payload.length, portable.entries); assert.equal(payload.length, release.contentScan.files);
  await assert.rejects(lstat(join(stage, "Data")), error => error.code === "ENOENT", "Even an empty runtime Data directory is outside this exact immutable package check; nothing is removed.");
  assert.deepEqual(stageNames, payloadNames, "Staged files must be exactly the portable ZIP members; no Data/ or other runtime additions are accepted, moved or deleted.");
  report.portable = { ...portableAnchor, releaseManifest: relative(root, releasePath).replaceAll("\\", "/"), source: release.source, stage: relative(root, stage).replaceAll("\\", "/"), exactStagedMemberSet: true, undeclaredStageExtras: 0, crcVerifiedMembers: payload.length, entries: [] };
  let stagedBytes = 0;
  for (const member of payload) { const actual = await anchor(join(stage, ...member.name.split("/"))); assert.equal(actual.bytes, member.size); assert.equal(actual.sha256, member.sha256, "Staged payload differs from portable ZIP: " + member.name); stagedBytes += actual.bytes; report.portable.entries.push({ path: member.name, bytes: member.size, sha256: member.sha256 }); }
  assert.equal(stagedBytes, release.stagedUncompressedBytes);
  const nativeCatalogPath = join(stage, "resources/app/src/RonSijm.Slopsidian/wwwroot/core-verification.json"), webCatalogPath = join(web, "wwwroot/core-verification.json"), nativeCatalog = await json(nativeCatalogPath), webCatalog = await json(webCatalogPath);
  for (const catalog of [nativeCatalog, webCatalog]) { assert.equal(catalog.schemaVersion, 1); assert.equal(catalog.sourceFingerprint, source.sourceFingerprint); assert.ok(catalog.hosts && typeof catalog.hosts === "object"); }
  assert.deepEqual(nativeCatalog, webCatalog, "Native and published web catalogs must describe the same frozen source");
  report.catalogs = { native: await anchor(nativeCatalogPath), web: await anchor(webCatalogPath), identicalContents: true };
  assert.deepEqual(await listFiles(stage), stageNames, "Stage membership changed during verification");
  assert.deepEqual(await coreVerificationInputs(root), source);assert.deepEqual(await coreVerificationInputs(packageSourceRoot),source); assert.deepEqual(await packageFingerprint(), currentBroader);
  for (const path of [...anchors.keys()]) await anchor(path);
  report.anchors = [...anchors.values()]; report.status = "verified";
} catch (error) { report.status = "failed"; report.error = error.stack; report.anchors = [...anchors.values()]; process.exitCode = 1; }
await writeFile(output, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
process.stdout.write(JSON.stringify({ status: report.status, sourceFingerprint: report.sourceFingerprint, sourceInputs: report.sourceInputs, sourceArchiveMembers: report.sourceArchive?.crcVerifiedMembers, portableMembers: report.portable?.crcVerifiedMembers, exactStagedMemberSet: report.portable?.exactStagedMemberSet, commands: report.commands?.length, output: relative(root, output).replaceAll("\\", "/"), ...(report.error ? { error: report.error } : {}) }) + "\n");
