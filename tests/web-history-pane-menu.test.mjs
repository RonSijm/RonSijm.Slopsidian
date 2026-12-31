import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,relative,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {root} from './host.mjs';

let temporary,api;
before(async()=>{
  temporary=await mkdtemp(join(root,'.runtime/web-history-pane-tests-'));
  const path=join(temporary,'history.mjs');
  await build({stdin:{contents:'export {WebHistoryView} from "./client/web-history-view";export {WebHistoryData} from "./client/web-history-model";',resolveDir:root},outfile:path,bundle:true,platform:'node',format:'esm',logLevel:'silent'});
  api=await import(pathToFileURL(path).href);
});
after(async()=>{if(temporary){const path=relative(join(root,'.runtime'),temporary);assert.ok(path&&!isAbsolute(path)&&!path.startsWith('..'));await rm(temporary,{recursive:true});}});

class Menu {
  rows=[];
  addItem(build){const row={dom:{dataset:{}},setTitle(value){this.title=value;return this;},setIcon(value){this.icon=value;return this;},setSection(value){this.section=value;return this;},setDisabled(value){this.disabled=value;return this;},onClick(callback){this.callback=callback;return this;}};build(row);this.rows.push(row);return this;}
  clear(){const row=this.rows.find(r=>r.dom.dataset.webHistoryPaneAction==='clear');assert.ok(row);return row;}
}
function fixture(popup=false){
  const calls=[],view=Object.create(api.WebHistoryView.prototype),document={defaultView:{closed:false}},mainDocument=popup?{defaultView:{closed:false}}:document;
  const surface={document,isClosed:()=>false},window={surface,closeRequested:false,releasing:false},tree=popup?window:{},parent={children:[]},provider={id:'webviewer'};
  const vaultRoot={},vault={rootPath:'vault',adapter:{},readOnly:false,getRoot:()=>vaultRoot},creator=()=>{},workspace={rootSplit:{containerEl:{ownerDocument:mainDocument}},windows:popup?[window]:[],registeredViewCreators:{'webviewer-history':creator},activeLeaf:{peer:true},isChangingLayout:false,isChangingFiles:false,getGroup:l=>l.group,canUseLeaf:()=>!workspace.isChangingFiles,getLeafById:()=>leaf,leftSplit:{},rightSplit:{}};
  const core={busy:false,getEnabledPluginById:()=>provider,isEnabled:()=>true,run:action=>Promise.resolve().then(action)},app={workspace,vault,core,changingVault:false},leaf={id:'history-offer',workspace,parent,pinned:false,group:null,isBusy:false,isVisible:()=>true,getRoot:()=>tree};parent.children.push(leaf);leaf.view=view;
  const data={version:1,recording:false,opaque:{keep:['exact']},entries:[{id:'one',url:'https://example.test/one',title:'One',visitedAt:1},{id:'two',url:'https://example.test/two',title:'Two',visitedAt:2}]};
  const snapshot={document:{root:'vault',id:'vault-dotnet-web-history',version:'first',data},history:new api.WebHistoryData(data)},span={textContent:''},confirm={textContent:'',focus(){this.focused=true;}};
  Object.assign(view,{leaf,app,provider,containerEl:{ownerDocument:document,isConnected:true},contentEl:{isConnected:true},_loaded:true,disposed:false,busy:false,refreshing:false,revision:1,orderRevision:0,snapshot,review:null,confirmation:{hidden:true,querySelector:selector=>selector==='span'?span:confirm},search:{value:'Two',focus(){this.focused=true;}},from:{value:'',validity:{badInput:false}},through:{value:'',validity:{badInput:false}},selected:new Set(),error:{textContent:''},status:{textContent:''}});
  Object.defineProperty(view,'isLoaded',{get:()=>view._loaded});
  // Only final renderer feedback/refresh is a declared port. Menu dispatch,
  // beginRemoval, confirmation and its serialized-service guard stay real.
  view.perform=async action=>{view.busy=true;try{await action();return true;}finally{view.busy=false;}};
  provider.history={async edit(review,id,current){assert.equal(current(),true,'Own writer busy state does not retire the captured pane');calls.push({review,id});}};
  return{view,calls,app,core,workspace,vault,leaf,parent,provider,document,window,surface,snapshot,span,confirm,open(){const menu=new Menu;view.onPaneMenu(menu,'tab-header');return menu;}};
}
const changes=[
  f=>{f.view._loaded=false;},f=>{f.view.disposed=true;},f=>{f.view.busy=true;},f=>{f.view.refreshing=true;},f=>{f.view.revision++;},f=>{f.view.orderRevision++;},f=>{f.view.snapshot={...f.snapshot};},
  f=>{f.app.changingVault=true;},f=>{f.core.busy=true;},f=>{f.app.core={...f.core};},f=>{f.core.isEnabled=()=>false;},f=>{f.core.getEnabledPluginById=()=>({});},
  f=>{f.vault.rootPath='other';},f=>{f.vault.adapter={};},f=>{f.vault.getRoot=()=>({});},f=>{f.vault.readOnly=true;},f=>{f.app.vault={...f.vault};},f=>{f.app.workspace={...f.workspace};},
  f=>{f.leaf.view={};},f=>{f.leaf.parent={};},f=>{f.leaf.getRoot=()=>({});},f=>{f.leaf.pinned=true;},f=>{f.leaf.group={};},f=>{f.leaf.isVisible=()=>false;},f=>{f.leaf.isBusy=true;},
  f=>{f.workspace.getLeafById=()=>null;},f=>{f.workspace.isChangingLayout=true;},f=>{f.workspace.isChangingFiles=true;},f=>{f.workspace.registeredViewCreators['webviewer-history']=()=>{};},
  f=>{f.view.containerEl.isConnected=false;},f=>{f.view.contentEl.isConnected=false;},f=>{f.view.containerEl.ownerDocument={};},f=>{f.document.defaultView.closed=true;},
];

test('passive main/popup history offers retain the base splits and exact Clear history metadata without activating or clearing anything',()=>{
  for(const popup of[false,true]){const f=fixture(popup),active=f.workspace.activeLeaf;for(let i=0;i<3;i++){const menu=f.open(),row=menu.clear();assert.deepEqual(menu.rows.map(r=>r.title),['Split right','Split down','Clear history']);assert.equal(row.title,'Clear history');assert.equal(row.icon,'lucide-eraser');assert.equal(row.section,'action');assert.equal(row.disabled,false);}assert.equal(f.workspace.activeLeaf,active);assert.equal(f.view.review,null);assert.deepEqual(f.calls,[]);}
});
test('empty, loading, read-only, busy and retired history panes expose a disabled action',()=>{
  for(const[name,change]of[
    ['unloaded',f=>{f.view._loaded=false;}],['disposed',f=>{f.view.disposed=true;}],['busy',f=>{f.view.busy=true;}],['refreshing',f=>{f.view.refreshing=true;}],
    ['core busy',f=>{f.core.busy=true;}],['disabled provider',f=>{f.core.isEnabled=()=>false;}],['foreign provider',f=>{f.core.getEnabledPluginById=()=>({});}],
    ['read only',f=>{f.vault.readOnly=true;}],['foreign snapshot root',f=>{f.vault.rootPath='other';}],['hidden',f=>{f.leaf.isVisible=()=>false;}],
    ['detached',f=>{f.view.containerEl.isConnected=false;}],['closing document',f=>{f.document.defaultView.closed=true;}],
    ['unregistered view',f=>{delete f.workspace.registeredViewCreators['webviewer-history'];}],['unavailable',f=>{f.view.snapshot=null;}],['empty',f=>{f.snapshot.history.entries.length=0;}],
  ]){const f=fixture();change(f);assert.equal(f.open().clear().disabled,true,name);assert.deepEqual(f.calls,[]);}
});
test('invocation opens one real all-history review for the captured main/popup pane despite a local search, and Cancel makes no write',async()=>{
  for(const popup of[false,true]){const f=fixture(popup),active=f.workspace.activeLeaf,row=f.open().clear();await row.callback();const review=f.view.review;assert.equal(review.snapshot,f.snapshot);assert.equal(review.query,null);assert.equal(review.ownerCurrent(),true);assert.match(f.span.textContent,/Clear all 2 saved visits/);assert.equal(f.view.confirmation.hidden,false);assert.equal(f.confirm.focused,true);assert.equal(f.workspace.activeLeaf,active);await row.callback();assert.equal(f.view.review,review);f.view.cancelRemoval();assert.equal(f.view.review,null);assert.equal(f.view.confirmation.hidden,true);assert.deepEqual(f.calls,[]);}
});
test('all stale source/provider/history/viewport owners refuse before dispatch and again inside the actual queued callback without discarding a newer review',async()=>{
  for(const change of changes)for(const queued of[false,true]){
    const f=fixture(),row=f.open().clear(),newer={unrelated:'new review'};f.view.review=newer;
    if(!queued){change(f);await row.callback();}
    else{let release;f.core.run=action=>new Promise((resolve,reject)=>{release=()=>Promise.resolve().then(action).then(resolve,reject);});const pending=row.callback();assert.equal(typeof release,'function');change(f);await release();await pending;}
    assert.equal(f.view.review,newer);assert.deepEqual(f.calls,[]);
  }
});
test('popup closure, release, document replacement or registration loss retires an offered action even when the main peer remains current',async()=>{
  for(const change of[f=>{f.window.closeRequested=true;},f=>{f.window.releasing=true;},f=>{f.window.surface={...f.surface};},f=>{f.workspace.windows=[];},f=>{f.surface.isClosed=()=>true;},f=>{f.surface.document={};}]){const f=fixture(true),row=f.open().clear();change(f);await row.callback();assert.equal(f.view.review,null);assert.deepEqual(f.calls,[]);}
});
test('real confirmation invokes the serialized writer for exactly the reviewed whole history while retaining its owner across the owned busy phase',async()=>{
  for(const popup of[false,true]){const f=fixture(popup);await f.open().clear().callback();await f.view.confirmRemoval();assert.deepEqual(f.calls,[{review:f.snapshot,id:null}]);}
});
test('a pin/tree/group/document/root/provider change while confirmation is open prevents any clear',async()=>{
  for(const change of[f=>{f.leaf.pinned=true;},f=>{f.leaf.group={};},f=>{f.leaf.parent={};},f=>{f.view.containerEl.ownerDocument={};},f=>{f.vault.rootPath='other';},f=>{f.core.getEnabledPluginById=()=>({});}]){const f=fixture();await f.open().clear().callback();change(f);await assert.rejects(f.view.confirmRemoval(),/no longer active/);assert.equal(f.view.review,null);assert.deepEqual(f.calls,[]);}
});
test('a queued confirmation rechecks the retained original owner at the service commit boundary and never redirects to a newer snapshot',async()=>{
  for(const change of[f=>{f.leaf.pinned=true;},f=>{f.leaf.group={};},f=>{f.workspace.registeredViewCreators['webviewer-history']=()=>{};},f=>{f.view.snapshot={...f.snapshot};}]){const f=fixture();let release;f.provider.history.edit=async(snapshot,id,current)=>{await new Promise(resolve=>release=resolve);assert.equal(snapshot,f.snapshot);assert.equal(id,null);if(!current())throw Error('Stale captured history owner');f.calls.push('written');};await f.open().clear().callback();const pending=f.view.confirmRemoval();assert.equal(typeof release,'function');change(f);release();await assert.rejects(pending,/Stale captured history owner/);assert.deepEqual(f.calls,[]);}
});
