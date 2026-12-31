export const MAX_LIVE_CALLOUT_SOURCE = 1_048_576;
export const MAX_LIVE_CALLOUTS = 512;
const MAX_CHANGED_RANGES = 4_096;

/** Structurally accepts the existing profile-only FoldStatePort. */
export interface LiveCalloutFoldPort {
  load(path: string, source: string): unknown | null;
  save(path: string, source: string, value: readonly number[]): boolean;
}
/** Parser-owned offsets use the same coordinate string as the CM ChangeDesc. */
export interface LiveCalloutFoldSource {
  readonly from: number; readonly to: number; readonly line: number;
  readonly headerFrom: number; readonly headerTo: number;
  readonly type: string; readonly metadata?: string; readonly fold: string;
  readonly ownerKind: string;
}
export interface LiveCalloutChanges {
  readonly length: number; readonly newLength: number;
  mapPos(position: number, association?: number): number;
  iterChangedRanges(callback: (fromA: number, toA: number, fromB: number, toB: number) => void, individual?: boolean): void;
}
export interface LiveCalloutFoldTarget {
  readonly expanded: boolean;
  current(): boolean;
  setExpanded(expanded: boolean): boolean;
}
interface Row { source: LiveCalloutFoldSource; header: string; expanded: boolean }
interface Binding {
  path: string; coordinateSource: string; persistentSource: string;
  rows: Map<number, Row>; generation: number; revision: number;
  remembered: boolean; pending: boolean;
}

function inventory(source: string, entries: readonly LiveCalloutFoldSource[]): Map<number, Row> | null {
  if (source.length > MAX_LIVE_CALLOUT_SOURCE || entries.length > MAX_LIVE_CALLOUTS) { return null; }
  if (!entries.length) { return new Map(); }
  const requested = new Set<number>();
  for (const entry of entries) {
    if (!entry || !Number.isSafeInteger(entry.headerFrom) || entry.headerFrom < 0 || entry.headerFrom > source.length) { return null; }
    requested.add(entry.headerFrom);
  }
  const limit = Math.max(...requested), starts = new Map<number, number>();
  if (requested.has(0)) { starts.set(0, 0); }
  let line = 0;
  for (let at = 0; at < source.length && at < limit; at++) {
    if (source[at] === "\r") { if (source[at + 1] === "\n") { at++; } line++; if (requested.has(at + 1)) { starts.set(at + 1, line); } }
    else if (source[at] === "\n") { line++; if (requested.has(at + 1)) { starts.set(at + 1, line); } }
  }
  const rows = new Map<number, Row>();
  for (const value of entries) {
    if (!value || [value.from, value.to, value.line, value.headerFrom, value.headerTo].some(number => !Number.isSafeInteger(number))
      || value.headerFrom < 0 || value.headerFrom > value.from || value.from >= value.to || value.to > source.length
      || value.headerTo < value.from || value.headerTo > value.to || starts.get(value.headerFrom) !== value.line
      || value.headerTo < source.length && !["\r", "\n"].includes(source[value.headerTo])
      || /[\r\n]/.test(source.slice(value.headerFrom, value.headerTo))
      || typeof value.type !== "string" || !value.type || value.type.length > 256
      || value.metadata !== undefined && typeof value.metadata !== "string"
      || typeof value.ownerKind !== "string" || !value.ownerKind || value.ownerKind.length > 64
      || !["", "+", "-"].includes(value.fold) || rows.has(value.headerFrom)) { return null; }
    if (!value.fold) { continue; }
    const captured: LiveCalloutFoldSource = { from: value.from, to: value.to, line: value.line,
      headerFrom: value.headerFrom, headerTo: value.headerTo, type: value.type,
      metadata: value.metadata, fold: value.fold, ownerKind: value.ownerKind };
    rows.set(value.headerFrom, { source: captured, header: source.slice(value.headerFrom, value.headerTo), expanded: value.fold === "+" });
  }
  return rows;
}
function sameHeader(left: Row, right: Row): boolean {
  return left.header === right.header && left.source.type === right.source.type
    && left.source.metadata === right.source.metadata && left.source.fold === right.source.fold
    && left.source.ownerKind === right.source.ownerKind;
}
function stored(value: unknown, rows: ReadonlyMap<number, Row>): Set<number> | null {
  if (!Array.isArray(value) || value.length > MAX_LIVE_CALLOUTS) { return null; }
  const known = new Set([...rows.values()].map(row => row.source.line)), result = new Set<number>();
  for (const line of value) {
    if (!Number.isSafeInteger(line) || line < 0 || !known.has(line) || result.has(line)) { return null; }
    result.add(line);
  }
  return result;
}

/** View preferences only. It never dispatches, selects, edits source or writes on detach. */
export class LiveCalloutFoldState {
  private bound: Binding | null = null;

  constructor(private readonly port: LiveCalloutFoldPort | null,
    private readonly currentOwner: (path: string, persistentSource: string) => boolean,
    private readonly persistenceCurrent?: (path: string, persistentSource: string) => boolean) {}

  /** Loading is passive; source/session ownership may catch up after a CM field update. */
  bind(path: string, coordinateSource: string, entries: readonly LiveCalloutFoldSource[], restore = true,
    persistentSource = coordinateSource): boolean {
    const rows = inventory(coordinateSource, entries);
    if (!path || !rows || persistentSource.length > MAX_LIVE_CALLOUT_SOURCE) { this.detach(); return false; }
    const bound: Binding = { path, coordinateSource, persistentSource, rows, generation: 0, revision: 0, remembered: false, pending: false };
    this.bound = bound;
    if (!restore || !this.port) { return true; }
    let value: unknown;
    try { value = this.port.load(path, persistentSource); } catch { return this.bound === bound; }
    if (this.bound !== bound) { return false; }
    const collapsed = stored(value, rows);
    if (collapsed) {
      for (const row of rows.values()) { row.expanded = !collapsed.has(row.source.line); }
      bound.remembered = true;
    }
    return true;
  }

  /** Pure coordinate mapping. A queued flush performs the separately guarded preference save. */
  update(before: string, after: string, changes: LiveCalloutChanges, entries: readonly LiveCalloutFoldSource[],
    persistentSource = after): boolean {
    const bound = this.bound;
    if (!bound) { return false; }
    if (bound.coordinateSource !== before) { this.detach(); return false; }
    const next = inventory(after, entries);
    const retire = (): false => { if (this.bound === bound) { this.bound = null; } return false; };
    if (!next || persistentSource.length > MAX_LIVE_CALLOUT_SOURCE || changes.length !== before.length || changes.newLength !== after.length) { return retire(); }
    const changed: { from: number; to: number }[] = [];
    try {
      changes.iterChangedRanges((from, to, newFrom, newTo) => {
        if (changed.length >= MAX_CHANGED_RANGES || [from, to, newFrom, newTo].some(number => !Number.isSafeInteger(number))
          || from < 0 || to < from || to > before.length || newFrom < 0 || newTo < newFrom || newTo > after.length) { throw new Error("Unbounded callout change mapping."); }
        changed.push({ from, to });
      }, true);
      for (const row of bound.rows.values()) {
        const old = row.source;
        if (changed.some(range => range.from === range.to
          ? range.from > old.headerFrom && range.from < old.headerTo
          : range.from < old.headerTo && range.to > old.headerFrom)) { continue; }
        const from = changes.mapPos(old.headerFrom, 1), to = changes.mapPos(old.headerTo, -1), quote = changes.mapPos(old.from, 1);
        const candidate = next.get(from);
        if (candidate && candidate.source.headerTo === to && candidate.source.from === quote && sameHeader(row, candidate)) { candidate.expanded = row.expanded; }
      }
    } catch { return retire(); }
    if (this.bound !== bound) { return false; }
    bound.coordinateSource = after; bound.persistentSource = persistentSource; bound.rows = next;
    bound.generation++; bound.revision++;
    bound.pending = bound.remembered;
    return true;
  }

  /** An old widget's offer never acquires a replacement binding or rewritten header. */
  offer(entry: LiveCalloutFoldSource): LiveCalloutFoldTarget | null {
    const bound = this.bound, row = bound?.rows.get(entry.headerFrom);
    if (!bound || !row || row.source.headerTo !== entry.headerTo || row.source.from !== entry.from || row.source.to !== entry.to
      || row.source.line !== entry.line || row.source.type !== entry.type || row.source.metadata !== entry.metadata
      || row.source.fold !== entry.fold || row.source.ownerKind !== entry.ownerKind) { return null; }
    const generation = bound.generation;
    let active = true;
    const current = (): boolean => active && this.available(bound, row, generation);
    return {
      get expanded() { return row.expanded; }, current,
      setExpanded: expanded => {
        if (typeof expanded !== "boolean" || !current()) { active = false; return false; }
        row.expanded = expanded; bound.remembered = true; bound.pending = true; bound.revision++;
        this.flush(bound.path, bound.persistentSource);
        return true;
      },
    };
  }

  private available(bound: Binding, row: Row | null = null, generation = bound.generation): boolean {
    if (this.bound !== bound || bound.generation !== generation || row && bound.rows.get(row.source.headerFrom) !== row) { return false; }
    let owned = false;
    try { owned = this.currentOwner(bound.path, bound.persistentSource); } catch { return false; }
    return owned && this.bound === bound && bound.generation === generation && (!row || bound.rows.get(row.source.headerFrom) === row);
  }

  /** Called after the real source listener catches up; false preserves pending in-memory intent. */
  flush(path: string, persistentSource: string): boolean {
    const bound = this.bound;
    if (!bound || !bound.pending || !this.port || bound.path !== path || bound.persistentSource !== persistentSource
      || !this.available(bound)) { return false; }
    const revision = bound.revision, generation = bound.generation;
    if (this.persistenceCurrent) {
      let permitted = false;
      try { permitted = this.persistenceCurrent(path, persistentSource); } catch { return false; }
      if (!permitted || this.bound !== bound || bound.generation !== generation || bound.revision !== revision) { return false; }
    }
    const collapsed = [...bound.rows.values()].filter(row => !row.expanded).map(row => row.source.line).sort((a, b) => a - b);
    let saved = false;
    try { saved = this.port.save(path, persistentSource, collapsed); } catch { return false; }
    if (saved && this.bound === bound && bound.generation === generation && bound.revision === revision) { bound.pending = false; }
    return saved;
  }

  synchronize(path: string, persistentSource: string): boolean { return this.flush(path, persistentSource); }
  detach(): void { this.bound = null; }
}
