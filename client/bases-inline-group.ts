import { parseDocument } from "yaml";
import { BaseDocument, queryBase } from "./bases-model";
import { baseGroupOrderCandidates, planBaseGroupOrder } from "./bases-group-order";
import { baseGroupOrderIdentity, describeBaseGroupOrderValue, readBaseGroupOrderValues, type BaseGroupOrderValue } from "./bases-group-order-values";
import { planBaseInlineViewFields } from "./bases-inline-plan";
import { createBaseInlinePicker, createBasePropertyPicker } from "./bases-inline-sort";
import type { BaseInlinePage, BaseInlineSnapshot } from "./bases-inline-types";
import { icon } from "./icons";
import { normalizePropertyText, pastePropertyText, propertyInputValue, propertyTextInput, type PropertyInput } from "./property-input";
import { nativePropertyValue, parseNativePropertyValue } from "./property-native-values";

const message = (error: unknown): string => error instanceof Error ? error.message : String(error);
const identity = (value: BaseGroupOrderValue): string => baseGroupOrderIdentity(value)!;
const same = (left: readonly BaseGroupOrderValue[] | null, right: readonly BaseGroupOrderValue[] | null): boolean => JSON.stringify(left) === JSON.stringify(right);
const excluded = new Set(["file.file", "file.path", "file.ctime", "file.mtime", "file.name", "file.fullname", "file.basename"]);
type Candidate = { value: BaseGroupOrderValue; count: number };

/** Candidate discovery uses the same real query context, without manual visibility or limits. */
function candidates(snapshot: BaseInlineSnapshot): Candidate[] {
  const values = baseGroupOrderCandidates(snapshot.source, snapshot.selected, [...snapshot.files], snapshot.context), document = parseDocument(snapshot.source.replace(/^\ufeff/, ""), { uniqueKeys: true, intAsBigInt: true });
  const view = snapshot.model.view(snapshot.selected); document.deleteIn(["views", view.index, "groupOrder"]); document.deleteIn(["views", view.index, "limit"]);
  const result = queryBase({ text: document.toString({ lineWidth: 0 }), files: [...snapshot.files], context: snapshot.context, view: snapshot.selected, search: "", page: 0 });
  if (result.errors.length) { throw new Error(result.errors[0]); }
  const counts = new Map<string, number>();
  for (const group of result.groups) {
    if (!group.identity) { continue; } const tuple = JSON.parse(group.identity.slice(3)), value = tuple[0] === "none" ? null : tuple[1] as BaseGroupOrderValue, key = baseGroupOrderIdentity(value); if (key) { counts.set(key, group.count); }
  }
  return values.map(value => ({ value, count: counts.get(identity(value)) ?? 0 }));
}

function label(value: BaseGroupOrderValue): string { return value === null ? "No value" : typeof value === "string" ? value || "Empty text" : String(value); }

export function baseGroupPage(): BaseInlinePage {
  let removedOrder: { property: string; values: readonly BaseGroupOrderValue[] } | null = null;
  return {
    title: "Group",
    beforeClose() { removedOrder = null; },
    render(host) {
      const { document, contentEl, signal, context } = host;
      contentEl.classList.add("bases-group-page"); contentEl.dataset.basesInlineGroup = "";
      const element = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = ""): HTMLElementTagNameMap[K] => { const result = document.createElement(tag); result.className = cls; if (text) { result.textContent = text; } return result; };
      const listen = (node: EventTarget, type: string, callback: (event: Event) => void): void => { node.addEventListener(type, callback, { signal }); };
      const current = (): boolean => { if (!signal.aborted && context.current() && !context.readOnly) { return true; } host.status(context.readOnly ? "This vault is read-only. Save a local copy to edit grouping." : "This grouping owner changed. Reopen the current base.", true); return false; };
      const button = (parent: HTMLElement, text: string, action: () => void, marker: string, glyph?: string): HTMLButtonElement => { const result = element("button", glyph ? "clickable-icon" : "bases-toolbar-menu-item", glyph ? "" : text); result.type = "button"; result.setAttribute("aria-label", text); result.dataset[marker] = ""; if (glyph) { result.append(icon(glyph)); } listen(result, "click", () => { if (current()) { action(); } }); parent.append(result); return result; };
      const section = element("section", "bases-toolbar-section bases-groupby-container"), heading = element("div", "bases-toolbar-section-header", "Group by"), fields = element("div", "bases-toolbar-section-content"), row = element("div", "bases-toolbar-items bases-groupby-property-container"); section.append(heading, fields); fields.append(row); contentEl.append(section);
      const property = createBasePropertyPicker(host, row, { value: context.snapshot().model.view(context.snapshot().selected).groupBy?.property ?? null, label: "Group by", filter: key => !excluded.has(key) && context.describeProperty(key).type !== "aliases", select: value => mutateFields(value) }); property.element.classList.add("bases-groupby-property"); property.element.dataset.basesGroupProperty = "";
      const direction = createBaseInlinePicker(host, row, { value: "ASC", label: "Group order", items: () => [{ value: "ASC", display: "Ascending", icon: "arrow-up" }, { value: "DESC", display: "Descending", icon: "arrow-down" }, { value: "MANUAL", display: "Manual", icon: "grip-vertical" }], select: value => { const property = context.snapshot().model.view(context.snapshot().selected).groupBy?.property; if (property) { mutateFields(property, value as "ASC" | "DESC" | "MANUAL"); } } }); direction.element.classList.add("bases-sort-direction"); direction.element.dataset.basesGroupDirection = "";
      const remove = button(row, "Remove grouping", () => mutateFields(null), "basesGroupRemove", "x");
      const listSection = element("section", "bases-toolbar-section bases-group-list-container"), list = element("div", "bases-toolbar-items bases-group-list"), actions = element("div", "bases-group-actions"); listSection.append(list, actions); contentEl.append(listSection);
      const rows = new Map<string, HTMLElement>(), visibility = new Map<string, { token: object; visible: boolean }>(); let placement: string[] = [], selected: string | null = null, adding: HTMLElement | null = null, pendingAdd = false, renderedProperty: string | null = null, gesture = 0, dragged: string | null = null;
      signal.addEventListener("abort", () => { dragged = null; }, { once: true });
      document.addEventListener("pointerdown", () => { gesture++; }, { capture: true, signal }); document.addEventListener("keydown", () => { gesture++; }, { capture: true, signal });
      const stopAdd = (): void => { const prior = adding; adding = null; pendingAdd = false; prior?.remove(); };
      const applyOrder = (values: readonly BaseGroupOrderValue[] | ((latest: readonly BaseGroupOrderValue[]) => readonly BaseGroupOrderValue[]), saved?: () => void): void => {
        if (!current()) { return; }
        try {
          const snapshot = context.snapshot(), view = snapshot.model.view(snapshot.selected), property = view.groupBy?.property; if (!property || view.groupOrder === null) { throw new Error("Choose Manual grouping before changing group visibility."); }
          if (typeof values !== "function") { readBaseGroupOrderValues([...values]); }
          host.mutate(latest => { const current = latest.model.view(latest.selected); if (current.groupBy?.property !== property || current.groupOrder === null) { throw new Error("The grouping property or ordering mode changed. Review its current values."); } const next = readBaseGroupOrderValues([...(typeof values === "function" ? values(current.groupOrder) : values)]); if (same(current.groupOrder, next)) { return { source: latest.source, selected: latest.selected, names: latest.model.views.map(view => view.name), edit: { from: 0, to: 0, insert: "" }, description: "Keep the acknowledged group order." }; } return planBaseGroupOrder(latest.source, latest.selected, { mode: "manual", values: next }); }, () => { saved?.(); synchronize(); });
        } catch (error) { host.status(message(error), true); }
      };
      const mutateFields = (next: string | null, mode?: "ASC" | "DESC" | "MANUAL"): void => {
        if (!current()) { return; }
        try {
          let cache: typeof removedOrder = null, changed = false;
          host.mutate(latest => {
            const live = latest.model.view(latest.selected); changed = next !== (live.groupBy?.property ?? null);
            const noChange = () => ({ source: latest.source, selected: latest.selected, names: latest.model.views.map(view => view.name), edit: { from: 0, to: 0, insert: "" }, description: "Keep the acknowledged grouping." });
            if (next === null) { return !live.groupBy ? noChange() : planBaseInlineViewFields(latest.source, latest.selected, { groupBy: null }); }
            const requested = mode ?? (live.groupOrder !== null ? "MANUAL" : live.groupBy?.direction ?? "ASC"), order = requested === "MANUAL" ? changed ? [] : live.groupOrder ?? (removedOrder?.property === next ? [...removedOrder.values] : []) : null;
            if (requested === "MANUAL") { const preview = changed ? planBaseInlineViewFields(latest.source, latest.selected, { groupBy: { property: next, direction: live.groupBy?.direction ?? "ASC" }, groupOrder: null }).source : latest.source; candidates({ ...latest, source: preview, model: new BaseDocument(preview) }); }
            const keptDirection = requested === "MANUAL" ? live.groupBy?.direction ?? "ASC" : requested;
            cache = !changed && live.groupOrder !== null && requested !== "MANUAL" ? { property: next, values: [...live.groupOrder] } : null;
            if (!changed && live.groupBy?.direction === keptDirection && same(live.groupOrder, order)) { return noChange(); }
            return planBaseInlineViewFields(latest.source, latest.selected, { groupBy: { property: next, direction: keptDirection }, groupOrder: order });
          }, () => { removedOrder = cache; if (changed) { removedOrder = null; stopAdd(); } synchronize(); });
        } catch (error) { host.status(message(error), true); }
      };
      const ordered = (): Candidate[] => {
        const snapshot = context.snapshot(), view = snapshot.model.view(snapshot.selected); if (!view.groupBy) { return []; }
        const available = candidates(snapshot), byKey = new Map(available.map(item => [identity(item.value), item])), result: Candidate[] = [];
        for (const value of view.groupOrder ?? []) { const key = identity(value); result.push(byKey.get(key) ?? { value, count: 0 }); byKey.delete(key); }
        const sort = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }); result.push(...[...byKey.values()].sort((a, b) => sort.compare(label(a.value), label(b.value)))); return result;
      };
      const move = (key: string, delta: number): void => { if (!current()) { return; } const snapshot = context.snapshot(), order = snapshot.model.view(snapshot.selected).groupOrder; if (order === null || !order.some(value => identity(value) === key)) { return; } const at = placement.indexOf(key), to = Math.max(0, Math.min(placement.length - 1, at + delta)); if (at < 0 || at === to) { return; } const [held] = placement.splice(at, 1); placement.splice(to, 0, held); const desired = [...placement], before = document.activeElement, epoch = gesture; applyOrder(latest => [...latest].sort((a, b) => desired.indexOf(identity(a)) - desired.indexOf(identity(b))), () => { if (current() && gesture === epoch && (document.activeElement === before || document.activeElement === document.body || !before?.isConnected)) { rows.get(key)?.focus(); } }); };
      const startAdd = (): void => {
        if (adding) { adding.querySelector<HTMLElement>("[data-bases-group-add-value]")?.focus(); return; }
        const snapshot = context.snapshot(), view = snapshot.model.view(snapshot.selected); if (!view.groupBy || view.groupOrder === null) { return; }
        const descriptor = context.describeProperty(view.groupBy.property), type = descriptor.type;
        if (!["text", "number", "checkbox", "multitext", "tags", "aliases"].includes(type)) { host.status("This group type needs source editing. Existing group values are retained.", true); return; }
        adding = element("div", "bases-toolbar-menu-item bases-group-row is-editing"); adding.dataset.basesGroupAddRow = ""; const text = type !== "checkbox" && type !== "number", input: PropertyInput = text ? element("div", "metadata-input-longtext") : element("input", "metadata-input " + (type === "number" ? "metadata-input-number" : "metadata-input-checkbox")); input.dataset.basesGroupAddValue = ""; input.setAttribute("aria-label", "New group value"); let composing = false;
        if (text) { const editor = input as HTMLDivElement; editor.dataset.propertyText = ""; editor.setAttribute("contenteditable", "true"); editor.setAttribute("role", "textbox"); editor.setAttribute("aria-multiline", "true"); editor.setAttribute("placeholder", "Value"); editor.tabIndex = 0; listen(editor, "input", event => { if (!composing && !(event as InputEvent).isComposing) { normalizePropertyText(editor, event as InputEvent); } }); listen(editor, "paste", event => pastePropertyText(editor, event as ClipboardEvent)); }
        else { const native = input as HTMLInputElement; native.type = type === "checkbox" ? "checkbox" : "number"; if (type === "number") { native.step = "any"; } } listen(input, "compositionstart", () => { composing = true; }); listen(input, "compositionend", () => { composing = false; }); adding.append(icon(descriptor.icon), input); list.append(adding);
        const accept = (trim = false): void => { if (!adding || pendingAdd || composing || !current()) { return; } const raw = propertyInputValue(input), native = propertyTextInput(input) ? null : input as HTMLInputElement; let value: BaseGroupOrderValue = trim && propertyTextInput(input) ? raw.trimEnd() : raw; if (type === "number" && native?.validity?.badInput) { host.status("Enter a finite, safely representable number.", true); return; } if (type === "checkbox") { value = native!.checked; } else if (!value) { return; } else if (type === "number") { try { const parsed = parseNativePropertyValue(nativePropertyValue("number", null)!, raw, true); if (!parsed.changed || parsed.value === null) { return; } value = parsed.value; } catch (error) { host.status(message(error), true); return; } }
          try { const checked = readBaseGroupOrderValues([value])[0]; pendingAdd = true; applyOrder(latest => latest.some(item => identity(item) === identity(checked)) ? latest : [...latest, checked], () => { stopAdd(); }); } catch (error) { host.status(message(error), true); }
        };
        button(adding, "Add group", () => accept(), "basesGroupAddCommit", "plus");
        listen(input, "keydown", event => { const key = event as KeyboardEvent; if (key.isComposing) { return; } if (key.key === "Enter") { if (key.shiftKey && propertyTextInput(input)) { return; } key.preventDefault(); if (type === "checkbox") { stopAdd(); } else { accept(); } } else if (key.key === "Escape") { key.preventDefault(); key.stopPropagation(); stopAdd(); if (context.current() && !context.readOnly) { add.focus(); } else { host.close("escape"); } } }); listen(input, "change", () => { if (type === "checkbox") { accept(); } }); listen(input, "blur", () => { if (type !== "checkbox") { accept(true); } }); input.focus(); host.layout();
      };
      const add = button(actions, "Add group", startAdd, "basesGroupAdd", "plus"), toggle = button(actions, "Hide all", () => { const snapshot = context.snapshot(), view = snapshot.model.view(snapshot.selected); if (view.groupOrder === null) { return; } const values = ordered(), anyVisible = values.some(item => visibility.get(identity(item.value))?.visible ?? view.groupOrder!.some(value => identity(value) === identity(item.value))), token = {}; for (const item of values) { visibility.set(identity(item.value), { token, visible: !anyVisible }); } applyOrder(anyVisible ? [] : values.map(item => item.value), () => { for (const [key, state] of visibility) { if (state.token === token) { visibility.delete(key); } } }); synchronize(); }, "basesGroupToggleAll");
      const synchronize = (): void => {
        if (signal.aborted || !context.current()) { return; }
        const snapshot = context.snapshot(), view = snapshot.model.view(snapshot.selected), grouped = Boolean(view.groupBy), manual = view.groupOrder !== null;
        const changedProperty = renderedProperty !== null && renderedProperty !== view.groupBy?.property; if (changedProperty) { removedOrder = null; stopAdd(); placement = []; visibility.clear(); } renderedProperty = view.groupBy?.property ?? null;
        property.setValue(view.groupBy?.property ?? null); property.setDisabled(context.readOnly); direction.setValue(manual ? "MANUAL" : view.groupBy?.direction ?? "ASC"); direction.setDisabled(!grouped || context.readOnly); remove.disabled = !grouped || context.readOnly; add.disabled = toggle.disabled = context.readOnly; listSection.hidden = !grouped || !manual;
        if (!grouped || !manual) { rows.clear(); placement = []; visibility.clear(); list.replaceChildren(); stopAdd(); host.layout(); return; }
        if (view.groupOrderIssue) { host.status(view.groupOrderIssue, true); listSection.hidden = true; return; }
        try {
          const available = ordered(), byKey = new Map(available.map(item => [identity(item.value), item])); placement = placement.filter(key => byKey.has(key)); for (const item of available) { const key = identity(item.value); if (!placement.includes(key)) { placement.push(key); } } const values = placement.map(key => byKey.get(key)!), live = new Set<string>();
          for (const [index, item] of values.entries()) {
            const key = identity(item.value); live.add(key); let row = rows.get(key);
            if (!row) {
              row = element("div", "bases-toolbar-menu-item bases-group-row"); row.tabIndex = 0; row.dataset.basesGroupValue = key; const handle = element("div", "grip-handle"); handle.append(icon("grip-vertical")); const checked = element("input"); checked.type = "checkbox"; checked.dataset.basesGroupVisible = ""; checked.setAttribute("aria-label", "Show " + label(item.value)); const name = element("div", "bases-toolbar-menu-item-name", label(item.value)), count = element("div", "bases-group-row-count"); row.append(handle, checked, name, count); const controls = element("div", "bases-group-row-actions"); row.append(controls);
              handle.dataset.basesGroupGrip = ""; listen(handle, "dragstart", event => { if (!current() || !checked.checked) { event.preventDefault(); return; } dragged = key; (event as DragEvent).dataTransfer?.setData("application/x-slopsidian-base-group", "owned"); }); listen(handle, "dragend", () => { dragged = null; }); listen(row, "dragover", event => { if (dragged && current()) { event.preventDefault(); } }); listen(row, "drop", event => { const held = dragged; dragged = null; if (!held || !current()) { return; } event.preventDefault(); event.stopPropagation(); move(held, placement.indexOf(key) - placement.indexOf(held)); });
              const update = (visible: boolean): void => { if (!current()) { return; } const token = {}; visibility.set(key, { token, visible }); applyOrder(latest => visible ? latest.some(value => identity(value) === key) ? latest : [...latest, item.value] : latest.filter(value => identity(value) !== key), () => { if (visibility.get(key)?.token === token) { visibility.delete(key); } }); synchronize(); };
              listen(checked, "change", () => update(checked.checked)); listen(row, "click", event => { const target = event.target as Element | null; if (target !== checked && !target?.closest?.("button")) { row!.focus(); selected = key; update(!checked.checked); } });
              button(controls, "Move group up", () => move(key, -1), "basesGroupUp", "chevron-up"); button(controls, "Move group down", () => move(key, 1), "basesGroupDown", "chevron-down");
              listen(row, "focusin", () => { selected = key; }); listen(row, "keydown", event => { const pressed = event as KeyboardEvent; if (pressed.isComposing) { return; } if (pressed.altKey && ["ArrowUp", "ArrowDown"].includes(pressed.key)) { pressed.preventDefault(); move(key, pressed.key === "ArrowUp" ? -1 : 1); } else if (pressed.target === row && ["Enter", " "].includes(pressed.key)) { pressed.preventDefault(); update(!checked.checked); } else if (pressed.target === row && ["ArrowUp", "ArrowDown"].includes(pressed.key)) { pressed.preventDefault(); const siblings = placement.flatMap(key => rows.get(key) ? [rows.get(key)!] : []), at = siblings.indexOf(row!); siblings[Math.max(0, Math.min(siblings.length - 1, at + (pressed.key === "ArrowUp" ? -1 : 1)))]?.focus(); } }); rows.set(key, row);
            }
            const visible = visibility.get(key)?.visible ?? view.groupOrder!.some(value => identity(value) === key); row.classList.toggle("mod-hidden", !visible); row.querySelector<HTMLElement>("[data-bases-group-grip]")!.draggable = visible && !context.readOnly; row.querySelector<HTMLInputElement>("[data-bases-group-visible]")!.checked = visible; row.querySelector<HTMLInputElement>("[data-bases-group-visible]")!.disabled = context.readOnly; row.querySelector<HTMLElement>(".bases-group-row-count")!.textContent = String(item.count); row.setAttribute("aria-label", describeBaseGroupOrderValue(item.value)); if (list.children[index] !== row) { list.insertBefore(row, list.children[index] ?? null); }
          }
          for (const [key, row] of rows) { if (!live.has(key)) { row.remove(); rows.delete(key); } } if (adding && list.children[list.children.length - 1] !== adding) { list.append(adding); }
          toggle.textContent = values.some(item => visibility.get(identity(item.value))?.visible ?? view.groupOrder!.some(value => identity(value) === identity(item.value))) ? "Hide all" : "Show all"; toggle.setAttribute("aria-label", toggle.textContent); if (selected && !rows.has(selected)) { selected = null; } host.layout();
        } catch (error) { host.status(message(error), true); }
      };
      host.watch(update => { if (update.type === "saved") { synchronize(); } else if (update.type === "error") { pendingAdd = false; host.status(update.message ?? "The group change was refused. Your draft is retained.", true); } if (update.type === "closed" || !context.current() || context.readOnly) { property.setDisabled(true); direction.setDisabled(true); add.disabled = toggle.disabled = remove.disabled = true; for (const row of rows.values()) { const checkbox = row.querySelector<HTMLInputElement>("[data-bases-group-visible]"); if (checkbox) { checkbox.disabled = true; } } const input = adding?.querySelector<PropertyInput>("[data-bases-group-add-value]"); if (input) { if (propertyTextInput(input)) { input.setAttribute("contenteditable", "false"); } else { input.readOnly = true; } } } }); synchronize();
    },
  };
}
