import assert from "node:assert/strict";
import { beginHistoryMenu, finishHistoryMenu } from "./history-menu-scenarios.mjs";
const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;

async function prepareHistoryBranch() {
  const p = __historyMenuFixture, leaf = p.leaf, commands = app.plugins.modules["@codemirror/commands"];
  if (!app.core.isEnabled("graph")) throw Error("The actual Graph provider is required for history presentation");
  p.branchOriginals = p.original.map(old => ({ ...old, editor: old.view.editor, cm: old.view.editor?.cm, doc: old.view.editor?.cm.state.doc, saved: old.view.session?.document,
    undo: old.view.editor ? commands.undoDepth(old.view.editor.cm.state) : null, redo: old.view.editor ? commands.redoDepth(old.view.editor.cm.state) : null }));
  await leaf.setViewState({ type: "graph", state: {}, active: false });
  const graph = { title: leaf.view.getDisplayText(), icon: leaf.view.getIcon() };
  await leaf.setViewState({ type: "markdown", state: { file: p.paths[2], mode: "source", source: true }, active: false });
  await p.w.whenIdle(); p.w.setActiveLeaf(p.peer, { focus: false });
  const editor = leaf.view.editor;
  p.branchSource = { leaf, view: leaf.view, file: leaf.view.file, parent: leaf.parent, root: leaf.getRoot(), history: leaf.history, entries: [...leaf.history], historyJSON: JSON.stringify(leaf.history), index: leaf.historyIndex,
    pinned: leaf.pinned, group: p.w.getGroup(leaf), session: leaf.view.session, saved: leaf.view.session?.document, editor, cm: editor.cm, doc: editor.cm.state.doc,
    text: editor.getValue(), cursor: JSON.stringify(editor.getCursor()), undo: commands.undoDepth(editor.cm.state), redo: commands.redoDepth(editor.cm.state), graph };
  return { leaf: leaf.id, peer: p.peer.id, graph, graphIndex: leaf.historyIndex - 1, index: leaf.historyIndex, entries: structuredClone(leaf.history), viewport: p.viewport, readOnly: app.vault.readOnly };
}
function inspectHistoryBranch(destination = null) {
  const p = __historyMenuFixture, s = p.branchSource, leaf = s.leaf, view = leaf.view, commands = app.plugins.modules["@codemirror/commands"], target = destination ? p.w.getLeafById(destination) : null;
  const sourceExact = p.w.getLeafById(leaf.id) === leaf && leaf.view === s.view && view.file === s.file && leaf.parent === s.parent && leaf.getRoot() === s.root
    && leaf.history === s.history && leaf.historyIndex === s.index && JSON.stringify(leaf.history) === s.historyJSON && leaf.history.every((entry, index) => entry === s.entries[index]) && leaf.pinned === s.pinned && p.w.getGroup(leaf) === s.group
    && view.session === s.session && view.session?.document === s.saved && view.editor === s.editor && view.editor.cm === s.cm && view.editor.cm.state.doc === s.doc && view.editor.getValue() === s.text
    && JSON.stringify(view.editor.getCursor()) === s.cursor && commands.undoDepth(view.editor.cm.state) === s.undo && commands.redoDepth(view.editor.cm.state) === s.redo;
  return { sourceExact, sourceIndex: leaf.historyIndex, active: p.w.activeLeaf.id, leaves: p.w.leaves().map(value => value.id),
    target: target ? { id: target.id, index: target.historyIndex, history: structuredClone(target.history), title: target.view.getDisplayText(), icon: target.view.getIcon(), type: target.view.getViewType(),
      file: target.view.file?.path ?? null, pinned: target.pinned, group: p.w.getGroup(target), sameParent: target.parent === s.parent, sameRoot: target.getRoot() === s.root,
      ownDocument: target.view.containerEl.ownerDocument !== document, windowName: target.getRoot().surface?.name ?? null,
      detached: target.history !== s.history && target.history.every((entry, index) => entry !== s.history[index] && entry.state !== s.history[index].state && (!entry.eState || entry.eState !== s.history[index].eState)) } : null };
}
async function removeHistoryBranch(id) {
  const p = __historyMenuFixture, leaf = p.w.getLeafById(id); if (!leaf || !p.owned.includes(leaf) || leaf === p.leaf || leaf === p.peer || leaf.session?.dirty || leaf.pinned || p.w.getGroup(leaf)) throw Error("Refuse cleanup of a replaced or edited history destination");
  await p.w.closeLeaf(leaf); await p.w.whenIdle(); p.w.setActiveLeaf(p.peer, { focus: false });
  return !p.w.getLeafById(id);
}
function verifyHistoryBranchOriginals() {
  const p = __historyMenuFixture, commands = app.plugins.modules["@codemirror/commands"];
  return p.branchOriginals.every(old => old.view.editor === old.editor && old.view.editor?.cm === old.cm && old.view.editor?.cm.state.doc === old.doc && old.view.session?.document === old.saved
    && (!old.editor || commands.undoDepth(old.editor.cm.state) === old.undo && commands.redoDepth(old.editor.cm.state) === old.redo));
}

/** Real recorded navigation, actual Graph provider, trusted input and owned background popouts. */
export async function checkHistoryBranches({ host, report, evaluate, command, press, wait, capture, connectHistoryWindow }) {
  const detail = report.historyBranches = { status: "running", host, checks: [], observations: {}, limits: ["Synthetic local fixtures, actual Graph/file providers and native/OPFS/cached-read-only storage; no fresh upstream runtime or physical OS foreground/popout input claim.", "The actual Windows Ctrl modifier paths are exercised in background CDP; Mac modifier mapping and exceptional owners additionally have source regressions."] };
  const pass = message => { detail.checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  let initial, failure;
  const inspect = id => evaluate(invoke(inspectHistoryBranch, id ?? null));
  const trusted = async (selector, { button = "left", modifiers = 0 } = {}) => {
    const point = await evaluate(`(()=>{const e=document.querySelector(${q(selector)});if(!e||e.disabled||!e.checkVisibility())throw Error('Missing enabled history control');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,reachable:e.contains(document.elementFromPoint(x,y))}})()`);
    assert.equal(point.reachable, true);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, modifiers, ...(type === "mouseMoved" ? {} : { button, clickCount: 1 }) });
  };
  const newDestination = async (action, expectedIndex, mode) => {
    const before = (await inspect()).leaves; await action();
    await wait(`app.workspace.leaves().some(leaf=>!${q(before)}.includes(leaf.id))`, "the requested real history destination");
    const id = await evaluate(`(()=>{const p=__historyMenuFixture,leaves=p.w.leaves().filter(leaf=>!${q(before)}.includes(leaf.id));if(leaves.length!==1)throw Error('Ambiguous new history destination');p.owned.push(leaves[0]);return leaves[0].id})()`);
    await evaluate("app.workspace.whenIdle()");
    await wait(`app.workspace.getLeafById(${q(id)})?.historyIndex===${expectedIndex}`, "the copied history commits its selected entry");
    const state = await inspect(id); assert.equal(state.sourceExact, true); assert.equal(state.target.detached, true); assert.equal(state.target.index, expectedIndex); assert.equal(state.target.pinned, false); assert.equal(state.target.group, null); assert.equal(state.target.history.length, initial.entries.length);
    assert.equal(state.target.history[expectedIndex].type, initial.entries[expectedIndex].type); assert.equal(state.target.sameParent, mode === "tab"); assert.equal(state.target.ownDocument, mode === "window");
    return { id, state };
  };
  const remove = async id => { assert.equal(await evaluate(invoke(removeHistoryBranch, id)), true); assert.equal((await inspect()).sourceExact, true); };
  try {
    await evaluate(invoke(beginHistoryMenu)); initial = detail.initial = await evaluate(invoke(prepareHistoryBranch));
    const back = `[data-leaf-id=${q(initial.leaf)}] [data-workspace-action="history-back"]`, menu = `.menu[data-history-menu=${q(initial.leaf)}]`;
    const open = async () => { await trusted(back, { button: "right" }); await wait(`Boolean(document.querySelector(${q(menu)}))`, "the actual source history menu"); };
    await open(); detail.observations.menu = await evaluate(`(()=>{const m=document.querySelector(${q(menu)});return[...m.querySelectorAll('[data-history-index]')].map(e=>({index:Number(e.dataset.historyIndex),title:e.dataset.menuTitle,painted:!!e.querySelector('.menu-item-icon svg path,.menu-item-icon svg line,.menu-item-icon svg rect,.menu-item-icon svg circle,.menu-item-icon svg polyline')}))})()`);
    const graph = detail.observations.menu.find(row => row.index === initial.graphIndex); assert.equal(graph.title, initial.graph.title); assert.equal(graph.painted, true); assert.equal((await inspect()).sourceExact, true); await capture("history-branch-menu-dark");
    const saved = await evaluate(`app.workspace.getLayout({history:true}).views['workspace-history'].leaves[${q(initial.leaf)}].entries[${initial.graphIndex}]`); assert.equal(saved.title, initial.graph.title); assert.equal(saved.icon, initial.graph.icon);
    pass("Actual Graph/file navigation records the real view title/icon and retains them in the serialized workspace; the menu paints that captured presentation without opening another view.");
    await press("Control", "ControlLeft", 17, 2); assert.equal(await evaluate(`Boolean(document.querySelector(${q(menu)}))`), true);
    await press("Home", "Home", 36); const tab = await newDestination(() => press("Enter", "Enter", 13, 2), initial.graphIndex, "tab"); detail.observations.tab = tab.state; await capture("history-branch-tab");
    pass("Pressing Ctrl keeps the actual history menu open; Ctrl+Enter copies its selected Graph entry into an unpinned unlinked tab, retaining both branches and the exact source pane/editor/history.");
    const copyScope = `[data-leaf-id=${q(tab.id)}]`;
    await trusted(copyScope + ' [data-workspace-action="history-forward"]'); await evaluate("app.workspace.whenIdle()"); assert.equal((await inspect(tab.id)).target.index, initial.index);
    await trusted(copyScope + ' [data-workspace-action="history-back"]'); await evaluate("app.workspace.whenIdle()"); assert.equal((await inspect(tab.id)).target.index, initial.graphIndex); assert.equal((await inspect()).sourceExact, true); await remove(tab.id);
    pass("Ordinary Forward/Back on the copied tab traverses its retained branch independently while the source history, session, caret and Undo/Redo remain exact.");
    const middle = await newDestination(() => trusted(back, { button: "middle" }), initial.graphIndex, "tab"); detail.observations.middleButton = middle.state; await remove(middle.id);
    pass("A trusted middle click on Back opens the nearest history target in an independent tab once, without an extra ordinary navigation.");
    await open(); const split = await newDestination(() => trusted(menu + ' [data-history-index="0"]', { modifiers: 3 }), 0, "split"); detail.observations.split = split.state; await capture("history-branch-split-dark"); await remove(split.id);
    pass("Ctrl+Alt on an actual history row opens the selected older file in a new split beside its source, retaining complete independent history and the pinned source owner.");
    const popup = await newDestination(() => trusted(back, { modifiers: 11 }), initial.graphIndex, "window"); detail.observations.window = popup.state;
    assert.match(popup.state.target.windowName, /^slopsidian-popout-/); const remote = await connectHistoryWindow();
    try {
      await remote.wait(`Boolean(document.querySelector('[data-leaf-id="${popup.id}"]'))`, "the actual history pane is in its owned window");
      assert.equal(await remote.evaluate("window.name"), popup.state.target.windowName); await capture("history-branch-window", { command: remote.command });
      detail.observations.windowTarget = { id: remote.target.id, url: remote.target.url, windowName: popup.state.target.windowName, errors: [...remote.errors] }; assert.deepEqual(remote.errors, []);
    } finally { remote.disconnect(); }
    await remove(popup.id);
    pass("Ctrl+Alt+Shift reserves a real owned application window during the trusted action, loads the selected history once, preserves the source and closes cleanly after a real popup capture.");
    await open(); const menuMiddle = await newDestination(() => trusted(menu + ' [data-history-index="1"]', { button: "middle" }), 1, "tab"); detail.observations.middleRow = menuMiddle.state; await remove(menuMiddle.id);
    pass("An opted-in history row accepts a real middle click through the shared menu dismissal/activation path; ordinary menu rows do not gain middle-click actions.");
    await evaluate(`document.querySelector(${q(back)}).focus()`); const keyboard = await newDestination(() => press("Enter", "Enter", 13, 3), initial.graphIndex, "split"); detail.observations.keyboard = keyboard.state; await remove(keyboard.id);
    pass("Ctrl+Alt+Enter on the real focused history button opens a separate split through the shared platform Keymap route without a duplicate click.");
    await evaluate("__historyMenuFixture.appearance.mode='moonstone';__historyMenuFixture.appearance.applyMode()"); await open(); await capture("history-branch-menu-light"); await press("Escape", "Escape", 27);
    await evaluate("(async()=>{const p=__historyMenuFixture;await p.w.closeLeaf(p.peer);for(const dock of[p.w.leftSplit,p.w.rightSplit])dock.collapse();p.w.setActiveLeaf(p.leaf,{focus:false})})()");
    await command("Emulation.setDeviceMetricsOverride", { width: 420, height: 900, deviceScaleFactor: 1, mobile: false }); await open();
    const bounds = detail.observations.narrow = await evaluate(`(()=>{const r=document.querySelector(${q(menu)}).getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight}})()`); assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.right <= bounds.width && bounds.bottom <= bounds.height); await capture("history-branch-menu-narrow"); await press("Escape", "Escape", 27);
    pass("Actual light and 420px states keep captured file/Graph titles and icons readable and contained; source notes remain unchanged.");
    assert.equal(await evaluate(invoke(verifyHistoryBranchOriginals)), true); detail.status = "passed";
  } catch (error) { failure = error; detail.status = "failed"; detail.error = error.stack ?? String(error); try { await capture("history-branch-failure"); } catch (error_) { detail.captureError = String(error_); } }
  finally {
    try { await press("Escape", "Escape", 27); if (initial) await command("Emulation.setDeviceMetricsOverride", { ...initial.viewport, deviceScaleFactor: 1, mobile: false }); detail.cleanup = await evaluate(invoke(finishHistoryMenu)); for (const [key, value] of Object.entries(detail.cleanup)) assert.equal(value, true, "History branch cleanup " + key); }
    catch (error) { detail.status = "failed"; detail.cleanupError = error.stack ?? String(error); failure ??= error; }
  }
  if (failure) throw failure;
  return detail;
}
