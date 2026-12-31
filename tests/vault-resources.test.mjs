import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { Script, createContext } from "node:vm";
import { MessageChannel } from "node:worker_threads";
import { build } from "esbuild";
import { root } from "./host.mjs";

const BASE = "https://example.test/notes/", PROTOCOL = "slopsidian-resources/1";
let directory, bundle, workerSource;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/resource-tests-"));
  const file = join(directory, "api.js");
  await build({ stdin: { contents: 'export { initializeVaultResources } from "./client/vault-resources"; export { Vault } from "./client/vault"; export { configureVaultSource } from "./client/contracts";', resolveDir: root }, outfile: file, bundle: true, external: ["electron"], platform: "browser", format: "iife", globalName: "api", logLevel: "silent" });
  bundle = await readFile(file, "utf8");
  workerSource = await readFile(join(root, "src/RonSijm.Slopsidian.Web/wwwroot/service-worker.js"), "utf8");
});
after(async () => { if (directory) await rm(directory, { recursive: true }); });

function worker({ pointer, location = BASE + "service-worker.js?resources=1", clients = new Map(), handle } = {}) {
  const listeners = {}, network = [];
  const context = createContext({ URL, URLSearchParams, Headers, Response, ArrayBuffer, Uint8Array, TextEncoder, MessageChannel, setTimeout, clearTimeout, crypto: globalThis.crypto,
    caches: { has: async () => pointer !== undefined, open: async () => ({ match: async () => pointer instanceof Error ? { json: async () => { throw pointer; } } : pointer === undefined ? undefined : new Response(JSON.stringify(pointer)) }) },
    self: { location: new URL(location), registration: { scope: BASE }, skipWaiting: () => { listeners.skipped = true; },
      clients: { get: async id => clients.get(id), matchAll: async () => [...clients.values()], claim: async () => {} },
      addEventListener: (type, listener) => { listeners[type] = listener; } },
    fetch: async request => { network.push(request.url); return new Response("network"); },
  });
  new Script(workerSource).runInContext(context);
  const dispatch = async (url, options = {}) => {
    let response;
    listeners.fetch({ request: new Request(url, options), respondWith: value => { response = value; } });
    return response ? await response : null;
  };
  const register = (owner, client) => new Promise(resolve => {
    const channel = new MessageChannel(); channel.port1.onmessage = event => { channel.port1.close(); resolve(event.data); };
    listeners.message({ data: { protocol: PROTOCOL, kind: "register", owner }, source: client, ports: [channel.port2], waitUntil: promise => promise });
  });
  const install = async () => { let task; listeners.install({ waitUntil: value => { task = value; } }); await task; };
  if (handle) handle.current = { listeners, dispatch };
  return { listeners, dispatch, register, install, network, context };
}

async function fixture({ controllerState = "activated" } = {}) {
  const callbacks = new Map(), clients = new Map(), handle = {}, requests = [], files = new Map();
  const entry = (path, bytes) => ({ path, name: path.split("/").at(-1), basename: "resource", extension: path.split(".").at(-1), stat: { ctime: 0, mtime: 1, size: bytes.length } });
  const put = (path, text) => { const bytes = Buffer.from(text); files.set(path, { bytes, file: entry(path, bytes) }); };
  put(".hidden/Ω #%.png", "0123456789"); put("Image.png", "image bytes"); put("evil.html", "<script>globalThis.bad = true</script>"); put("vector.svg", '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
  const container = { controller: { scriptURL: BASE + "service-worker.js?resources=1", state: controllerState, postMessage(data, ports) {
    handle.current.listeners.message({ data, ports, source: client, waitUntil: promise => promise });
  } }, getRegistration: async () => undefined, register: async () => ({ scope: BASE }),
    addEventListener: (name, callback) => { if (!callbacks.has(name)) callbacks.set(name, new Set()); callbacks.get(name).add(callback); },
    removeEventListener: (name, callback) => callbacks.get(name)?.delete(callback) };
  const dispatchPage = (data, ports) => { for (const callback of callbacks.get("message") ?? []) callback({ data, ports, source: container.controller }); };
  const client = { id: "page-one", type: "window", url: BASE, postMessage: dispatchPage }; clients.set(client.id, client);
  let hostRoot = "C:\\owned-resource-vault", gate = null, afterRead = null;
  const source = worker({ clients, handle }); await source.install();
  const context = createContext({ URL, URLSearchParams, ArrayBuffer, Uint8Array, TextEncoder, TextDecoder, MessageChannel, setTimeout, clearTimeout, crypto: globalThis.crypto,
    atob, btoa, isSecureContext: true, document: { baseURI: BASE }, navigator: { serviceWorker: container },
    fetch: async input => {
      const url = new URL(input, BASE), path = url.searchParams.get("path"); requests.push({ path, endpoint: url.pathname, root: url.searchParams.get("root") });
      if (gate) await gate;
      if (url.searchParams.get("root") !== hostRoot) return new Response(JSON.stringify({ error: "Different root." }), { status: 409 });
      const item = files.get(path); if (!item) return new Response(JSON.stringify({ error: "Missing file." }), { status: 404 });
      if (afterRead) afterRead();
      return Response.json({ root: hostRoot, file: item.file, base64: item.bytes.toString("base64") });
    } });
  new Script(bundle).runInContext(context);
  await context.api.initializeVaultResources();
  const vault = new context.api.Vault(async () => {});
  const snapshot = () => ({ root: hostRoot, name: "Owned fixture", files: [...files].filter(([path]) => !path.startsWith(".")).map(([, item]) => item.file), plugins: [] });
  vault.setSnapshot(snapshot());
  return { source, context, container, clients, handle, vault, requests, files, put, snapshot,
    setGate: value => { gate = value; }, setAfterRead: value => { afterRead = value; }, setRoot: value => { hostRoot = value; },
    url: path => vault.adapter.getResourcePath(path), fetch: (url, options) => handle.current.dispatch(url, options),
    restart: () => worker({ clients, handle }) };
}

test("resource worker admission preserves exact offline adoption requirements, including resource-only installs", async () => {
  const fresh = worker(); await fresh.install(); assert.equal(fresh.listeners.skipped, true);
  await assert.rejects(worker({ location: BASE + "service-worker.js" }).install, /does not name/);
  await assert.rejects(worker({ pointer: { format: 1, version: "a".repeat(32), workerBuild: "b".repeat(32), basePath: "/notes/" } }).install, /does not name/);
  await assert.rejects(worker({ pointer: new Error("corrupt pointer") }).install, /corrupt pointer/);
  assert.equal(await fresh.dispatch("https://other.test/notes/__slopsidian_vault_resource"), null);
  assert.equal(await fresh.dispatch("https://example.test/another/__slopsidian_vault_resource"), null);
  assert.equal(await fresh.dispatch(BASE + "api/file"), null, "Native API requests bypass the shell broker.");
});

test("adapter and Vault resource URLs read unprefetched hidden bytes, retain filename characters, and never cache file contents", async () => {
  const f = await fixture(), url = f.url(".hidden/Ω #%.png");
  assert.equal(f.requests.length, 0, "The synchronous getter does not schedule or prefetch file reads.");
  const response = await f.fetch(url); assert.equal(response.status, 200); assert.equal(await response.text(), "0123456789");
  assert.equal(response.headers.get("Content-Type"), "image/png"); assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(f.requests.map(item => item.path), [".hidden/Ω #%.png"]);
  assert.equal(f.vault.getResourcePath(f.vault.getFileByPath("Image.png")), f.url("Image.png"));
  f.put(".hidden/Ω #%.png", "changed bytes"); const changed = await f.fetch(url);
  assert.equal(await changed.text(), "changed bytes"); assert.notEqual(changed.headers.get("ETag"), response.headers.get("ETag"));
  assert.equal((await f.fetch(f.url("missing.png"))).status, 404);
});

test("resource setup accepts a claimed controller while its activate event is still finishing", async () => {
  const f = await fixture({ controllerState: "activating" });
  assert.equal(await (await f.fetch(f.url("Image.png"))).text(), "image bytes");
});

test("resource responses support media ranges, suffixes, HEAD and version conditionals against exact current bytes", async () => {
  const f = await fixture(), url = f.url(".hidden/Ω #%.png"), full = await f.fetch(url), etag = full.headers.get("ETag");
  for (const [range, text, contentRange] of [["bytes=2-5", "2345", "bytes 2-5/10"], ["bytes=7-", "789", "bytes 7-9/10"], ["bytes=-3", "789", "bytes 7-9/10"], ["bytes=8-99", "89", "bytes 8-9/10"]]) {
    const response = await f.fetch(url, { headers: { Range: range } }); assert.equal(response.status, 206); assert.equal(await response.text(), text); assert.equal(response.headers.get("Content-Range"), contentRange); assert.equal(response.headers.get("Content-Length"), String(text.length));
  }
  for (const range of ["bytes=10-", "bytes=4-2", "bytes=-0", "bytes=-", "bytes=0-1,4-5", "bytes=9007199254740993-"]) {
    const response = await f.fetch(url, { headers: { Range: range } }); assert.equal(response.status, 416, range); assert.equal(response.headers.get("Content-Range"), "bytes */10");
  }
  const head = await f.fetch(url, { method: "HEAD" }); assert.equal(head.status, 200); assert.equal(head.headers.get("Content-Length"), "10"); assert.equal(await head.text(), "");
  assert.equal((await f.fetch(url, { headers: { "If-None-Match": etag } })).status, 304);
  const stale = await f.fetch(url, { headers: { Range: "bytes=2-4", "If-Range": '"outdated"' } }); assert.equal(stale.status, 200); assert.equal(await stale.text(), "0123456789");
  f.put("empty.wav", ""); const empty = await f.fetch(f.url("empty.wav"), { headers: { Range: "bytes=0-" } }); assert.equal(empty.status, 416);
});

test("resource capabilities retire on root, same-root reopen and provider changes, including in-flight reads", async () => {
  const f = await fixture(), old = f.url("Image.png"); f.vault.resources.invalidate();
  assert.equal((await f.fetch(old)).status, 410); assert.notEqual(f.url("Image.png"), old);
  const sourceOld = f.url("Image.png"); f.context.api.configureVaultSource(null); assert.equal((await f.fetch(sourceOld)).status, 410);
  const pending = f.url("Image.png"); f.setAfterRead(() => f.vault.resources.invalidate()); assert.equal((await f.fetch(pending)).status, 410);
  f.setAfterRead(null); const changed = f.url("Image.png"), priorFile = f.vault.getFileByPath("Image.png");
  f.setRoot("C:\\different-owned-vault"); f.vault.setSnapshot(f.snapshot()); assert.equal((await f.fetch(changed)).status, 410);
  assert.throws(() => f.vault.getResourcePath(priorFile), /no longer belongs/);
});

test("resource worker restart rediscovers only the owning live application page, including use by another window", async () => {
  const f = await fixture(), url = f.url("Image.png");
  f.clients.set("other", { id: "other", type: "window", url: BASE + "mermaid-frame.html", postMessage() { throw new Error("A non-application frame must not receive resource discovery."); } });
  f.restart(); assert.equal(await (await f.fetch(url)).text(), "image bytes");
  f.clients.delete("page-one"); f.restart(); assert.equal((await f.fetch(url)).status, 410);
});

test("resource selection preflight blocks unload-time URLs and retires old capabilities even when selection is cancelled", async () => {
  const f = await fixture(), old = f.url("Image.png"); f.vault.resources.suspend();
  assert.throws(() => f.url("Image.png"), /selection is changing/);
  assert.equal((await f.fetch(old)).status, 410);
  f.vault.resources.resume(); assert.notEqual(f.url("Image.png"), old);
  assert.equal((await f.fetch(old)).status, 410);
});

test("resource URLs reject traversal, malformed Unicode, forged parameters and owner replacement; untrusted documents cannot execute", async () => {
  const f = await fixture();
  for (const path of ["../escape", "a/../escape", "a/./bad", "C:/absolute", "a/CON", "a/bad.", "\uD800.png", "a\0bad"]) assert.throws(() => f.url(path));
  const valid = f.url("Image.png"), forged = new URL(valid); forged.pathname = forged.pathname.replace(/Image.png$/, "%2e%2e%2fescape");
  assert.equal((await f.fetch(forged.href)).status, 400);
  forged.pathname = forged.pathname.replace(/\/__slopsidian_vault_resource\/[^/]+\//, "/__slopsidian_vault_resource/invalid-owner/"); assert.equal((await f.fetch(forged.href)).status, 400);
  const owner = new URL(valid).pathname.split("/")[3];
  const rejected = await f.source.register(owner, { id: "another-page", type: "window", url: BASE }); assert.equal(rejected.ok, false);
  assert.equal((await f.fetch(valid, { method: "POST" })).status, 405);
  for (const path of ["evil.html", "vector.svg"]) {
    const response = await f.fetch(f.url(path)); assert.equal(response.status, 200);
    assert.match(response.headers.get("Content-Security-Policy"), /sandbox;.*script-src 'none'/);
    assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff"); assert.equal(response.headers.get("Cross-Origin-Resource-Policy"), "same-origin");
    if (path.endsWith("html")) { assert.equal(response.headers.get("Content-Type"), "application/octet-stream"); assert.equal(response.headers.get("Content-Disposition"), "attachment"); }
  }
});

test("resource URL directories retain relative CSS and embedded asset resolution with escaped names and cache-busting queries", async () => {
  const f = await fixture();
  f.put(".hidden/themes/dark.css", ".resource { background-image:url('../Ω #%.png'); }");
  const css = f.url(".hidden/themes/dark.css"), image = new URL("../%CE%A9%20%23%25.png?mtime=2", css).href;
  assert.equal(await (await f.fetch(image)).text(), "0123456789");
  assert.equal((await f.fetch(css)).headers.get("Content-Type"), "text/css; charset=utf-8");
});

test("read-only vault resources use their selected provider's binary transport and reject selection changes during the read", async () => {
  const f = await fixture(), calls = [];
  let providerChanged = false;
  f.context.api.configureVaultSource({ request: async path => {
    calls.push(path); if (providerChanged) f.context.api.configureVaultSource(null);
    return { status: 200, value: { root: "github-vault:owned", file: f.files.get("Image.png").file, base64: Buffer.from("image bytes").toString("base64") } };
  } });
  f.vault.setSnapshot({ ...f.snapshot(), root: "github-vault:owned", readOnly: true });
  assert.equal(await (await f.fetch(f.url("Image.png"))).text(), "image bytes"); assert.match(calls[0], /^\/api\/binary\?/); assert.equal(f.requests.length, 0);
  providerChanged = true; assert.equal((await f.fetch(f.url("Image.png"))).status, 410);
});

test("resource request admission bounds active reads and the queue without dropping completed byte acknowledgements", async () => {
  const f = await fixture(), url = f.url("Image.png"); let release;
  f.setGate(new Promise(resolve => { release = resolve; }));
  const requests = Array.from({ length: 19 }, () => f.fetch(url));
  await new Promise(resolve => setTimeout(resolve, 30)); assert.equal(f.requests.length, 2);
  release(); const responses = await Promise.all(requests);
  assert.equal(responses.filter(response => response.status === 200).length, 16); assert.equal(responses.filter(response => response.status === 429).length, 3);
  for (const response of responses.filter(response => response.status === 200)) assert.equal(await response.text(), "image bytes");
});
