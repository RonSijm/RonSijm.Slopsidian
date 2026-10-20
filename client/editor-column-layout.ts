import type { EditorView } from "@codemirror/view";
import type { MarkdownView } from "./workspace";

const beforeProperty = "--slopsidian-gutter-before-width", afterProperty = "--slopsidian-gutter-after-width";
const owners = new WeakMap<HTMLElement, EditorColumnLayout>();
interface Measurement { target: HTMLElement; document: Document; state: EditorView["state"]; before: number; after: number }

/** Shares measured gutter space with the note column without moving CodeMirror's DOM. */
export class EditorColumnLayout {
  private retired = false;
  private target: HTMLElement | null = null;
  private previous = new Map<string, { value: string; priority: string }>();
  private written = new Map<string, string>();

  constructor(private readonly owner: MarkdownView | undefined, private readonly currentView: () => EditorView) {}

  private current(view: EditorView, target: HTMLElement): boolean {
    const owner = this.owner;
    return !this.retired && view === this.currentView() && !!owner && owner.editor?.cm === view && owner.leaf.view === owner
      && owner.isLoaded && owner.contentEl === target && owner.sourceEl.parentElement === target && view.dom.parentElement === owner.sourceEl
      && view.dom.isConnected && owner.sourceEl.checkVisibility();
  }

  measure(view: EditorView): void {
    if (this.retired || !this.owner) { return; }
    view.requestMeasure<Measurement | null>({ key: this,
      read: () => {
        const target = this.owner!.contentEl;
        if (!this.current(view, target)) { return null; }
        const scale = view.scaleX;
        if (!(scale > 0) || !Number.isFinite(scale)) { return null; }
        const width = (selector: string): number => (view.scrollDOM.querySelector<HTMLElement>(selector)?.getBoundingClientRect().width ?? 0) / scale;
        const before = width(":scope > .cm-gutters-before"), after = width(":scope > .cm-gutters-after");
        return Number.isFinite(before) && Number.isFinite(after) && before >= 0 && after >= 0
          ? { target, document: target.ownerDocument, state: view.state, before, after } : null;
      },
      write: value => {
        if (!value || !this.current(view, value.target) || view.state !== value.state || value.target.ownerDocument !== value.document) { return; }
        if (this.target !== value.target || owners.get(value.target) !== this) {
          this.release(); this.target = value.target;
          const previousOwner = owners.get(value.target);
          for (const name of [beforeProperty, afterProperty]) {
            const inherited = previousOwner?.written.get(name) === value.target.style.getPropertyValue(name) ? previousOwner.previous.get(name) : undefined;
            this.previous.set(name, inherited ?? { value: value.target.style.getPropertyValue(name), priority: value.target.style.getPropertyPriority(name) });
          }
          owners.set(value.target, this);
        }
        let changed = false;
        for (const [name, size] of [[beforeProperty, value.before], [afterProperty, value.after]] as const) {
          const css = size + "px"; this.written.set(name, css);
          if (value.target.style.getPropertyValue(name) !== css) { value.target.style.setProperty(name, css); changed = true; }
        }
        if (changed) { view.requestMeasure(); }
      },
    });
  }

  private release(): void {
    if (this.target && owners.get(this.target) === this) {
      for (const [name, previous] of this.previous) {
        if (this.target.style.getPropertyValue(name) !== this.written.get(name)) { continue; }
        if (previous.value) { this.target.style.setProperty(name, previous.value, previous.priority); }
        else { this.target.style.removeProperty(name); }
      }
      owners.delete(this.target);
    }
    this.target = null; this.previous.clear(); this.written.clear();
  }

  destroy(): void { this.retired = true; this.release(); }
}
