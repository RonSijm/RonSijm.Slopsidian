var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});

// client/bases-model.ts
import { isMap, isScalar, parseDocument, visit } from "yaml";

// client/bases-expression.ts
import moment2 from "moment";

// client/bounded-regexp.ts
var values = /* @__PURE__ */ new WeakMap();
var isBaseRegExp = (value) => value !== null && typeof value === "object" && values.has(value);
var escape = (text3) => text3.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var failure = () => new Error("This regular expression exceeds the supported grammar or compilation limit.");
function createBaseRegExp(source, flags) {
  if (source.length > 1024) throw new Error("A Bases regular expression supports at most 1,024 characters.");
  const native = new RegExp(source, flags), canonical2 = native.flags;
  const unicode = /[uv]/.test(canonical2), atomFlags = canonical2.replace(/[dgmy]/g, "");
  let position = 0, groups = 0, work = 0;
  const names = /* @__PURE__ */ new Map();
  const atom = (pattern) => ({ kind: "atom", expression: new RegExp("^(?:" + pattern + ")$", atomFlags) });
  const captured = (node) => node.kind === "capture" ? [node.index, ...captured(node.child)] : node.kind === "repeat" || node.kind === "look" ? captured(node.child) : node.kind === "sequence" || node.kind === "choice" ? node.children.flatMap(captured) : [];
  function expression(depth = 0) {
    if (depth > 64 || ++work > 2048) throw failure();
    const choices = [], sequence = [];
    while (position < source.length && source[position] !== ")") {
      if (source[position] === "|") {
        position++;
        choices.push({ kind: "sequence", children: sequence.splice(0) });
        continue;
      }
      let item, c = source[position++];
      if (c === "(") {
        let capture = true, look = null, name = null;
        if (source[position] === "?") {
          position++;
          const marker = source[position++];
          capture = false;
          if (marker === "=" || marker === "!") look = { positive: marker === "=", backward: false };
          else if (marker === "<") {
            if (source[position] === "=" || source[position] === "!") look = { positive: source[position++] === "=", backward: true };
            else {
              const end = source.indexOf(">", position);
              if (end < 0) throw failure();
              name = source.slice(position, end);
              position = end + 1;
              capture = true;
            }
          } else if (marker !== ":") throw failure();
        }
        const index = capture ? ++groups : 0;
        if (groups > 128) throw failure();
        if (name !== null) names.set(name, index);
        const child = expression(depth + 1);
        if (source[position++] !== ")") throw failure();
        item = look ? { kind: "look", child, ...look } : capture ? { kind: "capture", child, index } : child;
      } else if (c === "[") {
        const start = position - 1;
        let level = 1;
        while (position < source.length && level) {
          const next = source[position++];
          if (next === "\\") {
            if (canonical2.includes("v") && source[position] === "q") throw failure();
            position++;
          } else if (canonical2.includes("v") && next === "[") level++;
          else if (next === "]") level--;
        }
        if (level) throw failure();
        item = atom(source.slice(start, position));
      } else if (c === "\\") {
        const start = position - 1, next = source[position++];
        if (next === void 0) throw failure();
        if (next === "b" || next === "B") item = { kind: "assert", assertion: next };
        else if (/[1-9]/.test(next)) {
          while (/\d/.test(source[position] ?? "x")) position++;
          item = { kind: "reference", index: Number(source.slice(start + 1, position)) };
        } else if (next === "k" && source[position] === "<") {
          const end = source.indexOf(">", ++position);
          if (end < 0) throw failure();
          item = { kind: "reference", index: source.slice(position, end) };
          position = end + 1;
        } else {
          if (next === "0" && /\d/.test(source[position] ?? "")) throw failure();
          if ((next === "p" || next === "P" || next === "u" && unicode) && source[position] === "{") {
            const end = source.indexOf("}", position);
            if (end < 0) throw failure();
            position = end + 1;
          } else if (next === "u" && /^[a-f\d]{4}$/i.test(source.slice(position, position + 4))) {
            const high = parseInt(source.slice(position, position + 4), 16);
            position += 4;
            if (unicode && high >= 55296 && high <= 56319 && /^\\u[dD][c-fC-F][a-f\d]{2}/i.test(source.slice(position))) position += 6;
          } else if (next === "x" && /^[a-f\d]{2}$/i.test(source.slice(position, position + 2))) position += 2;
          else if (next === "c" && /[a-z]/i.test(source[position] ?? "")) position++;
          item = atom(source.slice(start, position));
        }
      } else if (c === "^" || c === "$") item = { kind: "assert", assertion: c };
      else if (c === ".") item = atom(".");
      else {
        if (unicode && /[\ud800-\udbff]/.test(c) && /[\udc00-\udfff]/.test(source[position] ?? "")) c += source[position++];
        item = atom(escape(c));
      }
      const quantifier = /^(?:([*+?])|\{(\d+)(?:,(\d*))?\})/.exec(source.slice(position));
      if (quantifier) {
        position += quantifier[0].length;
        const min = quantifier[1] === "+" ? 1 : quantifier[1] ? 0 : Number(quantifier[2]);
        const max = quantifier[1] === "?" ? 1 : quantifier[1] ? Infinity : quantifier[0].includes(",") ? quantifier[3] ? Number(quantifier[3]) : Infinity : min;
        if (min > 2048 || max !== Infinity && max > 2048) throw failure();
        const lazy = source[position] === "?";
        if (lazy) position++;
        item = { kind: "repeat", child: item, min, max, lazy, captures: captured(item) };
      }
      sequence.push(item);
    }
    choices.push({ kind: "sequence", children: sequence });
    return choices.length === 1 ? choices[0] : { kind: "choice", children: choices };
  }
  const tree = expression();
  if (position !== source.length) throw failure();
  let loops = 0;
  function compile(tree2, backward = false) {
    const program = [];
    function emit(node) {
      if (program.length > 16384) throw failure();
      if (node.kind === "sequence") {
        for (const child of backward ? [...node.children].reverse() : node.children) emit(child);
      } else if (node.kind === "choice") {
        const jumps = [];
        for (let index = 0; index < node.children.length - 1; index++) {
          const at = program.length;
          program.push({ op: "split", first: at + 1, second: 0 });
          emit(node.children[index]);
          jumps.push(program.length);
          program.push({ op: "jump", to: 0 });
          program[at].second = program.length;
        }
        emit(node.children.at(-1));
        for (const at of jumps) program[at].to = program.length;
      } else if (node.kind === "capture") {
        program.push({ op: "save", index: node.index, start: !backward });
        emit(node.child);
        program.push({ op: "save", index: node.index, start: backward });
      } else if (node.kind === "repeat") {
        const iteration = () => {
          program.push({ op: "clear", indices: node.captures });
          emit(node.child);
        };
        for (let i = 0; i < node.min; i++) iteration();
        if (node.max === Infinity) {
          const at = program.length, loop = ++loops;
          program.push({ op: "split", first: at + 1, second: 0 });
          program.push({ op: "mark", index: loop });
          iteration();
          program.push({ op: "progress", index: loop }, { op: "jump", to: at });
          const instruction = program[at];
          instruction.second = program.length;
          if (node.lazy) [instruction.first, instruction.second] = [instruction.second, instruction.first];
        } else for (let i = node.min; i < node.max; i++) {
          const at = program.length;
          program.push({ op: "split", first: at + 1, second: 0 });
          iteration();
          const instruction = program[at];
          instruction.second = program.length;
          if (node.lazy) [instruction.first, instruction.second] = [instruction.second, instruction.first];
        }
      } else if (node.kind === "look") program.push({ op: "look", program: compile(node.child, node.backward), positive: node.positive, backward: node.backward });
      else if (node.kind === "reference") {
        const index = typeof node.index === "string" ? names.get(node.index) : node.index;
        if (!index || index > groups) throw failure();
        program.push({ op: "reference", index });
      } else if (node.kind === "atom") program.push({ op: "atom", expression: node.expression });
      else if (node.kind === "assert") program.push({ op: "assert", assertion: node.assertion });
    }
    emit(tree2);
    return program;
  }
  const value = Object.freeze({ kind: "base-regexp", source: native.source, flags: canonical2 });
  values.set(value, { program: compile(tree), names, groups, lastIndex: 0 });
  return value;
}
function execute(value, input, spend) {
  const compiled = values.get(value);
  const unicode = /[uv]/.test(value.flags), backwardCharacter = (at) => unicode && at > 1 && /[\udc00-\udfff]/.test(input[at - 1]) && /[\ud800-\udbff]/.test(input[at - 2]) ? at - 2 : at - 1;
  const next = (at) => at + (unicode && (input.codePointAt(at) ?? 0) > 65535 ? 2 : 1);
  const word = new RegExp("^\\w$", value.flags.includes("i") ? unicode ? "iu" : "i" : "");
  function run(program, start2, captures, backward = false, depth = 0) {
    if (depth > 64) throw new Error("A regular expression exceeds the assertion nesting limit.");
    const stack = [{ pc: 0, at: start2, captures, progress: /* @__PURE__ */ new Map() }];
    while (stack.length) {
      if (stack.length > 4096) throw new Error("A regular expression exceeds its backtracking budget.");
      const state = stack.pop();
      if (state.pc === program.length) return state;
      while (state.pc < program.length) {
        spend(1);
        const instruction = program[state.pc++], at = state.at;
        if (instruction.op === "jump") state.pc = instruction.to;
        else if (instruction.op === "split") {
          stack.push({ pc: instruction.second, at, captures: state.captures.slice(), progress: new Map(state.progress) });
          state.pc = instruction.first;
        } else if (instruction.op === "save") state.captures[instruction.index * 2 + (instruction.start ? 0 : 1)] = at;
        else if (instruction.op === "clear") for (const index of instruction.indices) {
          state.captures[index * 2] = void 0;
          state.captures[index * 2 + 1] = void 0;
        }
        else if (instruction.op === "mark") state.progress.set(instruction.index, at);
        else if (instruction.op === "progress") {
          if (state.progress.get(instruction.index) === at) break;
          state.progress.set(instruction.index, at);
        } else if (instruction.op === "assert") {
          const line = (c) => /[\r\n\u2028\u2029]/.test(c);
          const boundary = word.test(input.slice(Math.max(0, backwardCharacter(at)), at)) !== word.test(input.slice(at, next(at)));
          if (!(instruction.assertion === "^" ? at === 0 || value.flags.includes("m") && line(input[at - 1] ?? "") : instruction.assertion === "$" ? at === input.length || value.flags.includes("m") && line(input[at] ?? "") : instruction.assertion === "b" ? boundary : !boundary)) break;
        } else if (instruction.op === "look") {
          const result = run(instruction.program, at, state.captures.slice(), instruction.backward, depth + 1);
          if (Boolean(result) !== instruction.positive) break;
          if (result && instruction.positive) state.captures = result.captures;
        } else if (instruction.op === "reference") {
          const from = state.captures[instruction.index * 2], to = state.captures[instruction.index * 2 + 1];
          const reference = from === void 0 || to === void 0 ? "" : input.slice(from, to), end = backward ? at - reference.length : at + reference.length;
          const actual = backward ? input.slice(end, at) : input.slice(at, end);
          spend(reference.length);
          if (end < 0 || !(value.flags.includes("i") ? new RegExp("^(?:" + escape(reference) + ")$", unicode ? "iu" : "i").test(actual) : reference === actual)) break;
          state.at = end;
        } else {
          if (backward ? at <= 0 : at >= input.length) break;
          const end = backward ? backwardCharacter(at) : next(at), character = backward ? input.slice(end, at) : input.slice(at, end);
          if (!instruction.expression.test(character)) break;
          state.at = end;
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
    spend(1);
    const state = run(compiled.program, at, []);
    if (state) {
      if (stateful) compiled.lastIndex = state.at;
      return { index: at, end: state.at, captures: Array.from({ length: compiled.groups }, (_, index) => {
        const from = state.captures[(index + 1) * 2], to = state.captures[(index + 1) * 2 + 1];
        return from === void 0 || to === void 0 ? void 0 : input.slice(from, to);
      }), names: compiled.names };
    }
    if (value.flags.includes("y")) break;
  }
  if (stateful) compiled.lastIndex = 0;
  return null;
}
function baseRegExpMatches(value, input, spend) {
  return execute(value, input, spend) !== null;
}
function baseRegExpReplace(value, input, replacement, spend) {
  const compiled = values.get(value), global = value.flags.includes("g"), matches = [];
  if (global) compiled.lastIndex = 0;
  do {
    const match = execute(value, input, spend);
    if (!match) break;
    matches.push(match);
    if (global && match.end === match.index) compiled.lastIndex = match.end + (/[uv]/.test(value.flags) && (input.codePointAt(match.end) ?? 0) > 65535 ? 2 : 1);
  } while (global);
  let result = "", from = 0;
  for (const match of matches) {
    const changed = replacement.replace(/\$(\$|&|\x60|'|<[^>]*>|\d{1,2})/g, (original, key) => {
      if (key === "$") return "$";
      if (key === "&") return input.slice(match.index, match.end);
      if (key === "`") return input.slice(0, match.index);
      if (key === "'") return input.slice(match.end);
      if (key[0] === "<") return match.names.size ? match.captures[(match.names.get(key.slice(1, -1)) ?? 0) - 1] ?? "" : original;
      let index = Number(key);
      if (index && index <= match.captures.length) return match.captures[index - 1] ?? "";
      index = Number(key[0]);
      return key.length === 2 && index && index <= match.captures.length ? (match.captures[index - 1] ?? "") + key[1] : original;
    });
    spend(changed.length);
    result += input.slice(from, match.index) + changed;
    from = match.end;
    if (result.length > 65536) throw new Error("A formula string exceeds 65,536 characters.");
  }
  return result + input.slice(from);
}

// client/bases-rich-values.ts
var richValues = /* @__PURE__ */ new WeakSet();
function createBaseRichValue(type, data) {
  const value = Object.freeze({ kind: "base-rich", type, data });
  richValues.add(value);
  return value;
}
var isBaseRichValue = (value) => value !== null && typeof value === "object" && richValues.has(value);
var baseImageIsLocal = (data) => data.startsWith("./") || data.startsWith("../") || !data.includes(":");
var baseRichText = (value) => value.type === "image" ? baseImageIsLocal(value.data) ? "![[" + value.data + "]]" : "![](" + value.data + ")" : value.data;
function escapeBaseHtml(data) {
  return data.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

// client/bases-duration.ts
import moment from "moment";
var baseDurationFields = ["years", "months", "days", "hours", "minutes", "seconds", "milliseconds"];
var values2 = /* @__PURE__ */ new WeakMap();
var finite = (value) => {
  if (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) throw new Error("A duration needs finite, safely representable components.");
  return value;
};
var isBaseDuration = (value) => value !== null && typeof value === "object" && values2.has(value);
function createBaseDuration(parts, now) {
  if (parts.length !== baseDurationFields.length) throw new Error("A duration needs seven components.");
  const value = Object.freeze({ kind: "base-duration", ...Object.fromEntries(baseDurationFields.map((key, index) => [key, finite(parts[index])])) });
  values2.set(value, finite(now));
  return value;
}
function parseBaseDuration(text3, now) {
  const iso = /P(?:([.,\d]+)Y)?(?:([.,\d]+)M)?(?:([.,\d]+)W)?(?:([.,\d]+)D)?T(?:([.,\d]+)H)?(?:([.,\d]+)M)?(?:([.,\d]+)S)?/.exec(text3);
  if (iso) {
    const part = (index2) => iso[index2] === void 0 ? 0 : finite(parseInt(iso[index2]));
    return createBaseDuration([part(1), part(2), finite(7 * part(3) + part(4)), part(5), part(6), part(7), 0], now);
  }
  const short = /^(-?\d+) ?([dhmswMy]|(?:second|minute|hour|day|week|month|year)[s]?)$/.exec(text3);
  if (!short) return null;
  const amount = finite(Number(short[1])), unit = short[2], parts = [0, 0, 0, 0, 0, 0, 0];
  const index = /^(y|years?)$/.test(unit) ? 0 : /^(M|months?)$/.test(unit) ? 1 : /^(d|days?|w|weeks?)$/.test(unit) ? 2 : /^(h|hours?)$/.test(unit) ? 3 : /^(m|minutes?)$/.test(unit) ? 4 : 5;
  parts[index] = /^(w|weeks?)$/.test(unit) ? finite(amount * 7) : amount;
  return createBaseDuration(parts, now);
}
var baseDurationTruthy = (value) => baseDurationFields.some((key) => value[key] !== 0);
var baseDurationEqual = (left, right) => baseDurationFields.every((key) => left[key] === right[key]);
var baseDurationText = (value) => moment.duration({ years: value.years, months: value.months, days: value.days, hours: value.hours, minutes: value.minutes, seconds: value.seconds, milliseconds: value.milliseconds }).humanize();
function addBaseDuration(value, milliseconds, time, subtract = false) {
  const date = new Date(finite(milliseconds)), sign = subtract ? -1 : 1;
  if (value.years !== 0) date.setFullYear(date.getFullYear() + sign * value.years);
  if (value.months !== 0) date.setMonth(date.getMonth() + sign * value.months);
  if (value.days !== 0) date.setDate(date.getDate() + sign * value.days);
  if (value.hours !== 0) {
    date.setHours(date.getHours() + sign * value.hours);
    time = true;
  }
  if (value.minutes !== 0) {
    date.setMinutes(date.getMinutes() + sign * value.minutes);
    time = true;
  }
  if (value.seconds !== 0) {
    date.setSeconds(date.getSeconds() + sign * value.seconds);
    time = true;
  }
  if (value.milliseconds !== 0) {
    date.setMilliseconds(date.getMilliseconds() + sign * value.milliseconds);
    time = true;
  }
  return { milliseconds: finite(date.getTime()), time };
}
var pivot = (value, now) => now ?? values2.get(value);
var baseDurationClock = (value) => pivot(value);
function baseDurationMilliseconds(value, now) {
  const start = pivot(value, now);
  return finite(addBaseDuration(value, start, true).milliseconds - start);
}
function baseDurationUnit(value, unit, now) {
  const start = pivot(value, now), end = addBaseDuration(value, start, true).milliseconds;
  return finite(moment(end).diff(moment(start), unit, true));
}
var combineBaseDurations = (left, right, subtract, now) => createBaseDuration(baseDurationFields.map((key) => left[key] + (subtract ? -1 : 1) * right[key]), now);
var scaleBaseDuration = (value, scale, now) => createBaseDuration(baseDurationFields.map((key) => value[key] * finite(scale)), now);

// client/bases-link-resolver.ts
function createBaseLinkResolver(files) {
  const index = /* @__PURE__ */ new Map(), byPath = /* @__PURE__ */ new Map();
  const basename = (path) => path.slice(path.lastIndexOf("/") + 1);
  const parent = (path) => path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
  for (const file of files) {
    const entry = { file, path: file.path, key: file.path.toLowerCase() }, name = basename(entry.key);
    let entries = index.get(name);
    if (!entries) {
      entries = [];
      index.set(name, entries);
    }
    entries.push(entry);
    byPath.set(entry.path, entry);
  }
  const current = (entry) => entry.file.path === entry.path;
  return (path, source, spend = () => {
  }) => {
    if (path === "" && source) {
      const entry = byPath.get(source);
      return entry && current(entry) ? [entry.file] : [];
    }
    let key = path.toLowerCase(), name = basename(key), candidates = name.includes(".") ? index.get(name) : void 0;
    if (!candidates) {
      key = (path + ".md").toLowerCase();
      name = basename(key);
      candidates = index.get(name);
    }
    if (!candidates) return [];
    if (name === key && candidates.length === 1) {
      spend(1);
      return current(candidates[0]) ? [candidates[0].file] : [];
    }
    let folder = parent(source).toLowerCase();
    if (key.startsWith("./") || key.startsWith("../")) {
      if (key.startsWith("./../")) key = key.slice(2);
      if (key.startsWith("./")) {
        if (folder) folder += "/";
        key = folder + key.slice(2);
      } else {
        while (key.startsWith("../")) {
          spend(1);
          key = key.slice(3);
          folder = parent(folder);
        }
        if (folder) folder += "/";
        key = folder + key;
      }
      for (const entry of candidates) {
        spend(1);
        if (current(entry) && entry.key === key) return [entry.file];
      }
    }
    if (key.startsWith("/")) key = key.slice(1);
    for (const entry of candidates) {
      spend(1);
      if (current(entry) && entry.key === key) return [entry.file];
    }
    if (path.startsWith("/")) return [];
    const nearby = [], elsewhere = [];
    for (const entry of candidates) {
      spend(1);
      if (current(entry) && entry.key.endsWith(key)) (entry.key.startsWith(folder) ? nearby : elsewhere).push(entry);
    }
    const sort = (left, right) => {
      spend(1);
      return left.path.length - right.path.length;
    };
    return nearby.sort(sort).concat(elsewhere.sort(sort)).map((entry) => entry.file);
  };
}
var baseLinkpath = (path) => path.includes("#") ? path.slice(0, path.indexOf("#")) : path;

// client/bases-call-signatures.ts
var required = (...types) => ({ types });
var optional = (...types) => ({ types, optional: true });
var variadic = (...types) => ({ types, variadic: true });
var dataValue = { types: ["Any"], nullable: false };
var signatures = (definitions) => new Map(Object.entries(definitions).map(([name, parameters]) => [name.toLowerCase(), { name, parameters }]));
var globals = signatures({
  now: [],
  today: [],
  random: [],
  date: [required("String", "Date")],
  duration: [required("String")],
  number: [dataValue],
  list: [dataValue],
  min: [variadic("Number")],
  max: [variadic("Number")],
  link: [required("String", "File"), optional("Any")],
  if: [required("Boolean"), required("Any"), optional("Any")],
  file: [required("String", "Link", "File")],
  image: [required("String", "File", "Link", "URL")],
  icon: [required("String")],
  html: [required("String")],
  escapeHTML: [required("String")]
});
var common = signatures({ toString: [], isTruthy: [], isType: [required("String")] });
var methods = /* @__PURE__ */ new Map([
  ["Null", signatures({ isEmpty: [] })],
  ["Tag", signatures({ matches: [required("String")] })],
  ["RegExp", signatures({ matches: [required("String")] })],
  ["Link", signatures({ linksTo: [required("File")], asFile: [] })],
  ["String", signatures({
    startsWith: [required("String")],
    endsWith: [required("String")],
    trim: [],
    title: [],
    isEmpty: [],
    replace: [required("String", "RegExp"), required("String")],
    reverse: [],
    lower: [],
    split: [required("String"), optional("Number")],
    contains: [required("String")],
    containsAny: [variadic("String")],
    containsAll: [variadic("String")],
    slice: [required("Number"), optional("Number")],
    repeat: [required("Number")]
  })],
  ["Number", signatures({ round: [optional("Number")], ceil: [], floor: [], abs: [], toFixed: [required("Number")], isEmpty: [] })],
  ["List", signatures({
    isEmpty: [],
    earliest: [],
    latest: [],
    median: [],
    mean: [],
    max: [],
    min: [],
    sum: [],
    stddev: [],
    join: [required("String")],
    reverse: [],
    flat: [],
    unique: [],
    contains: [required("Any")],
    containsAny: [variadic("Any")],
    containsAll: [variadic("Any")],
    slice: [required("Number"), optional("Number")],
    sort: [],
    map: [required("Any")],
    filter: [required("Boolean")],
    reduce: [required("Any"), required("Any")]
  })],
  ["Object", signatures({ isEmpty: [], keys: [], values: [], map: [required("Any")], filter: [required("Boolean")] })],
  ["Date", signatures({ format: [required("String")], date: [], time: [], relative: [], isEmpty: [] })],
  ["File", signatures({ asLink: [optional("Any")], hasLink: [required("File", "Link", "String")], inFolder: [required("String")], hasTag: [variadic("String")], hasProperty: [required("String")] })]
]);
function baseGlobalSignature(name) {
  return globals.get(name.toLowerCase()) ?? null;
}
function baseMethodSignature(type, name) {
  const key = name.toLowerCase();
  return methods.get(type)?.get(key) ?? (type === "ThisFile" ? methods.get("File")?.get(key) : ["Link", "URL", "Tag", "Image", "HTML"].includes(type) ? methods.get("String")?.get(key) : void 0) ?? common.get(key) ?? null;
}

// client/bases-value-collections.ts
var states = /* @__PURE__ */ new WeakMap();
function baseOwnData(value, key) {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  if (!descriptor) return void 0;
  if (!Object.hasOwn(descriptor, "value")) throw new Error("Accessor properties are unavailable in Bases metadata.");
  return descriptor.value;
}
var put = (value, key, item) => {
  Object.defineProperty(value, key, { value: item, writable: true, enumerable: true, configurable: true });
};
function createBaseCollection(value, convert, spend) {
  const result = Array.isArray(value) ? new Array(value.length) : {};
  const keys = Object.keys(value).filter((key) => !Array.isArray(value) || /^(0|[1-9]\d*)$/.test(key) && Number(key) < value.length);
  spend(keys.length);
  for (const key of keys) put(result, key, baseOwnData(value, key));
  states.set(result, { evaluated: /* @__PURE__ */ new Set(), convert });
  return result;
}
function readBaseCollection(value, key) {
  const name = String(key), item = baseOwnData(value, name), state = states.get(value);
  if (!state || state.evaluated.has(name)) return item ?? null;
  if (Array.isArray(value) && item == null) return null;
  if (!Object.hasOwn(value, name)) return null;
  const converted = state.convert(name, item);
  put(value, name, converted);
  state.evaluated.add(name);
  return converted;
}
function baseCollectionEntry(value, key, raw = false) {
  const name = String(key), state = states.get(value);
  return { value: baseOwnData(value, name), evaluated: state ? state.evaluated.has(name) : !raw };
}
function deriveBaseList(entries, convert) {
  const result = entries.map((entry) => entry.value), evaluated = /* @__PURE__ */ new Set();
  entries.forEach((entry, index) => {
    if (entry.evaluated) evaluated.add(String(index));
  });
  states.set(result, { evaluated, convert });
  return result;
}

// client/bases-special-strings.ts
var urls = /* @__PURE__ */ new WeakSet();
var tags = /* @__PURE__ */ new WeakSet();
var tagLists = /* @__PURE__ */ new WeakSet();
function createBaseUrl(url, display = null) {
  const value = { kind: "base-url", url, display: display ?? null };
  urls.add(value);
  return value;
}
var normalizeBaseTag = (value) => value.startsWith("#") ? value : "#" + value;
function createBaseTag(tag) {
  const value = { kind: "base-tag", tag: normalizeBaseTag(tag) };
  tags.add(value);
  return value;
}
function createBaseTagList(values3) {
  const value = values3.map(createBaseTag);
  tagLists.add(value);
  return value;
}
var isBaseTagList = (value) => tagLists.has(value);
var localBaseStringKind = (value) => urls.has(value) ? "url" : tags.has(value) ? "tag" : null;
function matchesBaseTag(value, query) {
  const tag = value.tag.toLowerCase(), parent = normalizeBaseTag(query).toLowerCase();
  return tag.startsWith(parent) && (tag.length === parent.length || tag.charAt(parent.length) === "/");
}
function validBaseUrl(value, metadata = false) {
  if (metadata && value.includes(" ")) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

// client/bases-expression.ts
var formulaNamespaces = /* @__PURE__ */ new WeakMap();
var isBaseFormulas = (value) => value !== null && typeof value === "object" && formulaNamespaces.has(value);
var forbidden = /* @__PURE__ */ new Set(["__proto__", "prototype", "constructor"]);
var runtimeGlobals = /* @__PURE__ */ new Set(["globalthis"]);
var collectionCollator = new Intl.Collator(void 0, { usage: "sort", sensitivity: "base", numeric: true });
var precedence = { "||": 1, "&&": 2, "==": 3, "!=": 3, ">": 4, "<": 4, ">=": 4, "<=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
var own = (value, key) => baseOwnData(value, key) ?? null;
var metadataObjects = /* @__PURE__ */ new WeakSet();
var localNotes = /* @__PURE__ */ new WeakMap();
var localEvaluators = /* @__PURE__ */ new WeakMap();
var tagged = (value, kind) => value !== null && typeof value === "object" && !metadataObjects.has(value) && own(value, "kind") === kind;
var isBaseDate = (value) => tagged(value, "base-date");
var isBaseLink = (value) => tagged(value, "base-link");
var isBaseUrl = (value) => tagged(value, "base-url");
var isBaseTag = (value) => tagged(value, "base-tag");
var baseStringData = (value) => typeof value === "string" ? value : isBaseLink(value) ? value.path : isBaseUrl(value) ? value.url : isBaseTag(value) ? value.tag : isBaseRichValue(value) ? value.data : null;
var contextFiles = /* @__PURE__ */ new WeakSet();
var inferenceFrames = /* @__PURE__ */ new WeakMap();
var fileValues = /* @__PURE__ */ new WeakSet();
var fileValue = (file, contextual = false) => {
  const value = { kind: "base-file", file };
  fileValues.add(value);
  if (contextual) contextFiles.add(value);
  return value;
};
var dateTimes = /* @__PURE__ */ new WeakMap();
var relativeDates = /* @__PURE__ */ new WeakMap();
var dateValue = (milliseconds, time = true) => {
  const value = { kind: "base-date", milliseconds };
  dateTimes.set(value, time);
  return value;
};
var baseDateIncludesTime = (value) => dateTimes.get(value) ?? true;
var baseDateText = (value) => relativeDates.has(value) ? moment2(value.milliseconds).from(moment2(relativeDates.get(value))) : moment2(value.milliseconds).format(baseDateIncludesTime(value) ? "YYYY-MM-DD[T]HH:mm:ss" : "YYYY-MM-DD");
var linkDisplays = /* @__PURE__ */ new WeakMap();
var linkSources = /* @__PURE__ */ new WeakMap();
var linkValue = (path, display, alias, source = "") => {
  const value = { kind: "base-link", path, display };
  linkDisplays.set(value, alias ?? null);
  linkSources.set(value, source);
  return value;
};
var localBaseValueKind = (value) => isBaseDuration(value) ? "duration" : dateTimes.has(value) ? "date" : linkDisplays.has(value) ? "link" : fileValues.has(value) ? "file" : isBaseRichValue(value) ? value.type : isBaseRegExp(value) ? "regexp" : isBaseFormulas(value) ? "formulas" : localBaseStringKind(value);
var BaseEvaluationTypeError = class extends Error {
};
function finite2(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) {
    throw new Error("Expected a finite, safely representable number.");
  }
  return value;
}
function string(value) {
  if (typeof value !== "string") {
    throw new BaseEvaluationTypeError("Expected a string.");
  }
  if (value.length > 65536) {
    throw new Error("A formula string exceeds 65,536 characters.");
  }
  return value;
}
function scalarText(value) {
  return value == null ? "" : baseValueString(value);
}
function tokens(source, validateNumber) {
  if (typeof source !== "string" || source.length > 4096) {
    throw new Error("A formula must be a string of at most 4,096 characters.");
  }
  const result = [];
  let position = 0;
  while (position < source.length) {
    if (/\s/.test(source[position])) {
      position++;
      continue;
    }
    const offset = position;
    const quote = source[position];
    const previous = result.at(-1), regexpPosition = !previous || previous.type === "symbol" && !["}", ")", "]", "."].includes(previous.text);
    if (quote === "/" && regexpPosition) {
      position++;
      let inClass = false, closed = false;
      const start = position;
      while (position < source.length) {
        const c = source[position++];
        if (/[\r\n\u2028\u2029]/.test(c)) throw new Error("Unclosed regular expression at character " + offset + ".");
        if (c === "\\") {
          position++;
          continue;
        }
        if (c === "[") inClass = true;
        else if (c === "]") inClass = false;
        else if (c === "/" && !inClass) {
          closed = true;
          break;
        }
      }
      if (!closed) throw new Error("Unclosed regular expression at character " + offset + ".");
      const pattern = source.slice(start, position - 1), flags = /^[a-z]*/i.exec(source.slice(position))[0];
      position += flags.length;
      result.push({ type: "value", text: source.slice(offset, position), value: createBaseRegExp(pattern, flags), offset });
    } else if (quote === "'" || quote === '"') {
      position++;
      let value = "";
      while (position < source.length && source[position] !== quote) {
        let character = source[position++];
        if (character === "\\") {
          character = source[position++];
          const escapes = { n: "\n", r: "\r", t: "	", "\\": "\\", '"': '"', "/": "/", b: "\b", f: "\f", ...quote === "'" ? { "'": "'" } : {} };
          if (character === "u" && /^[a-f\d]{4}$/i.test(source.slice(position, position + 4))) {
            value += String.fromCharCode(parseInt(source.slice(position, position + 4), 16));
            position += 4;
            continue;
          }
          if (!Object.hasOwn(escapes, character)) {
            throw new Error("Unsupported string escape at character " + position + ".");
          }
          character = escapes[character];
        } else if (character.charCodeAt(0) < 32) {
          throw new Error("Unescaped control character in a formula string.");
        }
        value += character;
      }
      if (source[position++] !== quote) {
        throw new Error("Unclosed string at character " + offset + ".");
      }
      result.push({ type: "value", text: source.slice(offset, position), value, offset });
    } else {
      const number2 = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(position));
      const name = /^[$_A-Za-z\u00a1-\u167f\u1681-\u1fff\u200b-\u2027\u202a-\u202e\u2030-\u205e\u2060-\u2fff\u3001-\ud7ff\ue000-\ufefe\uff00-\uffff\u{10000}-\u{10ffff}][$_A-Za-z0-9\u00a1-\ud7ff\ue000-\uffff\u{10000}-\u{10ffff}]*/u.exec(source.slice(position));
      const operator = /^(?:&&|\|\||==|!=|<=|>=|[+\-*/%<>()\[\].,!])/.exec(source.slice(position));
      if (number2) {
        validateNumber?.(number2[0]);
        position += number2[0].length;
        result.push({ type: "value", text: number2[0], value: finite2(Number(number2[0])), offset });
      } else if (name) {
        position += name[0].length;
        if (forbidden.has(name[0].toLowerCase()) || runtimeGlobals.has(name[0].toLowerCase())) {
          throw new Error("This identifier is unavailable in Bases: " + name[0]);
        }
        result.push(["true", "false", "null"].includes(name[0]) ? { type: "value", text: name[0], value: name[0] === "null" ? null : name[0] === "true", offset } : { type: "name", text: name[0], offset });
      } else if (operator) {
        position += operator[0].length;
        result.push({ type: "symbol", text: operator[0], offset });
      } else {
        throw new Error("Unsupported formula syntax at character " + offset + ": " + source.slice(offset, offset + 12));
      }
    }
    if (result.length > 1024) {
      throw new Error("A formula exceeds 1,024 tokens.");
    }
  }
  result.push({ type: "end", text: "", offset: position });
  return result;
}
function parseBaseExpression(source, validateNumber, ranges) {
  const input = tokens(source, validateNumber);
  let index = 0;
  const peek = () => input[index];
  const consume = (symbol) => {
    if (peek().text !== symbol) {
      throw new Error(`Expected ${symbol} at character ${peek().offset}.`);
    }
    index++;
  };
  const record2 = (node, from, to = input[index - 1].offset + input[index - 1].text.length) => {
    ranges?.set(node, { from, to });
    return node;
  };
  if (peek().type === "end") {
    return { type: "literal", value: null };
  }
  function expression(minimum = 0, depth = 0) {
    if (depth > 48) {
      throw new Error("Formula nesting exceeds 48 levels.");
    }
    const token = input[index++];
    let left;
    let grouped = false;
    if (token.type === "value") {
      left = record2({ type: "literal", value: token.value }, token.offset);
    } else if (token.type === "name") {
      left = record2({ type: "name", name: token.text }, token.offset);
    } else if (["!", "-"].includes(token.text)) {
      left = { type: "unary", op: token.text, operand: expression(7, depth + 1) };
    } else if (token.text === "(") {
      left = expression(0, depth + 1);
      consume(")");
      grouped = true;
    } else if (token.text === "[") {
      const items = [];
      if (peek().text !== "]") {
        do {
          if (items.length) {
            consume(",");
          }
          items.push(expression(0, depth + 1));
          if (items.length > 128) {
            throw new Error("Formula lists have at most 128 literal elements.");
          }
        } while (peek().text === ",");
      }
      consume("]");
      left = { type: "list", items };
    } else {
      throw new Error("Expected a value at character " + token.offset + ".");
    }
    record2(left, token.offset);
    while (true) {
      const next = peek().text;
      if (next === ".") {
        index++;
        const key = input[index++];
        if (key.type !== "name") {
          throw new Error("Expected a property name after the dot.");
        }
        left = { type: "member", object: left, key: record2({ type: "literal", value: key.text }, key.offset) };
        grouped = false;
      } else if (next === "[") {
        index++;
        const key = expression(0, depth + 1);
        consume("]");
        left = { type: "member", object: left, key, computed: true };
        grouped = false;
      } else if (next === "(") {
        if (grouped || left.type !== "name" && (left.type !== "member" || left.computed)) {
          throw new Error("Only named Bases functions and dot methods can be called.");
        }
        index++;
        const args = [];
        if (peek().text !== ")") {
          do {
            if (args.length) {
              consume(",");
            }
            args.push(expression(0, depth + 1));
            if (args.length > 32) {
              throw new Error("Functions have at most 32 arguments.");
            }
          } while (peek().text === ",");
        }
        consume(")");
        left = { type: "call", callee: left, args };
        grouped = false;
      } else {
        const rank = precedence[next];
        if (rank === void 0 || rank < minimum) {
          break;
        }
        index++;
        left = { type: "binary", op: next, left, right: expression(rank + 1, depth + 1) };
        grouped = false;
      }
      record2(left, token.offset);
    }
    return left;
  }
  const result = expression();
  if (peek().type !== "end") {
    throw new Error("Unexpected formula syntax at character " + peek().offset + ".");
  }
  return result;
}
var isFileValue = (value) => tagged(value, "base-file");
var isRecordValue = (value) => value !== null && typeof value === "object" && !Array.isArray(value) && !isBaseDate(value) && !isBaseDuration(value) && !isBaseLink(value) && !isBaseUrl(value) && !isBaseTag(value) && !isFileValue(value) && !isBaseRichValue(value) && !isBaseRegExp(value) && !isBaseFormulas(value);
function valueStep(state, depth) {
  state.spend?.(1);
  if (--state.remaining < 0 || depth > 32) {
    throw new Error("A value is nested too deeply or exceeds the comparison budget.");
  }
}
function strictEqual(left, right, depth, state) {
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
    return keys.length === Object.keys(right).length && keys.every((key) => Object.hasOwn(right, key) && strictEqual(readBaseCollection(left, key), readBaseCollection(right, key), depth + 1, state));
  }
  return false;
}
var scalarData = (value) => baseStringData(value) ?? (typeof value === "number" || typeof value === "boolean" ? value : null);
function parsedComparisonDate(value) {
  const data = scalarData(value);
  return typeof data === "string" ? parsedNativeDate(data) : null;
}
function parsedNativeDate(value, compact = false) {
  let date, time;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    date = /* @__PURE__ */ new Date(value + "T00:00:00");
    time = false;
  } else if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(?:\.\d{1,9})?)?(Z|[+-]\d{2}(:?\d{2})?)?$/.test(value)) {
    date = new Date(value);
    time = true;
  } else if (compact && /^(?:\d{8}|\d{12})$/.test(value)) {
    time = value.length === 12;
    date = new Date(Number(value.slice(0, 4)), Number(value.slice(4, 6)) - 1, Number(value.slice(6, 8)), time ? Number(value.slice(8, 10)) : 0, time ? Number(value.slice(10, 12)) : 0);
  } else return null;
  if (!Number.isFinite(date.getTime())) throw new Error("This date cannot be represented by a finite timestamp.");
  return dateValue(date.getTime(), time);
}
function comparisonLink(text3) {
  if (!text3.startsWith("[[") || !text3.endsWith("]]")) return null;
  const body = text3.slice(2, -2), at = body.lastIndexOf("|"), path = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
  return linkValue(path, alias ?? path, alias);
}
function looseEqual(left, right, depth, state) {
  if (strictEqual(left, right, depth, state)) return true;
  if (Array.isArray(left) && Array.isArray(right)) return left.length === right.length && left.every((value, index) => value === baseOwnData(right, String(index)) || looseEqual(readBaseCollection(left, index), readBaseCollection(right, index), depth + 1, state));
  if (Array.isArray(left)) return left.length === 1 && looseEqual(readBaseCollection(left, 0), right, depth + 1, state);
  if (Array.isArray(right)) return right.length === 1 && looseEqual(left, readBaseCollection(right, 0), depth + 1, state);
  if (isBaseDuration(left) || isBaseDuration(right)) {
    const duration = isBaseDuration(left) ? left : right, other = duration === left ? right : left;
    const now = state.now ?? baseDurationClock(duration), data = baseStringData(other), value = isBaseDuration(other) ? other : data !== null ? parseBaseDuration(data, now) : null;
    return value !== null && baseDurationMilliseconds(duration, now) === baseDurationMilliseconds(value, now);
  }
  if (isBaseDate(left) || isBaseDate(right)) {
    const a2 = isBaseDate(left) ? left : parsedComparisonDate(left), b2 = isBaseDate(right) ? right : parsedComparisonDate(right);
    return Boolean(a2 && b2 && ((dateTimes.get(a2) ?? true) && (dateTimes.get(b2) ?? true) ? a2.milliseconds === b2.milliseconds : moment2(a2.milliseconds).startOf("day").valueOf() === moment2(b2.milliseconds).startOf("day").valueOf()));
  }
  if (isFileValue(left) || isFileValue(right)) {
    const file = isFileValue(left) ? left.file : right.file, other = isFileValue(left) ? right : left;
    return isBaseLink(other) ? state.resolve?.(other) === file : baseStringData(other) === file.path;
  }
  if (isBaseLink(left) || isBaseLink(right)) {
    const a2 = isBaseLink(left) ? left : typeof left === "string" ? comparisonLink(left) : null;
    const b2 = isBaseLink(right) ? right : typeof right === "string" ? comparisonLink(right) : null;
    if (a2 && b2) {
      const ar = state.resolve?.(a2), br = state.resolve?.(b2), same2 = ar && br ? ar === br : a2.path === b2.path;
      if (same2 || isBaseLink(left) && isBaseLink(right)) return same2;
    }
  }
  const a = scalarData(left), b = scalarData(right);
  return a !== null && b !== null && a == b;
}
function baseLooseEqual(left, right, options = {}) {
  return looseEqual(left, right, 0, { ...options, remaining: 65536 });
}
function baseTruthy(value) {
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
function baseValueString(value, depth = 0, state = { remaining: 65536 }) {
  valueStep(state, depth);
  if (value == null) return "null";
  if (isBaseFormulas(value)) return string("Formulas" + JSON.stringify(formulaNamespaces.get(value).names()));
  if (isBaseRegExp(value)) return "/" + value.source + "/" + value.flags;
  if (isBaseRichValue(value)) return string(baseRichText(value));
  if (isBaseDuration(value)) return baseDurationText(value);
  if (isBaseUrl(value)) return string(value.url);
  if (isBaseTag(value)) return string(value.tag);
  if (isBaseDate(value)) return baseDateText(value);
  if (isBaseLink(value)) {
    const alias = linkDisplays.get(value);
    return string("[[" + value.path + (alias == null ? "" : "|" + baseValueString(alias, depth + 1, state)) + "]]");
  }
  if (isFileValue(value)) return string(value.file.path);
  if (Array.isArray(value)) return string(Array.from({ length: value.length }, (_, index) => {
    const item = baseOwnData(value, String(index));
    return baseValueString(typeof item === "string" || typeof item === "number" || typeof item === "boolean" ? item : readBaseCollection(value, index), depth + 1, state);
  }).join(", "));
  if (typeof value === "object") return string(JSON.stringify(Object.fromEntries(Object.keys(value).map((key) => [key, baseValueString(readBaseCollection(value, key), depth + 1, state)]))));
  if (typeof value === "number") finite2(value);
  return string(String(value));
}
var linkResolvers = /* @__PURE__ */ new WeakMap();
var insensitiveKey = (object, key) => Object.hasOwn(object, key) ? key : Object.keys(object).find((candidate) => candidate.toLowerCase() === key.toLowerCase()) ?? key;
function rawCollectionSortText(value, depth, state) {
  valueStep(state, depth);
  if (Object.hasOwn(value, "toString") || Object.hasOwn(value, Symbol.toPrimitive)) throw new Error("A raw metadata value cannot be converted to sort text.");
  if (Array.isArray(value)) {
    if (Object.hasOwn(value, "join")) throw new Error("A raw metadata array cannot override its sort conversion.");
    return string(Array.from({ length: value.length }, (_, index) => {
      const item = baseOwnData(value, String(index));
      return item == null ? "" : typeof item === "object" ? rawCollectionSortText(item, depth + 1, state) : typeof item === "function" ? (() => {
        throw new Error("Functions are unavailable in raw metadata sort values.");
      })() : String(item);
    }).join(","));
  }
  if (value instanceof Date) return Date.prototype.toString.call(value);
  if (Object.getPrototypeOf(value) === null) throw new Error("A raw metadata value cannot be converted to sort text.");
  return "[object Object]";
}
var BaseEvaluator = class _BaseEvaluator {
  constructor(file, context, formulas, files, budget, now, observedLink, hasContext = true) {
    this.file = file;
    this.context = context;
    this.formulas = formulas;
    this.files = files;
    this.budget = budget;
    this.now = now;
    this.observedLink = observedLink;
    this.hasContext = hasContext;
    formulaNamespaces.set(this.namespace, { names: () => [...this.formulas.keys()], get: (name) => this.formula(name) });
  }
  file;
  context;
  formulas;
  files;
  budget;
  now;
  observedLink;
  hasContext;
  cache = /* @__PURE__ */ new Map();
  visiting = /* @__PURE__ */ new Set();
  summaryValues = null;
  bindings = [];
  metadataVisited = /* @__PURE__ */ new WeakSet();
  notes = /* @__PURE__ */ new WeakMap();
  namespace = { kind: "base-formulas" };
  contextEvaluator = null;
  inferenceFile = null;
  observedPrototypes = null;
  /** Native DY frame: real File, registry prototypes for Note/bare/This names. */
  static inferredDefaults(file, types, formulas, files, budget, now, observedLink, observedPrototypes) {
    finite2(now);
    const properties = /* @__PURE__ */ Object.create(null);
    const prototype = { ...file, properties, types: {} };
    const frame = new _BaseEvaluator(prototype, prototype, formulas, files, budget, now, observedLink);
    frame.inferenceFile = file;
    frame.observedPrototypes = observedPrototypes ?? null;
    for (const info of types) {
      frame.spend(1);
      properties[info.name] = ["text", "file", "folder"].includes(info.type) ? "" : info.type === "number" ? 0 : info.type === "checkbox" ? true : info.type === "date" || info.type === "datetime" ? dateValue(now, info.type === "datetime") : info.type === "tags" ? createBaseTagList([""]) : ["aliases", "multitext"].includes(info.type) ? createBaseCollection([""], (_key, value) => value, (amount) => frame.spend(amount)) : null;
    }
    const note = createBaseCollection(properties, (_key, value) => value, (amount) => frame.spend(amount));
    metadataObjects.add(note);
    frame.notes.set(prototype, note);
    return frame;
  }
  /** Only ordinary native evaluation failures become null; limits remain errors. */
  evaluateDefault(ast) {
    if (!this.inferenceFile) throw new Error("Default evaluation needs an inferred-default frame.");
    try {
      return this.evaluate(ast);
    } catch (error) {
      if (error instanceof BaseEvaluationTypeError && this.budget.remaining >= 0) return null;
      throw error;
    }
  }
  identifier(name) {
    const kind = name.toLowerCase();
    if (kind === "file") {
      if (this.inferenceFile) this.observedLink?.(this.inferenceFile);
      return fileValue(this.inferenceFile ?? this.file);
    }
    if (kind === "note") {
      this.observedPrototypes?.();
      return this.note(this.file);
    }
    if (kind === "this") {
      if (this.inferenceFile) {
        const value = fileValue(this.inferenceFile, true);
        inferenceFrames.set(value, this);
        return value;
      }
      return this.hasContext ? fileValue(this.context, true) : null;
    }
    if (kind === "formula") return this.namespace;
    this.observedPrototypes?.();
    return this.noteProperty(this.file, name);
  }
  formula(requested) {
    const name = this.formulas.has(requested) ? requested : [...this.formulas.keys()].find((key) => key.toLowerCase() === requested.toLowerCase()) ?? requested;
    if (this.cache.has(name)) return this.cache.get(name);
    if (this.visiting.has(name)) throw new Error("Circular formula reference: " + name);
    const formula = this.formulas.get(name);
    if (!formula) throw new Error("Unknown formula: " + requested);
    this.visiting.add(name);
    const value = this.evaluate(formula);
    this.cache.set(name, value);
    this.visiting.delete(name);
    return value;
  }
  contextFormulas(file) {
    if (!this.contextEvaluator) {
      let contexts = localEvaluators.get(this.budget);
      if (!contexts) {
        contexts = /* @__PURE__ */ new WeakMap();
        localEvaluators.set(this.budget, contexts);
      }
      let catalogs = contexts.get(file);
      if (!catalogs) {
        catalogs = /* @__PURE__ */ new WeakMap();
        contexts.set(file, catalogs);
      }
      let definitions = catalogs.get(this.files);
      if (!definitions) {
        definitions = /* @__PURE__ */ new WeakMap();
        catalogs.set(this.files, definitions);
      }
      const existing = definitions.get(this.formulas);
      this.contextEvaluator = existing?.now === this.now && existing.observedLink === this.observedLink ? existing.evaluator : new _BaseEvaluator(file, file, this.formulas, this.files, this.budget, this.now, this.observedLink, false);
      definitions.set(this.formulas, { now: this.now, observedLink: this.observedLink, evaluator: this.contextEvaluator });
    }
    return this.contextEvaluator.namespace;
  }
  evaluateSummary(ast, values3) {
    if (values3.length > 1e4) {
      throw new Error("A summary supports at most 10,000 values.");
    }
    this.summaryValues = this.derivedList(this.listEntries(values3));
    try {
      return this.evaluate(ast);
    } finally {
      this.summaryValues = null;
      this.bindings.length = 0;
    }
  }
  spend(amount) {
    this.budget.remaining -= amount;
    if (this.budget.remaining < 0) {
      throw new Error("Bases query exceeded its evaluation budget.");
    }
  }
  list(value) {
    const limit = this.summaryValues === null ? 1024 : 1e4;
    if (value.length > limit) {
      throw new Error(`Formula lists exceed ${limit.toLocaleString("en")} elements.`);
    }
    this.spend(value.length);
  }
  resolveLink(value, root = false, raw = false, comparison = false) {
    let resolver = linkResolvers.get(this.files);
    if (!resolver) {
      this.spend(this.files.size);
      resolver = createBaseLinkResolver([...this.files.values()]);
      linkResolvers.set(this.files, resolver);
    }
    this.spend(1);
    const result = resolver(raw ? value.path : baseLinkpath(value.path), root ? "" : linkSources.get(value) ?? "", (work) => this.spend(work));
    const file = comparison && result.length > 1 ? null : result[0] ?? null;
    this.observedLink?.(file);
    return file;
  }
  valuesEqual(left, right) {
    return baseLooseEqual(left, right, { now: this.now, spend: (amount) => this.spend(amount), resolve: (value) => this.resolveLink(value, false, false, true) });
  }
  metadata(value) {
    const pending = [value];
    while (pending.length) {
      this.spend(1);
      const current = pending.pop();
      if (!current || typeof current !== "object" || this.metadataVisited.has(current)) continue;
      metadataObjects.add(current);
      this.metadataVisited.add(current);
      for (const key of Object.keys(current)) pending.push(baseOwnData(current, key));
    }
  }
  property(key) {
    const property = /^(file|note|formula)\.(.+)$/.exec(key);
    const ast = parseBaseExpression((property?.[1] ?? "note") + "[" + JSON.stringify(property?.[2] ?? key) + "]");
    return this.evaluate(ast);
  }
  note(file, contextual = false) {
    if (file.metadataError) {
      throw new Error("This note's metadata is unavailable: " + file.metadataError);
    }
    let notes = this.notes;
    if (contextual) {
      let shared = localNotes.get(this.budget);
      if (!shared) {
        shared = /* @__PURE__ */ new WeakMap();
        localNotes.set(this.budget, shared);
      }
      notes = shared;
    }
    const cached = notes.get(file);
    if (cached) return cached;
    metadataObjects.add(file.properties);
    const note = createBaseCollection(file.properties, (key, value) => {
      const type = file.types?.[key.toLowerCase()];
      if (value != null && ["date", "datetime"].includes(type ?? "")) return this.date(string(value));
      this.metadata(value);
      return this.collectionValue(value, file, key);
    }, (amount) => this.spend(amount));
    metadataObjects.add(note);
    notes.set(file, note);
    return note;
  }
  noteProperty(file, key, contextual = false) {
    const note = this.note(file, contextual);
    return readBaseCollection(note, insensitiveKey(note, key));
  }
  collectionValue(value, frontmatter, key) {
    if (value == null || typeof value === "function") return null;
    if (frontmatter && key?.toLowerCase() === "tags") {
      const tags2 = typeof value === "string" ? [value] : Array.isArray(value) && value.filter((item) => item != null).every((item) => typeof item === "string") ? value : null;
      if (tags2) {
        this.list(tags2);
        return createBaseTagList(tags2.map((item) => string(item)));
      }
    }
    if (typeof value === "number") return finite2(value);
    if (value instanceof Date) return dateValue(finite2(Date.prototype.getTime.call(value)));
    if (frontmatter && typeof value === "string") {
      if (value.startsWith("[[") && value.endsWith("]]")) {
        const body = value.slice(2, -2), at = body.lastIndexOf("|"), path = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
        return linkValue(path, alias ?? path.replace(/\.md$/i, ""), alias, frontmatter.path);
      }
      if (validBaseUrl(value, true)) return createBaseUrl(string(value));
      if (/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?$/.test(value)) return this.date(value);
    }
    if (Array.isArray(value) || typeof value === "object") {
      const result = createBaseCollection(value, (key2, item) => this.collectionValue(item, frontmatter, key2), (amount) => this.spend(amount));
      metadataObjects.add(result);
      return result;
    }
    return value;
  }
  derivedList(entries) {
    this.spend(entries.length);
    return deriveBaseList(entries, (_key, item) => this.collectionValue(item));
  }
  listEntries(value) {
    return Array.from({ length: value.length }, (_, index) => baseCollectionEntry(value, index));
  }
  date(value) {
    const parsed2 = parsedNativeDate(value);
    if (!parsed2) throw new BaseEvaluationTypeError("Invalid date: " + value);
    return parsed2;
  }
  member(object, key, computed = false) {
    if (object == null || key == null) {
      return null;
    }
    if (computed && (Array.isArray(object) || baseStringData(object) !== null)) {
      if (typeof key !== "number") {
        throw new BaseEvaluationTypeError("A list or string index must be a number.");
      }
      finite2(key);
      return Array.isArray(object) ? readBaseCollection(object, key < 0 ? object.length + key : key) : this.callString(object).charAt(key);
    }
    if (computed && typeof key !== "string") {
      throw new BaseEvaluationTypeError("An object property key must be a string.");
    }
    if (typeof key !== "string" && typeof key !== "number") {
      throw new BaseEvaluationTypeError("A property key must be a string or number.");
    }
    const name = String(key);
    if (forbidden.has(name.toLowerCase())) {
      throw new Error("This property is unavailable in Bases: " + name);
    }
    if (object === this.file.properties) {
      return this.noteProperty(this.file, name);
    }
    if (object === this.context.properties) {
      return this.noteProperty(this.context, name);
    }
    if (isBaseFormulas(object)) return formulaNamespaces.get(object).get(name);
    if (tagged(object, "base-file")) {
      const file = object.file;
      const inference = inferenceFrames.get(object);
      if (inference) return inference.identifier(name);
      if (contextFiles.has(object)) {
        const field2 = name.toLowerCase();
        if (field2 === "file") return fileValue(file);
        if (field2 === "note") return this.note(file, true);
        if (field2 === "this") return null;
        if (field2 === "formula") return this.contextFormulas(file);
        return this.noteProperty(file, name, true);
      }
      const field = name.toLowerCase();
      if (field === "file") {
        return object;
      }
      if (field === "note" || field === "properties") {
        return this.note(file);
      }
      if (field === "ext") {
        return file.extension;
      }
      if (field === "name") {
        return file.extension === "md" ? file.basename : file.name;
      }
      if (field === "fullname") {
        return file.name;
      }
      if (["basename", "path"].includes(field)) {
        return own(file, field);
      }
      if (field === "folder") {
        return file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "/";
      }
      if (field === "size") {
        return finite2(file.stat.size);
      }
      if (field === "ctime" || field === "mtime") {
        return file.stat[field] > 0 ? dateValue(file.stat[field]) : null;
      }
      if (field === "tags") {
        this.list(file.tags);
        return createBaseTagList(file.tags.map((tag) => string(tag)));
      }
      if (field === "links" || field === "embeds") {
        const refs = field === "embeds" ? file.embeds ?? [] : file.references ?? file.links.map((link) => ({ link }));
        this.spend(refs.length);
        return refs.map((ref) => linkValue(ref.link, ref.display ?? ref.link.replace(/\.md$/i, ""), ref.display ?? null, file.path));
      }
      if (field === "backlinks") {
        const paths = file.backlinks ?? [...this.files.values()].filter((source) => source.links.includes(file.path)).map((source) => source.path);
        this.spend(paths.length);
        return paths.map((path) => linkValue(path, path.replace(/\.md$/i, ""), path.replace(/\.md$/i, "")));
      }
      throw new BaseEvaluationTypeError("Unknown file property: " + name);
    }
    if (isBaseDate(object)) {
      const date = moment2(object.milliseconds);
      const fields = { year: date.year(), month: date.month() + 1, day: date.date(), hour: date.hour(), minute: date.minute(), second: date.second(), millisecond: date.millisecond(), timestamp: date.valueOf() };
      if (Object.hasOwn(fields, name.toLowerCase())) {
        return fields[name.toLowerCase()];
      }
      throw new BaseEvaluationTypeError("Unknown date property: " + name);
    }
    if (isBaseDuration(object)) {
      const field = name.toLowerCase();
      if (["years", "months", "weeks", "days", "hours", "minutes", "seconds", "milliseconds"].includes(field)) return baseDurationUnit(object, field, this.now);
      throw new BaseEvaluationTypeError("Unknown duration property: " + name);
    }
    if ((Array.isArray(object) || baseStringData(object) !== null) && name.toLowerCase() === "length") {
      return Array.isArray(object) ? object.length : this.callString(object).length;
    }
    if (isRecordValue(object)) {
      return readBaseCollection(object, insensitiveKey(object, name));
    }
    throw new BaseEvaluationTypeError("Unknown value property: " + name);
  }
  evaluate(ast, depth = 0) {
    if (--this.budget.remaining < 0 || depth > 96) {
      throw new Error("Bases query exceeded its evaluation budget.");
    }
    const run = (value) => this.evaluate(value, depth + 1);
    switch (ast.type) {
      case "literal":
        return ast.value;
      case "list":
        return ast.items.map(run);
      case "name":
        for (let index = this.bindings.length - 1; index >= 0; index--) {
          if (this.bindings[index].has(ast.name)) {
            return this.bindings[index].get(ast.name);
          }
        }
        if (this.summaryValues !== null) {
          return ast.name.toLowerCase() === "values" ? this.summaryValues : null;
        }
        return this.identifier(ast.name);
      case "member": {
        const object = run(ast.object);
        return object == null ? null : this.member(object, run(ast.key), ast.computed);
      }
      case "unary": {
        const value = run(ast.operand);
        return value == null ? null : ast.op === "!" ? !baseTruthy(value) : ast.op === "-" ? -finite2(value) : finite2(value);
      }
      case "binary": {
        const left = run(ast.left);
        if (ast.op === "&&") {
          return baseTruthy(left) && baseTruthy(run(ast.right));
        }
        if (ast.op === "||") {
          return baseTruthy(left) || baseTruthy(run(ast.right));
        }
        const right = run(ast.right);
        if (ast.op === "==") {
          return this.valuesEqual(left, right);
        }
        if (ast.op === "!=") {
          return !this.valuesEqual(left, right);
        }
        if ([">", ">=", "<", "<="].includes(ast.op)) {
          if (left == null || right == null) return null;
          const rightValue = isBaseDate(left) ? parsedComparisonDate(right) ?? right : isBaseDuration(left) && baseStringData(right) !== null ? parseBaseDuration(baseStringData(right), this.now) ?? right : right;
          const state = { remaining: 65536, spend: (amount) => this.spend(amount) };
          const a2 = isBaseDuration(left) ? baseDurationMilliseconds(left, this.now) : isBaseDate(left) ? left.milliseconds : typeof left === "number" ? finite2(left) : baseValueString(left, 0, state);
          const b2 = isBaseDuration(rightValue) ? baseDurationMilliseconds(rightValue, this.now) : isBaseDate(rightValue) ? rightValue.milliseconds : typeof rightValue === "number" ? finite2(rightValue) : baseValueString(rightValue, 0, state);
          return ast.op === ">" ? a2 > b2 : ast.op === ">=" ? a2 >= b2 : ast.op === "<" ? a2 < b2 : a2 <= b2;
        }
        if (isBaseDate(left) && isBaseDate(right) && ast.op === "-") {
          return createBaseDuration([0, 0, 0, 0, 0, 0, finite2(left.milliseconds - right.milliseconds)], this.now);
        }
        if (Array.isArray(left) && Array.isArray(right) && ast.op === "+") {
          const value = this.derivedList(this.listEntries(left).concat(this.listEntries(right)));
          this.list(value);
          return value;
        }
        if (isBaseDate(left)) {
          const duration = isBaseDuration(right) ? right : baseStringData(right) !== null ? parseBaseDuration(baseStringData(right), this.now) : null;
          if (duration) {
            if (!["+", "-"].includes(ast.op)) throw new BaseEvaluationTypeError("Invalid date operator.");
            const result = addBaseDuration(duration, left.milliseconds, baseDateIncludesTime(left), ast.op === "-");
            return dateValue(result.milliseconds, result.time);
          }
        }
        if (isBaseDuration(left) && isBaseDuration(right) && ["+", "-"].includes(ast.op)) return combineBaseDurations(left, right, ast.op === "-", this.now);
        if (isBaseDuration(left) && typeof right === "number" && ["*", "/"].includes(ast.op)) return scaleBaseDuration(left, ast.op === "*" ? finite2(right) : finite2(1 / finite2(right)), this.now);
        if (ast.op === "+" && (baseStringData(left) !== null || baseStringData(right) !== null)) {
          return string(scalarText(left) + scalarText(right));
        }
        if (left == null || right == null) return null;
        const a = finite2(left), b = finite2(right);
        return finite2(ast.op === "+" ? a + b : ast.op === "-" ? a - b : ast.op === "*" ? a * b : ast.op === "/" ? a / b : a % b);
      }
      case "call": {
        if (ast.callee.type === "name" && ast.callee.name === "if") {
          if (ast.args.length < 2 || ast.args.length > 3) {
            throw new BaseEvaluationTypeError("if() needs two or three arguments.");
          }
          return baseTruthy(run(ast.args[0])) ? run(ast.args[1]) : ast.args[2] ? run(ast.args[2]) : null;
        }
        if (ast.callee.type === "member") {
          const value = run(ast.callee.object), name = string(run(ast.callee.key));
          if (name === "if") {
            if (ast.args.length < 1 || ast.args.length > 2) throw new BaseEvaluationTypeError("if() needs one or two arguments after its condition.");
            return baseTruthy(value) ? run(ast.args[0]) : ast.args[1] ? run(ast.args[1]) : null;
          }
          if ((Array.isArray(value) || isRecordValue(value)) && ["filter", "map", "reduce"].includes(name) && (Array.isArray(value) || name !== "reduce")) {
            if (ast.args.length !== (name === "reduce" ? 2 : 1)) {
              throw new BaseEvaluationTypeError(name + "() has an invalid argument count.");
            }
            const keys = Array.isArray(value) ? Array.from({ length: value.length }, (_, index) => index) : Object.keys(value);
            this.list(keys);
            let accumulator = name === "reduce" ? run(ast.args[1]) : null;
            const result = [], kept = [];
            for (const key of keys) {
              const item = readBaseCollection(value, key);
              const bindings = /* @__PURE__ */ new Map([["value", item], [Array.isArray(value) ? "index" : "key", key]]);
              if (name === "reduce") {
                bindings.set("acc", accumulator);
              }
              this.bindings.push(bindings);
              let next;
              try {
                next = run(ast.args[0]);
              } finally {
                this.bindings.pop();
              }
              if (name === "reduce") {
                accumulator = next;
              } else if (name === "map") {
                result.push(next);
              } else if (baseTruthy(next)) {
                if (Array.isArray(value)) {
                  result.push(item);
                } else {
                  kept.push([String(key), item]);
                }
              }
            }
            if (!Array.isArray(value) && name === "filter") {
              const filtered = Object.fromEntries(kept);
              metadataObjects.add(filtered);
              return filtered;
            }
            return name === "reduce" ? accumulator : result;
          }
          const signature = baseMethodSignature(this.callType(value), name);
          if (!signature) {
            if (value == null) {
              return null;
            }
            throw new BaseEvaluationTypeError("Unsupported method or value type: " + name + "().");
          }
          const args = this.arguments(signature, ast.args, run);
          return args === null ? null : this.method(value, signature.name, args);
        }
        if (ast.callee.type === "name") {
          const signature = baseGlobalSignature(ast.callee.name);
          if (!signature) {
            throw new BaseEvaluationTypeError("Unsupported function: " + ast.callee.name + "().");
          }
          const args = this.arguments(signature, ast.args, run);
          return args === null ? null : this.global(signature.name, args);
        }
        throw new BaseEvaluationTypeError("Only supported Bases functions can be called.");
      }
    }
  }
  callType(value) {
    return value == null ? "Null" : Array.isArray(value) ? "List" : isBaseDuration(value) ? "Duration" : isBaseDate(value) ? "Date" : isBaseLink(value) ? "Link" : isBaseUrl(value) ? "URL" : isBaseTag(value) ? "Tag" : isBaseRegExp(value) ? "RegExp" : isBaseRichValue(value) ? value.type === "image" ? "Image" : value.type === "html" ? "HTML" : "String" : isBaseFormulas(value) ? "Formulas" : isFileValue(value) ? contextFiles.has(value) ? "ThisFile" : "File" : typeof value === "string" ? "String" : typeof value === "number" ? "Number" : typeof value === "boolean" ? "Boolean" : "Object";
  }
  arguments(signature, expressions, run) {
    const result = [], parameters = signature.parameters;
    let index = 0;
    for (const expression of expressions) {
      const value = run(expression), parameter = parameters[index] ?? (parameters.at(-1)?.variadic ? parameters.at(-1) : null);
      if (!parameter) {
        throw new BaseEvaluationTypeError(signature.name + "() has too many arguments.");
      }
      const type = this.callType(value);
      if (value == null && parameter.optional) {
        result.push(null);
      } else if (parameter.types.includes("Any") && (value != null || parameter.nullable !== false) || parameter.types.includes(type) || type === "ThisFile" && parameter.types.includes("File") || ["Link", "URL", "Tag", "Image", "HTML"].includes(type) && parameter.types.includes("String")) {
        result.push(value);
      } else if (value == null) {
        return null;
      } else {
        throw new BaseEvaluationTypeError(signature.name + "() expected " + parameter.types.join(" or ") + ".");
      }
      index++;
    }
    if (parameters.slice(index).some((parameter) => !parameter.optional && !parameter.variadic)) {
      throw new BaseEvaluationTypeError(signature.name + "() has too few arguments.");
    }
    return result;
  }
  callString(value) {
    return string(baseStringData(value) ?? value);
  }
  global(name, args) {
    const first = args[0];
    if (name === "now" && !args.length) {
      return dateValue(this.now);
    }
    if (name === "today" && !args.length) {
      return dateValue(moment2(this.now).startOf("day").valueOf(), false);
    }
    if (name === "random" && !args.length) {
      return Math.random();
    }
    if (name === "duration" && args.length === 1) return parseBaseDuration(this.callString(first), this.now);
    if (name === "if") {
      return baseTruthy(first) ? args[1] : args[2] ?? null;
    }
    if (name === "date" && args.length === 1) return isBaseDate(first) ? first : parsedNativeDate(this.callString(first), true);
    if (name === "number" && args.length === 1) {
      if (isBaseDate(first)) {
        return first.milliseconds;
      }
      if (baseStringData(first) !== null) {
        const number2 = parseFloat(this.callString(first));
        if (Number.isNaN(number2)) throw new BaseEvaluationTypeError("Expected a finite, safely representable number.");
        return finite2(number2);
      }
      if (typeof first !== "number" && typeof first !== "boolean") {
        throw new BaseEvaluationTypeError("number() needs a numeric value.");
      }
      return finite2(Number(first));
    }
    if (name === "list" && args.length === 1) {
      return Array.isArray(first) ? first : [first];
    }
    if (name === "file") {
      if (isFileValue(first)) return first;
      const destination = this.resolveLink(isBaseLink(first) ? first : linkValue(this.callString(first), "", null));
      return destination ? fileValue(destination) : null;
    }
    if (name === "image") {
      if (isBaseLink(first)) {
        const destination = this.resolveLink(first);
        return destination ? createBaseRichValue("image", destination.path) : null;
      }
      return createBaseRichValue("image", isFileValue(first) ? first.file.path : this.callString(first));
    }
    if (name === "icon" || name === "html") return createBaseRichValue(name, this.callString(first));
    if (name === "escapeHTML") return string(escapeBaseHtml(this.callString(first)));
    if (["min", "max"].includes(name)) {
      return args.length ? name === "min" ? Math.min(...args.map(finite2)) : Math.max(...args.map(finite2)) : null;
    }
    if (name === "link" && args.length >= 1 && args.length <= 2) {
      const source = tagged(first, "base-file") ? first.file.path : this.callString(first);
      if (!isFileValue(first) && validBaseUrl(source)) return createBaseUrl(source, args[1]);
      if (!isFileValue(first) && source.startsWith("[[") && source.endsWith("]]")) {
        const body = source.slice(2, -2), at = body.lastIndexOf("|"), target2 = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
        return linkValue(target2, alias ?? target2.replace(/\.md$/i, ""), alias);
      }
      return linkValue(source, args[1] == null ? source.replace(/\.md$/i, "") : scalarText(args[1]), args[1]);
    }
    throw new BaseEvaluationTypeError("Unsupported function or argument count: " + name + "().");
  }
  method(value, name, args) {
    const first = args[0];
    if (forbidden.has(name)) {
      throw new Error("This method is unavailable in Bases.");
    }
    if (Array.isArray(value)) {
      this.list(value);
    }
    if (this.summaryValues !== null && value == null && ["round", "toFixed", "format"].includes(name)) {
      return null;
    }
    if (name === "isEmpty" && !args.length) {
      if (value == null || value === "") return true;
      if (Array.isArray(value)) return value.length === 0;
      if (isBaseLink(value)) return value.path.length === 0;
      if (isBaseUrl(value) || isBaseTag(value) || isBaseRichValue(value)) return this.callString(value).length === 0;
      if (isRecordValue(value)) return Object.keys(value).length === 0;
      if (typeof value === "string" || typeof value === "number" || isBaseDate(value)) return false;
    }
    if (name === "isTruthy" && !args.length) {
      return baseTruthy(value);
    }
    if (name === "toString" && !args.length) {
      return baseValueString(value, 0, { remaining: 65536, spend: (amount) => this.spend(amount) });
    }
    if (name === "isType" && args.length === 1) {
      const type = this.callString(first).toLowerCase();
      return type === "any" || (value == null ? type === "null" : Array.isArray(value) ? type === "list" : isBaseDuration(value) ? type === "duration" : isBaseDate(value) ? type === "date" : isBaseLink(value) ? type === "link" || type === "string" : isBaseUrl(value) ? type === "url" || type === "string" : isBaseTag(value) ? type === "string" : isBaseRegExp(value) ? type === "regexp" : isBaseRichValue(value) ? type === "string" || value.type !== "icon" && type === value.type : isBaseFormulas(value) ? type === "formulas" : isFileValue(value) ? type === "file" || type === "thisfile" && contextFiles.has(value) : typeof value === type);
    }
    if (value == null) return null;
    if (isBaseRegExp(value) && name === "matches") return baseRegExpMatches(value, this.callString(first), (amount) => this.spend(amount));
    if (isBaseLink(value)) {
      if (name === "asFile") {
        const destination = this.resolveLink(value);
        return destination ? fileValue(destination) : null;
      }
      if (name === "linksTo" && isFileValue(first)) return this.resolveLink(value, true, true) === first.file;
    }
    if (isRecordValue(value)) {
      if (name === "keys" && !args.length) {
        const result = Object.keys(value);
        this.list(result);
        return result;
      }
      if (name === "values" && !args.length || name === "map") {
        const result = this.derivedList(Object.keys(value).map((key) => baseCollectionEntry(value, key)));
        this.list(result);
        return result;
      }
      if (name === "filter") {
        return value;
      }
    }
    if (tagged(value, "base-file")) {
      const file = value.file;
      if (name === "hasTag") {
        this.spend(file.tags.length * Math.max(1, args.length));
        const tags2 = createBaseTagList(file.tags.map((tag) => string(tag)));
        return args.some((arg) => tags2.some((tag) => matchesBaseTag(tag, this.callString(arg))));
      }
      if (name === "inFolder" && args.length === 1) {
        const folder = this.callString(first).replace(/^\/+|\/+$/g, "");
        return !folder || file.path.startsWith(folder + "/");
      }
      if (name === "hasProperty" && args.length === 1) {
        const note = this.note(file);
        return Object.hasOwn(note, insensitiveKey(note, this.callString(first)));
      }
      if (name === "hasLink" && args.length === 1) {
        const target2 = isFileValue(first) ? first.file : this.resolveLink(isBaseLink(first) ? first : linkValue(this.callString(first), "", null));
        const raw = isFileValue(first) ? first.file.path : this.callString(first), refs = file.references ?? file.links.map((link) => ({ link }));
        this.spend(refs.length);
        return refs.some((ref) => target2 ? this.resolveLink(linkValue(ref.link, "", null, file.path)) === target2 : ref.link === raw);
      }
      if (name === "asLink" && args.length <= 1) {
        return linkValue(file.path, first == null ? file.basename : scalarText(first), first);
      }
    }
    if (isBaseDate(value)) {
      if (name === "format" && args.length === 1) {
        return string(moment2(value.milliseconds).format(this.callString(first)));
      }
      if (name === "date" && !args.length) {
        return dateValue(moment2(value.milliseconds).startOf("day").valueOf(), false);
      }
      if (name === "time" && !args.length) {
        return moment2(value.milliseconds).format("HH:mm:ss");
      }
      if (name === "relative" && !args.length) {
        const result = dateValue(value.milliseconds, baseDateIncludesTime(value));
        relativeDates.set(result, this.now);
        return result;
      }
    }
    if (typeof value === "number") {
      const number2 = finite2(value);
      if (["abs", "floor", "ceil"].includes(name) && !args.length) {
        return Math[name](number2);
      }
      if (name === "round" && args.length <= 1) {
        const digits = first == null ? 0 : finite2(first), scale = digits > 0 ? Math.pow(10, digits) : 1;
        return finite2(Math.round(number2 * scale) / scale);
      }
      if (name === "toFixed" && args.length === 1) {
        return string(number2.toFixed(finite2(first)));
      }
    }
    if (isBaseTag(value) && name === "matches" && args.length === 1) return matchesBaseTag(value, this.callString(first));
    if (baseStringData(value) !== null) {
      const text3 = this.callString(value);
      if (["lower", "trim"].includes(name) && !args.length) {
        return name === "lower" ? text3.toLowerCase() : text3.trim();
      }
      if (name === "title" && !args.length) {
        return string(text3.split(" ").map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" "));
      }
      if (name === "reverse" && !args.length) {
        return text3.split("").reverse().join("");
      }
      if (name === "repeat" && args.length === 1) {
        const count = Math.trunc(finite2(first));
        if (text3.length * Math.max(0, count) > 65536) {
          throw new Error("A formula string exceeds 65,536 characters.");
        }
        return string(text3.repeat(count));
      }
      if (["startsWith", "endsWith", "contains"].includes(name) && args.length === 1) {
        const query = this.callString(first);
        return name === "contains" ? query !== "" && text3.toLowerCase().includes(query.toLowerCase()) : name === "startsWith" ? text3.startsWith(query) : text3.endsWith(query);
      }
      if (name === "split" && args.length >= 1 && args.length <= 2) {
        const result = text3.split(this.callString(first), args[1] == null ? void 0 : finite2(args[1]));
        this.list(result);
        return result;
      }
      if (name === "replace" && args.length === 2) {
        return isBaseRegExp(first) ? string(baseRegExpReplace(first, text3, this.callString(args[1]), (amount) => this.spend(amount))) : this.callString(first) === "" ? value : string(text3.split(this.callString(first)).join(this.callString(args[1])));
      }
      if (name === "slice" && args.length >= 1 && args.length <= 2) {
        return text3.slice(finite2(first), args[1] == null ? void 0 : finite2(args[1]));
      }
    }
    if (Array.isArray(value) || baseStringData(value) !== null) {
      const queries = Array.isArray(value) && ["containsAny", "containsAll"].includes(name) && args.length === 1 && Array.isArray(first) ? first : args;
      if (Array.isArray(value)) {
        this.spend(value.length * Math.max(1, queries.length));
      }
      const includes = (item) => Array.isArray(value) ? isBaseTagList(value) ? baseStringData(item) !== null && value.some((tag) => matchesBaseTag(tag, this.callString(item))) : value.some((_entry, index) => this.valuesEqual(readBaseCollection(value, index), item)) : this.callString(value).toLowerCase().includes(this.callString(item).toLowerCase());
      if (name === "contains" && args.length === 1) {
        return includes(first);
      }
      if (name === "containsAny") {
        return queries.some(includes);
      }
      if (name === "containsAll") {
        return queries.every(includes);
      }
    }
    if (Array.isArray(value)) {
      if (["map", "filter", "reduce"].includes(name)) {
        return value;
      }
      if (name === "flat" && !args.length) {
        const result = [], active = /* @__PURE__ */ new Set(), limit = this.summaryValues === null ? 1024 : 1e4;
        const append = (items, depth, raw = false) => {
          if (depth > 96 || active.has(items)) {
            throw new Error("A flattened list exceeds the supported depth or contains a cycle.");
          }
          active.add(items);
          this.spend(items.length);
          try {
            for (let index = 0; index < items.length; index++) {
              const entry = baseCollectionEntry(items, index, raw), item = entry.value;
              if (Array.isArray(item)) {
                append(item, depth + 1, !entry.evaluated);
              } else {
                if (result.length === limit) {
                  throw new Error("A flattened list exceeds " + limit + " elements.");
                }
                result.push(entry);
              }
            }
          } finally {
            active.delete(items);
          }
        };
        append(value, 0);
        return this.derivedList(result);
      }
      if (["sum", "mean", "min", "max", "median", "stddev"].includes(name) && !args.length) {
        const numbers = value.filter((item) => typeof item === "number").map(finite2);
        if (!numbers.length) {
          return null;
        }
        if (name === "min" || name === "max") {
          return name === "min" ? Math.min(...numbers) : Math.max(...numbers);
        }
        if (name === "median") {
          this.spend(Math.ceil(numbers.length * Math.log2(numbers.length + 1)));
          numbers.sort((a, b) => a - b);
          const middle = Math.floor(numbers.length / 2);
          return numbers.length % 2 ? numbers[middle] : finite2(numbers[middle - 1] / 2 + numbers[middle] / 2);
        }
        const sum = numbers.reduce((total, item) => finite2(total + item), 0);
        if (name === "sum" || name === "mean") {
          return name === "sum" ? sum : finite2(sum / value.length);
        }
        const mean = sum / numbers.length;
        const variance = numbers.reduce((total, item) => total + (item - mean) ** 2 / numbers.length, 0);
        return finite2(Math.sqrt(variance));
      }
      if (["earliest", "latest"].includes(name) && !args.length) {
        const dates2 = value.flatMap((item) => {
          if (isBaseDate(item)) {
            const milliseconds = finite2(item.milliseconds);
            if (!moment2(milliseconds).isValid()) {
              throw new Error("Invalid date in summary values.");
            }
            return [item];
          }
          if (typeof item === "string") {
            const date = moment2(item, moment2.ISO_8601, true);
            return date.isValid() ? [this.date(item)] : [];
          }
          return [];
        });
        return dates2.length ? dates2.reduce((chosen, date) => (name === "earliest" ? date.milliseconds < chosen.milliseconds : date.milliseconds > chosen.milliseconds) ? date : chosen) : null;
      }
      if (name === "join" && args.length === 1) {
        return string(Array.from({ length: value.length }, (_, index) => {
          const item = baseOwnData(value, String(index));
          return baseValueString(typeof item === "string" || typeof item === "number" || typeof item === "boolean" ? item : readBaseCollection(value, index), 0, { remaining: 65536, spend: (amount) => this.spend(amount) });
        }).join(this.callString(first)));
      }
      if (name === "slice" && args.length >= 1 && args.length <= 2) {
        return this.derivedList(this.listEntries(value).slice(finite2(first), args[1] == null ? void 0 : finite2(args[1])));
      }
      if (name === "reverse" && !args.length) {
        return this.derivedList(this.listEntries(value).reverse());
      }
      if (name === "sort" && !args.length) {
        this.spend(Math.ceil(value.length * Math.log2(value.length + 1)));
        const values3 = this.listEntries(value), state = { remaining: 65536, spend: (amount) => this.spend(amount) };
        const sortKey = (entry) => entry.evaluated ? scalarData(entry.value) ?? baseValueString(entry.value, 0, state) : typeof entry.value === "object" && entry.value !== null ? rawCollectionSortText(entry.value, 0, state) : entry.value;
        values3.sort((a, b) => {
          if (a.value === void 0 || b.value === void 0) return a.value === b.value ? 0 : a.value === void 0 ? 1 : -1;
          const left = sortKey(a), right = sortKey(b);
          return typeof left === "number" && typeof right === "number" ? finite2(left) - finite2(right) : collectionCollator.compare(String(left), String(right));
        });
        return this.derivedList(values3);
      }
      if (name === "unique" && !args.length) {
        const buckets = /* @__PURE__ */ Object.create(null), state = { remaining: 65536, spend: (amount) => this.spend(amount) };
        for (let index = 0; index < value.length; index++) {
          const item = readBaseCollection(value, index);
          const key = baseValueString(item, 0, state), bucket = buckets[key];
          if (!bucket) buckets[key] = [item];
          else if (!bucket.some((previous) => strictEqual(previous, item, 0, state))) bucket.push(item);
        }
        return Object.values(buckets).flat();
      }
    }
    throw new BaseEvaluationTypeError("Unsupported method or value type: " + name + "().");
  }
};

// client/bases-summaries.ts
var universal = /* @__PURE__ */ new Map([
  ["Empty", 'values.filter(value.isType("null")).length'],
  ["Filled", 'values.filter(!value.isType("null")).length'],
  ["Unique", "values.unique().length"]
]);
var numeric = /* @__PURE__ */ new Map([
  ["Average", "values.mean().round(2)"],
  ["Min", "values.min()"],
  ["Max", "values.max()"],
  ["Sum", "values.sum().round(2)"],
  ["Range", "values.max() - values.min()"],
  ["Median", "values.median()"],
  ["Stddev", "values.stddev().round(2)"]
]);
var dates = /* @__PURE__ */ new Map([
  ["Earliest", "values.earliest()"],
  ["Latest", "values.latest()"],
  ["Range", "values.latest() - values.earliest()"]
]);
var booleans = /* @__PURE__ */ new Map([
  ["Checked", "values.filter(value == true).length"],
  ["Unchecked", "values.filter(value == false).length"]
]);
var builtinSummaryNames = /* @__PURE__ */ new Set([...universal.keys(), ...numeric.keys(), ...dates.keys(), ...booleans.keys()]);
function summaryName(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 128 || /[\x00-\x1f\x7f]/.test(value) || ["__proto__", "constructor", "prototype"].includes(value)) {
    throw new Error("A summary name needs 1\u2013128 characters without control or reserved names.");
  }
  return value;
}
function summaryFormula(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("A summary formula needs an expression over values.");
  }
  return parseBaseExpression(value);
}

// client/bases-group-state.ts
var MAX_BASE_GROUP_IDENTITY = 4096;
var number = (value) => typeof value === "number" && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value));
function baseGroupIdentity(value) {
  let tuple;
  if (value == null) {
    tuple = ["none"];
  } else if (typeof value === "string" || typeof value === "boolean") {
    tuple = [typeof value, value];
  } else if (number(value)) {
    tuple = ["number", Object.is(value, -0) ? 0 : value];
  } else if (value && typeof value === "object" && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const kind = descriptors.kind?.value;
    if (kind === "base-date" && number(descriptors.milliseconds?.value)) {
      tuple = ["date", descriptors.milliseconds.value];
    } else if (kind === "base-link" && typeof descriptors.path?.value === "string") {
      tuple = ["link", descriptors.path.value];
    } else if (kind === "base-url" && typeof descriptors.url?.value === "string") {
      tuple = ["url", descriptors.url.value];
    } else if (kind === "base-tag" && typeof descriptors.tag?.value === "string") {
      tuple = ["tag", descriptors.tag.value];
    } else if (kind === "base-rich" && ["image", "icon", "html"].includes(descriptors.type?.value) && typeof descriptors.data?.value === "string") {
      tuple = ["rich:" + descriptors.type.value, descriptors.data.value];
    } else if (kind === "base-duration" && baseDurationFields.every((key) => number(descriptors[key]?.value))) {
      tuple = ["duration", baseDurationFields.map((key) => descriptors[key].value === 0 ? 0 : descriptors[key].value)];
    } else {
      return null;
    }
  } else {
    return null;
  }
  const identity = "g1:" + JSON.stringify(tuple);
  return identity.length <= MAX_BASE_GROUP_IDENTITY ? identity : null;
}

// client/bases-group-order-values.ts
var MAX_BASE_GROUP_ORDER = 128;
var MAX_BASE_GROUP_ORDER_STRING = 4096;
function readBaseGroupOrderValues(value) {
  if (!Array.isArray(value) || value.length > MAX_BASE_GROUP_ORDER) {
    throw new Error("groupOrder needs a YAML list of at most 128 scalar group values. Edit this imported configuration in base source.");
  }
  const seen = /* @__PURE__ */ new Set();
  return value.map((item) => {
    if (typeof item === "bigint" && item >= BigInt(Number.MIN_SAFE_INTEGER) && item <= BigInt(Number.MAX_SAFE_INTEGER)) {
      item = Number(item);
    }
    if (!(item === null || typeof item === "boolean" || typeof item === "string" && item.length <= MAX_BASE_GROUP_ORDER_STRING && !item.includes("\0") && !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(item) || typeof item === "number" && Number.isFinite(item) && (!Number.isInteger(item) || Number.isSafeInteger(item)))) {
      throw new Error("This groupOrder contains an unsupported complex, unsafe numeric or oversized value. Use strings, safe finite numbers, booleans and null in base source. Date and link values require source review.");
    }
    const identity = baseGroupIdentity(item);
    const key = identity ?? JSON.stringify([typeof item, item]);
    if (seen.has(key)) {
      throw new Error("This groupOrder repeats a typed group value. Choose the intended entries in base source.");
    }
    seen.add(key);
    return typeof item === "number" && Object.is(item, -0) ? 0 : item;
  });
}

// client/media-policy.ts
var SCAN_CHUNK = 1 << 20;
var pdfLimits = { minZoom: 0.25, maxZoom: 5, maxPages: 1e4, maxCanvasPixels: 16 * 1024 * 1024, maxCanvasSide: 8192, maxImagePixels: 64 * 1024 * 1024 };

// client/binary.ts
var MAX_BINARY_BYTES = 16 * 1024 * 1024;

// client/bases-cards.ts
var MAX_BASE_CARD_IMAGE_BYTES = 4 * 1024 * 1024;
var MAX_BASE_CARD_PAGE_IMAGE_BYTES = 16 * 1024 * 1024;

// client/bases-table.ts
var MIN_BASE_TABLE_COLUMN_WIDTH = 40;
var MAX_BASE_TABLE_COLUMN_WIDTH = 2e3;
var MAX_BASE_TABLE_COLUMN_SIZES = 128;
var baseTableRowHeights = Object.freeze({ "": 30, medium: 60, tall: 120, extra: 240 });
function baseTablePropertyIdentity(key) {
  if (typeof key !== "string") {
    throw new Error("A table width needs a property identifier.");
  }
  const match = /^(file|formula|note)\.(.+)$/.exec(key), kind = match?.[1] ?? "note", name = match?.[2] ?? key;
  if (!name.trim() || name.length > 256 || /[\x00-\x1f\x7f]/.test(name) || /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(name) || ["constructor", "__proto__", "prototype"].includes(name)) {
    throw new Error("Unsupported table width property identifier.");
  }
  return kind + "." + name;
}
function width(value) {
  if (typeof value === "bigint" && value >= 0n && value <= BigInt(MAX_BASE_TABLE_COLUMN_WIDTH)) {
    value = Number(value);
  }
  return typeof value === "number" && Number.isFinite(value) && (value === 0 || value >= MIN_BASE_TABLE_COLUMN_WIDTH && value <= MAX_BASE_TABLE_COLUMN_WIDTH) ? value : null;
}
function supportedBaseTableColumnSizes(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length > MAX_BASE_TABLE_COLUMN_SIZES) {
    return false;
  }
  const seen = /* @__PURE__ */ new Set();
  try {
    for (const [key, number2] of Object.entries(value)) {
      const id = baseTablePropertyIdentity(key);
      if (seen.has(id) || width(number2) === null) {
        return false;
      }
      seen.add(id);
    }
  } catch {
    return false;
  }
  return true;
}
function readBaseTableOptions(view, warnings) {
  const issues = [], sizes = /* @__PURE__ */ Object.create(null), height = view.rowHeight ?? "";
  if (typeof height !== "string" || !Object.hasOwn(baseTableRowHeights, height)) {
    issues.push("Unsupported Table rowHeight is retained; short rows are used. Choose short, medium, tall or extra in Source.");
  }
  if (view.columnSize != null) {
    if (!supportedBaseTableColumnSizes(view.columnSize)) {
      issues.push("Unsupported Table columnSize is retained; automatic widths are used. Widths support distinct property keys and 40\u20132,000 px, or 0 for automatic, with at most 128 settings. Edit this configuration in Source.");
    } else {
      for (const [key, value] of Object.entries(view.columnSize)) {
        sizes[baseTablePropertyIdentity(key)] = width(value);
      }
    }
  }
  warnings.push(...issues);
  return { rowHeight: typeof height === "string" && Object.hasOwn(baseTableRowHeights, height) ? height : "", columnSize: sizes, issue: issues.join(" ") || null };
}

// client/bases-model.ts
var MAX_BASE_LIST_SEPARATOR = 256;
function listOptions(view, warnings) {
  const markers = view.markers ?? "bullet", indent = view.indentProperties ?? false, separator = view.separator ?? ", ";
  if (!["bullet", "number", "none"].includes(String(markers)) || typeof markers !== "string") {
    warnings.push("Unsupported List markers are retained; bullets are used.");
  }
  if (typeof indent !== "boolean") {
    warnings.push("Unsupported List indentation is retained; inline properties are used.");
  }
  const validSeparator = typeof separator === "string" && separator.length <= MAX_BASE_LIST_SEPARATOR && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(separator);
  if (!validSeparator) {
    warnings.push("Unsupported List separator is retained; comma-separated properties are used. Separators support at most 256 characters.");
  }
  return { markers: typeof markers === "string" && ["bullet", "number", "none"].includes(markers) ? markers : "bullet", indentProperties: indent === true, separator: validSeparator ? separator || ", " : ", " };
}
function cardsOptions(view, warnings) {
  const boundedNumber = (key, fallback, minimum, maximum) => {
    const original = view[key];
    if (original == null) {
      return fallback;
    }
    const value = typeof original === "bigint" && original >= BigInt(Math.ceil(minimum)) && original <= BigInt(Math.floor(maximum)) ? Number(original) : original;
    if (typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum) {
      return value;
    }
    warnings.push(`Unsupported Cards ${key} is retained; ${fallback} is used. Supported values range from ${minimum} to ${maximum}.`);
    return fallback;
  };
  let image = "";
  if (view.image != null && view.image !== "") {
    try {
      if (typeof view.image !== "string") {
        throw new Error();
      }
      const property = baseProperty(view.image);
      if (property.kind === "file" && property.name !== "file") {
        throw new Error();
      }
      image = view.image;
    } catch {
      warnings.push("Unsupported Cards image property is retained; covers are hidden. Choose a note/formula property or file.file.");
    }
  }
  const imageFit = view.imageFit ?? "";
  if (imageFit !== "" && imageFit !== "contain") {
    warnings.push("Unsupported Cards imageFit is retained; cover fit is used.");
  }
  return { cardSize: boundedNumber("cardSize", 200, 50, 800), image, imageFit: imageFit === "contain" ? "contain" : "", imageAspectRatio: boundedNumber("imageAspectRatio", 1, 0.25, 2.5) };
}
function record(value, message) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(message);
  }
  return value;
}
function text(value, message) {
  if (typeof value !== "string" || !value.trim() || value.length > 4096 || value.includes("\0")) {
    throw new Error(message);
  }
  return value;
}
function baseProperty(key) {
  const match = /^(file|formula|note)\.(.+)$/.exec(key);
  const kind = match ? match[1] : "note";
  const name = match ? match[2] : key;
  if (!name.trim() || name.length > 256 || /[\x00-\x1f\x7f]/.test(name) || ["constructor", "__proto__", "prototype"].includes(name)) {
    throw new Error("Unsupported Bases property name: " + name);
  }
  return { kind, name };
}
function filter(value, depth = 0) {
  if (value == null) {
    return null;
  }
  if (depth > 24) {
    throw new Error("Filter nesting exceeds 24 levels.");
  }
  if (typeof value === "string") {
    try {
      return { expression: parseBaseExpression(value) };
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error;
      }
      return { error: error.message.slice(0, 1024) };
    }
  }
  const object = record(value, "Filters must be expressions or and/or/not objects.");
  const keys = Object.keys(object);
  if (keys.length !== 1 || !["and", "or", "not"].includes(keys[0])) {
    throw new Error("A filter object needs exactly one and/or/not key.");
  }
  const operator = keys[0];
  const children = object[operator];
  if (!Array.isArray(children) || children.length > 128) {
    throw new Error("Filter groups need at most 128 conditions.");
  }
  return { operator, children: children.map((value2) => {
    const result = filter(value2, depth + 1);
    if (!result) {
      throw new Error("A filter condition cannot be null.");
    }
    return result;
  }) };
}
function sortedProperty(value) {
  const object = record(value, "Sorting/grouping needs a property and direction.");
  const property = text(object.property, "Choose a property for sorting/grouping.");
  baseProperty(property);
  const direction = object.direction ?? "ASC";
  if (direction !== "ASC" && direction !== "DESC") {
    throw new Error("Sort directions must be ASC or DESC.");
  }
  return { property, direction };
}
function canonical(key) {
  const property = baseProperty(key);
  return property.kind + "." + property.name;
}
var BaseDocument = class _BaseDocument {
  constructor(source) {
    this.source = source;
    if (typeof source !== "string" || source.length > 1024 * 1024) {
      throw new Error("A base must contain at most 1 MiB of YAML.");
    }
    this.bom = source.startsWith("\uFEFF") ? "\uFEFF" : "";
    this.eol = source.includes("\r\n") ? "\r\n" : "\n";
    this.doc = parseDocument(source.slice(this.bom.length), { uniqueKeys: true, keepSourceTokens: true, intAsBigInt: true });
    if (this.doc.errors.length || this.doc.warnings.length) {
      throw new Error("Invalid or unsupported base YAML: " + [...this.doc.errors, ...this.doc.warnings].map((error) => error.message).join("\n"));
    }
    if (!isMap(this.doc.contents)) {
      throw new Error("A base must be a YAML object containing views.");
    }
    const data = record(this.doc.toJS({ maxAliasCount: 32 }), "A base must be a YAML object.");
    this.filter = filter(data.filters);
    if (data.formulas != null) {
      const formulas = record(data.formulas, "Formulas must map names to expression strings.");
      if (Object.keys(formulas).length > 128) {
        throw new Error("A base supports at most 128 formulas.");
      }
      for (const [name, source2] of Object.entries(formulas)) {
        baseProperty("formula." + name);
        try {
          this.formulas.set(name, parseBaseExpression(text(source2, "Formula definitions must be expression strings.")));
        } catch (error) {
          this.formulaErrors.set(name, error instanceof Error ? error.message : String(error));
        }
      }
    }
    if (data.properties != null) {
      const properties = record(data.properties, "Property configuration must be an object.");
      for (const [name, value] of Object.entries(properties)) {
        const label = record(value, "Property display configuration must be an object.").displayName;
        if (label != null) {
          this.labels.set(canonical(name), text(label, "Property display names must be strings."));
        }
      }
    }
    if (data.summaries != null) {
      const definitions = record(data.summaries, "Custom summaries must map names to formula strings.");
      if (Object.keys(definitions).length > 128) {
        throw new Error("A base supports at most 128 custom summaries.");
      }
      for (const [name, source2] of Object.entries(definitions)) {
        summaryName(name);
        try {
          this.summaryFormulas.set(name, summaryFormula(source2));
        } catch (error) {
          this.summaryErrors.set(name, error instanceof Error ? error.message : String(error));
        }
      }
    }
    const views = data.views ?? [{ type: "table", name: "Table" }];
    if (!Array.isArray(views) || !views.length || views.length > 64) {
      throw new Error("A base needs between 1 and 64 named views.");
    }
    const names = /* @__PURE__ */ new Set();
    this.views = views.map((value, index) => {
      const view = record(value, "Every base view must be a YAML object.");
      const name = text(view.name, "Every base view needs a name.");
      if (names.has(name)) {
        throw new Error("Base view names must be unique: " + name);
      }
      names.add(name);
      const type = text(view.type, "Every base view needs a type.");
      const order = view.order ?? ["file.name"];
      if (!Array.isArray(order) || order.length > 64 || order.some((key) => typeof key !== "string")) {
        throw new Error("A view supports at most 64 displayed properties.");
      }
      const properties = order.map((key) => {
        baseProperty(key);
        return String(key);
      });
      if (new Set(properties.map(canonical)).size !== properties.length) {
        throw new Error("A view cannot contain duplicate displayed properties.");
      }
      const sorts = view.sort ?? [];
      if (!Array.isArray(sorts) || sorts.length > 16) {
        throw new Error("A view supports at most 16 sort properties.");
      }
      const rawLimit = view.limit == null ? null : typeof view.limit === "bigint" && view.limit >= 0n && view.limit <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(view.limit) : view.limit;
      if (rawLimit !== null && (typeof rawLimit !== "number" || !Number.isSafeInteger(rawLimit) || rawLimit < 0)) {
        throw new Error("A view limit must be a nonnegative safe integer; zero means no limit.");
      }
      const limit = rawLimit === 0 ? null : rawLimit;
      const summaries = /* @__PURE__ */ new Map();
      if (view.summaries != null) {
        const assignments = record(view.summaries, "View summaries must map properties to summary names.");
        if (Object.keys(assignments).length > 128) {
          throw new Error("A view supports at most 128 summary assignments.");
        }
        for (const [key, value2] of Object.entries(assignments)) {
          const property = canonical(key);
          if (summaries.has(property)) {
            throw new Error("A view cannot contain duplicate summary properties: " + property);
          }
          summaries.set(property, summaryName(value2));
        }
      }
      const commonKeys = /* @__PURE__ */ new Set(["type", "name", "order", "filters", "sort", "groupBy", "groupOrder", "limit", "summaries", ...type === "list" ? ["markers", "indentProperties", "separator"] : type === "cards" ? ["cardSize", "image", "imageFit", "imageAspectRatio"] : []]);
      const presentationSettings = type === "list" || type === "cards" ? Object.keys(view).filter((key) => !commonKeys.has(key)) : [];
      const viewLabel = type === "cards" ? "Cards" : "List";
      let groupOrder = null, groupOrderIssue = null;
      if (Object.hasOwn(view, "groupOrder")) {
        try {
          groupOrder = readBaseGroupOrderValues(view.groupOrder);
        } catch (error) {
          groupOrderIssue = error instanceof Error ? error.message : String(error);
        }
      }
      const warnings = [
        groupOrderIssue ?? "",
        Object.hasOwn(view, "groupOrder") && view.groupBy == null ? "groupOrder is retained but inactive without groupBy. Choose a grouping property or edit base source." : "",
        presentationSettings.length ? "Unrecognized " + viewLabel + " view settings are retained but not implemented: " + presentationSettings.slice(0, 16).map((key) => key.slice(0, 120)).join(", ") + (presentationSettings.length > 16 ? ", \u2026" : "") + "." : ""
      ].filter(Boolean);
      const list = type === "list" ? listOptions(view, warnings) : null;
      const cards = type === "cards" ? cardsOptions(view, warnings) : null;
      const table = type === "table" ? readBaseTableOptions(view, warnings) : null;
      return {
        index,
        name,
        type,
        order: properties,
        filter: filter(view.filters),
        sort: sorts.map(sortedProperty),
        groupBy: view.groupBy == null ? null : sortedProperty(view.groupBy),
        groupOrder,
        groupOrderIssue,
        limit,
        summaries,
        list,
        cards,
        table,
        warnings
      };
    });
  }
  source;
  views;
  filter;
  formulas = /* @__PURE__ */ new Map();
  formulaErrors = /* @__PURE__ */ new Map();
  summaryFormulas = /* @__PURE__ */ new Map();
  summaryErrors = /* @__PURE__ */ new Map();
  labels = /* @__PURE__ */ new Map();
  doc;
  bom;
  eol;
  view(name) {
    return this.views.find((view) => view.name === name) ?? this.views[0];
  }
  label(key) {
    return this.labels.get(canonical(key)) ?? baseProperty(key).name;
  }
  summary(view, property) {
    return this.view(view).summaries.get(canonical(property)) ?? null;
  }
  setListOptions(viewName, options) {
    const view = this.view(viewName);
    if (view.type !== "list") {
      throw new Error("Choose a List view to change its presentation.");
    }
    const warnings = [];
    listOptions({ ...options }, warnings);
    if (warnings.length) {
      throw new Error(warnings.join(" "));
    }
    const document2 = this.doc.clone();
    for (const key of ["markers", "indentProperties", "separator"]) {
      document2.setIn(["views", view.index, key], options[key]);
    }
    return this.serialize(document2);
  }
  setCardsOptions(viewName, options) {
    const view = this.view(viewName);
    if (view.type !== "cards") {
      throw new Error("Choose a Cards view to change its presentation.");
    }
    if (!options || typeof options.cardSize !== "number" || typeof options.imageAspectRatio !== "number" || typeof options.image !== "string" || typeof options.imageFit !== "string") {
      throw new Error("Cards settings need a numeric size and ratio, an image property and an image fit.");
    }
    const warnings = [];
    cardsOptions({ ...options }, warnings);
    if (warnings.length) {
      throw new Error(warnings.join(" "));
    }
    const document2 = this.doc.clone();
    for (const key of ["cardSize", "image", "imageFit", "imageAspectRatio"]) {
      const path = ["views", view.index, key], previous = document2.getIn(path, true), prior = isScalar(previous) ? previous.value : void 0;
      document2.setIn(path, options[key]);
      if ((key === "cardSize" || key === "imageAspectRatio") && !Object.is(typeof prior === "bigint" ? Number(prior) : prior, options[key])) {
        const updated = document2.getIn(path, true);
        if (isScalar(updated)) {
          updated.source = void 0;
        }
      }
    }
    return this.serialize(document2);
  }
  setSummary(viewName, property, name, custom) {
    const view = this.view(viewName), key = canonical(property);
    if (!view.order.some((column) => canonical(column) === key)) {
      throw new Error("Choose a displayed column to summarize.");
    }
    if (name !== null) {
      summaryName(name);
    }
    if (custom) {
      summaryName(custom.name);
      summaryFormula(custom.formula);
      if (custom.name !== name || builtinSummaryNames.has(custom.name) || this.summaryFormulas.has(custom.name) || this.summaryErrors.has(custom.name)) {
        throw new Error("Choose a new custom summary name. Edit existing definitions in the base source.");
      }
    }
    const document2 = this.doc.clone();
    if (!document2.has("views")) {
      document2.set("views", [{ type: "table", name: "Table" }]);
    }
    const assignments = document2.getIn(["views", view.index, "summaries"]);
    if (assignments != null && !isMap(assignments)) {
      throw new Error("Edit this aliased summary configuration in the base source.");
    }
    if (isMap(assignments)) {
      for (const item of [...assignments.items]) {
        if (canonical(String(item.key)) === key) {
          assignments.delete(item.key);
        }
      }
    }
    if (name !== null) {
      document2.setIn(["views", view.index, "summaries", property], name);
    } else if (isMap(assignments) && !assignments.items.length) {
      document2.deleteIn(["views", view.index, "summaries"]);
    }
    if (custom) {
      document2.setIn(["summaries", custom.name], custom.formula);
    }
    return this.serialize(document2);
  }
  setView(name, key, value) {
    const index = this.view(name).index;
    const document2 = this.doc.clone();
    if (!document2.has("views")) {
      document2.set("views", [{ type: "table", name: "Table" }]);
    }
    if (value === null) {
      document2.deleteIn(["views", index, key]);
    } else {
      document2.setIn(["views", index, key], value);
    }
    return this.serialize(document2);
  }
  serialize(document2) {
    const sources = /* @__PURE__ */ new WeakMap();
    visit(document2, { Scalar(_key, node) {
      if ((typeof node.value === "number" || typeof node.value === "bigint") && node.source !== void 0) {
        sources.set(node, { value: node.value, source: node.source });
      }
    } });
    const schema = document2.schema.clone();
    schema.tags = schema.tags.map((tag) => {
      const stringify = tag.stringify;
      if (!["tag:yaml.org,2002:int", "tag:yaml.org,2002:float"].includes(tag.tag) || !stringify) {
        return tag;
      }
      return { ...tag, stringify(item, context, onComment, onChompKeep) {
        const original = sources.get(item);
        return original && Object.is(item.value, original.value) ? original.source : stringify(item, context, onComment, onChompKeep);
      } };
    });
    document2.schema = schema;
    const output = this.bom + document2.toString({ lineWidth: 0 }).replace(/\r?\n/g, this.eol);
    new _BaseDocument(output);
    return output;
  }
};

// client/bases-note-defaults.ts
import { parseDocument as parseDocument4 } from "yaml";

// client/bases-note-template.ts
import { isMap as isMap2, isNode, isScalar as isScalar2, parseDocument as parseDocument2 } from "yaml";

// client/property-types.ts
import moment4 from "moment";

// client/contracts.ts
function jsonNumberIdentity(value) {
  const [mantissa, exponent] = value.toLowerCase().split("e");
  const decimal = mantissa.split(".")[1]?.length ?? 0;
  const digits = mantissa.replace(/^[+-]/, "").replace(".", "");
  const significant = digits.replace(/^0+|0+$/g, "");
  const trailing = digits.length - digits.replace(/0+$/, "").length;
  return significant ? `${mantissa.startsWith("-") ? "-" : ""}${significant}e${Number(exponent ?? 0) - decimal + trailing}` : "0";
}

// client/dom.ts
import DOMPurify from "dompurify";
import moment3 from "moment";

// client/error-record.ts
function describeError(value, seen = /* @__PURE__ */ new Set()) {
  const read = (key) => {
    try {
      return value && typeof value === "object" ? Reflect.get(value, key) : void 0;
    } catch {
      return void 0;
    }
  };
  const stringify = (item) => {
    try {
      return String(item).slice(0, 65536);
    } catch {
      return "[unprintable error]";
    }
  };
  const stack = read("stack"), hasStack = typeof stack === "string" && stack.length > 0;
  const result = { name: stringify(read("name") ?? "Error"), message: stringify(read("message") ?? value), stack: stringify(hasStack ? stack : new Error("Reported here").stack), stackOrigin: hasStack ? "original" : "reported" };
  for (const key of ["code", "operation", "path"]) {
    const detail = read(key);
    if (typeof detail === "string") {
      result[key] = stringify(detail);
    }
  }
  if (seen.has(value) || seen.size >= 8) {
    return { ...result, cause: void 0 };
  }
  seen.add(value);
  const cause = read("cause"), errors = read("errors");
  return {
    ...result,
    ...cause !== void 0 ? { cause: describeError(cause, seen) } : {},
    ...Array.isArray(errors) ? { errors: errors.slice(0, 16).map((error) => describeError(error, seen)) } : {}
  };
}

// client/error-log.ts
var session = crypto.randomUUID();
var records = [];
var journalKey = "slopsidian:error-log:" + session;
var fileName = "errors-" + (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-") + "-" + session + ".jsonl";
var queue = Promise.resolve();
var storageFailure = null;
var logPath = "OPFS/Slopsidian/logs/" + fileName;
var persisted = 0;
var ipc = null;
try {
  if (typeof __require === "function") {
    ipc = __require("electron").ipcRenderer ?? null;
  }
} catch {
}
function emergencyJournal() {
  try {
    localStorage.setItem(journalKey, records.map((record2) => JSON.stringify(record2)).join("\n") + "\n");
  } catch (error) {
    storageFailure = "Error journal: " + describeError(error).message;
    console.error(storageFailure);
  }
}
async function logDirectory() {
  const root = await navigator.storage.getDirectory();
  return await (await root.getDirectoryHandle("Slopsidian", { create: true })).getDirectoryHandle("logs", { create: true });
}
function recordError(error, source = "notification", location) {
  let context = {};
  try {
    const app = Reflect.get(globalThis, "app"), leaf = app?.workspace.activeLeaf;
    context = { vault: app?.vault.rootPath ?? null, file: app?.workspace.getActiveFile()?.path ?? null, view: leaf?.view.getViewType() ?? null, leafId: leaf?.id };
  } catch {
  }
  const record2 = {
    schemaVersion: 1,
    id: session + ":" + records.length,
    session,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    source,
    error: describeError(error),
    page: globalThis.location.origin + globalThis.location.pathname,
    context: { ...context, ...location }
  };
  records.push(record2);
  if (ipc) {
    try {
      const result = ipc.sendSync("vault:error-log", "append", record2);
      if (!result?.ok) {
        throw new Error(result?.error ?? "The desktop error log did not acknowledge this error.");
      }
      logPath = result.path;
    } catch (failure2) {
      storageFailure = describeError(failure2).message;
      emergencyJournal();
      console.error("Error log write failed:", failure2);
    }
  } else {
    emergencyJournal();
    queue = queue.then(async () => {
      const file = await (await logDirectory()).getFileHandle(fileName, { create: true });
      const size = (await file.getFile()).size;
      const stream = await file.createWritable({ keepExistingData: true });
      try {
        await stream.seek(size);
        await stream.write(JSON.stringify(record2) + "\n");
        await stream.close();
        persisted++;
        if (persisted === records.length) {
          localStorage.removeItem(journalKey);
        }
      } catch (error2) {
        await stream.abort().catch(() => {
        });
        throw error2;
      }
    }).catch((failure2) => {
      storageFailure = describeError(failure2).message;
      console.error("Error log write failed; local journal retained:", failure2);
    });
  }
  console.info("SLOPSIDIAN_DIAGNOSTIC", JSON.stringify(record2));
  return record2;
}
async function flushErrorLog() {
  await queue;
  return { path: logPath, storageFailure };
}
async function readErrorLog() {
  await queue;
  if (ipc) {
    const result = ipc.sendSync("vault:error-log", "read");
    if (!result?.ok) {
      throw new Error(result?.error ?? "Cannot read the desktop error log.");
    }
    return result.text;
  }
  const entries = /* @__PURE__ */ new Map();
  const add = (text3) => {
    for (const line of text3.split("\n").filter(Boolean)) {
      const record2 = JSON.parse(line);
      entries.set(record2.id, record2);
    }
  };
  try {
    const directory = await logDirectory();
    for await (const [name, handle] of directory.entries()) {
      if (name.startsWith("errors-") && name.endsWith(".jsonl") && handle.kind === "file") {
        add(await (await handle.getFile()).text());
      }
    }
  } catch (error) {
    console.error("Cannot read the OPFS error log; reading the journal:", error);
  }
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith("slopsidian:error-log:")) {
      add(localStorage.getItem(key) ?? "");
    }
  }
  return [...entries.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp)).map((record2) => JSON.stringify(record2)).join("\n");
}
async function downloadErrorLog() {
  const url = URL.createObjectURL(new Blob([await readErrorLog()], { type: "application/x-ndjson" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "slopsidian-errors.jsonl";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1e3);
}
function recordHostError(message, stack) {
  const error = new Error(message);
  error.name = "HostError";
  error.stack = stack;
  recordError(error, "host");
}
Object.assign(globalThis, { slopsidianDiagnostics: { current: () => [...records], flush: flushErrorLog, read: readErrorLog, download: downloadErrorLog, reportHostError: recordHostError } });

// client/property-types.ts
var propertyTypes = ["text", "multitext", "number", "checkbox", "date", "datetime", "aliases", "tags"];
function propertyName(value) {
  const name = value;
  if (!name.trim() || name.length > 256 || /[\x00-\x1f\x7f]/.test(name)) {
    throw new Error("Enter a property name of 1 to 256 characters without control characters.");
  }
  return name;
}
function parsePropertyValue(type, text3, checked = false) {
  if (type === "checkbox") {
    return checked;
  }
  if (["multitext", "aliases", "tags"].includes(type)) {
    return text3.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
  }
  if (type === "number") {
    const literal = text3.trim();
    const radix = /^0x[0-9a-f]+$/i.test(literal) ? 16 : /^0o[0-7]+$/.test(literal) ? 8 : 0;
    if (radix) {
      const value2 = parseInt(literal.slice(2), radix);
      if (!Number.isSafeInteger(value2)) {
        throw new Error("This integer is beyond JavaScript's safe range. Use a text property to retain its exact digits.");
      }
      return value2;
    }
    const value = Number(text3);
    if (!text3.trim() || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text3.trim()) || !Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) {
      throw new Error("Enter a finite number that JavaScript can represent safely.");
    }
    if (jsonNumberIdentity(text3.trim()) !== jsonNumberIdentity(JSON.stringify(value))) {
      throw new Error("This number would lose precision. Use a text property to retain its exact digits.");
    }
    return value;
  }
  if (type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text3) || !moment4(text3, "YYYY-MM-DD", true).isValid()) {
      throw new Error("Use a valid YYYY-MM-DD date.");
    }
    return text3;
  }
  if (type === "datetime") {
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(text3) || !moment4.parseZone(text3, moment4.ISO_8601, true).isValid()) {
      throw new Error("Use a valid ISO date and time.");
    }
    return text3;
  }
  if (type === "text") {
    return text3;
  }
  throw new Error("Editing this property type is not implemented; its original YAML was preserved: " + type);
}

// client/bases-note-template.ts
var MAX_TEMPLATE_FRONTMATTER = 262144;
function safeName(name) {
  if (typeof name !== "string") throw new Error("Template property names must be strings.");
  propertyName(name);
  if (["__proto__", "prototype", "constructor", "<<"].includes(name.toLowerCase())) throw new Error("The template contains an unsupported property name: " + name);
  return name;
}
function same(a, b, seen = /* @__PURE__ */ new WeakMap()) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const prior = seen.get(a);
  if (prior) return prior === b;
  seen.set(a, b);
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && same(Reflect.get(a, key), Reflect.get(b, key), seen));
}
function parsed(frontmatter) {
  if (new TextEncoder().encode(frontmatter).byteLength > MAX_TEMPLATE_FRONTMATTER) throw new Error("Template properties exceed the 256 KiB new-note limit.");
  const doc = parseDocument2(frontmatter, { uniqueKeys: true, keepSourceTokens: true, intAsBigInt: true });
  if (doc.errors.length || doc.warnings.length || doc.contents && !isMap2(doc.contents)) throw new Error("The saved template needs valid mapping frontmatter before its properties can be copied.");
  const map = isMap2(doc.contents) ? doc.contents : null, data = doc.toJS({ maxAliasCount: 32 }) ?? {};
  if (map) for (const pair of map.items) {
    if (!isScalar2(pair.key)) throw new Error("Template property names must be literal strings.");
    safeName(pair.key.value);
  }
  if (map) for (const pair of map.items) {
    const node = pair.value;
    if (isScalar2(pair.key) && isScalar2(node) && typeof node.source === "string" && Object.is(Number(node.source), -0)) data[String(pair.key.value)] = -0;
  }
  const ancestors = /* @__PURE__ */ new Set();
  let nodes = 0;
  const visit3 = (value, depth = 0) => {
    if (++nodes > 65536 || depth > 64) throw new Error("Template property values exceed the supported review depth or size.");
    if (!value || typeof value !== "object") return;
    if (ancestors.has(value)) throw new Error("Recursive template aliases need source editing.");
    ancestors.add(value);
    for (const child of Object.values(value)) visit3(child, depth + 1);
    ancestors.delete(value);
  };
  visit3(data);
  return { map, doc, data };
}
function readBaseNoteTemplate(content, assigned) {
  const text3 = content.replace(/^\ufeff/, ""), open = /^---\r?\n/.exec(text3), close = open ? /^---(?:\r?\n|$)/m.exec(text3.slice(open[0].length)) : null;
  const frontmatter = open && close ? text3.slice(open[0].length, open[0].length + close.index) : "", { map, data } = parsed(frontmatter);
  const names = map?.items.map((pair) => safeName(isScalar2(pair.key) ? pair.key.value : null)) ?? [], properties = [], preserved = [];
  const identities = /* @__PURE__ */ new Map();
  for (const name of names) {
    const key = name.toLowerCase();
    identities.set(key, (identities.get(key) ?? 0) + 1);
  }
  for (const name of names) {
    const raw = data[name], value = typeof raw === "bigint" && raw >= BigInt(Number.MIN_SAFE_INTEGER) && raw <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(raw) : raw;
    try {
      if (properties.length >= 16 || identities.get(name.toLowerCase()) > 1) throw new Error();
      const type = assigned(name) ?? (typeof value === "string" ? "text" : typeof value === "number" ? "number" : typeof value === "boolean" ? "checkbox" : Array.isArray(value) && value.every((item) => typeof item === "string") ? "multitext" : "unknown");
      const field = { name, type, text: Array.isArray(value) ? value.join("\n") : typeof value === "string" ? value : Object.is(value, -0) ? "-0" : String(value), checked: value === true };
      if (field.text.length > 16384 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(field.text)) throw new Error();
      if (!same(parsePropertyValue(type, field.text, field.checked), value)) throw new Error();
      if (Array.isArray(value) && (value.length > 256 || new Set(value.map((item) => String(item).toLowerCase())).size !== value.length)) throw new Error();
      const node = map?.get(name, true);
      if (type === "number" && isScalar2(node) && typeof node.source === "string") parsePropertyValue("number", node.source);
      properties.push(Object.freeze(field));
    } catch {
      preserved.push(name);
    }
  }
  return Object.freeze({ frontmatter, names: Object.freeze(names), properties: Object.freeze(properties), preserved: Object.freeze(preserved) });
}
function mergeBaseNoteTemplate(seed, fields, removed, eol) {
  const { map, data } = parsed(seed.frontmatter), expected = { ...data }, edits = [], additions = [];
  const names = /* @__PURE__ */ new Set();
  for (const name of removed) {
    safeName(name);
    if (!seed.names.includes(name)) throw new Error("Only a displayed template property can be removed.");
    names.add(name);
    delete expected[name];
  }
  const changed = fields.filter(({ draft }) => {
    const old = seed.properties.find((field) => field.name === draft.name);
    return names.has(draft.name) || !old || old.type !== draft.type || old.text !== draft.text || old.checked !== draft.checked;
  });
  for (const { draft, value } of changed) {
    names.delete(draft.name);
    expected[draft.name] = value;
  }
  const source = seed.frontmatter, entries = map?.items ?? [];
  const yamlLiteral2 = (value) => (Object.is(value, -0) ? "-0" : JSON.stringify(value)).replaceAll("\x85", "\\u0085").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
  const comma = (from, to) => {
    let comment = false;
    for (let at = from; at < to; at++) {
      if (source[at] === "\n") comment = false;
      else if (!comment && source[at] === "#") comment = true;
      else if (!comment && source[at] === ",") return at;
    }
    return -1;
  };
  if (map?.flow) for (let index = 0; index < entries.length; index++) {
    const key = entries[index].key;
    if (!isScalar2(key) || !names.has(String(key.value))) continue;
    const first = index;
    while (index + 1 < entries.length && isScalar2(entries[index + 1].key) && names.has(String(entries[index + 1].key.value))) index++;
    const last = entries[index], value = last.value, lastKey = last.key;
    let from = key.range[0], to = isNode(value) ? value.range[1] : isNode(lastKey) ? lastKey.range[1] : key.range[1];
    const trailing = index === entries.length - 1 ? comma(to, map.range[1] - 1) : -1;
    if (index + 1 < entries.length) {
      const next = entries[index + 1].key, separator = comma(to, isNode(next) ? next.range[0] : to);
      if (separator < 0) throw new Error("This flow template needs source editing.");
      to = separator + 1;
    } else if (first) {
      const previous = entries[first - 1].value, start = isNode(previous) ? previous.range[1] : 0, separator = comma(start, from);
      if (separator < 0) throw new Error("This flow template needs source editing.");
      from = separator;
    }
    if (trailing >= 0) to = trailing + 1;
    edits.push({ from, to, insert: "" });
  }
  for (let index = 0; index < entries.length; index++) {
    const pair = entries[index], key = isScalar2(pair.key) ? safeName(pair.key.value) : "", field = changed.find((item) => item.draft.name === key), node = map.get(key, true);
    if (!names.has(key) && !field) continue;
    if (!pair.key || !isScalar2(pair.key) || !pair.key.range) throw new Error("This template property needs editing in its source.");
    if (names.has(key)) {
      if (map.flow) continue;
      let from = pair.key.range[0], to = node?.range?.[2] ?? pair.key.range[2];
      from = source.lastIndexOf("\n", from - 1) + 1;
      if (source.slice(to, to + 2) === "\r\n") to += 2;
      else if (source[to] === "\n") to++;
      edits.push({ from, to, insert: "" });
    } else if (field) {
      if (!node || !node.range) throw new Error("This template property's value needs source editing.");
      const literal = yamlLiteral2(field.value);
      edits.push({ from: node.range[0], to: node.range[1], insert: (source[node.range[0] - 1] === ":" ? " " : "") + literal + (source[node.range[1]] === "#" ? " " : "") });
    }
  }
  for (const field of changed) if (!seed.names.includes(field.draft.name)) additions.push(yamlLiteral2(field.draft.name) + ": " + yamlLiteral2(field.value));
  if (additions.length) {
    const at = map?.flow ? map.range[1] - 1 : map?.range?.[2] ?? source.length;
    const remaining = entries.filter((pair) => !isScalar2(pair.key) || !names.has(String(pair.key.value))).length;
    const last = entries.at(-1), lastValue = last?.value, trailingComma = map?.flow && last && isScalar2(last.key) && !names.has(String(last.key.value)) && isNode(lastValue) && comma(lastValue.range[1], at) >= 0;
    edits.push({ from: at, to: at, insert: map?.flow ? (remaining && !trailingComma ? ", " : "") + additions.join(", ") : (at && source[at - 1] !== "\n" ? eol : "") + additions.join(eol) + eol });
  }
  const removals = [];
  for (const edit of edits.filter((edit2) => !edit2.insert).sort((a, b) => a.from - b.from)) {
    const previous = removals.at(-1);
    if (previous && edit.from <= previous.to) previous.to = Math.max(previous.to, edit.to);
    else removals.push({ ...edit });
  }
  let result = source, end = source.length;
  for (const edit of [...edits.filter((edit2) => edit2.insert), ...removals].sort((a, b) => b.from - a.from || b.to - a.to)) {
    if (edit.to > end) throw new Error("Overlapping template changes need a fresh explicit review.");
    result = result.slice(0, edit.from) + edit.insert + result.slice(edit.to);
    end = edit.from;
  }
  result = result.replace(/\r\n?/g, "\n").replaceAll("\n", eol);
  const actual = parsed(result).data;
  const normalized = (value) => typeof value === "number" && Number.isSafeInteger(value) && !Object.is(value, -0) ? BigInt(value) : Array.isArray(value) ? value.map(normalized) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalized(item)])) : value;
  if (!same(normalized(actual), normalized(expected))) throw new Error("These changes would affect another template value or alias. Edit the saved template or review a simpler draft.");
  return result;
}

// client/markdown.ts
import { markdownLanguage } from "@codemirror/lang-markdown";
import { isAlias, isMap as isMap3, isNode as isNode2, isScalar as isScalar3, isSeq, parseDocument as parseDocument3, visit as visit2 } from "yaml";
var individualWordCharacter = /[\u0f00\u0f40-\u0f47\u0f49-\u0f6c\u0f88-\u0f8c\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff\u4e00-\u9fd5]/u;
var groupedWordCharacter = new RegExp(`(?!${individualWordCharacter.source})(?=[\\u0000-\\uffff])\\p{L}|[-'\\u2019\\u0b80-\\u0bff]`, "u");

// client/links.ts
var LinkCreationError = class extends Error {
};
function newLinkedNotePath(target2, sourcePath, defaultFolder = "") {
  if (!target2.path.trim() || /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target2.path)) {
    throw new LinkCreationError("A missing heading or external URL cannot be created as a note.");
  }
  const relative = /^(?:\.{1,2})[\\/]/.test(target2.path);
  const folder = relative ? parentPath(sourcePath) : /[\\/]/.test(target2.path) ? "" : defaultFolder === "/" ? "" : defaultFolder;
  const path = normalizeVaultPath((folder ? folder + "/" : "") + target2.path);
  if (!path || path.split("/").some((part) => part.startsWith(".") || part.length > 255 || /[. ]$|[<>:"|?*\x00-\x1f]/.test(part) || /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])($|\.)/i.test(part))) {
    throw new LinkCreationError("The linked note needs a valid path inside the vault.");
  }
  const name = path.split("/").at(-1);
  if (name.includes(".") && !/\.md$/i.test(name)) {
    throw new LinkCreationError("Use an explicit .md extension for a new note with dots; missing attachments cannot be created as notes.");
  }
  return /\.md$/i.test(path) ? path : path + ".md";
}
function parentPath(path) {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
}
function normalizeVaultPath(path) {
  const result = [];
  for (const part of path.replaceAll("\\", "/").split("/")) {
    if (part === "" || part === ".") {
      continue;
    }
    if (part === "..") {
      if (!result.length) {
        return null;
      }
      result.pop();
    } else if (part.includes("\0")) {
      return null;
    } else {
      result.push(part);
    }
  }
  return result.join("/");
}

// client/bases-note-defaults.ts
function target(node) {
  if (node.type === "call" && node.callee.type === "name" && node.callee.name === "list" && node.args.length === 1) return target(node.args[0]);
  if (node.type === "name") return { kind: node.name === "file" ? "file" : "note", name: node.name };
  if (node.type !== "member" || node.object.type !== "name" || node.key.type !== "literal") return null;
  const namespace = ["note", "file", "formula"].includes(node.object.name);
  if (node.computed ? !namespace || !["string", "number", "boolean"].includes(typeof node.key.value) : typeof node.key.value !== "string") return null;
  const name = String(node.key.value);
  return namespace ? { kind: node.object.name, name } : { kind: "note", name: node.object.name + "." + name };
}
function safeName2(name) {
  if (propertyName(name) !== name || ["__proto__", "prototype", "constructor", "<<"].includes(name.toLowerCase())) throw new Error("Choose a safe, exact property name.");
  return name;
}
function text2(value) {
  if (value.length > 16384 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(value)) throw new Error("The inferred value exceeds the supported text/Unicode limit.");
  return JSON.stringify(value).replaceAll("\x85", "\\u0085").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
}
function yaml(value, depth = 0, budget = { remaining: 65536 }) {
  if (--budget.remaining < 0 || depth > 64) throw new Error("The inferred value exceeds the review depth or size.");
  if (value === null) return "null";
  if (typeof value === "string") return text2(value);
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) throw new Error("An inferred number is not exactly representable.");
    return Object.is(value, -0) ? "-0" : String(value);
  }
  if (Array.isArray(value)) {
    if (value.length > 1024) throw new Error("An inferred list exceeds 1,024 values.");
    return "[" + value.map((item) => yaml(item, depth + 1, budget)).join(", ") + "]";
  }
  return "{" + Object.entries(value).map(([key, item]) => text2(key) + ": " + yaml(item, depth + 1, budget)).join(", ") + "}";
}
function inferBaseNoteDefaults(model, viewName, assigned, context) {
  const warnings = /* @__PURE__ */ new Set(), values3 = /* @__PURE__ */ new Map(), equalities = /* @__PURE__ */ new Map(), conflicts = /* @__PURE__ */ new Set();
  const dependencies = /* @__PURE__ */ new Set(), folders = [], types = new Map(context?.types.map((info) => [info.name.toLowerCase(), info]) ?? []);
  const warn = (message) => {
    if (warnings.size < 32) warnings.add(message);
  };
  const skipped = () => warn("Some filters need values entered manually. OR, negated rules, strict comparisons and unsupported expressions do not supply defaults.");
  const type = (name) => types.get(name.toLowerCase())?.type ?? assigned(name) ?? "text";
  const addFolder = (path, exact) => {
    const folder = /^\/+$/u.test(path) ? "/" : exact ? path : path.replace(/^\/+|\/+$/g, "");
    if (!exact && !folder) return;
    try {
      const destination = (folder && folder !== "/" ? folder + "/" : "") + "__bases_default__.md";
      if (folder.includes("\\") || newLinkedNotePath({ path: destination, subpath: "" }, "") !== destination) throw new Error();
      folders.push({ path: folder, exact });
    } catch {
      warn("A folder filter does not identify a supported vault folder. Choose the destination manually.");
    }
  };
  const assign = (name, value, equality = false, missingOnly = false) => {
    safeName2(name);
    const key = name.toLowerCase(), previous = values3.get(key), encoded = yaml(value);
    if (previous && previous.name !== name) conflicts.add(key);
    if (equality) {
      const prior = equalities.get(key);
      if (prior !== void 0 && prior !== encoded) conflicts.add(key);
      else equalities.set(key, encoded);
    }
    if (!missingOnly || !previous) values3.set(key, { name, value });
  };
  let count = 0;
  let fileDependent = false;
  let prototypesUsed = false;
  const placement = () => {
    if (!folders.length) return null;
    const length = (path) => path === "/" ? 0 : path.length;
    const candidate = [...folders].sort((a, b) => length(b.path) - length(a.path) || Number(b.path === "/") - Number(a.path === "/"))[0].path;
    if (folders.every((value) => value.exact ? value.path === candidate : !value.path || value.path === "/" || value.path === candidate || candidate.startsWith(value.path + "/"))) return candidate;
    warn("Folder filters conflict. Choose an existing destination manually.");
    return null;
  };
  const next = () => {
    if (++count > 2048) throw new Error("These filters exceed the default-inference review limit. Enter the new note explicitly.");
  };
  try {
    const data = parseDocument4(model.source.replace(/^\ufeff/, ""), { intAsBigInt: true }).toJS({ maxAliasCount: 32 });
    const formulas = /* @__PURE__ */ new Map();
    for (const [name, source] of Object.entries(data.formulas ?? {})) {
      try {
        formulas.set(name, parseBaseExpression(String(source), (literal) => {
          parsePropertyValue("number", literal);
        }));
      } catch {
      }
    }
    const now = context?.now ?? Date.now(), empty = { path: "", name: "", basename: "", extension: "", stat: { ctime: 0, mtime: 0, size: 0 }, properties: {}, tags: [], links: [] };
    if (!Number.isFinite(now)) throw new Error("The inference preview needs a valid clock snapshot.");
    const active = context?.context ?? empty, catalog = new Map((context?.files ?? []).map((file) => [file.path, file])), budget = { remaining: 1e5 };
    const observedLink = (file) => {
      if (file?.path) dependencies.add(file.path);
    };
    const fallback = BaseEvaluator.inferredDefaults(active, [...types.values()], formulas, catalog, budget, now, observedLink, () => {
      prototypesUsed = true;
    });
    let phase = "folder", evaluator = fallback;
    let remainingValues = 65536;
    const convert = (value, depth = 0) => {
      if (--remainingValues < 0 || depth > 64) throw new Error("An inferred value exceeds the supported depth or size.");
      const kind = value && typeof value === "object" ? localBaseValueKind(value) : null;
      if (kind === "duration" && isBaseDuration(value)) return baseDurationText(value);
      if (kind === "date" && isBaseDate(value)) return baseDateText(value);
      if (kind === "url" && isBaseUrl(value)) return value.url;
      if (kind === "tag" && isBaseTag(value)) return value.tag;
      if (isBaseRichValue(value)) return value.data;
      if (isBaseRegExp(value) || isBaseFormulas(value)) return baseValueString(value);
      if (kind === "link" && isBaseLink(value) || kind === "file") {
        const link = isBaseLink(value) ? value : { kind: "base-link", path: value.file.path, display: "" };
        if (!context?.linkText) throw new Error("A file/link default needs the current vault resolver.");
        const result = context.linkText(link);
        if (result.path) dependencies.add(result.path);
        return result.text;
      }
      if (value === null || ["string", "number", "boolean"].includes(typeof value)) return value;
      if (Array.isArray(value)) {
        if (value.length > 1024) throw new Error("An inferred list exceeds 1,024 values.");
        return Array.from({ length: value.length }, (_, index) => convert(readBaseCollection(value, index), depth + 1));
      }
      if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).map((key) => [key, convert(readBaseCollection(value, key), depth + 1)]));
      throw new Error("This expression does not supply serializable note properties.");
    };
    const evaluate = (node) => {
      const visitedFormulas = /* @__PURE__ */ new Set();
      const visit3 = (value2) => {
        next();
        if (value2.type === "name" && ["this", "file"].includes(value2.name.toLowerCase())) {
          if (!context || !active.path) throw new Error("This default needs a saved query context.");
          if (value2.name.toLowerCase() === "file" && phase === "properties") fileDependent = true;
          else dependencies.add(active.path);
        }
        if (value2.type === "member") {
          if (phase === "properties" && value2.object.type === "name" && value2.object.name.toLowerCase() === "file" && value2.key.type === "literal" && ["ctime", "mtime"].includes(String(value2.key.value).toLowerCase())) warn("New-file time defaults use this preview's time; actual filesystem timestamps can differ.");
          if (value2.object.type === "name" && value2.object.name.toLowerCase() === "formula") {
            const requested = evaluator.evaluate(value2.key);
            if (typeof requested === "string") {
              const key = formulas.has(requested) ? requested : [...formulas.keys()].find((name) => name.toLowerCase() === requested.toLowerCase()) ?? requested;
              if (!visitedFormulas.has(key)) {
                visitedFormulas.add(key);
                const formula = formulas.get(key);
                if (formula) visit3(formula);
              }
            }
          }
          visit3(value2.object);
          visit3(value2.key);
        } else if (value2.type === "call") {
          visit3(value2.callee);
          value2.args.forEach(visit3);
        } else if (value2.type === "list") value2.items.forEach(visit3);
        else if (value2.type === "unary") visit3(value2.operand);
        else if (value2.type === "binary") {
          visit3(value2.left);
          visit3(value2.right);
        }
      };
      visit3(node);
      let value;
      if (evaluator === fallback) value = fallback.evaluateDefault(node);
      else try {
        value = evaluator.evaluate(node);
      } catch {
        value = fallback.evaluateDefault(node);
      }
      const result = convert(value);
      yaml(result);
      return result;
    };
    const expression = (node) => {
      next();
      if (node.type === "binary" && node.op === "&&") {
        for (const child of [node.left, node.right]) {
          try {
            expression(child);
          } catch (error) {
            if (count > 2048) throw error;
            warn("A filter cannot supply exact supported defaults. Enter its values manually.");
          }
        }
        return;
      }
      if (node.type === "unary" && node.op === "!" && node.operand.type === "call" && node.operand.callee.type === "member" && node.operand.callee.key.type === "literal" && node.operand.callee.key.value === "isEmpty" && !node.operand.args.length) {
        if (phase === "folder") return;
        const property = target(node.operand.callee.object);
        if (property?.kind === "note") {
          assign(property.name, "", false, true);
          return;
        }
      }
      if (node.type === "binary" && ["==", ">=", "<="].includes(node.op)) {
        for (const [left, right] of node.op === "==" ? [[node.left, node.right], [node.right, node.left]] : [[node.left, node.right]]) {
          const property = target(left);
          if (!property) continue;
          const folderRule = property.kind === "file" && property.name === "folder" && node.op === "==";
          if (phase === "folder" ? !folderRule : folderRule) continue;
          const value = evaluate(right);
          if (property.kind === "note") {
            assign(property.name, value, node.op === "==");
            return;
          }
          if (property.kind === "file" && property.name === "folder" && node.op === "==" && typeof value === "string") {
            addFolder(value, true);
            return;
          }
          if (property.kind === "file" && property.name === "ext" && value === "md" && node.op === "==") return;
        }
      }
      if (node.type === "call" && node.callee.type === "member" && node.callee.key.type === "literal" && typeof node.callee.key.value === "string" && node.args.length) {
        const property = target(node.callee.object), method = node.callee.key.value;
        if (property) {
          const folderRule = property.kind === "file" && method === "inFolder";
          if (phase === "folder" ? !folderRule : folderRule) return;
          const args = node.args.map(evaluate);
          let value = args.length === 1 ? args[0] : args;
          if (property.kind === "note" && ["startsWith", "endsWith", "contains", "containsAny", "containsAll"].includes(method)) {
            if (type(property.name) === "multitext" && !Array.isArray(value)) value = [value];
            assign(property.name, value);
            return;
          }
          if (property.kind === "file" && typeof value === "string") {
            if (method === "inFolder") {
              addFolder(value, false);
              return;
            }
            if (method === "hasProperty") {
              assign(value, null, false, true);
              return;
            }
            if (method === "hasTag") {
              const previous = values3.get("tags");
              if (!previous || Array.isArray(previous.value)) assign("tags", [...previous?.value ?? [], value]);
              return;
            }
          }
        }
      }
      if (node.type === "literal" && node.value === true) return;
      if (phase === "properties") skipped();
    };
    const expressions = [];
    const filter2 = (value, depth = 0) => {
      next();
      if (depth > 24) throw new Error("These filters exceed the default-inference nesting limit. Enter the new note explicitly.");
      if (value == null) return;
      if (typeof value === "string") {
        try {
          expressions.push(parseBaseExpression(value, (literal) => {
            parsePropertyValue("number", literal);
          }));
        } catch (error) {
          if (count > 2048) throw error;
          warn("A filter cannot supply exact supported defaults. Enter its values manually.");
        }
        return;
      }
      if (typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 1 && Object.hasOwn(value, "and")) {
        const children = Reflect.get(value, "and");
        if (Array.isArray(children)) {
          for (const child of children) filter2(child, depth + 1);
          return;
        }
      }
      skipped();
    };
    filter2(data.filters);
    filter2(data.views?.[model.view(viewName).index]?.filters);
    const apply = () => {
      for (const node of expressions) try {
        expression(node);
      } catch (error) {
        if (count > 2048) throw error;
        warn("A filter cannot supply exact supported defaults. Enter its values manually.");
      }
    };
    apply();
    const folder = placement(), proposed = context?.newFile?.(folder) ?? { ...empty, path: (folder && folder !== "/" ? folder + "/" : "") + "New note.md", name: "New note.md", basename: "New note", extension: "md", stat: { ctime: now, mtime: now, size: 0 } };
    phase = "properties";
    evaluator = new BaseEvaluator({ ...proposed, properties: {}, types: {} }, active, formulas, catalog, budget, now, observedLink);
    apply();
    for (const key of model.view(viewName).order) {
      const property = baseProperty(key);
      if (property.kind === "note") {
        try {
          assign(property.name, null, false, true);
        } catch {
          warn("A visible property cannot supply a safe empty default.");
        }
      }
    }
  } catch (error) {
    return Object.freeze({ properties: Object.freeze([]), folder: null, warnings: Object.freeze([error instanceof Error ? error.message : "Unable to infer these defaults. Enter the note explicitly."]) });
  }
  const lines = [];
  for (const [key, entry] of values3) {
    if (conflicts.has(key)) {
      warn(`Conflicting filters for "${entry.name}". Enter that property manually.`);
      continue;
    }
    try {
      lines.push(text2(entry.name) + ": " + yaml(entry.value));
    } catch {
      warn(`"${entry.name}" cannot supply an exact supported default. Enter it manually.`);
    }
  }
  let seed;
  try {
    seed = readBaseNoteTemplate(lines.length ? "---\n" + lines.join("\n") + "\n---\n" : "", assigned);
  } catch {
    return Object.freeze({ properties: Object.freeze([]), folder: null, warnings: Object.freeze(["These inferred defaults exceed the supported complete review. Enter the note explicitly."]) });
  }
  return Object.freeze({
    properties: seed.properties,
    folder: placement(),
    seed,
    dependencies: Object.freeze([...dependencies].sort()),
    fileDependent,
    prototypeTypes: prototypesUsed ? Object.freeze([...types.values()].map((info) => Object.freeze({ ...info }))) : void 0,
    warnings: Object.freeze([...warnings])
  });
}

// client/bases-note-creation.ts
var MAX_BASE_NOTE_PROPERTIES = 16;
var MAX_BASE_NOTE_VALUE = 16384;
var MAX_BASE_NOTE_BODY = 131072;
var MAX_BASE_NOTE_BYTES = 262144;
function boundedText(value, maximum, description) {
  if (typeof value !== "string" || value.length > maximum || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(value)) {
    throw new Error(description + " is too large or contains unsupported control/Unicode characters.");
  }
}
function yamlLiteral(value) {
  if (Object.is(value, -0)) {
    return "-0";
  }
  const literal = JSON.stringify(value);
  if (typeof literal !== "string") {
    throw new Error("Only supported literal property values can be created.");
  }
  return literal.replaceAll("\x85", "\\u0085").replaceAll("\u2028", "\\u2028").replaceAll("\u2029", "\\u2029");
}
function planBaseNote(draft, assignedWidget, template) {
  if (!draft || !Array.isArray(draft.properties) || draft.properties.length > MAX_BASE_NOTE_PROPERTIES) {
    throw new Error("Create a note with at most 16 properties.");
  }
  if (draft.lineEnding !== "\n" && draft.lineEnding !== "\r\n") {
    throw new Error("Choose LF or CRLF line endings.");
  }
  boundedText(draft.body, MAX_BASE_NOTE_BODY, "The new-note body");
  if (draft.body.startsWith("\uFEFF")) {
    throw new Error("The new-note body must not start with a BOM. New notes use UTF-8 without BOM.");
  }
  const seen = /* @__PURE__ */ new Set(), bindings = [], yaml2 = [], values3 = [];
  for (const field of draft.properties) {
    if (!field || typeof field.name !== "string" || typeof field.type !== "string" || typeof field.checked !== "boolean") {
      throw new Error("Every property needs a name, supported type and value.");
    }
    const name = propertyName(field.name), identity = name.toLowerCase();
    boundedText(name, 256, "The property name");
    if (["__proto__", "prototype", "constructor", "<<"].includes(identity) || seen.has(identity)) {
      throw new Error("Choose unique safe property names, including their letter case.");
    }
    seen.add(identity);
    boundedText(field.text, MAX_BASE_NOTE_VALUE, "Each property value");
    if (!propertyTypes.includes(field.type)) {
      throw new Error("Choose a supported property type.");
    }
    const assigned = assignedWidget(name);
    if (assigned !== null && assigned !== field.type) {
      throw new Error(`Property "${name}" uses its assigned ${assigned} type. Choose that type before review.`);
    }
    const value = parsePropertyValue(field.type, field.text, field.checked);
    values3.push({ draft: field, value });
    if (Array.isArray(value) && (value.length > 256 || new Set(value.map((item) => String(item).toLowerCase())).size !== value.length)) {
      throw new Error("Lists support at most 256 distinct items, including their letter case.");
    }
    yaml2.push(yamlLiteral(name) + ": " + yamlLiteral(value));
    bindings.push(Object.freeze({ name, type: field.type, assigned }));
  }
  const eol = draft.lineEnding, body = draft.body.replace(/\r\n?/g, "\n").replaceAll("\n", eol);
  const frontmatter = template ? mergeBaseNoteTemplate(template, values3, draft.removedProperties ?? [], eol) : yaml2.join(eol);
  const content = (frontmatter ? "---" + eol + frontmatter + (frontmatter.endsWith(eol) ? "" : eol) + "---" + eol : "") + body;
  if (new TextEncoder().encode(content).byteLength > MAX_BASE_NOTE_BYTES) {
    throw new Error("The prepared note exceeds 256 KiB of UTF-8 text. Reduce its properties or body.");
  }
  return Object.freeze({ content, properties: Object.freeze(bindings), lineEnding: eol });
}
export {
  BaseDocument,
  inferBaseNoteDefaults,
  planBaseNote
};
