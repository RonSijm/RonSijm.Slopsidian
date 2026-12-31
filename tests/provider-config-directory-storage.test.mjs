import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
let temporary, IndexedDbVaultStore, IndexedDbGitHubCache;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); temporary = await mkdtemp(join(root, ".runtime", "provider-config-storage-tests-"));
  const outfile = join(temporary, "storage.mjs");
  await build({ stdin: { contents: 'export {IndexedDbVaultStore} from "./client/browser-vault";export {IndexedDbGitHubCache} from "./plugins/github-vault/provider";', resolveDir: process.env.SLOPSIDIAN_PROVIDER_SOURCE_ROOT ?? root }, outfile, bundle: true, packages: "external", platform: "node", format: "esm", logLevel: "silent" });
  ({ IndexedDbVaultStore, IndexedDbGitHubCache } = await import(pathToFileURL(outfile).href));
});
after(async () => { if (temporary) { assert.equal(resolve(dirname(temporary)), resolve(root, ".runtime")); assert.match(temporary.slice(dirname(temporary).length + 1), /^provider-config-storage-tests-[^\\/]+$/); await rm(temporary, { recursive: true }); } });

// Transactional IndexedDB event ports. Read/write transactions serialize, stage
// all writes and commit once request callbacks finish; a failed write aborts the
// complete transaction. Two separate read+write transactions cannot pass the CAS
// race below. Genuine IndexedDB/restart remains an actual-browser acceptance.
function indexedDbPort() {
  const databases = new Map();
  class Database {
    values = new Map();
    tail = Promise.resolve();
    abortNextPut = false;
    omitNextTransactionError = false;
    createObjectStore() {}
    close() {}
    transaction(_name, mode) {
      let release; const complete = new Promise(done => { release = done; }), ready = this.tail;
      if (mode === "readwrite") this.tail = complete;
      const staged = new Map(), tx = { error: null }, database = this;
      let pending = 0, closed = false, finishQueued = false;
      const finish = () => {
        if (finishQueued || closed || pending) return; finishQueued = true;
        queueMicrotask(() => { finishQueued = false; if (pending || closed) return; closed = true; for (const [key, value] of staged) database.values.set(key, value); tx.oncomplete?.(); release(); });
      };
      const request = action => {
        const request = {}; pending++;
        void ready.then(() => {
          if (closed) return;
          try { request.result = action(); request.onsuccess?.(); }
          catch (error) { closed = true; tx.error = database.omitNextTransactionError ? null : error; database.omitNextTransactionError = false; request.onerror?.(); tx.onerror?.(); tx.onabort?.(); release(); }
          finally { pending--; finish(); }
        });
        return request;
      };
      tx.objectStore = () => ({
        get: key => request(() => staged.has(key) ? staged.get(key) : database.values.get(key)),
        getAll: () => request(() => [...database.values.values()]),
        put: value => request(() => { if (database.abortNextPut) { database.abortNextPut = false; throw new DOMException("Synthetic quota failure", "QuotaExceededError"); } const key = value.key ?? value.id; staged.set(key, value); return key; }),
      });
      return tx;
    }
  }
  return { databases, open(name) { const request = {}; queueMicrotask(() => { const fresh = !databases.has(name), database = databases.get(name) ?? new Database(); databases.set(name, database); request.result = database; if (fresh) request.onupgradeneeded?.(); request.onsuccess?.(); }); return request; } };
}
async function withIndexedDb(run) { const previous = Object.getOwnPropertyDescriptor(globalThis, "indexedDB"), port = indexedDbPort(); Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: port }); try { await run(port); } finally { if (previous) Object.defineProperty(globalThis, "indexedDB", previous); else delete globalThis.indexedDB; } }

test("FSA/OPFS selection CAS admits one of two concurrent old-owner updates and preserves unknown record fields", async () => withIndexedDb(async port => {
  const first = new IndexedDbVaultStore("owned-fsa"), second = new IndexedDbVaultStore("owned-fsa"), original = { id: "vault", name: "Vault", handle: { synthetic: true }, openedAt: 1, configDir: ".obsidian", configurationOwner: "old", future: { keep: ["λ", true] } };
  await first.put(original);
  const results = await Promise.all([first.compareAndPut({ ...original, configDir: ".a", configurationOwner: "a" }, "old"), second.compareAndPut({ ...original, configDir: ".b", configurationOwner: "b" }, "old")]);
  assert.deepEqual(results, [true, false]); const [record] = await second.list(); assert.equal(record.configDir, ".a"); assert.equal(record.configurationOwner, "a"); assert.deepEqual(record.future, original.future);
  port.databases.get("owned-fsa").abortNextPut = true;
  await assert.rejects(first.compareAndPut({ ...record, configDir: ".failed", configurationOwner: "failed" }, "a"), /cannot save|interrupted/i);
  assert.deepEqual(await second.list(), [record]);
}));

test("GitHub local selection CAS is atomic, rejects a retired owner and retains the prior record on transaction abort", async () => withIndexedDb(async port => {
  const first = new IndexedDbGitHubCache("owned-github"), second = new IndexedDbGitHubCache("owned-github"), key = "configuration-directory:synthetic", original = { configDir: ".obsidian", configurationOwner: "old", future: { keep: "Ω" } };
  await first.put(key, original);
  assert.deepEqual(await Promise.all([first.compareAndPut(key, { ...original, configDir: ".a", configurationOwner: "a" }, "old"), second.compareAndPut(key, { ...original, configDir: ".b", configurationOwner: "b" }, "old")]), [true, false]);
  const record = await second.get(key); assert.equal(record.configDir, ".a"); assert.equal(record.configurationOwner, "a"); assert.deepEqual(record.future, original.future);
  assert.equal(await first.compareAndPut(key, original, "old"), false); assert.deepEqual(await second.get(key), record);
  port.databases.get("owned-github").abortNextPut = true;
  await assert.rejects(first.compareAndPut(key, { ...record, configDir: ".failed", configurationOwner: "failed" }, "a"), /could not be saved/i); assert.deepEqual(await second.get(key), record);
}));

test("an aborted browser selection reports recovery guidance even before IndexedDB supplies a transaction error", async () => withIndexedDb(async port => {
  const store = new IndexedDbVaultStore("owned-abort-message"), original = { id: "vault", name: "Vault", handle: { synthetic: true }, openedAt: 1, configDir: ".obsidian", configurationOwner: "old" };
  await store.put(original);
  const database = port.databases.get("owned-abort-message"); database.abortNextPut = true; database.omitNextTransactionError = true;
  await assert.rejects(store.compareAndPut({ ...original, configDir: ".alternate", configurationOwner: "new" }, "old"), error => {
    assert.match(error.message, /cannot save|interrupted/i); assert.match(error.message, /storage|prior.*selection/i); assert.doesNotMatch(error.message, /undefined|null/); return true;
  });
  assert.deepEqual(await store.list(), [original]);
}));
