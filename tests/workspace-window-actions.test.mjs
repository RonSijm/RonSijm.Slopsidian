import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {build} from "esbuild";
import {mkdtemp,rm} from "node:fs/promises";
import {join,relative} from "node:path";
import {createRequire} from "node:module";
import {root} from "./host.mjs";

let temporary,api;
before(async()=>{
  temporary=await mkdtemp(join(root,".runtime/window-action-tests-"));const output=join(temporary,"workspace.cjs");
  await build({stdin:{contents:'export {Workspace,WorkspaceLeaf,WorkspaceWindow} from "./client/workspace";export {FileView,TextFileView,EmptyView} from "./client/views";export {TFile} from "./client/vault";export {Events} from "./client/events";',resolveDir:root},outfile:output,bundle:true,platform:"node",format:"cjs",logLevel:"silent"});
  api=createRequire(import.meta.url)(output);
});
after(async()=>{if(temporary){assert.match(relative(root,temporary).replaceAll("\\","/"),/^\.runtime\/window-action-tests-[^/]+$/);await rm(temporary,{recursive:true});}});
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve});return{promise,release}};
const flush=async()=>{for(let n=0;n<12;n++)await Promise.resolve()};

function fixture(type="markdown"){
  const {Workspace,WorkspaceLeaf,WorkspaceWindow,FileView,EmptyView,Events,TFile}=api;
  const events=[],leaves=[],groups=new Map(),vaultRoot={},doc={defaultView:{closed:false}};
  const vault={rootPath:"window-fixture",adapter:{},readOnly:false,getRoot:()=>vaultRoot,getFileByPath:path=>files.get(path)??null};
  const files=new Map(),file=new TFile(vault,{path:"Selected.md",basename:"Selected",extension:"md",stat:{size:4,mtime:1,ctime:1}});files.set(file.path,file);
  const app={vault,core:{busy:false},changingVault:false},provider={create(){},closing:false};
  const workspace=Object.assign(Object.create(Workspace.prototype),new Events(),{app,layoutReady:true,restoring:false,changingViews:0,changingLayout:false,changingFiles:false,tasks:new Set(),
    viewCreators:new Map(type==="markdown"?[]:[[type,provider]]),fileViewTypes:new Set(["markdown"]),extensions:new Map(),
    getLeafById:id=>leaves.find(leaf=>leaf.id===id)??null,leaves:()=>[...leaves],getGroup:leaf=>groups.get(leaf.id)??null,viewTypeForExtension:()=>type,
    requestSaveLayout:async()=>{events.push("save-layout")},setActiveLeaf(leaf){this.activeLeaf=leaf;this.activationRequest=Symbol();events.push(["active",leaf.id])},
    closeLeaf:async leaf=>{events.push(["close",leaf.id]);leaves.splice(leaves.indexOf(leaf),1)},
  });app.workspace=workspace;
  const source=workspace.activeLeaf={id:"unrelated-peer",session:{dirty:true,save(){assert.fail("An unrelated dirty note must not be saved")}},history:[{state:{file:"Peer.md"}}]};
  leaves.push(source);
  let created,queued;
  const view=(leaf,base,viewType,path)=>{const value=Object.assign(Object.create(base.prototype),{leaf,app,containerEl:{ownerDocument:doc,isConnected:true},file:path?files.get(path):null,
    getViewType:()=>viewType,getState:()=>path?{file:path}:{},getEphemeralState:()=>({})});Object.defineProperty(value,"isLoaded",{value:base!==EmptyView});return value};
  workspace.getLeaf=mode=>{
    assert.equal(mode,"window");events.push("reserve-window");
    const tree=Object.assign(Object.create(WorkspaceWindow.prototype),{surface:{isClosed:()=>!doc.defaultView||doc.defaultView.closed}}),parent={children:[]};
    created=Object.assign(Object.create(WorkspaceLeaf.prototype),{id:"created",workspace,app,parent,history:[],historyIndex:-1,pinned:false,pending:queued??Promise.resolve(),running:0,getRoot:()=>tree});
    Object.defineProperty(created,"session",{value:null,writable:true});created.view=view(created,EmptyView,"empty",null);parent.children.push(created);leaves.push(created);workspace.activeLeaf=created;return created;
  };
  workspace.applyLeafState=async(leaf,state,...options)=>{events.push(["load",state.type,state.state.file,...options]);leaf.view=view(leaf,FileView,state.type,state.state.file);leaf.history.push({type:state.type,state:structuredClone(state.state)});leaf.historyIndex=0};
  return{workspace,app,vault,vaultRoot,doc,file,files,provider,events,leaves,groups,source,get created(){return created},queue(promise){queued=promise},view};
}

test("file windows reserve synchronously, load the offered file once and retain unrelated dirty/history owners",async()=>{
  for(const readOnly of [false,true]){
    const f=fixture(),queued=gate(),history=f.source.history;f.vault.readOnly=readOnly;f.queue(queued.promise);
    const opening=f.workspace.openFileInNewWindow(f.file);assert.equal(f.events[0],"reserve-window");assert.equal(f.created.view.isLoaded,false);assert.equal(f.workspace.canUseLeaf(f.created),false);assert.equal(f.workspace.activeLeaf,f.source);assert.equal(f.events.some(e=>Array.isArray(e)&&e[0]==="load"),false);
    queued.release();const leaf=await opening;assert.equal(leaf,f.created);assert.equal(leaf.view.file,f.file);assert.equal(leaf.pinned,false);assert.equal(f.workspace.getGroup(leaf),null);
    assert.equal(f.events.filter(e=>Array.isArray(e)&&e[0]==="load").length,1);const load=f.events.find(e=>Array.isArray(e)&&e[0]==="load");assert.deepEqual(load.slice(1,7),["markdown","Selected.md",false,true,undefined,true]);
    assert.equal(f.source.history,history);assert.equal(f.source.session.dirty,true);assert.equal(f.workspace.activeLeaf,leaf);assert.equal(f.events.includes("save-layout"),true);
  }
});

test("invalid and reentrant source/provider checks refuse before allocating a window",async()=>{
  for(const change of [f=>f.app.workspace={},f=>f.app.changingVault=true,f=>f.app.core.busy=true,f=>f.files.clear(),f=>f.file.vault={},f=>f.workspace.viewTypeForExtension=()=>null]){
    const f=fixture();change(f);await assert.rejects(f.workspace.openFileInNewWindow(f.file),/changed|Wait/);assert.deepEqual(f.events,[]);
  }
  const f=fixture();await assert.rejects(f.workspace.openFileInNewWindow(f.file,()=>{f.app.workspace={};return true}),/changed/);assert.deepEqual(f.events,[]);
  const retired=fixture("custom");retired.provider.closing=true;await assert.rejects(retired.workspace.openFileInNewWindow(retired.file),/provider/);assert.deepEqual(retired.events,[]);
});

test("queued file windows recheck file/provider/source/permission identity before loading",async()=>{
  for(const change of [f=>f.files.clear(),f=>f.file.path="Moved.md",f=>f.vault.readOnly=true,f=>f.provider.closing=true,f=>f.workspace.viewCreators.set("custom",{...f.provider}),f=>f.current=false]){
    const f=fixture("custom"),queued=gate();f.current=true;f.queue(queued.promise);const opening=f.workspace.openFileInNewWindow(f.file,()=>f.current);change(f);queued.release();await assert.rejects(opening,/changed/);
    assert.equal(f.events.some(e=>Array.isArray(e)&&e[0]==="load"),false);assert.equal(f.events.some(e=>Array.isArray(e)&&e[0]==="close"),true);
  }
});

test("failed or retired loads close only their own unchanged clean window",async()=>{
  for(const failure of ["throw","provider","file","source","refusal"]){
    const f=fixture("custom"),held=gate(),apply=f.workspace.applyLeafState;let live=true;
    f.workspace.applyLeafState=async(...args)=>{await apply(...args);await held.promise;if(failure==="throw")throw Error("Fixture load failed");if(failure==="refusal")f.created.view.windowMoveRefusal=()=>"This provider cannot live in this window"};
    const opening=f.workspace.openFileInNewWindow(f.file,()=>live);await flush();if(failure==="provider")f.provider.closing=true;if(failure==="file")f.files.clear();if(failure==="source")live=false;held.release();
    await assert.rejects(opening,/failed|changed|cannot live/);assert.equal(f.events.some(e=>Array.isArray(e)&&e[0]==="close"),true);
  }
});

test("a failed file-window request preserves newer requests, pins, groups, edits and replacement vaults",async()=>{
  for(const change of [f=>f.workspace.stateRequests.set(f.created,Symbol()),f=>f.created.pinned=true,f=>f.groups.set(f.created.id,"new"),f=>f.created.session={dirty:true},
    f=>{f.created.view=Object.assign(Object.create(api.TextFileView.prototype),f.created.view);Object.defineProperty(f.created.view,"hasUnsavedChanges",{value:true})},
    f=>f.vault.adapter={},f=>f.vault.getRoot=()=>({}),f=>f.app.vault={...f.vault},f=>f.app.workspace={}]){
    const f=fixture(),held=gate(),apply=f.workspace.applyLeafState;
    f.workspace.applyLeafState=async(...args)=>{await apply(...args);await held.promise;throw Error("Fixture load failed")};const opening=f.workspace.openFileInNewWindow(f.file);await flush();change(f);held.release();
    await assert.rejects(opening,/failed/);assert.equal(f.events.some(e=>Array.isArray(e)&&e[0]==="close"),false);assert.ok(f.leaves.includes(f.created));
  }
});

test("window loading keeps later activation and aggregates a genuine owned cleanup failure",async()=>{
  const f=fixture(),held=gate(),apply=f.workspace.applyLeafState;f.workspace.applyLeafState=async(...args)=>{await apply(...args);await held.promise};
  const opening=f.workspace.openFileInNewWindow(f.file);await flush();const later={id:"newer-selection"};f.workspace.setActiveLeaf(later);held.release();await opening;assert.equal(f.workspace.activeLeaf,later);
  const broken=fixture();broken.workspace.applyLeafState=async()=>{throw Error("load failed")};broken.workspace.closeLeaf=async()=>{throw Error("close failed")};
  await assert.rejects(broken.workspace.openFileInNewWindow(broken.file),error=>error instanceof AggregateError&&error.errors.length===2&&/retire/.test(error.message));
});

test("opening an already dirty file accepts its shared draft without saving it, while pre-load edits remain protected",async()=>{
  const f=fixture(),apply=f.workspace.applyLeafState,session={dirty:true,text:"Existing unsaved draft",save:()=>assert.fail("The shared draft was saved")};
  f.workspace.applyLeafState=async(...args)=>{await apply(...args);f.created.session=session};
  assert.equal(await f.workspace.openFileInNewWindow(f.file),f.created);assert.equal(f.created.session,session);assert.equal(session.dirty,true);assert.equal(f.events.some(e=>Array.isArray(e)&&e[0]==="close"),false);
  const queued=fixture(),held=gate();queued.queue(held.promise);const opening=queued.workspace.openFileInNewWindow(queued.file);queued.created.session={dirty:true,text:"New work"};held.release();
  await assert.rejects(opening,/window changed/);assert.equal(queued.events.some(e=>Array.isArray(e)&&["load","close"].includes(e[0])),false);
});
