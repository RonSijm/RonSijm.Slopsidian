import type { App } from "./app";
import type { CorePlugins } from "./core-plugins";
import { copyViewData, type ViewStateResult } from "./contracts";
import { element, reportError } from "./dom";
import { Events } from "./events";
import { bindLinkedViewFollowing, hasLinkedGroup, linkedNavigationCurrent, registerLinkedViewMenu } from "./linked-view-menu";
import { icon } from "./icons";
import { clearFrontmatterProperties, frontmatterPropertyPosition, parseMarkdown, renameFrontmatterProperty, reorderFrontmatterProperties, sameValue, validTag } from "./markdown";
import { inferPropertyType, parsePropertyValue, propertyName, propertyTypes } from "./property-types";
import { composingKey, numberText, numericLexemes } from "./properties-lexemes";
import { propertiesPaneState, propertySorts, sortedProperties } from "./properties-pane-model";
import { assertPropertyValueChoice, createPropertyHeading, createPropertyNote, PropertyValueSuggestions, propertyHeadingCreationChoice, propertyNoteCreationChoice, propertyValueChoices, propertyWikiValue, type PropertyNoteCreationOptions } from "./property-value-suggestions";
import { MAX_COMPLETION_RESULTS } from "./builtin-suggestion-model";
import { checkedMultilineText, createMultilinePropertyEditor, createStructuredPropertyInspector, hasMultilineText, multilineListSupported, preserveMultilinePropertySource, propertyTextControl as textControl, replaceMultilinePropertyValue, structuredPropertySourceSupported, type MultilinePropertyEditor } from "./multiline-properties";
import { checkedStructuredPropertySnapshot, createStructuredEditorInspector, createStructuredScalarEditor, preserveStructuredPropertySource, replaceStructuredPropertyValue, structuredPropertyModel, structuredScalarType, structuredScalarLeafEditable, type StructuredScalarEditor, type StructuredScalarLeaf, type StructuredPropertyReviewTarget } from "./structured-properties";
import { createStructuredPropertyOperationEditor, planStructuredPropertyOperation, preserveStructuredPropertyOperationSource, structuredPropertyOperationTargets } from "./structured-property-operations";
import { createStructuredPropertyTransferEditor, isStructuredPropertyTransferKind, planStructuredPropertyTransfer, preserveStructuredPropertyTransferSource, structuredPropertyTransferTargets } from "./structured-property-transfers";
import { createStructuredPropertyCrossTransferEditor, isStructuredPropertyCrossTransferKind, planStructuredPropertyCrossTransfer, preserveStructuredPropertyCrossTransferSource, structuredPropertyCrossTransferTargets } from "./structured-property-cross-transfers";
import { createStructuredPropertyRestructureEditor, isStructuredPropertyRestructureKind, planStructuredPropertyRestructure, preserveStructuredPropertyRestructureSource, structuredPropertyRestructureTargets } from "./structured-property-restructure";
import { openStructuredPropertyInSource, structuredPropertyHandoff } from "./structured-property-handoff";
import { createStructuredPropertyLinkAuthoring, createStructuredPropertyLinkReader, type StructuredPropertyLink, type StructuredPropertyLinkAuthoring } from "./structured-property-links";
import { createStructuredMultilineEditor, planStructuredPropertyMultiline, preserveStructuredPropertyMultilineSource, type StructuredMultilineEditor } from "./structured-property-multiline";
import { Keymap, Modal, Notice } from "./ui";
import { Menu } from "./menu";
import { propertyTypeChoices, propertyTypePresentation, propertyValueMatchesType, reservedPropertyType, sortedPropertyNames, type MetadataCollapseState } from "./property-presentation";
import { PropertyNameSuggestions, propertyNameChoices } from "./property-name-suggestions";
import { PropertyRowClipboard, type PropertyClipboardOperation } from "./property-row-clipboard";
import { focusPropertyInput, normalizePropertyText, pastePropertyText, propertyInput, propertyInputReadonly, propertyInputSelection, propertyInputValue, propertyTextInput, setPropertyInputSelection, setPropertyInputValue, type PropertyInput } from "./property-input";
import { nativePropertyValue, parseNativePropertyValue } from "./property-native-values";
import { PropertyListControls, type PropertyListMutation } from "./property-list-controls";
import { PropertyListTagSuggestions, propertyTagChoices } from "./property-list-suggestions";
import { preserveListPropertySource } from "./property-list-source";
import { bindDrop } from "./property-note-drag";
import { MetadataCollapseMotion } from "./metadata-collapse-motion";
import { openMarkdownLink, openTagSearch } from "./reading";
import { TFile } from "./vault";
import { ItemView, type View } from "./views";
import { MarkdownView, type WorkspaceLeaf } from "./workspace";

function editable(value: unknown): boolean {
  if (value == null || ["string", "boolean", "number"].includes(typeof value)) { return true; }
  return propertyStringList(value) && value.every(entry => !/[\r\n]/.test(entry));
}

function propertyStringList(value: unknown): value is string[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || Object.getOwnPropertySymbols(value).length) { return false; }
  const descriptors = Object.getOwnPropertyDescriptors(value), names = Object.getOwnPropertyNames(value);
  return names.length === value.length + 1 && names.every((key, index) => key === "length" || key === String(index)
    && descriptors[key].enumerable && "value" in descriptors[key] && typeof descriptors[key].value === "string");
}

function displayValue(value: unknown): string {
  if (value === null) { return "null"; }
  if (value === undefined) { return ""; }
  if (Array.isArray(value) && editable(value)) { return value.join("\n"); }
  if (typeof value === "object") { return "Structured YAML value (retained; edit in source)"; }
  return String(value);
}

interface RenderedProperty {
  entry: { key: string; value: unknown };
  containerEl: HTMLElement;
  valueEl: HTMLElement;
  source?: string;
  cleanup?: () => void;
  linksCurrent?: () => boolean;
  sourceSessionCurrent?: () => boolean;
  hasDraft?: () => boolean;
  reviewStructured?: (target: StructuredPropertyReviewTarget, sourceCurrent: () => boolean) => boolean;
  closeMenu?: () => void;
  focusValue?: (mode?: "both" | "start" | "end") => void;
}

interface PropertyValueChange { readonly name: string; readonly prior: unknown; readonly next: unknown; readonly widget: string }
interface NewPropertyDraft {
  readonly file: TFile;
  readonly containerEl: HTMLElement;
  readonly input: HTMLInputElement;
  readonly suggestions: PropertyNameSuggestions;
  pending: boolean;
  pendingName: string | null;
  repeat: boolean;
  dispose(): void;
}
interface PropertyRowActions {
  select(event: MouseEvent, row: HTMLElement): boolean;
  selectedCount(): number;
  nativeAvailable(): boolean;
  nativeAction(operation: PropertyClipboardOperation): Promise<boolean>;
}

function inlinePropertyRow(properties: Properties, file: TFile, name: string, value: unknown, refresh: (name: string) => void, current: (ownedCreationMutation?: boolean) => boolean, source?: string, reviewInSource?: (target: StructuredPropertyReviewTarget) => void, orderedNames?: () => readonly string[] | null, rowActions?: PropertyRowActions): RenderedProperty {
  let prior = value, safeValue = true;
  try { prior = propertyStringList(value) ? structuredClone(value) : value && typeof value === "object" ? checkedStructuredPropertySnapshot(value) : value; } catch { safeValue = false; }
  const row = document.createElement("div");
  row.className = "metadata-property";
  row.tabIndex = 0;
  row.dataset.propertyKey = name.toLowerCase();
  row.dataset.propertyName = name;
  row.dataset.readOnly = String(properties.app.vault.readOnly);
  const run = (action: () => unknown): void => {
    if (!row.isConnected || !current()) { return; }
    properties.app.core.run(() => { if (row.isConnected && current()) { return action(); } }).catch(reportError);
  };
  const widget = properties.app.metadataTypeManager.getAssignedWidget(name) ?? (safeValue ? inferPropertyType(value) : "unknown");
  const label = document.createElement("div");
  label.className = "metadata-property-key";
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "clickable-icon metadata-property-icon";
  edit.dataset.metadataPropertyAction = "type";
  edit.dataset.propertyAction = "type";
  edit.setAttribute("aria-label", `Property type: ${name}`);
  edit.setAttribute("aria-haspopup", "menu");
  edit.append(icon(propertyTypePresentation(widget).icon));
  let propertyMenu: Menu | null = null;
  let focusValue: ((mode?: "both" | "start" | "end") => void) | null = null;
  const showMenu = (event: MouseEvent | KeyboardEvent): void => {
    if (!row.isConnected || !current()) { return; }
    event.preventDefault(); event.stopPropagation();
    if (event.type === "click" && rowActions?.select(event as MouseEvent, row)) { return; }
    if (rowActions) { row.focus(); }
    propertyMenu?.hide();
    const owner = row.closest(".metadata-container"), document = row.ownerDocument;
    propertyMenu = properties.propertyMenu(file, name, prior, widget, () => row.isConnected && current() && !pending, () => refresh(name), orderedNames?.(),
      () => current() && (owner?.ownerDocument ?? row.ownerDocument) === document, rowActions);
    const rect = edit.getBoundingClientRect();
    propertyMenu.showAtPosition({ x: event instanceof row.ownerDocument.defaultView!.MouseEvent && event.clientX ? event.clientX : rect.left,
      y: event instanceof row.ownerDocument.defaultView!.MouseEvent && event.clientY ? event.clientY : rect.bottom }, row.ownerDocument);
  };
  edit.addEventListener("click", showMenu);
  const textTarget = (event: Event): boolean => Boolean((event.target as Element | null)?.closest?.("input,textarea,[contenteditable=true],[data-property-text],a"));
  row.addEventListener("contextmenu", event => { if (!event.defaultPrevented && !textTarget(event)) { showMenu(event); } });
  row.addEventListener("keydown", event => { if (!event.defaultPrevented && !textTarget(event) && (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) { showMenu(event); } });
  row.addEventListener("keydown", event => {
    if (event.isComposing || event.defaultPrevented || event.target !== row || (rowActions?.selectedCount() ?? 0) > 1) { return; }
    if (event.key === "ArrowLeft" || event.key === "h") { event.preventDefault(); title.focus(); }
    else if (["Enter", " ", "A", "i", "ArrowRight", "l"].includes(event.key)) {
      if (focusValue) { event.preventDefault(); focusValue(event.key === "A" ? "end" : event.key === "i" ? "start" : "both"); return; }
      const target = valueEl.querySelector<HTMLElement>("input,textarea,[contenteditable=true],button,a,[tabindex]");
      if (!target) { return; }
      event.preventDefault(); target.focus();
      if (textControl(target) && target.type !== "checkbox") {
        const at = event.key === "A" ? target.value.length : 0;
        target.setSelectionRange(at, event.key === "i" || event.key === "A" ? at : target.value.length);
      }
    }
  });
  const title = document.createElement("input");
  title.className = "metadata-property-key-input";
  title.setAttribute("aria-label", "Property name");
  title.value = name;
  title.readOnly = properties.app.vault.readOnly;
  label.append(edit, title);
  const valueEl = document.createElement("div");
  valueEl.className = "metadata-property-value";
  valueEl.dataset.metadataPropertyValue = "";
  valueEl.dataset.propertyValue = "";
  valueEl.dataset.propertyType = widget;
  const error = document.createElement("div");
  error.className = "metadata-property-error";
  error.setAttribute("role", "alert");
  const multilineList = safeValue && widget === "multitext" && multilineListSupported(value);
  const structuredSession = properties.app.workspace.sessions.get(file.path);
  const structuredSource = structuredSession?.text ?? properties.app.metadataCache.getDocument(file.path)?.text;
  const structuredModel = !editable(value) && !multilineList ? structuredPropertyModel(value, structuredSource, name) : null;
  const structuredOperations = structuredModel && structuredSource !== undefined ? structuredPropertyOperationTargets(structuredSource, name, value) : null;
  const structuredTransfers = structuredModel && structuredSource !== undefined ? structuredPropertyTransferTargets(structuredSource, name, value) : null;
  const structuredCrossTransfers = structuredModel && structuredSource !== undefined ? structuredPropertyCrossTransferTargets(structuredSource, name, value) : null;
  const structuredRestructure = structuredModel && structuredSource !== undefined ? structuredPropertyRestructureTargets(structuredSource, name, value) : null;
  // Nested drafts need a live source session so their physical version can be
  // checked again after the ordinary queue's save/reload, before any transaction.
  const structuredWritable = Boolean(structuredModel && structuredSession) && !properties.app.vault.readOnly;
  const sourceSessionCurrent = (): boolean => properties.app.workspace.sessions.get(file.path) === structuredSession;
  const writable = !properties.app.vault.readOnly && (editable(value) || multilineList) && propertyTypes.some(type => type === widget);
  let pending = false;
  let renaming = false, nameEdited = false;
  const rename = async (focusValue = false): Promise<void> => {
    // Merely focusing a name must not normalize authored spaces or input-sanitized characters.
    if (!nameEdited) { return; }
    const next = title.value.trim(), owner = row.closest(".metadata-container");
    if (renaming || pending || next === name || !row.isConnected || !current() || properties.app.vault.readOnly) { return; }
    renaming = true; title.readOnly = true; error.textContent = "";
    try {
      await properties.app.core.run(() => properties.renameProperty(file, name, next, prior, widget,
        () => { if (!row.isConnected || !current()) { throw new Error("This property belongs to an inactive note or pane."); } }, orderedNames?.()));
      if (!current()) { return; }
      refresh(name);
      if (focusValue && owner?.isConnected) {
        const target = owner.querySelector<HTMLElement>(`[data-property-name="${CSS.escape(next)}"] .metadata-property-value [data-metadata-input]`);
        if (propertyInput(target)) { focusPropertyInput(target); } else { target?.focus(); }
      }
    } catch (issue) { error.textContent = issue instanceof Error ? issue.message : String(issue); title.value = name; }
    finally { renaming = false; nameEdited = false; title.readOnly = properties.app.vault.readOnly; }
  };
  title.addEventListener("input", () => { nameEdited = true; });
  title.addEventListener("blur", () => { void rename(); });
  title.addEventListener("keydown", event => {
    if (composingKey(event)) { return; }
    if (event.key === "Escape") { event.preventDefault(); nameEdited = false; title.value = name; title.blur(); }
    else if (event.key === "Enter" || event.key === "Tab" && !event.shiftKey) {
      event.preventDefault();
      if (!nameEdited || title.value.trim() === name) { nameEdited = false; if (focusValue) { focusValue(); } else { valueEl.querySelector<HTMLElement>("input,textarea,button,[tabindex]")?.focus(); } }
      else { void rename(true); }
    }
  });
  let multilineEditor: MultilinePropertyEditor | null = null, cancelMultiline: ((refresh?: boolean) => void) | null = null, listDraft = false;
  let ordinaryDraft = (): boolean => false;
  let listControls: PropertyListControls | null = null;
  let listDropCleanup: (() => void) | null = null;
  let structuredEditor: StructuredScalarEditor | null = null, cancelStructured: ((refresh?: boolean) => void) | null = null;
  const structuredReviews = new Map<string, { button: HTMLButtonElement; open: () => void }>();
  let openingSourceCurrent: (() => boolean) | undefined;
  const commit = async (next: unknown, guard?: (content: string) => void, transform?: (updated: string, original: string) => string, nested = false, changes?: readonly PropertyValueChange[]): Promise<boolean> => {
    if (pending || !(nested ? structuredWritable : writable) || properties.app.vault.readOnly || !row.isConnected || !current()) { return false; }
    // A selected suggestion also consumes its draft when it resolves to the
    // existing value. Keep its guarded queue/row refresh; otherwise a later
    // blur could save the already-accepted query prefix as a literal value.
    if (!nested && (next === "" || Array.isArray(next) && next.length === 0)) { next = null; }
    if (sameValue(next, value) && !guard) { return true; }
    pending = true;
    row.setAttribute("aria-busy", "true");
    const controls = [...row.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | HTMLButtonElement>("input,textarea,select,button")].map(control => ({ control, disabled: control.disabled, readOnly: textControl(control) && control.readOnly }));
    const textControls = [...row.querySelectorAll<HTMLDivElement>("[data-property-text]")].map(control => ({ control, editable: control.getAttribute("contenteditable"), readonly: control.getAttribute("aria-readonly") }));
    for (const { control } of textControls) { control.setAttribute("contenteditable", "false"); control.setAttribute("aria-readonly", "true"); }
    for (const { control } of controls) {
      if (textControl(control) && control.type !== "checkbox") { control.readOnly = true; }
      else { control.disabled = true; }
    }
    error.textContent = "";
    try {
      await properties.app.core.run(() => {
        if (!row.isConnected || !current()) { throw new Error("This property field belongs to an inactive note or pane."); }
        const order = orderedNames?.();
        const ordered = order ? (updated: string, original: string): string => reorderFrontmatterProperties(transform?.(updated, original) ?? updated, order) : transform;
        return changes ? properties.changeValues(file, changes, guard, ordered) : properties.changeValue(file, name, prior, next, widget, guard, ordered);
      });
      refresh(name);
      return true;
    } catch (issue) {
      error.textContent = issue instanceof Error ? issue.message : String(issue);
      return false;
    } finally {
      pending = false; row.removeAttribute("aria-busy");
      for (const { control, disabled, readOnly } of controls) {
        control.disabled = disabled;
        if (textControl(control)) { control.readOnly = readOnly; }
      }
      for (const { control, editable, readonly } of textControls) { control.setAttribute("contenteditable", editable ?? "false"); control.setAttribute("aria-readonly", readonly ?? "true"); }
    }
  };
  let suggestions: PropertyValueSuggestions | null = null;
  const suggestionInstances = new Set<PropertyValueSuggestions>();
  const attachSuggestions = (input: PropertyInput, existing: readonly string[], nextValue: (value: string) => unknown, allowCreation = true, literal?: () => void, apply: typeof commit = commit): PropertyValueSuggestions => {
    let creatingMutation = false;
    const instance = new PropertyValueSuggestions({ input, container: valueEl, literal, current: ownedCreationMutation => row.isConnected && current(ownedCreationMutation),
      choices: query => {
        const values = propertyValueChoices(properties.app, file, name, widget, existing, query);
        const create = allowCreation ? propertyHeadingCreationChoice(properties.app, file, name, widget, existing, query) ?? propertyNoteCreationChoice(properties.app, file, name, widget, existing, query) : null;
        return create ? [...values.slice(0, MAX_COMPLETION_RESULTS - 1), create] : values;
      },
      preserveOwnedOnBlur: () => creatingMutation && properties.app.workspace.isChangingFiles,
      accept: async (choice, query, owned) => {
        if (choice.kind === "create-note" || choice.kind === "create-heading") {
          const owner = properties.app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(row)), view = owner?.view;
          const mode = view instanceof MarkdownView ? view.getMode() : null, editing = view instanceof MarkdownView ? view.getEditingMode() : null;
          const creationCurrent = (): boolean => owned() && Boolean(owner && view && owner.view === view && properties.app.workspace.getLeafById(owner.id) === owner
            && view.containerEl.contains(row) && (row.checkVisibility?.() ?? true)
            && (!(view instanceof MarkdownView) || view.getMode() === mode && view.getEditingMode() === editing));
          const creationOptions: PropertyNoteCreationOptions = { widget, existing, query, current: creationCurrent,
            commit: async (candidate, guard, transform) => {
              if (!creationCurrent()) { return false; }
              // Creation's inert shell may have blurred this input. Restore its
              // owned focus so the synchronous editor-change render retains
              // the pending field and its eventual save error.
              input.focus({ preventScroll: true });
              if (!creationCurrent()) { return false; }
              return apply(nextValue(candidate), guard, transform);
            },
            ownMutation: pending => { creatingMutation = pending; },
            kept: path => { new Notice(choice.kind === "create-heading"
              ? 'Heading creation in "' + path + '" was confirmed. The property update did not complete; review the current target, property and any unsaved changes.'
              : 'Created "' + path + '". The property update did not complete. The new note was kept; review the property and any unsaved changes.', 10_000); },
            acknowledgedFailure: reportError };
          return choice.kind === "create-heading" ? createPropertyHeading(properties.app, choice, creationOptions) : createPropertyNote(properties.app, choice, creationOptions);
        }
        const guard = (content: string): void => {
          if (!owned()) { throw new Error("This property field closed or changed before its suggestion could be applied."); }
          assertPropertyValueChoice(properties.app, choice, widget, existing, query, content);
        };
        assertPropertyValueChoice(properties.app, choice, widget, existing, query);
        return apply(nextValue(choice.value), guard);
      }, error: message => { error.textContent = message; } });
    suggestionInstances.add(instance);
    return instance;
  };
  const linkProofs: (() => boolean)[] = [];
  const sourceText = (): string | undefined => properties.app.workspace.sessions.get(file.path)?.text ?? properties.app.metadataCache.getDocument(file.path)?.text;
  const openStructured = (target: StructuredScalarLeaf | { kind: Exclude<StructuredPropertyReviewTarget["kind"], "edit">; path: readonly (string | number)[] }, focus: HTMLButtonElement, preview: HTMLElement): void => {
    if (!structuredWritable || pending || !row.isConnected || !current() || properties.app.vault.readOnly || !properties.app.core.isEnabled("properties") || "from" in target && !structuredScalarLeafEditable(target)
      || !(focus.checkVisibility?.() ?? true) || focus.closest("details:not([open])")) { return; }
    const root = properties.app.vault.rootPath, path = file.path, session = properties.app.workspace.sessions.get(path), baseline = sourceText(), sourceCurrent = openingSourceCurrent;
    if (!root || !session || baseline === undefined || !structuredPropertyModel(value, baseline, name)) { error.textContent = "The nested YAML source changed. Review its current value before editing."; return; }
    cancelStructured?.(false);
    const owner = properties.app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(row)), view = owner?.view;
    const mode = view instanceof MarkdownView ? view.getMode() : null, editing = view instanceof MarkdownView ? view.getEditingMode() : null;
    const container = row.parentElement, focusLabel = focus.getAttribute("aria-label"), originalDocument = session.document;
    const originalVersion = originalDocument.version, hadDirtyText = baseline !== originalDocument.content;
    const crossProperty = "kind" in target && isStructuredPropertyCrossTransferKind(target.kind), typeRegistry = crossProperty ? structuredClone(properties.app.configuration.get("types", "types")) : undefined;
    const destinationWidgets = new Map((structuredCrossTransfers?.crossTransferDestinations.get(JSON.stringify(target.path)) ?? []).map(container => [container.property,
      properties.app.metadataTypeManager.getAssignedWidget(container.property) ?? inferPropertyType(properties.values(file)[container.property])]));
    const draftError = row.ownerDocument.createElement("div");
    draftError.className = "metadata-property-error"; draftError.dataset.propertyStructuredError = "";
    draftError.setAttribute("role", "alert"); draftError.style.gridColumn = "1 / -1";
    const reportDraftError = (message: string): void => { error.textContent = draftError.textContent = message; };
    const applyDraft = async (action: () => Promise<boolean>): Promise<boolean> => {
      draftError.textContent = "";
      const applied = await action();
      if (!applied) { draftError.textContent = error.textContent; }
      return applied;
    };
    let acceptedVersion = originalVersion, acceptedDirtySave = false;
    const locationCurrent = (): boolean => Boolean(owner && view && owner.view === view && properties.app.workspace.getLeafById(owner.id) === owner)
      && (!(view instanceof MarkdownView) || view.getMode() === mode && view.getEditingMode() === editing);
    let editor: StructuredScalarEditor, linkAuthoring: StructuredPropertyLinkAuthoring | null = null, textEditor: StructuredMultilineEditor | null = null;
    const owns = (): boolean => editor.active && row.isConnected && current() && !properties.app.vault.readOnly && properties.app.core.isEnabled("properties")
      && root === properties.app.vault.rootPath && path === file.path && properties.app.vault.getFileByPath(path) === file
      && properties.app.workspace.sessions.get(path) === session && session.originRoot === root && !session.isReloading && !session.isSaving
      && sourceCurrent?.() !== false && locationCurrent() && Boolean(view?.containerEl.contains(row)) && (row.checkVisibility?.() ?? true)
      && (!crossProperty || widget === (properties.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(properties.values(file)[name]))
        && sameValue(properties.app.configuration.get("types", "types"), typeRegistry) && [...destinationWidgets].every(([name, widget]) => widget === (properties.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(properties.values(file)[name]))))
      && (editor.element.checkVisibility?.() ?? true) && !editor.element.closest("details:not([open])");
    const guard = (content: string): void => {
      if (!owns() || content !== baseline) { throw new Error("The note or nested property owner changed. Cancel this draft and review the current source before applying it."); }
      linkAuthoring?.assert(content);
      if (session.document.version !== acceptedVersion) {
        // The queue intentionally saves earlier dirty source text before this
        // property edit. Permit that one acknowledged transition only.
        if (!hadDirtyText || acceptedDirtySave || session.document.content !== baseline) { throw new Error("The nested property's physical source version changed. Cancel this draft and review the current source."); }
        acceptedVersion = session.document.version; acceptedDirtySave = true;
      }
    };
    const close = (repaint = true): void => {
      editor.dispose(); preview.hidden = focus.hidden = false;
      if (structuredEditor === editor) { structuredEditor = null; cancelStructured = null; }
      if (repaint && row.isConnected && current()) { refresh(name); }
      if (locationCurrent() && current() && container?.isConnected) {
        const replacement = [...container.querySelectorAll<HTMLElement>("[data-property-key]")].find(element => element.dataset.propertyKey === name);
        const target = [...replacement?.querySelectorAll<HTMLButtonElement>("button") ?? []].find(button => button.getAttribute("aria-label") === focusLabel);
        const visible = target && (target.checkVisibility?.() ?? true) ? target : replacement?.querySelector<HTMLElement>("[data-property-structured] > summary");
        (visible ?? (focus.isConnected ? focus : null))?.focus();
      }
    };
    try { editor = "kind" in target ? isStructuredPropertyCrossTransferKind(target.kind) ? createStructuredPropertyCrossTransferEditor(row.ownerDocument, { kind: target.kind, path: target.path,
      destinations: structuredCrossTransfers?.crossTransferDestinations.get(JSON.stringify(target.path)) ?? [], label: `${name} ${JSON.stringify(target.path)}`, current: owns,
      plan: operation => planStructuredPropertyCrossTransfer(baseline, name, prior, operation),
      apply: plan => { guard(sourceText() ?? ""); const destinationWidget = destinationWidgets.get(plan.operation.property); if (destinationWidget === undefined) { throw new Error("The destination property changed. Cancel this transfer and review its current source."); }
        return applyDraft(() => commit(plan.sourceNext, guard, (updated, original) => preserveStructuredPropertyCrossTransferSource(updated, original, name, plan.operation), true,
          [{ name, prior, next: plan.sourceNext, widget }, { name: plan.operation.property, prior: plan.destinationPrior, next: plan.destinationNext, widget: destinationWidget }])); }, error: reportDraftError, closed: close })
      : isStructuredPropertyTransferKind(target.kind) ? createStructuredPropertyTransferEditor(row.ownerDocument, { kind: target.kind, path: target.path,
      destinations: structuredTransfers?.transferDestinations.get(JSON.stringify(target.path)) ?? [], label: `${name} ${JSON.stringify(target.path)}`, current: owns,
      plan: operation => planStructuredPropertyTransfer(baseline, name, prior, operation),
      apply: plan => { guard(sourceText() ?? ""); return applyDraft(() => commit(plan.next, guard,
        (updated, original) => preserveStructuredPropertyTransferSource(updated, original, name, plan.operation), true)); }, error: reportDraftError, closed: close })
      : isStructuredPropertyRestructureKind(target.kind) ? createStructuredPropertyRestructureEditor(row.ownerDocument, { kind: target.kind, path: target.path,
      label: `${name} ${JSON.stringify(target.path)}`, current: owns,
      plan: operation => planStructuredPropertyRestructure(baseline, name, prior, operation),
      apply: plan => { guard(sourceText() ?? ""); return applyDraft(() => commit(plan.next, guard,
        (updated, original) => preserveStructuredPropertyRestructureSource(updated, original, name, plan.operation), true)); }, error: reportDraftError, closed: close })
      : createStructuredPropertyOperationEditor(row.ownerDocument, { kind: target.kind, path: target.path,
      container: structuredOperations?.containers.get(JSON.stringify(target.path)), label: `${name} ${JSON.stringify(target.path)}`, current: owns,
      position: structuredOperations?.positions.get(JSON.stringify(target.path)),
      plan: operation => planStructuredPropertyOperation(baseline, name, prior, operation),
      apply: plan => { guard(sourceText() ?? ""); return applyDraft(() => commit(plan.next, guard,
        (updated, original) => preserveStructuredPropertyOperationSource(updated, original, name, plan.operation), true)); },
      error: reportDraftError, closed: close })
      : createStructuredScalarEditor(row.ownerDocument, { value: target.value, label: `Edit ${name} ${JSON.stringify(target.path)} (${structuredScalarType(target.value)})`, current: owns,
        textEditor: typeof target.value === "string" ? (value, refresh) => textEditor = createStructuredMultilineEditor(row.ownerDocument, {
          value, label: `${name} ${JSON.stringify(target.path)}`, current: owns, refresh, error: reportDraftError,
          plan: candidate => planStructuredPropertyMultiline(baseline, name, target.path, candidate)
        }) : undefined,
        textLinks: typeof target.value === "string" ? (input, update) => {
          const authoring = createStructuredPropertyLinkAuthoring(row.ownerDocument, { app: properties.app, context: { file, property: name, value: prior, path: target.path, sourceText: baseline }, input, value: () => textEditor?.value() ?? input.value, current: owns, update, error: reportDraftError });
          linkAuthoring = authoring;
          return { element: authoring.element, dispose() { authoring.dispose(); if (linkAuthoring === authoring) { linkAuthoring = null; } } };
        } : undefined,
        apply: candidate => { const reviewed = typeof candidate === "string" ? textEditor?.reviewed(candidate) : null;
          const reviewedGuard = (content: string): void => { guard(content); if (typeof candidate === "string") { textEditor?.assert(candidate); } }; reviewedGuard(sourceText() ?? ""); return applyDraft(() => commit(replaceStructuredPropertyValue(prior, target.path, target.value, candidate), reviewedGuard,
          (updated, original) => reviewed ? preserveStructuredPropertyMultilineSource(updated, original, reviewed) : preserveStructuredPropertySource(updated, original, name, target.path, candidate), true)); },
        error: reportDraftError, closed: close }); }
    catch (issue) { error.textContent = issue instanceof Error ? issue.message : String(issue); return; }
    if (linkAuthoring) { editor.element.insertBefore(draftError, editor.element.querySelector(".metadata-structured-actions")); } else { editor.element.append(draftError); }
    structuredEditor = editor; cancelStructured = close; preview.hidden = focus.hidden = true;
    focus.parentElement!.append(editor.element); editor.input.focus(); if (textControl(editor.input)) { editor.input.select(); }
  };
  const openMultiline = (text: string, hidden: HTMLElement[], focus: HTMLButtonElement, replace: (text: string) => unknown, index?: number): void => {
    if (!writable || pending || !row.isConnected || !current()) { return; }
    try { checkedMultilineText(text); } catch (issue) { error.textContent = issue instanceof Error ? issue.message : String(issue); return; }
    cancelMultiline?.(false); suggestions?.close();
    const root = properties.app.vault.rootPath, path = file.path, session = properties.app.workspace.sessions.get(path), baseline = sourceText();
    if (!root || baseline === undefined) { error.textContent = "Load this note before editing its multiline value."; return; }
    const owner = properties.app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(row)), view = owner?.view;
    const mode = view instanceof MarkdownView ? view.getMode() : null, editing = view instanceof MarkdownView ? view.getEditingMode() : null;
    const container = row.parentElement, focusLabel = focus.getAttribute("aria-label");
    const locationCurrent = (): boolean => Boolean(owner && view && owner.view === view && properties.app.workspace.getLeafById(owner.id) === owner)
      && (!(view instanceof MarkdownView) || view.getMode() === mode && view.getEditingMode() === editing);
    let editor: MultilinePropertyEditor;
    const owns = (): boolean => editor.active && row.isConnected && current() && !properties.app.vault.readOnly
      && root === properties.app.vault.rootPath && path === file.path && properties.app.vault.getFileByPath(path) === file
      && properties.app.workspace.sessions.get(path) === session && (!session || session.originRoot === root && !session.isReloading && !session.isSaving)
      && locationCurrent() && Boolean(view?.containerEl.contains(row)) && (row.checkVisibility?.() ?? true);
    const guard = (content: string): void => {
      if (!owns() || content !== baseline) { throw new Error("The note or multiline property owner changed. Cancel this draft and review the current source before applying it."); }
    };
    const close = (repaint = true): void => {
      editor.dispose(); for (const element of hidden) { element.hidden = false; }
      if (multilineEditor === editor) { multilineEditor = null; cancelMultiline = null; }
      if (repaint && row.isConnected && current()) { refresh(name); }
      if (locationCurrent() && current() && container?.isConnected) {
        const replacement = [...container.querySelectorAll<HTMLElement>("[data-property-key]")].find(element => element.dataset.propertyKey === name);
        const target = [...replacement?.querySelectorAll<HTMLButtonElement>("button") ?? []].find(button => button.getAttribute("aria-label") === focusLabel);
        (target ?? (focus.isConnected ? focus : null))?.focus();
      }
    };
    editor = createMultilinePropertyEditor(row.ownerDocument, { value: text, label: `Edit multiline value in ${name}`, current: owns,
      apply: candidate => { guard(sourceText() ?? ""); return commit(replace(candidate), guard, (updated, original) => preserveMultilinePropertySource(updated, original, name, index)); },
      error: message => { error.textContent = message; }, closed: close });
    multilineEditor = editor; cancelMultiline = close;
    for (const element of hidden) { element.hidden = true; }
    valueEl.append(editor.element); editor.input.focus(); editor.input.select();
  };
  const wikiAnchor = (value: string, index?: number, draftCurrent: () => boolean = () => true): HTMLAnchorElement | null => {
    const choice = propertyWikiValue(properties.app, file, name, value, index);
    linkProofs.push(() => {
      const fresh = propertyWikiValue(properties.app, file, name, value, index);
      return choice === null ? fresh === null : fresh?.target === choice.target && fresh.targetPath === choice.targetPath
        && fresh.linktext === choice.linktext && fresh.label === choice.label;
    });
    if (!choice) { return null; }
    const anchor = document.createElement("a");
    anchor.href = "#"; anchor.className = "internal-link metadata-property-link"; anchor.textContent = choice.label;
    anchor.dataset.propertyWikiValue = value; anchor.dataset.propertyWikiTarget = choice.targetPath;
    anchor.setAttribute("aria-label", "Open " + choice.label); anchor.title = choice.targetPath + " — " + value;
    anchor.addEventListener("mousedown", event => { if (event.button <= 1) { event.preventDefault(); } });
    const open = (event: MouseEvent): void => {
      if (event.button > 1) { return; }
      event.preventDefault();
      if (!draftCurrent()) { error.textContent = "Finish or cancel this property draft before opening its stored link."; return; }
      run(() => {
        const fresh = propertyWikiValue(properties.app, file, name, value, index);
        if (!anchor.isConnected || !draftCurrent() || !fresh || fresh.target !== choice.target || fresh.targetPath !== choice.targetPath || fresh.linktext !== choice.linktext) {
          error.textContent = "This property link or its destination changed. Review the current property before opening it."; return;
        }
        return properties.app.workspace.openLinkText(fresh.linktext, file.path, event.button === 1 || event.ctrlKey || event.metaKey ? "tab" : false);
      });
    };
    anchor.addEventListener("click", open); anchor.addEventListener("auxclick", open);
    return anchor;
  };
  const readNestedLink = structuredSource !== undefined && structuredModel ? createStructuredPropertyLinkReader(properties.app, file, name, prior, structuredSource) : null;
  const nestedLink = (leaf: StructuredScalarLeaf): HTMLAnchorElement | null => {
    if (structuredSource === undefined || typeof leaf.value !== "string") { return null; }
    const root = properties.app.vault.rootPath, adapter = properties.app.vault.adapter;
    const choice = readNestedLink?.(leaf.path) ?? null;
    const exact = (fresh: StructuredPropertyLink | null): boolean => choice === null ? fresh === null : fresh?.target === choice.target && fresh.targetPath === choice.targetPath
      && fresh.targetText === choice.targetText && fresh.linktext === choice.linktext && fresh.label === choice.label && fresh.format === choice.format;
    linkProofs.push(() => root === properties.app.vault.rootPath && adapter === properties.app.vault.adapter && exact(readNestedLink?.(leaf.path) ?? null));
    if (!choice) { return null; }
    const anchor = row.ownerDocument.createElement("a"); anchor.href = "#"; anchor.className = "internal-link metadata-property-link metadata-structured-link"; anchor.textContent = choice.label;
    anchor.dataset.propertyStructuredLink = JSON.stringify(leaf.path); anchor.dataset.propertyLinkTarget = choice.targetPath; anchor.dataset.propertyLinkFormat = choice.format;
    anchor.setAttribute("aria-label", "Open " + choice.label); anchor.title = choice.targetPath + " — " + leaf.value;
    anchor.addEventListener("mousedown", event => { if (event.button <= 1) { event.preventDefault(); } });
    const open = (event: MouseEvent): void => {
      if (event.button > 1) { return; } event.preventDefault();
      if (structuredEditor?.active || multilineEditor?.active || listDraft) { error.textContent = "Finish or cancel this property draft before opening its stored link."; return; }
      run(() => {
        const fresh = readNestedLink?.(leaf.path) ?? null;
        if (!anchor.isConnected || !(anchor.checkVisibility?.() ?? true) || anchor.closest("details:not([open])") || structuredEditor?.active || root !== properties.app.vault.rootPath
          || adapter !== properties.app.vault.adapter || !sourceSessionCurrent() || !fresh || !exact(fresh)) { error.textContent = "This nested link or its destination changed. Review the current property before opening it."; return; }
        return properties.app.workspace.openLinkText(fresh.linktext, file.path, event.button === 1 || event.ctrlKey || event.metaKey ? "tab" : false);
      });
    };
    anchor.addEventListener("click", open); anchor.addEventListener("auxclick", open); return anchor;
  };
  const list = value == null || value === "" ? [] : typeof value === "string" ? [value] : safeValue && Array.isArray(value) && value.every(entry => typeof entry === "string") ? value as string[] : null;
  if (["tags", "multitext", "aliases"].includes(widget) && list) {
    const tags = widget === "tags";
    const captureListOwner = () => {
      const pane = properties.app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(row)), owner = pane?.view;
      return { pane, owner, parent: pane?.parent, paneRoot: pane?.getRoot(), root: properties.app.vault.rootPath, path: file.path, source: sourceText(),
        mode: owner instanceof MarkdownView ? owner.getMode() : null, editing: owner instanceof MarkdownView ? owner.getEditingMode() : null };
    };
    type ListAuthority = ReturnType<typeof captureListOwner>;
    const authorities = new WeakMap<HTMLDivElement, ListAuthority>(); let actionAuthority: ListAuthority | null = null;
    const listOwnerCurrent = (proof: ListAuthority, requireSession = true, host: HTMLElement = row): boolean => current() && host.isConnected
      && properties.app.vault.rootPath === proof.root && file.path === proof.path && properties.app.vault.getFileByPath(proof.path) === file
      && (!requireSession || properties.app.workspace.sessions.get(proof.path) === structuredSession && (!structuredSession || structuredSession.originRoot === proof.root && !structuredSession.isReloading))
      && (!proof.pane || properties.app.workspace.getLeafById(proof.pane.id) === proof.pane && proof.pane.view === proof.owner && proof.pane.parent === proof.parent
        && proof.pane.getRoot() === proof.paneRoot && Boolean(proof.owner?.containerEl.contains(host)))
      && (!(proof.owner instanceof MarkdownView) || proof.owner.getMode() === proof.mode && proof.owner.getEditingMode() === proof.editing);
    const begin = (input: HTMLDivElement | null, clean: boolean): void => {
      if (!clean || pending || !row.isConnected || !current() || properties.app.vault.readOnly) { return; }
      const previous = input ? authorities.get(input) : null; if (previous && !listOwnerCurrent(previous)) { return; }
      try {
        const values = properties.values(file), proof = captureListOwner();
        if (proof.source !== undefined && listOwnerCurrent(proof) && Object.hasOwn(values, name) && sameValue(values[name], prior)
          && (properties.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name])) === widget) {
          if (input) { authorities.set(input, proof); } else { actionAuthority = proof; }
        }
      } catch { /* The actual mutation reports unavailable or changed metadata. */ }
    };
    const captureReturn = (requireSession = true) => {
      const proof = captureListOwner(), host = row.closest<HTMLElement>(".metadata-container") ?? row.parentElement ?? row;
      const replacement = (): HTMLElement | null => [...host.querySelectorAll<HTMLElement>("[data-property-key]")].find(element => element.dataset.propertyName === name) ?? (row.isConnected ? row : null);
      return { current: () => listOwnerCurrent(proof, requireSession, host), row: replacement,
        root: () => replacement()?.querySelector<HTMLElement>("[data-property-list]") ?? null };
    };
    const changeList = async (next: readonly string[], mutation: PropertyListMutation): Promise<boolean> => {
      const proof = mutation.input ? authorities.get(mutation.input) : actionAuthority;
      const guard = (content: string): void => {
        if (!proof || !listOwnerCurrent(proof) || mutation.input && !mutation.input.isConnected
          || (list.some(hasMultilineText) || next.some(hasMultilineText)) && content !== proof.source) { throw new Error("This list or its source owner changed. Cancel the draft and review the current note."); }
        const values = properties.values(file);
        if (!Object.hasOwn(values, name) || !sameValue(values[name], prior)
          || (properties.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name])) !== widget) { throw new Error("This property changed while you were editing. Cancel the draft and review its current value."); }
        mutation.guard?.(content);
      };
      guard(sourceText() ?? "");
      const index = mutation.index, transform = mutation.transform ?? (mutation.kind === "edit" && index !== undefined && Array.isArray(value)
        && (hasMultilineText(list[index]) || hasMultilineText(next[index])) ? (updated: string, original: string) => preserveMultilinePropertySource(updated, original, name, index) : undefined);
      return commit([...next], guard, (updated, original) => preserveListPropertySource(transform?.(updated, original) ?? updated, original, name));
    };
    const showListMenu = (event: MouseEvent, index: number, actions: { edit(): void; remove(): void }): void => {
      propertyMenu?.hide(); const item = list[index], proof = captureListOwner(), menu = propertyMenu = new Menu();
      const valid = (): boolean => { try { return row.isConnected && listOwnerCurrent(proof) && sameValue(properties.values(file)[name], prior); } catch { return false; } };
      menu.addItem(choice => choice.setTitle("Edit").setIcon("lucide-edit-3").setDisabled(!writable).onClick(() => { if (valid()) { actions.edit(); } }));
      menu.addItem(choice => choice.setTitle("Copy").setIcon("lucide-copy").onClick(() => {
        if (!valid()) { return; } const clipboard = row.ownerDocument.defaultView?.navigator?.clipboard;
        if (!clipboard) { error.textContent = "Clipboard access is unavailable in this window."; return; }
        void clipboard.writeText(item).catch(issue => { if (row.isConnected) { error.textContent = String(issue instanceof Error ? issue.message : issue); } });
      }));
      menu.addItem(choice => choice.setTitle("Remove from list").setIcon("lucide-trash-2").setWarning(true).setDisabled(!writable).onClick(() => { if (valid()) { actions.remove(); } }));
      menu.showAtPosition({ x: event.clientX, y: event.clientY }, row.ownerDocument);
    };
    const create = (text: string): string | null => {
      if (widget === "aliases") { return text.trim() || null; }
      if (tags) {
        if (!text.trim()) { return null; }
        if (!validTag(text.startsWith("#") ? text.slice(1) : text)) { throw new Error("Enter a valid tag without spaces or a numeric-only name."); }
      }
      return text || null;
    };
    const duplicate = widget === "multitext" ? undefined : (candidate: string, values: readonly string[]): number => {
      const key = (text: string): string => tags && text.startsWith("#") ? text.slice(1) : text;
      return values.findIndex(item => key(item) === key(candidate));
    };
    const renderListValue = (item: string, index: number, content: HTMLDivElement, pill: HTMLDivElement): void => {
      const text = tags && item.startsWith("#") ? item.slice(1) : item;
      const linked = widget === "multitext" ? wikiAnchor(item, Array.isArray(value) ? index : undefined, () => !listControls?.hasDraft) : null;
      if (linked) { linked.classList.add("multi-select-pill-content-link"); content.append(linked); }
      else {
        const markdown = widget === "multitext" ? /^\[([^\]\r\n]*)\]\(([^)\r\n]+)\)$/.exec(item) : null, destination = markdown?.[2] ?? item;
        const email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(destination), external = /^(?:https?:\/\/|mailto:|\/\/)[^\s<>]+$/i.test(destination) || email;
        if (widget === "multitext" && (markdown || external)) {
          const anchor = document.createElement("a"); anchor.className = external ? "external-link" : "internal-link"; anchor.href = external ? email ? "mailto:" + destination : destination : "#";
          anchor.dataset.propertyListLink = String(index); anchor.textContent = markdown?.[1] ?? item;
          anchor.addEventListener("click", event => { event.preventDefault(); run(() => {
            if (listControls?.hasDraft || !sameValue(properties.values(file)[name], prior)) { error.textContent = "Finish or cancel this list draft before opening its stored link."; return; }
            if (!external && !properties.app.metadataCache.resolveReference?.({ link: destination, original: item, kind: "markdown", position: { start: { line: 0, ch: 0, offset: 0 }, end: { line: 0, ch: 0, offset: 0 } } }, file.path)?.file) { error.textContent = "This list link no longer resolves to a current note."; return; }
            return openMarkdownLink(properties.app, file.path, email ? "mailto:" + destination : destination, false, event.ctrlKey || event.metaKey);
          }); }); content.append(anchor);
        } else if (tags) { const span = document.createElement("span"); span.textContent = text; content.append(span); }
        else { content.textContent = text; }
      }
      if (tags) {
        content.classList.add("metadata-tag"); if (!validTag(text)) { pill.classList.add("is-invalid"); pill.title = "Invalid tag"; }
        content.addEventListener("click", event => { event.preventDefault(); run(() => openTagSearch(properties.app, text)); });
        content.addEventListener("auxclick", event => { if (event.button === 1) { event.preventDefault(); run(() => openTagSearch(properties.app, text)); } });
      } else if (widget === "aliases" && !item.trim()) { pill.classList.add("is-invalid"); }
      if (widget === "multitext" && hasMultilineText(item)) {
        delete pill.dataset.propertyEditValue; content.classList.add("metadata-multiline-preview");
        const editValue = document.createElement("button"); editValue.type = "button"; editValue.className = "metadata-value-edit"; editValue.disabled = !writable;
        editValue.dataset.propertyEditValue = String(index); editValue.setAttribute("aria-label", "Edit value " + (index + 1) + " in " + name); editValue.textContent = "Edit";
        editValue.addEventListener("click", event => { event.stopPropagation(); openMultiline(item, [pill], editValue, candidate => replaceMultilinePropertyValue(list, index, candidate), index); });
        pill.append(editValue);
      }
    };
    const controls = new PropertyListControls({ container: valueEl, values: list, label: name, current: () => row.isConnected && current(),
      writable: () => writable && !properties.app.vault.readOnly && !pending && !multilineEditor?.active && !structuredEditor?.active,
      create, duplicate, render: renderListValue, removeIcon: () => icon("lucide-x"), begin, change: changeList, captureReturn,
      cancel: () => {
        if (!row.isConnected || !current()) { return; }
        let changed = true;
        try { const values = properties.values(file); changed = !Object.hasOwn(values, name) || !sameValue(values[name], prior)
          || (properties.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name])) !== widget; } catch { /* Display current metadata errors after discarding the draft. */ }
        if (changed) { refresh(name); }
      }, error: message => { error.textContent = message; }, menu: showListMenu,
      editOverride: (index, pill) => {
        if (widget !== "multitext" || !hasMultilineText(list[index])) { return false; }
        pill.querySelector<HTMLButtonElement>("button[data-property-edit-value]")?.click(); return true;
      },
      setupInput: (input, context) => {
        if (tags) {
          if (context.index !== null) { return undefined; }
          return new PropertyListTagSuggestions(input, { current: () => row.isConnected && current(), choices: query => propertyTagChoices(properties.app, list, query),
            accept: (candidate, query, owned) => context.commit(context.next(candidate), () => {
              if (!owned() || !propertyTagChoices(properties.app, list, query).some(choice => choice.value === candidate)) { throw new Error("This tag suggestion changed. Review the current tags before adding it."); }
            }), error: message => { error.textContent = message; } });
        }
        if (widget === "aliases" && context.index !== null) { return undefined; }
        const instance = attachSuggestions(input, context.existing, candidate => context.next(candidate), context.index === null, context.literal,
          (next, guard, transform) => context.commit(next as string[], guard, transform));
        return { get accepting() { return instance.accepting; }, get suppressBlurCommit() { return instance.suppressBlurCommit; },
          dispose: () => { instance.dispose(); suggestionInstances.delete(instance); } };
      } });
    listControls = controls; ordinaryDraft = () => controls.hasDraft; focusValue = mode => controls.focus(mode); linkProofs.push(sourceSessionCurrent);
    if (widget === "multitext") {
      listDropCleanup = bindDrop(properties.app, controls.element, file.path, (values, guard) => controls.append(values, guard),
        () => row.isConnected && current() && !properties.app.vault.readOnly);
    }
  } else if (widget === "text" && editable(value) && !Array.isArray(value)) {
    const input = document.createElement("div"), initial = value == null ? "" : String(value).replace(/\r\n?/g, "\n");
    input.className = "metadata-input-longtext"; input.dataset.metadataInput = ""; input.dataset.propertyText = "";
    input.setAttribute("contenteditable", String(writable)); input.setAttribute("aria-readonly", String(!writable)); input.setAttribute("role", "textbox");
    input.setAttribute("aria-label", `Property ${name}`); input.setAttribute("aria-multiline", "true"); input.setAttribute("placeholder", "Empty"); input.tabIndex = 0;
    input.spellcheck = properties.app.vault.getConfig("spellcheck") !== false; setPropertyInputValue(input, initial);
    let composing = false, returning = false, edited = false, rejected = false, link: HTMLDivElement | null = null;
    const capture = () => {
      const pane = properties.app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(row)), owner = pane?.view;
      return { pane, owner, parent: pane?.parent, paneRoot: pane?.getRoot(), root: properties.app.vault.rootPath, path: file.path,
        source: sourceText(), mode: owner instanceof MarkdownView ? owner.getMode() : null, editing: owner instanceof MarkdownView ? owner.getEditingMode() : null };
    };
    let authority: ReturnType<typeof capture> | null = null;
    const authorityCurrent = (proof: ReturnType<typeof capture>): boolean => {
      const { pane, owner, parent, paneRoot, root, path, mode, editing } = proof;
      return row.isConnected && current() && file.path === path && properties.app.vault.rootPath === root
        && properties.app.workspace.sessions.get(path) === structuredSession && (!structuredSession || structuredSession.originRoot === root && !structuredSession.isReloading)
        && (!pane || properties.app.workspace.getLeafById(pane.id) === pane && pane.view === owner && pane.parent === parent && pane.getRoot() === paneRoot && Boolean(owner?.containerEl.contains(row)))
        && (!(owner instanceof MarkdownView) || owner.getMode() === mode && owner.getEditingMode() === editing);
    };
    const beginAuthoring = (): void => {
      // A reused clean row may predate an unrelated body edit. Start a new
      // exact-source proof with the user gesture, while dirty/pending controls
      // and retired owners retain the original proof for refusal or Cancel.
      if (pending || composing || edited || propertyInputValue(input) !== initial || propertyInputReadonly(input) || input.ownerDocument.activeElement !== input
        || !row.isConnected || !current() || authority && !authorityCurrent(authority)) { return; }
      try {
        const values = properties.values(file), next = capture();
        if (next.source !== undefined && authorityCurrent(next) && Object.hasOwn(values, name) && sameValue(values[name], prior)
          && (properties.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name])) === widget) { authority = next; }
      } catch { /* Commit reports unavailable or changed source without rebasing. */ }
    };
    const showEditor = (): void => { link?.remove(); if (input.parentElement !== valueEl) { valueEl.insertBefore(input, valueEl.firstChild); } };
    focusValue = mode => { if (pending || !row.isConnected || !current()) { return; } showEditor(); focusPropertyInput(input, mode); };
    const captureReturnOwner = (requireSession = true): (() => boolean) => {
      const container = row.closest(".metadata-container"), proof = capture();
      return () => current() && file.path === proof.path && properties.app.vault.rootPath === proof.root && (container?.isConnected ?? row.isConnected)
        && (!requireSession || properties.app.workspace.sessions.get(proof.path) === structuredSession && (!structuredSession || structuredSession.originRoot === proof.root && !structuredSession.isReloading))
        && (!proof.pane || properties.app.workspace.getLeafById(proof.pane.id) === proof.pane && proof.pane.view === proof.owner && proof.pane.parent === proof.parent && proof.pane.getRoot() === proof.paneRoot && Boolean(proof.owner?.containerEl.contains(container ?? row)))
        && (!(proof.owner instanceof MarkdownView) || proof.owner.getMode() === proof.mode && proof.owner.getEditingMode() === proof.editing);
    };
    const save = async (blur = false): Promise<boolean> => {
      if (pending || composing || !writable || properties.app.vault.readOnly || propertyInputReadonly(input) || !row.isConnected || !current()) { return false; }
      const raw = propertyInputValue(input);
      if (raw === initial && !(edited && raw === "" && value === "")) { edited = false; rejected = false; error.textContent = ""; return true; }
      try {
        const candidate = checkedMultilineText(blur ? raw.trimEnd() : raw), proof = authority;
        const guard = (content: string): void => {
          if (!proof || !authorityCurrent(proof) || (hasMultilineText(value) || hasMultilineText(candidate)) && content !== proof.source) { throw new Error("This property or its source owner changed. Cancel the draft and review the current note."); }
          const values = properties.values(file);
          if (!Object.hasOwn(values, name) || !sameValue(values[name], prior) || (properties.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name])) !== widget) { throw new Error("This property changed while you were editing. Review its current value."); }
        };
        guard(sourceText() ?? "");
        const accepted = await commit(candidate, guard, typeof value === "string" && candidate !== "" ? (updated, original) => preserveMultilinePropertySource(updated, original, name) : undefined);
        rejected = !accepted; return accepted;
      } catch (issue) { rejected = true; error.textContent = issue instanceof Error ? issue.message : String(issue); return false; }
    };
    const replacementRow = (container: Element | null): HTMLElement | null => [...container?.querySelectorAll<HTMLElement>("[data-property-key]") ?? []].find(element => element.dataset.propertyName === name) ?? (row.isConnected ? row : null);
    const finishEnter = async (): Promise<void> => {
      const document = input.ownerDocument, container = row.closest(".metadata-container"), owned = captureReturnOwner(); let intervened = false;
      const gesture = (): void => { intervened = true; };
      for (const type of ["pointerdown", "keydown"]) { document.addEventListener(type, gesture, true); }
      try {
        const accepted = await save(), replacement = replacementRow(container);
        const active = document.activeElement, field = replacement?.querySelector("[data-metadata-input]");
        if (!intervened && owned() && (active === input || active === row || active === field || active === document.body)) {
          returning = true;
          if (accepted) { replacement?.focus(); } else if (input.isConnected) { input.focus({ preventScroll: true }); }
          returning = false;
        }
      } finally { for (const type of ["pointerdown", "keydown"]) { document.removeEventListener(type, gesture, true); } }
    };
    const cancel = (): void => {
      const document = input.ownerDocument, container = row.closest(".metadata-container"), owned = captureReturnOwner(false);
      setPropertyInputValue(input, initial); edited = false; rejected = false; error.textContent = "";
      returning = true;
      try {
        if (owned()) {
          let changed = true;
          try { const values = properties.values(file); changed = !Object.hasOwn(values, name) || !sameValue(values[name], prior) || (properties.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name])) !== widget; } catch { /* Render the current metadata error after cancelling this draft. */ }
          if (changed) { refresh(name); }
        }
        const replacement = replacementRow(container);
        const active = document.activeElement, field = replacement?.querySelector("[data-metadata-input]");
        if (owned() && (active === input || active === row || active === field || active === document.body)) { replacement?.focus(); }
      } finally { returning = false; }
    };
    suggestions = attachSuggestions(input, [], candidate => candidate, true, () => { void finishEnter(); });
    input.addEventListener("compositionstart", () => { composing = true; }); input.addEventListener("compositionend", () => { composing = false; });
    input.addEventListener("focus", beginAuthoring);
    input.addEventListener("beforeinput", event => { if (!event.defaultPrevented && !(event as InputEvent).isComposing) { beginAuthoring(); } });
    input.addEventListener("input", event => { if (!composing && !(event as InputEvent).isComposing) { edited = true; normalizePropertyText(input, event as InputEvent); } }, { capture: true });
    input.addEventListener("paste", event => { if (composing) { event.preventDefault(); return; } pastePropertyText(input, event); });
    input.addEventListener("keydown", event => {
      if (pending || composing || composingKey(event) || event.defaultPrevented) { return; }
      if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void finishEnter(); }
      else if (event.key === "Escape") { event.preventDefault(); cancel(); }
    });
    input.addEventListener("blur", event => {
      if (!returning && !event.defaultPrevented && !suggestions?.suppressBlurCommit) { void save(true); }
      if (link && !pending && !suggestions?.accepting && propertyInputValue(input) === initial) { input.remove(); valueEl.insertBefore(link, valueEl.firstChild); }
    });
    ordinaryDraft = () => rejected || composing || input.isConnected && input.ownerDocument.activeElement === input && propertyInputValue(input) !== initial;
    const wiki = /^\[\[[^\]\r\n]+\]\]$/.test(initial), markdown = /^\[([^\]\r\n]*)\]\(([^)\r\n]+)\)$/.exec(initial);
    const raw = markdown?.[2] ?? initial, email = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(raw), external = /^(?:https?:\/\/|mailto:|\/\/)[^\s<>]+$/i.test(raw) || email;
    if (wiki || markdown || external) {
      link = document.createElement("div"); link.className = "metadata-link"; link.dataset.propertyTextLink = "";
      const inner = document.createElement("div"), flair = document.createElement("div"); inner.className = "metadata-link-inner";
      let anchor = wiki ? wikiAnchor(initial, undefined, () => propertyInputValue(input) === initial) : null;
      if (!anchor) {
        anchor = document.createElement("a"); anchor.className = external ? "external-link" : "internal-link"; anchor.href = external ? email ? "mailto:" + raw : raw : "#";
        anchor.textContent = markdown?.[1] ?? (wiki ? initial.slice(2, -2).split("|").at(-1)! : initial);
        anchor.addEventListener("click", event => {
          event.preventDefault();
          run(() => {
            if (!sameValue(properties.values(file)[name], prior) || propertyInputValue(input) !== initial) { throw new Error("This property link changed. Review its current value."); }
            if (!external) {
              const target = properties.app.metadataCache.resolveReference?.({ link: raw, original: raw, kind: "markdown", position: { start: { line: 0, ch: 0, offset: 0 }, end: { line: 0, ch: 0, offset: 0 } } }, file.path);
              if (!target?.file) { throw new Error("This property link does not resolve to a current note. Edit it to choose a destination."); }
            }
            return openMarkdownLink(properties.app, file.path, email ? "mailto:" + raw : raw, wiki, event.ctrlKey || event.metaKey);
          });
        });
      }
      inner.append(anchor); flair.className = "metadata-link-flair"; flair.dataset.propertyTextEdit = ""; flair.setAttribute("role", "button"); flair.setAttribute("aria-label", `Edit property ${name}`);
      flair.setAttribute("aria-disabled", String(!writable)); flair.tabIndex = writable ? 0 : -1; flair.append(icon("lucide-pencil"));
      const editable = (): boolean => writable && !properties.app.vault.readOnly && !pending && row.isConnected && current();
      link.addEventListener("click", event => { if (!event.defaultPrevented && editable()) { event.preventDefault(); focusValue?.(); } });
      flair.addEventListener("keydown", event => { if (!event.isComposing && ["Enter", " "].includes(event.key) && editable()) { event.preventDefault(); focusValue?.(); } });
      link.append(inner, flair); valueEl.append(link);
    } else { valueEl.append(input); }
  } else if (editable(value) && propertyTypes.some(type => type === widget) && !Array.isArray(value) && (typeof value !== "object" || value === null)) {
    const input = document.createElement("input");
    input.className = widget === "checkbox" ? "metadata-input-checkbox" : "metadata-input";
    input.dataset.metadataInput = "";
    input.setAttribute("aria-label", `Property ${name}`);
    const native = nativePropertyValue(widget, value, source);
    if (native) { input.classList.add(widget === "number" ? "metadata-input-number" : "metadata-input-text"); if (widget === "date" || widget === "datetime") { input.classList.add(widget === "date" ? "mod-date" : "mod-datetime"); } }
    input.type = widget === "checkbox" ? "checkbox" : native?.inputType ?? "text";
    input.value = native?.value ?? (value == null ? "" : typeof value === "number" ? numberText(value, source) : String(value));
    if (native) {
      input.dataset.propertyNativeValue = widget;
      if (native.max) { input.max = native.max; } if (native.step) { input.step = native.step; } if (native.inputMode) { input.inputMode = native.inputMode; }
      if (native.sourceHint) { input.title = native.sourceHint; } if (native.requiresSourceEdit) { input.dataset.propertySourceEdit = "true"; }
    }
    input.checked = value === true;
    if (widget === "checkbox") { input.indeterminate = value == null; input.dataset.indeterminate = String(value == null); }
    input.placeholder = "Empty";
    input.disabled = !writable;
    const initial = input.value;
    let edited = false, rejected = false, composing = false, returning = false;
    const captureOwner = (): (() => boolean) => {
      const container = row.closest(".metadata-container"), root = properties.app.vault.rootPath, path = file.path;
      const pane = properties.app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(row)), owner = pane?.view, parent = pane?.parent, paneRoot = pane?.getRoot();
      const mode = owner instanceof MarkdownView ? owner.getEditingMode() : null;
      return () => current() && properties.app.vault.rootPath === root && file.path === path && (container?.isConnected ?? row.isConnected)
        && properties.app.workspace.sessions.get(path) === structuredSession && (!structuredSession || structuredSession.originRoot === root && !structuredSession.isReloading)
        && (!pane || properties.app.workspace.getLeafById(pane.id) === pane && pane.view === owner && pane.parent === parent && pane.getRoot() === paneRoot && Boolean(owner?.containerEl.contains(container ?? row)))
        && (!(owner instanceof MarkdownView) || owner.getEditingMode() === mode);
    };
    const save = async (owned = captureOwner()): Promise<boolean> => {
      if (pending || !writable || properties.app.vault.readOnly || !row.isConnected || !current()) { return false; }
      try {
        if (input.validity?.badInput) { throw new Error("Enter a valid value before saving this property."); }
        if (widget !== "checkbox" && input.value === initial && !(edited && input.value === "" && value === "")) { rejected = false; error.textContent = ""; return true; }
        const parsed = native ? parseNativePropertyValue(native, input.value, edited) : { changed: true, value: input.value === "" && widget !== "checkbox" ? null : parsePropertyValue(widget, input.value, input.checked) };
        if (!parsed.changed || sameValue(parsed.value, value)) { rejected = false; error.textContent = ""; return true; }
        const guard = (): void => {
          if (!row.isConnected || !owned()) { throw new Error("This property source or pane owner changed. Review its current value."); }
          const values = properties.values(file);
          if (!Object.hasOwn(values, name) || !sameValue(values[name], prior) || (properties.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name])) !== widget) { throw new Error("This property changed while you were editing. Review its current value."); }
        };
        guard(); const accepted = await commit(parsed.value, guard); rejected = !accepted; return accepted;
      }
      catch (issue) { rejected = true; error.textContent = issue instanceof Error ? issue.message : String(issue); return false; }
    };
    const finishEnter = async (): Promise<void> => {
      const document = input.ownerDocument, container = row.closest(".metadata-container"), owned = captureOwner(); let intervened = false;
      const gesture = (): void => { intervened = true; };
      for (const type of ["pointerdown", "keydown"]) { document.addEventListener(type, gesture, true); }
      try {
        const accepted = await save(owned);
        const replacement = [...container?.querySelectorAll<HTMLElement>("[data-property-key]") ?? []].find(element => element.dataset.propertyName === name) ?? (row.isConnected ? row : null);
        const active = document.activeElement, field = replacement?.querySelector("[data-metadata-input]");
        if (!intervened && owned() && (active === input || active === row || active === field || active === document.body)) {
          returning = true;
          if (accepted) { replacement?.focus(); } else if (input.isConnected) { input.focus({ preventScroll: true }); }
          returning = false;
        }
      } finally { for (const type of ["pointerdown", "keydown"]) { document.removeEventListener(type, gesture, true); } }
    };
    ordinaryDraft = () => rejected || composing || input.ownerDocument.activeElement === input && edited && (input.value !== initial || Boolean(input.validity?.badInput));
    input.addEventListener("compositionstart", () => { composing = true; });
    input.addEventListener("compositionend", () => { composing = false; });
    const empty = (): void => { input.classList.toggle("is-empty", !input.value); };
    empty(); input.addEventListener("input", event => { if (!composing && !(event as InputEvent).isComposing) { edited = true; } empty(); });
    input.addEventListener(widget === "checkbox" ? "change" : "blur", () => { if (!returning && !composing && !suggestions?.suppressBlurCommit) { if (widget === "checkbox") { input.indeterminate = false; input.dataset.indeterminate = "false"; } void save(); } });
    input.addEventListener("keydown", event => {
      if (pending || composing || composingKey(event) || event.defaultPrevented) { return; }
      if (event.key === "Enter") { event.preventDefault(); if (widget === "checkbox") { row.focus(); } else { void finishEnter(); } }
      if (event.key === "Escape") { event.preventDefault(); input.value = initial; input.checked = value === true; input.indeterminate = value == null; if (widget === "checkbox") { input.dataset.indeterminate = String(value == null); } edited = false; rejected = false; error.textContent = ""; empty(); returning = true; row.focus(); returning = false; }
    });
    valueEl.append(input);
    focusValue = mode => focusPropertyInput(input, mode);
    if (widget === "date") {
      const enabled = properties.app.core.isEnabled("daily-notes");
      linkProofs.push(() => properties.app.core.isEnabled("daily-notes") === enabled);
      if (enabled && properties.app.core.notes) {
        const action = document.createElement("div"); action.className = "clickable-icon"; action.dataset.propertyDailyNote = ""; action.setAttribute("role", "button"); action.tabIndex = 0; action.append(icon("lucide-link"));
        let targetPath: string | null = null;
        const update = (): void => {
          const path = !input.validity?.badInput && properties.app.core.isEnabled("daily-notes") ? properties.app.core.notes.dailyNotePath(input.value) : null;
          targetPath = path; action.hidden = !path; action.title = path ?? ""; action.setAttribute("aria-label", "Open daily note for " + input.value);
        };
        const open = (event: MouseEvent | KeyboardEvent): void => {
          if (event.defaultPrevented || !row.isConnected || !current() || !properties.app.core.isEnabled("daily-notes") || !targetPath || properties.app.core.notes.dailyNotePath(input.value) !== targetPath) { return; }
          event.preventDefault();
          const date = input.value, root = properties.app.vault.rootPath, path = file.path, expected = targetPath;
          const pane = properties.app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(row)), owner = pane?.view, parent = pane?.parent, paneRoot = pane?.getRoot();
          const owned = (): boolean => root === properties.app.vault.rootPath && path === file.path && row.isConnected && current() && input.value === date
            && properties.app.core.isEnabled("daily-notes") && properties.app.core.notes.dailyNotePath(date) === expected && Boolean(pane && owner && properties.app.workspace.getLeafById(pane.id) === pane && pane.view === owner && pane.parent === parent && pane.getRoot() === paneRoot && owner.containerEl.contains(row));
          void properties.app.core.notes.openDailyDate(date, Keymap.isModEvent(event), owned).catch(issue => { error.textContent = issue instanceof Error ? issue.message : String(issue); });
        };
        input.addEventListener("input", update); action.addEventListener("click", open); action.addEventListener("keydown", event => { if (!event.isComposing && ["Enter", " "].includes(event.key)) { open(event); } });
        update(); linkProofs.push(() => properties.app.core.notes.dailyNotePath(input.value) === targetPath); valueEl.append(action);
      }
    }
  } else {
    const inspectionAllowed = structuredPropertySourceSupported(sourceText(), name);
    linkProofs.push(() => structuredPropertySourceSupported(sourceText(), name) === inspectionAllowed);
    // Semantic equality does not include YAML mapping order. Rebuild a retired
    // inspector after reordering/Undo instead of leaving its old button order
    // and source spans attached to the current note. Active drafts retain their
    // original exact-source guard until the user applies or cancels them.
    const structuredShape = structuredModel ? JSON.stringify(structuredModel.entries) : null;
    linkProofs.push(() => { const currentModel = !editable(value) && !multilineList ? structuredPropertyModel(value, sourceText(), name) : null; return (currentModel ? JSON.stringify(currentModel.entries) : null) === structuredShape; });
    if (structuredModel) { linkProofs.push(sourceSessionCurrent); }
    const inspector = structuredModel ? createStructuredEditorInspector(row.ownerDocument, structuredModel.entries, name, Array.isArray(value), {
      writable: structuredWritable, unavailable: properties.app.vault.readOnly ? undefined : reviewInSource ? "Choose Review in Source to open this exact nested value beside its normal Source editor. No value changes until Apply." : "Open this note in a Markdown pane to edit nested values. These values remain read-only until then.",
      current: () => row.isConnected && current() && !pending && !properties.app.vault.readOnly, edit: openStructured,
      link: nestedLink,
      source: reviewInSource ? target => {
        if (structuredEditor?.active || multilineEditor?.active || listDraft) { error.textContent = "Finish or cancel this property's current draft before reviewing it in Source."; return; }
        reviewInSource(target);
      } : undefined, sourceWritable: !properties.app.vault.readOnly,
      registerReview: (target, button, open) => structuredReviews.set(JSON.stringify(target), { button, open }),
      operations: structuredOperations ? { ...structuredOperations, ...structuredTransfers, ...structuredCrossTransfers, ...structuredRestructure, open: (kind, path, button, preview) => openStructured({ kind, path }, button, preview) } : undefined
    }) : createStructuredPropertyInspector(row.ownerDocument, value, name, sourceText());
    if (inspector) { valueEl.append(inspector); } else { valueEl.textContent = displayValue(value); }
  }
  row.append(label, valueEl, error);
  return { entry: { key: name, value: prior }, containerEl: row, valueEl, source,
    closeMenu: () => { propertyMenu?.hide(); propertyMenu = null; },
    // The mutation shell may blur an accepted creator. A target acknowledgement
    // must not replace that row before its still-guarded source queue completes.
    linksCurrent: () => pending || [...suggestionInstances].some(instance => instance.accepting) || linkProofs.every(proof => proof()),
    sourceSessionCurrent: structuredModel ? sourceSessionCurrent : undefined,
    reviewStructured: (target, sourceCurrent) => {
      const control = structuredReviews.get(JSON.stringify(target));
      if (!control || !structuredWritable || pending || structuredEditor?.active || !row.isConnected || !current() || properties.app.vault.readOnly) { return false; }
      for (let node: HTMLElement | null = control.button.parentElement; node && row.contains(node); node = node.parentElement) { if (node.tagName.toLowerCase() === "details") { (node as HTMLDetailsElement).open = true; } }
      control.button.scrollIntoView({ block: "center", inline: "nearest" });
      openingSourceCurrent = sourceCurrent;
      try { control.open(); } finally { openingSourceCurrent = undefined; }
      return (structuredEditor as StructuredScalarEditor | null)?.active === true;
    },
    focusValue: mode => { focusValue?.(mode); },
    hasDraft: () => Boolean(ordinaryDraft() || pending || [...suggestionInstances].some(instance => instance.accepting) || multilineEditor?.active || structuredEditor?.active || listDraft || renaming || nameEdited && title.value !== name),
    cleanup: () => { propertyMenu?.hide(); propertyMenu = null; listDropCleanup?.(); listDropCleanup = null; listControls?.dispose(); listControls = null; multilineEditor?.dispose(); multilineEditor = null; cancelMultiline = null; structuredEditor?.dispose(); structuredEditor = null; cancelStructured = null; listDraft = false; for (const instance of suggestionInstances) { instance.dispose(); } suggestionInstances.clear(); } };
}

export class MetadataEditor {
  readonly contentEl = document.createElement("div");
  readonly rendered: RenderedProperty[] = [];
  readonly addPropertyButtonEl = document.createElement("button");
  readonly clipboard: PropertyRowClipboard;
  private file: TFile | null = null;
  private values: Record<string, unknown> | null = null;
  private sourceOpening: object | null = null;
  private sourceHandoffObservation: { phase: string; guards: Readonly<Record<string, boolean>> } | null = null;
  private readonly sourceStatus = document.createElement("p");
  private hasSourceMetadata = false;
  private metadataError = false;
  private documentVisibility: boolean | null = null;
  private readonly heading = document.createElement("div");
  private readonly collapseIcon = document.createElement("div");
  private readonly errorContainer = document.createElement("div");
  private readonly body = document.createElement("div");
  private readonly rowsEl = document.createElement("div");
  private collapsed = false;
  private collapseMotion: MetadataCollapseMotion | null = null;
  private collapseOwner: (() => boolean) | null = null;
  private displayOrder: readonly string[] | null = null;
  private menu: Menu | null = null;
  private disposed = false;
  private nameDraft: NewPropertyDraft | null = null;
  private readonly inputValues = new WeakMap<RenderedProperty, ReadonlyMap<PropertyInput, { readonly value: string; readonly checked: boolean }>>();

  /** Empty notes keep their reading space; explicit metadata and unfinished edits stay available. */
  get shouldShowInDocument(): boolean {
    return !this.options.inDocument || this.metadataError || this.hasSourceMetadata || this.rendered.length > 0 || this.nameDraft !== null
      || !this.sourceStatus.hidden || this.file !== null && this.contentEl.contains(this.contentEl.ownerDocument.activeElement);
  }

  get sourceHandoffState(): { readonly phase: string; readonly guards: Readonly<Record<string, boolean>> } | null {
    const state = this.sourceHandoffObservation;
    return state ? { phase: state.phase, guards: { ...state.guards } } : null;
  }

  constructor(private readonly properties: Properties, private readonly getFile: () => TFile | null, private readonly options: {
    inDocument?: boolean;
    onVisibilityChange?: () => void;
    isCurrent?: (ownedCreationMutation?: boolean) => boolean;
    entries?: (values: Record<string, unknown>) => [string, unknown][];
    handoffEpoch?: () => unknown;
    collapseState?: MetadataCollapseState;
    focusBefore?: () => void;
    focusAfter?: () => void;
  } = {}) {
    this.contentEl.className = "metadata-container";
    this.contentEl.tabIndex = -1;
    this.heading.className = "metadata-properties-heading"; this.heading.tabIndex = 0;
    this.collapseIcon.className = "collapse-indicator collapse-icon"; this.collapseIcon.append(icon("right-triangle"));
    const title = document.createElement("div"); title.className = "metadata-properties-title"; title.textContent = "Properties";
    this.heading.append(this.collapseIcon, title);
    this.errorContainer.className = "metadata-error-container";
    this.body.className = "metadata-content";
    this.rowsEl.className = "metadata-properties";
    this.sourceStatus.className = "metadata-property-handoff-status"; this.sourceStatus.dataset.propertyStructuredHandoffStatus = ""; this.sourceStatus.setAttribute("role", "status"); this.sourceStatus.hidden = true;
    this.errorContainer.append(this.sourceStatus);
    this.addPropertyButtonEl.type = "button";
    const addIcon = document.createElement("span"), addLabel = document.createElement("span");
    addIcon.className = "text-button-icon"; addIcon.append(icon("lucide-plus"));
    addLabel.className = "text-button-label"; addLabel.textContent = "Add property";
    this.addPropertyButtonEl.append(addIcon, addLabel);
    this.addPropertyButtonEl.className = "metadata-add-button text-icon-button";
    this.addPropertyButtonEl.dataset.metadataPropertyAction = "add";
    this.body.append(this.rowsEl, this.addPropertyButtonEl);
    this.contentEl.append(this.errorContainer, this.heading, this.body);
    this.clipboard = new PropertyRowClipboard({
      app: properties.app, container: this.contentEl, rows: () => this.rendered, getFile: () => this.getFile(), order: () => this.displayOrder,
      current: file => this.file === file && this.current(file) && !this.nameDraft?.pending,
      captureOwner: () => this.captureOwner(), add: () => this.addProperty(), focusBefore: () => this.heading.focus(),
      focusEnd: () => { if (this.addPropertyButtonEl.checkVisibility()) { this.addPropertyButtonEl.focus(); } else { this.options.focusAfter?.(); } },
      focusAfter: () => this.options.focusAfter?.(), undo: () => this.history(false), redo: () => this.history(true), refresh: keys => this.render(true, keys),
      error: issue => { this.sourceStatus.textContent = issue instanceof Error ? issue.message : String(issue); this.sourceStatus.hidden = false; this.render(); },
    });
    this.heading.addEventListener("mousedown", event => { if (event.button === 0) { event.preventDefault(); } });
    this.heading.addEventListener("click", () => this.setCollapsed(!this.collapsed));
    this.heading.addEventListener("contextmenu", event => this.showMenu(event));
    this.heading.addEventListener("keydown", event => {
      if (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey) { this.showMenu(event); return; }
      if (["ArrowLeft", "ArrowRight", " ", "Enter", "ArrowUp", "ArrowDown", "j"].includes(event.key)) {
        event.preventDefault();
        if (event.key === "ArrowLeft") { this.setCollapsed(true); }
        else if (event.key === "ArrowRight") { this.setCollapsed(false); }
        else if (event.key === " " || event.key === "Enter") { this.setCollapsed(!this.collapsed); }
        else if (event.key === "ArrowUp") { this.options.focusBefore?.(); }
        else if (this.collapsed) { this.options.focusAfter?.(); }
        else { (this.rendered[0]?.containerEl ?? this.addPropertyButtonEl).focus(); }
      }
    });
    this.contentEl.addEventListener("contextmenu", event => { if (event.target === this.contentEl || event.target === this.body || event.target === this.rowsEl) { this.showMenu(event); } });
    this.contentEl.addEventListener("focusout", () => queueMicrotask(() => { if (this.contentEl.isConnected) { this.render(); } }));
    this.addPropertyButtonEl.addEventListener("click", () => {
      if (!this.contentEl.isConnected || !(this.options.isCurrent?.() ?? true)) { return; }
      properties.app.core.run(() => {
      const file = this.getFile();
      if (!file) { throw new Error("Open a Markdown note before adding a property."); }
      if (!this.contentEl.isConnected || !this.current(file)) { return; }
      this.addProperty();
      }).catch(reportError);
    });
    this.addPropertyButtonEl.addEventListener("keydown", event => {
      if (event.isComposing || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) { return; }
      if (event.key === "ArrowUp" || event.key === "k" || event.key === "Tab" && event.shiftKey) {
        event.preventDefault(); (this.nameDraft?.containerEl ?? this.rendered.at(-1)?.containerEl ?? this.heading).focus();
      } else if (event.key === "ArrowDown" || event.key === "j" || event.key === "Tab") {
        event.preventDefault(); this.options.focusAfter?.();
      }
    });
  }

  /** Start one unsaved key row in this exact visible note or File properties owner. */
  addProperty(): boolean {
    const app = this.properties.app, file = this.getFile();
    if (!file || app.vault.readOnly || app.workspace.isChangingFiles || app.workspace.isChangingLayout || !this.current(file)) { return false; }
    const initialRoot = app.vault.rootPath, initialPath = file.path;
    const pane = app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(this.contentEl)), owner = pane?.view;
    if (!pane || !owner || !this.properties.canAddProperty(file, pane, owner) || !owner.containerEl.checkVisibility()
      || (owner as View & { file?: TFile | null }).file !== file
      || this.options.inDocument && (owner as MarkdownView).getEditingMode() === "source") { return false; }
    this.render();
    if (this.metadataError || !this.current(file) || initialRoot !== app.vault.rootPath || initialPath !== file.path || !this.properties.canAddProperty(file, pane, owner)
      || !owner.containerEl.checkVisibility() || this.options.inDocument && (owner as MarkdownView).getEditingMode() === "source") { return false; }
    if (this.nameDraft) {
      if (this.nameDraft.pending) { this.nameDraft.repeat = true; }
      else { this.nameDraft.input.focus(); this.nameDraft.suggestions.show(); }
      return true;
    }
    const document = this.contentEl.ownerDocument, root = app.vault.rootPath, path = file.path;
    const parent = pane.parent, workspaceRoot = pane.getRoot(), epoch = this.options.handoffEpoch?.();
    const session = app.workspace.sessions.get(path), source = session?.text ?? app.metadataCache.getDocument(path)?.text;
    if (source === undefined) { return false; }
    const sourceEditor = (owner as MarkdownView).editor, cm = sourceEditor?.cm, doc = cm?.state.doc;
    const row = document.createElement("div"), key = document.createElement("div"), glyph = document.createElement("span"), input = document.createElement("input");
    row.className = "metadata-property"; row.tabIndex = 0; row.dataset.propertyKey = ""; row.dataset.propertyNameDraft = "";
    key.className = "metadata-property-key"; glyph.className = "metadata-property-icon"; glyph.setAttribute("aria-disabled", "true");
    glyph.append(icon("lucide-text")); glyph.addEventListener("mousedown", event => event.preventDefault());
    input.type = "text"; input.className = "metadata-property-key-input"; input.dataset.propertyNameDraftInput = "";
    input.setAttribute("aria-label", "Property name"); input.setAttribute("autocapitalize", "none"); input.setAttribute("enterkeyhint", "next"); input.maxLength = 256;
    const valueEl = document.createElement("div"), value = document.createElement("input"), error = document.createElement("div");
    valueEl.className = "metadata-property-value"; valueEl.dataset.propertyType = "text";
    value.className = "metadata-input"; value.placeholder = "Empty"; value.disabled = true; value.setAttribute("aria-label", "Property value"); valueEl.append(value);
    error.className = "metadata-property-error"; error.setAttribute("role", "alert"); key.append(glyph, input); row.append(key, valueEl, error);
    const abort = new (document.defaultView?.AbortController ?? AbortController)();
    let draft: NewPropertyDraft, composing = false;
    const owned = (): boolean => this.nameDraft === draft && this.file === file && this.contentEl.ownerDocument === document && this.contentEl.contains(row) && row.checkVisibility()
      && root === app.vault.rootPath && path === file.path && this.current(file) && !app.vault.readOnly && !app.workspace.isChangingFiles && !app.workspace.isChangingLayout
      && this.options.handoffEpoch?.() === epoch && app.workspace.getLeafById(pane.id) === pane && pane.view === owner && pane.parent === parent && pane.getRoot() === workspaceRoot
      && owner.containerEl.contains(this.contentEl) && owner.containerEl.checkVisibility() && (owner as View & { file?: TFile | null }).file === file
      && (!this.options.inDocument || (owner as MarkdownView).getEditingMode() !== "source");
    const sourceCurrent = (): boolean => owned() && app.workspace.sessions.get(path) === session && !session?.isReloading
      && (!sourceEditor || (owner as MarkdownView).editor === sourceEditor && sourceEditor.cm === cm && cm?.state.doc === doc);
    const commit = async (focusValue: boolean, blur = false): Promise<void> => {
      if (draft.pending || composing || !owned()) { return; }
      const name = input.value.trim();
      if (!name) {
        if (blur) { this.removeNameDraft(); this.render(true); }
        else { error.textContent = "Property name cannot be empty."; }
        return;
      }
      if (!sourceCurrent() || (app.workspace.sessions.get(path)?.text ?? app.metadataCache.getDocument(path)?.text) !== source) {
        error.textContent = "The note or property draft owner changed. Cancel this draft and review the current note.";
        return;
      }
      try {
        propertyName(name);
        if (Object.keys(this.properties.values(file)).some(existing => existing.toLowerCase() === name.toLowerCase())) { throw new Error("A property with that name already exists."); }
      } catch (issue) {
        error.textContent = issue instanceof Error ? issue.message : String(issue);
        if (blur) { input.value = ""; glyph.setAttribute("aria-disabled", "true"); }
        return;
      }
      input.value = name; input.readOnly = true; draft.pending = true; draft.pendingName = name; draft.suggestions.close(); error.textContent = "";
      try {
        await this.properties.createProperty(file, name, content => {
          if (!sourceCurrent() || input.value !== name || content !== source) { throw new Error("The note or property draft owner changed. Cancel this draft and review the current note."); }
        }, this.displayOrder);
        if (!owned()) { return; }
        const repeat = draft.repeat, focus = focusValue && app.workspace.activeLeaf === pane && (document.activeElement === input || document.activeElement === document.body);
        this.removeNameDraft(); this.render(true, name);
        if (repeat) { this.addProperty(); }
        else if (focus) {
          const property = this.rendered.find(property => property.entry.key === name);
          const target = property?.valueEl.querySelector<PropertyInput>("[data-metadata-input]");
          if (propertyInput(target ?? null)) { focusPropertyInput(target!); } else { property?.focusValue?.(); }
        }
      } catch (issue) {
        if (this.nameDraft === draft && row.isConnected) { error.textContent = issue instanceof Error ? issue.message : String(issue); }
      } finally {
        if (this.nameDraft === draft) { draft.pending = false; draft.pendingName = null; draft.repeat = false; input.readOnly = false; this.render(true); }
      }
    };
    const suggestions = new PropertyNameSuggestions(input, {
      current: () => owned() && !draft.pending,
      choices: query => propertyNameChoices(app, Object.keys(this.properties.values(file)), query),
      accept: () => { void commit(true); }, error: message => { error.textContent = message; },
    });
    draft = { file, containerEl: row, input, suggestions, pending: false, pendingName: null, repeat: false, dispose: () => { abort.abort(); suggestions.dispose(); row.remove(); } };
    input.addEventListener("compositionstart", () => { composing = true; }, { signal: abort.signal });
    input.addEventListener("compositionend", () => { composing = false; }, { signal: abort.signal });
    input.addEventListener("input", () => { if (!draft.pending) { error.textContent = ""; glyph.setAttribute("aria-disabled", String(!input.value.trim())); } }, { signal: abort.signal });
    input.addEventListener("blur", () => { if (!composing && document.activeElement !== input) { void commit(false, true); } }, { signal: abort.signal });
    input.addEventListener("keydown", event => {
      if (composing || composingKey(event) || event.defaultPrevented) { return; }
      if (event.key === "Escape") { event.preventDefault(); this.removeNameDraft(); this.render(true); this.options.focusAfter?.(); }
      else if (event.key === "Enter" || event.key === "Tab") { event.preventDefault(); void commit(true); }
    }, { signal: abort.signal });
    this.nameDraft = draft; if (this.collapsed) { this.setCollapsed(false); } this.render(true); input.focus();
    return true;
  }

  private removeNameDraft(): void {
    const draft = this.nameDraft; this.nameDraft = null; draft?.dispose();
  }

  ownsFile(file: TFile): boolean { return this.getFile() === file && this.current(file); }

  private captureOwner(): () => boolean {
    const app = this.properties.app, file = this.getFile(), document = this.contentEl.ownerDocument;
    const pane = app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(this.contentEl)), owner = pane?.view;
    const parent = pane?.parent, root = pane?.getRoot(), epoch = this.options.handoffEpoch?.();
    const mode = owner instanceof MarkdownView ? owner.getEditingMode() : null;
    return () => Boolean(file && pane && owner && this.file === file && this.current(file) && this.contentEl.ownerDocument === document
      && this.options.handoffEpoch?.() === epoch && app.workspace.getLeafById(pane.id) === pane && pane.view === owner && pane.parent === parent && pane.getRoot() === root
      && owner.containerEl.contains(this.contentEl) && owner.containerEl.checkVisibility() && (!(owner instanceof MarkdownView) || owner.getEditingMode() === mode));
  }

  private history(redo: boolean): void {
    const app = this.properties.app, file = this.getFile();
    if (!file || app.vault.readOnly || !this.current(file)) { return; }
    const session = app.workspace.sessions.get(file.path);
    const view = session && [...session.leaves].find(view => app.workspace.getLeafById(view.leaf.id) === view.leaf && view.leaf.view === view && view.file === file);
    if (view) { if (redo) { view.editor.redo(); } else { view.editor.undo(); } this.render(true); }
  }

  private ownedCollapseMotion(): MetadataCollapseMotion {
    if (this.collapseMotion && !this.collapseMotion.isDisposed && this.collapseOwner?.()) { return this.collapseMotion; }
    this.collapseMotion?.dispose();
    const app = this.properties.app, vault = app.vault, workspace = app.workspace, file = this.file, path = file?.path;
    const root = vault.rootPath, adapter = vault.adapter, document = this.contentEl.ownerDocument, parent = this.contentEl.parentElement;
    const pane = workspace.leaves?.().find(leaf => leaf.view?.containerEl?.contains(this.contentEl)), view = pane?.view;
    const paneParent = pane?.parent, paneRoot = pane?.getRoot(), epoch = this.options.handoffEpoch?.();
    const mode = view instanceof MarkdownView ? view.getMode() : null, editing = view instanceof MarkdownView ? view.getEditingMode() : null;
    // A display animation owns this concrete view lifetime. Temporary source/core
    // mutation locks may redraw the same view and must not retire its motion.
    const current = this.collapseOwner = (): boolean => {
      try {
        return !this.disposed && !app.changingVault && app.vault === vault && app.workspace === workspace && vault.rootPath === root && vault.adapter === adapter
          && this.file === file && this.getFile() === file && (!file || file.path === path && vault.getFileByPath(path!) === file)
          && this.contentEl.ownerDocument === document && this.contentEl.parentElement === parent && this.options.handoffEpoch?.() === epoch
          && workspace.leaves?.().find(leaf => leaf.view?.containerEl?.contains(this.contentEl)) === pane
          && (!pane || workspace.getLeafById(pane.id) === pane && pane.view === view && pane.parent === paneParent && pane.getRoot() === paneRoot)
          && (!(view instanceof MarkdownView) || view.getMode() === mode && view.getEditingMode() === editing);
      } catch { return false; }
    };
    const motion = this.collapseMotion = new MetadataCollapseMotion({ container: this.contentEl, heading: this.heading, icon: this.collapseIcon, body: this.body }, current);
    motion.synchronize(this.collapsed);
    return motion;
  }

  private applyCollapse(): void {
    this.ownedCollapseMotion().synchronize(this.collapsed);
    this.heading.setAttribute("aria-label", "Properties");
  }

  private setCollapsed(collapsed: boolean): void {
    if (!this.file || !this.contentEl.isConnected || !this.current(this.file) || collapsed === this.collapsed
      || this.heading.parentElement !== this.contentEl || this.body.parentElement !== this.contentEl) { return; }
    if (collapsed) { this.nameDraft?.suggestions.close(); }
    const motion = this.ownedCollapseMotion();
    if (!motion.animate(collapsed)) { return; }
    this.collapsed = collapsed; this.options.collapseState?.save(this.file.path, collapsed);
  }

  private showMenu(event: MouseEvent | KeyboardEvent): void {
    const file = this.file;
    if (!file || !this.contentEl.isConnected || !this.current(file)) { return; }
    event.preventDefault(); event.stopPropagation();
    this.menu?.hide();
    const values = structuredClone(this.properties.values(file)), source = this.properties.app.workspace.sessions.get(file.path)?.text
      ?? this.properties.app.metadataCache.getDocument(file.path)?.text;
    const document = this.contentEl.ownerDocument;
    const owned = (): boolean => this.file === file && this.contentEl.ownerDocument === document && this.contentEl.isConnected && this.current(file);
    const menu = this.menu = new Menu();
    menu.addItem(item => item.setTitle("Add property").setIcon("lucide-plus").setDisabled(this.properties.app.vault.readOnly)
      .onClick(() => { if (owned()) { this.addPropertyButtonEl.click(); } }));
    menu.addItem(item => {
      const submenu = item.setTitle("Sort").setIcon("lucide-sort-asc").setSubmenu();
      for (const [title, reverse] of [["Name (A to Z)", false], ["Name (Z to A)", true]] as const) {
        submenu.addItem(choice => choice.setTitle(title).onClick(() => {
          if (!owned()) { return; }
          this.displayOrder = sortedPropertyNames(Object.keys(this.properties.values(file)), reverse); this.render(true);
        }));
      }
    });
    menu.addSeparator();
    menu.addItem(item => item.setTitle("Clear properties").setIcon("lucide-trash-2").setWarning(true)
      .setDisabled(this.properties.app.vault.readOnly || Object.keys(values).length === 0).onClick(() => this.properties.app.core.run(async () => {
        await this.properties.clearProperties(file, values, () => { if (!owned()) { throw new Error("This Properties menu belongs to an inactive note or pane."); } }, source);
        if (owned()) { this.render(true); this.options.focusAfter?.(); }
      }).catch(reportError)));
    this.properties.app.workspace.trigger("markdown-properties-menu", menu, file);
    const rect = this.heading.getBoundingClientRect();
    const pointer = event instanceof this.contentEl.ownerDocument.defaultView!.MouseEvent ? event : null;
    menu.showAtPosition({ x: pointer?.clientX || rect.left, y: pointer?.clientY || rect.bottom }, this.contentEl.ownerDocument);
  }

  private current(file: TFile, ownedCreationMutation = false): boolean {
    return !this.disposed && this.contentEl.isConnected && this.getFile() === file && this.properties.app.vault.getFileByPath(file.path) === file
      && !this.properties.app.changingVault && !this.properties.app.core.busy && !this.properties.busy
      && this.properties.app.core.isEnabled("properties") && (this.options.isCurrent?.(ownedCreationMutation) ?? true);
  }

  closeMenus(): void {
    this.menu?.hide(); this.menu = null;
    this.nameDraft?.suggestions.close();
    for (const row of this.rendered) { row.closeMenu?.(); }
  }

  private hasRowDraft(property: RenderedProperty): boolean {
    const input = property.containerEl.ownerDocument.activeElement;
    const initial = propertyInput(input) ? this.inputValues.get(property)?.get(input) : undefined;
    return Boolean(property.hasDraft?.() || initial && propertyInput(input) && property.containerEl.contains(input)
      && (textControl(input) && input.type === "checkbox" && "checked" in input ? input.checked !== initial.checked : propertyInputValue(input) !== initial.value));
  }

  clear(): void {
    this.collapseMotion?.dispose(); this.collapseMotion = null; this.collapseOwner = null;
    this.disposed = true; this.contentEl.inert = true; this.closeMenus();
    this.removeNameDraft();
    this.clipboard.dispose();
    for (const row of this.rendered) { row.cleanup?.(); }
    this.rendered.length = 0; this.rowsEl.replaceChildren(); this.file = null; this.values = null; this.displayOrder = null;
  }

  private async reviewInSource(file: TFile, name: string, value: unknown, target: StructuredPropertyReviewTarget): Promise<void> {
    const app = this.properties.app;
    if (this.sourceOpening || app.vault.readOnly || !this.current(file) || !this.contentEl.isConnected || !this.contentEl.checkVisibility()) { return; }
    const pane = app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(this.contentEl)), owner = pane?.view;
    if (!pane || owner?.getViewType() !== "file-properties" || this.rendered.find(row => row.entry.key === name)?.hasDraft?.()) { return; }
    const authority = structuredPropertyHandoff(app, file, name, value, target);
    if (!authority) { this.sourceStatus.textContent = "The note or nested source changed. Refresh Properties and choose Review in Source again."; this.sourceStatus.hidden = false; this.render(true); return; }
    const state = JSON.stringify(owner.getState()), parent = pane.parent, root = pane.getRoot(), pinned = pane.pinned, epoch = this.options.handoffEpoch?.(), ticket = {};
    this.sourceOpening = ticket;
    const reviewOwned = (): boolean => this.getFile() === file && this.current(file) && this.options.handoffEpoch?.() === epoch
      && app.workspace.getLeafById(pane.id) === pane && pane.view === owner && pane.parent === parent && pane.getRoot() === root && pane.pinned === pinned
      && JSON.stringify(owner.getState()) === state && this.contentEl.isConnected && this.contentEl.checkVisibility();
    const owned = (): boolean => this.sourceOpening === ticket && reviewOwned();
    this.sourceStatus.textContent = "Opening the exact nested review in visible Source…"; this.sourceStatus.hidden = false; this.render(true);
    const lock = (): void => { for (const button of this.contentEl.querySelectorAll<HTMLButtonElement>("[data-property-structured-source]")) { button.disabled = Boolean(this.sourceOpening) || app.vault.readOnly || button.dataset.propertyStructuredSourceAvailable === "false"; } };
    lock();
    try {
      this.sourceHandoffObservation = null;
      const view = await openStructuredPropertyInSource(authority, pane, owned, (phase, guards) => { this.sourceHandoffObservation = { phase, guards }; });
      if (!owned() || view.editor.getValue() !== authority.text || app.workspace.sessions.get(file.path) !== view.session) { throw new Error("The visible Source owner changed before its nested review opened. No property was changed."); }
      const editor = view.editor, cm = editor.cm, doc = cm.state.doc, session = view.session, leaf = view.leaf, sourceParent = leaf.parent;
      const sourceCurrent = (): boolean => reviewOwned() && app.workspace.getLeafById(leaf.id) === leaf && leaf.view === view && leaf.parent === sourceParent && view.file === file
        && view.editor === editor && editor.cm === cm && cm.state.doc === doc && view.session === session && app.workspace.sessions.get(file.path) === session
        && view.getEditingMode() === "source" && view.sourceEl.checkVisibility() && cm.dom.isConnected && cm.contentDOM.isContentEditable && !cm.composing && !cm.state.readOnly;
      this.render(true);
      const row = this.rendered.find(row => row.entry.key === name);
      if (!row || !sameValue(row.entry.value, authority.value) || !row.reviewStructured?.(authority.target, sourceCurrent)) { throw new Error("The Source tab is open. Review the current nested value again; no property was changed."); }
      app.workspace.setActiveLeaf(pane, { focus: false });
      if (!sourceCurrent() || !owned()) { throw new Error("The Source tab or Properties pane changed before review. Cancel this draft and review the current source; no property was changed."); }
      this.sourceStatus.textContent = "Source is open. Review the type, value or entry below, then Apply or Cancel. Opening Source did not save or change the note.";
    } catch (issue) { this.sourceStatus.textContent = issue instanceof Error ? issue.message : String(issue); }
    finally { this.sourceOpening = null; lock(); }
  }

  render(force = false, committed?: string | readonly string[]): void {
    if (this.disposed) { return; }
    this.contentEl.inert = this.properties.busy || this.properties.app.core.busy || !(this.options.isCurrent?.() ?? true);
    this.addPropertyButtonEl.disabled = this.properties.app.vault.readOnly || !this.properties.app.core.isEnabled("properties");
    if (this.nameDraft) {
      this.nameDraft.input.readOnly = this.nameDraft.pending || this.addPropertyButtonEl.disabled || !this.current(this.nameDraft.file);
      if (this.nameDraft.input.readOnly) { this.nameDraft.suggestions.close(); }
    }
    try {
      const accepted = new Set(typeof committed === "string" ? [committed] : committed ?? []);
      const file = this.getFile();
      if (this.nameDraft && this.nameDraft.file !== file) { this.removeNameDraft(); }
      const values = file ? this.properties.values(file) : {};
      // Inspect the same live text used by values(), including explicitly empty
      // or comment-only frontmatter. No metadata is inserted just to reveal UI.
      const source = this.options.inDocument && file ? this.properties.app.workspace.sessions.get(file.path)?.text
        ?? this.properties.app.metadataCache.getDocument(file.path)?.text : undefined;
      this.hasSourceMetadata = source !== undefined && /^\uFEFF?---[ \t]*\r?\n/.test(source);
      this.metadataError = false;
      const numerics = file ? this.properties.numerics(file, values) : new Map<string, string>();
      const current = (property: RenderedProperty): boolean => Object.hasOwn(values, property.entry.key)
        && sameValue(property.entry.value, values[property.entry.key])
        && property.sourceSessionCurrent?.() !== false
        && property.source === numerics.get(property.entry.key)
        && property.valueEl.dataset.propertyType === (this.properties.app.metadataTypeManager.getAssignedWidget(property.entry.key) ?? inferPropertyType(values[property.entry.key]))
        && property.containerEl.dataset.readOnly === String(this.properties.app.vault.readOnly)
        && property.linksCurrent?.() !== false;
      if (!force && this.file === file && this.values && sameValue(this.values, values) && this.rendered.every(current)) { return; }
      const focused = this.file === file && this.contentEl.contains(this.contentEl.ownerDocument.activeElement) ? this.contentEl.ownerDocument.activeElement : null;
      const focusedRow = focused?.closest<HTMLElement>("[data-property-key]");
      const focusedKey = focusedRow?.dataset.propertyName ?? focusedRow?.dataset.propertyKey;
      const focusedLabel = focused?.getAttribute("aria-label");
      const selection = propertyInput(focused) && !accepted.has(focusedKey ?? "") ? propertyInputSelection(focused) : null;
      const previous = this.file === file ? this.rendered : [];
      if (this.file !== file) { this.menu?.hide(); this.menu = null; this.displayOrder = null; this.collapsed = file ? this.options.collapseState?.load(file.path) ?? false : false; }
      this.file = file;
      this.values = structuredClone(values);
      const entries = (this.options.entries?.(values) ?? Object.entries(values)).filter(([name]) => name !== this.nameDraft?.pendingName);
      if (this.displayOrder) {
        const order = this.displayOrder;
        entries.sort(([left], [right]) => { const a = order.indexOf(left), b = order.indexOf(right); return (a < 0 ? order.length : a) - (b < 0 ? order.length : b); });
      }
      const rows = file ? entries.map(([name, value]) => {
        const existing = previous.find(property => property.entry.key === name);
        // A real draft keeps its original row and comparison value together.
        // Focus alone must not retain clean values after a shared Undo or an
        // external source change, or the next row action would use stale data.
        // An accepted draft is consumed even if Undo has already returned the
        // source to its prior value while an asynchronous save/index finishes.
        // Reusing that row would leave its accepted query to save again on blur.
        // An active draft keeps its old baseline and ownership guard until Cancel.
        return existing && !accepted.has(name) && (this.hasRowDraft(existing) || current(existing)) ? existing
          : inlinePropertyRow(this.properties, file, name, value, key => this.render(true, key), ownedCreationMutation => this.current(file, ownedCreationMutation), numerics.get(name),
            this.options.handoffEpoch ? target => { void this.reviewInSource(file, name, value, target); } : undefined, () => this.displayOrder, {
              select: (event, container) => { const row = this.rendered.find(row => row.containerEl === container); return !row || this.clipboard.handleItemSelection(event, row); },
              selectedCount: () => this.clipboard.selectedCount, nativeAvailable: () => this.clipboard.nativeAvailable(), nativeAction: operation => this.clipboard.nativeAction(operation),
            });
      }) : [];
      for (const property of previous) {
        if (!accepted.has(property.entry.key) && this.hasRowDraft(property) && !Object.hasOwn(values, property.entry.key)) { rows.push(property); }
      }
      for (const property of rows) {
        if (!this.inputValues.has(property)) {
          // Capture exact displayed values once. Dirty controls keep this same
          // immutable baseline; rebuilding a clean row gets a fresh baseline.
          this.inputValues.set(property, new Map([...property.containerEl.querySelectorAll<PropertyInput>("input,textarea,[data-property-text]")]
            .map(input => [input, { value: propertyInputValue(input), checked: "checked" in input && input.checked }])));
        }
      }
      // Remove obsolete rows before ordering their replacements. Leaving them
      // interleaved would move unchanged later rows around them, blurring a
      // focused field and revoking a valid queued choice in another property.
      for (const property of this.rendered) { if (!rows.includes(property)) { property.cleanup?.(); property.containerEl.remove(); } }
      this.rendered.splice(0, this.rendered.length, ...rows);
      const children = [...this.rendered.map(property => property.containerEl), ...(this.nameDraft ? [this.nameDraft.containerEl] : [])];
      for (const [index, child] of children.entries()) {
        const present = this.rowsEl.children.item(index);
        if (present !== child) { this.rowsEl.insertBefore(child, present); }
      }
      while (this.rowsEl.children.length > children.length) { this.rowsEl.lastElementChild?.remove(); }
      if (this.heading.parentElement !== this.contentEl) { this.contentEl.replaceChildren(this.errorContainer, this.heading, this.body); }
      this.contentEl.dataset.propertyCount = String(this.rendered.length + (this.nameDraft ? 1 : 0));
      this.clipboard.sync();
      this.addPropertyButtonEl.hidden = !file;
      this.applyCollapse();
      const active = this.contentEl.ownerDocument.activeElement;
      if (file && focused && !focused.isConnected && focusedKey && this.current(file)
        && (active === focused || active === this.contentEl.ownerDocument.body)) {
        const property = this.rendered.find(property => property.entry.key === focusedKey), row = property?.containerEl;
        if (propertyTextInput(focused) && !row?.querySelector("[data-property-text]")) { property?.focusValue?.("start"); }
        const input = propertyInput(focused) ? row?.querySelector<PropertyInput>(focusedLabel ? `[aria-label="${CSS.escape(focusedLabel)}"]` : "input,textarea,[data-property-text]")
          ?? row?.querySelector<PropertyInput>("[data-metadata-input]") : null;
        const target = input ?? row;
        if (target) {
          target.focus();
          if (input && selection) { setPropertyInputSelection(input, selection.from, selection.to, selection.anchor !== undefined && selection.head !== undefined && selection.anchor > selection.head); }
        } else if (!accepted.has(focusedKey)) { this.options.focusAfter?.(); }
      }
    } catch (error) {
      this.collapseMotion?.dispose(); this.collapseMotion = null; this.collapseOwner = null;
      this.metadataError = true;
      this.removeNameDraft();
      this.clipboard.clear();
      this.values = null;
      for (const property of this.rendered) { property.cleanup?.(); }
      this.rendered.length = 0;
      const status = document.createElement("p");
      status.className = "plugin-error";
      status.setAttribute("role", "alert");
      status.textContent = error instanceof Error ? error.message : String(error);
      this.contentEl.replaceChildren(status);
    } finally {
      const visible = this.shouldShowInDocument;
      if (visible !== this.documentVisibility) {
        this.documentVisibility = visible;
        this.options.onVisibilityChange?.();
      }
    }
  }
}

export class Properties extends Events {
  readonly id = "properties";
  private modal: Modal | null = null;
  busy = false;
  constructor(readonly app: App) { super(); }

  private propertyMutation(file: TFile, root: string | null, path: string, guard?: () => void): void {
    this.app.vault.assertWritable("edit properties");
    if (!root || root !== this.app.vault.rootPath || file.path !== path || this.app.vault.getFileByPath(path) !== file
      || this.app.changingVault || this.app.core.busy || this.busy || !this.app.core.isEnabled(this.id)) {
      throw new Error("This property belongs to an inactive note or vault.");
    }
    guard?.();
  }

  async createProperty(file: TFile, name: string, guard: (content: string) => void, order?: readonly string[] | null): Promise<void> {
    const key = propertyName(name.trim()), root = this.app.vault.rootPath, path = file.path;
    const writable = (): void => this.propertyMutation(file, root, path);
    writable();
    await this.app.fileManager.processFrontMatter(file, values => {
      writable();
      if (Object.keys(values).some(existing => existing.toLowerCase() === key.toLowerCase())) { throw new Error("A property with that name already exists."); }
      Object.defineProperty(values, key, { value: null, enumerable: true, configurable: true, writable: true });
    }, undefined, content => { writable(); guard(content); }, (updated, original) => {
      // The first header belongs after the original BOM, while every body byte
      // remains in place. Existing YAML is still edited by the shared serializer.
      const result = original.startsWith("\uFEFF") && !/^\uFEFF---[ \t]*\r?\n/.test(original) && updated.endsWith(original)
        ? "\uFEFF" + updated.slice(0, -original.length) + original.slice(1) : updated;
      return order ? reorderFrontmatterProperties(result, order) : result;
    });
  }

  async renameProperty(file: TFile, name: string, next: string, prior: unknown, widget: string, guard?: () => void, order?: readonly string[] | null): Promise<void> {
    const key = propertyName(next.trim()), root = this.app.vault.rootPath, path = file.path;
    const writable = (): void => this.propertyMutation(file, root, path, guard);
    writable();
    if (key === name) { return; }
    await this.app.fileManager.processFrontMatter(file, values => {
      writable();
      if (!Object.hasOwn(values, name) || !sameValue(values[name], prior)
        || widget !== (this.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name]))) { throw new Error("This property changed. Review its current name, type and value."); }
      if (Object.keys(values).some(existing => existing !== name && existing.toLowerCase() === key.toLowerCase())) { throw new Error("A property with that name already exists."); }
      const value = values[name]; delete values[name]; Object.defineProperty(values, key, { value, enumerable: true, configurable: true, writable: true });
    }, undefined, writable, (_updated, original) => {
      const renamed = renameFrontmatterProperty(original, name, key);
      return order ? reorderFrontmatterProperties(renamed, order.map(entry => entry === name ? key : entry)) : renamed;
    });
  }

  async removeProperty(file: TFile, name: string, prior: unknown, widget: string, guard?: () => void, order?: readonly string[] | null): Promise<void> {
    const root = this.app.vault.rootPath, path = file.path, writable = (): void => this.propertyMutation(file, root, path, guard);
    writable();
    await this.app.fileManager.processFrontMatter(file, values => {
      writable();
      if (!Object.hasOwn(values, name) || !sameValue(values[name], prior)
        || widget !== (this.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name]))) { throw new Error("This property changed. Review it before removing it."); }
      delete values[name];
    }, undefined, writable, updated => Object.keys(parseMarkdown(updated).frontmatter ?? {}).length === 0 ? clearFrontmatterProperties(updated)
      : order ? reorderFrontmatterProperties(updated, order) : updated);
  }

  async clearProperties(file: TFile, prior: Record<string, unknown>, guard?: () => void, expectedSource?: string): Promise<void> {
    const root = this.app.vault.rootPath, path = file.path, snapshot = structuredClone(prior);
    const source = expectedSource ?? this.app.workspace.sessions.get(path)?.text ?? this.app.metadataCache.getDocument(path)?.text;
    const writable = (): void => this.propertyMutation(file, root, path, guard);
    writable();
    await this.app.fileManager.processFrontMatter(file, values => {
      writable();
      if (!sameValue(values, snapshot)) { throw new Error("Properties changed while this menu was open. Review the current note before clearing it."); }
      for (const key of Object.keys(values)) { delete values[key]; }
    }, undefined, content => {
      writable();
      if (source !== undefined && content !== source) { throw new Error("Properties changed while this menu was open. Review the current note before clearing it."); }
    }, updated => clearFrontmatterProperties(updated));
  }

  propertyMenu(file: TFile, name: string, prior: unknown, widget: string, current: () => boolean, refresh: () => void, order?: readonly string[] | null, ownerCurrent: () => boolean = current, rowActions?: PropertyRowActions): Menu {
    const menu = new Menu(), root = this.app.vault.rootPath, path = file.path;
    const writable = (): void => {
      this.propertyMutation(file, root, path, () => { if (!current()) { throw new Error("This property menu belongs to an inactive note or pane."); } });
      const values = this.values(file);
      if (!Object.hasOwn(values, name) || !sameValue(values[name], prior)
        || widget !== (this.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name]))) { throw new Error("This property changed while its menu was open. Review its current type and value."); }
    };
    const assigned = this.app.metadataTypeManager.getAssignedWidget(name), fixed = reservedPropertyType(name), disabled = this.app.vault.readOnly;
    const currentAfterType = (type: string | null): boolean => {
      if (root !== this.app.vault.rootPath || path !== file.path || this.app.vault.getFileByPath(path) !== file || !ownerCurrent()
        || this.app.vault.readOnly || this.app.changingVault || this.app.core.busy || this.busy || !this.app.core.isEnabled(this.id)
        || this.app.metadataTypeManager.getAssignedWidget(name) !== type) { return false; }
      try { const values = this.values(file); return Object.hasOwn(values, name) && sameValue(values[name], prior); } catch { return false; }
    };
    menu.addItem(item => {
      const types = item.setTitle("Property type").setIcon("lucide-info").setSubmenu();
      types.addItem(choice => choice.setTitle(assigned === null ? `Automatic (${propertyTypePresentation(widget).name.toLowerCase()})` : "Automatic")
        .setIcon("lucide-loader").setChecked(assigned === null).setDisabled(disabled || fixed)
        .onClick(() => this.app.core.run(async () => { writable(); await this.app.metadataTypeManager.unsetType(name); if (currentAfterType(null)) { refresh(); } }).catch(reportError)));
      for (const choice of propertyTypeChoices(name)) {
        types.addItem(item => item.setTitle(choice.name).setIcon(choice.icon).setChecked(assigned === choice.type).setDisabled(disabled || fixed)
          .onClick(() => this.app.core.run(async () => {
            writable(); await this.app.metadataTypeManager.setType(name, choice.type);
            // Type configuration is global. The YAML value changes only through an explicit editor save.
            if (currentAfterType(choice.type)) {
              if (!propertyValueMatchesType(choice.type, prior)) { this.editDialog(file, name, false, order ?? undefined); }
              refresh();
            }
          }).catch(reportError)));
      }
    });
    menu.addSeparator();
    menu.addItem(item => item.setTitle("Edit value…").setIcon("lucide-pencil").setDisabled(disabled || !editable(prior) || !propertyTypes.some(type => type === widget))
      .onClick(() => this.app.core.run(() => { writable(); this.editDialog(file, name, false, order ?? undefined); }).catch(reportError)));
    if (rowActions?.nativeAvailable()) {
      menu.addSeparator();
      for (const [operation, title, glyph] of [["cut", "Cut", "lucide-scissors"], ["copy", "Copy", "lucide-copy"], ["paste", "Paste", "lucide-clipboard-check"]] as const) {
        menu.addItem(item => item.setTitle(title).setIcon(glyph).setDisabled(operation !== "copy" && disabled)
          .onClick(() => rowActions.nativeAction(operation).catch(reportError)));
      }
    }
    menu.addItem(item => item.setTitle("Remove").setIcon("lucide-trash-2").setWarning(true).setDisabled(disabled)
      .onClick(() => this.app.core.run(async () => { await this.removeProperty(file, name, prior, widget,
        () => { if (!current()) { throw new Error("This property menu belongs to an inactive note or pane."); } }, order); refresh(); }).catch(reportError)));
    return menu;
  }
  /** Prefer the offered metadata owner without redirecting another visible note. */
  openAddProperty(file: TFile, owner: View | null = this.app.workspace.activeLeaf?.view ?? null): void {
    if (!owner) { return; }
    const app = this.app, root = app.vault.rootPath, path = file.path;
    const pane = app.workspace.leaves?.().find(leaf => leaf.view === owner) ?? (app.workspace.activeLeaf?.view === owner ? app.workspace.activeLeaf : null);
    if (!pane) { return; }
    const parent = pane.parent, workspaceRoot = pane.getRoot?.(), container = owner.containerEl;
    const current = (): boolean => root === app.vault.rootPath && path === file.path && pane.view === owner && pane.parent === parent && pane.getRoot?.() === workspaceRoot
      && this.canAddProperty(file, pane, owner) && (!container || container.isConnected && container.checkVisibility())
      && ((owner as View & { file?: TFile | null }).file === undefined || (owner as View & { file?: TFile | null }).file === file);
    if (!current()) { return; }
    const editor = (owner as (View & { metadataEditor?: MetadataEditor | null }) | null)?.metadataEditor;
    if (editor instanceof MetadataEditor) {
      if (!editor.ownsFile(file)) { return; }
      if (editor.addProperty()) { return; }
      if (!current() || !editor.ownsFile(file) || !(owner instanceof MarkdownView) || owner.getEditingMode() !== "source") { return; }
    }
    if (!current()) { return; }
    this.editDialog(file);
  }

  /** Check the offered pane without changing the workspace's active editor. */
  canAddProperty(file: TFile | null, leaf: WorkspaceLeaf, owner: View): boolean {
    return Boolean(file && file.extension.toLowerCase() === "md" && leaf.workspace === this.app.workspace && leaf.view === owner
      && this.app.workspace.getLeafById(leaf.id) === leaf && this.app.vault.getFileByPath(file.path) === file
      && !this.app.vault.readOnly && !this.app.changingVault && !this.app.workspace.isChangingFiles && !this.app.workspace.isChangingLayout
      && !this.app.core.busy && !this.busy && this.app.core.isEnabled(this.id));
  }
  /** One ordinary queue callback validates and edits all reviewed roots together. */
  async changeValues(file: TFile, changes: readonly PropertyValueChange[], guard?: (content: string) => void, transform?: (updated: string, original: string) => string): Promise<void> {
    const writable = (): void => {
      if (!this.app.core.isEnabled(this.id)) { throw new Error("Enable Properties before editing a value."); }
      if (this.app.vault.readOnly) { throw new Error("This vault is read-only. No property was changed."); }
    };
    writable();
    if (!Array.isArray(changes) || changes.length !== 2 || new Set(changes.map(change => change.name.toLowerCase())).size !== changes.length) { throw new Error("Review two distinct existing properties before applying a transfer."); }
    const checked = changes.map(change => ({ name: propertyName(change.name), prior: checkedStructuredPropertySnapshot(change.prior), next: checkedStructuredPropertySnapshot(change.next), widget: change.widget }));
    await this.app.fileManager.processFrontMatter(file, values => {
      writable();
      for (const change of checked) {
        if (!Object.hasOwn(values, change.name) || !sameValue(values[change.name], change.prior)) { throw new Error("A source or destination property changed while you were editing. Review both current values."); }
        if (change.widget !== (this.app.metadataTypeManager.getAssignedWidget(change.name) ?? inferPropertyType(values[change.name]))) { throw new Error("A source or destination property type changed while you were editing. Review both current types."); }
      }
      for (const change of checked) { Object.defineProperty(values, change.name, { value: change.next, enumerable: true, configurable: true, writable: true }); }
    }, undefined, content => { writable(); return guard?.(content); }, transform);
  }
  async changeValue(file: TFile, name: string, prior: unknown, next: unknown, widget?: string, guard?: (content: string) => void, transform?: (updated: string, original: string) => string): Promise<void> {
    if (!this.app.core.isEnabled(this.id)) { throw new Error("Enable Properties before editing a value."); }
    await this.app.fileManager.processFrontMatter(file, values => {
      if (!Object.hasOwn(values, name) || !sameValue(values[name], prior)) { throw new Error("This property changed while you were editing. Reopen the note to review its current value."); }
      if (widget !== undefined && widget !== (this.app.metadataTypeManager.getAssignedWidget(name) ?? inferPropertyType(values[name]))) { throw new Error("The property type changed while you were editing. Reopen the note to use its current type."); }
      Object.defineProperty(values, name, { value: next, enumerable: true, configurable: true, writable: true });
    }, undefined, guard, transform);
  }
  get options(): Record<string, unknown> { return this.app.core.state(this.id).settings; }

  register(core: CorePlugins): void {
    const views = {
      "all-properties": (leaf: WorkspaceLeaf) => new PropertiesView(leaf, this, false),
      "file-properties": (leaf: WorkspaceLeaf) => new PropertiesView(leaf, this, true),
    };
    core.register(this.id, async () => {
      const commands = this.app.commands.install([
        { id: "properties:add-property", name: "Add property", checkCallback: checking => {
          const file = this.currentFile(), leaf = this.app.workspace.activeLeaf, owner = leaf?.view;
          const available = (): boolean => Boolean(file && leaf && owner && this.currentFile() === file && this.app.workspace.activeLeaf === leaf
            && this.canAddProperty(file, leaf, owner));
          if (!available() || !file) { return false; }
          if (!checking) {
            const root = this.app.vault.rootPath, path = file.path;
            core.run(() => {
              if (!available() || root !== this.app.vault.rootPath || path !== file.path) { throw new Error("The active note, pane or vault changed. Choose Add property again."); }
              this.openAddProperty(file, owner);
            }).catch(reportError);
          }
          return true;
        } },
        { id: "properties:open", name: "Show all properties", callback: () => core.run(() => this.open(false)) },
        { id: "properties:open-local", name: "Show file properties", callback: () => core.run(() => this.open(true)) },
        { id: "properties:open-tab", name: "Open all properties in a tab", callback: () => core.run(() => this.open(false, true)) },
        { id: "properties:open-local-tab", name: "Open file properties in a tab", callback: () => core.run(() => this.open(true, true)) },
      ]);
      let closeViews: () => void | Promise<void>;
      try {
        closeViews = await core.installViews(this.id, views);
      } catch (error) { commands(); throw error; }
      const removeLinkedMenu = registerLinkedViewMenu(this.app, { id: this.id, type: "file-properties", title: "File properties", icon: "lucide-info", direction: "horizontal", markdownOnly: true });
      const status = document.createElement("button");
      status.className = "properties-status";
      status.dataset.coreStatus = this.id;
      status.setAttribute("aria-label", "Show file properties");
      status.addEventListener("click", () => this.app.commands.execute("properties:open-local").catch(reportError));
      const update = (): void => {
        const file = this.currentFile();
        const count = file ? Object.keys(this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}).length : 0;
        status.textContent = `${count} properties`;
        status.hidden = !file;
      };
      const refs = [this.app.metadataTypeManager.on("changed", update), this.app.workspace.on("file-open", update)];
      element("plugin-status-bar").append(status);
      update();
      return async () => {
        await closeViews();
        removeLinkedMenu();
        this.modal?.close();
        commands();
        refs.forEach(ref => ref.emitter.offref(ref));
        status.remove();
      };
    }, this, views);
  }

  currentFile(): TFile | null {
    const file = this.app.workspace.getActiveFile();
    return file?.extension.toLowerCase() === "md" ? file : null;
  }

  values(file: TFile): Record<string, unknown> {
    if (this.app.vault.getFileByPath(file.path) !== file || file.extension.toLowerCase() !== "md") { throw new Error("Properties needs a current Markdown note in the selected vault."); }
    const entry = this.app.metadataCache.getDocument(file.path);
    const session = this.app.workspace.sessions.get(file.path);
    if ((!entry || entry.missing) && !session) { throw new Error("The note is not available in the metadata index: " + file.path); }
    const cache = session && session.text !== entry?.text ? parseMarkdown(session.text) : entry?.cache;
    if (cache?.errors.length) { throw new Error("Fix this note's YAML before editing properties: " + cache.errors.join("\n")); }
    return cache?.frontmatter ?? {};
  }

  numerics(file: TFile, values: Record<string, unknown>): Map<string, string> {
    if (!Object.values(values).some(value => typeof value === "number")) { return new Map(); }
    const text = this.app.workspace.sessions.get(file.path)?.text ?? this.app.metadataCache.getDocument(file.path)?.text;
    return text === undefined ? new Map() : numericLexemes(text);
  }

  async open(local: boolean, newTab = false): Promise<void> {
    if (local && !this.currentFile()) { throw new Error("Open a Markdown note before viewing its properties."); }
    const type = local ? "file-properties" : "all-properties";
    const leaf = newTab ? this.app.workspace.getLeaf("tab") : this.app.workspace.getLeavesOfType(type)[0] ?? this.app.workspace.getRightLeaf();
    await leaf.setViewState({ type, state: leaf.view.getViewType() === type ? leaf.getViewState().state : {}, active: true });
    await this.app.workspace.revealLeaf(leaf);
  }

  private createModal(title: string): Modal {
    if (this.app.core.busy || !this.app.core.isEnabled(this.id)) { throw new Error("Wait for Properties to finish loading."); }
    this.modal?.close();
    const modal = new Modal(this.app).setTitle(title);
    modal.modalEl.dataset.coreDialog = "properties";
    modal.modalEl.setAttribute("aria-label", title);
    modal.onClose = () => { if (this.modal === modal) { this.modal = null; } };
    this.modal = modal;
    return modal;
  }

  editDialog(file: TFile, existing?: string, remove = false, order?: readonly string[]): void {
    this.app.vault.assertWritable("edit properties");
    if (this.app.vault.getFileByPath(file.path) !== file) { throw new Error("Edit properties on a current note in the selected vault."); }
    const root = this.app.vault.rootPath;
    const values = this.values(file);
    const prior = existing === undefined ? undefined : structuredClone(values[existing]);
    const modal = this.createModal(remove ? "Remove property" : existing === undefined ? "Add property" : "Edit property");
    const form = document.createElement("form");
    const label = document.createElement("label");
    label.textContent = "Property name";
    const name = document.createElement("input");
    name.dataset.propertyField = "name";
    name.value = existing ?? "";
    name.disabled = existing !== undefined;
    label.append(name);
    const typeLabel = document.createElement("label");
    typeLabel.textContent = "Value type (assigned global types are changed in All properties)";
    const type = document.createElement("select");
    type.dataset.propertyField = "type";
    const assigned = existing === undefined ? null : this.app.metadataTypeManager.getAssignedWidget(existing);
    const kind = assigned ?? inferPropertyType(prior);
    for (const widget of [...propertyTypes, ...(propertyTypes.some(value => value === kind) ? [] : [kind])]) { type.add(new Option(widget, widget)); }
    type.value = kind;
    type.disabled = assigned !== null;
    typeLabel.append(type);
    const valueLabel = document.createElement("label");
    valueLabel.textContent = "Value (list values use one entry per line)";
    const value = document.createElement("textarea");
    value.dataset.propertyField = "value";
    value.value = Array.isArray(prior) && editable(prior) ? prior.join("\n") : prior == null ? "" : typeof prior === "number" && existing !== undefined ? numberText(prior, this.numerics(file, values).get(existing)) : displayValue(prior);
    valueLabel.append(value);
    const checkLabel = document.createElement("label");
    checkLabel.textContent = "Checked";
    const checked = document.createElement("input");
    checked.type = "checkbox";
    checked.dataset.propertyField = "checked";
    checked.checked = prior === true;
    checkLabel.append(checked);
    const error = document.createElement("p");
    error.className = "plugin-error";
    error.setAttribute("role", "alert");
    const save = document.createElement("button");
    save.type = "submit";
    save.dataset.propertyAction = remove ? "confirm-remove" : "save";
    save.textContent = remove ? "Remove property" : "Save property";
    const update = (): void => {
      typeLabel.hidden = remove;
      valueLabel.hidden = remove || type.value === "checkbox";
      checkLabel.hidden = remove || type.value !== "checkbox";
      save.disabled = !remove && (!propertyTypes.some(widget => widget === type.value) || !editable(prior));
      if (save.disabled) { error.textContent = "This type or structured value is retained but cannot be edited here. Use the source editor."; }
      else { error.textContent = ""; }
    };
    type.addEventListener("change", update);
    form.append(label, typeLabel, valueLabel, checkLabel, error, save);
    update();
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (this.modal !== modal || !form.isConnected) { return; }
      form.inert = true;
      this.app.core.run(async () => {
        if (this.modal !== modal || root !== this.app.vault.rootPath) { throw new Error("This property dialog belongs to an inactive note or vault."); }
        const key = propertyName(name.value);
        const assigned = this.app.metadataTypeManager.getAssignedWidget(key);
        if (!remove && assigned && assigned !== type.value) { throw new Error("This property has an assigned global type. Select its matching value type before saving."); }
        const next = remove ? undefined : parsePropertyValue(type.value, value.value, checked.checked);
        await this.app.fileManager.processFrontMatter(file, properties => {
          if (existing === undefined && Object.hasOwn(properties, key)) { throw new Error("This note already has a property with that name."); }
          if (existing !== undefined && (!Object.hasOwn(properties, existing) || !sameValue(properties[existing], prior))) { throw new Error("The property changed while this dialog was open. Close it and reopen its current value."); }
          if (remove) { delete properties[key]; }
          else { Object.defineProperty(properties, key, { value: next, enumerable: true, writable: true, configurable: true }); }
        }, undefined, undefined, order ? updated => reorderFrontmatterProperties(updated, order) : undefined);
        modal.close();
      }).catch(issue => { error.textContent = issue instanceof Error ? issue.message : String(issue); reportError(issue); }).finally(() => { form.inert = false; });
    });
    modal.contentEl.append(form);
    modal.open();
    (existing === undefined ? name : type.value === "checkbox" ? checked : value).focus();
  }

  renameDialog(name: string): void {
    this.app.vault.assertWritable("rename properties");
    const root = this.app.vault.rootPath;
    const modal = this.createModal("Rename property across the vault");
    const form = document.createElement("form");
    const description = document.createElement("p");
    description.textContent = `Rename "${name}" in every affected Markdown note and its assigned type. Open notes will be saved first. Browser batches use guarded rollback, not a native atomic transaction.`;
    const label = document.createElement("label");
    label.textContent = "New property name";
    const input = document.createElement("input");
    input.dataset.propertyField = "rename";
    input.value = name;
    label.append(input);
    const save = document.createElement("button");
    save.type = "submit";
    save.dataset.propertyAction = "rename";
    save.textContent = "Rename across vault";
    form.append(description, label, save);
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (this.modal !== modal || !form.isConnected) { return; }
      form.inert = true;
      this.app.core.run(async () => {
        if (this.modal !== modal || root !== this.app.vault.rootPath) { throw new Error("This property dialog belongs to an inactive vault."); }
        this.busy = true;
        this.trigger("changed");
        try { await this.app.fileManager.renameProperty(name, input.value); modal.close(); }
        finally { this.busy = false; this.trigger("changed"); }
      }).catch(reportError).finally(() => { form.inert = false; });
    });
    modal.contentEl.append(form);
    modal.open();
    input.focus();
  }
}

class PropertiesView extends ItemView {
  override icon = "file";
  readonly metadataEditor: MetadataEditor | null;
  private options = propertiesPaneState({});
  private readonly sourceRoot: string | null;
  private rendered: Record<string, unknown> | null = null;
  private readonly list = document.createElement("div");
  private readonly filter = document.createElement("input");
  private readonly sort = document.createElement("select");
  private readonly follow = document.createElement("input");
  private readonly caption = document.createElement("p");
  private readonly status = document.createElement("p");
  private queued = false;
  private forceRender = false;
  private generation = 0;
  private resumeLinkedFollow = false;
  private readonly actions = new Map<string, HTMLElement>();

  constructor(leaf: WorkspaceLeaf, private readonly properties: Properties, private readonly local: boolean) {
    super(leaf);
    this.sourceRoot = this.app.vault.rootPath;
    this.register(bindLinkedViewFollowing(this, (source, file, current) => this.onLinkedNavigation(source, file, current), () => {
      if (this.resumeLinkedFollow) { this.options.followActiveFile = true; this.resumeLinkedFollow = false; }
      this.syncTarget(); this.schedule(true);
    }));
    this.contentEl.classList.add("properties-pane", "core-organizer");
    this.contentEl.dataset.propertiesPane = leaf.id;
    const controls = document.createElement("div");
    controls.className = "properties-pane-controls";
    this.filter.type = "search"; this.filter.maxLength = 1024;
    this.filter.placeholder = "Filter properties"; this.filter.setAttribute("aria-label", "Filter properties"); this.filter.dataset.propertiesFilter = "";
    this.sort.dataset.propertiesSort = ""; this.sort.setAttribute("aria-label", "Sort properties");
    for (const [value, label] of Object.entries(propertySorts)) { this.sort.add(new Option(label, value)); }
    controls.append(this.filter, this.sort);
    if (local) {
      const label = document.createElement("label");
      this.follow.type = "checkbox"; this.follow.dataset.propertiesFollow = ""; label.append(this.follow, "Follow active note"); controls.append(label);
    }
    this.caption.dataset.propertiesFile = "";
    this.caption.className = "discovery-pane-caption";
    this.status.className = "discovery-status"; this.status.setAttribute("role", "status"); this.status.dataset.propertiesStatus = "";
    this.list.className = "properties-pane-list";
    this.metadataEditor = local ? new MetadataEditor(properties, () => this.file, {
      isCurrent: ownedCreationMutation => this.interactive(ownedCreationMutation),
      handoffEpoch: () => this.generation,
      entries: values => {
        const catalog = this.app.metadataTypeManager.getAllProperties();
        return sortedProperties(Object.entries(values).map(([name, value]) => ({ name, value, occurrences: catalog[name.toLowerCase()]?.occurrences ?? 1 })), this.options.query, this.options.sort).map(entry => [entry.name, entry.value]);
      },
    }) : null;
    if (this.metadataEditor) { this.list.append(this.metadataEditor.contentEl); }
    this.contentEl.append(controls, this.caption, this.list, this.status);
    this.registerDomEvent(this.filter, "input", () => {
      const query = this.filter.value;
      this.run(() => { this.options.query = query; this.changed(true); });
    });
    this.registerDomEvent(this.sort, "change", () => {
      const sort = this.sort.value;
      this.run(() => { this.options.sort = propertiesPaneState({ sort }).sort; this.changed(true); });
    });
    this.registerDomEvent(this.follow, "change", () => {
      if (hasLinkedGroup(this)) { this.updateControls(); return; }
      const follow = this.follow.checked;
      this.run(() => { this.options.followActiveFile = follow; this.syncTarget(); this.changed(); });
    });
    for (const reference of [
      this.app.metadataTypeManager.on("changed", () => this.schedule()),
      this.properties.on("changed", () => this.schedule()),
      this.app.workspace.on("file-open", () => { this.syncTarget(); this.schedule(); }),
      this.app.workspace.on("active-leaf-change", () => { this.syncTarget(); this.schedule(); }),
      this.app.workspace.on("editor-change", () => this.schedule()),
      this.app.workspace.on("layout-ready", () => { this.syncTarget(); this.schedule(); }),
      this.app.workspace.on("layout-change", () => { this.updateControls(); this.schedule(); }),
      this.app.core.on("changed", () => this.schedule()),
      this.app.vault.on("rename", (file, oldPath) => {
        if (file instanceof TFile && this.options.file === oldPath && this.owned()) { this.options.file = file.path; this.changed(); }
      }),
      this.app.vault.on("delete", () => this.schedule()),
    ]) { this.registerEvent(reference); }
    this.register(() => { this.generation++; this.rendered = null; });
  }
  getViewType(): string { return this.local ? "file-properties" : "all-properties"; }
  getDisplayText(): string { return this.local ? "File properties" : "All properties"; }
  get file(): TFile | null { return this.local && this.options.file ? this.app.vault.getFileByPath(this.options.file) : null; }
  setFile(file: TFile): void {
    if (!this.local || !this.interactive() || !(file instanceof TFile) || file.extension.toLowerCase() !== "md" || this.app.vault.getFileByPath(file.path) !== file) {
      throw new Error("Set a live File properties pane to a current Markdown note after current operations finish.");
    }
    this.options.file = file.path; this.options.followActiveFile = false; this.changed(true);
  }
  onLinkedViewCreated(): void {
    if (!this.local || !this.interactive() || !hasLinkedGroup(this)) { throw new Error("The new linked File properties owner changed."); }
    this.resumeLinkedFollow = true;
  }
  onLinkedNavigation(source: WorkspaceLeaf, file: TFile, navigationCurrent?: () => boolean): void {
    const current = linkedNavigationCurrent(this, source, file, navigationCurrent);
    if (!current() || !this.local || !this.interactive() || file.extension.toLowerCase() !== "md" || this.file === file) { return; }
    this.options.file = file.path; this.changed(true);
  }
  override getState(): Record<string, unknown> {
    const { query, sort, file, followActiveFile, expandedProperties } = this.options;
    return { ...super.getState(), query, sort, ...(this.local ? { file, followActiveFile } : { expandedProperties: [...expandedProperties] }) };
  }

  override onunload(): void { this.metadataEditor?.clear(); }
  override async setState(value: unknown, result: ViewStateResult): Promise<void> {
    const state = copyViewData(value), options = propertiesPaneState(state);
    if (!this.owned()) { throw new Error("Set state on a current Properties workspace pane."); }
    await super.setState(state, result);
    this.options = options; this.generation++; this.rendered = null; this.schedule(true);
  }

  protected override async onOpen(): Promise<void> {
    if (this.local) {
      this.actions.set("add", this.addAction("plus", "Add property", () => this.run(() => {
        const file = this.file; if (!file) { throw new Error("Open a Markdown note before adding properties."); }
        this.properties.openAddProperty(file, this);
      })));
      this.actions.set("pin", this.addAction("pin", "Pin or follow file properties", () => this.run(() => {
        if (hasLinkedGroup(this)) { this.updateControls(); return; }
        this.options.followActiveFile = !this.options.followActiveFile; this.syncTarget(); this.changed();
      })));
    }
    this.actions.set("refresh", this.addAction("refresh", "Reload property types and notes", () => this.run(async () => {
      await this.app.metadataTypeManager.initialize(); await this.app.metadataCache.refresh();
    })));
    this.syncTarget(); this.schedule();
  }
  private owned(): boolean { return this.isLoaded && Boolean(this.sourceRoot) && this.sourceRoot === this.app.vault.rootPath && this.leaf.view === this && this.containerEl.isConnected; }
  private interactive(ownedCreationMutation = false): boolean {
    return this.owned() && !this.app.changingVault && !this.app.core.busy && !this.properties.busy && this.app.core.isEnabled("properties")
      && (ownedCreationMutation || !this.app.workspace.isChangingFiles) && !this.app.workspace.isChangingLayout;
  }
  private run(action: () => unknown): void {
    if (!this.interactive()) { return; }
    this.app.core.run(() => { if (this.interactive()) { return action(); } }).catch(error => {
      if (this.owned()) { this.status.textContent = error instanceof Error ? error.message : String(error); } reportError(error);
    });
  }
  private syncTarget(): void {
    if (!this.local || !this.owned() || hasLinkedGroup(this) || !this.options.followActiveFile) { return; }
    const file = this.properties.currentFile();
    if (file && this.app.vault.getFileByPath(file.path) === file && file.path !== this.options.file) { this.options.file = file.path; this.changed(true); }
  }
  private changed(force = false): void { this.generation++; this.rendered = null; this.save(); this.schedule(force); }
  private save(): void { if (this.owned()) { this.app.workspace.requestSaveLayout().catch(reportError); } }
  private schedule(force = false): void {
    if (force) { this.rendered = null; }
    this.forceRender ||= force;
    if (this.queued) { return; } this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      const redraw = this.forceRender; this.forceRender = false;
      if (this.owned()) { this.render(redraw); }
    });
  }
  private updateControls(): void {
    const enabled = this.interactive();
    this.filter.disabled = this.sort.disabled = this.follow.disabled = !enabled;
    const linked = hasLinkedGroup(this); this.follow.disabled ||= linked; this.follow.title = linked ? "Unlink this tab to follow the active note." : "";
    this.filter.value = this.options.query; this.sort.value = this.options.sort; this.follow.checked = !linked && this.options.followActiveFile;
    for (const [name, action] of this.actions) {
      if (action instanceof HTMLButtonElement) { action.disabled = !enabled || name === "pin" && linked || name === "add" && (this.app.vault.readOnly || !this.file); }
    }
    const pin = this.actions.get("pin");
    pin?.setAttribute("aria-pressed", String(!linked && !this.options.followActiveFile));
    if (pin) { pin.title = linked ? "Unlink this tab to follow the active note." : "Pin or follow file properties"; }
    this.list.inert = !enabled;
  }

  private render(force = false): void {
    this.syncTarget(); this.updateControls();
    try {
      if (this.local) {
        this.caption.dataset.propertiesFile = this.options.file ?? "";
        this.caption.textContent = this.options.file ? this.options.file + (hasLinkedGroup(this) ? " (linked)" : this.options.followActiveFile ? "" : " (pinned)") : "Open a Markdown note to view its properties.";
        const file = this.file;
        if (!file || file.extension.toLowerCase() !== "md") {
          this.metadataEditor!.contentEl.hidden = true;
          this.status.textContent = this.options.file ? "This Markdown note is missing or unavailable: " + this.options.file : "";
        } else {
          this.metadataEditor!.contentEl.hidden = false; this.metadataEditor!.render(force);
          this.status.textContent = this.app.vault.readOnly ? "This vault is read-only. Property values cannot be changed." : "";
        }
        return;
      }
      const catalog = this.app.metadataTypeManager.getAllProperties();
      const entries = sortedProperties(Object.values(catalog), this.options.query, this.options.sort);
      const documents = this.app.metadataCache.getDocuments();
      const state = { ...this.options, entries, files: documents.map(entry => [entry.document.file.path, entry.text]), readOnly: this.app.vault.readOnly };
      if (this.rendered && sameValue(this.rendered, state)) { return; }
      this.rendered = structuredClone(state);
      this.generation++;
      this.list.replaceChildren();
      this.caption.textContent = `${Object.keys(catalog).length} distinct vault properties`;
      this.status.textContent = this.app.vault.lazy ? "Partial index: the property catalog covers only notes opened so far." : this.app.vault.indexComplete ? "Complete index: the property catalog covers every cached note." : "";
      for (const entry of entries) {
        const key = entry.name.toLowerCase(), generation = this.generation;
        const row = document.createElement("div");
        row.className = "property-row";
        row.dataset.propertyName = entry.name;
        const name = document.createElement("strong");
        name.textContent = entry.name;
        const value = document.createElement("span");
        value.className = "property-value";
        value.textContent = `${entry.occurrences} notes`;
        value.dataset.propertyValue = "";
        row.append(name, value);
        const button = (action: string, label: string, callback: () => unknown): HTMLButtonElement => {
          const button = document.createElement("button");
          button.type = "button";
          button.dataset.propertyAction = action;
          button.textContent = label;
          this.registerRowEvent(button, "click", row, generation, callback);
          row.append(button);
          return button;
        };
        const types = document.createElement("select");
        types.dataset.propertyType = entry.name;
        types.setAttribute("aria-label", "Global property type for " + entry.name);
        for (const type of [...propertyTypes, ...(propertyTypes.some(type => type === entry.widget) ? [] : [entry.widget])]) { types.add(new Option(type, type)); }
        types.value = entry.widget;
        const fixed = ["aliases", "tags", "cssclasses"].includes(key);
        types.disabled = this.app.vault.readOnly || fixed;
        this.registerRowEvent(types, "change", row, generation, async () => {
          try { await this.app.metadataTypeManager.setType(entry.name, types.value); }
          catch (error) { types.value = this.app.metadataTypeManager.getPropertyInfo(entry.name).widget; throw error; }
        });
        row.append(types);
        button("rename", "Rename across vault", () => this.properties.renameDialog(entry.name)).disabled = this.app.vault.readOnly || fixed;
        const expanded = this.options.expandedProperties.includes(key);
        const expand = button("files", expanded ? "Hide notes" : "Show notes", () => {
          const names = new Set(this.options.expandedProperties);
          if (expanded) { names.delete(key); }
          else {
            if (names.size >= 1024) { throw new Error("Collapse a property before expanding more than 1,024 properties."); }
            names.add(key);
          }
          this.options.expandedProperties = [...names]; this.changed();
        });
        expand.setAttribute("aria-expanded", String(expanded));
        this.list.append(row);
        if (expanded) {
          const files = document.createElement("div"); files.className = "property-note-results";
          for (const indexed of documents.filter(document => Object.keys(document.cache.frontmatter ?? {}).some(name => name.toLowerCase() === key)).sort((a, b) => a.document.file.path.localeCompare(b.document.file.path))) {
            const file = this.app.vault.getFileByPath(indexed.document.file.path);
            if (!file) { continue; }
            const result = document.createElement("button"); result.type = "button"; result.textContent = file.path; result.dataset.propertyNote = file.path;
            result.addEventListener("click", event => {
              if (!result.isConnected || generation !== this.generation) { return; }
              this.run(() => this.navigate(file, key, indexed.text, event.ctrlKey || event.metaKey, generation));
            });
            files.append(result);
          }
          this.list.append(files);
        }
      }
    } catch (error) {
      this.rendered = null;
      this.list.replaceChildren();
      const status = document.createElement("p");
      status.className = "plugin-error";
      status.dataset.propertiesError = "";
      status.setAttribute("role", "alert");
      status.textContent = error instanceof Error ? error.message : String(error);
      this.list.append(status);
    }
  }
  private registerRowEvent(control: HTMLElement, event: "click" | "change", row: HTMLElement, generation: number, action: () => unknown): void {
    control.addEventListener(event, () => {
      if (row.isConnected && generation === this.generation) { this.run(() => { if (row.isConnected && generation === this.generation) { return action(); } }); }
    });
  }
  private async navigate(file: TFile, key: string, text: string, newTab: boolean, generation: number): Promise<void> {
    await this.app.metadataCache.refresh();
    if (!this.interactive() || this.generation !== generation || this.app.vault.getFileByPath(file.path) !== file) { return; }
    const entry = this.app.metadataCache.getDocument(file.path);
    if (!entry || entry.missing || entry.text !== text) { this.status.textContent = "The property or note changed. Choose its refreshed result again."; this.schedule(); return; }
    const name = Object.keys(entry.cache.frontmatter ?? {}).find(name => name.toLowerCase() === key);
    const position = name === undefined ? null : frontmatterPropertyPosition(text, name);
    if (!position) { throw new Error("The property no longer has a supported source location. Refresh the catalog."); }
    const leaf = this.app.workspace.getLeaf(newTab ? "tab" : false); await leaf.openFile(file);
    const view = leaf.view;
    if (!this.interactive() || this.app.workspace.activeLeaf !== leaf || !(view instanceof MarkdownView) || view.file !== file) { return; }
    if (view.editor.getValue() !== text) { this.status.textContent = "The note changed before its property could be selected. Choose its refreshed result again."; this.schedule(); return; }
    view.setMode("source"); view.editor.setSelection(position.start, position.end); view.editor.scrollIntoView({ from: position.start, to: position.end }, true); view.focus();
  }
}
