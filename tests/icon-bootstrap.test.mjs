import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";
import { transform } from "esbuild";
const source = await readFile(new URL("../client/editor-host.ts", import.meta.url), "utf8");
const start = source.indexOf("export async function initialize("), end = source.indexOf("\nfunction initializeHost(", start);
assert.ok(start >= 0 && end > start, "The actual asynchronous entry and synchronous host constructor boundary exist");
const compiled = (await transform(source.slice(start, end).replace(/^export\s+/, ""), { loader: "ts", target: "es2022" })).code;
function gate(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}}
function fixture(loadBuiltinIcons,initializeVaultResources=async()=>{}){const calls=[],context=vm.createContext({application:null,initializing:false,loadBuiltinIcons,initializeVaultResources,initializeHost(parent,dotNet){calls.push({parent,dotNet});context.application={parent,dotNet}}});const initialize=vm.runInContext(compiled+"\ninitialize",context);return{context,initialize,calls}}
test("resource worker setup settles before plugins can use synchronous resource URL methods",async()=>{
  const hold=gate(),f=fixture(async()=>{},()=>hold.promise),opening=f.initialize({},{});
  await Promise.resolve();assert.equal(f.context.initializing,true);assert.equal(f.context.application,null);assert.deepEqual(f.calls,[]);
  hold.resolve();await opening;assert.equal(f.calls.length,1);assert.equal(f.context.initializing,false);
});
test("the actual initializer awaits core icon assets before constructing any editor host",async()=>{
  const hold=gate(),f=fixture(()=>hold.promise),parent={},dotNet={};const opening=f.initialize(parent,dotNet);
  assert.equal(f.context.initializing,true);assert.equal(f.context.application,null);assert.deepEqual(f.calls,[]);
  hold.resolve();await opening;assert.equal(f.calls.length,1);assert.equal(f.calls[0].parent,parent);assert.equal(f.calls[0].dotNet,dotNet);assert.equal(f.context.initializing,false);
});
test("two concurrent initialization requests cannot construct duplicate apps while assets load",async()=>{
  const hold=gate(),f=fixture(()=>hold.promise),first=f.initialize({},{});await assert.rejects(f.initialize({},{}),/already has an editor host/);assert.deepEqual(f.calls,[]);
  hold.resolve();await first;await assert.rejects(f.initialize({},{}),/already has an editor host/);assert.equal(f.calls.length,1);
});
test("a rejected icon load leaves no partial app and releases the initializer guard for a later attempt",async()=>{
  const problem=Error("Missing icon catalog"),hold=gate();let attempts=0;const f=fixture(()=>++attempts===1?hold.promise:Promise.resolve());
  const opening=f.initialize({},{});hold.reject(problem);await assert.rejects(opening,e=>e===problem);assert.equal(f.context.application,null);assert.equal(f.context.initializing,false);assert.deepEqual(f.calls,[]);
  await f.initialize({},{});assert.equal(f.calls.length,1);assert.equal(attempts,2);
});
