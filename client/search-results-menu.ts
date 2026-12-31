import type { App } from "./app";
import { copyViewData, type VaultConfigurationDocument } from "./contracts";
import { reportError } from "./dom";
import { iconButton } from "./icons";
import { Menu } from "./menu";
import type { IndexedDocument } from "./metadata";
import type { SearchResult } from "./search";
import { copySearchResultText, searchCopyPreferences, type SearchCopyFile, type SearchCopyPreferences } from "./search-results-copy";
import { Modal } from "./ui";
import { TFile } from "./vault";
import type { WorkspaceLeaf } from "./workspace";

export interface SearchMenuOwner { readonly document: Document; readonly query: string; readonly partial: boolean; alive(): boolean; current(): boolean }
export interface SearchCopySnapshot extends SearchMenuOwner { readonly files: readonly SearchCopyFile[] }
export interface SearchResultsSource {
  readonly app: App;
  captureSearchMenuOwner(): SearchMenuOwner | null;
  captureSearchCopy(): SearchCopySnapshot | null;
}
const reviews = new WeakMap<SearchResultsSource, SearchResultsCopyModal>();

/** A legacy sidebar or registered Search pane, without selecting it or preparing any capability. */
export function captureSearchMenuOwner(app: App, source: object, element: HTMLElement, query: string, scopeCurrent: () => boolean, leaf?: WorkspaceLeaf): SearchMenuOwner | null {
  const workspace = app.workspace, vault = app.vault, core = app.core, root = vault.rootPath, vaultRoot = vault.getRoot(), adapter = vault.adapter, readOnly = vault.readOnly;
  const provider = core.getEnabledPluginById("global-search"), creator = workspace.registeredViewCreators.search, document = element.ownerDocument;
  const parent = leaf?.parent, tree = leaf?.getRoot(), pinned = leaf?.pinned, group = leaf ? workspace.getGroup(leaf) : null;
  const mainDocument = workspace.rootSplit.containerEl.ownerDocument, win = workspace.windows.find(win => win.surface?.document === document), surface = win?.surface;
  const alive = (): boolean => app.workspace === workspace && app.vault === vault && app.core === core && Boolean(root) && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.readOnly === readOnly
    && !app.changingVault && core.isEnabled("global-search") && core.getEnabledPluginById("global-search") === provider && Boolean(provider) && typeof creator === "function" && workspace.registeredViewCreators.search === creator
    && element.isConnected && element.ownerDocument === document && element.checkVisibility() && Boolean(document.defaultView) && !document.defaultView?.closed
    && (leaf ? leaf.workspace === workspace && workspace.getLeafById(leaf.id) === leaf && leaf.view === source && leaf.view.isLoaded && leaf.parent === parent && leaf.getRoot() === tree && leaf.pinned === pinned && workspace.getGroup(leaf) === group && leaf.isVisible() : provider === source)
    && (win ? workspace.windows.includes(win) && !win.closeRequested && !win.releasing && win.surface === surface && Boolean(surface && surface.document === document && !surface.isClosed()) : document === mainDocument && workspace.rootSplit.containerEl.ownerDocument === mainDocument);
  const current = (): boolean => alive() && !core.busy && !workspace.isChangingLayout && !workspace.isChangingFiles && (!leaf || !leaf.isBusy && workspace.canUseLeaf(leaf)) && scopeCurrent();
  return current() ? { document, query, partial: vault.lazy, alive, current } : null;
}

/** Capture the actual query corpus, including nonmatching notes that might acquire a match later. */
export function captureSearchCopy(app: App, owner: SearchMenuOwner, results: readonly SearchResult[], documents: readonly IndexedDocument[]): SearchCopySnapshot | null {
  const ignoreKey = app.metadataCache.getUserIgnoreKey();
  const corpus = new Map(documents.map(entry => {
    const path = entry.document.file.path, file = app.vault.getFileByPath(path);
    return [path, { entry, file, parent: file?.parent, text: entry.text, ctime: file?.stat.ctime, mtime: file?.stat.mtime }];
  }));
  if (corpus.size !== documents.length || [...corpus.values()].some(entry => !(entry.file instanceof TFile))) { return null; }
  const paths = new Set<string>(), files: SearchCopyFile[] = [];
  for (const result of results) {
    const file = corpus.get(result.path)?.file;
    if (!(file instanceof TFile) || paths.has(result.path) || app.metadataCache.isUserIgnored(result.path)) { return null; }
    paths.add(result.path); files.push({ path: file.path, name: file.name, basename: file.basename, extension: file.extension });
  }
  const current = (): boolean => {
    if (!owner.current() || app.metadataCache.getUserIgnoreKey() !== ignoreKey) { return false; }
    const actual = app.metadataCache.getDocuments(); if (actual.length !== corpus.size) { return false; }
    return actual.every(entry => {
      const path = entry.document.file.path, old = corpus.get(path), file = app.vault.getFileByPath(path), session = app.workspace.sessions.get(path);
      return old?.entry === entry && old.file === file && file?.parent === old.parent && file?.stat.ctime === old.ctime && file?.stat.mtime === old.mtime
        && entry.text === old.text && (!session || session.text === old.text);
    });
  };
  return current() ? { ...owner, files, current } : null;
}

export function closeSearchCopyReview(source: SearchResultsSource): void { reviews.get(source)?.close(); }

export function searchResultsMoreButton(source: SearchResultsSource): HTMLButtonElement {
  const button = iconButton("more-horizontal", "More options", event => openSearchResultsMenu(source, button, event));
  button.classList.add("clickable-icon", "search-results-more"); button.dataset.searchResultsMore = "";
  button.setAttribute("aria-haspopup", "menu"); button.setAttribute("aria-expanded", "false");
  button.addEventListener("contextmenu", event => { event.preventDefault(); openSearchResultsMenu(source, button, event); });
  button.addEventListener("keydown", event => { if (event.key === "ArrowDown" || event.key === "ContextMenu" || event.key === "F10" && event.shiftKey) { event.preventDefault(); openSearchResultsMenu(source, button, event); } });
  return button;
}

function openSearchResultsMenu(source: SearchResultsSource, button: HTMLButtonElement, event: Event): void {
  event.preventDefault();
  if (button.getAttribute("aria-expanded") === "true") { return; }
  const owner = source.captureSearchMenuOwner(); if (!owner || button.ownerDocument !== owner.document) { return; }
  const snapshot = source.captureSearchCopy(), menu = new Menu(), refs: ReturnType<App["workspace"]["on"]>[] = [];
  let used = false;
  menu.dom.dataset.searchResultsMenu = ""; menu.addSections(["action"]);
  menu.addItem(item => {
    item.setSection("action").setTitle("Copy search results").setIcon("lucide-copy").setDisabled(!snapshot).onClick(() => {
      if (used || !snapshot?.current()) { throw new Error("These search results changed. Open their current menu again."); }
      used = true; closeSearchCopyReview(source);
      const modal = new SearchResultsCopyModal(source.app, snapshot, () => { if (reviews.get(source) === modal) { reviews.delete(source); } });
      reviews.set(source, modal); modal.open(owner.document);
    });
    item.dom.dataset.searchResultsCopy = "";
    refs.push(source.app.metadataCache.on("finished", () => { if (!snapshot?.current()) { item.setDisabled(true); } }));
  });
  source.app.workspace.trigger("search:results-menu", menu, source);
  if (!owner.current()) { menu.hide(); refs.forEach(ref => ref.emitter.offref(ref)); return; }
  const invalidate = (): void => { if (!owner.current()) { menu.hide(); } };
  refs.push(source.app.core.on("changed", invalidate), ...["layout-change", "layout-ready"].map(name => source.app.workspace.on(name, invalidate)));
  menu.onHide(() => { button.setAttribute("aria-expanded", "false"); refs.splice(0).forEach(ref => ref.emitter.offref(ref)); });
  button.setAttribute("aria-expanded", "true"); const rect = button.getBoundingClientRect();
  try { menu.setParentElement(owner.document.body).showAtPosition({ x: rect.right, y: rect.bottom, left: true }, owner.document); }
  catch (error) { menu.hide(); reportError(error); }
}

class SearchResultsCopyModal extends Modal {
  private readonly preview = document.createElement("textarea");
  private readonly full = document.createElement("input");
  private readonly link = document.createElement("select");
  private readonly list = document.createElement("select");
  private readonly status = document.createElement("p");
  private readonly error = document.createElement("p");
  private readonly copy = document.createElement("button");
  private configuration: VaultConfigurationDocument | null = null;
  private busy = true;
  private retired = false;
  private readonly summary: string;
  private refs: ReturnType<App["workspace"]["on"]>[] = [];
  constructor(app: App, private readonly snapshot: SearchCopySnapshot, private readonly closed: () => void) {
    super(app); this.setTitle("Copy search results"); this.modalEl.classList.add("search-copy-modal"); this.modalEl.dataset.searchCopyReview = "";
    this.preview.rows = 10; this.preview.className = "search-copy-preview"; this.preview.dataset.searchCopyPreview = ""; this.preview.setAttribute("aria-label", "Search result text");
    this.full.type = "checkbox"; this.full.dataset.searchCopyFullPath = "";
    this.link.dataset.searchCopyLinkStyle = ""; this.link.setAttribute("aria-label", "Link style");
    for (const [value, label] of [["none", "None"], ["wikilink", "Wikilink"], ["markdown", "Markdown link"]]) { const option = document.createElement("option"); option.value = value; option.textContent = label; this.link.append(option); }
    this.list.dataset.searchCopyListStyle = ""; this.list.setAttribute("aria-label", "List prefix");
    for (const [value, label] of [["none", "None"], ["-", "Dash"], ["*", "Asterisk"], ["num", "Numbered"]]) { const option = document.createElement("option"); option.value = value; option.textContent = label; this.list.append(option); }
    const controls = document.createElement("div"); controls.className = "search-copy-controls";
    for (const [label, field] of [["Show path", this.full], ["Link style", this.link], ["List prefix", this.list]] as const) { const wrapper = document.createElement("label"); wrapper.append(label, field); controls.append(wrapper); }
    this.summary = `${snapshot.files.length} matching files${snapshot.partial ? " · Partial index: currently indexed notes only" : ""}`;
    this.status.dataset.searchCopyStatus = ""; this.status.setAttribute("role", "status"); this.status.textContent = this.summary;
    this.error.dataset.searchCopyError = ""; this.error.className = "plugin-error"; this.error.setAttribute("role", "alert");
    const actions = document.createElement("div"), done = document.createElement("button"); actions.className = "search-copy-actions";
    this.copy.type = done.type = "button"; this.copy.textContent = "Copy"; this.copy.className = "mod-cta"; this.copy.dataset.searchCopyAction = "copy";
    done.textContent = "Done"; done.dataset.searchCopyAction = "done"; done.addEventListener("click", () => this.close()); this.copy.addEventListener("click", () => { void this.publish(); }); actions.append(this.copy, done);
    for (const field of [this.full, this.link, this.list]) field.addEventListener("change", () => { void this.changeFormatting(); });
    this.contentEl.append(this.status, this.preview, controls, this.error, actions);
    this.setPreferences(searchCopyPreferences(app.core.state("global-search").settings)); this.render(); this.update();
  }
  private owns(): boolean { return this.isOpen && this.containerEl.isConnected && this.containerEl.ownerDocument === this.snapshot.document && !this.retired && this.snapshot.current(); }
  private preferences(): SearchCopyPreferences { return searchCopyPreferences({ showFullPath: this.full.checked, linkStyle: this.link.value, listStyle: this.list.value }); }
  private setPreferences(value: SearchCopyPreferences): void { this.full.checked = value.showFullPath; this.link.value = value.linkStyle; this.list.value = value.listStyle; }
  private render(): void { this.preview.value = copySearchResultText(this.snapshot.files, this.preferences()); this.preview.select(); }
  private clipboard(): Clipboard | undefined { return this.snapshot.document.defaultView?.navigator.clipboard; }
  private update(): void {
    const enabled = this.owns() && !this.busy;
    for (const field of [this.full, this.link, this.list, this.preview]) field.disabled = !enabled;
    this.copy.disabled = !enabled || typeof this.clipboard()?.writeText !== "function";
    if (enabled && this.copy.disabled && !this.error.textContent) { this.error.textContent = "Clipboard access is unavailable in this window. The reviewed text remains selectable."; }
  }
  private changed = (): void => {
    if (!this.isOpen) { return; }
    if (!this.snapshot.alive()) { this.close(); return; }
    if (!this.snapshot.current()) { this.retired = true; this.status.textContent = this.summary; this.error.textContent = "This search or its source changed. Reopen Copy search results from the current results."; }
    this.update();
  };
  override onOpen(): void {
    this.refs = [this.app.core.on("changed", this.changed), this.app.metadataCache.on("finished", this.changed), ...["layout-change", "layout-ready"].map(name => this.app.workspace.on(name, this.changed))];
    this.preview.focus(); this.preview.select(); void this.loadPreferences();
  }
  private async loadPreferences(): Promise<void> {
    try { const configuration = await this.app.configuration.read("global-search"); if (!this.owns()) { return; } this.configuration = configuration; this.setPreferences(searchCopyPreferences(configuration.data)); this.render(); }
    catch (error) { if (this.owns()) { this.error.textContent = "Formatting preferences could not be loaded. " + (error instanceof Error ? error.message : String(error)); } }
    finally { this.busy = false; this.update(); if (this.owns()) { this.preview.focus(); this.preview.select(); } }
  }
  private async changeFormatting(): Promise<void> {
    if (this.busy || !this.owns()) { return; }
    this.render(); this.error.textContent = ""; this.status.textContent = this.summary;
    if (this.app.vault.readOnly) { this.status.textContent = this.summary + " · Formatting choices are temporary in this read-only vault."; this.update(); return; }
    const source = this.configuration; if (!source) { this.error.textContent = "Reopen this review after formatting preferences can be loaded."; return; }
    this.busy = true; this.update();
    try {
      const data = copyViewData(source.data, 256); Object.assign(data, this.preferences());
      if (!this.owns()) { throw new Error("The search review changed before its preferences could be saved."); }
      const saved = await this.app.configuration.write(source, data);
      if (!this.owns()) { return; } this.configuration = saved;
      try { await this.app.core.refreshSettings(); }
      catch (error) { if (this.owns()) { this.error.textContent = "Formatting choices were saved, but refreshing their shared settings failed. " + (error instanceof Error ? error.message : String(error)); } }
    } catch (error) { if (this.owns()) { this.error.textContent = "Formatting choices were not saved. Your reviewed text is retained. " + (error instanceof Error ? error.message : String(error)); } }
    finally { this.busy = false; this.changed(); }
  }
  private async publish(): Promise<void> {
    if (this.busy || !this.owns()) { this.changed(); return; }
    const clipboard = this.clipboard(), write = clipboard?.writeText, text = this.preview.value;
    if (!clipboard || typeof write !== "function") { this.error.textContent = "Clipboard access is unavailable in this window. The reviewed text remains selectable."; this.update(); return; }
    this.busy = true; this.error.textContent = ""; this.status.textContent = this.summary; this.update();
    try { if (!this.owns()) { throw new Error("The search review changed before copying."); } await Reflect.apply(write, clipboard, [text]); if (this.owns()) { this.status.textContent = this.summary + " · Copied to clipboard."; } }
    catch (error) { if (this.owns()) { this.error.textContent = error instanceof Error ? error.message : String(error); } }
    finally { this.busy = false; this.changed(); }
  }
  override onClose(): void { this.refs.splice(0).forEach(ref => ref.emitter.offref(ref)); this.closed(); }
}
