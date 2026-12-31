import assert from "node:assert/strict";
import {after,before,test} from "node:test";
import {mkdir,mkdtemp,rm} from "node:fs/promises";
import {join,relative} from "node:path";
import {pathToFileURL} from "node:url";
import {build} from "esbuild";
import {root} from "./host.mjs";

let directory,client,active;
const transport={metadataIncludesSnapshot:true,chooseDirectory:async()=>null,getVaultChoices:()=>({supported:true,recent:[]}),request:(...args)=>active.request(...args)};
before(async()=>{
  await mkdir(join(root,".runtime"),{recursive:true});directory=await mkdtemp(join(root,".runtime","metadata-snapshot-tests-"));const entry=join(directory,"client.mjs");
  await build({stdin:{contents:'export {Vault} from "./client/vault"; export {MetadataCache} from "./client/metadata"; export {configureBrowserHost} from "./client/contracts";',resolveDir:root,loader:"ts"},outfile:entry,bundle:true,platform:"node",format:"esm",packages:"external",logLevel:"silent"});
  client=await import(pathToFileURL(entry).href);client.configureBrowserHost(transport);
});
after(async()=>{if(directory){assert.match(relative(join(root,".runtime"),directory),/^metadata-snapshot-tests-[^\\/]+$/);await rm(directory,{recursive:true,force:true})}});

function fixture(t,{capability=true,embedded=true,readOnly=false,concurrent=false}={}){
  const rootPath=readOnly?"github-vault:one":"browser-vault:one";
  const file={path:"Note.md",name:"Note.md",basename:"Note",extension:"md",stat:{ctime:0,mtime:1,size:8}};
  const snapshot={root:rootPath,name:"One",files:[file],folders:[],plugins:[],...(readOnly?{readOnly:true}:{})};
  const state={calls:[],callbacks:[],snapshot,payload:{root:rootPath,revision:1,documents:[{file,content:"# Ready\n",version:"version-1",hasBom:false}],errors:[],...(embedded?{snapshot}:{})}};
  let release;const metadataGate=new Promise(r=>release=r);
  state.request=async path=>{
    state.calls.push(path);
    if(path.startsWith("/api/metadata/documents")){if(concurrent)await metadataGate;return{status:200,value:structuredClone(state.payload)}}
    assert.equal(path,"/api/vault");release();return{status:200,value:structuredClone(state.snapshot)};
  };
  active=state;transport.metadataIncludesSnapshot=capability;
  const app={changingVault:false,notifyEditor:async()=>{},dotNet:{invokeMethodAsync:async(...args)=>state.callbacks.push(args)},workspace:{sessions:new Map(),acceptExternalDocuments(){}}};
  app.vault=new client.Vault(async()=>{});app.vault.setSnapshot(snapshot);const cache=app.metadataCache=new client.MetadataCache(app);
  t.after(()=>cache.pause());return{app,cache,state,rootPath};
}

test("the capable browser reuses one complete metadata inventory for its model and real UI callback",async t=>{
  const {cache,state,rootPath}=fixture(t);await cache.initialize(rootPath);
  assert.equal(state.calls.length,1);assert.match(state.calls[0],/^\/api\/metadata\/documents\?/);
  assert.deepEqual(state.callbacks,[["OnBrowserVaultSnapshotChanged",state.snapshot]]);
  assert.equal(cache.getDocuments().length,1);assert.equal(cache.getDocuments()[0].text,"# Ready\n");
});
test("a capable host that omits its embedded snapshot falls back to a fresh inventory and legacy notification",async t=>{
  const {cache,state,rootPath}=fixture(t,{embedded:false});await cache.initialize(rootPath);
  assert.equal(state.calls.length,2);assert.equal(state.calls[1],"/api/vault");assert.deepEqual(state.callbacks,[["OnVaultFilesChanged"]]);
});
test("hosts without the capability retain concurrent metadata/inventory reads",{timeout:5000},async t=>{
  const {cache,state,rootPath}=fixture(t,{capability:false,embedded:false,concurrent:true});await cache.initialize(rootPath);
  assert.equal(cache.error,null);assert.equal(state.calls.length,2);assert.deepEqual(state.callbacks,[["OnVaultFilesChanged"]]);
});
test("a stale embedded snapshot never changes the current vault model or notifies its UI",async t=>{
  const {app,cache,state,rootPath}=fixture(t);await cache.initialize(rootPath);const callbacks=state.callbacks.length;
  state.payload.snapshot={...state.snapshot,root:"browser-vault:other",files:[]};
  await assert.rejects(cache.refresh(),/vault changed while its metadata was loading/i);
  assert.equal(state.callbacks.length,callbacks);assert.equal(app.vault.rootPath,rootPath);assert.equal(cache.getDocuments().length,1);
});
test("read-only sources retain their ordinary inventory and UI path despite the local browser capability",async t=>{
  const {cache,state,rootPath}=fixture(t,{readOnly:true});await cache.initialize(rootPath);
  assert.equal(state.calls.length,2);assert.deepEqual(state.callbacks,[["OnVaultFilesChanged"]]);
});
