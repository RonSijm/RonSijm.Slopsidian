// Lightweight ownership/event DOM port reused from the picker component tests.
// It does not model browser layout, input trust, or storage.
class ModelNode {}
class ModelText extends ModelNode {
  constructor(text, document) { super(); this.textContent = String(text); this.ownerDocument = document; this.parentElement = null; }
}
class ModelElement extends ModelNode {
  constructor(tag, document) {
    super(); this.tagName = tag.toUpperCase(); this.ownerDocument = document; this.parentElement = null;
    this.childNodes = []; this.attributes = new Map(); this.dataset = {}; this.listeners = new Map();
    this.className = ""; this.type = tag === "input" ? "text" : ""; this.value = ""; this.hidden = false; this.disabled = false; this.readOnly = false; this.style = {};
    this.classList = {
      contains: name => this.className.split(/\s+/).includes(name),
      add: (...names) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...names])].join(" "); },
      remove: (...names) => { this.className = this.className.split(/\s+/).filter(name => !names.includes(name)).join(" "); },
      toggle: (name, value) => { const active = value ?? !this.classList.contains(name); this.classList[active ? "add" : "remove"](name); return active; },
    };
  }
  get children() { return Object.defineProperty(this.childNodes.filter(node => node instanceof ModelElement), "item", { value(index) { return this[index] ?? null; } }); }
  get lastElementChild() { return this.children.at(-1) ?? null; }
  get textContent() { return this.childNodes.map(node => node.textContent).join(""); }
  set textContent(text) { this.replaceChildren(new ModelText(text, this.ownerDocument)); }
  get isConnected() { return this === this.ownerDocument.body || Boolean(this.parentElement?.isConnected); }
  get tabIndex() { return this.attributes.has("tabindex") ? Number(this.attributes.get("tabindex")) : ["INPUT", "BUTTON", "SELECT", "TEXTAREA"].includes(this.tagName) ? 0 : -1; }
  set tabIndex(value) { this.setAttribute("tabindex", String(value)); }
  get isContentEditable() { return this.attributes.has("contenteditable") && this.attributes.get("contenteditable") !== "false"; }
  setAttribute(key, value) { this.attributes.set(key, String(value)); }
  getAttribute(key) { return this.attributes.get(key) ?? null; }
  hasAttribute(key) { return this.attributes.has(key); }
  removeAttribute(key) { this.attributes.delete(key); }
  contains(node) { return this === node || this.childNodes.some(child => child instanceof ModelElement && child.contains(node)); }
  adopt(document) { this.ownerDocument = document; for (const child of this.childNodes) { if (child instanceof ModelElement) child.adopt(document); else child.ownerDocument = document; } }
  appendChild(node) {
    if (node.parentElement) { node.parentElement.childNodes = node.parentElement.childNodes.filter(child => child !== node); }
    node.parentElement = this;
    if (node instanceof ModelElement) node.adopt(this.ownerDocument); else node.ownerDocument = this.ownerDocument;
    this.childNodes.push(node); return node;
  }
  append(...nodes) { for (const node of nodes) this.appendChild(typeof node === "string" ? new ModelText(node, this.ownerDocument) : node); }
  insertBefore(node, present) { this.appendChild(node); if (present && node !== present) { this.childNodes.pop(); this.childNodes.splice(this.childNodes.indexOf(present), 0, node); } return node; }
  replaceChildren(...nodes) { for (const child of this.childNodes) child.parentElement = null; this.childNodes = []; this.append(...nodes); }
  remove() {
    if (this.contains(this.ownerDocument.activeElement)) this.ownerDocument.activeElement = this.ownerDocument.body;
    if (this.parentElement) this.parentElement.childNodes = this.parentElement.childNodes.filter(child => child !== this);
    this.parentElement = null;
  }
  matches(selector) {
    return selector.split(",").some(part => {
      part = part.trim();
      if (part === ":disabled") return this.disabled;
      if (part.includes(":popover-open")) return false;
      const tag = /^[a-z]+/i.exec(part)?.[0];
      if (tag && this.tagName !== tag.toUpperCase()) return false;
      const cls = /\.([\w-]+)/.exec(part)?.[1];
      if (cls && !this.classList.contains(cls)) return false;
      for (const [, key, value] of part.matchAll(/\[([\w-]+)(?:=["']?([^\]"']+)["']?)?\]/g)) {
        const present = key === "open" ? this.open : key === "hidden" ? this.hidden || this.hasAttribute(key) : this.hasAttribute(key);
        if (!present || value !== undefined && this.getAttribute(key) !== value) return false;
      }
      return true;
    });
  }
  querySelectorAll(selector) { return this.children.flatMap(child => [...child.matches(selector) ? [child] : [], ...child.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) ?? null; }
  checkVisibility() { return !this.closest("[hidden],[inert]") && this.layout !== false; }
  getClientRects() { return this.layout === false ? [] : [{}]; }
  focus(options) {
    if (this.refuseFocus || this.ownerDocument.activeElement === this) return;
    const before = this.ownerDocument.activeElement; this.ownerDocument.activeElement = this; this.focusOptions = options;
    before?.fire("blur", { relatedTarget: this }); this.fire("focus", { relatedTarget: before }); this.ownerDocument.defaultView.fire("focusin", { target: this });
  }
  scrollIntoView(options) { this.scrollOptions = options; }
  addEventListener(type, callback) { const listeners = this.listeners.get(type) ?? new Set(); listeners.add(callback); this.listeners.set(type, listeners); }
  removeEventListener(type, callback) { this.listeners.get(type)?.delete(callback); }
  fire(type, event = {}) { event.target ??= this; for (const callback of [...this.listeners.get(type) ?? []]) callback(event); }
  showModal() { this.open = true; }
  close() { this.open = false; this.fire("close"); }
}
class ModelInput extends ModelElement {}
class ModelTextArea extends ModelElement {}
class ModelSelect extends ModelElement {}
class ModelDialog extends ModelElement {
  close() {
    if (!this.ownerDocument.dialogTasks) { return super.close(); }
    if (!this.open) { return; }
    this.open = false; this.ownerDocument.dialogTasks.push(() => this.fire("close"));
  }
}
class ModelSvg extends ModelElement {}
function modelDocument() {
  const document = {
    createElement(tag) { const Constructor = { input: ModelInput, textarea: ModelTextArea, select: ModelSelect, dialog: ModelDialog }[tag] ?? ModelElement; return new Constructor(tag, this); },
    createElementNS(namespace, tag) { const element = new ModelSvg(tag, this); element.namespaceURI = namespace; return element; },
    createTextNode(text) { return new ModelText(text, this); },
    querySelectorAll(selector) { return this.body.querySelectorAll(selector); }, querySelector(selector) { return this.body.querySelector(selector); },
    getElementById(id) { return this.body.querySelectorAll("*").find(element => element.id === id) ?? null; },
  };
  document.body = document.createElement("body"); document.activeElement = document.body;
  document.defaultView = { document, listeners: new Map(), addEventListener: ModelElement.prototype.addEventListener, removeEventListener: ModelElement.prototype.removeEventListener, fire: ModelElement.prototype.fire };
  return document;
}
function environment() {
  const document = modelDocument();
  const constructors = { Node: ModelNode, HTMLElement: ModelElement, HTMLInputElement: ModelInput, HTMLTextAreaElement: ModelTextArea, HTMLSelectElement: ModelSelect, HTMLDialogElement: ModelDialog, SVGSVGElement: ModelSvg };
  for (const [key, value] of Object.entries({ ...constructors, document, window: document.defaultView })) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  return document;
}
function key(key, options = {}) { return { key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, isComposing: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...options }; }

export {environment,modelDocument,key,ModelElement};
