import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {root} from './host.mjs';
let temporary,api,lastModal;
const probe='__webPaneMenuModalBoundary',original=Object.getOwnPropertyDescriptor(globalThis,probe);
before(async()=>{
  temporary=await mkdtemp(join(root,'.runtime/web-pane-menu-tests-'));const path=join(temporary,'test.mjs');
  await build({stdin:{contents:'export {WebViewerView} from "./client/web-viewer";export {captureWebPaneOwner} from "./client/web-pane-owner";export {WebClipModal} from "./client/web-clip-modal";',resolveDir:root},outfile:path,bundle:true,platform:'browser',format:'esm',external:['electron'],logLevel:'silent',plugins:[{name:'declared-final-clip-dialog-boundary',setup(b){b.onResolve({filter:/^\.\/web-clip-modal$/},args=>args.importer.endsWith('web-viewer.ts')?{path:'clip-port',namespace:'web-pane-test'}:undefined);b.onLoad({filter:/.*/,namespace:'web-pane-test'},()=>({contents:`export class WebClipModal{constructor(app,actions){this.app=app;this.actions=actions;this.modalEl={focus(){}};globalThis.${probe}(this)}open(document){this.document=document;this.isOpen=true}}`,loader:'js'}));}}]});api=await import(pathToFileURL(path).href);
  Object.defineProperty(globalThis,probe,{configurable:true,value:modal=>{lastModal=modal;}});
});
after(async()=>{if(original)Object.defineProperty(globalThis,probe,original);else delete globalThis[probe];if(temporary){assert.ok(resolve(temporary).startsWith(resolve(root,'.runtime')+'/')||resolve(temporary).startsWith(resolve(root,'.runtime')+'\\'));await rm(temporary,{recursive:true});}});
class Menu {
  rows=[];
  addItem(build){const row={dom:{dataset:{}},setTitle(value){this.title=value;return this;},setIcon(value){this.icon=value;return this;},setSection(value){this.section=value;return this;},setDisabled(value){this.disabled=value;return this;},onClick(callback){this.callback=callback;return this;}};build(row);this.rows.push(row);return this;}
  row(title){const row=this.rows.find(r=>r.title===title);assert.ok(row,title);return row;}
}
function fixture(popup=false){
  const calls=[],view=Object.create(api.WebViewerView.prototype),document={defaultView:{closed:false}},mainDocument=popup?{defaultView:{closed:false}}:document;
  const surface={document,isClosed:()=>false},window={surface,closeRequested:false,releasing:false},tree=popup?window:{},parent={children:[]},provider={id:'webviewer'};
  const vaultRoot={},vault={rootPath:'vault',adapter:{},readOnly:false,getRoot:()=>vaultRoot},creator=()=>{},workspace={rootSplit:{containerEl:{ownerDocument:mainDocument}},windows:popup?[window]:[],registeredViewCreators:{webviewer:creator},activeLeaf:{peer:true},isChangingLayout:false,isChangingFiles:false,getGroup:l=>l.group,canUseLeaf:()=>!workspace.isChangingFiles,getLeafById:()=>leaf,leftSplit:{},rightSplit:{},createTab:target=>{calls.push(['new-tab',target]);return{openFile:async file=>calls.push(['open-file',file])};}};
  const core={busy:false,getEnabledPluginById:()=>provider,isEnabled:()=>true,run:action=>Promise.resolve().then(action)},app={workspace,vault,core,changingVault:false},leaf={id:'offered',workspace,parent,pinned:false,group:null,isBusy:false,isVisible:()=>true,getRoot:()=>tree};parent.children.push(leaf);leaf.view=view;
  Object.assign(view,{leaf,app,provider,containerEl:{ownerDocument:document,isConnected:true},contentEl:{isConnected:true},_loaded:true,created:true,disposed:false,url:'https://example.test/article',navigationId:4,zoomRevision:2,zoomFactor:1.2,reader:null,readerGeneration:0,loading:false,readerBusy:false,message:{textContent:''},clip:null});
  Object.defineProperty(view,"isLoaded",{get:()=>view._loaded});view.showFind=()=>calls.push(['find',view]);view.changeZoom=async action=>calls.push(['zoom',action,view]);view.request=async action=>calls.push(['native',action,view]);view.scheduleBounds=()=>{};
  return{view,calls,app,core,workspace,vault,leaf,parent,provider,document,window,surface,open(){const menu=new Menu;view.onPaneMenu(menu,'tab-header');return menu;}};
}
const expected=[['save','Save to vault','lucide-file-down',''],['find','Find...','lucide-file-search','action'],['external','Open in default browser','lucide-globe-2','action'],['in','Zoom in','zoom-in','zoom'],['reset','Reset zoom','rotate-cw','zoom'],['out','Zoom out','zoom-out','zoom']];
test('Web pane menus keep base split actions and six reference rows with side-effect-free ownership checks',()=>{
  const f=fixture(),active=f.workspace.activeLeaf;for(let i=0;i<4;i++){const menu=f.open();assert.ok(menu.row('Split right'));assert.ok(menu.row('Split down'));assert.deepEqual(menu.rows.filter(r=>r.dom.dataset.webPaneAction).map(r=>[r.dom.dataset.webPaneAction,r.title,r.icon,r.section]),expected);assert.ok(menu.rows.every(r=>!r.disabled));}assert.equal(f.workspace.activeLeaf,active);assert.deepEqual(f.calls,[]);
});
test('inactive and popup Find actions retain their offered view and never activate the independent peer',async()=>{
  for(const popup of[false,true]){const f=fixture(popup),active=f.workspace.activeLeaf;await f.open().row('Find...').callback();assert.deepEqual(f.calls,[['find',f.view]]);assert.equal(f.workspace.activeLeaf,active);}
});
test('bookmark capture reads the committed native page without guest IPC or peer activation',()=>{
  for(const popup of[false,true]){const f=fixture(popup),active=f.workspace.activeLeaf,target=f.view.getBookmarkTarget();assert.ok(target);assert.equal(target.url,'https://example.test/article');assert.equal(target.title,f.view.getDisplayText());assert.equal(target.current(),true);assert.equal(f.workspace.activeLeaf,active);assert.deepEqual(f.calls,[]);f.view.zoomRevision++;f.view.zoomFactor=1.5;f.view.readerGeneration++;assert.equal(target.current(),true,'Zoom/Reader presentation is not the bookmarked URL identity');}
});
test('an explicit group snapshot can capture a hidden committed Web tab without weakening ordinary pane controls',()=>{
  const f=fixture(true);f.leaf.isVisible=()=>false;assert.equal(f.view.getBookmarkTarget(),null);const target=f.view.getBookmarkTarget(false);assert.ok(target);assert.equal(target.current(),true);assert.equal(f.workspace.activeLeaf.peer,true);assert.deepEqual(f.calls,[]);f.window.closeRequested=true;assert.equal(target.current(),false);
});
test('native bookmark capture refuses blank/loading/error pages and retires committed navigation/title owners',()=>{
  for(const change of[f=>f.view.url='about:blank',f=>f.view.navigationId=0,f=>f.view.loading=true,f=>f.view.message.textContent='Load failed',f=>f.view.disposed=true,f=>f.view.created=false]){const f=fixture();change(f);assert.equal(f.view.getBookmarkTarget(),null);assert.deepEqual(f.calls,[]);}
  for(const change of[f=>f.view.url+='?other',f=>f.view.navigationId++,f=>f.view.title='Changed page title',f=>f.leaf.pinned=true,f=>f.core.getEnabledPluginById=()=>({}),f=>f.vault.adapter={},f=>f.workspace.windows=[]]){const f=fixture(true),target=f.view.getBookmarkTarget();assert.ok(target);change(f);assert.equal(target.current(),false);assert.deepEqual(f.calls,[]);}
});
test('read-only pages expose their real bookmark target without creating a writer or bypassing popup ownership',()=>{
  const f=fixture(true);f.vault.readOnly=true;const target=f.view.getBookmarkTarget();assert.ok(target);assert.equal(target.current(),true);f.window.closeRequested=true;assert.equal(target.current(),false);assert.deepEqual(f.calls,[]);
});
test('zoom and external menu actions reuse their captured Web instance and are single use',async()=>{
  for(const[action,title]of[['in','Zoom in'],['out','Zoom out'],['reset','Reset zoom'],['external','Open in default browser']]){const f=fixture(),row=f.open().row(title);await row.callback();assert.deepEqual(f.calls,[[action==='external'?'native':'zoom',action==='external'?'external':action,f.view]]);await assert.rejects(row.callback(),/Web action.*changed/);assert.equal(f.calls.length,1);}
});
test('zoom limits and 100% reset are disabled and rechecked without issuing IPC',async()=>{
  for(const[title,factor]of[['Zoom in',3],['Zoom out',0.5],['Reset zoom',1]]){const f=fixture();f.view.zoomFactor=factor;const row=f.open().row(title);assert.equal(row.disabled,true);await assert.rejects(row.callback(),/changed/);assert.deepEqual(f.calls,[]);}
});
test('read-only and blank/loading pages do not offer a writer while Find and bounded zoom remain usable',()=>{
  const f=fixture();f.vault.readOnly=true;let menu=f.open();assert.equal(menu.row('Save to vault').disabled,true);assert.equal(menu.row('Find...').disabled,false);assert.equal(menu.row('Zoom in').disabled,false);f.vault.readOnly=false;f.view.url='about:blank';menu=f.open();assert.equal(menu.row('Save to vault').disabled,true);assert.equal(menu.row('Open in default browser').disabled,true);f.view.url='https://example.test';f.view.loading=true;assert.equal(f.open().row('Save to vault').disabled,true);
});
const changes=[f=>f.app.workspace={},f=>f.app.vault={},f=>f.app.core={},f=>f.app.changingVault=true,f=>f.vault.rootPath='other',f=>f.vault.adapter={},f=>f.vault.getRoot=()=>({}),f=>f.vault.readOnly=true,f=>f.core.busy=true,f=>f.workspace.isChangingLayout=true,f=>f.workspace.isChangingFiles=true,f=>f.workspace.canUseLeaf=()=>false,f=>f.workspace.getLeafById=()=>null,f=>f.workspace.registeredViewCreators.webviewer=()=>{},f=>f.core.getEnabledPluginById=()=>({}),f=>f.leaf.view={},f=>f.leaf.parent={},f=>f.leaf.getRoot=()=>({}),f=>f.leaf.pinned=true,f=>f.leaf.group='changed',f=>f.leaf.isBusy=true,f=>f.leaf.isVisible=()=>false,f=>f.view._loaded=false,f=>f.view.containerEl.isConnected=false,f=>f.view.contentEl.isConnected=false,f=>f.view.containerEl.ownerDocument={},f=>f.document.defaultView.closed=true,f=>f.view.created=false,f=>f.view.disposed=true,f=>f.view.url+='?later',f=>f.view.navigationId++,f=>f.view.zoomRevision++,f=>f.view.reader={},f=>f.view.readerGeneration++];
test('retained actions retire on provider, page, zoom, source document, pane and root changes before dispatch',async()=>{
  for(const change of changes){const f=fixture(),row=f.open().row('Find...');change(f);await assert.rejects(row.callback(),/changed/);assert.deepEqual(f.calls,[]);}
});
test('queued actions recheck the same owner after the core microtask without redirecting',async()=>{
  for(const change of changes){const f=fixture(),row=f.open().row('Find...'),pending=row.callback();change(f);await assert.rejects(pending,/changed/);assert.deepEqual(f.calls,[]);}
});
test('popup closure, replacement and removal retire captured menu work',async()=>{
  for(const change of[f=>f.window.closeRequested=true,f=>f.window.releasing=true,f=>f.window.surface={},f=>f.surface.isClosed=()=>true,f=>f.workspace.windows=[]]){const f=fixture(true),row=f.open().row('Find...');change(f);await assert.rejects(row.callback(),/changed/);assert.deepEqual(f.calls,[]);}
});
test('foreign unregistered documents and detached main roots cannot own Web actions',()=>{
  const f=fixture(true);f.workspace.windows=[];assert.equal(api.captureWebPaneOwner(f.view,f.provider).current(),false);const g=fixture(),owner=api.captureWebPaneOwner(g.view,g.provider);g.workspace.rootSplit.containerEl.ownerDocument={};assert.equal(owner.current(),false);
});
test('an owned file mutation only crosses its own file barrier and still rechecks provider/window identity',()=>{
  const f=fixture(true),owner=api.captureWebPaneOwner(f.view,f.provider);f.workspace.isChangingFiles=true;assert.equal(owner.current(),false);assert.equal(owner.current(true),true);f.window.closeRequested=true;assert.equal(owner.current(true),false);
});
test('article review receives the captured popup document and guards asynchronous source retirement',async()=>{
  const f=fixture(true),active=f.workspace.activeLeaf;await f.open().row('Save to vault').callback();assert.equal(lastModal.document,f.document);assert.equal(f.workspace.activeLeaf,active);assert.deepEqual(f.calls,[]);lastModal.actions.guard();f.window.closeRequested=true;assert.throws(()=>lastModal.actions.guard(),/changed/);assert.deepEqual(f.calls,[]);
});
test('saved article opening stays in its source group and does not redirect after owner retirement',async()=>{
  for(const retired of[false,true]){const f=fixture(true);await f.open().row('Save to vault').callback();const actions=lastModal.actions,file={path:'created.md'};if(retired)f.workspace.windows=[];await actions.openSaved(file);assert.deepEqual(f.calls,retired?[]:[['new-tab',f.parent],['open-file',file]]);}
});
test('actual article save rechecks only its owned file mutation and opens the acknowledged file once',async()=>{
  const f=fixture(true);await f.open().row('Save to vault').callback();const actions=lastModal.actions,created={path:'created.md'},guards=[],guard=actions.guard;actions.guard=owned=>{guards.push(owned);guard(owned);};actions.verify=async()=>{};
  f.workspace.withFileMutation=async action=>{f.workspace.isChangingFiles=true;try{await action();}finally{f.workspace.isChangingFiles=false;}};f.vault.create=async(path,text)=>{assert.equal(path,'created.md');assert.equal(text,'# Exact article Ω\n');return created;};f.vault.getFileByPath=()=>created;
  const modal=Object.create(api.WebClipModal.prototype);Object.assign(modal,{app:f.app,actions,opened:true,valid:true,busy:false,clip:{},reviewedMarkdown:'# Exact article Ω\n',path:{value:'created.md'},error:{hidden:true}});modal.update=()=>{};modal.forceClose=()=>{modal.opened=false;};await modal.saveNote();assert.deepEqual(guards,[true,true]);assert.equal(modal.opened,false);assert.deepEqual(f.calls,[['new-tab',f.parent],['open-file',created]]);
});
