import type { App } from "./app";
import { BaseNoteCreationReview, baseNoteCreationOutcome, MAX_BASE_NOTE_BODY, MAX_BASE_NOTE_PROPERTIES, MAX_BASE_NOTE_VALUE, type BaseNoteCreationAuthority, type BaseNoteDraft, type BaseNotePropertyDraft } from "./bases-note-creation";
import type { BaseNoteDefaults } from "./bases-note-defaults";
import { baseCreationFolder, type BaseCreationSettings } from "./bases-creation-settings";
import { BaseNoteTemplateBinding, type BaseNoteTemplateSeed } from "./bases-note-template";
import { BaseNoteInferenceBinding, type BaseNoteInferenceBaseline } from "./bases-note-inference-binding";
import { propertyTypes } from "./property-types";
import { Modal, Notice } from "./ui";
import type { TFile } from "./vault";

interface PropertyControls { root: HTMLElement; name: HTMLInputElement; type: HTMLSelectElement; value: HTMLTextAreaElement; checked: HTMLInputElement; assigned: HTMLOutputElement; origin?: string }
interface InferenceResult { readonly defaults: BaseNoteDefaults; readonly baselines: readonly BaseNoteInferenceBaseline[] }
interface CreationOptions { settings: BaseCreationSettings; inferenceBaselines?: readonly BaseNoteInferenceBaseline[]; reinfer?: (name: string) => InferenceResult; initialName?: string; nameForFolder?: (folder: string | null) => string }

export class BaseNoteCreationModal extends Modal {
  private readonly name = document.createElement("input");
  private readonly body = document.createElement("textarea");
  private readonly editor = document.createElement("fieldset");
  private readonly rows = document.createElement("div");
  private readonly count = document.createElement("output");
  private readonly add = document.createElement("button");
  private readonly preview = document.createElement("section");
  private readonly status = document.createElement("p");
  private readonly action = document.createElement("button");
  private readonly back = document.createElement("button");
  private readonly controls: PropertyControls[] = [];
  private readonly templateInfo = document.createElement("section");
  private readonly preserved = document.createElement("div");
  private readonly removed = new Set<string>();
  private template?: BaseNoteTemplateBinding;
  private inferred?: BaseNoteInferenceBinding;
  private loading = false;
  private templateError = "";
  private defaultsSummary?: HTMLElement;
  private inferenceWarnings?: HTMLElement;
  private readonly refs: ReturnType<App["core"]["on"]>[] = [];
  private readonly inferenceRefs: ReturnType<App["core"]["on"]>[] = [];
  private review: BaseNoteCreationReview | null = null;
  private busy = false;
  private runOwner: object | null = null;
  private terminal = false;
  private stale = false;
  private readonly pending = new Set<Promise<void>>();
  private readonly cleanupErrors: unknown[] = [];
  get settled(): Promise<void> { return this.drain(); }
  private async drain(): Promise<void> { while (this.pending.size) await Promise.allSettled([...this.pending]); if (this.cleanupErrors.length) throw new AggregateError(this.cleanupErrors, "Note creation cleanup failed."); }
  private track(operation: Promise<void>): void { this.pending.add(operation); void operation.then(() => this.pending.delete(operation), error => { this.pending.delete(operation); this.cleanupErrors.push(error); }); }

  constructor(app: App, private readonly source: TFile, private readonly suggestions: readonly string[], private readonly lineEnding: "\n" | "\r\n", private readonly authority: BaseNoteCreationAuthority & { closed(): void }, private readonly defaults?: BaseNoteDefaults, private readonly options?: CreationOptions) {
    super(app); this.setTitle("Create note from base"); this.modalEl.dataset.basesNoteCreation = ""; this.modalEl.classList.add("bases-note-creation-modal");
    const folder = baseCreationFolder(options?.settings ?? { folder: "", template: "" }, null, defaults?.folder ?? null);
    this.name.type = "text"; this.name.value = options?.initialName ?? (folder !== null ? folder + "/New note" : "New note"); this.name.maxLength = 4096; this.name.spellcheck = false; this.name.dataset.basesNoteName = "";
    this.body.rows = 4; this.body.maxLength = MAX_BASE_NOTE_BODY; this.body.dataset.basesNoteBody = "";
    this.status.dataset.basesNoteStatus = ""; this.status.setAttribute("role", "status"); this.status.setAttribute("aria-live", "polite");
    this.count.dataset.basesNoteCount = ""; this.rows.dataset.basesNoteProperties = ""; this.preview.dataset.basesNotePreview = ""; this.preview.hidden = true;
  }
  override onOpen(): void {
    const intro = document.createElement("p"), nameLabel = document.createElement("label"), bodyLabel = document.createElement("label"), legend = document.createElement("legend"), actions = document.createElement("div"), cancel = document.createElement("button"), endings = document.createElement("p");
    intro.textContent = "Create one Markdown note. A saved template supplies properties when configured; otherwise required filter values are suggested. You can edit or remove defaults. Other filters, search or limits can still hide the note. Review its destination and exact text before creating it.";
    legend.textContent = "New Markdown note"; nameLabel.append("Note name or path in an existing folder", this.name); bodyLabel.append("Note body (optional)", this.body);
    this.add.type = "button"; this.add.textContent = "Add property"; this.add.dataset.basesNoteAdd = ""; this.add.addEventListener("click", () => this.addProperty());
    endings.textContent = "New file: UTF-8 without BOM, " + (this.lineEnding === "\r\n" ? "CRLF" : "LF") + " line endings. Review the exact note text before creation.";
    this.preserved.dataset.basesNotePreserved = ""; this.templateInfo.dataset.basesNoteTemplate = "";
    this.editor.append(legend, nameLabel, this.rows, this.preserved, this.count, this.add, bodyLabel, endings);
    this.action.type = this.back.type = cancel.type = "button"; this.action.textContent = "Review note"; this.action.dataset.basesNoteReview = ""; this.action.addEventListener("click", () => { this.track(this.run()); });
    this.back.textContent = "Edit draft"; this.back.dataset.basesNoteBack = ""; this.back.hidden = true; this.back.addEventListener("click", () => this.editDraft());
    cancel.textContent = "Cancel"; cancel.dataset.basesNoteCancel = ""; cancel.addEventListener("click", () => this.close()); actions.className = "bases-note-actions"; actions.append(this.action, this.back, cancel);
    const inference = document.createElement("div"); inference.dataset.basesNoteDefaults = "";
    const warnings = [...(this.defaults?.warnings ?? [])];
    if (this.defaults?.folder != null && this.defaults.folder && !this.app.vault.getFolderByPath(this.defaults.folder)) warnings.push("The suggested folder does not exist. Choose an existing folder; no folder will be created automatically.");
    const summary = this.defaultsSummary = document.createElement("p"); summary.textContent = this.options?.settings.template ? "Loading saved template properties…" : (this.defaults?.properties.length ?? 0) + " properties suggested from the active filters."; inference.append(summary);
    if (warnings.length) { const list = this.inferenceWarnings = document.createElement("ul"); for (const warning of warnings) { const item = document.createElement("li"); item.textContent = warning; list.append(item); } inference.append(list); }
    this.contentEl.append(intro, inference, this.templateInfo, this.editor, this.preview, actions, this.status);
    this.refs.push(this.app.core.on("changed", () => { if (!this.authority.current(false)) { this.invalidate(); } }));
    if (this.options?.settings.template) { this.loading = true; this.track(this.loadTemplate(this.options.settings.template)); }
    else this.track(this.loadInferred());
    this.updateCount(); this.lock(); this.name.focus();
  }
  private async loadTemplate(path: string): Promise<void> {
    try {
      const proof = await BaseNoteTemplateBinding.load(this.app, path, () => this.current());
      if (!this.current()) { proof.close(); return; } this.template = proof;
      const seed = proof.seed, folder = baseCreationFolder(this.options!.settings, seed ? path : null, this.defaults?.folder ?? null);
      if (this.inferenceWarnings) this.inferenceWarnings.hidden = Boolean(seed);
      this.name.value = this.options?.nameForFolder?.(folder) ?? (folder === null ? "New note" : folder + "/New note");
      const description = document.createElement("p"); description.textContent = seed ? "Saved template: " + path + ". Only its properties are copied; its body is excluded and placeholders stay literal." : "Configured template " + path + " is missing. Filter suggestions are shown instead. Creation will refuse if that template appears before confirmation."; this.templateInfo.append(description);
      if (seed) this.renderSeed(seed, true);
      else await this.loadInferred();
      const retire = (): void => { if (!proof.current()) this.invalidate(); };
      for (const event of ["create", "modify", "delete", "rename"] as const) this.refs.push(this.app.vault.on(event, retire));
      this.refs.push(this.app.workspace.on("editor-change", retire));
    } catch (error) { if (this.isOpen) { this.templateError = error instanceof Error ? error.message : String(error); this.defaultsSummary!.textContent = "Template properties were not loaded."; this.status.textContent = this.templateError + " Close this draft and use New note defaults to change the template."; } }
    finally { this.loading = false; if (this.isOpen) { this.lock(); this.updateCount(); } }
  }
  private seed(): BaseNoteTemplateSeed | null { return this.template?.seed ?? this.inferred?.seed ?? null; }
  private renderSeed(seed: BaseNoteTemplateSeed, template: boolean, fields = seed.properties.map(field => ({ field, origin: field.name as string | undefined }))): void {
    const details = document.createElement("details"), label = document.createElement("summary"), text = document.createElement("pre");
    label.textContent = template ? "Saved template properties" : "Inferred filter and view properties";
    if (template) text.dataset.basesNoteTemplateSource = ""; else text.dataset.basesNoteInferredSource = "";
    text.textContent = seed.frontmatter || "(no properties)"; details.append(label, text); this.templateInfo.append(details);
    for (const { field, origin } of fields) if (!origin || !this.removed.has(origin) || field.name !== origin) this.addProperty(field, origin);
    for (const name of seed.preserved) {
      if (this.removed.has(name)) continue;
      const row = document.createElement("div"), title = document.createElement("code"), remove = document.createElement("button"); row.className = "bases-note-preserved-property"; title.textContent = name; remove.type = "button"; remove.textContent = "Remove"; remove.dataset.basesNotePreservedRemove = name;
      remove.addEventListener("click", () => { if (!this.current() || this.busy || this.review) return; this.removed.add(name); row.remove(); this.updateCount(); });
      row.append(title, template ? " — kept as written in the template " : " — inferred value kept in the source preview ", remove); this.preserved.append(row);
    }
    this.updateCount();
  }
  private async loadInferred(): Promise<void> {
    if (!this.defaults?.seed) { for (const field of this.defaults?.properties ?? []) this.addProperty(field); return; }
    this.loading = true;
    try {
      const proof = await BaseNoteInferenceBinding.load(this.app, this.defaults.seed, this.defaults.dependencies ?? [], this.options?.inferenceBaselines ?? [], () => this.current(), this.defaults.prototypeTypes);
      if (!this.current()) { proof.close(); return; } this.useInference(proof); this.renderSeed(proof.seed, false);
    } catch (error) {
      if (this.isOpen) { this.templateError = error instanceof Error ? error.message : String(error); this.defaultsSummary!.textContent = "Inferred properties were not loaded."; this.status.textContent = this.templateError + " Close this draft and refresh the base before reviewing again."; }
    } finally { this.loading = false; if (this.isOpen) { this.lock(); this.updateCount(); } }
  }
  private useInference(proof: BaseNoteInferenceBinding): void {
    this.inferred?.close(); this.inferenceRefs.splice(0).forEach(ref => ref.emitter.offref(ref)); this.inferred = proof;
    const retire = (): void => { if (!proof.current()) this.invalidate(); };
    for (const event of ["create", "modify", "delete", "rename"] as const) this.inferenceRefs.push(this.app.vault.on(event, retire));
    this.inferenceRefs.push(this.app.workspace.on("editor-change", retire));
  }
  private async refreshInferred(): Promise<void> {
    if (this.template?.seed || !this.inferred || !this.defaults?.fileDependent || !this.options?.reinfer) return;
    const next = this.options.reinfer(this.name.value), seed = next.defaults.seed;
    if (!seed) throw new Error("The chosen destination cannot supply a complete inferred preview. Review its name and defaults again.");
    if (seed.frontmatter === this.inferred.seed.frontmatter && JSON.stringify(next.defaults.dependencies ?? []) === JSON.stringify(this.defaults.dependencies ?? [])) return;
    const before = this.inferred.seed, draft = this.draft(), removed = new Set(draft.removedProperties);
    const overrides = this.controls.flatMap(row => {
      const field = { name: row.name.value, type: row.type.value, text: row.value.value, checked: row.checked.checked }, original = before.properties.find(p => p.name === row.origin);
      return !original || Object.keys(field).some(key => Reflect.get(field, key) !== Reflect.get(original, key)) ? [{ field, origin: row.origin }] : [];
    });
    const fields = seed.properties.filter(field => !removed.has(field.name) && !overrides.some(row => row.origin === field.name)).map(field => ({ field, origin: field.name as string | undefined })).concat(overrides);
    if (fields.length > MAX_BASE_NOTE_PROPERTIES) throw new Error("The new destination and your edits need more than 16 editable rows. Remove a row before reviewing again; your draft is retained.");
    const proof = await BaseNoteInferenceBinding.load(this.app, seed, next.defaults.dependencies ?? [], next.baselines, () => this.current(), next.defaults.prototypeTypes);
    if (!this.current()) { proof.close(); throw new Error("The base or its context changed while refreshing the chosen destination."); }
    this.useInference(proof); this.removed.clear(); removed.forEach(name => this.removed.add(name)); this.rows.replaceChildren(); this.controls.splice(0); this.preserved.replaceChildren();
    this.templateInfo.querySelector("[data-bases-note-inferred-source]")?.closest("details")?.remove();
    const busy = this.busy; this.busy = false; try { this.renderSeed(seed, false, fields); } finally { this.busy = busy; }
  }
  private addProperty(initial?: BaseNotePropertyDraft, origin?: string): void {
    if (this.busy || this.review || !this.current() || this.controls.length >= MAX_BASE_NOTE_PROPERTIES) { return; }
    const row = document.createElement("section"), name = document.createElement("input"), type = document.createElement("select"), value = document.createElement("textarea"), checked = document.createElement("input"), assigned = document.createElement("output"), remove = document.createElement("button"), nameLabel = document.createElement("label"), typeLabel = document.createElement("label"), valueLabel = document.createElement("label"), checkedLabel = document.createElement("label"), choices = document.createElement("datalist");
    row.className = "bases-note-property"; row.dataset.basesNoteProperty = "";
    name.type = "text"; name.maxLength = 256; name.dataset.basesNotePropertyName = ""; choices.id = "bases-note-keys-" + crypto.randomUUID(); name.setAttribute("list", choices.id);
    for (const suggestion of this.suggestions) { choices.append(new Option(suggestion, suggestion)); }
    name.value = this.suggestions.find(suggestion => !this.controls.some(control => control.name.value.toLowerCase() === suggestion.toLowerCase())) ?? "";
    type.dataset.basesNotePropertyType = ""; for (const widget of propertyTypes) { type.add(new Option(widget, widget)); }
    value.rows = 2; value.maxLength = MAX_BASE_NOTE_VALUE; value.dataset.basesNotePropertyValue = ""; checked.type = "checkbox"; checked.dataset.basesNotePropertyChecked = "";
    assigned.dataset.basesNotePropertyAssigned = ""; nameLabel.append("Property name", name, choices); typeLabel.append("Property type", type); valueLabel.append("Value (one item per line for lists)", value); checkedLabel.append(checked, "Checked"); checkedLabel.className = "bases-note-checkbox";
    remove.type = "button"; remove.textContent = "Remove property"; remove.dataset.basesNotePropertyRemove = "";
    const control: PropertyControls = { root: row, name, type, value, checked, assigned, origin }; this.controls.push(control);
    const sync = (): void => {
      try {
        const widget = name.value ? this.app.metadataTypeManager.getAssignedWidget(name.value) : null;
        if (widget !== null) { if (![...type.options].some(option => option.value === widget)) { type.add(new Option(widget + " (unsupported)", widget)); } type.value = widget; }
        type.disabled = widget !== null; assigned.textContent = widget !== null ? "Assigned type: " + widget : "Type applies to this new value; the vault's type registry is unchanged.";
        checkedLabel.hidden = type.value !== "checkbox"; valueLabel.hidden = type.value === "checkbox";
      } catch (error) { this.status.textContent = error instanceof Error ? error.message : String(error); }
    };
    name.addEventListener("input", sync); type.addEventListener("change", sync);
    remove.addEventListener("click", () => { if (this.busy || this.review || !this.current()) { return; } const index = this.controls.indexOf(control); if (index >= 0) { this.controls.splice(index, 1); row.remove(); this.updateCount(); this.add.focus(); } });
    if (initial) { name.value = initial.name; type.value = initial.type; value.value = initial.text; checked.checked = initial.checked; }
    row.append(nameLabel, typeLabel, assigned, valueLabel, checkedLabel, remove); this.rows.append(row); sync(); this.updateCount(); if (!initial) name.focus();
  }
  private updateCount(): void {
    const seed = this.seed(), template = Boolean(this.template?.seed);
    this.count.textContent = this.controls.length + (seed ? " editable properties (up to 16); " + this.preserved.children.length + (template ? " other template properties kept as written." : " other inferred values kept in the source preview.") : " of 16 properties");
    if (seed && this.defaultsSummary) this.defaultsSummary.textContent = this.controls.length + " editable properties; " + this.preserved.children.length + (template ? " other template properties are kept as written. Filter values are not added while a saved template is used." : " other inferred properties are kept in the source preview. Defaults come from required filters and visible note columns. File-based defaults refresh from the chosen destination on review; a new note may still be hidden by filters.");
    this.add.disabled = this.controls.length >= MAX_BASE_NOTE_PROPERTIES;
  }
  private draft(): BaseNoteDraft { const removed = new Set(this.removed); for (const field of this.seed()?.properties ?? []) if (!this.controls.some(row => row.origin === field.name && row.name.value === field.name)) removed.add(field.name); return { body: this.body.value, lineEnding: this.lineEnding, properties: this.controls.map(row => ({ name: row.name.value, type: row.type.value, text: row.value.value, checked: row.checked.checked })), removedProperties: [...removed] }; }
  private current(): boolean { return this.isOpen && this.containerEl.isConnected && !this.stale && !this.app.vault.readOnly && this.authority.current(false) && (!this.template || this.template.current()) && (!this.inferred || this.inferred.current()); }
  invalidate(): void {
    if (this.review?.creating || this.terminal) { return; }
    this.stale = true; this.status.textContent = this.review ? baseNoteCreationOutcome(this.review.receipt, "The base or its query changed. Close and review again.") : "The base or its query changed. Close and review again. No creation was attempted."; this.lock();
  }
  private lock(owned: () => boolean = () => true): boolean {
    const editor = this.busy || this.loading || Boolean(this.templateError) || this.terminal || this.stale || Boolean(this.review);
    const action = this.busy || this.loading || Boolean(this.templateError) || this.terminal || !this.current();
    if (!owned()) { return false; }
    const back = this.busy || this.loading || this.terminal || !this.current();
    if (!owned()) { return false; }
    this.editor.disabled = editor; this.action.disabled = action; this.back.disabled = back;
    return !action && !back;
  }
  private editDraft(): void {
    if (this.busy || this.terminal || !this.current()) { return; }
    this.review?.close(); this.review = null; this.preview.replaceChildren(); this.preview.hidden = true; this.editor.hidden = false; this.back.hidden = true; this.action.removeAttribute("data-bases-note-create"); this.action.dataset.basesNoteReview = ""; this.action.textContent = "Review note"; this.status.textContent = "The note remains a draft. Nothing has been created."; this.lock(); this.name.focus();
  }
  private async run(): Promise<void> {
    if (!this.isOpen || !this.containerEl.isConnected || this.busy || this.terminal || this.stale) { return; }
    if (this.loading || this.templateError) { this.status.textContent = this.templateError || "Wait for the saved template properties before reviewing this note."; return; }
    const operation = this.runOwner = {}; let review = this.review, entered = false;
    const owned = (): boolean => this.runOwner === operation && this.review === review;
    const open = (): boolean => owned() && this.isOpen && this.containerEl.isConnected;
    const fail = (error: unknown, retire: boolean): void => {
      if (!owned()) { return; }
      const receipt = review?.receipt, message = receipt ? baseNoteCreationOutcome(receipt, error) : error instanceof Error ? error.message : String(error);
      // Formatting an external error can also reenter the owning review.
      if (!owned() || retire && !open()) { return; }
      if (retire) { this.stale = true; this.editor.disabled = this.action.disabled = this.back.disabled = true; }
      if (receipt) { this.terminal = true; this.action.textContent = receipt.document ? receipt.document.file.path === receipt.path ? "Note created" : "Check creation outcome" : receipt.attempted ? "Creation unconfirmed" : "Creation refused"; }
      if (this.isOpen) { this.status.textContent = message + (retire ? " Close and review again." : ""); } else if (receipt?.attempted) { new Notice(message, 20_000); }
    };
    try {
      if (!this.current()) { if (open()) { this.invalidate(); } return; }
      if (!open()) { return; }
      this.busy = true; this.lock(open);
      if (!open()) { return; } entered = true;
      if (!review) {
        await this.refreshInferred();
        if (!open()) { return; }
        if (!this.current()) throw new Error("The base or its query changed before review. No creation was attempted.");
        if (!open()) { return; }
        const template = this.template, inferred = this.inferred;
        const binding = template || inferred ? { seed: this.seed(), current: () => (!template || template.current()) && (!inferred || inferred.current()), verify: async () => { await template?.verify(); await inferred?.verify(); } } : undefined;
        const prepared = new BaseNoteCreationReview(this.app, this.source, this.name.value, this.draft(), { sourceKind: this.authority.sourceKind,
          current: owned => this.isOpen && this.containerEl.isConnected && !this.stale && this.authority.current(owned), savedSource: () => this.authority.savedSource(),
          verifySource: () => this.authority.verifySource?.() ?? Promise.resolve(), refresh: () => this.authority.refresh() }, binding);
        if (!open()) { prepared.close(); return; } this.review = review = prepared;
        const path = document.createElement("strong"), text = document.createElement("pre"), description = document.createElement("p"); path.dataset.basesNotePath = ""; path.textContent = review.path; text.dataset.basesNoteText = ""; text.textContent = review.plan.content || "(empty note)";
        description.textContent = "Create this exact note once. Cancel writes nothing. A confirmed file is kept if the query refresh fails or you close the dialog. This is a new file; Undo in the base does not delete it.";
        this.preview.replaceChildren(path, description, text); this.preview.hidden = false; this.editor.hidden = true; this.back.hidden = false; this.action.removeAttribute("data-bases-note-review"); this.action.dataset.basesNoteCreate = ""; this.action.textContent = "Create note"; this.status.textContent = "Review the full destination and exact text before creating the note.";
      } else {
        await review.create();
        if (!owned()) { return; }
        const message = baseNoteCreationOutcome(review.receipt);
        if (!owned()) { return; } this.terminal = true; this.action.textContent = "Note created";
        if (this.isOpen) { this.status.textContent = message; } else { new Notice(message, 20_000); }
      }
    } catch (error) {
      fail(error, !entered);
    } finally {
      if (owned()) {
        this.busy = false;
        if (open()) {
          try {
            const enabled = this.lock(open);
            if (open() && review && !this.terminal && !this.loading && !this.templateError && !enabled) { this.invalidate(); }
            if (open()) { this.status.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" }); }
          } catch (error) { fail(error, true); }
        }
        if (owned()) { this.runOwner = null; }
      }
    }
  }
  override onClose(): void { this.review?.close(); this.template?.close(); this.inferred?.close(); [...this.refs.splice(0), ...this.inferenceRefs.splice(0)].forEach(ref => ref.emitter.offref(ref)); this.authority.closed(); }
}
