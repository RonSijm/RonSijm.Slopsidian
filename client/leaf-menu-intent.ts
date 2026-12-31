/** Pin/group intent survives a value being changed and restored between asynchronous checks. */
const intents = new WeakMap<object, object>();
export function leafMenuIntent(leaf: object | undefined): object | undefined { return leaf ? intents.get(leaf) : undefined; }
export function retireLeafMenuIntent(leaf: object): void { intents.set(leaf, {}); }
