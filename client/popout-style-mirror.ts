export interface MirroredPopoutStyle {
  readonly source: object;
  readonly kind: "link" | "style";
  readonly content: string;
  readonly attributes?: Readonly<Record<string, string>>;
  readonly disabled?: boolean;
}

const STYLE_ATTRIBUTES = ["media", "type", "title", "nonce"] as const;
const LINK_ATTRIBUTES = ["rel", ...STYLE_ATTRIBUTES, "integrity", "crossorigin", "referrerpolicy"] as const;
const desiredDisabled = new WeakMap<HTMLElement, boolean>();

/** Preserve applicability and resource restrictions, including CSSOM-only disabled state. */
export function popoutStyleMetadata(source: HTMLElement): Pick<MirroredPopoutStyle, "attributes" | "disabled"> {
  const attributes: Record<string, string> = {};
  for (const name of source.localName === "link" ? LINK_ATTRIBUTES : STYLE_ATTRIBUTES) {
    const value = name === "nonce" ? (source as HTMLStyleElement).nonce || source.getAttribute(name) : source.getAttribute(name);
    if (value !== null) { attributes[name] = value; }
  }
  const sheet = source as HTMLStyleElement | HTMLLinkElement;
  return { attributes, disabled: Boolean(sheet.disabled || sheet.sheet?.disabled) };
}

function applyDisabled(node: HTMLElement): void {
  const value = desiredDisabled.get(node);
  if (value === undefined) { return; }
  const element = node as HTMLStyleElement | HTMLLinkElement;
  if (element.disabled !== value) { element.disabled = value; }
  if (element.sheet && element.sheet.disabled !== value) { element.sheet.disabled = value; }
}

/** Keep loaded links attached while unrelated inline styles change. */
export function mirrorPopoutStyles(document: Document, anchor: HTMLElement, styles: readonly MirroredPopoutStyle[], previous: ReadonlyMap<object, HTMLElement>): Map<object, HTMLElement> {
  const matches = (node: HTMLElement | undefined, style: MirroredPopoutStyle): node is HTMLElement => Boolean(node && node.ownerDocument === document
    && node.localName === style.kind && (style.kind !== "link" || (node as HTMLLinkElement).href === style.content));
  const reserved = new Set(styles.map(style => { const node = previous.get(style.source); return matches(node, style) ? node : undefined; }).filter((node): node is HTMLElement => Boolean(node)));
  const pool = [...new Set(previous.values())], used = new Set<HTMLElement>(), nextCopies = new Map<object, HTMLElement>(), desired: HTMLElement[] = [];
  for (const style of styles) {
    let node = previous.get(style.source);
    if (!matches(node, style) || used.has(node)) {
      node = style.kind === "link" ? pool.find(candidate => !used.has(candidate) && !reserved.has(candidate) && matches(candidate, style)) : undefined;
    }
    if (!node) {
      node = document.createElement(style.kind);
      node.setAttribute("data-slopsidian-mirror", "");
      const created = node;
      created.addEventListener("load", () => { if (created.ownerDocument === document && created.parentNode === document.head) { applyDisabled(created); } });
    }
    for (const name of style.kind === "link" ? LINK_ATTRIBUTES : STYLE_ATTRIBUTES) {
      const value = style.attributes?.[name] ?? (name === "rel" ? "stylesheet" : null);
      if (value === null) { if (node.hasAttribute(name)) { node.removeAttribute(name); } }
      else if (node.getAttribute(name) !== value) { node.setAttribute(name, value); }
    }
    desiredDisabled.set(node, style.disabled ?? false); applyDisabled(node);
    if (style.kind === "link" && (node as HTMLLinkElement).href !== style.content) { (node as HTMLLinkElement).href = style.content; }
    if (style.kind === "style" && node.textContent !== style.content) { node.textContent = style.content; }
    used.add(node); nextCopies.set(style.source, node); desired.push(node);
  }
  // Remove obsolete siblings before ordering the survivors: moving a loaded
  // link around a deleted inline style would unnecessarily reload its sheet.
  for (const node of pool) { if (node.ownerDocument === document && !used.has(node)) { desiredDisabled.delete(node); node.remove(); } }
  let following: ChildNode = anchor;
  for (let index = desired.length - 1; index >= 0; index--) {
    const node = desired[index];
    if (node.parentNode !== document.head || node.nextSibling !== following) { document.head.insertBefore(node, following); }
    following = node;
  }
  for (const node of desired) { applyDisabled(node); }
  return nextCopies;
}

export class PopoutStyleError extends Error {
  constructor(readonly reason: "closed" | "failed" | "timeout") { super(reason === "closed" ? "The separate window closed while styles were loading." : "The separate window's styles could not be loaded."); this.name = "PopoutStyleError"; }
}

/** Wait for the current active links, retiring listeners on replacement, completion or close. */
export function waitForPopoutStyles(options: {
  links(): readonly HTMLLinkElement[];
  closed(): boolean;
  subscribe(listener: () => void): () => void;
  window: Pick<Window, "matchMedia" | "setTimeout" | "clearTimeout">;
  timeoutMs?: number;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false, unsubscribe: (() => void) | undefined, timer: number | undefined;
    const cleanups: (() => void)[] = [], failed = new WeakSet<HTMLLinkElement>();
    const cleanupLinks = (): void => { cleanups.splice(0).forEach(cleanup => cleanup()); };
    const finish = (error?: PopoutStyleError): void => { if (done) { return; } done = true; cleanupLinks(); unsubscribe?.(); if (timer !== undefined) { options.window.clearTimeout(timer); } error ? reject(error) : resolve(); };
    const active = (link: HTMLLinkElement): boolean => !link.disabled && !link.sheet?.disabled && (!link.media || options.window.matchMedia(link.media).matches);
    const check = (): void => {
      if (done) { return; }
      cleanupLinks();
      if (options.closed()) { finish(new PopoutStyleError("closed")); return; }
      const current = options.links();
      for (const link of current) {
        if (!link.media) { continue; }
        const media = options.window.matchMedia(link.media);
        media.addEventListener("change", check);
        cleanups.push(() => media.removeEventListener("change", check));
      }
      const links = current.filter(active);
      if (links.some(link => failed.has(link) && !link.sheet)) { finish(new PopoutStyleError("failed")); return; }
      const pending = links.filter(link => !link.isConnected || !link.sheet);
      if (!pending.length) { finish(); return; }
      for (const link of pending) {
        const error = (): void => { failed.add(link); check(); };
        link.addEventListener("load", check); link.addEventListener("error", error);
        cleanups.push(() => { link.removeEventListener("load", check); link.removeEventListener("error", error); });
      }
    };
    timer = options.window.setTimeout(() => finish(new PopoutStyleError("timeout")), options.timeoutMs ?? 5000);
    unsubscribe = options.subscribe(check);
    check();
  });
}
