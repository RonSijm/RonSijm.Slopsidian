export interface BaseCollectionEntry { value: unknown; evaluated: boolean }
type Collection = unknown[] | Record<string, unknown>;
type Convert = (key: string, value: unknown) => unknown;
const states = new WeakMap<object, { evaluated: Set<string>; convert: Convert }>();

/** Read data without calling frontmatter accessors or inherited JavaScript methods. */
export function baseOwnData(value: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor) return undefined;
  if (!Object.hasOwn(descriptor, "value")) throw new Error("Accessor properties are unavailable in Bases metadata.");
  return descriptor.value;
}
const put = (value: object, key: string, item: unknown): void => { Object.defineProperty(value, key, { value: item, writable: true, enumerable: true, configurable: true }); };

/** A private shallow snapshot owns the lazy cache; the saved metadata stays untouched. */
export function createBaseCollection(value: Collection, convert: Convert, spend: (amount: number) => void): Collection {
  const result: Collection = Array.isArray(value) ? new Array(value.length) : {};
  const keys = Object.keys(value).filter(key => !Array.isArray(value) || /^(0|[1-9]\d*)$/.test(key) && Number(key) < value.length);
  spend(keys.length);
  for (const key of keys) put(result, key, baseOwnData(value, key));
  states.set(result, { evaluated: new Set(), convert });
  return result;
}

export function readBaseCollection(value: object, key: string | number): unknown {
  const name = String(key), item = baseOwnData(value, name), state = states.get(value);
  if (!state || state.evaluated.has(name)) return item ?? null;
  // The original list get leaves a null/absent slot raw. Object get caches null.
  if (Array.isArray(value) && item == null) return null;
  if (!Object.hasOwn(value, name)) return null;
  const converted = state.convert(name, item);
  put(value, name, converted); state.evaluated.add(name);
  return converted;
}

/** Copies preserve each slot's current cache state, independently of later reads. */
export function baseCollectionEntry(value: object, key: string | number, raw = false): BaseCollectionEntry {
  const name = String(key), state = states.get(value);
  return { value: baseOwnData(value, name), evaluated: state ? state.evaluated.has(name) : !raw };
}
export function deriveBaseList(entries: readonly BaseCollectionEntry[], convert: Convert): unknown[] {
  const result = entries.map(entry => entry.value), evaluated = new Set<string>();
  entries.forEach((entry, index) => { if (entry.evaluated) evaluated.add(String(index)); });
  states.set(result, { evaluated, convert });
  return result;
}
