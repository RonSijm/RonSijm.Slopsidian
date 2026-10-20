export interface MetadataCollapseElements {
  readonly container: HTMLElement;
  readonly heading: HTMLElement;
  readonly icon: HTMLElement;
  readonly body: HTMLElement;
}

export const METADATA_COLLAPSE_DURATION = 100;
const properties = ["height", "paddingTop", "paddingBottom", "marginTop", "marginBottom"] as const;
interface StyleValue { readonly value: string; readonly priority: string }
interface MotionRun {
  animation: Animation | null;
  timer: number | null;
  observer: MutationObserver | null;
  unwatch: (() => void) | null;
  readonly overflow: StyleValue;
}
const owners = new WeakMap<HTMLElement, MetadataCollapseMotion>();

/** View-only motion for one original Properties body and one caller-owned file/view lifetime. */
export class MetadataCollapseMotion {
  private readonly document: Document;
  private readonly window: Window | null;
  private parent: HTMLElement | null = null;
  private connected = false;
  private disposed = false;
  private target: boolean | null = null;
  private writtenHidden: boolean | null = null;
  private run: MotionRun | null = null;

  constructor(private readonly elements: MetadataCollapseElements, private readonly currentOwner: () => boolean) {
    this.document = elements.container.ownerDocument;
    this.window = this.document.defaultView;
    owners.get(elements.body)?.dispose();
    owners.set(elements.body, this);
  }

  get isDisposed(): boolean { return this.disposed; }
  get isAnimating(): boolean { return this.run !== null; }
  get collapsed(): boolean | null { return this.target; }

  private current(): boolean {
    const { container, heading, icon, body } = this.elements;
    try {
      if (owners.get(body) !== this || !this.currentOwner() || container.ownerDocument !== this.document || this.document.defaultView !== this.window
        || heading.ownerDocument !== this.document || icon.ownerDocument !== this.document || body.ownerDocument !== this.document
        || heading.parentElement !== container || body.parentElement !== container || icon.parentElement !== heading
        || !container.classList.contains("metadata-container") || !heading.classList.contains("metadata-properties-heading")
        || !icon.classList.contains("collapse-indicator") || !body.classList.contains("metadata-content")) { return false; }
      if (this.connected && (!container.isConnected || container.parentElement !== this.parent)) { return false; }
      if (!this.connected && container.isConnected) { this.connected = true; this.parent = container.parentElement; }
      return true;
    } catch { return false; }
  }

  private semanticsCurrent(): boolean {
    const { container, heading, icon } = this.elements;
    return this.target !== null && [container, heading, icon].every(element => element.classList.contains("is-collapsed") === this.target)
      && heading.getAttribute("aria-expanded") === String(!this.target);
  }

  private visibilityCurrent(): boolean { return this.writtenHidden !== null && this.elements.body.hidden === this.writtenHidden; }

  private hidden(value: boolean): void { this.elements.body.hidden = value; this.writtenHidden = value; }

  private semantics(collapsed: boolean): void {
    for (const element of [this.elements.container, this.elements.heading, this.elements.icon]) { element.classList.toggle("is-collapsed", collapsed); }
    this.elements.heading.setAttribute("aria-expanded", String(!collapsed));
  }

  private stop(settle: boolean): void {
    const run = this.run; this.run = null;
    if (run) {
      if (run.timer !== null) { this.window?.clearTimeout(run.timer); }
      run.unwatch?.(); run.observer?.disconnect();
      try { run.animation?.cancel(); } catch { /* Release the remaining owned styles even if an adapter rejects cancellation. */ }
      const style = this.elements.body.style;
      if (style.getPropertyValue("overflow-y") === "clip" && style.getPropertyPriority("overflow-y") === "") {
        if (run.overflow.value) { style.setProperty("overflow-y", run.overflow.value, run.overflow.priority); }
        else { style.removeProperty("overflow-y"); }
      }
    }
    if (settle && this.target !== null && this.current() && this.semanticsCurrent() && this.visibilityCurrent()) { this.hidden(this.target); }
  }

  /** First mount and programmatic changes are immediate; a same-target render preserves an active transition. */
  synchronize(collapsed: boolean): boolean {
    if (this.disposed) { return false; }
    if (!this.current()) { this.dispose(); return false; }
    if (this.target === collapsed && this.semanticsCurrent() && this.visibilityCurrent()
      && (this.run !== null || this.elements.body.hidden === collapsed)) { return true; }
    this.stop(false);
    if (!this.current()) { this.dispose(); return false; }
    this.target = collapsed; this.semantics(collapsed); this.hidden(collapsed); return true;
  }

  /** The caller persists explicit fold intent; this helper never touches preferences, focus or source. */
  animate(collapsed: boolean): boolean {
    if (this.disposed) { return false; }
    if (!this.current()) { this.dispose(); return false; }
    if (this.target === null || this.target === collapsed) { return this.synchronize(collapsed); }
    this.stop(true);
    if (!this.current()) { this.dispose(); return false; }
    this.target = collapsed; this.semantics(collapsed); this.hidden(false);
    const { body } = this.elements, view = this.window;
    let style: CSSStyleDeclaration | null = null, media: MediaQueryList | null = null;
    try { style = view?.getComputedStyle(body) ?? null; media = view?.matchMedia?.("(prefers-reduced-motion: reduce)") ?? null; } catch { /* Immediate final visibility is the fallback. */ }
    const height = style?.height?.endsWith("px") ? Number.parseFloat(style.height) : NaN;
    const rect = body.getBoundingClientRect(), scale = body.offsetHeight > 0 && rect.height > 0 ? rect.height / body.offsetHeight : 1;
    const viewport = Math.max(0, (view?.innerHeight || this.document.documentElement?.clientHeight || 0) - rect.top) / scale;
    if (!this.current()) { this.dispose(); return false; }
    if (!view || !body.isConnected || !body.animate || media?.matches || !Number.isFinite(height) || height < 0 || !Number.isFinite(viewport)
      || collapsed && height > viewport && rect.top < 0) { this.hidden(collapsed); return true; }
    const measured = Math.min(height, viewport), from: Record<string, string> = { minHeight: collapsed ? measured + "px" : "0px" };
    const to: Record<string, string> = { minHeight: collapsed ? "0px" : measured + "px" };
    for (const property of properties) {
      const value = property === "height" ? measured : style![property]?.endsWith("px") ? Number.parseFloat(style![property]) : NaN;
      if (Number.isFinite(value) && value !== 0) { from[property] = collapsed ? value + "px" : "0px"; to[property] = collapsed ? "0px" : value + "px"; }
    }
    const run: MotionRun = { animation: null, timer: null, observer: null, unwatch: null,
      overflow: { value: body.style.getPropertyValue("overflow-y"), priority: body.style.getPropertyPriority("overflow-y") } };
    const finish = (): void => {
      if (this.disposed || this.run !== run) { return; }
      if (!this.current()) { this.dispose(); return; }
      const owned = this.semanticsCurrent() && this.visibilityCurrent();
      this.stop(false); if (owned && this.current() && this.semanticsCurrent() && this.visibilityCurrent()) { this.hidden(collapsed); }
    };
    this.run = run;
    try {
      body.style.setProperty("overflow-y", "clip");
      run.animation = body.animate([from, to], { duration: METADATA_COLLAPSE_DURATION,
        easing: collapsed ? "cubic-bezier(.02, .01, .47, 1)" : "cubic-bezier(.3, .2, .5, 1)", fill: "forwards" });
      void run.animation.finished.then(finish, finish);
      const reduce = (): void => { if (media?.matches) { finish(); } };
      media?.addEventListener?.("change", reduce); run.unwatch = () => media?.removeEventListener?.("change", reduce);
      run.timer = view.setTimeout(finish, METADATA_COLLAPSE_DURATION + 50);
      const Observer = this.document.defaultView?.MutationObserver;
      if (Observer && this.document.documentElement) {
        run.observer = new Observer(() => { if (this.run === run && !this.current()) { this.dispose(); } });
        run.observer.observe(this.document.documentElement, { childList: true, subtree: true });
      }
    } catch { this.stop(false); if (this.current() && this.semanticsCurrent() && this.visibilityCurrent()) { this.hidden(collapsed); } }
    return true;
  }

  /** Settle only the still-current owner; stale completions cannot reconcile a new file or replacement body. */
  dispose(): void {
    if (this.disposed) { return; }
    this.stop(true); this.disposed = true;
    if (owners.get(this.elements.body) === this) { owners.delete(this.elements.body); }
  }
}
