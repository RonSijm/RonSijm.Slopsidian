// Post-build portable Data/ additions are separate from immutable ZIP payload.
// Functions are read-only. The optional CLI writes only an explicitly named new
// builder runtime inventory after Root acknowledges every app actor is terminal.
import assert from "node:assert/strict";
import { createReadStream } from "node:fs";
import { lstat, readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url), sha = value => createHash("sha256").update(value).digest("hex");
function member(path) {
  assert.ok(typeof path === "string" && path && !isAbsolute(path) && !path.includes("\\") && !path.includes("\0") && !/^[a-z]:/i.test(path));
  assert.ok(path.split("/").every(part => part && part !== "." && part !== ".."), "Unsafe relative package member: " + path); return path;
}
function rootPath(root, path) { const absolute = resolve(root, path), name = relative(root, absolute).replaceAll("\\", "/"); member(name); return { absolute, name }; }
function distinct(paths) { assert.equal(new Set(paths).size, paths.length, "Duplicate package member"); assert.equal(new Set(paths.map(path => path.toLowerCase())).size, paths.length, "Case-aliased package member"); }
async function hashFile(path) { const h = createHash("sha256"); let bytes = 0; for await (const chunk of createReadStream(path)) { h.update(chunk); bytes += chunk.length; } return { bytes, sha256: h.digest("hex") }; }
async function stageFiles(directory) {
  const found = [];
  async function walk(prefix = "") { for (const entry of await readdir(join(directory, prefix), { withFileTypes: true })) { const path = prefix ? prefix + "/" + entry.name : entry.name; member(path); const info = await lstat(join(directory, path)); assert.equal(info.isSymbolicLink(), false, "Package runtime inventory refuses reparse aliases: " + path); if (info.isDirectory()) await walk(path); else { assert.equal(info.isFile(), true); found.push(path); } } }
  await walk(); return found.sort();
}
export function partitionPackageRuntime({ actualStageFiles, zipNames, runtimeAdditions }) {
  assert.ok(Array.isArray(actualStageFiles) && Array.isArray(zipNames) && Array.isArray(runtimeAdditions), "Explicit actual stage files, ZIP names and runtime additions are required");
  const actual = actualStageFiles.map(member), zip = zipNames.map(member); distinct(actual); distinct(zip);
  const actualSet = new Set(actual), zipSet = new Set(zip);
  for (const path of zip) assert.ok(actualSet.has(path), "Missing original ZIP payload member: " + path);
  const extras = actual.filter(path => !zipSet.has(path)).sort(), declared = runtimeAdditions.map(row => member(row.path)); distinct(declared);
  for (const row of runtimeAdditions) { assert.ok(row.path.startsWith("Data/"), "Only post-build Data/ runtime additions are permitted: " + row.path); assert.ok(!zipSet.has(row.path), "A ZIP payload member cannot be relabelled runtime data: " + row.path); assert.ok(Number.isSafeInteger(row.bytes) && row.bytes >= 0); assert.match(row.sha256, /^[a-f0-9]{64}$/); }
  assert.deepEqual([...declared].sort(), extras, "Every actual non-ZIP member must be declared exactly, with no extras omitted");
  return { payloadPaths: [...zip].sort(), runtimePaths: extras };
}
export async function verifyPackageRuntimeAdditions({ store, stage, actualStageFiles, zipNames, runtimeAdditions }) {
  const partition = partitionPackageRuntime({ actualStageFiles, zipNames, runtimeAdditions }), runtime = [];
  assert.ok(store && typeof store.capture === "function", "Use the normal evidence InputStore");
  for (const row of runtimeAdditions) {
    // external=true pins the real runtime file in place; it is not copied into
    // Docs as package payload. Explicit cohort error logs remain separate inputs.
    const actual = await store.capture(join(stage, ...row.path.split("/")), "package-runtime", true);
    assert.equal(actual.bytes, row.bytes, row.path); assert.equal(actual.sha256, row.sha256, row.path);
    runtime.push({ path: row.path, origin: actual.origin, bytes: actual.bytes, sha256: actual.sha256 });
  }
  return { scope: "Post-build portable Data/ runtime additions; excluded from ZIP/package-payload membership", payloadPaths: partition.payloadPaths, runtimeAdditions: runtime.sort((a, b) => a.path.localeCompare(b.path)), runtimeFiles: runtime.length, runtimeBytes: runtime.reduce((sum, row) => sum + row.bytes, 0), allZipPayloadMembersStillRequired: true, noUndeclaredStageExtras: true };
}
async function zipNames(path) {
  const yauzl = require("yauzl");
  return new Promise((resolveZip, reject) => yauzl.open(path, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
    if (error) return reject(error); const result = []; let failed = false;
    const fail = error => { if (!failed) { failed = true; zip.close(); reject(error); } }; zip.on("error", fail);
    zip.on("entry", entry => { try { const name = entry.fileName; if (!name.endsWith("/")) result.push(member(name)); zip.readEntry(); } catch (error) { fail(error); } });
    zip.on("end", () => { if (!failed) { distinct(result); resolveZip(result.sort()); } }); zip.readEntry();
  }));
}
export async function buildPackageRuntimeInventory({ root, stage, portable, sourceFingerprint, actorsTerminal = false }) {
  assert.equal(actorsTerminal, true, "Compute runtime additions only after Root confirms every File/app actor is terminal");
  root = resolve(root); assert.match(sourceFingerprint, /^[a-f0-9]{64}$/);
  const stagePath = rootPath(root, stage), zipPath = rootPath(root, portable), names = await zipNames(zipPath.absolute), before = await stageFiles(stagePath.absolute), nameSet = new Set(names), entries = [];
  for (const path of before.filter(path => !nameSet.has(path))) { assert.ok(path.startsWith("Data/"), "Unexpected non-Data stage addition: " + path); entries.push({ path, ...await hashFile(join(stagePath.absolute, ...path.split("/"))) }); }
  const after = await stageFiles(stagePath.absolute); assert.deepEqual(after, before, "Stage membership changed while pinning runtime additions");
  for (const row of entries) assert.deepEqual(await hashFile(join(stagePath.absolute, ...row.path.split("/"))), { bytes: row.bytes, sha256: row.sha256 }, "Runtime bytes changed during the terminal inventory: " + row.path);
  partitionPackageRuntime({ actualStageFiles: after, zipNames: names, runtimeAdditions: entries });
  return { schemaVersion: 1, status: "terminal-runtime-additions-pinned", scope: "Read-only post-build portable Data/ inventory; no deletion, movement or bulk copying", actorsTerminalAcknowledged: true, sourceFingerprint, stage: stagePath.name, portable: zipPath.name, portableSha256: (await hashFile(zipPath.absolute)).sha256, zipPayloadMembers: names.length, actualStageFiles: after.length, entries: entries.sort((a, b) => a.path.localeCompare(b.path)), runtimeFiles: entries.length, runtimeBytes: entries.reduce((sum, row) => sum + row.bytes, 0), stableTwoReads: true };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2), value = key => args.find(arg => arg.startsWith("--" + key + "="))?.slice(key.length + 3);
  for (const arg of args) assert.ok(arg === "--actors-terminal" || /^(?:--root|--stage|--portable|--source|--out)=/.test(arg), "Unknown runtime-inventory argument");
  assert.ok(value("stage") && value("portable") && value("source") && value("out"));
  const root = resolve(value("root") ?? process.cwd()), output = rootPath(root, value("out"));
  assert.equal(dirname(output.name).replaceAll("\\", "/"), ".runtime/roadmap-next-2026-12-30"); assert.match(basename(output.name), /^root-evidence-builder-[a-zA-Z0-9._-]+\.json$/);
  const result = await buildPackageRuntimeInventory({ root, stage: value("stage"), portable: value("portable"), sourceFingerprint: value("source"), actorsTerminal: args.includes("--actors-terminal") });
  const bytes = Buffer.from(JSON.stringify(result, null, 2) + "\n"); await writeFile(output.absolute, bytes, { flag: "wx" });
  process.stdout.write(JSON.stringify({ status: result.status, sourceFingerprint: result.sourceFingerprint, path: output.name, sha256: sha(bytes), runtimeFiles: result.runtimeFiles, runtimeBytes: result.runtimeBytes, zipPayloadMembers: result.zipPayloadMembers, noCollectionPerformed: true }) + "\n");
}
