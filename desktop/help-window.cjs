"use strict";

const NAME = "slopsidian-help";
const READY = "slopsidian:help-ready";
const FOCUS = "slopsidian:help-focus";
const CLOSED = "slopsidian:help-closed";
const PREPARE = "slopsidian:help-prepare";
const CANCEL = "slopsidian:help-cancel";
const INFO = "slopsidian:help-info";

/** Read-only, same-origin Help surface, owned by the main application renderer. */
function installHelpWindow({ owner, ipcMain, localUrl, isClosing, background = false, version = null, log = () => {} }) {
  const ownerContents = owner.webContents;
  let current = null;
  let opening = null;
  let permit = null;
  const ownerCurrent = () => !owner.isDestroyed() && !ownerContents.isDestroyed() && localUrl(ownerContents.getURL());
  const ownerAllowed = event => ownerCurrent() && event?.sender === ownerContents && Boolean(event.senderFrame)
    && event.senderFrame === ownerContents.mainFrame && localUrl(event.senderFrame.url);
  const get = () => current && !current.isDestroyed() ? current : null;
  const destroyAll = () => {
    permit = null;
    if (opening) { opening.valid = false; }
    const previous = current; current = null;
    if (previous && !previous.isDestroyed()) { previous.destroy(); }
  };
  const windowOpenHandler = details => {
    if (details.frameName !== NAME) { return null; }
    const allowed = permit; permit = null;
    if (!allowed || allowed.frame !== ownerContents.mainFrame || details.url !== "about:blank" || isClosing() || !ownerCurrent() || get() || opening) { return { action: "deny" }; }
    opening = { frame: ownerContents.mainFrame, valid: true };
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        title: "Slopsidian Help", width: 600, height: 680, minWidth: 320, minHeight: 320,
        parent: owner, backgroundColor: "#1e1e1e", autoHideMenuBar: true, show: false,
        ...(background ? { skipTaskbar: true, focusable: false, webPreferences: { backgroundThrottling: false, offscreen: true } } : {}),
      },
    };
  };
  const didCreateWindow = (child, details) => {
    if (details.frameName !== NAME) { return false; }
    if (get() === child) { return true; }
    const permit = opening; opening = null;
    if (!permit?.valid || permit.frame !== ownerContents.mainFrame || details.url !== "about:blank" || isClosing() || !ownerCurrent() || get()) { child.destroy(); return true; }
    current = child;
    const contents = child.webContents;
    contents.setWindowOpenHandler(() => ({ action: "deny" }));
    for (const event of ["will-navigate", "will-redirect", "will-frame-navigate", "will-attach-webview"]) { contents.on(event, navigation => navigation.preventDefault()); }
    child.on("closed", () => {
      if (current !== child) { return; }
      current = null;
      if (ownerCurrent()) {
        try { ownerContents.send(CLOSED, NAME); }
        catch (error) { log("Could not deliver a Help window update: " + (error instanceof Error ? error.message : String(error))); }
      }
    });
    if (permit?.showRequested) { reveal(); }
    return true;
  };
  const reveal = () => {
    if (background || isClosing() || !ownerCurrent()) { return; }
    const child = get(); if (!child) { return; }
    try { if (child.isMinimized?.()) { child.restore(); } child.show(); if (!child.isDestroyed()) { child.focus(); } }
    catch (error) { log("Could not focus the Help window: " + (error instanceof Error ? error.message : String(error))); }
  };
  const show = (event, name) => {
    if (background || isClosing() || name !== NAME || !ownerAllowed(event)) { return; }
    if (opening) { opening.showRequested = true; return; }
    reveal();
  };
  const prepare = (event, name) => {
    const allowed = name === NAME && !isClosing() && ownerAllowed(event) && !get() && !opening;
    if (allowed) { permit = { frame: ownerContents.mainFrame }; }
    // Electron sends the sync reply at assignment, so commit the grant before replying exactly once.
    event.returnValue = allowed;
  };
  const cancel = (event, name) => {
    if (name !== NAME || !ownerAllowed(event)) { return; }
    permit = null;
    if (opening) { opening.valid = false; opening = null; }
  };
  const info = (event, name) => {
    event.returnValue = name === NAME && !isClosing() && ownerAllowed(event) ? { version: typeof version === "string" ? version : null } : null;
  };
  ipcMain.on(PREPARE, prepare); ipcMain.on(CANCEL, cancel);
  ipcMain.on(INFO, info);
  ipcMain.on(READY, show); ipcMain.on(FOCUS, show);
  ownerContents.on("did-start-navigation", details => { if (details.isMainFrame && !details.isSameDocument) { destroyAll(); } });
  ownerContents.on("render-process-gone", destroyAll);
  owner.once("closed", () => { destroyAll(); ipcMain.removeListener(READY, show); ipcMain.removeListener(FOCUS, show); ipcMain.removeListener(PREPARE, prepare); ipcMain.removeListener(CANCEL, cancel); ipcMain.removeListener(INFO, info); });
  return { windowOpenHandler, didCreateWindow, get, destroyAll };
}

module.exports = { installHelpWindow, helpWindowName: NAME, channels: { PREPARE, CANCEL, INFO, READY, FOCUS, CLOSED } };
