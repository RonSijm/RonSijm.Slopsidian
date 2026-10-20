import assert from "node:assert/strict";
import { captureFixtureRecents } from "./fixture-recents.mjs";
import { captureFixturePreferences } from "./fixture-preferences.mjs";

export const READONLY_BASES_INLINE_PATH = "Readonly inline controls.base";
export const READONLY_BASES_INLINE_SOURCE = "\ufeff" + [
  "# Cached read-only inline controls; retain this comment and numeric spelling.",
  "opaque: 0x1F", 'filters: \'file.ext == "md"\'', "views:", "  - type: table", "    name: Readonly table λ",
  "    order:", "      - file.name", "    limit: 1", "  - type: list", "    name: Readonly list Ω", "    order:", "      - file.name", "    limit: 1", "",
].join("\r\n");

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const owner = '[data-readonly-bases-inline="owned"]', popup = "[data-bases-inline-popover]";

function prepareOwner(fixture) {
  if (globalThis.__readonlyBasesPreparation) throw Error("Readonly preparation already owns this renderer");
  const w = app.workspace, vault = app.vault, commands = app.plugins.modules["@codemirror/commands"];
  if (!vault.readOnly || !app.githubVaults.state()?.cached || app.changingVault || app.core.busy || w.isChangingFiles || w.isChangingLayout || document.querySelector("dialog[open],.menu")) throw Error("Readonly preparation needs its real idle cached owner");
  const p = globalThis.__readonlyBasesPreparation = { vault, root: vault.rootPath, vaultRoot: vault.getRoot(), adapter: vault.adapter, workspace: w,
    document, window, fixture, provider: app.core.getEnabledPluginById("bases"), layout: JSON.stringify(w.getLayout()), recentOwner: w.recentFiles, recent: JSON.stringify(w.recentFiles.serialize()),
    leaves: w.leaves().map(leaf => { const view = leaf.view, editor = view.editor, cm = editor?.cm, session = view.session;
      return { leaf, view, file: view.file, parent: leaf.parent, root: leaf.getRoot(), document: view.containerEl.ownerDocument, state: JSON.stringify(view.getState()),
        history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex, editor, cm, doc: cm?.state.doc, selection: cm?.state.selection, session, saved: session?.document,
        text: editor?.getValue(), undo: cm && commands.undoDepth(cm.state), redo: cm && commands.redoDepth(cm.state) }; }),
    indexed: app.metadataCache.getDocuments().map(e => ({ path: e.document.file.path, text: e.text, version: e.document.version, hasBom: e.document.hasBom })),
    preferences: structuredClone(w.getViewOptions("file-explorer-sidebar")), lazy: vault.lazy, indexComplete: vault.indexComplete, pointers: [], events: [], abort: new AbortController() };
  p.current = () => app.workspace === w && app.vault === vault && vault.rootPath === p.root && vault.getRoot() === p.vaultRoot && vault.adapter === p.adapter
    && vault.readOnly && app.githubVaults.state()?.cached === true && app.core.getEnabledPluginById("bases") === p.provider && !app.changingVault && document === p.document && window === p.window && !window.closed;
  p.requireCurrent = () => { if (!p.current()) throw Error("Readonly preparation owner changed"); };
  p.proof = () => { p.requireCurrent(); return { current: true, layout: JSON.stringify(w.getLayout()) === p.layout, recents: w.recentFiles === p.recentOwner && JSON.stringify(w.recentFiles.serialize()) === p.recent,
    preferences: JSON.stringify(w.getViewOptions("file-explorer-sidebar")) === JSON.stringify(p.preferences),
    owners: p.leaves.map(o => ({ id: o.leaf.id, exact: w.getLeafById(o.leaf.id) === o.leaf && o.leaf.view === o.view && o.view.file === o.file && o.leaf.parent === o.parent && o.leaf.getRoot() === o.root
      && (!o.file || vault.getFileByPath(o.file.path) === o.file) && o.view.containerEl.ownerDocument === o.document && JSON.stringify(o.view.getState()) === o.state && JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex
      && o.view.editor === o.editor && (!o.cm || o.editor.cm === o.cm && o.cm.state.doc === o.doc && o.cm.state.selection.eq(o.selection) && o.editor.getValue() === o.text
        && commands.undoDepth(o.cm.state) === o.undo && commands.redoDepth(o.cm.state) === o.redo) && o.view.session === o.session && o.session?.document === o.saved })),
    indexedBeforeUnchanged: p.indexed.every(o => { const e = app.metadataCache.getDocument(o.path); return e?.text === o.text && e.document.version === o.version && e.document.hasBom === o.hasBom; }),
    lazy: vault.lazy, indexComplete: vault.indexComplete, counters: app.githubVaults.state().counters,
    folds: [...document.querySelectorAll("#file-explorer-view details[data-folder-path]")].map(e => ({ path: e.dataset.folderPath, open: e.open, savedOpen: !p.preferences.collapsedFolders?.includes(e.dataset.folderPath) })) }; };
  for (const type of ["mousedown", "mouseup"]) document.addEventListener(type, event => { if (p.pointer) p.pointer.events.push({ type, trusted: event.isTrusted, originalTarget: event.composedPath().includes(p.pointer.control) }); }, { capture: true, signal: p.abort.signal });
  const before = p.proof();
  const mismatches = before.folds.filter(e => e.open !== e.savedOpen).map(e => { const file = vault.getAbstractFileByPath(e.path); if (!Array.isArray(file?.children)) throw Error("Saved folder disclosure lost its real vault owner"); return { ...e, selector: '#file-explorer-view details[data-folder-path=' + JSON.stringify(e.path) + '] > summary' }; });
  return { before, mismatches, reason: "Reconcile the preceding scope's saved fold intent through the real disclosure before capturing a new fixture; prepare the genuine cached index for complete readonly export queries." };
}

async function finishPreparation() {
  const p = __readonlyBasesPreparation; p.requireCurrent(); const proof = p.proof();
  const bytes = new Uint8Array(await p.vault.readBinary(p.vault.getFileByPath(p.fixture.path))); p.requireCurrent();
  const result = { ...proof, sourceBytes: btoa(String.fromCharCode(...bytes)) === p.fixture.base64,
    indexedPaths: app.metadataCache.getDocuments().map(e => e.document.file.path).sort(), markdownPaths: p.vault.getMarkdownFiles().map(f => f.path).sort(),
    pointers: p.pointers, indexState: app.githubVaults.state(), actualReadonly: p.vault.readOnly, cached: app.githubVaults.state()?.cached === true };
  p.abort.abort(); result.observerAborted = p.abort.signal.aborted; delete globalThis.__readonlyBasesPreparation; return result;
}

async function begin(fixture, captureRecents, capturePreferences) {
  if (globalThis.__readonlyBasesInline) throw Error("Readonly inline controls already own this renderer");
  const w = app.workspace, vault = app.vault, commands = app.plugins.modules["@codemirror/commands"];
  if (!vault.readOnly || !app.githubVaults.state()?.cached || app.changingVault || app.core.busy || w.isChangingFiles || w.isChangingLayout
    || document.querySelector("dialog[open],.menu") || [...w.sessions.values()].some(s => s.dirty || s.isSaving || s.isReloading)) throw Error("An idle genuine cached readonly vault is required");
  await w.whenIdle();
  for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
  const file = vault.getFileByPath(fixture.path), original = w.leaves().map(leaf => {
    const view = leaf.view, editor = view.editor, cm = editor?.cm, session = view.session;
    return { leaf, view, parent: leaf.parent, root: leaf.getRoot(), document: view.containerEl.ownerDocument, file: view.file,
      state: JSON.stringify(view.getState()), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex, pinned: leaf.pinned, group: w.getGroup(leaf),
      editor, cm, doc: cm?.state.doc, selection: cm?.state.selection, session, saved: session?.document, sessionText: session?.text, dirty: session?.dirty,
      text: editor?.getValue(), undo: cm && commands.undoDepth(cm.state), redo: cm && commands.redoDepth(cm.state) };
  });
  if (!file || file.extension !== "base" || !original.some(o => o.editor && o.file?.extension === "md")) throw Error("Actual saved Bases and foreign Markdown owners are required");
  const p = globalThis.__readonlyBasesInline = { app, workspace: w, vault, root: vault.rootPath, vaultRoot: vault.getRoot(), adapter: vault.adapter,
    document, window, provider: app.core.getEnabledPluginById("bases"), fixture, file, original, commands, layout: JSON.stringify(w.getLayout()), restoreTree: w.snapshotTree(),
    activeLeaf: w.activeLeaf, lastFile: w.lastFile, sessions: new Map(w.sessions), configuration: JSON.stringify((await app.configuration.read("app")).data),
    types: JSON.stringify(app.metadataTypeManager.document?.data), index: app.metadataCache.getDocuments().map(e => [e.document.file.path, e.text]),
    recents: captureRecents(app, { scope: "readonly-bases-inline", createdPaths: [] }), preferences: capturePreferences(app, { scope: "readonly-bases-inline", createdFolders: [] }),
    abort: new AbortController(), events: [], pointers: [], boundary: null };
  p.current = () => globalThis.__readonlyBasesInline === p && app === p.app && app.workspace === w && app.vault === vault && vault.rootPath === p.root
    && vault.getRoot() === p.vaultRoot && vault.adapter === p.adapter && vault.readOnly && app.githubVaults.state()?.cached === true
    && app.core.getEnabledPluginById("bases") === p.provider && app.core.isEnabled("bases") && !app.changingVault && document === p.document && window === p.window && !window.closed
    && file.path === fixture.path && vault.getFileByPath(fixture.path) === file;
  p.requireCurrent = () => { if (!p.current()) throw Error("Readonly inline fixture lost its actual vault/provider/document owner"); };
  p.raw = async () => { p.requireCurrent(); const bytes = new Uint8Array(await vault.readBinary(file)); p.requireCurrent(); return btoa(String.fromCharCode(...bytes)); };
  if (await p.raw() !== fixture.base64) throw Error("Readonly cached Base bytes differ from the mounted fixture");
  for (const type of ["mousedown", "mouseup", "click", "keydown", "input"]) document.addEventListener(type, event => {
    if (!p.view?.containerEl.contains(event.target) && !p.view?.inlinePopover?.element.contains(event.target) && !event.target.closest?.("[data-bases-export]")) return;
    const record = { type, trusted: event.isTrusted, key: event.key ?? null, boundary: p.boundary,
      marker: event.target.getAttribute?.("aria-label") ?? event.target.tagName };
    p.events.push(record); if (p.pointer && ["mousedown", "mouseup"].includes(type)) p.pointer.events.push({ ...record, originalTarget: event.composedPath().includes(p.pointer.control) });
  }, { capture: true, signal: p.abort.signal });
  const leaf = p.leaf = w.getLeaf("tab");
  await leaf.setViewState({ type: "bases", state: { file: file.path }, active: false }); p.requireCurrent();
  p.view = leaf.view; p.view.containerEl.dataset.readonlyBasesInline = "owned";
  if (p.view.file !== file || p.view.getViewType() !== "bases" || !p.view.savedDocument || !p.view.model || p.view.model.views.length < 2) throw Error("The actual saved readonly Base needs two valid views");
  p.saved = p.view.savedDocument; p.source = p.view.getViewData(); p.model = p.view.model; p.names = p.model.views.map(v => v.name);
  p.selected = p.view.getState().view; p.history = JSON.stringify(leaf.history); p.historyIndex = leaf.historyIndex;
  p.recents.departTo(leaf, file); w.setActiveLeaf(leaf, { focus: false }); p.recents.endDeparture();
  return { path: file.path, version: p.saved.version, hasBom: p.saved.hasBom, source: p.source, names: p.names, selected: p.selected,
    cached: app.githubVaults.state().cached, readOnly: vault.readOnly, originalOwners: original.length, markdownOwners: original.filter(o => o.editor).length, layout: p.layout };
}

function proof(includeBase = true) {
  const p = __readonlyBasesInline, w = app.workspace; p.requireCurrent();
  const originalOwners = p.original.map(o => ({ id: o.leaf.id,
    leaf: w.getLeafById(o.leaf.id) === o.leaf, view: o.leaf.view === o.view, parent: o.leaf.parent === o.parent, root: o.leaf.getRoot() === o.root,
    document: o.view.containerEl.ownerDocument === o.document, file: o.view.file === o.file, state: JSON.stringify(o.view.getState()) === o.state,
    history: JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex, pinned: o.leaf.pinned === o.pinned, group: w.getGroup(o.leaf) === o.group,
    editor: o.view.editor === o.editor, cm: !o.editor || o.editor.cm === o.cm, doc: !o.cm || o.cm.state.doc === o.doc,
    selection: !o.cm || o.cm.state.selection.eq(o.selection), undo: !o.cm || p.commands.undoDepth(o.cm.state) === o.undo, redo: !o.cm || p.commands.redoDepth(o.cm.state) === o.redo,
    session: o.view.session === o.session, saved: o.session?.document === o.saved, sessionText: o.session?.text === o.sessionText, dirty: o.session?.dirty === o.dirty,
    text: o.editor?.getValue() === o.text }));
  const view = p.view;
  return { current: p.current(), actualReadOnly: p.vault.readOnly, cached: app.githubVaults.state()?.cached === true, originalOwners,
    base: !includeBase ? null : { leaf: w.getLeafById(p.leaf.id) === p.leaf, view: p.leaf.view === view && view.isLoaded, file: view.file === p.file && p.vault.getFileByPath(p.file.path) === p.file,
      source: view.getViewData() === p.source, saved: view.savedDocument === p.saved && view.savedDocument.version === p.saved.version && view.savedDocument.content === p.source,
      hasBom: view.savedDocument.hasBom === p.saved.hasBom, model: view.model === p.model, history: JSON.stringify(p.leaf.history) === p.history && p.leaf.historyIndex === p.historyIndex,
      clean: !view.isDirty && !view.isSaving, pending: Boolean(view.inlineAuthoring?.pending), selected: view.getState().view },
    query: { complete: view.contentEl.dataset.basesComplete ?? null, exportDisabled: view.exportButton.disabled, visible: view.containerEl.checkVisibility(),
      status: view.status.textContent, error: view.error.textContent, issues: view.issues.textContent, worker: Boolean(view.worker), debounce: view.debounce !== null,
      lazy: p.vault.lazy, indexComplete: p.vault.indexComplete, serial: view.serial, exportEpoch: view.exportEpoch, exportQuery: Boolean(view.exportQuery) },
    preferences: { helper: p.preferences.diagnostics(), actualFolds: [...document.querySelectorAll("#file-explorer-view details[data-folder-path]")].map(e => ({ path: e.dataset.folderPath, open: e.open })) },
    events: p.events, cachedCounters: app.githubVaults.state().counters };
}

async function pointFor(selector, inspectOnly = false, preparation = false) {
  const p = preparation ? __readonlyBasesPreparation : __readonlyBasesInline; p.requireCurrent(); let prior = "", stable = 0; const samples = [];
  const control = document.querySelector(selector);
  if (!control?.isConnected || control.ownerDocument !== p.document) throw Error("Missing original readonly control: " + selector);
  control.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  for (let frame = 0; frame < 180; frame++) {
    await new Promise(requestAnimationFrame); p.requireCurrent();
    if (!control.isConnected || document.querySelector(selector) !== control) throw Error("Readonly control was replaced before its gesture");
    const r = control.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y), shape = JSON.stringify([r.x, r.y, r.width, r.height]);
    const reachable = control.checkVisibility() && !control.disabled && r.width > 0 && r.height > 0 && x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && (hit === control || control.contains(hit));
    stable = reachable && shape === prior ? stable + 1 : reachable ? 1 : 0; prior = shape;
    samples.push({ frame, stable, reachable, rect: r.toJSON(), hit: hit?.tagName }); if (samples.length > 6) samples.shift();
    if (stable >= 3) { if (!inspectOnly) p.pointer = { selector, control, samples, events: [] }; return { x, y, samples, reachable: true }; }
  }
  throw Error("Readonly control never became stable and unobscured: " + JSON.stringify(samples));
}

function refusalBoundary(kind) {
  const p = __readonlyBasesInline, view = p.view, pop = view.inlinePopover?.element, actor = view.inlineAuthoring;
  p.requireCurrent(); if (!pop?.isConnected || !actor?.readOnly || !actor.current()) throw Error("No actual owned readonly inline actor");
  const before = { source: view.getViewData(), selected: view.getState().view, version: view.savedDocument.version, pending: actor.pending };
  p.boundary = "declared-disabled-" + kind + "-handler";
  try {
    if (kind === "configure") {
      const button = pop.querySelector("[data-bases-inline-configure-view]"); if (!button?.disabled) throw Error("Configure must actually be disabled");
      button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    } else {
      const input = pop.querySelector("[data-bases-inline-limit]"), show = pop.querySelector("[data-bases-inline-show-all]");
      if (!input?.disabled || !show?.disabled) throw Error("Readonly results mutation controls must actually be disabled");
      const previous = input.value;
      try { input.value = "2"; input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "2" })); }
      finally { if (input.isConnected && input.disabled) input.value = previous; }
      show.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    }
  } finally { p.boundary = null; }
  const after = { source: view.getViewData(), selected: view.getState().view, version: view.savedDocument.version, pending: actor.pending };
  return { boundary: "renderer dispatch to the real disabled controls; no capability or readonly flag changes", kind, before, after,
    configurationAbsent: !pop.querySelector("[data-bases-inline-view-configuration]"), readonly: actor.readOnly };
}

async function cleanup(prove) {
  const p = __readonlyBasesInline, w = app.workspace; p.requireCurrent();
  p.view.modal?.close(); p.view.inlinePopover?.close("dispose");
  if (p.view.inlineAuthoring) await p.view.inlineAuthoring.settled();
  if (w.getLeafById(p.leaf.id) !== p.leaf || p.leaf.view !== p.view || p.view.file !== p.file || p.view.getViewData() !== p.source
    || p.view.savedDocument.version !== p.saved.version || p.view.isDirty || p.view.isSaving) throw Error("Refuse cleanup of an unrelated Bases owner");
  if (await p.raw() !== p.fixture.base64) throw Error("Readonly Base bytes changed before cleanup");
  await w.closeLeaf(p.leaf); p.requireCurrent();
  for (const o of p.original) if (w.getLeafById(o.leaf.id) !== o.leaf || o.leaf.view !== o.view || o.leaf.parent !== o.parent || o.view.containerEl.ownerDocument !== o.document) throw Error("An original owner changed before layout restoration");
  p.restoreTree(); w.lastFile = p.lastFile; await w.whenIdle();
  let previous = "", stable = 0;
  for (let frame = 0; frame < 180; frame++) { await new Promise(requestAnimationFrame); p.requireCurrent(); const layout = JSON.stringify(w.getLayout()); stable = layout === previous ? stable + 1 : 1; previous = layout; if (stable >= 3) break; if (frame === 179) throw Error("Readonly cleanup layout did not settle"); }
  const projected = p.preferences.project(w.getLayout()); if (JSON.stringify(projected.layout) !== p.layout) throw Error("Unrelated readonly layout changed");
  const recents = p.recents.restore(), preferences = p.preferences.restore(); await w.flushLayout();
  const final = prove(false);
  const result = { layout: JSON.stringify(w.getLayout()) === p.layout, activeLeaf: w.activeLeaf === p.activeLeaf, sourceBytes: await p.raw() === p.fixture.base64,
    closed: w.getLeafById(p.leaf.id) !== p.leaf && !p.view.isLoaded, session: w.sessions.get(p.file.path) === p.sessions.get(p.file.path),
    originalOwners: final.originalOwners, configuration: JSON.stringify((await app.configuration.read("app")).data) === p.configuration,
    types: JSON.stringify(app.metadataTypeManager.document?.data) === p.types, index: JSON.stringify(app.metadataCache.getDocuments().map(e => [e.document.file.path, e.text])) === JSON.stringify(p.index),
    recents, preferences, beforeLayout: p.layout, afterLayout: JSON.stringify(w.getLayout()), current: p.current(), actualReadOnly: app.vault.readOnly };
  p.abort.abort(); p.recents.dispose(); p.preferences.dispose();
  result.observerAborted = p.abort.signal.aborted; result.diagnostics = { recents: p.recents.diagnostics(), preferences: p.preferences.diagnostics() };
  delete globalThis.__readonlyBasesInline; return result;
}

/** Genuine cached adapter and saved files; no OS clipboard or download publication is invoked. */
export async function checkReadOnlyBasesInline(tools) {
  const { report, evaluate, command, press } = tools, wait = tools.wait ?? tools.waitFor, capture = tools.capture ?? tools.screenshot;
  const fixture = tools.fixture ?? { path: READONLY_BASES_INLINE_PATH, base64: Buffer.from(READONLY_BASES_INLINE_SOURCE).toString("base64") };
  const checks = [], observations = { pointers: [], boundaries: [], passiveProofs: [] }; let begun = false, error, stage = "begin";
  report.readOnlyBasesInline = { status: "running", scope: "genuine cached-readonly Bases Views and Results", checks, observations,
    realOsClipboard: false, downloadPublicationAttempted: false, mutationCapabilityManufactured: false, trustedCdpInput: true, originalRuntime: false };
  const pass = message => { checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  const idle = () => wait('!app.core.busy&&!app.changingVault&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading)', "readonly Bases queues idle");
  const assertOwners = value => { for (const o of value) for (const [key, flag] of Object.entries(o)) if (key !== "id") assert.equal(flag, true, "unchanged foreign owner " + o.id + " " + key); };
  const passive = async () => {
    await idle(); const value = await evaluate(invoke(proof)); assert.equal(value.current, true); assert.equal(value.actualReadOnly, true); assert.equal(value.cached, true); assertOwners(value.originalOwners);
    for (const [key, flag] of Object.entries(value.base)) if (!["selected", "pending"].includes(key)) assert.equal(flag, true, "readonly Base " + key);
    assert.equal(value.base.pending, false); assert.equal(value.cachedCounters.raw + value.cachedCounters.api, 0); assert.equal(await evaluate("__readonlyBasesInline.raw()"), fixture.base64);
    observations.passiveProofs.push(value); return value;
  };
  const pointer = async (selector, preparation = false) => {
    const point = await evaluate(invoke(pointFor, selector, false, preparation)); await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
    await evaluate(invoke((selector, point, preparation) => { const p = preparation ? __readonlyBasesPreparation : __readonlyBasesInline, c = p.pointer.control, r = c.getBoundingClientRect(), hit = document.elementFromPoint(point.x, point.y); p.requireCurrent();
      if (c !== document.querySelector(selector) || !c.isConnected || !(hit === c || c.contains(hit)) || Math.abs(r.left + r.width / 2 - point.x) > .25 || Math.abs(r.top + r.height / 2 - point.y) > .25) throw Error("Readonly control moved before its one press"); }, selector, point, preparation));
    await command("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", buttons: 1, clickCount: 1 });
    await command("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", buttons: 0, clickCount: 1 });
    const receipt = await evaluate(invoke(preparation => { const p = preparation ? __readonlyBasesPreparation : __readonlyBasesInline,
      r = { selector: p.pointer.selector, samples: p.pointer.samples, events: p.pointer.events }; p.pointers.push(r); p.pointer = null; return r; }, preparation));
    for (const type of ["mousedown", "mouseup"]) assert.ok(receipt.events.some(e => e.type === type && e.trusted && e.originalTarget), "actual owned trusted readonly " + type); observations.pointers.push(receipt);
  };
  const search = async text => { const selector = popup + " [data-bases-inline-view-search]"; await pointer(selector); await press("a", "KeyA", 65, 2); await command("Input.insertText", { text });
    assert.equal(await evaluate(invoke((selector, text) => { const e = document.querySelector(selector); return document.activeElement === e && e.value === text; }, selector, text)), true);
    assert.equal(await evaluate('__readonlyBasesInline.events.some(e=>e.type==="input"&&e.trusted&&e.boundary===null)'), true); };
  const open = async kind => { await pointer(owner + ' [data-bases-toolbar-control="' + kind + '"]'); await wait(`Boolean(document.querySelector(${q(popup + (kind === "views" ? " [data-bases-inline-views]" : " [data-bases-inline-results]"))}))`, "actual readonly " + kind + " popover"); };
  try {
    stage = "genuine cached index and saved fold preparation"; await idle();
    const preparation = observations.preparation = { initial: await evaluate(invoke(prepareOwner, fixture)), disclosures: [] };
    for (const mismatch of preparation.initial.mismatches) {
      await pointer(mismatch.selector, true);
      await wait(invoke((selector, open) => document.querySelector(selector)?.parentElement.open === open, mismatch.selector, mismatch.savedOpen), "real disclosure matches its captured saved fold intent");
      preparation.disclosures.push(mismatch);
    }
    const reconciled = preparation.reconciled = await evaluate("__readonlyBasesPreparation.proof()");
    for (const key of ["current", "layout", "recents", "preferences", "indexedBeforeUnchanged"]) assert.equal(reconciled[key], true, "fold preparation " + key);
    assert.ok(reconciled.owners.every(o => o.exact)); assert.ok(reconciled.folds.every(f => f.open === f.savedOpen));
    if (!reconciled.indexComplete) {
      await pointer("#github-vault-offline", true);
      await wait('Boolean(document.querySelector("[data-github-offline-dialog] [data-github-index-prepare]"))&&!document.querySelector("[data-github-index-prepare]").disabled', "actual cached index control is ready");
      await pointer("[data-github-offline-dialog] [data-github-index-prepare]", true);
      await wait('document.querySelector("[data-github-index-state]")?.dataset.githubIndexState==="complete"', "real cache-only Markdown index verification completes");
      await press("Escape", "Escape", 27); await wait('!document.querySelector("[data-github-offline-dialog]")', "close only the actual offline index dialog");
      await evaluate("app.metadataCache.refresh()");
    }
    await idle(); preparation.after = await evaluate(invoke(finishPreparation));
    for (const key of ["current", "layout", "recents", "preferences", "indexedBeforeUnchanged", "indexComplete", "sourceBytes", "actualReadonly", "cached", "observerAborted"]) assert.equal(preparation.after[key], true, "genuine index preparation " + key);
    assert.equal(preparation.after.lazy, false); assert.ok(preparation.after.owners.every(o => o.exact)); assert.ok(preparation.after.folds.every(f => f.open === f.savedOpen));
    assert.equal(preparation.after.indexState.loaded, preparation.after.indexState.total); assert.equal(preparation.after.indexState.total, preparation.after.markdownPaths.length); assert.deepEqual(preparation.after.indexedPaths, preparation.after.markdownPaths);
    assert.equal(preparation.after.counters.raw + preparation.after.counters.api, 0);
    stage = "complete actual readonly Base query";
    await idle(); observations.initial = await evaluate(`(${begin.toString()})(${q(fixture)},(${captureFixtureRecents.toString()}),(${captureFixturePreferences.toString()}))`); begun = true;
    await wait('__readonlyBasesInline.view.containerEl.checkVisibility()&&__readonlyBasesInline.view.contentEl.dataset.basesComplete==="true"&&!__readonlyBasesInline.view.exportButton.disabled', "complete actual readonly Base query");
    const names = observations.initial.names, selected = observations.initial.selected; assert.ok(names.includes(selected)); const alternate = names.find(name => name !== selected);
    stage = "searched readonly Views"; await open("views");
    assert.equal(await evaluate('(()=>{const p=document.querySelector("[data-bases-inline-popover]");return p.querySelector("[data-bases-inline-add-view]").getAttribute("aria-disabled")==="true"&&[...p.querySelectorAll("[data-bases-inline-configure-view]")].every(e=>e.disabled)})()'), true);
    const configure = await evaluate(invoke(refusalBoundary, "configure")); assert.deepEqual(configure.after, configure.before); assert.equal(configure.configurationAbsent, true); observations.boundaries.push(configure);
    await search("Readonly missing view 987"); await press("Enter", "Enter", 13); await passive();
    assert.equal(await evaluate('Boolean(document.querySelector("[data-bases-inline-view-configuration]"))'), false, "trusted Enter cannot create a readonly view");
    await search(alternate); await press("ArrowRight", "ArrowRight", 39);
    assert.equal(await evaluate('Boolean(document.querySelector("[data-bases-inline-view-configuration]"))'), false, "trusted ArrowRight cannot configure a readonly view");
    await capture?.("bases-inline-readonly-views"); await press("Enter", "Enter", 13);
    await wait(`__readonlyBasesInline.view.getState().view===${q(alternate)}&&!document.querySelector(${q(popup)})`, "searched actual passive alternate view"); await passive();
    await open("views"); await search(selected); await press("Enter", "Enter", 13);
    await wait(`__readonlyBasesInline.view.getState().view===${q(selected)}&&!document.querySelector(${q(popup)})&&!__readonlyBasesInline.view.exportButton.disabled`, "restore original saved view passively"); await passive();
    pass("Cached readonly Bases searches and switches real saved Views; Add/Configure and trusted creation shortcuts refuse without source, version or Markdown history changes.");
    stage = "readonly Results"; await open("results");
    observations.results = await evaluate('(()=>{const p=document.querySelector("[data-bases-inline-popover]");return{limitDisabled:p.querySelector("[data-bases-inline-limit]").disabled,showAllDisabled:p.querySelector("[data-bases-inline-show-all]").disabled,showAllVisible:p.querySelector("[data-bases-inline-show-all]").checkVisibility(),limit:p.querySelector("[data-bases-inline-limit]").value}})()');
    assert.deepEqual(observations.results, { limitDisabled: true, showAllDisabled: true, showAllVisible: true, limit: "1" });
    const refused = await evaluate(invoke(refusalBoundary, "results")); assert.deepEqual(refused.after, refused.before); assert.equal(refused.readonly, true); observations.boundaries.push(refused);
    observations.results.reachable = {};
    for (const name of ["copy", "csv"]) observations.results.reachable[name] = await evaluate(invoke(pointFor, popup + " [data-bases-inline-" + name + "]", true));
    observations.results.reachable.advanced = await evaluate(invoke(pointFor, popup + ' [data-bases-action="export"]', true));
    await passive(); await capture?.("bases-inline-readonly-results");
    pass("Readonly Results disables Limit/Show all and refuses forced handler dispatches while Copy, Export CSV and Advanced export remain visibly reachable; no publication is invoked.");
    stage = "advanced export cancel"; await pointer(popup + ' [data-bases-action="export"]');
    await wait('Boolean(document.querySelector("[data-bases-export]"))&&!document.querySelector("[data-bases-inline-popover]")', "actual readonly Advanced export dialog");
    assert.equal(await evaluate('Boolean(__readonlyBasesInline.view.modal?.isOpen&&document.querySelector("[data-bases-export-cancel]")&&!document.querySelector("[data-bases-export-preview]").isContentEditable)'), true);
    await passive(); await pointer("[data-bases-export-cancel]");
    await wait('!document.querySelector("[data-bases-export]")&&!__readonlyBasesInline.view.modal&&!__readonlyBasesInline.view.exportWorker&&__readonlyBasesInline.view.exportTimeout===null', "cancel retires actual readonly export dialog and worker"); await passive();
    pass("Actual readonly Advanced export opens from Results and Cancel retires its dialog/query worker without Copy, download or note mutation.");
  } catch (issue) { error = issue; report.readOnlyBasesInline.failure = { stage, message: issue.stack ?? String(issue) };
    if (begun) try { report.readOnlyBasesInline.failure.owner = await evaluate(invoke(proof)); } catch (diagnostic) { report.readOnlyBasesInline.failure.diagnostic = String(diagnostic); }
  } finally {
    try { observations.preparationFailure = await evaluate('(()=>{const p=globalThis.__readonlyBasesPreparation;if(!p)return null;let proof;try{proof=p.proof()}catch(error){proof={error:String(error)}}p.abort.abort();return{proof,observerAborted:p.abort.signal.aborted}})()'); } catch { /* Preserve the original failed preparation. */ }
    if (!begun) try { observations.partialSetup = await evaluate('(()=>{const p=globalThis.__readonlyBasesInline;if(!p)return null;p.abort.abort();p.recents.dispose();p.preferences.dispose();return{observerAborted:p.abort.signal.aborted,ownedTab:p.leaf?.id??null,restorationClaimed:false}})()'); } catch { /* The failed setup remains unaccepted. */ }
    if (begun) try {
      const restored = await evaluate(`(${cleanup.toString()})(${proof.toString()})`); observations.restored = restored; assertOwners(restored.originalOwners);
      for (const key of ["layout", "activeLeaf", "sourceBytes", "closed", "session", "configuration", "types", "index", "current", "actualReadOnly", "observerAborted"]) assert.equal(restored[key], true, "readonly restoration " + key);
      assert.equal(restored.recents.restored, true); assert.equal(restored.recents.descriptorRestored, true); assert.equal(restored.preferences.restored, true);
      if (!error) pass("Readonly inline controls close their owned tab and restore exact original layout, recents/preferences observers, bytes, configuration and foreign Markdown owners/history.");
    } catch (issue) { report.readOnlyBasesInline.cleanupFailure = issue.stack ?? String(issue); error = error ? new AggregateError([error, issue], "Readonly Bases scenario and cleanup failed") : issue;
      try { report.readOnlyBasesInline.cleanupDiagnostics = await evaluate('(()=>{const p=globalThis.__readonlyBasesInline;return p?{recents:p.recents.diagnostics(),preferences:p.preferences.diagnostics(),actualFolds:[...document.querySelectorAll("#file-explorer-view details[data-folder-path]")].map(e=>({path:e.dataset.folderPath,open:e.open}))}:null})()'); } catch { /* Keep the first cleanup refusal. */ }
      try { await evaluate('(()=>{const p=globalThis.__readonlyBasesInline;if(p){p.abort.abort();p.recents.dispose();p.preferences.dispose()}})()'); } catch {} }
    report.readOnlyBasesInline.status = error ? "failed" : "passed";
  }
  if (error) throw error;
  assert.equal(checks.length, 4);
}
