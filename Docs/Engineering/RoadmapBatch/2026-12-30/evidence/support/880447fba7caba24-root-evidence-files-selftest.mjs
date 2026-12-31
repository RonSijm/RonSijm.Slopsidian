import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { auditFilesSession } from "./root-evidence-files-audit.mjs";

const root = resolve(import.meta.dirname, "../.."), summary = JSON.parse(await readFile(join(import.meta.dirname, "files-main-c2/summary-all-nine-1.json"), "utf8"));
assert.equal(summary.source, "90b33c2c45d592267e24b65bc9339612e1dbff4fe133d4c90117fd2d1654784f");
const actualStore = { bytes: path => readFile(resolve(root, path)), json: async path => JSON.parse(await readFile(resolve(root, path), "utf8")) };
const accepted = [], fixtures = new Map();
for (const cohort of summary.cohorts) {
  const [provider, kind] = cohort.case.split("-"), raw = await actualStore.json(cohort.report), log = raw.hostLog ?? join(cohort.output, "navigation-controls-smoke.log");
  const descriptor = { kind: "files-smoke", host: provider === "native" ? "native" : "browser", provider, case: kind, sourceFingerprint: summary.source, file: cohort.report, log, windows: cohort.windows, groups: cohort.groups };
  accepted.push({ case: cohort.case, ...await auditFilesSession(root, actualStore, descriptor, raw) }); fixtures.set(cohort.case, { raw, descriptor, log: (await actualStore.bytes(log)).toString("utf8") });
}
const negative = [];
async function refuses(name, fixture, change) {
  const current = fixtures.get(fixture), raw = structuredClone(current.raw), descriptor = { ...current.descriptor }, holder = { log: current.log };
  change(raw, descriptor, holder);
  const store = { bytes: path => path === descriptor.log ? Promise.resolve(Buffer.from(holder.log)) : actualStore.bytes(path), json: path => path === descriptor.file ? Promise.resolve(raw) : actualStore.json(path) };
  await assert.rejects(auditFilesSession(root, store, descriptor, raw)); negative.push(name);
}
await refuses("missing native source witness", "native-parity", raw => { delete raw.sourceFingerprint; });
await refuses("native exception not hidden by passed label", "native-parity", raw => { raw.browserErrors.push({ text: "synthetic counterexample" }); });
await refuses("native forced deadline", "native-copy", raw => { raw.processes[0].deadlineExpired = true; });
await refuses("provider/readOnly mismatch", "readonly-parity", (_raw, descriptor) => { descriptor.provider = "opfs"; });
await refuses("wrong owned nonce", "readonly-copy", raw => { raw.quitNonce = "0".repeat(36); });
await refuses("missing acknowledgement", "readonly-copy", (_raw, _descriptor, holder) => { holder.log = holder.log.replace(/^WEB_QUIT_ACK .+\r?\n/gm, ""); });
await refuses("unrelated request error", "readonly-copy", raw => { raw.browserShutdown.quit.requestError = "Unrelated application failure"; });
await refuses("forced browser exit", "opfs-copy", raw => { raw.browserShutdown.forced = true; });
await refuses("missing source/artifact identity", "opfs-copy", raw => { delete raw.identities.sourceAfter; });
await refuses("unclosed native window", "native-parity", (raw, _descriptor, holder) => { raw.windowExecution.states = raw.windowExecution.states.filter(window => !(window.id === 2 && window.reason === "closed")); holder.log = holder.log.split(/\r?\n/).filter(line => !line.startsWith("SMOKE_WINDOW_STATE ") || !(JSON.parse(line.slice(19)).id === 2 && JSON.parse(line.slice(19)).reason === "closed")).join("\n"); });
await refuses("incomplete final error audit", "opfs-copy", raw => { raw.errorLogAudit.includesFinalTeardown = false; });
assert.equal(accepted.length, 9); assert.equal(accepted.reduce((sum, entry) => sum + entry.windows, 0), 18);
process.stdout.write(JSON.stringify({ status: "passed", sourceFingerprint: summary.source, accepted, negative, descriptorFields: ["kind", "host", "provider", "case", "sourceFingerprint", "file", "log", "windows", "groups"], noSourceHostsGatesDocsOrTrackerActions: true }, null, 2) + "\n");
