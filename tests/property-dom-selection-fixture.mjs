// Owner-document Selection/Range for the light DOM fixtures. No value aliases
// are added to contenteditables; ranges address their actual text children.
export function installPropertySelection(document) {
  const selection = { rangeCount: 0, anchorNode: null, focusNode: null, anchorOffset: 0, focusOffset: 0,
    getRangeAt() { return this.range; }, removeAllRanges() { this.rangeCount = 0; this.range = null; this.anchorNode = this.focusNode = null; },
    addRange(range) { this.range = range; this.rangeCount = 1; this.anchorNode = range.startContainer; this.anchorOffset = range.startOffset; this.focusNode = range.endContainer; this.focusOffset = range.endOffset; },
    setBaseAndExtent(anchorNode, anchorOffset, focusNode, focusOffset) {
      this.anchorNode = anchorNode; this.anchorOffset = anchorOffset; this.focusNode = focusNode; this.focusOffset = focusOffset;
      const range = document.createRange();
      if (anchorNode === focusNode && anchorOffset > focusOffset) { range.setStart(focusNode, focusOffset); range.setEnd(anchorNode, anchorOffset); }
      else { range.setStart(anchorNode, anchorOffset); range.setEnd(focusNode, focusOffset); }
      this.range = range; this.rangeCount = 1;
    },
  };
  document.getSelection = () => selection;
  document.createRange = () => ({ startContainer: document.body, endContainer: document.body, startOffset: 0, endOffset: 0,
    setStart(node, offset) { this.startContainer = node; this.startOffset = offset; }, setEnd(node, offset) { this.endContainer = node; this.endOffset = offset; },
    setStartAfter(node) { this.setStart(node.parentElement, node.parentElement.childNodes.indexOf(node) + 1); },
    collapse(start) { if (start) { this.setEnd(this.startContainer, this.startOffset); } else { this.setStart(this.endContainer, this.endOffset); } },
    get commonAncestorContainer() { for (let node = this.startContainer; node; node = node.parentElement) { if (node === this.endContainer || node.contains?.(this.endContainer)) { return node; } } return null; },
    deleteContents() { if (this.startContainer !== this.endContainer || this.startContainer.nodeType !== 3) { throw Error("Fixture paste needs one selected text node"); } const node = this.startContainer; node.textContent = node.textContent.slice(0, this.startOffset) + node.textContent.slice(this.endOffset); this.endOffset = this.startOffset; },
    insertNode(node) {
      const start = this.startContainer;
      if (start.nodeType === 3) {
        const parent = start.parentElement, tail = document.createTextNode(start.textContent.slice(this.startOffset)); start.textContent = start.textContent.slice(0, this.startOffset);
        const after = parent.childNodes[parent.childNodes.indexOf(start) + 1] ?? null; parent.insertBefore(node, after); parent.insertBefore(tail, after);
      } else { start.insertBefore(node, start.childNodes[this.startOffset] ?? null); }
    },
  });
  return selection;
}
