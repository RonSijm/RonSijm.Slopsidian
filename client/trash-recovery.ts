import type { App } from "./app";
import { TFolder, type TAbstractFile } from "./vault";
import { TRASH_ITEM_LIMITS } from "./trash-recovery-model";
import type { VaultTrashItem, VaultTrashItemsReview, VaultTrashItemReviewItem } from "./trash-recovery-contracts";

export interface TrashItemsPlan { readonly root: string; readonly folder: TFolder; readonly folderPath: string; readonly entries: readonly VaultTrashItem[]; readonly review: VaultTrashItemsReview }
export interface TrashItemsResult { restored: VaultTrashItemReviewItem[]; remaining: VaultTrashItemReviewItem[]; error: string | null }
interface Lease { current(): boolean; dispose(): void; remaining: Set<string>; started: boolean }
const leases = new WeakMap<TrashItemsPlan, Lease>();
export function disposeTrashItemsPlan(plan: TrashItemsPlan | null): void { if (plan) { leases.get(plan)?.dispose(); leases.delete(plan); } }

export function trashDestinationsFree(app: App, items: readonly VaultTrashItemReviewItem[]): boolean {
  for (const item of items) {
    if (app.vault.getAbstractFileByPathInsensitive(item.newPath)) return false;
    const target = item.newPath.toLowerCase(), conflicts = (path: string): boolean => path.toLowerCase() === target || item.kind === "folder" && path.toLowerCase().startsWith(target + "/");
    if ([...app.workspace.sessions.keys()].some(conflicts) || app.workspace.leaves().some(leaf => { const path = (leaf.view as { file?: TAbstractFile }).file?.path; return !!path && conflicts(path); })) return false;
  }
  return true;
}
export async function reviewTrashItems(app: App, entries: readonly VaultTrashItem[], folder: TFolder, owner: () => boolean): Promise<TrashItemsPlan> {
  const vault = app.vault, workspace = app.workspace, core = app.core, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, folderPath = folder.path;
  if (!root || vault.readOnly || !vault.supportsTrashRestore || entries.length < 1 || entries.length > TRASH_ITEM_LIMITS.selection || new Set(entries.map(e => e.path.toLowerCase())).size !== entries.length) throw new Error("Select 1–20 current trash files/folders in a supported writable native vault.");
  let retired = false; const refs: ReturnType<typeof vault.on>[] = [], remaining = new Set<string>();
  const dispose = (): void => { retired = true; for (const ref of refs.splice(0)) vault.offref(ref); };
  const owned = (): boolean => {
    const good = !retired && owner() && app.vault === vault && app.workspace === workspace && app.core === core && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter
      && !vault.readOnly && !app.changingVault && !workspace.isChangingLayout && !core.busy && core.isEnabled("file-explorer") && folder.vault === vault && folder.path === folderPath && vault.getFolderByPath(folderPath) === folder;
    if (!good) dispose(); return good;
  };
  const retires = (file: unknown, old?: unknown): void => { const path = typeof old === "string" ? old : (file as TAbstractFile | undefined)?.path; if (file === folder || typeof path === "string" && (folderPath === path || folderPath.startsWith(path + "/"))) dispose(); };
  refs.push(vault.on("rename", retires), vault.on("delete", retires), vault.on("snapshot-changed", () => { owned(); }));
  const selected = entries.map(e => Object.freeze({ ...e }));
  try {
    if (!owned() || workspace.isChangingFiles) throw new Error("Wait for the captured Files pane and current folder before reviewing recovery.");
    const result = await vault.reviewTrashItems(selected, folder);
    if (!owned() || workspace.isChangingFiles || !trashDestinationsFree(app, result.items)) throw new Error("The restore owner, selection, destination or open views changed. Review every destination again.");
    const review = Object.freeze({ ...result, items: Object.freeze(result.items.map(item => Object.freeze({ ...item, files: Object.freeze(item.files.map(f => Object.freeze({ ...f }))), folders: Object.freeze([...item.folders]) }))) }) as unknown as VaultTrashItemsReview;
    review.items.forEach(item => remaining.add(item.trashPath));
    const plan: TrashItemsPlan = Object.freeze({ root, folder, folderPath, entries: Object.freeze(selected), review });
    const lease: Lease = { current: () => owned() && trashDestinationsFree(app, review.items.filter(item => remaining.has(item.trashPath))), dispose, remaining, started: false };
    leases.set(plan, lease); return plan;
  } catch (error) { dispose(); throw error; }
}
export async function restoreTrashItems(app: App, plan: TrashItemsPlan, owner: () => boolean): Promise<TrashItemsResult> {
  const restored: VaultTrashItemReviewItem[] = [], lease = leases.get(plan);
  try {
    if (!lease || lease.started || !owner() || !lease.current() || app.workspace.isChangingFiles) throw new Error("This restore review is stale, consumed or no longer owned. Review vault trash again.");
    lease.started = true;
    for (const item of plan.review.items) {
      const current = (): boolean => owner() && lease.current();
      if (!current()) throw new Error("The remaining restore group or its source pane changed.");
      let acknowledged = false;
      try {
        await app.fileManager.restoreTrashItem(plan.review, item, current, () => { acknowledged = true; lease.remaining.delete(item.trashPath); });
        if (!acknowledged) throw new Error("The restore response could not be acknowledged.");
        restored.push(item);
      } catch (error) { if (acknowledged) restored.push(item); throw error; }
    }
    return { restored, remaining: [], error: null };
  } catch (error) {
    return { restored, remaining: plan.review.items.slice(restored.length), error: (error instanceof Error ? error.message : String(error)) + " Acknowledged items were kept. Inspect both destinations and .trash; this review cannot replay." };
  } finally { disposeTrashItemsPlan(plan); }
}
