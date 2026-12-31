import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = fileURLToPath(new URL("../", import.meta.url));
let directory, model;
before(async () => {
  await mkdir(join(repo, ".runtime"), { recursive: true });
  directory = await mkdtemp(join(repo, ".runtime", "callout-folding-tests-"));
  const outfile = join(directory, "folding.mjs");
  await build({ entryPoints: [join(repo, "client/reading-callout-folding.ts")], outfile, bundle: true, platform: "node", format: "esm", packages: "external", logLevel: "silent" });
  model = await import(pathToFileURL(outfile).href);
});
after(async () => {
  if (directory) { assert.match(relative(repo, directory).replaceAll("\\", "/"), /^\.runtime\/callout-folding-tests-[^/]+$/); await rm(directory, { recursive: true }); }
});

function fixture() {
  const observers = [], timers = new Map(), animations = [], mediaListeners = new Set(); let now = 0, serial = 0;
  const flush = (milliseconds = 0) => { now += milliseconds; for (let limit = 0; limit < 1024; limit++) { const ready = [...timers].find(([, value]) => value.at <= now); if (!ready) return; timers.delete(ready[0]); ready[1].run(); } throw Error("unbounded timer queue"); };
  const media = { matches: false, addEventListener(_type, callback) { mediaListeners.add(callback); }, removeEventListener(_type, callback) { mediaListeners.delete(callback); } };
  const document = { activeElement: null, documentElement: { clientHeight: 400 }, defaultView: { innerHeight: 400,
    setTimeout(run, delay) { const id = ++serial; timers.set(id, { run, at: now + delay }); return id; }, clearTimeout(id) { timers.delete(id); }, matchMedia: () => media,
    getComputedStyle: node => ({ height: (node.height ?? 120) + "px", paddingTop: "4px", paddingBottom: "6px", marginTop: "8px", marginBottom: "10px", ...node.computed }),
    MutationObserver: class {
    constructor(callback) { this.callback = callback; observers.push(this); }
    observe() {} disconnect() { this.disconnected = true; }
  } } };
  let root, connected = true;
  function element(tag, classes = "", line) {
    const names = new Set(classes.split(" ").filter(Boolean));
    const properties = new Map(), style = { getPropertyValue: name => properties.get(name)?.value ?? "", getPropertyPriority: name => properties.get(name)?.priority ?? "",
      setProperty(name, value, priority = "") { properties.set(name, { value, priority }); }, removeProperty(name) { const old = this.getPropertyValue(name); properties.delete(name); return old; } };
    return { tagName: tag.toUpperCase(), ownerDocument: document, children: [], parentElement: null, style, inert: false, attributes: new Map(),
      get className() { return [...names].join(" "); },
      dataset: line === undefined ? {} : { sourceLine: String(line) }, listeners: new Map(),
      classList: { contains: name => names.has(name), add: name => names.add(name), remove: name => names.delete(name), toggle(name, on = !names.has(name)) { if (on) names.add(name); else names.delete(name); return on; } },
      get childElementCount() { return this.children.length; },
      get isConnected() { return this === root ? connected : Boolean(this.parentElement?.isConnected); },
      contains(node) { return this === node || this.children.some(child => child.contains(node)); },
      closest(selector) { for (let node = this; node; node = node.parentElement) if (selector.split(",").some(part => part === "[contenteditable=true]" ? node.contentEditable === "true" : part[0] === "." ? node.classList.contains(part.slice(1)) : node.tagName === part.toUpperCase())) return node; return null; },
      append(...nodes) { for (const node of nodes) { node.remove(); node.parentElement = this; this.children.push(node); } },
      remove() { if (this.parentElement) { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); this.parentElement = null; } },
      addEventListener(name, callback) { this.listeners.set(name, [...(this.listeners.get(name) ?? []), callback]); },
      removeEventListener(name, callback) { this.listeners.set(name, (this.listeners.get(name) ?? []).filter(value => value !== callback)); },
      setAttribute(name, value) { this.attributes.set(name, String(value)); }, getAttribute(name) { return this.attributes.get(name) ?? null; }, removeAttribute(name) { this.attributes.delete(name); },
      focus() { document.activeElement = this; }, get offsetHeight() { return this.height ?? 120; },
      getBoundingClientRect() { return { top: this.top ?? 0, height: this.rectHeight ?? this.height ?? 120 }; },
      animate(frames, options) { let done; const finished = new Promise(resolve => { done = resolve; }); const animation = { frames, options, finished, cancel() { this.cancelled = true; }, finish() { done(); } }; animations.push(animation); return animation; },
      emit(name, fields = {}) { const event = { target: this, button: 0, isTrusted: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...fields }; for (const callback of [...this.listeners.get(name) ?? []]) callback(event); if (name === "click" && fields.flush !== false) flush(); return event; },
    };
  }
  document.createTreeWalker = section => {
    let cursor = 0; const nodes = [];
    const visit = node => { for (const child of node.children) { nodes.push(child); visit(child); } }; visit(section);
    return { nextNode: () => nodes[cursor++] ?? null };
  };
  root = element("div"); const section = element("div"); root.append(section);
  const source = ["# Callouts", "", "> [!note]+ Outer λ", "> Outside child", ">", "> > [!tip]- Nested", "> > nested target 😀", "", "> [!warning]- Separate", "> Independent"].join("\r\n");
  const make = (type, line, open) => {
    const node = element("div", "callout is-collapsible", line), summary = element("div", "callout-title"), body = element("div", "callout-content");
    const glyph = element("div", "callout-icon"), inner = element("div", "callout-title-inner"), fold = element("div", "callout-fold");
    fold.dataset.slopsidianCalloutFold = ""; summary.append(glyph, inner, fold);
    node.dataset.callout = type; node.dataset.calloutFold = open ? "+" : "-";
    node.classList.toggle("is-collapsed", !open); fold.classList.toggle("is-collapsed", !open); if (!open) body.style.setProperty("display", "none");
    summary.setAttribute("aria-expanded", String(open)); node.append(summary, body); return { node, summary, body, glyph, inner, fold, get expanded() { return !node.classList.contains("is-collapsed"); } };
  };
  const a = make("note", 2, true), nested = make("tip", 5, false), b = make("warning", 8, false), target = element("p", "", 6), external = element("p", "", 10);
  nested.body.append(target); a.body.append(nested.node); section.append(a.node, b.node, external);
  let current = true, changes = 0;
  const inventory = () => model.captureReadingCallouts(section, source);
  const mount = (options = {}, value = inventory()) => new model.ReadingCalloutFolding(root, section, value, () => current, () => changes++, options);
  return { root, section, source, a, nested, b, target, external, element, document, inventory, mount, observers, timers, flush, animations, media, mediaListeners,
    disconnect: () => { connected = false; }, invalidate: () => { current = false; }, changes: () => changes };
}

test("original mapped nested callouts retain +/- defaults and only summaries acquire view controls", () => {
  const f = fixture(), inventory = f.inventory(); assert.equal(inventory.message, null); assert.deepEqual(inventory.entries.map(entry => entry.line), [2, 5, 8]);
  const controller = f.mount(); assert.equal(controller.isDisposed, false); assert.deepEqual(controller.snapshot(), [5, 8]);
  assert.equal(f.a.expanded, true); assert.equal(f.nested.expanded, false); assert.equal(f.b.expanded, false);
  assert.equal(f.a.summary.dataset.readingCalloutToggle, "2"); assert.equal(f.target.dataset.readingCalloutToggle, undefined);
});

test("parser-owned list callouts retain raw mapped nested lines and refuse code lookalikes", () => {
  for (const [prefix, continuation] of [["- ", "  "], ["12. ", "    "], ["+ ", "  "]]) {
    const f = fixture(), lines = f.source.split("\r\n");
    for (let line = 2; line <= 6; line++) lines[line] = (line === 2 ? prefix : continuation) + lines[line];
    const list = f.element(prefix.includes("12") ? "ol" : "ul"), item = f.element("li", "", 2);
    f.section.append(list); list.append(item); item.append(f.a.node);
    const source = lines.join("\r\n"), value = model.captureReadingCallouts(f.section, source);
    assert.equal(value.message, null, prefix + " is a genuine Markdown list container");
    assert.deepEqual(value.entries.map(entry => entry.line).sort((a, b) => a - b), [2, 5, 8]);
    const controller = f.mount({}, value); f.a.summary.emit("click");
    assert.deepEqual(controller.snapshot(), [2, 5, 8]);
    assert.equal(source, lines.join("\r\n"));
  }
  const f = fixture(), source = f.source.split("\r\n").map((line, index) => index >= 2 && index <= 6 ? "    " + line : line).join("\r\n");
  assert.ok(model.captureReadingCallouts(f.section, source).message, "indented-code HTML cannot acquire quote authority");
});

test("a full closed-line snapshot restores explicit expansion of Markdown-minus defaults", () => {
  const f = fixture(), writes = [], controller = f.mount({ initialCollapsed: [], onUserChange: value => writes.push(value) });
  assert.equal(f.b.expanded, true); assert.equal(f.nested.expanded, true); assert.deepEqual(controller.snapshot(), []); assert.deepEqual(writes, []);
  f.b.summary.emit("click"); assert.deepEqual(writes, [[8]]); assert.equal(f.b.expanded, false);
});

test("trusted summary activation preserves original DOM/source and persists explicit choices without toggle-event inference", () => {
  const f = fixture(), children = [...f.section.children], nested = [...f.a.body.children], writes = [], c = f.mount({ onUserChange: lines => writes.push([...lines]) });
  f.a.summary.emit("click"); assert.equal(f.a.expanded, false); assert.deepEqual(c.snapshot(), [2, 5, 8]);
  f.a.node.emit("toggle"); f.nested.node.emit("toggle"); assert.equal(writes.length, 1);
  assert.deepEqual(f.section.children, children); assert.deepEqual(f.a.body.children, nested); assert.equal(f.source.includes("nested target 😀\r\n"), true);
});

test("programmatic properties, coalesced toggle events, untrusted clicks and interactive title children never persist", () => {
  const f = fixture(), writes = [], c = f.mount({ onUserChange: lines => writes.push(lines) });
  f.b.node.classList.remove("is-collapsed"); f.b.node.emit("toggle"); f.a.summary.emit("click", { isTrusted: false });
  const link = f.element("a"); f.a.inner.append(link); f.a.summary.emit("click", { target: link }); f.a.summary.emit("click", { button: 1 });
  assert.deepEqual(writes, []); assert.deepEqual(c.snapshot(), [5, 8]); assert.equal(f.a.expanded, true);
});

test("callout markers normalize type whitespace and preserve metadata with the original first-line grammar", () => {
  const marker = "[!  Custom Type |  meta|more ]- ";
  assert.deepEqual(model.parseCalloutHeader(marker + "**Title**\nBody"), { type: "custom-type", metadata: "  meta|more ", fold: "-", length: marker.length });
  assert.equal(model.parseCalloutHeader("[!7-β|] Title").metadata, "");
  assert.equal(model.parseCalloutHeader("[!7-β|] Title").type, "7-β");
  for (const source of ["[!note]+Title", "[!note]Title", "[!multi\nline]- Title", "[!] Title", "Before [!note]+ Title"]) { assert.equal(model.parseCalloutHeader(source), null, source); }
  const f = fixture(), source = f.source.replace("[!note]+", "[!  Custom Type |  meta|more ]+");
  f.a.node.dataset.callout = "custom-type"; f.a.node.dataset.calloutMetadata = "  meta|more ";
  const inventory = model.captureReadingCallouts(f.section, source);
  assert.equal(inventory.message, null); assert.equal(inventory.entries[0].type, "custom-type"); assert.equal(inventory.entries[0].defaultExpanded, true);
  assert.equal(source.includes("[!  Custom Type |  meta|more ]+"), true);
});

test("callout title and chevron presses follow original selection behavior without consuming interactive descendants", () => {
  const f = fixture(), writes = [], c = f.mount({ onUserChange: lines => writes.push([...lines]) });
  const fold = f.a.fold, svg = f.element("svg"), link = f.element("a");
  fold.append(svg); f.a.inner.append(link);
  assert.equal(f.a.summary.emit("mousedown", { detail: 1 }).defaultPrevented, false);
  assert.equal(f.a.summary.emit("mousedown", { detail: 2 }).defaultPrevented, true);
  assert.equal(f.a.summary.emit("mousedown", { target: svg, detail: 1 }).defaultPrevented, true);
  assert.equal(f.a.summary.emit("mousedown", { target: link, detail: 2 }).defaultPrevented, true);
  f.root.contentEditable = "true";
  f.a.summary.emit("click", { target: svg });
  assert.equal(f.a.expanded, false); assert.deepEqual(writes, [[2, 5, 8]]);
  f.a.summary.emit("click", { target: f.b.summary });
  assert.deepEqual(writes, [[2, 5, 8]], "an event forwarded from a foreign title cannot toggle this owner");
  c.dispose(); assert.equal(f.a.summary.listeners.get("mousedown").length, 0);
});

test("temporary navigation reveals nested owners and subsequent writes preserve every unmodified explicit intent", () => {
  const f = fixture(), writes = [], c = f.mount({ initialCollapsed: [2, 5, 8], onUserChange: lines => writes.push([...lines]) });
  c.reveal(f.target); assert.equal(f.a.expanded, true); assert.equal(f.nested.expanded, true); assert.equal(f.b.expanded, false);
  assert.deepEqual(c.snapshot(), [2, 5, 8]); assert.deepEqual(writes, []);
  f.b.summary.emit("click"); assert.deepEqual(writes, [[2, 5]]); // Revealed ancestors stay intended collapsed.
  f.a.summary.emit("click"); f.a.summary.emit("click"); assert.deepEqual(writes.at(-1), [5]);
  c.reveal(f.external); assert.deepEqual(c.snapshot(), [5]); assert.equal(f.b.expanded, true);
});

test("revealing a callout title leaves its own child state while opening enclosing bodies only", () => {
  const f = fixture(), c = f.mount({ initialCollapsed: [2, 5, 8] }); c.reveal(f.nested.summary);
  assert.equal(f.a.expanded, true); assert.equal(f.nested.expanded, false); assert.deepEqual(c.snapshot(), [2, 5, 8]);
});

test("a block destination at a callout container reveals that container and its ancestors without persisting", () => {
  const f = fixture(), writes = [], c = f.mount({ initialCollapsed: [2, 5, 8], onUserChange: lines => writes.push([...lines]) });
  c.reveal(f.nested.node);
  assert.equal(f.a.expanded, true); assert.equal(f.nested.expanded, true); assert.equal(f.b.expanded, false);
  assert.deepEqual(c.snapshot(), [2, 5, 8]); assert.deepEqual(writes, []);
  f.b.summary.emit("click"); assert.deepEqual(writes, [[2, 5]]);
});

test("malformed preferences fall back to Markdown defaults; storage failure leaves folding usable", () => {
  for (const initialCollapsed of [[2, 2], [-1], ["2"], [NaN], {}, Array(513).fill(0)]) {
    const f = fixture(), c = f.mount({ initialCollapsed }); assert.deepEqual(c.snapshot(), [5, 8]); assert.equal(f.a.expanded, true); c.dispose();
  }
  const f = fixture(), c = f.mount({ onUserChange() { throw Error("quota"); } });
  assert.doesNotThrow(() => f.a.summary.emit("click")); assert.equal(f.a.expanded, false); assert.deepEqual(c.snapshot(), [2, 5, 8]);
});

test("unmapped HTML, noncollapsible callouts and footnote-owned details do not acquire persistence", () => {
  const f = fixture(), html = f.element("details", "callout is-collapsible"); f.section.append(html);
  f.b.node.classList.remove("is-collapsible"); const footnotes = f.element("section", "footnotes"); f.section.append(footnotes); footnotes.append(f.nested.node);
  const inventory = f.inventory(); assert.equal(inventory.message, null); assert.deepEqual(inventory.entries.map(entry => entry.line), [2]);
  const c = f.mount({}, inventory); assert.equal(c.includes(html), false); assert.equal(c.includes(f.b.node), false); assert.equal(c.includes(f.nested.node), false);
});

test("ambiguous source owners, unsupported header grammar and changed structural mappings refuse capture", () => {
  for (const mutate of [f => { f.b.node.dataset.sourceLine = "2"; }, f => { f.a.node.dataset.callout = "other"; }, f => { f.a.node.dataset.sourceLine = "-1"; }, f => { f.a.summary.tagName = "SUMMARY"; }, f => f.a.node.append(f.element("div"))]) {
    const f = fixture(); mutate(f); const inventory = f.inventory(); assert.ok(inventory.message); assert.deepEqual(inventory.entries, []); assert.equal(f.mount({}, inventory).isDisposed, true);
  }
});

test("changed view/source/root or replaced/remapped/adopted originals retire held actions before persistence", () => {
  for (const mutate of [f => f.invalidate(), f => { f.a.node.dataset.sourceLine = "3"; }, f => f.nested.node.remove(), f => { f.a.summary.tagName = "SUMMARY"; }, f => { f.root.ownerDocument = {}; }, f => { f.a.body.classList.remove("callout-content"); }]) {
    const f = fixture(), writes = [], c = f.mount({ onUserChange: lines => writes.push(lines) }); mutate(f); f.a.summary.emit("click");
    assert.equal(c.isDisposed, true); assert.deepEqual(writes, []); assert.equal(f.a.summary.dataset.readingCalloutToggle, undefined); assert.equal(f.observers[0].disconnected, true);
  }
});

test("postprocessor replacement cannot acquire the captured owner's search or collapse authority", () => {
  const f = fixture(), inventory = f.inventory(), replacement = f.element("details", "callout is-collapsible", 2);
  f.a.node.remove(); f.section.append(replacement); const c = f.mount({}, inventory); assert.equal(c.isDisposed, true); assert.equal(c.includes(replacement), false);
  assert.equal(replacement.children.length, 0); assert.equal(replacement.classList.contains("is-collapsed"), false);
});

test("cleanup is idempotent, restores Markdown defaults and makes delayed toggle callbacks inert", () => {
  const f = fixture(), writes = [], c = f.mount({ initialCollapsed: [2], onUserChange: lines => writes.push(lines) });
  assert.equal(f.a.expanded, false); assert.equal(f.b.expanded, true); c.dispose(); c.dispose(); f.a.node.emit("toggle"); f.b.summary.emit("click");
  assert.equal(f.a.expanded, true); assert.equal(f.b.expanded, false); assert.equal(f.nested.expanded, false); assert.deepEqual(writes, []);
});

test("source and DOM budgets refuse before unbounded traversal and preference payloads stay detached", () => {
  assert.ok(model.captureReadingCallouts({ get childElementCount() { throw Error("must not inspect DOM"); } }, "x".repeat(model.MAX_READING_CALLOUT_SOURCE + 1)).message);
  assert.ok(model.captureReadingCallouts({ childElementCount: model.MAX_READING_CALLOUT_NODES + 1, get ownerDocument() { throw Error("must not walk"); } }, "").message);
  const raw = [8, 2, 99], result = model.readingCalloutState(raw, [2, 5, 8]); assert.deepEqual(result, [2, 8]); result.push(5); assert.deepEqual(raw, [8, 2, 99]);
});

test("DIV title dispatch waits for descendant cancellation, while its original chevron acts immediately", () => {
  const f = fixture(), writes = [], c = f.mount({ onUserChange: lines => writes.push(lines) });
  const cancelled = f.a.summary.emit("click", { flush: false });
  assert.equal(f.a.expanded, true); assert.equal(f.animations.length, 0); cancelled.preventDefault(); f.flush();
  assert.equal(f.a.expanded, true); assert.deepEqual(writes, []);
  f.a.summary.emit("click", { flush: false }); assert.equal(f.a.expanded, true); f.flush(); assert.equal(f.a.expanded, false);
  f.a.summary.emit("click", { target: f.a.fold, flush: false }); assert.equal(f.a.expanded, true); assert.deepEqual(writes, [[2, 5, 8], [5, 8]]);
  f.b.summary.emit("click", { flush: false }); c.dispose(); f.flush(); assert.equal(f.b.expanded, false); assert.equal(f.timers.size, 0);
});

test("trusted Enter and armed Space retain keyboard folding without repeated or untrusted activation", () => {
  const f = fixture(), writes = [], c = f.mount({ onUserChange: lines => writes.push(lines) }); f.a.summary.focus();
  for (const fields of [{ isComposing: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
    assert.equal(f.a.summary.emit("keydown", { key: "Enter", ...fields }).defaultPrevented, false); assert.equal(writes.length, 0);
  }
  assert.equal(f.a.summary.emit("keydown", { key: "Enter" }).defaultPrevented, true); assert.equal(f.a.expanded, false);
  f.a.summary.emit("keydown", { key: "Enter", repeat: true }); f.a.summary.emit("keydown", { key: "Enter", isTrusted: false }); assert.equal(writes.length, 1);
  f.a.summary.emit("keydown", { key: " " }); assert.equal(f.a.expanded, false);
  f.a.summary.emit("keyup", { key: " " }); assert.equal(f.a.expanded, true); assert.equal(writes.length, 2);
  f.a.summary.emit("keyup", { key: " " }); assert.equal(writes.length, 2);
  f.a.summary.emit("keydown", { key: " " }); f.a.summary.emit("blur"); f.a.summary.emit("keyup", { key: " " }); assert.equal(writes.length, 2);
  c.dispose(); assert.equal(f.a.summary.listeners.get("keydown").length, 0); assert.equal(f.a.summary.listeners.get("keyup").length, 0);
});

test("Reading callouts reject modified and composing Space releases and retire the armed gesture", async t => {
  for (const flag of ["isComposing", "ctrlKey", "metaKey", "altKey"]) {
    await t.test(flag, () => {
      const f = fixture(), writes = [], controller = f.mount({ onUserChange: lines => writes.push(lines) });
      f.a.summary.focus();
      assert.equal(f.a.summary.emit("keydown", { key: " " }).defaultPrevented, true);
      assert.equal(f.a.expanded, true);
      assert.equal(f.a.summary.emit("keyup", { key: " ", [flag]: true }).defaultPrevented, false);
      assert.equal(f.a.expanded, true, "a refused release cannot change the rendered fold");
      assert.deepEqual(writes, [], "a refused release cannot persist fold intent");
      f.a.summary.emit("keyup", { key: " " });
      assert.equal(f.a.expanded, true, "the refused release retires the previous Space arm");
      f.a.summary.emit("keydown", { key: " " }); f.a.summary.emit("keyup", { key: " " });
      assert.equal(f.a.expanded, false, "a fresh ordinary Space gesture still folds");
      assert.deepEqual(writes, [[2, 5, 8]]);
      controller.dispose();
    });
  }
});

test("original 100ms box animations clip the body, settle visibility and clear every transient owner", async () => {
  const f = fixture(), writes = [], c = f.mount({ onUserChange: lines => writes.push(lines) }); f.a.summary.emit("click");
  const collapse = f.animations[0];
  assert.deepEqual(collapse.options, { duration: 100, easing: "cubic-bezier(.02, .01, .47, 1)", fill: "forwards" });
  assert.deepEqual(collapse.frames, [
    { minHeight: "120px", height: "120px", paddingTop: "4px", paddingBottom: "6px", marginTop: "8px", marginBottom: "10px" },
    { minHeight: "0px", height: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", marginBottom: "0px" },
  ]);
  assert.equal(f.a.body.style.getPropertyValue("overflow-y"), "clip"); assert.equal(f.a.body.inert, true); assert.equal(f.a.summary.getAttribute("aria-expanded"), "false");
  collapse.finish(); await Promise.resolve(); assert.equal(collapse.cancelled, true); assert.equal(f.a.body.style.getPropertyValue("display"), "none");
  assert.equal(f.a.body.style.getPropertyValue("overflow-y"), ""); assert.equal(f.mediaListeners.size, 0); assert.equal(f.timers.size, 0); assert.equal(writes.length, 1);
  f.a.summary.emit("click"); const expand = f.animations[1]; assert.equal(expand.options.easing, "cubic-bezier(.3, .2, .5, 1)");
  assert.equal(expand.frames[0].height, "0px"); assert.equal(expand.frames[1].height, "120px"); assert.equal(f.a.body.inert, false);
  f.flush(150); assert.equal(expand.cancelled, true); assert.equal(f.a.body.style.getPropertyValue("display"), ""); assert.equal(f.a.body.style.getPropertyValue("overflow-y"), "");
  assert.equal(f.mediaListeners.size, 0); assert.equal(f.timers.size, 0); c.dispose();
});

test("rapid opposite toggles cancel old completions and never turn temporary reveal into persisted intent", async () => {
  const f = fixture(), writes = [], c = f.mount({ onUserChange: lines => writes.push(lines) });
  f.a.summary.emit("click"); const first = f.animations.at(-1); f.a.summary.emit("click"); const second = f.animations.at(-1); f.a.summary.emit("click");
  assert.equal(first.cancelled, true); assert.equal(second.cancelled, true); first.finish(); second.finish(); await Promise.resolve();
  assert.equal(f.a.expanded, false); assert.deepEqual(c.snapshot(), [2, 5, 8]); assert.equal(f.a.body.inert, true);
  c.reveal(f.target); assert.equal(f.a.expanded, true); assert.equal(f.nested.expanded, true); assert.deepEqual(c.snapshot(), [2, 5, 8]); assert.equal(writes.length, 3);
  f.flush(200); for (const animation of f.animations) animation.finish(); await Promise.resolve();
  assert.equal(f.a.expanded, true); assert.equal(f.a.body.style.getPropertyValue("display"), ""); assert.equal(f.timers.size, 0); assert.equal(f.mediaListeners.size, 0); c.dispose();
});

test("reduced motion before and during a transition settles directly and preserves original inline styles", () => {
  const f = fixture(); f.a.body.style.setProperty("display", "grid", "important"); f.a.body.style.setProperty("overflow-y", "scroll", "important");
  f.media.matches = true; const c = f.mount(); f.a.summary.emit("click"); assert.equal(f.animations.length, 0); assert.equal(f.a.body.style.getPropertyValue("display"), "none");
  f.a.summary.emit("click"); assert.equal(f.a.body.style.getPropertyValue("display"), "grid"); assert.equal(f.a.body.style.getPropertyPriority("display"), "important");
  f.media.matches = false; f.a.summary.emit("click"); assert.equal(f.mediaListeners.size, 1);
  f.media.matches = true; for (const listener of [...f.mediaListeners]) listener();
  assert.equal(f.animations[0].cancelled, true); assert.equal(f.timers.size, 0); assert.equal(f.mediaListeners.size, 0); c.dispose();
  assert.equal(f.a.body.style.getPropertyValue("display"), "grid"); assert.equal(f.a.body.style.getPropertyValue("overflow-y"), "scroll"); assert.equal(f.a.body.style.getPropertyPriority("overflow-y"), "important");
});

test("unavailable animations, clipped offscreen bodies and scaled viewport bounds keep the original terminal behavior", () => {
  for (const animate of [undefined, () => { throw Error("animation unavailable"); }]) {
    const f = fixture(); f.a.body.animate = animate; const c = f.mount(); f.a.summary.emit("click");
    assert.equal(f.a.expanded, false); assert.equal(f.a.body.style.getPropertyValue("display"), "none"); assert.equal(f.a.body.style.getPropertyValue("overflow-y"), ""); assert.equal(f.timers.size, 0); c.dispose();
  }
  const f = fixture(); f.a.body.height = 800; f.a.body.top = -20; const c = f.mount(); f.a.summary.emit("click"); assert.equal(f.animations.length, 0); c.dispose();
  const g = fixture(); g.a.body.top = 300; g.a.body.rectHeight = 240; const d = g.mount(); g.a.summary.emit("click"); assert.equal(g.animations[0].frames[0].height, "50px"); d.dispose();
});

test("disconnect, replaced bodies and stale owners cancel pending motion without styling replacements or persisting late work", async () => {
  for (const change of [f => f.disconnect(), f => f.invalidate(), f => { f.a.body.remove(); f.a.node.append(f.element("div", "callout-content")); }]) {
    const f = fixture(), writes = [], c = f.mount({ onUserChange: lines => writes.push(lines) }); f.a.summary.emit("click"); const animation = f.animations[0];
    change(f); f.observers[0].callback(); c.includes(f.a.node); animation.finish(); f.flush(200); await Promise.resolve();
    assert.equal(c.isDisposed, true); assert.equal(animation.cancelled, true); assert.equal(f.a.body.style.getPropertyValue("overflow-y"), ""); assert.equal(f.timers.size, 0); assert.equal(f.mediaListeners.size, 0); assert.equal(writes.length, 1);
    if (f.a.node.children[1] !== f.a.body) assert.equal(f.a.node.children[1].style.getPropertyValue("display"), "");
  }
});

test("local DIV controls and output expansion never gain main markers, bulk, search or persistence authority", () => {
  const f = fixture(), writes = []; f.root.classList.add("markdown-preview-view"); f.root.classList.add("markdown-renderer-fragment");
  assert.equal(f.inventory().entries.length, 0);
  const inventory = model.captureReadingCallouts(f.section, f.source, { local: true }), c = f.mount({ local: true, onUserChange: lines => writes.push(lines) }, inventory);
  assert.equal(f.a.summary.dataset.localCalloutToggle, "2"); assert.equal(f.a.summary.dataset.readingCalloutToggle, undefined); assert.equal(c.canSetAll(), false); assert.equal(c.includes(f.a.node), false);
  assert.equal(c.expandLocal(), 3); assert.equal(f.nested.expanded, true); assert.deepEqual(c.snapshot(), [5, 8]);
  f.a.summary.emit("click"); assert.equal(f.a.expanded, false); assert.deepEqual(writes, []); c.dispose(); assert.equal(f.a.summary.dataset.localCalloutToggle, undefined);
});

test("explicit renderer-owned footnote chrome folds locally without borrowing unsupported raw note coordinates", () => {
  const f = fixture(), footnotes = f.element("section", "footnotes"); f.section.append(footnotes); footnotes.append(f.b.node);
  f.b.node.dataset.sourceLine = "999"; // A footnote's rendered first line is not a raw top-level quote header.
  assert.deepEqual(f.inventory().entries.map(entry => entry.line), [2, 5]);
  const inventory = model.captureLocalReadingCallouts(f.section, [f.b.node]); assert.equal(inventory.message, null);
  const c = f.mount({ local: true }, inventory); f.b.summary.emit("click"); assert.equal(f.b.expanded, true);
  assert.equal(f.b.summary.dataset.localCalloutToggle, "999"); assert.equal(f.b.summary.dataset.readingCalloutToggle, undefined); assert.equal(c.canSetAll(), false); c.dispose();
  const replacement = f.element("div", "callout is-collapsible", 999); footnotes.append(replacement);
  assert.ok(model.captureLocalReadingCallouts(f.section, [replacement]).message);
});

test("an adopted window cannot receive stale timer cancellation and later plugin styles remain its own", () => {
  const f = fixture(), c = f.mount(); f.a.summary.emit("click");
  f.a.body.style.setProperty("display", "flex"); f.a.body.style.setProperty("overflow-y", "scroll");
  f.a.body.inert = false; f.a.summary.setAttribute("aria-expanded", "plugin");
  f.document.defaultView = { ...f.document.defaultView, clearTimeout() { throw Error("foreign timer owner"); } };
  assert.doesNotThrow(() => c.dispose()); assert.equal(f.timers.size, 0); assert.equal(f.animations[0].cancelled, true);
  assert.equal(f.a.body.style.getPropertyValue("display"), "flex"); assert.equal(f.a.body.style.getPropertyValue("overflow-y"), "scroll");
  assert.equal(f.a.body.inert, false); assert.equal(f.a.summary.getAttribute("aria-expanded"), "plugin");
});

test("same-valued important plugin overrides survive animation completion and owner disposal", async () => {
  const f = fixture(), c = f.mount(); f.a.summary.emit("click"); const animation = f.animations[0];
  f.a.body.style.setProperty("overflow-y", "clip", "important");
  f.a.body.style.setProperty("display", "none", "important");
  animation.finish(); await Promise.resolve();
  assert.equal(f.a.body.style.getPropertyValue("overflow-y"), "clip"); assert.equal(f.a.body.style.getPropertyPriority("overflow-y"), "important");
  assert.equal(f.a.body.style.getPropertyValue("display"), "none"); assert.equal(f.a.body.style.getPropertyPriority("display"), "important"); c.dispose();
  assert.equal(f.a.body.style.getPropertyValue("overflow-y"), "clip"); assert.equal(f.a.body.style.getPropertyPriority("overflow-y"), "important");
  assert.equal(f.a.body.style.getPropertyValue("display"), "none"); assert.equal(f.a.body.style.getPropertyPriority("display"), "important");
  const g = fixture(), d = g.mount(); g.a.summary.emit("click"); g.a.body.style.setProperty("overflow-y", "clip", "important");
  d.dispose(); assert.equal(g.a.body.style.getPropertyPriority("overflow-y"), "important"); assert.equal(g.timers.size, 0); assert.equal(g.animations[0].cancelled, true);
  const h = fixture(), e = h.mount(); h.a.summary.emit("click"); h.flush(150);
  assert.equal(h.a.body.style.getPropertyValue("display"), "none"); h.a.body.style.setProperty("display", "none", "important"); e.dispose();
  assert.equal(h.a.body.style.getPropertyValue("display"), "none"); assert.equal(h.a.body.style.getPropertyPriority("display"), "important");
});
