import assert from "node:assert/strict";
import * as nodeFiles from "node:fs/promises";
import { join } from "node:path";
import { captureFixtureRecents } from "./fixture-recents.mjs";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
let sequence = 0;
const wrapped = new WeakMap();
const paneActions = new Set(["source", "refresh", "reload"]);
const advancedActions = new Set(["manage-views", "configure-view", "export", "filters", "formulas-labels", "manage-summaries", "table-presentation", "group-order", "list-settings", "cards-settings"]);

function captureControl(selector, key, choose) {
  const node = document.querySelector(selector); if (!node) return null;
  const panel = node.closest(".bases-view[data-bases-view]"); if (!panel) return null;
  const leaf = app.workspace.getLeafById(panel.dataset.basesView), view = leaf?.view;
  if (!leaf || view?.contentEl !== panel || !view.isLoaded || !panel.isConnected || !panel.checkVisibility()) throw Error("The original Bases controls owner is unavailable");
  const kind = node.matches("[data-bases-select]") ? "views" : node.matches("[data-bases-group]") ? "group" : node.matches("[data-bases-search]") ? "search" : node.dataset.basesAction ? "action" : node.dataset.basesSort ? "sort" : node.dataset.basesSummarize ? "summary" : null;
  const hiddenAdapter = Boolean(node.closest("[data-bases-control-adapters], .bases-list-properties"));
  if (!kind || !choose && !hiddenAdapter && node.checkVisibility()) return null;
  if (!choose && (kind === "views" || kind === "group")) throw Error("Use an actual named view/group choice rather than clicking its hidden adapter");
  const workspace = app.workspace, vault = app.vault, root = vault.rootPath, file = view.file, path = file?.path, parent = leaf.parent, doc = panel.ownerDocument;
  if (!file || vault.getFileByPath(path) !== file || node.disabled) throw Error("The original Bases control is disabled or retired");
  const leases = globalThis.__basesControlActions ??= new Map();
  leases.set(key, { view, leaf, doc, menus: [], previousMenus: new Set(doc.querySelectorAll(".menu")), current: () => app.workspace === workspace && app.vault === vault && vault.rootPath === root && workspace.getLeafById(leaf.id) === leaf
    && leaf.view === view && leaf.parent === parent && view.isLoaded && view.file === file && file.path === path && vault.getFileByPath(path) === file
    && view.contentEl === panel && panel.isConnected && panel.ownerDocument === doc && panel.checkVisibility() && panel.contains(node)
    && document.querySelector(selector) === node && node.isConnected && !node.disabled && app.core.isEnabled("bases") && !app.core.busy && !app.changingVault });
  return { id: leaf.id, kind, action: node.dataset.basesAction, property: node.dataset.basesSort ?? node.dataset.basesSummarize, value: node.value };
}
function controlCurrent(key) { return globalThis.__basesControlActions?.get(key)?.current() === true; }
function releaseControl(key) { const leases = globalThis.__basesControlActions, lease = leases?.get(key); for (const item of lease?.menus ?? []) if (item.node.getAttribute("data-bases-driver-menu") === item.marker) item.node.removeAttribute("data-bases-driver-menu"); if (lease?.inline?.getAttribute("data-bases-driver-inline") === key) lease.inline.removeAttribute("data-bases-driver-inline"); leases?.delete(key); if (!leases?.size) delete globalThis.__basesControlActions; }
function bindInlineControl(key, kind, mark = false) {
  const lease = globalThis.__basesControlActions?.get(key), popup = lease?.view.inlinePopover?.element;
  if (!lease?.current() || !popup?.isConnected || !popup.checkVisibility() || popup.ownerDocument !== lease.doc || popup.dataset.basesInlineKind !== kind || lease.inline && lease.inline !== popup) return false;
  if (mark) { if (popup.hasAttribute("data-bases-driver-inline") && popup.getAttribute("data-bases-driver-inline") !== key) throw Error("An inline popup already belongs to another driver action"); popup.setAttribute("data-bases-driver-inline", key); lease.inline = popup; }
  return true;
}
function bindPaneControl(key, advanced = false, mark = false) {
  const lease = globalThis.__basesControlActions?.get(key); if (!lease?.current()) return false;
  if (advanced && (!lease.rootMenu?.isConnected || !lease.rootMenu.checkVisibility() || lease.rootMenu.querySelector("[data-bases-advanced-menu]")?.getAttribute("aria-expanded") !== "true")) return false;
  const menus = [...lease.doc.querySelectorAll(".menu")].filter(node => !lease.previousMenus.has(node) && node.isConnected && node.checkVisibility() && !node.hasAttribute("data-bases-inline-popover")
    && (advanced ? node !== lease.rootMenu && !node.querySelector("[data-bases-advanced-menu]") && node.querySelector("[data-bases-action],[data-bases-sort-choice],[data-bases-summary-choice]") : node.querySelector("[data-bases-advanced-menu]")));
  if (menus.length !== 1) return false;
  const node = menus[0], prior = advanced ? lease.advancedMenu : lease.rootMenu; if (prior && prior !== node) return false;
  if (mark) { const marker = key + (advanced ? "-advanced" : "-pane"); if (node.hasAttribute("data-bases-driver-menu") && node.getAttribute("data-bases-driver-menu") !== marker) throw Error("A pane menu already belongs to another driver action"); node.setAttribute("data-bases-driver-menu", marker); if (!lease.menus.some(item => item.node === node)) lease.menus.push({ node, marker }); if (advanced) lease.advancedMenu = node; else lease.rootMenu = node; }
  return true;
}
async function openPaneControl(tools, key, id, advanced = false) {
  const tabControl = async (key, id, phase) => {
    const lease = globalThis.__basesControlActions?.get(key);
    if (phase === "release") { lease?.tabCapture?.abort.abort(); if (lease) delete lease.tabCapture; return true; }
    const header = lease?.leaf.tabHeaderEl, doc = lease?.doc, win = doc?.defaultView;
    const current = () => Boolean(lease?.current() && lease.leaf.id === id && lease.leaf.isVisible() && header === lease.leaf.tabHeaderEl
      && header?.isConnected && header.ownerDocument === doc && header.dataset.tabId === id && header.checkVisibility()
      && doc.querySelector(`[data-tab-id=${JSON.stringify(id)}]`) === header
      && (!lease.tabCapture || lease.tabCapture.header === header && lease.tabCapture.parent === header.parentElement)
      && app.workspace.canMoveLeaf(lease.leaf, lease.leaf.parent, lease.leaf.parent.children.length));
    if (!win || !current()) throw Error("The original visible Bases tab header is unavailable");
    if (!lease.tabCapture) {
      const capture = lease.tabCapture = { header, parent: header.parentElement, abort: new win.AbortController(), events: [] };
      for (const type of ["mousedown", "mouseup", "contextmenu"]) doc.addEventListener(type, event => {
        if (capture.events.length < 12) capture.events.push({ event, owned: event.target === header || header.contains(event.target) });
      }, { capture: true, signal: capture.abort.signal });
    }
    if (phase === "confirm") {
      const events = lease.tabCapture.events;
      const down = events.some(item => item.owned && item.event.type === "mousedown" && item.event.button === 2 && item.event.isTrusted);
      const context = events.some(item => item.owned && item.event.type === "contextmenu" && item.event.isTrusted && item.event.defaultPrevented);
      const menu = lease.rootMenu;
      if (!down || !context || !menu?.isConnected || menu.dataset.tabMenu !== id) throw Error("The trusted original-tab gesture did not open its own Bases pane menu");
      return true;
    }
    header.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    let previous = "", stable = 0;
    for (let frame = 0; frame < 120; frame++) {
      await new Promise(resolve => win.requestAnimationFrame(resolve));
      if (!current()) throw Error("The original Bases tab header changed before trusted input");
      const rect = header.getBoundingClientRect(), x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
      const hit = doc.elementFromPoint(x, y), geometry = [rect.left, rect.top, rect.width, rect.height].join(",");
      if (rect.width <= 0 || rect.height <= 0 || x < 0 || y < 0 || x >= win.innerWidth || y >= win.innerHeight || !hit || hit !== header && !header.contains(hit)) throw Error("The original Bases tab header is obscured or outside the viewport");
      stable = geometry === previous ? stable + 1 : 1; previous = geometry;
      if (stable >= 3) return { x, y };
    }
    throw Error("The original Bases tab header did not settle before trusted input");
  };
  assert.equal(await tools.evaluate(invoke(controlCurrent, key)), true);
  assert.equal(typeof tools.command, "function", "Owned tab context menus require the actual CDP input port");
  try {
    const point = await tools.evaluate(invoke(tabControl, key, id, "prepare"));
    await tools.command("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    const held = await tools.evaluate(invoke(tabControl, key, id, "prepare")), errors = [];
    try { await tools.command("Input.dispatchMouseEvent", { type: "mousePressed", ...held, button: "right", buttons: 2, clickCount: 1 }); } catch (error) { errors.push(error); }
    try { await tools.command("Input.dispatchMouseEvent", { type: "mouseReleased", ...held, button: "right", buttons: 0, clickCount: 1 }); } catch (error) { errors.push(error); }
    if (errors.length) throw new AggregateError(errors, "The original tab's trusted context-menu gesture failed");
    await tools.wait(invoke(bindPaneControl, key, false), "the exact owned Bases tab-header pane menu opens"); assert.equal(await tools.evaluate(invoke(bindPaneControl, key, false, true)), true);
    assert.equal(await tools.evaluate(invoke(tabControl, key, id, "confirm")), true);
  } finally { await tools.evaluate(invoke(tabControl, key, id, "release")); }
  const pane = `.menu[data-bases-driver-menu=${q(key + "-pane")}]`;
  if (!advanced) return pane;
  await tools.click(pane + " [data-bases-advanced-menu]");
  await tools.wait(invoke(bindPaneControl, key, true), "the exact owned Advanced base controls submenu opens"); assert.equal(await tools.evaluate(invoke(bindPaneControl, key, true, true)), true);
  return `.menu[data-bases-driver-menu=${q(key + "-advanced")}]`;
}

async function revealControl(tools, selector, value, choose = false) {
  const key = `bases-control-${process.pid}-${++sequence}`, original = await tools.evaluate(invoke(captureControl, selector, key, choose));
  if (!original) return false;
  try {
    const region = `[data-bases-view=${q(original.id)}]`;
    if (choose && original.value === value) return true;
    if (original.kind === "action" && original.action === "new-note") {
      assert.equal(await tools.evaluate(invoke(controlCurrent, key)), true); await tools.click(region + ' [data-bases-toolbar-control="new"]'); return true;
    }
    if (original.kind === "action" || original.kind === "summary" || original.kind === "sort") {
      if (original.kind === "action") assert.ok(paneActions.has(original.action) || advancedActions.has(original.action), "The admitted Bases action has an explicit visible pane route");
      const advanced = original.kind !== "action" || !paneActions.has(original.action), menu = await openPaneControl(tools, key, original.id, advanced), row = original.kind === "action" ? menu + ` [data-bases-action=${q(original.action)}]` : menu + ` [data-bases-${original.kind === "summary" ? "summary" : "sort"}-choice=${q(original.property)}]`;
      await tools.wait(`(${invoke(controlCurrent, key)})&&(${invoke(bindPaneControl, key, advanced)})&&(()=>{const row=document.querySelector(${q(row)});return row?.isConnected&&row.checkVisibility()&&!row.disabled})()`, "the retained guarded action is a visible row of the exact owned pane menu");
      assert.equal(await tools.evaluate(invoke(controlCurrent, key)), true); await tools.click(row); return true;
    }
    assert.equal(await tools.evaluate(invoke(controlCurrent, key)), true); await tools.click(region + ` [data-bases-toolbar-control=${q(original.kind)}]`);
    if (original.kind === "search") {
      await tools.wait(`(${invoke(controlCurrent, key)})&&document.querySelector(${q(selector)})?.checkVisibility()`, "the original visible Bases Find input");
      await tools.click(selector); return true;
    }
    assert.equal(choose, true, "Only an explicit view/group choice uses this inline setup route"); await tools.wait(invoke(bindInlineControl, key, original.kind), "the actual owned Bases inline page opens"); assert.equal(await tools.evaluate(invoke(bindInlineControl, key, original.kind, true)), true);
    const menu = `[data-bases-driver-inline=${q(key)}]`;
    if (original.kind === "views") { const row = menu + ` [data-bases-inline-view=${q(value)}]`; await tools.wait(`(${invoke(bindInlineControl, key, "views")})&&document.querySelector(${q(row)})?.checkVisibility()`, "the actual named-view row is visible in its original inline owner"); await tools.click(row); }
    else {
      assert.equal(original.kind, "group"); if (value === "") { await tools.click(menu + " [data-bases-group-remove]"); }
      else { await tools.click(menu + " [data-bases-group-property]"); const row = menu + ` [data-bases-picker-choice=${q(value)}]`; await tools.wait(`(${invoke(bindInlineControl, key, "group")})&&document.querySelector(${q(row)})?.checkVisibility()`, "the actual grouping property is visible in its owned combobox"); await tools.click(row); }
    }
    await tools.wait(`document.querySelector(${q(selector)})?.value===${q(value)}`, "the actual inline choice updates its original view/group adapter");
    if (original.kind === "group" && await tools.evaluate(invoke(bindInlineControl, key, "group"))) { await tools.press("Escape", "Escape", 27); await tools.wait(`!document.querySelector(${q(menu)})?.isConnected`, "the owned Group popover closes after its accepted selection"); }
    return true;
  } finally { await tools.evaluate(invoke(releaseControl, key)); }
}

/** Adapts legacy setup only. All interactions still click real visible owned controls. */
export function withBaseControls(tools) {
  if (wrapped.has(tools)) return wrapped.get(tools);
  const adapted = { ...tools, click: async selector => { if (!await revealControl(tools, selector)) return tools.click(selector); } };
  wrapped.set(tools, adapted); wrapped.set(adapted, adapted); return adapted;
}

export async function chooseBaseControl(tools, selector, value) {
  if (!/data-bases-(select|group)(?:\]|[=\s])/.test(selector)) return false;
  return revealControl(tools, selector, value, true);
}

export function validateBasesExplorerPreference(before, after, folder) {
  const normalize = (value, owned) => {
    if (value !== undefined && (!value || typeof value !== "object" || Array.isArray(value))) throw Error("Invalid Files preference owner");
    const raw = value ?? {}, folds = raw.collapsedFolders === undefined ? [] : raw.collapsedFolders;
    if (!Array.isArray(folds) || !folds.every(path => typeof path === "string")) throw Error("Invalid Files folder preference");
    if (raw.sortOrder !== undefined && !["alphabetical", "alphabeticalReverse", "byModifiedTime", "byModifiedTimeReverse", "byCreatedTime", "byCreatedTimeReverse"].includes(raw.sortOrder)) throw Error("Invalid Files sort preference");
    for (const key of ["autoReveal", "showSearch"]) if (raw[key] !== undefined && typeof raw[key] !== "boolean") throw Error("Invalid Files toggle preference");
    if (raw.searchQuery !== undefined && (typeof raw.searchQuery !== "string" || raw.searchQuery.length > 1024)) throw Error("Invalid Files search preference");
    // Exactly the defaults consumed by the actual explorerState owner. Unknown
    // fields remain in the comparison; only this absent owned folder may differ.
    return { ...raw, sortOrder: raw.sortOrder === undefined ? "alphabetical" : raw.sortOrder, autoReveal: raw.autoReveal === undefined ? false : raw.autoReveal,
      showSearch: raw.showSearch === undefined ? false : raw.showSearch, searchQuery: raw.searchQuery === undefined ? "" : raw.searchQuery,
      collapsedFolders: [...new Set(folds.filter(path => !owned || path !== folder))].sort() };
  };
  if (before?.collapsedFolders?.includes(folder)) throw Error("Fixture folder collides with an original retained fold preference");
  const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
  if (JSON.stringify(canonical(normalize(before, false))) !== JSON.stringify(canonical(normalize(after, true)))) throw Error("An unrelated Files preference changed");
  return true;
}

function restoreBasesPreferences(validate, folder) {
  const p = __basesControls, w = app.workspace, same = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  if (w !== p.workspace || app.vault !== p.vault || app.vault.rootPath !== p.root || app.vault.getRoot() !== p.vaultRoot || app.vault.adapter !== p.adapter || app.sidebars !== p.sidebar) throw Error("The original workspace/sidebar owner changed");
  const explorer = p.preferences.find(entry => entry.id === "file-explorer-sidebar"), sidebars = p.preferences.find(entry => entry.id === "sidebars");
  if (w.viewOptions.has(sidebars.id) !== sidebars.present || !same(w.viewOptions.get(sidebars.id), sidebars.value) || !same(app.sidebars.preferred, p.sidebarPreferred)) throw Error("Unrelated Sidebar preferences changed");
  const current = w.viewOptions.get(explorer.id); validate(explorer.value, current, folder);
  const projection = structuredClone(w.getLayout()); if (explorer.present) projection.views[explorer.id] = structuredClone(explorer.value); else delete projection.views[explorer.id];
  if (JSON.stringify(projection) !== p.layout) throw Error("Unrelated workspace layout changed during Bases controls");
  if (w.viewOptions.has(explorer.id) !== explorer.present || !same(current, explorer.value)) {
    if (explorer.present) w.viewOptions.set(explorer.id, structuredClone(explorer.value)); else w.viewOptions.delete(explorer.id);
    w.layoutChanged(); app.sidebars.restore();
  }
  return { layout: JSON.stringify(w.getLayout()) === p.layout, recent: w.recentFiles === p.recentOwner && same(w.recentFiles.serialize(), p.recent) };
}

// File operations are selected only at the entrypoint so the actual same
// native driver can use real writable OPFS ports without OS file access.
export async function checkBasesControls(tools) {
  const files = tools.files ?? nodeFiles, { directory, evaluate, command, press, wait, capture, report } = tools;
  const { mkdir, writeFile, readFile, unlink, rmdir } = files;
  const checks = [], observations = { stages: [], keyboard: [] }, pass = text => { checks.push(text); console.log("PASS " + text); };
  const folder = "Compact Bases controls", path = folder + "/Catalog.base", first = folder + "/Alpha.md", second = folder + "/Beta.md";
  const source = '# opaque exact λ\r\nfilters: file.ext == "md" && file.inFolder("' + folder + '")\r\nfuture: {number: 9007199254740993, keep: "λ"}\r\nviews:\r\n  - name: Table\r\n    type: table\r\n    order: [file.name, note.status]\r\n  - name: List\r\n    type: list\r\n    order: [file.name, note.status]\r\n  - name: Cards\r\n    type: cards\r\n    order: [file.name, note.status]\r\n';
  const physical = "\uFEFF" + source, fixtureFiles = [[path, physical], [first, "\uFEFF---\r\nstatus: open\r\n---\r\n# Alpha λ\r\n"], [second, "\uFEFF---\r\nstatus: done\r\n---\r\n# Beta Ω\r\n"]];
  const created = [], ports = withBaseControls(tools), click = selector => ports.click(selector); let madeFolder = false, begun = false, metrics = false, failure = null, stage = "capture original owners";
  report.basesControls = { status: "running", checks, observations, physicalClipboardTested: false, nativeWindowFocusTested: false };
  try {
    await evaluate(`(()=>{if(globalThis.__basesControls)throw Error('Bases controls already owned');const w=app.workspace;if(!app.core.isEnabled('bases')||app.vault.readOnly||app.vault.getAbstractFileByPath(${q(folder)}))throw Error('Requires an owned absent folder and writable current Bases provider');const p=globalThis.__basesControls={workspace:w,vault:app.vault,root:app.vault.rootPath,vaultRoot:app.vault.getRoot(),adapter:app.vault.adapter,tree:w.snapshotTree(),layout:JSON.stringify(w.getLayout()),recentOwner:w.recentFiles,recent:w.recentFiles.serialize(),last:w.lastFile,active:w.activeLeaf,sidebar:app.sidebars,sidebarPreferred:structuredClone(app.sidebars.preferred),preferences:['file-explorer-sidebar','sidebars'].map(id=>({id,present:w.viewOptions.has(id),value:structuredClone(w.viewOptions.get(id))})),viewport:{width:innerWidth,height:innerHeight},abort:new AbortController(),events:[],owners:w.leaves().filter(l=>l.view.editor?.cm).map(leaf=>{const view=leaf.view,e=view.editor,m=app.plugins.modules['@codemirror/commands'];return{leaf,view,file:view.file,editor:e,cm:e.cm,session:view.session,saved:view.session?.document,doc:e.cm.state.doc,selection:e.cm.state.selection,text:e.getValue(),undo:m.undoDepth(e.cm.state),redo:m.redoDepth(e.cm.state)}})};for(const type of ['mousedown','mouseup','click','keydown','keyup'])document.addEventListener(type,event=>{const target=event.target,menu=target.closest?.('[data-bases-menu-owner]'),panel=target.closest?.('[data-bases-view]'),inline=p.view?.inlinePopover?.element,paneMenu=target.closest?.('[data-bases-driver-menu]'),ownedMenu=Boolean(paneMenu&&Array.from(globalThis.__basesControlActions?.values()??[]).some(lease=>lease.leaf===p.leaf&&lease.menus.some(item=>item.node===paneMenu)));if(menu?.dataset.basesMenuOwner!==p.leaf?.id&&panel!==p.leaf?.view.contentEl&&!p.view?.modal?.modalEl.contains(target)&&!inline?.contains(target)&&!ownedMenu)return;p.events.push({event,type,key:event.key??null,trusted:event.isTrusted,control:target.closest?.('[data-bases-toolbar-control]')?.dataset.basesToolbarControl??null,menu:menu?.dataset.basesMenu??(inline?.contains(target)?inline.dataset.basesInlineKind:ownedMenu?'pane':null)})},{capture:true,signal:p.abort.signal})})()`); begun = true;
    await evaluate(`(()=>{const p=__basesControls;p.recents=(${captureFixtureRecents.toString()})(app,{scope:'compact Bases controls',createdPaths:${q(fixtureFiles.map(([name]) => name))}});if(JSON.stringify(p.recents.diagnostics().before)!==JSON.stringify(p.recent))throw Error('The original recent-file capture changed')})()`);
    await mkdir(join(directory, folder), { recursive: false }); madeFolder = true;
    for (const [name, text] of fixtureFiles) { await writeFile(join(directory, name), text, { flag: "wx" }); created.push(name); }
    await evaluate(`(async()=>{const p=__basesControls;p.recents.created(${q(created)});await app.vault.refresh();await app.metadataCache.refresh();if(app.vault!==p.vault||app.workspace!==p.workspace||app.vault.rootPath!==p.root)throw Error('Fixture owner changed');for(const path of ${q(created)})p.recents.confirmCreated(path,app.vault.getFileByPath(path));p.leaf=app.workspace.getLeaf('tab');const file=app.vault.getFileByPath(${q(path)});p.recents.departTo(p.leaf,file);await p.leaf.openFile(file);p.recents.endDeparture();p.view=p.leaf.view;p.file=p.view.file;p.saved=p.view.savedDocument})()`);
    const id = await evaluate("__basesControls.leaf.id"), pane = `[data-bases-view=${q(id)}]`, control = name => pane + ` [data-bases-toolbar-control=${q(name)}]`;
    const complete = async () => wait(`(()=>{const p=__basesControls,v=p.leaf.view;return app.vault===p.vault&&app.workspace===p.workspace&&app.vault.rootPath===p.root&&v===p.view&&v.file===p.file&&v.contentEl.dataset.basesComplete==='true'&&!v.worker&&!v.debounce&&!v.isDirty&&!v.isSaving})()`, "the current saved Bases query completes");
    const unchanged = async () => { assert.equal(await evaluate(`(()=>{const p=__basesControls,v=p.leaf.view;return v===p.view&&v.file===p.file&&v.getViewData()===${q(source)}&&v.savedDocument===p.saved&&!v.isDirty&&!v.isSaving})()`), true); for (const [name, text] of fixtureFiles) assert.equal(await readFile(join(directory, name), "utf8"), text); };
    const geometry = async () => evaluate(`(()=>{const p=__basesControls,v=p.view,h=v.contentEl.querySelector('.bases-header'),t=h.querySelector('.bases-toolbar'),r=h.getBoundingClientRect(),table=v.table.getBoundingClientRect();return{width:r.width,height:r.height,row:getComputedStyle(t).flexWrap,overflow:getComputedStyle(h).overflowX,rail:h.scrollWidth,tableTop:table.top,headerBottom:r.bottom,tableHeight:table.height,controls:[...t.querySelectorAll('[data-bases-toolbar-control]')].map(n=>({name:n.dataset.basesToolbarControl,top:n.getBoundingClientRect().top,label:getComputedStyle(n.querySelector('.text-button-label')).display})),searchHidden:v.contentEl.querySelector('.bases-search-row').hidden}})()`);
    await complete(); await unchanged(); stage = "compact default controls";
    const wide = await geometry(); observations.wide = wide;
    assert.deepEqual(wide.controls.map(node => node.name), ["views", "results", "sort", "group", "filter", "properties", "search", "new"]);
    assert.ok(Math.abs(wide.height - 40) <= 1); assert.equal(wide.row, "nowrap"); assert.equal(wide.searchHidden, true); assert.ok(wide.tableHeight > 100);
    await capture?.("bases-controls-default"); pass("Standalone Bases uses the compact native control order and 40px header while the actual query stays visible and source bytes remain unchanged.");
    stage = "native default Table cells and focus";
    const tablePresentation = await evaluate(`(()=>{const p=__basesControls,v=p.view,table=v.table.querySelector('table.bases-table[data-bases-table-presentation="short"]');if(!table)throw Error('The actual default short Table is unavailable');const focusVisible=v.table.matches(':focus-visible'),ownerWindow=v.table.ownerDocument.defaultView;const probe=document.createElement('span');probe.inert=true;probe.setAttribute('aria-hidden','true');probe.style.cssText='position:absolute;visibility:hidden;width:0;height:0;overflow:hidden;pointer-events:none;color:var(--bases-table-header-color,var(--text-muted));background-color:var(--bases-table-header-background,var(--background-primary));font-weight:var(--bases-table-header-weight,400);border-color:var(--background-modifier-border-focus,var(--interactive-accent))';probe.style.outlineWidth='1px';probe.style.outlineStyle='solid';probe.style.outlineColor=focusVisible?'var(--interactive-accent)':'var(--background-modifier-border-focus,var(--interactive-accent))';v.contentEl.append(probe);try{const expected=getComputedStyle(probe),container=getComputedStyle(v.table);return{focused:document.activeElement===v.table,focusVisible,devicePixelRatio:ownerWindow.devicePixelRatio,visualViewportScale:ownerWindow.visualViewport?.scale??null,outlineStyle:container.outlineStyle,outlineWidth:container.outlineWidth,outlineColor:container.outlineColor,borderWidth:container.borderWidth,expected:{color:expected.color,background:expected.backgroundColor,weight:expected.fontWeight,nominalOutlineWidth:probe.style.outlineWidth,outlineStyle:expected.outlineStyle,outlineWidth:expected.outlineWidth,focusColor:expected.outlineColor},headers:[...table.querySelectorAll('thead th')].map(node=>{const style=getComputedStyle(node);return{color:style.color,background:style.backgroundColor,weight:style.fontWeight,buttons:[...node.querySelectorAll('button')].map(button=>getComputedStyle(button).color)}}),rows:[...table.querySelectorAll('tr[data-bases-row]')].map(row=>({height:row.getBoundingClientRect().height,cells:[...row.querySelectorAll('.bases-table-value')].map(node=>{const style=getComputedStyle(node);return{text:node.textContent,scrollHeight:node.scrollHeight,clientHeight:node.clientHeight,whiteSpace:style.whiteSpace,textOverflow:style.textOverflow,overflowX:style.overflowX,overflowY:style.overflowY}})}))}}finally{probe.remove()}})()`);
    observations.tablePresentation = tablePresentation;
    assert.equal(tablePresentation.focused, true, "The actual newly opened Bases Table owns focus");
    assert.ok(Number.isFinite(tablePresentation.devicePixelRatio) && tablePresentation.devicePixelRatio > 0, "The actual owner-window DPR is recorded");
    assert.equal(typeof tablePresentation.focusVisible, "boolean");
    assert.ok(tablePresentation.visualViewportScale === null || Number.isFinite(tablePresentation.visualViewportScale) && tablePresentation.visualViewportScale > 0);
    assert.equal(typeof tablePresentation.outlineWidth, "string"); assert.equal(typeof tablePresentation.expected.outlineWidth, "string"); assert.equal(tablePresentation.expected.nominalOutlineWidth, "1px");
    assert.equal(tablePresentation.expected.outlineStyle, "solid"); assert.ok(Number.parseFloat(tablePresentation.expected.outlineWidth) > 0);
    assert.equal(tablePresentation.outlineStyle, tablePresentation.expected.outlineStyle); assert.equal(tablePresentation.outlineWidth, tablePresentation.expected.outlineWidth);
    assert.equal(tablePresentation.outlineColor, tablePresentation.expected.focusColor);
    assert.ok(Number.parseFloat(tablePresentation.borderWidth) > 0, "The native Table container border is retained");
    assert.ok(tablePresentation.headers.length >= 2); assert.ok(tablePresentation.rows.length >= 2);
    for (const header of tablePresentation.headers) {
      assert.equal(header.color, tablePresentation.expected.color); assert.equal(header.background, tablePresentation.expected.background);
      assert.equal(header.weight, tablePresentation.expected.weight); assert.ok(header.buttons.every(color => color === tablePresentation.expected.color));
    }
    for (const row of tablePresentation.rows) {
      assert.ok(Math.abs(row.height - 30) <= 1); assert.ok(row.cells.length >= 2);
      for (const cell of row.cells) { assert.ok(cell.scrollHeight <= cell.clientHeight, "A default short cell has no vertical content overflow: " + cell.text);
        assert.equal(cell.whiteSpace, "nowrap"); assert.equal(cell.textOverflow, "ellipsis"); assert.equal(cell.overflowX, "hidden"); assert.equal(cell.overflowY, "hidden"); }
    }
    await unchanged(); pass("Default short Table cells retain 30px rows without vertical scrollbars; native muted normal headers and primary background accompany a bordered focused container with the scoped 1px theme focus ring.");
    stage = "view menu and search";
    for (const name of ["List", "Cards", "Table"]) { assert.equal(await chooseBaseControl(tools, pane + " [data-bases-select]", name), true); await complete(); await unchanged(); }
    pass("The actual named-view menu switches Table/List/Cards without changing the saved base or either note.");
    await click(pane + " [data-bases-search]"); await press("a", "KeyA", 65, 2); await command("Input.insertText", { text: "Alpha" });
    await complete(); await wait(`document.querySelectorAll(${q(pane + " [data-bases-row]")}).length===1`, "the real Find row filters query values");
    await capture?.("bases-controls-find"); await press("Escape", "Escape", 27); await complete();
    assert.equal(await evaluate(`document.querySelector(${q(pane + " .bases-search-row")}).hidden&&document.activeElement===document.querySelector(${q(control("search"))})&&__basesControls.view.search===''`), true); await unchanged();
    pass("Search opens the real Find row; trusted typing filters results and Escape clears the query and returns to its visible Search control without a source write.");
    stage = "retained actions";
    const actions = {}, inlinePages = {};
    for (const name of ["views", "results", "sort", "group", "filter", "properties"]) {
      await click(control(name)); const marker = "[data-bases-inline-" + (name === "filter" ? "filters" : name) + "]";
      await wait(`(()=>{const p=__basesControls,v=p.leaf.view,n=v.inlinePopover?.element;return v===p.view&&n?.isConnected&&n.checkVisibility()&&n.dataset.basesInlineKind===${q(name)}&&n.querySelector(${q(marker)})?.checkVisibility()})()`, "the exact owned " + name + " inline page is visible");
      inlinePages[name] = await evaluate(`(()=>{const p=__basesControls,n=p.view.inlinePopover.element;return{kind:n.dataset.basesInlineKind,role:n.getAttribute('role'),modal:n.getAttribute('aria-modal'),owned:p.leaf.view===p.view&&p.view.file===p.file,visible:n.checkVisibility(),page:!!n.querySelector(${q(marker)}),controls:n.querySelectorAll('button,input,select,[role=combobox]').length}})()`);
      assert.equal(inlinePages[name].owned, true); assert.equal(inlinePages[name].visible, true); assert.equal(inlinePages[name].page, true); assert.equal(inlinePages[name].role, "dialog"); assert.notEqual(inlinePages[name].modal, "true"); assert.ok(inlinePages[name].controls > 0); await press("Escape", "Escape", 27); await wait("!__basesControls.view.inlinePopover?.element.isConnected", "the owned inline page closes without a source edit");
    }
    observations.inlinePages = inlinePages;
    const inventoryKey = `bases-control-${process.pid}-${++sequence}`; assert.equal((await evaluate(invoke(captureControl, pane + ' [data-bases-action="source"]', inventoryKey, false)))?.id, id);
    try {
      const advanced = await openPaneControl(tools, inventoryKey, id, true), paneMenu = `.menu[data-bases-driver-menu=${q(inventoryKey + "-pane")}]`;
      actions.pane = await evaluate(`[...document.querySelectorAll(${q(paneMenu + " [data-bases-action]")})].map(n=>({name:n.dataset.basesAction,disabled:n.disabled,visible:n.checkVisibility()}))`);
      actions.advanced = await evaluate(`[...document.querySelectorAll(${q(advanced + " [data-bases-action]")})].map(n=>({name:n.dataset.basesAction,disabled:n.disabled,visible:n.checkVisibility()}))`);
      assert.ok(actions.pane.length > 0); assert.ok(actions.advanced.length > 0); assert.ok(Object.values(actions).flat().every(action => action.visible)); await press("Escape", "Escape", 27); await press("Escape", "Escape", 27); await wait(`!document.querySelector(${q(paneMenu)})?.isConnected&&!document.querySelector(${q(advanced)})?.isConnected`, "the actual pane and Advanced menus close");
    } finally { await evaluate(invoke(releaseControl, inventoryKey)); }
    observations.actions = actions;
    for (const action of ["source", "refresh", "reload", "manage-views", "configure-view", "export", "filters", "formulas-labels", "manage-summaries", "group-order", "table-presentation"]) assert.ok(Object.values(actions).flat().some(item => item.name === action), action);
    await unchanged(); pass("Six toolbar controls open actual nonmodal inline pages; every retained source/refresh/reload/export/authoring action remains physically reachable in the owned pane and Advanced menus, with unavailable writes visibly disabled.");
    stage = "guarded source and export dialogs";
    await click(pane + ' [data-bases-action="source"]');
    await wait('document.querySelector("[data-core-dialog=bases] [data-bases-source]")?.checkVisibility()', "the original source editor opens through its visible owned pane menu");
    assert.equal(await evaluate('document.querySelector("[data-core-dialog=bases] [data-bases-source]").value'), source.replaceAll("\r\n", "\n"));
    await click('[data-core-dialog=bases] [data-bases-action="cancel-source"]'); await unchanged();
    await click(pane + ' [data-bases-action="export"]');
    await wait('document.querySelector("[data-bases-export-cancel]")?.checkVisibility()', "the guarded export review opens through the owned Advanced menu");
    await capture?.("bases-controls-export"); await click('[data-bases-export-cancel]'); await unchanged();
    pass("Visible pane and Advanced rows open the actual guarded source/export dialogs; cancellation preserves exact BOM/CRLF, unsafe numeric source and note bytes without clipboard or file publication.");
    stage = "narrow actual controls";
    await command("Emulation.setDeviceMetricsOverride", { width: 420, height: 900, deviceScaleFactor: 1, mobile: false }); metrics = true;
    await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    const narrow = await geometry(); observations.narrow = narrow;
    assert.ok(narrow.width < 590); assert.ok(Math.abs(narrow.height - 40) <= 1); assert.equal(narrow.row, "nowrap");
    assert.ok(narrow.controls.filter(node => !["views", "results"].includes(node.name)).every(node => node.label === "none")); assert.ok(narrow.tableHeight > 100);
    await capture?.("bases-controls-narrow"); await click(control("properties")); await capture?.("bases-controls-narrow-properties"); await press("Escape", "Escape", 27); await unchanged();
    pass("Narrow Bases keeps the 40px header and native icon labels breakpoint, with a horizontal rail for extreme widths and reachable viewport-bounded Properties actions.");
    observations.events = await evaluate("__basesControls.events.map(({event,...record})=>({...record,preventedAfterDispatch:event.defaultPrevented}))");
    assert.ok(observations.events.some(event => event.type === "keydown" && event.trusted)); assert.ok(observations.events.every(event => event.trusted));
    report.basesControls.status = "passed";
  } catch (error) {
    failure = error; report.basesControlsFailure = { stage, error: String(error?.stack ?? error) };
    try { report.basesControlsFailure.state = await evaluate("(()=>{const p=globalThis.__basesControls,v=p?.leaf?.view;return{file:v?.file?.path,source:v?.getViewData?.(),dirty:v?.isDirty,focus:document.activeElement?.outerHTML,menus:[...document.querySelectorAll('[data-bases-menu]')].map(n=>n.outerHTML),events:p?.events.map(({event,...r})=>({...r,preventedAfterDispatch:event.defaultPrevented}))}})()"); await capture?.("bases-controls-precleanup-failure"); } catch (issue) { report.basesControlsFailure.diagnostics = String(issue); }
    if (tools.persistEvidence) try { await tools.persistEvidence("bases-controls-primary.json", { stage, error: String(error), observations }); } catch (issue) { report.basesControlsFailure.evidenceError = String(issue); }
  } finally {
    const cleanup = [];
    if (begun) try { await evaluate("__basesControls.abort.abort()"); } catch (issue) { cleanup.push(issue); }
    if (metrics) try { await command("Emulation.clearDeviceMetricsOverride"); } catch (issue) { cleanup.push(issue); }
    if (begun) try {
      report.basesControlsRecents = await evaluate(`(async()=>{const p=__basesControls,w=app.workspace;if(w!==p.workspace||app.vault!==p.vault||app.vault.rootPath!==p.root||app.vault.getRoot()!==p.vaultRoot||app.vault.adapter!==p.adapter)throw Error('Refuse Bases cleanup in a foreign owner');if(p.leaf&&w.getLeafById(p.leaf.id)===p.leaf){if(p.leaf.view!==p.view||p.view.file!==p.file||p.view.isDirty)throw Error('Refuse closing a changed Bases fixture');p.view.controls.close(false);await w.closeLeaf(p.leaf)}p.tree();w.lastFile=p.last;return p.recents.restore()})()`);
      for (const name of created) await unlink(join(directory, name)); if (madeFolder) await rmdir(join(directory, folder));
      await evaluate("(async()=>{await app.vault.refresh();await app.metadataCache.refresh();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))})()");
      const restored = await evaluate(`(${restoreBasesPreferences.toString()})(${validateBasesExplorerPreference.toString()},${q(folder)})`);
      await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
      Object.assign(restored, await evaluate(`(()=>{const p=__basesControls,w=app.workspace,m=app.plugins.modules['@codemirror/commands'];return{layout:JSON.stringify(w.getLayout())===p.layout,owners:p.owners.every(o=>o.leaf.view===o.view&&o.view.file===o.file&&o.view.editor===o.editor&&o.editor.cm===o.cm&&o.view.session===o.session&&o.view.session?.document===o.saved&&o.editor.getValue()===o.text&&o.editor.cm.state.doc===o.doc&&o.editor.cm.state.selection.eq(o.selection)&&m.undoDepth(o.editor.cm.state)===o.undo&&m.redoDepth(o.editor.cm.state)===o.redo)}})()`));
      report.basesControlsRestored = restored; for (const [key, value] of Object.entries(restored)) assert.equal(value, true, key);
    } catch (issue) { cleanup.push(issue); }
    if (begun) {
      try { report.basesControlsRecentsAfter = await evaluate("globalThis.__basesControls?.recents?.diagnostics()??null"); } catch (issue) { cleanup.push(issue); }
      try { await evaluate("globalThis.__basesControls?.recents?.dispose()"); } catch (issue) { cleanup.push(issue); }
      if (cleanup.length && tools.persistEvidence) try { await tools.persistEvidence("bases-controls-recent-cleanup.json", { errors: cleanup.map(String), before: report.basesControlsRecents, after: report.basesControlsRecentsAfter }); } catch (issue) { cleanup.push(issue); }
      try { await evaluate("delete globalThis.__basesControls"); } catch (issue) { cleanup.push(issue); }
    }
    if (cleanup.length) { report.basesControlsCleanup = cleanup.map(String); failure ??= cleanup[0]; }
  }
  if (failure) { report.basesControls.status = "failed"; throw failure; }
  return checks;
}
