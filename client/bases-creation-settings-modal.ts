import type { App } from "./app";
import { BaseCreationSettingsReview, readBaseCreationSettings } from "./bases-creation-settings";
import type { BaseViewManagementAuthority } from "./bases-view-management";
import { Modal } from "./ui";
import { TFolder, type TFile } from "./vault";

export class BaseCreationSettingsModal extends Modal {
  private readonly folder = document.createElement("input");
  private readonly template = document.createElement("input");
  private readonly editor = document.createElement("fieldset");
  private readonly preview = document.createElement("pre");
  private readonly status = document.createElement("p");
  private readonly action = document.createElement("button");
  private readonly back = document.createElement("button");
  private review: BaseCreationSettingsReview | null = null;
  private busy = false;
  private terminal = false;
  constructor(app: App, private readonly file: TFile, private readonly source: string, private readonly selected: string, private readonly authority: BaseViewManagementAuthority & { closed(): void }) {
    super(app); this.setTitle("New note defaults"); this.modalEl.dataset.basesCreationSettings = ""; this.modalEl.classList.add("bases-note-creation-modal");
    const settings = readBaseCreationSettings(source); this.folder.value = settings.folder; this.template.value = settings.template;
    this.folder.dataset.basesCreationFolder = ""; this.template.dataset.basesCreationTemplate = ""; this.preview.dataset.basesCreationSource = ""; this.status.dataset.basesCreationStatus = ""; this.status.setAttribute("role", "status"); this.status.setAttribute("aria-live", "polite");
  }
  override onOpen(): void {
    const intro = document.createElement("p"), folderLabel = document.createElement("label"), templateLabel = document.createElement("label"), folders = document.createElement("datalist"), templates = document.createElement("datalist"), rules = document.createElement("p"), cancel = document.createElement("button"), actions = document.createElement("div");
    intro.textContent = "These saved settings apply to New in every view of this base. Review the complete base source before saving.";
    folders.id = "bases-new-folders-" + crypto.randomUUID(); templates.id = "bases-new-templates-" + crypto.randomUUID(); folders.append(new Option("Vault root", "/"));
    for (const entry of this.app.vault.getAllLoadedFiles()) {
      if (entry instanceof TFolder && entry.path && entry.path !== "/") folders.append(new Option(entry.path, entry.path));
      else if (!(entry instanceof TFolder) && /\.md$/i.test(entry.path)) templates.append(new Option(entry.path, entry.path));
    }
    this.folder.placeholder = "Template folder, inferred folder, then normal preference"; this.template.placeholder = "No template — suggest filter values"; this.folder.setAttribute("list", folders.id); this.template.setAttribute("list", templates.id);
    for (const input of [this.folder, this.template]) { input.type = "text"; input.maxLength = 4096; input.spellcheck = false; }
    folderLabel.append("New note folder (optional; / means the vault root)", this.folder, folders); templateLabel.append("Template properties from a saved Markdown file (optional)", this.template, templates);
    rules.textContent = "Placement uses the configured folder, then an existing template's folder, then the inferred folder, then your normal note preference. Templates supply properties, including structured values; their body is excluded and placeholders stay literal. A missing template is reported before falling back to filter suggestions.";
    this.editor.append(folderLabel, templateLabel, rules); this.preview.hidden = true; this.preview.tabIndex = 0;
    this.action.type = this.back.type = cancel.type = "button"; this.action.textContent = "Review settings"; this.action.dataset.basesCreationReview = ""; this.action.addEventListener("click", () => { void this.run(); });
    this.back.textContent = "Edit settings"; this.back.dataset.basesCreationBack = ""; this.back.hidden = true; this.back.addEventListener("click", () => { if (this.busy || this.terminal || !this.authority.current()) return; this.review?.close(); this.review = null; this.editor.hidden = this.preview.hidden = false; this.preview.hidden = true; this.editor.disabled = false; this.back.hidden = true; this.action.textContent = "Review settings"; this.action.removeAttribute("data-bases-creation-apply"); this.action.dataset.basesCreationReview = ""; this.folder.focus(); });
    cancel.textContent = "Cancel"; cancel.dataset.basesCreationCancel = ""; cancel.addEventListener("click", () => this.close()); actions.className = "bases-note-actions"; actions.append(this.action, this.back, cancel);
    this.contentEl.append(intro, this.editor, this.preview, actions, this.status); this.folder.focus();
  }
  private async run(): Promise<void> {
    if (this.busy || this.terminal) return;
    this.busy = true; this.action.disabled = this.back.disabled = true;
    try {
      if (!this.isOpen || !this.authority.current()) throw new Error("This base or view changed. Reopen its current new-note settings.");
      if (!this.review) {
        this.review = new BaseCreationSettingsReview(this.app, this.file, this.source, this.selected, { folder: this.folder.value, template: this.template.value }, this.authority);
        this.preview.textContent = this.review.plan.source; this.preview.hidden = false; this.editor.hidden = true; this.editor.disabled = true; this.back.hidden = false;
        this.action.textContent = "Apply and save"; this.action.removeAttribute("data-bases-creation-review"); this.action.dataset.basesCreationApply = ""; this.status.textContent = "Save these exact new-note defaults for this base. No note or template is changed by this settings edit.";
      } else { await this.app.core.run(() => this.review!.apply()); this.close(); }
    } catch (error) {
      this.terminal = Boolean(this.review); this.status.textContent = (this.review?.attempted ? "Saving was not confirmed. Inspect the base's retained source before another change. " : "") + (error instanceof Error ? error.message : String(error));
    } finally { this.busy = false; this.action.disabled = this.back.disabled = this.terminal; if (this.isOpen) this.status.scrollIntoView({ block: "nearest", behavior: "instant" }); }
  }
  override onClose(): void { this.review?.close(); this.authority.closed(); }
}
