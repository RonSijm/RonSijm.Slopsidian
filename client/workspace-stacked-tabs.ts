import type { WorkspaceLeaf, WorkspaceTabs } from "./workspace";

/** Sticky rails reserve their cumulative widths while each retained pane can scroll past them. */
export function stackedTabGeometry(viewport: number, rails: readonly number[]): { minimum: number; maximum: number; offsets: { left: number; right: number }[] } {
  if (!Number.isFinite(viewport) || viewport < 0 || rails.some(width => !Number.isFinite(width) || width < 0)) { throw new Error("Stacked tab dimensions must be finite nonnegative numbers."); }
  const total = rails.reduce((n, width) => n + width, 0), maximum = Math.max(300, viewport - total); let left = 0;
  return { minimum: maximum / Math.max(1, rails.length), maximum, offsets: rails.map(width => { const offset = { left, right: total - left - width }; left += width; return offset; }) };
}

type StyleField = { value: string; priority: string; written: string };
const presentations = new WeakMap<HTMLElement, StackedTabsPresentation>();

/** Only tab headers move; editor, iframe and view containers remain in their original live track. */
export class StackedTabsPresentation {
  private readonly styles = new Map<HTMLElement, Map<string, StyleField>>();
  private selected: WorkspaceLeaf | undefined;
  private geometry = "";
  private queued = false;
  constructor(private readonly group: WorkspaceTabs, private readonly track: HTMLElement) {
    track.addEventListener("scroll", () => this.updateVisibility());
  }
  private write(element: HTMLElement, property: string, value: string): void {
    const previous = presentations.get(element); if (previous && previous !== this) { previous.release(element); }
    presentations.set(element, this); let fields = this.styles.get(element); if (!fields) { this.styles.set(element, fields = new Map()); }
    let field = fields.get(property); if (!field) { fields.set(property, field = { value: element.style.getPropertyValue(property), priority: element.style.getPropertyPriority(property), written: "" }); }
    if (element.style.getPropertyValue(property) !== value) { element.style.setProperty(property, value); } field.written = element.style.getPropertyValue(property);
  }
  private release(element: HTMLElement): void {
    if (presentations.get(element) === this) {
      for (const [property, field] of this.styles.get(element) ?? []) if (element.style.getPropertyValue(property) === field.written) {
        if (field.value) { element.style.setProperty(property, field.value, field.priority); } else { element.style.removeProperty(property); }
      }
      presentations.delete(element);
    }
    this.styles.delete(element);
  }
  sync(): void {
    const { group } = this, live = new Set<HTMLElement>(group.children.flatMap(leaf => [leaf.tabHeaderEl, leaf.containerEl]));
    for (const element of this.styles.keys()) if (!group.isStacked || !live.has(element)) { this.release(element); }
    if (!group.isStacked) {
      for (const element of live) presentations.get(element)?.release(element);
      group.children.forEach(leaf => leaf.containerEl.classList.remove("is-stack-hidden")); this.selected = undefined; this.geometry = ""; return;
    }
    this.update();
    if (!this.queued) { this.queued = true; queueMicrotask(() => { this.queued = false; if (group.isStacked && group.containerEl.isConnected) { this.update(); this.revealSelection(); } }); }
  }
  update(): void {
    const { group, track } = this; if (!group.isStacked || !track.isConnected) { return; }
    const widths = group.children.map(leaf => leaf.tabHeaderEl.getBoundingClientRect().width), geometry = stackedTabGeometry(track.clientWidth, widths);
    for (const [index, leaf] of group.children.entries()) {
      const offset = geometry.offsets[index]; this.write(leaf.tabHeaderEl, "left", offset.left + "px"); this.write(leaf.tabHeaderEl, "right", offset.right + "px");
      this.write(leaf.containerEl, "left", offset.left + widths[index] + "px"); this.write(leaf.containerEl, "min-width", geometry.minimum + "px"); this.write(leaf.containerEl, "max-width", geometry.maximum + "px");
    }
    const key = JSON.stringify([track.clientWidth, ...group.children.map((leaf, index) => [leaf.id, widths[index], leaf.containerEl.offsetWidth])]);
    if (key !== this.geometry) { this.geometry = key; this.revealSelection(true); }
    this.updateVisibility();
  }
  private updateVisibility(): void {
    const { group, track } = this; if (!group.isStacked || !track.isConnected) { return; }
    let position = 0, changed = false;
    for (const [index, leaf] of group.children.entries()) {
      const start = position + leaf.tabHeaderEl.offsetWidth, end = start + leaf.containerEl.offsetWidth; position = end;
      const hidden = index !== group.currentTab && (end <= track.scrollLeft || start >= track.scrollLeft + track.clientWidth);
      if (leaf.containerEl.classList.contains("is-stack-hidden") !== hidden) { leaf.containerEl.classList.toggle("is-stack-hidden", hidden); leaf.onResize(); changed = true; }
    }
    if (changed) { group.workspace.trigger("stacked-tab-visibility-change"); }
  }
  private revealSelection(force = false): void {
    const { group, track } = this, leaf = group.children[group.currentTab]; if (!leaf || !track.clientWidth || !leaf.containerEl.offsetWidth || !force && this.selected === leaf) { return; } this.selected = leaf;
    let start = 0, leftRails = 0, rightRails = 0;
    for (const [index, child] of group.children.entries()) { const width = child.tabHeaderEl.offsetWidth; if (index <= group.currentTab) { leftRails += width; } else { rightRails += width; } if (index < group.currentTab) { start += width + child.containerEl.offsetWidth; } }
    start += leaf.tabHeaderEl.offsetWidth; const left = start - leftRails, right = start + leaf.containerEl.offsetWidth + rightRails - track.clientWidth;
    if (track.scrollLeft < right) { track.scrollLeft = right; } else if (track.scrollLeft > left) { track.scrollLeft = left; }
    this.updateVisibility();
  }
}
