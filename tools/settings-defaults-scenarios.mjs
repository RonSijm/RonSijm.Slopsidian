import assert from "node:assert/strict";
import * as nodeFs from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { join } from "node:path";
import { expectErrors } from "./error-log-audit.mjs";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const setting = key => `[data-settings-shell] [data-setting-key=${q(key)}]`;

function readAccentGeometry() {
  const fields = document.querySelectorAll('[data-settings-shell] [data-setting-key="accentColor"] input[type="color"][data-accent-color]');
  const input = fields[0];
  if (fields.length !== 1 || !input?.isConnected || input.ownerDocument !== document || input.disabled) throw Error("Lost actual owned Accent color field");
  const style = getComputedStyle(input), rect = input.getBoundingClientRect();
  const padding = [style.paddingTop, style.paddingRight, style.paddingBottom, style.paddingLeft];
  const border = [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth];
  return { value: input.value, dpr: devicePixelRatio, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    appearance: style.getPropertyValue("-webkit-appearance") || style.appearance, padding, border,
    clientWidth: input.clientWidth, clientHeight: input.clientHeight,
    usableWidth: input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
    usableHeight: input.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) };
}

function assertAccentGeometry(value, label) {
  const tolerance = 1 / Math.max(1, value.dpr) + .01;
  assert.ok(Math.abs(value.rect.width - 26) <= tolerance, label + " actual native outer width26: " + JSON.stringify(value));
  assert.ok(Math.abs(value.rect.height - 22) <= tolerance, label + " actual native outer height22: " + JSON.stringify(value));
  assert.equal(value.appearance, "none", label + " native appearance reset");
  assert.ok(value.padding.every(part => parseFloat(part) === 0), label + " no text-input padding: " + JSON.stringify(value));
  assert.ok(value.border.every(part => parseFloat(part) === 0), label + " no text-input border: " + JSON.stringify(value));
  assert.ok(value.usableWidth > 0 && value.usableHeight > 0, label + " usable color area: " + JSON.stringify(value));
}

async function beginDefaults(fixture) {
  if (globalThis.__settingsDefaults || app.vault.readOnly || app.changingVault || app.settingsController.isOpen || app.workspace.isChangingFiles || app.workspace.isChangingLayout) throw Error("Settings defaults require an idle writable original owner with Settings closed");
  const workspace = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  if ([...workspace.sessions.values()].some(s => s.dirty || s.isSaving || s.isReloading)) throw Error("Settings defaults require saved source owners");
  const existing = workspace.leaves().map(leaf => {
    const view = leaf.view, editor = view.editor, cm = editor?.cm, session = view.session;
    return { leaf, view, editor, cm, session, file: view.file, doc: cm?.state.doc, selection: cm?.state.selection, text: editor?.getValue(), saved: session?.document,
      undo: cm && commands.undoDepth(cm.state), redo: cm && commands.redoDepth(cm.state), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex,
      mode: view.getMode?.(), source: view.getState?.().source };
  });
  const p = globalThis.__settingsDefaults = { fixture, app, workspace, vault: app.vault, root: app.vault.rootPath, controller: app.settingsController,
    layout: JSON.stringify(workspace.getLayout()), active: workspace.activeLeaf, lastFile: workspace.lastFile, recent: workspace.recentFiles.serialize(), existing, createdLeaves: [], events: [], configWrites: [], commands, held: null };
  p.current = () => globalThis.__settingsDefaults === p && app === p.app && app.vault === p.vault && app.workspace === p.workspace && app.settingsController === p.controller && app.vault.rootPath === p.root && !app.changingVault;
  p.assertCurrent = () => { if (!p.current()) throw Error("Settings defaults lost the original App/Vault/workspace owner"); };
  p.owners = () => p.existing.every(o => {
    const v = o.leaf.view, e = v.editor;
    return workspace.getLeafById(o.leaf.id) === o.leaf && v === o.view && v.file === o.file && v.session === o.session && e === o.editor
      && (!e || e.cm === o.cm && e.cm.state.doc === o.doc && e.cm.state.selection.eq(o.selection) && e.getValue() === o.text && commands.undoDepth(e.cm.state) === o.undo && commands.redoDepth(e.cm.state) === o.redo)
      && (!o.session || v.session.document === o.saved) && JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex;
  });
  p.sourceBytes = async () => {
    p.assertCurrent(); const values = [];
    for (const file of app.vault.getFiles().filter(f => !f.path.startsWith(fixture.folder + "/")).sort((a, b) => a.path.localeCompare(b.path))) {
      const bytes = await app.vault.adapter.readBinary(file.path); p.assertCurrent();
      values.push({ path: file.path, bytes: bytes.byteLength, sha256: [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(b => b.toString(16).padStart(2, "0")).join("") });
    }
    return values;
  };
  p.observers = [];
  p.observe = doc => {
    if (p.observers.some(o => o.doc === doc)) return;
    const abort = new doc.defaultView.AbortController(); p.observers.push({ doc, abort });
    for (const type of ["mousedown", "mouseup", "click", "keydown", "keyup", "input", "change"]) doc.addEventListener(type, event => {
      const target = event.target, row = target?.closest?.("[data-setting-key]");
      if (!row && !target?.closest?.("[data-settings-shell]")) return;
      p.events.push({ type, key: event.key ?? null, trusted: event.isTrusted, setting: row?.dataset.settingKey ?? null, tag: target?.tagName ?? null, document: doc === document ? "main" : "settings",
        declaredColorBoundary: event.type === "input" && target?.matches?.("[data-accent-color][data-color-boundary]") === true });
    }, { capture: true, signal: abort.signal });
  };
  p.observe(document);
  return { root: p.root, layout: p.layout, sourceBytes: await p.sourceBytes(), existingOwners: existing.length, host: fixture.host };
}

function defaultsProof() {
  const p = __settingsDefaults; p.assertCurrent(); const h = p.held, v = h?.leaf.view, e = v?.editor, m = p.commands;
  return { current: p.current(), existing: p.owners(), held: !h || p.workspace.getLeafById(h.leaf.id) === h.leaf && v === h.view && v.file === h.file && v.session === h.session && e === h.editor
    && e.cm === h.cm && e.cm.state.doc === h.doc && e.cm.state.selection.eq(h.selection) && e.getValue() === h.text && v.session.document === h.saved
    && m.undoDepth(e.cm.state) === h.undo && m.redoDepth(e.cm.state) === h.redo,
    heldMode: v?.getEditingMode(), events: p.events, settingsOpen: p.controller.isOpen, page: p.controller.selectedPage };
}

function rememberDefaultsSource() {
  const p = __settingsDefaults; p.assertCurrent(); const leaf = p.probe, view = leaf.view, editor = view.editor, cm = editor.cm;
  p.held = { leaf, view, editor, cm, file: view.file, session: view.session, doc: cm.state.doc, selection: cm.state.selection, text: editor.getValue(), saved: view.session.document,
    undo: p.commands.undoDepth(cm.state), redo: p.commands.redoDepth(cm.state) };
  return { text: p.held.text, undo: p.held.undo, redo: p.held.redo, mode: view.getEditingMode() };
}

async function freshDefaultsLeaf(state) {
  const p = __settingsDefaults; p.assertCurrent(); const leaf = p.workspace.getLeaf("tab"); p.createdLeaves.push(leaf);
  await leaf.setViewState({ type: "markdown", state: { file: p.fixture.path, ...state } }); p.assertCurrent();
  const value = { mode: leaf.view.getMode(), editingMode: leaf.view.getEditingMode(), source: leaf.view.getState().source, text: leaf.view.editor.getValue() };
  await p.workspace.closeLeaf(leaf); p.assertCurrent(); return value;
}

async function closeDefaults() {
  const p = __settingsDefaults; if (!p) return { absent: true };
  p.observers.forEach(o => o.abort.abort()); p.assertCurrent(); await p.controller.close();
  for (const leaf of [...p.createdLeaves].reverse()) if (p.workspace.getLeafById(leaf.id) === leaf) {
    if (leaf.view.file?.path !== p.fixture.path) throw Error("Settings cleanup refused an unexpected note in its owned tab");
    await p.workspace.closeLeaf(leaf); p.assertCurrent();
  }
  for (const o of p.existing) {
    if (p.workspace.getLeafById(o.leaf.id) !== o.leaf || o.leaf.view !== o.view) throw Error("Settings cleanup lost a prior view owner");
    if (o.mode === "source" || o.mode === "preview") o.view.setEditingMode(o.mode === "preview" ? "preview" : o.source ? "source" : "live-preview", false);
  }
  if (p.active && p.workspace.getLeafById(p.active.id) === p.active) p.workspace.setActiveLeaf(p.active, { focus: false });
  p.workspace.lastFile = p.lastFile; p.workspace.recentFiles.load(p.recent); await p.workspace.flushLayout();
  return { current: p.current(), existing: p.owners(), layout: JSON.stringify(p.workspace.getLayout()) === p.layout, settingsClosed: !p.controller.isOpen,
    createdLeavesClosed: p.createdLeaves.every(l => p.workspace.getLeafById(l.id) !== l), observerAborted: p.observers.every(o => o.abort.signal.aborted) };
}

/** Actual in-page Settings controls. Native color input uses an explicit value boundary; no system picker is opened. */
export async function checkSettingsDefaults(tools) {
  const { evaluate, command, press, wait, capture, report, directory, host = "desktop" } = tools;
  const { readFile, writeFile, mkdir, unlink, rmdir } = tools.files ?? nodeFs;
  assert.ok(directory && ["desktop", "browser"].includes(host));
  const nonce = randomUUID().slice(0, 8), folder = "Settings defaults " + nonce, path = folder + "/Defaults.md", snippet = "Settings-defaults-" + nonce;
  const note = "\ufeff# Settings defaults λ\r\n\r\nKeep source bytes, selection and shared Undo.\r\n", typed = "Settings typed λ";
  const fixture = { folder, path, host }, configPaths = ["app.json", "appearance.json"], originals = new Map(), createdFiles = [], createdDirs = [], observations = {}, checks = [];
  const pass = text => { checks.push(text); if (tools.pass) tools.pass(text); else { report.checks.push(text); console.log("PASS " + text); } };
  const optional = path => readFile(path).catch(error => { if (error.code !== "ENOENT") throw error; return null; });
  const configPath = name => join(directory, ".obsidian", name);
  const owned = relative => join(directory, ...relative.split("/"));
  let baseline, begun = false, stage = "fixture", failure, remote;
  const proof = async () => { const value = await evaluate(invoke(defaultsProof)); for (const key of ["current", "existing", "held"]) assert.equal(value[key], true, "Settings preserve " + key); return value; };
  const settle = async () => { await wait("!app.changingVault&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading)", "Settings source queues settle"); await evaluate("app.saveAll()"); };
  const choose = async (key, value) => {
    const selector = setting(key) + " select", index = await evaluate(`Array.from(document.querySelector(${q(selector)}).options).findIndex(o=>o.value===${q(value)})`);
    assert.ok(index >= 0, "Actual native option " + value);
    // A closed select reached by Tab avoids opening an OS-owned dropdown.
    for (let n = 0; n < 160 && !await evaluate(`document.activeElement===document.querySelector(${q(selector)})`); n++) await press("Tab", "Tab", 9);
    assert.equal(await evaluate(`document.activeElement===document.querySelector(${q(selector)})`), true, "Tab reaches original select");
    await press("Home", "Home", 36); for (let n = 0; n < index; n++) await press("ArrowDown", "ArrowDown", 40);
    await wait(`document.querySelector(${q(selector)})?.value===${q(value)}`, "closed native select updates");
    await wait(`app.configuration.get("app",${q(key)})===${q(key === "livePreview" ? value === "live-preview" : value)}`, "versioned native Editor choice is accepted");
    await proof();
  };
  const pointFor = selector => evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e)throw Error("Missing actual Settings control");e.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});let last=null,stable=0;for(let i=0;i<100;i++){await new Promise(requestAnimationFrame);if(document.querySelector(${q(selector)})!==e||!e.isConnected)throw Error("Settings control was replaced before trusted input");const r=e.getBoundingClientRect(),shape=JSON.stringify([r.left,r.top,r.width,r.height]),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y),ok=e.checkVisibility()&&!e.disabled&&r.width>0&&r.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&(hit===e||e.contains(hit));stable=ok&&shape===last?stable+1:ok?1:0;last=shape;if(stable>=3)return{x,y}}throw Error("Settings control never became stable and unobscured")})()`);
  const click = async selector => { const point = await pointFor(selector); for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, ...point, ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }) }); };
  const open = async page => {
    if (!await evaluate("app.settingsController.isOpen")) await click("#open-settings");
    await wait('__settingsDefaults.current()&&app.settingsController.isOpen&&app.settingsController.hostDocument===document&&app.settingsController.selectedPage!==null&&app.settingsController.containerEl.isConnected&&!app.settingsController.containerEl.inert&&document.querySelector("[data-settings-shell]")===app.settingsController.containerEl', "the actual in-page Settings open has accepted its initial page");
    if (!await evaluate(`app.settingsController.selectedPage===${q(page)}`)) await click(`[data-settings-nav-page=${q(page)}]`);
    await wait(`__settingsDefaults.current()&&app.settingsController.selectedPage===${q(page)}&&document.querySelector(${q(`[data-settings-nav-page=${q(page)}]`)})?.getAttribute("aria-current")==="page"`, "actual accepted Settings page " + page);
  };
  const newDir = async relative => { try { await mkdir(owned(relative)); createdDirs.push(relative); } catch (error) { if (error.code !== "EEXIST") throw error; } };
  const config = async id => evaluate(`app.configuration.read(${q(id)})`);
  const checkUnknown = async () => {
    const data = await config("app"); assert.deepEqual(data.data.settingsDefaultsUnknown, { nonce, keep: [false, { text: "λ" }] });
    const old = JSON.parse((originals.get("app.json") ?? Buffer.from("{}")).toString("utf8").replace(/^\ufeff/, ""));
    for (const [key, value] of Object.entries(old)) if (!["settingsPopoutWindow", "defaultViewMode", "livePreview", "autoConvertHtml"].includes(key)) assert.deepEqual(data.data[key], value, "unrelated app preference " + key);
    observations.configVersions ??= []; observations.configVersions.push(data.version); return data;
  };
  try {
    await settle(); baseline = await evaluate(invoke(beginDefaults, fixture)); begun = true;
    for (const name of configPaths) originals.set(name, await optional(configPath(name)));
    await mkdir(owned(folder)); createdDirs.push(folder); await writeFile(owned(path), note, { flag: "wx" }); createdFiles.push(path);
    await newDir(".obsidian"); await newDir(".obsidian/snippets");
    const snippetPath = ".obsidian/snippets/" + snippet + ".css";
    await writeFile(owned(snippetPath), ':root{--interactive-accent:#185a91;--text-accent:#185a91;--accent-h:180;--accent-s:50%;--accent-l:40%;}\r\n', { flag: "wx" }); createdFiles.push(snippetPath);
    await evaluate(`(async()=>{const p=__settingsDefaults;p.assertCurrent();await app.configuration.update("app",d=>{if(Object.hasOwn(d,"settingsDefaultsUnknown")||Object.hasOwn(d,"settingsDefaultsConcurrent"))throw Error("Settings fixture sentinel already exists");d.settingsPopoutWindow=false;delete d.defaultViewMode;delete d.livePreview;delete d.autoConvertHtml;d.settingsDefaultsUnknown={nonce:${q(nonce)},keep:[false,{text:"λ"}]}});await app.configuration.update("appearance",d=>{d.theme="obsidian";d.cssTheme="";d.enabledCssSnippets=[${q(snippet)}];d.accentColor=""});await app.appearance.restore();await app.vault.refresh();await app.metadataCache.refresh();p.probe=app.workspace.getLeaf("tab");p.createdLeaves.push(p.probe);await p.probe.openFile(app.vault.getFileByPath(${q(path)}));app.workspace.setActiveLeaf(p.probe,{focus:false});})()`);
    await wait(`app.workspace.getActiveFile()?.path===${q(path)}&&__settingsDefaults.probe.view.getEditingMode()==="live-preview"`, "missing native config starts a fresh Editing/Live Preview tab");
    await evaluate("__settingsDefaults.probe.view.editor.focus()"); await press("End", "End", 35, 2);
    await wait("__settingsDefaults.probe.view.editor.cm.hasFocus&&__settingsDefaults.probe.view.editor.cm.state.selection.main.head===__settingsDefaults.probe.view.editor.cm.state.doc.length", "trusted source EOF before edit");
    await command("Input.insertText", { text: typed }); await settle(); observations.source = await evaluate(invoke(rememberDefaultsSource));
    assert.equal(observations.source.text, note.slice(1) + typed); assert.ok(observations.source.undo > 0);

    stage = "native Editor defaults"; await open("editor");
    const initial = await evaluate(`(()=>{const rows=["defaultViewMode","livePreview","autoConvertHtml"].map(k=>document.querySelector('[data-setting-key="'+k+'"]'));return{values:rows.map(e=>e.querySelector('select')?.value??e.querySelector('[role=switch]')?.getAttribute('aria-checked')),names:rows.map(e=>e.querySelector('.setting-item-name')?.textContent)}})()`);
    assert.deepEqual(initial.values, ["source", "live-preview", "true"]); assert.deepEqual(initial.names, ["Default view for new tabs", "Default editing mode", "Convert pasted HTML to Markdown"]);
    await proof(); observations.initial = initial; await capture?.("settings-defaults-editor");
    pass("Actual Editor Settings expose native default view/editing choices and enabled HTML conversion; an absent config starts a new writable Live Preview tab without changing held source/caret/Undo.");

    stage = "fresh and saved view defaults"; await choose("defaultViewMode", "preview");
    let fresh = await evaluate(invoke(freshDefaultsLeaf, {})); assert.equal(fresh.mode, "preview"); assert.equal((await proof()).heldMode, "live-preview");
    observations.freshReading = fresh;
    fresh = await evaluate(invoke(freshDefaultsLeaf, { mode: "source", source: true })); assert.equal(fresh.editingMode, "source");
    observations.savedSource = fresh; await proof(); await checkUnknown();
    pass("Default Reading applies to newly created real Markdown views; an existing edited view retains its mode and explicit saved source/mode flags override the default.");

    stage = "editing default applies in place";
    await evaluate(`(async()=>{const p=__settingsDefaults;p.reading=app.workspace.getLeaf("tab");p.createdLeaves.push(p.reading);await p.reading.setViewState({type:"markdown",state:{file:${q(path)},mode:"preview",source:false}})})()`);
    await choose("livePreview", "source"); assert.equal((await proof()).heldMode, "source");
    assert.equal(await evaluate('__settingsDefaults.reading.view.getMode()'), "preview"); assert.equal(await evaluate('__settingsDefaults.reading.view.getState().source'), true);
    await choose("defaultViewMode", "source"); fresh = await evaluate(invoke(freshDefaultsLeaf, {})); assert.equal(fresh.editingMode, "source"); observations.freshSource = fresh;
    await choose("livePreview", "live-preview"); assert.equal((await proof()).heldMode, "live-preview");
    fresh = await evaluate(invoke(freshDefaultsLeaf, {})); assert.equal(fresh.editingMode, "live-preview"); observations.freshLive = fresh; await checkUnknown();
    pass("Changing Default editing mode updates existing editing views in place while Reading remains Reading; fresh source/live tabs follow the accepted choice and all held documents, selections and Undo are retained.");

    stage = "HTML conversion preference"; const toggle = setting("autoConvertHtml") + " [role=switch]";
    await click(toggle); await wait('app.configuration.get("app","autoConvertHtml")===false', "accepted false HTML conversion"); await proof();
    await click(toggle); await wait('app.configuration.get("app","autoConvertHtml")===true', "accepted true HTML conversion"); await proof(); await checkUnknown();
    pass("The real HTML conversion switch persists true/false through versioned app configuration and preserves unknown preferences; actual paste/drop conversion is covered by the separate input scenario.");

    stage = "awaited public configuration API";
    await evaluate('(async()=>{await app.vault.setConfigAsync("defaultViewMode","preview");await app.vault.setConfigAsync("livePreview",false);await app.vault.setConfigAsync("autoConvertHtml",false)})()');
    assert.equal((await proof()).heldMode, "source");
    await evaluate("app.settingsController.close()"); await open("editor");
    assert.deepEqual(await evaluate(`({view:document.querySelector(${q(setting("defaultViewMode") + " select")}).value,editing:document.querySelector(${q(setting("livePreview") + " select")}).value,html:document.querySelector(${q(toggle)}).getAttribute("aria-checked"),publicDefaults:["defaultViewMode","livePreview","autoConvertHtml"].map(k=>app.vault.getConfig(k))})`), { view: "preview", editing: "source", html: "false", publicDefaults: ["preview", false, false] });
    assert.equal((await evaluate(invoke(freshDefaultsLeaf, {}))).mode, "preview");
    await choose("defaultViewMode", "source"); await choose("livePreview", "live-preview"); await click(toggle); await wait('app.vault.getConfig("autoConvertHtml")===true', "UI restores the API-disabled HTML preference"); await proof(); await checkUnknown();
    pass("The actual awaited Vault configuration extension persists all three validated keys, updates live editing state, and reopens matching real controls/new-tab defaults; public getter false values and unknown data remain exact.");

    stage = "real configuration conflict refusal";
    // Keep this original control focused so the page correctly retains its version baseline while another real writer commits.
    await evaluate(`(()=>{const e=document.querySelector(${q(toggle)});e.focus();if(document.activeElement!==e)throw Error("The exact conflict control did not retain focus")})()`);
    const accepted = await evaluate('(async()=>{await app.configuration.update("app",d=>{d.settingsDefaultsConcurrent="newer"});return app.configuration.read("app")})()');
    const text = "The configuration changed on disk. Reload it before saving; the existing file was retained.", message = host === "browser" ? "Host 409: " + text : "Host 409: " + JSON.stringify({ error: text });
    await expectErrors(tools, [{ source: "notification", message }], async () => {
      await click(toggle); await wait(`document.querySelector(${q(setting("autoConvertHtml") + " .setting-validation-message")})?.textContent===${q(message)}`, "the genuine rejected version is shown on the original row");
    }, "A real newer app configuration version refuses the stale focused Editor toggle without changing that file or applying a mode/source edit");
    assert.deepEqual(await config("app"), accepted); await proof(); observations.conflict = { message, retainedVersion: accepted.version };
    await evaluate("app.settingsController.close()"); await open("appearance");
    pass("A real concurrent version change rejects the stale Settings control, reports the exact conflict, preserves the newer configuration and leaves source/caret/history untouched.");

    stage = "native accent and Restore";
    const colorSelector = setting("accentColor") + ' input[type="color"]', reset = setting("accentColor") + " [data-accent-restore]";
    const themeColor = await evaluate('getComputedStyle(document.body).getPropertyValue("--interactive-accent").trim()'); assert.equal(themeColor, "#185a91");
    assert.equal(await evaluate(`document.querySelector(${q(colorSelector)}).value`), "#339999");
    assert.equal(await evaluate(`document.querySelector(${q(reset)}).getAttribute("aria-disabled")`), "true");
    observations.colorBoundary = { systemColorPickerOpened: false, boundary: "value+input on actual native HTML color field; no click/showPicker", trustedNativeColorPicker: false };
    for (const [color, tokens] of [["#ffffff", ["0", "0%", "100%", "var(--text-on-accent-inverted)"]], ["#ff0000", ["0", "100%", "50%", ""]]]) {
      await evaluate(`(()=>{const e=document.querySelector(${q(colorSelector)});if(!e||e.type!=="color"||e.disabled||e.ownerDocument!==document)throw Error("Lost actual color input");e.dataset.colorBoundary="value-input";e.value=${q(color)};e.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertReplacementText"}))})()`);
      await evaluate("app.appearance.whenIdle()"); await wait(`app.configuration.get("appearance","accentColor")===${q(color)}`, "native color boundary saves");
      const actual = await evaluate('({marker:document.body.getAttribute("data-appearance-accent"),tokens:["--accent-h","--accent-s","--accent-l","--text-on-accent"].map(k=>document.body.style.getPropertyValue(k)),color:getComputedStyle(document.body).getPropertyValue("--interactive-accent").trim(),rgb:(()=>{const n=document.createElement("span");n.style.color="var(--interactive-accent)";document.body.append(n);const value=getComputedStyle(n).color;n.remove();return value})()})');
      assert.equal(actual.marker, ""); assert.deepEqual(actual.tokens, tokens); assert.equal(actual.rgb, color === "#ffffff" ? "rgb(255, 255, 255)" : "rgb(255, 0, 0)"); observations[color] = actual; await proof();
    }
    observations.accentGeometryMain = await evaluate(invoke(readAccentGeometry)); assertAccentGeometry(observations.accentGeometryMain, "Main Accent");
    await capture?.("settings-defaults-accent"); await click(reset); await evaluate("app.appearance.whenIdle()");
    await wait('app.configuration.get("appearance","accentColor")===""&&!document.body.hasAttribute("data-appearance-accent")', "Restore removes only the explicit accent override");
    assert.equal(await evaluate('getComputedStyle(document.body).getPropertyValue("--interactive-accent").trim()'), themeColor);
    assert.equal(await evaluate(`document.querySelector(${q(colorSelector)}).value`), "#339999"); await proof();
    await capture?.("settings-defaults-accent-restored");
    pass("The actual HTML color field saves native rounded HSL and brightness-based foreground tokens through an explicit non-picker value boundary; trusted Restore removes the override and restores authored root theme colors and the computed-HSL default swatch.");

    stage = "actual auxiliary Settings accent mirror";
    assert.equal(typeof tools.connectSettingsTarget, "function", "Auxiliary accent acceptance requires the actual owned Settings target");
    await open("general"); await click("[data-settings-popout]"); await wait('app.vault.getConfig("settingsPopoutWindow")===true', "actual General switch enables the next separate Settings window");
    await evaluate("app.settingsController.close()"); await click("#open-settings");
    await wait("app.settingsController.isOpen&&app.settingsController.hostDocument!==document", "real auxiliary Settings document");
    remote = await tools.connectSettingsTarget(); await evaluate("__settingsDefaults.observe(app.settingsController.hostDocument)");
    await remote.click('[data-settings-nav-page="appearance"]'); await remote.wait(`Boolean(document.querySelector(${q(colorSelector)}))`, "actual auxiliary Accent control");
    const readMirror = '({marker:document.body.getAttribute("data-appearance-accent"),style:document.body.getAttribute("style"),color:(()=>{const e=document.createElement("span");e.style.color="var(--interactive-accent)";document.body.append(e);const v=getComputedStyle(e).color;e.remove();return v})()})';
    observations.auxInitial = await remote.evaluate(readMirror); assert.equal(observations.auxInitial.marker, null); assert.equal(observations.auxInitial.color, "rgb(24, 90, 145)");
    observations.auxStylesheetLinks = await evaluate('(()=>{const p=__settingsDefaults;p.auxDocument=app.settingsController.hostDocument;p.auxLinks=[...p.auxDocument.head.querySelectorAll("link[rel~=stylesheet][data-slopsidian-mirror]")];return p.auxLinks.map(link=>({href:link.href,loaded:Boolean(link.sheet)}))})()');
    assert.ok(observations.auxStylesheetLinks.length > 0 && observations.auxStylesheetLinks.every(link => link.loaded), "Original auxiliary external stylesheets are loaded before changing accent");
    await remote.evaluate(`(()=>{const e=document.querySelector(${q(colorSelector)});if(!e||e.ownerDocument!==document||e.type!=="color")throw Error("Lost auxiliary native color field");e.dataset.colorBoundary="value-input";e.value="#ffffff";e.dispatchEvent(new InputEvent("input",{bubbles:true,inputType:"insertReplacementText"}))})()`);
    await evaluate("app.appearance.whenIdle()"); await remote.wait('document.body.getAttribute("data-appearance-accent")===""', "actual body marker mirrors to auxiliary document");
    const retainedAuxLinks = '(()=>{const p=__settingsDefaults,links=[...p.auxDocument.head.querySelectorAll("link[rel~=stylesheet][data-slopsidian-mirror]")];return app.settingsController.hostDocument===p.auxDocument&&links.length===p.auxLinks.length&&links.every((link,index)=>link===p.auxLinks[index]&&link.isConnected&&link.ownerDocument===p.auxDocument&&Boolean(link.sheet))})()';
    observations.auxCustomLinksRetained = await evaluate(retainedAuxLinks); assert.equal(observations.auxCustomLinksRetained, true, "Changing only accent retains the actual loaded auxiliary stylesheet links");
    observations.auxCustom = await remote.evaluate(readMirror); assert.equal(observations.auxCustom.color, "rgb(255, 255, 255)"); assert.equal(await evaluate('document.body.getAttribute("data-appearance-accent")'), "");
    observations.accentGeometryAuxiliary = await remote.evaluate(invoke(readAccentGeometry)); assertAccentGeometry(observations.accentGeometryAuxiliary, "Auxiliary Accent");
    await capture?.("settings-defaults-auxiliary-accent", { command: (...args) => remote.command(...args) });
    await remote.click(reset); await evaluate("app.appearance.whenIdle()");
    await remote.wait('!document.body.hasAttribute("data-appearance-accent")', "Restore removal mirrors to auxiliary document");
    observations.auxRestoredLinksRetained = await evaluate(retainedAuxLinks); assert.equal(observations.auxRestoredLinksRetained, true, "Restore retains the actual loaded auxiliary stylesheet links");
    observations.auxRestored = await remote.evaluate(readMirror); assert.equal(observations.auxRestored.color, "rgb(24, 90, 145)");
    assert.equal(await evaluate('document.body.hasAttribute("data-appearance-accent")'), false); await proof();
    await remote.click('[data-close-dialog="settings-dialog"]', { closesTarget: true }); await wait("!app.settingsController.isOpen", "real auxiliary Settings closes normally");
    await remote.disconnect(); assert.deepEqual(remote.errors ?? [], []); remote = null;
    pass("A real separate Settings window receives initial theme styles, dynamic native accent marker/HSL/color and Restore removal through the production mirror; trusted Restore/close remain in that auxiliary renderer without OS focus.");

    stage = "shared source Undo and Redo"; await evaluate("app.settingsController.close()"); await evaluate('__settingsDefaults.workspace.setActiveLeaf(__settingsDefaults.probe,{focus:false});__settingsDefaults.probe.view.editor.focus()');
    await press("z", "KeyZ", 90, 2); await wait(`__settingsDefaults.probe.view.editor.getValue()===${q(note.slice(1))}`, "one shared Undo restores the exact fixture source");
    await press("y", "KeyY", 89, 2); await wait(`__settingsDefaults.probe.view.editor.getValue()===${q(note.slice(1) + typed)}`, "one shared Redo restores the original edit"); await settle();
    assert.equal(await evaluate('(()=>{const p=__settingsDefaults,h=p.held,v=h.leaf.view,e=v.editor;return v===h.view&&v.file===h.file&&v.session===h.session&&e===h.editor&&e.cm===h.cm&&e.cm.state.selection.eq(h.selection)&&p.commands.undoDepth(e.cm.state)===h.undo&&p.commands.redoDepth(e.cm.state)===h.redo})()'), true, "Shared Redo restores exact owner/caret/history depths");
    assert.deepEqual(await readFile(owned(path)), Buffer.from(note + typed));
    const events = (await evaluate(invoke(defaultsProof))).events, untrusted = events.filter(event => !event.trusted);
    assert.equal(untrusted.length, 3); assert.ok(untrusted.every(event => event.declaredColorBoundary && event.setting === "accentColor" && event.type === "input"));
    assert.ok(events.some(event => event.trusted && event.type === "keydown" && event.key === "ArrowDown")); assert.ok(events.some(event => event.trusted && event.type === "click" && event.setting === "autoConvertHtml"));
    observations.events = events; assert.deepEqual(await evaluate('__settingsDefaults.sourceBytes()'), baseline.sourceBytes);
    pass("One real Source Undo/Redo still reverses the original edit after all Settings changes; physical BOM/CRLF bytes and all pre-existing source owners are retained, and only the three declared color boundary events were untrusted.");
  } catch (error) {
    failure = error; report.settingsDefaultsFailure = { stage, message: String(error?.stack ?? error), observations };
    try { report.settingsDefaultsFailure.owner = await evaluate('globalThis.__settingsDefaults?({root:app.vault.rootPath,settingsOpen:app.settingsController.isOpen,page:app.settingsController.selectedPage,active:app.workspace.getActiveFile()?.path,focus:document.activeElement?.outerHTML?.slice(0,600),rows:[...document.querySelectorAll("[data-setting-key]")].map(e=>({key:e.dataset.settingKey,error:e.querySelector(".setting-validation-message")?.textContent}))}):null'); await capture?.("settings-defaults-precleanup-failure"); } catch (diagnostic) { report.settingsDefaultsFailure.diagnosticError = String(diagnostic); }
  } finally {
    const cleanup = [];
    if (remote) { try { await remote.disconnect(); } catch (error) { cleanup.push(error); } }
    if (begun) {
      try { report.settingsDefaultsRestored = await evaluate(invoke(closeDefaults)); for (const [key, value] of Object.entries(report.settingsDefaultsRestored)) assert.equal(value, true, "Settings cleanup " + key); } catch (error) { cleanup.push(error); }
      if (await evaluate(`globalThis.__settingsDefaults?.current()`).catch(() => false)) {
        try {
          for (const [name, bytes] of originals) { if (bytes) await writeFile(configPath(name), bytes); else await unlink(configPath(name)).catch(error => { if (error.code !== "ENOENT") throw error; }); }
          await evaluate('(async()=>{await app.configuration.read("app");await app.appearance.restore()})()');
          for (const [name, bytes] of originals) assert.deepEqual(await optional(configPath(name)), bytes, "Exact original preference bytes " + name);
          if (!cleanup.length) { for (const relative of [...createdFiles].reverse()) await unlink(owned(relative)); for (const relative of [...createdDirs].reverse()) await rmdir(owned(relative)); await evaluate('(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()'); }
          assert.deepEqual(await evaluate('__settingsDefaults.sourceBytes()'), baseline.sourceBytes); assert.equal(await evaluate('__settingsDefaults.owners()'), true);
          await evaluate('delete globalThis.__settingsDefaults');
        } catch (error) { cleanup.push(error); }
      } else cleanup.push(Error("Settings fixture cleanup refused a foreign root"));
    }
    if (cleanup.length) { report.settingsDefaultsCleanupErrors = cleanup.map(error => String(error?.stack ?? error)); failure = new AggregateError([...(failure ? [failure] : []), ...cleanup], "Settings defaults validation/cleanup failed"); }
  }
  if (failure) throw failure;
  pass("Settings cleanup restores exact original app/appearance bytes and original view modes/layout/owners, removes only owned notes/snippet/directories, and aborts its observer.");
  report.settingsDefaults = { status: "passed", host, checks, observations, sourceBoundary: host === "browser" ? "genuine writable OPFS through supplied filesystem ports" : "owned native vault", colorPickerBoundaryFixture: true, systemColorPickerOpened: false };
}
