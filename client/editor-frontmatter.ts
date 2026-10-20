import { StreamLanguage, foldNodeProp } from "@codemirror/language";
import { yaml } from "@codemirror/legacy-modes/mode/yaml";
import { parseMixed } from "@lezer/common";
import { tags } from "@lezer/highlight";
import type { MarkdownConfig } from "@lezer/markdown";
import { MAX_CODE_HIGHLIGHT_CHARACTERS } from "./code-highlighting";

const yamlLanguage = StreamLanguage.define(yaml);

/** Only a document's opening --- starts YAML; an unfinished header stays literal YAML. */
export const markdownFrontmatter: MarkdownConfig = {
  defineNodes: [
    { name: "Frontmatter", block: true }, "FrontmatterBody",
    { name: "FrontmatterMark", style: tags.processingInstruction },
  ],
  parseBlock: [{
    name: "Frontmatter", before: "HorizontalRule",
    parse(context, line) {
      if (context.lineStart !== 0 || context.depth !== 1 || !/^\uFEFF?---[ \t]*\r?$/.test(line.text)) { return false; }
      const start = context.lineStart, openingEnd = line.text.length, bom = line.text.startsWith("\uFEFF");
      const children = [context.elt("FrontmatterMark", start, openingEnd)];
      if (!context.nextLine()) {
        context.addElement(context.elt(bom ? "Paragraph" : "HorizontalRule", start, openingEnd));
        return true;
      }
      const bodyFrom = context.lineStart;
      let bodyTo = openingEnd, end = openingEnd;
      do {
        end = context.lineStart + line.text.length;
        if (/^---[ \t]*\r?$/.test(line.text)) {
          bodyTo = context.lineStart - 1;
          if (bodyTo > bodyFrom) { children.push(context.elt("FrontmatterBody", bodyFrom, bodyTo)); }
          children.push(context.elt("FrontmatterMark", context.lineStart, end));
          context.nextLine();
          context.addElement(context.elt("Frontmatter", start, end, children));
          return true;
        }
        bodyTo = end;
      } while (context.nextLine());
      if (bodyTo > bodyFrom) { children.push(context.elt("FrontmatterBody", bodyFrom, bodyTo)); }
      context.addElement(context.elt("Frontmatter", start, end, children));
      return true;
    },
  }],
  props: [foldNodeProp.add({
    Frontmatter(node) {
      const marks = node.getChildren("FrontmatterMark"), from = marks[0]?.to ?? node.from, to = marks[1]?.from ?? node.to;
      return to > from ? { from, to } : null;
    },
  })],
  wrap: parseMixed(node => node.name === "FrontmatterBody" && node.to - node.from <= MAX_CODE_HIGHLIGHT_CHARACTERS
    ? { parser: yamlLanguage.parser } : null),
};
