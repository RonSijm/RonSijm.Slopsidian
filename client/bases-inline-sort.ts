import { baseProperty, type BaseSort } from "./bases-model";
import { planBaseViewConfiguration } from "./bases-view-configuration";
import type { BaseInlinePage, BaseInlinePageHost, BaseInlineSnapshot, BaseInlinePlanBuilder } from "./bases-inline-types";
import { icon } from "./icons";

export interface BaseInlineChoice { readonly value: string; readonly display: string; readonly icon?: string }
export interface BaseInlinePicker {
  readonly element: HTMLDivElement;
  readonly input: HTMLInputElement;
  setValue(value: string | null): void;
  refresh(): void;
  focus(open?: boolean): void;
  close(focus?: boolean): void;
  setDisabled(disabled: boolean): void;
}
let pickerId = 0;
const movingRows = new WeakSet<HTMLElement>();
const identity = (value: string): string => { const property = baseProperty(value); return property.kind + "." + property.name; };
const message = (error: unknown): string => error instanceof Error ? error.message : String(error);

/** Reordering a live row must not blur its unchanged native input. */
export function placeBaseInlineRow(parent: HTMLElement, node: HTMLElement, before: Element | null, current: () => boolean): void {
  const doc = parent.ownerDocument, focused = doc.activeElement as HTMLElement | null, ownsFocus = Boolean(focused && node.contains(focused));
  const movable = parent as HTMLElement & { moveBefore?(node: Node, child: Node | null): void };
  if (ownsFocus) movingRows.add(node);
  try {
    if (node.parentElement === parent && typeof movable.moveBefore === "function") movable.moveBefore(node, before);
    else parent.insertBefore(node, before);
  } finally { movingRows.delete(node); }
  if (ownsFocus && focused?.isConnected && doc.activeElement === doc.body && current()) focused.focus({ preventScroll: true });
}

/** A searchable, locally owned combobox. Its overlay remains a child of the page. */
export function createBaseInlinePicker(host: BaseInlinePageHost, container: HTMLElement, options: {
  label: string; placeholder?: string; value: string | null; items(): readonly BaseInlineChoice[]; select(value: string): void;
}): BaseInlinePicker {
  const doc = host.document, win = doc.defaultView;
  const button = doc.createElement("div"); button.className = "combobox-button"; button.tabIndex = 0;
  button.setAttribute("role", "combobox"); button.setAttribute("aria-haspopup", "listbox"); button.setAttribute("aria-expanded", "false"); button.setAttribute("aria-label", options.label);
  const symbol = doc.createElement("div"); symbol.className = "combobox-button-icon";
  const label = doc.createElement("div"); label.className = "combobox-button-label"; label.setAttribute("placeholder", options.placeholder ?? options.label);
  const chevron = doc.createElement("div"); chevron.className = "combobox-button-chevron"; chevron.append(icon("lucide-chevrons-up-down")); button.append(symbol, label, chevron);
  const popup = doc.createElement("div"); popup.className = "suggestion-container combobox bases-inline-combobox"; popup.hidden = true;
  const search = doc.createElement("div"); search.className = "search-input-container";
  const input = doc.createElement("input"); input.type = "search"; input.placeholder = "Search..."; input.setAttribute("aria-label", "Search " + options.label.toLowerCase()); search.append(input);
  const list = doc.createElement("div"); list.className = "suggestion"; list.id = "bases-inline-picker-" + ++pickerId; list.setAttribute("role", "listbox"); button.setAttribute("aria-controls", list.id);
  popup.append(search, list); container.append(button, popup);
  let value = options.value, disabled = false, open = false, selected = 0, choices: readonly BaseInlineChoice[] = [];
  const ready = (): boolean => !host.signal.aborted && !disabled && button.isConnected && button.checkVisibility() && host.context.current();
  const updateLabel = (): void => {
    const item = options.items().find(choice => choice.value === value); label.textContent = item?.display ?? value ?? "";
    symbol.replaceChildren(); if (item?.icon) symbol.append(icon(item.icon)); symbol.hidden = !item?.icon;
  };
  const position = (): void => {
    if (!open) return;
    const bounds = button.getBoundingClientRect(), viewport = win?.innerWidth ?? 800, height = win?.innerHeight ?? 600;
    const width = Math.min(Math.max(32, viewport - 8), 320, Math.max(220, bounds.width)), below = Math.max(0, height - bounds.bottom - 8), above = Math.max(0, bounds.top - 8);
    const natural = popup.scrollHeight || popup.getBoundingClientRect().height, down = below >= Math.min(natural, 240) || below >= above, space = Math.max(32, down ? below : above);
    Object.assign(popup.style, { position: "fixed", left: Math.max(4, Math.min(bounds.left, viewport - width - 4)) + "px", top: (down ? bounds.bottom + 4 : Math.max(4, bounds.top - Math.min(natural, space) - 4)) + "px", width: width + "px", maxHeight: space + "px" });
  };
  const selectRow = (index: number): void => {
    if (!choices.length) return;
    selected = (index + choices.length) % choices.length;
    for (let at = 0; at < list.children.length; at++) {
      const row = list.children[at] as HTMLElement; row.classList.toggle("is-selected", at === selected); row.setAttribute("aria-selected", String(at === selected));
    }
    (list.children[selected] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  };
  const close = (focus = false): void => {
    if (!open) return;
    open = false; popup.hidden = true; input.value = ""; button.classList.remove("has-focus"); button.setAttribute("aria-expanded", "false");
    if (focus && ready()) button.focus({ preventScroll: true }); host.layout();
  };
  const choose = (choice: BaseInlineChoice): void => {
    if (!open || !popup.checkVisibility() || !ready()) return;
    value = choice.value; updateLabel(); close(true); options.select(choice.value);
  };
  const render = (): void => {
    const query = input.value.toLocaleLowerCase(); choices = options.items().filter(item => !query || item.value.toLocaleLowerCase().includes(query) || item.display.toLocaleLowerCase().includes(query));
    list.replaceChildren();
    for (const choice of choices) {
      const row = doc.createElement("div"); row.className = "suggestion-item mod-complex mod-toggle"; row.setAttribute("role", "option"); row.dataset.basesPickerChoice = choice.value;
      if (choice.value === value) { const checked = doc.createElement("div"); checked.className = "suggestion-icon mod-checked"; checked.append(icon("lucide-check")); row.append(checked); }
      if (choice.icon) { const glyph = doc.createElement("div"); glyph.className = "suggestion-icon"; glyph.append(icon(choice.icon)); row.append(glyph); }
      const text = doc.createElement("div"); text.className = "suggestion-content"; const title = doc.createElement("div"); title.className = "suggestion-title"; title.textContent = choice.display; text.append(title); row.append(text);
      row.addEventListener("mousedown", event => event.preventDefault(), { signal: host.signal });
      row.addEventListener("mousemove", () => selectRow(choices.indexOf(choice)), { signal: host.signal });
      row.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); choose(choice); }, { signal: host.signal }); list.append(row);
    }
    if (!choices.length) { const empty = doc.createElement("div"); empty.className = "suggestion-empty"; empty.textContent = "No matches"; list.append(empty); }
    selected = 0; selectRow(0); position();
  };
  const show = (): void => { if (!ready()) return; open = true; popup.hidden = false; button.classList.add("has-focus"); button.setAttribute("aria-expanded", "true"); render(); input.focus({ preventScroll: true }); input.select(); host.layout(); };
  button.addEventListener("click", event => { if (event.defaultPrevented) return; event.preventDefault(); event.stopPropagation(); open ? close(true) : show(); }, { signal: host.signal });
  button.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) { event.preventDefault(); event.stopPropagation(); show(); }
    else if (event.key.length === 1) { event.preventDefault(); event.stopPropagation(); show(); input.value = event.key; render(); }
  }, { signal: host.signal });
  input.addEventListener("input", event => { if (!(event as InputEvent).isComposing) render(); }, { signal: host.signal });
  input.addEventListener("compositionend", render, { signal: host.signal });
  input.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.isComposing || event.metaKey || event.altKey || event.ctrlKey && !["p", "n"].includes(event.key.toLowerCase())) return;
    if (event.ctrlKey) { event.preventDefault(); event.stopPropagation(); selectRow(selected + (event.key.toLowerCase() === "p" ? -1 : 1)); return; }
    if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); event.stopPropagation(); close(true); }
    else if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); if (choices[selected]) choose(choices[selected]); }
    else if (["ArrowDown", "ArrowUp", "Home", "End", "PageUp", "PageDown"].includes(event.key)) { event.preventDefault(); event.stopPropagation(); const page = Math.max(1, Math.floor(list.clientHeight / ((list.firstElementChild as HTMLElement | null)?.clientHeight || 28))); selectRow(event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1 : selected + (event.key === "PageUp" ? -page : event.key === "PageDown" ? page : event.key === "ArrowDown" ? 1 : -1)); }
  }, { signal: host.signal });
  doc.addEventListener("pointerdown", event => { if (open && !container.contains(event.target as Node)) close(); }, { capture: true, signal: host.signal });
  container.addEventListener("focusout", event => {
    for (let owner: HTMLElement | null = container; owner; owner = owner.parentElement) if (movingRows.has(owner)) {
      queueMicrotask(() => { if (!host.signal.aborted && open && !container.contains(doc.activeElement)) close(); }); return;
    }
    const next = event.relatedTarget as Node | null; if (open && next && !container.contains(next)) close();
  }, { signal: host.signal });
  win?.addEventListener("resize", position, { signal: host.signal }); doc.addEventListener("scroll", position, { capture: true, signal: host.signal });
  host.signal.addEventListener("abort", () => close(), { once: true });
  updateLabel();
  return { element: button, input, setValue(next) { value = next; updateLabel(); if (open) render(); }, refresh() { updateLabel(); if (open) render(); }, focus(expand = false) { if (ready()) { button.focus({ preventScroll: true }); if (expand) show(); } }, close,
    setDisabled(next) { disabled = next; button.setAttribute("aria-disabled", String(next)); button.tabIndex = next ? -1 : 0; button.classList.toggle("mod-disabled", next); if (next) close(); } };
}

export function baseInlinePropertyChoices(host: BaseInlinePageHost): BaseInlineChoice[] {
  const snapshot = host.context.snapshot(), view = snapshot.model.view(snapshot.selected), properties = new Map<string, string>();
  for (const key of [...view.order, ...view.sort.map(item => item.property), ...snapshot.suggestions, "file.file", ...[...snapshot.model.formulas.keys(), ...snapshot.model.formulaErrors.keys()].map(name => "formula." + name)]) {
    try { const id = identity(key); if (!properties.has(id)) properties.set(id, key); } catch { /* Unsupported suggestions do not become authored fields. */ }
  }
  return [...properties.values()].map(value => ({ value, display: snapshot.model.label(value), icon: host.context.describeProperty(value).icon })).sort((left, right) => left.display.localeCompare(right.display));
}

export function createBasePropertyPicker(host: BaseInlinePageHost, container: HTMLElement, options: {
  value: string | null; label?: string; filter?(property: string): boolean; select(value: string): void;
}): BaseInlinePicker {
  return createBaseInlinePicker(host, container, { label: options.label ?? "Property", placeholder: "Property", value: options.value,
    items: () => baseInlinePropertyChoices(host).filter(item => !options.filter || options.filter(item.value)), select: options.select });
}

interface SortRow {
  key: string | null; acknowledged: string | null; direction: "ASC" | "DESC"; active: boolean;
  element: HTMLDivElement; property: BaseInlinePicker; order: BaseInlinePicker; up: HTMLButtonElement; down: HTMLButtonElement;
}
function configuration(snapshot: BaseInlineSnapshot, sort: BaseSort[]) {
  const view = snapshot.model.view(snapshot.selected);
  return planBaseViewConfiguration(snapshot.source, snapshot.selected, { order: [...view.order], sort, limit: view.limit === null ? "" : String(view.limit) });
}

class SortPage implements BaseInlinePage {
  readonly title = "Sort";
  render(host: BaseInlinePageHost): void {
    const doc = host.document, root = doc.createElement("div"); root.className = "bases-sort-page"; root.dataset.basesInlineSort = "";
    const section = doc.createElement("div"); section.className = "bases-toolbar-section bases-sort-container";
    const heading = doc.createElement("div"); heading.className = "bases-toolbar-section-header"; heading.textContent = "Sort by";
    const body = doc.createElement("div"); body.className = "bases-toolbar-section-content"; const list = doc.createElement("div"); list.className = "bases-toolbar-items"; body.append(list); section.append(heading, body);
    const actions = doc.createElement("div"); actions.className = "bases-toolbar-section bases-toolbar-menu-actions";
    const add = doc.createElement("button"); add.type = "button"; add.className = "bases-toolbar-menu-item bases-toolbar-menu-action"; add.dataset.basesInlineAddSort = ""; add.append(icon("lucide-plus"), doc.createTextNode("Add sort")); actions.append(add); root.append(section, actions); host.contentEl.append(root);
    let rows: SortRow[] = [], outstanding = 0, held: SortRow | null = null;
    const owned = (): boolean => !host.signal.aborted && root.isConnected && host.context.current();
    const current = (): boolean => owned() && root.checkVisibility();
    const directionChoices = (row: SortRow): BaseInlineChoice[] => {
      const type = row.key ? host.context.describeProperty(row.key).type : "text";
      return type === "number" ? [{ value: "ASC", display: "0 → 1" }, { value: "DESC", display: "1 → 0" }]
        : type === "date" || type === "datetime" ? [{ value: "ASC", display: "Oldest to newest" }, { value: "DESC", display: "Newest to oldest" }]
        : [{ value: "ASC", display: "A → Z" }, { value: "DESC", display: "Z → A" }];
    };
    const display = (): void => {
      const active = rows.filter(row => row.active);
      for (const [at, row] of active.entries()) {
        row.element.hidden = false; row.element.dataset.basesInlineSortProperty = row.key ?? ""; row.property.setValue(row.key); row.order.setValue(row.direction); row.order.refresh();
        row.up.disabled = at === 0; row.down.disabled = at === active.length - 1;
        if (list.children[at] !== row.element) placeBaseInlineRow(list, row.element, list.children[at] ?? null, current);
      }
      for (const row of rows) if (!row.active) row.element.remove();
      root.setAttribute("aria-busy", String(outstanding > 0 || host.context.pending)); host.layout();
    };
    const find = (sort: BaseSort[], key: string): number => {
      const matches = sort.flatMap((item, at) => identity(item.property) === identity(key) ? [at] : []);
      if (matches.length !== 1) throw new Error("This sort property changed or has ambiguous duplicates. Reopen its current sorting controls."); return matches[0];
    };
    const submit = (build: BaseInlinePlanBuilder, accepted?: () => void): void => {
      if (!current()) return;
      outstanding++; display();
      void host.context.mutate(build).then(() => { accepted?.(); }, error => { if (!host.signal.aborted) host.status(message(error), true); }).finally(() => {
        outstanding--; if (host.signal.aborted || !host.context.current()) return;
        if (!outstanding) synchronize(); else display();
      });
    };
    const move = (row: SortRow, by: -1 | 1): void => {
      if (!current() || !row.active || !row.element.checkVisibility()) return;
      const active = rows.filter(item => item.active), at = active.indexOf(row), other = active[at + by]; if (!other) return;
      const first = rows.indexOf(row), second = rows.indexOf(other); [rows[first], rows[second]] = [rows[second], rows[first]]; display();
      if (!row.key || !other.key) return;
      const key = row.key, peer = other.key;
      submit(snapshot => { const sort = snapshot.model.view(snapshot.selected).sort.map(item => ({ ...item })), from = find(sort, key), to = find(sort, peer); const item = sort.splice(from, 1)[0]; sort.splice(to, 0, item); return configuration(snapshot, sort); });
    };
    const create = (key: string | null, direction: "ASC" | "DESC"): SortRow => {
      const element = doc.createElement("div"); element.className = "base-toolbar-sort-item";
      const grip = doc.createElement("div"); grip.className = "grip-handle"; grip.draggable = true; grip.append(icon("grip-vertical"));
      const wrapper = doc.createElement("div"); wrapper.className = "metadata-property bases-sort-property-container";
      const row = { key, acknowledged: key, direction, active: true, element } as SortRow;
      row.property = createBasePropertyPicker(host, wrapper, { value: key, label: "Sort property", filter: value => !["file.file", "file.backlinks"].includes(identity(value)), select: value => {
        if (!current() || value === row.key) return;
        const prior = row.key, direction = row.direction; row.key = value; row.order.refresh(); display();
        submit(snapshot => { const sort = snapshot.model.view(snapshot.selected).sort.map(item => ({ ...item })); if (prior === null) sort.push({ property: value, direction }); else sort[find(sort, prior)].property = value; return configuration(snapshot, sort); }, () => { row.acknowledged = value; });
        row.order.focus(true);
      } }); row.property.element.classList.add("bases-sort-property");
      row.order = createBaseInlinePicker(host, wrapper, { value: direction, label: "Sort direction", items: () => directionChoices(row), select: value => {
        if (!current() || value === row.direction) return;
        row.direction = value as "ASC" | "DESC"; if (!row.key) return;
        const key = row.key, direction = row.direction;
        submit(snapshot => { const sort = snapshot.model.view(snapshot.selected).sort.map(item => ({ ...item })); sort[find(sort, key)].direction = direction; return configuration(snapshot, sort); });
      } }); row.order.element.classList.add("bases-sort-direction");
      const remove = doc.createElement("button"); remove.type = "button"; remove.className = "clickable-icon"; remove.setAttribute("aria-label", "Remove sort"); remove.dataset.basesInlineRemoveSort = ""; remove.append(icon("lucide-trash-2"));
      remove.addEventListener("click", () => {
        if (!current() || !row.active || !row.element.checkVisibility()) return;
        const key = row.key; row.active = false; row.property.close(); row.order.close(); display();
        if (key) submit(snapshot => { const sort = snapshot.model.view(snapshot.selected).sort.map(item => ({ ...item })); sort.splice(find(sort, key), 1); return configuration(snapshot, sort); });
        else if (!rows.some(item => item.active)) { rows.push(create(null, "ASC")); display(); }
      }, { signal: host.signal });
      const buttons = doc.createElement("div"); buttons.className = "bases-inline-order-actions";
      row.up = doc.createElement("button"); row.down = doc.createElement("button");
      for (const [button, title, delta, glyph] of [[row.up, "Move sort up", -1, "lucide-arrow-up"], [row.down, "Move sort down", 1, "lucide-arrow-down"]] as const) {
        button.type = "button"; button.className = "clickable-icon"; button.setAttribute("aria-label", title); button.append(icon(glyph)); button.addEventListener("click", () => move(row, delta), { signal: host.signal }); buttons.append(button);
      }
      element.addEventListener("keydown", event => { if (event.defaultPrevented || event.isComposing || !event.altKey || event.ctrlKey || event.metaKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return; event.preventDefault(); event.stopPropagation(); move(row, event.key === "ArrowUp" ? -1 : 1); }, { signal: host.signal });
      grip.addEventListener("dragstart", event => { if (!current()) { event.preventDefault(); return; } held = row; if (event.dataTransfer) event.dataTransfer.effectAllowed = "move"; }, { signal: host.signal });
      grip.addEventListener("dragend", () => { held = null; }, { signal: host.signal });
      element.addEventListener("dragover", event => { if (held && held !== row && current()) event.preventDefault(); }, { signal: host.signal });
      element.addEventListener("drop", event => {
        const dragged = held; held = null; if (!dragged || dragged === row || !current()) return; event.preventDefault();
        const from = rows.indexOf(dragged), to = rows.indexOf(row); if (from < 0 || to < 0) return;
        rows.splice(from, 1); rows.splice(to, 0, dragged); display();
        const key = dragged.key, target = row.key;
        if (key && target) submit(snapshot => { const sort = snapshot.model.view(snapshot.selected).sort.map(item => ({ ...item })), from = find(sort, key), to = find(sort, target), item = sort.splice(from, 1)[0]; sort.splice(to, 0, item); return configuration(snapshot, sort); });
      }, { signal: host.signal });
      element.append(grip, wrapper, buttons, remove); return row;
    };
    const synchronize = (): void => {
      if (!owned() || outstanding) return;
      const snapshot = host.context.snapshot(), sort = snapshot.model.view(snapshot.selected).sort, prior = [...rows], next: SortRow[] = [];
      for (const item of sort) {
        const row = prior.find(candidate => !next.includes(candidate) && (candidate.key === item.property || candidate.acknowledged === item.property)) ?? create(item.property, item.direction);
        row.key = row.acknowledged = item.property; row.direction = item.direction; row.active = true; next.push(row);
      }
      next.push(...prior.filter(row => row.active && row.key === null));
      if (!next.length) next.push(create(null, "ASC"));
      for (const row of prior) if (!next.includes(row)) { row.property.close(); row.order.close(); row.element.remove(); }
      rows = next; display();
    };
    add.addEventListener("click", () => { if (!current()) return; const row = create(null, "ASC"); rows.push(row); display(); row.property.focus(true); }, { signal: host.signal });
    host.watch(update => {
      if (update.type === "saved" && !outstanding) synchronize();
      if (update.type === "settled" && owned()) root.setAttribute("aria-busy", String(outstanding > 0 || host.context.pending));
      if (update.type === "closed" || !host.context.current()) { add.disabled = true; for (const row of rows) { row.property.setDisabled(true); row.order.setDisabled(true); row.up.disabled = row.down.disabled = true; } }
    });
    host.signal.addEventListener("abort", () => { held = null; }, { once: true }); synchronize();
  }
}

export function baseSortPage(): BaseInlinePage { return new SortPage(); }
