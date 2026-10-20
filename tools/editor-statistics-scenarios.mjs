import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const invoke = (fn, ...args) => `(${fn.toString()})(${args.map(value => JSON.stringify(value)).join(",")})`;

function beginStatistics(fixture) {
  if (globalThis.__editorStatistics) throw Error("Editor statistics fixture already owns the page");
  const w = app.workspace, m = app.plugins.modules["@codemirror/commands"];
  if (app.vault.readOnly || app.changingVault || w.isChangingFiles || w.isChangingLayout || app.core.busy
    || !app.core.isEnabled("word-count") || !app.core.isEnabled("editor-status")) throw Error("Editor statistics needs the idle writable vault with Word count and Editor status enabled");
  if ([...w.sessions.values()].some(session => session.dirty || session.isSaving || session.isReloading)) throw Error("Editor statistics will not save another scenario's pending source");
  const baseline = w.leaves().map(leaf => {
    const view = leaf.view, editor = view.editor, cm = editor?.cm, session = view.session;
    return { leaf, view, editor, cm, session, file: view.file, doc: cm?.state.doc, saved: session?.document, text: editor?.getValue(), sessionText: session?.text,
      dirty: session?.dirty, undo: cm && m.undoDepth(cm.state), redo: cm && m.redoDepth(cm.state), selection: cm && JSON.stringify(cm.state.selection.toJSON()),
      history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex };
  });
  globalThis.__editorStatistics = { fixture, root: app.vault.rootPath, baseline, layout: JSON.stringify(w.getLayout()), restoreTree: w.snapshotTree(),
    lastFile: w.lastFile, recent: w.recentFiles.serialize(), autosave: app.markdownAutosave.enabled, abort: new AbortController(), events: [] };
  return { root: app.vault.rootPath, host: document.body.classList.contains("is-browser") ? "web" : "desktop" };
}

async function openStatistics() {
  const p = globalThis.__editorStatistics, w = app.workspace;
  if (app.vault.rootPath !== p.root) throw Error("Editor statistics vault owner changed");
  await app.vault.refresh(); await app.metadataCache.refresh();
  const file = app.vault.getFileByPath(p.fixture.path);
  if (!file) throw Error("Missing owned editor statistics note");
  const leaf = p.leaf = w.getLeaf("tab"); await leaf.openFile(file);
  const view = leaf.view, editor = view.editor, cm = editor.cm, session = view.session, m = app.plugins.modules["@codemirror/commands"];
  view.setEditingMode("source", false); editor.setCursor(editor.lastLine(), 0); editor.focus();
  p.owner = { leaf, view, file, editor, cm, session, doc: cm.state.doc, saved: session.document, undo: m.undoDepth(cm.state), redo: m.redoDepth(cm.state) };
  view.containerEl.dataset.editorStatistics = "owned";
  for (const type of ["keydown", "keyup", "mousedown", "mouseup", "click"]) document.addEventListener(type, event => {
    p.events.push({ type, trusted: event.isTrusted, key: event.key, ctrl: event.ctrlKey, shift: event.shiftKey,
      source: event.composedPath().includes(cm.contentDOM), reading: event.composedPath().includes(view.previewEl),
      paragraph: Boolean(p.paragraph && event.composedPath().includes(p.paragraph)) });
  }, { capture: true, signal: p.abort.signal });
  return true;
}

function statisticsState() {
  const p = globalThis.__editorStatistics, o = p.owner, w = app.workspace, m = app.plugins.modules["@codemirror/commands"], footer = document.querySelector("#editor-statistics");
  const selection = document.getSelection();
  return { sameRoot: app.vault.rootPath === p.root, sameLeaf: w.getLeafById(o.leaf.id) === o.leaf && w.activeLeaf === o.leaf,
    sameView: o.leaf.view === o.view && o.view.isLoaded, sameFile: o.view.file === o.file && app.vault.getFileByPath(o.file.path) === o.file,
    sameEditor: o.view.editor === o.editor && o.editor.cm === o.cm, sameSession: o.view.session === o.session && w.sessions.get(o.file.path) === o.session && o.session.originRoot === p.root,
    sameDoc: o.cm.state.doc === o.doc, sameSaved: o.session.document === o.saved, sameUndo: m.undoDepth(o.cm.state) === o.undo, sameRedo: m.redoDepth(o.cm.state) === o.redo,
    text: o.editor.getValue(), sessionText: o.session.text, dirty: o.session.dirty, bom: o.session.document.hasBom, mode: o.view.getEditingMode(),
    selection: o.editor.getSelection(), selectionState: JSON.stringify(o.cm.state.selection.toJSON()),
    footer: footer?.textContent.replace(/\s+/g, " ").trim(), footerVisible: Boolean(footer?.checkVisibility()),
    browserSelection: selection?.toString() ?? "", browserSelectionInReading: Boolean(selection?.anchorNode && selection.focusNode && o.view.previewEl.contains(selection.anchorNode) && o.view.previewEl.contains(selection.focusNode)),
    events: p.events.slice() };
}

function positionStatistics(line) {
  const p = globalThis.__editorStatistics, o = p.owner;
  if (o.view.getMode() !== "source") throw Error("Source selection needs the owned editing view");
  o.editor.setCursor({ line, ch: 0 }); o.editor.focus(); p.events.length = 0;
  return true;
}

function clearStatisticsEvents() { globalThis.__editorStatistics.events.length = 0; return true; }

async function statisticsReadingPoint() {
  const p = globalThis.__editorStatistics, o = p.owner;
  const paragraph = [...o.view.previewEl.querySelectorAll("p")].find(node => node.textContent === "Selected two words.");
  if (o.view.getMode() !== "preview" || !paragraph) throw Error("The owned Reading paragraph is missing");
  if (p.paragraph && p.paragraph !== paragraph) throw Error("Reading selection must retain the original paragraph");
  p.paragraph = paragraph; paragraph.scrollIntoView({ block: "nearest", inline: "nearest" });
  let previous = null;
  for (let frame = 0; frame < 60; frame++) {
    await new Promise(resolve => o.cm.requestMeasure({ read: () => null, write: () => requestAnimationFrame(resolve) }));
    const range = document.createRange(); range.setStart(paragraph.firstChild, 0); range.setEnd(paragraph.firstChild, 1);
    const b = range.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, hit = document.elementFromPoint(x, y);
    const geometry = JSON.stringify([b.left, b.top, b.width, b.height, o.view.contentEl.scrollTop, scrollX, scrollY]);
    if (b.width > 0 && b.height > 0 && paragraph.checkVisibility() && (hit === paragraph || paragraph.contains(hit))) {
      if (geometry === previous) return { x, y };
      previous = geometry;
    } else { previous = null; }
  }
  throw Error("The owned Reading paragraph did not reach stable pointer geometry");
}

async function closeStatistics() {
  const p = globalThis.__editorStatistics; if (!p) return null;
  p.abort.abort();
  if (app.vault.rootPath !== p.root) throw Error("Editor statistics cleanup refuses another vault");
  if (p.leaf && app.workspace.getLeafById(p.leaf.id) === p.leaf) {
    const path = p.leaf.view.file?.path ?? p.leaf.view.getState().file;
    if (path && path !== p.fixture.path || p.leaf.session?.dirty) throw Error("Editor statistics cleanup refuses changed fixture ownership or source");
    await app.workspace.closeLeaf(p.leaf);
  }
  app.workspace.lastFile = p.lastFile; app.workspace.recentFiles.load(p.recent); p.restoreTree();
  if (p.baseline.some(o => app.workspace.getLeafById(o.leaf.id) !== o.leaf || o.leaf.view !== o.view)) throw Error("Editor statistics cleanup lost an unrelated live pane");
  await app.workspace.flushLayout(); return true;
}

async function finishStatistics() {
  const p = globalThis.__editorStatistics, w = app.workspace, m = app.plugins.modules["@codemirror/commands"];
  await app.vault.refresh(); await app.metadataCache.refresh();
  const checks = { root: app.vault.rootPath === p.root, layout: JSON.stringify(w.getLayout()) === p.layout, recent: JSON.stringify(w.recentFiles.serialize()) === JSON.stringify(p.recent),
    autosave: app.markdownAutosave.enabled === p.autosave, core: app.core.isEnabled("word-count") && app.core.isEnabled("editor-status"), fixtureSessionRemoved: !w.sessions.has(p.fixture.path),
    unrelatedOwners: p.baseline.every(o => w.getLeafById(o.leaf.id) === o.leaf && o.leaf.view === o.view && o.view.editor === o.editor && o.view.file === o.file
      && (!o.cm || o.editor.cm === o.cm && o.cm.state.doc === o.doc && o.editor.getValue() === o.text && JSON.stringify(o.cm.state.selection.toJSON()) === o.selection && m.undoDepth(o.cm.state) === o.undo && m.redoDepth(o.cm.state) === o.redo)
      && (!o.session || o.view.session === o.session && o.session.document === o.saved && o.session.text === o.sessionText && o.session.dirty === o.dirty)
      && JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex) };
  delete globalThis.__editorStatistics; return checks;
}

/** Pure expression generation also permits private syntax checks without opening either host. */
export function editorStatisticsExpressions(fixture) {
  return { begin: invoke(beginStatistics, fixture), open: invoke(openStatistics), state: invoke(statisticsState), resetEvents: invoke(clearStatisticsEvents),
    line: line => invoke(positionStatistics, line), readingPoint: invoke(statisticsReadingPoint), close: invoke(closeStatistics), finish: invoke(finishStatistics) };
}

/** Shared trusted-input scenario; the parent owns host startup, builds and collection acceptance. */
export async function checkEditorStatistics({ directory, evaluate, command, click, press, wait, report }) {
  const folder = "Editor statistics " + randomUUID(), path = folder + "/Counter.md";
  // Exact raw files confirmed against the original 1.15.1 worker and real native footer.
  const vectors = [["42abc", 1], ["abc42", 1], ["one1,234.5two", 1], ["42-abc 42'abc 42\u2019abc", 3],
    ["abc.42 42.abc abc,42 42,abc", 8], ["\u4e2d\u658742abc\u304b\u306a", 5]];
  const frontmatter = ["---", "counter: Ignored metadata words", "---", ""].join("\r\n");
  const body = ["# Counter heading", "", "Selected **two words**.", "", "- [ ] Pending task", "- [x] Done task", "", "Trailing source text.", "", ...vectors.map(([text]) => text), ""].join("\r\n");
  const text = frontmatter + body, original = Buffer.from("\ufeff" + text), expressions = editorStatisticsExpressions({ folder, path, text });
  const configPath = join(directory, ".obsidian", "app.json"), originalConfig = await readFile(configPath).catch(error => { if (error.code !== "ENOENT") throw error; return null; });
  const ownedDirectory = resolve(directory, folder); assert.equal(dirname(ownedDirectory), resolve(directory), "Only the unique statistics fixture folder is created/removed");
  const samples = [], labels = { source: "Source mode", "live-preview": "Live Preview", preview: "Reading view" };
  let begun = false, folderCreated = false, stage = "initial owner snapshot", receipt, failure;
  const pass = message => { report.checks.push(message); console.log("PASS " + message); };
  const state = async (label, words, characters, selection, mode, selectionState) => {
    stage = label;
    const expected = `${words} ${words === 1 ? "word" : "words"} ${characters} ${characters === 1 ? "character" : "characters"}`;
    await wait(`(${expressions.state}).footer===${JSON.stringify(expected)}`, "actual footer: " + label);
    const value = await evaluate(expressions.state);
    for (const key of ["sameRoot", "sameLeaf", "sameView", "sameFile", "sameEditor", "sameSession", "sameDoc", "sameSaved", "sameUndo", "sameRedo", "footerVisible", "bom"]) assert.equal(value[key], true, label + ": " + key);
    assert.equal(value.text, text); assert.equal(value.sessionText, text); assert.equal(value.dirty, false); assert.equal(value.mode, mode);
    assert.equal(value.selection, selection); assert.equal(value.footer, expected);
    if (selectionState !== undefined) assert.equal(value.selectionState, selectionState, "Mode changes retain the exact original source selection");
    assert.deepEqual(await readFile(join(directory, path)), original, "Statistics preserve exact physical BOM/CRLF source");
    samples.push({ label, mode, footer: value.footer, selection: value.selection, selectionState: value.selectionState, browserSelection: value.browserSelection, events: value.events });
    return value;
  };
  const choose = async mode => {
    await click("[data-editor-status]");
    await wait('Boolean(document.querySelector("[data-editor-mode-menu]"))', "actual statistics editor-mode menu");
    await click(`[data-editor-mode-menu] [data-menu-title="${labels[mode]}"]`);
    await wait(`!document.querySelector("[data-editor-mode-menu]")&&app.workspace.activeLeaf.view.getEditingMode()===${JSON.stringify(mode)}`, "actual statistics " + labels[mode]);
  };
  const keyboard = async (key, code, value, modifiers = 0) => {
    await evaluate(expressions.resetEvents); await press(key, code, value, modifiers);
  };
  const assertKey = (value, key, ctrl, shift) => {
    const events = value.events.filter(event => event.type === "keydown" || event.type === "keyup");
    assert.deepEqual(events.map(event => ({ type: event.type, trusted: event.trusted, key: event.key, ctrl: event.ctrl, shift: event.shift, source: event.source })),
      ["keydown", "keyup"].map(type => ({ type, trusted: true, key, ctrl, shift, source: true })), "The exact source selection follows trusted keyboard input");
  };
  const nativeVectors = async mode => {
    for (const [index, [selected, words]] of vectors.entries()) {
      await evaluate(expressions.line(12 + index)); await keyboard("End", "End", 35, 8);
      assertKey(await state(labels[mode] + " native mixed-token vector " + (index + 1), words, selected.length, selected, mode), "End", false, true);
    }
  };
  try {
    receipt = await evaluate(expressions.begin); begun = true;
    await mkdir(ownedDirectory); folderCreated = true; await writeFile(join(directory, path), original, { flag: "wx" });
    await evaluate(expressions.open); await command("Page.bringToFront");
    await state("Source full document excludes frontmatter", 34, body.length, "", "source");
    await evaluate(expressions.line(1)); await keyboard("End", "End", 35, 8);
    assertKey(await state("Source selected frontmatter is counted literally", 4, 31, "counter: Ignored metadata words", "source"), "End", false, true);
    await keyboard("a", "KeyA", 65, 2);
    assertKey(await state("Source Select all counts exact raw source including frontmatter", 40, text.length, text, "source"), "a", true, false);
    await nativeVectors("source"); await keyboard("a", "KeyA", 65, 2);
    const sourceAll = await state("Source Select all retains every native vector and frontmatter", 40, text.length, text, "source"); assertKey(sourceAll, "a", true, false);
    pass("Source footer counts all six native mixed numeric/letter vectors and exact selected Markdown, includes explicitly selected frontmatter, and strips frontmatter only for the whole unselected document.");

    await choose("preview"); await state("Reading ignores the retained full-source selection", 34, body.length, text, "preview", sourceAll.selectionState);
    await choose("live-preview"); await state("Live Preview restores the retained full-source count", 40, text.length, text, "live-preview", sourceAll.selectionState);
    await keyboard("ArrowRight", "ArrowRight", 39);
    assertKey(await state("Live Preview collapsed selection excludes frontmatter", 34, body.length, "", "live-preview"), "ArrowRight", false, false);
    await nativeVectors("live-preview");
    await evaluate(expressions.line(5)); await keyboard("End", "End", 35, 8);
    const selectedBody = await state("Live Preview counts selected raw formatting markers", 3, 23, "Selected **two words**.", "live-preview"); assertKey(selectedBody, "End", false, true);
    pass("Live Preview counts every native mixed-token vector through trusted selection and shares Source's raw Markdown counter while preserving the exact document, caret range, saved owner and Undo/redo depths.");

    await choose("preview"); await state("Reading ignores the retained body-source selection", 34, body.length, selectedBody.selection, "preview", selectedBody.selectionState);
    let point = await evaluate(expressions.readingPoint); await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
    point = await evaluate(expressions.readingPoint); await evaluate(expressions.resetEvents);
    try { await command("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 3 }); }
    finally { await command("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 3 }); }
    await wait(`(${expressions.state}).browserSelectionInReading&&(${expressions.state}).browserSelection.includes("Selected two words.")`, "trusted rendered Reading paragraph selection");
    const reading = await state("Reading browser selection leaves full-source statistics unchanged", 34, body.length, selectedBody.selection, "preview", selectedBody.selectionState);
    const pointer = reading.events.filter(event => ["mousedown", "mouseup", "click"].includes(event.type));
    assert.deepEqual(pointer.map(event => ({ type: event.type, trusted: event.trusted, reading: event.reading, paragraph: event.paragraph })),
      ["mousedown", "mouseup", "click"].map(type => ({ type, trusted: true, reading: true, paragraph: true })), "Trusted Reading input reaches the original rendered paragraph");
    await choose("source"); await state("Returning to Source counts the preserved source selection", 3, 23, selectedBody.selection, "source", selectedBody.selectionState);
    await keyboard("ArrowRight", "ArrowRight", 39);
    assertKey(await state("Returning to Source restores the full count after collapse", 34, body.length, "", "source"), "ArrowRight", false, false);
    pass("Reading counts the whole frontmatter-stripped source even with a trusted rendered-text selection; returning to Source preserves its own selection without changing source bytes or history.");
    report.editorStatistics = { ...receipt, path, samples, vectors: vectors.map(([text, words]) => ({ text, words, characters: text.length })),
      noteSha256: createHash("sha256").update(original).digest("hex"), fullSource: { words: 40, characters: text.length }, body: { words: 34, characters: body.length } };
  } catch (error) {
    failure = new Error("Editor statistics failed at " + stage, { cause: error });
    report.editorStatisticsFailure = { stage, message: String(error?.stack ?? error), path, samples, state: begun ? await evaluate(expressions.state).catch(issue => ({ unavailable: String(issue) })) : null };
  } finally {
    const errors = [];
    if (begun) try { if (await evaluate('Boolean(document.querySelector("[data-editor-mode-menu]"))')) await press("Escape", "Escape", 27); await evaluate(expressions.close); } catch (error) { errors.push(error); }
    if (folderCreated && !errors.length) try { await unlink(join(directory, path)).catch(error => { if (error.code !== "ENOENT") throw error; }); await rmdir(ownedDirectory); } catch (error) { errors.push(error); }
    if (begun && !errors.length) try {
      const restored = await evaluate(expressions.finish); report.editorStatisticsRestored = restored;
      for (const [key, value] of Object.entries(restored)) assert.equal(value, true, "Statistics restored unrelated state: " + key);
      assert.deepEqual(await readFile(configPath).catch(error => { if (error.code !== "ENOENT") throw error; return null; }), originalConfig, "Statistics retain the exact raw app configuration bytes");
    } catch (error) { errors.push(error); }
    if (errors.length) failure = new AggregateError([...(failure ? [failure] : []), ...errors], "Editor statistics validation/cleanup did not complete");
  }
  if (failure) throw failure;
}
