/** One live notice region per document; messages remain the same nodes across dialog changes. */
const layouts = new WeakMap<Document, NoticeLayout>();
const regionOwners = new WeakMap<HTMLElement, NoticeLayout>();
const surfaceOwners = new WeakMap<HTMLElement, ShelfReservation>();
const shelfClass = "mod-has-notice-shelf";
const reservedSize = "--notice-shelf-reserved-size";
const windowRoots = ".shell,.workspace-popout-root,.settings-window-root,.help-window-root";
const element = (node: Node): node is HTMLElement => node.nodeType === 1;
interface ShelfReservation {
  readonly layout: NoticeLayout;
  readonly surface: HTMLElement;
  readonly addedClass: boolean;
  readonly previousSize: string;
  readonly previousPriority: string;
  readonly window: boolean;
  height: number;
  written: string | null;
  spacer: HTMLElement | null;
}

class NoticeLayout {
  private readonly body: HTMLElement;
  private readonly win: (Window & typeof globalThis) | null;
  private readonly observer: MutationObserver | null;
  private readonly dialogs: HTMLDialogElement[] = [];
  private readonly reservations = new Map<HTMLElement, ShelfReservation>();
  private surface: HTMLElement | null = null;
  private active = true;
  readonly container: HTMLElement;

  constructor(private readonly doc: Document) {
    this.body = doc.body;
    this.win = doc.defaultView as (Window & typeof globalThis) | null;
    this.container = doc.querySelector<HTMLElement>(".notice-container") ?? doc.createElement("div");
    const former = regionOwners.get(this.container); regionOwners.set(this.container, this);
    // A connected subtree may be adopted into another document. Retire the
    // former observer now; exact surface contributions transfer before reuse.
    former?.dispose();
    this.container.classList.add("notice-container");
    this.container.setAttribute("aria-live", "polite");
    if (!this.container.isConnected) { this.body.appendChild(this.container); }
    const Observer = this.win?.MutationObserver;
    this.observer = Observer ? new Observer(records => {
      let changed = false;
      for (const record of records) {
        if (record.type === "attributes" && element(record.target) && record.target.tagName === "DIALOG") {
          const dialog = record.target as HTMLDialogElement;
          if (dialog.open && record.oldValue === null && !this.container.contains(dialog)) { this.promote(dialog); }
          changed = true;
        } else if (record.type === "childList" && [...record.addedNodes, ...record.removedNodes].some(node => element(node) && node !== this.container
          && (node.matches("dialog,.modal-container," + windowRoots) || Boolean(node.querySelector("dialog,.modal-container," + windowRoots))))) { changed = true; }
      }
      if (changed) { this.sync(); }
    }) : null;
    this.observer?.observe(this.body, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["open"] });
    this.doc.addEventListener("beforetoggle", this.onBeforeToggle, true);
    this.doc.addEventListener("close", this.onDialogClose, true);
    this.win?.addEventListener("pagehide", this.dispose, { once: true });
  }

  isCurrent(): boolean { return this.active && this.doc.body === this.body && this.body.isConnected && this.doc.defaultView === this.win && !this.win?.closed
    && this.container.ownerDocument === this.doc && regionOwners.get(this.container) === this; }
  private readonly onBeforeToggle = (event: Event): void => {
    const target = event.target as Node | null;
    // Native close can be followed by immediate removal, before MutationObserver/close runs.
    // Rescue the connected region first so notification iframes keep their live documents.
    if (target && element(target) && target.tagName === "DIALOG" && (event as ToggleEvent).newState === "closed" && !this.container.contains(target)) { this.sync(target); }
  };
  private readonly onDialogClose = (): void => { this.sync(); };
  private readonly dispose = (): void => {
    if (!this.active) { return; }
    this.active = false;
    this.observer?.disconnect();
    this.doc.removeEventListener("beforetoggle", this.onBeforeToggle, true);
    this.doc.removeEventListener("close", this.onDialogClose, true);
    this.win?.removeEventListener("pagehide", this.dispose);
    for (const surface of this.reservations.keys()) { this.retire(surface); }
    this.surface = null;
    this.dialogs.length = 0;
  };

  private promote(dialog: HTMLDialogElement): void {
    const index = this.dialogs.indexOf(dialog);
    if (index >= 0) { this.dialogs.splice(index, 1); }
    this.dialogs.push(dialog);
  }

  private liveSurface(surface: HTMLElement, excluded?: HTMLElement): boolean {
    return surface.ownerDocument === this.doc && surface.isConnected && surface !== excluded && !excluded?.contains(surface)
      && (surface.tagName !== "DIALOG" || (surface as HTMLDialogElement).open) && !surface.closest("dialog:not([open])");
  }

  private windowRoot(root: HTMLElement): boolean {
    if (!this.win || this.win.closed || root.ownerDocument !== this.doc || !root.isConnected || this.container.contains(root)) { return false; }
    const children = [...root.children], parent = root.parentElement;
    if (root.id === "desktop-shell" && root.tagName === "MAIN" && root.classList.contains("shell")) {
      if (parent !== this.body && !(parent?.id === "app" && parent.parentElement === this.body)) { return false; }
      const workspace = children.find(child => child.classList.contains("workspace-window"));
      const editor = workspace ? [...workspace.children].find(child => child.id === "editor" && child.classList.contains("workspace-root")) : null;
      const status = children.filter(child => child.tagName === "FOOTER" && child.classList.contains("status-bar") && child.ownerDocument === this.doc);
      if (!editor || editor.ownerDocument !== this.doc || status.length !== 1) { return false; }
      // The initialized host exposes data properties; never invoke plugin getters.
      const app = Object.getOwnPropertyDescriptor(this.win, "app");
      if (!app) { return true; }
      if (!("value" in app) || !app.value || typeof app.value !== "object") { return false; }
      const owner = Object.getOwnPropertyDescriptor(app.value, "workspace")?.value;
      return Boolean(owner && typeof owner === "object" && Object.getOwnPropertyDescriptor(owner, "containerEl")?.value === editor);
    }
    if (parent !== this.body) { return false; }
    const name = this.win?.name ?? "";
    return root.classList.contains("workspace-popout-root") && /^slopsidian-popout-[A-Za-z0-9_-]{1,64}$/.test(name) && children.some(child => child.classList.contains("workspace-split"))
      || root.classList.contains("settings-window-root") && name === "slopsidian-settings" && children.some(child => child.classList.contains("settings-shell") && Object.hasOwn((child as HTMLElement).dataset, "settingsShell"))
      || root.classList.contains("help-window-root") && name === "slopsidian-help" && children.some(child => child.classList.contains("help-screen") && Object.hasOwn((child as HTMLElement).dataset, "helpScreen"));
  }

  private windowCandidate(excluded?: HTMLElement): HTMLElement | null {
    const roots = [...this.doc.querySelectorAll<HTMLElement>(windowRoots)].filter(root => this.liveSurface(root, excluded) && this.windowRoot(root));
    return roots.length === 1 ? roots[0] : null;
  }

  private reservation(surface: HTMLElement): ShelfReservation {
    let value = this.reservations.get(surface);
    if (!value) {
      const former = surfaceOwners.get(surface);
      // The new exact document takes over only the former lease's unchanged
      // contributions. Genuine foreign class/style overrides remain intact.
      if (former) { former.layout.retire(surface, this.doc, former); }
      value = { layout: this, surface, addedClass: !surface.classList.contains(shelfClass), previousSize: surface.style.getPropertyValue(reservedSize),
        previousPriority: surface.style.getPropertyPriority(reservedSize), window: this.windowRoot(surface), height: 0, written: null, spacer: null };
      this.reservations.set(surface, value); surfaceOwners.set(surface, value); surface.classList.add(shelfClass);
    }
    return value;
  }

  /** Capture the used CSS height before a real message is removed or moved. */
  private reserve(surface: HTMLElement): void {
    const value = this.reservations.get(surface);
    if (!value || surfaceOwners.get(surface) !== value || surface.ownerDocument !== this.doc || this.container.parentElement !== surface || !this.isCurrent() || value.window && this.windowCandidate() !== surface) { return; }
    const height = Number.parseFloat(this.win!.getComputedStyle(this.container).height);
    if (surfaceOwners.get(surface) !== value || surface.ownerDocument !== this.doc || this.container.parentElement !== surface || !this.isCurrent() || value.window && this.windowCandidate() !== surface) { return; }
    if (!Number.isFinite(height) || height <= value.height || height <= 0) { return; }
    value.height = height;
    const current = surface.style.getPropertyValue(reservedSize), priority = surface.style.getPropertyPriority(reservedSize);
    if (value.written === null ? current !== value.previousSize || priority !== value.previousPriority : current !== value.written || priority !== "") { return; }
    value.written = height + "px"; surface.style.setProperty(reservedSize, value.written);
  }

  private retire(surface: HTMLElement, handoffDocument?: Document, expected?: ShelfReservation): void {
    const value = expected ?? this.reservations.get(surface); if (!value) { return; }
    if (this.reservations.get(surface) === value) { this.reservations.delete(surface); }
    if (this.surface === surface) { this.surface = null; }
    // Late cleanup may forget its own record, but cannot edit a surface after
    // another layout/document has taken it. A new owner may explicitly take
    // over the still-owned original baseline before installing its own lease.
    if (surfaceOwners.get(surface) !== value || surface.ownerDocument !== (handoffDocument ?? this.doc)) { return; }
    surfaceOwners.delete(surface);
    if (value.spacer?.parentElement === surface) { value.spacer.remove(); }
    if (value.addedClass) { surface.classList.remove(shelfClass); }
    if (value.written !== null && surface.style.getPropertyValue(reservedSize) === value.written && surface.style.getPropertyPriority(reservedSize) === "") {
      if (value.previousSize) { surface.style.setProperty(reservedSize, value.previousSize, value.previousPriority); }
      else { surface.style.removeProperty(reservedSize); }
    }
  }

  /** An underlying surface keeps its own space while live notices move above it. */
  private leaveSurface(surface: HTMLElement): void {
    this.reserve(surface); const value = this.reservations.get(surface);
    if (!value?.height) { this.retire(surface); return; }
    if (value.spacer?.parentElement !== surface && this.container.parentElement === surface) {
      const spacer = this.doc.createElement("div"); spacer.className = "notice-shelf-reservation"; spacer.setAttribute("aria-hidden", "true");
      surface.insertBefore(spacer, this.container); value.spacer = spacer;
    }
  }

  private findSurface(excluded?: HTMLElement): HTMLElement | null {
    const live = [...this.doc.querySelectorAll<HTMLDialogElement>("dialog[open]")].filter(dialog => dialog !== excluded && dialog.isConnected && !this.container.contains(dialog));
    for (let index = this.dialogs.length - 1; index >= 0; index--) { if (!live.includes(this.dialogs[index])) { this.dialogs.splice(index, 1); } }
    for (const dialog of live) { if (!this.dialogs.includes(dialog)) { this.dialogs.push(dialog); } }
    // At first mount several native dialogs can already be open. The focused dialog is topmost.
    const focused = this.doc.activeElement?.closest<HTMLDialogElement>("dialog[open]");
    if (focused && live.includes(focused) && !this.container.contains(this.doc.activeElement)) { this.promote(focused); }
    const native = this.dialogs.at(-1);
    const modals = [...this.doc.querySelectorAll<HTMLElement>(".modal-container > .modal")].filter(modal => modal !== excluded && modal.isConnected
      && !this.container.contains(modal) && (native ? native.contains(modal) : !modal.closest("dialog")));
    return modals.at(-1) ?? (native !== excluded ? native : null) ?? this.windowCandidate(excluded);
  }

  sync(excluded?: HTMLElement): void {
    if (!this.isCurrent()) { this.dispose(); return; }
    for (const [surface, reservation] of this.reservations) {
      if (!this.liveSurface(surface, excluded) || reservation.window && (!this.container.childElementCount || this.windowCandidate(excluded) !== surface)) { this.retire(surface); }
    }
    const candidate = this.findSurface(excluded), held = this.surface;
    // An empty measured shelf belongs to its visited surface, never a new
    // notice-free dialog. An underlying visited owner may resume after close.
    const next = this.container.childElementCount ? candidate : held && !this.reservations.get(held)?.window && this.reservations.get(held)?.height ? held
      : candidate && !this.reservations.get(candidate)?.window && this.reservations.get(candidate)?.height ? candidate : null;
    if (next !== this.surface) {
      if (this.surface) { this.leaveSurface(this.surface); }
      this.surface = next;
      if (next) { this.reservation(next); }
    }
    const parent = next ?? this.body;
    if (this.container.parentElement !== parent) {
      const reservation = next ? this.reservations.get(next) : null;
      const reference = reservation?.spacer ?? (reservation?.window && next!.id === "desktop-shell" ? [...next!.children].find(child => child.tagName === "FOOTER" && child.classList.contains("status-bar") && child.ownerDocument === this.doc) ?? null : null);
      // Supported browsers preserve focus, iframe realms and animation state during a connected move.
      if (typeof parent.moveBefore === "function" && parent.isConnected && this.container.isConnected && parent.ownerDocument === this.container.ownerDocument) {
        parent.moveBefore(this.container, reference?.parentElement === parent ? reference : null);
      } else { parent.insertBefore(this.container, reference?.parentElement === parent ? reference : null); }
    }
    const resumed = next ? this.reservations.get(next) : null;
    if (resumed?.spacer?.parentElement === next) { resumed.spacer.remove(); resumed.spacer = null; }
    this.container.dataset.noticePlacement = next && !this.reservations.get(next)?.window ? "dialog" : "window";
  }

  mount(node: HTMLElement): () => void {
    this.container.appendChild(node);
    this.sync();
    let released = false;
    return () => {
      if (released) { return; } released = true;
      const owner = regionOwners.get(this.container);
      // Keep the original Notice timer/removal, reserving only the region's
      // current exact owner. A node adopted elsewhere changes no other shelf.
      if (owner?.isCurrent() && node.parentElement === this.container) {
        if (owner.surface) { owner.reserve(owner.surface); } node.remove(); owner.sync();
      } else { node.remove(); if (this.isCurrent()) { this.sync(); } }
    };
  }
}

export function mountNotice(document: Document, node: HTMLElement): () => void {
  if (!document.body?.isConnected || !document.defaultView || document.defaultView.closed) { return () => node.remove(); }
  let layout = layouts.get(document);
  if (!layout?.isCurrent()) { layout = new NoticeLayout(document); layouts.set(document, layout); }
  return layout.mount(node);
}

/** Modal uses this before focus/teardown so an existing live region never leaves with a closing dialog. */
export function syncNoticeLayout(document: Document, excluded?: HTMLElement): void { layouts.get(document)?.sync(excluded); }
