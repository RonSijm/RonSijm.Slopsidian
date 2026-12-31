export interface NavigationMatch { score: number; matches: [number, number][] }

const punctuation = /[\u2000-\u206f\u2e00-\u2e7f\\'!"#$%&()*+,\-./:;<=>?@[\]^_`{|}~]/;
const separate = /[\u0f00-\u0fff\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/;
const foldable = /[\u00c0-\u036f\u0386-\u03d4\u0401\u0451\u1e00-\u1fff\u212b]/;
const foldedLetter = /[\u0300-\u036f\u0401\u0451]|(?=\p{L})[\p{sc=Latin}\p{sc=Greek}]/u;
const substitutions: Readonly<Record<string, string>> = { ı: "i", Ø: "O", ø: "o", Ł: "L", ł: "l", Đ: "D", đ: "d", Ð: "D", ð: "d", Ħ: "H", ħ: "h", ẞ: "SS", ß: "ss", Æ: "AE", æ: "ae", Œ: "OE", œ: "oe", Þ: "TH", þ: "th" };
const characterFolds = new Map<number, string>();

function foldCharacter(character: string): string {
  const code = character.charCodeAt(0);
  if (code < 192 || code > 8491) { return character; }
  const existing = characterFolds.get(code);
  if (existing !== undefined) { return existing; }
  const decomposed = character.normalize("NFD"), plain = decomposed.replace(/[\u0300-\u036f]/g, "");
  const result = substitutions[character] ?? (plain !== decomposed && foldedLetter.test(character) ? substitutions[plain] ?? plain : character);
  characterFolds.set(code, result); return result;
}
function fold(value: string): string {
  if (!foldable.test(value)) { return value; }
  let result = "";
  for (let index = 0; index < value.length; index++) { result += foldCharacter(value[index]); }
  return result;
}
function preparedText(value: string): { original: string; lower: string } {
  if (!foldable.test(value)) { return { original: value, lower: value.toLowerCase() }; }
  if (value.length <= 1000) {
    let lower = "", fast = true;
    for (let index = 0; index < value.length; index++) {
      const character = value[index], code = character.charCodeAt(0), part = foldCharacter(character).toLowerCase();
      if (code > 8491 || code === 931 || !part.charCodeAt(0) || part.length !== 1
        || character.toLowerCase() !== character && character.toUpperCase() !== character) { fast = false; break; }
      lower += part;
    }
    if (fast) { return { original: value, lower }; }
  }
  const original = fold(value); return { original, lower: original.toLowerCase() };
}
function merge(ranges: readonly [number, number][]): [number, number][] {
  const result: [number, number][] = [];
  for (const range of ranges) {
    const previous = result.at(-1);
    if (previous && range[0] <= previous[1]) { previous[1] = Math.max(previous[1], range[1]); }
    else { result.push([...range]); }
  }
  return result;
}
function originalRanges(matches: readonly [number, number][], source: string): [number, number][] {
  const result = matches.map(range => [...range] as [number, number]);
  let from = 0, to = 0, coordinate = 0, previousEnd = -1;
  for (let index = 0; index < source.length; index++) {
    const code = source.charCodeAt(index);
    if (code >= 768 && code <= 879) {
      if (to > 0 && previousEnd === coordinate) { result[to - 1][1] = index + 1; }
    } else {
      if (to === result.length) { break; }
      coordinate += foldCharacter(source[index]).length;
      while (from < result.length && result[from][0] < coordinate) { result[from++][0] = index; }
      while (to < result.length && result[to][1] <= coordinate) { previousEnd = coordinate; result[to++][1] = index + 1; }
    }
  }
  return merge(result);
}

/** Token/boundary scoring retained from the selected 1.15.1 navigation matcher. */
export function prepareNavigationFuzzySearch(query: string): (text: string) => NavigationMatch | null {
  const normalized = fold(query).toLowerCase(), tokens: string[] = [];
  let start = 0;
  for (let index = 0; index < normalized.length; index++) {
    const character = normalized[index];
    if (/\s/.test(character)) { if (start !== index) { tokens.push(normalized.slice(start, index)); } start = index + 1; }
    else if (punctuation.test(character) || separate.test(character)) {
      if (start !== index) { tokens.push(normalized.slice(start, index)); } tokens.push(character); start = index + 1;
    }
  }
  if (start !== normalized.length) { tokens.push(normalized.slice(start)); }
  const fuzzy = normalized.split("").filter(character => character !== " ");
  const accents = query.normalize("NFC").toLowerCase().split(/\s+/).filter(part => fold(part) !== part);
  return text => {
    if (!query) { return { score: 0, matches: [] }; }
    const prepared = preparedText(text);
    const attempt = (parts: readonly string[], contiguous: boolean): NavigationMatch | null => {
      if (!parts.length) { return null; }
      let cursor = 0, boundaryPenalties = 0; const matches: [number, number][] = [];
      for (const part of parts) {
        const index = prepared.lower.indexOf(part, cursor); if (index < 0) { return null; }
        const character = prepared.original.charAt(index), previous = prepared.original.charAt(index - 1);
        if (index > 0 && !punctuation.test(character) && !separate.test(character)
          && (character.toLowerCase() !== character && previous.toLowerCase() !== previous
            || character.toUpperCase() !== character && !punctuation.test(previous) && !/\s/.test(previous) && !separate.test(previous))
          && (!contiguous || index !== cursor)) { boundaryPenalties++; }
        const last = matches.at(-1);
        if (last && last[1] >= index) { last[1] = index + part.length; } else { matches.push([index, index + part.length]); }
        cursor = index + part.length;
      }
      const first = matches[0][0], last = matches.at(-1)![1];
      return { matches, score: -Math.max(0, matches.length - 1) - boundaryPenalties / 10
        - (last - first + 1 - query.length) / 100 - first / 1000 - prepared.lower.length / 10000 };
    };
    const result = attempt(tokens, false) ?? attempt(fuzzy, true); if (!result) { return null; }
    if (prepared.original !== text) { result.matches = originalRanges(result.matches, text); }
    if (accents.length) {
      const selected = result.matches.map(([from, to]) => text.slice(from, to)).join("").normalize("NFC").toLowerCase();
      if (!accents.every(accent => selected.includes(accent))) { result.score -= 0.05; }
    }
    return result;
  };
}
