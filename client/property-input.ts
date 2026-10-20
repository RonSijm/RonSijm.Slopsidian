/** Ordinary Text uses a real multiline contenteditable; list/native fields keep native inputs. */
export type PropertyInput = HTMLInputElement | HTMLTextAreaElement | HTMLDivElement;
export interface PropertyInputSelection { readonly from: number; readonly to: number; readonly anchor?: number; readonly head?: number }
const textFillers = new WeakMap<HTMLDivElement, WeakSet<Node>>();

function terminalNode(node: Node): Node {
  const children = node.childNodes;
  return children?.length ? terminalNode(children[children.length - 1]) : node;
}

function fillerNode(node: Node): boolean {
  return node.nodeType === 3 && node.textContent === "\n" || (node as Element).tagName?.toUpperCase() === "BR";
}

export function propertyTextInput(element: Element | null): element is HTMLDivElement {
  return Boolean(element && (element as HTMLElement).dataset?.propertyText !== undefined);
}

export function propertyInput(element: Element | null): element is PropertyInput {
  return Boolean(element && (["INPUT", "TEXTAREA"].includes(element.tagName.toUpperCase()) || propertyTextInput(element)));
}

function textProjection(element: Node): { text: string; offset(node: Node, at: number): number | null; point(offset: number): { node: Node; offset: number } } {
  let text = "";
  const positions = new WeakMap<Node, { from: number; to: number; children?: number[] }>();
  const nodes: Node[] = [], terminal = terminalNode(element), filler = fillerNode(terminal) && textFillers.get(element as HTMLDivElement)?.has(terminal) ? terminal : null;
  const blocks = new Set(["DIV", "P", "LI", "BLOCKQUOTE", "PRE", "TR"]);
  const visit = (node: Node): void => {
    const from = text.length, children = [...node.childNodes ?? []];
    nodes.push(node);
    if (node === filler) { positions.set(node, { from, to: from }); return; }
    if (node.nodeType === 3 || !children.length && !(node as Element).tagName) { text += node.textContent ?? ""; positions.set(node, { from, to: text.length }); return; }
    if (!children.length && (node as Element).tagName?.toUpperCase() !== "BR") { text += node.textContent ?? ""; positions.set(node, { from, to: text.length, children: [from] }); return; }
    const boundaries: number[] = [];
    for (const child of children) {
      const tag = (child as Element).tagName?.toUpperCase();
      if (tag && blocks.has(tag) && text && !text.endsWith("\n")) { text += "\n"; }
      boundaries.push(text.length);
      if (tag === "BR") { const from = text.length; if (child !== filler) { text += "\n"; } positions.set(child, { from, to: text.length, children: [from] }); nodes.push(child); }
      else { visit(child); }
    }
    boundaries.push(text.length); positions.set(node, { from, to: text.length, children: boundaries });
  };
  visit(element);
  return { text, offset(node, at) { const position = positions.get(node); return !position ? null : position.children
    ? position.children[Math.max(0, Math.min(at, position.children.length - 1))] : Math.min(position.to, position.from + Math.max(0, at)); },
    point(offset) {
      for (const node of nodes) {
        const position = positions.get(node)!;
        if (node.nodeType === 3 && node !== filler && offset >= position.from && offset <= position.to) { return { node, offset: offset - position.from }; }
      }
      for (const node of nodes) {
        const position = positions.get(node)!;
        if (position.children) { const at = position.children.indexOf(offset); if (at >= 0) { return { node, offset: at }; } }
      }
      return filler ? { node: filler, offset: 0 } : { node: element, offset: element.childNodes.length };
    } };
}

export function propertyInputValue(input: PropertyInput): string {
  return propertyTextInput(input) ? textProjection(input).text.replace(/\r\n?/g, "\n") : input.value;
}

export function setPropertyInputValue(input: PropertyInput, value: string): void {
  if (propertyTextInput(input)) {
    input.textContent = value; const fillers = new WeakSet<Node>(); textFillers.set(input, fillers);
    // Chromium treats the final LF as an editing filler. Keep authored trailing
    // LFs in their own text and give the browser a separate, owned filler.
    if (value.endsWith("\n")) { const filler = input.ownerDocument.createTextNode("\n"); fillers.add(filler); input.append(filler); }
  }
  else { input.value = value; }
}

export function propertyInputReadonly(input: PropertyInput): boolean {
  return propertyTextInput(input) ? input.getAttribute("contenteditable") !== "true" : input.disabled || input.readOnly;
}

export function propertyInputSelection(input: PropertyInput): PropertyInputSelection | null {
  if (!propertyTextInput(input)) {
    return input.selectionStart === null || input.selectionEnd === null ? null : { from: input.selectionStart, to: input.selectionEnd };
  }
  const selection = input.ownerDocument.getSelection?.();
  if (!selection?.rangeCount) { return null; }
  const range = selection.getRangeAt(0), anchorNode = selection.anchorNode ?? range.startContainer, headNode = selection.focusNode ?? range.endContainer;
  if (!input.contains(anchorNode) || !input.contains(headNode)) { return null; }
  const projection = textProjection(input), anchor = projection.offset(anchorNode, selection.anchorNode ? selection.anchorOffset : range.startOffset), head = projection.offset(headNode, selection.focusNode ? selection.focusOffset : range.endOffset);
  return anchor === null || head === null ? null : { from: Math.min(anchor, head), to: Math.max(anchor, head), anchor, head };
}

export function setPropertyInputSelection(input: PropertyInput, from: number, to = from, backwards = false): void {
  const length = propertyInputValue(input).length;
  from = Math.min(Math.max(0, from), length); to = Math.min(Math.max(from, to), length);
  if (!propertyTextInput(input)) { if (input.type !== "checkbox" && input.selectionStart !== null) { input.setSelectionRange(from, to, backwards ? "backward" : "forward"); } return; }
  const document = input.ownerDocument, selection = document.getSelection?.();
  if (!selection || !document.createRange) { return; }
  const projection = textProjection(input), start = projection.point(from), end = projection.point(to), range = document.createRange();
  range.setStart(start.node, start.offset); range.setEnd(end.node, end.offset); selection.removeAllRanges(); selection.addRange(range);
  if (backwards && selection.setBaseAndExtent) { selection.setBaseAndExtent(end.node, end.offset, start.node, start.offset); }
}

export function focusPropertyInput(input: PropertyInput, mode: "both" | "start" | "end" = "both"): void {
  input.focus({ preventScroll: true });
  const length = propertyInputValue(input).length;
  setPropertyInputSelection(input, mode === "end" ? length : 0, mode === "start" ? 0 : length);
}

export function normalizePropertyText(input: HTMLDivElement, event?: InputEvent): void {
  if (event?.isTrusted) {
    const terminal = terminalNode(input), parent = terminal.parentNode, selection = input.ownerDocument.getSelection?.();
    // A native end break/paste creates a separate final LF (or BR) and leaves
    // the caret before it. Remember that exact node, including across native
    // Undo/Redo, without rewriting the browser's editing nodes or Undo stack.
    if (fillerNode(terminal) && selection?.rangeCount && selection.anchorNode === selection.focusNode && selection.anchorOffset === selection.focusOffset
      && (selection.focusNode === terminal && selection.focusOffset === 0
        || parent && selection.focusNode === parent && selection.focusOffset === [...parent.childNodes].indexOf(terminal as ChildNode))) {
      let fillers = textFillers.get(input); if (!fillers) { fillers = new WeakSet(); textFillers.set(input, fillers); } fillers.add(terminal);
    }
    return;
  }
  const children = input.childNodes;
  if (children?.length === 1 && children[0].nodeType === 3) { return; }
  const selection = propertyInputSelection(input), value = propertyInputValue(input); setPropertyInputValue(input, value);
  if (selection && input.ownerDocument.activeElement === input) { setPropertyInputSelection(input, selection.from, selection.to, selection.anchor !== undefined && selection.head !== undefined && selection.anchor > selection.head); }
}

export function pastePropertyText(input: HTMLDivElement, event: ClipboardEvent): void {
  event.preventDefault();
  if (propertyInputReadonly(input)) { return; }
  const data = event.clipboardData;
  let text = data?.getData("text/plain") || data?.getData("text/uri-list").split(/\r?\n/, 1)[0].trim();
  if (!text && data?.getData("text/html") && input.ownerDocument.defaultView?.DOMParser) { text = new input.ownerDocument.defaultView.DOMParser().parseFromString(data.getData("text/html"), "text/html").body.textContent ?? ""; }
  text = text?.replace(/\r\n?/g, "\n");
  if (text === undefined) { return; }
  const document = input.ownerDocument;
  if (document.queryCommandSupported?.("insertText")) { document.execCommand("insertText", false, text); return; }
  const selection = document.getSelection?.();
  if (!selection?.rangeCount) { return; }
  const range = selection.getRangeAt(0);
  if (!input.contains(range.commonAncestorContainer)) { return; }
  range.deleteContents(); const inserted = document.createTextNode(text); range.insertNode(inserted); range.setStartAfter(inserted); range.collapse(true);
  selection.removeAllRanges(); selection.addRange(range); normalizePropertyText(input);
}
