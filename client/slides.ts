import type { App } from "./app";
import type { CorePlugins } from "./core-plugins";
import { reportError } from "./dom";
import { markdownSlides } from "./markdown";
import { Menu } from "./menu";
import { Component } from "./plugin";
import { ReadingView } from "./reading";
import { activeDoc, ownerDoc } from "./realm";
import { captureSlidesOwner, captureSlidesSource, type SlidesOwner, type SlidesSource } from "./slides-owner";
import { Scope } from "./ui";
import { TFile } from "./vault";
import type { WorkspaceLeaf } from "./workspace";

/** Removing a native dialog must not leave the source editor with its collapsed DOM selection. */
function retainDocumentSelection(doc: Document): () => void {
  const selection = doc.getSelection(), ranges = selection ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange()) : [];
  const first = ranges[0], backwards = ranges.length === 1 && !first.collapsed && selection?.anchorNode === first.endContainer && selection.anchorOffset === first.endOffset;
  return () => {
    if (!ranges.length || ranges.some(range => !range.startContainer.isConnected || !range.endContainer.isConnected)) { return; }
    const current = doc.getSelection(); if (!current) { return; }
    current.removeAllRanges();
    for (const range of ranges) { current.addRange(range); }
    if (backwards) { current.collapse(first.endContainer, first.endOffset); current.extend(first.startContainer, first.startOffset); }
  };
}

export class SlidePresentation extends Component {
  private readonly dialog = document.createElement("dialog");
  private readonly stage = document.createElement("div");
  private readonly progress = document.createElement("output");
  private readonly previous = document.createElement("button");
  private readonly next = document.createElement("button");
  private readonly reading: ReadingView;
  private index = 0;
  private closing: Promise<void> | null = null;
  private readonly scope: Scope;
  private focusBefore: HTMLElement | null = null;
  private opened = false;
  private restoreSelection: () => void = () => {};

  constructor(private readonly owner: SlidesOwner, private readonly current: () => boolean, private readonly slides: readonly string[]) {
    super();
    const { app, file, document: doc, leaf } = owner, workspace = app.workspace, active = workspace.activeLeaf;
    this.scope = new Scope(app.scope);
    this.dialog.className = "slides-container";
    this.dialog.tabIndex = -1;
    this.dialog.setAttribute("aria-label", "Presentation: " + file.basename);
    const toolbar = document.createElement("div");
    toolbar.className = "slides-toolbar";
    const title = document.createElement("span");
    title.className = "slides-title";
    title.textContent = file.basename;
    this.previous.textContent = "Previous";
    this.previous.dataset.slideAction = "previous";
    this.next.textContent = "Next";
    this.next.dataset.slideAction = "next";
    const close = document.createElement("button");
    close.textContent = "Exit presentation";
    close.dataset.slideAction = "close";
    this.progress.setAttribute("aria-live", "polite");
    toolbar.append(title, this.previous, this.progress, this.next, close);
    this.stage.className = "slides-stage";
    this.reading = new ReadingView(leaf ?? app, this.stage, true, this);
    this.dialog.append(toolbar, this.stage);
    this.register(async () => {
      const restore = this.opened && this.dialog.contains(doc.activeElement) && current() && workspace.activeLeaf === active && activeDoc() === doc;
      this.opened = false;
      app.keymap.popScope(this.scope);
      const rendering = this.reading.clear();
      if (this.dialog.open) { this.dialog.close(); }
      this.dialog.remove();
      if (restore && !doc.querySelector("dialog[open], .modal-container")) {
        if (this.focusBefore?.isConnected && this.focusBefore.ownerDocument === doc && !this.focusBefore.closest("[inert]")) { this.focusBefore.focus({ preventScroll: true }); }
        else if (active && active.view.containerEl.ownerDocument === doc && workspace.canUseLeaf(active)) { active.view.focus(); }
        this.restoreSelection();
      }
      await rendering;
    });
    this.registerDomEvent(this.previous, "click", () => this.select(this.index - 1));
    this.registerDomEvent(this.next, "click", () => this.select(this.index + 1));
    this.registerDomEvent(close, "click", () => this.unload().catch(reportError));
    this.registerDomEvent(this.dialog, "cancel", event => {
      event.preventDefault();
      this.unload().catch(reportError);
    });
    this.scope.register(null, null, event => {
      if (!this.opened || ownerDoc(event) !== doc || !this.dialog.open) { return undefined; }
      if (event.ctrlKey || event.altKey || event.metaKey) { return false; }
      const key = event.key;
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "ArrowLeft", "ArrowUp", "PageUp", "Home", "End", "Escape"].includes(key)) {
        if (key === "Escape") { this.unload().catch(reportError); }
        else if (key === "Home") { this.select(0); }
        else if (key === "End") { this.select(slides.length - 1); }
        else { this.select(this.index + (["ArrowLeft", "ArrowUp", "PageUp"].includes(key) || key === " " && event.shiftKey ? -1 : 1)); }
        return false;
      }
      // Native Tab/Enter activation remains accessible; ordinary app shortcuts do not escape the deck.
      return true;
    });
    const retire = (): void => { if (!current() || workspace.activeLeaf !== active) { this.unload().catch(reportError); } };
    for (const name of ["active-leaf-change", "layout-change", "layout-ready", "file-open"]) { this.registerEvent(workspace.on(name, retire)); }
    this.registerEvent(app.core.on("changed", retire));
    for (const name of ["modify", "rename"]) { this.registerEvent(app.vault.on(name, retire)); }
    this.registerEvent(app.vault.on("delete", deleted => {
      if (deleted === file) { return this.unload(); }
    }));
    if (leaf) { this.registerEvent(leaf.on("group-change", retire)); }
    if (doc.defaultView) { this.registerDomEvent(doc.defaultView, "pagehide", () => { this.unload().catch(reportError); }); }
  }

  open(): void {
    if (!this.isLoaded || !this.current()) { throw new Error("This presentation's source or window changed before opening."); }
    const { document: doc, app } = this.owner;
    this.focusBefore = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
    this.restoreSelection = retainDocumentSelection(doc);
    doc.body.append(this.dialog);
    this.select(0);
    this.dialog.showModal();
    this.opened = true;
    app.keymap.pushScope(this.scope);
    this.dialog.focus();
  }

  override unload(): Promise<void> {
    this.closing ??= super.unload();
    return this.closing;
  }

  private select(index: number): void {
    if (!this.current()) { this.unload().catch(reportError); return; }
    this.index = Math.max(0, Math.min(index, this.slides.length - 1));
    this.stage.dataset.slideIndex = String(this.index);
    this.stage.dataset.slideCount = String(this.slides.length);
    this.reading.render(this.slides[this.index], this.owner.file.path);
    this.stage.scrollTop = 0;
    this.progress.value = `${this.index + 1} / ${this.slides.length}`;
    this.previous.disabled = this.index === 0;
    this.next.disabled = this.index === this.slides.length - 1;
  }
}

export class Slides {
  readonly id = "slides";
  private presentation: SlidePresentation | null = null;
  private activation = 0;
  private request = 0;

  constructor(readonly app: App) {}
  get options(): Record<string, unknown> { return this.app.core.state(this.id).settings; }
  get generation(): number { return this.activation; }

  register(core: CorePlugins): void {
    core.register(this.id, () => {
      this.activation++;
      const removeCommands = this.app.commands.install([{
        id: "slides:start",
        name: "Start presentation",
        icon: "lucide-monitor",
        checkCallback: checking => {
          const workspace = this.app.workspace, file = workspace.getActiveFile(), view = workspace.getActiveFileView();
          if (!file) { return false; }
          const leaf = view?.file === file ? view.leaf : undefined;
          const owner = captureSlidesOwner(this, file, leaf?.view.containerEl.ownerDocument ?? activeDoc(), leaf, true);
          if (!owner) { return false; }
          if (!checking) { this.schedule(core, owner); }
          return true;
        },
      }]);
      let alive = true;
      const workspace = this.app.workspace;
      const fileMenu = workspace.on("file-menu", (value: unknown, target: unknown, _source: unknown, candidate: unknown) => {
        if (!alive || !(value instanceof Menu) || !(target instanceof TFile) || target.extension.toLowerCase() !== "md") { return; }
        const leaf = candidate == null ? undefined : candidate as WorkspaceLeaf;
        if (leaf && (typeof leaf !== "object" || typeof leaf.getRoot !== "function")) { return; }
        const document = leaf?.view.containerEl.ownerDocument ?? value.dom.ownerDocument;
        const offered = captureSlidesOwner(this, target, document, leaf); if (!offered) { return; }
        value.addItem(item => {
          item.setSection("view").setTitle("Start presentation").setIcon("lucide-monitor").onClick(() => {
            if (!alive || !offered.current()) { throw new Error("This presentation's file, pane or provider changed. Reopen its menu."); }
            const doc = value.dom.ownerDocument;
            const owner = leaf ? offered : captureSlidesOwner(this, target, doc);
            if (!owner || owner.document !== doc) { throw new Error("This presentation's window changed. Reopen its menu."); }
            this.schedule(core, owner);
          });
          item.dom.dataset.slidesAction = "start";
        });
      });
      return async () => { alive = false; this.activation++; this.request++; workspace.offref(fileMenu); removeCommands(); await this.presentation?.unload(); };
    }, this);
  }

  private schedule(core: CorePlugins, owner: SlidesOwner): void {
    const source = captureSlidesSource(owner), active = this.app.workspace.activeLeaf, request = ++this.request;
    const current = (): boolean => request === this.request && source.current() && this.app.workspace.activeLeaf === active;
    core.run(() => this.start(source, current)).catch(reportError);
  }

  private async start(source: SlidesSource, current: () => boolean): Promise<void> {
    const requireCurrent = (): void => { if (!current()) { throw new Error("This presentation's source, pane or queued request changed. Start it again."); } };
    requireCurrent();
    const content = await source.read();
    requireCurrent();
    await this.presentation?.unload();
    requireCurrent();
    const presentation = new SlidePresentation(source.owner, current, markdownSlides(content));
    this.presentation = presentation;
    presentation.register(() => { if (this.presentation === presentation) { this.presentation = null; } });
    try {
      await presentation.load();
      requireCurrent();
      presentation.open();
    } catch (error) {
      await presentation.unload();
      throw error;
    }
  }
}
