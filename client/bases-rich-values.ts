export type BaseRichKind = "image" | "icon" | "html";
export interface BaseRichValue { readonly kind: "base-rich"; readonly type: BaseRichKind; readonly data: string }
const richValues = new WeakSet<object>();
export function createBaseRichValue(type: BaseRichKind, data: string): BaseRichValue { const value: BaseRichValue = Object.freeze({ kind: "base-rich", type, data }); richValues.add(value); return value; }
export const isBaseRichValue = (value: unknown): value is BaseRichValue => value !== null && typeof value === "object" && richValues.has(value);
export const baseImageIsLocal = (data: string): boolean => data.startsWith("./") || data.startsWith("../") || !data.includes(":");
export const baseRichText = (value: BaseRichValue): string => value.type === "image" ? baseImageIsLocal(value.data) ? "![[" + value.data + "]]" : "![](" + value.data + ")" : value.data;
export function escapeBaseHtml(data: string): string { return data.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!); }
