import { getBrowserHost, type DotNetReference, type VaultDocument, type VaultSnapshot } from "./contracts";
import type { Editor } from "./editor";
import { TFile, Vault } from "./vault";
import { reportError } from "./dom";
import { BUILTIN_HOTKEYS } from "./builtin-hotkeys";
import { HotkeyManager, Keymap, Scope, type Hotkey, type PluginSettingTab } from "./ui";
import { MarkdownView, Workspace, type MarkdownFileInfo, type PaneType } from "./workspace";
import { CorePlugins } from "./core-plugins";
import { MetadataCache } from "./metadata";
import { SidebarViews } from "./sidebars";
import { OutgoingLinks } from "./outgoing-links";
import { registerDiscoveryViews } from "./discovery-views";
import { TextFileView, type ViewCreator } from "./views";
import { VaultConfiguration } from "./configuration";
import { validateFileSetting } from "./file-settings";
import { copyObsidianFileUrl, registerFileCopyMenu } from "./file-copy-menu";
import { registerNativeFileMenus, runNativeFileAction, canUseNativeFiles, captureNativeFileAction } from "./native-file-actions";
import { registerFileMoveMenus } from "./file-move";
import { registerFileWindowMenu } from "./file-window-menu";
import { obsidianFileUrl } from "./file-copy-path";
import { activeDoc } from "./realm";
import { isEditorDefaultPreference, validateEditorDefaultPreference } from "./editor-defaults";
import { isEditorIndentation, validateEditorIndentation } from "./editor-indentation";
import { isEditorOption, validateEditorOption } from "./editor-options";
import { InterfaceSettings } from "./interface-settings";
import { Ribbon } from "./ribbon";
import { Bookmarks } from "./bookmarks";
import { NamedWorkspaces } from "./named-workspaces";
import { FileManager } from "./file-manager";
import { MetadataTypeManager } from "./property-types";
import { Properties } from "./properties";
import { Graphs } from "./graph";
import { Canvases } from "./canvas";
import { PagePreviews } from "./page-preview";
import { SlashCommands } from "./slash-commands";
import { Slides } from "./slides";
import { FormatConverter } from "./format-converter";
import { NoteComposer } from "./note-composer";
import { WebViewers } from "./web-viewer";
import { Bases } from "./bases";
import { FileRecovery } from "./file-recovery";
import { AudioRecorder } from "./audio-recorder";
import { registerImageView } from "./image-view";
import { EditorStatus } from "./editor-status";
import { EditorSuggestions } from "./suggestions";
import { registerBuiltinSuggestions } from "./builtin-suggestions";
import { registerEditorSearchCommands } from "./editor-search-commands";
import { registerEditorFoldCommands } from "./editor-fold-commands";
import { registerEditorFormattingCommands } from "./editor-formatting-commands";
import { registerEditorSpellcheck } from "./editor-spellcheck";
import { refreshEditorPreferences } from "./editor-preferences";
import { ReadingView } from "./reading";
import { registerPrintExportCommands } from "./print-export";
import { Cli } from "./cli";
import { ObsidianProtocolRegistry } from "./protocol";
import { UriCallbacks } from "./uri-callbacks";
import { EmbedRegistry } from "./markdown-embed";
import { MarkdownAutosave } from "./markdown-autosave";
import { Attachments } from "./attachments";
import { Appearance } from "./appearance";
import { SecretStorage } from "./secret-storage";
import type { HelpController } from "./help";
import type { PluginHost } from "./plugin-host";
export { MarkdownView, Workspace, WorkspaceLeaf, WorkspaceSplit, WorkspaceTabs, WorkspaceSidedock } from "./workspace";

export interface Command {
  id: string;
  name: string;
  icon?: string;
  callback?: () => unknown;
  requiresFile?: boolean;
  checkCallback?: (checking: boolean) => boolean | void;
  editorCheckCallback?: (checking: boolean, editor: Editor, view: MarkdownFileInfo) => boolean | void;
  editorCallback?: (editor: Editor, view: MarkdownFileInfo) => unknown;
  hotkeys?: Hotkey[];
  repeatable?: boolean;
}

export interface ReviewedCommandExecution {
  readonly command: Command;
  readonly current: () => boolean;
}

export class Commands {
  readonly commands: Record<string, Command> = Object.create(null);
  private readonly registry = new Map<string, Command>();
  constructor(private readonly app: App) {}

  addCommand(command: Command): void {
    const hotkeys = command.hotkeys ?? BUILTIN_HOTKEYS[command.id]?.hotkeys;
    if (hotkeys) { this.app.hotkeyManager.addDefaultHotkeys(command.id, hotkeys); }
    this.registry.set(command.id, command);
    this.commands[command.id] = command;
  }

  removeCommand(id: string): void { this.registry.delete(id); delete this.commands[id]; this.app.hotkeyManager.removeDefaultHotkeys(id); }
  listCommands(): Command[] { return [...this.registry.values()]; }

  install(commands: readonly Command[]): () => void {
    const ids = new Set<string>();
    for (const command of commands) {
      if (ids.has(command.id) || this.registry.has(command.id)) {
        throw new Error(`Duplicate command: ${command.id}`);
      }
      ids.add(command.id);
    }
    commands.forEach(command => this.addCommand(command));
    return () => commands.forEach(command => this.removeCommand(command.id));
  }

  status(): { id: string; name: string; enabled: boolean }[] {
    return this.listCommands().map(command => ({ id: command.id, name: command.name, enabled: this.available(command) }));
  }

  private available(command: Command): boolean {
    if (this.app.vault?.readOnly && (command.editorCallback || command.editorCheckCallback || ["workspace:new-file", "workspace:save-file", "file-explorer:new-folder", "file-explorer:rename-file", "file-explorer:trash-file", "editor:toggle-markdown-autosave"].includes(command.id))) return false;
    if (command.requiresFile && !this.app.workspace.getActiveViewOfType(TextFileView)?.file) {
      return false;
    }
    if ((command.editorCallback || command.editorCheckCallback) && !this.app.workspace.activeEditor) {
      return false;
    }
    if (command.checkCallback) {
      try {
        return Boolean(command.checkCallback(true));
      } catch (error) {
        reportError(error);
        return false;
      }
    }
    if (command.editorCheckCallback) {
      try {
        const view = this.app.workspace.activeEditor;
        return Boolean(view && command.editorCheckCallback(true, view.editor, view));
      } catch (error) {
        reportError(error);
        return false;
      }
    }
    return true;
  }

  async execute(id: string, review?: ReviewedCommandExecution): Promise<void> {
    if (review) { return this.executeReviewed(id, review); }
    if (this.app.changingVault) {
      throw new Error("Wait for the vault change to finish before running commands.");
    }
    const command = this.registry.get(id);
    if (!command || !this.available(command)) {
      throw new Error(`Command is unavailable: ${id}`);
    }
    if (command.checkCallback) {
      if (command.checkCallback(false) === false) {
        throw new Error(`Command declined execution: ${id}`);
      }
    } else if (command.editorCheckCallback) {
      const view = this.app.workspace.activeEditor;
      if (!view || command.editorCheckCallback(false, view.editor, view) === false) {
        throw new Error(`Editor command declined execution: ${id}`);
      }
    } else if (command.editorCallback) {
      const view = this.app.workspace.activeEditor;
      if (!view) {
        throw new Error("Open a Markdown note before running this editor command.");
      }
      await command.editorCallback(view.editor, view);
    } else if (command.callback) {
      await command.callback();
    } else {
      throw new Error(`Command has no implemented callback: ${id}`);
    }
  }

  private async executeReviewed(id: string, review: ReviewedCommandExecution): Promise<void> {
    const command = review.command, vault = this.app.vault, readOnly = vault?.readOnly, view = this.app.workspace.activeEditor, editor = view?.editor, file = view?.file;
    const { callback, checkCallback, editorCallback, editorCheckCallback, name, requiresFile } = command;
    const same = (): boolean => this.app.vault === vault && vault?.readOnly === readOnly && this.registry.get(id) === command && this.commands[id] === command && command.id === id && command.name === name
      && command.requiresFile === requiresFile && command.callback === callback && command.checkCallback === checkCallback
      && command.editorCallback === editorCallback && command.editorCheckCallback === editorCheckCallback
      && (!(editorCallback || editorCheckCallback) || Boolean(view && this.app.workspace.activeEditor === view && view.editor === editor && view.file === file));
    const requireCurrent = (): void => {
      if (this.app.changingVault || !same()) { throw new Error("This reviewed command belongs to a changed context."); }
      const current = review.current();
      if (current !== true || this.app.changingVault || !same()) { throw new Error("This reviewed command belongs to a changed context."); }
    };
    requireCurrent();
    if (!this.available(command)) { throw new Error(`Command is unavailable: ${id}`); }
    requireCurrent();
    // Use the functions and editor captured before availability callbacks ran.
    if (checkCallback) {
      if (checkCallback.call(command, false) === false) { throw new Error(`Command declined execution: ${id}`); }
    } else if (editorCheckCallback) {
      if (!view || !editor || editorCheckCallback.call(command, false, editor, view) === false) { throw new Error(`Editor command declined execution: ${id}`); }
    } else if (editorCallback) {
      if (!view || !editor) { throw new Error("Open a Markdown note before running this editor command."); }
      await editorCallback.call(command, editor, view);
    } else if (callback) {
      await callback.call(command);
    } else { throw new Error(`Command has no implemented callback: ${id}`); }
  }

  isRunnable(id: string): boolean {
    const command = this.registry.get(id);
    return Boolean(command && !this.app.changingVault && this.available(command));
  }

  executeCommandById(id: string): boolean {
    const command = this.registry.get(id);
    if (!command || !this.available(command)) {
      return false;
    }
    this.execute(id).catch(reportError);
    return true;
  }
}

export class App {
  readonly vault: Vault;
  readonly workspace: Workspace;
  readonly markdownAutosave: MarkdownAutosave;
  readonly attachments: Attachments;
  readonly appearance: Appearance;
  readonly interface: InterfaceSettings;
  readonly ribbon: Ribbon;
  readonly viewRegistry: { readonly viewByType: Readonly<Record<string, ViewCreator>> };
  readonly editorSuggestions: EditorSuggestions;
  readonly metadataCache: MetadataCache;
  readonly metadataTypeManager: MetadataTypeManager;
  readonly commands = new Commands(this);
  readonly hotkeyManager = new HotkeyManager({
    dispatch: id => this.commands.executeCommandById(id),
    isRepeatable: id => Boolean(this.commands.commands[id]?.repeatable),
    isRunnable: id => this.commands.isRunnable(id),
    isApplication: id => id in BUILTIN_HOTKEYS,
    allowInModal: id => BUILTIN_HOTKEYS[id]?.inModal === true,
    store: {
      ready: () => Boolean(this.vault.rootPath),
      read: async () => (await this.configuration.read("hotkeys")).data,
      update: change => this.configuration.update("hotkeys", change),
    },
  });
  readonly secretStorage = new SecretStorage();
  help: HelpController | null = null;
  readonly scope = new Scope();
  readonly keymap = new Keymap(this.scope);
  readonly cli = new Cli(this);
  readonly protocols = new ObsidianProtocolRegistry(this);
  readonly uriCallbacks = new UriCallbacks(this);
  readonly embedRegistry = new EmbedRegistry(this);
  readonly configuration = new VaultConfiguration(this);
  readonly fileManager = new FileManager(this);
  readonly core: CorePlugins;
  readonly sidebars: SidebarViews;
  readonly properties: Properties;
  readonly settingsTabs = new Map<string, PluginSettingTab>();
  declare readonly plugins: PluginHost;
  pluginsChanged: () => Promise<void> = async () => {};
  editorChanged: () => void = () => {};
  changingVault = false;
  private lastEditorStatus = "";
  private notifying: Promise<unknown> = Promise.resolve();
  private readonly leaveGuards = new Set<() => void | Promise<void>>();
  private readonly firstLeaveGuards = new Set<() => void | Promise<void>>();

  constructor(parent: HTMLElement, readonly dotNet: DotNetReference) {
    this.vault = new Vault(() => dotNet.invokeMethodAsync("OnVaultFilesChanged").then(() => {}), this.fileManager, key => key === "showRibbon" || key === "showViewHeader" ? this.interface.getPreference(key) : this.configuration.get("app", key), async (key, value) => {
      if (key === "showRibbon") { await this.interface.setRibbonVisible(value); return; }
      if (isEditorDefaultPreference(key) || isEditorOption(key) || isEditorIndentation(key)) {
        if (isEditorIndentation(key)) { validateEditorIndentation(key, value); }
        else if (isEditorOption(key)) { validateEditorOption(key, value); }
        else { validateEditorDefaultPreference(key, value); }
        const vault = this.vault, root = vault.rootPath;
        const saved = await this.configuration.update("app", data => { data[key] = structuredClone(value); });
        if (key === "livePreview" && this.vault === vault && vault.rootPath === root && saved.root === root
          && this.configuration.get("app", key) === value && !this.changingVault) { this.workspace.applyDefaultEditingMode(value as boolean); }
        return;
      }
      validateFileSetting(key, value);
      await this.configuration.update("app", data => { data[key] = structuredClone(value); });
    }, (root, path) => this.configuration.adapterChanged(root, path));
    this.workspace = new Workspace(this, parent);
    this.registerLeaveGuard(() => this.uriCallbacks.whenIdle());
    registerFileCopyMenu(this);
    registerNativeFileMenus(this);
    registerFileMoveMenus(this);
    registerFileWindowMenu(this);
    this.markdownAutosave = new MarkdownAutosave(this);
    this.attachments = new Attachments(this);
    this.appearance = new Appearance(this);
    this.interface = new InterfaceSettings(this);
    this.ribbon = new Ribbon(this);
    const workspace = this.workspace;
    this.viewRegistry = Object.freeze({ get viewByType() { return workspace.registeredViewCreators; } });
    this.editorSuggestions = new EditorSuggestions(this);
    registerImageView(this.workspace);
    this.metadataCache = new MetadataCache(this);
    this.metadataTypeManager = new MetadataTypeManager(this);
    this.core = new CorePlugins(this);
    this.sidebars = new SidebarViews(this);
    new OutgoingLinks(this).register(this.core);
    registerDiscoveryViews(this);
    new Bookmarks(this).register(this.core);
    new NamedWorkspaces(this).register(this.core);
    this.properties = new Properties(this);
    this.properties.register(this.core);
    new Graphs(this).register(this.core);
    new Canvases(this).register(this.core);
    new PagePreviews(this).register(this.core);
    new SlashCommands(this).register(this.core);
    new Slides(this).register(this.core);
    new FormatConverter(this).register(this.core);
    new NoteComposer(this).register(this.core);
    new WebViewers(this).register(this.core);
    new Bases(this).register(this.core);
    new FileRecovery(this).register(this.core);
    new AudioRecorder(this).register(this.core);
    new EditorStatus(this).register(this.core);
    registerBuiltinSuggestions(this);
    registerEditorSearchCommands(this);
    registerEditorFoldCommands(this);
    registerEditorFormattingCommands(this);
    registerEditorSpellcheck(this);
    registerPrintExportCommands(this);
    this.vault.on("modify", file => {
      const session = file instanceof TFile ? this.workspace.sessions.get(file.path) : undefined;
      if (session && !session.dirty && !session.isSaving) {
        if (this.metadataCache.getDocument(session.document.file.path)?.document.version !== session.document.version) {
          session.reload(false).catch(reportError);
        }
      }
    });
  }

  get markdownView(): MarkdownView {
    const view = this.workspace.getActiveViewOfType(MarkdownView);
    if (!view?.file) {
      throw new Error("Activate a Markdown note before using its editor.");
    }
    return view;
  }
  get editor(): Editor { return this.markdownView.editor; }
  get current(): VaultDocument | null { return this.workspace.activeLeaf.view instanceof TextFileView ? this.workspace.activeLeaf.view.savedDocument : this.workspace.activeLeaf.session?.document ?? null; }
  get dirty(): boolean {
    const view = this.workspace.activeLeaf.view;
    return view instanceof TextFileView ? !view.isReadOnly && view.hasUnsavedChanges : this.workspace.activeLeaf.session?.dirty ?? false;
  }
  get internalPlugins(): CorePlugins { return this.core; }
  get appId(): string | null { return this.vault.rootPath; }

  getObsidianUrl(file: TFile): string {
    if (!(file instanceof TFile) || file.vault !== this.vault || this.vault.getFileByPath(file.path) !== file) { throw new Error("Choose a file in the selected vault."); }
    return obsidianFileUrl(this.vault.getName(), file.path);
  }
  copyObsidianUrl(file: TFile): void { void copyObsidianFileUrl(this, file, activeDoc()); }
  async openWithDefaultApp(path: string, explicit = false): Promise<void> {
    if (typeof explicit !== "boolean") { throw new TypeError("The explicit open flag must be Boolean."); }
    await runNativeFileAction(this, path, "open");
  }
  async showInFolder(path: string): Promise<void> { await runNativeFileAction(this, path, "reveal"); }

  private localStorageKey(key: string): string {
    if (typeof key !== "string") { throw new TypeError("A vault-local storage key must be a string."); }
    if (!this.appId) { throw new Error("Select a vault before using vault-local storage."); }
    return "slopsidian:vault-local:" + JSON.stringify([this.appId, key]);
  }

  private accessLocalStorage(operation: "get" | "set" | "remove", key: string, value?: string): string | null {
    if (getBrowserHost()) {
      if (operation === "get") { return localStorage.getItem(key); }
      if (operation === "remove") { localStorage.removeItem(key); }
      else {
        if (value === undefined) { throw new TypeError("A stored value must be a string."); }
        localStorage.setItem(key, value);
      }
      return null;
    }
    if (typeof require !== "function") { throw new Error("Vault-local storage requires a connected browser or Electron host."); }
    const { ipcRenderer }: { ipcRenderer: import("electron").IpcRenderer } = require("electron");
    const result: unknown = ipcRenderer.sendSync("vault:local-storage", operation, key, value);
    if (!result || typeof result !== "object" || !("ok" in result) || typeof result.ok !== "boolean") {
      throw new Error("The desktop host returned an invalid vault-local storage response.");
    }
    if (!result.ok) {
      if ("error" in result && typeof result.error === "string") { throw new Error(result.error); }
      throw new Error("The desktop host could not access vault-local storage.");
    }
    if (!("value" in result) || result.value !== null && typeof result.value !== "string") {
      throw new Error("The desktop host returned an invalid stored value.");
    }
    return result.value;
  }

  loadLocalStorage(key: string): unknown {
    const value = this.accessLocalStorage("get", this.localStorageKey(key));
    if (value === null) { return null; }
    return JSON.parse(value);
  }

  saveLocalStorage(key: string, data: unknown): void {
    const storageKey = this.localStorageKey(key);
    if (data === null) { this.accessLocalStorage("remove", storageKey); return; }
    const value = JSON.stringify(data);
    if (value === undefined) { throw new TypeError("Vault-local storage values must be JSON serializable."); }
    this.accessLocalStorage("set", storageKey, value);
  }

  async setVault(snapshot: VaultSnapshot, options: { deferRibbonRegistration?: boolean } = {}): Promise<boolean> {
    this.vault.beginSelection();
    await this.markdownAutosave.suspend();
    await this.protocols.whenIdle();
    await this.uriCallbacks.whenIdle();
    this.protocols.reset();
    await this.core.unload();
    this.interface.clear();
    this.ribbon.clear();
    this.appearance.clear();
    this.configuration.clear();
    this.hotkeyManager.reset();
    this.vault.setSnapshot(snapshot, { select: true });
    this.vault.resources.resume();
    if (snapshot.root) {
      await this.configuration.read("app");
      try { await this.interface.restore(); }
      catch (error) { this.interface.recordFailure(error); }
      // Keep getConfig current even when no settings page is subscribed.
      this.configuration.watch("app", () => {
        this.metadataCache.updateUserIgnoreFilters();
        refreshEditorPreferences(this);
        for (const leaf of this.workspace.getLeavesOfType("markdown")) {
          const mode = (leaf.view as MarkdownView).currentMode;
          if (mode instanceof ReadingView) { mode.refreshFolding(); }
        }
      });
      try { await this.hotkeyManager.load(); }
      catch (error) { reportError(new Error("This vault's hotkeys could not be loaded; defaults are active and the file was not overwritten.", { cause: error })); }
      try { await this.appearance.restore(); }
      catch (error) { this.appearance.recordFailure(error); }
    }
    this.metadataCache.updateUserIgnoreFilters(false);
    const restored = await this.workspace.restore();
    await this.metadataCache.initialize(snapshot.root);
    if (snapshot.root) { await this.metadataTypeManager.initialize(); }
    await this.core.restore();
    this.uriCallbacks.install();
    if (snapshot.root) {
      try { await this.ribbon.restore({ deferRegistration: options.deferRibbonRegistration }); }
      catch (error) { this.ribbon.recordFailure(error); }
    }
    this.sidebars.restore();
    this.markdownAutosave.configure();
    await this.notifyEditor();
    return restored;
  }

  async openFile(path: string, mode: PaneType = false): Promise<void> {
    const file = this.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      throw new Error(`The note does not exist: ${path}`);
    }
    if (!this.workspace.viewTypeForExtension(file.extension) && canUseNativeFiles(this)) {
      const captured = captureNativeFileAction(this, file, "open", activeDoc());
      if (!captured) { throw new Error("The requested native file is no longer available."); }
      await captured.run();
      return;
    }
    await this.workspace.getLeaf(mode).openFile(file);
  }

  async reloadFromDisk(): Promise<void> {
    await this.workspace.reloadCurrent();
    this.workspace.trigger("file-open", this.workspace.getActiveFile());
    await this.pluginsChanged();
  }

  async saveCurrent(): Promise<void> {
    if (this.workspace.activeLeaf.view instanceof TextFileView) {
      await this.workspace.activeLeaf.view.save();
    } else {
      await this.workspace.activeLeaf.session?.save();
    }
    await this.notifyEditor();
  }
  async saveAll(): Promise<void> { await this.workspace.saveAll(); }
  openHelp(): void {
    if (!this.help) { throw new Error("Help is unavailable before the application UI is ready."); }
    this.help.open();
  }

  registerLeaveGuard(guard: () => void | Promise<void>, options: { first?: boolean } = {}): () => void {
    if (options.first) { this.leaveGuards.delete(guard); this.firstLeaveGuards.add(guard); }
    else if (!this.firstLeaveGuards.has(guard)) { this.leaveGuards.add(guard); }
    return () => { this.firstLeaveGuards.delete(guard); this.leaveGuards.delete(guard); };
  }
  async prepareLeave(): Promise<void> {
    for (const guard of this.firstLeaveGuards) { await guard(); }
    for (const guard of this.leaveGuards) { await guard(); }
  }

  async notifyEditor(): Promise<void> {
    this.metadataCache.updateOpenDocuments();
    this.editorChanged();
    const status = { path: this.workspace.getActiveFile()?.path ?? null, dirty: this.dirty };
    const key = JSON.stringify(status);
    const notify = async (): Promise<void> => {
      if (this.lastEditorStatus !== key) {
        await this.dotNet.invokeMethodAsync("OnEditorStateChanged", status);
        this.lastEditorStatus = key;
      }
    };
    this.notifying = this.notifying.then(notify, notify);
    await this.notifying;
  }
}
