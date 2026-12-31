import { baseCodeBlocks } from "./base-code-blocks";
import { BaseDocument } from "./bases-model";
import { planBaseReferenceRewrite, type BaseReferenceChange, type BaseReferenceEdit } from "./bases-reference-rewrite";

/** Use the same exact closed top-level fences that the real inline preview
 * accepts. The Markdown text and fence indentation never undergo serialization. */
export function hasBaseReferenceBlocks(source: string): boolean {
  return /(?:^|[\r\n]) {0,3}(?:`{3,}|~{3,})[ \t]*base[ \t]*(?:[\r\n]|$)/i.test(source) && baseCodeBlocks(source).length > 0;
}
export function rewriteBaseMarkdownReferences(source: string, change: BaseReferenceChange): string {
  const blocks = baseCodeBlocks(source); if (blocks.length > 128) throw new Error("Reference updates support up to 128 inline Bases fences per note.");
  const edits: BaseReferenceEdit[] = [], configurations: string[] = [];
  for (const block of blocks) {
    const model = new BaseDocument(block.configuration), plan = planBaseReferenceRewrite(block.configuration, model.views[0].name, change); configurations.push(plan.source);
    if (plan.source === block.configuration) continue;
    const opening = /^( {0,3})(`{3,}|~{3,})[ \t]*base[ \t]*(?:\r\n|\n|\r)/i.exec(block.source);
    if (!opening) throw new Error("The inline Bases fence no longer has a proved opening span.");
    // Lezer includes the closing line's CR in a CRLF document, but not its LF.
    // It is a line ending, not the beginning of a second empty closing line.
    const tail = block.source.replace(/\r$/, ""), start = opening[0].length, lastLine = Math.max(tail.lastIndexOf("\n"), tail.lastIndexOf("\r")) + 1, raw = block.source.slice(start, lastLine);
    const actual = [...raw.matchAll(/\S/gu)], expected = [...block.configuration.matchAll(/\S/gu)], starts = new Map<number, number>(), ends = new Map<number, number>();
    if (actual.map(item => item[0]).join("") !== expected.map(item => item[0]).join("")) throw new Error("This inline Bases layout has no exact source-character mapping.");
    for (const [at, item] of expected.entries()) for (let unit = 0; unit < item[0].length; unit++) { starts.set(item.index! + unit, block.from + start + actual[at].index! + unit); ends.set(item.index! + unit + 1, block.from + start + actual[at].index! + unit + 1); }
    for (const edit of plan.edits) {
      const from = starts.get(edit.from), to = ends.get(edit.to);
      if (from === undefined || to === undefined) throw new Error("An inline Bases edit has an ambiguous whitespace-only boundary.");
      edits.push({ from, to, insert: edit.insert });
    }
  }
  let output = source, end = source.length;
  for (const edit of edits.sort((a, b) => b.from - a.from)) { if (edit.to > end) throw new Error("Inline Bases source edits overlap."); output = output.slice(0, edit.from) + edit.insert + output.slice(edit.to); end = edit.from; }
  const after = baseCodeBlocks(output);
  if (after.length !== blocks.length || after.some((block, at) => block.configuration !== configurations[at])) throw new Error("The source splice would change inline Bases indentation or another fence. Review its Source explicitly.");
  return output;
}
