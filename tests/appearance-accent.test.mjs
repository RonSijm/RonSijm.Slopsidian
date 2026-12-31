import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url)), originalDocument = globalThis.document;
let directory, feature;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime", "appearance-accent-tests-"));
  const outfile = join(directory, "feature.mjs");
  await build({ stdin: { contents: 'export * from "./client/appearance-model"; export { Appearance } from "./client/appearance";', resolveDir: root, loader: "ts" }, outfile, bundle: true, platform: "node", format: "esm", external: ["electron"], banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' }, logLevel: "silent" });
  feature = await import(pathToFileURL(outfile));
});
after(async () => {
  globalThis.document = originalDocument;
  if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/appearance-accent-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

class Style {
  values = new Map();
  getPropertyValue(key) { return this.values.get(key)?.value ?? ""; }
  getPropertyPriority(key) { return this.values.get(key)?.priority ?? ""; }
  setProperty(key, value, priority = "") { this.values.set(key, { value: String(value), priority }); }
  removeProperty(key) { const before = this.getPropertyValue(key); this.values.delete(key); return before; }
}
function fixture(data = {}) {
  const writes = [], events = [], defaults = new Map([["--accent-h", "120"], ["--accent-s", "50%"], ["--accent-l", "40%"]]);
  const listeners = new Set(), frames = new Map(); let frame = 0;
  const style = new Style(), attributes = new Map(), head = { nodes: [], append(...nodes) { this.nodes.push(...nodes); } }, body = { style, classList: { toggle() {} },
    getAttribute: key => attributes.get(key) ?? null, setAttribute: (key, value) => attributes.set(key, String(value)), removeAttribute: key => attributes.delete(key) };
  const doc = { body, documentElement: { classList: { toggle() {} } }, head, hidden: false, activeElement: null,
    createElement() { return { dataset: {}, textContent: "", hidden: true, setAttribute() {}, remove() { head.nodes = head.nodes.filter(node => node !== this); } }; },
    defaultView: { getComputedStyle: () => ({ getPropertyValue: key => style.getPropertyValue(key) || defaults.get(key) || "" }), requestAnimationFrame(fn) { const id = ++frame; frames.set(id, fn); return id; }, cancelAnimationFrame(id) { frames.delete(id); } },
  };
  globalThis.document = doc;
  const app = { vault: { rootPath: "A", readOnly: false, adapter: { stat: async () => null, list: async () => ({ files: [], folders: [] }) } }, changingVault: false,
    workspace: { getLeavesOfType: () => [], on(event, callback) { const ref = {event,callback}; listeners.add(ref); return ref; }, offref(ref) { listeners.delete(ref); }, trigger(event) { events.push(event); for (const ref of listeners) if (ref.event === event) ref.callback(); } }, configuration: {
      async write(previous, next) { const saved = { ...previous, version: String(writes.length + 2), data: next }; writes.push({ previous, saved }); return saved; },
    } };
  const appearance = Object.assign(Object.create(feature.Appearance.prototype), {
    app, document: { id: "appearance", root: "A", version: "1", data: { future: { keep: [1, "λ"] }, ...data } },
    containerEl: { isConnected: true, ownerDocument: doc, contains: () => false }, assetEpoch: 0, pageEpoch: 0, styles: [], accentStyles: null, writes: Promise.resolve(),
    assets: { themes: [], snippets: [] }, watching: false, stopConfigurationWatch: null, assetTimer: null, resourcePaths: [], assetSignature: null,
    mode: "obsidian", system: { matches: false }, inventoryFailure: "", failure: "", catalog: null, catalogQuery: "", catalogStatus: "", catalogBusy: false, reviewed: null,
    refreshDomState() {}, update() {},
  });
  return { appearance, app, doc, style, defaults, writes, events, listeners, frames, frame() { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(fn => fn()); } };
}

test("accent RGB projection matches native integer HSL and the exact weighted brightness boundary", () => {
  for (const [value, expected] of [
    ["#ff0000", { hex: "#ff0000", h: 0, s: 100, l: 50, invertedText: false }],
    ["00ff00", { hex: "#00ff00", h: 120, s: 100, l: 50, invertedText: false }],
    ["#0000FFFF", { hex: "#0000ff", h: 240, s: 100, l: 50, invertedText: false }],
    ["#959595", { hex: "#959595", h: 0, s: 0, l: 58, invertedText: false }],
    ["#969696", { hex: "#969696", h: 0, s: 0, l: 59, invertedText: true }],
    ["#ffffff00", { hex: "#ffffff", h: 0, s: 0, l: 100, invertedText: true }],
  ]) { assert.deepEqual(feature.appearanceAccent(value), expected); }
  for (const value of [undefined, null, true, 0, "", "#fff", "#12345", "#1234567", "#123456789", "red", "rgb(1,2,3)", "#112233;--text-normal:red", " #112233"]) assert.equal(feature.appearanceAccent(value), null);
  assert.equal(feature.appearanceAccentFromHsl("120", "50%", "40%"), "#339933");
  assert.equal(feature.appearanceAccentFromHsl("360", "100%", "50%"), "#ff0000");
  assert.equal(feature.appearanceAccentFromHsl("0", "0%", "100%"), "#ffffff");
  assert.equal(feature.appearanceAccentFromHsl("", "50%", "40%"), null);
});

test("imported accents retain source spelling and unknown data; malformed accents inherit the theme without a write", () => {
  for (const accentColor of ["AABBCC80", null, "red", { future: true }, "#fff"]) {
    const data = { accentColor, other: { unchanged: true } }, before = structuredClone(data), options = feature.appearanceOptions(data);
    assert.equal(options.accentColor, accentColor === "AABBCC80" ? accentColor : ""); assert.deepEqual(data, before);
  }
  const f = fixture({ accentColor: "unsupported imported value" }), before = structuredClone(f.appearance.document.data);
  f.appearance.applyStyles([]); assert.equal(f.appearance.getAccentColor(), "#339933"); assert.equal(f.style.values.size, 0); assert.equal(f.doc.body.getAttribute("data-appearance-accent"), null);
  assert.deepEqual(f.appearance.document.data, before); assert.equal(f.writes.length, 0);
});

test("versioned accent changes apply native body tokens and Restore returns the current theme without changing other preferences", async () => {
  const f = fixture({ cssTheme: "", enabledCssSnippets: [], interfaceFontFamily: "Georgia", baseFontSize: 19 }), original = structuredClone(f.appearance.document.data);
  await Promise.all([f.appearance.setControlValue("accentColor", "#ffff00"), f.appearance.setControlValue("accentColor", "#ff0000")]);
  assert.deepEqual(f.writes.map(write => write.previous.version), ["1", "2"]);
  assert.equal(f.style.getPropertyValue("--accent-h"), "0"); assert.equal(f.style.getPropertyValue("--accent-s"), "100%"); assert.equal(f.style.getPropertyValue("--accent-l"), "50%");
  assert.equal(f.style.getPropertyValue("--text-on-accent"), ""); assert.equal(f.appearance.getAccentColor(), "#ff0000");
  assert.equal(f.doc.body.getAttribute("data-appearance-accent"), "");
  await f.appearance.setControlValue("accentColor", "#ffffff"); assert.equal(f.style.getPropertyValue("--text-on-accent"), "var(--text-on-accent-inverted)");
  f.defaults.set("--accent-h", "240"); f.defaults.set("--accent-s", "100%"); f.defaults.set("--accent-l", "50%");
  await f.appearance.setControlValue("accentColor", "");
  assert.equal(f.appearance.getAccentColor(), "#0000ff"); assert.equal(f.style.values.size, 0); assert.equal(f.doc.body.getAttribute("data-appearance-accent"), null);
  assert.deepEqual(f.appearance.document.data, { ...original, accentColor: "" });
});

test("failed/conflicting and retired-vault writes keep accepted accent styles and source baselines", async () => {
  const f = fixture({ accentColor: "#112233" }); f.appearance.applyStyles([]); const before = f.appearance.document;
  f.app.configuration.write = async () => { throw new Error("Version conflict"); };
  await assert.rejects(f.appearance.setControlValue("accentColor", "#ffffff"), /Version conflict/);
  assert.equal(f.appearance.document, before); assert.equal(f.appearance.getAccentColor(), "#112233"); assert.equal(f.style.getPropertyValue("--accent-h"), "210");
  for (const value of [undefined, null, "#fff", "rgb(1,2,3)", false]) await assert.rejects(f.appearance.setControlValue("accentColor", value), /valid RGB/);
  f.app.configuration.write = async (previous, data) => { f.app.vault.rootPath = "B"; return { ...previous, version: "old-vault-accepted", data }; };
  await assert.rejects(f.appearance.setControlValue("accentColor", "#ffffff"), /inactive vault/);
  assert.equal(f.appearance.document, before); assert.equal(f.style.getPropertyValue("--accent-h"), "210");
});

test("teardown removes only matching owned inline values and preserves plugin priority overrides", () => {
  const f = fixture({ accentColor: "#ffffff" });
  f.doc.body.setAttribute("data-appearance-accent", "prior-owner");
  f.style.setProperty("--accent-s", "20%", "important"); f.appearance.applyStyles([]);
  f.style.setProperty("--accent-h", "0", "important"); f.style.setProperty("--text-on-accent", "var(--text-on-accent-inverted)", "important");
  f.appearance.clear();
  assert.equal(f.style.getPropertyValue("--accent-h"), "0"); assert.equal(f.style.getPropertyPriority("--accent-h"), "important");
  assert.equal(f.style.getPropertyValue("--accent-s"), "20%"); assert.equal(f.style.getPropertyPriority("--accent-s"), "important");
  assert.equal(f.style.getPropertyValue("--accent-l"), ""); assert.equal(f.style.getPropertyPriority("--text-on-accent"), "important");
  assert.equal(f.doc.body.getAttribute("data-appearance-accent"), "prior-owner");
  f.appearance.document = { root: "A", data: { accentColor: "#112233" } }; f.appearance.applyStyles([]);
  f.doc.body.setAttribute("data-appearance-accent", "later-plugin"); f.appearance.clearAccent();
  assert.equal(f.doc.body.getAttribute("data-appearance-accent"), "later-plugin");
});

test("the actual Accent row exposes a native color component and a scoped guarded Restore action", async () => {
  const f = fixture(), rows = f.appearance.getSettingDefinitions()[0].items;
  assert.deepEqual(rows.slice(0, 3).map(row => row.name), ["Base color scheme", "Accent color", "Installed theme"]);
  const row = rows[1], attributes = new Map(), reset = { extraSettingsEl: { dataset: {}, setAttribute: (key, value) => attributes.set(key, value) }, setIcon(value) { this.icon = value; return this; }, setTooltip(value) { this.tooltip = value; return this; }, onClick(callback) { this.callback = callback; return this; }, setDisabled(value) { this.disabled = value; return this; } };
  const swatch = { colorPickerEl: { dataset: {}, setAttribute() {} }, setValue(value) { this.value = value; return this; }, onChange(callback) { this.callback = callback; return this; } };
  const setting = { settingEl: { dataset: {}, isConnected: true, ownerDocument: f.doc, classList: { add() {} } }, infoEl: { append() {} }, addExtraButton(callback) { callback(reset); }, addColorPicker(callback) { callback(swatch); } };
  const dispose = row.render(setting);
  assert.equal(setting.settingEl.dataset.settingKey, "accentColor"); assert.equal(reset.icon, "lucide-rotate-ccw"); assert.equal(attributes.get("aria-disabled"), "true"); assert.equal(swatch.value, "#339933");
  await reset.callback(); assert.equal(f.writes.length, 0, "An inactive Restore cannot normalize or rewrite preferences");
  await swatch.callback("#ffffff"); assert.equal(attributes.get("aria-disabled"), "false");
  await reset.callback(); assert.equal(attributes.get("aria-disabled"), "true"); assert.equal(swatch.value, "#339933");
  dispose(); await assert.rejects(swatch.callback("#112233"), /inactive page or vault/); assert.equal(f.writes.length, 2);
});

function accentRow(f) {
  const messages = [], attributes = new Map(), reset = {extraSettingsEl:{dataset:{},setAttribute:(key,value)=>attributes.set(key,value)},setIcon(){return this;},setTooltip(){return this;},onClick(callback){this.callback=callback;return this;}};
  const swatch = {colorPickerEl:{dataset:{},setAttribute(){}},setValue(value){this.value=value;return this;},onChange(callback){this.callback=callback;return this;}};
  const setting = {settingEl:{dataset:{},isConnected:true,ownerDocument:f.doc,classList:{add(){}}},infoEl:{append:node=>messages.push(node)},addExtraButton(callback){callback(reset);},addColorPicker(callback){callback(swatch);}};
  const dispose = f.appearance.getSettingDefinitions()[0].items.find(row=>row.name==='Accent color').render(setting);
  return{swatch,reset,setting,messages,dispose,async input(value){swatch.value=value;return swatch.callback(value);}};
}
const tick = () => new Promise(resolve=>setImmediate(resolve));
const gate = () => {let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};
test('an unresolved or closed Settings palette falls back to main styles while a ready surface keeps its media-specific palette',()=>{
  const f=fixture(),surface={body:{},defaultView:{closed:false,getComputedStyle:()=>({getPropertyValue:()=>''})}};f.appearance.containerEl.ownerDocument=surface;assert.equal(f.appearance.getAccentColor(),'#339933');surface.defaultView.getComputedStyle=()=>({getPropertyValue:key=>({'--accent-h':'240','--accent-s':'100%','--accent-l':'50%'}[key]??'')});assert.equal(f.appearance.getAccentColor(),'#0000ff');surface.defaultView.closed=true;assert.equal(f.appearance.getAccentColor(),'#339933');assert.equal(f.writes.length,0);
});
test('live palette changes update the mounted default swatch without saving and detach their observer and frames on cleanup',()=>{
  const f=fixture(),r=accentRow(f);f.defaults.set('--accent-h','240');f.app.workspace.trigger('css-change');f.frame();f.frame();assert.equal(r.swatch.value,'#333399');assert.equal(f.writes.length,0);assert.equal(f.listeners.size,1);f.app.workspace.trigger('css-change');assert.equal(f.frames.size,1);r.dispose();assert.equal(f.frames.size,0);assert.equal(f.listeners.size,0);f.defaults.set('--accent-h','0');f.app.workspace.trigger('css-change');assert.equal(r.swatch.value,'#333399');
});
test('an older acknowledgement and intervening CSS changes preserve the latest pending color choice',async()=>{
  const f=fixture(),r=accentRow(f),first=gate(),second=gate(),write=f.app.configuration.write;let calls=0;f.app.configuration.write=async(...args)=>{await (++calls===1?first:second).promise;return write(...args);};const a=r.input('#ff0000');await tick();const b=r.input('#0000ff');first.resolve();await a;f.app.workspace.trigger('css-change');f.frame();f.frame();assert.equal(f.appearance.document.data.accentColor,'#ff0000');assert.equal(r.swatch.value,'#0000ff');second.resolve();await b;assert.equal(r.swatch.value,'#0000ff');assert.deepEqual(f.writes.map(w=>w.saved.data.accentColor),['#ff0000','#0000ff']);r.dispose();
});
test('a failed latest choice stays visible through CSS changes and keeps the existing save-gated close failure',async()=>{
  const f=fixture({accentColor:'#112233'}),r=accentRow(f);f.app.configuration.write=async()=>{throw new Error('Version conflict');};await assert.rejects(r.input('#ffffff'),/Version conflict/);f.app.workspace.trigger('css-change');f.frame();f.frame();assert.equal(r.swatch.value,'#ffffff');assert.equal(r.messages[0].hidden,false);await assert.rejects(f.appearance.whenIdle(),/Version conflict/);assert.equal(f.appearance.document.data.accentColor,'#112233');r.dispose();
});
for(const owner of ['workspace','document','page','vault-transition'])test(`a retired ${owner} accent handler cannot save or refresh`,async()=>{
  const f=fixture(),r=accentRow(f),workspace=f.app.workspace;if(owner==='workspace')f.app.workspace={...workspace};else if(owner==='document')r.setting.settingEl.ownerDocument={};else if(owner==='page')f.appearance.pageEpoch++;else f.app.changingVault=true;await assert.rejects(r.input('#123456'),/inactive page or vault/);f.defaults.set('--accent-h','0');workspace.trigger('css-change');f.frame();f.frame();assert.equal(r.swatch.value,'#123456');assert.equal(f.writes.length,0);r.dispose();assert.equal(f.listeners.size,0);
});
