import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const directory = dirname(fileURLToPath(import.meta.url));
const root = resolve(directory, "../..");
const hash = value => createHash("sha256").update(value).digest("hex");
const normal = value => value.toString("utf8").replaceAll("\r\n", "\n");
const json = path => JSON.parse(readFileSync(path, "utf8").replace(/^\uFEFF/, ""));
const baseline = json(resolve(directory, "baseline.json"));
const delta = baseline.map(record => {
  const before = readFileSync(resolve(directory, record.path.split("/").at(-1) + ".before"));
  const after = readFileSync(resolve(root, record.path));
  assert.equal(hash(before), record.sha256);
  assert.equal(before.byteLength, record.bytes);
  assert.doesNotMatch(normal(after), /[\t ]+$/m);
  return { path: record.path, baseline: { bytes: before.byteLength, raw: hash(before), normalized: hash(normal(before)) }, final: { bytes: after.byteLength, raw: hash(after), normalized: hash(normal(after)) } };
});
const beforeTest = normal(readFileSync(resolve(directory, "files-advanced-preferences.test.mjs.before"))).trimEnd();
const afterTest = normal(readFileSync(resolve(root, "tests/files-advanced-preferences.test.mjs")));
assert.ok(afterTest.startsWith(beforeTest + "\n"), "All pre-existing tests must remain unchanged");
const red = readFileSync(resolve(directory, "red-before-final.log"));
const green = readFileSync(resolve(directory, "green-after.log"));
const counts = log => Object.fromEntries(["tests", "pass", "fail", "cancelled", "skipped", "todo"].map(key => {
  const match = new RegExp("(?:^|\\n)[^\\r\\n]*?\\b" + key + " (\\d+)\\r?(?:\\n|$)").exec(log.toString("utf8"));
  assert.ok(match, key + " count missing");
  return [key, Number(match[1])];
}));
assert.deepEqual(counts(red), { tests: 37, pass: 30, fail: 7, cancelled: 0, skipped: 0, todo: 0 });
assert.deepEqual(counts(green), { tests: 37, pass: 37, fail: 0, cancelled: 0, skipped: 0, todo: 0 });
assert.equal(json(resolve(directory, "red-before-final-command.json")).exitCode, 1);
assert.equal(json(resolve(directory, "green-after-command.json")).exitCode, 0);
const report = {
  status: "implementation-frozen", root, ownedPaths: delta, sourceFrozen: true,
  behavior: ["Guard requireCurrent before queueing, requesting a forced pass, or starting new refresh I/O", "Re-entered queued rebuilds recheck the same owner before any additional requests", "Guard again between an awaited metadata response and an optional fallback snapshot request", "Ordinary successful refresh coalescing and revision polling remain available"],
  regressions: { count: 7, coverage: ["Retired settings owner and dirty peer while ordinary refresh is held", "Included and separately fetched snapshots", "Refused forced work cannot force another ordinary index pass", "Retirement before sequential fallback snapshot I/O", "Retained usable cache object, source, resolved link, TFile identity and exact peer session/document/text"] },
  redBefore: { path: "red-before-final.log", exitCode: 1, sha256: hash(red), ...counts(red) },
  greenAfter: { path: "green-after.log", exitCode: 0, sha256: hash(green), ...counts(green) },
  existingTestsUnchanged: true, noBuildHostOrDefaultSuiteStarted: true,
};
writeFileSync(resolve(directory, "delta.json"), JSON.stringify({ delta }, null, 2) + "\n");
writeFileSync(resolve(directory, "report.json"), JSON.stringify(report, null, 2) + "\n");
process.stdout.write(JSON.stringify(report, null, 2) + "\n");
