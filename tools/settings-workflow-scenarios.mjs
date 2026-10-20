import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { expectErrors } from "./error-log-audit.mjs";
import { checkInterfacePreferences } from "./interface-scenarios.mjs";
import { checkShellSettings } from "./shell-settings-scenarios.mjs";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const shell = "[data-settings-shell]", search = "[data-settings-nav-search]";

async function beginSettingsWorkflow(fixture) {
  if (globalThis.__settingsWorkflow) throw Error("Settings workflow already owns this renderer");
  const controller = app.settingsController, workspace = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  if (!controller || controller.isOpen || app.changingVault || fixture.host === "desktop" && app.vault.readOnly || !app.vault.rootPath || workspace.isChangingFiles || workspace.isChangingLayout || app.core.busy
    || [...workspace.sessions.values()].some(session => session.dirty || session.isSaving || session.isReloading)) throw Error("Settings workflow requires its idle loaded App with Settings closed");
  if (document.body.classList.contains("is-browser") !== (fixture.host === "browser")) throw Error("Settings workflow host does not match the actual renderer");
  if (app.vault.getConfig("settingsPopoutWindow") === false) throw Error("Default separate-window acceptance requires the default or enabled Settings window preference");
  if (app.settingsTabs.has(fixture.id)) throw Error("Settings probe identifier already belongs to another plugin");
  const configuration = await app.configuration.read("app");
  const p = globalThis.__settingsWorkflow = { fixture, app, vault: app.vault, workspace, plugins: app.plugins, controller, root: app.vault.rootPath,
    configuration: structuredClone(configuration.data), tabOwners: [...app.settingsTabs], layout: JSON.stringify(workspace.getLayout()), saves: [], events: [], observers: [],
    leaves: workspace.leaves().map(leaf => { const view = leaf.view, editor = view.editor, cm = editor?.cm, session = view.session; return { leaf, view, file: view.file, editor, cm, session,
      doc: cm?.state.doc, saved: session?.document, text: editor?.getValue(), sessionText: session?.text, dirty: session?.dirty, selection: cm && JSON.stringify(cm.state.selection.toJSON()),
      undo: cm && commands.undoDepth(cm.state), redo: cm && commands.redoDepth(cm.state), history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex }; }) };
  p.current = () => globalThis.__settingsWorkflow === p && app === p.app && app.vault === p.vault && app.workspace === p.workspace && app.plugins === p.plugins
    && app.settingsController === controller && app.vault.rootPath === p.root && !app.changingVault;
  p.assertCurrent = () => { if (!p.current()) throw Error("Settings workflow App/Vault/controller owner changed"); };
  p.sourceBytes = async () => {
    p.assertCurrent(); const files = app.vault.getFiles().filter(file => file.path !== ".obsidian/app.json").map(file => file.path).sort(), values = [];
    for (const path of files) {
      p.assertCurrent(); const data = await p.vault.adapter.readBinary(path); p.assertCurrent();
      const bytes = new Uint8Array(data), digest = await crypto.subtle.digest("SHA-256", bytes); p.assertCurrent();
      values.push({ path, bytes: bytes.length, sha256: [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("") });
    }
    return values;
  };
  p.observe = doc => {
    if (p.observers.some(item => item.document === doc)) return;
    const events = new AbortController(); p.observers.push({ document: doc, release: () => events.abort() });
    for (const type of ["pointerdown", "mousedown", "mouseup", "click", "keydown", "keyup", "input", "change"]) doc.addEventListener(type, event => {
      const target = event.target;
      p.events.push({ type, trusted: event.isTrusted, key: event.key, document: doc === document ? "main" : "settings", target: target instanceof Element
        ? { tag: target.tagName, id: target.id, class: target.getAttribute("class"), label: target.getAttribute("aria-label") } : null });
    }, { capture: true, signal: events.signal });
  };
  p.proof = () => {
    const c = p.controller, doc = c.hostDocument;
    return { current: p.current(), sameLayout: JSON.stringify(p.workspace.getLayout()) === p.layout,
      sameLeaves: p.workspace.leaves().length === p.leaves.length && p.leaves.every(o => p.workspace.getLeafById(o.leaf.id) === o.leaf && o.leaf.view === o.view && o.view.file === o.file
        && o.view.editor === o.editor && (!o.cm || o.editor.cm === o.cm && o.cm.state.doc === o.doc && o.editor.getValue() === o.text
          && JSON.stringify(o.cm.state.selection.toJSON()) === o.selection && commands.undoDepth(o.cm.state) === o.undo && commands.redoDepth(o.cm.state) === o.redo)
        && (!o.session || o.view.session === o.session && o.session.document === o.saved && o.session.text === o.sessionText && o.session.dirty === o.dirty)
        && JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex),
      unrelatedTabs: p.tabOwners.every(([id, tab]) => app.settingsTabs.get(id) === tab), isOpen: c.isOpen, selectedPage: c.selectedPage, mainDocument: doc === document,
      title: doc.title, windowName: doc.defaultView?.name, dialogOpen: document.querySelector("#settings-dialog")?.open ?? false,
      shellConnected: c.containerEl.isConnected, query: doc.querySelector("[data-settings-nav-search]")?.value ?? null,
      preference: app.vault.getConfig("settingsPopoutWindow") ?? null, status: doc.querySelector("[data-settings-status]")?.textContent ?? "", inert: c.containerEl.inert,
      probeRegistered: Boolean(p.tab && app.settingsTabs.get(fixture.id) === p.tab), probeLoaded: p.plugin?.isLoaded ?? false, saves: structuredClone(p.saves),
      trustedEvents: p.events.filter(event => event.trusted).length, untrustedEvents: p.events.filter(event => !event.trusted), observedDocuments: p.observers.length };
  };
  p.observe(document);
  const { Plugin, PluginSettingTab } = app.plugins.require("obsidian");
  p.definitions = Array.from({ length: 5 }, (_, index) => ({ name: `Workflow preference ${index + 1}`, desc: `${fixture.description} detail ${index + 1}`,
    control: { type: "text", key: "field" + index } }));
  p.deepDefinition = { name: "Nested workflow preference", desc: "A nested preference reached through its alias", aliases: [fixture.alias], control: { type: "text", key: "deep" } };
  p.definitions.push({ type: "page", name: "Nested workflow page", items: [{ type: "group", heading: "Nested workflow group", items: [p.deepDefinition] }] });
  p.plugin = new (class extends Plugin {
    settings = { field0: "One", field1: "Two", field2: "Three", field3: "Four", field4: "Five", deep: "Original nested value" };
    async saveSettings() { p.saves.push(structuredClone(this.settings)); if (p.saveGate) await p.saveGate; }
    onload() {
      p.tab = new (class extends PluginSettingTab { getSettingDefinitions() { return p.definitions; } })(this.app, this);
      this.addSettingTab(p.tab);
    }
  })(app, { id: fixture.id, name: fixture.name, version: "1.0.0", minAppVersion: "1.0.0", isDesktopOnly: false, description: "In-memory Settings workflow acceptance probe" });
  await p.plugin.load(); await app.pluginsChanged(); p.assertCurrent(); controller.refresh();
  return { root: p.root, host: fixture.host, readOnly: app.vault.readOnly, defaultPreference: app.vault.getConfig("settingsPopoutWindow") ?? null,
    sourceBytes: await p.sourceBytes(), files: app.vault.getFiles().map(file => file.path).sort(),
    probeId: fixture.id, probeName: fixture.name, baseline: p.proof() };
}

function settingsWorkflowState() { return globalThis.__settingsWorkflow?.proof() ?? null; }
async function settingsWorkflowSourceBytes() { const p = globalThis.__settingsWorkflow; p.assertCurrent(); return p.sourceBytes(); }

function settingsWorkflowResults() {
  const p = globalThis.__settingsWorkflow; p.assertCurrent(); const doc = p.controller.hostDocument;
  return { query: doc.querySelector("[data-settings-nav-search]")?.value, selectedPage: p.controller.selectedPage,
    groups: [...doc.querySelectorAll(".settings-search-group")].map(group => ({ heading: group.querySelector(".settings-search-heading .settings-search-name")?.textContent,
      tab: group.querySelector(".settings-search-heading")?.dataset.settingsSearchTab,
      results: [...group.querySelectorAll(".settings-search-result")].map(button => ({ name: button.querySelector(".settings-search-name")?.textContent,
        description: button.querySelector(".settings-search-description")?.textContent, path: button.dataset.settingsDefinitionPath })),
      more: group.querySelectorAll("[data-settings-search-more]").length })) };
}

function rememberSettingsWorkflowWindow() {
  const p = globalThis.__settingsWorkflow; p.assertCurrent(); const c = p.controller, doc = c.hostDocument;
  if (!c.isOpen || doc === document || doc.title !== "Settings" || doc.defaultView?.name !== "slopsidian-settings" || doc.defaultView.closed) throw Error("Missing original owned Settings auxiliary document");
  p.nativeDocument = doc; p.nativeWindow = doc.defaultView; p.sidebar = doc.querySelector("[data-settings-nav-search]"); p.observe(doc);
  return { title: doc.title, name: p.nativeWindow.name, sameApp: doc.defaultView.opener === window, separateDocument: true };
}

function settingsWorkflowExactRow(remember = false) {
  const p = globalThis.__settingsWorkflow; p.assertCurrent(); const doc = p.controller.hostDocument, row = p.tab.renderedDefinitions.get(p.deepDefinition), input = row?.querySelector("input");
  if (input && input.type !== "text") throw Error("The exact nested preference must own its real text input");
  if (remember && row && input) { p.exactRow = row; p.exactInput = input; input.dataset.settingsWorkflowControl = "deep"; }
  return { page: p.controller.selectedPage, query: doc.querySelector("[data-settings-nav-search]")?.value, title: p.tab.containerEl.querySelector(".setting-page-title")?.textContent,
    exactDefinition: Boolean(row && p.tab.settingItems === p.definitions && p.deepDefinition === p.definitions[5].items[0].items[0]),
    sameTab: app.settingsTabs.get(p.fixture.id) === p.tab, connected: Boolean(row?.isConnected && p.tab.containerEl.contains(row)), ownedDocument: row?.ownerDocument === doc && input?.ownerDocument === doc,
    focused: Boolean(input && doc.activeElement === input), highlighted: row?.classList.contains("settings-search-highlight") ?? false,
    sameRow: !p.exactRow || row === p.exactRow, sameInput: !p.exactInput || input === p.exactInput, value: input?.value, inputType: input?.type, inputTypeAttribute: input?.getAttribute("type"),
    sameWindow: doc === p.nativeDocument && doc.defaultView === p.nativeWindow, sameSidebar: doc.querySelector("[data-settings-nav-search]") === p.sidebar };
}

function holdSettingsWorkflowSave() {
  const p = globalThis.__settingsWorkflow; p.assertCurrent();
  if (p.saveGate || p.saves.length || p.tab.renderedDefinitions.get(p.deepDefinition) !== p.exactRow || p.controller.hostDocument.activeElement !== p.exactInput) throw Error("The owned nested preference is not ready for its first save");
  p.saveGate = new Promise(resolve => { p.releaseSave = resolve; }); return true;
}

function requestSettingsWorkflowNativeClose() {
  const p = globalThis.__settingsWorkflow; p.assertCurrent();
  if (p.fixture.host !== "desktop") throw Error("Native close approval is a desktop-only assertion");
  if (p.controller.hostDocument !== p.nativeDocument || p.nativeDocument.defaultView !== p.nativeWindow || p.nativeWindow.closed || !p.saveGate || p.saves.length !== 1) throw Error("Native Settings close requires the original window and pending owned save");
  // The normal Window.close path reaches Electron's existing approval IPC; no OS window activation is involved.
  p.nativeWindow.close(); return true;
}

function releaseSettingsWorkflowSave() { const p = globalThis.__settingsWorkflow; p.assertCurrent(); p.releaseSave?.(); p.releaseSave = null; p.saveGate = null; return true; }

async function checkSettingsWorkflowPreference(expected) {
  const p = globalThis.__settingsWorkflow; p.assertCurrent(); await app.configuration.whenIdle(); const current = await app.configuration.read("app"); p.assertCurrent();
  const fold = value => value && typeof value === "object" ? Array.isArray(value) ? value.map(fold) : Object.fromEntries(Object.keys(value).sort().map(key => [key, fold(value[key])])) : value;
  const other = value => { const copy = { ...value }; delete copy.settingsPopoutWindow; return JSON.stringify(fold(copy)); };
  return { expected, stored: current.data.settingsPopoutWindow, current: app.vault.getConfig("settingsPopoutWindow"), unrelatedKeys: other(current.data) === other(p.configuration),
    sourceOwners: p.proof().sameLeaves, mainDocument: p.controller.hostDocument === document };
}

async function restoreSettingsWorkflowPreference() {
  const p = globalThis.__settingsWorkflow; p.assertCurrent(); await app.configuration.whenIdle();
  await app.configuration.update("app", data => { p.assertCurrent(); if (Object.hasOwn(p.configuration, "settingsPopoutWindow")) data.settingsPopoutWindow = p.configuration.settingsPopoutWindow; else delete data.settingsPopoutWindow; });
  const current = await app.configuration.read("app"); p.assertCurrent();
  const fold = value => value && typeof value === "object" ? Array.isArray(value) ? value.map(fold) : Object.fromEntries(Object.keys(value).sort().map(key => [key, fold(value[key])])) : value;
  return JSON.stringify(fold(current.data)) === JSON.stringify(fold(p.configuration));
}

function blockSettingsWorkflowPopup() {
  const p = globalThis.__settingsWorkflow; p.assertCurrent();
  if (p.openPatch || p.controller.isOpen) throw Error("Blocked-popup fixture requires closed Settings and an unmodified opener");
  const original = window.open, descriptor = Object.getOwnPropertyDescriptor(window, "open"); p.blockedCalls = 0;
  const replacement = function (...args) { if (args[0] === "about:blank" && args[1] === "slopsidian-settings") { p.blockedCalls++; return null; } return Reflect.apply(original, this, args); };
  p.openPatch = { replacement, restore() { if (window.open !== replacement) throw Error("Settings popup fixture lost its opener owner"); if (descriptor) Object.defineProperty(window, "open", descriptor); else delete window.open; p.openPatch = null; } };
  window.open = replacement; return true;
}

function restoreSettingsWorkflowPopup() { const p = globalThis.__settingsWorkflow; p.assertCurrent(); p.openPatch?.restore(); return p.blockedCalls; }

function holdSettingsWorkflowActivation() {
  const p = globalThis.__settingsWorkflow; p.assertCurrent(); const controller = p.controller;
  if (p.activationPatch) throw Error("A Settings result delivery is already held");
  const original = controller.activate, descriptor = Object.getOwnPropertyDescriptor(controller, "activate");
  const held = { result: null, cancelled: false, release: null }, gate = new Promise(resolve => { held.release = resolve; });
  const replacement = async function (result) { if (held.result) throw Error("Only one original Settings result may be held"); held.result = result; await gate; if (!held.cancelled) return original.call(controller, result); };
  p.activationPatch = { replacement, held, restore() { if (controller.activate !== replacement) throw Error("Settings result fixture lost its controller owner"); if (descriptor) Object.defineProperty(controller, "activate", descriptor); else delete controller.activate; } };
  controller.activate = replacement; return true;
}

async function unloadSettingsWorkflowProbe() {
  const p = globalThis.__settingsWorkflow; p.assertCurrent();
  const held = p.activationPatch?.held.result;
  if (!held || held.tabId !== "plugin:" + p.fixture.id || !held.definition || !p.definitions.includes(held.definition)) throw Error("The trusted click did not hold its actual original probe preference result");
  await p.plugin.unloadAndWait(); await app.pluginsChanged(); p.assertCurrent(); p.controller.refresh();
  return { pluginLoaded: p.plugin.isLoaded, registered: app.settingsTabs.has(p.fixture.id), originalResult: held.definition === p.definitions[Number(held.definitionPath[0])] };
}

function releaseSettingsWorkflowActivation() {
  const p = globalThis.__settingsWorkflow; p.assertCurrent(); const patch = p.activationPatch;
  if (!patch?.held.result) throw Error("No original Settings search result is awaiting stale-owner validation");
  patch.restore(); patch.held.release(); p.activationPatch = null; return true;
}

async function closeSettingsWorkflow() {
  const p = globalThis.__settingsWorkflow; if (!p) return null;
  for (const observer of p.observers) observer.release();
  if (p.activationPatch) { const patch = p.activationPatch; patch.held.cancelled = true; patch.restore(); patch.held.release(); p.activationPatch = null; }
  p.openPatch?.restore(); p.releaseSave?.(); p.releaseSave = null; p.saveGate = null;
  p.assertCurrent(); await p.controller.close(); await p.plugin?.unloadAndWait(); await app.pluginsChanged(); p.assertCurrent(); p.controller.refresh();
  const result = p.proof();
  result.probeRemoved = !app.settingsTabs.has(p.fixture.id) && !p.plugin?.isLoaded && !p.tab?.containerEl.isConnected;
  result.noAuxiliaryOwner = !p.controller.isOpen && p.controller.hostDocument === document && !p.controller.containerEl.isConnected && (!p.nativeWindow || p.nativeWindow.closed);
  result.originalTabs = app.settingsTabs.size === p.tabOwners.length && p.tabOwners.every(([id, tab]) => app.settingsTabs.get(id) === tab);
  result.inputEvents = p.events.slice();
  return result;
}

function finishSettingsWorkflow() { const p = globalThis.__settingsWorkflow; if (!p) return true; p.assertCurrent(); if (p.controller.isOpen || p.plugin?.isLoaded || app.settingsTabs.has(p.fixture.id)) throw Error("Settings workflow still owns a live window or plugin"); delete globalThis.__settingsWorkflow; return true; }

export function settingsWorkflowExpressions(fixture) {
  return { begin: invoke(beginSettingsWorkflow, fixture), state: invoke(settingsWorkflowState), sourceBytes: invoke(settingsWorkflowSourceBytes), results: invoke(settingsWorkflowResults), rememberWindow: invoke(rememberSettingsWorkflowWindow),
    exactRow: invoke(settingsWorkflowExactRow), rememberRow: invoke(settingsWorkflowExactRow, true), holdSave: invoke(holdSettingsWorkflowSave), nativeClose: invoke(requestSettingsWorkflowNativeClose), releaseSave: invoke(releaseSettingsWorkflowSave),
    preferenceFalse: invoke(checkSettingsWorkflowPreference, false), preferenceTrue: invoke(checkSettingsWorkflowPreference, true), restorePreference: invoke(restoreSettingsWorkflowPreference), blockPopup: invoke(blockSettingsWorkflowPopup), restorePopup: invoke(restoreSettingsWorkflowPopup),
    holdActivation: invoke(holdSettingsWorkflowActivation), unloadProbe: invoke(unloadSettingsWorkflowProbe), releaseActivation: invoke(releaseSettingsWorkflowActivation), close: invoke(closeSettingsWorkflow), finish: invoke(finishSettingsWorkflow) };
}

/** Hidden renderer acceptance. The runner owns CDP connections, processes, captures and final collection acceptance. */
export async function checkSettingsWorkflow(tools) {
  const { host = "desktop", directory, evaluate, click, press, wait, report, connectSettingsTarget, targets, capture } = tools;
  assert.ok(host === "desktop" || host === "browser", "Settings workflow supports the desktop or standalone browser host");
  assert.equal(typeof connectSettingsTarget, "function", "Settings acceptance needs an owned, background-safe auxiliary CDP connector");
  const fixture = { host, id: "settings-workflow-" + randomUUID().slice(0, 8), name: "Settings workflow probe", description: "workflow-description-" + randomUUID().slice(0, 8), alias: "workflow-alias-" + randomUUID().slice(0, 8) };
  const e = settingsWorkflowExpressions(fixture), page = "plugin:" + fixture.id, group = `.settings-search-group:has([data-settings-search-tab=${q(page)}])`;
  const result = path => `.settings-search-result[data-settings-search-tab=${q(page)}][data-settings-definition-path=${q(path)}]`;
  const physicalConfig = host === "desktop" && Boolean(directory && tools.readPhysical), configPath = physicalConfig ? join(resolve(directory), ".obsidian", "app.json") : null;
  const original = physicalConfig ? await readFile(configPath).catch(error => { if (error.code === "ENOENT") return null; throw error; }) : null;
  const connections = [], checks = [], captures = [], preferenceWrites = [], observations = {};
  let begun = false, baseline, physicalBefore, stage = "initial owner and byte inventory", failure, configTouched = false;
  const pass = message => { checks.push(message); if (tools.pass) tools.pass(message); else { report.checks.push(message); console.log("PASS " + message); } };
  const until = tools.until ?? (async (predicate, label) => { const deadline = Date.now() + 20000; while (Date.now() < deadline) { if (await predicate()) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw Error("Timed out waiting for " + label); });
  const physical = async paths => Promise.all(paths.map(async path => {
    if (directory) { const full = resolve(directory, path); assert.ok(full.startsWith(resolve(directory) + sep), "Physical proof stays within the owned vault"); }
    const data = await tools.readPhysical(path).catch(error => { if (error.code === "ENOENT") return null; throw error; });
    return { path, bytes: data?.length ?? null, sha256: data ? createHash("sha256").update(data).digest("hex") : null };
  }));
  const owner = async () => { const state = await evaluate(e.state); for (const key of ["current", "sameLayout", "sameLeaves", "unrelatedTabs"]) assert.equal(state[key], true, "Passive Settings preserves " + key); return state; };
  const unchanged = async () => { assert.deepEqual(await evaluate(e.sourceBytes), baseline.sourceBytes, "Every inventoried actual note/attachment byte is unchanged");
    if (physicalBefore) assert.deepEqual(await physical(physicalBefore.map(item => item.path)), physicalBefore, "Every separately inventoried physical note/attachment and unrelated configuration byte is unchanged"); await owner(); };
  const shot = async (name, remote) => { if (capture) { await capture(name, remote ? { command: (...args) => remote.command(...args) } : undefined); captures.push(name); } };
  const fill = async (remote, selector, text) => { await remote.click(selector); await remote.press("a", "KeyA", 65, 2); if (text) await remote.command("Input.insertText", { text }); else await remote.press("Backspace", "Backspace", 8); };
  const settingsTargets = async () => targets ? (await targets()).filter(target => target.type === "page" && target.url === "about:blank" && target.title === "Settings") : [];
  const connect = async () => { const remote = await connectSettingsTarget(); for (const method of ["command", "evaluate", "click", "press", "wait"]) assert.equal(typeof remote[method], "function", "Owned Settings connector: " + method); connections.push(remote); return remote; };
  const main = { evaluate, click, press, command: tools.command, wait };
  try {
    baseline = await evaluate(e.begin); begun = true;
    physicalBefore = tools.readPhysical ? await physical([...new Set([...baseline.files, ".obsidian/community-plugins.json", ".obsidian/core-plugins.json", ".obsidian/appearance.json", ".obsidian/hotkeys.json"])].filter(path => path !== ".obsidian/app.json").sort()) : null;
    if (targets) assert.equal((await settingsTargets()).length, 0, "The fixture begins without an existing Settings target");
    stage = "default separate Settings window";
    await click("#open-settings"); await wait("app.settingsController.isOpen&&app.settingsController.hostDocument!==document", "default Settings uses a separate owned document");
    const window = await evaluate(e.rememberWindow); assert.deepEqual(window, { title: "Settings", name: "slopsidian-settings", sameApp: true, separateDocument: true });
    observations.defaultWindow = window;
    let remote = await connect(); if (targets) assert.equal((await settingsTargets()).length, 1);
    await remote.wait('document.querySelector("[data-settings-shell] [data-settings-popout]")?.getAttribute("aria-checked")==="true"', "default General Settings and enabled new-window switch");
    const general = await evaluate('(()=>{const t=document.getElementById("settings-about-template"),doc=app.settingsController.hostDocument,content=doc.querySelector("[data-settings-page-host]");return{sourceNodes:t.childNodes.length,sourceContentNodes:t.content.childNodes.length,brand:content.textContent.includes("Slopsidian"),compatibility:content.textContent.includes("partial compatibility surface"),switchRole:doc.querySelector("[data-settings-popout]").getAttribute("role"),switchClass:doc.querySelector("[data-settings-popout]").classList.contains("checkbox-container")}})()');
    assert.ok(general.sourceNodes + general.sourceContentNodes > 0); assert.equal(general.brand, true); assert.equal(general.compatibility, true); assert.equal(general.switchRole, "switch"); assert.equal(general.switchClass, true); observations.defaultGeneral = general;
    assert.equal((await owner()).dialogOpen, false); await shot("settings-default-window", remote); await unchanged();
    pass("Settings opens its default owned auxiliary document with the same App/Vault/editor owners and unchanged note/attachment bytes; the in-page dialog remains closed.");

    stage = "actual built-in preference search";
    await fill(remote, search, "Readable line length");
    const editorResult = '.settings-search-result[data-settings-search-tab="editor"]';
    await remote.wait(`document.querySelector(${q(editorResult + " .settings-search-name")})?.textContent==="Readable line length"`, "actual Editor preference result");
    await remote.click(editorResult);
    await remote.wait('Boolean([...document.querySelectorAll(".setting-item.settings-search-highlight")].find(row=>row.querySelector(".setting-item-name")?.textContent==="Readable line length")?.contains(document.activeElement))', "actual built-in preference row owns focus and highlight");
    assert.equal((await owner()).selectedPage, "editor"); await unchanged();
    pass("Settings search reaches the actual Readable line length preference and focuses/highlights its rendered row without changing the preference or editor source.");

    stage = "description groups and Show more";
    await fill(remote, search, fixture.description); await remote.wait(`document.querySelectorAll(${q(group + " .settings-search-result")}).length===3`, "three initial description-only results");
    let results = await evaluate(e.results), probeGroup = results.groups.find(item => item.tab === page);
    observations.threeResults = results;
    assert.equal(probeGroup.results.length, 3); assert.equal(probeGroup.more, 1); assert.ok(probeGroup.results.every(item => item.description.includes(fixture.description) && !item.name.includes(fixture.description)));
    await shot("settings-search-three", remote); await remote.click(group + " [data-settings-search-more]");
    await remote.wait(`document.querySelectorAll(${q(group + " .settings-search-result")}).length===5&&!document.querySelector(${q(group + " [data-settings-search-more]")})`, "Show more reveals every matching preference");
    results = await evaluate(e.results); probeGroup = results.groups.find(item => item.tab === page); assert.equal(probeGroup.results.length, 5); assert.equal(probeGroup.more, 0); assert.equal(results.query, fixture.description);
    observations.expandedResults = results;
    await shot("settings-search-more", remote); await unchanged();
    pass("Description metadata produces a real plugin result group with three initial preferences; Show more reveals all five and retains the typed query.");

    stage = "nested alias focus and repeat open";
    await fill(remote, search, fixture.alias); await remote.wait(`Boolean(document.querySelector(${q(result("5.0.0"))}))`, "nested preference found only through its alias");
    await remote.click(result("5.0.0"));
    let row;
    // Capture focus, transient highlight and owner identity in one renderer
    // observation, rather than re-reading after the highlight timer expires.
    await until(async () => { row = await evaluate(e.rememberRow); return row.page === page && row.focused && row.highlighted; }, "the exact nested definition row is focused and highlighted");
    observations.exactNestedRow = row;
    for (const key of ["exactDefinition", "sameTab", "connected", "ownedDocument", "focused", "highlighted", "sameWindow", "sameSidebar"]) assert.equal(row[key], true, "Original nested row: " + key);
    assert.equal(row.title, "Nested workflow page"); assert.equal(row.query, fixture.alias); assert.equal(row.value, "Original nested value"); assert.equal(row.inputType, "text");
    const targetId = remote.target?.id ?? remote.target?.targetId;
    await click("#open-settings"); await wait("app.settingsController.isOpen&&app.settingsController.hostDocument===globalThis.__settingsWorkflow.nativeDocument", "repeated toolbar open retains the Settings window");
    row = await evaluate(e.exactRow); for (const key of ["sameRow", "sameInput", "sameWindow", "sameSidebar"]) assert.equal(row[key], true, "Repeated open retains " + key);
    observations.repeatedOpen = row;
    assert.equal(row.query, fixture.alias); assert.equal(row.page, page); if (targets) { const kept = await settingsTargets(); assert.equal(kept.length, 1); if (targetId) assert.equal(kept[0].id ?? kept[0].targetId, targetId); }
    await remote.click('[data-settings-workflow-control="deep"]'); await evaluate(e.holdSave); await shot("settings-search-nested", remote); await unchanged();
    pass("Alias search opens the nested real SettingTab page and exact definition row; repeated toolbar opening keeps the same window/sidebar/control owners and query.");

    stage = "owned close drains the actual plugin save queue";
    await fill(remote, '[data-settings-workflow-control="deep"]', "Reviewed nested value");
    await wait('globalThis.__settingsWorkflow.saves.length===1', "one actual plugin preference save callback is pending");
    if (host === "desktop") await evaluate(e.nativeClose); else await remote.click('[data-close-dialog="settings-dialog"]');
    await wait('app.settingsController.isOpen&&app.settingsController.containerEl.inert&&!globalThis.__settingsWorkflow.nativeWindow.closed', "owned auxiliary close waits for its held save acknowledgement");
    await evaluate(e.releaseSave); await wait('!app.settingsController.isOpen&&globalThis.__settingsWorkflow.nativeWindow.closed&&app.settingsController.hostDocument===document', "approved native Settings close and owner return");
    if (targets) await until(async () => (await settingsTargets()).length === 0, "Settings CDP target is removed after approved native close");
    const closed = await owner(); assert.equal(closed.saves.length, 1); assert.equal(closed.saves[0].deep, "Reviewed nested value"); assert.equal(closed.shellConnected, false); await unchanged();
    observations.drainedClose = closed;
    pass(host === "desktop" ? "Closing the owned auxiliary window uses the real native approval IPC and waits for the real SettingTab save queue before removing the window; the probe save callback is explicitly an in-memory delivery fixture."
      : "The browser Settings close control waits for the real SettingTab save queue before removing its auxiliary window; the probe save callback is explicitly an in-memory delivery fixture, with no native-close claim.");

    stage = "ordinary false preference and in-page next open";
    await evaluate('app.settingsController.open("general")'); await wait('app.settingsController.isOpen&&app.settingsController.hostDocument!==document', "General reopens in a fresh auxiliary document");
    await evaluate(e.rememberWindow);
    remote = await connect(); await remote.wait('document.querySelector("[data-settings-popout]:not(:disabled)")?.getAttribute("aria-checked")==="true"', "enabled General host preference");
    configTouched = true; await remote.click("[data-settings-popout]");
    await wait('app.vault.getConfig("settingsPopoutWindow")===false', "ordinary versioned General preference save");
    let preference = await evaluate(e.preferenceFalse); assert.deepEqual({ stored: preference.stored, current: preference.current, unrelatedKeys: preference.unrelatedKeys, sourceOwners: preference.sourceOwners, mainDocument: preference.mainDocument }, { stored: false, current: false, unrelatedKeys: true, sourceOwners: true, mainDocument: false }); preferenceWrites.push(preference);
    await remote.click('[data-close-dialog="settings-dialog"]', { closesTarget: true }); await wait('!app.settingsController.isOpen', "normal auxiliary close button");
    await click("#open-settings"); await wait('app.settingsController.isOpen&&app.settingsController.hostDocument===document&&document.querySelector("#settings-dialog").open', "disabled separate-window preference opens the in-page dialog");
    if (targets) assert.equal((await settingsTargets()).length, 0); assert.equal(await evaluate('document.querySelector("[data-settings-popout]").getAttribute("aria-checked")'), "false"); await shot("settings-in-page"); await unchanged();
    pass("The ordinary General checkbox saves only settingsPopoutWindow through versioned configuration; false affects the next open and uses the actual in-page Settings dialog.");

    stage = "restore preference and honest blocked-popup fallback";
    await click("[data-settings-popout]"); await wait('app.vault.getConfig("settingsPopoutWindow")===true', "ordinary General preference restored to separate-window mode");
    preference = await evaluate(e.preferenceTrue); assert.equal(preference.unrelatedKeys, true); assert.equal(preference.stored, true); assert.equal(preference.current, true); assert.equal(preference.mainDocument, true); preferenceWrites.push(preference);
    await press("Escape", "Escape", 27); await wait('!app.settingsController.isOpen', "normal Settings Escape close");
    await evaluate(e.blockPopup); await click("#open-settings"); await wait('app.settingsController.isOpen&&app.settingsController.hostDocument===document&&document.querySelector("#settings-dialog").open&&document.querySelector("[data-settings-status]").textContent.includes("separate window was unavailable")', "blocked auxiliary creation gives an explicit in-page fallback");
    assert.equal(await evaluate(e.restorePopup), 1); assert.equal((await owner()).preference, true); if (targets) assert.equal((await settingsTargets()).length, 0);
    observations.blockedFallback = await owner();
    await shot("settings-blocked-fallback"); await unchanged();
    pass("A narrowly scoped window.open denial fixture exercises the production in-page fallback and visible explanation while retaining the true preference; this does not claim an OS/browser permission-denial test.");

    stage = "unload and stale original result refusal";
    await fill(main, search, fixture.description); await wait(`Boolean(document.querySelector(${q(result("0"))}))`, "actual probe result before unload");
    await expectErrors({ evaluate, report }, [{ source: "notification", message: "This Settings search result is stale. Search again in the current vault." }], async () => {
      await evaluate(e.holdActivation); await click(result("0")); await wait('Boolean(globalThis.__settingsWorkflow.activationPatch?.held.result)', "trusted result delivery captured before unload");
      const removed = await evaluate(e.unloadProbe); assert.deepEqual(removed, { pluginLoaded: false, registered: false, originalResult: true });
      await evaluate(e.releaseActivation); await wait('document.querySelector("[data-settings-status]")?.textContent==="This Settings search result is stale. Search again in the current vault."', "original result refuses its unloaded owner");
    }, "Release one trusted original Settings result after its real Plugin/SettingTab owner unloaded");
    const unloaded = await owner(); assert.equal(unloaded.probeLoaded, false); assert.equal(unloaded.probeRegistered, false); assert.equal(unloaded.selectedPage, "general"); assert.equal(unloaded.saves.length, 1);
    observations.unloadedResult = unloaded;
    await shot("settings-stale-result"); await unchanged();
    pass("Real Plugin/SettingTab unload removes its search registration; a fixture-held original trusted result then reaches the unchanged stale-owner guard and refuses activation without another save.");
    report.settingsWorkflow = { status: "observed", host, root: baseline.root, readOnly: baseline.readOnly, fixture, checks, captures, observations, preferenceWrites, sourceBytes: baseline.sourceBytes, physicalUnrelatedFiles: physicalBefore,
      boundaries: { hiddenRendererInput: true, nativeCloseApprovalIPC: host === "desktop", browserLocalPreferences: host === "browser", osFocusClaimed: false, osDialogsOrClipboardUsed: false, installedPluginPackageTested: false, inMemoryPluginSave: true, heldSaveAndResultDelivery: true, popupDenialFixture: true, fullSearchRankingOrStyleParityClaimed: false } };
  } catch (error) {
    failure = error; report.settingsWorkflowFailure = { stage, message: String(error?.stack ?? error), state: await evaluate(e.state).catch(issue => ({ unavailable: String(issue) })),
      results: begun ? await evaluate(e.results).catch(issue => ({ unavailable: String(issue) })) : null, checks, captures, observations,
      physical: physicalBefore ? await physical(physicalBefore.map(item => item.path)).catch(issue => ({ unavailable: String(issue) })) : null };
  } finally {
    const cleanupErrors = [];
    if (!begun) {
      try { begun = await evaluate(`globalThis.__settingsWorkflow?.fixture.id===${q(fixture.id)}`); }
      catch (error) { if (baseline) cleanupErrors.push(error); }
    }
    if (begun) {
      try { const restored = await evaluate(e.close); report.settingsWorkflowRestored = restored; for (const key of ["current", "sameLayout", "sameLeaves", "unrelatedTabs", "probeRemoved", "noAuxiliaryOwner", "originalTabs"]) assert.equal(restored[key], true, "Settings cleanup: " + key); assert.deepEqual(restored.untrustedEvents, [], "All recorded renderer input came from trusted CDP input"); } catch (error) { cleanupErrors.push(error); }
      try {
        assert.equal((await evaluate(e.state))?.current, true, "Physical preference restoration requires the original App/Vault owner");
        if (configTouched) {
          if (physicalConfig) { if (original) await writeFile(configPath, original); else await unlink(configPath).catch(error => { if (error.code !== "ENOENT") throw error; }); await evaluate('app.configuration.read("app").then(()=>true)'); }
          else assert.equal(await evaluate(e.restorePreference), true, "Ordinary configuration update restores the original local preference data");
        }
        if (physicalConfig) assert.deepEqual(await readFile(configPath).catch(error => { if (error.code === "ENOENT") return null; throw error; }), original, "Exact original app.json bytes restored");
        if (baseline) await unchanged();
      } catch (error) { cleanupErrors.push(error); }
      if (!cleanupErrors.length) { try { assert.equal(await evaluate(e.finish), true); } catch (error) { cleanupErrors.push(error); } }
    }
    report.settingsWorkflowAuxiliaryErrors = connections.map(remote => ({ target: remote.target?.id ?? remote.target?.targetId, errors: remote.errors ?? [] }));
    for (const remote of connections) { try { await remote.disconnect?.(); assert.deepEqual(remote.errors ?? [], [], "The owned Settings renderer has no uncaught exceptions or console errors"); } catch (error) { cleanupErrors.push(error); } }
    if (cleanupErrors.length) { report.settingsWorkflowCleanupErrors = cleanupErrors.map(error => String(error?.stack ?? error)); failure = new AggregateError([...(failure ? [failure] : []), ...cleanupErrors], "Settings workflow acceptance/cleanup did not complete"); }
  }
  if (failure) throw failure;
  pass(physicalConfig ? "Settings cleanup closes only the owned auxiliary surface, removes the probe/observers, retains original tabs/App/Vault/editor owners, and restores exact original physical configuration and unrelated file bytes."
    : "Settings cleanup closes only the owned auxiliary surface, removes the probe/observers, retains original tabs/App/Vault/editor owners, restores original local preference data and preserves every inventoried source byte.");
  report.settingsWorkflow.status = "passed"; report.settingsWorkflow.completedAt = new Date().toISOString();
  await checkInterfacePreferences(tools);
  await checkShellSettings(tools);
  const { checkRibbonActions } = await import("./ribbon-code-scenarios.mjs");
  await checkRibbonActions(tools);
}
