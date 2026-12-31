import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, stat, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { createIsolatedPackageWork } from "../tools/release/lib.mjs";
import { packageProcessMarker, packageRunMarker, packageRunOwnership, prunePackageRuns } from "../tools/release/package-retention.mjs";

const scratch = await mkdtemp(join(tmpdir(), "slopsidian-retention-test-"));
test.after(async () => {
  assert.equal(dirname(resolve(scratch)), resolve(tmpdir()));
  assert.ok(basename(scratch).startsWith("slopsidian-retention-test-"));
  await rm(scratch, { recursive: true, force: true });
});
const root = () => mkdtemp(join(scratch, "package-"));
const exists = path => stat(path).then(() => true, error => { if (error.code === "ENOENT") return false; throw error; });
const oldTime = "2026-01-01T00:00:00.000Z", newTime = "2026-01-02T00:00:00.000Z";
// Use a real exited process rather than assuming a particular PID is unused.
const deadPid = Number((await promisify(execFile)(process.execPath, ["-e", "process.stdout.write(String(process.pid))"], { windowsHide: true })).stdout);

async function complete(directory, completedUtc) {
  await mkdir(join(directory, "out"), { recursive: true });
  await writeFile(join(directory, "out", "release-manifest.json"), JSON.stringify({ product: "Slopsidian", sourceUnchangedDuringBuild: true, completedUtc }));
  await writeFile(join(directory, "out", "package.zip"), "synthetic package fixture");
}

async function run(directory, { completedUtc, pid = deadPid, legacy = false } = {}) {
  const work = await createIsolatedPackageWork(directory);
  if (legacy) await rm(join(work, packageProcessMarker));
  else await writeFile(join(work, packageProcessMarker), JSON.stringify({ pid }));
  if (completedUtc) await complete(work, completedUtc);
  return work;
}

test("startup and successful completion bound disk usage while a failed build retains the last good package", async () => {
  const directory = await root();
  const good = await run(directory, { completedUtc: oldTime });
  const abandoned = await run(directory);
  const failed = await createIsolatedPackageWork(directory);
  let result = await prunePackageRuns(directory);
  assert.deepEqual(result.removed, [abandoned]);
  assert.equal(await exists(good), true);
  assert.equal(await exists(failed), true, "the current builder is protected before it has a manifest");
  assert.equal(await readFile(join(good, "out", "package.zip"), "utf8"), "synthetic package fixture");

  await writeFile(join(failed, packageProcessMarker), JSON.stringify({ pid: deadPid }));
  const latest = await createIsolatedPackageWork(directory);
  result = await prunePackageRuns(directory);
  assert.deepEqual(result.removed, [failed]);
  assert.equal(await exists(good), true, "starting another attempt must not discard the only successful build");
  await complete(latest, newTime);
  result = await prunePackageRuns(directory, { completedWork: latest, completedUtc: newTime });
  assert.deepEqual(result.removed, [good]);
  assert.deepEqual(result.warnings, []);
  assert.equal(await exists(latest), true);
});

test("release completion time, rather than a recently touched old directory, selects the one retained build", async () => {
  const directory = await root();
  const old = await run(directory, { completedUtc: oldTime, legacy: true });
  const latest = await run(directory, { completedUtc: newTime });
  await utimes(old, new Date("2030-01-01"), new Date("2030-01-01"));
  await utimes(latest, new Date("2020-01-01"), new Date("2020-01-01"));
  const result = await prunePackageRuns(directory);
  assert.deepEqual(result.removed, [old]);
  assert.deepEqual(result.kept, [latest]);
});

test("a live builder is skipped and becomes collectible after its actual process exits", async () => {
  const directory = await root();
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", windowsHide: true });
  const exited = once(child, "exit");
  try {
    const active = await run(directory, { pid: child.pid, completedUtc: oldTime });
    const latest = await run(directory, { completedUtc: newTime });
    const before = await prunePackageRuns(directory);
    assert.deepEqual(before.removed, []);
    assert.equal(await exists(active), true);
    child.kill();
    await exited;
    const after = await prunePackageRuns(directory);
    assert.deepEqual(after.removed, [active]);
    assert.equal(await exists(latest), true);
  } finally { if (child.exitCode === null && child.signalCode === null) { child.kill(); await exited; } }
});

test("ordinary builds also prune isolated runs and preserve outputs, staging, evidence and unrelated files", async () => {
  const directory = await root();
  const old = await run(directory, { completedUtc: oldTime });
  for (const name of ["out", "host", "stage", "evidence", "my-release"]) {
    await mkdir(join(directory, name));
    await writeFile(join(directory, name, "keep.txt"), name);
  }
  const result = await prunePackageRuns(directory, { completedWork: directory, completedUtc: newTime });
  assert.deepEqual(result.removed, [old]);
  for (const name of ["out", "host", "stage", "evidence", "my-release"]) assert.equal(await readFile(join(directory, name, "keep.txt"), "utf8"), name);
  const another = await run(directory, { completedUtc: oldTime });
  await complete(directory, newTime);
  assert.deepEqual((await prunePackageRuns(directory)).removed, [another], "startup also recognizes the ordinary last successful output");
});

test("missing, malformed and unrecognized ownership/process metadata is preserved conservatively", async () => {
  const directory = await root();
  await run(directory, { completedUtc: newTime });
  const legacyFailed = await run(directory, { legacy: true });
  const malformed = await run(directory, { completedUtc: oldTime });
  await writeFile(join(malformed, packageProcessMarker), "{unfinished");
  const invalidPid = await run(directory, { completedUtc: oldTime, pid: 0 });
  const foreign = join(directory, "run-abc123");
  await mkdir(foreign);
  await writeFile(join(foreign, "keep.txt"), "unrelated work");
  const tampered = await run(directory, { completedUtc: oldTime });
  await writeFile(join(tampered, packageRunMarker), "not owned by the packager");
  const result = await prunePackageRuns(directory);
  assert.deepEqual(result.removed, []);
  for (const path of [legacyFailed, malformed, invalidPid, foreign, tampered]) assert.equal(await exists(path), true);
});

test("directory links and linked ancestors never redirect cleanup outside its package root", async () => {
  const directory = await root(), outside = await root();
  await writeFile(join(outside, "keep.txt"), "outside package work");
  const linkedRun = join(directory, "run-abc123");
  await symlink(outside, linkedRun, process.platform === "win32" ? "junction" : "dir");
  assert.deepEqual((await prunePackageRuns(directory)).removed, []);
  const linkedRoot = join(scratch, "linked-root");
  await symlink(directory, linkedRoot, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(prunePackageRuns(linkedRoot), /linked or non-directory parent/);
  const nested = join(directory, "nested");
  await mkdir(nested);
  await assert.rejects(prunePackageRuns(join(linkedRoot, "nested")), /linked or non-directory parent/);
  assert.equal(await readFile(join(outside, "keep.txt"), "utf8"), "outside package work");
});

test("removing an owned run containing a junction removes only the link and leaves its target intact", async () => {
  const directory = await root(), outside = await root();
  await writeFile(join(outside, "keep.txt"), "outside package work");
  const old = await run(directory, { completedUtc: oldTime });
  await symlink(outside, join(old, "linked-stage"), process.platform === "win32" ? "junction" : "dir");
  await run(directory, { completedUtc: newTime });
  assert.deepEqual((await prunePackageRuns(directory)).removed, [old]);
  assert.equal(await exists(old), false);
  assert.equal(await readFile(join(outside, "keep.txt"), "utf8"), "outside package work");
});

test("invalid completed-work paths and times are rejected before anything is removed", async () => {
  const directory = await root();
  const good = await run(directory, { completedUtc: oldTime });
  for (const completedWork of [scratch, join(directory, ".."), join(directory, "out"), join(directory, "run-abc123")]) {
    await assert.rejects(prunePackageRuns(directory, { completedWork, completedUtc: newTime }));
    assert.equal(await exists(good), true);
  }
  await assert.rejects(prunePackageRuns(directory, { completedWork: directory, completedUtc: "invalid" }));
  assert.equal(await exists(good), true);
});

test("new work records the owning process before cleanup can recognize it as disposable", async () => {
  const directory = await root(), work = await createIsolatedPackageWork(directory);
  assert.deepEqual(JSON.parse(await readFile(join(work, packageProcessMarker), "utf8")), { pid: process.pid });
  assert.equal(await readFile(join(work, packageRunMarker), "utf8"), packageRunOwnership);
  assert.deepEqual((await prunePackageRuns(directory)).removed, []);
});
