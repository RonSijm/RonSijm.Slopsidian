import type { App } from "./app";
import { getBrowserHost, type VaultDocument, type VaultFileEdit } from "./contracts";
import type { CapturedFileMove } from "./file-move";
import { fileRenameOptions, planFileRenames, sameFileRenameOptions, type FileRenameOptions, type PlannedFileRename } from "./file-rename-model";
import { removalFolders as reviewedFolderPaths, sameRemovalFolders as sameFolderPaths, sameRemovalManifest as sameManifest } from "./file-removal-model";
import { TFile, TFolder, type FolderManifestEntry } from "./vault";
import type { WorkspaceFileMutation } from "./workspace";

type Entry = CapturedFileMove["entries"][number];
export interface FileRenameReviewItem extends PlannedFileRename<Entry> { readonly version?: string; readonly manifest?: readonly FolderManifestEntry[]; readonly folders?: readonly string[] }
export interface FileRenameReview { readonly options: FileRenameOptions; readonly updateLinks: boolean; readonly items: readonly FileRenameReviewItem[] }
export interface FileRenameProgress { readonly from: string; readonly to: string; readonly noop: boolean }
export interface FileRenameOutcome { readonly completed: readonly FileRenameProgress[]; readonly remaining: number; readonly error: string | null; readonly retired: boolean }

/** A fixed in-place review delegates every write and link decision to the ordinary reviewed FileManager path. */
export class FileRenameOperation {
  readonly completed = new Map<Entry, FileRenameProgress>();
  pending = false;
  private plan: FileRenameReview | null = null;
  private locked: { options: FileRenameOptions; updateLinks: boolean } | null = null;
  private readonly versions = new Map<string, string>();
  private readonly host = getBrowserHost();
  private mutation: WorkspaceFileMutation | undefined;
  private retired = false;

  constructor(readonly captured: CapturedFileMove, private readonly owned: () => boolean,
    private readonly decide: (edits: readonly VaultFileEdit[]) => Promise<boolean> = async () => { throw new Error("Open this rename from its Files menu to decide link updates."); },
    private readonly acknowledged: () => void = () => {}) {}

  get app(): App { return this.captured.app; }
  get remaining(): Entry[] { return this.captured.entries.filter(entry => !this.completed.has(entry)); }
  get reviewed(): FileRenameReview | null { return this.plan; }
  get canConfirm(): boolean { return !this.pending && Boolean(this.plan && this.remaining.length && this.current()); }
  current(mutation: WorkspaceFileMutation | undefined = this.mutation): boolean {
    if (this.retired) { return false; }
    const current = this.owned() && getBrowserHost() === this.host && this.captured.current(mutation);
    if (!current) { this.retired = true; }
    return current;
  }
  retire(): void { this.retired = true; this.plan = null; }
  invalidate(): void { this.plan = null; if (this.pending) { this.retired = true; } }
  private requireCurrent(): void {
    if (!this.current()) { throw new Error("The Files selection, source or owning window changed. Close this review and reopen its actions; completed renames are retained."); }
  }
  private limits(entries: readonly Entry[]): void {
    const files = entries.flatMap(entry => entry.file instanceof TFolder ? this.app.vault.folderFiles(entry.file) : [entry.file as TFile]);
    const folders = entries.flatMap(entry => entry.file instanceof TFolder ? [entry.path, ...reviewedFolderPaths(entry.file)] : []);
    const maximum = (this.host ? 128 : 512) * 1024 * 1024;
    if (!entries.length || entries.length > 64 || files.length > 4096 || files.length + folders.length > 16384 || files.reduce((total, file) => total + file.stat.size, 0) > maximum) {
      throw new Error("Review up to 64 selected roots, 4,096 files, 16,384 entries and " + maximum / 1024 / 1024 + " MiB at a time. Nothing was renamed.");
    }
  }
  private expectedManifest(item: FileRenameReviewItem): FolderManifestEntry[] {
    return item.manifest!.map(entry => ({ ...entry, version: this.versions.get(entry.path) ?? entry.version }));
  }
  private verifySavedVersions(items: readonly FolderManifestEntry[]): void {
    for (const item of items) {
      const cached = this.app.metadataCache.getDocument(item.path), session = this.app.workspace.sessions.get(item.path);
      if (cached && cached.document.version !== item.version || session && session.document?.version !== item.version) {
        throw new Error('"' + item.path + '" changed on disk. Reload it before reviewing names; its draft was retained.');
      }
    }
  }
  private async targetAbsent(item: PlannedFileRename<Entry>): Promise<void> {
    if (item.noop) { return; }
    if (this.app.vault.getAbstractFileByPathInsensitive(item.to) || await this.app.vault.adapter.exists(item.to)) {
      throw new Error('The destination "' + item.to + '" is now occupied. No remaining item was renamed; choose unused names.');
    }
    this.requireCurrent();
  }

  async review(options: FileRenameOptions, updateLinks = true): Promise<FileRenameReview> {
    if (this.pending) { throw new Error("Wait for the current rename review."); }
    this.pending = true; this.plan = null;
    try {
      this.requireCurrent();
      const checked = fileRenameOptions(options);
      if (typeof updateLinks !== "boolean") { throw new Error("Choose whether to update links before reviewing names."); }
      if (this.completed.size && this.locked && (!sameFileRenameOptions(this.locked.options, checked) || this.locked.updateLinks !== updateLinks)) {
        throw new Error("Completed renames were retained. Finish the remaining fixed names or close this review before choosing other naming rules.");
      }
      const entries = this.remaining; this.limits(entries);
      const planned = planFileRenames(entries, checked, this.app.vault.getAllLoadedFiles().map(file => ({ path: file.path, kind: file instanceof TFolder ? "folder" : "file" })));
      if (planned.every(item => item.noop)) { throw new Error("All " + planned.length + " selected items would keep their names. Change the rename fields."); }
      const items: FileRenameReviewItem[] = [];
      for (const item of planned) {
        this.requireCurrent(); await this.targetAbsent(item);
        const saved: FileRenameReviewItem = item.entry.file instanceof TFolder
          ? { ...item, manifest: Object.freeze((await this.app.vault.folderManifest(item.entry.file)).map(entry => Object.freeze({ ...entry }))), folders: Object.freeze(reviewedFolderPaths(item.entry.file)) }
          : { ...item, version: (await this.app.vault.getFileInfo(item.entry.file as TFile)).version };
        this.requireCurrent();
        const versions = saved.manifest ?? [{ path: saved.from, version: saved.version! }];
        this.verifySavedVersions(versions); for (const entry of versions) { this.versions.set(entry.path, entry.version); }
        items.push(Object.freeze(saved));
      }
      this.requireCurrent();
      return this.plan = Object.freeze({ options: checked, updateLinks, items: Object.freeze(items) });
    } finally { this.pending = false; }
  }

  async confirm(options: FileRenameOptions, updateLinks = true): Promise<FileRenameOutcome> {
    if (this.pending) { return this.outcome("Wait for the current rename."); }
    this.pending = true; let preflight = false, attempted: FileRenameReviewItem | null = null;
    try {
      this.requireCurrent();
      const checked = fileRenameOptions(options), plan = this.plan;
      if (!plan || !sameFileRenameOptions(plan.options, checked) || plan.updateLinks !== updateLinks || !this.remaining.length) {
        throw new Error("Review the current complete selection, naming fields and link option before confirming.");
      }
      const remaining = plan.items.filter(item => !this.completed.has(item.entry)); this.limits(remaining.map(item => item.entry));
      // The full remaining group is checked before its first mutation. FileManager also refreshes the actual
      // inventory before writing; its bound source capture rejects unobserved files/folders before storage.
      for (const item of remaining) {
        this.requireCurrent(); await this.targetAbsent(item);
        if (item.entry.file instanceof TFolder) {
          const expected = this.expectedManifest(item), actual = await this.app.vault.folderManifest(item.entry.file);
          if (!sameManifest(expected, actual) || !sameFolderPaths(item.folders!, reviewedFolderPaths(item.entry.file))) { throw new Error("A reviewed folder changed. Review the remaining selection again; nothing else was renamed."); }
          this.verifySavedVersions(expected);
        } else {
          const version = this.versions.get(item.from)!;
          if ((await this.app.vault.getFileInfo(item.entry.file as TFile)).version !== version) { throw new Error("A reviewed file changed. Review the remaining selection again; nothing else was renamed."); }
          this.verifySavedVersions([{ path: item.from, version }]);
        }
        this.requireCurrent();
      }
      preflight = true;
      for (const item of remaining) {
        this.requireCurrent(); this.mutation = undefined;
        if (item.noop) { this.completed.set(item.entry, Object.freeze({ from: item.from, to: item.to, noop: true })); this.locked = { options: plan.options, updateLinks: plan.updateLinks }; this.acknowledged(); continue; }
        attempted = item;
        await this.app.fileManager.moveReviewedEntry(item.entry.file, item.to, {
          version: this.versions.get(item.from), manifest: item.manifest ? this.expectedManifest(item) : undefined, folders: item.folders,
          current: mutation => { this.mutation = mutation; return this.current(mutation); },
          acknowledged: documents => this.accept(item, documents, plan),
        }, async edits => {
          this.requireCurrent();
          const update = this.app.vault.getConfig("alwaysUpdateLinks") === true || await this.decide(edits);
          this.requireCurrent(); return update;
        }, updateLinks);
        if (!this.completed.has(item.entry)) { throw new Error("The rename response was not acknowledged. Inspect both names before retrying."); }
        this.mutation = undefined; attempted = null;
      }
      this.plan = null; return this.outcome(null);
    } catch (error) {
      if (!preflight) { this.plan = null; }
      let uncertainty = "";
      if (attempted && !this.completed.has(attempted.entry)) {
        const vault = this.app.vault;
        let ambiguous = attempted.entry.file.path !== attempted.from || vault.getAbstractFileByPath(attempted.from) !== attempted.entry.file || Boolean(vault.getAbstractFileByPathInsensitive(attempted.to));
        if (!ambiguous && this.current()) { try { ambiguous = await vault.adapter.exists(attempted.to); } catch { ambiguous = true; } }
        if (ambiguous || !this.current()) {
          this.retire(); uncertainty = ' The outcome is unconfirmed. Inspect "' + attempted.from + '" and "' + attempted.to + '" before opening new actions.';
        }
      }
      this.current();
      return this.outcome((this.completed.size ? "Completed renames and unchanged items were retained and will not be repeated. " : "") + (error instanceof Error ? error.message : String(error)) + uncertainty);
    } finally { this.pending = false; this.mutation = undefined; }
  }

  private accept(item: FileRenameReviewItem, documents: readonly VaultDocument[], plan: FileRenameReview): void {
    if (this.completed.has(item.entry) || item.entry.path !== item.from || item.entry.file.path !== item.to || this.app.vault.getAbstractFileByPath(item.to) !== item.entry.file) {
      throw new Error("The rename acknowledgement differs from its fixed reviewed source and destination. Inspect both names before retrying.");
    }
    this.captured.acknowledge(item.entry, item.from, item.to, documents);
    this.completed.set(item.entry, Object.freeze({ from: item.from, to: item.to, noop: false }));
    this.locked = { options: plan.options, updateLinks: plan.updateLinks };
    for (const document of documents) { this.versions.set(document.file.path, document.version); }
    this.acknowledged();
  }
  private outcome(error: string | null): FileRenameOutcome { return { completed: [...this.completed.values()], remaining: this.remaining.length, error, retired: this.retired }; }
}
