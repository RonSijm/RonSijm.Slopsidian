import type { BaseDocument, BaseFile } from "./bases-model";
import type { BaseViewPlan } from "./bases-view-management";

export interface BaseInlineSnapshot {
  readonly source: string;
  readonly selected: string;
  readonly model: BaseDocument;
  readonly version: string;
  readonly hasBom: boolean;
  readonly suggestions: readonly string[];
  readonly files: readonly BaseFile[];
  readonly context: BaseFile;
}

export type BaseInlinePlanBuilder = (snapshot: BaseInlineSnapshot) => BaseViewPlan;
export interface BaseInlineUpdate {
  readonly type: "pending" | "saved" | "settled" | "error" | "closed";
  readonly snapshot?: BaseInlineSnapshot;
  readonly message?: string;
}

/** A panel reads acknowledged state and submits one intent against that state. */
export interface BaseInlineContext {
  readonly document: Document;
  readonly pending: boolean;
  readonly readOnly: boolean;
  describeProperty(property: string): { type: string; icon: string };
  current(): boolean;
  snapshot(): BaseInlineSnapshot;
  mutate(plan: BaseInlinePlanBuilder): Promise<BaseInlineSnapshot>;
  subscribe(listener: (update: BaseInlineUpdate) => void): () => void;
}

export type BaseInlineCloseReason = "escape" | "outside" | "switch" | "dispose";
export interface BaseInlinePage {
  readonly title: string;
  render(host: BaseInlinePageHost): void;
  beforeClose?(reason: BaseInlineCloseReason): void;
}

/** The native-style popover owns layout, its page stack and listener cleanup. */
export interface BaseInlinePageHost {
  readonly document: Document;
  readonly contentEl: HTMLElement;
  readonly signal: AbortSignal;
  readonly context: BaseInlineContext;
  push(page: BaseInlinePage): void;
  replace(page: BaseInlinePage): void;
  back(): void;
  close(reason?: BaseInlineCloseReason): void;
  layout(): void;
  status(message: string, error?: boolean): void;
  mutate(plan: BaseInlinePlanBuilder, saved?: (snapshot: BaseInlineSnapshot) => void): void;
  watch(listener: (update: BaseInlineUpdate) => void): void;
  ownOverlay(element: HTMLElement, close: () => void): void;
}
