import { Prec, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import type { App } from "./app";
import { getBrowserHost, type VaultConfigurationDocument } from "./contracts";
import type { Editor } from "./editor";
import { Menu } from "./menu";
import { SettingTab, type SettingDefinitionItem } from "./settings";
import type { MarkdownView } from "./workspace";
import { editorPreference, isEditorPreference, validateEditorPreference } from "./editor-preferences";
import { editorDefaultPreference, isEditorDefaultPreference, validateEditorDefaultPreference } from "./editor-defaults";
import { editorOption, isEditorOption, validateEditorOption, type EditorOptions } from "./editor-options";
import { SpellcheckManagementModal } from "./spellcheck-settings";
import { reportError } from "./dom";

export const SPELLCHECK_CHANNEL = "slopsidian:spellcheck";
export const MAX_SPELLING_SOURCE = 1_048_576;
export function spellcheckPreference(value: unknown): { enabled: boolean; valid: boolean } {
  return { enabled: value === undefined || value === true, valid: value === undefined || typeof value === "boolean" };
}

export function editorSpellcheckEnabled(editor: Editor): boolean {
  const owner = editor.editorComponent;
  if (!owner) { return false; }
  try { return spellcheckPreference(owner.app.configuration.get("app", "spellcheck")).enabled; }
  catch { return false; }
}

type NativeSpelling = { token: string; word: string; suggestions: string[] };
type NativeIpc = Pick<import("electron").IpcRenderer, "invoke">;
function nativeSpellingInDocument(document: Document | undefined): NativeIpc | null {
  if (!document || getBrowserHost()) { return null; }
  try {
    const win = document.defaultView as (Window & { require?: NodeRequire }) | null;
    const load = win?.require ?? (typeof require === "function" ? require : null);
    return load?.("electron").ipcRenderer ?? null;
  } catch { return null; }
}
function nativeSpelling(editor: Editor): NativeIpc | null { return nativeSpellingInDocument(editor.cm.dom.ownerDocument); }

interface SpellingSource {
  editor: Editor; owner: MarkdownView; root: string | null; file: MarkdownView["file"];
  document: Editor["cm"]["state"]["doc"]; text: string; cursor: number; x: number; y: number; time: number;
  native: NativeSpelling | null;
  request: SpellingRequestOwner; generation: number;
}
const contexts = new WeakMap<Editor, SpellingSource>();

/** A superseded asynchronous context may neither open a menu nor clear a newer request. */
export class SpellingRequestOwner {
  private generation = 0;
  private latest: object | null = null;
  invalidate(): number { this.latest = null; return ++this.generation; }
  isCurrent(generation: number): boolean { return generation === this.generation; }
  begin(generation: number): object | null {
    if (generation !== this.generation) { return null; }
    return this.latest = {};
  }
  finish(generation: number, token: object): boolean {
    if (generation !== this.generation || this.latest !== token) { return false; }
    this.latest = null; return true;
  }
}
const requests = new WeakMap<Editor, SpellingRequestOwner>();
export function invalidateEditorSpellcheck(editor: Editor): void { requests.get(editor)?.invalidate(); contexts.delete(editor); }

/** Resolve only the exact native-reported word containing the clicked raw UTF-16 offset. */
export function spellingWordRange(text: string, cursor: number, word: string): { from: number; to: number } | null {
  if (!Number.isInteger(cursor) || cursor < 0 || cursor > text.length || text.length > MAX_SPELLING_SOURCE
    || !word || word.length > 256 || /[\s\x00-\x1f\x7f]/u.test(word)) { return null; }
  const letter = /[\p{L}\p{N}\p{M}_]/u;
  for (let from = Math.max(0, cursor - word.length); from <= cursor; from++) {
    const to = from + word.length;
    if (cursor <= to && text.slice(from, to) === word && (!from || !letter.test(Array.from(text.slice(Math.max(0, from - 2), from)).at(-1)!))
      && (to === text.length || !letter.test(String.fromCodePoint(text.codePointAt(to)!)))) { return { from, to }; }
  }
  return null;
}

function current(source: SpellingSource): boolean {
  const { editor, owner } = source, app = owner.app;
  return Boolean(owner.isLoaded && owner.file === source.file && app.vault.rootPath === source.root && source.file
    && app.vault.getFileByPath(source.file.path) === source.file && app.workspace.activeLeaf === owner.leaf
    && owner.getMode() === "source" && editor.cm.state.doc === source.document && editor.cm.dom.isConnected
    && source.request.isCurrent(source.generation) && editorSpellcheckEnabled(editor) && !editor.cm.composing && editor.canReplace());
}

/** Attribute reconfiguration does not replace the document, selection, history or editor. */
export function editorSpellcheck(editor: Editor, enabled: boolean): Extension {
  const request = requests.get(editor) ?? new SpellingRequestOwner(); requests.set(editor, request);
  const generation = request.invalidate(); contexts.delete(editor);
  return [Prec.highest(EditorView.contentAttributes.of(view => ({
    spellcheck: String(enabled && !view.state.readOnly && view.state.facet(EditorView.editable)),
    "data-editor-spellcheck": String(enabled),
  }))), EditorView.domEventHandlers({ contextmenu(event, view) {
    const token = request.begin(generation);
    if (!token) { return false; }
    contexts.delete(editor);
    const owner = editor.editorComponent;
    if (!owner || !enabled || !event.isTrusted || !(event.target instanceof view.dom.ownerDocument.defaultView!.Node)
      || !view.contentDOM.contains(event.target) || !editor.canReplace() || view.composing) { return false; }
    // An actual host browser supplies its own spelling menu. Keep our ordinary
    // plugin/editor menu, with an explicit Alt+right-click escape to that menu.
    if (getBrowserHost() && event.altKey) { event.stopPropagation(); return false; }
    const ipc = nativeSpelling(editor);
    if (!ipc || view.state.doc.length > MAX_SPELLING_SOURCE) { return false; }
    const offset = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (offset === null) { return false; }
    const source: SpellingSource = { editor, owner, root: owner.app.vault.rootPath, file: owner.file, document: view.state.doc,
      text: editor.getValue(), cursor: view.state.sliceDoc(0, offset).length, x: event.clientX, y: event.clientY, time: Date.now(), native: null, request, generation };
    // Let Chromium produce its native dictionary event before the shared menu's
    // preventDefault. Dispatch only that final shared event on the source host;
    // the inner editor's context handlers are not invoked a second time.
    event.stopPropagation();
    void ipc.invoke(SPELLCHECK_CHANNEL, "context", { x: source.x, y: source.y }).then((result: unknown) => {
      if (validNative(result)) { source.native = result; }
    }).catch(error => console.error("Spelling suggestions unavailable:", error)).finally(() => {
      if (!request.finish(generation, token) || !current(source)) { return; }
      contexts.set(editor, source);
      const MenuEvent = view.dom.ownerDocument.defaultView!.MouseEvent;
      owner.sourceEl.dispatchEvent(new MenuEvent("contextmenu", { bubbles: true, cancelable: true, clientX: source.x, clientY: source.y }));
    });
    return false;
  } })];
}

export function refreshEditorSpellcheck(app: App): void {
  for (const leaf of app.workspace.getLeavesOfType("markdown")) {
    const view = leaf.view as MarkdownView;
    view.editor?.refreshSpellcheck();
  }
}

function validNative(value: unknown): value is NativeSpelling {
  if (!value || typeof value !== "object") { return false; }
  const result = value as Partial<NativeSpelling>;
  return typeof result.token === "string" && /^[a-f0-9]{32}$/.test(result.token) && typeof result.word === "string"
    && result.word.length > 0 && result.word.length <= 256 && Array.isArray(result.suggestions) && result.suggestions.length <= 6
    && result.suggestions.every(text => typeof text === "string" && text.length > 0 && text.length <= 256 && !/[\r\n\x00]/.test(text));
}

/** Installed after Workspace construction. Existing plugin/editor menu sections remain available. */
export function registerEditorSpellcheck(app: App): () => void {
  const menus = app.workspace.on("editor-menu", (menu, editor, info) => {
    if (!(menu instanceof Menu) || !editor || typeof (editor as Editor).refreshSpellcheck !== "function") { return; }
    const api = editor as Editor, source = contexts.get(api);
    contexts.delete(api);
    if (!source || info !== source.owner || Date.now() - source.time > 500 || !current(source)) { return; }
    const ipc = nativeSpelling(api), result = source.native;
    if (!ipc || !result || !spellingWordRange(source.text, source.cursor, result.word)) { return; }
    menu.addItem(root => {
      root.setTitle("Spelling").setSection("spellcheck"); root.dom.dataset.spellingMenu = "";
      const choices = root.setSubmenu();
      if (!result.suggestions.length) { choices.addItem(choice => choice.setTitle("No spelling suggestions").setDisabled(true)); }
      for (const replacement of result.suggestions) {
        choices.addItem(choice => {
          choice.setTitle(replacement).onClick(() => {
            if (!current(source)) { return; }
            const range = spellingWordRange(source.text, source.cursor, result.word);
            if (!range) { return; }
            api.replaceExpected(source.text, range.from, range.to, replacement, "input.spellcheck"); api.focus();
          });
          choice.dom.dataset.spellingReplacement = replacement;
        });
      }
      choices.addItem(choice => choice.setTitle("Add to spelling dictionary").setSection("dictionary").onClick(async () => {
        if (current(source)) { await ipc.invoke(SPELLCHECK_CHANNEL, "add", { token: result.token }); }
      }));
    });
  });
  const commands = app.commands.install([{ id: "editor:toggle-spellcheck", name: "Toggle spellcheck", callback: async () => {
    if (!app.vault.rootPath || app.changingVault) { throw new Error("Open a vault and wait for its transition before changing spellcheck."); }
    await app.configuration.update("app", data => { data.spellcheck = !spellcheckPreference(data.spellcheck).enabled; });
  } }]);
  return () => { app.workspace.offref(menus); commands(); };
}

/** Version-bound app.json controls, using the same owned-page lifecycle as Files and links. */
export class EditorSpellcheckSettings extends SettingTab {
  private document: VaultConfigurationDocument | null = null;
  private writes: Promise<void> = Promise.resolve();
  private saving = 0;
  private unwatch: (() => void) | null = null;
  private unwatchCore: (() => void) | null = null;
  private generation = 0;
  private nativeDialog: SpellcheckManagementModal | null = null;
  private closingPage: Promise<void> = Promise.resolve();

  constructor(app: App) {
    super(app); this.containerEl.dataset.editorSettings = "";
    app.registerLeaveGuard(() => this.closeSettings());
  }
  async open(container: HTMLElement): Promise<void> {
    const generation = ++this.generation, root = this.app.vault.rootPath;
    await this.closeOwnedPage();
    if (generation !== this.generation || !container.isConnected) { return; }
    const accepted = await this.app.configuration.read("app");
    if (generation !== this.generation || !container.isConnected || accepted.root !== root || root !== this.app.vault.rootPath) { return; }
    this.document = accepted;
    container.replaceChildren(this.containerEl);
    this.unwatch = this.app.configuration.watch("app", accepted => {
      if (generation !== this.generation || !this.unwatch || !this.containerEl.isConnected || this.saving || this.containerEl.contains(this.containerEl.ownerDocument.activeElement)
        || accepted.root !== this.app.vault.rootPath || accepted.root !== this.document?.root) { return; }
      this.document = accepted; this.update();
    }, error => console.error(error));
    const core = this.app.core, reference = core.on("changed", () => {
      if (generation !== this.generation || !this.unwatch || !this.containerEl.isConnected || this.app.core !== core) { return; }
      if (!this.saving && !core.busy && !this.containerEl.contains(this.containerEl.ownerDocument.activeElement)) { this.update(); }
      else { this.refreshDomState(); }
    });
    this.unwatchCore = () => core.offref(reference);
    await this.showSettings();
  }
  override async closeSettings(): Promise<void> {
    this.generation++;
    await this.closeOwnedPage();
  }
  private closeOwnedPage(): Promise<void> {
    const dialog = this.nativeDialog, writes = this.writes; this.nativeDialog = null; dialog?.close();
    this.unwatch?.(); this.unwatch = null;
    this.unwatchCore?.(); this.unwatchCore = null;
    this.document = null;
    const operation = (this.closingPage ?? Promise.resolve()).then(async () => {
      await dialog?.whenIdle(); await Promise.allSettled([writes]); await super.closeSettings();
    });
    this.closingPage = operation.catch(() => {}); return operation;
  }
  private async openSpellingManagement(): Promise<void> {
    const generation = this.generation, root = this.document?.root, previous = this.nativeDialog;
    const current = (): boolean => generation === this.generation && Boolean(this.unwatch && this.document && this.containerEl.isConnected
      && root === this.document.root && root === this.app.vault.rootPath && !this.app.changingVault);
    if (!current()) { return; }
    if (previous?.isOpen) { previous.modalEl.focus(); return; }
    await previous?.whenIdle();
    const ipc = nativeSpellingInDocument(this.containerEl.ownerDocument);
    if (!current() || !ipc || this.nativeDialog !== previous) { return; }
    const dialog = new SpellcheckManagementModal(this.app, (operation, request) => ipc.invoke(SPELLCHECK_CHANNEL, operation, request),
      () => current() && this.nativeDialog === dialog, () => refreshEditorSpellcheck(this.app));
    this.nativeDialog = dialog; dialog.open();
  }
  override getControlValue(key: string): unknown {
    if (key === "editor-status") { return this.app.core.isEnabled(key); }
    if (key === "spellcheck") { return spellcheckPreference(this.document?.data.spellcheck).enabled; }
    if (isEditorOption(key)) { return editorOption(key, this.document?.data[key]).value; }
    if (isEditorDefaultPreference(key)) { return editorDefaultPreference(key, this.document?.data[key]).value; }
    if (!isEditorPreference(key)) { throw new Error("This editor preference is not supported."); }
    return editorPreference(key, this.document?.data[key]).value;
  }
  override async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === "spellcheck" || key === "editor-status") {
      if (typeof value !== "boolean") { throw new Error((key === "editor-status" ? "Editor status" : "Spellcheck") + " must be Boolean."); }
    } else if (isEditorOption(key)) { validateEditorOption(key, value); }
    else if (isEditorDefaultPreference(key)) { validateEditorDefaultPreference(key, value); }
    else { validateEditorPreference(key, value); }
    const root = this.app.vault.rootPath, generation = this.generation;
    const core = this.app.core, vault = this.app.vault, configuration = this.app.configuration, realm = this.containerEl.ownerDocument;
    const source = key === "editor-status" ? { node: vault.getRoot(), adapter: vault.adapter, adapterOwner: vault.getAdapterOwner(), configDir: vault.configDir, owner: configuration.getOwner() } : null;
    const current = (): boolean => generation === this.generation && Boolean(this.unwatch && this.document && this.containerEl.isConnected
      && this.containerEl.ownerDocument === realm && root === this.document.root && root === this.app.vault.rootPath && !this.app.changingVault
      && (!source || this.app.core === core && this.app.vault === vault && vault.getRoot() === source.node && vault.adapter === source.adapter
        && vault.getAdapterOwner() === source.adapterOwner && vault.configDir === source.configDir && this.app.configuration === configuration && configuration.getOwner() === source.owner));
    const save = async (): Promise<void> => {
      const previous = this.document;
      if (!previous || !current()) {
        throw new Error("These Editor settings belong to an inactive vault or page.");
      }
      this.saving++;
      try {
        if (key === "editor-status") { await core.setEnabled(key, value as boolean); return; }
        const accepted = await this.app.configuration.write(previous, { ...previous.data, [key]: value });
        if (current()) {
          this.document = accepted;
          if (key === "livePreview" && this.app.vault.getConfig(key) === value) { this.app.workspace.applyDefaultEditingMode(value as boolean); }
        }
      }
      finally { this.saving--; }
    };
    const operation = this.writes.then(save, save); this.writes = operation; await operation;
  }
  override getSettingDefinitions(): SettingDefinitionItem[] {
    const valid = spellcheckPreference(this.document?.data.spellcheck).valid;
    const desc = (key: "showLineNumber" | "lineWrap" | "readableLineLength" | "useTab" | "tabSize" | "foldHeading" | "foldIndent" | "autoPairBrackets" | "autoPairMarkdown" | "smartIndentList", text: string): string =>
      (editorPreference(key, this.document?.data[key]).valid ? "" : "The saved value is invalid; the default is used until you choose a valid value. ") + text;
    const defaultDesc = (key: "defaultViewMode" | "livePreview" | "autoConvertHtml", text: string): string =>
      (editorDefaultPreference(key, this.document?.data[key]).valid ? "" : "The saved value is invalid; the default is used until you choose a valid value. ") + text;
    const optionDesc = (key: keyof EditorOptions, text: string): string =>
      (editorOption(key, this.document?.data[key]).valid ? "" : "The saved value is unsupported; the default is used until you choose a valid value. ") + text;
    const rows: SettingDefinitionItem[] = [
      { name: "Always focus new tabs", desc: optionDesc("focusNewTab", "When you open a link in a new tab, switch to it immediately."), control: { type: "toggle", key: "focusNewTab", defaultValue: true } },
      { name: "Default view for new tabs", desc: defaultDesc("defaultViewMode", "The default view that a new Markdown tab gets opened in."),
        control: { type: "dropdown", key: "defaultViewMode", options: { source: "Editing view", preview: "Reading view" } } },
      { name: "Default editing mode", desc: defaultDesc("livePreview", "The default editing mode a new tab will start with."), aliases: ["live-preview", "source"], render: setting => {
        setting.settingEl.dataset.settingKey = "livePreview";
        const root = this.app.vault.rootPath, generation = this.generation;
        let retired = false;
        const error = setting.settingEl.ownerDocument.createElement("div");
        error.className = "setting-validation-message"; error.setAttribute("role", "alert"); error.hidden = true; setting.infoEl.append(error);
        setting.addDropdown(component => component.addOption("live-preview", "Live Preview").addOption("source", "Source mode")
          .setValue(this.getControlValue("livePreview") ? "live-preview" : "source").onChange(async value => {
            try {
              if (retired || !setting.settingEl.isConnected || generation !== this.generation || root !== this.app.vault.rootPath) { throw new Error("This Editor control belongs to an inactive page or vault."); }
              if (value !== "source" && value !== "live-preview") { throw new Error("Choose Live Preview or Source mode."); }
              await this.setControlValue("livePreview", value === "live-preview");
              if (!retired) { error.hidden = true; this.refreshDomState(); }
            } catch (failure) {
              if (!retired) { error.textContent = failure instanceof Error ? failure.message : String(failure); error.hidden = false; }
              throw failure;
            }
          }));
        return () => { retired = true; };
      } },
      { name: "Show editing mode in status bar", desc: "Show the editing mode toggle in the status bar.",
        disabled: () => this.app.core.busy || !this.app.core.state("editor-status").implemented,
        control: { type: "toggle", key: "editor-status" } },
      { name: "Spellcheck", desc: (valid ? "" : "The saved value is invalid; spellcheck is disabled until you choose a Boolean value. ")
        + "Turn on the spellchecker.", control: { type: "toggle", key: "spellcheck", defaultValue: true } },
      { name: "Spellcheck languages", aliases: ["Spellcheck languages and dictionary"], disabled: !nativeSpellingInDocument(this.containerEl.ownerDocument), desc: nativeSpellingInDocument(this.containerEl.ownerDocument)
        ? "Choose the languages for the spellchecker to use. Manage spelling languages for this app profile and review custom words. On Windows, adding or removing words also changes the operating system dictionary."
        : "Spelling languages and custom words are managed by your browser. Use its spelling settings and menu.",
        render: setting => {
          setting.settingEl.dataset.spellingManagementEntry = "true";
          setting.addButton(button => {
            button.setButtonText("Manage").setDisabled(!nativeSpellingInDocument(this.containerEl.ownerDocument)).onClick(() => { void this.openSpellingManagement().catch(reportError); });
            button.buttonEl.dataset.spellingManagementOpen = "true";
          });
        } },
      { name: "Line numbers", aliases: ["Show line numbers"], desc: desc("showLineNumber", "Show line numbers in the gutter."), control: { type: "toggle", key: "showLineNumber", defaultValue: false } },
      { name: "Wrap long lines", desc: desc("lineWrap", "Wrap long source lines to fit the editor width. Turning this off allows horizontal scrolling."), control: { type: "toggle", key: "lineWrap", defaultValue: true } },
      { name: "Readable line length", desc: desc("readableLineLength", "Limit maximum line length. Less content fits onscreen, but long blocks of text are more readable."), control: { type: "toggle", key: "readableLineLength", defaultValue: true } },
      { name: "Strict line breaks", desc: optionDesc("strictLineBreaks", "Markdown specs ignore single line breaks in reading view. Turn this off to make single line breaks visible."), control: { type: "toggle", key: "strictLineBreaks", defaultValue: false } },
      { name: "Properties in document", desc: optionDesc("propertiesInDocument", "Choose how properties are displayed at the top of notes. Select “source” to show properties as raw YAML."), control: { type: "dropdown", key: "propertiesInDocument", options: { visible: "Visible", hidden: "Hidden", source: "Source" } } },
      { name: "Indentation guides", desc: optionDesc("showIndentGuide", "Show vertical relationship lines between list items."), control: { type: "toggle", key: "showIndentGuide", defaultValue: true } },
      { name: "Right-to-left (RTL)", desc: optionDesc("rightToLeft", "Sets the default text direction of notes to right-to-left."), control: { type: "toggle", key: "rightToLeft", defaultValue: false } },
      { name: "Auto-pair brackets", aliases: ["Automatic bracket pairs"], desc: desc("autoPairBrackets", "Pair brackets and quotes automatically."), control: { type: "toggle", key: "autoPairBrackets", defaultValue: true } },
      { name: "Auto-pair Markdown syntax", aliases: ["Automatic Markdown pairs"], desc: desc("autoPairMarkdown", "Pair symbols automatically for bold, italic, code, and more."), control: { type: "toggle", key: "autoPairMarkdown", defaultValue: true } },
      { name: "Smart lists", aliases: ["Continue lists and quotes"], desc: desc("smartIndentList", "Automatically set indentation and place list items correctly."), control: { type: "toggle", key: "smartIndentList", defaultValue: true } },
      { name: "Fold heading", aliases: ["Fold headings"], desc: desc("foldHeading", "Lets you fold all content under a heading."), control: { type: "toggle", key: "foldHeading", defaultValue: true } },
      { name: "Fold indent", aliases: ["Fold lists"], desc: desc("foldIndent", "Lets you fold part of an indentation, such as lists."), control: { type: "toggle", key: "foldIndent", defaultValue: true } },
      { name: "Indent using tabs", desc: desc("useTab", "Use tabs to indent by pressing the “Tab” key. Turn this off to indent using 4 spaces."), control: { type: "toggle", key: "useTab", defaultValue: true } },
      { name: "Indent visual width", aliases: ["Tab size"], desc: desc("tabSize", "Number of spaces a tab character will render as."), control: { type: "slider", key: "tabSize", min: 2, max: 8, step: 1, defaultValue: 4, resetValue: 4,
        validate: value => Number.isInteger(value) ? undefined : "Tab size must be an integer from 2 to 8." } },
      { name: "Convert pasted HTML to Markdown", desc: defaultDesc("autoConvertHtml", "Automatically convert HTML to Markdown when pasting and drag-and-drop from web pages. Use Ctrl/Cmd+Shift+V to paste HTML without converting."),
        control: { type: "toggle", key: "autoConvertHtml", defaultValue: true } },
      { name: "Reload Editor settings", desc: "Read external app.json changes without changing note text, selection or Undo history.", action: async () => {
        const generation = this.generation, root = this.document?.root;
        await Promise.allSettled([this.writes]);
        const accepted = await this.app.configuration.read("app");
        if (generation !== this.generation || !this.unwatch || !this.containerEl.isConnected || root !== this.app.vault.rootPath || accepted.root !== root) { return; }
        this.document = accepted; this.update();
      } },
    ];
    const take = (...keys: string[]): SettingDefinitionItem[] => keys.map(key => {
      const row = rows.find(row => "control" in row && row.control?.key === key || "name" in row && row.name === key);
      if (!row) { throw new Error("Missing Editor setting: " + key); } return row;
    });
    return [
      ...take("focusNewTab", "defaultViewMode", "Default editing mode", "editor-status"),
      { type: "group", heading: "Display", items: take("readableLineLength", "strictLineBreaks", "propertiesInDocument", "foldHeading", "foldIndent", "showLineNumber", "showIndentGuide", "rightToLeft") },
      { type: "group", heading: "Behavior", items: take("spellcheck", "Spellcheck languages", "autoPairBrackets", "autoPairMarkdown", "smartIndentList", "useTab", "tabSize") },
      { type: "group", heading: "Advanced", items: take("autoConvertHtml") },
      { type: "group", heading: "Additional editor options", items: take("lineWrap", "Reload Editor settings") },
    ];
  }
}
