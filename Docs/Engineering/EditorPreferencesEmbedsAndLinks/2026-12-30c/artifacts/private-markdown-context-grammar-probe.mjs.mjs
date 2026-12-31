import { markdownLanguage } from "@codemirror/lang-markdown";
const fixtures = ["[Label][MiXeD] and [mixed][] and [MIXED]\n\n[mixed]: <https://EXAMPLE.com/first> \"title\"\n[MIXED]: https://example.com/second\n", "before www.example.com <https://EXAMPLE.com> person@example.com after", String.raw`[internal](Folder/A\(B\).md)`, "[caption][ Ω\tMiXeD ]\n\n[ω mixed]: https://example.com/ref\n", "[[A]] [[B]] ^[inline [^missing]]"];
for (const text of fixtures) {
  console.log(JSON.stringify({ text, tree: markdownLanguage.parser.parse(text).toString() }));
  markdownLanguage.parser.parse(text).iterate({ enter(node) { if (["Link", "Image", "Autolink", "LinkReference"].includes(node.name)) { const children = []; for (let child = node.node.firstChild; child; child = child.nextSibling) children.push({ name: child.name, from: child.from, to: child.to, text: text.slice(child.from, child.to) }); console.log(JSON.stringify({ name: node.name, from: node.from, to: node.to, children })); } } });
}
