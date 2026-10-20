import assert from "node:assert/strict";
import test from "node:test";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { connectSettingsTarget } from "../tools/settings-target.mjs";

const require = createRequire(import.meta.url);
const { installSettingsWindow, settingsWindowName: name, channels } = require("../desktop/settings-window.cjs");
const { installPopouts, channels: workspaceChannels } = require("../desktop/popout-windows.cjs");
const endpoint = "http://127.0.0.1:5123";

function contents(url = "about:blank") {
  return Object.assign(new EventEmitter(), {
    url, mainFrame: { url }, destroyed: false, sent: [], handlerCount: 0,
    getURL() { return this.url; }, isDestroyed() { return this.destroyed; },
    send(...args) { this.sent.push(args); },
    setWindowOpenHandler(handler) { this.handlerCount++; this.openHandler = handler; },
  });
}
function child() {
  return Object.assign(new EventEmitter(), {
    webContents: contents(), destroyed: false, closeCalls: 0, destroyCalls: 0, showCalls: 0, focusCalls: 0, preventUnload: false, closeError: null,
    isDestroyed() { return this.destroyed; },
    show() { this.showCalls++; }, focus() { this.focusCalls++; },
    destroy() { if (!this.destroyed) { this.destroyCalls++; this.destroyed = true; this.emit("closed"); } },
    close() {
      this.closeCalls++;
      if (this.closeError) { throw this.closeError; }
      const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      this.emit("close", event);
      if (event.defaultPrevented) { return; }
      if (this.preventUnload) { this.webContents.emit("will-prevent-unload", event); return; }
      this.destroyed = true; this.emit("closed");
    },
  });
}
function fixture(background = false) {
  const owner = Object.assign(new EventEmitter(), { destroyed: false, isDestroyed() { return this.destroyed; }, webContents: contents(endpoint + "/") });
  const ipcMain = new EventEmitter(), logs = [];
  let closing = false;
  const localUrl = url => typeof url === "string" && URL.canParse(url) && new URL(url).origin === endpoint;
  const settings = installSettingsWindow({ owner, ipcMain, localUrl, isClosing: () => closing, background, log: value => logs.push(value) });
  const popouts = installPopouts({ owner, ipcMain, localUrl, isClosing: () => closing, background, max: 1, additionalWindowHost: settings });
  const request = { url: "about:blank", frameName: name, options: { width: 1200, height: 800, show: true, focusable: true } };
  const event = () => ({ sender: owner.webContents, senderFrame: owner.webContents.mainFrame });
  const open = (details = request) => owner.webContents.openHandler(details);
  const create = (details = request) => { const window = child(); owner.webContents.emit("did-create-window", window, details); return window; };
  const openSettings = () => { const result = open(); assert.equal(result.action, "allow"); return create(); };
  const closeRequest = window => { window.close(); const message = owner.webContents.sent.at(-1); assert.equal(message[0], channels.REQUEST); assert.equal(message[1], name); return message[2]; };
  const approve = requestId => ipcMain.emit(channels.APPROVED, event(), name, requestId);
  return { owner, ipcMain, logs, settings, popouts, request, event, open, create, openSettings, closeRequest, approve, setClosing(value) { closing = value; } };
}

test("Settings uses distinct channels and the fixed same-owner about:blank surface", () => {
  assert.equal(name, "slopsidian-settings");
  assert.deepEqual(channels, { REQUEST: "slopsidian:settings-close-request", APPROVED: "slopsidian:settings-close-approved", CLOSED: "slopsidian:settings-closed", FAILED: "slopsidian:settings-close-failed", FOCUS: "slopsidian:settings-focus" });
  assert.equal(new Set([...Object.values(channels), ...Object.values(workspaceChannels)]).size, 9);
  const f = fixture(), options = f.open().overrideBrowserWindowOptions;
  assert.deepEqual([options.title, options.width, options.height, options.minWidth, options.minHeight], ["Settings", 900, 700, 600, 400]);
  assert.equal(options.parent, f.owner);
  assert.equal(options.show, true);
  for (const key of ["skipTaskbar", "focusable", "webPreferences"]) { assert.equal(Object.hasOwn(options, key), false); }
});

test("background Settings construction is hidden, nonfocusable and offscreen before a child exists", () => {
  const f = fixture(true), result = f.open();
  assert.equal(result.action, "allow");
  const options = result.overrideBrowserWindowOptions;
  assert.equal(options.show, false); assert.equal(options.skipTaskbar, true); assert.equal(options.focusable, false);
  assert.deepEqual(options.webPreferences, { backgroundThrottling: false, offscreen: true });
  assert.equal(f.settings.get(), null); assert.equal(f.popouts.count(), 0);
});

test("explicit Settings reuse shows and focuses only the existing foreground child", () => {
  const f = fixture(), window = f.openSettings();
  f.ipcMain.emit(channels.FOCUS, f.event(), name);
  assert.equal(f.settings.get(), window); assert.equal(window.showCalls, 1); assert.equal(window.focusCalls, 1);
  f.setClosing(true); f.ipcMain.emit(channels.FOCUS, f.event(), name);
  assert.equal(window.showCalls, 1); assert.equal(window.focusCalls, 1);
});

test("background Settings focus requests never show or focus its child", () => {
  const f = fixture(true), window = f.openSettings();
  for (let index = 0; index < 3; index++) { f.ipcMain.emit(channels.FOCUS, f.event(), name); }
  assert.equal(window.showCalls, 0); assert.equal(window.focusCalls, 0);
});

test("Settings focus ignores foreign senders, subframes, nonlocal documents and wrong names", () => {
  for (const invalid of ["sender", "subframe", "frame-url", "owner-url", "name", "missing-frame"]) {
    const f = fixture(), window = f.openSettings(), event = f.event();
    if (invalid === "sender") { event.sender = window.webContents; }
    if (invalid === "subframe") { event.senderFrame = { url: endpoint + "/" }; }
    if (invalid === "frame-url") { event.senderFrame.url = "https://example.invalid/"; }
    if (invalid === "owner-url") { f.owner.webContents.url = "https://example.invalid/"; }
    if (invalid === "missing-frame") { event.senderFrame = null; }
    f.ipcMain.emit(channels.FOCUS, event, invalid === "name" ? "slopsidian-popout-other" : name);
    assert.equal(window.showCalls, 0, invalid); assert.equal(window.focusCalls, 0, invalid);
  }
});

test("Settings creation denies foreign names, URLs, owner documents and closing owners", () => {
  const f = fixture();
  for (const frameName of ["settings", "slopsidian-settings-other", "", null]) { assert.equal(f.open({ ...f.request, frameName }).action, "deny"); }
  for (const url of ["https://example.invalid/", endpoint + "/", "about:blank#other", "javascript:alert(1)"]) { assert.equal(f.open({ ...f.request, url }).action, "deny"); }
  f.setClosing(true); assert.equal(f.open().action, "deny"); f.setClosing(false);
  f.owner.webContents.url = "https://example.invalid/"; assert.equal(f.open().action, "deny");
  f.owner.webContents.url = endpoint + "/"; f.owner.webContents.destroyed = true; assert.equal(f.open().action, "deny");
  f.owner.webContents.destroyed = false; f.owner.destroyed = true; assert.equal(f.open().action, "deny");
});

test("only one Settings window is retained and invalid or duplicate creations are destroyed", () => {
  const f = fixture(), first = f.openSettings();
  assert.equal(f.open().action, "deny", "a live fixed-name window is reused by window.open rather than a second native creation");
  const duplicate = f.create(); assert.equal(duplicate.destroyed, true); assert.equal(f.settings.get(), first);
  const g = fixture();
  const foreign = g.create({ ...g.request, url: "https://example.invalid/" }); assert.equal(foreign.destroyed, true); assert.equal(g.settings.get(), null);
  g.setClosing(true); const late = g.create(); assert.equal(late.destroyed, true); assert.equal(g.settings.get(), null);
});

test("Settings blocks navigation, redirects, nested windows and webviews", () => {
  const f = fixture(), window = f.openSettings();
  assert.equal(window.webContents.openHandler({ url: "about:blank", frameName: "nested" }).action, "deny");
  for (const type of ["will-navigate", "will-redirect", "will-frame-navigate", "will-attach-webview"]) {
    let prevented = false; window.webContents.emit(type, { preventDefault() { prevented = true; } }); assert.equal(prevented, true, type);
  }
});

test("a pending Settings creation cannot duplicate or survive its original owner document", () => {
  for (const invalidation of ["navigation", "crash", "frame"]) {
    const f = fixture(); assert.equal(f.open().action, "allow");
    assert.equal(f.open().action, "deny", "the fixed-name native creation is reserved until its creation event");
    if (invalidation === "navigation") { f.owner.webContents.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false }); }
    if (invalidation === "crash") { f.owner.webContents.emit("render-process-gone"); }
    if (invalidation === "frame") { f.owner.webContents.mainFrame = { url: endpoint + "/" }; }
    const stale = f.create(); assert.equal(stale.destroyed, true); assert.equal(f.settings.get(), null);
    const fresh = f.openSettings(); assert.equal(f.settings.get(), fresh); assert.equal(fresh.destroyed, false);
  }
});

test("a Settings creation without an original owner's allow decision cannot be adopted", () => {
  const f = fixture(), unexpected = f.create();
  assert.equal(unexpected.destroyed, true); assert.equal(f.settings.get(), null);
});

test("native close stays open while a Settings save is held and closes only after matching owner approval", async () => {
  const f = fixture(), window = f.openSettings(), requestId = f.closeRequest(window);
  let release;
  const saved = new Promise(resolve => { release = resolve; });
  const flushAndApprove = saved.then(() => f.approve(requestId));
  await Promise.resolve(); assert.equal(f.settings.get(), window); assert.equal(window.closeCalls, 1);
  assert.equal(f.owner.webContents.sent.some(message => message[0] === channels.CLOSED), false);
  release(); await flushAndApprove;
  assert.equal(window.destroyed, true); assert.equal(f.settings.get(), null);
  assert.deepEqual(f.owner.webContents.sent.at(-1), [channels.CLOSED, name]);
});

test("save failure without approval retains Settings and a subsequent close uses a fresh request", () => {
  const f = fixture(), window = f.openSettings(), first = f.closeRequest(window), second = f.closeRequest(window);
  assert.ok(second > first);
  f.approve(first); assert.equal(window.closeCalls, 2); assert.equal(f.settings.get(), window);
  f.approve(second); assert.equal(window.destroyed, true);
});

test("close approval requires the exact local owner main frame, name and current integer token", () => {
  for (const invalid of ["foreign-sender", "child-sender", "subframe", "missing-frame", "nonlocal-frame", "nonlocal-owner", "wrong-name", "string-token", "missing-token", "no-event"]) {
    const f = fixture(), window = f.openSettings(), token = f.closeRequest(window), event = f.event(); let target = name, supplied = token;
    if (invalid === "foreign-sender") { event.sender = {}; }
    if (invalid === "child-sender") { event.sender = window.webContents; }
    if (invalid === "subframe") { event.senderFrame = { url: endpoint + "/" }; }
    if (invalid === "missing-frame") { event.senderFrame = null; }
    if (invalid === "nonlocal-frame") { event.senderFrame.url = "https://example.invalid/"; }
    if (invalid === "nonlocal-owner") { f.owner.webContents.url = "https://example.invalid/"; }
    if (invalid === "wrong-name") { target = "slopsidian-popout-other"; }
    if (invalid === "string-token") { supplied = String(token); }
    if (invalid === "missing-token") { supplied = undefined; }
    f.ipcMain.emit(channels.APPROVED, invalid === "no-event" ? null : event, target, supplied);
    assert.equal(window.destroyed, false, invalid); assert.equal(window.closeCalls, 1, invalid); assert.equal(f.settings.get(), window, invalid);
  }
});

test("approval cannot preauthorize a close or close a replacement fixed-name Settings window", () => {
  const f = fixture(), first = f.openSettings(); f.approve(1); assert.equal(first.closeCalls, 0);
  const oldToken = f.closeRequest(first); f.approve(oldToken); assert.equal(first.destroyed, true);
  const next = f.openSettings(), nextToken = f.closeRequest(next); assert.ok(nextToken > oldToken);
  f.approve(oldToken); assert.equal(next.closeCalls, 1); assert.equal(next.destroyed, false);
  f.approve(nextToken); assert.equal(next.destroyed, true);
});

test("another native close veto reports failure without leaving an approval that bypasses the next save", () => {
  const f = fixture(), window = f.openSettings(), veto = event => event.preventDefault();
  window.on("close", veto);
  const token = f.closeRequest(window); f.approve(token);
  assert.equal(f.settings.get(), window); assert.equal(window.destroyed, false);
  assert.deepEqual(f.owner.webContents.sent.at(-1), [channels.FAILED, name, "The Settings window was kept open by another close handler.", token]);
  window.removeListener("close", veto);
  f.approve(token); assert.equal(window.destroyed, false, "a consumed approval cannot be replayed");
  const retry = f.closeRequest(window); assert.ok(retry > token); f.approve(retry); assert.equal(window.destroyed, true);
});

test("renderer unload refusal and native close errors preserve the window and report failure", () => {
  for (const fault of ["unload", "throw"]) {
    const f = fixture(), window = f.openSettings(), token = f.closeRequest(window);
    if (fault === "unload") { window.preventUnload = true; } else { window.closeError = new Error("native close failed"); }
    f.approve(token);
    const failure = f.owner.webContents.sent.at(-1);
    assert.equal(failure[0], channels.FAILED); assert.equal(failure[1], name); assert.equal(failure[3], token);
    assert.match(failure[2], fault === "unload" ? /refused to close/ : /native close failed/);
    assert.equal(f.settings.get(), window); assert.equal(window.destroyed, false);
    window.preventUnload = false; window.closeError = null;
    const retry = f.closeRequest(window); f.approve(retry); assert.equal(window.destroyed, true);
  }
});

test("main shutdown preparation still waits for Settings close approval", () => {
  const f = fixture(), window = f.openSettings(); f.setClosing(true);
  const token = f.closeRequest(window); assert.equal(window.destroyed, false);
  assert.equal(f.open().action, "deny"); f.approve(token); assert.equal(window.destroyed, true);
});

test("owner close, main navigation and crash destroy Settings while same-document and subframe navigation keep it", () => {
  for (const operation of ["close", "navigation", "crash"]) {
    const f = fixture(), window = f.openSettings();
    f.owner.webContents.emit("did-start-navigation", { isMainFrame: false, isSameDocument: false });
    f.owner.webContents.emit("did-start-navigation", { isMainFrame: true, isSameDocument: true });
    assert.equal(f.settings.get(), window);
    const token = f.closeRequest(window);
    if (operation === "close") { f.owner.destroyed = true; f.owner.emit("closed"); }
    if (operation === "navigation") { f.owner.webContents.emit("did-start-navigation", { isMainFrame: true, isSameDocument: false }); }
    if (operation === "crash") { f.owner.webContents.emit("render-process-gone"); }
    assert.equal(window.destroyCalls, 1); assert.equal(f.settings.get(), null); f.approve(token); assert.equal(window.closeCalls, 1);
    assert.equal(f.owner.webContents.sent.some(message => message[0] === channels.CLOSED), false, "old-owner teardown cannot deliver a close notification to a replacement renderer");
    if (operation === "close") { assert.equal(f.ipcMain.listenerCount(channels.APPROVED), 0); assert.equal(f.ipcMain.listenerCount(channels.FOCUS), 0); }
  }
});

test("one owner dispatcher keeps Settings outside workspace popout limits, lookup, names and cleanup", () => {
  const f = fixture(); assert.equal(f.owner.webContents.handlerCount, 1);
  const workspaceDetails = { url: "about:blank", frameName: "slopsidian-popout-one" };
  assert.equal(f.open(workspaceDetails).action, "allow"); const workspace = f.create(workspaceDetails);
  assert.equal(f.popouts.count(), 1); assert.equal(f.popouts.get(workspaceDetails.frameName), workspace);
  const settings = f.openSettings(); assert.equal(f.popouts.count(), 1);
  assert.deepEqual(f.popouts.names(), [workspaceDetails.frameName]); assert.equal(f.popouts.get(name), undefined);
  assert.equal(f.open({ ...workspaceDetails, frameName: "slopsidian-popout-two" }).action, "deny", "workspace limit is unchanged");
  f.popouts.destroyAll(); assert.equal(workspace.destroyed, true); assert.equal(settings.destroyed, false); assert.equal(f.settings.get(), settings);
  f.settings.destroyAll(); assert.equal(settings.destroyed, true); assert.equal(f.popouts.count(), 0);
});

// This CDP boundary fixture exercises the real background driver without a
// browser, native window, network request or renderer execution.
function settingsTargetProtocol(t, { targetTitle = "Settings", beforeOpen = null, pages: suppliedPages = null } = {}) {
  const parent = { id: "owned-parent", type: "page", title: "Slopsidian", url: endpoint + "/", webSocketDebuggerUrl: "ws://127.0.0.1:5123/devtools/page/owned-parent" };
  const target = { id: "owned-auxiliary", type: "page", title: targetTitle, url: "about:blank", webSocketDebuggerUrl: "ws://127.0.0.1:5123/devtools/page/owned-auxiliary" };
  const pages = suppliedPages ?? [parent, { ...target, id: "unrelated", title: "Other", webSocketDebuggerUrl: "ws://127.0.0.1:5123/devtools/page/unrelated" }, target];
  const calls = [], sockets = [], fetches = [], waiters = [];
  const originalSocket = globalThis.WebSocket;
  const f = { parent, target, pages, calls, sockets, fetches, behavior: null };
  class ProtocolSocket extends EventTarget {
    static OPEN = 1;
    constructor(url) {
      super(); this.url = url; this.readyState = 0; sockets.push(this);
      queueMicrotask(() => { if (beforeOpen) { beforeOpen(this); } else { this.readyState = 1; this.dispatchEvent(new Event("open")); } });
    }
    send(text) {
      assert.equal(this.readyState, 1, "No CDP input may be sent into a closing or destroyed target");
      const message = JSON.parse(text); calls.push(message);
      for (const waiter of [...waiters]) { if (waiter.matches(message)) { waiters.splice(waiters.indexOf(waiter), 1); waiter.resolve(message); } }
      if (f.behavior?.(message, this)) { return; }
      queueMicrotask(() => this.reply(message, message.method === "Runtime.evaluate" ? { result: { value: { x: 32, y: 24, reachable: true } } } : {}));
    }
    reply(message, result = {}, error = null) { this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ id: message.id, ...(error ? { error } : { result }) }) })); }
    destroy() { if (this.readyState !== 3) { this.readyState = 3; this.dispatchEvent(new Event("close")); } }
    fail() { this.dispatchEvent(new Event("error")); }
    close() { this.destroy(); }
  }
  globalThis.WebSocket = ProtocolSocket;
  t.mock.method(globalThis, "fetch", async url => { fetches.push(url); assert.equal(url, endpoint + "/json/list"); return { json: async () => pages }; });
  t.after(() => { for (const socket of sockets) { socket.destroy(); } globalThis.WebSocket = originalSocket; });
  f.connect = options => connectSettingsTarget(endpoint, { targetTitle, ...options });
  f.sent = (method, type) => {
    const matches = message => message.method === method && (type === undefined || message.params.type === type);
    const existing = calls.find(matches);
    return existing ? Promise.resolve(existing) : new Promise(resolve => waiters.push({ matches, resolve }));
  };
  return f;
}

test("background Settings driver accepts only an explicitly closing final click on its original owned target", async t => {
  const f = settingsTargetProtocol(t), parentBefore = structuredClone(f.parent), remote = await f.connect();
  f.behavior = (message, socket) => { if (message.method === "Input.dispatchMouseEvent" && message.params.type === "mouseReleased") { socket.destroy(); return true; } };
  assert.deepEqual(await remote.click('[data-close-dialog="settings-dialog"]', { closesTarget: true }), { targetClosed: true });
  assert.equal(remote.target, f.target); assert.deepEqual(f.parent, parentBefore);
  assert.deepEqual(f.sockets.map(socket => socket.url), [f.target.webSocketDebuggerUrl]);
  assert.deepEqual(f.fetches, [endpoint + "/json/list"]);
  assert.deepEqual(f.calls.filter(call => call.method === "Input.dispatchMouseEvent").map(call => call.params.type), ["mouseMoved", "mousePressed", "mouseReleased"]);
  assert.equal(f.calls.some(call => ["Page.bringToFront", "Target.activateTarget"].includes(call.method)), false);
  const sent = f.calls.length;
  await assert.rejects(remote.command("Runtime.evaluate", { expression: "after-close" }), /Settings target closed: Runtime.evaluate/);
  assert.equal(f.calls.length, sent); assert.equal(f.sockets.length, 1, "A destroyed auxiliary target must never reconnect to its parent or replacement");
});

test("background Settings driver rejects an ordinary click when its target unexpectedly closes", async t => {
  const f = settingsTargetProtocol(t), remote = await f.connect();
  f.behavior = (message, socket) => { if (message.method === "Input.dispatchMouseEvent" && message.params.type === "mouseReleased") { socket.destroy(); return true; } };
  await assert.rejects(remote.click("#ordinary-control"), /Settings target closed: Input.dispatchMouseEvent/);
});

for (const type of ["mouseMoved", "mousePressed"]) {
  test("closing Settings click still rejects target destruction during " + type, async t => {
    const f = settingsTargetProtocol(t), remote = await f.connect();
    f.behavior = (message, socket) => { if (message.method === "Input.dispatchMouseEvent" && message.params.type === type) { socket.destroy(); return true; } };
    await assert.rejects(remote.click("#close", { closesTarget: true }), /Settings target closed: Input.dispatchMouseEvent/);
    assert.equal(f.calls.some(call => call.method === "Input.dispatchMouseEvent" && call.params.type === "mouseReleased"), false);
  });
}

test("closing Settings click does not authorize target loss during control evaluation", async t => {
  const f = settingsTargetProtocol(t), remote = await f.connect();
  f.behavior = (message, socket) => { if (message.method === "Runtime.evaluate") { socket.destroy(); return true; } };
  await assert.rejects(remote.click("#close", { closesTarget: true }), /Settings target closed: Runtime.evaluate/);
  assert.equal(f.calls.some(call => call.method.startsWith("Input.")), false);
});

test("explicit closing Help Escape succeeds on keyDown without dispatching keyUp into the destroyed target", async t => {
  const f = settingsTargetProtocol(t, { targetTitle: "Slopsidian Help" }), remote = await f.connect();
  f.behavior = (message, socket) => { if (message.method === "Input.dispatchKeyEvent") { socket.destroy(); return true; } };
  assert.deepEqual(await remote.press("Escape", "Escape", 27, 0, { closesTarget: true }), { targetClosed: true });
  assert.deepEqual(f.calls.filter(call => call.method === "Input.dispatchKeyEvent").map(call => call.params), [{ type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27, modifiers: 0 }]);
});

test("explicit closing key input also accepts target closure triggered by keyUp", async t => {
  const f = settingsTargetProtocol(t), remote = await f.connect();
  f.behavior = (message, socket) => { if (message.method === "Input.dispatchKeyEvent" && message.params.type === "keyUp") { socket.destroy(); return true; } };
  assert.deepEqual(await remote.press("Escape", "Escape", 27, 0, { closesTarget: true }), { targetClosed: true });
  assert.deepEqual(f.calls.filter(call => call.method === "Input.dispatchKeyEvent").map(call => call.params.type), ["keyDown", "keyUp"]);
});

for (const phase of ["closed", "closing"]) {
  test("closing key input skips keyUp when keyDown acknowledgement precedes the socket " + phase + " event", async t => {
    const f = settingsTargetProtocol(t), remote = await f.connect();
    f.behavior = (message, socket) => {
      if (message.method === "Input.dispatchKeyEvent") {
        socket.reply(message);
        if (phase === "closed") { socket.destroy(); }
        else { socket.readyState = 2; queueMicrotask(() => socket.destroy()); }
        return true;
      }
    };
    assert.deepEqual(await remote.press("Escape", "Escape", 27, 0, { closesTarget: true }), { targetClosed: true });
    assert.deepEqual(f.calls.filter(call => call.method === "Input.dispatchKeyEvent").map(call => call.params.type), ["keyDown"]);
  });
}

test("ordinary key input still rejects unexpected target closure", async t => {
  const f = settingsTargetProtocol(t), remote = await f.connect();
  f.behavior = (message, socket) => { if (message.method === "Input.dispatchKeyEvent") { socket.destroy(); return true; } };
  await assert.rejects(remote.press("Escape", "Escape", 27), /Settings target closed: Input.dispatchKeyEvent/);
  assert.deepEqual(f.calls.filter(call => call.method === "Input.dispatchKeyEvent").map(call => call.params.type), ["keyDown"]);
});

test("a closing input cannot authorize another pending command or arbitrary command opt-ins", async t => {
  const f = settingsTargetProtocol(t), remote = await f.connect();
  f.behavior = (message, socket) => {
    if (message.method === "Runtime.evaluate" && message.params.expression === "held") { return true; }
    if (message.method === "Input.dispatchMouseEvent" && message.params.type === "mouseReleased") { socket.destroy(); return true; }
  };
  const ordinary = assert.rejects(remote.command("Runtime.evaluate", { expression: "held" }, { closesTarget: true }), /Settings target closed: Runtime.evaluate/);
  assert.deepEqual(await remote.click("#close", { closesTarget: true }), { targetClosed: true });
  await ordinary;
});

test("explicit closing input preserves CDP protocol errors rather than accepting them as closure", async t => {
  const f = settingsTargetProtocol(t), remote = await f.connect();
  f.behavior = (message, socket) => { if (message.method === "Input.dispatchMouseEvent" && message.params.type === "mouseReleased") { socket.reply(message, null, { code: -32000, message: "Input rejected" }); return true; } };
  await assert.rejects(remote.click("#close", { closesTarget: true }), /-32000.*Input rejected/);
  assert.equal(f.sockets[0].readyState, 1);
  remote.disconnect();
});

test("explicit closing input retains the existing CDP timeout when the target stays alive", async t => {
  const f = settingsTargetProtocol(t), remote = await f.connect();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  f.behavior = message => message.method === "Input.dispatchMouseEvent" && message.params.type === "mouseReleased";
  const operation = remote.click("#close", { closesTarget: true });
  const rejected = assert.rejects(operation, /Settings CDP timed out: Input.dispatchMouseEvent/);
  await f.sent("Input.dispatchMouseEvent", "mouseReleased");
  let settled = false; operation.then(() => { settled = true; }, () => { settled = true; });
  t.mock.timers.tick(9999); await Promise.resolve(); assert.equal(settled, false);
  t.mock.timers.tick(1); await rejected;
  assert.equal(f.sockets[0].readyState, 1);
  remote.disconnect();
});

for (const fault of ["disconnect", "socket-error"]) {
  test("explicit closing input cannot hide " + fault, async t => {
    const f = settingsTargetProtocol(t), remote = await f.connect();
    f.behavior = message => message.method === "Input.dispatchMouseEvent" && message.params.type === "mouseReleased";
    const rejected = assert.rejects(remote.click("#close", { closesTarget: true }), fault === "disconnect" ? /Settings target disconnected: Input.dispatchMouseEvent/ : /Settings CDP socket failed: Input.dispatchMouseEvent/);
    await f.sent("Input.dispatchMouseEvent", "mouseReleased");
    if (fault === "disconnect") { remote.disconnect(); } else { f.sockets[0].fail(); f.sockets[0].destroy(); }
    await rejected;
  });
}

test("background Settings driver rejects target closure before the CDP connection opens", async t => {
  const f = settingsTargetProtocol(t, { beforeOpen: socket => socket.destroy() });
  await assert.rejects(f.connect(), /Settings target closed: connect/);
  assert.equal(f.calls.length, 0);
});

test("background Settings driver still rejects duplicate owned auxiliary identities without selecting the parent", async t => {
  const duplicate = { id: "duplicate", type: "page", title: "Settings", url: "about:blank", webSocketDebuggerUrl: "ws://127.0.0.1:5123/devtools/page/duplicate" };
  const f = settingsTargetProtocol(t, { pages: [duplicate, { ...duplicate, id: "second", webSocketDebuggerUrl: "ws://127.0.0.1:5123/devtools/page/second" }] });
  await assert.rejects(f.connect(), /Only one matching application surface/);
  assert.equal(f.sockets.length, 0);
});
