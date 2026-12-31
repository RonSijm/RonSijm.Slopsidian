import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { Language, LanguageSupport } from "@codemirror/language";
import { NodeProp, Parser, parseMixed, type Input, type PartialParse, type TreeFragment } from "@lezer/common";
import type { MarkdownConfig } from "@lezer/markdown";
import { codeHighlightBudget, codeLanguageParser, MAX_CODE_HIGHLIGHT_CHARACTERS } from "./code-highlighting";
import { markdownFrontmatter } from "./editor-frontmatter";

const rawInput = Symbol("raw-markdown-input");
type LogicalInput = Input & { [rawInput]: Input };

/** Same equal-width CRLF view as metadata; raw text and every offset stay owned by CM. */
export function logicalMarkdownInput(input: Input): Input {
  const project = (value: string, from: number): string => {
    if (!value.includes("\r")) { return value; }
    let result = value.replace(/\r(?=\n)/g, " ");
    const end = from + value.length;
    if (value.endsWith("\r") && end < input.length && input.read(end, end + 1) === "\n") { result = result.slice(0, -1) + " "; }
    return result;
  };
  return {
    [rawInput]: input, length: input.length, lineChunks: input.lineChunks,
    chunk(from: number): string { return project(input.chunk(from), from); },
    read(from: number, to: number): string { return project(input.read(from, to), from); },
  } as LogicalInput;
}

class LogicalMarkdownParser extends Parser {
  constructor(private readonly inner: Parser) { super(); }
  createParse(input: Input, fragments: readonly TreeFragment[], ranges: readonly { from: number; to: number }[]): PartialParse {
    return this.inner.startParse(logicalMarkdownInput(input), fragments, ranges);
  }
}

const fencedLanguages: MarkdownConfig = {
  wrap(inner, input, fragments, ranges) {
    const budget = codeHighlightBudget();
    return parseMixed((node, source) => {
      if (node.name !== "FencedCode") { return null; }
      const info = node.node.getChild("CodeInfo"), text = node.node.getChildren("CodeText");
      const parser = info ? codeLanguageParser(source.read(info.from, info.to)) : null;
      const characters = text.reduce((length, part) => length + part.to - part.from, 0);
      if (!parser || !characters || characters > MAX_CODE_HIGHLIGHT_CHARACTERS || characters > budget.characters || budget.blocks <= 0) { return null; }
      budget.characters -= characters; budget.blocks--;
      // Preserve the Markdown fence and any list/quote markers around the code.
      return { parser, overlay: child => child.name === "CodeText", bracketed: true };
    // Code overlays read the original code, including escaped CRLF strings;
    // only the outer Markdown block grammar uses the logical-line projection.
    })(inner, (input as Partial<LogicalInput>)[rawInput] ?? input, fragments, ranges);
  },
};

export const tokenClassNodeProp = new NodeProp<string>();
const configuredMarkdown = markdown({
  base: markdownLanguage,
  addKeymap: false,
  extensions: [markdownFrontmatter, fencedLanguages, {
    props: [tokenClassNodeProp.add({
      Link: "link",
      Autolink: "link",
      URL: "url",
      LinkMark: "formatting-link",
    })],
  }],
});
export const markdownSupport = new LanguageSupport(
  new Language(configuredMarkdown.language.data, new LogicalMarkdownParser(configuredMarkdown.language.parser), [], configuredMarkdown.language.name),
  configuredMarkdown.support,
);
