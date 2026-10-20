import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { parseBaseExpression } from "./bases-expression";
import { baseProperty } from "./bases-model";
import { baseFilterLimits, baseFilterPredicateExpression, baseFilterStructure, type BaseFilterDraft, type BaseFilterPredicate, type BaseFilterScope } from "./bases-filters";
import { baseInlineFilterValue, planBaseInlineFilters, readBaseInlineFilterState } from "./bases-inline-filter-plan";
import { createBasePropertyPicker } from "./bases-inline-sort";
import { nativePropertyValue, parseNativePropertyValue } from "./property-native-values";
import { normalizePropertyText, pastePropertyText, propertyInputValue, propertyTextInput, setPropertyInputValue } from "./property-input";
import type { BaseInlinePage } from "./bases-inline-types";
import { icon } from "./icons";
import { Menu } from "./menu";

type Group = { kind: "group"; operator: "and" | "or" | "not"; children: Item[]; element: HTMLElement; list: HTMLElement; scope: BaseFilterScope; parent: Group | null };
type FilterType = BaseFilterPredicate["type"] | "date" | "datetime";
type FilterInput = HTMLInputElement | HTMLDivElement;
type Predicate = Omit<BaseFilterPredicate, "type"> & { type: FilterType };
type Condition = Predicate & { kind: "condition"; element: HTMLElement; scope: BaseFilterScope; parent: Group; widgetType: FilterType; hasValue: boolean; original: string | null; acknowledged: string | null; advanced: boolean; expression: string; composing?: boolean; editor?: EditorView; editable?: Compartment; valueInput?: FilterInput; inputBaseline?: string; checkedBaseline?: boolean; error: HTMLElement };
type Item = Group | Condition;
type Expression = ReturnType<typeof parseBaseExpression>;
const operators: readonly [BaseFilterPredicate["operator"], string][] = [["==", "is"], ["!=", "is not"], ["<", "<"], ["<=", "≤"], [">", ">"], [">=", "≥"], ["contains", "contains"], ["startsWith", "starts with"], ["endsWith", "ends with"], ["empty", "is empty"], ["not-empty", "is not empty"]];
const message = (error: unknown): string => error instanceof Error ? error.message : String(error);
const same = (left: BaseFilterDraft | null, right: BaseFilterDraft | null): boolean => JSON.stringify(baseInlineFilterValue(left)) === JSON.stringify(baseInlineFilterValue(right));
function compile(input: Predicate): string {
  if (!["date", "datetime"].includes(input.type) || ["empty", "not-empty"].includes(input.operator)) { return baseFilterPredicateExpression({ ...input, type: input.type === "date" || input.type === "datetime" ? "text" : input.type }); }
  if (!["==", "!=", "<", "<=", ">", ">="].includes(input.operator)) { throw new Error("Choose a date comparison or Is empty."); }
  const model = nativePropertyValue(input.type, input.value); if (!model) { throw new Error("Enter a valid date or local date and time."); }
  const property = baseProperty(input.property), expression = property.kind + "[" + JSON.stringify(property.name) + "] " + input.operator + " date(" + JSON.stringify(input.value) + ")"; parseBaseExpression(expression); return expression;
}

/** Decode only the safe basic compiler subset. Other expressions stay in the real formula editor. */
function basic(expression: string): Predicate | null {
  try {
    const ast = parseBaseExpression(expression);
    const property = (node: Expression): string | null => {
      if (node.type === "name") { baseProperty(node.name); return "note." + node.name; }
      if (node.type === "member" && node.object.type === "name" && ["note", "file", "formula"].includes(node.object.name) && node.key.type === "literal" && typeof node.key.value === "string") { const key = node.object.name + "." + node.key.value; baseProperty(key); return key; }
      return null;
    };
    let dateLiteral = false;
    const literal = (node: Expression): unknown => {
      if (node.type === "call" && node.callee.type === "name" && node.callee.name === "date" && node.args.length === 1 && node.args[0].type === "literal" && typeof node.args[0].value === "string") { dateLiteral = true; return node.args[0].value; }
      return node.type === "literal" ? node.value : node.type === "unary" && node.op === "-" && node.operand.type === "literal" && typeof node.operand.value === "number" ? -node.operand.value : undefined;
    };
    let target: string | null = null, operator: BaseFilterPredicate["operator"] = "==", value: unknown;
    if (ast.type === "binary" && ["==", "!=", "<", "<=", ">", ">="].includes(ast.op)) { target = property(ast.left); operator = ast.op as BaseFilterPredicate["operator"]; value = literal(ast.right); }
    else {
      const inverse = ast.type === "unary" && ast.op === "!", call = inverse && ast.type === "unary" ? ast.operand : ast;
      if (call.type !== "call" || call.callee.type !== "member" || call.callee.key.type !== "literal") { return null; }
      target = property(call.callee.object); const method = call.callee.key.value;
      if (method === "isEmpty" && call.args.length === 0) { operator = inverse ? "not-empty" : "empty"; value = ""; }
      else if (!inverse && ["contains", "startsWith", "endsWith"].includes(String(method)) && call.args.length === 1) { operator = method as BaseFilterPredicate["operator"]; value = literal(call.args[0]); }
      else { return null; }
    }
    if (!target || value !== null && !["string", "number", "boolean"].includes(typeof value)) { return null; }
    const result: Predicate = { property: target, operator, type: dateLiteral ? "date" : value === null ? "null" : typeof value === "number" ? "number" : typeof value === "boolean" ? "boolean" : "text", value: value === null ? "" : String(value) };
    if (!dateLiteral) { compile(result); } return result;
  } catch { return null; }
}

export function baseFiltersPage(): BaseInlinePage {
  let cleanup = (): void => {}, flush = (): void => {};
  return {
    title: "Filter",
    beforeClose(reason) { if (reason !== "dispose") { flush(); } cleanup(); },
    render(host) {
      cleanup();
      const { document, contentEl, signal, context } = host, editors = new Set<EditorView>(), roots = {} as Record<BaseFilterScope, Group>, sections = {} as Record<BaseFilterScope, HTMLElement>;
      let stopped = false, serial = 0, dragged: Item | null = null;
      const initial = context.snapshot(), state = readBaseInlineFilterState(initial.source, initial.selected);
      contentEl.classList.add("bases-filter-page"); contentEl.dataset.basesInlineFilters = "";
      const element = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => { const result = document.createElement(tag); result.className = cls; if (text) { result.textContent = text; } return result; };
      const listen = (node: EventTarget, type: string, callback: (event: Event) => void): void => { node.addEventListener(type, callback, { signal }); };
      const active = (): boolean => { if (!stopped && !signal.aborted && context.current() && !context.readOnly) { return true; } host.status(context.readOnly ? "This vault is read-only. Save a local copy to edit filters." : "This filter owner changed. Reopen the current base.", true); return false; };
      const button = (parent: HTMLElement, text: string, action: () => void, marker: string, glyph?: string): HTMLButtonElement => {
        const result = element("button", glyph ? "clickable-icon" : "text-icon-button", glyph ? "" : text); result.type = "button"; result.disabled = context.readOnly; result.setAttribute("aria-label", text); result.dataset[marker] = ""; if (glyph) { result.append(icon(glyph)); } listen(result, "click", () => { if (active()) { action(); } }); parent.append(result); return result;
      };
      const setError = (node: Condition, error = ""): void => { node.error.textContent = error; node.error.hidden = !error; node.element.classList.toggle("mod-error", Boolean(error)); node.element.querySelector<HTMLElement>(".filter-statement")?.classList.toggle("mod-error", Boolean(error)); if (error) { host.status(error, true); } };
      const serialize = (item: Item): BaseFilterDraft | null => {
        if (item.kind === "group") { const children = item.children.flatMap(child => { const draft = serialize(child); return draft ? [draft] : []; }); return children.length ? { kind: "group", operator: item.operator, children } : null; }
        if (item.advanced) { return item.expression ? { kind: "expression", expression: item.expression } : null; }
        if (!item.property || !["empty", "not-empty"].includes(item.operator) && !item.hasValue) { return null; }
        return { kind: "expression", expression: item.original ?? compile(item) };
      };
      const badge = (scope: BaseFilterScope): void => { const count = (node: Item): number => node.kind === "condition" ? Number(serialize(node) !== null) : node.children.reduce((total, child) => total + count(child), 0); const flair = sections[scope].querySelector<HTMLElement>(".flair"); if (flair) { flair.textContent = String(count(roots[scope])); flair.hidden = flair.textContent === "0"; } };
      const submit = (scopes: BaseFilterScope[]): void => {
        if (!active()) { return; }
        try {
          const desired = Object.fromEntries(scopes.map(scope => [scope, structuredClone(serialize(roots[scope]))]));
          for (const scope of scopes) { baseFilterStructure(desired[scope]); baseInlineFilterValue(desired[scope]); }
          const current = context.snapshot(), saved = readBaseInlineFilterState(current.source, current.selected);
          if (scopes.every(scope => same(saved[scope].draft, desired[scope]))) { return; }
          const controls: { node: Condition; input: FilterInput | undefined; value: string | undefined; checked: boolean | undefined; expression: string | null }[] = [];
          const capture = (node: Item): void => { if (node.kind === "group") { node.children.forEach(capture); } else { const current = serialize(node), value = node.widgetType === "date" || node.widgetType === "datetime" ? nativePropertyValue(node.widgetType, node.value || null)?.value ?? node.value : node.value.replace(/\r\n?/g, "\n"); controls.push({ node, input: node.valueInput, value, checked: node.value === "true", expression: current?.kind === "expression" ? current.expression : null }); } }; scopes.forEach(scope => capture(roots[scope]));
          host.mutate(latest => planBaseInlineFilters(latest.source, latest.selected, desired), () => { if (!stopped && !signal.aborted) { for (const record of controls) { record.node.acknowledged = record.expression; if (record.node.valueInput === record.input) { record.node.inputBaseline = record.value; record.node.checkedBaseline = record.checked; } } scopes.forEach(badge); } });
        } catch (error) { host.status(message(error), true); }
      };
      const allGroups = (): Group[] => { const groups: Group[] = []; const visit = (group: Group): void => { groups.push(group); group.children.forEach(child => { if (child.kind === "group") { visit(child); } }); }; for (const root of Object.values(roots)) { visit(root); } return groups; };
      const relabel = (group: Group): void => { group.children.forEach((child, index) => { const word = child.element.querySelector<HTMLElement>(".conjunction-label"); if (word) { word.textContent = index === 0 ? "Where" : group.operator === "and" ? "and" : "or"; } if (group.list.children[index] !== child.element) { group.list.insertBefore(child.element, group.list.children[index] ?? null); } }); host.layout(); };
      const destroy = (item: Item): void => { if (item.kind === "group") { item.children.forEach(destroy); } else if (item.editor) { editors.delete(item.editor); item.editor.destroy(); item.editor = undefined; } };
      const move = (item: Item, target: Group, index: number): void => {
        if (!active() || !item.parent) { return; }
        const old = item.parent, prior = old.children.indexOf(item); if (prior < 0) { return; }
        if (item.kind === "group") { for (let ancestor: Group | null = target; ancestor; ancestor = ancestor.parent) { if (ancestor === item) { host.status("A filter group cannot contain itself.", true); return; } } }
        const oldIndex = prior, targetIndex = Math.max(0, Math.min(index, target.children.length));
        old.children.splice(prior, 1); target.children.splice(Math.min(targetIndex, target.children.length), 0, item); item.parent = target;
        const setScope = (child: Item): void => { child.scope = target.scope; child.element.dataset.basesFilterScopeOwner = target.scope; if (child.kind === "group") { child.children.forEach(setScope); } }; setScope(item);
        try { for (const root of Object.values(roots)) { baseFilterStructure(serialize(root)); } }
        catch (error) { target.children.splice(target.children.indexOf(item), 1); old.children.splice(oldIndex, 0, item); item.parent = old; const restore = (child: Item): void => { child.scope = old.scope; child.element.dataset.basesFilterScopeOwner = old.scope; if (child.kind === "group") { child.children.forEach(restore); } }; restore(item); host.status(message(error), true); return; }
        relabel(old); if (old !== target) { relabel(target); if (old.scope !== target.scope) { const body = sections[target.scope].querySelector<HTMLElement>(".bases-toolbar-section-content")!, header = sections[target.scope].querySelector<HTMLElement>(".bases-toolbar-section-header")!; body.hidden = false; header.setAttribute("aria-expanded", "true"); header.classList.remove("is-collapsed"); } } submit([...new Set([old.scope, target.scope])]);
      };
      const remove = (item: Item): void => { const parent = item.parent; if (!parent || !active()) { return; } const at = parent.children.indexOf(item); if (at < 0) { return; } parent.children.splice(at, 1); destroy(item); item.element.remove(); relabel(parent); submit([parent.scope]); };
      const movePage = (item: Item): BaseInlinePage => ({ title: "Move filter", render(page) {
        const names = new Map<Group, string>(); let number = 0; for (const group of allGroups()) { names.set(group, (group.parent ? "Group " + ++number : group.scope === "global" ? "All views" : "This view")); }
        for (const group of allGroups()) {
          let inside = false; for (let ancestor: Group | null = group; ancestor; ancestor = ancestor.parent) { if (ancestor === item) { inside = true; } }
          if (inside || group === item.parent) { continue; }
          const row = document.createElement("button"); row.className = "bases-toolbar-menu-item"; row.type = "button"; row.textContent = names.get(group)!; row.dataset.basesFilterMoveTarget = group.scope + ":" + (group.element.dataset.basesFilterNode ?? "root"); row.addEventListener("click", () => { move(item, group, group.children.length); page.back(); }, { signal: page.signal }); page.contentEl.append(row);
        }
      } });
      const rowActions = (parent: HTMLElement, item: Item): void => {
        const actions = element("div", "filter-row-actions"); parent.append(actions);
        button(actions, "Remove filter", () => remove(item), "basesFilterRemove", "x");
        const grip = element("div", "grip-handle"); grip.append(icon("grip-vertical")); grip.draggable = true; grip.dataset.basesFilterGrip = ""; item.element.prepend(grip);
        listen(grip, "dragstart", event => { if (!active()) { event.preventDefault(); return; } dragged = item; (event as DragEvent).dataTransfer?.setData("application/x-slopsidian-filter-row", "owned"); }); listen(grip, "dragend", () => { dragged = null; });
        let menu: Menu | null = null;
        const openActions = (event: Event): void => {
          if (event.defaultPrevented || !active()) { return; } event.preventDefault(); event.stopPropagation();
          if (!menu) {
            menu = new Menu().setParentElement(document.body);
            menu.addItem(entry => entry.setTitle("Move up").setIcon("chevron-up").onClick(() => { if (active()) { const group = item.parent!; move(item, group, group.children.indexOf(item) - 1); } }));
            menu.addItem(entry => entry.setTitle("Move down").setIcon("chevron-down").onClick(() => { if (active()) { const group = item.parent!; move(item, group, group.children.indexOf(item) + 1); } }));
            for (const scope of ["global", "view"] as const) { menu.addItem(entry => entry.setTitle(scope === "global" ? "Move to All views" : "Move to This view").onClick(() => { if (active()) { move(item, roots[scope], roots[scope].children.length); } })); }
            menu.addItem(entry => entry.setTitle("Move to group…").onClick(() => { if (active()) { host.push(movePage(item)); } }));
            menu.addItem(entry => entry.setTitle("Remove filter").setIcon("x").onClick(() => { if (active()) { remove(item); } }));
            if (menu.dom.ownerDocument !== document) { document.adoptNode(menu.dom); }
            host.ownOverlay(menu.dom, () => { const focused = document.activeElement as HTMLElement | null, outside = focused && !menu!.dom.contains(focused); menu!.hide(); if (outside && focused.isConnected && focused.checkVisibility() && document.activeElement !== focused) { focused.focus({ preventScroll: true }); } });
          }
          const bounds = item.element.getBoundingClientRect(), mouse = event as MouseEvent; menu.showAtPosition({ x: mouse.clientX || bounds.left, y: mouse.clientY || bounds.bottom }, document);
        };
        listen(item.element, "contextmenu", event => { if ((event.target as Element | null)?.closest?.(".filter-row") === item.element) { openActions(event); } });
        listen(item.element, "keydown", event => { const key = event as KeyboardEvent; if (key.defaultPrevented || key.isComposing || (key.target as Element | null)?.closest?.(".filter-row") !== item.element) { return; } if (key.key === "ContextMenu" || key.shiftKey && key.key === "F10") { openActions(key); return; } if (!key.altKey || !["ArrowUp", "ArrowDown"].includes(key.key)) { return; } key.preventDefault(); const group = item.parent!; move(item, group, group.children.indexOf(item) + (key.key === "ArrowUp" ? -1 : 1)); });
      };
      const propertyType = (key: string, fallback: FilterType = "text"): FilterType => { const assigned = context.describeProperty(key).type; return assigned === "checkbox" ? "boolean" : ["text", "number", "date", "datetime"].includes(assigned) ? assigned as FilterType : fallback; };
      const acceptValue = (node: Condition, trim = false): void => {
        const input = node.valueInput; if (!input || node.composing || !active()) { return; }
        const native = propertyTextInput(input) ? null : input as HTMLInputElement;
        if (native?.validity?.badInput) { setError(node, "Enter a valid number."); return; }
        const projected = node.widgetType === "date" || node.widgetType === "datetime" ? nativePropertyValue(node.widgetType, node.value || null)?.value ?? node.value : node.value.replace(/\r\n?/g, "\n");
        if (node.widgetType === "boolean" ? native!.checked === (node.value === "true") : propertyInputValue(input) === projected) { return; }
        let value = node.widgetType === "boolean" ? String(native!.checked) : propertyInputValue(input); if (trim && propertyTextInput(input)) { value = value.trimEnd(); }
        if (node.widgetType !== "boolean" && value === "") { return; }
        if (node.widgetType === "number") { try { const presentation = nativePropertyValue("number", node.hasValue && node.type === "number" ? Number(node.value) : null)!; const parsed = parseNativePropertyValue(presentation, value, true); if (parsed.changed && parsed.value !== null) { value = String(parsed.value); } } catch (error) { setError(node, message(error)); return; } }
        if (node.widgetType === "date" || node.widgetType === "datetime") { try { const presentation = nativePropertyValue(node.widgetType, node.value || null); if (!presentation) { throw new Error("This date value needs the advanced editor."); } const parsed = parseNativePropertyValue(presentation, value, true); if (parsed.changed && parsed.value !== null) { value = String(parsed.value); } } catch (error) { setError(node, message(error)); return; } }
        const candidate = { ...node, type: node.widgetType, value, hasValue: true, original: null };
        try { compile(candidate); node.type = node.widgetType; node.value = value; node.hasValue = true; node.original = null; setError(node); submit([node.scope]); }
        catch (error) { setError(node, message(error)); }
      };
      const renderValue = (node: Condition): void => {
        const parent = node.element.querySelector<HTMLElement>(".filter-rhs-container")!; parent.replaceChildren(); node.valueInput = undefined;
        if (["empty", "not-empty"].includes(node.operator)) { return; }
        const text = node.widgetType === "text" || node.widgetType === "null", input: FilterInput = text ? element("div", "metadata-input-longtext") : element("input", "metadata-input " + (node.widgetType === "number" ? "metadata-input-number" : node.widgetType === "boolean" ? "metadata-input-checkbox" : "metadata-input-text")); input.setAttribute("aria-label", "Filter value"); input.dataset.basesFilterValue = "";
        if (text) { const editor = input as HTMLDivElement; editor.dataset.propertyText = ""; editor.tabIndex = 0; editor.setAttribute("role", "textbox"); editor.setAttribute("aria-multiline", "true"); editor.setAttribute("contenteditable", String(!context.readOnly)); editor.setAttribute("placeholder", "Value"); listen(editor, "input", event => { if (!(event as InputEvent).isComposing && !node.composing) { normalizePropertyText(editor, event as InputEvent); } }); listen(editor, "paste", event => pastePropertyText(editor, event as ClipboardEvent)); }
        else { const native = input as HTMLInputElement; native.type = node.widgetType === "number" ? "number" : node.widgetType === "boolean" ? "checkbox" : node.widgetType === "date" ? "date" : "datetime-local"; native.readOnly = context.readOnly; if (node.widgetType === "boolean") { native.disabled = context.readOnly; } if (node.widgetType === "number") { native.step = "any"; } native.checked = node.value === "true"; native.indeterminate = node.type === "null"; }
        setPropertyInputValue(input, node.value); if (node.widgetType === "date" || node.widgetType === "datetime") { const presentation = nativePropertyValue(node.widgetType, node.value || null); if (presentation) { setPropertyInputValue(input, presentation.value); if (presentation.max) { (input as HTMLInputElement).max = presentation.max; } } input.classList.add(node.widgetType === "date" ? "mod-date" : "mod-datetime"); } node.inputBaseline = propertyInputValue(input); node.checkedBaseline = node.value === "true"; node.valueInput = input; parent.append(input);
        listen(input, "change", () => acceptValue(node)); listen(input, "blur", () => acceptValue(node, true));
        listen(input, "compositionstart", () => { node.composing = true; }); listen(input, "compositionend", () => { node.composing = false; });
        listen(input, "keydown", event => { const key = event as KeyboardEvent; if (key.isComposing) { return; } const native = propertyTextInput(input) ? null : input as HTMLInputElement; if (key.key === "Enter") { if (key.shiftKey && propertyTextInput(input)) { return; } key.preventDefault(); acceptValue(node); } else if (key.key === "Escape" && !context.pending && (node.error.textContent || propertyInputValue(input) !== node.inputBaseline || native && native.checked !== node.checkedBaseline)) { key.preventDefault(); key.stopPropagation(); setPropertyInputValue(input, node.inputBaseline ?? ""); if (native) { native.checked = node.checkedBaseline ?? false; } const saved = node.acknowledged ? basic(node.acknowledged) : null; node.value = saved?.value ?? (node.widgetType === "boolean" ? String(native!.checked) : propertyInputValue(input)); if (saved) { node.type = saved.type; } node.original = node.acknowledged; setError(node); } });
      };
      const acceptExpression = (node: Condition, save = true): boolean => {
        if (!node.editor || node.editor.composing || !active()) { return false; } const next = node.editor.state.doc.toString(); if (next === node.expression) { return false; }
        node.expression = next; node.original = null;
        try { if (next.trim()) { parseBaseExpression(next); } setError(node); } catch (error) { setError(node, message(error)); }
        if (save) { submit([node.scope]); } return true;
      };
      const advanced = (node: Condition): void => {
        const simple = node.element.querySelector<HTMLElement>(".filter-basic-fields")!, parent = node.element.querySelector<HTMLElement>(".formula-editor-container")!;
        simple.hidden = node.advanced; parent.hidden = !node.advanced; node.element.classList.toggle("mod-formula", node.advanced); node.element.querySelector<HTMLElement>(".filter-statement")?.classList.toggle("mod-formula", node.advanced);
        if (!node.advanced) { if (node.editor) { editors.delete(node.editor); node.editor.destroy(); node.editor = undefined; } return; }
        if (node.editor) { return; }
        node.editable = new Compartment(); const editor = new EditorView({ parent, root: document, state: EditorState.create({ doc: node.expression, extensions: [history(), keymap.of([...defaultKeymap, ...historyKeymap]), node.editable.of([EditorState.readOnly.of(context.readOnly), EditorView.editable.of(!context.readOnly)]), EditorView.lineWrapping, placeholder("Filter expression…"), EditorView.contentAttributes.of({ "aria-label": "Advanced filter expression", "data-bases-filter-expression": "" }), EditorView.domEventHandlers({ blur() { acceptExpression(node); } })] }) }); node.editor = editor; editors.add(editor);
        try { if (node.expression.trim()) { parseBaseExpression(node.expression); } } catch (error) { setError(node, message(error)); }
      };
      const condition = (parent: Group, draft: Extract<BaseFilterDraft, { kind: "expression" }> | null, formula = false): Condition => {
        const wrapper = element("div", "filter-row"), word = element("span", "conjunction conjunction-label"); wrapper.append(word); wrapper.dataset.basesFilterNode = String(++serial); wrapper.dataset.basesFilterScopeOwner = parent.scope;
        const body = element("div", "filter-statement"), expression = element("div", "filter-expression metadata-property"), fields = element("div", "filter-basic-fields"); body.append(expression); expression.append(fields); wrapper.append(body);
        const parsed = draft ? basic(draft.expression) : null, error = element("div", "filter-row-error"); error.hidden = true; body.append(error);
        const node: Condition = { kind: "condition", element: wrapper, scope: parent.scope, parent, property: parsed?.property ?? "", operator: parsed?.operator ?? "==", type: parsed?.type ?? "text", widgetType: parsed ? propertyType(parsed.property, parsed.type) : "text", value: parsed?.value ?? "", hasValue: Boolean(parsed), original: draft?.expression ?? null, acknowledged: draft?.expression ?? null, advanced: formula || Boolean(draft && !parsed), expression: draft?.expression ?? "", error };
        const property = createBasePropertyPicker(host, fields, { value: node.property || null, filter: key => !["note.tags", "file.backlinks"].includes(key), select: key => { if (!active()) { return; } node.property = key; node.widgetType = propertyType(key); if (!node.hasValue) { node.type = node.widgetType; } node.original = null; renderValue(node); if (node.hasValue || ["empty", "not-empty"].includes(node.operator)) { submit([node.scope]); } } }); property.element.classList.add("filter-property-select"); property.element.dataset.basesFilterProperty = ""; property.setDisabled(context.readOnly);
        const operator = element("select", "filter-operator"); operator.setAttribute("aria-label", "Filter operator"); operator.dataset.basesFilterOperator = ""; operator.disabled = context.readOnly; for (const [value, text] of operators) { const option = element("option", "", text); option.value = value; operator.append(option); } operator.value = node.operator; fields.append(operator);
        listen(operator, "change", () => { if (!active()) { return; } node.operator = operator.value as BaseFilterPredicate["operator"]; node.original = null; renderValue(node); if (node.hasValue || ["empty", "not-empty"].includes(node.operator)) { submit([node.scope]); } });
        fields.append(element("div", "filter-rhs-container metadata-property-value")); expression.append(element("div", "formula-editor-container formula-editor")); renderValue(node);
        const toggle = button(expression, node.advanced ? "Use simple filter" : "Use advanced filter", () => {
          if (node.advanced) { const text = node.editor?.state.doc.toString() ?? node.expression, decoded = text.trim() ? basic(text) : null; if (text.trim() && !decoded) { setError(node, "This expression needs the advanced editor."); return; } acceptExpression(node); if (decoded) { Object.assign(node, decoded); node.widgetType = propertyType(decoded.property, decoded.type); node.hasValue = true; node.original = text; property.setValue(node.property); } node.advanced = false; renderValue(node); }
          else { node.expression = serialize(node)?.kind === "expression" ? (serialize(node) as Extract<BaseFilterDraft, { kind: "expression" }>).expression : ""; node.advanced = true; }
          toggle.setAttribute("aria-label", node.advanced ? "Use simple filter" : "Use advanced filter"); advanced(node); host.layout();
        }, "basesFilterAdvanced", "code-xml");
        rowActions(expression, node); toggle.classList.add("filer-expression-mode-toggle"); expression.querySelector<HTMLElement>(".filter-row-actions")!.prepend(toggle); advanced(node); return node;
      };
      const group = (scope: BaseFilterScope, parent: Group | null, draft: BaseFilterDraft | null): Group => {
        const wrapper = element("div", parent ? "filter-row mod-group" : "filter-group"), own = parent ? element("div", "filter-group") : wrapper; if (parent) { wrapper.append(element("span", "conjunction conjunction-label"), own); wrapper.dataset.basesFilterNode = String(++serial); wrapper.dataset.basesFilterScopeOwner = scope; }
        const header = element("div", "filter-group-header"), list = element("div", "filter-group-statements"), actions = element("div", "filter-group-actions"); own.append(header, list, actions);
        const node: Group = { kind: "group", operator: draft?.kind === "group" ? draft.operator : "and", children: [], element: wrapper, list, scope, parent };
        listen(list, "dragover", event => { if (dragged && active()) { event.preventDefault(); } }); listen(list, "drop", event => { if (!dragged || !active()) { return; } event.preventDefault(); event.stopPropagation(); const held = dragged; dragged = null; const child = node.children.find(item => item.element.contains(event.target as Node)); const at = child ? node.children.indexOf(child) + ((event as DragEvent).clientY > child.element.getBoundingClientRect().top + child.element.getBoundingClientRect().height / 2 ? 1 : 0) : node.children.length; move(held, node, at); });
        const conjunction = element("select", "conjunction"); conjunction.dataset.basesFilterConjunction = ""; conjunction.disabled = context.readOnly; conjunction.setAttribute("aria-label", "Match conditions"); for (const [value, label] of [["and", "All"], ["or", "Any"], ["not", "None"]]) { const option = element("option", "", label); option.value = value; conjunction.append(option); } conjunction.value = node.operator; header.append(conjunction);
        listen(conjunction, "change", () => { if (!active()) { return; } node.operator = conjunction.value as Group["operator"]; relabel(node); submit([node.scope]); }); if (parent) { rowActions(header, node); }
        const append = (kind: "condition" | "group" | "advanced"): void => {
          const count = (item: Item): number => 1 + (item.kind === "group" ? item.children.reduce((total, child) => total + count(child), 0) : 0); const total = count(roots[node.scope]);
          let depth = 1; for (let ancestor: Group | null = node; ancestor; ancestor = ancestor.parent) { depth++; }
          if (total + (kind === "group" ? 2 : 1) > baseFilterLimits.nodes || depth + (kind === "group" ? 1 : 0) > baseFilterLimits.depth) { host.status("Visual filters support at most 64 entries and eight nested group levels. Remove a condition or edit base source.", true); return; }
          const child = kind === "group" ? group(node.scope, node, null) : condition(node, null, kind === "advanced"); node.children.push(child); relabel(node); if (child.kind === "condition") { if (child.advanced) { child.editor?.focus(); } else { child.element.querySelector<HTMLElement>("[data-bases-filter-property]")?.focus(); } }
        };
        for (const [kind, label] of [["condition", "Add filter"], ["group", "Add filter group"]] as const) { const add = button(actions, label, () => append(kind), "basesFilterAdd"); add.dataset.basesFilterAdd = kind; }
        const drafts = draft?.kind === "group" ? draft.children : draft ? [draft] : [];
        node.children = drafts.map(child => child.kind === "group" ? group(scope, node, child) : condition(node, child)); if (!node.children.length) { node.children.push(condition(node, null)); } relabel(node); return node;
      };
      for (const scope of ["global", "view"] as const) {
        const section = element("section", "bases-toolbar-section"), header = element("button", "bases-toolbar-section-header", scope === "global" ? "All views" : "This view"), body = element("div", "bases-toolbar-section-content bases-query-container"), flair = element("span", "flair"), chevron = element("span", "tree-item-icon collapse-icon"); chevron.append(icon("right-triangle")); section.dataset.basesFilterScope = scope; header.type = "button"; header.prepend(chevron); header.append(flair); header.setAttribute("aria-expanded", String(scope === "view")); header.classList.toggle("is-collapsed", scope === "global"); body.hidden = scope === "global"; section.append(header, body); sections[scope] = section; contentEl.append(section);
        listen(header, "click", () => { body.hidden = !body.hidden; header.setAttribute("aria-expanded", String(!body.hidden)); header.classList.toggle("is-collapsed", body.hidden); host.layout(); });
        if (!state[scope].editable) { const text = element("div", "filter-row-error", state[scope].issue); text.dataset.basesFilterSourceOnly = ""; body.append(text, element("pre", "", state[scope].source)); }
        roots[scope] = group(scope, null, state[scope].draft); if (state[scope].editable) { body.append(roots[scope].element); } else { destroy(roots[scope]); } badge(scope);
      }
      cleanup = (): void => { if (stopped) { return; } stopped = true; dragged = null; for (const editor of editors) { editor.destroy(); } editors.clear(); };
      flush = (): void => { if (stopped || signal.aborted || !context.current()) { return; } const scopes = new Set<BaseFilterScope>(); const visit = (node: Item): void => { if (node.kind === "group") { node.children.forEach(visit); } else if (node.advanced) { if (acceptExpression(node, false)) { scopes.add(node.scope); } } else { acceptValue(node, true); } }; Object.values(roots).forEach(visit); if (scopes.size) { submit([...scopes]); } };
      signal.addEventListener("abort", cleanup, { once: true });
      host.watch(update => { if (stopped) { return; } const editable = update.type !== "closed" && context.current() && !context.readOnly; const lock = (node: Item): void => { if (node.kind === "group") { node.children.forEach(lock); } else { if (node.valueInput) { if (propertyTextInput(node.valueInput)) { node.valueInput.setAttribute("contenteditable", String(editable)); } else { const native = node.valueInput as HTMLInputElement; native.readOnly = !editable; if (native.type === "checkbox") { native.disabled = !editable; } } } if (node.editor && node.editable) { node.editor.dispatch({ effects: node.editable.reconfigure([EditorState.readOnly.of(!editable), EditorView.editable.of(editable)]) }); } } }; Object.values(roots).forEach(lock);
        if (update.type === "closed") { cleanup(); } else if (update.type === "error") { host.status(update.message ?? "The filter could not be saved. Your draft is retained.", true); } else if (update.type === "saved") { for (const scope of ["global", "view"] as const) { badge(scope); } } }); host.layout();
    },
  };
}
