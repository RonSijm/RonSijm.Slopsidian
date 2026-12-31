import type { App } from "./app";
import type { EventRef, Events } from "./events";
import { TFile, TFolder } from "./vault";
import type { WorkspaceLeaf } from "./workspace";

export const PROPERTY_NOTE_DRAG = "application/x-slopsidian-property-note-drag";
export type PropertyNoteDragItem = { readonly file: TFile | TFolder; readonly subpath?: string; readonly alias?: string } | { readonly url: string } | { readonly linktext: string };
export interface PropertyNoteDragOptions {
  readonly source: HTMLElement;
  /** Availability of the live gesture, before a drop is accepted. */
  readonly current: () => boolean;
  /** Captured source ownership; independent of dragend and the mutation queue. */
  readonly leaseCurrent: () => boolean;
  readonly onRetire?: () => void;
}
interface FileSnapshot { readonly file: TFile; readonly path: string; readonly basename: string; readonly extension: string; readonly subpath: string; readonly alias?: string }
type LinkSnapshot = FileSnapshot | { readonly url: string } | { readonly linktext: string };
interface NoteDrag {
  readonly token: string;
  readonly root: string;
  readonly items: readonly LinkSnapshot[];
  readonly source: HTMLElement;
  readonly current: () => boolean;
  readonly leaseCurrent: () => boolean;
  readonly cleanups: Set<() => void>;
  retire(): void;
}
const drags = new WeakMap<App, NoteDrag>();
const safe = (current: () => boolean): boolean => { try { return current() === true; } catch { return false; } };

/** A retained pane can finish a chosen copy while the normal source queue runs. */
export function capturePropertyNoteDragOwner(view: { readonly app: App; readonly leaf: WorkspaceLeaf; readonly containerEl: HTMLElement; readonly isLoaded: boolean }, core?: string): () => boolean {
  try {
    const { app, leaf, containerEl } = view, vault = app.vault, adapter = vault.adapter, root = vault.rootPath;
    const parent = leaf.parent, tree = leaf.getRoot(), document = containerEl.ownerDocument;
    const state = view as { file?: unknown; getMode?: () => unknown; getEditingMode?: () => unknown };
    const file = state.file, mode = state.getMode?.(), editing = state.getEditingMode?.();
    return () => Boolean(root && app.vault === vault && vault.adapter === adapter && vault.rootPath === root && !app.changingVault
      && !app.workspace.isChangingLayout && view.isLoaded && leaf.view === view && app.workspace.getLeafById(leaf.id) === leaf
      && leaf.parent === parent && leaf.getRoot() === tree && view.containerEl === containerEl && containerEl.isConnected
      && containerEl.ownerDocument === document && state.file === file && state.getMode?.() === mode && state.getEditingMode?.() === editing
      && (!core || app.core.isEnabled(core)));
  } catch { return () => false; }
}

function snapshot(app: App, items: readonly PropertyNoteDragItem[]): readonly LinkSnapshot[] | null {
  const values: LinkSnapshot[] = [];
  for (const item of items) {
    if ("file" in item) {
      const file = item.file;
      if (file instanceof TFolder) { continue; }
      if (!(file instanceof TFile) || file.vault !== app.vault || app.vault.getFileByPath(file.path) !== file
        || item.subpath !== undefined && typeof item.subpath !== "string" || item.alias !== undefined && typeof item.alias !== "string") { return null; }
      values.push(Object.freeze({ file, path: file.path, basename: file.basename, extension: file.extension, subpath: item.subpath ?? "", alias: item.alias }));
    } else if ("url" in item) {
      if (typeof item.url !== "string" || !["http:", "https:", "mailto:"].includes(new URL(item.url).protocol)) { return null; }
      values.push(Object.freeze({ url: item.url }));
    } else {
      if (typeof item.linktext !== "string" || !item.linktext) { return null; }
      values.push(Object.freeze({ linktext: item.linktext }));
    }
  }
  return values.length ? Object.freeze(values) : null;
}

/** Publish only an actual core UI gesture. Transfer text never authorizes files. */
export function beginPropertyNoteDrag(app: App, transfer: DataTransfer, items: readonly PropertyNoteDragItem[], options: PropertyNoteDragOptions): (() => void) | null {
  drags.get(app)?.retire();
  let values: readonly LinkSnapshot[] | null;
  try { values = snapshot(app, items); } catch { return null; }
  const vault = app.vault, adapter = vault.adapter, root = vault.rootPath, source = options.source, document = source.ownerDocument;
  if (!root || !values || !source.isConnected || !safe(options.current) || !safe(options.leaseCurrent)) { return null; }
  const filesCurrent = (): boolean => app.vault === vault && vault.adapter === adapter && vault.rootPath === root && !app.changingVault
    && values!.every(item => !("file" in item) || item.file.vault === vault && item.file.path === item.path
      && item.file.basename === item.basename && item.file.extension === item.extension && vault.getFileByPath(item.path) === item.file);
  const leaseCurrent = (): boolean => filesCurrent() && safe(options.leaseCurrent);
  const current = (): boolean => leaseCurrent() && source.isConnected && source.ownerDocument === document && safe(options.current);
  const token = crypto.randomUUID(), cleanups = new Set<() => void>();
  if (options.onRetire) { cleanups.add(options.onRetire); }
  let retired = false;
  const drag: NoteDrag = { token, root, items: values, source, current, leaseCurrent, cleanups,
    retire: () => {
      if (retired) { return; } retired = true;
      if (drags.get(app) === drag) { drags.delete(app); }
      const tasks = [...cleanups]; cleanups.clear(); for (const task of tasks) { task(); }
    } };
  try { transfer.effectAllowed = "all"; transfer.setData(PROPERTY_NOTE_DRAG, token); } catch { return null; }
  drags.set(app, drag);
  const on = (target: EventTarget, type: string, callback: EventListener, capture = false): void => {
    target.addEventListener(type, callback, capture); cleanups.add(() => target.removeEventListener(type, callback, capture));
  };
  on(document, "keydown", event => { const key = event as KeyboardEvent; if (key.key === "Escape" && !key.isComposing) { drag.retire(); } }, true);
  on(document, "visibilitychange", () => { if (document.hidden) { drag.retire(); } });
  if (document.defaultView) { on(document.defaultView, "blur", () => drag.retire()); }
  const observe = (emitter: Events, names: readonly string[]): void => {
    if (typeof emitter.on !== "function" || typeof emitter.offref !== "function") { return; }
    for (const name of names) { const ref: EventRef = emitter.on(name, () => { if (!safe(current)) { drag.retire(); } }); cleanups.add(() => emitter.offref(ref)); }
  };
  observe(app.vault, ["rename", "delete", "snapshot-changed"]);
  observe(app.workspace, ["file-open", "active-leaf-change", "layout-change"]);
  const Observer = document.defaultView?.MutationObserver;
  if (Observer && document.documentElement) {
    const observer = new Observer(() => { if (!safe(current)) { drag.retire(); } });
    observer.observe(document.documentElement, { childList: true, subtree: true }); cleanups.add(() => observer.disconnect());
  }
  return drag.retire;
}

export interface PropertyNoteDragCopy { readonly values: readonly string[]; current(): boolean }
const editorEmbeds = new Set(["bmp", "png", "jpg", "jpeg", "gif", "svg", "webp", "avif", "mp3", "wav", "m4a", "3gp", "flac", "ogg", "oga", "opus", "mp4", "webm", "ogv", "mov", "mkv", "pdf", "base", "canvas"]);

/** Protected hover data may be empty. Acceptance always requires the exact token. */
export function propertyNoteDragAvailable(app: App, transfer: DataTransfer | null): boolean {
  const drag = drags.get(app);
  if (!drag || !transfer || !Array.from(transfer.types).includes(PROPERTY_NOTE_DRAG) || !safe(drag.current)) { return false; }
  try { const token = transfer.getData(PROPERTY_NOTE_DRAG); return !token || token === drag.token; } catch { return true; }
}

/** Read an actual app-owned source for another core consumer; transfer text never supplies the items. */
export function capturePropertyNoteDragItems(app: App, transfer: DataTransfer, accept = false): { token: string; source: HTMLElement; items: readonly PropertyNoteDragItem[]; current: () => boolean; retire: () => void; onRetire: (callback: () => void) => () => void } | null {
  const drag = drags.get(app);
  if (!drag || !safe(drag.current) || !Array.from(transfer.types).includes(PROPERTY_NOTE_DRAG)) { return null; }
  let token = ""; try { token = transfer.getData(PROPERTY_NOTE_DRAG); } catch { if (accept) { return null; } }
  if (accept ? token !== drag.token : Boolean(token) && token !== drag.token) { return null; }
  return { token: drag.token, source: drag.source, items: drag.items, current: drag.leaseCurrent, retire: drag.retire,
    onRetire: callback => { drag.cleanups.add(callback); return () => { drag.cleanups.delete(callback); }; } };
}

/** A consumed gesture retains its source lease, never raw transfer pathnames. */
export function consumePropertyNoteDrag(app: App, transfer: DataTransfer, sourcePath: string, embeds = true): PropertyNoteDragCopy | null {
  const drag = drags.get(app);
  if (!drag || !safe(drag.current) || !Array.from(transfer.types).includes(PROPERTY_NOTE_DRAG) || transfer.getData(PROPERTY_NOTE_DRAG) !== drag.token) { return null; }
  const vault = app.vault, root = vault.rootPath, adapter = vault.adapter, file = vault.getFileByPath(sourcePath), formatter = app.fileManager.generateMarkdownLink;
  if (!(file instanceof TFile) || vault.readOnly || app.changingVault) { return null; }
  const preferences = [vault.getConfig("useMarkdownLinks"), vault.getConfig("newLinkFormat")];
  const formatted = (): string[] => drag.items.map(item => {
    const text = "file" in item ? (embeds && editorEmbeds.has(item.extension) ? "!" : "") + formatter.call(app.fileManager, item.file, sourcePath, item.subpath, item.alias)
      : "url" in item ? item.url : item.linktext;
    if (typeof text !== "string") { throw new Error("The dragged link formatter did not produce text."); } return text;
  });
  const values = Object.freeze(formatted());
  if (values.length > 1000 || values.reduce((length, value) => length + value.length, 0) > 2_000_000) { return null; }
  const current = (): boolean => safe(() => drag.leaseCurrent() && app.vault === vault && vault.adapter === adapter && vault.rootPath === root && !app.changingVault && !vault.readOnly
    && file.path === sourcePath && vault.getFileByPath(sourcePath) === file && app.fileManager.generateMarkdownLink === formatter
    && Object.is(vault.getConfig("useMarkdownLinks"), preferences[0]) && Object.is(vault.getConfig("newLinkFormat"), preferences[1]) && JSON.stringify(formatted()) === JSON.stringify(values));
  if (!current()) { return null; }
  drag.retire(); return Object.freeze({ values, current });
}

/** Bind a renderer-owned original source and retire it with that renderer. */
export function bindPropertyNoteDragSource(app: App, source: HTMLElement, kind: string, capture: () => { readonly items: readonly PropertyNoteDragItem[]; readonly current: () => boolean; readonly leaseCurrent: () => boolean } | null): () => void {
  const priorDraggable = source.getAttribute("draggable"), priorMarker = source.getAttribute("data-property-note-drag-source");
  source.draggable = true; source.dataset.propertyNoteDragSource = kind;
  let disposeDrag: (() => void) | null = null;
  const end = (): void => { disposeDrag?.(); disposeDrag = null; };
  const start = (event: Event): void => {
    const drag = event as DragEvent; end();
    if (drag.defaultPrevented || !drag.dataTransfer) { return; }
    const value = capture();
    if (!value || !(disposeDrag = beginPropertyNoteDrag(app, drag.dataTransfer, value.items, { source, current: value.current, leaseCurrent: value.leaseCurrent }))) { drag.preventDefault(); }
  };
  source.addEventListener("dragstart", start); source.addEventListener("dragend", end);
  return () => {
    end(); source.removeEventListener("dragstart", start); source.removeEventListener("dragend", end);
    if (source.getAttribute("draggable") === "true") { if (priorDraggable === null) { source.removeAttribute("draggable"); } else { source.setAttribute("draggable", priorDraggable); } }
    if (source.dataset.propertyNoteDragSource === kind) { if (priorMarker === null) { source.removeAttribute("data-property-note-drag-source"); } else { source.setAttribute("data-property-note-drag-source", priorMarker); } }
  };
}

/** Copy a captured source into one ordinary List transaction, with no OS drop. */
export function bindDrop(app: App, target: HTMLElement, sourcePath: string, append: (values: readonly string[], guard?: (source: string) => void) => Promise<boolean>, current: () => boolean): () => void {
  const document = target.ownerDocument, value = target.parentElement;
  if (!value?.classList.contains("metadata-property-value")) { return () => {}; }
  let disposed = false, hovered: NoteDrag | null = null;
  const clear = (): void => { hovered?.cleanups.delete(clear); hovered = null; value.classList.remove("is-being-dragged-over"); };
  const error = (issue: unknown): void => { if (disposed || !target.isConnected || target.ownerDocument !== document) { return; } const status = target.closest(".metadata-property")?.querySelector(".metadata-property-error"); if (status) { status.textContent = issue instanceof Error ? issue.message : String(issue); } };
  const available = (): boolean => !disposed && target.ownerDocument === document && value.ownerDocument === document && target.parentElement === value
    && target.isConnected && value.contains(target) && (target.checkVisibility?.() ?? true) && !target.closest("[inert]")
    && !app.changingVault && !app.vault.readOnly && !app.core.busy && !app.workspace.isChangingFiles && !app.workspace.isChangingLayout
    && app.core.isEnabled("properties") && safe(current);
  const sourceDrag = (transfer: DataTransfer | null, drop: boolean): NoteDrag | null => {
    const drag = drags.get(app);
    if (!drag || !transfer || !Array.from(transfer.types).includes(PROPERTY_NOTE_DRAG) || !available() || !safe(drag.current)) { if (drag && !safe(drag.current)) { drag.retire(); } return null; }
    let token = ""; try { token = transfer.getData(PROPERTY_NOTE_DRAG); } catch { /* Protected hover data remains unreadable. */ }
    return (drop ? token === drag.token : !token || token === drag.token) ? drag : null;
  };
  const over = (event: Event): void => {
    const drag = event as DragEvent; if (drag.defaultPrevented) { return; }
    const source = sourceDrag(drag.dataTransfer, false);
    if (!source) { clear(); if (drag.dataTransfer) { drag.preventDefault(); drag.dataTransfer.dropEffect = "none"; } return; }
    if (hovered !== source) { clear(); hovered = source; source.cleanups.add(clear); value.classList.add("is-being-dragged-over"); }
    drag.preventDefault(); drag.dataTransfer!.dropEffect = "copy";
  };
  const leave = (event: Event): void => { try { if (target.contains((event as DragEvent).relatedTarget as Node | null)) { return; } } catch { /* A foreign event target leaves this control. */ } clear(); };
  const drop = (event: Event): void => {
    const input = event as DragEvent; if (input.defaultPrevented) { return; }
    const drag = sourceDrag(input.dataTransfer, true); clear();
    if (input.dataTransfer) { input.preventDefault(); input.stopPropagation(); }
    if (!drag) { return; }
    try {
      const vault = app.vault, root = vault.rootPath, adapter = vault.adapter, file = vault.getFileByPath(sourcePath), formatter = app.fileManager.generateMarkdownLink;
      const preferences = [vault.getConfig("useMarkdownLinks"), vault.getConfig("newLinkFormat")];
      const pane = app.workspace.leaves().find(leaf => leaf.view.containerEl.contains(target)), owner = pane?.view;
      if (!(file instanceof TFile) || !pane || !owner) { throw new Error("The property drop owner changed. Drag the current note again."); }
      const ownerCurrent = capturePropertyNoteDragOwner(owner);
      const formatted = (): string[] => drag.items.map(item => {
        const text = "file" in item ? formatter.call(app.fileManager, item.file, sourcePath, item.subpath, item.alias) : "url" in item ? item.url : item.linktext;
        if (typeof text !== "string") { throw new Error("The dragged link formatter did not produce text. Review the current link settings."); }
        return text;
      });
      const values = Object.freeze(formatted());
      const guard = (): void => {
        if (disposed || !drag.leaseCurrent() || app.vault !== vault || vault.rootPath !== root || vault.adapter !== adapter || app.changingVault || vault.readOnly
          || !app.core.isEnabled("properties") || !ownerCurrent() || file.path !== sourcePath || vault.getFileByPath(sourcePath) !== file
          || target.ownerDocument !== document || value.ownerDocument !== document || target.parentElement !== value || !target.isConnected
          || app.fileManager.generateMarkdownLink !== formatter || !Object.is(vault.getConfig("useMarkdownLinks"), preferences[0]) || !Object.is(vault.getConfig("newLinkFormat"), preferences[1])
          || JSON.stringify(formatted()) !== JSON.stringify(values)) {
          throw new Error("The dragged note, property owner, or link preference changed. Drag again after reviewing the current note.");
        }
      };
      guard(); if (!available()) { throw new Error("This property no longer accepts the chosen drop."); }
      // Consumption retires only the gesture. The immutable guard deliberately
      // does not depend on drags.get(), dragend, core.busy or isChangingFiles.
      drag.retire(); void append(values, guard).catch(error);
    } catch (issue) { drag.retire(); error(issue); }
  };
  for (const type of ["dragenter", "dragover"]) { target.addEventListener(type, over); }
  target.addEventListener("dragleave", leave); target.addEventListener("drop", drop);
  return () => { disposed = true; clear(); for (const type of ["dragenter", "dragover"]) { target.removeEventListener(type, over); } target.removeEventListener("dragleave", leave); target.removeEventListener("drop", drop); };
}
