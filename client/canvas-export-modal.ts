import type { App } from "./app";
import { Modal } from "./ui";
import { canvasExportFilename, canvasJpegQuality, canvasWebpQuality, rasterizeCanvasExport, serializeCanvasExport, type CanvasExportFrame, type CanvasExportSettings, type CanvasExportSvg } from "./canvas-export";
import { prepareCanvasLocalContent, type CanvasExportSource, type CanvasLocalContentReview } from "./canvas-local-content-export";

export class CanvasExportModal extends Modal {
  private readonly format = document.createElement("select");
  private readonly scopeChoice = document.createElement("select");
  private readonly background = document.createElement("select");
  private readonly width = document.createElement("input");
  private readonly height = document.createElement("input");
  private readonly localContent = document.createElement("input");
  private readonly groupBackgrounds = document.createElement("input");
  private readonly formattedMarkdown = document.createElement("input");
  private readonly jpegQuality = document.createElement("input");
  private readonly jpegQualityLabel = document.createElement("label");
  private readonly webpQuality = document.createElement("input");
  private readonly webpQualityLabel = document.createElement("label");
  private readonly sources = document.createElement("ul");
  private readonly markdownSources = document.createElement("ul");
  private readonly preview = document.createElement("img");
  private readonly status = document.createElement("p");
  private readonly detailStatus = document.createElement("p");
  private readonly error = document.createElement("p");
  private readonly action = document.createElement("button");
  private readonly downloads = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly refs: ReturnType<App["core"]["on"]>[] = [];
  private previewUrl: string | null = null;
  private preparation: AbortController | null = null;
  private revision = 0;
  private stale = false;
  private prepared: { svg: CanvasExportSvg; blob: Blob; format: "svg" | "png" | "jpeg" | "webp"; quality?: number } | null = null;
  private localReview: CanvasLocalContentReview | null = null;

  constructor(app: App, readonly frame: CanvasExportFrame, private readonly authority: { current(): boolean; closed(): void; source?: CanvasExportSource }, initialFormat: "svg" | "png" = "svg") {
    super(app); this.setTitle("Export as image"); this.modalEl.dataset.canvasExport = "";
    const scroll = document.createElement("div"), help = document.createElement("p"), choices = document.createElement("div"), dimensions = document.createElement("div"), actions = document.createElement("div"), cancel = document.createElement("button");
    scroll.className = "canvas-export-scroll"; scroll.dataset.canvasExportScroll = "";
    help.className = "canvas-export-help"; help.textContent = "Export “" + frame.title + "”, including unsaved edits. Your Canvas and notes won’t be saved.";
    choices.className = "canvas-export-choices"; dimensions.className = "canvas-export-dimensions"; actions.className = "canvas-export-actions";
    const select = (control: HTMLSelectElement, key: string, title: string, values: readonly (readonly [string, string])[]): void => {
      control.dataset["canvasExport" + key] = ""; control.setAttribute("aria-label", title);
      for (const [value, label] of values) { const option = document.createElement("option"); option.value = value; option.textContent = label; if (value === "selection" && !frame.selection.length) { option.disabled = true; } control.append(option); }
      const label = document.createElement("label"); label.append(title + " ", control); choices.append(label);
    };
    select(this.format, "Format", "Image format", [["svg", "SVG"], ["png", "PNG"], ["jpeg", "JPEG (.jpg)"], ["webp", "WebP"]]);
    if (initialFormat !== "svg" && initialFormat !== "png") { throw new Error("Choose SVG or PNG as the initial Canvas image format."); }
    this.format.value = initialFormat;
    select(this.scopeChoice, "Scope", "Captured cards", [["whole", "Whole Canvas"], ["selection", "Selected cards"]]);
    select(this.background, "Background", "Image background", [["white", "White"], ["dark", "Dark"], ["transparent", "Transparent"]]);
    this.jpegQuality.type = "number"; this.jpegQuality.min = "10"; this.jpegQuality.max = "100"; this.jpegQuality.step = "1"; this.jpegQuality.value = "90"; this.jpegQuality.dataset.canvasExportJpegQuality = ""; this.jpegQuality.setAttribute("aria-label", "JPEG quality percentage");
    this.jpegQualityLabel.className = "canvas-export-jpeg-quality"; this.jpegQualityLabel.dataset.canvasExportJpegQualityLabel = ""; this.jpegQualityLabel.append("JPEG quality (10–100%) ", this.jpegQuality); this.jpegQualityLabel.hidden = true; this.jpegQuality.disabled = true;
    this.webpQuality.type = "number"; this.webpQuality.min = "10"; this.webpQuality.max = "100"; this.webpQuality.step = "1"; this.webpQuality.value = "90"; this.webpQuality.dataset.canvasExportWebpQuality = ""; this.webpQuality.setAttribute("aria-label", "WebP quality percentage");
    this.webpQualityLabel.className = "canvas-export-jpeg-quality"; this.webpQualityLabel.dataset.canvasExportWebpQualityLabel = ""; this.webpQualityLabel.append("WebP quality (10–100%) ", this.webpQuality); this.webpQualityLabel.hidden = true; this.webpQuality.disabled = true;
    for (const [control, key, title, value] of [[this.width, "Width", "Image width", "1000"], [this.height, "Height", "Image height", "700"]] as const) {
      control.type = "number"; control.min = "64"; control.max = "4096"; control.step = "1"; control.value = value; control.dataset["canvasExport" + key] = ""; control.setAttribute("aria-label", title);
      const label = document.createElement("label"); label.append(title + " ", control); dimensions.append(label);
    }
    const options = document.createElement("details"), optionTitle = document.createElement("summary"), optionHelp = document.createElement("p");
    options.className = "canvas-export-options"; options.dataset.canvasExportOptions = ""; optionTitle.textContent = "Content options"; optionTitle.dataset.canvasExportOptionsToggle = "";
    optionHelp.textContent = "Linked files and group backgrounds use placeholders by default. Local notes can include unsaved edits. Websites and remote content are excluded.";
    options.append(optionTitle, optionHelp);
    for (const [control, key, title] of [[this.localContent, "LocalContent", "Include local note text and static local images"], [this.groupBackgrounds, "GroupBackgrounds", "Include static local group backgrounds"], [this.formattedMarkdown, "FormattedMarkdown", "Format supported Markdown"]] as const) {
      control.type = "checkbox"; control.dataset["canvasExport" + key] = ""; control.setAttribute("aria-label", title); control.disabled = control !== this.formattedMarkdown && !authority.source;
      const label = document.createElement("label"); label.className = "canvas-export-local-choice"; label.append(control, " " + title); options.append(label);
    }
    const details = document.createElement("details"), detailTitle = document.createElement("summary"), limits = document.createElement("p"), contentHelp = document.createElement("p"), provenance = document.createElement("p");
    details.className = "canvas-export-details"; details.dataset.canvasExportDetails = ""; detailTitle.textContent = "Export details"; detailTitle.dataset.canvasExportDetailsToggle = "";
    limits.textContent = "Images can be 64–4,096 pixels per side, up to 16 megapixels and 8 MiB. JPEG needs a white or dark background. JPEG and WebP use lossy compression; the preview shows the prepared image.";
    contentHelp.textContent = "Supported local content: Markdown notes and PNG, JPEG or WebP images. Text and images fit within card boundaries. Unsupported content keeps a placeholder; inclusions, omissions and formatting fallbacks are listed when those options are enabled. Selecting a group does not include its contained cards.";
    provenance.textContent = "Captured " + frame.capturedAt + " · " + frame.nodes.length + " cards · " + frame.selection.length + " selected";
    this.detailStatus.dataset.canvasExportDetailStatus = ""; details.append(detailTitle, limits, contentHelp, provenance, this.detailStatus);
    this.sources.dataset.canvasExportSources = ""; this.sources.className = "canvas-export-sources"; this.sources.setAttribute("aria-label", "Included and omitted local file cards and group backgrounds"); this.sources.hidden = true;
    this.markdownSources.dataset.canvasExportMarkdownSources = ""; this.markdownSources.className = "canvas-export-sources canvas-export-markdown-sources"; this.markdownSources.setAttribute("aria-label", "Formatted Markdown and literal fallback review"); this.markdownSources.hidden = true;
    this.preview.dataset.canvasExportPreview = ""; this.preview.className = "canvas-export-preview"; this.preview.alt = "Canvas image preview"; this.preview.draggable = false; this.preview.hidden = true;
    this.status.dataset.canvasExportStatus = ""; this.status.setAttribute("role", "status"); this.error.dataset.canvasExportError = ""; this.error.className = "plugin-error"; this.error.setAttribute("role", "alert");
    this.action.type = cancel.type = "button"; this.action.dataset.canvasExportDownload = ""; this.action.className = "mod-cta"; this.action.disabled = true; cancel.dataset.canvasExportCancel = ""; cancel.textContent = "Cancel";
    this.action.addEventListener("click", () => { void this.download(); }); cancel.addEventListener("click", () => this.close());
    for (const control of [this.format, this.scopeChoice, this.background, this.width, this.height, this.localContent, this.groupBackgrounds, this.formattedMarkdown, this.jpegQuality, this.webpQuality]) { control.addEventListener("change", () => { void this.prepare(); }); }
    actions.append(cancel, this.action); scroll.append(help, choices, dimensions, this.jpegQualityLabel, this.webpQualityLabel, this.preview, options, this.sources, this.markdownSources, details); this.contentEl.append(scroll, this.status, this.error, actions);
  }
  override onOpen(): void {
    this.refs.push(this.app.core.on("changed", () => { if (!this.authority.current()) { this.invalidate(); } }));
    void this.prepare();
  }
  invalidate(message = "The Canvas changed. Close this review and export its current cards again."): void {
    if (this.stale) { return; } this.stale = true; this.retire(); this.action.disabled = true; this.status.textContent = "This captured review is stale."; this.error.textContent = message;
  }
  private owns(revision: number): boolean { return this.isOpen && this.containerEl.isConnected && !this.stale && revision === this.revision && this.authority.current(); }
  private async prepare(): Promise<void> {
    if (!this.isOpen || this.stale) { return; } this.retire(); const revision = this.revision;
    this.action.disabled = true; this.action.textContent = this.format.value === "webp" ? "Download WebP" : this.format.value === "jpeg" ? "Download JPEG" : this.format.value === "png" ? "Download PNG" : "Download SVG"; this.error.textContent = ""; this.status.textContent = "Preparing captured Canvas…";
    this.jpegQualityLabel.hidden = this.format.value !== "jpeg"; this.jpegQuality.disabled = this.jpegQualityLabel.hidden;
    this.webpQualityLabel.hidden = this.format.value !== "webp"; this.webpQuality.disabled = this.webpQualityLabel.hidden;
    if (!this.owns(revision)) { this.invalidate(); return; }
    try {
      const controller = this.preparation = new AbortController();
      const settings: CanvasExportSettings = { scope: this.scopeChoice.value as CanvasExportSettings["scope"], background: this.background.value as CanvasExportSettings["background"], width: this.width.value.trim() ? Number(this.width.value) : NaN, height: this.height.value.trim() ? Number(this.height.value) : NaN, ...(this.localContent.checked ? { localContent: true } : {}), ...(this.groupBackgrounds.checked ? { groupBackgrounds: true } : {}), ...(this.formattedMarkdown.checked ? { formattedMarkdown: true } : {}) };
      const format = this.format.value;
      if (format !== "svg" && format !== "png" && format !== "jpeg" && format !== "webp") { throw new Error("Choose SVG, PNG, JPEG or WebP."); }
      const qualityInput = format === "webp" ? this.webpQuality : this.jpegQuality;
      const quality = format === "jpeg" || format === "webp" ? qualityInput.value.trim() ? Number(qualityInput.value) : NaN : undefined;
      if (format === "jpeg") { canvasJpegQuality(quality!); if (settings.background === "transparent") { throw new Error("JPEG has no transparency. Explicitly choose White or Dark background before preparing JPEG."); } }
      if (format === "webp") { canvasWebpQuality(quality!); }
      if (settings.localContent || settings.groupBackgrounds) {
        if (!this.authority.source) { throw new Error("Local content needs its current Canvas source owner."); }
        this.status.textContent = "Preparing included local content…";
        const review = await prepareCanvasLocalContent(this.app, this.frame, settings, this.authority.source, { signal: controller.signal, current: () => this.owns(revision) });
        if (!this.owns(revision)) { review.dispose(); return; } this.localReview = review;
        this.sources.hidden = false;
        for (const text of review.rows) { const row = document.createElement("li"); row.textContent = text; this.sources.append(row); }
        if (!review.rows.length) { const row = document.createElement("li"); row.textContent = "This scope has no opted-in file cards or group backgrounds. Websites remain excluded."; this.sources.append(row); }
      }
      const localReview = this.localReview, svg = serializeCanvasExport(this.frame, settings, localReview?.content);
      if (svg.markdown) { this.markdownSources.hidden = false; for (const text of svg.markdown.rows) { const row = document.createElement("li"); row.textContent = text; this.markdownSources.append(row); } }
      this.preview.alt = settings.groupBackgrounds ? "Canvas cards with reviewed local group backgrounds image preview" : settings.formattedMarkdown ? "Canvas cards with supported Markdown formatting image preview" : "Literal Canvas cards and connections image preview";
      if (localReview) { await localReview.verify(); } if (!this.owns(revision)) { return; }
      const svgBlob = new Blob([svg.text], { type: "image/svg+xml;charset=utf-8" });
      const summary = `${svg.cards} cards · ${svg.edges} connections · ${svg.width} × ${svg.height} pixels · ${svg.bytes} SVG UTF-8 bytes · ${svg.clippedCards} cards with clipped text` + (svg.localContent ? ` · Included ${svg.localContent.notes} note cards / ${svg.localContent.images} images · Omitted ${svg.localContent.omitted} file cards (reasons above)` : " · Literal file placeholders") + (svg.groupBackgrounds ? ` · Included ${svg.groupBackgrounds.images} group backgrounds / omitted ${svg.groupBackgrounds.omitted} (styles and reasons above)` : "") + (svg.markdown ? ` · ${svg.markdown.cards} text/note cards with supported Markdown formatting (fallbacks and clipping below)` : "");
      const label = format === "webp" ? "WebP" : format === "jpeg" ? "JPEG" : "PNG", qualitySummary = format === "jpeg" ? ` · JPEG quality ${quality}% · Opaque ${settings.background} background · Lossy compression` : format === "webp" ? ` · WebP quality ${quality}% · ${settings.background === "transparent" ? "Transparent" : "Opaque " + settings.background} background · Lossy compression` : "";
      this.detailStatus.textContent = summary + qualitySummary;
      this.status.textContent = "Preparing " + (format === "svg" ? "SVG" : label) + " image…";
      const blob = format !== "svg" ? await rasterizeCanvasExport(svg, { document: this.modalEl.ownerDocument, signal: controller.signal, current: () => this.owns(revision), ...(format === "jpeg" || format === "webp" ? { format, quality } : {}) }) : svgBlob;
      if (localReview) { await localReview.verify(); }
      if (!this.owns(revision)) { if (!this.stale && this.isOpen) { this.invalidate(); } return; }
      const outputLabel = format === "svg" ? "SVG" : label;
      this.previewUrl = URL.createObjectURL(blob); this.preview.src = this.previewUrl; this.preview.hidden = false;
      if (format === "jpeg" || format === "webp") { this.preview.alt = "Prepared " + label + " with reviewed quality and " + settings.background + " background"; }
      this.prepared = { svg, blob, format, ...(format === "jpeg" || format === "webp" ? { quality } : {}) };
      this.detailStatus.textContent = summary + qualitySummary + ` · ${blob.size} prepared ${outputLabel} bytes`;
      const omitted = (svg.localContent?.omitted ?? 0) + (svg.groupBackgrounds?.omitted ?? 0);
      this.status.textContent = `Ready · ${outputLabel} · ${svg.width} × ${svg.height} pixels · ${Math.ceil(blob.size / 1024)} KiB` + (omitted ? ` · ${omitted} omitted (see content review)` : "") + (svg.clippedCards ? ` · ${svg.clippedCards} cards with clipped text` : "") + (format === "jpeg" || format === "webp" ? " · Lossy compression" : "");
      this.action.disabled = false;
    } catch (error) {
      if (this.isOpen && !this.stale && revision === this.revision) { if (!this.authority.current()) { this.invalidate(); } else { this.retire(); this.status.textContent = "Image not ready. Review the error and update your choices, or close and export again."; this.error.textContent = error instanceof Error ? error.message : String(error); } }
    }
  }
  private async download(): Promise<void> {
    const prepared = this.prepared, revision = this.revision, localReview = this.localReview;
    if (!prepared || !this.owns(this.revision)) { this.invalidate(); return; }
    if (prepared.format !== this.format.value || prepared.format === "jpeg" && prepared.quality !== Number(this.jpegQuality.value) || prepared.format === "webp" && prepared.quality !== Number(this.webpQuality.value) || prepared.svg.settings.scope !== this.scopeChoice.value || prepared.svg.settings.background !== this.background.value || prepared.svg.width !== Number(this.width.value) || prepared.svg.height !== Number(this.height.value) || Boolean(prepared.svg.settings.localContent) !== this.localContent.checked || Boolean(prepared.svg.settings.groupBackgrounds) !== this.groupBackgrounds.checked || Boolean(prepared.svg.settings.formattedMarkdown) !== this.formattedMarkdown.checked) { this.invalidate("Image choices changed before download. Close this review and export again."); return; }
    let url: string | null = null;
    try {
      if (localReview) { this.action.disabled = true; this.status.textContent = "Checking included local content…"; await localReview.verify(); }
      if (!this.owns(revision) || prepared !== this.prepared) { return; }
      url = URL.createObjectURL(prepared.blob); const ownedUrl = url; this.downloads.set(url, setTimeout(() => this.releaseDownload(ownedUrl), 1000));
      const link = this.modalEl.ownerDocument.createElement("a"); link.href = url; link.download = canvasExportFilename(this.frame.title, prepared.format); link.click(); this.status.textContent += " · Download requested.";
      this.action.disabled = false;
    } catch (error) { if (url !== null) { this.releaseDownload(url); } if (this.owns(revision)) { this.invalidate(error instanceof Error ? error.message : String(error)); } }
  }
  private releaseDownload(url: string): void { const timer = this.downloads.get(url); if (timer !== undefined) { clearTimeout(timer); this.downloads.delete(url); URL.revokeObjectURL(url); } }
  private retire(): void { this.detailStatus.textContent = ""; this.revision++; this.prepared = null; this.preparation?.abort(); this.preparation = null; this.localReview?.dispose(); this.localReview = null; if (this.sources) { this.sources.replaceChildren(); this.sources.hidden = true; } if (this.markdownSources) { this.markdownSources.replaceChildren(); this.markdownSources.hidden = true; } this.preview.hidden = true; this.preview.removeAttribute("src"); if (this.previewUrl !== null) { URL.revokeObjectURL(this.previewUrl); this.previewUrl = null; } for (const url of this.downloads.keys()) { this.releaseDownload(url); } }
  override onClose(): void { this.retire(); this.refs.splice(0).forEach(ref => ref.emitter.offref(ref)); this.authority.closed(); }
}
