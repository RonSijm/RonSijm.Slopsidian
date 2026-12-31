import type { WorkspaceLeaf } from "./workspace";

export interface FileStat {
  ctime: number;
  mtime: number;
  size: number;
}

export interface AdapterStat extends FileStat {
  type: "file" | "folder";
}

export interface FileEntry {
  path: string;
  name: string;
  basename: string;
  extension: string;
  stat: FileStat;
}

export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  isDesktopOnly: boolean;
  error: string | null;
  dir?: string;
  author?: string;
  authorUrl?: string;
  minAppVersion?: string;
}

export interface CommunityPluginConfiguration {
  root: string;
  version: string | null;
  enabled: string[];
  /** Present for GitHub mounts: Restricted mode is stored with the local settings overlay. */
  restricted?: boolean;
}

export interface InstalledCommunityPlugin {
  root: string;
  version: string;
  manifest: PluginManifest;
}

export interface CommunityPluginInstallRequest {
  root: string;
  version: string | null;
  manifestBase64: string;
  codeBase64: string;
  cssBase64: string | null;
}

export interface VaultSnapshot {
  root: string | null;
  configDir?: string;
  /** Opaque lease for this selection and its configuration folder. */
  configurationOwner?: string | null;
  name: string;
  files: FileEntry[];
  plugins: PluginManifest[];
  folders?: string[] | null;
  readOnly?: boolean;
  lazy?: boolean;
  indexComplete?: boolean;
}

export interface VaultDocument {
  file: FileEntry;
  content: string;
  version: string;
  hasBom?: boolean;
}

export interface VaultFileInfo {
  root: string;
  file: FileEntry;
  version: string;
}

export interface VaultFileEdit {
  path: string;
  version: string | null;
  content: string;
  create?: boolean;
}

export interface RenameVaultFileResult {
  snapshot: VaultSnapshot;
  oldPath: string;
  newPath: string;
  documents: VaultDocument[];
}

export interface TrashVaultFileResult {
  snapshot: VaultSnapshot;
  path: string;
  trashPath: string;
  documents: VaultDocument[];
}

export interface TrashVaultFolderResult {
  snapshot: VaultSnapshot;
  path: string;
  trashPath: string;
  files: string[];
}

export interface VaultTrashEntry { path: string; name: string; size: number; mtime: number; token: string }
export interface VaultTrashListing { root: string; entries: VaultTrashEntry[]; ignored: number; canRestore: boolean }
export interface VaultTrashPreview { root: string; entry: VaultTrashEntry; content: string; version: string; hasBom: boolean }
export interface VaultTrashRestoreItem { trashPath: string; newPath: string; version: string }
export interface VaultTrashRestoreReview { root: string; token: string; folder: string; items: VaultTrashRestoreItem[] }
export interface VaultTrashRestoreResult { snapshot: VaultSnapshot; trashPath: string; newPath: string; document: VaultDocument }

export interface SystemTrashVaultFileResult {
  snapshot: VaultSnapshot;
  path: string;
  recycledPath: string | null;
}

export interface SystemTrashVaultFolderResult extends SystemTrashVaultFileResult {
  files: string[];
}

export interface DeleteVaultFileResult {
  snapshot: VaultSnapshot;
  path: string;
}

export interface VaultConfigurationDocument {
  root: string;
  id: string;
  data: Record<string, unknown>;
  version: string | null;
}

export interface AppearanceStylesheet {
  root: string;
  path: string;
  content: string;
  version: string;
  size: number;
}

export interface VaultResource {
  contentType: string;
  base64: string;
}

export interface MetadataIssue {
  path: string;
  message: string;
}

export interface MetadataDocuments {
  root: string;
  revision: number;
  documents: VaultDocument[];
  errors: MetadataIssue[];
  snapshot?: VaultSnapshot;
}

export interface PluginSource {
  manifest: PluginManifest;
  code: string;
  css: string | null;
}

export interface DotNetReference {
  invokeMethodAsync(method: string, ...args: unknown[]): Promise<unknown>;
}

export interface CoreSettingField {
  key: string;
  label: string;
  type: "text" | "number" | "range" | "checkbox" | "commands" | "select";
  visible?: boolean;
  options?: string[] | null;
  minimum?: number | null;
  maximum?: number | null;
  step?: number | null;
}

export type CoreSettingValue = string | number | boolean | string[] | null;

export interface CorePluginState {
  id: string;
  name: string;
  implemented: boolean;
  configuredEnabled: boolean;
  enabled: boolean;
  settingsSupport: "implemented" | "none" | "unimplemented";
  fields: CoreSettingField[];
  settings: Record<string, unknown>;
  /** Version of the stored settings file; null when it does not exist. Required back when saving an existing file. */
  settingsVersion?: string | null;
}

export interface CorePluginSnapshot {
  root: string | null;
  plugins: CorePluginState[];
}

export class HostError extends Error {
  constructor(readonly status: number, message: string) {
    super(`Host ${status}: ${message}`);
  }
}

export function jsonNumberIdentity(value: string): string {
  const [mantissa, exponent] = value.toLowerCase().split("e");
  const decimal = mantissa.split(".")[1]?.length ?? 0;
  const digits = mantissa.replace(/^[+-]/, "").replace(".", "");
  const significant = digits.replace(/^0+|0+$/g, "");
  const trailing = digits.length - digits.replace(/0+$/, "").length;
  return significant ? `${mantissa.startsWith("-") ? "-" : ""}${significant}e${Number(exponent ?? 0) - decimal + trailing}` : "0";
}

export type MarkdownMode = "source" | "preview";
export type MarkdownEditingMode = MarkdownMode | "live-preview";

export interface ViewState {
  type: string;
  state?: Record<string, unknown> | null;
  active?: boolean;
  pinned?: boolean;
  /** Join the requested view to this live leaf's linked group after loading. Never serialized. */
  group?: WorkspaceLeaf;
}

export interface ViewStateResult {
  history: boolean;
}

export class ViewStateError extends Error {}

export function validateViewType(value: unknown): asserts value is string {
  if (typeof value !== "string" || !value.trim() || value.length > 256 || /[\x00-\x1f\x7f-\x9f]/.test(value)) {
    throw new ViewStateError("A view type must be nonempty text without control characters, at most 256 characters long.");
  }
}

export function copyViewData(value: unknown, maxDepth = 32): Record<string, unknown> {
  if (value == null) {
    return {};
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ViewStateError("View state must be a JSON object.");
  }
  const ancestors = new Set<object>();
  const visit = (entry: unknown, depth: number): void => {
    if (depth > maxDepth) {
      throw new ViewStateError(`View state must contain finite JSON values without cycles, within ${maxDepth} levels of nesting.`);
    }
    if (entry === undefined || entry === null || typeof entry === "string" || typeof entry === "boolean" || typeof entry === "number" && Number.isFinite(entry)) {
      return;
    }
    if (!entry || typeof entry !== "object" || ancestors.has(entry) || !Array.isArray(entry) && Object.getPrototypeOf(entry) !== Object.prototype && Object.getPrototypeOf(entry) !== null) {
      throw new ViewStateError(`View state must contain finite JSON values without cycles, within ${maxDepth} levels of nesting.`);
    }
    ancestors.add(entry);
    for (const child of Object.values(entry)) {
      visit(child, depth + 1);
    }
    ancestors.delete(entry);
  };
  visit(value, 0);
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

export interface LeafLayout {
  id: string;
  type: "leaf";
  state: ViewState & { pinned: boolean };
}

export interface TabsLayout {
  id: string;
  type: "tabs";
  dimension?: number;
  stacked?: boolean;
  children: LeafLayout[];
  currentTab: number;
}

export interface SplitLayout {
  id: string;
  type: "split";
  dimension?: number;
  direction: "vertical" | "horizontal";
  children: (SplitLayout | TabsLayout)[];
}

export interface WorkspaceLayout {
  version: 1;
  main: SplitLayout;
  active: string;
  left?: SidebarLayout | null;
  right?: SidebarLayout | null;
  views?: Record<string, Record<string, unknown>> | null;
}

export interface SidebarLayout {
  width: number;
  collapsed: boolean;
  root?: SplitLayout | null;
}

export interface HostResponse {
  status: number;
  value?: unknown;
  error?: string;
}

export interface HostRequestOptions { configurationOwner?: string }
export interface ConfigurationDirectoryPreparation {
  root: string;
  configDir: string;
  configurationOwner: string;
  token: string;
  exists: boolean;
}

export interface BrowserVaultChoice {
  id: string;
  name: string;
}

export interface BrowserVaultState {
  supported: boolean;
  recent: BrowserVaultChoice[];
}

export interface BrowserHostTransport {
  readonly metadataIncludesSnapshot?: boolean;
  request(path: string, method: string, body?: unknown, options?: HostRequestOptions): Promise<HostResponse>;
  chooseDirectory(purpose: "open" | "create", recentId?: string): Promise<string | null>;
  getVaultChoices(): BrowserVaultState;
}

export interface CachedVaultFile { readonly root: string; readonly file: FileEntry; readonly version: string; readonly bytes: ArrayBuffer }
/** Optional first-party capability: bytes are verified from local cache, never fetched. */
export interface CachedVaultContentSource { readonly root: string; readFile(path: string, signal?: AbortSignal): Promise<CachedVaultFile> }
export interface VaultSourceTransport {
  request(path: string, method: string, body?: unknown, options?: HostRequestOptions): Promise<HostResponse>;
  cachedContent?(): CachedVaultContentSource | null;
}
let browserHost: BrowserHostTransport | null = null;
let vaultSource: VaultSourceTransport | null = null;
let vaultSourceEpoch = 0;
let configurationScope: { root: string | null; owner?: string } = { root: null };

export function configureVaultConfiguration(root: string | null, owner?: string): void {
  if (configurationScope.root !== root || configurationScope.owner !== owner) { configurationScope = { root, owner }; }
}

function configurationRequest(path: string): boolean {
  return /^\/api\/(?:configuration|core|workspace|plugins|community-plugins|appearance|adapter|vault\/config-directory)(?:[/?]|$)/.test(path);
}

/** Select a first-party storage source without changing the platform's local-folder host. */
export function configureVaultSource(source: typeof vaultSource): void { vaultSource = source; vaultSourceEpoch++; }
/** Includes re-selection of the same provider: previously issued resource URLs must not follow a new mount. */
export function getVaultSourceEpoch(): number { return vaultSourceEpoch; }
export function getCachedVaultSource(root: string): CachedVaultContentSource | null {
  const source = vaultSource, cached = source?.cachedContent?.();
  if (cached?.root !== root) { return null; }
  return { root, readFile: async (path, signal) => {
    if (vaultSource !== source) { throw new Error("The selected cached vault provider changed."); }
    const file = await cached.readFile(path, signal);
    if (vaultSource !== source || source?.cachedContent?.()?.root !== root) { throw new Error("The selected cached vault provider changed."); }
    return file;
  } };
}

export function configureBrowserHost(transport: BrowserHostTransport): void {
  if (browserHost) {
    throw new Error("The browser vault host is already configured.");
  }
  browserHost = transport;
}

export function getBrowserHost(): BrowserHostTransport | null { return browserHost; }

async function browserRequest(path: string, method: string, body?: unknown, options?: HostRequestOptions): Promise<HostResponse> {
  if (!browserHost) {
    throw new Error("The browser vault host has not initialized.");
  }
  const response = await browserHost.request(path, method, body, options);
  if (response.status >= 400) {
    throw new HostError(response.status, response.error ?? "The browser vault operation failed.");
  }
  return response;
}

export async function requestJson<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const scope = configurationScope, source = vaultSource, host = browserHost;
  const options = scope.owner ? { configurationOwner: scope.owner } : undefined;
  const accepted = (value: unknown): T => {
    if (configurationRequest(path) && (scope !== configurationScope || source !== vaultSource || host !== browserHost)) { throw new Error("The configuration selection changed while the request was in flight. Its previous acknowledgement was not adopted."); }
    return value as T;
  };
  if (vaultSource) {
    const response = await vaultSource.request(path, method, body, options);
    if (response.status >= 400) throw new HostError(response.status, response.error ?? "The vault request failed.");
    return accepted(response.value);
  }
  if (browserHost) {
    const response = await browserRequest(path, method, body, options);
    if (response.status === 204) {
      throw new Error(`Expected JSON but ${path} returned no content.`);
    }
    return accepted(response.value);
  }
  const response = await fetch(path, {
    method,
    headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(scope.owner ? { "X-Vault-Configuration-Owner": scope.owner } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new HostError(response.status, text);
  }
  if (response.status === 204) {
    throw new Error(`Expected JSON but ${path} returned no content.`);
  }
  return accepted(JSON.parse(text));
}

export async function writeJson(path: string, body: unknown): Promise<void> {
  const scope = configurationScope, source = vaultSource, host = browserHost;
  const options = scope.owner ? { configurationOwner: scope.owner } : undefined;
  const accepted = (): void => {
    if (configurationRequest(path) && (scope !== configurationScope || source !== vaultSource || host !== browserHost)) { throw new Error("The configuration selection changed while saving. The previous acknowledgement was not adopted."); }
  };
  if (vaultSource) {
    const response = await vaultSource.request(path, "PUT", body, options);
    if (response.status >= 400) throw new HostError(response.status, response.error ?? "The vault request failed.");
    accepted(); return;
  }
  if (browserHost) {
    await browserRequest(path, "PUT", body, options);
    accepted(); return;
  }
  const response = await fetch(path, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...(scope.owner ? { "X-Vault-Configuration-Owner": scope.owner } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new HostError(response.status, await response.text());
  }
  accepted();
}
