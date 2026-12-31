import type { ConfigurationDirectoryPreparation, VaultSnapshot } from "./contracts";
import { configurationDirectoryName } from "./config-directory";

export interface ConfigurationSelection { root: string; configDir: string; configurationOwner: string; sourceEpoch?: number }
class RetiredConfigurationChange extends Error {}
function configurationReceipt(value: unknown): value is VaultSnapshot {
  if (!value || typeof value !== "object") { return false; }
  const snapshot = value as VaultSnapshot;
  if (typeof snapshot.root !== "string" || !snapshot.root || typeof snapshot.name !== "string" || !Array.isArray(snapshot.files) || !Array.isArray(snapshot.plugins)
    || typeof snapshot.configurationOwner !== "string" || !snapshot.configurationOwner || typeof snapshot.configDir !== "string") { return false; }
  try { return configurationDirectoryName(snapshot.configDir) === snapshot.configDir; } catch { return false; }
}
export interface ConfigurationDirectoryLifecycle {
  current(): ConfigurationSelection | null;
  prepare(selection: ConfigurationSelection, configDir: string): Promise<ConfigurationDirectoryPreparation>;
  cancel(preparation: ConfigurationDirectoryPreparation): Promise<void>;
  leave(): Promise<void>;
  commit(preparation: ConfigurationDirectoryPreparation): Promise<VaultSnapshot>;
  reconcile(): Promise<VaultSnapshot>;
  accept(snapshot: VaultSnapshot): Promise<void>;
  resume(): Promise<void>;
  lock(message: string): void;
}

/** One owned restart; a lost commit response is reconciled, never retried. */
export class ConfigurationDirectoryChange {
  private operation: Promise<void> | null = null;
  constructor(private readonly lifecycle: ConfigurationDirectoryLifecycle) {}
  get busy(): boolean { return this.operation !== null; }
  async whenIdle(): Promise<void> { await this.operation; }
  run(value: string, owned: () => boolean = () => true): Promise<void> {
    if (this.operation) { return Promise.reject(new Error("A configuration-folder restart is already in progress.")); }
    const operation = this.perform(value, owned);
    this.operation = operation;
    const clear = (): void => { if (this.operation === operation) { this.operation = null; } };
    void operation.then(clear, clear);
    return operation;
  }
  private async perform(value: string, owned: () => boolean): Promise<void> {
    const configDir = configurationDirectoryName(value), selection = this.lifecycle.current();
    if (!owned() || !selection?.root || !selection.configurationOwner) { throw new Error("Open the current vault's Files and links settings before restarting."); }
    if (selection.configDir === configDir) { return; }
    const current = (): boolean => {
      const live = this.lifecycle.current();
      return live?.root === selection.root && live.configDir === selection.configDir && live.configurationOwner === selection.configurationOwner && live.sourceEpoch === selection.sourceEpoch;
    };
    let preparation: ConfigurationDirectoryPreparation | null = null, draining = false, commitAttempted = false, acknowledged: VaultSnapshot | null = null;
    try {
      preparation = await this.lifecycle.prepare(selection, configDir);
      if (preparation.root !== selection.root || preparation.configDir !== configDir || preparation.configurationOwner !== selection.configurationOwner || typeof preparation.token !== "string" || !preparation.token || typeof preparation.exists !== "boolean") { throw new Error("The host returned an invalid configuration-folder preparation."); }
      if (!owned() || !current()) { throw new Error("The page or vault changed before its configuration-folder restart. Nothing was switched."); }
      draining = true;
      await this.lifecycle.leave();
      if (!current()) { throw new Error("The vault changed while preparing to restart. Nothing was switched."); }
      commitAttempted = true;
      const snapshot = await this.lifecycle.commit(preparation);
      if (!current()) { throw new RetiredConfigurationChange("The selected vault or provider changed while the restart was committing. Its previous acknowledgement was not adopted or retried."); }
      if (!configurationReceipt(snapshot) || snapshot.root !== selection.root || snapshot.configDir !== configDir || snapshot.configurationOwner === selection.configurationOwner) { throw new Error("The host did not acknowledge the new configuration selection."); }
      acknowledged = snapshot;
      await this.lifecycle.accept(snapshot);
    } catch (error) {
      if (error instanceof RetiredConfigurationChange) { throw error; }
      if (acknowledged) {
        const live = this.lifecycle.current();
        if (!current() && (live?.root !== acknowledged.root || live.configDir !== acknowledged.configDir || live.configurationOwner !== acknowledged.configurationOwner)) { throw new RetiredConfigurationChange("The selected vault changed while restoring configuration. Its newer selection was retained.", { cause: error }); }
        const message = "The config folder changed, but restoring its workspace failed. Reload the vault before editing.";
        this.lifecycle.lock(message);
        throw new Error(message, { cause: error });
      }
      if (!current()) { throw new RetiredConfigurationChange("The selected vault or provider changed during the restart. Its newer selection was retained; no transition was retried.", { cause: error }); }
      if (commitAttempted) {
        // A transport failure does not prove that the profile write failed.
        // Read the authoritative selection before letting old consumers resume.
        try {
          const snapshot = await this.lifecycle.reconcile();
          if (!current()) { throw new RetiredConfigurationChange("The selected vault changed while confirming the restart. Its newer selection was retained."); }
          if (!configurationReceipt(snapshot) || snapshot.root !== selection.root) { throw new Error("The authoritative configuration selection is unavailable."); }
          if (snapshot.configurationOwner === selection.configurationOwner && snapshot.configDir === selection.configDir) { await this.lifecycle.resume(); }
          else { await this.lifecycle.accept(snapshot); }
        } catch (recovery) {
          if (recovery instanceof RetiredConfigurationChange) { throw recovery; }
          if (!current()) { throw new RetiredConfigurationChange("The selected vault changed while confirming the restart. Its newer selection was retained.", { cause: recovery }); }
          const message = "The config-folder restart could not be confirmed. Reload the vault before editing; no restart was retried.";
          this.lifecycle.lock(message);
          throw new AggregateError([error, recovery], message);
        }
      } else {
        let cancellation: unknown;
        if (preparation) { try { await this.lifecycle.cancel(preparation); } catch (failure) { cancellation = failure; } }
        if (draining && current()) { await this.lifecycle.resume(); }
        if (cancellation) { throw new AggregateError([error, cancellation], "The restart was stopped, but its unused preparation could not be cancelled. No switch was retried."); }
      }
      throw error;
    }
  }
}
