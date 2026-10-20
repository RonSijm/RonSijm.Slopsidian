import { icon } from "./icons";
import { planBaseViewConfiguration } from "./bases-view-configuration";
import type { BaseInlinePage, BaseInlinePageHost, BaseInlineSnapshot } from "./bases-inline-types";

export interface BaseResultsActions { copy(): void; csv(): void; advanced(): void }

export function baseResultsPage(actions: BaseResultsActions): BaseInlinePage {
  return { title: "Results", render(host) {
    const doc = host.document; host.contentEl.classList.add("bases-results-page"); host.contentEl.dataset.basesInlineResults = "";
    const form = doc.createElement("div"); form.className = "bases-toolbar-menu-form";
    const row = doc.createElement("label"); row.className = "input-row";
    const label = doc.createElement("span"); label.className = "input-row-label"; label.textContent = "Limit";
    const input = doc.createElement("input"); input.type = "number"; input.min = "1"; input.step = "1"; input.placeholder = "No limit";
    input.dataset.basesInlineLimit = ""; input.setAttribute("aria-label", "Limit results"); input.value = String(host.context.snapshot().model.view(host.context.snapshot().selected).limit ?? "");
    input.disabled = host.context.readOnly;
    row.append(label, input); form.append(row); host.contentEl.append(form);
    const group = doc.createElement("div"); group.className = "bases-menu-group mod-actions"; host.contentEl.append(group);
    const show = action(host, group, "Show all", "lucide-rotate-ccw", () => { host.mutate(snapshot => limitPlan(snapshot, "0")); host.close("outside"); }); show.dataset.basesInlineShowAll = "";
    show.disabled = host.context.readOnly;
    const synchronize = (): void => {
      if (!host.context.current()) return;
      if (doc.activeElement === input && host.context.pending) {
        const value = input.value === "" ? 0 : Number.parseInt(input.value, 10);
        if (Number.isSafeInteger(value) && value >= 0) show.hidden = value === 0;
      } else show.hidden = host.context.snapshot().model.view(host.context.snapshot().selected).limit === null;
    };
    input.addEventListener("input", () => {
      if (!host.context.current() || host.context.readOnly) return;
      const text = input.value, value = text === "" ? 0 : Number.parseInt(text, 10), valid = Number.isSafeInteger(value) && value >= 0;
      input.classList.toggle("mod-error", !valid); input.setAttribute("aria-invalid", String(!valid));
      if (!valid) { host.status("Enter a nonnegative whole number.", true); return; }
      host.mutate(snapshot => limitPlan(snapshot, String(value)), synchronize);
      show.hidden = value === 0;
    }, { signal: host.signal });
    input.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing && !event.defaultPrevented) { event.preventDefault(); host.close("outside"); } }, { signal: host.signal });
    action(host, group, "Copy", "lucide-copy", () => { host.close("outside"); actions.copy(); }).dataset.basesInlineCopy = "";
    action(host, group, "Export CSV", "lucide-file-down", () => { host.close("outside"); actions.csv(); }).dataset.basesInlineCsv = "";
    action(host, group, "Advanced export…", "lucide-settings", () => { host.close("switch"); actions.advanced(); }).dataset.basesAction = "export";
    host.watch(update => { if (update.type === "saved" || update.type === "settled") synchronize(); }); synchronize();
  } };
}

function limitPlan(snapshot: BaseInlineSnapshot, limit: string) {
  const view = snapshot.model.view(snapshot.selected);
  if ((view.limit ?? 0) === Number(limit)) return { source: snapshot.source, selected: snapshot.selected, names: snapshot.model.views.map(item => item.name), description: "Keep result limit", edit: { from: 0, to: 0, insert: "" } };
  return planBaseViewConfiguration(snapshot.source, snapshot.selected, { order: [...view.order], sort: view.sort.map(item => ({ ...item })), limit });
}
function action(host: BaseInlinePageHost, parent: HTMLElement, label: string, glyph: string, callback: () => void): HTMLButtonElement {
  const button = host.document.createElement("button"); button.type = "button"; button.className = "menu-item bases-toolbar-menu-item";
  const symbol = host.document.createElement("span"); symbol.className = "menu-item-icon"; symbol.append(icon(glyph));
  const title = host.document.createElement("span"); title.className = "menu-item-title"; title.textContent = label;
  button.append(symbol, title); button.addEventListener("click", () => { if (!button.disabled && host.context.current()) callback(); }, { signal: host.signal }); parent.append(button); return button;
}
