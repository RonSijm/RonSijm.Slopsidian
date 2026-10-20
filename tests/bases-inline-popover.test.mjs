import assert from "node:assert/strict";
import { test } from "node:test";
import { loadInlineApi, createInlineFixture, createDocument, sampleSource } from "./bases-inline-dom-fixture.mjs";
const api = await loadInlineApi(null, 'export {BaseInlinePopover} from "./client/bases-inline-popover";export {planBaseViewConfiguration} from "./client/bases-view-configuration"');
function fixture(t, page) {
  const f = createInlineFixture(t, api, { title: "Actor", render() {} }), anchor = f.doc.createElement("button"), other = f.doc.createElement("button"), closed = [], reports = [];
  f.doc.body.append(anchor, other); let current = true;
  const popup = new api.BaseInlinePopover({ anchor, context: f.context, current: () => current, closed(reason) { closed.push(reason); if (reason === "dispose") f.context.dispose(); else void f.context.close(); }, report(error) { reports.push(error); } }, page);
  t.after(() => popup.close("dispose"));
  return Object.assign(f, { anchor, other, popup, closed, reports, retireOwner() { current = false; } });
}
function inputPage(title, mounted, beforeClose) {
  return { title, render(host) { const input = host.document.createElement("input"); input.dataset.testInput = title; host.contentEl.append(input); mounted(host, input); }, beforeClose };
}
test("Root is nonmodal and anchored; child Back returns to the same root input and selection", t => {
  let root, child; const f = fixture(t, inputPage("Root", (host, input) => { root = { host, input }; }));
  assert.equal(f.popup.element.getAttribute("aria-modal"), null); assert.equal(f.popup.element.querySelector(".bases-inline-page-heading").hidden, true);
  root.input.value = "draft"; root.input.setSelectionRange(1, 3); root.host.push(inputPage("Child", (host, input) => { child = { host, input }; }));
  assert.equal(root.host.contentEl.hidden, true); assert.equal(root.host.signal.aborted, false); assert.equal(f.doc.activeElement, child.input); assert.equal(f.popup.element.getAttribute("aria-label"), "Child");
  child.host.back(); assert.equal(child.host.signal.aborted, true); assert.equal(root.host.contentEl.hidden, false); assert.equal(f.doc.activeElement, root.input); assert.equal(root.input.value, "draft"); assert.equal(root.input.selectionStart, 1); assert.equal(root.input.selectionEnd, 3);
});
test("Replace retires exactly the top page and preserves the original Back focus", t => {
  let root, child, replacement; const order = [], f = fixture(t, inputPage("Root", (host, input) => { root = { host, input }; }));
  root.host.push(inputPage("Child", (host, input) => { child = { host, input }; }, reason => order.push([reason, child.host.signal.aborted])));
  child.host.replace(inputPage("Duplicate", (host, input) => { replacement = { host, input }; }));
  assert.deepEqual(order, [["switch", false]]); assert.equal(child.host.signal.aborted, true); assert.equal(root.host.signal.aborted, false); assert.equal(f.doc.activeElement, replacement.input);
  child.host.replace(inputPage("Held callback", () => assert.fail("Retired page rendered"))); assert.equal(f.popup.element.getAttribute("aria-label"), "Duplicate");
  replacement.host.back(); assert.equal(f.doc.activeElement, root.input); assert.equal(root.host.contentEl.hidden, false);
});
test("Unhandled Escape closes the complete stack and conditionally restores the anchor", t => {
  let root, child; const f = fixture(t, inputPage("Root", host => { root = host; })); root.push(inputPage("Child", (host, input) => { child = { host, input }; }));
  const event = child.input.fire("keydown", { key: "Escape" }); assert.equal(event.defaultPrevented, true); assert.deepEqual(f.closed, ["escape"]); assert.equal(f.doc.activeElement, f.anchor); assert.equal(root.signal.aborted, true); assert.equal(child.host.signal.aborted, true); assert.equal(f.anchor.getAttribute("aria-expanded"), "false");
});
test("an explicit page action restores its still-owned anchor after closing the focused page", t => {
  let host, input; const f = fixture(t, inputPage("Root", (value, node) => { host = value; input = node; })); assert.equal(f.doc.activeElement, input);
  host.close("outside"); assert.deepEqual(f.closed, ["outside"]); assert.equal(f.doc.activeElement, f.anchor); assert.equal(host.signal.aborted, true);
});
test("A page can consume Escape for Back; composing and prevented Escape remain local", t => {
  let root, child; const f = fixture(t, inputPage("Root", host => { root = host; })); root.push(inputPage("Child", (host, input) => { child = { host, input }; input.addEventListener("keydown", event => { if (event.key === "Escape" && !event.isComposing) { event.preventDefault(); host.back(); } }, { signal: host.signal }); }));
  child.input.fire("keydown", { key: "Escape", isComposing: true }); assert.equal(f.closed.length, 0); assert.equal(child.host.signal.aborted, false);
  child.input.fire("keydown", { key: "Escape" }); assert.equal(f.closed.length, 0); assert.equal(child.host.signal.aborted, true); assert.equal(f.popup.element.isConnected, true);
});
test("Only registered same-document menu portals and the exact anchor are inside", t => {
  let host; const f = fixture(t, inputPage("Root", value => { host = value; })), menu = f.doc.createElement("div"), item = f.doc.createElement("button"); menu.className = "menu"; menu.append(item); f.doc.body.append(menu); let closes = 0; host.ownOverlay(menu, () => { closes++; menu.remove(); });
  item.focus(); item.fire("pointerdown"); f.anchor.fire("pointerdown"); assert.equal(f.closed.length, 0);
  const foreign = f.doc.createElement("div"); foreign.className = "menu"; f.doc.body.append(foreign); foreign.fire("pointerdown"); assert.deepEqual(f.closed, ["outside"]); assert.equal(closes, 1); assert.equal(menu.isConnected, false);
});
test("Cross-document overlays are refused, while newer outside focus is preserved", t => {
  let host; const f = fixture(t, inputPage("Root", value => { host = value; })), foreign = createDocument();
  assert.throws(() => host.ownOverlay(foreign.doc.createElement("div"), () => {}), /another page/);
  f.other.focus(); assert.deepEqual(f.closed, ["outside"]); assert.equal(f.doc.activeElement, f.other);
});
test("Closing flushes before abort, drains the actual acknowledged save and rejects held callbacks", async t => {
  let host, input; const f = fixture(t, inputPage("Root", (value, node) => { host = value; input = node; }, reason => {
    assert.equal(host.signal.aborted, false); assert.equal(reason, "escape");
    host.mutate(snapshot => api.planBaseViewConfiguration(snapshot.source, snapshot.selected, { order: [...snapshot.model.view(snapshot.selected).order], sort: [], limit: "3" }));
  }));
  input.fire("keydown", { key: "Escape" }); await f.drain(); assert.equal(f.snapshot.model.view("Main").limit, 3); assert.equal(f.commits.length, 1);
  host.mutate(() => assert.fail("Retired callback planned a write")); await f.drain(); assert.equal(f.commits.length, 1);
});
test("Owner retirement on the next layout frame disposes without restoring focus", t => {
  let host; const f = fixture(t, inputPage("Root", value => { host = value; })); f.retireOwner(); f.popup.layout(); f.tick(16);
  assert.deepEqual(f.closed, ["dispose"]); assert.equal(host.signal.aborted, true); assert.notEqual(f.doc.activeElement, f.anchor); assert.equal(f.popup.element.isConnected, false);
});
test("Close releases capture listeners, resize work and owned portals exactly once", t => {
  const f = fixture(t, inputPage("Root", () => {})); f.popup.layout(); assert.ok(f.timers.size); f.popup.close("outside"); f.popup.close("escape"); assert.deepEqual(f.closed, ["outside"]); assert.equal(f.timers.size, 0);
  for (const name of ["pointerdown", "focusin", "scroll"]) assert.equal((f.doc.listeners.get(name) ?? []).filter(listener => !listener.signal?.aborted).length, 0);
  for (const name of ["resize", "blur"]) assert.equal((f.win.listeners.get(name) ?? []).filter(listener => !listener.signal?.aborted).length, 0);
});
test("A source conflict retains the mounted draft while refusing further source mutation", async t => {
  let host, input; const f = fixture(t, inputPage("Root", (value, node) => { host = value; input = node; })); input.value = "retained draft"; f.state.physical = { ...f.state.physical, version: "external" };
  host.mutate(snapshot => api.planBaseViewConfiguration(snapshot.source, snapshot.selected, { order: ["file.name"], sort: [], limit: "2" })); await f.drain();
  assert.equal(f.popup.element.isConnected, true); assert.equal(input.value, "retained draft"); assert.equal(f.doc.activeElement, input); assert.equal(f.commits.length, 0); assert.equal(f.state.data.source, sampleSource); assert.equal(f.context.current(), false); assert.match(f.popup.element.textContent, /changed/);
});
