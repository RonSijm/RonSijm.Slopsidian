import type { App } from "./app";
import { getBrowserHost } from "./contracts";
import { icon } from "./icons";
import { audioFileExtensions, mediaFormats, pdfLimits, sniffMime } from "./media-policy";
import { pdfJsRenderer, type PdfRenderHandle } from "./pdf-engine";
import { Component } from "./plugin";
import { sanitizeSvg } from "./svg-sanitizer";
import type { TFile } from "./vault";

export interface DeletionPreview {
  /** Includes the selected renderer's load and the image/media/PDF readiness boundary. */
  readonly ready: Promise<void>;
  /** Stops publication immediately, then drains already-started reads and renderer cleanup. */
  dispose(): Promise<void>;
}

// Gallery contents can include large files. Queue rather than starting every byte read at once.
const pending: { start(): void; cancel(): void }[] = [];
let active = 0;
function limited(signal: AbortSignal, work: () => Promise<void>): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let started = false, finished = false;
    const remove = (): void => { const index = pending.indexOf(entry); if (index >= 0) { pending.splice(index, 1); } };
    const entry = {
      start(): void {
        if (finished) { return; }
        started = true; active++; signal.removeEventListener("abort", entry.cancel);
        Promise.resolve().then(work).then(resolve, reject).finally(() => { active--; drain(); });
      },
      cancel(): void { if (!started && !finished) { finished = true; remove(); signal.removeEventListener("abort", entry.cancel); resolve(); } },
    };
    if (signal.aborted) { resolve(); return; }
    signal.addEventListener("abort", entry.cancel, { once: true }); pending.push(entry); drain();
  });
}
function drain(): void { while (active < 4 && pending.length) { pending.shift()!.start(); } }

/** Read-only gallery rendering; destructive file operations remain in the deletion controller. */
export function createDeletionPreview(app: App, file: TFile, container: HTMLElement, current: () => boolean): DeletionPreview {
  return new OwnedDeletionPreview(app, file, container, current);
}

class OwnedDeletionPreview implements DeletionPreview {
  readonly ready: Promise<void>;
  private readonly abort = new AbortController();
  private readonly surface: HTMLDivElement;
  private readonly owner: () => boolean;
  private readonly detach: (() => void)[] = [];
  private component: Component | null = null;
  private pdf: PdfRenderHandle | null = null;
  private media: HTMLImageElement | HTMLMediaElement | null = null;
  private url: string | null = null;
  private readonly cleanupFailures: unknown[] = [];
  private retired = false;
  private disposal: Promise<void> | null = null;

  constructor(app: App, private readonly file: TFile, private readonly container: HTMLElement, current: () => boolean) {
    const vault = app.vault, registry = app.embedRegistry, creator = registry.getEmbedCreator(file), root = vault.rootPath;
    const rootNode = vault.getRoot(), adapter = vault.adapter, adapterOwner = vault.getAdapterOwner(), browser = getBrowserHost(), configDir = vault.configDir, readOnly = vault.readOnly;
    const path = file.path, name = file.name, extension = file.extension, parent = file.parent, stat = { ...file.stat };
    const document = container.ownerDocument, window = document.defaultView, anchor = container.parentElement;
    this.surface = document.createElement("div"); this.surface.className = "deletion-preview-surface";
    this.owner = () => !this.retired && !this.abort.signal.aborted && current() && app.vault === vault && app.embedRegistry === registry
      && Boolean(root) && vault.rootPath === root && vault.getRoot() === rootNode && vault.adapter === adapter && vault.getAdapterOwner() === adapterOwner
      && vault.configDir === configDir && vault.readOnly === readOnly && getBrowserHost() === browser && !app.changingVault
      && vault.getFileByPath(path) === file && file.path === path && file.name === name && file.extension === extension && file.parent === parent
      && file.stat.ctime === stat.ctime && file.stat.mtime === stat.mtime && file.stat.size === stat.size && registry.getEmbedCreator(file) === creator
      && container.ownerDocument === document && document.defaultView === window && Boolean(window) && !window?.closed
      && container.isConnected && container.parentElement === anchor && this.surface.parentElement === container;
    delete container.dataset.deletionPreviewError; delete container.dataset.deletionPreviewSanitized; delete container.dataset.deletionPreviewKind;
    container.title = name; container.replaceChildren(this.surface); this.mark("loading");
    // Publish the real task before calling a plugin creator or a provider-facing byte reader.
    this.ready = Promise.resolve().then(() => limited(this.abort.signal, async () => {
      if (!this.owner()) { this.retire(); return; }
      try {
        if (creator) {
          this.container.dataset.deletionPreviewKind = "registered";
          const owner = this.component = new Component();
          const embed = document.createElement("div"); embed.className = "deletion-preview-embed"; this.surface.replaceChildren(embed);
          const child = creator({ app, containerEl: embed, displayMode: true }, file, "");
          if (!(child instanceof Component)) { throw new Error("The registered preview did not return a Component."); }
          owner.addChild(child);
          if (!this.owner()) { this.retire(); await this.release(); return; }
          await owner.load();
        } else {
          const format = mediaFormats.get(extension.toLowerCase()), audio = audioFileExtensions.some(value => value === extension.toLowerCase());
          const kind = format?.kind ?? (audio ? "audio" : null);
          if (!kind) { this.fallback("unsupported", "No preview is available for this file type."); return; }
          this.container.dataset.deletionPreviewKind = kind;
          const bytes = await vault.readBinary(file);
          if (!this.owner()) { this.retire(); return; }
          const sniffed = sniffMime(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 5120)));
          if (kind === "pdf") {
            if (sniffed !== "application/pdf") { throw new Error("This file does not contain a PDF header."); }
            const handle = await pdfJsRenderer.open(bytes, this.surface, { signal: this.abort.signal });
            if (!this.owner()) { await handle.dispose(); this.retire(); return; }
            this.pdf = handle;
            await handle.show(1, pdfLimits.minZoom);
          } else if (kind === "raster" || kind === "svg") {
            const svg = kind === "svg" ? sanitizeSvg(bytes) : null;
            const mime = svg ? "image/svg+xml" : sniffed?.startsWith("image/") && sniffed !== "image/svg+xml" ? sniffed : format!.mime;
            if (svg?.removed.length) { this.container.dataset.deletionPreviewSanitized = svg.removed.join(", "); }
            this.url = URL.createObjectURL(new Blob([svg ? svg.markup : bytes], { type: mime }));
            const image = document.createElement("img"); image.alt = name; image.draggable = false; this.media = image; this.surface.replaceChildren(image);
            await this.decoded(image, "load", () => { image.src = this.url!; }, () => image.complete && image.naturalWidth > 0);
            if (!image.naturalWidth || !image.naturalHeight) { throw new Error("The image decoded without a usable size."); }
          } else {
            const audioMime = extension.toLowerCase() === "m4a" ? "audio/mp4" : extension.toLowerCase() === "mp3" ? "audio/mpeg" : "audio/" + extension.toLowerCase();
            const mime = kind === "audio" ? audioMime : sniffed?.startsWith("video/") ? sniffed : format!.mime;
            const media = document.createElement(kind === "audio" ? "audio" : "video");
            this.media = media; media.controls = false; media.autoplay = false; media.preload = "metadata"; media.muted = true;
            media.disableRemotePlayback = true; media.setAttribute("controlslist", "nodownload noremoteplayback"); media.setAttribute("aria-label", name);
            if (kind === "video") { const video = media as HTMLVideoElement; video.playsInline = true; video.disablePictureInPicture = true; }
            this.surface.replaceChildren(media);
            if (kind === "audio") { media.hidden = true; }
            this.url = URL.createObjectURL(new Blob([bytes], { type: mime }));
            await this.decoded(media, "loadedmetadata", () => { media.src = this.url!; }, () => media.readyState >= 1);
            if (kind === "audio") {
              const label = document.createElement("span"); label.className = "deletion-preview-summary";
              const duration = Number.isFinite(media.duration) && media.duration >= 0 ? Math.floor(media.duration) : null;
              label.textContent = "Audio" + (duration === null ? "" : " · " + Math.floor(duration / 60) + ":" + String(duration % 60).padStart(2, "0"));
              this.surface.append(icon("file-audio"), label);
            }
          }
        }
        if (!this.owner()) { this.retire(); await this.release(); return; }
        this.mark("ready");
      } catch (error) {
        const publish = this.owner();
        await this.release();
        if (publish && this.owner()) { this.fallback("error", error instanceof Error ? error.message : String(error)); }
        else { this.retire(); }
      }
    })).finally(async () => { if (this.retired) { await this.release(); } });
    for (const event of ["delete", "rename", "modify", "snapshot-changed"]) {
      const ref = vault.on(event, () => { if (!this.owner()) { return this.dispose(); } });
      this.detach.push(() => ref.emitter.offref(ref));
    }
  }

  private mark(state: string): void { if (this.surface.parentElement === this.container) { this.container.dataset.deletionPreview = state; } }
  private fallback(state: "unsupported" | "error", detail: string): void {
    if (!this.owner()) { this.retire(); return; }
    const label = this.container.ownerDocument.createElement("span"); label.className = "deletion-preview-summary";
    label.textContent = state === "unsupported" ? "No preview" : "Preview unavailable";
    this.surface.replaceChildren(icon("file"), label); this.container.title = this.file.name + " — " + detail;
    this.container.dataset.deletionPreviewError = detail; this.mark(state);
  }
  private decoded(element: HTMLImageElement | HTMLMediaElement, event: string, start: () => void, complete: () => boolean): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let done = false;
      const finish = (error?: Error): void => {
        if (done) { return; } done = true; clearTimeout(timer);
        element.removeEventListener(event, loaded); element.removeEventListener("error", failed); this.abort.signal.removeEventListener("abort", cancelled);
        error ? reject(error) : resolve();
      };
      const loaded = (): void => finish(), failed = (): void => finish(new Error("This host could not decode the preview (the file or codec may be unsupported).")), cancelled = (): void => finish();
      const timer = setTimeout(() => finish(new Error("The preview decoder did not become ready in time.")), 15000);
      element.addEventListener(event, loaded); element.addEventListener("error", failed); this.abort.signal.addEventListener("abort", cancelled, { once: true });
      if (this.abort.signal.aborted) { finish(); return; }
      try { start(); if (complete()) { finish(); } } catch (error) { finish(error instanceof Error ? error : new Error(String(error))); }
    });
  }
  private retire(): void {
    if (this.retired) { return; }
    this.retired = true; this.mark("retired"); this.abort.abort();
    for (const detach of this.detach.splice(0)) { try { detach(); } catch (error) { this.cleanupFailures.push(error); } }
    this.surface.remove();
    this.releaseMedia();
  }
  private releaseMedia(): void {
    const media = this.media; this.media = null;
    if (media) {
      for (const cleanup of [
        () => { if (media.tagName !== "IMG") { (media as HTMLMediaElement).pause(); } },
        () => media.removeAttribute("src"),
        () => { if (media.tagName !== "IMG") { (media as HTMLMediaElement).load(); } },
        () => media.remove(),
      ]) { try { cleanup(); } catch (error) { this.cleanupFailures.push(error); } }
    }
    if (this.url) { const url = this.url; this.url = null; try { URL.revokeObjectURL(url); } catch (error) { this.cleanupFailures.push(error); } }
  }
  private async release(): Promise<void> {
    this.releaseMedia();
    const pdf = this.pdf; this.pdf = null;
    const component = this.component; this.component = null;
    const results = await Promise.allSettled([pdf?.dispose(), component?.unloadAndWait()]);
    for (const result of results) { if (result.status === "rejected") { this.cleanupFailures.push(result.reason); } }
    if (this.cleanupFailures.length) { throw new AggregateError(this.cleanupFailures, "The gallery preview could not finish releasing its resources."); }
  }
  dispose(): Promise<void> {
    if (!this.disposal) { this.retire(); this.disposal = this.ready.then(() => this.release(), async error => { await this.release(); throw error; }); }
    return this.disposal;
  }
}
