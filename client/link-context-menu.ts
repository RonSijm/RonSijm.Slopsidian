import type { Menu } from "./menu";
import { TFile } from "./vault";
import { Keymap, Notice } from "./ui";
import { parseLinktext, resolveLink, resolveSubpath } from "./links";
import { mediaSubpathKind, parsePdfSubpath, parseVideoSubpath } from "./media-policy";
import { setFileMenuSource } from "./file-menu-source";
import { capturePropertyNoteDragOwner } from "./property-note-drag";
import { leafMenuIntent } from "./leaf-menu-intent";
import type { MarkdownView, NavigationSaveTransition, PaneType, Workspace, WorkspaceLeaf } from "./workspace";

export interface LinkContextSource {
  readonly document: Document;
  readonly leaf?: WorkspaceLeaf;
  /** Parsed once from the original source, so a literal encoded delimiter is never reparsed as syntax. */
  readonly destination?: { readonly path: string; readonly subpath: string };
  /** The writer may hold the ordinary workspace mutation lock, never a foreign source lease. */
  current(ownedMutation?: boolean): boolean;
  acknowledgeSave?(transition: NavigationSaveTransition): void;
}
const sources = new WeakMap<Menu, LinkContextSource>();
export function setLinkContextSource(menu: Menu, source: LinkContextSource): void { sources.set(menu, source); }

/** Navigation/creation retains the source text; a temporary writer lock does not edit that source. */
export function captureMarkdownLinkContext(view: MarkdownView): LinkContextSource {
  const { app, leaf, editor, session, file } = view, workspace = app.workspace, vault = app.vault, core = app.core;
  const root = vault.rootPath, adapter = vault.adapter, adapterOwner = vault.getAdapterOwner(), vaultRoot = vault.getRoot(), directory = vault.configDir, readOnly = vault.readOnly;
  const configuration = app.configuration, configurationOwner = configuration.getOwner(), metadata = app.metadataCache;
  const cm = editor.cm, text = cm.state.doc, selection = cm.state.selection, sessionText = session?.text, path = file?.path;
  let saved = session?.document;
  const sourceType = view.getViewType(), creator = workspace.registeredViewCreators[sourceType], extensionType = file ? workspace.viewTypeForExtension(file.extension) : null;
  const structural = capturePropertyNoteDragOwner(view), document = view.containerEl.ownerDocument, intent = leafMenuIntent(leaf);
  const matches = (ownedMutation: boolean, expected = saved): boolean => Boolean(file && session && structural() && app.workspace === workspace && app.core === core
    && app.vault === vault && vault.rootPath === root && vault.getRoot() === vaultRoot && vault.adapter === adapter && vault.getAdapterOwner() === adapterOwner
    && vault.configDir === directory && vault.readOnly === readOnly && app.configuration === configuration && configuration.getOwner() === configurationOwner
    && app.metadataCache === metadata && !core.busy && !workspace.isChangingLayout && (ownedMutation || !workspace.isChangingFiles)
    && view.editor === editor && editor.cm === cm && cm.state.doc === text && cm.state.selection === selection && !cm.composing && !cm.compositionStarted
    && view.session === session && session.document === expected && session.text === sessionText && view.file === file && file.path === path && expected?.file.path === path
    && vault.getFileByPath(path!) === file && leafMenuIntent(leaf) === intent && view.containerEl.ownerDocument === document
    && view.getViewType() === sourceType && workspace.registeredViewCreators[sourceType] === creator && workspace.viewTypeForExtension(file.extension) === extensionType
    && document.defaultView && !document.defaultView.closed);
  return { document, leaf, current: (ownedMutation = false) => matches(ownedMutation), acknowledgeSave(transition): void {
    const receipt = transition.receipt;
    if (transition.view !== view || transition.session !== session || transition.editorDocument !== text || transition.selection !== selection
      || receipt.previous !== saved || receipt.document !== session?.document || receipt.text !== sessionText || receipt.document.content !== sessionText
      || receipt.document.file.path !== path || receipt.root !== root || !matches(false, receipt.document)) { throw changed(); }
    saved = receipt.document;
  } };
}

function captureMenu(workspace: Workspace, menu: Menu, sourcePath: string, offered?: WorkspaceLeaf) {
  const app = workspace.app, vault = app.vault, metadata = app.metadataCache, manager = app.fileManager, core = app.core, configuration = app.configuration;
  const root = vault.rootPath, rootNode = vault.getRoot(), adapter = vault.adapter, adapterOwner = vault.getAdapterOwner(), directory = vault.configDir, configurationOwner = configuration.getOwner();
  const origin = sources.get(menu), leaf = origin?.leaf ?? offered, document = origin?.document ?? menu.dom.ownerDocument;
  const view = leaf?.view, parent = leaf?.parent, tree = leaf?.getRoot(), intent = leaf ? leafMenuIntent(leaf) : undefined;
  const sourceType = view?.getViewType(), creator = sourceType ? workspace.registeredViewCreators[sourceType] : undefined;
  const source = vault.getFileByPath(sourcePath), readOnly = vault.readOnly;
  const global = (): boolean => Boolean(root && app.workspace === workspace && app.vault === vault && app.metadataCache === metadata && app.fileManager === manager && app.core === core
    && app.configuration === configuration && configuration.getOwner() === configurationOwner && vault.rootPath === root && vault.getRoot() === rootNode
    && vault.adapter === adapter && vault.getAdapterOwner() === adapterOwner && vault.configDir === directory && vault.readOnly === readOnly
    && !app.changingVault && !core.busy && !workspace.isChangingLayout && document.defaultView && !document.defaultView.closed
    && (!sourceType || workspace.registeredViewCreators[sourceType] === creator));
  const frame = (): boolean => !leaf || Boolean(workspace.getLeafById(leaf.id) === leaf && leaf.parent === parent && leaf.getRoot() === tree
    && leafMenuIntent(leaf) === intent && leaf.view.containerEl.isConnected && leaf.view.containerEl.ownerDocument === document);
  const current = (ownedMutation = false): boolean => global() && frame() && (ownedMutation || !workspace.isChangingFiles)
    && (!source || source.path === sourcePath && vault.getFileByPath(sourcePath) === source)
    && (!origin || origin.current(ownedMutation)) && (!leaf || leaf.view === view);
  return { app, workspace, vault, metadata, manager, sourcePath, origin, leaf, document, global, frame, current, destination: origin?.destination };
}
type Context = ReturnType<typeof captureMenu>;

/** One existing guarded view request owns any transition of its own source pane. */
async function openCapturedLink(context: Context, reference: string, file: TFile, mode: PaneType, resolves: () => boolean): Promise<void> {
  const { app, workspace, vault, metadata, leaf: source } = context;
  if (!context.current()) { throw changed(); }
  const subpath = (context.destination ?? parseLinktext(reference)).subpath, kind = mediaSubpathKind(file.extension);
  metadata.updateOpenDocuments();
  if (kind && subpath) { (kind === "pdf" ? parsePdfSubpath : parseVideoSubpath)(subpath); }
  const cache = metadata.getFileCache(file), position = subpath && cache && !kind ? resolveSubpath(cache, subpath) : null;
  if (subpath && !kind && !position) { throw new Error("The linked heading or block does not exist: " + reference); }
  const path = file.path, type = workspace.viewTypeForExtension(file.extension), provider = type && workspace.registeredViewCreators[type];
  if (!type) { throw new Error("No view is registered for this linked file."); }
  const targetCurrent = (): boolean => context.global() && context.frame() && resolves() && file.path === path && vault.getFileByPath(path) === file
    && workspace.viewTypeForExtension(file.extension) === type && workspace.registeredViewCreators[type] === provider;
  if (!context.current() || !targetCurrent()) { throw changed(); }
  // An offered source owns its destination group. Merely composing its menu never activates it.
  const root = source?.getRoot(), anchor = source && root !== workspace.leftSplit && root !== workspace.rightSplit ? source : undefined;
  const tab = mode === true || mode === "tab" || !mode && Boolean(anchor?.pinned || anchor && !anchor.view.navigation);
  const destination = mode === "window" ? workspace.getLeaf("window") : mode === "split" && anchor ? workspace.createLeafBySplit(anchor)
    : tab && anchor ? workspace.createTab(anchor.parent) : !mode && anchor ? anchor : workspace.getLeaf(mode);
  const initial = destination.view, parent = destination.parent, tree = destination.getRoot(), document = initial.containerEl.ownerDocument;
  if (tab && anchor && vault.getConfig("focusNewTab") !== false) { workspace.setActiveLeaf(destination, { focus: false }); }
  const active = mode === "split" || mode === "window" ? true : mode ? workspace.activeLeaf === destination : true;
  let token: symbol | undefined, ownsRequest: (() => boolean) | undefined;
  const current = (request?: symbol, transition?: NavigationSaveTransition): boolean => {
    if (!targetCurrent() || workspace.getLeafById(destination.id) !== destination || destination.parent !== parent || destination.getRoot() !== tree
      || destination.view.containerEl.ownerDocument !== document || !destination.view.containerEl.isConnected || !document.defaultView || document.defaultView.closed) { return false; }
    if (request && token === undefined) {
      if (!context.current()) { return false; }
      token = request; ownsRequest = workspace.captureViewRequestOwner(destination);
    }
    if (token && (request !== undefined && request !== token || !ownsRequest?.())) { return false; }
    if (transition) {
      if (!token || request !== token || destination !== source || transition.view !== initial) { return false; }
      context.origin?.acknowledgeSave?.(transition);
    }
    const changedByRequest = token && destination === source && (destination.view !== initial || (destination.view as { file?: unknown }).file === file && file !== (context.origin ? app.vault.getFileByPath(context.sourcePath) : null));
    return changedByRequest ? true : context.current();
  };
  await workspace.openInLeaf(destination, file, active, false, current);
  if (!current(token)) { throw changed(); }
  if (kind && subpath) { destination.view.setEphemeralState({ subpath }); }
  if (position) {
    const view = destination.view as { revealLine?: (line: number, focus?: boolean) => void };
    view.revealLine?.(position.start.line, active);
  }
}

const changed = (): Error => new Error("The clicked link, note, pane or selected vault changed. Open its menu again.");

/** Shared original-style existing/missing internal link actions, including public file-menu contributions. */
export function appendInternalLinkContextMenu(workspace: Workspace, menu: Menu, reference: string, sourcePath: string, leaf?: WorkspaceLeaf): boolean {
  if (typeof reference !== "string" || !reference) { return false; }
  const context = captureMenu(workspace, menu, sourcePath, leaf), { vault, metadata, manager } = context;
  const destination = context.destination ?? parseLinktext(reference), path = destination.path;
  const resolve = (): TFile | null => context.destination
    ? resolveLink(vault.getFiles(), encodeURIComponent(path), sourcePath, true)?.file ?? null
    : metadata.getFirstLinkpathDest(path, sourcePath);
  const target = resolve();
  const targetPath = target?.path, type = target ? workspace.viewTypeForExtension(target.extension) : null, provider = type ? workspace.registeredViewCreators[type] : undefined;
  let acknowledged: TFile | null = null, used = false;
  const current = (ownedMutation = false): boolean => context.current(ownedMutation) && (acknowledged ? resolve() === acknowledged : resolve() === target)
    && (!target || target.path === targetPath && vault.getFileByPath(targetPath!) === target && workspace.viewTypeForExtension(target.extension) === type && (!type || workspace.registeredViewCreators[type] === provider));
  menu.setSourceGuard(() => current());
  setFileMenuSource(menu, { current: () => current(), leaf: context.leaf, document: context.document });
  const claim = (): void => { if (used || !menu.isSourceCurrent() || !current()) { throw changed(); } used = true; };
  if (target) {
    for (const [title, icon, mode] of [["Open in new tab", "file-plus", "tab"], ["Open to the right", "separator-vertical", "split"]] as const) {
      menu.addItem(item => item.setSection("open").setTitle(title).setIcon(icon).setDisabled(!type || !current()).onClick(() => { claim(); return openCapturedLink(context, reference, target, mode, () => resolve() === target); }));
    }
    menu.addItem(item => item.setSection("action").setTitle("Rename...").setIcon("edit-3").setDisabled(vault.readOnly || !current()).onClick(() => {
      claim(); vault.assertWritable("file-management"); manager.editDialog("rename", target, "", undefined, () => current(true), context.document);
    }));
    workspace.trigger("file-menu", menu, target, "link-context-menu", leaf ?? context.leaf);
  } else {
    let expected: string | null = null;
    try { if (!destination.subpath) { expected = manager.getNewNotePath(path, sourcePath, true); } } catch { /* An invalid target remains a disabled create offer. */ }
    const expectedPath = expected;
    menu.addItem(item => item.setSection("open").setTitle("Create this file").setIcon("file").setDisabled(vault.readOnly || expectedPath === null || !current()).onClick(async event => {
      claim(); if (expectedPath === null) { throw new Error("This missing link cannot be created as a Markdown note."); }
      let attempting = false, acknowledgedPath: string | null = null;
      const file = await manager.createReviewedLinkedNote(path, sourcePath, {
        expectedPath, guard: owned => context.current(owned) && (!resolve() || acknowledgedPath === resolve()?.path) && manager.getNewNotePath(path, sourcePath, true) === expectedPath,
        attempting: () => { if (attempting) { throw changed(); } attempting = true; },
        acknowledged: document => { if (!attempting || document.file.path !== expectedPath) { throw changed(); } acknowledgedPath = expectedPath; },
      });
      acknowledged = file;
      if (acknowledgedPath !== file.path || !current()) { throw new Error("The linked note was created and retained, but its source changed before navigation."); }
      return openCapturedLink(context, reference, file, Keymap.isModEvent(event), () => resolve() === file);
    }));
  }
  return true;
}

/** URL actions use the menu's own realm and retain public url-menu contributions. */
export function appendExternalLinkContextMenu(workspace: Workspace, menu: Menu, url: string): boolean {
  if (typeof url !== "string" || !url) { return false; }
  const context = captureMenu(workspace, menu, ""), { document } = context;
  let used = false;
  const current = (): boolean => context.current();
  menu.setSourceGuard(current);
  const claim = (): void => { if (used || !menu.isSourceCurrent() || !current()) { throw changed(); } used = true; };
  let canOpen = false;
  try { canOpen = ["http:", "https:", "mailto:"].includes(new URL(url, document.baseURI).protocol); } catch { /* Invalid URLs remain copyable literal text. */ }
  menu.addItem(item => item.setTitle("Copy URL").setSection("info").setIcon("link").setDisabled(!current()).onClick(async () => {
    claim(); const clipboard = document.defaultView?.navigator.clipboard;
    if (!clipboard?.writeText) { throw new Error("Clipboard access is unavailable in this window."); }
    await clipboard.writeText(url);
    if (current()) { new Notice("URL copied to your clipboard", 5000, document); }
  }));
  menu.addItem(item => item.setTitle("Open link in default browser").setIcon("globe-2").setSection("open").setDisabled(!canOpen || !current()).onClick(() => {
    claim(); if (!canOpen) { throw new Error("This URL scheme cannot be opened in an external browser."); }
    document.defaultView!.open(url, "_external");
  }));
  workspace.trigger("url-menu", menu, url);
  return true;
}
