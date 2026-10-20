import assert from "node:assert/strict";
import * as nativeFiles from "node:fs/promises";
import { join } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { captureFixtureRecents } from "./fixture-recents.mjs";
import { captureFixturePreferences } from "./fixture-preferences.mjs";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(value => value === undefined ? "undefined" : q(value)).join(",")})`;

function beginTables(paths, folder, captureRecents, capturePreferences) {
  if (globalThis.__tableAuthoring) throw Error("A table fixture already owns this renderer");
  const w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  const p = globalThis.__tableAuthoring = { app, workspace: w, vault: app.vault, root: app.vault.rootPath, vaultRoot: app.vault.getRoot(), adapter: app.vault.adapter, paths,
    layout: JSON.stringify(w.getLayout()), restoreTree: w.snapshotTree(), active: w.activeLeaf, lastFile: w.lastFile, recent: w.recentFiles.serialize(),
    recentOwner: w.recentFiles, recentStateOwner: w.recentFilesState, recentRoot: w.recentFilesRoot,
    sidebar: app.sidebars, originalSessions: new Map(w.sessions), owned: [], pointers: [], events: [], abort: new AbortController(),
    original: w.leaves().map(leaf => { const v = leaf.view, e = v.editor; return { leaf, parent: leaf.parent, root: leaf.getRoot(), document: v.containerEl.ownerDocument, view: v, file: v.file, editor: e, session: v.session,
      state: structuredClone(v.getState()), saved: v.session?.document, text: e?.getValue(), cm: e?.cm, doc: e?.cm.state.doc, selection: e?.cm.state.selection,
      history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex,
      undo: e ? commands.undoDepth(e.cm.state) : null, redo: e ? commands.redoDepth(e.cm.state) : null }; }) };
  p.current = () => globalThis.__tableAuthoring === p && app === p.app && app.workspace === w && app.vault === p.vault
    && app.vault.rootPath === p.root && app.vault.getRoot() === p.vaultRoot && app.vault.adapter === p.adapter && !app.changingVault;
  p.assertCurrent = () => { if (!p.current()) throw Error("Table fixture lost its original workspace/vault owner"); };
  try {
    p.fixturePreferences = capturePreferences(app, { scope: "rendered-table-authoring", createdFolders: [folder] });
    p.fixtureRecents = captureRecents(app, { scope: "rendered-table-authoring", createdPaths: paths });
    p.leaf = w.getLeaf("tab"); p.owned.push(p.leaf);
  } catch (error) { p.fixtureRecents?.dispose(); p.fixturePreferences?.dispose(); p.abort.abort(); delete globalThis.__tableAuthoring; throw error; }
  p.find = label => [...p.leaf.view.sourceEl.querySelectorAll("table.table-editor")].find(table => table.closest("[data-table-container]")
    && table.rows[0]?.cells[0]?.querySelector(":scope > .table-cell-wrapper")?.textContent.trim() === label);
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "contextmenu", "keydown", "keyup", "beforeinput", "input", "paste"]) document.addEventListener(type, event => {
    const own = p.leaf.view.containerEl.contains(event.target), pointer = p.pointer;
    if (own || pointer?.control?.contains(event.target)) p.events.push({ event, type, trusted: event.isTrusted, key: event.key ?? null, inputType: event.inputType ?? null, boundary: p.boundary ?? null });
    if (pointer && ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "contextmenu"].includes(type)) pointer.events.push({ event, type, trusted: event.isTrusted, originalTarget: event.composedPath().includes(pointer.control), source: p.leaf.view.editor?.getValue() === pointer.source });
  }, { capture: true, signal: p.abort.signal });
  return { root: p.root, leaf: p.leaf.id, actualReadOnly: app.vault.readOnly, originalLeaves: p.original.length };
}

async function closeTableFixture() {
  const p = __tableAuthoring, w = p.workspace;
  p.assertCurrent(); p.abort.abort();
  for (const leaf of [...p.owned].reverse()) {
    if (w.getLeafById(leaf.id) !== leaf) continue;
    const v = leaf.view, owner = p.tableOwner;
    if (v.file && (!p.paths.includes(v.file.path) || app.vault.getFileByPath(v.file.path) !== v.file)
      || owner && (v !== owner.view || v.file !== owner.file || v.editor !== owner.editor || v.session !== owner.session)) throw Error("Refuse closing a replaced table fixture owner");
    await w.closeLeaf(leaf); p.assertCurrent();
  }
  p.restoreTree();
  if (p.active && w.getLeafById(p.active.id) === p.active) w.setActiveLeaf(p.active, { focus: false });
  w.lastFile = p.lastFile;
  if (app.sidebars !== p.sidebar) throw Error("Table sidebar owner changed");
  p.sidebar.restore();
}

async function restoreTablePreferences() {
  const p = __tableAuthoring, w = p.workspace;
  let previous = "", stable = 0;
  for (let frame = 0; frame < 180; frame++) {
    await new Promise(requestAnimationFrame); p.assertCurrent();
    const layout = JSON.stringify(w.getLayout()); stable = layout === previous ? stable + 1 : 1; previous = layout;
    if (stable >= 3) break;
    if (frame === 179) throw Error("The original table cleanup layout never settled");
  }
  const projected = p.fixturePreferences.project(w.getLayout());
  if (JSON.stringify(projected.layout) !== p.layout) throw Error("Table cleanup refuses an unrelated full layout change");
  const restored = p.fixturePreferences.restore();
  if (JSON.stringify(w.getLayout()) !== p.layout) throw Error("The complete original table layout was not restored");
  await w.flushLayout(); p.assertCurrent();
  if (JSON.stringify(w.getLayout()) !== p.layout) throw Error("The original table layout changed during its final flush");
  return restored;
}

function tableRestored() {
  const p = __tableAuthoring, w = app.workspace, m = app.plugins.modules["@codemirror/commands"];
  const owners = p.original.map(o => { const v = o.leaf.view, e = v.editor; return {
    leaf: w.getLeafById(o.leaf.id) === o.leaf, parent: o.leaf.parent === o.parent, root: o.leaf.getRoot() === o.root, document: v.containerEl.ownerDocument === o.document,
    view: v === o.view, file: v.file === o.file, state: JSON.stringify(v.getState()) === JSON.stringify(o.state), editor: e === o.editor,
    session: v.session === o.session, saved: v.session?.document === o.saved, text: e?.getValue() === o.text,
    doc: !e || e.cm === o.cm && e.cm.state.doc === o.doc, selection: !e || e.cm.state.selection.eq(o.selection),
    undo: !e || m.undoDepth(e.cm.state) === o.undo, redo: !e || m.redoDepth(e.cm.state) === o.redo,
    history: JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex,
  }; });
  const recents = p.fixtureRecents.diagnostics(), preferences = p.fixturePreferences.diagnostics();
  const checks = { root: p.current(), owners: owners.every(o => Object.values(o).every(Boolean)), layout: JSON.stringify(w.getLayout()) === p.layout,
    recent: w.recentFiles === p.recentOwner && w.recentFilesState === p.recentStateOwner && w.recentFilesRoot === p.recentRoot
      && JSON.stringify(w.recentFiles.serialize()) === JSON.stringify(p.recent) && JSON.stringify(recents.opaqueBefore) === JSON.stringify(recents.opaqueCurrent),
    ownedClosed: p.owned.every(leaf => w.getLeafById(leaf.id) !== leaf && !leaf.view.isLoaded),
    sessions: !p.paths.some(path => w.sessions.has(path)) && w.sessions.size === p.originalSessions.size && [...p.originalSessions].every(([path, session]) => w.sessions.get(path) === session),
    observersAborted: p.abort.signal.aborted, recentsRestored: recents.restored && recents.disposed && recents.failures.length === 0,
    recentObserversRestored: recents.owners.producer && recents.owners.rename, preferencesRestored: preferences.restored && preferences.disposed };
  return { checks, owners, diagnostics: { recents, preferences }, layouts: { before: p.layout, after: JSON.stringify(w.getLayout()) } };
}

function tableCheckpoint() {
  const p = __tableAuthoring, v = p.leaf.view, e = v.editor, cm = e.cm, commands = app.plugins.modules["@codemirror/commands"];
  if (p.app !== app || app.vault !== p.vault || app.vault.rootPath !== p.root || v.file.path !== p.paths[0] || v.getEditingMode() !== "live-preview"
    || v.session.text !== e.getValue() || !v.sourceEl.checkVisibility() || !cm.dom.isConnected) throw Error("The original visible table source is not ready");
  p.checkpoint = { leaf: p.leaf, view: v, file: v.file, editor: e, cm, session: v.session, saved: v.session.document, doc: cm.state.doc, selection: cm.state.selection,
    text: e.getValue(), undo: commands.undoDepth(cm.state), redo: commands.redoDepth(cm.state), cell: p.cellCM };
  return { text: e.getValue(), undo: p.checkpoint.undo, redo: p.checkpoint.redo };
}
function tableReadOnlyCheckpoint(phase, capture) {
  const p = __tableAuthoring, o = p.tableOwner, c = p.checkpoint, v = p.leaf.view, e = v.editor, cm = e.cm, m = app.plugins.modules["@codemirror/commands"], View = app.plugins.modules["@codemirror/view"].EditorView;
  p.assertCurrent();
  const owners = { root: p.current(), leaf: p.workspace.getLeafById(p.leaf.id) === p.leaf && c?.leaf === p.leaf,
    view: v === o.view && c?.view === o.view, file: v.file === o.file && c?.file === o.file && app.vault.getFileByPath(o.file.path) === o.file,
    editor: e === o.editor && c?.editor === o.editor, cm: cm === c?.cm && cm.dom.isConnected && v.sourceEl.contains(cm.dom),
    session: v.session === o.session && c?.session === o.session && p.workspace.sessions.get(o.file.path) === o.session };
  if (!Object.values(owners).every(Boolean) || v.getEditingMode() !== "live-preview" || !v.sourceEl.checkVisibility() || cm.state.facet(View.editable)) throw Error("The original noneditable table source owner is required");
  if (phase !== "before" && phase !== "afterPoint") throw Error("Unknown readonly checkpoint phase");
  if (phase === "afterPoint" && (e.getValue() !== c.text || m.undoDepth(cm.state) !== c.undo || m.redoDepth(cm.state) !== c.redo
    || !p.pointer?.control.isConnected || !cm.dom.contains(p.pointer.control) || p.pointer.source !== c.text)) throw Error("Readonly pointer preparation changed the original source, history or target");
  const previous = phase === "afterPoint" ? c : null, baseline = capture(), saved = v.session.document;
  (p.readOnlySetup ??= {})[phase] = { owners, root: p.root, leaf: p.leaf.id, file: o.file.path, source: baseline.text, undo: baseline.undo, redo: baseline.redo,
    sameDoc: !previous || cm.state.doc === previous.doc, sameSavedDocument: !previous || saved === previous.saved,
    selection: cm.state.selection.toJSON(), previousSelection: previous?.selection.toJSON() ?? null,
    saved: { version: saved.version, hasBom: saved.hasBom, content: saved.content }, previousSaved: previous ? { version: previous.saved.version, hasBom: previous.saved.hasBom, content: previous.saved.content } : null };
  return baseline;
}
function tableProof(expected, passive = false, mode = "live-preview") {
  const p = __tableAuthoring, c = p.checkpoint, v = p.leaf.view, e = v.editor, cm = e.cm, m = app.plugins.modules["@codemirror/commands"];
  p.lastProof = { requestedPassive: passive, mode, sourceMatches: e.getValue() === expected,
    components: { doc: cm.state.doc === c.doc, selection: cm.state.selection.eq(c.selection), saved: v.session.document === c.saved, undo: m.undoDepth(cm.state) === c.undo, redo: m.redoDepth(cm.state) === c.redo },
    current: { selection: cm.state.selection.toJSON(), docLength: cm.state.doc.length, saved: { version: v.session.document?.version, hasBom: v.session.document?.hasBom, content: v.session.document?.content }, undo: m.undoDepth(cm.state), redo: m.redoDepth(cm.state) },
    checkpoint: { selection: c.selection.toJSON(), docLength: c.doc.length, saved: { version: c.saved?.version, hasBom: c.saved?.hasBom, content: c.saved?.content }, undo: c.undo, redo: c.redo } };
  return { root: app === p.app && app.vault === p.vault && app.vault.rootPath === p.root && app.vault.adapter === p.adapter,
    leaf: app.workspace.getLeafById(p.leaf.id) === c.leaf, view: v === c.view, file: v.file === c.file && app.vault.getFileByPath(v.file.path) === c.file,
    editor: e === c.editor, cm: cm === c.cm, session: v.session === c.session && app.workspace.sessions.get(v.file.path) === c.session,
    registered: p.leaf.view === v, visible: (mode === "preview" ? v.previewEl.checkVisibility() && !v.sourceEl.checkVisibility() : v.sourceEl.checkVisibility()) && cm.dom.isConnected, mode: v.getEditingMode() === mode, text: e.getValue() === expected,
    passive: !passive || cm.state.doc === c.doc && cm.state.selection.eq(c.selection) && v.session.document === c.saved && m.undoDepth(cm.state) === c.undo && m.redoDepth(cm.state) === c.redo,
    undo: m.undoDepth(cm.state), redo: m.redoDepth(cm.state), exactSelection: cm.state.selection.eq(c.selection) };
}
function tableModeSnapshot() {
  const p = __tableAuthoring, c = p.checkpoint, v = p.leaf.view, e = v.editor, state = e.cm.state, commands = app.plugins.modules["@codemirror/commands"];
  return { mode: v.getEditingMode(), source: e.getValue(), selection: state.selection.toJSON(), docLength: state.doc.length,
    sameDoc: state.doc === c.doc, sameSavedDocument: v.session.document === c.saved, sameSelection: state.selection.eq(c.selection),
    savedVersion: v.session.document.version, undo: commands.undoDepth(state), redo: commands.redoDepth(state) };
}
async function readingTableGeometry(expectedLines) {
  const p = __tableAuthoring, c = p.checkpoint, v = p.leaf.view, preview = v.previewEl;
  const section = preview.querySelector(":scope > .markdown-preview-section");
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (!section?.isConnected || preview.querySelector(":scope > .markdown-preview-section") !== section || !preview.checkVisibility()
    || v !== c.view || v.file !== c.file || v.session !== c.session || v.editor.cm !== c.cm || v.getEditingMode() !== "preview"
    || v.editor.getValue() !== c.text) throw Error("The original visible Reading table owner changed before measurement");
  // Reading strips authored source-line attributes and restores only its own
  // opaque renderer UUIDs. Do not adopt raw HTML or another embedded Reading view.
  const generated = [...section.querySelectorAll("table[data-source-line]")].filter(table => table.closest(".markdown-preview-view") === preview);
  const tables = expectedLines.map(([label, line]) => {
    const matches = generated.filter(table => table.dataset.sourceLine === String(line)
      && table.rows[0]?.cells[0]?.textContent.trim() === label);
    if (matches.length !== 1) throw Error("Reading table source provenance is missing or ambiguous: " + label);
    const table = matches[0], head = table.rows[0], body = table.rows[1];
    if (!head || !body) throw Error("Reading table is missing its original header/body rows: " + label);
    const header = [...head.cells].map(cell => cell.getBoundingClientRect().toJSON()), firstBody = [...body.cells].map(cell => cell.getBoundingClientRect().toJSON());
    return { label, sourceLine: table.dataset.sourceLine, expectedLine: line, display: getComputedStyle(table).display, header, firstBody,
      rowRects: { header: head.getBoundingClientRect().toJSON(), body: body.getBoundingClientRect().toJSON() },
      columns: header.length === firstBody.length && header.every((rect, index) => Math.abs(rect.x - firstBody[index].x) <= 1 && Math.abs(rect.width - firstBody[index].width) <= 1),
      adjacent: Math.abs(head.getBoundingClientRect().bottom - body.getBoundingClientRect().top) <= 1,
      nonzero: header.concat(firstBody).every(rect => rect.width > 0 && rect.height > 0) };
  });
  const raw = [...section.querySelectorAll("table")].find(table => table.closest(".markdown-preview-view") === preview && table.textContent.includes("Spoof"));
  return { mode: v.getEditingMode(), sectionOwned: section.parentElement === preview, generatedCount: generated.length,
    rawHtmlExcluded: Boolean(raw && raw.dataset.sourceLine === undefined && !generated.includes(raw) && !raw.querySelector("[data-table-cell],[data-table-input]")), tables };
}
function tablePresentation(expectedMode, includeActive = false) {
  const p = __tableAuthoring, v = p.leaf.view, e = v.editor, cm = e.cm, owner = p.tableOwner;
  p.assertCurrent();
  const mode = v.getEditingMode(), reading = mode === "preview", root = reading ? v.previewEl : v.sourceEl;
  if (mode !== expectedMode || v !== owner.view || v.file !== owner.file || e !== owner.editor || v.session !== owner.session
    || p.workspace.getLeafById(p.leaf.id) !== p.leaf || !root.checkVisibility() || !cm.dom.isConnected) throw Error("The original visible table presentation owner is required");
  const doc = cm.state.doc, selection = cm.state.selection, saved = v.session.document, source = e.getValue();
  const properties = ["display", "box-sizing", "white-space", "overflow-x", "overflow-y", "width", "min-width", "max-width", "height", "margin-left", "margin-right", "margin-top", "margin-bottom", "padding-left", "padding-right", "padding-top", "padding-bottom", "line-height", "text-align", "flex", "align-items", "justify-content", "-webkit-user-modify"];
  const box = element => { if (!element) return null; const style = getComputedStyle(element); return { tag: element.tagName, className: element.className,
    rect: element.getBoundingClientRect().toJSON(), clientWidth: element.clientWidth, scrollWidth: element.scrollWidth, clientHeight: element.clientHeight,
    scrollHeight: element.scrollHeight, contentEditable: element.contentEditable, contentEditableAttr: element.getAttribute("contenteditable"), isContentEditable: element.isContentEditable,
    css: Object.fromEntries(properties.map(key => [key, style.getPropertyValue(key)])) }; };
  const generated = reading ? [...root.querySelectorAll("table[data-source-line]")].filter(table => table.closest(".markdown-preview-view") === root) : [];
  const tables = ["Name", "Nested", "Listed"].map(label => {
    const table = reading ? generated.find(table => table.rows[0]?.cells[0]?.textContent.trim() === label) : p.find(label);
    if (!table) throw Error("The original generated table is required: " + label);
    const host = reading ? null : table.closest(".cm-live-widget"), rows = [...table.rows].map((row, rowIndex) => [...row.cells].map((cell, col) => ({ row: rowIndex, col,
      align: cell.getAttribute("align"), textAlign: getComputedStyle(cell).textAlign, isContentEditable: cell.isContentEditable, rect: cell.getBoundingClientRect().toJSON() })));
    return { label, table: box(table), host: box(host), rows };
  });
  const nested = reading ? generated.find(table => table.rows[0]?.cells[0]?.textContent.trim() === "Nested") : p.find("Nested"), callout = nested.closest(".callout"), body = callout?.querySelector(":scope > .callout-content");
  if (!body || !body.contains(nested)) throw Error("The original nested table callout body is required");
  const shell = reading ? null : nested.closest("[data-table-container]"), list = [...body.children].find(child => child.tagName === "UL"), item = list?.querySelector(":scope > li"), bodyBounds = body.getBoundingClientRect();
  const controls = shell ? [...shell.querySelectorAll("[data-table-add],[data-table-handle]")].map(control => {
    const bounds = control.getBoundingClientRect(), x = (bounds.left + bounds.right) / 2, y = (bounds.top + bounds.bottom) / 2, inViewport = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight, hit = inViewport ? document.elementFromPoint(x, y) : null;
    let visibleCenter = inViewport;
    for (let parent = control.parentElement; parent && visibleCenter; parent = parent.parentElement) {
      const style = getComputedStyle(parent), clip = parent.getBoundingClientRect();
      if (style.overflowX !== "visible" && (x < clip.left || x >= clip.right)) visibleCenter = false;
      if (style.overflowY !== "visible" && (y < clip.top || y >= clip.bottom)) visibleCenter = false;
    }
    return { add: control.dataset.tableAdd ?? null, handle: control.dataset.tableHandle ?? null, ...box(control), inViewport, visibleCenter,
      contained: bounds.left >= bodyBounds.left - 1 && bounds.right <= bodyBounds.right + 1 && bounds.top >= bodyBounds.top - 1 && bounds.bottom <= bodyBounds.bottom + 1,
      reachable: !visibleCenter || hit === control || control.contains(hit), hit: hit?.tagName ?? null };
  }) : [];
  let active = null;
  if (includeActive) {
    const input = p.heldInput, View = app.plugins.modules["@codemirror/view"].EditorView, child = input && View.findFromDOM(input), cell = input?.closest("[data-table-cell]"), host = input?.closest(".cm-live-widget"), editor = input?.closest(".cm-editor"), scroller = editor?.querySelector(".cm-scroller"), line = input?.querySelector(".cm-line");
    if (!input || document.activeElement !== input || child !== p.cellCM || child === cm || !cell || !host || !scroller || !line) throw Error("The exact focused independent cell editor is required for presentation");
    const range = document.createRange(); range.selectNodeContents(line);
    active = { cell: box(cell), host: box(host), input: box(input), editor: box(editor), scroller: box(scroller), line: box(line), textRect: range.getBoundingClientRect().toJSON(),
      originalChild: child === p.cellCM && input === p.heldInput, insideOriginalSource: cm.dom.contains(host) && host.contains(input) };
  }
  return { schema: "table-presentation-v1", mode, tables, callout: { callout: box(callout), body: box(body), shell: box(shell), list: box(list), item: box(item), controls }, active,
    owner: { root: p.current(), leaf: p.workspace.getLeafById(p.leaf.id) === p.leaf, view: p.leaf.view === v, file: v.file === owner.file,
      editor: v.editor === e && e.cm === cm, session: v.session === owner.session, source: e.getValue() === source, doc: cm.state.doc === doc,
      selection: cm.state.selection.eq(selection), saved: v.session.document === saved } };
}
async function tablePoint(label, row, col, kind, title, button) {
  const p = __tableAuthoring, v = p.leaf.view, original = v.editor.getValue(), file = v.file, cm = v.editor.cm;
  const table = p.find(label), control = kind === "menu" ? [...document.querySelectorAll(".menu [data-menu-title]")].find(item => item.dataset.menuTitle === title && item.checkVisibility())
    : kind === "add-row" ? table?.closest("[data-table-container]")?.querySelector('[data-table-add="row"]')
    : kind === "add-col" ? table?.closest("[data-table-container]")?.querySelector('[data-table-add="col"]') : table?.rows[row]?.cells[col];
  if (!control) throw Error("Missing actual owned table control " + [label, row, col, kind, title]);
  control.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  let last = null, stable = 0;
  for (let frame = 0; frame < 120; frame++) {
    await new Promise(requestAnimationFrame);
    if (app.vault !== p.vault || app.vault.rootPath !== p.root || p.leaf.view !== v || v.file !== file || v.editor.cm !== cm || v.editor.getValue() !== original || !control.isConnected) throw Error("Table control changed before trusted input");
    const rect = control.getBoundingClientRect(), x = (rect.left + rect.right) / 2, y = (rect.top + rect.bottom) / 2, hit = document.elementFromPoint(x, y);
    const shape = JSON.stringify([rect.left, rect.top, rect.width, rect.height]), reachable = control.checkVisibility() && rect.width > 0 && rect.height > 0 && x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && (hit === control || control.contains(hit));
    stable = reachable && shape === last ? stable + 1 : reachable ? 1 : 0; last = shape;
    if (stable >= 3) { p.pointer = { control, source: original, kind, label, row, col, title, button, events: [], rect: rect.toJSON() }; p.pointers.push(p.pointer); return { x, y }; }
  }
  throw Error("The original table control never reached stable unobscured geometry");
}
function tableDiagnostics() {
  const p = globalThis.__tableAuthoring;
  const rendered = p?.leaf.view.getEditingMode?.() === "preview" ? p.leaf.view.previewEl : p?.leaf.view.sourceEl;
  return p ? { root: app.vault.rootPath, file: p.leaf.view.file?.path, mode: p.leaf.view.getEditingMode?.(), source: p.leaf.view.editor?.getValue(),
    selection: p.leaf.view.editor?.cm.state.selection.toJSON(), focus: document.activeElement?.outerHTML, lastProof: p.lastProof ?? null, readOnlySetup: p.readOnlySetup ?? null,
    tables: [...(rendered?.querySelectorAll("table") ?? [])].map(table => ({ sourceLine: table.dataset.sourceLine, controlled: Boolean(table.closest("[data-table-container]")), html: table.outerHTML.slice(0, 16000) })),
    events: p.events.map(({ event, ...record }) => ({ ...record, preventedAfterDispatch: event.defaultPrevented })),
    pointers: p.pointers.map(({ control, events, ...record }) => ({ ...record, events: events.map(({ event, ...entry }) => ({ ...entry, preventedAfterDispatch: event.defaultPrevented })) })) } : null;
}

/** Real source/editor controls, portable to native files or the owned genuine OPFS port. */
export async function checkTableAuthoring(tools) {
  const { directory, evaluate, command, press, wait, capture, report } = tools;
  const { readFile, writeFile, mkdir, unlink, rmdir } = tools.files ?? nativeFiles;
  const folder = "Rendered tables " + randomUUID().slice(0, 8), path = folder + "/Tables.md", target = folder + "/Target.md";
  const top = ["| Name | Value |", "| :--- | ---: |  ", "| item10 | `code\\|pipe` |", "| item2 | [Target](Target.md) |"].join("\r\n");
  const source = "---\r\nopaque: 9007199254740993 # preserve exact\r\n---\r\n# Rendered table fixture λ\r\n\r\nBefore exact 😀.\r\n\r\n" + top
    + "\r\n\r\n> [!note]+ **Rich callout**\r\n>\r\n> | Nested | Value |\r\n> | --- | --- |\r\n> | inside | nested\\|pipe |\r\n>\r\n> - [ ] Original task after table\r\n\r\n"
    + "- List owner\r\n\r\n  > | Listed | Value |\r\n  > | --- | --- |\r\n  > | list cell | `rich` |\r\n\r\n"
    + "> [!note]+ Authored HTML\r\n>\r\n> <table class=\"table-editor\" data-source-line=\"0\"><tbody><tr><td>Spoof</td><td>Never controls</td></tr></tbody></table>\r\n\r\nAfter exact body.\r\n";
  const targetBytes = "\ufeff# Target\r\n\r\nForeign exact bytes λ😀.\r\n", createdFiles = [], checks = [], observations = { edits: [], boundaries: { osClipboard: false, nativeCalendar: false, nativeDrag: false, clipboard: "focused real cell renderer ClipboardEvent/DataTransfer fixture" }, presentation: { activeCells: [], alignmentEdits: [] } };
  const pass = message => { checks.push(message); if (tools.pass) tools.pass(message); else { report.checks.push(message); console.log("PASS " + message); } };
  const optional = name => readFile(join(directory, ".obsidian", name)).catch(error => { if (error.code !== "ENOENT") throw error; return null; });
  const configs = new Map(); let begun = false, created = false, configurationBytes = false, failure, stage = "baseline";
  const idle = () => wait("!app.changingVault&&!app.core.busy&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading)", "table queues settle");
  const save = async () => { await idle(); await evaluate("__tableAuthoring.leaf.view.session.save()"); await idle(); };
  const text = () => evaluate("__tableAuthoring.leaf.view.editor.getValue()");
  const checkpoint = async () => { await save(); return evaluate(invoke(tableCheckpoint)); };
  const proof = async (expected, passive = false, mode = "live-preview") => { const record = await evaluate(invoke(tableProof, expected, passive, mode)); for (const [key, value] of Object.entries(record)) if (!["undo", "redo", "exactSelection"].includes(key)) assert.equal(value, true, key); return record; };
  const physical = async expected => { assert.equal(await readFile(join(directory, path), "utf8"), "\ufeff" + expected); assert.equal(await readFile(join(directory, target), "utf8"), targetBytes); };
  const presentation = async (mode, includeActive = false) => {
    const record = await evaluate(invoke(tablePresentation, mode, includeActive));
    for (const [key, value] of Object.entries(record.owner)) assert.equal(value, true, "presentation owner " + key);
    assert.equal(record.mode, mode);
    for (const table of record.tables) {
      if (mode === "live-preview") { assert.equal(table.host.contentEditableAttr, "false", table.label + " explicit readonly widget host"); assert.equal(table.host.contentEditable, "false"); assert.equal(table.host.isContentEditable, false); assert.equal(table.host.css["-webkit-user-modify"], "read-only"); }
      assert.equal(table.table.isContentEditable, false, table.label + " rendered table is not an editable DOM island");
      for (const row of table.rows) for (const cell of row) { const expected = { left: "start", center: "center", right: "end" }[cell.align]; if (expected) assert.equal(cell.textAlign, expected, table.label + " actual " + cell.align + " alignment"); }
    }
    const nested = record.callout;
    assert.ok(nested.body.scrollWidth <= nested.body.clientWidth + 1, "the small nested table must not force a callout-wide horizontal scrollbar");
    assert.equal(nested.body.isContentEditable, false); assert.equal(nested.body.css["white-space"], "normal", "rendered callout body collapses markup newlines");
    assert.ok(nested.list && nested.item); assert.ok(Math.abs(nested.list.rect.height - nested.item.rect.height) <= 1, "the one-item task list has no anonymous preserved-newline rows");
    if (mode === "live-preview") {
      assert.equal(nested.shell.css["white-space"], "normal"); assert.equal(nested.shell.css["margin-left"], "0px"); assert.equal(nested.shell.css["margin-right"], "0px");
      assert.ok(nested.controls.length >= 6); for (const control of nested.controls) { assert.ok(control.rect.width > 0 && control.rect.height > 0); assert.equal(control.contained, true, "nested edge control is not clipped by the callout body"); assert.equal(control.reachable, true, "visible nested edge control remains reachable"); }
    }
    if (includeActive) {
      const active = record.active; assert.equal(active.originalChild, true); assert.equal(active.insideOriginalSource, true); assert.equal(active.host.isContentEditable, false); assert.equal(active.input.contentEditable, "true"); assert.equal(active.input.isContentEditable, true);
      for (const edge of ["left", "right", "top", "bottom"]) assert.equal(active.scroller.css["padding-" + edge], "0px", "nested child scroller padding " + edge);
      assert.equal(active.input.css["white-space"], "pre-wrap", "the explicit cell editor preserves literal input whitespace");
      assert.equal(active.line.css["text-align"], active.cell.css["text-align"]); assert.ok(active.textRect.left >= active.cell.rect.left - 1 && active.textRect.right <= active.cell.rect.right + 1);
    }
    return record;
  };
  const nameAlignment = (record, first = "left") => { const table = record.tables.find(table => table.label === "Name"); for (const row of table.rows) { assert.equal(row[0].align, first); assert.equal(row[1].align, "right"); } };
  const click = async (label, row = 1, col = 0, kind = "cell", title, button = "left", afterPoint) => {
    const point = await evaluate(invoke(tablePoint, label, row, col, kind, title, button));
    if (afterPoint) await afterPoint();
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, ...point, ...(type === "mouseMoved" ? {} : { button, clickCount: 1 }) });
  };
  const enter = async (label = "Name", row = 1, col = 0) => {
    await click(label, row, col);
    await wait(`(()=>{const p=__tableAuthoring,t=p.find(${q(label)}),cell=t?.rows[${row}]?.cells[${col}],input=cell?.querySelector('[data-table-input]');return input&&document.activeElement===input&&input.isConnected})()`, "the actual chosen table cell editor owns focus");
    await evaluate(`(()=>{const p=__tableAuthoring,input=p.find(${q(label)}).rows[${row}].cells[${col}].querySelector('[data-table-input]'),View=app.plugins.modules['@codemirror/view'].EditorView;p.cellCM=View.findFromDOM(input);if(!p.cellCM||p.cellCM===p.leaf.view.editor.cm)throw Error('The real independent cell editor was not created');p.heldInput=input})()`);
    await press("a", "KeyA", 65, 2);
    await wait("__tableAuthoring.cellCM.state.selection.main.from===0&&__tableAuthoring.cellCM.state.selection.main.to===__tableAuthoring.cellCM.state.doc.length", "trusted select all addresses only the real cell");
    observations.presentation.activeCells.push({ label, row, col, record: await presentation("live-preview", true) });
  };
  const undoEdit = async (before, expected, kind, stableCell = false) => {
    await wait(`__tableAuthoring.leaf.view.editor.getValue()===${q(expected)}`, "actual table action produced the exact expected source"); await save(); const accepted = await proof(expected);
    assert.equal(accepted.undo, before.undo + 1, "one isolated source transaction"); await physical(expected);
    const alignment = kind === "Align center" ? { kind, accepted: await presentation("live-preview") } : null;
    if (alignment) nameAlignment(alignment.accepted, "center");
    if (stableCell) {
      const lifetime = await evaluate("(()=>{const p=__tableAuthoring,active=document.activeElement,View=app.plugins.modules['@codemirror/view'].EditorView;return{sameCell:p.cellCM===p.checkpoint.cell,connected:p.cellCM.dom.isConnected,sameInput:p.heldInput===active,currentCell:active?View.findFromDOM(active)===p.cellCM:false}})()");
      (observations.cellAcknowledgements ??= []).push({ kind, accepted, exactPhysicalBomCrlf: true, lifetime });
      assert.equal(await evaluate("__tableAuthoring.cellCM===__tableAuthoring.checkpoint.cell&&__tableAuthoring.cellCM.dom.isConnected&&__tableAuthoring.heldInput===document.activeElement"), true, "the original cell editor survives source acknowledgement");
    }
    await evaluate("__tableAuthoring.leaf.view.editor.focus()"); await press("z", "KeyZ", 90, 2);
    await wait(`__tableAuthoring.leaf.view.editor.getValue()===${q(before.text)}`, "one trusted source Undo restores every physical table byte"); await save(); const restored = await proof(before.text);
    assert.equal(restored.undo, before.undo); assert.equal(restored.exactSelection, true); await physical(before.text);
    if (alignment) { alignment.restored = await presentation("live-preview"); nameAlignment(alignment.restored); observations.presentation.alignmentEdits.push(alignment); }
    observations.edits.push({ kind, accepted, restored, exactPhysicalBomCrlf: true, stableCell });
  };
  const menu = async (label, row, col, section, title) => { await click(label, row, col, "cell", undefined, "right"); await wait("Boolean(document.querySelector('.menu'))", "actual table context menu is open"); if (section) await click(label, row, col, "menu", section); await click(label, row, col, "menu", title); };
  report.tableAuthoring = { status: "running", scope: "owned direct rendered Markdown cell/row/column/alignment controls", checks, observations, filesPort: tools.files ? "injected owned vault port" : "native files" };
  try {
    await idle(); await evaluate("app.workspace.flushLayout()");
    observations.owner = await evaluate(`(${beginTables.toString()})(${q([path, target])},${q(folder)},(${captureFixtureRecents.toString()}),(${captureFixturePreferences.toString()}))`); begun = true; assert.equal(observations.owner.actualReadOnly, false);
    for (const name of ["app.json", "appearance.json", "types.json", "core-plugins.json"]) configs.set(name, await optional(name));
    await mkdir(join(directory, folder)); created = true; await evaluate(`__tableAuthoring.fixturePreferences.created(${q([folder])})`);
    for (const [name, bytes] of [[path, "\ufeff" + source], [target, targetBytes]]) { await writeFile(join(directory, name), bytes, { flag: "wx" }); createdFiles.push(name); await evaluate(`__tableAuthoring.fixtureRecents.created(${q([name])})`); }
    await evaluate(`(async()=>{const p=__tableAuthoring;p.assertCurrent();await app.vault.refresh();await app.metadataCache.refresh();p.assertCurrent();for(const path of ${q(createdFiles)})p.fixtureRecents.confirmCreated(path,app.vault.getFileByPath(path));const file=app.vault.getFileByPath(${q(path)});p.fixtureRecents.departTo(p.leaf,file);await p.leaf.openFile(file);p.fixtureRecents.endDeparture();p.tableOwner={view:p.leaf.view,file,editor:p.leaf.view.editor,session:p.leaf.view.session};p.leaf.view.setEditingMode('live-preview',false)})()`);
    await wait("__tableAuthoring.leaf.view.getEditingMode()==='live-preview'&&Boolean(__tableAuthoring.find('Name'))&&Boolean(__tableAuthoring.find('Nested'))&&Boolean(__tableAuthoring.find('Listed'))", "real top-level, callout and list/quote tables are rendered");
    assert.equal(await text(), source); await save(); await physical(source);
    observations.grammar = await evaluate(`(()=>{const p=__tableAuthoring,s=p.leaf.view.sourceEl,raw=[...s.querySelectorAll('table')].find(t=>t.textContent.includes('Spoof'));return{tables:['Name','Nested','Listed'].every(label=>p.find(label)?.rows.length>=2),code:p.find('Name').querySelector('code')?.textContent==='code|pipe',link:p.find('Name').querySelector('a')?.textContent==='Target',rawHtmlUnowned:Boolean(raw&&!raw.closest('[data-table-container]')&&!raw.querySelector('[data-table-cell],[data-table-input]')),task:Boolean(s.querySelector('input[data-live-quote-task]:not(:disabled)'))}})()`);
    for (const [key, value] of Object.entries(observations.grammar)) assert.equal(value, true, key);
    observations.geometry = await evaluate(`(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return['Name','Nested','Listed'].map(label=>{const table=__tableAuthoring.find(label),head=table.rows[0],body=table.rows[1],header=[...head.cells].map(cell=>cell.getBoundingClientRect().toJSON()),firstBody=[...body.cells].map(cell=>cell.getBoundingClientRect().toJSON());return{label,display:getComputedStyle(table).display,header,firstBody,columns:header.length===firstBody.length&&header.every((rect,index)=>Math.abs(rect.x-firstBody[index].x)<=1&&Math.abs(rect.width-firstBody[index].width)<=1),adjacent:Math.abs(head.getBoundingClientRect().bottom-body.getBoundingClientRect().top)<=1,nonzero:header.concat(firstBody).every(rect=>rect.width>0&&rect.height>0)}})})()`);
    for (const geometry of observations.geometry) { assert.equal(geometry.display, "table", geometry.label + " native table layout"); for (const key of ["columns", "adjacent", "nonzero"]) assert.equal(geometry[key], true, geometry.label + " " + key); }
    observations.presentation.livePreviewInitial = await presentation("live-preview"); nameAlignment(observations.presentation.livePreviewInitial);
    pass("Original top-level, callout and nested list/quote tables preserve rich code/links, exact escaped pipes and enabled original tasks; authored raw HTML receives no cell authority.");
    stage = "Reading table geometry and source round trip";
    const readingBefore = await checkpoint(), rawBefore = await readFile(join(directory, path));
    const bytes = value => ({ bytes: value.length, sha256: createHash("sha256").update(value).digest("hex"), base64: value.toString("base64") });
    const snapshotMode = async mode => { const value = await evaluate(invoke(tableModeSnapshot)); assert.equal(value.mode, mode); assert.equal(value.source, readingBefore.text); for (const key of ["sameDoc", "sameSavedDocument", "sameSelection"]) assert.equal(value[key], true, mode + " " + key); assert.equal(value.undo, readingBefore.undo); assert.equal(value.redo, readingBefore.redo); return value; };
    const roundTrip = observations.readingRoundTrip = { before: await proof(readingBefore.text, true), beforeState: await snapshotMode("live-preview"), bytesBefore: bytes(rawBefore) };
    await evaluate("__tableAuthoring.leaf.view.setEditingMode('preview',false)");
    await wait("__tableAuthoring.leaf.view.getEditingMode()==='preview'&&__tableAuthoring.leaf.view.previewEl.checkVisibility()&&!__tableAuthoring.leaf.view.sourceEl.checkVisibility()&&Boolean(__tableAuthoring.leaf.view.previewEl.querySelector(':scope > .markdown-preview-section'))", "the original actual Reading view is visibly mounted");
    await evaluate("__tableAuthoring.leaf.view.reading.whenReady()"); await idle();
    const expectedLines = [["Name", "| Name | Value |"], ["Nested", "> | Nested | Value |"], ["Listed", "  > | Listed | Value |"]].map(([label, line]) => [label, source.split("\r\n").indexOf(line)]);
    assert.ok(expectedLines.every(([, line]) => line >= 0));
    roundTrip.geometry = await evaluate(invoke(readingTableGeometry, expectedLines));
    observations.presentation.reading = await presentation("preview"); nameAlignment(observations.presentation.reading);
    roundTrip.reading = await proof(readingBefore.text, true, "preview"); assert.equal(roundTrip.reading.exactSelection, true);
    roundTrip.readingState = await snapshotMode("preview");
    const rawReading = await readFile(join(directory, path)); roundTrip.bytesReading = bytes(rawReading); assert.deepEqual(rawReading, rawBefore); await physical(readingBefore.text);
    assert.equal(roundTrip.geometry.sectionOwned, true); assert.equal(roundTrip.geometry.generatedCount, 3); assert.equal(roundTrip.geometry.rawHtmlExcluded, true);
    for (const geometry of roundTrip.geometry.tables) { assert.equal(geometry.display, "table", geometry.label + " Reading native table layout"); assert.equal(geometry.sourceLine, String(geometry.expectedLine)); for (const key of ["columns", "adjacent", "nonzero"]) assert.equal(geometry[key], true, geometry.label + " Reading " + key); }
    await capture?.("table-authoring-reading-tables");
    await evaluate("__tableAuthoring.leaf.view.setEditingMode('live-preview',false)");
    await wait("__tableAuthoring.leaf.view.getEditingMode()==='live-preview'&&__tableAuthoring.leaf.view.sourceEl.checkVisibility()&&!__tableAuthoring.leaf.view.previewEl.checkVisibility()&&['Name','Nested','Listed'].every(label=>Boolean(__tableAuthoring.find(label)))", "the same real Live Preview source returns with all original table owners");
    await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))"); await idle();
    roundTrip.after = await proof(readingBefore.text, true); assert.equal(roundTrip.after.exactSelection, true);
    roundTrip.afterState = await snapshotMode("live-preview");
    observations.presentation.livePreviewRestored = await presentation("live-preview"); nameAlignment(observations.presentation.livePreviewRestored);
    const rawAfter = await readFile(join(directory, path)); roundTrip.bytesAfter = bytes(rawAfter); assert.deepEqual(rawAfter, rawBefore); await physical(readingBefore.text);
    pass("Actual Reading tables share header/body column geometry and adjacent rows; renderer provenance excludes authored HTML, and the Reading→Live Preview round trip preserves exact BOM/CRLF bytes, source/CM owners, saved document, caret and shared history.");
    stage = "cell source acknowledgement"; await enter(); let before = await checkpoint(), expected = before.text.replace("| item10 |", "| λ😀\\|edited |" );
    await command("Input.insertText", { text: "λ😀|edited" }); await undoEdit(before, expected, "live cell source acknowledgement", true);
    pass("Trusted cell typing updates the same original cell CM and main source in one isolated shared Undo while preserving BOM/CRLF and every outside-table byte.");
    stage = "cell keyboard navigation"; await enter(); before = await checkpoint(); await press("Tab", "Tab", 9);
    await wait("document.activeElement?.closest('[data-table-cell]')?.dataset.tableCell==='1:1'", "Tab selects the next real cell"); await press("Tab", "Tab", 9, 8);
    await wait("document.activeElement?.closest('[data-table-cell]')?.dataset.tableCell==='1:0'", "Shift Tab returns to the previous cell");
    assert.equal(await text(), before.text); assert.equal(await evaluate("app.plugins.modules['@codemirror/commands'].undoDepth(__tableAuthoring.leaf.view.editor.cm.state)"), before.undo);
    await enter("Name", 2, 1); before = await checkpoint(); expected = before.text.replace("| item2 | [Target](Target.md) |", "| item2 | [Target](Target.md) |\r\n|  |  |"); await press("Enter", "Enter", 13); await undoEdit(before, expected, "Enter at last row appends a row");
    pass("Trusted Tab/Shift Tab navigate actual cells without source/history changes, and Enter at the last row appends a source-backed row with one Undo.");
    stage = "native row menus";
    for (const [title, from, to] of [["Duplicate row", "| item10 | `code\\|pipe` |", "| item10 | `code\\|pipe` |\r\n| item10 | `code\\|pipe` |"], ["Move row down", "| item10 | `code\\|pipe` |\r\n| item2 | [Target](Target.md) |", "| item2 | [Target](Target.md) |\r\n| item10 | `code\\|pipe` |"], ["Delete row", "| item10 | `code\\|pipe` |\r\n", ""]]) {
      await enter(); before = await checkpoint(); expected = before.text.replace(from, to); await menu("Name", 1, 0, "Row", title); await undoEdit(before, expected, title);
    }
    pass("Actual native Row submenus duplicate, move and delete source-backed rows, preserving every literal cell and one exact Undo per action.");
    stage = "native append buttons"; await enter(); before = await checkpoint(); expected = before.text.replace("| item2 | [Target](Target.md) |", "| item2 | [Target](Target.md) |\r\n|  |  |"); await click("Name", 0, 0, "add-row"); await undoEdit(before, expected, "actual append-row control");
    await enter(); before = await checkpoint(); expected = before.text.replace(top, ["| Name | Value |  |", "| :--- | ---: | --- |  ", "| item10 | `code\\|pipe` |  |", "| item2 | [Target](Target.md) |  |"].join("\r\n")); await click("Name", 0, 0, "add-col"); await undoEdit(before, expected, "actual append-column control");
    pass("Original visible table-edge append controls create an actual row and unaligned column, preserving all existing source cell spellings with one Undo each.");
    stage = "native column alignment and structural menus"; await enter(); before = await checkpoint(); expected = before.text.replace("| :--- | ---: |  ", "| :---: | ---: |  "); await menu("Name", 1, 0, "Column", "Align center"); await undoEdit(before, expected, "Align center");
    await enter(); before = await checkpoint(); expected = before.text.replace(top, ["| Name | Name | Value |", "| :--- | :--- | ---: |  ", "| item10 | item10 | `code\\|pipe` |", "| item2 | item2 | [Target](Target.md) |"].join("\r\n")); await menu("Name", 1, 0, "Column", "Duplicate column"); await undoEdit(before, expected, "Duplicate column");
    await enter(); before = await checkpoint(); expected = before.text.replace(top, ["| Value | Name |", "| ---: | :--- |  ", "| `code\\|pipe` | item10 |", "| [Target](Target.md) | item2 |"].join("\r\n")); await menu("Name", 1, 0, "Column", "Move column right"); await undoEdit(before, expected, "Move column right");
    await enter(); before = await checkpoint(); expected = before.text.replace(top, ["| Name |", "| :--- |  ", "| item10 |", "| item2 |"].join("\r\n")); await menu("Name", 1, 1, "Column", "Delete column"); await undoEdit(before, expected, "Delete column");
    pass("Actual Column submenus align, move and delete complete columns with exact delimiter direction, literal source and shared Undo; source bytes outside the table stay unchanged.");
    stage = "native numeric sort"; await enter(); before = await checkpoint(); expected = before.text.replace("| item10 | `code\\|pipe` |\r\n| item2 | [Target](Target.md) |", "| item2 | [Target](Target.md) |\r\n| item10 | `code\\|pipe` |"); await menu("Name", 1, 0, null, "Sort A → Z"); await undoEdit(before, expected, "rendered numeric sort");
    pass("The actual table sort menu uses rendered numeric keys, keeps the header, and moves original code/link spellings intact in one Undo.");
    stage = "nested table cell editing";
    for (const [label, old, next] of [["Nested", "> | inside |", "> | nested λ\\|new |"], ["Listed", "  > | list cell |", "  > | listed λ\\|new |"]]) {
      await enter(label); before = await checkpoint(); expected = before.text.replace(old, next); await command("Input.insertText", { text: label === "Nested" ? "nested λ|new" : "listed λ|new" }); await undoEdit(before, expected, label + " rich nested cell", true);
    }
    pass("Actual callout and list/quote cells edit in place with original rich/task controls and exact container prefixes, each retaining the original cell editor and one source Undo.");
    stage = "cell plaintext paste boundary"; await enter(); before = await checkpoint(); expected = before.text.replace("| item10 |", "| literal \\| one<br>next |" );
    observations.paste = await evaluate(`(()=>{const p=__tableAuthoring,input=document.activeElement;if(input!==p.heldInput||!input.matches('[data-table-input]'))throw Error('The original focused cell is required');const transfer=new DataTransfer();transfer.setData('text/plain',${q("literal | one\nnext")});const event=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer});p.boundary='focused-cell-clipboard-event';try{input.dispatchEvent(event)}finally{p.boundary=null}return{trusted:event.isTrusted,prevented:event.defaultPrevented,types:[...transfer.types]}})()`);
    assert.equal(observations.paste.trusted, false); assert.equal(observations.paste.prevented, true); await undoEdit(before, expected, "declared renderer plaintext cell paste", true);
    pass("A declared focused-cell renderer paste boundary retains one literal value, escapes pipes and stores line breaks as br, with no OS clipboard and one exact source Undo.");
    stage = "noneditable and closed ownership"; await evaluate("__tableAuthoring.leaf.view.editor.setEditable(false)"); await wait("Boolean(__tableAuthoring.find('Name')?.closest('[data-table-container]').classList.contains('is-readonly'))", "actual noneditable table controls acknowledge the editor barrier");
    const readOnlyCheckpoint = phase => evaluate(`(${tableReadOnlyCheckpoint.toString()})(${q(phase)},(${tableCheckpoint.toString()}))`);
    await save(); before = await readOnlyCheckpoint("before");
    await click("Name", 1, 0, "cell", undefined, "left", async () => {
      const ready = await readOnlyCheckpoint("afterPoint"); assert.equal(ready.text, before.text); assert.equal(ready.undo, before.undo); assert.equal(ready.redo, before.redo); before = ready;
    }); assert.equal(await evaluate("Boolean(__tableAuthoring.leaf.view.sourceEl.querySelector('[data-table-input]'))"), false); await proof(before.text, true); await evaluate("__tableAuthoring.leaf.view.editor.setEditable(true)");
    await wait("!__tableAuthoring.find('Name')?.closest('[data-table-container]').classList.contains('is-readonly')", "the actual writable table projection returns"); await enter(); before = await checkpoint();
    await capture?.("table-authoring-live-cells"); await evaluate("__tableAuthoring.leaf.view.editor.focus()"); await press("w", "KeyW", 87, 2);
    await wait("app.workspace.getLeafById(__tableAuthoring.leaf.id)!==__tableAuthoring.leaf", "trusted close retires the real table owner");
    observations.closed = await evaluate("(()=>{const p=__tableAuthoring,input=p.heldInput,connected=input.isConnected;input.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'STALE'}));return{connected,source:p.checkpoint.editor.getValue()===p.checkpoint.text,cellDisconnected:!p.cellCM.dom.isConnected}})()"); assert.equal(observations.closed.connected, false); assert.equal(observations.closed.source, true); assert.equal(observations.closed.cellDisconnected, true); await physical(before.text);
    pass("Actual CM editability disables cell controls without changing source/history, and a trusted tab close disposes the original cell editor so held detached input cannot mutate the note.");
    observations.events = await evaluate(invoke(tableDiagnostics));
    for (const pointer of observations.events.pointers) {
      const expected = ["pointerdown", "pointerup", pointer.button === "right" ? "contextmenu" : "click"];
      const actual = pointer.events.filter(event => expected.includes(event.type));
      assert.ok(expected.every(type => actual.some(event => event.type === type)), "all three actual trusted pointer phases");
      assert.ok(actual.every(event => event.trusted && event.originalTarget && event.source), "actual owned trusted pointer sequence");
    }
    report.tableAuthoring.status = "passed";
  } catch (error) {
    failure = error; report.tableAuthoring.status = "failed"; report.tableAuthoringFailure = { stage, message: String(error), stack: error?.stack };
    report.tableAuthoringFailure.snapshot = await evaluate(invoke(tableDiagnostics)).catch(error => ({ unavailable: String(error) }));
    if (tools.persistEvidence) await tools.persistEvidence("table-authoring-failure.json", report.tableAuthoringFailure).catch(() => {});
    try { await capture?.("table-authoring-precleanup-failure"); } catch (error) { report.tableAuthoringFailure.captureError = String(error); }
  } finally {
    const errors = [], sameRoot = !begun || await evaluate("Boolean(globalThis.__tableAuthoring?.current())").catch(() => false);
    if (!sameRoot) { errors.push(Error("Table cleanup refuses a foreign vault")); }
    else {
      if (begun) try {
        await evaluate(invoke(closeTableFixture)); await idle();
        report.tableAuthoringRecents = await evaluate("(()=>{const p=__tableAuthoring;p.assertCurrent();const projected=p.fixturePreferences.project(p.workspace.getLayout());if(JSON.stringify(projected.layout)!==p.layout)throw Error('Table cleanup refuses an unrelated full layout before deletion');return p.fixtureRecents.restore()})()");
        assert.equal(report.tableAuthoringRecents.restored, true); assert.equal(report.tableAuthoringRecents.descriptorRestored, true);
      } catch (error) { errors.push(error); }
      if (!errors.length) try {
        for (const name of createdFiles) {
          assert.equal(await readFile(join(directory, name), "utf8"), name === path ? "\ufeff" + source : targetBytes, "only remove an exact original owned table fixture");
          await evaluate("__tableAuthoring.assertCurrent()"); await unlink(join(directory, name));
        }
        if (created) { await evaluate("__tableAuthoring.assertCurrent()"); await rmdir(join(directory, folder)); }
        if (createdFiles.length || created) await evaluate("(async()=>{const p=__tableAuthoring;p.assertCurrent();await app.vault.refresh();await app.metadataCache.refresh();p.assertCurrent()})()");
      } catch (error) { errors.push(error); }
      if (begun && !errors.length) try {
        await idle(); report.tableAuthoringPreferences = await evaluate(invoke(restoreTablePreferences)); assert.equal(report.tableAuthoringPreferences.restored, true);
        for (const [name, bytes] of configs) assert.deepEqual(await optional(name), bytes, "exact original " + name); configurationBytes = true;
      } catch (error) { errors.push(error); }
    }
    if (begun) {
      try { await evaluate("(()=>{const p=globalThis.__tableAuthoring;p.abort.abort();try{p.fixtureRecents.dispose()}finally{p.fixturePreferences.dispose()}})()"); } catch (error) { errors.push(error); }
      try {
        report.tableAuthoringFixtureDiagnostics = await evaluate("(()=>{const p=__tableAuthoring;return{recents:p.fixtureRecents.diagnostics(),preferences:p.fixturePreferences.diagnostics()}})()");
        if (sameRoot) {
          const restored = await evaluate(invoke(tableRestored));
          report.tableAuthoringRestored = { ...restored.checks, configurationBytes };
          report.tableAuthoringRestoredOwners = restored.owners; report.tableAuthoringCleanupLayouts = restored.layouts;
          for (const [key, value] of Object.entries(restored.checks)) assert.equal(value, true, key);
        }
      } catch (error) { errors.push(error); }
      try { await evaluate(`(()=>{const p=globalThis.__tableAuthoring;if(p?.paths?.[0]===${q(path)}&&p.paths[1]===${q(target)}){p.abort.abort();delete globalThis.__tableAuthoring}})()`); } catch (error) { errors.push(error); }
    }
    if (errors.length) { report.tableAuthoring.status = "failed"; report.tableAuthoringCleanupErrors = errors.map(String); failure = new AggregateError([...(failure ? [failure] : []), ...errors], "Table authoring validation/cleanup failed"); }
  }
  if (failure) throw failure;
}
