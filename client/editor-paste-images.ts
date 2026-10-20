import { attachmentLinkDestination, type ImportSource } from "./attachment-import";
import { decodeBinary } from "./binary";
import { editorHtmlMarkdown, EDITOR_PASTE_LIMITS } from "./editor-paste-html";

export interface EmbeddedImagePaste {
  readonly files: readonly ImportSource[];
  markdown(paths: readonly string[], sourcePath: string): string;
}

/** Parse detached HTML only; never mount clipboard markup or fetch its resources. */
export function embeddedImagePaste(html: string, document: Document): EmbeddedImagePaste | null {
  if (!/\bdata:image\/(?:png|jpeg);/i.test(html)) { return null; }
  if (html.length > EDITOR_PASTE_LIMITS.html) { throw new Error("This paste is too large to convert safely. Paste a smaller selection or use plain text."); }
  const template = document.createElement("template"); template.innerHTML = html;
  // Enforce the shared depth/node/table bounds before decoding any binary content.
  editorHtmlMarkdown(template.content);
  const files: ImportSource[] = [], markers: string[] = [];
  const prefix = "slopsidian-pasted-image:" + crypto.randomUUID() + "-";
  const visit = (node: Node): void => {
    const element = node as Element, tag = element.tagName?.toLowerCase();
    if (tag && ["script", "style", "title", "iframe", "object", "embed", "form", "template", "svg", "math", "noscript", "pre", "code"].includes(tag)) { return; }
    if (tag === "img") {
      const src = element.getAttribute("src") ?? "";
      if (/^data:image\/(?:png|jpeg);/i.test(src)) {
        const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]*={0,2})$/i.exec(src);
        if (!match || !match[2]) { throw new Error("An embedded image has invalid Base64 content. No image was imported."); }
        if (files.length >= 20) { throw new Error("Paste at most 20 embedded images at once."); }
        const bytes = decodeBinary(match[2]);
        const png = match[1].toLowerCase() === "png";
        if (png ? ![137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte) : !(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)) {
          throw new Error("An embedded image does not match its PNG or JPEG format. No image was imported.");
        }
        const marker = prefix + files.length + ":"; markers.push(marker);
        files.push({ name: "Pasted image." + (png ? "png" : "jpg"), size: bytes.byteLength, arrayBuffer: async () => bytes.buffer.slice(0) });
        element.setAttribute("src", marker);
      }
    }
    for (const child of node.childNodes) { visit(child); }
  };
  visit(template.content);
  if (!files.length) { return null; }
  const markdown = editorHtmlMarkdown(template.content);
  return {
    files,
    markdown(paths, sourcePath) {
      if (paths.length !== files.length) { throw new Error("The pasted image receipts do not match the requested images."); }
      let result = markdown;
      markers.forEach((marker, index) => { result = result.replaceAll(marker, attachmentLinkDestination(paths[index], sourcePath)); });
      return result;
    },
  };
}
