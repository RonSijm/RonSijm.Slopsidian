import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createRequire } from "node:module";
import vm from "node:vm";
import { EventEmitter } from "node:events";

const { createPopupPolicy } = createRequire(import.meta.url)("../tools/web-smoke-popup-policy.cjs");
const origin = "http://127.0.0.1:5000";
const popout = { url: "about:blank", frameName: "slopsidian-popout-win-1", disposition: "new-window", referrer: { url: origin + "/" } };

test("the allowed policy admits only the app's named same-origin about:blank popouts", () => {
  const { windowOpenHandler } = createPopupPolicy(origin, true);
  const allowed = windowOpenHandler(popout);
  assert.equal(allowed.action, "allow");
  assert.deepEqual(allowed.overrideBrowserWindowOptions, { show: false, focusable: false, skipTaskbar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false, offscreen: true } });
  for (const changed of [
    { url: "https://example.com/" }, { url: origin + "/other" }, { frameName: "" }, { frameName: "_blank" }, { frameName: "slopsidian-popout-" },
    { frameName: "slopsidian-popout-../x" }, { referrer: { url: "https://evil.example/" } }, { referrer: undefined }, { disposition: "background-tab" },
  ]) {
    assert.equal(windowOpenHandler({ ...popout, ...changed }).action, "deny", JSON.stringify(changed));
  }
});

test("popup foreground visibility requires an explicit Boolean opt-in and cannot come from renderer features", () => {
  for (const foreground of [undefined, false, "1", true]) {
    const options = createPopupPolicy(origin, true, foreground).windowOpenHandler({ ...popout, features: "show=yes,focusable=yes,skipTaskbar=no,nodeIntegration=yes,sandbox=no" }).overrideBrowserWindowOptions;
    assert.equal(options.show, foreground === true); assert.equal(options.focusable, foreground === true); assert.equal(options.skipTaskbar, foreground !== true);
    assert.deepEqual(options.webPreferences, { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false, ...(foreground === true ? {} : { offscreen: true }) });
  }
});

test("the default and blocked-control policies deny every window open", () => {
  for (const policy of [createPopupPolicy(origin, false), createPopupPolicy(origin, undefined)]) {
    assert.equal(policy.windowOpenHandler(popout).action, "deny");
  }
});

test("popups cannot open further windows or navigate away from about:blank", () => {
  const events = new Map(); let handler;
  createPopupPolicy(origin, true).guardPopup({ setWindowOpenHandler: value => { handler = value; }, on: (name, listener) => events.set(name, listener) });
  assert.equal(handler(popout).action, "deny");
  let prevented = 0; const event = { preventDefault: () => prevented++ };
  events.get("will-navigate")(event, origin + "/x"); events.get("will-navigate")(event, "about:blank");
  assert.equal(prevented, 1);
});

test("the host and runner wire the opt-in and keep a refusal-only run out of the full scope", async () => {
  const host = await readFile(new URL("../tools/web-smoke-host.cjs", import.meta.url), "utf8");
  assert.match(host, /--allow-app-popouts/);
  assert.match(host, /nodeIntegration: false, contextIsolation: true, sandbox: true/);
  const runner = await readFile(new URL("../tools/web-smoke.mjs", import.meta.url), "utf8");
  assert.match(runner, /groupsPopoutsOnly && !popupBlockedControlOnly \? \["--allow-app-popouts"\]/);
  assert.match(runner, /popupBlockedControlOnly \? "workspace-groups-popouts-refusal-control" : "workspace-groups-popouts"/);
  assert.match(runner, /popupPolicy: popupBlockedControlOnly \? "blocked" : "allowed"/);
  const scenario = await readFile(new URL("../tools/workspace-popout-scenarios.mjs", import.meta.url), "utf8");
  assert.match(scenario, /assert\.equal\(popupPolicy, "blocked"/);
});

async function hostConstruction(args = [], environment = {}) {
  const host = await readFile(new URL("../tools/web-smoke-host.cjs", import.meta.url), "utf8"), nativeRequire = createRequire(new URL("../tools/web-smoke-host.cjs", import.meta.url));
  const windows = [], calls = [], listeners = new Map(), logs = [];
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super(); this.id = windows.length + 1; this.options = options; this.visible = options.show === true; this.focused = false; this.destroyed = false;
      this.webContents = Object.assign(new EventEmitter(), { setWindowOpenHandler(handler) { this.popupPolicy = handler; } }); windows.push(this);
      app.emit("browser-window-created", null, this);
    }
    static getAllWindows() { return windows.filter(window => !window.destroyed); }
    getTitle() { return this.options.title ?? "Smoke window"; }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.visible; }
    isFocused() { return this.focused; }
    async loadURL(url) { calls.push(["loadURL", url]); }
    show() { calls.push(["show"]); this.visible = true; this.emit("show"); }
    focus() { calls.push(["focus"]); this.focused = true; this.emit("focus"); }
  }
  const app = Object.assign(new EventEmitter(), { commandLine: { appendSwitch() {} }, setPath() {}, whenReady: () => Promise.resolve(), exit(code) { calls.push(["exit", code]); } });
  vm.runInNewContext(host, {
    require(name) {
      if (name === "electron") return { app, BrowserWindow, session: { defaultSession: { setPermissionCheckHandler() {}, setPermissionRequestHandler() {} } } };
      if (name === "../desktop/error-log.cjs") return { createErrorLog: () => ({ path: "memory" }), installRendererDiagnostics: () => calls.push(["diagnostics"]) };
      return nativeRequire(name);
    },
    process: Object.assign(new EventEmitter(), { argv: ["electron", "web-smoke-host.cjs", "--site=" + origin, "--profile=/fixture/profile", "--fixture=/fixture", ...args], env: environment, pid: 123,
      stdin: { setEncoding() {}, on(name, handler) { listeners.set(name, handler); } } }),
    URL, console: { log(value) { logs.push(value); }, error() {} }, setTimeout: () => ({ unref() {} }),
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(windows.length, 1); assert.equal(calls.filter(call => call[0] === "diagnostics").length, 1);
  assert.equal(calls.some(call => call[0] === "exit"), false, "Host startup completed without an error exit");
  const popup = windows[0].webContents.popupPolicy;
  return { options: JSON.parse(JSON.stringify(windows[0].options)), calls, popup,
    audit: () => logs.filter(line => line.startsWith("WEB_SMOKE_WINDOW_STATE ")).map(line => JSON.parse(line.slice("WEB_SMOKE_WINDOW_STATE ".length))),
    createPopup: (details = popout) => { const verdict = popup(details); assert.equal(verdict.action, "allow"); return new BrowserWindow(verdict.overrideBrowserWindowOptions); } };
}

test("Settings capability is independent of workspace popouts and requires its exact fixed name", () => {
  const settings = { ...popout, frameName: "slopsidian-settings" };
  for (const allowApp of [false, true]) for (const allowSettings of [false, true]) {
    const policy = createPopupPolicy(origin, allowApp, false, allowSettings);
    assert.equal(policy.windowOpenHandler(popout).action, allowApp ? "allow" : "deny");
    assert.equal(policy.windowOpenHandler(settings).action, allowSettings ? "allow" : "deny");
    for (const frameName of ["slopsidian-settings-other", "settings", "_blank"]) assert.equal(policy.windowOpenHandler({ ...settings, frameName }).action, "deny");
  }
  assert.equal(createPopupPolicy(origin, false, false, "1").windowOpenHandler(settings).action, "deny");
});

test("Settings capability keeps same-origin about:blank, disposition and safe-renderer guards", () => {
  const settings = { ...popout, frameName: "slopsidian-settings", features: "nodeIntegration=yes,sandbox=no,show=yes,focusable=yes" };
  const policy = createPopupPolicy(origin, false, false, true), result = policy.windowOpenHandler(settings);
  assert.deepEqual(result.overrideBrowserWindowOptions, { show: false, focusable: false, skipTaskbar: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false, offscreen: true } });
  for (const changed of [{ url: origin + "/" }, { url: "about:blank#other" }, { referrer: undefined }, { referrer: { url: "https://example.invalid/" } }, { disposition: "background-tab" }]) {
    assert.equal(policy.windowOpenHandler({ ...settings, ...changed }).action, "deny");
  }
});

test("the Settings-only host capability creates audited hidden Settings without enabling workspace windows", async () => {
  const settings = { ...popout, frameName: "slopsidian-settings" };
  const host = await hostConstruction(["--allow-settings-window"]);
  assert.equal(host.popup(popout).action, "deny");
  const child = host.createPopup(settings);
  assert.equal(child.options.show, false); assert.equal(child.options.focusable, false); assert.equal(child.options.webPreferences.offscreen, true);
  assert.equal(host.calls.some(call => call[0] === "show" || call[0] === "focus"), false);
  assert.deepEqual(host.audit().map(item => [item.background, item.isVisible, item.isFocused]), [[true, false, false], [true, false, false]]);
  assert.equal((await hostConstruction()).popup(settings).action, "deny");
  assert.equal((await hostConstruction(["--allow-settings-window=false"])).popup(settings).action, "deny");
});

test("browser smoke host defaults to hidden construction with no show/focus calls or renderer throttling", async () => {
  for (const [args, env] of [[[], {}], [["--allow-app-popouts"], {}], [["--smoke-foreground=false"], {}], [[], { SLOPSIDIAN_SMOKE_FOREGROUND: "0" }], [[], { SLOPSIDIAN_SMOKE_FOREGROUND: "true" }]]) {
    const { options, calls, popup, audit } = await hostConstruction(args, env);
    assert.equal(options.show, false); assert.equal(options.focusable, false); assert.equal(options.skipTaskbar, true);
    assert.deepEqual(options.webPreferences, { nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false, offscreen: true });
    assert.equal(calls.some(call => call[0] === "show" || call[0] === "focus"), false, "A background host never calls show or focus after construction");
    const [created] = audit(); assert.equal(audit().length, 1); assert.equal(created.reason, "created"); assert.equal(created.background, true);
    assert.equal(created.isVisible, false); assert.equal(created.isFocused, false); assert.equal(created.destroyed, false); assert.equal(created.windowCount, 1);
    assert.deepEqual(created.events, { show: 0, hide: 0, focus: 0, blur: 0 }); assert.ok(Number.isFinite(Date.parse(created.at)));
    if (args.includes("--allow-app-popouts")) {
      const child = popup(popout).overrideBrowserWindowOptions;
      assert.equal(child.show, false); assert.equal(child.focusable, false); assert.equal(child.skipTaskbar, true); assert.equal(child.webPreferences.backgroundThrottling, false);
      assert.equal(child.webPreferences.offscreen, true);
    }
  }
});

test("native window audit observes main and permitted popup lifecycle without actuating visibility or focus", async () => {
  const { calls, audit, createPopup } = await hostConstruction(["--allow-app-popouts"]), popup = createPopup();
  const created = audit(); assert.deepEqual(created.map(record => [record.id, record.reason, record.isVisible, record.isFocused, record.windowCount]), [[1, "created", false, false, 1], [2, "created", false, false, 2]]);
  popup.visible = true; popup.emit("show"); popup.focused = true; popup.emit("focus");
  popup.visible = false; popup.emit("hide"); popup.focused = false; popup.emit("blur"); popup.destroyed = true; popup.emit("closed");
  const records = audit().filter(record => record.id === popup.id);
  assert.deepEqual(records.map(record => record.reason), ["created", "show", "focus", "hide", "blur", "closed"]);
  assert.equal(records[1].isVisible, true); assert.equal(records[2].isFocused, true); assert.equal(records[3].isVisible, false); assert.equal(records[4].isFocused, false);
  assert.deepEqual(records.at(-1).events, { show: 1, hide: 1, focus: 1, blur: 1 }); assert.equal(records.at(-1).destroyed, true); assert.equal(records.at(-1).windowCount, 1);
  assert.ok(records.every(record => record.background && Number.isFinite(Date.parse(record.at))));
  assert.equal(calls.some(call => call[0] === "show" || call[0] === "focus"), false, "The audit only observes simulated native events");
});

test("only the foreground switch or exact environment value opts the browser host and app popouts into visible construction", async () => {
  for (const [args, env] of [[["--smoke-foreground"], {}], [[], { SLOPSIDIAN_SMOKE_FOREGROUND: "1" }]]) {
    const { options, calls, popup } = await hostConstruction([...args, "--allow-app-popouts"], env);
    assert.equal(options.show, true); assert.equal(options.focusable, true); assert.equal(options.skipTaskbar, false);
    assert.equal(Object.hasOwn(options.webPreferences, "offscreen"), false, "Foreground main rendering options stay unchanged");
    assert.equal(calls.filter(call => call[0] === "show").length, 1); assert.equal(calls.filter(call => call[0] === "focus").length, 1);
    const child = popup(popout).overrideBrowserWindowOptions;
    assert.equal(child.show, true); assert.equal(child.focusable, true); assert.equal(child.skipTaskbar, false); assert.equal(child.webPreferences.backgroundThrottling, false);
    assert.equal(Object.hasOwn(child.webPreferences, "offscreen"), false, "Foreground popup rendering options stay unchanged");
  }
});
