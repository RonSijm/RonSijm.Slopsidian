import { icon } from "./icons";
import type { BaseInlineCloseReason, BaseInlineContext, BaseInlinePage, BaseInlinePageHost } from "./bases-inline-types";

interface Options {
  anchor: HTMLButtonElement;
  context: BaseInlineContext;
  current(): boolean;
  closed(reason: BaseInlineCloseReason): void;
  report(error: unknown): void;
}
interface Page {
  page: BaseInlinePage;
  node: HTMLElement;
  abort: AbortController;
  focus: HTMLElement | null;
}

/** An anchored, nonmodal stack. Repeated saves never replace a page's inputs. */
export class BaseInlinePopover {
  readonly element: HTMLElement;
  private readonly document: Document;
  private readonly window: Window;
  private readonly abort = new AbortController();
  private readonly body: HTMLElement;
  private readonly heading: HTMLElement;
  private readonly title: HTMLElement;
  private readonly backButton: HTMLButtonElement;
  private readonly statusEl: HTMLElement;
  private readonly pages: Page[] = [];
  private readonly overlays = new Set<HTMLElement>();
  private observer: MutationObserver | null = null;
  private resize: ResizeObserver | null = null;
  private frame: number | null = null;
  private stopped = false;

  constructor(private readonly options: Options, page: BaseInlinePage) {
    const doc = this.document = options.anchor.ownerDocument;
    this.window = doc.defaultView!;
    if (!this.window || options.context.document !== doc || !options.current() || !options.context.current()) throw Error("Reopen this base's current controls.");
    this.element = doc.createElement("div"); this.element.className = "menu bases-toolbar-menu-container bases-inline-popover";
    this.element.dataset.basesInlinePopover = ""; this.element.setAttribute("role", "dialog"); this.element.tabIndex = -1;
    this.heading = doc.createElement("div"); this.heading.className = "bases-inline-page-heading";
    this.backButton = doc.createElement("button"); this.backButton.type = "button"; this.backButton.className = "clickable-icon";
    this.backButton.title = "Back"; this.backButton.setAttribute("aria-label", "Back"); this.backButton.dataset.basesInlineBack = ""; this.backButton.append(icon("lucide-chevron-left"));
    this.title = doc.createElement("span");
    const close = doc.createElement("button"); close.type = "button"; close.className = "clickable-icon";
    close.title = "Close"; close.setAttribute("aria-label", "Close"); close.dataset.basesInlineClose = ""; close.append(icon("lucide-x"));
    close.addEventListener("click", () => this.close("outside", true), { signal: this.abort.signal });
    this.heading.append(this.backButton, this.title, close);
    this.body = doc.createElement("div"); this.body.className = "bases-toolbar-menu bases-inline-pages";
    this.statusEl = doc.createElement("div"); this.statusEl.className = "bases-inline-status"; this.statusEl.setAttribute("role", "status"); this.statusEl.setAttribute("aria-live", "polite"); this.statusEl.hidden = true;
    this.element.append(this.heading, this.body, this.statusEl);
    this.backButton.addEventListener("click", () => this.back(), { signal: this.abort.signal });
    this.element.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation(); this.close("escape");
    }, { signal: this.abort.signal });
    const outside = (event: Event): void => {
      const target = event.target as Node | null;
      if (target && !this.element.contains(target) && !options.anchor.contains(target)
        && ![...this.overlays].some(element => element.isConnected && element.ownerDocument === doc && element.contains(target))) this.close("outside");
    };
    doc.addEventListener("pointerdown", outside, { capture: true, signal: this.abort.signal });
    doc.addEventListener("focusin", outside, { capture: true, signal: this.abort.signal });
    this.window.addEventListener("blur", () => this.close("outside"), { signal: this.abort.signal });
    this.window.addEventListener("resize", () => this.layout(), { signal: this.abort.signal });
    doc.addEventListener("scroll", () => this.layout(), { capture: true, passive: true, signal: this.abort.signal });
    doc.body.append(this.element);
    options.anchor.setAttribute("aria-expanded", "true"); options.anchor.classList.add("has-active-menu");
    const unsubscribe = options.context.subscribe(update => {
      if (update.type === "error") this.status(update.message ?? "This change could not be saved.", true);
      else if (update.type === "pending") this.status("Saving…");
      else if (update.type === "saved") this.status("");
    });
    this.abort.signal.addEventListener("abort", unsubscribe, { once: true });
    const Observer = doc.defaultView?.MutationObserver;
    if (Observer) {
      this.observer = new Observer(() => {
        if (!this.live()) this.close("dispose");
        else { options.context.current(); this.layout(); }
      });
      this.observer.observe(doc.body, { childList: true, subtree: true });
    }
    const Resize = doc.defaultView?.ResizeObserver;
    if (Resize) { this.resize = new Resize(() => this.layout()); this.resize.observe(this.element); }
    this.push(page);
  }

  push(page: BaseInlinePage): void {
    if (!this.live() || !this.options.context.current()) return;
    const current = this.pages.at(-1);
    if (current) {
      if (!current.node.hidden) { const focused = this.document.activeElement as HTMLElement | null; current.focus = focused && current.node.contains(focused) ? focused : null; }
      current.node.hidden = true;
    }
    const node = this.document.createElement("div"); node.className = "bases-inline-page";
    const entry: Page = { page, node, abort: new AbortController(), focus: null }; this.pages.push(entry); this.body.append(node);
    const host: BaseInlinePageHost = {
      document: this.document, contentEl: node, signal: entry.abort.signal, context: this.options.context,
      push: next => { if (!entry.abort.signal.aborted && this.pages.at(-1) === entry) this.push(next); },
      replace: next => { if (!entry.abort.signal.aborted && this.pages.at(-1) === entry) this.replace(next); },
      back: () => { if (this.pages.at(-1) === entry) this.back(); },
      close: reason => this.close(reason, true), layout: () => this.layout(), status: (message, error) => this.status(message, error),
      mutate: (plan, saved) => {
        if (entry.abort.signal.aborted || !this.options.context.current()) { this.status("This base changed. Reopen its controls.", true); return; }
        void this.options.context.mutate(plan).then(snapshot => { if (!entry.abort.signal.aborted) saved?.(snapshot); }).catch(error => {
          if (!this.stopped) this.status(error instanceof Error ? error.message : String(error), true);
        });
      },
      watch: listener => {
        const remove = this.options.context.subscribe(update => { if (!entry.abort.signal.aborted) listener(update); });
        entry.abort.signal.addEventListener("abort", remove, { once: true });
      },
      ownOverlay: (element, close) => {
        if (entry.abort.signal.aborted || element.ownerDocument !== this.document) throw Error("This popup belongs to another page.");
        this.overlays.add(element);
        entry.abort.signal.addEventListener("abort", () => { this.overlays.delete(element); close(); }, { once: true });
      },
    };
    try { page.render(host); this.updateHeading(); this.position(); this.focus(node); }
    catch (error) { this.options.report(error); this.close("dispose"); throw error; }
  }

  back(): void {
    if (!this.live() || this.pages.length < 2) return;
    const removed = this.pages.at(-1)!; this.beforeClose(removed, "switch"); this.pages.pop(); removed.abort.abort(); removed.node.remove();
    const current = this.pages.at(-1)!; current.node.hidden = false; this.updateHeading(); this.position();
    if (current.focus?.isConnected && current.node.contains(current.focus)) current.focus.focus({ preventScroll: true }); else this.focus(current.node);
  }

  replace(page: BaseInlinePage): void {
    if (!this.live() || !this.options.context.current()) return;
    const removed = this.pages.at(-1);
    if (removed) { this.beforeClose(removed, "switch"); this.pages.pop(); removed.abort.abort(); removed.node.remove(); }
    this.push(page);
  }

  close(reason: BaseInlineCloseReason = "outside", restoreRequested = false): void {
    if (this.stopped) return;
    const focused = this.document.activeElement, restore = reason !== "dispose" && (reason === "escape" || restoreRequested) && this.live() && this.element.contains(focused);
    for (const page of [...this.pages].reverse()) this.beforeClose(page, reason);
    this.stopped = true; this.abort.abort(); this.observer?.disconnect(); this.resize?.disconnect();
    if (this.frame !== null) this.window.cancelAnimationFrame(this.frame);
    for (const page of this.pages) page.abort.abort(); this.pages.length = 0;
    this.element.remove(); this.options.anchor.setAttribute("aria-expanded", "false"); this.options.anchor.classList.remove("has-active-menu");
    this.options.closed(reason);
    if (restore && this.options.anchor.isConnected && this.options.current()) this.options.anchor.focus({ preventScroll: true });
  }

  layout(): void {
    if (this.stopped || this.frame !== null) return;
    this.frame = this.window.requestAnimationFrame(() => { this.frame = null; if (!this.live()) this.close("dispose"); else this.position(); });
  }

  private status(message: string, error = false): void {
    this.statusEl.textContent = message; this.statusEl.hidden = !message; this.statusEl.classList.toggle("mod-error", error); this.layout();
  }
  private live(): boolean { return !this.stopped && this.element.isConnected && this.options.anchor.isConnected && this.options.anchor.ownerDocument === this.document && this.options.current(); }
  private updateHeading(): void { const page = this.pages.at(-1)!; this.heading.hidden = this.pages.length < 2; this.title.textContent = page.page.title; this.element.setAttribute("aria-label", page.page.title); }
  private position(): void {
    const width = this.window.innerWidth, height = this.window.innerHeight, bounds = this.options.anchor.getBoundingClientRect();
    Object.assign(this.element.style, { position: "fixed", maxWidth: Math.max(32, width - 16) + "px", maxHeight: Math.max(32, height - 16) + "px" });
    const size = this.element.getBoundingClientRect(), below = height - bounds.bottom - 4, above = bounds.top - 4;
    const top = size.height > below && above > below ? bounds.top - size.height - 4 : bounds.bottom + 4;
    this.element.style.left = Math.max(8, Math.min(bounds.left, width - size.width - 8)) + "px";
    this.element.style.top = Math.max(8, Math.min(top, height - size.height - 8)) + "px";
  }
  private focus(node: HTMLElement): void {
    if (node.contains(this.document.activeElement)) return;
    const target = [...node.querySelectorAll<HTMLElement>("input, button, select, textarea, [tabindex]")].find(element => !element.hidden && !(element as HTMLButtonElement).disabled && element.checkVisibility());
    (target ?? this.element).focus({ preventScroll: true });
  }
  private beforeClose(page: Page, reason: BaseInlineCloseReason): void { try { page.page.beforeClose?.(reason); } catch (error) { this.options.report(error); } }
}
