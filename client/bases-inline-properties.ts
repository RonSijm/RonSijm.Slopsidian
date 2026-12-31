import { EditorState, Compartment } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { BaseDocument, baseProperty } from "./bases-model";
import { parseBaseExpression } from "./bases-expression";
import { planBaseViewConfiguration } from "./bases-view-configuration";
import { planBaseFormulaLabelChange, readBaseFormulaLabelState, baseFormulaAuthoringLimits } from "./bases-formulas-labels";
import { planBaseInlineFormulaChange } from "./bases-inline-formula-plan";
import { baseFormulaReferenceRenamePage } from "./bases-inline-reference-rename";
import { planBaseSummaryChange, readBaseSummaryAuthoringState } from "./bases-summary-authoring";
import { builtinSummaries } from "./bases-summaries";
import { baseInlinePropertyChoices, placeBaseInlineRow } from "./bases-inline-sort";
import type { BaseInlinePage, BaseInlinePageHost, BaseInlineSnapshot, BaseInlinePlanBuilder } from "./bases-inline-types";
import type { BaseViewPlan } from "./bases-view-management";
import { icon } from "./icons";

const identity = (value: string): string => { const property = baseProperty(value); return property.kind + "." + property.name; };
const issue = (error: unknown): string => error instanceof Error ? error.message : String(error);
function unchanged(snapshot: BaseInlineSnapshot): BaseViewPlan {
  return { source: snapshot.source, selected: snapshot.selected, names: snapshot.model.views.map(view => view.name), description: "Keep the current configuration.", edit: { from: 0, to: 0, insert: "" } };
}
function configuration(snapshot: BaseInlineSnapshot, order: string[]): BaseViewPlan {
  const view = snapshot.model.view(snapshot.selected);
  if (order.length === view.order.length && order.every((key, at) => key === view.order[at])) return unchanged(snapshot);
  return planBaseViewConfiguration(snapshot.source, snapshot.selected, { order, sort: view.sort.map(item => ({ ...item })), limit: view.limit === null ? "" : String(view.limit) });
}
function composed(snapshot: BaseInlineSnapshot, source: string, description: string): BaseViewPlan {
  let from = 0; while (from < snapshot.source.length && from < source.length && snapshot.source[from] === source[from]) from++;
  let to = snapshot.source.length, end = source.length; while (to > from && end > from && snapshot.source[to - 1] === source[end - 1]) { to--; end--; }
  return { source, selected: snapshot.selected, names: snapshot.model.views.map(view => view.name), description, edit: { from, to, insert: source.slice(from, end) } };
}
function withSource(snapshot: BaseInlineSnapshot, source: string): BaseInlineSnapshot { return { ...snapshot, source, model: new BaseDocument(source) }; }
function field(host: BaseInlinePageHost, form: HTMLElement, title: string, input: HTMLElement): void {
  const row = host.document.createElement("div"); row.className = "input-row";
  const label = host.document.createElement("label"); label.className = "input-row-label"; label.textContent = title;
  const content = host.document.createElement("div"); content.className = "input-row-content"; content.append(input); row.append(label, content); form.append(row);
}
function glyphButton(host: BaseInlinePageHost, label: string, name: string): HTMLButtonElement {
  const button = host.document.createElement("button"); button.type = "button"; button.className = "clickable-icon"; button.setAttribute("aria-label", label); button.append(icon(name)); return button;
}

class PropertyPage implements BaseInlinePage {
  readonly title: string;
  private flush: (() => void) | null = null;
  constructor(private readonly property: string) { this.title = "Edit property: " + baseProperty(property).name; }
  beforeClose(): void { this.flush?.(); }
  render(host: BaseInlinePageHost): void {
    const doc = host.document, win = doc.defaultView, prop = baseProperty(this.property), key = this.property;
    const root = doc.createElement("div"); root.className = "bases-toolbar-menu-container mod-form"; root.dataset.basesInlinePropertyEditor = key;
    const form = doc.createElement("div"); form.className = "bases-toolbar-menu-form"; root.append(form); host.contentEl.append(root);
    const owned = (): boolean => !host.signal.aborted && root.isConnected && host.context.current();
    const current = (): boolean => owned() && root.checkVisibility();
    const label = doc.createElement("input"); label.type = "text"; label.maxLength = baseFormulaAuthoringLimits.label; label.dataset.basesInlineDisplayName = key; label.setAttribute("aria-label", "Display name");
    let labelBaseline = host.context.snapshot().model.label(key), labelDirty = false;
    label.value = labelBaseline; label.placeholder = prop.name; field(host, form, "Display name", label);
    const labelSave = (): void => {
      if (!current() || !labelDirty) return;
      const text = label.value.trim(); labelDirty = false;
      host.mutate(snapshot => {
        const state = readBaseFormulaLabelState(snapshot.source, snapshot.selected), existing = state.labels.find(item => identity(item.property) === identity(key))?.label ?? null;
        const value = !text || text === prop.name ? null : text;
        if (existing === value) return unchanged(snapshot);
        return planBaseFormulaLabelChange(snapshot.source, snapshot.selected, { kind: "label", property: key, label: value });
      });
    };
    label.addEventListener("input", () => { labelDirty = true; }, { signal: host.signal });
    label.addEventListener("blur", labelSave, { signal: host.signal });
    label.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); label.blur(); }
      else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); label.value = prop.name; labelDirty = true; label.blur(); }
    }, { signal: host.signal });
    let flushFormula = (): void => {};
    if (prop.kind === "formula") flushFormula = this.renderFormula(host, form, prop.name, current);
    const summary = doc.createElement("select"); summary.dataset.basesInlineSummary = key; summary.setAttribute("aria-label", "Summarize " + prop.name);
    const summaries = (): void => {
      const snapshot = host.context.snapshot(), state = readBaseSummaryAuthoringState(snapshot.source, snapshot.selected), value = state.assignments.find(item => identity(item.property) === identity(key))?.name ?? "";
      const names = new Set<string>(), type = host.context.describeProperty(key).type;
      for (const name of builtinSummaries(type === "number" ? "number" : type === "date" || type === "datetime" ? "date" : type === "checkbox" ? "boolean" : "other").keys()) names.add(name);
      for (const item of state.definitions) names.add(item.name); if (value) names.add(value);
      const values = ["", ...names];
      if (values.join("\u0000") !== Array.from(summary.options).map(option => option.value).join("\u0000")) {
        summary.replaceChildren(); for (const name of values) { const option = doc.createElement("option"); option.value = name; option.textContent = name || "None"; summary.append(option); }
      }
      summary.value = value;
    };
    summaries(); field(host, form, "Summarize", summary);
    summary.addEventListener("change", () => {
      if (!current()) return; const value = summary.value || null;
      host.mutate(snapshot => {
        const old = snapshot.model.view(snapshot.selected).summaries.get(identity(key)) ?? null;
        return old === value ? unchanged(snapshot) : planBaseSummaryChange(snapshot.source, snapshot.selected, { kind: "assign", property: key, name: value });
      });
    }, { signal: host.signal });
    const actions = doc.createElement("div"); actions.className = "bases-inline-property-actions";
    const more = glyphButton(host, "Property options", "lucide-more-vertical"); more.dataset.basesInlinePropertyOptions = key; more.setAttribute("aria-haspopup", "menu"); more.setAttribute("aria-expanded", "false");
    const menu = doc.createElement("div"); menu.className = "menu bases-inline-property-menu"; menu.hidden = true; menu.setAttribute("role", "menu");
    const toggle = doc.createElement("button"); toggle.type = "button"; toggle.className = "menu-item"; toggle.setAttribute("role", "menuitem"); toggle.dataset.basesInlinePropertyVisibility = key;
    const visibility = (): void => { const shown = host.context.snapshot().model.view(host.context.snapshot().selected).order.some(value => identity(value) === identity(key)); toggle.replaceChildren(icon("lucide-eye-off"), doc.createTextNode(shown ? "Hide property" : "Show property")); };
    const closeMenu = (restoreFocus = false): void => { const focused = menu.contains(doc.activeElement); menu.hidden = true; more.setAttribute("aria-expanded", "false"); if (restoreFocus && focused && current()) more.focus({ preventScroll: true }); };
    toggle.addEventListener("click", () => {
      if (menu.hidden || !menu.checkVisibility() || !current()) return; closeMenu(true);
      host.mutate(snapshot => { const order = [...snapshot.model.view(snapshot.selected).order], at = order.findIndex(value => identity(value) === identity(key)); at < 0 ? order.push(key) : order.splice(at, 1); return configuration(snapshot, order); });
    }, { signal: host.signal }); menu.append(toggle);
    if (prop.kind === "formula") {
      const rename = doc.createElement("button"); rename.type = "button"; rename.className = "menu-item"; rename.setAttribute("role", "menuitem"); rename.dataset.basesInlineRenameFormula = prop.name; rename.append(icon("lucide-pencil"), doc.createTextNode("Rename formula and references…"));
      rename.addEventListener("click", () => {
        if (menu.hidden || !menu.checkVisibility() || !current()) return; closeMenu(); this.flush?.();
        host.replace(baseFormulaReferenceRenamePage(prop.name, name => new PropertyPage("formula." + name)));
      }, { signal: host.signal }); menu.append(rename);
      const remove = doc.createElement("button"); remove.type = "button"; remove.className = "menu-item mod-warning"; remove.setAttribute("role", "menuitem"); remove.dataset.basesInlineDeleteFormula = prop.name; remove.append(icon("lucide-trash-2"), doc.createTextNode("Delete formula"));
      remove.addEventListener("click", () => {
        if (menu.hidden || !menu.checkVisibility() || !current()) return; closeMenu(true);
        host.mutate(snapshot => {
          const order = snapshot.model.view(snapshot.selected).order.filter(value => identity(value) !== identity(key)), hidden = configuration(snapshot, order);
          const removed = planBaseFormulaLabelChange(hidden.source, snapshot.selected, { kind: "remove", name: prop.name });
          return composed(snapshot, removed.source, "Remove the unreferenced formula and its displayed column.");
        }, () => { if (current()) host.back(); });
      }, { signal: host.signal }); menu.append(remove);
    }
    more.addEventListener("click", () => {
      if (!current()) return; visibility(); menu.hidden = !menu.hidden; more.setAttribute("aria-expanded", String(!menu.hidden));
      if (!menu.hidden) { const bounds = more.getBoundingClientRect(); Object.assign(menu.style, { position: "fixed", left: Math.max(4, Math.min(bounds.left, (win?.innerWidth ?? 800) - 220)) + "px", top: bounds.bottom + 4 + "px" }); toggle.focus({ preventScroll: true }); }
      host.layout();
    }, { signal: host.signal });
    menu.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closeMenu(true); }
      else if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
        event.preventDefault(); event.stopPropagation(); const items = Array.from(menu.children) as HTMLButtonElement[], at = items.indexOf(doc.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (at + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; items[next]?.focus({ preventScroll: true });
      }
    }, { signal: host.signal });
    doc.addEventListener("pointerdown", event => { if (!actions.contains(event.target as Node)) closeMenu(); }, { capture: true, signal: host.signal });
    actions.append(more, menu); root.prepend(actions);
    const flush = (): void => { labelSave(); flushFormula(); }; this.flush = flush;
    root.addEventListener("keydown", event => { if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) { event.preventDefault(); event.stopPropagation(); host.back(); } }, { signal: host.signal });
    host.watch(update => {
      if (update.type === "pending" || update.type === "settled") root.setAttribute("aria-busy", String(host.context.pending));
      if (update.type === "saved" && owned()) {
        labelBaseline = host.context.snapshot().model.label(key); if (!labelDirty) label.value = labelBaseline; summaries(); visibility();
      }
      if (update.type === "closed" || !host.context.current()) { label.readOnly = true; summary.disabled = more.disabled = toggle.disabled = true; closeMenu(); }
    });
    host.signal.addEventListener("abort", () => { closeMenu(); if (this.flush === flush) this.flush = null; }, { once: true });
    label.focus({ preventScroll: true }); label.select();
  }

  private renderFormula(host: BaseInlinePageHost, form: HTMLElement, name: string, current: () => boolean): () => void {
    const doc = host.document, win = doc.defaultView, row = doc.createElement("div"); row.className = "input-row";
    const title = doc.createElement("div"); title.className = "input-row-label"; title.textContent = "Formula";
    const content = doc.createElement("div"); content.className = "input-row-content";
    const container = doc.createElement("div"); container.className = "formula-editor-container";
    const mount = doc.createElement("div"); mount.className = "formula-editor"; mount.dataset.basesInlineFormula = name;
    const status = doc.createElement("div"); status.className = "formula-editor-status"; status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
    const stateIcon = doc.createElement("div"); stateIcon.className = "status-icon"; const stateText = doc.createElement("span"); status.append(stateIcon, stateText); container.append(mount, status); content.append(container); row.append(title, content); form.append(row);
    const definition = (): ReturnType<typeof readBaseFormulaLabelState>["formulas"][number] | undefined => {
      const snapshot = host.context.snapshot(); return readBaseFormulaLabelState(snapshot.source, snapshot.selected).formulas.find(item => item.name === name);
    };
    const initial = definition(), permissions = new Compartment();
    let raw = initial?.expression ?? "", projection = "", timer: number | null = null, composing = false, ready = false, reconciling = false, revision = 0, acknowledgedRevision = 0;
    const pending: { text: string; revision: number }[] = [];
    const cancel = (): void => { if (timer !== null) { win?.clearTimeout(timer); timer = null; } };
    const feedback = (text: string): void => {
      let error = ""; try { parseBaseExpression(text); } catch (problem) { error = issue(problem); }
      status.classList.toggle("mod-error", Boolean(error)); status.classList.toggle("mod-empty", text === ""); stateIcon.replaceChildren(icon(error ? "lucide-x-circle" : "lucide-circle-check")); stateText.textContent = error ? "Invalid formula" : "Valid formula"; status.title = error;
    };
    let editor: EditorView;
    const flush = (): void => {
      cancel(); if (!ready || composing || !current()) return;
      const text = editor.state.doc.toString(); if (!pending.length && text === projection || pending.at(-1)?.text === text) return;
      const request = { text, revision }; pending.push(request); let accepted = false;
      void host.context.mutate(snapshot => planBaseInlineFormulaChange(snapshot.source, snapshot.selected, { kind: "edit", name, expression: text })).then(() => {
        accepted = true; acknowledgedRevision = Math.max(acknowledgedRevision, request.revision);
        if (editor.state.doc.toString() === request.text) acknowledgedRevision = revision;
      }, error => { if (!host.signal.aborted) host.status(issue(error), true); }).finally(() => {
        const at = pending.indexOf(request); if (at >= 0) pending.splice(at, 1);
        if (accepted && ready && current() && timer === null && editor.state.doc.toString() !== projection) schedule();
      });
    };
    const schedule = (): void => { cancel(); if (ready && !composing && current() && win) timer = win.setTimeout(flush, 250); };
    editor = new EditorView({ root: doc, parent: mount, state: EditorState.create({ doc: raw, extensions: [history(), keymap.of([...defaultKeymap, ...historyKeymap]), EditorView.lineWrapping,
      permissions.of([EditorState.readOnly.of(initial?.editable === false), EditorView.editable.of(initial?.editable !== false)]), EditorView.contentAttributes.of({ "aria-label": "Formula " + name, "data-bases-inline-formula-input": name }),
      EditorView.updateListener.of(update => { if (ready && !reconciling && update.docChanged) { revision++; feedback(update.state.doc.toString()); schedule(); } })] }) });
    projection = editor.state.doc.toString(); ready = true; feedback(projection);
    editor.contentDOM.addEventListener("blur", flush, { signal: host.signal });
    editor.contentDOM.addEventListener("compositionstart", () => { composing = true; cancel(); }, { signal: host.signal });
    editor.contentDOM.addEventListener("compositionend", () => { composing = false; schedule(); }, { signal: host.signal });
    host.watch(update => {
      if (host.signal.aborted) return;
      if (update.type === "saved" && current()) {
        const latest = definition(); if (!latest) return;
        const text = editor.state.doc.toString(), clean = revision === acknowledgedRevision && pending.length === 0; raw = latest.expression;
        const next = EditorState.create({ doc: raw }).doc.toString(); projection = next;
        if (clean && text !== next && !composing) { reconciling = true; try { editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: next } }); } finally { reconciling = false; } }
        feedback(editor.state.doc.toString());
      }
      if (update.type === "closed" || !host.context.current()) { cancel(); editor.dispatch({ effects: permissions.reconfigure([EditorState.readOnly.of(true), EditorView.editable.of(false)]) }); }
    });
    host.signal.addEventListener("abort", () => { ready = false; cancel(); pending.length = 0; editor.destroy(); }, { once: true }); return flush;
  }
}

interface PropertyRow { readonly key: string; readonly element: HTMLDivElement; readonly check: HTMLInputElement; readonly label: HTMLElement; readonly up: HTMLButtonElement; readonly down: HTMLButtonElement }
class PropertiesPage implements BaseInlinePage {
  readonly title = "Properties";
  private query = "";
  render(host: BaseInlinePageHost): void {
    const doc = host.document, root = doc.createElement("div"); root.className = "bases-toolbar-menu-container bases-properties-page"; root.dataset.basesInlineProperties = "";
    const search = doc.createElement("div"); search.className = "search-input-container"; const input = doc.createElement("input"); input.type = "search"; input.placeholder = "Search properties..."; input.setAttribute("aria-label", "Search properties"); input.dataset.basesInlinePropertySearch = ""; input.value = this.query; search.append(input);
    const list = doc.createElement("div"); list.className = "bases-toolbar-items";
    const properties = doc.createElement("div"); properties.className = "suggestion-group"; properties.dataset.group = "properties";
    const actions = doc.createElement("div"); actions.className = "suggestion-group"; actions.dataset.group = "actions"; list.append(properties, actions); root.append(search, list); host.contentEl.append(root);
    let rows = new Map<string, PropertyRow>(), selected = "", held: string | null = null;
    const owned = (): boolean => !host.signal.aborted && root.isConnected && host.context.current();
    const current = (): boolean => owned() && root.checkVisibility();
    const submit = (build: BaseInlinePlanBuilder, saved?: (snapshot: BaseInlineSnapshot) => void): void => { if (current()) host.mutate(build, saved); };
    const shown = (snapshot: BaseInlineSnapshot, key: string): boolean => snapshot.model.view(snapshot.selected).order.some(item => identity(item) === identity(key));
    const toggle = (key: string): void => submit(snapshot => { const order = [...snapshot.model.view(snapshot.selected).order], at = order.findIndex(item => identity(item) === identity(key)); at < 0 ? order.push(key) : order.splice(at, 1); return configuration(snapshot, order); });
    const move = (key: string, delta: -1 | 1): void => submit(snapshot => {
      const order = [...snapshot.model.view(snapshot.selected).order], from = order.findIndex(item => identity(item) === identity(key)), to = from + delta;
      if (from < 0) throw new Error("This property is no longer shown. Reopen its current properties.");
      if (to < 0 || to >= order.length) return unchanged(snapshot); [order[from], order[to]] = [order[to], order[from]]; return configuration(snapshot, order);
    });
    const edit = (key: string): void => { if (current()) host.push(new PropertyPage(key)); };
    const highlight = (key: string): void => { selected = key; for (const [id, row] of rows) { row.element.classList.toggle("is-selected", id === key); row.element.setAttribute("aria-selected", String(id === key)); row.element.tabIndex = id === key ? 0 : -1; } };
    const create = (key: string): PropertyRow => {
      const element = doc.createElement("div"); element.className = "suggestion-item bases-toolbar-menu-item"; element.dataset.basesInlineProperty = key; element.setAttribute("role", "option");
      const check = doc.createElement("input"); check.type = "checkbox"; check.tabIndex = -1; check.setAttribute("aria-label", "Show " + baseProperty(key).name);
      const info = doc.createElement("div"); info.className = "bases-toolbar-menu-item-info";
      const glyph = doc.createElement("div"); glyph.className = "bases-toolbar-menu-item-info-icon"; glyph.draggable = true; glyph.append(icon(host.context.describeProperty(key).icon));
      const name = doc.createElement("div"); name.className = "bases-toolbar-menu-item-name"; info.append(glyph, name);
      const next = glyphButton(host, "Edit " + baseProperty(key).name, "lucide-chevron-right"); next.classList.add("bases-toolbar-menu-item-icon"); next.dataset.basesInlineEditProperty = key;
      const up = glyphButton(host, "Move " + baseProperty(key).name + " up", "lucide-arrow-up"), down = glyphButton(host, "Move " + baseProperty(key).name + " down", "lucide-arrow-down"); up.dataset.basesInlinePropertyUp = key; down.dataset.basesInlinePropertyDown = key;
      const order = doc.createElement("div"); order.className = "bases-inline-order-actions"; order.append(up, down); element.append(check, info, order, next);
      element.addEventListener("mousedown", event => event.preventDefault(), { signal: host.signal });
      element.addEventListener("mousemove", () => highlight(identity(key)), { signal: host.signal });
      element.addEventListener("click", event => { if (!event.defaultPrevented && element.checkVisibility()) { event.preventDefault(); highlight(identity(key)); toggle(key); } }, { signal: host.signal });
      next.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); if (element.checkVisibility()) edit(key); }, { signal: host.signal });
      for (const [button, delta] of [[up, -1], [down, 1]] as const) button.addEventListener("click", event => { event.preventDefault(); event.stopPropagation(); if (element.checkVisibility()) move(key, delta); }, { signal: host.signal });
      glyph.addEventListener("dragstart", event => { if (!current() || !shown(host.context.snapshot(), key)) { event.preventDefault(); return; } held = key; if (event.dataTransfer) event.dataTransfer.effectAllowed = "move"; }, { signal: host.signal });
      glyph.addEventListener("dragend", () => { held = null; }, { signal: host.signal });
      element.addEventListener("dragover", event => { if (held && held !== key && current() && shown(host.context.snapshot(), key)) event.preventDefault(); }, { signal: host.signal });
      element.addEventListener("drop", event => {
        const fromKey = held; held = null; if (!fromKey || fromKey === key || !current()) return; event.preventDefault();
        submit(snapshot => { const order = [...snapshot.model.view(snapshot.selected).order], from = order.findIndex(item => identity(item) === identity(fromKey)), to = order.findIndex(item => identity(item) === identity(key)); if (from < 0 || to < 0) throw new Error("The dragged property order changed."); const item = order.splice(from, 1)[0]; order.splice(to, 0, item); return configuration(snapshot, order); });
      }, { signal: host.signal });
      return { key, element, check, label: name, up, down };
    };
    const action = (name: string, glyph: string, run: () => void): HTMLButtonElement => {
      const button = doc.createElement("button"); button.type = "button"; button.className = "suggestion-item bases-toolbar-menu-item bases-toolbar-menu-action"; button.append(icon(glyph), doc.createTextNode(name)); button.addEventListener("click", () => { if (current() && button.checkVisibility()) run(); }, { signal: host.signal }); actions.append(button); return button;
    };
    const addProperty = action("Add property", "lucide-plus", () => {
      const name = input.value.trim(); if (!name) return; const key = "note." + name;
      submit(snapshot => { const order = [...snapshot.model.view(snapshot.selected).order]; if (!order.some(item => identity(item) === identity(key))) order.push(key); return configuration(snapshot, order); }, () => edit(key));
    }); addProperty.dataset.basesInlineAddProperty = "";
    const addFormula = action("Add formula", "lucide-square-function", () => {
      const base = input.value.trim() || "Untitled"; let createdKey: string | null = null;
      submit(latest => {
        const names = new Set([...latest.model.formulas.keys(), ...latest.model.formulaErrors.keys()].map(name => name.normalize("NFKC").toLocaleLowerCase()));
        let name = base, suffix = 1; while (names.has(name.normalize("NFKC").toLocaleLowerCase())) name = base + " " + ++suffix;
        const key = createdKey = "formula." + name;
        const formula = planBaseInlineFormulaChange(latest.source, latest.selected, { kind: "add", name, expression: "" }), next = withSource(latest, formula.source), order = [...next.model.view(next.selected).order]; order.push(key);
        const visible = configuration(next, order); return composed(latest, visible.source, "Add a visible formula with its current empty expression.");
      }, () => { if (createdKey) edit(createdKey); });
    }); addFormula.dataset.basesInlineAddFormula = "";
    const hideAll = action("Hide all", "lucide-eye-off", () => submit(snapshot => configuration(snapshot, []))); hideAll.dataset.basesInlineHideAll = "";
    const renderRows = (): void => {
      if (!owned()) return;
      const snapshot = host.context.snapshot(), order = snapshot.model.view(snapshot.selected).order, choices = baseInlinePropertyChoices(host).filter(choice => identity(choice.value) !== "file.file"), byId = new Map(choices.map(choice => [identity(choice.value), choice]));
      const keys = [...order.map(key => identity(key)), ...choices.map(choice => identity(choice.value)).filter(id => !order.some(key => identity(key) === id))];
      const query = this.query.toLocaleLowerCase(); let at = 0;
      for (const id of keys) {
        const choice = byId.get(id), key = order.find(value => identity(value) === id) ?? choice?.value; if (!key) continue;
        let row = rows.get(id); if (!row) { row = create(key); rows.set(id, row); }
        const visible = shown(snapshot, key), position = order.findIndex(value => identity(value) === id);
        row.label.textContent = snapshot.model.label(key); row.check.checked = visible; row.element.classList.toggle("mod-hidden", !visible); row.element.classList.toggle("mod-formula", baseProperty(key).kind === "formula"); row.element.classList.toggle("mod-implicit", baseProperty(key).kind === "file");
        row.up.disabled = !visible || position === 0; row.down.disabled = !visible || position === order.length - 1;
        row.element.hidden = Boolean(query && !row.label.textContent.toLocaleLowerCase().includes(query) && !baseProperty(key).name.toLocaleLowerCase().includes(query));
        if (properties.children[at] !== row.element) placeBaseInlineRow(properties, row.element, properties.children[at] ?? null, current); at++;
      }
      for (const [id, row] of rows) if (!keys.includes(id)) { row.element.remove(); rows.delete(id); }
      const visible = [...rows].filter(([, row]) => !row.element.hidden); if (!visible.some(([id]) => id === selected)) selected = visible[0]?.[0] ?? ""; highlight(selected);
      const name = input.value.trim(), exists = choices.some(choice => baseProperty(choice.value).kind === "note" && baseProperty(choice.value).name === name);
      addProperty.hidden = !name || exists; addProperty.lastChild!.textContent = "Add property: " + name; root.setAttribute("aria-busy", String(host.context.pending)); host.layout();
    };
    input.addEventListener("input", event => { if (!(event as InputEvent).isComposing) { this.query = input.value; renderRows(); } }, { signal: host.signal });
    input.addEventListener("compositionend", () => { this.query = input.value; renderRows(); }, { signal: host.signal });
    root.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.isComposing || event.metaKey || !(event.target as HTMLElement).checkVisibility()) return;
      const visible = [...rows].filter(([, row]) => !row.element.hidden), at = visible.findIndex(([id]) => id === selected), key = rows.get(selected)?.key;
      if (event.altKey && !event.ctrlKey && ["ArrowUp", "ArrowDown"].includes(event.key)) { event.preventDefault(); event.stopPropagation(); if (key) move(key, event.key === "ArrowUp" ? -1 : 1); return; }
      if (event.altKey || event.ctrlKey && !["p", "n"].includes(event.key.toLowerCase())) return;
      const navigation = event.ctrlKey ? event.key.toLowerCase() === "p" ? "ArrowUp" : "ArrowDown" : event.key;
      if (["ArrowUp", "ArrowDown", "Home", "End"].includes(navigation) && visible.length) {
        event.preventDefault(); event.stopPropagation(); const next = navigation === "Home" ? 0 : navigation === "End" ? visible.length - 1 : (at + (navigation === "ArrowDown" ? 1 : -1) + visible.length) % visible.length; highlight(visible[next][0]); visible[next][1].element.scrollIntoView({ block: "nearest" });
      } else if ((event.target as HTMLElement).tagName === "BUTTON") return;
      else if (event.key === "ArrowRight" && key) { event.preventDefault(); event.stopPropagation(); edit(key); }
      else if (event.key === "Enter" && key) { event.preventDefault(); event.stopPropagation(); toggle(key); }
      else if (event.key === " " && event.target !== input && key) { event.preventDefault(); event.stopPropagation(); toggle(key); }
    }, { signal: host.signal });
    host.watch(update => { if (update.type === "saved" && owned()) renderRows(); if (update.type === "pending" || update.type === "settled") root.setAttribute("aria-busy", String(host.context.pending)); if (update.type === "closed" || !host.context.current()) { input.readOnly = true; addProperty.disabled = addFormula.disabled = hideAll.disabled = true; for (const row of rows.values()) row.check.disabled = row.up.disabled = row.down.disabled = true; } });
    host.signal.addEventListener("abort", () => { held = null; }, { once: true }); renderRows(); input.focus({ preventScroll: true }); input.select();
  }
}

export function basePropertiesPage(): BaseInlinePage { return new PropertiesPage(); }
