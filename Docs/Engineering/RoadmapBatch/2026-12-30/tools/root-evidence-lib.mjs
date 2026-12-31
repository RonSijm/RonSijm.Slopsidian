import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { basename, isAbsolute, join, relative, resolve } from "node:path";
import { createRequire } from "node:module";
import { StringDecoder } from "node:string_decoder";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import { verifyPackageRuntimeAdditions } from "./root-evidence-package-runtime.mjs";
import { auditFilesSession } from "./root-evidence-files-audit.mjs";

export const DOCS = "Docs/Engineering/RoadmapBatch/2026-12-30";
export const HEAD = "f479a9f71551fdf40c50218e08dd44b943d55e3b";
export const PREVIOUS = ".runtime/evidence/settings-deletion-2026-12-30/receipt.json";
export const PREVIOUS_SHA = "859831dfe36dc965c5c369a3a6c76b052c9ab51c93d285daa3ce7c2b4b470c6c";
export const TOOL_NAMES = ["collect-root-evidence.mjs", "verify-root-evidence.mjs", "root-evidence-lib.mjs", "root-evidence-package-runtime.mjs", "root-evidence-files-audit.mjs"];
export const sha = value => createHash("sha256").update(value).digest("hex");
export const parse = bytes => JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""));
export const norm = bytes => bytes.toString("utf8").replaceAll("\r\n", "\n");
const hex = value => assert.match(value, /^[a-f0-9]{64}$/);
const text = (value, label) => assert.ok(typeof value === "string" && value.trim(), label);
const integer = (value, minimum = 0) => assert.ok(Number.isSafeInteger(value) && value >= minimum);
const unique = (entries, key, label) => assert.equal(new Set(entries.map(key)).size, entries.length, label);

export function within(root, path) {
  text(path, "An explicit path is required");
  assert.ok(!path.includes("\0"));
  const absolute = resolve(root, path), name = relative(root, absolute).replaceAll("\\", "/");
  assert.ok(name && !isAbsolute(name) && !name.startsWith("../") && name !== ".." && !/^[a-z]:/i.test(name), "Path escapes the declared root: " + path);
  return { absolute, name };
}
export function pointer(value, path) {
  assert.ok(typeof path === "string" && (path === "" || path.startsWith("/")), "Use a JSON pointer");
  for (const part of path ? path.slice(1).split("/").map(part => part.replaceAll("~1", "/").replaceAll("~0", "~")) : []) {
    assert.ok(value !== null && typeof value === "object" && Object.hasOwn(value, part), "Missing JSON pointer " + path);
    value = value[part];
  }
  return value;
}
export function assertions(value, entries) {
  assert.ok(Array.isArray(entries) && entries.length, "Explicit semantic assertions are required");
  for (const entry of entries) {
    const actual = pointer(value, entry.pointer);
    assert.equal(Number(Object.hasOwn(entry, "equals")) + Number(Object.hasOwn(entry, "length")), 1, "Choose one exact assertion");
    if (Object.hasOwn(entry, "equals")) { assert.deepEqual(actual, entry.equals, entry.pointer); }
    else { integer(entry.length); assert.ok(Array.isArray(actual) || typeof actual === "string"); assert.equal(actual.length, entry.length, entry.pointer); }
  }
}
export function testCounts(bytes) {
  const source = bytes.toString("utf8").replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, ""), result = {};
  for (const key of ["tests", "pass", "fail", "cancelled", "skipped", "todo"]) {
    const matches = [...source.matchAll(new RegExp("^\\s*(?:#\\s*|ℹ\\s*)?" + key + "\\s+(\\d+)\\s*$", "gm"))];
    assert.equal(matches.length, 1, "One terminal test summary is required: " + key); result[key] = Number(matches[0][1]);
  }
  return result;
}
export async function fileHash(path) {
  const hash = createHash("sha256"); let bytes = 0;
  for await (const chunk of createReadStream(path)) { bytes += chunk.length; hash.update(chunk); }
  return { bytes, sha256: hash.digest("hex") };
}
export async function filesIn(root) {
  const files = [];
  async function walk(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const current = join(path, entry.name);
      assert.ok(!entry.isSymbolicLink(), "Evidence trees cannot contain links: " + current);
      if (entry.isDirectory()) { await walk(current); }
      else { assert.ok(entry.isFile()); files.push(relative(root, current).replaceAll("\\", "/")); }
    }
  }
  await walk(root); return files.sort();
}

/** Durable input resolver. Verification reads the copied logical input, while
 * external package/stage/prior-receipt bindings always re-read their real source. */
export class InputStore {
  constructor(root, { docs = null, inputs = null, externals = null, externalLogs = [] } = {}) {
    this.root = root; this.docs = docs; this.expected = inputs && new Map(inputs.map(entry => [entry.origin, entry]));
    this.expectedExternal = externals && new Map(externals.map(entry => [entry.origin, entry]));
    this.inputs = new Map(); this.externals = new Map(); this.physical = new Map();
    this.allowedLogs = new Map(externalLogs.map(entry => [resolve(entry.path).replaceAll("\\", "/"), entry]));
  }
  async capture(path, category = "support", external = false) {
    let origin, original, declared;
    try { const bound = within(this.root, path); origin = bound.name; original = bound.absolute; }
    catch (error) {
      const absolute = resolve(path).replaceAll("\\", "/"); declared = this.allowedLogs.get(absolute);
      assert.ok(declared && !external && /\.jsonl$/i.test(absolute), "Only explicitly hash-pinned external owned error logs are permitted: " + path);
      origin = "external-log:" + absolute; original = absolute;
    }
    const records = external ? this.externals : this.inputs, previous = records.get(origin);
    const expected = (external ? this.expectedExternal : this.expected)?.get(origin);
    if (this.docs) { assert.ok(expected, "Unbound logical input: " + origin); }
    const target = expected?.target ?? previous?.target ?? "evidence/" + category + "/" + sha(origin).slice(0, 16) + "-" + basename(original);
    const physical = this.docs && !external ? within(this.docs, target).absolute : original;
    assert.ok((await lstat(physical)).isFile());
    const info = await fileHash(physical);
    if (declared) { assert.equal(info.bytes, declared.bytes); assert.equal(info.sha256, declared.sha256); }
    if (expected) { assert.equal(info.bytes, expected.bytes, origin); assert.equal(info.sha256, expected.sha256, origin); }
    const record = { origin, ...(external ? {} : { target }), ...info };
    if (previous) { assert.deepEqual(record, previous, "An input changed during evidence verification: " + origin); }
    records.set(origin, record); this.physical.set(origin, physical); return { ...record, physical };
  }
  async bytes(path, category, external = false) { return readFile((await this.capture(path, category, external)).physical); }
  async json(path, category, external = false) { return parse(await this.bytes(path, category, external)); }
  lists() { return { inputs: [...this.inputs.values()].sort((a, b) => a.origin.localeCompare(b.origin)), externals: [...this.externals.values()].sort((a, b) => a.origin.localeCompare(b.origin)) }; }
}

/** Stream every member, verifying names/sizes/CRC and raw SHA. Text normalization
 * uses an incremental UTF-8 decoder and handles CRLF split across stream chunks. */
export async function zipInventory(root, path, textMembers = false) {
  const require = createRequire(join(root, "package.json")), yauzl = require("yauzl"), crc = require("buffer-crc32");
  const result = [], seen = new Set();
  await new Promise((ok, no) => yauzl.open(path, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true }, (error, zip) => {
    if (error) { no(error); return; }
    let failed = false;
    const fail = error => { if (!failed) { failed = true; zip.close(); no(error); } };
    zip.on("error", fail); zip.on("end", ok);
    zip.on("entry", entry => {
      try {
        const name = entry.fileName;
        assert.ok(name && !name.includes("\\") && !name.startsWith("/") && !/^[a-z]:/i.test(name));
        assert.ok(!name.split("/").slice(0, name.endsWith("/") ? -1 : undefined).some(part => !part || part === "." || part === ".."));
        assert.ok(!seen.has(name.toLowerCase()), "Duplicate/case-colliding ZIP member: " + name); seen.add(name.toLowerCase());
        assert.equal(entry.generalPurposeBitFlag & 1, 0, "Encrypted archives are not evidence");
        zip.openReadStream(entry, (error, stream) => {
          if (error) { fail(error); return; }
          const hash = createHash("sha256"), normalized = textMembers ? createHash("sha256") : null, decoder = textMembers ? new StringDecoder("utf8") : null;
          let bytes = 0, checksum = Buffer.alloc(4), pending = "";
          const addText = value => { value = pending + value; pending = value.endsWith("\r") ? "\r" : ""; normalized.update((pending ? value.slice(0, -1) : value).replaceAll("\r\n", "\n")); };
          stream.on("error", fail);
          stream.on("data", chunk => { bytes += chunk.length; hash.update(chunk); checksum = crc(chunk, checksum); if (decoder) { addText(decoder.write(chunk)); } });
          stream.on("end", () => {
            try {
              assert.equal(bytes, entry.uncompressedSize, name); assert.equal(checksum.readUInt32BE(0), entry.crc32, "ZIP CRC mismatch: " + name);
              if (decoder) { addText(decoder.end()); normalized.update(pending); }
              if (!name.endsWith("/")) { result.push({ path: name, bytes, sha256: hash.digest("hex"), ...(normalized ? { normalized: normalized.digest("hex") } : {}) }); }
              zip.readEntry();
            } catch (error) { fail(error); }
          });
        });
      } catch (error) { fail(error); }
    });
    zip.readEntry();
  }));
  return result.sort((a, b) => a.path.localeCompare(b.path));
}

function modelValid(model, expected) {
  hex(expected.fingerprint); integer(expected.inputs, 1);
  assert.equal(model.sourceFingerprint, expected.fingerprint); assert.equal(model.sources.length, expected.inputs);
  unique(model.sources, entry => entry.path, "Source paths must be unique");
  for (const entry of model.sources) { assert.ok(!isAbsolute(entry.path) && !entry.path.includes("\\") && !entry.path.split("/").some(part => !part || part === "." || part === "..")); hex(entry.sha256); }
  assert.equal(sha(JSON.stringify(model.sources)), model.sourceFingerprint, "Source model fingerprint must bind its complete ordered input list");
}
export async function assertLiveSource(root, source) {
  const corePath = "tools/core-verification-inputs.mjs", coreBytes = await readFile(join(root, corePath));
  assert.equal(sha(norm(coreBytes)), source.sources.find(entry => entry.path === corePath)?.sha256);
  const { coreVerificationInputs } = await import(pathToFileURL(join(root, corePath)).href);
  assert.deepEqual(await coreVerificationInputs(root), source, "The entire live source must equal the final candidate");
}
async function sourceEvidence(root, config, store) {
  const current = await store.json(config.source.model, "source"), before = await store.json(config.before.model, "before");
  modelValid(current, config.source); modelValid(before, config.before);
  await assertLiveSource(root, current);
  const archive = await store.capture(config.source.archive, "source"), origin = await store.json(config.source.archiveReceipt, "source");
  assert.equal(archive.sha256, origin.sha256); assert.equal(archive.sha256, config.source.archiveSha256);
  assert.equal(origin.sourceFingerprint, current.sourceFingerprint);
  for (const key of ["allInputs", "crc32", "rawSha256", "normalizedSha256", "sourceUnchanged"]) { assert.equal(origin.verified[key], true); }
  const members = await zipInventory(root, archive.physical, true);
  assert.equal(members.length, current.sources.length); assert.equal(origin.entries.length, members.length);
  unique(origin.entries, entry => entry.path);
  const raw = new Map(origin.entries.map(entry => [entry.path, entry])), normalized = new Map(current.sources.map(entry => [entry.path, entry.sha256]));
  for (const entry of members) {
    const bound = raw.get(entry.path); assert.ok(bound, entry.path); assert.equal(entry.bytes, bound.bytes); assert.equal(entry.sha256, bound.sha256); assert.equal(entry.normalized, bound.normalized); assert.equal(entry.normalized, normalized.get(entry.path)); raw.delete(entry.path); normalized.delete(entry.path);
  }
  assert.equal(raw.size, 0); assert.equal(normalized.size, 0);
  return { current, before, summary: { fingerprint: current.sourceFingerprint, inputs: current.sources.length, beforeFingerprint: before.sourceFingerprint, archive: { origin: archive.origin, sha256: archive.sha256, members: members.length, crcRawNormalizedVerified: true } } };
}
async function packageEvidence(root, config, source, store) {
  const spec = config.package, manifest = await store.json(spec.manifest, "package");
  assert.equal(manifest.source.coreVerificationInputs, source.sourceFingerprint); assert.equal(manifest.sourceUnchangedDuringBuild, true);
  const portable = await store.capture(spec.portable, "package", true);
  assert.equal(portable.sha256, manifest.artifacts.portableZip.sha256); assert.equal(basename(portable.origin), manifest.artifacts.portableZip.file);
  integer(spec.members, 1); assert.equal(manifest.artifacts.portableZip.entries, spec.members);
  const members = await zipInventory(root, portable.physical), staging = within(root, spec.stage).absolute;
  assert.equal(members.length, spec.members);
  const runtime = await verifyPackageRuntimeAdditions({ store, stage: spec.stage, actualStageFiles: await filesIn(staging), zipNames: members.map(entry => entry.path), runtimeAdditions: spec.runtimeAdditions ?? [] });
  for (const entry of members) { const actual = await store.capture(join(spec.stage, entry.path), "package", true); assert.equal(actual.bytes, entry.bytes); assert.equal(actual.sha256, entry.sha256); }
  for (const path of [spec.stageCore, spec.webCore]) { assert.equal((await store.json(path, "package", path === spec.stageCore)).sourceFingerprint, source.sourceFingerprint); }
  return { portable: { origin: portable.origin, bytes: portable.bytes, sha256: portable.sha256 }, members: members.length, stage: within(root, spec.stage).name, stageInventory: members, runtime, crcAndEveryStagedMemberVerified: true, sourceUnchangedDuringBuild: true };
}
async function gateEvidence(root, config, store) {
  const accepted = new Map();
  for (const group of config.gates.commandGroups) {
    const records = await store.json(group.file, "gates"); assert.ok(Array.isArray(records));
    assert.deepEqual(records.map(record => record.label), group.steps.map(step => step.label));
    for (let index = 0; index < records.length; index++) {
      const record = records[index], spec = group.steps[index]; text(record.exe); assert.ok(Array.isArray(record.args)); assert.equal(record.exitCode, 0);
      assert.ok(!accepted.has(record.label), "One terminal command record per gate");
      assert.ok(Array.isArray(spec.args) && spec.args.length, "Pin the exact normal gate command arguments"); assert.deepEqual(record.args, spec.args);
      const bytes = await store.bytes(spec.log, "gates"); accepted.set(record.label, { label: record.label, exe: record.exe, args: record.args, log: within(root, spec.log).name, sha256: sha(bytes), exitCode: 0 });
    }
  }
  for (const label of ["typecheck", "debug-build", "package", "publish-web", "verify-web", "default-tests", "github-tests", "focused-tests"]) { assert.ok(accepted.has(label), "Missing final gate: " + label); }
  assert.equal(accepted.get("typecheck").log, within(root, config.gates.typecheckLog).name);
  assert.equal(accepted.get("debug-build").log, within(root, config.gates.debugLog).name);
  assert.equal(accepted.get("verify-web").log, within(root, config.gates.verifyWebLog).name);
  assert.equal((await store.bytes(config.gates.typecheckLog, "gates")).toString("utf8").trim(), "");
  const debug = (await store.bytes(config.gates.debugLog, "gates")).toString("utf8"); assert.match(debug, /Build succeeded\./); assert.match(debug, /0 Error\(s\)/);
  assert.match((await store.bytes(config.gates.verifyWebLog, "gates")).toString("utf8"), /Verified standalone WASM/);
  const tests = {};
  for (const spec of config.gates.tests) {
    assert.ok(["default", "github", "focusedOverlapping"].includes(spec.id) && !tests[spec.id]);
    const label = { default: "default-tests", github: "github-tests", focusedOverlapping: "focused-tests" }[spec.id]; assert.equal(accepted.get(label).log, within(root, spec.log).name);
    const actual = testCounts(await store.bytes(spec.log, "gates")); assert.deepEqual(actual, spec.expected);
    integer(actual.tests, 1); assert.equal(actual.pass, actual.tests); for (const key of ["fail", "cancelled", "skipped", "todo"]) { assert.equal(actual[key], 0); }
    tests[spec.id] = actual;
  }
  assert.deepEqual(Object.keys(tests).sort(), ["default", "focusedOverlapping", "github"]);
  const defaultSource = (await readFile(join(root, "tools/default-test-files.mjs"), "utf8")); assert.ok(!defaultSource.includes('"tests/github-vault.test.mjs"'));
  const githubGroup = config.gates.commandGroups.flatMap(group => group.steps).find(step => step.label === "github-tests");
  assert.ok(githubGroup.args?.includes("tests/github-vault.test.mjs"), "Bind the separate GitHub suite's exact command arguments");
  return { commands: [...accepted.values()], tests, distinctDefaultAndGithub: tests.default.tests + tests.github.tests, focusedIsOverlapping: true };
}

export async function auditSession(root, store, descriptor, embedded) {
  if (descriptor.kind === "files-smoke") { return auditFilesSession(root, store, descriptor, embedded); }
  assert.equal(descriptor.kind, undefined, "Unknown evidence session protocol");
  const session = await store.json(descriptor.file, "cohorts"); assert.deepEqual(session, embedded, "Standalone session and embedded final report must agree");
  assert.equal(session.status, "passed"); assert.equal(session.mode, "background");
  for (const key of ["exceptions", "consoleErrors", "dialogs"]) { assert.deepEqual(session[key], []); }
  assert.equal(session.shutdown.exited, true); assert.equal(session.shutdown.forced, false);
  if (session.host === "browser") {
    assert.equal(session.shutdown.acknowledged, true); assert.equal(session.shutdown.deadlineHit, false); assert.equal(session.shutdown.early, false); assert.equal(session.shutdown.committed, true);
    assert.equal(session.shutdown.drain.drained, true); assert.equal(session.shutdown.drain.preparedClose, true);
    assert.deepEqual(session.shutdown.timeline.map(event => event.phase), ["drain-started", "drain-finished", "request-dispatched", "acknowledged", "process-exited"]);
    assert.equal(session.shutdown.timeline.at(-1).exitCode, 0); assert.equal(session.shutdown.timeline.at(-1).signal, null);
  }
  else { assert.equal(session.host, "native"); assert.deepEqual(session.exit, { exitCode: 0, signal: null }); assert.ok(session.shutdown.elapsedMs <= session.shutdown.deadlineMs); }
  integer(descriptor.windows, 1); assert.equal(session.windows.count, descriptor.windows); assert.equal(session.windows.show, 0); assert.equal(session.windows.focus, 0);
  const log = (await store.bytes(descriptor.log, "cohorts")).toString("utf8");
  if (session.host === "browser" && session.shutdown.requestError !== null) {
    // The host can acknowledge and exit before CDP returns from the exact quit
    // console call. Bind that transport outcome to the owned raw nonce/ACK;
    // every other request error still refuses acceptance.
    const acknowledgements = [...log.matchAll(/^WEB_QUIT_ACK ([a-f0-9-]{36})\r?$/gm)];
    assert.equal(acknowledgements.length, 1, "A target-closed quit needs exactly one owned raw acknowledgement");
    const nonce = acknowledgements[0][1];
    assert.equal(session.shutdown.requestError, 'Owned CDP target closed: Runtime.evaluate; owned expression: console.log("SLOPSIDIAN_QUIT ' + nonce + '")');
    const traces = log.split(/\r?\n/).filter(line => line.startsWith("WEB_QUIT_TRACE ")).map(line => JSON.parse(line.slice(15)));
    assert.ok(traces.length); assert.ok(traces.every(trace => trace.nonce === nonce));
    assert.equal(traces[0].phase, "request-accepted"); assert.ok(traces.some(trace => trace.phase === "ack-flushed"));
    assert.ok(traces.some(trace => trace.phase === "process-exit" && trace.code === 0));
    assert.ok(traces.some(trace => trace.phase === "contents-destroyed" && trace.windows.length === 0 && trace.contents.length === 0));
  }
  const prefix = session.host === "browser" ? "WEB_SMOKE_WINDOW_STATE " : "SMOKE_WINDOW_STATE ";
  const windows = log.split(/\r?\n/).filter(line => line.startsWith(prefix)).map(line => JSON.parse(line.slice(prefix.length)));
  assert.deepEqual(windows, session.windows.states); assert.equal(new Set(windows.map(window => window.id)).size, descriptor.windows);
  for (const window of windows) { assert.equal(window.background, true); assert.equal(window.isVisible, false); assert.equal(window.isFocused, false); assert.equal(window.events.show, 0); assert.equal(window.events.focus, 0); }
  for (const id of new Set(windows.map(window => window.id))) { assert.ok(windows.some(window => window.id === id && window.destroyed === true && window.reason === "closed"), "Every observed window must finish closing"); }
  const audit = session.errorLogAudit; assert.equal(audit.status, "passed"); assert.equal(audit.includesFinalTeardown, true); assert.deepEqual(audit.unexpected, []);
  const errorBytes = await store.bytes(audit.path, "cohorts"); assert.equal(sha(errorBytes), audit.sha256);
  const records = errorBytes.toString("utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line)); unique(records, record => record.id);
  const expected = session.expectedDiagnostics ?? []; assert.equal(records.length, audit.records); assert.equal(expected.length, audit.expected); assert.equal(records.length, expected.length);
  for (const item of expected) { text(item.reason); const record = records.find(record => record.id === item.id); assert.ok(record); assert.equal(record.source, item.source); assert.equal(record.error.message, item.message); text(record.error.stack); if (item.stackIncludes) { assert.ok(record.error.stack.includes(item.stackIncludes)); } }
  const nativePaths = [...new Set([...log.matchAll(/^ERROR_LOG (.+)\r?$/gm)].map(match => match[1].trim()))]; assert.deepEqual(nativePaths, audit.nativePaths);
  for (const path of nativePaths) {
    const nativeRecords = (await store.bytes(path, "cohorts")).toString("utf8").split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
    for (const record of nativeRecords) { assert.deepEqual(record, records.find(item => item.id === record.id)); }
  }
  return { file: within(root, descriptor.file).name, host: session.host, windows: descriptor.windows, errorRecords: records.length, finalTeardown: true, normalUnforcedShutdown: true };
}

async function cohortEvidence(root, config, source, before, store) {
  const summary = [], reports = new Map(), coverage = new Map();
  unique(config.cohorts, entry => entry.id);
  for (const spec of config.cohorts) {
    assert.match(spec.id, /^[a-z0-9][a-z0-9-]*$/); assert.ok(["current", "before"].includes(spec.scope));
    assert.ok(["advanced", "advanced-details", "folding", "bookmarks-apps", "bookmarks-restart", "bookmarks-epochs", "files", "bases"].includes(spec.family));
    if (spec.family === "files") { assert.equal(spec.scope, "current"); assert.ok(["parity", "copy", "move"].includes(spec.case)); }
    if (spec.family === "advanced-details") {
      assert.equal(spec.scope, "current"); assert.equal(spec.presentationOnly, true);
      const original = config.cohorts.find(item => item.id === spec.overlaps);
      assert.ok(original && original.family === "advanced" && original.scope === "current", "Presentation details must explicitly bind the original current workflow");
      assert.ok(spec.hosts.every(host => original.hosts.some(prior => prior.id === host.id)));
    }
    assert.equal(spec.reviewed, true); text(spec.reviewNotes); assert.ok(Array.isArray(spec.hosts) && spec.hosts.length);
    const report = await store.json(spec.report, spec.scope === "current" ? "cohorts" : "before");
    assert.equal(report.status, "passed"); assert.equal(pointer(report, spec.sourcePointer), (spec.scope === "current" ? source : before).sourceFingerprint);
    assertions(report, spec.assertions); reports.set(spec.id, report);
    const hosts = []; unique(spec.hosts, entry => entry.id);
    for (const host of spec.hosts) {
      assert.ok(["native", "opfs", "readonly"].includes(host.id)); const value = pointer(report, host.pointer);
      assert.equal(value.status, "passed");
      const checks = pointer(report, host.checksPointer); assert.ok(Array.isArray(checks)); integer(host.checks, 1); assert.equal(checks.length, host.checks);
      assertions(report, host.assertions);
      const session = await auditSession(root, store, host.session, pointer(report, host.session.pointer));
      hosts.push({ id: host.id, checks: host.checks, session });
      const key = spec.family + ":" + spec.scope + (spec.family === "files" ? ":" + spec.case : ""), accepted = coverage.get(key) ?? new Set(); assert.ok(!accepted.has(host.id), "Duplicate accepted family/host scope"); accepted.add(host.id); coverage.set(key, accepted);
    }
    summary.push({ id: spec.id, family: spec.family, scope: spec.scope, ...(spec.family === "files" ? { case: spec.case } : {}), ...(spec.family === "advanced-details" ? { presentationOnly: true, overlaps: spec.overlaps, independentFunctionalCoverage: false } : {}), report: within(root, spec.report).name, sourceFingerprint: (spec.scope === "current" ? source : before).sourceFingerprint, hosts });
  }
  for (const [family, scope, hosts] of [["advanced", "current", ["native", "opfs", "readonly"]], ["advanced", "before", ["native", "opfs", "readonly"]], ["folding", "current", ["native", "opfs"]], ...["bookmarks-apps", "bookmarks-restart", "bookmarks-epochs"].map(family => [family, "current", ["native", "opfs", "readonly"]])]) {
    assert.deepEqual([...(coverage.get(family + ":" + scope) ?? [])].sort(), [...hosts].sort(), "Missing required accepted cohort coverage: " + family + ":" + scope);
  }
  if (config.cohorts.some(spec => spec.family === "files")) { for (const variant of ["parity", "copy", "move"]) { assert.deepEqual([...(coverage.get("files:current:" + variant) ?? [])].sort(), ["native", "opfs", "readonly"].sort(), "Keep all three host proofs for each Files case"); } }
  return { summary, reports };
}
async function unitEvidence(root, config, store) {
  const result = []; unique(config.unitEvidence, entry => entry.id);
  assert.ok(config.unitEvidence.some(entry => entry.id === "folding-readiness")); assert.ok(config.unitEvidence.some(entry => entry.id === "cache-rebuild-queue"));
  for (const spec of config.unitEvidence) {
    const reportBytes = await store.bytes(spec.report, "regressions"); assert.equal(sha(reportBytes), spec.reportSha256); const report = parse(reportBytes); assertions(report, spec.assertions);
    const logs = [];
    for (const log of spec.logs) { const bytes = await store.bytes(log.file, "regressions"), counts = testCounts(bytes); assert.deepEqual(counts, log.expected); logs.push({ file: within(root, log.file).name, ...counts }); }
    assert.ok(logs.some(log => log.fail > 0) && logs.some(log => log.fail === 0 && log.pass > 0), "Both red-before and green-after proofs are required");
    assert.ok(spec.sourceFiles.length);
    for (const entry of spec.sourceFiles) { const bytes = await store.bytes(entry.file, "regressions"); assert.equal(sha(bytes), entry.sha256); if (entry.normalized) { assert.equal(sha(norm(bytes)), entry.normalized); } if (entry.currentPath) { assert.equal(sha(await readFile(within(root, entry.currentPath).absolute)), entry.sha256); } }
    result.push({ id: spec.id, report: within(root, spec.report).name, sha256: spec.reportSha256, logs, sourceFiles: spec.sourceFiles });
  }
  return result;
}
async function privateEvidence(root, config, store) {
  const result = [];
  unique(config.privateDeliveries, entry => entry.id);
  for (const id of ["bookmarks", "files", "bases"]) { assert.ok(config.privateDeliveries.some(entry => entry.id === id), "Keep the private " + id + " evidence explicitly separate"); }
  for (const spec of config.privateDeliveries) {
    assert.equal(spec.scope, "private"); text(spec.description); hex(spec.sourceFingerprint); integer(spec.files, 1);
    const bytes = await store.bytes(spec.manifest, "private"); assert.equal(sha(bytes), spec.sha256); const manifest = parse(bytes), entries = pointer(manifest, spec.entriesPointer);
    assert.equal(entries.length, spec.files); unique(entries, entry => entry[spec.pathKey]);
    const directory = within(root, spec.directory).absolute;
    for (const entry of entries) { const name = entry[spec.pathKey]; const path = within(directory, name).absolute; const actual = await store.capture(path, "private", true); assert.equal(actual.sha256, entry[spec.hashKey]); assert.equal(actual.bytes, entry[spec.bytesKey]); }
    result.push({ id: spec.id, scope: "private", sourceFingerprint: spec.sourceFingerprint, manifest: within(root, spec.manifest).name, sha256: spec.sha256, files: spec.files, description: spec.description });
  }
  return result;
}
async function imageEvidence(root, config, reports, store) {
  const images = []; unique(config.images, entry => entry.target); unique(config.images, entry => within(root, entry.source).name); assert.ok(config.images.length, "Root must select and inspect principal captures");
  for (const spec of config.images) {
    assert.equal(spec.reviewed, true); text(spec.inspection); text(spec.caption); assert.match(spec.target, /^[a-zA-Z0-9][a-zA-Z0-9._-]*\.png$/); hex(spec.sha256);
    const report = reports.get(spec.cohort); assert.ok(report, "Images must come from an accepted current/before cohort");
    assert.equal(within(root, pointer(report, spec.capturePointer)).name, within(root, spec.source).name);
    const bytes = await store.bytes(spec.source, "images"); assert.equal(sha(bytes), spec.sha256); assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20); integer(width, 1); integer(height, 1);
    images.push({ cohort: spec.cohort, origin: within(root, spec.source).name, target: "images/" + spec.target, sha256: spec.sha256, width, height, caption: spec.caption, inspection: spec.inspection });
  }
  return images;
}
async function contractEvidence(config, store) {
  const result = []; unique(config.contracts, entry => entry.issue); unique(config.dispositions, entry => entry.issue);
  for (const spec of config.contracts) { const bytes = await store.bytes(spec.file, "contracts"); assert.equal(sha(bytes), spec.sha256); const value = pointer(parse(bytes), spec.pointer); assert.equal(value.id, spec.issue); assert.equal(value.status, spec.status); text(value.description); result.push({ issue: spec.issue, file: spec.file, sha256: spec.sha256, status: spec.status }); }
  for (const issue of ["Slopsidian-v16.15.6", "Slopsidian-dej.19"]) { const entry = config.dispositions.find(entry => entry.issue === issue); assert.ok(entry); assert.equal(entry.status, "in_progress"); assert.ok(config.remaining.some(entry => entry.issue === issue && entry.description)); }
  assert.ok(config.remaining.some(entry => entry.issue === "Slopsidian-v16.15.6" && /config.*folder/i.test(entry.description)));
  assert.ok(config.remaining.some(entry => entry.issue === "Slopsidian-dej.19" && /dynamic.*reference|source rewrite/i.test(entry.description)));
  for (const entry of config.dispositions) { text(entry.scope); text(entry.verification); assert.ok(result.some(contract => contract.issue === entry.issue && contract.status === entry.status), "Disposition must bind the full archived contract status"); }
  return { snapshots: result, dispositions: config.dispositions, remaining: config.remaining };
}
export async function gitEvidence(root, config, store) {
  const baseline = await store.json(config.git.baseline, "git"), originalBytes = await store.bytes(config.git.status, "git");
  assert.equal(baseline.head, HEAD); assert.equal(baseline.originalDirtyRecords, 2803); assert.equal(baseline.previousReceiptSha256, PREVIOUS_SHA);
  const git = async args => (await promisify(execFile)("git", args, { cwd: root, windowsHide: true, encoding: "buffer", maxBuffer: 32 * 1024 * 1024 })).stdout;
  const currentHead = (await git(["rev-parse", "HEAD"])).toString("utf8").trim(); assert.equal(currentHead, HEAD); assert.equal((await git(["diff", "--cached", "--name-only", "-z"])).length, 0);
  const tokens = bytes => bytes.toString("utf8").split("\0").filter(Boolean), original = tokens(originalBytes), current = new Set(tokens(await git(["status", "--porcelain=v1", "-z", "--untracked-files=all"])));
  assert.equal(original.length, 2803); for (const record of original) { assert.ok(current.has(record), "Original dirty record removed: " + record); }
  const previousBytes = await store.bytes(PREVIOUS, "prior-receipts", true); assert.equal(sha(previousBytes), PREVIOUS_SHA); const previous = parse(previousBytes);
  const receipts = [{ path: PREVIOUS, sha256: PREVIOUS_SHA }, ...previous.preservedReceipts]; assert.equal(receipts.length, 29); unique(receipts, entry => entry.path);
  for (const entry of receipts) { assert.equal((await store.capture(entry.path, "prior-receipts", true)).sha256, entry.sha256); }
  assert.equal(previous.sourceFingerprint, baseline.sourceFingerprint);
  return { head: currentHead, stagedEntries: 0, originalDirtyRecords: original.length, originalDirtyRecordsRetained: true, beforeFingerprint: baseline.sourceFingerprint, priorReceipts: receipts };
}

export function configValid(config) {
  assert.equal(config.schemaVersion, 1); assert.equal(config.readyForCollection, true, "Root must finish and review the explicit input configuration"); text(config.title); text(config.scope); text(config.reproduction);
  assert.equal(config.docs, DOCS);
  for (const key of ["source", "before", "gates", "package", "git"]) { assert.ok(config[key] && typeof config[key] === "object"); }
  for (const key of ["cohorts", "unitEvidence", "images", "excluded", "privateDeliveries", "contracts", "dispositions", "remaining", "attachments", "externalLogs"]) { assert.ok(Array.isArray(config[key]), key); }
  for (const entry of config.externalLogs) { text(entry.path); assert.ok(isAbsolute(entry.path)); integer(entry.bytes); hex(entry.sha256); }
  assert.ok(config.excluded.length, "Retain the known failed/abandoned attempts separately");
  assert.ok(config.contracts.length && config.dispositions.length); hex(config.source.archiveSha256);
}
export async function validateRootEvidence(root, config, store) {
  configValid(config);
  const sources = await sourceEvidence(root, config, store);
  const gates = await gateEvidence(root, config, store);
  const packaged = await packageEvidence(root, config, sources.current, store);
  const cohorts = await cohortEvidence(root, config, sources.current, sources.before, store);
  const regressions = await unitEvidence(root, config, store);
  const privateDeliveries = await privateEvidence(root, config, store);
  const images = await imageEvidence(root, config, cohorts.reports, store);
  const contracts = await contractEvidence(config, store);
  const excluded = [];
  for (const spec of config.excluded) {
    text(spec.id); text(spec.reason); assert.ok(spec.files.length); assert.ok(!config.cohorts.some(cohort => cohort.id === spec.id));
    const files = [];
    for (const file of spec.files) { assert.ok(!config.cohorts.some(cohort => resolve(root, cohort.report).toLowerCase() === resolve(root, file).toLowerCase()), "Excluded reports cannot contribute acceptance"); files.push((await store.capture(file, "excluded")).origin); }
    excluded.push({ id: spec.id, reason: spec.reason, files, contributesAcceptance: false });
  }
  for (const path of config.attachments) { await store.capture(path, "support"); }
  const git = await gitEvidence(root, config, store);
  assert.equal(git.beforeFingerprint, sources.before.sourceFingerprint);
  await assertLiveSource(root, sources.current);
  return { source: sources.summary, gates, package: packaged, cohorts: cohorts.summary, regressions, privateDeliveries, images, contracts, excluded, git };
}

export async function verifyPayload(docs, manifest) {
  assert.equal(manifest.schemaVersion, 1); unique(manifest.files, entry => entry.path);
  const files = await filesIn(docs);
  assert.deepEqual(files.filter(path => !["manifest.json", "receipt.json"].includes(path)), manifest.files.map(entry => entry.path).sort(), "Every durable payload file must be bound exactly once");
  for (const entry of manifest.files) { const actual = await fileHash(within(docs, entry.path).absolute); assert.equal(actual.bytes, entry.bytes); assert.equal(actual.sha256, entry.sha256, entry.path); }
}
export async function verifyGuide(root, docs, config, validation, inputs) {
  const actual = await readFile(join(docs, "README.md"), "utf8"); assert.equal(actual, guide(config, validation, inputs));
  for (const match of actual.matchAll(/\]\(([^)]+)\)/g)) {
    const target = match[1].split("#")[0]; if (!target || /^https?:/.test(target)) { continue; }
    const path = within(root, resolve(docs, decodeURIComponent(target))).absolute; assert.ok((await lstat(path)).isFile(), "Missing guide link: " + target);
  }
}

export function guide(config, summary, inputs) {
  const target = origin => inputs.find(entry => entry.origin === origin)?.target;
  const lines = [config.title, "", config.scope, "", "This is evidence for the explicitly scoped root batch. Tracker dispositions are recorded below; publication does not close an issue.", "", "Final source: `" + summary.source.fingerprint + "` (" + summary.source.inputs + " inputs). [Source ZIP](" + target(summary.source.archive.origin) + ") verifies every CRC, raw byte hash and normalized source hash. The portable package remains in its owned runtime location; its complete member inventory and stage binding are in the receipt.", "", "Tests: " + summary.gates.tests.default.tests + " default + " + summary.gates.tests.github.tests + " separate GitHub = " + summary.gates.distinctDefaultAndGithub + " distinct tests. " + summary.gates.tests.focusedOverlapping.tests + " focused tests overlap these suites.", "", "Accepted combined and before runs:", ""];
  lines.push("The exact portable ZIP payload remains byte-bound to all " + summary.package.members + " original stage members. Its " + summary.package.runtime.runtimeFiles + " post-build Data/ files (" + summary.package.runtime.runtimeBytes + " bytes) are separately hash-pinned as owned runtime additions, and are not represented as ZIP payload or silently omitted extras.", "");
  for (const cohort of summary.cohorts) { lines.push("- " + cohort.scope + " / " + cohort.family + (cohort.case ? "/" + cohort.case : "") + ": [" + cohort.id + "](" + target(cohort.report) + "), " + cohort.hosts.map(host => host.id + " " + host.checks + " checks / " + host.session.windows + " strictly hidden windows").join("; ") + (cohort.presentationOnly ? ". Presentation replay of " + cohort.overlaps + "; its checks overlap the original workflow and add no independent functional coverage." : "")); }
  lines.push("", "Reviewed principal captures (synthetic local fixtures):", "");
  for (const image of summary.images) { lines.push("![" + image.caption.replaceAll("]", "") + "](" + image.target + ")", "", image.caption, ""); }
  lines.push("Private deliveries remain separate from combined acceptance:", "");
  for (const entry of summary.privateDeliveries) { lines.push("- " + entry.id + ": " + entry.description + " Source `" + entry.sourceFingerprint + "`; manifest and original document files are independently hash-bound and are not counted as current combined runtime checks."); }
  lines.push("", "Unfinished work and tracker dispositions:", "");
  for (const entry of config.dispositions) { lines.push("- " + entry.issue + " / " + entry.status + ": " + entry.verification + ". " + entry.scope); }
  for (const entry of config.remaining) { lines.push("- Remaining for " + entry.issue + ": " + entry.description); }
  lines.push("", "Excluded attempts do not contribute acceptance:", "");
  for (const entry of summary.excluded) { lines.push("- " + entry.id + ": " + entry.reason); }
  lines.push("", "Reproduction:", "", config.reproduction, "", "Run the standalone read-only verifier from Code, supplying the externally recorded receipt hash:", "", "```powershell", "node .runtime/roadmap-next-2026-12-30/verify-root-evidence.mjs --root=. --docs=" + DOCS + " --receipt-sha256=<collector-output-hash>", "```", "", "The verifier checks copied files/manifests, current complete source and source archive, portable CRC/member-to-stage binding, exact final gates/counts, raw runtime/error/window logs through final teardown, preserved 29 receipt hashes, unchanged HEAD/empty index and all 2,803 original dirty-status records. It performs no writes, builds, app launches or tracker operations.", "");
  return lines.join("\n");
}
