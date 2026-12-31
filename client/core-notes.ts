import moment from "moment";
import { ChangeSet, EditorSelection, Text } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { isMap, parseDocument, visit } from "yaml";
import type { App, Command } from "./app";
import type { CorePlugins } from "./core-plugins";
import { HostError } from "./contracts";
import { element, reportError } from "./dom";
import { iconButton } from "./icons";
import { ensureRibbonIcon } from "./ribbon-icons";
import type { Editor } from "./editor";
import type { MarkdownFileInfo, PaneType } from "./workspace";
import { Notice } from "./ui";
import { normalizePath, TFile, TFolder } from "./vault";
import { getFrontMatterInfo, updateFrontmatter } from "./markdown";

// Match the existing Bases template-property review bound; ordinary body text is not capped.
const MAX_TEMPLATE_FRONTMATTER = 262_144;

export function expandTemplate(content: string, title: string, now: moment.Moment, dateFormat = "YYYY-MM-DD", timeFormat = "HH:mm"): string {
  return content.replace(/\{\{\s*(title|date|time)(?::([^}\r\n]*))?\s*\}\}/gi, (literal, variable: string, format: string | undefined) => {
    variable = variable.toLowerCase();
    if (variable === "title") {
      return format !== undefined ? literal : title;
    }
    return now.format(format || (variable === "date" ? dateFormat : timeFormat));
  });
}

/** Native map/array merge policy, bounded and without inherited-property writes. */
function mergeTemplateProperties(target: Record<string, unknown>, incoming: Record<string, unknown>, depth = 0): void {
  if (depth > 32) { throw new Error("Template properties are nested too deeply to merge safely."); }
  for (const [key, value] of Object.entries(incoming)) {
    const previous = Object.hasOwn(target, key) ? target[key] : undefined;
    let merged = value;
    if (previous) {
      if (Array.isArray(previous) && Array.isArray(value)) { merged = [...new Set([...previous, ...value])]; }
      else if (typeof previous === "object" && value !== null && typeof value === "object") {
        if (Array.isArray(previous) || Array.isArray(value)) { throw new Error("Template properties cannot merge a list with a map safely."); }
        mergeTemplateProperties(previous as Record<string, unknown>, value as Record<string, unknown>, depth + 1);
        continue;
      } else if (value === null) { continue; }
    }
    Object.defineProperty(target, key, { value: structuredClone(merged), enumerable: true, configurable: true, writable: true });
  }
}

function exactTemplateNumber(source: string | undefined, value: number): boolean {
  if (!source || !Number.isFinite(value)) { return false; }
  const raw = source.replaceAll("_", "");
  if (/^[+-]?0[xob][\da-f]+$/i.test(raw)) { return Number.isSafeInteger(value); }
  const canonical = (text: string): string | null => {
    const match = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(text);
    if (!match || !(match[2] + (match[3] ?? ""))) { return null; }
    let digits = (match[2] + (match[3] ?? "")).replace(/^0+/, ""), exponent = Number(match[4] ?? "0") - (match[3]?.length ?? 0);
    if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 10_000) { return null; }
    if (!digits) { return match[1] === "-" ? "-0" : "0"; }
    while (digits.endsWith("0")) { digits = digits.slice(0, -1); exponent++; }
    return (match[1] === "-" ? "-" : "") + digits + "e" + exponent;
  };
  return canonical(raw) === canonical(Object.is(value, -0) ? "-0" : String(value));
}

function templateBody(content: string): { body: string; properties: Record<string, unknown> | null } {
  const bom = content.startsWith("\ufeff") ? 1 : 0, info = getFrontMatterInfo(content.slice(bom));
  if (!info.exists) { return { body: content, properties: null }; }
  if (info.frontmatter.length > MAX_TEMPLATE_FRONTMATTER || new TextEncoder().encode(info.frontmatter).byteLength > MAX_TEMPLATE_FRONTMATTER) {
    throw new Error("Template properties exceed the 256 KiB supported merge limit. Its body and target were retained.");
  }
  const doc = parseDocument(info.frontmatter);
  if (doc.errors.length || doc.warnings.length || doc.contents !== null && !isMap(doc.contents)) {
    throw new Error("The template properties must be valid YAML with supported mapping values.");
  }
  let count = 0;
  visit(doc, { Scalar(_key, node) {
    if (++count > 4_096 || typeof node.value === "number" && !exactTemplateNumber(node.source, node.value)) {
      throw new Error("The template properties cannot be merged without losing numeric precision or exceeding the supported size.");
    }
  } });
  const properties: unknown = doc.toJS({ maxAliasCount: 50 });
  return { body: content.slice(info.contentStart + bom), properties: properties as Record<string, unknown> | null };
}

interface TemplateTarget {
  readonly editor: Editor;
  readonly title: string;
  readonly document: Document;
  readonly settings: readonly string[];
  check(): void;
}

export class CoreNotes {
  private closePicker: (() => void) | null = null;

  constructor(private readonly app: App) {}

  register(core: CorePlugins): void {
    const register = (id: string, commands: Command[], cleanup?: () => void): void => {
      core.register(id, () => {
        const scoped = commands.map(command => {
          const callback = command.callback;
          const editorCallback = command.editorCallback;
          return {
            ...command,
            callback: callback ? () => core.run(callback) : undefined,
            editorCallback: editorCallback ? (editor: Editor, view: MarkdownFileInfo) => core.run(() => editorCallback(editor, view)) : undefined,
          };
        });
        const symbols: Record<string, string> = { "daily-notes": "lucide-calendar", templates: "lucide-files", "zk-prefixer": "sheets-in-box", "random-note": "dice" };
        ensureRibbonIcon(symbols[id]);
        const ribbon = iconButton(symbols[id], commands[0].name, () => this.app.commands.execute(commands[0].id).catch(reportError));
        ribbon.dataset.coreRibbon = id;
        const parent = element("core-ribbon");
        const removeCommands = this.app.commands.install(scoped);
        parent.appendChild(ribbon);
        const removeRibbon = this.app.ribbon?.register(id, commands[0].name, symbols[id], ribbon);
        return () => {
          removeRibbon?.();
          removeCommands();
          ribbon.remove();
          cleanup?.();
        };
      });
    };
    register("daily-notes", [
      { id: "daily-notes", name: "Open today's daily note", callback: () => this.openDaily() },
      ...([-1, 1] as const).map(direction => ({
        id: direction < 0 ? "daily-notes:goto-prev" : "daily-notes:goto-next",
        name: direction < 0 ? "Open previous daily note" : "Open next daily note",
        checkCallback: (checking: boolean) => {
          if (!this.currentDailyDate()) {
            return false;
          }
          if (!checking) {
            core.run(() => this.navigateDaily(direction)).catch(reportError);
          }
          return true;
        },
      })),
    ]);
    register("templates", [
      { id: "templates:insert-template", name: "Insert template", editorCallback: () => this.chooseTemplate() },
      { id: "templates:insert-current-date", name: "Insert current date", editorCallback: editor => this.insertCurrent(editor, "dateFormat", "YYYY-MM-DD") },
      { id: "templates:insert-current-time", name: "Insert current time", editorCallback: editor => this.insertCurrent(editor, "timeFormat", "HH:mm") },
    ], () => this.closePicker?.());
    register("zk-prefixer", [
      { id: "zk-prefixer", name: "Create new unique note", callback: () => this.createUnique() },
      { id: "zk-prefixer:insert-unique-link", name: "Insert unique note link", editorCallback: editor => this.insertUniqueLink(editor) },
    ]);
    register("random-note", [{ id: "random-note", name: "Open random note", callback: () => this.openRandom() }]);
  }

  cancelPrompts(): void { this.closePicker?.(); }

  private insertCurrent(editor: Editor, key: string, fallback: string): void {
    this.requireEnabled("templates");
    const vault = this.app.vault, root = vault.rootPath, owner = this.app.workspace.activeEditor, state = editor.cm.state;
    if (!root || this.app.changingVault || vault.readOnly || state.readOnly || owner?.editor !== editor) {
      throw new Error("This template editor is no longer available for insertion.");
    }
    const text = moment().format(this.option("templates", key, fallback)), head = editor.getCursor("head");
    if (this.app.vault !== vault || vault.rootPath !== root || this.app.workspace.activeEditor !== owner || editor.cm.state !== state
      || this.app.changingVault || vault.readOnly || !this.app.core.isEnabled("templates")) { throw new Error("The template insertion owner changed."); }
    const parts = text.split(/\r\n?|\n/);
    const end = { line: head.line + parts.length - 1, ch: parts.length > 1 ? parts.at(-1)!.length : head.ch + text.length };
    editor.transaction({ changes: [{ from: head, text }], selection: { from: end } });
  }

  private insertUniqueLink(editor: Editor): void {
    this.requireEnabled("zk-prefixer");
    const view = editor.cm, state = view.state, owner = this.app.workspace.activeEditor, vault = this.app.vault, root = vault.rootPath;
    const format = this.option("zk-prefixer", "format");
    if (!root || this.app.changingVault || this.app.vault.readOnly || state.readOnly || owner?.editor !== editor) { throw new Error("This unique-link editor is no longer available."); }
    const change = state.changeByRange(range => {
      const name = this.uniqueName(state.sliceDoc(range.from, range.to)), insert = `[[${name}]]`;
      const from = range.from + 2, to = from + name.length;
      return { changes: { from: range.from, to: range.to, insert }, range: range.empty ? EditorSelection.cursor(to)
        : EditorSelection.range(range.anchor > range.head ? to : from, range.anchor > range.head ? from : to) };
    });
    const transaction = state.update({ ...change, userEvent: "input.autocomplete", annotations: isolateHistory.of("full") });
    if (view.state !== state || this.app.workspace.activeEditor !== owner || this.app.changingVault || this.app.vault !== vault || vault.rootPath !== root
      || !this.app.core.isEnabled("zk-prefixer") || this.option("zk-prefixer", "format") !== format || vault.readOnly || view.state.readOnly
      || !transaction.newDoc.eq(change.changes.apply(state.doc)) || !transaction.newSelection.eq(change.selection, true)
      || JSON.stringify(transaction.changes.toJSON()) !== JSON.stringify(change.changes.toJSON())
      || view.state !== state || this.app.workspace.activeEditor !== owner || this.app.vault !== vault || vault.rootPath !== root) {
      throw new Error("The unique-link owner or edit changed before insertion. Its source was retained.");
    }
    view.dispatch(transaction);
  }

  private templateTarget(): TemplateTarget {
    const workspace = this.app.workspace, leaf = workspace.activeLeaf, leafView = leaf.view, info = workspace.activeEditor;
    const vault = this.app.vault, root = vault.rootPath, editor = info?.editor, file = info?.file;
    if (!root || !editor || !file) { throw new Error("Open a current Markdown editor before inserting a template."); }
    const cm = editor.cm, source = cm.state.doc, selection = cm.state.selection, realm = cm.root, filePath = file.path;
    const document = cm.dom.ownerDocument, body = document.body, window = document.defaultView;
    const settings = ["folder", "dateFormat", "timeFormat"].map(key => this.option("templates", key));
    const owned = (): boolean => this.app.workspace === workspace && workspace.activeLeaf === leaf && leaf.view === leafView
      && workspace.activeEditor === info && info.editor === editor && info.file === file && editor.cm === cm
      && cm.state.doc === source && cm.state.selection === selection && cm.root === realm && cm.dom.ownerDocument === document
      && cm.dom.isConnected && document.body === body && body.isConnected && Boolean(window && !window.closed)
      && this.app.vault === vault && vault.rootPath === root && file.path === filePath && vault.getAbstractFileByPath(filePath) === file
      && !vault.readOnly && !cm.state.readOnly && !this.app.changingVault;
    const check = (): void => {
      if (!owned() || !this.app.core.isEnabled("templates") || settings.some((value, index) => this.option("templates", ["folder", "dateFormat", "timeFormat"][index]) !== value) || !owned()) {
        throw new Error("The template editor, selection, vault, settings or window changed. Choose the template again.");
      }
    };
    check();
    return { editor, title: file.basename, document, settings, check };
  }

  private option(id: string, key: string, fallback = ""): string {
    const value = this.app.core.state(id).settings[key];
    if (typeof value !== "string") {
      throw new Error(`Invalid ${id} setting: ${key}`);
    }
    return value || fallback;
  }

  private requireEnabled(id: string): void {
    if (!this.app.core.isEnabled(id)) {
      throw new Error(`Enable ${id} before using it.`);
    }
  }

  private folder(id: string): string {
    const path = this.option(id, "folder").replaceAll("\\", "/").replace(/\/+$/, "");
    if (!(this.app.vault.getAbstractFileByPath(path) instanceof TFolder)) {
      throw new Error(`The configured folder does not exist: ${path || "/"}`);
    }
    return path ? path + "/" : "";
  }

  private templateFile(path: string): TFile {
    const normalized = path.replaceAll("\\", "/");
    const direct = this.app.vault.getAbstractFileByPath(normalized.endsWith(".md") ? normalized : normalized + ".md");
    if (direct instanceof TFile && direct.extension.toLowerCase() === "md") {
      return direct;
    }
    const candidates = this.app.vault.getMarkdownFiles().filter(file => file.basename.toLocaleLowerCase() === normalized.replace(/\.md$/i, "").toLocaleLowerCase());
    if (candidates.length !== 1) {
      throw new Error(`The template ${path} is ${candidates.length ? "ambiguous; use its full vault path" : "missing"}.`);
    }
    return candidates[0];
  }

  private async initialContent(id: string, title: string, now: moment.Moment): Promise<string> {
    const template = this.option(id, "template");
    return template ? expandTemplate(await this.app.vault.read(this.templateFile(template)), title, now) : "";
  }

  private chosenDailyDate(value: string): moment.Moment | null {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) { return null; }
    const date = moment(value, "YYYY-MM-DD", true);
    return date.isValid() ? date : null;
  }

  private dailyParent(): TFolder {
    const configured = this.option("daily-notes", "folder");
    const parent = configured ? this.app.vault.getAbstractFileByPath(normalizePath(configured)) : this.app.fileManager.getNewFileParent("");
    if (!(parent instanceof TFolder) || parent.vault !== this.app.vault || this.app.vault.getAbstractFileByPath(parent.path) !== parent) {
      throw new Error("The configured daily-note parent is not a current folder in this vault.");
    }
    return parent;
  }

  private dailyTarget(now: moment.Moment, parent = this.dailyParent()): { title: string; path: string } {
    const title = now.format(this.option("daily-notes", "format", "YYYY-MM-DD")).trim();
    if (!title || /[\\\u0000-\u001f:*?"<>|]/.test(title) || title.split("/").some(part => !part || part === "." || part === "..")) {
      throw new Error("The daily-note format must produce a safe relative Markdown note path.");
    }
    const prefix = parent.path && parent.path !== "/" ? parent.path + "/" : "";
    const path = normalizePath(prefix + title + ".md");
    return { title, path };
  }

  /** Resolve the chosen calendar day, never today's date or a timezone-converted instant. */
  dailyNotePath(value: string): string | null {
    if (!this.app.core.isEnabled("daily-notes") || !this.app.vault.rootPath || this.app.changingVault) { return null; }
    const date = this.chosenDailyDate(value);
    if (!date) { return null; }
    try { return this.dailyTarget(date).path; } catch { return null; }
  }

  /** Property links may choose a workspace destination while keeping their exact source owner guarded. */
  async openDailyDate(value: string, mode: PaneType = false, current: () => boolean = () => true): Promise<void> {
    const date = this.chosenDailyDate(value);
    if (!date) { throw new Error("Choose a valid YYYY-MM-DD daily-note date."); }
    await this.openDailyAt(() => date.clone(), mode, current);
  }

  async openDaily(): Promise<void> { await this.openDailyAt(() => moment(), false, () => true); }

  /** Internal startup target resolution; manual commands keep their normal save preparation. */
  async resolveStartupDaily(current: () => boolean): Promise<TFile> {
    return this.resolveDailyAt(() => moment(), current, false);
  }

  private async openDailyAt(date: () => moment.Moment, mode: PaneType, current: () => boolean): Promise<void> {
    if (![false, true, "tab", "split", "window"].includes(mode)) { throw new Error("Choose a valid daily-note workspace destination."); }
    const vault = this.app.vault, root = vault.rootPath;
    const target = await this.resolveDailyAt(date, current, true);
    if (this.app.vault !== vault || vault.rootPath !== root || this.app.changingVault || !current()) { throw new Error("The daily-note owner changed before the note could be opened."); }
    await this.app.openFile(target.path, mode);
    // The intended navigation may retire a property row, so its old-owner callback ends at dispatch.
    if (this.app.vault !== vault || vault.rootPath !== root || this.app.changingVault) { throw new Error("The vault changed while the daily note was opening."); }
  }

  private async resolveDailyAt(date: () => moment.Moment, current: () => boolean, saveOpenFiles: boolean): Promise<TFile> {
    this.requireEnabled("daily-notes");
    const vault = this.app.vault, root = vault.rootPath, readOnly = vault.readOnly;
    const settings = ["folder", "format", "template"].map(key => this.option("daily-notes", key));
    const parent = this.dailyParent(), parentPath = parent.path, manager = this.app.fileManager;
    const globalSettings = settings[0] ? null : [vault.getConfig("newFileLocation"), vault.getConfig("newFileFolderPath")];
    const check = (): void => {
      if (!root || this.app.vault !== vault || vault.rootPath !== root || vault.readOnly !== readOnly || this.app.changingVault
        || !this.app.core.isEnabled("daily-notes") || settings.some((value, index) => this.option("daily-notes", ["folder", "format", "template"][index]) !== value) || !current()
        || globalSettings && (this.app.fileManager !== manager || vault.getConfig("newFileLocation") !== globalSettings[0] || vault.getConfig("newFileFolderPath") !== globalSettings[1])
        || parent.path !== parentPath || this.dailyParent() !== parent) {
        throw new Error("The daily-note owner, vault or settings changed before the note could be opened.");
      }
    };
    check();
    // Existing cached notes are navigable; a read-only vault must never enter save/create preparation.
    if (!readOnly) { if (saveOpenFiles) { await this.app.saveAll(); check(); } await vault.refresh(); check(); }
    const now = date(), { title, path } = this.dailyTarget(now, parent);
    const known = (): TFile | undefined => vault.getFiles().find(file => file.path.toLocaleLowerCase() === path.toLocaleLowerCase());
    let target = known();
    if (!target) {
      if (readOnly) { throw new Error("This vault is read-only. The selected daily note does not exist."); }
      const content = await this.initialContent("daily-notes", title, now);
      check();
      try { await vault.create(path, content); }
      catch (error) {
        check();
        if (!(error instanceof HostError) || error.status !== 409) { throw error; }
        await vault.refresh(); check();
        if (!known()) { throw error; }
      }
      check(); target = known();
      if (!target) { throw new Error("The created daily note is missing from this vault."); }
    }
    check();
    return target;
  }

  private dailyDate(path: string): moment.Moment | null {
    const prefix = this.folder("daily-notes");
    if (!path.startsWith(prefix) || !path.toLowerCase().endsWith(".md")) {
      return null;
    }
    const date = moment(path.slice(prefix.length, -3), this.option("daily-notes", "format", "YYYY-MM-DD"), true);
    return date.isValid() ? date : null;
  }

  private currentDailyDate(): moment.Moment | null {
    if (!this.app.core.isEnabled("daily-notes")) {
      return null;
    }
    const folder = this.option("daily-notes", "folder");
    if (!(this.app.vault.getAbstractFileByPath(folder) instanceof TFolder)) {
      return null;
    }
    const file = this.app.workspace.getActiveFile();
    return file ? this.dailyDate(file.path) : null;
  }

  async navigateDaily(direction: -1 | 1): Promise<void> {
    this.requireEnabled("daily-notes");
    if (direction !== -1 && direction !== 1) { throw new Error("Choose the previous or next daily note."); }
    const vault = this.app.vault, root = vault.rootPath, readOnly = vault.readOnly, active = this.app.workspace.getActiveFile();
    const settings = ["folder", "format"].map(key => this.option("daily-notes", key));
    const current = this.currentDailyDate();
    if (!current) {
      throw new Error("Open a daily note before navigating by date.");
    }
    const check = (): void => {
      if (!root || this.app.vault !== vault || vault.rootPath !== root || vault.readOnly !== readOnly || this.app.changingVault
        || !this.app.core.isEnabled("daily-notes") || this.app.workspace.getActiveFile() !== active
        || settings.some((value, index) => this.option("daily-notes", ["folder", "format"][index]) !== value)) {
        throw new Error("The daily-note source, vault or settings changed before navigation.");
      }
    };
    check();
    if (!readOnly) { await this.app.saveAll(); check(); await vault.refresh(); check(); }
    const candidates = vault.getMarkdownFiles().map(file => ({ file, date: this.dailyDate(file.path) }))
      .filter((item): item is { file: TFile; date: moment.Moment } => item.date !== null && (item.date.valueOf() - current.valueOf()) * direction > 0);
    candidates.sort((left, right) => (left.date.valueOf() - right.date.valueOf()) * direction);
    if (!candidates.length) {
      new Notice(direction < 0 ? "No previous daily note found." : "No next daily note found.");
      return;
    }
    const file = candidates[0].file;
    check();
    if (vault.getAbstractFileByPath(file.path) !== file) { throw new Error("The selected daily note changed before navigation."); }
    await this.app.openFile(file.path);
  }

  uniqueName(suffix = ""): string {
    const now = moment();
    const format = this.option("zk-prefixer", "format", "YYYYMMDDHHmm");
    const base = now.format(format);
    const files = this.app.vault.getFiles();
    const taken = (name: string): boolean => files.some(file => file.name.toLocaleLowerCase().startsWith(name.toLocaleLowerCase()));
    const initial = base + (suffix ? " " + suffix : "");
    if (!taken(initial)) {
      return initial;
    }
    const units = ["minute", "hour", "day", "week", "month", "year"] as const;
    const step = units.find(unit => now.clone().add(1, unit).format(format) !== base);
    if (step) {
      for (let attempt = 0; attempt <= files.length; attempt++) {
        const next = now.add(1, step).format(format);
        if (!taken(next)) {
          return next;
        }
      }
    }
    throw new Error("The configured unique prefix format cannot produce an unused note name.");
  }

  async createUnique(): Promise<void> {
    this.requireEnabled("zk-prefixer");
    const vault = this.app.vault, root = vault.rootPath, manager = this.app.fileManager;
    if (vault.readOnly) { throw new Error("This vault is read-only. Unique notes cannot be created."); }
    const settings = ["folder", "format", "template"].map(key => this.option("zk-prefixer", key));
    const globalSettings = settings[0] ? null : [vault.getConfig("newFileLocation"), vault.getConfig("newFileFolderPath")];
    const check = (): void => {
      if (!root || this.app.vault !== vault || vault.rootPath !== root || vault.readOnly || this.app.changingVault || !this.app.core.isEnabled("zk-prefixer")
        || this.app.fileManager !== manager || settings.some((value, index) => this.option("zk-prefixer", ["folder", "format", "template"][index]) !== value)
        || globalSettings && (vault.getConfig("newFileLocation") !== globalSettings[0] || vault.getConfig("newFileFolderPath") !== globalSettings[1])) {
        throw new Error("The unique-note vault or settings changed; no further action was taken.");
      }
    };
    check(); await this.app.saveAll(); check(); await vault.refresh(); check();
    for (let attempt = 0; attempt < 10; attempt++) {
      const title = this.uniqueName();
      if (!title || /[\\\u0000-\u001f:*?"<>|]/.test(title) || title.split("/").some(part => !part || part === "." || part === "..")) {
        throw new Error("The unique-note format must produce a safe relative Markdown path.");
      }
      const parent = settings[0] ? vault.getAbstractFileByPath(normalizePath(settings[0])) : manager.getNewFileParent("", title);
      if (!(parent instanceof TFolder) || parent.vault !== vault || vault.getAbstractFileByPath(parent.path) !== parent) { throw new Error("The unique-note parent is no longer a current folder."); }
      const parentPath = parent.path, path = (parentPath && parentPath !== "/" ? parentPath + "/" : "") + title + ".md";
      const content = await this.initialContent("zk-prefixer", title, moment());
      check();
      if (parent.path !== parentPath || vault.getAbstractFileByPath(parentPath) !== parent) { throw new Error("The unique-note parent changed before creation."); }
      try {
        await vault.create(path, content);
      } catch (error) {
        if (!(error instanceof HostError) || error.status !== 409) {
          throw error;
        }
        check(); await vault.refresh(); check();
        continue;
      }
      check();
      const created = vault.getAbstractFileByPath(path);
      if (!(created instanceof TFile)) { throw new Error("The created unique note is no longer available."); }
      await this.app.openFile(path);
      return;
    }
    throw new Error("Other writers repeatedly occupied the generated unique note paths. No existing note was overwritten.");
  }

  async openRandom(): Promise<void> {
    this.requireEnabled("random-note");
    const vault = this.app.vault, root = vault.rootPath, readOnly = vault.readOnly;
    const check = (): void => {
      if (!root || this.app.vault !== vault || vault.rootPath !== root || vault.readOnly !== readOnly || this.app.changingVault || !this.app.core.isEnabled("random-note")) {
        throw new Error("The Random note vault or module changed before opening a note.");
      }
    };
    check();
    if (!readOnly) { await this.app.saveAll(); check(); await vault.refresh(); check(); }
    const files = vault.getMarkdownFiles();
    if (!files.length) {
      new Notice("There are no Markdown notes in this vault.");
      return;
    }
    const file = files[Math.floor(Math.random() * files.length)];
    check();
    if (!file || vault.getAbstractFileByPath(file.path) !== file) { throw new Error("The selected random note changed before opening."); }
    await this.app.openFile(file.path);
  }

  private async insertTemplate(file: TFile, target = this.templateTarget()): Promise<void> {
    target.check();
    const vault = this.app.vault, path = file.path;
    if (file.vault !== vault || file.extension.toLowerCase() !== "md" || vault.getAbstractFileByPath(path) !== file) { throw new Error("The chosen template is no longer available."); }
    const source = await vault.read(file);
    target.check();
    if (file.path !== path || vault.getAbstractFileByPath(path) !== file) { throw new Error("The template changed while it was loading."); }
    const content = expandTemplate(source, target.title, moment(), target.settings[1] || "YYYY-MM-DD", target.settings[2] || "HH:mm");
    const view = target.editor.cm, state = view.state;
    const split = state.selection.main.from === 0 ? { body: content, properties: null } : templateBody(content);
    const insert = Text.of(split.body.split(/\r\n?|\n/));
    const replacement = state.changeByRange(range => ({ changes: { from: range.from, to: range.to, insert }, range: EditorSelection.cursor(range.from + insert.length) }));
    let changes = replacement.changes, selection = replacement.selection, expected = changes.apply(state.doc);
    if (split.properties && Object.keys(split.properties).length) {
      const merged = updateFrontmatter(expected.sliceString(0, expected.length, state.lineBreak), properties => mergeTemplateProperties(properties, split.properties!));
      const next = Text.of(merged.split(state.lineBreak)), before = expected.toString(), after = next.toString();
      let from = 0, suffix = 0;
      while (from < before.length && from < after.length && before[from] === after[from]) { from++; }
      while (suffix < before.length - from && suffix < after.length - from && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) { suffix++; }
      const properties = ChangeSet.of({ from, to: before.length - suffix, insert: next.slice(from, next.length - suffix) }, expected.length);
      changes = changes.compose(properties); selection = selection.map(properties); expected = next;
    }
    const transaction = state.update({ changes, selection, userEvent: "input.template", annotations: isolateHistory.of("full") });
    target.check();
    if (view.state !== state || !transaction.newDoc.eq(expected) || !transaction.newSelection.eq(selection, true)
      || transaction.annotation(isolateHistory) !== "full" || JSON.stringify(transaction.changes.toJSON()) !== JSON.stringify(changes.toJSON())) {
      throw new Error("The template edit or owner changed before insertion. Its source was retained.");
    }
    view.dispatch(transaction);
  }

  private async chooseTemplate(): Promise<void> {
    this.requireEnabled("templates");
    const target = this.templateTarget();
    const configured = this.option("templates", "folder");
    if (!configured) {
      throw new Error("Set a template folder in Settings > Core plugins > Templates first.");
    }
    await this.app.vault.refresh();
    target.check();
    const prefix = this.folder("templates");
    if (!prefix) { throw new Error("Choose a template folder below the vault root."); }
    const files = this.app.vault.getMarkdownFiles().filter(file => file.path.startsWith(prefix)).sort((left, right) => left.path.localeCompare(right.path, undefined, { numeric: true, sensitivity: "base" }));
    if (!files.length) {
      throw new Error("The configured template folder contains no Markdown templates.");
    }
    this.closePicker?.();
    target.check();
    await new Promise<void>((resolve, reject) => {
      const document = target.document;
      const dialog = document.createElement("dialog");
      dialog.id = "template-picker";
      dialog.className = "picker-dialog";
      const title = document.createElement("h2");
      title.className = "prompt-title";
      title.textContent = "Insert template";
      const input = document.createElement("input");
      input.className = "prompt-input";
      input.setAttribute("aria-label", "Find a template");
      const results = document.createElement("div");
      results.className = "suggestion-container";
      let visible: TFile[] = [];
      let selected = 0;
      let disposed = false;
      const dispose = (): void => {
        if (disposed) {
          return;
        }
        disposed = true;
        dialog.close();
        dialog.remove();
        if (this.closePicker === cancel) { this.closePicker = null; }
      };
      const cancel = (): void => {
        dispose();
        resolve();
      };
      this.closePicker = cancel;
      const choose = (file: TFile): void => {
        if (disposed) {
          return;
        }
        dispose();
        this.insertTemplate(file, target).then(resolve, reject);
      };
      const render = (): void => {
        visible = files.filter(file => file.path.toLocaleLowerCase().includes(input.value.toLocaleLowerCase()));
        selected = Math.min(selected, Math.max(0, visible.length - 1));
        results.replaceChildren();
        visible.forEach((file, index) => {
          const button = document.createElement("button");
          button.className = "suggestion-item";
          button.classList.toggle("is-selected", index === selected);
          button.dataset.templatePath = file.path;
          button.textContent = file.path.slice(prefix.length, -3);
          button.addEventListener("click", () => choose(file));
          results.appendChild(button);
        });
        if (!visible.length) {
          results.textContent = "No templates found.";
        }
      };
      input.addEventListener("input", () => { selected = 0; render(); });
      input.addEventListener("keydown", event => {
        if (event.key === "Enter" && visible[selected]) {
          event.preventDefault();
          choose(visible[selected]);
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          selected = Math.max(0, Math.min(visible.length - 1, selected + (event.key === "ArrowDown" ? 1 : -1)));
          render();
        }
      });
      dialog.addEventListener("cancel", cancel);
      dialog.addEventListener("close", () => {
        if (!disposed) {
          cancel();
        }
      });
      dialog.append(title, input, results);
      (document.getElementById("desktop-overlays") ?? document.body).appendChild(dialog);
      render();
      dialog.showModal();
      input.focus();
    });
  }
}
