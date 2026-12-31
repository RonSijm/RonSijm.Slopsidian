import type { App } from "./app";
import type { VaultDocument } from "./contracts";
import type { BaseFile } from "./bases-expression";
import { baseLinkDisplay } from "./bases-expression";
import { type BaseDocument } from "./bases-model";
import { baseCreationFolder, readBaseCreationSettings } from "./bases-creation-settings";
import { inferBaseNoteDefaults } from "./bases-note-defaults";
import type { BaseNoteInferenceBaseline } from "./bases-note-inference-binding";
import type { TFile } from "./vault";
import { createLinkResolver, fileLinktext, linkTextFormat } from "./links";

/** Use the ordinary parent and native first-free suffix only before a review exists. */
export function baseNoteInitialName(app: App, sourcePath: string, folder: string | null): string {
  const input = folder === null ? "Untitled" : folder + "/Untitled";
  const requested = app.fileManager.getNewNotePath(input, sourcePath, true);
  const path = app.vault.getAvailablePath(requested.slice(0, -3), "md");
  // A slash also makes a root destination explicit when the normal preference is another folder.
  return path.includes("/") ? path : "/" + path;
}

export interface BaseNoteContextOptions {
  readonly model: BaseDocument;
  readonly selected: string;
  readonly context: BaseFile;
  readonly files: readonly BaseFile[];
  readonly placementPath: string;
  readonly baselines?: readonly BaseNoteInferenceBaseline[];
  readonly now?: number;
}

/** One inference/placement implementation for standalone and embedded query snapshots. */
export function baseNoteContext(app: App, options: BaseNoteContextOptions) {
  const { model, selected, context, files, placementPath } = options;
  const settings = readBaseCreationSettings(model.source), now = options.now ?? Date.now();
  const types = Object.values(app.metadataTypeManager.getAllProperties()).map(info => ({ name: info.name, type: info.widget }));
  let initialName: string | undefined;
  const nameForFolder = (folder: string | null): string => baseNoteInitialName(app, placementPath, folder);
  const infer = (name?: string) => {
    let proposed: BaseFile | undefined;
    const explicit = name === undefined ? null : app.fileManager.getNewNotePath(name, placementPath, true);
    const defaults = inferBaseNoteDefaults(model, selected, key => app.metadataTypeManager.getAssignedWidget(key), {
      context, files, now, types,
      newFile: folder => {
        const chosen = baseCreationFolder(settings, app.vault.getFileByPath(settings.template) ? settings.template : null, folder);
        const input = name === undefined ? nameForFolder(chosen) : name;
        if (name === undefined) initialName = input;
        const path = explicit ?? app.fileManager.getNewNotePath(input, placementPath, true), filename = path.split("/").at(-1)!;
        return proposed = { path, name: filename, basename: filename.replace(/\.md$/i, ""), extension: "md", properties: {}, tags: [], links: [], stat: { ctime: now, mtime: now, size: 0 } };
      },
      linkText: value => {
        const catalog: readonly { path: string }[] = proposed ? [...app.vault.getFiles(), proposed] : app.vault.getFiles(), source = proposed?.path ?? "";
        const target = createLinkResolver(catalog)(value.path, source);
        if (!target || target.ambiguous) throw new Error("An inferred link needs one unambiguous saved or planned target.");
        const link = fileLinktext(catalog, target.file.path, source, true, linkTextFormat(app.vault.getConfig("newLinkFormat"))), display = baseLinkDisplay(value);
        return { text: "[[" + link + (display ? "|" + display : "") + "]]", path: target.file.path === proposed?.path ? undefined : target.file.path };
      },
    });
    const documents = app.metadataCache.getDocuments();
    const baselines = (defaults.dependencies ?? []).map(path => options.baselines?.find(entry => entry.path === path)
      ?? { path, file: app.vault.getFileByPath(path), document: documents.find(entry => entry.document.file.path === path)?.document ?? null });
    return { defaults, baselines };
  };
  const initial = infer();
  return { settings, initial, initialName: initialName ?? nameForFolder(baseCreationFolder(settings, app.vault.getFileByPath(settings.template) ? settings.template : null, initial.defaults.folder)), nameForFolder, infer };
}

const sameDocument = (actual: VaultDocument, expected: VaultDocument): boolean => actual.file.path === expected.file.path && actual.version === expected.version
  && actual.content === expected.content && (actual.hasBom === true) === (expected.hasBom === true);

/** A rendered source can own a current draft without saving it or creating an editor. */
export class BaseNoteSourceBinding {
  readonly baseline: BaseNoteInferenceBaseline;
  readonly document: VaultDocument;
  readonly text: string;
  private readonly session;
  private readonly saved: VaultDocument;
  private readonly path: string;
  private readonly vault;
  private readonly adapter;
  private readonly adapterOwner;
  private readonly root;
  private readonly configurationOwner;
  private readonly configDir;
  private retired = false;
  constructor(private readonly app: App, private readonly file: TFile, private readonly owner: () => boolean) {
    this.vault = app.vault; this.adapter = this.vault.adapter; this.adapterOwner = this.vault.getAdapterOwner(); this.root = this.vault.rootPath;
    this.configurationOwner = this.vault.configurationOwner; this.configDir = this.vault.configDir; this.path = file.path;
    this.session = app.workspace.sessions.get(this.path) ?? null;
    const indexed = app.metadataCache.getDocument(this.path);
    const saved = this.session?.document ?? indexed?.document;
    if (!saved?.version || saved.file.path !== this.path) throw new Error("The containing note needs a current saved-document baseline. Save it once before creating from its base.");
    this.saved = saved; this.document = structuredClone(saved); this.text = this.session?.text ?? indexed?.text ?? saved.content;
    if (this.document.file.stat) Object.freeze(this.document.file.stat); Object.freeze(this.document.file); Object.freeze(this.document);
    if (!this.current()) throw new Error("The containing note or rendered query changed. Reopen its current base.");
    this.baseline = Object.freeze({ path: this.path, file, document: this.document, draft: Object.freeze({ text: this.text, current: () => this.current() }) });
  }
  current(): boolean {
    if (this.retired) return false;
    const session = this.app.workspace.sessions.get(this.path) ?? null, indexed = this.app.metadataCache.getDocument(this.path);
    const current = Boolean(this.root) && this.owner() && this.app.vault === this.vault && this.vault.rootPath === this.root && this.vault.adapter === this.adapter && this.vault.getAdapterOwner() === this.adapterOwner
      && this.vault.configurationOwner === this.configurationOwner && this.vault.configDir === this.configDir && this.file.path === this.path && this.vault.getFileByPath(this.path) === this.file
      && Boolean(indexed && !indexed.missing && !indexed.cache.errors.length && indexed.text === this.text && sameDocument(indexed.document, this.document))
      && session === this.session && (session ? session.originRoot === this.root && session.document === this.saved && sameDocument(session.document, this.document) && session.text === this.text && !session.isSaving && !session.isReloading
        : Boolean(indexed && indexed.text === this.text && sameDocument(indexed.document, this.document)));
    if (!current) this.retired = true;
    return current;
  }
  async verify(): Promise<void> {
    if (!this.current()) throw new Error("The containing note or draft owner changed. No note was created.");
    const actual = await this.vault.readDocument(this.path);
    if (!this.current() || !sameDocument(actual, this.document)) throw new Error("The saved containing note changed on disk. No note was created; refresh its current draft and base.");
  }
}
