// client/bases-expression.ts
import moment2 from "moment";

// client/bounded-regexp.ts
var values = /* @__PURE__ */ new WeakMap();
var isBaseRegExp = (value) => value !== null && typeof value === "object" && values.has(value);
var escape = (text2) => text2.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
function parseBaseDuration(text2, now) {
  const iso = /P(?:([.,\d]+)Y)?(?:([.,\d]+)M)?(?:([.,\d]+)W)?(?:([.,\d]+)D)?T(?:([.,\d]+)H)?(?:([.,\d]+)M)?(?:([.,\d]+)S)?/.exec(text2);
  if (iso) {
    const part = (index2) => iso[index2] === void 0 ? 0 : finite(parseInt(iso[index2]));
    return createBaseDuration([part(1), part(2), finite(7 * part(3) + part(4)), part(5), part(6), part(7), 0], now);
  }
  const short = /^(-?\d+) ?([dhmswMy]|(?:second|minute|hour|day|week|month|year)[s]?)$/.exec(text2);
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
function finite2(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || Number.isInteger(value) && !Number.isSafeInteger(value)) {
    throw new Error("Expected a finite, safely representable number.");
  }
  return value;
}
function string(value) {
  if (typeof value !== "string") {
    throw new Error("Expected a string.");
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
function parseBaseExpressionSource(source) {
  const ranges = /* @__PURE__ */ new WeakMap();
  return { expression: parseBaseExpression(source, void 0, ranges), ranges };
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
function comparisonLink(text2) {
  if (!text2.startsWith("[[") || !text2.endsWith("]]")) return null;
  const body = text2.slice(2, -2), at = body.lastIndexOf("|"), path = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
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
      const ar = state.resolve?.(a2), br = state.resolve?.(b2), same = ar && br ? ar === br : a2.path === b2.path;
      if (same || isBaseLink(left) && isBaseLink(right)) return same;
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
    const parsed = parsedNativeDate(value);
    if (!parsed) throw new Error("Invalid date: " + value);
    return parsed;
  }
  member(object, key, computed = false) {
    if (object == null || key == null) {
      return null;
    }
    if (computed && (Array.isArray(object) || baseStringData(object) !== null)) {
      if (typeof key !== "number") {
        throw new Error("A list or string index must be a number.");
      }
      finite2(key);
      return Array.isArray(object) ? readBaseCollection(object, key < 0 ? object.length + key : key) : this.callString(object).charAt(key);
    }
    if (computed && typeof key !== "string") {
      throw new Error("An object property key must be a string.");
    }
    if (typeof key !== "string" && typeof key !== "number") {
      throw new Error("A property key must be a string or number.");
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
      throw new Error("Unknown file property: " + name);
    }
    if (isBaseDate(object)) {
      const date = moment2(object.milliseconds);
      const fields = { year: date.year(), month: date.month() + 1, day: date.date(), hour: date.hour(), minute: date.minute(), second: date.second(), millisecond: date.millisecond(), timestamp: date.valueOf() };
      if (Object.hasOwn(fields, name.toLowerCase())) {
        return fields[name.toLowerCase()];
      }
      throw new Error("Unknown date property: " + name);
    }
    if (isBaseDuration(object)) {
      const field = name.toLowerCase();
      if (["years", "months", "weeks", "days", "hours", "minutes", "seconds", "milliseconds"].includes(field)) return baseDurationUnit(object, field, this.now);
      throw new Error("Unknown duration property: " + name);
    }
    if ((Array.isArray(object) || baseStringData(object) !== null) && name.toLowerCase() === "length") {
      return Array.isArray(object) ? object.length : this.callString(object).length;
    }
    if (isRecordValue(object)) {
      return readBaseCollection(object, insensitiveKey(object, name));
    }
    throw new Error("Unknown value property: " + name);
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
        if (ast.name.toLowerCase() === "file") {
          return fileValue(this.file);
        }
        if (ast.name.toLowerCase() === "note") {
          return this.note(this.file);
        }
        if (ast.name.toLowerCase() === "this") {
          return this.hasContext ? fileValue(this.context, true) : null;
        }
        if (ast.name.toLowerCase() === "formula") {
          return this.namespace;
        }
        return this.noteProperty(this.file, ast.name);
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
            if (!["+", "-"].includes(ast.op)) throw new Error("Invalid date operator.");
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
            throw new Error("if() needs two or three arguments.");
          }
          return baseTruthy(run(ast.args[0])) ? run(ast.args[1]) : ast.args[2] ? run(ast.args[2]) : null;
        }
        if (ast.callee.type === "member") {
          const value = run(ast.callee.object), name = string(run(ast.callee.key));
          if (name === "if") {
            if (ast.args.length < 1 || ast.args.length > 2) throw new Error("if() needs one or two arguments after its condition.");
            return baseTruthy(value) ? run(ast.args[0]) : ast.args[1] ? run(ast.args[1]) : null;
          }
          if ((Array.isArray(value) || isRecordValue(value)) && ["filter", "map", "reduce"].includes(name) && (Array.isArray(value) || name !== "reduce")) {
            if (ast.args.length !== (name === "reduce" ? 2 : 1)) {
              throw new Error(name + "() has an invalid argument count.");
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
            throw new Error("Unsupported method or value type: " + name + "().");
          }
          const args = this.arguments(signature, ast.args, run);
          return args === null ? null : this.method(value, signature.name, args);
        }
        if (ast.callee.type === "name") {
          const signature = baseGlobalSignature(ast.callee.name);
          if (!signature) {
            throw new Error("Unsupported function: " + ast.callee.name + "().");
          }
          const args = this.arguments(signature, ast.args, run);
          return args === null ? null : this.global(signature.name, args);
        }
        throw new Error("Only supported Bases functions can be called.");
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
        throw new Error(signature.name + "() has too many arguments.");
      }
      const type = this.callType(value);
      if (value == null && parameter.optional) {
        result.push(null);
      } else if (parameter.types.includes("Any") && (value != null || parameter.nullable !== false) || parameter.types.includes(type) || type === "ThisFile" && parameter.types.includes("File") || ["Link", "URL", "Tag", "Image", "HTML"].includes(type) && parameter.types.includes("String")) {
        result.push(value);
      } else if (value == null) {
        return null;
      } else {
        throw new Error(signature.name + "() expected " + parameter.types.join(" or ") + ".");
      }
      index++;
    }
    if (parameters.slice(index).some((parameter) => !parameter.optional && !parameter.variadic)) {
      throw new Error(signature.name + "() has too few arguments.");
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
        return finite2(parseFloat(this.callString(first)));
      }
      if (typeof first !== "number" && typeof first !== "boolean") {
        throw new Error("number() needs a numeric value.");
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
        const body = source.slice(2, -2), at = body.lastIndexOf("|"), target = at < 0 ? body : body.slice(0, at), alias = at < 0 ? null : body.slice(at + 1);
        return linkValue(target, alias ?? target.replace(/\.md$/i, ""), alias);
      }
      return linkValue(source, args[1] == null ? source.replace(/\.md$/i, "") : scalarText(args[1]), args[1]);
    }
    throw new Error("Unsupported function or argument count: " + name + "().");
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
        const target = isFileValue(first) ? first.file : this.resolveLink(isBaseLink(first) ? first : linkValue(this.callString(first), "", null));
        const raw = isFileValue(first) ? first.file.path : this.callString(first), refs = file.references ?? file.links.map((link) => ({ link }));
        this.spend(refs.length);
        return refs.some((ref) => target ? this.resolveLink(linkValue(ref.link, "", null, file.path)) === target : ref.link === raw);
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
      const text2 = this.callString(value);
      if (["lower", "trim"].includes(name) && !args.length) {
        return name === "lower" ? text2.toLowerCase() : text2.trim();
      }
      if (name === "title" && !args.length) {
        return string(text2.split(" ").map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" "));
      }
      if (name === "reverse" && !args.length) {
        return text2.split("").reverse().join("");
      }
      if (name === "repeat" && args.length === 1) {
        const count = Math.trunc(finite2(first));
        if (text2.length * Math.max(0, count) > 65536) {
          throw new Error("A formula string exceeds 65,536 characters.");
        }
        return string(text2.repeat(count));
      }
      if (["startsWith", "endsWith", "contains"].includes(name) && args.length === 1) {
        const query = this.callString(first);
        return name === "contains" ? query !== "" && text2.toLowerCase().includes(query.toLowerCase()) : name === "startsWith" ? text2.startsWith(query) : text2.endsWith(query);
      }
      if (name === "split" && args.length >= 1 && args.length <= 2) {
        const result = text2.split(this.callString(first), args[1] == null ? void 0 : finite2(args[1]));
        this.list(result);
        return result;
      }
      if (name === "replace" && args.length === 2) {
        return isBaseRegExp(first) ? string(baseRegExpReplace(first, text2, this.callString(args[1]), (amount) => this.spend(amount))) : this.callString(first) === "" ? value : string(text2.split(this.callString(first)).join(this.callString(args[1])));
      }
      if (name === "slice" && args.length >= 1 && args.length <= 2) {
        return text2.slice(finite2(first), args[1] == null ? void 0 : finite2(args[1]));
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
    throw new Error("Unsupported method or value type: " + name + "().");
  }
};

// client/bases-reference-rewrite.ts
import { isAlias, isMap as isMap2, isScalar as isScalar2, isSeq, parseDocument as parseDocument2 } from "yaml";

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
  const children2 = object[operator];
  if (!Array.isArray(children2) || children2.length > 128) {
    throw new Error("Filter groups need at most 128 conditions.");
  }
  return { operator, children: children2.map((value2) => {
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

// client/bases-reference-rewrite.ts
var q = (value) => JSON.stringify(value).replace(/[\u0085\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
var reserved = /* @__PURE__ */ new Set(["file", "note", "this", "formula", "values"]);
var fold = (value) => value.toLowerCase();
var identifier = (value) => {
  try {
    const ast = parseBaseExpression(value);
    return ast.type === "name" && ast.name === value;
  } catch {
    return false;
  }
};
var literal = (value) => value.type === "literal" && typeof value.value === "string" ? value.value : null;
var named = (value, name) => value.type === "name" && fold(value.name) === name;
function member(value, name) {
  return value.type === "member" && fold(literal(value.key) ?? "") === name;
}
function formulaObject(value) {
  return named(value, "formula") || member(value, "formula") && value.type === "member" && named(value.object, "this");
}
function fileObject(value) {
  return named(value, "file") || member(value, "file") && value.type === "member" && named(value.object, "this") || value.type === "call" && (named(value.callee, "file") || member(value.callee, "asfile"));
}
function propertyObject(value) {
  return named(value, "note") || named(value, "this") || value.type === "member" && (member(value, "properties") && fileObject(value.object) || member(value, "note") && (fileObject(value.object) || named(value.object, "this")));
}
function children(value) {
  switch (value.type) {
    case "member":
      return [value.object, value.key];
    case "call":
      return [value.callee, ...value.args];
    case "binary":
      return [value.left, value.right];
    case "unary":
      return [value.operand];
    case "list":
      return value.items;
    default:
      return [];
  }
}
function apply(source, edits) {
  let end = source.length, result = source;
  for (const edit of [...edits].sort((a, b) => b.from - a.from)) {
    if (!Number.isSafeInteger(edit.from) || edit.from < 0 || edit.to < edit.from || edit.to > end) throw new Error("Reference edits overlap or have no proved source span.");
    result = result.slice(0, edit.from) + edit.insert + result.slice(edit.to);
    end = edit.from;
  }
  return result;
}
function constant(value) {
  const text2 = literal(value);
  if (text2 !== null) return text2;
  if (value.type === "binary" && value.op === "+") {
    const left = constant(value.left), right = constant(value.right);
    if (left !== null && right !== null) return left + right;
  }
  return null;
}
function mappedKey(source, from, to) {
  return "[" + source + '].map(if(value.isType("String") && value.lower() == ' + q(fold(from)) + ", " + q(to) + ", value))[0]";
}
function checked(change) {
  if (change.kind === "files") {
    if (change.files.length > 1e4 || change.moves.size > 256) throw new Error("Reference planning supports 10,000 catalog files and 256 moved files.");
    return;
  }
  for (const name of [change.from, change.to]) {
    if (typeof name !== "string" || !name.trim() || name.trim() !== name || /[\x00-\x1f\x7f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u.test(name)) throw new Error("Choose complete, unambiguous Unicode reference names.");
    baseProperty((change.kind === "formula" ? "formula." : "note.") + name);
  }
  if (change.from === change.to) throw new Error("Choose a different reference name.");
}
function rewriteBaseExpressionReferences(source, change, definitions = /* @__PURE__ */ new Map()) {
  checked(change);
  const { expression, ranges } = parseBaseExpressionSource(source), edits = [];
  let dynamic = 0, work = 0;
  const span = (node) => {
    const range = ranges.get(node);
    if (!range) throw new Error("This expression reference has no proved source span.");
    return range;
  };
  const edit = (node, insert) => {
    const range = span(node);
    if (source.slice(range.from, range.to) !== insert) edits.push({ ...range, insert });
  };
  const changeKey = (node) => {
    if (change.kind === "property" && named(node.object, "this") && ["file", "note", "formula", "this"].includes(fold(change.from))) return;
    const key = literal(node.key);
    if (key !== null) {
      if (change.kind !== "files" && fold(key) === fold(change.from)) {
        if (node.computed) edit(node.key, q(change.to));
        else if (identifier(change.to)) edit(node.key, change.to);
        else {
          const object = span(node.object), keyRange = span(node.key);
          edits.push({ from: object.to, to: keyRange.to, insert: "[" + q(change.to) + "]" });
        }
      }
    } else if (change.kind !== "files") {
      const key2 = source.slice(span(node.key).from, span(node.key).to), rewritten = rewriteBaseExpressionReferences(key2, change, definitions);
      edit(node.key, mappedKey(rewritten.source, change.from, change.to));
      dynamic += rewritten.dynamic + 1;
    }
  };
  const before = change.kind === "files" ? createBaseLinkResolver(change.files) : null;
  const possibleStrings = (node, visiting = /* @__PURE__ */ new Set()) => {
    if (++work > 25e4) throw new Error("Reference traversal exceeds its supported work limit.");
    const text2 = constant(node);
    if (text2 !== null) return [text2];
    if (node.type === "literal" && node.value === null) return [null];
    if (node.type === "call" && named(node.callee, "if") && node.args.length >= 2) {
      const yes = possibleStrings(node.args[1], visiting), no = node.args[2] ? possibleStrings(node.args[2], visiting) : [null];
      return yes && no ? [.../* @__PURE__ */ new Set([...yes, ...no])] : null;
    }
    if (node.type === "member" && formulaObject(node.object)) {
      const key = literal(node.key), entry = key === null ? void 0 : [...definitions].find(([name]) => fold(name) === fold(key));
      if (!entry || visiting.has(entry[0]) || visiting.size >= 128) return null;
      const nested = new Set(visiting);
      nested.add(entry[0]);
      return possibleStrings(parseBaseExpression(entry[1]), nested);
    }
    return null;
  };
  const propertyIsRenamed = (object) => {
    if (change.kind !== "property" || !change.unrenamedFiles?.length || object.type !== "member" || !fileObject(object.object)) return true;
    const file = object.object;
    if (named(file, "file") || file.type === "member" && named(file.object, "this")) return true;
    const alternatives = file.type === "call" && named(file.callee, "file") && file.args[0] ? possibleStrings(file.args[0]) : null;
    if (!alternatives || !change.files) throw new Error("A computed file-property reference may target an excluded note whose property is not renamed. Make its file alternatives explicit in Source first.");
    const resolver = createBaseLinkResolver(change.files), skipped = new Set(change.unrenamedFiles), outcomes = /* @__PURE__ */ new Set();
    for (const text2 of alternatives) if (text2 !== null) {
      const target = resolver(baseLinkpath(text2), "")[0];
      if (target) outcomes.add(!skipped.has(target.path));
    }
    if (outcomes.size > 1) throw new Error("This file-property reference mixes renamed and excluded notes. Review the property migration explicitly in Source.");
    return outcomes.has(true);
  };
  const mapPath = (text2, mode) => {
    if (change.kind !== "files") return text2;
    let path = text2, prefix = "", suffix = "";
    if (mode === "link" && text2.startsWith("[[") && text2.endsWith("]]")) {
      prefix = "[[";
      path = text2.slice(2, -2);
      const pipe = path.lastIndexOf("|");
      if (pipe >= 0) {
        suffix = path.slice(pipe) + "]]";
        path = path.slice(0, pipe);
      } else suffix = "]]";
    }
    const subpath = mode === "image" ? "" : path.slice(baseLinkpath(path).length), lookup = mode === "image" ? path : baseLinkpath(path);
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(lookup)) return text2;
    const candidates = before(lookup, ""), target = candidates[0], moved = target && change.moves.get(target.path);
    if (!moved) return text2;
    if (candidates.length > 1) throw new Error("The file reference \u201C" + text2 + "\u201D has multiple native destinations. Review its intended target explicitly.");
    if (mode === "hasLink") {
      for (const file of change.files) {
        if (++work > 25e4) throw new Error("The reference proof exceeds its catalog budget.");
        const resolved = before(lookup, file.path)[0];
        if (resolved && resolved !== target) throw new Error("This hasLink spelling depends on the row's folder: " + text2 + ". Use an explicit vault path before moving it.");
      }
    }
    return prefix + moved + subpath + suffix;
  };
  const pathArgument = (node, mode) => {
    const text2 = constant(node);
    if (text2 !== null) {
      const next = mapPath(text2, mode);
      if (text2 !== next) edit(node, q(next));
      return;
    }
    if (node.type === "call" && named(node.callee, "if") && node.args.length >= 2) {
      visit2(node.args[0], node);
      pathArgument(node.args[1], mode);
      if (node.args[2]) pathArgument(node.args[2], mode);
      return;
    }
    if (node.type === "literal" && node.value === null) return;
    const alternatives = possibleStrings(node);
    if (alternatives) {
      const mappings = alternatives.filter((text3) => text3 !== null).map((text3) => [text3, mapPath(text3, mode)]).filter(([from, to]) => from !== to);
      if (mappings.length) {
        let mapped = "value";
        for (const [from, to] of mappings.reverse()) mapped = "if(value == " + q(from) + ", " + q(to) + ", " + mapped + ")";
        edit(node, "[" + source.slice(span(node).from, span(node).to) + "].map(" + mapped + ")[0]");
        dynamic++;
      }
      return;
    }
    throw new Error("Dynamic " + mode + " reference cannot prove which moved path it uses. Keep the operation without link updates or first make its path alternatives explicit in Source.");
  };
  const visit2 = (node, parent, lazy = /* @__PURE__ */ new Set()) => {
    if (++work > 25e4) throw new Error("Reference traversal exceeds its supported work limit.");
    if (change.kind !== "files") {
      if (node.type === "member" && (change.kind === "formula" ? formulaObject(node.object) : propertyObject(node.object))) {
        if (propertyIsRenamed(node.object)) changeKey(node);
        visit2(node.object, node, lazy);
        return;
      }
      if (change.kind === "property" && node.type === "name" && fold(node.name) === fold(change.from) && !reserved.has(fold(node.name)) && !lazy.has(node.name) && !(parent?.type === "call" && parent.callee === node)) {
        edit(node, identifier(change.to) && !reserved.has(fold(change.to)) ? change.to : "note[" + q(change.to) + "]");
        return;
      }
    } else if (node.type === "binary" && ["==", "!="].includes(node.op)) {
      for (const [field, value] of [[node.left, node.right], [node.right, node.left]]) if (field.type === "member" && fileObject(field.object) && literal(value) !== null) {
        const key = fold(literal(field.key) ?? ""), input = literal(value), outputs = /* @__PURE__ */ new Set();
        const part = (path) => {
          const name = path.split("/").at(-1), dot = name.lastIndexOf("."), ext = dot > 0 ? name.slice(dot + 1) : "";
          return key === "path" ? path : key === "folder" ? path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "/" : key === "fullname" ? name : key === "name" && ext !== "md" ? name : dot > 0 ? name.slice(0, dot) : name;
        };
        if (["path", "name", "basename", "fullname", "folder"].includes(key)) {
          for (const file of change.files) if (part(file.path) === input) outputs.add(part(change.moves.get(file.path) ?? file.path));
          if (outputs.size > 1) throw new Error("This file-field comparison names multiple targets with different rename outcomes: " + input);
          const output = [...outputs][0];
          if (output !== void 0 && output !== input) edit(value, q(output));
        }
      }
    } else if (node.type === "call") {
      if (node.callee.type === "name" && ["file", "link", "image"].includes(fold(node.callee.name)) && node.args[0]) {
        const argument = node.args[0];
        if (fileObject(argument) || argument.type === "call" && named(argument.callee, "link")) visit2(argument, node, lazy);
        else pathArgument(argument, fold(node.callee.name));
        for (const arg of node.args.slice(1)) visit2(arg, node, lazy);
        return;
      }
      if (node.callee.type === "member" && fold(literal(node.callee.key) ?? "") === "haslink" && node.args[0]) {
        pathArgument(node.args[0], "hasLink");
        visit2(node.callee.object, node.callee, lazy);
        return;
      }
      if (change.folder && node.callee.type === "member" && fold(literal(node.callee.key) ?? "") === "infolder" && literal(node.args[0]) !== null) {
        const value = literal(node.args[0]), { from, to } = change.folder;
        if (value === from || value.startsWith(from + "/")) edit(node.args[0], q(to + value.slice(from.length)));
        return;
      }
    }
    if (node.type === "call" && node.callee.type === "member" && ["map", "filter", "reduce"].includes(fold(literal(node.callee.key) ?? ""))) {
      visit2(node.callee.object, node.callee, lazy);
      const inner = /* @__PURE__ */ new Set([...lazy, "value", "index", "key", ...fold(literal(node.callee.key) ?? "") === "reduce" ? ["acc"] : []]);
      node.args.forEach((arg, index) => visit2(arg, node, index === 0 ? inner : lazy));
      return;
    }
    for (const child of children(node)) visit2(child, node, lazy);
  };
  visit2(expression);
  const result = apply(source, edits);
  parseBaseExpression(result);
  return { source: result, edits, dynamic };
}
function sameData(a, b) {
  const pending = [[a, b]], seen = /* @__PURE__ */ new WeakMap();
  let work = 0;
  while (pending.length) {
    if (++work > 25e4) return false;
    const [left, right] = pending.pop();
    if (Object.is(left, right)) continue;
    if (!left || !right || typeof left !== "object" || typeof right !== "object" || Array.isArray(left) !== Array.isArray(right)) return false;
    const prior = seen.get(left);
    if (prior?.has(right)) continue;
    if (prior) prior.add(right);
    else seen.set(left, new WeakSet([right]));
    const keys = Object.keys(left);
    if (keys.length !== Object.keys(right).length) return false;
    for (const key of keys) {
      if (!Object.hasOwn(right, key)) return false;
      pending.push([Reflect.get(left, key), Reflect.get(right, key)]);
    }
  }
  return true;
}
function safePlainScalar(value) {
  if (/[\r\n]/.test(value)) return false;
  const parsed = parseDocument2("value: " + value + "\n", { uniqueKeys: true });
  if (parsed.errors.length || parsed.warnings.length || !isMap2(parsed.contents) || parsed.contents.items.length !== 1 || parsed.get("value") !== value) return false;
  const flow = parseDocument2("value: [" + value + "]\n", { uniqueKeys: true }), sequence = flow.get("value", true);
  return !flow.errors.length && !flow.warnings.length && isSeq(sequence) && sequence.items.length === 1 && isScalar2(sequence.items[0]) && sequence.items[0].value === value;
}
function scalarSpans(body, node) {
  if (!node.range || !node.srcToken || node.anchor || node.tag || typeof node.value !== "string") throw new Error("This reference scalar has an alias/anchor/tag or no proved source span.");
  const raw = body.slice(node.range[0], node.range[1]), starts = [], ends = [];
  let decoded = "", encode = (value) => value;
  const add = (value, from, to) => {
    decoded += value;
    for (let i = 0; i < value.length; i++) {
      starts.push(from);
      ends.push(to);
    }
  };
  if (raw.startsWith('"') && !/[\r\n]/.test(raw)) {
    encode = (value) => q(value).slice(1, -1);
    for (let at = 1; at < raw.length - 1; ) {
      const from = at;
      if (raw[at] !== "\\") {
        add(raw[at], at, ++at);
        continue;
      }
      const match = /^\\(?:U[\da-fA-F]{8}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|.)/u.exec(raw.slice(at));
      if (!match) throw new Error("Unsupported YAML escape in a reference scalar.");
      at += match[0].length;
      const value = parseDocument2('v: "' + match[0] + '"').get("v");
      if (typeof value !== "string") throw new Error("Unsupported YAML escape.");
      add(value, from, at);
    }
  } else if (raw.startsWith("'") && !/[\r\n]/.test(raw)) {
    encode = (value) => value.replaceAll("'", "''");
    for (let at = 1; at < raw.length - 1; ) {
      const from = at, character = raw[at++];
      if (character === "'" && raw[at] === "'") at++;
      add(character, from, at);
    }
  } else {
    const token = node.srcToken, source = token.type === "block-scalar" ? token.source : raw, offset = token.type === "block-scalar" ? raw.length - source.length : 0;
    const actual = [...source.matchAll(/\S/gu)], expected = [...node.value.matchAll(/\S/gu)];
    if (actual.map((x) => x[0]).join("") !== expected.map((x) => x[0]).join("")) throw new Error("This folded/quoted reference cannot be mapped to exact source characters.");
    decoded = node.value;
    for (const [index, item] of expected.entries()) {
      for (let unit = 0; unit < item[0].length; unit++) {
        starts[item.index + unit] = offset + actual[index].index + unit;
        ends[item.index + unit] = offset + actual[index].index + unit + 1;
      }
    }
  }
  if (decoded !== node.value) throw new Error("The reference scalar's decoded source does not match its parser value.");
  return { encode, map(from, to) {
    if (from >= to || starts[from] === void 0 || ends[to - 1] === void 0) throw new Error("Reference token boundaries are ambiguous in this YAML scalar.");
    return { from: node.range[0] + starts[from], to: node.range[0] + ends[to - 1] };
  } };
}
function cycleCheck(data, renamed) {
  const definitions = data.formulas, visiting = /* @__PURE__ */ new Set(), done = /* @__PURE__ */ new Set(), resolve = (key) => Object.keys(definitions).find((name) => fold(name) === fold(key));
  function visit2(name) {
    if (visiting.has(name)) throw new Error("Renaming would retain or introduce a formula dependency cycle involving \u201C" + name + "\u201D.");
    if (done.has(name)) return;
    const value = definitions[name];
    if (typeof value !== "string") throw new Error("A referenced formula has an invalid definition: " + name);
    visiting.add(name);
    const ast = parseBaseExpression(value);
    const walk = (node) => {
      if (node.type === "member" && formulaObject(node.object)) {
        const key = literal(node.key);
        if (key !== null) {
          const target = resolve(key);
          if (!target) throw new Error("A referenced formula is missing: " + key);
          visit2(target);
        }
      }
      children(node).forEach(walk);
    };
    walk(ast);
    visiting.delete(name);
    done.add(name);
  }
  visit2(renamed);
}
function planBaseReferenceRewrite(source, selected, change) {
  checked(change);
  const model = new BaseDocument(source), bom = source.startsWith("\uFEFF") ? 1 : 0, body = source.slice(bom), doc = parseDocument2(body, { uniqueKeys: true, keepSourceTokens: true, intAsBigInt: true });
  if (doc.errors.length || doc.warnings.length || !isMap2(doc.contents)) throw new Error("Repair the base YAML before rewriting references.");
  if (!model.views.some((view) => view.name === selected)) throw new Error("Choose the current saved view before rewriting references.");
  const expected = structuredClone(doc.toJS({ maxAliasCount: 32 })), edits = [], changes = [], warnings = [], known = /* @__PURE__ */ new WeakSet();
  let work = 0;
  const definitions = doc.get("formulas", true), expressionDefinitions = /* @__PURE__ */ new Map();
  if (isMap2(definitions)) {
    for (const pair of definitions.items) if (isScalar2(pair.key) && typeof pair.key.value === "string" && isScalar2(pair.value) && typeof pair.value.value === "string") expressionDefinitions.set(pair.key.value, pair.value.value);
  }
  const valueAt = (path) => path.reduce((object, key) => Reflect.get(object, key), expected);
  const set = (path, value) => {
    const object = valueAt(path.slice(0, -1));
    Reflect.set(object, path.at(-1), value);
  };
  const scalar = (node, path, expression = false) => {
    if (!isScalar2(node) || typeof node.value !== "string") {
      if (expression && node != null) throw new Error("This expression is not an ordinary string: " + path.join(" / ") + ". Repair its definition in Source before rewriting references.");
      return;
    }
    known.add(node);
    let next2 = node.value, tokenEdits = [];
    if (expression) {
      const result = rewriteBaseExpressionReferences(node.value, change, expressionDefinitions);
      next2 = result.source;
      tokenEdits = result.edits;
      if (result.dynamic) warnings.push("Preserve " + result.dynamic + " computed reference(s) with a single-evaluation mapping in " + path.join(" / ") + ".");
    } else if (change.kind !== "files") {
      const property = baseProperty(node.value);
      if (property.kind === (change.kind === "formula" ? "formula" : "note") && fold(property.name) === fold(change.from)) {
        next2 = (change.kind === "formula" ? "formula." : node.value.startsWith("note.") ? "note." : "") + change.to;
        tokenEdits = [{ from: 0, to: node.value.length, insert: next2 }];
      }
    }
    if (next2 === node.value) return;
    const raw = node.range ? body.slice(node.range[0], node.range[1]) : "", mapping = scalarSpans(body, node);
    if (!/^["'|>]/.test(raw) && !/[\r\n]/.test(raw) && !safePlainScalar(next2)) edits.push({ from: node.range[0], to: node.range[1], insert: q(next2) });
    else for (const token of tokenEdits) edits.push({ ...mapping.map(token.from, token.to), insert: mapping.encode(token.insert) });
    set(path, next2);
    changes.push(path.join(" / ") + ": " + q(node.value) + " \u2192 " + q(next2));
  };
  const renameMapKey = (owner, path, from, to) => {
    const pair = owner.items.find((item) => isScalar2(item.key) && item.key.value === from);
    if (!pair || !isScalar2(pair.key)) throw new Error("The reference map key changed.");
    known.add(pair.key);
    const current = valueAt(path);
    if (Object.keys(current).some((key) => key !== from && fold(key) === fold(to))) throw new Error("The renamed property/formula already has a configuration at \u201C" + to + "\u201D.");
    const mapping = scalarSpans(body, pair.key), raw = body.slice(pair.key.range[0], pair.key.range[1]);
    edits.push(!/^["']/.test(raw) && !safePlainScalar(to) ? { from: pair.key.range[0], to: pair.key.range[1], insert: q(to) } : { ...mapping.map(0, from.length), insert: mapping.encode(to) });
    const next2 = Object.fromEntries(Object.entries(current).map(([key, value]) => [key === from ? to : key, value]));
    set(path, next2);
  };
  if (change.kind === "formula") {
    if (!isMap2(definitions)) throw new Error("There are no formula definitions to rename.");
    const keys = definitions.items.map((item) => isScalar2(item.key) ? String(item.key.value) : ""), key = keys.find((key2) => key2 === change.from);
    if (!key || keys.some((key2) => key2 !== change.from && key2.normalize("NFKC").toLowerCase() === change.to.normalize("NFKC").toLowerCase())) throw new Error("Choose an existing formula and a distinct, unambiguous destination name.");
    renameMapKey(definitions, ["formulas"], change.from, change.to);
  }
  const expressionMap = (node, path) => {
    if (node == null || isScalar2(node) && node.value == null) return;
    if (!isMap2(node) || node.anchor || node.tag) throw new Error("Aliased/anchored expression definitions need explicit Source review.");
    for (const pair of node.items) {
      if (!isScalar2(pair.key) || typeof pair.key.value !== "string") throw new Error("Unproved expression key.");
      known.add(pair.key);
      scalar(pair.value, [...path, change.kind === "formula" && path[0] === "formulas" && pair.key.value === change.from ? change.to : pair.key.value], true);
    }
  };
  expressionMap(definitions, ["formulas"]);
  expressionMap(doc.get("summaries", true), ["summaries"]);
  const filters = (node, path) => {
    if (++work > 25e3) throw new Error("The reference traversal exceeds its supported work budget.");
    if (node == null) return;
    if (isScalar2(node)) {
      if (typeof node.value === "string") scalar(node, path, true);
      return;
    }
    if (isSeq(node)) {
      if (node.anchor || node.tag) throw new Error("Anchored filter lists require Source review.");
      node.items.forEach((child, index) => filters(child, [...path, index]));
    } else if (isMap2(node)) {
      if (node.anchor || node.tag) throw new Error("Anchored filters require Source review.");
      for (const pair of node.items) {
        if (!isScalar2(pair.key) || !["and", "or", "not"].includes(String(pair.key.value))) throw new Error("Unknown filter grammar cannot prove its references.");
        known.add(pair.key);
        filters(pair.value, [...path, String(pair.key.value)]);
      }
    } else throw new Error("Aliased filters cannot be safely rewritten.");
  };
  filters(doc.get("filters", true), ["filters"]);
  const propertyMap = (owner, path) => {
    if (!isMap2(owner)) return;
    if (owner.anchor || owner.tag) throw new Error("Anchored property maps require Source review.");
    for (const pair of owner.items) if (isScalar2(pair.key) && typeof pair.key.value === "string") {
      known.add(pair.key);
      if (change.kind === "files") continue;
      const prop = baseProperty(pair.key.value);
      if (prop.kind === (change.kind === "formula" ? "formula" : "note") && fold(prop.name) === fold(change.from)) renameMapKey(owner, path, pair.key.value, (change.kind === "formula" ? "formula." : pair.key.value.startsWith("note.") ? "note." : "") + change.to);
    }
  };
  const properties = doc.get("properties", true);
  propertyMap(properties, ["properties"]);
  if (isMap2(properties)) {
    for (const pair of properties.items) if (isMap2(pair.value)) {
      const displayName = pair.value.get("displayName", true);
      if (isScalar2(displayName)) known.add(displayName);
    }
  }
  const views = doc.get("views", true);
  if (!isSeq(views) || views.anchor || views.tag) throw new Error("Unproved saved views cannot be reference-rewritten.");
  views.items.forEach((view, index) => {
    if (!isMap2(view) || view.anchor || view.tag) throw new Error("Aliased saved views require Source review.");
    const path = ["views", index];
    if (!model.views[index] || !["table", "list", "cards"].includes(model.views[index].type)) throw new Error("An unsupported view may own unknown reference settings.");
    filters(view.get("filters", true), [...path, "filters"]);
    const order = view.get("order", true);
    if (isSeq(order)) order.items.forEach((node, at) => scalar(node, [...path, "order", at]));
    const sort = view.get("sort", true);
    if (isSeq(sort)) sort.items.forEach((node, at) => {
      if (isMap2(node)) scalar(node.get("property", true), [...path, "sort", at, "property"]);
    });
    const group = view.get("groupBy", true);
    if (isMap2(group)) scalar(group.get("property", true), [...path, "groupBy", "property"]);
    scalar(view.get("image", true), [...path, "image"]);
    propertyMap(view.get("summaries", true), [...path, "summaries"]);
    propertyMap(view.get("columnSize", true), [...path, "columnSize"]);
    const groupOrder = view.get("groupOrder", true);
    if (isSeq(groupOrder) && !groupOrder.anchor && !groupOrder.tag) {
      for (const value of groupOrder.items) if (isScalar2(value) && !value.anchor && !value.tag) known.add(value);
    }
  });
  const suspicious = (text2) => {
    if (change.kind !== "files") return new RegExp("\\b" + (change.kind === "formula" ? "formula" : "note|properties") + "\\b", "iu").test(text2) && fold(text2).includes(fold(change.from));
    if ([...change.moves.keys()].some((path) => text2.includes(path))) return true;
    if (/\b(?:file|link|image|hasLink|inFolder)\s*\(/i.test(text2)) {
      try {
        return rewriteBaseExpressionReferences(text2, change, expressionDefinitions).source !== text2;
      } catch {
        return true;
      }
    }
    return false;
  };
  const inspected = /* @__PURE__ */ new WeakMap();
  const inspect = (node, anchored = false, location = "Base") => {
    if (++work > 25e3) throw new Error("The source reference proof exceeds its supported work budget.");
    if (node && typeof node === "object") {
      const previous = inspected.get(node);
      if (previous?.has(anchored)) return;
      if (previous) previous.add(anchored);
      else inspected.set(node, /* @__PURE__ */ new Set([anchored]));
    }
    if (isAlias(node)) {
      const resolved = node.resolve(doc);
      if (resolved) inspect(resolved, true, location + " / alias");
      return;
    }
    if (isScalar2(node)) {
      if (!known.has(node) && typeof node.value === "string" && suspicious(node.value)) throw new Error("An unknown setting mentions the changed reference at " + location + ": " + node.value + ". Review its meaning in Source first.");
      if (anchored && node.range && edits.some((edit) => edit.from >= node.range[0] && edit.to <= node.range[1])) throw new Error("An anchored parent shares the affected reference with another owner at " + location + ".");
    } else if (isMap2(node)) {
      for (const pair of node.items) {
        const key = isScalar2(pair.key) ? String(pair.key.value) : "unknown key";
        inspect(pair.key, anchored || Boolean(node.anchor || node.tag), location + " / " + key);
        inspect(pair.value, anchored || Boolean(node.anchor || node.tag), location + " / " + key);
      }
    } else if (isSeq(node)) node.items.forEach((child, index) => inspect(child, anchored || Boolean(node.anchor || node.tag), location + " / " + index));
  };
  inspect(doc.contents);
  const outputBody = apply(body, edits), output = source.slice(0, bom) + outputBody, after = parseDocument2(outputBody, { uniqueKeys: true, intAsBigInt: true });
  if (after.errors.length || after.warnings.length || !sameData(after.toJS({ maxAliasCount: 32 }), expected)) throw new Error("The exact source splice would alter other YAML/alias data. Review this layout explicitly in Source.");
  const next = new BaseDocument(output);
  if (change.kind === "formula") cycleCheck(expected, change.to);
  const exact = edits.map((edit) => Object.freeze({ ...edit, from: edit.from + bom, to: edit.to + bom })).sort((a, b) => a.from - b.from), first = exact[0]?.from ?? 0, last = Math.max(first, ...exact.map((edit) => edit.to));
  return Object.freeze({ source: output, selected, names: Object.freeze(next.views.map((view) => view.name)), description: "Preserve references with explicit, source-aware Bases refactoring. This is an extension to the supplied original name UI. Review every changed span; note data and unrelated YAML are retained.", edits: Object.freeze(exact), changes: Object.freeze(changes), warnings: Object.freeze(warnings), edit: Object.freeze({ from: first, to: last, insert: output.slice(first, output.length - (source.length - last)) }) });
}
export {
  BaseEvaluator,
  baseValueString,
  parseBaseExpression,
  planBaseReferenceRewrite,
  rewriteBaseExpressionReferences
};
