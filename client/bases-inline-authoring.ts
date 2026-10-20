import type { BaseInlineContext, BaseInlinePlanBuilder, BaseInlineSnapshot, BaseInlineUpdate } from "./bases-inline-types";
import type { BaseViewPlan } from "./bases-view-management";

export interface BaseInlineOwnedSnapshot {
  readonly data: BaseInlineSnapshot;
  readonly token: unknown;
}

export interface BaseInlineAuthority {
  readonly document: Document;
  readonly readOnly?: boolean;
  describeProperty(property: string): { type: string; icon: string };
  capture(): BaseInlineOwnedSnapshot;
  current(expected: BaseInlineOwnedSnapshot, staged: BaseViewPlan | null): boolean;
  verify(expected: BaseInlineOwnedSnapshot): Promise<void>;
  save(expected: BaseInlineOwnedSnapshot, plan: BaseViewPlan): Promise<BaseInlineOwnedSnapshot>;
  report(error: unknown): void;
}

const changed = (): Error => new Error("This base changed. Reopen its controls before making another change.");

/** Serial user intents may advance only through their own confirmed saves. */
export class BaseInlineAuthoring implements BaseInlineContext {
  readonly document: Document;
  readonly readOnly: boolean;
  private acknowledged: BaseInlineOwnedSnapshot;
  private staged: BaseViewPlan | null = null;
  private tail: Promise<void> = Promise.resolve();
  private outstanding = 0;
  private accepting = true;
  private terminal: Error | null = null;
  private disposed = false;
  private closedNotified = false;
  private readonly listeners = new Set<(update: BaseInlineUpdate) => void>();

  constructor(private readonly authority: BaseInlineAuthority) {
    this.document = authority.document;
    this.readOnly = Boolean(authority.readOnly);
    this.acknowledged = authority.capture();
    this.checkSnapshot(this.acknowledged.data);
    if (!this.owned()) throw changed();
  }

  get pending(): boolean { return this.outstanding > 0; }
  get error(): Error | null { return this.terminal; }
  get isClosed(): boolean { return !this.accepting; }

  describeProperty(property: string): { type: string; icon: string } { return this.authority.describeProperty(property); }

  current(): boolean {
    if (!this.accepting || this.terminal || this.disposed) return false;
    if (!this.owned()) { this.invalidate(changed()); return false; }
    return true;
  }

  snapshot(): BaseInlineSnapshot {
    if (this.terminal || this.disposed || !this.owned()) throw this.terminal ?? changed();
    return this.acknowledged.data;
  }

  subscribe(listener: (update: BaseInlineUpdate) => void): () => void {
    if (this.closedNotified) { listener({ type: "closed" }); return () => {}; }
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  mutate(build: BaseInlinePlanBuilder): Promise<BaseInlineSnapshot> {
    if (!this.current()) return Promise.reject(this.terminal ?? changed());
    if (this.readOnly) return Promise.reject(Error("This vault is read-only. Save a local copy to edit this base."));
    this.outstanding++;
    this.emit({ type: "pending", snapshot: this.acknowledged.data });
    const operation = this.tail.then(async () => {
      this.requireOwned();
      const baseline = this.acknowledged;
      let plan: BaseViewPlan;
      try { plan = build(baseline.data); this.checkPlan(baseline.data, plan); }
      catch (error) {
        // An invalid local draft has not touched source or consumed the owner.
        this.emit({ type: "error", message: this.message(error), snapshot: baseline.data });
        throw error;
      }
      if (plan.source === baseline.data.source && plan.selected === baseline.data.selected) return baseline.data;
      try {
        await this.authority.verify(baseline);
        this.requireOwned();
        this.staged = plan;
        const successor = await this.authority.save(baseline, plan);
        this.checkSnapshot(successor.data);
        if (successor.data.source !== plan.source || successor.data.selected !== plan.selected
          || successor.data.hasBom !== baseline.data.hasBom || successor.data.version === baseline.data.version
          || !this.authority.current(successor, null) || this.disposed) throw changed();
        this.acknowledged = successor;
        this.staged = null;
        this.emit({ type: "saved", snapshot: successor.data });
        return successor.data;
      } catch (error) {
        // Never rebase from a later arbitrary read or roll a failed save back.
        this.invalidate(error instanceof Error ? error : new Error(this.message(error)));
        throw error;
      }
    });
    const settled = operation.finally(() => {
      this.outstanding--;
      this.emit({ type: "settled", snapshot: this.acknowledged.data });
      if (!this.pending && !this.accepting) this.notifyClosed();
    });
    this.tail = settled.then(() => {}, () => {});
    return settled;
  }

  /** Closing a page does not revoke valid changes already submitted by the user. */
  close(): Promise<void> {
    this.accepting = false;
    if (!this.pending) this.notifyClosed();
    return this.tail;
  }

  /** File/root/provider retirement cancels every intent not yet written. */
  dispose(): void {
    this.disposed = true;
    this.accepting = false;
    this.notifyClosed();
  }

  settled(): Promise<void> { return this.tail; }

  private owned(): boolean {
    try { return !this.disposed && this.authority.current(this.acknowledged, this.staged); }
    catch { return false; }
  }
  private requireOwned(): void {
    if (this.terminal || !this.owned()) {
      const error = this.terminal ?? changed(); this.invalidate(error); throw error;
    }
  }
  private invalidate(error: Error): void {
    if (this.terminal) return;
    this.terminal = error; this.accepting = false;
    this.emit({ type: "error", message: error.message, snapshot: this.acknowledged.data });
  }
  private checkSnapshot(snapshot: BaseInlineSnapshot): void {
    if (!snapshot || typeof snapshot.source !== "string" || !snapshot.selected || typeof snapshot.version !== "string" || !snapshot.version
      || typeof snapshot.hasBom !== "boolean" || snapshot.model.source !== snapshot.source || snapshot.model.view(snapshot.selected).name !== snapshot.selected) throw changed();
  }
  private checkPlan(snapshot: BaseInlineSnapshot, plan: BaseViewPlan): void {
    const edit = plan?.edit;
    if (!plan || typeof plan.source !== "string" || !plan.selected || !Array.isArray(plan.names) || !plan.names.includes(plan.selected)
      || !edit || !Number.isSafeInteger(edit.from) || !Number.isSafeInteger(edit.to) || edit.from < 0 || edit.to < edit.from || edit.to > snapshot.source.length
      || typeof edit.insert !== "string" || snapshot.source.slice(0, edit.from) + edit.insert + snapshot.source.slice(edit.to) !== plan.source
      || plan.source === snapshot.source && plan.selected !== snapshot.selected) throw new Error("This edit no longer matches the current base. Reopen its controls.");
  }
  private emit(update: BaseInlineUpdate): void {
    for (const listener of [...this.listeners]) {
      try { listener(update); } catch (error) { this.authority.report(error); }
    }
  }
  private notifyClosed(): void {
    if (this.closedNotified) return;
    this.closedNotified = true; this.emit({ type: "closed" }); this.listeners.clear();
  }
  private message(error: unknown): string { return error instanceof Error ? error.message : String(error); }
}
