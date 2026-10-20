import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

let directory, installStatusBarLayout;
const originalObserver = globalThis.ResizeObserver;
before(async () => {
  directory = await mkdtemp(resolve(".runtime/status-bar-layout-tests-"));
  const outfile = join(directory, "layout.mjs");
  await build({ entryPoints: ["client/status-bar-layout.ts"], outfile, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
  ({ installStatusBarLayout } = await import(pathToFileURL(outfile)));
});
beforeEach(() => { globalThis.ResizeObserver = FakeObserver; FakeObserver.instances.length = 0; });
after(async () => {
  if (originalObserver === undefined) { delete globalThis.ResizeObserver; } else { globalThis.ResizeObserver = originalObserver; }
  if (directory) { assert.equal(dirname(directory), resolve(".runtime")); assert.match(basename(directory), /^status-bar-layout-tests-/); await rm(directory, { recursive: true }); }
});

class FakeObserver {
  static instances = [];
  constructor(callback) { this.callback = callback; this.observed = []; this.disconnected = false; FakeObserver.instances.push(this); }
  observe(target) { this.observed.push(target); }
  disconnect() { this.disconnected = true; }
  resize() { this.callback([], this); }
}

function fixture({ height = 25, value = "", priority = "", footer = true } = {}) {
  const values = new Map(value ? [["--status-bar-height", { value, priority }]] : []), writes = [];
  const style = {
    getPropertyValue: name => values.get(name)?.value ?? "",
    getPropertyPriority: name => values.get(name)?.priority ?? "",
    setProperty(name, value, priority = "") { values.set(name, { value, priority }); writes.push([name, value, priority]); },
    removeProperty(name) { const before = values.get(name)?.value ?? ""; values.delete(name); writes.push([name, null]); return before; },
  };
  const listeners = new Set(), view = { addEventListener(type, callback) { assert.equal(type, "resize"); listeners.add(callback); }, removeEventListener(type, callback) { assert.equal(type, "resize"); listeners.delete(callback); } };
  const bar = { isConnected: true, height, getBoundingClientRect() { return { height: this.height }; } }, root = { style };
  const doc = { defaultView: view, documentElement: root, querySelector(selector) { assert.equal(selector, ".status-bar"); return footer ? bar : null; } };
  return { doc, bar, root, style, writes, listeners, resize: () => { for (const listener of [...listeners]) { listener(); } } };
}

test("the footer measurement publishes a conservative pixel height and observes the original element", () => {
  const f = fixture({ height: 26.25 }), stop = installStatusBarLayout(f.doc), observer = FakeObserver.instances[0];
  assert.equal(f.style.getPropertyValue("--status-bar-height"), "27px"); assert.deepEqual(observer.observed, [f.bar]); assert.equal(f.listeners.size, 1);
  stop();
});
test("wrapping and later unwrapping update the overlay height without replacing the footer or root", () => {
  const f = fixture(), root = f.root, bar = f.bar, stop = installStatusBarLayout(f.doc), observer = FakeObserver.instances[0];
  f.bar.height = 73; observer.resize(); assert.equal(f.style.getPropertyValue("--status-bar-height"), "73px");
  f.bar.height = 25; observer.resize(); assert.equal(f.style.getPropertyValue("--status-bar-height"), "25px"); assert.equal(f.root, root); assert.equal(f.bar, bar);
  stop();
});
test("equivalent pixel measurements do not repeatedly write the shared property", () => {
  const f = fixture({ height: 26.1 }), stop = installStatusBarLayout(f.doc), observer = FakeObserver.instances[0];
  f.bar.height = 26.7; observer.resize(); f.resize(); assert.equal(f.writes.length, 1);
  stop();
});
test("the window resize fallback still updates hosts without ResizeObserver", () => {
  delete globalThis.ResizeObserver;
  const f = fixture(), stop = installStatusBarLayout(f.doc); assert.equal(FakeObserver.instances.length, 0);
  f.bar.height = 52; f.resize(); assert.equal(f.style.getPropertyValue("--status-bar-height"), "52px"); stop(); assert.equal(f.listeners.size, 0);
});
test("disposal retires late notifications, removes listeners and restores a prior inline value and priority", () => {
  const f = fixture({ value: "42px", priority: "important" }), stop = installStatusBarLayout(f.doc), observer = FakeObserver.instances[0];
  stop(); const writes = f.writes.length; f.bar.height = 99; observer.resize(); f.resize();
  assert.equal(observer.disconnected, true); assert.equal(f.listeners.size, 0); assert.equal(f.writes.length, writes); assert.equal(f.style.getPropertyValue("--status-bar-height"), "42px"); assert.equal(f.style.getPropertyPriority("--status-bar-height"), "important");
  stop(); assert.equal(f.writes.length, writes);
});
test("a replacement installation retires the previous observer and restores the true original property on final disposal", () => {
  const f = fixture({ value: "40px" }), stopFirst = installStatusBarLayout(f.doc), first = FakeObserver.instances[0];
  f.bar.height = 71; const stopSecond = installStatusBarLayout(f.doc), second = FakeObserver.instances[1];
  assert.equal(first.disconnected, true); assert.equal(f.listeners.size, 1); assert.equal(f.style.getPropertyValue("--status-bar-height"), "71px");
  f.bar.height = 90; first.resize(); stopFirst(); assert.equal(f.style.getPropertyValue("--status-bar-height"), "71px"); second.resize(); assert.equal(f.style.getPropertyValue("--status-bar-height"), "90px");
  stopSecond(); assert.equal(f.style.getPropertyValue("--status-bar-height"), "40px");
});
test("cleanup does not overwrite a later owner's inline value", () => {
  const f = fixture(), stop = installStatusBarLayout(f.doc); f.style.setProperty("--status-bar-height", "88px", "important"); stop();
  assert.equal(f.style.getPropertyValue("--status-bar-height"), "88px"); assert.equal(f.style.getPropertyPriority("--status-bar-height"), "important");
});
test("a document without the footer is left untouched", () => {
  const f = fixture({ footer: false }), stop = installStatusBarLayout(f.doc); assert.equal(f.writes.length, 0); assert.equal(f.listeners.size, 0); assert.equal(FakeObserver.instances.length, 0); stop();
});
test("disconnected or invalid observations cannot overwrite an accepted height; hidden zero-height footers are valid", () => {
  const f = fixture(), stop = installStatusBarLayout(f.doc), observer = FakeObserver.instances[0];
  for (const value of [NaN, Infinity, -1]) { f.bar.height = value; observer.resize(); assert.equal(f.style.getPropertyValue("--status-bar-height"), "25px"); }
  f.bar.height = 89; f.bar.isConnected = false; observer.resize(); assert.equal(f.style.getPropertyValue("--status-bar-height"), "25px");
  f.bar.isConnected = true; f.bar.height = 0; observer.resize(); assert.equal(f.style.getPropertyValue("--status-bar-height"), "0px"); stop();
});
