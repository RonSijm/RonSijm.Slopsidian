import { getVaultSourceEpoch, HostError, requestJson, type FileEntry } from "./contracts";
import { decodeBinary } from "./binary";
import { adapterFullPath } from "./adapter-native";

const PROTOCOL = "slopsidian-resources/1";
const ENDPOINT = "__slopsidian_vault_resource";
interface Selection { root: string | null; owner: object; readOnly: boolean }
interface Mount extends Selection { token: string; epoch: number; resources: VaultResources }
interface Bridge { base: URL; owner: string; container: ServiceWorkerContainer }
let bridge: Bridge | null = null;
let initializing: Promise<void> | null = null;
const mounts = new Map<string, Mount>();
let reads = 0;

function knownWorker(worker: ServiceWorker | null, base: URL): worker is ServiceWorker {
  if (!worker) { return false; }
  const url = new URL(worker.scriptURL);
  return url.origin === base.origin && url.pathname === new URL("service-worker.js", base).pathname;
}
function exchange(worker: ServiceWorker, message: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const finish = (error?: Error, value?: unknown): void => { clearTimeout(timer); channel.port1.close(); error ? reject(error) : resolve(value); };
    const timer = setTimeout(() => finish(new Error("The resource worker did not answer.")), 5000);
    channel.port1.onmessage = event => finish(undefined, event.data);
    channel.port1.onmessageerror = () => finish(new Error("Invalid resource worker response."));
    try { worker.postMessage(message, [channel.port2]); } catch (error) { finish(error as Error); }
  });
}
async function controllingWorker(container: ServiceWorkerContainer, registration: ServiceWorkerRegistration, base: URL): Promise<ServiceWorker> {
  if (registration.scope !== base.href) { throw new Error("The resource worker has a different application scope."); }
  // clients.claim() can publish controllerchange during the worker's activate event. There is no second
  // controllerchange when its state later becomes activated; an already controlling worker can answer messages.
  if (knownWorker(container.controller, base)) { return container.controller; }
  return new Promise((resolve, reject) => {
    const finish = (error?: Error): void => {
      clearTimeout(timer); container.removeEventListener("controllerchange", changed);
      error ? reject(error) : resolve(container.controller!);
    };
    const changed = (): void => { if (knownWorker(container.controller, base)) { finish(); } };
    const timer = setTimeout(() => finish(new Error("The resource worker did not take control of this page.")), 5000);
    container.addEventListener("controllerchange", changed); changed();
  });
}

/** Install the same verified worker used by the optional offline shell. Failure leaves editing available. */
export function initializeVaultResources(): Promise<void> {
  return initializing ??= (async () => {
    if (!navigator.serviceWorker || !globalThis.isSecureContext) { return; }
    const container = navigator.serviceWorker, base = new URL(document.baseURI), owner = crypto.randomUUID();
    // A broad parent application's worker must never be replaced by this application.
    const existing = await container.getRegistration(base.href);
    if (existing && existing.scope !== base.href) { return; }
    const registration = await container.register(new URL("service-worker.js?resources=1", base).href, { scope: base.pathname, updateViaCache: "none" });
    const worker = await controllingWorker(container, registration, base);
    const register = async (target: ServiceWorker): Promise<void> => {
      const answer = await exchange(target, { protocol: PROTOCOL, kind: "register", owner }) as { protocol?: unknown; ok?: unknown };
      if (answer?.protocol !== PROTOCOL || answer.ok !== true || container.controller !== target) { throw new Error("This service worker does not support vault resources."); }
      bridge = { base, owner, container };
    };
    container.addEventListener("message", event => {
      const data = event.data, port = event.ports[0];
      if (event.source !== container.controller || !knownWorker(container.controller, base) || !port
        || data?.protocol !== PROTOCOL) { return; }
      if (data.kind === "identify") { port.postMessage({ owner: data.owner === owner ? owner : null }); port.close(); return; }
      if (data.owner !== owner) { port.postMessage({ ok: false, status: 410, message: "The page that owned this resource has closed." }); port.close(); return; }
      if (data.kind !== "read") { return; }
      const mount = mounts.get(data.mount);
      const read = async (): Promise<void> => {
        if (!mount) { throw new HostError(410, "This resource belongs to a previous vault selection."); }
        if (reads >= 2) { throw new HostError(429, "Too many vault resources are being read. Retry after the current reads finish."); }
        reads++;
        try {
          const bytes = await mount.resources.read(mount, data.path);
          port.postMessage({ ok: true, bytes }, [bytes]);
        } finally { reads--; }
      };
      void read().catch(error => {
        try { port.postMessage({ ok: false, status: error instanceof HostError ? error.status : 500, message: String(error instanceof Error ? error.message : error).slice(0, 512) }); } catch { /* The requester can close or time out independently. */ }
      }).finally(() => port.close());
    });
    container.addEventListener("controllerchange", () => {
      bridge = null;
      const current = container.controller;
      if (knownWorker(current, base)) { void register(current).catch(() => { bridge = null; }); }
    });
    try { await register(worker); }
    catch (error) {
      if (knownWorker(container.controller, base) && container.controller !== worker) { await register(container.controller); }
      else { throw error; }
    }
  })().catch(() => { bridge = null; });
}

/** One synchronous URL namespace per actual vault selection, never an asynchronously populated blob cache. */
export class VaultResources {
  private mount: Mount | null = null;
  private suspended = false;
  constructor(private readonly selection: () => Selection) {}
  suspend(): void { this.suspended = true; this.invalidate(); }
  resume(): void { this.suspended = false; }
  invalidate(): void {
    if (this.mount) { mounts.delete(this.mount.token); this.mount = null; }
  }
  path(path: string): string {
    if (this.suspended) { throw new HostError(410, "Vault resource URLs are unavailable while the vault selection is changing."); }
    if (!bridge) { throw new Error("Vault resource URLs require an active application service worker in a secure browser context. Reload after preparing or updating the offline app if its older worker is active."); }
    validatePath(path);
    const current = this.selection(), epoch = getVaultSourceEpoch();
    if (!current.root) { throw new Error("Open a vault before requesting a resource URL."); }
    if (this.mount && (this.mount.root !== current.root || this.mount.owner !== current.owner || this.mount.readOnly !== current.readOnly || this.mount.epoch !== epoch)) { this.invalidate(); }
    if (!this.mount) {
      this.mount = { ...current, epoch, token: crypto.randomUUID(), resources: this };
      mounts.set(this.mount.token, this.mount);
    }
    // Keep the actual directory structure in the URL so CSS, SVG and media references resolve relative assets correctly.
    const url = new URL(ENDPOINT + "/" + bridge.owner + "/" + this.mount.token + "/" + (path === "/" ? "" : path.split("/").map(encodeURIComponent).join("/")), bridge.base);
    return url.href;
  }
  private current(mount: Mount): void {
    const current = this.selection();
    if (this.suspended || this.mount !== mount || mounts.get(mount.token) !== mount || current.root !== mount.root || current.owner !== mount.owner
      || current.readOnly !== mount.readOnly || getVaultSourceEpoch() !== mount.epoch) { throw new HostError(410, "This resource belongs to a previous vault selection."); }
  }
  async read(mount: Mount, path: string): Promise<ArrayBuffer> {
    validatePath(path); this.current(mount);
    // Repository providers own their read-only binary API, including their cache-only network policy.
    const endpoint = mount.readOnly ? "/api/binary" : "/api/adapter/file";
    const file = await requestJson<{ root: string; file: FileEntry; base64: string }>(endpoint + "?" + new URLSearchParams({ root: mount.root!, path }));
    this.current(mount);
    const bytes = decodeBinary(file.base64);
    if (file.root !== mount.root || file.file?.path !== path || file.file.stat.size !== bytes.length) { throw new HostError(409, "The resource read did not match the selected vault file."); }
    return bytes.buffer;
  }
}

function validatePath(path: string): void {
  if (typeof path !== "string" || path.length > 4096 || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(path)) { throw new HostError(400, "Use a valid Unicode vault resource path up to 4096 characters."); }
  try { adapterFullPath("/", path); } catch { throw new HostError(400, "Use a relative vault resource path without traversal or reserved segments."); }
}
