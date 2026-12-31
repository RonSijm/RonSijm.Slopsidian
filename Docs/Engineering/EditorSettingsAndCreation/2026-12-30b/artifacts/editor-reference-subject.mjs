var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// client/error-record.ts
function describeError(value, seen = /* @__PURE__ */ new Set()) {
  const read = (key) => {
    try {
      return value && typeof value === "object" ? Reflect.get(value, key) : void 0;
    } catch {
      return void 0;
    }
  };
  const stringify3 = (item) => {
    try {
      return String(item).slice(0, 65536);
    } catch {
      return "[unprintable error]";
    }
  };
  const stack = read("stack"), hasStack = typeof stack === "string" && stack.length > 0;
  const result = { name: stringify3(read("name") ?? "Error"), message: stringify3(read("message") ?? value), stack: stringify3(hasStack ? stack : new Error("Reported here").stack), stackOrigin: hasStack ? "original" : "reported" };
  for (const key of ["code", "operation", "path"]) {
    const detail = read(key);
    if (typeof detail === "string") {
      result[key] = stringify3(detail);
    }
  }
  if (seen.has(value) || seen.size >= 8) {
    return { ...result, cause: void 0 };
  }
  seen.add(value);
  const cause = read("cause"), errors = read("errors");
  return {
    ...result,
    ...cause !== void 0 ? { cause: describeError(cause, seen) } : {},
    ...Array.isArray(errors) ? { errors: errors.slice(0, 16).map((error) => describeError(error, seen)) } : {}
  };
}
var init_error_record = __esm({
  "client/error-record.ts"() {
    "use strict";
  }
});

// client/error-log.ts
function emergencyJournal() {
  try {
    localStorage.setItem(journalKey, records.map((record) => JSON.stringify(record)).join("\n") + "\n");
  } catch (error) {
    storageFailure = "Error journal: " + describeError(error).message;
    console.error(storageFailure);
  }
}
async function logDirectory() {
  const root = await navigator.storage.getDirectory();
  return await (await root.getDirectoryHandle("Slopsidian", { create: true })).getDirectoryHandle("logs", { create: true });
}
function recordError(error, source = "notification", location) {
  let context2 = {};
  try {
    const app = Reflect.get(globalThis, "app"), leaf = app?.workspace.activeLeaf;
    context2 = { vault: app?.vault.rootPath ?? null, file: app?.workspace.getActiveFile()?.path ?? null, view: leaf?.view.getViewType() ?? null, leafId: leaf?.id };
  } catch {
  }
  const record = {
    schemaVersion: 1,
    id: session + ":" + records.length,
    session,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    source,
    error: describeError(error),
    page: globalThis.location.origin + globalThis.location.pathname,
    context: { ...context2, ...location }
  };
  records.push(record);
  if (ipc) {
    try {
      const result = ipc.sendSync("vault:error-log", "append", record);
      if (!result?.ok) {
        throw new Error(result?.error ?? "The desktop error log did not acknowledge this error.");
      }
      logPath = result.path;
    } catch (failure) {
      storageFailure = describeError(failure).message;
      emergencyJournal();
      console.error("Error log write failed:", failure);
    }
  } else {
    emergencyJournal();
    queue = queue.then(async () => {
      const file = await (await logDirectory()).getFileHandle(fileName, { create: true });
      const size = (await file.getFile()).size;
      const stream = await file.createWritable({ keepExistingData: true });
      try {
        await stream.seek(size);
        await stream.write(JSON.stringify(record) + "\n");
        await stream.close();
        persisted++;
        if (persisted === records.length) {
          localStorage.removeItem(journalKey);
        }
      } catch (error2) {
        await stream.abort().catch(() => {
        });
        throw error2;
      }
    }).catch((failure) => {
      storageFailure = describeError(failure).message;
      console.error("Error log write failed; local journal retained:", failure);
    });
  }
  console.info("SLOPSIDIAN_DIAGNOSTIC", JSON.stringify(record));
  return record;
}
async function flushErrorLog() {
  await queue;
  return { path: logPath, storageFailure };
}
async function readErrorLog() {
  await queue;
  if (ipc) {
    const result = ipc.sendSync("vault:error-log", "read");
    if (!result?.ok) {
      throw new Error(result?.error ?? "Cannot read the desktop error log.");
    }
    return result.text;
  }
  const entries = /* @__PURE__ */ new Map();
  const add = (text2) => {
    for (const line of text2.split("\n").filter(Boolean)) {
      const record = JSON.parse(line);
      entries.set(record.id, record);
    }
  };
  try {
    const directory = await logDirectory();
    for await (const [name, handle] of directory.entries()) {
      if (name.startsWith("errors-") && name.endsWith(".jsonl") && handle.kind === "file") {
        add(await (await handle.getFile()).text());
      }
    }
  } catch (error) {
    console.error("Cannot read the OPFS error log; reading the journal:", error);
  }
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith("slopsidian:error-log:")) {
      add(localStorage.getItem(key) ?? "");
    }
  }
  return [...entries.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp)).map((record) => JSON.stringify(record)).join("\n");
}
async function downloadErrorLog() {
  const url = URL.createObjectURL(new Blob([await readErrorLog()], { type: "application/x-ndjson" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "slopsidian-errors.jsonl";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
}
function recordHostError(message, stack) {
  const error = new Error(message);
  error.name = "HostError";
  error.stack = stack;
  recordError(error, "host");
}
var session, records, journalKey, fileName, queue, storageFailure, logPath, persisted, ipc;
var init_error_log = __esm({
  "client/error-log.ts"() {
    "use strict";
    init_error_record();
    session = crypto.randomUUID();
    records = [];
    journalKey = "slopsidian:error-log:" + session;
    fileName = "errors-" + (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-") + "-" + session + ".jsonl";
    queue = Promise.resolve();
    storageFailure = null;
    logPath = "OPFS/Slopsidian/logs/" + fileName;
    persisted = 0;
    ipc = null;
    try {
      if (typeof __require === "function") {
        ipc = __require("electron").ipcRenderer ?? null;
      }
    } catch {
    }
    Object.assign(globalThis, { slopsidianDiagnostics: { current: () => [...records], flush: flushErrorLog, read: readErrorLog, download: downloadErrorLog, reportHostError: recordHostError } });
  }
});

// client/dom.ts
import DOMPurify from "dompurify";
import moment from "moment";
function reportError(error) {
  const record = recordError(error);
  console.error(error);
  showErrorMessage(record.error.message);
}
function showErrorMessage(message) {
  const banner = document.getElementById("client-errors");
  if (banner) {
    banner.textContent = message + " ";
    const download = document.createElement("button");
    download.textContent = "Download log";
    download.addEventListener("click", () => {
      void downloadErrorLog().catch((error) => console.error("Cannot download the error log:", error));
    });
    const dismiss = document.createElement("button");
    dismiss.textContent = "Dismiss";
    dismiss.type = "button";
    dismiss.dataset.dismissError = "";
    dismiss.setAttribute("aria-label", "Dismiss error notification");
    dismiss.addEventListener("click", () => banner.replaceChildren());
    banner.append(download, " ", dismiss);
  }
}
var init_dom = __esm({
  "client/dom.ts"() {
    "use strict";
    init_error_log();
  }
});

// client/contracts.ts
function getBrowserHost() {
  return browserHost;
}
var browserHost;
var init_contracts = __esm({
  "client/contracts.ts"() {
    "use strict";
    browserHost = null;
  }
});

// client/lucide-icon-aliases.ts
var lucideIconAliases;
var init_lucide_icon_aliases = __esm({
  "client/lucide-icon-aliases.ts"() {
    "use strict";
    lucideIconAliases = {
      "activity-square": "square-activity",
      "alarm-check": "alarm-clock-check",
      "alarm-minus": "alarm-clock-minus",
      "alarm-plus": "alarm-clock-plus",
      "alert-circle": "circle-alert",
      "alert-octagon": "octagon-alert",
      "alert-triangle": "triangle-alert",
      "area-chart": "chart-area",
      "arrow-down-01": "arrow-down-0-1",
      "arrow-down-10": "arrow-down-1-0",
      "arrow-down-az": "arrow-down-a-z",
      "arrow-down-circle": "circle-arrow-down",
      "arrow-down-left-from-circle": "circle-arrow-out-down-left",
      "arrow-down-left-from-square": "square-arrow-out-down-left",
      "arrow-down-left-square": "square-arrow-down-left",
      "arrow-down-right-from-circle": "circle-arrow-out-down-right",
      "arrow-down-right-from-square": "square-arrow-out-down-right",
      "arrow-down-right-square": "square-arrow-down-right",
      "arrow-down-square": "square-arrow-down",
      "arrow-down-za": "arrow-down-z-a",
      "arrow-left-circle": "circle-arrow-left",
      "arrow-left-square": "square-arrow-left",
      "arrow-right-circle": "circle-arrow-right",
      "arrow-right-square": "square-arrow-right",
      "arrow-up-01": "arrow-up-0-1",
      "arrow-up-10": "arrow-up-1-0",
      "arrow-up-az": "arrow-up-a-z",
      "arrow-up-circle": "circle-arrow-up",
      "arrow-up-left-from-circle": "circle-arrow-out-up-left",
      "arrow-up-left-from-square": "square-arrow-out-up-left",
      "arrow-up-left-square": "square-arrow-up-left",
      "arrow-up-right-from-circle": "circle-arrow-out-up-right",
      "arrow-up-right-from-square": "square-arrow-out-up-right",
      "arrow-up-right-square": "square-arrow-up-right",
      "arrow-up-square": "square-arrow-up",
      "arrow-up-za": "arrow-up-z-a",
      "asterisk-square": "square-asterisk",
      "axis-3-d": "axis-3d",
      "bar-chart": "chart-no-axes-column-increasing",
      "bar-chart-2": "chart-no-axes-column",
      "bar-chart-3": "chart-column",
      "bar-chart-4": "chart-column-increasing",
      "bar-chart-big": "chart-column-big",
      "bar-chart-horizontal": "chart-bar",
      "bar-chart-horizontal-big": "chart-bar-big",
      "between-horizonal-end": "between-horizontal-end",
      "between-horizonal-start": "between-horizontal-start",
      "book-template": "book-dashed",
      "box-select": "square-dashed",
      "calendar-x2": "calendar-x-2",
      "candlestick-chart": "chart-candlestick",
      "check-circle": "circle-check-big",
      "check-circle-2": "circle-check",
      "check-square": "square-check-big",
      "check-square-2": "square-check",
      "chevron-down-circle": "circle-chevron-down",
      "chevron-down-square": "square-chevron-down",
      "chevron-left-circle": "circle-chevron-left",
      "chevron-left-square": "square-chevron-left",
      "chevron-right-circle": "circle-chevron-right",
      "chevron-right-square": "square-chevron-right",
      "chevron-up-circle": "circle-chevron-up",
      "chevron-up-square": "square-chevron-up",
      "circle-slashed": "circle-slash-2",
      "clipboard-edit": "clipboard-pen",
      "clipboard-signature": "clipboard-pen-line",
      "code-2": "code-xml",
      "code-square": "square-code",
      "columns": "columns-2",
      "contact-2": "contact-round",
      "curly-braces": "braces",
      "divide-circle": "circle-divide",
      "divide-square": "square-divide",
      "dot-square": "square-dot",
      "download-cloud": "cloud-download",
      "edit": "square-pen",
      "edit-2": "pen",
      "edit-3": "pen-line",
      "equal-square": "square-equal",
      "file-axis-3-d": "file-axis-3d",
      "file-bar-chart": "file-chart-column-increasing",
      "file-bar-chart-2": "file-chart-column",
      "file-cog-2": "file-cog",
      "file-edit": "file-pen",
      "file-line-chart": "file-chart-line",
      "file-pie-chart": "file-chart-pie",
      "file-signature": "file-pen-line",
      "file-x2": "file-x-2",
      "folder-cog-2": "folder-cog",
      "folder-edit": "folder-pen",
      "fork-knife": "utensils",
      "fork-knife-crossed": "utensils-crossed",
      "form-input": "rectangle-ellipsis",
      "function-square": "square-function",
      "gantt-chart": "chart-no-axes-gantt",
      "gantt-chart-square": "square-chart-gantt",
      "gauge-circle": "circle-gauge",
      "git-commit": "git-commit-horizontal",
      "globe-2": "earth",
      "grid": "grid-3x3",
      "grid-2-x2": "grid-2x2",
      "grid-2-x2-plus": "grid-2x2-plus",
      "grid-2x-2": "grid-2x2",
      "grid-2x-2-check": "grid-2x2-check",
      "grid-2x-2-plus": "grid-2x2-plus",
      "grid-2x-2-x": "grid-2x2-x",
      "grid-3-x3": "grid-3x3",
      "grid-3x-3": "grid-3x3",
      "help-circle": "circle-help",
      "helping-hand": "hand-helping",
      "home": "house",
      "ice-cream": "ice-cream-cone",
      "ice-cream-2": "ice-cream-bowl",
      "indent": "indent-increase",
      "inspect": "square-mouse-pointer",
      "kanban-square": "square-kanban",
      "kanban-square-dashed": "square-dashed-kanban",
      "laptop-2": "laptop-minimal",
      "layers-3": "layers",
      "layout": "panels-top-left",
      "library-square": "square-library",
      "line-chart": "chart-line",
      "loader-2": "loader-circle",
      "m-square": "square-m",
      "menu-square": "square-menu",
      "mic-2": "mic-vocal",
      "minus-circle": "circle-minus",
      "minus-square": "square-minus",
      "more-horizontal": "ellipsis",
      "more-vertical": "ellipsis-vertical",
      "mouse-pointer-square-dashed": "square-dashed-mouse-pointer",
      "move-3-d": "move-3d",
      "outdent": "indent-decrease",
      "paintbrush-2": "paintbrush-vertical",
      "palmtree": "tree-palm",
      "panel-bottom-inactive": "panel-bottom-dashed",
      "panel-left-inactive": "panel-left-dashed",
      "panel-right-inactive": "panel-right-dashed",
      "panel-top-inactive": "panel-top-dashed",
      "panels-left-right": "columns-3",
      "panels-top-bottom": "rows-3",
      "parking-circle": "circle-parking",
      "parking-circle-off": "circle-parking-off",
      "parking-square": "square-parking",
      "parking-square-off": "square-parking-off",
      "pause-circle": "circle-pause",
      "pause-octagon": "octagon-pause",
      "pen-box": "square-pen",
      "pen-square": "square-pen",
      "percent-circle": "circle-percent",
      "percent-diamond": "diamond-percent",
      "percent-square": "square-percent",
      "pi-square": "square-pi",
      "pie-chart": "chart-pie",
      "pilcrow-square": "square-pilcrow",
      "play-circle": "circle-play",
      "play-square": "square-play",
      "plug-zap-2": "plug-zap",
      "plus-circle": "circle-plus",
      "plus-square": "square-plus",
      "power-circle": "circle-power",
      "power-square": "square-power",
      "rotate-3-d": "rotate-3d",
      "rows": "rows-2",
      "scale-3-d": "scale-3d",
      "scatter-chart": "chart-scatter",
      "school-2": "university",
      "scissors-square": "square-scissors",
      "scissors-square-dashed-bottom": "square-bottom-dashed-scissors",
      "send-horizonal": "send-horizontal",
      "shield-close": "shield-x",
      "sidebar": "panel-left",
      "sidebar-close": "panel-left-close",
      "sidebar-open": "panel-left-open",
      "sigma-square": "square-sigma",
      "slash-square": "square-slash",
      "sliders": "sliders-vertical",
      "sort-asc": "arrow-up-narrow-wide",
      "sort-desc": "arrow-down-wide-narrow",
      "split-square-horizontal": "square-split-horizontal",
      "split-square-vertical": "square-split-vertical",
      "square-gantt-chart": "square-chart-gantt",
      "stars": "sparkles",
      "stop-circle": "circle-stop",
      "subtitles": "captions",
      "terminal-square": "square-terminal",
      "test-tube-2": "test-tube-diagonal",
      "text-selection": "text-select",
      "train": "tram-front",
      "tv-2": "tv-minimal",
      "unlock": "lock-open",
      "unlock-keyhole": "lock-keyhole-open",
      "upload-cloud": "cloud-upload",
      "user-2": "user-round",
      "user-check-2": "user-round-check",
      "user-circle": "circle-user",
      "user-circle-2": "circle-user-round",
      "user-cog-2": "user-round-cog",
      "user-minus-2": "user-round-minus",
      "user-plus-2": "user-round-plus",
      "user-square": "square-user",
      "user-square-2": "square-user-round",
      "user-x2": "user-round-x",
      "users-2": "users-round",
      "verified": "badge-check",
      "wallet-2": "wallet-minimal",
      "wand-2": "wand-sparkles",
      "x-circle": "circle-x",
      "x-octagon": "octagon-x",
      "x-square": "square-x"
    };
  }
});

// client/icons.ts
import DOMPurify3 from "dompurify";
function getIcon(name) {
  const explicit = name.startsWith("lucide-"), id = explicit ? name.slice(7) : name;
  const legacy = !explicit && Object.hasOwn(aliases, id) ? aliases[id] : id;
  const canonical = builtinIcons.has(legacy) ? legacy : Object.hasOwn(lucideIconAliases, legacy) ? lucideIconAliases[legacy] : legacy;
  const custom = !explicit ? customIcons.get(name) : void 0;
  const builtin = builtinIcons.get(canonical);
  const template = custom ?? builtin ?? (!explicit ? fallbackIcons.get(id) : void 0);
  if (template) {
    const svg = template.cloneNode(true);
    if (!(svg instanceof SVGSVGElement)) {
      throw new Error(`Invalid registered SVG icon: ${name}`);
    }
    svg.classList.add("svg-icon");
    if (!custom && builtin) {
      svg.classList.add(`lucide-${canonical}`);
    }
    svg.setAttribute("aria-hidden", "true");
    return svg;
  }
  return null;
}
function iconSpriteReference(name) {
  const explicit = name.startsWith("lucide-"), id = explicit ? name.slice(7) : name;
  const legacy = !explicit && Object.hasOwn(aliases, id) ? aliases[id] : id;
  const canonical = builtinIcons.has(legacy) ? legacy : Object.hasOwn(lucideIconAliases, legacy) ? lucideIconAliases[legacy] : legacy;
  return !explicit && !builtinIcons.has(canonical) && fallbackIcons.has(id) ? `icons.svg#${id}` : `lucide-icons.svg#${canonical}`;
}
function icon(name) {
  const registered = getIcon(name);
  if (registered) {
    return registered;
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.classList.add("svg-icon");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", "0 0 24 24");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", iconSpriteReference(name));
  svg.appendChild(use);
  return svg;
}
var customIcons, builtinIcons, fallbackIcons, aliases;
var init_icons = __esm({
  "client/icons.ts"() {
    "use strict";
    init_lucide_icon_aliases();
    customIcons = /* @__PURE__ */ new Map();
    builtinIcons = /* @__PURE__ */ new Map();
    fallbackIcons = /* @__PURE__ */ new Map();
    aliases = {
      close: "x",
      cross: "x",
      sync: "refresh-cw",
      refresh: "refresh-cw",
      chevron: "chevron-right",
      "new-note": "square-pen",
      edit: "square-pen",
      command: "square-terminal",
      collapse: "chevrons-down-up",
      more: "ellipsis-vertical",
      outline: "list",
      links: "link-2",
      dice: "dice-5",
      "up-chevron-glyph": "chevron-up",
      "down-chevron-glyph": "chevron-down",
      "any-key": "keyboard",
      "quote-glyph": "quote"
    };
  }
});

// client/ribbon-icons.ts
var init_ribbon_icons = __esm({
  "client/ribbon-icons.ts"() {
    "use strict";
    init_icons();
  }
});

// client/markdown-postprocessors.ts
var init_markdown_postprocessors = __esm({
  "client/markdown-postprocessors.ts"() {
    "use strict";
    init_dom();
  }
});

// client/timers.ts
function pendingMethods(owner) {
  const methods2 = [];
  for (const descriptor of Object.values(Object.getOwnPropertyDescriptors(owner))) {
    if (typeof descriptor.value === "function") {
      const debouncer = debouncers.get(descriptor.value);
      if (debouncer?.pendingFor(owner)) {
        methods2.push(debouncer);
      }
    }
  }
  return methods2;
}
async function flushDebouncedMethods(owner) {
  for (const method of pendingMethods(owner)) {
    await method.run();
  }
}
function hasPendingDebouncedMethods(owner) {
  return pendingMethods(owner).length > 0;
}
function timerAbortError(signal) {
  return Object.assign(new Error("The operation was aborted.", { cause: signal.reason }), { name: "AbortError", code: "ABORT_ERR" });
}
async function promiseTimeout(delay = 1, value, options2 = {}) {
  const { signal, ref } = options2;
  if (ref !== void 0 && ref !== true) {
    throw new TypeError("Browser promise timers do not support Node process-liveness options (ref: false).");
  }
  if (signal !== void 0 && !(signal instanceof AbortSignal)) {
    throw new TypeError("A promise timer signal must be an AbortSignal.");
  }
  if (signal?.aborted) {
    throw timerAbortError(signal);
  }
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (signal) {
        reject(timerAbortError(signal));
      }
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve(value);
    }, delay);
    signal?.addEventListener("abort", abort, { once: true });
  });
}
var debouncers, browserPromiseTimers;
var init_timers = __esm({
  "client/timers.ts"() {
    "use strict";
    debouncers = /* @__PURE__ */ new WeakMap();
    browserPromiseTimers = Object.freeze({ setTimeout: promiseTimeout });
  }
});

// client/plugin-readonly.ts
var init_plugin_readonly = __esm({
  "client/plugin-readonly.ts"() {
    "use strict";
  }
});

// client/plugin.ts
var Component;
var init_plugin = __esm({
  "client/plugin.ts"() {
    "use strict";
    init_contracts();
    init_dom();
    init_icons();
    init_ribbon_icons();
    init_markdown_postprocessors();
    init_timers();
    init_plugin_readonly();
    Component = class {
      _loaded = false;
      #cleanups = [];
      #children = [];
      #loaded = false;
      #unloaded = false;
      #unloading = null;
      #operations = /* @__PURE__ */ new Set();
      #acceptsWork = true;
      get isLoaded() {
        return this.#loaded;
      }
      onload() {
      }
      onunload() {
      }
      async load() {
        if (this.#unloading) {
          await this.#unloading;
        }
        if (this.#loaded) {
          return;
        }
        this.#unloaded = false;
        this.#acceptsWork = true;
        this.#loaded = true;
        this._loaded = true;
        await this.onload();
        for (const child of this.#children) {
          await child.load();
        }
      }
      async unload() {
        if (this.#unloading) {
          return this.#unloading;
        }
        if (this.#unloaded) {
          return;
        }
        this.#loaded = false;
        this._loaded = false;
        this.#unloaded = true;
        const operation = Promise.resolve().then(async () => {
          try {
            for (const cleanup of [() => flushDebouncedMethods(this), ...this.#children.reverse().map((child) => () => child.unloadAndWait()), ...this.#cleanups.reverse(), () => this.onunload()]) {
              try {
                await cleanup();
              } catch (error) {
                reportError(error);
              }
            }
            this.#children.length = 0;
            this.#cleanups.length = 0;
            do {
              try {
                await flushDebouncedMethods(this);
              } catch (error) {
                reportError(error);
              }
              const results = await Promise.allSettled([...this.#operations]);
              for (const result of results) {
                if (result.status === "rejected") {
                  reportError(result.reason);
                }
              }
            } while (hasPendingDebouncedMethods(this) || this.#operations.size);
          } finally {
            this.#acceptsWork = false;
          }
        });
        this.#unloading = operation;
        try {
          await operation;
        } finally {
          this.#unloading = null;
        }
      }
      async unloadAndWait() {
        try {
          await this.unload();
        } finally {
          await this.#unloading;
        }
        if (this.#loaded || !this.#unloaded) {
          throw new Error("A Component.unload override must call its shared superclass before completing.");
        }
      }
      register(cleanup) {
        this.#cleanups.push(cleanup);
      }
      registerEvent(reference) {
        this.register(() => reference.emitter.offref(reference));
      }
      registerInterval(id) {
        this.register(() => window.clearInterval(id));
        return id;
      }
      requireOwnedWork() {
        if (!this.#acceptsWork) {
          throw new Error("This component has finished unloading.");
        }
      }
      trackOperation(operation) {
        this.requireOwnedWork();
        this.#operations.add(operation);
        const remove = () => {
          this.#operations.delete(operation);
        };
        operation.then(remove, remove);
        return operation;
      }
      registerDomEvent(target, name, callback, options2) {
        target.addEventListener(name, callback, options2);
        this.register(() => target.removeEventListener(name, callback, options2));
      }
      addChild(child) {
        this.#children.push(child);
        if (this.#loaded) {
          child.load().catch(reportError);
        }
        return child;
      }
      removeChild(child) {
        const index = this.#children.indexOf(child);
        if (index >= 0) {
          this.#children.splice(index, 1);
          this.trackOperation(child.unloadAndWait().catch(reportError));
        }
        return child;
      }
    };
  }
});

// client/realm.ts
function mainWindow() {
  return typeof window === "undefined" ? null : window;
}
function activeWin() {
  const main = mainWindow();
  if (activeRealm && !activeRealm.closed && realms.has(activeRealm)) {
    return activeRealm;
  }
  return main;
}
function activeDoc() {
  return activeWin().document;
}
function ownerDoc(value) {
  const node = value;
  if (node && typeof node === "object") {
    if (node.nodeType === 9) {
      return node;
    }
    if (node.ownerDocument) {
      return node.ownerDocument;
    }
    const target = node.target;
    if (target?.ownerDocument) {
      return target.ownerDocument;
    }
  }
  return activeDoc();
}
var realms, nativeHasInstance, activeRealm;
var init_realm = __esm({
  "client/realm.ts"() {
    "use strict";
    realms = /* @__PURE__ */ new Set();
    nativeHasInstance = Function.prototype[Symbol.hasInstance];
    activeRealm = null;
  }
});

// client/menu.ts
var menu_exports = {};
__export(menu_exports, {
  Menu: () => Menu,
  MenuItem: () => MenuItem,
  MenuSeparator: () => MenuSeparator
});
var MenuItem, MenuSeparator, Menu;
var init_menu = __esm({
  "client/menu.ts"() {
    "use strict";
    init_dom();
    init_icons();
    init_plugin();
    init_realm();
    MenuItem = class {
      dom = document.createElement("button");
      titleEl = document.createElement("span");
      iconEl = document.createElement("span");
      checkEl = document.createElement("span");
      submenuEl = document.createElement("span");
      disabled = false;
      label = false;
      checked = null;
      middleClick = false;
      childMenu = null;
      callback = null;
      constructor() {
        this.dom.type = "button";
        this.dom.className = "menu-item";
        this.dom.tabIndex = -1;
        this.titleEl.className = "menu-item-title";
        this.iconEl.className = "menu-item-icon";
        this.checkEl.className = "menu-item-check";
        this.checkEl.setAttribute("aria-hidden", "true");
        this.submenuEl.className = "menu-item-submenu";
        this.submenuEl.setAttribute("aria-hidden", "true");
        this.submenuEl.hidden = true;
        this.dom.append(this.iconEl, this.titleEl, this.checkEl, this.submenuEl);
        this.update();
      }
      setTitle(title) {
        if (typeof title === "string") {
          this.titleEl.textContent = title;
        } else {
          this.titleEl.replaceChildren(title.cloneNode(true));
        }
        this.dom.dataset.menuTitle = this.titleEl.textContent ?? "";
        return this;
      }
      setIcon(name) {
        this.iconEl.replaceChildren(...name ? [icon(name)] : []);
        return this;
      }
      setChecked(checked) {
        this.checked = checked;
        this.update();
        return this;
      }
      setDisabled(disabled) {
        this.disabled = disabled;
        this.update();
        return this;
      }
      setWarning(warning) {
        this.dom.classList.toggle("is-warning", warning);
        return this;
      }
      setIsLabel(label) {
        this.label = label;
        this.update();
        return this;
      }
      setSection(section) {
        this.dom.dataset.section = section;
        return this;
      }
      onClick(callback, options2 = {}) {
        this.callback = callback;
        this.middleClick = options2.middleClick === true;
        this.update();
        return this;
      }
      get allowsMiddleClick() {
        return this.middleClick;
      }
      get submenu() {
        return this.childMenu;
      }
      setSubmenu() {
        this.childMenu ??= new Menu();
        this.dom.setAttribute("aria-haspopup", "menu");
        this.dom.setAttribute("aria-expanded", "false");
        this.submenuEl.replaceChildren(icon("chevron-right"));
        this.submenuEl.hidden = false;
        this.update();
        return this.childMenu;
      }
      update() {
        this.dom.disabled = this.disabled || this.label || !this.callback && !this.childMenu;
        this.dom.classList.toggle("is-label", this.label);
        this.dom.classList.toggle("is-disabled", this.dom.disabled && !this.label);
        this.dom.classList.toggle("is-checked", this.checked === true);
        this.checkEl.replaceChildren(...this.checked === true ? [icon("check")] : []);
        this.checkEl.hidden = this.checked !== true;
        this.dom.setAttribute("role", this.label ? "presentation" : this.checked === null ? "menuitem" : "menuitemcheckbox");
        if (this.checked === null) {
          this.dom.removeAttribute("aria-checked");
        } else {
          this.dom.setAttribute("aria-checked", String(this.checked));
        }
      }
    };
    MenuSeparator = class {
      dom = document.createElement("div");
      constructor() {
        this.dom.className = "menu-separator";
        this.dom.setAttribute("role", "separator");
      }
    };
    Menu = class _Menu extends Component {
      static active = null;
      static eventMenus = /* @__PURE__ */ new WeakMap();
      static pendingMenus = /* @__PURE__ */ new Set();
      dom = document.createElement("div");
      entries = [];
      sections = [];
      sectionSubmenus = /* @__PURE__ */ new Map();
      renderedItems = [];
      hidden = [];
      events = null;
      parent = null;
      focusBefore = null;
      ownerMenu = null;
      ownerItem = null;
      sourceGuard = null;
      sourceRetired = false;
      childMenu = null;
      selectedItem = null;
      hover = null;
      generation = 0;
      constructor() {
        super();
        this.dom.className = "menu";
        this.dom.tabIndex = -1;
        this.dom.setAttribute("role", "menu");
      }
      static dismiss() {
        for (const menu of _Menu.pendingMenus) {
          menu.hide();
        }
        _Menu.active?.hide();
      }
      static forEvent(event) {
        const existing = this.eventMenus.get(event);
        if (existing) {
          return existing;
        }
        _Menu.dismiss();
        const menu = new _Menu();
        this.eventMenus.set(event, menu);
        this.pendingMenus.add(menu);
        event.preventDefault();
        const generation = menu.generation;
        queueMicrotask(() => {
          this.pendingMenus.delete(menu);
          if (menu.generation === generation && !menu.events && menu.entries.length) {
            try {
              menu.showAtMouseEvent(event);
            } catch (error) {
              reportError(error);
            }
          }
        });
        return menu;
      }
      setNoIcon() {
        this.dom.classList.add("mod-no-icon");
        return this;
      }
      setSectionSubmenu(section, config) {
        if (this.events) {
          throw new Error("Choose section submenus before showing the menu.");
        }
        this.sectionSubmenus.set(section, { ...config });
        return this;
      }
      addSections(sections) {
        if (this.events) {
          throw new Error("Choose menu sections before showing the menu.");
        }
        const additions = sections.filter((section, index) => !this.sections.includes(section) && sections.indexOf(section) === index);
        const unspecified = this.sections.indexOf("");
        this.sections.splice(unspecified < 0 ? this.sections.length : unspecified, 0, ...additions);
        return this;
      }
      setUseNativeMenu(native) {
        if (native) {
          throw new Error("Native Electron context menus are not implemented. Use the shared DOM menu instead.");
        }
        return this;
      }
      setParentElement(parent) {
        if (this.events) {
          throw new Error("Choose the menu parent before showing it.");
        }
        this.parent = parent;
        return this;
      }
      addItem(callback) {
        if (this.events) {
          throw new Error("Add menu items before showing the menu.");
        }
        const item = new MenuItem();
        Promise.resolve(callback(item)).catch(reportError);
        this.entries.push(item);
        return this;
      }
      addSeparator() {
        if (this.events) {
          throw new Error("Add separators before showing the menu.");
        }
        this.entries.push(new MenuSeparator());
        return this;
      }
      onHide(callback) {
        this.hidden.push(callback);
      }
      /** Internal source lease. Dismissal does not retire an action already handed to a review. */
      setSourceGuard(guard) {
        const previous = this.sourceGuard;
        this.sourceGuard = previous ? () => previous() && guard() : guard;
        return this;
      }
      isSourceCurrent() {
        if (this.sourceRetired) {
          return false;
        }
        if (this.sourceGuard && !this.sourceGuard()) {
          this.sourceRetired = true;
          return false;
        }
        return true;
      }
      onHistoryBack() {
        this.hide();
      }
      close() {
        this.hide();
      }
      onunload() {
        this.hide();
      }
      showAtMouseEvent(event) {
        const target = event.target instanceof Element ? event.target : null;
        const bounds = !event.clientX && !event.clientY ? target?.getBoundingClientRect() : null;
        return this.openAt(
          { x: bounds?.left ?? event.clientX, y: bounds?.bottom ?? event.clientY },
          ownerDoc(event),
          null,
          null,
          event.detail === 0 && event.clientX === 0 && event.clientY === 0
        );
      }
      showAtPosition(position, doc = activeDoc()) {
        return this.openAt(position, doc);
      }
      openAt(position, requested, ownerMenu = null, ownerItem = null, selectFirst = false) {
        const doc = this.parent?.ownerDocument ?? requested;
        const win = doc.defaultView;
        if (!win) {
          throw new Error("The window for this context menu is no longer available.");
        }
        if (!Number.isFinite(position.x) || !Number.isFinite(position.y) || position.width !== void 0 && (!Number.isFinite(position.width) || position.width < 0)) {
          throw new Error("Menu coordinates must be finite viewport positions.");
        }
        if (ownerMenu) {
          this.hide();
        } else {
          _Menu.dismiss();
        }
        this.ownerMenu = ownerMenu;
        this.ownerItem = ownerItem;
        const events = new AbortController();
        this.events = events;
        if (!ownerMenu) {
          _Menu.active = this;
        }
        this.focusBefore = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
        this.render(events.signal);
        const parent = this.parent ?? ownerMenu?.dom.parentElement ?? this.focusBefore?.closest("dialog[open]") ?? doc.body;
        if (!parent.isConnected) {
          this.hide();
          throw new Error("The context menu parent is no longer attached to this page.");
        }
        Object.assign(this.dom.style, { left: "0px", top: "0px", maxHeight: Math.max(32, win.innerHeight - 16) + "px" });
        parent.append(this.dom);
        const bounds = this.dom.getBoundingClientRect();
        let preferred = position.left ? position.x - bounds.width : position.x + (position.overlap ? 0 : position.width ?? 0);
        if (ownerItem && preferred + bounds.width > win.innerWidth - 8) {
          preferred = ownerItem.dom.getBoundingClientRect().left - bounds.width;
        }
        const x = Math.max(8, Math.min(preferred, win.innerWidth - bounds.width - 8));
        const y = Math.max(8, Math.min(position.y, win.innerHeight - bounds.height - 8));
        this.dom.style.left = x - bounds.left + "px";
        this.dom.style.top = y - bounds.top + "px";
        const dismiss = (event) => {
          if (!(event.target instanceof Node) || !this.contains(event.target)) {
            this.hide();
          }
        };
        doc.addEventListener("pointerdown", dismiss, { capture: true, signal: events.signal });
        doc.addEventListener("contextmenu", dismiss, { capture: true, signal: events.signal });
        win.addEventListener("blur", () => this.hide(), { signal: events.signal });
        win.addEventListener("resize", () => this.hide(), { signal: events.signal });
        this.dom.addEventListener("keydown", (event) => this.onKey(event), { signal: events.signal });
        this.dom.addEventListener("pointerleave", () => this.cancelHover(), { signal: events.signal });
        this.dom.addEventListener("pointerenter", () => {
          if (this.ownerMenu && this.ownerItem) {
            this.ownerMenu.cancelHover();
            const focused = this.dom.ownerDocument.activeElement;
            this.ownerMenu.select(this.ownerItem, !focused || !this.contains(focused));
          }
        }, { signal: events.signal });
        (selectFirst ? this.buttons()[0] ?? this.dom : this.dom).focus();
        return this;
      }
      hide() {
        this.generation++;
        this.cancelHover();
        _Menu.pendingMenus.delete(this);
        const child = this.childMenu;
        this.childMenu = null;
        child?.hide();
        if (!this.events) {
          return this;
        }
        this.events.abort();
        this.events = null;
        this.dom.remove();
        this.select(null, false);
        if (this.ownerMenu?.childMenu === this) {
          this.ownerMenu.childMenu = null;
        }
        this.ownerItem?.dom.setAttribute("aria-expanded", "false");
        this.ownerMenu = null;
        this.ownerItem = null;
        if (_Menu.active === this) {
          _Menu.active = null;
        }
        if (this.focusBefore?.isConnected) {
          this.focusBefore.focus();
        }
        for (const callback of this.hidden) {
          try {
            Promise.resolve(callback()).catch(reportError);
          } catch (error) {
            reportError(error);
          }
        }
        return this;
      }
      buttons() {
        return [...this.dom.querySelectorAll("button:not(:disabled)")];
      }
      contains(target) {
        return this.dom.contains(target) || Boolean(this.childMenu?.contains(target));
      }
      rootMenu() {
        return this.ownerMenu?.rootMenu() ?? this;
      }
      ancestorsEligible() {
        let menu = this;
        while (menu.ownerMenu) {
          if (!menu.ownerItem || menu.ownerItem.dom.disabled) {
            return false;
          }
          menu = menu.ownerMenu;
        }
        return menu.isSourceCurrent();
      }
      select(item, focus) {
        this.selectedItem?.dom.classList.remove("selected");
        this.selectedItem = item;
        item?.dom.classList.add("selected");
        if (focus) {
          item?.dom.focus();
        }
      }
      cancelHover() {
        if (this.hover) {
          this.hover.win.clearTimeout(this.hover.timer);
          this.hover = null;
        }
      }
      hoverItem(item) {
        if (!this.ancestorsEligible()) {
          this.rootMenu().hide();
          return;
        }
        if (item.dom.disabled) {
          return;
        }
        this.select(item, true);
        if (this.childMenu === item.submenu && item.submenu) {
          this.cancelHover();
          return;
        }
        if (!item.submenu && !this.childMenu) {
          this.cancelHover();
          return;
        }
        if (this.hover?.item === item) {
          return;
        }
        this.cancelHover();
        const win = this.dom.ownerDocument.defaultView;
        if (!win) {
          return;
        }
        const generation = this.generation;
        const timer = win.setTimeout(() => {
          this.hover = null;
          if (!this.events || this.generation !== generation || this.selectedItem !== item || item.dom.disabled) {
            return;
          }
          if (item.submenu) {
            this.openSubmenu(item, false);
          } else {
            this.childMenu?.hide();
            if (this.events) {
              this.select(item, true);
            }
          }
        }, 250);
        this.hover = { win, timer, item };
      }
      openSubmenu(item, focus) {
        this.cancelHover();
        if (!this.ancestorsEligible()) {
          this.rootMenu().hide();
          return;
        }
        const submenu = item.submenu;
        if (!submenu || item.dom.disabled) {
          return;
        }
        if (this.childMenu !== submenu || !submenu.events) {
          this.childMenu?.hide();
          const bounds = item.dom.getBoundingClientRect();
          submenu.openAt({ x: bounds.right, y: bounds.top }, this.dom.ownerDocument, this, item);
          this.childMenu = submenu;
          item.dom.setAttribute("aria-expanded", "true");
        }
        if (focus) {
          (submenu.buttons()[0] ?? submenu.dom).focus();
        } else {
          item.dom.focus();
        }
      }
      render(signal) {
        this.dom.replaceChildren();
        this.select(null, false);
        const rendered = [];
        const sections = /* @__PURE__ */ new Map();
        const flush = () => {
          let first = true;
          const ordered = [...sections].sort(([a], [b]) => {
            const rank = (section) => {
              const exact = this.sections.indexOf(section), index = exact < 0 ? this.sections.indexOf(section.split(".")[0]) : exact, unspecified = this.sections.indexOf("");
              return index < 0 ? unspecified < 0 ? this.sections.length : unspecified : index;
            };
            return rank(a) - rank(b);
          });
          const grouped = /* @__PURE__ */ new Map();
          for (const [section, items] of ordered) {
            const grouping = [...this.sectionSubmenus].find(([name]) => section === name || section.startsWith(name + "."));
            if (grouping) {
              const [name, config] = grouping;
              let item = grouped.get(name);
              if (!item) {
                item = new MenuItem().setTitle(config.title).setIcon(config.icon ?? null).setDisabled(config.disabled ?? false);
                item.setSubmenu();
                grouped.set(name, item);
                if (!first) {
                  rendered.push(new MenuSeparator());
                }
                first = false;
                rendered.push(item);
              } else {
                item.submenu.entries.push(new MenuSeparator());
              }
              item.submenu.entries.push(...items);
              continue;
            }
            if (!first) {
              rendered.push(new MenuSeparator());
            }
            first = false;
            for (const item of items) {
              item.dom.addEventListener("pointermove", () => this.hoverItem(item), { signal });
              item.dom.addEventListener("focus", () => this.select(item, false), { signal });
              this.installActivation(item, signal);
              rendered.push(item);
            }
          }
          sections.clear();
        };
        for (const entry of this.entries) {
          if (entry instanceof MenuSeparator) {
            flush();
            rendered.push(entry);
          } else {
            const section = entry.dom.dataset.section ?? "";
            const items = sections.get(section) ?? [];
            items.push(entry);
            sections.set(section, items);
          }
        }
        flush();
        while (rendered.at(-1) instanceof MenuSeparator) {
          rendered.pop();
        }
        this.renderedItems = rendered.filter((entry) => entry instanceof MenuItem);
        for (const entry of rendered) {
          if (entry instanceof MenuSeparator && (!this.dom.lastElementChild || this.dom.lastElementChild.classList.contains("menu-separator"))) {
            continue;
          }
          if (entry instanceof MenuItem && !this.entries.includes(entry)) {
            entry.dom.addEventListener("pointermove", () => this.hoverItem(entry), { signal });
            entry.dom.addEventListener("focus", () => this.select(entry, false), { signal });
            this.installActivation(entry, signal);
          }
          this.dom.append(entry.dom);
        }
      }
      installActivation(item, signal) {
        item.dom.addEventListener("click", (event) => this.activate(item, event), { signal });
        item.dom.addEventListener("pointerdown", (event) => {
          if (event.button === 1 && item.allowsMiddleClick) {
            event.preventDefault();
          }
        }, { signal });
        item.dom.addEventListener("auxclick", (event) => {
          if (event.button === 1 && item.allowsMiddleClick) {
            this.activate(item, event);
          }
        }, { signal });
      }
      activate(item, event) {
        if (!this.ancestorsEligible()) {
          this.rootMenu().hide();
          return;
        }
        if (item.submenu) {
          this.openSubmenu(item, true);
          return;
        }
        const callback = item.callback;
        if (item.dom.disabled || !callback) {
          return;
        }
        this.rootMenu().hide();
        Promise.resolve().then(() => callback(event)).catch(reportError);
      }
      onKey(event) {
        if (event.defaultPrevented || event.isComposing) {
          return;
        }
        if (["Control", "Meta", "Alt", "Shift", "AltGraph"].includes(event.key)) {
          return;
        }
        this.cancelHover();
        const buttons = this.buttons();
        const index = buttons.findIndex((button) => button === this.dom.ownerDocument.activeElement);
        if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
          event.preventDefault();
          event.stopPropagation();
          const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : index < 0 ? event.key === "ArrowDown" ? 0 : buttons.length - 1 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
          if (this.childMenu && buttons[next] !== this.childMenu.ownerItem?.dom) {
            this.childMenu.hide();
          }
          buttons[next]?.focus();
        } else if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
          const item = this.renderedItems.find((entry) => entry.dom === this.dom.ownerDocument.activeElement);
          if (item instanceof MenuItem) {
            this.activate(item, event);
          }
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          event.stopPropagation();
          const item = this.renderedItems.find((entry) => entry.dom === this.dom.ownerDocument.activeElement);
          if (item instanceof MenuItem) {
            this.openSubmenu(item, true);
          }
        } else if (event.key === "ArrowLeft" && this.ownerMenu) {
          event.preventDefault();
          event.stopPropagation();
          this.hide();
        } else if (event.key === "Escape" || event.key === "Tab") {
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Tab") {
            this.rootMenu().hide();
          } else {
            this.hide();
          }
        } else if (event.ctrlKey || event.metaKey) {
          this.rootMenu().hide();
        } else {
          event.stopPropagation();
        }
      }
    };
  }
});

// client/editor.ts
import { Compartment as Compartment2, EditorSelection as EditorSelection7, EditorState as EditorState9, Facet as Facet4, StateField as StateField6, Text as Text5, Transaction as Transaction7 } from "@codemirror/state";
import { EditorView as EditorView14, keymap as keymap5 } from "@codemirror/view";
import { cursorCharLeft, cursorCharRight, cursorDocEnd, cursorDocStart, cursorGroupLeft, cursorGroupRight, cursorLineDown, cursorLineUp, deleteLine, indentLess, indentMore, insertNewlineAndIndent, isolateHistory as isolateHistory10, moveLineDown, moveLineUp, redo as redo2, undo as undo2 } from "@codemirror/commands";

// client/editor-barrier.ts
import { Compartment, EditorState, Prec, StateField } from "@codemirror/state";
var editorInputConfiguration = StateField.define({
  create: () => 0,
  update: (version, transaction) => transaction.reconfigured ? version + 1 : version
});
var MutationLock = class {
  compartment = new Compartment();
  readOnly = Prec.highest(EditorState.readOnly.of(true));
  held = false;
  get locked() {
    return this.held;
  }
  extension() {
    return this.compartment.of(this.held ? this.readOnly : []);
  }
  set(locked) {
    this.held = locked;
    return this.compartment.reconfigure(locked ? this.readOnly : []);
  }
};

// client/editor.ts
init_dom();
import { foldedRanges as foldedRanges3, foldEffect as foldEffect3, unfoldAll, unfoldEffect as unfoldEffect2 } from "@codemirror/language";

// client/markdown.ts
import { markdownLanguage } from "@codemirror/lang-markdown";
import { isAlias, isMap, isNode, isScalar, isSeq, parseDocument, visit } from "yaml";
var displayPattern = /\$\$(?!\$)((?:\\[\s\S]|(?!\$\$)[^\\\n])+?)\$\$/y;
var inlinePattern = /\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/y;
var openerPattern = / {0,3}\$\$/y;
var closerPattern = /\$\$[ \t]*(?=\r?\n|$)/g;
var blankPattern = /\r?\n[ \t]*\r?\n/g;
function allMatches(pattern, text2, from = 0) {
  const result = [];
  pattern.lastIndex = from;
  for (let match = pattern.exec(text2); match; match = pattern.exec(text2)) {
    result.push({ index: match.index, end: match.index + match[0].length });
  }
  return result;
}
function firstAtLeast(items, position) {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = low + high >> 1;
    if (items[middle].index < position) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return items[low];
}
function matchBlockMath(src, offset = 0) {
  openerPattern.lastIndex = offset;
  const opener = openerPattern.exec(src);
  if (!opener) {
    return null;
  }
  const bodyStart = offset + opener[0].length;
  closerPattern.lastIndex = bodyStart;
  const closer = closerPattern.exec(src);
  if (!closer) {
    return null;
  }
  blankPattern.lastIndex = bodyStart;
  const blank = blankPattern.exec(src);
  if (blank && blank.index < closer.index) {
    return null;
  }
  const tex = src.slice(bodyStart, closer.index).trim();
  return tex ? { raw: src.slice(offset, closer.index + closer[0].length), tex, display: true, block: true } : null;
}
function matchInlineMath(src, offset = 0) {
  displayPattern.lastIndex = offset;
  const display = displayPattern.exec(src);
  if (display && display[1].trim() && !display[1].includes("`")) {
    return { raw: display[0], tex: display[1].trim(), display: true, block: false };
  }
  inlinePattern.lastIndex = offset;
  const inline2 = inlinePattern.exec(src);
  if (inline2 && !inline2[1].includes("`")) {
    return { raw: inline2[0], tex: inline2[1], display: false, block: false };
  }
  return null;
}
function scanMath(text2, excluded = [], atoms = []) {
  const spans = [];
  const blocked = mergeRanges([...excluded]);
  const atomic = [...atoms].sort((left, right) => left.from - right.from);
  const firstEnding = (ranges, position) => {
    let low = 0;
    let high = ranges.length;
    while (low < high) {
      const middle = low + high >> 1;
      if (ranges[middle].to <= position) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  };
  const within = (ranges, index2) => {
    const range = ranges[firstEnding(ranges, index2)];
    return range && range.from <= index2 ? range : void 0;
  };
  const closers = allMatches(closerPattern, text2);
  const blanks = allMatches(blankPattern, text2);
  let lineStart = 0;
  let lineEnd = -1;
  let index = 0;
  while (index < text2.length) {
    const jump = within(blocked, index) ?? within(atomic, index);
    if (jump) {
      index = Math.max(jump.to, index + 1);
      continue;
    }
    const character2 = text2[index];
    if (character2 === "\\") {
      index += 2;
      continue;
    }
    if (character2 !== "$") {
      index++;
      continue;
    }
    if (index > lineEnd) {
      lineStart = text2.lastIndexOf("\n", index - 1) + 1;
      const newline = text2.indexOf("\n", index);
      lineEnd = newline < 0 ? text2.length : newline;
    }
    let match = null;
    let start = index;
    if (text2[index + 1] === "$" && index - lineStart <= 3 && /^ *$/.test(text2.slice(lineStart, index))) {
      const bodyStart = index + 2;
      const closer = firstAtLeast(closers, bodyStart);
      const blank = firstAtLeast(blanks, bodyStart);
      if (closer && !(blank && blank.index < closer.index)) {
        const tex = text2.slice(bodyStart, closer.index).trim();
        if (tex) {
          match = { raw: text2.slice(lineStart, closer.end), tex, display: true, block: true };
          start = lineStart;
        }
      }
      if (match && overlaps(blocked, index, start + match.raw.length)) {
        match = null;
        start = index;
      }
    }
    if (!match) {
      match = matchInlineMath(text2, index);
    }
    if (match) {
      const to = start + match.raw.length;
      let partial = false;
      for (let at = firstEnding(atomic, start); at < atomic.length && atomic[at].from < to; at++) {
        if (!(start <= atomic[at].from && atomic[at].to <= to)) {
          partial = true;
          break;
        }
      }
      if (!overlaps(blocked, start, to) && !partial) {
        spans.push({ ...match, from: start, to });
        index = to;
        continue;
      }
    }
    index += text2[index + 1] === "$" ? 2 : 1;
  }
  return spans;
}
var individualWordCharacter = /[\u0f00\u0f40-\u0f47\u0f49-\u0f6c\u0f88-\u0f8c\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff\u4e00-\u9fd5]/u;
var groupedWordCharacter = new RegExp(`(?!${individualWordCharacter.source})(?=[\\u0000-\\uffff])\\p{L}|[-'\\u2019\\u0b80-\\u0bff]`, "u");
function sourcePositions(content) {
  const lines = [0];
  for (let index = 0; index < content.length; index++) {
    if (content[index] === "\n") {
      lines.push(index + 1);
    }
  }
  const location = (offset) => {
    let low = 0;
    let high = lines.length;
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2);
      if (lines[middle] <= offset) {
        low = middle;
      } else {
        high = middle;
      }
    }
    return { line: low, ch: offset - lines[low], offset };
  };
  return (from, to) => ({ start: location(from), end: location(to) });
}
function markdownParseSource(content) {
  return content.includes("\r\n") ? content.replace(/\r(?=\n)/g, " ") : content;
}
function frontmatter(content) {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(content);
  if (!opening) {
    return null;
  }
  const closing = /^---[ \t]*(?:\r?\n|$)/gm;
  closing.lastIndex = opening[0].length;
  const end = closing.exec(content);
  const bodyTo = end?.index ?? content.length;
  const doc = parseDocument(content.slice(opening[0].length, bodyTo), { keepSourceTokens: true, uniqueKeys: true });
  const error = end ? doc.errors.map((issue) => issue.message).join("\n") : "Frontmatter has no closing --- delimiter.";
  return { from: 0, to: end ? end.index + end[0].length : content.length, bodyFrom: opening[0].length, bodyTo, doc, error: error || void 0 };
}
function propertyObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function frontmatterValue(header) {
  if (header.error) {
    throw new Error(header.error);
  }
  if (header.doc.contents !== null && !isMap(header.doc.contents)) {
    throw new Error("Frontmatter must be a mapping of property names to values.");
  }
  const value = header.doc.toJS({ maxAliasCount: 50 });
  if (value === null) {
    return {};
  }
  if (!propertyObject(value)) {
    throw new Error("Frontmatter must be a mapping of property names to values.");
  }
  return value;
}
function isEscaped(content, offset) {
  let slashes = 0;
  while (offset > 0 && content[--offset] === "\\") {
    slashes++;
  }
  return slashes % 2 === 1;
}
function mergeRanges(ranges) {
  const result = [];
  for (const range of ranges.sort((left, right) => left.from - right.from || left.to - right.to)) {
    const last = result.at(-1);
    if (last && range.from <= last.to) {
      last.to = Math.max(last.to, range.to);
    } else {
      result.push({ ...range });
    }
  }
  return result;
}
function overlaps(ranges, from, to = from + 1) {
  let low = 0;
  let high = ranges.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (ranges[middle].to <= from) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low < ranges.length && ranges[low].from < to;
}
function validTag(tag2) {
  return /^[\p{L}\p{N}_/-]+$/u.test(tag2) && /[\p{L}_-]/u.test(tag2);
}
function externalLink(link) {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(link);
}
function markdownTarget(value) {
  return value.replace(/^<([\s\S]*)>$/, "$1").replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, "$1").replace(/&(?:amp|quot|apos|lt|gt);|&#(?:x[\da-f]+|\d+);/gi, (entity) => {
    const named = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">" };
    if (Object.hasOwn(named, entity.toLowerCase())) {
      return named[entity.toLowerCase()];
    }
    const number = entity.slice(2, -1);
    const code2 = number[0].toLowerCase() === "x" ? Number.parseInt(number.slice(1), 16) : Number.parseInt(number, 10);
    return code2 > 0 && code2 <= 1114111 ? String.fromCodePoint(code2) : "\uFFFD";
  });
}
function wikiTarget(value) {
  for (let index = 0; index < value.length; index++) {
    if (value[index] === "|" && !isEscaped(value, index)) {
      return { target: value.slice(0, index), alias: value.slice(index + 1).replace(/\\([|\\])/g, "$1") };
    }
  }
  return { target: value };
}
var MAX_INLINE_FOOTNOTE_SOURCE = 65536;
function inlineFootnoteBlock(name) {
  return name === "Paragraph" || name === "TableCell" || /^(?:ATX|Setext)Heading[1-6]$/.test(name);
}
function merged(ranges) {
  const result = [];
  for (const range of [...ranges].sort((a, b) => a.from - b.from || b.to - a.to)) {
    const previous = result.at(-1);
    if (previous && range.from <= previous.to) {
      previous.to = Math.max(previous.to, range.to);
    } else {
      result.push({ ...range });
    }
  }
  return result;
}
function scanInlineFootnotes(text2, literalRanges, openerRanges = [], blockRanges, barrierRanges = []) {
  if (!text2.includes("^[")) {
    return [];
  }
  if (!blockRanges) {
    const blocks2 = [];
    markdownLanguage.parser.parse(markdownParseSource(text2)).iterate({ enter(node) {
      if (inlineFootnoteBlock(node.name)) {
        blocks2.push({ from: node.from, to: node.to });
      }
    } });
    blockRanges = blocks2;
  }
  const blocks = [...blockRanges].sort((a, b) => a.from - b.from || a.to - b.to);
  const barriers = merged(barrierRanges), literal = merged([...literalRanges, ...barriers]), protectedOpeners = merged(openerRanges), result = [];
  const brackets = [], linkLabels = [];
  let ignored = 0, protectedIndex = 0, block = 0, barrier = 0, start = -1, end = 0, bracketEnd = 0, depth = 0;
  let multiline = false, bracketMultiline = false, nested = false, discarded = false;
  for (let index = 0; index < text2.length; index++) {
    while (block < blocks.length && blocks[block].to <= index) {
      block++;
    }
    while (barrier < barriers.length && barriers[barrier].to <= index) {
      barrier++;
    }
    if (start >= 0 && index >= end) {
      start = -1;
      brackets.length = 0;
    }
    if (index >= bracketEnd) {
      brackets.length = 0;
    }
    if (start >= 0 && index - start >= MAX_INLINE_FOOTNOTE_SOURCE) {
      discarded = true;
    }
    while (ignored < literal.length && literal[ignored].to <= index) {
      ignored++;
    }
    while (protectedIndex < protectedOpeners.length && protectedOpeners[protectedIndex].to <= index) {
      protectedIndex++;
    }
    const range = literal[ignored];
    if (range && range.from <= index) {
      if (start >= 0 && range.to > end) {
        start = -1;
        brackets.length = 0;
      }
      index = range.to - 1;
      continue;
    }
    const protectedRange = protectedOpeners[protectedIndex];
    if (start < 0 && protectedRange && protectedRange.from <= index) {
      index = protectedRange.to - 1;
      continue;
    }
    const character2 = text2[index];
    if (character2 === "\r" || character2 === "\n") {
      if (!multiline || character2 === "\r" && text2[index + 1] !== "\n") {
        start = -1;
      }
      if (!bracketMultiline || character2 === "\r" && text2[index + 1] !== "\n") {
        brackets.length = 0;
      }
      continue;
    }
    if (character2 === "\\") {
      if (text2[index + 1] !== "\r" && text2[index + 1] !== "\n") {
        index++;
      }
      continue;
    }
    if (start < 0) {
      if (character2 === "^" && text2[index + 1] === "[") {
        start = index;
        depth = 1;
        nested = false;
        discarded = false;
        multiline = blocks[block]?.from <= index;
        end = multiline ? blocks[block].to : text2.length;
        if (barriers[barrier]?.from > index) {
          end = Math.min(end, barriers[barrier].from);
        }
        index++;
      } else if (character2 === "[") {
        bracketMultiline = blocks[block]?.from <= index;
        bracketEnd = bracketMultiline ? blocks[block].to : text2.length;
        brackets.push(index);
      } else if (character2 === "]") {
        const from = brackets.pop();
        if (from !== void 0 && (text2[index + 1] === "(" || text2[index + 1] === "[")) {
          linkLabels.push({ from, to: index + 1 });
        }
      }
      continue;
    }
    if (character2 === "^" && text2[index + 1] === "[") {
      nested = true;
    }
    if (character2 === "[") {
      depth++;
    } else if (character2 === "]" && --depth === 0) {
      if (!discarded && !nested && index + 1 - start <= MAX_INLINE_FOOTNOTE_SOURCE) {
        const content = text2.slice(start + 2, index);
        if (content.trim()) {
          result.push({ from: start, to: index + 1, content });
        }
      }
      start = -1;
    }
  }
  const labels = merged(linkLabels);
  let label = 0;
  return result.filter((note) => {
    while (label < labels.length && labels[label].to <= note.from) {
      label++;
    }
    return !labels[label] || labels[label].from > note.from;
  });
}
function readFootnotes(content, position, excluded) {
  const result = [];
  const definitions = /^[ \t]{0,3}\[\^([^\]\r\n]+)\]:[ \t]*(.*)\r?$/gm;
  for (const match of content.matchAll(definitions)) {
    if (overlaps(excluded, match.index) || isEscaped(content, match.index)) {
      continue;
    }
    let end = match.index + match[0].replace(/\r$/, "").length;
    let cursor = content.indexOf("\n", end);
    const body = [match[2].replace(/\r$/, "")];
    while (cursor >= 0 && cursor < content.length - 1) {
      const nextLine = cursor + 1;
      const nextEnd = content.indexOf("\n", nextLine);
      const text2 = content.slice(nextLine, nextEnd < 0 ? content.length : nextEnd).replace(/\r$/, "");
      if (/^(?: {4}|\t)/.test(text2)) {
        body.push(text2.replace(/^(?: {4}|\t)/, ""));
        end = nextLine + text2.length;
        cursor = nextEnd;
      } else if (!text2.trim() && nextEnd >= 0 && /^(?: {4}|\t)/.test(content.slice(nextEnd + 1))) {
        body.push("");
        cursor = nextEnd;
      } else {
        break;
      }
    }
    const labelFrom = match.index + match[0].indexOf("[^");
    result.push({ id: match[1], content: body.join("\n"), position: position(match.index, end), labelPosition: position(labelFrom, labelFrom + match[1].length + 3) });
  }
  return result;
}
function parseMarkdown(content) {
  const position = sourcePositions(content);
  const cache = { headings: [], links: [], embeds: [], tags: [], blocks: /* @__PURE__ */ Object.create(null), frontmatterLinks: [], footnotes: [], footnoteRefs: [], sections: [], listItems: [], ignored: [], literal: [], math: [], errors: [] };
  const topLevelSections = [];
  const header = frontmatter(content);
  const excluded = header ? [{ from: header.from, to: header.to }] : [];
  for (const comment of content.matchAll(/<!--[\s\S]*?(?:-->|$)/g)) {
    excluded.push({ from: comment.index, to: comment.index + comment[0].length });
  }
  if (header) {
    cache.frontmatterPosition = position(header.from, header.to);
    try {
      cache.frontmatter = frontmatterValue(header);
    } catch (error) {
      cache.errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  const source = markdownParseSource(header ? content.slice(0, header.to).replace(/[^\r\n]/g, " ") + content.slice(header.to) : content);
  const tree = markdownLanguage.parser.parse(source);
  const tableSource = source.includes("|") ? source.replace(/^[ \t|:-]+$/gm, (line) => {
    let end = line.length;
    while (end > 0 && (line[end - 1] === " " || line[end - 1] === "	")) {
      end--;
    }
    return end < line.length && line[end - 1] === "|" && line.includes("-") ? line.slice(0, end - 1) + " " + line.slice(end) : line;
  }) : source;
  const tableTree = tableSource === source ? tree : markdownLanguage.parser.parse(tableSource);
  const tables = [];
  tableTree.iterate({ enter(node) {
    if (node.name === "Table" && node.node.parent?.name === "Document") {
      tables.push({ from: node.from, to: node.to });
      return false;
    }
  } });
  const code2 = [];
  tree.iterate({
    enter(node) {
      if (["FencedCode", "CodeBlock", "InlineCode", "HTMLBlock", "HTMLTag", "CommentBlock"].includes(node.name)) {
        code2.push({ from: node.from, to: node.to });
        return false;
      }
    }
  });
  const initial = mergeRanges([...excluded, ...code2.filter((range) => !/^[ \t]/.test(content.slice(range.from, range.to)))]);
  cache.footnotes = readFootnotes(content, position, initial);
  for (const range of code2) {
    const lineStart = content.lastIndexOf("\n", range.from - 1) + 1;
    const indentation = content.slice(lineStart, range.from);
    const continuation = /^(?: {4}|\t)$/.test(indentation) && cache.footnotes.some((note) => note.position.start.offset < range.from && note.position.end.offset >= range.to - 1);
    if (!continuation) {
      excluded.push(range);
    }
  }
  cache.literal = mergeRanges(excluded);
  const wikiAtoms = [];
  for (const match of content.matchAll(/(!?)\[\[([^\]\r\n]+)\]\]/g)) {
    if (isEscaped(content, match.index) || overlaps(cache.literal, match.index, match.index + match[0].length)) {
      continue;
    }
    const { target, alias } = wikiTarget(match[2]);
    if (target.trim() && !externalLink(target)) {
      wikiAtoms.push({ match, target, alias });
    }
  }
  const atomRanges = wikiAtoms.map(({ match }) => ({ from: match.index, to: match.index + match[0].length }));
  cache.math = scanMath(content, cache.literal, atomRanges).map((span) => ({ from: span.from, to: span.to }));
  cache.ignored = mergeRanges([...excluded, ...cache.math]);
  const definitions = /* @__PURE__ */ new Map();
  const labelKey = (value) => value.replace(/^\[|\]$/g, "").trim().replace(/\s+/g, " ").toLowerCase();
  tree.iterate({
    enter(node) {
      if (node.name === "LinkReference" && !overlaps(cache.ignored, node.from) && !/^[ \t]*\[\^/.test(content.slice(node.from, node.to))) {
        const label = node.node.getChild("LinkLabel");
        const url = node.node.getChild("URL");
        if (label && url) {
          definitions.set(labelKey(content.slice(label.from, label.to)), { link: markdownTarget(content.slice(url.from, url.to)), range: { from: url.from, to: url.to } });
        }
      }
    }
  });
  const wikiRanges = [];
  for (const { match, target, alias } of wikiAtoms) {
    const index = match.index;
    if (overlaps(cache.ignored, index, index + match[0].length)) {
      continue;
    }
    const from = index + match[1].length + 2;
    const entry = {
      kind: "wiki",
      link: target.trim(),
      original: match[0],
      displayText: alias,
      position: position(index, index + match[0].length),
      targetPosition: position(from, from + target.length)
    };
    (match[1] ? cache.embeds : cache.links).push(entry);
    wikiRanges.push({ from: index, to: index + match[0].length });
  }
  const wikiIgnored = mergeRanges(wikiRanges);
  tree.iterate({
    enter(node) {
      if (["FencedCode", "CodeBlock"].includes(node.name) && node.from >= (header?.to ?? 0)) {
        const section = { type: "code", position: position(node.from, node.to) };
        cache.sections.push(section);
        if (node.node.parent?.name === "Document") {
          topLevelSections.push(section);
        }
      }
      if (overlaps(cache.ignored, node.from)) {
        return;
      }
      const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(node.name);
      if (heading) {
        const text2 = content.slice(node.from, node.to).replace(/\r$/, "");
        const value = node.name.startsWith("ATX") ? text2.replace(/^#{1,6}[ \t]*/, "").replace(/[ \t]+#+[ \t]*$/, "").trim() : text2.replace(/\r?\n {0,3}[=-]+[ \t]*$/, "").replace(/\r?\n/g, " ").trim();
        cache.headings.push({ heading: value, level: Number(heading[1]), position: position(node.from, node.to) });
      }
      if (["Paragraph", "FencedCode", "CodeBlock", "Blockquote", "BulletList", "OrderedList"].includes(node.name) || heading) {
        const section = { type: heading ? "heading" : node.name === "Paragraph" ? "paragraph" : node.name.endsWith("Code") || node.name === "CodeBlock" ? "code" : node.name.toLowerCase(), position: position(node.from, node.to) };
        cache.sections.push(section);
        if (node.node.parent?.name === "Document") {
          topLevelSections.push(section);
        }
      }
      if (node.name === "ListItem") {
        const task = /^[*+-][ \t]+\[([ xX])\]/.exec(content.slice(node.from, node.to));
        let parent = node.node.parent;
        while (parent && parent.name !== "ListItem") {
          parent = parent.parent;
        }
        cache.listItems.push({ position: position(node.from, node.to), parent: parent?.from ?? -1, task: task?.[1] });
      }
      if (node.name !== "Link" && node.name !== "Image") {
        return;
      }
      if (overlaps(wikiIgnored, node.from, node.to)) {
        return;
      }
      const raw = content.slice(node.from, node.to);
      if (/^\[\^/.test(raw)) {
        return;
      }
      const url = node.node.getChild("URL");
      let link;
      let range;
      let kind = "markdown";
      if (url) {
        link = markdownTarget(content.slice(url.from, url.to));
        range = { from: url.from, to: url.to };
      } else {
        const label = node.node.getChild("LinkLabel");
        const target = label ? content.slice(label.from, label.to) : /^\[([^\]]+)\]/.exec(raw)?.[1];
        const definition = target === void 0 ? void 0 : definitions.get(labelKey(target));
        if (definition) {
          link = definition.link;
          range = definition.range;
          kind = "reference";
        }
      }
      if (!link || !range || externalLink(link)) {
        return;
      }
      if (content[range.from] === "<" && content[range.to - 1] === ">") {
        range = { from: range.from + 1, to: range.to - 1 };
      }
      const entry = {
        kind,
        link,
        original: raw,
        displayText: /^!?\[([^\]]*)\]/.exec(raw)?.[1],
        position: position(node.from, node.to),
        targetPosition: position(range.from, range.to)
      };
      (node.name === "Image" ? cache.embeds : cache.links).push(entry);
    }
  });
  const ordinaryTables = tables.filter((table) => !overlaps(cache.ignored, table.from) && !cache.footnotes.some((note) => note.position.start.offset < table.to && note.position.end.offset > table.from));
  if (ordinaryTables.length) {
    const tableParagraph = (section) => {
      if (section.type !== "paragraph") {
        return false;
      }
      let low = 0, high = ordinaryTables.length;
      while (low < high) {
        const middle = low + high >> 1;
        if (ordinaryTables[middle].from <= section.position.start.offset) {
          low = middle + 1;
        } else {
          high = middle;
        }
      }
      return low > 0 && ordinaryTables[low - 1].to >= section.position.end.offset;
    };
    cache.sections = cache.sections.filter((section) => !tableParagraph(section));
    for (let index = topLevelSections.length - 1; index >= 0; index--) {
      if (tableParagraph(topLevelSections[index])) {
        topLevelSections.splice(index, 1);
      }
    }
    for (const table of ordinaryTables) {
      const section = { type: "table", position: position(table.from, table.to) };
      cache.sections.push(section);
      topLevelSections.push(section);
    }
    cache.sections.sort((left, right) => left.position.start.offset - right.position.start.offset);
    topLevelSections.sort((left, right) => left.position.start.offset - right.position.start.offset);
  }
  for (const match of content.matchAll(/#[\p{L}\p{N}_/-]+/gu)) {
    const previous = Array.from(content.slice(Math.max(0, match.index - 2), match.index)).at(-1) ?? "";
    if (validTag(match[0].slice(1)) && !/[\p{L}\p{N}_/#(]/u.test(previous) && !isEscaped(content, match.index) && !overlaps(cache.ignored, match.index, match.index + match[0].length)) {
      const inLink = [...cache.links, ...cache.embeds].some((link) => match.index >= link.position.start.offset && match.index < link.position.end.offset);
      if (!inLink) {
        cache.tags.push({ tag: match[0], position: position(match.index, match.index + match[0].length) });
      }
    }
  }
  for (const match of content.matchAll(/(?:^|[ \t])\^([A-Za-z0-9-]+)[ \t]*\r?$/gm)) {
    const from = match.index + match[0].indexOf("^");
    if (overlaps(cache.ignored, from) || isEscaped(content, from)) {
      continue;
    }
    const lineStart = content.lastIndexOf("\n", from - 1) + 1;
    const ownLine = !content.slice(lineStart, from).trim();
    const section = ownLine ? topLevelSections.filter((entry) => entry.position.end.offset <= lineStart).at(-1) : cache.sections.filter((entry) => entry.position.start.offset <= from && entry.position.end.offset >= from).at(-1);
    const start = section?.position.start.offset ?? lineStart;
    const end = section?.position.end.offset ?? from;
    cache.blocks[match[1]] = { id: match[1], position: position(start, end), idPosition: position(from, from + match[1].length + 1) };
  }
  for (const match of content.matchAll(/\[\^([^\]\r\n]+)\]/g)) {
    if (!isEscaped(content, match.index) && !overlaps(cache.ignored, match.index, match.index + match[0].length) && !cache.footnotes.some((note) => note.labelPosition.start.offset === match.index)) {
      cache.footnoteRefs.push({ id: match[1], position: position(match.index, match.index + match[0].length) });
    }
  }
  const inlineLiterals = [...cache.ignored, ...cache.footnotes.map((note) => ({ from: note.position.start.offset, to: note.position.end.offset }))];
  const inlineOpeners = [...wikiRanges];
  const inlineBlocks = [];
  tree.iterate({ enter(node) {
    if (inlineFootnoteBlock(node.name)) {
      inlineBlocks.push({ from: node.from, to: node.to });
    }
    if (["URL", "Autolink", "LinkReference"].includes(node.name)) {
      inlineLiterals.push({ from: node.from, to: node.to });
    }
    if (["Link", "Image"].includes(node.name)) {
      inlineOpeners.push({ from: node.from, to: node.to });
    }
  } });
  const inlineCommentLiterals = mergeRanges(inlineLiterals);
  let inlineComment = -1;
  for (const marker of content.matchAll(/%%/g)) {
    if (isEscaped(content, marker.index) || overlaps(inlineCommentLiterals, marker.index, marker.index + 2)) {
      continue;
    }
    if (inlineComment < 0) {
      inlineComment = marker.index;
    } else {
      inlineLiterals.push({ from: inlineComment, to: marker.index + 2 });
      inlineComment = -1;
    }
  }
  if (inlineComment >= 0) {
    inlineLiterals.push({ from: inlineComment, to: content.length });
  }
  const reservedFootnotes = /* @__PURE__ */ new Set([...cache.footnotes.map((note) => note.id), ...cache.footnoteRefs.map((note) => note.id)]);
  for (const inline2 of scanInlineFootnotes(
    content,
    inlineLiterals,
    inlineOpeners,
    inlineBlocks,
    cache.footnotes.map((note) => ({ from: note.position.start.offset, to: note.position.end.offset }))
  )) {
    const prefix = "inline:" + inline2.from;
    let id = prefix;
    for (let index = 1; reservedFootnotes.has(id); index++) {
      id = prefix + ":" + index;
    }
    reservedFootnotes.add(id);
    const span = position(inline2.from, inline2.to);
    cache.footnotes.push({ id, content: inline2.content, position: span, labelPosition: span, inline: true });
  }
  cache.footnotes.sort((a, b) => a.position.start.offset - b.position.start.offset);
  if (header && cache.frontmatter) {
    const visited = /* @__PURE__ */ new WeakSet();
    const collect = (value, path) => {
      if (value !== null && typeof value === "object") {
        if (visited.has(value)) {
          return;
        }
        visited.add(value);
      }
      if (typeof value === "string") {
        const node = header.doc.getIn(path, true);
        const range = isScalar(node) ? node.range : void 0;
        const from = header.bodyFrom + (range?.[0] ?? 0);
        const to = header.bodyFrom + (range?.[1] ?? header.bodyTo - header.bodyFrom);
        for (const match of value.matchAll(/\[\[([^\]\r\n]+)\]\]/g)) {
          const { target, alias } = wikiTarget(match[1]);
          if (!target.trim() || externalLink(target)) {
            continue;
          }
          const found = content.indexOf(match[0], from);
          const exact = found >= from && found + match[0].length <= to;
          cache.frontmatterLinks.push({
            kind: "frontmatter",
            link: target.trim(),
            original: match[0],
            displayText: alias,
            propertyPath: path,
            position: exact ? position(found, found + match[0].length) : position(from, to)
          });
        }
      } else if (Array.isArray(value)) {
        value.forEach((entry, index) => collect(entry, [...path, index]));
      } else if (propertyObject(value)) {
        Object.entries(value).forEach(([key, entry]) => collect(entry, [...path, key]));
      }
    };
    Object.entries(cache.frontmatter).forEach(([key, value]) => collect(value, [key]));
  }
  cache.links.sort((left, right) => left.position.start.offset - right.position.start.offset);
  cache.embeds.sort((left, right) => left.position.start.offset - right.position.start.offset);
  return cache;
}

// client/editor-language.ts
import { markdown, markdownLanguage as markdownLanguage3 } from "@codemirror/lang-markdown";
import { NodeProp, parseMixed as parseMixed2 } from "@lezer/common";

// client/code-highlighting.ts
import { highlightTree, tagHighlighter, tags } from "@lezer/highlight";
import { cssLanguage } from "@codemirror/lang-css";
import { htmlLanguage } from "@codemirror/lang-html";
import { javascriptLanguage, jsxLanguage, tsxLanguage, typescriptLanguage } from "@codemirror/lang-javascript";
import { markdownLanguage as markdownLanguage2 } from "@codemirror/lang-markdown";
import { StreamLanguage } from "@codemirror/language";
import { c, cpp, csharp, dart, java, kotlin, objectiveC, scala } from "@codemirror/legacy-modes/mode/clike";
import { clojure } from "@codemirror/legacy-modes/mode/clojure";
import { cmake } from "@codemirror/legacy-modes/mode/cmake";
import { diff } from "@codemirror/legacy-modes/mode/diff";
import { dockerFile } from "@codemirror/legacy-modes/mode/dockerfile";
import { erlang } from "@codemirror/legacy-modes/mode/erlang";
import { go } from "@codemirror/legacy-modes/mode/go";
import { haskell } from "@codemirror/legacy-modes/mode/haskell";
import { julia } from "@codemirror/legacy-modes/mode/julia";
import { groovy } from "@codemirror/legacy-modes/mode/groovy";
import { pascal } from "@codemirror/legacy-modes/mode/pascal";
import { vb } from "@codemirror/legacy-modes/mode/vb";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { nginx } from "@codemirror/legacy-modes/mode/nginx";
import { perl } from "@codemirror/legacy-modes/mode/perl";
import { properties } from "@codemirror/legacy-modes/mode/properties";
import { python } from "@codemirror/legacy-modes/mode/python";
import { r } from "@codemirror/legacy-modes/mode/r";
import { ruby } from "@codemirror/legacy-modes/mode/ruby";
import { rust } from "@codemirror/legacy-modes/mode/rust";
import { shell } from "@codemirror/legacy-modes/mode/shell";
import { powerShell } from "@codemirror/legacy-modes/mode/powershell";
import { standardSQL } from "@codemirror/legacy-modes/mode/sql";
import { swift } from "@codemirror/legacy-modes/mode/swift";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { xml } from "@codemirror/legacy-modes/mode/xml";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
var MAX_CODE_HIGHLIGHT_CHARACTERS = 65536;
var MAX_CODE_HIGHLIGHT_VIEW_CHARACTERS = 262144;
var MAX_CODE_HIGHLIGHT_BLOCKS = 64;
var languages = /* @__PURE__ */ new Map();
function findLanguage(info) {
  return languages.get(info.trim().split(/\s+/)[0].toLowerCase());
}
function codeLanguageParser(info) {
  return findLanguage(info)?.parser ?? null;
}
function register(name, parser, aliases2) {
  for (const alias of [name, ...aliases2]) {
    languages.set(alias, { name, parser });
  }
}
register("javascript", javascriptLanguage.parser, ["js", "mjs", "cjs"]);
register("typescript", typescriptLanguage.parser, ["ts", "mts", "cts"]);
register("jsx", jsxLanguage.parser, []);
register("tsx", tsxLanguage.parser, []);
register("json", javascriptLanguage.parser.configure({ top: "SingleExpression" }), ["jsonc"]);
register("html", htmlLanguage.parser, ["htm"]);
register("css", cssLanguage.parser, []);
register("markdown", markdownLanguage2.parser, ["md"]);
register("c", StreamLanguage.define(c).parser, ["h"]);
register("cpp", StreamLanguage.define(cpp).parser, ["c++", "cc", "cxx", "hpp", "hxx"]);
register("csharp", StreamLanguage.define(csharp).parser, ["cs", "c#"]);
register("java", StreamLanguage.define(java).parser, []);
register("python", StreamLanguage.define(python).parser, ["py", "python3"]);
register("rust", StreamLanguage.define(rust).parser, ["rs"]);
register("shell", StreamLanguage.define(shell).parser, ["sh", "bash"]);
register("powershell", StreamLanguage.define(powerShell).parser, ["ps1", "pwsh"]);
register("yaml", StreamLanguage.define(yaml).parser, ["yml"]);
register("sql", StreamLanguage.define(standardSQL).parser, []);
register("go", StreamLanguage.define(go).parser, ["golang"]);
register("kotlin", StreamLanguage.define(kotlin).parser, ["kt", "kts"]);
register("swift", StreamLanguage.define(swift).parser, []);
register("ruby", StreamLanguage.define(ruby).parser, ["rb"]);
register("lua", StreamLanguage.define(lua).parser, []);
register("dockerfile", StreamLanguage.define(dockerFile).parser, ["docker"]);
register("ini", StreamLanguage.define({ ...properties, tokenTable: { quote: tags.string } }).parser, ["properties"]);
register("toml", StreamLanguage.define(toml).parser, []);
register("diff", StreamLanguage.define(diff).parser, ["patch"]);
register("xml", StreamLanguage.define(xml).parser, ["rss", "atom"]);
register("dart", StreamLanguage.define(dart).parser, []);
register("clojure", StreamLanguage.define(clojure).parser, ["clj", "cljs", "cljc", "edn"]);
register("haskell", StreamLanguage.define(haskell).parser, ["hs"]);
register("r", StreamLanguage.define(r).parser, ["rscript"]);
register("perl", StreamLanguage.define(perl).parser, ["pl", "pm"]);
register("erlang", StreamLanguage.define(erlang).parser, ["erl"]);
register("scala", StreamLanguage.define(scala).parser, []);
register("cmake", StreamLanguage.define(cmake).parser, []);
register("nginx", StreamLanguage.define(nginx).parser, []);
register("objectivec", StreamLanguage.define(objectiveC).parser, ["objective-c", "objc"]);
register("julia", StreamLanguage.define(julia).parser, ["jl"]);
register("groovy", StreamLanguage.define(groovy).parser, ["gvy"]);
register("pascal", StreamLanguage.define(pascal).parser, ["pas"]);
register("vb", StreamLanguage.define(vb).parser, ["vbnet", "visualbasic"]);
var highlighter = tagHighlighter([
  { tag: tags.comment, class: "token comment" },
  { tag: tags.keyword, class: "token keyword" },
  { tag: tags.string, class: "token string" },
  { tag: tags.number, class: "token number" },
  { tag: tags.bool, class: "token boolean" },
  { tag: [tags.null, tags.atom], class: "token constant" },
  { tag: tags.regexp, class: "token regex" },
  { tag: tags.escape, class: "token entity" },
  { tag: tags.typeName, class: "token class-name" },
  { tag: tags.tagName, class: "token tag" },
  { tag: tags.attributeName, class: "token attr-name" },
  { tag: tags.attributeValue, class: "token attr-value" },
  { tag: tags.propertyName, class: "token property" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: "token function" },
  { tag: tags.variableName, class: "token variable" },
  { tag: tags.operator, class: "token operator" },
  { tag: tags.punctuation, class: "token punctuation" },
  { tag: tags.meta, class: "token meta" },
  { tag: tags.heading, class: "token heading" },
  { tag: tags.link, class: "token url" },
  { tag: tags.strong, class: "token bold" },
  { tag: tags.emphasis, class: "token italic" },
  { tag: tags.strikethrough, class: "token strikethrough" },
  // Retain diff semantics while using the existing theme's green/red colors.
  { tag: tags.inserted, class: "token inserted string" },
  { tag: tags.deleted, class: "token deleted tag" },
  { tag: tags.invalid, class: "token error" }
]);
function codeHighlightBudget() {
  return { characters: MAX_CODE_HIGHLIGHT_VIEW_CHARACTERS, blocks: MAX_CODE_HIGHLIGHT_BLOCKS };
}

// client/editor-frontmatter.ts
import { StreamLanguage as StreamLanguage2, foldNodeProp } from "@codemirror/language";
import { yaml as yaml2 } from "@codemirror/legacy-modes/mode/yaml";
import { parseMixed } from "@lezer/common";
import { tags as tags2 } from "@lezer/highlight";
var yamlLanguage = StreamLanguage2.define(yaml2);
var markdownFrontmatter = {
  defineNodes: [
    { name: "Frontmatter", block: true },
    "FrontmatterBody",
    { name: "FrontmatterMark", style: tags2.processingInstruction }
  ],
  parseBlock: [{
    name: "Frontmatter",
    before: "HorizontalRule",
    parse(context2, line) {
      if (context2.lineStart !== 0 || context2.depth !== 1 || !/^\uFEFF?---[ \t]*\r?$/.test(line.text)) {
        return false;
      }
      const start = context2.lineStart, openingEnd = line.text.length, bom = line.text.startsWith("\uFEFF");
      const children = [context2.elt("FrontmatterMark", start, openingEnd)];
      if (!context2.nextLine()) {
        context2.addElement(context2.elt(bom ? "Paragraph" : "HorizontalRule", start, openingEnd));
        return true;
      }
      const bodyFrom = context2.lineStart;
      let bodyTo = openingEnd, end = openingEnd;
      do {
        end = context2.lineStart + line.text.length;
        if (/^---[ \t]*\r?$/.test(line.text)) {
          bodyTo = context2.lineStart - 1;
          if (bodyTo > bodyFrom) {
            children.push(context2.elt("FrontmatterBody", bodyFrom, bodyTo));
          }
          children.push(context2.elt("FrontmatterMark", context2.lineStart, end));
          context2.nextLine();
          context2.addElement(context2.elt("Frontmatter", start, end, children));
          return true;
        }
        bodyTo = end;
      } while (context2.nextLine());
      if (bodyTo > bodyFrom) {
        children.push(context2.elt("FrontmatterBody", bodyFrom, bodyTo));
      }
      context2.addElement(context2.elt("Frontmatter", start, end, children));
      return true;
    }
  }],
  props: [foldNodeProp.add({
    Frontmatter(node) {
      const marks2 = node.getChildren("FrontmatterMark"), from = marks2[0]?.to ?? node.from, to = marks2[1]?.from ?? node.to;
      return to > from ? { from, to } : null;
    }
  })],
  wrap: parseMixed((node) => node.name === "FrontmatterBody" && node.to - node.from <= MAX_CODE_HIGHLIGHT_CHARACTERS ? { parser: yamlLanguage.parser } : null)
};

// client/editor-language.ts
var fencedLanguages = {
  wrap(inner, input2, fragments, ranges) {
    const budget = codeHighlightBudget();
    return parseMixed2((node, source) => {
      if (node.name !== "FencedCode") {
        return null;
      }
      const info = node.node.getChild("CodeInfo"), text2 = node.node.getChildren("CodeText");
      const parser = info ? codeLanguageParser(source.read(info.from, info.to)) : null;
      const characters = text2.reduce((length, part) => length + part.to - part.from, 0);
      if (!parser || !characters || characters > MAX_CODE_HIGHLIGHT_CHARACTERS || characters > budget.characters || budget.blocks <= 0) {
        return null;
      }
      budget.characters -= characters;
      budget.blocks--;
      return { parser, overlay: (child) => child.name === "CodeText", bracketed: true };
    })(inner, input2, fragments, ranges);
  }
};
var tokenClassNodeProp = new NodeProp();
var markdownSupport = markdown({
  base: markdownLanguage3,
  addKeymap: false,
  extensions: [markdownFrontmatter, fencedLanguages, {
    props: [tokenClassNodeProp.add({
      Link: "link",
      Autolink: "link",
      URL: "url",
      LinkMark: "formatting-link"
    })]
  }]
});

// client/live-preview.ts
import { Facet, StateEffect as StateEffect3, StateField as StateField4, Transaction as Transaction3 } from "@codemirror/state";
import { syntaxTree as syntaxTree2 } from "@codemirror/language";
import { markdownLanguage as markdownLanguage7 } from "@codemirror/lang-markdown";
import { isolateHistory as isolateHistory6 } from "@codemirror/commands";
import { Decoration as Decoration2, EditorView as EditorView7, ViewPlugin, WidgetType } from "@codemirror/view";

// client/math.ts
import DOMPurify2 from "dompurify";
import katex from "katex";

// client/reading.ts
init_contracts();
init_dom();
import DOMPurify6 from "dompurify";
import { Marked, Renderer } from "marked";

// client/vault.ts
init_contracts();

// client/events.ts
init_dom();

// client/adapter-storage.ts
init_contracts();

// client/binary.ts
var MAX_BINARY_BYTES = 16 * 1024 * 1024;
function decodeBinary(value) {
  if (typeof value !== "string" || value.length > Math.ceil(MAX_BINARY_BYTES / 3) * 4 || value.length % 4 !== 0) {
    throw new Error("Binary content must be valid Base64 within 16 MiB.");
  }
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  if (/[^A-Za-z0-9+/]/.test(value.slice(0, value.length - padding))) {
    throw new Error("Binary content must be valid Base64.");
  }
  const raw = atob(value);
  if (raw.length > MAX_BINARY_BYTES || btoa(raw) !== value) {
    throw new Error("Invalid or oversized Base64 binary content.");
  }
  return Uint8Array.from(raw, (character2) => character2.charCodeAt(0));
}

// client/adapter-text.ts
init_contracts();
init_dom();

// client/vault.ts
init_contracts();

// client/adapter-operations.ts
init_contracts();

// client/adapter-native.ts
init_contracts();

// client/vault-resources.ts
init_contracts();

// client/vault.ts
init_contracts();
init_dom();

// client/editor-defaults.ts
var EDITOR_DEFAULT_PREFERENCES = Object.freeze({
  defaultViewMode: "source",
  livePreview: true,
  autoConvertHtml: true
});

// client/trash-recovery-model.ts
var TRASH_ITEM_LIMITS = Object.freeze({ roots: 500, listed: 4096, selection: 20, files: 4096, entries: 16384, bytes: 512 * 1024 * 1024, previewBytes: 1024 * 1024, copyBytes: MAX_BINARY_BYTES });

// client/vault.ts
var configurationDefaults = Object.freeze({
  ...EDITOR_DEFAULT_PREFERENCES,
  newFileLocation: "root",
  newFileFolderPath: "/",
  openBehavior: "",
  newLinkFormat: "shortest",
  useMarkdownLinks: false,
  alwaysUpdateLinks: false,
  attachmentFolderPath: "/",
  showUnsupportedFiles: false,
  promptDelete: true,
  deleteUnlinkedAttachments: "ask",
  trashOption: "system",
  userIgnoreFilters: null,
  uriCallbacks: false
});
var TAbstractFile = class {
  constructor(vault, path) {
    this.vault = vault;
    this.path = path;
    this.name = path.split("/").at(-1) ?? "";
  }
  vault;
  path;
  parent = null;
  name;
};
var TFile = class extends TAbstractFile {
  basename;
  extension;
  stat;
  constructor(vault, file) {
    super(vault, file.path);
    this.basename = file.basename;
    this.extension = file.extension;
    this.stat = file.stat;
  }
};

// client/property-note-drag.ts
var PROPERTY_NOTE_DRAG = "application/x-slopsidian-property-note-drag";
var drags = /* @__PURE__ */ new WeakMap();
var safe = (current2) => {
  try {
    return current2() === true;
  } catch {
    return false;
  }
};
var editorEmbeds = /* @__PURE__ */ new Set(["bmp", "png", "jpg", "jpeg", "gif", "svg", "webp", "avif", "mp3", "wav", "m4a", "3gp", "flac", "ogg", "oga", "opus", "mp4", "webm", "ogv", "mov", "mkv", "pdf", "base", "canvas"]);
function propertyNoteDragAvailable(app, transfer) {
  const drag = drags.get(app);
  if (!drag || !transfer || !Array.from(transfer.types).includes(PROPERTY_NOTE_DRAG) || !safe(drag.current)) {
    return false;
  }
  try {
    const token = transfer.getData(PROPERTY_NOTE_DRAG);
    return !token || token === drag.token;
  } catch {
    return true;
  }
}
function consumePropertyNoteDrag(app, transfer, sourcePath, embeds = true) {
  const drag = drags.get(app);
  if (!drag || !safe(drag.current) || !Array.from(transfer.types).includes(PROPERTY_NOTE_DRAG) || transfer.getData(PROPERTY_NOTE_DRAG) !== drag.token) {
    return null;
  }
  const vault = app.vault, root = vault.rootPath, adapter = vault.adapter, file = vault.getFileByPath(sourcePath), formatter = app.fileManager.generateMarkdownLink;
  if (!(file instanceof TFile) || vault.readOnly || app.changingVault) {
    return null;
  }
  const preferences = [vault.getConfig("useMarkdownLinks"), vault.getConfig("newLinkFormat")];
  const formatted = () => drag.items.map((item) => {
    const text2 = "file" in item ? (embeds && editorEmbeds.has(item.extension) ? "!" : "") + formatter.call(app.fileManager, item.file, sourcePath, item.subpath, item.alias) : "url" in item ? item.url : item.linktext;
    if (typeof text2 !== "string") {
      throw new Error("The dragged link formatter did not produce text.");
    }
    return text2;
  });
  const values = Object.freeze(formatted());
  if (values.length > 1e3 || values.reduce((length, value) => length + value.length, 0) > 2e6) {
    return null;
  }
  const current2 = () => safe(() => drag.leaseCurrent() && app.vault === vault && vault.adapter === adapter && vault.rootPath === root && !app.changingVault && !vault.readOnly && file.path === sourcePath && vault.getFileByPath(sourcePath) === file && app.fileManager.generateMarkdownLink === formatter && Object.is(vault.getConfig("useMarkdownLinks"), preferences[0]) && Object.is(vault.getConfig("newLinkFormat"), preferences[1]) && JSON.stringify(formatted()) === JSON.stringify(values));
  if (!current2()) {
    return null;
  }
  drag.retire();
  return Object.freeze({ values, current: current2 });
}

// client/reading.ts
init_icons();

// client/callout-styles.ts
init_icons();

// client/media-policy.ts
var SCAN_CHUNK = 1 << 20;
var pdfLimits = { minZoom: 0.25, maxZoom: 5, maxPages: 1e4, maxCanvasPixels: 16 * 1024 * 1024, maxCanvasSide: 8192, maxImagePixels: 64 * 1024 * 1024 };

// client/footnotes-pane-model.ts
init_contracts();

// client/mermaid-policy.ts
import { parseDocument as parseDocument2 } from "yaml";
var MAX_MERMAID_CHARS = 32768;
var MAX_MERMAID_SVG_CHARS = 4 * 1024 * 1024;
function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  return value;
}
function yaml3(source) {
  const doc = parseDocument2(source, { uniqueKeys: true });
  if (doc.errors.length) {
    throw new Error("Invalid Mermaid configuration: " + doc.errors[0].message);
  }
  return doc.toJS({ maxAliasCount: 10 });
}
function options(value) {
  const data = object(value, "Mermaid configuration"), result = {};
  const allowed = { theme: ["default", "dark", "neutral", "forest", "base"], look: ["classic", "handDrawn", "neo"], layout: ["dagre", "elk"] };
  for (const [key, value2] of Object.entries(data)) {
    if (!Object.hasOwn(allowed, key)) {
      throw new Error(`Mermaid option '${key}' is not supported. Use theme, look or layout; custom scripts, HTML and renderer settings are disabled.`);
    }
    if (typeof value2 !== "string" || !allowed[key].includes(value2)) {
      throw new Error(`Invalid Mermaid ${key} option.`);
    }
    Object.assign(result, { [key]: value2 });
  }
  return result;
}
function prepareMermaid(source) {
  if (typeof source !== "string" || !source.trim()) {
    throw new Error("The Mermaid block is empty.");
  }
  if (source.length > MAX_MERMAID_CHARS) {
    throw new Error("Mermaid diagrams are limited to 32,768 characters per block.");
  }
  if (source.includes("\0")) {
    throw new Error("A Mermaid block cannot contain null characters.");
  }
  let text2 = source.replace(/^\ufeff/, "").replace(/\r\n|\r/g, "\n"), title;
  let config = {};
  if (/^\s*---[ \t]*\n/.test(text2)) {
    const opening = /^\s*---[ \t]*\n/.exec(text2);
    const closing = /^---[ \t]*(?:\n|$)/gm;
    closing.lastIndex = opening[0].length;
    const end = closing.exec(text2);
    if (!end) {
      throw new Error("Mermaid frontmatter has no closing --- delimiter.");
    }
    const data = object(yaml3(text2.slice(opening[0].length, end.index)), "Mermaid frontmatter");
    for (const key of Object.keys(data)) {
      if (!["title", "config"].includes(key)) {
        throw new Error(`Mermaid frontmatter field '${key}' is not supported.`);
      }
    }
    if (data.title !== void 0) {
      if (typeof data.title !== "string" || data.title.length > 300) {
        throw new Error("Mermaid title must be text up to 300 characters.");
      }
      title = data.title;
    }
    if (data.config !== void 0) {
      config = options(data.config);
    }
    text2 = text2.slice(end.index + end[0].length);
  }
  let directives = 0;
  text2 = text2.replace(/%%\s*\{([\s\S]*?)\}\s*%%/g, (_match, body) => {
    if (++directives > 4) {
      throw new Error("Use at most four Mermaid initialization directives.");
    }
    const directive = object(yaml3("{" + body + "}"), "Mermaid directive");
    const keys = Object.keys(directive);
    if (keys.length !== 1 || !["init", "initialize"].includes(keys[0])) {
      throw new Error("Only Mermaid init/initialize display directives are supported.");
    }
    config = { ...config, ...options(directive[keys[0]]) };
    return "";
  });
  if (/%%\s*\{/.test(text2)) {
    throw new Error("The Mermaid initialization directive is not closed.");
  }
  if (!text2.trim()) {
    throw new Error("The Mermaid block has no diagram definition.");
  }
  return { text: text2, title, options: config };
}

// client/mermaid-renderer.ts
import DOMPurify4 from "dompurify";
var aborted = () => new DOMException("Diagram rendering was cancelled.", "AbortError");
var MermaidRenderer = class {
  session = null;
  queue = [];
  current = null;
  pumping = false;
  render(source) {
    prepareMermaid(source);
    if (this.queue.length >= 64) {
      throw new Error("Too many diagrams are waiting to render. Close some diagram views and try again.");
    }
    let job;
    const promise = new Promise((resolve, reject) => {
      job = { id: "mermaid-" + crypto.randomUUID().replaceAll("-", ""), source, theme: document.body.classList.contains("theme-light") ? "default" : "dark", cancelled: false, resolve, reject };
    });
    this.queue.push(job);
    void this.pump();
    return { promise, cancel: () => {
      job.cancelled = true;
      job.reject(aborted());
      if (this.current === job) {
        this.destroy(aborted());
      }
    } };
  }
  async pump() {
    if (this.pumping) {
      return;
    }
    this.pumping = true;
    try {
      while (this.queue.length) {
        const job = this.queue.shift();
        if (job.cancelled) {
          continue;
        }
        this.current = job;
        try {
          const session2 = this.session ?? this.create();
          const port = await session2.ready;
          if (job.cancelled || session2 !== this.session) {
            throw aborted();
          }
          const result = await new Promise((resolve, reject) => {
            const timer = setTimeout(() => this.destroy(new Error("Diagram rendering timed out. Simplify the diagram and try again.")), 15e3);
            session2.pending = { id: job.id, resolve, reject, timer };
            port.postMessage({ type: "render", id: job.id, source: job.source, theme: job.theme });
          });
          if (!job.cancelled) {
            job.resolve(result);
          }
        } catch (error) {
          job.reject(error instanceof Error ? error : new Error(String(error)));
        } finally {
          this.current = null;
        }
      }
    } finally {
      this.pumping = false;
      this.destroy(aborted());
    }
  }
  create() {
    const frame = document.createElement("iframe");
    frame.className = "mermaid-render-sandbox";
    frame.dataset.mermaidSandbox = "";
    frame.title = "Diagram renderer";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.referrerPolicy = "no-referrer";
    frame.src = new URL("mermaid-frame.html", document.baseURI).href;
    let resolveReady, rejectReady;
    const ready = new Promise((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    const session2 = { frame, port: null, ready, rejectReady, pending: null, timer: setTimeout(() => this.destroy(new Error("The local Mermaid renderer could not load. Reload the application and try again.")), 15e3) };
    this.session = session2;
    frame.onload = () => {
      if (this.session !== session2) {
        return;
      }
      frame.onload = null;
      const channel = new MessageChannel();
      session2.port = channel.port1;
      channel.port1.onmessage = (event) => {
        if (this.session !== session2) {
          return;
        }
        const data = event.data;
        if (data?.type === "ready") {
          clearTimeout(session2.timer);
          resolveReady(channel.port1);
          return;
        }
        const pending = session2.pending;
        if (!pending || data?.type !== "result" || data.id !== pending.id) {
          return;
        }
        clearTimeout(pending.timer);
        session2.pending = null;
        if (typeof data.error === "string") {
          pending.reject(new Error(data.error.slice(0, 2e3)));
        } else if (typeof data.svg === "string" && data.svg.length <= MAX_MERMAID_SVG_CHARS && typeof data.diagramType === "string") {
          pending.resolve({ svg: data.svg, diagramType: data.diagramType.slice(0, 100) });
        } else {
          pending.reject(new Error("The diagram renderer returned invalid output."));
        }
      };
      channel.port1.start();
      frame.contentWindow?.postMessage({ type: "slopsidian-mermaid-connect" }, "*", [channel.port2]);
    };
    document.body.append(frame);
    return session2;
  }
  destroy(reason) {
    const session2 = this.session;
    if (!session2) {
      return;
    }
    this.session = null;
    clearTimeout(session2.timer);
    session2.rejectReady(reason);
    if (session2.pending) {
      clearTimeout(session2.pending.timer);
      session2.pending.reject(reason);
    }
    session2.port?.close();
    session2.frame.onload = null;
    session2.frame.remove();
  }
};
var renderer = new MermaidRenderer();

// client/note-embed.ts
init_plugin();

// client/base-embed.ts
init_contracts();
init_plugin();

// client/bases-model.ts
import { isMap as isMap2, isScalar as isScalar2, parseDocument as parseDocument3, visit as visit2 } from "yaml";

// client/bases-expression.ts
import moment3 from "moment";

// client/bases-duration.ts
import moment2 from "moment";

// client/bases-call-signatures.ts
var required = (...types) => ({ types });
var optional = (...types) => ({ types, optional: true });
var variadic = (...types) => ({ types, variadic: true });
var dataValue = { types: ["Any"], nullable: false };
var signatures = (definitions) => new Map(Object.entries(definitions).map(([name, parameters]) => [name.toLowerCase(), { name, parameters }]));
var globals = signatures({
  now: [],
  today: [],
  random: [],
  date: [required("String", "Date")],
  duration: [required("String")],
  number: [dataValue],
  list: [dataValue],
  min: [variadic("Number")],
  max: [variadic("Number")],
  link: [required("String", "File"), optional("Any")],
  if: [required("Boolean"), required("Any"), optional("Any")],
  file: [required("String", "Link", "File")],
  image: [required("String", "File", "Link", "URL")],
  icon: [required("String")],
  html: [required("String")],
  escapeHTML: [required("String")]
});
var common = signatures({ toString: [], isTruthy: [], isType: [required("String")] });
var methods = /* @__PURE__ */ new Map([
  ["Null", signatures({ isEmpty: [] })],
  ["Tag", signatures({ matches: [required("String")] })],
  ["RegExp", signatures({ matches: [required("String")] })],
  ["Link", signatures({ linksTo: [required("File")], asFile: [] })],
  ["String", signatures({
    startsWith: [required("String")],
    endsWith: [required("String")],
    trim: [],
    title: [],
    isEmpty: [],
    replace: [required("String", "RegExp"), required("String")],
    reverse: [],
    lower: [],
    split: [required("String"), optional("Number")],
    contains: [required("String")],
    containsAny: [variadic("String")],
    containsAll: [variadic("String")],
    slice: [required("Number"), optional("Number")],
    repeat: [required("Number")]
  })],
  ["Number", signatures({ round: [optional("Number")], ceil: [], floor: [], abs: [], toFixed: [required("Number")], isEmpty: [] })],
  ["List", signatures({
    isEmpty: [],
    earliest: [],
    latest: [],
    median: [],
    mean: [],
    max: [],
    min: [],
    sum: [],
    stddev: [],
    join: [required("String")],
    reverse: [],
    flat: [],
    unique: [],
    contains: [required("Any")],
    containsAny: [variadic("Any")],
    containsAll: [variadic("Any")],
    slice: [required("Number"), optional("Number")],
    sort: [],
    map: [required("Any")],
    filter: [required("Boolean")],
    reduce: [required("Any"), required("Any")]
  })],
  ["Object", signatures({ isEmpty: [], keys: [], values: [], map: [required("Any")], filter: [required("Boolean")] })],
  ["Date", signatures({ format: [required("String")], date: [], time: [], relative: [], isEmpty: [] })],
  ["File", signatures({ asLink: [optional("Any")], hasLink: [required("File", "Link", "String")], inFolder: [required("String")], hasTag: [variadic("String")], hasProperty: [required("String")] })]
]);

// client/bases-expression.ts
var collectionCollator = new Intl.Collator(void 0, { usage: "sort", sensitivity: "base", numeric: true });

// client/bases-summaries.ts
var universal = /* @__PURE__ */ new Map([
  ["Empty", 'values.filter(value.isType("null")).length'],
  ["Filled", 'values.filter(!value.isType("null")).length'],
  ["Unique", "values.unique().length"]
]);
var numeric = /* @__PURE__ */ new Map([
  ["Average", "values.mean().round(2)"],
  ["Min", "values.min()"],
  ["Max", "values.max()"],
  ["Sum", "values.sum().round(2)"],
  ["Range", "values.max() - values.min()"],
  ["Median", "values.median()"],
  ["Stddev", "values.stddev().round(2)"]
]);
var dates = /* @__PURE__ */ new Map([
  ["Earliest", "values.earliest()"],
  ["Latest", "values.latest()"],
  ["Range", "values.latest() - values.earliest()"]
]);
var booleans = /* @__PURE__ */ new Map([
  ["Checked", "values.filter(value == true).length"],
  ["Unchecked", "values.filter(value == false).length"]
]);
var builtinSummaryNames = /* @__PURE__ */ new Set([...universal.keys(), ...numeric.keys(), ...dates.keys(), ...booleans.keys()]);

// client/bases-cards.ts
var MAX_BASE_CARD_IMAGE_BYTES = 4 * 1024 * 1024;
var MAX_BASE_CARD_PAGE_IMAGE_BYTES = 16 * 1024 * 1024;

// client/bases-table.ts
var baseTableRowHeights = Object.freeze({ "": 30, medium: 60, tall: 120, extra: 240 });

// client/property-types.ts
init_contracts();
import moment4 from "moment";

// client/bases-rich-render.ts
init_contracts();
init_icons();
init_plugin();
import DOMPurify5 from "dompurify";

// client/webviewer-bridge.ts
init_contracts();

// client/bases-embed-authoring.ts
import { EditorView as EditorView4 } from "@codemirror/view";
import { isAlias as isAlias5, isMap as isMap13, isNode as isNode6, isScalar as isScalar14, parseDocument as parseDocument10, visit as visit6 } from "yaml";

// client/properties-lexemes.ts
import { isMap as isMap3, isScalar as isScalar3, parseDocument as parseDocument4 } from "yaml";

// client/workspace.ts
import { Transaction } from "@codemirror/state";
import { isolateHistory as isolateHistory3 } from "@codemirror/commands";

// client/native-file-actions.ts
init_contracts();
init_menu();
init_realm();

// client/workspace.ts
init_contracts();
init_dom();
import { EditorView as EditorView3 } from "@codemirror/view";

// client/persistent-draft-model.ts
var MAX_RECORD_BYTES = 8 * 1024 * 1024;
var MAX_TOTAL_BYTES = 64 * 1024 * 1024;
var K = new Uint32Array([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
function sha256Bytes(data) {
  const h = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225]);
  const length = data.length, padded = new Uint8Array(length + 9 + 63 >> 6 << 6);
  padded.set(data);
  padded[length] = 128;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(length / 536870912));
  view.setUint32(padded.length - 4, length << 3 >>> 0);
  const w = new Uint32Array(64);
  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4);
    }
    for (let i = 16; i < 64; i++) {
      const a2 = w[i - 15], b2 = w[i - 2];
      w[i] = w[i - 16] + ((a2 >>> 7 | a2 << 25) ^ (a2 >>> 18 | a2 << 14) ^ a2 >>> 3) + w[i - 7] + ((b2 >>> 17 | b2 << 15) ^ (b2 >>> 19 | b2 << 13) ^ b2 >>> 10) >>> 0;
    }
    let [a, b, c2, d, e, f, g, i0] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = i0 + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + w[i] >>> 0;
      const t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c2 ^ b & c2) >>> 0;
      i0 = g;
      g = f;
      f = e;
      e = d + t1 >>> 0;
      d = c2;
      c2 = b;
      b = a;
      a = t1 + t2 >>> 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c2;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += i0;
  }
  return Array.from(h, (value) => value.toString(16).padStart(8, "0")).join("");
}
var encoder = new TextEncoder();

// client/ui.ts
init_dom();
init_realm();
init_icons();
import moment5 from "moment";

// client/notice-layout.ts
var layouts = /* @__PURE__ */ new WeakMap();
var shelfClass = "mod-has-notice-shelf";
var element2 = (node) => node.nodeType === 1;
var NoticeLayout = class {
  constructor(doc) {
    this.doc = doc;
    this.body = doc.body;
    this.win = doc.defaultView;
    this.container = doc.querySelector(".notice-container") ?? doc.createElement("div");
    this.container.classList.add("notice-container");
    this.container.setAttribute("aria-live", "polite");
    if (!this.container.isConnected) {
      this.body.appendChild(this.container);
    }
    const Observer = this.win?.MutationObserver;
    this.observer = Observer ? new Observer((records2) => {
      let changed = false;
      for (const record of records2) {
        if (record.type === "attributes" && element2(record.target) && record.target.tagName === "DIALOG") {
          const dialog = record.target;
          if (dialog.open && record.oldValue === null && !this.container.contains(dialog)) {
            this.promote(dialog);
          }
          changed = true;
        } else if (record.type === "childList" && [...record.addedNodes, ...record.removedNodes].some((node) => element2(node) && node !== this.container && (node.matches("dialog,.modal-container") || Boolean(node.querySelector("dialog,.modal-container"))))) {
          changed = true;
        }
      }
      if (changed) {
        this.sync();
      }
    }) : null;
    this.observer?.observe(this.body, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["open"] });
    this.doc.addEventListener("beforetoggle", this.onBeforeToggle, true);
    this.doc.addEventListener("close", this.onDialogClose, true);
    this.win?.addEventListener("pagehide", this.dispose, { once: true });
  }
  doc;
  body;
  win;
  observer;
  dialogs = [];
  surface = null;
  addedClass = false;
  active = true;
  container;
  isCurrent() {
    return this.active && this.doc.body === this.body && this.body.isConnected && this.doc.defaultView === this.win && !this.win?.closed;
  }
  onBeforeToggle = (event) => {
    const target = event.target;
    if (target && element2(target) && target.tagName === "DIALOG" && event.newState === "closed" && !this.container.contains(target)) {
      this.sync(target);
    }
  };
  onDialogClose = () => {
    this.sync();
  };
  dispose = () => {
    if (!this.active) {
      return;
    }
    this.active = false;
    this.observer?.disconnect();
    this.doc.removeEventListener("beforetoggle", this.onBeforeToggle, true);
    this.doc.removeEventListener("close", this.onDialogClose, true);
    this.win?.removeEventListener("pagehide", this.dispose);
    this.clearSurface();
    this.dialogs.length = 0;
  };
  promote(dialog) {
    const index = this.dialogs.indexOf(dialog);
    if (index >= 0) {
      this.dialogs.splice(index, 1);
    }
    this.dialogs.push(dialog);
  }
  clearSurface() {
    if (this.addedClass) {
      this.surface?.classList.remove(shelfClass);
    }
    this.surface = null;
    this.addedClass = false;
  }
  findSurface(excluded) {
    const live = [...this.doc.querySelectorAll("dialog[open]")].filter((dialog) => dialog !== excluded && dialog.isConnected && !this.container.contains(dialog));
    for (let index = this.dialogs.length - 1; index >= 0; index--) {
      if (!live.includes(this.dialogs[index])) {
        this.dialogs.splice(index, 1);
      }
    }
    for (const dialog of live) {
      if (!this.dialogs.includes(dialog)) {
        this.dialogs.push(dialog);
      }
    }
    const focused = this.doc.activeElement?.closest("dialog[open]");
    if (focused && live.includes(focused) && !this.container.contains(this.doc.activeElement)) {
      this.promote(focused);
    }
    const native = this.dialogs.at(-1);
    const modals = [...this.doc.querySelectorAll(".modal-container > .modal")].filter((modal) => modal !== excluded && modal.isConnected && !this.container.contains(modal) && (native ? native.contains(modal) : !modal.closest("dialog")));
    return modals.at(-1) ?? (native !== excluded ? native : null) ?? null;
  }
  sync(excluded) {
    if (!this.isCurrent()) {
      this.dispose();
      return;
    }
    const next = this.container.childElementCount ? this.findSurface(excluded) : null;
    if (next !== this.surface) {
      this.clearSurface();
      this.surface = next;
      if (next) {
        this.addedClass = !next.classList.contains(shelfClass);
        next.classList.add(shelfClass);
      }
    }
    const parent = next ?? this.body;
    if (this.container.parentElement !== parent) {
      if (typeof parent.moveBefore === "function" && parent.isConnected && this.container.isConnected && parent.ownerDocument === this.container.ownerDocument) {
        parent.moveBefore(this.container, null);
      } else {
        parent.appendChild(this.container);
      }
    }
    this.container.dataset.noticePlacement = next ? "dialog" : "window";
  }
  mount(node) {
    this.container.appendChild(node);
    this.sync();
    let released = false;
    return () => {
      if (!released) {
        released = true;
        node.remove();
        this.sync();
      }
    };
  }
};
function mountNotice(document2, node) {
  if (!document2.body?.isConnected || !document2.defaultView || document2.defaultView.closed) {
    return () => node.remove();
  }
  let layout = layouts.get(document2);
  if (!layout?.isCurrent()) {
    layout = new NoticeLayout(document2);
    layouts.set(document2, layout);
  }
  return layout.mount(node);
}

// client/settings.ts
init_dom();

// client/hotkeys.ts
init_dom();

// client/ui.ts
var Notice = class {
  noticeEl;
  messageEl;
  hostWin;
  release;
  timer = null;
  constructor(message, timeout = 5e3) {
    const doc = activeDoc();
    this.hostWin = doc.defaultView;
    this.noticeEl = doc.createElement("div");
    this.messageEl = this.noticeEl;
    this.noticeEl.className = "notice";
    this.setMessage(message);
    this.release = mountNotice(doc, this.noticeEl);
    this.timer = timeout > 0 && this.hostWin && !this.hostWin.closed ? this.hostWin.setTimeout(() => this.hide(), timeout) : null;
  }
  setMessage(message) {
    this.messageEl.replaceChildren(message);
    return this;
  }
  hide() {
    if (this.timer !== null) {
      if (this.hostWin && !this.hostWin.closed) {
        this.hostWin.clearTimeout(this.timer);
      }
      this.timer = null;
    }
    this.release();
  }
};

// client/fold-state-storage.ts
var FOLD_STATE_KEY = "fold-state-v1";
var MAX_FOLD_SOURCE = 1048576;
var MAX_FOLD_RECORDS = 128;
var MAX_FOLD_STORAGE_BYTES = 2097152;
var channels = /* @__PURE__ */ new Set(["editor", "reading-headings", "reading-lists", "reading-callouts"]);
var pathValid = (path) => typeof path === "string" && path.length > 0 && path.length <= 2048 && !/[\\\u0000-\u001f:]/.test(path) && !path.startsWith("/") && path.split("/").every((part) => Boolean(part) && part !== "." && part !== "..");
var byteLength = (value) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
function foldSourceHash(source) {
  if (source.length > MAX_FOLD_SOURCE) {
    return null;
  }
  const bytes = new Uint8Array(source.length * 2);
  for (let index = 0; index < source.length; index++) {
    const unit = source.charCodeAt(index);
    bytes[index * 2] = unit & 255;
    bytes[index * 2 + 1] = unit >>> 8;
  }
  return sha256Bytes(bytes);
}
function payload(value, channel, length) {
  if (!Array.isArray(value) || value.length > (channel === "editor" ? 512 : 2048)) {
    return null;
  }
  if (channel !== "editor") {
    if (value.some((line) => !Number.isSafeInteger(line) || line < 0 || line > length) || new Set(value).size !== value.length) {
      return null;
    }
    return [...value];
  }
  const seen = /* @__PURE__ */ new Set(), ranges = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || !Number.isSafeInteger(item.from) || !Number.isSafeInteger(item.to) || item.from < 0 || item.to <= item.from || item.to > length || seen.has(`${item.from}:${item.to}`)) {
      return null;
    }
    seen.add(`${item.from}:${item.to}`);
    ranges.push({ from: item.from, to: item.to });
  }
  return ranges;
}
function catalog(value) {
  if (!value || typeof value !== "object" || !("version" in value) || value.version !== 1 || !("records" in value) || !Array.isArray(value.records) || value.records.length > MAX_FOLD_RECORDS || byteLength(value) > MAX_FOLD_STORAGE_BYTES) {
    return [];
  }
  const records2 = [], seen = /* @__PURE__ */ new Set();
  for (const item of value.records) {
    if (!item || typeof item !== "object" || !channels.has(item.channel) || !pathValid(item.path) || typeof item.source !== "string" || !/^[a-f0-9]{64}$/.test(item.source) || !Number.isSafeInteger(item.length) || item.length < 0 || item.length > MAX_FOLD_SOURCE) {
      return [];
    }
    const values = payload(item.value, item.channel, item.length), key = `${item.channel}\0${item.path}`;
    if (values === null || seen.has(key)) {
      return [];
    }
    seen.add(key);
    records2.push({ channel: item.channel, path: item.path, source: item.source, length: item.length, value: values });
  }
  return records2;
}
function createFoldStatePort(backend, channel) {
  const root = backend.root();
  let previousSource = null, previousHash = null, reported = false;
  const selected = () => Boolean(root && root === backend.root());
  const current2 = () => selected() && !backend.busy();
  const hash = (source) => {
    if (source !== previousSource) {
      previousSource = source;
      previousHash = foldSourceHash(source);
    }
    return previousHash;
  };
  const failed = (error) => {
    if (!reported) {
      reported = true;
      try {
        backend.onError?.(error);
      } catch {
      }
    }
  };
  return {
    load(path, source) {
      if (!selected() || !pathValid(path) || source.length > MAX_FOLD_SOURCE) {
        return null;
      }
      try {
        const sourceHash = hash(source), entry = catalog(backend.load()).find((item) => item.channel === channel && item.path === path);
        return entry && sourceHash && entry.source === sourceHash && entry.length === source.length ? payload(entry.value, channel, source.length) : null;
      } catch (error) {
        failed(error);
        return null;
      }
    },
    save(path, source, value) {
      if (!current2() || !pathValid(path) || source.length > MAX_FOLD_SOURCE) {
        return false;
      }
      const values = payload(value, channel, source.length);
      if (values === null) {
        return false;
      }
      try {
        const sourceHash = hash(source);
        if (!sourceHash) {
          return false;
        }
        const records2 = catalog(backend.load()).filter((item) => item.channel !== channel || item.path !== path);
        records2.push({ channel, path, source: sourceHash, length: source.length, value: values });
        while (records2.length > MAX_FOLD_RECORDS || byteLength({ version: 1, records: records2 }) > MAX_FOLD_STORAGE_BYTES) {
          records2.shift();
        }
        if (!current2()) {
          return false;
        }
        backend.save({ version: 1, records: records2 });
        return true;
      } catch (error) {
        failed(error);
        return false;
      }
    }
  };
}
function appBackend(app) {
  return {
    root: () => app.vault.rootPath,
    busy: () => app.changingVault,
    load: () => app.loadLocalStorage(FOLD_STATE_KEY),
    save: (value) => app.saveLocalStorage(FOLD_STATE_KEY, value),
    onError: () => {
      new Notice("Fold preferences could not be remembered. Folding is still available; note text is unchanged.");
    }
  };
}
function foldStatePort(app, channel) {
  return createFoldStatePort(appBackend(app), channel);
}

// client/property-presentation.ts
var choices = [
  { type: "checkbox", name: "Checkbox", icon: "lucide-check-square" },
  { type: "date", name: "Date", icon: "lucide-calendar" },
  { type: "datetime", name: "Date & time", icon: "lucide-clock" },
  { type: "multitext", name: "List", icon: "lucide-list" },
  { type: "number", name: "Number", icon: "lucide-binary" },
  { type: "text", name: "Text", icon: "lucide-text" }
];
var reserved = {
  aliases: { type: "aliases", name: "Aliases", icon: "lucide-forward" },
  tags: { type: "tags", name: "Tags", icon: "lucide-tags" },
  cssclasses: choices[3]
};
var compare = new Intl.Collator(void 0, { usage: "sort", sensitivity: "base", numeric: true }).compare;

// client/workspace.ts
init_icons();

// client/views.ts
init_contracts();
init_dom();
init_icons();
init_plugin();

// client/workspace.ts
init_menu();

// client/editor-formatting-menu.ts
import { EditorState as EditorState3 } from "@codemirror/state";

// client/editor-formatting.ts
import { EditorSelection, EditorState as EditorState2, Text } from "@codemirror/state";
import { isolateHistory } from "@codemirror/commands";
import { syntaxTree } from "@codemirror/language";
var marks = { bold: "**", italic: "*", strikethrough: "~~", highlight: "==", code: "`", math: "$", comment: "%%" };
var nodes = { bold: "StrongEmphasis", italic: "Emphasis", strikethrough: "Strikethrough", code: "InlineCode" };
var listPrefix = /^([>\s]*)(([*+-] |(\d+)([.)] ))(?:\[(.)\] )?)?/;
var headingPrefix = /^([>\s]*)(#{1,6} )?(.*)/;
var inline = (action) => Object.hasOwn(marks, action);
var text = (value) => Text.of(value.split("\n"));
var blockActions = /* @__PURE__ */ new Set(["bullet-list", "numbered-list", "checklist", "blockquote", "internal-link", "external-link", "code-block", "math-block", "callout", "horizontal-rule"]);
function markedSpan(state, range, action) {
  const mark = marks[action], source = state.doc.toString();
  const enclosed = (from, to) => to - from >= mark.length * 2 && source.slice(from, from + mark.length) === mark && source.slice(to - mark.length, to) === mark;
  if (range.empty && range.from >= mark.length && source.slice(range.from - mark.length, range.from) === mark && source.slice(range.to, range.to + mark.length) === mark) {
    let escapes = 0;
    while (range.from - mark.length - escapes - 1 >= 0 && source[range.from - mark.length - escapes - 1] === "\\") {
      escapes++;
    }
    if (escapes % 2 === 0) {
      return { from: range.from - mark.length, to: range.to + mark.length, size: mark.length };
    }
  }
  const type = nodes[action];
  if (type) {
    for (let node = syntaxTree(state).resolveInner(range.from, 1); node; node = node.parent) {
      if (node.name !== type || node.from > range.from || node.to < range.to) {
        continue;
      }
      const size = action === "code" ? /^`+/.exec(source.slice(node.from, node.to))?.[0].length ?? 1 : mark.length;
      if (source.slice(node.to - size, node.to) === mark[0].repeat(size)) {
        return { from: node.from, to: node.to, size };
      }
    }
  }
  if (!type && !range.empty && enclosed(range.from, range.to)) {
    return { from: range.from, to: range.to, size: mark.length };
  }
  if (!type && source.slice(range.from - mark.length, range.from) === mark && source.slice(range.to, range.to + mark.length) === mark) {
    return { from: range.from - mark.length, to: range.to + mark.length, size: mark.length };
  }
  if (!type && state.doc.lineAt(range.from).number === state.doc.lineAt(range.to).number) {
    for (let node = syntaxTree(state).resolveInner(range.from, 1); node; node = node.parent) {
      if (node.name === "InlineCode" || node.name === "FencedCode" || node.name === "CodeBlock") {
        return null;
      }
    }
    const line = state.doc.lineAt(range.from), positions = [];
    for (let at = line.from; at <= line.to - mark.length; at++) {
      if (!source.startsWith(mark, at) || source[at - 1] === mark[0] || source[at + mark.length] === mark[0]) {
        continue;
      }
      let escapes = 0;
      while (at - escapes - 1 >= line.from && source[at - escapes - 1] === "\\") {
        escapes++;
      }
      if (escapes % 2 === 0) {
        positions.push(at);
        at += mark.length - 1;
      }
    }
    for (let n = 0; n + 1 < positions.length; n += 2) {
      const from = positions[n], to = positions[n + 1] + mark.length;
      if (from + mark.length <= range.from && to - mark.length >= range.to) {
        return { from, to, size: mark.length };
      }
    }
  }
  return null;
}
function markdownFormatChecked(state, action) {
  if (inline(action)) {
    return state.selection.ranges.every((range) => Boolean(markedSpan(state, range, action)));
  }
  if (action.startsWith("heading-")) {
    const level = Number(action.slice(8));
    return selectedLines(state).every((number) => (headingPrefix.exec(state.doc.line(number).text)?.[2]?.trim().length ?? 0) === level);
  }
  return false;
}
function selectedLines(state) {
  const lines = /* @__PURE__ */ new Set();
  for (const range of state.selection.ranges) {
    for (let n = state.doc.lineAt(range.from).number; n <= state.doc.lineAt(range.to).number; n++) {
      lines.add(n);
    }
  }
  return [...lines].sort((a, b) => a - b);
}
function inlineTransaction(state, action) {
  const edits = [];
  const spec = state.changeByRange((range) => {
    if (inline(action)) {
      const span = markedSpan(state, range, action);
      if (span) {
        edits.push(span);
        const content = state.doc.sliceString(span.from + span.size, span.to - span.size);
        const padding = action === "code" && content.startsWith(" ") && content.endsWith(" ") && /[^ ]/.test(content) ? 1 : 0;
        const width = span.size + padding;
        const from2 = Math.max(span.from, range.from - width), to2 = Math.max(from2, Math.min(span.to - width * 2, range.to - width));
        return {
          changes: [{ from: span.from, to: span.from + width }, { from: span.to - width, to: span.to }],
          range: EditorSelection.range(range.anchor <= range.head ? from2 : to2, range.anchor <= range.head ? to2 : from2)
        };
      }
    }
    let from = range.from, to = range.to;
    if (inline(action) && range.empty) {
      const word2 = state.wordAt(from);
      if (word2) {
        from = word2.from;
        to = word2.to;
      }
    }
    const value = state.doc.sliceString(from, to), backwards = range.anchor > range.head;
    let prefix, suffix;
    if (action === "internal-link") {
      prefix = "[[";
      suffix = "]]";
    } else if (action === "external-link") {
      prefix = "[";
      suffix = "]()";
    } else {
      prefix = suffix = marks[action];
      if (action === "code") {
        const max = Math.max(0, ...[...value.matchAll(/`+/g)].map((match) => match[0].length));
        prefix = suffix = "`".repeat(max + 1);
        if (value.startsWith("`") || value.endsWith("`") || value.startsWith(" ") && value.endsWith(" ") && /[^ ]/.test(value)) {
          prefix += " ";
          suffix = " " + suffix;
        }
      }
    }
    edits.push({ from, to });
    const caret = action === "external-link" ? from + (range.empty ? 1 : value.length + 3) : from + prefix.length + value.length;
    const anchor = inline(action) && !range.empty ? from + prefix.length : caret;
    const head = inline(action) && !range.empty ? from + prefix.length + value.length : caret;
    return { changes: { from, to, insert: text(prefix + value + suffix) }, range: EditorSelection.range(backwards ? head : anchor, backwards ? anchor : head) };
  });
  edits.sort((a, b) => a.from - b.from || a.to - b.to);
  if (edits.some((edit, index) => index > 0 && (edit.from < edits[index - 1].to || edit.from === edits[index - 1].from))) {
    throw new Error("These formatting selections share the same Markdown span. Use one selection for that span.");
  }
  return spec;
}
function lineTransaction(state, action) {
  const numbers = selectedLines(state), lines = numbers.map((number) => state.doc.line(number));
  const selected = action === "blockquote" ? lines : lines.filter((line) => numbers.length === 1 || line.text.trim());
  const parsed = selected.map((line) => ({ line, match: listPrefix.exec(line.text) }));
  const addList = action === "bullet-list" ? parsed.some(({ match: m }) => !m[3] || m[4] || m[6]) : parsed.some(({ match: m }) => !m[4]);
  const checklistState = parsed.some(({ match: m }) => !m[6]) ? 1 : parsed.some(({ match: m }) => m[6] === " ") ? 2 : 3;
  const quoteLength = (value) => {
    const m = /^\s{0,3}>(\s*)/.exec(value);
    if (!m) {
      return 0;
    }
    const prefix = m[0].length - m[1].length;
    let spaces = m[1];
    while (spaces.startsWith("    ")) {
      spaces = spaces.slice(4);
    }
    return prefix + (spaces.startsWith(" ") ? 1 : 0);
  };
  const addQuote = lines.some((line) => !quoteLength(line.text));
  const changes = [];
  for (const { line, match: m } of parsed) {
    let from = line.from, to = line.from, insert = "";
    if (action.startsWith("heading-")) {
      const heading = headingPrefix.exec(line.text), level = Number(action.slice(8));
      from += heading[1].length;
      to = line.from + line.text.length - heading[3].length;
      insert = level ? "#".repeat(level) + " " : "";
    } else if (action === "blockquote") {
      const length = quoteLength(line.text);
      if (addQuote && length) {
        continue;
      }
      to += addQuote ? 0 : length;
      insert = addQuote ? "> " : "";
    } else {
      to += m[0].length;
      const bullet = m[3] || "- ";
      insert = action === "checklist" ? m[1] + bullet + (checklistState === 1 && m[6] ? `[${m[6]}] ` : checklistState === 2 ? "[x] " : "[ ] ") : m[1] + (addList ? action === "bullet-list" ? "- " : "1. " : "");
    }
    if (state.doc.sliceString(from, to) !== insert) {
      changes.push({ from, to, insert: text(insert) });
    }
  }
  const range = state.selection.main, first = changes[0];
  return { changes, ...state.selection.ranges.length === 1 && range.empty && first && state.doc.lineAt(first.from).number === state.doc.lineAt(range.from).number && state.doc.lineAt(range.from).from === range.from ? { selection: { anchor: range.from + Math.max(0, first.insert.length - (first.to - first.from)) } } : {} };
}
function blockTransaction(state, action) {
  if (action === "horizontal-rule") {
    return state.changeByRange((range) => {
      const insert = "\n".repeat(range.from > state.doc.lineAt(range.from).from ? 2 : 1) + "---\n";
      return { changes: { from: range.from, to: range.to, insert: text(insert) }, range: EditorSelection.cursor(range.from + insert.length) };
    });
  }
  if (action === "callout") {
    const range = state.selection.main, start = state.doc.lineAt(range.from), end = state.doc.lineAt(range.to);
    const changes2 = [];
    let noteLine;
    if (!range.empty || start.text.slice(0, range.from - start.from).trim()) {
      const before = start.number > 1 && Boolean(state.doc.line(start.number - 1).text);
      changes2.push({ from: start.from, insert: text((before ? "\n" : "") + "> [!NOTE]\n> ") });
      for (let n = start.number + 1; n <= end.number; n++) {
        changes2.push({ from: state.doc.line(n).from, insert: "> " });
      }
      if (end.number < state.doc.lines && state.doc.line(end.number + 1).text) {
        changes2.push({ from: state.doc.line(end.number + 1).from, insert: text("\n") });
      }
      noteLine = start.number + (before ? 1 : 0);
    } else {
      changes2.push({ from: range.from, to: range.to, insert: text("\n> [!NOTE] Title\n> Contents\n") });
      noteLine = start.number + 1;
    }
    const set2 = state.changes(changes2), result = set2.apply(state.doc), note = result.line(noteLine);
    return { changes: set2, selection: EditorSelection.single(note.from + 4, note.from + 8) };
  }
  const groups = selectedLines(state), spans = [];
  for (const number of groups) {
    const line = state.doc.line(number), previous = spans.at(-1);
    if (previous && line.from === previous.to + 1) {
      previous.to = line.to;
    } else {
      spans.push({ from: line.from, to: line.to });
    }
  }
  const changes = [];
  for (const span of spans) {
    const value = state.doc.sliceString(span.from, span.to);
    let replacement;
    if (action === "code-block" || action === "math-block") {
      const fence = action === "math-block" ? "$$" : "`".repeat(Math.max(3, ...[...value.matchAll(/`+/g)].map((m) => m[0].length + 1)));
      replacement = fence + "\n" + value + "\n" + fence;
    } else {
      throw new Error("Unsupported block formatting action: " + action);
    }
    changes.push({ ...span, insert: text(replacement) });
  }
  const set = state.changes(changes);
  return { changes: set, selection: EditorSelection.create(state.selection.ranges.map((range) => {
    const group = spans.findIndex((span2) => range.from >= span2.from && range.to <= span2.to), span = spans[group];
    const inserted = changes[group].insert;
    const offset = inserted.line(1).length + 1;
    const map = (position) => set.mapPos(span.from, -1) + offset + position - span.from;
    return EditorSelection.range(map(range.anchor), map(range.head));
  }), state.selection.mainIndex) };
}
function formatMarkdown(editor, action) {
  if (!inline(action) && !/^heading-[0-6]$/.test(action) && !blockActions.has(action)) {
    throw new Error("Unknown Markdown formatting action: " + action);
  }
  const view = editor.cm, state = view.state;
  if (state.facet(EditorState2.readOnly) || view.composing || view.compositionStarted) {
    return false;
  }
  if (action === "callout" && state.selection.ranges.length !== 1) {
    return false;
  }
  if ((action === "internal-link" || action === "external-link" || action === "math" || action === "code") && state.selection.ranges.some((range) => /[\r\n]/.test(state.doc.sliceString(range.from, range.to)))) {
    return false;
  }
  const spec = inline(action) || action === "internal-link" || action === "external-link" ? inlineTransaction(state, action) : action.startsWith("heading-") || ["bullet-list", "numbered-list", "checklist", "blockquote"].includes(action) ? lineTransaction(state, action) : blockTransaction(state, action);
  const transaction = state.update({ ...spec, userEvent: "input.format", annotations: isolateHistory.of("full"), scrollIntoView: true });
  if (view.state !== state) {
    throw new Error("The editor changed while formatting was prepared.");
  }
  view.dispatch(transaction);
  return transaction.docChanged;
}

// client/editor-formatting-menu.ts
var define = (action, id, title, icon2, section = "format", name = title) => ({ action, id: "editor:" + id, title, name, icon: icon2, section });
var MARKDOWN_FORMAT_ACTIONS = [
  define("bold", "toggle-bold", "Bold", "bold", "format", "Toggle bold"),
  define("italic", "toggle-italics", "Italic", "italic", "format", "Toggle italics"),
  define("strikethrough", "toggle-strikethrough", "Strikethrough", "strikethrough", "format", "Toggle strikethrough"),
  define("highlight", "toggle-highlight", "Highlight", "highlighter", "format", "Toggle highlight"),
  define("code", "toggle-code", "Code", "code-2", "format", "Toggle inline code"),
  define("math", "toggle-inline-math", "Math", "sigma", "format", "Toggle inline math"),
  define("comment", "toggle-comments", "Comment", "percent", "format", "Toggle comment"),
  define("bullet-list", "toggle-bullet-list", "Bullet list", "list", "paragraph.list", "Toggle bullet list"),
  define("numbered-list", "toggle-numbered-list", "Numbered list", "list-ordered", "paragraph.list", "Toggle numbered list"),
  define("checklist", "toggle-checklist", "Task list", "check-square", "paragraph.list", "Toggle task list"),
  ...[1, 2, 3, 4, 5, 6, 0].map((level) => define(`heading-${level}`, `set-heading-${level}`, level ? `Heading ${level}` : "Normal text", level ? `heading-${level}` : "text", "paragraph.heading", level ? `Set as heading ${level}` : "Remove heading")),
  define("blockquote", "toggle-blockquote", "Quote", "quote", "paragraph.block", "Toggle blockquote"),
  define("internal-link", "insert-wikilink", "Link", "link", "insert", "Add internal link"),
  define("external-link", "insert-link", "External link", "external-link", "insert", "Add external link"),
  define("code-block", "insert-codeblock", "Code block", "code", "insert", "Insert code block"),
  define("math-block", "insert-mathblock", "Math block", "sigma-square", "insert", "Insert math block"),
  define("callout", "insert-callout", "Callout", "quote", "insert", "Insert callout"),
  define("horizontal-rule", "insert-horizontal-rule", "Horizontal rule", "minus", "insert", "Insert horizontal rule")
];

// client/properties.ts
init_contracts();
init_dom();

// client/linked-view-menu.ts
init_dom();

// client/properties.ts
init_icons();

// client/properties-pane-model.ts
init_contracts();

// client/builtin-suggestion-model.ts
import { isMap as isMap4, isScalar as isScalar4, isSeq as isSeq2, parseDocument as parseDocument5 } from "yaml";

// client/heading-authoring.ts
import { markdownLanguage as markdownLanguage4 } from "@codemirror/lang-markdown";

// client/multiline-properties.ts
import { isAlias as isAlias2, isMap as isMap5, isNode as isNode2, isScalar as isScalar5, isSeq as isSeq3, parseDocument as parseDocument6, visit as visit3 } from "yaml";

// client/structured-properties.ts
init_contracts();
import { isAlias as isAlias3, isMap as isMap6, isNode as isNode3, isScalar as isScalar6, isSeq as isSeq4, parseDocument as parseDocument7, visit as visit4 } from "yaml";

// client/structured-property-operations.ts
import { isMap as isMap7, isNode as isNode4, isScalar as isScalar7, isSeq as isSeq5 } from "yaml";

// client/structured-property-transfers.ts
import { isMap as isMap8, isScalar as isScalar8, isSeq as isSeq6 } from "yaml";

// client/structured-property-cross-transfers.ts
import { isMap as isMap9, isScalar as isScalar9, isSeq as isSeq7 } from "yaml";

// client/structured-property-restructure.ts
import { isMap as isMap10, isScalar as isScalar10, isSeq as isSeq8 } from "yaml";

// client/structured-property-handoff.ts
import { EditorView } from "@codemirror/view";

// client/structured-property-multiline.ts
import { isScalar as isScalar11 } from "yaml";

// client/properties.ts
init_menu();

// client/property-name-suggestions.ts
init_icons();

// client/suggestions.ts
init_dom();
init_realm();
import { EditorView as EditorView2 } from "@codemirror/view";
import { isolateHistory as isolateHistory2 } from "@codemirror/commands";

// client/property-row-clipboard.ts
init_contracts();
import { isAlias as isAlias4, isMap as isMap11, isScalar as isScalar12, parseDocument as parseDocument8, stringify, visit as visit5 } from "yaml";

// client/property-native-values.ts
init_contracts();
var DATE_MAX = "9999-12-31";
var DATETIME_MAX = DATE_MAX + "T23:59";

// client/property-list-suggestions.ts
var compare2 = new Intl.Collator(void 0, { usage: "sort", sensitivity: "base", numeric: true }).compare;

// client/property-list-source.ts
import { isMap as isMap12, isNode as isNode5, isScalar as isScalar13, parseDocument as parseDocument9, stringify as stringify2 } from "yaml";

// client/workspace-tab-drag.ts
init_menu();
init_dom();

// client/file-copy-menu.ts
init_contracts();
init_menu();
init_realm();

// client/workspace-tab-group.ts
init_icons();
init_menu();
init_dom();

// client/workspace-history-menu.ts
init_dom();
init_menu();

// client/workspace-startup.ts
init_contracts();

// client/workspace-import.ts
init_contracts();

// client/workspace-window.ts
init_contracts();
init_realm();

// client/popout-style-mirror.ts
var STYLE_ATTRIBUTES = ["media", "type", "title", "nonce"];
var LINK_ATTRIBUTES = ["rel", ...STYLE_ATTRIBUTES, "integrity", "crossorigin", "referrerpolicy"];

// client/workspace-import.ts
var WINDOW_GEOMETRY = ["x", "y", "width", "height"];
var WINDOW_MODELLED = /* @__PURE__ */ new Set(["id", "type", "children", "direction", ...WINDOW_GEOMETRY]);

// client/workspace-history.ts
init_contracts();

// client/base-code-blocks.ts
import { markdownLanguage as markdownLanguage5 } from "@codemirror/lang-markdown";

// client/code-block-controls.ts
init_icons();
var languageNames = [
  "APL",
  "PGP",
  "ASN.1",
  "Asterisk",
  "Brainfuck",
  "C",
  "C++",
  "Cobol",
  "C#",
  "Clojure",
  "ClojureScript",
  "Closure Stylesheets (GSS)",
  "CMake",
  "CoffeeScript",
  "Common Lisp",
  "Cypher",
  "Cython",
  "Crystal",
  "CSS",
  "CQL",
  "D",
  "Dart",
  "diff",
  "Django",
  "Dockerfile",
  "DTD",
  "Dylan",
  "EBNF",
  "ECL",
  "edn",
  "Eiffel",
  "Elm",
  "Embedded JavaScript",
  "Embedded Ruby",
  "Erlang",
  "Esper",
  "Factor",
  "FCL",
  "Forth",
  "Fortran",
  "F#",
  "Gas",
  "Gherkin",
  "GitHub Flavored Markdown",
  "Go",
  "Groovy",
  "HAML",
  "Haskell",
  "Haskell (Literate)",
  "Haxe",
  "HXML",
  "ASP.NET",
  "HTML",
  "HTTP",
  "IDL",
  "Pug",
  "Java",
  "Java Server Pages",
  "JavaScript",
  "JSON",
  "JSON-LD",
  "JSX",
  "Jinja2",
  "Julia",
  "Kotlin",
  "LESS",
  "LiveScript",
  "Lua",
  "Markdown",
  "mIRC",
  "MariaDB SQL",
  "Mathematica",
  "Modelica",
  "MUMPS",
  "MS SQL",
  "mbox",
  "MySQL",
  "Nginx",
  "NSIS",
  "NTriples",
  "Objective-C",
  "Objective-C++",
  "OCaml",
  "Octave",
  "Oz",
  "Pascal",
  "PEG.js",
  "Perl",
  "PHP",
  "Pig",
  "Plain Text",
  "PLSQL",
  "PostgreSQL",
  "PowerShell",
  "Properties files",
  "ProtoBuf",
  "Python",
  "Puppet",
  "Q",
  "R",
  "reStructuredText",
  "RPM Changes",
  "RPM Spec",
  "Ruby",
  "Rust",
  "SAS",
  "Sass",
  "Scala",
  "Scheme",
  "SCSS",
  "Shell",
  "Sieve",
  "Slim",
  "Smalltalk",
  "Smarty",
  "Solr",
  "SML",
  "Soy",
  "SPARQL",
  "Spreadsheet",
  "SQL",
  "SQLite",
  "Squirrel",
  "Stylus",
  "Swift",
  "sTeX",
  "LaTeX",
  "SystemVerilog",
  "Tcl",
  "Textile",
  "TiddlyWiki",
  "Tiki wiki",
  "TOML",
  "Tornado",
  "troff",
  "TTCN",
  "TTCN_CFG",
  "Turtle",
  "TypeScript",
  "TypeScript-JSX",
  "Twig",
  "Web IDL",
  "VB.NET",
  "VBScript",
  "Velocity",
  "Verilog",
  "VHDL",
  "Vue.js Component",
  "XML",
  "XQuery",
  "Yacas",
  "YAML",
  "Z80",
  "mscgen",
  "xu",
  "msgenny",
  "WebAssembly"
];
var languageDisplayNames = new Map(languageNames.map((name) => [name.toLowerCase(), name]));
for (const [name, ...aliases2] of [
  ["C++", "cpp"],
  ["C#", "csharp", "cs"],
  ["CoffeeScript", "coffee", "coffee-script"],
  ["Common Lisp", "lisp"],
  ["F#", "fsharp"],
  ["ASP.NET", "asp", "aspx"],
  ["HTML", "xhtml"],
  ["Pug", "jade"],
  ["Java Server Pages", "jsp"],
  ["JavaScript", "ecmascript", "js", "node"],
  ["JSON", "json5"],
  ["JSON-LD", "jsonld"],
  ["Julia", "jl"],
  ["LiveScript", "ls"],
  ["Objective-C", "objc"],
  ["Objective-C++", "objc++"],
  ["Properties files", "ini", "properties"],
  ["R", "rscript"],
  ["reStructuredText", "rst"],
  ["Ruby", "jruby", "macruby", "rake", "rb", "rbx"],
  ["Shell", "bash", "sh", "zsh"],
  ["Soy", "closure template"],
  ["SPARQL", "sparul"],
  ["Spreadsheet", "excel", "formula"],
  ["LaTeX", "tex"],
  ["TypeScript", "ts"],
  ["TypeScript-JSX", "tsx"],
  ["XML", "rss", "wsdl", "xsd"],
  ["YAML", "yml"]
]) {
  for (const alias of aliases2) {
    languageDisplayNames.set(alias, name);
  }
}

// client/search-pattern.ts
var MAX_REGEX_SOURCE = 256;
var REGEX_SUBSET_MESSAGE = "Fixed-width regex supports literals, character classes, dots, captures and anchors. Quantifiers, alternatives, lookarounds and backreferences are unavailable.";
function regexSearchValidation(pattern) {
  if (pattern.length > MAX_REGEX_SOURCE) {
    return `Fixed-width regular expressions support up to ${MAX_REGEX_SOURCE} characters.`;
  }
  let inClass = false;
  for (let index = 0; index < pattern.length; index++) {
    const character2 = pattern[index];
    if (character2 === "\\") {
      const escape = pattern[++index];
      if (!escape) {
        return "Invalid regular expression.";
      }
      if (escape === "x" || escape === "u") {
        const length = escape === "x" ? 2 : 4, digits = pattern.slice(index + 1, index + 1 + length);
        if (digits.length !== length || !/^[\da-f]+$/i.test(digits)) {
          return REGEX_SUBSET_MESSAGE;
        }
        index += length;
      } else if (!/^[dDsSwWbBtnrfv\\.^$*+?()[\]{}|/-]$/.test(escape)) {
        return REGEX_SUBSET_MESSAGE;
      }
    } else if (character2 === "[" && !inClass) {
      inClass = true;
    } else if (character2 === "]" && inClass) {
      inClass = false;
    } else if (!inClass && ("*+?{}|".includes(character2) || character2 === "(" && pattern[index + 1] === "?")) {
      return REGEX_SUBSET_MESSAGE;
    }
  }
  try {
    new RegExp(pattern, "mu");
  } catch {
    return "Invalid regular expression.";
  }
  return null;
}

// client/document-search-controls.ts
function documentSearchButton(document2, name, label, icon2, action) {
  const button = document2.createElement("button");
  button.type = "button";
  button.name = name;
  button.className = "clickable-icon document-search-button";
  button.title = label;
  button.setAttribute("aria-label", label.split("\n")[0]);
  const svg = document2.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", `svg-icon lucide-${icon2}`);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("viewBox", "0 0 24 24");
  const use = document2.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `lucide-icons.svg#${icon2}`);
  svg.append(use);
  button.append(svg);
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", (event) => {
    event.preventDefault();
    action();
  });
  return button;
}
function documentSearchCount(input2, count, index, total, limited = false) {
  count.hidden = !input2.value;
  count.textContent = `${index} / ${limited ? "10,000+" : total}`;
  count.setAttribute("aria-label", `${index} of ${limited ? "more than 10,000" : total} matches`);
  input2.classList.toggle("mod-no-match", Boolean(input2.value) && total === 0);
}
var searchScopes = /* @__PURE__ */ new WeakMap();
function handleDocumentSearchShortcut(event) {
  if (event.defaultPrevented || event.isComposing || event.altKey || !(event.key.toLowerCase() === "g" || event.code === "KeyG")) {
    return false;
  }
  const target = event.target, platform = target?.ownerDocument?.defaultView?.navigator?.platform ?? globalThis.navigator?.platform ?? "";
  if (/Mac|iPhone|iPad/.test(platform) ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) {
    return false;
  }
  for (let node = target; node; node = node.parentElement) {
    const scope = searchScopes.get(node);
    if (!scope) {
      continue;
    }
    if (!scope.current()) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    (event.shiftKey ? scope.previous : scope.next)();
    return true;
  }
  return false;
}
function documentSearchShortcutScope(container, current2, next, previous) {
  const scope = { current: current2, next, previous };
  searchScopes.set(container, scope);
  container.addEventListener("keydown", handleDocumentSearchShortcut);
  return () => {
    if (searchScopes.get(container) === scope) {
      searchScopes.delete(container);
    }
    container.removeEventListener("keydown", handleDocumentSearchShortcut);
  };
}
function documentSearchMenu(container, current2, options2) {
  let disposed = false, generation = 0, close = null;
  const show = (event) => {
    if (disposed || !current2()) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const request = ++generation;
    void Promise.resolve().then(() => (init_menu(), menu_exports)).then(({ Menu: Menu2 }) => {
      if (disposed || request !== generation || !current2()) {
        return;
      }
      close?.();
      const menu = new Menu2();
      close = () => menu.hide();
      for (const option of options2()) {
        menu.addItem((item) => {
          item.setTitle(option.label).setDisabled(Boolean(option.disabled));
          if (option.checked !== void 0) {
            item.setChecked(option.checked);
          }
          item.onClick(() => {
            if (!disposed && current2() && !option.disabled) {
              option.action();
            }
          });
        });
      }
      const bounds = container.getBoundingClientRect();
      const mouse = event.type === "contextmenu" && "clientX" in event && (event.clientX || event.clientY);
      menu.showAtPosition({ x: mouse ? event.clientX : bounds.left, y: mouse ? event.clientY : bounds.bottom }, container.ownerDocument);
    }).catch((error) => {
      if (!disposed && current2()) {
        console.error("Cannot open search options", error);
      }
    });
  };
  const contextmenu = (event) => {
    if (event.target?.closest("input,textarea")) {
      return;
    }
    show(event);
  };
  const keydown = (event) => {
    if (!event.isComposing && (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey)) {
      show(event);
    }
  };
  container.addEventListener("contextmenu", contextmenu);
  container.addEventListener("keydown", keydown);
  return () => {
    disposed = true;
    generation++;
    close?.();
    close = null;
    container.removeEventListener("contextmenu", contextmenu);
    container.removeEventListener("keydown", keydown);
  };
}

// client/reading-folding.ts
init_icons();

// client/reading.ts
init_markdown_postprocessors();
init_plugin();
function imageMarkup(path, text2, wiki = false, title) {
  const image = document.createElement("img");
  image.alt = text2;
  image.dataset.slopsidianSrc = path;
  if (wiki) {
    image.dataset.wiki = "true";
  }
  if (title) {
    image.title = title;
  }
  if (wiki) {
    const embed = document.createElement("span");
    embed.className = "internal-embed";
    embed.appendChild(image);
    return embed.outerHTML;
  }
  return image.outerHTML;
}
var markSource = null;
var markNoteLink = null;
function mathMarkup(tag2, display, block, raw, tex, token) {
  const element3 = document.createElement(tag2);
  element3.className = "math " + (block ? "math-block" : display ? "math-display" : "math-inline");
  element3.dataset.slopsidianMath = display ? "display" : "inline";
  element3.dataset.slopsidianTex = tex;
  element3.textContent = raw;
  const html = element3.outerHTML + (block ? "\n" : "");
  return block && markSource ? markSource(html, token) : html;
}
var markdown2 = new Marked({
  gfm: true,
  renderer: {
    image({ href, text: text2, title }) {
      return imageMarkup(href, text2, false, title);
    }
  },
  extensions: [{
    name: "mathBlock",
    level: "block",
    start(source) {
      const index = source.search(/(?:^|\n) {0,3}\$\$/);
      return index < 0 ? void 0 : source[index] === "\n" ? index + 1 : index;
    },
    tokenizer(source) {
      const match = matchBlockMath(source);
      if (match) {
        return { type: "mathBlock", raw: match.raw, text: match.tex };
      }
    },
    renderer(token) {
      if (typeof token.text !== "string") {
        throw new Error("Invalid math token in rendered Markdown.");
      }
      return mathMarkup("div", true, true, token.raw, token.text, token);
    }
  }, {
    name: "mathInline",
    level: "inline",
    start(source) {
      return source.indexOf("$");
    },
    tokenizer(source) {
      const match = matchInlineMath(source);
      if (match) {
        return { type: "mathInline", raw: match.raw, text: match.tex, display: match.display };
      }
    },
    renderer(token) {
      if (typeof token.text !== "string") {
        throw new Error("Invalid math token in rendered Markdown.");
      }
      return mathMarkup("span", token.display === true, false, token.raw, token.text, token);
    }
  }, {
    name: "tag",
    level: "inline",
    start(source) {
      return source.indexOf("#");
    },
    tokenizer(source, tokens) {
      const previous = tokens.at(-1);
      if (previous && !/\s$/.test(previous.raw)) {
        return;
      }
      const match = /^#([\p{L}\p{N}_/-]+)/u.exec(source);
      if (match && validTag(match[1])) {
        return { type: "tag", raw: match[0], text: match[0] };
      }
    },
    renderer(token) {
      if (typeof token.text !== "string") {
        throw new Error("Invalid tag token in rendered Markdown.");
      }
      const link = document.createElement("a");
      link.className = "tag";
      link.setAttribute("href", token.text);
      link.setAttribute("rel", "noopener nofollow");
      link.textContent = token.text;
      return link.outerHTML;
    }
  }, {
    name: "highlight",
    level: "inline",
    start(source) {
      return source.indexOf("==");
    },
    tokenizer(source) {
      const match = /^==(\S(?:[^\r\n]*?\S)?)==/.exec(source);
      if (match) {
        return { type: "highlight", raw: match[0], tokens: this.lexer.inlineTokens(match[1]) };
      }
    },
    renderer(token) {
      if (!Array.isArray(token.tokens)) {
        throw new Error("Invalid highlight token in rendered Markdown.");
      }
      return "<mark>" + this.parser.parseInline(token.tokens) + "</mark>";
    }
  }, {
    name: "wikilink",
    level: "inline",
    start(source) {
      const index = source.indexOf("[[");
      return index > 0 && source[index - 1] === "!" ? index - 1 : index;
    },
    tokenizer(source) {
      const match = /^(!?)\[\[([^\]\r\n]+)\]\]/.exec(source);
      if (match) {
        const separator = match[2].indexOf("|");
        return {
          type: "wikilink",
          raw: match[0],
          embed: Boolean(match[1]),
          href: separator < 0 ? match[2] : match[2].slice(0, separator),
          text: separator < 0 ? match[2] : match[2].slice(separator + 1)
        };
      }
    },
    renderer(token) {
      if (typeof token.href !== "string" || typeof token.text !== "string") {
        throw new Error("Invalid wiki-link token in rendered Markdown.");
      }
      if (token.embed) {
        return imageMarkup(token.href, token.text, true);
      }
      const link = document.createElement("a");
      link.href = "#";
      link.dataset.slopsidianLink = token.href;
      link.textContent = token.text;
      link.className = "internal-link";
      return markNoteLink ? markNoteLink(link.outerHTML, token.href, true) : link.outerHTML;
    }
  }]
});
async function openTagSearch(app, tag2) {
  if (!validTag(tag2.replace(/^#/, ""))) {
    throw new Error("This is not a valid tag: " + tag2);
  }
  await app.core.run(() => {
    const search2 = app.core.getEnabledPluginById("global-search");
    if (!search2 || !("openGlobalSearch" in search2) || typeof search2.openGlobalSearch !== "function") {
      throw new Error("Enable Search to open tag results.");
    }
    search2.openGlobalSearch("tag:" + tag2);
  });
}

// client/live-preview.ts
init_dom();

// client/editor-search.ts
import { invertedEffects, isolateHistory as isolateHistory4 } from "@codemirror/commands";
import { Annotation, EditorSelection as EditorSelection2, EditorState as EditorState4, Prec as Prec2, StateEffect, StateField as StateField2, Text as Text2 } from "@codemirror/state";
import { closeSearchPanel as closeNativeSearchPanel, findNext as nextMatch, findPrevious as previousMatch, getSearchQuery, openSearchPanel, replaceAll, replaceNext, search, searchPanelOpen, SearchQuery, selectMatches, setSearchQuery } from "@codemirror/search";
import { Decoration, EditorView as EditorView5, keymap, runScopeHandlers } from "@codemirror/view";
var replaceMode = StateEffect.define();
var replaceModeField = StateField2.define({
  create: () => false,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(replaceMode)) {
        value = effect.value;
      }
    }
    return value;
  }
});
var MAX_SELECTION_SEARCH_RANGES = 64;
var MAX_SELECTION_SEARCH_CHARACTERS = 262144;
var MAX_SELECTION_SEARCH_SOURCE = 1048576;
function selectionSearchRanges(scope) {
  return scope.ranges ?? [{ from: scope.from, to: scope.to }];
}
function normalizedRanges(ranges) {
  const result = [];
  for (const range of [...ranges].filter((range2) => range2.from < range2.to).sort((left, right) => left.from - right.from || left.to - right.to)) {
    const previous = result.at(-1);
    if (previous && range.from <= previous.to) {
      previous.to = Math.max(previous.to, range.to);
    } else {
      result.push({ from: range.from, to: range.to });
    }
  }
  return result;
}
function scopeWithRanges(scope, ranges) {
  const normalized = normalizedRanges(ranges), fallback = Math.min(ranges[0]?.from ?? scope.from, ranges[0]?.to ?? scope.from);
  return {
    from: normalized[0]?.from ?? fallback,
    to: normalized.at(-1)?.to ?? fallback,
    enabled: scope.enabled,
    stale: scope.stale || !normalized.length,
    ...normalized.length > 1 || scope.ranges ? { ranges: normalized } : {}
  };
}
function mappedScope(scope, changes, owned) {
  return scopeWithRanges(scope, selectionSearchRanges(scope).map((range) => ({ from: changes.mapPos(range.from, owned ? -1 : 1), to: changes.mapPos(range.to, owned ? 1 : -1) })));
}
function scopeOverLimit(scope, sourceLength) {
  const ranges = selectionSearchRanges(scope);
  return sourceLength > MAX_SELECTION_SEARCH_SOURCE || ranges.length > MAX_SELECTION_SEARCH_RANGES || ranges.reduce((total, range) => total + range.to - range.from, 0) > MAX_SELECTION_SEARCH_CHARACTERS;
}
function containsMatch(scope, from, to) {
  if (!scope.ranges) {
    return scope.from <= from && scope.to >= to;
  }
  let low = 0, high = scope.ranges.length;
  while (low < high) {
    const middle = low + high >>> 1;
    if (scope.ranges[middle].from <= from) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  const range = scope.ranges[low - 1];
  return Boolean(range && to <= range.to);
}
var selectionScopeSession = 0;
var captureSelectionScope = StateEffect.define();
var enableSelectionScope = StateEffect.define();
var restoreSelectionScope = StateEffect.define({
  map: (record, changes) => record.scope ? { ...record, scope: mappedScope(record.scope, changes, true) } : record
});
var scopedReplacement = Annotation.define();
function updateSelectionScope(record, transaction) {
  let { scope, session: session2 } = record;
  if (scope && transaction.docChanged) {
    let touched = false;
    transaction.changes.iterChangedRanges((from, to) => {
      if (selectionSearchRanges(scope).some((range) => from === to ? from > range.from && from < range.to : from < range.to && to > range.from)) {
        touched = true;
      }
    });
    const owned = transaction.annotation(scopedReplacement) === true;
    scope = mappedScope({ ...scope, stale: scope.stale || touched && !owned }, transaction.changes, owned);
  }
  for (const effect of transaction.effects) {
    if (effect.is(captureSelectionScope)) {
      scope = effect.value.scope;
      session2 = effect.value.session;
    } else if (effect.is(restoreSelectionScope) && effect.value.session === session2) {
      scope = effect.value.scope;
    } else if (effect.is(enableSelectionScope) && scope) {
      scope = { ...scope, enabled: effect.value.enabled };
      session2 = effect.value.session;
    }
  }
  if (scope && scopeOverLimit(scope, transaction.newDoc.length)) {
    scope = { ...scope, stale: true };
  }
  return scope === record.scope && session2 === record.session ? record : { scope, session: session2 };
}
var selectionScopeField = StateField2.define({
  create: () => ({ scope: null, session: 0 }),
  update: updateSelectionScope
});
var selectionScopeHistory = invertedEffects.of((transaction) => transaction.docChanged && transaction.startState.field(selectionScopeField, false)?.scope ? [restoreSelectionScope.of(transaction.startState.field(selectionScopeField))] : []);
function searchSelectionScope(state) {
  return state.field(selectionScopeField, false)?.scope ?? null;
}
function captureScopeEffect(scope) {
  return captureSelectionScope.of({ scope, session: ++selectionScopeSession });
}
function selectedScope(state, enabled) {
  if (selectionScopeRefusal(state)) {
    return null;
  }
  const ranges = normalizedRanges(state.selection.ranges);
  return ranges.length ? { from: ranges[0].from, to: ranges.at(-1).to, enabled, stale: false, ...ranges.length > 1 ? { ranges } : {} } : null;
}
function selectionScopeRefusal(state) {
  if (!state.selection.ranges.some((range) => !range.empty)) {
    return null;
  }
  if (state.selection.ranges.length > MAX_SELECTION_SEARCH_RANGES) {
    return `In selection supports up to ${MAX_SELECTION_SEARCH_RANGES} source ranges.`;
  }
  if (state.doc.length > MAX_SELECTION_SEARCH_SOURCE) {
    return "In selection supports notes up to 1,048,576 source characters.";
  }
  if (state.selection.ranges.reduce((total, range) => total + range.to - range.from, 0) > MAX_SELECTION_SEARCH_CHARACTERS) {
    return "In selection supports up to 262,144 selected source characters.";
  }
  return null;
}
function captureSearchSelection(view, enabled = true) {
  const scope = selectedScope(view.state, enabled);
  if (!scope) {
    return false;
  }
  view.dispatch({ effects: captureScopeEffect(scope) });
  if (searchPanelOpen(view.state) && getSearchQuery(view.state).valid) {
    navigateEditorSearch(view, 1);
  }
  return true;
}
function setSearchSelectionEnabled(view, enabled) {
  const scope = searchSelectionScope(view.state);
  if (!scope || enabled && (scope.stale || scope.from >= scope.to)) {
    return false;
  }
  view.dispatch({ effects: enableSelectionScope.of({ enabled, session: ++selectionScopeSession }) });
  if (searchPanelOpen(view.state) && getSearchQuery(view.state).valid) {
    navigateEditorSearch(view, 1);
  }
  return true;
}
var MAX_COUNTED_MATCHES = 1e4;
var MAX_REPLACE_MATCHES = 1e5;
var EditorSearchQuery = class _EditorSearchQuery extends SearchQuery {
  input;
  validationMessage;
  constructor(config, scope = null) {
    const input2 = config instanceof _EditorSearchQuery ? config.input : config instanceof SearchQuery ? config : new SearchQuery(config);
    const message = (input2.regexp ? regexSearchValidation(input2.search) : null) || (scope?.enabled && scope.stale ? "The selected source changed or exceeded its search limits. Use current selection to choose new ranges, or turn off In selection." : null);
    const test = scope?.enabled ? (match, state, from, to) => {
      const current2 = searchSelectionScope(state);
      return Boolean(current2?.enabled && !current2.stale && containsMatch(current2, from, to) && (!input2.test || input2.test(match, state, from, to)));
    } : input2.test;
    super(message ? { ...input2, search: "", regexp: false } : { ...input2, test });
    this.input = input2;
    this.validationMessage = message;
  }
  eq(other) {
    return super.eq(other) && this.literal === other.literal;
  }
};
function searchInput(state) {
  const query = getSearchQuery(state);
  return query instanceof EditorSearchQuery ? query.input : query;
}
var validateSearchQueries = Prec2.highest(EditorState4.transactionExtender.of((transaction) => {
  let last = null;
  for (const effect of transaction.effects) {
    if (effect.is(setSearchQuery)) {
      last = effect.value;
    }
  }
  const oldScope = transaction.startState.field(selectionScopeField), scope = updateSelectionScope(oldScope, transaction);
  return last || oldScope !== scope ? { effects: setSearchQuery.of(new EditorSearchQuery(last ?? getSearchQuery(transaction.startState), scope.scope)) } : null;
}));
var emptyHighlights = { active: null, ranges: [] };
function mapHighlights(value, changes) {
  const map = (range) => ({ from: changes.mapPos(range.from, 1), to: changes.mapPos(range.to, range.from === range.to ? 1 : -1) });
  return { active: value.active ? map(value.active) : null, ranges: value.ranges.map(map) };
}
var setEditorSearchHighlights = StateEffect.define({ map: mapHighlights });
function sameMatchingQuery(left, right) {
  const a = left instanceof EditorSearchQuery ? left.input : left, b = right instanceof EditorSearchQuery ? right.input : right;
  return a.search === b.search && a.regexp === b.regexp && a.caseSensitive === b.caseSensitive && a.wholeWord === b.wholeWord && a.literal === b.literal && a.test === b.test;
}
var editorSearchHighlightField = StateField2.define({
  create: () => emptyHighlights,
  update(value, transaction) {
    if (transaction.docChanged && (value.active || value.ranges.length)) {
      const edits = [];
      transaction.changes.iterChangedRanges((from, to) => edits.push({ from, to }));
      const touched = (range) => {
        let low = 0, high = edits.length;
        while (low < high) {
          const middle = low + high >>> 1;
          if (edits[middle].to <= range.from) {
            low = middle + 1;
          } else {
            high = middle;
          }
        }
        return Boolean(edits[low] && edits[low].from < range.to);
      };
      value = mapHighlights({ active: value.active && !touched(value.active) ? value.active : null, ranges: value.ranges.filter((range) => !touched(range)) }, transaction.changes);
    }
    const previous = getSearchQuery(transaction.startState);
    for (const effect of transaction.effects) {
      if (effect.is(setSearchQuery) && (!effect.value.valid || !sameMatchingQuery(previous, effect.value))) {
        value = emptyHighlights;
      } else if (effect.is(captureSelectionScope) || effect.is(enableSelectionScope) || effect.is(restoreSelectionScope)) {
        value = emptyHighlights;
      } else if (effect.is(setEditorSearchHighlights)) {
        value = effect.value;
      }
    }
    return searchPanelOpen(transaction.state) ? value : emptyHighlights;
  },
  provide: (field) => EditorView5.decorations.from(field, (value) => Decoration.set(value.ranges.filter((range) => range.from < range.to).map((range) => Decoration.mark({ class: "obsidian-search-match-highlight" }).range(range.from, range.to)), true))
});
function editorSearchActiveMatch(state) {
  return state.field(editorSearchHighlightField, false)?.active ?? null;
}
function searchMatchInRange(state, query, from, to, last = false, skip = null) {
  const cursor = query.getCursor(state, from, to);
  let found = null;
  for (let result = cursor.nextOverlapping?.() ?? cursor.next(); !result.done; result = cursor.nextOverlapping?.() ?? cursor.next()) {
    if (skip && skip.from === skip.to && result.value.from === skip.from && result.value.to === skip.to) {
      continue;
    }
    found = { from: result.value.from, to: result.value.to };
    if (!last) {
      break;
    }
  }
  return found;
}
function navigateEditorSearch(view, direction) {
  const state = view.state, query = getSearchQuery(state), active = editorSearchActiveMatch(state);
  if (!query.valid) {
    return false;
  }
  let match = null;
  if (direction > 0) {
    match = searchMatchInRange(state, query, active?.to ?? state.selection.main.to, state.doc.length, false, active) ?? searchMatchInRange(state, query, 0, state.doc.length);
  } else {
    const previous = (from, to, skip) => {
      const padding = Math.max(1, searchInput(state).search.length);
      for (let end = to; ; end -= 1e4) {
        const start = Math.max(from, end - 1e4 - padding);
        const found = searchMatchInRange(state, query, start, end, true, skip);
        if (found || start === from) {
          return found;
        }
      }
    };
    match = previous(0, active?.from ?? state.selection.main.from, active) ?? previous(0, state.doc.length, null);
  }
  view.dispatch({ effects: [
    setEditorSearchHighlights.of(match ? { active: match, ranges: [match] } : emptyHighlights),
    ...match ? [EditorView5.scrollIntoView(EditorSelection2.range(match.from, match.to), { y: "center" })] : []
  ] });
  return Boolean(match);
}
function findNext(view) {
  return getSearchQuery(view.state).valid ? searchPanelOpen(view.state) ? navigateEditorSearch(view, 1) : nextMatch(view) : searchPanelOpen(view.state) ? false : showEditorSearch(view);
}
function findPrevious(view) {
  return getSearchQuery(view.state).valid ? searchPanelOpen(view.state) ? navigateEditorSearch(view, -1) : previousMatch(view) : searchPanelOpen(view.state) ? false : showEditorSearch(view);
}
function findAllEditorMatches(view) {
  const query = getSearchQuery(view.state);
  if (!query.valid) {
    return false;
  }
  if (!searchPanelOpen(view.state)) {
    return selectMatches(view);
  }
  const cursor = query.getCursor(view.state), ranges = [];
  for (let result = cursor.next(); !result.done; result = cursor.next()) {
    if (ranges.length >= MAX_COUNTED_MATCHES) {
      return false;
    }
    ranges.push({ from: result.value.from, to: result.value.to });
  }
  if (!ranges.length) {
    return false;
  }
  view.dispatch({ effects: [setEditorSearchHighlights.of({ active: editorSearchActiveMatch(view.state), ranges }), EditorView5.scrollIntoView(ranges[0].from, { y: "center" })] });
  return true;
}
function canReplaceInEditor(view, allowed = () => true) {
  return !view.composing && !view.state.readOnly && view.state.facet(EditorView5.editable) && allowed();
}
function searchReplacement(state, spec) {
  const original = state.changes(spec.changes), edits = [];
  original.iterChanges((from, to, _newFrom, _newTo, insert) => {
    edits.push({ from, to, insert: Text2.of(insert.toString().split(/\r\n?|\n/)) });
  });
  const changes = state.changes(edits), mapping = original.invertedDesc.composeDesc(changes.desc);
  const selection = spec.selection instanceof EditorSelection2 ? spec.selection : spec.selection ? EditorSelection2.single(spec.selection.anchor, spec.selection.head ?? spec.selection.anchor) : void 0;
  const effects = spec.effects ? Array.isArray(spec.effects) ? spec.effects : [spec.effects] : [];
  const annotations = spec.annotations ? Array.isArray(spec.annotations) ? spec.annotations : [spec.annotations] : [];
  return {
    ...spec,
    changes,
    ...selection ? { selection: selection.map(mapping) } : {},
    effects: StateEffect.mapEffects(effects, mapping),
    annotations: [...annotations, isolateHistory4.of("full")]
  };
}
function replaceEditorMatch(view, all = false, allowed = () => true) {
  if (!canReplaceInEditor(view, allowed)) {
    return false;
  }
  const query = getSearchQuery(view.state);
  if (!query.valid) {
    return false;
  }
  const panel = searchPanelOpen(view.state), active = panel ? editorSearchActiveMatch(view.state) : null;
  if (panel && !all && !active) {
    return navigateEditorSearch(view, 1);
  }
  const commandState = active && !all ? view.state.update({ selection: EditorSelection2.single(active.from, active.to) }).state : view.state;
  if (active && !all && (commandState.selection.main.from !== active.from || commandState.selection.main.to !== active.to)) {
    return false;
  }
  if (all) {
    const cursor = query.getCursor(view.state);
    for (let count = 0; !cursor.next().done; count++) {
      if (count >= MAX_REPLACE_MATCHES) {
        return false;
      }
    }
  }
  let refused = false;
  const target = new Proxy(view, {
    get(original, property) {
      if (property === "state") {
        return commandState;
      }
      if (property === "dispatch") {
        return (spec) => {
          const replacement = searchReplacement(original.state, spec), scope = searchSelectionScope(original.state);
          if (scope?.enabled) {
            let contained = !scope.stale;
            const changes = original.state.changes(replacement.changes);
            changes.iterChangedRanges((from, to) => {
              if (!containsMatch(scope, from, to)) {
                contained = false;
              }
            });
            if (!contained || scopeOverLimit(mappedScope(scope, changes, true), changes.newLength)) {
              refused = true;
              return;
            }
            const annotations = replacement.annotations ? Array.isArray(replacement.annotations) ? replacement.annotations : [replacement.annotations] : [];
            replacement.annotations = [...annotations, scopedReplacement.of(true)];
          }
          if (panel) {
            const next = !all && replacement.selection instanceof EditorSelection2 ? replacement.selection.main : null;
            const effects = replacement.effects ? Array.isArray(replacement.effects) ? replacement.effects : [replacement.effects] : [];
            replacement.selection = void 0;
            replacement.effects = [...effects, setEditorSearchHighlights.of(next ? { active: { from: next.from, to: next.to }, ranges: [{ from: next.from, to: next.to }] } : emptyHighlights)];
          }
          original.dispatch(replacement);
        };
      }
      const value = Reflect.get(original, property, original);
      return typeof value === "function" ? value.bind(original) : value;
    }
  });
  return (all ? replaceAll : replaceNext)(target) && !refused;
}
function selectedQuery(view) {
  const selected = view.state.selection.main;
  if (view.state.selection.ranges.length !== 1 || selected.empty || selected.to - selected.from > 1e3) {
    return null;
  }
  const previous = searchInput(view.state);
  const value = view.state.doc.sliceString(selected.from, selected.to, "\n");
  return new EditorSearchQuery({
    search: value,
    replace: previous.replace,
    caseSensitive: previous.caseSensitive,
    wholeWord: previous.wholeWord,
    literal: true,
    regexp: false
  });
}
function showEditorSearch(view, replace = false) {
  const query = selectedQuery(view) ?? (view.state.selection.ranges.length > 1 ? searchInput(view.state) : null);
  const capture = !searchPanelOpen(view.state), scope = selectedScope(view.state, false);
  openSearchPanel(view);
  view.dispatch({ effects: [...query ? [setSearchQuery.of(query)] : [], ...capture ? [captureScopeEffect(scope)] : [], replaceMode.of(replace), setEditorSearchHighlights.of(emptyHighlights)] });
  if (getSearchQuery(view.state).valid) {
    navigateEditorSearch(view, 1);
  }
  const field = view.dom.querySelector("[data-editor-search-query]");
  if (field && !field.disabled) {
    field.focus();
    field.select();
  }
  return true;
}
function closeSearchPanel(view) {
  const active = editorSearchActiveMatch(view.state), focused = view.dom.ownerDocument?.activeElement ?? view.root.activeElement;
  if (active && focused && (focused === view.dom.querySelector("[data-editor-search-query]") || focused === view.dom.querySelector("[data-editor-search-replace]"))) {
    view.dispatch({ selection: EditorSelection2.single(active.from, active.to), userEvent: "select.search" });
  }
  const closed = closeNativeSearchPanel(view);
  if (closed) {
    view.dispatch({ effects: [captureScopeEffect(null), setSearchQuery.of(new EditorSearchQuery({ ...searchInput(view.state), search: "" }))] });
  }
  return closed;
}
var EditorSearchPanel = class {
  constructor(view, allowed) {
    this.view = view;
    this.allowed = allowed;
    const doc = view.dom.ownerDocument;
    this.current = searchInput(view.state);
    this.dom = doc.createElement("div");
    this.dom.className = "cm-search slopsidian-editor-search document-search-container";
    this.dom.dataset.editorSearch = "true";
    this.dom.setAttribute("role", "search");
    this.dom.setAttribute("aria-label", "Find in current note");
    const input2 = (name, placeholder) => {
      const field2 = doc.createElement("input");
      field2.type = "text";
      field2.name = name;
      field2.placeholder = placeholder;
      field2.className = "cm-textfield";
      field2.setAttribute("aria-label", placeholder);
      field2.autocomplete = "off";
      field2.spellcheck = false;
      field2.addEventListener("input", () => this.commit());
      return field2;
    };
    const button = (name, text2, icon2, action) => {
      return documentSearchButton(doc, name, text2, icon2, () => {
        if (!this.destroyed && this.dom.isConnected) {
          action();
        }
      });
    };
    const checkbox = (name, labelText) => {
      const field2 = doc.createElement("input"), label = doc.createElement("label");
      field2.type = "checkbox";
      field2.name = name;
      field2.addEventListener("change", () => this.commit());
      label.append(field2, doc.createTextNode(labelText));
      options2.append(label);
      return field2;
    };
    const firstRow = doc.createElement("div");
    firstRow.className = "document-search";
    const field = doc.createElement("div");
    field.className = "search-input-container document-search-input";
    this.query = input2("search", "Find...");
    this.query.dataset.editorSearchQuery = "true";
    this.query.setAttribute("main-field", "true");
    this.query.setAttribute("aria-description", "Search options: Shift+F10, or right-click the search toolbar.");
    this.count = doc.createElement("div");
    this.count.className = "document-search-count";
    this.count.setAttribute("role", "status");
    field.append(this.query, this.count);
    const navigation = doc.createElement("div");
    navigation.className = "document-search-buttons";
    navigation.append(
      button("previous", "Previous\nShift+F3", "arrow-up", () => findPrevious(view)),
      button("next", "Next\nF3", "arrow-down", () => findNext(view)),
      button("select", "Find all\nAlt+Enter", "text-select", () => this.findAll())
    );
    const close = button("close", "Exit search", "x", () => closeSearchPanel(view));
    close.className = "clickable-icon document-search-close-button";
    firstRow.append(field, navigation, close);
    const options2 = doc.createElement("div");
    options2.className = "editor-search-options";
    options2.hidden = true;
    this.caseSensitive = checkbox("case", "Match case");
    this.regexp = checkbox("regexp", "Fixed-width regex");
    this.wholeWord = checkbox("word", "Whole word");
    this.escapeSequences = checkbox("escapes", "Interpret escape sequences");
    this.regexp.title = REGEX_SUBSET_MESSAGE;
    this.inSelection = doc.createElement("input");
    this.inSelection.type = "checkbox";
    this.inSelection.name = "in-selection";
    this.inSelection.dataset.editorSearchSelection = "true";
    this.inSelection.title = "Search the union of source ranges selected when Find opened. Use current selection explicitly captures another union; empty carets are ignored.";
    this.inSelection.addEventListener("change", () => {
      if (!this.destroyed && this.dom.isConnected) {
        setSearchSelectionEnabled(view, this.inSelection.checked);
        this.sync();
      }
    });
    const selectionLabel = doc.createElement("label");
    selectionLabel.append(this.inSelection, doc.createTextNode("In selection"));
    this.captureSelection = button("capture-selection", "Use current selection", "text-select", () => captureSearchSelection(view));
    this.captureSelection.dataset.editorSearchCaptureSelection = "true";
    options2.append(selectionLabel, this.captureSelection);
    this.status = doc.createElement("div");
    this.status.className = "editor-search-status document-search-feedback";
    this.status.setAttribute("role", "status");
    this.status.setAttribute("aria-live", "polite");
    this.replacementRow = doc.createElement("div");
    this.replacementRow.className = "document-replace editor-search-replacement";
    this.replacement = input2("replace", "Replace...");
    this.replacement.dataset.editorSearchReplace = "true";
    this.replacement.className = "document-replace-input";
    this.replacement.title = "Replacement text is literal. Search options can enable \\n for a line break, \\t for a tab, and \\\\ for a backslash. Fixed-width regex replacements also support $1 and $&.";
    this.replaceButton = button("replace", "Replace\nEnter", "replace", () => replaceEditorMatch(view, false, allowed));
    this.replaceAllButton = button("replaceAll", "Replace all\nCtrl+Alt+Enter", "replace-all", () => {
      if (!replaceEditorMatch(view, true, allowed) && getSearchQuery(view.state).valid && canReplaceInEditor(view, allowed)) {
        this.feedback("No replacements made. Check the search scope and replacement limits (up to 100,000 matches).");
      }
    });
    const replaceButtons = doc.createElement("div");
    replaceButtons.className = "document-replace-buttons";
    replaceButtons.append(this.replaceButton, this.replaceAllButton);
    this.replacementRow.append(this.replacement, replaceButtons);
    this.dom.append(firstRow, this.replacementRow, options2, this.status);
    const current2 = () => !this.destroyed && this.dom.isConnected && searchPanelOpen(view.state);
    const menu = documentSearchMenu(this.dom, current2, () => this.menuOptions());
    const shortcuts = documentSearchShortcutScope(this.dom, current2, () => findNext(view), () => findPrevious(view));
    this.closeMenu = () => {
      menu();
      shortcuts();
    };
    this.dom.addEventListener("keydown", (event) => {
      if (event.isComposing || this.destroyed || !this.dom.isConnected) {
        return;
      }
      if (event.defaultPrevented) {
        return;
      }
      const field2 = event.target === this.query || event.target === this.replacement;
      if (field2 && event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey && view.state.field(replaceModeField) && !this.replacement.disabled) {
        event.preventDefault();
        event.stopPropagation();
        (event.target === this.query ? this.replacement : this.query).focus();
      } else if (field2 && event.key === "Enter" && event.altKey && !event.shiftKey) {
        if ((event.ctrlKey || event.metaKey) && event.target === this.replacement && view.state.field(replaceModeField)) {
          event.preventDefault();
          event.stopPropagation();
          replaceEditorMatch(view, true, allowed);
        } else if (!event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          event.stopPropagation();
          this.findAll();
        }
      } else if (runScopeHandlers(view, event, "search-panel")) {
        event.preventDefault();
        event.stopPropagation();
      } else if (field2 && event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        event.stopPropagation();
        if (event.shiftKey) {
          findPrevious(view);
        } else if (event.target === this.replacement && this.replacement.value) {
          replaceEditorMatch(view, false, allowed);
        } else {
          findNext(view);
        }
      }
    });
    this.sync();
  }
  view;
  allowed;
  dom;
  top = true;
  query;
  replacement;
  caseSensitive;
  regexp;
  wholeWord;
  escapeSequences;
  inSelection;
  captureSelection;
  status;
  count;
  replacementRow;
  replaceButton;
  replaceAllButton;
  closeMenu;
  destroyed = false;
  current;
  commit() {
    if (this.destroyed || !this.dom.isConnected) {
      return;
    }
    const query = new EditorSearchQuery({ search: this.query.value, replace: this.replacement.value, caseSensitive: this.caseSensitive.checked, regexp: this.regexp.checked, wholeWord: this.wholeWord.checked, literal: !this.escapeSequences.checked });
    const previous = searchInput(this.view.state);
    if (!query.input.eq(previous) || query.input.literal !== previous.literal) {
      this.view.dispatch({ effects: setSearchQuery.of(query) });
      if (!sameMatchingQuery(query.input, previous)) {
        if (getSearchQuery(this.view.state).valid) {
          navigateEditorSearch(this.view, 1);
        }
      }
    }
  }
  update(_update) {
    if (!this.destroyed) {
      this.sync();
    }
  }
  mount() {
    this.query.focus();
    this.query.select();
  }
  destroy() {
    this.destroyed = true;
    this.closeMenu();
    this.query.value = "";
    this.query.classList.toggle("mod-no-match", false);
  }
  feedback(message) {
    this.status.textContent = message ?? "";
    this.status.hidden = !message;
  }
  findAll() {
    const query = getSearchQuery(this.view.state);
    if (!findAllEditorMatches(this.view) && query.valid && !query.getCursor(this.view.state).next().done) {
      this.feedback("Find all supports up to 10,000 matching highlights. Use a longer query.");
    }
  }
  menuOptions() {
    const toggle = (label, field) => ({ label, checked: field.checked, action: () => {
      field.checked = !field.checked;
      this.commit();
    } });
    return [
      { label: "Find and replace", checked: this.view.state.field(replaceModeField), action: () => {
        this.view.dispatch({ effects: replaceMode.of(!this.view.state.field(replaceModeField)) });
        this.query.focus();
      } },
      toggle("Match case", this.caseSensitive),
      toggle("Whole word", this.wholeWord),
      toggle("Fixed-width regular expression", this.regexp),
      toggle("Interpret escape sequences", this.escapeSequences),
      { label: "In selection", checked: this.inSelection.checked, disabled: this.inSelection.disabled, action: () => {
        setSearchSelectionEnabled(this.view, !this.inSelection.checked);
        this.sync();
      } },
      { label: "Use current selection", disabled: this.captureSelection.disabled, action: () => captureSearchSelection(this.view) }
    ];
  }
  sync() {
    const state = this.view.state, query = getSearchQuery(state), input2 = searchInput(state);
    if (!input2.eq(this.current) || this.query.value !== input2.search || this.replacement.value !== input2.replace) {
      this.current = input2;
      this.query.value = input2.search;
      this.replacement.value = input2.replace;
    }
    this.caseSensitive.checked = input2.caseSensitive;
    this.regexp.checked = input2.regexp;
    this.wholeWord.checked = input2.wholeWord;
    this.escapeSequences.checked = !input2.literal;
    const scope = searchSelectionScope(state);
    this.inSelection.checked = Boolean(scope?.enabled);
    this.inSelection.disabled = !scope || scope.stale && !scope.enabled;
    const refusal2 = selectionScopeRefusal(state);
    this.captureSelection.disabled = !selectedScope(state, true);
    this.captureSelection.title = refusal2 ?? "Capture up to 64 nonempty source ranges; overlapping or touching ranges are merged.";
    const writable = canReplaceInEditor(this.view, this.allowed), expanded = state.field(replaceModeField);
    this.replacementRow.hidden = !expanded;
    this.dom.classList.toggle("mod-replace-mode", expanded);
    this.replacement.disabled = !writable;
    this.replaceButton.disabled = !writable || !query.valid;
    this.replaceAllButton.disabled = !writable || !query.valid;
    this.query.setAttribute("aria-invalid", String(Boolean(input2.search && !query.valid)));
    let count = 0, selected = 0;
    const active = editorSearchActiveMatch(state);
    if (query.valid) {
      const cursor = query.getCursor(state);
      for (let result = cursor.next(); !result.done; result = cursor.next()) {
        count++;
        if (active && result.value.from <= active.from) {
          selected = count;
        }
        if (count > MAX_COUNTED_MATCHES) {
          break;
        }
      }
    }
    documentSearchCount(this.query, this.count, selected, count, count > MAX_COUNTED_MATCHES);
    if (query instanceof EditorSearchQuery && query.validationMessage) {
      this.feedback(query.validationMessage);
      return;
    }
    if (!scope && refusal2) {
      this.feedback(refusal2);
      return;
    }
    if (input2.search && !query.valid) {
      this.feedback("Invalid regular expression.");
      return;
    }
    const details = [
      ...scope?.enabled ? ["Search in selection" + (selectionSearchRanges(scope).length > 1 ? ` (${selectionSearchRanges(scope).length} ranges)` : "")] : [],
      ...input2.caseSensitive ? ["Match case"] : [],
      ...input2.wholeWord ? ["Whole word"] : [],
      ...input2.regexp ? ["Fixed-width regular expression"] : [],
      ...!input2.literal ? ["Interpret escape sequences"] : [],
      ...expanded && !writable ? ["Replacements unavailable while this note is read-only or busy."] : []
    ];
    this.feedback(details.length ? details.join(" \xB7 ") : null);
  }
};
function editorSearch(allowed = () => true, options2 = {}) {
  const ignoreFallback = () => true;
  const bindings = options2.managed ? [
    { key: "Mod-f", run: ignoreFallback },
    { key: "Mod-h", run: ignoreFallback },
    { key: "Mod-Alt-f", run: ignoreFallback },
    { key: "F3", run: ignoreFallback, shift: ignoreFallback },
    { key: "Mod-g", run: ignoreFallback, shift: ignoreFallback }
  ] : [
    { key: "Mod-f", run: (view) => showEditorSearch(view) },
    { key: "Mod-h", mac: "Mod-Alt-f", run: (view) => showEditorSearch(view, true) },
    { key: "F3", run: findNext, shift: findPrevious }
  ];
  return [replaceModeField, selectionScopeField, selectionScopeHistory, editorSearchHighlightField, validateSearchQueries, search({ top: true, literal: true, createPanel: (view) => new EditorSearchPanel(view, allowed) }), Prec2.highest(keymap.of([
    ...bindings.map((binding) => ({ ...binding, scope: "editor search-panel", preventDefault: true })),
    { key: "Escape", run: closeSearchPanel, scope: "editor search-panel" }
  ]))];
}

// client/table-source.ts
import { markdownLanguage as markdownLanguage6 } from "@codemirror/lang-markdown";

// client/table-authoring.ts
import { EditorSelection as EditorSelection3, EditorState as EditorState5, Prec as Prec3, StateEffect as StateEffect2, StateField as StateField3, Text as Text3, Transaction as Transaction2 } from "@codemirror/state";
import { defaultKeymap, historyKeymap, invertedEffects as invertedEffects2, isolateHistory as isolateHistory5, redo, undo } from "@codemirror/commands";
import { EditorView as EditorView6, keymap as keymap2 } from "@codemirror/view";
init_menu();
init_icons();
var tableFocusEffect = StateEffect2.define();
var tableFocusState = StateField3.define({
  create: () => null,
  update(value, transaction) {
    let explicit = false;
    for (const effect of transaction.effects) {
      if (effect.is(tableFocusEffect)) {
        value = effect.value;
        explicit = true;
      }
    }
    if (value && value.source !== transaction.newDoc.toString()) {
      return null;
    }
    if (!explicit && (transaction.docChanged || transaction.selection && value && !transaction.newSelection.ranges.every((range) => range.from >= value.from && range.to <= value.to))) {
      return null;
    }
    return value;
  }
});
var tableAuthoringExtension = [tableFocusState, invertedEffects2.of((transaction) => transaction.effects.some((effect) => effect.is(tableFocusEffect)) && transaction.docChanged ? [tableFocusEffect.of(transaction.startState.field(tableFocusState, false) ?? null)] : [])];

// client/live-preview.ts
var metadata = /* @__PURE__ */ new WeakMap();
var metadataContext = Facet.define({ combine: (values) => values.length === 1 ? values[0] : null });
var metadataRefresh = StateEffect3.define();
var metadataState = StateField4.define({
  create: () => ({ revision: 0, retained: /* @__PURE__ */ new Map() }),
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(metadataRefresh) && effect.value.context === transaction.state.facet(metadataContext)) {
        return { revision: value.revision + 1, retained: effect.value.retained };
      }
    }
    return transaction.reconfigured && value.retained.size ? { revision: value.revision, retained: /* @__PURE__ */ new Map() } : value;
  }
});
function cacheFor(state) {
  let cache = metadata.get(state.doc);
  if (!cache) {
    cache = parseMarkdown(state.doc.toString());
    metadata.set(state.doc, cache);
  }
  return cache;
}
function markdownTagDecorations(state) {
  const text2 = state.doc.toString();
  const ranges = [];
  for (const { tag: tag2, position } of cacheFor(state).tags) {
    const from = position.start.offset, to = position.end.offset;
    if (from > 0 && !/\s/u.test(text2[from - 1])) {
      continue;
    }
    const attributes = { "data-markdown-tag": tag2, spellcheck: "false" };
    const tagClass = "cm-tag-" + tag2.slice(1).replace(/[^\w-]/g, "");
    ranges.push(Decoration2.mark({
      class: "cm-formatting cm-formatting-hashtag cm-hashtag cm-hashtag-begin cm-meta " + tagClass,
      attributes
    }).range(from, from + 1));
    ranges.push(Decoration2.mark({ class: "cm-hashtag cm-hashtag-end cm-meta " + tagClass, attributes }).range(from + 1, to));
  }
  return Decoration2.set(ranges, true);
}
function markdownSourceDecorations(state) {
  const cache = cacheFor(state), headings = cache.headings.map((heading) => Decoration2.line({
    class: "HyperMD-header HyperMD-header-" + heading.level
  }).range(state.doc.line(heading.position.start.line + 1).from));
  if (cache.frontmatterPosition) {
    const end = cache.frontmatterPosition.end.offset;
    for (let number = 1; number <= state.doc.lines && state.doc.line(number).from < end; number++) {
      headings.push(Decoration2.line({ class: "cm-hmd-frontmatter" }).range(state.doc.line(number).from));
    }
  }
  const codeLines = /* @__PURE__ */ new Set();
  const containers = [];
  for (const section of cache.sections.filter((section2) => ["blockquote", "bulletlist", "orderedlist"].includes(section2.type)).sort((left, right) => left.position.start.offset - right.position.start.offset)) {
    const previous = containers.at(-1), from = section.position.start.offset, to = section.position.end.offset;
    if (previous && previous.to >= from) {
      previous.to = Math.max(previous.to, to);
    } else {
      containers.push({ from, to });
    }
  }
  for (const section of cache.sections) {
    if (section.type !== "code") {
      continue;
    }
    const first = section.position.start.line + 1, last = section.position.end.line + 1;
    let low = 0, high = containers.length;
    while (low < high) {
      const middle = low + high >> 1;
      if (containers[middle].from <= section.position.start.offset) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    const nested = low > 0 && containers[low - 1].to >= section.position.end.offset;
    for (let number = first; number <= last; number++) {
      if (codeLines.has(number)) {
        continue;
      }
      codeLines.add(number);
      const classes = ["HyperMD-codeblock"];
      if (number === first) {
        classes.push("HyperMD-codeblock-begin");
      }
      if (number === last) {
        classes.push("HyperMD-codeblock-end");
      }
      if (nested) {
        classes.push("HyperMD-codeblock-container");
      }
      headings.push(Decoration2.line({ class: classes.join(" ") }).range(state.doc.line(number).from));
    }
  }
  return markdownTagDecorations(state).update({ add: headings, sort: true });
}
function markdownTags(owner) {
  const field = StateField4.define({
    create: markdownSourceDecorations,
    update: (value, transaction) => transaction.docChanged ? markdownSourceDecorations(transaction.state) : value,
    provide: (field2) => EditorView7.decorations.from(field2)
  });
  const follow = (event) => {
    const target = event.target instanceof Element ? event.target.closest("[data-markdown-tag]") : null;
    if (!target || event.button > 1 || !(owner.getEditingMode() === "live-preview" || event.ctrlKey || event.metaKey || event.button === 1)) {
      return false;
    }
    const tag2 = target.dataset.markdownTag;
    if (!tag2) {
      return false;
    }
    event.preventDefault();
    openTagSearch(owner.leaf.app, tag2).catch(reportError);
    return true;
  };
  return [field, EditorView7.domEventHandlers({
    mousedown(event) {
      const target = event.target instanceof Element ? event.target.closest("[data-markdown-tag]") : null;
      if (!target || event.button > 1 || !(owner.getEditingMode() === "live-preview" || event.ctrlKey || event.metaKey || event.button === 1)) {
        return false;
      }
      event.preventDefault();
      return true;
    },
    click: follow,
    auxclick: follow
  })];
}
var liveCodeFocusChanged = StateEffect3.define();
var liveCodePointerChanged = StateEffect3.define();

// client/editor-spellcheck.ts
init_contracts();
init_menu();
import { Prec as Prec5 } from "@codemirror/state";
import { EditorView as EditorView11 } from "@codemirror/view";

// client/editor-preferences.ts
import { EditorState as EditorState7 } from "@codemirror/state";
import { crosshairCursor, drawSelection, dropCursor, EditorView as EditorView10, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap as keymap4, lineNumbers, rectangularSelection } from "@codemirror/view";
import { bracketMatching, HighlightStyle, indentOnInput, indentUnit, syntaxHighlighting } from "@codemirror/language";
import { tags as tags3 } from "@lezer/highlight";
import { defaultKeymap as defaultKeymap2, history, historyKeymap as historyKeymap2 } from "@codemirror/commands";
import { autocompletion, completionKeymap } from "@codemirror/autocomplete";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import { lintKeymap } from "@codemirror/lint";

// client/editor-folding.ts
import { EditorState as EditorState6, Facet as Facet2 } from "@codemirror/state";
import { codeFolding, ensureSyntaxTree, foldable, foldedRanges, foldEffect, foldKeymap, foldService, language, StreamLanguage as StreamLanguage3, syntaxTree as syntaxTree3, syntaxTreeAvailable, unfoldCode, unfoldEffect } from "@codemirror/language";
import { EditorView as EditorView8, GutterMarker, gutter } from "@codemirror/view";
var MAX_FOLDING_DOCUMENT = 1048576;
var defaultPreferences = Object.freeze({ foldHeading: true, foldIndent: true });
var editorFoldingPreferences = Facet2.define({ combine: (values) => values[0] ?? defaultPreferences });
var markdownStates = /* @__PURE__ */ new WeakMap();
var foldingUpdates = /* @__PURE__ */ new WeakMap();
function foldingUpdate(state) {
  let token = foldingUpdates.get(state);
  if (!token) {
    token = {};
    foldingUpdates.set(state, token);
  }
  return token;
}
function markdownFolds(state) {
  const document2 = state.doc;
  let retained = markdownStates.get(document2);
  if (document2.length > MAX_FOLDING_DOCUMENT) {
    const value2 = retained?.fallback ?? { state: null, tree: null, frontmatterTo: 0 };
    if (!retained) {
      markdownStates.set(document2, { frontmatterTo: 0, fallback: value2 });
    }
    return value2;
  }
  if (!retained) {
    let frontmatterTo = 0;
    if (document2.line(1).text === "---") {
      const closing = /\n(?:---|\.\.\.)(?=\n|$)/.exec(document2.sliceString(0));
      frontmatterTo = closing ? closing.index + closing[0].length : document2.length;
    }
    retained = { frontmatterTo };
    markdownStates.set(document2, retained);
  }
  if (state.facet(language) === markdownSupport.language && syntaxTreeAvailable(state, document2.length)) {
    const tree2 = ensureSyntaxTree(state, document2.length, 50);
    if (tree2) {
      if (retained.canonical?.tree !== tree2) {
        retained.canonical = { state: null, tree: tree2, frontmatterTo: retained.frontmatterTo };
      }
      return retained.canonical;
    }
  }
  if (retained.fallback?.tree) {
    return retained.fallback;
  }
  const update = foldingUpdate(state);
  if (retained.pendingUpdate === update && retained.fallback) {
    return retained.fallback;
  }
  const initial = retained.fallback?.state ?? EditorState6.create({ doc: document2, extensions: [markdownSupport] });
  const tree = ensureSyntaxTree(initial, document2.length, 50);
  const value = { state: tree ? initial.update({}).state : initial, tree, frontmatterTo: retained.frontmatterTo };
  retained.fallback = value;
  retained.pendingUpdate = tree ? void 0 : update;
  return value;
}
function pendingMarkdownFolds(state) {
  if (state.doc.length > MAX_FOLDING_DOCUMENT || state.facet(language) === markdownSupport.language && syntaxTreeAvailable(state, state.doc.length)) {
    return false;
  }
  const pending = markdownStates.get(state.doc)?.fallback;
  return Boolean(pending?.state && !pending.tree);
}
function editorFoldKind(state, from) {
  if (!Number.isInteger(from) || from < 0 || from > state.doc.length) {
    return "unknown";
  }
  const parsed = markdownFolds(state), line = state.doc.lineAt(from);
  if (!parsed.tree) {
    return "unknown";
  }
  if (line.from <= parsed.frontmatterTo && parsed.frontmatterTo > 0) {
    return "other";
  }
  let kind = "other";
  for (let node = parsed.tree.resolveInner(line.to, -1); node; node = node.parent) {
    if (["Frontmatter", "FencedCode", "CodeBlock", "HTMLBlock", "Table"].includes(node.name)) {
      return "other";
    }
    if (node.from < line.from || kind !== "other") {
      continue;
    }
    if (/^(?:ATX|Setext)Heading[1-6]$/.test(node.name)) {
      kind = "heading";
    }
    if (node.name === "ListItem") {
      kind = "list";
    }
  }
  return kind;
}
function editorFoldAllowed(state, from) {
  const preferences = state.facet(editorFoldingPreferences);
  if (preferences.foldHeading !== false && preferences.foldIndent !== false) {
    return true;
  }
  const kind = editorFoldKind(state, from);
  return kind === "heading" ? preferences.foldHeading !== false : kind === "list" ? preferences.foldIndent !== false : kind !== "unknown";
}
var markdownStreamFolding = foldService.of((state, from, to) => {
  if (!(state.facet(language) instanceof StreamLanguage3)) {
    return null;
  }
  const parsed = markdownFolds(state);
  return parsed.tree && parsed.state ? foldable(parsed.state, from, to) : null;
});
function availableEditorFold(state, from, to) {
  const range = foldable(state, from, to);
  return range && editorFoldAllowed(state, range.from) ? range : null;
}
function announceFold(state, range, fold = true) {
  const from = state.doc.lineAt(range.from).number, to = state.doc.lineAt(range.to).number;
  return EditorView8.announce.of(`${state.phrase(fold ? "Folded lines" : "Unfolded lines")} ${from} ${state.phrase("to")} ${to}.`);
}
function foldEditorCode(view) {
  const visited = /* @__PURE__ */ new Set();
  for (const { head } of view.state.selection.ranges) {
    const line = view.state.doc.lineAt(head);
    if (visited.has(line.from)) {
      continue;
    }
    visited.add(line.from);
    const range = availableEditorFold(view.state, line.from, line.to);
    if (range) {
      view.dispatch({ effects: [foldEffect.of(range), announceFold(view.state, range)] });
      return true;
    }
  }
  return false;
}
function foldAllEditor(view) {
  const effects = [], state = view.state;
  for (let offset = 0; offset < state.doc.length; ) {
    const line = state.doc.lineAt(offset), range = availableEditorFold(state, line.from, line.to);
    if (range) {
      effects.push(foldEffect.of(range));
    }
    offset = (range ? state.doc.lineAt(range.to) : line).to + 1;
  }
  if (effects.length) {
    view.dispatch({ effects });
  }
  return effects.length > 0;
}
var editorFoldKeymap = foldKeymap.map((binding) => ({
  ...binding,
  run: binding.key === "Ctrl-Shift-[" ? foldEditorCode : binding.key === "Ctrl-Alt-[" ? foldAllEditor : binding.run
}));
function toggleEditorFold(view) {
  return unfoldCode(view) || foldEditorCode(view);
}
function foldedOnLine(state, from, to) {
  let result = null;
  foldedRanges(state).between(from, to, (start, end) => {
    if (start >= from && start <= to) {
      result = { from: start, to: end };
      return false;
    }
  });
  return result;
}
var permittedFolds = EditorState6.transactionFilter.of((transaction) => {
  const state = transaction.state, preferences = state.facet(editorFoldingPreferences);
  if (preferences.foldHeading !== false && preferences.foldIndent !== false) {
    return transaction;
  }
  const effects = transaction.effects.filter((effect) => !effect.is(foldEffect) || editorFoldAllowed(state, effect.value.from));
  foldedRanges(state).between(0, state.doc.length, (from, to) => {
    if (!editorFoldAllowed(state, from)) {
      effects.push(unfoldEffect.of({ from, to }));
    }
  });
  return effects.length === transaction.effects.length && effects.every((effect, index) => effect === transaction.effects[index]) ? transaction : { ...transaction, effects };
});
var EditorFoldMarker = class extends GutterMarker {
  constructor(open, kind, line = 0) {
    super();
    this.open = open;
    this.kind = kind;
    this.line = line;
  }
  open;
  kind;
  line;
  eq(other) {
    return this.open === other.open && this.kind === other.kind && this.line === other.line;
  }
  toDOM(view) {
    const element3 = view.dom.ownerDocument.createElement("span");
    element3.textContent = this.open ? "\u2304" : "\u203A";
    element3.dataset.editorFoldMarker = this.kind;
    element3.dataset.editorFoldOpen = String(this.open);
    element3.dataset.editorFoldLine = String(this.line);
    element3.setAttribute("role", "button");
    element3.setAttribute("aria-label", (this.open ? "Fold " : "Unfold ") + (this.kind === "heading" ? "heading" : this.kind === "list" ? "list" : "section"));
    element3.title = element3.getAttribute("aria-label");
    return element3;
  }
};
var editorFolding = [
  codeFolding(),
  permittedFolds,
  gutter({
    class: "cm-foldGutter cm-editor-fold-gutter",
    lineMarker(view, line) {
      const folded = foldedOnLine(view.state, line.from, line.to), range = folded ?? availableEditorFold(view.state, line.from, line.to);
      return range ? new EditorFoldMarker(!folded, editorFoldKind(view.state, range.from), view.state.doc.lineAt(range.from).number) : null;
    },
    initialSpacer: () => new EditorFoldMarker(false, "other"),
    // A pending independent parse can advance while a stream tree stays unchanged.
    lineMarkerChange: (update) => update.docChanged || update.startState.facet(editorFoldingPreferences) !== update.state.facet(editorFoldingPreferences) || foldedRanges(update.startState) !== foldedRanges(update.state) || syntaxTree3(update.startState) !== syntaxTree3(update.state) || update.startState !== update.state && pendingMarkdownFolds(update.state),
    domEventHandlers: { click(view, line, event) {
      if (event.button !== 0) {
        return false;
      }
      const folded = foldedOnLine(view.state, line.from, line.to), range = folded ?? availableEditorFold(view.state, line.from, line.to);
      if (!range) {
        return false;
      }
      event.preventDefault();
      view.dispatch({ effects: [folded ? unfoldEffect.of(range) : foldEffect.of(range), announceFold(view.state, range, !folded)] });
      return true;
    } }
  }),
  EditorView8.theme({
    ".cm-foldGutter.cm-editor-fold-gutter": { display: "flex !important", minWidth: "1em" },
    ".cm-editor-fold-gutter span": { cursor: "pointer", padding: "0 2px", color: "var(--text-muted)" }
  })
];

// client/editor-typing.ts
import { Facet as Facet3, Prec as Prec4 } from "@codemirror/state";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { insertNewlineContinueMarkup, markdownKeymap } from "@codemirror/lang-markdown";
import { keymap as keymap3 } from "@codemirror/view";

// client/editor-markdown-pairing.ts
import { EditorSelection as EditorSelection4, StateEffect as StateEffect4, StateField as StateField5 } from "@codemirror/state";
import { isolateHistory as isolateHistory7 } from "@codemirror/commands";
import { ensureSyntaxTree as ensureSyntaxTree2, language as language2 } from "@codemirror/language";
import { EditorView as EditorView9 } from "@codemirror/view";
var MAX_MARKDOWN_PAIR_DOCUMENT = 262144;
var MAX_MARKDOWN_PAIR_NODES = 16384;
var MAX_MARKDOWN_PAIR_CONTEXTS = 4096;
var MAX_MARKDOWN_PAIR_SELECTIONS = 64;
var MAX_MARKDOWN_PAIR_SELECTION = 4096;
var MAX_MARKDOWN_PAIR_SELECTED = 16384;
var MAX_MARKDOWN_GENERATED_PAIRS = 128;
var MAX_MARKDOWN_PAIR_WIDTH = 3;
var parseMilliseconds = 20;
var contexts = /* @__PURE__ */ new WeakMap();
var protectedNames = /* @__PURE__ */ new Set(["Frontmatter", "FencedCode", "CodeBlock", "InlineCode", "HTMLBlock", "HTMLTag", "CommentBlock", "Link", "Image", "Autolink", "URL"]);
var word = /[\p{L}\p{N}\p{M}_]/u;
var nextPair = 1;
var addPair = StateEffect4.define({ map: (value, changes) => ({ ...value, open: changes.mapPos(value.open, 1), close: changes.mapPos(value.close, 1) }) });
var removePairs = StateEffect4.define();
function escaped(source, position) {
  let count = 0;
  for (let index = position - 1; index >= 0 && source[index] === "\\"; index--) count++;
  return count % 2 === 1;
}
function nextUnescaped(source, token, from, to = source.length) {
  let index = source.indexOf(token, from);
  while (index >= 0 && index < to) {
    if (!escaped(source, index)) return index;
    index = source.indexOf(token, index + token.length);
  }
  return -1;
}
function context(state) {
  const activeLanguage = state.facet(language2);
  if (state.doc.length > MAX_MARKDOWN_PAIR_DOCUMENT || activeLanguage?.name !== "markdown") return null;
  const previous = contexts.get(state.doc);
  if (previous?.language === activeLanguage) return previous.value;
  const retain = (value) => {
    contexts.set(state.doc, { language: activeLanguage, value });
    return value;
  };
  const tree = ensureSyntaxTree2(state, state.doc.length, parseMilliseconds);
  if (!tree || tree.length !== state.doc.length) {
    return retain(null);
  }
  const ignored = [], cursor = tree.cursor();
  let nodes2 = 0;
  do {
    if (++nodes2 > MAX_MARKDOWN_PAIR_NODES) {
      return retain(null);
    }
    if (protectedNames.has(cursor.name)) {
      if (ignored.length >= MAX_MARKDOWN_PAIR_CONTEXTS) return retain(null);
      ignored.push({ from: cursor.from, to: cursor.to });
    }
  } while (cursor.next());
  const source = state.doc.toString();
  if (/[\uD800-\uDFFF]/u.test(source)) return retain(null);
  if (/^\ufeff?---$/.test(state.doc.line(1).text)) {
    const start = state.doc.line(1).to, closing = /\n(?:---|\.\.\.)(?=\n|$)/.exec(source.slice(start));
    ignored.push({ from: 0, to: closing ? start + closing.index + closing[0].length : source.length });
  }
  if (ignored.length > MAX_MARKDOWN_PAIR_CONTEXTS) return retain(null);
  ignored.sort((a, b) => a.from - b.from || b.to - a.to);
  const original = ignored.slice();
  let protectedIndex = 0;
  for (let index = 0; index < source.length; ) {
    while (original[protectedIndex] && original[protectedIndex].to <= index) protectedIndex++;
    if (original[protectedIndex]?.from <= index) {
      index = Math.max(index + 1, original[protectedIndex].to);
      continue;
    }
    if (source[index] === "\\") {
      index += 2;
      continue;
    }
    let to = index;
    if (source.startsWith("%%", index)) {
      const end = nextUnescaped(source, "%%", index + 2);
      to = end < 0 ? source.length : end + 2;
    } else if (source.startsWith("$$", index)) {
      const end = nextUnescaped(source, "$$", index + 2);
      to = end < 0 ? source.length : end + 2;
    } else if (source[index] === "$" && !/[\s\d]/.test(source[index + 1] ?? "x")) {
      const newline = source.indexOf("\n", index), lineEnd = newline < 0 ? source.length : newline;
      const end = nextUnescaped(source, "$", index + 1, lineEnd);
      to = end < 0 ? lineEnd : end + 1;
    } else if (source.startsWith("[[", index)) {
      const newline = source.indexOf("\n", index), lineEnd = newline < 0 ? source.length : newline;
      const end = nextUnescaped(source, "]]", index + 2, lineEnd);
      to = end < 0 ? lineEnd : end + 2;
    }
    if (to > index) {
      if (ignored.length >= MAX_MARKDOWN_PAIR_CONTEXTS) {
        return retain(null);
      }
      ignored.push({ from: index, to });
      index = to;
    } else index++;
  }
  ignored.sort((a, b) => a.from - b.from || a.to - b.to);
  return retain({ source, ignored });
}
function prose(state, value, from, to) {
  const boundary = (position) => !(position > 0 && /[\uD800-\uDBFF]/.test(value.source[position - 1]) && /[\uDC00-\uDFFF]/.test(value.source[position] ?? ""));
  if (!boundary(from) || !boundary(to)) return false;
  if (state.doc.lineAt(from).number !== state.doc.lineAt(to).number || state.doc.lineAt(from).length > MAX_MARKDOWN_PAIR_SELECTION) return false;
  if (escaped(value.source, from) || from !== to && escaped(value.source, to)) return false;
  return !value.ignored.some((range) => from === to ? range.from <= from && from <= range.to : from < range.to && range.from < to);
}
function character(source, position, before = false) {
  return before ? Array.from(source.slice(Math.max(0, position - 2), position)).at(-1) ?? "" : Array.from(source.slice(position, position + 2))[0] ?? "";
}
function doubleMarker(marker) {
  return marker === "~" || marker === "=";
}
function structuralPrefix(state, position) {
  const line = state.doc.lineAt(position);
  if (position - line.from > MAX_MARKDOWN_PAIR_SELECTION) return true;
  const prefix = state.doc.sliceString(line.from, position), space = (at) => prefix[at] === " " || prefix[at] === "	";
  let index = 0;
  while (index < prefix.length) {
    while (space(index)) index++;
    if (index === prefix.length) return true;
    if (prefix[index] === ">") {
      index++;
      continue;
    }
    if (prefix[index] === "-" || prefix[index] === "+" || prefix[index] === "*") {
      index++;
    } else {
      const start = index;
      while (index - start < 9 && prefix[index] >= "0" && prefix[index] <= "9") index++;
      if (index === start || prefix[index] !== "." && prefix[index] !== ")") return false;
      index++;
    }
    if (!space(index)) return false;
  }
  return true;
}
function available(view) {
  return !view.state.readOnly && view.state.facet(EditorView9.editable) && !view.composing && !view.compositionStarted;
}
function validPair(state, pair) {
  const token = pair.marker.repeat(pair.width);
  return pair.open >= 0 && pair.open + pair.width <= pair.close && pair.close + pair.width <= state.doc.length && state.doc.lineAt(pair.open).number === state.doc.lineAt(pair.close).number && state.doc.sliceString(pair.open, pair.open + pair.width) === token && state.doc.sliceString(pair.close, pair.close + pair.width) === token;
}
var generated = StateField5.define({
  create: () => [],
  update(value, transaction) {
    if (transaction.state.doc.length > MAX_MARKDOWN_PAIR_DOCUMENT) return [];
    let pairs = transaction.docChanged && !transaction.isUserEvent("input.type") && !transaction.isUserEvent("delete.backward") ? [] : value.map((pair) => ({ ...pair, open: transaction.changes.mapPos(pair.open, 1), close: transaction.changes.mapPos(pair.close, 1) })).filter((pair) => validPair(transaction.state, pair));
    for (const effect of transaction.effects) {
      if (effect.is(removePairs)) pairs = pairs.filter((pair) => !effect.value.includes(pair.id));
      else if (effect.is(addPair) && validPair(transaction.state, effect.value)) pairs.push(effect.value);
    }
    return pairs.slice(-MAX_MARKDOWN_GENERATED_PAIRS);
  }
});
var input = EditorView9.inputHandler.of((view, from, to, text2) => {
  const state = view.state, selection = state.selection;
  if (!available(view) || !state.field(generated, false) || from !== selection.main.from || to !== selection.main.to || selection.ranges.length > MAX_MARKDOWN_PAIR_SELECTIONS || text2.length > 64 || text2 !== "*" && text2 !== "_" && text2 !== "~" && text2 !== "=" && !/^[ \t]+$/.test(text2)) return false;
  const parsed = context(state);
  if (!parsed) return false;
  let selected = 0;
  for (const range of selection.ranges) {
    selected += range.to - range.from;
    if (range.to - range.from > MAX_MARKDOWN_PAIR_SELECTION || selected > MAX_MARKDOWN_PAIR_SELECTED || !prose(state, parsed, range.from, range.to)) return false;
  }
  const marker = text2 === "*" || text2 === "_" || text2 === "~" || text2 === "=" ? text2 : null, tracked = state.field(generated);
  let refused = false;
  const changes = state.changeByRange((range) => {
    const pair = tracked.find((pair2) => range.empty && range.head === pair2.close && (marker === null || pair2.marker === marker));
    if (pair) {
      const empty = pair.open + pair.width === pair.close;
      if (!marker) {
        const markerRun = state.doc.sliceString(pair.open, pair.close) === pair.marker.repeat(pair.close - pair.open);
        if (!empty && !markerRun) {
          refused = true;
          return { range };
        }
        return { changes: { from: range.head, to: pair.close + pair.width, insert: text2 }, range: EditorSelection4.cursor(range.head + text2.length), effects: removePairs.of([pair.id]) };
      }
      if (empty && pair.width < (doubleMarker(marker) ? 2 : MAX_MARKDOWN_PAIR_WIDTH)) {
        return {
          changes: { from: range.head, insert: marker + marker },
          range: EditorSelection4.cursor(range.head + 1),
          effects: [removePairs.of([pair.id]), addPair.of({ id: nextPair++, marker, open: pair.open, close: pair.close + 1, width: pair.width + 1 })]
        };
      }
      if (empty && doubleMarker(marker)) {
        return { changes: { from: range.head, to: pair.close + pair.width, insert: marker }, range: EditorSelection4.cursor(range.head + 1), effects: removePairs.of([pair.id]) };
      }
      const effects = [removePairs.of([pair.id])];
      if (pair.width > 1) effects.push(addPair.of({ ...pair, close: pair.close + 1, width: pair.width - 1 }));
      return { range: EditorSelection4.cursor(range.head + 1), effects };
    }
    if (!marker) {
      refused = true;
      return { range };
    }
    const before = character(parsed.source, range.from, true), after = character(parsed.source, range.to);
    if (!range.empty) {
      const content = state.doc.sliceString(range.from, range.to);
      if (/^\s|\s$/u.test(content) || (marker === "_" || doubleMarker(marker)) && (word.test(before) || word.test(after))) {
        refused = true;
        return { range };
      }
      if (doubleMarker(marker)) {
        const enclosing = tracked.find((pair2) => pair2.marker === marker && pair2.open + pair2.width === range.from && pair2.close === range.to);
        if (enclosing?.width === 2 || state.doc.sliceString(Math.max(0, range.from - 2), range.from) === marker + marker && state.doc.sliceString(range.to, range.to + 2) === marker + marker) {
          refused = true;
          return { range };
        }
        if (enclosing) {
          return {
            changes: [{ from: range.from, insert: marker }, { from: range.to, insert: marker }],
            range: EditorSelection4.range(range.anchor + 1, range.head + 1),
            effects: [removePairs.of([enclosing.id]), addPair.of({ id: nextPair++, marker, open: enclosing.open, close: range.to + 1, width: 2 })]
          };
        }
      }
      return {
        changes: [{ from: range.from, insert: marker }, { from: range.to, insert: marker }],
        range: EditorSelection4.range(range.anchor + 1, range.head + 1),
        effects: addPair.of({ id: nextPair++, marker, open: range.from, close: range.to + 1, width: 1 })
      };
    }
    if (doubleMarker(marker)) {
      const open = range.head - 1, previous = open < 0 ? "" : character(parsed.source, open, true);
      if (before !== marker || word.test(previous) || word.test(after) || previous === marker || after === marker || !prose(state, parsed, open, range.to) || structuralPrefix(state, open)) {
        refused = true;
        return { range };
      }
      return {
        changes: { from: range.head, insert: marker.repeat(3) },
        range: EditorSelection4.cursor(range.head + 1),
        effects: addPair.of({ id: nextPair++, marker, open, close: range.head + 1, width: 2 })
      };
    }
    if (word.test(before) || word.test(after) || before === marker || after === marker) {
      refused = true;
      return { range };
    }
    return {
      changes: { from: range.head, insert: marker + marker },
      range: EditorSelection4.cursor(range.head + 1),
      effects: addPair.of({ id: nextPair++, marker, open: range.head, close: range.head + 1, width: 1 })
    };
  });
  if (refused) return false;
  view.dispatch(state.update(changes, { scrollIntoView: true, userEvent: "input.type", annotations: selection.ranges.some((range) => !range.empty) ? isolateHistory7.of("full") : [] }));
  return true;
});
var deleteMarkdownPair = (view) => {
  const state = view.state, tracked = state.field(generated, false);
  if (!available(view) || !tracked || state.selection.ranges.length > MAX_MARKDOWN_PAIR_SELECTIONS) return false;
  const parsed = context(state);
  if (!parsed) return false;
  let refused = false;
  const changes = state.changeByRange((range) => {
    const pair = tracked.find((pair2) => range.empty && range.head === pair2.close && pair2.open + pair2.width === pair2.close);
    if (!pair || !prose(state, parsed, range.from, range.to)) {
      refused = true;
      return { range };
    }
    const effects = [removePairs.of([pair.id])];
    if (pair.width > 1) effects.push(addPair.of({ ...pair, close: pair.close - 1, width: pair.width - 1 }));
    return { changes: { from: range.head - 1, to: range.head + 1 }, range: EditorSelection4.cursor(range.head - 1), effects };
  });
  if (refused) return false;
  view.dispatch(state.update(changes, { scrollIntoView: true, userEvent: "delete.backward" }));
  return true;
};
var editorMarkdownPairKeymap = [{ key: "Backspace", run: deleteMarkdownPair }];
function markdownPairing() {
  return [generated, input];
}

// client/editor-typing.ts
var defaults = Object.freeze({ autoPairBrackets: true, autoPairMarkdown: true, smartIndentList: true });
var editorTypingPreferences = Facet3.define({ combine: (values) => values[0] ?? defaults });
function available2(view) {
  return !view.state.readOnly && !view.composing && !view.compositionStarted;
}
var smartMarkdownEnter = (view) => available2(view) && view.state.facet(editorTypingPreferences).smartIndentList !== false ? insertNewlineContinueMarkup(view) : false;
var markdownBindings = markdownKeymap.map((binding) => ({ ...binding, run: binding.key === "Enter" ? smartMarkdownEnter : binding.run ? ((view) => available2(view) && binding.run(view)) : void 0 }));
var editorBracketKeymap = closeBracketsKeymap.map((binding) => ({ ...binding, run: (view) => available2(view) && view.state.facet(editorTypingPreferences).autoPairBrackets !== false && Boolean(binding.run?.(view)) }));
function editorTyping(preferences) {
  const values = { autoPairBrackets: preferences.autoPairBrackets !== false, autoPairMarkdown: preferences.autoPairMarkdown !== false, smartIndentList: preferences.smartIndentList !== false };
  return [
    editorTypingPreferences.of(values),
    values.autoPairBrackets ? closeBrackets() : [],
    values.autoPairMarkdown ? markdownPairing() : [],
    // Markdown's former high-priority keymap keeps its precedence. Pair deletion
    // stays in the base keymap so a plugin's high-priority Backspace still wins.
    Prec4.high(keymap3.of(markdownBindings))
  ];
}

// client/editor-preferences.ts
var EDITOR_PREFERENCE_DEFAULTS = Object.freeze({
  showLineNumber: false,
  lineWrap: true,
  readableLineLength: true,
  tabSize: 4,
  useTab: false,
  foldHeading: true,
  foldIndent: true,
  autoPairBrackets: true,
  autoPairMarkdown: true,
  smartIndentList: true
});
var EDITOR_PREFERENCE_KEYS = Object.freeze(Object.keys(EDITOR_PREFERENCE_DEFAULTS));
function editorPreference(key, value) {
  const valid = value === void 0 || (key === "tabSize" ? Number.isInteger(value) && value >= 2 && value <= 8 : typeof value === "boolean");
  return { value: valid && value !== void 0 ? value : EDITOR_PREFERENCE_DEFAULTS[key], valid };
}
function readEditorPreferences(editor) {
  const configuration = editor.editorComponent?.app.configuration;
  const read = (key) => {
    try {
      return editorPreference(key, configuration?.get("app", key)).value;
    } catch {
      return EDITOR_PREFERENCE_DEFAULTS[key];
    }
  };
  return { showLineNumber: read("showLineNumber"), lineWrap: read("lineWrap"), readableLineLength: read("readableLineLength"), tabSize: read("tabSize"), useTab: read("useTab"), foldHeading: read("foldHeading"), foldIndent: read("foldIndent"), autoPairBrackets: read("autoPairBrackets"), autoPairMarkdown: read("autoPairMarkdown"), smartIndentList: read("smartIndentList") };
}
var editorHighlightStyle = HighlightStyle.define([
  { tag: tags3.heading, class: "cm-header" },
  { tag: tags3.strong, class: "cm-strong" },
  { tag: tags3.emphasis, class: "cm-em" },
  { tag: tags3.strikethrough, class: "cm-strikethrough" },
  { tag: tags3.link, class: "cm-link" },
  { tag: tags3.url, class: "cm-url" },
  { tag: tags3.processingInstruction, class: "cm-formatting" },
  { tag: tags3.monospace, class: "cm-monospace" },
  { tag: tags3.comment, class: "cm-comment" },
  { tag: tags3.keyword, class: "cm-keyword" },
  { tag: [tags3.atom, tags3.bool, tags3.literal], class: "cm-atom" },
  { tag: tags3.number, class: "cm-number" },
  { tag: tags3.string, class: "cm-string" },
  { tag: [tags3.regexp, tags3.escape, tags3.character], class: "cm-string-2" },
  { tag: [tags3.typeName, tags3.namespace, tags3.className], class: "cm-type" },
  { tag: [tags3.variableName, tags3.labelName], class: "cm-variable" },
  { tag: tags3.propertyName, class: "cm-property" },
  { tag: tags3.attributeName, class: "cm-attribute" },
  { tag: [tags3.function(tags3.variableName), tags3.function(tags3.propertyName)], class: "cm-function" },
  { tag: tags3.tagName, class: "cm-tag" },
  { tag: tags3.operator, class: "cm-operator" },
  { tag: tags3.punctuation, class: "cm-punctuation" },
  { tag: tags3.meta, class: "cm-meta" },
  { tag: tags3.inserted, class: "cm-inserted" },
  { tag: tags3.deleted, class: "cm-deleted" },
  { tag: tags3.invalid, class: "cm-error" }
]);
var editorBaseSetup = [
  highlightSpecialChars(),
  history(),
  editorFolding,
  drawSelection(),
  dropCursor(),
  EditorState7.allowMultipleSelections.of(true),
  indentOnInput(),
  syntaxHighlighting(editorHighlightStyle, { fallback: true }),
  bracketMatching(),
  autocompletion(),
  rectangularSelection(),
  crosshairCursor(),
  highlightActiveLine(),
  highlightSelectionMatches(),
  keymap4.of([...editorMarkdownPairKeymap, ...editorBracketKeymap, ...defaultKeymap2, ...searchKeymap, ...historyKeymap2, ...editorFoldKeymap, ...completionKeymap, ...lintKeymap])
];
function editorPreferences(preferences) {
  return [
    preferences.showLineNumber ? [lineNumbers(), highlightActiveLineGutter()] : [],
    preferences.lineWrap ? EditorView10.lineWrapping : [],
    EditorState7.tabSize.of(preferences.tabSize),
    indentUnit.of(preferences.useTab ? "	" : " ".repeat(preferences.tabSize)),
    editorFoldingPreferences.of({ foldHeading: preferences.foldHeading !== false, foldIndent: preferences.foldIndent !== false }),
    editorTyping(preferences),
    EditorView10.editorAttributes.of({
      "data-editor-line-numbers": String(preferences.showLineNumber),
      "data-editor-line-wrap": String(preferences.lineWrap),
      "data-editor-readable-width": String(preferences.readableLineLength),
      "data-editor-tab-size": String(preferences.tabSize),
      "data-editor-use-tabs": String(preferences.useTab),
      "data-editor-fold-headings": String(preferences.foldHeading !== false),
      "data-editor-fold-lists": String(preferences.foldIndent !== false),
      "data-editor-auto-pairs": String(preferences.autoPairBrackets !== false),
      "data-editor-markdown-pairs": String(preferences.autoPairMarkdown !== false),
      "data-editor-smart-lists": String(preferences.smartIndentList !== false)
    }),
    EditorView10.theme({ ".cm-content": { maxWidth: preferences.readableLineLength ? "var(--file-line-width)" : "none" } })
  ];
}

// client/editor-spellcheck.ts
init_dom();
var SPELLCHECK_CHANNEL = "slopsidian:spellcheck";
var MAX_SPELLING_SOURCE = 1048576;
function spellcheckPreference(value) {
  return { enabled: value === void 0 || value === true, valid: value === void 0 || typeof value === "boolean" };
}
function editorSpellcheckEnabled(editor) {
  const owner = editor.editorComponent;
  if (!owner) {
    return false;
  }
  try {
    return spellcheckPreference(owner.app.configuration.get("app", "spellcheck")).enabled;
  } catch {
    return false;
  }
}
function nativeSpellingInDocument(document2) {
  if (!document2 || getBrowserHost()) {
    return null;
  }
  try {
    const win = document2.defaultView;
    const load = win?.require ?? (typeof __require === "function" ? __require : null);
    return load?.("electron").ipcRenderer ?? null;
  } catch {
    return null;
  }
}
function nativeSpelling(editor) {
  return nativeSpellingInDocument(editor.cm.dom.ownerDocument);
}
var contexts2 = /* @__PURE__ */ new WeakMap();
var SpellingRequestOwner = class {
  generation = 0;
  latest = null;
  invalidate() {
    this.latest = null;
    return ++this.generation;
  }
  isCurrent(generation) {
    return generation === this.generation;
  }
  begin(generation) {
    if (generation !== this.generation) {
      return null;
    }
    return this.latest = {};
  }
  finish(generation, token) {
    if (generation !== this.generation || this.latest !== token) {
      return false;
    }
    this.latest = null;
    return true;
  }
};
var requests = /* @__PURE__ */ new WeakMap();
function invalidateEditorSpellcheck(editor) {
  requests.get(editor)?.invalidate();
  contexts2.delete(editor);
}
function current(source) {
  const { editor, owner } = source, app = owner.app;
  return Boolean(owner.isLoaded && owner.file === source.file && app.vault.rootPath === source.root && source.file && app.vault.getFileByPath(source.file.path) === source.file && app.workspace.activeLeaf === owner.leaf && owner.getMode() === "source" && editor.cm.state.doc === source.document && editor.cm.dom.isConnected && source.request.isCurrent(source.generation) && editorSpellcheckEnabled(editor) && !editor.cm.composing && editor.canReplace());
}
function editorSpellcheck(editor, enabled) {
  const request = requests.get(editor) ?? new SpellingRequestOwner();
  requests.set(editor, request);
  const generation = request.invalidate();
  contexts2.delete(editor);
  return [Prec5.highest(EditorView11.contentAttributes.of((view) => ({
    spellcheck: String(enabled && !view.state.readOnly && view.state.facet(EditorView11.editable)),
    "data-editor-spellcheck": String(enabled)
  }))), EditorView11.domEventHandlers({ contextmenu(event, view) {
    const token = request.begin(generation);
    if (!token) {
      return false;
    }
    contexts2.delete(editor);
    const owner = editor.editorComponent;
    if (!owner || !enabled || !event.isTrusted || !(event.target instanceof view.dom.ownerDocument.defaultView.Node) || !view.contentDOM.contains(event.target) || !editor.canReplace() || view.composing) {
      return false;
    }
    if (getBrowserHost() && event.altKey) {
      event.stopPropagation();
      return false;
    }
    const ipc2 = nativeSpelling(editor);
    if (!ipc2 || view.state.doc.length > MAX_SPELLING_SOURCE) {
      return false;
    }
    const offset = view.posAtCoords({ x: event.clientX, y: event.clientY });
    if (offset === null) {
      return false;
    }
    const source = {
      editor,
      owner,
      root: owner.app.vault.rootPath,
      file: owner.file,
      document: view.state.doc,
      text: editor.getValue(),
      cursor: view.state.sliceDoc(0, offset).length,
      x: event.clientX,
      y: event.clientY,
      time: Date.now(),
      native: null,
      request,
      generation
    };
    event.stopPropagation();
    void ipc2.invoke(SPELLCHECK_CHANNEL, "context", { x: source.x, y: source.y }).then((result) => {
      if (validNative(result)) {
        source.native = result;
      }
    }).catch((error) => console.error("Spelling suggestions unavailable:", error)).finally(() => {
      if (!request.finish(generation, token) || !current(source)) {
        return;
      }
      contexts2.set(editor, source);
      const MenuEvent = view.dom.ownerDocument.defaultView.MouseEvent;
      owner.sourceEl.dispatchEvent(new MenuEvent("contextmenu", { bubbles: true, cancelable: true, clientX: source.x, clientY: source.y }));
    });
    return false;
  } })];
}
function validNative(value) {
  if (!value || typeof value !== "object") {
    return false;
  }
  const result = value;
  return typeof result.token === "string" && /^[a-f0-9]{32}$/.test(result.token) && typeof result.word === "string" && result.word.length > 0 && result.word.length <= 256 && Array.isArray(result.suggestions) && result.suggestions.length <= 6 && result.suggestions.every((text2) => typeof text2 === "string" && text2.length > 0 && text2.length <= 256 && !/[\r\n\x00]/.test(text2));
}

// client/editor-fold-state.ts
import { Annotation as Annotation2, Transaction as Transaction4 } from "@codemirror/state";
import { foldEffect as foldEffect2, foldedRanges as foldedRanges2, forceParsing, syntaxTree as syntaxTree4 } from "@codemirror/language";
var MAX_EDITOR_SAVED_FOLDS = 512;
var restoredFoldState = Annotation2.define();
function readEditorFoldState(value, length) {
  if (!Array.isArray(value) || value.length > MAX_EDITOR_SAVED_FOLDS || !Number.isInteger(length) || length < 0 || length > MAX_FOLDING_DOCUMENT) {
    return null;
  }
  const ranges = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || !Number.isInteger(item.from) || !Number.isInteger(item.to) || item.from < 0 || item.to <= item.from || item.to > length) {
      return null;
    }
    ranges.push({ from: item.from, to: item.to });
  }
  ranges.sort((left, right) => left.from - right.from || right.to - left.to);
  const ancestors = [];
  for (let index = 0; index < ranges.length; index++) {
    const range = ranges[index], previous = ranges[index - 1];
    if (previous && previous.from === range.from && previous.to === range.to) {
      return null;
    }
    while (ancestors.length && range.from >= ancestors[ancestors.length - 1].to) {
      ancestors.pop();
    }
    if (ancestors.length && range.to > ancestors[ancestors.length - 1].to) {
      return null;
    }
    ancestors.push(range);
  }
  return ranges;
}
function captureEditorFoldState(state) {
  if (state.doc.length > MAX_FOLDING_DOCUMENT) {
    return null;
  }
  const result = [];
  foldedRanges2(state).between(0, state.doc.length, (from, to) => {
    result.push({ from, to });
    if (result.length > MAX_EDITOR_SAVED_FOLDS) {
      return false;
    }
  });
  return readEditorFoldState(result, state.doc.length);
}
function restoreEditorFoldState(view, value) {
  let state = view.state;
  const ranges = readEditorFoldState(value, state.doc.length);
  if (!ranges?.length) {
    return false;
  }
  if (syntaxTree4(state).length < state.doc.length) {
    const document2 = state.doc;
    forceParsing(view, document2.length, 50);
    state = view.state;
    if (state.doc !== document2) {
      return false;
    }
  }
  const effects = [];
  for (const range of ranges) {
    const line = state.doc.lineAt(range.from), available3 = availableEditorFold(state, line.from, line.to);
    if (!available3 || available3.from !== range.from || available3.to !== range.to || state.selection.ranges.some((selection) => selection.empty ? selection.head > range.from && selection.head < range.to : selection.from < range.to && selection.to > range.from)) {
      continue;
    }
    effects.push(foldEffect2.of(range));
  }
  if (!effects.length) {
    return false;
  }
  view.dispatch({ effects, annotations: [restoredFoldState.of(true), Transaction4.addToHistory.of(false)] });
  return true;
}
function sameFolds(left, right) {
  if (foldedRanges2(left) === foldedRanges2(right)) {
    return true;
  }
  const before = captureEditorFoldState(left), after = captureEditorFoldState(right);
  return before !== null && after !== null && before.length === after.length && before.every((range, index) => range.from === after[index].from && range.to === after[index].to);
}
var EditorFoldState = class {
  constructor(view, port, current2) {
    this.view = view;
    this.port = port;
    this.current = current2;
  }
  view;
  port;
  current;
  bound = null;
  restoring = false;
  bind(path, source, restore = true) {
    this.detach();
    if (!path || source.length > MAX_FOLDING_DOCUMENT || !this.current(path) || this.view.state.sliceDoc() !== source) {
      return false;
    }
    this.bound = { path, document: this.view.state.doc };
    if (!restore) {
      return false;
    }
    try {
      const saved = this.port.load(path, source);
      if (!this.current(path) || this.bound?.path !== path || this.view.state.sliceDoc() !== source) {
        this.detach();
        return false;
      }
      this.restoring = true;
      return restoreEditorFoldState(this.view, saved);
    } catch {
      return false;
    } finally {
      this.restoring = false;
    }
  }
  update(update) {
    const bound = this.bound;
    if (!bound || this.restoring || update.transactions.length > 0 && update.transactions.every((transaction) => transaction.annotation(restoredFoldState))) {
      return;
    }
    if (bound.document !== update.startState.doc || this.view.state !== update.state) {
      this.detach();
      return;
    }
    bound.document = update.state.doc;
    if (!this.current(bound.path)) {
      return;
    }
    const before = update.startState.facet(editorFoldingPreferences), after = update.state.facet(editorFoldingPreferences);
    const preferenceChanged = before.foldHeading !== after.foldHeading || before.foldIndent !== after.foldIndent;
    const changed = !sameFolds(update.startState, update.state);
    const ranges = captureEditorFoldState(update.state);
    if (!ranges || !changed && !preferenceChanged && !(update.docChanged && ranges.length > 0)) {
      return;
    }
    const source = update.state.sliceDoc();
    if (source.length > MAX_FOLDING_DOCUMENT || !this.current(bound.path)) {
      return;
    }
    try {
      this.port.save(bound.path, source, ranges);
    } catch {
    }
  }
  /** A peer/external text synchronization refreshes ownership without loading or writing folds. */
  synchronize(source) {
    if (!this.bound) {
      return;
    }
    if (source.length > MAX_FOLDING_DOCUMENT || this.view.state.sliceDoc() !== source) {
      this.detach();
      return;
    }
    this.bound.document = this.view.state.doc;
  }
  detach() {
    this.bound = null;
  }
};

// client/editor-column-layout.ts
var beforeProperty = "--slopsidian-gutter-before-width";
var afterProperty = "--slopsidian-gutter-after-width";
var owners = /* @__PURE__ */ new WeakMap();
var EditorColumnLayout = class {
  constructor(owner, currentView) {
    this.owner = owner;
    this.currentView = currentView;
  }
  owner;
  currentView;
  retired = false;
  target = null;
  previous = /* @__PURE__ */ new Map();
  written = /* @__PURE__ */ new Map();
  current(view, target) {
    const owner = this.owner;
    return !this.retired && view === this.currentView() && !!owner && owner.editor?.cm === view && owner.leaf.view === owner && owner.isLoaded && owner.contentEl === target && owner.sourceEl.parentElement === target && view.dom.parentElement === owner.sourceEl && view.dom.isConnected && owner.sourceEl.checkVisibility();
  }
  measure(view) {
    if (this.retired || !this.owner) {
      return;
    }
    view.requestMeasure({
      key: this,
      read: () => {
        const target = this.owner.contentEl;
        if (!this.current(view, target)) {
          return null;
        }
        const scale = view.scaleX;
        if (!(scale > 0) || !Number.isFinite(scale)) {
          return null;
        }
        const width = (selector) => (view.scrollDOM.querySelector(selector)?.getBoundingClientRect().width ?? 0) / scale;
        const before = width(":scope > .cm-gutters-before"), after = width(":scope > .cm-gutters-after");
        return Number.isFinite(before) && Number.isFinite(after) && before >= 0 && after >= 0 ? { target, document: target.ownerDocument, state: view.state, before, after } : null;
      },
      write: (value) => {
        if (!value || !this.current(view, value.target) || view.state !== value.state || value.target.ownerDocument !== value.document) {
          return;
        }
        if (this.target !== value.target || owners.get(value.target) !== this) {
          this.release();
          this.target = value.target;
          const previousOwner = owners.get(value.target);
          for (const name of [beforeProperty, afterProperty]) {
            const inherited = previousOwner?.written.get(name) === value.target.style.getPropertyValue(name) ? previousOwner.previous.get(name) : void 0;
            this.previous.set(name, inherited ?? { value: value.target.style.getPropertyValue(name), priority: value.target.style.getPropertyPriority(name) });
          }
          owners.set(value.target, this);
        }
        let changed = false;
        for (const [name, size] of [[beforeProperty, value.before], [afterProperty, value.after]]) {
          const css = size + "px";
          this.written.set(name, css);
          if (value.target.style.getPropertyValue(name) !== css) {
            value.target.style.setProperty(name, css);
            changed = true;
          }
        }
        if (changed) {
          view.requestMeasure();
        }
      }
    });
  }
  release() {
    if (this.target && owners.get(this.target) === this) {
      for (const [name, previous] of this.previous) {
        if (this.target.style.getPropertyValue(name) !== this.written.get(name)) {
          continue;
        }
        if (previous.value) {
          this.target.style.setProperty(name, previous.value, previous.priority);
        } else {
          this.target.style.removeProperty(name);
        }
      }
      owners.delete(this.target);
    }
    this.target = null;
    this.previous.clear();
    this.written.clear();
  }
  destroy() {
    this.retired = true;
    this.release();
  }
};

// client/editor-paste.ts
init_dom();
import { Prec as Prec6, Transaction as Transaction6 } from "@codemirror/state";
import { isolateHistory as isolateHistory9 } from "@codemirror/commands";
import { EditorView as EditorView13 } from "@codemirror/view";

// client/editor-input-owner.ts
import { EditorView as EditorView12 } from "@codemirror/view";
function captureEditorInput(view, owner) {
  const app = owner.app, vault = app.vault, workspace = app.workspace, leaf = owner.leaf, file = owner.file, session2 = owner.session;
  const root = vault.rootPath, adapter = vault.adapter, path = file?.path, core = app.core, parent = leaf.parent, tree = leaf.getRoot(), state = view.state;
  const document2 = view.dom.ownerDocument, source = owner.sourceEl, container = owner.containerEl, editing = owner.getEditingMode(), content = state.sliceDoc();
  const current2 = (mutation) => {
    const owned = Boolean(mutation && typeof mutation === "object" && typeof workspace.ownsFileMutation === "function" && workspace.ownsFileMutation(mutation) && mutation.ownsEditor(owner.editor));
    const inert = view.dom.closest("[inert]");
    return Boolean(root && file && session2 && app.vault === vault && app.workspace === workspace && vault.rootPath === root && vault.adapter === adapter && app.core === core && !vault.readOnly && !app.changingVault && !core.busy && (!workspace.isChangingFiles || owned) && !workspace.isChangingLayout && owner.isLoaded && owner.file === file && file.path === path && vault.getFileByPath(path) === file && owner.session === session2 && session2.originRoot === root && !session2.isReloading && workspace.sessions.get(path) === session2 && session2.text === content && leaf.view === owner && workspace.getLeafById(leaf.id) === leaf && leaf.parent === parent && leaf.getRoot() === tree && owner.editor.cm === view && owner.getMode() === "source" && owner.getEditingMode() === editing && owner.sourceEl === source && owner.containerEl === container && container.contains(source) && source.ownerDocument === document2 && view.dom.ownerDocument === document2 && view.dom.isConnected && source.contains(view.dom) && (source.checkVisibility?.() ?? true) && (!inert || owned && mutation.ownsInertRoot(inert)) && !view.composing && !view.compositionStarted && (!view.state.readOnly || owned) && (view.state.facet(EditorView12.editable) || owned) && view.state.doc === state.doc && view.state.selection.eq(state.selection));
  };
  try {
    return current2() ? current2 : null;
  } catch {
    return null;
  }
}

// client/editor-note-drop.ts
import { EditorSelection as EditorSelection5, Transaction as Transaction5 } from "@codemirror/state";
import { isolateHistory as isolateHistory8 } from "@codemirror/commands";
function editorNoteDragOver(event, view, owner) {
  if (!event.dataTransfer?.types.includes(PROPERTY_NOTE_DRAG) || event.defaultPrevented) {
    return false;
  }
  event.preventDefault();
  event.dataTransfer.dropEffect = captureEditorInput(view, owner) && propertyNoteDragAvailable(owner.app, event.dataTransfer) ? "link" : "none";
  return true;
}
function editorNoteDrop(event, view, owner) {
  const transfer = event.dataTransfer;
  if (!transfer?.types.includes(PROPERTY_NOTE_DRAG)) {
    return false;
  }
  if (event.defaultPrevented) {
    return true;
  }
  event.preventDefault();
  const current2 = captureEditorInput(view, owner);
  if (!current2 || !propertyNoteDragAvailable(owner.app, transfer)) {
    return true;
  }
  const state = view.state, at = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (at === null || !Number.isSafeInteger(at) || at < 0 || at > state.doc.length || !current2()) {
    return true;
  }
  const copy = consumePropertyNoteDrag(owner.app, transfer, owner.file.path);
  if (!copy) {
    return true;
  }
  insertEditorDrop(view, owner, copy.values.join(state.lineBreak), at, current2, copy.current);
  return true;
}
function insertEditorDrop(view, owner, text2, at, current2, sourceCurrent = () => true) {
  if (!text2 || text2.length > 2e6) {
    return;
  }
  if (!current2() || !sourceCurrent()) {
    throw new Error("The dragged source or editor changed before its links could be inserted.");
  }
  const { app, leaf, session: session2, file, sourceEl } = owner, vault = app.vault, root = vault.rootPath, adapter = vault.adapter, parent = leaf.parent, tree = leaf.getRoot(), mode = owner.getEditingMode(), document2 = view.dom.ownerDocument;
  app.workspace.setActiveLeaf(leaf, { focus: false });
  if (!current2() || !sourceCurrent()) {
    throw new Error("The editor owner changed while accepting the dragged links.");
  }
  const insert = view.state.toText(text2.replace(/\r\n?|\n/g, view.state.lineBreak)), selection = EditorSelection5.single(at + insert.length);
  const transaction = view.state.update({ changes: { from: at, insert }, selection, scrollIntoView: true, annotations: [Transaction5.userEvent.of("input.drop"), isolateHistory8.of("full")] });
  view.dispatch(transaction);
  if (app.vault === vault && vault.rootPath === root && vault.adapter === adapter && !app.changingVault && !vault.readOnly && !app.workspace.isChangingFiles && !app.workspace.isChangingLayout && owner.isLoaded && leaf.view === owner && owner.editor.cm === view && owner.file === file && vault.getFileByPath(file.path) === file && owner.session === session2 && app.workspace.sessions.get(file.path) === session2 && session2?.text === view.state.sliceDoc() && owner.sourceEl === sourceEl && sourceEl.contains(view.dom) && (sourceEl.checkVisibility?.() ?? true) && view.dom.isConnected && view.dom.ownerDocument === document2 && app.workspace.getLeafById(leaf.id) === leaf && app.workspace.activeLeaf === leaf && leaf.parent === parent && leaf.getRoot() === tree && owner.getMode() === "source" && owner.getEditingMode() === mode && view.state.doc === transaction.state.doc && view.state.selection.eq(selection)) {
    view.focus();
  }
}

// client/editor-paste-html.ts
var EDITOR_PASTE_LIMITS = Object.freeze({ html: 1e6, text: 2e6, nodes: 2e4, depth: 64 });
var tag = (node) => node?.tagName?.toLowerCase() ?? "";
var attribute = (node, name) => node.getAttribute?.(name) ?? "";
var refusal = () => {
  throw new Error("This paste is too large to convert safely. Paste a smaller selection or use plain text.");
};
function code(value, block = false) {
  const text2 = value.replace(/\r\n?/g, "\n");
  let length = block ? 3 : 1;
  for (const run of text2.matchAll(/`+/g)) {
    length = Math.max(length, run[0].length + 1);
  }
  const fence = "`".repeat(length);
  if (block) {
    return "\n\n" + fence + "\n" + text2.replace(/\n$/, "") + "\n" + fence + "\n\n";
  }
  const inline2 = text2.replace(/\n/g, " "), pad = /^`|`$|^ .* $/.test(inline2) && inline2.trim() ? " " : "";
  return fence + pad + inline2 + pad + fence;
}
function destination(value) {
  if (!value || value.length > 16384 || /[\u0000-\u001f\u007f]/.test(value) || /^(?:javascript|vbscript|data):/i.test(value.trim())) {
    return null;
  }
  return value.replace(/ /g, "%20").replace(/[()]/g, (value2) => "\\" + value2);
}
function editorHtmlMarkdown(root) {
  let nodes2 = 0;
  const inspect = (node, depth) => {
    if (++nodes2 > EDITOR_PASTE_LIMITS.nodes || depth > EDITOR_PASTE_LIMITS.depth) {
      refusal();
    }
    for (const child of node.childNodes) {
      inspect(child, depth + 1);
    }
  };
  inspect(root, 0);
  const join = (node) => Array.from(node.childNodes, render).reduce((text2, part) => {
    if (part.startsWith("\n\n")) {
      text2 = text2.replace(/[ \t]+$/, "");
    }
    if (text2.endsWith("\n\n")) {
      part = part.trim() ? part.replace(/^\n+/, "") : "";
    }
    return text2 + part;
  }, "");
  const title = (node) => {
    const value = attribute(node, "title").replace(/(\n+\s*)+/g, "\n");
    return value ? ' "' + value.replace(/"/g, '\\"') + '"' : "";
  };
  const table = (node) => {
    const result2 = [];
    const rows = (parent) => {
      for (const child of parent.childNodes) {
        if (tag(child) === "table") {
          throw new Error("Nested pasted tables cannot be represented as Markdown.");
        }
        if (tag(child) !== "tr") {
          rows(child);
          continue;
        }
        const cells = Array.from(child.childNodes).filter((cell) => ["td", "th"].includes(tag(cell)));
        if (result2.length >= 1e3 || cells.length > 100) {
          refusal();
        }
        result2.push({ cells, header: tag(parent) === "thead" || result2.length === 0 && cells.every((cell) => tag(cell) === "th") });
      }
    };
    rows(node);
    if (!result2.length) {
      return "";
    }
    const columns = (cell) => {
      const count = Number.parseInt(attribute(cell, "colspan")) || 1;
      if (!Number.isSafeInteger(count) || count > 1e3) {
        refusal();
      }
      return Math.max(1, count);
    };
    const lines = [];
    if (!result2[0].header) {
      const count = result2[0].cells.reduce((count2, cell) => count2 + columns(cell), 0);
      if (count > 1e3) {
        refusal();
      }
      lines.push("|" + "   |".repeat(count), "|" + "---|".repeat(count));
    }
    for (const row of result2) {
      lines.push("|" + row.cells.map((cell) => join(cell).trim().replace(/\|+/g, "\\|").replace(/\n\r?/g, "<br>") + "|" + "   |".repeat(columns(cell) - 1)).join(""));
      if (row.header) {
        lines.push("|" + row.cells.map((cell) => {
          const alignment = attribute(cell, "align").toLowerCase(), marker = alignment === "left" ? ":--" : alignment === "right" ? "--:" : alignment === "center" ? ":-:" : "---";
          return (marker + "|").repeat(columns(cell));
        }).join(""));
      }
    }
    return "\n\n" + lines.join("\n") + "\n\n";
  };
  const render = (node) => {
    if (node.nodeType === 3) {
      return (node.textContent ?? "").replace(/[\t\r\n ]+/g, " ");
    }
    if (node.nodeType !== 1 && node !== root) {
      return "";
    }
    const name = tag(node);
    if (["script", "style", "title", "iframe", "object", "embed", "form", "template", "svg", "math", "noscript"].includes(name)) {
      return "";
    }
    const highlighted = name === "div" ? /highlight-(?:text|source)-([a-z0-9]+)/.exec(attribute(node, "class")) : null;
    if (name === "pre" || highlighted && tag(node.firstChild) === "pre") {
      const language3 = highlighted?.[1] || /(?:language-|lang-)([\w+-]+)/.exec(attribute(node.firstChild ?? node, "class"))?.[1] || "";
      return code(node.textContent ?? "", true).replace(/^(\n\n`+)\n/, "$1" + language3 + "\n");
    }
    if (name === "code" || name === "kbd") {
      return code(node.textContent ?? "");
    }
    if (name === "table") {
      return table(node);
    }
    if (name === "img") {
      const url = destination(attribute(node, "src"));
      return url ? "![" + attribute(node, "alt").replace(/(\n+\s*)+/g, "\n") + "](" + url + title(node) + ")" : "";
    }
    if (name === "input") {
      return tag(node.parentNode) === "li" && attribute(node, "type").toLowerCase() === "checkbox" ? "[" + (node.hasAttribute("checked") ? "x" : " ") + "] " : "";
    }
    if (name === "ul" || name === "ol") {
      const items = Array.from(node.childNodes).filter((child) => tag(child) === "li"), start = attribute(node, "start");
      const first = /^\d+$/.test(start) && Number.isSafeInteger(Number(start)) ? Number(start) : 1;
      return "\n\n" + items.map((item, index) => (name === "ol" ? first + index + ". " : "- ") + join(item).replace(/^\n+/, "").replace(/\n+$/, "\n").replace(/\n(?=.)/g, "\n    ")).join("\n") + "\n\n";
    }
    const text2 = join(node);
    if (/^h[1-6]$/.test(name)) {
      return "\n\n" + "#".repeat(Number(name[1])) + " " + text2.trim() + "\n\n";
    }
    if (name === "blockquote") {
      return "\n\n" + text2.trim().split("\n").map((line) => "> " + line).join("\n") + "\n\n";
    }
    if (name === "br") {
      return "  \n";
    }
    if (name === "hr") {
      return "\n\n---\n\n";
    }
    if (name === "a") {
      const url = destination(attribute(node, "href"));
      return url ? "[" + text2 + "](" + url + title(node) + ")" : text2;
    }
    const marker = ["strong", "b"].includes(name) ? "**" : ["em", "i"].includes(name) ? "_" : ["del", "s", "strike"].includes(name) ? "~~" : name === "mark" ? "==" : "";
    if (marker) {
      return text2.trim() ? text2.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_all, before, value, after) => before + marker + value + marker + after) : text2;
    }
    return ["p", "div", "section", "article", "header", "footer", "figure", "figcaption", "dl", "dt", "dd"].includes(name) ? "\n\n" + text2.trim() + "\n\n" : text2;
  };
  const result = join(root).trim();
  if (result.length > EDITOR_PASTE_LIMITS.text) {
    refusal();
  }
  return result;
}
function convertEditorHtml(html, document2) {
  if (html.length > EDITOR_PASTE_LIMITS.html) {
    refusal();
  }
  const template = document2.createElement("template");
  template.innerHTML = html;
  return editorHtmlMarkdown(template.content);
}

// client/audio-paths.ts
function attachmentPath(value) {
  if (!value || value.length > 4096 || value.split("/").some((part) => !part || part.length > 255 || part.startsWith(".") || /[. ]$|[<>:"\\|?*\x00-\x1f]/.test(part) || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])($|\.)/i.test(part))) {
    throw new Error("Use a valid relative attachment path without hidden, reserved or traversal segments.");
  }
  return value;
}

// client/attachment-import.ts
var ATTACHMENT_IMPORT_LIMITS = Object.freeze({ files: 20, fileBytes: MAX_BINARY_BYTES, totalBytes: 32 * 1024 * 1024 });
function attachmentLinkDestination(path, sourcePath) {
  attachmentPath(path);
  attachmentPath(sourcePath);
  const target = path.split("/"), source = sourcePath.split("/").slice(0, -1);
  let common2 = 0;
  while (common2 < source.length && common2 < target.length && source[common2] === target[common2]) {
    common2++;
  }
  const encode = (part) => encodeURIComponent(part).replace(/[!'()*]/g, (value) => "%" + value.charCodeAt(0).toString(16).toUpperCase());
  const segments = [...source.slice(common2).map(() => ".."), ...target.slice(common2)].map(encode).join("/");
  return segments.startsWith("../") ? segments : "./" + segments;
}

// client/editor-paste-images.ts
function embeddedImagePaste(html, document2) {
  if (!/\bdata:image\/(?:png|jpeg);/i.test(html)) {
    return null;
  }
  if (html.length > EDITOR_PASTE_LIMITS.html) {
    throw new Error("This paste is too large to convert safely. Paste a smaller selection or use plain text.");
  }
  const template = document2.createElement("template");
  template.innerHTML = html;
  editorHtmlMarkdown(template.content);
  const files = [], markers = [];
  const prefix = "slopsidian-pasted-image:" + crypto.randomUUID() + "-";
  const visit7 = (node) => {
    const element3 = node, tag2 = element3.tagName?.toLowerCase();
    if (tag2 && ["script", "style", "title", "iframe", "object", "embed", "form", "template", "svg", "math", "noscript", "pre", "code"].includes(tag2)) {
      return;
    }
    if (tag2 === "img") {
      const src = element3.getAttribute("src") ?? "";
      if (/^data:image\/(?:png|jpeg);/i.test(src)) {
        const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]*={0,2})$/i.exec(src);
        if (!match || !match[2]) {
          throw new Error("An embedded image has invalid Base64 content. No image was imported.");
        }
        if (files.length >= 20) {
          throw new Error("Paste at most 20 embedded images at once.");
        }
        const bytes = decodeBinary(match[2]);
        const png = match[1].toLowerCase() === "png";
        if (png ? ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte) : !(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)) {
          throw new Error("An embedded image does not match its PNG or JPEG format. No image was imported.");
        }
        const marker = prefix + files.length + ":";
        markers.push(marker);
        files.push({ name: "Pasted image." + (png ? "png" : "jpg"), size: bytes.byteLength, arrayBuffer: async () => bytes.buffer.slice(0) });
        element3.setAttribute("src", marker);
      }
    }
    for (const child of node.childNodes) {
      visit7(child);
    }
  };
  visit7(template.content);
  if (!files.length) {
    return null;
  }
  const markdown3 = editorHtmlMarkdown(template.content);
  return {
    files,
    markdown(paths, sourcePath) {
      if (paths.length !== files.length) {
        throw new Error("The pasted image receipts do not match the requested images.");
      }
      let result = markdown3;
      markers.forEach((marker, index) => {
        result = result.replaceAll(marker, attachmentLinkDestination(paths[index], sourcePath));
      });
      return result;
    }
  };
}

// client/editor-paste.ts
function editorPasteUrl(value) {
  if (!value || value.includes(" ")) {
    return false;
  }
  try {
    return !["javascript:", "vbscript:", "data:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}
function editorTransferText(transfer, document2, convertHtml = true, plainText = false) {
  const plain = transfer.getData("text/plain"), html = plainText ? "" : transfer.getData("text/html"), markdown3 = plainText ? "" : transfer.getData("text/markdown");
  const copiedMarkdown = Boolean(html.includes("<!-- obsidian -->") && plain);
  let converted = !copiedMarkdown ? markdown3 : "";
  if (!converted && !copiedMarkdown && html && convertHtml) {
    if (transfer.files.length && /^\s*<img\b[^>]+>\s*$/i.test(html)) {
      return { text: plain, converted: false };
    }
    converted = convertEditorHtml(html, document2);
  }
  const uri = plainText ? "" : transfer.getData("text/uri-list");
  if (!converted && !copiedMarkdown && !html && uri && plain && uri.toLowerCase() !== plain.toLowerCase()) {
    let same = false;
    try {
      same = decodeURIComponent(uri.toLowerCase()) === plain.toLowerCase();
    } catch {
    }
    if (!same && editorPasteUrl(uri)) {
      let image = false;
      try {
        image = ["bmp", "png", "jpg", "jpeg", "gif", "svg", "webp", "avif"].includes(new URL(uri).pathname.split(".").at(-1) ?? "");
      } catch {
      }
      converted = `${image ? "!" : ""}[${plain}](${uri})`;
    }
  }
  const text2 = converted || plain || uri;
  if (text2.length > EDITOR_PASTE_LIMITS.text) {
    throw new Error("This paste is too large. Paste a smaller selection.");
  }
  return { text: text2, converted: Boolean(converted || !plain && uri) };
}
function editorPastePlan(state, transfer, document2, convertHtml = true, plainText = false) {
  const { text: text2, converted } = editorTransferText(transfer, document2, convertHtml, plainText);
  const ranges = state.selection.ranges;
  if (ranges.some((range) => !range.empty) && ranges.every((range) => range.empty || state.doc.lineAt(range.from).number === state.doc.lineAt(range.to).number)) {
    const normalized = text2.replace(/\r\n?/g, "\n"), lines = normalized.split("\n");
    const urls = !normalized.includes("\n") && editorPasteUrl(normalized) ? ranges.map(() => normalized) : lines.length === ranges.length && lines.every(editorPasteUrl) ? lines : null;
    if (urls) {
      if (ranges.reduce((length, range, index) => length + urls[index].length + (range.empty ? 0 : range.to - range.from + 4), 0) > EDITOR_PASTE_LIMITS.text) {
        throw new Error("This paste would create too much text across the selections.");
      }
      return { changes: ranges.map((range, index) => ({ from: range.from, to: range.to, insert: range.empty ? urls[index] : `[${state.sliceDoc(range.from, range.to)}](${urls[index]})` })), annotations: [Transaction6.userEvent.of("input.paste"), isolateHistory9.of("full")] };
    }
  }
  if (!converted) {
    return null;
  }
  if (text2.length * ranges.length > EDITOR_PASTE_LIMITS.text) {
    throw new Error("This paste would create too much text across the selections.");
  }
  return { ...state.replaceSelection(text2.replace(/\r\n?|\n/g, state.lineBreak)), annotations: [Transaction6.userEvent.of("input.paste"), isolateHistory9.of("full")], scrollIntoView: true };
}
var plainPastes = /* @__PURE__ */ new WeakMap();
function handleEditorPaste(event, view, owner) {
  const intent = plainPastes.get(view);
  plainPastes.delete(view);
  if (event.defaultPrevented) {
    return true;
  }
  if (!view.hasFocus) {
    event.preventDefault();
    return true;
  }
  const current2 = captureEditorInput(view, owner);
  if (!current2) {
    event.preventDefault();
    return true;
  }
  owner.app.workspace.trigger("editor-paste", event, owner.editor, owner);
  if (event.defaultPrevented) {
    return true;
  }
  if (!current2()) {
    event.preventDefault();
    return true;
  }
  if (!event.clipboardData) {
    return false;
  }
  const plain = Boolean(intent && Date.now() - intent.at < 1e3 && intent.document === view.dom.ownerDocument && intent.doc === view.state.doc && intent.selection.eq(view.state.selection));
  const convertHtml = owner.app.vault.getConfig("autoConvertHtml") !== false, transfer = event.clipboardData;
  const html = transfer.getData("text/html");
  if (!plain && convertHtml && !transfer.files.length && !transfer.getData("text/markdown") && !(html.includes("<!-- obsidian -->") && transfer.getData("text/plain"))) {
    const images = embeddedImagePaste(html, view.dom.ownerDocument);
    if (images) {
      event.preventDefault();
      if (!current2()) {
        return true;
      }
      void owner.app.attachments.importEmbeddedImages(owner, images, current2).catch(reportError);
      return true;
    }
  }
  const plan = editorPastePlan(view.state, transfer, view.dom.ownerDocument, convertHtml, plain);
  if (!current2()) {
    event.preventDefault();
    return true;
  }
  if (!plan) {
    return false;
  }
  event.preventDefault();
  view.dispatch(plan);
  return true;
}
function handleEditorDrop(event, view, owner) {
  if (event.defaultPrevented) {
    return true;
  }
  const current2 = captureEditorInput(view, owner);
  if (!current2) {
    event.preventDefault();
    return true;
  }
  owner.app.workspace.trigger("editor-drop", event, owner.editor, owner);
  if (event.defaultPrevented) {
    return true;
  }
  if (!current2()) {
    event.preventDefault();
    return true;
  }
  if (editorNoteDrop(event, view, owner)) {
    return true;
  }
  if (!event.dataTransfer || event.shiftKey || event.dataTransfer.files.length) {
    return false;
  }
  const { text: text2, converted } = editorTransferText(event.dataTransfer, view.dom.ownerDocument, owner.app.vault.getConfig("autoConvertHtml") !== false);
  if (!converted) {
    return false;
  }
  event.preventDefault();
  const at = view.posAtCoords({ x: event.clientX, y: event.clientY });
  if (at === null || !Number.isSafeInteger(at) || at < 0 || at > view.state.doc.length || !current2()) {
    return true;
  }
  insertEditorDrop(view, owner, text2, at, current2);
  return true;
}
function editorDocumentHandlers(owner) {
  return {
    keydown(event, view) {
      plainPastes.delete(view);
      if (!event.defaultPrevented && !event.isComposing && event.keyCode !== 229 && !event.altKey && event.shiftKey && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v" && captureEditorInput(view, owner)) {
        plainPastes.set(view, { document: view.dom.ownerDocument, doc: view.state.doc, selection: view.state.selection, at: Date.now() });
      }
      return false;
    },
    keyup(event, view) {
      if (event.key.toLowerCase() === "v") {
        plainPastes.delete(view);
      }
      return false;
    },
    blur(_event, view) {
      plainPastes.delete(view);
      return false;
    },
    paste(event, view) {
      try {
        return handleEditorPaste(event, view, owner);
      } catch (error) {
        event.preventDefault();
        reportError(error);
        return true;
      }
    },
    dragover(event, view) {
      if (editorNoteDragOver(event, view, owner)) {
        return true;
      }
      const transfer = event.dataTransfer;
      if (event.defaultPrevented || !transfer || transfer.types.includes("Files") || !transfer.types.some((type) => ["text/html", "text/markdown", "text/uri-list"].includes(type))) {
        return false;
      }
      event.preventDefault();
      transfer.dropEffect = captureEditorInput(view, owner) ? "copy" : "none";
      return true;
    },
    drop(event, view) {
      try {
        return handleEditorDrop(event, view, owner);
      } catch (error) {
        event.preventDefault();
        reportError(error);
        return true;
      }
    }
  };
}
function editorDocumentInput(owner) {
  return Prec6.low(EditorView13.domEventHandlers(editorDocumentHandlers(owner)));
}

// client/editor.ts
var editorContext = Facet4.define({ combine: (values) => values[0] ?? null });
function readingSelectionGuard(reading) {
  const browserEvents = /* @__PURE__ */ new Set(["select", "select.pointer", "select.keyboard"]);
  return EditorState9.transactionFilter.of((transaction) => reading() && !transaction.docChanged && transaction.selection && browserEvents.has(transaction.annotation(Transaction7.userEvent) ?? "") ? [] : transaction);
}
var editorCommands = {
  goUp: cursorLineUp,
  goDown: cursorLineDown,
  goLeft: cursorCharLeft,
  goRight: cursorCharRight,
  goStart: cursorDocStart,
  goEnd: cursorDocEnd,
  goWordLeft: cursorGroupLeft,
  goWordRight: cursorGroupRight,
  indentMore,
  indentLess,
  newlineAndIndent: insertNewlineAndIndent,
  swapLineUp: moveLineUp,
  swapLineDown: moveLineDown,
  deleteLine,
  toggleFold: toggleEditorFold,
  foldAll: foldAllEditor,
  unfoldAll
};
var editorEditorField = StateField6.define({
  create: () => null,
  update: (value) => value
});
var editorInfoField = StateField6.define({
  create: (state) => state.facet(editorContext),
  update: (_value, transaction) => transaction.state.facet(editorContext)
});
var editorLivePreviewField = StateField6.define({
  create: (state) => state.field(editorInfoField)?.getEditingMode() === "live-preview",
  update: (_value, transaction) => transaction.state.field(editorInfoField)?.getEditingMode() === "live-preview"
});
function positionOffset(document2, position) {
  const line = document2.line(position.line + 1);
  return line.from + Math.max(0, Math.min(position.ch, line.length));
}
function documentLineSeparator(content) {
  return content.includes("\r\n") && !/(?:^|[^\r])\n/.test(content) ? "\r\n" : "\n";
}
function editorTheme(dark) {
  return EditorView14.theme({
    "&": { color: "var(--text-normal)", backgroundColor: "var(--background-primary)" },
    ".cm-scroller": { fontFamily: "var(--font-text)", lineHeight: "1.5" },
    ".cm-gutters": { backgroundColor: "var(--background-primary)", color: "var(--text-muted)", border: "none" },
    ".cm-activeLine": { backgroundColor: "transparent" },
    ".cm-activeLineGutter": { backgroundColor: "transparent" },
    "&.cm-focused .cm-cursor": { borderLeftColor: "var(--text-normal)" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground": { backgroundColor: "var(--text-selection)" }
  }, { dark });
}
var Editor = class _Editor {
  constructor(parent, onChange, onSave, onSelectionChange, owner) {
    this.onChange = onChange;
    this.onSave = onSave;
    this.onSelectionChange = onSelectionChange;
    this.owner = owner;
    this.columnLayout = new EditorColumnLayout(owner, () => this.cm);
    this.cm = new EditorView14({ parent });
    try {
      this.cm.setState(this.state("", false));
      this.columnLayout.measure(this.cm);
    } catch (error) {
      this.columnLayout.destroy();
      this.cm.destroy();
      throw error;
    }
  }
  onChange;
  onSave;
  onSelectionChange;
  owner;
  static commands = { save: (editor) => editor.onSave() };
  cm;
  pluginCompartment = new Compartment2();
  editableCompartment = new Compartment2();
  lineSeparatorCompartment = new Compartment2();
  previewCompartment = new Compartment2();
  themeCompartment = new Compartment2();
  spellcheckCompartment = new Compartment2();
  preferencesCompartment = new Compartment2();
  darkMode = !document.body.classList.contains("theme-light");
  previewExtension = [];
  plugins = /* @__PURE__ */ new Map();
  synchronizing = false;
  mutationLock = new MutationLock();
  selectionIntentDepth = 0;
  foldState = null;
  bindingFolds = false;
  columnLayout;
  get editorComponent() {
    return this.owner ?? null;
  }
  /** Re-home CodeMirror's observers and styles after its DOM moved into another window; selection and undo are untouched. */
  moveToDocument(doc) {
    if (this.cm.root === doc) {
      return;
    }
    const focused = this.cm.hasFocus;
    this.cm.setRoot(doc);
    this.columnLayout?.measure(this.cm);
    this.cm.requestMeasure();
    if (focused) {
      this.cm.focus();
    }
  }
  state(content, editable) {
    const lineSeparator = documentLineSeparator(content);
    return EditorState9.create({
      doc: content,
      extensions: [
        // Only the first fallback highlighter is used; plugin highlighters still take precedence.
        editorSearch(() => this.searchWritable(), { managed: Boolean(this.owner) }),
        editorBaseSetup,
        editorEditorField.init(() => this.cm),
        editorContext.of(this.owner ?? null),
        editorInfoField,
        editorLivePreviewField,
        markdownSupport,
        this.owner ? markdownTags(this.owner) : [],
        this.owner ? editorDocumentInput(this.owner) : [],
        markdownStreamFolding,
        this.preferencesCompartment.of(editorPreferences(readEditorPreferences(this))),
        this.lineSeparatorCompartment.of(EditorState9.lineSeparator.of(lineSeparator)),
        this.editableCompartment.of(EditorView14.editable.of(editable && !this.owner?.app.vault.readOnly)),
        readingSelectionGuard(() => this.owner?.getMode?.() === "preview" && !(this.selectionIntentDepth > 0)),
        EditorState9.transactionFilter.of((transaction) => this.owner?.app.vault.readOnly && transaction.docChanged && !this.synchronizing ? [] : transaction),
        this.mutationLock.extension(),
        editorInputConfiguration,
        this.previewCompartment.of(this.previewExtension),
        EditorView14.contentAttributes.of({ "aria-label": "Markdown editor", tabindex: "0" }),
        this.spellcheckCompartment.of(editorSpellcheck(this, editorSpellcheckEnabled(this))),
        this.themeCompartment.of(editorTheme(this.darkMode)),
        keymap5.of([{ key: "Mod-s", run: () => {
          Promise.resolve(_Editor.commands.save(this)).catch(reportError);
          return true;
        } }]),
        EditorView14.updateListener.of((update) => {
          if (update.geometryChanged || update.viewportChanged || update.transactions.length) {
            this.columnLayout?.measure(update.view);
          }
          if (update.docChanged && !this.synchronizing) {
            this.onChange(update);
          }
          if (update.selectionSet && !this.synchronizing) {
            this.onSelectionChange();
          }
          if (!this.synchronizing) {
            this.foldState?.update(update);
          }
        }),
        this.pluginCompartment.of(this.extensions())
      ]
    });
  }
  setDocument(content, editable = true) {
    this.foldState?.detach();
    this.foldState = null;
    this.cm.setState(this.state(content, editable));
    this.columnLayout?.measure(this.cm);
    this.bindFoldState(!this.owner?.session?.dirty);
  }
  /** Local view preferences restore after the real file/session has been installed. */
  bindFoldState(restore = true) {
    this.foldState?.detach();
    this.foldState = null;
    const owner = this.owner, file = owner?.file, session2 = owner?.session, root = owner?.app.vault.rootPath;
    if (!owner || !file || !session2 || !root || session2.text !== this.getValue()) {
      return;
    }
    const current2 = (path) => owner.file === file && file.path === path && owner.session === session2 && owner.app.vault.rootPath === root && owner.app.vault.getFileByPath(path) === file && owner.leaf.view === owner && session2.originRoot === root && (this.bindingFolds || owner.isLoaded && owner.getMode() === "source" && !owner.app.changingVault && !owner.leaf.workspace.isChangingFiles && !session2.isReloading && this.cm.dom.getClientRects().length > 0);
    this.foldState = new EditorFoldState(this.cm, foldStatePort(owner.app, "editor"), current2);
    this.bindingFolds = true;
    try {
      this.foldState.bind(file.path, this.getValue(), restore);
    } finally {
      this.bindingFolds = false;
    }
  }
  /** Restoring a location must reveal every saved selection, including secondary carets. */
  revealFoldedSelections() {
    const state = this.cm.state, effects = [];
    foldedRanges3(state).between(0, state.doc.length, (from, to) => {
      if (state.selection.ranges.some((range) => range.empty ? range.head > from && range.head < to : range.from < to && range.to > from)) {
        effects.push(unfoldEffect2.of({ from, to }));
      }
    });
    if (effects.length) {
      this.cm.dispatch({ effects, annotations: Transaction7.addToHistory.of(false) });
    }
  }
  /** Reinstates a previously stashed state (with its undo history) and refreshes the settings that may have changed meanwhile. */
  restoreState(state, editable) {
    this.foldState?.detach();
    this.foldState = null;
    this.cm.setState(state);
    this.cm.dispatch({ effects: [
      this.editableCompartment.reconfigure(EditorView14.editable.of(editable && !this.owner?.app.vault.readOnly)),
      this.mutationLock.set(this.mutationLock.locked),
      this.themeCompartment.reconfigure(editorTheme(this.darkMode)),
      this.pluginCompartment.reconfigure(this.extensions()),
      this.previewCompartment.reconfigure(this.previewExtension),
      this.spellcheckCompartment.reconfigure(editorSpellcheck(this, editorSpellcheckEnabled(this))),
      this.preferencesCompartment.reconfigure(editorPreferences(readEditorPreferences(this)))
    ] });
    this.bindFoldState(false);
  }
  /** Refuses user input and Undo/Redo while a workspace file mutation runs, without touching content or history. */
  setMutationLock(locked) {
    this.cm.dispatch({ effects: this.mutationLock.set(locked) });
  }
  get isMutationLocked() {
    return this.mutationLock.locked;
  }
  get inputConfigurationVersion() {
    return this.cm.state.field(editorInputConfiguration, false);
  }
  setEditable(editable) {
    this.cm.dispatch({ effects: this.editableCompartment.reconfigure(EditorView14.editable.of(editable && !this.owner?.app.vault.readOnly)) });
  }
  /** Apply a preference to this existing editor without discarding its selection or Undo history. */
  refreshSpellcheck() {
    this.cm.dispatch({ effects: this.spellcheckCompartment.reconfigure(editorSpellcheck(this, editorSpellcheckEnabled(this))) });
  }
  /** Update text preferences and spelling on the same editor without resetting its history. */
  refreshPreferences() {
    this.cm.dispatch({ effects: [
      this.preferencesCompartment.reconfigure(editorPreferences(readEditorPreferences(this))),
      this.spellcheckCompartment.reconfigure(editorSpellcheck(this, editorSpellcheckEnabled(this)))
    ] });
    this.cm.requestMeasure();
  }
  setDarkMode(dark) {
    if (dark === this.darkMode) {
      return;
    }
    this.darkMode = dark;
    this.cm.dispatch({ effects: this.themeCompartment.reconfigure(editorTheme(dark)) });
  }
  setLivePreview(extension) {
    this.previewExtension = extension;
    this.cm.dispatch({ effects: this.previewCompartment.reconfigure(extension) });
  }
  getValue() {
    return this.cm.state.sliceDoc();
  }
  setValue(content) {
    this.cm.dispatch({ changes: { from: 0, to: this.cm.state.doc.length, insert: Text5.of(content.split(/\r\n?|\n/)) } });
  }
  syncValue(content, preserveHistory = false) {
    const original = this.getValue();
    if (content === original) {
      return;
    }
    const selection = this.cm.state.selection.main;
    const separator = documentLineSeparator(content);
    const sameSeparator = separator === this.cm.state.lineBreak;
    let from = 0;
    let to = original.length;
    let end = content.length;
    if (sameSeparator) {
      while (from < to && from < end && original[from] === content[from]) {
        from++;
      }
      while (to > from && end > from && original[to - 1] === content[end - 1]) {
        to--;
        end--;
      }
    }
    const range = sourcePositions(original)(from, to);
    const insert = Text5.of(content.slice(from, end).split(separator));
    const scroller = this.owner?.contentEl ?? this.cm.scrollDOM;
    const scroll = scroller.scrollTop;
    this.synchronizing = true;
    try {
      this.cm.dispatch({
        effects: this.lineSeparatorCompartment.reconfigure(EditorState9.lineSeparator.of(separator)),
        ...preserveHistory ? { annotations: Transaction7.addToHistory.of(false) } : {},
        changes: { from: this.posToOffset(range.start), to: this.posToOffset(range.end), insert },
        ...!sameSeparator ? { selection: { anchor: Math.min(selection.anchor, insert.length), head: Math.min(selection.head, insert.length) } } : {}
      });
      scroller.scrollTop = scroll;
    } finally {
      this.synchronizing = false;
    }
    this.foldState?.synchronize(this.getValue());
  }
  destroy() {
    this.columnLayout?.destroy();
    this.foldState?.detach();
    this.foldState = null;
    invalidateEditorSpellcheck(this);
    this.cm.destroy();
  }
  refresh() {
    this.columnLayout?.measure(this.cm);
    this.cm.requestMeasure();
  }
  scrollIntoView(range, center = false) {
    const selection = EditorSelection7.range(this.posToOffset(range.from), this.posToOffset(range.to));
    this.cm.dispatch({ effects: EditorView14.scrollIntoView(selection, { y: center ? "center" : "nearest" }) });
  }
  get scrollElement() {
    return this.owner?.contentEl ?? this.cm.scrollDOM;
  }
  getScrollInfo() {
    return { top: this.scrollElement.scrollTop, left: this.scrollElement.scrollLeft };
  }
  scrollTo(x, y) {
    if (x != null) {
      this.scrollElement.scrollLeft = x;
    }
    if (y != null) {
      this.scrollElement.scrollTop = y;
    }
  }
  getSelection() {
    const { from, to } = this.cm.state.selection.main;
    return this.cm.state.sliceDoc(from, to);
  }
  somethingSelected() {
    return this.getSelection().length > 0;
  }
  getDoc() {
    return this;
  }
  listSelections() {
    return this.cm.state.selection.ranges.map((range) => ({ anchor: this.offsetToPos(range.anchor), head: this.offsetToPos(range.head) }));
  }
  replaceSelection(content, origin) {
    this.cm.dispatch({ ...this.cm.state.replaceSelection(Text5.of(content.split(/\r\n?|\n/))), userEvent: origin });
  }
  replaceRange(content, from, to = from, origin) {
    this.cm.dispatch({ changes: { from: this.posToOffset(from), to: this.posToOffset(to), insert: Text5.of(content.split(/\r\n?|\n/)) }, userEvent: origin, scrollIntoView: true });
  }
  /** Replaces one string-offset range as a single isolated undo step, only while the document still equals `expected`. */
  replaceExpected(expected, from, to, insert, origin = "move.outline") {
    const original = this.getValue();
    if (original !== expected || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to > original.length) {
      throw new Error("The note changed; no text was moved.");
    }
    const range = sourcePositions(original)(from, to), lineBreak = this.cm.state.lineBreak;
    this.cm.dispatch({
      changes: { from: this.posToOffset(range.start), to: this.posToOffset(range.end), insert: Text5.of(insert.split(lineBreak)) },
      annotations: isolateHistory10.of("full"),
      userEvent: origin
    });
  }
  /** Applies disjoint source edits in one isolated Undo step without replacing intervening text. */
  replaceExpectedChanges(expected, changes, origin) {
    if (this.getValue() !== expected || !Array.isArray(changes) || !changes.length || changes.length > 32) {
      throw new Error("The note changed; no text was moved.");
    }
    let end = -1;
    const position = sourcePositions(expected), lineBreak = this.cm.state.lineBreak;
    const edits = changes.map((change) => {
      if (!Number.isInteger(change.from) || !Number.isInteger(change.to) || change.from < 0 || change.to < change.from || change.to > expected.length || change.from < end || typeof change.insert !== "string") {
        throw new Error("The note changed; no text was moved.");
      }
      end = change.to;
      const range = position(change.from, change.to);
      return { from: this.posToOffset(range.start), to: this.posToOffset(range.end), insert: Text5.of(change.insert.split(lineBreak)) };
    });
    let result = expected;
    for (const change of [...changes].reverse()) {
      result = result.slice(0, change.from) + change.insert + result.slice(change.to);
    }
    const transaction = this.cm.state.update({ changes: edits, annotations: isolateHistory10.of("full"), userEvent: origin });
    if (transaction.startState !== this.cm.state || transaction.state.sliceDoc() !== result || this.getValue() !== expected || transaction.annotation(isolateHistory10) !== "full" || transaction.annotation(Transaction7.addToHistory) === false) {
      throw new Error("The editor did not accept every expected change. No text was changed.");
    }
    this.cm.dispatch(transaction);
  }
  getCursor(which = "head") {
    return this.offsetToPos(this.cm.state.selection.main[which]);
  }
  setCursor(position, ch = 0) {
    const cursor = typeof position === "number" ? { line: position, ch } : position;
    this.setSelection(cursor);
  }
  setSelection(anchor, head = anchor) {
    this.cm.dispatch({ selection: { anchor: this.posToOffset(anchor), head: this.posToOffset(head) }, scrollIntoView: true });
  }
  setSelections(ranges, main = 0, scrollIntoView = true) {
    const selection = EditorSelection7.create(ranges.map((range) => EditorSelection7.range(this.posToOffset(range.anchor), this.posToOffset(range.head ?? range.anchor))), main);
    this.cm.dispatch(scrollIntoView ? { selection, scrollIntoView } : { selection });
  }
  transaction(transaction, origin) {
    if (!transaction || typeof transaction !== "object" || Array.isArray(transaction) || origin !== void 0 && typeof origin !== "string") {
      throw new Error("An editor transaction requires a change object and an optional string origin.");
    }
    const state = this.cm.state;
    const replacement = transaction.replaceSelection === void 0 ? void 0 : state.replaceSelection(Text5.of(transaction.replaceSelection.split(/\r\n?|\n/)));
    const edits = [];
    if (replacement?.changes) {
      edits.push(replacement.changes);
    }
    for (const change of transaction.changes ?? []) {
      edits.push({
        from: positionOffset(state.doc, change.from),
        to: positionOffset(state.doc, change.to ?? change.from),
        insert: Text5.of(change.text.split(/\r\n?|\n/))
      });
    }
    const changes = state.changes(edits);
    const document2 = changes.apply(state.doc);
    const ranges = transaction.selections ?? (transaction.selection ? [transaction.selection] : void 0);
    const selection = ranges ? EditorSelection7.create(ranges.map((range) => EditorSelection7.range(positionOffset(document2, range.from), positionOffset(document2, range.to ?? range.from)))) : void 0;
    this.withSelectionIntent(() => this.cm.dispatch({
      ...replacement,
      changes,
      ...selection ? { selection } : {},
      userEvent: origin,
      scrollIntoView: true,
      // Keep an automatic plugin batch with its preceding action, not the next typed edit.
      annotations: origin === void 0 ? isolateHistory10.of("after") : void 0
    }));
  }
  getFoldInfo() {
    const document2 = this.cm.state.doc;
    const folds = [];
    foldedRanges3(this.cm.state).between(0, document2.length, (from, to) => {
      folds.push({ from: document2.lineAt(from).number - 1, to: document2.lineAt(to).number - 1 });
    });
    return { folds, lines: document2.lines };
  }
  applyFoldInfo(info) {
    if (info && (!Number.isInteger(info.lines) || info.lines < 1 || !Array.isArray(info.folds) || info.folds.some((fold) => !Number.isInteger(fold.from) || !Number.isInteger(fold.to) || fold.from < 0 || fold.from >= info.lines || fold.to < fold.from))) {
      throw new Error("A source fold snapshot requires valid line ranges and a line count.");
    }
    const state = this.cm.state, document2 = state.doc;
    if (info && info.lines !== document2.lines) {
      return;
    }
    const effects = [];
    foldedRanges3(state).between(0, document2.length, (from, to) => {
      effects.push(unfoldEffect2.of({ from, to }));
    });
    for (const fold of [...info?.folds ?? []].sort((left, right) => left.from - right.from || left.to - right.to)) {
      const start = document2.line(fold.from + 1), end = document2.line(Math.min(fold.to + 1, document2.lines));
      const range = availableEditorFold(state, start.from, start.to);
      if (range) {
        effects.push(foldEffect3.of({ from: range.from, to: Math.max(range.to, end.to) }));
      }
    }
    if (effects.length) {
      this.cm.dispatch({ effects });
    }
  }
  getRange(from, to) {
    return this.cm.state.sliceDoc(this.posToOffset(from), this.posToOffset(to));
  }
  getLine(line) {
    return this.cm.state.doc.line(line + 1).text;
  }
  setLine(line, text2) {
    this.replaceRange(text2, { line, ch: 0 }, { line, ch: this.getLine(line).length });
  }
  processLines(read, write, ignoreEmpty = true) {
    const document2 = this.cm.state.doc, selections = this.listSelections(), selected = /* @__PURE__ */ new Set();
    for (const range of selections) {
      for (let line = Math.min(range.anchor.line, range.head.line); line <= Math.max(range.anchor.line, range.head.line); line++) {
        selected.add(line);
      }
    }
    const lines = [...selected].sort((left, right) => left - right);
    const values = lines.map((line) => {
      const text2 = document2.line(line + 1).text;
      return ignoreEmpty && lines.length > 1 && !text2.trim() ? null : read(line, text2);
    });
    const changes = [];
    for (let index = 0; index < lines.length; index++) {
      if (ignoreEmpty && values[index] === null) {
        continue;
      }
      const line = lines[index], change = write(line, document2.line(line + 1).text, values[index]);
      if (change) {
        changes.push(change);
      }
    }
    if (this.cm.state.doc !== document2) {
      throw new Error("The note changed while selected lines were processed.");
    }
    if (!changes.length) {
      return;
    }
    const first = changes[0], primary = selections[0];
    const caret = selections.length === 1 && primary.anchor.line === primary.head.line && primary.anchor.ch === 0 && primary.head.ch === 0 && primary.anchor.line === first.from.line ? { line: primary.anchor.line, ch: Math.max(0, first.text.length - ((first.to?.ch ?? first.from.ch) - first.from.ch)) } : void 0;
    this.transaction({ changes, ...caret ? { selection: { from: caret } } : {} });
  }
  wordAt(position) {
    const word2 = this.cm.state.wordAt(this.posToOffset(position));
    return word2 ? { from: this.offsetToPos(word2.from), to: this.offsetToPos(word2.to) } : null;
  }
  lineCount() {
    return this.cm.state.doc.lines;
  }
  lastLine() {
    return this.lineCount() - 1;
  }
  posToOffset(position) {
    return positionOffset(this.cm.state.doc, position);
  }
  offsetToPos(offset) {
    const clipped = Math.max(0, Math.min(offset, this.cm.state.doc.length));
    const line = this.cm.state.doc.lineAt(clipped);
    return { line: line.number - 1, ch: clipped - line.from };
  }
  focus() {
    this.cm.focus();
  }
  blur() {
    this.cm.contentDOM.blur();
  }
  /** Release only native ranges belonging to Source before its DOM is hidden. State/history stay intact. */
  releaseReadingSelection() {
    const content = this.cm.contentDOM, selection = content.ownerDocument.getSelection();
    const owned = selection && (content.contains(selection.anchorNode) || content.contains(selection.focusNode));
    if (this.cm.hasFocus) {
      content.blur();
    }
    if (owned) {
      selection.removeAllRanges();
    }
  }
  hasFocus() {
    return this.cm.hasFocus;
  }
  searchWritable() {
    const owner = this.owner;
    return !owner || Boolean(owner.isLoaded && owner.file && owner.getMode() === "source" && !owner.app.vault.readOnly && !owner.app.changingVault && !owner.leaf.workspace.isChangingFiles);
  }
  canReplace() {
    return canReplaceInEditor(this.cm, () => this.searchWritable());
  }
  showSearch(replace = false) {
    if (this.owner && (!this.owner.isLoaded || !this.owner.file || this.owner.getMode() !== "source")) {
      return false;
    }
    return showEditorSearch(this.cm, replace);
  }
  closeSearch() {
    return closeSearchPanel(this.cm);
  }
  searchIsOpen() {
    return searchPanelOpen(this.cm.state);
  }
  findNext() {
    return findNext(this.cm);
  }
  findPrevious() {
    return findPrevious(this.cm);
  }
  replaceNext() {
    return replaceEditorMatch(this.cm, false, () => this.searchWritable());
  }
  replaceAll() {
    return replaceEditorMatch(this.cm, true, () => this.searchWritable());
  }
  undo() {
    if (!this.owner?.app.vault.readOnly) {
      undo2(this.cm);
    }
  }
  redo() {
    if (!this.owner?.app.vault.readOnly) {
      redo2(this.cm);
    }
  }
  exec(command) {
    const action = Object.hasOwn(editorCommands, command) ? editorCommands[command] : void 0;
    if (!action) {
      throw new Error(`Unknown editor command: ${command}`);
    }
    this.withSelectionIntent(() => action(this.cm));
  }
  withSelectionIntent(action) {
    const previous = this.selectionIntentDepth ?? 0;
    this.selectionIntentDepth = previous + 1;
    try {
      return action();
    } finally {
      this.selectionIntentDepth = previous;
    }
  }
  addExtension(id, extension) {
    const extensions = this.plugins.get(id) ?? [];
    extensions.push(extension);
    this.plugins.set(id, extensions);
    this.updateOptions();
  }
  removeExtensions(id) {
    this.plugins.delete(id);
    this.updateOptions();
  }
  extensions() {
    const result = [];
    for (const extensions of this.plugins.values()) {
      result.push(...extensions);
    }
    return result;
  }
  updateOptions() {
    this.cm.dispatch({ effects: this.pluginCompartment.reconfigure(this.extensions()) });
  }
};
export {
  Editor,
  formatMarkdown,
  markdownFormatChecked,
  markdownSupport
};
