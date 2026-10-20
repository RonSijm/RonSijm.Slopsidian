import { getIcon } from "./icons";

const defaultCalloutIcons: Readonly<Record<string, string>> = {
  abstract: "lucide-clipboard-list", summary: "lucide-clipboard-list", tldr: "lucide-clipboard-list",
  info: "lucide-info", todo: "lucide-circle-check",
  important: "lucide-flame", tip: "lucide-flame", hint: "lucide-flame",
  success: "lucide-check", check: "lucide-check", done: "lucide-check",
  question: "lucide-circle-help", help: "lucide-circle-help", faq: "lucide-circle-help",
  warning: "lucide-triangle-alert", caution: "lucide-triangle-alert", attention: "lucide-triangle-alert",
  failure: "lucide-x", fail: "lucide-x", missing: "lucide-x",
  danger: "lucide-zap", error: "lucide-zap", bug: "lucide-bug",
  example: "lucide-list", quote: "quote-glyph", cite: "quote-glyph",
};

/** Detached previews have no computed theme styles yet. */
export function defaultCalloutIcon(type: string | undefined): string {
  const key = type?.toLowerCase() ?? "";
  return Object.hasOwn(defaultCalloutIcons, key) ? defaultCalloutIcons[key] : "lucide-pencil";
}

// Obsidian plugins use both legacy RGB components and complete CSS colors.
// Classify the value without rewriting the plugin's custom property, so its
// stylesheet and subsequent color changes retain ownership of the actual color.
export function observeCalloutStyles(root: HTMLElement): () => void {
  let disposed = false;
  const callouts = (): HTMLElement[] => {
    const entries = [...root.querySelectorAll<HTMLElement>(".callout")];
    if (root.matches(".callout")) { entries.unshift(root); }
    return entries;
  };
  // Capture original chrome once. A postprocessor may replace an icon, title,
  // fold or body; its replacement must not acquire the renderer's lifecycle.
  const chrome = new Map(callouts().map(callout => {
    const title = callout.children[0] as HTMLElement | undefined;
    const glyph = callout.querySelector<HTMLElement>(":scope > .callout-title > [data-slopsidian-callout-icon]");
    const fold = callout.querySelector<HTMLElement>(":scope > .callout-title > [data-slopsidian-callout-fold]");
    return [callout, { title, glyph, fold, body: callout.children[1] }] as const;
  }));
  const update = (): void => {
    if (disposed) { return; }
    const view = root.ownerDocument.defaultView;
    for (const callout of callouts()) {
      const style = view?.getComputedStyle ? view.getComputedStyle(callout) : getComputedStyle(callout);
      const value = style.getPropertyValue("--callout-color").trim();
      const complete = value !== "" && (view?.CSS ?? CSS).supports("color", value);
      if (callout.hasAttribute("data-slopsidian-color-value") !== complete) {
        callout.toggleAttribute("data-slopsidian-color-value", complete);
      }
      // Only replace the host-owned glyph. Plugin-created title/icon nodes
      // keep their own DOM and lifecycle.
      const original = chrome.get(callout), { title, glyph, fold, body } = original ?? {};
      const owned = title && title.parentElement === callout && callout.children[0] === title
        && title.classList.contains("callout-title") && callout.ownerDocument === root.ownerDocument && title.ownerDocument === root.ownerDocument;
      const requested = style.getPropertyValue("--callout-icon").trim().replace(/^(["'])(.*)\1$/, "$2") || defaultCalloutIcon(callout.dataset.callout);
      if (owned && glyph && glyph.parentElement === title && glyph.ownerDocument === root.ownerDocument && glyph.classList.contains("callout-icon")
        && glyph.dataset.slopsidianCalloutIcon !== undefined
        && glyph.dataset.slopsidianCalloutIcon !== requested && /^[a-z0-9-]+$/i.test(requested)) {
        const svg = getIcon(requested);
        if (svg) { glyph.dataset.slopsidianCalloutIcon = requested; glyph.replaceChildren(svg); }
      }
      if (owned && fold && fold.parentElement === title && fold.ownerDocument === root.ownerDocument && fold.classList.contains("callout-fold")
        && fold.dataset.slopsidianCalloutFold !== undefined
        && body && callout.children[1] === body && callout.childElementCount === 2
        && callout.tagName === "DIV" && title.tagName === "DIV" && callout.classList.contains("is-collapsible")) {
        const collapsed = callout.classList.contains("is-collapsed");
        // The original host class owns the icon hook; body visibility and
        // motion belong to the captured folding controller, never this observer.
        if (fold.classList.contains("is-collapsed") !== collapsed) { fold.classList.toggle("is-collapsed", collapsed); }
      }
    }
  };
  const observer = new (root.ownerDocument.defaultView?.MutationObserver ?? MutationObserver)(update);
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "data-callout"] });
  update();
  // CM attaches a widget after its synchronous Reading render returns. Resolve
  // the attached theme/plugin override once, without observing the whole page.
  queueMicrotask(update);
  return () => { disposed = true; observer.disconnect(); chrome.clear(); };
}

