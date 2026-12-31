import { planBaseReferenceRewrite, type BaseReferencePlan } from "./bases-reference-rewrite";
import type { BaseInlinePage, BaseInlinePageHost, BaseInlineSnapshot } from "./bases-inline-types";

/** An explicit preserve-references extension, using the same reviewed source
 * and expected-version writer as the other standalone and embedded controls. */
export function baseFormulaReferenceRenamePage(name: string, propertyPage: (name: string) => BaseInlinePage): BaseInlinePage {
  return { title: "Rename formula and references", render(host: BaseInlinePageHost): void {
    const doc = host.document, root = doc.createElement("div"); root.className = "bases-toolbar-menu-container mod-form"; root.dataset.basesInlineReferenceRename = name;
    const help = doc.createElement("p"); help.textContent = "Rename this formula and preserve its references. This extension updates the exact source spans shown below; unrelated YAML is retained.";
    const label = doc.createElement("label"); label.textContent = "New formula name";
    const input = doc.createElement("input"); input.type = "text"; input.value = name; input.maxLength = 128; input.setAttribute("aria-label", "New formula name"); input.dataset.basesInlineReferenceName = ""; label.append(input);
    const description = doc.createElement("p"); description.setAttribute("role", "status"); description.setAttribute("aria-live", "polite"); description.dataset.basesInlineReferenceStatus = "";
    const changes = doc.createElement("ul"), preview = doc.createElement("pre"); preview.dataset.basesInlineReferencePreview = ""; preview.hidden = true; preview.tabIndex = 0; preview.setAttribute("aria-label", "Exact resulting Bases source"); Object.assign(preview.style, { whiteSpace: "pre-wrap", overflow: "auto", maxHeight: "16rem" });
    const actions = doc.createElement("div"); actions.className = "bases-inline-property-actions";
    const review = doc.createElement("button"); review.type = "button"; review.textContent = "Review changes"; review.dataset.basesInlineReferenceReview = "";
    const apply = doc.createElement("button"); apply.type = "button"; apply.textContent = "Rename and update references"; apply.className = "mod-cta"; apply.dataset.basesInlineReferenceApply = "";
    const cancel = doc.createElement("button"); cancel.type = "button"; cancel.textContent = "Cancel"; cancel.dataset.basesInlineReferenceCancel = "";
    actions.append(cancel, review, apply); root.append(help, label, description, changes, preview, actions); host.contentEl.append(root);
    let reviewed: { snapshot: BaseInlineSnapshot; plan: BaseReferencePlan; destination: string } | null = null, saving = false;
    const owned = (): boolean => !host.signal.aborted && root.isConnected && host.context.current();
    const current = (): boolean => owned() && root.checkVisibility() && !host.context.readOnly;
    const renderState = (): void => { const disabled = !current() || saving || host.context.pending; input.readOnly = disabled; review.disabled = disabled; apply.disabled = disabled || !reviewed; cancel.disabled = saving; root.setAttribute("aria-busy", String(saving || host.context.pending)); host.layout(); };
    const invalidate = (message = ""): void => { reviewed = null; description.textContent = message; changes.replaceChildren(); preview.textContent = ""; preview.hidden = true; renderState(); };
    const prepare = (): void => {
      if (!current() || saving || host.context.pending) return;
      try {
        const snapshot = host.context.snapshot(), destination = input.value, plan = planBaseReferenceRewrite(snapshot.source, snapshot.selected, { kind: "formula", from: name, to: destination });
        reviewed = { snapshot, plan, destination }; description.textContent = "Review the resulting source before applying this rename."; changes.replaceChildren();
        for (const text of [...plan.changes, ...plan.warnings]) { const item = doc.createElement("li"); item.textContent = text; changes.append(item); }
        preview.textContent = plan.source; preview.hidden = false; renderState();
      } catch (error) { invalidate(error instanceof Error ? error.message : String(error)); }
    };
    const submit = (): void => {
      const request = reviewed; if (!request || !current() || saving || host.context.pending) return;
      saving = true; renderState();
      void host.context.mutate(snapshot => {
        // The shared actor owns a submitted intent through close and its own
        // receipt. UI teardown must not revoke an already accepted write.
        if (snapshot.source !== request.snapshot.source || snapshot.version !== request.snapshot.version || snapshot.selected !== request.snapshot.selected) throw Error("The reviewed Bases source changed. Review the current source again before renaming.");
        return request.plan;
      }).then(() => { if (owned()) host.replace(propertyPage(request.destination)); }, error => {
        if (owned()) { saving = false; invalidate(error instanceof Error ? error.message : String(error)); }
      });
    };
    const leave = (): void => { if (current() && !saving) host.replace(propertyPage(name)); };
    input.addEventListener("input", () => { if (!saving) invalidate(); }, { signal: host.signal });
    review.addEventListener("click", prepare, { signal: host.signal }); apply.addEventListener("click", submit, { signal: host.signal }); cancel.addEventListener("click", leave, { signal: host.signal });
    root.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !current()) return;
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); leave(); }
      else if (event.key === "Enter" && event.target === input) { event.preventDefault(); event.stopPropagation(); reviewed ? submit() : prepare(); }
    }, { signal: host.signal });
    host.watch(update => {
      if (update.type === "saved" && !saving && reviewed) invalidate("The saved source changed. Review its current references again.");
      else renderState();
    });
    renderState(); input.focus({ preventScroll: true }); input.select();
  } };
}
