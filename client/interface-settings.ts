import type { App } from "./app";
import type { VaultConfigurationDocument } from "./contracts";
import { reportError } from "./dom";
import { SettingTab, type SettingDefinitionItem } from "./settings";
import { MarkdownView } from "./workspace";

export type InterfacePreferenceKey = "showRibbon" | "showViewHeader" | "showInlineTitle";
type Documents = { app: VaultConfigurationDocument; appearance: VaultConfigurationDocument };

/** Obsidian loads legacy app values over appearance; new interface values belong to appearance. */
export function interfacePreference(key: InterfacePreferenceKey, documents: Documents, existingConfiguration: boolean): { value: boolean; valid: boolean; id: keyof Documents } {
  const id = key === "showInlineTitle" || Object.hasOwn(documents.app.data, key) ? "app" : "appearance";
  const value = documents[id].data[key], fallback = key !== "showRibbon" || existingConfiguration;
  return { id, value: typeof value === "boolean" ? value : fallback, valid: value === undefined || typeof value === "boolean" };
}

/** Shared shell preferences, with vault-lifetime observation and version-bound Settings controls. */
export class InterfaceSettings extends SettingTab {
  private documents: Documents | null = null;
  private existingConfiguration = true;
  private root: string | null = null;
  private vaultEpoch = 0;
  private pageEpoch = 0;
  private pageDocuments: Documents | null = null;
  private readonly stops: (() => void)[] = [];
  private writes: Promise<void> = Promise.resolve();
  private saving = 0;
  private failure = "";
  private readonly watchFailures = new Map<string, string>();
  private opening = 0;

  constructor(app: App) {
    super(app); this.containerEl.dataset.interfaceSettings = "";
    app.registerLeaveGuard(async () => { await this.whenIdle(); await this.closeSettings(); });
    app.workspace.on("layout-change", () => { if (this.ready) { this.paint(); } });
    this.paint();
  }

  get ready(): boolean { return !!this.documents && !!this.root && this.root === this.app.vault.rootPath; }
  get ribbonVisible(): boolean { return this.getPreference("showRibbon"); }
  getPreference(key: InterfacePreferenceKey): boolean { return this.documents ? interfacePreference(key, this.documents, this.existingConfiguration).value : true; }

  clear(): void {
    this.vaultEpoch++; this.pageEpoch++; this.opening++;
    this.stops.splice(0).forEach(stop => stop());
    this.documents = null; this.pageDocuments = null; this.root = null; this.failure = ""; this.watchFailures.clear();
    this.existingConfiguration = true;
    this.paint();
  }

  async restore(): Promise<void> {
    const root = this.app.vault.rootPath, epoch = ++this.vaultEpoch;
    this.stops.splice(0).forEach(stop => stop());
    this.documents = null; this.root = root; this.failure = ""; this.watchFailures.clear();
    if (!root) { this.paint(); return; }
    const [app, appearance, directoryExists] = await Promise.all([
      this.app.configuration.read("app"), this.app.configuration.read("appearance"), this.app.vault.adapter.exists(this.app.vault.configDir),
    ]);
    this.assertOwner(root, epoch);
    if (app.root !== root || appearance.root !== root) { throw new Error("The Interface preferences belong to another vault."); }
    this.existingConfiguration = directoryExists || app.version !== null || appearance.version !== null;
    let documents = { app, appearance };
    // Persist the new-vault default once so creating configuration later cannot flip the ribbon on next startup.
    if (!this.existingConfiguration && !Object.hasOwn(app.data, "showRibbon") && !Object.hasOwn(appearance.data, "showRibbon")) {
      const saved = await this.app.configuration.write(appearance, { ...appearance.data, showRibbon: false });
      this.assertOwner(root, epoch); documents = { app, appearance: saved };
    }
    this.documents = documents;
    for (const id of ["app", "appearance"] as const) {
      this.stops.push(this.app.configuration.watch(id, accepted => {
        if (epoch !== this.vaultEpoch || !this.documents || root !== this.app.vault.rootPath || accepted.root !== root || this.app.changingVault) { return; }
        this.watchFailures.delete(id); this.failure = [...this.watchFailures.values()].at(-1) ?? "";
        this.documents = { ...this.documents, [id]: accepted };
        this.paint();
        if (!this.saving && this.pageDocuments && !this.containerEl.contains(this.containerEl.ownerDocument.activeElement)) {
          this.pageDocuments = this.documents; this.update();
        }
      }, error => {
        if (epoch !== this.vaultEpoch || root !== this.app.vault.rootPath || this.app.changingVault) { return; }
        const message = error instanceof Error ? error.message : String(error);
        if (this.watchFailures.get(id) === message) { return; }
        this.watchFailures.set(id, message); this.recordFailure(error);
      }));
    }
    this.paint();
  }

  recordFailure(error: unknown): void {
    this.failure = error instanceof Error ? error.message : String(error);
    reportError(error); this.refreshDomState();
  }

  private assertOwner(root: string | null, epoch: number): void {
    if (!root || root !== this.app.vault.rootPath || epoch !== this.vaultEpoch) { throw new Error("These Interface preferences belong to an inactive vault."); }
  }

  private paint(): void {
    const documents = this.documents, root = this.app.vault.rootPath;
    const ribbon = documents ? interfacePreference("showRibbon", documents, this.existingConfiguration).value : true;
    const header = documents ? interfacePreference("showViewHeader", documents, this.existingConfiguration).value : true;
    const docs = new Set<Document>([this.containerEl.ownerDocument]);
    for (const leaf of this.app.workspace.leaves()) {
      docs.add(leaf.containerEl.ownerDocument);
      if (leaf.view instanceof MarkdownView && leaf.view.session?.originRoot === root) { leaf.view.refreshInterface(); }
    }
    let changed = false;
    for (const doc of docs) {
      const focused = doc.activeElement;
      changed ||= doc.body.classList.contains("show-ribbon") !== ribbon || doc.body.classList.contains("show-view-header") !== header;
      doc.body.classList.toggle("show-ribbon", ribbon); doc.body.classList.toggle("show-view-header", header);
      if (!ribbon && focused instanceof HTMLElement && focused.closest(".workspace-ribbon")) { doc.getElementById("left-sidebar-toggle")?.focus({ preventScroll: true }); }
    }
    this.app.workspace.refreshChrome();
    if (changed) { this.app.workspace.trigger("interface-change"); }
  }

  override async whenIdle(): Promise<void> { await super.whenIdle(); await this.writes; }

  async open(container: HTMLElement): Promise<void> {
    const opening = ++this.opening, root = this.app.vault.rootPath;
    await this.closeOwnedPage();
    if (opening !== this.opening || !container.isConnected) { return; }
    if (!this.ready) { await this.restore(); }
    if (opening !== this.opening || root !== this.app.vault.rootPath || !this.documents || !container.isConnected) { return; }
    this.pageDocuments = this.documents;
    container.replaceChildren(this.containerEl);
    await this.showSettings();
  }

  override async closeSettings(): Promise<void> {
    this.opening++; await this.closeOwnedPage();
  }

  private async closeOwnedPage(): Promise<void> {
    this.pageEpoch++; await super.closeSettings(); this.pageDocuments = null;
  }

  override getControlValue(key: string): unknown {
    if (!this.isPreference(key)) { throw new Error("This Interface preference is not supported."); }
    const documents = this.pageDocuments ?? this.documents;
    return documents ? interfacePreference(key, documents, this.existingConfiguration).value : key !== "showRibbon" || this.existingConfiguration;
  }

  private isPreference(key: string): key is InterfacePreferenceKey { return ["showRibbon", "showViewHeader", "showInlineTitle"].includes(key); }

  override setControlValue(key: string, value: unknown): Promise<void> {
    if (!this.isPreference(key) || typeof value !== "boolean") { return Promise.reject(new Error("Interface preferences require a supported Boolean value.")); }
    const root = this.root, epoch = this.vaultEpoch, pageEpoch = this.pageEpoch;
    return this.enqueue(async () => {
      this.assertOwner(root, epoch);
      const documents = this.pageDocuments;
      if (!documents || pageEpoch !== this.pageEpoch || !this.pageDocuments || !this.containerEl.isConnected || this.app.changingVault) { throw new Error("These Interface controls belong to an inactive page."); }
      const current = this.documents;
      if (!current || interfacePreference(key, current, this.existingConfiguration).id !== interfacePreference(key, documents, this.existingConfiguration).id) { throw new Error("The preference owner changed; reopen Interface settings before saving."); }
      this.saving++;
      try {
        const id = interfacePreference(key, documents, this.existingConfiguration).id, previous = documents[id];
        const saved = await this.app.configuration.write(previous, { ...previous.data, [key]: value });
        this.assertOwner(root, epoch);
        this.documents = { ...this.documents!, [id]: saved };
        if (pageEpoch === this.pageEpoch) { this.pageDocuments = this.documents; }
        this.paint();
      } finally { this.saving--; }
    });
  }

  /** Awaited command/API path: read the latest owner, then commit one versioned preference document. */
  setRibbonVisible(value: unknown): Promise<void> {
    if (typeof value !== "boolean") { return Promise.reject(new Error("Show ribbon must be Boolean.")); }
    const root = this.root, epoch = this.vaultEpoch;
    return this.enqueue(async () => {
      this.assertOwner(root, epoch);
      if (!this.ready || this.app.changingVault) { throw new Error("Open a ready vault before changing its ribbon."); }
      const [app, appearance] = await Promise.all([this.app.configuration.read("app"), this.app.configuration.read("appearance")]);
      this.assertOwner(root, epoch);
      const documents = { app, appearance }, id = interfacePreference("showRibbon", documents, this.existingConfiguration).id;
      const saved = await this.app.configuration.write(documents[id], { ...documents[id].data, showRibbon: value });
      this.assertOwner(root, epoch); this.documents = { ...this.documents!, [id]: saved }; this.paint();
      if (this.ribbonVisible !== value) { throw new Error("The ribbon preference changed while saving; use its current state before trying again."); }
    });
  }

  private enqueue(action: () => Promise<void>): Promise<void> {
    const operation = this.writes.then(action, action); this.writes = operation.catch(() => {}); return operation;
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    const documents = this.pageDocuments ?? this.documents;
    const desc = (key: InterfacePreferenceKey, text: string): string => (this.failure ? this.failure + " " : "")
      + (documents && !interfacePreference(key, documents, this.existingConfiguration).valid ? "The saved value is invalid; the default is used until you choose a Boolean value. " : "") + text;
    return [
      { name: "Show ribbon", desc: desc("showRibbon", "Show the vertical action ribbon. Settings and vault controls remain in the sidebar footer."), aliases: ["hide ribbon", "sidebar actions"], control: { type: "toggle", key: "showRibbon", defaultValue: false } },
      { name: "Show tab title bar", desc: desc("showViewHeader", "Show the title and navigation actions above each pane. Tab menus remain available when the title bar is hidden."), aliases: ["navigation bar", "view header"], control: { type: "toggle", key: "showViewHeader", defaultValue: true } },
      { name: "Show inline title", desc: desc("showInlineTitle", "Show the note title above its content without adding it to the note text."), control: { type: "toggle", key: "showInlineTitle", defaultValue: true } },
    ];
  }
}
