import type { App } from "./app";
import { fileTreeEditableTarget, fileTreeKeyAction, fileTreeTypeaheadKey, FileTreeTypeahead } from "./file-tree-keyboard";
import { TAbstractFile, TFolder } from "./vault";

interface Row { element: HTMLElement; file: TAbstractFile; path: string; label: string; level: number; expanded?: boolean; }

/** Focus and keyboard semantics over the existing Razor rows; ordinary opening stays with its producer. */
export class SidebarTreeKeyboard {
  private readonly typeahead = new FileTreeTypeahead<TAbstractFile>();
  private readonly written = new Map<HTMLElement, Map<string, string | null>>();
  private focused: { path: string; file: TAbstractFile } | null = null;
  private focusedElement: HTMLElement | null = null;
  private ownsFocus = false;
  private stamp: (() => boolean) | null = null;
  private paused = false;

  constructor(private readonly app: App, private readonly tree: HTMLElement, private readonly current: () => boolean) {
    const doc = tree.ownerDocument;
    tree.addEventListener("keydown", event => this.key(event), true);
    doc.addEventListener("focusin", event => {
      if (!this.usable()) { this.ownsFocus = false; this.typeahead.reset(); return; }
      const row = this.rows().find(row => row.element === event.target);
      if (!row) { this.ownsFocus = false; this.typeahead.reset(); return; }
      if (this.focused?.file !== row.file || this.focused?.path !== row.path) this.typeahead.reset();
      this.remember(row); this.ownsFocus = true; this.roving(this.rows());
    });
    tree.addEventListener("focusout", event => {
      if (event.relatedTarget ? !tree.contains(event.relatedTarget as Node) : (event.target as Node | null)?.isConnected) { this.ownsFocus = false; this.typeahead.reset(); }
    });
    doc.addEventListener("pointerdown", event => { if (!tree.contains(event.target as Node)) { this.ownsFocus = false; this.typeahead.reset(); } }, true);
    doc.defaultView?.addEventListener("blur", () => { this.ownsFocus = false; this.typeahead.reset(); });
    tree.addEventListener("compositionstart", () => this.typeahead.reset());
  }

  pause(): void { this.paused = true; this.release(); }
  resume(): void { this.paused = false; this.sync(); }
  reset(): void { this.release(); this.stamp = null; this.focused = null; this.focusedElement = null; }
  private usable(): boolean { return !this.paused && this.current() && this.tree.isConnected && this.tree.checkVisibility() && Boolean(this.stamp?.()); }
  private remember(row: Row): void { this.focused = { path: row.path, file: row.file }; this.focusedElement = row.element; }

  private write(element: HTMLElement, name: string, value: string | null): void {
    let attributes = this.written.get(element); if (!attributes) { attributes = new Map(); this.written.set(element, attributes); }
    if (!attributes.has(name)) attributes.set(name, element.getAttribute(name));
    if (element.getAttribute(name) !== value) { if (value === null) element.removeAttribute(name); else element.setAttribute(name, value); }
  }
  private restore(element: HTMLElement, attributes: Map<string, string | null>): void {
    for (const [name, value] of attributes) if (value === null) element.removeAttribute(name); else element.setAttribute(name, value);
  }
  private release(): void { for (const [element, attributes] of this.written) this.restore(element, attributes); this.written.clear(); this.ownsFocus = false; this.typeahead.reset(); }

  private rows(): Row[] {
    return [...this.tree.querySelectorAll<HTMLElement>("button[data-note-path],summary.nav-folder-title")].flatMap(element => {
      if (!element.checkVisibility() || (element as HTMLButtonElement).disabled) return [];
      const path = element.dataset.notePath ?? element.parentElement?.dataset.folderPath ?? "", file = this.app.vault.getAbstractFileByPath(path);
      if (!file || file instanceof TFolder && file.isRoot()) return [];
      let level = 1, parent = element.parentElement;
      while (parent && parent !== this.tree) { if (parent.classList.contains("nav-folder-children")) level++; parent = parent.parentElement; }
      return [{ element, file, path, level, label: element.querySelector("span")?.textContent ?? file.name,
        ...(element.tagName === "SUMMARY" && file instanceof TFolder && file.children.length ? { expanded: (element.parentElement as HTMLDetailsElement).open } : {}) }];
    });
  }

  private roving(rows: Row[]): Row | undefined {
    const active = rows.find(row => row.element === this.tree.ownerDocument.activeElement);
    let selected = active ?? rows.find(row => row.path === this.focused?.path && row.file === this.focused.file);
    if (!selected && this.focused) {
      let parent = this.focused.path;
      while (!selected && parent.includes("/")) { parent = parent.slice(0, parent.lastIndexOf("/")); selected = rows.find(row => row.path === parent && row.file instanceof TFolder); }
    }
    selected ??= rows[0]; if (selected) this.remember(selected);
    this.write(this.tree, "tabindex", rows.length ? "-1" : "0");
    for (const row of rows) this.write(row.element, "tabindex", row === selected ? "0" : "-1");
    return selected;
  }

  sync(): void {
    if (this.paused) return;
    if (!this.current() || !this.tree.isConnected || !this.tree.checkVisibility()) { this.release(); return; }
    if (!this.stamp?.()) {
      this.reset();
      const vault = this.app.vault, root = vault.rootPath, node = vault.getRoot(), adapter = vault.adapter, doc = this.tree.ownerDocument,
        win = doc.defaultView, plugin = this.app.core.getPluginById("file-explorer");
      this.stamp = () => this.app.vault === vault && vault.rootPath === root && vault.getRoot() === node && vault.adapter === adapter
        && this.tree.ownerDocument === doc && doc.defaultView === win && Boolean(win) && !win?.closed && this.app.core.getPluginById("file-explorer") === plugin;
    }
    if (!this.usable()) return;
    if (this.focused) {
      const { file, path } = this.focused, current = this.app.vault.getAbstractFileByPath(file.path);
      if (current === file && file.path !== path) { this.focused = { path: file.path, file }; this.typeahead.reset(); }
      else if (current && current !== file) { this.focused = null; this.focusedElement = null; this.ownsFocus = false; this.typeahead.reset(); }
    }
    const rows = this.rows(), elements = new Set(rows.map(row => row.element));
    for (const [element, attributes] of this.written) if (element !== this.tree && !elements.has(element)) { this.restore(element, attributes); this.written.delete(element); }
    this.write(this.tree, "role", "tree"); this.write(this.tree, "aria-multiselectable", "false");
    const groups = new Map<string, Row[]>();
    for (const row of rows) {
      const parent = row.path.includes("/") ? row.path.slice(0, row.path.lastIndexOf("/")) : "";
      const siblings = groups.get(parent) ?? []; siblings.push(row); groups.set(parent, siblings);
    }
    for (const siblings of groups.values()) for (let index = 0; index < siblings.length; index++) {
      const row = siblings[index];
      this.write(row.element, "role", "treeitem"); this.write(row.element, "aria-level", String(row.level));
      this.write(row.element, "aria-setsize", String(siblings.length)); this.write(row.element, "aria-posinset", String(index + 1));
      this.write(row.element, "aria-selected", String(row.element.classList.contains("is-active")));
      this.write(row.element, "aria-expanded", row.expanded === undefined ? null : String(row.expanded));
    }
    const active = this.tree.ownerDocument.activeElement, restore = this.ownsFocus && (this.tree.contains(active) || active === this.tree.ownerDocument.body && !this.focusedElement?.isConnected);
    const selected = this.roving(rows);
    if (restore && selected && selected.element !== active) selected.element.focus({ preventScroll: true });
  }

  private focus(row: Row): void { this.remember(row); row.element.focus(); this.roving(this.rows()); row.element.scrollIntoView({ block: "nearest", inline: "nearest" }); }
  private key(event: KeyboardEvent): void {
    if (!this.usable() || event.defaultPrevented || event.altKey || event.isComposing || event.keyCode === 229 || fileTreeEditableTarget(event.target)) { this.typeahead.reset(); return; }
    const rows = this.rows(), row = rows.find(row => row.element === event.target);
    if (fileTreeTypeaheadKey(event)) {
      const found = this.typeahead.search(event.key, rows, row?.path ?? null); event.preventDefault(); event.stopImmediatePropagation();
      if (found) { const target = rows.find(row => row.file === found.file && row.path === found.path); if (target) { this.focus(target); } }
      return;
    }
    this.typeahead.reset();
    if (event.ctrlKey || event.metaKey) return;
    if (row && (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey)) {
      event.preventDefault(); event.stopImmediatePropagation(); const box = row.element.getBoundingClientRect();
      this.app.fileManager.openContextMenu(row.path, new MouseEvent("contextmenu", { clientX: box.left, clientY: box.bottom })); return;
    }
    const action = fileTreeKeyAction(rows, row?.path ?? null, event.key); if (!action) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (action.action === "focus") { const target = rows.find(row => row.path === action.path); if (target) this.focus(target); }
    else if (row && (action.action === "expand" || action.action === "collapse")) { (row.element.parentElement as HTMLDetailsElement).open = action.action === "expand"; this.sync(); }
  }
}
