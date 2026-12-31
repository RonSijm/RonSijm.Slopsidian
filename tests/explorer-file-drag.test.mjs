import assert from'node:assert/strict';
import{before,after,test}from'node:test';
import{mkdtemp,rm}from'node:fs/promises';
import{join,resolve}from'node:path';
import{createRequire}from'node:module';
import{build}from'esbuild';
import{root}from'./host.mjs';
let api,directory;
before(async()=>{
 directory=await mkdtemp(join(root,'.runtime/explorer-file-drag-tests-'));const output=join(directory,'drag.cjs');
 const presentation=`import {FileCopyOperation} from './client/file-copy';
 export class FileMoveModal{constructor(operation,folder){this.operation=operation;this.initialFolder=folder;this.kind='move';this.containerEl={isConnected:true,ownerDocument:operation.document};operation.app.dialogs.push(this)}open(document){this.isOpen=true;document.modals.push(this.containerEl)}release(){this.isOpen=false;this.containerEl.isConnected=false;this.operation.document.modals=this.operation.document.modals.filter(e=>e!==this.containerEl)}}
 export function openFileCopy(captured,folder){let modal;const operation=new FileCopyOperation(captured,()=>!!modal?.isOpen);Object.defineProperty(operation,'document',{get:()=>captured.document});modal=new FileMoveModal(operation,folder);modal.kind='copy';operation.close=()=>{operation.retire();modal.release()};modal.open(captured.document)}`;
 await build({stdin:{contents:'export {retireLeafMenuIntent} from "./client/leaf-menu-intent";export * from "./client/explorer-file-drag";export * from "./client/explorer-note-drag";export {Vault,TFile,TFolder} from "./client/vault";export {ExplorerSelection} from "./client/file-explorer-model";',resolveDir:root,loader:'ts'},outfile:output,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'declared-move-copy-chooser-presentation',setup(b){b.onResolve({filter:/^\.\/file-(?:move|copy)-modal$/},args=>({path:args.path,namespace:'recording-chooser'}));b.onLoad({filter:/.*/,namespace:'recording-chooser'},()=>({contents:presentation,resolveDir:root}))}}]});api=createRequire(import.meta.url)(output);
});
after(async()=>{assert.equal(resolve(directory,'..'),resolve(root,'.runtime'));await rm(directory,{recursive:true})});
const entry=path=>{const name=path.split('/').at(-1),dot=name.lastIndexOf('.');return{path,name,basename:dot<0?name:name.slice(0,dot),extension:dot<0?'':name.slice(dot+1),stat:{size:4,mtime:1,ctime:1}}};
// Real Vault entities, selection, capture/gesture/operation logic. Chooser presentation and transport are declared recording boundaries; actual native/OPFS input/storage is verified separately.
function fixture(paths=['Tree','Tree/Child.md','Raw.fixturebin']){
 const vault=new api.Vault(async()=>assert.fail('Gesture/review performed file I/O'));vault.setSnapshot({root:'owned-vault',name:'Owned',folders:['Tree','Tree/Sub','Destination'],files:['Tree/Child.md','Tree/Sub/Binary.bin','Raw.fixturebin','Peer.md',...Array.from({length:65},(_,i)=>'Many/'+i+'.md')].map(entry)});
 const document={defaultView:{closed:false},body:{isConnected:true},modals:[],querySelectorAll(){return this.modals}},surface={ownerDocument:document,isConnected:true,checkVisibility:()=>true},parent={},tree={},group={},plugin={},mutation={};
 const view={isLoaded:true,containerEl:surface},leaf={id:'source',view,parent,pinned:false,getRoot:()=>tree,isVisible:()=>true};
 const workspace={windows:[],registeredViewCreators:{markdown:{}},isChangingFiles:false,isChangingLayout:false,getLeafById:id=>id===leaf.id?leaf:null,getGroup:()=>group,viewTypeForExtension:ext=>ext==='md'?'markdown':null,ownsFileMutation:token=>token===mutation};leaf.workspace=workspace;
 const app={vault,workspace,dialogs:[],core:{busy:false,isEnabled:()=>true,getPluginById:()=>plugin},changingVault:false,fileManager:new Proxy({},{get(){assert.fail('Drop/review reached storage')}})};
 const selection=new api.ExplorerSelection(),visible=vault.getAllLoadedFiles().filter(f=>!f.isRoot?.()).map(file=>({path:file.path,file}));for(const path of paths)selection.choose(visible,{path,file:vault.getAbstractFileByPath(path)},true);const plan=selection.snapshot(visible);assert.notEqual(typeof plan,'string');
 const data=new Map([['text/plain','Accidental selected text'],['text/uri-list','https://fixture.invalid']]),transfer={get types(){return[...data.keys()]},setData:(k,v)=>data.set(k,v),getData:k=>data.get(k)??'',clearData:k=>data.delete(k)};
 const f={app,vault,workspace,document,surface,parent,tree,group,plugin,view,leaf,mutation,selection,visible,plan,transfer,epoch:0,live:true,refusals:[],source:{}};
 f.begin=()=>{const epoch=f.epoch;return api.beginMixedExplorerDrag(app,transfer,{source:f.source,plan:f.plan,document,leaf,gestureCurrent:()=>f.live&&selection.current(plan,visible),leaseCurrent:()=>f.epoch===epoch,refused:message=>f.refusals.push(message)})};
 f.target=path=>{const folder=vault.getFolderByPath(path);return{folder,current:api.captureExplorerDropTarget(app,folder,surface,()=>f.live,leaf)}};
 return f;
}
test('destination lease retains pin/group intent even when restored before its next ownership check',()=>{
 for(const change of['pin','group']){
  const f=fixture(),target=f.target('Destination');assert.equal(target.current(),true);
  // The actual WorkspaceLeaf.setPinned/Workspace.setGroup setters publish this weak intent token.
  // This fixture declares their publication boundary; the hidden renderer test calls the real setters.
  api.retireLeafMenuIntent(f.leaf);
  if(change==='pin'){f.leaf.pinned=true;f.leaf.pinned=false}else{const original=f.workspace.getGroup;f.workspace.getGroup=()=>({});f.workspace.getGroup=original}
  assert.equal(target.current(),false,'Restoring '+change+' must not revive the accepted receiving owner');
 }
});

test('mixed drag uses only an opaque token and opens the existing normalized chooser at the accepted folder without storage',()=>{
 const f=fixture(),drag=f.begin(),target=f.target('Destination');assert.ok(drag);assert.equal(drag.mime,api.EXPLORER_FILE_DRAG);assert.equal(f.transfer.effectAllowed,'copyMove');assert.deepEqual(f.transfer.types,[api.EXPLORER_FILE_DRAG]);assert.match(f.transfer.getData(drag.mime),/^[a-f0-9-]{36}$/);assert.equal(f.transfer.getData('text/plain'),'');assert.equal(f.app.dialogs.length,0);
 assert.equal(drag.acceptDrop(target.folder,target.current),true);api.retireExplorerNoteDrag(f.app);f.live=true;drag.review(target.folder,target.current);assert.equal(f.app.dialogs.length,1);const dialog=f.app.dialogs[0];assert.equal(dialog.initialFolder,target.folder);assert.deepEqual(dialog.operation.captured.entries.map(e=>e.path),['Tree','Raw.fixturebin']);assert.equal(dialog.operation.current(),true);dialog.operation.close();
 drag.review(target.folder,target.current);assert.equal(f.app.dialogs.length,1);
});
for(const[platform,ctrlKey,altKey,expected]of[['Win32',true,false,'copy'],['Linux x86_64',true,false,'copy'],['MacIntel',false,true,'copy'],['MacIntel',true,false,'move'],['Win32',false,true,'move'],['Win32',false,false,'move']])test('mixed drop resolves platform modifier '+JSON.stringify({platform,ctrlKey,altKey}),()=>{assert.equal(api.explorerFileDropAction({ctrlKey,altKey},platform),expected)});

for(const destination of['Destination','/'])test('sealed mixed copy drop owns its actual engine at '+destination+' after ordinary dragend, without storage',()=>{
 const f=fixture(),drag=f.begin(),target=f.target(destination);assert.equal(drag.acceptDrop(target.folder,target.current,'copy'),true);api.retireExplorerNoteDrag(f.app);drag.review(target.folder,target.current,'move');assert.equal(f.app.dialogs.length,1);const dialog=f.app.dialogs[0];assert.equal(dialog.kind,'copy');assert.equal(dialog.initialFolder,target.folder);assert.deepEqual(dialog.operation.captured.entries.map(e=>e.path),['Tree','Raw.fixturebin']);assert.equal(dialog.operation.current(),true);assert.equal(dialog.operation.reviewed,null);assert.equal(dialog.operation.completed.size,0);drag.review(target.folder,target.current);assert.equal(f.app.dialogs.length,1);dialog.operation.close();assert.equal(dialog.operation.current(),false);
});

test('foreign drop actions cannot select a writer or revive an offered gesture',()=>{
 for(const action of['link','COPY',null,{},'']){const f=fixture(),drag=f.begin(),target=f.target('Destination');assert.equal(drag.acceptDrop(target.folder,target.current,action),false);drag.review(target.folder,target.current);assert.equal(f.app.dialogs.length,0);api.retireExplorerNoteDrag(f.app)}
});

test('a root handoff survives normal gesture retirement and its own exact mutation barrier',()=>{
 const f=fixture(),drag=f.begin(),target=f.target('/');assert.equal(drag.acceptDrop(target.folder,target.current),true);api.retireExplorerNoteDrag(f.app);drag.review(target.folder,target.current);const op=f.app.dialogs[0].operation;assert.equal(f.app.dialogs[0].initialFolder,f.vault.getRoot());f.workspace.isChangingFiles=true;assert.equal(op.current(f.mutation),true);assert.equal(op.current({}),false);f.workspace.isChangingFiles=false;assert.equal(op.current(f.mutation),false);op.close();
});
test('cancellation and supersession permanently retire handoff callbacks without clearing selection',()=>{
 for(const cancel of['retire','supersede']){const f=fixture(),old=f.begin(),target=f.target('Destination');if(cancel==='retire')api.retireExplorerNoteDrag(f.app);else assert.ok(f.begin());assert.equal(old.acceptDrop(target.folder,target.current),false);old.review(target.folder,target.current);assert.equal(f.app.dialogs.length,0);assert.equal(f.selection.size,3);api.retireExplorerNoteDrag(f.app)}
});
test('selected folder self/descendant destinations refuse while another folder and vault root remain eligible',()=>{
 const f=fixture(),drag=f.begin();for(const path of['Tree','Tree/Sub'])assert.equal(api.eligibleExplorerDropFolder(f.app,drag,f.vault.getFolderByPath(path)),false);for(const path of['/','Destination'])assert.equal(api.eligibleExplorerDropFolder(f.app,drag,f.vault.getFolderByPath(path)),true);assert.equal(drag.acceptDrop(f.vault.getFolderByPath('Tree/Sub'),()=>true),false);assert.equal(f.app.dialogs.length,0);api.retireExplorerNoteDrag(f.app);
});
test('larger complete groups use all 64 entries and oversized/empty malformed plans refuse without a token',()=>{
 const f=fixture(Array.from({length:64},(_,i)=>'Many/'+i+'.md')),drag=f.begin();assert.equal(drag.plan.items.length,64);api.retireExplorerNoteDrag(f.app);
 for(const items of[[],Array.from({length:65},(_,i)=>({path:'Many/'+i+'.md',file:f.vault.getFileByPath('Many/'+i+'.md')}))]){const data=new Map(),transfer={types:[],setData:(k,v)=>data.set(k,v),clearData(){}};assert.equal(api.beginMixedExplorerDrag(f.app,transfer,{source:{},plan:{items,revision:0},document:f.document,leaf:f.leaf,gestureCurrent:()=>true,leaseCurrent:()=>true}),null);assert.equal(data.size,0)}
});
for(const mode of['selection-intent','source-path','source-stat','adapter','read-only','provider','source-window'])test('queued mixed review refuses retired '+mode+' without opening a chooser',()=>{
 const f=fixture(),drag=f.begin(),target=f.target('Destination');assert.equal(drag.acceptDrop(target.folder,target.current),true);api.retireExplorerNoteDrag(f.app);
 if(mode==='selection-intent')f.epoch+=2;if(mode==='source-path')f.vault.getFolderByPath('Tree').path='Elsewhere';if(mode==='source-stat')f.vault.getFileByPath('Tree/Child.md').stat.mtime++;if(mode==='adapter')f.vault.adapter={};if(mode==='read-only')f.vault.readOnly=true;if(mode==='provider')f.workspace.registeredViewCreators.markdown={};if(mode==='source-window')f.document.defaultView.closed=true;
 drag.review(target.folder,target.current);assert.equal(f.app.dialogs.length,0);assert.equal(drag.acceptDrop(target.folder,target.current),false);
});
for(const mode of['folder-path','folder-parent','surface','surface-document','window','provider','pin','group','root','layout'])test('destination lease permanently refuses changed '+mode,()=>{
 const f=fixture(),t=f.target('Destination');assert.equal(t.current(),true);
 if(mode==='folder-path')t.folder.path='Renamed';if(mode==='folder-parent')t.folder.parent={};if(mode==='surface')f.surface.isConnected=false;if(mode==='surface-document')f.surface.ownerDocument={};if(mode==='window')f.document.defaultView.closed=true;if(mode==='provider')f.app.core.getPluginById=()=>({});if(mode==='pin')f.leaf.pinned=true;if(mode==='group')f.workspace.getGroup=()=>({});if(mode==='root')f.vault.rootPath='later';if(mode==='layout')f.workspace.isChangingLayout=true;
 assert.equal(t.current(),false);if(mode==='pin')f.leaf.pinned=false;if(mode==='layout')f.workspace.isChangingLayout=false;assert.equal(t.current(),false);
});
test('the accepted destination and lease cannot be replaced between drop and queued review',()=>{
 const f=fixture(),drag=f.begin(),t=f.target('Destination');assert.equal(drag.acceptDrop(t.folder,t.current),true);api.retireExplorerNoteDrag(f.app);drag.review(f.vault.getRoot(),t.current);drag.review(t.folder,t.current);assert.equal(f.app.dialogs.length,0);
});
test('read-only source offers never publish an app gesture or a writer',()=>{
 const f=fixture();f.vault.readOnly=true;assert.equal(f.begin(),null);assert.equal(api.currentExplorerNoteDrag(f.app),null);assert.equal(f.transfer.getData(api.EXPLORER_FILE_DRAG),'');assert.equal(f.app.dialogs.length,0);
});
