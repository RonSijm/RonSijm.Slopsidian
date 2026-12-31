import assert from "node:assert/strict";
import * as nodeFs from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { beginBookmarkFiles, finishBookmarkFiles } from "./bookmark-file-actions-scenarios.mjs";
import { beginWindowRealmAudit, finishWindowRealmAudit } from "./window-menu-scenarios.mjs";
import { createWebViewerPages } from "./webviewer-scenarios.mjs";
const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`, sha = bytes => createHash("sha256").update(bytes).digest("hex");

async function prepareBookmarkViews() {
  const p = __bookmarkFileCase, w = p.w;
  p.bookmarkExtra = { ownedTitles: [], peerInitial: p.peer.view.editor?.getValue(), popupWindow: null, popupSurface: null, parentDimensions: p.original.map(old => ({ parent: old.parent, dimension: old.parent.dimension })) };
  p.graph = w.createLeafBySplit(p.source, "vertical"); p.owned.push(p.graph);
  await p.graph.setViewState({ type: "graph", state: { options: { ...app.core.getEnabledPluginById("graph").options, search: "", showAttachments: true, showOrphans: true } }, active: false });
  p.graph.setPinned(true); w.setActiveLeaf(p.peer, { focus: false }); await w.whenIdle();
  return { graph: p.graph.id, peer: p.peer.id, source: p.source.id, readOnly: app.vault.readOnly, options: p.graph.view.getOptions(), popupName: null };
}

function stampBookmarkViewPeer() {
  const p = __bookmarkFileCase, leaf = p.peer, view = leaf.view, editor = view.editor, commands = app.plugins.modules["@codemirror/commands"];
  p.bookmarkExtra.peer = { leaf, view, editor, cm: editor?.cm, doc: editor?.cm.state.doc, selection: editor?.cm.state.selection, text: editor?.getValue(), session: view.session, saved: view.session?.document,
    history: leaf.history, entries: [...leaf.history], historyJSON: JSON.stringify(leaf.history), index: leaf.historyIndex, parent: leaf.parent, root: leaf.getRoot(), pinned: leaf.pinned, group: p.w.getGroup(leaf),
    undo: editor ? commands.undoDepth(editor.cm.state) : null, redo: editor ? commands.redoDepth(editor.cm.state) : null };
  return { dirty: Boolean(view.session?.dirty), undo: p.bookmarkExtra.peer.undo, redo: p.bookmarkExtra.peer.redo };
}

function bookmarkViewPeerExact() {
  const p = __bookmarkFileCase, s = p.bookmarkExtra.peer, leaf = p.peer, view = leaf.view, commands = app.plugins.modules["@codemirror/commands"];
  if (leaf !== s.leaf || view !== s.view || view.editor !== s.editor || view.editor?.cm !== s.cm || view.editor?.cm.state.doc !== s.doc || view.editor?.cm.state.selection !== s.selection
    || view.editor?.getValue() !== s.text || view.session !== s.session || view.session?.document !== s.saved || leaf.history !== s.history || leaf.historyIndex !== s.index
    || JSON.stringify(leaf.history) !== s.historyJSON || leaf.history.some((entry, i) => entry !== s.entries[i]) || leaf.parent !== s.parent || leaf.getRoot() !== s.root || leaf.pinned !== s.pinned || p.w.getGroup(leaf) !== s.group
    || s.editor && (commands.undoDepth(s.cm.state) !== s.undo || commands.redoDepth(s.cm.state) !== s.redo)) throw Error("The independent bookmark peer editor, Undo/Redo, history or owner changed");
  return { exact: true, active: p.w.activeLeaf.id, dirty: Boolean(view.session?.dirty) };
}

async function finishBookmarkViewFixture(finish) {
  const p = globalThis.__bookmarkFileCase; if (!p) return { absent: true };
  const extra = p.bookmarkExtra;
  if (extra?.peer) {
    const s = extra.peer;
    if (p.peer.view !== s.view || p.peer.view.editor !== s.editor || p.peer.view.editor?.getValue() !== s.text) throw Error("Refuse replacing an unknown peer draft during bookmark cleanup");
    if (p.peer.view.session?.dirty) { p.peer.view.editor.setValue(extra.peerInitial); await p.w.whenIdle(); if (p.peer.view.session.dirty) throw Error("The owned synthetic peer did not restore"); }
  }
  const w = p.w, win = extra?.popupWindow, surface = extra?.popupSurface;
  const result = await finish();
  if (win) {
    if (w.windows.includes(win) && !win.closeRequested && !win.releasing) { await w.closeWindow(win); await w.whenIdle(); }
    for (let i = 0; i < 100 && w.windows.includes(win); i++) await new Promise(resolve => setTimeout(resolve, 20));
    if (w.windows.includes(win) || !surface.isClosed()) throw Error("The owned bookmark popup release was not acknowledged");
  }
  return { ...result, popupReleaseAcknowledged: true };
}

/** Real renderer menus/dialogs and storage. No OS clipboard, picker or external browser. */
export async function checkBookmarkViewActions({ host, directory, files = nodeFs, targetPath = "CRLF.md", report, evaluate, command, press, wait, capture, connectWindow }) {
  const detail = report.bookmarkViewActions = { status: "running", host, checks: [], menus: [], products: [], limits: ["Synthetic local fixtures; trusted CDP input in hidden/offscreen/unfocused application windows.", "Graph runs use actual native/OPFS/cached-read-only storage. Native Web uses an owned local HTTP page and real native guests; WASM has no native Web provider.", "No OS clipboard, picker, external-browser launch, physical input or fresh latest-upstream equivalence claim."] };
  const main = { evaluate, command, press, wait }, modal = '.modal[data-core-dialog="bookmarks"]', row = '.menu [data-bookmark-view-action]', title = modal + ' [data-bookmark-field="title"]';
  let initial, popup, pages, originalBytes, latestBytes, coreBytes, coreInitial, enabledByFixture = false, failure, prepared = false;
  const configPath = directory && join(directory, ".obsidian", "bookmarks.json"), corePath = directory && join(directory, ".obsidian", "core-plugins.json");
  const pass = text => { detail.checks.push(text); report.checks.push(text); console.log("PASS " + text); };
  const idle = () => evaluate("(async()=>{await app.core.whenIdle();await app.workspace.whenIdle();return true})()");
  const pointer = async (client, selector, button = "left", disabled = false) => {
    const point = await client.evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e||!e.checkVisibility()||(!${disabled}&&e.disabled))throw Error('Missing bookmark control '+${q(selector)});e.scrollIntoView({block:'nearest',inline:'nearest'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return{x,y,reachable:b.width>0&&b.height>0&&e.contains(document.elementFromPoint(x,y))}})()`);
    assert.equal(point.reachable, true, selector);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await client.command("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, ...(type === "mouseMoved" ? {} : { button, clickCount: 1 }) });
  };
  const preserve = async () => { const r = await evaluate(invoke(bookmarkViewPeerExact)); assert.equal(r.exact, true); return r; };
  const menu = async (client, id, label, keyboard = false) => {
    const tab = `[data-tab-id=${q(id)}]`;
    if (keyboard) { await client.evaluate(`document.querySelector(${q(tab)}).focus()`); await client.press("F10", "F10", 121, 8); }
    else await pointer(client, tab, "right");
    await client.wait(`!!document.querySelector(${q(row)})`, "real view Bookmark menu");
    const r = await client.evaluate(`(()=>{const e=document.querySelector(${q(row)}),b=e.getBoundingClientRect();return{label:${q(label)},tag:e.tagName,title:e.dataset.menuTitle,disabled:e.disabled,icon:!!e.querySelector('svg path,svg rect,svg polyline'),count:document.querySelectorAll(${q(row)}).length,contained:b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight}})()`);
    assert.equal(r.tag, "BUTTON"); assert.equal(r.count, 1); assert.equal(r.icon, true); assert.equal(r.contained, true); detail.menus.push(r); await capture(label, { command: client.command }); return r;
  };
  const fill = async (client, value) => { await pointer(client, title); await client.press("a", "KeyA", 65, 2); await client.command("Input.insertText", { text: value }); };
  const save = async client => { await pointer(client, modal + ' [data-bookmark-action="save"]'); await client.wait(`!document.querySelector(${q(modal)})`, "real bookmark save acknowledgement"); await idle(); };
  const readback = async label => {
    const bytes = Buffer.from(await files.readFile(configPath)), data = JSON.parse(bytes.toString("utf8")); assert.equal(JSON.stringify(data), await evaluate("JSON.stringify(__bookmarkFileCase.book.document.data)"));
    const output = process.env.SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR; assert.ok(output, "A retained output directory is required for actual bookmark JSON"); const path = join(output, label + ".json"); await nodeFs.writeFile(path, bytes, { flag: "wx" }); detail.products.push({ label, path, sha256: sha(bytes), bytes: bytes.length }); latestBytes = bytes; return data;
  };
  try {
    if (!await evaluate("app.vault.readOnly")) originalBytes = Buffer.from(await files.readFile(configPath));
    await evaluate(invoke(beginBookmarkFiles, targetPath, "Bookmark view peer.md")); prepared = true; await evaluate(invoke(beginWindowRealmAudit)); initial = detail.initial = await evaluate(invoke(prepareBookmarkViews));
    if (!initial.readOnly) {
      assert.equal(await evaluate("app.markdownAutosave.enabled"), false); await pointer(main, `[data-leaf-id=${q(initial.peer)}] .cm-content`); await press("End", "End", 35, 2); await command("Input.insertText", { text: "\nUnwritten bookmark-view peer Ω" });
    }
    detail.peer = await evaluate(invoke(stampBookmarkViewPeer)); if (!initial.readOnly) { assert.equal(detail.peer.dirty, true); assert.ok(detail.peer.undo > 0); }
    const first = await menu(main, initial.graph, "bookmark-view-graph-main-dark"); assert.equal(first.title, "Bookmark..."); assert.equal(first.disabled, initial.readOnly); assert.equal((await preserve()).active, initial.peer);
    pass("Actual inactive Graph tab offers one painted Bookmark action for its own options without activating or changing the independent peer.");
    if (initial.readOnly) {
      const before = await evaluate("JSON.stringify(__bookmarkFileCase.book.document.data)"); await pointer(main, row, "left", true); await evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
      assert.equal(await evaluate(`!!document.querySelector(${q(modal)})`), false); assert.equal(await evaluate("JSON.stringify(__bookmarkFileCase.book.document.data)"), before); await press("Escape", "Escape", 27); await preserve();
      await evaluate("app.workspace.setActiveLeaf(__bookmarkFileCase.graph,{focus:false})"); assert.equal(await evaluate("app.commands.isRunnable('bookmarks:bookmark-current-view')"), false); await evaluate("app.workspace.setActiveLeaf(__bookmarkFileCase.peer,{focus:false})");
      pass("Genuine cached-read-only Graph Bookmark is a disabled native button: trusted input opens no writer and changes no data; the current-view writing command is unavailable.");
    } else {
      await press("Escape", "Escape", 27); await menu(main, initial.graph, "bookmark-view-graph-main-keyboard", true); await pointer(main, row); await wait(`!!document.querySelector(${q(modal)})`, "Graph bookmark dialog");
      assert.equal(await evaluate(`document.activeElement===document.querySelector(${q(title)})&&document.querySelector(${q(modal+' [data-bookmark-field="type"]')}).disabled`), true); await fill(main, "Synthetic Graph main Ω"); await capture("bookmark-view-graph-main-dialog"); await save(main); await preserve();
      const data = await readback("bookmark-view-graph-main-saved"), saved = data.items.find(item => item.title === "Synthetic Graph main Ω"); assert.ok(saved); assert.deepEqual(saved.options, initial.options); assert.equal(saved.type, "graph"); assert.deepEqual(data.future, { keep: "original" });
      await menu(main, initial.graph, "bookmark-view-graph-new-snapshot"); assert.equal(detail.menus.at(-1).title, "Bookmark..."); await press("Escape", "Escape", 27); assert.equal(await evaluate(`__bookmarkFileCase.graph.view.actionsEl.querySelectorAll('[data-bookmark-view-header]').length`), 0);
      pass("Keyboard-opened Graph Bookmark saves exact captured options and unknown configuration fields; an existing Graph snapshot does not invent an Edit action or filled Graph header.");
    }
    detail.popup = await evaluate("(async()=>{const p=__bookmarkFileCase,l=p.w.getLeaf('window');p.owned.push(l);p.bookmarkPopup=l;p.bookmarkExtra.popupWindow=l.getRoot();p.bookmarkExtra.popupSurface=l.getRoot().surface;await l.setViewState({type:'graph',state:{options:p.graph.view.getOptions()},active:false});p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle();return{id:l.id,name:l.getRoot().surface.name}})()");
    popup = await connectWindow(detail.popup.name); assert.equal(await popup.evaluate("window.name"), detail.popup.name);
    await menu(popup, detail.popup.id, "bookmark-view-graph-popup-dark"); assert.equal(detail.menus.at(-1).disabled, initial.readOnly); assert.equal((await preserve()).active, initial.peer);
    if (!initial.readOnly) {
      await pointer(popup, row); await popup.wait(`!!document.querySelector(${q(modal)})`, "popup Graph dialog"); assert.equal(await evaluate(`!!document.querySelector(${q(modal)})`), false);
      assert.equal(await popup.evaluate(`document.activeElement===document.querySelector(${q(title)})`), true); await fill(popup, "Synthetic Graph popup Ω"); await capture("bookmark-view-graph-popup-dialog", { command: popup.command }); await save(popup); await preserve();
      const data = await readback("bookmark-view-graph-popup-saved"); assert.equal(data.items.filter(item => item.type === "graph").length, 2); assert.deepEqual(data.items.find(item => item.title === "Synthetic Graph popup Ω").options, initial.options);
      pass("Actual inactive popup Graph Bookmark opens and saves its fixed-target title-focused dialog in that popup, preserving the main peer and independent Graph snapshots.");
    } else { await popup.press("Escape", "Escape", 27); pass("The actual cached-read-only popup Graph keeps the offered Bookmark button disabled with no dialog or vault write."); }
    await evaluate("app.appearance.mode='moonstone';app.appearance.applyMode()"); await popup.command("Emulation.setDeviceMetricsOverride", { width: 420, height: 600, deviceScaleFactor: 1, mobile: false });
    await menu(popup, detail.popup.id, "bookmark-view-graph-popup-light-narrow"); await popup.press("Escape", "Escape", 27); await popup.command("Emulation.clearDeviceMetricsOverride"); await evaluate("app.appearance.mode='obsidian';app.appearance.applyMode()"); await preserve();
    pass("Actual popup Graph menus retain painted, contained Bookmark controls in transient light mode at 420px; theme and viewport changes preserve the independent editor.");
    detail.cover = await evaluate("(async()=>{const p=__bookmarkFileCase,l=p.w.createTab(p.bookmarkPopup.parent);p.owned.push(l);await l.openFile(p.files[0]);p.bookmarkCover=l;p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle();return l.id})()");
    await pointer(popup, `[data-tab-id=${q(detail.popup.id)}]`, "right"); await popup.wait('!!document.querySelector(".menu[role=menu]")', "hidden Graph tab menu"); assert.equal(await popup.evaluate(`document.querySelectorAll(${q(row)}).length`), 0); await capture("bookmark-view-hidden-graph-tab", { command: popup.command }); await popup.press("Escape", "Escape", 27);
    await evaluate("(async()=>{const p=__bookmarkFileCase;await p.w.closeLeaf(p.bookmarkCover);p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle()})()"); await preserve(); pass("A genuinely hidden Graph tab omits the pane-specific Bookmark contribution and retains its ordinary tab menu.");
    if (host === "desktop") {
      if (!await evaluate('app.core.isEnabled("webviewer")')) { coreBytes = await nodeFs.readFile(corePath); coreInitial = JSON.parse(coreBytes); await evaluate('app.core.setEnabled("webviewer",true)'); enabledByFixture = true; }
      pages = await createWebViewerPages(() => "");
      detail.web = await evaluate(`(async()=>{const p=__bookmarkFileCase,l=p.w.createTab(p.source.parent);p.owned.push(l);p.bookmarkWeb=l;await l.setViewState({type:'webviewer',state:{url:${q(pages.origin+'/reader-menu')}},active:true});p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle();return{id:l.id}})()`);
      await wait("Boolean(__bookmarkFileCase.bookmarkWeb.view.getBookmarkTarget())", "real committed native Web bookmark target"); const webUrl = await evaluate("__bookmarkFileCase.bookmarkWeb.view.getState().url");
      await menu(main, detail.web.id, "bookmark-view-web-main-menu"); assert.equal(detail.menus.at(-1).title, "Bookmark..."); await pointer(main, row); await wait(`!!document.querySelector(${q(modal)})`, "native Web bookmark dialog");
      assert.equal(await evaluate(`document.querySelector(${q(modal+' [data-bookmark-field="target"]')}).value`), webUrl); await fill(main, "Synthetic Web main Ω"); await capture("bookmark-view-web-main-add-dialog"); await save(main); await preserve();
      const header = `[data-bookmark-view-header=${q(detail.web.id)}]`; await wait(`document.querySelector(${q(header)})?.checkVisibility()`, "actual saved URL header indicator"); assert.equal(await evaluate(`document.querySelector(${q(header)}).getAttribute('aria-pressed')`), "true");
      await pointer(main, header); await wait(`!!document.querySelector(${q(modal)})`, "URL header Edit bookmark"); assert.equal((await preserve()).active, initial.peer); await fill(main, "Synthetic Web edited Ω"); await capture("bookmark-view-web-main-header-edit"); await save(main);
      const data = await readback("bookmark-view-web-main-edited"), matches = data.items.filter(item => item.type === "url" && item.url === webUrl); assert.equal(matches.length, 1); assert.equal(matches[0].title, "Synthetic Web edited Ω"); await preserve();
      pass("Actual native Web Bookmark captures its committed URL/title; the saved filled header opens Edit without peer activation, and real saving updates the one URL item with exact persisted JSON.");
      await evaluate("app.workspace.setActiveLeaf(__bookmarkFileCase.bookmarkWeb,{focus:false});app.commands.execute('bookmarks:bookmark-current-view')"); await wait(`!!document.querySelector(${q(modal)})`, "actual current-view edit command"); assert.equal(await evaluate(`document.querySelector(${q(modal)}).getAttribute('aria-label')`), "Edit bookmark"); await press("Escape", "Escape", 27);
      await evaluate("app.commands.execute('bookmarks:unbookmark-current-view')"); await wait(`!!document.querySelector(${q(modal+' [data-bookmark-action="confirm-remove"]')})`, "reviewed current-view URL removal"); await capture("bookmark-view-web-main-remove-command"); await pointer(main, modal+' [data-bookmark-action="confirm-remove"]'); await wait(`!document.querySelector(${q(modal)})`, "URL removal acknowledgement"); await idle(); await evaluate("app.workspace.setActiveLeaf(__bookmarkFileCase.peer,{focus:false})"); assert.equal(await evaluate(`document.querySelector(${q(header)})?.checkVisibility()`), false); await preserve();
      pass("Actual current-view command edits the existing URL instead of duplicating it; the removal command uses its real review and hides the header only after acknowledged removal.");
      await evaluate(`(async()=>{const p=__bookmarkFileCase;await p.bookmarkPopup.setViewState({type:'webviewer',state:{url:${q(pages.origin+'/reader-next')}},active:false});p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle()})()`); await wait("Boolean(__bookmarkFileCase.bookmarkPopup.view.getBookmarkTarget())", "real committed popup Web target");
      const popupUrl = await evaluate("__bookmarkFileCase.bookmarkPopup.view.getState().url"); await menu(popup, detail.popup.id, "bookmark-view-web-popup-menu"); await pointer(popup, row); await popup.wait(`!!document.querySelector(${q(modal)})`, "popup Web bookmark dialog"); assert.equal(await evaluate(`!!document.querySelector(${q(modal)})`), false); assert.equal(await popup.evaluate(`document.querySelector(${q(modal+' [data-bookmark-field="target"]')}).value`), popupUrl);
      await fill(popup, "Synthetic Web popup Ω"); await capture("bookmark-view-web-popup-dialog", { command: popup.command }); await save(popup); await preserve();
      const popupHeader = `[data-bookmark-view-header=${q(detail.popup.id)}]`; await popup.wait(`document.querySelector(${q(popupHeader)})?.checkVisibility()`, "popup saved URL header"); await pointer(popup, popupHeader); await popup.wait(`!!document.querySelector(${q(modal)})`, "popup URL header edit"); await capture("bookmark-view-web-popup-header-edit", { command: popup.command }); await popup.press("Escape", "Escape", 27);
      const popupData = await readback("bookmark-view-web-popup-saved"); assert.equal(popupData.items.filter(item => item.type === "url" && item.url === popupUrl).length, 1); assert.equal(popupData.items.filter(item => item.type === "url" && item.url === webUrl).length, 0); await preserve();
      pass("Actual inactive popup Web Bookmark and filled-header Edit retain the popup's own committed URL/document while main has no dialog and the independent draft stays exact.");
    }
    if (!initial.readOnly) {
      detail.organizer = await evaluate("(async()=>{const p=__bookmarkFileCase,l=p.w.createTab(p.source.parent);p.owned.push(l);await l.setViewState({type:'bookmarks',state:{},active:false});p.w.setActiveLeaf(l,{focus:false});await p.w.whenIdle();return l.id})()");
      for (const name of ["Synthetic Graph main Ω", "Synthetic Graph popup Ω", ...(host === "desktop" ? ["Synthetic Web popup Ω"] : [])]) {
        const address = await evaluate(`(()=>{const e=__bookmarkFileCase.book.entries().find(e=>e.item.title===${q(name)});if(!e)throw Error('Missing known fixture bookmark');return e.address.join('.')})()`);
        const selector = `[data-leaf-id=${q(detail.organizer)}] [data-bookmark-address=${q(address)}]`; await main.evaluate(`document.querySelector(${q(selector)}).focus()`); await press("Delete", "Delete", 46); await wait(`!!document.querySelector(${q(modal+' [data-bookmark-action="confirm-remove"]')})`, "actual synthetic bookmark removal review"); await pointer(main, modal+' [data-bookmark-action="confirm-remove"]'); await wait(`!document.querySelector(${q(modal)})`, "synthetic bookmark removal acknowledgement"); await idle();
      }
      assert.equal(await evaluate("JSON.stringify(__bookmarkFileCase.book.document.data)===__bookmarkFileCase.originalData"), true); latestBytes = Buffer.from(await files.readFile(configPath)); detail.configuration = { before: sha(originalBytes), afterReviewedRemovals: sha(latestBytes), logicalDataExact: true, physicalRestoreNeeded: !originalBytes.equals(latestBytes) };
      assert.deepEqual(Buffer.from(await files.readFile(configPath)), latestBytes); if (!originalBytes.equals(latestBytes)) await files.writeFile(configPath, originalBytes); await evaluate("__bookmarkFileCase.book.reload()"); assert.deepEqual(Buffer.from(await files.readFile(configPath)), originalBytes); detail.configuration.physicalBytesRestored = true; await evaluate("app.workspace.setActiveLeaf(__bookmarkFileCase.peer,{focus:false})"); await preserve();
      pass("Actual reviewed removals restore all original bookmark items/unknown fields; only acknowledged synthetic configuration bytes are restored before the real provider reloads, preserving exact source bytes and independent drafts.");
    }
    detail.status = "passed";
  } catch (error) {
    failure = error; detail.status = "failed"; detail.error = error.stack ?? String(error);
    try { detail.failureState = await evaluate(`(()=>{const p=globalThis.__bookmarkFileCase;if(!p)return{absent:true};return{coreBusy:app.core.busy,changingFiles:p.w.isChangingFiles,changingLayout:p.w.isChangingLayout,webEnabled:app.core.isEnabled('webviewer'),leaves:[p.graph,p.bookmarkWeb,p.bookmarkPopup].filter(Boolean).map(l=>{const v=l.view,d=v.containerEl.ownerDocument;return{id:l.id,type:v.getViewType(),visible:l.isVisible(),loaded:v.isLoaded,leafBusy:l.isBusy,registered:typeof p.w.registeredViewCreators[v.getViewType()]==='function',canUse:p.w.canUseLeaf(l),connected:v.containerEl.isConnected,contentConnected:v.contentEl?.isConnected,documentMain:d===document,documentClosed:d.defaultView?.closed,popupRegistered:p.w.windows.some(w=>w.surface?.document===d),created:v.created,disposed:v.disposed,url:v.url,title:v.title,loading:v.loading,navigation:v.navigationId,message:v.message?.textContent,nativeProvider:v.provider===app.core.getEnabledPluginById('webviewer'),bookmarkTarget:typeof v.getBookmarkTarget==='function'?!!v.getBookmarkTarget():null}}),originals:p.original.map(o=>({id:o.leaf.id,sameView:o.leaf.view===o.view,sameParent:o.leaf.parent===o.parent,sameRoot:o.leaf.getRoot()===o.root,sameState:JSON.stringify(o.view.getState())===o.state,sameHistory:JSON.stringify(o.leaf.history)===o.history,sameFile:o.view.file===o.file,sameDocument:o.view.containerEl.ownerDocument===o.document,sameSession:o.view.session===o.session,sameSaved:o.view.session?.document===o.saved,sameEditor:o.view.editor===o.editor,sameCM:o.view.editor?.cm===o.cm,sameCMDoc:o.view.editor?.cm.state.doc===o.doc,sameText:o.view.editor?.getValue()===o.text}))}})()`); } catch (diagnosticError) { detail.diagnosticError = String(diagnosticError); }
    try { await capture("bookmark-view-failure", popup ? { command: popup.command } : {}); } catch (captureError) { detail.captureError = String(captureError); }
  }
  finally {
    try { if (popup) { await popup.press("Escape", "Escape", 27); await popup.command("Emulation.clearDeviceMetricsOverride"); } await press("Escape", "Escape", 27); if (prepared) { detail.cleanup = await evaluate(`(${finishBookmarkViewFixture.toString()})(${finishBookmarkFiles.toString()})`); for (const [key, value] of Object.entries(detail.cleanup)) assert.equal(value, true, key); detail.realmAudit = await evaluate(invoke(finishWindowRealmAudit)); assert.equal(detail.realmAudit.restored, true); for (const r of detail.realmAudit.records) { assert.deepEqual(r.errors, []); assert.equal(r.pageHidden, true); } } }
    catch (error) { detail.status = "failed"; detail.cleanupError = error.stack ?? String(error); failure ??= error; }
    popup?.disconnect();
    if (enabledByFixture) { try { await evaluate('app.core.setEnabled("webviewer",false)'); const current = JSON.parse(await nodeFs.readFile(corePath)); assert.equal(current.webviewer, false); if (!Object.hasOwn(coreInitial, "webviewer")) delete current.webviewer; assert.deepEqual(current, coreInitial); await nodeFs.writeFile(corePath, coreBytes); } catch (error) { detail.status = "failed"; detail.coreRestoreError = error.stack ?? String(error); failure ??= error; } }
    await pages?.close();
  }
  if (failure) throw failure;
  return detail;
}
