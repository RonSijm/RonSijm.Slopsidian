import assert from "node:assert/strict";
import * as nodeFs from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";

export const BOOKMARK_FILE_ACTIONS_SOURCE = JSON.stringify({ items: [{ type: "group", title: "Pinned", ctime: 1, items: [{ type: "file", path: "Welcome.md", title: "Saved Welcome", ctime: 2, future: { keep: [1, false] } }] }], future: { keep: "original" } }, null, 2) + "\n";
const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`, sha = bytes => createHash("sha256").update(bytes).digest("hex");

export async function beginBookmarkFiles(targetPath, peerPath = "Welcome.md") {
  if (globalThis.__bookmarkFileCase) throw Error("A bookmark file fixture is already active");
  const w = app.workspace, book = app.core.getEnabledPluginById("bookmarks"), target = app.vault.getFileByPath(targetPath), existing = app.vault.getFileByPath(peerPath);
  if (!book || !target || !existing || !app.vault.getAbstractFileByPath("Bookmark folder")) throw Error("Bookmark fixture notes/folder/provider are missing");
  await app.core.whenIdle(); await w.whenIdle(); await w.flushLayout();
  const commands = app.plugins.modules["@codemirror/commands"];
  const p = globalThis.__bookmarkFileCase = { app, w, book, vault: app.vault, root: app.vault.rootPath, adapter: app.vault.adapter, vaultRoot: app.vault.getRoot(),
    originalItems: JSON.stringify(book.items), originalData: JSON.stringify(book.document.data), paths: [target.path, existing.path], files: [target, existing], contents: await Promise.all([target, existing].map(file => app.vault.read(file))),
    tree: w.snapshotTree(), layout: JSON.stringify(w.getLayout()), recents: w.recentFiles.serialize(), lastFile: w.lastFile, active: w.activeLeaf,
    appearance: app.appearance, mode: app.appearance.mode, viewport: { width: innerWidth, height: innerHeight }, docks: [w.leftSplit, w.rightSplit].map(dock => ({ dock, width: dock.width, collapsed: dock.collapsed })), owned: [],
    original: w.leaves().map(leaf => { const view = leaf.view, editor = view.editor; return { leaf, view, parent: leaf.parent, root: leaf.getRoot(), state: JSON.stringify(view.getState()), history: JSON.stringify(leaf.history), index: leaf.historyIndex,
      file: view.file, document: view.containerEl.ownerDocument, session: view.session, saved: view.session?.document, text: editor?.getValue(), editor, cm: editor?.cm, doc: editor?.cm.state.doc, undo: editor ? commands.undoDepth(editor.cm.state) : null, redo: editor ? commands.redoDepth(editor.cm.state) : null, pinned: leaf.pinned }; }),
  };
  p.source = w.getLeaf("tab"); p.owned.push(p.source); await p.source.openFile(target);
  p.peer = w.createLeafBySplit(p.source, "vertical"); p.owned.push(p.peer); await p.peer.openFile(existing); p.source.setPinned(true);
  w.leftSplit.expand(); p.appearance.mode = "obsidian"; p.appearance.applyMode(); await w.whenIdle();
  return { source: p.source.id, peer: p.peer.id, target: target.path, existing: existing.path, readOnly: app.vault.readOnly, version: book.version, viewport: p.viewport };
}

export async function finishBookmarkFiles() {
  const p = globalThis.__bookmarkFileCase; if (!p) return { absent: true };
  const { w } = p;
  if (app !== p.app || app.workspace !== w || app.vault !== p.vault || app.vault.rootPath !== p.root || app.vault.adapter !== p.adapter || app.vault.getRoot() !== p.vaultRoot || app.core.getEnabledPluginById("bookmarks") !== p.book) throw Error("Refuse bookmark cleanup for a different source owner");
  p.appearance.mode = p.mode; p.appearance.applyMode();
  for (const leaf of [...p.owned].reverse()) { if (w.getLeafById(leaf.id) !== leaf) continue; if (leaf.view.file && !p.files.includes(leaf.view.file)) throw Error("Unexpected replacement in an owned bookmark pane"); if (leaf.pinned) leaf.setPinned(false); await w.closeLeaf(leaf); }
  p.tree(); for (const { dock, width, collapsed } of p.docks) { dock.setWidth(width, false); if (dock.collapsed !== collapsed) collapsed ? dock.collapse() : dock.expand(); }
  w.lastFile = p.lastFile; w.recentFiles.load(p.recents);
  const commands = app.plugins.modules["@codemirror/commands"];
  for (const old of p.original) {
    if (w.getLeafById(old.leaf.id) !== old.leaf || old.leaf.view !== old.view || old.leaf.parent !== old.parent || old.leaf.getRoot() !== old.root || old.leaf.pinned !== old.pinned
      || old.view.file !== old.file || old.view.containerEl.ownerDocument !== old.document || JSON.stringify(old.view.getState()) !== old.state || JSON.stringify(old.leaf.history) !== old.history || old.leaf.historyIndex !== old.index
      || old.view.session !== old.session || old.view.session?.document !== old.saved || old.view.editor !== old.editor || old.editor && (old.editor.cm !== old.cm || old.editor.cm.state.doc !== old.doc || old.editor.getValue() !== old.text || commands.undoDepth(old.editor.cm.state) !== old.undo || commands.redoDepth(old.editor.cm.state) !== old.redo)) throw Error("An original bookmark fixture owner or editor changed");
  }
  if (JSON.stringify(await Promise.all(p.files.map(file => app.vault.read(file)))) !== JSON.stringify(p.contents)) throw Error("A bookmark action changed a note");
  if (JSON.stringify(p.book.document.data) !== p.originalData) throw Error("Canonical bookmark data was not restored");
  if (JSON.stringify(w.getLayout()) !== p.layout) throw Error("Full bookmark fixture layout differs; refuse overwriting preferences");
  await w.flushLayout();
  const proof = { originalsExact: true, sourceContentsExact: true, bookmarkDataExact: true, layoutExact: true, recentsExact: JSON.stringify(w.recentFiles.serialize()) === JSON.stringify(p.recents), activeExact: w.activeLeaf === p.active,
    ownedClosed: p.owned.every(leaf => !w.getLeafById(leaf.id) && !leaf.view.isLoaded), themeRestored: p.appearance.mode === p.mode };
  delete globalThis.__bookmarkFileCase; return proof;
}

/** Real renderer menus and modals; fixture-only configuration byte restoration is reported separately. */
export async function checkBookmarkFileActions({ host, directory, files = nodeFs, targetPath = "CRLF.md", report, evaluate, command, click, press, wait, capture }) {
  const detail = report.bookmarkFileActions = { status: "running", host, checks: [], observations: {}, limits: ["Synthetic local fixtures and genuine native/OPFS/cached-read-only storage; no OS picker, physical clipboard or foreground/popout input claim.", "The retained 1.15.1 static reference hides ordinary file header controls until bookmarked. Broader target types, bookmark drag/drop/private APIs and full original-runtime equivalence remain open."] };
  const pass = message => { detail.checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  const modal = '.modal[data-core-dialog="bookmarks"]', row = '.menu [data-bookmark-file-action]', title = modal + ' [data-bookmark-field="title"]';
  let initial, failure, originalBytes, latestBytes;
  const configPath = directory && join(directory, ".obsidian", "bookmarks.json");
  const idle = () => evaluate("(async()=>{await app.core.whenIdle();await app.workspace.whenIdle();return true})()");
  const context = async selector => {
    const point = await evaluate(`(()=>{const e=document.querySelector(${q(selector)});if(!e)throw Error('Missing context target');e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect(),x=r.x+Math.min(18,r.width/2),y=r.y+r.height/2;return{x,y,reachable:e.contains(document.elementFromPoint(x,y))}})()`); assert.equal(point.reachable, true);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, ...(type === "mouseMoved" ? {} : { button: "right", clickCount: 1 }) });
    await wait(`Boolean(document.querySelector(${q(row)}))`, "actual bookmark context action");
  };
  const menuInventory = () => evaluate(`(()=>{const e=document.querySelector(${q(row)});return{count:document.querySelectorAll(${q(row)}).length,title:e.dataset.menuTitle,disabled:e.disabled,icon:!!e.querySelector('.menu-item-icon svg path'),active:app.workspace.activeLeaf.id}})()`);
  const fillTitle = async text => { await evaluate(`document.querySelector(${q(title)}).focus()`); await press("a", "KeyA", 65, 2); await command("Input.insertText", { text }); };
  const save = async () => { await click(modal + ' [data-bookmark-action="save"]'); await wait(`!document.querySelector(${q(modal)})&&!__bookmarkFileCase.book.busy`, "acknowledged bookmark save"); await idle(); };
  try {
    const readonly = await evaluate("app.vault.readOnly"); if (!readonly) originalBytes = await files.readFile(configPath);
    initial = detail.initial = await evaluate(invoke(beginBookmarkFiles, targetPath));
    const tab = `[data-tab-id=${q(initial.source)}]`, header = `[data-bookmark-header=${q(initial.source)}]`, peerHeader = `[data-bookmark-header=${q(initial.peer)}]`;
    await wait(`Boolean(document.querySelector(${q(peerHeader)}))`, "existing bookmark header indicator");
    assert.equal(await evaluate(`!document.querySelector(${q(header)})?.checkVisibility()&&document.querySelector(${q(peerHeader)}).checkVisibility()&&document.querySelector(${q(peerHeader)}).getAttribute('aria-pressed')==='true'`), true);
    await context(tab); detail.observations.fileMenu = await menuInventory();
    assert.equal(detail.observations.fileMenu.count, 1); assert.equal(detail.observations.fileMenu.title, "Bookmark..."); assert.equal(detail.observations.fileMenu.icon, true); assert.equal(detail.observations.fileMenu.disabled, readonly); assert.equal(detail.observations.fileMenu.active, initial.peer);
    await capture("bookmark-file-menu-dark"); await press("Escape", "Escape", 27);
    pass("The visible pinned nonactive file tab receives exactly its own Bookmark row and painted icon without activation; an existing saved file alone displays the filled header indicator.");
    await evaluate(`document.querySelector(${q(tab)}).focus()`); await press("F10", "F10", 121, 8); await wait(`Boolean(document.querySelector(${q(row)}))`, "keyboard bookmark file menu");
    assert.equal((await menuInventory()).disabled, readonly);
    if (readonly) {
      assert.equal(await evaluate(`document.querySelector(${q(peerHeader)}).disabled`), true); await capture("bookmark-file-readonly"); await press("Escape", "Escape", 27);
      pass("Cached read-only notes keep Bookmark visibly disabled, and the existing filled header indicator is disabled; no write dialog is offered.");
    } else {
      await click(row); await wait(`Boolean(document.querySelector(${q(modal)}))`, "contextual Add bookmark dialog");
      assert.equal(await evaluate(`document.activeElement===document.querySelector(${q(title)})&&document.querySelector(${q(modal + ' [data-bookmark-field="target"]')}).value===${q(initial.target)}&&document.querySelector(${q(modal + ' [data-bookmark-field="target"]')}).readOnly&&document.querySelector(${q(modal + ' [data-bookmark-field="type"]')}).disabled&&app.workspace.activeLeaf.id===${q(initial.peer)}`), true);
      await fillTitle("Pinned CRLF"); await evaluate(`document.querySelector(${q(modal + ' [data-bookmark-field="group"]')}).focus()`); await press("ArrowDown", "ArrowDown", 40);
      assert.equal(await evaluate(`document.querySelector(${q(modal + ' [data-bookmark-field="group"]')}).value`), "0"); await capture("bookmark-file-add-dialog"); await save();
      detail.observations.added = await evaluate("(()=>{const p=__bookmarkFileCase,e=p.book.findFileBookmark(p.files[0]);return{address:e.address,item:structuredClone(e.item),data:structuredClone(p.book.document.data),active:p.w.activeLeaf.id}})()");
      assert.deepEqual(detail.observations.added.address, [0, 1]); assert.equal(detail.observations.added.item.path, initial.target); assert.equal(detail.observations.added.active, initial.peer);
      assert.equal(await evaluate(`document.querySelector(${q(header)}).checkVisibility()&&document.querySelector(${q(header)}).getAttribute('aria-pressed')==='true'`), true);
      pass("Keyboard context dispatch opens a title-focused fixed-file dialog; trusted title/group controls save the actual offered file in the existing group and expose its filled header indicator without activating it.");
      const version = await evaluate("__bookmarkFileCase.book.version"); await click(header); await wait(`Boolean(document.querySelector(${q(modal)}))`, "header opens Edit bookmark");
      assert.equal(await evaluate(`document.querySelector(${q(title)}).value`), "Pinned CRLF"); await capture("bookmark-file-header-edit"); await press("Escape", "Escape", 27);
      assert.equal(await evaluate("__bookmarkFileCase.book.version"), version); assert.equal(await evaluate("app.workspace.activeLeaf.id"), initial.peer);
      await context(tab); assert.equal((await menuInventory()).title, "Edit bookmark..."); await click(row); await fillTitle("Renamed CRLF"); await save();
      detail.observations.edited = await evaluate("structuredClone(__bookmarkFileCase.book.findFileBookmark(__bookmarkFileCase.files[0]).item)");
      assert.equal(detail.observations.edited.title, "Renamed CRLF"); assert.equal(detail.observations.edited.ctime, detail.observations.added.item.ctime);
      pass("Existing file/header entry points open Edit bookmark, cancellation preserves the exact configuration version, and a later save edits the same item/creation identity without duplicating it.");
    }
    const folderSelector = await evaluate(`(()=>{const e=[...document.querySelectorAll('[data-folder-path]')].find(e=>e.dataset.folderPath==='Bookmark folder'&&e.checkVisibility());if(!e)throw Error('Visible fixture folder not found');e.dataset.bookmarkFolderFixture='true';return'[data-bookmark-folder-fixture="true"]'})()`);
    await context(folderSelector); detail.observations.folderMenu = await menuInventory(); assert.equal(detail.observations.folderMenu.disabled, readonly); assert.equal(detail.observations.folderMenu.title, "Bookmark...");
    if (readonly) { await capture("bookmark-file-folder-readonly"); await press("Escape", "Escape", 27); }
    else {
      await click(row); await wait(`Boolean(document.querySelector(${q(modal)}))`, "actual selected-folder bookmark dialog");
      assert.equal(await evaluate(`document.querySelector(${q(modal + ' [data-bookmark-field="target"]')}).value`), "Bookmark folder");
      assert.equal(await evaluate(`document.querySelector(${q(modal + ' [data-bookmark-field="type"]')}).value`), "folder");
      await capture("bookmark-file-folder-dialog"); await save(); assert.equal(await evaluate("__bookmarkFileCase.book.entries().some(e=>e.item.type==='folder'&&e.item.path==='Bookmark folder')"), true);
    }
    pass("The real Files folder context routes Bookmark to the selected non-root folder with its own type/path; the read-only counterpart remains disabled.");
    await evaluate("__bookmarkFileCase.appearance.mode='moonstone';__bookmarkFileCase.appearance.applyMode()"); await context(tab); await capture("bookmark-file-menu-light"); await press("Escape", "Escape", 27);
    await evaluate("(async()=>{const p=__bookmarkFileCase;await p.w.closeLeaf(p.peer);for(const dock of [p.w.leftSplit,p.w.rightSplit])dock.collapse();p.w.setActiveLeaf(p.source,{focus:false})})()");
    await command("Emulation.setDeviceMetricsOverride", { width: 420, height: 900, deviceScaleFactor: 1, mobile: false }); await context(tab);
    if (!readonly) { await click(row); await wait(`Boolean(document.querySelector(${q(modal)}))`, "narrow Edit bookmark dialog"); }
    await capture("bookmark-file-narrow");
    const bounds = await evaluate(`(()=>{const e=document.querySelector(${q(readonly ? ".menu" : modal)}),r=e.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight}})()`);
    assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.right <= bounds.width && bounds.bottom <= bounds.height); detail.observations.narrow = bounds; await press("Escape", "Escape", 27);
    pass("Light and 420px states keep the actual contextual menu or edit dialog within the viewport, with no full mobile or OS foreground claim.");
    if (!readonly) {
      await command("Emulation.setDeviceMetricsOverride", { ...initial.viewport, deviceScaleFactor: 1, mobile: false });
      const bookLeaf = await evaluate("(async()=>{const p=__bookmarkFileCase,leaf=p.w.getLeaf('tab');p.owned.push(leaf);await leaf.setViewState({type:'bookmarks',state:{},active:true});return leaf.id})()");
      for (const [type, path] of [["file", initial.target], ["folder", "Bookmark folder"]]) {
        const address = await evaluate(`__bookmarkFileCase.book.entries().find(e=>e.item.type===${q(type)}&&e.item.path===${q(path)}&&!e.item.subpath).address.join('.')`);
        const selector = `[data-leaf-id=${q(bookLeaf)}] [data-bookmark-address=${q(address)}]`;
        await evaluate(`document.querySelector(${q(selector)}).focus()`); await press("Delete", "Delete", 46); await wait(`Boolean(document.querySelector(${q(modal + ' [data-bookmark-action="confirm-remove"]')}))`, "reviewed fixture bookmark removal");
        await click(modal + ' [data-bookmark-action="confirm-remove"]'); await wait(`!document.querySelector(${q(modal)})&&!__bookmarkFileCase.book.busy`, "acknowledged fixture bookmark removal");
      }
      assert.equal(await evaluate("JSON.stringify(__bookmarkFileCase.book.document.data)===__bookmarkFileCase.originalData"), true);
      latestBytes = await files.readFile(configPath); detail.fixtureConfiguration = { before: sha(originalBytes), afterReviewedRemovals: sha(latestBytes), logicalDataExact: true, physicalRestoreNeeded: !Buffer.from(originalBytes).equals(Buffer.from(latestBytes)) };
      assert.deepEqual(await files.readFile(configPath), latestBytes, "Only restore the exact acknowledged synthetic fixture file");
      if (!Buffer.from(originalBytes).equals(Buffer.from(latestBytes))) await files.writeFile(configPath, originalBytes);
      await evaluate("__bookmarkFileCase.book.reload()"); assert.deepEqual(await files.readFile(configPath), originalBytes); detail.fixtureConfiguration.physicalBytesRestored = true;
      pass("Actual reviewed bookmark removals restore all original logical items/unknown fields; only acknowledged synthetic configuration bytes are restored before the real provider reloads.");
    }
    detail.status = "passed";
  } catch (error) { failure = error; detail.status = "failed"; detail.error = error.stack ?? String(error); try { await capture("bookmark-file-failure"); } catch (captureError) { detail.captureError = String(captureError); } }
  finally {
    try { await press("Escape", "Escape", 27); if (initial) await command("Emulation.setDeviceMetricsOverride", { ...initial.viewport, deviceScaleFactor: 1, mobile: false }); detail.cleanup = await evaluate(invoke(finishBookmarkFiles)); for (const [key, value] of Object.entries(detail.cleanup)) assert.equal(value, true, "Bookmark cleanup " + key); }
    catch (error) { detail.status = "failed"; detail.cleanupError = error.stack ?? String(error); failure ??= error; }
  }
  if (failure) throw failure;
  return detail;
}
