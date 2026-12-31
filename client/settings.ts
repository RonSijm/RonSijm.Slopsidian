import type { App } from "./app";
import type { PluginManifest } from "./contracts";
import { reportError } from "./dom";
import { Setting, SearchComponent, ExtraButtonComponent, SecretComponent } from "./ui";
import { TFile, TFolder, type TAbstractFile } from "./vault";

type Predicate = boolean | (() => boolean);
interface ControlBase<T> { key: string; defaultValue?: T; disabled?: Predicate; validate?: (value: T) => string | void | Promise<string | void> }
type StringControl = ControlBase<string> & { type: "text" | "textarea" | "file" | "folder" | "secret"; placeholder?: string; rows?: number; includeRoot?: boolean; filter?: (file: TAbstractFile) => boolean };
type NumberControl = ControlBase<number> & { type: "number" | "slider"; min?: number; max?: number; step?: number | "any"; displayFormat?: (value: number) => string; resetValue?: number; resetTooltip?: string };
type SettingControl = StringControl | NumberControl | (ControlBase<boolean> & { type: "toggle" }) | (ControlBase<string> & { type: "dropdown"; options: Record<string, string> }) | (ControlBase<string> & { type: "color" });
interface SettingBase { name: string; desc?: string | DocumentFragment; visible?: Predicate; searchable?: Predicate; aliases?: string[] }
interface SettingDefinition extends SettingBase {
  type?: never;
  control?: SettingControl;
  disabled?: Predicate;
  render?: (setting: Setting, group: SettingGroup) => unknown;
  action?: (element: HTMLElement, index: number) => unknown;
}
interface SettingDefinitionPage extends SettingBase {
  type: "page";
  items?: SettingDefinitionItem[];
  page?: () => SettingPage;
  displayValue?: string | (() => string);
  status?: "warning" | null | (() => "warning" | null);
}
interface SettingDefinitionGroup {
  type: "group" | "list";
  heading?: string;
  cls?: string;
  visible?: Predicate;
  items?: SettingDefinitionItem[];
  extraButtons?: ((component: ExtraButtonComponent) => unknown)[];
  search?: { placeholder?: string; match: (definition: SettingDefinition, query: string) => boolean };
  emptyState?: string | DocumentFragment;
  onDelete?: (index: number) => unknown;
  onReorder?: (oldIndex: number, newIndex: number) => unknown;
  addItem?: { name: string; action: (element: HTMLElement) => unknown };
}
export type SettingDefinitionItem = SettingDefinition | SettingDefinitionPage | SettingDefinitionGroup;
type BoundComponent<T> = { setValue(value: T): unknown; onChange(callback: (value: T) => unknown): unknown };

function isGroup(item: SettingDefinitionItem): item is SettingDefinitionGroup {
  return item.type === "group" || item.type === "list";
}

function evaluate(predicate: Predicate | undefined, fallback: boolean): boolean {
  return typeof predicate === "function" ? predicate() : predicate ?? fallback;
}

interface QueryRouteNode { definition: SettingDefinitionItem; type: "page" | "group" | "list"; label: string; cls: string; searchableGroup: boolean }
interface QueryRouteIndex { nodes: Map<string, QueryRouteNode>; occurrences: Map<SettingDefinitionItem, number[][]> }

/** Snapshot routes before callers can reorder their retained metadata in place. */
function indexQueryRoutes(items: SettingDefinitionItem[]): QueryRouteIndex | null {
  try { return collectQueryRoutes(items); }
  catch { return null; } // Optional inactive plugin metadata must not break the visible page.
}

function collectQueryRoutes(items: SettingDefinitionItem[]): QueryRouteIndex | null {
  const nodes = new Map<string, QueryRouteNode>(), occurrences = new Map<SettingDefinitionItem, number[][]>();
  const stack = [{ items, index: 0, path: [] as number[], ancestors: new Set<SettingDefinitionItem>() }];
  let visited = 0;
  while (stack.length) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.items.length) { stack.pop(); continue; }
    // Exceptional plugin metadata must not turn a UI-state remap into an
    // unbounded walk. No storage is read or written by this index.
    if (++visited > 50_000 || stack.length > 128) { return null; }
    const index = frame.index++, definition = frame.items[index];
    if (!definition || typeof definition !== "object" || !(definition.type === "page" || isGroup(definition))) { continue; }
    const path = [...frame.path, index], key = path.join("/");
    nodes.set(key, { definition, type: definition.type, label: definition.type === "page" ? definition.name : definition.heading ?? "",
      cls: isGroup(definition) ? definition.cls ?? "" : "", searchableGroup: isGroup(definition) && Boolean(definition.search) });
    const positions = occurrences.get(definition) ?? []; positions.push(path); occurrences.set(definition, positions);
    if (Array.isArray(definition.items) && !frame.ancestors.has(definition)) {
      const ancestors = new Set(frame.ancestors); ancestors.add(definition);
      stack.push({ items: definition.items, index: 0, path, ancestors });
    }
  }
  return { nodes, occurrences };
}

function pathContains(parent: readonly number[], path: readonly number[]): boolean {
  return parent.length <= path.length && parent.every((part, index) => part === path[index]);
}

function queryContextMatches(previous: QueryRouteIndex, next: QueryRouteIndex, before: readonly number[], after: readonly number[], beforeStart = 0, afterStart = 0, owned = false): boolean {
  if (before.length - beforeStart !== after.length - afterStart) { return false; }
  for (let offset = 1; offset <= before.length - beforeStart; offset++) {
    const oldNode = previous.nodes.get(before.slice(0, beforeStart + offset).join("/")), newNode = next.nodes.get(after.slice(0, afterStart + offset).join("/"));
    if (!oldNode || !newNode) { return false; }
    if (oldNode.definition === newNode.definition) { continue; }
    // A known sibling cannot be treated as a fresh replacement just because
    // its labels and its final shared descendant happen to match.
    if (previous.occurrences.has(newNode.definition) || !owned && next.occurrences.has(oldNode.definition)
      || oldNode.type !== newNode.type || oldNode.label !== newNode.label || oldNode.cls !== newNode.cls) { return false; }
  }
  return true;
}

function freshQueryOwner(previous: QueryRouteIndex, next: QueryRouteIndex, path: readonly number[]): number[] | null {
  for (let depth = path.length - 1; depth > 0; depth--) {
    const ancestor = previous.nodes.get(path.slice(0, depth).join("/"));
    if (!ancestor || previous.occurrences.get(ancestor.definition)?.length !== 1) { continue; }
    const positions = next.occurrences.get(ancestor.definition) ?? [];
    if (positions.length > 1) { continue; }
    if (positions.length === 1) {
      const candidate = [...positions[0], ...path.slice(depth)];
      return queryContextMatches(previous, next, path, candidate, depth, positions[0].length, true) ? candidate : null;
    }
  }
  return queryContextMatches(previous, next, path, path) ? [...path] : null;
}

function retainedQueryRoute(previous: QueryRouteIndex, next: QueryRouteIndex, path: readonly number[], definition: SettingDefinitionItem): number[] | null | undefined {
  const oldPositions = previous.occurrences.get(definition) ?? [], newPositions = next.occurrences.get(definition) ?? [];
  for (let depth = path.length; depth > 0; depth--) {
    const oldPrefix = path.slice(0, depth), ancestor = previous.nodes.get(oldPrefix.join("/"));
    if (!ancestor) { continue; }
    const oldAncestors = previous.occurrences.get(ancestor.definition) ?? [], newAncestors = next.occurrences.get(ancestor.definition) ?? [];
    if (oldAncestors.length !== 1) { continue; }
    if (newAncestors.length !== 1) {
      if (newAncestors.length) { continue; }
      const replacement = freshQueryOwner(previous, next, oldPrefix);
      if (!replacement) { return null; }
      const candidate = [...replacement, ...path.slice(depth)];
      return queryContextMatches(previous, next, path, candidate, depth, replacement.length, true) ? candidate : null;
    }
    const oldMatches = oldPositions.filter(position => pathContains(oldPrefix, position));
    const newMatches = newPositions.filter(position => pathContains(newAncestors[0], position));
    if (oldMatches.length === 1 && newMatches.length === 1) { return newMatches[0]; }
    const candidate = [...newAncestors[0], ...path.slice(depth)];
    return queryContextMatches(previous, next, path, candidate, depth, newAncestors[0].length, true) ? candidate : null;
  }
  if (next.nodes.has(path.join("/"))) { return queryContextMatches(previous, next, path, path) ? [...path] : null; }
  return newPositions.length ? null : undefined;
}

export class SettingGroup {
  readonly rootEl = document.createElement("div");
  readonly headerEl = document.createElement("div");
  readonly listEl = document.createElement("div");
  private readonly headingEl = document.createElement("div");

  constructor(containerEl: HTMLElement) {
    this.rootEl.className = "setting-group";
    this.headerEl.className = "setting-group-header";
    this.headingEl.className = "setting-group-heading";
    this.headingEl.setAttribute("role", "heading");
    this.headingEl.setAttribute("aria-level", "3");
    this.listEl.className = "setting-group-items";
    this.headerEl.appendChild(this.headingEl);
    this.rootEl.append(this.headerEl, this.listEl);
    containerEl.appendChild(this.rootEl);
  }

  setHeading(text: string | DocumentFragment): this { this.headingEl.replaceChildren(text); return this; }
  addClass(...classes: string[]): this { this.rootEl.classList.add(...classes); return this; }
  addSetting(callback: (setting: Setting) => unknown): this { callback(new Setting(this.listEl)); return this; }
  addSearch(callback: (component: SearchComponent) => unknown): this { callback(new SearchComponent(this.headerEl)); return this; }
  addExtraButton(callback: (component: ExtraButtonComponent) => unknown): this { callback(new ExtraButtonComponent(this.headerEl)); return this; }
}

export abstract class SettingPage {
  readonly rootEl = document.createElement("div");
  readonly titlebarEl = document.createElement("div");
  readonly containerEl = document.createElement("div");
  title = "";

  constructor() {
    this.rootEl.className = "setting-page";
    this.titlebarEl.className = "setting-page-titlebar";
    this.containerEl.className = "setting-page-content";
    this.rootEl.append(this.titlebarEl, this.containerEl);
  }

  abstract display(): void | Promise<void>;
  hide(): void { this.rootEl.remove(); }
}

export class SettingTab {
  readonly containerEl = document.createElement("div");
  icon = "";
  settingItems: SettingDefinitionItem[] = [];
  private displayed = false;
  private closing = false;
  private epoch = 0;
  private readonly cleanups: (() => unknown)[] = [];
  private readonly domState: (() => void)[] = [];
  private readonly pending = new Set<Promise<unknown>>();
  private readonly queries = new Map<string, string>();
  private queryRoutes: QueryRouteIndex | null = null;
  private readonly pages: { definition?: SettingDefinitionPage; path?: number[]; instance?: SettingPage }[] = [];
  private readonly listTokens = new WeakMap<SettingDefinitionGroup, string>();
  private renderedDefinitions = new Map<string, HTMLElement>();
  private renderedFilters = new Map<string, () => boolean>();

  constructor(readonly app: App) {}

  getSettingDefinitions(): SettingDefinitionItem[] { return []; }
  /** Metadata only. Searching an active tab must not recreate controls or discard a draft. */
  getSearchDefinitions(): readonly SettingDefinitionItem[] { return this.displayed ? this.settingItems : this.getSettingDefinitions(); }
  getControlValue(key: string): unknown { return this.app.vault.getConfig(key); }
  async setControlValue(key: string, value: unknown): Promise<void> {
    await this.app.configuration.update("app", data => {
      Object.defineProperty(data, key, { configurable: true, enumerable: true, writable: true, value });
    });
  }

  update(): void {
    const items = this.getSettingDefinitions();
    if (!Array.isArray(items)) { throw new Error("Setting definitions must be an array."); }
    const routes = indexQueryRoutes(items);
    this.remapQueries(routes);
    this.remapQueryPages(routes);
    this.queryRoutes = routes;
    this.settingItems = items;
    if (this.displayed) { this.renderCurrent(); }
  }

  refreshDomState(): void { this.domState.forEach(update => update()); }

  private remapQueries(next: QueryRouteIndex | null): void {
    if (!this.queries.size) { return; }
    const previous = this.queryRoutes;
    if (!previous || !next) { this.queries.clear(); return; }
    const proposals = new Map<string, { query: string; identity: boolean }[]>();
    const propose = (key: string, query: string, identity: boolean): void => {
      if (!next.nodes.get(key)?.searchableGroup) { return; }
      const values = proposals.get(key) ?? []; values.push({ query, identity }); proposals.set(key, values);
    };
    for (const [key, query] of this.queries) {
      const owner = previous.nodes.get(key);
      if (!owner?.searchableGroup) { continue; }
      const path = key.split("/").map(Number), newPositions = next.occurrences.get(owner.definition) ?? [];
      // A retained group or a unique retained ancestor identifies the owner
      // even when sibling scopes swap. Shared occurrences require that exact
      // ancestor context to contain only one matching group on each side.
      const destination = retainedQueryRoute(previous, next, path, owner.definition);
      if (destination === null) { continue; }
      if (destination) { propose(destination.join("/"), query, true); continue; }
      if (newPositions.length) { continue; } // A retained owner elsewhere cannot lend its query to a replacement.
      if (queryContextMatches(previous, next, path, path)) { propose(key, query, false); }
    }
    // Resolve every destination before publishing any key. A proven retained
    // owner wins over a removed sibling's stale route; ambiguous collisions
    // retire their local filter rather than overwrite or leak another query.
    this.queries.clear();
    for (const [key, values] of proposals) {
      const owned = values.filter(value => value.identity), candidates = owned.length ? owned : values;
      if (candidates.length === 1) { this.queries.set(key, candidates[0].query); }
    }
  }

  private remapQueryPages(next: QueryRouteIndex | null): void {
    const previous = this.queryRoutes;
    if (!previous || !next) { return; }
    let oldParent: number[] = [], newParent: number[] = [];
    for (let index = 0; index < this.pages.length; index++) {
      const entry = this.pages[index];
      if (!entry.path || !entry.definition) { continue; }
      const oldPath = [...oldParent, ...entry.path], destination = retainedQueryRoute(previous, next, oldPath, entry.definition);
      if (destination === null) { this.pages.splice(index).forEach(page => page.instance?.hide()); break; }
      if (destination && pathContains(newParent, destination)) { entry.path = destination.slice(newParent.length); }
      oldParent = oldPath; newParent = [...newParent, ...entry.path];
    }
  }

  display(): void | Promise<void> { this.update(); }
  hide(): void {}

  async showSettings(): Promise<void> {
    this.displayed = true;
    this.update();
    if (!this.settingItems.length) { await this.display(); }
  }

  async closeSettings(): Promise<void> {
    this.closing = true;
    try {
      await this.whenIdle();
      const displayed = this.displayed;
      this.displayed = false;
      this.epoch++;
      this.disposeRendered();
      for (const entry of this.pages.reverse()) { entry.instance?.hide(); }
      this.pages.length = 0;
      if (displayed) { await this.hide(); }
      this.containerEl.remove();
      await this.whenIdle();
    } finally { this.closing = false; }
  }

  async whenIdle(): Promise<void> {
    while (this.pending.size) { await Promise.all(this.pending); }
  }

  async openPage(page: SettingPage): Promise<void> {
    if (!this.displayed || this.closing || this.app.changingVault) { throw new Error("Open a ready settings tab before opening a settings page."); }
    this.pages.push({ instance: page });
    this.renderCurrent();
    this.focusPageTitle();
  }

  navigateToPagePath(path: readonly string[]): void {
    if (!this.displayed || this.closing || this.app.changingVault) { throw new Error("Open a ready settings tab before navigating."); }
    this.pages.reverse().forEach(entry => entry.instance?.hide());
    this.pages.length = 0;
    let items = this.settingItems;
    for (const name of path) {
      const definition = this.findPage(items, name);
      if (!definition) { throw new Error(`The settings page does not exist: ${name}`); }
      this.pages.push(this.pageEntry(items, definition));
      items = definition.items ?? [];
    }
    this.renderCurrent();
    this.focusPageTitle();
  }

  /** Resolve the current definition by its complete array path, then target that exact row. */
  navigateToDefinition(path: readonly number[], expected?: SettingDefinitionItem | null): boolean {
    if (!this.displayed || this.closing || this.app.changingVault || !this.containerEl.isConnected || !path.length || path.length > 128) { return false; }
    let items = this.settingItems;
    let definition: SettingDefinitionItem | undefined;
    const pages: { definition: SettingDefinitionPage; path: number[] }[] = [];
    const filters: string[] = [];
    let pageStart = 0;
    for (let index = 0; index < path.length; index++) {
      const position = path[index];
      if (!Number.isSafeInteger(position) || position < 0 || position >= items.length) { return false; }
      definition = items[position];
      if (!evaluate(definition.visible, true) || "searchable" in definition && !evaluate(definition.searchable, true)) { return false; }
      if (index < path.length - 1) {
        if (definition.type === "page") { pages.push({ definition, path: path.slice(pageStart, index + 1) }); pageStart = index + 1; }
        if (isGroup(definition)) { filters.push(path.slice(0, index + 1).join("/")); }
        if (!(definition.type === "page" || isGroup(definition))) { return false; }
        items = definition.items ?? [];
      }
    }
    if (!definition || isGroup(definition)) { return false; }
    // Built-ins may recreate their declarative objects on open. Revalidate the
    // stable route and semantic control identity, never a matching DOM string.
    if (expected && (isGroup(expected) || expected.name !== definition.name || expected.type !== definition.type
      || (!expected.type && !definition.type && expected.control?.key !== definition.control?.key))) { return false; }
    if (definition.type === "page") { pages.push({ definition, path: path.slice(pageStart) }); }
    const same = this.pages.length === pages.length && this.pages.every((entry, index) => entry.definition === pages[index].definition
      && entry.path?.join("/") === pages[index].path.join("/"));
    if (!same) {
      this.pages.reverse().forEach(entry => entry.instance?.hide()); this.pages.length = 0;
      let current = this.settingItems;
      for (const page of pages) { this.pages.push(this.pageEntry(current, page.definition, page.path)); current = page.definition.items ?? []; }
      this.renderCurrent();
    }
    // A global result is not an edit to the current form. Reveal its exact row
    // through the locally filtered ancestors without rebuilding any controls.
    let revealed = false;
    for (const filter of filters) { revealed = (this.renderedFilters.get(filter)?.() ?? false) || revealed; }
    if (revealed) { this.refreshDomState(); }
    const row = definition.type === "page" ? this.containerEl.querySelector<HTMLElement>(".setting-page-titlebar") : this.renderedDefinitions.get(path.join("/"));
    if (!row || !row.isConnected || row.hidden || row.closest("[hidden],[inert]")) { return false; }
    row.scrollIntoView({ block: "center", behavior: "instant" });
    const focus = [...row.querySelectorAll<HTMLElement>('input:not(:disabled),textarea:not(:disabled),select:not(:disabled),button:not(:disabled),[tabindex="0"]')]
      .find(element => !element.matches(":disabled") && element.getAttribute("aria-disabled") !== "true" && !element.closest("[hidden],[inert]")
        && element.getAttribute("type") !== "hidden" && (element as HTMLInputElement).type !== "hidden") ?? row;
    if (!focus.hasAttribute("tabindex") && focus === row) { focus.tabIndex = -1; }
    focus.focus({ preventScroll: true });
    row.classList.add("settings-search-highlight");
    const win = row.ownerDocument.defaultView ?? window;
    const timer = win.setTimeout(() => row.classList.remove("settings-search-highlight"), 1800);
    this.cleanups.push(() => { win.clearTimeout(timer); row.classList.remove("settings-search-highlight"); });
    return true;
  }

  closePage(): void {
    const entry = this.pages.pop();
    if (!entry) { throw new Error("There is no settings sub-page to close."); }
    entry.instance?.hide();
    this.renderCurrent();
    const row = entry.path ? this.renderedDefinitions.get([...this.pages.flatMap(page => page.path ?? []), ...entry.path].join("/")) : undefined;
    if (row?.isConnected && !row.closest("[hidden],[inert]")) { row.focus({ preventScroll: true }); row.scrollIntoView({ block: "nearest" }); }
    else { this.focusPageTitle(); }
  }

  private focusPageTitle(): void {
    this.containerEl.querySelector<HTMLElement>(".setting-page-titlebar")?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }

  private track<T>(operation: Promise<T>): Promise<T> {
    this.pending.add(operation);
    const remove = (): void => { this.pending.delete(operation); };
    operation.then(remove, remove);
    return operation;
  }

  private disposeRendered(): void {
    this.renderedDefinitions = new Map();
    this.renderedFilters = new Map();
    this.domState.length = 0;
    for (const cleanup of this.cleanups.reverse()) {
      try {
        const result = cleanup();
        if (result instanceof Promise) { this.track(result).catch(reportError); }
      } catch (error) { reportError(error); }
    }
    this.cleanups.length = 0;
  }

  private findPage(items: SettingDefinitionItem[], name: string): SettingDefinitionPage | undefined {
    for (const item of items) {
      if (item.type === "page" && item.name === name) { return item; }
      if (item.type === "group" || item.type === "list") {
        const page = this.findPage(item.items ?? [], name);
        if (page) { return page; }
      }
    }
    return undefined;
  }

  /** A page label is presentation text, so equal labels cannot identify a route. */
  private findPagePath(items: SettingDefinitionItem[], page: SettingDefinitionPage): number[] | undefined {
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      if (item === page) { return [index]; }
      if (isGroup(item)) {
        const nested = this.findPagePath(item.items ?? [], page);
        if (nested) { return [index, ...nested]; }
      }
    }
    return undefined;
  }

  private pageAtPath(items: SettingDefinitionItem[], path: readonly number[]): SettingDefinitionPage | undefined {
    for (let index = 0; index < path.length; index++) {
      const item = items[path[index]];
      if (!item || !evaluate(item.visible, true)) { return undefined; }
      if (index === path.length - 1) { return item.type === "page" ? item : undefined; }
      if (!isGroup(item)) { return undefined; }
      items = item.items ?? [];
    }
    return undefined;
  }

  private pageEntry(items: SettingDefinitionItem[], definition: SettingDefinitionPage, path?: readonly number[]): { definition: SettingDefinitionPage; path?: number[]; instance?: SettingPage } {
    return { definition, path: path ? [...path] : this.findPagePath(items, definition), instance: definition.page?.() };
  }

  private renderCurrent(): void {
    this.epoch++;
    this.disposeRendered();
    let items = this.settingItems;
    for (let index = 0; index < this.pages.length; index++) {
      const entry = this.pages[index];
      if (entry.definition) {
        // Follow a retained definition if it moved. When update() rebuilds the
        // metadata, retain its full array route instead of choosing a sibling
        // with the same display label.
        const path = entry.path && this.pageAtPath(items, entry.path) === entry.definition ? entry.path : this.findPagePath(items, entry.definition) ?? entry.path;
        const definition = path ? this.pageAtPath(items, path) : undefined;
        if (!definition || definition.name !== entry.definition.name) {
          this.pages.splice(index).forEach(page => page.instance?.hide());
          break;
        }
        entry.definition = definition; entry.path = path;
        items = definition.items ?? [];
      }
    }
    const current = this.pages.at(-1);
    if (current?.instance) {
      this.titlebar(current.instance.titlebarEl, current.instance.title || current.definition?.name || "");
      this.containerEl.replaceChildren(current.instance.rootEl);
      this.track(Promise.resolve(current.instance.display())).catch(reportError);
      return;
    }
    this.containerEl.replaceChildren();
    if (current?.definition) {
      const titlebar = document.createElement("div");
      titlebar.className = "setting-page-titlebar";
      this.titlebar(titlebar, current.definition.name);
      this.containerEl.appendChild(titlebar);
    }
    this.renderItems(this.containerEl, items, this.pages.flatMap(page => page.path ?? []));
    this.refreshDomState();
  }

  private titlebar(container: HTMLElement, title: string): void {
    container.replaceChildren();
    const back = document.createElement("button"), heading = document.createElement("h3");
    back.type = "button";
    back.textContent = "Back";
    const close = this.action(() => this.closePage());
    back.addEventListener("click", () => { close().catch(reportError); });
    heading.className = "setting-page-title";
    heading.textContent = title;
    container.append(back, heading);
  }

  private renderItems(container: HTMLElement, items: SettingDefinitionItem[], path: readonly number[], parentGroup?: SettingGroup, visible?: (item: SettingDefinitionItem) => boolean, list?: SettingDefinitionGroup): void {
    let looseGroup = parentGroup;
    items.forEach((definition, index) => {
      if (isGroup(definition)) {
        const group = new SettingGroup(container), route = [...path, index], key = route.join("/");
        if (definition.heading) { group.setHeading(definition.heading); }
        if (definition.cls) { group.addClass(...definition.cls.split(/\s+/).filter(Boolean)); }
        if (definition.type === "list") { group.addClass("mod-list"); }
        this.domState.push(() => { group.rootEl.hidden = !evaluate(definition.visible, true); });
        definition.extraButtons?.forEach(callback => group.addExtraButton(callback));
        let query = this.queries.get(key) ?? "";
        if (definition.search) {
          group.addSearch(component => {
            component.setPlaceholder(definition.search?.placeholder ?? "").setValue(query).onChange(this.action((value: string) => {
              query = value;
              this.queries.set(key, value);
              this.refreshDomState();
            }));
            this.renderedFilters.set(key, () => { if (!query) { return false; } query = ""; this.queries.delete(key); component.setValue(""); return true; });
          });
        }
        const search = definition.search;
        this.renderItems(group.listEl, definition.items ?? [], route, group, item => {
          if (!search || !query || !evaluate("searchable" in item ? item.searchable : undefined, true)) { return true; }
          if (!item.type) { return search.match(item, query); }
          return "name" in item && item.name.toLocaleLowerCase().includes(query.toLocaleLowerCase());
        }, definition.type === "list" ? definition : undefined);
        if (!definition.items?.length && definition.emptyState) {
          const empty = document.createElement("div");
          empty.className = "mod-empty-state";
          const text = definition.emptyState;
          empty.replaceChildren(typeof text === "string" ? text : text.cloneNode(true));
          group.listEl.appendChild(empty);
        }
        if (definition.addItem) {
          const addItem = definition.addItem;
          group.addExtraButton(button => button.setIcon("plus").setTooltip(addItem.name).onClick(this.action(() => addItem.action(button.buttonEl), true)));
        }
        looseGroup = undefined;
        return;
      }
      looseGroup ??= new SettingGroup(container);
      const setting = new Setting(looseGroup.listEl).setName(definition.name);
      this.renderedDefinitions.set([...path, index].join("/"), setting.settingEl);
      if (definition.desc !== undefined) {
        setting.descEl.replaceChildren(typeof definition.desc === "string" ? definition.desc : definition.desc.cloneNode(true));
      }
      this.domState.push(() => {
        setting.setVisibility(evaluate(definition.visible, true) && (visible?.(definition) ?? true));
        // A custom render owns its component state unless the row declares a policy.
        if (!definition.type && (definition.disabled !== undefined || definition.control?.disabled !== undefined)) {
          setting.setDisabled(evaluate(definition.disabled, false) || evaluate(definition.control?.disabled, false));
        }
      });
      if (definition.type === "page") {
        const value = typeof definition.displayValue === "function" ? definition.displayValue() : definition.displayValue;
        if (value) { const label = document.createElement("span"); label.textContent = value; setting.controlEl.appendChild(label); }
        const status = typeof definition.status === "function" ? definition.status() : definition.status;
        if (status === "warning") { setting.settingEl.classList.add("mod-warning"); }
        this.rowAction(setting, this.action(() => {
          const parentLength = this.pages.reduce((length, page) => length + (page.path?.length ?? 0), 0);
          this.pages.push(this.pageEntry(this.pages.at(-1)?.definition?.items ?? this.settingItems, definition, [...path, index].slice(parentLength)));
          this.renderCurrent();
          this.focusPageTitle();
        }), "Open settings page");
      } else if (definition.control) {
        this.renderControl(setting, definition.control);
      } else if (definition.render) {
        const cleanup = definition.render(setting, looseGroup);
        if (typeof cleanup === "function") { this.cleanups.push(() => cleanup()); }
      } else if (definition.action) {
        this.rowAction(setting, this.action(() => definition.action?.(setting.settingEl, index)), "Run setting action");
      }
      if (list?.onDelete) {
        setting.addExtraButton(button => button.setIcon("trash-2").setTooltip("Delete item").onClick(this.action(() => list.onDelete?.(index), true)));
      }
      if (list?.onReorder) { this.reorder(setting, list, index); }
    });
  }

  private rowAction(setting: Setting, action: () => Promise<void>, label: string): void {
    setting.settingEl.tabIndex = 0;
    setting.settingEl.setAttribute("role", "button");
    setting.settingEl.classList.add("is-clickable");
    setting.addExtraButton(button => button.setIcon("chevron-right").setTooltip(label).onClick(action));
    setting.settingEl.addEventListener("click", event => {
      if (setting.settingEl.classList.contains("is-disabled")) { return; }
      if (event.target instanceof Element && !event.target.closest(".setting-item-control")) { action().catch(reportError); }
    });
    setting.settingEl.addEventListener("keydown", event => {
      if (setting.settingEl.classList.contains("is-disabled")) { return; }
      if (event.target === setting.settingEl && ["Enter", " "].includes(event.key)) { event.preventDefault(); action().catch(reportError); }
    });
  }

  private action<T extends unknown[]>(action: (...argumentsList: T) => unknown, update = false): (...argumentsList: T) => Promise<void> {
    const root = this.app.vault.rootPath, epoch = this.epoch;
    return (...argumentsList) => {
      if (this.closing) { return Promise.reject(new Error("The settings page is closing.")); }
      return this.track(Promise.resolve().then(async () => {
        if (!this.displayed || this.app.changingVault || this.app.vault.rootPath !== root || this.epoch !== epoch) { throw new Error("This settings action belongs to an inactive page or vault."); }
        await action(...argumentsList);
        if (update && this.displayed && this.epoch === epoch && this.app.vault.rootPath === root) { this.update(); }
      }));
    };
  }

  private reorder(setting: Setting, list: SettingDefinitionGroup, index: number): void {
    let token = this.listTokens.get(list);
    if (!token) { token = crypto.randomUUID(); this.listTokens.set(list, token); }
    const move = this.action((source: number, target: number) => list.onReorder?.(source, target), true);
    setting.addExtraButton(component => {
      const handle = component.buttonEl;
      component.setIcon("grip-vertical").setTooltip("Drag to reorder; use Up or Down to move");
      handle.draggable = true;
      handle.addEventListener("dragstart", event => {
        event.dataTransfer?.setData("application/x-slopsidian-setting", `${this.epoch}:${token}:${index}`);
      });
      handle.addEventListener("keydown", event => {
        const target = index + (event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0);
        if (target === index) { return; }
        event.preventDefault();
        if (target >= 0 && target < (list.items?.length ?? 0)) { move(index, target).catch(reportError); }
      });
    });
    setting.settingEl.addEventListener("dragover", event => {
      if (event.dataTransfer?.types.includes("application/x-slopsidian-setting")) { event.preventDefault(); }
    });
    setting.settingEl.addEventListener("drop", event => {
      const match = event.dataTransfer?.getData("application/x-slopsidian-setting").match(/^(\d+):([a-f0-9-]{36}):(\d+)$/);
      if (!match || Number(match[1]) !== this.epoch || match[2] !== token) { return; }
      event.preventDefault();
      const source = Number(match[3]);
      if (source !== index && source < (list.items?.length ?? 0)) { move(source, index).catch(reportError); }
    });
  }

  private bind<T>(setting: Setting, control: ControlBase<T>, component: BoundComponent<T>, initial: T): (value: T) => Promise<void> {
    const epoch = this.epoch, root = this.app.vault.rootPath;
    let revision = 0;
    const errorEl = document.createElement("div");
    errorEl.className = "setting-validation-message";
    errorEl.setAttribute("role", "alert");
    errorEl.hidden = true;
    setting.infoEl.appendChild(errorEl);
    const validate = async (value: T, current: number): Promise<boolean> => {
      const message = await control.validate?.(value);
      if (current !== revision) { return false; }
      errorEl.textContent = message ?? "";
      errorEl.hidden = !message;
      return !message;
    };
    component.setValue(initial);
    this.track(validate(initial, revision)).catch(reportError);
    const change = (value: T): Promise<void> => {
      if (this.closing) { throw new Error("The settings page is closing."); }
      const current = ++revision;
      return this.track(Promise.resolve().then(async () => {
        if (!await validate(value, current)) { return; }
        if (!this.displayed || this.app.changingVault || this.epoch !== epoch || this.app.vault.rootPath !== root) {
          throw new Error("This settings control belongs to an inactive page or vault.");
        }
        await this.setControlValue(control.key, value);
        this.refreshDomState();
      }).catch(error => {
        errorEl.textContent = error instanceof Error ? error.message : String(error);
        errorEl.hidden = false;
        throw error;
      }));
    };
    component.onChange(change);
    return change;
  }

  private renderControl(setting: Setting, control: SettingControl): void {
    setting.settingEl.dataset.settingKey = control.key;
    const value = this.getControlValue(control.key) ?? control.defaultValue;
    switch (control.type) {
      case "toggle":
        setting.addToggle(component => this.bind(setting, control, component, Boolean(value)));
        break;
      case "dropdown":
        setting.addDropdown(component => { component.addOptions(control.options); this.bind(setting, control, component, String(value ?? "")); });
        break;
      case "color":
        setting.addColorPicker(component => this.bind(setting, control, component, String(value ?? "#000000")));
        break;
      case "slider":
        setting.addSlider(component => {
          component.setLimits(control.min ?? null, control.max ?? null, control.step ?? 1);
          if (control.displayFormat) { component.getValuePretty = () => control.displayFormat?.(component.getValue()) ?? ""; }
          component.setDynamicTooltip();
          const change = this.bind(setting, control, component, Number(value ?? control.min ?? 0));
          if (control.resetValue !== undefined) {
            const reset = control.resetValue;
            setting.addExtraButton(button => {
              button.setIcon("lucide-rotate-ccw").setTooltip(control.resetTooltip ?? "Restore default").onClick(async () => {
                const previous = component.getValue();
                component.setValue(reset);
                // setValue emits on change; a same-value reset still records an explicit default.
                if (previous === reset) { await change(reset); }
              });
              setting.controlEl.prepend(button.buttonEl);
            });
          }
        });
        break;
      case "number":
        setting.addText(component => {
          const input = component.inputEl;
          input.type = "number";
          for (const [key, bound] of [["min", control.min], ["max", control.max], ["step", control.step]] as const) {
            if (bound !== undefined) { input.setAttribute(key, String(bound)); }
          }
          const numeric: BoundComponent<number> = {
            setValue: number => component.setValue(String(number)),
            onChange: callback => component.onChange(() => callback(Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : control.defaultValue ?? 0)),
          };
          const bounded = { ...control, validate: (number: number) => {
            if (control.min !== undefined && number < control.min) { return `The value must be at least ${control.min}.`; }
            if (control.max !== undefined && number > control.max) { return `The value must be at most ${control.max}.`; }
            return control.validate?.(number);
          } };
          this.bind(setting, bounded, numeric, Number(value ?? 0));
        });
        break;
      case "secret": {
        const component = new SecretComponent(this.app, setting.controlEl);
        this.bind(setting, control, { setValue: id => component.setValue(id), onChange: callback => component.onChange(id => callback(id ?? "")) }, String(value ?? ""));
        break;
      }
      default:
        if (control.type === "textarea") {
          setting.addTextArea(component => {
            if (control.rows !== undefined) { component.inputEl.rows = control.rows; }
            component.setPlaceholder(control.placeholder ?? "");
            this.bind(setting, control, component, String(value ?? ""));
          });
        } else {
          setting.addText(component => {
            component.setPlaceholder(control.placeholder ?? "");
            this.bind(setting, control, component, String(value ?? ""));
            if (control.type === "file" || control.type === "folder") {
              const datalist = document.createElement("datalist");
              datalist.id = `setting-path-${crypto.randomUUID()}`;
              const files = this.app.vault.getAllLoadedFiles().filter(file => control.type === "file" ? file instanceof TFile : file instanceof TFolder && (control.includeRoot || !file.isRoot()));
              for (const file of files) {
                if (control.filter && !control.filter(file)) { continue; }
                const option = document.createElement("option");
                option.value = file.path;
                datalist.appendChild(option);
              }

              component.inputEl.setAttribute("list", datalist.id);
              setting.controlEl.appendChild(datalist);
            }
          });
        }
    }
  }
}

interface SettingsPlugin {
  manifest: PluginManifest;
  settings?: unknown;
  saveSettings?: () => unknown;
  saveData?: (value: unknown) => Promise<void>;
}

export class PluginSettingTab extends SettingTab {
  readonly id: string;
  readonly name: string;

  constructor(app: App, readonly plugin: SettingsPlugin) {
    super(app);
    this.id = plugin.manifest.id;
    this.name = plugin.manifest.name;
    this.containerEl.dataset.pluginId = this.id;
  }

  getControlValue(key: string): unknown {
    const settings = this.plugin.settings;
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) { throw new Error("Override getControlValue for plugins without a settings object."); }
    return Object.hasOwn(settings, key) ? Reflect.get(settings, key) : undefined;
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    const settings = this.plugin.settings;
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) { throw new Error("Override setControlValue for plugins without a settings object."); }
    Object.defineProperty(settings, key, { configurable: true, enumerable: true, writable: true, value });
    if (this.plugin.saveSettings) { await this.plugin.saveSettings(); }
    else if (this.plugin.saveData) { await this.plugin.saveData(settings); }
    else { throw new Error("The plugin has no settings persistence method."); }
  }
}
