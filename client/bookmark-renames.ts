import type { App } from "./app";
import type { BookmarkItem } from "./bookmarks";
import { normalizePath, TAbstractFile } from "./vault";

export interface BookmarkRenameChange { item: BookmarkItem; from: string; to: string; }
interface RenameHost {
  app: App;
  provider: object;
  items(): readonly BookmarkItem[];
  idle(): Promise<void>;
  write(changes: readonly BookmarkRenameChange[], current: () => boolean): Promise<void>;
  warning(message: string): void;
}
interface Witness { file: TAbstractFile; path: string; retired: boolean; }
interface Pending { item: BookmarkItem; saved: string; to: string; witness: Witness; }
const validPath = (value: unknown): value is string => {
  if (typeof value !== "string" || !value || value === "/" || /[\u0000-\u001f]/.test(value) || value.split("/").some(part => part === "." || part === "..")) { return false; }
  try { return normalizePath(value) === value; } catch { return false; }
};
const fileTarget = (item: BookmarkItem): boolean => item.type === "file" || item.type === "folder";

/** Observed namespace events are batched; saved paths and acknowledged objects never imply physical identity. */
export class BookmarkRenameQueue {
  private readonly pending = new Map<BookmarkItem, Pending>();
  private readonly witnesses = new Map<TAbstractFile, Witness>();
  private readonly owner: () => boolean;
  private readonly refs;
  private active = true;
  private failed = false;
  private running: Promise<void> | null = null;
  private flight: Map<BookmarkItem, string> | null = null;
  private acknowledged = false;

  constructor(private readonly host: RenameHost) {
    const { app, provider } = host, vault = app.vault, core = app.core, workspace = app.workspace;
    const root = vault.rootPath, node = vault.getRoot(), adapter = vault.adapter, epoch = vault.getAdapterOwner?.();
    this.owner = () => this.active && app.vault === vault && app.core === core && app.workspace === workspace && Boolean(root)
      && vault.rootPath === root && vault.getRoot() === node && vault.adapter === adapter && vault.getAdapterOwner?.() === epoch
      && !app.changingVault && !vault.readOnly && core.isEnabled("bookmarks") && core.getEnabledPluginById("bookmarks") === provider;
    this.refs = [vault.on("delete", file => { const witness = this.witnesses.get(file as TAbstractFile); if (witness) { witness.retired = true; } }),
      vault.on("snapshot-changed", () => {
        // A producer can publish its observed rename immediately after installing the new namespace.
        // Missing/replaced objects retire now; changed paths still require an exact later rename event.
        for (const witness of this.witnesses.values()) {
          if (vault.getAbstractFileByPath(witness.file.path) !== witness.file) { witness.retired = true; }
        }
      })];
  }

  observe(candidate: unknown, oldPath: unknown): void {
    if (!this.active || this.failed) { return; }
    const items = this.host.items().filter(item => fileTarget(item) && (this.pending.get(item)?.to ?? item.path) === oldPath);
    if (!items.length) { return; }
    const { app } = this.host, vault = app.vault;
    if (!this.owner() || !(candidate instanceof TAbstractFile) || candidate.vault !== vault || !validPath(oldPath)
      || !validPath(candidate.path) || vault.getAbstractFileByPath(candidate.path) !== candidate) {
      this.fail("An unverified file rename was ignored. Review the current bookmark targets."); return;
    }
    if (candidate.path === oldPath) { return; }
    let witness = this.witnesses.get(candidate);
    if (witness && (witness.retired || witness.path !== oldPath)) {
      this.fail("A file's rename history changed before its bookmarks were updated. Review the current targets."); return;
    }
    if (!witness) { witness = { file: candidate, path: candidate.path, retired: false }; this.witnesses.set(candidate, witness); }
    else { witness.path = candidate.path; }
    for (const item of items) {
      const prior = this.pending.get(item), path = prior?.to ?? item.path;
      if (path !== oldPath) { continue; }
      if (prior && prior.witness !== witness) {
        this.fail("A renamed path was reused by another file before its bookmarks were updated. Review the targets."); return;
      }
      this.pending.set(item, prior ? { ...prior, to: candidate.path } : { item, saved: oldPath, to: candidate.path, witness });
    }
    if (this.pending.size) { this.schedule(); }
  }

  /** Only the host's exact acknowledged clone mapping can preserve a pending item across another edit. */
  remap(mapping: ReadonlyMap<BookmarkItem, BookmarkItem>): void {
    for (const [item, pending] of [...this.pending]) {
      const next = mapping.get(item), saved = this.flight?.get(item) ?? pending.saved;
      this.pending.delete(item);
      // An explicit target change/removal wins over an earlier automatic rename offer.
      if (!next || !fileTarget(next) || next.path !== saved) { continue; }
      if (pending.to !== saved) { this.pending.set(next, { ...pending, item: next, saved }); }
    }
    if (this.flight) { this.acknowledged = true; }
  }

  reset(): void { this.pending.clear(); this.witnesses.clear(); this.failed = false; }
  dispose(): void { this.active = false; this.pending.clear(); this.witnesses.clear(); for (const ref of this.refs) { ref.emitter.offref(ref); } }

  private current(witness: Witness): boolean {
    return this.owner() && !witness.retired && witness.file.vault === this.host.app.vault && witness.file.path === witness.path
      && this.host.app.vault.getAbstractFileByPath(witness.path) === witness.file;
  }
  private fail(message: string): void {
    this.failed = true; this.pending.clear(); this.witnesses.clear(); this.host.warning(message);
  }
  private schedule(): void {
    if (this.running || !this.active || this.failed) { return; }
    const work = Promise.resolve().then(() => this.flush()).catch(error => {
      if (this.active) { this.fail("Files moved, but their bookmarks could not be updated. Review targets before retrying. " + (error instanceof Error ? error.message : String(error))); }
    });
    this.running = work;
    void this.host.app.workspace.track(work);
    void work.then(() => { this.running = null; if (this.pending.size) { this.schedule(); } else { this.witnesses.clear(); } });
  }
  private async flush(): Promise<void> {
    while (this.active && !this.failed && this.pending.size) {
      await this.host.idle();
      if (!this.active || this.failed || !this.pending.size) { return; }
      const items = this.host.items();
      const selected = [...this.pending.values()].filter(pending => {
        if (items.includes(pending.item) && pending.item.path === pending.saved && fileTarget(pending.item)) { return true; }
        this.pending.delete(pending.item); return false;
      });
      if (!selected.length) { continue; }
      if (!selected.every(pending => this.current(pending.witness))) { throw new Error("The original vault or renamed file changed."); }
      const changes = selected.map(pending => ({ item: pending.item, from: pending.saved, to: pending.to }));
      const snapshots = changes.map(change => ({ ...change, json: JSON.stringify(change.item) }));
      const current = (): boolean => !this.failed && this.active && selected.every(pending => this.current(pending.witness))
        && snapshots.every(snapshot => this.host.items().includes(snapshot.item) && snapshot.item.path === snapshot.from && JSON.stringify(snapshot.item) === snapshot.json);
      this.flight = new Map(changes.map(change => [change.item, change.to])); this.acknowledged = false;
      try {
        await this.host.write(changes, current);
        if (!this.acknowledged) { throw new Error("The saved bookmark data did not acknowledge its original items."); }
      } finally { this.flight = null; }
    }
  }
}
