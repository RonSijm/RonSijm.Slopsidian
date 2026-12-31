// client/bases-creation-settings.ts
import { isAlias as isAlias2, isMap as isMap3, isNode as isNode2, parseDocument as parseDocument3 } from "yaml";

// client/bases-model.ts
import { isMap, isScalar, parseDocument, visit } from "yaml";

// client/bases-expression.ts
import moment2 from "moment";

// client/bases-duration.ts
import moment from "moment";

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

// client/media-policy.ts
var SCAN_CHUNK = 1 << 20;
var pdfLimits = { minZoom: 0.25, maxZoom: 5, maxPages: 1e4, maxCanvasPixels: 16 * 1024 * 1024, maxCanvasSide: 8192, maxImagePixels: 64 * 1024 * 1024 };

// client/binary.ts
var MAX_BINARY_BYTES = 16 * 1024 * 1024;

// client/bases-cards.ts
var MAX_BASE_CARD_IMAGE_BYTES = 4 * 1024 * 1024;
var MAX_BASE_CARD_PAGE_IMAGE_BYTES = 16 * 1024 * 1024;

// client/bases-table.ts
var baseTableRowHeights = Object.freeze({ "": 30, medium: 60, tall: 120, extra: 240 });

// client/markdown.ts
import { markdownLanguage } from "@codemirror/lang-markdown";
import { isAlias, isMap as isMap2, isNode, isScalar as isScalar2, isSeq, parseDocument as parseDocument2, visit as visit2 } from "yaml";
var individualWordCharacter = /[\u0f00\u0f40-\u0f47\u0f49-\u0f6c\u0f88-\u0f8c\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff\u4e00-\u9fd5]/u;
var groupedWordCharacter = new RegExp(`(?!${individualWordCharacter.source})(?=[\\u0000-\\uffff])\\p{L}|[-'\\u2019\\u0b80-\\u0bff]`, "u");

// client/links.ts
var LinkCreationError = class extends Error {
};
function newLinkedNotePath(target, sourcePath, defaultFolder = "") {
  if (!target.path.trim() || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target.path)) {
    throw new LinkCreationError("A missing heading or external URL cannot be created as a note.");
  }
  const relative = /^(?:\.{1,2})[\\/]/.test(target.path);
  const folder = relative ? parentPath(sourcePath) : /[\\/]/.test(target.path) ? "" : defaultFolder === "/" ? "" : defaultFolder;
  const path = normalizeVaultPath((folder ? folder + "/" : "") + target.path);
  if (!path || path.split("/").some((part) => part.startsWith(".") || part.length > 255 || /[. ]$|[<>:"|?*\x00-\x1f]/.test(part) || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])($|\.)/i.test(part))) {
    throw new LinkCreationError("The linked note needs a valid path inside the vault.");
  }
  const name = path.split("/").at(-1);
  if (name.includes(".") && !/\.md$/i.test(name)) {
    throw new LinkCreationError("Use an explicit .md extension for a new note with dots; missing attachments cannot be created as notes.");
  }
  return /\.md$/i.test(path) ? path : path + ".md";
}
function parentPath(path) {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}
function normalizeVaultPath(path) {
  const result = [];
  for (const part of path.replaceAll("\\", "/").split("/")) {
    if (part === "" || part === ".") {
      continue;
    }
    if (part === "..") {
      if (!result.length) {
        return null;
      }
      result.pop();
    } else if (part.includes("\0")) {
      return null;
    } else {
      result.push(part);
    }
  }
  return result.join("/");
}

// client/bases-creation-settings.ts
var creationFolderPath = (path) => path.replace(/\/+/g, "/").replace(/^\/|\/$/g, "").replace(/[\u00a0\u202f]/g, " ").normalize("NFC");
function validateBaseCreationSettings(value) {
  for (const key of ["folder", "template"]) {
    const path = value[key];
    if (typeof path !== "string" || path.length > 4096) throw new Error("Choose a supported vault folder and Markdown template path.");
    if (!path || key === "folder" && path === "/") continue;
    const folder = key === "folder" ? creationFolderPath(path) : "";
    const target = key === "folder" ? (folder ? folder + "/" : "") + "__base_new__.md" : path;
    if (path.includes("\\") || key === "template" && path.startsWith("/") || newLinkedNotePath({ path: target, subpath: "" }, "") !== target || key === "template" && !/\.md$/i.test(path)) throw new Error("Use a safe vault-relative folder and an exact .md template path; / selects the root folder.");
  }
  return { folder: value.folder, template: value.template };
}
function readBaseCreationSettings(source) {
  const data = parseDocument3(source.replace(/^\ufeff/, ""), { uniqueKeys: true, intAsBigInt: true }).toJS({ maxAliasCount: 32 });
  return validateBaseCreationSettings({ folder: data.newItemFolder ?? "", template: data.newItemTemplate ?? "" });
}
function baseCreationFolder(settings, templatePath, inferred) {
  if (settings.folder) return creationFolderPath(settings.folder);
  if (templatePath !== null) return templatePath.includes("/") ? templatePath.slice(0, templatePath.lastIndexOf("/")) : "";
  return inferred === "/" ? "" : inferred || null;
}
export {
  baseCreationFolder,
  readBaseCreationSettings,
  validateBaseCreationSettings
};
