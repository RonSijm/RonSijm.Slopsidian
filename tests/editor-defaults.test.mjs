const flattenSettings = items => items.flatMap(item => item.items ? flattenSettings(item.items) : [item]);
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { errorLogStub } from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
let directory, feature;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(root, ".runtime", "editor-default-tests-"));
  const outfile = join(directory, "feature.mjs");
  await build({ stdin: { contents: 'export * from "./client/editor-defaults"; export { EditorSpellcheckSettings } from "./client/editor-spellcheck"; export { Vault } from "./client/vault";', resolveDir: root, loader: "ts" }, outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent", plugins: [errorLogStub] });
  feature = await import(pathToFileURL(outfile));
});
after(async () => {
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/editor-default-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

function fixture() {
  const calls = [], applied = [], tab = Object.create(feature.EditorSpellcheckSettings.prototype);
  const app = { vault: { rootPath: "A", getConfig: key => tab.document.data[key] }, changingVault: false, workspace: { applyDefaultEditingMode(value) { applied.push(value); } }, configuration: {
    async write(previous, data) { const saved = { ...previous, data, version: String(calls.length + 2) }; calls.push({ previous, saved }); return saved; },
  } };
  const ownerDocument = { createElement() { return { hidden: true, setAttribute() {} }; } };
  Object.assign(tab, { app, document: { id: "app", root: "A", version: "1", data: { future: { keep: [false, "λ"] }, pluginPreference: "unchanged" } },
    unwatch: () => {}, generation: 1, writes: Promise.resolve(), saving: 0, containerEl: { isConnected: true, ownerDocument }, refreshDomState() {} });
  return { tab, app, calls, applied, ownerDocument };
}

test("native defaults and explicit false values are projected without changing authored or future configuration", () => {
  assert.deepEqual(feature.EDITOR_DEFAULT_PREFERENCES, { defaultViewMode: "source", livePreview: true, autoConvertHtml: true });
  assert.deepEqual(feature.readEditorDefaultPreferences({}), feature.EDITOR_DEFAULT_PREFERENCES);
  const data = { defaultViewMode: "preview", livePreview: false, autoConvertHtml: false, future: { keep: true } }, before = structuredClone(data);
  assert.deepEqual(feature.readEditorDefaultPreferences(data), { defaultViewMode: "preview", livePreview: false, autoConvertHtml: false });
  assert.deepEqual(data, before);
  for (const key of ["defaultViewMode", "livePreview", "autoConvertHtml"]) {
    assert.deepEqual(feature.editorDefaultPreference(key, undefined), { value: feature.EDITOR_DEFAULT_PREFERENCES[key], valid: true });
    for (const value of [null, 0, 1, "false", [], {}]) {
      assert.deepEqual(feature.editorDefaultPreference(key, value), { value: feature.EDITOR_DEFAULT_PREFERENCES[key], valid: false });
      assert.throws(() => feature.validateEditorDefaultPreference(key, value));
    }
    assert.throws(() => feature.validateEditorDefaultPreference(key, undefined));
  }
  for (const key of ["constructor", "__proto__", "mode", "source", "unknown"]) {
    assert.equal(feature.isEditorDefaultPreference(key), false); assert.throws(() => feature.validateEditorDefaultPreference(key, true), /not supported/);
  }
});

test("the actual Editor page serializes native defaults through current versions and applies editing changes only after acceptance", async () => {
  const f = fixture(), original = structuredClone(f.tab.document.data);
  await Promise.all([f.tab.setControlValue("defaultViewMode", "preview"), f.tab.setControlValue("livePreview", false), f.tab.setControlValue("autoConvertHtml", false)]);
  assert.deepEqual(f.calls.map(call => call.previous.version), ["1", "2", "3"]);
  assert.deepEqual(f.applied, [false]);
  assert.deepEqual(f.tab.document.data, { ...original, defaultViewMode: "preview", livePreview: false, autoConvertHtml: false });
  assert.equal(f.tab.getControlValue("defaultViewMode"), "preview"); assert.equal(f.tab.getControlValue("livePreview"), false);
  for (const [key, value] of [["defaultViewMode", "reading"], ["livePreview", "source"], ["autoConvertHtml", 1]]) { await assert.rejects(f.tab.setControlValue(key, value)); }
  assert.equal(f.calls.length, 3); assert.deepEqual(f.applied, [false]);
});

test("the actual Vault getter exposes native absent defaults, exact explicit false and unrelated undefined keys", () => {
  const data = {}, vault = Object.assign(Object.create(feature.Vault.prototype), { rootPath: "A", readConfiguration: key => data[key] });
  assert.equal(vault.getConfig("defaultViewMode"), "source"); assert.equal(vault.getConfig("livePreview"), true); assert.equal(vault.getConfig("autoConvertHtml"), true);
  Object.assign(data, { defaultViewMode: "preview", livePreview: false, autoConvertHtml: false, future: { keep: true } });
  assert.equal(vault.getConfig("defaultViewMode"), "preview"); assert.equal(vault.getConfig("livePreview"), false); assert.equal(vault.getConfig("autoConvertHtml"), false);
  assert.equal(vault.getConfig("future"), data.future); assert.equal(vault.getConfig("unknown"), undefined);
});

test("rejected versions, queued retired pages and an owner changing during the write cannot apply a live mode change", async () => {
  const f = fixture(), before = f.tab.document;
  f.app.configuration.write = async () => { throw new Error("Version conflict"); };
  await assert.rejects(f.tab.setControlValue("livePreview", false), /Version conflict/); assert.equal(f.tab.document, before); assert.deepEqual(f.applied, []);
  let release; f.tab.writes = new Promise(resolve => { release = resolve; });
  const queued = f.tab.setControlValue("livePreview", false); f.tab.generation++; release();
  await assert.rejects(queued, /inactive vault or page/); assert.equal(f.tab.document, before); assert.deepEqual(f.applied, []);
  f.app.configuration.write = async (previous, data) => { f.app.vault.rootPath = "B"; return { ...previous, data, version: "accepted-A" }; };
  await f.tab.setControlValue("livePreview", false);
  assert.equal(f.tab.document, before); assert.deepEqual(f.applied, []);
});

test("an acknowledged Editor write cannot apply an editing flag superseded by a newer accepted preference", async () => {
  const f = fixture(); f.app.vault.getConfig = () => true;
  await f.tab.setControlValue("livePreview", false);
  assert.equal(f.calls.length, 1); assert.deepEqual(f.applied, []);
});

test("native settings definitions expose source/preview and live-preview/source choices and a true-default conversion toggle", async () => {
  const f = fixture(), definitions = flattenSettings(f.tab.getSettingDefinitions());
  assert.equal(definitions[0].name, "Always focus new tabs");
  assert.equal(definitions[1].name, "Default view for new tabs");
  assert.deepEqual(definitions[1].control.options, { source: "Editing view", preview: "Reading view" });
  const row = definitions.find(row => row.name === "Default editing mode"), component = {
    options: {}, addOption(key, text) { this.options[key] = text; return this; }, setValue(value) { this.value = value; return this; }, onChange(callback) { this.callback = callback; return this; },
  };
  const setting = { settingEl: { dataset: {}, isConnected: true, ownerDocument: f.ownerDocument }, infoEl: { append() {} }, addDropdown(callback) { callback(component); } };
  const dispose = row.render(setting);
  assert.equal(setting.settingEl.dataset.settingKey, "livePreview"); assert.equal(component.value, "live-preview");
  assert.deepEqual(component.options, { "live-preview": "Live Preview", source: "Source mode" });
  await component.callback("source"); assert.deepEqual(f.applied, [false]);
  dispose(); await assert.rejects(component.callback("live-preview"), /inactive page or vault/); assert.equal(f.calls.length, 1);
  const convert = definitions.find(row => row.control?.key === "autoConvertHtml");
  assert.equal(convert.name, "Convert pasted HTML to Markdown"); assert.equal(convert.control.defaultValue, true);
  assert.match(convert.desc, /Ctrl\/Cmd\+Shift\+V/);
});

test("malformed imported defaults use a described bounded fallback until an explicit valid choice", () => {
  const f = fixture(), data = f.tab.document.data; Object.assign(data, { defaultViewMode: "foreign", livePreview: "false", autoConvertHtml: null });
  const before = structuredClone(data), rows = flattenSettings(f.tab.getSettingDefinitions());
  for (const [key, name] of [["defaultViewMode", "Default view for new tabs"], ["livePreview", "Default editing mode"], ["autoConvertHtml", "Convert pasted HTML to Markdown"]]) {
    assert.equal(f.tab.getControlValue(key), feature.EDITOR_DEFAULT_PREFERENCES[key]); assert.match(rows.find(row => row.name === name).desc, /saved value is invalid/);
  }
  assert.deepEqual(data, before);
});
