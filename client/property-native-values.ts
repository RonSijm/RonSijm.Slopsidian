import { jsonNumberIdentity } from "./contracts";

export type NativePropertyType = "number" | "date" | "datetime";
export interface NativePropertyValue {
  readonly type: NativePropertyType;
  readonly inputType: "number" | "date" | "datetime-local";
  readonly value: string;
  readonly inputMode?: "decimal";
  readonly step?: "any";
  readonly max?: string;
  readonly requiresSourceEdit: boolean;
  readonly sourceHint?: string;
}
export type NativePropertyChange = { changed: false } | { changed: true; value: number | string | null };

const MAX_NATIVE_VALUE_LENGTH = 4096;
const DATE_MAX = "9999-12-31", DATETIME_MAX = DATE_MAX + "T23:59";
const originals = new WeakMap<NativePropertyValue, { value: unknown; canonical?: string }>();
const numberError = "Enter a finite decimal number that JavaScript can represent safely.";
const dateError = "Use a valid YYYY-MM-DD date between 0001-01-01 and 9999-12-31.";
const timeError = "Use a valid local date and time through 9999-12-31T23:59.";
const sourceTimeError = "Edit this date and time in Source to preserve its timezone or fractional seconds. You can also clear the value.";

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) { return false; }
  const year = Number(value.slice(0, 4)), month = Number(value.slice(5, 7)), day = Number(value.slice(8, 10));
  if (year < 1 || month < 1 || month > 12 || day < 1) { return false; }
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

function localDateTime(value: string, authored: boolean): { native: string; canonical: string; advanced: boolean } | null {
  if (value.length > MAX_NATIVE_VALUE_LENGTH) { return null; }
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(value);
  if (!match || !validDate(match[1]) || Number(match[2]) > 23 || Number(match[3]) > 59 || Number(match[4] ?? 0) > 59) { return null; }
  const offset = match[6];
  if (offset && offset !== "Z") {
    const digits = offset.slice(1).replace(":", "");
    if (Number(digits.slice(0, 2)) > 23 || Number(digits.slice(2)) > 59) { return null; }
  }
  const advanced = Boolean(match[5] || offset);
  if (!authored && (advanced || value[10] !== "T")) { return null; }
  const minute = match[1] + "T" + match[2] + ":" + match[3], seconds = match[4] ?? "00";
  return { native: minute + (seconds === "00" ? "" : ":" + seconds), canonical: minute + ":" + seconds, advanced };
}

/** The native field is a projection; it never rewrites an untouched authored scalar. */
export function nativePropertyValue(type: string, value: unknown, source?: string): NativePropertyValue | null {
  let presentation: NativePropertyValue, canonical: string | undefined;
  if (type === "number") {
    if (value != null && (typeof value !== "number" || !Number.isFinite(value))) { return null; }
    presentation = { type, inputType: "number", value: value == null ? "" : String(value), inputMode: "decimal", step: "any", requiresSourceEdit: false,
      ...(typeof source === "string" && source !== String(value) ? { sourceHint: "Original number: " + source } : {}) };
  } else if (type === "date") {
    if (value != null && (typeof value !== "string" || value !== "" && !validDate(value))) { return null; }
    presentation = { type, inputType: "date", value: value == null ? "" : value as string, max: DATE_MAX, requiresSourceEdit: false };
  } else if (type === "datetime") {
    const parsed = typeof value === "string" && value !== "" ? localDateTime(value, true) : null;
    if (value != null && value !== "" && !parsed) { return null; }
    canonical = parsed?.canonical;
    presentation = { type, inputType: "datetime-local", value: parsed?.native ?? "", max: DATETIME_MAX, requiresSourceEdit: parsed?.advanced ?? false,
      ...(parsed?.advanced ? { sourceHint: "Original date and time: " + value + ". Native fields show its written local time. " + sourceTimeError } : {}) };
  } else { return null; }
  Object.freeze(presentation);
  originals.set(presentation, { value, canonical });
  return presentation;
}

/** Call only for an owned, deliberate edit; native badInput must be refused before an empty clear. */
export function parseNativePropertyValue(presentation: NativePropertyValue, text: string, edited = false): NativePropertyChange {
  const original = originals.get(presentation);
  if (!original) { throw new Error("The native property control is no longer valid."); }
  if (typeof text !== "string" || text.length > MAX_NATIVE_VALUE_LENGTH) { throw new Error("The property value is too long."); }
  // A real input edit may clear an authored empty string back to the same native blank.
  if (edited === true && text === "" && original.value === "") { return { changed: true, value: null }; }
  if (text === presentation.value) { return { changed: false }; }
  if (text === "") { return { changed: true, value: null }; }
  if (presentation.type === "number") {
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) { throw new Error(numberError); }
    const value = Number(text);
    if (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) { throw new Error(numberError); }
    if (jsonNumberIdentity(text) !== jsonNumberIdentity(JSON.stringify(value))) { throw new Error("This number would lose precision. Use a text property to retain its exact digits."); }
    return Object.is(value, original.value) ? { changed: false } : { changed: true, value };
  }
  if (presentation.type === "date") {
    if (!validDate(text)) { throw new Error(dateError); }
    return { changed: true, value: text };
  }
  const parsed = localDateTime(text, false);
  if (!parsed || parsed.canonical > DATETIME_MAX + ":00") { throw new Error(timeError); }
  if (parsed.canonical === original.canonical) { return { changed: false }; }
  if (presentation.requiresSourceEdit) { throw new Error(sourceTimeError); }
  return { changed: true, value: parsed.canonical };
}
