import assert from "node:assert/strict";
import { mkdir, readFile, writeFile, unlink, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { parseDocument } from "yaml";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const owner = '[data-property-list-owner="controls"]', root = owner + " .metadata-container";
const row = name => root + ` [data-property-name=${q(name)}]`;
const list = name => row(name) + " [data-property-list]";
const add = name => list(name) + ' [data-property-list-input="add"]';
const edit = name => list(name) + ' [data-property-list-input="edit"]';
const pill = (name, index) => list(name) + ` [data-property-list-index=${q(String(index))}]`;
const remove = (name, index) => list(name) + ` [data-property-list-remove=${q(String(index))}]`;

function beginOwned() {
  if (globalThis.__propertyLists) throw Error("List fixture already has an owner");
  const w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  const search = app.core.getEnabledPluginById("global-search"), searchPanel = document.querySelector('[data-discovery-view="search"]'), searchInput = searchPanel?.querySelector('[data-search-query]'), searchTab = document.querySelector('[data-sidebar-view="search"]'), matchCaseInput = searchPanel?.querySelector('[data-search-match-case]');
  if (!search || typeof search.getGlobalSearchQuery !== "function" || !searchPanel?.isConnected || !searchInput || !searchTab || !matchCaseInput) throw Error("The native List fixture requires the actual enabled builtin Search owner");
  const p = globalThis.__propertyLists = { root: app.vault.rootPath, restoreTree: w.snapshotTree(), layout: JSON.stringify(w.getLayout()),
    lastFile: w.lastFile, recent: w.recentFiles.serialize(), types: JSON.stringify(app.metadataTypeManager.document.data),
    foldPreference: app.loadLocalStorage("metadata-collapse-v1"), docks: [w.leftSplit, w.rightSplit].map(dock => ({ dock, collapsed: dock.collapsed, width: dock.width })),
    explorerPreference: { present: w.viewOptions.has("file-explorer-sidebar"), value: structuredClone(w.getViewOptions("file-explorer-sidebar")) },
    vault: app.vault, workspace: w, sidebarOwner: app.sidebars, sidebarPreferred: structuredClone(app.sidebars.preferred),
    sidebarsPreference: { present: w.viewOptions.has("sidebars"), value: w.getViewOptions("sidebars") },
    builtinSearch: { owner: search, panel: searchPanel, input: searchInput, tab: searchTab, document: searchPanel.ownerDocument, parent: searchPanel.parentElement,
      query: search.getGlobalSearchQuery(), matchCaseInput, matchCase: matchCaseInput.checked, preference: { present: w.viewOptions.has("search"), value: w.getViewOptions("search") } },
    sidebarUI: [...document.querySelectorAll('[data-sidebar-view]')].map(tab => { const panel = document.getElementById(tab.getAttribute('aria-controls')); return { tab, panel, parent: panel?.parentElement, hidden: panel?.hidden, selected: tab.getAttribute('aria-selected'), active: tab.classList.contains('is-active') }; }),
    sidebarWrappers: ['left-core-views', 'right-core-views'].map(id => { const node = document.getElementById(id); return { node, hidden: node.hidden }; }),
    abort: new AbortController(), events: [], pointers: [], animations: [], owned: [],
    searchBefore: w.getLeavesOfType("search").map(leaf => ({ leaf, view: leaf.view, state: leaf.view.getState() })),
    existing: w.leaves().filter(leaf => leaf.view.file).map(leaf => { const view = leaf.view, editor = view.editor; return {
      leaf, view, file: view.file, editor, session: view.session, saved: view.session?.document, text: editor?.getValue(),
      cm: editor?.cm, doc: editor?.cm.state.doc, selection: editor?.cm.state.selection,
      undo: editor ? commands.undoDepth(editor.cm.state) : null, redo: editor ? commands.redoDepth(editor.cm.state) : null }; }) };
  p.sourceLeaf = w.getLeaf("tab"); p.owned.push(p.sourceLeaf);
  for (const type of ["mousedown", "mouseup", "click", "dblclick", "keydown", "keyup", "input", "beforeinput", "paste", "dragstart", "dragover", "drop", "dragend"]) {
    document.addEventListener(type, event => {
      if (!event.target.closest?.('[data-property-list-owner="controls"] .metadata-container')) return;
      const control = event.target.closest?.("[data-metadata-input]");
      p.events.push({ event, type, trusted: event.isTrusted, key: event.key ?? null, inputType: event.inputType ?? null,
        name: event.target.closest?.("[data-property-name]")?.dataset.propertyName ?? null, control: control?.tagName ?? null,
        listInput: control?.dataset.propertyListInput ?? null, boundary: p.boundary ?? null });
      if (p.pointer && ["mousedown", "mouseup", "click", "dblclick"].includes(type)) p.pointer.events.push({ type, trusted: event.isTrusted, ownedTarget: event.composedPath().includes(p.pointer.control) });
    }, { capture: true, signal: p.abort.signal });
  }
  return { root: p.root, existing: p.existing.length, sourceLeaf: p.sourceLeaf.id };
}

function builtinSearchReceipt(sourcePath) {
  const p = __propertyLists, s = p.builtinSearch, w = app.workspace;
  if (app.vault !== p.vault || app.vault.rootPath !== p.root || w !== p.workspace || app.sidebars !== p.sidebarOwner
    || app.core.getEnabledPluginById('global-search') !== s.owner || !s.panel.isConnected || s.panel.ownerDocument !== s.document
    || s.panel.parentElement !== s.parent || document.querySelector('[data-discovery-view="search"]') !== s.panel
    || s.panel.querySelector('[data-search-query]') !== s.input || document.querySelector('[data-sidebar-view="search"]') !== s.tab) throw Error('The original builtin Search owner changed');
  const leaves = w.getLeavesOfType('search');
  const result = { query: s.owner.getGlobalSearchQuery(), input: s.input.value, visible: s.panel.checkVisibility(), selected: s.tab.getAttribute('aria-selected') === 'true',
    complete: s.panel.querySelector('[data-search-status]')?.dataset.searchComplete === 'true', completedQuery: s.panel.querySelector('[data-search-status]')?.dataset.completedQuery,
    results: [...s.panel.querySelectorAll('[data-search-file]')].map(node => node.dataset.searchFile),
    sameSearchLeaves: leaves.length === p.searchBefore.length && p.searchBefore.every(old => leaves.includes(old.leaf) && old.leaf.view === old.view && JSON.stringify(old.leaf.view.getState()) === JSON.stringify(old.state)) };
  if (result.query !== 'tag:native/one' || result.input !== result.query || !result.visible || !result.selected || !result.complete || result.completedQuery !== result.query
    || !result.results.includes(sourcePath) || !result.sameSearchLeaves) throw Error('The tag did not open complete owned builtin Search results without replacing a Search leaf');
  return result;
}

function restoreOwnedBuiltinSearchQuery() {
  const p = __propertyLists, s = p.builtinSearch, w = app.workspace, same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  if (app.vault !== p.vault || app.vault.rootPath !== p.root || w !== p.workspace || app.sidebars !== p.sidebarOwner
    || app.core.getEnabledPluginById('global-search') !== s.owner || !s.panel.isConnected || s.panel.ownerDocument !== s.document
    || s.panel.parentElement !== s.parent || document.querySelector('[data-discovery-view="search"]') !== s.panel
    || s.panel.querySelector('[data-search-query]') !== s.input || s.input.ownerDocument !== s.document || document.querySelector('[data-sidebar-view="search"]') !== s.tab) throw Error('Refuse restoring a replaced builtin Search owner');
  const query = s.owner.getGlobalSearchQuery(), search = w.getViewOptions('search'), sidebars = w.getViewOptions('sidebars');
  const expectedSearch = { ...s.preference.value, query: 'tag:native/one', matchCase: s.matchCase, collapsedFiles: [...new Set(s.preference.value.collapsedFiles ?? [])] };
  const expectedSidebars = { ...p.sidebarsPreference.value, ...p.sidebarPreferred, left: 'search' };
  if (query !== s.query && (!p.tagSearchTouched || query !== 'tag:native/one')
    || !same(search, s.preference.value) && (!p.tagSearchTouched || !same(search, expectedSearch))
    || !same(sidebars, p.sidebarsPreference.value) && (!p.tagSearchTouched || !same(sidebars, expectedSidebars))
    || s.panel.querySelector('[data-search-match-case]') !== s.matchCaseInput || s.matchCaseInput.checked !== s.matchCase) throw Error('Refuse overwriting unrelated Search/sidebar changes');
  if (query !== s.query) s.owner.openGlobalSearch(s.query);
  if (s.owner.getGlobalSearchQuery() !== s.query || s.input.value !== s.query) throw Error('The original builtin Search query was not restored');
}

function checkpointState(body, moveCaret) {
  const p = __propertyLists, view = p.sourceLeaf.view, editor = view.editor, commands = app.plugins.modules["@codemirror/commands"];
  const at = editor.getValue().indexOf("The exact list body") + 8;
  if (at < 8 || !editor.getValue().endsWith(body)) throw Error("Missing exact source caret landmark");
  if (moveCaret) { const prefix = editor.getValue().slice(0, at).split("\r\n"); editor.setCursor({ line: prefix.length - 1, ch: prefix.at(-1).length }); }
  p.checkpoint = { view, editor, cm: editor.cm, session: view.session, saved: view.session.document, doc: editor.cm.state.doc,
    file: view.file, selection: editor.cm.state.selection, text: editor.getValue(), mode: view.getEditingMode(),
    bodyOffset: at - (editor.getValue().length - body.length), undo: commands.undoDepth(editor.cm.state), redo: commands.redoDepth(editor.cm.state),
    controlLeaf: p.controlLeaf, controlView: p.controlLeaf.view };
  return { text: p.checkpoint.text, undo: p.checkpoint.undo, redo: p.checkpoint.redo };
}

function sourceProof(expected, body, unchanged) {
  const p = __propertyLists, c = p.checkpoint, view = p.sourceLeaf.view, editor = view.editor, commands = app.plugins.modules["@codemirror/commands"];
  const raw = editor.getValue().length - body.length + c.bodyOffset, prefix = editor.getValue().slice(0, raw).split("\r\n"), at = editor.posToOffset({ line: prefix.length - 1, ch: prefix.at(-1).length });
  const result = { view: view === c.view, file: view.file === c.file, session: view.session === c.session, editor: editor === c.editor, cm: editor.cm === c.cm,
    registered: app.workspace.getLeafById(p.sourceLeaf.id) === p.sourceLeaf && app.workspace.sessions.get(view.file.path) === view.session,
    visibleSource: view.sourceEl.checkVisibility() && editor.cm.dom.isConnected, mode: view.getEditingMode() === c.mode,
    controlOwner: p.controlLeaf === c.controlLeaf && p.controlLeaf.view === c.controlView && app.workspace.getLeafById(p.controlLeaf.id) === p.controlLeaf,
    text: editor.getValue() === expected, bodyCaret: editor.cm.state.selection.main.anchor === at && editor.cm.state.selection.main.head === at,
    exactSelection: editor.cm.state.selection.eq(c.selection), doc: editor.cm.state.doc === c.doc, saved: view.session.document === c.saved,
    undo: commands.undoDepth(editor.cm.state), redo: commands.redoDepth(editor.cm.state) };
  result.passive = !unchanged || result.exactSelection && result.doc && result.saved && result.undo === c.undo && result.redo === c.redo;
  return result;
}

function diagnostics() {
  const p = globalThis.__propertyLists;
  if (!p) return null;
  return { root: app.vault.rootPath, sourceFile: p.sourceLeaf.view.file?.path, source: p.sourceLeaf.view.editor?.getValue(),
    sourceMode: p.sourceLeaf.view.getEditingMode?.(), controlMode: p.mode, controlView: p.controlLeaf?.view.getViewType(),
    focused: document.activeElement?.outerHTML, rows: [...(p.controlLeaf?.view.metadataEditor?.contentEl ?? document.createElement("div")).querySelectorAll(".metadata-property")].map(node => ({ name: node.dataset.propertyName, html: node.outerHTML })),
    events: p.events.map(({ event, ...entry }) => ({ ...entry, preventedAfterDispatch: event.defaultPrevented })), pointers: p.pointers,
    animations: p.animations.map(({ animation, body, ...entry }) => ({ ...entry, active: body.getAnimations().includes(animation), bodyConnected: body.isConnected })),
    error: document.querySelector("#client-errors")?.textContent };
}

function observeMetadataTeardown() {
  const p = __propertyLists, c = p.checkpoint, leaf = p.sourceLeaf, parent = leaf.parent, filePath = c.file.path;
  const container = c.view.metadataEditor.contentEl, heading = container.querySelector(".metadata-properties-heading"), body = p.motionBody;
  const doc = heading?.ownerDocument, win = doc?.defaultView;
  if (p.teardownGesture || !win || doc.activeElement !== heading || !heading.isConnected || !body.isConnected
    || container.querySelector(".metadata-content") !== body || body.getAnimations().length || container.classList.contains("is-collapsed")) throw Error("The original expanded metadata heading is not ready for teardown keys");
  const gesture = p.teardownGesture = { events: [], initialAnimations: p.animations.length, animation: null, before: null };
  const observe = event => {
    if (event.key !== "Enter" && event.key !== "w") return;
    gesture.events.push({ event, type: event.type, key: event.key, code: event.code, trusted: event.isTrusted,
      ctrl: event.ctrlKey, meta: event.metaKey, shift: event.shiftKey, alt: event.altKey, heading: event.target === heading });
    if (event.type !== "keydown" || event.key !== "w" || !event.ctrlKey) return;
    const record = p.animations.at(-1), animation = record?.animation, active = body.getAnimations();
    gesture.animation = record;
    gesture.before = { observedAt: "trusted Ctrl+W window capture before the application document handler", active: active.length,
      exactEffect: p.animations.length === gesture.initialAnimations + 1 && record?.body === body && animation?.effect?.target === body && active.includes(animation),
      duration: animation?.effect?.getTiming().duration, playState: animation?.playState,
      current: app.vault === p.vault && app.vault.rootPath === p.root && app.workspace === p.workspace
        && app.workspace.activeLeaf === leaf && app.workspace.getLeafById(leaf.id) === leaf && leaf.parent === parent
        && c.file.path === filePath && app.vault.getFileByPath(filePath) === c.file
        && leaf.view === c.view && c.view.file === c.file && c.view.session === c.session && c.view.editor === c.editor && c.editor.cm === c.cm
        && c.view.metadataEditor.contentEl === container && container.querySelector(".metadata-properties-heading") === heading
        && container.querySelector(".metadata-content") === body && doc.activeElement === heading && heading.isConnected && body.isConnected,
      collapsed: container.classList.contains("is-collapsed"), text: c.editor.getValue(), doc: c.editor.cm.state.doc === c.doc,
      selection: c.editor.cm.state.selection.eq(c.selection) };
  };
  // Window capture precedes DesktopUI's document-capture shortcut handler.
  for (const type of ["keydown", "keyup"]) win.addEventListener(type, observe, { capture: true, signal: p.abort.signal });
}

function metadataTeardownReceipt() {
  const p = __propertyLists, gesture = p.teardownGesture;
  return { before: gesture.before, exactLastEffect: gesture.animation === p.animations.at(-1),
    events: gesture.events.map(({ event, ...record }) => ({ ...record, preventedAfterDispatch: event.defaultPrevented })) };
}

async function queueMetadataTeardown(command) {
  const keys = [
    { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, modifiers: 0 },
    { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, modifiers: 0 },
    { type: "rawKeyDown", key: "w", code: "KeyW", windowsVirtualKeyCode: 87, modifiers: 2 },
    { type: "keyUp", key: "w", code: "KeyW", windowsVirtualKeyCode: 87, modifiers: 2 },
  ];
  const pending = [];
  try {
    // Queue all four real CDP events before awaiting any host response.
    for (const params of keys) pending.push(command("Input.dispatchKeyEvent", params));
  } catch (error) { await Promise.allSettled(pending); throw error; }
  const results = await Promise.allSettled(pending), errors = results.filter(result => result.status === "rejected").map(result => result.reason);
  if (errors.length) throw new AggregateError(errors, "Queued metadata teardown keys failed");
  return { boundary: "four ordered CDP dispatches queued without intervening host roundtrips", commands: keys };
}

function metadataMotionState() {
  const p = __propertyLists, container = p.sourceLeaf.view.metadataEditor.contentEl, heading = container.querySelector(".metadata-properties-heading"), icon = heading.querySelector(".collapse-indicator"), body = container.querySelector(".metadata-content");
  return { collapsed: [container, heading, icon].map(node => node.classList.contains("is-collapsed")), expanded: heading.getAttribute("aria-expanded"),
    hidden: body.hidden, visible: body.checkVisibility(), active: body.getAnimations().length,
    style: Object.fromEntries(p.motionProperties.map(name => [name, [body.style.getPropertyValue(name), body.style.getPropertyPriority(name)]])),
    rowsDisplayed: [...body.querySelectorAll(".metadata-property")].map(row => getComputedStyle(row).display),
    animations: p.animations.map(({ animation, body, ...record }) => record) };
}

function rendererSourceDrop(sourceSelector, targetSelector, kind) {
  const p = __propertyLists, source = p.dragLeaf.view.containerEl.querySelector(sourceSelector), target = document.querySelector(targetSelector);
  if (!source?.isConnected || !source.checkVisibility() || !source.draggable || source.dataset.propertyNoteDragSource !== kind
    || !target?.isConnected || !target.checkVisibility() || !p.controlLeaf.view.containerEl.contains(target)) throw Error("The actual drag source or List target is not its visible original");
  const transfer = new DataTransfer(), receipt = { kind, sourceTag: source.tagName, sourceView: p.dragLeaf.view.getViewType(), sourceMarker: source.dataset.propertyNoteDragSource,
    physicalDrag: false, trustedNativeDrag: false, rendererBoundary: true };
  const make = type => new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer });
  p.boundary = "list-source-drag";
  try {
    const start = make("dragstart"); source.dispatchEvent(start);
    const token = transfer.getData("application/x-slopsidian-property-note-drag");
    receipt.start = { trusted: start.isTrusted, prevented: start.defaultPrevented, types: [...transfer.types], opaqueToken: Boolean(token) && token.length <= 128 && !/[\\/\r\n]/.test(token) };
    if (start.defaultPrevented || !receipt.start.opaqueToken) throw Error("The real source did not publish its bounded opaque drag channel");
    const over = make("dragover"); target.dispatchEvent(over); receipt.over = { trusted: over.isTrusted, prevented: over.defaultPrevented };
    const drop = make("drop"); target.dispatchEvent(drop); receipt.drop = { trusted: drop.isTrusted, prevented: drop.defaultPrevented };
    return receipt;
  } finally {
    const end = make("dragend"); source.dispatchEvent(end); receipt.end = { trusted: end.isTrusted, prevented: end.defaultPrevented }; p.boundary = null;
  }
}

/** Real renderer controls; clipboard/drag boundaries are explicitly local and never use OS facilities. */
export async function checkPropertyListControls(tools) {
  const { directory, evaluate, command, press, wait, capture, report } = tools;
  const folder = "Property lists", path = folder + "/Values.md", target = folder + "/Target.md", known = folder + "/Known.md", dragSource = folder + "/Drag source.md";
  const body = "# Lists source λ\r\n\r\nThe exact list body 😀 and every final CRLF stay unchanged.\r\n\r\n[[Property lists/Target#Destination|Owned body link]]\r\n";
  const original = "\ufeff" + ["---", 'title: "List fixture λ"', 'list_items: ["First value λ", "Second value"] # retain list token', "list_empty: []",
    'list_scalar: "Scalar retained λ"', "list_multiline:", "  - |-", "    First line", "    Second line",
    'list_links: ["[[Property lists/Target#Destination|Shown target]]"]', 'aliases: ["First alias", "Second alias"]', 'tags: ["#native/one", "native/two"]',
    "unrelated: 9007199254740993 # retain exact unsafe integer", "---", ""].join("\r\n") + body;
  const targetBytes = "\ufeff# Destination\r\n\r\nAn owned target for List links and drag channels.\r\n";
  const knownBytes = "\ufeff---\r\nlist_items: [Known completion]\r\ntags: [native/known, parent/child/leaf]\r\n---\r\n# Known\r\n";
  const dragSourceBytes = "\ufeff# Drag source\r\n\r\n[[Property lists/Target#Destination]]\r\n";
  const types = Object.fromEntries(["list_items", "list_empty", "list_scalar", "list_multiline", "list_links"].map(name => [name, "multitext"]));
  const optional = name => readFile(join(directory, ".obsidian", name)).catch(error => { if (error.code !== "ENOENT") throw error; return null; });
  const initialTypes = await optional("types.json"), initialBookmarks = await optional("bookmarks.json"), initialCore = await optional("core-plugins.json"), checks = [], observations = { edits: [], contexts: [] }, files = [];
  let bookmarkFixture = false;
  let begun = false, created = false, failure = null, stage = "fixture";
  const pass = message => { checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  const source = () => evaluate("__propertyLists.sourceLeaf.view.editor.getValue()");
  const settle = async () => { await wait('!app.core.busy&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading)', "owned List source queue is idle"); await evaluate("app.saveAll()"); };
  const pointFor = selector => evaluate(`(async()=>{const p=__propertyLists;let prior=null,stable=0;const samples=[];for(let frame=0;frame<120;frame++){const control=document.querySelector(${q(selector)}),view=p.controlLeaf.view;if(!control||!view.containerEl.contains(control)||view.file?.path!==${q(path)})throw Error("List pointer lost its exact owner");if(!frame)control.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});await new Promise(requestAnimationFrame);const r=control.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y),scroll=[];for(let n=control.parentElement;n;n=n.parentElement)scroll.push([n.scrollTop,n.scrollLeft]);const shape=JSON.stringify([r.left,r.top,r.width,r.height,scroll]),reachable=control.checkVisibility()&&!control.disabled&&r.width>0&&r.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&(hit===control||control.contains(hit));stable=reachable&&shape===prior?stable+1:reachable?1:0;prior=shape;samples.push({frame,stable,reachable,box:r.toJSON(),hit:hit?.tagName});if(samples.length>8)samples.shift();if(stable>=3){p.pointer={control,selector:${q(selector)},samples,events:[]};return{x,y}}}throw Error("List target never reached stable unobscured geometry")})()`);
  const releasePoint = selector => evaluate(`(async()=>{const p=__propertyLists,pointer=p.pointer,c=pointer.control,o=pointer.owner;let prior=null,stable=0;const samples=[];for(let frame=0;frame<120;frame++){if(p.pointer!==pointer||c!==document.querySelector(${q(selector)})||!c.isConnected||!o||p.controlLeaf!==o.leaf||o.leaf.view!==o.view||app.workspace.getLeafById(o.leaf.id)!==o.leaf||o.leaf.parent!==o.parent||o.leaf.getRoot()!==o.root||o.view.file!==o.file||o.file.path!==${q(path)}||!o.view.containerEl.contains(c))throw Error("The original List press owner was replaced before release");await new Promise(requestAnimationFrame);const r=c.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y),scroll=[];for(let n=c.parentElement;n;n=n.parentElement)scroll.push([n.scrollTop,n.scrollLeft]);const shape=JSON.stringify([r.left,r.top,r.width,r.height,scroll]),idle=!app.core.busy&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading),reachable=idle&&c.checkVisibility()&&!c.disabled&&r.width>0&&r.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&(hit===c||c.contains(hit));stable=reachable&&shape===prior?stable+1:reachable?1:0;prior=shape;samples.push({frame,stable,reachable,idle,box:r.toJSON(),hit:hit?.tagName});if(samples.length>8)samples.shift();if(stable>=3){pointer.releaseSamples=samples;return{x,y}}}throw Error("The original pressed List control never stabilized for its release")})()`);
  const click = async (selector, modifiers = 0, clicks = 1) => {
    let point = await pointFor(selector); await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...point, modifiers });
    await evaluate(`(()=>{const p=__propertyLists,c=p.pointer.control,r=c.getBoundingClientRect(),hit=document.elementFromPoint(${point.x},${point.y}),leaf=p.controlLeaf,view=leaf.view;if(c!==document.querySelector(${q(selector)})||!c.isConnected||!(hit===c||c.contains(hit))||Math.abs(r.left+r.width/2-${point.x})>.25||Math.abs(r.top+r.height/2-${point.y})>.25)throw Error("List target moved before the trusted press");p.pointer.owner={leaf,view,file:view.file,parent:leaf.parent,root:leaf.getRoot()};p.pointer.releases=[]})()`);
    for (let count = 1; count <= clicks; count++) {
      await command("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", buttons: 1, clickCount: count, modifiers });
      // Native focus/blur may settle a previous draft and move this same control.
      // Keep the one original press; never follow a replacement or retry it.
      const released = await releasePoint(selector);
      if (released.x !== point.x || released.y !== point.y) { await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...released, button: "left", buttons: 1, modifiers }); }
      await evaluate(`(()=>{const p=__propertyLists,c=p.pointer.control,o=p.pointer.owner,r=c.getBoundingClientRect(),hit=document.elementFromPoint(${released.x},${released.y});if(c!==document.querySelector(${q(selector)})||!c.isConnected||p.controlLeaf!==o.leaf||o.leaf.view!==o.view||app.workspace.getLeafById(o.leaf.id)!==o.leaf||o.leaf.parent!==o.parent||o.leaf.getRoot()!==o.root||o.view.file!==o.file||!o.view.containerEl.contains(c)||!(hit===c||c.contains(hit))||Math.abs(r.left+r.width/2-${released.x})>.25||Math.abs(r.top+r.height/2-${released.y})>.25)throw Error("The original List target moved after held-pointer stabilization");p.pointer.releases.push({clickCount:${count},pressedAt:${q(point)},releasedAt:${q(released)},moved:${q(released.x !== point.x || released.y !== point.y)},samples:p.pointer.releaseSamples})})()`);
      await command("Input.dispatchMouseEvent", { type: "mouseReleased", ...released, button: "left", buttons: 0, clickCount: count, modifiers });
      point = released;
    }
    await evaluate('(()=>{const p=__propertyLists;p.pointers.push({selector:p.pointer.selector,samples:p.pointer.samples,releases:p.pointer.releases,events:p.pointer.events});p.pointer=null})()');
  };
  const fill = async (selector, text) => { await click(selector); await wait(`document.activeElement===document.querySelector(${q(selector)})`, "the original List field owns trusted typing"); await press("a", "KeyA", 65, 2); if (text) await command("Input.insertText", { text }); else if (await evaluate(`Boolean(document.querySelector(${q(selector)}).textContent)`)) await press("Backspace", "Backspace", 8); };
  const focused = selector => wait(`document.activeElement===document.querySelector(${q(selector)})`, "the expected original/fresh List control owns focus");
  const checkpoint = async (moveCaret = true) => { await settle(); return evaluate(invoke(checkpointState, body, moveCaret)); };
  const assertOwner = async (expected, passive = false, restored = false) => {
    const proof = await evaluate(invoke(sourceProof, expected, body, passive));
    for (const key of ["view", "file", "session", "editor", "cm", "registered", "visibleSource", "mode", "controlOwner", "text", "bodyCaret", "passive"]) assert.equal(proof[key], true, key);
    if (restored) assert.equal(proof.exactSelection, true, "shared Undo restores the exact source caret"); return proof;
  };
  const unchanged = async () => { const expected = await evaluate("__propertyLists.checkpoint.text"); await assertOwner(expected, true); assert.equal(await readFile(join(directory, path), "utf8"), "\ufeff" + expected); };
  const maskProperty = (text, name) => {
    const start = text.indexOf("\r\n") + 2, end = text.indexOf("\r\n---\r\n", start), document = parseDocument(text.slice(start, end), { keepSourceTokens: true });
    assert.deepEqual(document.errors, []); const pairs = document.contents.items.filter(pair => pair.key?.value === name); assert.equal(pairs.length, 1);
    const pair = pairs[0], from = start + pair.key.range[0], to = Math.max(text.indexOf("\r\n", from) + 2, start + (pair.value?.range?.[2] ?? pair.key.range[2]));
    assert.ok(from >= start && to <= end + 2 && to > from); return text.slice(0, from) + "# owned property omitted\r\n" + text.slice(to);
  };
  const values = (name, expected) => wait(`JSON.stringify(app.properties.values(__propertyLists.sourceLeaf.view.file)[${q(name)}])===${q(JSON.stringify(expected))}`, "actual List value " + name);
  const undoEdit = async (before, name, expected, focusSelector) => {
    await values(name, expected); await settle(); if (focusSelector) await focused(focusSelector);
    const changed = await source(); assert.notEqual(changed, before.text); assert.ok(changed.endsWith(body));
    assert.equal(changed.replaceAll("\r\n", "").includes("\n"), false); assert.equal(maskProperty(changed, name), maskProperty(before.text, name));
    assert.ok(changed.includes("9007199254740993 # retain exact unsafe integer\r\n")); if (name === "list_items") assert.ok(changed.includes("# retain list token\r\n"));
    const acceptedOwner = await assertOwner(changed); assert.equal(acceptedOwner.undo, before.undo + 1); assert.equal(await readFile(join(directory, path), "utf8"), "\ufeff" + changed);
    await evaluate("__propertyLists.sourceLeaf.view.editor.undo()"); await wait(`__propertyLists.sourceLeaf.view.editor.getValue()===${q(before.text)}`, "one shared source Undo restores exact original List bytes");
    await settle(); const undoOwner = await assertOwner(before.text, false, true); assert.equal(await readFile(join(directory, path), "utf8"), "\ufeff" + before.text);
    assert.equal(undoOwner.undo, before.undo);
    assert.equal(await readFile(join(directory, target), "utf8"), targetBytes); assert.equal(await readFile(join(directory, known), "utf8"), knownBytes);
    assert.equal(await readFile(join(directory, dragSource), "utf8"), dragSourceBytes);
    observations.edits.push({ context: await evaluate("__propertyLists.mode"), name, expected, acceptedOwner, undoOwner, exactUnrelatedBytes: true, physicalBomCrlf: true });
  };
  const enterEdit = async (name, index = 0, double = false) => { await click(pill(name, index), 0, double ? 2 : 1); if (!double) await press("Enter", "Enter", 13); await focused(edit(name)); };
  const cancelAdd = async name => {
    const selector = add(name);
    if (await evaluate(`document.querySelector(${q(selector)}).getAttribute('aria-expanded')==='true'`)) {
      await press("Escape", "Escape", 27); await wait(`document.querySelector(${q(selector)}).getAttribute('aria-expanded')!=='true'`, "Escape dismisses its original completion layer");
    }
    await press("Escape", "Escape", 27); await focused(row(name));
  };
  const setContext = async mode => {
    await evaluate(`(async()=>{const p=__propertyLists,w=app.workspace;for(const leaf of p.owned)if(leaf.view.containerEl.dataset.propertyListOwner==='controls')delete leaf.view.containerEl.dataset.propertyListOwner;if(${q(mode)}==="inline"){p.sourceLeaf.view.setEditingMode("live-preview",false);p.controlLeaf=p.sourceLeaf}else{p.sourceLeaf.view.setEditingMode("source",false);if(!p.paneLeaf){w.setActiveLeaf(p.sourceLeaf,{focus:false});p.paneLeaf=w.getLeaf("split","vertical");p.owned.push(p.paneLeaf);await p.paneLeaf.setViewState({type:"file-properties",state:{file:${q(path)},followActiveFile:false},active:true})}p.controlLeaf=p.paneLeaf}p.mode=${q(mode)};w.setActiveLeaf(p.controlLeaf,{focus:false});p.controlLeaf.view.containerEl.dataset.propertyListOwner="controls"})()`);
    await wait(`document.querySelector(${q(root)})?.dataset.propertyCount==="9"&&__propertyLists.sourceLeaf.view.sourceEl.checkVisibility()`, "visible original source and nine actual " + mode + " rows");
    if (mode === "pane") assert.equal(await evaluate('__propertyLists.paneLeaf.session===null&&!__propertyLists.paneLeaf.view.containerEl.querySelector(".cm-editor")&&__propertyLists.paneLeaf.view.file===__propertyLists.sourceLeaf.view.file'), true);
  };
  report.propertyListControls = { status: "running", scope: "actual native in-file and standalone File properties", path, physicalClipboard: false, physicalDrag: false,
    rendererClipboardBoundaryFixture: true, trustedNativeDrag: false, rendererDragBoundaryFixture: true, checks, observations };
  try {
    await mkdir(join(directory, folder)); created = true;
    for (const [name, bytes] of [[path, original], [target, targetBytes], [known, knownBytes], [dragSource, dragSourceBytes]]) { await writeFile(join(directory, name), bytes, { flag: "wx" }); files.push(name); }
    await settle(); observations.owner = await evaluate(invoke(beginOwned)); begun = true;
    await evaluate(`(async()=>{await app.vault.refresh();await app.metadataCache.refresh();for(const [name,type]of Object.entries(${q(types)}))await app.metadataTypeManager.setType(name,type);await __propertyLists.sourceLeaf.openFile(app.vault.getFileByPath(${q(path)}))})()`);
    for (const context of ["inline", "pane"]) {
      stage = context + " original structure"; await setContext(context); await checkpoint();
      const structure = await evaluate(`(()=>{const r=document.querySelector(${q(root)});return [...r.querySelectorAll('[data-property-list]')].map(list=>({name:list.closest('[data-property-name]').dataset.propertyName,tag:list.tagName,separate:list.parentElement.classList.contains('metadata-property-value'),add:[...list.querySelectorAll('[data-property-list-input=add]')].map(e=>({tag:e.tagName,editable:e.getAttribute('contenteditable'),text:e.hasAttribute('data-property-text'),metadata:e.hasAttribute('data-metadata-input')})),pills:[...list.querySelectorAll('[data-property-list-index]')].map(e=>({tag:e.tagName,tabIndex:e.tabIndex})),removes:[...list.querySelectorAll('[data-property-list-remove]')].map(e=>e.tagName)}))})()`);
      assert.equal(structure.length, 7); for (const entry of structure) { assert.equal(entry.tag, "DIV"); assert.equal(entry.separate, true); assert.deepEqual(entry.add, [{ tag: "DIV", editable: "true", text: true, metadata: true }]); assert.ok(entry.pills.every(pill => pill.tag === "DIV" && pill.tabIndex === 0)); assert.ok(entry.removes.every(tag => tag === "DIV")); }
      observations.contexts.push({ context, structure }); await unchanged(); await capture?.("property-lists-" + context + "-structure");
      pass("Actual " + context + " List, Aliases and Tags use separate owned List containers, real CE fields, tabbable DIV pills and remove affordances; File properties shares the visible source without a hidden editor.");

      stage = context + " passive and cancellation";
      await enterEdit("list_items"); await fill(edit("list_items"), "Cancelled draft"); await press("Escape", "Escape", 27); await focused(pill("list_items", 0));
      await enterEdit("list_items", 0, true); await press("Enter", "Enter", 13); await focused(pill("list_items", 0));
      await enterEdit("list_items"); await fill(edit("list_items"), ""); await click(add("list_empty")); await wait(`!document.querySelector(${q(edit("list_items"))})`, "empty blur restores the original pill");
      await fill(add("list_empty"), "Cancelled addition"); await press("Escape", "Escape", 27); await focused(row("list_empty")); await unchanged();
      pass("Actual " + context + " pill Enter/double-click editing, no-op Enter, Escape and empty blur preserve exact source/caret/history while returning to the original pill or row.");

      stage = context + " ordinary edits";
      let before = await checkpoint(); await enterEdit("list_items"); await fill(edit("list_items"), "Edited value λ"); await press("Enter", "Enter", 13); await undoEdit(before, "list_items", ["Edited value λ", "Second value"], pill("list_items", 0));
      before = await checkpoint(); await enterEdit("list_items"); await fill(edit("list_items"), "Blurred value λ"); await click(add("list_empty")); await undoEdit(before, "list_items", ["Blurred value λ", "Second value"]);
      before = await checkpoint(); await fill(add("list_items"), "First value λ"); await press("Enter", "Enter", 13); await undoEdit(before, "list_items", ["First value λ", "Second value", "First value λ"], add("list_items"));
      before = await checkpoint(); await fill(add("list_empty"), "One, spaced; value λ"); await press("Enter", "Enter", 13); await undoEdit(before, "list_empty", ["One, spaced; value λ"], add("list_empty"));
      before = await checkpoint(); await fill(add("list_empty"), "Added on blur λ"); await click(add("list_items")); await undoEdit(before, "list_empty", ["Added on blur λ"]);
      before = await checkpoint(); await fill(add("list_scalar"), "Second scalar"); await press("Enter", "Enter", 13); await undoEdit(before, "list_scalar", ["Scalar retained λ", "Second scalar"], add("list_scalar"));
      pass("Actual " + context + " List edits and blur commit once, allow ordinary duplicates, keep commas/spaces/semicolons in one value and safely promote a scalar; every edit has exact one-step source Undo and unrelated-byte/caret ownership proofs.");

      stage = context + " keyboard and remove";
      await checkpoint(); await click(add("list_items")); await press("Backspace", "Backspace", 8); await focused(pill("list_items", 1)); await press("ArrowLeft", "ArrowLeft", 37); await focused(pill("list_items", 0));
      await press("ArrowRight", "ArrowRight", 39); await focused(pill("list_items", 1)); await press("ArrowRight", "ArrowRight", 39); await focused(add("list_items")); await press("ArrowLeft", "ArrowLeft", 37); await focused(pill("list_items", 1)); await unchanged();
      before = await checkpoint(); await press("Backspace", "Backspace", 8); await undoEdit(before, "list_items", ["First value λ"], pill("list_items", 0));
      before = await checkpoint(); await click(remove("list_items", 0)); await undoEdit(before, "list_items", ["Second value"]);
      pass("Actual " + context + " empty-field Left/Backspace, pill arrows and pill/remove Backspace keep native focus in the intended list; removals retain exact shared Undo.");

      stage = context + " reserved Aliases and Tags";
      before = await checkpoint(); await fill(add("aliases"), "  New alias λ  "); await press("Enter", "Enter", 13); await undoEdit(before, "aliases", ["First alias", "Second alias", "New alias λ"], add("aliases"));
      await checkpoint(); await fill(add("aliases"), "First alias"); await press("Enter", "Enter", 13); await unchanged(); await cancelAdd("aliases"); await unchanged();
      before = await checkpoint(); await fill(add("tags"), "#native/new"); await press("Enter", "Enter", 13); await undoEdit(before, "tags", ["#native/one", "native/two", "#native/new"], add("tags"));
      await checkpoint(); await fill(add("tags"), "native/one"); await press("Enter", "Enter", 13); await unchanged();
      await fill(add("tags"), "two words"); await press("Enter", "Enter", 13); await wait(`Boolean(document.querySelector(${q(row("tags") + " .metadata-property-error")}).textContent)`, "invalid native tag is refused"); await focused(add("tags")); await cancelAdd("tags"); await unchanged();
      pass("Actual " + context + " Aliases trim only new candidates and reject exact duplicates; Tags validate without splitting, preserve a new leading # and deduplicate one optional # without source/history changes on refusal.");

      stage = context + " actual tag path completion";
      before = await checkpoint(); await fill(add("tags"), "#par");
      const suggestion = await evaluate(`(()=>{const input=document.querySelector(${q(add("tags"))}),popup=document.getElementById(input.getAttribute('aria-controls'));return{focused:input===document.activeElement,owned:popup?.parentElement===input.ownerDocument.body,role:popup?.getAttribute('role'),visible:popup?.checkVisibility(),choices:[...popup?.querySelectorAll('[data-property-tag-choice]')??[]].map(item=>item.dataset.propertyTagChoice)}})()`);
      for (const key of ["focused", "owned", "visible"]) assert.equal(suggestion[key], true, key); assert.equal(suggestion.role, "listbox"); assert.ok(suggestion.choices.includes("#parent/child/leaf")); assert.ok(suggestion.choices.includes("#parent"), "the real tag catalog retains synthesized parent candidates");
      const selections = [];
      const chooseDescendant = async phase => {
        const arrows = [];
        for (let step = 0; step < 101; step++) {
          const state = await evaluate(`(()=>{const input=document.querySelector(${q(add("tags"))}),popup=document.getElementById(input.getAttribute('aria-controls'));return{focused:input===document.activeElement,owned:__propertyLists.controlLeaf.view.containerEl.contains(input)&&popup?.parentElement===input.ownerDocument.body,visible:popup?.checkVisibility(),expanded:input.getAttribute('aria-expanded'),active:input.getAttribute('aria-activedescendant'),choices:[...popup?.querySelectorAll('[data-property-tag-choice]')??[]].map(item=>({value:item.dataset.propertyTagChoice,id:item.id,selected:item.getAttribute('aria-selected')==='true'}))}})()`);
          for (const key of ["focused", "owned", "visible"]) assert.equal(state[key], true, phase + ": " + key); assert.equal(state.expanded, "true");
          const targetIndex = state.choices.findIndex(choice => choice.value === "#parent/child/leaf"), selectedIndex = state.choices.findIndex(choice => choice.selected);
          assert.ok(targetIndex >= 0, "the actual descendant remains in the unfiltered tag catalog");
          if (selectedIndex === targetIndex && arrows.length) { assert.equal(state.active, state.choices[targetIndex].id); selections.push({ phase, arrows, state }); await unchanged(); return; }
          const down = selectedIndex < targetIndex || selectedIndex === targetIndex && targetIndex === 0;
          assert.ok(state.choices.length > 1 || selectedIndex !== targetIndex, "this path-prefix fixture exposes both parent and descendant candidates for trusted navigation");
          await press(down ? "ArrowDown" : "ArrowUp", down ? "ArrowDown" : "ArrowUp", down ? 40 : 38); arrows.push(down ? "ArrowDown" : "ArrowUp");
        }
        throw Error("Trusted tag navigation never selected its exact descendant");
      };
      await chooseDescendant("first path level"); await press("Tab", "Tab", 9); await wait(`document.querySelector(${q(add("tags"))}).textContent==='#parent/'`, "Tab completes exactly the next tag path segment"); await unchanged();
      await chooseDescendant("second path level"); await press("Tab", "Tab", 9); await wait(`document.querySelector(${q(add("tags"))}).textContent==='#parent/child/'`, "the next Tab completes the following tag segment"); await unchanged();
      await press("Enter", "Enter", 13); await undoEdit(before, "tags", ["#native/one", "native/two", "#parent/child/leaf"], add("tags"));
      (observations.tagCompletions ??= []).push({ context, ...suggestion, selections });
      pass("Actual " + context + " tag completion is owned by the focused CE field's real body-mounted listbox; successive trusted Tab presses fill path levels without a source edit, and Enter accepts the full stored tag in one shared Undo.");

      stage = context + " one-value plain paste";
      before = await checkpoint(); await click(add("list_empty"));
      const pasted = "<b>plain</b>, semi; literal\nNext λ";
      const receipt = await evaluate(`(()=>{const p=__propertyLists,input=document.querySelector(${q(add("list_empty"))});if(input!==document.activeElement)throw Error("Paste lost its List owner");const data=new DataTransfer();data.setData('text/plain',${q(pasted)});data.setData('text/html','<b>rich</b><i>ignored</i>');const event=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data});p.boundary='list-plaintext-paste';try{input.dispatchEvent(event)}finally{p.boundary=null}return{prevented:event.defaultPrevented,trusted:event.isTrusted,richNodes:input.querySelectorAll('b,i,img,script').length,raw:input.textContent}})()`);
      assert.equal(receipt.prevented, true); assert.equal(receipt.trusted, false); assert.equal(receipt.richNodes, 0); assert.equal(await source(), before.text);
      await command("Input.insertText", { text: " after" }); await press("Enter", "Enter", 13); await undoEdit(before, "list_empty", [pasted + " after"], add("list_empty"));
      (observations.paste ??= []).push({ context, ...receipt });
      pass("Actual " + context + " bounded plain-text paste preserves literal HTML, delimiters and newline as one List value plus the live subsequent typing position; no OS clipboard is touched.");

      stage = context + " explicit multiline extension";
      before = await checkpoint(); await click(list("list_multiline") + ' button[data-property-edit-value="0"]');
      const multiline = row("list_multiline") + " textarea[data-property-multiline-input]"; await focused(multiline); await click(multiline); await press("a", "KeyA", 65, 2); await command("Input.insertText", { text: "First line\nChanged tail λ" });
      assert.equal(await source(), before.text); await click(row("list_multiline") + " [data-property-multiline-apply]"); await undoEdit(before, "list_multiline", ["First line\nChanged tail λ"]);
      pass("Actual " + context + " authored multiline List items retain their explicit textarea/Apply extension independently of ordinary pill editing, with exact original scalar spelling restored by shared Undo.");
    }

    stage = "stale List draft and type guard";
    const staleSetupStep = async (label, action) => {
      stage = "stale List draft and type guard: " + label;
      const started = Date.now(), receipt = { label, startedAt: new Date(started).toISOString(), status: "running" };
      (observations.staleSetup ??= []).push(receipt); console.log("STAGE property-list-stale-setup START " + JSON.stringify(receipt));
      try { const value = await action(); receipt.status = "passed"; return value; }
      catch (error) { receipt.status = "failed"; receipt.error = String(error?.stack ?? error); throw error; }
      finally { receipt.completedAt = new Date().toISOString(); receipt.elapsedMs = Date.now() - started; console.log("STAGE property-list-stale-setup DONE " + JSON.stringify(receipt)); }
    };
    await staleSetupStep("pane context", () => setContext("pane"));
    await staleSetupStep("source checkpoint", () => checkpoint());
    await staleSetupStep("open List edit", () => enterEdit("list_items"));
    await staleSetupStep("fill obsolete draft", () => fill(edit("list_items"), "Held obsolete draft"));
    await staleSetupStep("exact source edit", () => evaluate(`(()=>{const e=__propertyLists.sourceLeaf.view.editor,text=e.getValue(),at=text.indexOf('First value λ');e.replaceExpected(text,at,at+'First value λ'.length,'External value λ','input')})()`));
    await staleSetupStep("save all source sessions", () => evaluate("app.saveAll()"));
    await staleSetupStep("refresh acknowledged metadata", () => evaluate("app.metadataCache.refresh()"));
    stage = "stale List draft and type guard";
    const external = await staleSetupStep("read changed source", source);
    await staleSetupStep("acknowledged source checkpoint", () => checkpoint(false));
    await focused(edit("list_items"));
    await staleSetupStep("trusted stale Enter", () => press("Enter", "Enter", 13));
    await wait(`Boolean(document.querySelector(${q(row("list_items") + " .metadata-property-error")}).textContent)`, "a held List draft refuses the newer source value"); await focused(edit("list_items")); await unchanged();
    await press("Escape", "Escape", 27); await wait(`document.querySelector(${q(pill("list_items", 0))})?.textContent.includes('External value λ')`, "Escape consumes the obsolete List draft and shows acknowledged current metadata"); await unchanged();
    await evaluate("__propertyLists.sourceLeaf.view.editor.undo()"); await settle(); assert.equal(await source(), original.slice(1)); assert.notEqual(external, original.slice(1));
    await checkpoint(); await enterEdit("list_items"); await fill(edit("list_items"), "Wrong widget draft"); await evaluate('app.metadataTypeManager.setType("list_items","text")');
    await press("Enter", "Enter", 13); await wait(`Boolean(document.querySelector(${q(row("list_items") + " .metadata-property-error")}).textContent)`, "a changed property widget refuses the captured List draft"); await unchanged(); await press("Escape", "Escape", 27);
    await wait(`document.querySelector(${q(row("list_items") + " .metadata-property-value")})?.dataset.propertyType==="text"`, "Escape presents the current property type"); await evaluate('app.metadataTypeManager.setType("list_items","multitext")'); await wait(`Boolean(document.querySelector(${q(list("list_items"))}))`, "the owned List type is restored"); await unchanged();
    observations.staleDraft = { actualVisibleSourceEdit: true, externalSetupUndone: true, typeGuard: true, extraPropertyWrites: false };
    pass("The real standalone List draft refuses acknowledged newer source and type changes, retains its field for Escape, then presents current metadata without an extra source write; only the explicit visible-source setup has its own Undo.");

    stage = "List wiki link and tag search";
    await setContext("inline"); await checkpoint(); await click(list("list_links") + " a.internal-link", 2);
    await wait(`app.workspace.getActiveFile()?.path===${q(target)}&&app.workspace.activeLeaf!==__propertyLists.sourceLeaf`, "Ctrl-click opens the actual stored List wiki target in another tab");
    const targetLeaf = await evaluate("app.workspace.activeLeaf.id"); await press("w", "KeyW", 87, 2); await wait(`!app.workspace.getLeafById(${q(targetLeaf)})`, "actual Ctrl W closes the owned link target tab"); await evaluate("app.workspace.setActiveLeaf(__propertyLists.sourceLeaf,{focus:false})"); await unchanged();
    await evaluate("__propertyLists.tagSearchTouched=true");
    await click(list("tags") + " .metadata-tag");
    await wait(`(()=>{const p=__propertyLists,s=p.builtinSearch;return app.core.getEnabledPluginById('global-search')===s.owner&&s.owner.getGlobalSearchQuery()==='tag:native/one'&&s.input.value==='tag:native/one'&&s.panel.checkVisibility()&&s.tab.getAttribute('aria-selected')==='true'&&s.panel.querySelector('[data-search-status]')?.dataset.searchComplete==='true'&&s.panel.querySelector('[data-search-status]').dataset.completedQuery==='tag:native/one'&&[...s.panel.querySelectorAll('[data-search-file]')].some(node=>node.dataset.searchFile===${q(path)})})()`, "the actual stored tag opens completed visible builtin Search results for the original note");
    const tagSearch = await evaluate(invoke(builtinSearchReceipt, path));
    await evaluate("app.workspace.setActiveLeaf(__propertyLists.sourceLeaf,{focus:false})"); await unchanged(); observations.links = { wikiModifierTab: true, tagSearchQuery: "tag:native/one", builtinSearch: tagSearch, sourceNoOp: true };
    pass("Actual List wiki links open their owned heading target in a trusted modifier-created tab, and Tags open real Search results; both preserve the original visible source/caret/history and note bytes.");

    stage = "actual source-channel renderer drag boundaries";
    const enabled = await evaluate('Object.fromEntries(["properties","global-search","file-explorer","outline","bookmarks"].map(id=>[id,app.core.isEnabled(id)]))');
    for (const [id, value] of Object.entries(enabled)) assert.equal(value, true, "the seeded native fixture enables " + id);
    await evaluate(`(async()=>{const p=__propertyLists,w=app.workspace;if(p.paneLeaf&&w.getLeafById(p.paneLeaf.id)===p.paneLeaf)await w.closeLeaf(p.paneLeaf);w.setActiveLeaf(p.sourceLeaf,{focus:false});p.dragLeaf=w.getLeaf('split','vertical');p.owned.push(p.dragLeaf)})()`);
    const dragView = async (type, state = {}) => {
      await evaluate(`(async()=>{const p=__propertyLists;app.workspace.setActiveLeaf(p.sourceLeaf,{focus:false});await p.dragLeaf.setViewState({type:${q(type)},state:${q(state)},active:false});app.workspace.setActiveLeaf(p.sourceLeaf,{focus:false})})()`);
      await wait(`__propertyLists.dragLeaf.view.getViewType()===${q(type)}&&__propertyLists.dragLeaf.view.containerEl.checkVisibility()&&__propertyLists.sourceLeaf.view.sourceEl.checkVisibility()`, "the actual " + type + " source and original editor are simultaneously visible"); await settle();
    };
    const dropFrom = async (kind, selector, targetPath, subpath = "") => {
      await wait(`(()=>{const n=__propertyLists.dragLeaf.view.containerEl.querySelector(${q(selector)});return n?.checkVisibility()&&n.draggable})()`, "the actual " + kind + " channel publishes a visible original source");
      const expected = await evaluate(`app.fileManager.generateMarkdownLink(app.vault.getFileByPath(${q(targetPath)}),${q(path)},${q(subpath)})`);
      const before = await checkpoint();
      await evaluate(`(async()=>{const source=__propertyLists.dragLeaf.view.containerEl.querySelector(${q(selector)}),target=document.querySelector(${q(add("list_empty"))});source.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))})()`);
      const receipt = await evaluate(invoke(rendererSourceDrop, selector, add("list_empty"), kind));
      assert.equal(receipt.start.trusted, false); assert.equal(receipt.over.prevented, true); assert.equal(receipt.drop.prevented, true); assert.equal(receipt.end.trusted, false);
      await undoEdit(before, "list_empty", [expected]); (observations.drops ??= []).push({ expected, ...receipt });
    };
    await dragView("file-explorer", { collapsedFolders: [], autoReveal: false });
    await dropFrom("file", `[data-explorer-path=${q(target)}][data-property-note-drag-source="file"], [data-explorer-path=${q(target)}] [data-property-note-drag-source="file"]`, target);
    await dragView("outline"); await dropFrom("heading", '[data-property-note-drag-source="heading"]', path, "#Lists source λ");
    const bookmarkData = initialBookmarks ? JSON.parse(initialBookmarks.toString("utf8").replace(/^\ufeff/, "")) : { items: [] };
    assert.ok(bookmarkData && typeof bookmarkData === "object" && !Array.isArray(bookmarkData) && Array.isArray(bookmarkData.items));
    const address = String(bookmarkData.items.length); bookmarkData.items.push({ type: "file", path: target, subpath: "#Destination", ctime: 1_800_000_000_001 });
    assert.equal(await evaluate("app.vault.rootPath===__propertyLists.root"), true); bookmarkFixture = true;
    await writeFile(join(directory, ".obsidian", "bookmarks.json"), (initialBookmarks?.toString("utf8").startsWith("\ufeff") ? "\ufeff" : "") + JSON.stringify(bookmarkData, null, 2));
    await evaluate('app.core.getEnabledPluginById("bookmarks").reload()'); await dragView("bookmarks");
    await dropFrom("bookmark", `[data-bookmark-address=${q(address)}][data-property-note-drag-source="bookmark"], [data-bookmark-address=${q(address)}] [data-property-note-drag-source="bookmark"]`, target, "#Destination");
    await evaluate(`(async()=>{const p=__propertyLists;await p.dragLeaf.openFile(app.vault.getFileByPath(${q(dragSource)}));p.dragLeaf.view.setEditingMode('preview',false);await p.dragLeaf.view.currentMode.whenReady();app.workspace.setActiveLeaf(p.sourceLeaf,{focus:false})})()`);
    await dropFrom("internal-link", '.markdown-preview-view a[data-property-note-drag-source="internal-link"]', target, "#Destination");
    assert.equal(observations.drops.length, 4); observations.dragScope = { actualSourceHandlers: ["Files", "Outline", "Bookmarks file", "original Reading internal link"], immediateDragEndBeforeAsyncSave: true, trustedNativeDrag: false, rendererDragBoundaryFixture: true, rawPathOrFabricatedTokenUsed: false };
    pass("Four actual visible Files/Outline/Bookmarks/Reading source handlers publish opaque app-local drags into the real List target. Renderer-only dragstart/drop/dragend boundaries use the exact source transfer and public contextual link formatting, with strict saved-value/one-Undo ownership; no OS/native drag is claimed.");

    stage = "native metadata collapse motion";
    await setContext("inline"); await checkpoint();
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    await evaluate(`(()=>{const p=__propertyLists,container=p.sourceLeaf.view.metadataEditor.contentEl;p.motionBody=container.querySelector('.metadata-content');p.motionProperties=['min-height','height','padding-top','padding-bottom','margin-top','margin-bottom','overflow-y'];p.motionStyle=Object.fromEntries(p.motionProperties.map(name=>[name,[p.motionBody.style.getPropertyValue(name),p.motionBody.style.getPropertyPriority(name)]]));p.animationPrototype=Element.prototype;p.animationDescriptor=Object.getOwnPropertyDescriptor(p.animationPrototype,'animate');const original=p.animationDescriptor?.value;if(typeof original!=='function')throw Error('The native renderer has no actual WAAPI observation target');p.observeAnimate=function(...args){const animation=original.apply(this,args);if(this===p.motionBody){const effect=animation.effect,timing=effect.getTiming(),record={animation,body:this,duration:timing.duration,easing:timing.easing,frames:effect.getKeyframes(),ended:false,cancelled:false,collapsedAtStart:container.classList.contains('is-collapsed')};p.animations.push(record);animation.finished.then(()=>{record.ended=true},()=>{record.ended=true;record.cancelled=true})}return animation};Object.defineProperty(p.animationPrototype,'animate',{...p.animationDescriptor,value:p.observeAnimate});const heading=container.querySelector('.metadata-properties-heading');heading.scrollIntoView({block:'start',inline:'nearest',behavior:'instant'});heading.focus({preventScroll:true})})()`);
    const heading = root + " .metadata-properties-heading";
    const motion = () => evaluate(invoke(metadataMotionState));
    const settledMotion = async collapsed => {
      await wait(`(()=>{const p=__propertyLists,c=p.sourceLeaf.view.metadataEditor.contentEl,b=c.querySelector('.metadata-content'),h=c.querySelector('.metadata-properties-heading');return c.classList.contains('is-collapsed')===${collapsed}&&b.hidden===${collapsed}&&h.getAttribute('aria-expanded')===${q(String(!collapsed))}&&!b.getAnimations().length&&p.animations.every(a=>a.ended)})()`, "the actual metadata body reaches its requested final state and releases effects");
      const state = await motion(); assert.deepEqual(state.collapsed, [collapsed, collapsed, collapsed]); assert.equal(state.hidden, collapsed); assert.equal(state.visible, !collapsed);
      assert.deepEqual(state.style, await evaluate("__propertyLists.motionStyle")); await unchanged(); return state;
    };
    await click(heading); const closed = await settledMotion(true); await press("Enter", "Enter", 13); const opened = await settledMotion(false);
    const beforeRapid = opened.animations.length; await press("Enter", "Enter", 13); await press("Enter", "Enter", 13); await press("Enter", "Enter", 13);
    const rapid = await settledMotion(true); assert.ok(rapid.animations.slice(beforeRapid).some(animation => animation.cancelled), "rapid real toggles cancel an older native effect");
    await press("Enter", "Enter", 13); const afterRapid = await settledMotion(false);
    assert.ok(afterRapid.animations.length >= 6); for (const animation of afterRapid.animations) {
      assert.equal(animation.duration, 100); assert.equal(animation.easing, animation.collapsedAtStart ? "cubic-bezier(0.02, 0.01, 0.47, 1)" : "cubic-bezier(0.3, 0.2, 0.5, 1)");
      assert.ok(animation.frames.length >= 2 && animation.frames.some(frame => Object.hasOwn(frame, "minHeight")));
    }
    observations.motion = { closed, opened, rapid, afterRapid, rowsMayHideImmediatelyByOriginalCss: true };
    await capture?.("property-lists-native-metadata-motion");
    pass("Real metadata header gestures drive actual 100ms WAAPI effects with original curves, immediate state hooks, final hidden layout and rapid-toggle cancellation; effects/styles are released and source/caret/history remain unchanged. Original CSS may hide rows before body measurement.");

    stage = "metadata reduced motion";
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await wait('matchMedia("(prefers-reduced-motion: reduce)").matches', "the actual renderer observes reduced motion");
    const count = afterRapid.animations.length; await press("Enter", "Enter", 13); await settledMotion(true); await press("Enter", "Enter", 13); const reduced = await settledMotion(false);
    assert.equal(reduced.animations.length, count); observations.reducedMotion = reduced;
    await command("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
    pass("Renderer-emulated reduced motion uses the actual same metadata controls and final semantics without starting native animations or changing note source/history.");

    stage = "metadata owner teardown during motion";
    await evaluate(`(()=>{app.workspace.setActiveLeaf(__propertyLists.sourceLeaf,{focus:false});document.querySelector(${q(heading)}).focus({preventScroll:true})})()`); await focused(heading);
    await wait('!matchMedia("(prefers-reduced-motion: reduce)").matches', "the actual renderer is ready for native teardown motion");
    await evaluate(invoke(observeMetadataTeardown));
    const queuedTeardown = await queueMetadataTeardown(command), teardownKeys = await evaluate(invoke(metadataTeardownReceipt));
    observations.teardownBefore = teardownKeys.before;
    observations.teardownKeys = { ...queuedTeardown, exactLastEffect: teardownKeys.exactLastEffect, events: teardownKeys.events };
    assert.deepEqual(teardownKeys.events.map(event => [event.type, event.key, event.code, event.ctrl, event.meta, event.shift, event.alt]), [
      ["keydown", "Enter", "Enter", false, false, false, false], ["keyup", "Enter", "Enter", false, false, false, false],
      ["keydown", "w", "KeyW", true, false, false, false], ["keyup", "w", "KeyW", true, false, false, false],
    ], "the queued CDP keys arrive in their declared order");
    assert.ok(teardownKeys.events.every(event => event.trusted), "all teardown key events are genuinely trusted");
    assert.ok(teardownKeys.events.slice(0, 3).every(event => event.heading), "the original heading owns Enter and the close key");
    assert.ok(teardownKeys.events[0].preventedAfterDispatch && teardownKeys.events[2].preventedAfterDispatch, "the real heading and close command consume their keys");
    assert.ok(teardownKeys.before?.active > 0, "teardown begins during a real native effect");
    assert.equal(teardownKeys.before.exactEffect, true, "the close key samples the exact newly started body effect");
    assert.equal(teardownKeys.before.current, true, "the original source owner is current at the trusted close key");
    assert.equal(teardownKeys.before.duration, 100); assert.equal(teardownKeys.before.playState, "running");
    assert.equal(teardownKeys.before.collapsed, true); assert.equal(teardownKeys.before.doc, true); assert.equal(teardownKeys.before.selection, true);
    assert.equal(teardownKeys.exactLastEffect, true, "no replacement animation supersedes the sampled effect");
    await wait('!app.workspace.getLeafById(__propertyLists.sourceLeaf.id)&&__propertyLists.animations.every(animation=>animation.ended)&&!__propertyLists.motionBody.getAnimations().length', "closing the actual source owner retires its active metadata animation");
    observations.teardown = await evaluate("(()=>{const p=__propertyLists,c=p.checkpoint,m=app.plugins.modules['@codemirror/commands'];return{closed:!app.workspace.getLeafById(p.sourceLeaf.id)&&!c.view.isLoaded,disconnected:!p.motionBody.isConnected,source:c.editor.getValue()===c.text,doc:c.editor.cm.state.doc===c.doc,selection:c.editor.cm.state.selection.eq(c.selection),undo:m.undoDepth(c.editor.cm.state)===c.undo,ended:p.animations.every(a=>a.ended),cancelled:p.teardownGesture.animation===p.animations.at(-1)&&p.teardownGesture.animation.cancelled,style:Object.fromEntries(p.motionProperties.map(name=>[name,[p.motionBody.style.getPropertyValue(name),p.motionBody.style.getPropertyPriority(name)]]))}})()");
    for (const key of ["closed", "disconnected", "source", "doc", "selection", "undo", "ended", "cancelled"]) assert.equal(observations.teardown[key], true, key);
    assert.deepEqual(observations.teardown.style, await evaluate("__propertyLists.motionStyle")); assert.equal(await readFile(join(directory, path), "utf8"), original);
    report.metadataCollapseMotion = { status: "passed", nominalDuration: 100, nativeWebAnimations: afterRapid.animations, rapidToggleCleanup: true, reducedMotion: true, teardown: observations.teardown, teardownBefore: observations.teardownBefore, teardownKeys: observations.teardownKeys, sourceNoOp: true, allRowsSlidingClaimed: false };
    pass("Closing the actual source view while metadata motion is active cancels and cleans its old native effect without a late write or a source/caret/history change; no foreign owner receives its completion.");
    observations.events = await evaluate("__propertyLists.events.map(({event,...record})=>({...record,preventedAfterDispatch:event.defaultPrevented}))");
    observations.pointers = await evaluate("__propertyLists.pointers");
    assert.ok(observations.events.some(event => event.type === "keydown" && event.trusted));
    assert.ok(observations.events.filter(event => ["mousedown", "mouseup", "click", "dblclick", "keydown", "keyup"].includes(event.type)).every(event => event.trusted));
    assert.ok(observations.pointers.every(pointer => pointer.events.length >= 3 && pointer.events.every(event => event.trusted && event.ownedTarget)));
    assert.equal(observations.edits.length, 30, "every planned accepted edit/drop has its complete shared-Undo receipt");
    report.propertyListControls = { ...report.propertyListControls, status: "passed", separateListContainers: true, realContenteditable: true, inlineAndStandalone: true,
      ordinaryDuplicates: true, aliasesTrimExactDedupe: true, tagsValidationLeadingHash: true, noDelimiterSplitting: true, plainPasteOneValue: true,
      explicitMultilineExtension: true, keyboardPillFocus: true, singleSharedUndo: true, physicalBomCrlfAndUnrelatedBytes: true, staleSourceTypeRefusal: true, actualWikiTagLinks: true,
      actualSourceChannelDrop: true, dropSources: observations.dragScope.actualSourceHandlers, tagPathCompletion: true, ownedTagSuggestions: true, metadataMotion: true,
      trustedRendererKeyboardAndPointer: true, writableFixture: true, readonlyAcceptanceClaimed: false };
  } catch (error) {
    failure = error; report.propertyListControlsFailure = { stage, error: String(error?.stack ?? error) };
    // Keep the first failure even when an unresponsive renderer prevents its
    // DOM diagnostics or the normal teardown report from completing.
    try {
      const path = join(directory, "..", "evidence", `editor-chrome-property-lists-primary-${process.pid}-${Date.now()}.json`);
      await writeFile(path, JSON.stringify({ accepted: false, sourceFingerprint: report.sourceFingerprint, failure: report.propertyListControlsFailure, checks, observations }, null, 2), { flag: "wx" });
      report.propertyListControlsFailure.primaryReceipt = path;
    } catch (issue) { report.propertyListControlsFailure.persistenceError = String(issue); }
    report.propertyListControlsFailure.snapshot = await evaluate(invoke(diagnostics)).catch(error => ({ unavailable: String(error) }));
    try { await capture?.("property-lists-precleanup-failure"); } catch (error) { report.propertyListControlsFailure.captureError = String(error); }
  } finally {
    const cleanup = [];
    if (begun) try { await evaluate("__propertyLists.abort.abort()"); } catch (error) { cleanup.push(error); }
    if (begun) try { await evaluate("(()=>{const p=__propertyLists;if(p.animationDescriptor){const proto=p.animationPrototype;if(proto.animate!==p.observeAnimate)throw Error('Animation observation owner changed');Object.defineProperty(proto,'animate',p.animationDescriptor);p.animationDescriptor=null}})()"); } catch (error) { cleanup.push(error); }
    await command("Emulation.setEmulatedMedia", { features: [] }).catch(error => cleanup.push(error));
    const sameRoot = !begun || await evaluate("app.vault.rootPath===__propertyLists.root").catch(() => false);
    if (!sameRoot) cleanup.push(Error("List cleanup refuses a foreign vault; owned event observers were still aborted."));
    else {
      if (begun) try { await press("Escape", "Escape", 27); await settle(); await evaluate(invoke(restoreOwnedBuiltinSearchQuery)); await evaluate(`(async()=>{const p=__propertyLists,w=app.workspace;if(p.animationDescriptor){if(Element.prototype.animate!==p.observeAnimate)throw Error('Animation observation owner changed');Object.defineProperty(Element.prototype,'animate',p.animationDescriptor)}for(const leaf of w.getLeavesOfType('search')){const old=p.searchBefore.find(entry=>entry.leaf===leaf);if(old){if(leaf.view!==old.view)throw Error('The original Search owner changed');await leaf.view.setState(old.state,{})}else{if(leaf.view.getQuery?.()!=='tag:native/one')throw Error('Refuse closing an unrelated Search pane');await w.closeLeaf(leaf)}}for(const leaf of [...p.owned].reverse()){if(w.getLeafById(leaf.id)!==leaf)continue;if(leaf.view.file&&!${q([path,target,known,dragSource])}.includes(leaf.view.file.path))throw Error('Unexpected note in List fixture tab');await w.closeLeaf(leaf)}p.restoreTree();for(const {dock,collapsed,width}of p.docks){dock.setWidth(width,false);if(dock.collapsed!==collapsed)collapsed?dock.collapse():dock.expand()}w.lastFile=p.lastFile;w.recentFiles.load(p.recent);if(JSON.stringify(app.loadLocalStorage('metadata-collapse-v1'))!==JSON.stringify(p.foldPreference))app.saveLocalStorage('metadata-collapse-v1',p.foldPreference);const current=w.getLayout(),replay=structuredClone(current),preferences=[['file-explorer-sidebar',p.explorerPreference],['search',p.builtinSearch.preference],['sidebars',p.sidebarsPreference]];for(const [id,preference]of preferences){if(preference.present)replay.views[id]=structuredClone(preference.value);else delete replay.views[id]}if(JSON.stringify(replay)!==p.layout)throw Error('Refuse restoring scoped List preferences while an unrelated full layout differs');for(const [id,preference]of preferences){if(preference.present)w.viewOptions.set(id,structuredClone(preference.value));else w.viewOptions.delete(id)}if(app.sidebars!==p.sidebarOwner)throw Error('The original Sidebar owner changed');app.sidebars.restore();await w.flushLayout()})()`); } catch (error) { cleanup.push(error); }
      try { if (initialTypes) await writeFile(join(directory, ".obsidian", "types.json"), initialTypes); else await unlink(join(directory, ".obsidian", "types.json")).catch(error => { if (error.code !== "ENOENT") throw error; }); if (begun) await evaluate('(async()=>{app.metadataTypeManager.accept(await app.configuration.read("types"))})()'); } catch (error) { cleanup.push(error); }
      if (bookmarkFixture) try { if (initialBookmarks) await writeFile(join(directory, ".obsidian", "bookmarks.json"), initialBookmarks); else await unlink(join(directory, ".obsidian", "bookmarks.json")).catch(error => { if (error.code !== "ENOENT") throw error; }); await evaluate('app.core.getEnabledPluginById("bookmarks").reload()'); } catch (error) { cleanup.push(error); }
      if (!cleanup.length) try { for (const name of files) await unlink(join(directory, name)); if (created) await rmdir(join(directory, folder)); await evaluate("(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()"); } catch (error) { cleanup.push(error); }
      if (begun) try {
        const restored = await evaluate(`(()=>{const p=__propertyLists,w=app.workspace,m=app.plugins.modules['@codemirror/commands'];const owners=p.existing.map(o=>{const v=o.leaf.view,e=v.editor;return{id:o.leaf.id,view:v===o.view,file:v.file===o.file,editor:e===o.editor,session:v.session===o.session,saved:v.session?.document===o.saved,text:e?.getValue()===o.text,doc:!e||e.cm.state.doc===o.doc,selection:!e||e.cm.state.selection.eq(o.selection),undo:!e||m.undoDepth(e.cm.state)===o.undo,redo:!e||m.redoDepth(e.cm.state)===o.redo}});const checks={root:app.vault.rootPath===p.root,owners:owners.every(({id,...entry})=>Object.values(entry).every(Boolean)),types:JSON.stringify(app.metadataTypeManager.document.data)===p.types,layout:JSON.stringify(w.getLayout())===p.layout,builtinSearch:app.core.getEnabledPluginById('global-search')===p.builtinSearch.owner&&p.builtinSearch.owner.getGlobalSearchQuery()===p.builtinSearch.query&&p.builtinSearch.input.value===p.builtinSearch.query&&p.builtinSearch.panel.querySelector('[data-search-query]')===p.builtinSearch.input,sidebarPreferences:[['search',p.builtinSearch.preference],['sidebars',p.sidebarsPreference],['file-explorer-sidebar',p.explorerPreference]].every(([id,preference])=>w.viewOptions.has(id)===preference.present&&JSON.stringify(w.getViewOptions(id))===JSON.stringify(preference.value)),sidebarUI:app.sidebars===p.sidebarOwner&&p.sidebarUI.every(o=>o.tab.isConnected&&o.panel?.isConnected&&o.panel.parentElement===o.parent&&o.panel.hidden===o.hidden&&o.tab.getAttribute('aria-selected')===o.selected&&o.tab.classList.contains('is-active')===o.active)&&p.sidebarWrappers.every(o=>o.node.isConnected&&o.node.hidden===o.hidden),fold:JSON.stringify(app.loadLocalStorage('metadata-collapse-v1'))===JSON.stringify(p.foldPreference),sessions:![...w.sessions.keys()].some(path=>path.startsWith(${q(folder+"/")})),ownedClosed:p.owned.every(leaf=>w.getLeafById(leaf.id)!==leaf&&!leaf.view.isLoaded)};delete globalThis.__propertyLists;return{checks,owners}})()`);
        report.propertyListControlsRestored = restored.checks; report.propertyListControlsRestoredOwners = restored.owners; for (const [key, value] of Object.entries(restored.checks)) assert.equal(value, true, key); assert.deepEqual(await optional("types.json"), initialTypes); assert.deepEqual(await optional("core-plugins.json"), initialCore); if (bookmarkFixture) assert.deepEqual(await optional("bookmarks.json"), initialBookmarks);
        report.propertyListControlsRestored.physicalTypesCoreBookmarks = true;
      } catch (error) { cleanup.push(error); }
    }
    if (cleanup.length) failure = new AggregateError([...(failure ? [failure] : []), ...cleanup], "List controls validation/cleanup failed");
  }
  if (failure) throw failure;
}
