import type { App } from "./app";
import type { VaultConfigurationDocument } from "./contracts";
import { reportError } from "./dom";
import { icon } from "./icons";
import { Menu } from "./menu";
import { Modal } from "./ui";
import { SettingPage, type SettingDefinitionItem } from "./settings";
import { readOriginalWorkspace } from "./workspace-startup";
import { ensureRibbonIcon } from "./ribbon-icons";

type Json = Record<string, unknown>;
const object = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
export const RIBBON_CONFIGURATION = "vault-dotnet-ribbon";

/** Obsidian 1.15.1 stores both visibility and order in the insertion order of hiddenItems. */
export function ribbonState(value: unknown): { data: Json; hidden: Json; order: string[]; valid: boolean } {
  const data = object(value) ? structuredClone(value) : {};
  const hidden = object(data.hiddenItems) ? data.hiddenItems : {};
  return { data, hidden, order: Object.keys(hidden), valid: (value === undefined || object(value)) && (data.hiddenItems === undefined || object(data.hiddenItems)) };
}

/** Keep unavailable plugin placeholders, invalid opaque values and unmodelled metadata intact. */
export function changeRibbonState(value: unknown, registered: readonly string[], change: { id: string; hidden: boolean } | { id: string; before: string | null }): Json {
  const state = ribbonState(value);
  if (!state.valid) { throw new Error("The saved ribbon configuration is invalid; its original value was retained."); }
  if (!registered.includes(change.id) || "before" in change && change.before !== null && !registered.includes(change.before)) {
    throw new Error("This ribbon action is no longer registered.");
  }
  const order = [...state.order, ...registered.filter(id => !state.order.includes(id))];
  if ("before" in change && change.before !== change.id) {
    order.splice(order.indexOf(change.id), 1);
    order.splice(change.before === null ? order.length : order.indexOf(change.before), 0, change.id);
  }
  return { ...state.data, hiddenItems: Object.fromEntries(order.map(id => [id,
    "hidden" in change && id === change.id ? change.hidden : Object.hasOwn(state.hidden, id) ? state.hidden[id] : false,
  ])) };
}

export interface RibbonItem {
  readonly id: string;
  readonly title: string;
  readonly icon: string;
  readonly hidden: boolean;
  readonly buttonEl: HTMLElement;
}
interface Registration { id: string; title: string; icon: string; buttonEl: HTMLElement; root: string | null; epoch: number; active: boolean }
interface Ownership { root: string; epoch: number; version: string | null; sourceVersion: string | null; revision: number }
interface Drag { id: string; pointer: number; x: number; y: number; moving: boolean; before: string | null; owner: Ownership; capture: HTMLElement; stop: () => void }

/** One controller owns native persistence and observes registrations without taking their DOM ownership. */
export class Ribbon {
  private readonly registrations = new Map<string, Registration>();
  private readonly knownHidden = new Map<string, boolean>();
  private readonly knownOpaque = new Map<string, unknown>();
  private readonly knownOrder: string[] = [];
  private initializing = false;
  private readonly elementOwners = new WeakMap<HTMLElement, { current: Registration | null }>();
  private readonly containers = new WeakSet<HTMLElement>();
  private document: VaultConfigurationDocument | null = null;
  private source: unknown;
  private sourceVersion: string | null = null;
  private root: string | null = null;
  private epoch = 0;
  private restoration = 0;
  private revision = 0;
  private stopWatch: (() => void) | null = null;
  private writes: Promise<void> = Promise.resolve();
  private manager: RibbonManager | null = null;
  private readonly settingsControls = new Set<RibbonManager>();
  private menu: Menu | null = null;
  private drag: Drag | null = null;
  private suppressClick: HTMLElement | null = null;
  private failure = "";

  constructor(readonly app: App) {
    app.registerLeaveGuard(async () => { this.close(); this.closeSettingsControls(); await this.whenIdle(); });
  }

  get ready(): boolean { return !!this.document && !!this.root && this.root === this.app.vault.rootPath; }
  get error(): string { return this.failure; }
  get items(): readonly RibbonItem[] {
    return this.knownOrder.flatMap(id => {
      const item = this.registrations.get(id);
      return item && this.isCurrent(item) ? [{ id, title: item.title, icon: item.icon, buttonEl: item.buttonEl, hidden: this.knownHidden.get(id) === true }] : [];
    });
  }
  currentItems(): readonly RibbonItem[] { return this.items; }

  register(owner: string, title: string, symbol: string, buttonEl: HTMLElement): () => void {
    if (!owner || !title || !symbol || !buttonEl) { throw new Error("A ribbon action requires its owner, title, icon and original control."); }
    ensureRibbonIcon(symbol);
    const id = `${owner}:${title}`, previous = this.registrations.get(id);
    if (previous) { this.retire(previous); }
    const record: Registration = { id, title, icon: symbol, buttonEl, root: this.app.vault.rootPath, epoch: this.epoch, active: true };
    this.registrations.set(id, record);
    if (!this.knownHidden.has(id)) { this.knownHidden.set(id, false); this.knownOrder.push(id); }
    if (this.initializing && this.document) { this.applySavedState(); }
    let guard = this.elementOwners.get(buttonEl);
    if (!guard) {
      guard = { current: null }; this.elementOwners.set(buttonEl, guard);
      const binding = guard;
      // Kept on detached controls too: a retained old element can never call its retired owner.
      buttonEl.addEventListener("click", event => {
        const item = binding.current;
        if (this.suppressClick === buttonEl) { this.suppressClick = null; event.preventDefault(); event.stopImmediatePropagation(); return; }
        if (!item || !this.isCurrent(item) || !this.ready || this.app.changingVault || this.app.core.busy || this.knownHidden.get(item.id) === true) {
          event.preventDefault(); event.stopImmediatePropagation();
        }
      }, true);
      buttonEl.addEventListener("keydown", event => {
        const item = binding.current;
        if (!item || !this.isCurrent(item) || event.isComposing || !event.altKey || event.ctrlKey || event.metaKey || !["ArrowUp", "ArrowDown"].includes(event.key)) { return; }
        event.preventDefault(); event.stopPropagation();
        this.moveBy(item.id, event.key === "ArrowUp" ? -1 : 1, true).catch(reportError);
      });
    }
    guard.current = record;
    buttonEl.dataset.ribbonId = id; buttonEl.dataset.ribbonIcon = symbol;
    this.revision++; this.cancelDrag(); this.paint();
    return () => { if (this.registrations.get(id) === record) { this.retire(record); this.revision++; this.cancelDrag(); this.paint(); } };
  }

  private retire(record: Registration): void {
    record.active = false;
    if (this.registrations.get(record.id) === record) { this.registrations.delete(record.id); }
    const guard = this.elementOwners.get(record.buttonEl);
    if (guard?.current === record) { guard.current = null; }
    record.buttonEl.hidden = true;
  }
  private isCurrent(item: Registration): boolean { return item.active && item.root === this.app.vault.rootPath && item.epoch === this.epoch && this.registrations.get(item.id) === item; }
  private value(): unknown { return this.document?.version === null && !Object.hasOwn(this.document.data, "left-ribbon") ? this.source : this.document?.data["left-ribbon"]; }
  private applySavedState(): void {
    const state = ribbonState(this.value());
    if (Object.hasOwn(state.data, "hiddenItems") && object(state.data.hiddenItems)) {
      for (const id of this.knownOrder) {
        this.knownHidden.set(id, state.hidden[id] === true);
        if (Object.hasOwn(state.hidden, id) && typeof state.hidden[id] !== "boolean") { this.knownOpaque.set(id, state.hidden[id]); }
        else { this.knownOpaque.delete(id); }
      }
      // The original uses indexOf directly: known IDs absent from the saved object sort at -1.
      this.knownOrder.sort((a, b) => state.order.indexOf(a) - state.order.indexOf(b));
    }
  }
  private serializeKnownState(): unknown {
    const state = ribbonState(this.value());
    if (!state.valid) { return this.value(); }
    const pending = [...this.knownOrder];
    // Dormant unknown values remain in their slots while known items follow the actual runtime order.
    const order = state.order.map(id => this.knownHidden.has(id) ? pending.shift()! : id).concat(pending);
    return { ...state.data, hiddenItems: Object.fromEntries(order.map(id => [id, this.knownHidden.has(id) ? this.knownOpaque.has(id) ? this.knownOpaque.get(id) : this.knownHidden.get(id) : state.hidden[id]])) };
  }

  clear(): void {
    this.close(); this.closeSettingsControls(); this.epoch++; this.restoration++; this.revision++; this.stopWatch?.(); this.stopWatch = null;
    for (const item of [...this.registrations.values()]) { this.retire(item); }
    this.knownHidden.clear(); this.knownOpaque.clear(); this.knownOrder.length = 0; this.initializing = false;
    this.document = null; this.source = undefined; this.sourceVersion = null; this.root = null; this.failure = "";
  }

  async restore(options: { deferRegistration?: boolean } = {}): Promise<void> {
    this.close(); this.stopWatch?.(); this.stopWatch = null;
    const epoch = this.epoch, root = this.app.vault.rootPath, restoration = ++this.restoration;
    const current = (): void => { this.assertVault(root, epoch); if (restoration !== this.restoration) { throw new Error("This ribbon restore was superseded."); } };
    this.document = null; this.source = undefined; this.sourceVersion = null; this.root = root; this.failure = ""; this.initializing = options.deferRegistration === true;
    if (!root) { this.paint(); return; }
    const document = await this.app.configuration.read(RIBBON_CONFIGURATION);
    current();
    if (document.root !== root) { throw new Error("The ribbon configuration belongs to another vault."); }
    if (document.version === null && !Object.hasOwn(document.data, "left-ribbon")) {
      const original = await readOriginalWorkspace(root); current();
      if (original.root !== root || original.id !== "workspace") { throw new Error("The original ribbon belongs to another vault."); }
      this.source = structuredClone(original.data["left-ribbon"]); this.sourceVersion = original.version;
    }
    this.document = document;
    this.applySavedState();
    this.stopWatch = this.app.configuration.watch(RIBBON_CONFIGURATION, accepted => {
      if (epoch !== this.epoch || restoration !== this.restoration || root !== this.app.vault.rootPath || accepted.root !== root || this.app.changingVault) { return; }
      this.document = accepted; this.applySavedState(); this.failure = ""; this.menu?.hide(); this.cancelDrag(); this.paint();
    }, error => {
      if (epoch !== this.epoch || restoration !== this.restoration || root !== this.app.vault.rootPath || this.app.changingVault) { return; }
      const message = error instanceof Error ? error.message : String(error);
      if (this.failure !== message) { this.recordFailure(error); }
    });
    this.paint();
  }
  finishInitialRegistration(): void { this.initializing = false; this.paint(); }

  recordFailure(error: unknown): void { this.failure = error instanceof Error ? error.message : String(error); reportError(error); this.manager?.refresh(false); for (const controls of this.settingsControls) { controls.refresh(false); } }
  private assertVault(root: string | null, epoch: number): void {
    if (!root || root !== this.app.vault.rootPath || epoch !== this.epoch) { throw new Error("These ribbon controls belong to an inactive vault."); }
  }
  private ownership(): Ownership {
    if (!this.ready || !this.document || !this.root || this.app.changingVault || this.app.core.busy) { throw new Error("Open a ready vault before changing its ribbon."); }
    return { root: this.root, epoch: this.epoch, version: this.document.version, sourceVersion: this.sourceVersion, revision: this.revision };
  }
  private assertOwner(owner: Ownership): void {
    this.assertVault(owner.root, owner.epoch);
    if (!this.ready || this.app.changingVault || this.app.core.busy || owner.revision !== this.revision) { throw new Error("These ribbon actions changed; reopen the menu before trying again."); }
    if (owner.version !== this.document?.version || owner.sourceVersion !== this.sourceVersion) { throw new Error("The ribbon configuration changed; reopen its controls before saving."); }
  }

  toggle(id: string, owner?: Ownership): Promise<void> { return this.change(id, state => ({ id, hidden: ribbonState(state).hidden[id] !== true }), owner); }
  setHidden(id: string, hidden: boolean, owner?: Ownership): Promise<void> {
    if (typeof hidden !== "boolean") { return Promise.reject(new Error("Ribbon visibility must be Boolean.")); }
    return this.change(id, () => ({ id, hidden }), owner);
  }
  reorder(id: string, before: string | null, owner?: Ownership): Promise<void> { return this.change(id, () => ({ id, before }), owner); }
  private change(id: string, action: (state: unknown) => { id: string; hidden: boolean } | { id: string; before: string | null }, owned?: Ownership): Promise<void> {
    const epoch = this.epoch, root = this.app.vault.rootPath, registration = this.registrations.get(id);
    const run = async (): Promise<void> => {
      this.assertVault(root, epoch);
      if (!registration || !this.isCurrent(registration)) { throw new Error("This ribbon action is no longer registered."); }
      if (owned) { this.assertOwner(owned); }
      else {
        if (!this.ready || this.app.changingVault || this.app.core.busy) { throw new Error("Open a ready vault before changing its ribbon."); }
        const accepted = await this.app.configuration.read(RIBBON_CONFIGURATION); this.assertVault(root, epoch);
        if (!this.ready || this.app.changingVault || this.app.core.busy) { throw new Error("Open a ready vault before changing its ribbon."); }
        if (accepted.version !== this.document?.version) { this.document = accepted; this.applySavedState(); }
        else { this.document = accepted; }
      }
      const previous = this.document!;
      // An imported placeholder may only seed a first save while the original remains the reviewed version.
      if (previous.version === null && !Object.hasOwn(previous.data, "left-ribbon")) {
        const original = await readOriginalWorkspace(root!); this.assertVault(root, epoch);
        if (original.root !== root || original.id !== "workspace") { throw new Error("The original ribbon belongs to another vault."); }
        if (original.version !== this.sourceVersion) { throw new Error("The original ribbon changed; reload the vault before saving its ribbon."); }
      }
      if (owned) { this.assertOwner(owned); }
      if (!this.isCurrent(registration) || this.app.core.busy) { throw new Error("This ribbon action is no longer registered."); }
      this.initializing = false;
      const current = this.serializeKnownState(), state = changeRibbonState(current, this.items.map(item => item.id), action(current));
      const saved = await this.app.configuration.write(previous, { ...previous.data, "left-ribbon": state });
      this.assertVault(root, epoch); this.document = saved; this.applySavedState(); this.failure = ""; this.paint(true);
    };
    const operation = this.writes.then(run, run); this.writes = operation.catch(() => {}); return operation;
  }
  async whenIdle(): Promise<void> { await this.writes; }

  private paint(ownWrite = false): void {
    this.menu?.hide();
    const items = this.items;
    for (const [index, item] of items.entries()) {
      const focused = item.buttonEl.ownerDocument.activeElement;
      item.buttonEl.hidden = item.hidden;
      item.buttonEl.style.order = String(index);
      item.buttonEl.classList.add("side-dock-ribbon-action");
      if (item.hidden && focused && item.buttonEl.contains(focused)) { item.buttonEl.ownerDocument.getElementById("left-sidebar-toggle")?.focus({ preventScroll: true }); }
    }
    this.manager?.refresh(ownWrite);
    for (const controls of this.settingsControls) { controls.refresh(ownWrite); }
  }

  install(container: HTMLElement): void {
    if (this.containers.has(container)) { return; }
    this.containers.add(container);
    container.dataset.ribbonManaged = "true";
    container.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !this.ready || this.app.changingVault || this.app.core.busy || this.manager?.isOpen) { return; }
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-ribbon-id]") : null;
      const item = this.items.find(item => item.buttonEl === target && !item.hidden);
      if (!item || !target) { return; }
      this.beginDrag(event, target, item.id, this.ownership(), container, true);
    });
  }

  private beginDrag(event: PointerEvent, target: HTMLElement, id: string, owner: Ownership, list: HTMLElement, visibleOnly: boolean): void {
    if (!target.isConnected || !list.isConnected) { return; }
    this.assertOwner(owner);
    this.cancelDrag();
    const doc = target.ownerDocument;
    const move = (next: PointerEvent): void => {
      const drag = this.drag;
      if (!drag || next.pointerId !== drag.pointer) { return; }
      if (!drag.moving && Math.hypot(next.clientX - drag.x, next.clientY - drag.y) < 5) { return; }
      if (!drag.moving) { drag.moving = true; target.classList.add("is-dragging"); target.setPointerCapture?.(event.pointerId); }
      next.preventDefault();
      const hit = doc.elementFromPoint(next.clientX, next.clientY)?.closest<HTMLElement>("[data-ribbon-id]");
      const items = this.items.filter(item => !visibleOnly || !item.hidden);
      if (!hit || !list.contains(hit)) { return; }
      const targetId = hit.dataset.ribbonId, index = items.findIndex(item => item.id === targetId);
      if (index < 0 || targetId === id) { return; }
      const below = next.clientY >= hit.getBoundingClientRect().top + hit.getBoundingClientRect().height / 2;
      drag.before = below ? items.slice(index + 1).find(item => item.id !== id)?.id ?? null : targetId!;
      list.querySelectorAll(".is-ribbon-drop-target").forEach(element => element.classList.remove("is-ribbon-drop-target"));
      hit.classList.add("is-ribbon-drop-target"); hit.dataset.ribbonDrop = below ? "after" : "before";
    };
    const finish = (next: PointerEvent): void => {
      const drag = this.drag;
      if (!drag || next.pointerId !== drag.pointer) { return; }
      const changed = drag.moving && next.type !== "pointercancel" && drag.before !== id;
      this.cancelDrag();
      if (changed) {
        this.suppressClick = target;
        // Pointer-generated click follows pointerup; expire the suppression before a later real click.
        setTimeout(() => { if (this.suppressClick === target) { this.suppressClick = null; } }, 0);
        this.reorder(id, drag.before, owner).catch(error => this.recordFailure(error));
      }
    };
    const cancel = (key: KeyboardEvent): void => { if (key.key === "Escape") { key.preventDefault(); this.cancelDrag(); } };
    doc.addEventListener("keydown", cancel, true);
    doc.addEventListener("pointermove", move, { passive: false }); doc.addEventListener("pointerup", finish); doc.addEventListener("pointercancel", finish);
    this.drag = { id, pointer: event.pointerId, x: event.clientX, y: event.clientY, moving: false, before: id, owner, capture: target, stop: () => {
      doc.removeEventListener("pointermove", move); doc.removeEventListener("pointerup", finish); doc.removeEventListener("pointercancel", finish);
      doc.removeEventListener("keydown", cancel, true);
      target.classList.remove("is-dragging"); list.querySelectorAll(".is-ribbon-drop-target").forEach(element => { element.classList.remove("is-ribbon-drop-target"); element.removeAttribute("data-ribbon-drop"); });
      if (target.hasPointerCapture?.(event.pointerId)) { target.releasePointerCapture(event.pointerId); }
    } };
  }
  private cancelDrag(): void { const drag = this.drag; this.drag = null; drag?.stop(); }
  private moveBy(id: string, direction: -1 | 1, visibleOnly = false, owner?: Ownership): Promise<void> {
    const items = this.items.filter(item => !visibleOnly || !item.hidden), index = items.findIndex(item => item.id === id), target = index + direction;
    if (index < 0 || target < 0 || target >= items.length) { return Promise.resolve(); }
    return this.reorder(id, direction < 0 ? items[target].id : items[target + 1]?.id ?? null, owner);
  }

  addMenuItems(menu: Menu): void {
    const owner = this.ownership(); this.menu?.hide(); this.menu = menu;
    menu.onHide(() => { if (this.menu === menu) { this.menu = null; } });
    for (const item of this.items) {
      menu.addItem(entry => entry.setSection("order").setTitle(item.title).setIcon(item.icon).setChecked(!item.hidden)
        .onClick(() => this.toggle(item.id, owner).catch(error => this.recordFailure(error))));
    }
    menu.addItem(item => item.setSection("ribbon").setTitle("Manage ribbon").setIcon("settings-2").onClick(() => { this.assertOwner(owner); this.open(); }));
  }
  open(): void {
    this.ownership(); this.close();
    this.manager = new RibbonManager(this.app, this, () => { this.cancelDrag(); this.manager = null; },
      (id, direction, owner) => this.moveBy(id, direction, true, owner),
      (event, handle, id, owner, list) => this.beginDrag(event, handle, id, owner, list, true));
    this.manager.open();
  }
  manage(): void { this.open(); }
  snapshot(): Ownership { return this.ownership(); }
  close(): void { this.cancelDrag(); this.menu?.hide(); this.menu = null; this.manager?.close(); this.manager = null; }
  private closeSettingsControls(): void { for (const controls of [...this.settingsControls]) { controls.detach(); } }
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [{ type: "page", name: "Ribbon", aliases: ["ribbon actions", "ribbon order", "hidden ribbon icons"], page: () => new RibbonSettingsPage(this), displayValue: "Manage", status: () => this.error ? "warning" : null }];
  }
  renderSettings(container: HTMLElement): () => void {
    this.ownership();
    const controls = new RibbonManager(this.app, this, () => { this.cancelDrag(); this.settingsControls.delete(controls); },
      (id, direction, owner) => this.moveBy(id, direction, true, owner),
      (event, handle, id, owner, list) => this.beginDrag(event, handle, id, owner, list, true));
    this.settingsControls.add(controls); controls.embed(container); return () => controls.detach();
  }
}

class RibbonSettingsPage extends SettingPage {
  private stop: (() => void) | null = null;
  constructor(private readonly ribbon: Ribbon) { super(); this.title = "Ribbon"; }
  display(): void { this.stop?.(); this.stop = this.ribbon.renderSettings(this.containerEl); }
  override hide(): void { this.stop?.(); this.stop = null; super.hide(); }
}

/** Pointer dragging stays inside the DOM; buttons also make the same order available to keyboards. */
class RibbonManager extends Modal {
  private readonly list = document.createElement("div");
  private readonly status = document.createElement("p");
  private owner: Ownership | null = null;
  private busy = false;
  private message = "";
  private embedded = false;
  private get active(): boolean { return this.isOpen || this.embedded; }
  constructor(app: App, private readonly ribbon: Ribbon, private readonly closed: () => void,
    private readonly move: (id: string, direction: -1 | 1, owner: Ownership) => Promise<void>,
    private readonly drag: (event: PointerEvent, handle: HTMLElement, id: string, owner: Ownership, list: HTMLElement) => void) {
    super(app); this.setTitle("Manage ribbon"); this.modalEl.classList.add("ribbon-settings-modal");
    this.list.className = "ribbon-settings-list"; this.status.className = "ribbon-settings-status"; this.status.setAttribute("role", "status");
    const instructions = document.createElement("p"); instructions.className = "setting-item-description";
    instructions.textContent = "Choose which actions appear in the ribbon. Drag the handles to reorder, or use the move buttons. On the ribbon, press Alt+Up or Alt+Down to move a focused action.";
    this.contentEl.append(instructions, this.list, this.status);
  }
  override onOpen(): void { this.refresh(true); }
  override onClose(): void { this.closed(); }
  embed(container: HTMLElement): void { this.embedded = true; container.append(this.contentEl); this.refresh(true); }
  detach(): void { if (this.embedded) { this.embedded = false; this.contentEl.remove(); this.closed(); } }
  refresh(ownWrite: boolean): void {
    if (!this.active) { return; }
    this.status.textContent = this.ribbon.error || this.message;
    if (this.busy || !this.ribbon.ready || this.app.changingVault) { return; }
    const next = this.ribbon.snapshot(), focused = this.list.ownerDocument.activeElement;
    if (!ownWrite && this.owner && focused && this.list.contains(focused) && this.owner.version !== next.version) {
      this.status.textContent = "The ribbon changed elsewhere. Close and reopen this dialog before saving."; return;
    }
    const focusId = focused instanceof HTMLElement ? focused.closest<HTMLElement>("[data-ribbon-id]")?.dataset.ribbonId : undefined;
    const focusControl = focused instanceof HTMLElement ? focused.dataset.ribbonControl : undefined;
    this.owner = next; this.list.replaceChildren();
    const visible = this.ribbon.items.filter(item => !item.hidden), hidden = this.ribbon.items.filter(item => item.hidden);
    const visibleHeading = document.createElement("h3"); visibleHeading.textContent = "Visible ribbon items"; this.list.append(visibleHeading);
    if (!visible.length) { const empty = document.createElement("p"); empty.textContent = "No ribbon actions are visible."; this.list.append(empty); }
    for (const [index, item] of [...visible, ...hidden].entries()) {
      if (index === visible.length && hidden.length) { const heading = document.createElement("h3"); heading.textContent = "Additional ribbon items"; this.list.append(heading); }
      const row = document.createElement("div"); row.className = "setting-item ribbon-setting-item"; row.dataset.ribbonId = item.id;
      const handle = document.createElement("button"); handle.type = "button"; handle.className = "clickable-icon ribbon-drag-handle";
      handle.dataset.ribbonControl = "drag"; handle.setAttribute("aria-label", "Reorder " + item.title); handle.title = "Drag to reorder; Alt+Up or Alt+Down to move"; handle.append(icon("grip-vertical"));
      const owner = next;
      handle.hidden = item.hidden;
      handle.addEventListener("pointerdown", event => {
        if (this.active && !this.busy && owner === this.owner && !item.hidden && event.button === 0) {
          try { this.drag(event, handle, item.id, owner, this.list); }
          catch (error) { this.message = error instanceof Error ? error.message : String(error); this.status.textContent = this.message; reportError(error); }
        }
      });
      handle.addEventListener("keydown", event => {
        if (event.isComposing || event.ctrlKey || event.metaKey || !event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) { return; }
        event.preventDefault(); this.run(() => this.move(item.id, event.key === "ArrowUp" ? -1 : 1, owner), owner);
      });
      const image = document.createElement("span"); image.className = "ribbon-setting-icon"; image.setAttribute("aria-hidden", "true"); image.append(icon(item.icon));
      const label = document.createElement("span"); label.className = "setting-item-name ribbon-setting-title"; label.textContent = item.title;
      const controls = document.createElement("div"); controls.className = "setting-item-control";
      const visibility = document.createElement("button"); visibility.type = "button"; visibility.className = "clickable-icon ribbon-visibility";
      visibility.dataset.ribbonControl = "visibility"; visibility.setAttribute("aria-label", (item.hidden ? "Show " : "Hide ") + item.title); visibility.title = visibility.getAttribute("aria-label")!; visibility.append(icon(item.hidden ? "plus" : "x"));
      visibility.addEventListener("click", () => this.run(() => this.ribbon.setHidden(item.id, !item.hidden, owner), owner));
      for (const direction of [-1, 1] as const) {
        const move = document.createElement("button"); move.type = "button"; move.className = "clickable-icon"; move.dataset.ribbonControl = direction < 0 ? "up" : "down";
        move.setAttribute("aria-label", "Move " + item.title + (direction < 0 ? " up" : " down")); move.title = move.getAttribute("aria-label")!;
        move.hidden = item.hidden; move.disabled = item.hidden || (direction < 0 ? index === 0 : index === visible.length - 1); move.append(icon(direction < 0 ? "chevron-up" : "chevron-down"));
        move.addEventListener("click", () => this.run(() => this.move(item.id, direction, owner), owner)); controls.append(move);
      }
      controls.append(visibility); row.append(handle, image, label, controls); this.list.append(row);
    }
    if (!this.ribbon.items.length) { const empty = document.createElement("p"); empty.textContent = "Enable a core or community plugin to add ribbon actions."; this.list.append(empty); }
    if (focusId && focusControl) {
      [...this.list.querySelectorAll<HTMLElement>("[data-ribbon-id]")].find(row => row.dataset.ribbonId === focusId)?.querySelector<HTMLElement>(`[data-ribbon-control="${focusControl}"]`)?.focus({ preventScroll: true });
    }
  }
  private run(action: () => Promise<void>, owner: Ownership): void {
    if (this.busy || !this.active || owner !== this.owner) { return; }
    this.busy = true; this.list.setAttribute("aria-busy", "true");
    this.list.querySelectorAll<HTMLButtonElement>("button").forEach(button => { button.disabled = true; });
    action().then(() => { this.message = "Ribbon updated."; }, error => { this.message = error instanceof Error ? error.message : String(error); reportError(error); })
      .finally(() => { this.busy = false; this.list.removeAttribute("aria-busy"); if (this.active) { this.refresh(true); } });
  }
}
