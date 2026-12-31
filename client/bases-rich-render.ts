import DOMPurify from "dompurify";
import type { App } from "./app";
import { getVaultSourceEpoch, requestJson } from "./contracts";
import { icon } from "./icons";
import { Component } from "./plugin";
import { createBaseLinkResolver } from "./bases-link-resolver";
import { sniffMime } from "./media-policy";
import { sanitizeSvg } from "./svg-sanitizer";
import { baseImageIsLocal, type BaseRichKind } from "./bases-rich-values";
import { readBaseCardImage, MAX_BASE_CARD_IMAGE_BYTES, MAX_BASE_CARD_PAGE_IMAGE_BYTES, type BaseCardBinaryImage } from "./bases-cards";

/** A real view/embedded component owns the renderer, its reads and its object URLs.
 * Formula HTML never supplies execution, styles, remote resources or event handlers. */
export class BaseRichRenderer extends Component {
  private readonly pending = new Set<Promise<void>>();
  private readonly abort = new AbortController();
  private readonly urls = new Set<string>();
  private readonly active: () => boolean;
  private readonly resolveImage: (path: string) => import("./vault").TFile | null;
  private reserved = 0;
  private slots = 0;
  private readonly queue: (() => void)[] = [];
  constructor(private readonly app: App, current: () => boolean) {
    super();
    const vault = app.vault, root = vault.rootPath, tree = vault.getRoot(), adapter = vault.adapter, owner = vault.getAdapterOwner(), epoch = getVaultSourceEpoch(), config = vault.configDir;
    const resolve = createBaseLinkResolver(vault.getFiles()); this.resolveImage = path => resolve(path, "")[0] ?? null;
    this.active = () => this.isLoaded && !this.abort.signal.aborted && current() && app.vault === vault && !app.changingVault
      && vault.rootPath === root && vault.getRoot() === tree && vault.adapter === adapter && vault.getAdapterOwner() === owner && vault.configDir === config && getVaultSourceEpoch() === epoch;
    this.register(() => { this.abort.abort(); const errors: unknown[] = []; for (const url of this.urls) { try { URL.revokeObjectURL(url); } catch (error) { errors.push(error); } } this.urls.clear(); this.drain(); if (errors.length) throw new AggregateError(errors, "Formula image resources could not be released."); });
  }
  render(container: HTMLElement, value: { type: BaseRichKind; data: string }, open: (link: string) => void, current: () => boolean, interactive = current): void {
    container.dataset.basesRich = value.type;
    const document = container.ownerDocument, window = document.defaultView;
    if (value.type === "icon") { container.append(icon(value.data.replace(/^lucide-/, ""))); container.setAttribute("aria-label", value.data || "Icon"); return; }
    if (value.type === "html") {
      const fragment = DOMPurify.sanitize(value.data, { RETURN_DOM_FRAGMENT: true, USE_PROFILES: { html: true },
        FORBID_TAGS: ["style", "script", "iframe", "object", "embed", "form", "button", "textarea", "select", "audio", "video", "base", "link", "meta", "img", "svg", "math"],
        FORBID_ATTR: ["style", "src", "srcset", "srcdoc", "autofocus", "id", "name", "target", "download"] });
      for (const input of fragment.querySelectorAll("input")) { if (input.type === "checkbox") input.disabled = true; else input.remove(); }
      for (const link of fragment.querySelectorAll("a")) {
        const href = link.getAttribute("href"); link.removeAttribute("href");
        if (!href || /^(?:(?!https?:)[a-z][a-z\d+.-]*:|\/\/|\\\\)/i.test(href.trim())) continue;
        link.setAttribute("role", "link"); link.tabIndex = 0; link.dataset.basesLink = href;
        const follow = (event: Event): void => { event.preventDefault(); if (this.active() && current() && interactive() && container.ownerDocument === document && document.defaultView === window && !window?.closed && container.contains(link)) open(href); };
        link.addEventListener("click", follow); link.addEventListener("keydown", event => { if (event.key === "Enter") follow(event); });
      }
      container.append(fragment); container.dataset.basesRichState = "ready"; return;
    }
    let parent: HTMLElement | null | undefined;
    const live = (): boolean => { parent ??= container.parentElement; return this.active() && current() && container.isConnected && container.ownerDocument === document && document.defaultView === window && !window?.closed && container.parentElement === parent; };
    const fail = (message: string): void => { if (!live()) return; container.textContent = "Image unavailable"; container.title = message; container.dataset.basesRichState = "error"; };
    container.dataset.basesRichState = "loading";
    if (!baseImageIsLocal(value.data)) { container.textContent = "External image"; container.title = "External and filesystem image URLs are retained as values and are not fetched by formula cells."; container.dataset.basesRichState = "unsupported"; return; }
    const destination = this.resolveImage(value.data);
    if (!destination || !/^(?:bmp|png|jpe?g|gif|svg|webp|avif)$/i.test(destination.extension)) { container.textContent = "Image unavailable"; container.title = "The vault image was not found or has an unsupported extension."; container.dataset.basesRichState = "error"; return; }
    const path = destination.path, stat = { ...destination.stat }, root = this.app.vault.rootPath ?? "";
    const owned = (): boolean => live() && this.app.vault.getFileByPath(path) === destination && destination.path === path && destination.stat.size === stat.size && destination.stat.mtime === stat.mtime && destination.stat.ctime === stat.ctime;
    if (!Number.isSafeInteger(stat.size) || stat.size <= 0 || stat.size > MAX_BASE_CARD_IMAGE_BYTES || this.reserved + stat.size > MAX_BASE_CARD_PAGE_IMAGE_BYTES) { container.textContent = "Image unavailable"; container.title = "Formula images support 4 MiB each and 16 MiB per render."; container.dataset.basesRichState = "error"; return; }
    this.reserved += stat.size; container.dataset.basesRichFile = path;
    const task = new Promise<void>(resolve => { this.queue.push(() => {
      if (!owned()) { resolve(); return; } this.slots++;
      void (async () => {
        const bytes = await readBaseCardImage({ path, extension: destination.extension, stat }, root, () => this.app.vault.getFileInfo(destination), () => requestJson<BaseCardBinaryImage>("/api/binary?" + new URLSearchParams({ root, path })), owned);
        if (!owned()) return;
        if (bytes.byteLength !== stat.size) throw new Error("The image changed while loading.");
        const svg = destination.extension.toLowerCase() === "svg" ? sanitizeSvg(bytes) : null;
        const mime = svg ? "image/svg+xml" : sniffMime(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 5120)));
        if (!mime || !/^image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml)$/.test(mime)) throw new Error("The file does not contain a supported image.");
        const url = URL.createObjectURL(new Blob([svg ? svg.markup : bytes], { type: mime })); this.urls.add(url);
        const image = document.createElement("img"); image.alt = path; image.draggable = false; image.style.maxWidth = "100%"; image.style.maxHeight = "120px"; image.style.objectFit = "contain";
        await new Promise<void>((complete, reject) => {
          let settled = false;
          const finish = (error?: Error): void => { if (settled) return; settled = true; clearTimeout(timer); this.abort.signal.removeEventListener("abort", cancel); image.onload = null; image.onerror = null; error ? reject(error) : complete(); };
          const cancel = (): void => { image.removeAttribute("src"); finish(); };
          const timer = setTimeout(() => finish(new Error("This host could not decode the formula image in time.")), 15000);
          this.abort.signal.addEventListener("abort", cancel, { once: true }); image.onload = () => finish(); image.onerror = () => finish(new Error("This host could not decode the formula image."));
          if (!owned()) cancel(); else { image.src = url; container.replaceChildren(image); }
        });
        if (owned()) container.dataset.basesRichState = "ready";
        else { image.removeAttribute("src"); image.remove(); if (this.urls.delete(url)) URL.revokeObjectURL(url); }
      })().catch(error => fail(error instanceof Error ? error.message : String(error))).finally(() => { this.slots--; resolve(); this.drain(); });
    }); });
    this.pending.add(task); void task.finally(() => this.pending.delete(task)); queueMicrotask(() => this.drain());
  }
  private drain(): void { while (this.queue.length && (this.abort.signal.aborted || this.slots < 4)) this.queue.shift()!(); }
  async whenReady(): Promise<void> { await Promise.all([...this.pending]); }
  override async onunload(): Promise<void> { await this.whenReady(); }
}
