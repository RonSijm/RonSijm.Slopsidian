/** RegExp is a Value, never JavaScript source. Matching uses a fuelled VM so a
 * pathological expression cannot monopolize either a worker or main-thread preview. */
export interface BaseRegExp { readonly kind: "base-regexp"; readonly source: string; readonly flags: string }
type Node = { kind: "atom"; expression: RegExp } | { kind: "sequence" | "choice"; children: Node[] }
  | { kind: "capture"; child: Node; index: number } | { kind: "repeat"; child: Node; min: number; max: number; lazy: boolean; captures: number[] }
  | { kind: "assert"; assertion: "^" | "$" | "b" | "B" } | { kind: "look"; child: Node; positive: boolean; backward: boolean }
  | { kind: "reference"; index: number | string };
type Instruction = { op: "atom"; expression: RegExp } | { op: "save"; index: number; start: boolean }
  | { op: "split"; first: number; second: number } | { op: "jump"; to: number }
  | { op: "clear"; indices: number[] } | { op: "assert"; assertion: "^" | "$" | "b" | "B" }
  | { op: "reference"; index: number } | { op: "look"; program: Instruction[]; positive: boolean; backward: boolean }
  | { op: "progress"; index: number } | { op: "mark"; index: number };
interface Compiled { program: Instruction[]; names: Map<string, number>; groups: number; lastIndex: number }
const values = new WeakMap<object, Compiled>();
export const isBaseRegExp = (value: unknown): value is BaseRegExp => value !== null && typeof value === "object" && values.has(value);
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const failure = (): Error => new Error("This regular expression exceeds the supported grammar or compilation limit.");
export class InvalidBoundedRegExpError extends Error { override readonly name = "InvalidBoundedRegExpError"; }
export class BoundedRegExpBudgetError extends Error { override readonly name = "BoundedRegExpBudgetError"; }
export interface BoundedRegExp { test(input: string, budget?: number): boolean }
/** Stateless, case-insensitive policy matching; independent of every Bases module.
 * Invalid/unsupported patterns and execution exhaustion have distinct outcomes. */
export function compileBoundedRegExp(source: string): BoundedRegExp {
  let value: BaseRegExp;
  try { value = createBaseRegExp(source, "i"); }
  catch (error) { throw new InvalidBoundedRegExpError(error instanceof Error ? error.message : String(error), { cause: error }); }
  return Object.freeze({ test(input: string, budget = 100000): boolean {
    if (typeof input !== "string" || input.length > 65536 || !Number.isSafeInteger(budget) || budget <= 0 || budget > 1000000) throw new BoundedRegExpBudgetError("Regular expression input or budget exceeds the supported limit.");
    let remaining = budget;
    try { return baseRegExpMatches(value, input, amount => { if ((remaining -= amount) < 0) throw new BoundedRegExpBudgetError("Regular expression execution budget exceeded."); }); }
    catch (error) { if (error instanceof BoundedRegExpBudgetError) throw error; throw new BoundedRegExpBudgetError(error instanceof Error ? error.message : String(error), { cause: error }); }
  } });
}

export function createBaseRegExp(source: string, flags: string): BaseRegExp {
  if (source.length > 1024) throw new Error("A Bases regular expression supports at most 1,024 characters.");
  // The host parser validates syntax and canonicalizes source/flags. It never runs
  // the user pattern. Atom tests below consume exactly one character.
  const native = new RegExp(source, flags), canonical = native.flags;
  const unicode = /[uv]/.test(canonical), atomFlags = canonical.replace(/[dgmy]/g, "");
  let position = 0, groups = 0, work = 0;
  const names = new Map<string, number>();
  const atom = (pattern: string): Node => ({ kind: "atom", expression: new RegExp("^(?:" + pattern + ")$", atomFlags) });
  const captured = (node: Node): number[] => node.kind === "capture" ? [node.index, ...captured(node.child)] : node.kind === "repeat" || node.kind === "look" ? captured(node.child) : node.kind === "sequence" || node.kind === "choice" ? node.children.flatMap(captured) : [];
  function expression(depth = 0): Node {
    if (depth > 64 || ++work > 2048) throw failure();
    const choices: Node[] = [], sequence: Node[] = [];
    while (position < source.length && source[position] !== ")") {
      if (source[position] === "|") { position++; choices.push({ kind: "sequence", children: sequence.splice(0) }); continue; }
      let item: Node, c = source[position++];
      if (c === "(") {
        let capture = true, look: { positive: boolean; backward: boolean } | null = null, name: string | null = null;
        if (source[position] === "?") {
          position++; const marker = source[position++]; capture = false;
          if (marker === "=" || marker === "!") look = { positive: marker === "=", backward: false };
          else if (marker === "<") {
            if (source[position] === "=" || source[position] === "!") look = { positive: source[position++] === "=", backward: true };
            else { const end = source.indexOf(">", position); if (end < 0) throw failure(); name = source.slice(position, end); position = end + 1; capture = true; }
          } else if (marker !== ":") throw failure();
        }
        const index = capture ? ++groups : 0;
        if (groups > 128) throw failure();
        if (name !== null) names.set(name, index);
        const child = expression(depth + 1); if (source[position++] !== ")") throw failure();
        item = look ? { kind: "look", child, ...look } : capture ? { kind: "capture", child, index } : child;
      } else if (c === "[") {
        const start = position - 1; let level = 1;
        while (position < source.length && level) {
          const next = source[position++];
          if (next === "\\") {
            // Unicode string sets can match multiple characters; they need a
            // separate VM instruction, rather than a misleading one-char test.
            if (canonical.includes("v") && source[position] === "q") throw failure();
            position++;
          } else if (canonical.includes("v") && next === "[") level++;
          else if (next === "]") level--;
        }
        if (level) throw failure(); item = atom(source.slice(start, position));
      } else if (c === "\\") {
        const start = position - 1, next = source[position++]; if (next === undefined) throw failure();
        if (next === "b" || next === "B") item = { kind: "assert", assertion: next };
        else if (/[1-9]/.test(next)) { while (/\d/.test(source[position] ?? "x")) position++; item = { kind: "reference", index: Number(source.slice(start + 1, position)) }; }
        else if (next === "k" && source[position] === "<") { const end = source.indexOf(">", ++position); if (end < 0) throw failure(); item = { kind: "reference", index: source.slice(position, end) }; position = end + 1; }
        else {
          if (next === "0" && /\d/.test(source[position] ?? "")) throw failure();
          if ((next === "p" || next === "P" || next === "u" && unicode) && source[position] === "{") { const end = source.indexOf("}", position); if (end < 0) throw failure(); position = end + 1; }
          else if (next === "u" && /^[a-f\d]{4}$/i.test(source.slice(position, position + 4))) {
            const high = parseInt(source.slice(position, position + 4), 16); position += 4;
            if (unicode && high >= 0xd800 && high <= 0xdbff && /^\\u[dD][c-fC-F][a-f\d]{2}/i.test(source.slice(position))) position += 6;
          }
          else if (next === "x" && /^[a-f\d]{2}$/i.test(source.slice(position, position + 2))) position += 2;
          else if (next === "c" && /[a-z]/i.test(source[position] ?? "")) position++;
          item = atom(source.slice(start, position));
        }
      } else if (c === "^" || c === "$") item = { kind: "assert", assertion: c };
      else if (c === ".") item = atom(".");
      else { if (unicode && /[\ud800-\udbff]/.test(c) && /[\udc00-\udfff]/.test(source[position] ?? "")) c += source[position++]; item = atom(escape(c)); }
      const quantifier = /^(?:([*+?])|\{(\d+)(?:,(\d*))?\})/.exec(source.slice(position));
      if (quantifier) {
        position += quantifier[0].length;
        const min = quantifier[1] === "+" ? 1 : quantifier[1] ? 0 : Number(quantifier[2]);
        const max = quantifier[1] === "?" ? 1 : quantifier[1] ? Infinity : quantifier[0].includes(",") ? quantifier[3] ? Number(quantifier[3]) : Infinity : min;
        if (min > 2048 || max !== Infinity && max > 2048) throw failure();
        const lazy = source[position] === "?"; if (lazy) position++;
        item = { kind: "repeat", child: item, min, max, lazy, captures: captured(item) };
      }
      sequence.push(item);
    }
    choices.push({ kind: "sequence", children: sequence }); return choices.length === 1 ? choices[0] : { kind: "choice", children: choices };
  }
  const tree = expression(); if (position !== source.length) throw failure();
  let loops = 0;
  function compile(tree: Node, backward = false): Instruction[] {
    const program: Instruction[] = [];
    function emit(node: Node): void {
      if (program.length > 16384) throw failure();
      if (node.kind === "sequence") { for (const child of backward ? [...node.children].reverse() : node.children) emit(child); }
      else if (node.kind === "choice") {
        const jumps: number[] = [];
        for (let index = 0; index < node.children.length - 1; index++) {
          const at = program.length; program.push({ op: "split", first: at + 1, second: 0 }); emit(node.children[index]);
          jumps.push(program.length); program.push({ op: "jump", to: 0 }); (program[at] as Extract<Instruction, { op: "split" }>).second = program.length;
        }
        emit(node.children.at(-1)!); for (const at of jumps) (program[at] as Extract<Instruction, { op: "jump" }>).to = program.length;
      } else if (node.kind === "capture") { program.push({ op: "save", index: node.index, start: !backward }); emit(node.child); program.push({ op: "save", index: node.index, start: backward }); }
      else if (node.kind === "repeat") {
        const iteration = (): void => { program.push({ op: "clear", indices: node.captures }); emit(node.child); };
        for (let i = 0; i < node.min; i++) iteration();
        if (node.max === Infinity) {
          const at = program.length, loop = ++loops; program.push({ op: "split", first: at + 1, second: 0 });
          program.push({ op: "mark", index: loop }); iteration(); program.push({ op: "progress", index: loop }, { op: "jump", to: at });
          const instruction = program[at] as Extract<Instruction, { op: "split" }>; instruction.second = program.length;
          if (node.lazy) [instruction.first, instruction.second] = [instruction.second, instruction.first];
        } else for (let i = node.min; i < node.max; i++) {
          const at = program.length; program.push({ op: "split", first: at + 1, second: 0 }); iteration();
          const instruction = program[at] as Extract<Instruction, { op: "split" }>; instruction.second = program.length;
          if (node.lazy) [instruction.first, instruction.second] = [instruction.second, instruction.first];
        }
      } else if (node.kind === "look") program.push({ op: "look", program: compile(node.child, node.backward), positive: node.positive, backward: node.backward });
      else if (node.kind === "reference") {
        const index = typeof node.index === "string" ? names.get(node.index) : node.index;
        if (!index || index > groups) throw failure(); program.push({ op: "reference", index });
      } else if (node.kind === "atom") program.push({ op: "atom", expression: node.expression });
      else if (node.kind === "assert") program.push({ op: "assert", assertion: node.assertion });
    }
    emit(tree); return program;
  }
  const value: BaseRegExp = Object.freeze({ kind: "base-regexp", source: native.source, flags: canonical });
  values.set(value, { program: compile(tree), names, groups, lastIndex: 0 }); return value;
}

interface State { pc: number; at: number; captures: (number | undefined)[]; progress: Map<number, number> }
interface Match { index: number; end: number; captures: (string | undefined)[]; names: Map<string, number> }
function execute(value: BaseRegExp, input: string, spend: (amount: number) => void): Match | null {
  const compiled = values.get(value)!;
  const unicode = /[uv]/.test(value.flags), backwardCharacter = (at: number): number => unicode && at > 1 && /[\udc00-\udfff]/.test(input[at - 1]) && /[\ud800-\udbff]/.test(input[at - 2]) ? at - 2 : at - 1;
  const next = (at: number): number => at + (unicode && (input.codePointAt(at) ?? 0) > 65535 ? 2 : 1);
  const word = new RegExp("^\\w$", value.flags.includes("i") ? unicode ? "iu" : "i" : "");
  function run(program: Instruction[], start: number, captures: (number | undefined)[], backward = false, depth = 0): State | null {
    if (depth > 64) throw new Error("A regular expression exceeds the assertion nesting limit.");
    const stack: State[] = [{ pc: 0, at: start, captures, progress: new Map() }];
    while (stack.length) {
      if (stack.length > 4096) throw new Error("A regular expression exceeds its backtracking budget.");
      const state = stack.pop()!;
      if (state.pc === program.length) return state;
      while (state.pc < program.length) {
        spend(1); const instruction = program[state.pc++], at = state.at;
        if (instruction.op === "jump") state.pc = instruction.to;
        else if (instruction.op === "split") { stack.push({ pc: instruction.second, at, captures: state.captures.slice(), progress: new Map(state.progress) }); state.pc = instruction.first; }
        else if (instruction.op === "save") state.captures[instruction.index * 2 + (instruction.start ? 0 : 1)] = at;
        else if (instruction.op === "clear") for (const index of instruction.indices) { state.captures[index * 2] = undefined; state.captures[index * 2 + 1] = undefined; }
        else if (instruction.op === "mark") state.progress.set(instruction.index, at);
        else if (instruction.op === "progress") { if (state.progress.get(instruction.index) === at) break; state.progress.set(instruction.index, at); }
        else if (instruction.op === "assert") {
          const line = (c: string): boolean => /[\r\n\u2028\u2029]/.test(c);
          const boundary = word.test(input.slice(Math.max(0, backwardCharacter(at)), at)) !== word.test(input.slice(at, next(at)));
          if (!(instruction.assertion === "^" ? at === 0 || value.flags.includes("m") && line(input[at - 1] ?? "") : instruction.assertion === "$" ? at === input.length || value.flags.includes("m") && line(input[at] ?? "") : instruction.assertion === "b" ? boundary : !boundary)) break;
        } else if (instruction.op === "look") {
          const result = run(instruction.program, at, state.captures.slice(), instruction.backward, depth + 1);
          if (Boolean(result) !== instruction.positive) break;
          if (result && instruction.positive) state.captures = result.captures;
        } else if (instruction.op === "reference") {
          const from = state.captures[instruction.index * 2], to = state.captures[instruction.index * 2 + 1];
          const reference = from === undefined || to === undefined ? "" : input.slice(from, to), end = backward ? at - reference.length : at + reference.length;
          const actual = backward ? input.slice(end, at) : input.slice(at, end); spend(reference.length);
          if (end < 0 || !(value.flags.includes("i") ? new RegExp("^(?:" + escape(reference) + ")$", unicode ? "iu" : "i").test(actual) : reference === actual)) break;
          state.at = end;
        } else {
          if (backward ? at <= 0 : at >= input.length) break;
          const end = backward ? backwardCharacter(at) : next(at), character = backward ? input.slice(end, at) : input.slice(at, end);
          if (!instruction.expression.test(character)) break; state.at = end;
        }
        if (state.pc === program.length) return state;
      }
      if (!program.length) return state;
    }
    return null;
  }
  const stateful = /[gy]/.test(value.flags);
  let start = stateful ? compiled.lastIndex : 0;
  if (unicode && start > 0 && start < input.length && /[\udc00-\udfff]/.test(input[start]) && /[\ud800-\udbff]/.test(input[start - 1])) start--;
  for (let at = start; at <= input.length; at = next(at)) {
    spend(1); const state = run(compiled.program, at, []);
    if (state) {
      if (stateful) compiled.lastIndex = state.at;
      return { index: at, end: state.at, captures: Array.from({ length: compiled.groups }, (_, index) => {
        const from = state.captures[(index + 1) * 2], to = state.captures[(index + 1) * 2 + 1]; return from === undefined || to === undefined ? undefined : input.slice(from, to);
      }), names: compiled.names };
    }
    if (value.flags.includes("y")) break;
  }
  if (stateful) compiled.lastIndex = 0; return null;
}
export function baseRegExpMatches(value: BaseRegExp, input: string, spend: (amount: number) => void): boolean { return execute(value, input, spend) !== null; }
export function baseRegExpReplace(value: BaseRegExp, input: string, replacement: string, spend: (amount: number) => void): string {
  const compiled = values.get(value)!, global = value.flags.includes("g"), matches: Match[] = [];
  if (global) compiled.lastIndex = 0;
  do {
    const match = execute(value, input, spend); if (!match) break; matches.push(match);
    if (global && match.end === match.index) compiled.lastIndex = match.end + (/[uv]/.test(value.flags) && (input.codePointAt(match.end) ?? 0) > 65535 ? 2 : 1);
  } while (global);
  let result = "", from = 0;
  for (const match of matches) {
    const changed = replacement.replace(/\$(\$|&|\x60|'|<[^>]*>|\d{1,2})/g, (original, key: string) => {
      if (key === "$") return "$"; if (key === "&") return input.slice(match.index, match.end);
      if (key === "\x60") return input.slice(0, match.index); if (key === "'") return input.slice(match.end);
      if (key[0] === "<") return match.names.size ? match.captures[(match.names.get(key.slice(1, -1)) ?? 0) - 1] ?? "" : original;
      let index = Number(key); if (index && index <= match.captures.length) return match.captures[index - 1] ?? "";
      index = Number(key[0]); return key.length === 2 && index && index <= match.captures.length ? (match.captures[index - 1] ?? "") + key[1] : original;
    });
    spend(changed.length); result += input.slice(from, match.index) + changed; from = match.end;
    if (result.length > 65536) throw new Error("A formula string exceeds 65,536 characters.");
  }
  return result + input.slice(from);
}
