import type { App } from "./app";
import moment from "moment";
import { MAX_SECRET_BYTES, MAX_SECRET_ID } from "./secret-storage";
import { SettingTab, type SettingDefinitionItem } from "./settings";
import { ButtonComponent, ConfirmationModal, Setting, type TextComponent } from "./ui";

interface PageOwner { root: string | null }

/** Keychain uses the profile's protected store; listing/searching never loads secret values. */
export class KeychainSettings extends SettingTab {
  private owner: PageOwner | null = null;
  private editor: KeychainSecretModal | null = null;
  private opening = 0;
  private renderEpoch = 0;
  private status = "";
  private statusKind: "info" | "error" = "info";
  private readonly statusEl = document.createElement("p");
  private readonly scopeEl = document.createElement("p");

  constructor(app: App) {
    super(app);
    this.containerEl.classList.add("keychain-settings"); this.containerEl.dataset.keychainSettings = "";
    this.statusEl.className = "setting-item-description keychain-status"; this.statusEl.dataset.keychainStatus = "";
    this.statusEl.setAttribute("role", "status"); this.statusEl.setAttribute("aria-live", "polite");
    this.scopeEl.className = "setting-item-description keychain-scope";
    this.scopeEl.textContent = "Protected secrets are shared across vaults in this Slopsidian profile.";
    app.secretStorage.on("changed", () => { if (this.owns(this.owner)) { this.update(); } });
    app.registerLeaveGuard(() => this.closeSettings());
  }

  async open(container: HTMLElement): Promise<void> {
    const opening = ++this.opening, root = this.app.vault.rootPath;
    await this.retirePage();
    if (opening !== this.opening || root !== this.app.vault.rootPath || !container.isConnected) { return; }
    this.owner = { root }; this.status = "";
    container.replaceChildren(this.containerEl); await this.showSettings();
  }

  override async closeSettings(): Promise<void> { this.opening++; await this.retirePage(); }

  private async retirePage(): Promise<void> {
    this.owner = null; this.renderEpoch++;
    this.editor?.close(); this.editor = null;
    await super.closeSettings();
  }

  private owns(owner: PageOwner | null): boolean {
    return !!owner && owner === this.owner && owner.root === this.app.vault.rootPath && !this.app.changingVault
      && this.containerEl.isConnected && !this.containerEl.closest("[inert]");
  }

  override update(): void {
    this.renderEpoch++; super.update();
    if (!this.owner || !this.containerEl.isConnected) { return; }
    this.containerEl.querySelector<HTMLElement>('.setting-group-header [aria-label="Add secret"]')?.setAttribute("data-keychain-add", "");
    this.containerEl.querySelector<HTMLInputElement>('.setting-group-header input')?.setAttribute("data-keychain-filter", "");
    this.containerEl.append(this.scopeEl, this.statusEl); this.renderStatus();
  }

  override getSettingDefinitions(): SettingDefinitionItem[] {
    let entries: { id: string; lastAccess: number | null }[] = [], unavailable = "";
    try {
      const status = this.app.secretStorage.getStatus();
      if (status.available) { entries = this.app.secretStorage.listSecretMetadata(); }
      else { unavailable = "Operating-system-protected secret storage is unavailable in this host. Open the desktop application with secret protection available to add or edit secrets."; }
    } catch (error) { unavailable = error instanceof Error ? error.message : "The protected secret store could not be read."; }
    const items: SettingDefinitionItem[] = unavailable ? [{ name: "Secret storage unavailable", desc: unavailable, searchable: false, disabled: true }]
      : entries.map(({ id, lastAccess }) => ({
        name: id, desc: lastAccess === null ? "Never accessed" : moment(lastAccess).fromNow(),
        render: (setting: Setting) => {
          const owner = this.owner, epoch = this.renderEpoch;
          const current = (): boolean => this.owns(owner) && epoch === this.renderEpoch && !this.editor?.isOpen;
          setting.settingEl.dataset.keychainSecret = id;
          setting.addExtraButton(button => {
            button.setIcon("pen-line").setTooltip("Edit secret").onClick(() => { if (current()) { this.openEditor(id); } });
            button.buttonEl.dataset.keychainEdit = "";
          }).addExtraButton(button => {
            button.setIcon("trash-2").setTooltip("Delete").onClick(() => {
              if (!current()) { return; }
              try {
                const removed = this.app.secretStorage.deleteSecret(id);
                this.showStatus(removed ? "Secret deleted." : "This secret no longer exists."); if (!removed) { this.update(); }
              } catch (error) { this.showStatus(error instanceof Error ? error.message : "The secret could not be deleted.", "error"); }
            }); button.buttonEl.dataset.keychainDelete = "";
          });
        },
      }));
    return [{
      type: "list", heading: "Secrets", cls: "keychain-secret-list", items,
      search: unavailable ? undefined : { placeholder: "Find secret...", match: (item, query) => !query.trim() || item.name.toLowerCase().includes(query.trim().toLowerCase()) },
      emptyState: "No secrets have been added. Secrets store information such as API keys and passwords for plugins.",
      addItem: unavailable ? undefined : { name: "Add secret", action: () => this.openEditor(null) },
    }];
  }

  private showStatus(text: string, kind: "info" | "error" = "info"): void { this.status = text; this.statusKind = kind; this.renderStatus(); }
  private renderStatus(): void { this.statusEl.textContent = this.status; this.statusEl.dataset.kind = this.statusKind; this.statusEl.hidden = !this.status; }

  private openEditor(existingId: string | null): void {
    const owner = this.owner;
    if (!this.owns(owner) || this.editor?.isOpen) { return; }
    const editor = new KeychainSecretModal(this.app, existingId, () => this.owns(owner) && this.editor === editor, savedId => {
      if (this.editor === editor) { this.editor = null; }
      if (savedId) { this.showStatus("Secret saved."); }
      queueMicrotask(() => {
        if (!this.owns(owner)) { return; }
        const id = savedId ?? existingId;
        const button = id ? this.containerEl.querySelector<HTMLElement>(`[data-keychain-secret=${JSON.stringify(id)}] [data-keychain-edit]`) : null;
        (button ?? this.containerEl.querySelector<HTMLElement>("[data-keychain-add]"))?.focus({ preventScroll: true });
      });
    });
    this.editor = editor; editor.open();
  }
}

/** An explicitly opened editor is the only Keychain surface that peeks a selected value. */
export class KeychainSecretModal extends ConfirmationModal {
  private nameInput!: TextComponent;
  private valueInput!: TextComponent;
  private readonly feedback = document.createElement("p");
  private savedId: string | null = null;
  private loaded = true;
  private submitting = false;

  constructor(app: App, private readonly existingId: string | null, private readonly current: () => boolean, private readonly finished: (savedId: string | null) => void) {
    super(app); this.setTitle(existingId === null ? "Add secret" : "Edit secret");
    this.modalEl.classList.add("mod-secret", "keychain-secret-modal"); this.modalEl.dataset.keychainEditor = existingId === null ? "create" : "edit";
    const form = document.createElement("form"); form.id = "keychain-secret-" + crypto.randomUUID(); form.noValidate = true; this.contentEl.appendChild(form);
    let initialValue = "", loadError = "";
    if (existingId !== null) {
      try {
        const value = app.secretStorage.peekSecret(existingId);
        if (value === null) { this.loaded = false; loadError = "This secret no longer exists. Close this editor and refresh Keychain."; }
        else { initialValue = value; }
      } catch (error) { this.loaded = false; loadError = error instanceof Error ? error.message : "The secret could not be read."; }
    }
    new Setting(form).setName("ID").setDesc("Lowercase letters, numbers and dashes only.").addText(component => {
      this.nameInput = component; component.setValue(existingId ?? "").setPlaceholder("secret-name");
      const input = component.inputEl; input.dataset.keychainId = ""; input.maxLength = Math.max(MAX_SECRET_ID, existingId?.length ?? 0);
      input.autocomplete = "off"; input.autocapitalize = "off"; input.spellcheck = false; input.setAttribute("aria-label", "Secret ID"); input.setAttribute("aria-required", "true");
    });
    new Setting(form).setName("Secret").setDesc("Enter your secret.").addExtraButton(button => {
      button.setIcon("eye-off").setTooltip("Show secret").onClick(() => {
        if (!this.isOpen || !this.current()) { return; }
        const show = this.valueInput.inputEl.type === "password"; this.valueInput.inputEl.type = show ? "text" : "password";
        button.setIcon(show ? "eye" : "eye-off").setTooltip(show ? "Hide secret" : "Show secret");
      }); button.buttonEl.dataset.keychainReveal = "";
    }).addText(component => {
      this.valueInput = component; component.inputEl.type = "password"; component.inputEl.autocomplete = "off"; component.inputEl.spellcheck = false;
      component.inputEl.setAttribute("aria-label", "Secret value"); component.inputEl.setAttribute("aria-required", "true"); component.inputEl.dataset.keychainValue = "";
      component.setValue(initialValue).setPlaceholder("sk-...");
    }); initialValue = "";
    this.feedback.className = "setting-item-description keychain-feedback"; this.feedback.setAttribute("role", "alert"); this.feedback.dataset.keychainFeedback = ""; this.contentEl.appendChild(this.feedback);
    for (const component of [this.nameInput, this.valueInput]) {
      component.onChange(() => {
        const input = component.inputEl;
        if (!this.isOpen || !this.current() || !this.loaded || !input.hasAttribute("aria-invalid")) { return; }
        input.removeAttribute("aria-invalid"); this.feedback.textContent = "";
      });
    }
    const cancel = new ButtonComponent(this.buttonContainerEl).setButtonText("Cancel").onClick(() => this.close()); cancel.buttonEl.dataset.keychainCancel = "";
    const save = new ButtonComponent(this.buttonContainerEl).setButtonText("Save").setCta().setDisabled(!this.loaded); save.buttonEl.type = "submit"; save.buttonEl.setAttribute("form", form.id); save.buttonEl.dataset.keychainSave = "";
    form.addEventListener("submit", event => { event.preventDefault(); this.submit(); });
    if (loadError) { this.error(loadError, this.nameInput.inputEl); }
  }

  private error(message: string, input: HTMLInputElement): false {
    this.feedback.textContent = message; input.setAttribute("aria-invalid", "true");
    if (this.isOpen && this.current()) { input.focus({ preventScroll: true }); }
    return false;
  }

  private submit(): boolean {
    if (!this.isOpen || !this.current() || !this.loaded || this.submitting) { return false; }
    this.feedback.textContent = ""; this.nameInput.inputEl.removeAttribute("aria-invalid"); this.valueInput.inputEl.removeAttribute("aria-invalid");
    const id = this.nameInput.inputEl.value, value = this.valueInput.inputEl.value;
    if (!this.app.secretStorage.validateId(id) && id !== this.existingId) { return this.error("Secret ID is invalid. Use lowercase letters, numbers and dashes, up to 64 characters.", this.nameInput.inputEl); }
    if (value === "") { return this.error("Secret value cannot be empty.", this.valueInput.inputEl); }
    if (new TextEncoder().encode(value).length > MAX_SECRET_BYTES) { return this.error("A secret may be at most 64 KiB.", this.valueInput.inputEl); }
    this.submitting = true;
    try {
      this.app.secretStorage.saveSecret(id, value, this.existingId ?? undefined);
      this.savedId = id; this.close(); return true;
    } catch (error) { return this.error(error instanceof Error ? error.message : "The secret could not be saved.", this.nameInput.inputEl); }
    finally { this.submitting = false; }
  }

  override onClose(): void {
    this.nameInput.inputEl.value = ""; this.valueInput.inputEl.value = ""; this.valueInput.inputEl.type = "password"; this.feedback.textContent = "";
    this.finished(this.savedId);
  }
}
