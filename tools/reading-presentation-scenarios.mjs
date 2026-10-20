import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const invoke = (fn, ...args) => `(${fn.toString()})(${args.map(value => JSON.stringify(value)).join(",")})`;

function beginReading() {
  const p = globalThis.__editorPresentation, o = p?.owners.mixed, commands = app.plugins.modules["@codemirror/commands"];
  if (!o || p.reading || app.workspace.activeLeaf !== o.leaf || o.view.getEditingMode() !== "live-preview") throw Error("Reading presentation needs its owned current Live Preview fixture");
  const r = p.reading = { doc: o.cm.state.doc, saved: o.session.document, selection: JSON.stringify(o.cm.state.selection.toJSON()), undo: commands.undoDepth(o.cm.state), redo: commands.redoDepth(o.cm.state), history: JSON.stringify(o.leaf.history), historyIndex: o.leaf.historyIndex, style: o.view.previewEl.getAttribute("style"), content: o.view.contentEl, contentStyle: o.view.contentEl.getAttribute("style") };
  r.current = () => app.vault.rootPath === p.root && !app.changingVault && !app.workspace.isChangingFiles && !app.workspace.isChangingLayout
    && app.workspace.getLeafById(o.leaf.id) === o.leaf && o.leaf.view === o.view && o.view.isLoaded && o.view.file === o.file
    && app.vault.getFileByPath(p.fixture.mixedPath) === o.file && o.file.path === p.fixture.mixedPath && o.view.editor === o.editor && o.editor.cm === o.cm
    && o.view.session === o.session && app.workspace.sessions.get(o.file.path) === o.session && o.session.originRoot === p.root
    && o.view.contentEl === r.content && o.view.previewEl.parentElement === r.content
    && o.cm.state.doc === r.doc && o.session.document === r.saved && o.editor.getValue() === p.fixture.mixed && o.session.text === p.fixture.mixed;
  if (!r.current()) throw Error("The original presentation owner changed before Reading mode");
  o.view.setEditingMode("preview"); o.view.contentEl.scrollTop = 0; o.view.previewEl.scrollTop = 0;
}

function retainReading() {
  const p = globalThis.__editorPresentation, r = p.reading, o = p.owners.mixed;
  if (!r.current()) throw Error("The original Reading owner changed before capturing controls");
  const root = o.view.previewEl, section = root.querySelector(".markdown-preview-section"), heading = section?.querySelector(":scope > h1"), control = heading?.querySelector(".reading-fold-toggle"), glyph = control?.querySelector("svg");
  if (!heading || !control || !glyph || heading.dataset.sourceLine !== "0" || control.dataset.readingFoldToggle !== "0") throw Error("Reading controls must map to the original first source heading");
  r.nodes = { root, section, heading, control, glyph };
}

function inspectReading() {
  const p = globalThis.__editorPresentation, o = p.owners.mixed, root = o.view.previewEl;
  const h = root.querySelector(".markdown-preview-section > h1"), paragraph = root.querySelector(".markdown-preview-section > p"), control = h?.querySelector(".reading-fold-toggle");
  if (!h || !paragraph || !control) return null;
  const css = getComputedStyle(root), hs = getComputedStyle(h), ps = getComputedStyle(paragraph), rect = control.getBoundingClientRect();
  const title = o.view.contentEl.querySelector(":scope > .inline-title"), ts = title && getComputedStyle(title), tr = title?.getBoundingClientRect(), pr = paragraph.getBoundingClientRect();
  const icons = [...control.querySelectorAll("svg")], canonical = icons.some(svg => svg.classList.contains("lucide-chevron-down") || svg.querySelector('use[href$="#chevron-down"]'));
  const transform = icons[0] && getComputedStyle(icons[0]).transform, matrix = transform && transform !== "none" ? new DOMMatrixReadOnly(transform) : null;
  const paths = [...document.querySelectorAll("#outline-content .outline-heading")].map(e => ({ text: e.textContent, line: Number(e.dataset.outlineLine) }));
  const attachments = ["attach-files", "attach-folder"].map(id => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return { id, disabled: e.disabled, name: e.getAttribute("aria-label"), width: r.width, icons: e.querySelectorAll("svg").length }; });
  const save = document.getElementById("markdown-autosave-toggle"), label = save.querySelector(".autosave-label");
  return { mode: o.view.getEditingMode(), visible: root.checkVisibility(), heading: h.textContent, font: css.fontFamily, size: parseFloat(css.fontSize), lineHeight: parseFloat(css.lineHeight),
    paragraphFont: ps.fontFamily, paragraphTop: parseFloat(ps.marginTop), paragraphBottom: parseFloat(ps.marginBottom), paragraphHidden: paragraph.hidden, paragraphVisible: paragraph.checkVisibility(), headingTop: parseFloat(hs.marginTop), headingSize: parseFloat(hs.fontSize), headingLineHeight: parseFloat(hs.lineHeight),
    control: { count: icons.length, canonical, name: control.getAttribute("aria-label"), expanded: control.getAttribute("aria-expanded"), position: getComputedStyle(control).position, opacity: getComputedStyle(control).opacity,
      sameHeading: h === p.reading.nodes?.heading, sameControl: control === p.reading.nodes?.control, sameGlyph: icons[0] === p.reading.nodes?.glyph, sourceLine: h.dataset.sourceLine, mappedLine: control.dataset.readingFoldToggle,
      rotation: matrix ? Math.round(Math.atan2(matrix.b, matrix.a) * 180 / Math.PI) : 0,
      focusVisible: control.matches(":focus-visible"), focused: document.activeElement === control, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, headingX: h.getBoundingClientRect().x },
    title: title ? { visible: title.checkVisibility(), textX: tr.x + parseFloat(ts.paddingLeft), contentWidth: tr.width - parseFloat(ts.paddingLeft) - parseFloat(ts.paddingRight), bodyX: pr.x, bodyWidth: pr.width } : null,
    labels: paths, rawHeading: app.metadataCache.getDocument(o.file.path).cache.headings[0].heading, attachments,
    autosave: { state: save.dataset.state, name: save.getAttribute("aria-label"), text: label?.textContent, labelWidth: label?.getBoundingClientRect().width, clip: label && getComputedStyle(label).clipPath, icons: save.querySelectorAll("svg").length } };
}

function readingProof() {
  const p = globalThis.__editorPresentation, o = p.owners.mixed, r = p.reading, commands = app.plugins.modules["@codemirror/commands"];
  return { root: app.vault.rootPath === p.root, leaf: app.workspace.getLeafById(o.leaf.id) === o.leaf && o.leaf.view === o.view,
    editor: o.view.editor === o.editor && o.editor.cm === o.cm, session: o.view.session === o.session && app.workspace.sessions.get(o.file.path) === o.session,
    document: o.cm.state.doc === r.doc, saved: o.session.document === r.saved, text: o.editor.getValue() === p.fixture.mixed && o.session.text === p.fixture.mixed,
    selection: JSON.stringify(o.cm.state.selection.toJSON()) === r.selection, history: commands.undoDepth(o.cm.state) === r.undo && commands.redoDepth(o.cm.state) === r.redo,
    navigation: JSON.stringify(o.leaf.history) === r.history && o.leaf.historyIndex === r.historyIndex, clean: !o.session.dirty,
    originalControls: o.view.previewEl === r.nodes.root && r.nodes.section.parentElement === r.nodes.root && r.nodes.heading.parentElement === r.nodes.section
      && r.nodes.heading === r.nodes.section.querySelector(":scope > h1") && r.nodes.heading.dataset.sourceLine === "0" && r.nodes.control.parentElement === r.nodes.heading
      && r.nodes.control === r.nodes.heading.querySelector(".reading-fold-toggle") && r.nodes.control.dataset.readingFoldToggle === "0" && r.nodes.glyph === r.nodes.control.querySelector("svg") };
}

function readingPoint() {
  const o = globalThis.__editorPresentation.owners.mixed, control = o.view.previewEl.querySelector(".reading-fold-toggle");
  if (!globalThis.__editorPresentation.reading.current()) throw Error("The Reading owner changed before pointer input");
  control.scrollIntoView({ block: "nearest" }); const rect = control.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2, hit = document.elementFromPoint(x, y);
  if (!(rect.width > 0 && rect.height > 0 && (hit === control || control.contains(hit)))) throw Error("The original Reading fold button must be pointer reachable");
  return { x, y };
}

function readingCustom(enabled) {
  const p = globalThis.__editorPresentation, root = p.owners.mixed.view.previewEl;
  if (!p.reading.current()) throw Error("The Reading owner changed before custom presentation");
  const content = p.reading.content;
  if (enabled) { root.style.setProperty("--font-text", "monospace"); root.style.setProperty("--font-text-size", "18px"); root.style.setProperty("--p-spacing", "22px"); root.style.setProperty("--h1-line-height", "1.4"); content.style.setProperty("--file-line-width", "520px"); content.style.setProperty("--file-margins-x", "40px"); }
  else { if (p.reading.style === null) root.removeAttribute("style"); else root.setAttribute("style", p.reading.style); if (p.reading.contentStyle === null) content.removeAttribute("style"); else content.setAttribute("style", p.reading.contentStyle); }
}

function readingKeyboardStart() {
  const p = globalThis.__editorPresentation, r = p.reading, button = r.nodes.control, document = button.ownerDocument;
  if (!r.current() || document.activeElement !== button || !button.matches(":focus-visible")) throw Error("The original Reading button must have real keyboard focus before Enter");
  r.keyAbort?.abort(); r.keyAbort = new document.defaultView.AbortController(); r.keys = [];
  for (const type of ["keydown", "keypress", "click", "keyup"]) document.addEventListener(type, event => {
    const entry = { type, trusted: event.isTrusted, key: event.key, sameButton: event.target === button, expanded: button.getAttribute("aria-expanded") };
    r.keys.push(entry); queueMicrotask(() => { entry.finalDefaultPrevented = event.defaultPrevented; });
  }, { capture: true, signal: r.keyAbort.signal });
}

async function readingOutline() {
  const p = globalThis.__editorPresentation, o = p.owners.mixed;
  if (!p.reading.current()) throw Error("The Reading owner changed before opening Outline");
  const leaf = app.workspace.getLeaf("tab"); p.owned.push(leaf); p.reading.outline = leaf;
  await leaf.setViewState({ type: "outline", state: { file: o.file.path, followActiveFile: false } });
  const view = leaf.view;
  if (!p.reading.current() || app.workspace.getLeafById(leaf.id) !== leaf || !view.isLoaded || view.getViewType() !== "outline" || view.file !== o.file || view.getState().file !== o.file.path) throw Error("The owned Outline or Reading note changed while opening");
  p.reading.outlineView = view; app.workspace.setActiveLeaf(leaf);
  return leaf.id;
}

function endReading() {
  const p = globalThis.__editorPresentation; if (!p?.reading) return;
  p.reading.keyAbort?.abort();
  if (!p.reading.current()) throw Error("The Reading owner changed; unrelated views and styles were not restored");
  const o = p.owners.mixed, root = o.view.previewEl;
  if (p.reading.style === null) root.removeAttribute("style"); else root.setAttribute("style", p.reading.style);
  if (p.reading.contentStyle === null) p.reading.content.removeAttribute("style"); else p.reading.content.setAttribute("style", p.reading.contentStyle);
  app.workspace.setActiveLeaf(o.leaf); o.view.setEditingMode("live-preview"); delete p.reading;
}

/** Called inside the editor-presentation fixture; it never owns another scenario's files. */
export async function checkReadingPresentation(tools, { mixedPath, mixed }) {
  const { directory, evaluate, command, press, wait, report } = tools, evidence = join(fileURLToPath(new URL("../", import.meta.url)), ".runtime", "evidence");
  const host = await evaluate('document.body.classList.contains("is-browser")?"web":"desktop"'), captures = [], pass = text => { report.checks.push(text); console.log("PASS " + text); };
  const expected = "Plain heading Heading strong Heading emphasis Heading removed Heading link Heading code";
  const alignedTitle = value => { if (value.title?.visible) { assert.ok(Math.abs(value.title.textX - value.title.bodyX) <= .5, "Reading title and body share their text inset"); assert.ok(Math.abs(value.title.contentWidth - value.title.bodyWidth) <= 1, "Reading title and body share their readable width"); } };
  const state = () => evaluate(invoke(inspectReading)), proof = async () => { for (const [key, ok] of Object.entries(await evaluate(invoke(readingProof)))) assert.equal(ok, true, "Reading view-only owner proof: " + key); assert.deepEqual(await readFile(join(directory, mixedPath)), Buffer.from("\ufeff" + mixed)); };
  const capture = async name => { await mkdir(evidence, { recursive: true }); const path = join(evidence, `editor-chrome-reading-${name}-${host}.png`), value = await command("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }), data = Buffer.from(value.data, "base64"); await writeFile(path, data); captures.push({ state: name, path, sha256: createHash("sha256").update(data).digest("hex") }); };
  const enter = async () => {
    await command("Page.bringToFront"); assert.equal((await state()).control.focused, true, "Enter targets the original focused Reading button");
    await command("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, modifiers: 0, text: "\r", unmodifiedText: "\r" });
    await command("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, modifiers: 0 });
  };
  let baseline, custom;
  try {
    await evaluate(invoke(beginReading)); await wait(`Boolean((${inspectReading.toString()})()?.visible)`, "actual main Reading presentation"); await command("Input.dispatchMouseEvent", { type: "mouseMoved", x: 4, y: 4 });
    await evaluate(invoke(retainReading)); const early = await state();
    report.readingPresentationAttempt = { early, captures };
    await wait(`(()=>{const s=(${inspectReading.toString()})();return s?.mode==="preview"&&s.attachments.every(e=>e.disabled&&e.name&&e.icons===1&&e.width<=26)&&s.autosave.state==="paused"})()`, "Reading footer follows the acknowledged mode after the normal chrome debounce");
    baseline = await state(); report.readingPresentationAttempt.settled = baseline;
    alignedTitle(baseline);
    assert.equal(baseline.mode, "preview"); assert.equal(baseline.font, baseline.paragraphFont); assert.equal(baseline.size, 16); assert.equal(baseline.lineHeight, 24);
    assert.equal(baseline.paragraphTop, 16); assert.equal(baseline.paragraphBottom, 16); assert.equal(baseline.headingTop, 0); assert.ok(Math.abs(baseline.headingLineHeight / baseline.headingSize - 1.2) < .01);
    assert.equal(baseline.control.canonical, true); assert.equal(baseline.control.count, 1); assert.equal(baseline.control.position, "absolute"); assert.ok(baseline.control.rect.x < baseline.control.headingX); assert.equal(baseline.control.expanded, "true");
    for (const key of ["sameHeading", "sameControl", "sameGlyph"]) assert.equal(baseline.control[key], true, key); assert.equal(baseline.control.sourceLine, "0"); assert.equal(baseline.control.mappedLine, "0");
    assert.equal(baseline.paragraphHidden, false); assert.equal(baseline.paragraphVisible, true); assert.equal(baseline.control.rotation, 0);
    if (await evaluate('matchMedia("(hover:hover) and (pointer:fine)").matches')) assert.equal(baseline.control.opacity, "0");
    assert.equal(baseline.labels[0].text, expected); assert.equal(baseline.labels[0].line, 0); assert.equal(baseline.rawHeading, mixed.split("\r\n")[0].slice(2));
    assert.ok(baseline.attachments.every(e => e.disabled && e.name && e.icons === 1 && e.width <= 26)); assert.equal(baseline.autosave.state, "paused"); assert.match(baseline.autosave.text, /paused/); assert.ok(baseline.autosave.labelWidth > 1); await proof(); await capture("default");
    await evaluate(invoke(readingCustom, true)); custom = await state(); alignedTitle(custom); assert.equal(custom.font, "monospace"); assert.equal(custom.paragraphFont, "monospace"); assert.equal(custom.size, 18); assert.equal(custom.paragraphTop, 22); assert.equal(custom.paragraphBottom, 22); assert.ok(Math.abs(custom.headingLineHeight / custom.headingSize - 1.4) < .01); await proof(); await capture("custom-typography"); await evaluate(invoke(readingCustom, false));
    pass("Main Reading aligns the separate title with its body at default and custom readable widths, uses reference paragraph/heading spacing and line-height, respects scoped typography variables, and shows a canonical gutter chevron while preserving exact source/session/history and physical BOM/CRLF bytes.");

    const point = await evaluate(invoke(readingPoint)); await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...point }); await wait(`(${inspectReading.toString()})()?.control.opacity==="1"`, "Reading heading control revealed on hover"); await capture("hover-chevron");
    await evaluate('globalThis.__editorPresentation.owners.mixed.view.previewEl.querySelector(".reading-fold-toggle").focus()'); await press("Tab", "Tab", 9); await press("Tab", "Tab", 9, 8);
    await wait(`(${inspectReading.toString()})()?.control.focusVisible&&(${inspectReading.toString()})()?.control.focused`, "trusted keyboard focus returns to the real Reading fold button");
    await evaluate(invoke(readingKeyboardStart));
    await enter(); await wait(`(()=>{const s=(${inspectReading.toString()})();return s?.control.expanded==="false"&&s.paragraphHidden&&!s.paragraphVisible&&Math.abs(s.control.rotation)===90})()`, "keyboard collapses the original Reading heading, body and chevron"); await proof(); await capture("collapsed-chevron");
    await enter(); await wait(`(()=>{const s=(${inspectReading.toString()})();return s?.control.expanded==="true"&&!s.paragraphHidden&&s.paragraphVisible&&s.control.rotation===0})()`, "keyboard expands the same Reading heading, body and chevron"); await proof();
    const keys = await evaluate('globalThis.__editorPresentation.reading.keys'); assert.deepEqual(keys.map(e => e.type), ["keydown", "keypress", "click", "keyup", "keydown", "keypress", "click", "keyup"]); assert.ok(keys.every(e => e.trusted && e.sameButton), "Complete trusted native Enter input and activation reach the original mapped button");
    pass("Reading heading controls remain reachable on hover and keyboard focus; trusted Enter collapses/expands the original mapped heading without changing the source, caret, saved owner, Undo or note bytes.");

    const id = await evaluate(invoke(readingOutline)); await wait(`app.workspace.getLeafById(${JSON.stringify(id)})?.view.contentEl.querySelector(".outline-heading")?.textContent===${JSON.stringify(expected)}`, "actual dockable Outline displays the same plain heading label");
    const outline = await evaluate(`(()=>{const v=app.workspace.getLeafById(${JSON.stringify(id)}).view,e=v.contentEl.querySelector(".outline-heading");return{file:v.file.path,label:e.textContent,line:Number(e.dataset.outlineLine),html:e.innerHTML}})()`);
    assert.equal(outline.file, mixedPath); assert.equal(outline.label, expected); assert.equal(outline.line, 0); assert.equal(outline.html, expected); await proof(); await capture("outline-labels");
    pass("Legacy and dockable Outline display plain formatted-heading labels while raw HeadingCache text, source line, editor ownership, note bytes and navigation history remain intact.");
    report.readingPresentation = { host, baseline, custom, outline, keys, captures, sourceMappedControls: true, exactSourceAndHistory: true };
  } catch (error) {
    report.readingPresentationFailure = { message: String(error?.stack ?? error), baseline, custom, captures, keys: await evaluate('globalThis.__editorPresentation?.reading?.keys').catch(() => null), actual: await state().catch(issue => ({ unavailable: String(issue) })) };
    throw error;
  } finally { await evaluate(invoke(endReading)); }
}
