import { getBrowserHost } from "./contracts";
import { Events } from "./events";

export const SECRET_ID = /^[a-z0-9-]+$/;
export const MAX_SECRET_ID = 64;
export const LEGACY_SECRET_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_LEGACY_SECRET_ID = 128;
export const MAX_SECRET_BYTES = 64 * 1024;
export type SecretOperation = "status" | "get" | "peek" | "set" | "save" | "list" | "list-metadata" | "remove" | "delete" | "last-access";
export interface SecretMetadata { id: string; lastAccess: number | null }

export interface SecretStorageStatus { available: boolean; protection: "os-encrypted" | "unavailable"; backend: string | null }

/** Synchronous request channel to an operating-system-protected secret store. */
export interface SecretTransport { request(operation: SecretOperation, id?: string, secret?: string, existingId?: string): unknown }

export class SecretStorageUnavailableError extends Error {
  constructor(message = "SecretStorage is unavailable in this host: durable operating-system-protected secret storage requires the desktop application. No secret was read or written.") {
    super(message);
    this.name = "SecretStorageUnavailableError";
  }
}

function desktopTransport(): SecretTransport | null {
  if (getBrowserHost() || typeof require !== "function") { return null; }
  const { ipcRenderer }: { ipcRenderer: import("electron").IpcRenderer } = require("electron");
  return { request: (operation, id, secret, existingId) => ipcRenderer.sendSync("vault:secret-storage", operation, id, secret, existingId) };
}

function validNewId(id: unknown): id is string { return typeof id === "string" && id.length <= MAX_SECRET_ID && SECRET_ID.test(id); }
function legacyId(id: string): boolean { return id.length > MAX_SECRET_ID && id.length <= MAX_LEGACY_SECRET_ID && LEGACY_SECRET_ID.test(id); }
function checkId(id: unknown): asserts id is string {
  if (!validNewId(id) && !(typeof id === "string" && legacyId(id))) { throw new Error("A secret ID must use lowercase letters, numbers or dashes and be at most 64 characters. Existing legacy IDs remain accessible."); }
}
function checkSecret(secret: unknown): asserts secret is string {
  if (typeof secret !== "string") { throw new Error("A secret must be a string."); }
  if (new TextEncoder().encode(secret).length > MAX_SECRET_BYTES) { throw new Error("A secret may be at most 64 KiB."); }
}
function validTimestamp(value: unknown): value is number | null { return value === null || typeof value === "number" && Number.isSafeInteger(value) && value >= 0; }

export class SecretStorage extends Events {
  constructor(private readonly resolveTransport: () => SecretTransport | null = desktopTransport) { super(); }

  private call(operation: SecretOperation, id?: string, secret?: string, existingId?: string): unknown {
    const transport = this.resolveTransport();
    if (!transport) { throw new SecretStorageUnavailableError(); }
    const result: unknown = transport.request(operation, id, secret, existingId);
    if (!result || typeof result !== "object" || typeof (result as { ok?: unknown }).ok !== "boolean") { throw new Error("The desktop host returned an invalid secret storage response."); }
    const response = result as { ok: boolean; error?: unknown; value?: unknown };
    if (!response.ok) { throw new Error(typeof response.error === "string" ? response.error : "The desktop host could not access secret storage."); }
    return response.value;
  }

  /** Non-native capability report; never reads or returns secret values. */
  getStatus(): SecretStorageStatus {
    if (!this.resolveTransport()) { return { available: false, protection: "unavailable", backend: null }; }
    const value = this.call("status") as Partial<SecretStorageStatus> | null;
    const protectedStatus = value?.available === true && value.protection === "os-encrypted" && typeof value.backend === "string" && value.backend.length > 0;
    const unavailableStatus = value?.available === false && value.protection === "unavailable" && value.backend === null;
    if (!value || typeof value !== "object" || !protectedStatus && !unavailableStatus) { throw new Error("The desktop host returned an invalid secret storage status."); }
    return { available: value.available as boolean, protection: value.protection as SecretStorageStatus["protection"], backend: value.backend as string | null };
  }

  /** True only for an explicit, valid protected status; unavailable hosts return false and broken transports throw. */
  get available(): boolean { return this.getStatus().available; }
  isEncryptionAvailable(): boolean { return this.available; }

  /** Validation for new names; existing legacy names can still be addressed and updated. */
  validateId(id: string): boolean { return validNewId(id); }

  private changed(id: string): void { this.trigger("change", id); this.trigger("changed"); }

  setSecret(id: string, secret: string): void {
    checkId(id); checkSecret(secret);
    if (legacyId(id) && !this.listSecrets().includes(id)) { throw new Error("A new secret ID may be at most 64 characters. A removed legacy ID cannot be recreated."); }
    this.call("set", id, secret);
    this.changed(id);
  }

  /** Atomic create-only or source-bound update/rename for the Keychain form. */
  saveSecret(id: string, secret: string, existingId?: string): void {
    checkId(id); checkSecret(secret);
    if (existingId !== undefined) { checkId(existingId); }
    if (id !== existingId && !validNewId(id)) { throw new Error("A new secret ID may be at most 64 characters."); }
    this.call("save", id, secret, existingId); this.changed(id);
  }

  getSecret(id: string): string | null {
    return this.readSecret("get", id);
  }

  /** Reads a value for editing without recording it as a consumer access. */
  peekSecret(id: string): string | null { return this.readSecret("peek", id); }

  private readSecret(operation: "get" | "peek", id: string): string | null {
    checkId(id);
    const value = this.call(operation, id);
    if (value !== null && typeof value !== "string") { throw new Error("The desktop host returned an invalid secret."); }
    return value;
  }

  listSecrets(): string[] {
    const value = this.call("list");
    if (!Array.isArray(value) || value.some(id => !validNewId(id) && !(typeof id === "string" && legacyId(id))) || new Set(value).size !== value.length) { throw new Error("The desktop host returned an invalid secret list."); }
    return [...value as string[]];
  }

  /** Names and access times only; listing never reads or decrypts secret values. */
  listSecretMetadata(): SecretMetadata[] {
    const value = this.call("list-metadata");
    if (!Array.isArray(value) || value.some(row => !row || typeof row !== "object" || Array.isArray(row) || !validNewId(row.id) && !(typeof row.id === "string" && legacyId(row.id)) || !validTimestamp(row.lastAccess)) || new Set(value.map(row => row.id)).size !== value.length) { throw new Error("The desktop host returned invalid secret metadata."); }
    return value.map(row => ({ id: row.id, lastAccess: row.lastAccess }));
  }

  /** Non-native deletion used by the secret picker; setSecret keeps empty values distinct from absence. */
  removeSecret(id: string): void {
    checkId(id);
    this.call("remove", id);
    this.changed(id);
  }

  deleteSecret(id: string): boolean {
    checkId(id); const value = this.call("delete", id);
    if (typeof value !== "boolean") { throw new Error("The desktop host returned an invalid secret deletion result."); }
    if (value) { this.changed(id); }
    return value;
  }

  getLastAccess(id: string): number | null {
    checkId(id); const value = this.call("last-access", id);
    if (!validTimestamp(value)) { throw new Error("The desktop host returned an invalid secret access timestamp."); }
    return value;
  }
}
