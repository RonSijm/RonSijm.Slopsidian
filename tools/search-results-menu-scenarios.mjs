import assert from "node:assert/strict";
import * as nodeFs from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { beginBookmarkFiles, finishBookmarkFiles } from "./bookmark-file-actions-scenarios.mjs";
import { beginWindowRealmAudit, finishWindowRealmAudit } from "./window-menu-scenarios.mjs";
const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
export const SEARCH_MENU_QUERY = 'path:"Search result files" menuneedle';
export const SEARCH_MENU_INPUTS = Object.freeze({
  "Search results peer.md": "# Independent Search menu peer Ω\n\nOriginal stored peer text.\n",
  ".obsidian/global-search.json": JSON.stringify({ showFullPath: false, linkStyle: "none", listStyle: "none", future: { keep: [1, false, "Ω"] } }, null, 2) + "\n",
  ...Object.fromEntries(Array.from({ length: 205 }, (_, i) => [`Search result files/Note ${String(i + 1).padStart(3, "0")}.md`, (i === 0 ? "\ufeff" : "") + `# Search fixture ${i + 1}\n\nmenuneedle\n`])),
  "Search result files/A/Shared Ω.md": "# Shared A\n\nmenuneedle\n",
  "Search result files/B/Shared Ω.md": "# Shared B\n\nmenuneedle\n",
});

async function prepareSearchMenuFixture(query) {
  const p = __bookmarkFileCase, w = p.w, legacy = app.core.getEnabledPluginById("global-search"); if (!legacy?.panel || !legacy.input) throw Error("Missing actual default Search sidebar");
  p.searchMenu = { legacy, panel: legacy.panel, input: legacy.input, legacyQuery: legacy.getGlobalSearchQuery(), legacyCase: legacy.matchCase, legacyCollapsed: [...legacy.collapsed],
    preferences: ["search", "sidebars"].map(id => ({ id, present: w.viewOptions.has(id), value: w.viewOptions.get(id) })), sidebar: { ...app.sidebars.preferred }, peerInitial: p.peer.view.editor?.getValue(), popupWindow: null, popupSurface: null };
  if (app.vault.readOnly) { await p.source.openFile(app.vault.getFileByPath("Search result files/Note 001.md")); await p.source.openFile(app.vault.getFileByPath("Search result files/Note 002.md")); await p.source.openFile(p.files[0]); }
  p.searchLeaf = w.createLeafBySplit(p.source, "vertical"); p.owned.push(p.searchLeaf);
  await p.searchLeaf.setViewState({ type: "search", state: { query }, active: false }); p.searchLeaf.setPinned(true); w.setActiveLeaf(p.peer, { focus: false });
  legacy.openGlobalSearch(query); w.setActiveLeaf(p.peer, { focus: false }); await w.whenIdle();
  return { search: p.searchLeaf.id, peer: p.peer.id, source: p.source.id, readOnly: app.vault.readOnly, query };
}

async function finishSearchMenuFixture(finish) {
  const p = globalThis.__bookmarkFileCase; if (!p) return { absent: true }; const extra = p.searchMenu;
  if (extra) {
    if (extra.peer) {
      const s = extra.peer;
      if (p.peer.view !== s.view || p.peer.view.editor !== s.editor || p.peer.view.editor?.getValue() !== s.text) throw Error("Refuse replacing an unknown Search peer draft");
      if (p.peer.view.session?.dirty) { p.peer.view.editor.setValue(extra.peerInitial); await p.w.whenIdle(); if (p.peer.view.session.dirty) throw Error("The owned Search peer did not restore"); }
    }
    if (app.core.getEnabledPluginById("global-search") !== extra.legacy || extra.legacy.panel !== extra.panel || extra.legacy.input !== extra.input) throw Error("Refuse restoring a changed original Search provider");
    extra.legacy.openGlobalSearch(extra.legacyQuery); extra.legacy.matchCase = extra.legacyCase; extra.legacy.collapsed = new Set(extra.legacyCollapsed); extra.legacy.refresh();
    for (const side of ["left", "right"]) if (app.sidebars.views.has(extra.sidebar[side])) app.sidebars.show(extra.sidebar[side]);
    for (const old of extra.preferences) { if (old.present) p.w.viewOptions.set(old.id, old.value); else p.w.viewOptions.delete(old.id); }
  }
  const w = p.w, win = extra?.popupWindow, surface = extra?.popupSurface, result = await finish();
  if (win) { if (w.windows.includes(win) && !win.closeRequested && !win.releasing) { await w.closeWindow(win); await w.whenIdle(); } for (let i = 0; i < 100 && w.windows.includes(win); i++) await new Promise(resolve => setTimeout(resolve, 20)); if (w.windows.includes(win) || !surface.isClosed()) throw Error("Owned Search popup release was not acknowledged"); }
  return { ...result, legacyProviderExact: true, legacyQueryRestored: !extra || extra.legacy.getGlobalSearchQuery() === extra.legacyQuery, popupReleaseAcknowledged: true };
}

function stampSearchPeer() {
  const p = __bookmarkFileCase, leaf = p.peer, view = leaf.view, editor = view.editor, commands = app.plugins.modules["@codemirror/commands"];
  p.searchMenu.peer = { leaf, view, editor, cm: editor?.cm, doc: editor?.cm.state.doc, selection: editor?.cm.state.selection, text: editor?.getValue(), session: view.session, saved: view.session?.document,
    history: leaf.history, entries: [...leaf.history], historyJSON: JSON.stringify(leaf.history), index: leaf.historyIndex, parent: leaf.parent, root: leaf.getRoot(), pinned: leaf.pinned, group: p.w.getGroup(leaf),
    undo: editor ? commands.undoDepth(editor.cm.state) : null, redo: editor ? commands.redoDepth(editor.cm.state) : null };
  return { dirty: Boolean(view.session?.dirty), undo: p.searchMenu.peer.undo, redo: p.searchMenu.peer.redo };
}
function searchPeerExact() {
  const p = __bookmarkFileCase, s = p.searchMenu.peer, leaf = p.peer, view = leaf.view, commands = app.plugins.modules["@codemirror/commands"];
  if (leaf !== s.leaf || view !== s.view || view.editor !== s.editor || view.editor?.cm !== s.cm || view.editor?.cm.state.doc !== s.doc || view.editor?.cm.state.selection !== s.selection
    || view.editor?.getValue() !== s.text || view.session !== s.session || view.session?.document !== s.saved || leaf.history !== s.history || leaf.historyIndex !== s.index
    || JSON.stringify(leaf.history) !== s.historyJSON || leaf.history.some((entry, i) => entry !== s.entries[i]) || leaf.parent !== s.parent || leaf.getRoot() !== s.root || leaf.pinned !== s.pinned || p.w.getGroup(leaf) !== s.group
    || s.editor && (commands.undoDepth(s.cm.state) !== s.undo || commands.redoDepth(s.cm.state) !== s.redo)) throw Error("The independent Search peer editor, Undo/Redo, history or owner changed");
  return { exact: true, active: p.w.activeLeaf.id, dirty: Boolean(view.session?.dirty) };
}
function installSearchClipboardPorts() {
  const p = __bookmarkFileCase, documents = [document, p.searchMenu.popupSurface.document];
  p.searchMenu.clipboards = documents.map((document, index) => {
    const navigator = document.defaultView.navigator, descriptor = Object.getOwnPropertyDescriptor(navigator, "clipboard"), original = navigator.clipboard;
    const record = { navigator, descriptor, original, realm: index ? "popup" : "main", calls: [], mode: "success", resolve: null, unavailable: false, port: null };
    record.port = { writeText(text) { if (this !== record.port) throw Error("Wrong clipboard receiver"); record.calls.push({ realm: record.realm, text, mode: record.mode }); if (record.mode === "denied") return Promise.reject(Error("Synthetic final clipboard permission denial")); if (record.mode === "held") return new Promise(resolve => { record.resolve = resolve; }); return Promise.resolve(); } };
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: record.port }); return record;
  });
  return { declaredBoundary: "Only the final navigator.clipboard.writeText is recorded; no OS clipboard delivery.", realms: p.searchMenu.clipboards.map(r => r.realm) };
}
function restoreSearchClipboardPorts() {
  const records = __bookmarkFileCase.searchMenu.clipboards ?? [];
  for (const r of records) {
    const current = Object.getOwnPropertyDescriptor(r.navigator, "clipboard");
    if (current?.value !== (r.unavailable ? undefined : r.port)) throw Error("The declared Search clipboard port has another owner");
    if (r.descriptor) Object.defineProperty(r.navigator, "clipboard", r.descriptor); else delete r.navigator.clipboard;
    const restored = Object.getOwnPropertyDescriptor(r.navigator, "clipboard");
    if (r.navigator.clipboard !== r.original || (r.descriptor ? !restored || ["value", "get", "set", "writable", "enumerable", "configurable"].some(k => restored[k] !== r.descriptor[k]) : restored !== undefined)) throw Error("Search clipboard descriptor restoration failed");
  }
  return { restored: true, records: records.map(r => ({ realm: r.realm, calls: r.calls })) };
}

/** Independent retained-reference formatter, used only to compare actual UI output. */
function expectedSearchCopy(paths, full, link, list) {
  return paths.map((path, i) => { const name = path.split("/").at(-1), dot = name.lastIndexOf("."), basename = name.slice(0, dot), extension = name.slice(dot + 1), short = extension === "md" ? basename : name;
    const target = full ? path : short, text = link === "wikilink" ? `[[${target}]]` : link === "markdown" ? `[${basename}](${target})` : target;
    return (list === "num" ? `${i + 1}. ` : list === "-" || list === "*" ? list + " " : "") + text;
  }).join("\n");
}

/** Shared hidden fixture; baseline mode records the real pre-product control state. */
export async function checkSearchResultsMenu({ host, directory, files = nodeFs, targetPath = "CRLF.md", report, evaluate, command, press, wait, capture, connectWindow }) {
  const baseline = process.env.SLOPSIDIAN_SEARCH_RESULTS_BASELINE === "1", detail = report.searchResultsMenu = { status: "running", host, baseline, checks: [], menus: [], products: [], formats: [], limits: ["Actual local synthetic native/OPFS/cached-read-only application in hidden offscreen windows; no OS picker, physical clipboard or external browser.", "The retained default 1.15.1 static contract is the comparison reference; this is not fresh latest-upstream runtime parity."] };
  let prepared = false, popup, failure;
  let originalSettings, latestSettings, originalBookmarks, latestBookmarks, portsInstalled = false;
  const main = { evaluate, command, press, wait }, review = '[data-search-copy-review]', preview = review + ' [data-search-copy-preview]', copy = review + ' [data-search-copy-action="copy"]', done = review + ' [data-search-copy-action="done"]';
  const copyRow = '.menu [data-search-results-copy]', bookmarkRow = '.menu [data-bookmark-search-action]', modal = '.modal[data-core-dialog="bookmarks"]', title = modal + ' [data-bookmark-field="title"]';
  const settingsPath = directory && join(directory, ".obsidian", "global-search.json"), bookmarksPath = directory && join(directory, ".obsidian", "bookmarks.json");
  const pass = text => { detail.checks.push(text); report.checks.push(text); console.log("PASS " + text); };
  const idle = () => evaluate("(async()=>{await app.core.whenIdle();await app.workspace.whenIdle();return true})()");
  const preserve = async () => { const result = await evaluate(invoke(searchPeerExact)); assert.equal(result.exact, true); return result; };
  const pointer = async (client, selector, disabled = false) => {
    const point = await client.evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e||!e.checkVisibility()||(!${disabled}&&e.disabled))throw Error('Missing Search control '+${q(selector)});e.scrollIntoView({block:'nearest',inline:'nearest'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return{x,y,reachable:b.width>0&&b.height>0&&e.contains(document.elementFromPoint(x,y))}})()`);
    assert.equal(point.reachable, true, selector); for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await client.command("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }) });
  };
  const menu = async (client, selector, label, keyboard = false) => {
    if (keyboard) { await client.evaluate(`document.querySelector(${q(selector)}).focus()`); await client.press("ArrowDown", "ArrowDown", 40); } else await pointer(client, selector);
    await client.wait(`!!document.querySelector(${q(copyRow)})&&!!document.querySelector(${q(bookmarkRow)})`, "real Search results menu");
    const data = await client.evaluate(`(()=>{const e=document.querySelector('[data-search-results-menu]'),b=e.getBoundingClientRect();return{label:${q(label)},contained:b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight,rows:[...e.querySelectorAll('button')].map(e=>({title:e.dataset.menuTitle,tag:e.tagName,disabled:e.disabled,icon:!!e.querySelector('svg path,svg rect,svg polyline')}))}})()`);
    assert.equal(data.contained, true); for (const row of data.rows.filter(r => ["Copy search results", "Bookmark..."].includes(r.title))) { assert.equal(row.tag, "BUTTON"); assert.equal(row.icon, true); } detail.menus.push(data);
    if (label) await capture(label, { command: client.command }); return data;
  };
  const ready = client => client.wait(`!!document.querySelector(${q(preview)})&&!document.querySelector(${q(preview)}).disabled`, "ready current Search copy review");
  const openCopy = async client => { await pointer(client, copyRow); await ready(client); assert.equal(await client.evaluate(`document.activeElement===document.querySelector(${q(preview)})&&document.activeElement.selectionStart===0&&document.activeElement.selectionEnd===document.activeElement.value.length`), true); };
  const closeCopy = async client => { await pointer(client, done); await client.wait(`!document.querySelector(${q(review)})`, "Search review Done"); };
  const readProduct = async (path, label) => { const bytes = Buffer.from(await files.readFile(path)); const output = process.env.SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR; assert.ok(output); const target = join(output, label + ".json"); await nodeFs.writeFile(target, bytes, { flag: "wx" }); detail.products.push({ label, path: target, sha256: sha(bytes), bytes: bytes.length }); return bytes; };
  const settingsAck = async () => { if (!detail.initial.readOnly) { latestSettings = Buffer.from(await files.readFile(settingsPath)); const data = JSON.parse(latestSettings); assert.deepEqual(data.future, { keep: [1, false, "Ω"] }); return data; } };
  const choose = async (client, attribute, value, choices) => {
    const selector = review + ` [${attribute}]`; let current = await client.evaluate(`document.querySelector(${q(selector)}).value`);
    while (current !== value) { const delta = choices.indexOf(value) - choices.indexOf(current); assert.notEqual(delta, 0); await client.evaluate(`document.querySelector(${q(selector)}).focus()`); await client.press(delta > 0 ? "ArrowDown" : "ArrowUp", delta > 0 ? "ArrowDown" : "ArrowUp", delta > 0 ? 40 : 38); await ready(client); const next = await client.evaluate(`document.querySelector(${q(selector)}).value`); assert.notEqual(next, current, "Actual keyboard selection advanced"); current = next; await settingsAck(); }
  };
  try {
    if (!baseline && !await evaluate("app.vault.readOnly")) { originalSettings = Buffer.from(await files.readFile(settingsPath)); originalBookmarks = Buffer.from(await files.readFile(bookmarksPath)); }
    await evaluate(invoke(beginBookmarkFiles, targetPath, "Search results peer.md")); prepared = true; await evaluate(invoke(beginWindowRealmAudit)); detail.initial = await evaluate(invoke(prepareSearchMenuFixture, SEARCH_MENU_QUERY));
    const pane = `[data-search-pane=${q(detail.initial.search)}]`, complete = `${pane} [data-search-status]`;
    await wait(`document.querySelector(${q(complete)})?.dataset.searchComplete==='true'&&!document.querySelector(${q(complete)}).classList.contains('is-error')`, "actual completed Search workspace query");
    await wait(`document.querySelector('[data-discovery-view="search"] [data-search-status]')?.dataset.searchComplete==='true'`, "actual completed default Search sidebar query");
    detail.before = await evaluate(`(()=>{const p=__bookmarkFileCase;return{workspaceMore:!!p.searchLeaf.view.contentEl.querySelector('[data-search-results-more]'),sidebarMore:!!p.searchMenu.panel.querySelector('[data-search-results-more]'),workspaceFiles:p.searchLeaf.view.results.map(r=>r.path),sidebarFiles:p.searchMenu.legacy.results.map(r=>r.path),workspaceRendered:p.searchLeaf.view.contentEl.querySelectorAll('[data-search-file]').length,sidebarQuery:p.searchMenu.legacy.getGlobalSearchQuery()}})()`);
    if (baseline) { assert.equal(detail.before.workspaceMore, false); assert.equal(detail.before.sidebarMore, false); assert.equal(detail.before.workspaceFiles.length, detail.initial.readOnly ? 2 : 207); assert.equal(detail.before.workspaceRendered, detail.initial.readOnly ? 2 : 200); await capture("search-results-before-main"); pass("Actual pre-change default/sidebar and workspace Search show real completed results but have no results More control; full query results exceed the rendered limit on writable storage."); }
    else {
      assert.equal(detail.before.workspaceMore, true); assert.equal(detail.before.sidebarMore, true); assert.equal(detail.before.workspaceFiles.length, detail.initial.readOnly ? 2 : 207); assert.equal(detail.before.workspaceRendered, detail.initial.readOnly ? 2 : 200);
      if (!detail.initial.readOnly) { assert.equal(await evaluate("app.markdownAutosave.enabled"), false); await pointer(main, `[data-leaf-id=${q(detail.initial.peer)}] .cm-content`); await press("End", "End", 35, 2); await command("Input.insertText", { text: "\nUnwritten independent Search peer Ω" }); }
      await evaluate(`(async()=>{const p=__bookmarkFileCase;app.metadataCache.updateOpenDocuments();p.searchLeaf.view.setQuery(${q(SEARCH_MENU_QUERY)});p.searchMenu.legacy.openGlobalSearch(${q(SEARCH_MENU_QUERY)});p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle()})()`);
      await wait(`document.querySelector(${q(complete)})?.dataset.searchComplete==='true'&&!!__bookmarkFileCase.searchLeaf.view.captureSearchCopy()&&!!__bookmarkFileCase.searchMenu.legacy.captureSearchCopy()`, "current query after real peer editing");
      detail.peer = await evaluate(invoke(stampSearchPeer)); if (!detail.initial.readOnly) { assert.equal(detail.peer.dirty, true); assert.ok(detail.peer.undo > 0); }
    }
    detail.popup = await evaluate(`(async()=>{const p=__bookmarkFileCase,l=p.w.getLeaf('window');p.owned.push(l);p.searchPopup=l;p.searchMenu.popupWindow=l.getRoot();p.searchMenu.popupSurface=l.getRoot().surface;await l.setViewState({type:'search',state:{query:${q(SEARCH_MENU_QUERY)}},active:false});p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle();return{id:l.id,name:l.getRoot().surface.name}})()`);
    popup = await connectWindow(detail.popup.name); await popup.wait(`document.querySelector('[data-search-status]')?.dataset.searchComplete==='true'&&!document.querySelector('[data-search-status]').classList.contains('is-error')`, "actual completed popup Search query");
    if (baseline) { assert.equal(await popup.evaluate("!!document.querySelector('[data-search-results-more]')"), false); await capture("search-results-before-popup", { command: popup.command }); pass("Actual pre-change popup Search also lacks the results More control, with its real owned worker and source document."); }
    else {
      detail.clipboardBoundary = await evaluate(invoke(installSearchClipboardPorts)); portsInstalled = true;
      const sourceMore = pane + ' [data-search-results-more]', sidebarMore = '[data-discovery-view="search"] [data-search-results-more]', popupMore = '[data-search-results-more]';
      const sorted = [...detail.before.workspaceFiles].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0));
      const allExpected = new Set(detail.initial.readOnly ? Object.keys(SEARCH_MENU_INPUTS).filter(p => /Note 00[12]\.md$/.test(p)) : Object.keys(SEARCH_MENU_INPUTS).filter(p => p.startsWith("Search result files/")));
      assert.deepEqual(new Set(sorted), allExpected);
      const beforePassive = await preserve(); assert.equal(await evaluate("(()=>{const p=__bookmarkFileCase;return !!p.searchLeaf.view.captureSearchMenuOwner()&&!!p.searchLeaf.view.captureSearchCopy()&&!!p.searchMenu.legacy.captureSearchMenuOwner()&&!!p.searchMenu.legacy.captureSearchCopy()})()"), true); assert.deepEqual(await preserve(), beforePassive);
      await menu(main, sidebarMore, "search-results-sidebar-menu-dark"); assert.equal(detail.menus.at(-1).rows.find(r => r.title === "Copy search results").disabled, false); assert.equal(detail.menus.at(-1).rows.find(r => r.title === "Bookmark...").disabled, detail.initial.readOnly);
      await openCopy(main); assert.equal(await evaluate(`document.querySelector(${q(preview)}).value`), expectedSearchCopy(detail.before.sidebarFiles, false, "none", "none")); await capture("search-results-sidebar-copy-dark"); assert.equal((await preserve()).active, detail.initial.peer);
      if (!detail.initial.readOnly) assert.deepEqual(Buffer.from(await files.readFile(settingsPath)), originalSettings);
      assert.equal(await evaluate("__bookmarkFileCase.searchMenu.clipboards.every(r=>r.calls.length===0)"), true); await closeCopy(main);
      pass("Actual default-sidebar More offers painted Copy/Bookmark buttons; opening its selected editable review performs no clipboard or preference write and leaves the independent editor exact.");

      await menu(main, sourceMore, "search-results-workspace-menu-keyboard", true); await openCopy(main);
      for (const full of [false, true]) for (const link of ["none", "wikilink", "markdown"]) for (const list of ["none", "-", "*", "num"]) {
        const fullSelector = review + ' [data-search-copy-full-path]'; if (await evaluate(`document.querySelector(${q(fullSelector)}).checked`) !== full) { await pointer(main, fullSelector); await ready(main); await settingsAck(); }
        await choose(main, "data-search-copy-link-style", link, ["none", "wikilink", "markdown"]); await choose(main, "data-search-copy-list-style", list, ["none", "-", "*", "num"]);
        const actual = await evaluate(`document.querySelector(${q(preview)}).value`), expected = expectedSearchCopy(sorted, full, link, list); assert.equal(actual, expected);
        const format = { full, link, list, files: sorted.length, bytes: Buffer.byteLength(actual), sha256: sha(actual), text: actual }; detail.formats.push(format);
        if (!detail.initial.readOnly) { const data = await settingsAck(); assert.equal(data.showFullPath, full); assert.equal(data.linkStyle, link); assert.equal(data.listStyle, list); }
      }
      await capture("search-results-workspace-copy-formatted"); await preserve();
      if (!detail.initial.readOnly) { latestSettings = await readProduct(settingsPath, "search-results-settings-saved"); assert.deepEqual(JSON.parse(latestSettings).future, { keep: [1, false, "Ω"] }); }
      const output = process.env.SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR, formatPath = join(output, "search-results-format-transcripts.json"), formatBytes = Buffer.from(JSON.stringify(detail.formats, null, 2) + "\n"); await nodeFs.writeFile(formatPath, formatBytes, { flag: "wx" }); detail.products.push({ label: "search-results-format-transcripts", path: formatPath, bytes: formatBytes.length, sha256: sha(formatBytes) });
      pass("All 24 real keyboard/pointer path/link/list combinations match the retained reference exactly and include every matching file beyond the 200-file renderer cap; writable choices persist with unknown fields intact and read-only choices stay transient.");
      await pointer(main, preview); await press("a", "KeyA", 65, 2); const edited = "Reviewed Search results Ω\nExact editable preview text."; await command("Input.insertText", { text: edited });
      await evaluate("__bookmarkFileCase.searchMenu.clipboards[0].mode='denied'"); await pointer(main, copy); await wait(`document.querySelector(${q(review+' [data-search-copy-error]')})?.textContent.includes('Synthetic final clipboard permission denial')&&!document.querySelector(${q(copy)}).disabled`, "inline clipboard denial and retry"); assert.equal(await evaluate(`document.querySelector(${q(preview)}).value`), edited); await capture("search-results-copy-denied");
      await evaluate("__bookmarkFileCase.searchMenu.clipboards[0].mode='success'"); await pointer(main, copy); await wait(`document.querySelector(${q(review+' [data-search-copy-status]')})?.textContent.includes('Copied to clipboard')`, "acknowledged final edited-text copy"); assert.equal(await evaluate("__bookmarkFileCase.searchMenu.clipboards[0].calls.at(-1).text"), edited); await capture("search-results-copy-edited-success"); await closeCopy(main); await preserve();
      pass("Actual trusted typing changes the editable preview; a declared final clipboard denial stays inline and retry copies that exact edited text only after acknowledgement, without touching the OS clipboard.");

      await menu(main, sourceMore, null, true); await openCopy(main); assert.equal(await evaluate(`document.querySelector(${q(review+' [data-search-copy-full-path]')}).checked`), !detail.initial.readOnly); assert.equal(await evaluate(`document.querySelector(${q(review+' [data-search-copy-link-style]')}).value`), detail.initial.readOnly ? "none" : "markdown"); await closeCopy(main);
      await evaluate("(()=>{const r=__bookmarkFileCase.searchMenu.clipboards[0];r.unavailable=true;Object.defineProperty(r.navigator,'clipboard',{configurable:true,value:undefined})})()"); await menu(main, sourceMore, null, true); await pointer(main, copyRow); await ready(main); assert.equal(await evaluate(`document.querySelector(${q(copy)}).disabled&&!document.querySelector(${q(preview)}).disabled`), true); await capture("search-results-copy-unavailable"); await closeCopy(main);
      await evaluate("(()=>{const r=__bookmarkFileCase.searchMenu.clipboards[0];r.unavailable=false;Object.defineProperty(r.navigator,'clipboard',{configurable:true,value:r.port})})()");
      pass("Reopening uses acknowledged formatting preferences on writable storage and initial choices in read-only storage; missing clipboard access leaves the actual result text available for manual selection.");

      await menu(popup, popupMore, "search-results-popup-menu-dark"); await preserve(); await popup.press("Escape", "Escape", 27); await evaluate("app.workspace.setActiveLeaf(__bookmarkFileCase.peer,{focus:false})"); await idle(); await menu(popup, popupMore, null, true); await openCopy(popup); assert.equal(await evaluate(`!!document.querySelector(${q(review)})`), false);
      const popupText = "Popup-only reviewed results Ω"; await pointer(popup, preview); await popup.press("a", "KeyA", 65, 2); await popup.command("Input.insertText", { text: popupText });
      await pointer(popup, copy); await popup.wait(`document.querySelector(${q(review+' [data-search-copy-status]')})?.textContent.includes('Copied to clipboard')`, "actual popup clipboard acknowledgement"); assert.equal(await evaluate("__bookmarkFileCase.searchMenu.clipboards[1].calls.at(-1).text"), popupText); assert.equal(await evaluate("__bookmarkFileCase.searchMenu.clipboards[0].calls.length"), 2); await capture("search-results-popup-copy-dark", { command: popup.command }); await closeCopy(popup); assert.equal((await preserve()).active, detail.initial.peer);
      pass("The real popup More opens and copies through its own document/clipboard boundary while the main document has no review and the independent draft, selection, Undo/Redo and history remain exact.");

      await menu(popup, popupMore, null, true); await openCopy(popup); await evaluate("__bookmarkFileCase.searchMenu.clipboards[1].mode='held'"); await pointer(popup, copy); assert.equal(await popup.evaluate(`document.querySelector(${q(copy)}).disabled&&!document.querySelector(${q(review+' [data-search-copy-status]')}).textContent.includes('Copied')`), true);
      await evaluate(`__bookmarkFileCase.searchPopup.view.setQuery(${q(SEARCH_MENU_QUERY+' changed')})`); await evaluate("__bookmarkFileCase.searchMenu.clipboards[1].resolve()"); await popup.wait(`document.querySelector(${q(review+' [data-search-copy-error]')})?.textContent.includes('source changed')&&document.querySelector(${q(copy)}).disabled`, "retired pending popup review"); await capture("search-results-popup-copy-retired", { command: popup.command });
      await evaluate(`__bookmarkFileCase.searchPopup.view.setQuery(${q(SEARCH_MENU_QUERY)})`); await popup.wait("document.querySelector('[data-search-status]')?.dataset.searchComplete==='true'", "restored actual popup query"); assert.equal(await popup.evaluate(`document.querySelector(${q(copy)}).disabled&&!document.querySelector(${q(review+' [data-search-copy-status]')}).textContent.includes('Copied')`), true); await closeCopy(popup); await evaluate("__bookmarkFileCase.searchMenu.clipboards[1].mode='success'"); await preserve();
      pass("A held real popup copy retires after its actual query changes; the late recorder acknowledgement never becomes a new owner's success and restoring the old query does not revive that review.");

      for (const [client, selector, name, label] of [[main, sidebarMore, "Synthetic Search sidebar Ω", "search-results-sidebar-bookmark-dialog"], [popup, popupMore, "Synthetic Search popup Ω", "search-results-popup-bookmark-dialog"]]) {
        await menu(client, selector, null, true); await evaluate("app.workspace.setActiveLeaf(__bookmarkFileCase.peer,{focus:false})");
        if (detail.initial.readOnly) { const before = await evaluate("JSON.stringify(__bookmarkFileCase.book.document.data)"); await pointer(client, bookmarkRow, true); assert.equal(await client.evaluate(`!!document.querySelector(${q(modal)})`), false); assert.equal(await evaluate("JSON.stringify(__bookmarkFileCase.book.document.data)"), before); await capture(label, { command: client.command }); await client.press("Escape", "Escape", 27); }
        else {
          await pointer(client, bookmarkRow); await client.wait(`!!document.querySelector(${q(modal)})`, "real contextual Search bookmark dialog"); assert.equal(await client.evaluate(`document.activeElement===document.querySelector(${q(title)})&&document.querySelector(${q(modal+' [data-bookmark-field="type"]')}).disabled&&document.querySelector(${q(modal+' [data-bookmark-field="target"]')}).readOnly&&document.querySelector(${q(modal+' [data-bookmark-field="target"]')}).value===${q(SEARCH_MENU_QUERY)}`), true);
          await pointer(client, title); await client.press("a", "KeyA", 65, 2); await client.command("Input.insertText", { text: name }); await capture(label, { command: client.command }); await pointer(client, modal+' [data-bookmark-action="save"]'); await client.wait(`!document.querySelector(${q(modal)})`, "actual Search bookmark save acknowledgement"); await idle();
          latestBookmarks = await readProduct(bookmarksPath, label + "-saved"); const data = JSON.parse(latestBookmarks); assert.equal(data.items.find(i => i.title === name)?.query, SEARCH_MENU_QUERY); assert.deepEqual(data.future, { keep: "original" });
          if (client === popup) assert.equal(await evaluate(`!!document.querySelector(${q(modal)})`), false);
        }
        assert.equal((await preserve()).active, detail.initial.peer);
      }
      pass("Actual default-sidebar and popup Bookmark retain the offered query in title-focused fixed-target source-document dialogs and save real configuration; genuine read-only buttons remain disabled and trusted input opens no writer.");

      await evaluate("app.appearance.mode='moonstone';app.appearance.applyMode()"); await popup.command("Emulation.setDeviceMetricsOverride", { width: 420, height: 500, deviceScaleFactor: 1, mobile: false }); await menu(popup, popupMore, "search-results-popup-menu-light-narrow", true); await openCopy(popup);
      const bounds = await popup.evaluate(`(()=>{const e=document.querySelector(${q(review)}),r=e.getBoundingClientRect();return{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight,horizontalScroll:document.documentElement.scrollWidth>innerWidth}})()`); assert.ok(bounds.left >= 0 && bounds.top >= 0 && bounds.right <= bounds.width && bounds.bottom <= bounds.height); assert.equal(bounds.horizontalScroll, false); detail.narrow = bounds;
      await capture("search-results-popup-copy-light-narrow", { command: popup.command }); await pointer(popup, done); await popup.wait(`!document.querySelector(${q(review)})`, "narrow popup Done"); await popup.command("Emulation.clearDeviceMetricsOverride"); await evaluate("app.appearance.mode='obsidian';app.appearance.applyMode()"); await preserve();
      pass("Actual popup menus and editable review remain contained and operable in the default light theme at 420×500; Done stays reachable and the original theme/viewport are restored.");

      if (!detail.initial.readOnly) {
        const organizer = await evaluate("(async()=>{const p=__bookmarkFileCase,l=p.w.createTab(p.source.parent);p.owned.push(l);await l.setViewState({type:'bookmarks',state:{},active:false});p.w.setActiveLeaf(l,{focus:false});await p.w.whenIdle();return l.id})()");
        for (const name of ["Synthetic Search sidebar Ω", "Synthetic Search popup Ω"]) {
          const address = await evaluate(`__bookmarkFileCase.book.entries().find(e=>e.item.title===${q(name)}).address.join('.')`), selector = `[data-leaf-id=${q(organizer)}] [data-bookmark-address=${q(address)}]`; await evaluate(`document.querySelector(${q(selector)}).focus()`); await press("Delete", "Delete", 46); await wait(`!!document.querySelector(${q(modal+' [data-bookmark-action="confirm-remove"]')})`, "actual Search bookmark removal review"); await pointer(main, modal+' [data-bookmark-action="confirm-remove"]'); await wait(`!document.querySelector(${q(modal)})`, "actual Search bookmark removal acknowledgement"); await idle();
        }
        assert.equal(await evaluate("JSON.stringify(__bookmarkFileCase.book.document.data)===__bookmarkFileCase.originalData"), true); latestBookmarks = Buffer.from(await files.readFile(bookmarksPath)); assert.deepEqual(Buffer.from(await files.readFile(bookmarksPath)), latestBookmarks); if (!latestBookmarks.equals(originalBookmarks)) await files.writeFile(bookmarksPath, originalBookmarks); await evaluate("__bookmarkFileCase.book.reload()"); assert.deepEqual(Buffer.from(await files.readFile(bookmarksPath)), originalBookmarks);
        assert.deepEqual(Buffer.from(await files.readFile(settingsPath)), latestSettings); if (!latestSettings.equals(originalSettings)) await files.writeFile(settingsPath, originalSettings); await evaluate("app.core.refreshSettings()"); assert.deepEqual(Buffer.from(await files.readFile(settingsPath)), originalSettings);
        detail.configuration = { bookmarkLogicalDataExact: true, bookmarkPhysicalBytesRestored: true, settingsPhysicalBytesRestored: true, settingsOriginalSha256: sha(originalSettings), bookmarksOriginalSha256: sha(originalBookmarks) }; await evaluate("app.workspace.setActiveLeaf(__bookmarkFileCase.peer,{focus:false})"); await preserve();
        pass("Real reviewed removals restore original bookmark items/unknown fields; only acknowledged synthetic settings/bookmark bytes are restored before real provider reloads, with original note bytes and the independent draft exact.");
      }
      detail.finalPeer = await preserve();
    }
    detail.status = "passed";
  } catch (error) { failure = error; detail.status = "failed"; detail.error = error.stack ?? String(error); try { detail.failureState = await evaluate("(()=>{const p=globalThis.__bookmarkFileCase;if(!p)return{absent:true};return{coreBusy:app.core.busy,changingLayout:p.w.isChangingLayout,changingFiles:p.w.isChangingFiles,active:p.w.activeLeaf.id,mainReview:document.querySelector('[data-search-copy-review]')?.outerHTML,mainMenu:document.querySelector('[data-search-results-menu]')?.outerHTML,sources:[p.searchLeaf,p.searchPopup].filter(Boolean).map(l=>({id:l.id,visible:l.isVisible(),owner:!!l.view.captureSearchMenuOwner(),copy:!!l.view.captureSearchCopy(),query:l.view.getQuery(),loaded:l.view.isLoaded,parent:l.parent.id,documentClosed:l.view.containerEl.ownerDocument.defaultView.closed})),popupReview:p.searchMenu.popupSurface?.document.querySelector('[data-search-copy-review]')?.outerHTML}})()"); await capture("search-results-failure-main"); await capture("search-results-failure", popup ? { command: popup.command } : {}); } catch (captureError) { detail.captureError = String(captureError); } }
  finally {
    try { if (popup) { await popup.press("Escape", "Escape", 27); await popup.command("Emulation.clearDeviceMetricsOverride"); } await press("Escape", "Escape", 27); if (portsInstalled) { detail.clipboardCleanup = await evaluate(invoke(restoreSearchClipboardPorts)); assert.equal(detail.clipboardCleanup.restored, true); } if (prepared) { detail.cleanup = await evaluate(`(${finishSearchMenuFixture.toString()})(${finishBookmarkFiles.toString()})`); for (const [key, value] of Object.entries(detail.cleanup)) assert.equal(value, true, key); detail.realmAudit = await evaluate(invoke(finishWindowRealmAudit)); assert.equal(detail.realmAudit.restored, true); for (const record of detail.realmAudit.records) { assert.deepEqual(record.errors, []); assert.equal(record.pageHidden, true); } } }
    catch (error) { detail.status = "failed"; detail.cleanupError = error.stack ?? String(error); failure ??= error; }
    popup?.disconnect();
  }
  if (failure) throw failure;
  return detail;
}
