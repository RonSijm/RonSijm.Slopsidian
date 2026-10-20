"use strict";

const NAME = "slopsidian-settings";
const REQUEST = "slopsidian:settings-close-request";
const APPROVED = "slopsidian:settings-close-approved";
const CLOSED = "slopsidian:settings-closed";
const FAILED = "slopsidian:settings-close-failed";
const FOCUS = "slopsidian:settings-focus";

/** A separate about:blank surface for the owner's existing Settings/App graph. */
function installSettingsWindow({ owner, ipcMain, localUrl, isClosing, background = false, log = () => {} }) {
  const ownerContents = owner.webContents;
  let current = null;
  let opening = null;
  let requestSerial = 0;
  const ownerCurrent = () => !owner.isDestroyed() && !ownerContents.isDestroyed() && localUrl(ownerContents.getURL());
  const ownerAllowed = event => ownerCurrent() && event?.sender === ownerContents && Boolean(event.senderFrame)
    && event.senderFrame === ownerContents.mainFrame && localUrl(event.senderFrame.url);
  const send = (channel, ...args) => {
    if (!ownerCurrent()) { return; }
    try { ownerContents.send(channel, NAME, ...args); }
    catch (error) { log("Could not deliver a Settings window update: " + (error instanceof Error ? error.message : String(error))); }
  };
  const get = () => current && !current.window.isDestroyed() ? current.window : null;
  const destroyAll = () => {
    if (opening) { opening.valid = false; }
    const previous = current; current = null;
    if (previous && !previous.window.isDestroyed()) { previous.window.destroy(); }
  };
  const failed = (state, reason, requestId) => {
    if (current !== state) { return; }
    state.approved = false; state.attemptId = null;
    send(FAILED, reason, requestId);
  };

  const windowOpenHandler = details => {
    if (details.frameName !== NAME) { return null; }
    if (details.url !== "about:blank" || isClosing() || !ownerCurrent() || get() || opening) { return { action: "deny" }; }
    opening = { frame: ownerContents.mainFrame, valid: true };
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        title: "Settings", width: 900, height: 700, minWidth: 600, minHeight: 400,
        parent: owner, backgroundColor: "#1e1e1e", autoHideMenuBar: true, show: true,
        ...(background ? { show: false, skipTaskbar: true, focusable: false, webPreferences: { backgroundThrottling: false, offscreen: true } } : {}),
      },
    };
  };

  const didCreateWindow = (child, details) => {
    if (details.frameName !== NAME) { return false; }
    if (get() === child) { return true; }
    const permit = opening; opening = null;
    if (!permit?.valid || permit.frame !== ownerContents.mainFrame || details.url !== "about:blank" || isClosing() || !ownerCurrent() || get()) { child.destroy(); return true; }
    const state = current = { window: child, requestId: null, attemptId: null, approved: false };
    const contents = child.webContents;
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    for (const event of ["will-navigate", "will-redirect", "will-frame-navigate", "will-attach-webview"]) {
      contents.on(event, navigation => navigation.preventDefault());
    }
    contents.on("will-prevent-unload", () => {
      if (state.attemptId !== null) { failed(state, "The Settings window refused to close. Its current settings were kept open.", state.attemptId); }
    });
    child.on("close", event => {
      if (current !== state || owner.isDestroyed()) { return; }
      if (state.approved) { state.approved = false; return; }
      // Preparing main-window shutdown is not permission to bypass Settings saves.
      event.preventDefault(); state.attemptId = null; state.requestId = ++requestSerial;
      send(REQUEST, state.requestId);
    });
    child.on("closed", () => {
      if (current !== state) { return; }
      current = null; send(CLOSED);
    });
    return true;
  };

  const approve = (event, name, requestId) => {
    if (!ownerAllowed(event) || name !== NAME || !Number.isSafeInteger(requestId)) {
      log("Ignored a Settings close approval from an unexpected sender."); return;
    }
    const state = current;
    if (!state || state.window.isDestroyed() || state.requestId !== requestId) { return; }
    state.requestId = null; state.approved = true; state.attemptId = requestId;
    const afterClose = closing => {
      if (closing.defaultPrevented) { failed(state, "The Settings window was kept open by another close handler.", requestId); }
    };
    state.window.once("close", afterClose);
    try { state.window.close(); }
    catch (error) {
      state.window.removeListener("close", afterClose);
      failed(state, "The Settings window could not close: " + (error instanceof Error ? error.message : String(error)), requestId);
    } finally { state.approved = false; }
  };
  ipcMain.on(APPROVED, approve);
  const focus = (event, name) => {
    if (background || isClosing() || name !== NAME || !ownerAllowed(event)) { return; }
    const child = get();
    if (!child) { return; }
    try { child.show(); if (!child.isDestroyed()) { child.focus(); } }
    catch (error) { log("Could not focus the Settings window: " + (error instanceof Error ? error.message : String(error))); }
  };
  ipcMain.on(FOCUS, focus);
  ownerContents.on("did-start-navigation", details => { if (details.isMainFrame && !details.isSameDocument) { destroyAll(); } });
  ownerContents.on("render-process-gone", destroyAll);
  owner.once("closed", () => { destroyAll(); ipcMain.removeListener(APPROVED, approve); ipcMain.removeListener(FOCUS, focus); });

  return { windowOpenHandler, didCreateWindow, get, destroyAll };
}

module.exports = { installSettingsWindow, settingsWindowName: NAME, channels: { REQUEST, APPROVED, CLOSED, FAILED, FOCUS } };
