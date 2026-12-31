import type { CorePlugins } from "./core-plugins";
import type { CorePluginState, CoreSettingField, CoreSettingValue } from "./contracts";
import type { SettingDefinitionItem } from "./settings";
import { element } from "./dom";
import { recordError } from "./error-log";
import type { FileRecovery } from "./file-recovery";
import { clipDefaults } from "./web-clip-policy";
import { readerAppearance } from "./web-reader-appearance";
import { corePluginDescriptions } from "./core-plugin-descriptions";
import { loadCoreVerification, verifiedCoreWorkflows } from "./core-verification";
import { webViewerIpc } from "./webviewer-bridge";

export class CoreSettings {
  private selected: string | null = null;
  private failure = "";
  private draft = false;
  private readonly home: HTMLElement;
  readonly containerEl: HTMLElement;
  private readonly pending = new Set<Promise<void>>();
  private searchGeneration = 0;
  private exportedGeneration = -1;
  private searchSignature = "";
  private searchDefinitions: SettingDefinitionItem[] = [];
  private readonly searchTargets = new Map<string, { id: string; key?: string; definition: SettingDefinitionItem }>();
  private verification: { catalog: unknown; source: string } | null = null;

  private get host(): HTMLElement { return this.containerEl; }
  private get document(): Document { return this.containerEl.ownerDocument; }

  constructor(private readonly core: CorePlugins, home: HTMLElement = element("core-settings-host")) {
    this.home = home;
    this.containerEl = home.ownerDocument.createElement("div");
    this.containerEl.dataset.coreSettings = "";
    this.home.append(this.containerEl);
    core.on("changed", () => {
      this.searchGeneration++;
      if (this.selected && this.draft && !this.core.busy && this.core.isEnabled(this.selected)) { this.markStale(); return; }
      this.render();
    });
    this.render();
    loadCoreVerification().then(value => {
      this.verification = value;
      // Existing build-identity probes still read the static Razor host.
      this.home.dataset.coreVerificationSource = value.source;
      this.host.dataset.coreVerificationSource = value.source;
      if (!this.selected) { this.render(); }
    });
  }

  /** Move only the owned content; the Razor host and live form/baseline stay intact. */
  mount(container: HTMLElement): void {
    if (container === this.containerEl || this.containerEl.contains(container)) { throw new Error("Core settings cannot mount inside their own content."); }
    if (this.containerEl.parentElement !== container) { container.append(this.containerEl); }
  }

  async whenIdle(): Promise<void> {
    while (this.pending.size) { await Promise.all([...this.pending]); }
    await this.core.whenIdle();
  }

  private definitionSignature(states: readonly CorePluginState[]): string {
    return JSON.stringify([this.core.app.vault.rootPath, states.map(state => [state.id, state.name, state.implemented, this.core.isEnabled(state.id), state.settingsSupport,
      state.settingsVersion ?? null, state.fields, state.settings])]);
  }

  /** Stable objects within one current core-state generation; reading metadata never renders or saves. */
  getSearchDefinitions(): SettingDefinitionItem[] {
    const states = this.core.states, signature = this.definitionSignature(states);
    if (this.exportedGeneration === this.searchGeneration && signature === this.searchSignature) { return this.searchDefinitions; }
    this.searchTargets.clear();
    this.searchDefinitions = states.filter(state => state.implemented && state.settingsSupport === "implemented").map((state, pageIndex) => {
      const page: SettingDefinitionItem = { type: "page", name: state.name, desc: corePluginDescriptions[state.id], aliases: [state.id], items: [] };
      this.searchTargets.set(String(pageIndex), { id: state.id, definition: page });
      page.items = state.fields.filter(field => field.visible !== false).map((field, fieldIndex) => {
        const definition = this.fieldDefinition(state.id, field);
        this.searchTargets.set(`${pageIndex}.${fieldIndex}`, { id: state.id, key: field.key, definition });
        return definition;
      });
      return page;
    });
    this.exportedGeneration = this.searchGeneration; this.searchSignature = signature;
    return this.searchDefinitions;
  }

  private fieldDefinition(id: string, field: CoreSettingField): SettingDefinitionItem {
    const disabled = (): boolean => this.core.busy || !this.core.isEnabled(id);
    const definition: SettingDefinitionItem = { name: field.label, aliases: [field.key, id], disabled };
    if (field.type === "commands") { return definition; }
    if (field.type === "checkbox") { definition.control = { key: field.key, type: "toggle", disabled }; }
    else if (field.type === "select") {
      definition.control = { key: field.key, type: "dropdown", disabled, options: Object.fromEntries((field.options ?? []).map(value => [value, value[0].toUpperCase() + value.slice(1)])) };
    } else if (field.type === "number" || field.type === "range") {
      definition.control = { key: field.key, type: field.type === "range" ? "slider" : "number", disabled, step: field.step ?? "any",
        min: field.minimum ?? (field.key === "keepDays" ? 1 : 0), max: field.maximum ?? (field.key === "keepDays" ? 3650 : 10080) };
    } else { definition.control = { key: field.key, type: "text", disabled }; }
    return definition;
  }

  /** Resolve only the last exported route; callers can also require its original definition identity. */
  navigateToSearchResult(definitionPath: readonly number[], expectedDefinition?: SettingDefinitionItem): boolean {
    if (this.exportedGeneration !== this.searchGeneration || this.definitionSignature(this.core.states) !== this.searchSignature
      || !definitionPath.length || definitionPath.some(index => !Number.isSafeInteger(index) || index < 0)) { return false; }
    const target = this.searchTargets.get(definitionPath.join("."));
    if (!target || expectedDefinition && target.definition !== expectedDefinition || this.core.busy || !this.core.app.vault.rootPath
      || !this.core.isEnabled(target.id) || !this.containerEl.isConnected) { return false; }
    if (this.selected !== target.id) { this.selected = target.id; this.render(); }
    const form = this.host.querySelector<HTMLFormElement>("[data-core-form]");
    if (!form || form.dataset.coreForm !== target.id) { return false; }
    const field = target.key === undefined ? this.host.querySelector<HTMLElement>("#core-settings-back")
      : [...form.querySelectorAll<HTMLElement>("[data-core-field]")].find(node => node.dataset.coreField === target.key);
    if (!field || !field.checkVisibility()) { return false; }
    const focus = field.matches("input,select,textarea,button") ? field : field.querySelector<HTMLElement>("input:not(:disabled),select:not(:disabled),textarea:not(:disabled),button:not(:disabled)");
    if (!focus || focus.matches(":disabled")) { return false; }
    field.scrollIntoView({ block: "center", inline: "nearest" });
    focus.focus({ preventScroll: true });
    return this.document.activeElement === focus;
  }

  private run(action: () => Promise<void>): void {
    this.failure = "";
    const pending = action().catch(error => {
      recordError(error);
      console.error(error);
      this.failure = error instanceof Error ? error.message : String(error);
      this.render();
    }).finally(() => this.pending.delete(pending));
    this.pending.add(pending);
  }

  // An unsaved draft keeps the baseline it was opened with; an external change is announced, never merged.
  private markStale(): void {
    const state = this.selected ? this.core.state(this.selected) : null;
    for (const input of this.host.querySelectorAll<HTMLElement>("[data-core-field]")) {
      const field = state?.fields.find(field => field.key === input.dataset.coreField);
      const row = input.closest<HTMLElement>(".core-setting-field");
      if (row) { row.hidden = !field || field.visible === false; }
    }
    const save = this.host.querySelector<HTMLButtonElement>("[data-core-save]"); if (save) { save.disabled = true; }
    if (this.host.querySelector("[data-core-stale]")) { return; }
    const notice = this.document.createElement("p");
    notice.className = "plugin-error";
    notice.dataset.coreStale = "";
    notice.setAttribute("role", "status");
    notice.textContent = "These settings or available controls changed after you started editing. Go back and reopen them before saving; your edits are retained here and are not merged.";
    this.host.prepend(notice);
  }

  private render(): void {
    this.draft = false;
    this.host.replaceChildren();
    if (this.failure) {
      const error = this.document.createElement("p");
      error.className = "plugin-error";
      error.id = "core-settings-error";
      error.setAttribute("role", "alert");
      error.textContent = this.failure;
      this.host.appendChild(error);
    }
    if (this.selected && !this.core.isEnabled(this.selected)) {
      this.selected = null;
    }
    if (this.selected) {
      this.renderSettings(this.selected);
      return;
    }
    for (const state of this.core.states) {
      const row = this.document.createElement("section");
      row.className = "core-plugin-card";
      row.dataset.coreId = state.id;
      row.dataset.enabled = String(this.core.isEnabled(state.id));
      const info = this.document.createElement("div");
      const name = this.document.createElement("strong");
      name.textContent = state.name;
      const verified = this.verification && state.implemented
        ? verifiedCoreWorkflows(this.verification.catalog, this.verification.source, webViewerIpc() ? "desktop" : "web", state.id) : null;
      if (state.implemented) {
        const status = this.document.createElement("span");
        status.className = "core-plugin-verification";
        status.dataset.coreVerification = verified ? "verified-workflows" : "available";
        status.textContent = verified ? "Verified workflows" : "Available";
        status.title = verified ? `Workflow, lifecycle, settings and ${webViewerIpc() ? "desktop restart" : "browser reload/reconnection"} checks passed on ${new Date(verified.checkedAt).toLocaleDateString()}. Full Obsidian parity is a separate scope.` : "Available in this application. This build has no matching completed verification record.";
        info.append(name, status);
      } else { info.append(name); }
      const detail = this.document.createElement("p");
      detail.className = "muted";
      detail.textContent = state.implemented
        ? corePluginDescriptions[state.id] ?? "Use this feature in the current vault."
        : state.id === "webviewer" ? "Available in the desktop application. This browser host cannot embed desktop Web viewer panes."
          : "Not implemented. Existing vault configuration is preserved.";
      info.append(detail);
      const actions = this.document.createElement("div");
      actions.className = "core-plugin-actions";
      const toggle = this.document.createElement("button");
      toggle.dataset.coreToggle = state.id;
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-checked", String(this.core.isEnabled(state.id)));
      toggle.setAttribute("aria-label", state.name);
      toggle.textContent = this.core.isEnabled(state.id) ? "Disable" : "Enable";
      toggle.disabled = !state.implemented || this.core.busy || !this.core.app.vault.rootPath;
      toggle.addEventListener("click", () => this.run(() => this.core.setEnabled(state.id, !this.core.isEnabled(state.id))));
      actions.appendChild(toggle);
      if (state.settingsSupport === "implemented") {
        const settings = this.document.createElement("button");
        settings.dataset.coreSettings = state.id;
        settings.textContent = "Settings";
        settings.disabled = !this.core.isEnabled(state.id) || this.core.busy;
        settings.addEventListener("click", () => { this.selected = state.id; this.render(); });
        actions.appendChild(settings);
      } else if (state.implemented && state.settingsSupport === "unimplemented") {
        const pending = this.document.createElement("span");
        pending.className = "muted";
        pending.textContent = "Settings not implemented";
        actions.appendChild(pending);
      }
      row.append(info, actions);
      this.host.appendChild(row);
    }
  }

  private renderSettings(id: string): void {
    const state = this.core.state(id);
    const back = this.document.createElement("button");
    back.id = "core-settings-back";
    back.textContent = "Back to core plugins";
    back.addEventListener("click", () => { this.selected = null; this.render(); });
    const title = this.document.createElement("h3");
    title.textContent = state.name;
    const form = this.document.createElement("form");
    form.dataset.coreForm = id;
    const baseline = state.settingsVersion ?? null;
    const fields = JSON.stringify(state.fields), vault = this.core.app.vault, root = vault.rootPath, adapter = vault.adapter, configDir = vault.configDir;
    const current = (): boolean => this.selected === id && this.host.contains(form) && this.core.app.vault === vault && vault.rootPath === root && vault.adapter === adapter && vault.configDir === configDir
      && !this.core.app.changingVault && this.core.isEnabled(id) && (this.core.state(id).settingsVersion ?? null) === baseline && JSON.stringify(this.core.state(id).fields) === fields;
    form.addEventListener("input", () => { this.draft = true; });
    form.addEventListener("change", () => { this.draft = true; });
    form.addEventListener("click", event => { const target = event.target as HTMLButtonElement | null; if (target?.tagName === "BUTTON" && target.type === "button") { this.draft = true; } });
    const inputs = new Map<string, () => CoreSettingValue>();
    for (const field of state.fields) {
      if (field.visible === false) { continue; }
      if (field.type === "commands") {
        inputs.set(field.key, this.renderCommands(form, field.key, state.settings[field.key]));
        continue;
      }
      const label = this.document.createElement("label");
      label.className = "core-setting-field";
      const text = this.document.createElement("span");
      text.textContent = field.label;
      if (field.type === "select") {
        if (!field.options?.length) { throw new Error("The setting has no available choices: " + field.key); }
        const select = this.document.createElement("select");
        select.dataset.coreField = field.key;
        select.disabled = this.core.busy;
        for (const value of field.options) {
          const option = this.document.createElement("option");
          option.value = value;
          option.textContent = value[0].toUpperCase() + value.slice(1);
          select.append(option);
        }
        select.value = String(state.settings[field.key]);
        inputs.set(field.key, () => select.value);
        label.append(text, select);
        form.append(label);
        continue;
      }
      const input = this.document.createElement("input");
      input.type = field.type;
      input.dataset.coreField = field.key;
      input.disabled = this.core.busy;
      if (field.type === "number" || field.type === "range") {
        input.required = true;
        input.step = String(field.step ?? "any");
        input.min = String(field.minimum ?? (field.key === "keepDays" ? 1 : 0));
        input.max = String(field.maximum ?? (field.key === "keepDays" ? 3650 : 10080));
      }
      if (field.type === "checkbox") {
        input.checked = state.settings[field.key] === true;
      } else {
        input.value = String(state.settings[field.key]);
      }
      inputs.set(field.key, () => input.type === "checkbox" ? input.checked : input.type === "number" || input.type === "range" ? Number(input.value) : input.value);
      label.append(text, input);
      if (field.type === "range") {
        const value = this.document.createElement("output");
        const reset = this.document.createElement("button");
        reset.type = "button";
        reset.textContent = "Restore default";
        reset.dataset.coreReset = field.key;
        reset.disabled = this.core.busy;
        const update = (): void => { value.textContent = input.value; reset.hidden = Number(input.value) === 0; };
        input.addEventListener("input", update);
        reset.addEventListener("click", () => { input.value = "0"; update(); });
        update();
        label.append(value, reset);
      }
      form.appendChild(label);
    }
    if (id === "webviewer") {
      const font = form.querySelector<HTMLSelectElement>('[data-core-field="readerFont"]');
      const customFont = form.querySelector<HTMLInputElement>('[data-core-field="readerCustomFont"]');
      const fontLabel = customFont?.closest("label");
      if (font && customFont && fontLabel) {
        const savedCustomFont = readerAppearance(state.settings).readerCustomFont;
        customFont.required = true; customFont.maxLength = 100; customFont.placeholder = "For example, Arial";
        const update = (): void => { fontLabel.hidden = font.value !== "custom"; customFont.disabled = this.core.busy || fontLabel.hidden; };
        font.addEventListener("change", update);
        inputs.set("readerCustomFont", () => font.value === "custom" ? customFont.value : savedCustomFont);
        update();
      }
      const width = form.querySelector<HTMLSelectElement>('[data-core-field="readerWidth"]');
      const custom = form.querySelector<HTMLInputElement>('[data-core-field="readerCustomWidth"]');
      const label = custom?.closest("label");
      if (width && custom && label) {
        const savedCustomWidth = readerAppearance(state.settings).readerCustomWidth;
        const update = (): void => { label.hidden = width.value !== "custom"; custom.disabled = this.core.busy || label.hidden; };
        width.addEventListener("change", update);
        inputs.set("readerCustomWidth", () => width.value === "custom" ? Number(custom.value) : savedCustomWidth);
        update();
      }
    }
    if (id === "canvas") {
      const location = form.querySelector<HTMLSelectElement>('[data-core-field="newFileLocation"]');
      const folder = form.querySelector('[data-core-field="newFileFolderPath"]')?.closest("label");
      if (location && folder) {
        const update = (): void => { folder.hidden = location.value !== "folder"; };
        location.addEventListener("change", update);
        update();
      }
    }
    const save = this.document.createElement("button");
    save.type = "submit";
    save.className = "mod-cta";
    save.dataset.coreSave = id;
    save.disabled = this.core.busy;
    save.textContent = "Save settings";
    form.appendChild(save);
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (!current()) { return; }
      const values = Object.fromEntries([...inputs].map(([key, read]) => [key, read()]));
      this.run(async () => {
        if (!current()) { return; }
        if (id === "webviewer") { clipDefaults(values); readerAppearance(values); }
        await this.core.saveSettings(id, values, baseline);
      });
    });
    this.host.append(back, title, form);
    if (id === "file-recovery") {
      const history = this.document.createElement("button");
      history.textContent = "View recovery history";
      history.dataset.recoverySettingsHistory = "";
      history.disabled = this.core.busy;
      history.addEventListener("click", () => { (this.core.getEnabledPluginById(id) as FileRecovery | null)?.openModal(); });
      this.host.append(history);
    }
  }

  private renderCommands(parent: HTMLElement, key: string, value: unknown): () => CoreSettingValue {
    if (value !== null && (!Array.isArray(value) || !value.every(id => typeof id === "string"))) {
      throw new Error("Pinned commands must be an array of command identifiers or null.");
    }
    const pinned: string[] = value === null ? [] : [...value];
    const container = this.document.createElement("div");
    container.className = "core-command-list";
    container.dataset.coreField = key;
    const title = this.document.createElement("h4");
    title.textContent = "Pinned commands";
    const list = this.document.createElement("div");
    const add = this.document.createElement("div");
    add.className = "core-command-add";
    const input = this.document.createElement("input");
    input.dataset.coreCommandInput = "";
    input.setAttribute("aria-label", "Command to pin");
    input.setAttribute("list", "core-command-options");
    input.placeholder = "Choose a command...";
    input.disabled = this.core.busy;
    input.addEventListener("input", () => input.setCustomValidity(""));
    const options = this.document.createElement("datalist");
    options.id = "core-command-options";
    const render = (): void => {
      list.replaceChildren();
      options.replaceChildren();
      const commands = this.core.app.commands.listCommands();
      pinned.forEach((id, index) => {
        const row = this.document.createElement("div");
        row.className = "core-command-row";
        row.dataset.corePinned = id;
        const name = this.document.createElement("span");
        name.textContent = commands.find(command => command.id === id)?.name ?? `${id} (unavailable)`;
        const button = (text: string, action: string, disabled: boolean, callback: () => void): HTMLButtonElement => {
          const result = this.document.createElement("button");
          result.type = "button";
          result.dataset.corePinAction = action;
          result.textContent = text;
          result.setAttribute("aria-label", `${text}: ${name.textContent}`);
          result.disabled = disabled || this.core.busy;
          result.addEventListener("click", () => { callback(); render(); });
          return result;
        };
        row.append(name,
          button("Move up", "up", index === 0, () => { [pinned[index - 1], pinned[index]] = [pinned[index], pinned[index - 1]]; }),
          button("Move down", "down", index === pinned.length - 1, () => { [pinned[index], pinned[index + 1]] = [pinned[index + 1], pinned[index]]; }),
          button("Remove", "remove", false, () => { pinned.splice(index, 1); }));
        list.appendChild(row);
      });
      if (!pinned.length) {
        const empty = this.document.createElement("p");
        empty.className = "muted";
        empty.textContent = "No pinned commands.";
        list.appendChild(empty);
      }
      commands.filter(command => !pinned.includes(command.id)).sort((left, right) => left.name.localeCompare(right.name)).forEach(command => {
        const option = this.document.createElement("option");
        option.value = command.id;
        option.label = command.name;
        options.appendChild(option);
      });
    };
    const addButton = this.document.createElement("button");
    addButton.type = "button";
    addButton.dataset.corePinAdd = "";
    addButton.textContent = "Add";
    addButton.disabled = this.core.busy;
    addButton.addEventListener("click", () => {
      const command = this.core.app.commands.listCommands().find(command => command.id === input.value || command.name === input.value);
      if (!command || pinned.includes(command.id)) {
        input.setCustomValidity(command ? "This command is already pinned." : "Choose a registered command.");
        input.reportValidity();
        return;
      }
      pinned.push(command.id);
      input.value = "";
      render();
    });
    add.append(input, options, addButton);
    container.append(title, list, add);
    parent.appendChild(container);
    render();
    return () => pinned.length ? [...pinned] : null;
  }
}
