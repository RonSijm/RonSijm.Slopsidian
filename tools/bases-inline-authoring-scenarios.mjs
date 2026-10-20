import assert from "node:assert/strict";
import * as nativeFiles from "node:fs/promises";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { isMap, isSeq, isScalar, parseDocument } from "yaml";
import { captureFixtureRecents } from "./fixture-recents.mjs";
import { captureFixturePreferences } from "./fixture-preferences.mjs";
import { checkInlineBaseExports } from "./bases-inline-export-scenarios.mjs";

const q = JSON.stringify;
const invoke = (fn, ...args) => `(${fn.toString()})(${args.map(value => value === undefined ? "undefined" : typeof value === "function" ? "(" + value.toString() + ")" : q(value)).join(",")})`;
const hash = value => createHash("sha256").update(value).digest("hex");

function observeInlineWrites(p) {
  const vault = p.vault, key = "writeDocument", own = Object.getOwnPropertyDescriptor(vault, key), prototype = Object.getPrototypeOf(vault);
  let origin = vault, descriptor;
  while (origin && !(descriptor = Object.getOwnPropertyDescriptor(origin, key))) origin = Object.getPrototypeOf(origin);
  if (p.writeObserver || !descriptor || !Object.hasOwn(descriptor, "value") || typeof descriptor.value !== "function" || own && (!Object.hasOwn(own, "value") || !own.configurable && !own.writable) || !own && !Object.isExtensible(vault)) throw Error("The actual Vault write observer cannot be installed and restored exactly");
  const original = descriptor.value, calls = p.writes, failures = []; let restored = false;
  const equal = (left, right) => left === undefined || right === undefined ? left === right : Reflect.ownKeys(left).length === Reflect.ownKeys(right).length && Reflect.ownKeys(left).every(name => Object.hasOwn(right, name) && Object.is(left[name], right[name]));
  const current = () => { try { return Boolean(p.current()); } catch (error) { failures.push(String(error).slice(0, 500)); return false; } };
  const settle = (record, status, value, content) => {
    try {
      record.status = status; record.completedAt = performance.now(); record.rootCurrentAfter = current();
      if (status === "fulfilled") record.ack = { path: value?.file?.path ?? null, version: value?.version ?? null, hasBom: Boolean(value?.hasBom), contentMatchesArgument: value?.content === content };
      else record.error = String(value?.message ?? value).slice(0, 500);
    } catch (error) { failures.push(String(error).slice(0, 500)); }
  };
  const wrapper = function(...args) {
    const record = { index: calls.length, at: performance.now(), path: typeof args[0] === "string" ? args[0] : null, contentLength: typeof args[1] === "string" ? args[1].length : null,
      expectedVersion: args[2] ?? null, create: args[3], argumentCount: args.length, phase: p.phase, sameReceiver: this === vault, rootCurrentBefore: current(), status: "pending" };
    calls.push(record);
    let result;
    try { result = Reflect.apply(original, this, args); }
    catch (error) { settle(record, "rejected", error, args[1]); throw error; }
    // Preserve the actual return value/Promise, receiver, argument identities and
    // optional acknowledgement callback. This observer never gates a write.
    Promise.resolve(result).then(value => settle(record, "fulfilled", value, args[1]), error => settle(record, "rejected", error, args[1]));
    return result;
  };
  const written = own ? { ...own, value: wrapper } : { configurable: true, enumerable: descriptor.enumerable, writable: true, value: wrapper };
  Object.defineProperty(vault, key, written);
  const diagnostics = () => ({ restored, installed: equal(Object.getOwnPropertyDescriptor(vault, key), written), calls: calls.map(record => ({ ...record, ack: record.ack && { ...record.ack } })),
    pending: calls.filter(record => record.status === "pending").length, rejected: calls.filter(record => record.status === "rejected").length, fulfilled: calls.filter(record => record.status === "fulfilled").length, failures: [...failures], sameCallArray: p.writes === calls });
  return { diagnostics, get restored() { return restored; }, restore() {
    if (restored) throw Error("The owned write observer was already restored");
    if (!equal(Object.getOwnPropertyDescriptor(vault, key), written)) throw Error("Refuse replacing a foreign Vault writeDocument descriptor");
    if (own) Object.defineProperty(vault, key, own); else delete vault[key]; restored = true;
    return { ...diagnostics(), descriptorRestored: equal(Object.getOwnPropertyDescriptor(vault, key), own), prototypeUnchanged: Object.getPrototypeOf(vault) === prototype,
      originalOwnerUnchanged: equal(Object.getOwnPropertyDescriptor(origin, key), descriptor) };
  } };
}

function captureInlineTabMenu() {
  const p = __basesInlineRuntime; p.assert();
  if (!p.owner() || p.tabMenuLease) throw Error("A current original tab-menu owner is required");
  const leaf = p.leaf, view = p.view, header = leaf.tabHeaderEl, doc = view.contentEl.ownerDocument, group = leaf.parent, tree = leaf.getRoot(), parent = header.parentElement;
  const source = view.getViewData(), version = view.savedDocument?.version, selected = view.selected, model = view.model;
  const current = () => Boolean(!p.abort.signal.aborted && p.owner() && p.leaf === leaf && p.view === view && p.workspace.activeLeaf === leaf && leaf.parent === group && leaf.getRoot() === tree
    && leaf.tabHeaderEl === header && header.parentElement === parent && header.ownerDocument === doc && header.isConnected && header.checkVisibility() && header.getAttribute("role") === "tab"
    && doc.querySelector('[data-tab-id=' + JSON.stringify(leaf.id) + ']') === header && view.contentEl.ownerDocument === doc && view.getViewData() === source && view.savedDocument?.version === version && view.model === model && view.selected === selected);
  if (!version || !current() || header.tabIndex !== 0) throw Error("The exact visible original tab header is unavailable");
  const lease = p.tabMenuLease = { leaf, view, header, doc, source, version, selected, current, keys: [] };
  for (const type of ["keydown", "keyup"]) doc.addEventListener(type, event => {
    if (event.key !== "F10") return;
    const menu = doc.querySelector('.menu[data-tab-menu=' + JSON.stringify(leaf.id) + ']');
    lease.keys.push({ event, type, originalHeader: event.target === header, ownedTarget: event.target === header || Boolean(menu?.contains(event.target)), current: current(), trusted: event.isTrusted,
      shiftKey: event.shiftKey, altKey: event.altKey, ctrlKey: event.ctrlKey, metaKey: event.metaKey, composing: event.isComposing });
  }, { capture: true, signal: p.abort.signal });
  return { leaf: leaf.id, current: current(), sourceLength: source.length, version, selected, visible: header.checkVisibility(), document: header.ownerDocument === doc };
}

async function closeInlineRetirement(originalOwners) {
  const p = __basesInlineRuntime, w = p.workspace; p.assert();
  const unchangedOriginals = () => { const proof = originalOwners(); if (proof.some(owner => Object.values(owner).some(value => value !== true))) throw Error("An original Markdown/header/session owner changed before retirement"); return proof; };
  if (!p.owner() || !p.gate?.entered || !p.gate.context.pending || p.gate.context !== p.view.inlineAuthoring) throw Error("The exact original gated Base owner is unavailable");
  unchangedOriginals();
  const leaf = p.leaf, view = p.view, header = leaf.tabHeaderEl, parent = leaf.parent, tree = leaf.getRoot(), document = view.contentEl.ownerDocument;
  const source = view.getViewData(), version = view.savedDocument?.version, model = view.model, selected = view.selected, gate = p.gate;
  const next = w.getLeaf("tab"); p.owned.push(next); const nextHeader = next.tabHeaderEl;
  if (next === leaf || p.original.some(owner => owner.leaf === next) || next.parent !== parent || next.getRoot() !== tree || nextHeader.ownerDocument !== document) throw Error("The replacement tab is not an exact owned same-group successor");
  await next.openFile(p.file, { active: false }); p.assert();
  if (!p.owner() || p.leaf !== leaf || p.view !== view || w.activeLeaf !== leaf || leaf.tabHeaderEl !== header || header.ownerDocument !== document
    || leaf.parent !== parent || leaf.getRoot() !== tree || view.getViewData() !== source || view.savedDocument?.version !== version || view.model !== model || view.selected !== selected
    || p.gate !== gate || gate.context !== view.inlineAuthoring || !gate.context.pending || w.getLeafById(next.id) !== next || next.tabHeaderEl !== nextHeader || nextHeader.ownerDocument !== document
    || next.parent !== parent || next.getRoot() !== tree || parent.children.indexOf(next) !== parent.children.indexOf(leaf) + 1
    || next.view.getViewType() !== "bases" || next.view.file !== p.file || p.vault.getFileByPath(p.paths[0]) !== p.file || next.view.isDirty
    || next.view.contentEl.ownerDocument !== document || next.view.getViewData() !== source || next.view.savedDocument?.version !== version) throw Error("Inactive preload changed the original owner/source or replacement identity");
  gate.context.snapshot(); const originals = unchangedOriginals();
  p.retirementSuccessor = { leaf: next, view: next.view, header: nextHeader, parent, tree, document, file: p.file, source, version };
  p.retiredView = view; p.retiredLeaf = leaf;
  try { await w.closeLeaf(leaf); p.assert(); }
  finally { gate.release(); }
  if (w.activeLeaf !== next || w.getLeafById(next.id) !== next || next.view !== p.retirementSuccessor.view || next.view.file !== p.file || next.tabHeaderEl !== nextHeader) throw Error("Normal close did not retain the exact owned successor");
  unchangedOriginals();
  return { inactivePreload: true, oldOwnerCurrentUntilClose: true, exactAdjacentSuccessor: true, actualCloseActivatedSuccessor: true, sourceExact: true, versionExact: true, originalOwners: originals, nextLeaf: next.id };
}

function adoptInlineRetirementSuccessor(originalOwners) {
  const p = __basesInlineRuntime, w = p.workspace, c = p.retirementSuccessor; p.assert();
  const originals = originalOwners();
  if (!c || p.gate || originals.some(owner => Object.values(owner).some(value => value !== true)) || w.getLeafById(p.retiredLeaf.id) || p.retiredView.isLoaded
    || w.activeLeaf !== c.leaf || w.getLeafById(c.leaf.id) !== c.leaf || c.leaf.view !== c.view || c.leaf.tabHeaderEl !== c.header || c.header.ownerDocument !== c.document
    || c.leaf.parent !== c.parent || c.leaf.getRoot() !== c.tree || c.view.contentEl.ownerDocument !== c.document || c.view.file !== c.file || c.file !== p.file
    || p.vault.getFileByPath(p.paths[0]) !== c.file || c.view.getViewData() !== c.source || c.view.savedDocument?.version !== c.version || c.view.isDirty) throw Error("The closed owner or its exact inactive successor changed before adoption");
  p.leaf = c.leaf; p.view = c.view;
  if (!p.owner()) throw Error("The exact replacement Base did not become current after normal close");
  return { sameLeaf: true, sameView: true, sameHeader: true, sameDocument: true, sameFile: true, sourceExact: true, versionExact: true, originalOwners: originals };
}

function beginInline(paths, folders, recents, preferences, observeWrites) {
  if (globalThis.__basesInlineRuntime || document.querySelector("[data-bases-inline-popover]")) throw Error("Another inline Bases fixture already owns this renderer");
  const w = app.workspace, m = app.plugins.modules["@codemirror/commands"];
  if (app.vault.readOnly || !app.core.isEnabled("bases") || app.core.busy || app.changingVault || paths.some(path => app.vault.getAbstractFileByPath(path))) throw Error("Requires the genuine writable current Bases provider and absent fixture paths");
  const p = globalThis.__basesInlineRuntime = { app, workspace: w, vault: app.vault, root: app.vault.rootPath, adapter: app.vault.adapter, vaultRoot: app.vault.getRoot(), provider: app.core.getEnabledPluginById("bases"), paths, folders,
    tree: w.snapshotTree(), layout: JSON.stringify(w.getLayout()), active: w.activeLeaf, last: w.lastFile, sidebar: app.sidebars,
    sessions: new Map(w.sessions), recent: w.recentFiles.serialize(), recentOwner: w.recentFiles, recentState: w.recentFilesState, recentRoot: w.recentFilesRoot,
    inventory: app.vault.getAllLoadedFiles().map(file => ({ path: file.path, folder: Array.isArray(file.children) })).sort((a, b) => a.path.localeCompare(b.path)),
    original: w.leaves().map(leaf => { const v = leaf.view, e = v.editor; return { leaf, view: v, file: v.file, editor: e, cm: e?.cm, session: v.session, saved: v.session?.document,
      doc: e?.cm.state.doc, selection: e?.cm.state.selection, text: e?.getValue(), undo: e ? m.undoDepth(e.cm.state) : null, redo: e ? m.redoDepth(e.cm.state) : null,
      state: JSON.stringify(v.getState()), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex, parent: leaf.parent, root: leaf.getRoot(), document: v.containerEl.ownerDocument, header: leaf.tabHeaderEl, headerParent: leaf.tabHeaderEl.parentElement, headerDocument: leaf.tabHeaderEl.ownerDocument }; }),
    owned: [], pointers: [], events: [], writes: [], notifications: [], popups: new Set(), abort: new AbortController(), gate: null, phase: "setup" };
  p.current = () => globalThis.__basesInlineRuntime === p && app === p.app && app.workspace === w && app.vault === p.vault && app.vault.rootPath === p.root
    && app.vault.adapter === p.adapter && app.vault.getRoot() === p.vaultRoot && !app.changingVault;
  p.assert = () => { if (!p.current()) throw Error("The inline fixture lost its original vault/workspace/adapter"); };
  p.owner = () => { const v = p.view; return p.current() && v && w.getLeafById(p.leaf.id) === p.leaf && p.leaf.view === v && v.isLoaded && v.file === p.file
    && p.file.path === paths[0] && app.vault.getFileByPath(paths[0]) === p.file && v.provider === p.provider && app.core.getEnabledPluginById("bases") === p.provider
    && !app.core.busy && !app.workspace.isChangingFiles && v.contentEl.isConnected && v.contentEl.checkVisibility(); };
  p.recents = recents(app, { scope: "Bases inline authoring", createdPaths: paths }); p.preferences = preferences(app, { scope: "Bases inline authoring", createdFolders: folders });
  try { p.writeObserver = observeWrites(p); }
  catch (error) { p.abort.abort(); p.recents.dispose(); p.preferences.dispose(); if (globalThis.__basesInlineRuntime === p) delete globalThis.__basesInlineRuntime; throw error; }
  p.modify = app.vault.on("modify", file => { p.notifications.push({ at: performance.now(), path: file.path, phase: p.phase, fixtureFile: file === p.file, registered: app.vault.getFileByPath(file.path) === file, savedVersion: p.view?.savedDocument?.version ?? null }); });
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "keydown", "keyup", "beforeinput", "input", "change"]) document.addEventListener(type, event => {
    const popup = p.view?.inlinePopover?.element;
    if (popup) p.popups.add(popup);
    if (p.view?.containerEl.contains(event.target) || popup?.contains(event.target) || event.target.closest?.(".menu,[data-bases-configuration]")) p.events.push({ event, type, key: event.key ?? null, code: event.code ?? null, shiftKey: Boolean(event.shiftKey), altKey: Boolean(event.altKey), ctrlKey: Boolean(event.ctrlKey), metaKey: Boolean(event.metaKey), trusted: event.isTrusted, inputType: event.inputType ?? null, phase: p.phase });
    if (p.pointer && ["pointerdown", "pointerup", "mousedown", "mouseup", "click"].includes(type)) p.pointer.events.push({ event, type, trusted: event.isTrusted,
      originalTarget: event.composedPath().includes(p.pointer.node), owner: Boolean(p.owner()), connected: p.pointer.node.isConnected });
  }, { capture: true, signal: p.abort.signal });
  return { root: p.root, actualReadOnly: app.vault.readOnly, originalFiles: [...new Set(p.original.map(o => o.file?.path).filter(Boolean))], originalOwners: p.original.length, inventory: p.inventory };
}

function inlineState() {
  const p = __basesInlineRuntime; p.assert(); const v = p.view, model = v?.model, file = v?.file, saved = v?.savedDocument;
  return { owner: Boolean(p.owner()), file: file?.path ?? null, selected: v?.selected ?? null, source: v?.getViewData() ?? null, version: saved?.version ?? null,
    savedContent: saved?.content ?? null, savedBom: Boolean(saved?.hasBom), dirty: Boolean(v?.isDirty), saving: Boolean(v?.isSaving), pending: Boolean(v?.inlineAuthoring?.pending),
    writes: p.writes.length, writeAcks: p.writes.filter(record => record.status === "fulfilled").length, writePending: p.writes.filter(record => record.status === "pending").length, writeRejected: p.writes.filter(record => record.status === "rejected").length, modifyNotifications: p.notifications.length, rows: [...(v?.table.querySelectorAll("[data-bases-row]") ?? [])].map(n => n.dataset.basesRow),
    columns: [...(v?.table.querySelectorAll("thead th [data-bases-sort]") ?? [])].map(n => n.dataset.basesSort),
    groups: [...(v?.table.querySelectorAll("[data-bases-group-label]") ?? [])].map(n => n.dataset.basesGroupLabel), status: v?.status.textContent ?? "", issues: v?.issues.textContent ?? "",
    modelOrder: model && v ? [...model.view(v.selected).order] : null, modelSourceMatchesViewText: Boolean(model && model.source === v.text), tableOuterHtml: v?.table.outerHTML.slice(0, 8192) ?? null,
    exportQuery: v?.exportQuery ? { view: v.exportQuery.request.view, textMatchesViewText: v.exportQuery.request.text === v.text, serial: v.exportQuery.serial, requestSerial: v.exportQuery.request.serial, currentSerial: v.serial } : null,
    formulaErrors: [...(model?.formulaErrors.keys() ?? [])], popup: Boolean(v?.inlinePopover?.element.isConnected), kind: v?.inlinePopover?.element.dataset.basesInlineKind ?? null,
    contextError: v?.inlineAuthoring?.error?.message ?? null, focus: document.activeElement?.outerHTML.slice(0, 1800), viewport: { width: innerWidth, height: innerHeight } };
}

async function inlinePoint(selector) {
  const p = __basesInlineRuntime; p.assert();
  const node = document.querySelector(selector);
  if (!node || !p.owner() || !node.isConnected || !node.checkVisibility() || node.disabled || node.ownerDocument !== p.view.contentEl.ownerDocument) throw Error("The exact inline control is unavailable: " + selector);
  const popup = p.view.inlinePopover?.element, menu = node.closest(".menu"), pane = p.leaf.containerEl;
  if (!pane.contains(node) && !popup?.contains(node) && !menu && !p.view.modal?.modalEl.contains(node)) throw Error("The control has no owned visible UI surface");
  node.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  let prior = "", stable = 0, rect;
  for (let frame = 0; frame < 120; frame++) {
    await new Promise(requestAnimationFrame); p.assert();
    if (document.querySelector(selector) !== node || !node.isConnected || !node.checkVisibility() || node.disabled) throw Error("The original inline control changed before trusted input");
    rect = node.getBoundingClientRect(); const key = JSON.stringify([rect.x, rect.y, rect.width, rect.height]); stable = key === prior ? stable + 1 : 1; prior = key;
    if (stable >= 3) break; if (frame === 119) throw Error("The owned inline control never reached stable geometry");
  }
  const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2, hit = document.elementFromPoint(x, y);
  if (rect.width <= 0 || rect.height <= 0 || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight || !hit || hit !== node && !node.contains(hit)) throw Error("The actual inline control is obscured or outside its viewport");
  const pointer = { selector, node, x, y, rect: rect.toJSON(), events: [] }; p.pointers.push(pointer); p.pointer = pointer;
  return { x, y, rect: pointer.rect };
}

function pointerReceipt() {
  const p = __basesInlineRuntime, pointer = p.pointer; p.pointer = null;
  return { selector: pointer.selector, rect: pointer.rect, events: pointer.events.map(({ event, ...rest }) => ({ ...rest, preventedAfterDispatch: event.defaultPrevented })) };
}

function armInlineRead() {
  const p = __basesInlineRuntime; p.assert(); if (!p.owner() || !p.view.inlineAuthoring || p.gate) throw Error("A current idle inline owner is required for the declared read-boundary fixture");
  const vault = p.vault, original = vault.readDocument, descriptor = Object.getOwnPropertyDescriptor(vault, "readDocument"), context = p.view.inlineAuthoring;
  if (descriptor && !Object.hasOwn(descriptor, "value") || descriptor && !descriptor.configurable && !descriptor.writable || !descriptor && !Object.isExtensible(vault)) throw Error("The actual read boundary cannot be restored exactly");
  let release; const promise = new Promise(resolve => { release = resolve; });
  const gate = p.gate = { original, descriptor, context, entered: false, forwarded: false, released: false, done: false, path: p.paths[0], startedAt: performance.now(), release() { if (!this.released) { this.released = true; release(); } } };
  const wrapper = async function(path, ...args) {
    if (this === vault && path === gate.path && !gate.entered) { gate.entered = true; await promise; gate.forwarded = true; const value = await Reflect.apply(original, this, [path, ...args]); gate.done = true; return value; }
    return Reflect.apply(original, this, [path, ...args]);
  };
  gate.wrapper = wrapper; Object.defineProperty(vault, "readDocument", { configurable: true, writable: true, enumerable: descriptor?.enumerable ?? false, value: wrapper });
  return { path: gate.path, readBoundaryFixture: true, actualUnderlyingRead: true };
}

function releaseInlineRead() {
  const p = __basesInlineRuntime, gate = p.gate; if (!gate) return null; gate.release();
  return { entered: gate.entered, forwarded: gate.forwarded, released: gate.released, done: gate.done, pending: gate.context.pending, error: gate.context.error?.message ?? null };
}

function restoreInlineRead() {
  const p = __basesInlineRuntime, gate = p.gate; if (!gate) return null;
  if (!gate.released || gate.context.pending || p.vault.readDocument !== gate.wrapper) throw Error("The read-boundary fixture still has work or lost its original method");
  if (gate.descriptor) Object.defineProperty(p.vault, "readDocument", gate.descriptor); else delete p.vault.readDocument;
  const result = { entered: gate.entered, forwarded: gate.forwarded, done: gate.done, released: gate.released, error: gate.context.error?.message ?? null,
    descriptorRestored: p.vault.readDocument === gate.original, readBoundaryFixture: true, durationMs: performance.now() - gate.startedAt };
  p.gate = null; return result;
}

function prepareInlineNarrow() {
  const p = globalThis.__basesInlineRuntime; p.assert();
  if (!p.owner() || p.narrowLayout || p.view.inlinePopover) throw Error("Narrow preparation needs the original idle pane");
  const w = p.workspace, roots = [w.leftSplit, w.rightSplit], shell = p.view.contentEl.ownerDocument.getElementById("desktop-shell");
  if (!shell || roots.some(root => !root || typeof root.collapsed !== "boolean" || !Number.isFinite(root.width)
    || typeof root.collapse !== "function" || typeof root.expand !== "function")) throw Error("The genuine sidebar roots are unavailable");
  const state = p.narrowLayout = { workspace: w, view: p.view, leaf: p.leaf, shell, layout: JSON.stringify(w.getLayout()), source: p.view.getViewData(), version: p.view.savedDocument.version,
    roots: roots.map((root, index) => ({ root, side: index === 0 ? "left" : "right", width: root.width, collapsed: root.collapsed })) };
  for (const entry of state.roots) if (!entry.root.collapsed) entry.root.collapse();
  if (roots.some(root => !root.collapsed) || !shell.classList.contains("left-collapsed") || !shell.classList.contains("right-collapsed")) throw Error("The real sidebar collapse did not apply");
  return { preparation: "genuine WorkspaceSidedock.collapse APIs", before: state.roots.map(({ side, width, collapsed }) => ({ side, width, collapsed })),
    after: state.roots.map(({ root, side }) => ({ side, width: root.width, collapsed: root.collapsed })), cssOverride: false, layoutReplacement: false };
}

async function restoreInlineNarrow() {
  const p = globalThis.__basesInlineRuntime; p.assert(); const state = p.narrowLayout;
  if (!state || !p.owner() || p.workspace !== state.workspace || p.view !== state.view || p.leaf !== state.leaf
    || p.view.getViewData() !== state.source || p.view.savedDocument.version !== state.version
    || p.workspace.leftSplit !== state.roots[0].root || p.workspace.rightSplit !== state.roots[1].root
    || p.view.contentEl.ownerDocument.getElementById("desktop-shell") !== state.shell
    || state.roots.some(({ root, width }) => root.width !== width || !root.collapsed)) throw Error("The prepared narrow layout owner or state changed");
  for (const { root, collapsed } of state.roots) if (!collapsed) root.expand();
  await p.workspace.flushLayout(); p.assert();
  if (!p.owner() || p.workspace !== state.workspace || p.view !== state.view || p.leaf !== state.leaf
    || p.view.getViewData() !== state.source || p.view.savedDocument.version !== state.version
    || p.workspace.leftSplit !== state.roots[0].root || p.workspace.rightSplit !== state.roots[1].root
    || p.view.contentEl.ownerDocument.getElementById("desktop-shell") !== state.shell || JSON.stringify(p.workspace.getLayout()) !== state.layout
    || state.roots.some(({ root, width, collapsed, side }) => root.width !== width || root.collapsed !== collapsed
      || state.shell.classList.contains(side + "-collapsed") !== collapsed)) throw Error("The original narrow layout did not restore exactly");
  delete p.narrowLayout;
  return { genuineSidebarOwners: true, widthsExact: true, collapsedStateExact: true, fullLayoutExact: true, sourceExact: true, versionExact: true };
}

function originalInlineOwners() {
  const p = __basesInlineRuntime, w = app.workspace, m = app.plugins.modules["@codemirror/commands"];
  return p.original.map(o => { const v = o.leaf.view, e = v.editor; return { leaf: w.getLeafById(o.leaf.id) === o.leaf, parent: o.leaf.parent === o.parent, root: o.leaf.getRoot() === o.root,
    document: v.containerEl.ownerDocument === o.document, header: o.leaf.tabHeaderEl === o.header, headerParent: o.leaf.tabHeaderEl.parentElement === o.headerParent, headerDocument: o.leaf.tabHeaderEl.ownerDocument === o.headerDocument, view: v === o.view, file: v.file === o.file, state: JSON.stringify(v.getState()) === o.state,
    editor: e === o.editor, cm: !e || e.cm === o.cm, session: v.session === o.session, saved: v.session?.document === o.saved,
    source: e?.getValue() === o.text, doc: !e || e.cm.state.doc === o.doc, selection: !e || e.cm.state.selection.eq(o.selection),
    undo: !e || m.undoDepth(e.cm.state) === o.undo, redo: !e || m.redoDepth(e.cm.state) === o.redo,
    history: JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex }; });
}

async function closeInlineFixture() {
  const p = __basesInlineRuntime, w = p.workspace; p.assert(); p.abort.abort();
  if (p.gate) { p.gate.release(); await p.gate.context.settled(); if (p.vault.readDocument !== p.gate.wrapper) throw Error("The owned read wrapper changed during cleanup"); if (p.gate.descriptor) Object.defineProperty(p.vault, "readDocument", p.gate.descriptor); else delete p.vault.readDocument; p.gate = null; }
  for (const leaf of [...p.owned].reverse()) {
    if (w.getLeafById(leaf.id) !== leaf) continue;
    if (leaf.view.file !== p.file || p.vault.getFileByPath(p.paths[0]) !== p.file || leaf.view.isDirty) throw Error("Refuse closing a replaced or dirty inline fixture");
    leaf.view.inlinePopover?.close("dispose"); leaf.view.modal?.close(); await w.closeLeaf(leaf); p.assert();
  }
  p.tree(); if (p.active && w.getLeafById(p.active.id) === p.active) w.setActiveLeaf(p.active, { focus: false }); w.lastFile = p.last;
  if (app.sidebars !== p.sidebar) throw Error("The original sidebar owner changed"); p.sidebar.restore();
  return p.recents.restore();
}

async function restoreInlinePreferences() {
  const p = __basesInlineRuntime; p.assert(); let previous = "", stable = 0;
  for (let frame = 0; frame < 180; frame++) { await new Promise(requestAnimationFrame); p.assert(); const text = JSON.stringify(p.workspace.getLayout()); stable = text === previous ? stable + 1 : 1; previous = text; if (stable >= 3) break; if (frame === 179) throw Error("Inline fixture layout did not settle"); }
  const projected = p.preferences.project(p.workspace.getLayout()); if (JSON.stringify(projected.layout) !== p.layout) throw Error("Refuse an unrelated layout change during inline cleanup");
  const result = p.preferences.restore(); p.preferences.dispose(); await p.workspace.flushLayout(); p.assert();
  if (JSON.stringify(p.workspace.getLayout()) !== p.layout) throw Error("The complete original layout changed after inline cleanup"); return result;
}

function sourceData(source) { return parseDocument(source, { uniqueKeys: true, intAsBigInt: true }).toJS({ maxAliasCount: 32 }); }
function sourceTransition(before, after, paths) {
  const left = parseDocument(before, { uniqueKeys: true, keepSourceTokens: true, intAsBigInt: true }), right = parseDocument(after, { uniqueKeys: true, keepSourceTokens: true, intAsBigInt: true });
  assert.deepEqual(left.errors, []); assert.deepEqual(right.errors, []);
  const expected = left.toJS({ maxAliasCount: 32 }), actual = right.toJS({ maxAliasCount: 32 }), spans = [[], []];
  const remove = (doc, source, path) => {
    const node = doc.getIn(path, true), parent = doc.getIn(path.slice(0, -1), true), key = path.at(-1);
    if (!node?.range) throw Error("The changed source field has no exact CST range");
    if (isMap(parent)) { const pair = parent.items.find(pair => isScalar(pair.key) && pair.key.value === key); if (!pair?.key.range) throw Error("The changed mapping key has no original range"); return { from: source.lastIndexOf("\n", pair.key.range[0] - 1) + 1, to: node.range[2], insert: "" }; }
    if (isSeq(parent)) return { from: source.lastIndexOf("\n", node.range[0] - 1) + 1, to: node.range[2], insert: "" };
    throw Error("This changed field is not an owned mapping or sequence entry");
  };
  paths.forEach((path, index) => {
    const a = left.getIn(path, true), b = right.getIn(path, true); assert.ok(a !== undefined || b !== undefined);
    if (a?.range && b?.range) { for (const [at, node] of [a, b].entries()) spans[at].push({ from: node.range[0], to: node.range[1], insert: "<owned-field-" + index + ">" }); }
    else if (a !== undefined) spans[0].push(remove(left, before, path)); else spans[1].push(remove(right, after, path));
    let e = expected, v = actual; for (const key of path.slice(0, -1)) { e = e[key]; v = v[key]; }
    const key = path.at(-1); if (Object.hasOwn(v, key)) e[key] = structuredClone(v[key]); else if (Array.isArray(e)) e.splice(key, 1); else delete e[key];
  });
  const project = (source, edits) => { let end = source.length; for (const edit of edits.sort((a, b) => b.from - a.from)) { assert.ok(edit.from >= 0 && edit.to <= end); source = source.slice(0, edit.from) + edit.insert + source.slice(edit.to); end = edit.from; } return source; };
  assert.equal(project(before, spans[0]), project(after, spans[1]), "Every byte outside the declared CST fields remains exact"); assert.deepEqual(actual, expected, "All unrelated YAML/alias owners remain equal");
  const protectedTokens = ["opaque: &opaque {integer: 9007199254740993, decimal: 0.123456789012345678901, zero: -0.0}", "futureSort: {precise: 9007199254740995, zero: -0.0}", "future: 0007", "rowHeight: &height medium", "tail: {kept: 0012}"].filter(token => before.includes(token));
  for (const token of protectedTokens) assert.equal(after.split(token).length, before.split(token).length, "The exact unknown/precision token is retained: " + token);
  return { paths, outsideCstBytesExact: true, unrelatedSemanticOwnersExact: true, protectedNumericTokensExact: true };
}

/** Eight portable groups use real renderer controls and the ordinary source-save pipeline. */
export async function checkBasesInlineAuthoring(tools) {
  const { evaluate, command, press, wait, capture, report, directory } = tools, { mkdir, readFile, writeFile, unlink, rmdir } = tools.files ?? nativeFiles;
  const folder = "Bases inline authoring", rowsFolder = folder + "/Rows", basePath = folder + "/Catalog.base";
  const rowFiles = [["A.md", 2, "open"], ["B.md", 1, "closed"], ["C.md", 2, "open"]].map(([name, amount, status]) => [rowsFolder + "/" + name, "\ufeff---\r\namount: " + amount + "\r\nstatus: " + status + "\r\n---\r\n# " + name + " λ\r\n"]);
  const source = ["# inline exact λ", "opaque: &opaque {integer: 9007199254740993, decimal: 0.123456789012345678901, zero: -0.0}", "copy: *opaque", "filters: 'file.inFolder(\"" + rowsFolder + "\")'", "formulas: {twice: \"amount * 2\"}", "views:",
    "  - type: table", "    name: Table", "    order: [file.name, note.amount, note.status, formula.twice]", "    sort: [{property: note.amount, direction: ASC, futureSort: {precise: 9007199254740995, zero: -0.0}}, {property: file.name, direction: DESC}] # sort owner",
    "    future: {keep: *opaque}", "  - type: list", "    name: List", "    order: [file.name, note.amount]", "  - type: cards", "    name: Cards", "    order: [file.name, note.amount]", "  - type: kanban", "    name: Imported", "    future: 0007",
    "  - type: table", "    name: Source only", "    order: [file.name]", "    rowHeight: &height medium", "tail: {kept: 0012}", ""].join("\r\n").replace("copy: *opaque\r\n", "copy: *opaque\n");
  const fixtureFiles = [[basePath, "\ufeff" + source], ...rowFiles], paths = fixtureFiles.map(([path]) => path), folders = [folder, rowsFolder], created = [], made = [], originals = new Map();
  const checks = [], observations = { edits: [], pointerReceipts: [], noops: [], readBoundaries: [] };
  report.basesInlineAuthoring = { status: "running", checks, observations, genuineWritableFilePort: Boolean(tools.files), fsPort: tools.fsPort ?? "native", physicalClipboardTested: false, systemPickerTested: false, nativeWindowFocusTested: false,
    readBoundaryFixture: true, nativeSelectPopupOpened: false, readOnlyAcceptance: "genuine cached readonly is checked separately; writable hosts are not spoofed" };
  let failure = null, begun = false, metrics = false, stage = "earliest owner capture", id, pane, knownBaseBytes = "\ufeff" + source;
  const pass = text => { checks.push(text); console.log("PASS " + text); };
  const state = () => evaluate(invoke(inlineState));
  const complete = () => wait(`(()=>{const p=__basesInlineRuntime,v=p.view;return p.owner()&&v.contentEl.dataset.basesComplete==='true'&&!v.worker&&!v.debounce&&!v.isDirty&&!v.isSaving&&!v.inlineAuthoring?.pending})()`, "the original acknowledged inline Bases query completes");
  const click = async (selector, beforeInput) => {
    const point = await evaluate(invoke(inlinePoint, selector));
    if (beforeInput) await beforeInput();
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 });
    const receipt = await evaluate(invoke(pointerReceipt)); observations.pointerReceipts.push(receipt);
    for (const type of ["pointerdown", "pointerup", "click"]) { const events = receipt.events.filter(event => event.type === type); assert.equal(events.length, 1, type + " belongs to the single original control"); assert.equal(events[0].trusted, true); assert.equal(events[0].originalTarget, true); assert.equal(events[0].owner, true); }
  };
  const fill = async (selector, text) => {
    await click(selector); assert.equal(await evaluate(`(()=>{const p=__basesInlineRuntime,n=document.querySelector(${q(selector)}),original=p.pointers.at(-1).node;return p.owner()&&n===original&&n.isConnected&&(document.activeElement===n||n.contains(document.activeElement))})()`), true, "The exact original input owns focus before trusted editing");
    await press("a", "KeyA", 65, 2); if (text === "") await press("Backspace", "Backspace", 8); else await command("Input.insertText", { text });
  };
  const key = (name, code, number, modifiers = 0) => press(name, code, number, modifiers);
  const focusTab = async selector => {
    await evaluate(`(()=>{const p=__basesInlineRuntime,n=document.querySelector(${q(selector)});if(!p.owner()||!n?.checkVisibility()||n.disabled)throw Error('The native select is not an owned visible control');p.tabTarget=n})()`);
    for (let step = 0; step < 80; step++) {
      const next = await evaluate(`(()=>{const p=__basesInlineRuntime,n=p.tabTarget;if(!p.owner()||document.querySelector(${q(selector)})!==n||!n.isConnected||!n.checkVisibility())throw Error('The original select changed while tabbing');const nodes=[...document.querySelectorAll('input,select,button,textarea,[tabindex]')].filter(x=>!x.disabled&&x.tabIndex>=0&&x.checkVisibility()),at=nodes.indexOf(document.activeElement),to=nodes.indexOf(n);return{done:document.activeElement===n,shift:at>=0&&to<at}})()`);
      if (next.done) return; await key("Tab", "Tab", 9, next.shift ? 8 : 0);
    }
    throw Error("Trusted Tab could not reach the native inline select");
  };
  const select = async (selector, value) => {
    await focusTab(selector); const choice = await evaluate(`(()=>{const n=__basesInlineRuntime.tabTarget,options=[...n.options].filter(o=>!o.disabled);return{index:options.findIndex(o=>o.value===${q(value)}),current:options.findIndex(o=>o.value===n.value),count:options.length}})()`); assert.ok(choice.index >= 0);
    if (choice.index !== choice.current) {
      if (choice.index === 0) await key("Home", "Home", 36);
      else if (choice.index === choice.count - 1) await key("End", "End", 35);
      else { assert.equal(Math.abs(choice.index - choice.current), 1, "The declared native choice uses one trusted key without intermediate mutations or a system dropdown"); await key(choice.index > choice.current ? "ArrowDown" : "ArrowUp", choice.index > choice.current ? "ArrowDown" : "ArrowUp", choice.index > choice.current ? 40 : 38); }
    }
    assert.equal(await evaluate(`document.querySelector(${q(selector)})===__basesInlineRuntime.tabTarget&&document.activeElement===__basesInlineRuntime.tabTarget&&__basesInlineRuntime.tabTarget.value===${q(value)}`), true);
  };
  const open = async kind => { await click(pane + ` [data-bases-toolbar-control=${q(kind)}]`); await wait(`__basesInlineRuntime.view.inlinePopover?.element.dataset.basesInlineKind===${q(kind)}&&__basesInlineRuntime.view.inlinePopover.element.checkVisibility()`, "the actual inline " + kind + " panel opens"); };
  const close = async () => {
    const kind = await evaluate("(()=>{const p=__basesInlineRuntime;p.assert();if(!p.owner())throw Error('The original inline owner changed before dismissal');const popup=p.view.inlinePopover;if(!popup)return null;const element=popup.element,kind=element.dataset.basesInlineKind;if(!['views','results','sort','group','filter','properties'].includes(kind)||!element.isConnected||element.ownerDocument!==p.view.contentEl.ownerDocument)throw Error('The original inline popup kind or document changed');const anchor=p.view.contentEl.querySelector('[data-bases-toolbar-control='+JSON.stringify(kind)+']');if(!anchor||!anchor.isConnected||!anchor.checkVisibility()||anchor.disabled||anchor.getAttribute('aria-expanded')!=='true')throw Error('The exact inline toolbar anchor is unavailable');p.closingPopup={popup,element,anchor,kind,leaf:p.leaf,view:p.view};return kind})()");
    if (kind === null) return;
    try {
      await click(pane + ` [data-bases-toolbar-control=${q(kind)}]`, async () => {
        assert.equal(await evaluate("(()=>{const p=__basesInlineRuntime,c=p.closingPopup;return p.owner()&&p.leaf===c.leaf&&p.view===c.view&&p.view.inlinePopover===c.popup&&c.popup.element===c.element&&c.element.isConnected&&c.element.dataset.basesInlineKind===c.kind&&p.view.contentEl.querySelector('[data-bases-toolbar-control='+JSON.stringify(c.kind)+']')===c.anchor&&p.pointers.at(-1).node===c.anchor&&c.anchor.isConnected&&c.anchor.checkVisibility()&&!c.anchor.disabled&&c.anchor.getAttribute('aria-expanded')==='true'})()"), true, "The exact captured popup and anchor survive stable geometry before trusted dismissal");
      });
      await wait("(()=>{const p=__basesInlineRuntime,c=p.closingPopup;if(!p.owner()||p.leaf!==c.leaf||p.view!==c.view||p.view.inlinePopover&&p.view.inlinePopover!==c.popup)throw Error('The original popup was replaced during dismissal');return p.view.inlinePopover!==c.popup&&!c.element.isConnected})()", "the exact original inline popover closes through its own toolbar anchor");
    } finally { await evaluate("delete __basesInlineRuntime.closingPopup"); }
  };
  const chooseView = async name => { await open("views"); await click(`[data-bases-inline-view=${q(name)}]`); await complete(); assert.equal((await state()).selected, name); };
  const choosePicker = async (selector, value) => { await click(selector); await wait(`Boolean([...document.querySelectorAll('[data-bases-picker-choice]')].find(n=>n.dataset.basesPickerChoice===${q(value)}&&n.checkVisibility()))`, "the original owned picker choice is visible"); await click(`[data-bases-picker-choice=${q(value)}]`); };
  const exactNotes = async () => { for (const [path, text] of rowFiles) assert.equal(await readFile(join(directory, path), "utf8"), text); for (const [path, bytes] of originals) assert.deepEqual(Buffer.from(await readFile(join(directory, path))), bytes, "The original physical document is unchanged: " + path); };
  const owners = async () => { const proof = await evaluate(invoke(originalInlineOwners)); for (const owner of proof) for (const [key, value] of Object.entries(owner)) assert.equal(value, true, "Original Markdown/leaf " + key); return proof; };
  const save = async (kind, action, fields, verify, writes = 1) => {
    await complete(); const before = await state(); assert.equal(before.owner, true); assert.equal(before.source, before.savedContent); assert.equal(before.savedBom, true);
    await evaluate(`__basesInlineRuntime.phase=${q(kind)}`); await action(); await complete(); const after = await state(), physical = Buffer.from(await readFile(join(directory, basePath)));
    assert.equal(after.owner, true); assert.equal(after.source, after.savedContent); assert.equal(after.savedBom, true); assert.equal(physical.toString("utf8"), "\ufeff" + after.source); assert.notEqual(after.version, before.version); assert.equal(after.writes - before.writes, writes, "Only the declared ordinary base saves are accepted");
    assert.equal(after.writeAcks - before.writeAcks, writes, "Every ordinary write call has its actual fulfilled VaultDocument acknowledgement"); assert.equal(after.writePending, 0); assert.equal(after.writeRejected, 0);
    const sourceProof = sourceTransition(before.source, after.source, fields); await verify(sourceData(after.source), after); const ownerProof = await owners(); await exactNotes();
    const receipt = { kind, before: { version: before.version, sha256: hash("\ufeff" + before.source), selected: before.selected, writes: before.writes }, after: { version: after.version, sha256: hash(physical), selected: after.selected, writes: after.writes }, ...sourceProof, physicalBomExact: physical.subarray(0, 3).equals(Buffer.from([239, 187, 191])), mixedLineEndingsRetained: after.source.includes("copy: *opaque\nfilters:") && after.source.includes("\r\n"), protectedOwners: ownerProof };
    assert.equal(receipt.mixedLineEndingsRetained, true); knownBaseBytes = physical.toString("utf8"); observations.edits.push(receipt); return after;
  };
  const noSave = async (kind, action) => { await complete(); const before = await state(), bytes = Buffer.from(await readFile(join(directory, basePath))); await action(); await complete(); const after = await state(); assert.equal(after.source, before.source); assert.equal(after.version, before.version); assert.equal(after.writes, before.writes); assert.deepEqual(Buffer.from(await readFile(join(directory, basePath))), bytes); await owners(); await exactNotes(); observations.noops.push({ kind, version: after.version, writes: after.writes, physicalSha256: hash(bytes) }); return after; };
  try {
    observations.baseline = await evaluate(invoke(beginInline, paths, folders, captureFixtureRecents, captureFixturePreferences, observeInlineWrites)); begun = true;
    for (const path of observations.baseline.originalFiles) originals.set(path, Buffer.from(await readFile(join(directory, path))));
    for (const name of folders) { await mkdir(join(directory, name), { recursive: false }); made.push(name); await evaluate(`__basesInlineRuntime.preferences.created(${q([name])})`); }
    for (const [path, text] of fixtureFiles) { await writeFile(join(directory, path), text, { flag: "wx" }); created.push(path); }
    await evaluate(`(async()=>{const p=__basesInlineRuntime;p.assert();p.recents.created(${q(created)});await app.vault.refresh();await app.metadataCache.refresh();p.assert();for(const path of ${q(created)})p.recents.confirmCreated(path,app.vault.getFileByPath(path));p.file=app.vault.getFileByPath(${q(basePath)});p.leaf=p.workspace.getLeaf('tab');p.owned.push(p.leaf);p.recents.departTo(p.leaf,p.file);await p.leaf.openFile(p.file);p.recents.endDeparture();p.view=p.leaf.view;if(p.view.getViewType()!=='bases')throw Error('The real registered Bases view did not open')})()`);
    id = await evaluate("__basesInlineRuntime.leaf.id"); pane = `[data-bases-view=${q(id)}]`; await complete(); assert.equal((await state()).source, source); assert.deepEqual((await state()).rows, [rowsFolder + "/B.md", rowsFolder + "/C.md", rowsFolder + "/A.md"]);

    stage = "R1 passive Views and direct authoring";
    for (const name of ["List", "Cards", "Table"]) await noSave("passive " + name, () => chooseView(name));
    await open("views"); await fill("[data-bases-inline-view-search]", "Scratch λ"); await click("[data-bases-inline-add-view]");
    assert.equal((await state()).popup, true); assert.equal(await evaluate("Boolean(document.querySelector('[data-bases-configuration]'))"), false);
    observations.viewConfigurationGeometry = await evaluate("(()=>{const p=__basesInlineRuntime;p.assert();const popup=p.view.inlinePopover?.element,form=popup?.querySelector('.bases-toolbar-menu-form.view-config-menu[data-bases-inline-view-configuration]');if(!p.owner()||popup?.dataset.basesInlineKind!=='views'||!form?.isConnected||!form.checkVisibility())throw Error('The actual inline view configuration form is unavailable');const style=getComputedStyle(form);return{rect:form.getBoundingClientRect().toJSON(),paddingTop:style.paddingTop,paddingRight:style.paddingRight,paddingBottom:style.paddingBottom,paddingLeft:style.paddingLeft,rowGap:style.rowGap,columnGap:style.columnGap}})()");
    assert.equal(observations.viewConfigurationGeometry.paddingTop, "4px"); for (const key of ["paddingRight", "paddingBottom", "paddingLeft", "rowGap", "columnGap"]) assert.equal(observations.viewConfigurationGeometry[key], "8px", "The actual default inline configuration spacing matches its retained native rule");
    const added = sourceData((await state()).source).views.length;
    await save("Add unattached named view", () => key("Enter", "Enter", 13), [["views", added]], (data, after) => { assert.equal(data.views[added].name, "Scratch λ"); assert.equal(data.views[added].type, "table"); assert.equal(after.selected, "Scratch λ"); });
    await save("Rename using the same native input", async () => { await fill("[data-bases-inline-view-name]", "Working λ"); await key("Enter", "Enter", 13); }, [["views", added, "name"]], (data, after) => { assert.equal(data.views[added].name, "Working λ"); assert.equal(after.selected, "Working λ"); assert.deepEqual(after.modelOrder, ["file.name"]); assert.deepEqual(after.columns, ["file.name"], "The new view keeps its Name column while its configuration is still open"); });
    await close();
    observations.addedView = await evaluate("(()=>{const p=__basesInlineRuntime;p.assert();if(!p.owner())throw Error('The original added view owner changed');const v=p.view;return{selected:v.selected,columns:[...v.table.querySelectorAll('thead th [data-bases-sort]')].map(n=>n.dataset.basesSort),rows:[...v.table.querySelectorAll('tr[data-bases-row]')].map(row=>({path:row.dataset.basesRow,visible:row.checkVisibility(),cells:[...row.querySelectorAll('td[data-bases-cell]')].map(cell=>({key:cell.dataset.basesCell,text:cell.textContent,visible:cell.checkVisibility(),rect:cell.getBoundingClientRect().toJSON()}))}))}})()");
    assert.equal(observations.addedView.selected, "Working λ"); assert.deepEqual(observations.addedView.columns, ["file.name"]);
    assert.deepEqual(observations.addedView.rows.map(row => row.path).sort(), rowFiles.map(([path]) => path).sort());
    for (const row of observations.addedView.rows) { assert.equal(row.visible, true); assert.equal(row.cells.length, 1); const cell = row.cells[0]; assert.equal(cell.key, "file.name"); assert.equal(cell.text, row.path.slice(row.path.lastIndexOf("/") + 1)); assert.equal(cell.visible, true); assert.ok(cell.rect.width > 0 && cell.rect.height > 0, "The added native Table displays each real file name"); }
    await chooseView("Table"); await open("views"); await click('[data-bases-inline-configure-view="List"]');
    await save("Configure inactive List separator", () => fill('[data-bases-inline-layout-option="separator"]', " · "), [["views", 1, "separator"]], (data, after) => { assert.equal(data.views[1].separator, " · "); assert.equal(after.selected, "Table"); });
    await save("Configure inactive layout without activation", () => select("[data-bases-inline-view-type]", "cards"), [["views", 1, "type"]], (data, after) => { assert.equal(data.views[1].type, "cards"); assert.equal(data.views[1].separator, " · "); assert.equal(after.selected, "Table"); });
    await save("Restore List while retaining Cards data", () => select("[data-bases-inline-view-type]", "list"), [["views", 1, "type"]], data => assert.equal(data.views[1].separator, " · "));
    await capture?.("bases-inline-views-config"); await close();
    pass("R1: Trusted Views selection is source-passive; Add/rename/configuration save directly through the same inline owner, retain exact YAML and keep an inactive view inactive.");

    stage = "R2 zero columns and real sort priority"; await open("properties");
    await save("Hide all displayed properties", () => click("[data-bases-inline-hide-all]"), [["views", 0, "order"]], (data, after) => { assert.deepEqual(data.views[0].order, []); assert.deepEqual(after.columns, []); assert.equal(after.rows.length, 3); });
    await save("Show file name", () => click('[data-bases-inline-property="file.name"]'), [["views", 0, "order"]], data => assert.deepEqual(data.views[0].order, ["file.name"]));
    await save("Show amount", () => click('[data-bases-inline-property="note.amount"]'), [["views", 0, "order"]], data => assert.deepEqual(data.views[0].order, ["file.name", "note.amount"]));
    await save("Reorder real visible columns", () => click('[data-bases-inline-property-up="note.amount"]'), [["views", 0, "order"]], (data, after) => { assert.deepEqual(data.views[0].order, ["note.amount", "file.name"]); assert.deepEqual(after.columns, ["note.amount", "file.name"]); });
    await close(); await open("sort");
    await save("Change first sort direction", () => choosePicker('[data-bases-inline-sort-property="note.amount"] [aria-label="Sort direction"]', "DESC"), [["views", 0, "sort"]], (data, after) => { assert.equal(data.views[0].sort[0].direction, "DESC"); assert.deepEqual(after.rows, [rowsFolder + "/C.md", rowsFolder + "/A.md", rowsFolder + "/B.md"]); assert.equal(data.views[0].sort[0].futureSort.precise, 9007199254740995n); });
    await save("Change sort priority", () => click('[data-bases-inline-sort-property="file.name"] [aria-label="Move sort up"]'), [["views", 0, "sort"]], (data, after) => { assert.equal(data.views[0].sort[0].property, "file.name"); assert.deepEqual(after.rows, [rowsFolder + "/C.md", rowsFolder + "/B.md", rowsFolder + "/A.md"]); });
    await capture?.("bases-inline-properties-sort"); await close();
    pass("R2: Native Hide all really exposes zero columns, visible property controls restore/reorder them, and two real sort priorities change query rows while unknown sort data stays exact.");

    stage = "R3 native unlimited limits"; await open("results");
    await noSave("Untouched unlimited accepts explicit zero without writing defaults", () => fill("[data-bases-inline-limit]", "0"));
    await save("Positive result limit", () => fill("[data-bases-inline-limit]", "1"), [["views", 0, "limit"]], (data, after) => { assert.equal(data.views[0].limit, 1n); assert.equal(after.rows.length, 1); });
    await save("Zero is native unlimited", () => fill("[data-bases-inline-limit]", "0"), [["views", 0, "limit"]], (data, after) => { assert.equal(data.views[0].limit, null); assert.equal(after.rows.length, 3); });
    await noSave("Blank keeps unlimited without another save", () => fill("[data-bases-inline-limit]", ""));
    await save("Safe positive native limit above legacy cap", () => fill("[data-bases-inline-limit]", "10001"), [["views", 0, "limit"]], (data, after) => { assert.equal(data.views[0].limit, 10001n); assert.equal(after.rows.length, 3); });
    await save("Blank clears a positive limit", () => fill("[data-bases-inline-limit]", ""), [["views", 0, "limit"]], (data, after) => { assert.equal(data.views[0].limit, null); assert.equal(after.rows.length, 3); });
    await capture?.("bases-inline-results"); await close();
    observations.richExport = await checkInlineBaseExports({ ...tools, click }, { leafId: id, headers: ["amount", "name"], rows: [["2", "C.md"], ["1", "B.md"], ["2", "A.md"]], title: "Table" });
    pass("R3: Actual inline 0/blank limits mean unlimited, safe positive limits above 10,000 persist, real rows obey positive limits, and no-op unlimited input does not materialize a setting.");

    stage = "R4 real CM formulas, invalid filters and typed manual groups"; await open("properties"); await click('[data-bases-inline-edit-property="formula.twice"]');
    const formula = '[data-bases-inline-formula-input="twice"]';
    await evaluate(`(()=>{const p=__basesInlineRuntime,n=document.querySelector(${q(formula)}),View=app.plugins.modules['@codemirror/view'].EditorView;p.formulaNode=n;p.formulaEditor=View.findFromDOM(n);if(!p.formulaEditor||p.formulaEditor.contentDOM!==n)throw Error('The real original formula CM child is unavailable')})()`);
    await save("Persist invalid formula text", async () => { await fill(formula, "amount +"); await key("Tab", "Tab", 9); }, [["formulas", "twice"]], (data, after) => { assert.equal(data.formulas.twice, "amount +"); assert.ok(after.formulaErrors.includes("twice")); });
    await save("Correct formula in the same CM child", async () => { await fill(formula, "amount * 3"); await key("Tab", "Tab", 9); }, [["formulas", "twice"]], (data, after) => { assert.equal(data.formulas.twice, "amount * 3"); assert.deepEqual(after.formulaErrors, []); });
    observations.formulaChild = await evaluate(`(()=>{const p=__basesInlineRuntime,n=document.querySelector(${q(formula)}),View=app.plugins.modules['@codemirror/view'].EditorView;return{sameInput:n===p.formulaNode,connected:n.isConnected,sameEditor:View.findFromDOM(n)===p.formulaEditor,text:p.formulaEditor.state.doc.toString()}})()`);
    assert.deepEqual(observations.formulaChild, { sameInput: true, connected: true, sameEditor: true, text: "amount * 3" });
    await close(); await open("filter"); let filter;
    await noSave("An empty condition and its advanced editor remain local", async () => {
      await evaluate("(()=>{const p=__basesInlineRuntime;p.assert();const popup=p.view.inlinePopover?.element,section=popup?.querySelector('[data-bases-filter-scope=view]');if(!p.owner()||popup?.dataset.basesInlineKind!=='filter'||!section?.isConnected||!section.checkVisibility())throw Error('The original selected-view filter section is unavailable');p.filterSetup={popup,section,rows:new Set(section.querySelectorAll('[data-bases-filter-node]'))}})()");
      await click('[data-bases-filter-scope="view"] > .bases-toolbar-section-content > .filter-group > .filter-group-actions > [data-bases-filter-add="condition"]');
      const node = await evaluate("(()=>{const p=__basesInlineRuntime,c=p.filterSetup;if(!p.owner()||p.view.inlinePopover?.element!==c.popup||c.popup.querySelector('[data-bases-filter-scope=view]')!==c.section||!c.section.isConnected)throw Error('The original filter section changed while adding a condition');const added=[...c.section.querySelectorAll('[data-bases-filter-node]')].filter(row=>!c.rows.has(row));if(added.length!==1||added[0].dataset.basesFilterScopeOwner!=='view'||!added[0].querySelector('[data-bases-filter-advanced]'))throw Error('The new owned condition row is ambiguous');c.row=added[0];return c.row.dataset.basesFilterNode})()");
      const row = `[data-bases-filter-scope="view"] [data-bases-filter-node=${q(node)}]`; await click(row + " [data-bases-filter-advanced]"); filter = row + " [data-bases-filter-expression]";
      observations.emptyAdvancedFilter = await evaluate("(()=>{const p=__basesInlineRuntime,c=p.filterSetup,n=c.row.querySelector('[data-bases-filter-expression]'),View=app.plugins.modules['@codemirror/view'].EditorView,editor=n&&View.findFromDOM(n);return{owner:p.owner()&&p.view.inlinePopover?.element===c.popup&&c.row.isConnected&&c.section.contains(c.row),node:c.row.dataset.basesFilterNode,scope:c.row.dataset.basesFilterScopeOwner,realEditor:Boolean(editor&&editor.contentDOM===n),empty:editor?.state.doc.length===0,visible:Boolean(n?.checkVisibility())}})()");
      for (const key of ["owner", "realEditor", "empty", "visible"]) assert.equal(observations.emptyAdvancedFilter[key], true); assert.equal(observations.emptyAdvancedFilter.scope, "view");
    });
    await save("Persist invalid advanced filter", async () => { await fill(filter, "amount >"); await key("Tab", "Tab", 9); }, [["views", 0, "filters"]], (data, after) => { assert.ok(JSON.stringify(data.views[0].filters).includes("amount >")); assert.equal(after.rows.length, 0); assert.ok(after.issues.length > 0); });
    await save("Correct selected-view filter", async () => { await fill(filter, "amount >= 2"); await key("Tab", "Tab", 9); }, [["views", 0, "filters"]], (data, after) => { assert.equal(data.filters, 'file.inFolder("' + rowsFolder + '")'); assert.equal(after.rows.length, 2); });
    await click('[data-bases-filter-scope="global"] > .bases-toolbar-section-header');
    const globalFilter = '[data-bases-filter-scope="global"] [data-bases-filter-expression]';
    await save("Global filter remains independent of the selected-view filter", async () => { await fill(globalFilter, 'file.inFolder("' + rowsFolder + '") && status == "closed"'); await key("Tab", "Tab", 9); }, [["filters"]], (data, after) => { assert.ok(JSON.stringify(data.views[0].filters).includes("amount >= 2")); assert.equal(after.rows.length, 0); });
    await close(); await noSave("Global filter affects another view without copying the first view filter", () => chooseView("List")); assert.deepEqual((await state()).rows, [rowsFolder + "/B.md"]); await noSave("Return to independently filtered Table", () => chooseView("Table")); assert.deepEqual((await state()).rows, []);
    await open("filter"); await click('[data-bases-filter-scope="global"] > .bases-toolbar-section-header');
    await save("Restore global folder condition through its real CM editor", async () => { await fill(globalFilter, 'file.inFolder("' + rowsFolder + '")'); await key("Tab", "Tab", 9); }, [["filters"]], (data, after) => { assert.ok(JSON.stringify(data.views[0].filters).includes("amount >= 2")); assert.equal(after.rows.length, 2); });
    await capture?.("bases-inline-filter-corrected"); await close(); await open("group");
    await save("Group by a typed number property", () => choosePicker("[data-bases-group-property]", "note.amount"), [["views", 0, "groupBy"]], (data, after) => { assert.equal(data.views[0].groupBy.property, "note.amount"); assert.deepEqual(after.groups, ["2"]); });
    await save("Manual grouping starts with all groups hidden", () => choosePicker("[data-bases-group-direction]", "MANUAL"), [["views", 0, "groupOrder"]], (data, after) => { assert.deepEqual(data.views[0].groupOrder, []); assert.equal(after.rows.length, 0); });
    await save("Restore one actual typed numeric group", async () => { const label = await evaluate("[...document.querySelectorAll('[data-bases-group-value]')].find(n=>n.querySelector('.bases-toolbar-menu-item-name')?.textContent==='2')?.dataset.basesGroupValue"); assert.equal(typeof label, "string"); await click(`[data-bases-group-value=${q(label)}] [data-bases-group-visible]`); }, [["views", 0, "groupOrder"]], (data, after) => { assert.deepEqual(data.views[0].groupOrder, [2n]); assert.equal(after.rows.length, 2); });
    await capture?.("bases-inline-manual-group");
    await save("Automatic grouping removes only manual order", () => choosePicker("[data-bases-group-direction]", "DESC"), [["views", 0, "groupBy"], ["views", 0, "groupOrder"]], data => { assert.equal(data.views[0].groupBy.direction, "DESC"); assert.equal(Object.hasOwn(data.views[0], "groupOrder"), false); });
    await save("Remove grouping through its visible control", () => click("[data-bases-group-remove]"), [["views", 0, "groupBy"]], data => assert.equal(Object.hasOwn(data.views[0], "groupBy"), false)); await close();
    pass("R4: Real CodeMirror formula/filter editors persist invalid text and bounded query errors, recover in place, isolate view/global filters, and typed Manual [] hides all until an actual numeric group is shown.");

    stage = "R5 two queued acknowledgements on one focused input"; await open("results");
    await evaluate("__basesInlineRuntime.queuedInput=document.querySelector('[data-bases-inline-limit]');__basesInlineRuntime.queuedPopup=__basesInlineRuntime.view.inlinePopover.element");
    const queuedBefore = await state(); await evaluate(invoke(armInlineRead));
    await fill("[data-bases-inline-limit]", "1"); await wait("__basesInlineRuntime.gate.entered", "the first actual own-path source proof reaches its declared IO gate"); await fill("[data-bases-inline-limit]", "2");
    observations.queued = await evaluate("(()=>{const p=__basesInlineRuntime;return{sameInput:document.querySelector('[data-bases-inline-limit]')===p.queuedInput,focused:document.activeElement===p.queuedInput,connected:p.queuedInput.isConnected,popup:p.view.inlinePopover.element===p.queuedPopup,pending:p.view.inlineAuthoring.pending,value:p.queuedInput.value,status:p.queuedPopup.querySelector('[role=status]').textContent}})()");
    for (const key of ["sameInput", "focused", "connected", "popup", "pending"]) assert.equal(observations.queued[key], true); assert.equal(observations.queued.value, "2");
    await evaluate(invoke(releaseInlineRead)); await complete(); const queuedAfter = await state(); assert.equal(queuedAfter.writes - queuedBefore.writes, 2); assert.notEqual(queuedAfter.version, queuedBefore.version); assert.equal(sourceData(queuedAfter.source).views[0].limit, 2n);
    assert.equal(queuedAfter.writeAcks - queuedBefore.writeAcks, 2); assert.equal(queuedAfter.writePending, 0); assert.equal(queuedAfter.writeRejected, 0);
    assert.equal(await evaluate("document.querySelector('[data-bases-inline-limit]')===__basesInlineRuntime.queuedInput&&document.activeElement===__basesInlineRuntime.queuedInput&&__basesInlineRuntime.view.inlinePopover.element===__basesInlineRuntime.queuedPopup"), true);
    sourceTransition(queuedBefore.source, queuedAfter.source, [["views", 0, "limit"]]); assert.equal(await readFile(join(directory, basePath), "utf8"), "\ufeff" + queuedAfter.source); knownBaseBytes = "\ufeff" + queuedAfter.source; await owners(); await exactNotes(); observations.readBoundaries.push(await evaluate(invoke(restoreInlineRead))); await capture?.("bases-inline-queued-ack"); await close();
    pass("R5: Two trusted edits queue behind a declared real read boundary and save twice through their own acknowledged versions; the literal original number input, popup and user focus survive both acknowledgements.");

    stage = "R6 physical conflict and normal owner retirement"; await open("results"); await evaluate(invoke(armInlineRead)); await fill("[data-bases-inline-limit]", "4"); await wait("__basesInlineRuntime.gate.entered", "the conflict attempt reaches physical verification");
    const conflictBefore = await state(), bytes = await readFile(join(directory, basePath), "utf8"), external = bytes + "# owned external conflict λ\r\n";
    assert.equal(bytes, "\ufeff" + conflictBefore.source); assert.equal(await evaluate("__basesInlineRuntime.owner()"), true); await writeFile(join(directory, basePath), external); knownBaseBytes = external;
    await evaluate(invoke(releaseInlineRead)); await wait("!__basesInlineRuntime.gate.context.pending&&Boolean(__basesInlineRuntime.gate.context.error)", "the actual external version refuses before a save");
    observations.conflict = { boundary: await evaluate(invoke(restoreInlineRead)), state: await state(), physicalSha256: hash(external) };
    assert.equal(observations.conflict.state.writes, conflictBefore.writes); assert.equal(await readFile(join(directory, basePath), "utf8"), external);
    const draft = await evaluate("document.querySelector('[data-bases-inline-limit]')?.value"); assert.equal(draft, "4"); await capture?.("bases-inline-conflict"); await close();
    await evaluate("(async()=>{const p=__basesInlineRuntime;p.assert();await p.view.reload(true)})()"); await complete(); assert.equal((await state()).source, external.slice(1));
    await open("results"); await evaluate(invoke(armInlineRead)); await fill("[data-bases-inline-limit]", "5"); await wait("__basesInlineRuntime.gate.entered", "the retired attempt reaches the same actual read boundary"); const retirementBefore = await state();
    observations.retirementHandoff = await evaluate(invoke(closeInlineRetirement, originalInlineOwners));
    await wait("!__basesInlineRuntime.gate.context.pending", "a normally closed view retires its queued mutation"); observations.retirement = { boundary: await evaluate(invoke(restoreInlineRead)), writes: await evaluate("__basesInlineRuntime.writes.length"), oldClosed: await evaluate("!__basesInlineRuntime.retiredView.isLoaded&&!__basesInlineRuntime.retiredView.containerEl.isConnected&&!app.workspace.getLeafById(__basesInlineRuntime.retiredLeaf.id)") };
    assert.equal(observations.retirement.writes, retirementBefore.writes); assert.equal(observations.retirement.oldClosed, true); assert.equal(typeof observations.retirement.boundary.error, "string"); assert.ok(observations.retirement.boundary.error.length > 0); assert.equal(await readFile(join(directory, basePath), "utf8"), external); await owners(); await exactNotes();
    observations.retirement.successor = await evaluate(invoke(adoptInlineRetirementSuccessor, originalInlineOwners)); id = await evaluate("__basesInlineRuntime.leaf.id"); pane = `[data-bases-view=${q(id)}]`; await complete();
    pass("R6: An exact owned external byte/version replacement refuses without overwrite and retains the visible draft; a separately held attempt cannot save after normal leaf close. Genuine cached readonly is not spoofed by these writable hosts.");

    stage = "R7 actual narrow keyboard controls"; observations.narrowLayout = await evaluate(invoke(prepareInlineNarrow)); await command("Emulation.setDeviceMetricsOverride", { width: 360, height: 800, deviceScaleFactor: 1, mobile: false }); metrics = true;
    await open("views"); await fill("[data-bases-inline-view-search]", "Table"); await key("ArrowRight", "ArrowRight", 39);
    await wait("Boolean(document.querySelector('[data-bases-inline-view-name]')?.checkVisibility())", "trusted ArrowRight opens current inline configuration");
    observations.narrow = await evaluate("(()=>{const p=__basesInlineRuntime,n=p.view.inlinePopover.element,r=n.getBoundingClientRect();return{width:innerWidth,panel:r.toJSON(),inputs:[...n.querySelectorAll('input,select,button')].filter(x=>x.checkVisibility()).map(x=>({label:x.getAttribute('aria-label'),rect:x.getBoundingClientRect().toJSON()}))}})()");
    assert.equal(observations.narrow.width, 360); assert.ok(observations.narrow.panel.left >= 0 && observations.narrow.panel.right <= 360); for (const input of observations.narrow.inputs) assert.ok(input.rect.width > 0 && input.rect.left >= 0 && input.rect.right <= 361);
    await noSave("Native name Escape restores a cancelled draft", async () => { await fill("[data-bases-inline-view-name]", "Cancelled draft"); await key("Escape", "Escape", 27); assert.equal(await evaluate("document.querySelector('[data-bases-inline-view-name]').value"), "Table"); });
    await capture?.("bases-inline-narrow-configuration"); await close(); await command("Emulation.clearDeviceMetricsOverride"); metrics = false; observations.narrowLayoutRestored = await evaluate(invoke(restoreInlineNarrow));
    pass("R7: At 360px real search/ArrowRight opens a viewport-bounded configuration page; trusted native Tab/select navigation and name Escape stay reachable without opening system dropdowns or replacing source.");

    stage = "R8 Source-only refusal, advanced cancel and restoration"; await chooseView("Source only"); await open("views"); await click('[data-bases-inline-configure-view="Source only"]');
    await noSave("Anchored field remains Source-only", async () => { await select('[data-bases-inline-layout-option="rowHeight"]', "tall"); await wait("__basesInlineRuntime.view.inlinePopover.element.querySelector('[role=status]')?.textContent.includes('Source')", "the ambiguous anchored scalar is refused visibly"); }); await close();
    const tabHeader = `[data-tab-id=${q(id)}]`;
    await noSave("The visible original tab header opens its real menu without a source write", async () => {
      observations.advancedTabMenuBefore = await evaluate(invoke(captureInlineTabMenu)); await focusTab(tabHeader);
      assert.equal(await evaluate("(()=>{const p=__basesInlineRuntime,c=p.tabMenuLease;return c.current()&&p.tabTarget===c.header&&c.doc.activeElement===c.header})()"), true, "Trusted Tab reaches the exact original visible tab header");
      await key("F10", "F10", 121, 8);
      await wait("(()=>{const p=__basesInlineRuntime,c=p.tabMenuLease,n=c.doc.querySelector('.menu[data-tab-menu='+JSON.stringify(c.leaf.id)+']');return c.current()&&n?.isConnected&&n.ownerDocument===c.doc&&n.checkVisibility()})()", "trusted Shift+F10 opens the actual menu for the original tab");
      observations.advancedTabMenu = await evaluate("(()=>{const p=__basesInlineRuntime,c=p.tabMenuLease,n=c.doc.querySelector('.menu[data-tab-menu='+JSON.stringify(c.leaf.id)+']');return{leaf:c.leaf.id,current:c.current(),sameHeader:p.leaf.tabHeaderEl===c.header,sameDocument:n?.ownerDocument===c.doc,sourceUnchanged:p.view.getViewData()===c.source,version:p.view.savedDocument?.version,selected:p.view.selected,menuOwner:n?.dataset.tabMenu,keys:c.keys.map(({event,...record})=>({...record,preventedAfterDispatch:event.defaultPrevented}))}})()");
      const opened = observations.advancedTabMenu; for (const key of ["current", "sameHeader", "sameDocument", "sourceUnchanged"]) assert.equal(opened[key], true); assert.equal(opened.leaf, id); assert.equal(opened.menuOwner, id); assert.equal(opened.version, observations.advancedTabMenuBefore.version); assert.equal(opened.selected, observations.advancedTabMenuBefore.selected);
      assert.equal(opened.keys.length, 2); assert.deepEqual(opened.keys.map(event => event.type), ["keydown", "keyup"]); for (const event of opened.keys) { assert.equal(event.trusted, true); assert.equal(event.current, true); assert.equal(event.ownedTarget, true); assert.equal(event.shiftKey, true); for (const key of ["altKey", "ctrlKey", "metaKey", "composing"]) assert.equal(event[key], false); } assert.equal(opened.keys[0].originalHeader, true); assert.equal(opened.keys[0].preventedAfterDispatch, true);
    });
    await wait("Boolean(document.querySelector('[data-bases-advanced-menu]')?.checkVisibility())", "the actual pane Advanced base controls submenu is present"); await click("[data-bases-advanced-menu]");
    await wait("Boolean(document.querySelector('.menu [data-bases-action=configure-view]')?.checkVisibility())", "the real advanced configuration action is reachable");
    const beforeCancel = await state(); await click('.menu [data-bases-action="configure-view"]'); await wait("Boolean(document.querySelector('[data-bases-configuration]')?.checkVisibility())", "the actual guarded advanced review opens");
    await capture?.("bases-inline-advanced-cancel"); await click("[data-bases-config-cancel]"); await complete(); const afterCancel = await state(); assert.equal(afterCancel.source, beforeCancel.source); assert.equal(afterCancel.version, beforeCancel.version); assert.equal(afterCancel.writes, beforeCancel.writes); await owners(); await exactNotes();
    observations.events = await evaluate("__basesInlineRuntime.events.map(({event,...record})=>({...record,preventedAfterDispatch:event.defaultPrevented}))");
    assert.ok(observations.events.some(event => event.type === "keydown" && event.trusted)); assert.ok(observations.events.some(event => event.type === "input" && event.trusted)); assert.ok(observations.events.every(event => event.trusted));
    observations.finalSource = await state(); observations.writeObserver = await evaluate("__basesInlineRuntime.writeObserver.diagnostics()"); assert.equal(observations.finalSource.writes, 28); assert.equal(observations.writeObserver.fulfilled, 28); assert.equal(observations.writeObserver.pending, 0); assert.equal(observations.writeObserver.rejected, 0); assert.deepEqual(observations.writeObserver.failures, []); assert.equal(observations.writeObserver.sameCallArray, true);
    for (const call of observations.writeObserver.calls) { assert.equal(call.sameReceiver, true); assert.equal(call.rootCurrentBefore, true); assert.equal(call.rootCurrentAfter, true); assert.equal(call.path, basePath); assert.equal(call.create, false); assert.equal(call.ack.path, basePath); assert.equal(call.ack.hasBom, true); assert.equal(call.ack.contentMatchesArgument, true); assert.notEqual(call.ack.version, call.expectedVersion); }
    await capture?.("bases-inline-final");
    pass("R8: Anchored layout fields refuse safely with explicit Source guidance; the real pane Advanced submenu still opens an existing configuration review whose Cancel preserves all bytes, versions and foreign Markdown histories.");
    assert.equal(checks.length, 8); report.basesInlineAuthoring.status = "passed";
  } catch (error) {
    failure = error; report.basesInlineAuthoringFailure = { stage, error: String(error?.stack ?? error), accepted: false };
    try { report.basesInlineAuthoringFailure.state = await state(); report.basesInlineAuthoringFailure.diagnostics = await evaluate("(()=>{const p=__basesInlineRuntime;return{owner:p.owner(),gate:p.gate&&{entered:p.gate.entered,forwarded:p.gate.forwarded,done:p.gate.done,released:p.gate.released,error:p.gate.context.error?.message,pending:p.gate.context.pending},writeObserver:p.writeObserver?.diagnostics(),modifyNotificationCount:p.notifications.length,modifyNotifications:p.notifications.slice(-80),recents:p.recents.diagnostics(),preferences:p.preferences.diagnostics(),events:p.events.slice(-50).map(({event,...r})=>({...r,preventedAfterDispatch:event.defaultPrevented}))}})()"); await capture?.("bases-inline-precleanup-failure"); } catch (issue) { report.basesInlineAuthoringFailure.diagnosticError = String(issue); }
    if (tools.persistEvidence) try { await tools.persistEvidence("bases-inline-primary.json", { stage, error: String(error?.stack ?? error), failure: report.basesInlineAuthoringFailure, observations }); } catch (issue) { report.basesInlineAuthoringFailure.evidenceError = String(issue); }
  } finally {
    const errors = [], run = async fn => { try { await fn(); } catch (error) { errors.push(String(error?.stack ?? error)); } };
    let writesBeforeCleanup;
    if (metrics) await run(() => command("Emulation.clearDeviceMetricsOverride"));
    if (begun) await run(async () => { if (await evaluate("Boolean(globalThis.__basesInlineRuntime?.narrowLayout)")) await evaluate(invoke(restoreInlineNarrow)); });
    if (begun) {
      await run(async () => { writesBeforeCleanup = await evaluate("__basesInlineRuntime.writes.length"); });
      await run(async () => { report.basesInlineRecents = await evaluate(invoke(closeInlineFixture)); });
      if (report.basesInlineRecents?.restored) {
        await run(async () => { for (const path of created) { assert.equal(await readFile(join(directory, path), "utf8"), path === basePath ? knownBaseBytes : rowFiles.find(([name]) => name === path)[1], "Delete only the exact acknowledged fixture bytes"); assert.equal(await evaluate("__basesInlineRuntime.current()"), true); await unlink(join(directory, path)); } for (const path of [...made].reverse()) await rmdir(join(directory, path)); observations.knownFixtureBytesVerifiedBeforeDelete = true; });
        await run(() => evaluate("(async()=>{await app.vault.refresh();await app.metadataCache.refresh();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))})()"));
        await run(async () => { report.basesInlinePreferences = await evaluate(invoke(restoreInlinePreferences)); });
      }
      await run(async () => { report.basesInlineWriteObserver = await evaluate("(()=>{const p=__basesInlineRuntime;return{...p.writeObserver.restore(),modifyNotificationCount:p.notifications.length,modifyNotifications:p.notifications.slice(-80)}})()"); for (const key of ["restored", "descriptorRestored", "prototypeUnchanged", "originalOwnerUnchanged", "sameCallArray"]) assert.equal(report.basesInlineWriteObserver[key], true, key); assert.equal(report.basesInlineWriteObserver.pending, 0); assert.equal(report.basesInlineWriteObserver.rejected, 0); assert.deepEqual(report.basesInlineWriteObserver.failures, []); assert.equal(report.basesInlineWriteObserver.calls.length, writesBeforeCleanup, "Cleanup cannot make an unexplained source write"); });
      await run(async () => {
        const proof = await owners(); report.basesInlineRestoredOwners = proof;
        report.basesInlineRestored = await evaluate("(()=>{const p=__basesInlineRuntime,w=p.workspace,r=p.recents.diagnostics(),f=p.preferences.diagnostics();return{root:p.current(),layout:JSON.stringify(w.getLayout())===p.layout,files:JSON.stringify(app.vault.getAllLoadedFiles().map(file=>({path:file.path,folder:Array.isArray(file.children)})).sort((a,b)=>a.path.localeCompare(b.path)))===JSON.stringify(p.inventory),recent:w.recentFiles===p.recentOwner&&w.recentFilesState===p.recentState&&w.recentFilesRoot===p.recentRoot&&JSON.stringify(w.recentFiles.serialize())===JSON.stringify(p.recent)&&JSON.stringify(r.opaqueBefore)===JSON.stringify(r.opaqueCurrent),sessions:w.sessions.size===p.sessions.size&&[...p.sessions].every(([path,s])=>w.sessions.get(path)===s),ownedClosed:p.owned.every(l=>!w.getLeafById(l.id)&&!l.view.isLoaded),popups:[...p.popups].every(n=>!n.isConnected),noReadWrapper:!p.gate,observersAborted:p.abort.signal.aborted,recentsRestored:r.restored&&r.disposed&&!r.failures.length,preferencesRestored:f.restored&&f.disposed}})()");
        for (const [key, value] of Object.entries(report.basesInlineRestored)) assert.equal(value, true, key); await exactNotesAfterDelete();
      });
      await run(async () => { report.basesInlineFixtureDiagnostics = await evaluate("(()=>{const p=__basesInlineRuntime;return{recents:p.recents.diagnostics(),preferences:p.preferences.diagnostics()}})()"); });
      await run(() => evaluate("(()=>{const p=__basesInlineRuntime;p.abort.abort();p.vault.offref(p.modify);p.recents.dispose();p.preferences.dispose();delete globalThis.__basesInlineRuntime})()"));
    }
    if (errors.length) { report.basesInlineAuthoringCleanup = errors; failure ??= Error(errors.join("\n")); }
  }
  async function exactNotesAfterDelete() { for (const [path, bytes] of originals) assert.deepEqual(Buffer.from(await readFile(join(directory, path))), bytes); }
  if (failure) { report.basesInlineAuthoring.status = "failed"; throw failure; } return checks;
}
