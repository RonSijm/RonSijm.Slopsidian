import type { App } from "./app";
import type { CorePlugins } from "./core-plugins";
import { getBrowserHost, type VaultFileEdit } from "./contracts";
import { element, reportError } from "./dom";
import { iconButton } from "./icons";
import { convertMarkdownFormats, type MarkdownFormatConversion } from "./markdown";
import { Modal, Setting } from "./ui";
import { captureWriteOptions, type DataWriteOptions } from "./write-options";
import { FormatConversionRun, type ConversionControl, type ConversionProgress } from "./format-conversion-run";

const conversions: readonly { id: MarkdownFormatConversion; name: string; description: string }[] = [
  { id: "roam-tags", name: "Roam tags", description: "Change #tag and #[[Tag name]] into wiki links; numeric hashtags remain unchanged." },
  { id: "roam-highlights", name: "Roam highlights", description: "Change ^^highlight^^ into ==highlight==." },
  { id: "roam-todos", name: "Roam tasks", description: "Change {{[[TODO]]}} and {{[[DONE]]}} into unchecked and checked task markers." },
  { id: "bear-highlights", name: "Bear highlights", description: "Change ::highlight:: into ==highlight==." },
  { id: "zettelkasten-links", name: "Numeric Zettelkasten links", description: "Resolve [[numeric ID]] using your current Markdown/wiki and link-path preferences. Ambiguous IDs are refused." },
  { id: "zettelkasten-aliases", name: "Numeric links with readable aliases", description: "Resolve numeric links and use the destination name without its ID as the caption." },
  { id: "frontmatter", name: "Legacy frontmatter", description: "Migrate alias/tag/cssclass names and string values to aliases/tags/cssclasses lists, preserving other data." },
];

interface ConversionChange extends VaultFileEdit { version: string; before: string; replacements: number; timestamps?: DataWriteOptions }
interface ConversionOwner { root: string; vault: App["vault"]; owner: unknown }
interface ConversionPlan extends ConversionOwner {
  processed: number; changes: ConversionChange[]; sequential: boolean; preserveTimes: boolean;
  markdownLinks: unknown; linkFormat: unknown;
}
interface ConversionBatch extends ConversionOwner { run?: FormatConversionRun; inverse?: VaultFileEdit[] }
interface DialogRun { modal: Modal; control: ConversionControl; sequential: boolean }

export class FormatConverter {
  readonly id = "markdown-importer";
  private modal: Modal | null = null;
  private busy = false;
  private operation: DialogRun | null = null;
  private batch: ConversionBatch | null = null;

  constructor(readonly app: App) {}
  get options(): Record<string, unknown> { return this.app.core.state(this.id).settings; }

  register(core: CorePlugins): void {
    core.register(this.id, () => {
      const remove = this.app.commands.install([{
        id: "markdown-importer:open", name: "Open format converter", callback: () => core.run(() => this.open()),
      }]);
      const ribbon = iconButton("file", "Open format converter", () => this.app.commands.execute("markdown-importer:open").catch(reportError));
      ribbon.dataset.coreRibbon = this.id;
      element("core-ribbon").append(ribbon);
      const removeRibbon = this.app.ribbon?.register(this.id, "Open format converter", "file", ribbon);
      return () => {
        removeRibbon?.(); remove(); ribbon.remove();
        if (this.operation) { this.operation.control.cancelled = true; }
        if (this.modal) { Modal.prototype.close.call(this.modal); }
      };
    }, this);
  }

  private current(owner: ConversionOwner): boolean {
    return this.app.vault === owner.vault && owner.vault.rootPath === owner.root && owner.vault.getAdapterOwner() === owner.owner && !this.app.changingVault;
  }
  private planCurrent(plan: ConversionPlan): boolean {
    return this.current(plan) && this.app.vault.getConfig("useMarkdownLinks") === plan.markdownLinks && this.app.vault.getConfig("newLinkFormat") === plan.linkFormat;
  }

  private async prepare(formats: readonly MarkdownFormatConversion[], sequential: boolean, preserveTimes: boolean): Promise<ConversionPlan> {
    const vault = this.app.vault, root = vault.rootPath, owner = vault.getAdapterOwner();
    if (!root || !formats.length) { throw new Error("Select at least one conversion in an open vault."); }
    if (preserveTimes && !sequential) { throw new Error("Timestamp retention requires sequential mode."); }
    if (preserveTimes && getBrowserHost()) { throw new Error("Browser storage cannot set physical file timestamps. Turn off timestamp retention; no notes were changed."); }
    const plan: ConversionPlan = { root, vault, owner, sequential, preserveTimes, processed: 0, changes: [], markdownLinks: vault.getConfig("useMarkdownLinks"), linkFormat: vault.getConfig("newLinkFormat") };
    if (this.app.workspace.hasUnsavedChanges) { throw new Error("Save or reload unsaved views before previewing a vault-wide conversion. No notes were changed."); }
    await this.app.metadataCache.refresh();
    if (!this.planCurrent(plan) || !this.app.core.isEnabled(this.id)) { throw new Error("The vault, converter or link preferences changed before its preview was ready."); }
    const documents = this.app.metadataCache.getDocuments().slice().sort((a, b) => a.document.file.path < b.document.file.path ? -1 : a.document.file.path > b.document.file.path ? 1 : 0);
    const known = new Set(documents.map(entry => entry.document.file.path));
    const issues = this.app.metadataCache.getIssues().filter(issue => !issue.path || !known.has(issue.path) || formats.includes("frontmatter") && this.app.metadataCache.getDocument(issue.path)?.cache.errors.length);
    if (issues.length) { throw new Error("Resolve unreadable notes or invalid frontmatter before converting: " + issues.map(issue => issue.path + ": " + issue.message).join("; ")); }
    const files = vault.getFiles();
    for (const entry of documents) {
      const converted = convertMarkdownFormats(entry.text, formats, id => {
        const matches = files.filter(file => file.basename.includes(id));
        if (matches.length > 1) { throw new Error("More than one file contains numeric ID " + id + ". Resolve the ambiguous target before converting."); }
        const file = matches[0];
        return file ? { link: this.app.metadataCache.fileToLinktext(file, entry.document.file.path), title: file.basename,
          format: (alias?: string) => this.app.fileManager.generateMarkdownLink(file, entry.document.file.path, "", alias) } : null;
      });
      if (!this.planCurrent(plan)) { throw new Error("The vault or link preferences changed while preparing the conversion."); }
      if (converted.content !== entry.text) {
        const timestamps = preserveTimes ? captureWriteOptions({ ctime: entry.document.file.stat.ctime, mtime: entry.document.file.stat.mtime }, true) : undefined;
        plan.changes.push({ path: entry.document.file.path, version: entry.document.version, content: converted.content, before: entry.text, replacements: converted.replacements, timestamps });
      }
    }
    if (plan.changes.length > 256) { throw new Error("A guarded conversion supports up to 256 changed notes per batch. No notes were changed."); }
    plan.processed = documents.length;
    return plan;
  }

  private open(): void {
    if (this.busy) { throw new Error("Wait for the current format conversion to finish."); }
    this.modal?.close();
    const modal = new Modal(this.app).setTitle("Format converter");
    this.modal = modal;
    const listeners = new AbortController();
    const doc = modal.contentEl.ownerDocument;
    modal.modalEl.dataset.coreDialog = this.id;
    const warning = doc.createElement("p");
    warning.textContent = "Back up your vault first. These independent conversions rewrite raw Markdown, including matching code/comments. Preview writes nothing. The default guarded batch rejects conflicts before applying. Sequential mode stops at Cancel or the first error and retains confirmed notes for Undo. Undo is kept in memory for this vault selection; restarting loses the Undo receipt.";
    const choices = doc.createElement("fieldset");
    const selected = new Map<MarkdownFormatConversion, HTMLInputElement>();
    for (const conversion of conversions) {
      const setting = new Setting(choices).setName(conversion.name).setDesc(conversion.description);
      const checkbox = doc.createElement("input");
      checkbox.type = "checkbox"; checkbox.dataset.formatOption = conversion.id; checkbox.setAttribute("aria-label", conversion.name);
      setting.controlEl.append(checkbox); selected.set(conversion.id, checkbox);
    }
    const mode = new Setting(choices).setName("Cancellable sequential mode").setDesc("Write notes in preview path order. Cancel stops after the current save; confirmed notes remain changed until you undo them. Other notes are not retried.");
    const sequential = doc.createElement("input"); sequential.type = "checkbox"; sequential.dataset.formatSequential = ""; sequential.setAttribute("aria-label", "Cancellable sequential mode"); mode.controlEl.append(sequential);
    const times = new Setting(choices).setName("Retain original file timestamps").setDesc(getBrowserHost() ? "Unavailable in browser storage, which cannot set physical file timestamps." : "Sequential mode can retain each note's original creation and modification times, including on Undo. Off by default.");
    const preserveTimes = doc.createElement("input"); preserveTimes.type = "checkbox"; preserveTimes.dataset.formatTimestamps = ""; preserveTimes.setAttribute("aria-label", "Retain original file timestamps"); times.controlEl.append(preserveTimes);
    const error = doc.createElement("p"); error.className = "plugin-error"; error.setAttribute("role", "alert"); error.dataset.formatError = "";
    const status = doc.createElement("p"); status.setAttribute("role", "status"); status.dataset.formatStatus = "options";
    const preview = doc.createElement("div"); preview.dataset.formatPreview = "";
    const confirmation = doc.createElement("label"), confirm = doc.createElement("input"); confirm.type = "checkbox"; confirm.dataset.formatConfirm = "";
    confirmation.append(confirm, " Apply the previewed changes to the original vault files."); confirmation.hidden = true;
    const actions = doc.createElement("div"); actions.className = "modal-button-container";
    const button = (action: string, label: string): HTMLButtonElement => {
      const control = doc.createElement("button"); control.type = "button"; control.dataset.formatAction = action; control.textContent = label; actions.append(control); return control;
    };
    const cancel = button("cancel", "Cancel"), prepare = button("preview", "Preview changes"), apply = button("apply", "Apply conversion"), undo = button("undo", "Undo confirmed changes"), keep = button("keep", "Keep changes and clear Undo");
    apply.className = "mod-warning"; apply.hidden = true;
    let plan: ConversionPlan | null = null;
    const open = (): boolean => this.modal === modal && modal.isOpen;
    const batch = (): ConversionBatch | null => this.batch && this.current(this.batch) ? this.batch : null;
    const undoCount = (): number => batch()?.run?.undoCount ?? batch()?.inverse?.length ?? 0;
    const update = (): void => {
      if (!open()) { return; }
      const pending = undoCount() > 0;
      choices.disabled = this.busy || pending;
      cancel.disabled = this.busy && !this.operation?.sequential;
      cancel.textContent = this.busy && this.operation?.sequential ? "Stop after current note" : "Cancel";
      prepare.disabled = this.busy || pending || ![...selected.values()].some(input => input.checked);
      apply.disabled = this.busy || !plan?.changes.length || !confirm.checked || this.app.vault.readOnly;
      undo.disabled = this.busy || !pending || this.app.vault.readOnly; undo.hidden = !pending;
      keep.disabled = this.busy || !pending; keep.hidden = !pending;
      confirm.disabled = this.busy;
      preserveTimes.disabled = Boolean(getBrowserHost()) || !sequential.checked;
    };
    const close = modal.close.bind(modal);
    modal.close = () => {
      if (this.busy && this.operation?.modal === modal) {
        if (!this.operation.sequential) { return; }
        this.operation.control.cancelled = true;
      }
      close();
    };
    modal.onClose = () => {
      if (this.operation?.modal === modal) { this.operation.control.cancelled = true; }
      listeners.abort(); if (this.modal === modal) { this.modal = null; }
    };
    cancel.addEventListener("click", () => {
      if (this.busy && this.operation?.modal === modal && this.operation.sequential) {
        this.operation.control.cancelled = true;
        if (open()) { status.textContent = "Stop requested. Waiting for the current note's save acknowledgement; confirmed changes will remain available to undo."; }
      } else { modal.close(); }
    }, { signal: listeners.signal });
    keep.addEventListener("click", () => {
      if (this.busy || !open() || !undoCount()) { return; }
      this.batch = null; status.dataset.formatStatus = "kept";
      status.textContent = "The confirmed changes were kept. Their in-memory Undo receipt was cleared; you can preview another conversion.";
      update();
    }, { signal: listeners.signal });
    confirm.addEventListener("change", update, { signal: listeners.signal });
    choices.addEventListener("change", () => {
      plan = null; confirm.checked = false; if (!sequential.checked) { preserveTimes.checked = false; }
      confirmation.hidden = true; apply.hidden = true; status.dataset.formatStatus = "options"; status.textContent = ""; preview.replaceChildren(); update();
    }, { signal: listeners.signal });
    const run = (isSequential: boolean, action: (operation: DialogRun) => Promise<void>): void => {
      if (this.busy || !open()) { return; }
      const vault = this.app.vault, root = vault.rootPath, owner = vault.getAdapterOwner();
      const operation: DialogRun = { modal, sequential: isSequential, control: { cancelled: false, current: () => this.operation === operation && open() && root !== null && this.current({ vault, root, owner }) && this.app.core.isEnabled(this.id) } };
      this.operation = operation; this.busy = true; error.textContent = ""; update();
      this.app.core.run(async () => { if (operation.control.current() && !operation.control.cancelled) { await action(operation); } }).catch(issue => {
        const message = issue instanceof Error ? issue.message : String(issue);
        if (this.operation === operation && open()) { error.textContent = message; }
        else if (!operation.control.cancelled) { reportError(issue); }
      }).finally(() => {
        if (this.operation !== operation) { return; }
        this.operation = null; this.busy = false; update();
      }).catch(reportError);
    };
    const showProgress = (operation: DialogRun, progress: ConversionProgress): void => {
      if (this.operation !== operation || !open()) { return; }
      status.dataset.formatStatus = progress.phase + "-" + progress.reason;
      status.dataset.formatAttempted = String(progress.attempted); status.dataset.formatModified = String(progress.confirmed); status.dataset.formatRemaining = String(progress.remaining);
      status.textContent = `${progress.confirmed} of ${progress.total} notes ${progress.phase === "undo" ? "restored" : "confirmed saved"}; ${progress.attempted} attempted; ${progress.remaining} not confirmed. ${progress.reason === "running" ? "Working…" : progress.reason + "."} ${undoCount()} confirmed changes remain available to undo.`;
      if (progress.errors.length) { error.textContent = progress.errors.map(issue => issue.path + ": " + issue.message + (issue.afterAcknowledgement ? " (save acknowledged; retained for Undo)" : " (save not acknowledged)")).join("\n"); }
      update();
    };
    prepare.addEventListener("click", () => run(true, async operation => {
      plan = null; apply.hidden = true; confirmation.hidden = true; preview.replaceChildren();
      const formats = [...selected].filter(([, input]) => input.checked).map(([id]) => id);
      const prepared = await this.prepare(formats, sequential.checked, preserveTimes.checked);
      if (!operation.control.current()) { return; }
      plan = prepared; confirm.checked = false; confirmation.hidden = !prepared.changes.length; apply.hidden = !prepared.changes.length;
      apply.textContent = "Apply to " + prepared.changes.length + " notes"; status.dataset.formatStatus = "preview"; status.dataset.formatModified = String(prepared.changes.length);
      status.textContent = `${prepared.processed} Markdown files inspected; ${prepared.changes.length} would change (${prepared.changes.reduce((count, change) => count + change.replacements, 0)} replacements/property changes). Order: file path. Mode: ${prepared.sequential ? "sequential, cancellable after each save" : "guarded atomic batch"}. Timestamps: ${prepared.preserveTimes ? "retain original native times" : "normal host write policy"}.`;
      for (const change of prepared.changes) {
        const details = doc.createElement("details"); details.dataset.formatPath = change.path;
        const summary = doc.createElement("summary"); summary.textContent = change.path;
        const before = doc.createElement("pre"); before.textContent = change.before; before.setAttribute("aria-label", "Original " + change.path);
        const after = doc.createElement("pre"); after.textContent = change.content; after.setAttribute("aria-label", "Converted " + change.path);
        details.append(summary, before, after); preview.append(details);
      }
    }), { signal: listeners.signal });
    apply.addEventListener("click", () => {
      const prepared = plan;
      if (!prepared || !confirm.checked || this.busy) { return; }
      run(prepared.sequential, async operation => {
        if (!this.planCurrent(prepared)) { throw new Error("The vault or link preferences changed after preview. Preview again before applying."); }
        if (prepared.sequential) {
          const conversion = new FormatConversionRun(prepared.changes);
          const retained: ConversionBatch = { vault: prepared.vault, root: prepared.root, owner: prepared.owner, run: conversion };
          this.batch = retained;
          await conversion.apply((edit, acknowledged) => this.app.fileManager.applyMarkdownEdit(prepared.root, edit, edit.timestamps, {
            current: () => operation.control.current() && !operation.control.cancelled && this.planCurrent(prepared), acknowledged,
          }), operation.control, progress => showProgress(operation, progress));
        } else {
          const originals = new Map(prepared.changes.map(change => [change.path, change.before]));
          const documents = await this.app.fileManager.applyMarkdownEdits(prepared.root, prepared.changes.map(({ path, version, content }) => ({ path, version, content })));
          this.batch = { vault: prepared.vault, root: prepared.root, owner: prepared.owner, inverse: documents.map(document => {
            const content = originals.get(document.file.path);
            if (content === undefined) { throw new Error("A converted file was missing from its preview: " + document.file.path); }
            return { path: document.file.path, version: document.version, content };
          }) };
          if (operation.control.current()) { status.dataset.formatStatus = "applied"; status.textContent = `${documents.length} notes converted. Undo refuses newer external or unsaved changes.`; }
        }
        if (this.operation !== operation || !open()) { return; }
        plan = null; apply.hidden = true; confirmation.hidden = true; update();
      });
    }, { signal: listeners.signal });
    undo.addEventListener("click", () => {
      const retained = batch();
      if (!retained || !undoCount()) { return; }
      run(Boolean(retained.run), async operation => {
        if (retained.run) {
          await retained.run.undo((edit, acknowledged) => this.app.fileManager.applyMarkdownEdit(retained.root, edit, edit.timestamps, {
            current: () => operation.control.current() && !operation.control.cancelled && this.current(retained), acknowledged,
          }), operation.control, progress => showProgress(operation, progress));
        } else if (retained.inverse) {
          await this.app.fileManager.applyMarkdownEdits(retained.root, retained.inverse); retained.inverse = [];
          if (operation.control.current()) { status.dataset.formatStatus = "undone"; status.textContent = "The original note contents were restored; BOM and line-ending formats were retained."; }
        }
        if (this.operation === operation && open()) { update(); }
      });
    }, { signal: listeners.signal });
    if (undoCount()) { status.textContent = `${undoCount()} confirmed changes from the previous conversion in this vault selection are available to undo.`; }
    modal.contentEl.append(warning, choices, error, status, preview, confirmation, actions);
    modal.open(); update();
  }
}
