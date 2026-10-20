import assert from "node:assert/strict";
import { before, test } from "node:test";
import { build } from "esbuild";

let FileLinkUpdatePrompt;
before(async () => {
  const result = await build({ entryPoints: ["client/file-link-update.ts"], bundle: true, platform: "node", format: "esm", write: false, logLevel: "silent", plugins: [{ name: "record-modal-boundary", setup(build) {
    build.onResolve({ filter: /^\.\/ui$/ }, () => ({ path: "modal", namespace: "fixture" }));
    build.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({ contents: 'export class Modal { constructor(app) { this.app=app; this.containerEl=document.createElement("div"); this.contentEl=document.createElement("div"); this.containerEl.append(this.contentEl); } setTitle(title){this.title=title;return this;} open(){this.isOpen=true;} close(){if(!this.isOpen)return;this.isOpen=false;this.onClose?.();} }', loader: "js" }));
  } }] });
  ({ FileLinkUpdatePrompt } = await import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].text).toString("base64")));
});
class Element {
  dataset = {}; children = []; disabled = false; events = new Map();
  append(...children) { this.children.push(...children); }
  setAttribute() {}
  addEventListener(name, callback) { this.events.set(name, callback); }
  click() { if (!this.disabled) { this.events.get("click")?.(); } }
}
function fixture(write = async () => {}) {
  const original = globalThis.document;
  globalThis.document = { createElement: () => new Element() };
  let owned = true; const writes = [];
  const app = { vault: { setConfigAsync: async (key, value) => { writes.push([key, value]); await write(); } } };
  let prompt;
  try { prompt = new FileLinkUpdatePrompt(app, 2, () => owned); prompt.open(); } finally { globalThis.document = original; }
  const buttons = prompt.contentEl.children.at(-1).children;
  return { prompt, writes, buttons, choose: choice => buttons.find(button => button.dataset.fileLinkChoice === choice).click(), invalidate() { owned = false; } };
}
const turn = () => new Promise(resolve => setImmediate(resolve));

test("the native three choices keep one-time decisions separate from the saved preference", async () => {
  for (const [choice, expected] of [["once", true], ["never", false]]) {
    const f = fixture(); assert.equal(f.prompt.title, "Update links");
    assert.deepEqual(f.buttons.map(button => button.textContent), ["Always update", "Just once", "Do not update"]);
    f.choose(choice); assert.equal(await f.prompt.result, expected); assert.deepEqual(f.writes, []); assert.equal(f.prompt.isOpen, false);
  }
});
test("Always update awaits the versioned preference write and prevents duplicate decisions", async () => {
  let release; const f = fixture(() => new Promise(resolve => { release = resolve; }));
  let settled = false; f.prompt.result.then(() => { settled = true; });
  f.choose("always"); f.choose("always"); f.choose("never"); f.prompt.close(); await turn();
  assert.equal(settled, false); assert.equal(f.prompt.isOpen, true); assert.ok(f.buttons.every(button => button.disabled));
  assert.deepEqual(f.writes, [["alwaysUpdateLinks", true]]);
  release(); assert.equal(await f.prompt.result, true); assert.equal(f.prompt.isOpen, false);
});
test("a failed configuration write retains the prompt and allows a one-time decision", async () => {
  const f = fixture(async () => { throw new Error("version conflict"); });
  f.choose("always"); await turn(); assert.equal(f.prompt.isOpen, true);
  assert.equal(f.prompt.contentEl.children[2].textContent, "version conflict"); assert.ok(f.buttons.every(button => !button.disabled));
  f.choose("once"); assert.equal(await f.prompt.result, true); assert.equal(f.writes.length, 1);
});
test("closing the owned link prompt declines rewriting, while invalid ownership refuses the operation", async () => {
  const closed = fixture(); closed.prompt.close(); assert.equal(await closed.prompt.result, false); assert.deepEqual(closed.writes, []);
  for (const action of [f => f.choose("once"), f => f.choose("always"), f => f.prompt.close()]) {
    const f = fixture(); f.invalidate(); const rejected = assert.rejects(f.prompt.result, /changed.*No files were moved/);
    action(f); await rejected; assert.deepEqual(f.writes, []);
  }
});
test("ownership changes during Always update cannot authorize a file move", async () => {
  let release; const f = fixture(() => new Promise(resolve => { release = resolve; }));
  const rejected = assert.rejects(f.prompt.result, /changed/); f.choose("always"); f.invalidate(); release(); await rejected;
  assert.equal(f.prompt.isOpen, false); assert.equal(f.writes.length, 1);
});
test("owner cancellation settles an in-flight decision even when the preference transport is held", async () => {
  let release; const f = fixture(() => new Promise(resolve => { release = resolve; }));
  const rejected = assert.rejects(f.prompt.result, /changed/); f.choose("always"); f.prompt.cancel(); await rejected;
  release(); await turn(); assert.equal(f.prompt.isOpen, false);
});
