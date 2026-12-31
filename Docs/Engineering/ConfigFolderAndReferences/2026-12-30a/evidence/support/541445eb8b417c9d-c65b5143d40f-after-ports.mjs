// client/markdown.ts
import { markdownLanguage } from "@codemirror/lang-markdown";
import { isAlias, isMap, isNode, isScalar, isSeq, parseDocument, visit } from "yaml";
var individualWordCharacter = /[\u0f00\u0f40-\u0f47\u0f49-\u0f6c\u0f88-\u0f8c\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff\u4e00-\u9fd5]/u;
var groupedWordCharacter = new RegExp(`(?!${individualWordCharacter.source})(?=[\\u0000-\\uffff])\\p{L}|[-'\\u2019\\u0b80-\\u0bff]`, "u");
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
function sameValue(left, right, seen = /* @__PURE__ */ new WeakMap()) {
  if (Object.is(left, right)) {
    return true;
  }
  if (left !== null && right !== null && typeof left === "object" && typeof right === "object") {
    const matches = seen.get(left) ?? /* @__PURE__ */ new Set();
    if (matches.has(right)) {
      return true;
    }
    matches.add(right);
    seen.set(left, matches);
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => sameValue(value, right[index], seen));
  }
  if (propertyObject(left) && propertyObject(right)) {
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length && keys.every((key) => Object.hasOwn(right, key) && sameValue(left[key], right[key], seen));
  }
  return false;
}
function updateFrontmatter(content, change) {
  const header = frontmatter(content);
  const original = header ? frontmatterValue(header) : {};
  const properties = structuredClone(original);
  change(properties);
  if (sameValue(original, properties)) {
    return content;
  }
  const doc = header?.doc ?? parseDocument("{}");
  retainNumericLexemes(doc);
  for (const key of Object.keys(original)) {
    if (!Object.hasOwn(properties, key)) {
      doc.delete(key);
    }
  }
  for (const [key, value] of Object.entries(properties)) {
    if (!sameValue(original[key], value) || !Object.hasOwn(original, key)) {
      if (value === void 0 || typeof value === "function" || typeof value === "symbol") {
        throw new Error(`Property "${key}" is not a YAML value.`);
      }
      doc.set(key, editYamlNode(doc, doc.get(key, true), original[key], value));
    }
  }
  if (isMap(doc.contents)) {
    doc.contents.flow = false;
  }
  if (!sameValue(doc.toJS({ maxAliasCount: 50 }), properties)) {
    throw new Error("This property edit would also change YAML aliases or unsupported values. Edit the source to control those changes explicitly.");
  }
  return serializeFrontmatter(content, header, doc);
}
function serializeFrontmatter(content, header, doc, newline = content.includes("\r\n") ? "\r\n" : "\n") {
  const yaml = doc.toString({ lineWidth: 0 }).replaceAll("\n", newline);
  if (!header) {
    return `---${newline}${yaml}---${newline}${content}`;
  }
  return content.slice(0, header.bodyFrom) + yaml + content.slice(header.bodyTo);
}
function editYamlNode(doc, node, original, value, edited = /* @__PURE__ */ new WeakSet()) {
  if (sameValue(original, value) && isNode(node)) {
    return node;
  }
  if (isNode(node)) {
    if (edited.has(node)) {
      return node;
    }
    edited.add(node);
  }
  if (isAlias(node)) {
    const target = node.resolve(doc);
    if (!target || editYamlNode(doc, target, original, value, edited) !== target) {
      throw new Error("Change aliased YAML value types in the source editor.");
    }
    return node;
  }
  if (isMap(node) && propertyObject(original) && propertyObject(value)) {
    for (const key of Object.keys(original)) {
      if (!Object.hasOwn(value, key)) {
        node.delete(key);
      }
    }
    for (const [key, entry] of Object.entries(value)) {
      if (!Object.hasOwn(original, key) || !sameValue(original[key], entry)) {
        node.set(key, editYamlNode(doc, node.get(key, true), original[key], entry, edited));
      }
    }
    return node;
  }
  if (isSeq(node) && Array.isArray(original) && Array.isArray(value)) {
    const items = node.items.slice();
    const used = /* @__PURE__ */ new Set();
    const matches = value.map((entry, index) => {
      if (index < original.length && sameValue(original[index], entry)) {
        used.add(index);
        return index;
      }
      return -1;
    });
    for (let index = 0; index < value.length; index++) {
      if (matches[index] >= 0) {
        continue;
      }
      matches[index] = original.findIndex((entry, prior) => !used.has(prior) && sameValue(entry, value[index]));
      if (matches[index] >= 0) {
        used.add(matches[index]);
      }
    }
    node.items = value.map((entry, index) => {
      if (matches[index] >= 0) {
        return items[matches[index]];
      }
      if (index < original.length && !used.has(index)) {
        used.add(index);
        return editYamlNode(doc, items[index], original[index], entry, edited);
      }
      return doc.createNode(entry);
    });
    return node;
  }
  if (isScalar(node) && (value === null || ["string", "boolean", "number"].includes(typeof value))) {
    if (node.tag && typeof node.value !== typeof value) {
      throw new Error("Change explicitly tagged YAML value types in the source editor.");
    }
    node.value = value;
    return node;
  }
  const replacement = doc.createNode(value);
  if (isNode(node)) {
    replacement.commentBefore = node.commentBefore;
    replacement.comment = node.comment;
    replacement.spaceBefore = node.spaceBefore;
  }
  return replacement;
}
function retainNumericLexemes(doc) {
  const sources = /* @__PURE__ */ new WeakMap();
  visit(doc, { Scalar(_key, node) {
    if (typeof node.value === "number" && node.source !== void 0) {
      sources.set(node, { value: node.value, source: node.source });
    }
  } });
  const schema = doc.schema.clone();
  schema.tags = schema.tags.map((tag) => {
    const stringify = tag.stringify;
    if (!["tag:yaml.org,2002:int", "tag:yaml.org,2002:float"].includes(tag.tag) || !stringify) {
      return tag;
    }
    return { ...tag, stringify(item, context, onComment, onChompKeep) {
      const original = sources.get(item);
      if (original && Object.is(item.value, original.value)) {
        return original.source;
      }
      return stringify(item, context, onComment, onChompKeep);
    } };
  });
  doc.schema = schema;
}
function isEscaped(content, offset) {
  let slashes = 0;
  while (offset > 0 && content[--offset] === "\\") {
    slashes++;
  }
  return slashes % 2 === 1;
}

// <stdin>
function linkTextFormat(value) {
  if (value === void 0) {
    return "shortest";
  }
  if (value === "shortest" || value === "relative" || value === "absolute") {
    return value;
  }
  throw new Error("The configured new-link format must be shortest, relative or absolute.");
}
function outgoingLinks(cache, resolve, sourcePath) {
  const result = /* @__PURE__ */ new Map();
  const references = [...cache.links, ...cache.embeds, ...cache.frontmatterLinks].sort((left, right) => left.position.start.offset - right.position.start.offset);
  for (const reference of references) {
    const uri = reference.kind === "markdown" || reference.kind === "reference";
    let target = null;
    let destination = null;
    let error = null;
    try {
      target = parseLinktext(reference.link, uri);
      destination = resolve(reference, sourcePath);
    } catch (issue) {
      if (!(issue instanceof URIError)) {
        throw issue;
      }
      error = `Invalid URL encoding in "${reference.link}": ${issue.message}`;
    }
    const key = JSON.stringify([error, destination?.file.path ?? target?.path ?? reference.link, target?.subpath ?? ""]);
    const prior = result.get(key);
    if (prior) {
      prior.occurrences++;
    } else {
      result.set(key, { reference, target, destination: destination?.file ?? null, ambiguous: destination?.ambiguous ?? false, occurrences: 1, error });
    }
  }
  return [...result.values()];
}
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
function parseLinktext(linktext, uri = false) {
  let boundary = -1;
  for (let index = 0; index < linktext.length; index++) {
    if (linktext[index] === "#" && (index === 0 || linktext[index - 1] !== "\\")) {
      boundary = index;
      break;
    }
  }
  const path = boundary < 0 ? linktext : linktext.slice(0, boundary);
  const subpath = boundary < 0 ? "" : linktext.slice(boundary);
  return {
    path: uri ? decodeURIComponent(path) : path.replace(/\\([|#\]])/g, "$1"),
    subpath: uri ? decodeURIComponent(subpath) : subpath.replace(/\\([|#\]])/g, "$1")
  };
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
function relativeVaultPath(source, target) {
  const folder = parentPath(source).split("/").filter(Boolean);
  const result = target.split("/");
  while (folder.length && result.length && folder[0].toLowerCase() === result[0].toLowerCase()) {
    folder.shift();
    result.shift();
  }
  return [...folder.map(() => ".."), ...result].join("/");
}
function createLinkResolver(files) {
  const byPath = /* @__PURE__ */ new Map();
  const byName = /* @__PURE__ */ new Map();
  for (const file of files) {
    const path = file.path.toLowerCase();
    const filename = path.split("/").at(-1);
    byPath.set(path, [...byPath.get(path) ?? [], file]);
    byName.set(filename, [...byName.get(filename) ?? [], file]);
  }
  return (linktext, sourcePath, uri = false) => {
    const target = parseLinktext(linktext, uri);
    if (!target.path) {
      const file = byPath.get(sourcePath.toLowerCase())?.[0];
      return file ? { file, ambiguous: false, candidates: [file] } : null;
    }
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target.path)) {
      return null;
    }
    const folder = parentPath(sourcePath);
    const explicitRelative = /^(?:\.{1,2})[\\/]/.test(target.path);
    const explicitRoot = target.path.startsWith("/");
    const candidates = (path) => {
      const paths2 = [path, path.toLowerCase().endsWith(".md") ? path : `${path}.md`].map((value) => value.toLowerCase());
      return paths2.flatMap((candidate) => byPath.get(candidate) ?? []).filter((file, index, entries) => entries.indexOf(file) === index);
    };
    const asRelative = normalizeVaultPath((folder ? folder + "/" : "") + target.path);
    const asRoot = normalizeVaultPath(target.path);
    if (explicitRelative) {
      const found = asRelative === null ? [] : candidates(asRelative);
      return found.length ? { file: found[0], ambiguous: found.length > 1, candidates: found } : null;
    }
    const paths = explicitRoot || target.path.includes("/") ? [asRoot, asRelative] : [asRelative, asRoot];
    for (const path of paths) {
      const found = path === null ? [] : candidates(path);
      if (found.length) {
        return { file: found[0], ambiguous: found.length > 1, candidates: found };
      }
    }
    if (explicitRoot || target.path.includes("/")) {
      return null;
    }
    const name = target.path.toLowerCase();
    const possible = [...byName.get(name) ?? [], ...byName.get(name + ".md") ?? []];
    const distance = (path) => {
      const source = folder.split("/").filter(Boolean);
      const destination = parentPath(path).split("/").filter(Boolean);
      let common = 0;
      while (common < source.length && common < destination.length && source[common].toLowerCase() === destination[common].toLowerCase()) {
        common++;
      }
      return source.length + destination.length - common * 2;
    };
    possible.sort((left, right) => distance(left.path) - distance(right.path) || left.path.localeCompare(right.path));
    const closest = possible.filter((file) => distance(file.path) === distance(possible[0]?.path ?? ""));
    return possible.length ? { file: possible[0], ambiguous: closest.length > 1, candidates: closest } : null;
  };
}
function resolveLink(files, linktext, sourcePath, uri = false) {
  return createLinkResolver(files)(linktext, sourcePath, uri);
}
function fileLinktext(files, path, sourcePath, omitMdExtension = true, format = "shortest") {
  format = linkTextFormat(format);
  const markdown = omitMdExtension && /\.md$/i.test(path);
  const name = path.split("/").at(-1);
  const target = markdown ? path.slice(0, -3) : path;
  const relative = format === "relative" ? relativeVaultPath(sourcePath, target) : "";
  const candidates = format === "absolute" ? [target, "/" + target] : format === "relative" ? [relative, "./" + relative] : /* @__PURE__ */ new Set([markdown ? name.slice(0, -3) : name, target, path, "/" + target]);
  const resolve = createLinkResolver(files);
  for (const candidate of candidates) {
    const destination = resolve(candidate.replace(/([\\|#\]])/g, "\\$1"), sourcePath);
    if (destination?.file.path === path && !destination.ambiguous) {
      return candidate;
    }
  }
  throw new Error("The file has no unambiguous supported link text: " + path);
}
function linkDestination(files, link, sourcePath) {
  return resolveLink(files, link.link, sourcePath, link.kind === "markdown" || link.kind === "reference");
}
function rewriteResolvers(files, rename) {
  const before = createLinkResolver(files);
  const paths = files.map((file) => rename?.moves ? rename.moves.get(file.path) ?? file.path : rename && !rename.subpaths && file.path === rename.oldPath ? rename.newPath : file.path);
  if (rename?.subpaths) paths.push(rename.newPath);
  return { before, after: createLinkResolver([...new Set(paths)].map((path) => ({ path }))) };
}
var preparedLinkRewrites = /* @__PURE__ */ new WeakMap();
function createLinkRewriteContext(files, change) {
  const originals = files.map((file) => ({ file, path: file.path })), identities = /* @__PURE__ */ new Map();
  const snapshot = Object.freeze(originals.map(({ file, path }) => {
    let value = identities.get(file);
    if (!value) {
      value = Object.freeze({ path });
      identities.set(file, value);
    }
    return value;
  }));
  const moves = change?.moves, subpaths = change?.subpaths;
  const captured = change && Object.freeze({
    oldPath: change.oldPath,
    newPath: change.newPath,
    ...moves ? { moves: new Map(moves) } : {},
    ...subpaths ? { subpaths: Object.freeze([...subpaths]) } : {}
  });
  let retired = false;
  const context = Object.freeze({ assertCurrent() {
    if (retired || files.length !== originals.length || originals.some((entry, at) => files[at] !== entry.file || entry.file.path !== entry.path) || change && (change.oldPath !== captured.oldPath || change.newPath !== captured.newPath || change.moves !== moves || change.subpaths !== subpaths) || moves && (moves.size !== captured.moves.size || [...captured.moves].some(([from, to]) => moves.get(from) !== to)) || subpaths && (subpaths.length !== captured.subpaths.length || subpaths.some((value, at) => value !== captured.subpaths[at]))) {
      retired = true;
      throw new Error("The link rewrite catalog or operation changed during planning. No stale plan may be submitted.");
    }
  } });
  preparedLinkRewrites.set(context, { ...rewriteResolvers(snapshot, captured), origin: files, length: originals.length, change: captured, moves, subpaths, retired: () => retired });
  return context;
}
function preparedRewrite(context, files, change) {
  const value = preparedLinkRewrites.get(context);
  if (!value || value.retired() || value.origin !== files || value.length !== files.length || Boolean(value.change) !== Boolean(change) || value.change?.oldPath !== change?.oldPath || value.change?.newPath !== change?.newPath || value.moves !== change?.moves || value.subpaths !== change?.subpaths) {
    throw new Error("This link rewrite context belongs to a different catalog or operation.");
  }
  return value;
}
function rewriteFileLinks(content, cache, files, sourcePath, oldPath, newPath, context) {
  return rewriteLinks(content, cache, files, sourcePath, sourcePath === oldPath ? newPath : sourcePath, { oldPath, newPath }, context);
}
function rewriteFolderLinks(content, cache, files, sourcePath, moves, context) {
  return rewriteLinks(content, cache, files, sourcePath, moves.get(sourcePath) ?? sourcePath, { oldPath: "", newPath: "", moves }, context);
}
function relocateMarkdownLinks(content, cache, files, sourcePath, destinationPath, context) {
  return rewriteLinks(content, cache, files, sourcePath, destinationPath, void 0, context);
}
function rewriteSectionLinks(content, cache, files, sourcePath, oldPath, newPath, subpaths, destinationPath = sourcePath, context) {
  return rewriteLinks(content, cache, files, sourcePath, destinationPath, { oldPath, newPath, subpaths }, context);
}
function subpathIdentity(value) {
  const subpath = value.replace(/^#/, "");
  return subpath.startsWith("^") ? subpath : subpath.normalize("NFC").trim().toLowerCase().replace(/[*_`]/g, "").replace(/\s+/g, " ");
}
function rewriteLinks(content, cache, files, sourcePath, nextSource, requestedRename, context) {
  if (!cache.links.length && !cache.embeds.length && !cache.frontmatterLinks.length) return content;
  const changingFolder = parentPath(sourcePath).toLowerCase() !== parentPath(nextSource).toLowerCase();
  const prepared = context ? preparedRewrite(context, files, requestedRename) : null;
  const { before, after } = prepared ?? rewriteResolvers(files, requestedRename);
  const rename = prepared ? prepared.change : requestedRename;
  const edits = /* @__PURE__ */ new Map();
  const properties = /* @__PURE__ */ new Map();
  const wiki = (value) => value.replace(/([\\|#\]])/g, "\\$1");
  for (const reference of [...cache.links, ...cache.embeds, ...cache.frontmatterLinks]) {
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(reference.link)) {
      continue;
    }
    const uri = reference.kind === "markdown" || reference.kind === "reference";
    let destination;
    try {
      destination = before(reference.link, sourcePath, uri);
    } catch (error) {
      if (!(error instanceof URIError)) {
        throw error;
      }
      if (changingFolder) {
        throw new Error("Correct invalid URL encoding before moving its content: " + reference.original);
      }
      continue;
    }
    const target = parseLinktext(reference.link, uri);
    if (!destination) {
      if (changingFolder && target.path && !target.path.startsWith("/")) {
        throw new Error("Resolve this unresolved link or give it an explicit vault-root path before moving its content: " + reference.original);
      }
      continue;
    }
    const movedTo = rename?.moves?.get(destination.file.path);
    const retarget = rename && (rename.moves ? movedTo !== void 0 : destination.file.path === rename.oldPath) && (!rename.subpaths || rename.subpaths.some((subpath) => subpathIdentity(subpath) === subpathIdentity(target.subpath)));
    const expected = retarget ? movedTo ?? rename.newPath : destination.file.path;
    const next = after(reference.link, nextSource, uri);
    const movedRelative = uri && sourcePath !== nextSource && target.path && !target.path.startsWith("/");
    const renamedTarget = retarget && target.path;
    if (destination.ambiguous && !movedRelative && !destination.candidates.some((file) => rename?.moves ? rename.moves.has(file.path) : file.path === rename?.oldPath) && next?.ambiguous && destination.candidates.length === next.candidates.length && destination.candidates.every((file) => next.candidates.some((candidate) => candidate.path === file.path))) {
      continue;
    }
    if (!movedRelative && !renamedTarget && next?.file.path === expected && !next.ambiguous) {
      continue;
    }
    if (destination.ambiguous) {
      throw new Error("Use an explicit path for this ambiguous link before moving its content: " + reference.original);
    }
    let rewritten;
    if (uri) {
      let path = target.path.startsWith("/") ? "/" + expected : relativeVaultPath(nextSource, expected);
      if (!path.startsWith("/") && !path.startsWith("../") && !path.startsWith("./")) {
        path = "./" + path;
      }
      rewritten = path.split("/").map((part) => encodeURIComponent(part)).join("/") + (target.subpath ? "#" + encodeURIComponent(target.subpath.slice(1)) : "");
    } else {
      let path = /^(?:\.{1,2})[\\/]/.test(target.path) ? relativeVaultPath(nextSource, expected) : (target.path.startsWith("/") ? "/" : "") + expected;
      if (/^(?:\.{1,2})[\\/]/.test(target.path) && !path.startsWith("../")) {
        path = "./" + path;
      }
      if (/\.md$/i.test(path) && !/\.md$/i.test(target.path)) {
        path = path.slice(0, -3);
      }
      const subpath = target.subpath ? "#" + wiki(target.subpath.slice(1)) : "";
      rewritten = wiki(path) + subpath;
      const resolved2 = after(rewritten, nextSource);
      if (resolved2?.file.path !== expected || resolved2.ambiguous) {
        const absolute = /\.md$/i.test(expected) && !/\.md$/i.test(target.path) ? expected.slice(0, -3) : expected;
        rewritten = "/" + wiki(absolute) + subpath;
      }
    }
    const resolved = after(rewritten, nextSource, uri);
    if (resolved?.file.path !== expected || resolved.ambiguous) {
      throw new Error("A rewritten reference could not be resolved safely: " + reference.original);
    }
    if (reference.kind === "frontmatter") {
      if (!reference.propertyPath?.length) {
        throw new Error("This frontmatter reference has no editable property path.");
      }
      const key = JSON.stringify(reference.propertyPath);
      const entry = properties.get(key) ?? { path: reference.propertyPath, replacements: /* @__PURE__ */ new Map() };
      const from = reference.original.indexOf("[[") + 2;
      let to = reference.original.length - 2;
      for (let index = from; index < to; index++) {
        if (reference.original[index] === "|" && !isEscaped(reference.original, index)) {
          to = index;
          break;
        }
      }
      entry.replacements.set(reference.original, reference.original.slice(0, from) + rewritten + reference.original.slice(to));
      properties.set(key, entry);
    } else {
      const range = reference.targetPosition;
      if (!range) {
        throw new Error("This link has no supported editable source range: " + reference.original);
      }
      const key = `${range.start.offset}:${range.end.offset}`;
      const previous = edits.get(key);
      if (previous && previous.text !== rewritten) {
        throw new Error("Shared link destinations cannot be rewritten consistently.");
      }
      edits.set(key, { from: range.start.offset, to: range.end.offset, text: rewritten });
    }
  }
  let result = replaceSourceRanges(content, [...edits.values()]);
  if (properties.size) {
    result = updateFrontmatter(result, (values) => {
      for (const entry of properties.values()) {
        let parent = values;
        for (const key2 of entry.path.slice(0, -1)) {
          if (!parent || typeof parent !== "object" || !Object.hasOwn(parent, key2)) {
            throw new Error("A linked property changed while planning the content move.");
          }
          parent = Reflect.get(parent, key2);
        }
        const key = entry.path.at(-1);
        if (!parent || typeof parent !== "object" || !Object.hasOwn(parent, key)) {
          throw new Error("A linked property is missing.");
        }
        const value = Reflect.get(parent, key);
        if (typeof value !== "string") {
          throw new Error("A linked property no longer contains text.");
        }
        const ranges = [];
        for (const [original, replacement] of entry.replacements) {
          for (let from = value.indexOf(original); from >= 0; from = value.indexOf(original, from + original.length)) {
            ranges.push({ from, to: from + original.length, text: replacement });
          }
        }
        Reflect.set(parent, key, replaceSourceRanges(value, ranges));
      }
    });
  }
  return result;
}
function replaceSourceRanges(content, edits) {
  let boundary = content.length;
  for (const edit of edits.sort((left, right) => right.from - left.from)) {
    if (edit.from < 0 || edit.to < edit.from || edit.to > boundary) {
      throw new Error("Reference edit ranges overlap or extend beyond their source.");
    }
    content = content.slice(0, edit.from) + edit.text + content.slice(edit.to);
    boundary = edit.from;
  }
  return content;
}
function resolveSubpath(cache, subpath) {
  const value = subpath.replace(/^#/, "");
  if (value.startsWith("^")) {
    const block = cache.blocks[value.slice(1)];
    return block ? { type: "block", start: block.position.start, end: block.position.end } : null;
  }
  const identity = subpathIdentity(value);
  let heading = cache.headings.find((entry) => subpathIdentity(entry.heading) === identity);
  if (!heading && value.includes("#")) {
    if (value.length > 4096) {
      return null;
    }
    const parts = value.split("#").map(subpathIdentity);
    if (parts.length > 6 || parts.some((part) => !part || part.startsWith("^"))) {
      return null;
    }
    let start = 0, limit = cache.headings.length;
    for (const part of parts) {
      let found = -1;
      for (let index = start; index < limit; index++) {
        if (subpathIdentity(cache.headings[index].heading) === part) {
          found = index;
          break;
        }
      }
      if (found < 0) {
        return null;
      }
      heading = cache.headings[found];
      start = found + 1;
      for (let index = start; index < limit; index++) {
        if (cache.headings[index].level <= heading.level) {
          limit = index;
          break;
        }
      }
    }
  }
  return heading ? { type: "heading", start: heading.position.start, end: heading.position.end } : null;
}
export {
  LinkCreationError,
  createLinkResolver,
  createLinkRewriteContext,
  fileLinktext,
  linkDestination,
  linkTextFormat,
  newLinkedNotePath,
  normalizeVaultPath,
  outgoingLinks,
  parentPath,
  parseLinktext,
  relativeVaultPath,
  relocateMarkdownLinks,
  resolveLink,
  resolveSubpath,
  rewriteFileLinks,
  rewriteFolderLinks,
  rewriteSectionLinks,
  subpathIdentity
};
