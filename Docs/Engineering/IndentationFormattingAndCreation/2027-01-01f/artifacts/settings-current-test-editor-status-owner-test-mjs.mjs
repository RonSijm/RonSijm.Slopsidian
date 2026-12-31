import assert from 'node:assert/strict';
import {before,after,afterEach,test} from 'node:test';
import {build} from 'esbuild';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {errorLogStub} from './error-log-stub.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),originalFetch=globalThis.fetch;let directory,feature;
before(async()=>{await mkdir(join(root,'.runtime'),{recursive:true});directory=await mkdtemp(join(root,'.runtime/editor-status-owner-'));const outfile=join(directory,'feature.mjs');await build({stdin:{contents:'export {CorePlugins} from "./client/core-plugins";export {Events} from "./client/events";',resolveDir:root},outfile,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:[errorLogStub]});feature=await import(pathToFileURL(outfile));});
afterEach(()=>{globalThis.fetch=originalFetch;});
after(async()=>{if(directory){assert.equal(resolve(directory,'..'),resolve(root,'.runtime'));assert.match(directory,/editor-status-owner-[^\\/]+$/);await rm(directory,{recursive:true});}});
function deferred(){let release,enter;return{promise:new Promise(r=>release=r),entered:new Promise(r=>enter=r),release:()=>release(),enter:()=>enter()};}
function fixture(id="editor-status"){
 let node={},configurationOwner={},adapterOwner={};const log=[],app={changingVault:false,editorChanged(){},vault:{rootPath:'A',adapter:{},configDir:'.obsidian',readOnly:false,getRoot:()=>node,getAdapterOwner:()=>adapterOwner},configuration:{getOwner:()=>configurationOwner},workspace:{hoverLinkSources:{}}};
 const core=Object.setPrototypeOf(new feature.Events(),feature.CorePlugins.prototype),state={id,name:'Editor status',implemented:true,configuredEnabled:false,settings:{},fields:[]};
 Object.assign(core,{app,snapshot:{root:'A',plugins:[state]},factories:new Map([[id,async()=>{log.push('factory');return()=>log.push('old-cleanup');}]]),cleanups:new Map(),pending:new Set(),configuration:null,updating:false,generation:0,snapshotRevision:0,hoverSources:new Map(),plugins:{[id]:{async load(){log.push('load');},async unload(){log.push('unload');}}}});app.core=core;
 globalThis.fetch=async(path,init)=>{log.push({path,body:JSON.parse(init.body)});return{ok:true,status:200,text:async()=>JSON.stringify({root:'A',plugins:[{...state,configuredEnabled:true}]})};};
 return{app,core,log,state,replace(kind){if(kind==='root'){app.vault.rootPath='B';node={};}else if(kind==='node')node={};else if(kind==='adapter')adapterOwner={};else if(kind==='configuration')configurationOwner={};else if(kind==='core')app.core={};else if(kind==='configDir')app.vault.configDir='.other';}};
}
for(const kind of ['root','node','adapter','configuration','core','configDir'])test('queued Editor-status enable refuses retired '+kind+' owner before runtime or request',async()=>{
 const f=fixture(),hold=deferred();f.core.pending.add(hold.promise);const operation=f.core.setEnabled('editor-status',true),outcome=operation.then(()=>({ok:true}),error=>({error}));await Promise.resolve();f.replace(kind);f.core.pending.delete(hold.promise);hold.release();const result=await outcome;assert.match(result.error?.message??'',/previous|owner|selection/);assert.deepEqual(f.log,[]);assert.equal(f.core.cleanups.size,0);assert.equal(f.core.snapshot.root,'A');
});
test('a late Editor-status enablement receipt neither adopts an old snapshot nor retires a new runtime',async()=>{
 const f=fixture(),hold=deferred(),freshCleanup=()=>f.log.push('fresh-cleanup');globalThis.fetch=async()=>{hold.enter();await hold.promise;return{ok:true,status:200,text:async()=>JSON.stringify({root:'A',plugins:[{...f.state,configuredEnabled:true}]})};};
 const operation=f.core.setEnabled('editor-status',true),outcome=operation.then(()=>({ok:true}),error=>({error}));await hold.entered;f.replace('configuration');const fresh={root:'A',plugins:[{...f.state,settings:{fresh:true}}]};f.core.snapshot=fresh;f.core.cleanups.set('editor-status',freshCleanup);hold.release();const result=await outcome;assert.match(result.error?.message??'',/previous|owner|selection/);assert.equal(f.core.snapshot,fresh);assert.equal(f.core.cleanups.get('editor-status'),freshCleanup);assert.equal(f.log.includes('fresh-cleanup'),false);
});
test('a held Editor-status factory cleans its obsolete offered resource while retaining a newer owner runtime',async()=>{
 const f=fixture(),hold=deferred(),freshCleanup=()=>f.log.push('fresh-cleanup');f.core.factories.set('editor-status',async()=>{hold.enter();await hold.promise;return()=>f.log.push('offered-cleanup');});
 const operation=f.core.setEnabled('editor-status',true),outcome=operation.then(()=>({ok:true}),error=>({error}));await hold.entered;f.replace('node');f.core.cleanups.set('editor-status',freshCleanup);hold.release();const result=await outcome;assert.match(result.error?.message??'',/previous|owner|selection/);assert.equal(f.core.cleanups.get('editor-status'),freshCleanup);assert.deepEqual(f.log,['offered-cleanup']);
});
test('ordinary Editor-status enable and disable retains the actual Core request/rollback contract',async()=>{
 const f=fixture();await f.core.setEnabled('editor-status',true);assert.equal(f.core.isEnabled('editor-status'),true);await f.core.setEnabled('editor-status',false);assert.equal(f.core.isEnabled('editor-status'),false);assert.deepEqual(f.log.filter(v=>typeof v==='object').map(v=>v.body),[{root:'A',enabled:true},{root:'A',enabled:false}]);assert.equal(f.log.filter(v=>v==='old-cleanup').length,1);
});
for(const id of ['editor-status','templates'])test('held '+id+' cleanup cannot delete or unload a replacement runtime after the owner changes',async()=>{
 const f=fixture(id),hold=deferred(),freshCleanup=()=>f.log.push('fresh-cleanup');f.core.cleanups.set(id,async()=>{f.log.push('old-cleanup');hold.enter();await hold.promise;});
 const operation=f.core.setEnabled(id,false),outcome=operation.then(()=>({ok:true}),error=>({error}));await hold.entered;f.replace('configuration');f.core.cleanups.set(id,freshCleanup);hold.release();const result=await outcome;assert.match(result.error?.message??'',/previous|owner|selection/);assert.equal(f.core.cleanups.get(id),freshCleanup);assert.deepEqual(f.log,['old-cleanup']);
});
