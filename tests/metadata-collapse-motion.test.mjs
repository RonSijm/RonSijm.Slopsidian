import assert from "node:assert/strict";
import { before, test } from "node:test";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

let Motion, duration;
before(async () => {
  const built = await build({ entryPoints: [fileURLToPath(new URL("../client/metadata-collapse-motion.ts", import.meta.url))],
    bundle: true, write: false, platform: "node", format: "esm", logLevel: "silent" });
  const module = await import("data:text/javascript;base64," + Buffer.from(built.outputFiles[0].contents).toString("base64"));
  Motion = module.MetadataCollapseMotion; duration = module.METADATA_COLLAPSE_DURATION;
});

function fixture({ connected = true, current = true, collapsed = false } = {}) {
  const timers = new Map(), animations = [], observers = [], mediaListeners = new Set(), measurements = [];
  let time = 0, serial = 0;
  const media = { matches: false, addEventListener(type, listener) { assert.equal(type, "change"); mediaListeners.add(listener); },
    removeEventListener(type, listener) { assert.equal(type, "change"); mediaListeners.delete(listener); } };
  const document = { activeElement: null, defaultView: null, documentElement: null };
  const window = document.defaultView = {
    innerHeight: 600, matchMedia(query) { assert.equal(query, "(prefers-reduced-motion: reduce)"); return media; },
    setTimeout(run, delay) { const id = ++serial; timers.set(id, { at: time + delay, run }); return id; },
    clearTimeout(id) { timers.delete(id); },
    getComputedStyle(node) { measurements.push({ hidden: node.hidden }); return { height: node.hidden ? "0px" : (node.height ?? 120) + "px",
      paddingTop: "4px", paddingBottom: "6px", marginTop: "8px", marginBottom: "10px", ...node.computed }; },
    MutationObserver: class {
      constructor(callback) { this.callback = callback; observers.push(this); }
      observe(target, options) { this.target = target; this.options = options; }
      disconnect() { this.disconnected = true; }
    },
  };
  const element = className => {
    const names = new Set(className.split(" ").filter(Boolean)), styles = new Map(), attributes = new Map();
    return { ownerDocument: document, children: [], parentElement: null, hidden: false, inert: false, scrollTop: 17,
      classList: { contains: name => names.has(name), toggle(name, value) { if (value) names.add(name); else names.delete(name); } },
      get className() { return [...names].join(" "); },
      style: { getPropertyValue: name => styles.get(name)?.value ?? "", getPropertyPriority: name => styles.get(name)?.priority ?? "",
        setProperty(name, value, priority = "") { styles.set(name, { value, priority }); }, removeProperty(name) { styles.delete(name); } },
      setAttribute(name, value) { attributes.set(name, String(value)); }, getAttribute(name) { return attributes.get(name) ?? null; },
      get isConnected() { return this === document.documentElement || Boolean(this.parentElement?.isConnected); },
      append(...nodes) { for (const node of nodes) { node.remove(); node.parentElement = this; this.children.push(node); } },
      remove() { if (this.parentElement) { this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1); this.parentElement = null; } },
      focus() { throw Error("Motion must not move focus"); }, scrollIntoView() { throw Error("Motion must not scroll the view"); },
      get offsetHeight() { return this.hidden ? 0 : this.height ?? 120; },
      getBoundingClientRect() { return { top: this.top ?? 80, height: this.hidden ? 0 : this.rectHeight ?? this.height ?? 120 }; },
      animate(frames, options) {
        let resolve, reject; const finished = new Promise((done, failed) => { resolve = done; reject = failed; });
        const animation = { frames, options, finished, cancelled: false, cancelCount: 0,
          finish() { resolve(); }, fail() { reject(Error("external cancellation")); },
          cancel() { this.cancelled = true; this.cancelCount++; reject(Error("cancelled")); } };
        animations.push(animation); return animation;
      },
    };
  };
  const root = document.documentElement = element("document"), parent = element("markdown-view-content"); root.append(parent);
  const container = element("metadata-container"), heading = element("metadata-properties-heading"), icon = element("collapse-indicator collapse-icon"), body = element("metadata-content");
  const rows = element("metadata-properties"), input = element("value"), add = element("metadata-add-button");
  heading.append(icon); rows.append(input); body.append(rows, add); container.append(heading, body); if (connected) parent.append(container);
  for (const node of [container, heading, icon]) node.classList.toggle("is-collapsed", collapsed);
  body.hidden = collapsed; heading.setAttribute("aria-expanded", String(!collapsed)); heading.setAttribute("aria-label", "Properties");
  document.activeElement = input;
  let owned = current;
  const controller = new Motion({ container, heading, icon, body }, () => owned);
  const advance = milliseconds => { time += milliseconds; for (let count = 0; count < 100; count++) {
    const next = [...timers].find(([, value]) => value.at <= time); if (!next) return;
    timers.delete(next[0]); next[1].run();
  } throw Error("Unbounded timers"); };
  const notify = () => { for (const observer of observers) if (!observer.disconnected) observer.callback(); };
  const reduce = () => { media.matches = true; for (const listener of [...mediaListeners]) listener(); };
  const resources = () => { assert.equal(timers.size, 0); assert.equal(mediaListeners.size, 0); assert.ok(observers.every(observer => observer.disconnected)); };
  return { controller, container, heading, icon, body, rows, input, add, parent, root, document, window, element,
    timers, animations, observers, media, mediaListeners, measurements, advance, notify, reduce, resources,
    invalidate() { owned = false; }, initialize(value = collapsed) { assert.equal(controller.synchronize(value), true); } };
}

test("passive first mount reconciles original semantics without motion, focus, scroll, inert or child changes", () => {
  for (const collapsed of [false, true]) {
    const f = fixture({ connected: false }), children = [...f.body.children], active = f.document.activeElement;
    f.body.inert = true; assert.equal(f.controller.synchronize(collapsed), true);
    assert.equal(f.body.hidden, collapsed); assert.equal(f.heading.getAttribute("aria-expanded"), String(!collapsed));
    for (const node of [f.container, f.heading, f.icon]) assert.equal(node.classList.contains("is-collapsed"), collapsed);
    assert.equal(f.heading.getAttribute("aria-label"), "Properties"); assert.equal(f.body.inert, true);
    assert.equal(f.document.activeElement, active); assert.equal(f.body.scrollTop, 17); assert.deepEqual(f.body.children, children);
    f.parent.append(f.container); assert.equal(f.controller.synchronize(collapsed), true);
    assert.equal(f.animations.length, 0); f.resources(); f.controller.dispose();
  }
});

test("collapse changes header state immediately, keeps the body rendered for 100ms and releases the WAAPI effect", async () => {
  const f = fixture(); f.initialize(); assert.equal(duration, 100); assert.equal(f.controller.animate(true), true);
  const animation = f.animations[0];
  assert.deepEqual(animation.options, { duration: 100, easing: "cubic-bezier(.02, .01, .47, 1)", fill: "forwards" });
  assert.deepEqual(animation.frames, [
    { minHeight: "120px", height: "120px", paddingTop: "4px", paddingBottom: "6px", marginTop: "8px", marginBottom: "10px" },
    { minHeight: "0px", height: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", marginBottom: "0px" },
  ]);
  assert.equal(f.body.hidden, false); assert.equal(f.heading.getAttribute("aria-expanded"), "false"); assert.equal(f.body.style.getPropertyValue("overflow-y"), "clip");
  animation.finish(); await Promise.resolve(); assert.equal(f.body.hidden, true); assert.equal(animation.cancelled, true);
  assert.equal(f.controller.isAnimating, false); assert.equal(f.body.style.getPropertyValue("overflow-y"), ""); f.resources();
});

test("expansion reveals before measuring and animates the same full box with the original expand easing", async () => {
  const f = fixture({ collapsed: true }); f.initialize(); f.controller.animate(false);
  assert.equal(f.body.hidden, false); assert.equal(f.measurements[0].hidden, false);
  const animation = f.animations[0]; assert.equal(animation.options.easing, "cubic-bezier(.3, .2, .5, 1)");
  assert.equal(animation.frames[0].height, "0px"); assert.equal(animation.frames[1].height, "120px");
  animation.finish(); await Promise.resolve(); assert.equal(f.body.hidden, false); f.resources();
});

test("ordinary same-target render reconciliation and repeated requests preserve a running transition", () => {
  const f = fixture(); f.initialize(); f.controller.animate(true); const animation = f.animations[0];
  for (let index = 0; index < 8; index++) { f.controller.synchronize(true); f.controller.animate(true); }
  assert.equal(f.animations.length, 1); assert.equal(animation.cancelled, false); assert.equal(f.body.hidden, false);
  f.advance(150); assert.equal(f.body.hidden, true); f.resources();
  f.controller.animate(true); assert.equal(f.animations.length, 1);
});

test("programmatic opposite reconciliation cancels motion and cannot be undone by its old promise or timer", async () => {
  const f = fixture(); f.initialize(); f.controller.animate(true); const old = f.animations[0];
  f.controller.synchronize(false); assert.equal(old.cancelled, true); assert.equal(f.body.hidden, false); f.resources();
  old.finish(); f.advance(1000); await Promise.resolve(); assert.equal(f.body.hidden, false); assert.equal(f.controller.collapsed, false);
});

test("rapid opposite toggles finalize the preceding endpoint and fence every stale completion", async () => {
  const f = fixture(); f.initialize(); f.controller.animate(true); const a = f.animations.at(-1);
  f.controller.animate(false); const b = f.animations.at(-1); f.controller.animate(true); const c = f.animations.at(-1);
  assert.equal(a.cancelled, true); assert.equal(b.cancelled, true); assert.equal(c.cancelled, false);
  a.finish(); b.finish(); await Promise.resolve(); assert.equal(f.body.hidden, false); assert.equal(f.heading.getAttribute("aria-expanded"), "false");
  c.finish(); await Promise.resolve(); assert.equal(f.body.hidden, true); f.resources();
});

test("reduced motion before and during a run settles directly without leaking listeners or timers", () => {
  const f = fixture(); f.initialize(); f.media.matches = true; f.controller.animate(true);
  assert.equal(f.animations.length, 0); assert.equal(f.body.hidden, true); f.resources();
  f.media.matches = false; f.controller.animate(false); assert.equal(f.mediaListeners.size, 1);
  f.reduce(); assert.equal(f.animations[0].cancelled, true); assert.equal(f.body.hidden, false); f.resources();
});

test("missing or throwing animation APIs retain exact final visibility and original inline box styles", () => {
  for (const animate of [undefined, () => { throw Error("unsupported"); }]) {
    const f = fixture(); f.body.animate = animate; f.body.style.setProperty("height", "141px", "important"); f.initialize();
    f.controller.animate(true); assert.equal(f.body.hidden, true); f.controller.animate(false); assert.equal(f.body.hidden, false);
    assert.equal(f.body.style.getPropertyValue("height"), "141px"); assert.equal(f.body.style.getPropertyPriority("height"), "important");
    assert.equal(f.body.style.getPropertyValue("overflow-y"), ""); f.resources();
  }
});

test("external WAAPI cancellation and a never-finishing effect both reach the requested endpoint", async () => {
  const f = fixture(); f.initialize(); f.controller.animate(true); f.animations[0].fail(); await Promise.resolve();
  assert.equal(f.body.hidden, true); f.resources();
  f.controller.animate(false); f.advance(149); assert.equal(f.controller.isAnimating, true); f.advance(1);
  assert.equal(f.body.hidden, false); assert.equal(f.animations[1].cancelled, true); f.resources();
});

test("the height uses visible viewport and scale while upper-clipped tall collapse skips animation", () => {
  const f = fixture(); f.body.top = 500; f.body.rectHeight = 240; f.initialize(); f.controller.animate(true);
  assert.equal(f.animations[0].frames[0].height, "50px"); f.controller.dispose(); f.resources();
  const g = fixture(); g.body.height = 800; g.body.top = -20; g.initialize(); g.controller.animate(true);
  assert.equal(g.animations.length, 0); assert.equal(g.body.hidden, true); g.resources();
});

test("unmeasurable heights use immediate visibility and zero/nonpixel box properties never invent animation values", () => {
  const f = fixture(); f.body.computed = { height: "auto" }; f.initialize(); f.controller.animate(true);
  assert.equal(f.animations.length, 0); assert.equal(f.body.hidden, true); f.resources();
  const g = fixture(); g.body.computed = { paddingTop: "0px", marginTop: "auto", marginBottom: "-4px" }; g.initialize(); g.controller.animate(true);
  assert.equal(Object.hasOwn(g.animations[0].frames[0], "paddingTop"), false); assert.equal(Object.hasOwn(g.animations[0].frames[0], "marginTop"), false);
  assert.equal(g.animations[0].frames[0].marginBottom, "-4px"); g.controller.dispose();
});

test("completion restores only owned overflow value and priority, preserving plugin overrides", async () => {
  const f = fixture(); f.body.style.setProperty("overflow-y", "scroll", "important"); f.initialize(); f.controller.animate(true);
  f.animations[0].finish(); await Promise.resolve(); assert.equal(f.body.style.getPropertyValue("overflow-y"), "scroll");
  assert.equal(f.body.style.getPropertyPriority("overflow-y"), "important"); f.controller.animate(false);
  f.body.style.setProperty("overflow-y", "clip", "important"); f.animations[1].finish(); await Promise.resolve();
  assert.equal(f.body.style.getPropertyValue("overflow-y"), "clip"); assert.equal(f.body.style.getPropertyPriority("overflow-y"), "important");
  f.controller.dispose(); assert.equal(f.body.style.getPropertyPriority("overflow-y"), "important"); f.resources();
});

test("stale file owners, disconnection, moved parents, replaced originals and changed realms revoke pending completion", async () => {
  for (const change of [f => f.invalidate(), f => f.container.remove(), f => { const parent = f.element("other"); f.root.append(parent); parent.append(f.container); },
    f => { f.body.remove(); f.container.append(f.element("metadata-content")); }, f => { f.heading.remove(); }, f => { f.icon.remove(); },
    f => { f.container.ownerDocument = {}; }, f => { f.document.defaultView = {}; }]) {
    const f = fixture(); f.initialize(); f.controller.animate(true); const animation = f.animations[0]; change(f); f.notify();
    animation.finish(); f.advance(200); await Promise.resolve();
    assert.equal(f.controller.isDisposed, true); assert.equal(animation.cancelled, true); assert.equal(f.body.hidden, false);
    assert.equal(f.body.style.getPropertyValue("overflow-y"), ""); f.resources(); assert.equal(f.controller.synchronize(false), false);
  }
});

test("late plugin visibility and semantic changes are not overwritten by an old completion", async () => {
  const f = fixture(); f.initialize(); f.controller.animate(false); f.controller.animate(true); f.body.hidden = true;
  f.animations[0].finish(); await Promise.resolve(); assert.equal(f.body.hidden, true); f.resources();
  const g = fixture(); g.initialize(); g.controller.animate(true); g.heading.setAttribute("aria-expanded", "plugin");
  g.animations[0].finish(); await Promise.resolve(); assert.equal(g.body.hidden, false); assert.equal(g.heading.getAttribute("aria-expanded"), "plugin"); g.resources();
});

test("disposal settles a current owner, leaves a stale owner alone and remains idempotent after all callbacks", async () => {
  const f = fixture(); f.initialize(); f.controller.animate(true); const animation = f.animations[0]; f.controller.dispose();
  assert.equal(f.body.hidden, true); assert.equal(f.controller.isDisposed, true); assert.equal(animation.cancelled, true); f.resources();
  f.controller.dispose(); animation.finish(); f.advance(500); await Promise.resolve(); assert.equal(f.body.hidden, true);
  assert.equal(f.controller.animate(false), false); assert.equal(f.controller.synchronize(false), false);
});

test("owner callback failure refuses mutation and the original window cancels its timers after adoption", () => {
  const f = fixture({ current: false }), classes = f.container.className;
  assert.equal(f.controller.synchronize(true), false); assert.equal(f.container.className, classes); assert.equal(f.body.hidden, false); f.resources();
  const h = fixture(), throwing = new Motion({ container: h.container, heading: h.heading, icon: h.icon, body: h.body }, () => { throw Error("Retired owner"); });
  assert.equal(throwing.synchronize(true), false); assert.equal(h.body.hidden, false); h.resources();
  const g = fixture(); g.initialize(); g.controller.animate(true);
  g.document.defaultView = { clearTimeout() { throw Error("Foreign window timer"); } };
  assert.doesNotThrow(() => g.controller.dispose()); assert.equal(g.body.hidden, false); g.resources();
});

test("motion preserves the focused control, original row children, inert and ancestor scroll boundaries", async () => {
  const f = fixture(), bodyChildren = [...f.body.children], rows = [...f.rows.children], active = f.document.activeElement;
  f.initialize(); f.controller.animate(true); f.controller.animate(false); f.animations.at(-1).finish(); await Promise.resolve(); f.controller.dispose();
  assert.equal(f.document.activeElement, active); assert.deepEqual(f.body.children, bodyChildren); assert.deepEqual(f.rows.children, rows);
  for (const node of [f.container, f.heading, f.body, f.rows]) assert.equal(node.scrollTop, 17); assert.equal(f.body.inert, false); f.resources();
});

test("an interrupted animation rechecks its owner before an opposite request can change semantics", () => {
  const f = fixture(); f.initialize(); f.controller.animate(true); const animation = f.animations[0], cancel = animation.cancel.bind(animation);
  animation.cancel = () => { cancel(); f.invalidate(); };
  assert.equal(f.controller.animate(false), false); assert.equal(f.controller.isDisposed, true);
  assert.equal(f.heading.getAttribute("aria-expanded"), "false"); assert.equal(f.body.hidden, false); assert.equal(f.animations.length, 1); f.resources();
});

test("a new per-file controller retires the previous body owner before acquiring transient style ownership", async () => {
  const f = fixture(); f.initialize(); f.controller.animate(true); const old = f.animations[0]; f.invalidate();
  const next = new Motion({ container: f.container, heading: f.heading, icon: f.icon, body: f.body }, () => true);
  assert.equal(f.controller.isDisposed, true); assert.equal(old.cancelled, true);
  next.synchronize(false); next.animate(true); const current = f.animations.at(-1);
  old.finish(); await Promise.resolve(); assert.equal(f.body.hidden, false); assert.equal(f.body.style.getPropertyValue("overflow-y"), "clip");
  current.finish(); await Promise.resolve(); assert.equal(f.body.hidden, true); assert.equal(f.body.style.getPropertyValue("overflow-y"), "");
  next.dispose(); f.resources();
});
