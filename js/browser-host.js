// client/contracts.ts
function jsonNumberIdentity(value) {
  const [mantissa, exponent] = value.toLowerCase().split("e");
  const decimal = mantissa.split(".")[1]?.length ?? 0;
  const digits = mantissa.replace(/^[+-]/, "").replace(".", "");
  const significant = digits.replace(/^0+|0+$/g, "");
  const trailing = digits.length - digits.replace(/0+$/, "").length;
  return significant ? `${mantissa.startsWith("-") ? "-" : ""}${significant}e${Number(exponent ?? 0) - decimal + trailing}` : "0";
}
var ViewStateError = class extends Error {
};
function validateViewType(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 256 || /[\x00-\x1f\x7f-\x9f]/.test(value)) {
    throw new ViewStateError("A view type must be nonempty text without control characters, at most 256 characters long.");
  }
}
function copyViewData(value, maxDepth = 32) {
  if (value == null) {
    return {};
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new ViewStateError("View state must be a JSON object.");
  }
  const ancestors = /* @__PURE__ */ new Set();
  const visit = (entry, depth) => {
    if (depth > maxDepth) {
      throw new ViewStateError(`View state must contain finite JSON values without cycles, within ${maxDepth} levels of nesting.`);
    }
    if (entry === void 0 || entry === null || typeof entry === "string" || typeof entry === "boolean" || typeof entry === "number" && Number.isFinite(entry)) {
      return;
    }
    if (!entry || typeof entry !== "object" || ancestors.has(entry) || !Array.isArray(entry) && Object.getPrototypeOf(entry) !== Object.prototype && Object.getPrototypeOf(entry) !== null) {
      throw new ViewStateError(`View state must contain finite JSON values without cycles, within ${maxDepth} levels of nesting.`);
    }
    ancestors.add(entry);
    for (const child of Object.values(entry)) {
      visit(child, depth + 1);
    }
    ancestors.delete(entry);
  };
  visit(value, 0);
  return JSON.parse(JSON.stringify(value));
}

// client/binary.ts
var MAX_BINARY_BYTES = 16 * 1024 * 1024;
function encodeBinary(value) {
  if (!(value instanceof ArrayBuffer) || value.byteLength > MAX_BINARY_BYTES) {
    throw new Error("Binary files must be ArrayBuffers up to 16 MiB.");
  }
  const bytes = new Uint8Array(value), chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32768)));
  }
  return btoa(chunks.join(""));
}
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
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

// client/write-options.ts
var FILE_TIMESTAMP_MIN = -11644473599999;
var FILE_TIMESTAMP_MAX = 253402214399999;
var WriteOptionsError = class extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
  status;
};
function captureWriteOptions(value, physicalTimestamps) {
  if (value === void 0) {
    return void 0;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new WriteOptionsError("Write options must be an object containing only ctime and mtime.");
  }
  const result = {};
  for (const key of Reflect.ownKeys(value)) {
    if (key !== "ctime" && key !== "mtime") {
      throw new WriteOptionsError("Unsupported write option: " + String(key));
    }
    const time = value[key];
    if (time === void 0) {
      continue;
    }
    if (typeof time !== "number" || !Number.isSafeInteger(time) || time < FILE_TIMESTAMP_MIN || time > FILE_TIMESTAMP_MAX) {
      throw new WriteOptionsError("File timestamps must be whole Unix milliseconds from 1601-01-01T00:00:00.001Z through 9999-12-30T23:59:59.999Z.");
    }
    result[key] = time;
  }
  if (!Object.keys(result).length) {
    return void 0;
  }
  if (!physicalTimestamps) {
    throw new WriteOptionsError("Browser storage cannot set physical file timestamps. Omit ctime and mtime; nothing was written.", 501);
  }
  return result;
}

// client/plugin-id.ts
var PLUGIN_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]*(?:\.[a-zA-Z0-9][a-zA-Z0-9_-]*)*$/;
var RESERVED_BASENAME = /^(?:CON|PRN|AUX|NUL|COM[0-9\u00b2\u00b3\u00b9]|LPT[0-9\u00b2\u00b3\u00b9])(?:$|\.)/i;
var PLUGIN_ID_GUIDANCE = "Invalid plugin identifier: use at most 128 letters, digits, hyphens or underscores, optionally separated by single dots, without Windows reserved device names.";
function isPluginId(value) {
  return typeof value === "string" && value.length <= 128 && PLUGIN_ID.test(value) && !RESERVED_BASENAME.test(value);
}

// client/config-directory.ts
var DEFAULT_CONFIG_DIRECTORY = ".obsidian";
function configurationDirectoryName(value) {
  if (typeof value !== "string") {
    throw new Error("The config folder must be a folder name.");
  }
  if (value === "") {
    return DEFAULT_CONFIG_DIRECTORY;
  }
  if (!value.startsWith(".") || value === "." || value === ".." || value.length > 255 || /[\x00-\x1f\x7f-\x9f*"\\/<>:|?]/.test(value) || /[. ]$/.test(value) || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) {
    throw new Error("Config location must be a valid folder name that starts with a dot.");
  }
  return value;
}

// client/appearance-model.ts
var APPEARANCE_CSS_BYTES = 1024 * 1024;
var AppearanceError = class extends Error {
};
function appearanceName(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 200 || value.startsWith(".") || /[. ]$|[\\/<>:"|?*\x00-\x1f\x7f]/.test(value) || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])($|\.)/i.test(value)) {
    throw new AppearanceError("Use a theme or snippet name without hidden, reserved, traversal or invalid path characters.");
  }
  return value;
}
function appearanceCssPath(value, configDir = ".obsidian") {
  configDir = configurationDirectoryName(configDir);
  if (typeof value !== "string") {
    throw new AppearanceError("An installed theme or snippet CSS path is required.");
  }
  const relative = value.startsWith(configDir + "/") ? value.slice(configDir.length) : "";
  const theme = /^\/themes\/([^/]+)\/theme\.css$/.exec(relative);
  const snippet = /^\/snippets\/([^/]+)\.[cC][sS][sS]$/.exec(relative);
  if (!theme && !snippet) {
    throw new AppearanceError("Only installed theme.css and top-level CSS snippet files can be loaded.");
  }
  appearanceName((theme ?? snippet)[1]);
  return value;
}
function appearanceThemeFilePath(value, configDir = ".obsidian") {
  configDir = configurationDirectoryName(configDir);
  const manifest = typeof value === "string" && value.startsWith(configDir + "/") ? /^\/themes\/([^/]+)\/manifest\.json$/.exec(value.slice(configDir.length)) : null;
  if (!manifest) {
    return appearanceCssPath(value, configDir);
  }
  appearanceName(manifest[1]);
  return value;
}
function cssEscape(text, index, inString = false) {
  if (/[\n\r\f]/.test(text[index + 1] ?? "")) {
    if (!inString) {
      throw new AppearanceError("CSS identifiers must not contain escaped newlines.");
    }
    return { value: "", next: index + (text[index + 1] === "\r" && text[index + 2] === "\n" ? 3 : 2) };
  }
  const hexadecimal = /^[0-9a-f]{1,6}/i.exec(text.slice(index + 1, index + 7));
  if (hexadecimal) {
    const code = Number.parseInt(hexadecimal[0], 16);
    let next = index + 1 + hexadecimal[0].length;
    if (/[\t\n\r\f ]/.test(text[next] ?? "")) {
      next += text[next] === "\r" && text[next + 1] === "\n" ? 2 : 1;
    }
    return { value: !code || code > 1114111 || code >= 55296 && code <= 57343 ? "\uFFFD" : String.fromCodePoint(code), next };
  }
  if (index + 1 >= text.length) {
    throw new AppearanceError("The CSS ends with an incomplete escape.");
  }
  return { value: text[index + 1], next: index + 2 };
}
function cssUrl(text, open) {
  let index = open + 1;
  while (/[\t\n\r\f ]/.test(text[index] ?? "")) {
    index++;
  }
  let value = "";
  const quote = text[index];
  if (quote === '"' || quote === "'") {
    index++;
    while (index < text.length && text[index] !== quote) {
      if (text[index] === "\\" || /[\n\r\f]/.test(text[index])) {
        throw new AppearanceError("Appearance resource URLs must not contain escapes or newlines.");
      }
      value += text[index++];
    }
    if (index === text.length) {
      throw new AppearanceError("The CSS contains an unterminated resource URL.");
    }
    index++;
  } else {
    while (index < text.length && text[index] !== ")" && !/[\t\n\r\f ]/.test(text[index])) {
      if (/["'(\\\x00-\x1f\x7f]/.test(text[index])) {
        throw new AppearanceError("Appearance resource URLs contain an unsafe unquoted character.");
      }
      value += text[index++];
    }
  }
  while (/[\t\n\r\f ]/.test(text[index] ?? "")) {
    index++;
  }
  if (text[index] !== ")") {
    throw new AppearanceError("The CSS contains a malformed resource URL.");
  }
  return { value, end: index + 1 };
}
function validateAppearanceCss(text, urls) {
  if (new TextEncoder().encode(text).length > APPEARANCE_CSS_BYTES) {
    throw new AppearanceError("Each appearance stylesheet must be at most 1 MiB.");
  }
  if (text.includes("\0")) {
    throw new AppearanceError("Appearance CSS must not contain null characters.");
  }
  const identifier = (character) => /[a-z0-9_-]/i.test(character) || character.charCodeAt(0) >= 128;
  for (let index = 0; index < text.length; ) {
    if (text.startsWith("/*", index)) {
      const end = text.indexOf("*/", index + 2);
      if (end < 0) {
        throw new AppearanceError("The CSS contains an unterminated comment.");
      }
      index = end + 2;
    } else if (text[index] === '"' || text[index] === "'") {
      const quote = text[index++];
      while (index < text.length && text[index] !== quote) {
        if (/[\n\r\f]/.test(text[index])) {
          throw new AppearanceError("CSS strings must not contain unescaped newlines.");
        }
        index = text[index] === "\\" ? cssEscape(text, index, true).next : index + 1;
      }
      if (index === text.length) {
        throw new AppearanceError("The CSS contains an unterminated string.");
      }
      index++;
    } else if (text[index] === "@" || text[index] === "\\" || identifier(text[index])) {
      const atRule = text[index] === "@", nameStart = index;
      if (atRule) {
        index++;
      }
      let name = "";
      while (index < text.length && (text[index] === "\\" || identifier(text[index]))) {
        if (text[index] === "\\") {
          const escaped = cssEscape(text, index);
          name += escaped.value;
          index = escaped.next;
        } else {
          name += text[index++];
        }
      }
      const normalized = name.toLowerCase();
      if (urls && !atRule && text[index] === "(" && normalized === "url") {
        const token = cssUrl(text, index);
        urls.push({ start: nameStart, end: token.end, value: token.value });
        index = token.end;
        continue;
      }
      if (atRule && normalized === "import" || !atRule && text[index] === "(" && ["url", "image-set", "-webkit-image-set", "image", "src"].includes(normalized)) {
        throw new AppearanceError(urls ? "Imports, image-set(), src() and image() are not supported, even with local resources enabled." : "Only self-contained appearance CSS is supported. Imports and URL/image resources are not loaded. Enable trusted local resources to use theme-relative fonts and images.");
      }
    } else {
      index++;
    }
  }
}

// client/appearance-assets.ts
var APPEARANCE_ASSET_BYTES = 8 * 1024 * 1024;
var APPEARANCE_ASSET_TOTAL_BYTES = 16 * 1024 * 1024;
var APPEARANCE_ASSET_COUNT = 64;
var APPEARANCE_OUTPUT_CHARS = 24 * 1024 * 1024;
var types = {
  woff2: "font/woff2",
  woff: "font/woff",
  ttf: "font/ttf",
  otf: "font/otf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif"
};
function extensionType(path) {
  const extension = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase() ?? "";
  if (!Object.hasOwn(types, extension)) {
    throw new AppearanceError("This appearance resource format is not supported. Use woff2, woff, ttf, otf, png, jpg, gif, webp or avif; SVG and other formats are refused.");
  }
  return types[extension];
}
function appearanceAssetPath(value, configDir = ".obsidian") {
  configDir = configurationDirectoryName(configDir);
  if (typeof value !== "string") {
    throw new AppearanceError("An appearance asset path is required.");
  }
  const parts = value.split("/");
  const theme = parts.length >= 4 && parts.length <= 10 && parts[0] === configDir && parts[1] === "themes";
  const snippet = parts.length >= 3 && parts.length <= 9 && parts[0] === configDir && parts[1] === "snippets";
  if (!theme && !snippet) {
    throw new AppearanceError("Appearance assets must be inside an installed theme folder or the snippets folder.");
  }
  for (const part of parts.slice(2)) {
    if (part.startsWith(".")) {
      throw new AppearanceError("Hidden appearance asset paths are refused.");
    }
    appearanceName(part);
  }
  extensionType(value);
  return value;
}
function resolveAppearanceResource(cssPath, raw, configDir = ".obsidian") {
  if (!raw || raw.length > 400 || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("/") || raw.startsWith("//") || /[\\%?#\x00-\x1f\x7f]/.test(raw)) {
    throw new AppearanceError("Only relative local resource paths are supported; remote, absolute, encoded, query or fragment URLs are refused: " + raw.slice(0, 80));
  }
  const css = cssPath.split("/");
  const base = css[1] === "themes" ? css.slice(0, 3) : css.slice(0, 2);
  const segments = raw.split("/");
  if (segments.some((segment, index) => segment === ".." || segment === "" || segment === "." && index > 0)) {
    throw new AppearanceError("Resource paths must not contain traversal or empty segments: " + raw.slice(0, 80));
  }
  const target = [...base, ...segments.filter((segment) => segment !== ".")].join("/");
  return appearanceAssetPath(target, configDir);
}
var bytesAt = (bytes, offset, text) => [...text].every((character, index) => bytes[offset + index] === character.charCodeAt(0));
function verifyAppearanceAsset(path, bytes) {
  const contentType = extensionType(path);
  const ok = contentType === "font/woff2" ? bytesAt(bytes, 0, "wOF2") : contentType === "font/woff" ? bytesAt(bytes, 0, "wOFF") : contentType === "font/otf" ? bytesAt(bytes, 0, "OTTO") : contentType === "font/ttf" ? bytes[0] === 0 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0 || bytesAt(bytes, 0, "true") : contentType === "image/png" ? bytes[0] === 137 && bytesAt(bytes, 1, "PNG\r\n") : contentType === "image/jpeg" ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 : contentType === "image/gif" ? bytesAt(bytes, 0, "GIF87a") || bytesAt(bytes, 0, "GIF89a") : contentType === "image/webp" ? bytesAt(bytes, 0, "RIFF") && bytesAt(bytes, 8, "WEBP") : bytesAt(bytes, 4, "ftyp") && (bytesAt(bytes, 8, "avif") || bytesAt(bytes, 8, "avis"));
  if (!ok) {
    throw new AppearanceError("The resource content does not match its file extension: " + path);
  }
  return contentType;
}

// client/appearance-catalog.ts
var THEME_CATALOG_BYTES = 4 * 1024 * 1024;
var THEME_MANIFEST_BYTES = 64 * 1024;
var clean = (value, limit) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, limit) : "";
var RESOURCE_BASE = ".obsidian/themes/x/theme.css";
function themeResourceReferences(text) {
  const urls = [];
  try {
    validateAppearanceCss(text, urls);
  } catch (error) {
    throw new AppearanceError("This theme cannot be installed because its CSS uses imports, remote URLs or unsupported resource forms: " + (error instanceof Error ? error.message : "refused"));
  }
  const paths = [], seen = /* @__PURE__ */ new Set();
  for (const url of urls) {
    const relative = resolveAppearanceResource(RESOURCE_BASE, url.value.trim()).split("/").slice(3).join("/");
    if (!seen.has(relative)) {
      seen.add(relative);
      paths.push(relative);
    }
  }
  if (paths.length > APPEARANCE_ASSET_COUNT) {
    throw new AppearanceError("A theme may use at most " + APPEARANCE_ASSET_COUNT + " distinct local resources.");
  }
  if (new Set(paths.map((path) => path.toLowerCase())).size !== paths.length) {
    throw new AppearanceError("Theme resource names must not differ only by case.");
  }
  return paths;
}
function verifyThemeFiles(css, manifest, resources = /* @__PURE__ */ new Map()) {
  if (!css.byteLength || css.byteLength > APPEARANCE_CSS_BYTES) {
    throw new AppearanceError("A theme stylesheet must be non-empty and at most 1 MiB.");
  }
  if (!manifest.byteLength || manifest.byteLength > THEME_MANIFEST_BYTES) {
    throw new AppearanceError("A theme manifest must be non-empty and at most 64 KiB.");
  }
  let text, manifestText;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(css);
    manifestText = new TextDecoder("utf-8", { fatal: true }).decode(manifest);
  } catch {
    throw new AppearanceError("Theme files must be valid UTF-8 text.");
  }
  const resourcePaths = themeResourceReferences(text);
  if (resources.size !== resourcePaths.length || resourcePaths.some((path) => !resources.has(path))) {
    throw new AppearanceError("The reviewed resources must be exactly the relative files the theme CSS references.");
  }
  let total = 0;
  for (const path of resourcePaths) {
    const bytes = resources.get(path);
    if (bytes.byteLength > APPEARANCE_ASSET_BYTES) {
      throw new AppearanceError("A theme resource is larger than 8 MiB: " + path);
    }
    total += bytes.byteLength;
    verifyAppearanceAsset(".obsidian/themes/x/" + path, bytes);
  }
  if (total > APPEARANCE_ASSET_TOTAL_BYTES) {
    throw new AppearanceError("Theme resources exceed the 16 MiB total limit.");
  }
  const selfContained = resourcePaths.length === 0, needsLocalResources = !selfContained;
  let parsed;
  try {
    parsed = JSON.parse(manifestText.charCodeAt(0) === 65279 ? manifestText.slice(1) : manifestText);
  } catch {
    throw new AppearanceError("The theme manifest is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new AppearanceError("The theme manifest must be a JSON object.");
  }
  const record = parsed;
  if (record.name !== void 0 && typeof record.name !== "string") {
    throw new AppearanceError("The theme manifest name must be text.");
  }
  return { selfContained, needsLocalResources, resourcePaths, manifestName: clean(record.name, 100), themeVersion: clean(record.version, 40) };
}

// client/explorer-trash-recovery-browser.ts
var LIMIT = 500;
var BYTES = 1024 * 1024;
var LIFETIME = 10 * 60 * 1e3;
var missing = (error) => error instanceof DOMException && error.name === "NotFoundError";
async function folder(root, path) {
  let result = root;
  for (const part of path.split("/").filter(Boolean)) result = await result.getDirectoryHandle(part);
  return result;
}
async function digest(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((value) => value.toString(16).padStart(2, "0")).join("");
}
var refuse = (text) => {
  throw new BrowserVaultError(409, text + " Refresh vault trash and review again.");
};
var BrowserTrashRecovery = class {
  tickets = /* @__PURE__ */ new Map();
  clear() {
    this.tickets.clear();
  }
  prune() {
    const cutoff = Date.now() - LIFETIME;
    for (const [key, value] of this.tickets) if (value.at < cutoff) this.tickets.delete(key);
    while (this.tickets.size > 4096) this.tickets.delete(this.tickets.keys().next().value);
  }
  async list(root) {
    this.prune();
    let trash;
    try {
      trash = await root.handle.getDirectoryHandle(".trash");
    } catch (error) {
      if (missing(error)) return { root: root.id, entries: [], ignored: 0, canRestore: false };
      throw error;
    }
    const entries = [];
    let ignored = 0, count = 0;
    const names = /* @__PURE__ */ new Set();
    for await (const [name, handle] of trash.entries()) {
      if (++count > 4096) throw new BrowserVaultError(413, "Vault trash has more than 4096 entries; recovery browsing is unavailable without changing any files.");
      if (names.has(name.toLowerCase())) refuse("Vault trash contains ambiguous case-insensitive names.");
      names.add(name.toLowerCase());
      if (handle.kind !== "file" || !/\.md$/i.test(name)) {
        ignored++;
        continue;
      }
      try {
        browserVaultPath(name);
      } catch {
        ignored++;
        continue;
      }
      if (entries.length >= LIMIT) throw new BrowserVaultError(413, "Vault trash contains more than 500 Markdown notes; no entries were changed.");
      const file = await handle.getFile();
      if (file.size > BYTES) {
        ignored++;
        continue;
      }
      const entry = { path: ".trash/" + name, name, size: file.size, mtime: file.lastModified, token: crypto.randomUUID() };
      this.tickets.set(entry.token, { root: root.id, rootHandle: root.handle, entry, handle, trash, at: Date.now() });
      entries.push(entry);
    }
    this.prune();
    return { root: root.id, entries: entries.sort((a, b) => a.name.localeCompare(b.name)), ignored, canRestore: false };
  }
  ticket(root, path, token) {
    this.prune();
    const ticket = typeof token === "string" ? this.tickets.get(token) : null;
    if (!ticket || ticket.root !== root.id || ticket.entry.path !== path) return refuse("This trash entry is no longer the listed entry.");
    return ticket;
  }
  async read(root, ticket) {
    if (this.tickets.get(ticket.entry.token) !== ticket || !await root.handle.isSameEntry(ticket.rootHandle) || !await (await root.handle.getDirectoryHandle(".trash")).isSameEntry(ticket.trash)) refuse("The vault selection changed or the trash folder was replaced.");
    const handle = await ticket.trash.getFileHandle(ticket.entry.name);
    if (!await handle.isSameEntry(ticket.handle)) refuse("The trash note was replaced.");
    const file = await handle.getFile();
    if (file.size !== ticket.entry.size || file.lastModified !== ticket.entry.mtime || file.size > BYTES) refuse("The listed trash note changed.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    let content;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new BrowserVaultError(422, "Only valid UTF-8 Markdown trash notes can be previewed or restored.");
    }
    const version2 = await digest(bytes), current = await ticket.trash.getFileHandle(ticket.entry.name), observed = await current.getFile();
    if (this.tickets.get(ticket.entry.token) !== ticket || !await (await root.handle.getDirectoryHandle(".trash")).isSameEntry(ticket.trash) || !await current.isSameEntry(handle) || observed.size !== file.size || observed.lastModified !== file.lastModified || bytes.length !== file.size) refuse("The trash note changed while reading.");
    return { root: root.id, entry: ticket.entry, content, version: version2, hasBom: bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 };
  }
  preview(root, path, token) {
    return this.read(root, this.ticket(root, path, token));
  }
  async review(root, values, selectedFolder) {
    this.prune();
    if (!Array.isArray(values) || values.length < 1 || values.length > 20) throw new BrowserVaultError(400, "Select 1\u201320 listed Markdown trash notes.");
    const target = browserVaultPath(selectedFolder, false, true), parent = await folder(root.handle, target === "/" ? "" : target);
    const items = /* @__PURE__ */ new Map(), destinations = /* @__PURE__ */ new Set();
    for (const raw of values) {
      if (!raw || typeof raw !== "object") throw new BrowserVaultError(400, "The trash selection is invalid.");
      const ticket = this.ticket(root, raw.path, raw.token), preview = await this.read(root, ticket), newPath = (target === "/" ? "" : target + "/") + ticket.entry.name;
      if (items.has(ticket.entry.path) || destinations.has(newPath.toLowerCase())) throw new BrowserVaultError(400, "The trash selection contains duplicate destinations.");
      await this.absent(parent, ticket.entry.name);
      destinations.add(newPath.toLowerCase());
      items.set(ticket.entry.path, { ticket, item: { trashPath: ticket.entry.path, newPath, version: preview.version }, used: false });
    }
    return { root: root.id, token: crypto.randomUUID(), folder: target, items: [...items.values()].map((value) => value.item) };
  }
  async absent(parent, name) {
    for await (const [entry] of parent.entries()) if (entry.toLowerCase() === name.toLowerCase()) refuse("A file or folder already occupies the restore destination; nothing will be overwritten.");
  }
  async restore(_root, _token, _path) {
    throw new BrowserVaultError(501, "Restoring into a vault folder requires the Windows desktop host. In the browser, preview a trash note and download an exact copy; vault trash stays untouched.");
  }
};

// client/trash-recovery-model.ts
var TRASH_ITEM_LIMITS = Object.freeze({ roots: 500, listed: 4096, selection: 20, files: 4096, entries: 16384, bytes: 512 * 1024 * 1024, previewBytes: 1024 * 1024, copyBytes: MAX_BINARY_BYTES });

// client/trash-recovery-browser.ts
var BROWSER_TREE_BYTES = 128 * 1024 * 1024;
var LIFETIME2 = 10 * 60 * 1e3;
var missing2 = (error) => error instanceof DOMException && error.name === "NotFoundError";
var changed = (text) => {
  throw new BrowserVaultError(409, text + " Refresh vault trash and inspect it again.");
};
async function digest2(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((n) => n.toString(16).padStart(2, "0")).join("");
}
var ordinal = (a, b) => a < b ? -1 : a > b ? 1 : 0;
var BrowserTrashItems = class {
  tickets = /* @__PURE__ */ new Map();
  clear() {
    this.tickets.clear();
  }
  prune() {
    const cutoff = Date.now() - LIFETIME2;
    for (const [key, ticket] of this.tickets) if (ticket.at < cutoff) this.tickets.delete(key);
    while (this.tickets.size > 4096) this.tickets.delete(this.tickets.keys().next().value);
  }
  async list(root) {
    this.prune();
    let trash;
    try {
      trash = await root.handle.getDirectoryHandle(".trash");
    } catch (error) {
      if (missing2(error)) return { root: root.id, entries: [], ignored: 0, canRestore: false, maxCopyBytes: TRASH_ITEM_LIMITS.copyBytes, maxReviewBytes: BROWSER_TREE_BYTES };
      throw error;
    }
    const entries = [], names = /* @__PURE__ */ new Set();
    let count = 0, ignored = 0;
    for await (const [name, handle] of trash.entries()) {
      if (++count > TRASH_ITEM_LIMITS.listed) throw new BrowserVaultError(413, "Vault trash contains more than 4096 root entries; no entries were changed.");
      if (names.has(name.toLowerCase())) changed("Vault trash contains ambiguous names.");
      names.add(name.toLowerCase());
      try {
        if (browserVaultPath(name) !== name || name.includes("/")) throw new Error("Not a stored root name");
      } catch {
        ignored++;
        continue;
      }
      let size = null, mtime = null;
      if (handle.kind === "file") {
        const file = await handle.getFile();
        size = file.size;
        mtime = file.lastModified;
        if (size > BROWSER_TREE_BYTES) {
          ignored++;
          continue;
        }
      }
      if (entries.length >= TRASH_ITEM_LIMITS.roots) throw new BrowserVaultError(413, "Vault trash contains more than 500 listed files/folders; no entries were changed.");
      const entry = { path: ".trash/" + name, name, kind: handle.kind === "file" ? "file" : "folder", size, mtime, token: crypto.randomUUID() };
      this.tickets.set(entry.token, { root: root.id, rootHandle: root.handle, trash, handle, entry, at: Date.now() });
      entries.push(entry);
    }
    this.prune();
    return { root: root.id, entries: entries.sort((a, b) => ordinal(a.name.toLowerCase(), b.name.toLowerCase()) || ordinal(a.name, b.name)), ignored, canRestore: false, maxCopyBytes: TRASH_ITEM_LIMITS.copyBytes, maxReviewBytes: BROWSER_TREE_BYTES };
  }
  ticket(root, path, token) {
    this.prune();
    const value = typeof token === "string" ? this.tickets.get(token) : null;
    if (!value || value.root !== root.id || value.entry.path !== path) return changed("The listed trash item is expired, foreign or replaced.");
    return value;
  }
  async current(root, ticket) {
    if (this.tickets.get(ticket.entry.token) !== ticket || !await root.handle.isSameEntry(ticket.rootHandle) || !await (await root.handle.getDirectoryHandle(".trash")).isSameEntry(ticket.trash)) changed("The selected vault or trash folder changed.");
    const handle = ticket.entry.kind === "file" ? await ticket.trash.getFileHandle(ticket.entry.name) : await ticket.trash.getDirectoryHandle(ticket.entry.name);
    if (!await handle.isSameEntry(ticket.handle)) changed("The listed trash file or folder was replaced.");
    return handle;
  }
  async inspect(root, path, token) {
    const ticket = this.ticket(root, path, token), handle = await this.current(root, ticket), files = [], folders = [];
    const identities = [];
    let bytes = 0, content = null, hasBom = false;
    const readFile = async (path2, handle2, parent, name) => {
      const file = await handle2.getFile();
      if (files.length >= TRASH_ITEM_LIMITS.files || bytes + file.size > BROWSER_TREE_BYTES) throw new BrowserVaultError(413, "Browser trash inspection supports at most 4096 files and 128 MiB of saved bytes.");
      if (ticket.entry.kind === "file" && (file.size !== ticket.entry.size || file.lastModified !== ticket.entry.mtime)) changed("The listed file changed.");
      const data = new Uint8Array(await file.arrayBuffer());
      const version3 = await digest2(data);
      if (data.length !== file.size) changed("The file size changed while inspecting.");
      files.push({ path: path2, version: version3, size: data.length });
      bytes += data.length;
      identities.push({ path: path2, handle: handle2, parent, name, size: file.size, mtime: file.lastModified });
      if (ticket.entry.kind === "file" && /\.md$/i.test(name) && data.length <= TRASH_ITEM_LIMITS.previewBytes) {
        try {
          content = new TextDecoder("utf-8", { fatal: true }).decode(data);
          hasBom = data[0] === 239 && data[1] === 187 && data[2] === 191;
        } catch {
        }
      }
    };
    const directoryNames = /* @__PURE__ */ new Map();
    if (handle.kind === "file") await readFile(ticket.entry.path, handle, ticket.trash, ticket.entry.name);
    else {
      const pending = [{ path: ticket.entry.path, handle, ancestors: [root.handle, ticket.trash, handle] }];
      while (pending.length) {
        const node = pending.pop(), names = /* @__PURE__ */ new Set(), exact = [];
        for await (const [name, child] of node.handle.entries()) {
          if (browserVaultPath(name) !== name || name.includes("/")) changed("The folder contains a hidden or invalid entry.");
          if (names.has(name.toLowerCase())) changed("The folder contains ambiguous names.");
          names.add(name.toLowerCase());
          exact.push(name + "/" + child.kind);
          if (files.length + folders.length >= TRASH_ITEM_LIMITS.entries) throw new BrowserVaultError(413, "Trash inspection supports at most 16384 entries.");
          const path2 = node.path + "/" + name;
          if (child.kind === "file") await readFile(path2, child, node.handle, name);
          else {
            for (const ancestor of node.ancestors) if (await child.isSameEntry(ancestor)) changed("The trash tree contains a cyclic directory.");
            folders.push(path2);
            identities.push({ path: path2, handle: child, parent: node.handle, name });
            pending.push({ path: path2, handle: child, ancestors: [...node.ancestors, child] });
          }
        }
        directoryNames.set(node.handle, exact.sort(ordinal));
      }
    }
    for (const item of identities) {
      const current = item.handle.kind === "file" ? await item.parent.getFileHandle(item.name) : await item.parent.getDirectoryHandle(item.name);
      if (!await current.isSameEntry(item.handle)) changed("A descendant identity changed while inspecting.");
      if (current.kind === "file") {
        const file = await current.getFile();
        if (file.size !== item.size || file.lastModified !== item.mtime) changed("Descendant bytes changed while inspecting.");
      }
    }
    for (const [directory3, expected] of directoryNames) {
      const actual = [];
      for await (const [name, entry] of directory3.entries()) actual.push(name + "/" + entry.kind);
      if (JSON.stringify(actual.sort(ordinal)) !== JSON.stringify(expected)) changed("The complete tree, including empty folders, changed while inspecting.");
    }
    await this.current(root, ticket);
    files.sort((a, b) => ordinal(a.path, b.path));
    folders.sort(ordinal);
    const version2 = ticket.entry.kind === "file" ? files[0].version : await digest2(new TextEncoder().encode(JSON.stringify({ files: files.map((f) => [f.path.slice(ticket.entry.path.length), f.version, f.size]), folders: folders.map((p) => p.slice(ticket.entry.path.length)) })));
    return { root: root.id, entry: ticket.entry, version: version2, files, folders, content, hasBom };
  }
  async copy(root, path, token, version2) {
    const ticket = this.ticket(root, path, token);
    if (ticket.entry.kind !== "file") throw new BrowserVaultError(400, "Download copy applies to a single file. Folder originals remain in trash.");
    if (ticket.entry.size > TRASH_ITEM_LIMITS.copyBytes) throw new BrowserVaultError(413, "Exact file-copy downloads support up to 16 MiB.");
    const inspection = await this.inspect(root, path, token);
    if (inspection.version !== version2) changed("The inspected file bytes changed before downloading.");
    const handle = await this.current(root, ticket), file = await handle.getFile();
    if (file.size !== ticket.entry.size || file.lastModified !== ticket.entry.mtime || file.size > TRASH_ITEM_LIMITS.copyBytes) changed("The copy source changed.");
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength !== file.size || await digest2(new Uint8Array(bytes)) !== version2) changed("The exact copy bytes changed.");
    const current = await this.current(root, ticket), observed = await current.getFile();
    if (observed.size !== file.size || observed.lastModified !== file.lastModified) changed("The copy source metadata changed while downloading.");
    return { root: root.id, entry: ticket.entry, version: inspection.version, base64: encodeBinary(bytes) };
  }
  refuseRestore() {
    throw new BrowserVaultError(501, "Direct trash restoration requires the Windows native host. Browser inspection and exact file-copy downloads keep every trash original intact.");
  }
};

// client/adapter-operations-browser.ts
var OPERATIONS = /* @__PURE__ */ new Set(["mkdir", "remove", "rmdir", "rename", "copy", "trash-local", "trash-system"]);
var missing3 = (error) => error instanceof DOMException && error.name === "NotFoundError";
var mismatch = (error) => error instanceof DOMException && error.name === "TypeMismatchError";
var conflict = (message) => {
  throw new BrowserVaultError(409, message + " Refresh the adapter paths before retrying; newer entries were retained.");
};
var hash = async (bytes) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
var parentPath = (path) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
var basename = (path) => path.slice(path.lastIndexOf("/") + 1);
var overlap = (left, right) => left.toLowerCase() === right.toLowerCase() || left.toLowerCase().startsWith(right.toLowerCase() + "/") || right.toLowerCase().startsWith(left.toLowerCase() + "/");
async function directory(root, path) {
  let current = root;
  for (const part of path ? path.split("/") : []) {
    current = await current.getDirectoryHandle(part);
  }
  return current;
}
async function lookup(root, path) {
  if (!path) {
    return root;
  }
  let parent;
  try {
    parent = await directory(root, parentPath(path));
  } catch (error) {
    if (missing3(error)) {
      return null;
    }
    throw error;
  }
  try {
    return await parent.getFileHandle(basename(path));
  } catch (error) {
    if (!missing3(error) && !mismatch(error)) {
      throw error;
    }
  }
  try {
    return await parent.getDirectoryHandle(basename(path));
  } catch (error) {
    if (missing3(error)) {
      return null;
    }
    throw error;
  }
}
async function canonicalSource(root, path) {
  let parent = root, prefix = "";
  const parts = path.split("/");
  for (let index = 0; index < parts.length; index++) {
    const found = await lookup(parent, parts[index]);
    if (!found) {
      throw new BrowserVaultError(404, "The requested adapter entry does not exist.");
    }
    const entries = [];
    for await (const entry of parent.entries()) {
      entries.push(entry);
    }
    let exact = entries.find(([name]) => name === parts[index]);
    if (!exact) {
      const identities = [];
      for (const entry of entries) {
        if (await entry[1].isSameEntry(found)) {
          identities.push(entry);
        }
      }
      const aliases = entries.filter(([name]) => name.toLowerCase() === parts[index].toLowerCase());
      exact = identities.length === 1 ? identities[0] : aliases.length === 1 ? aliases[0] : void 0;
    }
    if (!exact) {
      return conflict("The stored adapter source spelling is ambiguous.");
    }
    prefix += (prefix ? "/" : "") + exact[0];
    if (index === parts.length - 1) {
      return { path: prefix, handle: exact[1] };
    }
    if (exact[1].kind !== "directory") {
      throw new BrowserVaultError(400, "A file occupies an adapter parent path.");
    }
    parent = exact[1];
  }
  throw new BrowserVaultError(400, "Use a non-root adapter path.");
}
var BrowserAdapterOperations = class {
  constructor(hooks) {
    this.hooks = hooks;
  }
  hooks;
  tickets = /* @__PURE__ */ new Map();
  clear() {
    this.tickets.clear();
  }
  async tree(root, source) {
    const files = [], folders = [];
    let bytes = 0, entries = 0;
    const visit = async (path, handle) => {
      browserVaultPath(path, true);
      if (++entries > 16384) {
        throw new BrowserVaultError(413, "Browser adapter mutations support at most 16384 entries.");
      }
      if (handle.kind === "directory") {
        folders.push({ path, handle });
        for await (const [name, child] of handle.entries()) {
          await visit(path + "/" + name, child);
        }
      } else {
        if (files.length >= 4096) {
          throw new BrowserVaultError(413, "Browser adapter mutations support at most 4096 files.");
        }
        const file = await handle.getFile();
        bytes += file.size;
        if (file.size > MAX_BINARY_BYTES || bytes > 128 * 1024 * 1024) {
          throw new BrowserVaultError(413, "Browser adapter mutations support 16 MiB per file and 128 MiB per operation.");
        }
        const content = new Uint8Array(await file.arrayBuffer());
        if (content.length !== file.size) {
          conflict("An adapter file changed while reviewing it.");
        }
        files.push({ path, handle, size: content.length, modified: file.lastModified, version: await hash(content) });
      }
    };
    if (!await (await lookup(root.handle, source.path))?.isSameEntry(source.handle)) {
      conflict("The adapter source was replaced.");
    }
    await visit(source.path, source.handle);
    return { files, folders };
  }
  async parents(root, source, destination) {
    const paths = /* @__PURE__ */ new Set([""]);
    for (const path of [source, ...destination ? [destination] : []]) {
      const parts = parentPath(path).split("/").filter(Boolean);
      for (let count = 1; count <= parts.length; count++) {
        paths.add(parts.slice(0, count).join("/"));
      }
    }
    const result = [];
    for (const path of paths) {
      const handle = await lookup(root, path);
      if (handle && handle.kind !== "directory") {
        conflict("A file occupies a required adapter parent folder.");
      }
      result.push({ path, handle });
    }
    return result;
  }
  async verifyParents(root, parents) {
    for (const witness of parents) {
      const current = await lookup(root, witness.path);
      if (witness.handle ? !current || current.kind !== "directory" || !await current.isSameEntry(witness.handle) : current !== null) {
        conflict("An adapter parent was replaced, created or removed.");
      }
    }
  }
  async verify(plan, bytes = false) {
    await this.verifyParents(plan.root.handle, plan.parents);
    if (plan.review.operation === "mkdir") {
      if (await lookup(plan.root.handle, plan.review.path)) conflict("The adapter directory destination appeared after review.");
      return /* @__PURE__ */ new Map();
    }
    const actual = await this.tree(plan.root, { path: plan.review.path, handle: plan.review.folder ? plan.folders[0].handle : plan.files[0].handle });
    if (actual.files.length !== plan.files.length || actual.folders.length !== plan.folders.length) {
      conflict("The complete adapter tree changed after review.");
    }
    const values = /* @__PURE__ */ new Map();
    for (const file of plan.files) {
      const fresh = actual.files.find((entry) => entry.path === file.path);
      if (!fresh || fresh.version !== file.version || fresh.size !== file.size || fresh.modified !== file.modified || !await fresh.handle.isSameEntry(file.handle)) {
        conflict("An adapter file changed or was replaced after review.");
      }
      if (bytes) {
        const observed = await file.handle.getFile();
        if (observed.lastModified !== file.modified || observed.size !== file.size) {
          conflict("Adapter file metadata changed before its copy was read.");
        }
        const value = new Uint8Array(await observed.arrayBuffer());
        if (value.length !== file.size || await hash(value) !== file.version) {
          conflict("An adapter file changed while its copy was read.");
        }
        values.set(file.path, value);
      }
    }
    for (const folder2 of plan.folders) {
      const fresh = actual.folders.find((entry) => entry.path === folder2.path);
      if (!fresh || !await fresh.handle.isSameEntry(folder2.handle)) {
        conflict("An adapter directory was replaced after review.");
      }
    }
    return values;
  }
  async prepare(root, input) {
    if (input.root !== root.id) {
      conflict("The selected browser vault changed.");
    }
    if (!OPERATIONS.has(input.operation)) {
      throw new BrowserVaultError(400, "Choose a supported adapter operation.");
    }
    if (input.operation === "trash-system") {
      throw new BrowserVaultError(501, "System trash is unavailable in the standalone browser; no file was changed.");
    }
    if (input.path === "/" || input.path === "" || input.path === ".") {
      throw new BrowserVaultError(403, "The selected vault root cannot be mutated.");
    }
    if (input.recursive !== void 0 && typeof input.recursive !== "boolean") {
      throw new BrowserVaultError(400, "The recursive option must be Boolean.");
    }
    if (input.operation === "mkdir") {
      if (input.newPath !== void 0 && input.newPath !== null) throw new BrowserVaultError(400, "Directory creation has no destination parameter.");
      const path = browserVaultPath(input.path, true), parents2 = await this.parents(root.handle, path, null);
      const review2 = { root: root.id, token: crypto.randomUUID().replaceAll("-", ""), operation: "mkdir", path, newPath: null, folder: true, files: [], folders: [] };
      const plan2 = { root, review: review2, parents: parents2, files: [], folders: [], at: Date.now() };
      await this.verify(plan2);
      this.remember(plan2);
      return structuredClone(review2);
    }
    const source = await canonicalSource(root.handle, browserVaultPath(input.path, true)), folder2 = source.handle.kind === "directory";
    if (input.operation === "remove" && folder2 || input.operation === "rmdir" && !folder2) {
      throw new BrowserVaultError(400, "Use remove for files and rmdir for folders.");
    }
    let destination = null;
    if (input.operation === "rename" || input.operation === "copy") {
      if (input.newPath === "/" || input.newPath === "" || input.newPath === ".") {
        throw new BrowserVaultError(403, "Use a non-root adapter destination.");
      }
      destination = browserVaultPath(input.newPath, true);
    } else if (input.newPath !== void 0 && input.newPath !== null) {
      throw new BrowserVaultError(400, "This adapter operation has no destination parameter.");
    }
    if (input.operation === "trash-local") {
      destination = ".trash/" + crypto.randomUUID().replaceAll("-", "") + "-" + basename(source.path);
    }
    if (destination) {
      const occupied = await lookup(root.handle, destination);
      let same = false;
      if (occupied) {
        same = (await canonicalSource(root.handle, destination)).path === source.path;
      }
      if (occupied && !(input.operation === "rename" && same)) {
        conflict("The adapter destination already exists.");
      }
      if (folder2 && source.path !== destination && !(input.operation === "rename" && same) && overlap(source.path, destination)) {
        conflict("Adapter source and destination trees must not overlap.");
      }
    }
    const parents = await this.parents(root.handle, source.path, destination), tree = await this.tree(root, source);
    if (input.operation === "rmdir" && !input.recursive && (tree.files.length > 0 || tree.folders.length > 1)) {
      conflict("The adapter folder is not empty. Pass recursive to remove its reviewed contents.");
    }
    const token = crypto.randomUUID().replaceAll("-", "");
    const review = {
      root: root.id,
      token,
      operation: input.operation,
      path: source.path,
      newPath: destination,
      folder: folder2,
      files: tree.files.map(({ path, version: version2, size }) => ({ path, version: version2, size })),
      folders: tree.folders.map((folder3) => folder3.path)
    };
    const plan = { root, review, parents, ...tree, at: Date.now() };
    await this.verify(plan);
    this.remember(plan);
    return structuredClone(review);
  }
  remember(plan) {
    for (const [key, value] of this.tickets) {
      if (Date.now() - value.at > 6e5) {
        this.tickets.delete(key);
      }
    }
    while (this.tickets.size >= 32) {
      this.tickets.delete(this.tickets.keys().next().value);
    }
    this.tickets.set(plan.review.token, plan);
  }
  async ensureParents(plan, created) {
    for (const witness of plan.parents) {
      if (witness.handle) {
        continue;
      }
      if (await lookup(plan.root.handle, witness.path)) {
        conflict("An adapter destination parent appeared after review.");
      }
      const parent = await directory(plan.root.handle, parentPath(witness.path));
      const handle = await parent.getDirectoryHandle(basename(witness.path), { create: true });
      witness.handle = handle;
      created.push({ path: witness.path, handle });
      await this.verifyParents(plan.root.handle, plan.parents.filter((parent2) => parent2.handle !== null));
    }
  }
  async createDirectory(root, path, created) {
    if (await lookup(root, path)) {
      conflict("An adapter output directory already exists.");
    }
    const parent = await directory(root, parentPath(path)), handle = await parent.getDirectoryHandle(basename(path), { create: true });
    created.push({ path, handle });
    if (!await (await lookup(root, path))?.isSameEntry(handle)) {
      conflict("A newly created adapter output directory was replaced.");
    }
  }
  async createFile(root, path, bytes, files) {
    if (await lookup(root, path)) {
      conflict("An adapter output file already exists.");
    }
    const version2 = await hash(bytes);
    const index = files.length;
    await this.hooks.write(root, path, bytes, (handle) => {
      files.push({ path, handle, version: version2, size: bytes.length, modified: null });
    });
    const output = files[index];
    if (!output) {
      conflict("The adapter output did not acknowledge its stored file.");
    }
    const saved = await output.handle.getFile();
    if (saved.size !== output.size || await hash(new Uint8Array(await saved.arrayBuffer())) !== version2) {
      conflict("Adapter output bytes changed before their metadata was recorded.");
    }
    output.modified = saved.lastModified;
  }
  async verifyOutputs(root, files, folders) {
    for (const folder2 of folders) {
      if (!await (await lookup(root, folder2.path))?.isSameEntry(folder2.handle)) {
        conflict("An adapter output directory was replaced.");
      }
    }
    for (const file of files) {
      const handle = await lookup(root, file.path);
      if (!handle || handle.kind !== "file" || !await handle.isSameEntry(file.handle)) {
        conflict("An adapter output file was replaced.");
      }
      const saved = await file.handle.getFile();
      if (file.modified === null || saved.lastModified !== file.modified || saved.size !== file.size || await hash(new Uint8Array(await saved.arrayBuffer())) !== file.version) {
        conflict("Adapter output bytes or metadata changed before acknowledgement.");
      }
    }
  }
  async removeFile(root, file) {
    const parent = await directory(root, parentPath(file.path)), handle = await parent.getFileHandle(basename(file.path));
    if (!await handle.isSameEntry(file.handle)) {
      conflict("An adapter file was replaced before removal.");
    }
    const saved = await handle.getFile();
    if (file.modified === null || saved.lastModified !== file.modified || saved.size !== file.size || await hash(new Uint8Array(await saved.arrayBuffer())) !== file.version) {
      conflict("Adapter bytes or metadata changed before removal.");
    }
    if (!await parent.isSameEntry(await directory(root, parentPath(file.path))) || !await (await parent.getFileHandle(basename(file.path))).isSameEntry(file.handle)) {
      conflict("An adapter parent or file was replaced before removal.");
    }
    const current = await (await parent.getFileHandle(basename(file.path))).getFile();
    if (current.size !== file.size || current.lastModified !== file.modified) {
      conflict("Adapter metadata changed immediately before removal.");
    }
    await parent.removeEntry(basename(file.path));
  }
  async removeDirectory(root, folder2) {
    const parent = await directory(root, parentPath(folder2.path));
    if (!await (await parent.getDirectoryHandle(basename(folder2.path))).isSameEntry(folder2.handle)) {
      conflict("An adapter directory was replaced before removal.");
    }
    for await (const _ of folder2.handle.entries()) {
      return conflict("New content appeared in an adapter directory before removal.");
    }
    if (!await parent.isSameEntry(await directory(root, parentPath(folder2.path)))) {
      conflict("An adapter ancestor was replaced before directory removal.");
    }
    await parent.removeEntry(basename(folder2.path));
  }
  async cleanup(root, files, folders) {
    const failures = [];
    for (const file of [...files].reverse()) {
      try {
        await this.removeFile(root, file);
      } catch {
        failures.push(file.path);
      }
    }
    for (const folder2 of [...folders].sort((a, b) => b.path.length - a.path.length)) {
      try {
        await this.removeDirectory(root, folder2);
      } catch {
        failures.push(folder2.path);
      }
    }
    return failures;
  }
  async commit(root, token) {
    const plan = typeof token === "string" ? this.tickets.get(token) : void 0;
    if (typeof token === "string") {
      this.tickets.delete(token);
    }
    if (!plan || plan.root !== root || Date.now() - plan.at > 6e5) {
      throw new BrowserVaultError(428, "This adapter review is missing, expired or belongs to a previous selection. Prepare it again.");
    }
    const review = plan.review, changed2 = [], createdParents = [], stageFiles = [], stageFolders = [], outputFiles = [], outputFolders = [];
    let published = false;
    const remainingFolders = async () => {
      for (const folder2 of plan.folders) {
        if (!changed2.includes(folder2.path) && !await (await lookup(root.handle, folder2.path))?.isSameEntry(folder2.handle)) {
          conflict("An adapter source directory was replaced during removal.");
        }
      }
    };
    const removeSource = async () => {
      for (const file of plan.files) {
        await this.verifyParents(root.handle, plan.parents);
        await remainingFolders();
        await this.removeFile(root.handle, file);
        changed2.push(file.path);
      }
      for (const folder2 of [...plan.folders].sort((a, b) => b.path.length - a.path.length)) {
        await this.verifyParents(root.handle, plan.parents);
        await remainingFolders();
        await this.removeDirectory(root.handle, folder2);
        changed2.push(folder2.path);
      }
    };
    try {
      const bytes = await this.verify(plan, Boolean(review.newPath));
      if (review.operation === "mkdir") {
        await this.ensureParents(plan, createdParents);
        await this.createDirectory(root.handle, review.path, outputFolders);
        changed2.push(review.path);
      } else if (review.newPath && review.path !== review.newPath) {
        await this.ensureParents(plan, createdParents);
        const staging = (parentPath(review.newPath) ? parentPath(review.newPath) + "/" : "") + ".slopsidian-adapter-stage-" + crypto.randomUUID();
        const copy = async (destination, files, folders) => {
          if (review.folder) {
            for (const folder2 of [...plan.folders].sort((a, b) => a.path.length - b.path.length)) {
              await this.createDirectory(root.handle, destination + folder2.path.slice(review.path.length), folders);
            }
          }
          for (const file of plan.files) {
            await this.createFile(root.handle, destination + file.path.slice(review.path.length), bytes.get(file.path), files);
          }
          await this.verifyOutputs(root.handle, files, folders);
        };
        await copy(staging, stageFiles, stageFolders);
        await this.verify(plan);
        const occupied = await lookup(root.handle, review.newPath);
        const caseOnly = occupied && review.operation === "rename" && (await canonicalSource(root.handle, review.newPath)).path === review.path;
        if (occupied && !caseOnly) {
          conflict("The adapter destination appeared after review.");
        }
        if (caseOnly) {
          await removeSource();
        }
        await copy(review.newPath, outputFiles, outputFolders);
        published = true;
        await this.verifyParents(root.handle, plan.parents);
        if (review.operation !== "copy" && !caseOnly) {
          await this.verify(plan);
          await removeSource();
        }
        const leftovers = await this.cleanup(root.handle, stageFiles, stageFolders);
        if (leftovers.length) {
          throw new BrowserVaultError(500, "The adapter output was published, but staging cleanup failed. Inspect: " + leftovers.join(", "));
        }
      } else if (review.operation === "remove" || review.operation === "rmdir") {
        await removeSource();
      }
      if ((review.operation === "remove" || review.operation === "rmdir" || review.newPath && review.operation !== "copy" && review.path !== review.newPath) && await lookup(root.handle, review.path)) {
        const sameAlias = review.newPath && review.path.toLowerCase() === review.newPath.toLowerCase();
        if (!sameAlias) conflict("An entry still exists at the removed adapter source.");
      }
      return { root: root.id, token: review.token, operation: review.operation, path: review.path, newPath: review.newPath, folder: review.folder };
    } catch (error) {
      if (published || changed2.length) {
        throw new BrowserVaultError(500, "The adapter operation changed storage but could not fully acknowledge its outcome. Do not retry blindly. Changed: " + changed2.join(", ") + ". Destination: " + (review.newPath ?? "none") + ". Staging copies were retained where possible. " + String(error));
      }
      const leftovers = [...await this.cleanup(root.handle, outputFiles, outputFolders), ...await this.cleanup(root.handle, stageFiles, stageFolders)];
      leftovers.push(...await this.cleanup(root.handle, [], createdParents));
      if (leftovers.length) {
        throw new BrowserVaultError(500, "The adapter operation failed and cleanup is incomplete. Inspect these preserved paths before retrying: " + leftovers.join(", ") + ". " + String(error));
      }
      throw error;
    }
  }
};

// client/browser-file-metadata.ts
function observeBrowserFile(file) {
  return Object.freeze({ size: file.size, modified: file.lastModified });
}
function matchesBrowserFile(file, metadata) {
  return file.size === metadata.size && file.lastModified === metadata.modified;
}

// client/browser-vault-config-directory.ts
function browserConfigurationDirectory(value) {
  if (typeof value !== "string") {
    throw new BrowserVaultError(400, "A configuration folder name is required.");
  }
  try {
    return configurationDirectoryName(value);
  } catch (error) {
    throw new BrowserVaultError(400, error instanceof Error ? error.message : String(error));
  }
}
async function inspectBrowserConfigurationDirectory(root, name, current) {
  current();
  let directory3;
  try {
    directory3 = await root.getDirectoryHandle(name);
  } catch (error) {
    current();
    if (error instanceof DOMException && error.name === "NotFoundError") {
      return { directory: null, entries: [] };
    }
    if (error instanceof DOMException && error.name === "TypeMismatchError") {
      throw new BrowserVaultError(409, "A file occupies the requested configuration folder. It was retained.");
    }
    throw error;
  }
  current();
  let exact = false;
  for await (const [actual, handle] of root.entries()) {
    current();
    if (actual === name && handle.kind === "directory" && await handle.isSameEntry(directory3)) {
      exact = true;
      break;
    }
  }
  if (!exact) {
    throw new BrowserVaultError(409, "The configuration folder's actual name or identity differs. Select its exact name.");
  }
  const entries = [];
  let bytes = 0;
  const walk = async (parent, prefix) => {
    for await (const [name2, handle] of parent.entries()) {
      current();
      if (entries.length >= 16384) {
        throw new BrowserVaultError(413, "Reviewing this configuration folder exceeds 16384 entries. No configuration was switched.");
      }
      const path = prefix + name2;
      if (handle.kind === "directory") {
        entries.push({ path, handle });
        await walk(handle, path + "/");
        const latest = await parent.getDirectoryHandle(name2);
        current();
        if (!await latest.isSameEntry(handle)) {
          throw new BrowserVaultError(409, "A configuration directory was replaced during review: " + path);
        }
      } else {
        const file = await handle.getFile();
        current();
        bytes += file.size;
        if (file.size > 16 * 1024 * 1024 || bytes > 256 * 1024 * 1024) {
          throw new BrowserVaultError(413, "Reviewing this configuration folder supports files up to 16 MiB and 256 MiB in total. Its bytes were retained.");
        }
        const content = await file.arrayBuffer();
        current();
        if (content.byteLength !== file.size) {
          throw new BrowserVaultError(409, "Configuration file bytes changed during review: " + path);
        }
        const hash2 = new Uint8Array(await crypto.subtle.digest("SHA-256", content));
        current();
        const version2 = Array.from(hash2, (byte) => byte.toString(16).padStart(2, "0")).join("");
        const latest = await handle.getFile();
        current();
        if (latest.size !== file.size || latest.lastModified !== file.lastModified) {
          throw new BrowserVaultError(409, "Configuration file metadata changed during review: " + path);
        }
        const occupant = await parent.getFileHandle(name2);
        current();
        if (!await occupant.isSameEntry(handle)) {
          throw new BrowserVaultError(409, "A configuration file was replaced during review: " + path);
        }
        entries.push({ path, handle, version: version2, size: file.size, modified: file.lastModified });
      }
    }
  };
  await walk(directory3, "");
  current();
  const final = await root.getDirectoryHandle(name);
  current();
  if (!await final.isSameEntry(directory3)) {
    throw new BrowserVaultError(409, "The configuration folder changed during review. No configuration was switched.");
  }
  return { directory: directory3, entries: entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0) };
}
async function assertBrowserConfigurationDirectory(before, after) {
  const conflict2 = () => {
    throw new BrowserVaultError(409, "The prepared configuration folder changed. Review it again; all existing bytes were retained.");
  };
  if (Boolean(before.directory) !== Boolean(after.directory) || before.entries.length !== after.entries.length) {
    conflict2();
  }
  if (before.directory && after.directory && !await before.directory.isSameEntry(after.directory)) {
    conflict2();
  }
  for (let index = 0; index < before.entries.length; index++) {
    const left = before.entries[index], right = after.entries[index];
    if (left.path !== right.path || left.handle.kind !== right.handle.kind || left.version !== right.version || left.size !== right.size || left.modified !== right.modified || !await left.handle.isSameEntry(right.handle)) {
      conflict2();
    }
  }
}
function browserConfigurationAppearancePath(configDir, value, validate) {
  if (typeof value !== "string" || !value.startsWith(configDir + "/")) {
    throw new BrowserVaultError(400, "Appearance resources must belong to the selected configuration folder.");
  }
  const validated = validate(".obsidian/" + value.slice(configDir.length + 1));
  return configDir + validated.slice(".obsidian".length);
}

// client/browser-vault.ts
var BrowserVaultError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
  status;
};
var FOLDER_FILE_LIMIT = 4096;
var FOLDER_ENTRY_LIMIT = 16384;
var FOLDER_BYTE_LIMIT = 128 * 1024 * 1024;
var summarize = (paths) => paths.length === 0 ? "none" : paths.slice(0, 10).join(", ") + (paths.length > 10 ? ` and ${paths.length - 10} more` : "");
var COMMUNITY_ASSETS = ["manifest.json", "main.js", "styles.css"];
var COMMUNITY_LIMITS = { "manifest.json": 64 * 1024, "main.js": 16 * 1024 * 1024, "styles.css": 4 * 1024 * 1024 };
var COMMUNITY_CONFIGURATION_LIMIT = 1024 * 1024;
var COMMUNITY_TREE_ENTRIES = 4096;
var COMMUNITY_TREE_BYTES = 256 * 1024 * 1024;
function object(value, message, status = 400) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new BrowserVaultError(status, message);
  }
  return value;
}
function missing4(error) {
  return error instanceof DOMException && error.name === "NotFoundError";
}
var CancelledRevisionPoll = class extends Error {
};
function checkPoll(poll) {
  if (poll?.cancelled) throw new CancelledRevisionPoll();
}
async function mapVaultReads(values, read, poll) {
  const results = new Array(values.length);
  let next = 0, failed = false;
  let failure;
  await Promise.all(Array.from({ length: Math.min(32, values.length) }, async () => {
    while (!failed && !poll?.cancelled) {
      const index = next++;
      if (index >= values.length) {
        return;
      }
      try {
        results[index] = await read(values[index]);
      } catch (error) {
        if (!failed) {
          failed = true;
          failure = error;
        }
      }
    }
  }));
  if (failed) {
    throw failure;
  }
  checkPoll(poll);
  return results;
}
function browserVaultPath(value, allowHidden = false, allowRoot = false) {
  if (allowRoot && (value === "" || value === "/")) {
    return "/";
  }
  if (typeof value !== "string" || !value.trim() || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) {
    throw new BrowserVaultError(400, "A relative vault path is required.");
  }
  const path = value.replaceAll("\\", "/");
  if (path.split("/").some((segment) => !segment || segment === "." || segment === ".." || segment.length > 255 || !allowHidden && segment.startsWith(".") || /[. ]$|[<>:"|?*\x00-\x1f]/.test(segment) || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])($|\.)/i.test(segment))) {
    throw new BrowserVaultError(400, "Use a valid relative vault path without hidden, reserved, or traversal segments.");
  }
  return path;
}
function validateBrowserWorkspace(value) {
  const layout = object(value, "The workspace must contain a layout.", 422);
  if (layout.version !== 1) {
    throw new BrowserVaultError(422, "The workspace must have version 1.");
  }
  const identifiers = /* @__PURE__ */ new Set();
  const leaves = /* @__PURE__ */ new Set();
  const visit = (value2, depth, allowStacked = true) => {
    const node = object(value2, "Invalid workspace item.", 422);
    if (node.stacked !== void 0 && typeof node.stacked !== "boolean" || node.stacked === true && (node.type !== "tabs" || !allowStacked)) {
      throw new BrowserVaultError(422, "Only main or popup tab groups may have a Boolean stacked preference.");
    }
    if (depth > 64 || identifiers.size >= 4096 || typeof node.id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(node.id) || identifiers.has(node.id)) {
      throw new BrowserVaultError(422, "Workspace items need unique valid identifiers within a supported layout size.");
    }
    identifiers.add(node.id);
    if (node.dimension != null && (typeof node.dimension !== "number" || !Number.isFinite(node.dimension) || node.dimension <= 0 || node.dimension > 100)) {
      throw new BrowserVaultError(422, "Pane dimensions must be numbers greater than zero and at most 100.");
    }
    if (node.type === "leaf") {
      const state = object(node.state, "A workspace leaf needs a view state.", 422);
      if (node.children != null || state.pinned !== void 0 && typeof state.pinned !== "boolean") {
        throw new BrowserVaultError(422, "Workspace leaves need a Boolean pin state and cannot contain children.");
      }
      try {
        validateViewType(state.type);
        copyViewData(state.state);
      } catch (error) {
        if (!(error instanceof ViewStateError)) {
          throw error;
        }
        throw new BrowserVaultError(422, error.message);
      }
      if (state.type === "markdown" || state.type === "empty") {
        const note = state.state == null ? null : object(state.state, "Invalid note state.", 422);
        const file = note?.file;
        const mode = note?.mode;
        if (mode != null && mode !== "source" && mode !== "preview") {
          throw new BrowserVaultError(422, "A Markdown view mode must be source or preview.");
        }
        if (state.type === "markdown") {
          if (note?.source != null && typeof note.source !== "boolean") {
            throw new BrowserVaultError(422, "A Markdown view's source flag must be Boolean.");
          }
          if (!browserVaultPath(file).toLowerCase().endsWith(".md")) {
            throw new BrowserVaultError(422, "A Markdown leaf must refer to a Markdown file.");
          }
        } else if (file != null || mode === "preview") {
          throw new BrowserVaultError(422, "An empty leaf cannot contain a file or a reading view.");
        }
      }
      leaves.add(node.id);
      return;
    }
    if (!Array.isArray(node.children) || !node.children.length || node.state != null) {
      throw new BrowserVaultError(422, "Workspace containers need children and cannot contain a view state.");
    }
    if (node.type === "tabs") {
      if (!Number.isInteger(node.currentTab) || Number(node.currentTab) < 0 || Number(node.currentTab) >= node.children.length || node.children.some((child) => object(child, "Invalid tab.", 422).type !== "leaf")) {
        throw new BrowserVaultError(422, "A tab group needs leaves and a valid selected tab.");
      }
    } else if (node.type !== "split" || !["horizontal", "vertical"].includes(String(node.direction)) || node.children.some((child) => !["tabs", "split"].includes(String(object(child, "Invalid split.", 422).type)))) {
      throw new BrowserVaultError(422, "A split needs a valid direction and tab-group or split children.");
    }
    node.children.forEach((child) => visit(child, depth + 1, allowStacked));
  };
  if (object(layout.main, "A root split is required.", 422).type !== "split") {
    throw new BrowserVaultError(422, "A root split is required.");
  }
  visit(layout.main, 0);
  for (const value2 of [layout.left, layout.right]) {
    if (value2 != null) {
      const side = object(value2, "Invalid sidebar state.", 422);
      if (typeof side.width !== "number" || !Number.isFinite(side.width) || side.width < 160 || side.width > 600 || typeof side.collapsed !== "boolean") {
        throw new BrowserVaultError(422, "Sidebar widths must be between 160 and 600 pixels.");
      }
      if (side.root != null) {
        if (object(side.root, "A sidedock requires a root split.", 422).type !== "split") {
          throw new BrowserVaultError(422, "A sidedock requires a root split.");
        }
        visit(side.root, 0, false);
      }
    }
  }
  if (typeof layout.active !== "string" || !leaves.has(layout.active)) {
    throw new BrowserVaultError(422, "The active workspace item must identify a leaf.");
  }
  if (layout.views != null) {
    for (const [id, state] of Object.entries(object(layout.views, "Invalid workspace view states.", 422))) {
      if (!id.trim() || id.length > 256 || id.includes("\0")) {
        throw new BrowserVaultError(422, "Invalid workspace view identifier.");
      }
      object(state, "Workspace view states must be objects.", 422);
    }
  }
}
function decode(bytes, path) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    if (!(error instanceof TypeError)) {
      throw error;
    }
    throw new BrowserVaultError(422, `The file is not valid UTF-8: ${path}`);
  }
}
function textBytes(value) {
  if (typeof value !== "string" || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) {
    throw new BrowserVaultError(400, "File content must be a valid Unicode string.");
  }
  return new TextEncoder().encode(value);
}
function browserWriteOptions(value) {
  try {
    captureWriteOptions(value, false);
  } catch (error) {
    if (error instanceof WriteOptionsError) {
      throw new BrowserVaultError(error.status, error.message);
    }
    throw error;
  }
}
async function version(bytes) {
  const digest3 = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...digest3].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function directory2(root, parts, create = false) {
  let result = root;
  for (const name of parts) {
    result = await result.getDirectoryHandle(name, { create });
  }
  return result;
}
async function adapterParents(root, path) {
  const result = [{ parts: [], handle: root }];
  const parts = path.split("/").slice(0, -1);
  let handle = root;
  for (let index = 0; index < parts.length; index++) {
    handle = await handle.getDirectoryHandle(parts[index]);
    result.push({ parts: parts.slice(0, index + 1), handle });
  }
  return result;
}
async function verifyAdapterParents(root, parents) {
  for (const parent of parents) {
    let current;
    try {
      current = await directory2(root, parent.parts);
    } catch (error) {
      if (missing4(error) || error instanceof DOMException && error.name === "TypeMismatchError") {
        throw new BrowserVaultError(409, "An adapter parent folder was replaced; the newer location was retained.");
      }
      throw error;
    }
    if (!await current.isSameEntry(parent.handle)) {
      throw new BrowserVaultError(409, "An adapter parent folder was replaced; the newer location was retained.");
    }
  }
}
async function optionalFile(root, path) {
  const parts = path.split("/");
  try {
    return await (await directory2(root, parts.slice(0, -1))).getFileHandle(parts.at(-1));
  } catch (error) {
    if (missing4(error)) {
      return null;
    }
    throw error;
  }
}
async function entryExists(root, path) {
  const parts = path.split("/");
  let parent;
  try {
    parent = await directory2(root, parts.slice(0, -1));
  } catch (error) {
    if (missing4(error)) {
      return false;
    }
    throw error;
  }
  try {
    await parent.getFileHandle(parts.at(-1));
    return true;
  } catch (error) {
    if (missing4(error)) {
      return false;
    }
    if (error instanceof DOMException && error.name === "TypeMismatchError") {
      return true;
    }
    throw error;
  }
}
function describe(path, file) {
  const name = path.split("/").at(-1);
  const dot = name.lastIndexOf(".");
  return { path, name, basename: dot > 0 ? name.slice(0, dot) : name, extension: dot > 0 ? name.slice(dot + 1) : "", stat: { ctime: 0, mtime: file.lastModified, size: file.size } };
}
async function documentFrom(handle, path) {
  return documentFromFile(await handle.getFile(), path);
}
async function documentFromFile(file, path) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return { file: describe(path, file), content: decode(bytes, path), version: await version(bytes), hasBom: bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 };
}
var BrowserVault = class {
  constructor(definitions, legacyIds, store) {
    this.definitions = definitions;
    this.legacyIds = legacyIds;
    this.store = store;
    this.definitions = definitions.map((definition) => definition.id === "webviewer" ? { ...definition, implemented: false } : definition);
  }
  definitions;
  legacyIds;
  store;
  adapterOperations = new BrowserAdapterOperations({ write: async (root, path, bytes, committed) => {
    await this.writeRaw(root, path, bytes, true, null, false, committed, void 0, true);
  } });
  adapterTickets = /* @__PURE__ */ new Map();
  trashRecovery = new BrowserTrashRecovery();
  trashItems = new BrowserTrashItems();
  selections = /* @__PURE__ */ new Map();
  recent = [];
  current = null;
  pending = Promise.resolve();
  revisionPoll = null;
  revision = 0;
  fingerprint = "";
  lastPoll = 0;
  configurationPreparation = null;
  async initialize() {
    this.recent = await this.store.list();
  }
  choices(supported) {
    return { supported, recent: this.recent.toSorted((a, b) => b.openedAt - a.openedAt).map(({ id, name }) => ({ id, name })) };
  }
  async select(handle) {
    this.recent = await this.store.list();
    for (const record of this.recent) {
      if (await handle.isSameEntry(record.handle)) {
        this.selections.set(record.id, handle);
        return record.id;
      }
    }
    const id = "browser-vault:" + crypto.randomUUID();
    this.selections.set(id, handle);
    return id;
  }
  async reconnect(id) {
    const record = this.recent.find((record2) => record2.id === id);
    if (!record) {
      throw new BrowserVaultError(404, "This recent vault is no longer available. Select its folder again.");
    }
    if (await record.handle.requestPermission({ mode: "readwrite" }) !== "granted") {
      throw new BrowserVaultError(403, "Read/write permission was not granted. Reconnect the vault or select its folder again.");
    }
    this.selections.set(id, record.handle);
    return id;
  }
  request(path, method = "GET", body, options) {
    const selected = this.current;
    const expectedOwner = options?.configurationOwner;
    let poll;
    const run = async () => {
      try {
        const url = new URL(path, "https://vault.invalid");
        if (url.origin !== "https://vault.invalid" || !url.pathname.startsWith("/api/")) {
          throw new BrowserVaultError(400, "Invalid browser vault request.");
        }
        if (!["/api/vault/open", "/api/vault/create"].includes(url.pathname) && selected !== this.current) {
          throw new BrowserVaultError(409, "The selected vault changed before this request could run.");
        }
        const operation = async () => {
          if (!["/api/vault/open", "/api/vault/create"].includes(url.pathname)) {
            if (selected !== this.current || expectedOwner !== void 0 && expectedOwner !== this.current?.configurationOwner) {
              throw new BrowserVaultError(409, "The selected configuration owner changed before this request could run.");
            }
            if (selected && (expectedOwner !== void 0 || method !== "GET" || /^\/api\/(?:configuration|core|community-plugins|plugins|workspace|appearance|vault\/config-directory)(?:\/|$)/.test(url.pathname))) {
              await this.assertPersistedConfigurationOwner(selected);
            }
          }
          return this.dispatch(url, method, body, poll);
        };
        if (method !== "GET" && selected && typeof navigator !== "undefined" && navigator.locks) {
          return await navigator.locks.request("vault-dotnet:" + selected.id, operation);
        }
        return await operation();
      } catch (error) {
        if (error instanceof BrowserVaultError) {
          return { status: error.status, error: error.message };
        }
        if (error instanceof DOMException) {
          const status = { NotAllowedError: 403, SecurityError: 403, NotFoundError: 404, TypeMismatchError: 409, InvalidModificationError: 409, NoModificationAllowedError: 409, AbortError: 409, NotReadableError: 409, QuotaExceededError: 507 }[error.name] ?? 500;
          return { status, error: `Browser filesystem ${error.name}: ${error.message}. Reconnect the folder if access was revoked.` };
        }
        throw error;
      }
    };
    let requestPath;
    try {
      const url = new URL(path, "https://vault.invalid");
      if (url.origin === "https://vault.invalid") requestPath = url.pathname;
    } catch {
    }
    if (this.revisionPoll) this.revisionPoll.cancelled = true;
    poll = method === "GET" && requestPath === "/api/vault/revision" ? { cancelled: false } : void 0;
    this.revisionPoll = poll ?? null;
    const queued = async () => {
      try {
        return await run();
      } finally {
        if (this.revisionPoll === poll) this.revisionPoll = null;
      }
    };
    const result = this.pending.then(queued, queued);
    this.pending = result;
    return result;
  }
  requireRoot(expected) {
    if (!this.current) {
      throw new BrowserVaultError(409, "Open a vault first.");
    }
    if (expected !== void 0 && expected !== this.current.id) {
      throw new BrowserVaultError(409, "The selected vault changed. Reload before saving or performing file operations.");
    }
    return this.current;
  }
  configurationDir(root) {
    return browserConfigurationDirectory(root.configDir ?? DEFAULT_CONFIG_DIRECTORY);
  }
  requireConfigurationOwner(root, owner) {
    if (this.current !== root || typeof owner !== "string" || owner !== root.configurationOwner) {
      throw new BrowserVaultError(409, "The selected configuration owner changed. Reload Settings before switching its folder.");
    }
  }
  async assertPersistedConfigurationOwner(root) {
    if (!this.store.compareAndPut) {
      return;
    }
    const stored = (await this.store.list()).find((record) => record.id === root.id);
    this.requireConfigurationOwner(root, root.configurationOwner);
    if (!stored || stored.configurationOwner !== root.configurationOwner || this.configurationDir(stored) !== this.configurationDir(root)) {
      throw new BrowserVaultError(409, "Another tab changed this vault's configuration selection. Reopen the vault before saving Settings.");
    }
  }
  async persistConfigurationRecord(record, expectedOwner, requireAtomic) {
    if (this.store.compareAndPut) {
      if (!await this.store.compareAndPut(record, expectedOwner)) {
        throw new BrowserVaultError(409, "The saved vault configuration owner changed. Its newer selection was retained.");
      }
    } else {
      if (requireAtomic) {
        throw new BrowserVaultError(501, "Switching configuration folders requires guarded persistent vault storage. This host has no transactional selection writer.");
      }
      await this.store.put(record);
    }
  }
  async validateConfigurationTarget(root) {
    await this.configurationDocument(root, "app");
    await this.configurationDocument(root, "appearance");
    await this.enablement(root);
    await this.communityConfiguration(root);
    const workspace = await this.readJson(root.handle, this.configurationDir(root) + "/vault-dotnet-workspace.json");
    if (workspace !== void 0) {
      validateBrowserWorkspace(workspace);
    }
  }
  async configurationDirectoryRequest(root, path, body) {
    const data = object(body, "A configuration folder selection is required.");
    this.requireRoot(data.root ?? null);
    this.requireConfigurationOwner(root, data.configurationOwner);
    const current = () => this.requireConfigurationOwner(root, data.configurationOwner);
    if (path.endsWith("/prepare")) {
      this.configurationPreparation = null;
      const configDir2 = browserConfigurationDirectory(data.configDir);
      const tree = await inspectBrowserConfigurationDirectory(root.handle, configDir2, current);
      const target = { ...root, configDir: configDir2, configurationOwner: crypto.randomUUID() };
      await this.validateConfigurationTarget(target);
      current();
      await this.snapshot(target);
      current();
      await assertBrowserConfigurationDirectory(tree, await inspectBrowserConfigurationDirectory(root.handle, configDir2, current));
      current();
      const token = crypto.randomUUID();
      this.configurationPreparation = { token, root, target, tree };
      return { status: 200, value: { root: root.id, configDir: configDir2, configurationOwner: root.configurationOwner, token, exists: tree.directory !== null } };
    }
    const prepared = this.configurationPreparation;
    if (!prepared || prepared.root !== root || typeof data.token !== "string" || data.token !== prepared.token) {
      throw new BrowserVaultError(409, "This configuration folder preparation expired or was already used. Review it again.");
    }
    this.configurationPreparation = null;
    if (path.endsWith("/cancel")) {
      return { status: 200, value: { cancelled: true } };
    }
    if (!path.endsWith("/commit")) {
      throw new BrowserVaultError(404, "Unknown configuration folder operation.");
    }
    if (!this.store.compareAndPut) {
      throw new BrowserVaultError(501, "Switching configuration folders requires guarded persistent vault storage. This host has no transactional selection writer.");
    }
    const configDir = this.configurationDir(prepared.target);
    await assertBrowserConfigurationDirectory(prepared.tree, await inspectBrowserConfigurationDirectory(root.handle, configDir, current));
    current();
    await this.validateConfigurationTarget(prepared.target);
    current();
    const snapshot = await this.snapshot(prepared.target);
    current();
    let reviewed = await inspectBrowserConfigurationDirectory(root.handle, configDir, current);
    await assertBrowserConfigurationDirectory(prepared.tree, reviewed);
    current();
    if (!reviewed.directory) {
      const created = await root.handle.getDirectoryHandle(configDir, { create: true });
      current();
      reviewed = await inspectBrowserConfigurationDirectory(root.handle, configDir, current);
      if (!reviewed.directory || !await reviewed.directory.isSameEntry(created) || reviewed.entries.length !== 0) {
        throw new BrowserVaultError(409, "The new configuration folder was occupied externally. Its contents were retained; no selection was adopted.");
      }
    }
    await this.assertPersistedConfigurationOwner(root);
    current();
    await this.persistConfigurationRecord(prepared.target, root.configurationOwner ?? null, true);
    try {
      current();
      await assertBrowserConfigurationDirectory(reviewed, await inspectBrowserConfigurationDirectory(root.handle, configDir, current));
      current();
    } catch (error) {
      try {
        await this.persistConfigurationRecord(root, prepared.target.configurationOwner ?? null, true);
      } catch (restore) {
        throw new BrowserVaultError(500, "The configuration selection could not be acknowledged and its saved selection changed again. The active prior configuration and all folders were retained; reopen before retrying. " + String(error) + "; " + String(restore));
      }
      throw error;
    }
    this.current = prepared.target;
    this.recent = [prepared.target, ...this.recent.filter((record) => record.id !== root.id)];
    this.adapterOperations.clear();
    this.adapterTickets.clear();
    this.trashRecovery.clear();
    this.trashItems.clear();
    this.fingerprint = "";
    this.lastPoll = 0;
    this.revision++;
    return { status: 200, value: snapshot };
  }
  async dispatch(url, method, body, poll) {
    const path = url.pathname;
    const ok = (value) => ({ status: 200, value });
    if (url.pathname.startsWith("/api/files/trash/")) {
      const data = method === "GET" ? Object.fromEntries(url.searchParams) : object(body, "A trash recovery request is required.");
      const selected = this.requireRoot(data.root ?? null);
      if (path === "/api/files/trash/items/list" && method === "GET") return ok(await this.trashItems.list(selected));
      if (path === "/api/files/trash/items/inspect" && method === "GET") return ok(await this.trashItems.inspect(selected, data.path, data.token));
      if (path === "/api/files/trash/items/copy" && method === "GET") return ok(await this.trashItems.copy(selected, data.path, data.token, data.version));
      if ((path === "/api/files/trash/items/review" || path === "/api/files/trash/items/restore") && method === "POST") return this.trashItems.refuseRestore();
      if (path === "/api/files/trash/list" && method === "GET") return ok(await this.trashRecovery.list(selected));
      if (path === "/api/files/trash/preview" && method === "GET") return ok(await this.trashRecovery.preview(selected, data.path, data.token));
      if (path === "/api/files/trash/review" && method === "POST") return ok(await this.trashRecovery.review(selected, data.entries, data.folder));
      if (path === "/api/files/trash/restore" && method === "POST") return ok(await this.trashRecovery.restore(selected, data.token, data.path));
    }
    if (path === "/api/vault" && method === "GET") {
      return ok(this.current ? await this.snapshot(this.current) : { root: null, name: "No vault selected", files: [], folders: [], plugins: [] });
    }
    if (["/api/vault/open", "/api/vault/create"].includes(path) && method === "POST") {
      const data = object(body, "A vault selection is required.");
      const id = path.endsWith("/open") ? data.path : data.parentPath;
      const selected = typeof id === "string" ? this.selections.get(id) : void 0;
      if (!selected) {
        throw new BrowserVaultError(400, "Select a local folder using Open a folder first.");
      }
      if (await selected.queryPermission({ mode: "readwrite" }) !== "granted") {
        throw new BrowserVaultError(403, "Read/write permission is required. Select or reconnect the folder.");
      }
      let handle = selected;
      if (path.endsWith("/create")) {
        const name = browserVaultPath(data.name);
        if (name.includes("/")) {
          throw new BrowserVaultError(400, "Enter a vault name without folder separators.");
        }
        try {
          await selected.getDirectoryHandle(name);
          throw new BrowserVaultError(409, "A file or folder with that name already exists.");
        } catch (error) {
          if (!missing4(error)) {
            throw error;
          }
        }
        handle = await selected.getDirectoryHandle(name, { create: true });
      }
      const rootId = handle === selected ? String(id) : await this.select(handle);
      const remembered = (await this.store.list()).find((record2) => record2.id === rootId);
      const record = { ...remembered, id: rootId, name: handle.name, handle, openedAt: Date.now(), configDir: browserConfigurationDirectory(remembered?.configDir ?? DEFAULT_CONFIG_DIRECTORY), configurationOwner: crypto.randomUUID() };
      const snapshot = await this.snapshot(record);
      await this.persistConfigurationRecord(record, remembered?.configurationOwner ?? null, false);
      this.recent = [record, ...this.recent.filter((item) => item.id !== record.id)];
      this.current = record;
      this.configurationPreparation = null;
      this.adapterOperations.clear();
      this.adapterTickets.clear();
      this.trashRecovery.clear();
      this.trashItems.clear();
      this.fingerprint = "";
      this.lastPoll = 0;
      this.revision++;
      return ok(snapshot);
    }
    if (path === "/api/core") {
      if (method === "GET") {
        return ok(await this.coreSnapshot());
      }
    }
    const root = this.requireRoot();
    if (/^\/api\/vault\/config-directory\/(?:prepare|commit|cancel)$/.test(path) && method === "POST") {
      return this.configurationDirectoryRequest(root, path, body);
    }
    if (path === "/api/adapter/operations/prepare" && method === "POST") {
      return ok(await this.adapterOperations.prepare(root, object(body, "An adapter operation is required.")));
    }
    if (path === "/api/adapter/operations/commit" && method === "POST") {
      const data = object(body, "An adapter operation review is required.");
      this.requireRoot(data.root ?? null);
      try {
        const result = await this.adapterOperations.commit(root, data.token);
        try {
          return ok({ ...result, snapshot: await this.snapshot(root) });
        } catch (error) {
          throw new BrowserVaultError(500, "The adapter operation completed, but its final inventory could not be acknowledged. Inspect source and destination before retrying: " + String(error));
        }
      } finally {
        this.revision++;
        this.lastPoll = 0;
      }
    }
    if (path === "/api/community-plugins" && (method === "GET" || method === "PUT")) {
      const data = method === "PUT" ? object(body, "A community plugin configuration update is required.") : null;
      this.requireRoot(data ? data.root ?? null : url.searchParams.get("root"));
      const stored = await this.communityConfiguration(root);
      if (!data) {
        return ok(stored.configuration);
      }
      this.communityVersion(data.version, true);
      const enabled = this.communityEnabled(data.enabled, false);
      if (data.version !== stored.configuration.version) {
        throw new BrowserVaultError(409, "Community plugin enablement changed on disk. Reload it before saving; the original file was retained.");
      }
      return ok(await this.writeCommunityConfiguration(root, stored, enabled));
    }
    const community = /^\/api\/community-plugins\/([^/]+)$/.exec(path);
    if (community && ["GET", "POST", "DELETE"].includes(method)) {
      const id = decodeURIComponent(community[1]);
      this.pluginId(id);
      const data = method === "GET" ? null : object(body, "A versioned community plugin request is required.");
      this.requireRoot(data ? data.root ?? null : url.searchParams.get("root"));
      if (method === "GET") {
        return ok((await this.communityPackage(root, id)).installed);
      }
      if (method === "POST") {
        return ok(await this.installCommunityPlugin(root, id, data));
      }
      return ok(await this.deleteCommunityPlugin(root, id, data));
    }
    if (path === "/api/adapter/text") {
      const data = method === "POST" || method === "PUT" ? object(body, "An adapter text write is required.") : null;
      this.requireRoot(data ? data.root : url.searchParams.get("root"));
      const relative = browserVaultPath(data ? data.path : url.searchParams.get("path"), true);
      if (method === "GET") {
        if (url.searchParams.has("inspect") && !["true", "false"].includes(url.searchParams.get("inspect"))) {
          throw new BrowserVaultError(400, "The inspect option must be Boolean.");
        }
        return ok(await this.adapterText(root, relative, url.searchParams.get("inspect") === "true"));
      }
      if (!data) {
        throw new BrowserVaultError(405, "Adapter text supports GET, POST and PUT.");
      }
      browserWriteOptions(data.options);
      const bytes = textBytes(data.content);
      const bounded = relative.split("/").some((part) => part.startsWith("."));
      let original, witness;
      if (method === "POST") {
        if (data.version != null || data.identity != null) throw new BrowserVaultError(400, "A new adapter file must not carry an existing version or identity.");
        if (await entryExists(root.handle, relative)) throw new BrowserVaultError(409, "A file or folder already exists at that path.");
      } else {
        if (typeof data.version !== "string" || !/^[a-f0-9]{64}$/.test(data.version) || typeof data.identity !== "string" || !data.identity) throw new BrowserVaultError(428, "Saving adapter text requires its last-read version and identity.");
        const ticket = this.adapterTickets.get(data.identity);
        if (!ticket || ticket.root !== root.id || ticket.path !== relative) throw new BrowserVaultError(409, "The adapter file identity is missing or expired. Reload it before saving.");
        await verifyAdapterParents(root.handle, ticket.parents);
        original = ticket.handle;
        witness = ticket;
        const current = await optionalFile(root.handle, relative);
        if (!current || !await current.isSameEntry(original)) throw new BrowserVaultError(409, "The adapter file was replaced before saving; newer bytes were retained.");
        const observed = await current.getFile();
        if (observed.size !== ticket.size || observed.lastModified !== ticket.modified) throw new BrowserVaultError(409, "The adapter file metadata changed before saving; newer bytes were retained.");
      }
      if (bounded && bytes.length > MAX_BINARY_BYTES) throw new BrowserVaultError(413, "Hidden adapter text supports at most 16 MiB including its BOM.");
      let committed = false;
      try {
        await this.writeRaw(root.handle, relative, bytes, method === "POST", data.version, false, () => {
          committed = true;
          this.revision++;
          this.lastPoll = 0;
        }, original, true, bounded ? MAX_BINARY_BYTES : null, witness);
        return ok(await this.adapterText(root, relative, false));
      } catch (error) {
        if (committed) throw new BrowserVaultError(500, "Adapter text was saved, but its final identity or metadata could not be confirmed. Inspect the file before retrying: " + relative);
        throw error;
      }
    }
    if (path === "/api/adapter/file") {
      const data = method === "POST" || method === "PUT" ? object(body, "An adapter file write is required.") : null;
      this.requireRoot(data ? data.root : url.searchParams.get("root"));
      const relative = browserVaultPath(data ? data.path : url.searchParams.get("path"), true);
      if (method === "GET") {
        return ok(await this.adapterFile(root, relative));
      }
      if (!data) {
        throw new BrowserVaultError(405, "Adapter files support GET, POST and PUT.");
      }
      browserWriteOptions(data.options);
      let bytes;
      try {
        bytes = decodeBinary(data.base64);
      } catch (error) {
        throw new BrowserVaultError(400, error instanceof Error ? error.message : String(error));
      }
      let original, witness;
      if (method === "POST") {
        if (data.version != null || data.identity != null) {
          throw new BrowserVaultError(400, "A new adapter file must not carry an existing version or identity.");
        }
        if (await entryExists(root.handle, relative)) {
          throw new BrowserVaultError(409, "A file or folder already exists at that path.");
        }
      } else {
        if (typeof data.version !== "string" || !data.version || typeof data.identity !== "string" || !data.identity) {
          throw new BrowserVaultError(428, "Saving an adapter file requires its last-read version and identity.");
        }
        const ticket = this.adapterTickets.get(data.identity);
        if (!ticket || ticket.root !== root.id || ticket.path !== relative) {
          throw new BrowserVaultError(409, "The adapter file identity is missing or expired. Reload it before saving.");
        }
        await verifyAdapterParents(root.handle, ticket.parents);
        original = ticket.handle;
        witness = ticket;
      }
      let committed = false;
      try {
        await this.writeRaw(
          root.handle,
          relative,
          bytes,
          method === "POST",
          data.version,
          false,
          () => {
            committed = true;
            this.revision++;
            this.lastPoll = 0;
          },
          original,
          true,
          MAX_BINARY_BYTES,
          witness
        );
        return ok(await this.adapterFile(root, relative));
      } catch (error) {
        if (committed) {
          throw new BrowserVaultError(500, "Adapter file bytes were saved, but their final identity or metadata could not be confirmed. Inspect the file before retrying: " + relative);
        }
        throw error;
      }
    }
    if (path === "/api/adapter/stat" && method === "GET") {
      this.requireRoot(url.searchParams.get("root"));
      const relative = browserVaultPath(url.searchParams.get("path"), true, true);
      const folderStat = { type: "folder", ctime: 0, mtime: 0, size: 0 };
      try {
        if (relative === "/") {
          for await (const _entry of root.handle.entries()) {
            break;
          }
          return ok(folderStat);
        }
        const parts = relative.split("/"), parent = await directory2(root.handle, parts.slice(0, -1));
        try {
          const file = await (await parent.getFileHandle(parts.at(-1))).getFile();
          return ok({ type: "file", ...describe(relative, file).stat });
        } catch (error) {
          if (!(error instanceof DOMException) || error.name !== "TypeMismatchError") {
            throw error;
          }
          await parent.getDirectoryHandle(parts.at(-1));
          return ok(folderStat);
        }
      } catch (error) {
        if (missing4(error) || error instanceof DOMException && error.name === "TypeMismatchError") {
          return ok(null);
        }
        throw error;
      }
    }
    if (path === "/api/adapter/list" && method === "GET") {
      this.requireRoot(url.searchParams.get("root"));
      const relative = browserVaultPath(url.searchParams.get("path"), true, true);
      const folder2 = await directory2(root.handle, relative === "/" ? [] : relative.split("/"));
      const files = [], folders = [];
      for await (const [name, handle] of folder2.entries()) {
        const entry = browserVaultPath((relative === "/" ? "" : relative + "/") + name, true);
        (handle.kind === "directory" ? folders : files).push(entry);
      }
      return ok({ files, folders });
    }
    const configuration = /^\/api\/configuration\/([^/]+)$/.exec(path);
    if (configuration && (method === "GET" || method === "PUT")) {
      const id = decodeURIComponent(configuration[1]);
      if (!["app", "appearance", "hotkeys", "types", "vault-dotnet-workspaces", "vault-dotnet-ribbon", "vault-dotnet-recovery", "vault-dotnet-web-history"].includes(id) && !this.definitions.some((definition) => definition.id === id)) {
        throw new BrowserVaultError(404, "Unsupported vault configuration: " + id);
      }
      const data = method === "PUT" ? object(body, "A configuration update is required.") : null;
      this.requireRoot(data ? data.root ?? null : url.searchParams.get("root"));
      const state = await this.configurationState(root, id), stored = state.document;
      if (data) {
        const values = object(data.data, "Vault configuration must be a JSON object.");
        try {
          copyViewData(values, 256);
        } catch (error) {
          if (!(error instanceof ViewStateError)) {
            throw error;
          }
          throw new BrowserVaultError(400, error.message);
        }
        if (stored.version !== null && data.version == null) {
          throw new BrowserVaultError(428, "Saving existing configuration requires its last-read version.");
        }
        if (stored.version !== (data.version ?? null)) {
          throw new BrowserVaultError(409, "The configuration changed on disk. Reload it before saving; the existing file was retained.");
        }
        const relative = `${this.configurationDir(root)}/${id}.json`;
        const json = JSON.stringify(values, null, 2);
        this.parseJson(json, relative, true);
        const saved = await this.write(root.handle, relative, new TextEncoder().encode(json), stored.version === null, stored.version, state.handle, state.metadata);
        return ok({ root: root.id, id, data: values, version: saved.version });
      }
      return ok(stored);
    }
    if (path === "/api/appearance/css" && method === "GET") {
      this.requireRoot(url.searchParams.get("root"));
      let relative;
      try {
        relative = browserConfigurationAppearancePath(this.configurationDir(root), url.searchParams.get("path"), appearanceThemeFilePath);
      } catch (error) {
        if (!(error instanceof AppearanceError)) {
          throw error;
        }
        throw new BrowserVaultError(400, error.message);
      }
      const handle = await optionalFile(root.handle, browserVaultPath(relative, true));
      if (!handle) {
        throw new BrowserVaultError(404, "This appearance stylesheet is missing: " + relative);
      }
      const file = await handle.getFile();
      const manifestOnly = relative.endsWith("/manifest.json"), limit = manifestOnly ? 64 * 1024 : APPEARANCE_CSS_BYTES;
      if (file.size > limit) {
        throw new BrowserVaultError(413, manifestOnly ? "A theme manifest must be at most 64 KiB." : "Each appearance stylesheet must be at most 1 MiB.");
      }
      const bytes = await file.arrayBuffer();
      if (bytes.byteLength > limit) {
        throw new BrowserVaultError(413, manifestOnly ? "A theme manifest must be at most 64 KiB." : "Each appearance stylesheet must be at most 1 MiB.");
      }
      let content;
      if (manifestOnly) {
        content = "";
      } else try {
        content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch (error) {
        if (!(error instanceof TypeError)) {
          throw error;
        }
        throw new BrowserVaultError(415, "Appearance CSS must be valid UTF-8 text.");
      }
      return ok({ root: root.id, path: relative, content, version: await version(new Uint8Array(bytes)), size: bytes.byteLength });
    }
    if (path === "/api/appearance/asset" && method === "GET") {
      this.requireRoot(url.searchParams.get("root"));
      let relative;
      try {
        relative = browserConfigurationAppearancePath(this.configurationDir(root), url.searchParams.get("path"), appearanceAssetPath);
      } catch (error) {
        if (!(error instanceof AppearanceError)) {
          throw error;
        }
        throw new BrowserVaultError(400, error.message);
      }
      const handle = await optionalFile(root.handle, browserVaultPath(relative, true));
      if (!handle) {
        throw new BrowserVaultError(404, "This appearance asset is missing: " + relative);
      }
      const file = await handle.getFile();
      if (file.size > APPEARANCE_ASSET_BYTES) {
        throw new BrowserVaultError(413, "Each appearance asset must be at most 8 MiB.");
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.byteLength > APPEARANCE_ASSET_BYTES) {
        throw new BrowserVaultError(413, "Each appearance asset must be at most 8 MiB.");
      }
      let contentType;
      try {
        contentType = verifyAppearanceAsset(relative, bytes);
      } catch (error) {
        if (!(error instanceof AppearanceError)) {
          throw error;
        }
        throw new BrowserVaultError(415, error.message);
      }
      return ok({ root: root.id, path: relative, contentType, base64: encodeBinary(bytes.buffer), version: await version(bytes), size: bytes.byteLength });
    }
    if (path === "/api/appearance/theme" && method === "PUT") {
      const data = object(body, "A theme install request is required.");
      this.requireRoot(data.root ?? null);
      let name, css, manifest;
      const bundle = /* @__PURE__ */ new Map();
      try {
        name = appearanceName(data.name);
        css = decodeBinary(data.cssBase64);
        manifest = decodeBinary(data.manifestBase64);
        const supplied = data.resources === void 0 ? [] : data.resources;
        if (!Array.isArray(supplied)) {
          throw new BrowserVaultError(400, "Theme resources must be a list.");
        }
        for (const item of supplied) {
          const entry = object(item, "A theme resource entry is required.");
          if (typeof entry.path !== "string") {
            throw new BrowserVaultError(400, "A theme resource path is required.");
          }
          if (entry.expectedVersion !== null && typeof entry.expectedVersion !== "string") {
            throw new BrowserVaultError(400, "A resource's reviewed version must be text or null.");
          }
          resolveAppearanceResource(".obsidian/themes/x/theme.css", entry.path);
          if (bundle.has(entry.path)) {
            throw new BrowserVaultError(400, "A theme resource was supplied more than once: " + entry.path);
          }
          bundle.set(entry.path, { bytes: decodeBinary(entry.base64), expected: entry.expectedVersion });
        }
        verifyThemeFiles(css, manifest, new Map([...bundle].map(([path2, value]) => [path2, value.bytes])));
      } catch (error) {
        if (!(error instanceof Error)) {
          throw error;
        }
        if (error instanceof BrowserVaultError) {
          throw error;
        }
        throw new BrowserVaultError(error instanceof AppearanceError ? 415 : 400, error.message);
      }
      if (data.expectedVersion !== null && typeof data.expectedVersion !== "string") {
        throw new BrowserVaultError(400, "The reviewed theme version must be text or null.");
      }
      if (data.expectedManifestVersion !== void 0 && data.expectedManifestVersion !== null && typeof data.expectedManifestVersion !== "string") {
        throw new BrowserVaultError(400, "The reviewed manifest version must be text or null.");
      }
      const themeFolder = `${this.configurationDir(root)}/themes/${name}/`;
      const cssPath = themeFolder + "theme.css", manifestPath = themeFolder + "manifest.json";
      const bytesOf = async (relative, limit) => {
        const handle = await optionalFile(root.handle, relative);
        if (!handle) {
          return null;
        }
        const file = await handle.getFile();
        if (file.size > limit) {
          throw new BrowserVaultError(413, "An installed theme file exceeds the supported size; it was retained.");
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        return { bytes, handle, metadata: observeBrowserFile(file), version: await version(bytes) };
      };
      const plan = [];
      const items = [
        ...[...bundle].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([relative, value]) => ({ path: themeFolder + relative, bytes: value.bytes, expected: value.expected, limit: APPEARANCE_ASSET_BYTES })),
        { path: cssPath, bytes: css, expected: data.expectedVersion, limit: APPEARANCE_CSS_BYTES },
        { path: manifestPath, bytes: manifest, expected: data.expectedManifestVersion === void 0 ? null : data.expectedManifestVersion, limit: 64 * 1024 }
      ];
      for (const item of items) {
        try {
          await optionalFile(root.handle, item.path);
        } catch (error) {
          if (!(error instanceof DOMException && error.name === "TypeMismatchError")) {
            throw error;
          }
          throw new BrowserVaultError(409, "A folder already exists where a theme file would be written.");
        }
        const before = await bytesOf(item.path, item.limit), beforeVersion = before?.version ?? null;
        if (item.expected !== void 0 && beforeVersion !== item.expected) {
          throw new BrowserVaultError(409, "The installed theme changed after it was reviewed. Review it again; the existing files were retained.");
        }
        plan.push({ path: item.path, bytes: item.bytes, before, beforeVersion });
      }
      const created = [];
      const done = [];
      let cssVersion = "";
      try {
        for (const step of plan) {
          if (step.before && step.before.bytes.byteLength === step.bytes.byteLength && step.before.bytes.every((byte, index) => byte === step.bytes[index])) {
            if (step.path === cssPath) {
              cssVersion = step.beforeVersion;
            }
            continue;
          }
          await this.makeDirectories(root.handle, step.path.split("/").slice(0, -1), created);
          const newVersion = await version(step.bytes);
          const entry = { path: step.path, before: step.before?.bytes ?? null, version: newVersion };
          const written = await this.writeRaw(root.handle, step.path, step.bytes, !step.before, step.beforeVersion, false, (_handle, receipt) => {
            entry.receipt = receipt;
            done.push(entry);
          }, step.before?.handle, true, APPEARANCE_ASSET_BYTES, step.before?.metadata);
          if (!done.includes(entry)) {
            done.push(entry);
          }
          entry.version = written.version;
          if (step.path === cssPath) {
            cssVersion = written.version;
          }
        }
      } catch (error) {
        const restoreFailures = [];
        for (const entry of [...done].reverse()) {
          try {
            await this.restoreWritten(root.handle, entry.path, entry.before, entry.receipt);
          } catch (restore) {
            restoreFailures.push(entry.path + " (" + (restore instanceof Error ? restore.message : String(restore)) + ")");
          }
        }
        const failures = await this.removeFolders(created);
        const cause = error instanceof Error ? error.message : String(error);
        if (restoreFailures.length) {
          throw new BrowserVaultError(500, `Installing the theme failed (${cause}). Rollback is incomplete; newer or unverifiable files were retained and may need inspection: ${restoreFailures.join("; ")}`);
        }
        if (failures.length) {
          throw new BrowserVaultError(500, `Theme install failed (${cause}). Files written by this install were rolled back, but some new folders could not be removed: ${failures.join("; ")}`);
        }
        if (error instanceof BrowserVaultError) {
          throw error;
        }
        throw new BrowserVaultError(500, `Theme install failed (${cause}). Files written by this install were rolled back.`);
      } finally {
        this.revision++;
        this.lastPoll = 0;
      }
      return ok({ root: root.id, name, path: cssPath, version: cssVersion, size: css.byteLength, updated: Boolean(plan.find((step) => step.path === cssPath)?.before), resources: done.filter((entry) => entry.path !== cssPath && entry.path !== manifestPath).length });
    }
    if (path === "/api/binary") {
      const data = method === "POST" || method === "PUT" ? object(body, "A binary write request is required.") : null;
      if (data) {
        browserWriteOptions(data.options);
      }
      this.requireRoot(data ? data.root : url.searchParams.get("root"));
      const relative = browserVaultPath(data ? data.path : url.searchParams.get("path"));
      if (data && method === "PUT") {
        let bytes;
        try {
          bytes = decodeBinary(data.base64);
        } catch (error) {
          throw new BrowserVaultError(400, error instanceof Error ? error.message : String(error));
        }
        if (typeof data.version !== "string" || !data.version) {
          throw new BrowserVaultError(428, "The file's last-read version is required.");
        }
        const result = await this.writeRaw(root.handle, relative, bytes, false, data.version);
        this.revision++;
        this.lastPoll = 0;
        return ok({ root: root.id, file: result.file, version: result.version });
      }
      if (data) {
        let bytes;
        try {
          bytes = decodeBinary(data.base64);
        } catch (error) {
          throw new BrowserVaultError(400, error instanceof Error ? error.message : String(error));
        }
        if (await entryExists(root.handle, relative)) {
          throw new BrowserVaultError(409, "A file or folder already exists at that path.");
        }
        const result = await this.writeRaw(root.handle, relative, bytes, true, null);
        this.revision++;
        this.lastPoll = 0;
        return ok({ root: root.id, file: result.file, version: result.version });
      }
      if (method === "GET") {
        const handle = await optionalFile(root.handle, relative);
        if (!handle) {
          throw new BrowserVaultError(404, "The requested binary file does not exist.");
        }
        const file = await handle.getFile();
        if (file.size > MAX_BINARY_BYTES) {
          throw new BrowserVaultError(413, "Binary reads support files up to 16 MiB.");
        }
        const bytes = await file.arrayBuffer();
        return ok({ root: root.id, file: describe(relative, file), base64: encodeBinary(bytes), version: await version(new Uint8Array(bytes)) });
      }
      throw new BrowserVaultError(405, "Binary files support reads, create and guarded replace writes.");
    }
    if (path === "/api/resource" && method === "GET") {
      this.requireRoot(url.searchParams.get("root"));
      const relative = browserVaultPath(url.searchParams.get("path"));
      const file = await optionalFile(root.handle, relative);
      if (!file) {
        throw new BrowserVaultError(404, "The requested image does not exist.");
      }
      const types2 = { svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", m4a: "audio/mp4", mp4: "audio/mp4", webm: "audio/webm", ogg: "audio/ogg", mp3: "audio/mpeg", wav: "audio/wav" };
      const extension = relative.split(".").at(-1).toLowerCase();
      if (!Object.hasOwn(types2, extension)) {
        throw new BrowserVaultError(415, "Reading view supports local raster/SVG images and M4A, WebM, Ogg, MP3 and WAV audio.");
      }
      const contentType = types2[extension];
      if (contentType.startsWith("audio/") && (await file.getFile()).size > MAX_BINARY_BYTES) {
        throw new BrowserVaultError(413, "Audio resources support files up to 16 MiB.");
      }
      if (extension === "svg" && (await file.getFile()).size > MAX_BINARY_BYTES) {
        throw new BrowserVaultError(413, "SVG resources support files up to 16 MiB.");
      }
      const bytes = new Uint8Array(await (await file.getFile()).arrayBuffer());
      if (contentType.startsWith("audio/") && bytes.length > MAX_BINARY_BYTES) {
        throw new BrowserVaultError(413, "Audio resources support files up to 16 MiB.");
      }
      if (extension === "svg" && bytes.length > MAX_BINARY_BYTES) {
        throw new BrowserVaultError(413, "SVG resources support files up to 16 MiB.");
      }
      const chunks = [];
      for (let offset = 0; offset < bytes.length; offset += 32768) {
        chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32768)));
      }
      return ok({ contentType, base64: btoa(chunks.join("")) });
    }
    if (path === "/api/file") {
      if (method === "GET") {
        if (url.searchParams.has("root")) {
          this.requireRoot(url.searchParams.get("root"));
        }
        const relative = browserVaultPath(url.searchParams.get("path"));
        const file = await optionalFile(root.handle, relative);
        if (!file) {
          throw new BrowserVaultError(404, "The requested file does not exist.");
        }
        return ok(await documentFrom(file, relative));
      }
      if (method === "PUT" || method === "POST") {
        const data = object(body, "A file write is required.");
        browserWriteOptions(data.options);
        if (data.root !== void 0) {
          this.requireRoot(data.root);
        }
        const relative = browserVaultPath(data.path);
        const result = await this.write(root.handle, relative, textBytes(data.content), method === "POST", data.version);
        this.revision++;
        this.lastPoll = 0;
        return ok(result);
      }
    }
    if (path === "/api/metadata/documents" || path === "/api/vault/revision") {
      this.requireRoot(url.searchParams.get("root"));
      if (method === "GET") {
        if (path === "/api/metadata/documents") {
          return ok(await this.metadata(root));
        }
        if (Date.now() - this.lastPoll >= 1500) {
          try {
            await this.metadata(root, poll);
          } catch (error) {
            if (!(error instanceof CancelledRevisionPoll)) throw error;
          }
        }
        return ok({ root: root.id, revision: this.revision });
      }
    }
    if (path === "/api/workspace/original" && method === "GET") {
      this.requireRoot(url.searchParams.get("root"));
      const handle = await optionalFile(root.handle, this.configurationDir(root) + "/workspace.json");
      if (handle && (await handle.getFile()).size > 1024 * 1024) {
        throw new BrowserVaultError(413, "The original workspace exceeds the supported 1 MiB size.");
      }
      return ok(await this.configurationDocument(root, "workspace"));
    }
    if (path === "/api/workspace/validate" && method === "POST") {
      this.requireRoot(url.searchParams.get("root"));
      validateBrowserWorkspace(body);
      return ok(body);
    }
    if (path === "/api/workspace") {
      if (url.searchParams.has("root")) {
        this.requireRoot(url.searchParams.get("root"));
      }
      if (method === "GET") {
        const value = await this.readJson(root.handle, this.configurationDir(root) + "/vault-dotnet-workspace.json");
        if (value !== void 0) {
          validateBrowserWorkspace(value);
        }
        return ok(value ?? null);
      }
      if (method === "PUT") {
        validateBrowserWorkspace(body);
        await this.writeJson(root, this.configurationDir(root) + "/vault-dotnet-workspace.json", body);
        return { status: 204 };
      }
    }
    const core = /^\/api\/core\/([^/]+)(\/settings)?$/.exec(path);
    if (core && method === "PUT") {
      const id = decodeURIComponent(core[1]);
      const definition = this.definitions.find((definition2) => definition2.id === id);
      if (!definition) {
        throw new BrowserVaultError(404, "Unknown core plugin: " + id);
      }
      const data = object(body, "A core update is required.");
      this.requireRoot(data.root ?? null);
      if (core[2]) {
        if (id === "webviewer") {
          throw new BrowserVaultError(501, "Web viewer requires the desktop application.");
        }
        if (!definition.fields.length) {
          throw new BrowserVaultError(501, "This core plugin has no implemented settings page.");
        }
        const values = object(data.values, "Core settings must be a JSON object.");
        const state = await this.coreDocument(root, id), { values: stored, version: currentVersion } = state;
        if (currentVersion !== null && (data.version === void 0 || data.version === null)) {
          throw new BrowserVaultError(428, "Saving existing core settings requires their last-read version.");
        }
        if (currentVersion !== (data.version ?? null)) {
          throw new BrowserVaultError(409, "The core settings changed on disk. Reload them before saving; the existing file was retained.");
        }
        for (const [key, value] of Object.entries(values)) {
          const field = definition.fields.find((field2) => field2.key === key) ?? (id === "page-preview" && key.trim() && key.length <= 256 && !key.includes("\0") ? { key, label: key, type: "checkbox" } : void 0);
          if (!field) {
            throw new BrowserVaultError(400, "Unknown core setting: " + key);
          }
          Object.defineProperty(stored, key, { value: this.setting(field, value), enumerable: true, configurable: true, writable: true });
        }
        await this.writeJson(root, `${this.configurationDir(root)}/${id}.json`, stored, currentVersion, state);
      } else {
        if (!definition.implemented) {
          throw new BrowserVaultError(501, "This core plugin is not implemented yet: " + id);
        }
        if (typeof data.enabled !== "boolean") {
          throw new BrowserVaultError(400, "An explicit enabled state is required.");
        }
        const baseline = await this.configurationState(root, "core-plugins", false);
        const stored = await this.enablement(root);
        stored[id] = data.enabled;
        await this.writeJson(root, this.configurationDir(root) + "/core-plugins.json", stored, baseline.document.version, baseline);
      }
      return ok(await this.coreSnapshot());
    }
    const plugin = /^\/api\/plugins\/([^/]+)(\/data)?$/.exec(path);
    if (plugin) {
      const id = decodeURIComponent(plugin[1]);
      this.pluginId(id);
      const base = `${this.configurationDir(root)}/plugins/${id}`;
      const manifest = await this.manifest(root, id);
      if (plugin[2]) {
        if (method === "GET") {
          return ok(await this.readJson(root.handle, base + "/data.json") ?? null);
        }
        if (method === "PUT") {
          await this.writeJson(root, base + "/data.json", body);
          return { status: 204 };
        }
      } else if (method === "GET") {
        if (manifest.isDesktopOnly) {
          throw new BrowserVaultError(501, "This plugin requires the desktop application and cannot run in WASM.");
        }
        const main = await optionalFile(root.handle, base + "/main.js");
        if (!main) {
          throw new BrowserVaultError(404, "The plugin is missing main.js.");
        }
        const css = await optionalFile(root.handle, base + "/styles.css");
        return ok({ manifest, code: (await documentFrom(main, base + "/main.js")).content, css: css ? (await documentFrom(css, base + "/styles.css")).content : null });
      }
    }
    if (path === "/api/files/edit" && method === "POST") {
      return ok(await this.editFiles(root, object(body, "A Markdown edit batch is required.")));
    }
    if (path === "/api/files/copy" && method === "POST") {
      return ok(await this.copyEntry(root, object(body, "A file or folder copy is required.")));
    }
    if (path === "/api/files/info" && method === "GET") {
      this.requireRoot(url.searchParams.get("root"));
      const relative = browserVaultPath(url.searchParams.get("path"));
      const file = await optionalFile(root.handle, relative);
      if (!file) {
        throw new BrowserVaultError(404, "The requested file does not exist.");
      }
      const entry = await file.getFile();
      return ok({ root: root.id, file: describe(relative, entry), version: await version(new Uint8Array(await entry.arrayBuffer())) });
    }
    if ((path === "/api/files/folders" || path === "/api/adapter/folder") && method === "POST") {
      const data = object(body, "A folder path is required.");
      this.requireRoot(data.root ?? null);
      const relative = browserVaultPath(data.path, path === "/api/adapter/folder");
      try {
        await directory2(root.handle, relative.split("/"));
        throw new BrowserVaultError(409, "A file or folder already exists at that path.");
      } catch (error) {
        if (!missing4(error)) {
          throw error;
        }
      }
      const created = [];
      try {
        await this.makeDirectories(root.handle, relative.split("/"), created);
        return ok(await this.snapshot(root));
      } catch (error) {
        const failures = await this.removeFolders(created);
        if (failures.length) {
          throw new BrowserVaultError(500, `Folder creation failed (${String(error)}). Some new folders could not be removed: ${failures.join("; ")}`);
        }
        throw error;
      } finally {
        this.revision++;
        this.lastPoll = 0;
      }
    }
    if (path === "/api/files/folders/rename" && method === "POST") {
      return ok(await this.moveFolder(root, object(body, "A folder rename is required.")));
    }
    if (path === "/api/files/folders/delete" && method === "POST") {
      return ok(await this.deleteFolder(root, object(body, "A folder deletion manifest is required.")));
    }
    if (path === "/api/files/folders/trash" && method === "POST") {
      return ok(await this.trashFolder(root, object(body, "A reviewed folder trash manifest is required.")));
    }
    if ((path === "/api/files/rename" || path === "/api/files/trash") && method === "POST") {
      const data = object(body, "A file operation is required.");
      this.requireRoot(data.root ?? null);
      const source = browserVaultPath(data.path);
      let destination;
      if (path.endsWith("/trash")) {
        const name = source.split("/").at(-1);
        destination = ".trash/" + name;
        while (await entryExists(root.handle, destination)) {
          const dot = name.lastIndexOf(".");
          destination = `.trash/${dot > 0 ? name.slice(0, dot) : name}.${crypto.randomUUID()}${dot > 0 ? name.slice(dot) : ""}`;
        }
      } else {
        destination = browserVaultPath(data.newPath);
      }
      const result = await this.moveFile(root, source, destination, data.version, data.edits ?? []);
      return ok(path.endsWith("/trash") ? { snapshot: result.snapshot, path: source, trashPath: result.newPath, documents: result.documents.filter((document2) => document2.file.path !== result.newPath) } : result);
    }
    if (path === "/api/files/delete" && method === "POST") {
      const data = object(body, "A versioned file deletion is required.");
      this.requireRoot(data.root ?? null);
      const relative = browserVaultPath(data.path);
      if (typeof data.version !== "string" || !data.version) {
        throw new BrowserVaultError(428, "The file's last-read version is required.");
      }
      const handle = await optionalFile(root.handle, relative);
      if (!handle) {
        throw new BrowserVaultError(404, "The requested file does not exist.");
      }
      const observed = await handle.getFile(), metadata = observeBrowserFile(observed);
      if (await version(new Uint8Array(await observed.arrayBuffer())) !== data.version) {
        throw new BrowserVaultError(409, "The file changed on disk. No file was deleted.");
      }
      try {
        const snapshot = await this.snapshot(root);
        const matches = snapshot.files.filter((file) => file.path.toLowerCase() === relative.toLowerCase());
        const entry = matches.find((file) => file.path === relative) ?? (matches.length === 1 ? matches[0] : void 0);
        if (!entry) {
          throw new BrowserVaultError(409, "The file is missing or ambiguous in the vault inventory. Reload before permanently deleting it.");
        }
        await this.removeFile(root.handle, relative, data.version, handle, metadata.size, metadata);
        return ok({ snapshot: { ...snapshot, files: snapshot.files.filter((file) => file !== entry) }, path: relative });
      } finally {
        this.revision++;
        this.lastPoll = 0;
      }
    }
    if ((path === "/api/files/system-trash" || path === "/api/files/folders/system-trash") && method === "POST") {
      throw new BrowserVaultError(501, "System trash is only available in the Windows native host. Nothing was deleted.");
    }
    if (path.startsWith("/api/files/")) {
      throw new BrowserVaultError(501, "This file-management operation is not yet available in the browser host.");
    }
    throw new BrowserVaultError(404, "Unsupported browser vault request: " + method + " " + path);
  }
  communityVersion(value, allowNull) {
    if (allowNull && value === null) {
      return;
    }
    if (typeof value !== "string" || !value || value.length > 128) {
      throw new BrowserVaultError(400, "An explicit last-read package/configuration version is required; use null only for creation.");
    }
  }
  communityEnabled(value, reading) {
    const status = reading ? 422 : 400;
    if (!Array.isArray(value) || value.length > COMMUNITY_TREE_ENTRIES) {
      throw new BrowserVaultError(status, "Community plugin enablement must be an array of at most 4096 valid plugin identifiers.");
    }
    const enabled = [], seen = /* @__PURE__ */ new Set();
    for (const id of value) {
      this.pluginId(id, status);
      if (seen.has(id)) {
        if (!reading) {
          throw new BrowserVaultError(status, "Community plugin enablement must contain distinct identifiers.");
        }
      } else {
        seen.add(id);
        enabled.push(id);
      }
    }
    return enabled;
  }
  async communityConfiguration(root) {
    const path = this.configurationDir(root) + "/community-plugins.json", handle = await optionalFile(root.handle, path);
    if (!handle) {
      return { configuration: { root: root.id, version: null, enabled: [] }, handle: null, bytes: new Uint8Array(), metadata: null };
    }
    const file = await handle.getFile();
    if (file.size > COMMUNITY_CONFIGURATION_LIMIT) {
      throw new BrowserVaultError(413, "Community plugin enablement exceeds 1 MiB.");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const enabled = this.communityEnabled(this.parseJson(decode(bytes, path), path), true);
    return { configuration: { root: root.id, version: await version(bytes), enabled }, handle, bytes, metadata: observeBrowserFile(file) };
  }
  async writeCommunityConfiguration(root, stored, enabled) {
    const path = this.configurationDir(root) + "/community-plugins.json", content = textBytes(JSON.stringify(enabled, null, 2));
    const bytes = stored.bytes[0] === 239 && stored.bytes[1] === 187 && stored.bytes[2] === 191 ? new Uint8Array([239, 187, 191, ...content]) : content;
    if (bytes.length > COMMUNITY_CONFIGURATION_LIMIT) {
      throw new BrowserVaultError(413, "Community plugin enablement exceeds 1 MiB.");
    }
    const expected = await version(bytes);
    let committed;
    try {
      const saved = await this.writeRaw(root.handle, path, bytes, stored.handle === null, stored.configuration.version, false, (_handle, receipt) => {
        committed = receipt;
      }, stored.handle ?? void 0, true, COMMUNITY_CONFIGURATION_LIMIT, stored.metadata ?? void 0);
      return { root: root.id, enabled, version: saved.version };
    } catch (error) {
      try {
        this.requireRoot(root.id);
        const current = await optionalFile(root.handle, path);
        if (stored.handle) {
          if (!current || !await current.isSameEntry(stored.handle)) {
            throw new Error("The configuration file was removed or replaced externally.");
          }
          const file = await current.getFile();
          if (file.size > COMMUNITY_CONFIGURATION_LIMIT) {
            throw new Error("Newer oversized configuration was retained.");
          }
          const actual = await version(new Uint8Array(await file.arrayBuffer()));
          if (actual !== stored.configuration.version) {
            if (actual !== expected) {
              throw new Error("Newer external configuration bytes were retained.");
            }
            await this.restoreWritten(root.handle, path, stored.bytes, committed);
          }
        } else if (current) {
          if (!committed) {
            throw new Error("The new configuration's ownership is uncertain; its bytes were retained.");
          }
          await this.restoreWritten(root.handle, path, null, committed);
        }
      } catch (restoreError) {
        throw new BrowserVaultError(500, `Saving community plugin enablement failed (${String(error)}) and rollback is incomplete. Newer external bytes were retained: ${String(restoreError)}`);
      }
      throw error;
    }
  }
  communityManifest(bytes, id, strict = true) {
    const manifest = object(this.parseJson(decode(bytes, "manifest.json"), "manifest.json"), "The plugin manifest must be an object.", 422);
    for (const key of ["id", "name", "version", "description"]) {
      if (typeof manifest[key] !== "string" || !manifest[key].trim()) {
        throw new BrowserVaultError(422, "The plugin manifest is missing a valid " + key);
      }
    }
    if (manifest.id !== id) {
      throw new BrowserVaultError(422, "The manifest id must match its plugin folder.");
    }
    if (strict && manifest.isDesktopOnly !== void 0 && typeof manifest.isDesktopOnly !== "boolean") {
      throw new BrowserVaultError(422, "The plugin manifest's isDesktopOnly value must be Boolean.");
    }
    const result = { id, name: String(manifest.name), version: String(manifest.version), description: String(manifest.description), isDesktopOnly: manifest.isDesktopOnly === true, error: manifest.isDesktopOnly === true ? "Desktop-only plugin: use the desktop application." : null };
    for (const key of ["author", "authorUrl", "minAppVersion"]) {
      if (strict && manifest[key] !== void 0 && typeof manifest[key] !== "string") {
        throw new BrowserVaultError(422, "The plugin manifest's " + key + " value must be text.");
      }
      if (typeof manifest[key] === "string") {
        result[key] = manifest[key];
      }
    }
    return result;
  }
  communityDownload(value, name) {
    if (typeof value !== "string" || value.length > Math.ceil(COMMUNITY_LIMITS[name] / 3) * 4) {
      throw new BrowserVaultError(400, name + " must be canonical Base64 within its supported size.");
    }
    let bytes;
    try {
      bytes = decodeBinary(value);
    } catch (error) {
      throw new BrowserVaultError(400, error instanceof Error ? error.message : String(error));
    }
    if (bytes.length > COMMUNITY_LIMITS[name]) {
      throw new BrowserVaultError(413, name + " exceeds its supported size.");
    }
    decode(bytes, name);
    return bytes;
  }
  async communityFingerprint(assets) {
    return version(textBytes(`${await version(assets["manifest.json"])}.${await version(assets["main.js"])}.${assets["styles.css"] ? await version(assets["styles.css"]) : "missing"}`));
  }
  async communityPackage(root, id) {
    const parent = await directory2(root.handle, [this.configurationDir(root), "plugins"]), folder2 = await parent.getDirectoryHandle(id);
    let exactFolder = false;
    for await (const [name, entry] of parent.entries()) {
      if (name === id && entry.kind === "directory" && await entry.isSameEntry(folder2)) {
        exactFolder = true;
        break;
      }
    }
    if (!exactFolder) {
      throw new BrowserVaultError(422, "The plugin folder's actual identifier must match the route and manifest exactly.");
    }
    const assets = { "manifest.json": null, "main.js": null, "styles.css": null };
    for (const name of COMMUNITY_ASSETS) {
      const handle = await optionalFile(folder2, name);
      if (!handle) {
        if (name !== "styles.css") {
          throw new BrowserVaultError(404, "The plugin is missing " + name + ".");
        }
        continue;
      }
      const file = await handle.getFile();
      if (file.size > COMMUNITY_LIMITS[name]) {
        throw new BrowserVaultError(413, name + " exceeds its supported size.");
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      decode(bytes, name);
      assets[name] = { bytes, handle, version: await version(bytes), metadata: observeBrowserFile(file) };
    }
    const manifest = this.communityManifest(assets["manifest.json"].bytes, id);
    await this.assertCommunityAssets(root, id, folder2, assets);
    return { folder: folder2, assets, installed: { root: root.id, manifest: { ...manifest, dir: `${this.configurationDir(root)}/plugins/${id}` }, version: await this.communityFingerprint({ "manifest.json": assets["manifest.json"].bytes, "main.js": assets["main.js"].bytes, "styles.css": assets["styles.css"]?.bytes ?? null }) } };
  }
  async assertCommunityFolder(root, id, expected) {
    this.requireRoot(root.id);
    const current = await directory2(root.handle, [this.configurationDir(root), "plugins", id]);
    if (!await current.isSameEntry(expected)) {
      throw new BrowserVaultError(409, "The plugin directory was replaced externally; its newer contents were retained.");
    }
  }
  async assertCommunityAssets(root, id, folder2, assets) {
    await this.assertCommunityFolder(root, id, folder2);
    for (const name of COMMUNITY_ASSETS) {
      const expected = assets[name], current = await optionalFile(folder2, name);
      if (expected === null && current === null) {
        continue;
      }
      if (!expected || !current || !await current.isSameEntry(expected.handle)) {
        throw new BrowserVaultError(409, "The plugin package changed externally; newer bytes were retained: " + name);
      }
      const file = await current.getFile();
      if (!matchesBrowserFile(file, expected.metadata) || file.size > COMMUNITY_LIMITS[name] || await version(new Uint8Array(await file.arrayBuffer())) !== expected.version || !matchesBrowserFile(await current.getFile(), expected.metadata)) {
        throw new BrowserVaultError(409, "The plugin package changed externally; newer bytes were retained: " + name);
      }
    }
  }
  async newCommunityStage(root) {
    const path = `${this.configurationDir(root)}/vault-dotnet-transactions/c-${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;
    await this.makeDirectories(root.handle, [this.configurationDir(root), "vault-dotnet-transactions"], []);
    if (await entryExists(root.handle, path)) {
      throw new BrowserVaultError(409, "The private plugin staging path is occupied.");
    }
    const stage = { path, files: [], folders: [] };
    const handle = await this.makeDirectories(root.handle, path.split("/"), stage.folders);
    if (!stage.folders.some((entry) => entry.path === path)) {
      throw new BrowserVaultError(409, "The private plugin staging directory appeared externally.");
    }
    for await (const _entry of handle.entries()) {
      throw new BrowserVaultError(409, "The private plugin staging directory was occupied externally.");
    }
    return stage;
  }
  async stageCommunityFile(root, stage, name, bytes) {
    const path = stage.path + "/" + name;
    await this.makeDirectories(root.handle, path.split("/").slice(0, -1), stage.folders);
    await this.writeRaw(root.handle, path, bytes, true, null, false, (_handle, receipt) => {
      stage.files.push({ path, receipt, size: bytes.length });
    });
  }
  async cleanupCommunityStage(root, stage) {
    const failures = [];
    for (const file of stage.files.toReversed()) {
      try {
        if (await optionalFile(root.handle, file.path)) {
          await this.removeFile(root.handle, file.path, file.receipt.version, file.receipt.handle, file.size, file.receipt.metadata);
        }
      } catch (error) {
        failures.push(file.path + ": " + String(error));
      }
    }
    failures.push(...await this.removeFolders(stage.folders));
    return failures;
  }
  async rollbackCommunityChanges(root, id, folder2, changes) {
    const failures = [];
    for (const change of changes.toReversed()) {
      const path = `${this.configurationDir(root)}/plugins/${id}/${change.name}`;
      try {
        await this.assertCommunityFolder(root, id, folder2);
        const current = await optionalFile(folder2, change.name);
        if (!change.before) {
          if (current) {
            if (!change.written) {
              throw new Error("The new asset has uncertain ownership and was retained.");
            }
            await this.restoreWritten(root.handle, path, null, change.written);
          }
        } else if (!current) {
          if (change.bytes !== null) {
            throw new Error("The asset was removed externally.");
          }
          await this.writeRaw(root.handle, path, change.before.bytes, true, null);
        } else {
          if (!await current.isSameEntry(change.before.handle)) {
            throw new Error("The asset was replaced externally.");
          }
          const file = await current.getFile();
          if (file.size > COMMUNITY_LIMITS[change.name]) {
            throw new Error("Newer oversized asset bytes were retained.");
          }
          const actual = await version(new Uint8Array(await file.arrayBuffer()));
          if (actual === change.before.version) {
            continue;
          }
          if (actual !== change.version) {
            throw new Error("Newer external asset bytes were retained.");
          }
          await this.restoreWritten(root.handle, path, change.before.bytes, change.written);
        }
      } catch (error) {
        failures.push(path + ": " + String(error));
      }
    }
    return failures;
  }
  async installCommunityPlugin(root, id, data) {
    this.communityVersion(data.version, true);
    if (data.cssBase64 !== null && typeof data.cssBase64 !== "string") {
      throw new BrowserVaultError(400, "styles.css must be canonical Base64 or null.");
    }
    const bytes = { "manifest.json": this.communityDownload(data.manifestBase64, "manifest.json"), "main.js": this.communityDownload(data.codeBase64, "main.js"), "styles.css": data.cssBase64 === null ? null : this.communityDownload(data.cssBase64, "styles.css") };
    this.communityManifest(bytes["manifest.json"], id);
    const path = `${this.configurationDir(root)}/plugins/${id}`;
    const before = data.version === null ? null : await this.communityPackage(root, id);
    if (before && before.installed.version !== data.version) {
      throw new BrowserVaultError(409, "The plugin package changed on disk. Reload it before updating.");
    }
    if (!before && await entryExists(root.handle, path)) {
      throw new BrowserVaultError(409, "A file or plugin directory already exists. Creation never overwrites it.");
    }
    const stage = await this.newCommunityStage(root);
    const changes = [], created = [];
    let folder2 = before?.folder;
    const state = before ? { ...before.assets } : { "manifest.json": null, "main.js": null, "styles.css": null };
    try {
      for (const name of COMMUNITY_ASSETS) {
        const asset = bytes[name];
        if (asset !== null) {
          await this.stageCommunityFile(root, stage, name, asset);
        }
        if (before?.assets[name]) {
          await this.stageCommunityFile(root, stage, name + ".original", before.assets[name].bytes);
        }
      }
      if (!folder2) {
        await this.makeDirectories(root.handle, [this.configurationDir(root), "plugins"], []);
        if (await entryExists(root.handle, path)) {
          throw new BrowserVaultError(409, "The plugin directory appeared while staging. It was not overwritten.");
        }
        folder2 = await this.makeDirectories(root.handle, path.split("/"), created);
        if (!created.some((entry) => entry.path === path)) {
          throw new BrowserVaultError(409, "The plugin directory appeared before publication. It was not overwritten.");
        }
        for await (const _entry of folder2.entries()) {
          throw new BrowserVaultError(409, "The new plugin directory was occupied externally.");
        }
      }
      for (const name of ["main.js", "styles.css", "manifest.json"]) {
        await this.assertCommunityAssets(root, id, folder2, state);
        if (!before) {
          for await (const [entry] of folder2.entries()) {
            if (!COMMUNITY_ASSETS.includes(entry) || state[entry] === null) {
              throw new BrowserVaultError(409, "Unexpected files appeared in the new plugin directory; they were retained.");
            }
          }
        }
        const original = state[name], content = bytes[name];
        if (!original && content === null) {
          continue;
        }
        const change = { name, before: original, bytes: content, version: content === null ? null : await version(content) };
        changes.push(change);
        if (content === null) {
          await this.removeFile(root.handle, path + "/" + name, original.version, original.handle, original.bytes.length, original.metadata);
          state[name] = null;
        } else {
          const saved = await this.writeRaw(root.handle, path + "/" + name, content, original === null, original?.version ?? null, false, (_handle, receipt) => {
            change.written = receipt;
          }, original?.handle, true, COMMUNITY_LIMITS[name], original?.metadata);
          state[name] = { bytes: content, handle: saved.receipt.handle, version: saved.version, metadata: saved.receipt.metadata };
        }
      }
      await this.assertCommunityAssets(root, id, folder2, state);
      const installed = await this.communityPackage(root, id);
      if (installed.installed.version !== await this.communityFingerprint(bytes)) {
        throw new BrowserVaultError(409, "The plugin changed before installation completed.");
      }
      const snapshot = await this.snapshot(root);
      const failures = await this.cleanupCommunityStage(root, stage);
      if (failures.length) {
        throw new BrowserVaultError(500, "Plugin staging cleanup failed: " + failures.join("; "));
      }
      return snapshot;
    } catch (error) {
      const failures = folder2 ? await this.rollbackCommunityChanges(root, id, folder2, changes) : [];
      failures.push(...await this.removeFolders(created));
      if (!failures.length) {
        failures.push(...await this.cleanupCommunityStage(root, stage));
      }
      if (failures.length) {
        throw new BrowserVaultError(500, `Plugin installation failed (${String(error)}) and rollback/cleanup is incomplete. Newer external bytes were retained. Inspect ${stage.path} before retrying: ${failures.join("; ")}`);
      }
      throw error;
    } finally {
      this.revision++;
      this.lastPoll = 0;
    }
  }
  async communityTree(folder2, base) {
    const files = [], folders = [];
    let count = 0, total = 0;
    const visit = async (parent, path, depth) => {
      if (depth > 64) {
        throw new BrowserVaultError(413, "Plugin data exceeds the supported directory depth (64).");
      }
      for await (const [name, entry] of parent.entries()) {
        if (++count > COMMUNITY_TREE_ENTRIES) {
          throw new BrowserVaultError(413, "Plugin removal supports at most 4096 entries.");
        }
        browserVaultPath(name, true);
        const relative = path ? path + "/" + name : name;
        if (entry.kind === "directory") {
          const handle = await parent.getDirectoryHandle(name);
          folders.push({ path: base + "/" + relative, parent, handle });
          await visit(handle, relative, depth + 1);
        } else {
          const handle = await parent.getFileHandle(name), file = await handle.getFile();
          total += file.size;
          if (total > COMMUNITY_TREE_BYTES) {
            throw new BrowserVaultError(413, "Plugin removal supports at most 256 MiB of package and data files.");
          }
          const bytes = new Uint8Array(await file.arrayBuffer());
          files.push({ path: relative, handle, bytes, version: await version(bytes), metadata: observeBrowserFile(file) });
        }
      }
    };
    await visit(folder2, "", 0);
    return { files, folders };
  }
  async deleteCommunityPlugin(root, id, data) {
    this.communityVersion(data.version, false);
    const before = await this.communityPackage(root, id), base = `${this.configurationDir(root)}/plugins/${id}`;
    if (before.installed.version !== data.version) {
      throw new BrowserVaultError(409, "The plugin package changed on disk. Nothing was uninstalled.");
    }
    const tree = await this.communityTree(before.folder, base), stage = await this.newCommunityStage(root);
    const removed = [], removedFolders = [];
    const parent = await directory2(root.handle, [this.configurationDir(root), "plugins"]);
    const rootFolder = { path: base, parent, handle: before.folder };
    let recoveryFolder = before.folder, removedRoot = false;
    try {
      for (const file of tree.files) {
        await this.stageCommunityFile(root, stage, "deleted/" + file.path, file.bytes);
      }
      await this.assertCommunityAssets(root, id, before.folder, before.assets);
      const current = await this.communityTree(before.folder, base);
      if (current.files.length !== tree.files.length || current.folders.length !== tree.folders.length) {
        throw new BrowserVaultError(409, "Plugin data changed while preparing removal.");
      }
      for (const file of current.files) {
        const original = tree.files.find((entry) => entry.path === file.path);
        if (!original || original.version !== file.version || original.metadata.size !== file.metadata.size || original.metadata.modified !== file.metadata.modified || !await original.handle.isSameEntry(file.handle)) {
          throw new BrowserVaultError(409, "Plugin data changed while preparing removal: " + file.path);
        }
      }
      for (const entry of current.folders) {
        const original = tree.folders.find((folder2) => folder2.path === entry.path);
        if (!original || !await original.handle.isSameEntry(entry.handle)) {
          throw new BrowserVaultError(409, "A plugin data directory was replaced while preparing removal.");
        }
      }
      const snapshot = await this.snapshot(root);
      for (const file of tree.files.toSorted((a, b) => Number(b.path === "manifest.json") - Number(a.path === "manifest.json"))) {
        await this.assertCommunityFolder(root, id, before.folder);
        await this.removeFile(root.handle, base + "/" + file.path, file.version, file.handle, file.bytes.length, file.metadata);
        removed.push(file);
      }
      for (const entry of tree.folders.toReversed()) {
        const failures2 = await this.removeFolders([entry]);
        if (failures2.length) {
          throw new BrowserVaultError(409, failures2.join("; "));
        }
        removedFolders.push(entry);
      }
      const failures = await this.removeFolders([rootFolder]);
      if (failures.length) {
        throw new BrowserVaultError(409, failures.join("; "));
      }
      removedRoot = true;
      if (await entryExists(root.handle, base)) {
        throw new BrowserVaultError(409, "A foreign plugin directory appeared during removal and was retained.");
      }
      const cleanup = await this.cleanupCommunityStage(root, stage);
      if (cleanup.length) {
        throw new BrowserVaultError(500, "Plugin removal staging cleanup failed: " + cleanup.join("; "));
      }
      return { ...snapshot, plugins: snapshot.plugins.filter((plugin) => plugin.id !== id) };
    } catch (error) {
      const failures = [];
      const recoveryDirectories = new Map(tree.folders.map((entry) => [entry.path, entry.handle]));
      try {
        if (removedRoot) {
          if (await entryExists(root.handle, base)) {
            throw new Error("A foreign plugin directory appeared during removal and was retained.");
          }
          recoveryFolder = await this.makeDirectories(root.handle, base.split("/"), []);
          for await (const _entry of recoveryFolder.entries()) {
            throw new Error("The recovered plugin directory was occupied externally.");
          }
        }
        await this.assertCommunityFolder(root, id, recoveryFolder);
        for (const entry of removedFolders.toReversed()) {
          if (await entryExists(root.handle, entry.path)) {
            throw new Error("A removed data directory was recreated externally: " + entry.path);
          }
          recoveryDirectories.set(entry.path, await this.makeDirectories(root.handle, entry.path.split("/"), []));
        }
      } catch (restoreError) {
        failures.push(String(restoreError));
      }
      if (!failures.length) {
        for (const file of removed.toReversed()) {
          try {
            await this.assertCommunityFolder(root, id, recoveryFolder);
            const parts = (base + "/" + file.path).split("/").slice(0, -1);
            for (let index = base.split("/").length + 1; index <= parts.length; index++) {
              const relative = parts.slice(0, index).join("/");
              const current = await directory2(root.handle, parts.slice(0, index));
              if (!await current.isSameEntry(recoveryDirectories.get(relative))) {
                throw new Error("A plugin data directory was replaced externally: " + relative);
              }
            }
            await this.writeRaw(root.handle, base + "/" + file.path, file.bytes, true, null);
          } catch (restoreError) {
            failures.push(file.path + ": " + String(restoreError));
          }
        }
      }
      if (!failures.length) {
        const remaining = await entryExists(root.handle, stage.path);
        if (remaining) {
          failures.push(...await this.cleanupCommunityStage(root, stage));
        }
      }
      if (failures.length) {
        throw new BrowserVaultError(500, `Plugin removal failed (${String(error)}) and rollback is incomplete. Newer external bytes were retained. Inspect ${stage.path}: ${failures.join("; ")}`);
      }
      throw error;
    } finally {
      this.revision++;
      this.lastPoll = 0;
    }
  }
  async planEdits(root, edits, allowEmpty = false) {
    if (!Array.isArray(edits) || edits.length < (allowEmpty ? 0 : 1) || edits.length > 256) {
      throw new BrowserVaultError(400, "Provide between 1 and 256 Markdown/Canvas/Bases edits in one file operation.");
    }
    const paths = /* @__PURE__ */ new Set();
    const planned = [];
    for (const value of edits) {
      const edit = object(value, "Every Markdown/Canvas/Bases edit needs a path, content and last-read version.");
      const path = browserVaultPath(edit.path);
      if (!/\.(md|canvas|base)$/i.test(path) || paths.has(path.toLowerCase())) {
        throw new BrowserVaultError(400, "Edit batches need distinct Markdown/Canvas/Bases file paths.");
      }
      if ([...paths].some((other) => path.toLowerCase().startsWith(other + "/") || other.startsWith(path.toLowerCase() + "/"))) {
        throw new BrowserVaultError(409, "Edit paths must not overlap another edited file.");
      }
      paths.add(path.toLowerCase());
      const content = textBytes(edit.content);
      if (edit.create !== void 0 && typeof edit.create !== "boolean") {
        throw new BrowserVaultError(400, "The create flag must be a Boolean.");
      }
      if (edit.create === true) {
        if (edit.version !== null) {
          throw new BrowserVaultError(400, "A newly created note must have a null version.");
        }
        if (await entryExists(root.handle, path)) {
          throw new BrowserVaultError(409, "A file or folder already exists at the new note path: " + path);
        }
        planned.push({ path, before: new Uint8Array(), after: content, original: null, afterVersion: await version(content) });
        continue;
      }
      const file = await optionalFile(root.handle, path);
      if (!file) {
        throw new BrowserVaultError(404, "The edited Markdown/Canvas/Bases file no longer exists: " + path);
      }
      if (typeof edit.version !== "string") {
        throw new BrowserVaultError(428, "Every Markdown/Canvas/Bases edit needs its last-read version.");
      }
      const entry = await file.getFile();
      const bytes = new Uint8Array(await entry.arrayBuffer());
      const original = { file: describe(path, entry), content: decode(bytes, path), version: await version(bytes) };
      if (original.version !== edit.version) {
        throw new BrowserVaultError(409, "A Markdown/Canvas/Bases file changed on disk before the edit batch: " + path);
      }
      const after = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 ? new Uint8Array([239, 187, 191, ...content]) : content;
      planned.push({ path, before: bytes, after, original, source: file, afterVersion: await version(after) });
    }
    return planned;
  }
  async rollbackEdits(root, attempted) {
    const failures = [];
    for (const edit of attempted.toReversed()) {
      try {
        if (!edit.original) {
          if (edit.written) {
            await this.removeFile(root.handle, edit.path, edit.afterVersion, edit.written.handle, void 0, edit.written.metadata);
          }
          continue;
        }
        const file = await optionalFile(root.handle, edit.path);
        if (!file) {
          throw new Error("The file was removed externally.");
        }
        const observed = await file.getFile(), current = await version(new Uint8Array(await observed.arrayBuffer()));
        if (current !== edit.original.version) {
          const written = edit.written;
          if (!written?.metadata || !await file.isSameEntry(written.handle) || !matchesBrowserFile(observed, written.metadata)) {
            throw new Error("The acknowledged edit output changed or was not confirmed; newer data was retained.");
          }
          await this.writeRaw(root.handle, edit.path, edit.before, false, edit.afterVersion, false, void 0, written.handle, true, null, written.metadata);
        }
      } catch (error) {
        failures.push(`${edit.path}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return failures;
  }
  async writeEdit(root, edit, created) {
    if (!edit.original) {
      await this.makeDirectories(root.handle, edit.path.split("/").slice(0, -1), created);
    }
    const saved = await this.writeRaw(root.handle, edit.path, edit.after, edit.original === null, edit.original?.version ?? null, false, (handle, receipt) => {
      if (!edit.original) {
        edit.created = handle;
      }
      edit.written = receipt;
    }, edit.source, true, null, edit.original ? { size: edit.original.file.stat.size, modified: edit.original.file.stat.mtime } : void 0);
    return { file: saved.file, content: decode(edit.after, edit.path), version: saved.version };
  }
  async editFiles(root, data) {
    this.requireRoot(data.root ?? null);
    const planned = await this.planEdits(root, data.edits);
    const attempted = [];
    const created = [];
    const documents = [];
    try {
      for (const edit of planned) {
        attempted.push(edit);
        documents.push(await this.writeEdit(root, edit, created));
      }
      return { snapshot: await this.snapshot(root), documents };
    } catch (error) {
      const failures = await this.rollbackEdits(root, attempted);
      failures.push(...await this.removeFolders(created));
      if (failures.length) {
        throw new BrowserVaultError(500, `The browser edit batch failed (${error instanceof Error ? error.message : String(error)}) and could not completely roll back. Newer external bytes were retained. Inspect these files before retrying: ${failures.join("; ")}`);
      }
      throw error;
    } finally {
      this.revision++;
      this.lastPoll = 0;
    }
  }
  async makeDirectories(root, parts, created) {
    let parent = root;
    for (let index = 0; index < parts.length; index++) {
      const name = parts[index];
      let handle;
      try {
        handle = await parent.getDirectoryHandle(name);
      } catch (error) {
        if (!missing4(error)) {
          throw error;
        }
        handle = await parent.getDirectoryHandle(name, { create: true });
        created.push({ path: parts.slice(0, index + 1).join("/"), parent, handle });
      }
      parent = handle;
    }
    return parent;
  }
  async removeFolders(created) {
    const failures = [];
    for (const entry of created.toReversed()) {
      try {
        const current = await entry.parent.getDirectoryHandle(entry.handle.name);
        if (!await current.isSameEntry(entry.handle)) {
          throw new Error("A different folder now occupies this path.");
        }
        for await (const _child of current.entries()) {
          throw new Error("The folder is no longer empty.");
        }
        await entry.parent.removeEntry(entry.handle.name);
      } catch (error) {
        if (!missing4(error)) {
          failures.push(entry.path + ": " + String(error));
        }
      }
    }
    return failures;
  }
  async restoreWritten(root, path, before, receipt) {
    if (!receipt?.metadata) {
      throw new BrowserVaultError(409, "The output was not acknowledged; unconfirmed data was retained: " + path);
    }
    if (before === null) {
      await this.removeFile(root, path, receipt.version, receipt.handle, void 0, receipt.metadata);
    } else {
      await this.writeRaw(root, path, before, false, receipt.version, false, void 0, receipt.handle, true, null, receipt.metadata);
    }
  }
  async verifyWritten(root, path, receipt) {
    if (!receipt?.metadata) {
      throw new BrowserVaultError(409, "The output metadata was not acknowledged; the unconfirmed file was retained: " + path);
    }
    const parents = await adapterParents(root, path), current = await optionalFile(root, path);
    if (!current || !await current.isSameEntry(receipt.handle)) {
      throw new BrowserVaultError(409, "The acknowledged output path changed; newer data was retained: " + path);
    }
    const file = await current.getFile();
    if (!matchesBrowserFile(file, receipt.metadata) || await version(new Uint8Array(await file.arrayBuffer())) !== receipt.version) {
      throw new BrowserVaultError(409, "The acknowledged output changed; newer data was retained: " + path);
    }
    await verifyAdapterParents(root, parents);
    const final = await optionalFile(root, path);
    if (!final || !await final.isSameEntry(receipt.handle) || !matchesBrowserFile(await final.getFile(), receipt.metadata)) {
      throw new BrowserVaultError(409, "The acknowledged output metadata changed; newer data was retained: " + path);
    }
    return file;
  }
  async removeFile(root, path, expected, original, expectedSize, metadata) {
    if (metadata === null) {
      throw new BrowserVaultError(409, "The output metadata was not acknowledged; the unconfirmed file was retained: " + path);
    }
    const parents = await adapterParents(root, path);
    const file = await optionalFile(root, path);
    if (!file || original && !await file.isSameEntry(original)) {
      throw new BrowserVaultError(409, "The file changed or was replaced before it could be removed; newer external bytes were retained: " + path);
    }
    const entry = await file.getFile();
    const observed = metadata ?? observeBrowserFile(entry);
    if (!matchesBrowserFile(entry, observed)) {
      throw new BrowserVaultError(409, "File metadata changed before removal; newer data was retained: " + path);
    }
    if (expectedSize !== void 0 && entry.size !== expectedSize || await version(new Uint8Array(await entry.arrayBuffer())) !== expected) {
      throw new BrowserVaultError(409, "The file changed or was replaced before it could be removed; newer external bytes were retained: " + path);
    }
    const parts = path.split("/");
    await verifyAdapterParents(root, parents);
    const current = await optionalFile(root, path);
    if (!current || !await current.isSameEntry(file) || !matchesBrowserFile(await current.getFile(), observed)) {
      throw new BrowserVaultError(409, "The file or its metadata changed before removal; newer data was retained: " + path);
    }
    await (await directory2(root, parts.slice(0, -1))).removeEntry(parts.at(-1));
  }
  async moveFile(root, source, destination, expected, edits) {
    if (source === destination) {
      throw new BrowserVaultError(400, "Choose a different destination path.");
    }
    if (typeof expected !== "string" || !expected) {
      throw new BrowserVaultError(428, "The file's last-read version is required.");
    }
    const handle = await optionalFile(root.handle, source);
    if (!handle) {
      throw new BrowserVaultError(404, "The requested file does not exist.");
    }
    const sourceFile = await handle.getFile(), sourceMetadata = observeBrowserFile(sourceFile);
    const bytes = new Uint8Array(await sourceFile.arrayBuffer());
    if (await version(bytes) !== expected) {
      throw new BrowserVaultError(409, "The file changed on disk. No file operation was applied.");
    }
    const occupied = await optionalFile(root.handle, destination);
    const samePath = source.toLowerCase() === destination.toLowerCase();
    let caseOnly = samePath && Boolean(occupied && await occupied.isSameEntry(handle));
    if (samePath && occupied && !caseOnly) {
      const parts = source.split("/");
      const name = parts.at(-1);
      const parent = parts.slice(0, -1);
      if (parent.join("/") === destination.split("/").slice(0, -1).join("/")) {
        const folder2 = await directory2(root.handle, parent);
        const matches = [];
        for await (const [entry] of folder2.entries()) {
          if (entry.toLowerCase() === name.toLowerCase()) {
            matches.push(entry);
          }
        }
        if (matches.length === 1 && matches[0] === name) {
          caseOnly = await (await folder2.getFileHandle(name)).isSameEntry(handle);
        }
      }
    }
    if (occupied && !caseOnly) {
      throw new BrowserVaultError(409, "A file or folder already exists at the destination.");
    }
    const planned = await this.planEdits(root, edits, true);
    const overlap2 = (left, right) => {
      const a = left.toLowerCase(), b = right.toLowerCase();
      return a === b || a.startsWith(b + "/") || b.startsWith(a + "/");
    };
    for (const edit of planned) {
      if (edit.path.toLowerCase() !== source.toLowerCase() && (overlap2(edit.path, source) || overlap2(edit.path, destination))) {
        throw new BrowserVaultError(409, "Reference edits must not overlap the moved file or its destination.");
      }
    }
    const sourceEdit = planned.find((edit) => edit.path.toLowerCase() === source.toLowerCase());
    if (sourceEdit && sourceEdit.original?.version !== expected) {
      throw new BrowserVaultError(409, "The moved file and its content edit need the same version.");
    }
    if (sourceEdit?.original && (sourceEdit.original.file.stat.size !== sourceMetadata.size || sourceEdit.original.file.stat.mtime !== sourceMetadata.modified)) {
      throw new BrowserVaultError(409, "The moved file metadata changed during reference planning.");
    }
    const after = sourceEdit?.after ?? bytes;
    const afterVersion = await version(after);
    const staging = caseOnly ? `${this.configurationDir(root)}/vault-dotnet-transactions/browser-case-${crypto.randomUUID()}.original` : destination;
    const created = [];
    const attempted = [];
    const documents = [];
    let copied;
    let installed;
    let removed = false;
    try {
      await this.makeDirectories(root.handle, destination.split("/").slice(0, -1), created);
      await this.writeRaw(root.handle, staging, after, true, null, false, (_handle, receipt) => {
        copied = receipt;
      });
      for (const edit of planned.filter((edit2) => edit2 !== sourceEdit)) {
        attempted.push(edit);
        documents.push(await this.writeEdit(root, edit, created));
      }
      await this.removeFile(root.handle, source, expected, handle, sourceMetadata.size, sourceMetadata);
      removed = true;
      if (caseOnly) {
        await this.writeRaw(root.handle, destination, after, true, null, false, (_handle, receipt) => {
          installed = receipt;
        });
      }
      const output = await this.verifyWritten(root.handle, destination, caseOnly ? installed : copied);
      if (/\.(md|canvas|base)$/i.test(destination)) {
        try {
          documents.push({ file: describe(destination, output), content: decode(after, destination), version: afterVersion });
        } catch (error) {
          if (!(error instanceof BrowserVaultError) || error.status !== 422) {
            throw error;
          }
        }
      }
      const snapshot = await this.snapshot(root);
      await this.verifyWritten(root.handle, destination, caseOnly ? installed : copied);
      if (caseOnly && copied) {
        await this.removeFile(root.handle, staging, afterVersion, copied.handle, void 0, copied.metadata);
      }
      return { snapshot, oldPath: source, newPath: destination, documents };
    } catch (error) {
      const failures = [];
      if (removed) {
        try {
          if (caseOnly && installed) {
            await this.removeFile(root.handle, destination, afterVersion, installed.handle, void 0, installed.metadata);
            installed = void 0;
          }
          await this.writeRaw(root.handle, source, bytes, true, null);
        } catch (restoreError) {
          failures.push(source + ": " + String(restoreError));
        }
      }
      failures.push(...await this.rollbackEdits(root, attempted));
      if (copied && !failures.length) {
        try {
          await this.removeFile(root.handle, staging, afterVersion, copied.handle, void 0, copied.metadata);
        } catch (cleanupError) {
          failures.push(staging + ": " + String(cleanupError));
        }
      }
      failures.push(...await this.removeFolders(created));
      if (failures.length) {
        throw new BrowserVaultError(500, `The browser file operation failed (${String(error)}) and rollback is incomplete. Newer external bytes were retained. Inspect ${staging} and these paths before retrying: ${failures.join("; ")}`);
      }
      throw error;
    } finally {
      this.revision++;
      this.lastPoll = 0;
    }
  }
  async copyEntry(root, data) {
    this.requireRoot(data.root ?? null);
    if (data.kind !== "file" && data.kind !== "folder") {
      throw new BrowserVaultError(400, "Choose a file or folder to copy.");
    }
    const source = browserVaultPath(data.path), destination = browserVaultPath(data.newPath), folder2 = data.kind === "folder";
    const a = source.toLowerCase(), b = destination.toLowerCase();
    if (a === b || a.startsWith(b + "/") || b.startsWith(a + "/")) {
      throw new BrowserVaultError(409, "A copy must not overlap its source or a parent folder.");
    }
    const destinationParts = destination.split("/"), parent = await directory2(root.handle, destinationParts.slice(0, -1));
    const available = async () => {
      this.requireRoot(root.id);
      if (!await (await directory2(root.handle, destinationParts.slice(0, -1))).isSameEntry(parent)) {
        throw new BrowserVaultError(409, "The copy's destination folder was replaced.");
      }
      for await (const [name] of parent.entries()) {
        if (name.toLowerCase() === destinationParts.at(-1).toLowerCase()) {
          throw new BrowserVaultError(409, "A file or folder already occupies the copy destination. Nothing was overwritten.");
        }
      }
    };
    await available();
    const sourceFolder = folder2 ? await directory2(root.handle, source.split("/")) : null;
    const sourceFile = folder2 ? null : await optionalFile(root.handle, source);
    if (!folder2 && !sourceFile) {
      throw new BrowserVaultError(404, "The requested source file does not exist.");
    }
    const observedSource = sourceFile ? observeBrowserFile(await sourceFile.getFile()) : null;
    const tree = folder2 ? await this.folderTree(root.handle, source) : { files: [{ path: source, handle: sourceFile, size: observedSource.size, metadata: observedSource }], folders: [], bytes: observedSource.size };
    const reviewedManifest = folder2 && (data.manifest != null || data.folders != null) ? this.folderManifest(data.manifest, source) : null;
    const reviewedFolders = reviewedManifest ? this.removalDirectories(data.folders, source) : null;
    if (folder2 && data.version != null || !folder2 && (data.manifest != null || data.folders != null) || !folder2 && data.version != null && (typeof data.version !== "string" || !data.version)) {
      throw new BrowserVaultError(428, "Supply a reviewed file version or complete folder manifest and directories for this copy.");
    }
    if (reviewedFolders) {
      this.compareRemovalDirectories(tree, reviewedFolders, "copy");
    }
    if (tree.bytes > FOLDER_BYTE_LIMIT) {
      throw new BrowserVaultError(413, `Browser copy operations support at most ${FOLDER_BYTE_LIMIT / 1024 / 1024} MiB.`);
    }
    const names = [...tree.files.map((file) => file.path), ...tree.folders];
    if (new Set(names.map((path) => path.toLowerCase())).size !== names.length) {
      throw new BrowserVaultError(409, "The source contains ambiguous paths that differ only by case.");
    }
    const bytes = /* @__PURE__ */ new Map(), versions = /* @__PURE__ */ new Map();
    let total = 0;
    for (const file of tree.files) {
      const current = await file.handle.getFile();
      if (!matchesBrowserFile(current, file.metadata) || total + current.size > FOLDER_BYTE_LIMIT) {
        throw new BrowserVaultError(409, "The source changed or grew beyond the supported copy byte limit.");
      }
      const content = new Uint8Array(await current.arrayBuffer());
      total += content.byteLength;
      if (content.byteLength !== file.size || total > FOLDER_BYTE_LIMIT) {
        throw new BrowserVaultError(409, "The source changed while its copy was read.");
      }
      bytes.set(file.path, content);
      versions.set(file.path, await version(content));
    }
    if (!folder2 && data.version != null && versions.get(source) !== data.version) {
      throw new BrowserVaultError(409, "The reviewed copy source changed. Review copies again; nothing was copied.");
    }
    if (reviewedManifest && (versions.size !== reviewedManifest.length || reviewedManifest.some((entry) => versions.get(entry.path) !== entry.version))) {
      throw new BrowserVaultError(409, "The reviewed copy folder changed. Review copies again; nothing was copied.");
    }
    const verifySource = async () => {
      this.requireRoot(root.id);
      if (sourceFolder && !await (await directory2(root.handle, source.split("/"))).isSameEntry(sourceFolder)) {
        throw new BrowserVaultError(409, "The source folder was replaced while copying.");
      }
      if (folder2) {
        const fresh = await this.folderTree(root.handle, source);
        if (JSON.stringify(fresh.files.map((file) => file.path).sort()) !== JSON.stringify(tree.files.map((file) => file.path).sort()) || JSON.stringify([...fresh.folders].sort()) !== JSON.stringify([...tree.folders].sort())) {
          throw new BrowserVaultError(409, "The source tree changed while preparing its copy.");
        }
      }
      for (const file of tree.files) {
        const handle = await optionalFile(root.handle, file.path);
        if (!handle || !await handle.isSameEntry(file.handle)) {
          throw new BrowserVaultError(409, "A source file was replaced while copying.");
        }
        const current = await handle.getFile();
        if (!matchesBrowserFile(current, file.metadata) || await version(new Uint8Array(await current.arrayBuffer())) !== versions.get(file.path) || !matchesBrowserFile(await handle.getFile(), file.metadata)) {
          throw new BrowserVaultError(409, "A source file changed while copying.");
        }
      }
    };
    await verifySource();
    await available();
    const created = [], copied = [];
    const target = (path) => folder2 ? destination + path.slice(source.length) : destination;
    let copiedRoot = null, committed = false;
    const requireDestination = async () => {
      this.requireRoot(root.id);
      if (!await (await directory2(root.handle, destinationParts.slice(0, -1))).isSameEntry(parent) || copiedRoot && !await (await directory2(root.handle, destination.split("/"))).isSameEntry(copiedRoot)) {
        throw new BrowserVaultError(409, "The copy's destination folder was replaced; newer entries were retained.");
      }
    };
    try {
      if (folder2) {
        copiedRoot = await this.makeDirectories(root.handle, destination.split("/"), created);
        if (!created.some((entry) => entry.path === destination)) {
          throw new BrowserVaultError(409, "The copy folder appeared before creation; it was retained.");
        }
        for await (const _entry of copiedRoot.entries()) {
          throw new BrowserVaultError(409, "The new copy folder was occupied externally; its entries were retained.");
        }
        for (const path of [...tree.folders].sort((a2, b2) => a2.split("/").length - b2.split("/").length || a2.localeCompare(b2))) {
          await requireDestination();
          await this.makeDirectories(root.handle, target(path).split("/"), created);
        }
      }
      for (const file of tree.files) {
        await requireDestination();
        await this.writeRaw(root.handle, target(file.path), bytes.get(file.path), true, null, false, (_handle, receipt) => {
          copied.push({ path: target(file.path), receipt });
        });
      }
      await verifySource();
      await requireDestination();
      for (const copy of copied) {
        await this.verifyWritten(root.handle, copy.path, copy.receipt);
      }
      committed = true;
      try {
        const snapshot = await this.snapshot(root);
        for (const copy of copied) {
          await this.verifyWritten(root.handle, copy.path, copy.receipt);
        }
        return { snapshot, sourcePath: source, path: destination, folder: folder2, files: copied.map((file) => file.path), folders: folder2 ? [destination, ...tree.folders.map(target)] : [] };
      } catch (error) {
        throw new BrowserVaultError(500, `The copy was created at '${destination}', but its inventory could not refresh. The source and copy were retained: ${String(error)}`);
      }
    } catch (error) {
      if (committed) {
        throw error;
      }
      const failures = [];
      for (const copy of copied.toReversed()) {
        try {
          await this.restoreWritten(root.handle, copy.path, null, copy.receipt);
        } catch (cleanup) {
          failures.push(copy.path + ": " + String(cleanup));
        }
      }
      failures.push(...await this.removeFolders(created));
      if (failures.length) {
        throw new BrowserVaultError(500, `Copying failed (${String(error)}). The source was not changed; changed or unremovable copies were retained. Inspect '${destination}': ${failures.join("; ")}`);
      }
      throw error;
    } finally {
      this.revision++;
      this.lastPoll = 0;
    }
  }
  folderManifest(value, folder2) {
    if (!Array.isArray(value)) {
      throw new BrowserVaultError(428, "A manifest of the folder's files and last-read versions is required.");
    }
    if (value.length > FOLDER_FILE_LIMIT) {
      throw new BrowserVaultError(413, `Folder operations support at most ${FOLDER_FILE_LIMIT} files.`);
    }
    const seen = /* @__PURE__ */ new Set();
    return value.map((item) => {
      const entry = object(item, "The folder manifest is invalid. Reload the vault and retry.", 428);
      if (typeof entry.path !== "string" || typeof entry.version !== "string" || !entry.version || !entry.path.startsWith(folder2 + "/") || seen.has(entry.path.toLowerCase())) {
        throw new BrowserVaultError(428, "The folder manifest is invalid. Reload the vault and retry.");
      }
      seen.add(entry.path.toLowerCase());
      return { path: entry.path, version: entry.version };
    });
  }
  async folderTree(root, folder2) {
    let start;
    try {
      start = await directory2(root, folder2.split("/"));
    } catch (error) {
      if (missing4(error)) {
        throw new BrowserVaultError(404, "The requested folder does not exist.");
      }
      if (error instanceof DOMException && error.name === "TypeMismatchError") {
        throw new BrowserVaultError(400, "This operation only supports folders, not files.");
      }
      throw error;
    }
    const tree = { files: [], folders: [], bytes: 0 };
    const walk = async (handle, prefix) => {
      for await (const [name, entry] of handle.entries()) {
        if (name.startsWith(".")) {
          throw new BrowserVaultError(409, "The folder contains hidden entries that this operation cannot verify: " + prefix + name);
        }
        if (tree.files.length + tree.folders.length >= FOLDER_ENTRY_LIMIT) {
          throw new BrowserVaultError(413, `Folder operations support at most ${FOLDER_ENTRY_LIMIT} entries.`);
        }
        const path = prefix + name;
        if (entry.kind === "directory") {
          tree.folders.push(path);
          await walk(await handle.getDirectoryHandle(name), path + "/");
          continue;
        }
        if (tree.files.length >= FOLDER_FILE_LIMIT) {
          throw new BrowserVaultError(413, `Folder operations support at most ${FOLDER_FILE_LIMIT} files.`);
        }
        const file = await handle.getFileHandle(name);
        const metadata = observeBrowserFile(await file.getFile()), size = metadata.size;
        tree.bytes += size;
        if (tree.bytes > FOLDER_BYTE_LIMIT) {
          throw new BrowserVaultError(413, `Browser folder operations support at most ${FOLDER_BYTE_LIMIT / 1024 / 1024} MiB of descendant files.`);
        }
        tree.files.push({ path, handle: file, size, metadata });
      }
    };
    await walk(start, folder2 + "/");
    tree.folders.sort((a, b) => b.split("/").length - a.split("/").length || a.localeCompare(b));
    return tree;
  }
  compareTree(tree, folder2, manifest) {
    const actual = new Set(tree.files.map((file) => file.path));
    const expected = new Set(manifest.map((entry) => entry.path));
    const added = [...actual].filter((path) => !expected.has(path)).sort();
    const absent = [...expected].filter((path) => !actual.has(path)).sort();
    if (added.length || absent.length) {
      throw new BrowserVaultError(409, `The folder '${folder2}' changed on disk. Added: ${summarize(added)}. Missing: ${summarize(absent)}. Nothing was changed; reload the vault.`);
    }
  }
  async verifyTree(tree, folder2, manifest) {
    this.compareTree(tree, folder2, manifest);
    const versions = new Map(manifest.map((entry) => [entry.path, entry.version]));
    const contents = /* @__PURE__ */ new Map();
    for (const file of tree.files) {
      const entry = await file.handle.getFile();
      const bytes = new Uint8Array(await entry.arrayBuffer());
      if (!matchesBrowserFile(entry, file.metadata) || await version(bytes) !== versions.get(file.path) || !matchesBrowserFile(await file.handle.getFile(), file.metadata)) {
        throw new BrowserVaultError(409, `'${file.path}' changed on disk. Nothing was changed; reload the folder.`);
      }
      contents.set(file.path, bytes);
    }
    return contents;
  }
  async removeDirectory(root, path) {
    const parts = path.split("/");
    await (await directory2(root, parts.slice(0, -1))).removeEntry(parts.at(-1));
  }
  removalDirectories(value, source) {
    if (!Array.isArray(value) || value.length > FOLDER_ENTRY_LIMIT || value.some((path) => typeof path !== "string" || !path.startsWith(source + "/") || browserVaultPath(path) !== path) || new Set(value.map((path) => path.toLowerCase())).size !== value.length) {
      throw new BrowserVaultError(428, "The reviewed descendant folders, including empty folders, are required.");
    }
    return value;
  }
  compareRemovalDirectories(tree, expected, operation = "removal") {
    const actual = [...tree.folders].sort(), reviewed = [...expected].sort();
    if (actual.length !== reviewed.length || actual.some((path, i) => path !== reviewed[i])) {
      throw new BrowserVaultError(409, "The descendant folders, including empty folders, changed after " + operation + " was reviewed. Refresh and review again.");
    }
  }
  async trashFolder(root, data) {
    this.requireRoot(data.root ?? null);
    if (data.path === "" || data.path === "/" || data.path === ".") {
      throw new BrowserVaultError(403, "The vault root cannot be moved to trash.");
    }
    const source = browserVaultPath(data.path), manifest = this.folderManifest(data.manifest, source), folders = this.removalDirectories(data.folders, source);
    const tree = await this.folderTree(root.handle, source);
    this.compareRemovalDirectories(tree, folders);
    await this.verifyTree(tree, source, manifest);
    const name = source.split("/").at(-1);
    let destination = ".trash/" + name;
    while (await entryExists(root.handle, destination)) destination = ".trash/" + name + "." + crypto.randomUUID();
    try {
      await this.moveTree(root.handle, source, destination, manifest, folders);
      try {
        const stored = await this.folderTree(root.handle, destination);
        this.compareRemovalDirectories(stored, folders.map((path) => destination + path.slice(source.length)));
        await this.verifyTree(stored, destination, manifest.map((entry) => ({ path: destination + entry.path.slice(source.length), version: entry.version })));
      } catch {
        throw new BrowserVaultError(500, "The folder moved to '" + destination + "', but its contents could not be confirmed afterwards. The trash folder was retained; inspect both locations before retrying.");
      }
      return { snapshot: await this.snapshot(root), path: source, trashPath: destination, files: manifest.map((entry) => entry.path) };
    } finally {
      this.revision++;
      this.lastPoll = 0;
    }
  }
  async moveTree(root, source, destination, manifest, folders, operation = "removal") {
    const tree = await this.folderTree(root, source);
    if (folders) {
      this.compareRemovalDirectories(tree, folders, operation);
    }
    const contents = await this.verifyTree(tree, source, manifest);
    const versions = new Map(manifest.map((entry) => [entry.path, entry.version]));
    const created = [];
    const copied = [];
    const target = (path) => destination + path.slice(source.length);
    try {
      await this.makeDirectories(root, destination.split("/"), created);
      for (const folder2 of tree.folders) {
        await this.makeDirectories(root, target(folder2).split("/"), created);
      }
      for (const file of tree.files) {
        await this.writeRaw(root, target(file.path), contents.get(file.path), true, null, false, (_handle, receipt) => {
          copied.push({ path: target(file.path), receipt });
        });
      }
      for (const copy of copied) {
        await this.verifyWritten(root, copy.path, copy.receipt);
      }
    } catch (error) {
      const failures = [];
      for (const copy of copied.toReversed()) {
        try {
          await this.restoreWritten(root, copy.path, null, copy.receipt);
        } catch (cleanup) {
          failures.push(copy.path + ": " + (cleanup instanceof Error ? cleanup.message : String(cleanup)));
        }
      }
      failures.push(...await this.removeFolders(created));
      if (failures.length) {
        throw new BrowserVaultError(500, `The folder copy failed (${error instanceof Error ? error.message : String(error)}) and could not be completely removed. The source is untouched. Inspect: ${failures.join("; ")}`);
      }
      throw error;
    }
    const removed = [];
    try {
      if (folders) {
        const current = await this.folderTree(root, source);
        this.compareTree(current, source, manifest);
        this.compareRemovalDirectories(current, folders, operation);
      }
      for (const file of tree.files) {
        await this.removeFile(root, file.path, versions.get(file.path), file.handle, file.size, file.metadata);
        removed.push(file.path);
      }
      for (const folder2 of tree.folders) {
        await this.removeDirectory(root, folder2);
      }
      await this.removeDirectory(root, source);
    } catch (error) {
      const remaining = tree.files.map((file) => file.path).filter((path) => !removed.includes(path));
      throw new BrowserVaultError(500, `The folder was copied to '${destination}' and verified, but the source could not be fully removed (${error instanceof Error ? error.message : String(error)}). Removed from source: ${summarize(removed)}. Remaining in source: ${summarize(remaining)}. Both locations are retained; inspect them before retrying.`);
    }
  }
  async moveFolder(root, data) {
    this.requireRoot(data.root ?? null);
    const source = browserVaultPath(data.path);
    const destination = browserVaultPath(data.newPath);
    if (source === destination) {
      throw new BrowserVaultError(400, "Choose a different destination path.");
    }
    const caseOnly = source.toLowerCase() === destination.toLowerCase();
    const a = source.toLowerCase(), b = destination.toLowerCase();
    if (!caseOnly && (a.startsWith(b + "/") || b.startsWith(a + "/"))) {
      throw new BrowserVaultError(409, "A folder cannot be moved inside itself or over one of its parent folders.");
    }
    let manifest = this.folderManifest(data.manifest, source);
    const folders = data.folders == null ? void 0 : this.removalDirectories(data.folders, source);
    const edits = data.edits ?? [];
    if (!Array.isArray(edits)) {
      throw new BrowserVaultError(400, "Reference edits must be a list.");
    }
    for (const edit of edits) {
      const value = object(edit, "Every Markdown/Canvas/Bases edit needs a path, content and last-read version.");
      if (value.create === true) {
        throw new BrowserVaultError(400, "Folder moves can only update existing notes.");
      }
    }
    const tree = await this.folderTree(root.handle, source);
    if (folders) {
      this.compareRemovalDirectories(tree, folders, "rename or move");
    }
    if (!caseOnly && await entryExists(root.handle, destination)) {
      throw new BrowserVaultError(409, "A file or folder already exists at the destination.");
    }
    if (caseOnly && await entryExists(root.handle, destination)) {
      let same = false;
      try {
        same = await (await directory2(root.handle, destination.split("/"))).isSameEntry(await directory2(root.handle, source.split("/")));
      } catch (error) {
        if (!missing4(error) && !(error instanceof DOMException && error.name === "TypeMismatchError")) {
          throw error;
        }
      }
      if (!same) {
        throw new BrowserVaultError(409, "A different file or folder already exists at the destination; the folders were not merged.");
      }
    }
    await this.verifyTree(tree, source, manifest);
    const planned = await this.planEdits(root, edits, true);
    const attempted = [];
    const created = [];
    const documents = [];
    try {
      for (const edit of planned) {
        attempted.push(edit);
        documents.push(await this.writeEdit(root, edit, created));
      }
      const updated = new Map(documents.map((document2) => [document2.file.path, document2.version]));
      manifest = manifest.map((entry) => updated.has(entry.path) ? { ...entry, version: updated.get(entry.path) } : entry);
      if (caseOnly) {
        const staging = `${this.configurationDir(root)}/vault-dotnet-transactions/browser-folder-${crypto.randomUUID()}`;
        const staged = manifest.map((entry) => ({ path: staging + entry.path.slice(source.length), version: entry.version }));
        await this.moveTree(root.handle, source, staging, manifest, folders, "rename or move");
        try {
          await this.moveTree(root.handle, staging, destination, staged, folders?.map((path) => staging + path.slice(source.length)), "rename or move");
        } catch (error) {
          throw new BrowserVaultError(500, `The case-only folder rename stopped after staging the folder at '${staging}' (${error instanceof Error ? error.message : String(error)}). Recover the verified bytes from that staging folder.`);
        }
      } else {
        await this.moveTree(root.handle, source, destination, manifest, folders, "rename or move");
      }
      if (folders) {
        const moved = await this.folderTree(root.handle, destination);
        this.compareRemovalDirectories(moved, folders.map((path) => destination + path.slice(source.length)), "rename or move");
        await this.verifyTree(moved, destination, manifest.map((entry) => ({ path: destination + entry.path.slice(source.length), version: entry.version })));
      }
    } catch (error) {
      const failures = await this.rollbackEdits(root, attempted);
      failures.push(...await this.removeFolders(created));
      if (failures.length) {
        throw new BrowserVaultError(500, `The folder move failed (${error instanceof Error ? error.message : String(error)}) and reference-edit rollback is incomplete. Inspect: ${failures.join("; ")}`);
      }
      throw error;
    } finally {
      this.revision++;
      this.lastPoll = 0;
    }
    return { snapshot: await this.snapshot(root), oldPath: source, newPath: destination, documents, files: manifest.map((entry) => ({ oldPath: entry.path, newPath: destination + entry.path.slice(source.length) })) };
  }
  async deleteFolder(root, data) {
    this.requireRoot(data.root ?? null);
    if (data.path === "" || data.path === "/" || data.path === ".") {
      throw new BrowserVaultError(403, "The vault root cannot be deleted.");
    }
    const source = browserVaultPath(data.path);
    const manifest = this.folderManifest(data.manifest, source);
    const tree = await this.folderTree(root.handle, source);
    const folders = data.folders === void 0 ? void 0 : this.removalDirectories(data.folders, source);
    if (folders) this.compareRemovalDirectories(tree, folders);
    await this.verifyTree(tree, source, manifest);
    const versions = new Map(manifest.map((entry) => [entry.path, entry.version]));
    const deletedFiles = [];
    const deletedFolders = [];
    try {
      this.compareTree(await this.folderTree(root.handle, source), source, manifest);
      if (folders) this.compareRemovalDirectories(await this.folderTree(root.handle, source), folders);
      for (const file of tree.files) {
        await this.removeFile(root.handle, file.path, versions.get(file.path), file.handle, file.size, file.metadata);
        deletedFiles.push(file.path);
      }
      for (const folder2 of [...tree.folders, source]) {
        await this.removeDirectory(root.handle, folder2);
        deletedFolders.push(folder2);
      }
    } catch (error) {
      if (!deletedFiles.length && !deletedFolders.length) {
        throw error;
      }
      const remaining = tree.files.map((file) => file.path).filter((path) => !deletedFiles.includes(path));
      throw new BrowserVaultError(500, `Permanent folder deletion stopped (${error instanceof Error ? error.message : String(error)}). Deleted files: ${summarize(deletedFiles)}. Remaining files: ${summarize(remaining)}. Reload the vault before retrying.`);
    } finally {
      this.revision++;
      this.lastPoll = 0;
    }
    return { snapshot: await this.snapshot(root), path: source, deletedFiles, deletedFolders };
  }
  async snapshot(root, directories, poll, metadata) {
    checkPoll(poll);
    const entries = [];
    const folders = [];
    const walk = async (handle, prefix) => {
      directories?.set(prefix.slice(0, -1), handle);
      for await (const [name, entry] of handle.entries()) {
        checkPoll(poll);
        if (name.startsWith(".")) {
          continue;
        }
        const path = prefix + name;
        if (entry.kind === "directory") {
          folders.push(path);
          await walk(entry, path + "/");
        } else {
          entries.push({ path, handle: entry });
        }
      }
    };
    await walk(root.handle, "");
    const files = await mapVaultReads(entries, async (entry) => {
      const observed = await entry.handle.getFile(), file = describe(entry.path, observed);
      if (metadata && file.extension.toLowerCase() === "md") {
        try {
          metadata.set(entry.path, { document: await documentFromFile(observed, entry.path), error: null });
        } catch (error) {
          if (!(error instanceof BrowserVaultError) || error.status !== 422) {
            throw error;
          }
          metadata.set(entry.path, { document: null, error: { path: entry.path, message: error.message } });
        }
      }
      return file;
    }, poll);
    const plugins = [];
    let pluginFolder = null;
    try {
      pluginFolder = await directory2(root.handle, [this.configurationDir(root), "plugins"]);
    } catch (error) {
      if (!missing4(error)) {
        throw error;
      }
    }
    if (pluginFolder) {
      for await (const [id, handle] of pluginFolder.entries()) {
        checkPoll(poll);
        if (handle.kind === "directory") {
          try {
            plugins.push(await this.manifest(root, id));
          } catch (error) {
            if (!(error instanceof BrowserVaultError)) {
              throw error;
            }
            plugins.push({ id, name: id, version: "", description: "", isDesktopOnly: true, error: error.message });
          }
        }
      }
    }
    return { root: root.id, name: root.name, configDir: this.configurationDir(root), configurationOwner: root.configurationOwner, files: files.sort((a, b) => a.path.localeCompare(b.path)), folders: folders.sort(), plugins: plugins.sort((a, b) => a.name.localeCompare(b.name)) };
  }
  async metadata(root, poll) {
    const directories = /* @__PURE__ */ new Map(), metadata = /* @__PURE__ */ new Map();
    const snapshot = await this.snapshot(root, directories, poll, metadata);
    const indexed = snapshot.files.filter((file) => file.extension.toLowerCase() === "md").map((file) => {
      const read = metadata.get(file.path);
      if (!read) {
        throw new BrowserVaultError(409, `The vault changed while indexing ${file.path}. Refresh its files.`);
      }
      return read;
    });
    await mapVaultReads([...directories], async ([path, handle]) => {
      let current;
      try {
        current = await directory2(root.handle, path ? path.split("/") : []);
      } catch (error) {
        if (!missing4(error)) {
          throw error;
        }
        throw new BrowserVaultError(409, `The vault folder changed while indexing ${path}. Refresh its files.`);
      }
      if (!await current.isSameEntry(handle)) {
        throw new BrowserVaultError(409, `The vault folder changed while indexing ${path}. Refresh its files.`);
      }
    }, poll);
    const documents = indexed.flatMap((entry) => entry.document ? [entry.document] : []);
    const errors = indexed.flatMap((entry) => entry.error ? [entry.error] : []);
    const fingerprint = JSON.stringify([snapshot.folders, snapshot.files.map((file) => [file.path, file.stat.mtime, file.stat.size]), documents.map((document2) => [document2.file.path, document2.version]), errors]);
    checkPoll(poll);
    if (fingerprint !== this.fingerprint) {
      this.fingerprint = fingerprint;
      this.revision++;
    }
    this.lastPoll = Date.now();
    return { root: root.id, revision: this.revision, documents, errors, snapshot };
  }
  async adapterText(root, path, inspect) {
    const parents = await adapterParents(root.handle, path), handle = await optionalFile(root.handle, path);
    if (!handle) throw new BrowserVaultError(404, "The requested adapter file does not exist.");
    const file = await handle.getFile(), bounded = path.split("/").some((part) => part.startsWith("."));
    if (bounded && file.size > MAX_BINARY_BYTES) throw new BrowserVaultError(413, "Hidden adapter text supports at most 16 MiB including its BOM.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bounded && bytes.length > MAX_BINARY_BYTES) throw new BrowserVaultError(413, "Hidden adapter text supports at most 16 MiB including its BOM.");
    await verifyAdapterParents(root.handle, parents);
    const current = await optionalFile(root.handle, path);
    if (!current || !await current.isSameEntry(handle)) throw new BrowserVaultError(409, "The adapter file was replaced while reading.");
    const observed = await current.getFile();
    if (observed.size !== file.size || observed.lastModified !== file.lastModified || bytes.length !== file.size) throw new BrowserVaultError(409, "The adapter file metadata changed while reading.");
    const content = inspect ? null : decode(bytes, path), identity = crypto.randomUUID();
    while (this.adapterTickets.size >= 256) this.adapterTickets.delete(this.adapterTickets.keys().next().value);
    this.adapterTickets.set(identity, { root: root.id, path, handle, parents, size: file.size, modified: file.lastModified });
    return { root: root.id, file: describe(path, file), content, hasBom: bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191, version: await version(bytes), identity };
  }
  async adapterFile(root, path) {
    const parents = await adapterParents(root.handle, path), handle = await optionalFile(root.handle, path);
    if (!handle) {
      throw new BrowserVaultError(404, "The requested adapter file does not exist.");
    }
    const file = await handle.getFile();
    if (file.size > MAX_BINARY_BYTES) {
      throw new BrowserVaultError(413, "Adapter file transport supports at most 16 MiB.");
    }
    const bytes = await file.arrayBuffer();
    if (bytes.byteLength > MAX_BINARY_BYTES) {
      throw new BrowserVaultError(413, "Adapter file transport supports at most 16 MiB.");
    }
    await verifyAdapterParents(root.handle, parents);
    const current = await optionalFile(root.handle, path);
    if (!current || !await current.isSameEntry(handle)) {
      throw new BrowserVaultError(409, "The adapter file was replaced while reading.");
    }
    const observed = await current.getFile();
    if (observed.size !== file.size || observed.lastModified !== file.lastModified || bytes.byteLength !== file.size) {
      throw new BrowserVaultError(409, "The adapter file metadata changed while reading.");
    }
    const identity = crypto.randomUUID();
    while (this.adapterTickets.size >= 256) {
      this.adapterTickets.delete(this.adapterTickets.keys().next().value);
    }
    this.adapterTickets.set(identity, { root: root.id, path, handle, parents, size: file.size, modified: file.lastModified });
    return { root: root.id, file: describe(path, file), base64: encodeBinary(bytes), version: await version(new Uint8Array(bytes)), identity };
  }
  async write(root, path, content, create, expected, original, metadata) {
    const result = await this.writeRaw(root, path, content, create, expected, true, void 0, original, true, null, metadata);
    return { file: result.file, content: decode(result.bytes, path), version: result.version, hasBom: result.bytes[0] === 239 && result.bytes[1] === 187 && result.bytes[2] === 191 };
  }
  async writeRaw(root, path, content, create, expected, preserveBom = false, committed, original, guardParents = true, maximumOriginalBytes = MAX_BINARY_BYTES, metadata) {
    const existing = await optionalFile(root, path);
    if (original && (!existing || !await existing.isSameEntry(original))) {
      throw new BrowserVaultError(409, "The file was replaced before saving; its newer bytes were retained: " + path);
    }
    if (create && existing) {
      throw new BrowserVaultError(409, "A file already exists at that path.");
    }
    if (!create && !existing) {
      throw new BrowserVaultError(404, "The file was removed. Create a new note instead.");
    }
    let before = null;
    let observed = metadata;
    if (existing) {
      if (typeof expected !== "string") {
        throw new BrowserVaultError(428, "Saving an existing file requires its last-read version.");
      }
      const file2 = await existing.getFile();
      observed ??= observeBrowserFile(file2);
      if (metadata && (file2.size !== metadata.size || file2.lastModified !== metadata.modified)) {
        throw new BrowserVaultError(409, "The adapter file metadata changed before saving; newer bytes were retained.");
      }
      if (original && maximumOriginalBytes !== null && file2.size > maximumOriginalBytes) {
        throw new BrowserVaultError(409, "The guarded file grew beyond its supported size; newer bytes were retained.");
      }
      before = new Uint8Array(await file2.arrayBuffer());
      if (await version(before) !== expected) {
        throw new BrowserVaultError(409, "This file changed on disk. Your unsaved text is retained; resolve the conflict before saving.");
      }
    }
    let bytes = content;
    if (preserveBom && before?.[0] === 239 && before[1] === 187 && before[2] === 191) {
      bytes = new Uint8Array([239, 187, 191, ...content]);
    }
    const writtenVersion = await version(bytes);
    const parts = path.split("/");
    const parent = await directory2(root, parts.slice(0, -1), create);
    const parents = guardParents ? await adapterParents(root, path) : null;
    const file = existing ?? await parent.getFileHandle(parts.at(-1), { create: true });
    const created = existing ? null : await file.getFile();
    if (created && created.size !== 0) {
      throw new BrowserVaultError(409, "The new file path was occupied externally. Its bytes were retained.");
    }
    let stream = null;
    try {
      stream = await file.createWritable();
      await stream.write(bytes);
      if (existing || created) {
        const current = await optionalFile(root, path);
        if (!current || !await current.isSameEntry(file)) {
          throw new BrowserVaultError(409, "The file path was replaced while saving; newer external bytes were retained: " + path);
        }
      }
      if (existing) {
        const current = await file.getFile();
        if (observed && !matchesBrowserFile(current, observed)) {
          throw new BrowserVaultError(409, "The file metadata changed while saving; newer bytes were retained.");
        }
        if (original && maximumOriginalBytes !== null && current.size > maximumOriginalBytes || await version(new Uint8Array(await current.arrayBuffer())) !== expected) {
          throw new BrowserVaultError(409, "The file changed while saving. Your unsaved text is retained.");
        }
      }
      if (created) {
        const current = await file.getFile();
        if (current.size !== 0 || current.lastModified !== created.lastModified) {
          throw new BrowserVaultError(409, "The new file was modified externally before saving. Its bytes were retained.");
        }
      }
      if (parents) {
        await verifyAdapterParents(root, parents);
      }
      const final = await optionalFile(root, path), finalFile = final && await final.getFile();
      if (!final || !finalFile || !await final.isSameEntry(file) || existing && observed && !matchesBrowserFile(finalFile, observed) || created && (finalFile.size !== created.size || finalFile.lastModified !== created.lastModified)) {
        throw new BrowserVaultError(409, "The file or its metadata changed before committing; newer data was retained: " + path);
      }
      await stream.close();
    } catch (error) {
      try {
        await stream?.abort();
        if (created) {
          const current = await file.getFile();
          if (current.size !== 0 || current.lastModified !== created.lastModified) {
            throw new Error(`The uncommitted file ${path} was modified externally and was retained.`);
          }
          const occupant = await optionalFile(root, path);
          if (parents) {
            await verifyAdapterParents(root, parents);
          }
          if (!occupant || !await occupant.isSameEntry(file) || !matchesBrowserFile(await occupant.getFile(), observeBrowserFile(created))) {
            throw new Error(`The uncommitted file path ${path} was replaced externally and was retained.`);
          }
          await parent.removeEntry(parts.at(-1));
        }
      } catch (cleanup) {
        throw new AggregateError([error, cleanup], `Saving ${path} failed, and cleanup also failed. Inspect the file before retrying.`);
      }
      throw error;
    }
    const receipt = { handle: file, version: writtenVersion, metadata: null };
    try {
      committed?.(file, receipt);
      const saved = await file.getFile(), actual = new Uint8Array(await saved.arrayBuffer());
      if (actual.length !== bytes.length || await version(actual) !== writtenVersion) {
        throw new Error("Committed bytes changed before acknowledgement.");
      }
      if (parents) {
        await verifyAdapterParents(root, parents);
      }
      const current = await optionalFile(root, path);
      if (!current || !await current.isSameEntry(file) || !matchesBrowserFile(await current.getFile(), observeBrowserFile(saved))) {
        throw new Error("Committed path or metadata changed before acknowledgement.");
      }
      receipt.metadata = observeBrowserFile(saved);
      return { file: describe(path, saved), bytes: actual, version: writtenVersion, receipt };
    } catch (error) {
      throw new BrowserVaultError(500, "File bytes were saved, but their final path, metadata or content could not be acknowledged. The file was retained; inspect before retrying: " + path + ". " + String(error));
    }
  }
  async readJson(root, path, exactNumbers = false) {
    const handle = await optionalFile(root, path);
    if (!handle) {
      return void 0;
    }
    return this.parseJson((await documentFrom(handle, path)).content, path, exactNumbers);
  }
  parseJson(text, path, exactNumbers = false) {
    try {
      return JSON.parse(text, (_key, value, context) => {
        if (typeof value === "number" && (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value))) {
          const advice = exactNumbers ? "The original file was retained; the editor cannot safely round-trip this value." : "Use the desktop host instead.";
          throw new BrowserVaultError(422, `JSON in ${path} contains a number that browser storage cannot safely round-trip. ${advice}`);
        }
        if (exactNumbers && typeof value === "number") {
          if (!context?.source) {
            throw new BrowserVaultError(501, "Reading numeric vault configuration safely requires a browser with JSON source-context support. Update your browser before editing this configuration.");
          }
          if (jsonNumberIdentity(context.source) !== jsonNumberIdentity(JSON.stringify(value))) {
            throw new BrowserVaultError(422, `JSON in ${path} contains a number that the editor cannot safely round-trip; the original file was retained.`);
          }
        }
        return value;
      });
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error;
      }
      throw new BrowserVaultError(422, `Invalid JSON in ${path}: ${error.message}`);
    }
  }
  async configurationDocument(root, id) {
    return (await this.configurationState(root, id)).document;
  }
  async configurationState(root, id, requireObject = true) {
    const path = `${this.configurationDir(root)}/${id}.json`;
    let handle = await optionalFile(root.handle, path);
    if (!handle) {
      return { document: { root: root.id, id, data: {}, version: null } };
    }
    let document2;
    try {
      document2 = await documentFrom(handle, path);
    } catch (error) {
      if (!(error instanceof DOMException) || !["NotFoundError", "NotReadableError"].includes(error.name)) {
        throw error;
      }
      const current = await optionalFile(root.handle, path);
      if (!current) {
        throw error;
      }
      handle = current;
      document2 = await documentFrom(handle, path);
    }
    const parsed = this.parseJson(document2.content, path, true);
    const data = requireObject ? object(parsed, "Vault configuration must contain a JSON object: " + id, 422) : {};
    return { document: { root: root.id, id, data, version: document2.version }, handle, metadata: { size: document2.file.stat.size, modified: document2.file.stat.mtime } };
  }
  async writeJson(root, path, value, expectedVersion, baseline) {
    const guarded = expectedVersion !== void 0;
    const file = await optionalFile(root.handle, path);
    const observed = file ? await file.getFile() : null;
    const expected = guarded ? expectedVersion : observed ? await version(new Uint8Array(await observed.arrayBuffer())) : null;
    const json = JSON.stringify(value, null, 2);
    if (json === void 0) {
      throw new BrowserVaultError(400, "A JSON value is required.");
    }
    await this.write(root.handle, path, new TextEncoder().encode(json), guarded ? expectedVersion === null : !file, expected, baseline?.handle ?? file ?? void 0, baseline?.metadata ?? (observed ? observeBrowserFile(observed) : void 0));
  }
  async readObject(root, id) {
    const value = await this.readJson(root.handle, `${this.configurationDir(root)}/${id}.json`, true);
    return value === void 0 ? {} : object(value, "Core settings must contain an object: " + id, 422);
  }
  async coreDocument(root, id) {
    const path = `${this.configurationDir(root)}/${id}.json`, handle = await optionalFile(root.handle, path);
    if (!handle) {
      return { values: {}, version: null };
    }
    const document2 = await documentFrom(handle, path);
    return { values: object(this.parseJson(document2.content, path, true), "Core settings must contain an object: " + id, 422), version: document2.version, handle, metadata: { size: document2.file.stat.size, modified: document2.file.stat.mtime } };
  }
  async enablement(root) {
    const value = await this.readJson(root.handle, this.configurationDir(root) + "/core-plugins.json", true);
    if (value === void 0) {
      return {};
    }
    if (!Array.isArray(value)) {
      return object(value, "Core enablement must contain an object or legacy identifier array.", 422);
    }
    if (!value.every((id) => typeof id === "string")) {
      throw new BrowserVaultError(422, "Legacy core enablement must contain plugin identifiers.");
    }
    const migrated = await this.readObject(root, "core-plugins-migration");
    const enabled = new Set(value);
    for (const id of /* @__PURE__ */ new Set([...this.legacyIds, ...enabled])) {
      migrated[id] = enabled.has(id);
    }
    return migrated;
  }
  async coreSnapshot() {
    const root = this.current;
    const enabled = root ? await this.enablement(root) : {};
    const appSettings = root ? await this.readObject(root, "app") : {};
    const showUnsupportedFiles = Boolean(appSettings.showUnsupportedFiles);
    const plugins = [];
    for (const definition of this.definitions) {
      const wanted = Object.hasOwn(enabled, definition.id) ? enabled[definition.id] : definition.defaultOn === true;
      if (typeof wanted !== "boolean") {
        throw new BrowserVaultError(422, "Core enablement must be a Boolean for " + definition.id);
      }
      const hasSettings = root && definition.implemented && definition.settingsSupport === "implemented";
      const paired = hasSettings ? await this.coreDocument(root, definition.id) : { values: {}, version: null };
      const stored = paired.values, settingsVersion = paired.version;
      const settings = { ...structuredClone(definition.settings), ...stored };
      for (const field of definition.fields) {
        if (definition.id !== "page-preview" || Object.hasOwn(settings, field.key)) {
          settings[field.key] = this.setting(field, settings[field.key]);
        }
      }
      const fields = definition.fields.map((field) => definition.id === "switcher" && field.key === "showAllFileTypes" ? { ...field, visible: showUnsupportedFiles } : field);
      plugins.push({ id: definition.id, name: definition.name, implemented: definition.implemented, configuredEnabled: wanted, enabled: Boolean(root) && definition.implemented && wanted, settingsSupport: definition.settingsSupport, fields, settings, settingsVersion });
    }
    return { root: root?.id ?? null, plugins };
  }
  setting(field, value) {
    if (field.type === "number" || field.type === "range") {
      const minimum = field.minimum ?? (field.key === "keepDays" ? 1 : 0);
      const maximum = field.maximum ?? (field.key === "keepDays" ? 3650 : 10080);
      if (typeof value !== "number" || !Number.isFinite(value) || value < minimum || value > maximum) {
        throw new BrowserVaultError(400, `The setting ${field.key} must be a number from ${minimum} to ${maximum}.`);
      }
      return value;
    }
    if (field.type === "commands") {
      if (value === null || Array.isArray(value) && value.every((item) => typeof item === "string" && item.trim() && !item.includes("\0")) && new Set(value).size === value.length) {
        return value;
      }
      throw new BrowserVaultError(400, "Pinned commands must contain distinct, nonempty identifiers or null.");
    }
    if (field.type === "checkbox") {
      if (typeof value !== "boolean") {
        throw new BrowserVaultError(400, "The setting must be a Boolean: " + field.key);
      }
      return value;
    }
    if (typeof value !== "string" || value.length > 1024 || value.includes("\0")) {
      throw new BrowserVaultError(400, "The setting must be a valid string: " + field.key);
    }
    const choices = { newFileLocation: ["root", "current", "folder"], defaultWheelBehavior: ["pan", "zoom"], cardLabelVisibility: ["always", "hover", "never"] };
    const allowed = field.options ?? choices[field.key];
    if (allowed && !allowed.includes(value)) {
      throw new BrowserVaultError(400, "Invalid " + field.key + ". Choose " + allowed.join(", ") + ".");
    }
    if (field.key === "newFileFolderPath" && value === "/") {
      return "";
    }
    if (["folder", "template", "newFileFolderPath"].includes(field.key) && value) {
      return browserVaultPath(value.replaceAll("\\", "/").replace(/\/+$/, ""));
    }
    return value;
  }
  pluginId(id, status = 400) {
    if (!isPluginId(id)) {
      throw new BrowserVaultError(status, PLUGIN_ID_GUIDANCE);
    }
  }
  async manifest(root, id) {
    this.pluginId(id);
    const handle = await optionalFile(root.handle, `${this.configurationDir(root)}/plugins/${id}/manifest.json`);
    if (!handle) {
      throw new BrowserVaultError(422, "The plugin manifest must be an object.");
    }
    const bytes = new Uint8Array(await (await handle.getFile()).arrayBuffer());
    return { ...this.communityManifest(bytes, id, false), dir: `${this.configurationDir(root)}/plugins/${id}` };
  }
};
var IndexedDbVaultStore = class {
  constructor(name) {
    this.name = name;
  }
  name;
  database = null;
  open() {
    this.database ??= new Promise((resolve, reject) => {
      const request2 = indexedDB.open(this.name, 1);
      request2.onupgradeneeded = () => request2.result.createObjectStore("vaults", { keyPath: "id" });
      request2.onsuccess = () => resolve(request2.result);
      request2.onerror = () => reject(new BrowserVaultError(503, "Cannot open recent-vault storage: " + request2.error?.message));
      request2.onblocked = () => reject(new BrowserVaultError(503, "Recent-vault storage is blocked. Close other tabs of this application and reload."));
    });
    return this.database;
  }
  async list() {
    const database = await this.open();
    return new Promise((resolve, reject) => {
      const request2 = database.transaction("vaults", "readonly").objectStore("vaults").getAll();
      request2.onsuccess = () => resolve(request2.result);
      request2.onerror = () => reject(new BrowserVaultError(503, "Cannot read recent-vault storage: " + request2.error?.message));
    });
  }
  async put(record) {
    const database = await this.open();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction("vaults", "readwrite");
      transaction.objectStore("vaults").put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new BrowserVaultError(503, "Cannot remember the selected vault: " + transaction.error?.message));
      transaction.onabort = () => reject(new BrowserVaultError(503, "Remembering the selected vault was interrupted."));
    });
  }
  async compareAndPut(record, expectedOwner) {
    const database = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = database.transaction("vaults", "readwrite"), store = transaction.objectStore("vaults"), request2 = store.get(record.id);
      let written = false;
      request2.onsuccess = () => {
        const previous = request2.result;
        if ((previous?.configurationOwner ?? null) === expectedOwner) {
          store.put(record);
          written = true;
        }
      };
      transaction.oncomplete = () => resolve(written);
      transaction.onabort = transaction.onerror = () => reject(new BrowserVaultError(503, "Cannot save this vault's configuration selection. Check browser storage; the prior selection remains active." + (transaction.error?.message ? " " + transaction.error.message : "")));
    });
  }
};

// client/browser-host.ts
var vault = null;
var metadataIncludesSnapshot = true;
function host() {
  if (!vault) {
    throw new Error("The browser vault host has not initialized.");
  }
  return vault;
}
async function initialize(definitions, legacyIds) {
  if (vault) {
    throw new Error("The browser vault host is already initialized.");
  }
  const candidate = new BrowserVault(definitions, legacyIds, new IndexedDbVaultStore("vault-dotnet:" + new URL(document.baseURI).pathname));
  await candidate.initialize();
  vault = candidate;
}
function getVaultChoices() {
  return host().choices(window.isSecureContext && typeof window.showDirectoryPicker === "function");
}
async function chooseDirectory(purpose, recentId) {
  if (!getVaultChoices().supported || !window.showDirectoryPicker) {
    throw new Error("Local folders require Chrome or Edge over HTTPS or localhost.");
  }
  if (recentId) {
    return host().reconnect(recentId);
  }
  let selected;
  try {
    selected = await window.showDirectoryPicker({ id: "vault-dotnet-" + purpose, mode: "readwrite" });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return null;
    }
    throw error;
  }
  return host().select(selected);
}
function request(path, method = "GET", body, options) {
  return host().request(path, method, body, options);
}
export {
  chooseDirectory,
  getVaultChoices,
  initialize,
  metadataIncludesSnapshot,
  request
};
//# sourceMappingURL=browser-host.js.map
