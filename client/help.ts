import type { App } from "./app";
import { getBrowserHost } from "./contracts";
import { reportError } from "./dom";
import { icon } from "./icons";
import { Modal, Setting } from "./ui";
import { createHelpWindowHost, type PopoutHost, type PopoutSurface } from "./workspace-window";
import { helpGlyph } from "./help-icons";

export const HELP_WINDOW_NAME = "slopsidian-help";
export const HELP_DOCUMENTATION = "https://obsidian.md/help";
export const HELP_RESOURCES = [
  { id: "documentation", name: "Official help site", description: "Read Obsidian guides for notes, editing and core features.", action: "Visit", icon: "book-open", url: HELP_DOCUMENTATION },
  { id: "discord", name: "Discord chat", description: "Chat with the Obsidian community and ask workflow questions.", action: "Join", icon: "discord", url: "https://discord.gg/obsidianmd" },
  { id: "forum", name: "Official forum", description: "Find longer discussions, plugin help and shared workflows.", action: "Visit", icon: "message-circle", url: "https://forum.obsidian.md/" },
] as const;

export function helpDestination(value: unknown): string {
  if (typeof value !== "string" || !HELP_RESOURCES.some(resource => resource.url === value)) { throw new Error("Help can open only its configured documentation and community addresses."); }
  return value;
}

interface HelpBridge {
  sendSync(channel: string, ...args: unknown[]): unknown;
  send(channel: string, ...args: unknown[]): void;
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
}
interface HelpOptions {
  native?: boolean;
  bridge?: HelpBridge | null;
  windowHost?: PopoutHost;
  external?: (url: string) => void | Promise<void>;
}

function nativeHost(): boolean { return !getBrowserHost() && Boolean((globalThis as { process?: { versions?: { electron?: string } } }).process?.versions?.electron); }
function nativeBridge(): HelpBridge {
  const bridge = (require("electron") as { ipcRenderer?: HelpBridge }).ipcRenderer;
  if (!bridge || typeof bridge.sendSync !== "function" || typeof bridge.send !== "function" || typeof bridge.invoke !== "function") { throw new Error("The native Help window bridge is unavailable."); }
  return bridge;
}
async function externalHelp(url: string): Promise<void> {
  helpDestination(url);
  if (nativeHost()) { await require("electron").shell.openExternal(url); }
  else { window.open(url, "_blank", "noopener,noreferrer"); }
}

/** App-wide Help: one owned desktop document, or the official documentation in a browser. */
export class HelpController {
  readonly native: boolean;
  private readonly bridge: HelpBridge | null;
  private readonly windowHost: PopoutHost;
  private readonly external: (url: string) => void | Promise<void>;
  private surface: PopoutSurface | null = null;
  private fallback: Modal | null = null;
  private epoch = 0;
  private root: string | null = null;
  private status: HTMLElement | null = null;
  private launching = false;
  private version: string | null = null;
  private events: AbortController | null = null;
  private readonly pending = new Set<Promise<unknown>>();

  constructor(private readonly app: App, options: HelpOptions = {}) {
    this.native = options.native ?? nativeHost();
    this.bridge = "bridge" in options ? options.bridge ?? null : this.native ? nativeBridge() : null;
    this.windowHost = options.windowHost ?? createHelpWindowHost();
    this.external = options.external ?? externalHelp;
    app.registerLeaveGuard(async () => { await this.whenIdle(); this.close(); });
  }

  get isOpen(): boolean { return Boolean(this.surface && !this.surface.isClosed() || this.fallback?.isOpen); }
  get hostDocument(): Document { return this.surface?.document ?? this.fallback?.contentEl.ownerDocument ?? document; }

  /** Fixed destinations keep Help dispatch separate from editable note links. */
  async openExternal(value: string): Promise<void> { await this.external(helpDestination(value)); }

  async openSandbox(): Promise<void> {
    if (!this.native || !this.bridge) { throw new Error("Sandbox vaults require the desktop application."); }
    const result = await this.bridge.invoke("vault:sandbox", "open");
    if (!result || typeof result !== "object") { throw new Error("The desktop host did not confirm that the sandbox vault opened."); }
  }

  open(): void {
    if (this.app.changingVault) { return; }
    if (!this.native) { this.track(this.openExternal(HELP_DOCUMENTATION), error => reportError(error)); return; }
    if (this.isOpen && this.root === this.app.vault.rootPath) {
      if (this.surface) { this.bridge?.send("slopsidian:help-focus", HELP_WINDOW_NAME); }
      else { this.fallback?.modalEl.focus({ preventScroll: true }); }
      return;
    }
    this.close();
    const epoch = ++this.epoch, root = this.root = this.app.vault.rootPath;
    this.events = new AbortController();
    let surface: PopoutSurface;
    try {
      if (!this.bridge || this.bridge.sendSync("slopsidian:help-prepare", HELP_WINDOW_NAME) !== true) { throw new Error("The native host refused the Help window."); }
      const info = this.bridge.sendSync("slopsidian:help-info", HELP_WINDOW_NAME) as { version?: unknown } | null;
      this.version = info && typeof info.version === "string" && info.version.length <= 80 && !/[\x00-\x1f\x7f]/.test(info.version) ? info.version : null;
      const support = this.windowHost.support(); if (!support.ok) { throw new Error(support.reason); }
      surface = this.windowHost.open("help", null, "Slopsidian Help");
    } catch {
      this.bridge?.send("slopsidian:help-cancel", HELP_WINDOW_NAME);
      const fallback = this.fallback = new Modal(this.app);
      fallback.setTitle("Help and support");
      fallback.contentEl.dataset.helpHost = "fallback";
      this.render(fallback.contentEl, epoch, root, "The separate Help window was unavailable. Help is shown here.");
      fallback.onClose = () => { if (this.fallback === fallback) { this.retire(); } };
      fallback.open(); return;
    }
    this.surface = surface;
    try {
      this.render(surface.root, epoch, root);
      surface.onClosed(() => { if (this.surface === surface) { this.retire(); } });
      surface.window.addEventListener("keydown", event => {
        if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) { return; }
        if (event.key === "Escape") { event.preventDefault(); this.close(); }
        else if (event.key === "F1") { event.preventDefault(); this.open(); }
      }, { signal: this.events.signal });
      this.bridge?.send("slopsidian:help-ready", HELP_WINDOW_NAME);
    } catch (error) { this.close(); throw error; }
  }

  close(): void {
    const surface = this.surface, fallback = this.fallback;
    this.retire();
    surface?.close(); fallback?.close();
  }

  async whenIdle(): Promise<void> { while (this.pending.size) { await Promise.allSettled([...this.pending]); } }

  private retire(): void {
    this.epoch++; this.events?.abort(); this.events = null;
    this.surface = null; this.fallback = null; this.root = null; this.status = null; this.launching = false; this.version = null;
  }

  private current(epoch: number, root: string | null, container: HTMLElement): boolean {
    return epoch === this.epoch && root === this.app.vault.rootPath && !this.app.changingVault && container.isConnected
      && Boolean(this.surface && !this.surface.isClosed() || this.fallback?.isOpen);
  }

  private track(operation: Promise<unknown>, rejected: (error: unknown) => void, done: () => void = () => {}): void {
    this.pending.add(operation);
    void operation.then(() => {}, rejected).finally(() => { this.pending.delete(operation); done(); });
  }

  private render(container: HTMLElement, epoch: number, root: string | null, explanation = ""): void {
    const doc = container.ownerDocument, screen = doc.createElement("section");
    screen.className = "help-screen"; screen.dataset.helpScreen = "";
    const brand = doc.createElement("header"); brand.className = "help-brand";
    const title = doc.createElement("h1"); title.textContent = "Slopsidian";
    const subtitle = doc.createElement("p"); subtitle.textContent = "Help and support";
    brand.append(icon("circle-help"), title, subtitle);
    if (this.version) { const version = doc.createElement("p"); version.dataset.helpVersion = ""; version.textContent = "Version " + this.version; brand.append(version); }
    screen.append(brand);
    if (explanation) { const message = doc.createElement("p"); message.className = "help-window-status"; message.dataset.helpFallback = ""; message.textContent = explanation; screen.append(message); }
    const resources = doc.createElement("div"); resources.className = "help-resources"; screen.append(resources);
    const current = () => this.current(epoch, root, screen);
    for (const resource of HELP_RESOURCES) {
      const row = new Setting(resources).setName(resource.name).setDesc(resource.description);
      row.settingEl.dataset.helpResource = resource.id;
      const mark = doc.createElement("span"); mark.className = "help-resource-icon"; mark.append(resource.id === "discord" ? helpGlyph(doc, "discord") : icon(resource.icon)); row.settingEl.prepend(mark);
      row.addButton(button => {
        button.setButtonText(resource.action); if (resource.id === "documentation") { button.setCta(); }
        button.buttonEl.dataset.helpAction = resource.id; button.buttonEl.title = resource.url;
        button.onClick(() => { if (current()) { this.track(this.openExternal(resource.url), error => { if (current()) { this.setStatus(error, true); } }); } });
      });
    }
    const sandbox = new Setting(resources).setName("Sandbox vault").setDesc("Try features in a separate temporary vault. Its changes are discarded when it closes.");
    sandbox.settingEl.dataset.helpResource = "sandbox";
    const mark = doc.createElement("span"); mark.className = "help-resource-icon"; mark.append(helpGlyph(doc, "experiment")); sandbox.settingEl.prepend(mark);
    sandbox.addButton(button => {
      button.setButtonText("Open"); button.buttonEl.dataset.helpAction = "sandbox";
      button.onClick(() => {
        if (!current() || this.launching) { return; }
        this.launching = true; button.setDisabled(true); this.setStatus("Opening sandbox vault…");
        const operation = this.openSandbox().then(() => { if (current()) { this.setStatus("Sandbox vault opened. Changes in it are temporary."); } });
        this.track(operation, error => { if (current()) { this.setStatus(error, true); } }, () => { if (current()) { this.launching = false; button.setDisabled(false); } });
      });
    });
    const status = this.status = doc.createElement("p"); status.className = "help-window-status"; status.dataset.helpStatus = ""; status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite"); screen.append(status);
    container.replaceChildren(screen);
  }

  private setStatus(value: unknown, failure = false): void {
    if (!this.status) { return; }
    this.status.textContent = value instanceof Error ? value.message : String(value);
    this.status.classList.toggle("is-error", failure); this.status.setAttribute("role", failure ? "alert" : "status");
  }
}
