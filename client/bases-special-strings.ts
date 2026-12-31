export interface BaseUrl { kind: "base-url"; url: string; display: unknown }
export interface BaseTag { kind: "base-tag"; tag: string }
const urls = new WeakSet<object>(), tags = new WeakSet<object>(), tagLists = new WeakSet<unknown[]>();
export function createBaseUrl(url: string, display: unknown = null): BaseUrl {
  const value: BaseUrl = { kind: "base-url", url, display: display ?? null }; urls.add(value); return value;
}
export const normalizeBaseTag = (value: string): string => value.startsWith("#") ? value : "#" + value;
export function createBaseTag(tag: string): BaseTag { const value: BaseTag = { kind: "base-tag", tag: normalizeBaseTag(tag) }; tags.add(value); return value; }
export function createBaseTagList(values: readonly string[]): BaseTag[] { const value = values.map(createBaseTag); tagLists.add(value); return value; }
export const isBaseTagList = (value: unknown[]): boolean => tagLists.has(value);
export const localBaseStringKind = (value: object): "url" | "tag" | null => urls.has(value) ? "url" : tags.has(value) ? "tag" : null;
export function matchesBaseTag(value: BaseTag, query: string): boolean {
  const tag = value.tag.toLowerCase(), parent = normalizeBaseTag(query).toLowerCase();
  return tag.startsWith(parent) && (tag.length === parent.length || tag.charAt(parent.length) === "/");
}
/** Global link uses URL validity; frontmatter additionally excludes literal spaces. */
export function validBaseUrl(value: string, metadata = false): boolean {
  if (metadata && value.includes(" ")) return false;
  try { new URL(value); return true; } catch { return false; }
}
/** Values preserve their original text; actual navigation uses an HTTP(S) target only. */
export function baseUrlTarget(value: BaseUrl): string | null {
  try { const target = new URL(value.url); return ["http:", "https:"].includes(target.protocol) ? target.href : null; } catch { return null; }
}
