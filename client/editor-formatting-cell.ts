import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { MarkdownFormat } from "./editor-formatting";
import type { Menu } from "./menu";

/** An exact active projection, captured when a command/menu is offered. */
export interface MarkdownCellFormatting {
  readonly state: EditorState;
  readonly field: HTMLElement;
  current(): boolean;
  retainMenu(menu: Pick<Menu, "dom" | "onHide">): void;
  format(action: MarkdownFormat): boolean;
  retire(): void;
}
type Capture = (field?: HTMLElement) => MarkdownCellFormatting | null;
const cells = new WeakMap<EditorView, Capture>();
export interface MarkdownCellRegistration { current(): boolean; dispose(): void }

/** Only the real table controller registers its installed active cell editor. */
export function registerMarkdownCellFormatting(parent: EditorView, capture: Capture): MarkdownCellRegistration {
  cells.set(parent, capture);
  return { current: () => cells.get(parent) === capture, dispose() { if (cells.get(parent) === capture) { cells.delete(parent); } } };
}
export function hasMarkdownCellFormatting(parent: EditorView): boolean { return cells.has(parent); }
export function captureMarkdownCellFormatting(parent: EditorView, field?: HTMLElement): MarkdownCellFormatting | null {
  return cells.get(parent)?.(field) ?? null;
}
