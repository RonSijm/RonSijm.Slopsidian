import assert from "node:assert/strict";
import * as nativeFiles from "node:fs/promises";
import { join } from "node:path";
import { captureFixtureRecents } from "./fixture-recents.mjs";
import { captureFixturePreferences } from "./fixture-preferences.mjs";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==";

function beginFilePolicyOwner(captureRecents, capturePreferences, declarations) {
  if (globalThis.__filePolicyImages) throw Error("A file-policy fixture is already open");
  const w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  if (app.vault.readOnly || app.changingVault || w.isChangingFiles || w.isChangingLayout || app.core.busy || w.hasUnsavedChanges) throw Error("An idle writable real vault is required");
  const p = globalThis.__filePolicyImages = { root: app.vault.rootPath, vault: app.vault, workspace: w, restoreTree: w.snapshotTree(), layout: JSON.stringify(w.getLayout()),
    recent: w.recentFiles.serialize(), recentOwner: w.recentFiles, recentStateOwner: w.recentFilesState, recentState: structuredClone(w.recentFilesState), recentRoot: w.recentFilesRoot,
    lastFile: w.lastFile, sidebar: app.sidebars, sidebarPreferred: structuredClone(app.sidebars.preferred),
    preferences: ["file-explorer-sidebar", "sidebars"].map(id => ({ id, present: w.viewOptions.has(id), value: structuredClone(w.viewOptions.get(id)) })),
    docks: [w.leftSplit, w.rightSplit].map(dock => ({ dock, width: dock.width, collapsed: dock.collapsed })),
    originals: w.leaves().filter(l => l.view.file).map(leaf => { const v = leaf.view, cm = v.editor?.cm; return { leaf, view: v, file: v.file, editor: v.editor, cm, doc: cm?.state.doc,
      session: v.session, saved: v.session?.document, text: v.editor?.getValue(), selection: cm?.state.selection, undo: cm ? commands.undoDepth(cm.state) : null, redo: cm ? commands.redoDepth(cm.state) : null }; }),
    fixturePreferences: capturePreferences(app, { scope: "file-policy-images", createdFolders: declarations.folders }),
    fixtureRecents: captureRecents(app, { scope: "file-policy-images", createdPaths: declarations.files }) };
  p.leaf = w.getLeaf("tab"); p.initialLeafView = p.leaf.view; return { root: p.root, leaf: p.leaf.id, originalOwners: p.originals.length };
}
function imageCheckpoint(mode, needle) {
  const p = __filePolicyImages, v = p.leaf.view, e = v.editor, cm = e.cm, commands = app.plugins.modules["@codemirror/commands"];
  const previousMode = v.getEditingMode(), previousConfigurationVersion = e.inputConfigurationVersion;
  v.setEditingMode(mode); const at = cm.state.doc.toString().indexOf(needle);
  if (at < 0 || !v.sourceEl.checkVisibility() || v.getMode() !== "source" || v.session.dirty) throw Error("The original source checkpoint is not ready");
  e.setSelection(e.offsetToPos(at), e.offsetToPos(at + needle.length)); e.focus();
  p.checkpoint = { view: v, file: v.file, editor: e, cm, session: v.session, doc: cm.state.doc, text: e.getValue(), selection: cm.state.selection, undo: commands.undoDepth(cm.state), redo: commands.redoDepth(cm.state), saved: v.session.document,
    parent: p.leaf.parent, tree: p.leaf.getRoot(), document: v.containerEl.ownerDocument, source: v.sourceEl, container: v.containerEl, configurationVersion: e.inputConfigurationVersion, editingMode: v.getEditingMode() };
  return { text: e.getValue(), at, undo: p.checkpoint.undo, mode, previousMode, previousConfigurationVersion, inputConfigurationVersion: e.inputConfigurationVersion };
}
function imageFailureDiagnostics() {
  const p = globalThis.__filePolicyImages, v = p?.leaf?.view, e = v?.editor, cm = e?.cm, c = p?.checkpoint;
  const w = app.workspace, vault = app.vault, last = app.attachments?.last, EditorView = app.plugins.modules["@codemirror/view"]?.EditorView;
  return { stage: "failure-before-cleanup", mode: v?.getMode?.(), editingMode: v?.getEditingMode?.(),
    operation: { attachmentsBusy: app.attachments?.busy, coreBusy: app.core.busy, changingFiles: w.isChangingFiles, changingLayout: w.isChangingLayout, changingVault: app.changingVault, vaultReadOnly: vault.readOnly },
    last: last ? { root: last.root, note: last.note, requested: last.requested, confirmed: last.confirmed.map(row => ({ path: row.path, markdown: row.markdown })), uncertain: last.uncertain, inserted: last.inserted, error: last.error } : null,
    configuration: { checkpoint: c?.configurationVersion, current: e?.inputConfigurationVersion, mutationLocked: e?.isMutationLocked, readOnly: cm?.state.readOnly, editable: cm && EditorView ? cm.state.facet(EditorView.editable) : null,
      composing: cm?.composing, compositionStarted: cm?.compositionStarted, inertAncestor: cm?.dom.closest("[inert]")?.className ?? null },
    source: cm ? { text: e.getValue(), sessionText: v.session?.text, selection: cm.state.selection.toJSON(), dirty: v.session?.dirty, saving: v.session?.isSaving, reloading: v.session?.isReloading, connected: cm.dom.isConnected, visible: v.sourceEl.checkVisibility(), hasFocus: cm.hasFocus } : null,
    checkpoint: c ? { mode: c.editingMode, sameView: v === c.view, sameFile: v?.file === c.file, path: v?.file?.path, sameSession: v?.session === c.session, sameSavedDocument: v?.session?.document === c.saved,
      sameEditor: e === c.editor, sameCM: cm === c.cm, sameDoc: cm?.state.doc === c.doc, sameText: e?.getValue() === c.text, sameSelection: cm?.state.selection.eq(c.selection),
      sameParent: p.leaf.parent === c.parent, sameTree: p.leaf.getRoot() === c.tree, sameDocument: v?.containerEl.ownerDocument === c.document && cm?.dom.ownerDocument === c.document,
      sameSource: v?.sourceEl === c.source, sameContainer: v?.containerEl === c.container } : null,
    owners: { workspace: p?.workspace === w, vault: p?.vault === vault, root: p?.root === vault.rootPath, registeredLeaf: w.getLeafById(p?.leaf?.id) === p?.leaf, activeLeaf: w.activeLeaf === p?.leaf,
      registeredFile: v?.file ? vault.getFileByPath(v.file.path) === v.file : false, registeredSession: v?.file ? w.sessions.get(v.file.path) === v.session : false },
    focus: { tag: document.activeElement?.tagName, classes: document.activeElement?.className, inSource: Boolean(v?.sourceEl.contains(document.activeElement)) },
    review: document.querySelector("[data-attachment-review]")?.textContent ?? null,
    notices: Array.from(document.querySelectorAll(".notice"), node => node.textContent).slice(-20) };
}
function rendererImagePaste(html, paths, base64) {
  const p = __filePolicyImages, v = p.leaf.view, cm = v.editor.cm, transfer = new DataTransfer(); transfer.setData("text/html", html); transfer.setData("text/plain", "clipboard fallback");
  if (v !== p.checkpoint.view || cm !== p.checkpoint.cm || cm.state.doc !== p.checkpoint.doc || !cm.state.selection.eq(p.checkpoint.selection) || !cm.hasFocus) throw Error("The original paste owner changed");
  const file = v.file, session = v.session, editor = v.editor, ownerDocument = v.containerEl.ownerDocument;
  const current = () => globalThis.__filePolicyImages === p && app.workspace === p.workspace && app.vault === p.vault && app.vault.rootPath === p.root && !app.changingVault && !app.vault.readOnly
    && p.workspace.getLeafById(p.leaf.id) === p.leaf && p.leaf.view === v && v.file === file && app.vault.getFileByPath(file.path) === file && v.session === session && v.editor === editor && editor.cm === cm
    && cm.dom.ownerDocument === ownerDocument && v.containerEl.ownerDocument === ownerDocument && v.containerEl.isConnected;
  for (const path of paths) p.fixtureRecents.provisionImport(path, v, base64, current);
  const event = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer }); cm.contentDOM.dispatchEvent(event);
  return { trusted: event.isTrusted, prevented: event.defaultPrevented, osClipboard: false, boundary: "renderer ClipboardEvent/DataTransfer" };
}
function filePolicyOwnerProof() {
  const p = __filePolicyImages, w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  return { root: p.root === app.vault.rootPath && p.vault === app.vault && p.workspace === w,
    originals: p.originals.every(o => w.getLeafById(o.leaf.id) === o.leaf && o.leaf.view === o.view && o.view.file === o.file && o.view.editor === o.editor
      && o.view.session === o.session && o.session?.document === o.saved && o.editor?.getValue() === o.text && (!o.cm || o.cm.state.doc === o.doc && o.cm.state.selection.eq(o.selection)
        && commands.undoDepth(o.cm.state) === o.undo && commands.redoDepth(o.cm.state) === o.redo)) };
}
function paletteProof() {
  const root = document.documentElement, body = document.body, original = [root.className, body.className], result = {};
  const box = document.createElement("span"), field = document.createElement("input"), button = document.createElement("button");
  box.style.cssText = "position:fixed;left:-10000px;color:var(--text-normal);background:var(--background-primary);border:1px solid var(--background-modifier-border)";
  field.style.cssText = "background:var(--background-modifier-form-field)"; button.style.cssText = "background:var(--interactive-normal)";
  box.append(field, button); body.append(box);
  try {
    for (const mode of ["dark", "light"]) {
      for (const el of [root, body]) { el.classList.toggle("theme-dark", mode === "dark"); el.classList.toggle("theme-light", mode === "light"); }
      const style = getComputedStyle(box);
      result[mode] = { background: style.backgroundColor, text: style.color, border: style.borderTopColor, field: getComputedStyle(field).backgroundColor, button: getComputedStyle(button).backgroundColor };
    }
    const override = document.createElement("style"); override.textContent = "body {--background-modifier-border:#123456;--background-modifier-form-field:#182a3b}"; document.head.append(override);
    try { result.themeOverride = { border: getComputedStyle(box).borderTopColor, field: getComputedStyle(field).backgroundColor }; } finally { override.remove(); }
  } finally { box.remove(); root.className = original[0]; body.className = original[1]; }
  result.classesRestored = root.className === original[0] && body.className === original[1]; return result;
}

/** Actual native/OPFS FileManager and Attachments; only clipboard data is a renderer boundary. */
export async function checkFilePolicyImages(tools) {
  const { directory, evaluate, command, click, press, wait, capture, report } = tools;
  const { readFile, writeFile, mkdir, unlink, rmdir } = tools.files ?? nativeFiles;
  const folder = "UI file policy", source = folder + "/Source.md", target = folder + "/Target.md", reader = folder + "/Reader.md";
  const sourceBytes = "\ufeff---\r\nopaque: 9007199254740993 # keep exact\r\n---\r\n# Source λ\r\n\r\nPaste here and retain 😀.\r\n";
  const readerBytesFor = name => "\ufeff# Reader\r\n\r\n[[" + folder + "/" + name + "]]\r\n";
  const targetBytes = "\ufeff# Target\r\n\r\nDestination bytes λ.\r\n", readerBytes = readerBytesFor("Target");
  const originalFiles = [[source, sourceBytes], [target, targetBytes], [reader, readerBytes]], images = [], checks = [], observations = { decisions: [], images: [], imageAttempts: [], boundaries: { clipboard: "renderer ClipboardEvent/DataTransfer", osClipboard: false, osPicker: false } };
  const plannedImages = Array.from({ length: 13 }, (_, index) => folder + "/Pasted image" + (index ? " " + index : "") + ".png");
  const optional = path => readFile(path).catch(error => { if (error.code !== "ENOENT") throw error; return null; });
  const appPath = join(directory, ".obsidian", "app.json"), initialApp = await optional(appPath);
  let acceptedApp = initialApp, begun = false, created = false, failure;
  const pass = message => { checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  const idle = () => wait('!app.core.busy&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&!app.attachments.busy&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading)', "the real file/paste queue is idle");
  const rename = async (from, to, choice) => {
    await idle(); await evaluate(`(()=>{const file=app.vault.getFileByPath(${q(from)});__filePolicyImages.fixtureRecents.expectRename(file,${q(from)},${q(to)});app.fileManager.editDialog('rename',file)})()`);
    await click('[data-file-dialog="rename"] [data-file-field="path"]'); await press("a", "KeyA", 65, 2); await command("Input.insertText", { text: to });
    await click('[data-file-dialog="rename"] [data-file-action="rename"]');
    if (choice) {
      await wait('Boolean(document.querySelector("[data-file-link-update]"))', "the native three-choice link prompt is open");
      const labels = await evaluate('Array.from(document.querySelectorAll("[data-file-link-choice]"),e=>e.textContent)');
      assert.deepEqual(labels, ["Always update", "Just once", "Do not update"]);
      assert.equal(await readFile(join(directory, from), "utf8"), targetBytes, "No file moves before the link decision");
      await capture?.("internal-link-update-prompt"); await click('[data-file-link-choice="' + choice + '"]');
    }
    await idle(); await wait(`Boolean(app.vault.getFileByPath(${q(to)}))&&!document.querySelector('[data-file-dialog="rename"]')`, "the reviewed rename completed");
    await evaluate('__filePolicyImages.fixtureRecents.endRename()');
    assert.equal(await readFile(join(directory, to), "utf8"), targetBytes);
    const actualReader = await readFile(join(directory, reader), "utf8"), expectedReader = readerBytesFor(choice === "never" ? "Target" : to.slice(folder.length + 1, -3));
    assert.equal(actualReader, expectedReader, "The reviewed rename preserves the complete canonical incoming-reference bytes");
    observations.decisions.push({ choice: choice ?? "automatic", path: to, reader: actualReader, preference: await evaluate('app.vault.getConfig("alwaysUpdateLinks")') });
  };
  const renameApi = async (from, to, updateLinks = true) => {
    await evaluate(`(async()=>{const p=__filePolicyImages,file=app.vault.getFileByPath(${q(from)});p.fixtureRecents.expectRename(file,${q(from)},${q(to)});await app.fileManager.renameFile(file,${q(to)},${q(updateLinks)});p.fixtureRecents.endRename()})()`);
    await idle();
  };
  try {
    observations.start = await evaluate(`(${beginFilePolicyOwner.toString()}) ((${captureFixtureRecents.toString()}),(${captureFixturePreferences.toString()}),${q({ folders: [folder], files: [...originalFiles.map(([path]) => path), ...plannedImages] })})`); begun = true;
    await mkdir(join(directory, folder)); created = true;
    await evaluate(`__filePolicyImages.fixturePreferences.created(${q([folder])})`);
    for (const [path, bytes] of originalFiles) { await writeFile(join(directory, path), bytes, { flag: "wx" }); await evaluate(`__filePolicyImages.fixtureRecents.created(${q([path])})`); }
    await evaluate('(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()');
    for (const [path, bytes] of originalFiles) { assert.equal(await readFile(join(directory, path), "utf8"), bytes); await evaluate(`__filePolicyImages.fixtureRecents.confirmCreated(${q(path)},app.vault.getFileByPath(${q(path)}))`); }
    await evaluate(`(async()=>{const p=__filePolicyImages,file=app.vault.getFileByPath(${q(source)});p.fixtureRecents.departTo(p.leaf,file);await p.leaf.openFile(file);app.workspace.setActiveLeaf(p.leaf,{focus:false});p.fixtureRecents.endDeparture();await app.vault.setConfigAsync('alwaysUpdateLinks',false);await app.vault.setConfigAsync('autoConvertHtml',true);await app.vault.setConfigAsync('attachmentFolderPath',${q(folder)})})()`);
    acceptedApp = await readFile(appPath);
    await rename(target, folder + "/Once.md", "once"); assert.equal(await readFile(join(directory, reader), "utf8"), readerBytesFor("Once")); assert.equal(await evaluate('app.vault.getConfig("alwaysUpdateLinks")'), false);
    await renameApi(folder + "/Once.md", target);
    assert.equal(await readFile(join(directory, reader), "utf8"), readerBytes); pass("Just once updates real references atomically and retains the disabled global preference; the public rename API keeps its update-links default.");
    await rename(target, folder + "/Skipped.md", "never"); assert.equal(await readFile(join(directory, reader), "utf8"), readerBytes);
    await renameApi(folder + "/Skipped.md", target, false); assert.equal(await readFile(join(directory, reader), "utf8"), readerBytes); pass("Do not update moves the real file while preserving its original incoming reference bytes.");
    await rename(target, folder + "/Always.md", "always"); acceptedApp = await readFile(appPath);
    assert.equal(JSON.parse(acceptedApp.toString("utf8").replace(/^\ufeff/, "")).alwaysUpdateLinks, true);
    await rename(folder + "/Always.md", folder + "/Automatic.md"); assert.equal(await readFile(join(directory, reader), "utf8"), readerBytesFor("Automatic"));
    await renameApi(folder + "/Automatic.md", target); assert.equal(await readFile(join(directory, reader), "utf8"), readerBytes); pass("Always update persists through the real versioned app.json writer, and the next UI rename updates references without a second prompt.");
    for (const mode of ["source", "live-preview"]) {
      await idle(); const before = await evaluate(invoke(imageCheckpoint, mode, "Paste here"));
      const attempt = { mode, before }; observations.imageAttempts.push(attempt);
      const index = images.length, imagePath = folder + "/Pasted image" + (index ? " " + index : "") + ".png";
      const event = await evaluate(invoke(rendererImagePaste, '<p><strong>Before image</strong><img src="data:image/png;base64,' + png + '" alt="Sample λ"/></p><p>After image</p>', [imagePath], png));
      attempt.event = event;
      assert.equal(event.trusted, false); assert.equal(event.prevented, true);
      await idle(); await evaluate('__filePolicyImages.leaf.view.session.save()'); await idle();
      const accepted = await evaluate('(()=>{const p=__filePolicyImages,v=p.leaf.view,c=app.plugins.modules["@codemirror/commands"];return{text:v.editor.getValue(),undo:c.undoDepth(v.editor.cm.state),inserted:app.attachments.last?.inserted,error:app.attachments.last?.error,receipt:app.attachments.last?.confirmed}})()');
      attempt.accepted = accepted;
      const replacement = '**Before image**![Sample λ](./Pasted%20image' + (index ? '%20' + index : '') + '.png)\r\n\r\nAfter image';
      assert.equal(accepted.text, before.text.replace("Paste here", replacement)); assert.equal(accepted.undo, before.undo + 1); assert.equal(accepted.inserted, true); assert.equal(accepted.error, "");
      assert.deepEqual(accepted.receipt.map(item => item.path), [imagePath]); assert.deepEqual(await readFile(join(directory, imagePath)), Buffer.from(png, "base64")); images.push(imagePath);
      await evaluate(`__filePolicyImages.fixtureRecents.confirmImport(${q(imagePath)})`);
      assert.equal(await readFile(join(directory, source), "utf8"), "\ufeff" + accepted.text); await capture?.("embedded-image-" + mode);
      await press("z", "KeyZ", 90, 2); await wait(`__filePolicyImages.leaf.view.editor.getValue()===${q(before.text)}`, "one trusted Undo restores the complete original source");
      await evaluate('__filePolicyImages.leaf.view.session.save()'); await idle(); assert.equal(await readFile(join(directory, source), "utf8"), sourceBytes);
      assert.equal(await evaluate('__filePolicyImages.leaf.view.editor.cm.state.selection.eq(__filePolicyImages.checkpoint.selection)'), true);
      assert.deepEqual(await readFile(join(directory, imagePath)), Buffer.from(png, "base64")); observations.images.push({ mode, event, accepted, undoRestored: true, exactBinary: true, exactBomCrlf: true });
      pass("Actual " + mode + " mixed HTML paste imports exact PNG bytes, uses a collision-safe attachment path, retains image position/formatting and restores the complete BOM/CRLF note with one Undo.");
    }
    {
      await idle(); const before = await evaluate(invoke(imageCheckpoint, "live-preview", "Paste here")), first = images.length;
      const attempt = { mode: "live-preview", count: 11, before }; observations.imageAttempts.push(attempt);
      const paths = Array.from({ length: 11 }, (_, index) => folder + "/Pasted image " + (first + index) + ".png");
      const html = "<p>" + paths.map((_path, index) => '<img src="data:image/png;base64,' + png + '" alt="Batch ' + index + '"/>').join("") + "</p>";
      const event = await evaluate(invoke(rendererImagePaste, html, paths, png)); attempt.event = event; assert.equal(event.trusted, false); assert.equal(event.prevented, true);
      await idle(); await evaluate('__filePolicyImages.leaf.view.session.save()'); await idle();
      const replacement = paths.map((_path, index) => '![Batch ' + index + '](./Pasted%20image%20' + (first + index) + '.png)').join("");
      const accepted = await evaluate('(()=>{const v=__filePolicyImages.leaf.view;return{text:v.editor.getValue(),undo:app.plugins.modules["@codemirror/commands"].undoDepth(v.editor.cm.state),receipt:app.attachments.last.confirmed}})()');
      attempt.accepted = accepted;
      assert.equal(accepted.text, before.text.replace("Paste here", replacement)); assert.equal(accepted.undo, before.undo + 1); assert.deepEqual(accepted.receipt.map(item => item.path), paths);
      for (const path of paths) { assert.deepEqual(await readFile(join(directory, path)), Buffer.from(png, "base64")); images.push(path); }
      for (const path of paths) await evaluate(`__filePolicyImages.fixtureRecents.confirmImport(${q(path)})`);
      assert.equal(await readFile(join(directory, source), "utf8"), "\ufeff" + accepted.text);
      await press("z", "KeyZ", 90, 2); await wait(`__filePolicyImages.leaf.view.editor.getValue()===${q(before.text)}`, "one Undo restores an eleven-image paste");
      await evaluate('__filePolicyImages.leaf.view.session.save()'); await idle(); assert.equal(await readFile(join(directory, source), "utf8"), sourceBytes);
      observations.images.push({ mode: "live-preview", count: 11, event, accepted, undoRestored: true, exactBinary: true, exactBomCrlf: true });
      pass("An actual eleven-image paste keeps every distinct acknowledged attachment destination intact and restores the complete original note in one Undo.");
    }
    observations.palette = await evaluate(invoke(paletteProof));
    assert.deepEqual(observations.palette.dark, { background: "rgb(28, 28, 28)", text: "rgb(218, 218, 218)", border: "rgb(51, 51, 51)", field: "rgb(46, 46, 46)", button: "rgb(51, 51, 51)" });
    assert.deepEqual(observations.palette.light, { background: "rgb(255, 255, 255)", text: "rgb(34, 34, 34)", border: "rgb(228, 228, 228)", field: "rgb(255, 255, 255)", button: "rgb(255, 255, 255)" });
    assert.deepEqual(observations.palette.themeOverride, { border: "rgb(18, 52, 86)", field: "rgb(24, 42, 59)" }); assert.equal(observations.palette.classesRestored, true);
    pass("Both real default palettes resolve the selected native surface/text/border/field/button colors and preserve body theme overrides without leaving temporary classes or styles.");
  } catch (error) {
    failure = error; observations.failure = String(error.stack ?? error);
    try { observations.imageFailure = await evaluate(invoke(imageFailureDiagnostics)); }
    catch (diagnosticError) { observations.imageFailure = { stage: "failure-before-cleanup", error: String(diagnosticError.stack ?? diagnosticError) }; }
    try { await capture?.("file-policy-images-failure"); } catch {}
  }
  finally {
    const cleanup = [];
    const sameRoot = !begun || await evaluate('__filePolicyImages.root===app.vault.rootPath&&__filePolicyImages.vault===app.vault').catch(() => false);
    if (!sameRoot) cleanup.push(Error("Refuse file-policy cleanup in another vault"));
    if (sameRoot) {
      if (begun) try {
        assert.deepEqual(await evaluate(invoke(filePolicyOwnerProof)), { root: true, originals: true });
        await evaluate(`(async()=>{const p=__filePolicyImages,w=p.workspace;app.fileManager.cancelPrompts();if(w.getLeafById(p.leaf.id)===p.leaf){if(p.leaf.view.file?.path!==${q(source)}&&p.leaf.view!==p.initialLeafView)throw Error('Refuse closing a foreign source');await w.closeLeaf(p.leaf)}p.restoreTree();for(const{dock,width,collapsed}of p.docks){dock.setWidth(width,false);if(dock.collapsed!==collapsed)collapsed?dock.collapse():dock.expand()}w.lastFile=p.lastFile})()`);
      } catch (error) { cleanup.push(error); }
      try {
        const current = await optional(appPath); assert.deepEqual(current, acceptedApp, "Refuse overwriting another app.json writer");
        if (initialApp) await writeFile(appPath, initialApp); else if (current) await unlink(appPath);
        await evaluate('app.configuration.read("app")');
      } catch (error) { cleanup.push(error); }
      if (!cleanup.length) try {
        await idle();
        try {
          for (const [path, bytes] of originalFiles) assert.equal(await readFile(join(directory, path), "utf8"), bytes, "Refuse deleting any fixture before all original fixture bytes match");
          for (const path of images) assert.deepEqual(await readFile(join(directory, path)), Buffer.from(png, "base64"), "Refuse deleting any fixture before every confirmed image matches");
          observations.fixtureBytePreflight = { status: "passed", files: originalFiles.map(([path]) => path), images: [...images], checkedBeforeFirstDelete: true };
        } catch (error) {
          observations.fixtureBytePreflight = { status: "retained", checkedBeforeFirstDelete: true, deletedPaths: [], error: String(error.stack ?? error) };
          throw error;
        }
        await evaluate('(()=>{const p=__filePolicyImages,w=app.workspace,projected=p.fixturePreferences.project(w.getLayout());if(JSON.stringify(projected.layout)!==p.layout)throw Error("Unrelated original policy layout changed before file cleanup");p.recentCleanup=p.fixtureRecents.restore()})()');
        for (const [path, bytes] of originalFiles) { assert.equal(await readFile(join(directory, path), "utf8"), bytes, "Refuse deleting a changed owned fixture"); await unlink(join(directory, path)); }
        for (const path of images) { assert.deepEqual(await readFile(join(directory, path)), Buffer.from(png, "base64")); await unlink(join(directory, path)); }
        if (created) await rmdir(join(directory, folder)); await evaluate('(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()');
      } catch (error) { cleanup.push(error); }
      if (begun) try {
        assert.deepEqual(await evaluate(invoke(filePolicyOwnerProof)), { root: true, originals: true });
        if (!cleanup.length) observations.fixtureStateCleanup = await evaluate('(async()=>{const p=__filePolicyImages,w=app.workspace;let previous="",stable=0;for(let frame=0;frame<180;frame++){await new Promise(requestAnimationFrame);const layout=JSON.stringify(w.getLayout());stable=layout===previous?stable+1:1;previous=layout;if(stable>=3)break;if(frame===179)throw Error("Policy cleanup layout never settled")}const projected=p.fixturePreferences.project(w.getLayout());if(JSON.stringify(projected.layout)!==p.layout)throw Error("Unrelated original policy layout changed");const recents=p.recentCleanup,preferences=p.fixturePreferences.restore();if(!recents?.restored||JSON.stringify(w.getLayout())!==p.layout)throw Error("Original policy layout/recents were not restored");await w.flushLayout();if(w.recentFiles!==p.recentOwner||w.recentFilesState!==p.recentStateOwner||w.recentFilesRoot!==p.recentRoot||JSON.stringify(w.recentFilesState)!==JSON.stringify(p.recentState)||JSON.stringify(w.recentFiles.serialize())!==JSON.stringify(p.recent))throw Error("The original recent owner or state changed after cleanup");return{recents,preferences}})()');
        assert.equal(await evaluate('JSON.stringify(app.workspace.getLayout())===__filePolicyImages.layout'), true);
        observations.cleanup = { exactOriginalOwners: true, exactLayout: true, exactAppJson: true, exactPhysicalFixtures: !cleanup.length };
      } catch (error) { cleanup.push(error); }
    }
    if (begun) try {
      observations.fixtureStateDiagnostics = await evaluate('(()=>{const p=__filePolicyImages,recents=p.fixtureRecents.diagnostics(),preferences=p.fixturePreferences.diagnostics();p.fixtureRecents.dispose();p.fixturePreferences.dispose();delete globalThis.__filePolicyImages;return{recents,preferences,observersDisposed:true}})()');
    } catch (error) { cleanup.push(error); }
    if (cleanup.length) failure = new AggregateError([...(failure ? [failure] : []), ...cleanup], "File-policy/image cleanup refused an unexpected owner, byte or layout change");
    report.filePolicyImages = { status: failure ? "failed" : "passed", checks, observations, ...(failure ? { error: String(failure.stack ?? failure) } : {}) };
  }
  if (failure) throw failure;
}
