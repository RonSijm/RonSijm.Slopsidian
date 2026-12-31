import type { App } from "./app";

/** Drain accepted work; refuse dirty panes before starting I/O or replacing their metadata. */
export async function rebuildVaultCache(app: App, owned: () => boolean = () => true): Promise<void> {
  const vault = app.vault, root = vault.rootPath, adapter = vault.adapter, epoch = vault.getAdapterOwner(), configDir = vault.configDir, workspace = app.workspace, cache = app.metadataCache;
  const current = (): boolean => owned() && !!root && app.vault === vault && vault.rootPath === root && vault.adapter === adapter && vault.getAdapterOwner() === epoch && vault.configDir === configDir && app.workspace === workspace && app.metadataCache === cache && !app.changingVault && !workspace.isChangingFiles && !workspace.isChangingLayout;
  if (!current()) { throw new Error("Wait for the vault and workspace to finish loading before rebuilding its cache."); }
  if (workspace.hasUnsavedChanges) { throw new Error("Save or discard your open changes before rebuilding the vault cache."); }
  await workspace.whenIdle();
  if (!current() || workspace.hasUnsavedChanges) { throw new Error("The vault or open work changed while waiting for saves. Finish saving before rebuilding its cache."); }
  await cache.rebuild(() => current() && !workspace.hasUnsavedChanges);
}
