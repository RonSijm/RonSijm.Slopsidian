import moment from "moment";

export const baseDurationFields = ["years", "months", "days", "hours", "minutes", "seconds", "milliseconds"] as const;
export type BaseDurationField = typeof baseDurationFields[number];
export type BaseDurationParts = Readonly<Record<BaseDurationField, number>>;
export interface BaseDuration extends BaseDurationParts { readonly kind: "base-duration" }
const values = new WeakMap<object, number>();
const finite = (value: number): number => {
  if (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) throw new Error("A duration needs finite, safely representable components.");
  return value;
};
export const isBaseDuration = (value: unknown): value is BaseDuration => value !== null && typeof value === "object" && values.has(value);
export function createBaseDuration(parts: readonly number[], now: number): BaseDuration {
  if (parts.length !== baseDurationFields.length) throw new Error("A duration needs seven components.");
  const value = Object.freeze({ kind: "base-duration" as const, ...Object.fromEntries(baseDurationFields.map((key, index) => [key, finite(parts[index])])) }) as BaseDuration;
  values.set(value, finite(now)); return value;
}
/** Preserve the pinned parser's units, required ISO T, integer truncation and substring recognition. */
export function parseBaseDuration(text: string, now: number): BaseDuration | null {
  const iso = /P(?:([.,\d]+)Y)?(?:([.,\d]+)M)?(?:([.,\d]+)W)?(?:([.,\d]+)D)?T(?:([.,\d]+)H)?(?:([.,\d]+)M)?(?:([.,\d]+)S)?/.exec(text);
  if (iso) {
    const part = (index: number): number => iso[index] === undefined ? 0 : finite(parseInt(iso[index]));
    return createBaseDuration([part(1), part(2), finite(7 * part(3) + part(4)), part(5), part(6), part(7), 0], now);
  }
  const short = /^(-?\d+) ?([dhmswMy]|(?:second|minute|hour|day|week|month|year)[s]?)$/.exec(text);
  if (!short) return null;
  const amount = finite(Number(short[1])), unit = short[2], parts = [0, 0, 0, 0, 0, 0, 0];
  const index = /^(y|years?)$/.test(unit) ? 0 : /^(M|months?)$/.test(unit) ? 1 : /^(d|days?|w|weeks?)$/.test(unit) ? 2 : /^(h|hours?)$/.test(unit) ? 3 : /^(m|minutes?)$/.test(unit) ? 4 : 5;
  parts[index] = /^(w|weeks?)$/.test(unit) ? finite(amount * 7) : amount;
  return createBaseDuration(parts, now);
}
export const baseDurationParts = (value: BaseDuration): number[] => baseDurationFields.map(key => value[key]);
export const baseDurationTruthy = (value: BaseDuration): boolean => baseDurationFields.some(key => value[key] !== 0);
export const baseDurationEqual = (left: BaseDuration, right: BaseDuration): boolean => baseDurationFields.every(key => left[key] === right[key]);
export const baseDurationText = (value: BaseDuration): string => moment.duration({ years: value.years, months: value.months, days: value.days, hours: value.hours, minutes: value.minutes, seconds: value.seconds, milliseconds: value.milliseconds }).humanize();
export function addBaseDuration(value: BaseDuration, milliseconds: number, time: boolean, subtract = false): { milliseconds: number; time: boolean } {
  const date = new Date(finite(milliseconds)), sign = subtract ? -1 : 1;
  // Sequential local setters preserve the original calendar overflow and DST behavior.
  if (value.years !== 0) date.setFullYear(date.getFullYear() + sign * value.years);
  if (value.months !== 0) date.setMonth(date.getMonth() + sign * value.months);
  if (value.days !== 0) date.setDate(date.getDate() + sign * value.days);
  if (value.hours !== 0) { date.setHours(date.getHours() + sign * value.hours); time = true; }
  if (value.minutes !== 0) { date.setMinutes(date.getMinutes() + sign * value.minutes); time = true; }
  if (value.seconds !== 0) { date.setSeconds(date.getSeconds() + sign * value.seconds); time = true; }
  if (value.milliseconds !== 0) { date.setMilliseconds(date.getMilliseconds() + sign * value.milliseconds); time = true; }
  return { milliseconds: finite(date.getTime()), time };
}
const pivot = (value: BaseDuration, now?: number): number => now ?? values.get(value)!;
export const baseDurationClock = (value: BaseDuration): number => pivot(value);
export function baseDurationMilliseconds(value: BaseDuration, now?: number): number {
  const start = pivot(value, now); return finite(addBaseDuration(value, start, true).milliseconds - start);
}
export function baseDurationUnit(value: BaseDuration, unit: string, now?: number): number {
  const start = pivot(value, now), end = addBaseDuration(value, start, true).milliseconds;
  return finite(moment(end).diff(moment(start), unit as moment.unitOfTime.Diff, true));
}
export const combineBaseDurations = (left: BaseDuration, right: BaseDuration, subtract: boolean, now: number): BaseDuration => createBaseDuration(baseDurationFields.map(key => left[key] + (subtract ? -1 : 1) * right[key]), now);
export const scaleBaseDuration = (value: BaseDuration, scale: number, now: number): BaseDuration => createBaseDuration(baseDurationFields.map(key => value[key] * finite(scale)), now);
