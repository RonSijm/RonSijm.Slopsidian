import assert from "node:assert/strict";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;

export async function beginHistoryMenu() {
  if (globalThis.__historyMenuFixture) { throw Error("A history menu fixture is already active"); }
  const w = app.workspace, paths = app.vault.getMarkdownFiles().map(file => file.path).sort().slice(0, 3);
  if (paths.length !== 3) { throw Error("Provide three actual Markdown files in the disposable fixture"); }
  await w.whenIdle(); await w.flushLayout();
  const p = globalThis.__historyMenuFixture = { app, w, vault: app.vault, root: app.vault.rootPath, vaultRoot: app.vault.getRoot(), adapter: app.vault.adapter,
    paths, files: paths.map(path => app.vault.getFileByPath(path)), contents: await Promise.all(paths.map(path => app.vault.read(app.vault.getFileByPath(path)))),
    active: w.activeLeaf, tree: w.snapshotTree(), layout: JSON.stringify(w.getLayout()), recents: w.recentFiles.serialize(), lastFile: w.lastFile,
    docks: [w.leftSplit, w.rightSplit].map(dock => ({ dock, width: dock.width, collapsed: dock.collapsed })),
    appearance: app.appearance, mode: app.appearance.mode, viewport: { width: innerWidth, height: innerHeight }, owned: [],
    original: w.leaves().map(leaf => ({ leaf, view: leaf.view, parent: leaf.parent, root: leaf.getRoot(), file: leaf.view.file, pinned: leaf.pinned,
      state: JSON.stringify(leaf.view.getState()), history: JSON.stringify(leaf.history), index: leaf.historyIndex, session: leaf.view.session,
      text: leaf.view.editor?.getValue(), document: leaf.view.containerEl.ownerDocument })),
  };
  const leaf = w.getLeaf("tab"); p.owned.push(leaf); p.leaf = leaf;
  for (const file of p.files) { await leaf.openFile(file); }
  const peer = w.createLeafBySplit(leaf, "vertical"); p.owned.push(peer); p.peer = peer;
  await peer.openFile(p.files[2]);
  leaf.setPinned(true);
  p.appearance.mode = "obsidian"; p.appearance.applyMode();
  await w.whenIdle();
  if (leaf.history.length !== 3 || leaf.historyIndex !== 2 || !leaf.isVisible() || w.activeLeaf !== peer) { throw Error("Actual history/visible inactive pane fixture did not settle"); }
  return { leaf: leaf.id, peer: peer.id, paths, index: leaf.historyIndex, entries: leaf.history.map(entry => entry.state.file), readOnly: app.vault.readOnly, viewport: p.viewport };
}

export async function finishHistoryMenu() {
  const p = globalThis.__historyMenuFixture;
  if (!p) { return { absent: true }; }
  const { w } = p;
  if (app !== p.app || app.workspace !== w || app.vault !== p.vault || app.vault.rootPath !== p.root || app.vault.getRoot() !== p.vaultRoot || app.vault.adapter !== p.adapter) { throw Error("Refuse history cleanup for another vault/workspace"); }
  p.appearance.mode = p.mode; p.appearance.applyMode();
  for (const leaf of [...p.owned].reverse()) {
    if (w.getLeafById(leaf.id) !== leaf) { continue; }
    if (leaf.view.file && !p.files.includes(leaf.view.file)) { throw Error("Unexpected replacement in an owned history fixture pane"); }
    if (leaf.pinned) { leaf.setPinned(false); }
    await w.closeLeaf(leaf);
  }
  p.tree();
  for (const { dock, width, collapsed } of p.docks) { dock.setWidth(width, false); if (dock.collapsed !== collapsed) { collapsed ? dock.collapse() : dock.expand(); } }
  w.lastFile = p.lastFile; w.recentFiles.load(p.recents);
  for (const old of p.original) {
    if (w.getLeafById(old.leaf.id) !== old.leaf || old.leaf.view !== old.view || old.leaf.parent !== old.parent || old.leaf.getRoot() !== old.root
      || old.view.file !== old.file || old.leaf.pinned !== old.pinned || JSON.stringify(old.view.getState()) !== old.state
      || JSON.stringify(old.leaf.history) !== old.history || old.leaf.historyIndex !== old.index || old.view.session !== old.session
      || old.view.editor?.getValue() !== old.text || old.view.containerEl.ownerDocument !== old.document) { throw Error("An original history fixture owner changed"); }
  }
  const contents = await Promise.all(p.files.map(file => app.vault.read(file)));
  if (JSON.stringify(contents) !== JSON.stringify(p.contents)) { throw Error("History navigation changed a source file"); }
  if (JSON.stringify(w.getLayout()) !== p.layout) { throw Error("Full history fixture layout differs; refuse overwriting preferences"); }
  await w.flushLayout();
  const proof = { originalsExact: true, sourceContentsExact: true, layoutExact: true, recentsExact: JSON.stringify(w.recentFiles.serialize()) === JSON.stringify(p.recents),
    activeExact: w.activeLeaf === p.active, ownedClosed: p.owned.every(leaf => !w.getLeafById(leaf.id) && !leaf.view.isLoaded), themeRestored: p.appearance.mode === p.mode };
  delete globalThis.__historyMenuFixture;
  return proof;
}

/** Trusted renderer inputs only; no OS activation, picker, clipboard or external vault is used. */
export async function checkHistoryMenus({ host = "browser", report, evaluate, command, click, press, wait, capture }) {
  const detail = report.historyMenus = { status: "running", host, checks: [], observations: {}, limits: ["Disposable local fixture with three actual Markdown files and real recorded navigation; light/dark captures use a transient renderer Appearance mode without saving configuration.", "Modified-click duplication, native press-and-hold gesture equivalence and physical OS/popout input are not accepted by this suite."] };
  const pass = message => { detail.checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  let initial, failure;
  const context = async selector => {
    const point = await evaluate(`(()=>{const e=document.querySelector(${q(selector)});if(!e||e.disabled)throw Error('Missing enabled history opener');const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,reachable:e.contains(document.elementFromPoint(x,y))}})()`);
    assert.equal(point.reachable, true);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) { await command("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, ...(type === "mouseMoved" ? {} : { button: "right", clickCount: 1 }) }); }
  };
  const idle = () => evaluate("(async()=>{await app.workspace.whenIdle();return true})()");
  try {
    initial = detail.initial = await evaluate(invoke(beginHistoryMenu));
    const scope = `[data-leaf-id=${q(initial.leaf)}]`, back = scope + ' [data-workspace-action="history-back"]', forward = scope + ' [data-workspace-action="history-forward"]';
    const menu = `.menu[data-history-menu=${q(initial.leaf)}]`;
    const inventory = () => evaluate(`(()=>{const m=document.querySelector(${q(menu)});return{active:app.workspace.activeLeaf.id,index:__historyMenuFixture.leaf.historyIndex,expanded:document.querySelector(${q(back)}).getAttribute('aria-expanded'),rows:[...m.querySelectorAll('[data-history-index]')].map(e=>({title:e.dataset.menuTitle,index:Number(e.dataset.historyIndex),disabled:e.disabled,icon:!!e.querySelector('.menu-item-icon svg path,.menu-item-icon svg rect,.menu-item-icon svg line')})),bounds:(()=>{const r=m.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight}})()}})()`);
    await context(back); await wait(`Boolean(document.querySelector(${q(menu)}))`, "owned history menu");
    detail.observations.back = await inventory();
    assert.deepEqual(detail.observations.back.rows.map(row => row.index), [1, 0]);
    assert.ok(detail.observations.back.rows.every(row => !row.disabled && row.icon));
    assert.equal(detail.observations.back.active, initial.peer); assert.equal(detail.observations.back.index, 2);
    await capture("history-back-dark");
    pass("An actual pinned visible nonactive pane offers its own nearest-first Back entries with painted icons; opening the menu neither navigates nor activates that pane.");
    await press("End", "End", 35); await press("Enter", "Enter", 13); await idle();
    assert.equal(await evaluate("__historyMenuFixture.leaf.historyIndex"), 0);
    assert.equal(await evaluate("__historyMenuFixture.leaf.view.file.path"), initial.paths[0]);
    assert.equal(await evaluate("__historyMenuFixture.leaf.history.length"), 3);
    assert.equal(await evaluate("Boolean(document.querySelector('.menu[data-history-menu]'))"), false);
    pass("End/Enter selects an older actual entry in one navigation and retains the complete Forward branch.");
    await context(forward); await wait(`Boolean(document.querySelector(${q(menu)}))`, "owned Forward history menu");
    assert.deepEqual((await inventory()).rows.map(row => row.index), [1, 2]);
    await capture("history-forward-dark"); await click(menu + ' [data-history-index="2"]'); await idle();
    assert.equal(await evaluate("__historyMenuFixture.leaf.historyIndex"), 2);
    assert.equal(await evaluate("__historyMenuFixture.leaf.view.file.path"), initial.paths[2]);
    pass("Pointer selection jumps directly through the Forward menu to its exact recorded file, including for a pinned source.");
    await evaluate(`document.querySelector(${q(back)}).focus()`);
    await press("F10", "F10", 121, 8); await wait(`Boolean(document.querySelector(${q(menu)}))`, "Shift+F10 history menu");
    await press("Escape", "Escape", 27);
    assert.equal(await evaluate(`document.activeElement===document.querySelector(${q(back)})&&!document.querySelector(${q(menu)})`), true);
    pass("Shift+F10 opens the actual focused history button and Escape restores its focus without navigating.");
    const point = await evaluate(`(()=>{const r=document.querySelector(${q(back)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    await command("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
    await wait(`Boolean(document.querySelector(${q(menu)}))`, "held Back history menu");
    await command("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
    assert.equal(await evaluate("__historyMenuFixture.leaf.historyIndex"), 2);
    await press("Escape", "Escape", 27);
    await click(back); await idle(); assert.equal(await evaluate("__historyMenuFixture.leaf.historyIndex"), 1);
    await click(forward); await idle(); assert.equal(await evaluate("__historyMenuFixture.leaf.historyIndex"), 2);
    pass("A trusted renderer hold opens without an extra release navigation; subsequent ordinary Back/Forward clicks still take one step.");
    await evaluate("__historyMenuFixture.appearance.mode='moonstone';__historyMenuFixture.appearance.applyMode()");
    await context(back); await wait(`Boolean(document.querySelector(${q(menu)}))`, "light history menu"); await capture("history-back-light"); await press("Escape", "Escape", 27);
    await evaluate("(async()=>{const p=__historyMenuFixture;await app.workspace.closeLeaf(p.peer);for(const dock of [app.workspace.leftSplit,app.workspace.rightSplit])dock.collapse()})()");
    await command("Emulation.setDeviceMetricsOverride", { width: 420, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate("app.workspace.setActiveLeaf(__historyMenuFixture.leaf,{focus:false})");
    await context(back); await wait(`Boolean(document.querySelector(${q(menu)}))`, "narrow history menu");
    detail.observations.narrow = await inventory();
    const b = detail.observations.narrow.bounds;
    assert.ok(b.x >= 0 && b.y >= 0 && b.right <= b.width && b.bottom <= b.height);
    await capture("history-back-narrow"); await press("Escape", "Escape", 27);
    pass("Light and 420px renderer states keep the anchored history menu readable and inside the viewport; these are synthetic local captures.");
    detail.status = "passed";
  } catch (error) {
    failure = error; detail.status = "failed"; detail.error = error.stack ?? String(error);
    try { await capture("history-failure"); } catch (captureError) { detail.captureError = String(captureError); }
  } finally {
    try {
      await press("Escape", "Escape", 27);
      if (initial) { await command("Emulation.setDeviceMetricsOverride", { ...initial.viewport, deviceScaleFactor: 1, mobile: false }); }
      detail.cleanup = await evaluate(invoke(finishHistoryMenu));
      for (const [key, value] of Object.entries(detail.cleanup)) { assert.equal(value, true, "History cleanup " + key); }
    } catch (error) { detail.status = "failed"; detail.cleanupError = error.stack ?? String(error); failure ??= error; }
  }
  if (failure) { throw failure; }
  return detail;
}
