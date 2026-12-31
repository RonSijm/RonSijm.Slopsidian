import type { App } from "./app";
import { getBrowserHost } from "./contracts";
import { reportError } from "./dom";
import { icon } from "./icons";
import { createSettingsWindowHost, PopoutError, type PopoutHost, type PopoutSurface } from "./workspace-window";
import { searchSettings, type SettingsSearchResult, type SettingsSearchTab } from "./settings-search";
import type { SettingDefinitionItem } from "./settings";
import { installTooltips } from "./tooltips";
import { ToggleComponent } from "./ui";

export interface SettingsPageAdapter {
  id: string;
  name: string;
  icon: string;
  owner: object;
  plugin?: boolean;
  definitions?(): readonly SettingDefinitionItem[];
  open(container: HTMLElement): void | Promise<void>;
  close(): void | Promise<void>;
  whenIdle?(): void | Promise<void>;
  navigate?(result: SettingsSearchResult): boolean | Promise<boolean>;
}

interface NativeSettingsBridge {
  send(channel: string, ...args: unknown[]): void;
  on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): void;
}

function settingsBridge(): NativeSettingsBridge | null {
  if (getBrowserHost()) { return null; }
  if (!(globalThis as { process?: { versions?: { electron?: string } } }).process?.versions?.electron) { return null; }
  const ipc = (require("electron") as { ipcRenderer?: NativeSettingsBridge }).ipcRenderer;
  if (!ipc) { throw new Error("The native Settings window bridge is unavailable."); }
  return ipc;
}

/** One Settings graph and queue, rendered either in the dialog or its owned window. */
export class SettingsController {
  readonly containerEl = document.createElement("div");
  private readonly navigation = document.createElement("aside");
  private readonly input = document.createElement("input");
  private readonly closeButton = document.createElement("button");
  private readonly options = document.createElement("section");
  private readonly pluginOptions = document.createElement("section");
  private readonly results = document.createElement("div");
  private readonly content = document.createElement("div");
  private readonly pageHost = document.createElement("div");
  private readonly heading = document.createElement("h2");
  private readonly status = document.createElement("p");
  private readonly dialog: HTMLDialogElement;
  private readonly dialogHost: HTMLElement;
  private readonly bridge: NativeSettingsBridge | null;
  private readonly windowHost: PopoutHost;
  private surface: PopoutSurface | null = null;
  private tooltips: { dispose(): void } | null = null;
  private selected: SettingsPageAdapter | null = null;
  private lastPage = "general";
  private root: string | null = null;
  private opened = false;
  private closing: Promise<void> | null = null;
  private operation: Promise<void> = Promise.resolve();
  private epoch = 0;
  private finishing = false;
  private focusBefore: HTMLElement | null = null;
  private readonly expanded = new Set<string>();
  private readonly pending = new Set<Promise<unknown>>();
  private readonly preparedSurfaces = new WeakSet<PopoutSurface>();
  private readonly resultOwners = new WeakMap<SettingsSearchResult, { root: string | null; owner: object; epoch: number }>();
  private firstResult: HTMLButtonElement | null = null;
  private readonly activators = new WeakMap<HTMLButtonElement, () => void>();
  private resolveClosed: (() => void) | null = null;
  private rejectClosed: ((error: Error) => void) | null = null;
  private nativeClosed: Promise<void> | null = null;
  private closeRequest = 0;
  private committing: Promise<void> | null = null;
  private generalRow: HTMLElement | null = null;
  private recoverGeneral: (() => void) | null = null;
  private readonly searchChanged = (): void => { if (this.navigationReady()) { this.expanded.clear(); this.renderNavigation(); } };
  private readonly searchKey = (event: KeyboardEvent): void => {
    if (!this.navigationReady() || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) { return; }
    if (event.key === "Escape" && this.input.value) { event.preventDefault(); event.stopPropagation(); this.input.value = ""; this.renderNavigation(); }
    else if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter") {
      const buttons = this.navigationButtons();
      const target = event.key === "ArrowUp" ? buttons.at(-1) : this.firstResult && buttons.includes(this.firstResult) ? this.firstResult : buttons[0];
      if (!target) { return; } event.preventDefault(); event.stopPropagation();
      if (event.key === "Enter") { this.activators.get(target)?.(); } else { target.focus(); }
    }
  };
  private readonly navigationKey = (event: KeyboardEvent): void => {
    if (!this.navigationReady() || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) { return; }
    const target = event.target as Element | null, button = target?.closest?.("button") as HTMLButtonElement | null;
    const buttons = this.navigationButtons(), index = button ? buttons.indexOf(button) : -1;
    if (index < 0) { return; }
    let next: HTMLElement | undefined;
    if (event.key === "ArrowDown") { next = buttons[Math.min(index + 1, buttons.length - 1)]; }
    else if (event.key === "ArrowUp") { next = index ? buttons[index - 1] : this.input; }
    else if (event.key === "Home") { next = buttons[0]; }
    else if (event.key === "End") { next = buttons.at(-1); }
    if (next) { event.preventDefault(); event.stopPropagation(); next.focus({ preventScroll: true }); if (next !== this.input) { next.scrollIntoView({ block: "nearest" }); } }
  };
  private readonly surfaceKey = (event: KeyboardEvent): void => this.onKey(event);
  private readonly closeClicked = (): void => this.run(() => this.close());
  readonly generalDefinitions: SettingDefinitionItem[] = [{ name: "Open Settings in a new window", desc: "Use a separate window for Settings. Changes apply the next time Settings opens.", aliases: ["popout", "settings window"], control: { type: "toggle", key: "settingsPopoutWindow", defaultValue: true } }];

  constructor(private readonly app: App, private readonly pages: () => SettingsPageAdapter[], options: { bridge?: NativeSettingsBridge | null; windowHost?: PopoutHost } = {}) {
    this.bridge = "bridge" in options ? options.bridge ?? null : settingsBridge();
    this.windowHost = options.windowHost ?? createSettingsWindowHost();
    const dialog = document.getElementById("settings-dialog"), host = document.getElementById("settings-dialog-host");
    if (!(dialog instanceof HTMLDialogElement) || !host) { throw new Error("The Settings dialog host is unavailable."); }
    this.dialog = dialog; this.dialogHost = host;
    this.containerEl.className = "settings-shell";
    this.containerEl.dataset.settingsShell = "";
    this.navigation.className = "settings-navigation"; this.navigation.setAttribute("aria-label", "Settings pages");
    const title = document.createElement("h2"); title.id = "settings-title"; title.textContent = "Settings";
    const label = document.createElement("label"); label.className = "settings-nav-search";
    this.input.id = "settings-nav-search"; this.input.type = "search"; this.input.maxLength = 200;
    this.input.dataset.settingsNavSearch = ""; this.input.placeholder = "Search settings…";
    this.input.setAttribute("aria-label", "Search settings"); this.input.autocomplete = "off"; this.input.spellcheck = false;
    label.append(icon("search"), this.input);
    this.options.id = "settings-nav-options"; this.options.dataset.settingsNavGroup = ""; this.options.className = "settings-nav-group";
    this.pluginOptions.id = "settings-nav-plugins"; this.pluginOptions.dataset.settingsNavGroup = ""; this.pluginOptions.className = "settings-nav-group";
    this.results.className = "settings-search-results"; this.results.dataset.settingsSearchResults = ""; this.results.hidden = true;
    this.input.setAttribute("aria-controls", "settings-nav-options settings-nav-plugins settings-search-results"); this.results.id = "settings-search-results";
    this.navigation.append(title, label, this.options, this.pluginOptions, this.results);
    this.content.className = "settings-content";
    const close = this.closeButton; close.type = "button"; close.className = "clickable-icon settings-close";
    close.title = "Close settings"; close.setAttribute("aria-label", "Close settings"); close.dataset.closeDialog = "settings-dialog"; close.append(icon("x"));
    this.status.className = "settings-status"; this.status.dataset.settingsStatus = ""; this.status.setAttribute("role", "status"); this.status.hidden = true;
    this.pageHost.className = "settings-page-host"; this.pageHost.dataset.settingsPageHost = "";
    this.content.append(close, this.heading, this.status, this.pageHost);
    this.containerEl.append(this.navigation, this.content);
    this.bindSurfaceEvents();
    this.dialog.addEventListener("cancel", event => { event.preventDefault(); this.run(() => this.close()); });
    // close() queues its event. It can arrive after this dialog has reopened;
    // only a currently closed dialog may retire the active Settings owner.
    this.dialog.addEventListener("close", () => { if (!this.dialog.open && !this.finishing && this.opened && !this.surface) { this.run(() => this.close()); } });
    this.bridge?.on("slopsidian:settings-close-request", (_event, name, requestId) => {
      if (name !== "slopsidian-settings" || !Number.isSafeInteger(requestId) || Number(requestId) <= 0) { return; }
      // An auxiliary surface that failed before mounting has no Settings state
      // to flush. Permit its native cleanup without closing the dialog fallback.
      if (!this.surface) { this.bridge!.send("slopsidian:settings-close-approved", name, requestId); return; }
      this.closeRequest = Number(requestId);
      const surface = this.surface;
      void this.drain().then(() => {
        if (this.surface === surface && this.closeRequest === requestId) { this.bridge!.send("slopsidian:settings-close-approved", name, requestId); }
      }).catch(error => { this.closing = null; this.containerEl.inert = false; this.failure(error); });
    });
    this.bridge?.on("slopsidian:settings-closed", (_event, name) => { if (name === "slopsidian-settings" && this.surface?.isClosed()) { this.run(() => this.finish()); } });
    this.bridge?.on("slopsidian:settings-close-failed", (_event, name, message, requestId) => {
      if (name === "slopsidian-settings" && requestId === this.closeRequest) {
        this.vetoClose(String(message));
      }
    });
    app.registerLeaveGuard(() => this.close(), { first: true });
    window.addEventListener("pagehide", () => { this.tooltips?.dispose(); });
    this.renderNavigation();
  }

  get isOpen(): boolean { return this.opened; }
  get selectedPage(): string | null { return this.selected?.id ?? null; }
  get hostDocument(): Document { return this.containerEl.ownerDocument; }

  private bindSurfaceEvents(): void {
    // Chromium can discard listeners on reused nodes when their former auxiliary
    // document closes. Rebind stable controls after adoption, without duplicates.
    this.input.removeEventListener("input", this.searchChanged); this.input.addEventListener("input", this.searchChanged);
    this.input.removeEventListener("keydown", this.searchKey); this.input.addEventListener("keydown", this.searchKey);
    this.navigation.removeEventListener("keydown", this.navigationKey); this.navigation.addEventListener("keydown", this.navigationKey);
    this.containerEl.removeEventListener("keydown", this.surfaceKey); this.containerEl.addEventListener("keydown", this.surfaceKey);
    this.closeButton.removeEventListener("click", this.closeClicked); this.closeButton.addEventListener("click", this.closeClicked);
  }

  private navigationReady(): boolean {
    return this.opened && !this.closing && !this.committing && !this.app.changingVault && this.app.vault.rootPath === this.root
      && this.containerEl.isConnected && !this.containerEl.inert && (!this.surface || !this.surface.isClosed());
  }

  private navigationButtons(): HTMLButtonElement[] {
    return [...this.navigation.querySelectorAll<HTMLButtonElement>("button")]
      .filter(button => !button.disabled && !button.closest("[hidden],[inert]"));
  }

  private onKey(event: KeyboardEvent): void {
    if (!this.navigationReady() || event.defaultPrevented || event.isComposing || this.containerEl.ownerDocument.querySelector(".modal-container,.menu,.suggestion-popover:popover-open")) { return; }
    if (event.key === "Escape" || (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "w") {
      event.preventDefault(); event.stopPropagation();
      if (event.key === "Escape" && this.input.value && this.navigation.contains(event.target as Node | null)) {
        this.input.value = ""; this.expanded.clear(); this.renderNavigation(); this.input.focus({ preventScroll: true });
      } else { this.run(() => this.close()); }
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "f") {
      event.preventDefault(); event.stopPropagation(); this.input.focus(); this.input.select();
    }
  }

  private run(action: () => void | Promise<void>): void {
    try { Promise.resolve(action()).catch(error => this.failure(error)); }
    catch (error) { this.failure(error); }
  }
  private failure(error: unknown): void { this.message(error instanceof Error ? error.message : String(error), true); reportError(error); }
  private message(text: string, error = false): void { this.status.textContent = text; this.status.hidden = !text; this.status.classList.toggle("is-error", error); this.status.setAttribute("role", error ? "alert" : "status"); }

  private async enqueue(action: () => void | Promise<void>): Promise<void> {
    if (this.closing || this.committing) { return Promise.reject(new Error("Settings is closing. Wait before opening another page.")); }
    const root = this.root, epoch = this.epoch;
    const surface = this.surface;
    // Keep readiness outside the save/close queue: navigation and search must
    // wait too, while closing an unrendered page can retire the wait immediately.
    if (surface?.whenStylesReady && !this.preparedSurfaces.has(surface) && !await this.prepareSurface(surface, epoch, root)) { return; }
    const next = this.operation.then(async () => {
      if (!this.opened || this.app.changingVault || this.app.vault.rootPath !== root || this.epoch !== epoch) { throw new Error("This Settings request belongs to an inactive window or vault."); }
      await action();
    });
    this.operation = next.catch(() => {}); return next;
  }

  async open(pageId?: string): Promise<void> {
    if (this.closing || this.app.changingVault) { return Promise.reject(new Error("Wait for Settings or the vault transition to finish.")); }
    if (!this.opened) {
      this.root = this.app.vault.rootPath; this.epoch++; this.opened = true;
      this.focusBefore = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      let fallback = "";
      if (this.app.vault.getConfig("settingsPopoutWindow") !== false) {
        try {
          this.surface = this.windowHost.open("settings", null, "Settings");
          const surface = this.surface;
          this.surface.root.append(this.containerEl);
          this.tooltips = installTooltips(this.surface.document);
          this.prepareClosedWait();
          this.surface.onClosed(() => {
            if (this.surface !== surface) { return; }
            // Browser chrome can close an auxiliary window without a native
            // approval bridge. Keep its pending saves in the owning App queue.
            if (!this.bridge && this.opened) { void this.drain().then(() => this.finish()).catch(error => this.recoverClosedSurface(error)); }
            else { this.run(() => this.finish()); }
          });
          if (!this.bridge) {
            surface.window.addEventListener("beforeunload", event => {
              queueMicrotask(() => {
                if (this.surface === surface && !surface.isClosed() && (event.defaultPrevented || event.returnValue)) {
                  this.vetoClose("Settings remained open because its close was cancelled.");
                }
              });
            });
          }
        } catch (error) {
          const failed = this.surface; this.surface = null; failed?.close();
          if (!(error instanceof PopoutError)) { reportError(error); }
          fallback = "Settings opened in this window because a separate window was unavailable.";
        }
      }
      if (!this.surface) { this.dialogHost.append(this.containerEl); if (!this.dialog.open) { this.dialog.showModal(); } }
      this.bindSurfaceEvents();
      this.message(fallback);
      this.renderNavigation();
    }
    return this.enqueue(async () => {
      const id = pageId ?? this.lastPage;
      const page = this.pages().find(item => item.id === id) ?? (pageId === undefined ? this.pages().find(item => item.id === "general") : undefined);
      if (!page) { throw new Error("The requested Settings page is unavailable."); }
      await this.select(page);
      if (this.surface) { this.bridge?.send("slopsidian:settings-focus", "slopsidian-settings"); }
      this.input.focus({ preventScroll: true });
    });
  }

  private async prepareSurface(surface: PopoutSurface, epoch: number, root: string | null): Promise<boolean> {
      const current = (): boolean => this.opened && !this.closing && this.epoch === epoch && this.root === root && this.app.vault.rootPath === root && !this.app.changingVault;
      let fallback = false;
      try { await surface.whenStylesReady!(); }
      catch (error) {
        if (!current() || this.surface !== surface || surface.isClosed()) { return false; }
        fallback = true;
        this.surface = null; surface.close(); this.tooltips?.dispose(); this.tooltips = null;
        if (!(error instanceof PopoutError)) { reportError(error); }
        this.dialogHost.append(this.containerEl); if (!this.dialog.open) { this.dialog.showModal(); }
        this.bindSurfaceEvents();
        this.message("Settings opened in this window because the separate window's styles were unavailable.");
      }
      if (!current() || (fallback ? this.surface !== null : this.surface !== surface || surface.isClosed())) { return false; }
      if (!fallback) { this.preparedSurfaces.add(surface); }
      return true;
  }

  private async select(page: SettingsPageAdapter): Promise<void> {
    const epoch = this.epoch;
    const current = this.pages().find(item => item.id === page.id);
    if (!current || current.owner !== page.owner) { throw new Error("This Settings page is no longer registered."); }
    if (this.selected?.owner === page.owner && this.selected.id === page.id) { this.renderNavigation(); return; }
    await this.selected?.whenIdle?.();
    // General's host preference is owned by this controller rather than a tab.
    // Navigation must retain its accepted intent until the same save drains.
    while (this.pending.size) { await Promise.all(this.pending); }
    if (!this.opened || epoch !== this.epoch || this.app.changingVault || this.root !== this.app.vault.rootPath || this.pages().find(item => item.id === page.id)?.owner !== page.owner) { throw new Error("This Settings page belongs to an inactive vault."); }
    await this.selected?.close();
    this.selected = null;
    if (!this.opened || epoch !== this.epoch || this.app.changingVault || this.root !== this.app.vault.rootPath || this.pages().find(item => item.id === page.id)?.owner !== page.owner) { throw new Error("This Settings page belongs to an inactive vault."); }
    this.heading.textContent = page.name;
    this.pageHost.replaceChildren(); this.pageHost.dataset.settingsPage = page.id;
    const hostIds: Record<string, string> = { core: "core-settings-host", community: "community-settings-host", files: "file-settings-host", appearance: "appearance-settings-host", editor: "editor-settings-host", hotkeys: "hotkey-settings-host" };
    this.pageHost.id = hostIds[page.id] ?? (page.plugin ? "plugin-settings-host" : "general-settings-host");
    try {
      await page.open(this.pageHost);
      if (!this.opened || epoch !== this.epoch || this.app.changingVault || this.root !== this.app.vault.rootPath || this.pages().find(item => item.id === page.id)?.owner !== page.owner) { throw new Error("This Settings page belongs to an inactive vault."); }
    } catch (error) {
      try { await page.close(); } catch (cleanupError) { reportError(cleanupError); }
      this.pageHost.replaceChildren(); this.renderNavigation();
      throw error;
    }
    this.selected = page; this.lastPage = page.id;
    this.content.scrollTop = 0; this.renderNavigation();
  }

  refresh(): void {
    this.renderNavigation();
    if (this.opened && !this.closing && !this.committing && this.selected && this.pages().find(page => page.id === this.selected!.id)?.owner !== this.selected.owner) {
      this.run(() => this.enqueue(async () => { const page = this.pages().find(item => item.id === "general"); if (page) { await this.select(page); } }));
    }
  }

  private navSection(container: HTMLElement, title: string, pages: SettingsPageAdapter[]): void {
    container.replaceChildren(); container.hidden = pages.length === 0;
    const heading = document.createElement("h3"); heading.className = "settings-nav-group-title"; heading.textContent = title; container.append(heading);
    for (const page of pages) {
      const button = document.createElement("button"); button.type = "button"; button.className = "settings-nav-button";
      button.dataset.settingsNavItem = ""; button.dataset.settingsNavLabel = page.name; button.dataset.settingsNavPage = page.id;
      button.dataset.settingsNavFocus = JSON.stringify(["page", page.id]);
      const ids: Record<string, string> = { appearance: "appearance-tab", editor: "editor-settings-tab", files: "files-links-tab", hotkeys: "hotkeys-tab", core: "core-plugins-tab", community: "community-plugins-tab" };
      if (ids[page.id]) { button.id = ids[page.id]; }
      if (page.plugin) { button.dataset.openPluginSettings = page.id.slice("plugin:".length); }
      if (page.id === this.selected?.id) { button.classList.add("is-active"); button.setAttribute("aria-current", "page"); }
      const label = document.createElement("span"); label.textContent = page.name; button.append(icon(page.icon), label);
      const activate = (): void => this.run(() => this.enqueue(() => this.select(page)));
      button.addEventListener("click", activate); this.activators.set(button, activate); container.append(button);
    }
  }

  private renderNavigation(): void {
    const doc = this.containerEl.ownerDocument, focused = doc.activeElement;
    const focusedKey = focused instanceof HTMLElement && this.navigation.contains(focused) ? focused.dataset.settingsNavFocus : undefined;
    const restoreFocus = (): void => {
      if (!focusedKey || !focused || focused.isConnected || doc.activeElement !== doc.body || !this.containerEl.isConnected || this.containerEl.inert) { return; }
      const replacement = [...this.navigation.querySelectorAll<HTMLButtonElement>("[data-settings-nav-focus]")]
        .find(button => button.dataset.settingsNavFocus === focusedKey && !button.disabled && !button.closest("[hidden],[inert]"));
      (replacement ?? this.input).focus({ preventScroll: true });
    };
    const pages = this.pages();
    this.navSection(this.options, "Options", pages.filter(page => !page.plugin));
    this.navSection(this.pluginOptions, "Plugin settings", pages.filter(page => page.plugin));
    const query = this.input.value.trim(); this.results.replaceChildren(); this.firstResult = null;
    this.results.hidden = !query;
    if (!query) { restoreFocus(); return; }
    this.options.hidden = true; this.pluginOptions.hidden = true;
    const tabs: SettingsSearchTab[] = pages.map(page => {
      let definitions: readonly SettingDefinitionItem[] | undefined;
      try { definitions = page.definitions?.(); } catch { definitions = []; }
      return { id: page.id, name: page.name, icon: page.icon, definitions };
    });
    const groups = searchSettings(tabs, query);
    if (!groups.length) { const empty = document.createElement("p"); empty.dataset.settingsNavEmpty = ""; empty.setAttribute("role", "status"); empty.textContent = "No matching settings."; this.results.append(empty); }
    for (const group of groups) {
      const section = document.createElement("section"); section.className = "settings-search-group";
      const page = pages.find(item => item.id === group.tabId)!;
      this.resultOwners.set(group, { root: this.root, epoch: this.epoch, owner: page.owner });
      const header = this.resultButton(group, true); section.append(header);
      const key = group.tabId + ":" + group.definitionPath.join(".");
      const shown = this.expanded.has(key) ? group.results : group.results.slice(0, 3);
      for (const result of shown) {
        this.resultOwners.set(result, { root: this.root, epoch: this.epoch, owner: page.owner });
        const button = this.resultButton(result); section.append(button); this.firstResult ??= button;
      }
      this.firstResult ??= header;
      if (group.results.length > shown.length) {
        const more = document.createElement("button"); more.type = "button"; more.className = "settings-search-more";
        more.textContent = "Show more"; more.dataset.settingsSearchMore = "";
        more.dataset.settingsNavFocus = JSON.stringify(["more", group.tabId, group.definitionPath]);
        more.addEventListener("click", () => { this.expanded.add(key); this.renderNavigation(); }); section.append(more);
      }
      this.results.append(section);
    }
    restoreFocus();
  }

  private resultButton(result: SettingsSearchResult, header = false): HTMLButtonElement {
    const button = document.createElement("button"); button.type = "button";
    button.className = header ? "settings-search-heading" : "settings-search-result";
    button.dataset.settingsSearchResult = result.kind; button.dataset.settingsSearchTab = result.tabId;
    button.dataset.settingsNavFocus = JSON.stringify(["search", result.kind, result.tabId, result.definitionPath]);
    button.dataset.settingsDefinitionPath = result.definitionPath.join(".");
    if (header && result.kind === "page") {
      const context = [result.tabName, ...result.pagePath.slice(0, -1)].join(" › ");
      const breadcrumb = document.createElement("span"); breadcrumb.className = "settings-search-breadcrumb"; breadcrumb.textContent = context;
      button.append(breadcrumb); button.setAttribute("aria-label", context + " › " + result.name);
    }
    const name = document.createElement("span"); name.className = "settings-search-name"; name.textContent = result.name; button.append(name);
    if (result.description && !header) { const desc = document.createElement("span"); desc.className = "settings-search-description"; desc.textContent = result.description; button.append(desc); }
    const activate = (): void => this.run(() => this.activate(result));
    button.addEventListener("click", activate); this.activators.set(button, activate); return button;
  }

  async activate(result: SettingsSearchResult): Promise<void> {
    const held = this.resultOwners.get(result), page = this.pages().find(item => item.id === result.tabId);
    if (!held || !page || held.owner !== page.owner || held.root !== this.app.vault.rootPath || held.epoch !== this.epoch) { throw new Error("This Settings search result is stale. Search again in the current vault."); }
    await this.enqueue(async () => {
      await this.select(page);
      if (result.definition && !await page.navigate?.(result)) { throw new Error("This preference changed or is no longer available. Search again."); }
      // This metadata-search extension retains its query/results after activation.
    });
  }

  private drain(): Promise<void> {
    if (this.closing) { return this.closing; }
    this.containerEl.inert = true;
    const current = this.operation;
    const operation = (async () => {
      await current;
      while (this.pending.size) { await Promise.all(this.pending); }
      await this.selected?.whenIdle?.();
    })();
    this.closing = operation;
    void operation.catch(() => { if (this.closing === operation) { this.closing = null; this.containerEl.inert = false; } });
    return operation;
  }

  async close(): Promise<void> {
    if (!this.opened) { return; }
    const surface = this.surface;
    await this.drain();
    if (surface && !surface.isClosed()) {
      if (!this.nativeClosed) { this.prepareClosedWait(); }
      const closed = this.nativeClosed!;
      surface.close();
      await closed;
    } else { await this.finish(); }
  }

  private vetoClose(message: string): void {
    this.closing = null; this.containerEl.inert = false;
    this.rejectClosed?.(new Error(message)); this.rejectClosed = null; this.resolveClosed = null; this.nativeClosed = null;
    this.message(message, true);
  }

  private prepareClosedWait(): void {
    this.nativeClosed = new Promise((resolve, reject) => { this.resolveClosed = resolve; this.rejectClosed = reject; });
    // Native X closes need no public waiter, but failures still keep the UI open.
    void this.nativeClosed.catch(() => {});
  }

  private recoverClosedSurface(error: unknown): void {
    this.surface = null; this.tooltips?.dispose(); this.tooltips = null; this.closing = null;
    document.adoptNode(this.containerEl); this.dialogHost.append(this.containerEl); this.containerEl.inert = false;
    this.bindSurfaceEvents();
    if (!this.dialog.open) { this.dialog.showModal(); }
    this.recoverGeneral?.();
    this.failure(error);
  }

  private finish(): Promise<void> {
    if (this.committing) { return this.committing; }
    if (!this.opened) { this.resolveClosed?.(); this.resolveClosed = null; return Promise.resolve(); }
    const operation = (async () => {
      this.finishing = true;
      try {
        await this.selected?.close();
        this.opened = false; this.epoch++; this.selected = null; this.closing = null; this.closeRequest = 0; this.recoverGeneral = null;
        this.tooltips?.dispose(); this.tooltips = null;
        this.surface = null;
        if (this.dialog.open) { this.dialog.close(); }
        document.adoptNode(this.containerEl); this.containerEl.remove(); this.containerEl.inert = false;
        this.input.value = ""; this.expanded.clear();
        this.resolveClosed?.(); this.resolveClosed = null; this.rejectClosed = null; this.nativeClosed = null;
        if (this.focusBefore?.isConnected) { this.focusBefore.focus({ preventScroll: true }); }
        this.focusBefore = null;
      } catch (error) {
        this.rejectClosed?.(error instanceof Error ? error : new Error(String(error)));
        this.recoverClosedSurface(error);
        throw error;
      } finally { this.finishing = false; }
    })();
    this.committing = operation;
    void operation.finally(() => { if (this.committing === operation) { this.committing = null; } }).catch(() => {});
    return operation;
  }

  /** The General page's ordinary, versioned preference write. Host choice changes on next open. */
  renderGeneral(container: HTMLElement, about: HTMLTemplateElement | null): void {
    const row = this.generalRow = document.createElement("div"); row.className = "setting-item";
    const info = document.createElement("div"); info.className = "setting-item-info";
    const name = document.createElement("div"); name.className = "setting-item-name"; name.textContent = "Open Settings in a new window";
    const description = document.createElement("div"); description.className = "setting-item-description"; description.textContent = "Use a separate window for Settings. Changes apply the next time Settings opens.";
    info.append(name, description);
    const controls = document.createElement("div"); controls.className = "setting-item-control";
    const vault = this.app.vault, configuration = this.app.configuration, root = vault.rootPath, epoch = this.epoch;
    const rootNode = vault.getRoot(), adapterOwner = vault.getAdapterOwner(), configurationOwner = configuration.getOwner();
    let doc = container.ownerDocument;
    const sourceCurrent = (): boolean => this.opened && this.epoch === epoch && this.root === root && !this.app.changingVault
      && this.app.vault === vault && vault.rootPath === root && vault.getRoot() === rootNode && vault.getAdapterOwner() === adapterOwner
      && this.app.configuration === configuration && configuration.getOwner() === configurationOwner;
    const current = (): boolean => sourceCurrent() && this.generalRow === row && this.pageHost.contains(row) && row.isConnected
      && row.ownerDocument === doc && this.containerEl.ownerDocument === doc && !doc.defaultView?.closed;
    const toggle = new ToggleComponent(controls).setValue(this.app.vault.getConfig("settingsPopoutWindow") !== false)
      .setTooltip(name.textContent).setDisabled(!this.app.vault.rootPath || this.app.changingVault);
    toggle.toggleEl.dataset.settingsPopout = "";
    toggle.onChange(value => {
      if (!current() || this.closing || this.committing || toggle.toggleEl.disabled) { return; }
      toggle.setDisabled(true);
      const operation = configuration.update("app", data => { if (!sourceCurrent()) { throw new Error("The Settings preference belongs to an inactive vault or configuration owner."); } data.settingsPopoutWindow = value; });
      this.pending.add(operation); return operation.catch(error => {
        if (current()) { toggle.setValue(vault.getConfig("settingsPopoutWindow") !== false); this.failure(error); }
        else { reportError(error); }
      }).finally(() => { this.pending.delete(operation); if (current()) { toggle.setDisabled(false); } });
    });
    this.recoverGeneral = () => {
      // Only the controller's explicit recovery may hand this same row to the
      // owned main document. Arbitrary adoption or a retired source stays inert.
      if (!sourceCurrent() || this.generalRow !== row || !this.pageHost.contains(row) || !this.dialogHost.contains(this.containerEl)
        || row.ownerDocument !== document || this.containerEl.ownerDocument !== document) { return; }
      doc = document;
      toggle.setValue(vault.getConfig("settingsPopoutWindow") !== false).setDisabled(!root);
    };
    row.append(info, controls); container.append(row);
    // Parsed HTML populates template.content; Blazor creates ordinary child
    // nodes through DOM APIs. Both hosts must retain the existing About text.
    if (about) { container.append(...Array.from(about.content.childNodes.length ? about.content.childNodes : about.childNodes, node => node.cloneNode(true))); }
  }

  navigateGeneral(result: SettingsSearchResult): boolean {
    if (result.definition !== this.generalDefinitions[0] || result.definitionPath.join(".") !== "0" || !this.generalRow?.isConnected) { return false; }
    this.generalRow.scrollIntoView({ block: "center" }); this.generalRow.querySelector<HTMLButtonElement>("[data-settings-popout]")?.focus({ preventScroll: true });
    const row = this.generalRow; row.classList.add("settings-search-highlight");
    (row.ownerDocument.defaultView ?? window).setTimeout(() => row.classList.remove("settings-search-highlight"), 1800);
    return true;
  }
}
