import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import { mkdir, readFile, writeFile, unlink, rmdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkReadingPresentation } from "./reading-presentation-scenarios.mjs";
import { checkTextLayout } from "./text-layout-scenarios.mjs";
import { checkEditorSyntax, EDITOR_SYNTAX_SOURCE } from "./editor-syntax-scenarios.mjs";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`, bytes = text => Buffer.from("\ufeff" + text);
const sourceSelector = '[data-editor-presentation-role="mixed"] .markdown-source-view';

function beginPresentation(fixture) {
  if (globalThis.__editorPresentation) throw Error("Editor presentation fixture already owns the page");
  const w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  if (app.vault.readOnly || app.changingVault || w.isChangingFiles || w.isChangingLayout || app.core.busy || !app.core.isEnabled("properties")) throw Error("Editor presentation needs the idle writable vault with Properties enabled");
  if ([...w.sessions.values()].some(session => session.dirty || session.isSaving || session.isReloading)) throw Error("Editor presentation will not save another scenario's pending source");
  const baseline = w.leaves().map(leaf => {
    const view = leaf.view, editor = view.editor, cm = editor?.cm, session = view.session;
    return { leaf, view, editor, cm, session, file: view.file, doc: cm?.state.doc, saved: session?.document, text: editor?.getValue(), sessionText: session?.text, dirty: session?.dirty,
      undo: cm && commands.undoDepth(cm.state), redo: cm && commands.redoDepth(cm.state), selection: cm && JSON.stringify(cm.state.selection.toJSON()), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex };
  });
  globalThis.__editorPresentation = { fixture, root: app.vault.rootPath, baseline, layout: JSON.stringify(w.getLayout()), restoreTree: w.snapshotTree(), lastFile: w.lastFile,
    recent: w.recentFiles.serialize(), owners: {}, owned: [], autosave: app.markdownAutosave.enabled };
  return { root: app.vault.rootPath, leaves: baseline.length, autosave: app.markdownAutosave.enabled, host: document.body.classList.contains("is-browser") ? "web" : "desktop" };
}

async function preparePresentation() {
  const p = globalThis.__editorPresentation;
  if (!p || app.vault.rootPath !== p.root) throw Error("Presentation vault owner changed");
  await app.configuration.read("app"); app.markdownAutosave.configure(); await app.vault.refresh(); await app.metadataCache.refresh();
  return !app.markdownAutosave.enabled;
}

async function openPresentation(path, role) {
  const p = globalThis.__editorPresentation, w = app.workspace, file = app.vault.getFileByPath(path);
  if (!p || !file || app.vault.rootPath !== p.root || !path.startsWith(p.fixture.folder + "/")) throw Error("Missing owned presentation note");
  const leaf = w.getLeaf("tab"); p.owned.push(leaf); await leaf.openFile(file); const view = leaf.view;
  view.setEditingMode("live-preview", false); view.containerEl.dataset.editorPresentationRole = role; leaf.tabHeaderEl.dataset.editorPresentationTab = role;
  const editor = view.editor, cm = editor.cm, session = view.session;
  editor.setCursor(editor.lastLine(), 0); editor.focus();
  p.owners[role] = { leaf, view, file, editor, cm, session, doc: cm.state.doc, saved: session.document };
  return { id: leaf.id, file: file.path, mode: view.getEditingMode(), text: editor.getValue(), bom: session.document.hasBom };
}

function presentationOwner(role) {
  const p = globalThis.__editorPresentation, o = p.owners[role], m = app.plugins.modules["@codemirror/commands"];
  return { sameRoot: app.vault.rootPath === p.root, sameLeaf: app.workspace.getLeafById(o.leaf.id) === o.leaf, sameView: o.leaf.view === o.view && o.view.isLoaded,
    sameFile: o.view.file === o.file && app.vault.getFileByPath(o.file.path) === o.file, sameEditor: o.view.editor === o.editor, sameCM: o.editor.cm === o.cm,
    sameSession: o.view.session === o.session && app.workspace.sessions.get(o.file.path) === o.session && o.session.originRoot === p.root,
    sameDoc: o.cm.state.doc === o.doc, sameSaved: o.session.document === o.saved, text: o.editor.getValue(), sessionText: o.session.text, dirty: o.session.dirty,
    bom: o.session.document.hasBom, undo: m.undoDepth(o.cm.state), redo: m.redoDepth(o.cm.state), selection: JSON.stringify(o.cm.state.selection.toJSON()),
    current: app.workspace.activeLeaf === o.leaf, metadataVisible: o.view.metadataEditor.contentEl.checkVisibility() };
}

function presentationReady() {
  const root = globalThis.__editorPresentation.owners.mixed.view.sourceEl;
  return Boolean(root.querySelector(".cm-live-heading-1 .cm-live-strong") && root.querySelector(".cm-live-heading-1 .cm-live-emphasis")
    && root.querySelector(".cm-live-heading-1 .cm-live-inline-code") && root.querySelector(".cm-live-heading-1 .cm-live-link")
    && root.querySelector(".cm-live-heading-1 .cm-live-strike") && root.querySelectorAll(".cm-live-task").length === 2);
}

function presentationStyles() {
  const root = globalThis.__editorPresentation.owners.mixed.view.sourceEl, heading = root.querySelector(".cm-live-heading-1"), h = getComputedStyle(heading);
  const strong = getComputedStyle(heading.querySelector(".cm-live-strong")), emphasis = getComputedStyle(heading.querySelector(".cm-live-emphasis")), code = getComputedStyle(heading.querySelector(".cm-live-inline-code"));
  const probe = document.createElement("span"); probe.style.color = "var(--interactive-accent)"; document.body.append(probe); const accent = getComputedStyle(probe).color; probe.remove();
  const tasks = [...root.querySelectorAll(".cm-live-task")].map(input => ({ checked: input.checked, disabled: input.disabled, accent: getComputedStyle(input).accentColor,
    extraBullets: input.closest(".cm-line").querySelectorAll(".cm-live-bullet").length, text: input.closest(".cm-line").textContent.trim() }));
  const bodyStrong = [...root.querySelectorAll(".cm-live-strong")].find(node => !node.closest(".cm-live-heading")), bodyEmphasis = [...root.querySelectorAll(".cm-live-emphasis")].find(node => !node.closest(".cm-live-heading"));
  const bodyCode = getComputedStyle([...root.querySelectorAll(".cm-live-inline-code")].find(node => !node.closest(".cm-live-heading")));
  const genericUnderlines = [heading, ...heading.querySelectorAll("*")].filter(node => !node.closest(".cm-live-link,.cm-live-strike") && getComputedStyle(node).textDecorationLine.includes("underline")).map(node => node.textContent);
  return { headingWeight: h.fontWeight, strongWeight: strong.fontWeight, headingStyle: h.fontStyle, emphasisStyle: emphasis.fontStyle,
    headingFont: h.fontFamily, codeFont: code.fontFamily, codeBackground: code.backgroundColor, codePadding: code.padding, genericUnderlines,
    underline: getComputedStyle(heading.querySelector(".cm-live-link")).textDecorationLine, strike: getComputedStyle(heading.querySelector(".cm-live-strike")).textDecorationLine,
    bodyStrongWeight: getComputedStyle(bodyStrong).fontWeight, bodyNormalWeight: getComputedStyle(bodyStrong.closest(".cm-line")).fontWeight, bodyEmphasisStyle: getComputedStyle(bodyEmphasis).fontStyle, bodyCodeFont: bodyCode.fontFamily, bodyCodeBackground: bodyCode.backgroundColor, bodyCodePadding: bodyCode.padding, accent, tasks,
    ordinaryBullets: [...root.querySelectorAll(".cm-line")].filter(line => line.textContent.includes("Ordinary presentation bullet")).map(line => line.querySelectorAll(".cm-live-bullet").length) };
}

function scrollPresentation(needle) {
  const o = globalThis.__editorPresentation.owners.mixed, from = o.editor.getValue().indexOf(needle);
  if (from < 0) throw Error("Missing presentation scroll target");
  const position = o.editor.offsetToPos(from); o.editor.scrollIntoView({ from: position, to: position }, true);
  return true;
}

function rememberPresentationTask() {
  const o = globalThis.__editorPresentation.owners.mixed, m = app.plugins.modules["@codemirror/commands"];
  o.task = { selection: JSON.stringify(o.cm.state.selection.toJSON()), doc: o.cm.state.doc, saved: o.session.document, undo: m.undoDepth(o.cm.state), redo: m.redoDepth(o.cm.state) };
  return { undo: o.task.undo, redo: o.task.redo };
}

function presentationTaskProof(text, undoDelta, redo) {
  const p = globalThis.__editorPresentation, o = p.owners.mixed, m = app.plugins.modules["@codemirror/commands"];
  return o.editor.getValue() === text && o.session.text === text && o.session.document === o.task.saved
    && JSON.stringify(o.cm.state.selection.toJSON()) === o.task.selection && m.undoDepth(o.cm.state) === o.task.undo + undoDelta && m.redoDepth(o.cm.state) === redo;
}

async function beginPresentationQuotedTask(marker) {
  const p = globalThis.__editorPresentation, o = p?.owners.mixed;
  if (!o || o.quotedTask) throw Error("Quoted-task targeting needs its original presentation owner and a fresh journal");
  const m = app.plugins.modules["@codemirror/commands"], document = o.view.sourceEl.ownerDocument, win = document.defaultView, events = new AbortController(), ids = new WeakMap();
  let nextId = 0;
  const task = o.quotedTask = { marker, input: null, callout: null, events: [], points: [], released: false, doc: o.cm.state.doc, saved: o.session.document,
    text: o.editor.getValue(), docText: o.cm.state.doc.toString(), selection: JSON.stringify(o.cm.state.selection.toJSON()), dirty: o.session.dirty,
    undo: m.undoDepth(o.cm.state), redo: m.redoDepth(o.cm.state), history: JSON.stringify(o.leaf.history), historyIndex: o.leaf.historyIndex };
  task.release = () => { task.released = true; events.abort(); };
  task.describe = node => {
    if (!(node instanceof Element)) return { tag: node === document ? "#document" : node === win ? "#window" : node?.nodeName ?? null };
    if (!ids.has(node)) ids.set(node, ++nextId);
    return { id: ids.get(node), tag: node.tagName, class: node.getAttribute("class"), sourceLine: node.getAttribute("data-source-line"), marker: node.getAttribute("data-live-quote-task"), callout: node.getAttribute("data-callout") };
  };
  task.state = () => {
    const callout = o.view.sourceEl.querySelector('.cm-live-callout .callout[data-callout="tip"]'), inputs = [...o.view.sourceEl.querySelectorAll(`.cm-live-callout input[data-live-quote-task="${marker}"]`)];
    const input = task.input, text = o.editor.getValue(), sessionText = o.session.text, docText = o.cm.state.doc.toString(), selection = JSON.stringify(o.cm.state.selection.toJSON());
    const undo = m.undoDepth(o.cm.state), redo = m.redoDepth(o.cm.state), history = JSON.stringify(o.leaf.history);
    return { owners: { samePresentation: globalThis.__editorPresentation === p, sameRoot: app.vault.rootPath === p.root, sameLeaf: app.workspace.getLeafById(o.leaf.id) === o.leaf, sameView: o.leaf.view === o.view && o.view.isLoaded,
      sameFile: o.view.file === o.file && app.vault.getFileByPath(o.file.path) === o.file, sameEditor: o.view.editor === o.editor, sameCM: o.editor.cm === o.cm,
      sameSession: o.view.session === o.session && app.workspace.sessions.get(o.file.path) === o.session && o.session.originRoot === p.root,
      current: app.workspace.activeLeaf === o.leaf, livePreview: o.view.getEditingMode() === "live-preview",
      idle: !app.vault.readOnly && !app.changingVault && !app.workspace.isChangingFiles && !app.workspace.isChangingLayout && !app.core.busy && !o.session.isSaving && !o.session.isReloading },
      unchanged: { sameDoc: o.cm.state.doc === task.doc, sameSaved: o.session.document === task.saved, exactSource: text === task.text && sessionText === task.text && docText === task.docText,
        sameSelection: selection === task.selection, sameDirty: o.session.dirty === task.dirty, sameUndo: undo === task.undo, sameRedo: redo === task.redo,
        sameHistory: history === task.history && o.leaf.historyIndex === task.historyIndex },
      text, sessionText, docText, selection, dirty: o.session.dirty, bom: o.session.document.hasBom, undo, redo, history, historyIndex: o.leaf.historyIndex,
      callout: { same: callout === task.callout, connected: Boolean(task.callout?.isConnected), open: task.callout?.matches(":not(.is-collapsed)") },
      input: { node: task.describe(input), count: inputs.length, same: inputs.length === 1 && inputs[0] === input, connected: Boolean(input?.isConnected),
        contained: Boolean(input && task.callout?.contains(input) && o.view.sourceEl.contains(input)), native: input instanceof HTMLInputElement, type: input?.type, marker: input?.dataset.liveQuoteTask,
        checked: input?.checked, disabled: input?.disabled, label: input?.getAttribute("aria-label") }, activeElement: task.describe(document.activeElement), editorFocused: o.cm.hasFocus };
  };
  task.assertReady = (retained = true) => {
    const state = task.state();
    if (task.released || !Object.values(state.owners).every(Boolean) || !Object.values(state.unchanged).every(Boolean)
      || task.text !== p.fixture.mixed || !o.task || o.task.doc !== task.doc || o.task.saved !== task.saved || o.task.selection !== task.selection || o.task.undo !== task.undo || o.task.redo !== task.redo) throw Error("The quoted-task source/session/document/caret/history owner changed before trusted input");
    if (retained && (!state.callout.same || !state.callout.connected || !state.callout.open || !state.input.same || !state.input.connected || !state.input.contained
      || !state.input.native || state.input.type !== "checkbox" || state.input.marker !== String(marker) || state.input.checked || state.input.disabled)) throw Error("The original enabled source-mapped quoted-task input changed before trusted input");
    return state;
  };
  task.measure = async retained => {
    task.assertReady(retained);
    await new Promise((resolve, reject) => {
      const timeout = win.setTimeout(() => reject(Error("Quoted-task CodeMirror measurement did not complete")), 5000);
      o.cm.requestMeasure({ read: () => null, write: () => win.requestAnimationFrame(() => { win.clearTimeout(timeout); resolve(); }) });
    });
    task.assertReady(retained);
  };
  task.assertReady(false);
  if (!Number.isInteger(marker) || !task.docText.startsWith("[ ] Quoted presentation task\n>\n", marker)) throw Error("Quoted-task targeting requires the exact unchecked source marker");
  const candidate = o.view.sourceEl.querySelector(`.cm-live-callout input[data-live-quote-task="${marker}"]`);
  if (!(candidate instanceof HTMLInputElement)) throw Error("The mapped quoted-task input is missing before settling");
  candidate.scrollIntoView({ block: "nearest", inline: "nearest" });
  // The caret/source handoff can still have a pending CM block measurement.
  // Retain the actual mapped input only after two complete measure/frame cycles.
  await task.measure(false); await task.measure(false);
  task.callout = o.view.sourceEl.querySelector('.cm-live-callout .callout[data-callout="tip"]');
  task.input = o.view.sourceEl.querySelector(`.cm-live-callout input[data-live-quote-task="${marker}"]`);
  task.before = task.assertReady();
  for (const type of ["pointerdown", "mousedown", "mouseup", "click"]) document.addEventListener(type, event => {
    const path = event.composedPath(), entry = { type: event.type, trusted: event.isTrusted, button: event.button, x: event.clientX, y: event.clientY,
      sameInput: path.includes(task.input), sameCallout: path.includes(task.callout), target: task.describe(event.target), path: path.map(task.describe), before: task.state() };
    task.events.push(entry);
    queueMicrotask(() => { if (!task.released) entry.afterCaptureMicrotask = task.state(); });
  }, { capture: true, signal: events.signal });
  return task.before;
}

async function presentationQuotedTaskPoint() {
  const o = globalThis.__editorPresentation.owners.mixed, task = o.quotedTask, document = task.input.ownerDocument, win = document.defaultView;
  let previous = null;
  const deadline = performance.now() + 10000;
  while (performance.now() < deadline) {
    await task.measure(true);
    const bounds = task.input.getBoundingClientRect(), x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2, hit = document.elementFromPoint(x, y), scroll = [];
    for (let parent = task.input.parentElement; parent; parent = parent.parentElement) scroll.push([parent.scrollLeft, parent.scrollTop]);
    const geometry = JSON.stringify([bounds.left, bounds.top, bounds.width, bounds.height, win.scrollX, win.scrollY, scroll]);
    const reachable = bounds.width > 0 && bounds.height > 0 && task.input.checkVisibility() && (hit === task.input || task.input.contains(hit));
    const point = { x, y, bounds: { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }, windowScroll: [win.scrollX, win.scrollY], ancestorScroll: scroll,
      hit: task.describe(hit), reachable, stableFrames: geometry === previous ? 2 : 1 };
    task.points.push(point);
    if (reachable && geometry === previous) { task.assertReady(); return point; }
    previous = reachable ? geometry : null;
  }
  throw Error("The original mapped quoted-task input did not reach stable pointer geometry");
}

function presentationQuotedTaskProof() {
  const task = globalThis.__editorPresentation?.owners.mixed?.quotedTask;
  return task ? { marker: task.marker, before: task.before, points: task.points.slice(), events: task.events.slice(), state: task.state(), observerReleased: task.released } : null;
}

function releasePresentationQuotedTask() {
  const task = globalThis.__editorPresentation?.owners.mixed?.quotedTask;
  task?.release(); return !task || task.released;
}

function presentationCalloutReady() {
  const root = globalThis.__editorPresentation.owners.mixed.view.sourceEl, callout = root.querySelector('.cm-live-callout .callout[data-callout="tip"]');
  return Boolean(callout && callout.querySelector(".callout-title-inner") && callout.querySelector('.callout[data-callout="warning"]') && callout.querySelector('input[data-live-quote-task]:not(:disabled)'));
}

function presentationCalloutState() {
  const root = globalThis.__editorPresentation.owners.mixed.view.sourceEl, callout = root.querySelector('.cm-live-callout .callout[data-callout="tip"]');
  const input = callout.querySelector("input[data-live-quote-task]"), title = callout.querySelector(":scope > .callout-title"), content = callout.querySelector(":scope > .callout-content"), widget = callout.closest(".cm-live-callout");
  const canonicalIcon = (svg, name) => Boolean(svg && (svg.classList.contains("lucide-" + name) || svg.querySelector("use")?.getAttribute("href") === "lucide-icons.svg#" + name));
  return { title: title.querySelector(".callout-title-inner").textContent, icon: Boolean(title.querySelector(".callout-icon svg")), iconHref: title.querySelector(".callout-icon use")?.getAttribute("href"), open: callout.matches(":not(.is-collapsed)"),
    canonicalIcon: canonicalIcon(title.querySelector(".callout-icon svg"), "flame"),
    body: content.textContent, strong: content.querySelector("strong")?.textContent, emphasis: content.querySelector("em")?.textContent, link: content.querySelector("a")?.textContent,
    nested: Boolean(content.querySelector('.callout[data-callout="warning"]')), nestedIconHref: content.querySelector('.callout[data-callout="warning"] > .callout-title .callout-icon use')?.getAttribute("href"),
    nestedCanonicalIcon: canonicalIcon(content.querySelector('.callout[data-callout="warning"] > .callout-title .callout-icon svg'), "triangle-alert"),
    nestedFoldMarkers: content.querySelectorAll('.callout[data-callout="warning"] > .callout-title .callout-fold').length, edit: Boolean(widget.querySelector(":scope > .cm-live-edit")),
    task: { checked: input.checked, disabled: input.disabled, marker: Number(input.dataset.liveQuoteTask), label: input.getAttribute("aria-label"), native: input.type === "checkbox", labelText: input.closest("li").querySelector(".reading-task-label")?.textContent } };
}

function beginPresentationFold(open) {
  const o = globalThis.__editorPresentation.owners.mixed, m = app.plugins.modules["@codemirror/commands"];
  const callout = o.view.sourceEl.querySelector('.cm-live-callout .callout[data-callout="tip"]'), summary = callout?.querySelector(":scope > div.callout-title");
  if (!callout || !summary) throw Error("The owned callout summary is missing");
  if (!o.fold) {
    const events = new AbortController(), fold = o.fold = { callout, summary, chevron: summary.querySelector(":scope > .callout-fold"), events: [], nativeEvents: [], release: () => events.abort(), doc: o.cm.state.doc, saved: o.session.document,
      text: o.editor.getValue(), selection: JSON.stringify(o.cm.state.selection.toJSON()), dirty: o.session.dirty, undo: m.undoDepth(o.cm.state), redo: m.redoDepth(o.cm.state) };
    for (const type of ["pointerdown", "mousedown", "mouseup", "click"]) summary.ownerDocument.addEventListener(type, event => {
      fold.events.push({ type: event.type, trusted: event.isTrusted, sameSummary: event.composedPath().includes(summary), button: event.button,
        sameSelection: JSON.stringify(o.cm.state.selection.toJSON()) === fold.selection, sameWidget: summary.isConnected && o.view.sourceEl.querySelector('.cm-live-callout .callout[data-callout="tip"]') === callout,
        nativeSelection: (() => { const selected = summary.ownerDocument.getSelection(); return selected ? { anchor: selected.anchorNode?.nodeName, anchorOffset: selected.anchorOffset, focus: selected.focusNode?.nodeName, focusOffset: selected.focusOffset } : null; })(),
        target: event.target instanceof Element ? { tag: event.target.tagName, class: event.target.getAttribute("class") } : null, x: event.clientX, y: event.clientY });
      fold.nativeEvents.push(event);
    }, { capture: true, signal: events.signal });
  }
  const fold = o.fold;
  if (fold.callout !== callout || fold.summary !== summary || callout.matches(":not(.is-collapsed)") !== !open) throw Error("Folding must retain the original callout and summary in its prior state");
  fold.events.length = 0; fold.nativeEvents.length = 0; fold.open = open;
  summary.scrollIntoView({ block: "nearest", inline: "nearest" });
  return true;
}

async function presentationFoldPoint() {
  const o = globalThis.__editorPresentation.owners.mixed, fold = o.fold, document = fold.summary.ownerDocument, win = document.defaultView;
  let previous = null;
  const deadline = performance.now() + 10000;
  while (performance.now() < deadline) {
    // A callout body transition changes CM's block height. Flush its public measurement
    // cycle, then compare rendered geometry across frames before using a point.
    await new Promise(resolve => o.cm.requestMeasure({ read: () => null, write: () => win.requestAnimationFrame(resolve) }));
    if (!fold.summary.isConnected || o.view.sourceEl.querySelector('.cm-live-callout .callout[data-callout="tip"]') !== fold.callout
      || fold.callout.querySelector(":scope > div.callout-title") !== fold.summary) throw Error("The original callout summary changed during fold targeting");
    const bounds = fold.summary.getBoundingClientRect(), x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2, hit = document.elementFromPoint(x, y);
    const scroll = [];
    for (let parent = fold.summary.parentElement; parent; parent = parent.parentElement) scroll.push([parent.scrollLeft, parent.scrollTop]);
    const geometry = JSON.stringify([bounds.left, bounds.top, bounds.width, bounds.height, win.scrollX, win.scrollY, scroll]);
    const reachable = bounds.width > 0 && bounds.height > 0 && fold.summary.checkVisibility() && (hit === fold.summary || fold.summary.contains(hit));
    if (reachable && geometry === previous) return { x, y, bounds: { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }, stableFrames: 2 };
    previous = reachable ? geometry : null;
  }
  throw Error("The owned callout summary did not reach stable pointer geometry");
}

function presentationFoldProof() {
  const o = globalThis.__editorPresentation.owners.mixed, fold = o.fold, m = app.plugins.modules["@codemirror/commands"];
  const chevron = fold.summary.querySelector(":scope > .callout-fold"), graphic = chevron?.querySelector("svg"), style = graphic && getComputedStyle(graphic);
  return { open: fold.callout.matches(":not(.is-collapsed)"), sameCallout: o.view.sourceEl.querySelector('.cm-live-callout .callout[data-callout="tip"]') === fold.callout,
    sameSummary: fold.callout.querySelector(":scope > div.callout-title") === fold.summary && fold.summary.isConnected, sameDoc: o.cm.state.doc === fold.doc,
    chevron: { same: chevron === fold.chevron && Boolean(chevron?.isConnected), count: fold.summary.querySelectorAll(":scope > .callout-fold").length, hiddenFromAT: chevron?.getAttribute("aria-hidden"),
      href: chevron?.querySelector("use")?.getAttribute("href"), svgClass: graphic?.getAttribute("class"), canonicalIcon: Boolean(graphic && (graphic.classList.contains("lucide-chevron-down") || graphic.querySelector("use")?.getAttribute("href") === "lucide-icons.svg#chevron-down")),
      visible: Boolean(chevron?.checkVisibility() && chevron.getBoundingClientRect().width > 0 && chevron.getBoundingClientRect().height > 0), transform: style?.transform },
    sameSaved: o.session.document === fold.saved, exactSource: o.editor.getValue() === fold.text && o.session.text === fold.text,
    sameSelection: JSON.stringify(o.cm.state.selection.toJSON()) === fold.selection, sameDirty: o.session.dirty === fold.dirty,
    sameUndo: m.undoDepth(o.cm.state) === fold.undo, sameRedo: m.redoDepth(o.cm.state) === fold.redo, events: fold.events.map((record,index)=>({...record,preventedAfterDispatch:fold.nativeEvents[index].defaultPrevented})) };
}

function presentationEditPoint() {
  const root = globalThis.__editorPresentation.owners.mixed.view.sourceEl, button = root.querySelector(".cm-live-callout > .cm-live-edit");
  button.scrollIntoView({ block: "center", inline: "nearest" });
  const bounds = button.getBoundingClientRect(), x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2, hit = button.ownerDocument.elementFromPoint(x, y);
  if (!(bounds.width > 0 && bounds.height > 0 && (hit === button || button.contains(hit)))) throw Error("Owned callout Edit must be pointer reachable");
  return { x, y };
}

function presentationRawCalloutReady() {
  const o = globalThis.__editorPresentation.owners.mixed;
  return !o.view.sourceEl.querySelector('.cm-live-callout .callout[data-callout="tip"]') && o.cm.state.doc.sliceString(o.cm.state.selection.main.from).startsWith("> [!tip]+");
}

function presentationModalReady() {
  const input = app.workspace.activeLeaf.view.metadataEditor?.contentEl.querySelector('[data-property-name-draft-input]');
  return Boolean(input?.isConnected && input.checkVisibility() && !document.querySelector('[data-core-dialog="properties"]'));
}

function presentationModalFocus() {
  const input = app.workspace.activeLeaf.view.metadataEditor?.contentEl.querySelector('[data-property-name-draft-input]');
  return { inline: Boolean(input?.isConnected), nameFocused: document.activeElement === input };
}

function recordPresentationPropertiesPane() {
  const p = globalThis.__editorPresentation, leaf = app.workspace.activeLeaf, view = leaf.view;
  if (view.getViewType() !== "file-properties" || p.baseline.some(entry => entry.leaf === leaf) || view.file !== p.owners.empty.file) throw Error("Dedicated Properties must be a new pane for the owned empty note");
  p.owned.push(leaf); p.propertiesLeaf = leaf; view.containerEl.dataset.editorPresentationRole = "properties";
  return { id: leaf.id, file: view.file.path, visible: view.metadataEditor.contentEl.checkVisibility(), addVisible: view.metadataEditor.addPropertyButtonEl.checkVisibility(), addDisabled: view.metadataEditor.addPropertyButtonEl.disabled,
    rows: view.metadataEditor.rendered.length, headerAdd: [...view.actionsEl.querySelectorAll("button")].some(button => button.getAttribute("aria-label") === "Add property") };
}

function presentationPropertiesClosed() { const p = globalThis.__editorPresentation; return !p.propertiesLeaf || !app.workspace.getLeafById(p.propertiesLeaf.id); }
function presentationEmptyCurrent() { const p = globalThis.__editorPresentation; return app.workspace.activeLeaf === p.owners.empty.leaf; }
function presentationCreatedReady(text) { const o = globalThis.__editorPresentation.owners.empty; return o.editor.getValue() === text && o.session.text === text && !o.session.dirty && !o.session.isSaving && o.view.metadataEditor.contentEl.checkVisibility() && o.view.metadataEditor.rendered.some(row => row.entry.key === "presentation" && row.entry.value === "Ready") && !document.querySelector('[data-core-dialog="properties"]'); }
function presentationPickerOpen() { return Boolean(document.querySelector("#desktop-picker")?.open); }
function presentationModalClosed() { return !document.querySelector('[data-core-dialog="properties"]') && !app.workspace.activeLeaf.view.metadataEditor?.contentEl.querySelector('[data-property-name-draft]'); }
function presentationPickerResult(id) { return Boolean(document.querySelector(`#desktop-picker[open] [data-command-id="${id}"]:not(:disabled)`)); }
function presentationPropertiesCurrent() { return app.workspace.activeLeaf.view.getViewType() === "file-properties"; }
function presentationEditVisible() { const button = globalThis.__editorPresentation.owners.mixed.view.sourceEl.querySelector(".cm-live-callout > .cm-live-edit"); return Boolean(button && getComputedStyle(button).opacity === "1"); }
function presentationFoldOpen(open) {
  const callout = globalThis.__editorPresentation.owners.mixed.view.sourceEl.querySelector('.cm-live-callout .callout[data-callout="tip"]'), chevron = callout?.querySelector(":scope > .callout-title > .callout-fold");
  const graphic = chevron?.querySelector("svg");
  if (callout?.matches(":not(.is-collapsed)") !== open || !graphic) return false;
  const transform = getComputedStyle(graphic).transform, matrix = new DOMMatrix(transform === "none" ? undefined : transform), expected = open ? [1, 0, 0, 1] : [0, -1, 1, 0];
  return [matrix.a, matrix.b, matrix.c, matrix.d].every((value, index) => Math.abs(value - expected[index]) < 0.001);
}

async function closePresentation() {
  const p = globalThis.__editorPresentation; if (!p) return null;
  p.owners.mixed?.quotedTask?.release();
  if (app.vault.rootPath !== p.root) throw Error("Presentation cleanup refuses another vault");
  p.owners.mixed?.fold?.release();
  for (const leaf of [...p.owned].reverse()) if (app.workspace.getLeafById(leaf.id) === leaf) {
    const path = leaf.view.file?.path ?? leaf.view.getState().file;
    if (path && !path.startsWith(p.fixture.folder + "/")) throw Error("Presentation cleanup refuses a pane whose file changed");
    await app.workspace.closeLeaf(leaf);
  }
  app.workspace.lastFile = p.lastFile; app.workspace.recentFiles.load(p.recent); p.restoreTree();
  if (p.baseline.some(entry => app.workspace.getLeafById(entry.leaf.id) !== entry.leaf || entry.leaf.view !== entry.view)) throw Error("Presentation cleanup lost an unrelated live pane");
  await app.workspace.flushLayout(); return true;
}

async function finishPresentation() {
  const p = globalThis.__editorPresentation; if (!p) return null;
  await app.configuration.read("app"); app.markdownAutosave.configure(); await app.vault.refresh(); await app.metadataCache.refresh();
  const w = app.workspace, m = app.plugins.modules["@codemirror/commands"];
  const checks = { root: app.vault.rootPath === p.root, layout: JSON.stringify(w.getLayout()) === p.layout, recent: JSON.stringify(w.recentFiles.serialize()) === JSON.stringify(p.recent),
    autosave: app.markdownAutosave.enabled === p.autosave, fixtureSessionsRemoved: ![...w.sessions.keys()].some(path => path.startsWith(p.fixture.folder + "/")),
    unrelatedOwners: p.baseline.every(o => w.getLeafById(o.leaf.id) === o.leaf && o.leaf.view === o.view && o.view.editor === o.editor && o.view.file === o.file
      && (!o.cm || o.editor.cm === o.cm && o.cm.state.doc === o.doc && o.editor.getValue() === o.text && JSON.stringify(o.cm.state.selection.toJSON()) === o.selection && m.undoDepth(o.cm.state) === o.undo && m.redoDepth(o.cm.state) === o.redo)
      && (!o.session || o.view.session === o.session && o.session.document === o.saved && o.session.text === o.sessionText && o.session.dirty === o.dirty)
      && JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex) };
  delete globalThis.__editorPresentation; return checks;
}

function presentationExpressions(fixture) {
  const ordinaryChecked = fixture.mixed.replace("- [ ] Presentation task", "- [x] Presentation task"), quotedChecked = fixture.mixed.replace("> - [ ] Quoted presentation task", "> - [x] Quoted presentation task");
  return { begin: invoke(beginPresentation, fixture), prepare: invoke(preparePresentation), openMixed: invoke(openPresentation, fixture.mixedPath, "mixed"), openEmpty: invoke(openPresentation, fixture.emptyPath, "empty"),
    mixedOwner: invoke(presentationOwner, "mixed"), emptyOwner: invoke(presentationOwner, "empty"), stylesReady: invoke(presentationReady), styles: invoke(presentationStyles),
    scrollHeading: invoke(scrollPresentation, "# Plain heading"), scrollCallout: invoke(scrollPresentation, "> [!tip]+"), rememberTask: invoke(rememberPresentationTask),
    ordinaryChecked: invoke(presentationTaskProof, ordinaryChecked, 1, 0), quotedChecked: invoke(presentationTaskProof, quotedChecked, 1, 0), taskUndo: invoke(presentationTaskProof, fixture.mixed, 0, 1),
    quotedTaskPoint: invoke(presentationQuotedTaskPoint), quotedTaskProof: invoke(presentationQuotedTaskProof), releaseQuotedTask: invoke(releasePresentationQuotedTask),
    calloutReady: invoke(presentationCalloutReady), callout: invoke(presentationCalloutState), foldPoint: invoke(presentationFoldPoint), foldProof: invoke(presentationFoldProof), editPoint: invoke(presentationEditPoint), rawCallout: invoke(presentationRawCalloutReady), editVisible: invoke(presentationEditVisible),
    foldClosed: invoke(presentationFoldOpen, false), foldOpen: invoke(presentationFoldOpen, true), modalReady: invoke(presentationModalReady), modalFocus: invoke(presentationModalFocus), modalClosed: invoke(presentationModalClosed),
    pickerOpen: invoke(presentationPickerOpen), addResult: invoke(presentationPickerResult, "properties:add-property"), propertiesResult: invoke(presentationPickerResult, "properties:open-local-tab"),
    propertiesCurrent: invoke(presentationPropertiesCurrent), propertiesPane: invoke(recordPresentationPropertiesPane), propertiesClosed: invoke(presentationPropertiesClosed), emptyCurrent: invoke(presentationEmptyCurrent),
    createdReady: invoke(presentationCreatedReady, fixture.created), close: invoke(closePresentation), finish: invoke(finishPresentation) };
}

/** Parent owns both real hosts, builds, process cleanup and collection acceptance. */
export async function checkEditorPresentation(tools) {
  const { directory, evaluate, command, click, press, wait, report } = tools;
  const folder = "Editor presentation " + randomUUID().slice(0, 8), mixedPath = folder + "/Mixed.md", emptyPath = folder + "/Empty.md", targetPath = folder + "/Target.md", syntaxPath = folder + "/Syntax.md";
  const mixed = ["# Plain heading **Heading strong** *Heading emphasis* ~~Heading removed~~ [Heading link](Target.md) `Heading code`", "", "Body **strong** and *emphasis* with `Body code` remain formatted.", "", "- [ ] Presentation task", "- [x] Completed presentation task", "- Ordinary presentation bullet", "", "> [!tip]+ Presentation callout", "> Rich **callout strong** and *callout emphasis* with [callout target](Target.md).", ">", "> - [ ] Quoted presentation task", ">", "> > [!warning] Nested presentation callout", "> > Nested body remains exact.", "", "End of presentation fixture.", ""].join("\r\n");
  const empty = "# Empty presentation note\r\n\r\nUntouched body λ 😀.\r\n", target = "# Presentation destination\r\n\r\nUntouched target.\r\n", created = "---\r\npresentation: Ready\r\n---\r\n" + empty;
  const fixture = { folder, mixedPath, emptyPath, targetPath, mixed, empty, created }, expressions = presentationExpressions(fixture), configPath = join(directory, ".obsidian", "app.json");
  const originalConfig = await readFile(configPath).catch(error => { if (error.code === "ENOENT") return null; throw error; });
  const ownedDirectory = resolve(directory, folder); assert.equal(dirname(ownedDirectory), resolve(directory), "Only one unique owned fixture folder is created/removed");
  const evidence = join(fileURLToPath(new URL("../", import.meta.url)), ".runtime", "evidence");
  let begun = false, folderCreated = false, configWritten = false, stage = "initial owner snapshot", failure, receipt;
  const captures = [], folds = [], pass = message => { report.checks.push(message); console.log("PASS " + message); };
  const assertOwner = (value, text, { saved = true, doc = false } = {}) => {
    for (const key of ["sameRoot", "sameLeaf", "sameView", "sameFile", "sameEditor", "sameCM", "sameSession"]) assert.equal(value[key], true, key);
    if (saved) assert.equal(value.sameSaved, true, "same saved document owner"); if (doc) assert.equal(value.sameDoc, true, "passive presentation retains the exact CM document");
    assert.equal(value.text, text); assert.equal(value.sessionText, text); assert.equal(value.bom, true);
  };
  const physical = async (path, text) => assert.deepEqual(await readFile(join(directory, path)), bytes(text), "Exact BOM/CRLF bytes: " + path);
  const capture = async name => { await mkdir(evidence, { recursive: true }); const path = join(evidence, `editor-chrome-presentation-${name}-${receipt.host}.png`), result = await command("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); const data = Buffer.from(result.data, "base64"); await writeFile(path, data); captures.push({ state: name, path, sha256: createHash("sha256").update(data).digest("hex") }); };
  const palette = async (id, title, ready) => {
    await press("p", "KeyP", 80, 2); await wait(expressions.pickerOpen, "actual Ctrl+P presentation command palette"); await command("Input.insertText", { text: title });
    await wait(ready, "the requested actual presentation command result"); await click(`#desktop-picker [data-command-id="${id}"]`);
  };
  const fill = async (selector, text) => { await click(selector); await press("a", "KeyA", 65, 2); await command("Input.insertText", { text }); };
  const foldClick = async open => {
    let point;
    try {
      await command("Page.bringToFront"); await evaluate(invoke(beginPresentationFold, open));
      point = await evaluate(expressions.foldPoint); await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
      point = await evaluate(expressions.foldPoint);
      try { await command("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 }); }
      finally { await command("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 }); }
      await wait(open ? expressions.foldOpen : expressions.foldClosed, open ? "trusted callout expansion" : "trusted in-place callout collapse");
      const proof = await evaluate(expressions.foldProof); folds.push({ expectedOpen: open, point, ...proof }); assert.equal(proof.open, open);
      for (const key of ["sameCallout", "sameSummary", "sameDoc", "sameSaved", "exactSource", "sameSelection", "sameDirty", "sameUndo", "sameRedo"]) assert.equal(proof[key], true, "View-only callout fold: " + key);
      assert.deepEqual(proof.events.map(event => event.type), ["pointerdown", "mousedown", "mouseup", "click"]);
      assert.ok(proof.events.every(event => event.sameSelection && event.sameWidget), "Every pointer phase preserves the original callout widget and editor selection");
      assert.equal(proof.events.find(event => event.type === "mousedown").preventedAfterDispatch, true, "The original Live Preview title claims native selection before the deferred fold");
      assert.ok(proof.events.every(event => event.trusted && event.sameSummary && event.button === 0), "Every trusted fold event reaches the original owned summary");
      assert.deepEqual({ same: proof.chevron.same, count: proof.chevron.count, hiddenFromAT: proof.chevron.hiddenFromAT, canonicalIcon: proof.chevron.canonicalIcon, visible: proof.chevron.visible },
        { same: true, count: 1, hiddenFromAT: "true", canonicalIcon: true, visible: true }, "The same canonical decorative fold chevron remains visible on the native summary");
      assertOwner(await evaluate(expressions.mixedOwner), mixed); await physical(mixedPath, mixed);
    } catch (error) { report.editorPresentationFoldFailure = { expectedOpen: open, point, proof: await evaluate(expressions.foldProof).catch(issue => ({ unavailable: String(issue) })) }; throw error; }
  };
  const quotedTaskClick = async marker => {
    const points = [];
    try {
      await command("Page.bringToFront"); await evaluate(invoke(beginPresentationQuotedTask, marker));
      let point = await evaluate(expressions.quotedTaskPoint); points.push({ phase: "before hover", ...point });
      await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
      point = await evaluate(expressions.quotedTaskPoint); points.push({ phase: "after hover", ...point });
      try { await command("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 }); }
      finally { await command("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 }); }
      await wait(expressions.quotedChecked, "trusted mapped quoted-task click changes exactly its absolute marker in one Undo step");
      const proof = await evaluate(expressions.quotedTaskProof);
      assert.deepEqual(proof.events.map(event => event.type), ["pointerdown", "mousedown", "mouseup", "click"]);
      assert.ok(proof.events.every(event => event.trusted && event.sameInput && event.sameCallout && event.button === 0), "Every trusted quoted-task event reaches the original source-mapped input");
      assert.ok(proof.events.every(event => Object.values(event.before.owners).every(Boolean) && Object.values(event.before.unchanged).every(Boolean)), "Quoted-task pointer events retain the exact source/session/document/caret/history owner until the native click");
      report.editorPresentationQuotedTask = { ...proof, dispatchPoints: points };
    } catch (error) {
      const [proof, owner, physical] = await Promise.all([
        evaluate(expressions.quotedTaskProof).catch(issue => ({ unavailable: String(issue) })), evaluate(expressions.mixedOwner).catch(issue => ({ unavailable: String(issue) })),
        readFile(join(directory, mixedPath)).then(data => ({ bytes: data.length, sha256: createHash("sha256").update(data).digest("hex"), exactOriginalBytes: data.equals(bytes(mixed)) })).catch(issue => ({ unavailable: String(issue) })) ]);
      report.editorPresentationQuotedTaskFailure = { message: String(error?.stack ?? error), points, proof, owner, physical };
      throw error;
    } finally {
      report.editorPresentationQuotedTaskObserverReleased = await evaluate(expressions.releaseQuotedTask);
      assert.equal(report.editorPresentationQuotedTaskObserverReleased, true, "The quoted-task pointer journal is aborted before later input or restoration");
    }
  };
  try {
    receipt = await evaluate(expressions.begin); begun = true;
    await mkdir(ownedDirectory); folderCreated = true;
    for (const [path, text] of [[mixedPath, mixed], [emptyPath, empty], [targetPath, target], [syntaxPath, EDITOR_SYNTAX_SOURCE]]) await writeFile(join(directory, path), bytes(text), { flag: "wx" });
    const config = originalConfig ? JSON.parse(originalConfig.toString("utf8").replace(/^\ufeff/, "")) : {};
    await writeFile(configPath, bytes(JSON.stringify({ ...config, markdownAutosave: false, livePreview: true }, null, 2)));
    configWritten = true;
    assert.equal(await evaluate(expressions.prepare), true, "fixture autosave is disabled through the supported configuration path");
    stage = "mixed heading and task presentation";
    assert.equal((await evaluate(expressions.openMixed)).text, mixed); await press("End", "End", 35, 2); await evaluate(expressions.scrollHeading); await wait(expressions.stylesReady, "passive mixed-format Live Preview heading and tasks");
    const styles = await evaluate(expressions.styles); assert.deepEqual(styles.genericUnderlines, []); assert.ok(Number(styles.strongWeight) >= Number(styles.headingWeight)); assert.ok(Number(styles.bodyStrongWeight) > Number(styles.bodyNormalWeight)); assert.equal(styles.emphasisStyle, "italic");
    assert.equal(styles.codeFont, styles.bodyCodeFont); assert.equal(styles.codeBackground, styles.bodyCodeBackground); assert.notEqual(styles.codeBackground, "rgba(0, 0, 0, 0)"); assert.ok(Number.parseFloat(styles.codePadding) > 0 && Number.parseFloat(styles.bodyCodePadding) > 0); assert.ok(styles.underline.includes("underline")); assert.ok(styles.strike.includes("line-through"));
    assert.equal(styles.bodyEmphasisStyle, "italic"); assert.deepEqual(styles.ordinaryBullets, [1]);
    assert.deepEqual(styles.tasks.map(task => task.checked), [false, true]); assert.ok(styles.tasks.every(task => !task.disabled && task.extraBullets === 0 && task.accent === styles.accent && !task.text.startsWith("-")));
    assertOwner(await evaluate(expressions.mixedOwner), mixed, { doc: true }); await physical(mixedPath, mixed); await capture("mixed-default");
    pass("Passive Live Preview headings have no generic underline while explicit strong/emphasis, inline-code styling, link underlines and strike remain; body formatting stays intact, task checkboxes use the accent and no extra task bullet is rendered.");

    await evaluate(expressions.rememberTask); await click(sourceSelector + ' .cm-live-task[aria-label="Complete task"]'); await wait(expressions.ordinaryChecked, "trusted task click changes exactly its marker in one Undo step without moving the caret");
    const ordinaryChanged = await evaluate(expressions.mixedOwner); assertOwner(ordinaryChanged, mixed.replace("- [ ] Presentation task", "- [x] Presentation task")); assert.equal(ordinaryChanged.dirty, true); await physical(mixedPath, mixed);
    await press("z", "KeyZ", 90, 2); await wait(expressions.taskUndo, "trusted task Undo restores exact source, caret and prior Undo depth"); const ordinaryUndone = await evaluate(expressions.mixedOwner); assertOwner(ordinaryUndone, mixed); assert.equal(ordinaryUndone.dirty, false); await physical(mixedPath, mixed);
    pass("The ordinary Live Preview task uses a trusted click and isolated Undo while preserving its editor/session/saved owner, caret and unchanged physical BOM/CRLF note.");

    stage = "rich callout preview and source handoff";
    await evaluate(expressions.scrollCallout); await wait(expressions.calloutReady, "sanitized rich callout and mapped quoted-task control");
    const callout = await evaluate(expressions.callout); assert.equal(callout.title, "Presentation callout"); assert.equal(callout.icon, true); assert.equal(callout.open, true); assert.equal(callout.strong, "callout strong"); assert.equal(callout.emphasis, "callout emphasis"); assert.equal(callout.link, "callout target"); assert.equal(callout.nested, true); assert.equal(callout.edit, true);
    assert.equal(callout.canonicalIcon, true); assert.equal(callout.nestedCanonicalIcon, true); assert.equal(callout.nestedFoldMarkers, 0, "A non-collapsible nested callout has no decorative fold control");
    const quotedOffset = mixed.replaceAll("\r\n", "\n").indexOf("[ ] Quoted presentation task"); assert.equal(callout.task.marker, quotedOffset); assert.equal(callout.task.native, true); assert.equal(callout.task.disabled, false); assert.match(callout.task.label, /^Complete task: Quoted presentation task/);
    await capture("callout-preview");
    await foldClick(false); await foldClick(true);
    const point = await evaluate(expressions.editPoint); await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...point }); await wait(expressions.editVisible, "owned callout Edit control revealed on hover"); await click(sourceSelector + " .cm-live-callout > .cm-live-edit");
    await wait(expressions.rawCallout, "the owned Edit control reveals the exact quote source range"); assertOwner(await evaluate(expressions.mixedOwner), mixed); await physical(mixedPath, mixed); await capture("callout-source");
    await press("End", "End", 35, 2); await evaluate(expressions.scrollCallout); await wait(expressions.calloutReady, "moving the real caret outside the quote restores its rich preview");
    await evaluate(expressions.rememberTask); await quotedTaskClick(quotedOffset);
    const quotedChanged = await evaluate(expressions.mixedOwner); assertOwner(quotedChanged, mixed.replace("> - [ ] Quoted presentation task", "> - [x] Quoted presentation task")); assert.equal(quotedChanged.dirty, true); await physical(mixedPath, mixed); await capture("callout-task");
    await press("z", "KeyZ", 90, 2); await wait(expressions.taskUndo, "quoted-task Undo restores exact source and caret"); const quotedUndone = await evaluate(expressions.mixedOwner); assertOwner(quotedUndone, mixed); assert.equal(quotedUndone.dirty, false); await physical(mixedPath, mixed);
    pass("Live Preview renders nested rich callouts, trusted view-only folds and an owned Edit/return-to-preview handoff; the real quoted-task control changes only its marker in one Undo while preserving owner, caret and disk bytes.");

    stage = "Reading presentation and plain Outline labels";
    await checkReadingPresentation(tools, { mixedPath, mixed });

    stage = "actual Source and Live Preview heading/token styles";
    await checkEditorSyntax({ ...tools, directory: receipt.host === "desktop" ? directory : undefined, capture }, { path: syntaxPath });
    await physical(syntaxPath, EDITOR_SYNTAX_SOURCE);

    stage = "shared main-note columns and real editor preferences";
    await checkTextLayout({ ...tools, capture });

    stage = "empty-note metadata and actual Add property command";
    assert.equal((await evaluate(expressions.openEmpty)).text, empty); const emptyBefore = await evaluate(expressions.emptyOwner); assertOwner(emptyBefore, empty, { doc: true }); assert.equal(emptyBefore.metadataVisible, false); await capture("empty-metadata");
    await palette("properties:add-property", "Add property", expressions.addResult); await wait(expressions.modalReady, "inline Add property draft from the actual palette"); assert.deepEqual(await evaluate(expressions.modalFocus), { inline: true, nameFocused: true });
    await fill('[data-property-name-draft-input]', "Cancelled"); await capture("add-property-inline"); await press("Escape", "Escape", 27); if (!(await evaluate(expressions.modalClosed))) { await press("Escape", "Escape", 27); } await wait(expressions.modalClosed, "inline Add property cancellation");
    const cancelled = await evaluate(expressions.emptyOwner); assertOwner(cancelled, empty, { doc: true }); assert.equal(cancelled.metadataVisible, false); assert.equal(cancelled.undo, emptyBefore.undo); assert.equal(cancelled.redo, emptyBefore.redo); await physical(emptyPath, empty);
    pass("A note without frontmatter hides inline Properties until actual Ctrl+P Add property opens its owned name draft. Cancelling that typed inline draft preserves the exact source/session/document/history and BOM/CRLF bytes.");

    stage = "dedicated empty-note Properties pane";
    await palette("properties:open-local-tab", "Open file properties in a tab", expressions.propertiesResult); await wait(expressions.propertiesCurrent, "actual dedicated file-properties tab");
    const pane = await evaluate(expressions.propertiesPane); assert.equal(pane.file, emptyPath); assert.equal(pane.visible, true); assert.equal(pane.addVisible, true); assert.equal(pane.addDisabled, false); assert.equal(pane.rows, 0); assert.equal(pane.headerAdd, true); await capture("dedicated-properties");
    await click('[data-editor-presentation-role="properties"] .metadata-add-button'); await wait(expressions.modalReady, "dedicated pane Add property starts its owned inline draft"); await press("Escape", "Escape", 27); if (!(await evaluate(expressions.modalClosed))) { await press("Escape", "Escape", 27); } await wait(expressions.modalClosed, "dedicated pane Add cancellation");
    await press("w", "KeyW", 87, 2); await wait(expressions.propertiesClosed, "trusted close removes only the owned Properties tab"); await click('[data-editor-presentation-tab="empty"]'); await wait(expressions.emptyCurrent, "original owned empty note reactivated");
    assertOwner(await evaluate(expressions.emptyOwner), empty, { doc: true }); await physical(emptyPath, empty);
    pass("A dedicated file-properties pane still shows working Add property controls for an empty note; its normal cancellation and trusted tab close preserve the original Markdown owner.");

    stage = "explicit first-property creation";
    await palette("properties:add-property", "Add property", expressions.addResult); await wait(expressions.modalReady, "actual first-property name draft"); await fill('[data-property-name-draft-input]', "presentation"); await press("Enter", "Enter", 13, 8);
    await wait('(()=>{const p=__editorPresentation.owners.empty;return p.view.metadataEditor.rendered.some(row=>row.entry.key==="presentation"&&row.entry.value===null)&&document.activeElement?.closest("[data-property-name=presentation] .metadata-property-value")!==null})()', "the explicit new key is acknowledged before editing its value");
    await fill('[data-editor-presentation-role="empty"] [data-property-name="presentation"] .metadata-property-value [data-property-text]', "Ready"); await press("Enter", "Enter", 13);
    await wait(expressions.createdReady, "ordinary Properties save creates exactly the reviewed field and reveals inline metadata"); const createdState = await evaluate(expressions.emptyOwner); assertOwner(createdState, created, { saved: false }); assert.equal(createdState.metadataVisible, true); assert.equal(createdState.undo, emptyBefore.undo + 2); assert.equal(createdState.dirty, false); await physical(emptyPath, created); await physical(mixedPath, mixed); await physical(targetPath, target); await capture("properties-created");
    pass("Explicit first-property creation reveals the inline editor through guarded name and value saves, each with its own ordinary Undo step, while preserving the original note body, BOM, CRLF and unrelated fixture bytes.");
    report.editorPresentation = { ...receipt, folder, styles, callout, folds, captures, trustedPaletteAndControls: true, exactOwnersAndSource: true, passivePresentationWrites: false, createdProperty: "presentation: Ready", noteHashes: { mixed: createHash("sha256").update(bytes(mixed)).digest("hex"), empty: createHash("sha256").update(bytes(empty)).digest("hex"), created: createHash("sha256").update(bytes(created)).digest("hex") } };
  } catch (error) {
    failure = new Error("Editor presentation failed at " + stage, { cause: error });
    const state = await evaluate(`(()=>{
      const p=globalThis.__editorPresentation,leaf=app.workspace.activeLeaf,view=leaf?.view,owned=Boolean(p?.owned.includes(leaf)),editor=owned?view?.metadataEditor:null,input=editor?.contentEl.querySelector('[data-property-name-draft-input]');
      return {owned,file:view?.file?.path,type:view?.getViewType?.(),mode:view?.getEditingMode?.(),changing:{vault:app.changingVault,files:app.workspace.isChangingFiles,layout:app.workspace.isChangingLayout,core:app.core.busy,properties:app.properties.busy},
        owner:owned?{connected:view.containerEl.isConnected,visible:view.containerEl.checkVisibility(),sameEmpty:view===p.owners.empty?.view,canAdd:Boolean(view.file&&app.properties.canAddProperty(view.file,leaf,view))}:null,
        metadata:editor?{file:editor.file?.path,ownsFile:Boolean(view.file&&editor.ownsFile(view.file)),hidden:editor.contentEl.hidden,inert:editor.contentEl.inert,connected:editor.contentEl.isConnected,visible:editor.contentEl.checkVisibility(),shouldShow:editor.shouldShowInDocument,visibilityCache:editor.documentVisibility,collapsed:editor.collapsed,nameDraft:Boolean(editor.nameDraft),pending:editor.nameDraft?.pending??null,input:input?{connected:input.isConnected,visible:input.checkVisibility(),focused:document.activeElement===input,readonly:input.readOnly,value:input.value}:null,sourceStatus:{hidden:editor.sourceStatus.hidden,text:editor.sourceStatus.textContent},html:editor.contentEl.outerHTML.slice(0,6000)}:null,
        activeElement:{tag:document.activeElement?.tagName,label:document.activeElement?.getAttribute('aria-label')},drafts:document.querySelectorAll('[data-property-name-draft]').length,propertyDialog:Boolean(document.querySelector('[data-core-dialog=properties]')),picker:Boolean(document.querySelector('#desktop-picker')?.open)};
    })()`).catch(issue => ({ unavailable: String(issue) }));
    report.editorPresentationFailure = { stage, message: String(error?.stack ?? error), folder, captures, state };
    if (begun) { await capture("precleanup-failure").catch(issue => { report.editorPresentationFailure.captureError=String(issue); }); }
  }
  finally {
    const cleanupErrors = [];
    if (begun) {
      try { if (!(await evaluate(expressions.modalClosed))) { await press("Escape", "Escape", 27); if (!(await evaluate(expressions.modalClosed))) { await press("Escape", "Escape", 27); } await wait(expressions.modalClosed, "owned presentation authoring cleanup"); } if (await evaluate(expressions.pickerOpen)) await press("Escape", "Escape", 27); await evaluate(expressions.close); } catch (error) { cleanupErrors.push(error); }
    }
    try { if (configWritten) { if (originalConfig) await writeFile(configPath, originalConfig); else await unlink(configPath); } } catch (error) { cleanupErrors.push(error); }
    if (folderCreated && cleanupErrors.length === 0) {
      try { for (const path of [mixedPath, emptyPath, targetPath, syntaxPath]) await unlink(join(directory, path)).catch(error => { if (error.code !== "ENOENT") throw error; }); await rmdir(ownedDirectory); } catch (error) { cleanupErrors.push(error); }
    }
    if (begun && cleanupErrors.length === 0) {
      try { const restored = await evaluate(expressions.finish); report.editorPresentationRestored = restored; for (const [name, passed] of Object.entries(restored)) assert.equal(passed, true, "Unrelated presentation state restored: " + name); assert.deepEqual(await readFile(configPath).catch(error => { if (error.code === "ENOENT") return null; throw error; }), originalConfig); } catch (error) { cleanupErrors.push(error); }
    }
    if (cleanupErrors.length) failure = new AggregateError([...(failure ? [failure] : []), ...cleanupErrors], "Editor presentation validation/cleanup did not complete");
  }
  if (failure) throw failure;
}
