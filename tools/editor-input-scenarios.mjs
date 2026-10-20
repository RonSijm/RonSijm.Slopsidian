import assert from "node:assert/strict";
import * as nativeFiles from "node:fs/promises";
import { join } from "node:path";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;

function beginInputOwner() {
  if (globalThis.__editorInput) throw Error("An editor input fixture already exists");
  const w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  const p = globalThis.__editorInput = { root: app.vault.rootPath, vault: app.vault, workspace: w, restoreTree: w.snapshotTree(), layout: JSON.stringify(w.getLayout()),
    lastFile: w.lastFile, recent: w.recentFiles.serialize(), types: JSON.stringify(app.metadataTypeManager.document.data), owned: [], refs: [], events: [],
    abort: new AbortController(), sidebar: app.sidebars, sidebarPreferred: structuredClone(app.sidebars.preferred),
    preferences: ["file-explorer-sidebar", "sidebars"].map(id => ({ id, present: w.viewOptions.has(id), value: structuredClone(w.viewOptions.get(id)) })),
    docks: [w.leftSplit, w.rightSplit].map(dock => ({ dock, width: dock.width, collapsed: dock.collapsed })),
    existing: w.leaves().filter(leaf => leaf.view.file).map(leaf => { const v = leaf.view, e = v.editor; return { leaf, view: v, file: v.file, editor: e, session: v.session,
      saved: v.session?.document, text: e?.getValue(), cm: e?.cm, doc: e?.cm.state.doc, selection: e?.cm.state.selection,
      undo: e ? commands.undoDepth(e.cm.state) : null, redo: e ? commands.redoDepth(e.cm.state) : null }; }) };
  p.leaf = w.getLeaf("tab"); p.owned.push(p.leaf);
  for (const type of ["keydown", "keyup", "beforeinput", "input", "paste", "dragstart", "dragover", "drop", "dragend"]) document.addEventListener(type, event => {
    if (!p.owned.some(leaf => leaf.view.containerEl.contains(event.target))) return;
    p.events.push({ event, type, trusted: event.isTrusted, key: event.key ?? null, inputType: event.inputType ?? null, boundary: p.boundary ?? null });
  }, { capture: true, signal: p.abort.signal });
  return { root: p.root, leaf: p.leaf.id };
}

function inputCheckpoint(needle = "Docs", select = true) {
  const p = __editorInput, v = p.leaf.view, e = v.editor, cm = e.cm, commands = app.plugins.modules["@codemirror/commands"];
  if (v.getMode() !== "source" || !v.sourceEl.checkVisibility() || !cm.dom.isConnected || v.session.text !== e.getValue()) throw Error("The original visible input owner is not ready");
  if (select) { const at = cm.state.doc.toString().indexOf(needle); if (at < 0) throw Error("Missing input landmark"); e.setSelection(e.offsetToPos(at), e.offsetToPos(at + needle.length)); e.focus(); }
  p.checkpoint = { leaf: p.leaf, view: v, file: v.file, editor: e, cm, doc: cm.state.doc, selection: cm.state.selection, session: v.session, saved: v.session.document,
    text: e.getValue(), mode: v.getEditingMode(), undo: commands.undoDepth(cm.state), redo: commands.redoDepth(cm.state) };
  return { text: p.checkpoint.text, undo: p.checkpoint.undo, redo: p.checkpoint.redo };
}

function inputProof(expected, passive) {
  const p = __editorInput, c = p.checkpoint, v = p.leaf.view, e = v.editor, cm = e.cm, m = app.plugins.modules["@codemirror/commands"];
  return { root: app.vault === p.vault && app.vault.rootPath === p.root, leaf: app.workspace.getLeafById(p.leaf.id) === c.leaf, view: v === c.view, file: v.file === c.file,
    editor: e === c.editor, cm: cm === c.cm, session: v.session === c.session && app.workspace.sessions.get(v.file.path) === c.session, registered: p.leaf.view === v,
    visible: v.sourceEl.checkVisibility() && cm.dom.isConnected, mode: v.getEditingMode() === c.mode, text: e.getValue() === expected,
    passive: !passive || cm.state.doc === c.doc && cm.state.selection.eq(c.selection) && v.session.document === c.saved && m.undoDepth(cm.state) === c.undo && m.redoDepth(cm.state) === c.redo,
    undo: m.undoDepth(cm.state), redo: m.redoDepth(cm.state) };
}

function pasteBoundary(data) {
  const p = __editorInput, view = p.leaf.view, cm = view.editor.cm, transfer = new DataTransfer();
  if (!cm.contentDOM.isConnected || view.file !== p.checkpoint.file || view.editor !== p.checkpoint.editor || view.session.text !== view.editor.getValue()) throw Error("Paste lost its original editor");
  for (const [type, text] of Object.entries(data)) transfer.setData(type, text);
  const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer });
  p.boundary = "editor-clipboard-event"; try { cm.contentDOM.dispatchEvent(event); } finally { p.boundary = null; }
  return { prevented: event.defaultPrevented, trusted: event.isTrusted, types: [...transfer.types], source: view.editor.getValue(), focused: cm.hasFocus };
}

async function inputDropPoint() {
  const p = __editorInput, v = p.leaf.view, cm = v.editor.cm, at = cm.state.doc.toString().indexOf("Drop here: ") + "Drop here: ".length;
  if (at < 11) throw Error("Missing exact CM drop landmark");
  const node = cm.domAtPos(at).node; (node.nodeType === 1 ? node : node.parentElement).scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  let prior = "", stable = 0;
  for (let frame = 0; frame < 120; frame++) {
    await new Promise(requestAnimationFrame); const rect = cm.coordsAtPos(at); if (!rect) continue;
    const point = { x: rect.left + .1, y: (rect.top + rect.bottom) / 2 }, hit = document.elementFromPoint(point.x, point.y), found = cm.posAtCoords(point);
    const shape = JSON.stringify([point, found]); stable = shape === prior ? stable + 1 : 1; prior = shape;
    if (stable >= 3 && cm.contentDOM.contains(hit) && found === at && v.sourceEl.checkVisibility()) { p.dropPoint = { ...point, at, doc: cm.state.doc }; return { ...point, at }; }
  }
  throw Error("The exact original CM drop point never stabilized");
}

function editorProviderDrop(selector, point) {
  const p = __editorInput, source = p.dragLeaf.view.containerEl.querySelector(selector), v = p.leaf.view, cm = v.editor.cm, hit = document.elementFromPoint(point.x, point.y);
  if (!source?.isConnected || !source.draggable || !source.checkVisibility() || !source.dataset.propertyNoteDragSource || p.dropPoint.doc !== cm.state.doc
    || !cm.contentDOM.contains(hit) || cm.posAtCoords(point) !== point.at) throw Error("The real provider or original CM drop point changed");
  const transfer = new DataTransfer(), make = type => new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: transfer, clientX: point.x, clientY: point.y });
  p.boundary = "editor-provider-drag-event";
  try {
    const start = make("dragstart"); source.dispatchEvent(start); const token = transfer.getData("application/x-slopsidian-property-note-drag");
    if (start.defaultPrevented || !token || /[\\/\r\n]/.test(token)) throw Error("The actual provider did not publish its opaque source channel");
    const over = make("dragover"); hit.dispatchEvent(over); const drop = make("drop"); hit.dispatchEvent(drop); const end = make("dragend"); source.dispatchEvent(end);
    return { marker: source.dataset.propertyNoteDragSource, opaqueToken: token.length <= 128, at: point.at, start: { trusted: start.isTrusted, prevented: start.defaultPrevented }, over: { trusted: over.isTrusted, prevented: over.defaultPrevented }, drop: { trusted: drop.isTrusted, prevented: drop.defaultPrevented }, end: { trusted: end.isTrusted }, source: v.editor.getValue() };
  } finally { p.boundary = null; }
}

/** Same real-source contract in native files and an actual writable OPFS port. */
export async function checkEditorInput(tools) {
  const { directory, evaluate, command, press, wait, capture, report } = tools;
  const { readFile, writeFile, mkdir, unlink, rmdir } = tools.files ?? nativeFiles;
  const folder = "Editor input", path = folder + "/Source.md", target = folder + "/Target.md", reader = folder + "/Reader.md", foreign = folder + "/Foreign.md";
  const original = "\ufeff---\r\nopaque: 9007199254740993 # exact foreign YAML\r\n---\r\n# Input source λ\r\n\r\nDocs and untouched body 😀.\r\nDrop here: final text.\r\n";
  const fixtures = [[path, original], [target, "\ufeff# Destination λ\r\n\r\nTarget bytes.\r\n"], [reader, `\ufeff# Reader\r\n\r\n[[${target}#Destination λ|Original link]]\r\n`], [foreign, "\ufeff# Foreign\r\n\r\nNever touched λ.\r\n"]];
  const optional = name => readFile(join(directory, ".obsidian", name)).catch(error => { if (error.code !== "ENOENT") throw error; return null; });
  const initialApp = await optional("app.json"), initialBookmarks = await optional("bookmarks.json"), initialTypes = await optional("types.json"), initialCore = await optional("core-plugins.json");
  const observations = { edits: [], drops: [], contexts: [], boundaries: { clipboard: "renderer ClipboardEvent/DataTransfer", drag: "real provider renderer DragEvents", osClipboard: false, physicalDrag: false } }, checks = [];
  let begun = false, created = false, bookmarkChanged = false, failure = null, stage = "fixture";
  const files = [], pass = message => { checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  const source = () => evaluate("__editorInput.leaf.view.editor.getValue()");
  const idle = () => wait('!app.core.busy&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading)', "editor input source queue is idle");
  const save = async () => { await idle(); await evaluate("__editorInput.leaf.view.session.save()"); await idle(); };
  const checkpoint = async (needle = "Docs", select = true) => { await save(); return evaluate(invoke(inputCheckpoint, needle, select)); };
  const proof = async (expected, passive = false) => { const state = await evaluate(invoke(inputProof, expected, passive)); for (const [key, value] of Object.entries(state)) if (!["undo", "redo"].includes(key)) assert.equal(value, true, key); return state; };
  const physical = async expected => { assert.equal(await readFile(join(directory, path), "utf8"), "\ufeff" + expected); for (const [name, bytes] of fixtures.slice(1)) assert.equal(await readFile(join(directory, name), "utf8"), bytes); };
  const undoEdit = async (before, expected, kind) => {
    await wait(`__editorInput.leaf.view.editor.getValue()===${q(expected)}`, "the actual input produced exactly its expected source"); await save(); const accepted = await proof(expected); assert.equal(accepted.undo, before.undo + 1); await physical(expected);
    await press("z", "KeyZ", 90, 2); await wait(`__editorInput.leaf.view.editor.getValue()===${q(before.text)}`, "one trusted Undo restores the complete exact input source"); await save(); const restored = await proof(before.text);
    assert.equal(restored.undo, before.undo); assert.equal(await evaluate("__editorInput.leaf.view.editor.cm.state.selection.eq(__editorInput.checkpoint.selection)"), true); await physical(before.text);
    observations.edits.push({ kind, accepted, restored, exactPhysicalBomCrlf: true });
  };
  const paste = data => evaluate(invoke(pasteBoundary, data));
  report.editorInput = { status: "running", scope: "ordinary owned Source/Live Preview input", checks, observations };
  try {
    await evaluate("app.workspace.flushLayout()"); observations.owner = await evaluate(invoke(beginInputOwner)); begun = true;
    for (const id of ["file-explorer", "outline", "bookmarks"]) assert.equal(await evaluate(`app.core.isEnabled(${q(id)})`), true, "enabled real provider " + id);
    await mkdir(join(directory, folder)); created = true; for (const [name, bytes] of fixtures) { await writeFile(join(directory, name), bytes, { flag: "wx" }); files.push(name); }
    await evaluate(`(async()=>{await app.configuration.update('app',data=>{data.markdownAutosave=false;data.autoConvertHtml=true});app.markdownAutosave.configure();await app.vault.refresh();await app.metadataCache.refresh();await __editorInput.leaf.openFile(app.vault.getFileByPath(${q(path)}))})()`);
    await wait(`__editorInput.leaf.view.file?.path===${q(path)}&&__editorInput.leaf.view.session?.text===__editorInput.leaf.view.editor.getValue()`, "the actual input fixture source is ready");
    for (const mode of ["source", "live-preview"]) {
      stage = mode + " paste"; await evaluate(`__editorInput.leaf.view.setEditingMode(${q(mode)},false)`); await wait(`__editorInput.leaf.view.getEditingMode()===${q(mode)}&&__editorInput.leaf.view.sourceEl.checkVisibility()`, "the actual " + mode + " source owns its editor"); observations.contexts.push(mode);
      let before = await checkpoint(), expected = before.text.replace("Docs", "[Docs](https://example.test/path)"); const wrapped = await paste({ "text/plain": "https://example.test/path" }); assert.equal(wrapped.trusted, false); assert.equal(wrapped.prevented, true); await undoEdit(before, expected, mode + " selected URL");
      before = await checkpoint(); expected = before.text.replace("Docs", "**Preferred Markdown λ**"); await paste({ "text/markdown": "**Preferred Markdown λ**", "text/html": "<h1>Ignored HTML</h1>", "text/plain": "Ignored plain" }); await undoEdit(before, expected, mode + " Markdown flavor");
      pass("Actual " + mode + " selected-text URL wrapping and text/markdown priority use one shared Undo, retaining original source/editor/session/caret and foreign physical bytes; clipboard data is an explicit renderer fixture.");
      before = await checkpoint(); expected = before.text.replace("Docs", "## Heading λ\r\n\r\n**Bold** and [link](https://example.test)"); await paste({ "text/html": '<h2>Heading λ</h2><p><strong>Bold</strong> and <a href="https://example.test">link</a></p>', "text/plain": "Heading Bold and link" }); await capture?.("editor-input-" + mode + "-html"); await undoEdit(before, expected, mode + " HTML");
      before = await checkpoint(); expected = before.text.replace("Docs", "**Raw Markdown λ**"); await paste({ "text/plain": "**Raw Markdown λ**", "text/html": "<!-- obsidian --><strong>Raw Markdown λ</strong>" }); await undoEdit(before, expected, mode + " native copy marker");
      pass("Actual " + mode + " rich HTML becomes inert Markdown while the native copy marker retains authored Markdown; exact unrelated YAML/BOM/CRLF/body and one-step source Undo stay intact.");
    }
    stage = "live saved conversion preference"; await evaluate("app.vault.setConfigAsync('autoConvertHtml',false)"); let before = await checkpoint(); await paste({ "text/html": "<strong>Rich value</strong>", "text/plain": "Plain value" }); await undoEdit(before, before.text.replace("Docs", "Plain value"), "saved HTML conversion off");
    await evaluate("app.vault.setConfigAsync('autoConvertHtml',true)"); before = await checkpoint(); await paste({ "text/html": "<strong>Rich value</strong>", "text/plain": "Plain value" }); await undoEdit(before, before.text.replace("Docs", "**Rich value**"), "saved HTML conversion on");
    observations.savedPreference = { live: true, actualConfigurationQueue: true }; pass("The actual saved HTML preference changes the same live editor's next paste without replacing its document, history or owner.");

    stage = "plugin and stale input guards"; before = await checkpoint();
    await evaluate("(()=>{const p=__editorInput;p.blockPaste=app.workspace.on('editor-paste',(event,editor,view)=>{if(view===p.leaf.view)event.preventDefault()});p.refs.push(p.blockPaste)})()");
    await paste({ "text/html": "<strong>Prevented</strong>" }); await proof(before.text, true); await physical(before.text); await evaluate("app.workspace.offref(__editorInput.blockPaste)");
    before = await checkpoint(); await evaluate("(()=>{const p=__editorInput;p.stalePaste=app.workspace.on('editor-paste',(event,editor,view)=>{if(view===p.leaf.view)editor.replaceSelection('Plugin source λ')});p.refs.push(p.stalePaste)})()");
    await paste({ "text/html": "<strong>Must not rebase</strong>" }); await evaluate("app.workspace.offref(__editorInput.stalePaste)"); await undoEdit(before, before.text.replace("Docs", "Plugin source λ"), "declared plugin source update only");
    observations.pluginGuard = { actualWorkspaceHooks: true, retainedPlanRefusedAfterSourceChanged: true }; pass("Actual editor-paste plugin prevention is respected, and a declared plugin source change cannot be followed by a rebased built-in rich paste; only the plugin change has its one Undo.");

    stage = "noneditable CM barrier"; before = await checkpoint(); await evaluate("__editorInput.leaf.view.editor.setEditable(false)");
    const blocked = await paste({ "text/html": "<strong>Forbidden</strong>", "text/plain": "Forbidden" }); assert.equal(blocked.prevented, true); await proof(before.text, true); await physical(before.text); await evaluate("__editorInput.leaf.view.editor.setEditable(true)");
    observations.readonlyBoundary = { actualEditorEditableFacet: true, readonlyVaultClaimed: false }; pass("The real noneditable CodeMirror facet rejects a forced renderer paste without text, saved owner, caret or Undo changes; real readonly-vault acceptance remains separately identified.");

    stage = "actual internal provider drops"; await evaluate("(()=>{const p=__editorInput,w=app.workspace;w.setActiveLeaf(p.leaf,{focus:false});p.dragLeaf=w.getLeaf('split','vertical');p.owned.push(p.dragLeaf)})()");
    const provider = async (type, state = {}) => { await evaluate(`(async()=>{const p=__editorInput;app.workspace.setActiveLeaf(p.leaf,{focus:false});await p.dragLeaf.setViewState({type:${q(type)},state:${q(state)},active:false});app.workspace.setActiveLeaf(p.leaf,{focus:false})})()`); await wait(`__editorInput.dragLeaf.view.getViewType()===${q(type)}&&__editorInput.dragLeaf.view.containerEl.checkVisibility()`, "the real " + type + " source is visible"); };
    const drop = async (kind, selector, targetPath, subpath = "") => {
      await wait(`(()=>{const e=__editorInput.dragLeaf.view.containerEl.querySelector(${q(selector)});return e?.draggable&&e.checkVisibility()})()`, "the real " + kind + " handler owns the source");
      const before = await checkpoint(), point = await evaluate(invoke(inputDropPoint)); await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
      const link = await evaluate(`app.fileManager.generateMarkdownLink(app.vault.getFileByPath(${q(targetPath)}),${q(path)},${q(subpath)})`), expected = await evaluate(`(()=>{const cm=__editorInput.leaf.view.editor.cm;return cm.state.sliceDoc(0,${point.at})+${q(link)}+cm.state.sliceDoc(${point.at})})()`);
      const receipt = await evaluate(invoke(editorProviderDrop, selector, point)); for (const name of ["start", "over", "drop", "end"]) assert.equal(receipt[name].trusted, false); assert.equal(receipt.opaqueToken, true); assert.equal(receipt.over.prevented, true); assert.equal(receipt.drop.prevented, true);
      await undoEdit(before, expected, kind + " drop"); observations.drops.push({ kind, link, receipt });
    };
    const bookmarks = initialBookmarks ? JSON.parse(initialBookmarks.toString("utf8").replace(/^\ufeff/, "")) : { items: [] }; assert.ok(Array.isArray(bookmarks.items)); const address = String(bookmarks.items.length); bookmarks.items.push({ type: "file", path: target, subpath: "#Destination λ", ctime: 1_800_000_000_101 });
    bookmarkChanged = true; await writeFile(join(directory, ".obsidian", "bookmarks.json"), JSON.stringify(bookmarks, null, 2)); await evaluate('app.core.getEnabledPluginById("bookmarks").reload()');
    for (const mode of ["source", "live-preview"]) {
      await evaluate(`__editorInput.leaf.view.setEditingMode(${q(mode)},false)`); await wait(`__editorInput.leaf.view.getEditingMode()===${q(mode)}`, "the original drop target enters " + mode);
      await provider("file-explorer", { collapsedFolders: [], autoReveal: false }); await drop(mode + " Files", `[data-explorer-path=${q(target)}][data-property-note-drag-source="file"], [data-explorer-path=${q(target)}] [data-property-note-drag-source="file"]`, target);
      await provider("outline"); await drop(mode + " Outline", '[data-property-note-drag-source="heading"]', path, "#Input source λ");
      await provider("bookmarks"); await drop(mode + " Bookmarks", `[data-bookmark-address=${q(address)}][data-property-note-drag-source="bookmark"], [data-bookmark-address=${q(address)}] [data-property-note-drag-source="bookmark"]`, target, "#Destination λ");
      await evaluate(`(async()=>{const p=__editorInput;await p.dragLeaf.openFile(app.vault.getFileByPath(${q(reader)}));p.dragLeaf.view.setEditingMode('preview',false);await p.dragLeaf.view.currentMode.whenReady();app.workspace.setActiveLeaf(p.leaf,{focus:false})})()`);
      await drop(mode + " Reading link", '.markdown-preview-view a[data-property-note-drag-source="internal-link"]', target, "#Destination λ");
    }
    assert.equal(observations.drops.length, 8); pass("Actual Files, Outline, Bookmarks and original Reading-link handlers publish authenticated opaque transfers into exact Source and Live Preview CM drop coordinates, with contextual link generation and one source Undo per drop; no physical or OS drag is claimed.");

    stage = "forged drop and noneditable target"; before = await checkpoint(); const point = await evaluate(invoke(inputDropPoint));
    const forged = await evaluate(`(()=>{const p=__editorInput,cm=p.leaf.view.editor.cm,data=new DataTransfer();data.setData('application/x-slopsidian-property-note-drag','forged');data.setData('text/plain',${q(target)});const event=new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data,clientX:${point.x},clientY:${point.y}});cm.contentDOM.dispatchEvent(event);return{prevented:event.defaultPrevented,trusted:event.isTrusted}})()`); assert.equal(forged.prevented, true); assert.equal(forged.trusted, false); await proof(before.text, true); await physical(before.text);
    observations.forgedDrop = forged; pass("A forged internal token plus a raw pathname is consumed without native-text fallthrough or a source/caret/history/file write.");
    before = await checkpoint(); await evaluate("__editorInput.leaf.view.editor.setEditable(false)"); const readonlyPoint = await evaluate(invoke(inputDropPoint));
    const readonlyDrop = await evaluate(invoke(editorProviderDrop, '.markdown-preview-view a[data-property-note-drag-source="internal-link"]', readonlyPoint)); assert.equal(readonlyDrop.drop.prevented, true); await proof(before.text, true); await physical(before.text); await evaluate("__editorInput.leaf.view.editor.setEditable(true)");
    observations.readonlyBoundary.authenticatedOriginalProviderDrop = readonlyDrop; pass("The noneditable original CM target also refuses a valid token from the actual Reading-link provider without converting its raw fallback or changing source/history.");
    stage = "webpage HTML renderer drop"; before = await checkpoint(); const webPoint = await evaluate(invoke(inputDropPoint));
    const webExpected = await evaluate(`(()=>{const cm=__editorInput.leaf.view.editor.cm;return cm.state.sliceDoc(0,${webPoint.at})+'**Web dropped λ**'+cm.state.sliceDoc(${webPoint.at})})()`);
    const webDrop = await evaluate(`(()=>{const p=__editorInput,cm=p.leaf.view.editor.cm,target=document.elementFromPoint(${webPoint.x},${webPoint.y}),data=new DataTransfer();if(!cm.contentDOM.contains(target)||cm.posAtCoords({x:${webPoint.x},y:${webPoint.y}})!==${webPoint.at})throw Error('Web drop point changed');data.setData('text/html','<strong>Web dropped λ</strong>');data.setData('text/plain','Web dropped λ');const event=new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data,clientX:${webPoint.x},clientY:${webPoint.y}});p.boundary='editor-web-drop-event';try{target.dispatchEvent(event)}finally{p.boundary=null}return{trusted:event.isTrusted,prevented:event.defaultPrevented}})()`);
    assert.equal(webDrop.trusted, false); assert.equal(webDrop.prevented, true); await undoEdit(before, webExpected, "web HTML drop at CM coordinate"); observations.webDrop = webDrop;
    pass("A declared webpage HTML DataTransfer converts at the original actual CM drop coordinate, retaining the unrelated selection through its exact one-step Undo and leaving foreign notes untouched.");
    observations.events = await evaluate("__editorInput.events.map(({event,...entry})=>({...entry,preventedAfterDispatch:event.defaultPrevented}))");
    assert.ok(observations.events.some(event => event.type === "paste" && event.boundary === "editor-clipboard-event" && !event.trusted));
    assert.ok(observations.events.some(event => event.type === "keydown" && event.trusted));
    assert.equal(observations.edits.length, 20, "every planned accepted input has its exact source/Undo receipt");
    report.editorInput = { ...report.editorInput, status: "passed", separateSourceAndLivePreview: true, singleUndo: true, physicalBomCrlfAndForeignBytes: true, authenticatedProviderSources: observations.drops.map(drop => drop.kind), modelOnlyLimits: ["native OS clipboard", "physical pointer drag", "embedded data-image extraction", "over-limit parser and amplification vectors"] };
  } catch (error) {
    failure = error; report.editorInputFailure = { stage, error: String(error?.stack ?? error) };
    try {
      const name = `editor-input-primary-${process.pid}-${Date.now()}.json`, record = { accepted: false, sourceFingerprint: report.sourceFingerprint, failure: report.editorInputFailure, observations, checks };
      if (tools.persistEvidence) { report.editorInputFailure.primaryReceipt = await tools.persistEvidence(name, record); }
      else { const receipt = join(tools.evidenceDirectory ?? join(directory, "..", "evidence"), name); await writeFile(receipt, JSON.stringify(record, null, 2), { flag: "wx" }); report.editorInputFailure.primaryReceipt = receipt; }
    } catch (issue) { report.editorInputFailure.persistenceError = String(issue); }
    report.editorInputFailure.snapshot = await evaluate("(()=>{const p=globalThis.__editorInput,v=p?.leaf.view,e=v?.editor,m=app.plugins.modules['@codemirror/commands'];return{root:app.vault.rootPath,file:v?.file?.path,mode:v?.getEditingMode?.(),source:e?.getValue(),selection:e?.cm.state.selection.toJSON(),undo:e?m.undoDepth(e.cm.state):null,focus:document.activeElement?.outerHTML,events:p?.events.map(({event,...entry})=>({...entry,preventedAfterDispatch:event.defaultPrevented}))}})()").catch(error => ({ unavailable: String(error) }));
    try { await capture?.("editor-input-precleanup-failure"); } catch (error) { report.editorInputFailure.captureError = String(error); }
  } finally {
    const cleanup = [];
    const sameRoot = !begun || await evaluate("app.vault===__editorInput.vault&&app.vault.rootPath===__editorInput.root").catch(() => false);
    if (!sameRoot) cleanup.push(Error("Input cleanup refuses a foreign vault"));
    else {
      if (begun) try { await evaluate(`(async()=>{const p=__editorInput,w=app.workspace;p.abort.abort();for(const ref of p.refs)w.offref(ref);for(const leaf of [...p.owned].reverse()){if(w.getLeafById(leaf.id)!==leaf)continue;if(leaf.view.file&&!${q(fixtures.map(([path]) => path))}.includes(leaf.view.file.path))throw Error('Refuse closing a foreign input note');await w.closeLeaf(leaf)}p.restoreTree();for(const{dock,width,collapsed}of p.docks){dock.setWidth(width,false);if(dock.collapsed!==collapsed)collapsed?dock.collapse():dock.expand()}w.lastFile=p.lastFile;w.recentFiles.load(p.recent);const replay=structuredClone(w.getLayout());for(const o of p.preferences){if(o.present)replay.views[o.id]=structuredClone(o.value);else delete replay.views[o.id]}if(JSON.stringify(replay)!==p.layout)throw Error('Refuse restoring input preferences while an unrelated full layout differs');for(const o of p.preferences){if(o.present)w.viewOptions.set(o.id,structuredClone(o.value));else w.viewOptions.delete(o.id)}if(app.sidebars!==p.sidebar)throw Error('Sidebar owner changed');Object.assign(app.sidebars.preferred,p.sidebarPreferred);app.sidebars.restore();await w.flushLayout()})()`); } catch (error) { cleanup.push(error); }
      try { if (initialApp) await writeFile(join(directory, ".obsidian", "app.json"), initialApp); else await unlink(join(directory, ".obsidian", "app.json")).catch(error => { if (error.code !== "ENOENT") throw error; }); await evaluate('(async()=>{await app.configuration.read("app");app.markdownAutosave.configure()})()'); } catch (error) { cleanup.push(error); }
      if (bookmarkChanged) try { if (initialBookmarks) await writeFile(join(directory, ".obsidian", "bookmarks.json"), initialBookmarks); else await unlink(join(directory, ".obsidian", "bookmarks.json")).catch(error => { if (error.code !== "ENOENT") throw error; }); await evaluate('app.core.getEnabledPluginById("bookmarks").reload()'); } catch (error) { cleanup.push(error); }
      if (!cleanup.length) try { for (const name of files) await unlink(join(directory, name)); if (created) await rmdir(join(directory, folder)); await evaluate('(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()'); } catch (error) { cleanup.push(error); }
      if (begun) try {
        const restored = await evaluate(`(()=>{const p=__editorInput,w=app.workspace,m=app.plugins.modules['@codemirror/commands'];const owners=p.existing.map(o=>{const v=o.leaf.view,e=v.editor;return{leaf:w.getLeafById(o.leaf.id)===o.leaf,view:v===o.view,file:v.file===o.file,editor:e===o.editor,session:v.session===o.session,saved:v.session?.document===o.saved,text:e?.getValue()===o.text,doc:!e||e.cm.state.doc===o.doc,selection:!e||e.cm.state.selection.eq(o.selection),undo:!e||m.undoDepth(e.cm.state)===o.undo,redo:!e||m.redoDepth(e.cm.state)===o.redo}});const checks={root:app.vault===p.vault&&app.vault.rootPath===p.root,owners:owners.every(o=>Object.values(o).every(Boolean)),layout:JSON.stringify(w.getLayout())===p.layout,types:JSON.stringify(app.metadataTypeManager.document.data)===p.types,recent:JSON.stringify(w.recentFiles.serialize())===JSON.stringify(p.recent),sessions:![...w.sessions.keys()].some(path=>path.startsWith(${q(folder + "/")})),ownedClosed:p.owned.every(leaf=>w.getLeafById(leaf.id)!==leaf&&!leaf.view.isLoaded)};delete globalThis.__editorInput;return{checks,owners}})()`);
        report.editorInputRestored = restored.checks; report.editorInputRestoredOwners = restored.owners; for (const [key, value] of Object.entries(restored.checks)) assert.equal(value, true, key);
        assert.deepEqual(await optional("app.json"), initialApp); assert.deepEqual(await optional("types.json"), initialTypes); assert.deepEqual(await optional("core-plugins.json"), initialCore); if (bookmarkChanged) assert.deepEqual(await optional("bookmarks.json"), initialBookmarks);
        report.editorInputRestored.physicalConfiguration = true;
      } catch (error) { cleanup.push(error); }
    }
    if (cleanup.length) failure = new AggregateError([...(failure ? [failure] : []), ...cleanup], "Editor input validation/cleanup failed");
  }
  if (failure) throw failure;
}
