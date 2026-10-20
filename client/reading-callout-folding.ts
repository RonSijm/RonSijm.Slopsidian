/** Original-main Reading callout folds never change note text or rendered owners. */
export const MAX_READING_CALLOUT_SOURCE = 1_048_576;
export const MAX_READING_CALLOUT_NODES = 8_192;
export const MAX_READING_CALLOUTS = 512;
export const MAX_READING_CALLOUT_DEPTH = 32;

export interface CalloutHeader { type: string; metadata: string | undefined; fold: string; length: number }

/** The first quote line owns the marker; metadata keeps its exact authored text. */
export function parseCalloutHeader(source: string): CalloutHeader | null {
  const first = source.split(/\r\n|\n|\r/, 1)[0] ?? "";
  const match = /^\[!([^\]]+)\]([+\-]?)(?:\s|$)/.exec(first);
  if (!match) { return null; }
  const pipe = match[1].indexOf("|");
  const name = pipe < 0 ? match[1] : match[1].slice(0, pipe);
  return { type: name.trim().toLowerCase().replace(/\s+/g, "-"), metadata: pipe < 0 ? undefined : match[1].slice(pipe + 1), fold: match[2], length: match[0].length };
}

interface CalloutAncestor { element: HTMLElement; parent: HTMLElement; line: string | undefined }
export interface ReadingCalloutFold {
  element: HTMLElement; title: HTMLElement; body: HTMLElement; fold: HTMLElement; chrome: Element[];
  line: number; type: string; metadata: string | undefined; marker: string; defaultExpanded: boolean;
  ancestors: CalloutAncestor[];
}
export interface ReadingCalloutInventory { entries: ReadingCalloutFold[]; message: string | null }
export interface ReadingCalloutOptions {
  initialCollapsed?: unknown;
  onUserChange?: (lines: readonly number[]) => void;
  /** Local renderer controls never acquire main Reading command/search/task authority. */
  local?: boolean;
}

export interface ReadingCalloutTaskIntent {
  readonly previous: string;
  readonly source: string;
  readonly confirmed: boolean;
  retain(): boolean;
  state(path: string, source: string): number[] | null;
  update(path: string, source: string, collapsed: unknown, allowed: readonly number[]): boolean;
  confirm(save: (source: string, lines: readonly number[]) => unknown): boolean;
  invalidate(): void;
}

/** One guarded checkbox transaction may carry intent across its exact marker edit. */
export function stageReadingCalloutTaskIntent(path: string, edit: { source: string; from: number; to: number; insert: string },
  collapsed: unknown, allowed: readonly number[], current: (source: string) => boolean): ReadingCalloutTaskIntent | null {
  const source = edit.source;
  let state = readingCalloutState(collapsed, allowed);
  if (source.length > MAX_READING_CALLOUT_SOURCE || state === null || !Number.isSafeInteger(edit.from) || edit.from < 1 || edit.to !== edit.from + 1
    || source[edit.from - 1] !== "[" || source[edit.to] !== "]" || !/[ xX]/.test(source[edit.from] ?? "")
    || !["x", " "].includes(edit.insert) || (source[edit.from] !== " ") === (edit.insert !== " ")) { return null; }
  const next = source.slice(0, edit.from) + edit.insert + source.slice(edit.to);
  let active = true, confirmed = false;
  const snapshot = (requestedPath: string, requestedSource: string): number[] | null => {
    if (!active) { return null; }
    if (requestedPath !== path || ![source, next].includes(requestedSource) || !current(requestedSource)) { active = false; return null; }
    return requestedSource === next || confirmed ? [...state!] : null;
  };
  return {
    previous: source, source: next, get confirmed() { return confirmed; }, state: snapshot,
    retain() {
      if (!active || !confirmed || ![source, next].some(current)) { active = false; return false; }
      return true;
    },
    update(requestedPath, requestedSource, collapsed, allowed) {
      const nextState = readingCalloutState(collapsed, allowed);
      if (!confirmed || nextState === null || snapshot(requestedPath, requestedSource) === null) { return false; }
      state = nextState; return true;
    },
    confirm(save) {
      const lines = snapshot(path, next);
      if (confirmed || lines === null) { return false; }
      confirmed = true;
      try { save(next, lines); } catch { /* The new render still owns its in-memory snapshot when profile storage is unavailable. */ }
      return true;
    },
    invalidate() { active = false; },
  };
}

/** Missing or malformed preferences keep the Markdown +/- defaults. */
export function readingCalloutState(value: unknown, allowed: readonly number[]): number[] | null {
  if (!Array.isArray(value) || value.length > MAX_READING_CALLOUTS || allowed.length > MAX_READING_CALLOUTS
    || value.some(line => !Number.isSafeInteger(line) || line < 0 || line > MAX_READING_CALLOUT_SOURCE)
    || new Set(value).size !== value.length) { return null; }
  const known = new Set(allowed);
  return value.filter(line => known.has(line)).sort((a, b) => a - b);
}

/** Capture renderer-mapped DIV owners before any postprocessor or embed runs. */
export function captureReadingCallouts(section: HTMLElement, source: string, options: { local?: boolean } = {}): ReadingCalloutInventory {
  const refuse = (message = "This rendered note exceeds the Reading callout-folding limits."): ReadingCalloutInventory => ({ entries: [], message });
  if (source.length > MAX_READING_CALLOUT_SOURCE || section.childElementCount > MAX_READING_CALLOUT_NODES) { return refuse(); }
  const lines = source.split(/\r\n|\n|\r/), entries: ReadingCalloutFold[] = [], seen = new Set<number>();
  const walker = section.ownerDocument.createTreeWalker(section, 1);
  let nodes = 0;
  for (let node; (node = walker.nextNode());) {
    if (++nodes > MAX_READING_CALLOUT_NODES) { return refuse(); }
    const element = node as HTMLElement;
    if (element.tagName !== "DIV" || !element.classList.contains("callout") || !element.classList.contains("is-collapsible")
      || element.dataset.sourceLine === undefined || element.closest(".footnotes")
      || !options.local && element.closest(".markdown-embed,.markdown-renderer-fragment")
      || options.local && element.closest(".markdown-preview-view") !== section.parentElement) { continue; }
    const raw = element.dataset.sourceLine, line = /^(?:0|[1-9]\d*)$/.test(raw) ? Number(raw) : -1;
    const text = (lines[line] ?? "").replace(line === 0 ? /^\ufeff/ : /$^/, "");
    const quote = /^ {0,3}(?:>[ \t]*)+/.exec(text);
    const header = quote ? parseCalloutHeader(text.slice(quote[0].length)) : null;
    const title = element.children[0] as HTMLElement | undefined, body = element.children[1] as HTMLElement | undefined;
    const fold = title?.children[2] as HTMLElement | undefined;
    if (!Number.isSafeInteger(line) || line < 0 || seen.has(line) || !header?.fold || element.dataset.callout !== header.type
      || element.dataset.calloutFold !== header.fold || element.dataset.calloutMetadata !== header.metadata
      || element.childElementCount !== 2 || title?.tagName !== "DIV" || !title.classList.contains("callout-title") || title.childElementCount !== 3
      || !title.children[0].classList.contains("callout-icon") || !title.children[1].classList.contains("callout-title-inner")
      || fold?.tagName !== "DIV" || !fold.classList.contains("callout-fold") || fold.dataset.slopsidianCalloutFold === undefined
      || body?.tagName !== "DIV" || !body.classList.contains("callout-content") || entries.length >= MAX_READING_CALLOUTS) { return refuse("A rendered callout has an unsupported or ambiguous source mapping."); }
    const ancestors: CalloutAncestor[] = [];
    for (let parent: HTMLElement | null = element; parent && parent !== section; parent = parent.parentElement) {
      if (ancestors.length >= MAX_READING_CALLOUT_DEPTH || !parent.parentElement) { return refuse(); }
      ancestors.push({ element: parent, parent: parent.parentElement, line: parent.dataset.sourceLine });
    }
    if (ancestors.at(-1)?.parent !== section) { return refuse("A rendered callout is outside its original section."); }
    seen.add(line); entries.push({ element, title, body, fold, chrome: [...title.children], line, type: header.type,
      metadata: header.metadata, marker: header.fold, defaultExpanded: header.fold === "+", ancestors });
  }
  return { entries, message: null };
}

/** View-only fragments/footnotes use explicit original renderer identities, never raw HTML discovery. */
export function captureLocalReadingCallouts(section: HTMLElement, originals: readonly HTMLElement[]): ReadingCalloutInventory {
  const entries: ReadingCalloutFold[] = [];
  const refuse = (): ReadingCalloutInventory => ({ entries: [], message: "A local callout no longer has its original renderer chrome." });
  if (originals.length > MAX_READING_CALLOUTS || new Set(originals).size !== originals.length) { return refuse(); }
  for (const element of originals) {
    const raw = element.dataset.sourceLine ?? "", title = element.children[0] as HTMLElement, body = element.children[1] as HTMLElement;
    const marker = element.dataset.calloutFold ?? "", fold = title?.children[2] as HTMLElement;
    if (!/^(?:0|[1-9]\d*)$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > MAX_READING_CALLOUT_SOURCE
      || !["+", "-"].includes(marker) || !title || !body || !fold || title.childElementCount !== 3) { return refuse(); }
    const ancestors: CalloutAncestor[] = [];
    for (let parent: HTMLElement | null = element; parent && parent !== section; parent = parent.parentElement) {
      if (ancestors.length >= MAX_READING_CALLOUT_DEPTH || !parent.parentElement) { return refuse(); }
      ancestors.push({ element: parent, parent: parent.parentElement, line: parent.dataset.sourceLine });
    }
    if (ancestors.at(-1)?.parent !== section) { return refuse(); }
    const entry: ReadingCalloutFold = { element, title, body, fold, chrome: [...title.children], line: Number(raw), type: element.dataset.callout ?? "",
      metadata: element.dataset.calloutMetadata, marker, defaultExpanded: marker === "+", ancestors };
    if (!readingCalloutCurrent(entry)) { return refuse(); }
    entries.push(entry);
  }
  return { entries, message: null };
}

/** The captured title, chevron and body cannot be replaced or remapped into a new owner. */
export function readingCalloutCurrent(entry: ReadingCalloutFold): boolean {
  const { element, title, body, fold } = entry, document = element.ownerDocument;
  return element.tagName === "DIV" && element.classList.contains("callout") && element.classList.contains("is-collapsible")
    && element.dataset.sourceLine === String(entry.line) && element.dataset.callout === entry.type
    && element.dataset.calloutMetadata === entry.metadata && element.dataset.calloutFold === entry.marker
    && element.childElementCount === 2 && element.children[0] === title && element.children[1] === body
    && title.ownerDocument === document && title.tagName === "DIV" && title.classList.contains("callout-title")
    && title.childElementCount === 3 && title.children[0].classList.contains("callout-icon") && title.children[1].classList.contains("callout-title-inner")
    && title.childElementCount === entry.chrome.length && entry.chrome.every((child, index) => title.children[index] === child && child.ownerDocument === document)
    && fold === title.children[2] && fold.classList.contains("callout-fold") && fold.dataset.slopsidianCalloutFold !== undefined
    && body.ownerDocument === document && body.tagName === "DIV" && body.classList.contains("callout-content")
    && entry.ancestors.every(ancestor => ancestor.element.parentElement === ancestor.parent && ancestor.element.ownerDocument === document
      && ancestor.element.dataset.sourceLine === ancestor.line);
}

export function readingCalloutExpanded(entry: ReadingCalloutFold): boolean { return !entry.element.classList.contains("is-collapsed"); }

const motionProperties = ["height", "paddingTop", "paddingBottom", "marginTop", "marginBottom"] as const;
const CALLOUT_MOTION_MS = 100;

/** One original body owns its animation, semantic visibility and cancellation. */
export class ReadingCalloutMotion {
  private readonly document: Document;
  private readonly window: Window;
  private readonly display: { value: string; priority: string };
  private overflow: { value: string; priority: string };
  private readonly initial: { collapsed: boolean; foldCollapsed: boolean; expanded: string | null; inert: boolean };
  private animation: Animation | null = null;
  private unwatchMotion: (() => void) | null = null;
  private timer: number | null = null;
  private ticket = 0;
  private disposed = false;
  private writtenDisplay: { value: string; priority: string } | null = null;
  private writtenOverflow: { value: string; priority: string } | null = null;
  private writtenInert: boolean | null = null;
  private target: boolean;

  constructor(private readonly entry: ReadingCalloutFold, private readonly owned: () => boolean, private readonly current: () => boolean = owned) {
    this.document = entry.element.ownerDocument;
    this.window = this.document.defaultView!;
    this.display = { value: entry.body.style.getPropertyValue("display"), priority: entry.body.style.getPropertyPriority("display") };
    this.overflow = { value: entry.body.style.getPropertyValue("overflow-y"), priority: entry.body.style.getPropertyPriority("overflow-y") };
    this.initial = { collapsed: entry.element.classList.contains("is-collapsed"), foldCollapsed: entry.fold.classList.contains("is-collapsed"),
      expanded: entry.title.getAttribute("aria-expanded"), inert: entry.body.inert };
    this.target = !this.initial.collapsed;
  }

  private ownerCurrent(): boolean { return this.entry.element.ownerDocument === this.document && this.document.defaultView === this.window && readingCalloutCurrent(this.entry) && this.owned(); }
  private visibleDisplay(): string { return this.display.value === "none" ? "" : this.display.value; }
  private displayBody(expanded: boolean): void {
    const value = expanded ? this.visibleDisplay() : "none";
    if (value) { this.entry.body.style.setProperty("display", value, this.display.priority); }
    else { this.entry.body.style.removeProperty("display"); }
    this.writtenDisplay = { value, priority: value ? this.display.priority : "" };
  }

  private displayOwned(): boolean {
    return this.writtenDisplay !== null && this.entry.body.style.getPropertyValue("display") === this.writtenDisplay.value
      && this.entry.body.style.getPropertyPriority("display") === this.writtenDisplay.priority;
  }

  private cancel(settle: boolean): void {
    ++this.ticket;
    this.unwatchMotion?.(); this.unwatchMotion = null;
    if (this.timer !== null) { this.window.clearTimeout(this.timer); this.timer = null; }
    const animation = this.animation; this.animation = null;
    animation?.cancel();
    const overflow = this.writtenOverflow; this.writtenOverflow = null;
    if (overflow && this.entry.body.style.getPropertyValue("overflow-y") === overflow.value
      && this.entry.body.style.getPropertyPriority("overflow-y") === overflow.priority) {
      if (this.overflow.value) { this.entry.body.style.setProperty("overflow-y", this.overflow.value, this.overflow.priority); }
      else { this.entry.body.style.removeProperty("overflow-y"); }
    }
    if (settle && !this.disposed && this.ownerCurrent() && this.displayOwned()) { this.displayBody(this.target); }
  }

  setExpanded(expanded: boolean, animate = true): boolean {
    if (this.disposed || !this.ownerCurrent() || animate && !this.current()) { this.dispose(); return false; }
    this.cancel(true); this.target = expanded;
    const { element, title, fold, body } = this.entry, view = this.window;
    element.classList.toggle("is-collapsed", !expanded); fold.classList.toggle("is-collapsed", !expanded);
    title.setAttribute("aria-expanded", String(expanded)); body.inert = !expanded; this.writtenInert = !expanded;
    this.displayBody(true);
    const style = view.getComputedStyle?.(body), rect = body.getBoundingClientRect();
    const height = style?.height?.endsWith("px") ? Number.parseFloat(style.height) : 0;
    const scale = body.offsetHeight ? rect.height / body.offsetHeight : 1;
    const viewport = Math.max(0, (view.innerHeight || this.document.documentElement?.clientHeight || 0) - rect.top) / (scale || 1);
    const media = view.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!animate || media?.matches || !body.animate || !Number.isFinite(height) || !body.isConnected || !Number.isFinite(viewport)
      || !expanded && height > viewport && rect.top < 0) { this.displayBody(expanded); return true; }
    const measuredHeight = Math.min(height, viewport), from: Record<string, string> = { minHeight: expanded ? "0px" : measuredHeight + "px" };
    const to: Record<string, string> = { minHeight: expanded ? measuredHeight + "px" : "0px" };
    for (const property of motionProperties) {
      const value = property === "height" ? measuredHeight : style![property]?.endsWith("px") ? Number.parseFloat(style![property]) : NaN;
      if (Number.isFinite(value) && value !== 0) { from[property] = expanded ? "0px" : value + "px"; to[property] = expanded ? value + "px" : "0px"; }
    }
    const ticket = this.ticket;
    const finish = (): void => {
      if (this.disposed || ticket !== this.ticket) { return; }
      if (!this.ownerCurrent() || !this.current() || !body.isConnected) { this.dispose(); return; }
      this.cancel(false); if (this.displayOwned()) { this.displayBody(expanded); }
    };
    try {
      this.overflow = { value: body.style.getPropertyValue("overflow-y"), priority: body.style.getPropertyPriority("overflow-y") };
      body.style.setProperty("overflow-y", "clip"); this.writtenOverflow = { value: "clip", priority: "" };
      this.animation = body.animate([from, to], { duration: CALLOUT_MOTION_MS,
        easing: expanded ? "cubic-bezier(.3, .2, .5, 1)" : "cubic-bezier(.02, .01, .47, 1)", fill: "forwards" });
      void this.animation.finished.then(finish, () => {});
      const reduce = (): void => { if (media?.matches) { finish(); } };
      media?.addEventListener?.("change", reduce);
      this.unwatchMotion = () => media?.removeEventListener?.("change", reduce);
      this.timer = view.setTimeout(finish, CALLOUT_MOTION_MS + 50);
    } catch { this.cancel(false); if (this.displayOwned()) { this.displayBody(expanded); } }
    return true;
  }

  dispose(): void {
    if (this.disposed) { return; }
    this.disposed = true; this.cancel(false);
    const { element, title, fold, body } = this.entry;
    if (this.displayOwned()) {
      if (this.display.value) { body.style.setProperty("display", this.display.value, this.display.priority); } else { body.style.removeProperty("display"); }
    }
    if (this.writtenInert !== null && body.inert === this.writtenInert) { body.inert = this.initial.inert; }
    if (readingCalloutCurrent(this.entry)) {
      element.classList.toggle("is-collapsed", this.initial.collapsed); fold.classList.toggle("is-collapsed", this.initial.foldCollapsed);
      if (title.getAttribute("aria-expanded") === String(this.target)) {
        if (this.initial.expanded === null) { title.removeAttribute("aria-expanded"); } else { title.setAttribute("aria-expanded", this.initial.expanded); }
      }
    }
  }
}

export class ReadingCalloutFolding {
  private readonly document: Document;
  private readonly window: Window;
  private readonly observer: MutationObserver;
  private readonly listeners: (() => void)[] = [];
  private readonly motions = new Map<ReadingCalloutFold, ReadingCalloutMotion>();
  private readonly pending = new Set<number>();
  private readonly intended = new Set<number>();
  private connected = false;
  private disposed = false;

  constructor(private readonly root: HTMLElement, private readonly section: HTMLElement, private readonly inventory: ReadingCalloutInventory,
    private readonly current: () => boolean, private readonly changed: () => void, private readonly options: ReadingCalloutOptions = {}) {
    this.document = root.ownerDocument;
    this.window = this.document.defaultView!;
    this.connected = root.isConnected;
    this.observer = new this.document.defaultView!.MutationObserver(() => {
      if (root.isConnected) { this.connected = true; }
      if (!this.topologyCurrent(this.connected)) { this.dispose(); }
    });
    if (inventory.message || !this.topologyCurrent(false)) { this.dispose(); return; }
    const initial = readingCalloutState(options.initialCollapsed, inventory.entries.map(entry => entry.line));
    for (const entry of inventory.entries) {
      const collapsed = initial === null ? !entry.defaultExpanded : initial.includes(entry.line);
      if (collapsed) { this.intended.add(entry.line); }
      const motion = new ReadingCalloutMotion(entry, () => !this.disposed && this.topologyCurrent(false), () => this.current() && this.topologyCurrent());
      this.motions.set(entry, motion); motion.setExpanded(!collapsed, false);
      const marker = options.local ? "localCalloutToggle" : "readingCalloutToggle";
      entry.title.dataset[marker] = String(entry.line);
      const interactive = (event: Event): boolean => {
        const target = event.target as Element | null;
        if (!target || !entry.title.contains(target)) { return true; }
        const control = target.closest("a,button,input,select,textarea,[contenteditable=true]");
        return Boolean(control && entry.title.contains(control));
      };
      const mousedown = (event: MouseEvent): void => {
        if (event.detail > 1 || (event.target as Element | null)?.closest(".callout-fold") === entry.fold) { event.preventDefault(); }
      };
      const toggle = (): void => {
        if (!this.available() || !motion.setExpanded(!readingCalloutExpanded(entry))) { return; }
        if (readingCalloutExpanded(entry)) { this.intended.delete(entry.line); } else { this.intended.add(entry.line); }
        this.changed();
        if (!this.options.local && !this.disposed && this.current()) {
          try { this.options.onUserChange?.(this.snapshot()); } catch { /* View folding survives unavailable profile storage. */ }
        }
      };
      const click = (event: MouseEvent): void => {
        if (event.button !== 0 || event.defaultPrevented || !event.isTrusted || interactive(event)) { return; }
        if ((event.target as Element).closest(".callout-fold") === entry.fold) { event.preventDefault(); toggle(); return; }
        // Let descendant/link handlers finish before deciding whether the title owns this click.
        if (this.pending.size >= MAX_READING_CALLOUTS) { return; }
        const timer = this.window.setTimeout(() => {
          this.pending.delete(timer);
          if (!event.defaultPrevented && this.available()) { event.preventDefault(); toggle(); }
        }, 0);
        this.pending.add(timer);
      };
      let space = false;
      const keydown = (event: KeyboardEvent): void => {
        if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey
          || !event.isTrusted || interactive(event) || !["Enter", " "].includes(event.key)) { return; }
        event.preventDefault(); event.stopPropagation();
        if (event.repeat) { return; }
        if (event.key === "Enter") { toggle(); } else { space = true; }
      };
      const keyup = (event: KeyboardEvent): void => {
        if (event.key !== " ") { return; }
        const armed = space; space = false;
        if (armed && !event.defaultPrevented && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey
          && event.isTrusted && !interactive(event) && this.document.activeElement === entry.title) {
          event.preventDefault(); event.stopPropagation(); toggle();
        }
      };
      const blur = (): void => { space = false; }, foldDown = (event: MouseEvent): void => event.preventDefault();
      entry.title.addEventListener("mousedown", mousedown); entry.title.addEventListener("click", click);
      entry.title.addEventListener("keydown", keydown); entry.title.addEventListener("keyup", keyup); entry.title.addEventListener("blur", blur);
      entry.fold.addEventListener("mousedown", foldDown);
      this.listeners.push(() => {
        space = false;
        entry.title.removeEventListener("mousedown", mousedown); entry.title.removeEventListener("click", click);
        entry.title.removeEventListener("keydown", keydown); entry.title.removeEventListener("keyup", keyup); entry.title.removeEventListener("blur", blur);
        entry.fold.removeEventListener("mousedown", foldDown);
      });
      this.observer.observe(entry.element, { childList: true, subtree: true, attributes: true,
        attributeFilter: ["data-source-line", "data-callout", "data-callout-fold", "data-callout-metadata", "class"] });
      for (const ancestor of entry.ancestors) { this.observer.observe(ancestor.parent, { childList: true }); }
    }
  }

  get isDisposed(): boolean { return this.disposed; }
  snapshot(): number[] { return [...this.intended].sort((a, b) => a - b); }

  /** Local renderer controls cannot acquire main Reading bulk-command authority. */
  canSetAll(): boolean { return !this.options.local && this.inventory.entries.length > 0 && !this.disposed && this.current() && this.topologyCurrent(); }

  /** Explicitly expand even Markdown-minus defaults using a complete snapshot. */
  setAll(collapse: boolean): boolean {
    if (!this.canSetAll()) { return false; }
    this.intended.clear();
    for (const entry of this.inventory.entries) {
      this.motions.get(entry)!.setExpanded(!collapse, false);
      if (collapse) { this.intended.add(entry.line); }
    }
    this.changed();
    if (!this.disposed && this.current()) {
      try { this.options.onUserChange?.(this.snapshot()); } catch { /* Best-effort local preference. */ }
    }
    return true;
  }

  private topologyCurrent(connected = true): boolean {
    return this.root.ownerDocument === this.document && this.document.defaultView === this.window && this.section.ownerDocument === this.document && (!connected || this.root.isConnected)
      && this.section.parentElement === this.root && this.inventory.entries.every(entry => entry.element.ownerDocument === this.document
        && readingCalloutCurrent(entry));
  }

  private available(): boolean {
    if (this.disposed) { return false; }
    if (!this.current() || !this.topologyCurrent()) { this.dispose(); return false; }
    return true;
  }

  /** Search may inspect only these still-owned original callout bodies. */
  includes(callout: HTMLElement): boolean { return !this.options.local && this.available() && this.inventory.entries.some(entry => entry.element === callout); }

  /** Export previews may expand local originals without granting source or persisted intent. */
  expandLocal(): number {
    if (!this.options.local || !this.available()) { return 0; }
    for (const entry of this.inventory.entries) { this.motions.get(entry)!.setExpanded(true, false); }
    return this.inventory.entries.length;
  }

  /** Navigation reveals owning bodies temporarily, preserving every explicit choice. */
  reveal(element: HTMLElement): void {
    if (!this.available()) { return; }
    let changed = false;
    for (const entry of this.inventory.entries) {
      if (!readingCalloutExpanded(entry) && (entry.element === element || entry.body === element || entry.body.contains(element))) {
        this.motions.get(entry)!.setExpanded(true, false); changed = true;
      }
    }
    if (changed) { this.changed(); }
  }

  dispose(): void {
    if (this.disposed) { return; }
    this.disposed = true; this.observer.disconnect();
    for (const timer of this.pending) { this.window.clearTimeout(timer); } this.pending.clear();
    for (const remove of this.listeners) { remove(); }
    this.listeners.length = 0;
    for (const entry of this.inventory.entries) {
      delete entry.title.dataset[this.options.local ? "localCalloutToggle" : "readingCalloutToggle"];
    }
    for (const motion of this.motions.values()) { motion.dispose(); } this.motions.clear();
    this.intended.clear();
  }
}
