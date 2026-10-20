import { isMap, isNode, isScalar, parseDocument, stringify } from "yaml";
import { sameValue } from "./markdown";

const refusal = (): Error => new Error("This list edit cannot preserve the other YAML values. Edit the source to control it explicitly.");

function sourceEntry(source: string, name: string) {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(source), closing = /^---[ \t]*(?:\r?\n|$)/gm;
  if (!opening) { throw refusal(); }
  closing.lastIndex = opening[0].length; const end = closing.exec(source);
  if (!end) { throw refusal(); }
  const offset = opening[0].length, doc = parseDocument(source.slice(offset, end.index), { uniqueKeys: true, keepSourceTokens: true });
  if (doc.errors.length || !isMap(doc.contents)) { throw refusal(); }
  const pair = doc.contents.items.find(pair => isScalar(pair.key) && pair.key.value === name);
  if (!pair || !isScalar(pair.key) || !pair.key.range || !isNode(pair.value) || !pair.value.range) { throw refusal(); }
  return { doc, key: pair.key, value: pair.value, offset, headerEnd: end.index, bodyFrom: end.index + end[0].length, flow: doc.contents.flow === true };
}

/** Retain foreign YAML bytes, but keep the body produced by an approved transform. */
export function preserveListPropertySource(updated: string, original: string, name: string): string {
  if (updated === original) { return original; }
  const before = sourceEntry(original, name), after = sourceEntry(updated, name);
  let from: number, to: number, replacement: string;
  if (before.flow) {
    // A block sequence emitted by the ordinary serializer cannot be inserted
    // into an authored flow map. Only this value needs a flow representation.
    const value: unknown = after.doc.toJS({ maxAliasCount: 50 })[name];
    if (value !== null && (!Array.isArray(value) || value.some(entry => typeof entry !== "string"))) { throw refusal(); }
    from = before.offset + before.value.range![0]; to = before.offset + before.value.range![1];
    replacement = stringify(value, { collectionStyle: "flow", lineWidth: 0 }).replace(/\n$/, "").replaceAll("\n", original.includes("\r\n") ? "\r\n" : "\n");
    if (from === to && original[from - 1] === ":") { replacement = " " + replacement; }
  } else {
    const entryRange = (source: string, entry: typeof before): readonly [number, number] => {
      const start = entry.offset + entry.key.range![0], newline = source.indexOf("\n", start);
      const finish = Math.max(newline < 0 ? entry.headerEnd : newline + 1, entry.offset + entry.value.range![2]);
      if (finish <= start || finish > entry.headerEnd) { throw refusal(); }
      return [start, finish];
    };
    [from, to] = entryRange(original, before);
    const [nextFrom, nextTo] = entryRange(updated, after); replacement = updated.slice(nextFrom, nextTo);
  }
  const result = original.slice(0, from) + replacement + original.slice(to, before.bodyFrom) + updated.slice(after.bodyFrom);
  if (!sameValue(sourceEntry(result, name).doc.toJS({ maxAliasCount: 50 }), after.doc.toJS({ maxAliasCount: 50 }))) { throw refusal(); }
  return result;
}
