import assert from "node:assert/strict";
import { readFile, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";

const q = JSON.stringify;
const invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
export const CODE_CONTROLS_PATH = "Code controls.md";
export const CODE_CONTROLS_SOURCE = ["# Code controls", "", "```js extra", 'const café = "<tag> **literal**";', "console.log(café);", "", "```", "", "After the block.", "", "~~~", "Unclosed source stays literal."].join("\r\n");
const READING_COPY = 'const café = "<tag> **literal**";\nconsole.log(café);\n';
const LIVE_COPY = READING_COPY.slice(0, -1);

async function beginRibbon() {
  if (globalThis.__ribbonAcceptance || !app.ribbon.ready || app.changingVault || app.core.busy) throw Error("Ribbon acceptance needs its idle original owner");
  const document = await app.configuration.read("vault-dotnet-ribbon"), id = "background-ribbon-probe:Background ribbon probe";
  if (app.ribbon.items.some(item => item.id === id)) throw Error("Ribbon probe already registered");
  const p = globalThis.__ribbonAcceptance = { app, root: app.vault.rootPath, ribbon: app.ribbon, document, id, calls: 0,
    originals: app.ribbon.items.map(item => ({ id: item.id, element: item.buttonEl, parent: item.buttonEl.parentElement })) };
  p.current = () => app === p.app && app.vault.rootPath === p.root && app.ribbon === p.ribbon && !app.changingVault;
  const saved = structuredClone(document.data), left = saved["left-ribbon"] ?? {}, hidden = { ...(left.hiddenItems ?? {}) };
  for (const item of app.ribbon.items) hidden[item.id] = item.hidden;
  hidden[id] = true; hidden["missing-plugin:Unknown retained action"] = true; hidden["opaque-placeholder"] = { future: "retained" };
  saved.futureRibbon = { keep: [true, "opaque", 17] }; saved["left-ribbon"] = { ...left, futurePanel: { keep: true }, hiddenItems: hidden };
  await app.configuration.write(document, saved); await app.ribbon.restore(); app.ribbon.finishInitialRegistration();
  const { Plugin } = app.plugins.require("obsidian");
  p.plugin = new (class extends Plugin { onload() {
    this.addRibbonIcon("lucide-file", "Background ribbon earlier action", () => {});
    this.addRibbonIcon("lucide-folder", "Background ribbon middle action", () => {});
    p.button = this.addRibbonIcon("lucide-sticky-note", "Background ribbon probe", () => { p.calls++; });
  } })(app,
    { id: "background-ribbon-probe", name: "Background ribbon probe", version: "1.0.0", minAppVersion: "1.0.0", description: "Bounded in-memory ribbon acceptance" });
  await p.plugin.load();
  return { id, count: app.ribbon.items.length, lateVisible: app.ribbon.items.at(-1)?.id === id && !app.ribbon.items.at(-1).hidden,
    sameControls: p.originals.every(item => app.ribbon.items.find(next => next.id === item.id)?.buttonEl === item.element && item.element.parentElement === item.parent) };
}
function ribbonProof() {
  const p = globalThis.__ribbonAcceptance;
  if (!p?.current()) throw Error("Ribbon acceptance lost its original owner");
  return { items: app.ribbon.items.map(item => ({ id: item.id, title: item.title, hidden: item.hidden, order: Number(item.buttonEl.style.order), displayed: item.buttonEl.checkVisibility() })), calls: p.calls,
    sameControls: p.originals.every(item => app.ribbon.items.find(next => next.id === item.id)?.buttonEl === item.element && item.element.parentElement === item.parent),
    error: app.ribbon.error, probeConnected: p.button.isConnected, probeHidden: p.button.hidden };
}
async function finishRibbon(logicalRestore) {
  const p = globalThis.__ribbonAcceptance; if (!p) return null;
  if (!p.current()) throw Error("Ribbon cleanup refuses a replaced owner");
  app.ribbon.close(); if (p.plugin.isLoaded) await p.plugin.unload(); await app.ribbon.whenIdle();
  if (logicalRestore) { const current = await app.configuration.read("vault-dotnet-ribbon"); await app.configuration.write(current, p.document.data); }
  return { originalData: p.document.data, probeRemoved: !p.button.isConnected && !app.ribbon.items.some(item => item.id.startsWith("background-ribbon-probe:")),
    sameControls: p.originals.every(item => app.ribbon.items.find(next => next.id === item.id)?.buttonEl === item.element && item.element.parentElement === item.parent) };
}
export async function checkRibbonActions(tools) {
  const { evaluate, click, press, command, wait, capture, report } = tools;
  const directory = tools.directory, configPath = directory && join(directory, ".obsidian", "vault-dotnet-ribbon.json"), workspacePath = directory && join(directory, ".obsidian", "workspace.json");
  const optional = path => readFile(path).catch(error => { if (error.code !== "ENOENT") throw error; return null; });
  const original = configPath ? await optional(configPath) : null, workspace = workspacePath ? await optional(workspacePath) : null;
  const detail = report.ribbonActions = { status: "running", physicalDesktopInput: false, checks: [] };
  const pass = text => { detail.checks.push(text); report.checks.push(text); console.log("PASS " + text); };
  let started = false;
  try {
    const begun = await evaluate(invoke(beginRibbon)); started = true; detail.begun = begun;
    assert.equal(begun.lateVisible, true); assert.equal(begun.sameControls, true);
    const action = `.workspace-ribbon [data-ribbon-id=${q(begun.id)}]`, row = `.ribbon-settings-modal [data-ribbon-id=${q(begun.id)}]`;
    const context = async selector => {
      const point = await evaluate(`(()=>{const n=document.querySelector(${q(selector)});n.scrollIntoView({block:'center'});const r=n.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await command("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "right", clickCount: 1 });
      await command("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "right", clickCount: 1 });
      await wait(`Boolean(document.querySelector(${q('.menu [data-menu-title="Manage ribbon"]')}))`, "actual ribbon context menu");
    };
    await click(action); assert.equal((await evaluate(invoke(ribbonProof))).calls, 1);
    await context(action);
    assert.equal(await evaluate(`document.querySelector(${q('.menu [data-menu-title="Background ribbon probe"]')}).getAttribute("aria-checked")`), "true");
    await click('.menu [data-menu-title="Background ribbon probe"]');
    await wait('app.ribbon.items.find(item=>item.id===__ribbonAcceptance.id)?.hidden===true', "checked ribbon menu hides its actual action");
    assert.equal((await evaluate(invoke(ribbonProof))).probeHidden, true);
    pass("The original ribbon controls and callbacks survive registration; a genuinely late plugin action appends visible, and its checked context-menu action hides it.");
    const first = await evaluate('app.ribbon.items.find(item=>!item.hidden).id');
    await context(`.workspace-ribbon [data-ribbon-id=${q(first)}]`); await click('.menu [data-menu-title="Manage ribbon"]');
    await wait('Boolean(document.querySelector(".ribbon-settings-modal"))', "real Manage ribbon modal");
    assert.equal(await evaluate(`document.querySelector(${q(row+' [data-ribbon-control="visibility"]')}).getAttribute('aria-label')`), "Show Background ribbon probe");
    await click(row+' [data-ribbon-control="visibility"]'); await wait('!app.ribbon.items.find(item=>item.id===__ribbonAcceptance.id).hidden', "additional item restored");
    const before = (await evaluate(invoke(ribbonProof))).items.filter(item => !item.hidden).map(item => item.id);
    await click(row+' [data-ribbon-control="up"]');
    await wait('app.ribbon.items.filter(item=>!item.hidden).at(-2)?.id===__ribbonAcceptance.id', "actual manager move button persists order");
    await evaluate(`document.querySelector(${q(row+' [data-ribbon-control="drag"]')}).focus()`); await press("ArrowUp", "ArrowUp", 38, 1);
    await wait('app.ribbon.items.filter(item=>!item.hidden).at(-3)?.id===__ribbonAcceptance.id', "keyboard ribbon reorder");
    detail.afterKeyboard = await evaluate(invoke(ribbonProof)); assert.equal(detail.afterKeyboard.sameControls, true);
    assert.ok(before.length >= 3);
    if (capture) await capture("ribbon-manager");
    const saved = await evaluate('app.configuration.read("vault-dotnet-ribbon").then(document=>document.data)');
    assert.deepEqual(saved.futureRibbon, { keep: [true, "opaque", 17] }); assert.deepEqual(saved["left-ribbon"].futurePanel, { keep: true });
    assert.equal(saved["left-ribbon"].hiddenItems["missing-plugin:Unknown retained action"], true);
    assert.deepEqual(saved["left-ribbon"].hiddenItems["opaque-placeholder"], { future: "retained" });
    assert.equal(saved["left-ribbon"].hiddenItems[begun.id], false);
    await press("Escape", "Escape", 27); await wait('!document.querySelector(".ribbon-settings-modal")', "owned manager closed");
    const order = (await evaluate(invoke(ribbonProof))).items.map(item => item.id);
    await evaluate('app.ribbon.restore().then(()=>{app.ribbon.finishInitialRegistration();return true})');
    assert.deepEqual((await evaluate(invoke(ribbonProof))).items.map(item => item.id), order);
    pass("Manage ribbon restores Additional items and persists pointer-button/keyboard reordering through the real versioned configuration service, retaining opaque metadata and the original DOM owners after reload.");
  } finally {
    if (started || await evaluate('Boolean(globalThis.__ribbonAcceptance)')) {
      detail.cleanup = await evaluate(invoke(finishRibbon, !configPath));
      if (configPath) { if (original) await writeFile(configPath, original); else await unlink(configPath).catch(error => { if (error.code !== "ENOENT") throw error; }); }
      await evaluate('app.ribbon.restore().then(()=>{app.ribbon.finishInitialRegistration();return true})');
      assert.equal(detail.cleanup.probeRemoved, true); assert.equal(detail.cleanup.sameControls, true);
      if (configPath) { assert.deepEqual(await optional(configPath), original); assert.deepEqual(await optional(workspacePath), workspace); }
      await evaluate('delete globalThis.__ribbonAcceptance;true');
    }
  }
  pass("Ribbon cleanup unloads only its fixture plugin, restores the original configuration, and leaves original workspace bytes and controls intact.");
  detail.status = "passed";
}

async function beginCode(path, expected, readingCopy, liveCopy) {
  if (globalThis.__codeControlAcceptance || app.changingVault || app.core.busy || app.workspace.hasUnsavedChanges) throw Error("Code controls require an idle clean owner");
  const file = app.vault.getFileByPath(path), workspace = app.workspace, clipboard = navigator.clipboard;
  if (!file || !clipboard || typeof clipboard.writeText !== "function") throw Error("Missing owned code fixture or clipboard writer boundary");
  const p = globalThis.__codeControlAcceptance = { app, root: app.vault.rootPath, workspace, previous: workspace.activeLeaf, layout: JSON.stringify(workspace.getLayout()),
    recent: workspace.recentFiles.serialize(), lastFile: workspace.lastFile, clipboard, descriptor: Object.getOwnPropertyDescriptor(clipboard, "writeText"), writes: [], attempts: 0, mode: "success", events: [] };
  p.abort = new AbortController(); document.addEventListener("click", event => { if (event.target instanceof Element && event.target.closest(".copy-code-button,.code-block-flair")) p.events.push({ trusted: event.isTrusted, type: event.target.closest(".copy-code-button,.code-block-flair").className }); }, { capture: true, signal: p.abort.signal });
  p.writer = value => {
    if (++p.attempts > 4 || typeof value !== "string" || value.length > 4096 || value !== readingCopy && value !== liveCopy) throw Error("Clipboard fixture refused an unexpected payload or call");
    p.writes.push(value); if (p.mode === "reject") return Promise.reject(Error("Bounded clipboard fixture rejection"));
    if (p.mode === "defer") return new Promise(resolve => { p.release = resolve; }); return Promise.resolve();
  };
  Object.defineProperty(clipboard, "writeText", { configurable: true, value: p.writer });
  p.leaf = workspace.getLeaf("tab"); await p.leaf.openFile(file); p.view = p.leaf.view; p.editor = p.view.editor; p.cm = p.editor.cm;
  if (p.editor.getValue() !== expected) throw Error("Actual code fixture source differs");
  p.view.setEditingMode("preview", false);
  const commands = app.plugins.modules["@codemirror/commands"];
  Object.assign(p, { doc: p.cm.state.doc, session: p.view.session, saved: p.view.session.document, text: p.editor.getValue(), undo: commands.undoDepth(p.cm.state), redo: commands.redoDepth(p.cm.state) });
  p.proof = () => ({ root: app === p.app && app.vault.rootPath === p.root, leaf: workspace.getLeafById(p.leaf.id) === p.leaf && p.leaf.view === p.view,
    editor: p.view.editor === p.editor && p.editor.cm === p.cm, document: p.cm.state.doc === p.doc, session: p.view.session === p.session && p.session.document === p.saved,
    source: p.editor.getValue() === p.text && p.session.text === p.text, clean: !p.session.dirty, history: commands.undoDepth(p.cm.state) === p.undo && commands.redoDepth(p.cm.state) === p.redo,
    writer: navigator.clipboard === clipboard && clipboard.writeText === p.writer && p.attempts <= 4 });
  return { leafId: p.leaf.id, readOnly: app.vault.readOnly, mode: p.view.getEditingMode(), physicalClipboardTested: false };
}
function codeState() {
  const p = globalThis.__codeControlAcceptance; if (!p || !Object.values(p.proof()).every(Boolean)) throw Error("Code controls lost their source or fixture writer owner");
  const pre = [...p.view.previewEl.querySelectorAll("pre")].find(node => node.querySelector("code")?.textContent.startsWith("const café")), button = pre?.querySelector("button.copy-code-button"), flair = p.cm.dom.querySelector(".code-block-flair");
  const line = flair?.closest(".cm-line"), end = p.cm.dom.querySelector(".HyperMD-codeblock-end");
  return { proof: p.proof(), writes: [...p.writes], events: [...p.events], mode: p.view.getEditingMode(), source: p.editor.getValue(),
    focused: p.cm.hasFocus, selectedFence: p.cm.state.selection.ranges.some(range => range.from <= p.cm.state.doc.line(7).to && range.to >= p.cm.state.doc.line(3).from),
    reading: button && { tag: button.tagName, label: button.getAttribute("aria-label"), state: button.dataset.copyState, text: pre.querySelector("code").textContent,
      badge: pre.querySelector(".code-block-flair") !== null, display: getComputedStyle(button).display, check: !!button.querySelector(".lucide-check") },
    live: flair && { tag: flair.tagName, text: flair.textContent, title: flair.title, tabIndex: flair.getAttribute("tabindex"), count: p.cm.dom.querySelectorAll(".code-block-flair").length,
      opening: line.textContent, openingHeight: line.getBoundingClientRect().height, closing: end?.textContent, closingHeight: end?.getBoundingClientRect().height },
    notices: [...document.querySelectorAll(".notice")].map(node => node.textContent) };
}
async function finishCode() {
  const p = globalThis.__codeControlAcceptance; if (!p) return null;
  if (app !== p.app || app.vault.rootPath !== p.root || app.workspace !== p.workspace) throw Error("Code cleanup refuses a changed owner");
  const proof = p.proof(); p.release?.(); p.abort.abort();
  if (p.clipboard.writeText !== p.writer) throw Error("Clipboard fixture writer was replaced by another owner");
  if (p.descriptor) Object.defineProperty(p.clipboard, "writeText", p.descriptor); else delete p.clipboard.writeText;
  await p.workspace.closeLeaf(p.leaf); if (p.previous && p.workspace.getLeafById(p.previous.id) === p.previous) p.workspace.setActiveLeaf(p.previous, { focus: false });
  p.workspace.recentFiles.load(p.recent); p.workspace.lastFile = p.lastFile; await p.workspace.flushLayout();
  const result = { proof, sameLayout: JSON.stringify(p.workspace.getLayout()) === p.layout, writerRestored: Object.getOwnPropertyDescriptor(p.clipboard, "writeText")?.value === p.descriptor?.value,
    events: p.events, writes: p.writes }; delete globalThis.__codeControlAcceptance; return result;
}
export async function checkCodeControls(tools) {
  const { report, evaluate, command, click, press, wait, capture, directory } = tools;
  const detail = report.codeControls = { status: "running", physicalClipboardTested: false, checks: [] }, pass = text => { detail.checks.push(text); report.checks.push(text); console.log("PASS " + text); };
  if (directory) { await writeFile(join(directory, CODE_CONTROLS_PATH), Buffer.from("\ufeff" + CODE_CONTROLS_SOURCE), { flag: "wx" }); await evaluate("app.vault.refresh()"); }
  const original = directory && await readFile(join(directory, CODE_CONTROLS_PATH));
  let started = false;
  try {
    detail.begun = await evaluate(invoke(beginCode, CODE_CONTROLS_PATH, CODE_CONTROLS_SOURCE, READING_COPY, LIVE_COPY)); started = true;
    await wait('Boolean(__codeControlAcceptance.view.previewEl.querySelector("button.copy-code-button"))', "actual Reading code control");
    const leafSelector = '.workspace-leaf[data-leaf-id=' + q(detail.begun.leafId) + ']';
    const readingSelector = leafSelector + ' .markdown-preview-view pre:first-of-type > button.copy-code-button';
    const prePoint = await evaluate('(()=>{const n=__codeControlAcceptance.view.previewEl.querySelector("pre");n.scrollIntoView({block:"center"});const r=n.getBoundingClientRect();return{x:r.x+24,y:r.y+r.height/2}})()');
    await command("Input.dispatchMouseEvent", { type: "mouseMoved", ...prePoint });
    await click(readingSelector); await wait('__codeControlAcceptance.writes.length===1&&__codeControlAcceptance.view.previewEl.querySelector(".is-copied")', "Reading acknowledged copy");
    detail.reading = await evaluate(invoke(codeState)); assert.deepEqual(detail.reading.writes, [READING_COPY]); assert.equal(detail.reading.reading.badge, false); assert.equal(detail.reading.reading.check, true);
    if (capture) await capture("code-copy-reading");
    await wait('__codeControlAcceptance.view.previewEl.querySelector(".copy-code-button").dataset.copyState==="idle"', "Reading check clears after its feedback interval");
    await evaluate('__codeControlAcceptance.mode="reject"'); await click(readingSelector);
    await wait('__codeControlAcceptance.view.previewEl.querySelector(".copy-code-button").dataset.copyState==="error"', "bounded writer error produces local copy feedback");
    pass("Reading mounts the original hover copy button without a language badge; its bounded writer receives exact Unicode/code text, shows the check briefly and handles rejection without changing source.");
    await evaluate('__codeControlAcceptance.mode="defer"'); await click(readingSelector);
    await wait('Boolean(__codeControlAcceptance.release)', "pending owned copy fixture");
    await evaluate('(()=>{const p=__codeControlAcceptance;p.view.setEditingMode("source",false);p.release();p.mode="success";return true})()');
    assert.equal(await evaluate('__codeControlAcceptance.cm.dom.querySelectorAll(".code-block-flair").length'), 0);
    await evaluate('(()=>{const p=__codeControlAcceptance;p.editor.setCursor(p.editor.lastLine(),0);p.view.setEditingMode("live-preview",false);document.querySelector("#open-settings").focus();return true})()');
    await wait('__codeControlAcceptance.cm.dom.querySelectorAll(".code-block-flair").length===1', "only the completed inactive fence has flair");
    detail.live = await evaluate(invoke(codeState)); assert.equal(detail.live.live.tag, "SPAN"); assert.equal(detail.live.live.text, "JavaScript"); assert.equal(detail.live.live.tabIndex, null);
    assert.equal(detail.live.live.opening.includes("```"), false); assert.equal(detail.live.live.closing.includes("```"), false); assert.ok(detail.live.live.openingHeight > 0); assert.ok(detail.live.live.closingHeight > 0);
    const liveSelector = leafSelector + ' .markdown-source-view .code-block-flair';
    await click(liveSelector); await wait('__codeControlAcceptance.writes.length===4', "Live Preview copy reaches the bounded writer");
    detail.liveCopied = await evaluate(invoke(codeState)); assert.equal(detail.liveCopied.writes.at(-1), LIVE_COPY);
    assert.ok(detail.liveCopied.notices.includes("Copied to your clipboard"));
    if (!detail.liveCopied.live) { assert.equal(detail.liveCopied.focused, true); assert.equal(detail.liveCopied.selectedFence, true); }
    await evaluate('document.querySelector("#open-settings").focus()');
    await wait('Boolean(__codeControlAcceptance.cm.dom.querySelector(".code-block-flair"))', "copy click's focused marker state returns to flair on blur");
    detail.afterCopyBlur = await evaluate(invoke(codeState)); assert.equal(detail.afterCopyBlur.live.text, "JavaScript");
    if (capture) await capture("code-copy-live-preview");
    pass("Live Preview uses the original plain language flair and copy notice, preserves fence line heights, applies its exact trailing-LF copy rule, and leaves unclosed fences literal; Source mode adds no control.");
    const codePoint = await evaluate('(()=>{const p=__codeControlAcceptance,n=[...p.cm.dom.querySelectorAll(".cm-line")].find(n=>n.textContent.startsWith("const café"));const r=n.getBoundingClientRect();return{x:r.x+40,y:r.y+r.height/2}})()');
    await command("Input.dispatchMouseEvent", { type: "mousePressed", ...codePoint, button: "left", clickCount: 1 });
    await command("Input.dispatchMouseEvent", { type: "mouseReleased", ...codePoint, button: "left", clickCount: 1 });
    await wait('__codeControlAcceptance.cm.hasFocus&&!__codeControlAcceptance.cm.dom.querySelector(".code-block-flair")', "focused selection exposes its actual code fence");
    assert.ok(await evaluate('__codeControlAcceptance.cm.dom.querySelector(".HyperMD-codeblock-begin").textContent.includes("```js extra")'));
    if (detail.begun.readOnly) {
      await command("Input.dispatchKeyEvent", { type: "keyDown", key: "x", code: "KeyX", windowsVirtualKeyCode: 88, nativeVirtualKeyCode: 88, text: "x", unmodifiedText: "x" });
      await command("Input.dispatchKeyEvent", { type: "keyUp", key: "x", code: "KeyX", windowsVirtualKeyCode: 88, nativeVirtualKeyCode: 88 });
      detail.readOnlyTyping = await evaluate(invoke(codeState)); assert.equal(detail.readOnlyTyping.source, CODE_CONTROLS_SOURCE);
      assert.ok(Object.values(detail.readOnlyTyping.proof).every(Boolean));
    }
    await evaluate('document.querySelector("#open-settings").focus()');
    await wait('Boolean(__codeControlAcceptance.cm.dom.querySelector(".code-block-flair"))', "inactive stored caret no longer exposes the fence");
    detail.final = await evaluate(invoke(codeState)); assert.ok(detail.final.events.length >= 4); assert.ok(detail.final.events.every(event => event.trusted));
    pass("Trusted renderer clicks reveal literal markers for the focused block and restore flair on blur without changing the CRLF document, saved session, Undo/Redo or clipboard ownership.");
  } finally {
    if (started || await evaluate('Boolean(globalThis.__codeControlAcceptance)')) { detail.cleanup = await evaluate(invoke(finishCode)); assert.ok(Object.values(detail.cleanup.proof).every(Boolean)); assert.equal(detail.cleanup.sameLayout, true); assert.equal(detail.cleanup.writerRestored, true); }
    if (directory) assert.deepEqual(await readFile(join(directory, CODE_CONTROLS_PATH)), original);
  }
  detail.status = "passed";
}
