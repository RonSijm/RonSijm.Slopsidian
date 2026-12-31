import { filesMainConfiguration } from "./files-main-config.mjs";
// Synthetic acceptance driver port. See compatibility-driver-manifest.json for exact declared changes.
// Published WASM and genuine writable OPFS acceptance. No external folder or OS picker is used.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { startWebServer } from "../../../tools/serve-web.mjs";
import { coreVerificationInputs } from "../../../tools/core-verification-inputs.mjs";
import { withOpfsFixtureLock } from "../../../tools/opfs-fixture-lock.mjs";
import { createErrorLogAudit } from "../../../tools/error-log-audit.mjs";
import { checkLinkedViewActions } from "../../../tools/linked-view-scenarios.mjs";
import { checkSettingsDefaults } from "../../../tools/settings-defaults-scenarios.mjs";
import { checkEditorInput } from "../../../tools/editor-input-scenarios.mjs";
import { checkTableAuthoring } from "../../../tools/table-authoring-scenarios.mjs";
import { checkBasesControls } from "../../../tools/bases-controls-scenarios.mjs";
import { checkFileCopyActions } from "../../../tools/file-copy-scenarios.mjs";
import { checkFilePolicyImages } from "../../../tools/file-policy-image-scenarios.mjs";
import { connectSettingsTarget } from "../../../tools/settings-target.mjs";
import {TAB_CLOSE_INPUTS,checkTabClosing} from "../../../tools/tab-close-scenarios.mjs";
import {ENTRY_COPY_INPUTS,ENTRY_COPY_EMPTY,checkEntryCopies} from "../../../tools/entry-copy-scenarios.mjs";
import {VIEW_IMAGE_INPUTS,checkViewImageMenus} from "../../../tools/view-image-menu-scenarios.mjs";
import { WINDOW_MENU_PATH, WINDOW_MENU_SOURCE, checkWindowMenus } from "../../../tools/window-menu-scenarios.mjs";
import { checkHistoryMenus } from "../../../tools/history-menu-scenarios.mjs";
import { checkHistoryBranches } from "../../../tools/history-branch-scenarios.mjs";
import { BOOKMARK_FILE_ACTIONS_SOURCE, checkBookmarkFileActions } from "../../../tools/bookmark-file-actions-scenarios.mjs";
import { checkBookmarkViewActions } from "../../../tools/bookmark-view-actions-scenarios.mjs";
import { SEARCH_MENU_INPUTS, checkSearchResultsMenu } from "../../../tools/search-results-menu-scenarios.mjs";
import { NATIVE_FILE_INPUTS, checkNativeFileActions } from "../../../tools/native-file-actions-scenarios.mjs";
import { FILE_MOVE_INPUTS, checkFileMove } from "../../../tools/file-move-scenarios.mjs";
import { checkNoticeLayout } from "../../../tools/notice-layout-scenarios.mjs";
import { checkMixedFiles } from "../../../tools/mixed-files-scenarios.mjs";
import { checkFilesKeyboard } from "../../../tools/files-keyboard-scenarios.mjs";
import { checkMixedCopyTo } from "./mixed-copyto-scenarios-c3.mjs";
import { checkMixedRename } from "../../../tools/mixed-rename-scenarios.mjs";
import { checkMixedRemoval } from "../../../tools/mixed-removal-scenarios.mjs";
import { checkMixedTransfers } from "../../../tools/mixed-transfers-scenarios.mjs";
import { TAB_GROUP_INPUTS, checkTabGroupMenu, checkTabGroupReload } from "../../../tools/tab-group-menu-scenarios.mjs";

const { acknowledgedQuit, assertCleanExit, fixtureDrainScript, request: quitRequest, ack: quitAck } = createRequire(import.meta.url)("../../../tools/web-smoke-quit.cjs");
const { readQuitTrace } = createRequire(import.meta.url)("../../../tools/web-smoke-quit-trace.cjs");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const arguments_ = process.argv.slice(2);
assert.ok(arguments_.every(value => value.startsWith("--output=") || value === "--view-image-menus" || value === "--entry-copy" || value === "--table-file-controls" || value === "--bases-inline-authoring" || value === "--history-menus" || value === "--tab-close-menus" || value === "--window-menus" || value === "--bookmark-file-actions" || value === "--bookmark-view-actions" || value === "--search-results-menu" || value === "--tab-group-menu" || value === "--native-file-actions" || value === "--file-move" || value === "--notice-layout" || value === "--mixed-files" || value === "--mixed-transfers" || value === "--mixed-removal" || value === "--mixed-rename" || value === "--mixed-copyto" || (value === "--files-keyboard" || value === "--files-root-menus" || value === "--mixed-trash-recovery")), "Usage: node tools/document-actions-web-smoke.mjs [--view-image-menus|--entry-copy|--table-file-controls|--bases-inline-authoring|--history-menus|--tab-close-menus|--window-menus|--bookmark-file-actions|--bookmark-view-actions|--search-results-menu|--tab-group-menu|--native-file-actions|--file-move|--notice-layout|--mixed-files|--mixed-transfers|--mixed-removal|--mixed-rename|--mixed-copyto|--files-keyboard|--files-root-menus|--mixed-trash-recovery] [--output=<directory>] (background OPFS only)");
const viewImageMenus=arguments_.includes("--view-image-menus");
assert.ok(!viewImageMenus||arguments_.filter(value=>!value.startsWith("--output=")).length===1,"Choose one focused workflow once");
const entryCopies=arguments_.includes("--entry-copy");
assert.ok(!entryCopies||arguments_.filter(value=>!value.startsWith("--output=")).length===1,"Choose one focused workflow once");
const tabClosing=arguments_.includes("--tab-close-menus");
assert.ok(!tabClosing || arguments_.filter(v=>v==="--tab-close-menus").length===1&&!arguments_.some(v=>["--window-menus","--history-menus","--bookmark-file-actions","--navigation-controls","--table-file-controls","--bases-inline-authoring"].includes(v)),"Choose one focused workflow once");
const windowMenus = arguments_.includes("--window-menus");
assert.ok(!windowMenus || arguments_.filter(value=>value==="--window-menus").length===1 && !arguments_.some(value=>["--navigation-controls","--table-file-controls","--bases-inline-authoring","--history-menus","--bookmark-file-actions"].includes(value)),"Choose one focused workflow once");
const noticeLayout = arguments_.includes("--notice-layout");
const mixedFiles = arguments_.includes("--mixed-files");
const mixedTransfers = arguments_.includes("--mixed-transfers");
const mixedRemoval = arguments_.includes("--mixed-removal");
const mixedRename = arguments_.includes("--mixed-rename");
const mixedCopyTo = arguments_.includes("--mixed-copyto");
const filesRootMenus = arguments_.includes("--files-root-menus");
const mixedTrashRecovery = arguments_.includes("--mixed-trash-recovery");
const filesKeyboard = mixedTrashRecovery || filesRootMenus || arguments_.includes("--files-keyboard");
const fileMove = filesKeyboard || mixedCopyTo || mixedRename || mixedRemoval || mixedTransfers || mixedFiles || noticeLayout || arguments_.includes("--file-move");
assert.ok(!fileMove||arguments_.filter(value=>!value.startsWith("--output=")).length===1,"Choose one focused workflow once");
const nativeFileActions = arguments_.includes("--native-file-actions");
assert.ok(!nativeFileActions||arguments_.filter(value=>!value.startsWith("--output=")).length===1,"Choose one focused workflow once");
const tabGroupMenu = arguments_.includes("--tab-group-menu");
assert.ok(!tabGroupMenu||arguments_.filter(value=>!value.startsWith("--output=")).length===1,"Choose one focused workflow once");
const searchResultsMenu = arguments_.includes("--search-results-menu");
assert.ok(!searchResultsMenu||arguments_.filter(value=>!value.startsWith("--output=")).length===1,"Choose one focused workflow once");
const bookmarkViewActions = arguments_.includes("--bookmark-view-actions");
assert.ok(!bookmarkViewActions||arguments_.filter(value=>!value.startsWith("--output=")).length===1,"Choose one focused workflow once");
const bookmarkFileActions = fileMove || nativeFileActions || tabGroupMenu || searchResultsMenu || bookmarkViewActions || arguments_.includes("--bookmark-file-actions");
assert.ok(!bookmarkFileActions || arguments_.filter(value => value === "--bookmark-file-actions" || value === "--bookmark-view-actions" || value === "--search-results-menu" || value === "--tab-group-menu" || value === "--native-file-actions" || value === "--file-move" || value === "--notice-layout" || value === "--mixed-files" || value === "--mixed-transfers" || value === "--mixed-removal" || value === "--mixed-rename" || value === "--mixed-copyto" || (value === "--files-keyboard" || value === "--files-root-menus" || value === "--mixed-trash-recovery")).length === 1 && !arguments_.some(value => ["--table-file-controls", "--bases-inline-authoring", "--history-menus"].includes(value)), "Choose one focused workflow once");
const historyMenus = arguments_.includes("--history-menus");
assert.ok(!historyMenus || arguments_.filter(value => value === "--history-menus").length === 1 && !arguments_.includes("--table-file-controls") && !arguments_.includes("--bases-inline-authoring"), "Choose one focused workflow once");
const basesInlineAuthoring = arguments_.includes("--bases-inline-authoring");
const tableFileControls = arguments_.includes("--table-file-controls") || basesInlineAuthoring;
assert.ok(!basesInlineAuthoring || !arguments_.includes("--table-file-controls"), "Choose one focused workflow");
assert.ok(arguments_.filter(value => value === "--bases-inline-authoring").length <= 1, "Supply each option at most once");
assert.ok(arguments_.filter(value => value === "--table-file-controls").length <= 1, "Supply each option at most once");
const outputArguments = arguments_.filter(value => value.startsWith("--output="));
assert.ok(outputArguments.length <= 1, "Supply each option at most once");
const output = filesMainConfiguration.output;
const published = filesMainConfiguration.webOutput, name = viewImageMenus ? "view-image-opfs-web-smoke" : entryCopies ? "entry-copy-opfs-web-smoke" : tabClosing ? "tab-close-opfs-web-smoke" : windowMenus ? "window-menus-opfs-web-smoke" : filesKeyboard ? "files-keyboard-opfs-web-smoke" : mixedCopyTo ? "mixed-copyto-opfs-web-smoke" : mixedRename ? "mixed-rename-opfs-web-smoke" : mixedRemoval ? "mixed-removal-opfs-web-smoke" : mixedTransfers ? "mixed-transfers-opfs-web-smoke" : mixedFiles ? "mixed-files-opfs-web-smoke" : noticeLayout ? "notice-layout-opfs-web-smoke" : fileMove ? "file-move-opfs-web-smoke" : nativeFileActions ? "native-file-actions-opfs-web-smoke" : tabGroupMenu ? "tab-group-menu-opfs-web-smoke" : searchResultsMenu ? "search-results-menu-opfs-web-smoke" : bookmarkViewActions ? "bookmark-view-actions-opfs-web-smoke" : bookmarkFileActions ? "bookmark-file-actions-opfs-web-smoke" : historyMenus ? "history-menus-opfs-web-smoke" : basesInlineAuthoring ? "bases-inline-authoring-web-smoke" : tableFileControls ? "table-file-controls-web-smoke" : "document-actions-web-smoke";
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const MANAGED_WORKSPACE_PATH = ".obsidian/vault-dotnet-workspace.json";
await mkdir(output, { recursive: true });
await mkdir(join(root, ".runtime"), { recursive: true });
const fixture = await mkdtemp(join(output, "fixture-"));
const shortHome = await mkdtemp(join(tmpdir(), "document-actions-web-"));
const profile = join(shortHome, "profile");
await mkdir(profile);
const report = {
  schemaVersion: 1, status: "running", scope: viewImageMenus ? "published-WASM writable OPFS Graph screenshots and Canvas image menus" : tabClosing ? "published-WASM opfs pin-aware bulk tab closing" : windowMenus ? "published-WASM writable-OPFS contextual file and tab windows" : filesKeyboard ? "published-WASM actual Files tree keyboard navigation and type-ahead" : mixedCopyTo ? "published-WASM reviewed destination copies and modifier-copy Files dragging" : mixedRename ? "published-WASM reviewed mixed Files batch renaming" : mixedRemoval ? "published-WASM reviewed mixed Files removal" : mixedTransfers ? "published-WASM actual reviewed mixed Files drag/drop" : mixedFiles ? "published-WASM real mixed Files selections" : noticeLayout ? "published-WASM shared notice placement" : fileMove ? "published-WASM opfs captured file/folder move chooser" : nativeFileActions ? "published-WASM writable OPFS honest native file-action availability" : tabGroupMenu ? "published-WASM writable OPFS tab-group menus and live stacking" : searchResultsMenu ? "published-WASM writable OPFS Search results More, copy review and contextual bookmarks" : bookmarkFileActions ? "published-WASM writable OPFS contextual bookmark actions and indicators" : historyMenus ? "published-WASM writable OPFS history menus" : basesInlineAuthoring ? "published-WASM writable OPFS inline Bases authoring" : tableFileControls ? "published-WASM writable OPFS table, Bases, Copy path, internal-link policy, embedded images and palette" : "published-WASM writable OPFS document actions, Editor defaults, accent and input", host: "browser", mode: "background",
  startedAt: new Date().toISOString(), checks: [], captures: [], fixtureDirectory: fixture, profile,
  rendererNodeIntegration: false, realExternalDirectoryPicker: false, writableOpfs: true, chooserBoundaryFixture: true, physicalClipboardTested: false, osForegroundTested: false,
  limits: [
    "Real published WASM and genuine writable Origin Private File System handles in a fresh isolated profile. A one-use explicit chooser boundary returns only the captured actual handle; external-folder access and a native picker are not tested.",
    "Trusted renderer input uses CDP focus emulation in hidden offscreen windows. No OS focus, physical clipboard, OS drag, microphone or system-dialog acceptance is claimed.",
    "Clipboard and drag inputs use only explicitly reported renderer DataTransfer/ClipboardEvent boundaries. Native color values use an explicit field-value boundary; no system color picker is opened.",
    "The same three public driver functions and source/Undo/owner assertions run through strict real-OPFS filesystem ports. No fake FileSystemHandle, patched application API or permission-result override is used.",
  ],
};
const errorAudit = createErrorLogAudit(output, name);
const exceptions = [], badResponses = [], failedLoads = [], javascriptDialogs = [], consoleErrors = [];
const connections = new Set();
let server, child, main, debugEndpoint, sourceBefore, artifactsBefore, processError;
let log = "", stdout = "", exitRecord = null, forceStopped = false;
let resolveExit, resolveClose, resolveAck;
const exited = new Promise(resolve_ => { resolveExit = resolve_; });
const processClosed = new Promise(resolve_ => { resolveClose = resolve_; });
const acknowledged = new Promise(resolve_ => { resolveAck = resolve_; });

async function until(predicate, label, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (processError) throw processError;
    if (exitRecord) throw Error("The owned browser exited while waiting for " + label);
    if (await predicate()) return;
    await delay(40);
  }
  throw Error("Timed out waiting for " + label);
}
async function treeIdentity(directory) {
  const files = [];
  async function walk(folder) {
    for (const entry of (await readdir(folder, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) await walk(path);
      else files.push({ path: relative(directory, path).replaceAll("\\", "/"), sha256: sha256(await readFile(path)) });
    }
  }
  await walk(directory);
  const core = JSON.parse(await readFile(join(directory, "wwwroot/core-verification.json"), "utf8"));
  const manifest = JSON.parse(await readFile(join(directory, "wwwroot/offline-manifest.json"), "utf8"));
  const publish = JSON.parse(await readFile(join(directory, "publish-info.json"), "utf8"));
  assert.equal(publish.offlineVersion, manifest.version, "Published site and offline manifest must identify the same build");
  const worker = await readFile(join(directory, "wwwroot/service-worker.js"));
  assert.equal(sha256(worker), manifest.serviceWorker.sha256, "Published worker bytes match the manifest");
  return { files: files.length, sha256: sha256(JSON.stringify(files)), embeddedSourceFingerprint: core.sourceFingerprint,
    offlineVersion: manifest.version, basePath: publish.basePath, manifestSha256: sha256(await readFile(join(directory, "wwwroot/offline-manifest.json"))) };
}
async function targets() {
  const response = await fetch(debugEndpoint + "/json/list", { signal: AbortSignal.timeout(5000) });
  assert.equal(response.ok, true, "Owned CDP target inventory is available"); return response.json();
}
async function connect(target, label, emulateFocus = true) {
  const socket = new WebSocket(target.webSocketDebuggerUrl), pending = new Map();
  let sequence = 0;
  const closed = new Promise(resolve_ => socket.addEventListener("close", resolve_, { once: true }));
  const rejectPending = error => { for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(error); } pending.clear(); };
  const command = (method, params = {}, timeout = 30000) => new Promise((resolve_, reject) => {
    assert.notEqual(method, "Page.bringToFront", "Background Settings validation must never activate a native window");
    if (socket.readyState !== WebSocket.OPEN) { reject(Error(label + " CDP is not open: " + method)); return; }
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(label + " CDP timed out: " + method)); }, timeout);
    pending.set(id, { resolve: resolve_, reject, timer });
    try { socket.send(JSON.stringify({ id, method, params })); }
    catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
  });
  socket.addEventListener("message", event => {
    let message;
    try { message = JSON.parse(event.data); errorAudit.onEvent(message); }
    catch (error) { processError ??= error; return; }
    const entry = pending.get(message.id);
    if (entry) { pending.delete(message.id); clearTimeout(entry.timer); message.error ? entry.reject(Error(JSON.stringify(message.error))) : entry.resolve(message.result); return; }
    if (message.method === "Runtime.exceptionThrown") exceptions.push({ label, details: message.params.exceptionDetails });
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") consoleErrors.push({ label, args: message.params.args, stackTrace: message.params.stackTrace });
    if (message.method === "Network.responseReceived" && message.params.response.status >= 400) badResponses.push({ label, url: message.params.response.url, status: message.params.response.status });
    if (message.method === "Network.loadingFailed") failedLoads.push({ label, ...message.params });
    if (message.method === "Page.javascriptDialogOpening") {
      javascriptDialogs.push({ label, ...message.params });
      void command("Page.handleJavaScriptDialog", { accept: false }).catch(error => { processError ??= error; });
    }
  });
  socket.addEventListener("close", () => rejectPending(Error(label + " CDP closed")));
  socket.addEventListener("error", () => rejectPending(Error(label + " CDP socket error")));
  await new Promise((resolve_, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(Error(label + " CDP open timed out")); }, 10000);
    socket.addEventListener("open", () => { clearTimeout(timer); resolve_(); }, { once: true });
    socket.addEventListener("error", () => { clearTimeout(timer); reject(Error(label + " CDP connection failed")); }, { once: true });
  });
  const evaluate = async expression => {
    const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, 60000);
    assert.ok(!result.exceptionDetails, result.exceptionDetails?.exception?.description ?? result.exceptionDetails?.text);
    return result.result.value;
  };
  const wait = (expression, label_ = expression, timeout) => until(() => evaluate("Boolean(" + expression + ")"), label_, timeout);
  const click = async selector => {
    const point = await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled)throw Error("Missing or disabled original control");e.scrollIntoView({block:"center",inline:"center"});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,reachable:r.width>0&&r.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&e.contains(document.elementFromPoint(x,y))}})()`);
    assert.equal(point.reachable, true, "Original control is visible and unobscured: " + selector);
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await command("Input.dispatchMouseEvent", { type, x: point.x, y: point.y, ...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }) });
  };
  const press = async (key, code, keyCode, modifiers = 0) => {
    const text = !modifiers && (key === "Enter" ? "\r" : key === " " ? " " : "");
    for (const type of ["keyDown", "keyUp"]) await command("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers, ...(type === "keyDown" && text ? { text, unmodifiedText: text } : {}) });
  };
  const connection = { target, socket, command, evaluate, wait, click, press, closed, disconnect() { socket.close(); } };
  connections.add(connection);
  await command("Runtime.enable"); await command("Page.enable"); await command("Network.enable");
  if (emulateFocus) await command("Emulation.setFocusEmulationEnabled", { enabled: true });
  return connection;
}
async function capture(label, options = {}) {
  assert.match(label, /^[a-z0-9_-]+$/i);
  const result = await (options.command ?? main.command)("Page.captureScreenshot", { format: "png", fromSurface: true });
  const bytes = Buffer.from(result.data, "base64");
  assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", "The hidden target produced a real PNG");
  const path = join(output, name + "-" + label + ".png"); await writeFile(path, bytes);
  report.captures.push({ label, path, bytes: bytes.length, sha256: sha256(bytes) });
}
async function stopOwned() {
  forceStopped = true;
  if (child && !exitRecord && child.pid) child.kill();
  if (child) await Promise.race([processClosed, delay(5000).then(() => { throw Error("Owned browser did not stop after termination"); })]);
}

async function installOpfsFixture(name, inputs, withFixtureLock, resumeRoot = null) {
  if (globalThis.__documentActionsOpfs || (resumeRoot ? app.vault.rootPath !== resumeRoot || app.vault.readOnly || inputs.length : app.vault.rootPath) || !isSecureContext || typeof navigator.storage?.getDirectory !== "function") throw Error("A fresh secure profile or the exact acknowledged reloaded OPFS mount is required");
  const storage = await navigator.storage.getDirectory();
  if (!resumeRoot) { try { await storage.getDirectoryHandle(name); throw Error("The isolated OPFS name already exists"); } catch (error) { if (error.name !== "NotFoundError") throw error; } }
  const handle = await storage.getDirectoryHandle(name, { create: !resumeRoot });
  if (!(handle instanceof FileSystemDirectoryHandle) || handle.kind !== "directory" || typeof handle.queryPermission !== "function" || typeof handle.isSameEntry !== "function" || await handle.queryPermission({ mode: "readwrite" }) !== "granted") throw Error("The genuine OPFS handle cannot satisfy the unchanged BrowserVault API");
  const p = globalThis.__documentActionsOpfs = { name, storage, handle, root: null, calls: [], writes: [], picker: [], queue: Promise.resolve(), mounted: false,
    descriptor: Object.getOwnPropertyDescriptor(window, "showDirectoryPicker"), original: window.showDirectoryPicker, pickerRestored: false };
  if (resumeRoot) { p.root = resumeRoot; p.mounted = true; p.pickerRestored = true; }
  p.owned = async () => {
    if (__documentActionsOpfs !== p || p.mounted && (app.vault.rootPath !== p.root || app.vault.readOnly || app.changingVault)) throw Error("OPFS port lost its original writable mount");
    if (!await (await storage.getDirectoryHandle(name)).isSameEntry(handle)) throw Error("The original OPFS fixture directory was replaced");
  };
  const parts = path => {
    if (typeof path !== "string" || !path || path.length > 4096 || path.includes("\\") || path.split("/").some(part => !part || part === "." || part === ".." || /[\x00-\x1f]/.test(part))) throw Error("Invalid relative OPFS port path");
    return path.split("/");
  };
  const directory = async segments => { let current = handle; for (const part of segments) { current = await current.getDirectoryHandle(part); await p.owned(); } return current; };
  const exists = async (parent, name) => { try { return await parent.getFileHandle(name); } catch (error) { if (error.name === "NotFoundError") return null; throw error; } };
  const encode = bytes => { let text = ""; for (let i = 0; i < bytes.length; i += 16384) text += String.fromCharCode(...bytes.subarray(i, i + 16384)); return btoa(text); };
  const fail = (code, message) => { throw Object.assign(Error(message), { code }); };
  function nodeFsErrorCode(error) {
    if (typeof error?.code === "string" && error.code) return error.code;
    switch (error?.name) {
      case "NotFoundError": return "ENOENT";
      case "TypeMismatchError": return "EISDIR";
      case "InvalidModificationError": return "ENOTEMPTY";
      case "NoModificationAllowedError": return "EACCES";
      default: return "EOPFS";
    }
  }
  p.dispatch = async (operation, path, options = {}) => {
    const run = async () => {
      try {
        await p.owned(); const segments = parts(path), name = segments.pop(); p.calls.push({ operation, path, at: Date.now() });
        if (operation === "mkdir") {
          if (options.recursive) {
            let current = handle; for (const part of [...segments, name]) { current = await current.getDirectoryHandle(part, { create: true }); await p.owned(); }
          } else {
            const parent = await directory(segments); let occupied = false;
            try { await parent.getDirectoryHandle(name); occupied = true; } catch (error) { if (error.name !== "NotFoundError") throw error; }
            if (occupied || await exists(parent, name)) fail("EEXIST", "The OPFS directory path already exists");
            await p.owned(); await parent.getDirectoryHandle(name, { create: true });
          }
        } else {
          const parent = await directory(segments);
          if (operation === "readFile") {
            const file = await (await parent.getFileHandle(name)).getFile(); if (file.size > 8 * 1024 * 1024) fail("EFBIG", "The OPFS acceptance port is bounded to8MiB");
            const bytes = new Uint8Array(await file.arrayBuffer()); await p.owned(); return { ok: true, base64: encode(bytes) };
          }
          if (operation === "writeFile") {
            if (!["w", "wx"].includes(options.flag)) throw Error("Unsupported OPFS write flag");
            const prior = await exists(parent, name); if (options.flag === "wx" && prior) fail("EEXIST", "The exclusive OPFS file already exists");
            await p.owned(); const file = prior ?? await parent.getFileHandle(name, { create: true });
            const bytes = Uint8Array.from(atob(options.base64), c => c.charCodeAt(0));
            if (bytes.length > 8 * 1024 * 1024) fail("EFBIG", "The OPFS acceptance write is bounded to8MiB");
            const stream = await file.createWritable();
            try { await p.owned(); await stream.write(bytes); await p.owned(); await stream.close(); } catch (error) { try { await stream.abort(); } catch {} throw error; }
            p.writes.push({ path, bytes: bytes.length, flag: options.flag });
          } else if (operation === "unlink") {
            const original = await parent.getFileHandle(name); await p.owned(); if (!await original.isSameEntry(await parent.getFileHandle(name))) throw Error("The file changed before removal"); await parent.removeEntry(name);
          } else if (operation === "rmdir") {
            const original = await parent.getDirectoryHandle(name); for await (const _ of original.keys()) fail("ENOTEMPTY", "Nonrecursive OPFS directory cleanup refused a nonempty folder");
            await p.owned(); if (!await original.isSameEntry(await parent.getDirectoryHandle(name))) throw Error("The directory changed before removal"); await parent.removeEntry(name);
          } else throw Error("Unsupported OPFS filesystem port operation");
        }
        await p.owned(); return { ok: true };
      } catch (error) {
        return { ok: false, code: nodeFsErrorCode(error), message: String(error.message ?? error) };
      }
    };
    const locked = () => withFixtureLock(p, run);
    const result = p.queue.then(locked, locked); p.queue = result; return result;
  };
  p.inventory = () => withFixtureLock(p, async () => {
    await p.owned(); const files = [], folders = [];
    const visit = async (directory, prefix = "") => {
      for await (const [name, entry] of directory.entries()) {
        const path = prefix + name; if (entry.kind === "directory") { folders.push(path); await visit(entry, path + "/"); }
        else { const bytes = await (await entry.getFile()).arrayBuffer(); files.push({ path, bytes: bytes.byteLength, sha256: [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(b => b.toString(16).padStart(2, "0")).join("") }); }
      }
    };
    await visit(handle); await p.owned(); return { files: files.sort((a,b)=>a.path.localeCompare(b.path)), folders: folders.sort() };
  });
  for (const input of inputs) {
    const segments = parts(input.path); segments.pop(); if (segments.length) { const r = await p.dispatch("mkdir", segments.join("/"), { recursive: true }); if (!r.ok) throw Error(r.message); }
    const r = await p.dispatch("writeFile", input.path, { flag: "wx", base64: input.base64 }); if (!r.ok) throw Error(r.message);
  }
  if (resumeRoot) {
    await p.owned(); const r = indexedDB.open("vault-dotnet:" + new URL(document.baseURI).pathname, 1), db = await new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    try { const r = db.transaction("vaults").objectStore("vaults").get(resumeRoot), record = await new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); if (!(record?.handle instanceof FileSystemDirectoryHandle) || !await record.handle.isSameEntry(handle)) throw Error("Reloaded OPFS handle differs from the original stored mount"); } finally { db.close(); }
    return { resumed: true, root: resumeRoot, sameStoredHandle: true, chooserUnchanged: window.showDirectoryPicker === p.original };
  }
  const picker = async options => {
    if (p.picker.length || !options || options.mode !== "readwrite" || options.id !== "vault-dotnet-open") throw Error("Only one actual Open-folder chooser boundary is authorized");
    await p.owned(); p.picker.push({ options, userActivation: navigator.userActivation.isActive, genuineHandle: handle instanceof FileSystemDirectoryHandle }); return handle;
  };
  Object.defineProperty(window, "showDirectoryPicker", { configurable: true, writable: true, value: picker });
  p.restorePicker = () => {
    if (window.showDirectoryPicker !== picker) throw Error("The owned chooser boundary was replaced");
    if (p.descriptor) Object.defineProperty(window, "showDirectoryPicker", p.descriptor); else delete window.showDirectoryPicker;
    p.pickerRestored = window.showDirectoryPicker === p.original; if (!p.pickerRestored) throw Error("The original chooser descriptor was not restored"); return true;
  };
  return { name, kind: handle.kind, constructor: handle.constructor.name, queryPermission: await handle.queryPermission({ mode: "readwrite" }), requestPermissionCalled: false, methods: ["getDirectoryHandle", "getFileHandle", "removeEntry", "entries", "isSameEntry", "queryPermission"].every(key => typeof handle[key] === "function") };
}

function opfsFilePorts(directory) {
  const prefix = resolve(directory), calls = [], exclusiveCreates = [];
  const relativePath = path => {
    assert.equal(typeof path, "string", "OPFS ports accept explicit owned paths only");
    const absolute = resolve(path), difference = relative(prefix, absolute);
    assert.ok(difference && !difference.startsWith("..") && !isAbsolute(difference), "OPFS filesystem ports must stay below the exact sentinel");
    return difference.replaceAll("\\", "/");
  };
  const run = async (operation, path, options = {}) => {
    const relative = relativePath(path); calls.push({ operation, path: relative });
    const result = await main.evaluate(`__documentActionsOpfs.dispatch(${JSON.stringify(operation)},${JSON.stringify(relative)},${JSON.stringify(options)})`);
    if (!result.ok) throw Object.assign(Error(result.message), { code: result.code, path }); return result;
  };
  return { calls, exclusiveCreates,
    async readFile(path, options) { const encoding = typeof options === "string" ? options : options?.encoding; assert.ok(!encoding || ["utf8", "utf-8"].includes(encoding)); const result = await run("readFile", path); const bytes = Buffer.from(result.base64, "base64"); return encoding ? bytes.toString("utf8") : bytes; },
    async writeFile(path, data, options) { const encoding = typeof options === "string" ? options : options?.encoding; assert.ok(!encoding || ["utf8", "utf-8"].includes(encoding)); const flag = typeof options === "object" ? options?.flag ?? "w" : "w"; assert.ok(["w", "wx"].includes(flag)); await run("writeFile", path, { flag, base64: Buffer.from(data).toString("base64") }); if (flag === "wx") exclusiveCreates.push(relativePath(path)); },
    async mkdir(path, options) { assert.ok(!options || typeof options === "object" && Object.keys(options).every(key => key === "recursive")); await run("mkdir", path, { recursive: options?.recursive === true }); },
    async unlink(path) { await run("unlink", path); },
    async rmdir(path, options) { assert.ok(!options || !options.recursive, "Only nonrecursive OPFS fixture cleanup is authorized"); await run("rmdir", path); },
  };
}

/** Same declared genuine-OPFS chooser boundary as initial mounting; Reconnect must not invoke it. */
function installReloadChooserBoundary(name) {
  if (globalThis.__tabGroupReloadChooser || !/^Document-actions-[a-f0-9-]{36}$/.test(name)) throw Error('Invalid owned reload chooser scope');
  const record = globalThis.__tabGroupReloadChooser = { descriptor: Object.getOwnPropertyDescriptor(window, 'showDirectoryPicker'), original: window.showDirectoryPicker, calls: 0, hook: null };
  record.hook = async options => { record.calls++; if (options?.mode !== 'readwrite' || options.id !== 'vault-dotnet-open') throw Error('Unexpected reload chooser request'); return (await navigator.storage.getDirectory()).getDirectoryHandle(name); };
  Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, writable: true, value: record.hook });
}

function assertOpfsInventory(before, after) {
  for (const inventory of [before, after]) assert.equal(inventory.files.filter(file => file.path === MANAGED_WORKSPACE_PATH).length, 1, "The actual managed workspace sidecar is present exactly once");
  assert.deepEqual(after.folders, before.folders, "Complete original OPFS folder inventory is restored");
  assert.deepEqual(after.files.map(file => file.path), before.files.map(file => file.path), "Complete original OPFS file presence is restored");
  const protectedFiles = inventory => inventory.files.filter(file => file.path !== MANAGED_WORKSPACE_PATH);
  assert.deepEqual(protectedFiles(after), protectedFiles(before), "Every non-managed OPFS file byte is restored, including ordinary .obsidian/workspace.json");
}

function assertManagedWorkspace(before, after, baselineLayout, currentLayout, baselineSerializedLayout, currentSerializedLayout) {
  const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const project = value => { const copy = { ...value, views: { ...value.views } }; delete copy.views["workspace-history"]; delete copy.views["workspace-recent-files"]; return copy; };
  for (const value of [before, after]) { assert.ok(object(value) && value.version === 1 && object(value.views), "The managed sidecar has the actual version1 WorkspaceLayout schema"); }
  assert.deepEqual(currentLayout, baselineLayout, "The complete public semantic layout remains exact");
  assert.deepEqual(project(before), baselineLayout, "Initial sidecar layout matches the complete live public layout");
  assert.deepEqual(project(after), currentLayout, "Final sidecar layout matches the complete live public layout");
  const withoutRecents = value => { const copy = { ...value, views: { ...value.views } }; delete copy.views["workspace-recent-files"]; return copy; };
  assert.deepEqual(withoutRecents(before), baselineSerializedLayout, "Initial saved history locations equal the actual post-flush serializer capture");
  assert.deepEqual(withoutRecents(after), currentSerializedLayout, "Final saved history locations equal the actual post-flush serializer capture");
  assert.deepEqual(after.views["workspace-recent-files"], before.views["workspace-recent-files"], "Recent-file paths and opaque wrapper fields remain exact");
  const previous = before.views["workspace-history"], next = after.views["workspace-history"];
  assert.ok(object(previous) && object(next) && previous.version === 1 && next.version === 1 && object(previous.leaves) && object(next.leaves), "Serialized history retains its version1 wrapper");
  const withoutLeaves = value => { const copy = { ...value }; delete copy.leaves; return copy; };
  assert.deepEqual(withoutLeaves(next), withoutLeaves(previous), "All unowned history-wrapper keys remain exact");
  assert.deepEqual(Object.keys(next.leaves).sort(), Object.keys(previous.leaves).sort(), "Only original live leaf histories remain serialized");
  const locationKeys = ["cursor", "selections", "main", "scroll"], changes = [];
  const validateLocation = value => {
    if (value === undefined) return;
    assert.ok(object(value), "A serialized ephemeral location is an object");
    const position = value => assert.ok(object(value) && Number.isInteger(value.line) && value.line >= 0 && Number.isInteger(value.ch) && value.ch >= 0, "Saved location positions remain bounded nonnegative integers");
    if (value.cursor !== undefined) { assert.ok(object(value.cursor)); position(value.cursor.from); position(value.cursor.to); }
    if (value.selections !== undefined) { assert.ok(Array.isArray(value.selections) && value.selections.length <= 64); for (const range of value.selections) { assert.ok(object(range)); position(range.anchor); position(range.head); } }
    if (value.main !== undefined) assert.ok(Number.isInteger(value.main) && value.main >= 0 && value.main < Math.max(1, value.selections?.length ?? 1));
    if (value.scroll !== undefined) assert.ok(typeof value.scroll === "number" && Number.isFinite(value.scroll) && value.scroll >= 0);
  };
  const opaqueEntry = entry => { const { eState, ...copy } = entry; return { ...copy, eState: Object.fromEntries(Object.entries(eState ?? {}).filter(([key]) => !locationKeys.includes(key))) }; };
  for (const id of Object.keys(previous.leaves)) {
    const a = previous.leaves[id], b = next.leaves[id];
    for (const leaf of [a, b]) assert.ok(object(leaf) && Array.isArray(leaf.entries) && leaf.entries.length > 0 && leaf.entries.length <= 50 && Number.isInteger(leaf.index) && leaf.index >= 0 && leaf.index < leaf.entries.length);
    const extras = leaf => { const { entries, ...rest } = leaf; return rest; };
    assert.deepEqual(extras(b), extras(a), "History index and all opaque leaf-wrapper keys remain exact: " + id);
    assert.equal(b.entries.length, a.entries.length, "Original history entry count remains exact: " + id);
    for (let index = 0; index < a.entries.length; index++) {
      const old = a.entries[index], current = b.entries[index]; assert.ok(object(old) && object(current));
      if (index !== a.index) { assert.deepEqual(current, old, "Inactive history entries remain byte-semantic exact"); continue; }
      validateLocation(old.eState); validateLocation(current.eState);
      assert.deepEqual(opaqueEntry(current), opaqueEntry(old), "Current type/state and every unowned entry/location key remain exact");
      for (const key of locationKeys) if (JSON.stringify(old.eState?.[key]) !== JSON.stringify(current.eState?.[key])) changes.push({ leaf: id, index, key, beforePresent: Object.hasOwn(old.eState ?? {}, key), afterPresent: Object.hasOwn(current.eState ?? {}, key), before: old.eState?.[key] ?? null, after: current.eState?.[key] ?? null });
    }
  }
  return { semanticLayoutExact: true, recentsExact: true, opaqueFieldsExact: true, savedHistoryMatchesLiveSerializerCapture: true, originalHistoriesExactExceptCurrentLocationCapture: true, permittedCurrentLocationChanges: changes };
}

function captureOpfsOriginalOwners() {
  const p = __documentActionsOpfs, w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  const leaves = w.leaves().map(leaf => { const view = leaf.view, editor = view.editor, cm = editor?.cm; return { leaf, view, file: view.file, session: view.session, editor, cm, doc: cm?.state.doc, selection: cm?.state.selection, text: editor?.getValue(), saved: view.session?.document, history: JSON.stringify(leaf.history), historyIndex: leaf.historyIndex, undo: cm && commands.undoDepth(cm.state), redo: cm && commands.redoDepth(cm.state) }; });
  const sessions = [...w.sessions], vault = app.vault, adapter = vault.adapter, tree = w.rootSplit, active = w.activeLeaf;
  p.originalOwnerProof = () => {
    const current = app.workspace === w && app.vault === vault && vault.adapter === adapter && vault.rootPath === p.root && !app.changingVault;
    return { current, tree: w.rootSplit === tree, active: w.activeLeaf === active, leaves: w.leaves().length === leaves.length && leaves.every(o => {
      const v = o.leaf.view, e = v.editor; return w.getLeafById(o.leaf.id) === o.leaf && v === o.view && v.file === o.file && v.session === o.session && e === o.editor
        && (!e || e.cm === o.cm && e.cm.state.doc === o.doc && e.cm.state.selection.eq(o.selection) && e.getValue() === o.text && commands.undoDepth(e.cm.state) === o.undo && commands.redoDepth(e.cm.state) === o.redo)
        && (!o.session || v.session.document === o.saved) && JSON.stringify(o.leaf.history) === o.history && o.leaf.historyIndex === o.historyIndex;
    }), sessions: w.sessions.size === sessions.length && sessions.every(([key, value]) => w.sessions.get(key) === value) };
  };
  return p.originalOwnerProof();
}

function assertFixturePreferenceLayout(baseline, current, entries) {
  assert.deepEqual(entries.map(entry => entry.id), ["file-explorer-sidebar", "sidebars"], "Only the two declared fixture-owned view preferences may be restored");
  const projected = structuredClone(current), changes = [];
  for (const entry of entries) {
    assert.equal(Object.hasOwn(baseline.views, entry.id), entry.present, "Preference presence was captured before any scenario fixture: " + entry.id);
    if (entry.present) assert.deepEqual(entry.value, baseline.views[entry.id], "Preference value was captured from the original full layout: " + entry.id);
    const present = Object.hasOwn(current.views, entry.id), value = current.views[entry.id];
    if (present !== entry.present || JSON.stringify(value) !== JSON.stringify(entry.value)) changes.push({ id: entry.id, beforePresent: entry.present, afterPresent: present, before: entry.value ?? null, after: value ?? null });
    if (entry.present) projected.views[entry.id] = structuredClone(entry.value); else delete projected.views[entry.id];
  }
  assert.deepEqual(projected, baseline, "Every complete layout field outside the two original fixture-owned preference entries remains exact before cleanup");
  return { projectedLayoutExact: true, declaredKeys: entries.map(entry => entry.id), changes };
}

function captureFixturePreferences(expectedLayout) {
  const p = __documentActionsOpfs, workspace = app.workspace, vault = app.vault, adapter = vault.adapter, sidebars = app.sidebars;
  const tree = document.querySelector("#file-explorer-view .file-tree"), viewOptions = workspace.viewOptions;
  const current = () => Object.values(p.originalOwnerProof()).every(Boolean) && app.sidebars === sidebars && workspace.viewOptions === viewOptions
    && app.workspace === workspace && app.vault === vault && vault.adapter === adapter && vault.rootPath === p.root
    && !app.changingVault && app.core.isEnabled("file-explorer") && tree?.isConnected && document.querySelector("#file-explorer-view .file-tree") === tree;
  if (!current() || JSON.stringify(workspace.getLayout()) !== expectedLayout) throw Error("The original OPFS preference owner changed before scenario setup");
  const entries = ["file-explorer-sidebar", "sidebars"].map(id => ({ id, present: viewOptions.has(id), ...(viewOptions.has(id) ? { value: structuredClone(viewOptions.get(id)) } : {}) }));
  const folders = [...tree.querySelectorAll("details[data-folder-path]")].map(folder => folder.dataset.folderPath).sort();
  p.fixtureViewScope = { workspace, sidebars, tree, viewOptions, current, entries, folders };
  return { entries: structuredClone(entries), folders, capturedBeforeScenarioFixtures: true };
}

async function settleFixturePreferences() {
  const scope = __documentActionsOpfs.fixtureViewScope, workspace = scope.workspace, events = [];
  if (!scope.current()) throw Error("The OPFS fixture preference owner changed before Files settling");
  let epoch = 0;
  const observer = new MutationObserver(() => { epoch++; });
  observer.observe(scope.tree, { childList: true, subtree: true, attributes: true });
  const toggle = event => { epoch++; events.push({ path: event.target.dataset.folderPath ?? null, open: event.target.open, trusted: event.isTrusted, connected: event.target.isConnected }); };
  scope.tree.addEventListener("toggle", toggle, true);
  try {
    await workspace.whenIdle();
    let previous = -1, stable = 0;
    const started = performance.now();
    while (performance.now() - started < 4000) {
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!scope.current()) throw Error("The OPFS fixture preference owner changed during Files settling");
      const folders = [...scope.tree.querySelectorAll("details[data-folder-path]")].map(folder => folder.dataset.folderPath).sort();
      const idle = !app.core.busy && !workspace.isChangingFiles && !workspace.isChangingLayout && JSON.stringify(folders) === JSON.stringify(scope.folders);
      stable = idle && previous === epoch ? stable + 1 : 0; previous = epoch;
      if (stable >= 3) return { stableFrames: stable, folders, events, layout: JSON.stringify(workspace.getLayout()), entries: scope.entries.map(({ id }) => ({ id, present: scope.viewOptions.has(id), ...(scope.viewOptions.has(id) ? { value: structuredClone(scope.viewOptions.get(id)) } : {}) })), owner: __documentActionsOpfs.originalOwnerProof() };
    }
    throw Error("The actual Files tree and native folder-toggle tasks did not settle to their original folders");
  } finally { observer.disconnect(); scope.tree.removeEventListener("toggle", toggle, true); }
}

function restoreFixturePreferences(expectedCurrentLayout, originalEntries) {
  const scope = __documentActionsOpfs.fixtureViewScope;
  if (!scope.current() || JSON.stringify(scope.workspace.getLayout()) !== expectedCurrentLayout
    || JSON.stringify(scope.entries) !== JSON.stringify(originalEntries)) throw Error("The original OPFS preference capability changed before its exact restore");
  for (const { id, present, value } of scope.entries) {
    if (present) scope.viewOptions.set(id, structuredClone(value)); else scope.viewOptions.delete(id);
  }
  scope.sidebars.restore();
  return { restored: true, entries: scope.entries.map(({ id }) => ({ id, present: scope.viewOptions.has(id), ...(scope.viewOptions.has(id) ? { value: structuredClone(scope.viewOptions.get(id)) } : {}) })) };
}

function captureFixtureRecents() {
  const p = __documentActionsOpfs, workspace = app.workspace, model = workspace.recentFiles, root = workspace.recentFilesRoot, state = workspace.recentFilesState;
  const stateJson = JSON.stringify(state), before = { paths: model.serialize(), state: structuredClone(state), root, capturedBeforeScenarioFixtures: true };
  const current = () => Object.values(p.originalOwnerProof()).every(Boolean) && app.workspace === workspace && workspace.recentFiles === model
    && workspace.recentFilesRoot === root && root === p.root && workspace.recentFilesState === state && JSON.stringify(workspace.recentFilesState) === stateJson;
  if (!current()) throw Error("The original recent-files model/root/opaque state is not current before scenario fixtures");
  p.fixtureRecentScope = { workspace, model, current, before };
  return structuredClone(before);
}

function readFixtureRecents() {
  const scope = __documentActionsOpfs.fixtureRecentScope;
  return { paths: scope.workspace.recentFiles.serialize(), state: structuredClone(scope.workspace.recentFilesState), root: scope.workspace.recentFilesRoot,
    modelCurrent: scope.current(), owner: __documentActionsOpfs.originalOwnerProof() };
}

function assertFixtureRecents(before, current, ownedPaths, originalFilePaths) {
  assert.equal(before.capturedBeforeScenarioFixtures, true);
  assert.equal(current.modelCurrent, true, "The same original recent-files model, root and opaque wrapper remain current");
  assert.equal(current.root, before.root); assert.deepEqual(current.state, before.state, "Opaque recent-file state remains exact before its fixture cleanup");
  const owned = new Set(ownedPaths), originalFiles = new Set(originalFilePaths);
  assert.equal(owned.size, ownedPaths.length, "Fixture recent-file ownership paths are unique");
  for (const path of ownedPaths) assert.ok(typeof path === "string" && /\.(?:md|base)$/i.test(path) && !path.startsWith(".obsidian/") && !originalFiles.has(path), "Only successfully exclusively created fixture notes may be removed from recents");
  for (const paths of [before.paths, current.paths]) assert.ok(Array.isArray(paths) && paths.every(path => typeof path === "string") && new Set(paths).size === paths.length);
  assert.deepEqual(current.paths.filter(path => !owned.has(path)), before.paths, "No unrelated original recent path/order may be added, removed or changed by cleanup");
  return { ownershipExact: true, removedFixturePaths: current.paths.filter(path => owned.has(path)) };
}

function restoreFixtureRecents(expectedPaths, original) {
  const scope = __documentActionsOpfs.fixtureRecentScope;
  if (!scope.current() || JSON.stringify(scope.before) !== JSON.stringify(original) || JSON.stringify(scope.model.serialize()) !== JSON.stringify(expectedPaths)) {
    throw Error("The exact original recent-files capability or current list changed before restoration");
  }
  scope.model.load(scope.before.paths);
  return { restored: true, paths: scope.model.serialize(), modelCurrent: scope.current() };
}

try {
  sourceBefore = await coreVerificationInputs(root); artifactsBefore = await treeIdentity(published);
  report.sourceFingerprint = sourceBefore.sourceFingerprint; report.sources = sourceBefore.sources;
  report.identities = { sourceBefore: sourceBefore.sourceFingerprint, artifactsBefore };
  if (process.env.SMOKE_SOURCE_FINGERPRINT) assert.equal(sourceBefore.sourceFingerprint, process.env.SMOKE_SOURCE_FINGERPRINT);
  assert.equal(artifactsBefore.embeddedSourceFingerprint, sourceBefore.sourceFingerprint, "Rebuild published WASM from these exact current inputs before running Settings acceptance");
  server = await startWebServer({ port: 0, output: published }); report.endpoint = server.endpoint;
  const nonce = randomUUID(); report.quitNonce = nonce;
  child = spawn(join(root, "node_modules/electron/dist/electron.exe"), [join(root, "tools/web-smoke-host.cjs"), "--site=" + server.endpoint,
    "--profile=" + profile, "--fixture=" + fixture, "--quit-nonce=" + nonce, "--allow-settings-window", ...(historyMenus || windowMenus || tabClosing || entryCopies || viewImageMenus || bookmarkViewActions || searchResultsMenu || tabGroupMenu || nativeFileActions || fileMove ? ["--allow-app-popouts"] : []),
    "--disable-features=CalculateNativeWinOcclusion", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"],
  { cwd: root, windowsHide: true, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, SLOPSIDIAN_SMOKE_FOREGROUND: "0" } });
  report.hostPid = child.pid;
  child.once("error", error => { processError = error; });
  child.once("exit", (exitCode, signal) => { exitRecord = { exitCode, signal }; resolveExit(exitRecord); });
  child.once("close", (exitCode, signal) => { exitRecord ??= { exitCode, signal }; resolveClose(); });
  for (const stream of [child.stdout, child.stderr]) stream.on("data", data => {
    const text = data.toString(); log += text;
    if (stream === child.stdout) { stdout += text; if (stdout.split(/\r?\n/).includes(quitAck(nonce))) resolveAck(true); }
    const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(log); if (match) debugEndpoint = "http://127.0.0.1:" + match[1];
  });
  await until(() => Boolean(debugEndpoint), "owned browser debugging endpoint");
  let target;
  await until(async () => { const pages = (await targets()).filter(page => page.type === "page" && page.url.startsWith(server.endpoint)); assert.ok(pages.length <= 1); target = pages[0]; return Boolean(target); }, "published WASM main target");
  main = await connect(target, "main"); report.mainTarget = { id: target.id, url: target.url };
  await main.wait('typeof app!=="undefined"&&Boolean(app.githubVaults)&&Boolean(app.settingsController)&&typeof slopsidianDiagnostics!=="undefined"&&!document.querySelector(".web-loading")', "real published WASM application boot", 120000);
  await main.wait('document.querySelector("#core-settings-stash")?.dataset.coreVerificationSource===' + JSON.stringify(sourceBefore.sourceFingerprint), "current compiled source identity");
  report.boot = await main.evaluate('({browser:document.body.classList.contains("is-browser"),node:typeof require,source:document.querySelector("#core-settings-stash")?.dataset.coreVerificationSource,wasm:performance.getEntriesByType("resource").map(entry=>entry.name).filter(url=>/\\/dotnet\\.native[^/]*\\.wasm(?:\\?|$)/.test(url))})');
  assert.equal(report.boot.browser, true); assert.equal(report.boot.node, "undefined"); assert.equal(report.boot.source, sourceBefore.sourceFingerprint);
  assert.ok(report.boot.wasm.length > 0, "The actual published dotnet.native WASM runtime was loaded");
  const coreIds = ["file-explorer", "global-search", "switcher", "command-palette", "graph", "backlink", "outgoing-link", "outline", "bookmarks", "word-count", "properties", "bases"];
  if(viewImageMenus)coreIds.push("slides");
  const inputs = [["Welcome.md", "\ufeff# Welcome\r\n\r\nReal writable OPFS source.\r\n"], ["CRLF.md", "\ufeff# CRLF note λ😀\r\n\r\nKeep exact original bytes.\r\n"], ["Attachment.bin", Buffer.from([255, 0, 128, 9])],
    [".obsidian/app.json", '{"settingsPopoutWindow":false,"livePreview":true,"autoConvertHtml":true,"opfsUnknown":{"keep":[false,"λ"]}}\n'], [".obsidian/appearance.json", '{"theme":"obsidian","opfsUnknown":{"keep":true}}\n'],
    [".obsidian/community-plugins.json", "[]\n"], [".obsidian/core-plugins.json", JSON.stringify(coreIds) + "\n"]];
  if(windowMenus){inputs.push([WINDOW_MENU_PATH,WINDOW_MENU_SOURCE]);const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),markdownAutosave:false})+"\n";}
  if(tabClosing){inputs.push(...Object.entries(TAB_CLOSE_INPUTS));const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),markdownAutosave:false})+"\n";}
  if(entryCopies){inputs.push(...Object.entries(ENTRY_COPY_INPUTS));const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),markdownAutosave:false})+"\n";}
  if(viewImageMenus){inputs.push(...Object.entries(VIEW_IMAGE_INPUTS));const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),markdownAutosave:false})+"\n";}
  if (historyMenus) { inputs.push(["History destination.md", "# History destination\n\nSynthetic navigation fixture.\n"]); }
  if(bookmarkViewActions){const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),markdownAutosave:false})+"\n";inputs.push(["Bookmark view peer.md","# Independent bookmark peer Ω\n\nOriginal stored peer text.\n"]);}
  if(fileMove){const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),showUnsupportedFiles:true})+"\n";} // Declared mixed-binary fixture preference.
  if(fileMove){inputs.push(...Object.entries(FILE_MOVE_INPUTS));const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),markdownAutosave:false})+"\n";}
  if(nativeFileActions){inputs.push(...Object.entries(NATIVE_FILE_INPUTS));const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),markdownAutosave:false})+"\n";}
  if(tabGroupMenu){inputs.push(...Object.entries(TAB_GROUP_INPUTS));const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),markdownAutosave:false})+"\n";}
  if(searchResultsMenu){inputs.push(...Object.entries(SEARCH_MENU_INPUTS));const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),markdownAutosave:false})+"\n";}
  if (bookmarkFileActions) { inputs.push(["Bookmark folder/Child.md", "# Synthetic folder note\n"], [".obsidian/bookmarks.json", BOOKMARK_FILE_ACTIONS_SOURCE]); }
  const seed = inputs.map(([path, value]) => { const bytes = Buffer.from(value); return { path, bytes: bytes.length, sha256: sha256(bytes), base64: bytes.toString("base64") }; });
  const opfsName = "Document-actions-" + randomUUID();
  report.opfsApi = await main.evaluate(`(${installOpfsFixture.toString()})(${JSON.stringify(opfsName)},${JSON.stringify(seed)},(${withOpfsFixtureLock.toString()}))`);
  if(entryCopies)await main.evaluate(`(async()=>{const p=__documentActionsOpfs;await p.owned();let handle=p.handle;for(const part of ${JSON.stringify(ENTRY_COPY_EMPTY)}.split('/'))handle=await handle.getDirectoryHandle(part,{create:true});return true})()`);
  assert.equal(report.opfsApi.queryPermission, "granted"); assert.equal(report.opfsApi.methods, true); assert.equal(report.opfsApi.requestPermissionCalled, false);
  // This is the real chooser/open route. Only its one return value is the declared genuine-OPFS boundary.
  report.startupChooserOpen = await main.evaluate('document.querySelector("#vault-dialog")?.open===true');
  if (!report.startupChooserOpen) await main.click("#open-vault");
  await main.wait('document.querySelector("#vault-dialog")?.open&&!document.querySelector("#browser-open-vault")?.disabled', "real browser chooser is ready");
  await main.click("#browser-open-vault");
  await main.wait('app.vault.rootPath?.startsWith("browser-vault:")&&!app.vault.readOnly&&!app.changingVault&&app.workspace.layoutReady&&!app.core.busy', "actual writable BrowserVault OPFS mount", 60000);
  report.opfsMount = await main.evaluate('(async()=>{const p=__documentActionsOpfs;p.root=app.vault.rootPath;p.mounted=true;await p.owned();p.restorePicker();return{root:p.root,readOnly:app.vault.readOnly,picker:p.picker,pickerRestored:p.pickerRestored,sameEntry:await p.handle.isSameEntry(await p.storage.getDirectoryHandle(p.name))}})()');
  assert.equal(report.opfsMount.picker.length, 1); assert.equal(report.opfsMount.picker[0].genuineHandle, true); assert.equal(report.opfsMount.pickerRestored, true); assert.equal(report.opfsMount.sameEntry, true);
  report.opfsStoredHandle = await main.evaluate('(async()=>{const p=__documentActionsOpfs,r=indexedDB.open("vault-dotnet:"+new URL(document.baseURI).pathname,1),db=await new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});try{const r=db.transaction("vaults").objectStore("vaults").get(p.root),record=await new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});return{stored:record?.handle instanceof FileSystemDirectoryHandle,sameEntry:record?await record.handle.isSameEntry(p.handle):false,name:record?.name}}finally{db.close()}})()');
  assert.equal(report.opfsStoredHandle.stored, true); assert.equal(report.opfsStoredHandle.sameEntry, true);
  const sentinel = join(fixture, "opfs-vault-sentinel"), files = opfsFilePorts(sentinel);
  for (const file of seed) assert.equal(sha256(await files.readFile(join(sentinel, ...file.path.split("/")))), file.sha256, "Real OPFS seed bytes " + file.path);
  await main.evaluate('app.openFile("Welcome.md")'); await main.wait('app.workspace.getActiveFile()?.path==="Welcome.md"&&!app.workspace.hasUnsavedChanges&&!app.core.busy', "original OPFS Welcome owner");
  const baselineWorkspace = await main.evaluate('(async()=>{await app.saveAll();await app.workspace.flushLayout();return{layout:JSON.stringify(app.workspace.getLayout()),serializedLayout:JSON.stringify(app.workspace.getLayout({history:true}))}})()');
  const before = await main.evaluate('__documentActionsOpfs.inventory()'), layout = baselineWorkspace.layout;
  const workspacePath = join(sentinel, ...MANAGED_WORKSPACE_PATH.split("/"));
  const workspaceRecord = bytes => ({ path: MANAGED_WORKSPACE_PATH, bytes: bytes.length, sha256: sha256(bytes), base64: bytes.toString("base64") });
  const workspaceBefore = await files.readFile(workspacePath), originalOwnerProofBefore = await main.evaluate(`(${captureOpfsOriginalOwners.toString()})()`);
  report.fixture = { kind: "real OPFS", sentinel, opfsName, inputs: seed, before, layout, originalOwnerProofBefore,
    workspaceSerialization: { path: MANAGED_WORKSPACE_PATH, excludedFromExactByteComparison: MANAGED_WORKSPACE_PATH, before: workspaceRecord(workspaceBefore),
      liveSerializedLayoutBefore: baselineWorkspace.serializedLayout,
      reason: "The actual managed WorkspaceLayout is saved with a freshly captured current-entry location. Full public layout, recents, history indices/types/states and opaque data remain exact; only known current cursor/selections/main/scroll captures may differ, with every difference retained." },
    exclusiveCreate: "serialized absence check and actual OPFS create; not an external-folder atomicity claim" };
  for (const [key, value] of Object.entries(originalOwnerProofBefore)) assert.equal(value, true, "Original OPFS baseline " + key);
  const sidecarBefore = before.files.find(file => file.path === MANAGED_WORKSPACE_PATH);
  assert.ok(sidecarBefore, "The actual managed workspace sidecar is present before workflows");
  assert.equal(sidecarBefore.bytes, workspaceBefore.length); assert.equal(sidecarBefore.sha256, sha256(workspaceBefore));
  const parseWorkspace = bytes => JSON.parse(bytes.toString("utf8").replace(/^\ufeff/, ""));
  assertManagedWorkspace(parseWorkspace(workspaceBefore), parseWorkspace(workspaceBefore), JSON.parse(layout), JSON.parse(layout), JSON.parse(baselineWorkspace.serializedLayout), JSON.parse(baselineWorkspace.serializedLayout));
  report.fixture.preferenceCleanup = { status: "captured", before: await main.evaluate(`(${captureFixturePreferences.toString()})(${JSON.stringify(layout)})`) };
  report.fixture.recentsCleanup = { status: "captured", before: await main.evaluate(`(${captureFixtureRecents.toString()})()`) };
  assert.deepEqual(parseWorkspace(workspaceBefore).views["workspace-recent-files"], { ...report.fixture.recentsCleanup.before.state, paths: report.fixture.recentsCleanup.before.paths }, "The earliest actual recent-files model agrees with the original saved wrapper");
  const tools = { host: "browser", directory: sentinel, files, report, evaluate: main.evaluate, command: main.command, click: main.click, press: main.press, wait: main.wait, until, targets, capture,
    persistEvidence: async (label, value) => { assert.match(label, /^[a-z0-9_.-]+\.json$/i); const path = join(output, label), bytes = Buffer.from(JSON.stringify(value, null, 2) + "\n"); await writeFile(path, bytes, { flag: "wx" }); return { path, sha256: sha256(bytes), bytes: bytes.length }; },
    connectSettingsTarget: async () => { const remote = await connectSettingsTarget(debugEndpoint, { background: true }); await connect(remote.target, "settings-monitor", false); return remote; },
    pass(message) { report.checks.push(message); console.log("PASS " + message); } };
  if(viewImageMenus){
    await checkViewImageMenus({host:"browser-writable-opfs",report,evaluate:main.evaluate,command:main.command,press:main.press,wait:main.wait,capture,outputDirectory:output,connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"view-image-monitor-"+name,false);return remote;}});
    assert.equal(report.viewImageMenus.status,"passed");
  } else if(entryCopies){
    await checkEntryCopies({host:"browser-writable-opfs",report,evaluate:main.evaluate,command:main.command,press:main.press,wait:main.wait,capture,connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"entry-copy-monitor-"+name,false);return remote;}});
    assert.equal(report.entryCopies.status,"passed");
  } else if(tabClosing){
    await checkTabClosing({host:"browser-writable-opfs",report,evaluate:main.evaluate,command:main.command,press:main.press,wait:main.wait,capture,connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"tab-close-monitor-"+name,false);return remote;}});
    assert.equal(report.tabClosing.status,"passed");
  } else if(windowMenus){
    await checkWindowMenus({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"window-menu-monitor-"+name,false);return remote;}});
    assert.equal(report.windowMenus.status,"passed");
  } else if(filesKeyboard){await checkFilesKeyboard({...tools,mixedTrashRecovery,rootMenus:filesRootMenus,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"files-keyboard-monitor-"+name,false);return remote;}});assert.equal(report.filesKeyboard.status,"passed");
  } else if(mixedCopyTo){await checkMixedCopyTo({endpoint:debugEndpoint,...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"mixed-copyto-monitor-"+name,false);return remote;}});assert.equal(report.mixedCopyTo.status,"passed");
  } else if(mixedRename){await checkMixedRename({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"mixed-rename-monitor-"+name,false);return remote;}});assert.equal(report.mixedRename.status,"passed");
  } else if(mixedRemoval){await checkMixedRemoval({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"mixed-removal-monitor-"+name,false);return remote;}});assert.equal(report.mixedRemoval.status,"passed");
  } else if(mixedTransfers){await checkMixedTransfers({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"mixed-transfers-monitor-"+name,false);return remote;}});assert.equal(report.mixedTransfers.status,"passed");
  } else if(mixedFiles){await checkMixedFiles({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"mixed-files-monitor-"+name,false);return remote;}});assert.equal(report.mixedFiles.status,"passed");
  } else if(noticeLayout){await checkNoticeLayout({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"notice-layout-monitor-"+name,false);return remote;}});assert.equal(report.noticeLayout.status,"passed");
  } else if(fileMove){await checkFileMove({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"file-move-monitor-"+name,false);return remote;}});assert.equal(report.fileMove.status,"passed");
  } else if(nativeFileActions){await checkNativeFileActions({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"native-file-monitor-"+name,false);return remote;}});assert.equal(report.nativeFileActions.status,"passed");
  } else if(tabGroupMenu){await checkTabGroupMenu({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"tab-group-monitor-"+name,false);return remote;}});assert.equal(report.tabGroupMenu.status,"passed");
  } else if(searchResultsMenu){await checkSearchResultsMenu({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"search-results-monitor-"+name,false);return remote;}});assert.equal(report.searchResultsMenu.status,"passed");
  } else if (bookmarkFileActions) {
    await checkBookmarkFileActions({ ...tools, host: "browser-writable-opfs" }); assert.equal(report.bookmarkFileActions.status, "passed");
    if(bookmarkViewActions){await checkBookmarkViewActions({...tools,host:"browser-writable-opfs",connectWindow:async name=>{const remote=await connectSettingsTarget(debugEndpoint,{background:true,targetWindowName:name});await connect(remote.target,"bookmark-view-monitor-"+name,false);return remote;}});assert.equal(report.bookmarkViewActions.status,"passed");}
  } else if (historyMenus) {
    await checkHistoryMenus({ ...tools, host: "browser-writable-opfs" }); assert.equal(report.historyMenus.status, "passed");
    await checkHistoryBranches({ ...tools, host: "browser-writable-opfs", connectHistoryWindow: async () => {
      const remote = await connectSettingsTarget(debugEndpoint, { background: true, targetTitle: "Slopsidian" }); await connect(remote.target, "history-popup-monitor", false); return remote;
    } }); assert.equal(report.historyBranches.status, "passed");
  } else if (basesInlineAuthoring) {
    const { checkBasesInlineAuthoring } = await import("../../../tools/bases-inline-authoring-scenarios.mjs");
    const inline = await checkBasesInlineAuthoring(tools); assert.equal(report.basesInlineAuthoring.status, "passed"); assert.equal(inline.length, 8); report.checks.push(...inline);
    const compact = await checkBasesControls(tools); assert.equal(report.basesControls.status, "passed"); assert.equal(compact.length, 7); report.checks.push(...compact);
  } else if (tableFileControls) {
    await checkBasesControls(tools); assert.equal(report.basesControls.status, "passed");
    await checkFileCopyActions(tools); assert.equal(report.fileCopyActions.status, "passed");
    await checkFilePolicyImages(tools); assert.equal(report.filePolicyImages.status, "passed");
    await checkTableAuthoring(tools); assert.equal(report.tableAuthoring.status, "passed");
  } else {
    await checkLinkedViewActions(tools); assert.equal(report.linkedViewActions.status, "passed");
    await checkSettingsDefaults(tools); assert.equal(report.settingsDefaults.status, "passed");
    await checkEditorInput(tools); assert.equal(report.editorInput.status, "passed");
  }
  report.fixture.preferenceCleanup.beforeRestore = await main.evaluate(`(${settleFixturePreferences.toString()})()`);
  report.fixture.preferenceCleanup.inventoryBeforeRestore = await main.evaluate('__documentActionsOpfs.inventory()');
  report.fixture.preferenceCleanup.managedWorkspaceBeforeRestore = workspaceRecord(await files.readFile(workspacePath));
  Object.assign(report.fixture.preferenceCleanup, assertFixturePreferenceLayout(JSON.parse(layout), JSON.parse(report.fixture.preferenceCleanup.beforeRestore.layout), report.fixture.preferenceCleanup.before.entries));
  report.fixture.preferenceCleanup.restore = await main.evaluate(`(${restoreFixturePreferences.toString()})(${JSON.stringify(report.fixture.preferenceCleanup.beforeRestore.layout)},${JSON.stringify(report.fixture.preferenceCleanup.before.entries)})`);
  report.fixture.preferenceCleanup.afterRestore = await main.evaluate(`(${settleFixturePreferences.toString()})()`);
  report.fixture.recentsCleanup.beforeRestore = await main.evaluate(`(${readFixtureRecents.toString()})()`);
  report.fixture.recentsCleanup.exclusiveCreates = [...files.exclusiveCreates];
  report.fixture.recentsCleanup.ownedFixturePaths = [...new Set(files.exclusiveCreates.filter(path => !path.startsWith(".obsidian/") && /\.(?:md|base)$/i.test(path)))];
  Object.assign(report.fixture.recentsCleanup, assertFixtureRecents(report.fixture.recentsCleanup.before, report.fixture.recentsCleanup.beforeRestore, report.fixture.recentsCleanup.ownedFixturePaths, before.files.map(file => file.path)));
  report.fixture.recentsCleanup.restore = await main.evaluate(`(${restoreFixtureRecents.toString()})(${JSON.stringify(report.fixture.recentsCleanup.beforeRestore.paths)},${JSON.stringify(report.fixture.recentsCleanup.before)})`);
  const finalWorkspace = await main.evaluate('(async()=>{await app.saveAll();await app.workspace.flushLayout();return{layout:JSON.stringify(app.workspace.getLayout()),serializedLayout:JSON.stringify(app.workspace.getLayout({history:true}))}})()');
  const after = await main.evaluate('__documentActionsOpfs.inventory()');
  // Retain all raw evidence before any final assertion, including on a failed comparison.
  report.fixture.after = after; report.fixture.portCalls = files.calls;
  const workspaceAfter = await files.readFile(workspacePath);
  report.fixture.workspaceSerialization.after = workspaceRecord(workspaceAfter);
  report.fixture.workspaceSerialization.liveSerializedLayoutAfter = finalWorkspace.serializedLayout;
  report.fixture.layoutAfter = finalWorkspace.layout;
  report.fixture.originalOwnerProofAfter = await main.evaluate('__documentActionsOpfs.originalOwnerProof()');
  report.fixture.recentsCleanup.afterRestore = await main.evaluate(`(${readFixtureRecents.toString()})()`);
  assert.deepEqual(report.fixture.recentsCleanup.restore.paths, report.fixture.recentsCleanup.before.paths, "The original actual RecentFiles model is restored exactly");
  assert.deepEqual(report.fixture.recentsCleanup.afterRestore.paths, report.fixture.recentsCleanup.before.paths, "Forced layout persistence retains the exact original recent paths");
  assert.deepEqual(report.fixture.recentsCleanup.afterRestore.state, report.fixture.recentsCleanup.before.state, "Forced layout persistence retains the original opaque recent wrapper");
  assert.equal(report.fixture.recentsCleanup.afterRestore.modelCurrent, true);
  assert.deepEqual(report.fixture.preferenceCleanup.restore.entries, report.fixture.preferenceCleanup.before.entries, "Exact original preference values and absence are restored");
  assert.equal(report.fixture.preferenceCleanup.afterRestore.layout, layout, "Complete original layout is exact after the one scoped fixture cleanup");
  report.fixture.preferenceCleanup.status = "passed";
  for (const [key, value] of Object.entries(report.fixture.originalOwnerProofAfter)) assert.equal(value, true, "Original OPFS owner/source/history " + key);
  assertOpfsInventory(before, after);
  const sidecarAfter = after.files.find(file => file.path === MANAGED_WORKSPACE_PATH);
  assert.equal(sidecarAfter.bytes, workspaceAfter.length); assert.equal(sidecarAfter.sha256, sha256(workspaceAfter));
  assert.equal(report.fixture.layoutAfter, layout, "Original complete public workspace layout is restored");
  Object.assign(report.fixture.workspaceSerialization, assertManagedWorkspace(parseWorkspace(workspaceBefore), parseWorkspace(workspaceAfter), JSON.parse(layout), JSON.parse(report.fixture.layoutAfter), JSON.parse(baselineWorkspace.serializedLayout), JSON.parse(finalWorkspace.serializedLayout)));
  report.fixture.recentsCleanup.status = "passed"; report.fixture.recentsCleanup.persistedWrapperExact = true;
  report.fixture.protectedBytesUnchanged = true; report.fixture.layoutUnchanged = true; report.fixture.inventoryUnchanged = true; report.fixture.originalOwnersUnchanged = true;
  assert.equal(await main.evaluate('__documentActionsOpfs.pickerRestored'), true);
  if (tabGroupMenu && process.env.SLOPSIDIAN_TAB_GROUP_BASELINE !== '1') {
    report.tabGroupPersistence = await checkTabGroupReload({ ...tools, host: 'browser-writable-opfs', connectWindow: async name => { const remote = await connectSettingsTarget(debugEndpoint, { background: true, targetWindowName: name }); await connect(remote.target, 'tab-group-reload-monitor-' + name, false); return remote; },
      reload: async expectedRoot => {
        assert.equal(expectedRoot, report.opfsMount.root);
        const installed = await main.command('Page.addScriptToEvaluateOnNewDocument', { source: `(${installReloadChooserBoundary.toString()})(${JSON.stringify(opfsName)})` });
        try {
          await main.command('Page.reload'); const selector = '[data-recent-vault=' + JSON.stringify(expectedRoot) + ']';
          await main.wait(`typeof globalThis.__tabGroupReloadMarker==='undefined'&&document.querySelector('#vault-dialog')?.open&&document.querySelector(${JSON.stringify(selector)})&&!document.querySelector(${JSON.stringify(selector)}).disabled`, 'actual startup Recent Reconnect button', 60000);
          await main.click(selector); await main.wait(`globalThis.app?.vault?.rootPath===${JSON.stringify(expectedRoot)}&&!app.changingVault&&app.workspace?.layoutReady&&!app.core?.busy`, 'actual stored-handle Reconnect after reload', 60000);
          report.opfsReloadChooser = await main.evaluate(`(()=>{const r=__tabGroupReloadChooser;if(window.showDirectoryPicker!==r.hook)throw Error('Reload chooser boundary changed');if(r.descriptor)Object.defineProperty(window,'showDirectoryPicker',r.descriptor);else delete window.showDirectoryPicker;const restored=window.showDirectoryPicker===r.original;if(!restored||r.calls!==0)throw Error('Recent Reconnect used an unexpected chooser');delete globalThis.__tabGroupReloadChooser;return{declaredBoundary:'The same genuine-OPFS picker return boundary enables host chooser initialization; actual Recent Reconnect uses the unchanged stored handle and never invokes the picker.',calls:r.calls,restored}})()`);
          report.opfsReloadMount = await main.evaluate(`(${installOpfsFixture.toString()})(${JSON.stringify(opfsName)},[],(${withOpfsFixtureLock.toString()}),${JSON.stringify(expectedRoot)})`); assert.equal(report.opfsReloadMount.sameStoredHandle, true);
        } finally { await main.command('Page.removeScriptToEvaluateOnNewDocument', { identifier: installed.identifier }); }
      }
    });
    const restartedInventory = await main.evaluate('__documentActionsOpfs.inventory()'); assertOpfsInventory(before, restartedInventory); report.tabGroupPersistence.inventoryAfterRestorationExact = true;
  }
  report.status = "passed";
} catch (error) {
  report.status = "failed"; report.error = error.stack ?? String(error); console.error(error);
  if (main?.socket.readyState === WebSocket.OPEN) { try { await capture("failure"); } catch (captureError) { report.captureError = String(captureError); } }
} finally {
  if (main?.socket.readyState === WebSocket.OPEN) {
    try { report.chooserCleanup = await main.evaluate('(()=>{const p=globalThis.__documentActionsOpfs;if(!p)return{installed:false};if(!p.pickerRestored)p.restorePicker();return{installed:true,restored:p.pickerRestored,calls:p.picker.length}})()'); }
    catch (error) { report.status = "failed"; report.error ??= error.stack; }
  }
  if (main?.socket.readyState === WebSocket.OPEN) {
    try { await errorAudit.flush(main.evaluate); } catch (error) { report.status = "failed"; report.error ??= error.stack; }
  }
  let quit;
  if (child && !processError && !exitRecord) {
    try {
      quit = await acknowledgedQuit({ drain: async () => {
        if (!main) return { drained: false, error: "No owned main renderer connection" };
        try {
          await main.evaluate("app.settingsController.close()"); await errorAudit.flush(main.evaluate);
          const drained = await main.evaluate(fixtureDrainScript()); if (!drained.drained) return drained;
          report.opfsCleanup = await main.evaluate(`(async()=>{
            const p=globalThis.__documentActionsOpfs;if(!p)return{installed:false};
            if(!/^Document-actions-[a-f0-9-]{36}$/.test(p.name)||!p.pickerRestored||p.mounted&&app.vault.rootPath!==p.root)throw Error("OPFS shutdown refused a foreign fixture");
            await slopsidian.prepareClose();await p.queue;app.appearance.clear();app.configuration.clear();
            const actual=await p.storage.getDirectoryHandle(p.name);if(!await actual.isSameEntry(p.handle))throw Error("OPFS shutdown directory identity changed");
            const r=indexedDB.open("vault-dotnet:"+new URL(document.baseURI).pathname,1),db=await new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
            try{if(p.root)await new Promise((ok,no)=>{const tx=db.transaction("vaults","readwrite");tx.objectStore("vaults").delete(p.root);tx.oncomplete=()=>ok();tx.onerror=tx.onabort=()=>no(tx.error)})}finally{db.close()}
            await p.storage.removeEntry(p.name,{recursive:true});let removed=false;try{await p.storage.getDirectoryHandle(p.name)}catch(error){if(error.name!=="NotFoundError")throw error;removed=true}
            if(!removed)throw Error("The owned OPFS directory remains after teardown");
            return{installed:true,preparedClose:app.changingVault===true,watchersCleared:true,sameEntry:true,directoryRemoved:removed,storedHandleRemoved:true,chooserRestored:p.pickerRestored};
          })()`);
          assert.equal(report.opfsCleanup.directoryRemoved, true); assert.equal(report.opfsCleanup.chooserRestored, true);
          return { ...drained, opfsCleanup: report.opfsCleanup };
        }
        catch (error) { return { drained: false, error: String(error) }; }
      }, sendRequest: () => main.command("Runtime.evaluate", { expression: "console.debug(" + JSON.stringify(quitRequest(report.quitNonce)) + ")" }), acked: acknowledged, exited, kill: stopOwned, deadlineMs: 10000 });
    } catch (error) { report.status = "failed"; report.error ??= error.stack; try { await stopOwned(); } catch (cleanupError) { report.cleanupError = String(cleanupError); } }
  } else if (child && !exitRecord) { try { await stopOwned(); } catch (error) { report.cleanupError = String(error); } }
  if (child) { try { await Promise.race([processClosed, delay(5000).then(() => { throw Error("Browser output did not close"); })]); } catch (error) { report.status = "failed"; report.error ??= error.stack; } }
  report.browserShutdown = { exitCode: exitRecord?.exitCode ?? null, signal: exitRecord?.signal ?? null, forced: forceStopped || Boolean(quit?.forced), quit: quit ?? null,
    rejected: /WEB_QUIT_REJECTED \S+/.exec(stdout)?.[0] ?? null };
  try { assertCleanExit(report.browserShutdown, name); assert.ok(quit?.committed && quit.acknowledged && quit.exited && !report.browserShutdown.rejected, "Owned browser must drain and acknowledge its nonce before clean exit"); }
  catch (error) { report.status = "failed"; report.error ??= error.stack; }
  try {
    report.quitLifecycle = readQuitTrace(stdout, report.quitNonce);
    if (quit?.committed && quit.acknowledged && quit.exited && !quit.forced) {
      for (const phase of ["request-accepted", "ack-flushed", "app-exit-requested", "process-exit", "app-quit"]) {
        assert.ok(report.quitLifecycle.records.some(record => record.phase === phase), "Owned quit lifecycle retains " + phase);
      }
    }
  } catch (error) { report.status = "failed"; report.error ??= error.stack; }
  for (const connection of connections) { await errorAudit.drain(connection.socket); connection.disconnect(); }
  report.exceptions = exceptions; report.consoleErrors = consoleErrors; report.badResponses = badResponses; report.failedLoads = failedLoads; report.javascriptDialogs = javascriptDialogs;
  try {
    assert.deepEqual(exceptions, [], "No uncaught renderer exceptions, including teardown"); assert.deepEqual(badResponses, [], "No failed HTTP responses");
    assert.deepEqual(failedLoads, [], "No failed resource loads"); assert.deepEqual(javascriptDialogs, [], "No browser/system dialog was used");
    assert.ok(stdout.split(/\r?\n/).includes("WEB_HOST_MODE background"));
    report.nativeWindowStates = stdout.split(/\r?\n/).filter(line => line.startsWith("WEB_SMOKE_WINDOW_STATE ")).map(line => JSON.parse(line.slice("WEB_SMOKE_WINDOW_STATE ".length)));
    assert.ok(new Set(report.nativeWindowStates.map(item => item.id)).size >= (tableFileControls || historyMenus || bookmarkFileActions ? 1 : 2), tableFileControls || historyMenus || bookmarkFileActions
      ? "The native audit includes the actual focused-workflow main window"
      : "The native audit includes main and the actual auxiliary Settings window");
    for (const item of report.nativeWindowStates) { assert.equal(item.background, true); assert.equal(item.isVisible, false); assert.equal(item.isFocused, false); assert.equal(item.events.show, 0); assert.equal(item.events.focus, 0); }
    report.nativeWindowAudit = { status: "passed", records: report.nativeWindowStates.length, windows: new Set(report.nativeWindowStates.map(item => item.id)).size, show: 0, focus: 0 };
  } catch (error) { report.status = "failed"; report.error ??= error.stack; }
  errorAudit.finish(report, log);
  report.retainedNativeErrorLogs = [];
  for (const source of [...new Set([...log.matchAll(/^ERROR_LOG (.+)\r?$/gm)].map(match => match[1].trim()))]) {
    try {
      const difference = relative(profile, source); assert.ok(difference && !difference.startsWith("..") && !isAbsolute(difference));
      const bytes = await readFile(source), path = join(output, name + "-native-errors.jsonl"); await writeFile(path, bytes);
      report.retainedNativeErrorLogs.push({ path, bytes: bytes.length, sha256: sha256(bytes) });
    } catch (error) { report.status = "failed"; report.error ??= error.stack; }
  }
  if (server) { try { await server.close(); } catch (error) { report.status = "failed"; report.error ??= error.stack; } }
  try {
    const sourceAfter = await coreVerificationInputs(root), artifactsAfter = await treeIdentity(published);
    assert.equal(sourceAfter.sourceFingerprint, sourceBefore?.sourceFingerprint, "Source inputs changed during the run"); assert.deepEqual(artifactsAfter, artifactsBefore, "Published WASM artifacts changed during the run");
    Object.assign(report.identities ??= {}, { sourceAfter: sourceAfter.sourceFingerprint, artifactsAfter, unchanged: true });
  } catch (error) { report.status = "failed"; report.error ??= error.stack; }
  report.hostLog = join(output, name + ".log"); await writeFile(report.hostLog, log);
  for (const [directory, parent, prefix] of [[fixture, join(root, ".runtime"), "document-actions-web-fixture-"], [shortHome, tmpdir(), "document-actions-web-"]]) {
    try {
      const absolute = resolve(directory);
      assert.equal(dirname(absolute), resolve(parent), "Recursive cleanup is confined to the exact owned temporary parent");
      assert.ok(basename(absolute).startsWith(prefix) && basename(absolute).length > prefix.length, "Recursive cleanup requires the freshly generated fixture name");
      assert.ok(!child || exitRecord, "Do not remove a profile while its owned browser is still running");
      await rm(absolute, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
    catch (error) { report.status = "failed"; (report.cleanupErrors ??= []).push(String(error)); }
  }
  report.workerFixturePort = {"original":"tools/document-actions-web-smoke.mjs","originalSha256":"5754846dd42100e36902923d31589386df960df8164445d6b9f125410d63c2ac","changes":["Only import/root URLs adjusted for ignored runtime location.","Mixed fixture explicitly enables Show all file types before mounting (including immutable cache-only input)."]};
  report.completedAt = new Date().toISOString();
  const reportPath = join(output, name + (report.status === "passed" ? ".json" : "-failed.json"));
  await writeFile(reportPath, JSON.stringify(report, null, 2) + "\n"); console.log("REPORT " + reportPath);
  if (report.status !== "passed") process.exitCode = 1;
}
