export const DISCOVERY_TREE_ROWS = 3000;
export interface TreeMember { readonly key: string; readonly visible: boolean; readonly parent: { readonly key: string } | null }

/** Full logical order stays available while each DOM page keeps the existing row bound. */
export function unfoldedTreeRows<T extends TreeMember>(nodes: readonly T[], folded: (key: string) => boolean): T[] {
  const hidden = new Set<string>(), result: T[] = [];
  for (const node of nodes) {
    if (!node.visible) { continue; }
    if (node.parent && (hidden.has(node.parent.key) || folded(node.parent.key))) { hidden.add(node.key); continue; }
    result.push(node);
  }
  return result;
}
export function treePage<T extends { readonly key: string }>(nodes: readonly T[], focusKey = "", requestedStart = 0): { start: number; total: number; items: T[] } {
  let start = Number.isSafeInteger(requestedStart) && requestedStart >= 0 ? requestedStart : 0;
  start = Math.min(Math.floor(Math.max(0, nodes.length - 1) / DISCOVERY_TREE_ROWS) * DISCOVERY_TREE_ROWS, Math.floor(start / DISCOVERY_TREE_ROWS) * DISCOVERY_TREE_ROWS);
  const focus = nodes.findIndex(node => node.key === focusKey);
  if (focus >= 0 && (focus < start || focus >= start + DISCOVERY_TREE_ROWS)) { start = Math.floor(focus / DISCOVERY_TREE_ROWS) * DISCOVERY_TREE_ROWS; }
  return { start, total: nodes.length, items: nodes.slice(start, start + DISCOVERY_TREE_ROWS) };
}
export function treeDataPage<T>(items: readonly T[], offset = 0, limit = DISCOVERY_TREE_ROWS): T[] {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 0 || limit > DISCOVERY_TREE_ROWS) { throw new Error("Tree pages need a nonnegative offset and a limit between 0 and 3,000."); }
  return items.slice(offset, offset + limit);
}
export function treeSiblingPositions<T extends TreeMember>(items: readonly T[]): Map<string, { position: number; size: number }> {
  const groups = new Map<string, T[]>(), result = new Map<string, { position: number; size: number }>();
  for (const item of items) { const key = item.parent?.key ?? "", group = groups.get(key) ?? []; group.push(item); groups.set(key, group); }
  for (const group of groups.values()) { group.forEach((item, index) => result.set(item.key, { position: index + 1, size: group.length })); }
  return result;
}
