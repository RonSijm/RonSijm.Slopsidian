import type { App } from "./app";
import { element, reportError } from "./dom";
import { Menu } from "./menu";

type Side = "left" | "right";
interface SideView { id: string; side: Side; panel: HTMLElement; tab: HTMLButtonElement; onPaneMenu?: (menu: Menu, isCurrent: () => boolean) => void }

export class SidebarViews {
  private readonly views = new Map<string, SideView>();
  private readonly strips = new Map<Side, HTMLElement>();
  private preferred = { left: "file-explorer", right: "outline" };
  private menu: { view: SideView; menu: Menu; current: () => boolean } | null = null;

  constructor(private readonly app: App) {
    for (const side of ["left", "right"] as const) {
      const strip = document.createElement("div");
      strip.className = "side-view-strip";
      strip.addEventListener("wheel", event => {
        if (strip.scrollWidth > strip.clientWidth && event.deltaY) {
          event.preventDefault();
          strip.scrollLeft += event.deltaY;
        }
      }, { passive: false });
      element(`${side}-view-tabs`).append(strip);
      this.strips.set(side, strip);
    }
    app.core.on("changed", () => this.update());
    app.workspace.on("layout-change", () => this.invalidateMenu());
    app.vault.on("snapshot-changed", () => this.invalidateMenu());
    app.registerLeaveGuard(() => { this.menu?.menu.hide(); });
  }

  register(id: string, label: string, side: Side, panel: HTMLElement, icon?: SVGElement, onPaneMenu?: SideView["onPaneMenu"]): () => void {
    if (this.views.has(id)) {
      throw new Error(`Duplicate sidebar view: ${id}`);
    }
    const owned = !panel.isConnected;
    panel.id ||= `core-view-${id}`;
    panel.classList.add("sidebar-view");
    panel.dataset.coreView = id;
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-label", label);
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "side-view-tab clickable-icon";
    tab.dataset.sidebarView = id;
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", panel.id);
    tab.setAttribute("aria-label", label);
    tab.title = label;
    const view: SideView = { id, side, panel, tab, onPaneMenu };
    if (onPaneMenu) {
      tab.setAttribute("aria-haspopup", "menu"); tab.setAttribute("aria-expanded", "false");
      tab.addEventListener("contextmenu", event => this.showPaneMenu(view, event));
    }
    if (icon) {
      tab.append(icon);
    } else {
      tab.textContent = label;
    }
    tab.addEventListener("click", () => this.app.core.run(() => this.show(id)).catch(reportError));
    tab.addEventListener("keydown", event => {
      if (onPaneMenu && !event.isComposing && !event.altKey && !event.ctrlKey && !event.metaKey
        && (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) {
        event.preventDefault(); this.showPaneMenu(view); return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        const views = [...this.views.values()].filter(view => view.side === side);
        const index = views.findIndex(view => view.id === id);
        const next = views[(index + (event.key === "ArrowRight" ? 1 : views.length - 1)) % views.length];
        if (next) {
          event.preventDefault();
          this.app.core.run(() => { this.show(next.id); next.tab.focus(); }).catch(reportError);
        }
      }
    });
    this.strips.get(side)!.append(tab);
    if (owned) {
      element(`${side}-core-views`).append(panel);
    }
    this.views.set(id, view);
    this.update();
    return () => {
      if (this.views.get(id) !== view) { return; }
      if (this.menu?.view === view) { this.menu.menu.hide(); }
      this.views.delete(id);
      tab.remove();
      if (owned) {
        panel.remove();
      } else {
        panel.hidden = true;
      }
      this.update();
    };
  }

  private invalidateMenu(): void { if (this.menu && !this.menu.current()) { this.menu.menu.hide(); } }

  private showPaneMenu(view: SideView, event?: MouseEvent): void {
    const vault = this.app.vault, root = vault.rootPath, vaultRoot = vault.getRoot(), workspace = this.app.workspace;
    const current = (): boolean => this.views.get(view.id) === view && this.app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot
      && this.app.workspace === workspace && !!root && workspace.layoutReady && !this.app.changingVault && !workspace.isChangingLayout && !workspace.isChangingFiles
      && !this.app.core.busy && !view.tab.disabled && view.tab.isConnected && view.panel.isConnected && !view.panel.hidden && view.panel.checkVisibility();
    if (!view.onPaneMenu || !current()) { return; }
    event?.preventDefault(); this.menu?.menu.hide();
    const menu = new Menu(); menu.dom.dataset.sidebarPaneMenu = view.id;
    const owned = this.menu = { view, menu, current };
    const cleanup = (): void => { view.tab.setAttribute("aria-expanded", "false"); if (this.menu === owned) { this.menu = null; } };
    menu.onHide(cleanup);
    try {
      menu.addSections(["pane", "action", "view", "open", "", "danger"]);
      view.onPaneMenu(menu, current);
      if (!current()) { menu.hide(); cleanup(); return; }
      view.tab.setAttribute("aria-expanded", "true");
      if (event) { menu.showAtMouseEvent(event); }
      else { const bounds = view.tab.getBoundingClientRect(); menu.showAtPosition({ x: bounds.left, y: bounds.bottom }, view.tab.ownerDocument); }
    } catch (error) { menu.hide(); cleanup(); reportError(error); }
  }

  restore(): void {
    const state = this.app.workspace.getViewOptions("sidebars");
    if (state.left !== undefined && typeof state.left !== "string" || state.right !== undefined && typeof state.right !== "string") {
      throw new Error("Saved sidebar view identifiers must be text.");
    }
    this.preferred = {
      left: typeof state.left === "string" ? state.left : this.importedCoreView("left") ? "workspace-left" : "file-explorer",
      right: typeof state.right === "string" ? state.right : this.importedCoreView("right") ? "workspace-right" : "outline",
    };
    this.update();
  }

  private importedCoreView(side: Side): boolean {
    const root = side === "left" ? this.app.workspace.leftSplit : this.app.workspace.rightSplit;
    return [["file-explorer", "file-explorer"], ["global-search", "search"], ["outline", "outline"], ["backlink", "backlink"], ["outgoing-link", "outgoing-link"], ["tag-pane", "tag"], ["footnotes", "footnotes"], ["properties", "file-properties"], ["properties", "all-properties"]].some(([owner, type]) =>
      this.app.core.isEnabled(owner) && this.app.workspace.getLeavesOfType(type).some(leaf =>
        leaf.getRoot() === root && leaf.view.getViewType() === type && leaf.parent.children[leaf.parent.currentTab] === leaf));
  }

  show(id: string): void {
    const view = this.views.get(id);
    if (!view) {
      throw new Error(`Sidebar view is unavailable: ${id}`);
    }
    this.preferred[view.side] = id;
    this.app.workspace.setViewOptions("sidebars", this.preferred);
    (view.side === "left" ? this.app.workspace.leftSplit : this.app.workspace.rightSplit).expand();
    this.update();
  }

  private update(): void {
    for (const side of ["left", "right"] as const) {
      const views = [...this.views.values()].filter(view => view.side === side);
      const current = views.find(view => view.id === this.preferred[side]) ?? views[0];
      for (const view of views) {
        const selected = view === current;
        view.panel.hidden = !selected;
        view.tab.classList.toggle("is-active", selected);
        view.tab.setAttribute("aria-selected", String(selected));
        view.tab.disabled = this.app.core.busy || !this.app.vault.rootPath;
        if (selected) {
          view.tab.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      }
      const wrapper = element(`${side}-core-views`);
      wrapper.hidden = !current || current.panel.parentElement !== wrapper;
      document.body.classList.toggle(`core-${side}-empty`, !views.length);
    }
    this.invalidateMenu();
  }
}
