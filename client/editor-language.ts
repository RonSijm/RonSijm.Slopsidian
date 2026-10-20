import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { NodeProp, parseMixed } from "@lezer/common";
import type { MarkdownConfig } from "@lezer/markdown";
import { codeHighlightBudget, codeLanguageParser, MAX_CODE_HIGHLIGHT_CHARACTERS } from "./code-highlighting";
import { markdownFrontmatter } from "./editor-frontmatter";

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
    })(inner, input, fragments, ranges);
  },
};

export const tokenClassNodeProp = new NodeProp<string>();
export const markdownSupport = markdown({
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
