import { GitHubError, GitHubReader, IndexedDbGitHubCache, githubMountFiles, githubMountId, githubConfigurationDirectory, parseGitHubLocation, type GitHubFile, type GitHubMount } from "../plugins/github-vault/provider";
import { copyViewData, getBrowserHost, type CachedVaultContentSource, type CommunityPluginConfiguration, type CorePluginState, type FileEntry, type HostResponse, type HostRequestOptions, type VaultDocument, type VaultSnapshot } from "./contracts";
import { GitHubVaultSettings, githubEnabledPlugins } from "./github-vault-settings";
import { BrowserVaultError, validateBrowserWorkspace } from "./browser-vault";
import { browserConfigurationAppearancePath } from "./browser-vault-config-directory";
import { DEFAULT_CONFIG_DIRECTORY } from "./config-directory";
import { encodeBinary } from "./binary";
import { APPEARANCE_CSS_BYTES, AppearanceError, appearanceThemeFilePath } from "./appearance-model";
const APPEARANCE_MANIFEST_BYTES = 64 * 1024;
import { APPEARANCE_ASSET_BYTES, appearanceAssetPath, verifyAppearanceAsset } from "./appearance-assets";
import { idleStatus, prepareIndex, readIndexRecord, type IndexProgress, type IndexStatus } from "./github-index";

// Bases can query cached data and retain local workspace folds. Audio can play
// cached clips; its capture/save guards still reject read-only vaults.
// Canvas can view cached boards; its existing editing and save guards remain read-only.
const unavailable = new Set(["daily-notes", "zk-prefixer", "unique-note-creator", "templates", "note-composer", "file-recovery", "slash-command", "slash-commands", "format-converter", "sync", "publish", "webviewer"]);
export interface GitHubOpenRequest { url: string; ref?: string; folder?: string; cached?: boolean; }
interface Session { mount: GitHubMount; settings: GitHubVaultSettings; cached: boolean; configurationOwner: string; persistedOwner: string; selectionPending: boolean; documents: Map<string, VaultDocument>; revision: number; complete: boolean; index: IndexStatus | null; running: AbortController | null; }
interface Preference { data: Record<string, unknown>; version: string; }
interface ConfigurationSelection { [key: string]: unknown; configDir: string; configurationOwner: string }
interface ConfigurationPreparation { token: string; session: Session; owner: string; mount: GitHubMount; target: GitHubMount }
function entry(file: GitHubFile): FileEntry {
  const name = file.path.split("/").at(-1)!, dot = name.lastIndexOf(".");
  return { path: file.path, name, basename: dot > 0 ? name.slice(0, dot) : name, extension: dot > 0 ? name.slice(dot + 1) : "", stat: { ctime: 0, mtime: 0, size: file.size } };
}
function dataObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new GitHubError("A request object is required.");
  return value as Record<string, unknown>;
}

/** All remote operations are GETs. Writable preferences live exclusively in IndexedDB. */
export class GitHubVaultHost {
  private readonly sessions = new Map<string, Session>();
  private current: Session | null = null;
  private preferences: Promise<unknown> = Promise.resolve();
  private definitions: CorePluginState[] = [];
  private readonly sourceListeners = new Set<() => void>();
  private configurationPreparation: ConfigurationPreparation | null = null;
  private selectionEpoch = 0;
  constructor(readonly reader = new GitHubReader(new IndexedDbGitHubCache())) {}
  get active(): boolean { return this.current !== null; }
  get root(): string | null { return this.current?.mount.id ?? null; }
  onSourceChange(listener: () => void): () => void { this.sourceListeners.add(listener); return () => { this.sourceListeners.delete(listener); }; }
  offlineSource(): { mount: GitHubMount; cacheOnly: boolean } | null { return this.current ? { mount: structuredClone(this.current.mount), cacheOnly: this.current.cached } : null; }
  /** Read-only export can opt into cached bytes without the request route's online fallback. */
  cachedContent(): CachedVaultContentSource | null {
    const session = this.current, mount = session?.mount, owner = session?.configurationOwner;
    if (!session?.cached || !mount) { return null; }
    return { root: mount.id, readFile: async (path, signal) => {
      const current = (): void => { if (this.current !== session || session.mount !== mount || session.configurationOwner !== owner || !session.cached || signal?.aborted) { throw new GitHubError("The cached content source changed or was cancelled.", 409); } };
      current(); const file = mount.files.find(file => file.path === path);
      if (!file) { throw new GitHubError("This file is not in the selected cached vault.", 404); }
      const bytes = await this.reader.read(mount, file.path, true, signal); current();
      return { root: mount.id, file: entry(file), version: "git:" + file.sha, bytes: bytes.buffer };
    } };
  }
  async recent(): Promise<{ id: string; name: string }[]> {
    return (await this.reader.recent()).map(mount => ({ id: mount.id, name: `${mount.repository}/${mount.folder} (${mount.ref})` }));
  }
  async open(request: GitHubOpenRequest, definitions: readonly CorePluginState[]): Promise<VaultSnapshot> {
    const location = parseGitHubLocation(request.url, request.ref ?? "", request.folder ?? undefined);
    const epoch = this.selectionEpoch, id = githubMountId(location), selected = await this.reader.cache.get<ConfigurationSelection>("configuration-directory:" + id);
    const configDir = githubConfigurationDirectory(selected?.configDir ?? DEFAULT_CONFIG_DIRECTORY);
    const mount = request.cached ? await this.reader.cached(location, configDir) : await this.reader.discover(location, configDir);
    if (!this.definitions.length) this.definitions = structuredClone([...definitions]);
    const settings = new GitHubVaultSettings(this.reader, mount, Boolean(request.cached));
    await settings.loadManifests();
    if (this.selectionEpoch !== epoch) { throw new GitHubError("The selected provider changed while the vault was opening.", 409); }
    const configurationOwner = crypto.randomUUID();
    await this.persistConfigurationSelection(id, { configDir, configurationOwner }, selected?.configurationOwner ?? null, false);
    if (this.selectionEpoch !== epoch) {
      if (selected) {
        try { await this.persistConfigurationSelection(id, selected, configurationOwner, true); }
        catch (restore) { throw new GitHubError("The selected provider changed before this vault could be adopted, and its saved owner changed again. Reopen it before retrying. " + String(restore), 500); }
      }
      throw new GitHubError("The selected provider changed before this vault could be adopted. The prior active vault was retained.", 409);
    }
    const session: Session = { mount, settings, cached: Boolean(request.cached), configurationOwner, persistedOwner: configurationOwner, selectionPending: true, documents: new Map(), revision: 0, complete: false, index: null, running: null };
    this.sessions.set(mount.id, session);
    return this.snapshot(session);
  }
  select(root: string | null, configurationOwner?: string): void {
    const session = root ? this.sessions.get(root) : null;
    if (root?.startsWith("github-vault:") && !session) throw new GitHubError("Reopen this GitHub vault from the vault chooser.", 409);
    if (root?.startsWith("github-vault:") && configurationOwner !== undefined && session?.configurationOwner !== configurationOwner) { throw new GitHubError("This snapshot belongs to a retired configuration owner. Reopen the vault.", 409); }
    let next = session ?? null;
    this.selectionEpoch++; this.configurationPreparation = null;
    if (next && configurationOwner === undefined && !next.selectionPending) {
      next.running?.abort();
      next = { ...next, configurationOwner: crypto.randomUUID(), documents: new Map(next.documents), running: null, index: next.running ? null : next.index };
      this.sessions.set(next.mount.id, next);
    }
    if (next) { next.selectionPending = false; }
    this.current = next;
    for (const listener of this.sourceListeners) listener();
  }
  snapshot(session = this.current): VaultSnapshot {
    if (!session) throw new GitHubError("Open a GitHub vault first.", 409);
    const folders = new Set<string>();
    for (const file of session.mount.files) {
      const parts = file.path.split("/");
      for (let count = 1; count < parts.length; count++) folders.add(parts.slice(0, count).join("/"));
    }
    return { root: session.mount.id, configDir: session.settings.configDir, configurationOwner: session.configurationOwner, name: (session.mount.folder.split("/").at(-1) || session.mount.repository) + " · GitHub", files: session.mount.files.map(entry), folders: [...folders].sort(), plugins: structuredClone(session.settings.plugins), readOnly: true, lazy: !session.complete, indexComplete: session.complete };
  }
  /** Explicit complete-index preparation over the fixed cached inventory; never touches the API or raw endpoints. */
  async prepareIndex(onProgress?: (progress: IndexProgress) => void): Promise<IndexStatus> {
    const session = this.current;
    if (!session) throw new GitHubError("Open a GitHub vault first.", 409);
    if (session.running) throw new GitHubError("Index preparation is already running.", 409);
    const mount = session.mount, owner = session.configurationOwner, controller = new AbortController();
    session.running = controller;
    session.index = { ...idleStatus(mount), state: "running", message: "Preparing the index…" };
    try {
      const result = await prepareIndex(this.reader, mount, { signal: controller.signal, onProgress, fence: () => this.current === session && session.mount === mount && session.configurationOwner === owner, entry });
      if (this.current !== session || session.mount !== mount || session.configurationOwner !== owner) throw new GitHubError("The vault changed while the index was being prepared.", 409);
      session.index = result.status;
      if (result.documents) { session.documents = result.documents; session.complete = true; session.revision++; }
      return result.status;
    } catch (error) {
      session.index = { ...idleStatus(mount), state: "refused", message: error instanceof Error ? error.message : String(error) };
      throw error;
    } finally { if (session.running === controller) session.running = null; }
  }
  cancelIndex(): void { this.current?.running?.abort(); }
  async indexStatus(): Promise<IndexStatus | null> {
    const session = this.current;
    if (!session) return null;
    return session.index ?? (session.complete ? { state: "complete", done: session.documents.size, total: session.documents.size, missing: [], corrupt: [], message: "All notes are indexed.", resumable: false } : idleStatus(session.mount, await readIndexRecord(this.reader.cache, session.mount)));
  }
  info(): { commit: string; cached: boolean; loaded: number; total: number; counters: GitHubReader["counters"] } | null {
    return this.current ? { commit: this.current.mount.commit, cached: this.current.cached, loaded: this.current.documents.size, total: this.current.mount.files.filter(file => /\.md$/i.test(file.path)).length, counters: { ...this.reader.counters } } : null;
  }
  async request(path: string, method: string, body?: unknown, options?: HostRequestOptions): Promise<HostResponse> {
    const session = this.current;
    const mount = session?.mount, owner = session?.configurationOwner;
    try {
      if (!session) throw new GitHubError("Open a GitHub vault first.", 409);
      const url = new URL(path, "https://vault.invalid");
      if (url.origin !== "https://vault.invalid" || !url.pathname.startsWith("/api/")) throw new GitHubError("Invalid GitHub vault request.");
      if (options?.configurationOwner !== undefined && options.configurationOwner !== owner) { throw new GitHubError("This request belongs to a retired configuration owner.", 409); }
      if (url.pathname === "/api/adapter/file" || /^\/api\/(?:configuration|core|community-plugins|plugins|workspace|appearance|vault\/config-directory)(?:\/|$)/.test(url.pathname)) { await this.assertPersistedConfigurationOwner(session, owner!); }
      const value = await this.dispatch(session, url, method, body);
      if (url.pathname === "/api/vault/config-directory/commit") {
        const snapshot = value.value as VaultSnapshot;
        if (!this.current || snapshot?.root !== this.current.mount.id || snapshot.configurationOwner !== this.current.configurationOwner) { throw new GitHubError("The configuration was acknowledged, but the selected provider changed before it could be displayed. Reopen its saved selection.", 409); }
      } else if (this.current !== session || session.configurationOwner !== owner || url.pathname !== "/api/vault/refresh" && session.mount !== mount) throw new GitHubError("The vault changed while this request was running.", 409);
      return value;
    } catch (error) {
      return { status: error instanceof GitHubError ? error.status : 500, error: error instanceof Error ? error.message : String(error) };
    }
  }
  private preferenceKey(session: Session, id: string): string {
    const configDir = session.settings.configDir;
    // Keep existing default overlays readable; alternates never share their keys.
    return "preference:" + session.mount.id + ":" + (configDir === DEFAULT_CONFIG_DIRECTORY ? "" : "configuration:" + encodeURIComponent(configDir) + ":") + id;
  }
  private requireConfigurationOwner(session: Session, owner: unknown): void {
    if (this.current !== session || typeof owner !== "string" || session.configurationOwner !== owner) {
      throw new GitHubError("This configuration owner changed. Reopen the current vault before switching folders or saving Settings.", 409);
    }
  }
  private async assertPersistedConfigurationOwner(session: Session, owner: string): Promise<void> {
    this.requireConfigurationOwner(session, owner);
    if (!this.reader.cache.compareAndPut) { return; }
    const selected = await this.reader.cache.get<ConfigurationSelection>("configuration-directory:" + session.mount.id);
    this.requireConfigurationOwner(session, owner);
    if (!selected || selected.configurationOwner !== session.persistedOwner || selected.configDir !== session.settings.configDir) {
      throw new GitHubError("Another tab changed this vault's configuration selection. Reopen it before saving Settings.", 409);
    }
  }
  private async persistConfigurationSelection(id: string, value: ConfigurationSelection, expectedOwner: string | null, requireAtomic: boolean): Promise<void> {
    const key = "configuration-directory:" + id;
    const previous = await this.reader.cache.get<ConfigurationSelection>(key);
    if ((previous?.configurationOwner ?? null) !== expectedOwner) { throw new GitHubError("The saved configuration selection changed. Its newer owner was retained.", 409); }
    value = { ...previous, ...value };
    if (this.reader.cache.compareAndPut) {
      if (!await this.reader.cache.compareAndPut(key, value, expectedOwner)) { throw new GitHubError("The saved configuration selection changed. Its newer owner was retained.", 409); }
    } else {
      if (requireAtomic) { throw new GitHubError("Switching configuration folders requires transactional local preference storage; this host has no guarded selection writer.", 501); }
      await this.reader.cache.put(key, value);
    }
  }
  private async validateConfigurationTarget(mount: GitHubMount, cached: boolean): Promise<GitHubVaultSettings> {
    const settings = new GitHubVaultSettings(this.reader, mount, cached);
    await settings.configuration("app"); await settings.configuration("appearance"); await settings.enablement();
    githubEnabledPlugins(await settings.json(settings.configDir + "/community-plugins.json", []));
    await settings.loadManifests();
    return settings;
  }
  private async configurationDirectoryRequest(session: Session, path: string, data: Record<string, unknown>): Promise<HostResponse> {
    if (data.root !== session.mount.id) { throw new GitHubError("This configuration preparation belongs to a different vault.", 409); }
    this.requireConfigurationOwner(session, data.configurationOwner);
    const owner = session.configurationOwner, mount = session.mount;
    if (path.endsWith("/prepare")) {
      this.configurationPreparation = null;
      const configDir = githubConfigurationDirectory(data.configDir);
      // Cache-only is strict. An old default inventory is not evidence that an
      // alternate directory exists or is empty; it is never substituted here.
      const target = session.cached ? await this.reader.cached(mount, configDir) : await this.reader.discover(mount, configDir);
      this.requireConfigurationOwner(session, owner);
      if (session.mount !== mount) { throw new GitHubError("The source snapshot changed while preparing this configuration.", 409); }
      await this.validateConfigurationTarget(target, session.cached); this.requireConfigurationOwner(session, owner);
      const token = crypto.randomUUID(); this.configurationPreparation = { token, session, owner, mount, target };
      return { status: 200, value: { root: mount.id, configDir, configurationOwner: owner, token, exists: Boolean(target.configurationFiles?.length) } };
    }
    const prepared = this.configurationPreparation;
    if (!prepared || prepared.session !== session || prepared.owner !== owner || data.token !== prepared.token || session.mount !== prepared.mount) {
      throw new GitHubError("This configuration folder preparation expired or was already used. Review it again.", 409);
    }
    this.configurationPreparation = null;
    if (path.endsWith("/cancel")) { return { status: 200, value: { cancelled: true } }; }
    const run = async (): Promise<HostResponse> => {
      this.requireConfigurationOwner(session, owner);
      if (session.mount !== prepared.mount) { throw new GitHubError("The source snapshot changed before relaunch.", 409); }
      await this.assertPersistedConfigurationOwner(session, owner);
      const configDir = githubConfigurationDirectory(prepared.target.configDir ?? DEFAULT_CONFIG_DIRECTORY), retained = await this.reader.cached(prepared.target, configDir);
      const identity = (value: GitHubMount): string => JSON.stringify([value.id, value.commit, value.configDir ?? DEFAULT_CONFIG_DIRECTORY, githubMountFiles(value)]);
      if (identity(retained) !== identity(prepared.target)) { throw new GitHubError("The prepared configuration inventory changed. Review it again; no selection was adopted.", 409); }
      // Fresh readers verify required cached bytes again; parsed promises from
      // preparation cannot hide eviction, corruption or an unavailable folder.
      const settings = await this.validateConfigurationTarget(prepared.target, session.cached); this.requireConfigurationOwner(session, owner);
      const configurationOwner = crypto.randomUUID(), target: Session = { mount: prepared.target, settings, cached: session.cached, configurationOwner, persistedOwner: configurationOwner, selectionPending: true, documents: new Map(), revision: session.revision + 1, complete: false, index: null, running: null };
      const snapshot = this.snapshot(target);
      await this.persistConfigurationSelection(mount.id, { configDir, configurationOwner }, session.persistedOwner, true);
      try { this.requireConfigurationOwner(session, owner); }
      catch (error) {
        try { await this.persistConfigurationSelection(mount.id, { configDir: session.settings.configDir, configurationOwner: session.persistedOwner }, configurationOwner, true); }
        catch (restore) { throw new GitHubError("The configuration selection could not be acknowledged and its saved owner changed again. The active prior source and all repository bytes were retained; reopen before retrying. " + String(error) + "; " + String(restore), 500); }
        throw error;
      }
      session.running?.abort(); this.sessions.set(mount.id, target); this.current = target; this.selectionEpoch++;
      for (const listener of this.sourceListeners) listener();
      return { status: 200, value: snapshot };
    };
    const result = this.preferences.then(run, run); this.preferences = result.catch(() => {}); return result;
  }
  private async preference(session: Session, id: string): Promise<Preference | undefined> {
    return this.reader.cache.get<Preference>(this.preferenceKey(session, id));
  }
  private async savePreference(session: Session, id: string, values: Record<string, unknown>, expected?: unknown, baseline: string | null = null): Promise<Preference> {
    const mount = session.mount, owner = session.configurationOwner;
    const run = async (): Promise<Preference> => {
      this.requireConfigurationOwner(session, owner);
      const previous = await this.preference(session, id);
      this.requireConfigurationOwner(session, owner);
      if (session.mount !== mount) throw new GitHubError("The selected GitHub snapshot changed.", 409);
      await this.assertPersistedConfigurationOwner(session, owner);
      if (expected !== undefined && (previous?.version ?? baseline) !== expected) throw new GitHubError("These local preferences changed. Reload them before saving.", 409);
      const stored = { data: copyViewData(values, 256), version: crypto.randomUUID() };
      this.requireConfigurationOwner(session, owner);
      await this.reader.cache.put(this.preferenceKey(session, id), stored);
      this.requireConfigurationOwner(session, owner);
      return stored;
    };
    const result = this.preferences.then(run, run); this.preferences = result.catch(() => {}); return result;
  }
  private async core(session: Session): Promise<{ root: string; plugins: CorePluginState[] }> {
    const preference = await this.preference(session, "core"), settings = preference?.data ?? {};
    const localApp = await this.preference(session, "app"), importedApp = await session.settings.configuration("app");
    const showUnsupportedFiles = Boolean({ ...importedApp, ...localApp?.data }.showUnsupportedFiles);
    const imported = await session.settings.enablement(), hasImported = session.settings.version(session.settings.configDir + "/core-plugins.json") !== null;
    return { root: session.mount.id, plugins: await Promise.all(this.definitions.map(async definition => {
      const configured = typeof settings[definition.id] === "boolean" ? settings[definition.id] === true : hasImported ? imported[definition.id] === true : definition.configuredEnabled;
      const enabled = definition.implemented && !unavailable.has(definition.id) && configured;
      const fields = definition.fields.map(field => definition.id === "switcher" && field.key === "showAllFileTypes" ? { ...field, visible: showUnsupportedFiles } : field);
      return { ...definition, fields, settingsVersion: definition.implemented && definition.settingsSupport === "implemented" ? preference?.version ?? null : null, implemented: definition.implemented && !unavailable.has(definition.id), configuredEnabled: enabled, enabled, settings: { ...definition.settings, ...await session.settings.configuration(definition.id), ...(settings[definition.id + ":settings"] as Record<string, unknown> ?? {}) } };
    })) };
  }
  private async community(session: Session): Promise<CommunityPluginConfiguration> {
    const local = await this.preference(session, "community"), path = session.settings.configDir + "/community-plugins.json";
    const enabled = githubEnabledPlugins(local ? local.data.enabled : await session.settings.json(path, []));
    if (local && typeof local.data.restricted !== "boolean") throw new GitHubError("The local GitHub plugin preference is invalid.", 422);
    // Resolve the platform at read time: the browser host is configured after this singleton is constructed.
    return { root: session.mount.id, version: local?.version ?? session.settings.version(path), enabled, restricted: local ? local.data.restricted === true : !getBrowserHost() };
  }
  private async dispatch(session: Session, url: URL, method: string, body: unknown): Promise<HostResponse> {
    const ok = (value: unknown): HostResponse => ({ status: 200, value });
    const path = url.pathname, root = session.mount.id, owner = session.configurationOwner;
    const plugin = /^\/api\/plugins\/([^/]+)(\/data)?$/.exec(path);
    const data = method !== "GET" && body !== undefined && !plugin?.[2] ? dataObject(body) : {};
    const expectedRoot = url.searchParams.get("root") ?? data.root;
    if (expectedRoot !== undefined && expectedRoot !== null && expectedRoot !== root) throw new GitHubError("This request belongs to a different vault.", 409);
    if (path === "/api/vault" && method === "GET") return ok(this.snapshot(session));
    if (/^\/api\/vault\/config-directory\/(?:prepare|commit|cancel)$/.test(path) && method === "POST") { return this.configurationDirectoryRequest(session, path, data); }
    if (path === "/api/vault/refresh" && method === "POST") {
      if (session.cached) throw new GitHubError("This vault is in cache-only mode. Open it online to refresh.", 503);
      const before = session.mount, refreshed = await this.reader.discover(before, session.settings.configDir);
      if (this.current !== session || session.mount !== before) throw new GitHubError("The vault changed during discovery.", 409);
      const settings = new GitHubVaultSettings(this.reader, refreshed, false); await settings.loadManifests();
      if (this.current !== session || session.mount !== before) throw new GitHubError("The vault changed during plugin discovery.", 409);
      session.mount = refreshed; session.settings = settings; session.documents.clear(); session.complete = false; session.index = null; session.running?.abort(); session.revision++;
      for (const listener of this.sourceListeners) listener();
      return ok(this.snapshot(session));
    }
    if (path === "/api/core" && method === "GET") return ok(await this.core(session));
    if (path === "/api/community-plugins") {
      const before = await this.community(session);
      if (method === "GET") return ok(before);
      if (method === "PUT") {
        if (data.restricted !== undefined && typeof data.restricted !== "boolean") throw new GitHubError("Restricted mode must be Boolean.");
        await this.savePreference(session, "community", { enabled: githubEnabledPlugins(data.enabled), restricted: data.restricted ?? before.restricted }, data.version ?? null, session.settings.version(session.settings.configDir + "/community-plugins.json"));
        return ok(await this.community(session));
      }
    }
    if (path === "/api/vault/revision" && method === "GET") return ok({ root, revision: session.revision });
    if (path === "/api/metadata/documents" && method === "GET") return ok({ root, revision: session.revision, documents: [...session.documents.values()], errors: [], complete: session.complete });
    if (path === "/api/workspace/original" && method === "GET") {
      return ok({ root, id: "workspace", data: await session.settings.configuration("workspace"), version: session.settings.version(session.settings.configDir + "/workspace.json") });
    }
    if (path === "/api/workspace/validate" && method === "POST") { validateBrowserWorkspace(body); return ok(body); }
    if (path === "/api/workspace") {
      if (method === "GET") return ok((await this.preference(session, "workspace"))?.data ?? null);
      if (method === "PUT") { validateBrowserWorkspace(body); await this.savePreference(session, "workspace", data); return { status: 204 }; }
    }
    const configuration = /^\/api\/configuration\/([a-z0-9-]+)$/.exec(path);
    if (configuration) {
      const id = configuration[1], previous = await this.preference(session, id);
      if (id === "workspace" && method !== "GET") { throw new GitHubError("Use the workspace endpoint to save local layouts. The original workspace is read-only.", 403); }
      const remote = await session.settings.configuration(id), baseline = session.settings.version(`${session.settings.configDir}/${id}.json`);
      const values = { ...(id === "app" ? { livePreview: false } : {}), ...remote, ...previous?.data, ...(id === "app" ? { markdownAutosave: false } : {}) };
      if (method === "GET") return ok({ root, id, data: values, version: previous?.version ?? baseline });
      if (method === "PUT") {
        const saved = await this.savePreference(session, id, { ...dataObject(data.data), ...(id === "app" ? { markdownAutosave: false } : {}) }, data.version ?? null, baseline);
        return ok({ root, id, ...saved });
      }
    }
    const core = /^\/api\/core\/([a-z0-9-]+)(\/settings)?$/.exec(path);
    if (core && method === "PUT") {
      const definition = this.definitions.find(value => value.id === core[1]);
      if (!definition || unavailable.has(core[1])) throw new GitHubError("This feature is unavailable for a read-only GitHub vault.", 403);
      const previous = await this.preference(session, "core");
      if (!core[2] && typeof data.enabled !== "boolean") throw new GitHubError("Core enablement must be Boolean.");
      const key = core[1] + (core[2] ? ":settings" : "");
      if (core[2] && (previous?.version ?? null) !== null && data.version === undefined) throw new GitHubError("Saving existing local core settings requires their last-read version.", 428);
      await this.savePreference(session, "core", { ...previous?.data, [key]: core[2] ? dataObject(data.values) : data.enabled }, core[2] ? data.version ?? null : previous?.version ?? null);
      return ok(await this.core(session));
    }
    if (plugin) {
      const id = decodeURIComponent(plugin[1]); session.settings.plugin(id);
      if (plugin[2]) {
        if (method === "GET") {
          const local = await this.preference(session, "plugin:" + id);
          return ok(local ? local.data.value : await session.settings.json(`${session.settings.configDir}/plugins/${id}/data.json`, null));
        }
        if (method === "PUT") {
          const value = copyViewData({ value: body }, 256);
          if (new TextEncoder().encode(JSON.stringify(value)).length > 1024 * 1024) throw new GitHubError("Plugin preferences exceed 1 MiB.", 413);
          await this.savePreference(session, "plugin:" + id, value); return { status: 204 };
        }
      } else if (method === "GET") {
        if ((await this.community(session)).restricted) throw new GitHubError("Turn on community plugins in Settings before loading this GitHub vault's plugins.", 403);
        return ok(await session.settings.source(id));
      }
    }
    // All settings writes above stay in IndexedDB. Repository files and package installs are read-only.
    if (method !== "GET") throw new GitHubError("This GitHub vault is read-only. Save a local copy to edit its files.", 403);
    if (path === "/api/adapter/stat" || path === "/api/adapter/list") {
      const relative = url.searchParams.get("path") ?? "/", files = githubMountFiles(session.mount).map(entry), folders = new Set<string>();
      for (const file of files) { const parts = file.path.split("/"); for (let count = 1; count < parts.length; count++) folders.add(parts.slice(0, count).join("/")); }
      if (path.endsWith("/stat")) {
        const file = files.find(file => file.path === relative);
        return ok(file ? { type: "file", ...file.stat } : relative === "/" || folders.has(relative) ? { type: "folder", ctime: 0, mtime: 0, size: 0 } : null);
      }
      const prefix = relative === "/" ? "" : relative + "/";
      if (relative !== "/" && !folders.has(relative)) throw new GitHubError("This folder does not exist.", 404);
      return ok({ files: files.filter(file => file.path.startsWith(prefix) && !file.path.slice(prefix.length).includes("/")).map(file => file.path), folders: [...folders].filter(folder => folder.startsWith(prefix) && !folder.slice(prefix.length).includes("/")) });
    }
    if (!["/api/file", "/api/binary", "/api/adapter/file", "/api/resource", "/api/files/info", "/api/appearance/css", "/api/appearance/asset"].includes(path)) throw new GitHubError("This operation is unavailable for a GitHub vault.", 404);
    const relative = url.searchParams.get("path") ?? "", file = githubMountFiles(session.mount).find(file => file.path === relative);
    if (path === "/api/appearance/asset") {
      try { browserConfigurationAppearancePath(session.settings.configDir, relative, appearanceAssetPath); }
      catch (error) { if (!(error instanceof AppearanceError) && !(error instanceof BrowserVaultError)) { throw error; } throw new GitHubError(error.message); }
      if (!file) throw new GitHubError("This appearance asset does not exist in the mounted GitHub vault.", 404);
      if (file.size > APPEARANCE_ASSET_BYTES) throw new GitHubError("Each appearance asset must be at most 8 MiB.", 413);
      const mounted = session.mount, bytes = await this.reader.read(mounted, file.path, session.cached);
      if (this.current !== session || session.mount !== mounted) throw new GitHubError("The vault changed during the file download.", 409);
      if (bytes.byteLength > APPEARANCE_ASSET_BYTES) throw new GitHubError("Each appearance asset must be at most 8 MiB.", 413);
      let contentType: string;
      try { contentType = verifyAppearanceAsset(relative, bytes); }
      catch (error) { if (!(error instanceof AppearanceError)) { throw error; } throw new GitHubError(error.message, 415); }
      return ok({ root, path: relative, contentType, base64: encodeBinary(bytes.buffer), version: "git:" + file.sha, size: bytes.byteLength });
    }
    if (path === "/api/appearance/css") {
      try { browserConfigurationAppearancePath(session.settings.configDir, relative, appearanceThemeFilePath); }
      catch (error) { if (!(error instanceof AppearanceError) && !(error instanceof BrowserVaultError)) { throw error; } throw new GitHubError(error.message); }
      const manifestOnly = relative.endsWith("/manifest.json");
      if (file && file.size > (manifestOnly ? APPEARANCE_MANIFEST_BYTES : APPEARANCE_CSS_BYTES)) { throw new GitHubError(manifestOnly ? "A theme manifest must be at most 64 KiB." : "Each appearance stylesheet must be at most 1 MiB.", 413); }
    }
    if (!file) throw new GitHubError("This file does not exist in the mounted GitHub vault.", 404);
    if (path === "/api/files/info") return ok({ root, file: entry(file), version: "git:" + file.sha });
    const mounted = session.mount;
    const bytes = await this.reader.read(mounted, file.path, session.cached);
    if (this.current !== session || session.mount !== mounted) throw new GitHubError("The vault changed during the file download.", 409);
    if (path === "/api/adapter/file") {
      const version = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(byte => byte.toString(16).padStart(2, "0")).join("");
      await this.assertPersistedConfigurationOwner(session, owner);
      if (this.current !== session || session.mount !== mounted) throw new GitHubError("The vault changed while the adapter bytes were being verified.", 409);
      return ok({ root, file: entry(file), version, identity: "git:" + mounted.commit + ":" + file.sha, base64: encodeBinary(bytes.buffer) });
    }
    if (path === "/api/binary") return ok({ root, file: entry(file), version: "git:" + file.sha, base64: encodeBinary(bytes.buffer) });
    if (path === "/api/resource") {
      const types: Record<string, string> = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", wav: "audio/wav", mp3: "audio/mpeg", ogg: "audio/ogg", m4a: "audio/mp4", webm: "audio/webm" };
      const extension = file.path.split(".").at(-1)!.toLowerCase();
      if (!Object.hasOwn(types, extension)) throw new GitHubError("This attachment format is not supported in Reading view.", 415);
      return ok({ contentType: types[extension], base64: encodeBinary(bytes.buffer) });
    }
    if (path === "/api/appearance/css" && relative.endsWith("/manifest.json")) {
      // Exact-byte snapshot version only; a manifest is not CSS and is not decoded.
      if (bytes.byteLength > APPEARANCE_MANIFEST_BYTES) { throw new GitHubError("A theme manifest must be at most 64 KiB.", 413); }
      return ok({ root, path: relative, content: "", version: "git:" + file.sha, size: bytes.byteLength });
    }
    let content: string;
    try { content = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { throw new GitHubError("This file is not valid UTF-8 text.", 415); }
    if (path === "/api/appearance/css") {
      if (bytes.byteLength > APPEARANCE_CSS_BYTES) { throw new GitHubError("Each appearance stylesheet must be at most 1 MiB.", 413); }
      return ok({ root, path: relative, content, version: "git:" + file.sha, size: bytes.byteLength });
    }
    const document = { file: entry(file), content, version: "git:" + file.sha, hasBom: bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 };
    if (!file.path.startsWith(session.settings.configDir + "/") && /\.md$/i.test(file.path) && !session.documents.has(file.path)) { session.documents.set(file.path, document); session.revision++; }
    return ok(document);
  }
}
