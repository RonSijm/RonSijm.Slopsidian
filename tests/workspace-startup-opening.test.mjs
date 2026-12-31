import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {errorLogStub} from './error-log-stub.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));let directory,api;
before(async()=>{directory=await mkdtemp(join(root,'.runtime/workspace-startup-opening-tests-'));const outfile=join(directory,'workspace.mjs');await build({stdin:{contents:'export {Workspace,WorkspaceLeaf,MarkdownView} from "./client/workspace";export {FileView} from "./client/views";export {Vault} from "./client/vault";',resolveDir:root},outfile,bundle:true,packages:'external',platform:'node',format:'esm',logLevel:'silent',plugins:[errorLogStub]});api=await import(pathToFileURL(outfile).href)});
after(async()=>{if(directory){assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/workspace-startup-opening-tests-[^/]+$/);await rm(directory,{recursive:true})}});
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve});return{promise,release}};
function fixture(){
 const workspace=Object.create(api.Workspace.prototype),calls=[],held=gate(),state={owned:true};
 const vault=new api.Vault(async()=>{});vault.setSnapshot({root:'/fixture',name:'Synthetic startup',files:['Old.md','Target.md'].map(path=>({path,name:path,basename:path.slice(0,-3),extension:'md',stat:{ctime:1,mtime:2,size:3}}))});
 const target=vault.getFileByPath('Target.md'),old=vault.getFileByPath('Old.md'),document={root:'/fixture',file:{path:'Target.md'},content:'Target text',version:'target-1',hasBom:false};
 vault.readDocument=async()=>{calls.push('read');await held.promise;return document};
 const oldSession={document:{root:'/fixture',file:{path:'Old.md'},content:'Saved text',version:'old-1'},text:'Unsaved live draft',dirty:true,async save(){calls.push('save')}};
 const leaf={},view=Object.assign(Object.create(api.MarkdownView.prototype),{leaf,file:old,session:oldSession,editor:{cm:{state:{doc:{text:'Live draft'},selection:{head:2}}},setDocument(text){calls.push(['set',text])}},stashEditorState(){calls.push('stash')},resetLivePreview(){calls.push('reset')},restoreEditorState(){return false}});leaf.view=view;
 Object.assign(workspace,{app:{vault},sessions:new Map(),releaseMarkdownView(){calls.push('release')}});
 view.setState=async()=>{await workspace.loadMarkdownView(view,target)};
 const current=()=>{if(!state.owned)throw Error('Retired opening owner')};
 const run=()=>workspace.setOpeningViewState(view,{file:target.path},{history:false},current);
 return{workspace,vault,target,view,leaf,oldSession,calls,held,state,run,current};
}

for(const[name,change]of Object.entries({
 'caller owner':f=>{f.state.owned=false},
 'live text':f=>{f.oldSession.text+=' new typing'},
 'session identity':f=>{f.view.session={...f.oldSession}},
 'saved document':f=>{f.oldSession.document={...f.oldSession.document}},
 'editor document':f=>{f.view.editor.cm.state.doc={text:'new document'}},
 'editor selection':f=>{f.view.editor.cm.state.selection={head:1}},
 'file identity':f=>{f.view.file=f.target},
 'view owner':f=>{f.leaf.view={replacement:true}},
}))test('actual Markdown load refuses '+name+' changed during the target read before saving or replacing the old draft',async()=>{const f=fixture(),running=f.run();assert.deepEqual(f.calls,['read']);change(f);f.held.release();await assert.rejects(running,/owner|destination changed/);assert.equal(f.calls.includes('save'),false);assert.equal(f.calls.some(c=>Array.isArray(c)&&c[0]==='set'),false);assert.equal(f.workspace.sessions.has(f.target.path),false);assert.equal(f.workspace.openingViewGuards.has(f.view),false)});

test('a current guarded Markdown load commits once after its read and releases its temporary guard',async()=>{const f=fixture(),running=f.run();f.held.release();await running;assert.deepEqual(f.calls,['read','save','stash','release','reset',['set','Target text']]);assert.equal(f.view.file,f.target);assert.equal(f.view.session.document.content,'Target text');assert.equal(f.workspace.openingViewGuards.has(f.view),false)});

test('ordinary Markdown loads retain their existing contract without inspecting startup-only editor witnesses',async()=>{const f=fixture();delete f.view.editor.cm;f.held.release();assert.equal(await f.workspace.loadMarkdownView(f.view,f.target),true);assert.equal(f.calls.includes('save'),true);assert.equal(f.view.file,f.target)});

test('a queued startup leaf request is retired by a newer ordinary request before any view application',async()=>{
 const f=fixture(),workspace=f.workspace,held=gate(),applied=[];
 Object.assign(workspace,{tasks:new Set(),fileViewTypes:new Set(['markdown']),extensions:new Map(),groupLinks:new Map(),followers:new WeakSet(),requireInteractive(){},getGroup:()=>null});
 const leaf=Object.assign(Object.create(api.WorkspaceLeaf.prototype),{workspace,pending:held.promise,running:0,view:Object.assign(Object.create(api.FileView.prototype),{file:f.vault.getFileByPath('Old.md')})});
 workspace.applyLeafState=async(_leaf,state)=>{applied.push(state.state.file);leaf.view.file=f.vault.getFileByPath(state.state.file)};
 const old=workspace.setLeafState(leaf,{type:'markdown',state:{file:'Target.md'}},()=>true),refused=assert.rejects(old,/latest view request/);
 const next=workspace.setLeafState(leaf,{type:'markdown',state:{file:'Old.md'}});held.release();await refused;await next;assert.deepEqual(applied,['Old.md']);assert.equal(workspace.tasks.size,0);
});

test('request cleanup leases recognize only the exact views installed by their captured request',async()=>{
 const f=fixture(),workspace=f.workspace;
 Object.assign(workspace,{tasks:new Set(),fileViewTypes:new Set(['markdown']),extensions:new Map(),groupLinks:new Map(),followers:new WeakSet(),requireInteractive(){},getGroup:()=>null});
 const initial=Object.assign(Object.create(api.FileView.prototype),{file:f.vault.getFileByPath('Old.md')});
 const leaf=Object.assign(Object.create(api.WorkspaceLeaf.prototype),{workspace,pending:Promise.resolve(),running:0,view:initial});
 const installed=Object.assign(Object.create(api.FileView.prototype),{file:f.target});
 workspace.applyLeafState=async(_leaf,_state,_unavailable,_history,_reason,_requireFile,_activation,_opening,views)=>{leaf.view=installed;views?.add(installed)};
 const opening=workspace.setLeafState(leaf,{type:'markdown',state:{file:'Target.md'}},()=>true),owner=workspace.captureViewRequestOwner(leaf);
 await opening;assert.equal(owner(),true);leaf.view={newActor:true};assert.equal(owner(),false);leaf.view=installed;assert.equal(owner(),true);
 workspace.stateRequests.set(leaf,Symbol('newer request'));assert.equal(owner(),false);
});

test('the startup-ready gate retains broken and incomplete layout recovery protection',()=>{const workspace=Object.create(api.Workspace.prototype);Object.assign(workspace,{layoutReady:true,restoring:false,restorationFailed:false,changingLayout:false,changingFiles:false});assert.equal(workspace.isReadyForStartup,true);for(const field of ['restoring','restorationFailed','changingLayout','changingFiles']){workspace[field]=true;assert.equal(workspace.isReadyForStartup,false);workspace[field]=false}workspace.layoutReady=false;assert.equal(workspace.isReadyForStartup,false)});
