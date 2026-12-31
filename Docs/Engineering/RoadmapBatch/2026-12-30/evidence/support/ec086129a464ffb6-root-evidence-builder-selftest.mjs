// Tooling regressions only: no product hosts, gate processes or tracker writes.
import assert from "node:assert/strict";
import { lstat } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { passedCounts, snapshotEntries, writeConfig } from "./root-evidence-build-config.mjs";
import { partitionPackageRuntime, verifyPackageRuntimeAdditions, buildPackageRuntimeInventory } from "./root-evidence-package-runtime.mjs";

const empty = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", entry = { path: "Data/profile/owned.jsonl", bytes: 0, sha256: empty };
test("complete terminal counters are parsed rather than guessed", () => {
  assert.deepEqual(passedCounts(Buffer.from("# tests 12\n# pass 12\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n")), { tests: 12, pass: 12, fail: 0, cancelled: 0, skipped: 0, todo: 0 });
});
test("pending, failed, cancelled and duplicate summaries cannot be final passes", () => {
  for (const log of ["# tests 12\n", "# tests 12\n# pass 11\n# fail 1\n# cancelled 0\n# skipped 0\n# todo 0\n", "# tests 12\n# pass 12\n# fail 0\n# cancelled 1\n# skipped 0\n# todo 0\n", "# tests 12\n# pass 12\n# fail 0\n# cancelled 0\n# skipped 0\n# todo 0\n# tests 12\n"]) assert.throws(() => passedCounts(Buffer.from(log)));
});
test("fresh contracts select complete direct issues, never nested dependency statuses", () => {
  const issue = { id: "Slopsidian-test", status: "in_progress", description: "Controlled unit data", dependencies: [{ id: "Slopsidian-other", status: "closed" }] };
  assert.deepEqual(snapshotEntries([issue]), [{ issue, pointer: "/0" }]); assert.deepEqual(snapshotEntries({ issues: [issue] }), [{ issue, pointer: "/issues/0" }]);
  assert.deepEqual(snapshotEntries({ "a/b": issue }), [{ issue, pointer: "/a~1b" }]); assert.throws(() => snapshotEntries({ summary: "closed five" }));
});
test("runtime Data partition preserves every ZIP payload member and separates only exact declared extras", () => {
  assert.deepEqual(partitionPackageRuntime({ actualStageFiles: ["app.exe", entry.path], zipNames: ["app.exe"], runtimeAdditions: [entry] }), { payloadPaths: ["app.exe"], runtimePaths: [entry.path] });
});
test("runtime extras cannot hide a missing ZIP member or an undeclared Data file", () => {
  assert.throws(() => partitionPackageRuntime({ actualStageFiles: [entry.path], zipNames: ["app.exe"], runtimeAdditions: [entry] }), /Missing original/);
  assert.throws(() => partitionPackageRuntime({ actualStageFiles: ["app.exe", entry.path], zipNames: ["app.exe"], runtimeAdditions: [] }), /Every actual/);
});
test("non-Data extras and relabelled ZIP Data payload are refused", () => {
  assert.throws(() => partitionPackageRuntime({ actualStageFiles: ["app.exe", "foreign.dll"], zipNames: ["app.exe"], runtimeAdditions: [{ ...entry, path: "foreign.dll" }] }), /Only post-build Data/);
  assert.throws(() => partitionPackageRuntime({ actualStageFiles: ["app.exe", entry.path], zipNames: ["app.exe", entry.path], runtimeAdditions: [entry] }), /cannot be relabelled/);
});
test("runtime traversal, absolute paths and case aliases cannot alter package scope", () => {
  for (const path of ["Data/../app.exe", "C:/outside", "Data\\owned.jsonl", "Data//owned.jsonl"]) assert.throws(() => partitionPackageRuntime({ actualStageFiles: ["app.exe", path], zipNames: ["app.exe"], runtimeAdditions: [{ ...entry, path }] }));
  assert.throws(() => partitionPackageRuntime({ actualStageFiles: ["app.exe", "APP.exe"], zipNames: ["app.exe"], runtimeAdditions: [] }), /Case-aliased/);
});
test("runtime bytes are pinned through InputStore external bindings without payload copying", async () => {
  const calls = [], store = { async capture(path, category, external) { calls.push({ path, category, external }); return { origin: path, bytes: 0, sha256: empty }; } };
  const result = await verifyPackageRuntimeAdditions({ store, stage: "stage", actualStageFiles: ["app.exe", entry.path], zipNames: ["app.exe"], runtimeAdditions: [entry] });
  assert.equal(result.runtimeFiles, 1); assert.deepEqual(result.payloadPaths, ["app.exe"]); assert.equal(calls.length, 1); assert.equal(calls[0].category, "package-runtime"); assert.equal(calls[0].external, true);
});
test("changed runtime file hash is refused", async () => {
  const store = { async capture(path) { return { origin: path, bytes: 0, sha256: "f".repeat(64) }; } };
  await assert.rejects(verifyPackageRuntimeAdditions({ store, stage: "stage", actualStageFiles: ["app.exe", entry.path], zipNames: ["app.exe"], runtimeAdditions: [entry] }));
});
test("runtime inventory refuses to inspect a stage until terminal actor acknowledgement", async () => {
  await assert.rejects(buildPackageRuntimeInventory({ root: resolve("unavailable"), stage: "missing", portable: "missing", sourceFingerprint: "a".repeat(64) }), /every File\/app actor is terminal/);
});
test("final config refuses absent fresh contracts without writing a final configuration", async () => {
  const root = resolve(import.meta.dirname, "../.."), output = ".runtime/roadmap-next-2026-12-30/root-evidence-builder-must-not-exist.json";
  await assert.rejects(lstat(resolve(root, output)), { code: "ENOENT" });
  const result = await writeConfig({ root, output }); assert.equal(result.status, "blocked"); assert.equal(result.readyForCollection, false); assert.equal(result.outputWritten, false); assert.ok(result.blockers.some(row => row.input === "--contracts"));
  await assert.rejects(lstat(resolve(root, output)), { code: "ENOENT" });
});
