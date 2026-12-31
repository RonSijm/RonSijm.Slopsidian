import moment from "moment";
import { createBaseRegExp, isBaseRegExp, baseRegExpMatches, baseRegExpReplace } from "./bounded-regexp";
import { createBaseRichValue, isBaseRichValue, baseRichText, escapeBaseHtml } from "./bases-rich-values";
export { isBaseRegExp } from "./bounded-regexp";
export { isBaseRichValue, baseRichText } from "./bases-rich-values";
import { isBaseDuration, parseBaseDuration, createBaseDuration, baseDurationEqual, baseDurationTruthy, baseDurationText, baseDurationMilliseconds, baseDurationUnit, baseDurationClock, addBaseDuration, combineBaseDurations, scaleBaseDuration } from "./bases-duration";
export { isBaseDuration, baseDurationMilliseconds } from "./bases-duration";
export type { BaseDuration } from "./bases-duration";
import { createBaseLinkResolver, baseLinkpath } from "./bases-link-resolver";
import { baseGlobalSignature, baseMethodSignature, type BaseCallSignature, type BaseCallType } from "./bases-call-signatures";
import { baseOwnData, createBaseCollection, readBaseCollection, baseCollectionEntry, deriveBaseList, type BaseCollectionEntry } from "./bases-value-collections";
import { createBaseUrl, createBaseTagList, isBaseTagList, localBaseStringKind, matchesBaseTag, validBaseUrl, type BaseUrl, type BaseTag } from "./bases-special-strings";
export { baseUrlTarget } from "./bases-special-strings";
export type { BaseUrl, BaseTag } from "./bases-special-strings";

export interface BaseFile {
  path: string;
  name: string;
  basename: string;
  extension: string;
  stat: { ctime: number; mtime: number; size: number };
  properties: Record<string, unknown>;
  types?: Record<string, string>;
  tags: string[];
  links: string[];
  metadataError?: string;
  /** Excludes a row only; the complete catalog remains available to file/link resolution. */
  queryEligible?: boolean;
  references?: readonly { link: string; display?: string }[];
  embeds?: readonly { link: string; display?: string }[];
  backlinks?: readonly string[];
}
export interface BaseDate { kind: "base-date"; milliseconds: number }
export interface BaseLink { kind: "base-link"; path: string; display: string }
interface FileValue { kind: "base-file"; file: BaseFile }
interface FormulasValue { kind: "base-formulas" }
const formulaNamespaces = new WeakMap<object, { names(): string[]; get(name: string): unknown }>();
export const isBaseFormulas = (value: unknown): value is FormulasValue => value !== null && typeof value === "object" && formulaNamespaces.has(value);
export type BaseValue = unknown;
type Expression = { type: "literal"; value: unknown } | { type: "name"; name: string }
  | { type: "list"; items: Expression[] } | { type: "member"; object: Expression; key: Expression; computed?: boolean }
  | { type: "call"; callee: Expression; args: Expression[] } | { type: "unary"; op: string; operand: Expression }
  | { type: "binary"; op: string; left: Expression; right: Expression };
export type BaseExpression = Expression;
export interface BaseExpressionRange { readonly from: number; readonly to: number }
interface Token { type: "name" | "value" | "symbol" | "end"; text: string; value?: unknown; offset: number }
export interface EvaluationBudget { remaining: number }

const forbidden = new Set(["__proto__", "prototype", "constructor"]);
const runtimeGlobals = new Set(["globalthis"]);
const collectionCollator = new Intl.Collator(undefined, { usage: "sort", sensitivity: "base", numeric: true });
const precedence: Readonly<Record<string, number>> = { "||": 1, "&&": 2, "==": 3, "!=": 3, ">": 4, "<": 4, ">=": 4, "<=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
const own = (value: object, key: string): unknown => baseOwnData(value, key) ?? null;
const metadataObjects = new WeakSet<object>();
const localNotes = new WeakMap<EvaluationBudget, WeakMap<BaseFile, Record<string, unknown>>>();
const localEvaluators = new WeakMap<EvaluationBudget, WeakMap<BaseFile, WeakMap<ReadonlyMap<string, BaseFile>, WeakMap<ReadonlyMap<string, Expression>, { now: number; observedLink?: (file: BaseFile | null) => void; evaluator: BaseEvaluator }>>>>();
const tagged = (value: unknown, kind: string): boolean => value !== null && typeof value === "object" && !metadataObjects.has(value) && own(value, "kind") === kind;
export const isBaseDate = (value: unknown): value is BaseDate => tagged(value, "base-date");
export const isBaseLink = (value: unknown): value is BaseLink => tagged(value, "base-link");
export const isBaseUrl = (value: unknown): value is BaseUrl => tagged(value, "base-url");
export const isBaseTag = (value: unknown): value is BaseTag => tagged(value, "base-tag");
export const baseStringData = (value: unknown): string | null => typeof value === "string" ? value : isBaseLink(value) ? value.path : isBaseUrl(value) ? value.url : isBaseTag(value) ? value.tag : isBaseRichValue(value) ? value.data : null;
const contextFiles = new WeakSet<FileValue>();
const inferenceFrames = new WeakMap<FileValue, BaseEvaluator>();
const fileValues = new WeakSet<FileValue>();
const fileValue = (file: BaseFile, contextual = false): FileValue => { const value: FileValue = { kind: "base-file", file }; fileValues.add(value); if (contextual) contextFiles.add(value); return value; };
export const baseFileData = (value: unknown): BaseFile | null => value !== null && typeof value === "object" && fileValues.has(value as FileValue) ? (value as FileValue).file : null;
const dateTimes = new WeakMap<BaseDate, boolean>();
const relativeDates = new WeakMap<BaseDate, number>();
const dateValue = (milliseconds: number, time = true): BaseDate => { const value: BaseDate = { kind: "base-date", milliseconds }; dateTimes.set(value, time); return value; };
export const baseDateIncludesTime = (value: BaseDate): boolean => dateTimes.get(value) ?? true;
/** Local inference retains date versus date-time without changing query wire values. */
export const baseDateText = (value: BaseDate): string => relativeDates.has(value) ? moment(value.milliseconds).from(moment(relativeDates.get(value)!)) : moment(value.milliseconds).format(baseDateIncludesTime(value) ? "YYYY-MM-DD[T]HH:mm:ss" : "YYYY-MM-DD");
const linkDisplays = new WeakMap<BaseLink, unknown>();
const linkSources = new WeakMap<BaseLink, string>();
const linkValue = (path: string, display: string, alias: unknown, source = ""): BaseLink => { const value: BaseLink = { kind: "base-link", path, display }; linkDisplays.set(value, alias ?? null); linkSources.set(value, source); return value; };
export const baseLinkDisplay = (value: BaseLink): string | null => { const alias = linkDisplays.get(value); return alias == null ? null : baseValueString(alias); };
/** Local provenance keeps ordinary frontmatter maps with a `kind` key as data during inference. */
export const localBaseValueKind = (value: object): "date" | "duration" | "link" | "file" | "url" | "tag" | "image" | "icon" | "html" | "regexp" | "formulas" | null => isBaseDuration(value) ? "duration" : dateTimes.has(value as BaseDate) ? "date" : linkDisplays.has(value as BaseLink) ? "link" : fileValues.has(value as FileValue) ? "file" : isBaseRichValue(value) ? value.type : isBaseRegExp(value) ? "regexp" : isBaseFormulas(value) ? "formulas" : localBaseStringKind(value);

class BaseEvaluationTypeError extends Error {}

function finite(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) {
    throw new Error("Expected a finite, safely representable number.");
  }
  return value;
}
function string(value: unknown): string {
  if (typeof value !== "string") { throw new BaseEvaluationTypeError("Expected a string."); }
  if (value.length > 65536) { throw new Error("A formula string exceeds 65,536 characters."); }
  return value;
}
function scalarText(value: unknown): string { return value == null ? "" : baseValueString(value); }
function tokens(source: string, validateNumber?: (literal: string) => void): Token[] {
  if (typeof source !== "string" || source.length > 4096) { throw new Error("A formula must be a string of at most 4,096 characters."); }
  const result: Token[] = [];
  let position = 0;
  while (position < source.length) {
    if (/\s/.test(source[position])) { position++; continue; }
    const offset = position;
    const quote = source[position];
    const previous = result.at(-1), regexpPosition = !previous || previous.type === "symbol" && !["}", ")", "]", "."].includes(previous.text);
    if (quote === "/" && regexpPosition) {
      position++; let inClass = false, closed = false;
      const start = position;
      while (position < source.length) {
        const c = source[position++];
        if (/[\r\n\u2028\u2029]/.test(c)) throw new Error("Unclosed regular expression at character " + offset + ".");
        if (c === "\\") { position++; continue; }
        if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) { closed = true; break; }
      }
      if (!closed) throw new Error("Unclosed regular expression at character " + offset + ".");
      const pattern = source.slice(start, position - 1), flags = /^[a-z]*/i.exec(source.slice(position))![0]; position += flags.length;
      result.push({ type: "value", text: source.slice(offset, position), value: createBaseRegExp(pattern, flags), offset });
    } else if (quote === "'" || quote === '"') {
      position++;
      let value = "";
      while (position < source.length && source[position] !== quote) {
        let character = source[position++];
        if (character === "\\") {
          character = source[position++];
          const escapes: Record<string, string> = { n: "\n", r: "\r", t: "\t", "\\": "\\", '"': '"', "/": "/", b: "\b", f: "\f", ...(quote === "'" ? { "'": "'" } : {}) };
          if (character === "u" && /^[a-f\d]{4}$/i.test(source.slice(position, position + 4))) { value += String.fromCharCode(parseInt(source.slice(position, position + 4), 16)); position += 4; continue; }
          if (!Object.hasOwn(escapes, character)) { throw new Error("Unsupported string escape at character " + position + "."); }
          character = escapes[character];
        } else if (character.charCodeAt(0) < 32) { throw new Error("Unescaped control character in a formula string."); }
        value += character;
      }
      if (source[position++] !== quote) { throw new Error("Unclosed string at character " + offset + "."); }
      result.push({ type: "value", text: source.slice(offset, position), value, offset });
    } else {
      const number = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(position));
      const name = /^[$_A-Za-z\u00a1-\u167f\u1681-\u1fff\u200b-\u2027\u202a-\u202e\u2030-\u205e\u2060-\u2fff\u3001-\ud7ff\ue000-\ufefe\uff00-\uffff\u{10000}-\u{10ffff}][$_A-Za-z0-9\u00a1-\ud7ff\ue000-\uffff\u{10000}-\u{10ffff}]*/u.exec(source.slice(position));
      const operator = /^(?:&&|\|\||==|!=|<=|>=|[+\-*/%<>()\[\].,!])/.exec(source.slice(position));
      if (number) { validateNumber?.(number[0]); position += number[0].length; result.push({ type: "value", text: number[0], value: finite(Number(number[0])), offset }); }
      else if (name) {
        position += name[0].length;
        if (forbidden.has(name[0].toLowerCase()) || runtimeGlobals.has(name[0].toLowerCase())) { throw new Error("This identifier is unavailable in Bases: " + name[0]); }
        result.push(["true", "false", "null"].includes(name[0]) ? { type: "value", text: name[0], value: name[0] === "null" ? null : name[0] === "true", offset } : { type: "name", text: name[0], offset });
      } else if (operator) { position += operator[0].length; result.push({ type: "symbol", text: operator[0], offset }); }
      else { throw new Error("Unsupported formula syntax at character " + offset + ": " + source.slice(offset, offset + 12)); }
    }
    if (result.length > 1024) { throw new Error("A formula exceeds 1,024 tokens."); }
  }
  result.push({ type: "end", text: "", offset: position });
  return result;
}

export function parseBaseExpression(source: string, validateNumber?: (literal: string) => void, ranges?: WeakMap<object, BaseExpressionRange>): Expression {
  const input = tokens(source, validateNumber);
  let index = 0;
  const peek = (): Token => input[index];
  const consume = (symbol: string): void => { if (peek().text !== symbol) { throw new Error(`Expected ${symbol} at character ${peek().offset}.`); } index++; };
  const record = <T extends Expression>(node: T, from: number, to = input[index - 1].offset + input[index - 1].text.length): T => { ranges?.set(node, { from, to }); return node; };
  if (peek().type === "end") { return { type: "literal", value: null }; }
  function expression(minimum = 0, depth = 0): Expression {
    if (depth > 48) { throw new Error("Formula nesting exceeds 48 levels."); }
    const token = input[index++];
    let left: Expression;
    let grouped = false;
    if (token.type === "value") { left = record({ type: "literal", value: token.value }, token.offset); }
    else if (token.type === "name") { left = record({ type: "name", name: token.text }, token.offset); }
    else if (["!", "-"].includes(token.text)) { left = { type: "unary", op: token.text, operand: expression(7, depth + 1) }; }
    else if (token.text === "(") { left = expression(0, depth + 1); consume(")"); grouped = true; }
    else if (token.text === "[") {
      const items: Expression[] = [];
      if (peek().text !== "]") { do { if (items.length) { consume(","); } items.push(expression(0, depth + 1)); if (items.length > 128) { throw new Error("Formula lists have at most 128 literal elements."); } } while (peek().text === ","); }
      consume("]"); left = { type: "list", items };
    } else { throw new Error("Expected a value at character " + token.offset + "."); }
    record(left, token.offset);
    while (true) {
      const next = peek().text;
      if (next === ".") {
        index++;
        const key = input[index++];
        if (key.type !== "name") { throw new Error("Expected a property name after the dot."); }
        left = { type: "member", object: left, key: record({ type: "literal", value: key.text }, key.offset) }; grouped = false;
      } else if (next === "[") { index++; const key = expression(0, depth + 1); consume("]"); left = { type: "member", object: left, key, computed: true }; grouped = false; }
      else if (next === "(") {
        if (grouped || left.type !== "name" && (left.type !== "member" || left.computed)) { throw new Error("Only named Bases functions and dot methods can be called."); }
        index++;
        const args: Expression[] = [];
        if (peek().text !== ")") { do { if (args.length) { consume(","); } args.push(expression(0, depth + 1)); if (args.length > 32) { throw new Error("Functions have at most 32 arguments."); } } while (peek().text === ","); }
        consume(")"); left = { type: "call", callee: left, args }; grouped = false;
      } else {
        const rank = precedence[next];
        if (rank === undefined || rank < minimum) { break; }
        index++;
        left = { type: "binary", op: next, left, right: expression(rank + 1, depth + 1) }; grouped = false;
      }
      record(left, token.offset);
    }
    return left;
  }
  const result = expression();
  if (peek().type !== "end") { throw new Error("Unexpected formula syntax at character " + peek().offset + "."); }
  return result;
}

/** Authoring ranges are recorded separately; evaluator ASTs and Value identity remain unchanged. */
export function parseBaseExpressionSource(source: string): { expression: BaseExpression; ranges: WeakMap<object, BaseExpressionRange> } {
  const ranges = new WeakMap<object, BaseExpressionRange>(); return { expression: parseBaseExpression(source, undefined, ranges), ranges };
}

export interface BaseComparisonOptions {
  now?: number;
  spend?: (amount: number) => void;
  resolve?: (value: BaseLink) => BaseFile | null;
}
interface ComparisonState extends BaseComparisonOptions { remaining: number }
const isFileValue = (value: unknown): value is FileValue => tagged(value, "base-file");
const isRecordValue = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value) && !isBaseDate(value) && !isBaseDuration(value) && !isBaseLink(value) && !isBaseUrl(value) && !isBaseTag(value) && !isFileValue(value) && !isBaseRichValue(value) && !isBaseRegExp(value) && !isBaseFormulas(value);
function valueStep(state: ComparisonState, depth: number): void {
  state.spend?.(1);
  if (--state.remaining < 0 || depth > 32) { throw new Error("A value is nested too deeply or exceeds the comparison budget."); }
}
function strictEqual(left: unknown, right: unknown, depth: number, state: ComparisonState): boolean {
  valueStep(state, depth);
  if (left === right || left == null && right == null) return true;
  if (isBaseFormulas(left) || isBaseFormulas(right)) return false;
  if (isBaseRegExp(left) || isBaseRegExp(right)) return false;
  if (isBaseRichValue(left) || isBaseRichValue(right)) return isBaseRichValue(left) && isBaseRichValue(right) && left.type === right.type && left.data === right.data;
  if (isBaseDuration(left) || isBaseDuration(right)) return isBaseDuration(left) && isBaseDuration(right) && baseDurationEqual(left, right);
  if (isBaseUrl(left) || isBaseUrl(right)) return isBaseUrl(left) && isBaseUrl(right) && left.url === right.url && strictEqual(left.display, right.display, depth + 1, state);
  if (isBaseTag(left) || isBaseTag(right)) return isBaseTag(left) && isBaseTag(right) && left.tag === right.tag;
  if (isBaseDate(left) || isBaseDate(right)) return isBaseDate(left) && isBaseDate(right) && left.milliseconds === right.milliseconds && (dateTimes.get(left) ?? true) === (dateTimes.get(right) ?? true);
  if (isBaseLink(left) || isBaseLink(right)) return isBaseLink(left) && isBaseLink(right) && left.path === right.path && (linkSources.get(left) ?? "") === (linkSources.get(right) ?? "") && strictEqual(linkDisplays.has(left) ? linkDisplays.get(left) : left.display, linkDisplays.has(right) ? linkDisplays.get(right) : right.display, depth + 1, state);
  if (isFileValue(left) || isFileValue(right)) return isFileValue(left) && isFileValue(right) && contextFiles.has(left) === contextFiles.has(right) && left.file === right.file;
  if (Array.isArray(left) || Array.isArray(right)) return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((value, index) => value === baseOwnData(right, String(index)) || strictEqual(readBaseCollection(left, index), readBaseCollection(right, index), depth + 1, state));
  if (isRecordValue(left) && isRecordValue(right)) {
    const keys = Object.keys(left);
    return keys.length === Object.keys(right).length && keys.every(key => Object.hasOwn(right, key) && strictEqual(readBaseCollection(left, key), readBaseCollection(right, key), depth + 1, state));
  }
  return false;
}
const scalarData = (value: unknown): string | number | boolean | null => baseStringData(value) ?? (typeof value === "number" || typeof value === "boolean" ? value : null);
function parsedComparisonDate(value: unknown): BaseDate | null {
  const data = scalarData(value);
  return typeof data === "string" ? parsedNativeDate(data) : null;
}
function parsedNativeDate(value: string, compact = false): BaseDate | null {
  let date: Date, time: boolean;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) { date = new Date(value + "T00:00:00"); time = false; }
  else if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(?:\.\d{1,9})?)?(Z|[+-]\d{2}(:?\d{2})?)?$/.test(value)) { date = new Date(value); time = true; }
  else if (compact && /^(?:\d{8}|\d{12})$/.test(value)) { time = value.length === 12; date = new Date(Number(value.slice(0, 4)), Number(value.slice(4, 6)) - 1, Number(value.slice(6, 8)), time ? Number(value.slice(8, 10)) : 0, time ? Number(value.slice(10, 12)) : 0); }
  else return null;
  if (!Number.isFinite(date.getTime())) throw new Error("This date cannot be represented by a finite timestamp.");
  return dateValue(date.getTime(), time);
}
function comparisonLink(text: string): BaseLink | null {
  if (!text.startsWith("[[") || !text.endsWith("]]")) return null;
  const body = text.slice(2, -2), at = body.lastIndexOf("|"), path = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
  return linkValue(path, alias ?? path, alias);
}
function looseEqual(left: unknown, right: unknown, depth: number, state: ComparisonState): boolean {
  if (strictEqual(left, right, depth, state)) return true;
  if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((value, index) => value === baseOwnData(right, String(index)) || looseEqual(readBaseCollection(left, index), readBaseCollection(right, index), depth + 1, state));
  if (Array.isArray(left)) return left.length === 1 && looseEqual(readBaseCollection(left, 0), right, depth + 1, state);
  if (Array.isArray(right)) return right.length === 1 && looseEqual(left, readBaseCollection(right, 0), depth + 1, state);
  if (isBaseDuration(left) || isBaseDuration(right)) {
    const duration = isBaseDuration(left) ? left : right as import("./bases-duration").BaseDuration, other = duration === left ? right : left;
    const now = state.now ?? baseDurationClock(duration), data = baseStringData(other), value = isBaseDuration(other) ? other : data !== null ? parseBaseDuration(data, now) : null;
    return value !== null && baseDurationMilliseconds(duration, now) === baseDurationMilliseconds(value, now);
  }
  if (isBaseDate(left) || isBaseDate(right)) {
    const a = isBaseDate(left) ? left : parsedComparisonDate(left), b = isBaseDate(right) ? right : parsedComparisonDate(right);
    return Boolean(a && b && ((dateTimes.get(a) ?? true) && (dateTimes.get(b) ?? true) ? a.milliseconds === b.milliseconds : moment(a.milliseconds).startOf("day").valueOf() === moment(b.milliseconds).startOf("day").valueOf()));
  }
  if (isFileValue(left) || isFileValue(right)) {
    const file = isFileValue(left) ? left.file : (right as FileValue).file, other = isFileValue(left) ? right : left;
    return isBaseLink(other) ? state.resolve?.(other) === file : baseStringData(other) === file.path;
  }
  if (isBaseLink(left) || isBaseLink(right)) {
    const a = isBaseLink(left) ? left : typeof left === "string" ? comparisonLink(left) : null;
    const b = isBaseLink(right) ? right : typeof right === "string" ? comparisonLink(right) : null;
    if (a && b) {
      const ar = state.resolve?.(a), br = state.resolve?.(b), same = ar && br ? ar === br : a.path === b.path;
      if (same || isBaseLink(left) && isBaseLink(right)) return same;
    }
  }
  const a = scalarData(left), b = scalarData(right);
  // Only the native scalar family coerces. Null, dates, maps and arbitrary objects never reach JS conversion.
  return a !== null && b !== null && a == b;
}
/** Native strict equality is structural for lists/maps and retains date precision/link provenance. */
export function baseEqual(left: unknown, right: unknown, depth = 0): boolean { return strictEqual(left, right, depth, { remaining: 65536 }); }
/** Native filter equality also coerces scalar values and unwraps singleton lists. */
export function baseLooseEqual(left: unknown, right: unknown, options: BaseComparisonOptions = {}): boolean { return looseEqual(left, right, 0, { ...options, remaining: 65536 }); }
export function baseTruthy(value: unknown): boolean {
  if (value == null) return false;
  if (isBaseFormulas(value)) return true;
  if (isBaseDuration(value)) return baseDurationTruthy(value);
  if (isBaseRegExp(value)) return true;
  if (isBaseRichValue(value)) return value.data.length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (isBaseDate(value) || isBaseLink(value) || isFileValue(value)) return true;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return Boolean(value);
}
/** Value.toString is independent of the shorter, user-facing cell label. */
export function baseValueString(value: unknown, depth = 0, state: ComparisonState = { remaining: 65536 }): string {
  valueStep(state, depth);
  if (value == null) return "null";
  if (isBaseFormulas(value)) return string("Formulas" + JSON.stringify(formulaNamespaces.get(value)!.names()));
  if (isBaseRegExp(value)) return "/" + value.source + "/" + value.flags;
  if (isBaseRichValue(value)) return string(baseRichText(value));
  if (isBaseDuration(value)) return baseDurationText(value);
  if (isBaseUrl(value)) return string(value.url);
  if (isBaseTag(value)) return string(value.tag);
  if (isBaseDate(value)) return baseDateText(value);
  if (isBaseLink(value)) { const alias = linkDisplays.get(value); return string("[[" + value.path + (alias == null ? "" : "|" + baseValueString(alias, depth + 1, state)) + "]]"); }
  if (isFileValue(value)) return string(value.file.path);
  if (Array.isArray(value)) return string(Array.from({ length: value.length }, (_, index) => { const item = baseOwnData(value, String(index)); return baseValueString(typeof item === "string" || typeof item === "number" || typeof item === "boolean" ? item : readBaseCollection(value, index), depth + 1, state); }).join(", "));
  if (typeof value === "object") return string(JSON.stringify(Object.fromEntries(Object.keys(value).map(key => [key, baseValueString(readBaseCollection(value, key), depth + 1, state)]))));
  if (typeof value === "number") finite(value);
  return string(String(value));
}
export function compareBaseValues(left: unknown, right: unknown): number {
  if (left == null) { return right == null ? 0 : 1; }
  if (right == null) { return -1; }
  if (isBaseDate(left) && isBaseDate(right)) { return left.milliseconds - right.milliseconds; }
  if (typeof left === "number" && typeof right === "number") { return finite(left) - finite(right); }
  if (typeof left === "boolean" && typeof right === "boolean") { return Number(left) - Number(right); }
  if (isBaseUrl(left) || isBaseUrl(right) || isBaseTag(left) || isBaseTag(right) || isBaseRichValue(left) || isBaseRichValue(right)) return (baseStringData(left) ?? baseValueString(left)).localeCompare(baseStringData(right) ?? baseValueString(right), "en", { numeric: true });
  return baseDisplay(left).localeCompare(baseDisplay(right), "en", { numeric: true });
}
export function baseDisplay(value: unknown, depth = 0): string {
  if (depth > 8) { return "Structured value"; }
  if (value == null) { return ""; }
  if (isBaseRegExp(value) || isBaseRichValue(value) || isBaseFormulas(value)) return baseValueString(value).slice(0, 2000);
  if (isBaseUrl(value)) { return (value.display == null ? value.url : baseValueString(value.display)).slice(0, 2000); }
  if (isBaseTag(value)) { return value.tag.slice(0, 2000); }
  if (isBaseDuration(value)) { return baseDurationText(value).slice(0, 2000); }
  if (Array.isArray(value)) { return Array.from({ length: Math.min(128, value.length) }, (_, index) => baseDisplay(readBaseCollection(value, index), depth + 1)).join(", ").slice(0, 2000); }
  if (isBaseDate(value)) { return relativeDates.has(value) ? baseDateText(value) : moment(value.milliseconds).format("YYYY-MM-DD HH:mm:ss"); }
  if (isBaseLink(value)) { return String(value.display).slice(0, 2000); }
  if (isFileValue(value)) return value.file.extension === "md" ? value.file.basename : value.file.name;
  if (typeof value === "object") { return "Structured value"; }
  if (typeof value === "number") { finite(value); }
  return String(value).slice(0, 2000);
}
const linkResolvers = new WeakMap<ReadonlyMap<string, BaseFile>, ReturnType<typeof createBaseLinkResolver<BaseFile>>>();
const insensitiveKey = (object: object, key: string): string => Object.hasOwn(object, key) ? key : Object.keys(object).find(candidate => candidate.toLowerCase() === key.toLowerCase()) ?? key;

/** Native sorting coerces unread JSON entries before their Value wrappers exist. */
function rawCollectionSortText(value: object, depth: number, state: ComparisonState): string {
  valueStep(state, depth);
  // Emulate ordinary JSON coercion; never call a metadata-owned method or getter.
  if (Object.hasOwn(value, "toString") || Object.hasOwn(value, Symbol.toPrimitive)) throw new Error("A raw metadata value cannot be converted to sort text.");
  if (Array.isArray(value)) {
    if (Object.hasOwn(value, "join")) throw new Error("A raw metadata array cannot override its sort conversion.");
    return string(Array.from({ length: value.length }, (_, index) => {
      const item = baseOwnData(value, String(index));
      return item == null ? "" : typeof item === "object" ? rawCollectionSortText(item, depth + 1, state) : typeof item === "function" ? (() => { throw new Error("Functions are unavailable in raw metadata sort values."); })() : String(item);
    }).join(","));
  }
  if (value instanceof Date) return Date.prototype.toString.call(value);
  if (Object.getPrototypeOf(value) === null) throw new Error("A raw metadata value cannot be converted to sort text.");
  return "[object Object]";
}

export class BaseEvaluator {
  private readonly cache = new Map<string, unknown>();
  private readonly visiting = new Set<string>();
  private summaryValues: readonly unknown[] | null = null;
  private readonly bindings: ReadonlyMap<string, unknown>[] = [];
  private readonly metadataVisited = new WeakSet<object>();
  private readonly notes = new WeakMap<BaseFile, Record<string, unknown>>();
  private readonly namespace: FormulasValue = { kind: "base-formulas" };
  private contextEvaluator: BaseEvaluator | null = null;
  private inferenceFile: BaseFile | null = null;
  private observedPrototypes: (() => void) | null = null;
  constructor(readonly file: BaseFile, private readonly context: BaseFile, private readonly formulas: ReadonlyMap<string, Expression>, private readonly files: ReadonlyMap<string, BaseFile>, private readonly budget: EvaluationBudget, private readonly now: number, private readonly observedLink?: (file: BaseFile | null) => void, private readonly hasContext = true) {
    formulaNamespaces.set(this.namespace, { names: () => [...this.formulas.keys()], get: name => this.formula(name) });
  }
  /** Native DY frame: real File, registry prototypes for Note/bare/This names. */
  static inferredDefaults(file: BaseFile, types: readonly { readonly name: string; readonly type: string }[], formulas: ReadonlyMap<string, Expression>, files: ReadonlyMap<string, BaseFile>, budget: EvaluationBudget, now: number, observedLink?: (file: BaseFile | null) => void, observedPrototypes?: () => void): BaseEvaluator {
    finite(now);
    const properties: Record<string, unknown> = Object.create(null);
    const prototype = { ...file, properties, types: {} };
    const frame = new BaseEvaluator(prototype, prototype, formulas, files, budget, now, observedLink);
    frame.inferenceFile = file;
    frame.observedPrototypes = observedPrototypes ?? null;
    for (const info of types) {
      frame.spend(1);
      properties[info.name] = ["text", "file", "folder"].includes(info.type) ? "" : info.type === "number" ? 0 : info.type === "checkbox" ? true
        : info.type === "date" || info.type === "datetime" ? dateValue(now, info.type === "datetime")
        : info.type === "tags" ? createBaseTagList([""])
        : ["aliases", "multitext"].includes(info.type) ? createBaseCollection([""], (_key, value) => value, amount => frame.spend(amount)) : null;
    }
    // Canonical prototype Dates/Tags are interpreter values, not metadata maps.
    const note = createBaseCollection(properties, (_key, value) => value, amount => frame.spend(amount)) as Record<string, unknown>;
    metadataObjects.add(note); frame.notes.set(prototype, note);
    return frame;
  }
  /** Only ordinary native evaluation failures become null; limits remain errors. */
  evaluateDefault(ast: Expression): unknown {
    if (!this.inferenceFile) throw new Error("Default evaluation needs an inferred-default frame.");
    try { return this.evaluate(ast); }
    catch (error) { if (error instanceof BaseEvaluationTypeError && this.budget.remaining >= 0) return null; throw error; }
  }
  private identifier(name: string): unknown {
    const kind = name.toLowerCase();
    if (kind === "file") { if (this.inferenceFile) this.observedLink?.(this.inferenceFile); return fileValue(this.inferenceFile ?? this.file); }
    if (kind === "note") { this.observedPrototypes?.(); return this.note(this.file); }
    if (kind === "this") {
      if (this.inferenceFile) { const value = fileValue(this.inferenceFile, true); inferenceFrames.set(value, this); return value; }
      return this.hasContext ? fileValue(this.context, true) : null;
    }
    if (kind === "formula") return this.namespace;
    this.observedPrototypes?.(); return this.noteProperty(this.file, name);
  }
  private formula(requested: string): unknown {
    const name = this.formulas.has(requested) ? requested : [...this.formulas.keys()].find(key => key.toLowerCase() === requested.toLowerCase()) ?? requested;
    if (this.cache.has(name)) return this.cache.get(name);
    if (this.visiting.has(name)) throw new Error("Circular formula reference: " + name);
    const formula = this.formulas.get(name); if (!formula) throw new Error("Unknown formula: " + requested);
    this.visiting.add(name);
    const value = this.evaluate(formula); this.cache.set(name, value); this.visiting.delete(name); return value;
  }
  private contextFormulas(file: BaseFile): FormulasValue {
    if (!this.contextEvaluator) {
      let contexts = localEvaluators.get(this.budget); if (!contexts) { contexts = new WeakMap(); localEvaluators.set(this.budget, contexts); }
      let catalogs = contexts.get(file); if (!catalogs) { catalogs = new WeakMap(); contexts.set(file, catalogs); }
      let definitions = catalogs.get(this.files); if (!definitions) { definitions = new WeakMap(); catalogs.set(this.files, definitions); }
      const existing = definitions.get(this.formulas);
      this.contextEvaluator = existing?.now === this.now && existing.observedLink === this.observedLink ? existing.evaluator : new BaseEvaluator(file, file, this.formulas, this.files, this.budget, this.now, this.observedLink, false);
      definitions.set(this.formulas, { now: this.now, observedLink: this.observedLink, evaluator: this.contextEvaluator });
    }
    return this.contextEvaluator.namespace;
  }

  evaluateSummary(ast: Expression, values: readonly unknown[]): unknown {
    if (values.length > 10000) { throw new Error("A summary supports at most 10,000 values."); }
    this.summaryValues = this.derivedList(this.listEntries(values as unknown[]));
    try { return this.evaluate(ast); }
    finally { this.summaryValues = null; this.bindings.length = 0; }
  }

  private spend(amount: number): void {
    this.budget.remaining -= amount;
    if (this.budget.remaining < 0) { throw new Error("Bases query exceeded its evaluation budget."); }
  }

  private list(value: unknown[]): void {
    const limit = this.summaryValues === null ? 1024 : 10000;
    if (value.length > limit) { throw new Error(`Formula lists exceed ${limit.toLocaleString("en")} elements.`); }
    this.spend(value.length);
  }
  private resolveLink(value: BaseLink, root = false, raw = false, comparison = false): BaseFile | null {
    let resolver = linkResolvers.get(this.files);
    if (!resolver) { this.spend(this.files.size); resolver = createBaseLinkResolver([...this.files.values()]); linkResolvers.set(this.files, resolver); }
    this.spend(1);
    const result = resolver(raw ? value.path : baseLinkpath(value.path), root ? "" : linkSources.get(value) ?? "", work => this.spend(work));
    // Keep the accepted stricter comparison guard; native file functions select
    // the first ranked destination, while ambiguous equality remains unproved.
    const file = comparison && result.length > 1 ? null : result[0] ?? null;
    this.observedLink?.(file); return file;
  }
  valuesEqual(left: unknown, right: unknown): boolean { return baseLooseEqual(left, right, { now: this.now, spend: amount => this.spend(amount), resolve: value => this.resolveLink(value, false, false, true) }); }
  private metadata(value: unknown): void {
    const pending = [value];
    while (pending.length) {
      this.spend(1);
      const current = pending.pop();
      if (!current || typeof current !== "object" || this.metadataVisited.has(current)) continue;
      metadataObjects.add(current); this.metadataVisited.add(current);
      for (const key of Object.keys(current)) pending.push(baseOwnData(current, key));
    }
  }

  property(key: string): unknown {
    const property = /^(file|note|formula)\.(.+)$/.exec(key);
    const ast = parseBaseExpression((property?.[1] ?? "note") + "[" + JSON.stringify(property?.[2] ?? key) + "]");
    return this.evaluate(ast);
  }
  private note(file: BaseFile, contextual = false): Record<string, unknown> {
    if (file.metadataError) { throw new Error("This note's metadata is unavailable: " + file.metadataError); }
    let notes = this.notes;
    if (contextual) { let shared = localNotes.get(this.budget); if (!shared) { shared = new WeakMap(); localNotes.set(this.budget, shared); } notes = shared; }
    const cached = notes.get(file); if (cached) return cached;
    metadataObjects.add(file.properties);
    const note = createBaseCollection(file.properties, (key, value) => {
      const type = file.types?.[key.toLowerCase()];
      if (value != null && ["date", "datetime"].includes(type ?? "")) return this.date(string(value));
      this.metadata(value); return this.collectionValue(value, file, key);
    }, amount => this.spend(amount)) as Record<string, unknown>;
    metadataObjects.add(note); notes.set(file, note); return note;
  }
  private noteProperty(file: BaseFile, key: string, contextual = false): unknown {
    const note = this.note(file, contextual); return readBaseCollection(note, insensitiveKey(note, key));
  }
  private collectionValue(value: unknown, frontmatter?: BaseFile, key?: string): unknown {
    if (value == null || typeof value === "function") return null;
    if (frontmatter && key?.toLowerCase() === "tags") {
      const tags = typeof value === "string" ? [value] : Array.isArray(value) && value.filter(item => item != null).every(item => typeof item === "string") ? value : null;
      if (tags) { this.list(tags); return createBaseTagList(tags.map(item => string(item))); }
    }
    if (typeof value === "number") return finite(value);
    if (value instanceof Date) return dateValue(finite(Date.prototype.getTime.call(value)));
    if (frontmatter && typeof value === "string") {
      if (value.startsWith("[[") && value.endsWith("]]")) {
        const body = value.slice(2, -2), at = body.lastIndexOf("|"), path = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
        return linkValue(path, alias ?? path.replace(/\.md$/i, ""), alias, frontmatter.path);
      }
      if (validBaseUrl(value, true)) return createBaseUrl(string(value));
      if (/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?$/.test(value)) return this.date(value);
    }
    if (Array.isArray(value) || typeof value === "object") {
      const result = createBaseCollection(value as unknown[] | Record<string, unknown>, (key, item) => this.collectionValue(item, frontmatter, key), amount => this.spend(amount));
      metadataObjects.add(result); return result;
    }
    return value;
  }
  private derivedList(entries: BaseCollectionEntry[]): unknown[] {
    this.spend(entries.length); return deriveBaseList(entries, (_key, item) => this.collectionValue(item));
  }
  private listEntries(value: unknown[]): BaseCollectionEntry[] {
    return Array.from({ length: value.length }, (_, index) => baseCollectionEntry(value, index));
  }
  private date(value: string): BaseDate {
    const parsed = parsedNativeDate(value);
    if (!parsed) throw new BaseEvaluationTypeError("Invalid date: " + value);
    return parsed;
  }
  private member(object: unknown, key: unknown, computed = false): unknown {
    if (object == null || key == null) { return null; }
    if (computed && (Array.isArray(object) || baseStringData(object) !== null)) {
      if (typeof key !== "number") { throw new BaseEvaluationTypeError("A list or string index must be a number."); }
      finite(key);
      return Array.isArray(object) ? readBaseCollection(object, key < 0 ? object.length + key : key) : this.callString(object).charAt(key);
    }
    if (computed && typeof key !== "string") { throw new BaseEvaluationTypeError("An object property key must be a string."); }
    if (typeof key !== "string" && typeof key !== "number") { throw new BaseEvaluationTypeError("A property key must be a string or number."); }
    const name = String(key);
    if (forbidden.has(name.toLowerCase())) { throw new Error("This property is unavailable in Bases: " + name); }
    if (object === this.file.properties) { return this.noteProperty(this.file, name); }
    if (object === this.context.properties) { return this.noteProperty(this.context, name); }
    if (isBaseFormulas(object)) return formulaNamespaces.get(object)!.get(name);
    if (tagged(object, "base-file")) {
      const file = (object as FileValue).file;
      const inference = inferenceFrames.get(object as FileValue);
      if (inference) return inference.identifier(name);
      if (contextFiles.has(object as FileValue)) {
        const field = name.toLowerCase();
        if (field === "file") return fileValue(file);
        if (field === "note") return this.note(file, true);
        if (field === "this") return null;
        if (field === "formula") return this.contextFormulas(file);
        return this.noteProperty(file, name, true);
      }
      const field = name.toLowerCase();
      if (field === "file") { return object; }
      if (field === "note" || field === "properties") { return this.note(file); }
      if (field === "ext") { return file.extension; }
      if (field === "name") { return file.extension === "md" ? file.basename : file.name; }
      if (field === "fullname") { return file.name; }
      if (["basename", "path"].includes(field)) { return own(file, field); }
      if (field === "folder") { return file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "/"; }
      if (field === "size") { return finite(file.stat.size); }
      if (field === "ctime" || field === "mtime") { return file.stat[field] > 0 ? dateValue(file.stat[field]) : null; }
      if (field === "tags") { this.list(file.tags); return createBaseTagList(file.tags.map(tag => string(tag))); }
      if (field === "links" || field === "embeds") {
        const refs: readonly { link: string; display?: string }[] = field === "embeds" ? file.embeds ?? [] : file.references ?? file.links.map(link => ({ link }));
        this.spend(refs.length);
        return refs.map(ref => linkValue(ref.link, ref.display ?? ref.link.replace(/\.md$/i, ""), ref.display ?? null, file.path));
      }
      if (field === "backlinks") {
        const paths = file.backlinks ?? [...this.files.values()].filter(source => source.links.includes(file.path)).map(source => source.path);
        this.spend(paths.length); return paths.map(path => linkValue(path, path.replace(/\.md$/i, ""), path.replace(/\.md$/i, "")));
      }
      throw new BaseEvaluationTypeError("Unknown file property: " + name);
    }
    if (isBaseDate(object)) {
      const date = moment(object.milliseconds);
      const fields: Record<string, number> = { year: date.year(), month: date.month() + 1, day: date.date(), hour: date.hour(), minute: date.minute(), second: date.second(), millisecond: date.millisecond(), timestamp: date.valueOf() };
      if (Object.hasOwn(fields, name.toLowerCase())) { return fields[name.toLowerCase()]; }
      throw new BaseEvaluationTypeError("Unknown date property: " + name);
    }
    if (isBaseDuration(object)) {
      const field = name.toLowerCase();
      if (["years", "months", "weeks", "days", "hours", "minutes", "seconds", "milliseconds"].includes(field)) return baseDurationUnit(object, field, this.now);
      throw new BaseEvaluationTypeError("Unknown duration property: " + name);
    }
    if ((Array.isArray(object) || baseStringData(object) !== null) && name.toLowerCase() === "length") { return Array.isArray(object) ? object.length : this.callString(object).length; }
    if (isRecordValue(object)) { return readBaseCollection(object, insensitiveKey(object, name)); }
    throw new BaseEvaluationTypeError("Unknown value property: " + name);
  }
  evaluate(ast: Expression, depth = 0): unknown {
    if (--this.budget.remaining < 0 || depth > 96) { throw new Error("Bases query exceeded its evaluation budget."); }
    const run = (value: Expression): unknown => this.evaluate(value, depth + 1);
    switch (ast.type) {
      case "literal": return ast.value;
      case "list": return ast.items.map(run);
      case "name":
        for (let index = this.bindings.length - 1; index >= 0; index--) {
          if (this.bindings[index].has(ast.name)) { return this.bindings[index].get(ast.name); }
        }
        if (this.summaryValues !== null) { return ast.name.toLowerCase() === "values" ? this.summaryValues : null; }
        return this.identifier(ast.name);
      case "member": { const object = run(ast.object); return object == null ? null : this.member(object, run(ast.key), ast.computed); }
      case "unary": { const value = run(ast.operand); return value == null ? null : ast.op === "!" ? !baseTruthy(value) : ast.op === "-" ? -finite(value) : finite(value); }
      case "binary": {
        const left = run(ast.left);
        if (ast.op === "&&") { return baseTruthy(left) && baseTruthy(run(ast.right)); }
        if (ast.op === "||") { return baseTruthy(left) || baseTruthy(run(ast.right)); }
        const right = run(ast.right);
        if (ast.op === "==") { return this.valuesEqual(left, right); }
        if (ast.op === "!=") { return !this.valuesEqual(left, right); }
        if ([">", ">=", "<", "<="].includes(ast.op)) {
          if (left == null || right == null) return null;
          const rightValue = isBaseDate(left) ? parsedComparisonDate(right) ?? right : isBaseDuration(left) && baseStringData(right) !== null ? parseBaseDuration(baseStringData(right)!, this.now) ?? right : right;
          const state: ComparisonState = { remaining: 65536, spend: amount => this.spend(amount) };
          const a = isBaseDuration(left) ? baseDurationMilliseconds(left, this.now) : isBaseDate(left) ? left.milliseconds : typeof left === "number" ? finite(left) : baseValueString(left, 0, state);
          const b = isBaseDuration(rightValue) ? baseDurationMilliseconds(rightValue, this.now) : isBaseDate(rightValue) ? rightValue.milliseconds : typeof rightValue === "number" ? finite(rightValue) : baseValueString(rightValue, 0, state);
          return ast.op === ">" ? a > b : ast.op === ">=" ? a >= b : ast.op === "<" ? a < b : a <= b;
        }
        if (isBaseDate(left) && isBaseDate(right) && ast.op === "-") { return createBaseDuration([0, 0, 0, 0, 0, 0, finite(left.milliseconds - right.milliseconds)], this.now); }
        if (Array.isArray(left) && Array.isArray(right) && ast.op === "+") { const value = this.derivedList(this.listEntries(left).concat(this.listEntries(right))); this.list(value); return value; }
        if (isBaseDate(left)) {
          const duration = isBaseDuration(right) ? right : baseStringData(right) !== null ? parseBaseDuration(baseStringData(right)!, this.now) : null;
          if (duration) {
            if (!["+", "-"].includes(ast.op)) throw new BaseEvaluationTypeError("Invalid date operator.");
            const result = addBaseDuration(duration, left.milliseconds, baseDateIncludesTime(left), ast.op === "-");
            return dateValue(result.milliseconds, result.time);
          }
        }
        if (isBaseDuration(left) && isBaseDuration(right) && ["+", "-"].includes(ast.op)) return combineBaseDurations(left, right, ast.op === "-", this.now);
        if (isBaseDuration(left) && typeof right === "number" && ["*", "/"].includes(ast.op)) return scaleBaseDuration(left, ast.op === "*" ? finite(right) : finite(1 / finite(right)), this.now);
        if (ast.op === "+" && (baseStringData(left) !== null || baseStringData(right) !== null)) { return string(scalarText(left) + scalarText(right)); }
        if (left == null || right == null) return null;
        const a = finite(left), b = finite(right);
        return finite(ast.op === "+" ? a + b : ast.op === "-" ? a - b : ast.op === "*" ? a * b : ast.op === "/" ? a / b : a % b);
      }
      case "call": {
        if (ast.callee.type === "name" && ast.callee.name === "if") {
          if (ast.args.length < 2 || ast.args.length > 3) { throw new BaseEvaluationTypeError("if() needs two or three arguments."); }
          return baseTruthy(run(ast.args[0])) ? run(ast.args[1]) : ast.args[2] ? run(ast.args[2]) : null;
        }
        if (ast.callee.type === "member") {
          const value = run(ast.callee.object), name = string(run(ast.callee.key));
          if (name === "if") {
            if (ast.args.length < 1 || ast.args.length > 2) throw new BaseEvaluationTypeError("if() needs one or two arguments after its condition.");
            return baseTruthy(value) ? run(ast.args[0]) : ast.args[1] ? run(ast.args[1]) : null;
          }
          if ((Array.isArray(value) || isRecordValue(value)) && ["filter", "map", "reduce"].includes(name) && (Array.isArray(value) || name !== "reduce")) {
            if (ast.args.length !== (name === "reduce" ? 2 : 1)) { throw new BaseEvaluationTypeError(name + "() has an invalid argument count."); }
            const keys = Array.isArray(value) ? Array.from({ length: value.length }, (_, index) => index) : Object.keys(value);
            this.list(keys);
            let accumulator = name === "reduce" ? run(ast.args[1]) : null;
            const result: unknown[] = [], kept: [string, unknown][] = [];
            for (const key of keys) {
              const item = readBaseCollection(value, key);
              const bindings = new Map<string, unknown>([["value", item], [Array.isArray(value) ? "index" : "key", key]]);
              if (name === "reduce") { bindings.set("acc", accumulator); }
              this.bindings.push(bindings);
              let next: unknown;
              try { next = run(ast.args[0]); }
              finally { this.bindings.pop(); }
              if (name === "reduce") { accumulator = next; }
              else if (name === "map") { result.push(next); }
              else if (baseTruthy(next)) { if (Array.isArray(value)) { result.push(item); } else { kept.push([String(key), item]); } }
            }
            if (!Array.isArray(value) && name === "filter") { const filtered = Object.fromEntries(kept); metadataObjects.add(filtered); return filtered; }
            return name === "reduce" ? accumulator : result;
          }
          const signature = baseMethodSignature(this.callType(value), name);
          if (!signature) { if (value == null) { return null; } throw new BaseEvaluationTypeError("Unsupported method or value type: " + name + "()."); }
          const args = this.arguments(signature, ast.args, run);
          return args === null ? null : this.method(value, signature.name, args);
        }
        if (ast.callee.type === "name") {
          const signature = baseGlobalSignature(ast.callee.name);
          if (!signature) { throw new BaseEvaluationTypeError("Unsupported function: " + ast.callee.name + "()."); }
          const args = this.arguments(signature, ast.args, run);
          return args === null ? null : this.global(signature.name, args);
        }
        throw new BaseEvaluationTypeError("Only supported Bases functions can be called.");
      }
    }
  }
  private callType(value: unknown): BaseCallType {
    return value == null ? "Null" : Array.isArray(value) ? "List" : isBaseDuration(value) ? "Duration" : isBaseDate(value) ? "Date" : isBaseLink(value) ? "Link" : isBaseUrl(value) ? "URL" : isBaseTag(value) ? "Tag" : isBaseRegExp(value) ? "RegExp" : isBaseRichValue(value) ? value.type === "image" ? "Image" : value.type === "html" ? "HTML" : "String" : isBaseFormulas(value) ? "Formulas" : isFileValue(value) ? contextFiles.has(value) ? "ThisFile" : "File" : typeof value === "string" ? "String" : typeof value === "number" ? "Number" : typeof value === "boolean" ? "Boolean" : "Object";
  }
  private arguments(signature: BaseCallSignature, expressions: readonly Expression[], run: (expression: Expression) => unknown): unknown[] | null {
    const result: unknown[] = [], parameters = signature.parameters;
    let index = 0;
    for (const expression of expressions) {
      const value = run(expression), parameter = parameters[index] ?? (parameters.at(-1)?.variadic ? parameters.at(-1) : null);
      if (!parameter) { throw new BaseEvaluationTypeError(signature.name + "() has too many arguments."); }
      const type = this.callType(value);
      if (value == null && parameter.optional) { result.push(null); }
      else if (parameter.types.includes("Any") && (value != null || parameter.nullable !== false) || parameter.types.includes(type) || type === "ThisFile" && parameter.types.includes("File") || ["Link", "URL", "Tag", "Image", "HTML"].includes(type) && parameter.types.includes("String")) { result.push(value); }
      else if (value == null) { return null; }
      else { throw new BaseEvaluationTypeError(signature.name + "() expected " + parameter.types.join(" or ") + "."); }
      index++;
    }
    if (parameters.slice(index).some(parameter => !parameter.optional && !parameter.variadic)) { throw new BaseEvaluationTypeError(signature.name + "() has too few arguments."); }
    return result;
  }
  private callString(value: unknown): string { return string(baseStringData(value) ?? value); }
  private global(name: string, args: unknown[]): unknown {
    const first = args[0];
    if (name === "now" && !args.length) { return dateValue(this.now); }
    if (name === "today" && !args.length) { return dateValue(moment(this.now).startOf("day").valueOf(), false); }
    if (name === "random" && !args.length) { return Math.random(); }
    if (name === "duration" && args.length === 1) return parseBaseDuration(this.callString(first), this.now);
    if (name === "if") { return baseTruthy(first) ? args[1] : args[2] ?? null; }
    if (name === "date" && args.length === 1) return isBaseDate(first) ? first : parsedNativeDate(this.callString(first), true);
    if (name === "number" && args.length === 1) {
      if (isBaseDate(first)) { return first.milliseconds; }
      if (baseStringData(first) !== null) {
        const number = parseFloat(this.callString(first));
        if (Number.isNaN(number)) throw new BaseEvaluationTypeError("Expected a finite, safely representable number.");
        return finite(number);
      }
      if (typeof first !== "number" && typeof first !== "boolean") { throw new BaseEvaluationTypeError("number() needs a numeric value."); }
      return finite(Number(first));
    }
    if (name === "list" && args.length === 1) { return Array.isArray(first) ? first : [first]; }
    if (name === "file") {
      if (isFileValue(first)) return first;
      const destination = this.resolveLink(isBaseLink(first) ? first : linkValue(this.callString(first), "", null));
      return destination ? fileValue(destination) : null;
    }
    if (name === "image") {
      if (isBaseLink(first)) { const destination = this.resolveLink(first); return destination ? createBaseRichValue("image", destination.path) : null; }
      return createBaseRichValue("image", isFileValue(first) ? first.file.path : this.callString(first));
    }
    if (name === "icon" || name === "html") return createBaseRichValue(name, this.callString(first));
    if (name === "escapeHTML") return string(escapeBaseHtml(this.callString(first)));
    if (["min", "max"].includes(name)) { return args.length ? name === "min" ? Math.min(...args.map(finite)) : Math.max(...args.map(finite)) : null; }
    if (name === "link" && args.length >= 1 && args.length <= 2) {
      const source = tagged(first, "base-file") ? (first as FileValue).file.path : this.callString(first);
      if (!isFileValue(first) && validBaseUrl(source)) return createBaseUrl(source, args[1]);
      if (!isFileValue(first) && source.startsWith("[[") && source.endsWith("]]")) {
        const body = source.slice(2, -2), at = body.lastIndexOf("|"), target = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
        return linkValue(target, alias ?? target.replace(/\.md$/i, ""), alias);
      }
      return linkValue(source, args[1] == null ? source.replace(/\.md$/i, "") : scalarText(args[1]), args[1]);
    }
    throw new BaseEvaluationTypeError("Unsupported function or argument count: " + name + "().");
  }
  private method(value: unknown, name: string, args: unknown[]): unknown {
    const first = args[0];
    if (forbidden.has(name)) { throw new Error("This method is unavailable in Bases."); }
    if (Array.isArray(value)) { this.list(value); }
    if (this.summaryValues !== null && value == null && ["round", "toFixed", "format"].includes(name)) { return null; }
    if (name === "isEmpty" && !args.length) {
      if (value == null || value === "") return true;
      if (Array.isArray(value)) return value.length === 0;
      if (isBaseLink(value)) return value.path.length === 0;
      if (isBaseUrl(value) || isBaseTag(value) || isBaseRichValue(value)) return this.callString(value).length === 0;
      if (isRecordValue(value)) return Object.keys(value).length === 0;
      if (typeof value === "string" || typeof value === "number" || isBaseDate(value)) return false;
    }
    if (name === "isTruthy" && !args.length) { return baseTruthy(value); }
    if (name === "toString" && !args.length) { return baseValueString(value, 0, { remaining: 65536, spend: amount => this.spend(amount) }); }
    if (name === "isType" && args.length === 1) {
      const type = this.callString(first).toLowerCase();
      return type === "any" || (value == null ? type === "null" : Array.isArray(value) ? type === "list" : isBaseDuration(value) ? type === "duration" : isBaseDate(value) ? type === "date" : isBaseLink(value) ? type === "link" || type === "string" : isBaseUrl(value) ? type === "url" || type === "string" : isBaseTag(value) ? type === "string" : isBaseRegExp(value) ? type === "regexp" : isBaseRichValue(value) ? type === "string" || value.type !== "icon" && type === value.type : isBaseFormulas(value) ? type === "formulas" : isFileValue(value) ? type === "file" || type === "thisfile" && contextFiles.has(value) : typeof value === type);
    }
    if (value == null) return null;
    if (isBaseRegExp(value) && name === "matches") return baseRegExpMatches(value, this.callString(first), amount => this.spend(amount));
    if (isBaseLink(value)) {
      if (name === "asFile") { const destination = this.resolveLink(value); return destination ? fileValue(destination) : null; }
      if (name === "linksTo" && isFileValue(first)) return this.resolveLink(value, true, true) === first.file;
    }
    if (isRecordValue(value)) {
      if (name === "keys" && !args.length) { const result = Object.keys(value); this.list(result); return result; }
      if (name === "values" && !args.length || name === "map") { const result = this.derivedList(Object.keys(value).map(key => baseCollectionEntry(value, key))); this.list(result); return result; }
      if (name === "filter") { return value; }
    }
    if (tagged(value, "base-file")) {
      const file = (value as FileValue).file;
      if (name === "hasTag") { this.spend(file.tags.length * Math.max(1, args.length)); const tags = createBaseTagList(file.tags.map(tag => string(tag))); return args.some(arg => tags.some(tag => matchesBaseTag(tag, this.callString(arg)))); }
      if (name === "inFolder" && args.length === 1) { const folder = this.callString(first).replace(/^\/+|\/+$/g, ""); return !folder || file.path.startsWith(folder + "/"); }
      if (name === "hasProperty" && args.length === 1) { const note = this.note(file); return Object.hasOwn(note, insensitiveKey(note, this.callString(first))); }
      if (name === "hasLink" && args.length === 1) {
        const target = isFileValue(first) ? first.file : this.resolveLink(isBaseLink(first) ? first : linkValue(this.callString(first), "", null));
        const raw = isFileValue(first) ? first.file.path : this.callString(first), refs = file.references ?? file.links.map(link => ({ link }));
        this.spend(refs.length);
        return refs.some(ref => target ? this.resolveLink(linkValue(ref.link, "", null, file.path)) === target : ref.link === raw);
      }
      if (name === "asLink" && args.length <= 1) { return linkValue(file.path, first == null ? file.basename : scalarText(first), first); }
    }
    if (isBaseDate(value)) {
      if (name === "format" && args.length === 1) { return string(moment(value.milliseconds).format(this.callString(first))); }
      if (name === "date" && !args.length) { return dateValue(moment(value.milliseconds).startOf("day").valueOf(), false); }
      if (name === "time" && !args.length) { return moment(value.milliseconds).format("HH:mm:ss"); }
      if (name === "relative" && !args.length) { const result = dateValue(value.milliseconds, baseDateIncludesTime(value)); relativeDates.set(result, this.now); return result; }
    }
    if (typeof value === "number") {
      const number = finite(value);
      if (["abs", "floor", "ceil"].includes(name) && !args.length) { return Math[name as "abs" | "floor" | "ceil"](number); }
      if (name === "round" && args.length <= 1) { const digits = first == null ? 0 : finite(first), scale = digits > 0 ? Math.pow(10, digits) : 1; return finite(Math.round(number * scale) / scale); }
      if (name === "toFixed" && args.length === 1) { return string(number.toFixed(finite(first))); }
    }
    if (isBaseTag(value) && name === "matches" && args.length === 1) return matchesBaseTag(value, this.callString(first));
    if (baseStringData(value) !== null) {
      const text = this.callString(value);
      if (["lower", "trim"].includes(name) && !args.length) { return name === "lower" ? text.toLowerCase() : text.trim(); }
      if (name === "title" && !args.length) { return string(text.split(" ").map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" ")); }
      if (name === "reverse" && !args.length) { return text.split("").reverse().join(""); }
      if (name === "repeat" && args.length === 1) { const count = Math.trunc(finite(first)); if (text.length * Math.max(0, count) > 65536) { throw new Error("A formula string exceeds 65,536 characters."); } return string(text.repeat(count)); }
      if (["startsWith", "endsWith", "contains"].includes(name) && args.length === 1) { const query = this.callString(first); return name === "contains" ? query !== "" && text.toLowerCase().includes(query.toLowerCase()) : name === "startsWith" ? text.startsWith(query) : text.endsWith(query); }
      if (name === "split" && args.length >= 1 && args.length <= 2) { const result = text.split(this.callString(first), args[1] == null ? undefined : finite(args[1])); this.list(result); return result; }
      if (name === "replace" && args.length === 2) { return isBaseRegExp(first) ? string(baseRegExpReplace(first, text, this.callString(args[1]), amount => this.spend(amount))) : this.callString(first) === "" ? value : string(text.split(this.callString(first)).join(this.callString(args[1]))); }
      if (name === "slice" && args.length >= 1 && args.length <= 2) { return text.slice(finite(first), args[1] == null ? undefined : finite(args[1])); }
    }
    if (Array.isArray(value) || baseStringData(value) !== null) {
      const queries = Array.isArray(value) && ["containsAny", "containsAll"].includes(name) && args.length === 1 && Array.isArray(first) ? first : args;
      if (Array.isArray(value)) { this.spend(value.length * Math.max(1, queries.length)); }
      const includes = (item: unknown): boolean => Array.isArray(value) ? isBaseTagList(value) ? baseStringData(item) !== null && value.some(tag => matchesBaseTag(tag as BaseTag, this.callString(item))) : value.some((_entry, index) => this.valuesEqual(readBaseCollection(value, index), item)) : this.callString(value).toLowerCase().includes(this.callString(item).toLowerCase());
      if (name === "contains" && args.length === 1) { return includes(first); }
      if (name === "containsAny") { return queries.some(includes); }
      if (name === "containsAll") { return queries.every(includes); }
    }
    if (Array.isArray(value)) {
      // These registered bodies are reached by non-lazy spellings such as MAP().
      if (["map", "filter", "reduce"].includes(name)) { return value; }
      if (name === "flat" && !args.length) {
        const result: BaseCollectionEntry[] = [], active = new Set<unknown[]>(), limit = this.summaryValues === null ? 1024 : 10000;
        const append = (items: unknown[], depth: number, raw = false): void => {
          if (depth > 96 || active.has(items)) { throw new Error("A flattened list exceeds the supported depth or contains a cycle."); }
          active.add(items); this.spend(items.length);
          try { for (let index = 0; index < items.length; index++) { const entry = baseCollectionEntry(items, index, raw), item = entry.value; if (Array.isArray(item)) { append(item, depth + 1, !entry.evaluated); } else { if (result.length === limit) { throw new Error("A flattened list exceeds " + limit + " elements."); } result.push(entry); } } }
          finally { active.delete(items); }
        };
        append(value, 0); return this.derivedList(result);
      }
      if (["sum", "mean", "min", "max", "median", "stddev"].includes(name) && !args.length) {
        const numbers = value.filter((item): item is number => typeof item === "number").map(finite);
        if (!numbers.length) { return null; }
        if (name === "min" || name === "max") { return name === "min" ? Math.min(...numbers) : Math.max(...numbers); }
        if (name === "median") {
          this.spend(Math.ceil(numbers.length * Math.log2(numbers.length + 1)));
          numbers.sort((a, b) => a - b);
          const middle = Math.floor(numbers.length / 2);
          return numbers.length % 2 ? numbers[middle] : finite(numbers[middle - 1] / 2 + numbers[middle] / 2);
        }
        const sum = numbers.reduce((total, item) => finite(total + item), 0);
        // The pinned reference divides mean by the input-list length, including null/non-number values.
        if (name === "sum" || name === "mean") { return name === "sum" ? sum : finite(sum / value.length); }
        const mean = sum / numbers.length;
        const variance = numbers.reduce((total, item) => total + (item - mean) ** 2 / numbers.length, 0);
        return finite(Math.sqrt(variance));
      }
      if (["earliest", "latest"].includes(name) && !args.length) {
        const dates = value.flatMap(item => {
          if (isBaseDate(item)) { const milliseconds = finite(item.milliseconds); if (!moment(milliseconds).isValid()) { throw new Error("Invalid date in summary values."); } return [item]; }
          if (typeof item === "string") { const date = moment(item, moment.ISO_8601, true); return date.isValid() ? [this.date(item)] : []; }
          return [];
        });
        return dates.length ? dates.reduce((chosen, date) => (name === "earliest" ? date.milliseconds < chosen.milliseconds : date.milliseconds > chosen.milliseconds) ? date : chosen) : null;
      }
      if (name === "join" && args.length === 1) { return string(Array.from({ length: value.length }, (_, index) => { const item = baseOwnData(value, String(index)); return baseValueString(typeof item === "string" || typeof item === "number" || typeof item === "boolean" ? item : readBaseCollection(value, index), 0, { remaining: 65536, spend: amount => this.spend(amount) }); }).join(this.callString(first))); }
      if (name === "slice" && args.length >= 1 && args.length <= 2) { return this.derivedList(this.listEntries(value).slice(finite(first), args[1] == null ? undefined : finite(args[1]))); }
      if (name === "reverse" && !args.length) { return this.derivedList(this.listEntries(value).reverse()); }
      if (name === "sort" && !args.length) {
        this.spend(Math.ceil(value.length * Math.log2(value.length + 1)));
        const values = this.listEntries(value), state: ComparisonState = { remaining: 65536, spend: amount => this.spend(amount) };
        const sortKey = (entry: BaseCollectionEntry): string | number | boolean | null | undefined => entry.evaluated ? scalarData(entry.value) ?? baseValueString(entry.value, 0, state) : typeof entry.value === "object" && entry.value !== null ? rawCollectionSortText(entry.value, 0, state) : entry.value as string | number | boolean | null | undefined;
        values.sort((a, b) => { if (a.value === undefined || b.value === undefined) return a.value === b.value ? 0 : a.value === undefined ? 1 : -1; const left = sortKey(a), right = sortKey(b); return typeof left === "number" && typeof right === "number" ? finite(left) - finite(right) : collectionCollator.compare(String(left), String(right)); });
        return this.derivedList(values);
      }
      if (name === "unique" && !args.length) {
        const buckets: Record<string, unknown[]> = Object.create(null), state: ComparisonState = { remaining: 65536, spend: amount => this.spend(amount) };
        for (let index = 0; index < value.length; index++) {
          const item = readBaseCollection(value, index);
          const key = baseValueString(item, 0, state), bucket = buckets[key];
          if (!bucket) buckets[key] = [item];
          else if (!bucket.some(previous => strictEqual(previous, item, 0, state))) bucket.push(item);
        }
        return Object.values(buckets).flat();
      }
    }
    throw new BaseEvaluationTypeError("Unsupported method or value type: " + name + "().");
  }
}
