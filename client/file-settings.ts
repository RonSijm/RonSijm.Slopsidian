import type { App } from "./app";
import type { VaultConfigurationDocument } from "./contracts";
import { SettingTab, type SettingDefinitionItem } from "./settings";
import type { Setting } from "./ui";
import type { EventRef } from "./events";
import { TFolder } from "./vault";
import { OpeningFileSuggest } from "./file-opening-suggestions";
import { ExcludedFilesModal } from "./excluded-files-modal";
import { isRegexFilter } from "./user-ignore";
import { rebuildVaultCache } from "./vault-cache-rebuild";
import { configurationDirectoryName } from "./config-directory";
import { DEFAULT_ATTACHMENT_FOLDER, FILE_LOCATION_OPTIONS, NOTE_LOCATION_OPTIONS, OPEN_BEHAVIOR_OPTIONS, FileLocationPreferences, attachmentLocationDraft, openingBehaviorDraft } from "./file-location-preferences";
export { validateFileSetting } from "./file-location-preferences";

type Field = { key: string; type: "text" | "file" | "folder" | "toggle" | "dropdown"; name: string; desc: string; aliases?: string[]; placeholder?: string; options?: Record<string, string> | (() => Record<string, string>); visible?: (model: Pick<FileLocationPreferences, "get">) => boolean };

export class FileSettings extends SettingTab {
  private model: FileLocationPreferences | null = null;
  private owner: (() => boolean) | null = null;
  private opening = 0;
  private reloading = false;
  private unwatch: (() => void) | null = null;
  private coreWatch: EventRef | null = null;
  private excludedModal: ExcludedFilesModal | null = null;
  private maintenance: Promise<void> | null = null;
  private rebuilding = false;
  private configurationRestart = false;
  private configurationDraft: { root: object; value: string; failure: string } | null = null;
  private readonly controls = new Set<() => void>();

  constructor(app: App, private readonly restartConfiguration?: (value: string, owned: () => boolean) => Promise<void>) {
    super(app); this.containerEl.dataset.fileSettings = "";
    app.registerLeaveGuard(() => this.closeSettings());
  }

  async open(container: HTMLElement): Promise<void> {
    const opening = ++this.opening;
    await this.closeOwned();
    const vault = this.app.vault, root = vault.rootPath, adapter = vault.adapter, rootNode = vault.getRoot(), configDir = vault.configDir, configuration = this.app.configuration, workspace = this.app.workspace, readOnly = vault.readOnly;
    const vaultOwner = vault.getAdapterOwner(), configurationOwner = configuration.getOwner();
    const document = await configuration.read("app");
    if (opening !== this.opening || !container.isConnected || this.app.changingVault || !root || document.root !== root || this.app.vault !== vault || vault.rootPath !== root || vault.adapter !== adapter || vault.getRoot() !== rootNode || vault.getAdapterOwner() !== vaultOwner || vault.configDir !== configDir || this.app.configuration !== configuration || configuration.getOwner() !== configurationOwner || this.app.workspace !== workspace || vault.readOnly !== readOnly) { return; }
    const doc = container.ownerDocument;
    const owner = (): boolean => this.owner === owner && this.app.vault === vault && vault.rootPath === root && vault.adapter === adapter && vault.getRoot() === rootNode && vault.getAdapterOwner() === vaultOwner && vault.configDir === configDir && vault.readOnly === readOnly && this.app.configuration === configuration && configuration.getOwner() === configurationOwner && this.app.workspace === workspace && !this.app.changingVault && this.containerEl.ownerDocument === doc && !doc.defaultView?.closed;
    this.owner = owner; this.replaceDocument(document);
    container.replaceChildren(this.containerEl);
    this.unwatch = configuration.watch("app", accepted => this.adopt(accepted), error => console.error(error));
    this.coreWatch = this.app.core.on("changed", () => this.publish());
    await this.showSettings();
  }

  override async closeSettings(): Promise<void> {
    // An unsuccessful close keeps its page, observer and controls usable for retry.
    await this.closeOwned(); this.opening++;
  }

  private async closeOwned(): Promise<void> {
    await super.closeSettings();
    this.excludedModal?.close(); this.excludedModal = null;
    this.maintenance = null;
    this.unwatch?.(); this.unwatch = null; this.owner = null; this.model = null;
    if (this.coreWatch) { this.coreWatch.emitter.offref(this.coreWatch); this.coreWatch = null; }
  }

  private replaceDocument(document: VaultConfigurationDocument): void {
    const model = new FileLocationPreferences(document, {
      current: () => this.model === model && this.owner?.() === true,
      write: (previous, data) => this.app.configuration.write(previous, data),
      changed: () => { if (this.model === model) { this.publish(); } },
    });
    this.model = model;
  }

  private adopt(document: VaultConfigurationDocument): void {
    if (!this.unwatch || !this.owner?.() || !this.containerEl.isConnected || this.model?.busy || this.model?.failed || this.excludedModal?.isOpen || this.reloading || this.containerEl.contains(this.containerEl.ownerDocument.activeElement)) { return; }
    if (document.root !== this.model?.document.root || document.version === this.model.document.version) { return; }
    this.replaceDocument(document); this.update();
  }

  private publish(): void { for (const sync of this.controls) { sync(); } }

  override getControlValue(key: string): unknown {
    if (this.model) { return this.model.get(key); }
    if (key === "defaultOpenAction" || key === "defaultOpenFilePath") {
      const draft = openingBehaviorDraft(super.getControlValue("openBehavior"));
      return key === "defaultOpenAction" ? draft.action : draft.path;
    }
    // Inactive-page search reads the existing configuration cache, without
    // opening a page, creating controls or writing a preference.
    if (["attachmentLocation", "attachmentFolder", "attachmentSubfolder"].includes(key)) {
      const draft = attachmentLocationDraft(super.getControlValue("attachmentFolderPath"));
      return key === "attachmentLocation" ? draft.location : key === "attachmentFolder" ? draft.folder : draft.subfolder;
    }
    if (key === "useWikiLinks") { return !super.getControlValue("useMarkdownLinks"); }
    const value = super.getControlValue(key);
    return key === "newFileFolderPath" && value === "/" ? "" : value;
  }

  override setControlValue(key: string, value: unknown): Promise<void> {
    if (!this.model || !this.owner?.() || this.reloading || !this.containerEl.isConnected || this.containerEl.closest("[inert]")) { return Promise.reject(new Error("These Files and links controls belong to an inactive page or vault.")); }
    return this.model.set(key, value);
  }

  override async whenIdle(): Promise<void> {
    await super.whenIdle();
    const model = this.model; if (model) { await model.whenIdle(); }
    await this.excludedModal?.whenIdle();
    await this.maintenance;
  }

  private async reload(): Promise<void> {
    const model = this.model, owner = this.owner;
    if (!model || !owner?.()) { throw new Error("Open Files and links settings before reloading."); }
    this.reloading = true; this.publish();
    try {
      await model.settled();
      const document = await this.app.configuration.read("app");
      if (!owner() || this.model !== model || document.root !== model.document.root) { throw new Error("These Files and links settings belong to an inactive page or vault."); }
      this.replaceDocument(document); this.update();
    } finally { this.reloading = false; this.publish(); }
  }

  private field(field: Field): SettingDefinitionItem {
    return { name: field.name, desc: field.desc, aliases: [field.key, ...(field.aliases ?? [])],
      searchable: () => !field.visible || field.visible(this.model ?? { get: key => this.getControlValue(key) }),
      render: setting => this.renderField(setting, field),
    };
  }

  private renderField(setting: Setting, field: Field): () => void {
    const model = this.model, owner = this.owner, doc = setting.settingEl.ownerDocument;
    let retired = false, input: HTMLInputElement | HTMLSelectElement | HTMLButtonElement;
    let suggest: OpeningFileSuggest | null = null;
    let setValue: (value: unknown) => void = () => {};
    const current = (): boolean => !retired && !!model && this.model === model && this.owner === owner && owner?.() === true && setting.settingEl.isConnected && setting.settingEl.ownerDocument === doc && this.containerEl.contains(setting.settingEl);
    const error = doc.createElement("div"); error.className = "setting-validation-message"; error.hidden = true; error.setAttribute("role", "alert"); setting.infoEl.append(error);
    setting.settingEl.dataset.settingKey = field.key;
    const save = async (value: unknown): Promise<void> => {
      if (!current() || this.reloading || setting.settingEl.closest("[inert]") || field.visible && !field.visible(model!) || value === model!.get(field.key) && !model!.hasFailure(field.key)) { return; }
      try { await model!.set(field.key, value, current); }
      catch { /* The owned model retains this failure for the inline field and close gate. */ }
      if (current()) { this.publish(); }
    };
    if (field.type === "dropdown") {
      setting.addDropdown(component => {
        input = component.selectEl;
        let signature = "";
        setValue = value => {
          const options = typeof field.options === "function" ? field.options() : field.options ?? {}, next = JSON.stringify(options);
          if (signature !== next) { component.selectEl.replaceChildren(); component.addOptions(options); signature = next; }
          const text = typeof value === "string" && Object.hasOwn(options, value) ? value : "__unsupported";
          if (text === "__unsupported" && ![...component.selectEl.options].some(option => option.value === text)) { component.addOption(text, field.key === "defaultOpenAction" && value === "daily" ? "Daily note (enable Daily notes)" : "Unsupported saved value"); }
          component.setValue(text);
        };
        component.onChange(value => {
          const options = typeof field.options === "function" ? field.options() : field.options ?? {};
          return value === "__unsupported" || !Object.hasOwn(options, value) ? undefined : save(value);
        });
      });
    } else if (field.type === "toggle") {
      setting.addToggle(component => { input = component.toggleEl; setValue = value => component.setValue(field.key === "uriCallbacks" ? value === true : Boolean(value)); component.onChange(save); });
    } else {
      setting.addText(component => {
        input = component.inputEl; component.setPlaceholder(field.placeholder ?? "");
        setValue = value => { const text = typeof value === "string" ? value : ""; if (component.getValue() !== text) { component.setValue(text); } };
        component.onChange(save);
        if (field.type === "file") { suggest = new OpeningFileSuggest(this.app, component.inputEl, () => current() && !this.reloading && !setting.settingEl.hidden && !setting.settingEl.closest("[inert]") && (!field.visible || field.visible(model!))); }
        if (field.type === "folder") {
          const choices = doc.createElement("datalist"); choices.id = "file-settings-path-" + crypto.randomUUID();
          for (const file of this.app.vault.getAllLoadedFiles()) {
            if (file instanceof TFolder) { const option = doc.createElement("option"); option.value = file.path; choices.append(option); }
          }
          input.setAttribute("list", choices.id); setting.controlEl.append(choices);
        }
      });
    }
    const sync = (): void => {
      if (retired || !model || this.model !== model) { return; }
      setting.settingEl.hidden = field.visible ? !field.visible(model) : false;
      if (setting.settingEl.hidden) { suggest?.close(); }
      setValue(model.get(field.key));
      input.disabled = this.reloading || !this.owner?.();
      input.setAttribute("aria-label", field.name);
      const failure = model.error(field.key); error.hidden = failure === undefined;
      error.textContent = failure === undefined ? "" : failure instanceof Error ? failure.message : String(failure);
      if (field.key === "uriCallbacks" && typeof model.get(field.key) !== "boolean" && failure === undefined) { error.hidden = false; error.textContent = "The saved callback preference is unsupported; callbacks are disabled. Toggle to replace it with a Boolean value."; }
    };
    this.controls.add(sync); sync();
    return () => { retired = true; suggest?.dispose(); this.controls.delete(sync); };
  }

  private renderExcluded(setting: Setting): () => void {
    const model = this.model, owner = this.owner, document = setting.settingEl.ownerDocument;
    let retired = false, button!: HTMLButtonElement;
    const current = (): boolean => !retired && this.model === model && this.owner === owner && owner?.() === true && setting.settingEl.isConnected && this.containerEl.contains(setting.settingEl) && setting.settingEl.ownerDocument === document;
    setting.settingEl.dataset.settingKey = "userIgnoreFilters";
    setting.addButton(component => { button = component.buttonEl; component.setButtonText("Manage").onClick(() => {
      if (!current() || !model || this.reloading || this.excludedModal || setting.settingEl.closest("[inert]")) { return; }
      let expectedFilters = JSON.stringify(model.get("userIgnoreFilters"));
      let modal: ExcludedFilesModal;
      modal = new ExcludedFilesModal(this.app, model.get("userIgnoreFilters"), {
        current: () => current() && this.excludedModal === modal,
        save: (value, owned) => {
          if (JSON.stringify(model.get("userIgnoreFilters")) !== expectedFilters) { return Promise.reject(new Error("Excluded files changed while this dialog was open. Reopen Manage before saving its filters.")); }
          const saving = model.set("userIgnoreFilters", value, () => current() && owned());
          expectedFilters = JSON.stringify(model.get("userIgnoreFilters"));
          return saving;
        },
        closed: () => { if (this.excludedModal === modal) { this.excludedModal = null; this.publish(); } },
      });
      this.excludedModal = modal; modal.open(document);
    }); });
    const sync = (): void => {
      if (retired || !model || this.model !== model) { return; }
      button.disabled = !current() || this.reloading || !!this.excludedModal || !!setting.settingEl.closest("[inert]");
      setting.descEl.textContent = "Excluded files will be hidden in Search, Graph View, and Unlinked Mentions, less noticeable in Quick Switcher and link suggestions.";
      const value = model.get("userIgnoreFilters");
      if (Array.isArray(value)) {
        const list = document.createElement("ul");
        for (const raw of value) { const item = document.createElement("li"); item.textContent = typeof raw === "string" ? raw : JSON.stringify(raw); if (typeof raw === "string" && isRegexFilter(raw)) { const flair = document.createElement("span"); flair.className = "flair mod-flat"; flair.textContent = "Regex"; item.append(flair); } list.append(item); }
        setting.descEl.append(list);
      }
      const failure = model.error("userIgnoreFilters");
      if (failure !== undefined) { const error = document.createElement("div"); error.className = "setting-validation-message"; error.setAttribute("role", "alert"); error.textContent = failure instanceof Error ? failure.message : String(failure); setting.descEl.append(error); }
      const issues = this.app.metadataCache.getUserIgnoreIssues();
      if (issues.length) { const warning = document.createElement("div"); warning.className = "setting-validation-message"; warning.textContent = "Some filters could not be applied: " + issues.map(issue => String(issue.filter) + ": " + issue.message).join("; "); setting.descEl.append(warning); }
    };
    this.controls.add(sync); sync();
    return () => { retired = true; this.controls.delete(sync); this.excludedModal?.close(); };
  }

  private renderRebuild(setting: Setting): () => void {
    const model = this.model, owner = this.owner;
    let retired = false, busy = false, button!: HTMLButtonElement, operation: Promise<void> | null = null;
    const current = (): boolean => !retired && !!model && this.model === model && this.owner === owner && owner?.() === true && setting.settingEl.isConnected && this.containerEl.contains(setting.settingEl) && !setting.settingEl.closest("[inert]");
    setting.settingEl.dataset.settingKey = "rebuildVaultCache";
    const status = setting.settingEl.ownerDocument.createElement("div"); status.className = "setting-item-description"; status.setAttribute("role", "status"); setting.infoEl.append(status);
    setting.addButton(component => { button = component.buttonEl; component.setButtonText("Rebuild").setWarning().onClick(() => {
      if (!current() || busy || this.rebuilding || this.reloading) { return; }
      this.rebuilding = true;
      busy = true; button.disabled = true; status.className = "setting-item-description"; status.textContent = "Rebuilding vault cache…";
      operation = (async () => {
        try { await model!.whenIdle(); await rebuildVaultCache(this.app, current); if (current()) { status.textContent = "Vault cache rebuilt."; } }
        catch (error) { if (current()) { status.className = "setting-validation-message"; status.textContent = error instanceof Error ? error.message : String(error); } }
        finally { busy = false; this.rebuilding = false; this.publish(); if (current()) { button.disabled = false; } }
      })();
      this.maintenance = operation;
      return operation;
    }); });
    const sync = (): void => { button.disabled = this.rebuilding || this.reloading || !current(); }; this.controls.add(sync); sync();
    return () => { retired = true; this.controls.delete(sync); };
  }

  private renderConfigDirectory(setting: Setting): () => void {
    const owner = this.owner, vault = this.app.vault, document = setting.settingEl.ownerDocument;
    const root = vault.getRoot();
    if (this.configurationDraft?.root !== root) { this.configurationDraft = { root, value: vault.configDir === ".obsidian" ? "" : vault.configDir, failure: "" }; }
    const draft = this.configurationDraft;
    let retired = false, value = draft.value;
    let input!: HTMLInputElement, button!: HTMLButtonElement;
    const current = (): boolean => !retired && this.owner === owner && owner?.() === true && setting.settingEl.isConnected && this.containerEl.contains(setting.settingEl) && setting.settingEl.ownerDocument === document && !setting.settingEl.closest("[inert]");
    setting.settingEl.dataset.settingKey = "configDir";
    const status = document.createElement("div"); status.className = "setting-validation-message"; status.setAttribute("role", "status"); setting.infoEl.append(status);
    const sync = (): void => {
      if (retired) { return; }
      let invalid = "";
      try { configurationDirectoryName(value); } catch (error) { invalid = error instanceof Error ? error.message : String(error); }
      input.disabled = this.configurationRestart || !current();
      button.disabled = this.configurationRestart || !current() || !this.restartConfiguration || !!invalid || configurationDirectoryName(invalid ? "" : value) === vault.configDir;
      status.textContent = invalid || draft.failure || (this.configurationRestart ? "Saving open work and restarting…" : "");
      status.hidden = !status.textContent;
    };
    setting.addText(component => { input = component.inputEl; component.setPlaceholder(".obsidian").setValue(value); input.setAttribute("aria-label", "Override config folder"); component.onChange(next => { if (!current() || this.configurationRestart) { return; } value = next; draft.value = next; draft.failure = ""; sync(); }); });
    setting.addButton(component => { button = component.buttonEl; component.setButtonText("Relaunch").onClick(async () => {
      if (!current() || this.configurationRestart || !this.restartConfiguration) { return; }
      this.configurationRestart = true; draft.failure = ""; sync();
      // The leave guard closes this page. Its drain must not await the restart
      // that is itself waiting for the page to close.
      try { await this.restartConfiguration(value, current); }
      catch (error) { draft.failure = error instanceof Error ? error.message : String(error); }
      finally { this.configurationRestart = false; this.publish(); }
    }); });
    this.controls.add(sync); sync();
    return () => { retired = true; this.controls.delete(sync); };
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      { type: "group", items: [
        this.field({ key: "defaultOpenAction", type: "dropdown", name: "Default file to open", desc: "Choose which file to open when the app starts.", aliases: ["openBehavior", "Opening behavior", "Startup note"], options: () => this.app.core.isEnabled("daily-notes") ? OPEN_BEHAVIOR_OPTIONS : { "": OPEN_BEHAVIOR_OPTIONS[""], new: OPEN_BEHAVIOR_OPTIONS.new, file: OPEN_BEHAVIOR_OPTIONS.file } }),
        this.field({ key: "defaultOpenFilePath", type: "file", name: "File to open", desc: "Select a specific file to open by default.", aliases: ["openBehavior", "Startup file path"], visible: model => model.get("defaultOpenAction") === "file" }),
        this.field({ key: "newFileLocation", type: "dropdown", name: "Default location for new notes", desc: "Where newly created notes are placed.", aliases: ["newFileFolderPath", "New note folder"], options: NOTE_LOCATION_OPTIONS }),
        this.field({ key: "newFileFolderPath", type: "folder", name: "Folder to create new notes in", desc: "Newly created notes will appear in this folder.", aliases: ["New note folder"], placeholder: "Example: folder 1/folder 2", visible: model => model.get("newFileLocation") === "folder" }),
        this.field({ key: "attachmentLocation", type: "dropdown", name: "Default location for new attachments", desc: "Where newly added attachments are placed.", aliases: ["attachmentFolderPath", "Attachment folder"], options: FILE_LOCATION_OPTIONS }),
        this.field({ key: "attachmentFolder", type: "folder", name: "Attachment folder path", desc: "Place newly created attachment files in this folder.", aliases: ["attachmentFolderPath"], placeholder: DEFAULT_ATTACHMENT_FOLDER, visible: model => model.get("attachmentLocation") === "folder" }),
        this.field({ key: "attachmentSubfolder", type: "text", name: "Subfolder name", desc: "Place attachments in this subfolder under the current note's folder.", aliases: ["attachmentFolderPath", "Attachment subfolder path"], placeholder: DEFAULT_ATTACHMENT_FOLDER, visible: model => model.get("attachmentLocation") === "subfolder" }),
      ] },
      { type: "group", heading: "Links", items: [
        this.field({ key: "newLinkFormat", type: "dropdown", name: "New link format", desc: "What links to insert when auto-generating internal links.", options: { shortest: "Shortest path when possible", relative: "Path from current file", absolute: "Path from vault folder" } }),
        this.field({ key: "alwaysUpdateLinks", type: "toggle", name: "Automatically update internal links", desc: "Update internal links when files are renamed or moved. Turn this off to choose for each rename or move." }),
        this.field({ key: "useWikiLinks", type: "toggle", name: "Use [[Wikilinks]]", desc: "Generate [[links]] and ![[images]] instead of Markdown links and images. Disable this option to generate Markdown links instead.", aliases: ["useMarkdownLinks", "Use Markdown links"] }),
        this.field({ key: "showUnsupportedFiles", type: "toggle", name: "Show all file types", desc: "Show files with any extension in Files, even when no view can open them. Link to these files and enable the separate all-types option in Quick switcher.", aliases: ["Show unsupported files", "All file types"] }),
      ] },
      { type: "group", heading: "Trash", items: [
        this.field({ key: "promptDelete", type: "toggle", name: "Confirm before deleting files", desc: "Avoid accidentally deleting files." }),
        this.field({ key: "deleteUnlinkedAttachments", type: "dropdown", name: "Delete attachments when deleting files", desc: "Automatically remove attachments linked to the deleted file if they're not used elsewhere.", options: { ask: "Ask each time", always: "Always", never: "Never" } }),
        this.field({ key: "trashOption", type: "dropdown", name: "Deleted files", desc: "What happens to a file after you delete it.", options: { system: "Move to system trash", local: "Move to Obsidian trash (.trash folder)", none: "Permanently delete" } }),
      ] },
      { type: "group", heading: "Advanced", items: [
        { name: "Excluded files", desc: "Manage path and /regex/ filters for discovery results.", aliases: ["userIgnoreFilters", "Exclusions", "Ignore filters"], render: setting => this.renderExcluded(setting) },
        { name: "Override config folder", desc: "Use a different config folder than the default one. Must start with a dot.", aliases: ["configDir", "Configuration directory", "Relaunch"], render: setting => this.renderConfigDirectory(setting) },
        this.field({ key: "uriCallbacks", type: "toggle", name: "Allow URI callbacks", desc: "Enable the use of x-callback-url through x-success or x-error when handling Obsidian URIs.", aliases: ["x-callback-url", "x-success", "x-error"] }),
        { name: "Rebuild vault cache", desc: "Rebuilding the cache could take a few seconds to a few minutes depending on the size of your vault.", aliases: ["Reindex", "Metadata cache"], render: setting => this.renderRebuild(setting) },
      ] },
      { name: "Reload Files and links settings", desc: "Read external changes and discard unsaved choices on this page.", action: () => this.reload() },
    ];
  }
}
