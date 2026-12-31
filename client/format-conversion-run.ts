import type { VaultDocument } from "./contracts";
import type { DataWriteOptions } from "./write-options";

export interface SequentialConversionEdit {
  readonly path: string;
  readonly version: string;
  readonly before: string;
  readonly content: string;
  readonly timestamps?: DataWriteOptions;
}
export interface ConversionControl { cancelled: boolean; readonly current: () => boolean }
export interface ConversionProgress {
  readonly phase: "apply" | "undo";
  readonly total: number;
  readonly attempted: number;
  readonly confirmed: number;
  readonly remaining: number;
  readonly reason: "running" | "complete" | "cancelled" | "retired" | "error";
  readonly errors: readonly { path: string; afterAcknowledgement: boolean; message: string }[];
}
interface ConversionReceipt { readonly edit: SequentialConversionEdit; readonly document: VaultDocument; restored: boolean }
export type ConversionWriter = (edit: SequentialConversionEdit, acknowledged: (document: VaultDocument) => void) => Promise<VaultDocument>;

/** Sequential reviewed writes stop at Cancel, owner retirement, or the first error. */
export class FormatConversionRun {
  private readonly edits: readonly SequentialConversionEdit[];
  private readonly receipts: ConversionReceipt[] = [];
  private running = false;
  private applied = false;
  progress: ConversionProgress | null = null;

  constructor(edits: readonly SequentialConversionEdit[]) {
    const paths = new Set<string>();
    this.edits = edits.map(edit => {
      if (paths.has(edit.path.toLowerCase())) { throw new Error("A sequential conversion cannot write a note twice."); }
      paths.add(edit.path.toLowerCase());
      return Object.freeze({ ...edit, timestamps: edit.timestamps ? Object.freeze({ ...edit.timestamps }) : undefined });
    });
  }
  get undoCount(): number { return this.receipts.filter(receipt => !receipt.restored).length; }
  get confirmedPaths(): string[] { return this.receipts.map(receipt => receipt.edit.path); }

  apply(write: ConversionWriter, control: ConversionControl, changed?: (progress: ConversionProgress) => void): Promise<ConversionProgress> {
    if (this.applied) { return Promise.reject(new Error("This conversion run was already attempted. Preview again before applying a new run.")); }
    this.applied = true;
    return this.execute("apply", this.edits.map(edit => ({ edit, receipt: null })), write, control, changed);
  }

  undo(write: ConversionWriter, control: ConversionControl, changed?: (progress: ConversionProgress) => void): Promise<ConversionProgress> {
    const entries = this.receipts.filter(receipt => !receipt.restored).reverse().map(receipt => ({ receipt, edit: {
      path: receipt.edit.path, version: receipt.document.version, before: receipt.edit.content, content: receipt.edit.before, timestamps: receipt.edit.timestamps,
    } }));
    return this.execute("undo", entries, write, control, changed);
  }

  private async execute(phase: "apply" | "undo", entries: readonly { edit: SequentialConversionEdit; receipt: ConversionReceipt | null }[], write: ConversionWriter, control: ConversionControl, changed?: (progress: ConversionProgress) => void): Promise<ConversionProgress> {
    if (this.running) { throw new Error("Wait for the current conversion operation to finish."); }
    this.running = true;
    let attempted = 0, confirmed = 0, reason: ConversionProgress["reason"] = "running";
    const errors: { path: string; afterAcknowledgement: boolean; message: string }[] = [];
    const publish = (): ConversionProgress => {
      const progress = Object.freeze({ phase, total: entries.length, attempted, confirmed, remaining: entries.length - confirmed, reason, errors: errors.map(error => Object.freeze({ ...error })) });
      this.progress = progress; changed?.(progress); return progress;
    };
    try {
      publish();
      for (const { edit, receipt } of entries) {
        let acknowledgement: VaultDocument | null = null;
        const accept = (document: VaultDocument): void => {
          if (acknowledgement) { throw new Error("The note write was acknowledged twice."); }
          acknowledgement = structuredClone(document);
          if (document.file.path !== edit.path || document.content !== edit.content || !document.version) { throw new Error("The write acknowledgement did not match the reviewed note."); }
          if (phase === "apply") { this.receipts.push({ edit, document: acknowledgement, restored: false }); }
          else { receipt!.restored = true; }
          confirmed++; publish();
        };
        try {
          if (control.cancelled) { reason = "cancelled"; break; }
          if (!control.current()) { reason = "retired"; break; }
          attempted++;
          const document = await write(edit, accept);
          if (!acknowledgement) { accept(document); }
        } catch (error) {
          errors.push({ path: edit.path, afterAcknowledgement: acknowledgement !== null, message: error instanceof Error ? error.message : String(error) });
          reason = "error"; publish(); break;
        }
        publish();
      }
      if (reason === "running") { reason = control.cancelled ? "cancelled" : !control.current() ? "retired" : "complete"; }
      return publish();
    } finally { this.running = false; }
  }
}
