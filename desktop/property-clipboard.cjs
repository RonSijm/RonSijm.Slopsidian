"use strict";
const CHANNEL = "slopsidian:property-clipboard";

/** Delegate only native edit commands to the exact owning local renderer. */
function installPropertyClipboard({ owner, ipcMain, localUrl, popouts, isClosing = () => false }) {
  let disposed = false;
  const owned = contents => !disposed && !isClosing() && !owner.isDestroyed() && !owner.webContents.isDestroyed() && !contents.isDestroyed()
    && (contents === owner.webContents || Boolean(popouts?.names().some(name => popouts.get(name)?.webContents === contents)));
  const handler = (event, operation, ...extra) => {
    const sender = event?.sender, frame = event?.senderFrame;
    if (!sender || !frame || !owned(sender) || frame !== sender.mainFrame
      || !(sender === owner.webContents ? localUrl(frame.url) : frame.url === "about:blank")) {
      throw new Error("Properties clipboard commands belong to the owning local editor window.");
    }
    if (!["cut", "copy", "paste"].includes(operation) || extra.length || typeof sender[operation] !== "function") { throw new Error("Choose Cut, Copy or Paste."); }
    sender[operation](); return true;
  };
  ipcMain.handle(CHANNEL, handler);
  const dispose = () => { if (!disposed) { disposed = true; ipcMain.removeHandler(CHANNEL); } };
  owner.once("closed", dispose);
  return dispose;
}
module.exports = { CHANNEL, installPropertyClipboard };
