import type { App } from "./app";
import { Modal } from "./ui";

/** A UI decision only. FileManager's public rename API retains its explicit link policy. */
export class FileLinkUpdatePrompt extends Modal {
  readonly result: Promise<boolean>;
  private resolve!: (update: boolean) => void;
  private reject!: (error: Error) => void;
  private settled = false;
  private saving = false;

  constructor(app: App, affectedFiles: number, private readonly current: () => boolean) {
    super(app);
    this.result = new Promise((resolve, reject) => { this.resolve = resolve; this.reject = reject; });
    this.setTitle("Update links");
    this.containerEl.dataset.fileLinkUpdate = "";
    const description = document.createElement("p"), count = document.createElement("p"), error = document.createElement("p");
    description.textContent = "Update internal links to reflect this rename or move?";
    count.textContent = "References in " + affectedFiles + (affectedFiles === 1 ? " file will change." : " files will change.");
    error.setAttribute("role", "alert");
    const buttons = document.createElement("div"); buttons.className = "modal-button-container";
    const controls = ([['always', 'Always update'], ['once', 'Just once'], ['never', 'Do not update']] as const).map(([choice, title]) => {
      const button = document.createElement("button"); button.type = "button"; button.textContent = title; button.dataset.fileLinkChoice = choice;
      button.addEventListener("click", () => {
        if (this.saving || this.settled) { return; }
        if (!this.current()) { this.fail(); return; }
        if (choice !== "always") { this.finish(choice === "once"); return; }
        this.saving = true; controls.forEach(control => { control.disabled = true; }); error.textContent = "";
        void app.vault.setConfigAsync("alwaysUpdateLinks", true).then(() => {
          if (!this.current()) { this.fail(); return; }
          this.finish(true);
        }, issue => {
          if (!this.current()) { this.fail(); return; }
          error.textContent = issue instanceof Error ? issue.message : String(issue);
        }).finally(() => { this.saving = false; controls.forEach(control => { control.disabled = false; }); });
      });
      buttons.append(button); return button;
    });
    this.contentEl.append(description, count, error, buttons);
  }

  private finish(update: boolean): void {
    if (this.settled) { return; }
    this.settled = true; this.resolve(update); super.close();
  }
  private fail(): void {
    if (this.settled) { return; }
    this.settled = true;
    this.reject(new Error("The rename or move changed while its link decision was open. No files were moved."));
    super.close();
  }
  override close(): void { if (!this.saving) { super.close(); } }
  cancel(): void { this.fail(); }
  override onClose(): void {
    if (!this.settled) {
      if (!this.current()) { this.fail(); }
      else { this.settled = true; this.resolve(false); }
    }
  }
}
