import { icon } from "./icons";

type Action = "source" | "refresh" | "reload" | "export" | "new-note" | "manage-views" | "configure-view" | "filters" | "formulas-labels" | "manage-summaries" | "group-order" | "table-presentation";
export type BaseToolbarControl = "views" | "results" | "sort" | "group" | "filter" | "properties";
type Control = BaseToolbarControl | "search" | "new";
interface ControlState { name: string; type: string; sort: number; grouped: boolean; filtered: boolean }
interface ControlsOptions {
  container: HTMLElement;
  views: HTMLSelectElement;
  grouping: HTMLSelectElement;
  search: HTMLInputElement;
  actions: Readonly<Record<Action, HTMLButtonElement>>;
  activate: (button: HTMLButtonElement) => void;
  configureNew?: () => void;
  captureOwner: () => () => boolean;
  selectView: (name: string) => void;
  group: (property: string) => void;
  clearSearch: () => void;
  propertyActions: () => readonly HTMLButtonElement[];
  sortActions: () => readonly HTMLButtonElement[];
  openInline?: (kind: BaseToolbarControl, anchor: HTMLButtonElement, keyboard: boolean, configuration?: boolean) => void;
}
interface Popup {
  kind: Control;
  element: HTMLElement;
  anchor: HTMLButtonElement;
  current: () => boolean;
  abort: AbortController;
  observer: MutationObserver | null;
}

const viewIcon = (type: string): string => type === "cards" ? "lucide-layout-grid" : type === "list" ? "lucide-list" : type === "table" ? "lucide-table" : "lucide-file-question";

/** Compact standalone Bases chrome. Source/query mutations remain with its original guarded controls. */
export class BasesControls {
  readonly header: HTMLElement;
  readonly toolbar: HTMLElement;
  readonly searchRow: HTMLElement;
  readonly adapters: HTMLElement;
  private readonly document: Document;
  private readonly abort = new AbortController();
  private readonly controls = new Map<Control, HTMLButtonElement>();
  private readonly labels = new Map<Control, HTMLElement>();
  private readonly searchCount: HTMLElement;
  private readonly adapterObserver: MutationObserver | null;
  private popup: Popup | null = null;
  private disposed = false;
  private newSettingsButton?: HTMLButtonElement;

  constructor(private readonly options: ControlsOptions) {
    const doc = this.document = options.container.ownerDocument;
    this.header = doc.createElement("div"); this.header.className = "bases-header";
    this.toolbar = doc.createElement("div"); this.toolbar.className = "bases-toolbar"; this.toolbar.setAttribute("aria-label", "Base controls");
    this.header.append(this.toolbar);
    const definitions: [Control, string, string, string][] = [
      ["views", "Views", "lucide-table", "views-menu"], ["results", "Results", "lucide-text-align-start", "results-menu bases-toolbar-result-count"],
      ["sort", "Sort", "lucide-arrow-up-down", "sort-menu"], ["group", "Group", "lucide-stretch-horizontal", "group-menu"],
      ["filter", "Filter", "lucide-list-filter", "filter-menu"], ["properties", "Properties", "list", "properties-menu"],
      ["search", "Search", "lucide-search", "search"], ["new", "New", "plus", "new-item-menu"],
    ];
    for (const [name, label, glyph, classes] of definitions) {
      const item = doc.createElement("div"); item.className = "bases-toolbar-item bases-toolbar-" + classes;
      const button = doc.createElement("button"); button.type = "button"; button.className = "text-icon-button"; button.dataset.basesToolbarControl = name;
      button.title = label; button.setAttribute("aria-label", label);
      const symbol = doc.createElement("span"); symbol.className = "text-button-icon"; symbol.append(icon(glyph));
      const text = doc.createElement("span"); text.className = "text-button-label"; text.textContent = label;
      button.append(symbol, text); this.labels.set(name, text); this.controls.set(name, button); item.append(button); this.toolbar.append(item);
      if (name === "views") { const chevron = doc.createElement("span"); chevron.className = "text-button-icon mod-aux"; chevron.append(icon("lucide-chevrons-up-down")); button.append(chevron); }
      if (name === "new" && options.configureNew) {
        const settings = this.newSettingsButton = doc.createElement("button"); settings.type = "button"; settings.className = "text-icon-button bases-new-settings"; settings.dataset.basesNewSettings = ""; settings.setAttribute("aria-label", "New note defaults"); settings.setAttribute("aria-haspopup", "dialog"); settings.title = "New note defaults"; settings.append(icon("lucide-chevron-down"));
        settings.addEventListener("click", () => { if (!this.current() || options.actions["configure-view"].disabled) return; this.close(false); options.configureNew!(); }, { signal: this.abort.signal }); item.append(settings);
      }
      if (name !== "search" && name !== "new") { button.setAttribute("aria-haspopup", options.openInline ? "dialog" : "menu"); button.setAttribute("aria-expanded", "false"); }
      button.addEventListener("click", () => {
        if (!this.current() || button.disabled) return;
        if (name === "search") this.toggleSearch();
        else if (name === "new") this.invoke(options.actions["new-note"], options.captureOwner());
        else this.open(name);
      }, { signal: this.abort.signal });
      button.addEventListener("keydown", event => {
        if (name === "new" && options.configureNew && !event.isComposing && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && (event.key === "ArrowDown" || event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) {
          event.preventDefault(); event.stopPropagation(); if (this.current() && !button.disabled) { this.close(false); options.configureNew(); } return;
        }
        if (event.isComposing || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.key !== "ArrowDown" || name === "search" || name === "new") return;
        event.preventDefault(); if (!button.disabled && this.current()) this.open(name, true);
      }, { signal: this.abort.signal });
      if (name === "new" && options.configureNew) button.addEventListener("contextmenu", event => { if (!this.current() || button.disabled) return; event.preventDefault(); event.stopPropagation(); this.close(false); options.configureNew!(); }, { signal: this.abort.signal });
    }
    this.controls.get("views")!.addEventListener("contextmenu", event => {
      if (!this.current()) return; event.preventDefault();
      if (options.openInline) { this.close(false); options.openInline("views", this.controls.get("views")!, false, true); }
      else this.invoke(options.actions["configure-view"], options.captureOwner());
    }, { signal: this.abort.signal });
    this.searchRow = doc.createElement("div"); this.searchRow.className = "bases-search-row"; this.searchRow.dataset.basesSearchRow = ""; this.searchRow.hidden = true;
    const searchContainer = doc.createElement("div"); searchContainer.className = "search-input-container document-search-input";
    options.search.type = "search"; options.search.placeholder = "Find...";
    this.searchCount = doc.createElement("div"); this.searchCount.className = "document-search-count";
    searchContainer.append(options.search, this.searchCount); this.searchRow.append(searchContainer);
    options.search.addEventListener("keydown", event => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || !this.current()) return;
      event.preventDefault(); event.stopPropagation(); this.closeSearch(true);
    }, { signal: this.abort.signal });
    this.adapters = doc.createElement("div"); this.adapters.dataset.basesControlAdapters = ""; this.adapters.hidden = true;
    this.adapters.append(options.views, options.grouping, ...Object.values(options.actions));
    options.container.append(this.header, this.searchRow, this.adapters);
    const Observer = doc.defaultView?.MutationObserver;
    this.adapterObserver = Observer ? new Observer(() => this.syncActions()) : null;
    this.adapterObserver?.observe(this.adapters, { attributes: true, attributeFilter: ["disabled"], subtree: true });
    this.syncActions();
  }

  private current(): boolean { return !this.disposed && this.header.isConnected && this.header.ownerDocument === this.document && this.options.captureOwner()(); }

  syncActions(): void {
    if (this.disposed) return;
    const { actions } = this.options;
    const disabled: Record<Control, boolean> = { views: this.options.views.disabled, results: this.options.views.disabled,
      sort: actions["configure-view"].disabled, group: this.options.grouping.disabled, filter: actions.filters.disabled,
      properties: actions["configure-view"].disabled, search: this.options.views.disabled, new: actions["new-note"].disabled };
    for (const [name, button] of this.controls) button.disabled = disabled[name];
    if (this.newSettingsButton) this.newSettingsButton.disabled = actions["configure-view"].disabled;
    if (this.popup && (!this.popup.current() || this.popup.anchor.disabled)) this.close(false);
  }

  synchronize(state: ControlState): void {
    this.labels.get("views")!.textContent = state.name || "Views";
    const views = this.controls.get("views")!, symbol = views.querySelector(".text-button-icon")!; symbol.replaceChildren(icon(viewIcon(state.type)));
    views.title = state.name || "Views"; views.setAttribute("aria-label", "Views: " + (state.name || "Views"));
    this.controls.get("sort")!.classList.toggle("is-active", state.sort > 0);
    this.controls.get("group")!.classList.toggle("is-active", state.grouped);
    this.controls.get("filter")!.classList.toggle("is-active", state.filtered);
    if (this.popup && !this.popup.current()) this.close(false);
    if (this.options.search.value) this.searchRow.hidden = false;
    this.controls.get("search")!.classList.toggle("is-active", !this.searchRow.hidden);
    this.syncActions();
  }

  results(shown: number, matched: number, detail: string): void {
    const label = shown + (shown === 1 ? " result" : " results"), button = this.controls.get("results")!;
    this.labels.get("results")!.textContent = label; button.title = detail; button.setAttribute("aria-label", label + ". Results and export");
    button.classList.toggle("is-active", shown < matched); this.searchCount.textContent = label; this.syncActions();
  }

  private toggleSearch(): void {
    this.close(false);
    if (!this.searchRow.hidden) { this.closeSearch(true); return; }
    this.searchRow.hidden = false; this.controls.get("search")!.classList.add("is-active");
    this.options.search.focus({ preventScroll: true }); this.options.search.select();
  }

  private closeSearch(focus: boolean): void {
    const current = this.current(); this.searchRow.hidden = true; this.controls.get("search")!.classList.remove("is-active");
    if (current && this.options.search.value) { this.options.search.value = ""; this.options.clearSearch(); }
    if (focus && current && this.document.activeElement === this.options.search) this.controls.get("search")!.focus({ preventScroll: true });
  }

  private invoke(button: HTMLButtonElement, current: () => boolean): void {
    if (this.current() && current() && !button.disabled && this.adapters.contains(button)) this.options.activate(button);
  }

  private open(kind: Control, keyboard = false): void {
    const anchor = this.controls.get(kind)!;
    if (kind !== "search" && kind !== "new" && this.options.openInline) {
      if (!this.current() || anchor.disabled) return;
      this.close(false); this.options.openInline(kind, anchor, keyboard); return;
    }
    if (this.popup?.kind === kind) { this.close(true); return; }
    this.close(false);
    const current = this.options.captureOwner(); if (!this.current() || !current() || anchor.disabled) return;
    const element = this.document.createElement("div"); element.className = "menu bases-toolbar-menu bases-toolbar-menu-container"; element.dataset.basesMenu = kind; element.setAttribute("role", "menu"); element.setAttribute("aria-label", anchor.title); element.tabIndex = -1;
    element.dataset.basesMenuOwner = this.options.container.dataset.basesView;
    const abort = new AbortController(), popup: Popup = { kind, element, anchor, current, abort, observer: null };
    this.popup = popup; anchor.setAttribute("aria-expanded", "true"); anchor.classList.add("has-active-menu");
    const rows: HTMLButtonElement[] = [], activations = new WeakMap<HTMLButtonElement, () => void>();
    const add = (label: string, callback: () => void, disabled = false, glyph?: string, checked?: boolean): HTMLButtonElement => {
      const row = this.document.createElement("button"); row.type = "button"; row.className = "menu-item bases-toolbar-menu-item"; row.disabled = disabled; row.tabIndex = -1;
      row.setAttribute("role", checked === undefined ? "menuitem" : "menuitemradio"); if (checked !== undefined) { row.setAttribute("aria-checked", String(checked)); row.classList.toggle("is-checked", checked); }
      const symbol = this.document.createElement("span"); symbol.className = "menu-item-icon"; if (glyph) symbol.append(icon(glyph));
      const title = this.document.createElement("span"); title.className = "menu-item-title"; title.textContent = label; row.append(symbol, title); element.append(row); rows.push(row);
      const activate = (): void => { if (this.popup !== popup || row.disabled || !current() || !this.current()) return; this.close(true); if (current() && this.current()) callback(); };
      activations.set(row, activate); row.addEventListener("click", activate, { signal: abort.signal });
      return row;
    };
    const separator = (): void => { const line = this.document.createElement("div"); line.className = "menu-separator"; line.setAttribute("role", "separator"); element.append(line); };
    const action = (name: Action, label = this.options.actions[name].textContent ?? name, glyph?: string): void => {
      const button = this.options.actions[name]; const row = add(label, () => this.invoke(button, current), button.disabled, glyph); row.dataset.basesAction = name;
    };
    let search: HTMLInputElement | null = null;
    if (kind === "views") {
      search = this.document.createElement("input"); search.type = "search"; search.placeholder = "Search..."; search.setAttribute("aria-label", "Search base views"); search.dataset.basesMenuSearch = ""; element.append(search);
      const choices: HTMLButtonElement[] = [];
      for (const option of Array.from(this.options.views.options)) {
        const row = add(option.textContent ?? option.value, () => this.options.selectView(option.value), this.options.views.disabled, undefined, option.value === this.options.views.value);
        row.dataset.basesViewChoice = option.value; choices.push(row);
      }
      search.addEventListener("input", () => { const text = search!.value.toLocaleLowerCase(); for (const row of choices) row.hidden = !row.textContent?.toLocaleLowerCase().includes(text); }, { signal: abort.signal });
      separator(); action("manage-views", "Add or manage views…", "lucide-plus"); action("configure-view", "Configure view…", "lucide-settings");
      separator(); action("source", undefined, "lucide-code"); action("refresh", undefined, "lucide-refresh-cw"); action("reload", undefined, "lucide-rotate-ccw");
    } else if (kind === "results") {
      action("configure-view", "Limit number of results…", "lucide-list-end"); action("export", undefined, "lucide-file-down");
    } else if (kind === "group") {
      for (const option of Array.from(this.options.grouping.options)) {
        const row = add(option.textContent ?? option.value, () => this.options.group(option.value), this.options.grouping.disabled, undefined, option.value === this.options.grouping.value);
        row.dataset.basesGroupChoice = option.value;
      }
      separator(); action("group-order", undefined, "lucide-list-ordered");
    } else if (kind === "filter") action("filters", undefined, "lucide-list-filter");
    else if (kind === "sort") {
      for (const button of this.options.sortActions()) {
        const property = button.dataset.basesSort, row = add(button.title || button.textContent || "Sort", () => { if (current() && button.isConnected && !button.disabled) this.options.activate(button); }, button.disabled, "lucide-arrow-up-down");
        row.dataset.basesSortChoice = property;
      }
      if (rows.length) separator(); action("configure-view", "Configure sorting…", "lucide-settings");
    } else if (kind === "properties") {
      action("configure-view", "Configure properties…", "list"); action("formulas-labels"); action("manage-summaries"); action("table-presentation");
      const extra = this.options.propertyActions(); if (extra.length) separator();
      for (const button of extra) {
        const row = add(button.getAttribute("aria-label") || button.textContent || "Property action", () => { if (current() && button.isConnected && !button.disabled) this.options.activate(button); }, button.disabled);
        if (button.dataset.basesAction) row.dataset.basesAction = button.dataset.basesAction;
        if (button.dataset.basesSummarize) row.dataset.basesSummaryChoice = button.dataset.basesSummarize;
      }
    }
    element.addEventListener("keydown", event => {
      if (event.isComposing || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); this.close(true); return; }
      const available = rows.filter(row => !row.disabled && !row.hidden);
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault(); const at = available.indexOf(this.document.activeElement as HTMLButtonElement), length = available.length;
        const next = event.key === "Home" ? 0 : event.key === "End" ? length - 1 : event.key === "ArrowDown" ? (at + 1) % length : (at < 0 ? length - 1 : (at + length - 1) % length);
        available[next]?.focus({ preventScroll: true });
      } else if (event.key === "Enter" && event.target === search) { event.preventDefault(); if (available[0]) activations.get(available[0])?.(); }
    }, { signal: abort.signal });
    const outside = (event: Event): void => { const target = event.target as Node | null; if (target && !element.contains(target) && !anchor.contains(target)) this.close(false); };
    this.document.addEventListener("pointerdown", outside, { capture: true, signal: abort.signal });
    this.document.addEventListener("focusin", outside, { capture: true, signal: abort.signal });
    const win = this.document.defaultView;
    win?.addEventListener("blur", () => this.close(false), { signal: abort.signal }); win?.addEventListener("resize", () => this.close(false), { signal: abort.signal });
    const Observer = win?.MutationObserver;
    if (Observer) { popup.observer = new Observer(() => { if (!this.current() || !current()) this.close(false); }); popup.observer.observe(this.document.body, { childList: true, subtree: true }); }
    this.document.body.append(element);
    const bounds = anchor.getBoundingClientRect(), width = element.getBoundingClientRect().width;
    Object.assign(element.style, { position: "fixed", left: Math.max(8, Math.min(bounds.left, (win?.innerWidth ?? 800) - width - 8)) + "px", top: Math.max(8, Math.min(bounds.bottom, (win?.innerHeight ?? 600) - element.getBoundingClientRect().height - 8)) + "px", maxHeight: Math.max(32, (win?.innerHeight ?? 600) - 16) + "px" });
    if (search) search.focus({ preventScroll: true }); else if (keyboard) rows.find(row => !row.disabled)?.focus({ preventScroll: true }); else element.focus({ preventScroll: true });
  }

  close(restoreFocus: boolean): void {
    const popup = this.popup; if (!popup) return;
    this.popup = null; popup.abort.abort(); popup.observer?.disconnect();
    const focused = this.document.activeElement, restore = restoreFocus && popup.current() && this.current() && (focused === popup.element || popup.element.contains(focused));
    popup.element.remove(); popup.anchor.classList.remove("has-active-menu"); popup.anchor.setAttribute("aria-expanded", "false");
    if (restore && popup.anchor.checkVisibility() && !popup.anchor.disabled) popup.anchor.focus({ preventScroll: true });
  }

  reset(): void { this.close(false); this.searchRow.hidden = true; this.controls.get("search")!.classList.remove("is-active"); this.labels.get("results")!.textContent = "Results"; this.searchCount.textContent = ""; this.syncActions(); }
  dispose(): void { if (this.disposed) return; this.close(false); this.abort.abort(); this.adapterObserver?.disconnect(); this.disposed = true; }
}
