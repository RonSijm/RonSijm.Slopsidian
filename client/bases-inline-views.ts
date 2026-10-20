import { parseDocument } from "yaml";
import { BaseDocument, MAX_BASE_LIST_SEPARATOR, baseProperty, type BaseView } from "./bases-model";
import { planBaseInlineLayoutOptions, planBaseInlineViewFields, type BaseInlineLayoutOptionsPatch } from "./bases-inline-plan";
import { MAX_BASE_VIEW_NAME, planBaseViewChange, type BaseViewPlan } from "./bases-view-management";
import { baseInlinePropertyChoices, createBaseInlinePicker, type BaseInlinePicker } from "./bases-inline-sort";
import type { BaseInlinePage, BaseInlinePageHost, BaseInlineSnapshot, BaseInlineCloseReason } from "./bases-inline-types";
import { Menu } from "./menu";
import { icon } from "./icons";

export interface BaseInlineViewsOptions {
  select(name: string): void;
  source(): void;
  refresh(): void;
  reload(): void;
  advanced(action: "manage-views" | "configure-view" | "filters" | "formulas-labels" | "manage-summaries" | "group-order" | "table-presentation"): void;
}
export type BaseViewsPageOptions = BaseInlineViewsOptions;
interface Lineage { name: string; attached: boolean; origin?: Lineage; preview?: { source: string; view: BaseView } }
const identity = (name: string): string => name.normalize("NFKC").toLowerCase();
const viewIcon = (type: string): string => type === "cards" ? "lucide-layout-grid" : type === "list" ? "lucide-list" : "lucide-table";
function currentView(snapshot: BaseInlineSnapshot, name: string): BaseView {
  const view = snapshot.model.views.find(view => view.name === name);
  if (!view) throw new Error("This named view changed. Reopen its current configuration.");
  return view;
}
function unchanged(snapshot: BaseInlineSnapshot): BaseViewPlan {
  return { source: snapshot.source, selected: snapshot.selected, names: snapshot.model.views.map(view => view.name), description: "Keep the current view configuration.", edit: { from: 0, to: 0, insert: "" } };
}
function retainSelection(plan: BaseViewPlan, snapshot: BaseInlineSnapshot): BaseViewPlan { return { ...plan, selected: snapshot.selected }; }
function combinedPlan(source: string, output: string, selected: string, description: string): BaseViewPlan {
  let from = 0, to = source.length, end = output.length;
  while (from < to && from < end && source[from] === output[from]) from++;
  while (to > from && end > from && source[to - 1] === output[end - 1]) { to--; end--; }
  return { source: output, selected, names: new BaseDocument(output).views.map(view => view.name), description, edit: { from, to, insert: output.slice(from, end) } };
}
function uniqueName(snapshot: BaseInlineSnapshot, base: string, reserved: readonly string[] = []): string {
  const names = new Set([...snapshot.model.views.map(view => view.name), ...reserved].map(identity));
  if (!names.has(identity(base))) return base;
  for (let index = 2; index <= 65; index++) {
    const suffix = " " + index, candidate = base.slice(0, MAX_BASE_VIEW_NAME - suffix.length) + suffix;
    if (!names.has(identity(candidate))) return candidate;
  }
  throw new Error("Choose a distinct view name.");
}
function validName(snapshot: BaseInlineSnapshot, value: string, lineage: Lineage, names: ReadonlySet<string>): string {
  if (!value || value.length > MAX_BASE_VIEW_NAME || /[\x00-\x1f\x7f-\x9f\u2028\u2029]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(value)) return "Choose a view name of 1–128 characters without line breaks or control characters.";
  if (snapshot.model.views.some(view => (!lineage.attached || !names.has(view.name)) && identity(view.name) === identity(value))) return "That view name already exists, including Unicode or case-only matches.";
  return "";
}

class ViewsPage implements BaseInlinePage {
  readonly title = "Views";
  constructor(private readonly options: BaseInlineViewsOptions) {}
  render(host: BaseInlinePageHost): void {
    const doc = host.document, root = doc.createElement("div"); root.className = "bases-views-page"; root.dataset.basesInlineViews = "";
    const search = doc.createElement("input"); search.type = "search"; search.className = "search-input mod-raised"; search.placeholder = "Search views..."; search.setAttribute("aria-label", "Search views"); search.dataset.basesInlineViewSearch = "";
    const list = doc.createElement("div"); list.className = "bases-toolbar-items"; list.setAttribute("role", "listbox"); list.setAttribute("aria-label", "Views");
    root.append(search, list); host.contentEl.append(root);
    let highlighted = 0; const rows = new Map<string, HTMLDivElement>(); let visible: string[] = [];
    const current = (): boolean => !host.signal.aborted && root.isConnected && root.checkVisibility() && host.context.current();
    const open = (name: string): void => { if (current() && !host.context.readOnly) { currentView(host.context.snapshot(), name); host.push(baseViewConfigurationPage(name, this.options)); } };
    const add = doc.createElement("div"); add.className = "bases-toolbar-menu-item"; add.tabIndex = 0; add.dataset.basesInlineAddView = ""; add.setAttribute("role", "option"); add.append(icon("lucide-plus"), doc.createTextNode("Add view"));
    const addView = (): void => {
      if (!current() || host.context.readOnly) return;
      const snapshot = host.context.snapshot(), name = uniqueName(snapshot, search.value.trim() || "Table");
      host.push(new ViewConfigurationPage({ name, attached: false }, this.options));
    };
    const highlight = (at: number): void => {
      highlighted = Math.max(0, Math.min(at, visible.length));
      for (const [name, row] of rows) { const active = visible.indexOf(name) === highlighted; row.classList.toggle("is-selected", active); row.setAttribute("aria-selected", String(active)); }
      add.classList.toggle("is-selected", highlighted === visible.length); add.setAttribute("aria-selected", String(highlighted === visible.length));
      (highlighted === visible.length ? add : rows.get(visible[highlighted]))?.scrollIntoView({ block: "nearest" });
    };
    const render = (): void => {
      if (host.signal.aborted || !host.context.current()) return;
      const snapshot = host.context.snapshot(), query = search.value.toLocaleLowerCase(); visible = [];
      const alive = new Set(snapshot.model.views.map(view => view.name));
      for (const [name, row] of rows) if (!alive.has(name)) { row.remove(); rows.delete(name); }
      for (const view of snapshot.model.views) {
        let row = rows.get(view.name);
        if (!row) {
          row = doc.createElement("div"); row.className = "bases-toolbar-menu-item"; row.tabIndex = 0; row.dataset.basesInlineView = view.name; row.setAttribute("role", "option");
          const info = doc.createElement("div"); info.className = "bases-toolbar-menu-item-info"; const glyph = doc.createElement("div"); glyph.className = "bases-toolbar-menu-item-info-icon"; glyph.append(icon(viewIcon(view.type)));
          const name = doc.createElement("div"); name.className = "bases-toolbar-menu-item-name"; name.textContent = view.name; info.append(glyph, name);
          const next = doc.createElement("button"); next.type = "button"; next.className = "clickable-icon bases-toolbar-menu-item-icon"; next.dataset.basesInlineConfigureView = view.name; next.disabled = host.context.readOnly; next.setAttribute("aria-label", "Configure " + view.name); next.append(icon("lucide-chevron-right"));
          next.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); if (row!.checkVisibility()) open(view.name); }, { signal: host.signal });
          row.append(info, next);
          row.addEventListener("click", () => { if (!current() || !row!.checkVisibility()) return; currentView(host.context.snapshot(), view.name); host.close("switch"); this.options.select(view.name); }, { signal: host.signal });
          row.addEventListener("keydown", event => { if (event.target !== row || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return; if (event.key === "ArrowRight") { event.preventDefault(); open(view.name); } else if (event.key === "Enter") { event.preventDefault(); row!.click(); } }, { signal: host.signal });
          rows.set(view.name, row);
        }
        row.firstElementChild?.firstElementChild?.replaceChildren(icon(viewIcon(view.type)));
        row.hidden = Boolean(query && !view.name.toLocaleLowerCase().includes(query)); row.classList.toggle("mod-active", snapshot.selected === view.name); list.append(row); if (!row.hidden) visible.push(view.name);
      }
      add.setAttribute("aria-disabled", String(host.context.readOnly)); add.classList.toggle("is-disabled", host.context.readOnly); add.tabIndex = host.context.readOnly ? -1 : 0;
      list.append(add); highlight(highlighted); host.layout();
    };
    search.addEventListener("input", () => { highlighted = 0; render(); }, { signal: host.signal });
    search.addEventListener("keydown", event => {
      if (!current() || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); highlight((highlighted + (event.key === "ArrowDown" ? 1 : -1) + visible.length + 1) % (visible.length + 1)); }
      else if (event.key === "ArrowRight" && visible[highlighted]) { event.preventDefault(); open(visible[highlighted]); }
      else if (event.key === "Enter") { event.preventDefault(); if (visible[highlighted]) rows.get(visible[highlighted])?.click(); else addView(); }
    }, { signal: host.signal });
    add.addEventListener("click", addView, { signal: host.signal }); add.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing && !event.ctrlKey && !event.metaKey && !event.altKey) { event.preventDefault(); addView(); } }, { signal: host.signal });
    host.watch(update => { if (update.type === "saved" || update.type === "settled") render(); }); render(); search.focus({ preventScroll: true });
  }
}

class ViewConfigurationPage implements BaseInlinePage {
  readonly title = "Configure view";
  private flush: (() => void) | null = null;
  constructor(private readonly lineage: Lineage, private readonly options: BaseInlineViewsOptions) {}
  beforeClose(reason: BaseInlineCloseReason): void { if (reason !== "dispose") this.flush?.(); }
  render(host: BaseInlinePageHost): void {
    const doc = host.document, root = doc.createElement("div"); root.className = "bases-toolbar-menu-form view-config-menu"; root.dataset.basesInlineViewConfiguration = this.lineage.name;
    const header = doc.createElement("div"); header.className = "input-row";
    const name = doc.createElement("input"); name.type = "text"; name.maxLength = MAX_BASE_VIEW_NAME; name.placeholder = "View name"; name.setAttribute("aria-label", "View name"); name.dataset.basesInlineViewName = ""; name.value = this.lineage.name;
    const more = doc.createElement("button"); more.type = "button"; more.className = "clickable-icon"; more.dataset.basesInlineViewMore = ""; more.setAttribute("aria-label", "View options"); more.setAttribute("aria-haspopup", "menu"); more.append(icon("lucide-more-vertical")); header.append(name, more); root.append(header); host.contentEl.append(root);
    const row = (label: string): { row: HTMLDivElement; control: HTMLDivElement } => {
      const element = doc.createElement("div"); element.className = "input-row"; const title = doc.createElement("div"); title.className = "input-row-label"; title.textContent = label;
      const control = doc.createElement("div"); control.className = "input-row-content"; element.append(title, control); return { row: element, control };
    };
    const typeRow = row("Layout"), type = doc.createElement("select"); type.setAttribute("aria-label", "Layout"); type.dataset.basesInlineViewType = "";
    for (const [value, label] of [["table", "Table"], ["list", "List"], ["cards", "Cards"], ["kanban", "Kanban (not implemented)"]]) { const option = doc.createElement("option"); option.value = value; option.textContent = label; option.disabled = value === "kanban"; type.append(option); }
    typeRow.control.append(type); root.append(typeRow.row); const fields = doc.createElement("div"); fields.className = "bases-inline-layout-options"; root.append(fields);
    let composing = false, submittedName = this.lineage.name, nameQueued = false, deleting = false, inputRevision = 0, nameSubmission = 0, layoutType = "", menu: Menu | null = null;
    const ownNames = new Set(this.lineage.attached ? [this.lineage.name] : []);
    const controls = new Map<string, HTMLInputElement | HTMLSelectElement>(), pickers: BaseInlinePicker[] = []; let separatorRow: HTMLDivElement | null = null;
    const owned = (): boolean => !host.signal.aborted && root.isConnected && host.context.current();
    const current = (): boolean => owned() && !host.context.readOnly && root.checkVisibility();
    const snapshotView = (snapshot: BaseInlineSnapshot): BaseView | null => this.lineage.attached ? currentView(snapshot, this.lineage.name)
      : this.lineage.origin ? snapshot.model.views.find(view => view.name === this.lineage.origin!.name) ?? this.lineage.preview?.view ?? null : null;
    const raw = (snapshot: BaseInlineSnapshot, view: BaseView | null): Record<string, unknown> => {
      if (!view) return {};
      const source = !this.lineage.attached && view === this.lineage.preview?.view ? this.lineage.preview.source : snapshot.source;
      const value = parseDocument(source.replace(/^\ufeff/, ""), { intAsBigInt: true }).toJS({ maxAliasCount: 32 }) as { views: Record<string, unknown>[] };
      return value.views[view.index];
    };
    const nameError = (): string => { if (!owned()) return "This base changed. Reopen its controls."; return validName(host.context.snapshot(), name.value.trim(), this.lineage, ownNames); };
    const validateName = (): boolean => { const error = nameError(); name.setAttribute("aria-invalid", String(Boolean(error))); name.title = error; if (error) host.status(error, true); else host.status(""); return !error; };
    const flushName = (): void => {
      if (!owned() || host.context.readOnly || deleting || composing || !validateName()) return;
      const candidate = name.value.trim(); if ((this.lineage.attached || nameQueued) && candidate === submittedName) return;
      const revision = inputRevision; submittedName = candidate; nameQueued = true; const submission = ++nameSubmission;
      host.mutate(snapshot => {
        const old = this.lineage.name;
        let plan: BaseViewPlan;
        if (!this.lineage.attached) {
          plan = this.lineage.origin ? planBaseViewChange(snapshot.source, this.lineage.origin.name, { kind: "duplicate", name: candidate }) : planBaseViewChange(snapshot.source, snapshot.selected, { kind: "add", name: candidate, type: "table" });
          if (this.lineage.origin) {
            let output = plan.source, model = new BaseDocument(output);
            while (model.views.findIndex(view => view.name === candidate) < model.views.length - 1) { output = planBaseViewChange(output, candidate, { kind: "move", direction: 1 }).source; model = new BaseDocument(output); }
            plan = combinedPlan(snapshot.source, output, candidate, "Insert a duplicate view at the end, retaining its layout and opaque data.");
          }
        } else if (old !== candidate) { plan = planBaseViewChange(snapshot.source, old, { kind: "rename", name: candidate }); }
        else { return unchanged(snapshot); }
        ownNames.add(old); ownNames.add(candidate); this.lineage.name = candidate; this.lineage.attached = true; return plan;
      }, () => { if (submission === nameSubmission && revision === inputRevision) { name.value = candidate; name.setAttribute("aria-invalid", "false"); } synchronize(); });
    };
    this.flush = flushName;
    const layoutOption = (key: keyof BaseInlineLayoutOptionsPatch, value: unknown, expectedType: string): void => {
      if (!current()) return; flushName();
      host.mutate(snapshot => {
        const view = currentView(snapshot, this.lineage.name); if (view.type !== expectedType) throw new Error("This layout changed. Reopen its current controls.");
        const values = raw(snapshot, view), prior = values[key];
        if (value === null ? !Object.hasOwn(values, key) : Object.is(prior, value) || typeof prior === "bigint" && typeof value === "number" && Number.isSafeInteger(value) && prior === BigInt(value)) return unchanged(snapshot);
        return retainSelection(planBaseInlineLayoutOptions(snapshot.source, this.lineage.name, { [key]: value }), snapshot);
      });
    };
    const optionSelect = (key: keyof BaseInlineLayoutOptionsPatch, label: string, choices: readonly (readonly [string, string])[], value: string, expectedType: string): void => {
      const item = row(label), select = doc.createElement("select"); select.setAttribute("aria-label", label); select.dataset.basesInlineLayoutOption = key;
      for (const [value, label] of choices) { const option = doc.createElement("option"); option.value = value; option.textContent = label; select.append(option); }
      select.value = value; select.addEventListener("change", () => { if (select.checkVisibility()) layoutOption(key, select.value === "" ? null : select.value, expectedType); }, { signal: host.signal });
      item.control.append(select); fields.append(item.row); controls.set(key, select);
    };
    const optionRange = (key: "cardSize" | "imageAspectRatio", label: string, minimum: string, maximum: string, step: string, value: number): void => {
      const item = row(label), input = doc.createElement("input"); input.type = "range"; input.min = minimum; input.max = maximum; input.step = step; input.value = String(value); input.setAttribute("aria-label", label); input.dataset.basesInlineLayoutOption = key;
      input.addEventListener("input", event => { if (!(event as InputEvent).isComposing && input.checkVisibility()) layoutOption(key, Number(input.value), "cards"); }, { signal: host.signal }); item.control.append(input); fields.append(item.row); controls.set(key, input);
    };
    const displayOptions = (snapshot: BaseInlineSnapshot, view: BaseView | null): void => {
      const nextType = view?.type ?? "table";
      if (layoutType !== nextType) {
        for (const picker of pickers) picker.close(); pickers.length = 0; controls.clear(); fields.replaceChildren(); separatorRow = null; layoutType = nextType;
        if (nextType === "table") optionSelect("rowHeight", "Row height", [["", "Short"], ["medium", "Medium"], ["tall", "Tall"], ["extra", "Extra tall"]], view?.table?.rowHeight ?? "", "table");
        else if (nextType === "cards") {
          optionRange("cardSize", "Card size", "50", "800", "10", view?.cards?.cardSize ?? 200);
          const image = row("Image property"); fields.append(image.row);
          const picker = createBaseInlinePicker(host, image.control, { label: "Image property", placeholder: "Property", value: view?.cards?.image || "", items: () => [{ value: "", display: "None" }, ...baseInlinePropertyChoices(host).filter(choice => { const value = baseProperty(choice.value); return value.kind !== "file" || value.name === "file"; })], select: value => layoutOption("image", value || null, "cards") }); pickers.push(picker);
          optionSelect("imageFit", "Image fit", [["", "Cover"], ["contain", "Contain"]], view?.cards?.imageFit ?? "", "cards"); optionRange("imageAspectRatio", "Image aspect ratio", "0.25", "2.5", "0.05", view?.cards?.imageAspectRatio ?? 1);
        } else if (nextType === "list") {
          optionSelect("markers", "Markers", [["bullet", "Bullet"], ["number", "Number"], ["none", "None"]], view?.list?.markers ?? "bullet", "list");
          const indent = row("Indent properties"), toggle = doc.createElement("input"), toggleContainer = doc.createElement("label");
          toggle.type = "checkbox"; toggle.checked = view?.list?.indentProperties ?? false; toggle.setAttribute("aria-label", "Indent properties"); toggle.dataset.basesInlineLayoutOption = "indentProperties";
          toggleContainer.className = "checkbox-container"; toggleContainer.classList.toggle("is-enabled", toggle.checked); toggleContainer.classList.toggle("is-disabled", host.context.readOnly); toggleContainer.append(toggle);
          toggle.addEventListener("change", () => { toggleContainer.classList.toggle("is-enabled", toggle.checked); if (toggle.checkVisibility()) { layoutOption("indentProperties", toggle.checked, "list"); if (separatorRow) separatorRow.hidden = toggle.checked; host.layout(); } }, { signal: host.signal }); indent.control.append(toggleContainer); fields.append(indent.row); controls.set("indentProperties", toggle);
          const separator = row("Property separator"), input = doc.createElement("input"); input.type = "text"; input.maxLength = MAX_BASE_LIST_SEPARATOR; input.setAttribute("aria-label", "Property separator"); input.dataset.basesInlineLayoutOption = "separator"; const values = raw(snapshot, view); input.value = typeof values.separator === "string" ? values.separator : ", ";
          let composing = false; input.addEventListener("compositionstart", () => { composing = true; }, { signal: host.signal }); input.addEventListener("compositionend", () => { composing = false; if (input.checkVisibility()) layoutOption("separator", input.value, "list"); }, { signal: host.signal });
          input.addEventListener("input", event => { if (!composing && !(event as InputEvent).isComposing && input.checkVisibility()) layoutOption("separator", input.value, "list"); }, { signal: host.signal }); separator.control.append(input); fields.append(separator.row); separatorRow = separator.row; separatorRow.hidden = toggle.checked; controls.set("separator", input);
        }
      }
      if (view?.type === "table") { const input = controls.get("rowHeight"); if (input && doc.activeElement !== input) input.value = view.table?.rowHeight ?? ""; }
      else if (view?.type === "cards") {
        for (const key of ["cardSize", "imageFit", "imageAspectRatio"] as const) { const input = controls.get(key); if (input && doc.activeElement !== input) input.value = String(view.cards?.[key] ?? ""); }
        for (const picker of pickers) picker.setValue(view.cards?.image || "");
      } else if (view?.type === "list") {
        const marker = controls.get("markers"), indent = controls.get("indentProperties") as HTMLInputElement | undefined, separator = controls.get("separator"), values = raw(snapshot, view);
        if (marker && doc.activeElement !== marker) marker.value = view.list?.markers ?? "bullet";
        if (indent && doc.activeElement !== indent) { indent.checked = view.list?.indentProperties ?? false; indent.parentElement?.classList.toggle("is-enabled", indent.checked); }
        if (separator && doc.activeElement !== separator) separator.value = typeof values.separator === "string" ? values.separator : ", ";
        if (separatorRow) separatorRow.hidden = indent?.checked ?? false;
      }
    };
    const synchronize = (): void => {
      if (!owned() || deleting) return; const snapshot = host.context.snapshot(), view = snapshotView(snapshot);
      if (!host.context.pending) { if (doc.activeElement !== name && !composing) name.value = submittedName = this.lineage.name; type.value = view?.type ?? "table"; displayOptions(snapshot, view); }
      for (const input of root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>("input,select,button")) input.disabled = host.context.readOnly;
      for (const picker of pickers) picker.setDisabled(host.context.readOnly);
      root.dataset.basesInlineViewConfiguration = this.lineage.name; root.setAttribute("aria-busy", String(host.context.pending)); host.layout();
    };
    name.addEventListener("compositionstart", () => { composing = true; }, { signal: host.signal }); name.addEventListener("compositionend", () => { composing = false; inputRevision++; validateName(); }, { signal: host.signal });
    name.addEventListener("input", () => { inputRevision++; if (!composing) validateName(); }, { signal: host.signal }); name.addEventListener("blur", flushName, { signal: host.signal });
    name.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.isComposing || composing || event.ctrlKey || event.metaKey || event.altKey || !current()) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); name.value = submittedName; inputRevision++; validateName(); name.blur(); }
      else if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); if (validateName()) name.blur(); }
    }, { signal: host.signal });
    type.addEventListener("change", () => {
      if (!current() || !["table", "list", "cards"].includes(type.value)) return;
      const nextType = type.value as "table" | "list" | "cards"; flushName();
      host.mutate(snapshot => { const view = currentView(snapshot, this.lineage.name); return view.type === nextType ? unchanged(snapshot) : retainSelection(planBaseInlineViewFields(snapshot.source, this.lineage.name, { type: nextType }), snapshot); });
    }, { signal: host.signal });
    more.addEventListener("click", () => {
      if (!current()) return; flushName(); menu?.hide(); const ownMenu = new Menu(); menu = ownMenu; const generationName = submittedName;
      ownMenu.addItem(item => item.setTitle("Set as default").setIcon("lucide-layers-2").setChecked(this.lineage.attached && host.context.snapshot().model.views[0].name === this.lineage.name).onClick(() => {
        if (!current() || submittedName !== generationName) return;
        host.mutate(snapshot => {
          let output = snapshot.source, model = snapshot.model, index = model.views.findIndex(view => view.name === this.lineage.name);
          if (index < 0) throw new Error("This view changed. Reopen its controls."); if (index === 0) return unchanged(snapshot);
          while (index > 0) { output = planBaseViewChange(output, this.lineage.name, { kind: "move", direction: -1 }).source; model = new BaseDocument(output); index = model.views.findIndex(view => view.name === this.lineage.name); }
          return combinedPlan(snapshot.source, output, snapshot.selected, "Set the default view; retain the active view and all layout data.");
        });
      }));
      ownMenu.addItem(item => item.setTitle("Duplicate").setIcon("lucide-files").onClick(() => {
        if (!current() || submittedName !== generationName) return;
        const snapshot = host.context.snapshot(), duplicate = uniqueName(snapshot, submittedName, [submittedName]), view = snapshot.model.views.find(view => ownNames.has(view.name));
        if (!view) return;
        host.replace(new ViewConfigurationPage({ name: duplicate, attached: false, origin: this.lineage, preview: { source: snapshot.source, view } }, this.options));
      }));
      ownMenu.addItem(item => item.setTitle("Delete").setIcon("lucide-trash-2").setWarning(true).setDisabled(host.context.snapshot().model.views.length < 2).onClick(() => {
        if (!current() || submittedName !== generationName) return;
        host.mutate(snapshot => { const at = snapshot.model.views.findIndex(view => view.name === this.lineage.name); if (at < 0) throw new Error("This view changed. Reopen its controls."); const selected = snapshot.model.views[Math.max(0, at - 1)].name; const plan = planBaseViewChange(snapshot.source, this.lineage.name, { kind: "remove" }); deleting = true; return { ...plan, selected: selected === this.lineage.name ? plan.names[0] : selected }; }, () => host.back());
      }));
      if (ownMenu.dom.ownerDocument !== doc) doc.adoptNode(ownMenu.dom);
      host.ownOverlay(ownMenu.dom, () => ownMenu.hide());
      const bounds = more.getBoundingClientRect(); ownMenu.showAtPosition({ x: bounds.right, y: bounds.bottom, left: true }, doc);
    }, { signal: host.signal });
    const advanced = doc.createElement("button"); advanced.type = "button"; advanced.className = "bases-toolbar-menu-item bases-toolbar-menu-action"; advanced.textContent = "Advanced configuration..."; advanced.dataset.basesInlineViewAdvanced = "";
    advanced.addEventListener("click", () => { if (!current()) return; flushName(); host.close("switch"); this.options.advanced("configure-view"); }, { signal: host.signal }); root.append(advanced);
    host.signal.addEventListener("abort", () => { this.flush = null; menu?.hide(); for (const picker of pickers) picker.close(); }, { once: true });
    host.watch(update => { if (update.type === "saved" || update.type === "settled") synchronize(); }); synchronize();
    if (!this.lineage.attached) { name.focus({ preventScroll: true }); name.select(); }
  }
}

export function baseViewsPage(options: BaseInlineViewsOptions): BaseInlinePage { return new ViewsPage(options); }
export function baseViewConfigurationPage(name: string, options: BaseInlineViewsOptions): BaseInlinePage { return new ViewConfigurationPage({ name, attached: true }, options); }
