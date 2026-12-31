import assert from "node:assert/strict";
import { before, after, afterEach, test } from "node:test";
import { build, transform } from "esbuild";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { errorLogStub } from "./error-log-stub.mjs";

const root = fileURLToPath(new URL("../", import.meta.url)), realFetch = globalThis.fetch;
let temporary, api, hostParts, hostReady, restartCallback, captured;
const sha = value => createHash("sha256").update(value).digest("hex");
const currentPaths = ["client/config-directory.ts", "client/config-directory-transition.ts", "client/editor-host.ts", "client/file-settings.ts", "client/contracts.ts"];
const normalized = bytes => sha(bytes.toString("utf8").replaceAll("\r\n", "\n"));
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true });
  temporary = await mkdtemp(join(root, ".runtime", "config-directory-integration-tests-"));
  const outfile = join(temporary, "actual.cjs");
  const consumed = new Map(), capture = { name: "exact-integration-source-inputs", setup(builder) {
    builder.onLoad({ filter: /[\\/]client[\\/].*\.ts$/ }, async args => {
      if (args.namespace !== "file") return;
      const source = await readFile(args.path); consumed.set(relative(root, args.path).replaceAll("\\", "/"), source);
      return { contents: source.toString("utf8"), loader: "ts", resolveDir: dirname(args.path) };
    });
  } };
  const result = await build({ stdin: { contents: 'export {ConfigurationDirectoryChange} from "./client/config-directory-transition"; export {FileSettings} from "./client/file-settings"; export {requestJson,configureVaultConfiguration,configureVaultSource,getVaultSourceEpoch} from "./client/contracts";', resolveDir: root }, outfile, bundle: true, packages: "external", platform: "node", format: "cjs", target: "es2022", metafile: true, logLevel: "silent", plugins: [capture, errorLogStub] });
  api = createRequire(import.meta.url)(outfile);
  const sources = await Promise.all(currentPaths.map(async path => { const bytes = consumed.get(path) ?? await readFile(join(root, path)); return { path, bytes: bytes.length, rawSha256: sha(bytes), normalizedSha256: normalized(bytes), source: bytes }; }));
  const editor = sources.find(entry => entry.path === "client/editor-host.ts");
  const javascript = (await transform(editor.source.toString("utf8"), { loader: "ts", target: "es2022", format: "esm" })).code;
  // Extract complete unchanged production bodies, not rewritten lifecycle logic.
  const complete = (start, expression) => {
    assert.ok(start >= 0, "Locate the actual production body");
    for (let end = javascript.indexOf("}", start); end >= 0; end = javascript.indexOf("}", end + 1)) {
      const source = javascript.slice(start, end + 1);
      try { new vm.Script(expression ? "(" + source + ")" : source); return source; } catch {}
    }
    throw Error("No complete production body at " + start);
  };
  const functionBody = name => {
    let start = javascript.indexOf("async function " + name + "("); if (start < 0) start = javascript.indexOf("function " + name + "(");
    return complete(start, true);
  };
  const initializerStart = javascript.indexOf("const configurationChange =");
  let initializer;
  for (let end = javascript.indexOf(";", initializerStart); end >= 0; end = javascript.indexOf(";", end + 1)) {
    const source = javascript.slice(initializerStart, end + 1);
    try { new vm.Script(source); initializer = source; break; } catch {}
  }
  assert.ok(initializer);
  const names = ["setVault", "prepareVaultChange", "drainVaultChange", "suspendEditing", "resumeEditing", "resumeAfterCancelledClose"];
  hostReady = functionBody("vaultReady");
  const lock = javascript.match(/let configurationRestartLock[^;]*;/)?.[0] ?? "let configurationRestartLock = null;";
  hostParts = [lock, ...names.map(functionBody), initializer, "({configurationChange,setVault,prepareVaultChange,drainVaultChange,suspendEditing,resumeEditing,resumeAfterCancelledClose,getLock:()=>configurationRestartLock})"].join("\n");
  const widgetStart = javascript.indexOf("fileSettings = new FileSettings(");
  restartCallback = complete(javascript.indexOf("async", widgetStart), true);
  captured = { sources, esbuildInputs: Object.keys(result.metafile.inputs), consumedClientInputs: [...consumed].sort(([a], [b]) => a.localeCompare(b)).map(([path, bytes]) => ({ path, bytes: bytes.length, rawSha256: sha(bytes), normalizedSha256: normalized(bytes) })), generatedBundleSha256: sha(await readFile(outfile)), extractedHostBodies: names, productionHostInitializer: initializer, productionRestartCallback: restartCallback };
});
afterEach(() => { globalThis.fetch = realFetch; api.configureVaultSource(null); api.configureVaultConfiguration(null); });
after(async () => {
  if (process.env.CONFIG_DIRECTORY_INTEGRATION_EVIDENCE && captured) {
    const output = resolve(process.env.CONFIG_DIRECTORY_INTEGRATION_EVIDENCE), allowed = resolve(root, ".runtime/roadmap-config-references-2026-12-30a");
    assert.equal(dirname(output), allowed); assert.match(output.slice(allowed.length + 1), /^integration-regressions-[^\\/]+$/);
    await mkdir(output);
    for (const entry of captured.sources) { const path = join(output, entry.path); await mkdir(dirname(path), { recursive: true }); await writeFile(path, entry.source); }
    const own = await readFile(fileURLToPath(import.meta.url)); await writeFile(join(output, "config-directory-integration.test.mjs"), own);
    const unchanged = await Promise.all(captured.sources.map(async entry => ({ path: entry.path, unchanged: sha(await readFile(join(root, entry.path))) === entry.rawSha256 })));
    await writeFile(join(output, "source-binding.json"), JSON.stringify({ kind: "current actual-source integration regressions", sources: captured.sources.map(({ source, ...entry }) => entry), test: { rawSha256: sha(own), normalizedSha256: normalized(own), bytes: own.length }, esbuildInputs: captured.esbuildInputs, consumedClientInputs: captured.consumedClientInputs, generatedBundleSha256: captured.generatedBundleSha256, extractedHostBodies: captured.extractedHostBodies, unchanged, before: { kind: "prior source-bound characterization only", sourceRawSha256: { "client/config-directory-transition.ts": "90679caaa6d4228acb8c2ac4caf3b586ca63cf30844fdac48d037652d78f25e5", "client/config-directory.ts": "606fbedf2bad4c55ebd6056fc53ebd08e2423df8ace29ba6bc865a0e11f41c00", "client/file-settings.ts": "dc689cc0400063b15dcaa06af22c4c3cface5f9581193614a4c565c0692aa972", "client/editor-host.ts": "1ad05597957b56c547e417856937aa77256239d45699675f264cfd248694b7dd" }, note: "No exact pre-audit-correction bytes were retained. No reconstructed before source or replay claim. Immutable C2 feature baseline remains distinct." }, limits: "Actual transition/widget plus complete actual editor-host bodies/initializer with declared application, transport, DOM and Settings surface ports. No native/browser UI host, OS focus, physical close timing, deployment or full original parity is established." }, null, 2) + "\n");
  }
  if (temporary) { assert.match(relative(root, temporary).replaceAll("\\", "/"), /^\.runtime\/config-directory-integration-tests-[^/]+$/); await rm(temporary, { recursive: true }); }
});
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const snapshot = (owner = "old", configDir = ".obsidian", root = "/vault") => ({ root, name: "Fixture", files: [], plugins: [], configDir, configurationOwner: owner });
async function until(predicate) { for (let step = 0; step < 100; step++) { if (predicate()) return; await Promise.resolve(); } assert.fail("The owned async boundary did not start"); }
function fixture() {
  const calls = [], old = { ...snapshot(), sourceEpoch: 1 };
  const state = { live: old, authoritative: snapshot(), prepareGate: null, commitGate: null, reconcileGate: null, commitError: null, reconcileError: null, preparation: null, commitReceipt: null, reconcileReceipt: null, owned: true };
  let sequence = 0;
  const lifecycle = {
    current: () => state.live,
    prepare: async (selection, configDir) => { calls.push("prepare"); if (state.prepareGate) await state.prepareGate.promise; return state.preparation ?? { root: selection.root, configurationOwner: selection.configurationOwner, configDir, token: "one-use-" + ++sequence, exists: true }; },
    cancel: async () => { calls.push("cancel"); },
    leave: async () => { calls.push("leave"); },
    commit: async preparation => { calls.push("commit"); if (state.commitGate) await state.commitGate.promise; if (state.commitError) throw state.commitError; state.authoritative = state.commitReceipt ?? snapshot("new", preparation.configDir); return state.authoritative; },
    reconcile: async () => { calls.push("reconcile"); if (state.reconcileGate) await state.reconcileGate.promise; if (state.reconcileError) throw state.reconcileError; return state.reconcileReceipt ?? state.authoritative; },
    accept: async value => { calls.push("accept"); state.live = { ...value, sourceEpoch: state.live.sourceEpoch }; },
    resume: async () => { calls.push("resume"); }, lock: message => { calls.push("lock"); state.lock = message; }
  };
  return { calls, state, old, lifecycle, change: new api.ConfigurationDirectoryChange(lifecycle), run(value = ".alternate") { return this.change.run(value, () => state.owned); } };
}
const changes = {
  "foreign root": f => { f.state.live = { ...snapshot("newer", ".obsidian", "/other"), sourceEpoch: 2 }; },
  "new same-root owner": f => { f.state.live = { ...snapshot("newer", ".third"), sourceEpoch: 1 }; },
  "same-provider epoch": f => { f.state.live = { ...f.state.live, sourceEpoch: 2 }; }
};
for (const outcome of ["success", "error"]) for (const [label, change] of Object.entries(changes)) test(`held commit ${outcome} retains a ${label} without adopting, resuming, locking or replaying`, async () => {
  const f = fixture(); f.state.commitGate = deferred(); if (outcome === "error") f.state.commitError = Error("late commit refusal");
  const pending = f.run(); await until(() => f.calls.includes("commit")); change(f); const newer = f.state.live;
  f.state.commitGate.resolve(); await assert.rejects(pending, /vault|provider|selection/i);
  assert.equal(f.state.live, newer); assert.deepEqual(f.calls, ["prepare", "leave", "commit"]); assert.equal(f.change.busy, false);
});
for (const outcome of ["success", "error"]) for (const [label, change] of Object.entries(changes)) test(`held reconciliation ${outcome} cannot affect a ${label}`, async () => {
  const f = fixture(); f.state.commitError = Error("commit response lost"); f.state.reconcileGate = deferred(); f.state.authoritative = snapshot("new", ".alternate");
  if (outcome === "error") f.state.reconcileError = Error("late reconciliation transport refusal");
  const pending = f.run(); await until(() => f.calls.includes("reconcile")); change(f); const newer = f.state.live;
  f.state.reconcileGate.resolve(); await assert.rejects(pending, /vault|provider|selection/i);
  assert.equal(f.state.live, newer); assert.deepEqual(f.calls, ["prepare", "leave", "commit", "reconcile"]); assert.equal(f.change.busy, false);
});
for (const [label, preparation] of [
  ["foreign root", { root: "/other", configurationOwner: "old", configDir: ".alternate", token: "one", exists: true }],
  ["wrong selected folder", { root: "/vault", configurationOwner: "old", configDir: ".third", token: "one", exists: true }],
  ["foreign owner", { root: "/vault", configurationOwner: "newer", configDir: ".alternate", token: "one", exists: true }],
  ["missing token", { root: "/vault", configurationOwner: "old", configDir: ".alternate", token: "", exists: true }],
  ["unsupported existence", { root: "/vault", configurationOwner: "old", configDir: ".alternate", token: "one", exists: 1 }]
]) test(`malformed preparation ${label} never closes or commits`, async () => {
  const f = fixture(); f.state.preparation = preparation; await assert.rejects(f.run(), /invalid.*preparation/i);
  assert.deepEqual(f.calls, ["prepare", "cancel"]); assert.equal(f.state.live, f.old);
});
const malformed = [
  ["object owner", { configurationOwner: { owner: "new" } }], ["numeric owner", { configurationOwner: 5 }],
  ["unchanged owner", { configurationOwner: "old" }], ["missing files", { files: null }],
  ["invalid folder", { configDir: "../outside" }], ["foreign root", { root: "/other" }]
];
for (const [label, delta] of malformed) test(`malformed commit ${label} is reconciled before any adoption`, async () => {
  const f = fixture(); f.state.commitReceipt = { ...snapshot("new", ".alternate"), ...delta }; f.state.reconcileReceipt = snapshot();
  await assert.rejects(f.run(), /acknowledge|configuration/i);
  assert.deepEqual(f.calls, ["prepare", "leave", "commit", "reconcile", "resume"]); assert.equal(f.state.live, f.old);
});
for (const [label, delta] of malformed.filter(([name]) => name !== "unchanged owner")) test(`malformed authoritative ${label} keeps editing locked without adopting`, async () => {
  const f = fixture(); f.state.commitError = Error("response lost"); f.state.reconcileReceipt = { ...snapshot("new", ".alternate"), ...delta };
  await assert.rejects(f.run(), /could not be confirmed/);
  assert.deepEqual(f.calls, ["prepare", "leave", "commit", "reconcile", "lock"]); assert.equal(f.state.live, f.old);
});

function hostFixture() {
  const calls = [], state = { selection: snapshot(), authoritative: snapshot(), sourceEpoch: 1, commitError: null, reconcileError: null, appRestoreError: null, appRestoreGate: null, editable: true, resourcesSuspended: false, metadataPaused: false, autosaveSuspended: false, resumes: 0, pluginRestores: 0 };
  class MarkdownView { constructor() { this.containerEl = { inert: false }; this.editor = { setEditable: value => { state.editable = value; } }; } getMode() { return "source"; } }
  const view = new MarkdownView(), leaf = { view, session: {}, updateHeader() {} };
  const app = {
    changingVault: false,
    vault: { ...state.selection, rootPath: state.selection.root, readOnly: false, resources: { suspend() { calls.push("resources-suspend"); state.resourcesSuspended = true; }, resume() { calls.push("resources-resume"); state.resourcesSuspended = false; } }, beginSelection() { calls.push("begin-selection"); } },
    workspace: { leaves: () => [leaf], async whenIdle() { calls.push("workspace-idle"); }, async saveLayoutBeforeVaultChange() { calls.push("layout-save"); } },
    markdownAutosave: { async suspend() { calls.push("autosave-suspend"); state.autosaveSuspended = true; }, resume() { calls.push("autosave-resume"); state.autosaveSuspended = false; } },
    metadataCache: { async pause() { calls.push("metadata-pause"); state.metadataPaused = true; }, resume() { calls.push("metadata-resume"); state.metadataPaused = false; state.resumes++; } },
    async prepareLeave() { calls.push("prepare-leave"); }, protocols: { async whenIdle() { calls.push("protocol-idle"); } },
    core: { notes: { cancelPrompts() {} }, async whenIdle() {}, trigger() {} }, fileManager: { cancelPrompts() {} },
    configuration: { async whenIdle() {} }, appearance: { async whenIdle() {} }, async saveAll() { calls.push("save-all"); },
    ribbon: { finishInitialRegistration() {} }, dotNet: { async invokeMethodAsync(name) { calls.push(name); } },
    async setVault(value) {
      calls.push("app-restore-start"); if (state.appRestoreGate) await state.appRestoreGate.promise; if (state.appRestoreError) throw state.appRestoreError;
      state.selection = value; Object.assign(app.vault, value, { rootPath: value.root }); calls.push("app-restore-complete"); return true;
    }
  };
  const plugins = { async whenIdle() {}, async disableAll() { calls.push("plugins-unload"); }, setManifests() {}, async restoreEnabled() { state.pluginRestores++; }, async notify() {} };
  const github = { active: false, select() {} };
  const requestJson = async (path, method, body) => {
    if (path.endsWith("/prepare")) { calls.push("prepare"); state.prepared = body; return { ...body, token: "one-use", exists: true }; }
    if (path.endsWith("/commit")) { calls.push("commit"); if (state.commitError) throw state.commitError; state.authoritative = snapshot("new", state.prepared.configDir); return state.authoritative; }
    if (path.endsWith("/cancel")) { calls.push("cancel"); return { cancelled: true }; }
    assert.equal(path, "/api/vault"); calls.push("reconcile"); if (state.reconcileError) throw state.reconcileError; return state.authoritative;
  };
  const context = { ConfigurationDirectoryChange: api.ConfigurationDirectoryChange, app: () => app, plugins: () => plugins, MarkdownView, document: { body: { classList: { add() {}, remove() {}, toggle() {} } } }, requestJson, getVaultSourceEpoch: () => state.sourceEpoch, github, configureVaultSource: () => { state.sourceEpoch++; }, getBrowserHost: () => null, browserNavigation: null, draftReview: null, clearError() {}, reportError(error) { calls.push("reported:" + String(error)); }, showErrorMessage(message) { state.message = message; }, updateGitHubStatus() {}, async vaultReady(options) { state.readyOptions = options; } };
  const host = vm.runInNewContext(hostParts, context);
  return { calls, state, app, leaf, host };
}
test("an unconfirmed restart lock survives actual close-veto, public resume and close-preflight functions", async () => {
  const f = hostFixture(); f.state.commitError = Error("response lost"); f.state.reconcileError = Error("authoritative source unavailable");
  await assert.rejects(f.host.configurationChange.run(".alternate"), /could not be confirmed/);
  const resumes = f.state.resumes, restores = f.state.pluginRestores, saves = f.calls.filter(value => value === "save-all").length;
  assert.ok(f.host.getLock()); assert.equal(f.app.changingVault, true); assert.equal(f.leaf.view.containerEl.inert, true); assert.equal(f.state.editable, false);
  f.host.resumeEditing(); await f.host.resumeAfterCancelledClose(); await assert.rejects(f.host.prepareVaultChange(), /could not be confirmed/);
  assert.ok(f.host.getLock()); assert.equal(f.state.resumes, resumes); assert.equal(f.state.pluginRestores, restores); assert.equal(f.calls.filter(value => value === "save-all").length, saves);
  assert.equal(f.app.changingVault, true); assert.equal(f.state.editable, false); assert.equal(f.state.resourcesSuspended, true); assert.equal(f.state.metadataPaused, true); assert.equal(f.state.autosaveSuspended, true);
});
test("failed App restoration cannot clear the durable lock; a complete confirmed restoration can", async () => {
  const f = hostFixture(); f.state.commitError = Error("lost"); f.state.reconcileError = Error("unavailable"); await assert.rejects(f.host.configurationChange.run(".alternate"));
  f.state.appRestoreError = Error("config read failed"); await assert.rejects(f.host.setVault(snapshot("new", ".alternate")), /config read failed/);
  assert.ok(f.host.getLock()); assert.equal(f.app.changingVault, true); assert.equal(f.state.editable, false);
  f.state.appRestoreError = null; f.state.appRestoreGate = deferred(); const restoring = f.host.setVault(snapshot("confirmed", ".alternate"));
  await until(() => f.calls.filter(value => value === "app-restore-start").length === 2);
  assert.ok(f.host.getLock()); assert.equal(f.state.editable, false); f.host.resumeEditing(); assert.equal(f.state.editable, false);
  f.state.appRestoreGate.resolve(); await restoring;
  assert.equal(f.host.getLock(), null); assert.equal(f.app.changingVault, false); assert.equal(f.state.editable, true); assert.equal(f.state.resourcesSuspended, false); assert.equal(f.state.metadataPaused, false); assert.equal(f.state.autosaveSuspended, false);
  assert.ok(f.calls.lastIndexOf("app-restore-complete") < f.calls.lastIndexOf("autosave-resume"));
});
test("the actual host drain saves before the one commit and sends only the agreed preparation wire fields", async () => {
  const f = hostFixture(); await f.host.configurationChange.run(".alternate");
  assert.deepEqual(Object.keys(f.state.prepared).sort(), ["configDir", "configurationOwner", "root"]); assert.equal(f.calls.filter(value => value === "commit").length, 1);
  assert.ok(f.calls.indexOf("layout-save") < f.calls.indexOf("commit")); assert.ok(f.calls.indexOf("plugins-unload") < f.calls.indexOf("commit"));
  assert.equal(f.state.selection.configDir, ".alternate"); assert.equal(f.state.selection.configurationOwner, "new"); assert.equal(f.host.getLock(), null);
  assert.equal(f.state.readyOptions?.adoptWorkspace, true, "Only configuration restarts must adopt the selected folder's workspace");
});

for (const adoptWorkspace of [false, true]) test(`actual vaultReady preserves initial deep links and adopts configuration workspaces: ${adoptWorkspace}`, async () => {
  const calls = [], mount = { repository: "owner/repository", ref: "main", folder: "notes" }, source = { mount, cacheOnly: true };
  const app = { workspace: { async checkpointImportedWorkspace() { calls.push("checkpoint"); } }, core: { async vaultReady(options) { await options.before(); calls.push(options.suppressed() ? "suppressed" : "startup"); } } };
  let navigationOptions;
  const context = { app: () => app, github: { offlineSource: () => source }, browserNavigation: {
    hasPendingFile(value) { assert.equal(value.repository, mount.repository); calls.push("pending-file"); return true; },
    async ready(value, options) { assert.equal(value.cacheOnly, true); navigationOptions = options; calls.push("navigation-ready"); }
  }, draftReview: null, recordError(error) { return { error }; }, showErrorMessage() { assert.fail("No startup error is expected"); } };
  const ready = vm.runInNewContext("(" + hostReady + ")", context);
  await ready(adoptWorkspace ? { adoptWorkspace: true } : undefined);
  assert.deepEqual(calls, adoptWorkspace ? ["checkpoint", "startup", "navigation-ready"] : ["checkpoint", "pending-file", "suppressed", "navigation-ready"]);
  assert.equal(navigationOptions?.adoptWorkspace ?? false, adoptWorkspace);
});

function widgetFixture() {
  const model = fixture(), document = { defaultView: { closed: false }, createElement: () => ({ setAttribute() {}, className: "", textContent: "", hidden: false }) };
  let row, rootObject = {}, failOnce = true;
  const app = { changingVault: false, vault: { configDir: ".obsidian", getRoot: () => rootObject } };
  const tab = Object.create(api.FileSettings.prototype);
  Object.assign(tab, { app, owner: () => true, controls: new Set(), configurationRestart: false, configurationDraft: null, containerEl: { contains: element => row?.element === element } });
  const mount = () => {
    if (row) row.dispose(); tab.owner = () => true;
    const element = { ownerDocument: document, dataset: {}, isConnected: true, closest: () => null }, input = { value: "", disabled: false, setAttribute() {} }, button = { disabled: false }, messages = [];
    const text = { inputEl: input, setPlaceholder() { return this; }, setValue(value) { input.value = value; return this; }, onChange(callback) { this.change = callback; return this; } };
    const component = { buttonEl: button, setButtonText() { return this; }, onClick(callback) { this.click = callback; return this; } };
    const setting = { settingEl: element, infoEl: { append(value) { messages.push(value); } }, addText(callback) { callback(text); return this; }, addButton(callback) { callback(component); return this; } };
    row = { element, input, button, text, component, messages }; const cleanup = tab.renderConfigDirectory(setting);
    row.dispose = () => { element.isConnected = false; cleanup(); };
  };
  const originalLeave = model.lifecycle.leave, originalResume = model.lifecycle.resume, originalAccept = model.lifecycle.accept;
  model.lifecycle.leave = async () => { await originalLeave(); row.dispose(); app.changingVault = true; };
  model.lifecycle.resume = async () => { await originalResume(); app.changingVault = false; };
  model.lifecycle.accept = async value => { await originalAccept(value); rootObject = {}; app.vault.configDir = value.configDir; app.changingVault = false; };
  const context = { configurationChange: model.change, app: () => app, settings: { async open(page) { assert.equal(page, "files"); mount(); } } };
  tab.restartConfiguration = vm.runInNewContext("(" + restartCallback + ")", context);
  mount();
  return { model, app, tab, mount, get row() { return row; }, input(value) { row.input.value = value; row.text.change(value); }, click: () => row.component.click(), select(value) { model.state.live = { ...value, sourceEpoch: 2 }; rootObject = {}; app.vault.configDir = value.configDir; app.changingVault = false; }, failFirstCommit() { const commit = model.lifecycle.commit; model.lifecycle.commit = async preparation => { if (failOnce) { failOnce = false; model.calls.push("commit"); throw Error("stored preference denied"); } return commit(preparation); }; } };
}
test("a failed owned switch retains the real row draft and offers a fresh direct retry without replaying commit", async () => {
  const f = widgetFixture(); f.failFirstCommit(); f.input(".alternate"); assert.equal(f.row.button.disabled, false);
  await f.click(); assert.equal(f.model.calls.filter(value => value === "commit").length, 1); assert.equal(f.app.vault.configDir, ".obsidian");
  assert.equal(f.row.input.value, ".alternate"); assert.equal(f.row.button.disabled, false); assert.equal(f.row.input.disabled, false); assert.match(f.row.messages[0].textContent, /stored preference denied/);
  await f.click(); assert.equal(f.model.calls.filter(value => value === "commit").length, 2); assert.equal(f.model.calls.filter(value => value === "prepare").length, 2); assert.equal(f.app.vault.configDir, ".alternate");
  f.mount(); assert.equal(f.row.input.value, ".alternate"); assert.equal(f.row.button.disabled, true); assert.equal(f.row.messages[0].hidden, true);
});
test("a closed old row cannot restart and its late failure cannot replace a newer vault's draft or message", async () => {
  const f = widgetFixture(); f.model.state.prepareGate = deferred(); f.input(".alternate"); const pending = f.click();
  await until(() => f.model.calls.includes("prepare")); const retired = f.row; f.select(snapshot("newer", ".third", "/other")); f.mount();
  f.model.state.prepareGate.resolve(); await pending;
  assert.equal(f.row.input.value, ".third"); assert.equal(f.row.messages[0].hidden, true); assert.equal(f.model.calls.includes("commit"), false);
  const calls = f.model.calls.length; await retired.component.click(); assert.equal(f.model.calls.length, calls);
});
test("the row keeps a failed draft across a same-selection reopen and clears it for a new same-root configuration owner", async () => {
  const f = widgetFixture(); f.failFirstCommit(); f.input(".alternate"); await f.click(); f.mount();
  assert.equal(f.row.input.value, ".alternate"); assert.match(f.row.messages[0].textContent, /denied/);
  f.select(snapshot("newer", ".third")); f.mount(); assert.equal(f.row.input.value, ".third"); assert.equal(f.row.messages[0].hidden, true);
});
test("transport fences late transition acknowledgements while bootstrap remains readable under the old owner", async () => {
  const gate = deferred(), calls = []; api.configureVaultConfiguration("/vault", "old");
  globalThis.fetch = async (path, init) => { calls.push({ path, init }); await gate.promise; return { ok: true, status: 200, text: async () => JSON.stringify(snapshot("new", ".alternate")) }; };
  const committed = api.requestJson("/api/vault/config-directory/commit", "POST", { root: "/vault", configurationOwner: "old", token: "one-use" });
  const bootstrap = api.requestJson("/api/vault"); api.configureVaultConfiguration("/vault", "new"); gate.resolve();
  await assert.rejects(committed, /selection changed/); assert.equal((await bootstrap).configurationOwner, "new");
  assert.ok(calls.every(call => call.init.headers["X-Vault-Configuration-Owner"] === "old"));
});
