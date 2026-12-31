// Install before Electron/local imports or startup validation can throw. Capturing
// the exception prevents Electron's default uncaughtException GUI listener from
// receiving it; an ordinary asynchronous event listener cannot provide that fence.
const backgroundStartup = (() => {
  const background = process.argv.includes("--smoke") && !process.argv.includes("--smoke-foreground") && process.env.SLOPSIDIAN_SMOKE_FOREGROUND !== "1";
  if (!background) { return null; }
  const exit = process.exit.bind(process);
  let application = null, cleanup = null, failed = false, failure, pendingOrigin = "uncaughtException", terminal = null;
  const report = (error, origin) => {
    let detail;
    try { detail = require("node:util").inspect(error, { depth: 5, customInspect: false, getters: false }); }
    catch { try { detail = String(error); } catch { detail = "Unprintable startup failure"; } }
    const text = "BACKGROUND_SMOKE_FAILURE " + origin + "\n" + detail + "\n";
    try { require("node:fs").writeSync(2, text); }
    catch { try { process.stderr.write(text); } catch { /* Termination must not depend on diagnostics. */ } }
  };
  const terminate = () => {
    process.exitCode = 1;
    if (application) { try { application.exit(1); return; } catch (error) { report(error, "exit"); } }
    exit(1);
  };
  const fail = (error, origin) => {
    if (failed) { if (error !== failure) { report(error, origin + " during shutdown"); } return terminal; }
    failed = true; failure = error; process.exitCode = 1; report(error, origin);
    terminal = Promise.resolve().then(() => cleanup?.()).then(terminate, error => { report(error, "cleanup"); terminate(); });
    return terminal;
  };
  try {
    if (typeof process.setUncaughtExceptionCaptureCallback !== "function" || typeof process.hasUncaughtExceptionCaptureCallback !== "function") {
      throw new Error("The background smoke exception capture API is unavailable.");
    }
    if (process.hasUncaughtExceptionCaptureCallback()) {
      throw new Error("A background exception capture callback is already installed; refusing to replace its owner.");
    }
    process.setUncaughtExceptionCaptureCallback(error => {
      const origin = pendingOrigin; pendingOrigin = "uncaughtException"; fail(error, origin);
    });
    if (!process.hasUncaughtExceptionCaptureCallback()) { throw new Error("The background exception capture could not be installed."); }
    // Throw synchronously into the capture callback so later rejection listeners
    // cannot open a native dialog while our owned-child shutdown is awaiting exit.
    process.prependListener("unhandledRejection", error => { pendingOrigin = "unhandledRejection"; throw error; });
  } catch (error) {
    failed = true; failure = error; report(error, "protection"); terminate();
  }
  return { get failed() { return failed; }, fail,
    bindApp: value => { application = value; }, bindCleanup: value => { cleanup = value; },
    throwIfFailed: () => { if (failed) { throw failure; } },
  };
})();

if (!backgroundStartup?.failed) {
  try { startApplication(); }
  catch (error) { if (backgroundStartup) { backgroundStartup.fail(error, "bootstrap"); } else { throw error; } }
}

function startApplication() {
const { app, BrowserWindow, dialog, ipcMain, safeStorage, session, shell } = require("electron");
backgroundStartup?.bindApp(app);
const { spawn } = require("node:child_process");
const { randomBytes, randomInt } = require("node:crypto");
const { once } = require("node:events");
const { existsSync, mkdirSync } = require("node:fs");
const { createServer } = require("node:net");
const path = require("node:path");
const { installWebViewer } = require("./web-viewer.cjs");
const { readAttachmentFolder } = require("./attachment-source.cjs");
const { installMicrophonePermission } = require("./audio-permissions.cjs");
const { createProfileStorage } = require("./local-storage.cjs");
const { handlePersistentDraftRequest } = require("./persistent-draft-storage.cjs");
const { createNativeRecentVaults, handleNativeRecentRequest } = require("./native-recent-vaults.cjs");
const { createDraftRescuer, writeDraftRescue } = require("./draft-rescue.cjs");
const { resolveRescueFolder } = require("./draft-rescue-catalog.cjs");
const { inspectDraftRescue } = require("./draft-rescue-inspector.cjs");
const { createRescueReviewState } = require("./draft-rescue-review-state.cjs");
const { createErrorLog, installRendererDiagnostics } = require("./error-log.cjs");
const { createSecretStorage, createSecretIpcHandler } = require("./secret-storage.cjs");
const { installPopouts } = require("./popout-windows.cjs");
const { installSettingsWindow } = require("./settings-window.cjs");
const { installHelpWindow } = require("./help-window.cjs");
const { readSandboxBootstrap, createSandboxController, installSandboxChildControl } = require("./sandbox.cjs");
const { assertBackendExitedCleanly, finishPreparedShutdown } = require("./prepared-shutdown.cjs");
const { installSpellcheck } = require("./spellcheck.cjs");
const { installPropertyClipboard } = require("./property-clipboard.cjs");
const { installNativeFileActions } = require("./native-file-actions.cjs");
const { installPrintExport } = require("./print-export.cjs");

const root = path.resolve(__dirname, "..");
const runtimeRoot = path.join(root, ".runtime");
const sandboxBootstrap = readSandboxBootstrap({ root, runtimeRoot });
const smoke = process.argv.includes("--smoke");
const smokeDeadlineMs = (() => {
  const raw = process.env.SLOPSIDIAN_SMOKE_DEADLINE_MS;
  if (!smoke || raw === undefined) { return 90000; }
  const value = Number(raw);
  if (!/^[0-9]+$/.test(raw) || !Number.isSafeInteger(value) || value < 90000 || value > 300000) {
    throw new Error("A smoke deadline must be an integer between 90000 and 300000 milliseconds.");
  }
  return value;
})();
const backgroundSmoke = smoke && !process.argv.includes("--smoke-foreground") && process.env.SLOPSIDIAN_SMOKE_FOREGROUND !== "1";
const syntheticAudio = process.argv.includes("--smoke-audio");
if (syntheticAudio && !smoke) { throw new Error("Synthetic audio is only available to the smoke harness."); }
if (syntheticAudio) {
  app.commandLine.appendSwitch("use-fake-device-for-media-stream");
  app.commandLine.appendSwitch("use-fake-ui-for-media-stream");
}
const smokeProfile = process.argv.find(argument => argument.startsWith("--smoke-profile="))?.slice("--smoke-profile=".length);
if (smokeProfile !== undefined && (!smoke || !/^[a-z0-9-]{1,80}$/.test(smokeProfile))) {
  throw new Error("A smoke profile must be a short alphanumeric test identifier used with --smoke.");
}
const profile = sandboxBootstrap?.profile ?? path.join(runtimeRoot, smoke ? "smoke-profile" + (smokeProfile ? "-" + smokeProfile : "") : "profile");
mkdirSync(profile, { recursive: true });
app.setPath("userData", profile);
app.setName("Slopsidian");
const errorRun = process.argv.find(argument => argument.startsWith("--error-log-run="))?.slice("--error-log-run=".length);
if (errorRun !== undefined && (!smoke || !/^[a-z0-9-]{1,80}$/.test(errorRun))) { throw new Error("Error log run identifiers are only valid for smoke runs."); }
const errorLog = createErrorLog(profile, errorRun ? "smoke-" + errorRun : undefined);
console.log("ERROR_LOG " + errorLog.path);

if (smoke) {
  app.on("browser-window-created", (_event, nativeWindow) => {
    const events = { show: 0, hide: 0, focus: 0, blur: 0 };
    const id = nativeWindow.id;
    const title = nativeWindow.getTitle();
    const report = reason => {
      const destroyed = nativeWindow.isDestroyed();
      console.log("SMOKE_WINDOW_STATE " + JSON.stringify({
        id, title, reason, background: backgroundSmoke, at: new Date().toISOString(), destroyed,
        isVisible: !destroyed && nativeWindow.isVisible(), isFocused: !destroyed && nativeWindow.isFocused(), events,
      }));
    };
    for (const name of Object.keys(events)) {
      nativeWindow.on(name, () => { events[name]++; report(name); });
    }
    nativeWindow.once("closed", () => report("closed"));
    report("created");
  });
}

let backend;
let backendExited;
let endpoint;
let window;
let stopping = false;
let allowQuit = false;
let allowPreparedWindowClose = false;
let quitInProgress = false;
let backendShutdownRequested = false;
let hostFailure = null;
let draftRescuer;
let rescueReviewState;
let sandboxController;
let rescueTask = Promise.resolve(null);
let initialFailureNotice = null;
let noticeQueue = Promise.resolve();
let signalBackendFailure;
const backendFailure = new Promise(resolve => { signalBackendFailure = resolve; });
backgroundStartup?.bindCleanup(async () => {
  const errors = [];
  try { await sandboxController?.close(); } catch (error) { errors.push(error); }
  try { await stopBackend(); } catch (error) { errors.push(error); }
  if (errors.length) { throw new AggregateError(errors, "Background startup owned-child cleanup failed."); }
});

async function captureWithDeadline() {
  if (!window || window.isDestroyed()) { throw new Error("The original editor window is not available. Existing recovery copies are retained."); }
  let timer;
  try {
    return await Promise.race([
      window.webContents.executeJavaScript('(()=>{if(typeof globalThis.slopsidian?.captureMarkdownDrafts!=="function"){throw new Error("The Markdown editor has not initialized.");}return slopsidian.captureMarkdownDrafts()})()'),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("The editor did not provide its draft snapshot within five seconds. Keep the window open.")), 5000); }),
    ]);
  } finally { clearTimeout(timer); }
}

async function rescueMarkdown(reason) {
  const result = draftRescuer ? await draftRescuer.capture()
    : { complete: false, directory: null, copied: 0, total: null, errors: ["The Markdown draft collector is not available."] };
  console.log("DESKTOP_DRAFT_RESCUE " + JSON.stringify({ reason, ...result }));
  return result;
}

function failureNotice(result, closing = false) {
  const operation = noticeQueue.then(async () => {
    if (smoke) { return closing; }
    const folder = result.directory ?? result.previousDirectory;
    const summary = result.total === null ? "The current Markdown draft capture failed."
      : result.total === 0 ? "No unsaved Markdown draft sessions were found."
      : "Copied " + result.copied + " of " + result.total + " unsaved Markdown drafts.";
    const buttons = ["Keep open"];
    if (folder) { buttons.push("Show recovery copies"); }
    if (closing) { buttons.push("Discard remaining edits and close"); }
    const options = {
      type: "warning", title: "Local host stopped",
      message: closing ? "Close after the local host stopped?" : "The local host stopped. Your editor window has been kept open.",
      detail: summary + "\n\nOriginal notes were not overwritten. Recovery copies contain plaintext Markdown in this app's local profile. Canvas, Bases and plugin-only drafts are not captured."
        + (folder ? "\n\nRecovery folder: " + folder : "")
        + (result.previousDirectory && !result.directory ? "\nThis is an earlier copy; current edits could not be captured." : "")
        + (result.errors.length ? "\n\n" + result.errors.join("\n") : "")
        + (closing ? "\n\nClosing discards any remaining uncopied edits." : "\n\nLater edits will be captured again if you close this window."),
      buttons,
      defaultId: 0, cancelId: 0, noLink: true,
    };
    const choice = await (window && !window.isDestroyed() ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options));
    if (choice.response === 1 && folder) {
      const error = await shell.openPath(folder);
      if (error) { dialog.showErrorBox("Cannot open recovery folder", error); }
    }
    return closing && choice.response === buttons.length - 1;
  });
  noticeQueue = operation.then(() => undefined, () => undefined);
  return operation;
}

function notifyHostFailure(result) {
  return initialFailureNotice ??= failureNotice(result);
}

async function browserPort() {
  for (let attempt = 0; attempt < 20; attempt++) {
    const port = randomInt(49152, 65536);
    try {
      await new Promise((resolve, reject) => {
        const probe = createServer();
        probe.once("error", reject);
        probe.listen(port, "127.0.0.1", () => probe.close(error => error ? reject(error) : resolve()));
      });
      return port;
    } catch (error) {
      if (error.code !== "EADDRINUSE" && error.code !== "EACCES") {
        throw error;
      }
    }
  }
  throw new Error("No available browser-compatible loopback port was found.");
}

function localUrl(value) {
  if (!endpoint || !URL.canParse(value)) {
    return false;
  }
  const url = new URL(value);
  const expected = new URL(endpoint);
  return ["http:", "ws:"].includes(url.protocol) && url.host === expected.host;
}

async function stopBackend() {
  if (!backend) { return; }
  if (backend.exitCode !== null || backend.signalCode !== null) {
    const [code, signal] = await backendExited;
    assertBackendExitedCleanly(code, signal);
    return;
  }
  stopping = true;
  backendShutdownRequested = true;
  backend.stdin.end("shutdown\n");
  const timeout = setTimeout(() => {
    console.error("The owned .NET host did not stop gracefully; terminating its PID " + backend.pid);
    backend.kill();
    process.exitCode = 1;
  }, 10000);
  const [code, signal] = await backendExited;
  clearTimeout(timeout);
  assertBackendExitedCleanly(code, signal);
}

async function quit() {
  if (stopping || quitInProgress) {
    return;
  }
  quitInProgress = true;
  try { await quitOwnedApplication(); }
  finally { quitInProgress = false; }
}

async function quitOwnedApplication() {
  stopping = true;
  try { await sandboxController?.close(); }
  catch (error) { stopping = false; console.error("Sandbox kept the application open:", error); return; }
  if (hostFailure) {
    try {
      await rescueTask;
      const result = await rescueMarkdown("close-after-host-exit");
      if (!await failureNotice(result, true)) { stopping = false; return; }
      await rescueReviewState?.whenIdle();
      allowQuit = true;
      app.quit();
    } catch (error) {
      stopping = false;
      console.error("Cannot close the retained recovery window:", error);
    }
    return;
  }
  try {
    if (window && !window.isDestroyed()) {
      await Promise.race([
        window.webContents.executeJavaScript("globalThis.slopsidian ? globalThis.slopsidian.prepareClose() : undefined"),
        backendFailure.then(() => { throw new Error("The local host stopped during close. Markdown draft rescue is available."); }),
      ]);
    }
  } catch (error) {
    stopping = false;
    console.error("Cannot close without saving:", error);
    if (hostFailure) { await notifyHostFailure(await rescueTask); return; }
    if (!smoke) {
      await dialog.showMessageBox(window, { type: "error", title: "Save failed", message: "The window was kept open to preserve your unsaved text.", detail: error.message });
    }
    return;
  }
  try {
    await rescueReviewState?.whenIdle();
    if (hostFailure) { stopping = false; await notifyHostFailure(await rescueTask); return; }
    await finishPreparedShutdown({
      owner: window,
      allowWindowClose: () => { allowPreparedWindowClose = true; },
      cancelWindowClose: () => { allowPreparedWindowClose = false; stopping = false; },
      resumeAfterVeto: () => window.webContents.executeJavaScript("globalThis.slopsidian.resumeAfterCancelledClose()"),
      stopBackend,
      quit: () => { allowQuit = true; app.quit(); },
    });
  } catch (error) {
    if (error.closeNotCommitted) {
      stopping = false;
      console.error("The editor window stayed open:", error);
      if (!smoke && window && !window.isDestroyed()) {
        await dialog.showMessageBox(window, { type: "error", title: "Window kept open", message: "The editor window did not close. The local host was kept running.", detail: error.message });
      }
      return;
    }
    console.error(error);
    app.exit(1);
  }
}

async function main() {
  await app.whenReady();
  backgroundStartup?.throwIfFailed();
  console.log("ELECTRON_HOST_PID " + process.pid);
  const dll = path.join(root, "src", "RonSijm.Slopsidian", "bin", "Debug", "net10.0", "RonSijm.Slopsidian.dll");
  if (!existsSync(dll)) {
    throw new Error("Build the prototype first: npm run build");
  }
  const vaultArgument = process.argv.find(argument => argument.startsWith("--vault="));
  if (vaultArgument === "--vault=") {
    throw new Error("Supply a directory after --vault=, or omit it to choose a vault on startup.");
  }
  const vault = sandboxBootstrap?.vault ?? (vaultArgument ? path.resolve(vaultArgument.slice("--vault=".length)) : "");
  const token = randomBytes(32).toString("hex");
  const port = await browserPort();
  backgroundStartup?.throwIfFailed();
  backend = spawn("dotnet", [dll, "--urls", "http://127.0.0.1:" + port], {
    cwd: path.join(root, "src", "RonSijm.Slopsidian"),
    env: {
      ...process.env,
      ASPNETCORE_ENVIRONMENT: "Development",
      DOTNET_CLI_TELEMETRY_OPTOUT: "1",
      SLOPSIDIAN_TOKEN: token,
      SLOPSIDIAN_PARENT: "1",
      SLOPSIDIAN_VAULT: vault,
      SLOPSIDIAN_PROFILE: profile,
    },
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
  });
  console.log("DOTNET_HOST_PID " + backend.pid);
  backendExited = once(backend, "exit");
  endpoint = await new Promise((resolve, reject) => {
    let output = "";
    let ready = false;
    const timeout = setTimeout(() => reject(new Error("The .NET host did not become ready within 30 seconds.")), 30000);
    backend.stdout.setEncoding("utf8");
    backend.stdout.on("data", text => {
      process.stdout.write(text);
      if (ready) {
        return;
      }
      output += text;
      const match = output.match(/^VAULT_READY (http:\/\/127\.0\.0\.1:\d+)\r?\n/m);
      if (match) {
        clearTimeout(timeout);
        ready = true;
        output = "";
        resolve(match[1]);
      }
    });
    backend.stderr.on("data", text => process.stderr.write(text));
    backend.once("error", error => { clearTimeout(timeout); reject(error); });
    backend.once("exit", code => {
      clearTimeout(timeout);
      reject(new Error(`The .NET host stopped during startup with exit ${code}.`));
    });
  });
  backgroundStartup?.throwIfFailed();

  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    callback({ cancel: !localUrl(details.url) && !details.url.startsWith("devtools:") });
  });
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    if (localUrl(details.url)) {
      details.requestHeaders["X-Vault-Token"] = token;
    }
    callback({ requestHeaders: details.requestHeaders });
  });

  window = new BrowserWindow({
    title: sandboxBootstrap ? "Sandbox (temporary) — Slopsidian" : "Slopsidian",
    width: 1400,
    height: 950,
    minWidth: 940,
    minHeight: 650,
    backgroundColor: "#1e1e1e",
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#303030", symbolColor: "#bcbcbc", height: 40 },
    autoHideMenuBar: true,
    ...(backgroundSmoke ? { show: false, skipTaskbar: true, focusable: false } : {}),
    webPreferences: {
      // Existing desktop plugins require Node access in the renderer.
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false,
      ...(smoke ? { backgroundThrottling: false } : {}),
      ...(backgroundSmoke ? { offscreen: true } : {}),
    },
  });
  if (sandboxBootstrap) {
    const sandboxWindow = window;
    sandboxWindow.on("page-title-updated", event => { event.preventDefault(); if (!sandboxWindow.isDestroyed()) { sandboxWindow.setTitle("Sandbox (temporary) — Slopsidian"); } });
  }
  installRendererDiagnostics(window.webContents, errorLog, { session: errorRun ?? "desktop", view: "main" });
  // Workspace popouts and Settings share the owner's single App/plugin graph.
  const settingsWindow = installSettingsWindow({ owner: window, ipcMain, localUrl, isClosing: () => stopping || allowQuit, background: backgroundSmoke, log: message => console.error(message) });
  const helpWindow = installHelpWindow({ owner: window, ipcMain, localUrl, isClosing: () => stopping || allowQuit, background: backgroundSmoke, version: app.getVersion(), log: message => console.error(message) });
  sandboxController = createSandboxController({ root, runtimeRoot, smoke, background: backgroundSmoke, bootstrap: sandboxBootstrap, getWindow: () => window, log: line => console.log(line) });
  ipcMain.handle("vault:sandbox", async (event, operation) => {
    if (event.sender !== window.webContents || !event.senderFrame || event.senderFrame !== window.webContents.mainFrame || !localUrl(event.senderFrame.url)) {
      throw new Error("Sandbox vaults are only available to the local application window.");
    }
    if (stopping || allowQuit) { throw new Error("This window is closing. No sandbox was changed."); }
    if (operation === "open") { return sandboxController.open(); }
    if (operation === "status") { return sandboxController.status(); }
    if (operation === "close") { return sandboxController.close(); }
    throw new Error("Unknown sandbox operation.");
  });
  window.once("closed", () => ipcMain.removeHandler("vault:sandbox"));
  const auxiliaryWindows = {
    windowOpenHandler: details => settingsWindow.windowOpenHandler(details) ?? helpWindow.windowOpenHandler(details),
    didCreateWindow: (child, details) => settingsWindow.didCreateWindow(child, details) || helpWindow.didCreateWindow(child, details),
  };
  const popouts = installPopouts({ owner: window, ipcMain, localUrl, isClosing: () => stopping || allowQuit, log: message => console.error(message), background: backgroundSmoke, additionalWindowHost: auxiliaryWindows });
  installSpellcheck({ owner: window, ipcMain, localUrl, popouts, locale: app.getLocale(), languagesPath: path.join(profile, "spellcheck-languages.json"), isClosing: () => stopping || allowQuit });
  installPropertyClipboard({ owner: window, ipcMain, localUrl, popouts, isClosing: () => stopping || allowQuit });
  installNativeFileActions({ owner: window, ipcMain, localUrl, popouts, isClosing: () => stopping || allowQuit, shell,
    recordOnly: smoke && process.env.SLOPSIDIAN_NATIVE_FILE_SHELL_RECORD === "1",
    resolveTarget: async (root, path) => {
      const response = await fetch(endpoint + "/api/files/native-target?" + new URLSearchParams({ root, path }), { headers: { "X-Vault-Token": token } });
      if (!response.ok) { throw new Error("The selected native file or vault is no longer available."); }
      return response.json();
    },
  });
  installPrintExport({ window, ipcMain, dialog, isLocalUrl: localUrl, isClosing: () => stopping || allowQuit });
  draftRescuer = createDraftRescuer(captureWithDeadline, snapshot => writeDraftRescue(profile, snapshot));
  installMicrophonePermission(session.defaultSession, window, endpoint, dialog, syntheticAudio);
  window.webContents.on("will-navigate", (event, url) => {
    if (!localUrl(url)) {
      event.preventDefault();
    }
  });
  window.webContents.on("will-attach-webview", event => event.preventDefault());
  installWebViewer(window, endpoint, { popouts, inspect: smoke, offscreen: backgroundSmoke });
  window.on("close", event => {
    if (!allowQuit && !allowPreparedWindowClose) {
      event.preventDefault();
      quit().catch(error => { console.error(error); app.exit(1); });
    }
  });
  const localStorage = createProfileStorage(path.join(profile, "vault-local-storage.sqlite"));
  ipcMain.on("vault:error-log", (event, operation, record) => {
    try {
      if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || !localUrl(event.senderFrame.url)) { throw new Error("Error logs are only available to the local application window."); }
      if (operation === "append") { event.returnValue = { ok: true, path: errorLog.append(record) }; }
      else if (operation === "read") { event.returnValue = { ok: true, text: errorLog.read(), path: errorLog.path }; }
      else { throw new Error("Unknown error log operation."); }
    } catch (error) { console.error("Error log failed:", error); event.returnValue = { ok: false, error: error.message }; }
  });
  rescueReviewState = createRescueReviewState(localStorage);
  app.once("will-quit", () => localStorage.close());
  ipcMain.handle("vault:draft-rescue-review-state", async (event, id, version, reviewed) => {
    if (event.sender !== window.webContents || !event.senderFrame || event.senderFrame !== window.webContents.mainFrame || !localUrl(event.senderFrame.url)) {
      throw new Error("Recovery review preferences are only available to the local application window.");
    }
    if (stopping || allowQuit) { throw new Error("This window is closing. Review status was not changed."); }
    await rescueReviewState.setReviewed(profile, id, version, reviewed);
  });
  ipcMain.handle("vault:draft-rescue", async (event, operation, id, file, version) => {
    if (event.sender !== window.webContents || !event.senderFrame || event.senderFrame !== window.webContents.mainFrame || !localUrl(event.senderFrame.url)) {
      throw new Error("Recovery copies are only available to the local application window.");
    }
    if (operation === "list" && id === undefined && file === undefined && version === undefined) { return rescueReviewState.catalog(profile); }
    if (operation === "inspect") { return inspectDraftRescue(profile, id, file, version); }
    if (operation !== "show" || file !== undefined || version !== undefined) { throw new Error("Unsupported recovery review operation."); }
    const directory = await resolveRescueFolder(profile, id);
    if (smoke) { console.log("DRAFT_RESCUE_REVEAL " + directory); return; }
    const error = await shell.openPath(directory);
    if (error) { throw new Error(error); }
  });
  ipcMain.handle("vault:persistent-drafts", (event, operation, key, expected, value) => {
    if (event.sender !== window.webContents || !event.senderFrame || event.senderFrame !== window.webContents.mainFrame || !localUrl(event.senderFrame.url)) {
      throw new Error("Persistent drafts are only available to the local application window.");
    }
    return handlePersistentDraftRequest(localStorage, operation, key, expected, value);
  });
  const nativeRecents = createNativeRecentVaults(localStorage);
  ipcMain.handle("vault:native-recents", (event, operation, directory) => {
    if (event.sender !== window.webContents || !event.senderFrame || event.senderFrame !== window.webContents.mainFrame || !localUrl(event.senderFrame.url)) {
      throw new Error("Recent vaults are only available to the local application window.");
    }
    if (stopping || allowQuit) { throw new Error("This window is closing. Recent vaults were not changed."); }
    return handleNativeRecentRequest(nativeRecents, operation, directory);
  });
  ipcMain.on("vault:local-storage", (event, operation, key, value) => {
    try {
      if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || !localUrl(event.senderFrame.url)) {
        throw new Error("Vault-local storage is only available to the local application window.");
      }
      let result = null;
      if (operation === "get") { result = localStorage.getItem(key); }
      else if (operation === "set") { localStorage.setItem(key, value); }
      else if (operation === "remove") { localStorage.removeItem(key); }
      else { throw new Error("Unknown vault-local storage operation."); }
      event.returnValue = { ok: true, value: result };
    } catch (error) {
      console.error("Vault-local storage failed:", error);
      event.returnValue = { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  });
  const secretStorage = createSecretStorage(path.join(profile, "secret-storage.sqlite"), safeStorage, { legacyFile: path.join(profile, "secret-storage.json") });
  ipcMain.on("vault:secret-storage", createSecretIpcHandler({ window, storage: secretStorage, isLocalUrl: localUrl, isClosing: () => stopping || allowQuit, log: message => console.error(message) }));
  ipcMain.handle("vault:attachment-folder", async (event, rootPath, expected) => {
    if (event.sender !== window.webContents || !event.senderFrame || event.senderFrame !== window.webContents.mainFrame || !localUrl(event.senderFrame.url)) {
      throw new Error("Folder attachment sources are only available to the local application window.");
    }
    if (stopping || allowQuit) { throw new Error("This window is closing. No folder was read."); }
    return readAttachmentFolder(rootPath, expected);
  });
  ipcMain.handle("vault:select-directory", async (event, purpose = "open") => {
    if (event.sender !== window.webContents || !event.senderFrame || !localUrl(event.senderFrame.url)) {
      throw new Error("Vault selection is only available to the local application window.");
    }
    if (purpose !== "open" && purpose !== "create") {
      throw new Error("Unknown vault directory selection purpose.");
    }
    const title = purpose === "create" ? "Choose a location for the new vault" : "Open a vault";
    const selected = await dialog.showOpenDialog(window, { title, properties: ["openDirectory"] });
    return selected.canceled ? null : selected.filePaths[0];
  });
  backend.once("exit", (code, signal) => {
    if (!backendShutdownRequested) {
      hostFailure = { code, signal };
      console.error("The .NET host exited unexpectedly: code=" + code + ", signal=" + signal);
      rescueTask = rescueMarkdown("unexpected-host-exit");
      signalBackendFailure();
      rescueTask.then(notifyHostFailure).catch(error => console.error("Could not show draft rescue information:", error));
    }
  });
  await window.loadURL(endpoint);
  backgroundStartup?.throwIfFailed();
  installSandboxChildControl({ bootstrap: sandboxBootstrap, getWindow: () => window, close: async () => { await quit(); return allowQuit; }, background: backgroundSmoke, endpoint, dotnetPid: backend.pid });
  if (smoke) {
    console.log("SMOKE_DEADLINE " + JSON.stringify({ milliseconds: smokeDeadlineMs, defaultMilliseconds: 90000, configured: process.env.SLOPSIDIAN_SMOKE_DEADLINE_MS !== undefined, scheduledAt: new Date().toISOString() }));
    setTimeout(() => {
      console.error("The desktop smoke deadline expired.");
      quit().catch(error => { console.error(error); app.exit(1); });
    }, smokeDeadlineMs).unref();
  }
}

app.on("before-quit", event => {
  if (!allowQuit) {
    event.preventDefault();
    quit().catch(error => { console.error(error); app.exit(1); });
  }
});

main().catch(async error => {
  if (backgroundStartup) { backgroundStartup.fail(error, "startup"); return; }
  console.error(error);
  if (hostFailure && window && !window.isDestroyed()) { await notifyHostFailure(await rescueTask); return; }
  if (!smoke) {
    dialog.showErrorBox("Cannot start Slopsidian", error.message);
  }
  try {
    await stopBackend();
  } catch (shutdownError) {
    console.error(shutdownError);
  }
  app.exit(1);
});
}
