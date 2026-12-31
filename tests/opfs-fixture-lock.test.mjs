import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {withOpfsFixtureLock} from "../tools/opfs-fixture-lock.mjs";

const deferred=()=>{let resolve;const promise=new Promise(ok=>resolve=ok);return{promise,resolve};};
function lockPort(){
  const queues=new Map(),calls=[];
  return{calls,request(name,run){calls.push(name);const next=(queues.get(name)??Promise.resolve()).then(run);queues.set(name,next.catch(()=>{}));return next;}};
}
const injected=locks=>vm.runInNewContext("("+withOpfsFixtureLock.toString()+")",{navigator:{locks}});

test("the actual serialized fixture read waits for a mounted vault writer before acquiring a File snapshot",async()=>{
  const locks=lockPort(),release=deferred(),started=deferred(),fixture={mounted:true,root:"opfs-owned"};let file="old",readCalled=false;
  const writer=locks.request("vault-dotnet:"+fixture.root,async()=>{file=null;started.resolve();await release.promise;file="committed";});await started.promise;
  const read=injected(locks)(fixture,async()=>{readCalled=true;assert.equal(file,"committed");return file;});await Promise.resolve();assert.equal(readCalled,false);
  release.resolve();await writer;assert.equal(await read,"committed");assert.deepEqual(locks.calls,["vault-dotnet:opfs-owned","vault-dotnet:opfs-owned"]);
});

test("an injected inventory retains its complete read scope while a same-root writer waits",async()=>{
  const locks=lockPort(),release=deferred(),started=deferred(),fixture={mounted:true,root:"inventory"},values=["first","second"];let wrote=false;
  const inventory=injected(locks)(fixture,async()=>{const first=values[0];started.resolve();await release.promise;return[first,values[1]];});await started.promise;
  const writer=locks.request("vault-dotnet:inventory",()=>{wrote=true;values[1]="changed";});await Promise.resolve();assert.equal(wrote,false);release.resolve();assert.deepEqual(await inventory,["first","second"]);await writer;assert.equal(wrote,true);
});

test("unmounted seed operations and environments without Web Locks preserve their direct result and error",()=>{
  const locks={request(){assert.fail("Unmounted seed operations do not acquire a mounted-vault lock");}};
  assert.equal(withOpfsFixtureLock({mounted:false},()=>17,locks),17);assert.equal(withOpfsFixtureLock({mounted:true,root:"root"},()=>23,null),23);
  const error=new Error("Original readback failure");assert.throws(()=>withOpfsFixtureLock({mounted:false},()=>{throw error;},locks),e=>e===error);
});

test("a failed read retains its exact error and releases its queue without locking another root",async()=>{
  const locks=lockPort(),release=deferred(),started=deferred(),fixture={mounted:true,root:"first"},error=new Error("Owned root retired");
  const failed=injected(locks)(fixture,async()=>{started.resolve();await release.promise;throw error;});await started.promise;
  const recovered=injected(locks)(fixture,()=>"next");assert.equal(await injected(locks)({mounted:true,root:"second"},()=>"independent"),"independent");
  const rejected=assert.rejects(failed,e=>e===error);release.resolve();await rejected;assert.equal(await recovered,"next");assert.deepEqual(locks.calls,["vault-dotnet:first","vault-dotnet:first","vault-dotnet:second"]);
});
