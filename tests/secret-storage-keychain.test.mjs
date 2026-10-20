import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url), { DatabaseSync } = require("node:sqlite");
const { createSecretStorage, createSecretIpcHandler, handleSecretRequest } = require("../desktop/secret-storage.cjs");
let directory, SecretStorage, SecretStorageUnavailableError, SECRET_ID, MAX_SECRET_ID, MAX_LEGACY_SECRET_ID, counter = 0;
before(async () => {
  directory = await mkdtemp(resolve(".runtime/secret-keychain-tests-")); const outfile = join(directory, "api.mjs");
  await build({ entryPoints: ["client/secret-storage.ts"], outfile, bundle: true, platform: "node", format: "esm", logLevel: "silent", external: ["electron"], banner: { js: "import {createRequire as __cr} from 'node:module';const require=__cr(import.meta.url);" } });
  ({ SecretStorage, SecretStorageUnavailableError, SECRET_ID, MAX_SECRET_ID, MAX_LEGACY_SECRET_ID } = await import(pathToFileURL(outfile)));
});
after(async () => { if (directory) { assert.equal(dirname(directory), resolve(".runtime")); assert.match(basename(directory), /^secret-keychain-tests-/); await rm(directory, { recursive: true }); } });

// Deterministic encryption fixture only. These tests never access Electron, OS credentials or a real profile.
function protection() {
  const state = { decryptions: 0, encryptions: 0, failEncryption: false, failDecryption: false };
  return { state, isEncryptionAvailable: () => true, getSelectedStorageBackend: () => "fixture-protected",
    encryptString(value) { state.encryptions++; if (state.failEncryption) { throw Error("synthetic cipher failure"); } return Buffer.from("FIXTURE:" + Buffer.from(value).reverse().toString("base64")); },
    decryptString(value) { state.decryptions++; if (state.failDecryption) { throw Error("synthetic decipher failure"); } return Buffer.from(value.toString().replace(/^FIXTURE:/, ""), "base64").reverse().toString(); },
  };
}
async function fixture(options = {}) {
  const folder = join(directory, "case-" + ++counter); await mkdir(folder); const file = join(folder, "secrets.sqlite"), safe = protection();
  const store = createSecretStorage(file, safe, options);
  return { folder, file, safe, store };
}
function renderer(store, before) {
  const calls = [], api = new SecretStorage(() => ({ request(operation, id, secret, existingId) {
    calls.push({ operation, id, existingId }); before?.(operation, id, existingId);
    try { return handleSecretRequest(store, operation, id, secret, existingId); }
    catch (error) { return { ok: false, error: error.name === "SecretStorageError" ? error.message : "Secret storage failed." }; }
  } }));
  return { api, calls };
}
async function legacyFixture(ids, options = {}) {
  const folder = join(directory, "case-" + ++counter); await mkdir(folder); const safe = protection(), legacyFile = join(folder, "old.json"), file = join(folder, "secrets.sqlite");
  const original = Buffer.from(JSON.stringify({ version: 1, secrets: Object.fromEntries(ids.map(id => [id, safe.encryptString("synthetic-legacy").toString("base64")])) }, null, 2) + "\r\n"); await writeFile(legacyFile, original);
  const store = createSecretStorage(file, safe, { ...options, legacyFile }); return { folder, file, safe, legacyFile, original, store };
}

test("new names match the retained 64-character/dash grammar while validation stays pure", async () => {
  const f = await fixture(), { api, calls } = renderer(f.store);
  assert.equal(MAX_SECRET_ID, 64); assert.equal(MAX_LEGACY_SECRET_ID, 128); assert.equal(SECRET_ID.source, "^[a-z0-9-]+$");
  for (const id of ["-", "--", "-lead", "trail-", "a--b", "a".repeat(64)]) { assert.equal(api.validateId(id), true); }
  for (const id of ["", "Upper", "has space", "x".repeat(65), "a_b", "../escape", null]) { assert.equal(api.validateId(id), false); }
  assert.equal(calls.length, 0); assert.equal(existsSync(f.file), false);
  for (const id of ["-", "--", "-lead", "trail-", "a--b", "a".repeat(64)]) { api.setSecret(id, "synthetic-edge"); assert.equal(api.peekSecret(id), "synthetic-edge"); assert.equal(api.deleteSecret(id), true); }
  for (const id of ["x".repeat(65), "x".repeat(128), "x".repeat(129)]) { assert.throws(() => api.setSecret(id, "synthetic-new"), /secret ID/); }
  assert.deepEqual(api.listSecrets(), []);
});

test("65–128-character legacy names remain readable, editable and removable without recreating deleted entries or changing the import source", async () => {
  const ids = ["a".repeat(65), "b".repeat(128)], f = await legacyFixture(ids), { api } = renderer(f.store);
  assert.deepEqual(api.listSecrets(), ids); assert.deepEqual(api.listSecretMetadata(), ids.map(id => ({ id, lastAccess: null })));
  for (const id of ids) { assert.equal(api.peekSecret(id), "synthetic-legacy"); api.setSecret(id, "synthetic-updated"); assert.equal(api.peekSecret(id), "synthetic-updated"); api.saveSecret(id, "synthetic-edited", id); assert.equal(api.peekSecret(id), "synthetic-edited"); assert.equal(api.deleteSecret(id), true); assert.throws(() => api.setSecret(id, "synthetic-recreate"), /cannot be recreated/); assert.throws(() => api.saveSecret(id, "synthetic-recreate", id), /no longer exists/); }
  assert.deepEqual(api.listSecrets(), []); assert.deepEqual(await readFile(f.legacyFile), f.original);
  assert.deepEqual(createSecretStorage(f.file, f.safe, { legacyFile: f.legacyFile }).list(), []);
});

test("atomic form saves refuse duplicate Add, retain ordinary upsert, and rename only the still-existing source", async () => {
  const f = await fixture(), { api } = renderer(f.store); api.saveSecret("old", "synthetic-original");
  assert.throws(() => api.saveSecret("old", "synthetic-collision"), /already uses/); assert.equal(api.peekSecret("old"), "synthetic-original");
  api.setSecret("old", "synthetic-upsert"); api.saveSecret("old", "synthetic-edit", "old");
  api.saveSecret("new", "synthetic-renamed", "old"); assert.equal(api.peekSecret("old"), null); assert.equal(api.peekSecret("new"), "synthetic-renamed");
  api.saveSecret("other", "synthetic-other"); assert.throws(() => api.saveSecret("other", "synthetic-collision", "new"), /already uses/); assert.equal(api.peekSecret("new"), "synthetic-renamed"); assert.equal(api.peekSecret("other"), "synthetic-other");
  assert.throws(() => api.saveSecret("fresh", "synthetic-stale", "missing"), /no longer exists/); assert.equal(api.peekSecret("fresh"), null);
  api.saveSecret("new", "", "new"); assert.equal(api.peekSecret("new"), "", "Nonempty is a form rule; the existing API keeps empty values distinct from absence.");
});

test("a SQL failure during rename leaves the original name and exact ciphertext intact", async () => {
  const f = await fixture(); f.store.save("old", "synthetic-original");
  let db = new DatabaseSync(f.file); const cipher = db.prepare("SELECT cipher FROM secrets WHERE id='old'").get().cipher;
  db.exec("CREATE TRIGGER reject_rename BEFORE UPDATE OF id ON secrets WHEN NEW.id='blocked' BEGIN SELECT RAISE(ABORT, 'synthetic write failure'); END"); db.close();
  assert.throws(() => f.store.save("blocked", "synthetic-new", "old"), /could not be accessed/);
  db = new DatabaseSync(f.file); assert.deepEqual(db.prepare("SELECT id,cipher FROM secrets").all().map(row => ({ ...row })), [{ id: "old", cipher }]); db.close();
  assert.equal(f.store.peek("old"), "synthetic-original"); assert.equal(f.store.peek("blocked"), null);
});

test("a failure at COMMIT rolls an already executed rename back without losing the source", async () => {
  const f = await fixture(); f.store.set("old", "synthetic-original");
  const store = createSecretStorage(f.file, f.safe, { open(location) { const db = new DatabaseSync(location); return { prepare: sql => db.prepare(sql), close: () => db.close(), exec(sql) { if (sql === "COMMIT") { throw Object.assign(Error("synthetic commit failure"), { code: "ECOMMIT" }); } return db.exec(sql); } }; } });
  assert.throws(() => store.save("new", "synthetic-new", "old"), /ECOMMIT/); assert.equal(f.store.peek("old"), "synthetic-original"); assert.equal(f.store.peek("new"), null);
});

test("encryption failure cannot delete or replace an edited secret", async () => {
  const f = await fixture(); f.store.set("old", "synthetic-original"); f.safe.state.failEncryption = true;
  assert.throws(() => f.store.save("new", "synthetic-new", "old"), /synthetic cipher failure/); f.safe.state.failEncryption = false;
  assert.equal(f.store.peek("old"), "synthetic-original"); assert.equal(f.store.peek("new"), null);
});

test("renaming at capacity keeps the entry count constant while a new Add remains refused", async () => {
  const f = await fixture({ maxSecrets: 1 }); f.store.save("old", "synthetic-original"); f.store.save("new", "synthetic-new", "old");
  assert.deepEqual(f.store.list(), ["new"]); assert.throws(() => f.store.save("extra", "synthetic-extra"), /full/); assert.equal(f.store.peek("new"), "synthetic-new");
});

test("a peer deletion between renderer preview and native save cannot recreate legacy or edited records", async () => {
  const id = "a".repeat(65), f = await legacyFixture([id]), peer = createSecretStorage(f.file, f.safe, { legacyFile: f.legacyFile });
  const { api } = renderer(f.store, operation => { if (operation === "set") { peer.delete(id); } }); assert.throws(() => api.setSecret(id, "synthetic-stale"), /cannot be recreated/); assert.equal(f.store.peek(id), null);
  f.store.save("old", "synthetic-original"); const second = renderer(f.store, operation => { if (operation === "save") { peer.delete("old"); } }).api;
  assert.throws(() => second.saveSecret("new", "synthetic-stale", "old"), /no longer exists/); assert.deepEqual(f.store.list(), []); assert.deepEqual(await readFile(f.legacyFile), f.original);
});

test("only consumer reads record durable access, with the exact five-minute throttle and no change events", async () => {
  let clock = 1700000000000; const f = await fixture({ now: () => clock }), { api } = renderer(f.store), events = []; api.on("changed", () => events.push("changed")); api.saveSecret("token", "synthetic-value"); const changes = events.length;
  assert.equal(api.peekSecret("token"), "synthetic-value"); assert.deepEqual(api.listSecretMetadata(), [{ id: "token", lastAccess: null }]); assert.equal(api.getLastAccess("token"), null);
  assert.equal(api.getSecret("token"), "synthetic-value"); assert.equal(api.getLastAccess("token"), clock); const first = clock;
  clock += 300000; api.getSecret("token"); assert.equal(api.getLastAccess("token"), first); clock++; api.getSecret("token"); assert.equal(api.getLastAccess("token"), clock);
  const reopened = createSecretStorage(f.file, f.safe, { now: () => clock }); assert.equal(reopened.getLastAccess("token"), clock); assert.equal(events.length, changes);
  assert.equal(api.getSecret("missing"), null); assert.equal(api.getLastAccess("missing"), clock, "The retained reference records a consumer lookup even when the value is absent.");
  api.saveSecret("renamed", "synthetic-value", "token"); assert.equal(api.getLastAccess("token"), clock); assert.equal(api.getLastAccess("renamed"), null); api.deleteSecret("renamed"); assert.equal(api.getLastAccess("token"), clock);
});

test("bulk metadata uses one transaction/IPC and never decrypts values", async () => {
  let opened = 0; const f = await fixture({ open(location) { opened++; return new DatabaseSync(location); } }), { api, calls } = renderer(f.store);
  f.store.set("one", "synthetic-one"); f.store.set("two", "synthetic-two"); f.safe.state.failDecryption = true; const beforeOpen = opened, beforeCalls = calls.length, beforeDecrypt = f.safe.state.decryptions;
  assert.deepEqual(api.listSecretMetadata(), [{ id: "one", lastAccess: null }, { id: "two", lastAccess: null }]); assert.equal(opened - beforeOpen, 1); assert.equal(calls.length - beforeCalls, 1); assert.equal(f.safe.state.decryptions, beforeDecrypt); assert.equal(api.getLastAccess("one"), null);
  assert.throws(() => api.peekSecret("one"), /Secret storage failed|could not be accessed/); assert.equal(api.getLastAccess("one"), null);
});

test("renderer validation retains both event contracts and sends the source ID only for a committed atomic save", async () => {
  const f = await fixture(), { api, calls } = renderer(f.store), oldEvents = [], events = [];
  api.on("change", id => oldEvents.push(id)); api.on("changed", (...args) => events.push(args));
  api.saveSecret("old", "synthetic"); api.saveSecret("new", "synthetic-renamed", "old"); assert.deepEqual(calls.filter(c => c.operation === "save").map(c => [c.id, c.existingId]), [["old", undefined], ["new", "old"]]);
  assert.equal(api.deleteSecret("missing"), false); assert.equal(api.deleteSecret("new"), true); assert.equal(api.removeSecret("missing"), undefined);
  assert.deepEqual(oldEvents, ["old", "new", "new", "missing"]); assert.deepEqual(events, [[], [], [], []]);
  assert.throws(() => api.saveSecret("x".repeat(65), "synthetic"), /secret ID/); assert.throws(() => api.saveSecret("new", "synthetic", null), /secret ID/);
});

test("metadata, access times and boolean deletion responses are validated without copying extra fields", () => {
  const responding = value => new SecretStorage(() => ({ request: () => ({ ok: true, value }) }));
  for (const value of [undefined, -1, NaN, Infinity, "1700", true]) { assert.throws(() => responding(value).getLastAccess("token"), /invalid secret access timestamp/); }
  for (const value of [null, 0, "true", {}]) { assert.throws(() => responding(value).deleteSecret("token"), /invalid secret deletion/); }
  for (const value of [null, {}, [Object.assign([], { id: "good", lastAccess: null })], [{ id: "bad id", lastAccess: null }], [{ id: "good", lastAccess: -1 }], [{ id: "good" }], [{ id: "dup", lastAccess: null }, { id: "dup", lastAccess: 0 }]]) { assert.throws(() => responding(value).listSecretMetadata(), /invalid secret metadata/); }
  assert.deepEqual(responding([{ id: "a--b", lastAccess: 0, unexpected: "discard" }]).listSecretMetadata(), [{ id: "a--b", lastAccess: 0 }]);
});

test("unavailable hosts reject all value/metadata mutations without a plaintext or browser fallback", async () => {
  const browser = new SecretStorage(() => null); assert.equal(browser.validateId("valid-name"), true); assert.equal(browser.isEncryptionAvailable(), false);
  for (const call of [() => browser.peekSecret("token"), () => browser.listSecretMetadata(), () => browser.getLastAccess("token"), () => browser.deleteSecret("token"), () => browser.saveSecret("token", "synthetic")]) { assert.throws(call, error => error instanceof SecretStorageUnavailableError); }
  const f = await fixture(), unavailable = createSecretStorage(f.file, { isEncryptionAvailable: () => false });
  for (const call of [() => unavailable.peek("token"), () => unavailable.listMetadata(), () => unavailable.getLastAccess("token"), () => unavailable.delete("token"), () => unavailable.save("token", "synthetic")]) { assert.throws(call, /protection is not available/); }
  assert.equal(existsSync(f.file), false);
});

test("the extended IPC retains main-frame/closing/argument guards and sanitizes encryption failures", async () => {
  const f = await fixture(), frame = { url: "https://fixture.local/" }, sender = { mainFrame: frame }, logs = [], secret = "synthetic-never-log-this"; let closing = false;
  const handler = createSecretIpcHandler({ window: { webContents: sender }, storage: f.store, isLocalUrl: url => url === frame.url, isClosing: () => closing, log: value => logs.push(value) });
  const request = (operation, id, value, source, overrides = {}) => { const event = { senderFrame: frame, sender, ...overrides }; handler(event, operation, id, value, source); return event.returnValue; };
  assert.deepEqual(request("save", "old", "synthetic-old"), { ok: true, value: null }); assert.deepEqual(request("save", "new", "synthetic-new", "old"), { ok: true, value: null });
  assert.equal(request("save", "bad", secret, "new", { senderFrame: { url: frame.url } }).ok, false); assert.equal(request("save", "bad", secret, 42).ok, false); closing = true; assert.equal(request("peek", "new").ok, false); closing = false;
  f.safe.encryptString = () => { throw Error(secret); }; const failure = request("save", "bad", secret, "new"); assert.deepEqual(failure, { ok: false, error: "Secret storage failed." }); assert.ok(logs.every(value => !value.includes(secret))); assert.equal(f.store.peek("new"), "synthetic-new");
});

test("unreadable access metadata fails visibly without destroying values or inventing an access time", async () => {
  const f = await fixture(); f.store.set("token", "synthetic-value"); const db = new DatabaseSync(f.file); db.prepare("INSERT INTO meta(key,value) VALUES (?,?)").run("last-access:token", "not-a-time"); db.close();
  assert.throws(() => f.store.getLastAccess("token"), /metadata is unreadable/); assert.throws(() => f.store.listMetadata(), /metadata is unreadable/); assert.throws(() => f.store.get("token"), /metadata is unreadable/); assert.equal(f.store.peek("token"), "synthetic-value");
  const reopened = new DatabaseSync(f.file); assert.equal(reopened.prepare("SELECT value FROM meta WHERE key=?").get("last-access:token").value, "not-a-time"); reopened.close();
});
