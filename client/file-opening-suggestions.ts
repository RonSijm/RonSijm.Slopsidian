import type { App } from "./app";
import { AbstractInputSuggest, type SearchResult } from "./suggestions";
import { TFile, type TAbstractFile } from "./vault";

type Prepared = { query: string; tokens: string[]; fuzzy: string[] };
export type OpeningFileChoice = { file: TFile; path: string; text: string; match: SearchResult };
const punctuation = /[\u2000-\u206F\u2E00-\u2E7F\\'!"#$%&()*+,\-.\/:;<=>?@\[\]^_`{|}~]/;
const whitespace = /\s/;
const ideograph = /[\u0F00-\u0FFF\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f]/;

function prepare(query: string): Prepared {
  const lower = query.toLowerCase(), tokens: string[] = [];
  let start = 0;
  for (let index = 0; index < lower.length; index++) {
    const point = lower.charAt(index);
    if (whitespace.test(point)) { if (start !== index) { tokens.push(lower.substring(start, index)); } start = index + 1; }
    else if (punctuation.test(point) || ideograph.test(point)) {
      if (start !== index) { tokens.push(lower.substring(start, index)); }
      tokens.push(point); start = index + 1;
    }
  }
  if (start !== lower.length) { tokens.push(lower.substring(start)); }
  return { query, tokens, fuzzy: lower.split("").filter(point => point !== " ") };
}

function matchTokens(tokens: string[], query: string, text: string, fuzzy: boolean): SearchResult | null {
  if (!tokens.length) { return null; }
  const lower = text.toLowerCase(), matches: [number, number][] = [];
  let penalties = 0, after = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index], found = lower.indexOf(token, after);
    if (found < 0) { return null; }
    const point = text.charAt(found);
    if (found > 0 && !punctuation.test(point) && !ideograph.test(point)) {
      const previous = text.charAt(found - 1);
      if (point.toLowerCase() !== point && previous.toLowerCase() !== previous || point.toUpperCase() !== point && !punctuation.test(previous) && !whitespace.test(previous) && !ideograph.test(previous)) {
        if (fuzzy) { if (found !== after) { after += token.length; index--; continue; } }
        else { penalties++; }
      }
    }
    const last = matches.at(-1);
    if (!last || last[1] < found) { matches.push([found, found + token.length]); }
    else { last[1] = found + token.length; }
    after = found + token.length;
  }
  if (!matches.length) { return { matches, score: 0 }; }
  const start = matches[0][0];
  const score = -Math.max(0, matches.length - 1) - penalties / 10 - (matches.at(-1)![1] - start + 1 - query.length) / 100 - start / 1000 - lower.length / 10000;
  return { matches, score };
}

export function openingFileMatch(query: string, text: string): SearchResult | null {
  const prepared = prepare(query);
  return query === "" ? { score: 0, matches: [] } : matchTokens(prepared.tokens, query, text, false) ?? matchTokens(prepared.fuzzy, query, text, true);
}

export function openingFileText(file: Pick<TFile, "path" | "extension">): string {
  return file.extension === "md" ? file.path.slice(0, -3) : file.path;
}

/** Native file-input admission is bounded before stable score sorting. */
export function openingFileChoices(files: readonly TAbstractFile[], query: string): OpeningFileChoice[] {
  const choices: OpeningFileChoice[] = [];
  for (const file of files) {
    if (!(file instanceof TFile)) { continue; }
    const match = openingFileMatch(query, file.path);
    if (!match) { continue; }
    choices.push({ file, path: file.path, text: openingFileText(file), match });
    if (choices.length === 100) { break; }
  }
  return choices.sort((left, right) => right.match.score - left.match.score);
}

export class OpeningFileSuggest extends AbstractInputSuggest<OpeningFileChoice> {
  private retired = false;
  constructor(app: App, private readonly input: HTMLInputElement, private readonly owned: () => boolean) { super(app, input); }
  override getValue(): string { return this.input.value; }
  override setValue(value: string): void { this.input.value = value; }
  protected override isCurrent(): boolean { return !this.retired && this.owned() && super.isCurrent(); }
  override open(): void { if (this.retired || !this.owned()) { this.close(); return; } super.open(); }
  protected getSuggestions(query: string): OpeningFileChoice[] { return openingFileChoices(this.app.vault.getAllLoadedFiles(), query); }
  renderSuggestion(choice: OpeningFileChoice, element: HTMLElement): void {
    element.classList.add("mod-nowrap");
    element.dataset.openingFilePath = choice.path;
    // Keep highlighted fragments in one inline title: the shared row is flex
    // with an icon/content gap, which must not separate pieces of a filename.
    const title = element.ownerDocument.createElement("span"); title.className = "suggestion-title"; element.append(title);
    const text = choice.text;
    let after = 0;
    for (const [from, to] of choice.match.matches) {
      if (from >= text.length) { break; }
      title.append(element.ownerDocument.createTextNode(text.slice(after, from)));
      const marked = element.ownerDocument.createElement("span"); marked.className = "suggestion-highlight"; marked.textContent = text.slice(from, to); title.append(marked); after = to;
    }
    title.append(element.ownerDocument.createTextNode(text.slice(after)));
  }
  override selectSuggestion(choice: OpeningFileChoice): void {
    if (!this.isCurrent() || choice.file.path !== choice.path || this.app.vault.getFileByPath(choice.path) !== choice.file || !this.getSuggestions(this.getValue()).some(current => current.file === choice.file && current.path === choice.path)) { this.close(); return; }
    this.setValue(choice.text);
    this.input.dispatchEvent(new Event("input", { bubbles: true }));
    this.input.dispatchEvent(new Event("change", { bubbles: true }));
    this.close();
  }
  dispose(): void { this.retired = true; this.close(); }
}
