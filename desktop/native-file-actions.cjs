"use strict";
const { lstatSync, realpathSync } = require("node:fs");
const { lstat } = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { canonicalRoot } = require("./attachment-source.cjs");
const CHANNEL = "vault:native-file";
const invalid = () => new Error("The native file target or its owning window changed. Reopen its actions.");
const samePath = (a, b) => process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;

function validPath(value) {
  return typeof value === "string" && value.length <= 4096 && (value === "" || value.split("/").every(s => s.length && !s.startsWith(".")
    && !/[\\:<>"|?*\x00-\x1f\x7f]/.test(s) && !/[. ]$/.test(s) && !/^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])($|\.)/i.test(s)));
}

// Metadata identities only: never read file bytes, save a buffer, or enumerate the vault.
async function captureTarget(target, request) {
  if (!target || target.root !== request.root || target.path !== request.path || !path.isAbsolute(target.root)
    || !["file", "folder"].includes(target.stat?.type) || request.action === "open" && target.stat.type !== "file") { throw invalid(); }
  const rootInfo = await lstat(target.root), base = await canonicalRoot(target.root, rootInfo);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) { throw invalid(); }
  const expectedFull = path.join(target.root, ...request.path.split("/"));
  if (!samePath(path.resolve(expectedFull), path.resolve(target.fullPath))) { throw invalid(); }
  const paths = [base];
  for (const segment of request.path ? request.path.split("/") : []) { paths.push(path.join(paths.at(-1), segment)); }
  const chain = paths.map((full, index) => {
    const info = lstatSync(full, { bigint: true }), last = index === paths.length - 1;
    const folder = !last || target.stat.type === "folder";
    if (info.isSymbolicLink() || (folder ? !info.isDirectory() : !info.isFile()) || !samePath(realpathSync(full), full)) { throw invalid(); }
    return { full, dev: String(info.dev), ino: String(info.ino), birthtime: String(info.birthtimeNs),
      ...(!folder ? { mtime: String(info.mtimeNs), ctime: String(info.ctimeNs), size: String(info.size) } : {}) };
  });
  const leaf = chain.at(-1);
  const mtimeNs = leaf.mtime === undefined ? 0n : BigInt(leaf.mtime);
  const mtimeMs = Number((mtimeNs < 0n ? mtimeNs - 999999n : mtimeNs) / 1000000n);
  if (target.stat.type === "file" && (mtimeMs !== target.stat.mtime || BigInt(leaf.size) > BigInt(Number.MAX_SAFE_INTEGER) || Number(leaf.size) !== target.stat.size
    || request.stat && (request.stat.mtime !== target.stat.mtime || request.stat.size !== target.stat.size))) { throw invalid(); }
  if (request.kind !== target.stat.type) { throw invalid(); }
  return { base, chain, fullPath: leaf.full };
}

function createNativeFileActions({ authorize, resolveTarget, shell, now = Date.now, ticket = randomUUID }) {
  const pending = new Map(), generations = new WeakMap(), watches = new Map();
  let disposed = false;
  const authenticate = event => {
    if (disposed || !authorize(event)) { throw invalid(); }
    const sender = event.sender;
    if (!watches.has(sender)) {
      const retire = () => { generations.set(sender, (generations.get(sender) ?? 0) + 1); for (const [id, p] of pending) { if (p.sender === sender) { pending.delete(id); } } };
      const navigate = (_event, _url, sameDocument, mainFrame) => { if (mainFrame && !sameDocument) { retire(); } };
      const destroyed = () => { retire(); watches.get(sender)?.(); watches.delete(sender); };
      sender.on("did-start-navigation", navigate); sender.on("destroyed", destroyed); sender.on("render-process-gone", retire);
      watches.set(sender, () => { sender.removeListener("did-start-navigation", navigate); sender.removeListener("destroyed", destroyed); sender.removeListener("render-process-gone", retire); });
    }
    return { sender, frame: event.senderFrame, generation: generations.get(sender) ?? 0 };
  };
  const sameOwner = (event, p) => {
    const owner = authenticate(event);
    if (owner.sender !== p.sender || owner.frame !== p.frame || owner.generation !== p.generation) { throw invalid(); }
  };
  const prune = () => { for (const [id, p] of pending) { if (now() - p.created > 30000) { pending.delete(id); } } };
  const handle = async (event, operation, value) => {
    const owner = authenticate(event); prune();
    if (operation === "prepare") {
      if (!value || typeof value.root !== "string" || !path.isAbsolute(value.root) || !validPath(value.path)
        || !["open", "reveal"].includes(value.action) || !["file", "folder"].includes(value.kind)
        || !value.path && value.action !== "reveal" || pending.size >= 64) { throw invalid(); }
      const request = { root: value.root, path: value.path, action: value.action, kind: value.kind, stat: value.stat && { mtime: value.stat.mtime, size: value.stat.size } };
      const target = await resolveTarget(request.root, request.path), captured = await captureTarget(target, request);
      sameOwner(event, owner);
      if (pending.size >= 64) { throw invalid(); }
      const id = ticket(); pending.set(id, { ...owner, request, captured, created: now() }); return id;
    }
    const p = pending.get(value);
    if (!p) { throw invalid(); }
    // A foreign sender cannot consume an owner's ticket; an owner can dispatch it only once.
    sameOwner(event, p); pending.delete(value);
    if (operation === "cancel") { return true; }
    if (operation !== "dispatch") { throw invalid(); }
    const target = await resolveTarget(p.request.root, p.request.path), current = await captureTarget(target, p.request);
    // Reconfirm the backend's selected vault after asynchronous canonical-root validation.
    const confirmed = await resolveTarget(p.request.root, p.request.path);
    sameOwner(event, p);
    if (now() - p.created > 30000 || confirmed.root !== target.root || confirmed.path !== target.path || confirmed.fullPath !== target.fullPath
      || confirmed.stat.type !== target.stat.type || target.stat.type === "file" && (confirmed.stat.mtime !== target.stat.mtime || confirmed.stat.size !== target.stat.size)
      || JSON.stringify(current) !== JSON.stringify(p.captured)) { throw invalid(); }
    for (const entry of current.chain) {
      const info = lstatSync(entry.full, { bigint: true });
      if (info.isSymbolicLink() || String(info.dev) !== entry.dev || String(info.ino) !== entry.ino || String(info.birthtimeNs) !== entry.birthtime || !samePath(realpathSync(entry.full), entry.full)
        || entry.size !== undefined && (!info.isFile() || String(info.size) !== entry.size || String(info.mtimeNs) !== entry.mtime || String(info.ctimeNs) !== entry.ctime)
        || entry.size === undefined && !info.isDirectory()) { throw invalid(); }
    }
    // No await separates the final identity check and the OS handoff. The OS can still refuse delivery.
    if (p.request.action === "open") {
      const error = await shell.openPath(current.fullPath);
      if (error) { throw new Error("Unable to open the file in its default application: " + error); }
    } else { shell.showItemInFolder(current.fullPath); }
    sameOwner(event, p); return true;
  };
  return { handle, dispose() { disposed = true; pending.clear(); for (const cleanup of watches.values()) { cleanup(); } watches.clear(); } };
}

function installNativeFileActions({ owner, ipcMain, localUrl, popouts, isClosing, resolveTarget, shell, recordOnly = false }) {
  const records = [];
  let denyNext = false, holdNext = false, held = null;
  const authorize = event => {
    const sender = event?.sender, frame = event?.senderFrame;
    return sender && frame && !isClosing() && !owner.isDestroyed() && !owner.webContents.isDestroyed() && !sender.isDestroyed() && frame === sender.mainFrame
      && (sender === owner.webContents ? localUrl(frame.url) : frame.url === "about:blank" && popouts.names().some(name => popouts.get(name)?.webContents === sender));
  };
  const delivery = recordOnly ? { openPath: fullPath => { const denied = denyNext; denyNext = false; records.push({ action: "open", fullPath, result: denied ? "refused" : "recorded" }); return denied ? "Synthetic native shell refusal" : ""; }, showItemInFolder: fullPath => { records.push({ action: "reveal", fullPath, result: "recorded" }); } } : shell;
  const actions = createNativeFileActions({ authorize, resolveTarget, shell: delivery });
  ipcMain.handle(CHANNEL, async (event, operation, value) => {
    const result = await actions.handle(event, operation, value);
    // The smoke boundary can delay only the acknowledgement of a genuinely prepared native ticket.
    if (recordOnly && operation === "prepare" && holdNext) { holdNext = false; return new Promise((resolve, reject) => { held = { resolve: () => resolve(result), reject }; }); }
    return result;
  });
  if (recordOnly) { ipcMain.handle(CHANNEL + ":records", (event, operation = "read") => {
    if (!authorize(event)) { throw invalid(); }
    if (operation === "read") { return records.slice(); }
    if (operation === "deny-next") { denyNext = true; return true; }
    if (operation === "hold-next") { if (holdNext || held) { throw invalid(); } holdNext = true; return true; }
    if (operation === "held") { return Boolean(held); }
    if (operation === "release") { const pending = held; held = null; pending?.resolve(); return true; }
    throw invalid();
  }); }
  owner.once("closed", () => { held?.reject(invalid()); held = null; actions.dispose(); ipcMain.removeHandler(CHANNEL); if (recordOnly) { ipcMain.removeHandler(CHANNEL + ":records"); } });
  return actions;
}
module.exports = { CHANNEL, validPath, createNativeFileActions, installNativeFileActions };
