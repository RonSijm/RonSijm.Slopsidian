import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile, unlink, rmdir, utimes } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPaneMenus } from "./pane-menu-scenarios.mjs";
import { openSidebarPaneMenu, openExplorerOptions, explorerActionSelector } from "./explorer-options-scenarios.mjs";
import { checkLegacyNavigationMenus, checkFilesPaneMenus, checkOutlinePaneMenus, checkEmptyPresentation } from "./navigation-menu-scenarios.mjs";

const q = JSON.stringify;
const invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const sorts = ["Name A–Z", "Name Z–A", "Modified newest first", "Modified oldest first", "Created newest first", "Created oldest first"];
const fileIds = ["new-note", "new-folder", "sort", "auto-reveal", "collapse"];
const fileGlyphs = ["square-pen", "folder-plus", "arrow-up-narrow-wide", "gallery-vertical", "chevrons-down-up"];
const outlineIds = ["filter", "follow-cursor", "collapse"];
const outlineGlyphs = ["search", "gallery-vertical", "chevrons-down-up"];
const legacyFile = id => `#sidebar-file-controls [data-sidebar-explorer-action=${q(id)}]`;
const legacyOutline = id => `#outline-content [data-outline-action=${q(id)}]`;
const legacyFold = "#outline-content .outline-controls [data-navigation-folded]";
const legacyFilter = "#outline-content [data-sidebar-outline-search]";

function initialNavigation() {
  const w = app.workspace, leaf = w.activeLeaf;
  return { root: app.vault.rootPath, ready: w.layoutReady && !w.isChangingLayout && !w.isChangingFiles && !app.changingVault && !app.core.busy,
    welcome: Boolean(app.vault.getFileByPath("Welcome.md")), readOnly: app.vault.readOnly, active: leaf?.id, type: leaf?.view.getViewType(), loaded: leaf?.view.isLoaded,
    main: w.leaves().filter(item => item.getRoot() === w.rootSplit).map(item => ({ id: item.id, type: item.view.getViewType() })),
    openMarkdown: w.getLeavesOfType("markdown").length, recent: w.getLastOpenFiles(),
    core: Object.fromEntries(["file-explorer", "switcher", "outline", "bases", "canvas", "webviewer"].map(id => [id, app.core.isEnabled(id)])),
    empty: [...leaf.view.contentEl.querySelectorAll("[data-empty-command]")].map(button => ({ id: button.dataset.emptyCommand, label: button.getAttribute("aria-label"), disabled: button.disabled })) };
}

function beginNavigation(fixture) {
  if (globalThis.__navigationConsistency) throw Error("Navigation fixture already owns this document");
  const w = app.workspace, m = app.plugins.modules["@codemirror/commands"];
  if (!m?.undoDepth || !m?.redoDepth || app.vault.readOnly || app.changingVault || app.core.busy || w.isChangingFiles || w.isChangingLayout || !w.layoutReady) throw Error("Navigation fixture needs the idle writable native vault");
  if ([...w.sessions.values()].some(session => session.dirty || session.isSaving || session.isReloading)) throw Error("Navigation fixture will not save another scenario's pending document");
  if (w.getLeavesOfType("bases").length || w.getLeavesOfType("canvas").length) throw Error("Core enablement checks cannot unload another owner's Bases or Canvas view");
  const snapshot = leaf => {
    const view = leaf.view, editor = view.editor, cm = editor?.cm, session = view.session;
    return { leaf, view, editor, cm, session, file: view.file, doc: cm?.state.doc, saved: session?.document,
      text: editor?.getValue(), sessionText: session?.text, dirty: session?.dirty,
      undo: cm && m.undoDepth(cm.state), redo: cm && m.redoDepth(cm.state), selection: cm && JSON.stringify(cm.state.selection.toJSON()),
      history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex };
  };
  const unchanged = owner => {
    const now = snapshot(owner.leaf);
    return { leaf: w.getLeafById(owner.leaf.id) === owner.leaf, view: now.view === owner.view && owner.view.isLoaded,
      editor: now.editor === owner.editor, cm: now.cm === owner.cm, session: now.session === owner.session, file: now.file === owner.file,
      document: now.doc === owner.doc, saved: now.saved === owner.saved, text: now.text === owner.text, sessionText: now.sessionText === owner.sessionText,
      dirty: now.dirty === owner.dirty, undo: now.undo === owner.undo, redo: now.redo === owner.redo,
      selection: now.selection === owner.selection, history: now.history === owner.history, historyIndex: now.historyIndex === owner.historyIndex };
  };
  const glyph = button => {
    const svg = button.querySelector("svg");
    return svg && ([...svg.classList].find(name => name.startsWith("lucide-"))?.slice(7) ?? svg.querySelector("use")?.getAttribute("href")?.split("#").at(-1));
  };
  const toolbar = (selector, attribute) => [...document.querySelectorAll(selector)].map(button => {
    const rect = button.getBoundingClientRect(), raw = button.getAttribute(attribute);
    return { id: raw === "collapse-all" || raw === "expand-all" ? "collapse" : raw, label: button.getAttribute("aria-label"), title: button.getAttribute("title"),
      glyph: glyph(button), icons: button.querySelectorAll("svg").length, hiddenIcon: button.querySelector("svg")?.getAttribute("aria-hidden"), disabled: button.disabled,
      pressed: button.getAttribute("aria-pressed"), expanded: button.getAttribute("aria-expanded"), folded: button.dataset.navigationFolded,
      width: rect.width, height: rect.height, visible: button.checkVisibility() };
  });
  const p = { app, vault: app.vault, root: app.vault.rootPath, rootObject: app.vault.getRoot(), fixture, baseline: w.leaves().map(snapshot), snapshot, unchanged, toolbar, glyph,
    layout: JSON.stringify(w.getLayout()), restoreTree: w.snapshotTree(), viewOptions: [...w.viewOptions].map(([id, value]) => [id, structuredClone(value)]),
    lastFile: w.lastFile, recent: w.recentFiles.serialize(), recentState: structuredClone(w.recentFilesState), leftCollapsed: w.leftSplit.collapsed, rightCollapsed: w.rightSplit.collapsed,
    core: Object.fromEntries(app.core.states.map(state => [state.id, app.core.isEnabled(state.id)])),
    noteHotkeys: app.hotkeyManager.getHotkeys("workspace:new-file"), initialEmpty: w.activeLeaf, emptyView: w.activeLeaf.view,
    initialNoteButton: w.activeLeaf.view.contentEl.querySelector('[data-empty-command="workspace:new-file"]'), owned: [], source: null, dockFiles: null, dockOutline: null,
    events: [], abort: new AbortController(), stage: "initial empty tab", cleaned: false };
  p.guard = () => { if (globalThis.app !== p.app || app.vault !== p.vault || app.vault.rootPath !== p.root || app.vault.getRoot() !== p.rootObject) throw Error("Navigation App/vault owner changed"); };
  p.ledger = () => { p.guard(); return { baseline: p.baseline.map(owner => ({ id: owner.leaf.id, ...unchanged(owner) })), source: p.source && unchanged(p.source) }; };
  globalThis.__navigationConsistency = p;
  const selector = '[data-empty-command],#sidebar-file-controls,#outline-content,[data-file-explorer],[data-outline-pane],.menu,#desktop-picker';
  for (const name of ["pointerdown", "mousedown", "mouseup", "click", "keydown", "input", "change"]) document.addEventListener(name, event => {
    const element = event.target instanceof Element ? event.target : null, matched = element?.closest(selector);
    if (!matched) return;
    p.events.push({ type: name, trusted: event.isTrusted, stage: p.stage, tag: element.tagName,
      command: element.closest("[data-empty-command]")?.getAttribute("data-empty-command"),
      action: element.closest("[data-sidebar-explorer-action],[data-explorer-action],[data-outline-action]")?.getAttribute("data-sidebar-explorer-action")
        ?? element.closest("[data-explorer-action]")?.getAttribute("data-explorer-action") ?? element.closest("[data-outline-action]")?.getAttribute("data-outline-action"),
      key: event instanceof KeyboardEvent ? event.key : undefined, input: name === "input" ? element.value : undefined });
  }, { capture: true, signal: p.abort.signal });
  return { root: p.root, baselineLeaves: p.baseline.length, baselineFiles: p.baseline.flatMap(owner => owner.file ? [owner.file.path] : []),
    empty: toolbar('.empty-view [data-empty-command]', "data-empty-command"), noHeading: !p.emptyView.contentEl.querySelector("h1,h2,h3"),
    inputOwner: document.activeElement?.tagName, core: p.core };
}

function navigationState() {
  const p = globalThis.__navigationConsistency; p.guard();
  const visibleHeadings = selector => [...document.querySelectorAll(selector)].filter(element => element.checkVisibility()).map(element => element.textContent);
  const field = (selector, original) => { const input = document.querySelector(selector); return input && { value: input.value, hidden: input.hidden, focus: input.ownerDocument.activeElement === input, same: !original || original === input }; };
  const files = p.dockFiles && p.dockFiles.view.contentEl;
  const outline = p.dockOutline && p.dockOutline.view.contentEl;
  return { stage: p.stage, sameEmptyView: p.initialEmpty.view === p.emptyView, sameNoteButton: p.emptyView.contentEl.querySelector('[data-empty-command="workspace:new-file"]') === p.initialNoteButton,
    empty: p.toolbar('.empty-view [data-empty-command]', "data-empty-command"), noteShortcut: p.emptyView.contentEl.querySelector('[data-empty-command="workspace:new-file"] .empty-state-hotkey')?.textContent,
    focusCommand: document.activeElement?.getAttribute("data-empty-command"),
    files: p.toolbar('#sidebar-file-controls .navigation-controls > [data-sidebar-explorer-action]', "data-sidebar-explorer-action"),
    sidebarOptions: app.workspace.getViewOptions("file-explorer-sidebar"),
    folders: [...document.querySelectorAll('#file-explorer-view details[data-folder-path]')].map(folder => ({ path: folder.dataset.folderPath, open: folder.open })),
    sidebarPaths: [...document.querySelectorAll('#file-explorer-view [data-note-path]')].map(element => element.dataset.notePath),
    outline: p.toolbar('#outline-content .outline-controls > button', "data-outline-action"),
    legacyFilter: field('#outline-content [data-sidebar-outline-search]', p.legacyFilter),
    legacyHeadings: visibleHeadings('#outline-content .outline-heading'),
    dockFiles: files && { id: p.dockFiles.id, owned: app.workspace.getLeafById(p.dockFiles.id) === p.dockFiles && p.dockFiles.view.isLoaded,
      state: p.dockFiles.view.getState(), toolbar: p.toolbar(`[data-file-explorer="${p.dockFiles.id}"] .file-explorer-controls > button`, "data-explorer-action"),
      paths: [...files.querySelectorAll('[data-explorer-path]')].filter(element => element.checkVisibility()).map(element => element.dataset.explorerPath),
      filter: field(`[data-file-explorer="${p.dockFiles.id}"] [data-explorer-search]`, p.filesFilter) },
    dockOutline: outline && { id: p.dockOutline.id, owned: app.workspace.getLeafById(p.dockOutline.id) === p.dockOutline && p.dockOutline.view.isLoaded,
      state: p.dockOutline.view.getState(), toolbar: p.toolbar(`[data-outline-pane="${p.dockOutline.id}"] .outline-pane-controls > button`, "data-outline-action"),
      headings: visibleHeadings(`[data-outline-pane="${p.dockOutline.id}"] .outline-heading`),
      filter: field(`[data-outline-pane="${p.dockOutline.id}"] [data-outline-search]`, p.outlineFilter) },
    menu: [...document.querySelectorAll('.menu [role="menuitemcheckbox"]')].map(element => ({ text: element.dataset.menuTitle, checked: element.getAttribute("aria-checked"), disabled: element.disabled })),
    menuTitles: [...document.querySelectorAll('.menu .menu-item-title')].map(element => element.textContent),
    filesMenuOpen: Boolean(document.querySelector('.menu[data-sidebar-pane-menu="file-explorer"]')),
    filesTabFocus: document.activeElement === document.querySelector('[data-sidebar-view="file-explorer"]'),
    picker: Boolean(document.querySelector('#desktop-picker')?.open), ledger: p.ledger() };
}

async function navigationCore(id, enabled) {
  const p = globalThis.__navigationConsistency; p.guard();
  if (!["bases", "canvas"].includes(id)) throw Error("Navigation fixture cannot change another core implementation");
  const pending = app.core.setEnabled(id, enabled);
  const busy = { busy: app.core.busy, disabled: [...p.emptyView.contentEl.querySelectorAll('[data-empty-command]')].every(button => button.disabled) };
  await pending; p.guard(); await app.core.whenIdle(); p.guard();
  return { busy, enabled: app.core.isEnabled(id), empty: [...p.emptyView.contentEl.querySelectorAll('[data-empty-command]')].map(button => button.dataset.emptyCommand),
    focusCommand: document.activeElement?.getAttribute("data-empty-command"), sameView: p.initialEmpty.view === p.emptyView,
    sameNote: p.initialNoteButton === p.emptyView.contentEl.querySelector('[data-empty-command="workspace:new-file"]') };
}

async function navigationHotkeys(restore = false) {
  const p = globalThis.__navigationConsistency; p.guard();
  if (restore) {
    if (p.noteHotkeys === undefined) app.hotkeyManager.removeHotkeys("workspace:new-file");
    else app.hotkeyManager.setHotkeys("workspace:new-file", p.noteHotkeys);
  } else app.hotkeyManager.setHotkeys("workspace:new-file", [{ modifiers: ["Alt", "Shift"], key: "n" }]);
  await app.hotkeyManager.save(); p.guard();
  return { active: app.hotkeyManager.printHotkeyForCommand("workspace:new-file"), saved: true };
}

async function prepareNavigation() {
  const p = globalThis.__navigationConsistency; p.guard();
  await app.vault.refresh(); p.guard(); await app.metadataCache.refresh(); p.guard();
  const file = app.vault.getFileByPath(p.fixture.source);
  if (!file || !file.path.startsWith(p.fixture.folder + "/")) throw Error("Navigation fixture source is missing");
  const leaf = app.workspace.getLeaf("tab"); p.owned.push(leaf); await leaf.openFile(file); p.guard();
  const view = leaf.view; view.setEditingMode("source", false); view.editor.setCursor(1, 0);
  view.editor.cm.requestMeasure(); await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); p.guard();
  if (leaf.view !== view || view.file !== file || view.session.originRoot !== p.root) throw Error("Navigation source owner changed before capture");
  p.source = p.snapshot(leaf); p.legacyFilter = document.querySelector('#outline-content [data-sidebar-outline-search]');
  app.sidebars.show("file-explorer"); app.sidebars.show("outline");
  return { id: leaf.id, path: file.path, text: view.editor.getValue(), sessionRoot: view.session.originRoot };
}

async function openNavigationDocks() {
  const p = globalThis.__navigationConsistency, w = app.workspace; p.guard();
  const files = w.getLeftLeaf(true); p.owned.push(files);
  await files.setViewState({ type: "file-explorer", active: false, state: { sortOrder: "alphabetical", autoReveal: false, collapsedFolders: [], showSearch: false } }); p.guard();
  if (w.getLeafById(files.id) !== files || files.view.getViewType() !== "file-explorer") throw Error("Files dock owner changed");
  p.dockFiles = files; app.sidebars.show("workspace-left");
  const outline = w.getRightLeaf(true); p.owned.push(outline);
  await outline.setViewState({ type: "outline", active: false, state: { file: p.fixture.source, followActiveFile: false, followCursor: false, showSearch: false } }); p.guard();
  if (w.getLeafById(outline.id) !== outline || outline.view.getViewType() !== "outline") throw Error("Outline dock owner changed");
  p.dockOutline = outline; app.sidebars.show("workspace-right");
  p.filesFilter = files.view.contentEl.querySelector('[data-explorer-search]'); p.outlineFilter = outline.view.contentEl.querySelector('[data-outline-search]');
  return { files: files.id, outline: outline.id };
}

function navigationStage(stage) { const p = globalThis.__navigationConsistency; p.guard(); p.stage = stage; return true; }
function navigationLedger() { return globalThis.__navigationConsistency.ledger(); }
function abortNavigation() { const p = globalThis.__navigationConsistency; if (!p) return { absent: true }; p.abort.abort(); return { aborted: p.abort.signal.aborted, events: p.events }; }

async function restoreNavigation() {
  const p = globalThis.__navigationConsistency; if (!p) return { absent: true };
  p.abort.abort(); p.guard();
  await app.core.whenIdle(); p.guard(); await app.hotkeyManager.save(); p.guard();
  for (const id of ["bases", "canvas"]) { if (app.core.isEnabled(id) !== p.core[id]) { await app.core.setEnabled(id, p.core[id]); p.guard(); } }
  if (p.noteHotkeys === undefined) app.hotkeyManager.removeHotkeys("workspace:new-file");
  else app.hotkeyManager.setHotkeys("workspace:new-file", p.noteHotkeys);
  await app.hotkeyManager.save(); p.guard();
  const beforeClose = p.ledger();
  if (beforeClose.baseline.some(owner => Object.entries(owner).some(([key, same]) => key !== "id" && !same))
    || beforeClose.source && Object.values(beforeClose.source).some(same => !same)) throw Error("Navigation source owner changed; cleanup will not save or close its document");
  if (p.owned.some(leaf => leaf.session && (leaf.session.dirty || leaf.session.isSaving || leaf.session.isReloading))) throw Error("Navigation cleanup will not save a dirty or unsettled owned document");
  for (const leaf of [...p.owned].reverse()) {
    const current = app.workspace.getLeafById(leaf.id);
    if (current && current !== leaf) throw Error("An owned navigation leaf identifier was reused");
    if (current) { await app.workspace.closeLeaf(leaf); p.guard(); }
  }
  const w = app.workspace;
  w.viewOptions.clear(); for (const [id, value] of p.viewOptions) w.viewOptions.set(id, structuredClone(value));
  w.lastFile = p.lastFile; w.recentFiles.load(p.recent); w.recentFilesState = structuredClone(p.recentState);
  p.restoreTree(); app.sidebars.restore();
  if (p.leftCollapsed) w.leftSplit.collapse(); else w.leftSplit.expand();
  if (p.rightCollapsed) w.rightSplit.collapse(); else w.rightSplit.expand();
  w.trigger("layout-change"); await w.flushLayout(); p.guard();
  const ledger = p.ledger(), core = app.core.states.every(state => app.core.isEnabled(state.id) === p.core[state.id]);
  p.cleaned = true;
  return { ledger, core, layout: JSON.stringify(w.getLayout()) === p.layout, ownedClosed: p.owned.every(leaf => !w.getLeafById(leaf.id)),
    observerAborted: p.abort.signal.aborted, emptyView: p.initialEmpty.view === p.emptyView, emptyButton: p.initialNoteButton === p.emptyView.contentEl.querySelector('[data-empty-command="workspace:new-file"]') };
}

function releaseNavigation() { const p = globalThis.__navigationConsistency; if (!p) return true; p.abort.abort(); if (!p.cleaned) throw Error("Navigation cleanup did not complete"); delete globalThis.__navigationConsistency; return !globalThis.__navigationConsistency; }

async function flushNavigation(refresh = false) {
  const p = globalThis.__navigationConsistency; p.guard();
  if (refresh) { await app.vault.refresh(); p.guard(); await app.metadataCache.refresh(); p.guard(); }
  await app.core.whenIdle(); p.guard(); await app.hotkeyManager.save(); p.guard();
  await app.configuration.whenIdle(); p.guard(); await app.workspace.flushLayout(); p.guard(); return true;
}

function navigationPairOrder(reverse) {
  const p = globalThis.__navigationConsistency; p.guard();
  const paths = [...document.querySelectorAll('#file-explorer-view [data-note-path]')].map(element => element.dataset.notePath);
  const first = paths.indexOf(p.fixture.source), second = paths.indexOf(p.fixture.name10);
  return first >= 0 && second >= 0 && (reverse ? first > second : first < second);
}

function navigationFilterQuery(kind, query) {
  const p = globalThis.__navigationConsistency; p.guard();
  const leaf = kind === "files" ? p.dockFiles : p.dockOutline;
  return Boolean(leaf && app.workspace.getLeafById(leaf.id) === leaf && leaf.view.isLoaded && leaf.view.getState().searchQuery === query);
}

/** Export the exact generated browser programs for an offline parser check; this does not execute an app. */
export function navigationConsistencyExpressions(fixture) {
  return { initial: invoke(initialNavigation), begin: invoke(beginNavigation, fixture), state: invoke(navigationState), ledger: invoke(navigationLedger),
    baseOff: invoke(navigationCore, "bases", false), baseOn: invoke(navigationCore, "bases", true), canvasOff: invoke(navigationCore, "canvas", false), canvasOn: invoke(navigationCore, "canvas", true),
    hotkeys: invoke(navigationHotkeys, false), restoreHotkeys: invoke(navigationHotkeys, true), prepare: invoke(prepareNavigation), docks: invoke(openNavigationDocks),
    abort: invoke(abortNavigation), restore: invoke(restoreNavigation), release: invoke(releaseNavigation), flush: invoke(flushNavigation), refresh: invoke(flushNavigation, true),
    ascending: invoke(navigationPairOrder, false), descending: invoke(navigationPairOrder, true), filesCleared: invoke(navigationFilterQuery, "files", ""),
    stage: invoke(navigationStage, "offline parser fixture"),
    ...Object.fromEntries(["files", "outline"].flatMap(kind => ["cafe", "strasse", "aesir", "oresund"].map(query => [kind + ":" + query, invoke(navigationFilterQuery, kind, query)]))) };
}

function assertLedger(ledger, { source = true } = {}) {
  for (const owner of ledger.baseline) assert.ok(Object.entries(owner).filter(([key]) => key !== "id").every(([, same]) => same), "Every original leaf/view/document/caret/history owner is retained: " + JSON.stringify(owner));
  if (source) assert.ok(ledger.source && Object.values(ledger.source).every(Boolean), "Fixture source CM/Text/session/caret/history is unchanged: " + JSON.stringify(ledger.source));
}
function assertToolbar(toolbar, ids, glyphs) {
  assert.deepEqual(toolbar.map(button => button.id), ids);
  assert.deepEqual(toolbar.map(button => button.glyph), glyphs);
  assert.ok(toolbar.every(button => button.label && button.icons === 1 && button.hiddenIcon === "true" && !button.disabled && button.visible && button.width >= 24 && button.height >= 24), "Named canonical controls are visible and usable: " + JSON.stringify(toolbar));
}

/** Actual native App/commands, Razor controls and dockable views. No native focus, dialogs, clipboard or OS input. */
export async function checkNavigationConsistency({ directory, evaluate, click, press, command, wait, report, capture }) {
  assert.ok(directory, "Navigation controls require the owned native vault directory");
  const folder = "Navigation smoke " + randomUUID().slice(0, 8), source = folder + "/Name 2.md", name10 = folder + "/Name 10.md", unicode = folder + "/Café Straße æsir øresund.md", child = folder + "/Nested/Child.md";
  const fixture = { folder, source, name10, unicode, child, heading: "Café Straße æsir øresund" }, expressions = navigationConsistencyExpressions(fixture);
  const root = resolve(directory), ownedDirectory = resolve(root, folder);
  assert.ok(ownedDirectory.startsWith(root + sep) && dirname(ownedDirectory) === root);
  const expected = new Map([
    [source, Buffer.from("\ufeff# Navigation fixture\r\n\r\n## Café Straße æsir øresund\r\n\r\nLiteral Unicode remains unchanged.\r\n\r\n### Niño über\r\n\r\nNested heading.\r\n\r\n## Other chapter\r\n\r\nUnrelated text.\r\n")],
    [name10, Buffer.from("# Name 10\n\nA second owned note.\n")], [unicode, Buffer.from("# Unicode filename\n\nCafé Straße æsir øresund.\n")], [child, Buffer.from("# Nested child\n")],
  ]);
  const configNames = ["app.json", "hotkeys.json", "core-plugins.json", "workspace.json", "vault-dotnet-workspace.json"];
  const configs = new Map(), physicalBaseline = new Map(), cleanupErrors = [];
  const detail = report.navigationConsistency = { fixture, checks: [], screenshots: [], stages: [], readonly: { actualHostDeferred: true, reason: "This is a writable native-vault run; genuine cached GitHub Files acceptance and focused EmptyView boundary tests cover read-only behavior separately." },
    limits: ["Pinned original default-action and toolbar behavior; no full original-app pixel, ranking, IME, native focus, OS-dialog, clipboard or service equivalence claim.", "Fixture notes and known configuration/layout files are checked exactly; filtering and sorting never synthesize edits or replace commands."] };
  const pass = text => { detail.checks.push(text); report.checks.push(text); console.log("PASS " + text); };
  const state = () => evaluate(expressions.state);
  const settled = async (expression, reason) => { await wait(expression, reason); };
  const stage = async name => { detail.stages.push(name); await evaluate(invoke(navigationStage, name)); };
  const snap = async name => {
    const label = "navigation-" + name;
    if (capture) { const result = await capture(label); detail.screenshots.push(result ?? label); }
    else {
      const result = await command("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      const path = join(fileURLToPath(new URL("../", import.meta.url)), ".runtime/evidence", label + "-desktop.png");
      await mkdir(dirname(path), { recursive: true }); await writeFile(path, Buffer.from(result.data, "base64")); detail.screenshots.push(path);
    }
  };
  const exactSources = async () => {
    for (const [path, bytes] of [...physicalBaseline, ...expected]) assert.ok((await readFile(join(root, path))).equals(bytes), "Exact physical source retained: " + path);
  };
  const unchanged = async () => { const ledger = await evaluate(expressions.ledger); assertLedger(ledger); await exactSources(); return ledger; };
  const replaceInput = async (selector, text) => {
    await click(selector); await press("a", "KeyA", 65, 2);
    if (text) await command("Input.insertText", { text }); else await press("Backspace", "Backspace", 8);
  };
  const sortSelector = title => `.menu [data-menu-title=${q(title)}][role=menuitemcheckbox]`;
  const sorted = async (order, title) => {
    await click(legacyFile("sort")); await settled(`document.querySelectorAll('.menu [role="menuitemcheckbox"]').length===6`, "the real six-choice Files sort menu");
    const menu = (await state()).menu; assert.deepEqual(menu.map(item => item.text), sorts); assert.equal(menu.filter(item => item.checked === "true").length, 1);
    await click(sortSelector(title)); await settled(`document.querySelector(${q(legacyFile("sort"))})?.dataset.sortOrder===${q(order)}&&app.workspace.getViewOptions('file-explorer-sidebar').sortOrder===${q(order)}&&!document.querySelector('.menu')`, "real Razor sort callback and saved JS view option settle");
    await settled(order === "alphabeticalReverse" || order === "byModifiedTime" ? expressions.descending : expressions.ascending, "the actual Razor note rows reach the selected order");
  };
  const written = new Set();
  let begun = false, created = false, nestedCreated = false, failure;
  try {
    // This oracle deliberately precedes any fixture file, tab, layout or command mutation.
    const initial = detail.initial = await evaluate(expressions.initial);
    assert.equal(resolve(initial.root).toLowerCase(), root.toLowerCase()); assert.equal(initial.ready, true); assert.equal(initial.welcome, true); assert.equal(initial.readOnly, false);
    assert.equal(initial.type, "empty"); assert.equal(initial.loaded, true); assert.equal(initial.openMarkdown, 0); assert.deepEqual(initial.recent, []);
    assert.ok(initial.main.length && initial.main.every(leaf => leaf.type === "empty"));
    for (const id of ["file-explorer", "switcher", "outline", "bases", "canvas"]) assert.equal(initial.core[id], true, "Fresh default core plugin: " + id);
    assert.equal(initial.core.webviewer, false);
    pass("A fresh regular profile with an existing Welcome note starts on a loaded EmptyView with no open Markdown pane or recent-file fallback.");

    const receipt = detail.owner = await evaluate(expressions.begin); begun = true;
    assert.equal(receipt.noHeading, true);
    const emptyIds = ["workspace:new-file", "bases:new-file", "canvas:new-file", "switcher:open"];
    assert.deepEqual(receipt.empty.map(button => button.id), emptyIds);
    assert.deepEqual(receipt.empty.map(button => button.label), ["New note", "New base", "New canvas", "Go to file"]);
    assert.deepEqual(receipt.empty.map(button => button.glyph), ["square-pen", "layout-list", "layout-dashboard", "search"]);
    assert.ok(receipt.empty.every(button => !button.disabled && button.icons === 1 && button.visible));
    assertLedger(await evaluate(expressions.ledger), { source: false }); await snap("empty");
    await checkEmptyPresentation({ report, evaluate, press, capture: snap });
    pass("The actual empty tab has the four reference-backed canonical icon actions, current shortcut hints and no central heading or command-palette action.");

    await evaluate(expressions.flush);
    for (const name of configNames) {
      const path = join(root, ".obsidian", name);
      configs.set(name, await readFile(path).catch(error => { if (error.code === "ENOENT") return null; throw error; }));
    }
    for (const path of new Set(["Welcome.md", ...receipt.baselineFiles])) physicalBaseline.set(path, await readFile(join(root, path)));
    detail.initialWorkspace = { originalFileAbsentAtProbe: configs.get("workspace.json") === null, slopsidianFilePresentAtProbe: configs.get("vault-dotnet-workspace.json") !== null,
      freshSeedEvidenceOwnedByRunner: true, note: "The runner records both workspace inputs absent before launch; ordinary bootstrap may already have persisted the empty layout before this helper." };

    await stage("empty Go to file"); await click('[data-empty-command="switcher:open"]');
    await settled('document.querySelector("#desktop-picker")?.open&&document.activeElement===document.querySelector("#desktop-picker input")', "Go to file uses the real input-focused switcher");
    await press("Escape", "Escape", 27); await settled('!document.querySelector("#desktop-picker")?.open', "the switcher closes without opening a note");
    assert.equal((await state()).sameEmptyView, true); assertLedger(await evaluate(expressions.ledger), { source: false });
    pass("Trusted Go to file opens the real keyboard-focused switcher and Escape retains the original empty view and leaf history.");

    await stage("conditional Bases action");
    const baseOff = detail.baseOff = await evaluate(expressions.baseOff);
    assert.deepEqual(baseOff.busy, { busy: true, disabled: true }); assert.equal(baseOff.enabled, false); assert.ok(!baseOff.empty.includes("bases:new-file")); assert.equal(baseOff.sameView && baseOff.sameNote, true);
    await checkEmptyPresentation({ report, evaluate, press, capture: snap }, { key: "emptyPresentationOdd" });
    const baseOn = await evaluate(expressions.baseOn); assert.equal(baseOn.enabled, true); assert.deepEqual(baseOn.empty, emptyIds);
    pass("Real Bases disable/enable removes and restores only its empty action; controls disable during the core transition and the original view/New note node survives.");

    await stage("conditional Canvas action"); const canvasOff = detail.canvasOff = await evaluate(expressions.canvasOff);
    assert.equal(canvasOff.enabled, false); assert.ok(!canvasOff.empty.includes("canvas:new-file")); assert.equal(canvasOff.sameView && canvasOff.sameNote, true);
    const canvasOn = await evaluate(expressions.canvasOn); assert.deepEqual(canvasOn.empty, emptyIds); assert.equal(canvasOn.sameView && canvasOn.sameNote, true);
    pass("Real Canvas disable/enable changes its conditional empty action without replacing the owner view or surviving controls.");

    await stage("active empty-action shortcut"); const override = await evaluate(expressions.hotkeys);
    await settled(`document.querySelector('[data-empty-command="workspace:new-file"] .empty-state-hotkey')?.textContent===${q(override.active)}`, "the real saved hotkey override reaches the current empty action");
    assert.equal(override.active, "Alt+Shift+N"); assert.equal((await state()).sameNoteButton, true);
    const originalShortcut = await evaluate(expressions.restoreHotkeys);
    await settled(`document.querySelector('[data-empty-command="workspace:new-file"] .empty-state-hotkey')?.textContent===${q(originalShortcut.active)}`, "the original shortcut is restored");
    pass("A versioned real hotkey override updates the existing EmptyView hint and restoring the prior override/default restores that hint without running New note.");

    await stage("owned source fixture"); await mkdir(ownedDirectory); created = true; await mkdir(join(ownedDirectory, "Nested")); nestedCreated = true;
    for (const [path, bytes] of expected) { await writeFile(join(root, path), bytes, { flag: "wx" }); written.add(path); }
    await utimes(join(root, source), new Date("2026-01-02T12:00:00Z"), new Date("2026-01-02T12:00:00Z"));
    await utimes(join(root, name10), new Date("2026-01-03T12:00:00Z"), new Date("2026-01-03T12:00:00Z"));
    detail.source = await evaluate(expressions.prepare);
    await settled(`document.querySelector(${q(legacyFile("sort"))})?.disabled===false&&document.querySelector('#outline-content .outline-heading')?.textContent==='Navigation fixture'`, "actual Razor Files and legacy Outline follow the owned Source note");
    await unchanged();

    await stage("legacy Files primary toolbar"); const primaryFiles = (await state()).files;
    assertToolbar(primaryFiles, fileIds, fileGlyphs); await snap("legacy-files");
    pass("The legacy Razor Files host exposes exactly the shared five named canonical primary controls with visible hit targets.");

    await stage("natural Razor name order"); await sorted("alphabetical", sorts[0]);
    let paths = (await state()).sidebarPaths; assert.ok(paths.indexOf(source) >= 0 && paths.indexOf(source) < paths.indexOf(name10)); await unchanged();
    pass("The six-choice checked sort menu drives the real Razor tree: Name 2 precedes Name 10 in ascending natural-name order.");

    await stage("reverse Razor name order"); await sorted("alphabeticalReverse", sorts[1]);
    paths = (await state()).sidebarPaths; assert.ok(paths.indexOf(name10) >= 0 && paths.indexOf(name10) < paths.indexOf(source)); await unchanged();
    pass("The real reverse-name menu reverses the natural order to Name 10 before Name 2 without changing Source document, caret or history.");

    await stage("Razor modified order"); await sorted("byModifiedTime", sorts[2]);
    paths = (await state()).sidebarPaths; assert.ok(paths.indexOf(name10) < paths.indexOf(source));
    await sorted("byModifiedTimeReverse", sorts[3]); paths = (await state()).sidebarPaths; assert.ok(paths.indexOf(source) < paths.indexOf(name10));
    await sorted("alphabetical", sorts[0]); await unchanged();
    pass("Modified-newest and modified-oldest choices use distinct actual filesystem mtimes in the Razor tree, then restore ascending name order with exact note bytes.");

    await stage("legacy Files auto reveal"); const autoBefore = (await state()).files.find(button => button.id === "auto-reveal").pressed;
    await click(legacyFile("auto-reveal")); await settled(`document.querySelector(${q(legacyFile("auto-reveal"))})?.getAttribute('aria-pressed')===${q(String(autoBefore !== "true"))}`, "Files auto reveal reflects its active state");
    assert.equal((await state()).sidebarOptions.autoReveal, autoBefore !== "true");
    await click(legacyFile("auto-reveal")); await settled(`document.querySelector(${q(legacyFile("auto-reveal"))})?.getAttribute('aria-pressed')===${q(autoBefore)}`, "Files auto reveal restores its prior state"); await unchanged();
    pass("Legacy Files auto reveal updates its real saved view option and aria-pressed state, then restores the original state without navigating the note.");

    await stage("legacy Files fold state");
    let fileFold = (await state()).files.find(button => button.id === "collapse");
    if (fileFold.folded === "true") await click(legacyFile("collapse"));
    await click(legacyFile("collapse")); await settled(`document.querySelector(${q(legacyFile("collapse"))})?.dataset.navigationFolded==='true'`, "the actual Razor folders collapse");
    let foldState = await state(); assert.ok(foldState.folders.length && foldState.folders.every(folder => !folder.open));
    assert.equal(foldState.files.find(button => button.id === "collapse").glyph, "chevrons-up-down");
    await click(legacyFile("collapse")); await settled(`document.querySelector(${q(legacyFile("collapse"))})?.dataset.navigationFolded==='false'`, "the same control expands folders");
    foldState = await state(); assert.ok(foldState.folders.every(folder => folder.open)); await unchanged();
    pass("The same Files fold control collapses and expands actual Razor folders, changes its accessible action/expanded state and canonical glyph, and preserves source.");

    await stage("legacy Files secondary actions"); const input = {evaluate,command,click,press,wait,report};
    await openSidebarPaneMenu(input,"file-explorer",{input:"keyboard"}); await snap("legacy-files-menu");
    await click('.menu[data-sidebar-pane-menu="file-explorer"] [data-sidebar-explorer-action="refresh"]'); await settled('!document.querySelector(".menu")', "Refresh dismisses the actual Files pane menu");
    await evaluate("app.core.whenIdle()"); assert.equal((await state()).filesTabFocus, true);
    await openSidebarPaneMenu(input,"file-explorer"); await click('.menu[data-sidebar-pane-menu="file-explorer"] [data-sidebar-explorer-action="file-actions"]'); await settled('Boolean(document.querySelector("[data-file-menu]"))', "the real current-file action menu");
    assert.ok((await state()).menuTitles.some(title => /rename/i.test(title))); await press("Escape", "Escape", 27); await settled('!document.querySelector(".menu")', "file actions dismiss without mutation"); await unchanged();
    pass("The Files tab opens a real keyboard/pointer pane menu with guarded Refresh/current-file actions; the menu dismisses, focus returns to its tab and Escape performs no file operation, without a disclosure row.");

    await stage("legacy Outline primary toolbar"); const primaryOutline = (await state()).outline;
    assertToolbar(primaryOutline, outlineIds, outlineGlyphs);
    pass("The legacy Outline exposes the same three named canonical primary actions as the dockable Outline metadata.");

    await stage("legacy Outline Unicode filtering"); await click(legacyOutline("filter"));
    for (const query of ["cafe", "strasse", "aesir", "oresund"]) {
      await replaceInput(legacyFilter, query);
      await settled(`document.querySelector(${q(legacyFilter)})?.value===${q(query)}&&[...document.querySelectorAll('#outline-content .outline-heading')].some(element=>element.checkVisibility()&&element.textContent===${q(fixture.heading)})`, "accent/ligature folded legacy heading match");
      const current = await state(); assert.equal(current.legacyFilter.focus && current.legacyFilter.same, true); assert.ok(current.legacyHeadings.includes(fixture.heading)); assert.ok(!current.legacyHeadings.includes("Other chapter")); await unchanged();
    }
    await snap("legacy-outline"); await press("Escape", "Escape", 27); await settled(`document.querySelector(${q(legacyFilter)})?.hidden===true`, "Escape restores the plain Outline");
    pass("Legacy Outline searches accent and special-letter equivalents while retaining the actual input/focus and literal Unicode heading labels; Source and physical bytes stay exact.");

    await stage("legacy Outline follow state"); const followBefore = (await state()).outline.find(button => button.id === "follow-cursor").pressed;
    await click(legacyOutline("follow-cursor")); await settled(`document.querySelector(${q(legacyOutline("follow-cursor"))})?.getAttribute('aria-pressed')===${q(String(followBefore !== "true"))}`, "Outline follow state becomes active");
    await click(legacyOutline("follow-cursor")); await settled(`document.querySelector(${q(legacyOutline("follow-cursor"))})?.getAttribute('aria-pressed')===${q(followBefore)}`, "Outline follow state restores"); await unchanged();
    pass("Legacy Outline follow-cursor reflects both real pressed states and restores the prior state without moving the source caret.");

    await stage("legacy Outline fold state"); const headingCount = (await state()).legacyHeadings.length;
    await click(legacyFold); await settled(`document.querySelector(${q(legacyFold)})?.dataset.navigationFolded==='true'`, "legacy Outline heading groups collapse");
    assert.ok((await state()).legacyHeadings.length < headingCount); assert.equal((await state()).outline.find(button => button.id === "collapse").glyph, "chevrons-up-down");
    await click(legacyFold); await settled(`document.querySelector(${q(legacyFold)})?.dataset.navigationFolded==='false'`, "the same Outline control expands headings");
    assert.equal((await state()).legacyHeadings.length, headingCount); await unchanged();
    pass("The legacy Outline fold action toggles actual heading children and its offered action/glyph, then restores every visible heading without editing source.");

    await stage("legacy navigation pane menus");
    await checkLegacyNavigationMenus({report,evaluate,command,click,press,wait,capture:label=>snap(label)});await unchanged();
    await stage("real pane menu workflows");
    await checkPaneMenus({host:"desktop",leafId:await evaluate("__navigationConsistency.source.leaf.id"),report,evaluate,click,press,command,wait,capture:label=>snap(label)});
    await unchanged();
    await stage("real dockable navigation views"); const dock = detail.docks = await evaluate(expressions.docks);
    const filesPane = `[data-file-explorer=${q(dock.files)}]`, outlinePane = `[data-outline-pane=${q(dock.outline)}]`;
    await settled(`document.querySelector(${q(filesPane + ' .file-explorer-controls [data-explorer-action=sort]')})?.disabled===false&&[...document.querySelectorAll(${q(outlinePane + ' .outline-heading')})].some(element=>element.textContent===${q(fixture.heading)})`, "real Files and Outline dock owners render");
    let dockState = await state(); assert.equal(dockState.dockFiles.owned && dockState.dockOutline.owned, true);
    assertToolbar(dockState.dockFiles.toolbar, fileIds, fileGlyphs); assert.deepEqual(dockState.dockFiles.toolbar.map(({ id, label, glyph }) => ({ id, label, glyph })), primaryFiles.map(({ id, label, glyph }) => ({ id, label, glyph })));
    pass("A real docked Files view shares the legacy toolbar's five action IDs, accessible labels and canonical glyphs, with its original leaf/view owner intact.");

    await stage("docked Files Unicode filtering"); await openExplorerOptions({evaluate,command,click,press,wait,report},filesPane); await click(explorerActionSelector(dock.files,"search"));
    const filesInput = filesPane + ' [data-explorer-search]';
    await settled(`document.querySelector(${q(filesInput)})?.hidden===false`, "the real docked Files filter is available in More options");
    for (const query of ["cafe", "strasse", "aesir", "oresund"]) {
      await replaceInput(filesInput, query);
      await settled(`document.querySelector(${q(filesInput)})?.value===${q(query)}&&Boolean(document.querySelector(${q(filesPane + ' [data-explorer-path=' + q(unicode) + ']')}))`, "docked filename search folds Unicode for matching");
      await settled(expressions["files:" + query], "the actual Files view has accepted the current query");
      dockState = await state(); assert.equal(dockState.dockFiles.filter.focus && dockState.dockFiles.filter.same, true);
      assert.deepEqual(dockState.dockFiles.paths.filter(path => expected.has(path)), [unicode]); await unchanged();
    }
    await replaceInput(filesInput, ""); await settled(expressions.filesCleared, "the actual docked Files query is cleared");
    pass("Docked Files applies the shared accent/special-letter matcher to actual Unicode filenames without changing stored paths, losing filter focus or altering any source document.");
    await checkFilesPaneMenus({report,evaluate,command,click,press,wait,capture:label=>snap(label)},dock.files);await unchanged();

    await stage("docked Outline shared toolbar");
    dockState = await state(); assertToolbar(dockState.dockOutline.toolbar, outlineIds, outlineGlyphs);
    assert.deepEqual(dockState.dockOutline.toolbar.map(({ id, label, glyph }) => ({ id, label, glyph })), primaryOutline.map(({ id, label, glyph }) => ({ id, label, glyph })));
    assert.equal(dockState.dockOutline.state.file, source);
    pass("A real docked Outline shares the legacy toolbar's three IDs, labels and glyphs while following the explicitly owned source file.");

    await stage("docked Outline Unicode filtering"); await click(outlinePane + ' [data-outline-action=filter]'); const outlineInput = outlinePane + ' [data-outline-search]';
    for (const query of ["cafe", "strasse", "aesir", "oresund"]) {
      await replaceInput(outlineInput, query);
      await settled(`document.querySelector(${q(outlineInput)})?.value===${q(query)}&&[...document.querySelectorAll(${q(outlinePane + ' .outline-heading')})].some(element=>element.textContent===${q(fixture.heading)})`, "docked Outline shares the Unicode matcher");
      await settled(expressions["outline:" + query], "the actual Outline view has accepted the current query");
      dockState = await state(); assert.equal(dockState.dockOutline.filter.focus && dockState.dockOutline.filter.same, true); assert.ok(dockState.dockOutline.headings.includes(fixture.heading)); assert.ok(!dockState.dockOutline.headings.includes("Other chapter")); await unchanged();
    }
    await click(outlinePane + ' [data-outline-action=filter]');
    pass("Docked Outline uses the same accent/special-letter filtering as legacy Outline, retaining the exact filter node, focus, source mapping and literal heading text.");
    await checkOutlinePaneMenus({report,evaluate,command,click,press,wait,capture:label=>snap(label)},dock.outline);await unchanged();

    await stage("docked Outline toggle parity"); const dockFollow = outlinePane + ' [data-outline-action=follow-cursor]', dockFold = outlinePane + ' [data-outline-action=collapse]';
    await click(dockFollow); await settled(`document.querySelector(${q(dockFollow)})?.getAttribute('aria-pressed')==='true'`, "docked follow is active");
    await click(dockFollow); await settled(`document.querySelector(${q(dockFollow)})?.getAttribute('aria-pressed')==='false'`, "docked follow is restored");
    await click(dockFold); await settled(`document.querySelector(${q(dockFold)})?.dataset.navigationFolded==='true'`, "docked headings collapse");
    assert.equal((await state()).dockOutline.toolbar.find(button => button.id === "collapse").glyph, "chevrons-up-down");
    await click(dockFold); await settled(`document.querySelector(${q(dockFold)})?.dataset.navigationFolded==='false'`, "docked headings expand"); await unchanged();
    await snap("dock-toolbar");
    pass("Docked Outline follow/fold controls expose the same pressed/expanded/action-glyph behavior as legacy Outline and preserve the exact source document/caret/history.");

    detail.finalLedger = await unchanged(); detail.input = await evaluate(expressions.abort);
    assert.equal(detail.input.aborted, true); assert.ok(detail.input.events.length > 45 && detail.input.events.every(event => event.trusted));
    assert.ok(!detail.input.events.some(event => event.type === "click" && ["workspace:new-file", "bases:new-file", "canvas:new-file"].includes(event.command)), "Fixture setup does not activate an uncontrolled creation action");
    for (const kind of ["pointerdown", "mousedown", "mouseup", "click", "keydown", "input"]) assert.ok(detail.input.events.some(event => event.type === kind), "Actual trusted input kind: " + kind);
    pass("The native run records real trusted pointer/key/input events and retains every original and owned source owner, CM Text, selection, Undo/Redo depth, history and physical note byte.");
  } catch (error) {
    failure = error;
    detail.failure = { message: String(error?.stack ?? error), stage: detail.stages.at(-1) ?? "initial empty tab" };
    if (begun) {
      detail.failure.state = await state().catch(issue => ({ unavailable: String(issue) }));
      detail.failure.input = await evaluate(expressions.abort).catch(issue => ({ unavailable: String(issue) }));
    }
    detail.failure.physical = await Promise.all([...written].map(async path => {
      try { const bytes = await readFile(join(root, path)); return { path, bytes: bytes.length, sha256: digest(bytes), exact: bytes.equals(expected.get(path)) }; }
      catch (issue) { return { path, unavailable: String(issue) }; }
    }));
  } finally {
    // Release the observer before all cleanup, including owner-guard failures.
    if (begun) {
      try { detail.input ??= await evaluate(expressions.abort); } catch (error) { cleanupErrors.push(String(error?.stack ?? error)); }
      try {
        // Only fixture-owned menus/picker/filter UI is dismissed, with ordinary CDP input.
        const ui = await state();
        if (ui.menuTitles.length || ui.picker) await press("Escape", "Escape", 27);
        if (ui.legacyFilter && !ui.legacyFilter.hidden) { await click(legacyFilter); await press("Escape", "Escape", 27); }
        const follow = (await state()).outline.find(button => button.id === "follow-cursor");
        if (follow?.pressed === "true" && !follow.disabled) await click(legacyOutline("follow-cursor"));
        detail.restored = await evaluate(expressions.restore);
        assertLedger(detail.restored.ledger, { source: false });
        assert.equal(detail.restored.core && detail.restored.layout && detail.restored.ownedClosed && detail.restored.observerAborted && detail.restored.emptyView && detail.restored.emptyButton, true);
      } catch (error) { cleanupErrors.push(String(error?.stack ?? error)); }
    }
    if (created && detail.restored?.ownedClosed) {
      try {
        for (const path of written) assert.ok((await readFile(join(root, path))).equals(expected.get(path)), "An owned fixture note changed before deletion: " + path);
        for (const path of written) await unlink(join(root, path));
        if (nestedCreated) await rmdir(join(ownedDirectory, "Nested")); await rmdir(ownedDirectory);
        if (begun) await evaluate(expressions.refresh);
      } catch (error) { cleanupErrors.push(String(error?.stack ?? error)); }
    } else if (created) {
      cleanupErrors.push("Owned fixture files were retained because their live owners could not be safely closed; no dirty source was saved or deleted.");
    }
    if (begun && configs.size) {
      try {
        await evaluate(expressions.flush);
        for (const [name, bytes] of configs) {
          const path = join(root, ".obsidian", name);
          if (bytes === null) await unlink(path).catch(error => { if (error.code !== "ENOENT") throw error; });
          else await writeFile(path, bytes);
        }
        detail.configs = [];
        for (const [name, expectedBytes] of configs) {
          const actual = await readFile(join(root, ".obsidian", name)).catch(error => { if (error.code === "ENOENT") return null; throw error; });
          assert.ok(expectedBytes === null ? actual === null : actual?.equals(expectedBytes), "Exact original config/layout bytes: " + name);
          detail.configs.push({ path: ".obsidian/" + name, absent: actual === null, bytes: actual?.length ?? 0, sha256: actual && digest(actual) });
        }
        for (const [path, bytes] of physicalBaseline) assert.ok((await readFile(join(root, path))).equals(bytes), "Original physical source bytes after cleanup: " + path);
      } catch (error) { cleanupErrors.push(String(error?.stack ?? error)); }
    }
    if (begun) {
      try { detail.ownerReleased = await evaluate(expressions.release); assert.equal(detail.ownerReleased, true); }
      catch (error) { cleanupErrors.push(String(error?.stack ?? error)); }
    }
  }
  detail.fixtureBytes = [...expected].map(([path, bytes]) => ({ path, bytes: bytes.length, sha256: digest(bytes) }));
  detail.originalBytes = [...physicalBaseline].map(([path, bytes]) => ({ path, bytes: bytes.length, sha256: digest(bytes) }));
  detail.cleanupErrors = cleanupErrors;
  if (failure) {
    if (cleanupErrors.length) throw new AggregateError([failure, ...cleanupErrors.map(message => Error(message))], "Navigation consistency failed; cleanup details are retained in the report.");
    throw failure;
  }
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors.map(message => Error(message)), "Navigation consistency could not restore its exact fixture owners and bytes.");
  pass("Cleanup restores the original EmptyView/tree/core flags/hotkey state and exact app/core/hotkey/layout bytes, removes only unchanged owned notes, and aborts/releases all fixture observers.");
  detail.status = "passed"; detail.completedAt = new Date().toISOString();
  return detail;
}
