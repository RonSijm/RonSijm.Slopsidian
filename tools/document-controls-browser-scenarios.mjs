import assert from "node:assert/strict";
import { checkCalloutPalette } from "./callout-palette-probe.mjs";

export const READONLY_DOCUMENT_CONTROLS_PATH = "Docs/Document controls.md";
const literalBackslash = String.fromCharCode(92) + "n";
const metadataMarker = "> [!  Browser Custom |  web|meta ]+ **Rich** `title`";
const nestedMarker = "> > [!TIP]- Nested content", fallbackMarker = "> [!CUSTOM-LONG-TYPE]", emptyMarker = "> [!note]- **Title without a body**";
const quoteMarker = "> [!quote] Quotation", longMarker = "> [!note]+ A deliberately long callout title wraps across several lines in a narrow section while its original icon and chevron remain aligned";
export const READONLY_DOCUMENT_CONTROLS_SOURCE = [
  "---", "z10: 0x1F # retain numeric token", "z2: 1.50", "title: Browser document controls", "native_count: 7", "done: false",
  'when: "2028-02-29"', 'at: "2028-02-29T12:34"', "aliases: [First, Second]", "tags: [readonly]", "cssclasses: [custom]", "---",
  "# Browser document controls", "", "Alpha", "alpha alpha", "", "Literal path " + literalBackslash + " stays literal.", "", metadataMarker,
  "> Rich **body** with [[Welcome|Rendered alias]] and `inline`.", "> - [ ] Original read-only task", ">", nestedMarker, "> > Nested **content**.", "",
  fallbackMarker, "> Default normalized title body.", "", emptyMarker, "", quoteMarker, "> Quote glyph body.", "", longMarker, "> Narrow body remains available.", "",
  "Tail caret stays here λ 😀.", "",
].join("\r\n");
const fixtureLines = READONLY_DOCUMENT_CONTROLS_SOURCE.split("\r\n");
const calloutLines = { metadata: fixtureLines.indexOf(metadataMarker), nested: fixtureLines.indexOf(nestedMarker), fallback: fixtureLines.indexOf(fallbackMarker), empty: fixtureLines.indexOf(emptyMarker), quote: fixtureLines.indexOf(quoteMarker), long: fixtureLines.indexOf(longMarker) };
const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const owner = '[data-readonly-document-controls="owned"]', metadata = owner + " .metadata-container", heading = metadata + " .metadata-properties-heading";
const sourcePanel = owner + ' [data-editor-search="true"]', sourceQuery = sourcePanel + " [data-editor-search-query]";
const readingPanel = owner + ' [data-reading-search="true"]', readingQuery = readingPanel + " [data-reading-search-query]";

async function begin(fixture) {
  if (globalThis.__readonlyDocumentControls) { throw Error("Read-only document controls already owns a fixture"); }
  const w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  if (!app.vault.readOnly || !app.githubVaults.state()?.cached || app.changingVault || w.isChangingFiles || w.isChangingLayout || app.core.busy
    || [...w.sessions.values()].some(session => session.dirty || session.isSaving || session.isReloading)) { throw Error("Read-only document controls needs an idle actual cached vault"); }
  await w.whenIdle();
  const baseline = w.leaves().map(leaf => {
    const view = leaf.view, editor = view.editor, cm = editor?.cm, session = view.session;
    return { leaf, view, editor, cm, session, file: view.file, doc: cm?.state.doc, saved: session?.document, text: editor?.getValue(), sessionText: session?.text, dirty: session?.dirty,
      selection: cm && JSON.stringify(cm.state.selection.toJSON()), undo: cm && commands.undoDepth(cm.state), redo: cm && commands.redoDepth(cm.state), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex };
  });
  const p = globalThis.__readonlyDocumentControls = { fixture, root: app.vault.rootPath, baseline, restoreTree: w.snapshotTree(), layout: JSON.stringify(w.getLayout()),
    recent: w.recentFiles.serialize(), lastFile: w.lastFile, activeLeaf: w.activeLeaf, profiles: ["metadata-collapse-v1", "fold-state-v1"].map(key => [key, app.loadLocalStorage(key)]),
    explorerPreferences: { present: w.viewOptions.has("file-explorer-sidebar"), value: structuredClone(w.getViewOptions("file-explorer-sidebar")) },
    configuration: JSON.stringify((await app.configuration.read("app")).data), types: JSON.stringify(app.metadataTypeManager.document?.data),
    indexComplete: app.vault.indexComplete, index: app.metadataCache.getDocuments().map(entry => ({ path: entry.document.file.path, text: entry.text })),
    events: [], abort: new AbortController() };
  const file = app.vault.getFileByPath(fixture.path);
  if (!file) { throw Error("Missing cached read-only document controls fixture"); }
  const leaf = p.leaf = w.getLeaf("tab"); w.setActiveLeaf(leaf, { focus: false }); await leaf.openFile(file);
  const view = leaf.view, editor = view.editor, cm = editor.cm, session = view.session;
  view.containerEl.dataset.readonlyDocumentControls = "owned";
  p.owner = { leaf, view, file, editor, cm, session, doc: cm.state.doc, saved: session.document, undo: commands.undoDepth(cm.state), redo: commands.redoDepth(cm.state) };
  p.focusTrace = []; p.traceStage = "owned view opened";
  const panels = new WeakMap(); let panelSequence = 0;
  const describe = element => element && { node: element.nodeName, name: element.getAttribute?.("name") ?? null, class: element.nodeType === 1 ? element.getAttribute("class") : element.parentElement?.className };
  const ancestry = node => { const result = []; for (let depth = 0; node && depth < 6; node = node.parentNode, depth++) result.push(describe(node)); return result; };
  const record = p.recordFocus = (kind, details = {}) => {
    const panel = view.containerEl.querySelector(".document-search-container"), query = panel?.querySelector("[data-editor-search-query],[data-reading-search-query]"), native = document.getSelection();
    if (panel && !panels.has(panel)) panels.set(panel, ++panelSequence);
    const offset = (node, position) => { if (!node || !cm.contentDOM.contains(node)) return null; try { return cm.posAtDOM(node, position); } catch { return null; } };
    p.focusTrace.push({ at: performance.now(), stage: p.traceStage, kind, active: describe(document.activeElement), panel: panel ? panels.get(panel) : null, panelConnected: Boolean(panel?.isConnected),
      queryFocused: document.activeElement === query, query: query?.value, querySelection: query && [query.selectionStart, query.selectionEnd, query.selectionDirection],
      counter: panel?.querySelector(".document-search-count")?.textContent, sourceFocused: cm.hasFocus, cmSelection: cm.state.selection.toJSON(),
      native: { anchor: offset(native?.anchorNode, native?.anchorOffset), head: offset(native?.focusNode, native?.focusOffset), anchorOffset: native?.anchorOffset, headOffset: native?.focusOffset,
        anchorPath: ancestry(native?.anchorNode), headPath: ancestry(native?.focusNode) }, ...details });
    if (p.focusTrace.length > 120) p.focusTrace.shift();
    return p.focusTrace.at(-1);
  };
  p.focusDescriptor = Object.getOwnPropertyDescriptor(cm, "focus"); const originalFocus = cm.focus;
  cm.focus = function (...args) { record("cm.focus", { stack: new Error("Owned CM focus call").stack?.split("\n").slice(1, 9).join("\n") }); return originalFocus.apply(this, args); };
  for (const type of ["focusin", "focusout", "selectionchange", "keydown", "keyup", "beforeinput", "input", "mousedown", "mouseup", "click"]) document.addEventListener(type, event => {
    const native = document.getSelection();
    if (!(view.containerEl.contains(event.target) || view.containerEl.contains(document.activeElement) || native?.anchorNode && view.containerEl.contains(native.anchorNode))) return;
    const details = { type, target: describe(event.target), path: event.composedPath().slice(0, 7).map(describe), related: describe(event.relatedTarget), x: event.clientX, y: event.clientY,
      key: event.key, data: event.data, trusted: event.isTrusted, prevented: event.defaultPrevented, stage: p.traceStage };
    record("event", details);
    if (["keydown", "input", "beforeinput", "focusin", "focusout"].includes(type)) queueMicrotask(() => { if (!p.abort.signal.aborted) record("event-after", { ...details, prevented: event.defaultPrevented }); });
  }, { capture: true, signal: p.abort.signal });
  for (const type of ["keydown", "mousedown", "click"]) document.addEventListener(type, event => {
    if (view.containerEl.contains(event.target) || event.target.closest?.(".menu")) { p.events.push({ type, trusted: event.isTrusted, key: event.key ?? null }); }
  }, { capture: true, signal: p.abort.signal });
  return { root: p.root, path: file.path, cached: app.githubVaults.state().cached, readOnly: app.vault.readOnly, propertiesEnabled: app.core.isEnabled("properties"), nodeIntegration: typeof require,
    bom: session.document.hasBom, counters: app.githubVaults.state().counters };
}

async function mode(value) {
  const o = globalThis.__readonlyDocumentControls.owner;
  o.view.currentMode.closeSearch(); o.view.setEditingMode(value, false);
  if (value === "preview") { await o.view.currentMode.whenReady(); o.view.previewEl.focus({ preventScroll: true }); } else { o.editor.focus(); }
  return true;
}

function readonlyBarriers() {
  const p = globalThis.__readonlyDocumentControls, o = p.owner, before = o.cm.state;
  // Exercise the real vault transaction filter without dispatching an editor change or issuing a VFS write.
  const transaction = before.update({ changes: { from: before.doc.length, insert: "read-only probe" } });
  let vaultRefusal = null;
  try { app.vault.assertWritable("write", o.file.path); }
  catch (error) { vaultRefusal = { name: error.name, code: error.code, operation: error.operation, path: error.path }; }
  return { stateReadOnly: before.readOnly, editableFacet: before.facet(app.plugins.modules["@codemirror/view"].EditorView.editable),
    contentEditable: o.cm.contentDOM.isContentEditable, canReplace: o.editor.canReplace(), vaultReadOnly: app.vault.readOnly,
    filtered: !transaction.docChanged && transaction.state.doc === before.doc,
    currentState: o.cm.state === before, source: o.editor.getValue(), sessionText: o.session.text, vaultRefusal };
}

function state() {
  const p = globalThis.__readonlyDocumentControls, o = p.owner, w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  const editable = o.cm.state.facet(app.plugins.modules["@codemirror/view"].EditorView.editable), canReplace = o.editor.canReplace();
  const panel = o.view.containerEl.querySelector(".document-search-container"), query = panel?.querySelector("[data-editor-search-query],[data-reading-search-query]");
  const queryStyle = query && getComputedStyle(query), glyphStyle = query && getComputedStyle(query.parentElement, "::before"), counter = panel?.querySelector(".document-search-count");
  const painted = [...o.cm.dom.querySelectorAll(".obsidian-search-match-highlight")].filter(element => element.checkVisibility())
    .map(element => ({ text: element.textContent, from: o.cm.posAtDOM(element), to: o.cm.posAtDOM(element) + element.textContent.length }));
  const selection = document.getSelection(), sourcePosition = (node, offset) => {
    if (!node || !o.cm.contentDOM.contains(node)) { return null; }
    try { return o.cm.posAtDOM(node, offset); } catch { return null; }
  };
  return { root: app.vault.rootPath === p.root, leaf: w.getLeafById(o.leaf.id) === o.leaf && w.activeLeaf === o.leaf, view: o.leaf.view === o.view && o.view.isLoaded,
    file: o.view.file === o.file && app.vault.getFileByPath(o.file.path) === o.file, editor: o.view.editor === o.editor && o.editor.cm === o.cm, doc: o.cm.state.doc === o.doc,
    session: o.view.session === o.session && w.sessions.get(o.file.path) === o.session && o.session.originRoot === p.root, saved: o.session.document === o.saved,
    history: commands.undoDepth(o.cm.state) === o.undo && commands.redoDepth(o.cm.state) === o.redo, text: o.editor.getValue(), sessionText: o.session.text, dirty: o.session.dirty,
    readonly: app.vault.readOnly && editable === false && !o.cm.contentDOM.isContentEditable && canReplace === false,
    readonlyBarriers: { vaultReadOnly: app.vault.readOnly, stateReadOnly: o.cm.state.readOnly, editableFacet: editable, contentEditable: o.cm.contentDOM.isContentEditable, canReplace },
    mode: o.view.getEditingMode(), selection: JSON.stringify(o.cm.state.selection.toJSON()), expectedSelection: p.selection,
    from: o.cm.state.selection.main.from, to: o.cm.state.selection.main.to, length: o.cm.state.doc.length, sourceFocused: o.cm.hasFocus, readingFocused: document.activeElement === o.view.previewEl,
    nativeAnchor: sourcePosition(selection?.anchorNode, selection?.anchorOffset), nativeHead: sourcePosition(selection?.focusNode, selection?.focusOffset),
    panel: Boolean(panel), placeholder: query?.placeholder, focused: document.activeElement === query, query: query?.value,
    queryGeometry: query && { paddingStart: parseFloat(queryStyle.paddingInlineStart), paddingEnd: parseFloat(queryStyle.paddingInlineEnd), fontSize: queryStyle.fontSize,
      glyphWidth: parseFloat(glyphStyle.width) || 0, glyphStart: parseFloat(glyphStyle.insetInlineStart) || 0, input: query.getBoundingClientRect().toJSON(), counter: counter.getBoundingClientRect().toJSON() },
    counter: panel?.querySelector(".document-search-count")?.textContent, counterHidden: panel?.querySelector(".document-search-count")?.hidden,
    rowClass: panel?.querySelector(":scope > .document-search")?.className, fieldClass: panel?.querySelector(":scope > .document-search > :first-child")?.className,
    buttons: [...panel?.querySelectorAll(".document-search-buttons > button") ?? []].map(button => button.getAttribute("aria-label")),
    replaceVisible: Boolean(panel?.querySelector(".document-replace")?.checkVisibility()), closeLabel: panel?.querySelector('[name="close"]')?.getAttribute("aria-label"),
    painted, readingCount: Number(panel?.dataset.readingSearchCount ?? 0), counters: app.githubVaults.state().counters };
}

function prepareSearchPointer(selector) {
  const p = globalThis.__readonlyDocumentControls, control = document.querySelector(selector), panel = p.owner.view.containerEl.querySelector(".document-search-container");
  const query = panel?.querySelector("input[data-editor-search-query],input[data-reading-search-query]"), next = panel?.querySelector('button[name="next"]');
  if (!control?.isConnected || control.disabled || !panel?.contains(control) || (control !== query && control !== next)) throw Error("Missing original owned query or Next control");
  const events = new AbortController(), pointer = p.searchPointer = { control, kind: control === query ? "query" : "Next", samples: [], events: [] };
  const stop = () => events.abort(); p.abort.signal.addEventListener("abort", stop, { once: true });
  pointer.dispose = () => { stop(); p.abort.signal.removeEventListener("abort", stop); };
  for (const type of ["mousedown", "mouseup", "click"]) document.addEventListener(type, event => {
    if (pointer.events.length < 6) pointer.events.push({ type, trusted: event.isTrusted, onControl: event.target === control || control.contains(event.target), inPath: event.composedPath().includes(control),
      target: { node: event.target.nodeName, class: event.target.getAttribute?.("class") }, x: event.clientX, y: event.clientY });
  }, { capture: true, signal: events.signal });
  control.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" }); return pointer.kind;
}

async function stableSearchPoint() {
  const p = globalThis.__readonlyDocumentControls, pointer = p.searchPointer, control = pointer.control;
  let previous = null, stable = 0;
  for (let frame = 0; frame < 120; frame++) {
    await new Promise(requestAnimationFrame);
    if (!control.isConnected || control.disabled || !p.owner.view.containerEl.contains(control)) throw Error("Original search control owner changed before pointer input");
    const bounds = control.getBoundingClientRect(), x = bounds.left + bounds.width / 2, y = bounds.top + bounds.height / 2, hit = document.elementFromPoint(x, y);
    const scroll = []; for (let element = control.parentElement; element; element = element.parentElement) scroll.push([element.scrollLeft, element.scrollTop]);
    const geometry = JSON.stringify([bounds.left, bounds.top, bounds.width, bounds.height, scrollX, scrollY, scroll]);
    const reachable = control.checkVisibility() && bounds.width > 0 && bounds.height > 0 && x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && (hit === control || control.contains(hit));
    stable = reachable && previous === geometry ? stable + 1 : reachable ? 1 : 0; previous = geometry;
    const sample = { x, y, bounds: bounds.toJSON(), reachable, stableFrames: stable, hit: { node: hit?.nodeName, class: hit?.getAttribute("class") } };
    pointer.samples.push(sample); if (pointer.samples.length > 12) pointer.samples.shift();
    if (stable >= 3) return sample;
  }
  throw Error("Original search control never reached stable, unobscured pointer geometry");
}

function checkSearchPoint(point) {
  const p = globalThis.__readonlyDocumentControls, control = p.searchPointer.control, hit = document.elementFromPoint(point.x, point.y), bounds = control.getBoundingClientRect();
  const valid = control.isConnected && !control.disabled && p.owner.view.containerEl.contains(control) && (hit === control || control.contains(hit))
    && Math.abs(bounds.left + bounds.width / 2 - point.x) <= .25 && Math.abs(bounds.top + bounds.height / 2 - point.y) <= .25;
  p.recordFocus(p.searchPointer.kind + " pointer pre-press", { x: point.x, y: point.y, valid });
  if (!valid) throw Error("Verified search pointer point moved before mousedown"); return true;
}

function finishSearchPointer() {
  const pointer = globalThis.__readonlyDocumentControls.searchPointer;
  if (!pointer) return null; pointer.dispose();
  return { kind: pointer.kind, events: pointer.events, samples: pointer.samples, sameControlConnected: pointer.control.isConnected };
}

function propertiesState() {
  const o = globalThis.__readonlyDocumentControls.owner, root = o.view.metadataEditor.contentEl;
  return { visible: root.checkVisibility(), children: [...root.children].map(element => element.className), count: root.dataset.propertyCount,
    collapsed: root.classList.contains("is-collapsed"), hidden: root.querySelector(".metadata-content").hidden, expanded: root.querySelector(".metadata-properties-heading").getAttribute("aria-expanded"),
    addDisabled: root.querySelector('[data-metadata-property-action="add"]').disabled,
    rows: [...root.querySelectorAll(".metadata-property")].map(row => ({ name: row.dataset.propertyName, readonly: row.dataset.readOnly, keyReadonly: row.querySelector(".metadata-property-key-input").readOnly,
      type: row.querySelector(".metadata-property-value").dataset.propertyType, typeDisabled: row.querySelector('[data-property-action="type"]').disabled,
      icon: row.querySelector(".metadata-property-icon svg")?.getAttribute("class") ?? "",
      control: (() => { const control=row.querySelector('.metadata-property-value [data-metadata-input]');return control?{tag:control.tagName,className:control.className,type:control.type??null,value:control.value??null,text:control.textContent,disabled:control.disabled??null,editable:control.getAttribute('contenteditable'),readonly:control.getAttribute('aria-readonly'),multiline:control.getAttribute('aria-multiline'),step:control.step??null,max:control.max??null}:null;})(),
      permanentEdit: row.querySelectorAll('.metadata-property-value .metadata-value-edit').length,
      list: (() => { const list=row.querySelector('.metadata-property-value > .multi-select-container'),input=list?.querySelector(':scope > [data-property-list-input="add"]');return list?{
        tag:list.tagName,tabIndex:list.tabIndex,direct:input?.parentElement===list,
        input:input&&{tag:input.tagName,role:input.getAttribute('role'),editable:input.getAttribute('contenteditable'),readonly:input.getAttribute('aria-readonly'),tabIndex:input.tabIndex,text:input.textContent},
        pills:[...list.querySelectorAll(':scope > .multi-select-pill')].map(pill=>({tag:pill.tagName,tabIndex:pill.tabIndex,text:pill.querySelector(':scope > .multi-select-pill-content')?.textContent,
          remove:pill.querySelector(':scope > .multi-select-pill-remove-button')?.getAttribute('aria-disabled')})),
        permanentButtons:list.querySelectorAll('button').length,editors:list.querySelectorAll('[data-property-list-edit]').length}:null;})() })),
    selection: JSON.stringify(o.cm.state.selection.toJSON()), source: o.editor.getValue() };
}

function beginMetadataMotion() {
  const p=globalThis.__readonlyDocumentControls,body=p.owner.view.metadataEditor.contentEl.querySelector('.metadata-content');
  if(p.metadataMotion)throw Error('Metadata motion observer already owns a body');
  const descriptor=Object.getOwnPropertyDescriptor(body,'animate'),original=body.animate;
  const receipt=p.metadataMotion={body,descriptor,original,runs:[]};
  const wrapper=receipt.wrapper=function(frames,options){
    if(this!==body)throw Error('Metadata motion left its original body');
    const animation=original.call(this,frames,options),timing=animation.effect.getTiming();
    receipt.runs.push({frames:animation.effect.getKeyframes(),duration:timing.duration,easing:timing.easing,native:animation instanceof Animation,connected:body.isConnected});
    return animation;
  };
  body.animate=wrapper;
  return true;
}

function metadataMotionState() {
  const p=globalThis.__readonlyDocumentControls,r=p.metadataMotion,root=p.owner.view.metadataEditor.contentEl,body=root.querySelector('.metadata-content');
  return {sameBody:body===r.body,runs:r.runs,active:body.getAnimations().length,hidden:body.hidden,
    classes:[root,root.querySelector('.metadata-properties-heading'),root.querySelector('.collapse-indicator')].map(el=>el.classList.contains('is-collapsed')),
    transient:['height','min-height','padding-top','padding-bottom','margin-top','margin-bottom','overflow-y'].filter(key=>body.style.getPropertyValue(key))};
}

function calloutState() {
  const p = globalThis.__readonlyDocumentControls, root = p.owner.view.previewEl, rect = element => element?.getBoundingClientRect().toJSON() ?? null;
  return Object.fromEntries(Object.entries(p.fixture.lines).map(([name, line]) => {
    const callout = [...root.querySelectorAll(".callout[data-source-line]")].find(element => element.closest(".markdown-preview-view") === root && Number(element.dataset.sourceLine) === line);
    if (!callout) { return [name, null]; }
    const title = callout.querySelector(":scope > .callout-title"), inner = title.querySelector(":scope > .callout-title-inner"), glyph = title.querySelector(":scope > .callout-icon"), icon = glyph?.querySelector("svg");
    const fold = title.querySelector(":scope > .callout-fold"), foldIcon = fold?.querySelector("svg"), body = callout.querySelector(":scope > .callout-content"), task = body?.querySelector('input[type="checkbox"]');
    const style = getComputedStyle(callout), titleStyle = getComputedStyle(title);
    return [name, { type: callout.dataset.callout, metadata: callout.dataset.calloutMetadata ?? null, marker: callout.dataset.calloutFold ?? null, tag: callout.tagName,
      title: inner.textContent, titleStrong: inner.querySelector("strong")?.textContent ?? null, titleCode: inner.querySelector("code")?.textContent ?? null,
      bodyStrong: body?.querySelector("strong")?.textContent ?? null, alias: body?.querySelector("a[data-slopsidian-link]")?.textContent ?? null,
      glyph: glyph?.dataset.slopsidianCalloutIcon, iconClass: icon?.getAttribute("class"), iconUse: icon?.querySelector("use")?.getAttribute("href"),
      bodyCount: callout.querySelectorAll(":scope > .callout-content").length, foldCount: title.querySelectorAll(":scope > .callout-fold").length,
      open: callout.classList.contains("is-collapsible") ? !callout.classList.contains("is-collapsed") : null, collapsed: callout.classList.contains("is-collapsed"), foldCollapsed: fold?.classList.contains("is-collapsed") ?? null,
      bodyVisible: body?.checkVisibility() ?? false, task: task ? { checked: task.checked, disabled: task.disabled } : null,
      padding: [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft], gap: titleStyle.columnGap, align: titleStyle.alignItems, lineHeight: titleStyle.lineHeight,
      foldPadding: fold ? getComputedStyle(fold).paddingInlineEnd : null, box: rect(callout), inner: rect(inner), icon: rect(icon), fold: rect(fold), foldIcon: rect(foldIcon),
      titleWidth: title.clientWidth, titleScroll: title.scrollWidth }];
  }));
}

async function finish() {
  const p = globalThis.__readonlyDocumentControls;
  if (!p) { return null; }
  p.abort.abort();
  if(p.metadataMotion){const r=p.metadataMotion;if(r.body.animate!==r.wrapper)throw Error('Metadata motion observation owner changed');if(r.descriptor)Object.defineProperty(r.body,'animate',r.descriptor);else delete r.body.animate;}
  if (app.vault.rootPath !== p.root || !app.vault.readOnly) { throw Error("Read-only document cleanup refuses another vault owner"); }
  const o = p.owner, w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  if (o) {
    if (p.focusDescriptor) { Object.defineProperty(o.cm, "focus", p.focusDescriptor); } else { delete o.cm.focus; }
    o.view.currentMode.closeSearch(); o.view.metadataEditor.closeMenus();
    if (p.section?.parentElement === o.view.previewEl) {
      if (p.sectionStyle === null) { p.section.removeAttribute("style"); } else { p.section.setAttribute("style", p.sectionStyle); }
    }
    if (w.getLeafById(o.leaf.id) === o.leaf) {
      if (o.leaf.view !== o.view || o.view.file !== o.file || o.session.dirty) { throw Error("Read-only document cleanup refuses changed owner or dirty source"); }
      await w.closeLeaf(o.leaf);
    }
  } else if (p.leaf && w.getLeafById(p.leaf.id) === p.leaf) { await w.closeLeaf(p.leaf); }
  for (const [key, value] of p.profiles) { app.saveLocalStorage(key, value); }
  w.lastFile = p.lastFile; w.recentFiles.load(p.recent); p.restoreTree(); await w.flushLayout();
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  const sameLayout = (left, right) => JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));
  const layoutBefore = JSON.parse(p.layout), layoutBeforePreferenceRestore = w.getLayout(), replay = structuredClone(layoutBeforePreferenceRestore);
  const key = "file-explorer-sidebar", preference = p.explorerPreferences;
  if (preference.present) { replay.views[key] = structuredClone(preference.value); } else { delete replay.views[key]; }
  const preferenceRestore = { key, changed: !sameLayout(layoutBeforePreferenceRestore, replay), soleLayoutDifference: sameLayout(replay, layoutBefore), applied: false };
  // Auto-reveal of this fixture can persist its parent-folder intent. Restore
  // only that exact owned preference, and only if a full-layout replay proves
  // that it accounts for every difference. Unknown differences still fail.
  if (preferenceRestore.changed && preferenceRestore.soleLayoutDifference) {
    if (preference.present) { w.viewOptions.set(key, structuredClone(preference.value)); } else { w.viewOptions.delete(key); }
    await w.flushLayout(); preferenceRestore.applied = true;
  }
  const layoutAfter = w.getLayout();
  const result = { root: app.vault.rootPath === p.root, readOnly: app.vault.readOnly, cached: app.githubVaults.state().cached,
    layout: sameLayout(layoutAfter, layoutBefore), active: w.activeLeaf === p.activeLeaf,
    layouts: { before: layoutBefore, beforePreferenceRestore: layoutBeforePreferenceRestore, after: layoutAfter }, preferenceRestore,
    recent: JSON.stringify(w.recentFiles.serialize()) === JSON.stringify(p.recent), ownedSessionRemoved: !w.sessions.has(p.fixture.path),
    profiles: p.profiles.every(([key, value]) => JSON.stringify(app.loadLocalStorage(key)) === JSON.stringify(value)),
    configuration: JSON.stringify((await app.configuration.read("app")).data) === p.configuration, types: JSON.stringify(app.metadataTypeManager.document?.data) === p.types,
    index: app.vault.indexComplete === p.indexComplete && p.index.every(entry => app.metadataCache.getDocument(entry.path)?.text === entry.text),
    fixture: app.metadataCache.getDocument(p.fixture.path)?.text === p.fixture.source,
    unrelated: p.baseline.every(b => w.getLeafById(b.leaf.id) === b.leaf && b.leaf.view === b.view && b.view.editor === b.editor && b.view.file === b.file
      && (!b.cm || b.editor.cm === b.cm && b.cm.state.doc === b.doc && b.editor.getValue() === b.text && JSON.stringify(b.cm.state.selection.toJSON()) === b.selection && commands.undoDepth(b.cm.state) === b.undo && commands.redoDepth(b.cm.state) === b.redo)
      && (!b.session || b.view.session === b.session && b.session.document === b.saved && b.session.text === b.sessionText && b.session.dirty === b.dirty)
      && JSON.stringify(b.leaf.history) === b.history && b.leaf.historyIndex === b.historyIndex),
    counters: app.githubVaults.state().counters, trustedEvents: p.events.length > 0 && p.events.every(event => event.trusted), eventCount: p.events.length, focusTrace: p.focusTrace, modeSetups: p.modeSetups };
  delete globalThis.__readonlyDocumentControls; return result;
}

/** Actual read-only published WASM only; notes, configuration and cached blobs are never written. */
export async function checkReadOnlyDocumentControls(tools) {
  const { report, evaluate, command, click, press, wait, capture } = tools, checks = [], observations = {};
  report.readOnlyDocumentControls = { status: "running", scope: "published-WASM cached-GitHub read-only document controls", sourceWritesRequested: false, checks, observations };
  const pass = message => { checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  const sample = () => evaluate(invoke(state)), properties = () => evaluate(invoke(propertiesState)), callouts = () => evaluate(invoke(calloutState));
  const invariant = (value, selection = true) => {
    for (const name of ["root", "leaf", "view", "file", "editor", "doc", "session", "saved", "history", "readonly"]) { assert.equal(value[name], true, name); }
    assert.equal(value.text, READONLY_DOCUMENT_CONTROLS_SOURCE); assert.equal(value.sessionText, READONLY_DOCUMENT_CONTROLS_SOURCE); assert.equal(value.dirty, false);
    if (selection) { assert.equal(value.selection, value.expectedSelection, "Find navigation keeps its source selection independent"); }
    assert.equal(value.counters.api + value.counters.raw, 0);
  };
  const mark = async label => evaluate(`(()=>{const p=__readonlyDocumentControls;p.traceStage=${q(label)};return p.recordFocus("driver")})()`);
  const fieldGuard = async (selector, label) => {
    const value = await evaluate(`(()=>{const p=__readonlyDocumentControls,e=document.querySelector(${q(selector)});p.traceStage=${q(label)};p.recordFocus("driver");return{owned:Boolean(e?.isConnected&&p.owner.view.containerEl.contains(e)),focused:document.activeElement===e,value:e?.value}})()`);
    assert.equal(value.owned, true, label + ": query must retain its actual owner"); assert.equal(value.focused, true, label + ": trusted input must target the original focused query"); return value;
  };
  const fill = async (selector, value) => {
    await mark("before trusted query click"); await trustedSearchClick(selector); await fieldGuard(selector, "after trusted query click");
    await press("a", "KeyA", 65, 2); await fieldGuard(selector, "before trusted query insertion");
    if (value) { await command("Input.insertText", { text: value }); } else { await press("Backspace", "Backspace", 8); }
    await fieldGuard(selector, "after trusted query insertion");
  };
  const querySpacing = (value, filled) => {
    const geometry = value.queryGeometry; assert.ok(geometry.paddingStart >= Math.max(26, geometry.glyphStart + geometry.glyphWidth + 2), "query text clears its actual leading search glyph");
    if (filled) { assert.ok(geometry.paddingEnd >= 64, "filled query reserves at least 64px for the inline counter"); assert.ok(geometry.input.right - geometry.paddingEnd + 2 <= geometry.counter.left, "query text and counter have separate measured space"); }
  };
  const count = async expected => { await wait(`(${invoke(state)}).counter===${q(expected)}`, "actual read-only Find count " + expected); const value = await sample(); invariant(value); await mark("verified Find count " + expected); assert.equal(value.focused, true, "Find query must retain focus at count " + expected); querySpacing(value, true); return value; };
  const searchKey = async (key, code, keyCode, modifiers = 0) => {
    await mark("before trusted search " + key); const before = await sample(); invariant(before); assert.equal(before.focused, true, "search key must target its original query");
    await press(key, code, keyCode, modifiers); await mark("after trusted search " + key);
  };
  const trustedSearchClick = async selector => {
    const interaction = { selector }; (observations.searchPointers ??= []).push(interaction);
    await mark("before stable search pointer"); interaction.kind = await evaluate(invoke(prepareSearchPointer, selector));
    try {
      interaction.beforeHover = await evaluate(invoke(stableSearchPoint));
      await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: interaction.beforeHover.x, y: interaction.beforeHover.y });
      let point = interaction.afterHover = await evaluate(invoke(stableSearchPoint));
      if (Math.abs(point.x - interaction.beforeHover.x) > .25 || Math.abs(point.y - interaction.beforeHover.y) > .25) {
        await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
        const final = interaction.afterHoverReposition = await evaluate(invoke(stableSearchPoint));
        assert.ok(Math.abs(final.x - point.x) <= .25 && Math.abs(final.y - point.y) <= .25, "Search control remains stationary after the one hover reposition"); point = final;
      }
      await evaluate(invoke(checkSearchPoint, point));
      try { await command("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 }); }
      finally { await command("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 }); }
    } finally { interaction.proof = await evaluate(invoke(finishSearchPointer)); }
    assert.deepEqual(interaction.proof.events.map(event => event.type), ["mousedown", "mouseup", "click"]);
    assert.ok(interaction.proof.events.every(event => event.trusted && event.onControl && event.inPath), "single trusted search gesture reaches the retained query or Next control");
  };
  const compact = (value, reading = false) => {
    assert.equal(value.rowClass, "document-search"); assert.equal(value.fieldClass, "search-input-container document-search-input"); assert.equal(value.placeholder, "Find...");
    assert.equal(value.closeLabel, "Exit search"); assert.equal(value.replaceVisible, false); assert.deepEqual(value.buttons, reading ? ["Previous", "Next"] : ["Previous", "Next", "Find all"]);
    querySpacing(value, false);
  };
  const dismiss = async () => { for (let index = 0; index < 3 && await evaluate('Boolean(document.querySelector(".menu"))'); index++) { await press("Escape", "Escape", 27); } };
  const enterMode = async value => {
    const sourceMode = value === "preview" ? "source" : value;
    await evaluate(invoke(mode, sourceMode));
    await evaluate("(async()=>{await app.workspace.whenIdle();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))})()");
    await wait(`(${invoke(state)}).mode===${q(sourceMode)}&&(${invoke(state)}).sourceFocused`, "read-only source owner is focused before trusted caret setup");
    await press("End", "End", 35, 2);
    const settledSource = `(()=>{const s=${invoke(state)};return s.mode===${q(sourceMode)}&&s.sourceFocused&&s.from===s.length&&s.to===s.length&&s.nativeAnchor===s.length&&s.nativeHead===s.length})()`;
    await wait(settledSource, "trusted Ctrl+End establishes actual CM and native EOF before Find");
    await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    await wait(settledSource, "actual source caret remains settled before recording the baseline");
    const trusted = await sample();
    if (value === "preview") {
      await evaluate(invoke(mode, "preview"));
      await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
      await wait(`(()=>{const s=${invoke(state)};return s.mode==="preview"&&s.readingFocused&&s.from===s.length&&s.to===s.length&&__readonlyDocumentControls.owner.view.previewEl.checkVisibility()})()`, "ready visible Reading and hidden source EOF settle before its baseline");
    }
    await evaluate(`(()=>{const p=__readonlyDocumentControls,o=p.owner;p.selection=JSON.stringify(o.cm.state.selection.toJSON());(p.modeSetups??=[]).push({mode:${q(value)},trustedSource:${q({ from: trusted.from, to: trusted.to, length: trusted.length, nativeAnchor: trusted.nativeAnchor, nativeHead: trusted.nativeHead })},selection:p.selection,from:o.cm.state.selection.main.from,to:o.cm.state.selection.main.to,length:o.cm.state.doc.length});return true})()`);
  };
  const headerMenu = async () => { await evaluate(`document.querySelector(${q(heading)}).focus()`); await press("F10", "F10", 121, 8); await wait('Boolean(document.querySelector(\'.menu [data-menu-title="Clear properties"]\'))', "actual read-only Properties heading menu"); };
  const typeMenu = async name => {
    await click(metadata + ` [data-property-name=${q(name)}] [data-property-action="type"]`); await click('.menu [data-menu-title="Property type"]');
    await wait('document.querySelectorAll(".menu").length===2', "actual read-only property type submenu");
    return evaluate('[...document.querySelectorAll(".menu")].at(-1)&&[...[...document.querySelectorAll(".menu")].at(-1).querySelectorAll(".menu-item")].map(item=>({title:item.dataset.menuTitle,disabled:item.disabled,checked:item.getAttribute("aria-checked")}))');
  };
  let stage = "read-only cached owner", motionMedia = false;
  try {
    observations.owner = await evaluate(invoke(begin, { path: READONLY_DOCUMENT_CONTROLS_PATH, source: READONLY_DOCUMENT_CONTROLS_SOURCE, lines: calloutLines }));
    assert.equal(observations.owner.cached, true); assert.equal(observations.owner.readOnly, true); assert.equal(observations.owner.propertiesEnabled, true); assert.equal(observations.owner.nodeIntegration, "undefined"); assert.equal(observations.owner.bom, true);
    assert.equal(observations.owner.counters.api + observations.owner.counters.raw, 0);
    pass("Read-only document controls open one actual cached BOM/CRLF fixture in a fresh owned tab of published WASM, with no renderer Node access or GitHub API/raw fallback.");

    for (const editingMode of ["source", "live-preview"]) {
      stage = editingMode + " independent Find and close caret"; await enterMode(editingMode);
      const barriers = await evaluate(invoke(readonlyBarriers));
      assert.equal(barriers.vaultReadOnly, true); assert.equal(barriers.editableFacet, false); assert.equal(barriers.contentEditable, false); assert.equal(barriers.canReplace, false);
      assert.equal(barriers.filtered, true, "the actual vault transaction filter rejects a non-dispatched source change"); assert.equal(barriers.currentState, true);
      assert.equal(barriers.source, READONLY_DOCUMENT_CONTROLS_SOURCE); assert.equal(barriers.sessionText, READONLY_DOCUMENT_CONTROLS_SOURCE);
      assert.deepEqual(barriers.vaultRefusal, { name: "ReadOnlyVaultError", code: "VAULT_READ_ONLY", operation: "write", path: READONLY_DOCUMENT_CONTROLS_PATH }); invariant(await sample());
      await press("f", "KeyF", 70, 2);
      await wait(`(${invoke(state)}).focused`, "trusted Find focuses the owned read-only query"); compact(await sample()); invariant(await sample());
      await fill(sourceQuery, "alpha"); const first = await count("1 / 3"); observations[editingMode] = { barriers, first }; assert.equal(first.painted.length, 1); assert.equal(first.painted[0].text, "Alpha");
      await searchKey("Enter", "Enter", 13); const second = await count("2 / 3"); observations[editingMode].second = second; assert.ok(second.painted[0].from > first.painted[0].from);
      await press("Enter", "Enter", 13, 8); await count("1 / 3"); await trustedSearchClick(sourcePanel + ' [name="next"]'); const next = await count("2 / 3"); assert.equal(next.focused, true);
      assert.deepEqual(await evaluate('["editor:open-search-replace","editor:replace-next","editor:replace-all"].map(id=>app.commands.executeCommandById(id))'), [false, false, false]);
      assert.equal((await sample()).replaceVisible, false);
      await fill(sourceQuery, literalBackslash); const literal = await count("1 / 1"); assert.equal(literal.painted[0].text, literalBackslash);
      await fill(sourceQuery, "alpha"); const active = (await count("1 / 3")).painted[0]; await press("Escape", "Escape", 27);
      await wait(`!(${invoke(state)}).panel&&(${invoke(state)}).sourceFocused&&(${invoke(state)}).nativeAnchor===${active.from}&&(${invoke(state)}).nativeHead===${active.to}`, "Escape returns native selection and focus to the actual read-only source owner");
      const closed = await sample(); invariant(closed, false); assert.equal(closed.from, active.from); assert.equal(closed.to, active.to); assert.equal(closed.nativeAnchor, active.from); assert.equal(closed.nativeHead, active.to);
      observations[editingMode] = { barriers, first, second, literal, closed }; await capture("document-controls-" + editingMode);
      pass(`${editingMode}: actual non-editable DOM/facet, transaction-filter and VFS barriers refuse source changes and replacement; trusted Find counts and navigates independently, treats backslash-n literally, and Escape returns native selection to the active match without a document/history change.`);
    }

    stage = "Reading Find"; await enterMode("preview");
    await press("f", "KeyF", 70, 2); await wait(`(${invoke(state)}).focused`, "Reading Find query"); compact(await sample(), true);
    await fill(readingQuery, "alpha"); const readingFirst = await count("1 / 3"); assert.equal(readingFirst.readingCount, 3);
    await press("Enter", "Enter", 13); await count("2 / 3"); await press("Escape", "Escape", 27);
    const readingClosed = await sample(); invariant(readingClosed); assert.equal(readingClosed.panel, false); assert.equal(readingClosed.readingFocused, true);
    observations.reading = { readingFirst, readingClosed }; await capture("document-controls-reading-find");
    pass("Reading Find uses the same compact actual toolbar and counts visible note text while retaining the hidden Source caret; Escape closes its own highlights and restores Reading focus in the read-only owner.");

    stage = "read-only Properties chrome"; await enterMode("live-preview"); await wait(`document.querySelector(${q(metadata)})?.checkVisibility()&&document.querySelector(${q(metadata)})?.dataset.propertyCount==="10"`, "ten actual read-only Properties rows");
    const chrome = await properties(); observations.properties = chrome;
    assert.deepEqual(chrome.children, ["metadata-error-container", "metadata-properties-heading", "metadata-content"]); assert.equal(chrome.addDisabled, true);
    assert.ok(chrome.rows.every(row => row.readonly === "true" && row.keyReadonly && !row.typeDisabled));
    assert.match(chrome.rows.find(row => row.name === "native_count").icon, /lucide-binary/); assert.match(chrome.rows.find(row => row.name === "at").icon, /lucide-clock/);
    invariant(await sample()); pass("The actual read-only Properties block retains its original heading/content and type icons; property names are read-only, Add is disabled, and type buttons remain available for inspection.");

    stage = "actual published read-only value controls";
    const textControl = chrome.rows.find(row => row.name === "title");
    assert.equal(textControl.control.tag, "DIV"); assert.equal(textControl.control.editable, "false"); assert.equal(textControl.control.readonly, "true"); assert.equal(textControl.control.multiline, "true"); assert.equal(textControl.control.text, "Browser document controls"); assert.equal(textControl.permanentEdit, 0);
    for (const [name, type] of [["z10", "number"], ["z2", "number"], ["native_count", "number"], ["when", "date"], ["at", "datetime-local"], ["done", "checkbox"]]) {
      const control = chrome.rows.find(row => row.name === name).control; assert.equal(control.tag, "INPUT"); assert.equal(control.type, type); assert.equal(control.disabled, true);
    }
    assert.equal(chrome.rows.find(row => row.name === "z10").control.value, "31"); assert.equal(chrome.rows.find(row => row.name === "native_count").control.step, "any");
    assert.match(chrome.rows.find(row => row.name === "z10").control.className, /\bmetadata-input-number\b/); assert.match(chrome.rows.find(row => row.name === "when").control.className, /\bmod-date\b/); assert.match(chrome.rows.find(row => row.name === "at").control.className, /\bmod-datetime\b/);
    assert.equal(chrome.rows.find(row => row.name === "when").control.max, "9999-12-31"); assert.equal(chrome.rows.find(row => row.name === "at").control.max, "9999-12-31T23:59");
    await click(metadata + ' [data-property-name="title"] [data-property-text]');
    const typingTarget = await evaluate(`(()=>{const control=document.querySelector(${q(metadata + ' [data-property-name="title"] [data-property-text]')});return {focused:control===document.activeElement,connected:control.isConnected,document:control.ownerDocument===document,owner:__readonlyDocumentControls.owner.view.metadataEditor.contentEl.contains(control),editable:control.getAttribute('contenteditable'),readonly:control.getAttribute('aria-readonly')}})()`);
    for (const key of ["focused","connected","document","owner"]) assert.equal(typingTarget[key], true, key + " identifies the original read-only Text target");
    assert.equal(typingTarget.editable, "false"); assert.equal(typingTarget.readonly, "true");
    await command("Input.insertText", { text: "Refused read-only input" });
    assert.equal(await evaluate(`document.querySelector(${q(metadata + ' [data-property-name="title"] [data-property-text]')}).textContent`), "Browser document controls");
    invariant(await sample()); observations.widgetValues = { status: "passed", sourceMutationAttempted: false, nativeCalendarPicker: false, actualPublishedWasm: true, typingTarget, rows: chrome.rows.filter(row => ["title", "z10", "z2", "native_count", "when", "at", "done"].includes(row.name)) };
    await capture("document-controls-property-values");
    pass("Actual published WASM uses the canonical multiline Text surface and typed native Number/Date/DateTime/Checkbox controls; the cached read-only vault disables value edits and rejects renderer typing without changing source, history or cached bytes.");

    stage = "actual published read-only List controls";
    const lists=chrome.rows.filter(row=>['aliases','tags','cssclasses'].includes(row.name));assert.equal(lists.length,3);
    for(const row of lists){
      assert.equal(row.list.tag,'DIV');assert.equal(row.list.tabIndex,-1);assert.equal(row.list.direct,true);assert.equal(row.list.input.tag,'DIV');assert.equal(row.list.input.role,'textbox');
      assert.equal(row.list.input.editable,'false');assert.equal(row.list.input.readonly,'true');assert.equal(row.list.input.tabIndex,0);assert.equal(row.list.input.text,'');
      assert.equal(row.list.permanentButtons,0);assert.equal(row.list.editors,0);assert.ok(row.list.pills.length>0&&row.list.pills.every(pill=>pill.tag==='DIV'&&pill.tabIndex===0&&pill.remove==='true'));
    }
    assert.deepEqual(lists.find(row=>row.name==='aliases').list.pills.map(pill=>pill.text),['First','Second']);
    observations.listControls={status:'passed',actualPublishedWasm:true,rows:lists,attempts:[],physicalClipboard:false,physicalDrag:false,rendererClipboardBoundaryFixture:true,rendererDragBoundaryFixture:true,dragProbe:'unrecognized plain-text transfer refusal; no authenticated source channel'};
    invariant(await sample());pass('Published WASM renders canonical List/tag/alias DIV containers, focusable pills and readonly contenteditable fields without permanent Edit/Apply buttons; remove actions are disabled in the actual cached vault.');
    for(const row of lists){
      const base=metadata+` [data-property-name=${q(row.name)}] .multi-select-container`,input=base+' > [data-property-list-input="add"]',pill=base+' > .multi-select-pill';
      await evaluate(`document.querySelector(${q(pill)}).focus()`);const pillFocuses=[];
      for(const [key,code]of [['Enter',13],['Backspace',8]]){
        const focus=await evaluate(`(()=>{const el=document.querySelector(${q(pill)});return {focused:document.activeElement===el,connected:el.isConnected,document:el.ownerDocument===document,owned:__readonlyDocumentControls.owner.view.metadataEditor.contentEl.contains(el)}})()`);
        assert.deepEqual(focus,{focused:true,connected:true,document:true,owned:true});pillFocuses.push({key,...focus});await press(key,key,code);
      }
      assert.equal(await evaluate(`document.querySelector(${q(base)}).querySelectorAll('[data-property-list-edit]').length`),0);
      await evaluate(`document.querySelector(${q(input)}).focus()`);
      const target=await evaluate(`(()=>{const el=document.querySelector(${q(input)});return {focused:document.activeElement===el,connected:el.isConnected,owned:__readonlyDocumentControls.owner.view.metadataEditor.contentEl.contains(el),editable:el.getAttribute('contenteditable')}})()`);
      assert.deepEqual(target,{focused:true,connected:true,owned:true,editable:'false'});await command('Input.insertText',{text:'Refused list edit'});
      const boundary=await evaluate(`(()=>{const el=document.querySelector(${q(input)}),root=el.parentElement,data=new DataTransfer();data.setData('text/plain','Refused plain item');const paste=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data});el.dispatchEvent(paste);const drop=new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data});root.dispatchEvent(drop);return {pastePrevented:paste.defaultPrevented,dropPrevented:drop.defaultPrevented,text:el.textContent,pills:[...root.querySelectorAll(':scope > .multi-select-pill > .multi-select-pill-content')].map(el=>el.textContent)}})()`);
      assert.equal(boundary.text,'');observations.listControls.attempts.push({name:row.name,pillFocuses,target,boundary});invariant(await sample());
    }
    assert.deepEqual((await properties()).rows.filter(row=>['aliases','tags','cssclasses'].includes(row.name)).map(row=>row.list),lists.map(row=>row.list));
    await capture('document-controls-property-lists');pass('Trusted renderer typing and pill edit/removal keys, explicit renderer paste, and an unrecognized plain-text drop cannot change cached read-only Lists, aliases or tags; the original source, owners, history and cached bytes remain exact. Authenticated source-channel refusal is separately model-tested.');

    stage = "read-only type menus"; const ordinaryTypes = await typeMenu("native_count");
    assert.deepEqual(ordinaryTypes.map(item => item.title), ["Automatic (number)", "Checkbox", "Date", "Date & time", "List", "Number", "Text"]); assert.equal(ordinaryTypes[0].checked, "true"); assert.ok(ordinaryTypes.every(item => item.disabled));
    await capture("document-controls-property-types"); await dismiss(); const reservedTypes = await typeMenu("aliases"); assert.deepEqual(reservedTypes.map(item => item.title), ["Automatic", "Aliases"]); assert.ok(reservedTypes.every(item => item.disabled));
    await dismiss(); invariant(await sample()); observations.propertyTypes = { ordinaryTypes, reservedTypes };
    pass("Read-only type menus expose the canonical original automatic/type order and reserved Aliases choice with every mutation disabled; inspection preserves source, type configuration and history.");

    stage = "read-only row clipboard boundary";
    const clipboard = await evaluate(`(()=>{const row=document.querySelector(${q(metadata + ' [data-property-name="aliases"]')}),result={};row.focus();for(const kind of ["copy","cut","paste"]){const data=new DataTransfer();if(kind==="paste")data.setData("obsidian/properties",JSON.stringify({aliases:["Forbidden cached edit"]}));const event=new ClipboardEvent(kind,{bubbles:true,cancelable:true,clipboardData:data});row.dispatchEvent(event);result[kind]={prevented:event.defaultPrevented,custom:data.getData("obsidian/properties"),text:data.getData("Text")}}return result})()`);
    assert.equal(clipboard.copy.prevented, true); assert.deepEqual(JSON.parse(clipboard.copy.custom), { aliases: ["First", "Second"] });
    assert.ok(clipboard.copy.text.includes("First") && clipboard.copy.text.includes("Second"));
    assert.equal(clipboard.cut.prevented, true); assert.equal(clipboard.cut.custom, ""); assert.equal(clipboard.paste.prevented, true);
    assert.equal(await evaluate(`Boolean(document.querySelector(${q(metadata + ' [data-property-name-draft]')}))`), false);
    observations.rowClipboard = { ...clipboard, physicalClipboard: false, sourceMutationAttempted: false };
    invariant(await sample());
    pass("The genuine cached read-only vault can copy a focused Properties row through bounded ClipboardEvent data, but Cut/Paste are refused before any source write. No inline draft or physical clipboard access is introduced.");

    stage = "deferred display-only Properties sort"; await headerMenu();
    const actions = await evaluate('[...document.querySelectorAll(".menu [data-menu-title]")].map(item=>({title:item.dataset.menuTitle,disabled:item.disabled}))');
    assert.deepEqual(actions, [{ title: "Add property", disabled: true }, { title: "Sort", disabled: false }, { title: "Clear properties", disabled: true }]);
    await click('.menu [data-menu-title="Sort"]'); await click('.menu [data-menu-title="Name (A to Z)"]');
    const sorted = await properties(), names = sorted.rows.map(row => row.name); assert.ok(names.indexOf("z2") < names.indexOf("z10")); assert.notDeepEqual(names, chrome.rows.map(row => row.name));
    invariant(await sample()); observations.propertySort = { actions, names };
    pass("The actual read-only heading menu disables Add and Clear while keeping Sort available; numeric A-to-Z sorting changes only the displayed property rows and leaves the cached YAML order and document history exact.");

    stage = "read-only metadata fold preference"; observations.originalReducedMotion=await evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'); await command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]}); motionMedia=true; await evaluate(invoke(beginMetadataMotion)); await evaluate(`document.querySelector(${q(heading)}).focus()`); await press("ArrowLeft", "ArrowLeft", 37);
    await wait(`(${invoke(propertiesState)}).collapsed&&(${invoke(propertiesState)}).hidden`, "read-only Properties collapse");
    assert.equal(await evaluate(`app.loadLocalStorage("metadata-collapse-v1").records.find(record=>record.path===${q(READONLY_DOCUMENT_CONTROLS_PATH)}).collapsed`), true);
    await enterMode("source"); await enterMode("live-preview"); assert.equal((await properties()).collapsed, true);
    await evaluate(`document.querySelector(${q(heading)}).focus()`); await press("ArrowRight", "ArrowRight", 39); const expanded = await properties(); assert.equal(expanded.hidden, false); assert.equal(expanded.expanded, "true");
    invariant(await sample());
    pass("Trusted Properties arrow keys collapse and expand the real read-only block, retain the fold through Source/Live Preview navigation and write only a per-file local view preference that this scope restores.");
    await wait(`(${invoke(metadataMotionState)}).active===0&&(${invoke(metadataMotionState)}).transient.length===0`,'actual read-only Properties motion releases native animation and transient styles');
    const motion=observations.metadataMotion=await evaluate(invoke(metadataMotionState));assert.equal(motion.sameBody,true);assert.equal(motion.hidden,false);assert.deepEqual(motion.classes,[false,false,false]);
    assert.ok(motion.runs.some(run=>run.easing==='cubic-bezier(0.02, 0.01, 0.47, 1)')&&motion.runs.some(run=>run.easing==='cubic-bezier(0.3, 0.2, 0.5, 1)'));
    assert.ok(motion.runs.every(run=>run.native&&run.connected&&run.duration===100&&run.frames.length===2&&run.frames.some(frame=>frame.minHeight==='0px')&&run.frames.some(frame=>Number.parseFloat(frame.minHeight)>0)));invariant(await sample());
    await capture("document-controls-properties");
    pass('Published WASM uses actual native 100ms Properties box animations with the retained collapse/expand curves, synchronizes all three collapsed classes and final visibility, and releases transient styles without writing cached source.');

    stage = "read-only callout metadata and narrow geometry"; await enterMode("preview");
    await wait(`document.querySelector(${q(owner + ' [data-reading-callout-toggle="' + calloutLines.metadata + '"]')})`, "captured actual read-only callout folds");
    await evaluate('(()=>{const p=__readonlyDocumentControls;p.section=p.owner.view.previewEl.firstElementChild;p.sectionStyle=p.section.getAttribute("style");p.calloutNodes=[...p.section.querySelectorAll(".callout,.callout-title,.callout-content,input[type=checkbox]")];p.section.style.width="320px";p.section.style.maxWidth="320px";p.section.style.marginInline="0"})()');
    await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    observations.palette = await checkCalloutPalette(evaluate);
    const rendered = await callouts(); observations.callouts = rendered;
    assert.equal(rendered.metadata.tag, "DIV"); assert.equal(rendered.nested.tag, "DIV");
    assert.equal(rendered.metadata.type, "browser-custom"); assert.equal(rendered.metadata.metadata, "  web|meta "); assert.equal(rendered.metadata.marker, "+"); assert.equal(rendered.metadata.titleStrong, "Rich"); assert.equal(rendered.metadata.titleCode, "title");
    assert.equal(rendered.metadata.bodyStrong, "body"); assert.equal(rendered.metadata.alias, "Rendered alias"); assert.deepEqual(rendered.metadata.task, { checked: false, disabled: true });
    assert.equal(rendered.fallback.title, "Custom long type"); assert.equal(rendered.empty.tag, "DIV"); assert.equal(rendered.empty.title, "Title without a body"); assert.equal(rendered.empty.bodyCount, 0); assert.equal(rendered.empty.foldCount, 0);
    assert.ok(["quote-glyph", "lucide-quote"].includes(rendered.quote.glyph)); assert.ok(rendered.quote.iconClass?.split(/\s+/).includes("lucide-quote") || rendered.quote.iconUse?.endsWith("#quote"));
    for (const name of ["metadata", "long"]) {
      const entry = rendered[name]; assert.deepEqual(entry.padding, ["12px", "12px", "12px", "24px"]); assert.equal(entry.gap, "4px"); assert.equal(entry.align, "flex-start"); assert.equal(entry.foldPadding, "8px");
      for (const size of [entry.icon.width, entry.icon.height, entry.foldIcon.width, entry.foldIcon.height]) { assert.ok(Math.abs(size - 16) <= .6); }
      assert.ok(Math.abs(entry.icon.y - entry.foldIcon.y) <= .6); assert.ok(Math.abs(entry.fold.x - entry.inner.right - 4) <= .6); assert.ok(entry.titleScroll <= entry.titleWidth + 1); assert.ok(entry.fold.right <= entry.box.right - 11);
    }
    assert.ok(rendered.long.box.width >= 220 && rendered.long.box.width <= 321); assert.ok(rendered.long.inner.height >= parseFloat(rendered.long.lineHeight) * 2 - 1);
    invariant(await sample()); await evaluate(`document.querySelector(${q(owner + ' [data-reading-callout-toggle="' + calloutLines.long + '"]')}).scrollIntoView({block:"center"})`); await capture("document-controls-callouts-narrow");
    pass("Actual cached read-only callouts retain exact metadata, normalized titles, rich body/alias/task nodes, title-only handling and quote alias; a measured narrow section keeps original 12/12/12/24 padding, 4px gap, 16px glyphs and 8px chevron padding without title overflow.");

    stage = "trusted read-only callout folds";
    const summary = owner + ` [data-reading-callout-toggle=${q(String(calloutLines.metadata))}]`;
    await evaluate(`(()=>{const element=document.querySelector(${q(summary)});element.scrollIntoView({block:"center"});element.focus({preventScroll:true})})()`); await press("Enter", "Enter", 13);
    await wait(`(()=>{const c=document.querySelector(${q(summary)}).parentElement;return c.classList.contains("is-collapsed")&&c.classList.contains("is-collapsed")&&c.querySelector('.callout-fold').classList.contains("is-collapsed")&&!c.querySelector('.callout-content').checkVisibility()})()`, "trusted read-only callout collapse and original hooks");
    await press(" ", "Space", 32);
    await wait(`(()=>{const c=document.querySelector(${q(summary)}).parentElement;return !c.classList.contains("is-collapsed")&&!c.classList.contains("is-collapsed")&&!c.querySelector('.callout-fold').classList.contains("is-collapsed")&&c.querySelector('.callout-content').checkVisibility()})()`, "Space reopens the same captured read-only callout");
    await wait(`(()=>{const root=__readonlyDocumentControls.owner.view.previewEl;return [...root.querySelectorAll('.callout-content')].every(body=>!body.getAnimations().length&&!['min-height','height','padding-top','padding-bottom','margin-top','margin-bottom','overflow-y'].some(key=>body.style.getPropertyValue(key)))})()`, "read-only DIV callout transitions release all transient animation styles");
    assert.deepEqual(await evaluate(`app.loadLocalStorage("fold-state-v1").records.find(record=>record.channel==="reading-callouts"&&record.path===${q(READONLY_DOCUMENT_CONTROLS_PATH)}).value`), [calloutLines.nested]);
    assert.equal(await evaluate('__readonlyDocumentControls.calloutNodes.every(node=>__readonlyDocumentControls.owner.view.previewEl.contains(node))'), true); invariant(await sample()); await capture("document-controls-callout-keys");
    pass("Trusted Enter and Space fold the captured read-only callout body and both original collapsed hooks while retaining nested defaults and every rich/task DOM owner; only restorable local fold intent changes.");

    stage = "restored owners, local preferences and cache index"; observations.modeSetups = await evaluate("__readonlyDocumentControls.modeSetups"); observations.restored = await evaluate(invoke(finish));
    for (const name of ["root", "readOnly", "cached", "layout", "active", "recent", "ownedSessionRemoved", "profiles", "configuration", "types", "index", "fixture", "unrelated", "trustedEvents"]) { assert.equal(observations.restored[name], true, name); }
    assert.equal(observations.restored.counters.api + observations.restored.counters.raw, 0);
    pass("Closing only the fixture tab restores original owners, source/session/history, layout, recents and local fold preferences; configuration, cached index text and fixture bytes remain valid with zero API/raw requests. The parent separately hashes every cached blob.");
    assert.equal(checks.length, 16); report.readOnlyDocumentControls.status = "passed";
  } catch (error) {
    report.readOnlyDocumentControls.status = "failed"; report.readOnlyDocumentControls.failure = { stage, error: error.stack ?? String(error) };
    try { report.readOnlyDocumentControls.failure.focusTrace = await evaluate("globalThis.__readonlyDocumentControls?.focusTrace??[]"); } catch { /* Keep the first failure. */ }
    try { report.readOnlyDocumentControls.failure.owner = await sample(); await capture("document-controls-failure"); } catch { /* Keep the first failure. */ }
    throw error;
  } finally {
    if (await evaluate("Boolean(globalThis.__readonlyDocumentControls)").catch(() => false)) {
      try { observations.cleanup = await evaluate(invoke(finish)); }
      catch (error) { report.readOnlyDocumentControls.cleanupError = error.stack ?? String(error); }
    }
    if(motionMedia){
      await command('Emulation.setEmulatedMedia',{features:[]});
      assert.equal(await evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'),observations.originalReducedMotion);
      observations.motionMediaRestored=true;
    }
  }
}
