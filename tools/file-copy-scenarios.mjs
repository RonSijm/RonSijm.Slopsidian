import assert from "node:assert/strict";
import * as nodeFs from "node:fs/promises";
import { join } from "node:path";
import { captureFixtureRecents } from "./fixture-recents.mjs";
import { captureFixturePreferences } from "./fixture-preferences.mjs";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;

function beginFileCopy(paths, captureRecents, capturePreferences, declarations) {
  if (globalThis.__fileCopy) throw Error("A file-copy fixture already owns this renderer");
  const workspace = app.workspace, commands = app.plugins.modules["@codemirror/commands"], clipboard = navigator.clipboard;
  if (!clipboard || typeof clipboard.writeText !== "function" || app.changingVault || workspace.isChangingFiles || workspace.isChangingLayout || document.querySelector("dialog[open],.menu")) throw Error("Copy requires an idle owner, closed original overlays and a real renderer clipboard capability to intercept");
  const descriptor = Object.getOwnPropertyDescriptor(clipboard, "writeText"), originalWrite = clipboard.writeText;
  if (descriptor && !descriptor.configurable || !descriptor && !Object.isExtensible(clipboard)) throw Error("The renderer clipboard cannot be intercepted and restored safely");
  const p = globalThis.__fileCopy = { app, workspace, vault: app.vault, root: app.vault.rootPath, vaultRoot: app.vault.getRoot(), adapter: app.vault.adapter, paths,
    beforeFixtureLayout: JSON.stringify(workspace.getLayout()), restoreTree: workspace.snapshotTree(), recent: workspace.recentFiles.serialize(), recentOwner: workspace.recentFiles,
    recentStateOwner: workspace.recentFilesState, recentState: structuredClone(workspace.recentFilesState), recentRoot: workspace.recentFilesRoot, lastFile: workspace.lastFile,
    original: workspace.leaves().map(leaf => { const view = leaf.view, editor = view.editor; return { leaf, view, parent: leaf.parent, root: leaf.getRoot(), document: view.containerEl.ownerDocument,
      state: structuredClone(view.getState()), file: view.file, editor, session: view.session, saved: view.session?.document, text: editor?.getValue(), cm: editor?.cm, doc: editor?.cm.state.doc,
      selection: editor?.cm.state.selection, undo: editor ? commands.undoDepth(editor.cm.state) : null, redo: editor ? commands.redoDepth(editor.cm.state) : null,
      history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex, pinned: leaf.pinned, group: workspace.getGroup(leaf) }; }),
    originalSessions: new Map(workspace.sessions), clipboard, descriptor, originalWrite, owned: [], writes: [], events: [], pointers: [], abort: new AbortController(), commands,
    fixturePreferences: capturePreferences(app, { scope: "file-copy", createdFolders: declarations.folders }),
    fixtureRecents: captureRecents(app, { scope: "file-copy", createdPaths: declarations.files }) };
  p.current = () => globalThis.__fileCopy === p && app === p.app && app.workspace === p.workspace && app.vault === p.vault && app.vault.rootPath === p.root
    && app.vault.getRoot() === p.vaultRoot && app.vault.adapter === p.adapter && !app.changingVault;
  p.assertCurrent = () => { if (!p.current()) throw Error("File-copy fixture lost its original owner"); };
  p.boundary = function(text) {
    p.assertCurrent(); if (this !== clipboard || navigator.clipboard !== clipboard || clipboard.writeText !== p.boundary || typeof text !== "string") throw Error("Unexpected clipboard boundary owner");
    const receipt = { text, document: "main", acknowledged: false, activeLeaf: workspace.activeLeaf?.id, eventCount: p.events.length }; p.writes.push(receipt);
    return Promise.resolve().then(() => { receipt.acknowledged = true; });
  };
  try { Object.defineProperty(clipboard, "writeText", { configurable: true, writable: true, value: p.boundary }); }
  catch (error) { p.fixtureRecents.dispose(); p.fixturePreferences.dispose(); delete globalThis.__fileCopy; throw error; }
  for (const type of ["mousedown", "mouseup", "click", "contextmenu", "keydown"]) document.addEventListener(type, event => {
    const target = event.target, leaf = target.closest?.("[data-leaf-id],[data-tab-id]"), inMenu = target.closest?.(".menu");
    if (!inMenu && !p.owned.some(value => value.id === (leaf?.dataset.leafId ?? leaf?.dataset.tabId))) return;
    const receipt = { type, trusted: event.isTrusted, key: event.key ?? null, button: event.button ?? null, target: target.closest?.("[data-menu-title]")?.dataset.menuTitle ?? target.tagName };
    p.events.push(receipt); if (p.pointer && ["mousedown", "mouseup", "click", "contextmenu"].includes(type)) p.pointer.events.push({ ...receipt, owned: event.composedPath().includes(p.pointer.control) });
  }, { capture: true, signal: p.abort.signal });
  let native = false; try { native = typeof require === "function" && Boolean(require("electron").ipcRenderer?.invoke); } catch {}
  return { root: p.root, readOnly: app.vault.readOnly, name: app.vault.getName(), nativeSystemPath: native && !app.vault.readOnly && typeof app.vault.adapter.getBasePath === "function",
    beforeFixtureLayout: p.beforeFixtureLayout, originalOwners: p.original.length };
}

function fileCopyOwnerProof(includeSource = true) {
  const p = __fileCopy; p.assertCurrent(); const m = p.commands;
  const owners = p.original.map(old => { const view = old.leaf.view, editor = view.editor; return { id: old.leaf.id,
    leaf: p.workspace.getLeafById(old.leaf.id) === old.leaf, view: view === old.view, parent: old.leaf.parent === old.parent, root: old.leaf.getRoot() === old.root,
    document: view.containerEl.ownerDocument === old.document, loaded: view.isLoaded, editor: editor === old.editor, session: view.session === old.session,
    saved: view.session?.document === old.saved, text: editor?.getValue() === old.text, doc: !editor || editor.cm === old.cm && editor.cm.state.doc === old.doc,
    selection: !editor || editor.cm.state.selection.eq(old.selection), undo: !editor || m.undoDepth(editor.cm.state) === old.undo, redo: !editor || m.redoDepth(editor.cm.state) === old.redo,
    history: JSON.stringify(old.leaf.history) === old.history && old.leaf.historyIndex === old.historyIndex, pinned: old.leaf.pinned === old.pinned, group: p.workspace.getGroup(old.leaf) === old.group }; });
  const view = p.source?.view, editor = view?.editor, checkpoint = p.checkpoint;
  return { current: true, owners, source: !includeSource || !checkpoint || view === checkpoint.view && editor === checkpoint.editor && view.file === checkpoint.file && view.session === checkpoint.session
    && view.session.document === checkpoint.saved && editor.cm === checkpoint.cm && editor.cm.state.doc === checkpoint.doc && editor.cm.state.selection.eq(checkpoint.selection)
    && editor.getValue() === checkpoint.text && m.undoDepth(editor.cm.state) === checkpoint.undo && m.redoDepth(editor.cm.state) === checkpoint.redo,
    clipboardOwned: navigator.clipboard === p.clipboard && p.clipboard.writeText === p.boundary, writes: p.writes, events: p.events };
}

async function fileCopyPoint(selector) {
  const p = __fileCopy; p.assertCurrent(); let prior = null, stable = 0; const samples = [];
  for (let frame = 0; frame < 180; frame++) {
    const control = document.querySelector(selector); if (!control?.isConnected) throw Error("Missing copy-menu pointer target: " + selector);
    if (!frame) control.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
    await new Promise(requestAnimationFrame); const r = control.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
    const shape = JSON.stringify([r.left, r.top, r.width, r.height]), reachable = control.checkVisibility() && !control.disabled && r.width > 0 && r.height > 0
      && x >= 0 && y >= 0 && x < innerWidth && y < innerHeight && (hit === control || control.contains(hit));
    stable = reachable && shape === prior ? stable + 1 : reachable ? 1 : 0; prior = shape;
    samples.push({ frame, stable, reachable, rect: r.toJSON(), hit: hit?.tagName }); if (samples.length > 8) samples.shift();
    if (stable >= 3) { p.pointer = { control, selector, samples, events: [] }; return { x, y }; }
  }
  throw Error("Copy-menu pointer did not reach stable unobscured geometry: " + JSON.stringify(samples));
}

function copyMenuReceipt() {
  return [...document.querySelectorAll(".menu")].map(menu => [...menu.querySelectorAll(":scope>.menu-item")].map(row => ({ title: row.dataset.menuTitle, disabled: row.disabled,
    icons: [...row.querySelectorAll(":scope>.menu-item-icon svg")].map(svg => ({ classes: svg.getAttribute("class"), use: svg.querySelector("use")?.getAttribute("href"), children: svg.childElementCount })) })));
}

/** Actual shared file menus with an explicit renderer writeText boundary; never OS clipboard access. */
export async function checkFileCopyActions(tools) {
  const { evaluate, command, press, report, directory } = tools, wait = tools.wait ?? tools.waitFor, capture = tools.capture ?? tools.screenshot;
  const { mkdir, readFile, writeFile, unlink, rmdir } = tools.files ?? nodeFs;
  const folder = "Copy paths λ &", child = folder + "/Folder.MD", note = child + "/Mixed.MD", asset = folder + "/Other.txt";
  const contents = new Map([[note, "\ufeff---\r\ncopy_fixture: exact\r\n---\r\n# Copy λ &\r\n\r\nUnchanged 😀 source.\r\n"], [asset, "Exact non-Markdown λ & bytes.\r\n"]]);
  const checks = [], observations = { menus: [], expectedWrites: [], pointers: [] }, created = [], directories = []; let begun = false, initial, paths, failure, stage = "begin";
  const pass = text => { checks.push(text); report.checks.push(text); console.log("PASS " + text); };
  const idle = () => wait('!app.core.busy&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading)', "copy queues idle");
  const menuRow = title => `.menu .menu-item[data-menu-title=${q(title)}]`;
  const pointer = async (selector, button = "left") => {
    const point = await evaluate(invoke(fileCopyPoint, selector)); await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    await evaluate(invoke((selector, point) => { const c = __fileCopy.pointer.control, r = c.getBoundingClientRect(), hit = document.elementFromPoint(point.x, point.y);
      if (c !== document.querySelector(selector) || !c.isConnected || !(hit === c || c.contains(hit)) || Math.abs(r.left + r.width / 2 - point.x) > .25 || Math.abs(r.top + r.height / 2 - point.y) > .25) throw Error("Copy target changed before its one press"); }, selector, point));
    await command("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button, buttons: button === "right" ? 2 : 1, clickCount: 1 });
    await command("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button, buttons: 0, clickCount: 1 });
    const receipt = await evaluate('(()=>{const p=__fileCopy,r={selector:p.pointer.selector,samples:p.pointer.samples,events:p.pointer.events};p.pointers.push(r);p.pointer=null;return r})()');
    assert.ok(receipt.events.some(e => e.type === "mousedown" && e.trusted && e.owned), "actual trusted owned press");
    assert.ok(receipt.events.some(e => e.type === "mouseup" && e.trusted && e.owned), "actual trusted owned release"); observations.pointers.push(receipt);
  };
  const proof = async () => { await idle(); const value = await evaluate(invoke(fileCopyOwnerProof)); assert.equal(value.source, true); assert.equal(value.clipboardOwned, true);
    for (const old of value.owners) for (const [key, item] of Object.entries(old)) if (key !== "id") assert.equal(item, true, "original copy owner " + old.id + " " + key);
    assert.ok(value.events.every(e => e.trusted), "all actual copy-menu input events are trusted");
    if (!initial.readOnly) for (const path of created) assert.equal(await readFile(join(directory, path), "utf8"), contents.get(path), "physical copy bytes " + path);
    return value; };
  const copied = async (title, expected) => {
    const count = observations.expectedWrites.length; await pointer(menuRow(title));
    await wait(`__fileCopy.writes.length===${count + 1}&&__fileCopy.writes[${count}].acknowledged`, "exact renderer clipboard acknowledgement");
    observations.expectedWrites.push(expected); const value = await proof(); assert.deepEqual(value.writes.map(w => w.text), observations.expectedWrites);
    // Let the real known Copy notice expire normally, so it cannot obstruct later real controls.
    await wait('![...document.querySelectorAll(".notice")].some(n=>n.textContent==="Copied to your clipboard"||n.textContent==="URL copied to your clipboard")', "known copy notice expires naturally");
  };
  const openCopy = async open => {
    await open(); await wait(invoke(selector => Boolean(document.querySelector(selector)), menuRow("Copy path")), "real Copy path submenu row");
    await pointer(menuRow("Copy path")); await wait('document.querySelectorAll(".menu").length===2', "real Copy path child menu");
    const receipt = await evaluate(invoke(copyMenuReceipt)); observations.menus.push(receipt); return receipt.at(-1);
  };
  report.fileCopyActions = { status: "running", scope: "common file Copy path/URI menus", checks, observations, clipboardBoundaryFixture: true, realOsClipboard: false, physicalPointer: false, trustedCdpPointer: true, originalRuntime: false };
  try {
    await idle(); const readOnly = await evaluate("app.vault.readOnly");
    paths = readOnly ? await evaluate('(()=>{const files=app.vault.getFiles(),note=files.find(f=>f.extension.toLowerCase()==="md"),asset=files.find(f=>f.extension.toLowerCase()!=="md"),folder=app.vault.getAllLoadedFiles().find(f=>Array.isArray(f.children)&&!f.isRoot());if(!note||!asset||!folder)throw Error("Readonly copy collection needs existing Markdown, non-Markdown and nonroot folder targets");return{note:note.path,asset:asset.path,folder:folder.path}})()') : { note, asset, folder: child };
    initial = await evaluate(`(${beginFileCopy.toString()})(${q([paths.note, paths.asset])},(${captureFixtureRecents.toString()}),(${captureFixturePreferences.toString()}),${q({ folders: readOnly ? [] : [folder, child], files: readOnly ? [] : [note, asset] })})`); begun = true; observations.initial = initial;
    if (!readOnly) {
      for (const path of [folder, child]) { await mkdir(join(directory, path)); directories.push(path); await evaluate(`__fileCopy.fixturePreferences.created(${q([path])})`); }
      for (const [path, text] of contents) { await writeFile(join(directory, path), text, { flag: "wx" }); created.push(path); await evaluate(`__fileCopy.fixtureRecents.created(${q([path])})`); }
      await evaluate('(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()');
      for (const path of created) { assert.equal(await readFile(join(directory, path), "utf8"), contents.get(path)); await evaluate(`__fileCopy.fixtureRecents.confirmCreated(${q(path)},app.vault.getFileByPath(${q(path)}))`); }
    }
    assert.equal(await evaluate('app.core.isEnabled("file-explorer")'), true, "Actual Files view must be enabled");
    const ids = await evaluate(invoke(async paths => {
      const p = __fileCopy, w = app.workspace; p.assertCurrent(); let previous = "", stable = 0;
      for (let frame = 0; frame < 180; frame++) { await new Promise(requestAnimationFrame); const current = JSON.stringify(w.getLayout()); stable = current === previous ? stable + 1 : 1; previous = current; if (stable >= 3) break; if (frame === 179) throw Error("Copy fixture layout never settled"); }
      p.actionLayout = JSON.stringify(w.getLayout()); p.source = w.getLeaf("tab"); p.owned.push(p.source);
      await p.source.setViewState({ type: "markdown", state: { file: paths.note, mode: "source", source: true }, active: false });
      const view = p.source.view, editor = view.editor, m = p.commands; p.checkpoint = { view, editor, file: view.file, session: view.session, saved: view.session.document,
        cm: editor.cm, doc: editor.cm.state.doc, selection: editor.cm.state.selection, text: editor.getValue(), undo: m.undoDepth(editor.cm.state), redo: m.redoDepth(editor.cm.state) };
      p.explorer = w.getLeaf("tab"); p.owned.push(p.explorer); await p.explorer.setViewState({ type: "file-explorer", state: {}, active: false });
      p.fixtureRecents.departTo(p.source, view.file); w.setActiveLeaf(p.source, { focus: false }); p.fixtureRecents.endDeparture(); return { source: p.source.id, explorer: p.explorer.id };
    }, paths));
    const nativeTitles = initial.nativeSystemPath ? ["as Obsidian URL", "from vault folder", "from system root"] : ["as Obsidian URL", "from vault folder"];
    const vaultPath = path => { const basename = path.split("/").at(-1); return basename.length > 3 && /\.md$/i.test(basename) ? path.slice(0, -3) : path; };
    const uri = path => "obsidian://open?vault=" + encodeURIComponent(initial.name) + "&file=" + encodeURIComponent(vaultPath(path));
    const pane = () => pointer(`[data-leaf-id=${q(ids.source)}] [data-workspace-action="pane-options"]`);
    stage = "document Copy path";
    for (const title of nativeTitles) {
      const rows = await openCopy(pane); assert.deepEqual(rows.map(r => r.title), nativeTitles); assert.ok(rows.every(r => !r.disabled && r.icons.length === 1 && r.icons[0].children > 0));
      if (!observations.menuScreenshot) { await capture?.("copy-path-menu"); observations.menuScreenshot = true; }
      await copied(title, title === "as Obsidian URL" ? uri(paths.note) : title === "from vault folder" ? vaultPath(paths.note) : join(initial.root, paths.note));
    }
    assert.equal(await evaluate(invoke(path => app.getObsidianUrl(app.vault.getFileByPath(path)), paths.note)), uri(paths.note), "Actual App URI producer agrees with the native menu payload");
    pass("Actual document Copy path has the native labels/order/icons and exact URI/vault/system payloads; renderer clipboard receipts preserve note bytes, caret and history.");
    stage = "inactive tab Copy";
    await evaluate('app.workspace.setActiveLeaf(__fileCopy.explorer,{focus:false})');
    await openCopy(() => pointer(`[data-tab-id=${q(ids.source)}]`, "right")); await copied("from vault folder", vaultPath(paths.note));
    assert.equal(await evaluate("app.workspace.activeLeaf===__fileCopy.explorer"), true, "Copy from an inactive tab preserves its active peer");
    pass("Actual inactive-tab Copy keeps the active Files peer and uses the captured note rather than activating or editing its source.");
    const explorer = path => `[data-leaf-id=${q(ids.explorer)}] [data-explorer-path=${q(path)}]`;
    const revealExplorerPath = async path => {
      const parts = path.split("/");
      for (let length = 1; length < parts.length; length++) {
        const selector = explorer(parts.slice(0, length).join("/"));
        await wait(invoke(selector => Boolean(document.querySelector(selector)), selector), "real Files ancestor exists");
        if (await evaluate(invoke(selector => document.querySelector(selector).getAttribute("aria-expanded") === "false", selector))) await pointer(selector);
      }
    };
    stage = "Explorer folder Copy";
    await revealExplorerPath(paths.folder);
    const folderRows = await openCopy(() => pointer(explorer(paths.folder), "right"));
    assert.deepEqual(folderRows.map(r => r.title), initial.nativeSystemPath ? ["from vault folder", "from system root"] : ["from vault folder"]);
    await copied("from vault folder", vaultPath(paths.folder));
    pass("Actual Explorer nonroot folder Copy offers no Obsidian URL and copies the native extension-stripped vault spelling without filesystem mutation.");
    stage = "Explorer non-Markdown Copy";
    await revealExplorerPath(paths.asset);
    const assetRows = await openCopy(() => pointer(explorer(paths.asset), "right")); assert.deepEqual(assetRows.map(r => r.title), nativeTitles);
    await copied("as Obsidian URL", uri(paths.asset));
    pass("Actual Explorer non-Markdown file Copy retains its extension in the encoded Obsidian URL; browser and readonly adapters offer no invented system path.");
    observations.final = await proof(); observations.realReadOnly = initial.readOnly; observations.nativeSystemPath = initial.nativeSystemPath;
    report.fileCopyActions.status = "passed";
  } catch (error) {
    failure = error; report.fileCopyActions.status = "failed"; report.fileCopyActions.failure = { stage, message: String(error), snapshot: await evaluate('(()=>{const p=globalThis.__fileCopy;return p?{writes:p.writes,events:p.events,pointers:p.pointers,active:app.workspace.activeLeaf?.id,menus:[...document.querySelectorAll(".menu")].map(m=>m.textContent),error:document.querySelector("#client-errors")?.textContent}:null})()').catch(error => ({ unavailable: String(error) })) };
    try { await capture?.("file-copy-precleanup-failure"); } catch (error) { report.fileCopyActions.failure.captureError = String(error); }
  } finally {
    const cleanupErrors = [];
    if (begun) {
      try { await press("Escape", "Escape", 27); await evaluate('(()=>{__fileCopy.assertCurrent();__fileCopy.abort.abort()})()'); } catch (error) { cleanupErrors.push(error); }
      if (!cleanupErrors.length) try {
        await evaluate('(async()=>{const p=__fileCopy,w=app.workspace;p.assertCurrent();for(const leaf of [...p.owned].reverse()){if(w.getLeafById(leaf.id)!==leaf)continue;if(leaf.view.file&&!p.paths.includes(leaf.view.file.path))throw Error("Unexpected note in owned copy tab");await w.closeLeaf(leaf);p.assertCurrent()}for(const old of p.original){if(w.getLeafById(old.leaf.id)!==old.leaf||old.leaf.view!==old.view||old.view.containerEl.ownerDocument!==old.document)throw Error("Original copy owner changed");const current=old.view.getState();if(JSON.stringify(current)!==JSON.stringify(old.state)){const strip=value=>{const copy=structuredClone(value);delete copy.file;return JSON.stringify(copy)};if(old.editor||!p.paths.includes(current.file)||strip(current)!==strip(old.state))throw Error("Unexpected original copy view state change");await old.view.setState(structuredClone(old.state),{})}}p.restoreTree();w.lastFile=p.lastFile})()');
      } catch (error) { cleanupErrors.push(error); }
      const sameOwner = await evaluate('Boolean(globalThis.__fileCopy?.current())').catch(() => false);
      if (!sameOwner) cleanupErrors.push(Error("Refuse file cleanup after copy fixture ownership changed"));
      if (sameOwner && !cleanupErrors.length) try {
        await idle(); await evaluate('(()=>{const p=__fileCopy,w=app.workspace,projected=p.fixturePreferences.project(w.getLayout());if(JSON.stringify(projected.layout)!==p.beforeFixtureLayout)throw Error("Full original copy layout changed before file cleanup");p.recentCleanup=p.fixtureRecents.restore()})()');
        for (const path of created) { assert.equal(await readFile(join(directory, path), "utf8"), contents.get(path)); await unlink(join(directory, path)); }
        for (const path of [...directories].reverse()) await rmdir(join(directory, path));
        if (created.length) await evaluate('(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()');
      } catch (error) { cleanupErrors.push(error); }
      if (sameOwner && !cleanupErrors.length) try {
        await idle(); const originalProof = await evaluate(invoke(fileCopyOwnerProof, false));
        for (const old of originalProof.owners) for (const [key, item] of Object.entries(old)) if (key !== "id") assert.equal(item, true, "final original copy owner " + old.id + " " + key);
        report.fileCopyActions.restoredOriginalOwners = originalProof.owners;
        await evaluate('(async()=>{const p=__fileCopy,w=app.workspace;let previous="",stable=0;for(let frame=0;frame<180;frame++){await new Promise(requestAnimationFrame);p.assertCurrent();const layout=JSON.stringify(w.getLayout());stable=layout===previous?stable+1:1;previous=layout;if(stable>=3)break;if(frame===179)throw Error("Copy cleanup layout never settled")}const projected=p.fixturePreferences.project(w.getLayout());if(JSON.stringify(projected.layout)!==p.beforeFixtureLayout)throw Error("Full original copy layout changed unexpectedly");p.preferenceCleanup=p.fixturePreferences.restore();if(JSON.stringify(w.getLayout())!==p.beforeFixtureLayout)throw Error("Full original copy layout was not restored");await w.flushLayout()})()');
      } catch (error) { cleanupErrors.push(error); }
      try {
        const cleanup = await evaluate('(()=>{const p=__fileCopy;p.abort.abort();const recentDiagnostics=p.fixtureRecents.diagnostics(),preferenceDiagnostics=p.fixturePreferences.diagnostics();p.fixtureRecents.dispose();p.fixturePreferences.dispose();if(navigator.clipboard!==p.clipboard||p.clipboard.writeText!==p.boundary)throw Error("Refuse replacing another clipboard owner");if(p.descriptor)Object.defineProperty(p.clipboard,"writeText",p.descriptor);else delete p.clipboard.writeText;const current=Object.getOwnPropertyDescriptor(p.clipboard,"writeText"),sameDescriptor=p.descriptor?Boolean(current)&&["value","get","set","writable","enumerable","configurable"].every(key=>current[key]===p.descriptor[key]):current===undefined;const result={clipboardRestored:p.clipboard.writeText===p.originalWrite&&sameDescriptor,observerAborted:p.abort.signal.aborted,closed:p.owned.every(leaf=>p.workspace.getLeafById(leaf.id)!==leaf&&!leaf.view.isLoaded),sessions:p.paths.every(path=>p.workspace.sessions.get(path)===p.originalSessions.get(path)),layout:JSON.stringify(p.workspace.getLayout())===p.beforeFixtureLayout,recents:p.workspace.recentFiles===p.recentOwner&&p.workspace.recentFilesState===p.recentStateOwner&&p.workspace.recentFilesRoot===p.recentRoot&&JSON.stringify(p.workspace.recentFilesState)===JSON.stringify(p.recentState)&&JSON.stringify(p.workspace.recentFiles.serialize())===JSON.stringify(p.recent),recentCleanup:p.recentCleanup??null,preferenceCleanup:p.preferenceCleanup??null,recentDiagnostics,preferenceDiagnostics,beforeFixtureLayout:p.beforeFixtureLayout,actionLayout:p.actionLayout??null,afterLayout:JSON.stringify(p.workspace.getLayout()),writes:p.writes};delete globalThis.__fileCopy;return result})()');
        for (const key of ["clipboardRestored", "observerAborted", "closed", "sessions", "layout", "recents"]) assert.equal(cleanup[key], true, "copy cleanup " + key);
        report.fileCopyActions.cleanup = cleanup;
      } catch (error) { cleanupErrors.push(error); }
    }
    if (cleanupErrors.length) { report.fileCopyActions.status = "failed"; report.fileCopyActions.cleanupErrors = cleanupErrors.map(String); failure = new AggregateError([...(failure ? [failure] : []), ...cleanupErrors], "File-copy validation or exact cleanup failed"); }
  }
  if (failure) throw failure;
  pass("Copy cleanup restores the exact intercepted renderer clipboard descriptor, original live views/layout/recents/source/history and only removes verified exclusively created fixture files.");
}
