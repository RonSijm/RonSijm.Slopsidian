import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const q = JSON.stringify;
const call = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;

function beginPaneMenu(id, token) {
  if (globalThis.__paneMenuProbe) throw Error("A pane menu probe already owns this page");
  const w = app.workspace, leaf = w.getLeafById(id), view = leaf?.view;
  if (!leaf || !view?.file || !view.editor || !w.canUseLeaf(leaf)) throw Error("Pane menu acceptance needs an idle, live Markdown owner");
  const cm = view.editor.cm, commands = app.plugins.modules["@codemirror/commands"];
  const p = globalThis.__paneMenuProbe = { leaf, view, file: view.file, path: view.file.path, root: app.vault.getRoot(), tree: w.rootSplit, parent: leaf.parent,
    cm, doc: cm.state.doc, text: cm.state.doc.toString(), selection: JSON.stringify(cm.state.selection.toJSON()), undo: commands.undoDepth(cm.state), redo: commands.redoDepth(cm.state),
    history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex, mode: view.getEditingMode(), source: view.isSourceMode,
    rightCollapsed: w.rightSplit.collapsed, ids: w.leaves().map(l => l.id), widths: [w.leftSplit.width, w.rightSplit.width],
    oldHook: view.onPaneMenu, ownHook: Object.hasOwn(view, "onPaneMenu"), calls: [], files: [], leaves: [], probeActions: 0, tabCalls: [], tabActions: 0, tabHooks: [], clone: null, peer: null, stale: null, refs: [], token };
  p.installTabHook = (target, owner) => {
    const old = target.onTabMenu, own = Object.hasOwn(target, "onTabMenu"); p.tabHooks.push({target,old,own});
    target.onTabMenu = function(menu) {
      p.tabCalls.push({owner,visible:this.leaf.isVisible(),sameView:this===target});old.call(this,menu);
      menu.addItem(item=>item.setTitle("Tab menu probe").setIcon("test-tube").setSection("view").onClick(()=>{p.tabActions++;p.tabClosedAtCallback=!document.querySelector(".menu")}));
    };
  };
  p.installTabHook(view,"source");
  view.containerEl.dataset.paneMenuSmoke = token; leaf.tabHeaderEl.dataset.paneTabSmoke = token;
  view.onPaneMenu = function(menu, source) {
    p.calls.push({ source, sameView: this === view }); p.oldHook.call(this, menu, source);
    menu.addItem(item => item.setTitle("Pane menu probe").setIcon("test-tube").setSection("view").onClick(() => {
      p.probeActions++; p.closedAtCallback = !document.querySelector(".menu");
    }));
  };
  p.refs.push(w.on("file-menu", (menu, file, source, owner) => p.files.push({ source, file: file === p.file, leaf: owner === leaf, sameMenu: !!menu })));
  p.refs.push(w.on("leaf-menu", (menu, owner) => {
    p.leaves.push({ leaf: owner === leaf, clone: owner === p.clone });
    if (owner === p.clone) p.stale = menu.entries.find(i => i.dom?.dataset.menuTitle === "Reading view")?.callback;
  }));
  if (!w.rightSplit.collapsed) w.rightSplit.collapse();
  w.setActiveLeaf(leaf, { focus: false }); view.setEditingMode("source", false);
  return { readonly: app.vault.readOnly, widths: p.widths, id, token };
}
function paneMenuLedger() {
  const p = globalThis.__paneMenuProbe, w = app.workspace, cm = p.view.editor.cm, commands = app.plugins.modules["@codemirror/commands"];
  return { leaf: w.getLeafById(p.leaf.id) === p.leaf, view: p.leaf.view === p.view && p.view.isLoaded, file: p.view.file === p.file && p.file.path === p.path && app.vault.getFileByPath(p.path) === p.file,
    root: app.vault.getRoot() === p.root && w.rootSplit === p.tree, cm: cm === p.cm, doc: cm.state.doc === p.doc, text: cm.state.doc.toString() === p.text,
    selection: JSON.stringify(cm.state.selection.toJSON()) === p.selection, undo: commands.undoDepth(cm.state) === p.undo, redo: commands.redoDepth(cm.state) === p.redo,
    history: JSON.stringify(p.leaf.history) === p.history && p.leaf.historyIndex === p.historyIndex };
}
async function finishPaneMenu() {
  const p = globalThis.__paneMenuProbe; if (!p) return null;
  for (const ref of p.refs) app.workspace.offref(ref);
  // Restore the exact inherited/own hook and close only this probe's optional split.
  if (p.ownHook) p.view.onPaneMenu = p.oldHook; else delete p.view.onPaneMenu;
  for (const hook of p.tabHooks) { if(hook.own)hook.target.onTabMenu=hook.old;else delete hook.target.onTabMenu; }
  if (p.peer && app.workspace.getLeafById(p.peer.id) === p.peer) await app.workspace.closeLeaf(p.peer);
  if (p.clone && app.workspace.getLeafById(p.clone.id) === p.clone) await app.workspace.closeLeaf(p.clone);
  if (app.workspace.getLeafById(p.leaf.id) !== p.leaf || p.leaf.view !== p.view) throw Error("The original pane was replaced during the menu probe");
  p.view.editor.closeSearch(); p.view.reading.search?.close();
  p.view.setEditingMode(p.source ? "source" : "live-preview", false); if (p.mode === "preview") p.view.setMode("preview", false);
  app.workspace.setActiveLeaf(p.leaf, { focus: false });
  if (p.rightCollapsed !== app.workspace.rightSplit.collapsed) { if(p.rightCollapsed)app.workspace.rightSplit.collapse();else app.workspace.rightSplit.expand(); }
  delete p.view.containerEl.dataset.paneMenuSmoke; delete p.leaf.tabHeaderEl.dataset.paneTabSmoke;
  await app.workspace.flushLayout(); await app.configuration.whenIdle();
  return { mode: p.view.getEditingMode(), modeRestored: p.view.getEditingMode() === p.mode, hookRestored: p.view.onPaneMenu === p.oldHook, tabHooksRestored: p.tabHooks.every(hook=>hook.target.onTabMenu===hook.old), tabCalls: p.tabCalls, tabActions: p.tabActions,
    leavesRestored: app.workspace.leaves().length === p.ids.length && p.ids.every(id => app.workspace.getLeafById(id)), calls: p.calls, files: p.files, leaves: p.leaves,
    probeActions: p.probeActions, closedAtCallback: p.closedAtCallback, retainedCallbackRefused: p.retainedCallbackRefused, stale: p.stale ? "retired" : null };
}

/** Trusted renderer input in the actual hidden native/WASM application; no OS picker or native window activation. */
export async function checkPaneMenus({ host, leafId, report, evaluate, click, press, command, wait, capture }) {
  const detail = report.paneMenus = { status: "running", host, checks: [], observations: {}, cleanupErrors: [] };
  const pass = message => { detail.checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  const token = randomUUID(), scope = `[data-pane-menu-smoke=${q(token)}]`, button = scope + ' [data-workspace-action="pane-options"]';
  const row = title => `.menu [data-menu-title=${q(title)}]`;
  const open = async () => { await click(button); await wait(`document.querySelector('.menu')?.dataset.paneMenu===${q(leafId)}`, "actual owned pane dropdown"); };
  const context = async selector => {
    const point = await evaluate(`(()=>{const e=document.querySelector(${q(selector)});e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect(),x=r.x+Math.min(18,r.width/2),y=r.y+r.height/2;return{x,y,reachable:e.contains(document.elementFromPoint(x,y))}})()`);
    assert.equal(point.reachable, true);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, ...(type === "mouseMoved" ? {} : { button: "right", clickCount: 1 }) });
    await wait(`Boolean(document.querySelector(${q(row("Close"))}))`, "trusted tab context menu");
  };
  const idle = () => evaluate("(async()=>{await app.core.whenIdle();await app.workspace.whenIdle();return true})()");
  let begun = false, failure;
  try {
    detail.initial = await evaluate(call(beginPaneMenu, leafId, token)); begun = true; await idle();
    assert.deepEqual(detail.initial.widths, [300, 300]);
    pass("A fresh regular host uses the reference-backed 300px left/right sidebar defaults; explicit saved-width restoration is covered separately by the real public restore method.");
    await open();
    const inventory = detail.observations.editing = await evaluate(`({rows:[...document.querySelectorAll('.menu [data-menu-title]')].map(e=>{const svg=e.querySelector('.menu-item-icon svg');return{title:e.dataset.menuTitle,checked:e.getAttribute('aria-checked'),disabled:e.disabled,icon:!!svg,inline:!!svg&&!svg.querySelector('use'),glyph:svg&&[...svg.classList].find(c=>c.startsWith('lucide-')),shapes:svg?.querySelectorAll('path,line,rect,circle,ellipse,polyline,polygon').length??0}}),picker:!!document.querySelector('#desktop-picker')?.open,expanded:document.querySelector(${q(button)}).getAttribute('aria-expanded'),registeredIcons:app.plugins.modules.obsidian.getIconIds().length})`);
    assert.equal(inventory.picker, false); assert.equal(inventory.expanded, "true");
    assert.ok(inventory.registeredIcons>1000,"Core icon catalogs are available without a community plugin");
    for (const title of ["Reading view", "Source mode", "Split right", "Split down", "Rename...", "Delete file", "Find...", "Replace..."]) assert.ok(inventory.rows.some(r => r.title === title && r.icon && r.inline && r.shapes>0 && r.glyph), title);
    assert.equal(await evaluate(`!!document.querySelector(${q(row("Source mode")+" .menu-item-check svg path")})&&!document.querySelector(${q(row("Source mode")+" .menu-item-check svg use")})`),true,"The checked state has an inline canonical SVG shape");
    assert.equal(inventory.rows.find(r => r.title === "Source mode").checked, "true");
    await capture("pane-editing");
    pass("The actual pane ellipsis opens an anchored icon menu with checked view modes, splits, file actions and Find/Replace, without opening the former command-picker dialog.");
    await click(row("Pane menu probe")); await wait("__paneMenuProbe.probeActions===1&&!document.querySelector('.menu')", "owned view-menu probe action");
    assert.equal(await evaluate("__paneMenuProbe.closedAtCallback"), true);
    assert.equal(await evaluate("__paneMenuProbe.files.some(e=>e.source==='more-options'&&e.file&&e.leaf)&&__paneMenuProbe.leaves.some(e=>e.leaf)"), true);
    pass("The real View.onPaneMenu hook receives more-options and file-menu/leaf-menu receive the original file and leaf; an explicit fixture action runs once after dismissal.");

    await open(); await click(row("Source mode")); await wait("__paneMenuProbe.view.getEditingMode()==='live-preview'", "menu changes Source to Live Preview");
    await open(); assert.equal(await evaluate(`document.querySelector(${q(row("Source mode"))}).getAttribute('aria-checked')`), "false");
    await click(row("Source mode")); await wait("__paneMenuProbe.view.getEditingMode()==='source'", "menu restores Source mode");
    pass("Trusted Source mode selections toggle the real Source/Live Preview modes and their checkbox state without editing the note.");
    await open(); await click(row("Reading view")); await wait("__paneMenuProbe.view.getMode()==='preview'", "menu changes to Reading view");
    await open(); assert.equal(await evaluate(`document.querySelector(${q(row("Reading view"))}).getAttribute('aria-checked')`), "true");
    assert.equal(await evaluate(`!document.querySelector(${q(row("Source mode"))})&&document.querySelector(${q(row("Replace..."))}).disabled`), true);
    await capture("pane-reading"); await click(row("Find..."));
    await wait(`${q(scope)}&&document.querySelector(${q(scope + " [data-reading-search-query]")})===document.activeElement`, "Find opens the actual focused Reading search");
    await press("Escape", "Escape", 27); await wait(`!document.querySelector(${q(scope + " [data-reading-search]")})`, "Reading Find closes with Escape");
    await open(); await click(row("Reading view")); await wait("__paneMenuProbe.view.getEditingMode()==='source'", "Reading returns to the real Source view");
    pass("Reading view is checked, Source mode is absent and Replace is disabled; Find opens its actual Reading search, Escape closes it, and the menu returns to Source.");

    await open();
    if (detail.initial.readonly) {
      assert.equal(await evaluate(`document.querySelector(${q(row("Rename..."))}).disabled&&document.querySelector(${q(row("Delete file"))}).disabled&&document.querySelector(${q(row("Replace..."))}).disabled`), true);
      await press("Escape", "Escape", 27);
      pass("The actual read-only GitHub pane visibly disables Rename, Delete and Replace while retaining Find and view-mode navigation; no source write is requested.");
    } else {
      await click(row("Rename...")); await wait('document.querySelector("[data-file-dialog=rename]")?.isConnected', "real Rename confirmation dialog");
      await press("Escape", "Escape", 27); await wait('!document.querySelector("[data-file-dialog=rename]")', "Rename cancels without applying");
      pass("Rename opens the existing guarded confirmation dialog for the owned note and Escape cancels without a file operation.");
    }
    const tab = `[data-pane-tab-smoke=${q(token)}]`;
    await context(tab);
    await wait(`document.querySelector(${q(row("Close"))})&&document.querySelector(${q(row("Reading view"))})`, "real tab-header context menu composes view actions");
    assert.equal(await evaluate("__paneMenuProbe.calls.some(e=>e.source==='tab-header'&&e.sameView)&&__paneMenuProbe.files.some(e=>e.source==='tab-header'&&e.file&&e.leaf)"), true);
    assert.equal(await evaluate("__paneMenuProbe.tabCalls.some(e=>e.owner==='source'&&e.visible&&e.sameView)"),true);
    await click(row("Tab menu probe"));await wait("__paneMenuProbe.tabActions===1&&__paneMenuProbe.tabClosedAtCallback&&!document.querySelector('.menu')","a real public onTabMenu fixture action dismisses before dispatch");
    pass("A trusted tab-header context menu keeps its existing Close/Pin/Move actions and composes the view's pane actions with tab-header and the exact file/leaf owner.");
    pass("The real public onTabMenu extension contributes its own icon row, receives the original view and runs its explicit fixture action once after menu dismissal.");

    await open(); await click(row("Split right")); await wait("app.workspace.getLeavesOfType('markdown').some(l=>!__paneMenuProbe.ids.includes(l.id)&&l.view.file===__paneMenuProbe.file)", "real Split right creates a shared-note view");
    const cloneId = await evaluate("(()=>{const p=__paneMenuProbe;p.clone=app.workspace.getLeavesOfType('markdown').find(l=>!p.ids.includes(l.id)&&l.view.file===p.file);p.installTabHook(p.clone.view,'clone');p.clone.view.containerEl.dataset.paneCloneSmoke=p.token;p.clone.tabHeaderEl.dataset.paneCloneTabSmoke=p.token;return p.clone.id})()");
    await idle(); await capture("pane-split");
    await click(`[data-pane-clone-smoke=${q(token)}] [data-workspace-action="pane-options"]`); await wait("typeof __paneMenuProbe.stale==='function'", "retain a real split-pane callback");
    await press("Escape", "Escape", 27);

    const peerId = await evaluate("(async()=>{const p=__paneMenuProbe,w=app.workspace;w.setActiveLeaf(p.clone,{focus:false});p.peer=w.getLeaf('tab');p.peer.tabHeaderEl.dataset.panePeerSmoke=p.token;await p.peer.setViewState({type:'empty',state:{},active:true});return p.peer.id})()");
    await idle();
    await wait("__paneMenuProbe.leaf.isVisible()&&!__paneMenuProbe.clone.isVisible()&&app.workspace.activeLeaf===__paneMenuProbe.peer", "a visible source beside an active empty pane and hidden Markdown tab");
    await context(tab);
    const peerMenu = detail.observations.visibleInactive = await evaluate(`(()=>{const p=__paneMenuProbe;return{ownerVisible:p.leaf.isVisible(),activePeer:app.workspace.activeLeaf===p.peer,peerType:p.peer.view.getViewType(),property:document.querySelector(${q(row("Add property"))})?.disabled,export:document.querySelector(${q(row("Export to PDF..."))})?.disabled,source:p.calls.at(-1)?.source}})()`);
    assert.deepEqual(peerMenu, { ownerVisible: true, activePeer: true, peerType: "empty", property: detail.initial.readonly, export: false, source: "tab-header" });
    await capture("tab-visible-inactive");
    pass("Right-clicking a visible nonactive note beside an active empty pane keeps that peer active while offering owner-specific Export and writable-only Add property.");
    if (detail.initial.readonly) {
      await press("Escape", "Escape", 27);
      assert.equal(await evaluate("!document.querySelector('[data-core-dialog=properties]')&&app.workspace.activeLeaf===__paneMenuProbe.peer"), true);
      pass("The read-only browser menu keeps Add property disabled without opening a dialog or activating the offered note.");
    } else {
      await click(row("Add property"));
      await wait("document.querySelector('[data-core-dialog=properties] [data-property-field=name]')===document.activeElement&&app.workspace.activeLeaf===__paneMenuProbe.leaf", "Add property activates its exact owner and opens the real dialog");
      await capture("tab-owner-property"); await press("Escape", "Escape", 27); await idle();
      await wait("!document.querySelector('[data-core-dialog=properties]')", "owned Add property dialog cancels without applying");
      pass("Selecting Add property activates the offered note only on invocation, opens its real Properties dialog and cancels without editing the note.");
    }
    const hiddenBefore = await evaluate("(()=>{const p=__paneMenuProbe;return{active:app.workspace.activeLeaf.id,selected:p.clone.parent.children[p.clone.parent.currentTab].id,calls:p.calls.length,files:p.files.length,leaves:p.leaves.length,tabs:p.tabCalls.length}})()");
    const supportsWindow = await evaluate("app.workspace.popoutSupport().ok");
    await context(`[data-pane-clone-tab-smoke=${q(token)}]`);
    const hiddenMenu = detail.observations.hiddenTab = await evaluate("(()=>{const p=__paneMenuProbe;return{active:app.workspace.activeLeaf.id,selected:p.clone.parent.children[p.clone.parent.currentTab].id,calls:p.calls.length,files:p.files.length,leaves:p.leaves.length,tabs:p.tabCalls.length,visible:p.clone.isVisible(),rows:[...document.querySelectorAll('.menu [data-menu-title]')].map(e=>e.dataset.menuTitle)}})()");
    assert.deepEqual(hiddenMenu, { ...hiddenBefore, tabs:hiddenBefore.tabs+1, visible: false, rows: ["Close", "Close others", "Close tabs after", "Close all", "Pin", "Move tab", "Link tab", ...(supportsWindow ? ["Move to new window"] : []), "Copy path", "Tab menu probe"] });
    assert.equal(await evaluate("__paneMenuProbe.tabCalls.at(-1).owner==='clone'&&!__paneMenuProbe.tabCalls.at(-1).visible&&__paneMenuProbe.tabCalls.at(-1).sameView"),true);
    await capture("tab-hidden"); await press("Escape", "Escape", 27);
    pass("A trusted right-click on an inactive Markdown tab retains Close/Pin/Move and the explicit tab-hook extension, emits no pane/file/leaf hooks, and preserves both active pane and selected tab.");
    await click(`[data-pane-peer-smoke=${q(token)}] .workspace-tab-header-inner-close-button`);
    await wait(`!app.workspace.getLeafById(${q(peerId)})&&__paneMenuProbe.clone.isVisible()`, "closing the disposable empty tab restores its original Markdown tab");
    await click(`[data-pane-clone-tab-smoke=${q(token)}] .workspace-tab-header-inner-close-button`); await wait(`!app.workspace.getLeafById(${q(cloneId)})`, "actual split tab Close retires only its owner");
    pass("Split right creates an actual second view of the same note; the real tab Close removes only that split and restores the original pane.");
    const stale = await evaluate("(()=>{const p=__paneMenuProbe;try{p.stale();return{refused:false}}catch(e){p.retainedCallbackRefused=true;return{refused:true,message:e.message}}})()");
    assert.equal(stale.refused, true); assert.match(stale.message, /pane or its file changed/);
    for (const [name, value] of Object.entries(await evaluate(call(paneMenuLedger)))) assert.equal(value, true, "Original source ledger: " + name);
    pass("A retained callback from the closed split refuses before dispatch; the original view, file, CodeMirror document, selection, Undo/Redo and navigation history remain exact.");
    detail.status = "passed";
  } catch (error) { failure = error; detail.status = "failed"; detail.error = String(error.stack ?? error); }
  finally {
    if (begun) {
      try { await press("Escape", "Escape", 27); detail.restored = await evaluate(call(finishPaneMenu)); assert.equal(detail.restored.modeRestored, true); assert.equal(detail.restored.hookRestored, true); assert.equal(detail.restored.tabHooksRestored,true); assert.equal(detail.restored.leavesRestored, true); }
      catch(error){detail.cleanupErrors.push(String(error.stack??error));failure??=error;detail.status="failed"}
      try { await evaluate("delete globalThis.__paneMenuProbe;true"); } catch(error){detail.cleanupErrors.push(String(error));failure??=error;detail.status="failed"}
    }
    detail.completedAt = new Date().toISOString();
  }
  if (failure) throw failure;
}
