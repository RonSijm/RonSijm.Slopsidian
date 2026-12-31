import { getBrowserHost, HostError } from "./contracts";
import { eligibleMoveFolder, moveFolderPath } from "./file-move-model";
import type { CapturedFileMove } from "./file-move";
import { planFileCopies, type PlannedFileCopy } from "./file-copy-model";
import { removalFolders, sameRemovalFolders, sameRemovalManifest } from "./file-removal-model";
import { TAbstractFile, TFile, TFolder, type FolderManifestEntry } from "./vault";
import type { WorkspaceFileMutation } from "./workspace";

type Entry = CapturedFileMove["entries"][number];
interface ParentStamp { readonly file: TAbstractFile; readonly path: string; readonly parent: TFolder | null }
interface Destination { readonly path: string; readonly create: boolean; readonly folder: TFolder | null; readonly parents: readonly ParentStamp[] }
export interface FileCopyReviewItem extends PlannedFileCopy<Entry> { readonly version?: string; readonly manifest?: readonly FolderManifestEntry[]; readonly folders?: readonly string[] }
export interface FileCopyReview { readonly destination: string; readonly create: boolean; readonly items: readonly FileCopyReviewItem[] }
export interface FileCopyReceipt { readonly from: string; readonly to: string; readonly file: TAbstractFile }
export interface FileCopyOutcome { readonly completed: readonly FileCopyReceipt[]; readonly remaining: number; readonly error: string | null; readonly retired: boolean }

/** Host transport status/envelopes belong in diagnostics; show the actual actionable copy message. */
export function fileCopyErrorMessage(issue: unknown): string {
  if (!(issue instanceof Error)) { return String(issue); }
  if (!(issue instanceof HostError)) { return issue.message; }
  const prefix = "Host " + issue.status + ": ", message = issue.message.startsWith(prefix) ? issue.message.slice(prefix.length) : issue.message;
  try { const data: unknown = JSON.parse(message); if (data && typeof data === "object" && "error" in data && typeof data.error === "string") { return data.error; } }
  catch { /* Browser hosts already supply a plain action message. */ }
  return message;
}

/** An explicit destination review delegates every byte to the real reviewed FileManager/Vault copy path. */
export class FileCopyOperation {
  readonly completed = new Map<Entry, FileCopyReceipt>();
  readonly created: string[] = [];
  pending = false;
  private plan: FileCopyReview | null = null;
  private destination: Destination | null = null;
  private fixed: FileCopyReview | null = null;
  private retired = false;
  private mutation: WorkspaceFileMutation | undefined;
  private readonly host = getBrowserHost();
  constructor(readonly captured: CapturedFileMove, private readonly owned: () => boolean, private readonly acknowledged: () => void = () => {}) {}
  get app() { return this.captured.app; }
  get remaining(): Entry[] { return this.captured.entries.filter(entry => !this.completed.has(entry)); }
  get reviewed(): FileCopyReview | null { return this.plan; }
  get canConfirm(): boolean { return !this.pending && Boolean(this.plan && this.remaining.length && this.current()); }
  current(mutation: WorkspaceFileMutation | undefined = this.mutation): boolean {
    if (this.retired) { return false; }
    const current = this.owned() && getBrowserHost() === this.host && this.captured.current(mutation) && this.destinationCurrent();
    if (!current) { this.retired = true; }
    return current;
  }
  retire(): void { this.retired = true; this.plan = null; }
  invalidate(): void {
    this.plan = null;
    if (this.pending || this.completed.size || this.created.length) { this.retired = true; }
    else { this.destination = null; }
  }
  folders(): TFolder[] { return this.app.vault.getAllLoadedFiles().filter((file): file is TFolder => file instanceof TFolder && eligibleMoveFolder(this.captured.entries, file.path)); }
  private requireCurrent(): void { if (!this.current()) { throw new Error("The copy sources, destination or owning window changed. Close this review and reopen its actions; completed copies are retained."); } }
  private parents(file: TAbstractFile): readonly ParentStamp[] {
    const result: ParentStamp[] = [];
    for (let parent: TAbstractFile | null = file; parent; parent = parent.parent) { result.push(Object.freeze({ file: parent, path: parent.path, parent: parent.parent })); }
    return Object.freeze(result);
  }
  private destinationCurrent(): boolean {
    if (!this.destination) { return true; }
    const vault = this.app.vault, { path, folder, parents } = this.destination;
    return parents.every(stamp => stamp.file.vault === vault && stamp.file.path === stamp.path && stamp.file.parent === stamp.parent && vault.getAbstractFileByPath(stamp.path) === stamp.file)
      && (folder ? vault.getAbstractFileByPath(path) === folder : !vault.getAbstractFileByPathInsensitive(path));
  }
  private limits(entries: readonly Entry[]): void {
    const files = entries.flatMap(entry => entry.file instanceof TFolder ? this.app.vault.folderFiles(entry.file) : [entry.file as TFile]);
    const folders = entries.flatMap(entry => entry.file instanceof TFolder ? [entry.path, ...removalFolders(entry.file)] : []), maximum = (this.host ? 128 : 512) * 1024 * 1024;
    if (!entries.length || entries.length > 64 || files.length > 4096 || files.length + folders.length > 16384 || files.reduce((total, file) => total + file.stat.size, 0) > maximum) {
      throw new Error("Review up to 64 roots, 4,096 files, 16,384 entries and " + maximum / 1024 / 1024 + " MiB at a time.");
    }
  }
  private verifySavedVersions(item: FileCopyReviewItem): void {
    for (const entry of item.manifest ?? [{ path: item.from, version: item.version! }]) {
      const cached = this.app.metadataCache.getDocument(entry.path), session = this.app.workspace.sessions.get(entry.path);
      if (cached && cached.document.version !== entry.version || session && session.document?.version !== entry.version) {
        throw new Error('"' + entry.path + '" changed on disk. Reload it before reviewing copies; its draft was retained.');
      }
    }
  }
  private async targetAbsent(item: PlannedFileCopy<Entry>): Promise<void> {
    if (this.app.vault.getAbstractFileByPathInsensitive(item.to) || await this.app.vault.adapter.exists(item.to)) {
      throw new Error('The reviewed copy destination "' + item.to + '" is now occupied. Nothing was overwritten; review copies again.');
    }
    this.requireCurrent();
  }
  async review(destination: string, create = false): Promise<FileCopyReview> {
    if (this.pending) { throw new Error("Wait for the current copy review."); }
    this.pending = true; this.plan = null;
    try {
      this.requireCurrent(); if (typeof create !== "boolean") { throw new Error("Choose whether this copy creates its destination folder."); }
      const path = moveFolderPath(destination), vault = this.app.vault;
      if (this.fixed && (this.fixed.destination !== path || this.fixed.create !== create)) { throw new Error("Completed copies are retained. Finish their fixed remaining destinations or close this review."); }
      const folder = path === "/" ? vault.getRoot() : vault.getAbstractFileByPathInsensitive(path);
      if (folder && (!(folder instanceof TFolder) || folder.path !== path || vault.getAbstractFileByPath(path) !== folder)) { throw new Error("Choose an exact existing folder, without conflicting casing or a file in its place."); }
      if (create && folder && !this.created.length) { throw new Error("The typed destination already exists. Select that existing folder and review copies again."); }
      if (!folder && !create) { throw new Error("Select an existing folder or explicitly review creating the typed folder."); }
      const parents: ParentStamp[] = [...this.parents(folder ?? vault.getRoot())];
      if (!folder) {
        const parts = path.split("/");
        for (let i = 1; i < parts.length; i++) {
          const parentPath = parts.slice(0, i).join("/"), parent = vault.getAbstractFileByPathInsensitive(parentPath);
          if (parent && (!(parent instanceof TFolder) || parent.path !== parentPath)) { throw new Error("A destination parent is occupied or has conflicting casing."); }
          if (parent) { parents.push(...this.parents(parent)); }
        }
        if (await vault.adapter.exists(path)) { throw new Error("The new destination folder is already present on disk. Refresh before reviewing copies."); }
      }
      this.destination = Object.freeze({ path, create, folder: folder as TFolder | null, parents: Object.freeze(parents) }); this.requireCurrent();
      const remaining = this.remaining; this.limits(remaining);
      const planned = this.fixed ? this.fixed.items.filter(item => !this.completed.has(item.entry)) : planFileCopies(remaining, path, vault.getAllLoadedFiles().map(file => ({ path: file.path, kind: file instanceof TFolder ? "folder" : "file" })));
      const items: FileCopyReviewItem[] = [];
      for (const item of planned) {
        this.requireCurrent(); await this.targetAbsent(item);
        const saved: FileCopyReviewItem = item.entry.file instanceof TFolder
          ? { ...item, manifest: Object.freeze((await vault.folderManifest(item.entry.file)).map(entry => Object.freeze({ ...entry }))), folders: Object.freeze(removalFolders(item.entry.file)) }
          : { ...item, version: (await vault.getFileInfo(item.entry.file as TFile)).version };
        this.verifySavedVersions(saved); this.requireCurrent(); items.push(Object.freeze(saved));
      }
      return this.plan = Object.freeze({ destination: path, create, items: Object.freeze(items) });
    } finally { this.pending = false; }
  }
  async confirm(destination: string, create = false): Promise<FileCopyOutcome> {
    if (this.pending) { return this.outcome("Wait for the current copy operation."); }
    this.pending = true; let attempted: FileCopyReviewItem | null = null, preflight = false;
    try {
      this.requireCurrent(); const plan = this.plan;
      if (!plan || plan.destination !== moveFolderPath(destination) || plan.create !== create || !this.remaining.length) { throw new Error("Review this complete selection and exact destination before confirming copies."); }
      const remaining = plan.items.filter(item => !this.completed.has(item.entry)); this.limits(remaining.map(item => item.entry));
      for (const item of remaining) {
        this.requireCurrent(); await this.targetAbsent(item);
        if (item.entry.file instanceof TFolder) {
          if (!sameRemovalManifest(item.manifest!, await this.app.vault.folderManifest(item.entry.file)) || !sameRemovalFolders(item.folders!, removalFolders(item.entry.file))) { throw new Error("A reviewed copy folder changed. Review copies again; no remaining item was copied."); }
        } else if ((await this.app.vault.getFileInfo(item.entry.file as TFile)).version !== item.version) { throw new Error("A reviewed copy source changed. Review copies again; no remaining item was copied."); }
        this.verifySavedVersions(item); this.requireCurrent();
      }
      preflight = true;
      if (!this.destination!.folder) {
        const folder = await this.app.fileManager.createReviewedMoveFolder(plan.destination, mutation => { this.mutation = mutation; return this.current(mutation); });
        this.created.push(folder.path); this.destination = Object.freeze({ ...this.destination!, folder, parents: this.parents(folder) }); this.fixed = plan; this.mutation = undefined; this.requireCurrent();
      }
      for (const item of remaining) {
        this.requireCurrent(); attempted = item; this.mutation = undefined;
        const copied = await this.app.fileManager.copyReviewedEntry(item.entry.file, item.to, {
          version: item.version, manifest: item.manifest, folders: item.folders,
          current: mutation => { this.mutation = mutation; return this.current(mutation); },
          acknowledged: file => {
            if (this.completed.has(item.entry) || file === item.entry.file || file.vault !== this.app.vault || file.path !== item.to || this.app.vault.getAbstractFileByPath(item.to) !== file
              || (file instanceof TFolder) !== (item.entry.file instanceof TFolder)) { throw new Error("The copy acknowledgement differs from its fixed reviewed source/destination. Inspect both locations."); }
            this.completed.set(item.entry, Object.freeze({ from: item.from, to: item.to, file })); this.fixed = plan; this.acknowledged();
          },
        });
        if (this.completed.get(item.entry)?.file !== copied) { throw new Error("The copy response has no matching acknowledgement. Inspect both locations before retrying."); }
        attempted = null; this.mutation = undefined;
      }
      this.plan = null; return this.outcome(null);
    } catch (issue) {
      if (!preflight) { this.plan = null; }
      let uncertainty = "";
      if (attempted && !this.completed.has(attempted.entry)) {
        let ambiguous = Boolean(this.app.vault.getAbstractFileByPathInsensitive(attempted.to)) || !this.current();
        if (!ambiguous) { try { ambiguous = await this.app.vault.adapter.exists(attempted.to); } catch { ambiguous = true; } }
        if (ambiguous) { this.retire(); uncertainty = ' The outcome is unconfirmed. Inspect "' + attempted.from + '" and "' + attempted.to + '" before opening new actions.'; }
      }
      this.current(); return this.outcome((this.completed.size ? "Completed copies are retained and will not be repeated. " : "") + fileCopyErrorMessage(issue) + uncertainty);
    } finally { this.pending = false; this.mutation = undefined; }
  }
  private outcome(error: string | null): FileCopyOutcome { return { completed: [...this.completed.values()], remaining: this.remaining.length, error, retired: this.retired }; }
}
