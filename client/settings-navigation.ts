interface SettingsNavigation {
  refresh(): void;
  dispose(): void;
}

const installed = new WeakMap<Document, SettingsNavigation>();

/** Filter existing page names only; keep the selected page and its content intact. */
export function settingsNavigationMatches(label: string, query: string): boolean {
  const fold = (text: string): string => text.normalize("NFKD").replace(/\p{M}+/gu, "").toLocaleLowerCase();
  const words = fold(query.slice(0, 200)).trim().split(/\s+/).filter(Boolean);
  const name = fold(label);
  return words.every(word => name.includes(word));
}

export function installSettingsNavigation(doc: Document): SettingsNavigation {
  const existing = installed.get(doc);
  if (existing) { return existing; }
  const dialog = doc.querySelector<HTMLDialogElement>("#settings-dialog");
  const navigation = dialog?.querySelector<HTMLElement>(".settings-navigation");
  const input = navigation?.querySelector<HTMLInputElement>("[data-settings-nav-search]");
  const empty = navigation?.querySelector<HTMLElement>("[data-settings-nav-empty]");
  const win = doc.defaultView;
  if (!dialog || !navigation || !input || !empty || !win) { return { refresh() {}, dispose() {} }; }
  const events = new AbortController();
  let disposed = false;
  const visibleButtons = (): HTMLButtonElement[] => [...navigation.querySelectorAll<HTMLButtonElement>("[data-settings-nav-item]")].filter(button => !button.hidden && !button.disabled);
  const refresh = (): void => {
    if (disposed || navigation.ownerDocument !== doc || !navigation.isConnected) { return; }
    let matches = 0;
    for (const group of navigation.querySelectorAll<HTMLElement>("[data-settings-nav-group]")) {
      let count = 0;
      for (const button of group.querySelectorAll<HTMLButtonElement>("[data-settings-nav-item]")) {
        const matched = settingsNavigationMatches(button.getAttribute("data-settings-nav-label") ?? button.textContent ?? "", input.value);
        button.hidden = !matched;
        if (matched) { count++; }
      }
      group.hidden = count === 0;
      matches += count;
    }
    empty.hidden = matches > 0;
  };
  const clear = (): void => { input.value = ""; refresh(); };
  input.addEventListener("input", refresh, { signal: events.signal });
  input.addEventListener("keydown", event => {
    if (disposed || !dialog.open || navigation.ownerDocument !== doc || input.ownerDocument !== doc || !input.isConnected || event.isComposing || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) { return; }
    if (event.key === "Escape" && input.value) {
      event.preventDefault(); event.stopPropagation(); clear();
    } else if (event.key === "ArrowDown" || event.key === "Enter") {
      const first = visibleButtons()[0];
      if (!first) { return; }
      event.preventDefault(); event.stopPropagation(); first.focus();
      if (event.key === "Enter") { first.click(); }
    }
  }, { signal: events.signal });
  dialog.addEventListener("close", clear, { signal: events.signal });
  const observer = new win.MutationObserver(refresh);
  observer.observe(navigation, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["data-settings-nav-label"] });
  const api: SettingsNavigation = {
    refresh,
    dispose(): void {
      if (disposed) { return; }
      disposed = true; events.abort(); observer.disconnect();
      if (installed.get(doc) === api) { installed.delete(doc); }
    },
  };
  win.addEventListener("pagehide", () => api.dispose(), { once: true, signal: events.signal });
  installed.set(doc, api); refresh();
  return api;
}
