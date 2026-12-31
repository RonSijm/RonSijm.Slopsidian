var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});

// client/bases-expression.ts
import moment2 from "moment";

// client/bounded-regexp.ts
var values = /* @__PURE__ */ new WeakMap();
var isBaseRegExp = (value) => value !== null && typeof value === "object" && values.has(value);
var escape = (text4) => text4.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
  const compiled = values.get(value), global = value.flags.includes("g"), matches2 = [];
  if (global) compiled.lastIndex = 0;
  do {
    const match = execute(value, input, spend);
    if (!match) break;
    matches2.push(match);
    if (global && match.end === match.index) compiled.lastIndex = match.end + (/[uv]/.test(value.flags) && (input.codePointAt(match.end) ?? 0) > 65535 ? 2 : 1);
  } while (global);
  let result = "", from = 0;
  for (const match of matches2) {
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
function parseBaseDuration(text4, now) {
  const iso = /P(?:([.,\d]+)Y)?(?:([.,\d]+)M)?(?:([.,\d]+)W)?(?:([.,\d]+)D)?T(?:([.,\d]+)H)?(?:([.,\d]+)M)?(?:([.,\d]+)S)?/.exec(text4);
  if (iso) {
    const part = (index2) => iso[index2] === void 0 ? 0 : finite(parseInt(iso[index2]));
    return createBaseDuration([part(1), part(2), finite(7 * part(3) + part(4)), part(5), part(6), part(7), 0], now);
  }
  const short = /^(-?\d+) ?([dhmswMy]|(?:second|minute|hour|day|week|month|year)[s]?)$/.exec(text4);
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
function baseCollectionEntry(value, key, raw2 = false) {
  const name = String(key), state = states.get(value);
  return { value: baseOwnData(value, name), evaluated: state ? state.evaluated.has(name) : !raw2 };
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
function baseUrlTarget(value) {
  try {
    const target2 = new URL(value.url);
    return ["http:", "https:"].includes(target2.protocol) ? target2.href : null;
  } catch {
    return null;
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
var baseFileData = (value) => value !== null && typeof value === "object" && fileValues.has(value) ? value.file : null;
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
var baseLinkDisplay = (value) => {
  const alias = linkDisplays.get(value);
  return alias == null ? null : baseValueString(alias);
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
function comparisonLink(text4) {
  if (!text4.startsWith("[[") || !text4.endsWith("]]")) return null;
  const body = text4.slice(2, -2), at = body.lastIndexOf("|"), path = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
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
function baseEqual(left, right, depth = 0) {
  return strictEqual(left, right, depth, { remaining: 65536 });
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
function compareBaseValues(left, right) {
  if (left == null) {
    return right == null ? 0 : 1;
  }
  if (right == null) {
    return -1;
  }
  if (isBaseDate(left) && isBaseDate(right)) {
    return left.milliseconds - right.milliseconds;
  }
  if (typeof left === "number" && typeof right === "number") {
    return finite2(left) - finite2(right);
  }
  if (typeof left === "boolean" && typeof right === "boolean") {
    return Number(left) - Number(right);
  }
  if (isBaseUrl(left) || isBaseUrl(right) || isBaseTag(left) || isBaseTag(right) || isBaseRichValue(left) || isBaseRichValue(right)) return (baseStringData(left) ?? baseValueString(left)).localeCompare(baseStringData(right) ?? baseValueString(right), "en", { numeric: true });
  return baseDisplay(left).localeCompare(baseDisplay(right), "en", { numeric: true });
}
function baseDisplay(value, depth = 0) {
  if (depth > 8) {
    return "Structured value";
  }
  if (value == null) {
    return "";
  }
  if (isBaseRegExp(value) || isBaseRichValue(value) || isBaseFormulas(value)) return baseValueString(value).slice(0, 2e3);
  if (isBaseUrl(value)) {
    return (value.display == null ? value.url : baseValueString(value.display)).slice(0, 2e3);
  }
  if (isBaseTag(value)) {
    return value.tag.slice(0, 2e3);
  }
  if (isBaseDuration(value)) {
    return baseDurationText(value).slice(0, 2e3);
  }
  if (Array.isArray(value)) {
    return Array.from({ length: Math.min(128, value.length) }, (_, index) => baseDisplay(readBaseCollection(value, index), depth + 1)).join(", ").slice(0, 2e3);
  }
  if (isBaseDate(value)) {
    return relativeDates.has(value) ? baseDateText(value) : moment2(value.milliseconds).format("YYYY-MM-DD HH:mm:ss");
  }
  if (isBaseLink(value)) {
    return String(value.display).slice(0, 2e3);
  }
  if (isFileValue(value)) return value.file.extension === "md" ? value.file.basename : value.file.name;
  if (typeof value === "object") {
    return "Structured value";
  }
  if (typeof value === "number") {
    finite2(value);
  }
  return String(value).slice(0, 2e3);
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
    const limit2 = this.summaryValues === null ? 1024 : 1e4;
    if (value.length > limit2) {
      throw new Error(`Formula lists exceed ${limit2.toLocaleString("en")} elements.`);
    }
    this.spend(value.length);
  }
  resolveLink(value, root = false, raw2 = false, comparison = false) {
    let resolver = linkResolvers.get(this.files);
    if (!resolver) {
      this.spend(this.files.size);
      resolver = createBaseLinkResolver([...this.files.values()]);
      linkResolvers.set(this.files, resolver);
    }
    this.spend(1);
    const result = resolver(raw2 ? value.path : baseLinkpath(value.path), root ? "" : linkSources.get(value) ?? "", (work) => this.spend(work));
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
  collectionValue(value, frontmatter2, key) {
    if (value == null || typeof value === "function") return null;
    if (frontmatter2 && key?.toLowerCase() === "tags") {
      const tags2 = typeof value === "string" ? [value] : Array.isArray(value) && value.filter((item) => item != null).every((item) => typeof item === "string") ? value : null;
      if (tags2) {
        this.list(tags2);
        return createBaseTagList(tags2.map((item) => string(item)));
      }
    }
    if (typeof value === "number") return finite2(value);
    if (value instanceof Date) return dateValue(finite2(Date.prototype.getTime.call(value)));
    if (frontmatter2 && typeof value === "string") {
      if (value.startsWith("[[") && value.endsWith("]]")) {
        const body = value.slice(2, -2), at = body.lastIndexOf("|"), path = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
        return linkValue(path, alias ?? path.replace(/\.md$/i, ""), alias, frontmatter2.path);
      }
      if (validBaseUrl(value, true)) return createBaseUrl(string(value));
      if (/^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}(?::?\d{2})?)?)?$/.test(value)) return this.date(value);
    }
    if (Array.isArray(value) || typeof value === "object") {
      const result = createBaseCollection(value, (key2, item) => this.collectionValue(item, frontmatter2, key2), (amount) => this.spend(amount));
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
        const raw2 = isFileValue(first) ? first.file.path : this.callString(first), refs = file.references ?? file.links.map((link) => ({ link }));
        this.spend(refs.length);
        return refs.some((ref) => target2 ? this.resolveLink(linkValue(ref.link, "", null, file.path)) === target2 : ref.link === raw2);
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
      const text4 = this.callString(value);
      if (["lower", "trim"].includes(name) && !args.length) {
        return name === "lower" ? text4.toLowerCase() : text4.trim();
      }
      if (name === "title" && !args.length) {
        return string(text4.split(" ").map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" "));
      }
      if (name === "reverse" && !args.length) {
        return text4.split("").reverse().join("");
      }
      if (name === "repeat" && args.length === 1) {
        const count = Math.trunc(finite2(first));
        if (text4.length * Math.max(0, count) > 65536) {
          throw new Error("A formula string exceeds 65,536 characters.");
        }
        return string(text4.repeat(count));
      }
      if (["startsWith", "endsWith", "contains"].includes(name) && args.length === 1) {
        const query = this.callString(first);
        return name === "contains" ? query !== "" && text4.toLowerCase().includes(query.toLowerCase()) : name === "startsWith" ? text4.startsWith(query) : text4.endsWith(query);
      }
      if (name === "split" && args.length >= 1 && args.length <= 2) {
        const result = text4.split(this.callString(first), args[1] == null ? void 0 : finite2(args[1]));
        this.list(result);
        return result;
      }
      if (name === "replace" && args.length === 2) {
        return isBaseRegExp(first) ? string(baseRegExpReplace(first, text4, this.callString(args[1]), (amount) => this.spend(amount))) : this.callString(first) === "" ? value : string(text4.split(this.callString(first)).join(this.callString(args[1])));
      }
      if (name === "slice" && args.length >= 1 && args.length <= 2) {
        return text4.slice(finite2(first), args[1] == null ? void 0 : finite2(args[1]));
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
        const result = [], active = /* @__PURE__ */ new Set(), limit2 = this.summaryValues === null ? 1024 : 1e4;
        const append = (items, depth, raw2 = false) => {
          if (depth > 96 || active.has(items)) {
            throw new Error("A flattened list exceeds the supported depth or contains a cycle.");
          }
          active.add(items);
          this.spend(items.length);
          try {
            for (let index = 0; index < items.length; index++) {
              const entry = baseCollectionEntry(items, index, raw2), item = entry.value;
              if (Array.isArray(item)) {
                append(item, depth + 1, !entry.evaluated);
              } else {
                if (result.length === limit2) {
                  throw new Error("A flattened list exceeds " + limit2 + " elements.");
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

// client/bases-creation-settings.ts
import { isAlias as isAlias2, isMap as isMap3, isNode as isNode2, parseDocument as parseDocument3 } from "yaml";

// client/bases-model.ts
import { isMap, isScalar, parseDocument, visit } from "yaml";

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
function summaryKind(value) {
  return typeof value === "number" ? "number" : isBaseDate(value) ? "date" : typeof value === "boolean" ? "boolean" : "other";
}
function builtinSummaries(kind) {
  return new Map([...universal, ...kind === "number" ? numeric : kind === "date" ? dates : kind === "boolean" ? booleans : []]);
}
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
function baseGroupOrderIdentity(value) {
  if (value == null) {
    return '["null"]';
  }
  if (typeof value === "string" || typeof value === "boolean") {
    return JSON.stringify([typeof value, value]);
  }
  if (typeof value === "number" && Number.isFinite(value) && (!Number.isInteger(value) || Number.isSafeInteger(value))) {
    return JSON.stringify(["number", Object.is(value, -0) ? 0 : value]);
  }
  return null;
}

// client/media-policy.ts
var SCAN_CHUNK = 1 << 20;
var pdfLimits = { minZoom: 0.25, maxZoom: 5, maxPages: 1e4, maxCanvasPixels: 16 * 1024 * 1024, maxCanvasSide: 8192, maxImagePixels: 64 * 1024 * 1024 };

// client/binary.ts
var MAX_BINARY_BYTES = 16 * 1024 * 1024;
function encodeBinary(value) {
  if (!(value instanceof ArrayBuffer) || value.byteLength > MAX_BINARY_BYTES) {
    throw new Error("Binary files must be ArrayBuffers up to 16 MiB.");
  }
  const bytes = new Uint8Array(value), chunks = [];
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    chunks.push(String.fromCharCode(...bytes.subarray(offset, offset + 32768)));
  }
  return btoa(chunks.join(""));
}
function decodeBinary(value) {
  if (typeof value !== "string" || value.length > Math.ceil(MAX_BINARY_BYTES / 3) * 4 || value.length % 4 !== 0) {
    throw new Error("Binary content must be valid Base64 within 16 MiB.");
  }
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  if (/[^A-Za-z0-9+/]/.test(value.slice(0, value.length - padding))) {
    throw new Error("Binary content must be valid Base64.");
  }
  const raw2 = atob(value);
  if (raw2.length > MAX_BINARY_BYTES || btoa(raw2) !== value) {
    throw new Error("Invalid or oversized Base64 binary content.");
  }
  return Uint8Array.from(raw2, (character) => character.charCodeAt(0));
}

// client/bases-cards.ts
var MAX_BASE_CARD_IMAGE_BYTES = 4 * 1024 * 1024;
var MAX_BASE_CARD_PAGE_IMAGE_BYTES = 16 * 1024 * 1024;
function baseCardCover(value) {
  for (let depth = 0; Array.isArray(value); depth++) {
    if (depth >= 24) {
      return { kind: "error", message: "The cover list exceeds the supported nesting limit." };
    }
    value = value[0];
  }
  if (value == null || value === "") {
    return null;
  }
  if (isBaseLink(value) || isBaseUrl(value) || isBaseTag(value) || isBaseRichValue(value)) {
    value = baseStringData(value);
  } else if (typeof value === "object" && Object.hasOwn(value, "kind") && Reflect.get(value, "kind") === "base-file") {
    const file = Reflect.get(value, "file");
    value = file && typeof file === "object" ? Reflect.get(file, "path") : null;
  }
  if (typeof value !== "string") {
    return { kind: "error", message: "A card cover needs a vault image path, link or #RRGGBB color." };
  }
  if (/^#[a-f\d]{6}$/i.test(value)) {
    return { kind: "color", color: value };
  }
  const path = value.replace(/^!?\[\[([\s\S]*)\]\]$/, "$1").split(/(?<!\\)\|/, 1)[0];
  if (!path || path.length > 4096 || /[\x00-\x1f\x7f]/.test(path) || /^(?:[a-z][a-z\d+.-]*:|\/\/|\\\\)/i.test(path.trim())) {
    return { kind: "error", message: "Only vault raster images and #RRGGBB colors are supported as card covers. External and filesystem URLs are retained." };
  }
  return { kind: "path", path };
}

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
function richCell(value, depth = 0) {
  const file = baseFileData(value);
  if (file) return { link: file.path };
  if (isBaseLink(value)) return { link: value.path };
  if (isBaseUrl(value)) {
    const target2 = baseUrlTarget(value);
    return target2 ? { link: target2, external: true } : {};
  }
  if (isBaseRichValue(value)) return { rich: { type: value.type, data: value.data } };
  if (Array.isArray(value) && depth < 8) {
    const parts = Array.from({ length: Math.min(128, value.length) }, (_, index) => {
      const item = readBaseCollection(value, index);
      return { text: baseDisplay(item), ...richCell(item, depth + 1) };
    });
    if (parts.some((part) => part.rich || part.parts || part.link)) return { parts };
  }
  return {};
}
function supportedBaseView(type) {
  return type === "table" || type === "list" || type === "cards";
}
function baseListCellVisible(cell) {
  return !cell.error && !cell.empty;
}
function baseListRowVisible(cells, options) {
  return options.indentProperties ? Boolean(cells[0] && baseListCellVisible(cells[0])) : cells.some(baseListCellVisible);
}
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
      const limit2 = rawLimit === 0 ? null : rawLimit;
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
        limit: limit2,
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
function matches(value, evaluator, depth = 0) {
  if (!value) {
    return true;
  }
  if (depth > 24) {
    throw new Error("Filter nesting exceeds 24 levels.");
  }
  if ("error" in value) {
    throw new Error(value.error);
  }
  if ("expression" in value) {
    return baseTruthy(evaluator.evaluate(value.expression));
  }
  if (value.operator === "or") {
    return value.children.some((child) => matches(child, evaluator, depth + 1));
  }
  if (value.operator === "not") {
    return !value.children.some((child) => matches(child, evaluator, depth + 1));
  }
  return value.children.every((child) => matches(child, evaluator, depth + 1));
}
function queryBase(query, observeGroupValue) {
  if (query.export !== void 0 && query.export !== true) {
    throw new Error("Invalid Bases export mode.");
  }
  if (query.files.length > 1e4) {
    throw new Error("Bases currently supports at most 10,000 files per query.");
  }
  const document2 = new BaseDocument(query.text);
  const view = document2.view(query.view);
  if (!supportedBaseView(view.type)) {
    throw new Error(`The ${view.type} view is retained but not implemented. Choose a table, list or cards view or edit its source.`);
  }
  if (view.groupBy && view.groupOrderIssue) {
    throw new Error(view.groupOrderIssue + " Its source was preserved; no automatic group order was substituted.");
  }
  const manual = view.groupBy && view.groupOrder !== null ? new Map(view.groupOrder.map((value, index) => [baseGroupOrderIdentity(value), index])) : null;
  const files = new Map(query.files.map((file) => [file.path, file]));
  const budget = { remaining: 1e6 };
  const now = query.now ?? Date.now();
  const errors = [];
  const filterErrors = (value, scope) => {
    if (!value || errors.length >= 50) {
      return;
    }
    if ("error" in value) {
      errors.push(scope + ": " + value.error);
    } else if ("children" in value) {
      for (const child of value.children) {
        filterErrors(child, scope);
      }
    }
  };
  filterErrors(document2.filter, "Global filter");
  filterErrors(view.filter, "View filter");
  const invalidFilter = errors.length > 0;
  const propertyExpressions = /* @__PURE__ */ new Map();
  const keys = [.../* @__PURE__ */ new Set([...view.order, ...view.sort.map((sort) => sort.property), ...view.groupBy ? [view.groupBy.property] : [], ...view.cards?.image ? [view.cards.image] : []])];
  for (const key of keys) {
    const property = baseProperty(key);
    propertyExpressions.set(key, parseBaseExpression(property.kind + "[" + JSON.stringify(property.name) + "]"));
  }
  const rows = [];
  const issue = (message) => {
    if (errors.length < 50) {
      errors.push(message);
    }
  };
  for (const file of invalidFilter ? [] : files.values()) {
    if (file.queryEligible === false) continue;
    const evaluator = new BaseEvaluator(file, query.context, document2.formulas, files, budget, now);
    try {
      if (!matches(document2.filter, evaluator) || !matches(view.filter, evaluator)) {
        continue;
      }
    } catch (error) {
      issue(file.path + ": " + (error instanceof Error ? error.message : String(error)));
      if (budget.remaining < 0) {
        throw error;
      }
      continue;
    }
    const values3 = /* @__PURE__ */ new Map();
    const failures = /* @__PURE__ */ new Map();
    for (const key of keys) {
      try {
        const property = baseProperty(key);
        if (property.kind === "formula" && document2.formulaErrors.has(property.name)) {
          throw new Error(document2.formulaErrors.get(property.name));
        }
        values3.set(key, evaluator.evaluate(propertyExpressions.get(key)));
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.set(key, message);
        issue(file.path + " / " + key + ": " + message);
        if (budget.remaining < 0) {
          throw error;
        }
      }
    }
    const cells = view.order.map((key) => {
      if (failures.has(key)) {
        return { text: "#ERROR", error: failures.get(key) };
      }
      const value = values3.get(key);
      try {
        const target2 = isBaseUrl(value) ? baseUrlTarget(value) : null;
        return { text: baseDisplay(value), ...!query.export ? richCell(value) : {}, ...query.export && typeof value === "number" && Number.isFinite(value) ? { exportNumber: true } : {}, ...value == null || value === "" || Array.isArray(value) && !value.length ? { empty: true } : {}, ...isBaseUrl(value) ? target2 ? { link: target2, external: true } : {} : isBaseLink(value) ? { link: value.path } : key === "file.name" || key === "file.basename" || key === "file.fullname" || key === "file.path" ? { link: file.path } : {} };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        failures.set(key, message);
        issue(file.path + " / " + key + ": " + message);
        return { text: "#ERROR", error: message };
      }
    });
    const search = query.search.trim().toLowerCase().slice(0, 1024);
    if (search && !cells.some((cell) => cell.text.toLowerCase().includes(search))) {
      continue;
    }
    const group = view.groupBy ? values3.get(view.groupBy.property) : null;
    if (group !== null && typeof group === "object" && !isBaseDate(group) && !isBaseLink(group) && !isBaseUrl(group) && !isBaseTag(group) && !isBaseDuration(group) && !isBaseRichValue(group)) {
      throw new Error("Grouping structured/list properties or regular expressions is not implemented. Choose a scalar, date or link property, a duration or a rich string value.");
    }
    if (manual && (isBaseDate(group) || isBaseLink(group) || isBaseUrl(group) || isBaseTag(group) || isBaseDuration(group) || isBaseRichValue(group))) {
      throw new Error("Manual groupOrder for date or link group values, URLs, tags, durations or rich values is not implemented. Literal string group values stay distinct from rich values; edit this view in base source or remove groupOrder for automatic grouping.");
    }
    if (view.groupBy) observeGroupValue?.(group);
    if (manual && !manual.has(baseGroupOrderIdentity(group))) {
      continue;
    }
    rows.push({ path: file.path, values: values3, failures, cells, group, groupKey: "" });
  }
  const automaticGroups = /* @__PURE__ */ new Map();
  if (view.groupBy && !manual) {
    const groups2 = [], typed = [], index = /* @__PURE__ */ new Map();
    const evaluator = new BaseEvaluator(query.context, query.context, document2.formulas, files, budget, now);
    const keys2 = (value) => {
      if (isBaseDuration(value)) return ["duration:" + baseDurationMilliseconds(value, now)];
      if (isBaseUrl(value) || isBaseTag(value) || isBaseRichValue(value)) value = baseStringData(value);
      if (value == null) return ["null"];
      if (typeof value === "number" || typeof value === "boolean") return ["number:" + Number(value)];
      if (typeof value === "string") {
        let duration = [];
        try {
          const parsed2 = parseBaseDuration(value, now);
          if (parsed2) duration = ["duration:" + baseDurationMilliseconds(parsed2, now)];
        } catch {
        }
        return ["string:" + value, ...!Number.isNaN(Number(value)) ? ["number:" + Number(value)] : [], ...duration];
      }
      return [];
    };
    for (const row of rows) {
      const entries = keys2(row.group), candidates = entries.length ? [.../* @__PURE__ */ new Set([...typed, ...entries.flatMap((key) => index.get(key) ?? [])])].sort((a, b) => a.rank - b.rank) : groups2;
      let group = candidates.find((group2) => evaluator.valuesEqual(group2.value, row.group));
      if (!group) {
        group = { value: row.group, rank: groups2.length };
        groups2.push(group);
        if (!entries.length) typed.push(group);
        for (const key of entries) {
          const bucket = index.get(key) ?? [];
          bucket.push(group);
          index.set(key, bucket);
        }
      }
      row.group = group.value;
      automaticGroups.set(row, group);
    }
    [...groups2].sort((a, b) => compareBaseValues(a.value, b.value)).forEach((group, rank) => {
      group.rank = rank;
    });
  }
  rows.sort((left, right) => {
    if (view.groupBy) {
      const group = manual ? manual.get(baseGroupOrderIdentity(left.group)) - manual.get(baseGroupOrderIdentity(right.group)) : automaticGroups.get(left).rank - automaticGroups.get(right).rank;
      if (group) {
        return group * (!manual && view.groupBy.direction === "DESC" ? -1 : 1);
      }
    }
    for (const sort of view.sort) {
      const value = compareBaseValues(left.values.get(sort.property), right.values.get(sort.property));
      if (value) {
        return value * (sort.direction === "DESC" ? -1 : 1);
      }
    }
    return left.path.localeCompare(right.path, "en", { numeric: true });
  });
  const matched = rows.length;
  const limited = view.limit == null ? rows : rows.slice(0, view.limit);
  if (query.export && (limited.length > 2e3 || (limited.length + 1) * view.order.length > 1e5)) {
    throw new Error("Export supports at most 2,000 rows and 100,000 cells. Narrow the view or its limit; no partial export was produced.");
  }
  const columns = view.order.map((key) => ({ key, label: document2.label(key), summaryKind: summaryKind(limited.find((row) => row.values.get(key) != null)?.values.get(key)) }));
  const summarize = (entries, scope) => columns.map((column) => {
    const name = document2.summary(view.name, column.key);
    if (name === null) {
      return null;
    }
    try {
      if (document2.summaryErrors.has(name)) {
        throw new Error(document2.summaryErrors.get(name));
      }
      const definition = document2.summaryFormulas.get(name);
      if (entries.some((row) => row.failures.has(column.key))) {
        throw new Error("Some values could not be evaluated. Fix the column's cell errors before summarizing it.");
      }
      const firstValue = entries.find((row) => row.values.get(column.key) != null)?.values.get(column.key);
      const kind = summaryKind(firstValue);
      const builtin = firstValue == null ? void 0 : builtinSummaries(kind).get(name);
      if (!definition && !builtin) {
        if (builtinSummaryNames.has(name)) return { name, text: "No value" };
        throw new Error("Unknown summary: " + name + ".");
      }
      const values3 = entries.map((row) => row.values.get(column.key) ?? null);
      const evaluator = new BaseEvaluator(query.context, query.context, /* @__PURE__ */ new Map(), files, budget, now);
      const value = evaluator.evaluateSummary(definition ?? parseBaseExpression(builtin), values3);
      if (value != null && typeof value === "object" && !isBaseDate(value) && !isBaseLink(value) && !isBaseUrl(value) && !isBaseTag(value) && !isBaseDuration(value) && !isBaseRichValue(value) && !isBaseRegExp(value) && !isBaseFormulas(value) && !baseFileData(value)) {
        throw new Error("A summary must return a single scalar, date, duration, rich string, regular expression, namespace or file/link value.");
      }
      return { name, text: value == null ? "No value" : baseDisplay(value), ...!query.export ? richCell(value) : {} };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      issue(scope + " / " + column.key + " / " + name + ": " + message);
      return { name, text: "#ERROR", error: message };
    }
  });
  const groups = [];
  if (manual) {
    let start = 0;
    for (const [index, value] of view.groupOrder.entries()) {
      const key = "group-" + index, identity = baseGroupOrderIdentity(value);
      let count = 0;
      while (start + count < limited.length && baseGroupOrderIdentity(limited[start + count].group) === identity) {
        limited[start + count].groupKey = key;
        count++;
      }
      groups.push({ key, value, label: baseDisplay(value) || "No value", count, start });
      start += count;
    }
  } else if (view.groupBy) {
    for (const [index, row] of limited.entries()) {
      const prior = groups.at(-1);
      if (prior && baseEqual(prior.value, row.group)) {
        prior.count++;
        row.groupKey = prior.key;
      } else {
        row.groupKey = "group-" + groups.length;
        groups.push({ key: row.groupKey, value: row.group, label: baseDisplay(row.group) || "No value", count: 1, start: index });
      }
    }
  }
  const pages = Math.max(1, Math.ceil(limited.length / 100));
  const page = Number.isSafeInteger(query.page) ? Math.max(0, Math.min(pages - 1, query.page)) : 0;
  const visible = query.export ? limited : limited.slice(page * 100, page * 100 + 100), visibleGroups = new Set(visible.map((row) => row.groupKey));
  const summaries = summarize(limited, "All rows");
  const listNumbers = /* @__PURE__ */ new Map();
  if (view.list) {
    let groupKey = null, number2 = 0;
    for (const row of limited) {
      if (row.groupKey !== groupKey) {
        groupKey = row.groupKey;
        number2 = 0;
      }
      if (baseListRowVisible(row.cells, view.list)) {
        listNumbers.set(row, ++number2);
      }
    }
  }
  return {
    columns,
    summaries,
    ...query.export ? { exported: true } : {},
    rows: visible.map((row) => ({
      path: row.path,
      cells: row.cells,
      group: view.groupBy ? baseDisplay(row.group) || "No value" : "",
      groupKey: row.groupKey,
      ...view.list ? { listNumber: listNumbers.get(row) ?? 0 } : {},
      ...view.cards ? { cover: view.cards.image ? row.failures.has(view.cards.image) ? { kind: "error", message: row.failures.get(view.cards.image) } : baseCardCover(row.values.get(view.cards.image)) : null } : {}
    })),
    total: limited.length,
    matched,
    page,
    pages,
    groupProperty: view.groupBy ? canonical(view.groupBy.property) : null,
    groups: groups.map((group) => ({
      key: group.key,
      identity: baseGroupIdentity(group.value),
      label: group.label,
      count: group.count,
      ...manual && !group.count && (query.export || page === Math.min(pages - 1, Math.floor(group.start / 100))) ? { renderEmpty: true } : {},
      ...groups.length > 1 && (visibleGroups.has(group.key) || manual && !group.count && (query.export || page === Math.min(pages - 1, Math.floor(group.start / 100)))) ? { summaries: summarize(limited.slice(group.start, group.start + group.count), "Group " + group.label) } : {}
    })),
    errors,
    warnings: [...view.warnings, ...[...document2.formulaErrors].map(([name, error]) => "Formula " + name + ": " + error)]
  };
}

// client/markdown.ts
import { markdownLanguage } from "@codemirror/lang-markdown";
import { isAlias, isMap as isMap2, isNode, isScalar as isScalar2, isSeq, parseDocument as parseDocument2, visit as visit2 } from "yaml";
var displayPattern = /\$\$(?!\$)((?:\\[\s\S]|(?!\$\$)[^\\\n])+?)\$\$/y;
var inlinePattern = /\$(?![\s$])((?:\\.|[^$\\\n])+?)(?<!\s)\$(?!\d)/y;
var closerPattern = /\$\$[ \t]*(?=\r?\n|$)/g;
var blankPattern = /\r?\n[ \t]*\r?\n/g;
function allMatches(pattern, text4, from = 0) {
  const result = [];
  pattern.lastIndex = from;
  for (let match = pattern.exec(text4); match; match = pattern.exec(text4)) {
    result.push({ index: match.index, end: match.index + match[0].length });
  }
  return result;
}
function firstAtLeast(items, position) {
  let low = 0;
  let high = items.length;
  while (low < high) {
    const middle = low + high >> 1;
    if (items[middle].index < position) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return items[low];
}
function matchInlineMath(src, offset = 0) {
  displayPattern.lastIndex = offset;
  const display = displayPattern.exec(src);
  if (display && display[1].trim() && !display[1].includes("`")) {
    return { raw: display[0], tex: display[1].trim(), display: true, block: false };
  }
  inlinePattern.lastIndex = offset;
  const inline = inlinePattern.exec(src);
  if (inline && !inline[1].includes("`")) {
    return { raw: inline[0], tex: inline[1], display: false, block: false };
  }
  return null;
}
function scanMath(text4, excluded = [], atoms = []) {
  const spans = [];
  const blocked = mergeRanges([...excluded]);
  const atomic = [...atoms].sort((left, right) => left.from - right.from);
  const firstEnding = (ranges, position) => {
    let low = 0;
    let high = ranges.length;
    while (low < high) {
      const middle = low + high >> 1;
      if (ranges[middle].to <= position) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    return low;
  };
  const within = (ranges, index2) => {
    const range = ranges[firstEnding(ranges, index2)];
    return range && range.from <= index2 ? range : void 0;
  };
  const closers = allMatches(closerPattern, text4);
  const blanks = allMatches(blankPattern, text4);
  let lineStart = 0;
  let lineEnd = -1;
  let index = 0;
  while (index < text4.length) {
    const jump = within(blocked, index) ?? within(atomic, index);
    if (jump) {
      index = Math.max(jump.to, index + 1);
      continue;
    }
    const character = text4[index];
    if (character === "\\") {
      index += 2;
      continue;
    }
    if (character !== "$") {
      index++;
      continue;
    }
    if (index > lineEnd) {
      lineStart = text4.lastIndexOf("\n", index - 1) + 1;
      const newline = text4.indexOf("\n", index);
      lineEnd = newline < 0 ? text4.length : newline;
    }
    let match = null;
    let start = index;
    if (text4[index + 1] === "$" && index - lineStart <= 3 && /^ *$/.test(text4.slice(lineStart, index))) {
      const bodyStart = index + 2;
      const closer = firstAtLeast(closers, bodyStart);
      const blank = firstAtLeast(blanks, bodyStart);
      if (closer && !(blank && blank.index < closer.index)) {
        const tex = text4.slice(bodyStart, closer.index).trim();
        if (tex) {
          match = { raw: text4.slice(lineStart, closer.end), tex, display: true, block: true };
          start = lineStart;
        }
      }
      if (match && overlaps(blocked, index, start + match.raw.length)) {
        match = null;
        start = index;
      }
    }
    if (!match) {
      match = matchInlineMath(text4, index);
    }
    if (match) {
      const to = start + match.raw.length;
      let partial = false;
      for (let at = firstEnding(atomic, start); at < atomic.length && atomic[at].from < to; at++) {
        if (!(start <= atomic[at].from && atomic[at].to <= to)) {
          partial = true;
          break;
        }
      }
      if (!overlaps(blocked, start, to) && !partial) {
        spans.push({ ...match, from: start, to });
        index = to;
        continue;
      }
    }
    index += text4[index + 1] === "$" ? 2 : 1;
  }
  return spans;
}
var individualWordCharacter = /[\u0f00\u0f40-\u0f47\u0f49-\u0f6c\u0f88-\u0f8c\u3041-\u3096\u309d-\u309f\u30a1-\u30fa\u30fc-\u30ff\u4e00-\u9fd5]/u;
var groupedWordCharacter = new RegExp(`(?!${individualWordCharacter.source})(?=[\\u0000-\\uffff])\\p{L}|[-'\\u2019\\u0b80-\\u0bff]`, "u");
function sourcePositions(content) {
  const lines = [0];
  for (let index = 0; index < content.length; index++) {
    if (content[index] === "\n") {
      lines.push(index + 1);
    }
  }
  const location = (offset) => {
    let low = 0;
    let high = lines.length;
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2);
      if (lines[middle] <= offset) {
        low = middle;
      } else {
        high = middle;
      }
    }
    return { line: low, ch: offset - lines[low], offset };
  };
  return (from, to) => ({ start: location(from), end: location(to) });
}
function markdownParseSource(content) {
  return content.includes("\r\n") ? content.replace(/\r(?=\n)/g, " ") : content;
}
function frontmatter(content) {
  const opening = /^\uFEFF?---[ \t]*\r?\n/.exec(content);
  if (!opening) {
    return null;
  }
  const closing = /^---[ \t]*(?:\r?\n|$)/gm;
  closing.lastIndex = opening[0].length;
  const end = closing.exec(content);
  const bodyTo = end?.index ?? content.length;
  const doc = parseDocument2(content.slice(opening[0].length, bodyTo), { keepSourceTokens: true, uniqueKeys: true });
  const error = end ? doc.errors.map((issue) => issue.message).join("\n") : "Frontmatter has no closing --- delimiter.";
  return { from: 0, to: end ? end.index + end[0].length : content.length, bodyFrom: opening[0].length, bodyTo, doc, error: error || void 0 };
}
function propertyObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function frontmatterValue(header) {
  if (header.error) {
    throw new Error(header.error);
  }
  if (header.doc.contents !== null && !isMap2(header.doc.contents)) {
    throw new Error("Frontmatter must be a mapping of property names to values.");
  }
  const value = header.doc.toJS({ maxAliasCount: 50 });
  if (value === null) {
    return {};
  }
  if (!propertyObject(value)) {
    throw new Error("Frontmatter must be a mapping of property names to values.");
  }
  return value;
}
function isEscaped(content, offset) {
  let slashes = 0;
  while (offset > 0 && content[--offset] === "\\") {
    slashes++;
  }
  return slashes % 2 === 1;
}
function mergeRanges(ranges) {
  const result = [];
  for (const range of ranges.sort((left, right) => left.from - right.from || left.to - right.to)) {
    const last = result.at(-1);
    if (last && range.from <= last.to) {
      last.to = Math.max(last.to, range.to);
    } else {
      result.push({ ...range });
    }
  }
  return result;
}
function overlaps(ranges, from, to = from + 1) {
  let low = 0;
  let high = ranges.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (ranges[middle].to <= from) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low < ranges.length && ranges[low].from < to;
}
function validTag(tag) {
  return /^[\p{L}\p{N}_/-]+$/u.test(tag) && /[\p{L}_-]/u.test(tag);
}
function externalLink(link) {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(link);
}
function markdownTarget(value) {
  return value.replace(/^<([\s\S]*)>$/, "$1").replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, "$1").replace(/&(?:amp|quot|apos|lt|gt);|&#(?:x[\da-f]+|\d+);/gi, (entity) => {
    const named = { "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">" };
    if (Object.hasOwn(named, entity.toLowerCase())) {
      return named[entity.toLowerCase()];
    }
    const number2 = entity.slice(2, -1);
    const code = number2[0].toLowerCase() === "x" ? Number.parseInt(number2.slice(1), 16) : Number.parseInt(number2, 10);
    return code > 0 && code <= 1114111 ? String.fromCodePoint(code) : "\uFFFD";
  });
}
function wikiTarget(value) {
  for (let index = 0; index < value.length; index++) {
    if (value[index] === "|" && !isEscaped(value, index)) {
      return { target: value.slice(0, index), alias: value.slice(index + 1).replace(/\\([|\\])/g, "$1") };
    }
  }
  return { target: value };
}
var MAX_INLINE_FOOTNOTE_SOURCE = 65536;
function inlineFootnoteBlock(name) {
  return name === "Paragraph" || name === "TableCell" || /^(?:ATX|Setext)Heading[1-6]$/.test(name);
}
function merged(ranges) {
  const result = [];
  for (const range of [...ranges].sort((a, b) => a.from - b.from || b.to - a.to)) {
    const previous = result.at(-1);
    if (previous && range.from <= previous.to) {
      previous.to = Math.max(previous.to, range.to);
    } else {
      result.push({ ...range });
    }
  }
  return result;
}
function scanInlineFootnotes(text4, literalRanges, openerRanges = [], blockRanges, barrierRanges = []) {
  if (!text4.includes("^[")) {
    return [];
  }
  if (!blockRanges) {
    const blocks2 = [];
    markdownLanguage.parser.parse(markdownParseSource(text4)).iterate({ enter(node) {
      if (inlineFootnoteBlock(node.name)) {
        blocks2.push({ from: node.from, to: node.to });
      }
    } });
    blockRanges = blocks2;
  }
  const blocks = [...blockRanges].sort((a, b) => a.from - b.from || a.to - b.to);
  const barriers = merged(barrierRanges), literal = merged([...literalRanges, ...barriers]), protectedOpeners = merged(openerRanges), result = [];
  const brackets = [], linkLabels = [];
  let ignored = 0, protectedIndex = 0, block = 0, barrier = 0, start = -1, end = 0, bracketEnd = 0, depth = 0;
  let multiline = false, bracketMultiline = false, nested = false, discarded = false;
  for (let index = 0; index < text4.length; index++) {
    while (block < blocks.length && blocks[block].to <= index) {
      block++;
    }
    while (barrier < barriers.length && barriers[barrier].to <= index) {
      barrier++;
    }
    if (start >= 0 && index >= end) {
      start = -1;
      brackets.length = 0;
    }
    if (index >= bracketEnd) {
      brackets.length = 0;
    }
    if (start >= 0 && index - start >= MAX_INLINE_FOOTNOTE_SOURCE) {
      discarded = true;
    }
    while (ignored < literal.length && literal[ignored].to <= index) {
      ignored++;
    }
    while (protectedIndex < protectedOpeners.length && protectedOpeners[protectedIndex].to <= index) {
      protectedIndex++;
    }
    const range = literal[ignored];
    if (range && range.from <= index) {
      if (start >= 0 && range.to > end) {
        start = -1;
        brackets.length = 0;
      }
      index = range.to - 1;
      continue;
    }
    const protectedRange = protectedOpeners[protectedIndex];
    if (start < 0 && protectedRange && protectedRange.from <= index) {
      index = protectedRange.to - 1;
      continue;
    }
    const character = text4[index];
    if (character === "\r" || character === "\n") {
      if (!multiline || character === "\r" && text4[index + 1] !== "\n") {
        start = -1;
      }
      if (!bracketMultiline || character === "\r" && text4[index + 1] !== "\n") {
        brackets.length = 0;
      }
      continue;
    }
    if (character === "\\") {
      if (text4[index + 1] !== "\r" && text4[index + 1] !== "\n") {
        index++;
      }
      continue;
    }
    if (start < 0) {
      if (character === "^" && text4[index + 1] === "[") {
        start = index;
        depth = 1;
        nested = false;
        discarded = false;
        multiline = blocks[block]?.from <= index;
        end = multiline ? blocks[block].to : text4.length;
        if (barriers[barrier]?.from > index) {
          end = Math.min(end, barriers[barrier].from);
        }
        index++;
      } else if (character === "[") {
        bracketMultiline = blocks[block]?.from <= index;
        bracketEnd = bracketMultiline ? blocks[block].to : text4.length;
        brackets.push(index);
      } else if (character === "]") {
        const from = brackets.pop();
        if (from !== void 0 && (text4[index + 1] === "(" || text4[index + 1] === "[")) {
          linkLabels.push({ from, to: index + 1 });
        }
      }
      continue;
    }
    if (character === "^" && text4[index + 1] === "[") {
      nested = true;
    }
    if (character === "[") {
      depth++;
    } else if (character === "]" && --depth === 0) {
      if (!discarded && !nested && index + 1 - start <= MAX_INLINE_FOOTNOTE_SOURCE) {
        const content = text4.slice(start + 2, index);
        if (content.trim()) {
          result.push({ from: start, to: index + 1, content });
        }
      }
      start = -1;
    }
  }
  const labels = merged(linkLabels);
  let label = 0;
  return result.filter((note) => {
    while (label < labels.length && labels[label].to <= note.from) {
      label++;
    }
    return !labels[label] || labels[label].from > note.from;
  });
}
function readFootnotes(content, position, excluded) {
  const result = [];
  const definitions = /^[ \t]{0,3}\[\^([^\]\r\n]+)\]:[ \t]*(.*)\r?$/gm;
  for (const match of content.matchAll(definitions)) {
    if (overlaps(excluded, match.index) || isEscaped(content, match.index)) {
      continue;
    }
    let end = match.index + match[0].replace(/\r$/, "").length;
    let cursor = content.indexOf("\n", end);
    const body = [match[2].replace(/\r$/, "")];
    while (cursor >= 0 && cursor < content.length - 1) {
      const nextLine = cursor + 1;
      const nextEnd = content.indexOf("\n", nextLine);
      const text4 = content.slice(nextLine, nextEnd < 0 ? content.length : nextEnd).replace(/\r$/, "");
      if (/^(?: {4}|\t)/.test(text4)) {
        body.push(text4.replace(/^(?: {4}|\t)/, ""));
        end = nextLine + text4.length;
        cursor = nextEnd;
      } else if (!text4.trim() && nextEnd >= 0 && /^(?: {4}|\t)/.test(content.slice(nextEnd + 1))) {
        body.push("");
        cursor = nextEnd;
      } else {
        break;
      }
    }
    const labelFrom = match.index + match[0].indexOf("[^");
    result.push({ id: match[1], content: body.join("\n"), position: position(match.index, end), labelPosition: position(labelFrom, labelFrom + match[1].length + 3) });
  }
  return result;
}
function parseMarkdown(content) {
  const position = sourcePositions(content);
  const cache = { headings: [], links: [], embeds: [], tags: [], blocks: /* @__PURE__ */ Object.create(null), frontmatterLinks: [], footnotes: [], footnoteRefs: [], sections: [], listItems: [], ignored: [], literal: [], math: [], errors: [] };
  const topLevelSections = [];
  const header = frontmatter(content);
  const excluded = header ? [{ from: header.from, to: header.to }] : [];
  for (const comment of content.matchAll(/<!--[\s\S]*?(?:-->|$)/g)) {
    excluded.push({ from: comment.index, to: comment.index + comment[0].length });
  }
  if (header) {
    cache.frontmatterPosition = position(header.from, header.to);
    try {
      cache.frontmatter = frontmatterValue(header);
    } catch (error) {
      cache.errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  const source = markdownParseSource(header ? content.slice(0, header.to).replace(/[^\r\n]/g, " ") + content.slice(header.to) : content);
  const tree = markdownLanguage.parser.parse(source);
  const tableSource = source.includes("|") ? source.replace(/^[ \t|:-]+$/gm, (line) => {
    let end = line.length;
    while (end > 0 && (line[end - 1] === " " || line[end - 1] === "	")) {
      end--;
    }
    return end < line.length && line[end - 1] === "|" && line.includes("-") ? line.slice(0, end - 1) + " " + line.slice(end) : line;
  }) : source;
  const tableTree = tableSource === source ? tree : markdownLanguage.parser.parse(tableSource);
  const tables = [];
  tableTree.iterate({ enter(node) {
    if (node.name === "Table" && node.node.parent?.name === "Document") {
      tables.push({ from: node.from, to: node.to });
      return false;
    }
  } });
  const code = [];
  tree.iterate({
    enter(node) {
      if (["FencedCode", "CodeBlock", "InlineCode", "HTMLBlock", "HTMLTag", "CommentBlock"].includes(node.name)) {
        code.push({ from: node.from, to: node.to });
        return false;
      }
    }
  });
  const initial = mergeRanges([...excluded, ...code.filter((range) => !/^[ \t]/.test(content.slice(range.from, range.to)))]);
  cache.footnotes = readFootnotes(content, position, initial);
  for (const range of code) {
    const lineStart = content.lastIndexOf("\n", range.from - 1) + 1;
    const indentation = content.slice(lineStart, range.from);
    const continuation = /^(?: {4}|\t)$/.test(indentation) && cache.footnotes.some((note) => note.position.start.offset < range.from && note.position.end.offset >= range.to - 1);
    if (!continuation) {
      excluded.push(range);
    }
  }
  cache.literal = mergeRanges(excluded);
  const wikiAtoms = [];
  for (const match of content.matchAll(/(!?)\[\[([^\]\r\n]+)\]\]/g)) {
    if (isEscaped(content, match.index) || overlaps(cache.literal, match.index, match.index + match[0].length)) {
      continue;
    }
    const { target: target2, alias } = wikiTarget(match[2]);
    if (target2.trim() && !externalLink(target2)) {
      wikiAtoms.push({ match, target: target2, alias });
    }
  }
  const atomRanges = wikiAtoms.map(({ match }) => ({ from: match.index, to: match.index + match[0].length }));
  cache.math = scanMath(content, cache.literal, atomRanges).map((span) => ({ from: span.from, to: span.to }));
  cache.ignored = mergeRanges([...excluded, ...cache.math]);
  const definitions = /* @__PURE__ */ new Map();
  const labelKey = (value) => value.replace(/^\[|\]$/g, "").trim().replace(/\s+/g, " ").toLowerCase();
  tree.iterate({
    enter(node) {
      if (node.name === "LinkReference" && !overlaps(cache.ignored, node.from) && !/^[ \t]*\[\^/.test(content.slice(node.from, node.to))) {
        const label = node.node.getChild("LinkLabel");
        const url = node.node.getChild("URL");
        if (label && url) {
          definitions.set(labelKey(content.slice(label.from, label.to)), { link: markdownTarget(content.slice(url.from, url.to)), range: { from: url.from, to: url.to } });
        }
      }
    }
  });
  const wikiRanges = [];
  for (const { match, target: target2, alias } of wikiAtoms) {
    const index = match.index;
    if (overlaps(cache.ignored, index, index + match[0].length)) {
      continue;
    }
    const from = index + match[1].length + 2;
    const entry = {
      kind: "wiki",
      link: target2.trim(),
      original: match[0],
      displayText: alias,
      position: position(index, index + match[0].length),
      targetPosition: position(from, from + target2.length)
    };
    (match[1] ? cache.embeds : cache.links).push(entry);
    wikiRanges.push({ from: index, to: index + match[0].length });
  }
  const wikiIgnored = mergeRanges(wikiRanges);
  tree.iterate({
    enter(node) {
      if (["FencedCode", "CodeBlock"].includes(node.name) && node.from >= (header?.to ?? 0)) {
        const section = { type: "code", position: position(node.from, node.to) };
        cache.sections.push(section);
        if (node.node.parent?.name === "Document") {
          topLevelSections.push(section);
        }
      }
      if (overlaps(cache.ignored, node.from)) {
        return;
      }
      const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(node.name);
      if (heading) {
        const text4 = content.slice(node.from, node.to).replace(/\r$/, "");
        const value = node.name.startsWith("ATX") ? text4.replace(/^#{1,6}[ \t]*/, "").replace(/[ \t]+#+[ \t]*$/, "").trim() : text4.replace(/\r?\n {0,3}[=-]+[ \t]*$/, "").replace(/\r?\n/g, " ").trim();
        cache.headings.push({ heading: value, level: Number(heading[1]), position: position(node.from, node.to) });
      }
      if (["Paragraph", "FencedCode", "CodeBlock", "Blockquote", "BulletList", "OrderedList"].includes(node.name) || heading) {
        const section = { type: heading ? "heading" : node.name === "Paragraph" ? "paragraph" : node.name.endsWith("Code") || node.name === "CodeBlock" ? "code" : node.name.toLowerCase(), position: position(node.from, node.to) };
        cache.sections.push(section);
        if (node.node.parent?.name === "Document") {
          topLevelSections.push(section);
        }
      }
      if (node.name === "ListItem") {
        const task = /^[*+-][ \t]+\[([ xX])\]/.exec(content.slice(node.from, node.to));
        let parent = node.node.parent;
        while (parent && parent.name !== "ListItem") {
          parent = parent.parent;
        }
        cache.listItems.push({ position: position(node.from, node.to), parent: parent?.from ?? -1, task: task?.[1] });
      }
      if (node.name !== "Link" && node.name !== "Image") {
        return;
      }
      if (overlaps(wikiIgnored, node.from, node.to)) {
        return;
      }
      const raw2 = content.slice(node.from, node.to);
      if (/^\[\^/.test(raw2)) {
        return;
      }
      const url = node.node.getChild("URL");
      let link;
      let range;
      let kind = "markdown";
      if (url) {
        link = markdownTarget(content.slice(url.from, url.to));
        range = { from: url.from, to: url.to };
      } else {
        const label = node.node.getChild("LinkLabel");
        const target2 = label ? content.slice(label.from, label.to) : /^\[([^\]]+)\]/.exec(raw2)?.[1];
        const definition = target2 === void 0 ? void 0 : definitions.get(labelKey(target2));
        if (definition) {
          link = definition.link;
          range = definition.range;
          kind = "reference";
        }
      }
      if (!link || !range || externalLink(link)) {
        return;
      }
      if (content[range.from] === "<" && content[range.to - 1] === ">") {
        range = { from: range.from + 1, to: range.to - 1 };
      }
      const entry = {
        kind,
        link,
        original: raw2,
        displayText: /^!?\[([^\]]*)\]/.exec(raw2)?.[1],
        position: position(node.from, node.to),
        targetPosition: position(range.from, range.to)
      };
      (node.name === "Image" ? cache.embeds : cache.links).push(entry);
    }
  });
  const ordinaryTables = tables.filter((table) => !overlaps(cache.ignored, table.from) && !cache.footnotes.some((note) => note.position.start.offset < table.to && note.position.end.offset > table.from));
  if (ordinaryTables.length) {
    const tableParagraph = (section) => {
      if (section.type !== "paragraph") {
        return false;
      }
      let low = 0, high = ordinaryTables.length;
      while (low < high) {
        const middle = low + high >> 1;
        if (ordinaryTables[middle].from <= section.position.start.offset) {
          low = middle + 1;
        } else {
          high = middle;
        }
      }
      return low > 0 && ordinaryTables[low - 1].to >= section.position.end.offset;
    };
    cache.sections = cache.sections.filter((section) => !tableParagraph(section));
    for (let index = topLevelSections.length - 1; index >= 0; index--) {
      if (tableParagraph(topLevelSections[index])) {
        topLevelSections.splice(index, 1);
      }
    }
    for (const table of ordinaryTables) {
      const section = { type: "table", position: position(table.from, table.to) };
      cache.sections.push(section);
      topLevelSections.push(section);
    }
    cache.sections.sort((left, right) => left.position.start.offset - right.position.start.offset);
    topLevelSections.sort((left, right) => left.position.start.offset - right.position.start.offset);
  }
  for (const match of content.matchAll(/#[\p{L}\p{N}_/-]+/gu)) {
    const previous = Array.from(content.slice(Math.max(0, match.index - 2), match.index)).at(-1) ?? "";
    if (validTag(match[0].slice(1)) && !/[\p{L}\p{N}_/#(]/u.test(previous) && !isEscaped(content, match.index) && !overlaps(cache.ignored, match.index, match.index + match[0].length)) {
      const inLink = [...cache.links, ...cache.embeds].some((link) => match.index >= link.position.start.offset && match.index < link.position.end.offset);
      if (!inLink) {
        cache.tags.push({ tag: match[0], position: position(match.index, match.index + match[0].length) });
      }
    }
  }
  for (const match of content.matchAll(/(?:^|[ \t])\^([A-Za-z0-9-]+)[ \t]*\r?$/gm)) {
    const from = match.index + match[0].indexOf("^");
    if (overlaps(cache.ignored, from) || isEscaped(content, from)) {
      continue;
    }
    const lineStart = content.lastIndexOf("\n", from - 1) + 1;
    const ownLine = !content.slice(lineStart, from).trim();
    const section = ownLine ? topLevelSections.filter((entry) => entry.position.end.offset <= lineStart).at(-1) : cache.sections.filter((entry) => entry.position.start.offset <= from && entry.position.end.offset >= from).at(-1);
    const start = section?.position.start.offset ?? lineStart;
    const end = section?.position.end.offset ?? from;
    cache.blocks[match[1]] = { id: match[1], position: position(start, end), idPosition: position(from, from + match[1].length + 1) };
  }
  for (const match of content.matchAll(/\[\^([^\]\r\n]+)\]/g)) {
    if (!isEscaped(content, match.index) && !overlaps(cache.ignored, match.index, match.index + match[0].length) && !cache.footnotes.some((note) => note.labelPosition.start.offset === match.index)) {
      cache.footnoteRefs.push({ id: match[1], position: position(match.index, match.index + match[0].length) });
    }
  }
  const inlineLiterals = [...cache.ignored, ...cache.footnotes.map((note) => ({ from: note.position.start.offset, to: note.position.end.offset }))];
  const inlineOpeners = [...wikiRanges];
  const inlineBlocks = [];
  tree.iterate({ enter(node) {
    if (inlineFootnoteBlock(node.name)) {
      inlineBlocks.push({ from: node.from, to: node.to });
    }
    if (["URL", "Autolink", "LinkReference"].includes(node.name)) {
      inlineLiterals.push({ from: node.from, to: node.to });
    }
    if (["Link", "Image"].includes(node.name)) {
      inlineOpeners.push({ from: node.from, to: node.to });
    }
  } });
  const inlineCommentLiterals = mergeRanges(inlineLiterals);
  let inlineComment = -1;
  for (const marker of content.matchAll(/%%/g)) {
    if (isEscaped(content, marker.index) || overlaps(inlineCommentLiterals, marker.index, marker.index + 2)) {
      continue;
    }
    if (inlineComment < 0) {
      inlineComment = marker.index;
    } else {
      inlineLiterals.push({ from: inlineComment, to: marker.index + 2 });
      inlineComment = -1;
    }
  }
  if (inlineComment >= 0) {
    inlineLiterals.push({ from: inlineComment, to: content.length });
  }
  const reservedFootnotes = /* @__PURE__ */ new Set([...cache.footnotes.map((note) => note.id), ...cache.footnoteRefs.map((note) => note.id)]);
  for (const inline of scanInlineFootnotes(
    content,
    inlineLiterals,
    inlineOpeners,
    inlineBlocks,
    cache.footnotes.map((note) => ({ from: note.position.start.offset, to: note.position.end.offset }))
  )) {
    const prefix2 = "inline:" + inline.from;
    let id = prefix2;
    for (let index = 1; reservedFootnotes.has(id); index++) {
      id = prefix2 + ":" + index;
    }
    reservedFootnotes.add(id);
    const span = position(inline.from, inline.to);
    cache.footnotes.push({ id, content: inline.content, position: span, labelPosition: span, inline: true });
  }
  cache.footnotes.sort((a, b) => a.position.start.offset - b.position.start.offset);
  if (header && cache.frontmatter) {
    const visited = /* @__PURE__ */ new WeakSet();
    const collect = (value, path) => {
      if (value !== null && typeof value === "object") {
        if (visited.has(value)) {
          return;
        }
        visited.add(value);
      }
      if (typeof value === "string") {
        const node = header.doc.getIn(path, true);
        const range = isScalar2(node) ? node.range : void 0;
        const from = header.bodyFrom + (range?.[0] ?? 0);
        const to = header.bodyFrom + (range?.[1] ?? header.bodyTo - header.bodyFrom);
        for (const match of value.matchAll(/\[\[([^\]\r\n]+)\]\]/g)) {
          const { target: target2, alias } = wikiTarget(match[1]);
          if (!target2.trim() || externalLink(target2)) {
            continue;
          }
          const found = content.indexOf(match[0], from);
          const exact = found >= from && found + match[0].length <= to;
          cache.frontmatterLinks.push({
            kind: "frontmatter",
            link: target2.trim(),
            original: match[0],
            displayText: alias,
            propertyPath: path,
            position: exact ? position(found, found + match[0].length) : position(from, to)
          });
        }
      } else if (Array.isArray(value)) {
        value.forEach((entry, index) => collect(entry, [...path, index]));
      } else if (propertyObject(value)) {
        Object.entries(value).forEach(([key, entry]) => collect(entry, [...path, key]));
      }
    };
    Object.entries(cache.frontmatter).forEach(([key, value]) => collect(value, [key]));
  }
  cache.links.sort((left, right) => left.position.start.offset - right.position.start.offset);
  cache.embeds.sort((left, right) => left.position.start.offset - right.position.start.offset);
  return cache;
}

// client/links.ts
function linkTextFormat(value) {
  if (value === void 0) {
    return "shortest";
  }
  if (value === "shortest" || value === "relative" || value === "absolute") {
    return value;
  }
  throw new Error("The configured new-link format must be shortest, relative or absolute.");
}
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
function parseLinktext(linktext, uri = false) {
  let boundary = -1;
  for (let index = 0; index < linktext.length; index++) {
    if (linktext[index] === "#" && (index === 0 || linktext[index - 1] !== "\\")) {
      boundary = index;
      break;
    }
  }
  const path = boundary < 0 ? linktext : linktext.slice(0, boundary);
  const subpath = boundary < 0 ? "" : linktext.slice(boundary);
  return {
    path: uri ? decodeURIComponent(path) : path.replace(/\\([|#\]])/g, "$1"),
    subpath: uri ? decodeURIComponent(subpath) : subpath.replace(/\\([|#\]])/g, "$1")
  };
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
function relativeVaultPath(source, target2) {
  const folder = parentPath(source).split("/").filter(Boolean);
  const result = target2.split("/");
  while (folder.length && result.length && folder[0].toLowerCase() === result[0].toLowerCase()) {
    folder.shift();
    result.shift();
  }
  return [...folder.map(() => ".."), ...result].join("/");
}
function createLinkResolver(files) {
  const byPath = /* @__PURE__ */ new Map();
  const byName = /* @__PURE__ */ new Map();
  for (const file of files) {
    const path = file.path.toLowerCase();
    const filename = path.split("/").at(-1);
    byPath.set(path, [...byPath.get(path) ?? [], file]);
    byName.set(filename, [...byName.get(filename) ?? [], file]);
  }
  return (linktext, sourcePath, uri = false) => {
    const target2 = parseLinktext(linktext, uri);
    if (!target2.path) {
      const file = byPath.get(sourcePath.toLowerCase())?.[0];
      return file ? { file, ambiguous: false, candidates: [file] } : null;
    }
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(target2.path)) {
      return null;
    }
    const folder = parentPath(sourcePath);
    const explicitRelative = /^(?:\.{1,2})[\\/]/.test(target2.path);
    const explicitRoot = target2.path.startsWith("/");
    const candidates = (path) => {
      const paths2 = [path, path.toLowerCase().endsWith(".md") ? path : `${path}.md`].map((value) => value.toLowerCase());
      return paths2.flatMap((candidate) => byPath.get(candidate) ?? []).filter((file, index, entries) => entries.indexOf(file) === index);
    };
    const asRelative = normalizeVaultPath((folder ? folder + "/" : "") + target2.path);
    const asRoot = normalizeVaultPath(target2.path);
    if (explicitRelative) {
      const found = asRelative === null ? [] : candidates(asRelative);
      return found.length ? { file: found[0], ambiguous: found.length > 1, candidates: found } : null;
    }
    const paths = explicitRoot || target2.path.includes("/") ? [asRoot, asRelative] : [asRelative, asRoot];
    for (const path of paths) {
      const found = path === null ? [] : candidates(path);
      if (found.length) {
        return { file: found[0], ambiguous: found.length > 1, candidates: found };
      }
    }
    if (explicitRoot || target2.path.includes("/")) {
      return null;
    }
    const name = target2.path.toLowerCase();
    const possible = [...byName.get(name) ?? [], ...byName.get(name + ".md") ?? []];
    const distance = (path) => {
      const source = folder.split("/").filter(Boolean);
      const destination = parentPath(path).split("/").filter(Boolean);
      let common2 = 0;
      while (common2 < source.length && common2 < destination.length && source[common2].toLowerCase() === destination[common2].toLowerCase()) {
        common2++;
      }
      return source.length + destination.length - common2 * 2;
    };
    possible.sort((left, right) => distance(left.path) - distance(right.path) || left.path.localeCompare(right.path));
    const closest = possible.filter((file) => distance(file.path) === distance(possible[0]?.path ?? ""));
    return possible.length ? { file: possible[0], ambiguous: closest.length > 1, candidates: closest } : null;
  };
}
function fileLinktext(files, path, sourcePath, omitMdExtension = true, format = "shortest") {
  format = linkTextFormat(format);
  const markdown = omitMdExtension && /\.md$/i.test(path);
  const name = path.split("/").at(-1);
  const target2 = markdown ? path.slice(0, -3) : path;
  const relative = format === "relative" ? relativeVaultPath(sourcePath, target2) : "";
  const candidates = format === "absolute" ? [target2, "/" + target2] : format === "relative" ? [relative, "./" + relative] : /* @__PURE__ */ new Set([markdown ? name.slice(0, -3) : name, target2, path, "/" + target2]);
  const resolve = createLinkResolver(files);
  for (const candidate of candidates) {
    const destination = resolve(candidate.replace(/([\\|#\]])/g, "\\$1"), sourcePath);
    if (destination?.file.path === path && !destination.ambiguous) {
      return candidate;
    }
  }
  throw new Error("The file has no unambiguous supported link text: " + path);
}

// client/bases-creation-settings.ts
function validateBaseCreationSettings(value) {
  for (const key of ["folder", "template"]) {
    const path = value[key];
    if (typeof path !== "string" || path.length > 4096) throw new Error("Choose a supported vault folder and Markdown template path.");
    if (!path || key === "folder" && path === "/") continue;
    const target2 = key === "folder" ? path + "/__base_new__.md" : path;
    if (path.includes("\\") || path.startsWith("/") || newLinkedNotePath({ path: target2, subpath: "" }, "") !== target2 || key === "template" && !/\.md$/i.test(path)) throw new Error("Use exact vault-relative paths; choose / for an explicit root folder and a .md file for the template.");
  }
  return { folder: value.folder, template: value.template };
}
function readBaseCreationSettings(source) {
  const data = parseDocument3(source.replace(/^\ufeff/, ""), { uniqueKeys: true, intAsBigInt: true }).toJS({ maxAliasCount: 32 });
  return validateBaseCreationSettings({ folder: data.newItemFolder ?? "", template: data.newItemTemplate ?? "" });
}
function baseCreationFolder(settings, templatePath, inferred) {
  if (settings.folder) return settings.folder === "/" ? "" : settings.folder;
  if (templatePath !== null) return templatePath.includes("/") ? templatePath.slice(0, templatePath.lastIndexOf("/")) : "";
  return inferred === "/" ? "" : inferred || null;
}

// client/bases-note-defaults.ts
import { parseDocument as parseDocument5 } from "yaml";

// client/bases-note-template.ts
import { isMap as isMap4, isNode as isNode3, isScalar as isScalar3, parseDocument as parseDocument4 } from "yaml";

// client/property-types.ts
import moment4 from "moment";

// client/contracts.ts
var HostError = class extends Error {
  constructor(status, message) {
    super(`Host ${status}: ${message}`);
    this.status = status;
  }
  status;
};
function jsonNumberIdentity(value) {
  const [mantissa, exponent] = value.toLowerCase().split("e");
  const decimal = mantissa.split(".")[1]?.length ?? 0;
  const digits = mantissa.replace(/^[+-]/, "").replace(".", "");
  const significant = digits.replace(/^0+|0+$/g, "");
  const trailing = digits.length - digits.replace(/0+$/, "").length;
  return significant ? `${mantissa.startsWith("-") ? "-" : ""}${significant}e${Number(exponent ?? 0) - decimal + trailing}` : "0";
}
var browserHost = null;
var vaultSource = null;
var vaultSourceEpoch = 0;
var configurationScope = { root: null };
function configureVaultConfiguration(root, owner) {
  if (configurationScope.root !== root || configurationScope.owner !== owner) {
    configurationScope = { root, owner };
  }
}
function configurationRequest(path) {
  return /^\/api\/(?:configuration|core|workspace|plugins|community-plugins|appearance|adapter|vault\/config-directory)(?:[/?]|$)/.test(path);
}
function getVaultSourceEpoch() {
  return vaultSourceEpoch;
}
function getBrowserHost() {
  return browserHost;
}
async function browserRequest(path, method, body, options) {
  if (!browserHost) {
    throw new Error("The browser vault host has not initialized.");
  }
  const response = await browserHost.request(path, method, body, options);
  if (response.status >= 400) {
    throw new HostError(response.status, response.error ?? "The browser vault operation failed.");
  }
  return response;
}
async function requestJson(path, method = "GET", body) {
  const scope = configurationScope, source = vaultSource, host = browserHost;
  const options = scope.owner ? { configurationOwner: scope.owner } : void 0;
  const accepted = (value) => {
    if (configurationRequest(path) && (scope !== configurationScope || source !== vaultSource || host !== browserHost)) {
      throw new Error("The configuration selection changed while the request was in flight. Its previous acknowledgement was not adopted.");
    }
    return value;
  };
  if (vaultSource) {
    const response2 = await vaultSource.request(path, method, body, options);
    if (response2.status >= 400) throw new HostError(response2.status, response2.error ?? "The vault request failed.");
    return accepted(response2.value);
  }
  if (browserHost) {
    const response2 = await browserRequest(path, method, body, options);
    if (response2.status === 204) {
      throw new Error(`Expected JSON but ${path} returned no content.`);
    }
    return accepted(response2.value);
  }
  const response = await fetch(path, {
    method,
    headers: { ...body === void 0 ? {} : { "Content-Type": "application/json" }, ...scope.owner ? { "X-Vault-Configuration-Owner": scope.owner } : {} },
    body: body === void 0 ? void 0 : JSON.stringify(body)
  });
  const text4 = await response.text();
  if (!response.ok) {
    throw new HostError(response.status, text4);
  }
  if (response.status === 204) {
    throw new Error(`Expected JSON but ${path} returned no content.`);
  }
  return accepted(JSON.parse(text4));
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
  const add = (text4) => {
    for (const line of text4.split("\n").filter(Boolean)) {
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

// client/dom.ts
function reportError(error) {
  const record2 = recordError(error);
  console.error(error);
  showErrorMessage(record2.error.message);
}
function showErrorMessage(message) {
  const banner = document.getElementById("client-errors");
  if (banner) {
    banner.textContent = message + " ";
    const download = document.createElement("button");
    download.textContent = "Download log";
    download.addEventListener("click", () => {
      void downloadErrorLog().catch((error) => console.error("Cannot download the error log:", error));
    });
    const dismiss = document.createElement("button");
    dismiss.textContent = "Dismiss";
    dismiss.type = "button";
    dismiss.dataset.dismissError = "";
    dismiss.setAttribute("aria-label", "Dismiss error notification");
    dismiss.addEventListener("click", () => banner.replaceChildren());
    banner.append(download, " ", dismiss);
  }
}

// client/events.ts
var Events = class {
  listeners = /* @__PURE__ */ new Set();
  on(name, callback, context) {
    const reference = { emitter: this, e: this, name, callback, context };
    this.listeners.add(reference);
    return reference;
  }
  off(name, callback) {
    for (const reference of this.listeners) {
      if (reference.name === name && reference.callback === callback) {
        this.listeners.delete(reference);
      }
    }
  }
  offref(reference) {
    this.listeners.delete(reference);
  }
  trigger(name, ...args) {
    for (const reference of [...this.listeners]) {
      if (reference.name === name) {
        try {
          Promise.resolve(reference.callback.apply(reference.context, args)).catch(reportError);
        } catch (error) {
          reportError(error);
        }
      }
    }
  }
};

// client/property-types.ts
var propertyTypes = ["text", "multitext", "number", "checkbox", "date", "datetime", "aliases", "tags"];
function propertyName(value) {
  const name = value;
  if (!name.trim() || name.length > 256 || /[\x00-\x1f\x7f]/.test(name)) {
    throw new Error("Enter a property name of 1 to 256 characters without control characters.");
  }
  return name;
}
function parsePropertyValue(type, text4, checked = false) {
  if (type === "checkbox") {
    return checked;
  }
  if (["multitext", "aliases", "tags"].includes(type)) {
    return text4.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
  }
  if (type === "number") {
    const literal = text4.trim();
    const radix = /^0x[0-9a-f]+$/i.test(literal) ? 16 : /^0o[0-7]+$/.test(literal) ? 8 : 0;
    if (radix) {
      const value2 = parseInt(literal.slice(2), radix);
      if (!Number.isSafeInteger(value2)) {
        throw new Error("This integer is beyond JavaScript's safe range. Use a text property to retain its exact digits.");
      }
      return value2;
    }
    const value = Number(text4);
    if (!text4.trim() || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text4.trim()) || !Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) {
      throw new Error("Enter a finite number that JavaScript can represent safely.");
    }
    if (jsonNumberIdentity(text4.trim()) !== jsonNumberIdentity(JSON.stringify(value))) {
      throw new Error("This number would lose precision. Use a text property to retain its exact digits.");
    }
    return value;
  }
  if (type === "date") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text4) || !moment4(text4, "YYYY-MM-DD", true).isValid()) {
      throw new Error("Use a valid YYYY-MM-DD date.");
    }
    return text4;
  }
  if (type === "datetime") {
    if (!/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(text4) || !moment4.parseZone(text4, moment4.ISO_8601, true).isValid()) {
      throw new Error("Use a valid ISO date and time.");
    }
    return text4;
  }
  if (type === "text") {
    return text4;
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
function parsed(frontmatter2) {
  if (new TextEncoder().encode(frontmatter2).byteLength > MAX_TEMPLATE_FRONTMATTER) throw new Error("Template properties exceed the 256 KiB new-note limit.");
  const doc = parseDocument4(frontmatter2, { uniqueKeys: true, keepSourceTokens: true, intAsBigInt: true });
  if (doc.errors.length || doc.warnings.length || doc.contents && !isMap4(doc.contents)) throw new Error("The saved template needs valid mapping frontmatter before its properties can be copied.");
  const map = isMap4(doc.contents) ? doc.contents : null, data = doc.toJS({ maxAliasCount: 32 }) ?? {};
  if (map) for (const pair of map.items) {
    if (!isScalar3(pair.key)) throw new Error("Template property names must be literal strings.");
    safeName(pair.key.value);
  }
  if (map) for (const pair of map.items) {
    const node = pair.value;
    if (isScalar3(pair.key) && isScalar3(node) && typeof node.source === "string" && Object.is(Number(node.source), -0)) data[String(pair.key.value)] = -0;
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
  const text4 = content.replace(/^\ufeff/, ""), open = /^---\r?\n/.exec(text4), close = open ? /^---(?:\r?\n|$)/m.exec(text4.slice(open[0].length)) : null;
  const frontmatter2 = open && close ? text4.slice(open[0].length, open[0].length + close.index) : "", { map, data } = parsed(frontmatter2);
  const names = map?.items.map((pair) => safeName(isScalar3(pair.key) ? pair.key.value : null)) ?? [], properties = [], preserved = [];
  const identities = /* @__PURE__ */ new Map();
  for (const name of names) {
    const key = name.toLowerCase();
    identities.set(key, (identities.get(key) ?? 0) + 1);
  }
  for (const name of names) {
    const raw2 = data[name], value = typeof raw2 === "bigint" && raw2 >= BigInt(Number.MIN_SAFE_INTEGER) && raw2 <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(raw2) : raw2;
    try {
      if (properties.length >= 16 || identities.get(name.toLowerCase()) > 1) throw new Error();
      const type = assigned(name) ?? (typeof value === "string" ? "text" : typeof value === "number" ? "number" : typeof value === "boolean" ? "checkbox" : Array.isArray(value) && value.every((item) => typeof item === "string") ? "multitext" : "unknown");
      const field = { name, type, text: Array.isArray(value) ? value.join("\n") : typeof value === "string" ? value : Object.is(value, -0) ? "-0" : String(value), checked: value === true };
      if (field.text.length > 16384 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(field.text)) throw new Error();
      if (!same(parsePropertyValue(type, field.text, field.checked), value)) throw new Error();
      if (Array.isArray(value) && (value.length > 256 || new Set(value.map((item) => String(item).toLowerCase())).size !== value.length)) throw new Error();
      const node = map?.get(name, true);
      if (type === "number" && isScalar3(node) && typeof node.source === "string") parsePropertyValue("number", node.source);
      properties.push(Object.freeze(field));
    } catch {
      preserved.push(name);
    }
  }
  return Object.freeze({ frontmatter: frontmatter2, names: Object.freeze(names), properties: Object.freeze(properties), preserved: Object.freeze(preserved) });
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
    if (!isScalar3(key) || !names.has(String(key.value))) continue;
    const first = index;
    while (index + 1 < entries.length && isScalar3(entries[index + 1].key) && names.has(String(entries[index + 1].key.value))) index++;
    const last = entries[index], value = last.value, lastKey = last.key;
    let from = key.range[0], to = isNode3(value) ? value.range[1] : isNode3(lastKey) ? lastKey.range[1] : key.range[1];
    const trailing = index === entries.length - 1 ? comma(to, map.range[1] - 1) : -1;
    if (index + 1 < entries.length) {
      const next = entries[index + 1].key, separator = comma(to, isNode3(next) ? next.range[0] : to);
      if (separator < 0) throw new Error("This flow template needs source editing.");
      to = separator + 1;
    } else if (first) {
      const previous = entries[first - 1].value, start = isNode3(previous) ? previous.range[1] : 0, separator = comma(start, from);
      if (separator < 0) throw new Error("This flow template needs source editing.");
      from = separator;
    }
    if (trailing >= 0) to = trailing + 1;
    edits.push({ from, to, insert: "" });
  }
  for (let index = 0; index < entries.length; index++) {
    const pair = entries[index], key = isScalar3(pair.key) ? safeName(pair.key.value) : "", field = changed.find((item) => item.draft.name === key), node = map.get(key, true);
    if (!names.has(key) && !field) continue;
    if (!pair.key || !isScalar3(pair.key) || !pair.key.range) throw new Error("This template property needs editing in its source.");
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
    const remaining = entries.filter((pair) => !isScalar3(pair.key) || !names.has(String(pair.key.value))).length;
    const last = entries.at(-1), lastValue = last?.value, trailingComma = map?.flow && last && isScalar3(last.key) && !names.has(String(last.key.value)) && isNode3(lastValue) && comma(lastValue.range[1], at) >= 0;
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
    const data = parseDocument5(model.source.replace(/^\ufeff/, ""), { intAsBigInt: true }).toJS({ maxAliasCount: 32 });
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

// client/bases-note-context.ts
function baseNoteInitialName(app, sourcePath, folder) {
  const input = folder === null ? "Untitled" : folder + "/Untitled";
  const requested = app.fileManager.getNewNotePath(input, sourcePath, true);
  const path = app.vault.getAvailablePath(requested.slice(0, -3), "md");
  return path.includes("/") ? path : "/" + path;
}
function baseNoteContext(app, options) {
  const { model, selected, context, files, placementPath } = options;
  const settings = readBaseCreationSettings(model.source), now = options.now ?? Date.now();
  const types = Object.values(app.metadataTypeManager.getAllProperties()).map((info) => ({ name: info.name, type: info.widget }));
  let initialName;
  const nameForFolder = (folder) => baseNoteInitialName(app, placementPath, folder);
  const infer = (name) => {
    let proposed;
    const explicit = name === void 0 ? null : app.fileManager.getNewNotePath(name, placementPath, true);
    const defaults = inferBaseNoteDefaults(model, selected, (key) => app.metadataTypeManager.getAssignedWidget(key), {
      context,
      files,
      now,
      types,
      newFile: (folder) => {
        const chosen = baseCreationFolder(settings, app.vault.getFileByPath(settings.template) ? settings.template : null, folder);
        const input = name === void 0 ? nameForFolder(chosen) : name;
        if (name === void 0) initialName = input;
        const path = explicit ?? app.fileManager.getNewNotePath(input, placementPath, true), filename = path.split("/").at(-1);
        return proposed = { path, name: filename, basename: filename.replace(/\.md$/i, ""), extension: "md", properties: {}, tags: [], links: [], stat: { ctime: now, mtime: now, size: 0 } };
      },
      linkText: (value) => {
        const catalog = proposed ? [...app.vault.getFiles(), proposed] : app.vault.getFiles(), source = proposed?.path ?? "";
        const target2 = createLinkResolver(catalog)(value.path, source);
        if (!target2 || target2.ambiguous) throw new Error("An inferred link needs one unambiguous saved or planned target.");
        const link = fileLinktext(catalog, target2.file.path, source, true, linkTextFormat(app.vault.getConfig("newLinkFormat"))), display = baseLinkDisplay(value);
        return { text: "[[" + link + (display ? "|" + display : "") + "]]", path: target2.file.path === proposed?.path ? void 0 : target2.file.path };
      }
    });
    const documents = app.metadataCache.getDocuments();
    const baselines = (defaults.dependencies ?? []).map((path) => options.baselines?.find((entry) => entry.path === path) ?? { path, file: app.vault.getFileByPath(path), document: documents.find((entry) => entry.document.file.path === path)?.document ?? null });
    return { defaults, baselines };
  };
  const initial = infer();
  return { settings, initial, initialName: initialName ?? nameForFolder(baseCreationFolder(settings, app.vault.getFileByPath(settings.template) ? settings.template : null, initial.defaults.folder)), nameForFolder, infer };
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
  const frontmatter2 = template ? mergeBaseNoteTemplate(template, values3, draft.removedProperties ?? [], eol) : yaml2.join(eol);
  const content = (frontmatter2 ? "---" + eol + frontmatter2 + (frontmatter2.endsWith(eol) ? "" : eol) + "---" + eol : "") + body;
  if (new TextEncoder().encode(content).byteLength > MAX_BASE_NOTE_BYTES) {
    throw new Error("The prepared note exceeds 256 KiB of UTF-8 text. Reduce its properties or body.");
  }
  return Object.freeze({ content, properties: Object.freeze(bindings), lineEnding: eol });
}
var BaseNoteCreationReview = class {
  constructor(app, source, name, draft, authority, template) {
    this.app = app;
    this.source = source;
    this.name = name;
    this.authority = authority;
    this.template = template;
    this.root = app.vault.rootPath ?? "";
    this.sourcePath = source.path;
    if (!this.current(false)) {
      throw new Error("This base is not available for creating notes. No creation was attempted.");
    }
    boundedText(name, 4096, "The note name or path");
    if (!name.trim()) {
      throw new Error("Enter a Markdown note name or path.");
    }
    this.plan = planBaseNote(draft, (key) => this.app.metadataTypeManager.getAssignedWidget(key), template?.seed ?? void 0);
    this.preferences = this.currentPreferences();
    this.path = app.fileManager.getNewNotePath(name, this.sourcePath, true);
    if (!/\.md$/i.test(this.path)) {
      throw new Error("Choose an absent Markdown destination.");
    }
    this.requireAbsent();
  }
  app;
  source;
  name;
  authority;
  template;
  root;
  sourcePath;
  path;
  plan;
  preferences;
  attempted = false;
  document = null;
  completed = false;
  started = false;
  closed = false;
  creating = false;
  get receipt() {
    return Object.freeze({ path: this.path, attempted: this.attempted, document: this.document ? structuredClone(this.document) : null, completed: this.completed });
  }
  close() {
    this.closed = true;
  }
  current(ownedMutation) {
    return !this.closed && Boolean(this.root && this.root === this.app.vault.rootPath && !this.app.vault.readOnly && !this.app.changingVault && (ownedMutation || !this.app.workspace.isChangingFiles) && this.source.path === this.sourcePath && this.source.extension.toLowerCase() === (this.authority.sourceKind === "markdown-embed" ? "md" : "base") && this.app.vault.getFileByPath(this.sourcePath) === this.source && this.authority.current(ownedMutation) && (!this.template || this.template.current()));
  }
  currentPreferences() {
    return JSON.stringify([this.app.vault.getConfig("newFileLocation"), this.app.vault.getConfig("newFileFolderPath")]);
  }
  requireAbsent() {
    if (this.app.vault.getAbstractFileByPath(this.path) || this.app.vault.getAllLoadedFiles().some((file) => file.path.toLowerCase() === this.path.toLowerCase())) {
      throw new Error("That destination already exists, including a case-only path match. Choose another note name.");
    }
    const folder = this.path.includes("/") ? this.path.slice(0, this.path.lastIndexOf("/")) : "";
    if (folder && !this.app.vault.getFolderByPath(folder)) {
      throw new Error("Choose an existing folder for the new note.");
    }
  }
  guard(ownedMutation) {
    this.app.vault.assertWritable("file-management");
    if (!this.current(ownedMutation) || this.preferences !== this.currentPreferences() || this.app.fileManager.getNewNotePath(this.name, this.sourcePath, true) !== this.path || this.plan.properties.some((field) => this.app.metadataTypeManager.getAssignedWidget(field.name) !== field.assigned)) {
      throw new Error("The base, query, assigned types, placement or review changed. Start a fresh note review.");
    }
  }
  async checkedSource() {
    this.guard(true);
    const saved = this.authority.savedSource();
    if (!saved || saved.file.path !== this.sourcePath) {
      throw new Error("This base has no current saved-document baseline.");
    }
    const tuple = { version: saved.version, content: saved.content, hasBom: saved.hasBom }, actual = await this.app.vault.readDocument(this.sourcePath);
    this.guard(true);
    const current = this.authority.savedSource();
    if (!current || current.file.path !== this.sourcePath || actual.file.path !== this.sourcePath || current.version !== tuple.version || current.content !== tuple.content || current.hasBom !== tuple.hasBom || actual.version !== tuple.version || actual.content !== tuple.content || actual.hasBom !== tuple.hasBom) {
      throw new Error("The saved base changed. Refresh it before reviewing a new note.");
    }
    await this.authority.verifySource?.();
    this.guard(true);
    await this.template?.verify();
    this.guard(true);
  }
  async create() {
    if (this.started) {
      throw new Error("Creation was already reviewed once. Inspect this outcome before starting a new review.");
    }
    this.started = true;
    this.guard(false);
    this.requireAbsent();
    this.creating = true;
    try {
      const created = await this.app.workspace.withFileMutation(async () => {
        this.guard(true);
        this.requireAbsent();
        await this.checkedSource();
        const exists = await this.app.vault.adapter.exists(this.path);
        this.guard(true);
        this.requireAbsent();
        if (exists) {
          throw new Error("The destination appeared before creation. No file was created.");
        }
        await this.checkedSource();
        this.guard(true);
        this.requireAbsent();
        this.attempted = true;
        return this.app.vault.create(this.path, this.plan.content, (document2) => {
          this.document = Object.freeze(structuredClone(document2));
        });
      });
      if (!this.document || this.document.file.path !== this.path || (this.document.hasBom ? "\uFEFF" : "") + this.document.content !== this.plan.content) {
        throw new Error("The host did not acknowledge the exact reviewed note text.");
      }
      this.completed = true;
      if (!this.closed && this.root === this.app.vault.rootPath && !this.app.changingVault && this.app.vault.getFileByPath(this.sourcePath) === this.source) {
        await this.authority.refresh();
      }
      return created;
    } finally {
      this.creating = false;
    }
  }
};

// client/write-options.ts
var FILE_TIMESTAMP_MIN = -11644473599999;
var FILE_TIMESTAMP_MAX = 253402214399999;
var WriteOptionsError = class extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
  status;
};
function captureWriteOptions(value, physicalTimestamps) {
  if (value === void 0) {
    return void 0;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new WriteOptionsError("Write options must be an object containing only ctime and mtime.");
  }
  const result = {};
  for (const key of Reflect.ownKeys(value)) {
    if (key !== "ctime" && key !== "mtime") {
      throw new WriteOptionsError("Unsupported write option: " + String(key));
    }
    const time = value[key];
    if (time === void 0) {
      continue;
    }
    if (typeof time !== "number" || !Number.isSafeInteger(time) || time < FILE_TIMESTAMP_MIN || time > FILE_TIMESTAMP_MAX) {
      throw new WriteOptionsError("File timestamps must be whole Unix milliseconds from 1601-01-01T00:00:00.001Z through 9999-12-30T23:59:59.999Z.");
    }
    result[key] = time;
  }
  if (!Object.keys(result).length) {
    return void 0;
  }
  if (!physicalTimestamps) {
    throw new WriteOptionsError("Browser storage cannot set physical file timestamps. Omit ctime and mtime; nothing was written.", 501);
  }
  return result;
}

// client/adapter-text.ts
var bom = (bytes) => bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191;
var hidden = (path) => path.split("/").some((part) => part.startsWith("."));
function encode(text4, path) {
  if (typeof text4 !== "string" || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(text4)) {
    throw new Error("Adapter text must be a valid Unicode string.");
  }
  const bytes = new TextEncoder().encode(text4);
  limit(path, bytes.length);
  return bytes;
}
function limit(path, size) {
  if (hidden(path) && size > MAX_BINARY_BYTES) {
    throw new Error("Hidden adapter text supports at most 16 MiB including its BOM.");
  }
}
function prefix(bytes) {
  const result = new Uint8Array(bytes.length + 3);
  result.set([239, 187, 191]);
  result.set(bytes, 3);
  return result;
}
function raw(document2) {
  return (document2.hasBom ? "\uFEFF" : "") + document2.content;
}
async function version(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
var AdapterTextStorage = class {
  constructor(hooks) {
    this.hooks = hooks;
  }
  hooks;
  owner() {
    const captured = this.hooks.current();
    if (!captured.root) {
      throw new Error("Open a vault before accessing adapter files.");
    }
    return { root: captured.root, current: () => {
      const current = this.hooks.current();
      if (current.root !== captured.root || current.owner !== captured.owner) {
        throw new Error("The selected vault changed during the adapter operation.");
      }
    } };
  }
  validate(document2, root, path, inspect) {
    if (!document2 || document2.root !== root || document2.file?.path !== path || !/^[a-f0-9]{64}$/.test(document2.version) || typeof document2.identity !== "string" || !document2.identity || document2.identity.length > 256 || typeof document2.hasBom !== "boolean" || !Number.isSafeInteger(document2.file.stat.size) || document2.file.stat.size < 0 || (inspect ? document2.content !== null : typeof document2.content !== "string")) {
      throw new Error("The host returned an invalid adapter text acknowledgement.");
    }
    limit(path, document2.file.stat.size);
  }
  async readAt(root, path, current, inspect = false) {
    const document2 = await requestJson("/api/adapter/text?" + new URLSearchParams({ root, path, inspect: String(inspect) }));
    current();
    this.validate(document2, root, path, inspect);
    if (!inspect) {
      let bytes = encode(document2.content, path);
      if (document2.hasBom) {
        bytes = prefix(bytes);
      }
      limit(path, bytes.length);
      if (bytes.length !== document2.file.stat.size || await version(bytes) !== document2.version) {
        throw new Error("The adapter text does not match its stored byte version.");
      }
      current();
    }
    return document2;
  }
  async read(path) {
    const owner = this.owner();
    return raw(await this.readAt(owner.root, path, owner.current));
  }
  queue(path, run) {
    this.hooks.writable(path);
    const owner = this.owner(), guard = this.hooks.guard?.(path) ?? (() => {
    });
    return this.hooks.queue(path, () => {
      owner.current();
      guard();
      this.hooks.writable(path);
      return run(owner.root, () => {
        owner.current();
        guard();
        this.hooks.writable(path);
      });
    });
  }
  async optional(root, path, current, inspect = true) {
    try {
      return await this.readAt(root, path, current, inspect);
    } catch (error) {
      current();
      if (error instanceof HostError && error.status === 404) return null;
      throw error;
    }
  }
  async save(root, path, content, before, options, current) {
    const bytes = encode(content, path), expected = await version(bytes);
    current();
    let document2;
    try {
      document2 = await requestJson("/api/adapter/text", before ? "PUT" : "POST", { root, path, content, version: before?.version ?? null, identity: before?.identity ?? null, options });
    } catch (error) {
      if (error instanceof HostError && [400, 403, 404, 409, 413, 422, 428, 501].includes(error.status)) throw error;
      throw new Error("The adapter text write's outcome could not be confirmed. Inspect the file before retrying: " + path, { cause: error });
    }
    try {
      current();
      this.validate(document2, root, path, false);
      const logical = content.startsWith("\uFEFF") ? content.slice(1) : content;
      if (document2.version !== expected || document2.file.stat.size !== bytes.length || document2.content !== logical || document2.hasBom !== bom(bytes)) throw new Error("Saved adapter text did not match the requested bytes.");
      await this.hooks.changed(path, document2, before === null);
      current();
    } catch (error) {
      throw new Error("Adapter file bytes were saved, but their workspace or configuration update failed. Inspect the file before retrying: " + path, { cause: error });
    }
  }
  async write(path, content, options) {
    this.hooks.writable(path);
    options = captureWriteOptions(options, !getBrowserHost());
    encode(content, path);
    await this.queue(path, async (root, current) => this.save(root, path, content, await this.optional(root, path, current), options, current));
  }
  async append(path, addition, options) {
    this.hooks.writable(path);
    options = captureWriteOptions(options, !getBrowserHost());
    encode(addition, path);
    await this.queue(path, async (root, current) => {
      const before = await this.optional(root, path, current, false);
      if (before && !addition && !options) return;
      await this.save(root, path, (before ? raw(before) : "") + addition, before, options, current);
    });
  }
  async process(path, change, options) {
    this.hooks.writable(path);
    options = captureWriteOptions(options, !getBrowserHost());
    if (typeof change !== "function") throw new Error("Adapter.process requires a synchronous text callback.");
    return this.queue(path, async (root, current) => {
      const before = await this.readAt(root, path, current), original = raw(before), updated = change(original);
      if (typeof updated !== "string") {
        if (updated && typeof updated === "object" && "then" in updated && typeof updated.then === "function") Promise.resolve(updated).catch(reportError);
        throw new Error("An adapter process callback must return text synchronously.");
      }
      current();
      if (updated !== original || options) await this.save(root, path, updated, before, options, current);
      return updated;
    });
  }
};

// client/adapter-storage.ts
function text3(document2) {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(decodeBinary(document2.base64));
  } catch (error) {
    throw new Error("The adapter file is not valid UTF-8. Use readBinary for its original bytes: " + document2.file.path, { cause: error });
  }
}
var AdapterStorage = class {
  constructor(hooks) {
    this.hooks = hooks;
    this.texts = new AdapterTextStorage(hooks);
  }
  hooks;
  texts;
  owner() {
    const captured = this.hooks.current();
    if (!captured.root) {
      throw new Error("Open a vault before accessing adapter files.");
    }
    return { root: captured.root, current: () => {
      const current = this.hooks.current();
      if (current.root !== captured.root || current.owner !== captured.owner) {
        throw new Error("The selected vault changed during the adapter operation.");
      }
    } };
  }
  async readAt(root, path, current) {
    const document2 = await requestJson("/api/adapter/file?" + new URLSearchParams({ root, path }));
    current();
    if (!document2 || document2.root !== root || document2.file?.path !== path || !/^[a-f0-9]{64}$/.test(document2.version) || typeof document2.identity !== "string" || !document2.identity || document2.identity.length > 256) {
      throw new Error("The host returned an invalid adapter file acknowledgement.");
    }
    const bytes = decodeBinary(document2.base64);
    if (document2.file.stat.size !== bytes.length) {
      throw new Error("The adapter file bytes do not match the host's metadata.");
    }
    return document2;
  }
  async optional(root, path, current) {
    try {
      return await this.readAt(root, path, current);
    } catch (error) {
      current();
      if (error instanceof HostError && error.status === 404) {
        return null;
      }
      throw error;
    }
  }
  async readText(path, legacy = false) {
    if (!legacy) {
      return this.texts.read(path);
    }
    const owner = this.owner();
    return text3(await this.readAt(owner.root, path, owner.current));
  }
  async readBinary(path) {
    const owner = this.owner();
    return decodeBinary((await this.readAt(owner.root, path, owner.current)).base64).buffer;
  }
  queue(path, run) {
    this.hooks.writable(path);
    const owner = this.owner();
    const guard = this.hooks.guard?.(path) ?? (() => {
    });
    const action = () => {
      owner.current();
      guard();
      this.hooks.writable(path);
      return run(owner.root, () => {
        owner.current();
        guard();
        this.hooks.writable(path);
      });
    };
    return this.hooks.queue(path, action);
  }
  async save(root, path, bytes, before, options, current) {
    const base64 = encodeBinary(bytes.buffer);
    current();
    const document2 = await requestJson("/api/adapter/file", before ? "PUT" : "POST", { root, path, base64, version: before?.version ?? null, identity: before?.identity ?? null, options });
    try {
      current();
      if (!document2 || document2.root !== root || document2.file?.path !== path || document2.base64 !== base64 || !/^[a-f0-9]{64}$/.test(document2.version) || typeof document2.identity !== "string" || !document2.identity) {
        throw new Error("The saved adapter file acknowledgement did not match the requested bytes.");
      }
      await this.hooks.changed(path, document2, before === null);
      current();
    } catch (error) {
      throw new Error("Adapter file bytes were saved, but their workspace or configuration update failed. Inspect the file before retrying: " + path, { cause: error });
    }
  }
  async writeText(path, data, options) {
    await this.texts.write(path, data, options);
  }
  async writeBinary(path, data, options) {
    this.hooks.writable(path);
    options = captureWriteOptions(options, !getBrowserHost());
    const bytes = decodeBinary(encodeBinary(data));
    await this.queue(path, async (root, current) => {
      const before = await this.optional(root, path, current);
      await this.save(root, path, bytes, before, options, current);
    });
  }
  async appendText(path, addition, options) {
    await this.texts.append(path, addition, options);
  }
  async appendBinary(path, addition, options) {
    this.hooks.writable(path);
    options = captureWriteOptions(options, !getBrowserHost());
    const captured = decodeBinary(encodeBinary(addition));
    await this.queue(path, async (root, current) => {
      const before = await this.optional(root, path, current);
      if (before && !captured.length && !options) {
        return;
      }
      const old = before ? decodeBinary(before.base64) : new Uint8Array(0);
      if (old.length + captured.length > MAX_BINARY_BYTES) {
        throw new Error("The appended adapter file exceeds 16 MiB; nothing was written.");
      }
      const bytes = new Uint8Array(old.length + captured.length);
      bytes.set(old);
      bytes.set(captured, old.length);
      await this.save(root, path, bytes, before, options, current);
    });
  }
  async process(path, change, options) {
    return this.texts.process(path, change, options);
  }
};

// client/config-directory.ts
var DEFAULT_CONFIG_DIRECTORY = ".obsidian";
function configurationDirectoryName(value) {
  if (typeof value !== "string") {
    throw new Error("The config folder must be a folder name.");
  }
  if (value === "") {
    return DEFAULT_CONFIG_DIRECTORY;
  }
  if (!value.startsWith(".") || value === "." || value === ".." || value.length > 255 || /[\x00-\x1f\x7f-\x9f*"\\/<>:|?]/.test(value) || /[. ]$/.test(value) || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value)) {
    throw new Error("Config location must be a valid folder name that starts with a dot.");
  }
  return value;
}

// client/adapter-native.ts
function adapterFullPath(base, relative) {
  const windows = /^[A-Za-z]:[\\/]/.test(base) || /^\\\\[^\\]+\\[^\\]+/.test(base);
  if (!windows && !base.startsWith("/")) {
    throw new Error("The vault has no absolute native filesystem path.");
  }
  if (relative === "/" || relative === "") {
    return base;
  }
  if (relative.split("/").some((segment) => !segment || segment === "." || segment === ".." || segment.length > 255 || /[. ]$|[\\<>:"|?*\x00-\x1f]/.test(segment) || /^(CON|PRN|AUX|NUL|COM[0-9¹²³]|LPT[0-9¹²³])($|\.)/i.test(segment))) {
    throw new Error("Use a valid relative native vault path without traversal or reserved segments.");
  }
  const separator = windows ? "\\" : "/";
  return base.replace(/[\\/]+$/, "") + separator + (windows ? relative.replaceAll("/", "\\") : relative);
}
function adapterFileUrl(full) {
  let path = full.replaceAll("\\", "/");
  if (/^\/\/\?\/UNC\//i.test(path)) {
    path = "//" + path.slice(8);
  } else if (/^\/\/\?\/[A-Za-z]:\//.test(path)) {
    path = path.slice(4);
  }
  if (path.startsWith("//")) {
    const parts = path.slice(2).split("/"), host = parts.shift();
    return new URL("file://" + host + "/" + parts.map(encodeURIComponent).join("/")).href;
  }
  if (/^[A-Za-z]:\//.test(path)) {
    return "file:///" + path.slice(0, 2) + "/" + path.slice(3).split("/").map(encodeURIComponent).join("/");
  }
  if (path.startsWith("/")) {
    return "file:///" + path.slice(1).split("/").map(encodeURIComponent).join("/");
  }
  throw new Error("An absolute native filesystem path is required.");
}
function nativeModules() {
  const loader = typeof window !== "undefined" ? window.require : void 0;
  if (getBrowserHost() || typeof loader !== "function" || !loader("node:process").versions.electron) {
    throw new Error("Static filesystem APIs require the native Electron host; they are unavailable in a standalone browser.");
  }
  return { fs: loader("node:fs/promises"), path: loader("node:path") };
}
async function readNativeLocalFile(path) {
  const native = nativeModules();
  if (typeof path !== "string" || !native.path.isAbsolute(path) || path.includes("\0")) {
    throw new Error("An absolute native filesystem path is required.");
  }
  const bytes = await native.fs.readFile(path);
  return Uint8Array.from(bytes).buffer;
}
async function makeNativeDirectory(path) {
  const native = nativeModules();
  if (typeof path !== "string" || !native.path.isAbsolute(path) || path.includes("\0")) {
    throw new Error("An absolute native filesystem path is required.");
  }
  await native.fs.mkdir(path, { recursive: true });
}

// client/adapter-operations.ts
var adapterPathVisible = (path) => !path.split("/").some((part) => part.startsWith("."));
var adapterPathContains = (parent, path) => path === parent || path.startsWith(parent + "/");
function validateAdapterOperation(request) {
  if (!["mkdir", "remove", "rmdir", "rename", "copy", "trash-local", "trash-system"].includes(request.operation)) {
    throw new Error("Choose a supported adapter operation.");
  }
  for (const path of [request.path, ...request.newPath === void 0 ? [] : [request.newPath]]) {
    if (!path || path === "/") {
      throw new Error("The selected vault root cannot be mutated.");
    }
    adapterFullPath("/", path);
  }
  if ((request.operation === "rename" || request.operation === "copy") !== (request.newPath !== void 0)) {
    throw new Error("Only rename and copy require an adapter destination.");
  }
  if (request.recursive !== void 0 && typeof request.recursive !== "boolean") {
    throw new Error("The recursive option must be Boolean.");
  }
}
async function prepareAdapterOperation(root, request, current) {
  validateAdapterOperation(request);
  current();
  const review = await requestJson("/api/adapter/operations/prepare", "POST", { root, ...request });
  current();
  if (!review || review.root !== root || review.operation !== request.operation || typeof review.path !== "string" || review.path.toLowerCase() !== request.path.toLowerCase() || !/^[a-f0-9]{32}$/.test(review.token) || typeof review.folder !== "boolean" || !Array.isArray(review.files) || !Array.isArray(review.folders) || review.files.length > 4096 || review.folders.length + review.files.length > 16385 || (request.newPath !== void 0 ? review.newPath !== request.newPath : request.operation === "trash-local" ? !review.newPath?.startsWith(".trash/") : review.newPath !== null)) {
    throw new Error("The host returned an invalid adapter operation review.");
  }
  if (new Set(review.files.map((file) => file.path)).size !== review.files.length || new Set(review.folders).size !== review.folders.length) {
    throw new Error("The adapter review has duplicate paths.");
  }
  for (const file of review.files) {
    if (!file || typeof file.path !== "string" || !adapterPathContains(review.path, file.path) || !/^[a-f0-9]{64}$/.test(file.version) || !Number.isSafeInteger(file.size) || file.size < 0) {
      throw new Error("The adapter review has an invalid file.");
    }
    adapterFullPath("/", file.path);
  }
  for (const path of review.folders) {
    if (typeof path !== "string" || !adapterPathContains(review.path, path)) {
      throw new Error("The adapter review has an invalid directory.");
    }
    adapterFullPath("/", path);
  }
  if (review.operation === "mkdir" ? !review.folder || review.files.length !== 0 || review.folders.length !== 0 : review.folder ? !review.folders.includes(review.path) || review.files.some((file) => file.path === review.path) : review.folders.length !== 0 || review.files.length !== 1 || review.files[0].path !== review.path) {
    throw new Error("The adapter review does not match its file/folder kind.");
  }
  let committed = false;
  return { review, current, commit: async () => {
    current();
    if (committed) throw new Error("This adapter review was already committed.");
    committed = true;
    let result;
    try {
      result = await requestJson("/api/adapter/operations/commit", "POST", { root, token: review.token });
    } catch (error) {
      if (error instanceof HostError && [400, 403, 404, 409, 413, 428, 501].includes(error.status)) throw error;
      throw new Error("The adapter operation's outcome could not be confirmed. Inspect source and destination before retrying: " + review.path, { cause: error });
    }
    try {
      current();
      if (!result || result.root !== root || result.token !== review.token || result.operation !== review.operation || result.path !== review.path || result.newPath !== review.newPath || result.folder !== review.folder || result.snapshot?.root !== root || !Array.isArray(result.snapshot.files)) throw new Error("The adapter acknowledgement did not match its reviewed operation.");
    } catch (error) {
      throw new Error("Adapter storage changed, but its selected workspace or acknowledgement could not be confirmed. Inspect source and destination before retrying: " + review.path, { cause: error });
    }
    return result;
  } };
}

// client/vault-resources.ts
var ENDPOINT = "__slopsidian_vault_resource";
var bridge = null;
var mounts = /* @__PURE__ */ new Map();
var VaultResources = class {
  constructor(selection) {
    this.selection = selection;
  }
  selection;
  mount = null;
  suspended = false;
  suspend() {
    this.suspended = true;
    this.invalidate();
  }
  resume() {
    this.suspended = false;
  }
  invalidate() {
    if (this.mount) {
      mounts.delete(this.mount.token);
      this.mount = null;
    }
  }
  path(path) {
    if (this.suspended) {
      throw new HostError(410, "Vault resource URLs are unavailable while the vault selection is changing.");
    }
    if (!bridge) {
      throw new Error("Vault resource URLs require an active application service worker in a secure browser context. Reload after preparing or updating the offline app if its older worker is active.");
    }
    validatePath(path);
    const current = this.selection(), epoch = getVaultSourceEpoch();
    if (!current.root) {
      throw new Error("Open a vault before requesting a resource URL.");
    }
    if (this.mount && (this.mount.root !== current.root || this.mount.owner !== current.owner || this.mount.readOnly !== current.readOnly || this.mount.epoch !== epoch)) {
      this.invalidate();
    }
    if (!this.mount) {
      this.mount = { ...current, epoch, token: crypto.randomUUID(), resources: this };
      mounts.set(this.mount.token, this.mount);
    }
    const url = new URL(ENDPOINT + "/" + bridge.owner + "/" + this.mount.token + "/" + (path === "/" ? "" : path.split("/").map(encodeURIComponent).join("/")), bridge.base);
    return url.href;
  }
  current(mount) {
    const current = this.selection();
    if (this.suspended || this.mount !== mount || mounts.get(mount.token) !== mount || current.root !== mount.root || current.owner !== mount.owner || current.readOnly !== mount.readOnly || getVaultSourceEpoch() !== mount.epoch) {
      throw new HostError(410, "This resource belongs to a previous vault selection.");
    }
  }
  async read(mount, path) {
    validatePath(path);
    this.current(mount);
    const endpoint = mount.readOnly ? "/api/binary" : "/api/adapter/file";
    const file = await requestJson(endpoint + "?" + new URLSearchParams({ root: mount.root, path }));
    this.current(mount);
    const bytes = decodeBinary(file.base64);
    if (file.root !== mount.root || file.file?.path !== path || file.file.stat.size !== bytes.length) {
      throw new HostError(409, "The resource read did not match the selected vault file.");
    }
    return bytes.buffer;
  }
};
function validatePath(path) {
  if (typeof path !== "string" || path.length > 4096 || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(path)) {
    throw new HostError(400, "Use a valid Unicode vault resource path up to 4096 characters.");
  }
  try {
    adapterFullPath("/", path);
  } catch {
    throw new HostError(400, "Use a relative vault resource path without traversal or reserved segments.");
  }
}

// client/vault-io.ts
var ReadOnlyVaultError = class extends Error {
  code = "VAULT_READ_ONLY";
  operation;
  path;
  constructor(operation, path) {
    super(`This GitHub vault is read-only. Save a local copy to edit its files. (${operation}${path ? ": " + path : ""})`);
    this.name = "ReadOnlyVaultError";
    this.operation = operation;
    this.path = path;
  }
};
function assertVaultWritable(readOnly, operation = "write", path) {
  if (readOnly) {
    throw new ReadOnlyVaultError(operation, path);
  }
}
var TrashRestoreUnavailableError = class extends Error {
  code = "TRASH_RESTORE_UNAVAILABLE";
  constructor() {
    super("Restoring into a vault folder requires the Windows desktop host. In the browser, preview a trash note and download an exact copy; vault trash stays untouched.");
    this.name = "TrashRestoreUnavailableError";
  }
};

// client/editor-defaults.ts
var EDITOR_DEFAULT_PREFERENCES = Object.freeze({
  defaultViewMode: "source",
  livePreview: true,
  autoConvertHtml: true
});

// client/editor-options.ts
var EDITOR_OPTIONS = Object.freeze({
  focusNewTab: true,
  strictLineBreaks: false,
  propertiesInDocument: "visible",
  showIndentGuide: true,
  rightToLeft: false
});

// client/trash-recovery-model.ts
var TRASH_ITEM_LIMITS = Object.freeze({ roots: 500, listed: 4096, selection: 20, files: 4096, entries: 16384, bytes: 512 * 1024 * 1024, previewBytes: 1024 * 1024, copyBytes: MAX_BINARY_BYTES });
var version2 = (value) => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
function trashRelativePath(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 4096 && !value.includes("\\") && value.split("/").every((part) => part.length > 0 && part.length <= 255 && !part.startsWith(".") && !/[. ]$|[<>:"|?*\x00-\x1f]/.test(part) && !/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])($|\.)/i.test(part));
}
function listedTrashPath(value) {
  return typeof value === "string" && value.startsWith(".trash/") && !value.slice(7).includes("/") && trashRelativePath(value.slice(7));
}
function assertTrashItem(entry) {
  if (!entry || !listedTrashPath(entry.path) || entry.name !== entry.path.slice(7) || !["file", "folder"].includes(entry.kind) || typeof entry.token !== "string" || !entry.token || entry.token.length > 128 || entry.mtime !== null && !Number.isSafeInteger(entry.mtime) || (entry.kind === "file" ? !Number.isSafeInteger(entry.size) || entry.size < 0 || entry.size > TRASH_ITEM_LIMITS.bytes : entry.size !== null)) throw new Error("The listed trash item is invalid. Refresh vault trash.");
}
function assertTrashItemListing(result, root) {
  if (!result || result.root !== root || !Array.isArray(result.entries) || result.entries.length > TRASH_ITEM_LIMITS.roots || !Number.isInteger(result.ignored) || result.ignored < 0 || result.ignored > TRASH_ITEM_LIMITS.listed || typeof result.canRestore !== "boolean" || result.maxCopyBytes !== MAX_BINARY_BYTES || !Number.isSafeInteger(result.maxReviewBytes) || result.maxReviewBytes < 1 || result.maxReviewBytes > TRASH_ITEM_LIMITS.bytes) throw new Error("The trash listing belongs to a different or unsupported vault.");
  const paths = /* @__PURE__ */ new Set();
  for (const entry of result.entries) {
    assertTrashItem(entry);
    const key = entry.path.toLowerCase();
    if (paths.has(key)) throw new Error("The trash listing contains ambiguous names.");
    paths.add(key);
  }
}
function assertTrashItemInspection(result, root, entry) {
  assertTrashItem(entry);
  if (!result || result.root !== root || !result.entry || ["path", "name", "kind", "size", "mtime", "token"].some((key) => result.entry[key] !== entry[key]) || !version2(result.version) || !Array.isArray(result.files) || !Array.isArray(result.folders) || result.files.length > TRASH_ITEM_LIMITS.files || result.files.length + result.folders.length > TRASH_ITEM_LIMITS.entries || result.content !== null && typeof result.content !== "string" || typeof result.hasBom !== "boolean") throw new Error("The inspected trash item or complete manifest is invalid.");
  const names = /* @__PURE__ */ new Set(), folders = /* @__PURE__ */ new Set();
  let bytes = 0;
  for (const path of result.folders) {
    if (typeof path !== "string" || !path.startsWith(entry.path + "/") || !trashRelativePath(path.slice(7)) || names.has(path.toLowerCase())) throw new Error("The complete trash folder list is invalid.");
    names.add(path.toLowerCase());
    folders.add(path);
  }
  for (const file of result.files) {
    if (!file || typeof file.path !== "string" || !(entry.kind === "file" ? file.path === entry.path : file.path.startsWith(entry.path + "/")) || !trashRelativePath(file.path.slice(7)) || !version2(file.version) || !Number.isSafeInteger(file.size) || file.size < 0 || names.has(file.path.toLowerCase())) throw new Error("The saved trash file manifest is invalid.");
    names.add(file.path.toLowerCase());
    bytes += file.size;
  }
  for (const path of [...result.folders, ...result.files.map((file) => file.path)]) {
    let parent = path.slice(0, path.lastIndexOf("/"));
    while (parent.length > entry.path.length) {
      if (!folders.has(parent)) throw new Error("The trash tree omits an ancestor folder.");
      parent = parent.slice(0, parent.lastIndexOf("/"));
    }
  }
  if (bytes > TRASH_ITEM_LIMITS.bytes || entry.kind === "file" && (result.files.length !== 1 || result.folders.length !== 0 || result.files[0].size !== entry.size || result.version !== result.files[0].version) || result.content !== null && (entry.kind !== "file" || !/\.md$/i.test(entry.name) || bytes > TRASH_ITEM_LIMITS.previewBytes)) throw new Error("The inspected content exceeds its reviewed file/tree boundary.");
}
function assertTrashRestoreResult(result, root, item) {
  if (!result || result.snapshot?.root !== root || result.trashPath !== item.trashPath || result.newPath !== item.newPath || result.kind !== item.kind || result.version !== item.version || !Array.isArray(result.files) || !Array.isArray(result.folders) || result.files.length !== item.files.length || result.folders.length !== item.folders.length) throw new Error("The host's restored-item acknowledgement is incomplete. Inspect both locations before retrying.");
  const map = (path) => item.newPath + path.slice(item.trashPath.length);
  if (result.files.some((file, i) => file.path !== map(item.files[i].path) || file.version !== item.files[i].version || file.size !== item.files[i].size || !result.snapshot.files.some((saved) => saved.path === file.path && saved.stat.size === file.size)) || result.folders.some((path, i) => path !== map(item.folders[i]) || !result.snapshot.folders?.includes(path)) || item.kind === "folder" && !result.snapshot.folders?.includes(item.newPath)) throw new Error("The restored files, saved versions or empty directories could not be acknowledged. Inspect both locations.");
}

// client/vault.ts
var configurationDefaults = Object.freeze({
  ...EDITOR_DEFAULT_PREFERENCES,
  ...EDITOR_OPTIONS,
  newFileLocation: "root",
  newFileFolderPath: "/",
  openBehavior: "",
  newLinkFormat: "shortest",
  useMarkdownLinks: false,
  alwaysUpdateLinks: false,
  attachmentFolderPath: "/",
  showUnsupportedFiles: false,
  promptDelete: true,
  deleteUnlinkedAttachments: "ask",
  trashOption: "system",
  userIgnoreFilters: null,
  uriCallbacks: false
});
function normalizePath(path) {
  if (typeof path !== "string") {
    throw new Error("A vault path must be text.");
  }
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(path)) {
    throw new Error("A vault path must be valid Unicode text.");
  }
  return path.replaceAll("\\", "/").replace(/\/+/g, "/").replace(/^\/|\/$/g, "").replace(/[\u00a0\u202f]/g, " ").normalize("NFC") || "/";
}
var TAbstractFile = class {
  constructor(vault, path) {
    this.vault = vault;
    this.path = path;
    this.name = path.split("/").at(-1) ?? "";
  }
  vault;
  path;
  parent = null;
  name;
};
var TFolder = class extends TAbstractFile {
  children = [];
  isRoot() {
    return this.path === "/";
  }
};
var TFile = class extends TAbstractFile {
  basename;
  extension;
  stat;
  constructor(vault, file) {
    super(vault, file.path);
    this.basename = file.basename;
    this.extension = file.extension;
    this.stat = file.stat;
  }
};
var VaultAdapter = class {
  constructor(vault) {
    this.vault = vault;
  }
  vault;
  storage = new AdapterStorage({
    current: () => ({ root: this.vault.rootPath, owner: this.vault.getAdapterOwner() }),
    writable: (path) => this.vault.assertWritable("adapter-write", path),
    changed: (path, document2, created) => this.vault.acceptAdapterWrite(path, document2, created),
    queue: (path, run) => this.vault.enqueueFileOperation(path, run),
    guard: (path) => {
      const file = this.vault.getFileByPath(path);
      return () => {
        if (file && (file.path !== path || this.vault.getFileByPath(path) !== file)) throw new Error("The adapter file moved or its vault changed before writing.");
      };
    }
  });
  filePath(path, action) {
    path = normalizePath(path);
    if (!this.vault.rootPath) throw new Error("Open a vault before accessing adapter files.");
    if (path === "/" || this.vault.getAbstractFileByPath(path) instanceof TFolder) throw new Error("Adapter." + action + " requires a file; a folder already exists at that path: " + path);
    return path;
  }
  getName() {
    return this.vault.getName();
  }
  getResourcePath(path) {
    return this.vault.resources.path(normalizePath(path));
  }
  async read(path) {
    path = this.filePath(path, "read");
    if (this.vault.readOnly) {
      if (path.split("/").some((segment) => segment.startsWith("."))) return this.storage.readText(path, true);
      const document2 = await this.vault.readDocument(path);
      return (document2.hasBom ? "\uFEFF" : "") + document2.content;
    }
    return this.storage.readText(path);
  }
  async write(path, content, options) {
    path = this.filePath(path, "write");
    this.vault.assertWritable(this.vault.getFileByPath(path) ? "modify" : "create", path);
    await this.storage.writeText(path, content, options);
  }
  async exists(path, sensitive = false) {
    const owner = this.vault.getAdapterOwner();
    if (typeof sensitive !== "boolean") {
      throw new Error("The sensitive option must be Boolean.");
    }
    path = normalizePath(path);
    const stat = await this.stat(path);
    if (owner !== this.vault.getAdapterOwner()) throw new Error("The selected vault changed while checking adapter existence.");
    if (stat === null) {
      return false;
    }
    if (!sensitive || path === "/") {
      return true;
    }
    let parent = "/";
    const parts = path.split("/");
    for (let index = 0; index < parts.length; index++) {
      let listing;
      try {
        listing = await this.list(parent);
      } catch (error) {
        if (owner !== this.vault.getAdapterOwner()) throw new Error("The selected vault changed while checking adapter existence.");
        if (error instanceof HostError && error.status === 404) {
          return false;
        }
        throw error;
      }
      if (owner !== this.vault.getAdapterOwner()) throw new Error("The selected vault changed while checking adapter existence.");
      const current = (parent === "/" ? "" : parent + "/") + parts[index];
      if (index === parts.length - 1) {
        return listing.files.includes(current) || listing.folders.includes(current);
      }
      if (!listing.folders.includes(current)) {
        return false;
      }
      parent = current;
    }
    return false;
  }
  async stat(path) {
    const owner = this.vault.getAdapterOwner();
    const root = this.vault.rootPath;
    if (!root) {
      throw new Error("Open a vault before reading adapter metadata.");
    }
    const result = await requestJson("/api/adapter/stat?" + new URLSearchParams({ root, path: normalizePath(path) }));
    if (this.vault.rootPath !== root || owner !== this.vault.getAdapterOwner()) {
      throw new Error("The selected vault changed while reading adapter metadata.");
    }
    return result;
  }
  async list(path) {
    const owner = this.vault.getAdapterOwner();
    const root = this.vault.rootPath;
    if (!root) {
      throw new Error("Open a vault before listing adapter folders.");
    }
    const result = await requestJson("/api/adapter/list?" + new URLSearchParams({ root, path: normalizePath(path) }));
    if (this.vault.rootPath !== root || owner !== this.vault.getAdapterOwner()) {
      throw new Error("The selected vault changed while listing adapter folders.");
    }
    return result;
  }
  async mkdir(path) {
    await this.vault.adapterOperation({ operation: "mkdir", path: normalizePath(path) });
  }
  async readBinary(path) {
    path = this.filePath(path, "readBinary");
    const file = this.vault.getFileByPath(path);
    return this.vault.readOnly && file ? this.vault.readBinary(file) : this.storage.readBinary(path);
  }
  async writeBinary(path, data, options) {
    this.vault.assertWritable("write-binary", path);
    await this.storage.writeBinary(this.filePath(path, "writeBinary"), data, options);
  }
  async append(path, data, options) {
    path = this.filePath(path, "append");
    if (this.vault.getFileByPath(path)) this.vault.assertWritable("process", path);
    await this.storage.appendText(path, data, options);
  }
  async appendBinary(path, data, options) {
    await this.storage.appendBinary(this.filePath(path, "appendBinary"), data, options);
  }
  async process(path, change, options) {
    path = this.filePath(path, "process");
    if (this.vault.getFileByPath(path)) this.vault.assertWritable("process", path);
    return this.storage.process(path, change, options);
  }
  async remove(path) {
    await this.vault.adapterOperation({ operation: "remove", path: normalizePath(path) });
  }
  async trashSystem(path) {
    path = normalizePath(path);
    validateAdapterOperation({ operation: "trash-system", path });
    this.vault.assertWritable("trash", path);
    if (!this.vault.supportsSystemTrash) {
      if (await this.stat(path) === null) throw new Error("The requested adapter entry does not exist: " + path);
      return false;
    }
    await this.vault.adapterOperation({ operation: "trash-system", path });
    return true;
  }
  async trashLocal(path) {
    await this.vault.adapterOperation({ operation: "trash-local", path: normalizePath(path) });
  }
  async rmdir(path, recursive) {
    await this.vault.adapterOperation({ operation: "rmdir", path: normalizePath(path), recursive });
  }
  async rename(from, to) {
    await this.vault.adapterOperation({ operation: "rename", path: normalizePath(from), newPath: normalizePath(to) });
  }
  async copy(from, to) {
    await this.vault.adapterOperation({ operation: "copy", path: normalizePath(from), newPath: normalizePath(to) });
  }
};
var FOLDER_OPERATION_FILE_LIMIT = 4096;
var FileSystemAdapter = class extends VaultAdapter {
  static readLocalFile(path) {
    return readNativeLocalFile(path);
  }
  static mkdir(path) {
    return makeNativeDirectory(path);
  }
  getFullPath(path) {
    return adapterFullPath(this.getBasePath(), normalizePath(path));
  }
  getFilePath(path) {
    return adapterFileUrl(this.getFullPath(path));
  }
  getBasePath() {
    if (this.vault.readOnly) throw new Error("A GitHub vault has no local filesystem path.");
    if (!this.vault.rootPath) {
      throw new Error("Open a vault first.");
    }
    return this.vault.rootPath;
  }
};
var BrowserAdapter = class extends VaultAdapter {
};
var Vault = class _Vault extends Events {
  constructor(onFilesChanged, fileManager, readConfiguration, writeConfiguration, adapterChanged) {
    super();
    this.onFilesChanged = onFilesChanged;
    this.fileManager = fileManager;
    this.readConfiguration = readConfiguration;
    this.writeConfiguration = writeConfiguration;
    this.adapterChanged = adapterChanged;
    this.files.set("", this.root);
  }
  onFilesChanged;
  fileManager;
  readConfiguration;
  writeConfiguration;
  adapterChanged;
  static recurseChildren(folder, callback) {
    if (!(folder instanceof TFolder) || typeof callback !== "function") {
      throw new Error("Vault traversal requires a folder and callback.");
    }
    for (const child of [...folder.children]) {
      callback(child);
      if (child instanceof TFolder) {
        _Vault.recurseChildren(child, callback);
      }
    }
  }
  adapter = getBrowserHost() ? new BrowserAdapter(this) : new FileSystemAdapter(this);
  resources = new VaultResources(() => ({ root: this.rootPath, owner: this.root, readOnly: this.readOnly }));
  configDirectory = ".obsidian";
  get configDir() {
    return this.configDirectory;
  }
  configurationSelection = null;
  get configurationOwner() {
    return this.configurationSelection;
  }
  rootPath = null;
  readOnly = false;
  lazy = false;
  indexComplete = false;
  assertWritable(operation = "write", path) {
    assertVaultWritable(this.readOnly, operation, path);
  }
  name = "";
  files = /* @__PURE__ */ new Map();
  notifications = /* @__PURE__ */ new Map();
  createdFolders = /* @__PURE__ */ new WeakSet();
  processing = /* @__PURE__ */ new Map();
  root = new TFolder(this, "/");
  adapterOwner = {};
  adapterSourceEpoch = getVaultSourceEpoch();
  getAdapterOwner() {
    const epoch = getVaultSourceEpoch();
    if (epoch !== this.adapterSourceEpoch) {
      this.adapterSourceEpoch = epoch;
      this.adapterOwner = {};
    }
    return this.adapterOwner;
  }
  beginSelection() {
    this.adapterOwner = {};
    this.resources.suspend();
  }
  async acceptAdapterWrite(path, document2, _created) {
    if (document2.root !== this.rootPath) {
      throw new Error("The adapter write belongs to a previous vault.");
    }
    if (!path.split("/").some((segment) => segment.startsWith("."))) {
      const known = this.getFileByPath(path), prior = this.notifications.get(path);
      await this.refresh();
      if (document2.root !== this.rootPath) {
        throw new Error("The selected vault changed after saving the adapter file.");
      }
      const file = this.getFileByPath(path);
      if (!file) {
        throw new Error("The saved adapter file is absent from the returned inventory.");
      }
      this.notifyFileChanged(known ? "modify" : "create", file, document2.version, prior === this.notifications.get(path));
    }
    await this.adapterChanged?.(document2.root, path);
  }
  async adapterOperation(request) {
    validateAdapterOperation(request);
    this.assertWritable(this.adapterOperationName(request.operation), request.newPath ?? request.path);
    const hiddenOnly = !adapterPathVisible(request.path) && (!request.newPath || !adapterPathVisible(request.newPath));
    if (!hiddenOnly && this.fileManager?.adapterOperation) return this.fileManager.adapterOperation(request);
    const operation = await this.prepareAdapterOperation(request), result = await operation.commit();
    try {
      const changes = this.acceptAdapterNamespace(operation.review, result);
      await this.refreshAdapterConfiguration(operation.review);
      operation.current();
      this.publishAdapterChanges(changes, operation.review);
      await this.onFilesChanged();
      operation.current();
    } catch (error) {
      throw new Error("Adapter storage changed, but its inventory, configuration or event update failed. Inspect source and destination before retrying: " + request.path, { cause: error });
    }
  }
  adapterOperationName(operation) {
    return operation === "remove" || operation === "rmdir" ? "delete" : operation.startsWith("trash-") ? "trash" : operation;
  }
  prepareAdapterOperation(request) {
    const root = this.rootPath, owner = this.getAdapterOwner();
    if (!root) throw new Error("Open a vault before changing adapter paths.");
    const current = () => {
      if (this.rootPath !== root || this.getAdapterOwner() !== owner) throw new Error("The selected vault changed during the adapter operation.");
      this.assertWritable(this.adapterOperationName(request.operation), request.newPath ?? request.path);
    };
    return prepareAdapterOperation(root, request, current);
  }
  adapterSourceEntries(review) {
    const source = this.getAbstractFileByPath(review.path) ?? (!getBrowserHost() ? this.getAbstractFileByPathInsensitive(review.path) : null), path = source?.path ?? review.path;
    return this.getAllLoadedFiles().filter((entry) => entry.path !== "/" && adapterPathContains(path, entry.path));
  }
  acceptAdapterNamespace(review, result) {
    const previous = this.getAllLoadedFiles(), before = new Set(previous), moves = [];
    const targetPath = (path, folder) => {
      const candidates = folder ? result.snapshot.folders ?? [] : result.snapshot.files.map((entry) => entry.path);
      if (candidates.includes(path)) return path;
      const aliases = candidates.filter((candidate) => candidate.toLowerCase() === path.toLowerCase());
      if (aliases.length !== 1) throw new Error("The acknowledged adapter target is missing or ambiguous in its inventory: " + path);
      return aliases[0];
    };
    if (review.operation === "rename" && review.newPath && review.newPath !== review.path) {
      const entries = this.adapterSourceEntries(review), source = entries.find((entry) => entry.path.toLowerCase() === review.path.toLowerCase())?.path ?? review.path;
      for (const entry of entries) {
        const target2 = review.newPath + entry.path.slice(source.length);
        if (adapterPathVisible(target2)) moves.push({ file: entry, oldPath: entry.path, newPath: targetPath(target2, entry instanceof TFolder) });
      }
      for (const move of moves) this.files.delete(move.oldPath);
      for (const move of moves) {
        move.file.path = move.newPath;
        move.file.name = move.file.path.split("/").at(-1);
        this.files.set(move.file.path, move.file);
        const notice = this.notifications.get(move.oldPath);
        if (notice) {
          this.notifications.delete(move.oldPath);
          this.notifications.set(move.file.path, notice);
        }
      }
    }
    this.setSnapshot(result.snapshot);
    const current = this.getAllLoadedFiles(), after = new Set(current);
    return { renamed: moves.filter((move) => after.has(move.file)), removed: previous.filter((entry) => !after.has(entry)).sort((a, b) => b.path.length - a.path.length), created: current.filter((entry) => !before.has(entry)).sort((a, b) => a.path.length - b.path.length) };
  }
  async refreshAdapterConfiguration(review) {
    const paths = /* @__PURE__ */ new Set();
    if (review.operation !== "copy") paths.add(review.path);
    if (review.newPath) paths.add(review.newPath);
    for (const file of review.files) {
      if (review.operation !== "copy") paths.add(file.path);
      if (review.newPath) paths.add(review.newPath + file.path.slice(review.path.length));
    }
    const errors = [];
    for (const path of paths) {
      try {
        await this.adapterChanged?.(review.root, path);
      } catch (error) {
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, "Adapter storage changed, but affected configuration could not be refreshed.");
  }
  publishAdapterChanges(changes, review) {
    for (const entry of changes.removed) this.trigger("delete", entry);
    for (const move of changes.renamed) this.trigger("rename", move.file, move.oldPath);
    for (const entry of changes.created) {
      if (entry instanceof TFolder) this.notifyFolderCreated(entry);
      else if (entry instanceof TFile) {
        const original = review.files.find((file) => review.newPath + file.path.slice(review.path.length) === entry.path);
        this.notifyFileChanged("create", entry, original?.version);
      }
    }
  }
  async notifyAdapterInventory() {
    await this.onFilesChanged();
  }
  setSnapshot(snapshot, options = {}) {
    const configDir = configurationDirectoryName(snapshot.configDir ?? ".obsidian");
    if (snapshot.configurationOwner === null ? snapshot.root !== null : snapshot.configurationOwner !== void 0 && (typeof snapshot.configurationOwner !== "string" || !snapshot.configurationOwner)) {
      throw new Error("The vault returned an invalid configuration selection.");
    }
    const configurationOwner = snapshot.configurationOwner ?? null;
    if (!options.select && this.rootPath !== null && this.rootPath === snapshot.root && (configDir !== this.configDir || configurationOwner !== this.configurationOwner)) {
      throw new Error("This vault's configuration selection changed. Reload the vault before adopting its new inventory.");
    }
    const previous = this.files;
    const entries = /* @__PURE__ */ new Map();
    const sameVault = this.rootPath === snapshot.root && this.configDir === configDir && this.configurationOwner === configurationOwner;
    if (!sameVault) {
      this.notifications.clear();
      this.adapterOwner = {};
    }
    this.rootPath = snapshot.root;
    this.configDirectory = configDir;
    this.configurationSelection = configurationOwner;
    configureVaultConfiguration(snapshot.root, configurationOwner ?? void 0);
    this.readOnly = snapshot.readOnly === true;
    this.lazy = snapshot.lazy === true;
    this.indexComplete = snapshot.indexComplete === true;
    this.name = snapshot.name;
    this.root = sameVault ? this.root : new TFolder(this, "/");
    this.root.children = [];
    entries.set("", this.root);
    const folder = (path) => {
      const known = entries.get(path);
      if (known instanceof TFolder) {
        return known;
      }
      const prior = previous.get(path);
      const result = sameVault && prior instanceof TFolder ? prior : new TFolder(this, path);
      result.children = [];
      const parent = folder(path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
      result.parent = parent;
      parent.children.push(result);
      entries.set(path, result);
      return result;
    };
    for (const path of snapshot.folders ?? []) {
      folder(path);
    }
    for (const file of snapshot.files) {
      const prior = previous.get(file.path);
      const result = sameVault && prior instanceof TFile ? prior : new TFile(this, file);
      result.name = file.name;
      result.basename = file.basename;
      result.extension = file.extension;
      result.stat = file.stat;
      const parent = folder(file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "");
      result.parent = parent;
      parent.children.push(result);
      entries.set(file.path, result);
    }
    this.files.clear();
    for (const [path, file] of entries) {
      this.files.set(path, file);
    }
    for (const path of this.notifications.keys()) {
      if (!(entries.get(path) instanceof TFile)) {
        this.notifications.delete(path);
      }
    }
    this.trigger("snapshot-changed");
  }
  getName() {
    return this.name;
  }
  getResourcePath(file) {
    if (!(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) {
      throw new Error("The resource file no longer belongs to this vault.");
    }
    return this.adapter.getResourcePath(file.path);
  }
  getConfig(key) {
    if (typeof key !== "string") {
      throw new Error("A configuration key must be text.");
    }
    if (!this.rootPath || !this.readConfiguration) {
      throw new Error("Open a vault with application configuration before reading its settings.");
    }
    const value = this.readConfiguration(key);
    return value === void 0 && Object.hasOwn(configurationDefaults, key) ? configurationDefaults[key] : value;
  }
  /** Slopsidian extension, not the synchronous private Obsidian setter: validated, versioned and awaited. */
  async setConfigAsync(key, value) {
    if (typeof key !== "string") {
      throw new Error("A configuration key must be text.");
    }
    if (!this.rootPath || !this.writeConfiguration) {
      throw new Error("Open a writable vault with application configuration before changing its settings.");
    }
    await this.writeConfiguration(key, value);
  }
  getRoot() {
    return this.root;
  }
  getAllLoadedFiles() {
    return [...this.files.values()];
  }
  getFiles() {
    return [...this.files.values()].filter((file) => file instanceof TFile);
  }
  getMarkdownFiles() {
    return this.getFiles().filter((file) => file.extension.toLowerCase() === "md");
  }
  getAbstractFileByPath(path) {
    const normalized = path.replaceAll("\\", "/");
    return this.files.get(normalized === "/" ? "" : normalized) ?? null;
  }
  getFileByPath(path) {
    const file = this.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  }
  getFolderByPath(path) {
    const file = this.getAbstractFileByPath(path);
    return file instanceof TFolder ? file : null;
  }
  getAbstractFileByPathInsensitive(path) {
    const normalized = (path.replaceAll("\\", "/") || "/").toLowerCase();
    const matches2 = [...this.files.values()].filter((file) => file.path.toLowerCase() === normalized);
    if (matches2.length > 1) {
      throw new Error(`The vault path is ambiguous by case: ${path}`);
    }
    return matches2[0] ?? null;
  }
  getAvailablePath(prefix2, extension = "") {
    const base = prefix2.replaceAll("\\", "/");
    if (!base || base.split("/").some((part) => !part || part === "." || part === "..") || /[<>:"|?*\u0000-\u001f]/.test(base) || /[\\/:<>".|?*\u0000-\u001f]/.test(extension)) {
      throw new Error("Choose a valid vault-relative file prefix and extension.");
    }
    const suffix = extension ? "." + extension : "";
    let candidate = base + suffix;
    for (let index = 1; this.getAbstractFileByPathInsensitive(candidate); index++) {
      candidate = `${base} ${index}${suffix}`;
    }
    return candidate;
  }
  /** Copy stored bytes without saving or replacing any live source editor. */
  async copy(file, newPath, acknowledged, review) {
    this.assertWritable("copy", newPath);
    const root = this.rootPath, adapter = this.adapter, vaultRoot = this.getRoot(), path = file?.path;
    if (!root || !(file instanceof TFile || file instanceof TFolder) || file instanceof TFolder && file.isRoot() || file.vault !== this || this.getAbstractFileByPath(path) !== file) {
      throw new Error("Copy a current non-root file or folder in the selected vault.");
    }
    if (typeof newPath !== "string" || !newPath || /^[\\/]|^[A-Za-z]:/.test(newPath)) {
      throw new Error("Choose a relative vault path for the copy.");
    }
    const destination = newPath.replaceAll("\\", "/"), folder = file instanceof TFolder;
    const prior = new Map(this.notifications);
    const result = await requestJson("/api/files/copy", "POST", {
      root,
      path,
      newPath: destination,
      kind: folder ? "folder" : "file",
      version: review?.version,
      manifest: review?.manifest,
      folders: review?.folders
    });
    const current = () => this.rootPath === root && !this.readOnly && this.adapter === adapter && this.getRoot() === vaultRoot && file.path === path && this.getAbstractFileByPath(path) === file;
    try {
      if (!current() || result.snapshot.root !== root || result.sourcePath !== path || result.path !== destination || result.folder !== folder || !Array.isArray(result.files) || !Array.isArray(result.folders) || result.files.some((entry) => typeof entry !== "string" || (folder ? !entry.startsWith(destination + "/") : entry !== destination)) || result.folders.some((entry) => typeof entry !== "string" || !folder || entry !== destination && !entry.startsWith(destination + "/")) || !folder && result.files.length !== 1 || folder && !result.folders.includes(destination)) {
        throw new Error("The original vault/source or returned inventory changed.");
      }
      this.setSnapshot(result.snapshot);
      const copied = this.getAbstractFileByPath(destination);
      const requireCurrent = () => {
        if (!current() || !copied || this.getAbstractFileByPath(destination) !== copied) {
          throw new Error("The original copy owner changed during its workspace update.");
        }
      };
      requireCurrent();
      if (folder ? !(copied instanceof TFolder) : !(copied instanceof TFile)) {
        throw new Error("The returned copy has a different entry kind.");
      }
      acknowledged?.(copied);
      const folders = [...result.folders].sort((a, b) => a.split("/").length - b.split("/").length).map((path2) => this.getFolderByPath(path2));
      const files = result.files.map((path2) => this.getFileByPath(path2));
      for (const created of folders) {
        requireCurrent();
        if (!created || this.getFolderByPath(created.path) !== created) {
          throw new Error("A copied folder changed before its create event.");
        }
        this.notifyFolderCreated(created);
      }
      for (const created of files) {
        requireCurrent();
        if (!created || this.getFileByPath(created.path) !== created) {
          throw new Error("A copied file changed before its create event.");
        }
        this.notifyFileChanged("create", created, void 0, this.notifications.get(created.path) === prior.get(created.path));
      }
      requireCurrent();
      await this.onFilesChanged();
      requireCurrent();
      return copied;
    } catch (error) {
      throw new Error(`The copy was created at '${destination}', but its workspace update failed. No automatic removal was attempted; refresh the original vault to check the copy.`, { cause: error });
    }
  }
  async rename(file, path) {
    this.assertWritable("rename", file.path);
    if (!this.fileManager) {
      return Promise.reject(new Error("No workspace file manager is attached to this vault."));
    }
    return this.fileManager.renameFile(file, path, false);
  }
  get supportsSystemTrash() {
    return !this.readOnly && !getBrowserHost();
  }
  get supportsTrashRestore() {
    return !this.readOnly && !getBrowserHost();
  }
  async trash(file, system) {
    this.assertWritable("trash", file.path);
    if (!this.fileManager) {
      return Promise.reject(new Error("No workspace file manager is attached to this vault."));
    }
    return this.fileManager.trashFile(file, system === true);
  }
  async delete(file, force = false) {
    this.assertWritable("delete", file.path);
    if (typeof force !== "boolean") {
      return Promise.reject(new Error("The force option must be Boolean."));
    }
    if (!this.fileManager) {
      return Promise.reject(new Error("No workspace file manager is attached to this vault."));
    }
    return this.fileManager.deleteFile(file);
  }
  folderFiles(folder) {
    const files = [];
    _Vault.recurseChildren(folder, (child) => {
      if (child instanceof TFile) {
        files.push(child);
      }
    });
    return files;
  }
  async folderManifest(folder) {
    const files = this.folderFiles(folder);
    if (files.length > FOLDER_OPERATION_FILE_LIMIT) {
      throw new Error(`Folder operations support at most ${FOLDER_OPERATION_FILE_LIMIT} files; this folder has ${files.length}. Nothing was changed.`);
    }
    const manifest = [];
    for (let index = 0; index < files.length; index += 16) {
      const chunk = await Promise.all(files.slice(index, index + 16).map(async (file) => ({ path: file.path, version: (await this.getFileInfo(file)).version })));
      manifest.push(...chunk);
    }
    return manifest;
  }
  async moveFolder(folder, path, manifest, edits, folders) {
    this.assertWritable("rename", folder.path);
    const root = this.rootPath;
    const oldPath = folder.path;
    if (!root || folder.vault !== this || folder.isRoot() || this.files.get(oldPath) !== folder) {
      throw new Error("The folder is not in the selected vault or is the vault root.");
    }
    const result = await requestJson("/api/files/folders/rename", "POST", { root, path: oldPath, newPath: path, manifest, edits, folders });
    if (this.rootPath !== root || result.snapshot.root !== root) {
      throw new Error("The folder moved in the previous vault, but the selected vault changed before its workspace could update.");
    }
    const target2 = result.snapshot.folders?.find((entry) => entry.toLowerCase() === result.newPath.toLowerCase());
    if (result.oldPath !== oldPath || result.newPath.toLowerCase() !== path.toLowerCase() || !target2 || result.snapshot.folders?.some((entry) => entry === oldPath && oldPath.toLowerCase() !== path.toLowerCase())) {
      throw new Error("The moved folder is missing from the host's returned inventory.");
    }
    const descendants = [folder];
    _Vault.recurseChildren(folder, (child) => descendants.push(child));
    for (const entry of descendants) {
      this.files.delete(entry.path);
    }
    for (const entry of descendants) {
      const previous = entry.path;
      entry.path = target2 + previous.slice(oldPath.length);
      entry.name = entry.path.split("/").at(-1) ?? "";
      this.files.set(entry.path, entry);
      const notice = this.notifications.get(previous);
      if (notice) {
        this.notifications.delete(previous);
        this.notifications.set(entry.path, notice);
      }
    }
    this.setSnapshot(result.snapshot);
    return {
      ...result,
      newPath: target2,
      documents: result.documents.map((document2) => {
        const documentPath = document2.file.path.toLowerCase().startsWith(oldPath.toLowerCase() + "/") ? target2 + document2.file.path.slice(oldPath.length) : document2.file.path;
        const entry = result.snapshot.files.find((entry2) => entry2.path.toLowerCase() === documentPath.toLowerCase());
        if (!entry) {
          throw new Error("An edited document is missing from the moved folder's inventory.");
        }
        return { ...document2, file: entry };
      })
    };
  }
  async trashFolder(folder, manifest, folders) {
    this.assertWritable("trash", folder.path);
    const root = this.rootPath, path = folder.path;
    if (!root || folder.vault !== this || folder.isRoot() || this.files.get(path) !== folder) {
      throw new Error("The folder is not in the selected vault or is the vault root; the root cannot be moved to trash.");
    }
    const result = await requestJson("/api/files/folders/trash", "POST", { root, path, manifest, folders });
    if (this.rootPath !== root || result.snapshot.root !== root) {
      throw new Error("The folder moved to trash in the previous vault, but the selected vault changed before its workspace could update.");
    }
    if (result.path !== path || !result.trashPath?.startsWith(".trash/") || result.snapshot.folders?.some((entry) => entry === path || entry.startsWith(path + "/")) || result.snapshot.files.some((entry) => entry.path.startsWith(path + "/"))) {
      throw new Error("The host did not confirm the trashed folder's absence and stored trash path. Inspect both locations before retrying.");
    }
    this.setSnapshot(result.snapshot);
    return result;
  }
  async deleteFolder(folder, manifest, folders) {
    this.assertWritable("delete", folder.path);
    const root = this.rootPath;
    const path = folder.path;
    if (!root || folder.vault !== this || folder.isRoot() || this.files.get(path) !== folder) {
      throw new Error("The folder is not in the selected vault or is the vault root; the root cannot be deleted.");
    }
    const result = await requestJson("/api/files/folders/delete", "POST", { root, path, manifest, folders });
    if (this.rootPath !== root || result.snapshot.root !== root) {
      throw new Error("The folder was permanently deleted in the previous vault, but the selected vault changed before its workspace could update.");
    }
    if (result.path !== path || result.snapshot.folders?.includes(path) || result.snapshot.files.some((entry) => entry.path.startsWith(path + "/"))) {
      throw new Error("The host did not confirm the permanently deleted folder's absence.");
    }
    this.setSnapshot(result.snapshot);
    return result;
  }
  async systemTrashFolder(folder, manifest, folders) {
    this.assertWritable("system-trash", folder.path);
    const root = this.rootPath;
    const path = folder.path;
    if (!root || folder.vault !== this || folder.isRoot() || this.files.get(path) !== folder) {
      throw new Error("The folder is not in the selected vault or is the vault root; the root cannot be moved to the Recycle Bin.");
    }
    const result = await requestJson("/api/files/folders/system-trash", "POST", { root, path, manifest, folders });
    if (this.rootPath !== root || result.snapshot.root !== root) {
      throw new Error("The folder moved to the system Recycle Bin in the previous vault, but the selected vault changed before its workspace could update.");
    }
    if (result.path !== path || result.snapshot.folders?.includes(path) || result.snapshot.files.some((entry) => entry.path.startsWith(path + "/"))) {
      throw new Error("The host did not confirm the system-trashed folder's absence.");
    }
    this.setSnapshot(result.snapshot);
    return result;
  }
  async createFolder(path) {
    this.assertWritable("mkdir", path);
    if (!this.fileManager) {
      return Promise.reject(new Error("No workspace file manager is attached to this vault."));
    }
    return this.fileManager.createFolder(path);
  }
  async getFileInfo(file) {
    const root = this.rootPath, owner = this.getAdapterOwner();
    if (!root || file.vault !== this || this.files.get(file.path) !== file) {
      throw new Error("The file is not in the selected vault.");
    }
    const result = await requestJson(`/api/files/info?root=${encodeURIComponent(root)}&path=${encodeURIComponent(file.path)}`);
    if (this.rootPath !== root || owner !== this.getAdapterOwner() || result.root !== root || this.files.get(file.path) !== file) {
      throw new Error("The selected vault or file changed while reading its version.");
    }
    return result;
  }
  async listTrashItems() {
    this.assertWritable("browse-local-trash-items");
    const root = this.rootPath;
    if (!root) throw new Error("Open a local vault before browsing its trash.");
    const result = await requestJson("/api/files/trash/items/list?" + new URLSearchParams({ root }));
    if (this.rootPath !== root) throw new Error("The selected vault changed while listing trash.");
    assertTrashItemListing(result, root);
    return result;
  }
  async inspectTrashItem(entry) {
    this.assertWritable("inspect-local-trash-item", entry?.path);
    assertTrashItem(entry);
    const root = this.rootPath;
    if (!root) throw new Error("Open a local vault before inspecting trash.");
    const result = await requestJson("/api/files/trash/items/inspect?" + new URLSearchParams({ root, path: entry.path, token: entry.token }));
    this.assertWritable("inspect-local-trash-item", entry.path);
    if (this.rootPath !== root) throw new Error("The selected vault changed while inspecting trash.");
    assertTrashItemInspection(result, root, entry);
    return result;
  }
  async readTrashItemCopy(inspection) {
    this.assertWritable("download-trash-item-copy", inspection?.entry?.path);
    const root = this.rootPath;
    if (!root) throw new Error("Open a local vault before downloading trash.");
    assertTrashItemInspection(inspection, root, inspection.entry);
    if (inspection.entry.kind !== "file" || inspection.entry.size > TRASH_ITEM_LIMITS.copyBytes) throw new Error("Download copy supports individual files up to 16 MiB; every original remains in trash.");
    const result = await requestJson("/api/files/trash/items/copy?" + new URLSearchParams({ root, path: inspection.entry.path, token: inspection.entry.token, version: inspection.version }));
    this.assertWritable("download-trash-item-copy", inspection.entry.path);
    if (this.rootPath !== root || result.root !== root || result.entry?.path !== inspection.entry.path || result.entry?.token !== inspection.entry.token || result.entry?.kind !== "file" || result.entry?.size !== inspection.entry.size || result.version !== inspection.version) throw new Error("The checked copy belongs to a different file or vault.");
    const bytes = decodeBinary(result.base64), version3 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((n) => n.toString(16).padStart(2, "0")).join("");
    this.assertWritable("download-trash-item-copy", inspection.entry.path);
    if (this.rootPath !== root || version3 !== inspection.version || bytes.length !== inspection.entry.size) throw new Error("The exact copied bytes could not be verified; no download was issued.");
    return bytes;
  }
  async reviewTrashItems(entries, folder) {
    this.assertWritable("review-trash-items");
    if (!this.supportsTrashRestore) throw new TrashRestoreUnavailableError();
    const root = this.rootPath;
    if (!root || folder.vault !== this || this.getFolderByPath(folder.path) !== folder || !entries.length || entries.length > TRASH_ITEM_LIMITS.selection || new Set(entries.map((e) => e.path.toLowerCase())).size !== entries.length) throw new Error("Select 1\u201320 current trash roots and an existing destination folder.");
    entries.forEach(assertTrashItem);
    const result = await requestJson("/api/files/trash/items/review", "POST", { root, folder: folder.path, entries: entries.map((entry) => ({ path: entry.path, token: entry.token })) });
    if (this.rootPath !== root || result.root !== root || result.folder !== folder.path || typeof result.token !== "string" || !result.token || !Array.isArray(result.items) || result.items.length !== entries.length) throw new Error("The trash review belongs to a different selection or vault.");
    for (const [index, item] of result.items.entries()) {
      const entry = entries[index], target2 = (folder.isRoot() ? "" : folder.path + "/") + entry.name;
      if (item.trashPath !== entry.path || item.newPath !== target2 || item.kind !== entry.kind) throw new Error("The reviewed destination changed. Review all items again.");
      assertTrashItemInspection({ root, entry, version: item.version, files: item.files, folders: item.folders, content: null, hasBom: false }, root, entry);
    }
    return result;
  }
  async restoreTrashItem(review, item, acknowledged) {
    this.assertWritable("restore-trash-item", item?.newPath);
    if (!this.supportsTrashRestore) throw new TrashRestoreUnavailableError();
    const root = this.rootPath;
    if (!root || review.root !== root || !review.items.some((i) => i === item || i.trashPath === item.trashPath && i.newPath === item.newPath && i.kind === item.kind && i.version === item.version && JSON.stringify(i.files) === JSON.stringify(item.files) && JSON.stringify(i.folders) === JSON.stringify(item.folders))) throw new Error("The restore review no longer belongs to this item or vault.");
    const result = await requestJson("/api/files/trash/items/restore", "POST", { root, token: review.token, path: item.trashPath });
    if (this.rootPath !== root) throw new Error("The item was restored in the previous vault. Inspect both locations before retrying.");
    assertTrashRestoreResult(result, root, item);
    this.setSnapshot(result.snapshot);
    const restored = this.getAbstractFileByPath(item.newPath);
    if (!restored) throw new Error("The acknowledged restored item is missing from the current inventory. Inspect both locations.");
    acknowledged?.(restored);
    for (const path of (restored instanceof TFolder ? [item.newPath, ...result.folders] : []).sort((a, b) => a.split("/").length - b.split("/").length)) {
      const folder = this.getFolderByPath(path);
      if (!folder) throw new Error("An acknowledged restored folder is missing from the inventory.");
      this.notifyFolderCreated(folder);
    }
    for (const entry of result.files) {
      const file = this.getFileByPath(entry.path);
      if (!file) throw new Error("An acknowledged restored file is missing from the inventory.");
      this.notifyFileChanged("create", file, entry.version, true);
    }
    await this.onFilesChanged();
    return result;
  }
  async listTrash() {
    this.assertWritable("browse-local-trash");
    const root = this.rootPath;
    if (!root) {
      throw new Error("Open a local vault before browsing its trash.");
    }
    const result = await requestJson("/api/files/trash/list?" + new URLSearchParams({ root }));
    if (this.rootPath !== root || result.root !== root) {
      throw new Error("The selected vault changed while listing trash.");
    }
    return result;
  }
  async previewTrash(entry) {
    this.assertWritable("preview-local-trash", entry.path);
    const root = this.rootPath;
    if (!root) {
      throw new Error("Open a local vault before previewing its trash.");
    }
    const result = await requestJson("/api/files/trash/preview?" + new URLSearchParams({ root, path: entry.path, token: entry.token }));
    if (this.rootPath !== root || result.root !== root || result.entry.path !== entry.path || result.entry.token !== entry.token) {
      throw new Error("The selected trash entry or vault changed while previewing.");
    }
    return result;
  }
  async readTrashCopy(entry, expectedVersion) {
    this.assertWritable("download-trash-copy", entry.path);
    const root = this.rootPath;
    const preview = await this.previewTrash(entry);
    if (preview.version !== expectedVersion) {
      throw new Error("The previewed trash note changed. Refresh and preview it again before downloading.");
    }
    const bytes = new TextEncoder().encode((preview.hasBom ? "\uFEFF" : "") + preview.content);
    const version3 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((value) => value.toString(16).padStart(2, "0")).join("");
    this.assertWritable("download-trash-copy", entry.path);
    if (this.rootPath !== root || version3 !== preview.version) {
      throw new Error("The selected vault or exact UTF-8 copy changed. Refresh and preview the note again.");
    }
    return bytes;
  }
  async reviewTrashRestore(entries, folder) {
    this.assertWritable("review-trash-restore");
    const root = this.rootPath;
    if (!root || folder.vault !== this || this.getFolderByPath(folder.path) !== folder) {
      throw new Error("Choose an existing folder in the selected local vault.");
    }
    const result = await requestJson("/api/files/trash/review", "POST", { root, folder: folder.path, entries: entries.map((entry) => ({ path: entry.path, token: entry.token })) });
    if (this.rootPath !== root || result.root !== root || result.folder !== folder.path || result.items.length !== entries.length || result.items.some((item, index) => item.trashPath !== entries[index].path || item.newPath !== (folder.isRoot() ? "" : folder.path + "/") + entries[index].name)) {
      throw new Error("The reviewed trash selection or destination changed. Review again.");
    }
    return result;
  }
  async restoreTrashFile(review, item, acknowledged) {
    this.assertWritable("restore-trash", item.newPath);
    const root = this.rootPath;
    if (!this.supportsTrashRestore) {
      throw new TrashRestoreUnavailableError();
    }
    if (!root || review.root !== root || !review.items.some((candidate) => candidate.trashPath === item.trashPath && candidate.newPath === item.newPath && candidate.version === item.version)) {
      throw new Error("This trash restore review belongs to another selection or vault.");
    }
    const result = await requestJson("/api/files/trash/restore", "POST", { root, token: review.token, path: item.trashPath });
    if (this.rootPath !== root || result.snapshot.root !== root) {
      throw new Error("The note was restored in the previous vault; inspect it before retrying.");
    }
    if (result.trashPath !== item.trashPath || result.newPath !== item.newPath || result.document.file.path !== item.newPath || result.document.version !== item.version || !result.snapshot.files.some((file2) => file2.path === item.newPath)) {
      throw new Error("The host's restored-note acknowledgement could not be verified. Inspect current locations before retrying.");
    }
    this.setSnapshot(result.snapshot);
    const file = this.getFileByPath(item.newPath);
    acknowledged?.(file);
    this.notifyFileChanged("create", file, result.document.version, true);
    await this.onFilesChanged();
    return result;
  }
  async moveFile(file, path, version3, edits) {
    this.assertWritable("rename", file.path);
    const root = this.rootPath;
    const oldPath = file.path;
    if (!root || file.vault !== this || this.files.get(oldPath) !== file) {
      throw new Error("The file is not in the selected vault.");
    }
    const result = await requestJson("/api/files/rename", "POST", { root, path: oldPath, newPath: path, version: version3, edits });
    if (this.rootPath !== root || result.snapshot.root !== root) {
      throw new Error("The file moved in the previous vault, but the selected vault changed before its workspace could update.");
    }
    const entry = result.snapshot.files.find((entry2) => entry2.path.toLowerCase() === result.newPath.toLowerCase());
    if (result.oldPath !== oldPath || result.newPath.toLowerCase() !== path.toLowerCase() || !entry) {
      throw new Error("The moved file is missing from the host's returned inventory.");
    }
    const notice = this.notifications.get(oldPath);
    this.files.delete(oldPath);
    this.notifications.delete(oldPath);
    file.path = entry.path;
    this.files.set(file.path, file);
    this.setSnapshot(result.snapshot);
    if (notice) {
      this.notifications.set(file.path, { ...notice, mtime: file.stat.mtime, size: file.stat.size });
    }
    return {
      ...result,
      newPath: file.path,
      documents: result.documents.map((document2) => {
        const entry2 = result.snapshot.files.find((entry3) => entry3.path.toLowerCase() === document2.file.path.toLowerCase());
        if (!entry2) {
          throw new Error("An edited document is missing from the moved file's inventory.");
        }
        return { ...document2, file: entry2 };
      })
    };
  }
  async trashFile(file, version3, edits = []) {
    this.assertWritable("trash", file.path);
    const root = this.rootPath;
    if (!root || file.vault !== this || this.files.get(file.path) !== file) {
      throw new Error("The file is not in the selected vault.");
    }
    const path = file.path;
    const result = await requestJson("/api/files/trash", "POST", { root, path, version: version3, edits });
    if (this.rootPath !== root || result.snapshot.root !== root) {
      throw new Error("The file moved to trash in the previous vault, but the selected vault changed before its workspace could update.");
    }
    if (result.path !== path || !result.trashPath?.startsWith(".trash/") || result.snapshot.files.some((entry) => entry.path.toLowerCase() === path.toLowerCase())) {
      throw new Error("The host did not confirm the trashed file's absence and stored trash path. Inspect both locations before retrying.");
    }
    this.setSnapshot(result.snapshot);
    return result;
  }
  async systemTrashFile(file, version3) {
    this.assertWritable("system-trash", file.path);
    const root = this.rootPath;
    const path = file.path;
    if (!root || file.vault !== this || this.files.get(path) !== file) {
      throw new Error("The file is not in the selected vault.");
    }
    const result = await requestJson("/api/files/system-trash", "POST", { root, path, version: version3 });
    if (this.rootPath !== root || result.snapshot.root !== root) {
      throw new Error("The file moved to the system Recycle Bin in the previous vault, but the selected vault changed before its workspace could update.");
    }
    if (result.path !== path || result.snapshot.files.some((entry) => entry.path === path)) {
      throw new Error("The host did not confirm the system-trashed file's absence.");
    }
    this.setSnapshot(result.snapshot);
    return result;
  }
  async deleteFile(file, version3) {
    this.assertWritable("delete", file.path);
    const root = this.rootPath;
    const path = file.path;
    if (!root || file.vault !== this || this.files.get(path) !== file) {
      throw new Error("The file is not in the selected vault.");
    }
    const result = await requestJson("/api/files/delete", "POST", { root, path, version: version3 });
    if (this.rootPath !== root || result.snapshot.root !== root) {
      throw new Error("The file was permanently deleted in the previous vault, but the selected vault changed before its workspace could update.");
    }
    if (result.path !== path || result.snapshot.files.some((entry) => entry.path === path)) {
      throw new Error("The host did not confirm the permanently deleted file's absence.");
    }
    this.setSnapshot(result.snapshot);
  }
  async createDirectory(path) {
    this.assertWritable("mkdir", path);
    const root = this.rootPath;
    if (!root) {
      throw new Error("Open a vault before creating its folders.");
    }
    const known = new Set(this.getAllLoadedFiles());
    const snapshot = await requestJson("/api/files/folders", "POST", { root, path });
    if (this.rootPath !== root || snapshot.root !== root) {
      throw new Error("The folder was created in the previous vault, but the selected vault changed.");
    }
    this.setSnapshot(snapshot);
    const folder = this.getFolderByPath(snapshot.folders?.find((entry) => entry.toLowerCase() === path.toLowerCase()) ?? path);
    if (!folder) {
      throw new Error("The created folder is missing from the returned inventory.");
    }
    const created = [];
    for (let parent = folder; parent && !parent.isRoot(); parent = parent.parent) {
      if (!known.has(parent)) {
        created.push(parent);
      }
    }
    for (const entry of created.reverse()) {
      this.notifyFolderCreated(entry);
    }
    await this.onFilesChanged();
    return folder;
  }
  notifyFolderCreated(folder) {
    if (this.createdFolders.has(folder)) {
      return;
    }
    this.createdFolders.add(folder);
    this.trigger("create", folder);
  }
  notifyFileChanged(kind, file, version3, force = false) {
    const prior = this.notifications.get(file.path);
    if (!force && prior?.mtime === file.stat.mtime && prior.size === file.stat.size && (version3 === void 0 || prior.version === version3 || prior.kind === kind && prior.version === void 0)) {
      if (version3 !== void 0 && prior.version === void 0) {
        prior.version = version3;
      }
      return;
    }
    this.notifications.set(file.path, { kind, version: version3, mtime: file.stat.mtime, size: file.stat.size });
    this.trigger(kind, file);
  }
  async readDocument(path) {
    const root = this.rootPath, owner = this.getAdapterOwner();
    if (!root) {
      throw new Error("Open a vault before reading its files.");
    }
    const result = await requestJson(`/api/file?path=${encodeURIComponent(path)}&root=${encodeURIComponent(root)}`);
    if (this.rootPath !== root || owner !== this.getAdapterOwner()) {
      throw new Error("The selected vault changed while reading this file.");
    }
    const file = this.files.get(result.file.path);
    if (file instanceof TFile) {
      file.stat = result.file.stat;
    }
    return result;
  }
  async read(file) {
    return (await this.readDocument(file.path)).content;
  }
  async cachedRead(file) {
    return this.read(file);
  }
  /** Shared path queue keeps adapter operations ordered across TFile discovery. */
  enqueueFileOperation(path, run) {
    const key = (this.rootPath ?? "") + "\0" + normalizePath(path).toLowerCase();
    const operation = (this.processing.get(key) ?? Promise.resolve()).then(run, run);
    this.processing.set(key, operation);
    const remove = () => {
      if (this.processing.get(key) === operation) {
        this.processing.delete(key);
      }
    };
    operation.then(remove, remove);
    return operation;
  }
  queueFile(file, action) {
    if (!(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) {
      return Promise.reject(new Error("The file is not in the selected vault."));
    }
    const root = this.rootPath, path = file.path, owner = this.getAdapterOwner();
    const requireCurrent = () => {
      this.assertWritable("process", path);
      if (!root || root !== this.rootPath || owner !== this.getAdapterOwner() || file.path !== path || this.getFileByPath(path) !== file) {
        throw new Error("The file or selected vault changed before its contents could be processed.");
      }
    };
    const run = () => {
      requireCurrent();
      return action(requireCurrent);
    };
    return this.enqueueFileOperation(path, run);
  }
  process(file, change, options) {
    try {
      this.assertWritable("process", file?.path);
    } catch (error) {
      return Promise.reject(error);
    }
    if (!(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file || typeof change !== "function") {
      return Promise.reject(new Error("Vault.process requires a current file and a synchronous text callback."));
    }
    try {
      options = captureWriteOptions(options, !getBrowserHost());
    } catch (error) {
      return Promise.reject(error);
    }
    const path = file.path;
    return this.queueFile(file, async (requireCurrent) => {
      requireCurrent();
      this.assertWritable("process", path);
      const document2 = await this.readDocument(path);
      requireCurrent();
      this.assertWritable("process", path);
      const updated = change(document2.content);
      if (typeof updated !== "string") {
        if (updated && typeof updated === "object" && "then" in updated && typeof updated.then === "function") {
          Promise.resolve(updated).catch(reportError);
        }
        throw new Error("A Vault.process callback must return text synchronously.");
      }
      requireCurrent();
      if (updated === document2.content && !options) {
        return updated;
      }
      return (await this.writeDocument(path, updated, document2.version, false, void 0, options)).content;
    });
  }
  async append(file, data, options) {
    if (typeof data !== "string") {
      throw new Error("Vault.append requires text.");
    }
    await this.process(file, (content) => content + data, options);
  }
  async appendBinary(file, data, options) {
    this.assertWritable("append-binary", file?.path);
    options = captureWriteOptions(options, !getBrowserHost());
    if (!(data instanceof ArrayBuffer) || data.byteLength > MAX_BINARY_BYTES) {
      throw new Error("Binary files must be ArrayBuffers up to 16 MiB.");
    }
    const addition = new Uint8Array(data.slice(0));
    await this.queueFile(file, async (requireCurrent) => {
      if (!addition.length && !options) {
        return;
      }
      const current = await this.readBinaryDocument(file);
      requireCurrent();
      const before = decodeBinary(current.base64);
      if (before.length + addition.length > MAX_BINARY_BYTES) {
        throw new Error("The appended binary file exceeds 16 MiB; nothing was written.");
      }
      const bytes = new Uint8Array(before.length + addition.length);
      bytes.set(before);
      bytes.set(addition, before.length);
      await this.writeBinaryDocument(file, bytes.buffer, current.version, options);
    });
  }
  async refresh() {
    const root = this.rootPath, owner = this.getAdapterOwner();
    const snapshot = this.lazy ? await requestJson("/api/vault/refresh", "POST", { root }) : await requestJson("/api/vault");
    if (snapshot.root !== root || this.rootPath !== root || owner !== this.getAdapterOwner()) {
      throw new Error("The selected vault changed while refreshing its files.");
    }
    this.setSnapshot(snapshot);
    await this.onFilesChanged();
  }
  async writeDocument(path, content, version3, create, acknowledged, options) {
    this.assertWritable(create ? "create" : "write", path);
    options = captureWriteOptions(options, !getBrowserHost());
    if (typeof content !== "string" || /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(content)) {
      throw new Error("File content must be a valid Unicode string.");
    }
    const root = this.rootPath, owner = this.getAdapterOwner();
    if (!root) {
      throw new Error("Open a vault before writing its files.");
    }
    const previousNotification = this.notifications.get(path);
    const result = await requestJson("/api/file", create ? "POST" : "PUT", { root, path, content, version: version3, options });
    acknowledged?.(structuredClone(result));
    if (owner !== this.getAdapterOwner()) throw new Error("The file was saved in the previous vault selection, but its context changed before its inventory could refresh.");
    const snapshot = await requestJson("/api/vault");
    if (snapshot.root !== root || this.rootPath !== root || owner !== this.getAdapterOwner()) {
      throw new Error("The file was saved in the previous vault, but the selected vault changed before its inventory could refresh.");
    }
    this.setSnapshot(snapshot);
    const file = this.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      throw new Error("The saved document is missing from the refreshed vault inventory.");
    }
    this.notifyFileChanged(create ? "create" : "modify", file, result.version, this.notifications.get(path) === previousNotification);
    await this.onFilesChanged();
    return result;
  }
  async create(path, content, optionsOrAcknowledged) {
    const acknowledged = typeof optionsOrAcknowledged === "function" ? optionsOrAcknowledged : void 0;
    const options = captureWriteOptions(acknowledged ? void 0 : optionsOrAcknowledged, !getBrowserHost());
    await this.writeDocument(path, content, null, true, acknowledged, options);
    const file = this.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      throw new Error("The host created a file but did not return it in the vault inventory.");
    }
    return file;
  }
  async createBinary(path, data, options) {
    this.assertWritable("create-binary", path);
    options = captureWriteOptions(options, !getBrowserHost());
    const root = this.rootPath;
    if (!root) {
      throw new Error("Open a vault before writing binary files.");
    }
    const previousNotification = this.notifications.get(path);
    const result = await requestJson("/api/binary", "POST", { root, path, base64: encodeBinary(data), options });
    if (root !== this.rootPath || result.root !== root) {
      throw new Error("The binary file was saved in the previous vault; the selected vault changed before its inventory refreshed.");
    }
    await this.refresh();
    const file = this.getFileByPath(result.file.path);
    if (!file) {
      throw new Error("The saved binary file is missing from its vault inventory.");
    }
    this.notifyFileChanged("create", file, result.version, this.notifications.get(file.path) === previousNotification);
    return file;
  }
  async modifyBinary(file, data, options) {
    this.assertWritable("modify-binary", file?.path);
    options = captureWriteOptions(options, !getBrowserHost());
    if (!(data instanceof ArrayBuffer) || data.byteLength > MAX_BINARY_BYTES) {
      throw new Error("Binary files must be ArrayBuffers up to 16 MiB.");
    }
    const captured = data.slice(0);
    if (!(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) {
      throw new Error("The binary file is no longer in the selected vault.");
    }
    const path = file.path;
    const current = await this.readBinaryDocument(file);
    if (file.path !== path) {
      throw new Error("The binary file changed while its replacement was being prepared. No replacement was written.");
    }
    await this.writeBinaryDocument(file, captured, current.version, options);
  }
  async writeBinaryDocument(file, data, version3, options) {
    this.assertWritable("modify-binary", file?.path);
    const root = this.rootPath, owner = this.getAdapterOwner();
    if (!root || !(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) {
      throw new Error("The binary file is no longer in the selected vault.");
    }
    const path = file.path;
    const previousNotification = this.notifications.get(path);
    const result = await requestJson("/api/binary", "PUT", { root, path, base64: encodeBinary(data), version: version3, options });
    if (root !== this.rootPath || owner !== this.getAdapterOwner() || result.root !== root) {
      throw new Error("The binary file was saved in the previous vault; the selected vault changed before its inventory refreshed.");
    }
    await this.refresh();
    const saved = this.getFileByPath(result.file.path);
    if (!saved) {
      throw new Error("The saved binary file is missing from its vault inventory.");
    }
    this.notifyFileChanged("modify", saved, result.version, this.notifications.get(saved.path) === previousNotification);
  }
  async readBinary(file) {
    return decodeBinary((await this.readBinaryDocument(file)).base64).buffer;
  }
  async readBinaryDocument(file) {
    const root = this.rootPath, owner = this.getAdapterOwner();
    if (!root || !(file instanceof TFile) || file.vault !== this || this.getFileByPath(file.path) !== file) {
      throw new Error("The binary file is no longer in the selected vault.");
    }
    const path = file.path;
    const result = await requestJson(`/api/binary?path=${encodeURIComponent(path)}&root=${encodeURIComponent(root)}`);
    if (this.rootPath !== root || owner !== this.getAdapterOwner() || result.root !== root) {
      throw new Error("The selected vault changed while reading this binary file.");
    }
    if (file.path !== path || this.getFileByPath(path) !== file) {
      throw new Error("The binary file changed while its replacement was being prepared. No replacement was written.");
    }
    return result;
  }
  async editDocuments(edits, accept) {
    this.assertWritable("edit-documents");
    const root = this.rootPath;
    if (!root) {
      throw new Error("Open a vault before editing its notes.");
    }
    const prior = new Map(edits.map((edit) => [edit.path, this.notifications.get(edit.path)]));
    const result = await requestJson("/api/files/edit", "POST", { root, edits });
    if (result.snapshot.root !== root || this.rootPath !== root) {
      throw new Error("The selected vault changed before its note edits could be applied to the workspace.");
    }
    this.setSnapshot(result.snapshot);
    accept(result.documents);
    for (const document2 of result.documents) {
      const file = this.getAbstractFileByPath(document2.file.path);
      if (!(file instanceof TFile)) {
        throw new Error("An edited note is absent from its vault inventory: " + document2.file.path);
      }
      this.notifyFileChanged(edits.some((edit) => edit.create && edit.path.toLowerCase() === file.path.toLowerCase()) ? "create" : "modify", file, document2.version, this.notifications.get(file.path) === prior.get(file.path));
    }
    await this.onFilesChanged();
    return result.documents;
  }
  async modify(file, content, options) {
    this.assertWritable("modify", file?.path);
    options = captureWriteOptions(options, !getBrowserHost());
    if (!(file instanceof TFile)) {
      throw new Error("The file is not in the selected vault.");
    }
    const root = this.rootPath, path = file.path, owner = this.getAdapterOwner();
    if (!root || file.vault !== this || this.getFileByPath(path) !== file) {
      throw new Error("The file is not in the selected vault.");
    }
    const current = await this.readDocument(path);
    if (root !== this.rootPath || owner !== this.getAdapterOwner() || file.path !== path || this.getFileByPath(path) !== file) {
      throw new Error("The file or selected vault changed before saving. Nothing was written.");
    }
    await this.writeDocument(path, content, current.version, false, void 0, options);
  }
};
export {
  BaseDocument,
  BaseNoteCreationReview,
  Vault,
  baseCreationFolder,
  baseNoteContext,
  inferBaseNoteDefaults,
  newLinkedNotePath,
  parseMarkdown,
  queryBase
};
