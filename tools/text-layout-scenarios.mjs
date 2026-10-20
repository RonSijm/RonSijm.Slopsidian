import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const invoke = (fn, ...args) => `(${fn.toString()})(${args.map(JSON.stringify).join(",")})`;

function beginTextLayout() {
  const leaf = app.workspace.activeLeaf, view = leaf.view, cm = view.editor?.cm, commands = app.plugins.modules["@codemirror/commands"];
  if (globalThis.__textLayout || !cm || view.getViewType() !== "markdown" || view.session.dirty || !view.isLoaded || app.changingVault || app.workspace.isChangingLayout) throw Error("Text layout needs its idle, clean current Markdown owner");
  const properties = ["width", "max-width", "--file-line-width", "--file-margins-x", "--file-margins-y", "--font-preferred-size", "--font-text-size", "--inline-title-font", "--inline-title-size", "--inline-title-line-height", "--inline-title-margin-bottom"];
  const p = globalThis.__textLayout = { leaf, view, cm, editor: view.editor, file: view.file, session: view.session, root: app.vault.rootPath,
    doc: cm.state.doc, saved: view.session.document, text: view.editor.getValue(), selection: JSON.stringify(cm.state.selection.toJSON()),
    undo: commands.undoDepth(cm.state), redo: commands.redoDepth(cm.state), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex,
    mode: view.getEditingMode(), scroll: [view.contentEl.scrollTop, view.previewEl.scrollTop, cm.scrollDOM.scrollTop, cm.scrollDOM.scrollLeft],
    styles: properties.map(name => [name, view.contentEl.style.getPropertyValue(name), view.contentEl.style.getPropertyPriority(name)]) };
  p.proof = () => ({ root: app.vault.rootPath === p.root, leaf: app.workspace.getLeafById(leaf.id) === leaf && app.workspace.activeLeaf === leaf,
    view: leaf.view === view && view.isLoaded && view.file === p.file, editor: view.editor === p.editor && p.editor.cm === cm,
    session: view.session === p.session && app.workspace.sessions.get(p.file.path) === p.session && p.session.originRoot === p.root,
    document: cm.state.doc === p.doc, saved: p.session.document === p.saved, text: p.editor.getValue() === p.text && p.session.text === p.text,
    selection: JSON.stringify(cm.state.selection.toJSON()) === p.selection, undo: commands.undoDepth(cm.state) === p.undo, redo: commands.redoDepth(cm.state) === p.redo,
    navigation: JSON.stringify(leaf.history) === p.history && leaf.historyIndex === p.historyIndex, clean: !p.session.dirty });
  return { file: p.file.path, readOnly: app.vault.readOnly, viewport: { width: innerWidth, height: innerHeight, deviceScaleFactor: devicePixelRatio }, mode: p.mode };
}

async function setTextLayout(mode, narrow, custom) {
  const p = globalThis.__textLayout, v = p.view;
  if (!Object.values(p.proof()).every(Boolean)) throw Error("Text layout owner changed before a mode or scoped theme change");
  for (const [name, value, priority] of p.styles) { if (value) v.contentEl.style.setProperty(name, value, priority); else v.contentEl.style.removeProperty(name); }
  if (narrow) v.contentEl.style.width = "420px";
  if (custom) for (const [name, value] of Object.entries({ "--file-line-width": "520px", "--file-margins-x": "40px", "--file-margins-y": "24px", "--font-preferred-size": "18px", "--font-text-size": "18px", "--inline-title-font": "monospace", "--inline-title-size": "30px", "--inline-title-line-height": "1.4", "--inline-title-margin-bottom": "11px" })) v.contentEl.style.setProperty(name, value);
  v.setEditingMode(mode, false); v.updateChrome(); v.contentEl.scrollTop = 0; v.previewEl.scrollTop = 0; p.cm.scrollDOM.scrollTop = 0; p.cm.scrollDOM.scrollLeft = 0;
  v.editor.refresh();
  for (let i = 0; i < 3; i++) await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Text column measurement did not settle")), 5000);
    p.cm.requestMeasure({ read: () => null, write: () => requestAnimationFrame(() => { clearTimeout(timer); resolve(); }) });
  });
  return true;
}

function inspectTextLayout() {
  const p = globalThis.__textLayout, v = p.view, cm = p.cm;
  const pick = e => { if (!e) return null; const r = e.getBoundingClientRect(), s = getComputedStyle(e); return { x: r.x, y: r.y, width: r.width, clientWidth: e.clientWidth, height: r.height, visible: e.checkVisibility(),
    paddingLeft: parseFloat(s.paddingLeft), paddingRight: parseFloat(s.paddingRight), paddingTop: parseFloat(s.paddingTop), font: s.fontFamily, fontSize: parseFloat(s.fontSize), lineHeight: parseFloat(s.lineHeight),
    marginTop: parseFloat(s.marginTop), marginBottom: parseFloat(s.marginBottom), display: s.display, whiteSpace: s.whiteSpace, maxWidth: s.maxWidth }; };
  return { mode: v.getEditingMode(), body: pick(v.contentEl), title: pick(v.contentEl.querySelector(":scope > .inline-title")), metadata: pick(v.metadataEditor.contentEl),
    scroller: pick(cm.scrollDOM), content: pick(cm.contentDOM), line: pick(cm.contentDOM.querySelector(".cm-line")),
    reading: pick(v.previewEl), readingBlock: pick(v.previewEl.querySelector(".markdown-preview-section > :first-child")),
    gutterBefore: pick(cm.scrollDOM.querySelector(":scope > .cm-gutters-before")), gutterAfter: pick(cm.scrollDOM.querySelector(":scope > .cm-gutters-after")),
    publishedBefore: parseFloat(v.contentEl.style.getPropertyValue("--slopsidian-gutter-before-width")), publishedAfter: parseFloat(v.contentEl.style.getPropertyValue("--slopsidian-gutter-after-width")),
    attributes: { readable: cm.dom.dataset.editorReadableWidth, numbers: cm.dom.dataset.editorLineNumbers, wrap: cm.dom.dataset.editorLineWrap },
    scroll: { left: cm.scrollDOM.scrollLeft, width: cm.scrollDOM.scrollWidth, clientWidth: cm.scrollDOM.clientWidth }, proof: p.proof() };
}

async function configureTextLayout(data) {
  const p = globalThis.__textLayout;
  if (app.vault.readOnly || !Object.values(p.proof()).every(Boolean)) throw Error("Text preferences cannot write another or read-only vault");
  await app.configuration.update("app", values => Object.assign(values, data));
  p.view.updateChrome(); return true;
}

function finishTextLayout() {
  const p = globalThis.__textLayout;
  if (!p) return null;
  if (!Object.values(p.proof()).every(Boolean)) throw Error("Text layout restoration refuses a changed source owner");
  for (const [name, value, priority] of p.styles) { if (value) p.view.contentEl.style.setProperty(name, value, priority); else p.view.contentEl.style.removeProperty(name); }
  p.view.setEditingMode(p.mode, false); p.view.updateChrome();
  [p.view.contentEl.scrollTop, p.view.previewEl.scrollTop, p.cm.scrollDOM.scrollTop, p.cm.scrollDOM.scrollLeft] = p.scroll;
  p.editor.refresh();
  const result = { ...p.proof(), mode: p.view.getEditingMode() === p.mode, styles: p.styles.every(([name, value, priority]) => p.view.contentEl.style.getPropertyValue(name) === value && p.view.contentEl.style.getPropertyPriority(name) === priority) };
  delete globalThis.__textLayout; return result;
}

/** Real CM/view geometry; narrow cases constrain only the owned note's CSS container. No native UI. */
export async function checkTextLayout({ report, evaluate, command, capture, directory }) {
  const detail = report.textLayout = { status: "running", states: [], checks: [], narrowScope: "Owned note container at 420 CSS pixels; no physical DPI or OS resize claim" };
  const pass = message => { detail.checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  let owner, config, sourceBytes, failure;
  const close = (a, b, message) => assert.ok(Math.abs(a - b) <= 1, `${message}: ${a} versus ${b}`);
  const proof = s => { for (const [key, ok] of Object.entries(s.proof)) assert.equal(ok, true, "Text column retained " + key); };
  const inspect = async (name, mode, { narrow = false, custom = false, hidden = false, full = false, nowrap = false } = {}) => {
    await evaluate(invoke(setTextLayout, mode, narrow, custom)); const s = await evaluate(invoke(inspectTextLayout)); detail.states.push({ name, ...s }); proof(s);
    const margin = custom ? 40 : narrow ? 12 : 32, y = custom ? 24 : 32;
    assert.equal(s.title.visible, !hidden); if (!narrow) assert.ok(s.body.width > 700, "The wide case must actually exceed the readable width"); else close(s.body.width, 420, "Real narrow note container");
    const text = mode === "preview" ? s.readingBlock : s.content;
    assert.ok(text?.visible, "Real note text is visible");
    const before = mode === "preview" ? 0 : s.gutterBefore?.width ?? 0, after = mode === "preview" ? 0 : s.gutterAfter?.width ?? 0;
    // Percentage columns use the scroll container's inner width, excluding an actual scrollbar.
    const available = s.body.clientWidth - Math.max(margin, before) - Math.max(margin, after), expectedWidth = full ? available : Math.min(custom ? 520 : 700, available);
    const expectedX = s.body.x + (s.body.clientWidth - expectedWidth + Math.max(margin, before) - Math.max(margin, after)) / 2;
    close(text.x, expectedX, name + " text column start");
    if (!nowrap) close(text.width, expectedWidth, name + " readable text width");
    if (!hidden) { close(s.title.x, text.x, name + " title and text start"); close(s.title.width, expectedWidth, name + " title width"); close(s.title.y - s.body.y, y, name + " top inset"); close(s.title.fontSize, custom ? 30 : 16 * 1.618, name + " title size"); close(s.title.lineHeight, custom ? 42 : 16 * 1.618 * 1.2, name + " title line height"); }
    else close((mode === "preview" ? s.reading.paddingTop : s.scroller.paddingTop), y, "Hidden title keeps a top text inset");
    if (mode !== "preview") { assert.equal(s.scroller.display, "flex"); close(s.publishedBefore, before, "Measured gutter before"); close(s.publishedAfter, after, "Measured gutter after"); close(s.line.x, s.content.x, "CodeMirror line has no extra horizontal text padding"); if (nowrap) { assert.equal(s.attributes.wrap, "false"); assert.equal(s.content.whiteSpace, "pre"); assert.ok(s.content.x >= s.body.x && s.scroll.left === 0, "The beginning of a long line remains reachable"); } }
    if (custom) { assert.equal(s.title.font, "monospace"); close(s.title.marginBottom, 11, "Custom title gap"); }
    if (capture && ["default-live-preview", "default-source", "default-preview", "narrow-live-preview", "custom-preview", "full-hidden-source", "nowrap-narrow-source"].includes(name)) await capture("text-layout-" + name);
    return s;
  };
  try {
    owner = detail.owner = await evaluate(invoke(beginTextLayout));
    if (directory) { config = await readFile(join(directory, ".obsidian", "app.json")); sourceBytes = await readFile(join(directory, owner.file)); }
    await command("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: owner.viewport.deviceScaleFactor, mobile: false });
    for (const mode of ["live-preview", "source", "preview"]) await inspect("default-" + mode, mode);
    pass("Wide Reading, Live Preview and Source share the title's actual 700px text column, 32px top inset and reference heading typography while retaining the existing flex-based CodeMirror and exact source owners.");
    for (const mode of ["live-preview", "source", "preview"]) await inspect("narrow-" + mode, mode, { narrow: true });
    pass("At a real 420px note container, all three modes share the responsive column and reserve the measured folding gutter without shifting or clipping the title.");
    for (const mode of ["live-preview", "source", "preview"]) await inspect("custom-" + mode, mode, { custom: true });
    pass("Scoped readable width, horizontal/vertical margins and inline-title font, size, line-height and gap variables affect the actual note columns in all three modes.");
    if (directory) {
      await evaluate(invoke(configureTextLayout, { readableLineLength: false, showLineNumber: true, lineWrap: true, showInlineTitle: false }));
      for (const mode of ["source", "live-preview", "preview"]) { const s = await inspect("full-hidden-" + mode, mode, { narrow: true, hidden: true, full: true }); assert.equal(s.attributes.readable, "false"); assert.equal(s.attributes.numbers, "true"); }
      pass("Actual writable vault configuration turns on line numbers, disables readable width and hides the title; real reconfiguration keeps the narrow text and measured gutters aligned without resetting the document or history.");
      await evaluate(invoke(configureTextLayout, { readableLineLength: false, showLineNumber: true, lineWrap: false, showInlineTitle: true }));
      await inspect("nowrap-wide-source", "source", { full: true, nowrap: true });
      const narrow = await inspect("nowrap-narrow-source", "source", { narrow: true, full: true, nowrap: true }); assert.ok(narrow.scroll.width > narrow.scroll.clientWidth, "The real long source heading must expose horizontal overflow");
      pass("Unwrapped Source with line numbers retains a reachable first column and real horizontal overflow at narrow width, with no content, selection or Undo/Redo change.");
    }
  } catch (error) { failure = error; detail.error = String(error.stack ?? error); }
  finally {
    const errors = [];
    if (config) try { await writeFile(join(directory, ".obsidian", "app.json"), config); await evaluate('app.configuration.read("app").then(()=>{__textLayout.view.updateChrome();return true})'); assert.deepEqual(await readFile(join(directory, ".obsidian", "app.json")), config); } catch (error) { errors.push(error); }
    if (owner) {
      try { detail.restored = await evaluate(invoke(finishTextLayout)); for (const [key, ok] of Object.entries(detail.restored)) assert.equal(ok, true, "Text layout restoration " + key); } catch (error) { errors.push(error); }
      try { await command("Emulation.setDeviceMetricsOverride", { ...owner.viewport, mobile: false }); } catch (error) { errors.push(error); }
      if (sourceBytes) try { assert.deepEqual(await readFile(join(directory, owner.file)), sourceBytes, "Exact original note bytes after layout/preferences"); } catch (error) { errors.push(error); }
    }
    if (errors.length) failure = new AggregateError([...(failure ? [failure] : []), ...errors], "Text column checks or restoration failed");
  }
  if (failure) throw failure;
  pass("Layout-only checks restore the original mode, scoped styles and viewport and retain the exact view/editor/session, CM document, saved owner, text, caret, Undo/Redo and navigation history; writable fixture note/configuration bytes are exact.");
  detail.status = "passed";
}
