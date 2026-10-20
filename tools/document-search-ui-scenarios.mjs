import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const invoke = (fn, ...args) => `(${fn.toString()})(${args.map(value => JSON.stringify(value)).join(",")})`;
const literalBackslash = String.fromCharCode(92) + "n";
const ownerSelector = '[data-document-search-ui="owned"]', sourcePanel = ownerSelector + ' [data-editor-search="true"]';
const sourceQuery = sourcePanel + " [data-editor-search-query]", replacement = sourcePanel + " [data-editor-search-replace]";
const readingPanel = ownerSelector + ' [data-reading-search="true"]', readingQuery = readingPanel + " [data-reading-search-query]";

async function beginSearchUI(fixture) {
  if (globalThis.__documentSearchUI) throw Error("Document search UI already owns its fixture");
  const w = app.workspace, m = app.plugins.modules["@codemirror/commands"];
  if (app.vault.readOnly || app.changingVault || w.isChangingFiles || w.isChangingLayout || app.core.busy
    || [...w.sessions.values()].some(session => session.dirty || session.isSaving || session.isReloading)) throw Error("Document search UI needs an idle writable vault without pending source changes");
  // This is the first editor-chrome scope after boot. Settle ordinary vault and
  // sidebar initialization before taking the unrelated live-state baseline.
  await w.whenIdle(); await app.vault.refresh(); await app.metadataCache.refresh(); await w.flushLayout();
  const baseline = w.leaves().map(leaf => {
    const view = leaf.view, editor = view.editor, cm = editor?.cm, session = view.session;
    return { leaf, view, editor, cm, session, file: view.file, doc: cm?.state.doc, saved: session?.document, text: editor?.getValue(), sessionText: session?.text, dirty: session?.dirty,
      selection: cm && JSON.stringify(cm.state.selection.toJSON()), undo: cm && m.undoDepth(cm.state), redo: cm && m.redoDepth(cm.state), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex };
  });
  globalThis.__documentSearchUI = { fixture, root: app.vault.rootPath, baseline, restoreTree: w.snapshotTree(), layout: JSON.stringify(w.getLayout()),
    lastFile: w.lastFile, recent: w.recentFiles.serialize(), autosave: app.markdownAutosave.enabled, events: [], abort: new AbortController(),
    explorerPreferences: { present: w.viewOptions.has("file-explorer-sidebar"), value: structuredClone(w.getViewOptions("file-explorer-sidebar")) } };
  return { root: app.vault.rootPath, host: document.body.classList.contains("is-browser") ? "web" : "desktop", baselineLayout: JSON.parse(__documentSearchUI.layout) };
}

async function openSearchUI() {
  const p = globalThis.__documentSearchUI, w = app.workspace;
  if (app.vault.rootPath !== p.root) throw Error("Document search UI vault owner changed");
  await app.vault.refresh(); await app.metadataCache.refresh(); const file = app.vault.getFileByPath(p.fixture.path);
  if (!file) throw Error("Missing owned document search UI note");
  const leaf = p.leaf = w.getLeaf("tab"); await leaf.openFile(file); const view = leaf.view, editor = view.editor, cm = editor.cm, session = view.session, m = app.plugins.modules["@codemirror/commands"];
  view.containerEl.dataset.documentSearchUi = "owned";
  p.owner = { leaf, view, file, editor, cm, session, doc: cm.state.doc, saved: session.document, undo: m.undoDepth(cm.state), redo: m.redoDepth(cm.state) };
  for (const type of ["keydown", "mousedown", "mouseup", "click"]) document.addEventListener(type, event => {
    if (!view.containerEl.contains(event.target)) return;
    p.events.push({ type, trusted: event.isTrusted, key: event.key, ctrl: event.ctrlKey, meta: event.metaKey, shift: event.shiftKey,
      search: Boolean(event.target.closest?.(".document-search-container")), name: event.target.closest?.("button")?.name ?? null });
  }, { capture: true, signal: p.abort.signal });
  return true;
}

async function enterSearchMode(mode) {
  const p = globalThis.__documentSearchUI, o = p.owner;
  o.view.currentMode.closeSearch(); o.editor.setEditable(true); o.editor.setMutationLock(false);
  if (o.view.getMode() !== "source") o.view.setEditingMode("source", false);
  o.view.setEditingMode(mode, false); await app.pluginsChanged(); await app.workspace.whenIdle();
  if (mode === "preview") await o.view.currentMode.whenReady();
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  // Source's native selection belongs to CodeMirror. Clearing it while the
  // editor is focused imports a spurious caret at zero on the next key event.
  if (mode === "preview") { document.getSelection()?.removeAllRanges(); o.view.previewEl.focus(); }
  else o.editor.focus();
  p.events.length = 0;
  return true;
}

function searchUIState() {
  const p = globalThis.__documentSearchUI, o = p.owner, m = app.plugins.modules["@codemirror/commands"], w = app.workspace;
  const panel = o.view.containerEl.querySelector(".document-search-container"), row = panel?.querySelector(":scope > .document-search"), query = panel?.querySelector("[data-editor-search-query],[data-reading-search-query]"), replace = panel?.querySelector("[data-editor-search-replace]");
  const rect = element => { const r = element.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  const controls = row ? [query, ...row.querySelectorAll("button")].map(element => ({ name: element.name || "query", ...rect(element) })) : [];
  const graphic = button => button.querySelector("svg")?.getAttribute("class") ?? "";
  const painted = [...o.cm.dom.querySelectorAll(".obsidian-search-match-highlight")].filter(element => element.checkVisibility()).map(element => ({ text: element.textContent, from: o.cm.posAtDOM(element) }));
  const highlight = name => [...(document.defaultView.CSS?.highlights?.get(name) ?? [])].filter(range => o.view.previewEl.contains(range.startContainer)).length;
  const native = document.getSelection(), sourcePosition = (node, offset) => {
    if (!node || !o.cm.contentDOM.contains(node)) return null;
    try { return o.cm.posAtDOM(node, offset); } catch { return null; }
  };
  const queryStyle = query && getComputedStyle(query), glyphStyle = query && getComputedStyle(query.parentElement, "::before"), counterElement = panel?.querySelector(".document-search-count");
  const fieldPresentation = query && { start: parseFloat(queryStyle.paddingInlineStart), end: parseFloat(queryStyle.paddingInlineEnd), fontSize: parseFloat(queryStyle.fontSize),
    iconStart: parseFloat(glyphStyle.insetInlineStart), iconWidth: parseFloat(glyphStyle.width), counterWidth: counterElement.getBoundingClientRect().width };
  return { sameRoot: app.vault.rootPath === p.root, sameLeaf: w.getLeafById(o.leaf.id) === o.leaf && w.activeLeaf === o.leaf,
    sameView: o.leaf.view === o.view && o.view.isLoaded, sameFile: o.view.file === o.file && app.vault.getFileByPath(o.file.path) === o.file,
    sameEditor: o.view.editor === o.editor && o.editor.cm === o.cm, sameDoc: o.cm.state.doc === o.doc,
    sameSession: o.view.session === o.session && w.sessions.get(o.file.path) === o.session && o.session.originRoot === p.root, sameSaved: o.session.document === o.saved,
    sameHistory: m.undoDepth(o.cm.state) === o.undo && m.redoDepth(o.cm.state) === o.redo, text: o.editor.getValue(), sessionText: o.session.text, dirty: o.session.dirty, bom: o.session.document.hasBom,
    mode: o.view.getEditingMode(), selection: JSON.stringify(o.cm.state.selection.toJSON()), selectedText: o.editor.getSelection(), originalSelection: p.selection,
    panel: Boolean(panel), rowClass: row?.className, fieldClass: row?.firstElementChild?.className, placeholder: query?.placeholder, query: query?.value,
    queryFocused: document.activeElement === query, querySelected: Boolean(query && query.selectionStart === 0 && query.selectionEnd === query.value.length), replaceFocused: document.activeElement === replace,
    replaceVisible: Boolean(replace?.checkVisibility()), replacePlaceholder: replace?.placeholder, replaceDisabled: replace?.disabled,
    replacementButtons: [...panel?.querySelectorAll(".document-replace-buttons button") ?? []].map(button => ({ label: button.getAttribute("aria-label"), disabled: button.disabled, graphic: graphic(button) })),
    counter: panel?.querySelector(".document-search-count")?.textContent, counterHidden: panel?.querySelector(".document-search-count")?.hidden,
    noMatch: query?.classList.contains("mod-no-match"), invalid: query?.getAttribute("aria-invalid"), feedbackVisible: Boolean(panel?.querySelector(".document-search-feedback")?.checkVisibility()),
    inputs: [...panel?.querySelectorAll("input") ?? []].filter(input => input.checkVisibility()).map(input => input.type),
    buttons: [...row?.querySelectorAll(".document-search-buttons > button") ?? []].map(button => ({ label: button.getAttribute("aria-label"), graphic: graphic(button) })),
    close: row?.querySelector(".document-search-close-button")?.getAttribute("aria-label"), controls, row: row && rect(row), painted, fieldPresentation,
    formattedMarkerVisible: o.cm.contentDOM.textContent.includes("**Find marker**"), formattedRendered: [...o.cm.dom.querySelectorAll(".cm-live-strong")].some(element => element.textContent === "Find marker"),
    readingCount: Number(panel?.dataset.readingSearchCount ?? 0), readingActive: Number(panel?.dataset.readingSearchActive ?? 0), readingHighlights: highlight("slopsidian-reading-search"), readingSelected: highlight("slopsidian-reading-search-active"),
    retainedQuery: p.retainedQuery?.value, retainedConnected: Boolean(p.retainedQuery?.isConnected), sourceFocused: o.cm.hasFocus, readingFocused: document.activeElement === o.view.previewEl,
    readingReady: o.view.getMode() === "preview" && o.view.previewEl.checkVisibility() && o.view.previewEl.textContent.includes("Tail caret stays here."),
    activeElement: document.activeElement && { tag: document.activeElement.tagName, name: document.activeElement.getAttribute("name"), class: document.activeElement.className },
    sourceCaret: { from: o.cm.state.selection.main.from, to: o.cm.state.selection.main.to, length: o.cm.state.doc.length },
    nativeSelection: { text: native?.toString() ?? "", anchor: sourcePosition(native?.anchorNode, native?.anchorOffset), head: sourcePosition(native?.focusNode, native?.focusOffset),
      anchorTag: native?.anchorNode?.parentElement?.tagName, headTag: native?.focusNode?.parentElement?.tagName },
    events: p.events.slice() };
}

function rememberSearchControls() {
  const p = globalThis.__documentSearchUI, panel = p.owner.view.containerEl.querySelector(".document-search-container");
  p.retainedQuery = panel.querySelector("[data-editor-search-query],[data-reading-search-query]"); p.retainedNext = panel.querySelector('[name="next"]'); p.retainedReplace = panel.querySelector('[name="replaceAll"]'); return true;
}

async function closeSearchUI() {
  const p = globalThis.__documentSearchUI; if (!p) return null;
  if (app.vault.rootPath !== p.root) throw Error("Document search UI cleanup refuses another vault");
  p.abort.abort();
  if (p.owner) { p.owner.editor.setEditable(true); p.owner.editor.setMutationLock(false); p.owner.view.currentMode.closeSearch(); }
  if (p.leaf && app.workspace.getLeafById(p.leaf.id) === p.leaf) {
    if (p.owner ? p.leaf.view !== p.owner.view || p.owner.view.file !== p.owner.file || p.owner.session.dirty : p.leaf.view.file && p.leaf.view.file.path !== p.fixture.path || p.leaf.view.session?.dirty) throw Error("Document search UI cleanup refuses changed ownership or dirty source");
    await app.workspace.closeLeaf(p.leaf);
  }
  app.workspace.lastFile = p.lastFile; app.workspace.recentFiles.load(p.recent); p.restoreTree(); await app.workspace.flushLayout(); return true;
}

async function finishSearchUI() {
  const p = globalThis.__documentSearchUI, w = app.workspace, m = app.plugins.modules["@codemirror/commands"];
  await app.vault.refresh(); await app.metadataCache.refresh();
  // Razor's new/removed fixture folders emit native details-toggle events.
  // Let their persistence settle, then restore the original preference entry,
  // including its absence and opaque keys, without replacing any live pane.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (p.explorerPreferences.present) w.viewOptions.set("file-explorer-sidebar", structuredClone(p.explorerPreferences.value));
  else w.viewOptions.delete("file-explorer-sidebar");
  await w.flushLayout();
  const layoutBefore = JSON.parse(p.layout), layoutAfter = w.getLayout();
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  const result = { root: app.vault.rootPath === p.root, layout: JSON.stringify(canonical(layoutAfter)) === JSON.stringify(canonical(layoutBefore)), recent: JSON.stringify(w.recentFiles.serialize()) === JSON.stringify(p.recent), autosave: app.markdownAutosave.enabled === p.autosave,
    ownedSessionRemoved: !w.sessions.has(p.fixture.path), unrelatedOwners: p.baseline.every(o => w.getLeafById(o.leaf.id) === o.leaf && o.leaf.view === o.view && o.view.editor === o.editor && o.view.file === o.file
      && (!o.cm || o.editor.cm === o.cm && o.cm.state.doc === o.doc && o.editor.getValue() === o.text && JSON.stringify(o.cm.state.selection.toJSON()) === o.selection && m.undoDepth(o.cm.state) === o.undo && m.redoDepth(o.cm.state) === o.redo)
      && (!o.session || o.view.session === o.session && o.session.document === o.saved && o.session.text === o.sessionText && o.session.dirty === o.dirty)
      && JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex) };
  delete globalThis.__documentSearchUI; return { checks: result, layoutBefore, layoutAfter };
}

/** Hidden host runner owns execution; this module only defines trusted UI acceptance. */
export async function checkDocumentSearchUI(tools) {
  const { directory, evaluate, command, click, press, wait, report, capture } = tools;
  const folder = "Document search UI " + randomUUID().slice(0, 8), path = folder + "/Search.md";
  const text = ["# Search controls", "", "Alpha", "alpha alpha", "", "Literal path " + literalBackslash + " stays literal.", "", "A **Find marker** stays formatted.", "", "```js", 'const codeNeedle = "Fenced source";', "```", "", "Tail caret stays here.", ""].join("\r\n");
  const fixture = { folder, path, text }, ownedDirectory = resolve(directory, folder); assert.equal(dirname(ownedDirectory), resolve(directory));
  const stateExpression = invoke(searchUIState), state = () => evaluate(stateExpression), observations = [], captures = [], modeSetup = report.documentSearchUIModeSetup = [], pass = message => { report.checks.push(message); console.log("PASS " + message); };
  const captureState = async label => { if (capture) { await capture(label); captures.push(label); } };
  let begun = false, created = false, stage = "owner snapshot", failure, receipt;
  const owner = (value, selection = true) => {
    for (const key of ["sameRoot", "sameLeaf", "sameView", "sameFile", "sameEditor", "sameDoc", "sameSession", "sameSaved", "sameHistory"]) assert.equal(value[key], true, key);
    assert.equal(value.text, text); assert.equal(value.sessionText, text); assert.equal(value.dirty, false); assert.equal(value.bom, true);
    if (selection) assert.equal(value.selection, value.originalSelection, "Find navigation preserves the real source selection");
  };
  const physical = async () => assert.deepEqual(await readFile(join(directory, path)), Buffer.from("\ufeff" + text), "Find controls never change the physical BOM/CRLF fixture");
  const fill = async (selector, value) => { await click(selector); await press("a", "KeyA", 65, 2); if (value) await command("Input.insertText", { text: value }); else await press("Backspace", "Backspace", 8); };
  const setupMode = async mode => {
    const diagnostic = { mode, before: await state() }; modeSetup.push(diagnostic);
    const editingMode = mode === "preview" ? "source" : mode;
    await evaluate(invoke(enterSearchMode, editingMode)); diagnostic.afterModeAPI = await state();
    await press("End", "End", 35, 2);
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    await wait(`(()=>{const s=${stateExpression};return s.mode===${JSON.stringify(editingMode)}&&s.sourceFocused&&s.sourceCaret.from===s.sourceCaret.length&&s.sourceCaret.to===s.sourceCaret.length&&s.nativeSelection.anchor===s.sourceCaret.length&&s.nativeSelection.head===s.sourceCaret.length})()`, "trusted mode setup establishes matching native and CM source EOF carets");
    diagnostic.afterTrustedEnd = await state();
    if (mode === "preview") {
      await evaluate(invoke(enterSearchMode, mode));
      await wait(`(()=>{const s=${stateExpression};return s.mode==="preview"&&s.readingReady&&s.readingFocused&&s.sourceCaret.from===s.sourceCaret.length&&s.sourceCaret.to===s.sourceCaret.length})()`, "Reading render and focus settle before its selection baseline");
      diagnostic.afterReadingReady = await state();
    }
    await evaluate('__documentSearchUI.selection=JSON.stringify(__documentSearchUI.owner.cm.state.selection.toJSON());__documentSearchUI.events.length=0');
    diagnostic.baseline = await state(); owner(diagnostic.baseline);
  };
  const fieldClearance = value => {
    const style = value.fieldPresentation;
    assert.ok(style.start >= 26 && style.start >= style.iconStart + style.iconWidth + 4, "Find text clears its leading search glyph");
    assert.ok(style.fontSize >= 12, "Find uses the UI font instead of CodeMirror's reduced field font");
    if (value.query && !value.counterHidden) { assert.ok(style.end >= 64 && style.end >= style.counterWidth + 12, "Find text reserves room for its in-field count"); }
  };
  const count = async value => { await wait(`(${stateExpression}).counter===${JSON.stringify(value)}`, "actual inline Find count " + value); const actual = await state(); fieldClearance(actual); return actual; };
  const compact = (value, reading = false) => {
    fieldClearance(value);
    assert.equal(value.rowClass, "document-search"); assert.equal(value.fieldClass, "search-input-container document-search-input"); assert.equal(value.placeholder, "Find..."); assert.equal(value.close, "Exit search");
    assert.deepEqual(value.inputs, ["text"]); assert.equal(value.replaceVisible, false); assert.equal(value.feedbackVisible, false); assert.equal(value.counterHidden, true);
    assert.deepEqual(value.buttons.map(button => button.label), reading ? ["Previous", "Next"] : ["Previous", "Next", "Find all"]);
    for (const [index, icon] of (reading ? ["arrow-up", "arrow-down"] : ["arrow-up", "arrow-down", "text-select"]).entries()) assert.match(value.buttons[index].graphic, new RegExp("lucide-" + icon));
    for (const control of value.controls) { assert.ok(control.width >= 16 && control.height >= 16, "usable " + control.name); assert.ok(control.left >= value.row.left - 1 && control.right <= value.row.right + 1 && control.top >= value.row.top - 1 && control.bottom <= value.row.bottom + 1, "control inside its compact row: " + control.name); }
    for (let a = 0; a < value.controls.length; a++) for (let b = a + 1; b < value.controls.length; b++) {
      const left = value.controls[a], right = value.controls[b]; assert.ok(Math.min(left.right, right.right) - Math.max(left.left, right.left) <= .5 || Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top) <= .5, "compact controls do not overlap");
    }
  };
  try {
    receipt = await evaluate(invoke(beginSearchUI, fixture)); begun = true;
    await mkdir(ownedDirectory); created = true; await writeFile(join(directory, path), Buffer.from("\ufeff" + text)); await evaluate(invoke(openSearchUI));
    for (const mode of ["source", "live-preview"]) {
      stage = mode + " compact default and independent cursor"; await setupMode(mode); await press("f", "KeyF", 70, 2);
      await wait(`(${stateExpression}).queryFocused`, "Find focuses and selects its owned query"); compact(await state()); owner(await state());
      await fill(sourceQuery, "alpha"); const first = await count("1 / 3"); owner(first); assert.deepEqual(first.painted.map(match => match.text), ["Alpha"]);
      await press("Enter", "Enter", 13); const next = await count("2 / 3"); owner(next); assert.ok(next.painted[0].from > first.painted[0].from);
      await press("Enter", "Enter", 13, 8); await count("1 / 3"); await click(sourcePanel + ' [name="next"]'); const pointer = await count("2 / 3"); owner(pointer); assert.equal(pointer.queryFocused, true);
      await press("g", "KeyG", 71, 2); owner(await count("3 / 3")); await press("g", "KeyG", 71, 10); owner(await count("2 / 3"));
      await press("Enter", "Enter", 13, 1); const all = await state(); owner(all); assert.equal(all.painted.length, 3); assert.equal(all.counter, "2 / 3");
      await captureState("document-search-" + mode + "-open");
      await fill(sourceQuery, "missing-search-token"); const missing = await count("0 / 0"); owner(missing); assert.equal(missing.noMatch, true); assert.equal(missing.invalid, "false"); assert.equal(missing.feedbackVisible, false);
      await fill(sourceQuery, literalBackslash); const literal = await count("1 / 1"); owner(literal); assert.deepEqual(literal.painted.map(match => match.text), [literalBackslash]);
      await fill(sourceQuery, ""); await wait(`(${stateExpression}).counterHidden&&!(${stateExpression}).noMatch`, "empty Find hides its count and clears no-match paint");
      if (mode === "source") {
        const before = await evaluate('(()=>{const cm=__documentSearchUI.owner.cm;return{value:cm.dom.style.getPropertyValue("max-width"),priority:cm.dom.style.getPropertyPriority("max-width")}})()');
        try { await evaluate('__documentSearchUI.owner.cm.dom.style.setProperty("max-width","320px");__documentSearchUI.owner.editor.refresh()'); await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))'); compact(await state()); }
        finally { await evaluate(`(()=>{const old=${JSON.stringify(before)},cm=__documentSearchUI.owner.cm;if(old.value)cm.dom.style.setProperty("max-width",old.value,old.priority);else cm.dom.style.removeProperty("max-width");__documentSearchUI.owner.editor.refresh()})()`); }
      }
      stage = mode + " replace focus and read-only guards"; await press("h", "KeyH", 72, 2); const replace = await state(); owner(replace); assert.equal(replace.queryFocused, true); assert.equal(replace.querySelected, true); assert.equal(replace.replaceVisible, true); assert.equal(replace.replacePlaceholder, "Replace...");
      assert.deepEqual(replace.replacementButtons.map(button => button.label), ["Replace", "Replace all"]); await press("Tab", "Tab", 9); assert.equal((await state()).replaceFocused, true); await press("Tab", "Tab", 9, 8); assert.equal((await state()).queryFocused, true);
      await fill(sourceQuery, "alpha"); await count("1 / 3"); await fill(replacement, "Blocked replacement"); await press("Enter", "Enter", 13, 8); owner(await count("3 / 3"));
      await evaluate('__documentSearchUI.owner.editor.setEditable(false)'); const guarded = await state(); owner(guarded); assert.equal(guarded.replaceDisabled, true); assert.ok(guarded.replacementButtons.every(button => button.disabled));
      assert.equal(await evaluate('__documentSearchUI.owner.editor.replaceAll()'), false); await click(sourceQuery); await press("Enter", "Enter", 13); owner(await count("1 / 3"));
      await evaluate('__documentSearchUI.owner.editor.setEditable(true)'); await evaluate(invoke(rememberSearchControls)); await press("Escape", "Escape", 27); await wait(`!(${stateExpression}).panel`, "Find closes through its owned keyboard scope");
      const closed = await state(); owner(closed, false); assert.equal(closed.selectedText, "Alpha"); assert.equal(closed.retainedQuery, ""); assert.equal(closed.retainedConnected, false); assert.deepEqual(closed.painted, []); assert.equal(closed.sourceFocused, true);
      await evaluate('__documentSearchUI.retainedReplace.click()'); owner(await state(), false); await physical(); observations.push({ mode, first, next, pointer, all, literal, guarded, closed });
      await captureState("document-search-" + mode + "-closed");
      pass(mode + " Find uses compact native controls/counts, literal backslashes, trusted independent highlights and scoped navigation; Replace fields cycle, read-only controls refuse writes, and closing commits the active match without changing source/history/bytes.");
    }
    stage = "Live Preview hidden formatting marker Find"; await setupMode("live-preview");
    const formatted = report.documentSearchUIFormatting = { before: await state() }; owner(formatted.before); assert.equal(formatted.before.formattedRendered, true); assert.equal(formatted.before.formattedMarkerVisible, false);
    await press("f", "KeyF", 70, 2); await fill(sourceQuery, "**"); formatted.active = await count("1 / 2"); owner(formatted.active);
    assert.equal(formatted.active.formattedMarkerVisible, true, "Find reveals the actual hidden Markdown marker while its source caret stays at EOF"); assert.deepEqual(formatted.active.painted.map(match => match.text), ["**"]);
    await captureState("document-search-live-preview-format-open"); await evaluate(invoke(rememberSearchControls)); await press("Escape", "Escape", 27); await wait(`!(${stateExpression}).panel`, "format-marker Find closes normally");
    formatted.closed = await state(); owner(formatted.closed, false); assert.equal(formatted.closed.selectedText, "**"); assert.equal(formatted.closed.retainedQuery, ""); assert.deepEqual(formatted.closed.painted, []); await physical();
    pass("Live Preview Find reveals a hidden formatting marker through its independent highlight range, preserves the real source caret/history/bytes, and closing commits that match while clearing the query and search paint.");
    stage = "Live Preview fenced source and source-focused close"; await setupMode("live-preview"); assert.equal((await state()).formattedMarkerVisible, false, "moving the real caret away restores rendered formatting"); await press("f", "KeyF", 70, 2); await fill(sourceQuery, "codeNeedle");
    await wait(`(${stateExpression}).painted.some(match=>match.text==="codeNeedle")`, "an independent Find highlight reveals its actual fenced source"); owner(await count("1 / 1"));
    const closeProbe = report.documentSearchUICloseProbe = { beforeFocus: await state() };
    await evaluate('__documentSearchUI.owner.editor.focus()'); closeProbe.afterFocusAPI = await state();
    await press("End", "End", 35, 2);
    await wait(`(()=>{const s=${stateExpression};return s.sourceFocused&&s.sourceCaret.from===s.sourceCaret.length&&s.sourceCaret.to===s.sourceCaret.length&&s.nativeSelection.anchor===s.sourceCaret.length&&s.nativeSelection.head===s.sourceCaret.length})()`, "trusted Ctrl+End establishes the actual source caret before Find closes");
    closeProbe.beforeEscape = await state(); owner(closeProbe.beforeEscape);
    await press("Escape", "Escape", 27); const sourceClose = closeProbe.afterEscape = await state(); owner(sourceClose, false);
    assert.equal(sourceClose.selection, closeProbe.beforeEscape.selection, "source-focused Find close preserves the immediate verified source caret"); assert.equal(sourceClose.panel, false); assert.deepEqual(sourceClose.painted, []); await physical();
    pass("Live Preview reveals fenced source from the independent Find range, and closing while the source has focus retains the user caret instead of committing the search cursor.");
    stage = "Reading compact controls and stale owner cleanup"; await setupMode("preview"); await press("f", "KeyF", 70, 2); await wait(`(${stateExpression}).queryFocused`, "Reading Find query focus"); compact(await state(), true);
    await fill(readingQuery, "alpha"); const reading = await count("1 / 3"); owner(reading); assert.equal(reading.readingHighlights, 3); assert.equal(reading.readingSelected, 1); assert.equal(await evaluate('app.commands.isRunnable("editor:open-search-replace")'), false);
    await captureState("document-search-reading-open");
    await press("g", "KeyG", 71, 2); owner(await count("2 / 3")); await press("g", "KeyG", 71, 10); owner(await count("1 / 3"));
    await fill(readingQuery, literalBackslash); owner(await count("1 / 1")); await evaluate(invoke(rememberSearchControls)); await press("Escape", "Escape", 27); const readingClosed = await state(); owner(readingClosed); assert.equal(readingClosed.panel, false); assert.equal(readingClosed.retainedQuery, ""); assert.equal(readingClosed.readingHighlights, 0); assert.equal(readingClosed.readingFocused, true);
    await evaluate('__documentSearchUI.retainedNext.click()'); owner(await state()); await setupMode("source"); await evaluate('__documentSearchUI.retainedNext.click()'); owner(await state()); assert.equal((await state()).panel, false); await physical();
    assert.ok(observations.every(value => value.closed.events.some(event => event.trusted && event.type === "click" && event.name === "next") && value.closed.events.some(event => event.trusted && event.type === "keydown" && event.key === "Enter")), "Find evidence includes real trusted pointer and keyboard events");
    pass("Reading Find retains the same compact query/count/navigation contract, paints its owned ranges, refuses replacement commands and revokes closed controls across mode handoff while preserving the source owner/caret/bytes.");
    report.documentSearchUI = { ...receipt, folder, observations, captures, modeSetup, formatted, sourceClose, reading, readingClosed, trustedPointerAndKeyboard: true, passiveSourceWrites: false };
  } catch (error) { failure = new Error("Document search UI failed at " + stage, { cause: error }); report.documentSearchUIFailure = { stage, folder, message: String(error?.stack ?? error), state: await state().catch(issue => ({ unavailable: String(issue) })) }; }
  finally {
    const errors = [];
    if (begun) try { await evaluate(invoke(closeSearchUI)); } catch (error) { errors.push(error); }
    if (created && !errors.length) try { await unlink(join(directory, path)); await rmdir(ownedDirectory); } catch (error) { errors.push(error); }
    if (begun && !errors.length) try {
      const restored = await evaluate(invoke(finishSearchUI)); report.documentSearchUIRestored = restored.checks; report.documentSearchUILayout = { before: restored.layoutBefore, after: restored.layoutAfter };
      for (const [name, value] of Object.entries(restored.checks)) assert.equal(value, true, "Unrelated search UI state restored: " + name);
    } catch (error) { errors.push(error); }
    if (errors.length) failure = new AggregateError([...(failure ? [failure] : []), ...errors], "Document search UI validation/cleanup did not complete");
  }
  if (failure) throw failure;
}
