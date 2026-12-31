import type { ExplorerOpenSelection } from "./file-explorer-model";
import type { TAbstractFile, TFolder } from "./vault";
import type { WorkspaceLeaf } from "./workspace";

export const EXPLORER_FILE_DRAG = "application/x-slopsidian-selected-files";
export type ExplorerFileDropAction = "move" | "copy";

/** An app-local gesture, never a serialized file list or an OS transfer. */
export interface ExplorerNoteDrag {
  readonly source: object;
  readonly leaf?: WorkspaceLeaf;
  readonly root: string;
  readonly token: string;
  readonly plan: ExplorerOpenSelection<TAbstractFile>;
  readonly mime?: string;
  readonly current: () => boolean;
  /** Source selection/owner after another core consumer accepts a metadata-only copy. */
  readonly leaseCurrent?: () => boolean;
  readonly review: (folder: TFolder, destinationCurrent: () => boolean) => void;
  /** Seal the exact accepted destination before dragend retires the native gesture. */
  readonly acceptDrop?: (folder: TFolder, destinationCurrent: () => boolean, action?: ExplorerFileDropAction) => boolean;
  readonly cleanups: Set<() => void>;
}

const active = new WeakMap<object, ExplorerNoteDrag>();

export function retireExplorerNoteDrag(app: object, drag = active.get(app)): void {
  if (!drag) { return; }
  if (active.get(app) === drag) { active.delete(app); }
  const cleanups = [...drag.cleanups]; drag.cleanups.clear();
  for (const cleanup of cleanups) { cleanup(); }
}

export function publishExplorerNoteDrag(app: object, drag: ExplorerNoteDrag): void {
  retireExplorerNoteDrag(app); active.set(app, drag);
}

export function currentExplorerNoteDrag(app: object): ExplorerNoteDrag | null {
  const drag = active.get(app);
  if (!drag) { return null; }
  if (!drag.current()) { retireExplorerNoteDrag(app, drag); return null; }
  return drag;
}
