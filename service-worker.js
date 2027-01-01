// Serves the one adopted offline shell set and brokers scoped vault resources to their owning application page.
// It never stores vault bytes or writes caches, and never intercepts cross-origin traffic or another app's scope.
// Publishing stamps WORKER_BUILD with the hash of this source; the adopted set records the build it was prepared for.
const WORKER_BUILD = "475e3a0c21719c3bf19c315cea910c76";
const PREFIX = "slopsidian-shell:";
const META = "slopsidian-shell-meta";
const VERSION = /^[a-f0-9]{32}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const manifests = new Map();
const RESOURCE_PROTOCOL = "slopsidian-resources/1";
const RESOURCE_PATH = "__slopsidian_vault_resource";
const TOKEN = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const owners = new Map();
const resourceQueue = [];
let activeResources = 0;

function applicationClient(client) {
  if (!client || client.type !== "window") { return false; }
  const url = new URL(client.url), scope = scopeUrl();
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) { return false; }
  const path = url.pathname.slice(scope.pathname.length);
  return path === "" || path === "index.html" || path.startsWith("remote-vault/");
}
function ask(client, message, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const finish = (error, value) => { clearTimeout(timer); channel.port1.close(); error ? reject(error) : resolve(value); };
    const timer = setTimeout(() => finish(new Error("The owning vault page did not answer.")), timeoutMs);
    channel.port1.onmessage = event => finish(null, event.data);
    channel.port1.onmessageerror = () => finish(new Error("The vault page returned an unreadable resource."));
    try { client.postMessage(message, [channel.port2]); } catch (error) { finish(error); }
  });
}
self.addEventListener("message", event => {
  const data = event.data, port = event.ports[0];
  if (data?.protocol !== RESOURCE_PROTOCOL || data.kind !== "register" || !TOKEN.test(data.owner) || !port || !applicationClient(event.source)) { return; }
  event.waitUntil((async () => {
    const known = owners.get(data.owner);
    if (known && known !== event.source.id) { port.postMessage({ protocol: RESOURCE_PROTOCOL, ok: false }); port.close(); return; }
    if (owners.size >= 64 && !known) {
      const live = new Set((await self.clients.matchAll({ type: "window" })).map(client => client.id));
      for (const [owner, id] of owners) { if (!live.has(id)) { owners.delete(owner); } }
    }
    if (owners.size >= 64 && !owners.has(data.owner)) { port.postMessage({ protocol: RESOURCE_PROTOCOL, ok: false }); port.close(); return; }
    owners.set(data.owner, event.source.id);
    port.postMessage({ protocol: RESOURCE_PROTOCOL, ok: true }); port.close();
  })());
});

async function resourceOwner(owner) {
  const id = owners.get(owner);
  if (id) {
    const client = await self.clients.get(id);
    if (applicationClient(client)) { return client; }
    owners.delete(owner);
  }
  // Service workers can be stopped between requests. Rediscover a live owner without persisting capabilities or vault bytes.
  const clients = (await self.clients.matchAll({ type: "window" })).filter(applicationClient).slice(0, 64);
  const client = await Promise.any(clients.map(async client => {
    const answer = await ask(client, { protocol: RESOURCE_PROTOCOL, kind: "identify", owner }, 750);
    if (answer?.owner !== owner) { throw new Error("Different resource owner."); }
    return client;
  })).catch(() => null);
  if (client && owners.size < 64) { owners.set(owner, client.id); }
  return client;
}
function resourceError(status, message) {
  return new Response(message, { status, headers: resourceHeaders("text/plain; charset=utf-8") });
}
function resourceHeaders(type) {
  return new Headers({
    "Content-Type": type, "Cache-Control": "no-store", "Accept-Ranges": "bytes", "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin", "Referrer-Policy": "no-referrer",
    // Even an SVG opened as a document is untrusted vault data, never same-origin application code.
    "Content-Security-Policy": "sandbox; default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  });
}
function resourceType(path) {
  const extension = path.split(".").at(-1).toLowerCase();
  const types = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", bmp: "image/bmp", ico: "image/x-icon",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", m4a: "audio/mp4", flac: "audio/flac", mp4: "video/mp4", webm: "video/webm", ogv: "video/ogg", mov: "video/quicktime",
    woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", css: "text/css; charset=utf-8", pdf: "application/pdf", txt: "text/plain; charset=utf-8", md: "text/plain; charset=utf-8" };
  return Object.hasOwn(types, extension) ? types[extension] : "application/octet-stream";
}
function resourceRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || (!match[1] && !match[2]) || size === 0) { return null; }
  const first = match[1] ? Number(match[1]) : null, last = match[2] ? Number(match[2]) : null;
  if ((first !== null && !Number.isSafeInteger(first)) || (last !== null && !Number.isSafeInteger(last))) { return null; }
  if (first === null) { return last > 0 ? [Math.max(0, size - last), size - 1] : null; }
  if (first >= size || last !== null && last < first) { return null; }
  return [first, last === null ? size - 1 : Math.min(size - 1, last)];
}
async function vaultResource(request) {
  const url = new URL(request.url), parts = url.pathname.slice(scopeUrl().pathname.length).split("/"), owner = parts[1], mount = parts[2];
  let path;
  try {
    const segments = parts.slice(3).map(segment => decodeURIComponent(segment));
    if (segments.some(segment => /[\\/]/.test(segment))) { return resourceError(400, "Invalid vault resource path segment."); }
    path = segments.join("/") || "/";
  } catch { return resourceError(400, "Invalid vault resource path encoding."); }
  if (!TOKEN.test(owner) || !TOKEN.test(mount) || parts.length < 4 || path.length > 4096) {
    return resourceError(400, "Invalid vault resource URL.");
  }
  const client = await resourceOwner(owner);
  if (!client) { return resourceError(410, "The application page that owned this resource has closed."); }
  const answer = await ask(client, { protocol: RESOURCE_PROTOCOL, kind: "read", owner, mount, path });
  if (answer?.ok !== true) { return resourceError([400, 403, 404, 409, 410, 413, 429, 501].includes(answer?.status) ? answer.status : 500, typeof answer?.message === "string" ? answer.message.slice(0, 512) : "The vault resource could not be read."); }
  if (!(answer.bytes instanceof ArrayBuffer) || answer.bytes.byteLength > 16 * 1024 * 1024) { return resourceError(413, "Vault resources must be at most 16 MiB."); }
  const bytes = answer.bytes, headers = resourceHeaders(resourceType(path));
  const etag = '"' + hex(await crypto.subtle.digest("SHA-256", bytes)) + '"';
  headers.set("ETag", etag);
  if (request.headers.get("If-None-Match")?.split(/\s*,\s*/).includes(etag)) { return new Response(null, { status: 304, headers }); }
  const range = request.headers.get("Range"), ifRange = request.headers.get("If-Range");
  if (range && (!ifRange || ifRange === etag)) {
    const selected = resourceRange(range, bytes.byteLength);
    if (!selected) { headers.set("Content-Range", `bytes */${bytes.byteLength}`); return new Response(null, { status: 416, headers }); }
    const [start, end] = selected;
    headers.set("Content-Range", `bytes ${start}-${end}/${bytes.byteLength}`); headers.set("Content-Length", String(end - start + 1));
    return new Response(request.method === "HEAD" ? null : bytes.slice(start, end + 1), { status: 206, headers });
  }
  headers.set("Content-Length", String(bytes.byteLength));
  if (headers.get("Content-Type") === "application/octet-stream") { headers.set("Content-Disposition", "attachment"); }
  return new Response(request.method === "HEAD" ? null : bytes, { status: 200, headers });
}
function pumpResources() {
  while (activeResources < 2 && resourceQueue.length) {
    const { request, resolve } = resourceQueue.shift(); activeResources++;
    vaultResource(request).catch(() => resourceError(503, "The owning vault page could not supply this resource.")).then(resolve).finally(() => { activeResources--; pumpResources(); });
  }
}
function enqueueResource(request) {
  if (activeResources + resourceQueue.length >= 16) { return Promise.resolve(resourceError(429, "Too many vault resource requests. Retry after the current reads finish.")); }
  return new Promise(resolve => { resourceQueue.push({ request, resolve }); pumpResources(); });
}

function scopeUrl() { return new URL(self.registration.scope); }
const hex = buffer => [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, "0")).join("");
// No adoption record means "never prepared" (null); a record that exists but cannot be trusted throws.
async function pointer() {
  if (!await caches.has(META)) { return null; }
  const meta = await caches.open(META);
  const response = await meta.match(new URL("__slopsidian-shell-active", self.registration.scope).href);
  if (!response) { return null; }
  const value = await response.json();
  if (value?.format !== 1 || !VERSION.test(value.version) || !VERSION.test(value.workerBuild) || value.basePath !== scopeUrl().pathname) { throw new Error("The adoption record is damaged."); }
  return value;
}
async function files(active) {
  // The stored manifest is mutable CacheStorage data: it is re-read on every request, and only the validation of identical bytes is reused.
  const cache = await caches.open(PREFIX + scopeUrl().pathname + ":" + active.version);
  const response = await cache.match(new URL("offline-manifest.json", self.registration.scope).href);
  if (!response) { throw new Error("The adopted manifest is missing."); }
  const text = await response.text();
  const memo = manifests.get(active.version);
  if (memo && memo.text === text) { return memo.known; }
  {
    const manifest = JSON.parse(text);
    if (manifest.version !== active.version || manifest.serviceWorker?.build !== active.workerBuild || !Array.isArray(manifest.files)) { throw new Error("The adopted manifest does not match its record."); }
    const lines = [`slopsidian-offline-shell/${manifest.format}\n${manifest.basePath}\n`, ...manifest.files.map(file => `${file.path}\0${file.size}\0${file.sha256}\n`), `worker\0${manifest.serviceWorker.build}\n`];
    if (manifest.basePath !== scopeUrl().pathname || hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(lines.join("")))).slice(0, 32) !== manifest.version) { throw new Error("The adopted manifest is damaged."); }
    if (!manifest.files.every(file => typeof file.path === "string" && SHA256.test(file.sha256) && Number.isSafeInteger(file.size))) { throw new Error("The adopted manifest has an invalid entry."); }
    const known = new Map(manifest.files.map(file => [file.path, file]));
    manifests.clear(); manifests.set(active.version, { text, known });
    return known;
  }
}
function unavailable(message) {
  return new Response(message, { status: 503, statusText: "Offline app file unavailable", headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
async function respond(request) {
  const url = new URL(request.url), scope = scopeUrl();
  let active;
  try { active = await pointer(); }
  catch { return unavailable("The offline adoption record is damaged, so the offline app is not served. Reconnect and prepare the offline app again."); }
  if (!active) { return fetch(request); }
  if (active.workerBuild !== WORKER_BUILD) {
    // This control code was not the one the set was prepared for; never serve it, and say so when the network is gone.
    try { return await fetch(request); } catch { return unavailable("The offline app was prepared for a different service worker build. Reconnect and prepare the offline app again."); }
  }
  let known;
  try { known = await files(active); }
  catch { return unavailable("The adopted offline manifest is missing or damaged, so the offline app is not served. Reconnect and prepare the offline app again."); }
  let path;
  try { path = decodeURIComponent(url.pathname.slice(scope.pathname.length)); } catch { return fetch(request); }
  const route = path === "" || path === "index.html" || path.startsWith("remote-vault/");
  if (route && (request.mode === "navigate" || path === "" || path === "index.html")) { path = "index.html"; }
  else if (!known.has(path)) { return fetch(request); }
  const entry = known.get(path);
  try {
    const cache = await caches.open(PREFIX + scope.pathname + ":" + active.version);
    const hit = await cache.match(new URL(path, scope).href);
    // An evicted file is never mixed with the network's possibly newer version while this version is active.
    if (!hit) { return unavailable(`The offline copy of ${path} was removed by the browser. Reconnect and prepare the offline app again.`); }
    const bytes = await hit.arrayBuffer();
    if (bytes.byteLength !== entry.size || hex(await crypto.subtle.digest("SHA-256", bytes)) !== entry.sha256) {
      return unavailable(`The offline copy of ${path} is corrupt and was not executed. Reconnect and prepare the offline app again.`);
    }
    return new Response(bytes, { status: 200, headers: hit.headers });
  } catch { return unavailable(`The offline copy of ${path} could not be read. Reconnect and prepare the offline app again.`); }
}
// A worker is admitted only while the adoption record names its own build. The page writes that record before registering, and rolls it back when
// registration fails, so a late-installing rolled-back worker rejects its own install (and becomes redundant) instead of replacing the previous one.
async function admit() {
  const active = await pointer();
  // A fresh online app may explicitly install a resource broker without adopting any offline files.
  // An existing (or damaged) adoption record still has exactly the original build and integrity requirements.
  const resourcesOnly = new URL(self.location.href).searchParams.get("resources") === "1";
  if (active ? active.workerBuild !== WORKER_BUILD : !resourcesOnly) { throw new Error("The adoption record does not name this service worker build, so it was not installed."); }
  self.skipWaiting();
}
self.addEventListener("install", event => { event.waitUntil(admit()); });
self.addEventListener("activate", event => { event.waitUntil(self.clients.claim()); });
self.addEventListener("fetch", event => {
  const request = event.request, url = new URL(request.url), scope = scopeUrl();
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) { return; }
  const path = url.pathname.slice(scope.pathname.length);
  if (path === RESOURCE_PATH || path.startsWith(RESOURCE_PATH + "/")) {
    event.respondWith(request.method === "GET" || request.method === "HEAD" ? enqueueResource(request) : Promise.resolve(resourceError(405, "Vault resources support GET and HEAD only."))); return;
  }
  if (request.method !== "GET") { return; }
  if (path.startsWith("api/")) { return; }
  if (path === "offline-manifest.json" || path === "service-worker.js") { return; }
  // Preparation downloads must reach the network (and be hash-verified by the page); otherwise repair and update would be answered from the old set.
  if (request.headers?.get("X-Slopsidian-Shell-Prepare") === "1") { return; }
  event.respondWith(respond(request));
});
