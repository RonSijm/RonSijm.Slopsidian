import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { stripTypeScriptTypes } from "node:module";
import { createHash } from "node:crypto";
import vm from "node:vm";
const root = resolve(import.meta.dirname, "../..");
const cache = new Map(), bindings = [];
const dataUrl = value => "data:text/javascript;base64," + Buffer.from(value).toString("base64");
async function load(name) {
  if (cache.has(name)) return cache.get(name);
  const file = resolve(root, "client", name + ".ts"), source = readFileSync(file, "utf8");
  bindings.push({ path: "client/" + name + ".ts", sha256: createHash("sha256").update(source).digest("hex") });
  let compiled = stripTypeScriptTypes(source, { mode: "transform", sourceUrl: file });
  const dependencies = new Map();
  for (const match of compiled.matchAll(/(?:import|export)\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/g)) {
    const names = dependencies.get(match[2]) ?? new Set();
    for (const entry of match[1].split(",")) names.add(entry.trim().split(/\s+as\s+/)[0]);
    dependencies.set(match[2], names);
  }
  for (const [path, names] of dependencies) {
    const portSource = path === "./config-directory" ? (await load("config-directory")).url : dataUrl([...names].map(name => "export const " + name + " = class {}; ").join("\n"));
    compiled = compiled.replaceAll('from "' + path + '"', 'from "' + portSource + '"').replaceAll("from '" + path + "'", "from '" + portSource + "'");
  }
  const url = dataUrl(compiled), exports = await import(url), result = { url, exports }; cache.set(name, result); return result;
}
const { ConfigurationDirectoryChange } = (await load("config-directory-transition")).exports;
const { FileSettings } = (await load("file-settings")).exports;
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };
const selection = (owner = "old", configDir = ".obsidian", root = "/vault") => ({ root, name: "Fixture", files: [], plugins: [], configurationOwner: owner, configDir });
const results = [];
{
  const file = resolve(root, "client/editor-host.ts"), source = readFileSync(file, "utf8");
  bindings.push({ path: "client/editor-host.ts", sha256: createHash("sha256").update(source).digest("hex") });
  const transformed = stripTypeScriptTypes(source, { mode: "transform", sourceUrl: file });
  const extract = name => {
    let start = transformed.indexOf("async function " + name + "("); if (start < 0) start = transformed.indexOf("function " + name + "(");
    assert.ok(start >= 0, name);
    for (let end = transformed.indexOf("}", start); end >= 0; end = transformed.indexOf("}", end + 1)) {
      const value = transformed.slice(start, end + 1);
      try { new vm.Script("(" + value + ")"); return value; } catch {}
    }
    throw Error("No complete function " + name);
  };
  const state = { changingVault: false, metadataResumes: 0, autosaveResumes: 0 };
  Object.assign(state, { vault: { rootPath: "/vault", resources: { resume() {} } }, workspace: { leaves: () => [] }, metadataCache: { resume() { state.metadataResumes++; } }, markdownAutosave: { resume() { state.autosaveResumes++; } }, core: { trigger() {} } });
  const ports = vm.runInNewContext(["suspendEditing", "resumeEditing", "resumeAfterCancelledClose"].map(extract).join("\n") + "\n({suspendEditing,resumeAfterCancelledClose})", { app: () => state, plugins: () => ({ restoreEnabled: async () => {} }), MarkdownView: class {}, document: { body: { classList: { add() {}, remove() {} } } } });
  let live = selection();
  const change = new ConfigurationDirectoryChange({ current: () => live, prepare: async (old, configDir) => ({ ...old, configDir, token: "one-use", exists: true }), cancel: async () => {}, leave: async () => ports.suspendEditing(), commit: async () => { throw Error("response lost"); }, reconcile: async () => { throw Error("selection unavailable"); }, accept: async value => { live = value; }, resume: async () => {}, lock: () => ports.suspendEditing() });
  await assert.rejects(change.run(".alternate"), /could not be confirmed/);
  const lockedAfterUnknownCommit = state.changingVault;
  await ports.resumeAfterCancelledClose();
  results.push({ case: "unconfirmed-lock-followed-by-real-close-veto-resume", lockedAfterUnknownCommit, lockedAfterCloseVeto: state.changingVault, metadataResumes: state.metadataResumes, autosaveResumes: state.autosaveResumes });
  assert.equal(lockedAfterUnknownCommit, true); assert.equal(state.changingVault, false);
}
for (const mode of ["foreign-root", "newer-same-root-owner"]) {
  const gate = deferred(), calls = [], original = selection(); let live = original;
  const lifecycle = {
    current: () => live,
    prepare: async (old, configDir) => ({ ...old, configDir, token: "one-use", exists: true }),
    cancel: async () => calls.push("cancel"), leave: async () => calls.push("leave"),
    commit: async () => { calls.push("commit-waiting"); await gate.promise; return selection("old-commit", ".alternate"); },
    reconcile: async () => { throw Error("unused"); },
    accept: async value => { calls.push("accept"); live = value; }, resume: async () => calls.push("resume"), lock: () => calls.push("lock")
  };
  const change = new ConfigurationDirectoryChange(lifecycle), pending = change.run(".alternate");
  while (!calls.includes("commit-waiting")) await Promise.resolve();
  const intervening = mode === "foreign-root" ? selection("newer", ".obsidian", "/other") : selection("newer", ".third");
  live = intervening; gate.resolve(); await pending;
  results.push({ case: mode + "-during-held-commit", intervening: { root: intervening.root, configDir: intervening.configDir, owner: intervening.configurationOwner }, final: { root: live.root, configDir: live.configDir, owner: live.configurationOwner }, calls, staleAcknowledgementAdopted: live.configurationOwner === "old-commit" });
  assert.equal(live.configurationOwner, "old-commit", "Characterize the actual current defect, not the desired fixed behavior");
}
{
  let live = selection(), row, document = { defaultView: { closed: false }, createElement: () => ({ setAttribute() {}, className: "", textContent: "", hidden: false }) };
  const tab = Object.create(FileSettings.prototype);
  Object.assign(tab, { app: { vault: { configDir: ".obsidian" } }, owner: () => true, controls: new Set(), configurationRestart: false, configurationFailure: "", containerEl: { contains: element => row?.element === element } });
  const mount = () => {
    if (row) row.dispose(); tab.owner = () => true;
    const element = { ownerDocument: document, dataset: {}, isConnected: true, closest: () => null }, input = { value: "", disabled: false, setAttribute() {} }, button = { disabled: false };
    const text = { inputEl: input, setPlaceholder() { return this; }, setValue(value) { input.value = value; return this; }, onChange(callback) { this.change = callback; return this; } };
    const component = { buttonEl: button, setButtonText() { return this; }, onClick(callback) { this.click = callback; return this; } };
    const setting = { settingEl: element, infoEl: { append() {} }, addText(callback) { callback(text); return this; }, addButton(callback) { callback(component); return this; } };
    row = { element, input, button, text, component }; row.dispose = tab.renderConfigDirectory(setting);
  };
  const lifecycle = {
    current: () => live, prepare: async (old, configDir) => ({ ...old, configDir, token: "one-use", exists: true }), cancel: async () => {},
    leave: async () => row.dispose(), commit: async () => { throw Error("stored preference denied"); }, reconcile: async () => live,
    accept: async value => { live = value; }, resume: async () => {}, lock: () => {}
  };
  const change = new ConfigurationDirectoryChange(lifecycle);
  tab.restartConfiguration = async (value, owned) => { try { await change.run(value, owned); } catch (error) { mount(); throw error; } };
  mount(); row.input.value = ".alternate"; row.text.change(".alternate"); const wanted = row.input.value;
  await row.component.click();
  results.push({ case: "rejected-commit-widget-reopened", wanted, displayed: row.input.value, relaunchDisabled: row.button.disabled, failure: tab.configurationFailure, draftLost: row.input.value !== wanted });
  assert.equal(row.input.value, ""); assert.equal(row.button.disabled, true);
}
console.log(JSON.stringify({ kind: "read-only current-source characterization", limits: "Pure actual model/widget execution with declared transport/DOM ports; no hosts, app build, network, OS UI or tests/source edits. Ordinary UI root chooser already waits for whenIdle; held-commit races characterize the remaining model/provider lease boundary.", bindings, results }, null, 2));
