/** The shared, compact in-note Find controls used by both note renderers. */
export function documentSearchButton(document: Document, name: string, label: string, icon: string, action: () => unknown): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button"; button.name = name; button.className = "clickable-icon document-search-button";
  button.title = label; button.setAttribute("aria-label", label.split("\n")[0]);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", `svg-icon lucide-${icon}`); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("viewBox", "0 0 24 24");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `lucide-icons.svg#${icon}`); svg.append(use); button.append(svg);
  // Keep the query's focus and selected text when navigating with the pointer.
  button.addEventListener("mousedown", event => event.preventDefault());
  button.addEventListener("click", event => { event.preventDefault(); action(); });
  return button;
}

export function documentSearchCount(input: HTMLInputElement, count: HTMLElement, index: number, total: number, limited = false): void {
  count.hidden = !input.value;
  count.textContent = `${index} / ${limited ? "10,000+" : total}`;
  count.setAttribute("aria-label", `${index} of ${limited ? "more than 10,000" : total} matches`);
  input.classList.toggle("mod-no-match", Boolean(input.value) && total === 0);
}

export interface DocumentSearchOption {
  label: string;
  checked?: boolean;
  disabled?: boolean;
  action: () => unknown;
}

interface DocumentSearchScope { current: () => boolean; next: () => unknown; previous: () => unknown }
const searchScopes = new WeakMap<EventTarget, DocumentSearchScope>();

/** Called before application hotkeys, so only a focused Find scope owns Mod+G. */
export function handleDocumentSearchShortcut(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing || event.altKey || !(event.key.toLowerCase() === "g" || event.code === "KeyG")) { return false; }
  const target = event.target as HTMLElement | null, platform = target?.ownerDocument?.defaultView?.navigator?.platform ?? globalThis.navigator?.platform ?? "";
  if (/Mac|iPhone|iPad/.test(platform) ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) { return false; }
  for (let node = target; node; node = node.parentElement) {
    const scope = searchScopes.get(node);
    if (!scope) { continue; }
    if (!scope.current()) { return false; }
    event.preventDefault(); event.stopPropagation();
    (event.shiftKey ? scope.previous : scope.next)();
    return true;
  }
  return false;
}

export function documentSearchShortcutScope(container: HTMLElement, current: () => boolean, next: () => unknown, previous: () => unknown): () => void {
  const scope = { current, next, previous }; searchScopes.set(container, scope);
  container.addEventListener("keydown", handleDocumentSearchShortcut);
  return () => { if (searchScopes.get(container) === scope) { searchScopes.delete(container); } container.removeEventListener("keydown", handleDocumentSearchShortcut); };
}

/** Retain extended search features without adding controls to the default toolbar. */
export function documentSearchMenu(container: HTMLElement, current: () => boolean, options: () => readonly DocumentSearchOption[]): () => void {
  let disposed = false, generation = 0, close: (() => void) | null = null;
  const show = (event: MouseEvent | KeyboardEvent): void => {
    if (disposed || !current()) { return; }
    event.preventDefault(); event.stopPropagation();
    const request = ++generation;
    void import("./menu").then(({ Menu }) => {
      if (disposed || request !== generation || !current()) { return; }
      close?.();
      const menu = new Menu(); close = () => menu.hide();
      for (const option of options()) {
        menu.addItem(item => {
          item.setTitle(option.label).setDisabled(Boolean(option.disabled));
          if (option.checked !== undefined) { item.setChecked(option.checked); }
          item.onClick(() => { if (!disposed && current() && !option.disabled) { option.action(); } });
        });
      }
      const bounds = container.getBoundingClientRect();
      const mouse = event.type === "contextmenu" && "clientX" in event && (event.clientX || event.clientY);
      menu.showAtPosition({ x: mouse ? event.clientX : bounds.left, y: mouse ? event.clientY : bounds.bottom }, container.ownerDocument);
    }).catch(error => { if (!disposed && current()) { console.error("Cannot open search options", error); } });
  };
  const contextmenu = (event: MouseEvent): void => {
    // Text fields retain their ordinary edit context menu.
    if ((event.target as Element | null)?.closest("input,textarea")) { return; }
    show(event);
  };
  const keydown = (event: KeyboardEvent): void => {
    if (!event.isComposing && (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey)) { show(event); }
  };
  container.addEventListener("contextmenu", contextmenu);
  container.addEventListener("keydown", keydown);
  return () => {
    disposed = true; generation++; close?.(); close = null;
    container.removeEventListener("contextmenu", contextmenu); container.removeEventListener("keydown", keydown);
  };
}
