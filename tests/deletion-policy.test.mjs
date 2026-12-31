import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {root} from './host.mjs';
let api,modalApi,directory;const originalDocument=globalThis.document;
before(async()=>{
 directory=await mkdtemp(join(root,'.runtime/deletion-policy-tests-'));const output=join(directory,'policy.cjs');
 await build({stdin:{contents:'export * from "./client/deletion-policy";export {Vault,TFile,TFolder} from "./client/vault";export {ExplorerSelection} from "./client/file-explorer-model";export {Workspace} from "./client/workspace";export {FileView} from "./client/views";export {captureFileMenuSource} from "./client/file-menu-source";',resolveDir:root,loader:'ts'},outfile:output,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'declared-deletion-presentation-ports',setup(b){
  b.onResolve({filter:/^\.\/deletion-modal$/},()=>({path:'modals',namespace:'deletion-ports'}));
  b.onLoad({filter:/.*/,namespace:'deletion-ports'},()=>({contents:`export class FileDeletionModal{constructor(app,file,trash,current){Object.assign(this,{app,file,trash,current,doNotAskAgain:false});}prompt(document){return this.app.port.confirm(this,document)}release(){this.app.port.releases++}whenIdle(){return this.app.port.whenIdle?.()??Promise.resolve()}}
   export class AttachmentDeletionModal{constructor(app,files,current,remove,receipts,previewCurrent=current){Object.assign(this,{app,files,current,remove,receipts,previewCurrent})}prompt(document){return this.app.port.attachments(this,document)}release(){this.app.port.releases++}whenIdle(){return this.app.port.whenIdle?.()??Promise.resolve()}}`}));
  b.onResolve({filter:/^\.\/file-move-modal$/},()=>({path:'unused-move',namespace:'unused-move'}));b.onLoad({filter:/.*/,namespace:'unused-move'},()=>({contents:'export class FileMoveModal{}'}));
 }}]});api=createRequire(import.meta.url)(output);
 const modalOutput=join(directory,'modals.cjs');await build({stdin:{contents:'export * from "./client/deletion-modal";export {Vault,TFile,TFolder} from "./client/vault";',resolveDir:root,loader:'ts'},outfile:modalOutput,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'declared-modal-and-icon-dom-ports',setup(b){
  b.onResolve({filter:/^\.\/ui$/},()=>({path:'base-modal',namespace:'base-modal'}));b.onLoad({filter:/.*/,namespace:'base-modal'},()=>({contents:`export class Modal{constructor(app){this.app=app;this.containerEl=document.createElement('div');this.containerEl.className='modal-container';this.modalEl=document.createElement('div');this.titleEl=document.createElement('h2');this.contentEl=document.createElement('div');this.modalEl.append(this.titleEl,this.contentEl);this.containerEl.append(this.modalEl);this.scope={keys:[],register:(mods,key,callback)=>this.scope.keys.push({key,callback})};this.isOpen=false;}setTitle(text){this.titleEl.textContent=text;return this}open(doc){this.isOpen=true;doc.body.append(this.containerEl);this.onOpen?.()}close(){if(!this.isOpen)return;this.isOpen=false;this.onClose?.();this.containerEl.remove()}}`}));
  b.onResolve({filter:/^\.\/icons$/},()=>({path:'icons',namespace:'icons'}));b.onLoad({filter:/.*/,namespace:'icons'},()=>({contents:'export const icon=name=>{const e=document.createElement("span");e.dataset.icon=name;return e}'}));
  b.onResolve({filter:/^\.\/deletion-previews$/},()=>({path:'preview-handles',namespace:'preview-handles'}));b.onLoad({filter:/.*/,namespace:'preview-handles'},()=>({contents:`export function createDeletionPreview(app,file,container,current){const port=app.previewPort??(app.previewPort={created:[],disposed:[]});port.created.push({file,container,current});return{ready:port.ready??Promise.resolve(),dispose:async()=>{port.disposed.push(file.path);await port.disposal}}}`}));
 }}]});modalApi=createRequire(import.meta.url)(modalOutput);
});
after(async()=>{if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;assert.equal(resolve(directory,'..'),resolve(root,'.runtime'));await rm(directory,{recursive:true})});
const gate=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}},tick=()=>new Promise(r=>setImmediate(r));
const fileEntry=path=>{const name=path.split('/').at(-1),dot=name.lastIndexOf('.');return{path,name,basename:dot<0?name:name.slice(0,dot),extension:dot<0?'':name.slice(dot+1),stat:{size:4,mtime:1,ctime:1}}};
function fixture(config={}, options={}){
 const data={promptDelete:false,deleteUnlinkedAttachments:'never',trashOption:'local',future:{keep:['λ',9001]},...config},f={data,owner:true,log:[],events:[],reads:[],updates:[],releases:0,issues:[],denied:new Set(),refs:{'Notes/Source.md':{'Assets/Owned.bin':1,'Assets/Shared.svg':1,'Assets/More.custom':1,'Other.md':1,'Board.canvas':1,'Table.base':1},'Notes/Peer.md':{'Assets/Shared.svg':0}},versions:new Map(),guards:new Set()};
 const vault=f.vault=new api.Vault(async()=>assert.fail('Unexpected transport'),undefined,key=>data[key]);
 f.snapshot={root:'fixture-root',name:'Fixture',folders:['Notes','Assets','Folder','Folder/Empty'],files:['Notes/Source.md','Notes/Second.md','Notes/Peer.md','Assets/Owned.bin','Assets/Shared.svg','Assets/More.custom','Other.md','Board.canvas','Table.base','Folder/Inside.md'].map(fileEntry)};vault.setSnapshot(f.snapshot);
 for(const entry of f.snapshot.files)f.versions.set(entry.path,'v:'+entry.path);
 f.document={defaultView:{closed:false},body:{isConnected:true}};f.configurationOwner={};const configOwner=()=>f.configurationOwner;
 const workspace=f.workspace={windows:[],registeredViewCreators:{markdown:{}},isChangingFiles:false,isChangingLayout:false,sessions:new Map(),leaves:()=>f.leaf?[f.leaf]:[],getLeafById:id=>f.leaf?.id===id?f.leaf:null,getGroup:()=>f.group,viewTypeForExtension:ext=>ext==='md'?'markdown':null,ownsFileMutation:token=>workspace.isChangingFiles&&token===f.mutation};
 f.group={};f.mutation={};
 const metadata=f.metadata={resolvedLinks:structuredClone(f.refs),refresh:async()=>{await f.metadataGate;metadata.resolvedLinks=Object.fromEntries(Object.entries(f.refs).filter(([path])=>vault.getFileByPath(path)).map(([path,value])=>[path,{...value}]))},getIssues:()=>f.issues,getDocument:path=>path.endsWith('.md')&&vault.getFileByPath(path)?{document:{version:f.versions.get(path)}}:null,getBacklinksForFile:()=>({count:()=>0})};
 const app=f.app={vault,workspace,metadataCache:metadata,core:{busy:false},changingVault:false,configuration:{getOwner:configOwner,update:async(id,change)=>{await f.writeGate;change(data);f.updates.push(structuredClone(data));return{root:vault.rootPath,id,version:'ack',data:structuredClone(data)}}},registerLeaveGuard:guard=>{f.guards.add(guard);return()=>f.guards.delete(guard)},saveAll:()=>assert.fail('Saved unrelated drafts')};
 vault.getFileInfo=async file=>{f.reads.push(file.path);await f.readGate;return{file,version:f.versions.get(file.path)}};
 vault.folderManifest=async folder=>Promise.all(vault.folderFiles(folder).map(async file=>({path:file.path,version:(await vault.getFileInfo(file)).version})));
 vault.adapter.exists=async path=>{f.events.push('exists:'+path);await f.existsGate;return!!vault.getAbstractFileByPath(path)};
 Object.defineProperty(vault,'supportsSystemTrash',{get:()=>options.systemSupported??true});
 f.port=app.port={releases:0,confirm:async modal=>{f.events.push('confirm:'+modal.file.path);f.lastPrimary=modal;await f.confirmGate;modal.doNotAskAgain=!!f.doNotAskAgain;return f.confirmResults?.shift()??f.confirmResult??true},attachments:async modal=>{f.events.push('attachments:'+modal.files.map(file=>file.path).join(','));f.lastAttachments=modal;await f.attachmentGate;if(f.cancelAttachments)return false;const files=f.choose?modal.files.filter(f.choose):modal.files;await modal.remove(files);return true}};
 app.fileManager={removeReviewedEntry:async(file,mode,review)=>{
  const path=file.path;f.log.push({path,mode});f.events.push('remove:'+path);workspace.isChangingFiles=true;
  try{
   f.beforeStorage?.(file,review);if(!review.current(f.mutation))throw Error('Owner retired before storage');await f.storageGate;if(f.denied.has(path))throw Error('Controlled storage refusal');
   const folder=file instanceof api.TFolder;f.snapshot={...f.snapshot,files:f.snapshot.files.filter(file=>file.path!==path&&!(folder&&file.path.startsWith(path+'/'))),folders:f.snapshot.folders.filter(p=>p!==path&&!(folder&&p.startsWith(path+'/')))};vault.setSnapshot(f.snapshot);
   if(!f.omitAck)review.acknowledged({path,kind:folder?'folder':'file',mode,storedPath:mode==='vault'?'.trash/'+file.name:mode==='system'?'Recycle/'+file.name:null});
   if(f.leaf&&f.leaf.view.file&&(f.leaf.view.file===file||folder&&f.leaf.view.file.path.startsWith(path+'/'))){f.leaf.view={getViewType:()=> 'empty',isLoaded:true,containerEl:{isConnected:true,ownerDocument:f.document}}}
   review.transitioned?.();await metadata.refresh();f.afterStorage?.(file,review);
  }finally{workspace.isChangingFiles=false}
 }};
 f.source=vault.getFileByPath('Notes/Source.md');f.start=(file=f.source)=>api.promptForDeletion(app,file,{document:f.document,leaf:f.leaf,current:()=>f.owner});
 f.attachLeaf=file=>{f.leaf={id:'owned',workspace,view:{file,isLoaded:true,containerEl:{isConnected:true,ownerDocument:f.document},getViewType:()=> 'markdown'},containerEl:{ownerDocument:f.document},parent:{},pinned:false,getRoot:()=>f.tree,isVisible:()=>true};f.tree={};return f.leaf};
 return f;
}

for(const[raw,expected]of [['Asset.png',true],['Notes/File.MD',false],['Board.Canvas',false],['Table.BASE',false],['.md',true],['.canvas',true],['.base',true],['no-extension',true],['Parent.with.dot/File',true],['Assets/.md',false]])test('original whole-path attachment classification '+raw,()=>assert.equal(api.deletionAttachmentPath(raw),expected));
for(const[raw,mode]of [['local','vault'],['system','system'],['none','permanent'],['future',null],[{},null],[false,null]])test('configured trash dispatch '+JSON.stringify(raw),async()=>{const f=fixture({trashOption:raw});assert.equal(await f.start(),true);assert.deepEqual(f.log,mode?[{path:f.source.path,mode}]:[]);assert.equal(!!f.vault.getFileByPath(f.source.path),!mode)});
test('unsupported system capability falls back to local while a supported writer error propagates',async()=>{const f=fixture({trashOption:'system'},{systemSupported:false});await f.start();assert.equal(f.log[0].mode,'vault');const denied=fixture({trashOption:'system'});denied.denied.add(denied.source.path);await assert.rejects(denied.start(),/storage refusal/);assert.deepEqual(denied.log,[{path:denied.source.path,mode:'system'}]);assert.ok(denied.vault.getFileByPath(denied.source.path))});
for(const raw of[false,0,'',null])test('raw falsey prompt skips primary confirmation '+JSON.stringify(raw),async()=>{const f=fixture({promptDelete:raw});await f.start();assert.equal(f.events.some(e=>e.startsWith('confirm:')),false)});
for(const raw of[true,1,'false',{},[]])test('raw truthy prompt asks without repairing the imported value '+JSON.stringify(raw),async()=>{const f=fixture({promptDelete:raw});f.confirmResult=false;assert.equal(await f.start(),false);assert.equal(f.events[0],'confirm:Notes/Source.md');assert.deepEqual(f.log,[]);assert.deepEqual(f.data.promptDelete,raw);assert.deepEqual(f.updates,[])});
test('accepted do-not-ask writes the one canonical field before storage and preserves opaque settings',async()=>{const f=fixture({promptDelete:true});f.doNotAskAgain=true;await f.start();assert.equal(f.data.promptDelete,false);assert.equal(f.updates.length,1);assert.deepEqual(f.data.future,{keep:['λ',9001]});const canceled=fixture({promptDelete:true});canceled.doNotAskAgain=true;canceled.confirmResult=false;await canceled.start();assert.equal(canceled.data.promptDelete,true);assert.equal(canceled.updates.length,0)});
test('failed do-not-ask acknowledgement leaves the source untouched and is observable',async()=>{const f=fixture({promptDelete:true});f.doNotAskAgain=true;const g=gate();f.writeGate=g.promise;const task=f.start();await tick();g.reject(Error('Controlled config refusal'));await assert.rejects(task,/config refusal/);assert.deepEqual(f.log,[]);assert.equal(f.data.promptDelete,true)});
test('ask defaults to all unlinked targets, including ordinary links, while zero-count shared keys protect attachments',async()=>{const f=fixture({deleteUnlinkedAttachments:'ask'});await f.start();assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md','Assets/Owned.bin','Assets/More.custom']);assert.ok(f.vault.getFileByPath('Assets/Shared.svg'));assert.ok(f.vault.getFileByPath('Other.md'));assert.ok(f.vault.getFileByPath('Board.canvas'));assert.ok(f.vault.getFileByPath('Table.base'));assert.equal(f.events[0],'remove:Notes/Source.md');assert.match(f.events[1],/^attachments:/)});
test('cancelling the attachment prompt retains primary deletion and every attachment',async()=>{const f=fixture({deleteUnlinkedAttachments:'ask'});f.cancelAttachments=true;assert.equal(await f.start(),true);assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md']);assert.ok(f.vault.getFileByPath('Assets/Owned.bin'));assert.ok(f.vault.getFileByPath('Assets/More.custom'))});
test('an explicit checkbox subset removes only the chosen unlinked target',async()=>{const f=fixture({deleteUnlinkedAttachments:'ask'});f.choose=file=>file.extension==='custom';await f.start();assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md','Assets/More.custom']);assert.ok(f.vault.getFileByPath('Assets/Owned.bin'))});
for(const policy of['never','future',false,null,{}])test('nondeleting attachment policy '+JSON.stringify(policy),async()=>{const f=fixture({deleteUnlinkedAttachments:policy});await f.start();assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md']);assert.equal(f.lastAttachments,undefined)});
test('always deletes serially after primary, rereads destination for each file and captures attachment policy before primary prompt',async()=>{const f=fixture({promptDelete:true,deleteUnlinkedAttachments:'always',trashOption:'local'});const old=f.port.confirm;f.port.confirm=async modal=>{const result=await old(modal);f.data.deleteUnlinkedAttachments='never';f.data.trashOption='none';return result};f.afterStorage=file=>{if(file.path==='Assets/Owned.bin')f.data.trashOption='local'};await f.start();assert.deepEqual(f.log,[{path:'Notes/Source.md',mode:'permanent'},{path:'Assets/Owned.bin',mode:'permanent'},{path:'Assets/More.custom',mode:'vault'}])});
test('folder deletion includes its saved descendants but never collects their outside attachments',async()=>{const f=fixture({deleteUnlinkedAttachments:'always'});f.refs['Folder/Inside.md']={'Assets/Owned.bin':1};await f.start(f.vault.getFolderByPath('Folder'));assert.deepEqual(f.log.map(c=>c.path),['Folder']);assert.ok(f.vault.getFileByPath('Assets/Owned.bin'));assert.equal(f.lastAttachments,undefined)});
test('candidate collection deduplicates the actual resolved object path',()=>{const f=fixture();f.metadata.resolvedLinks['Notes/Source.md']={'Assets/Owned.bin':1,'alias.bin':1};const get=f.vault.getFileByPath.bind(f.vault);f.vault.getFileByPath=path=>get(path==='alias.bin'?'Assets/Owned.bin':path);assert.deepEqual(api.deletionCandidates(f.app,f.source).map(file=>file.path),['Assets/Owned.bin'])});
test('independent dirty peer session and view identities remain untouched',async()=>{const f=fixture({deleteUnlinkedAttachments:'always'}),peer={dirty:true,document:{version:'v:Notes/Peer.md'},text:'MANUAL Ω',selection:{},undo:{}};f.workspace.sessions.set('Notes/Peer.md',peer);await f.start();assert.equal(f.workspace.sessions.get('Notes/Peer.md'),peer);assert.equal(peer.dirty,true);assert.equal(peer.text,'MANUAL Ω')});
test('a dirty selected primary refuses before storage while retaining its draft',async()=>{const f=fixture(),session={dirty:true,text:'Unsaved'};f.workspace.sessions.set(f.source.path,session);await assert.rejects(f.start(),/selected file.*draft was retained/);assert.deepEqual(f.log,[]);assert.equal(f.workspace.sessions.get(f.source.path),session)});
test('dirty selected attachment refuses the complete optional phase while retaining the primary receipt',async()=>{const f=fixture({deleteUnlinkedAttachments:'always'});f.workspace.sessions.set('Assets/More.custom',{dirty:true});await assert.rejects(f.start(),/selected file.*draft was retained/);assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md']);assert.ok(f.vault.getFileByPath('Assets/Owned.bin'))});
test('new inbound references while the attachment picker is open exclude that file at confirmation',async()=>{const f=fixture({deleteUnlinkedAttachments:'ask'}),old=f.port.attachments;f.port.attachments=async modal=>{f.refs['Notes/Peer.md']['Assets/Owned.bin']=1;await f.metadata.refresh();return old(modal)};await f.start();assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md','Assets/More.custom'])});
test('incomplete metadata refuses attachment cleanup before primary mutation',async()=>{const f=fixture({deleteUnlinkedAttachments:'always'});f.issues=[{path:'Other.md',message:'Unsupported encoding'}];await assert.rejects(f.start(),/metadata errors/);assert.deepEqual(f.log,[])});
test('an acknowledged active-source empty view is handed off to the attachment phase',async()=>{const f=fixture({deleteUnlinkedAttachments:'always'}),leaf=f.attachLeaf(f.source);await f.start();assert.equal(leaf.view.getViewType(),'empty');assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md','Assets/Owned.bin','Assets/More.custom'])});
test('a replacement after the writer-owned view transition retires attachments',async()=>{const f=fixture({deleteUnlinkedAttachments:'always'});f.attachLeaf(f.source);f.afterStorage=file=>{if(file===f.source)f.leaf.view={isLoaded:true,containerEl:{ownerDocument:f.document,isConnected:true},getViewType:()=> 'empty'}};await assert.rejects(f.start(),/changed/);assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md'])});
test('a missing acknowledgement never turns an absent primary into permission for attachment cleanup',async()=>{const f=fixture({deleteUnlinkedAttachments:'always'});f.omitAck=true;await assert.rejects(f.start(),/changed|not acknowledged/);assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md']);assert.ok(f.vault.getFileByPath('Assets/Owned.bin'))});
test('a later attachment refusal preserves earlier receipts without replaying the source',async()=>{const f=fixture({deleteUnlinkedAttachments:'always'});f.denied.add('Assets/More.custom');await assert.rejects(f.start(),/storage refusal/);assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md','Assets/Owned.bin','Assets/More.custom']);assert.equal(f.vault.getFileByPath('Notes/Source.md'),null);assert.equal(f.vault.getFileByPath('Assets/Owned.bin'),null);assert.ok(f.vault.getFileByPath('Assets/More.custom'))});
for(const replacement of['owner','adapter','selection','configuration','config-dir','window','root','layout'])test('held source review retires changed '+replacement,async()=>{const f=fixture(),g=gate();f.readGate=g.promise;const task=f.start();await tick();if(replacement==='owner')f.owner=false;if(replacement==='adapter')f.vault.adapter={};if(replacement==='selection')f.vault.beginSelection();if(replacement==='configuration')f.configurationOwner={};if(replacement==='config-dir')Object.defineProperty(f.vault,'configDir',{value:'.other'});if(replacement==='window')f.document.defaultView.closed=true;if(replacement==='root')f.vault.rootPath='other';if(replacement==='layout')f.workspace.isChangingLayout=true;g.resolve();await assert.rejects(task,/changed/);assert.deepEqual(f.log,[])});
test('duplicate readiness for one source joins its real pending task',async()=>{const f=fixture(),g=gate();f.readGate=g.promise;const first=f.start(),second=f.start();assert.equal(first,second);g.resolve();await first;assert.equal(f.log.length,1)});
test('a synchronous reentrant prompt joins the installed task instead of a placeholder result',async()=>{const f=fixture({promptDelete:true}),g=gate();let reentered;f.port.confirm=()=>{reentered=f.start();return g.promise};const task=f.start();assert.equal(reentered,task);g.resolve(true);assert.equal(await task,true);assert.equal(f.log.length,1)});
test('selected deletion awaits exists for each source and advances after primary Cancel',async()=>{const f=fixture({promptDelete:true});f.confirmResults=[false,true];const second=f.vault.getFileByPath('Notes/Second.md');assert.equal(await api.promptForDeletionSelection(f.app,[f.source,second],{document:f.document,current:()=>f.owner}),true);assert.deepEqual(f.events.filter(e=>/^(exists|confirm):/.test(e)),['exists:Notes/Source.md','confirm:Notes/Source.md','exists:Notes/Second.md','confirm:Notes/Second.md']);assert.ok(f.vault.getFileByPath(f.source.path));assert.equal(f.vault.getFileByPath(second.path),null)});
test('selected deletion skips already removed descendants without claiming an acknowledgement for them',async()=>{const f=fixture(),folder=f.vault.getFolderByPath('Folder'),child=f.vault.getFileByPath('Folder/Inside.md');await api.promptForDeletionSelection(f.app,[folder,child],{document:f.document});assert.deepEqual(f.log.map(c=>c.path),['Folder']);assert.deepEqual(f.events.filter(e=>e.startsWith('exists:')),['exists:Folder','exists:Folder/Inside.md'])});
test('idle observation waits for a selected action still held before its first item exists result',async()=>{const f=fixture(),g=gate();f.existsGate=g.promise;const task=api.promptForDeletionSelection(f.app,[f.source],{document:f.document});let idle=false;const waiting=api.whenDeletionIdle(f.app).then(()=>idle=true);await tick();assert.equal(idle,false);g.resolve();await task;await waiting;assert.equal(idle,true)});
test('ordered selection preserves insertion order while standard reviews retain tree order',()=>{const s=new api.ExplorerSelection(),a={},b={},c={},visible=[{path:'A.md',file:a},{path:'B.md',file:b},{path:'C.md',file:c}];s.choose(visible,visible[2]);s.choose(visible,visible[0],true);s.choose(visible,visible[1],true);assert.deepEqual(s.orderedSnapshot(visible).items.map(i=>i.path),['C.md','A.md','B.md']);assert.deepEqual(s.snapshot(visible).items.map(i=>i.path),['A.md','B.md','C.md']);const newer={};const changed=[visible[0],{path:'B.md',file:newer},visible[2]];assert.deepEqual(s.orderedSnapshot(changed).items.map(i=>i.path),['C.md','A.md']);assert.equal(s.has('B.md',newer),false)});
test('read-only request refuses before showing a prompt or reading saved versions',async()=>{const f=fixture({promptDelete:true});f.vault.readOnly=true;await assert.rejects(f.start(),/read-only/);assert.deepEqual(f.events,[]);assert.deepEqual(f.reads,[]);assert.deepEqual(f.log,[])});
test('a same-stat storage-version change during preflight refuses before writing',async()=>{const f=fixture(),get=f.vault.getFileInfo;let reads=0;f.vault.getFileInfo=async file=>{if(++reads===2)f.versions.set(file.path,'changed');return get(file)};await assert.rejects(f.start(),/selected file changed/);assert.deepEqual(f.log,[])});
test('same-path replacement before the second selected item never inherits its old intent',async()=>{const f=fixture(),second=f.vault.getFileByPath('Notes/Second.md');f.afterStorage=file=>{if(file===f.source){const without={...f.snapshot,files:f.snapshot.files.filter(file=>file.path!==second.path)};f.vault.setSnapshot(without);f.vault.setSnapshot(f.snapshot)}};await assert.rejects(api.promptForDeletionSelection(f.app,[f.source,second],{document:f.document}),/changed/);assert.equal(f.log.length,1);assert.notEqual(f.vault.getFileByPath(second.path),second)});

function realViewRemoval(f){
 const leaf=f.attachLeaf(f.source),old=Object.assign(Object.create(api.FileView.prototype),{file:f.source,containerEl:{ownerDocument:f.document,isConnected:true,contains:()=>false,remove(){this.isConnected=false}},prepareClose:async()=>{},cancelPreparedClose:()=>{},unloadAndWait:async()=>{old.isLoaded=false},getViewType:()=> 'markdown'});Object.defineProperty(old,'isLoaded',{value:true,writable:true});
 leaf.view=old;leaf.history=[];leaf.historyIndex=0;leaf.run=async fn=>fn();leaf.updateHeader=()=>{};f.workspace.fileViewTypes=new Set(['markdown']);f.workspace.acceptFileRemoval=file=>api.Workspace.prototype.acceptFileRemoval.call(f.workspace,file);
 f.workspace.applyLeafState=async leaf=>{await api.FileView.prototype.closeView.call(leaf.view);leaf.view={isLoaded:true,getViewType:()=> 'empty',containerEl:{isConnected:true,ownerDocument:f.document}}};
 f.app.fileManager.removeReviewedEntry=async(file,mode,review)=>{f.workspace.isChangingFiles=true;try{
  if(!review.current(f.mutation))throw Error('owner before storage');const stage=await api.Workspace.prototype.prepareFileRemoval.call(f.workspace,file);f.snapshot={...f.snapshot,files:f.snapshot.files.filter(entry=>entry.path!==file.path)};f.vault.setSnapshot(f.snapshot);review.acknowledged({path:file.path,kind:'file',mode,storedPath:'.trash/'+file.name});f.log.push({path:file.path,mode});await stage.commit();f.beforeTransition?.(file);review.transitioned?.();await f.metadata.refresh();f.afterStorage?.(file,review);
 }finally{f.workspace.isChangingFiles=false}};return{leaf,old};
}
for(const policy of['never','always'])test('real prepared view commit unloads and clears old file before owned '+policy+' handoff',async()=>{
 const f=fixture({deleteUnlinkedAttachments:policy}),{leaf,old}=realViewRemoval(f);assert.equal(await f.start(),true);assert.equal(old.file,null);assert.equal(old.isLoaded,false);assert.equal(leaf.view.getViewType(),'empty');assert.deepEqual(f.log.map(e=>e.path),policy==='always'?['Notes/Source.md','Assets/Owned.bin','Assets/More.custom']:['Notes/Source.md']);
});
test('selected active-view deletion hands off its stamped original file across real unload before the next item',async()=>{
 const f=fixture(),{leaf,old}=realViewRemoval(f),second=f.vault.getFileByPath('Notes/Second.md');await api.promptForDeletionSelection(f.app,[f.source,second],{document:f.document,leaf});assert.equal(old.file,null);assert.deepEqual(f.log.map(e=>e.path),['Notes/Source.md','Notes/Second.md']);
});
test('primary acknowledgement never bypasses a separately revoked permanent origin',async()=>{
 const f=fixture({deleteUnlinkedAttachments:'always'});f.afterStorage=file=>{if(file===f.source)f.owner=false};await assert.rejects(f.start(),/changed/);assert.deepEqual(f.log.map(e=>e.path),['Notes/Source.md']);assert.ok(f.vault.getFileByPath('Assets/Owned.bin'));
});
test('a zero-candidate primary succeeds despite unrelated optional-cleanup metadata issues',async()=>{
 const f=fixture({deleteUnlinkedAttachments:'ask'});f.refs[f.source.path]={};f.issues=[{path:'Other.md',message:'Unrelated metadata issue'}];assert.equal(await f.start(),true);assert.deepEqual(f.log.map(e=>e.path),['Notes/Source.md']);
});
test('renaming an offered attachment while its picker is open cannot transfer delete intent to the new path',async()=>{
 const f=fixture({deleteUnlinkedAttachments:'ask'}),original=f.port.attachments;f.port.attachments=async modal=>{const file=modal.files[0],old=file.path;f.vault.files.delete(old);file.path='Assets/Renamed.bin';f.vault.files.set(file.path,file);f.snapshot={...f.snapshot,files:f.snapshot.files.map(entry=>entry.path===old?{...entry,path:file.path,name:'Renamed.bin',basename:'Renamed',extension:'bin'}:entry)};f.vault.setSnapshot(f.snapshot);f.versions.set(file.path,'v:'+old);return original(modal)};
 await assert.rejects(f.start(),/changed/);assert.ok(f.vault.getFileByPath('Assets/Renamed.bin'));assert.deepEqual(f.log.map(e=>e.path),['Notes/Source.md']);
});
test('a synchronous exists callback observes the already published selected-deletion task',async()=>{
 const f=fixture(),g=gate();let done=false,idle;f.vault.adapter.exists=()=>{idle=api.whenDeletionIdle(f.app).then(()=>done=true);return g.promise};const task=api.promptForDeletionSelection(f.app,[f.source],{document:f.document});await tick();const premature=done;g.resolve(true);await task;await idle;assert.equal(premature,false);assert.equal(done,true);
});
test('a reference accepted at the final writer guard protects an attachment after review',async()=>{
 const f=fixture({deleteUnlinkedAttachments:'always'});f.beforeStorage=file=>{if(file.path==='Assets/Owned.bin'){f.refs['Notes/Peer.md'][file.path]=1;f.metadata.resolvedLinks['Notes/Peer.md'][file.path]=1}};await assert.rejects(f.start(),/Owner retired|changed/);assert.ok(f.vault.getFileByPath('Assets/Owned.bin'));assert.ok(f.vault.getFileByPath('Assets/More.custom'));assert.equal(f.vault.getFileByPath(f.source.path),null);
});
function originFixture(policy='always'){
 const f=fixture({deleteUnlinkedAttachments:policy}),{leaf,old}=realViewRemoval(f),plugin={};f.workspace.layoutReady=true;f.app.core.isEnabled=()=>true;f.app.internalPlugins={getEnabledPluginById:()=>plugin};
 const anchor={ownerDocument:f.document,isConnected:true},origin=api.captureFileMenuSource(f.app,anchor,leaf,()=>f.owner);
 const start=()=>api.promptForDeletion(f.app,f.source,{document:f.document,leaf,current:()=>origin.current(),sourceCurrent:()=>f.vault.getFileByPath(f.source.path)===f.source,
  transitioned:(file,_mutation,receipt)=>origin.acknowledgeRemovalTransition(file,receipt)});
 return{f,leaf,old,origin,start};
}
test('generated menu origin adopts only its acknowledged empty transition while source-only eligibility retires',async()=>{
 const{f,origin,start,old}=originFixture();assert.equal(origin.current(),true);assert.equal(await start(),true);assert.equal(old.file,null);assert.equal(origin.current(),true);assert.deepEqual(f.log.map(e=>e.path),['Notes/Source.md','Assets/Owned.bin','Assets/More.custom']);
});
test('a generated menu keeps independent availability revocation live after its own source handoff',async()=>{
 const{f,start}=originFixture();f.afterStorage=file=>{if(file===f.source)f.owner=false};await assert.rejects(start(),/changed/);assert.deepEqual(f.log.map(e=>e.path),['Notes/Source.md']);assert.ok(f.vault.getFileByPath('Assets/Owned.bin'));
});
for(const kind of['parent','pin','provider'])test('writer-owned origin handoff rejects unrelated changed '+kind,async()=>{
 const{f,leaf,start}=originFixture();f.beforeTransition=file=>{if(file===f.source){if(kind==='parent')leaf.parent={};if(kind==='pin')leaf.pinned=true;if(kind==='provider')f.workspace.registeredViewCreators.markdown={}}};await assert.rejects(start(),/changed/);assert.deepEqual(f.log.map(e=>e.path),['Notes/Source.md']);assert.ok(f.vault.getFileByPath('Assets/Owned.bin'));
});
test('single-request leave waits for pending work and propagates unexpected preview cleanup failure',async()=>{
 const f=fixture({promptDelete:true}),g=gate();f.confirmGate=g.promise;f.port.whenIdle=async()=>{throw Error('Controlled cleanup failure')};const task=f.start(),result=assert.rejects(task,/cleanup could not finish/),leaving=[...f.guards][0](),leaveResult=assert.rejects(leaving,/cleanup could not finish/);g.resolve(false);await Promise.all([result,leaveResult]);assert.equal(f.guards.size,0);
});
test('selected-request leave propagates a child cleanup failure without relying on another guard iteration',async()=>{
 const f=fixture({promptDelete:true}),g=gate();f.confirmGate=g.promise;f.port.whenIdle=async()=>{throw Error('Controlled cleanup failure')};const task=api.promptForDeletionSelection(f.app,[f.source],{document:f.document});const result=assert.rejects(task,/cleanup could not finish/);await tick();const leaving=[...f.guards][0](),leaveResult=assert.rejects(leaving,/cleanup could not finish/);g.resolve(false);await Promise.all([result,leaveResult]);assert.equal(f.guards.size,0);
});

// Actual renderer classes; only base-modal/DOM/icon primitives are declared ports.
// Geometry, focus and physical bytes are checked separately in the real hidden hosts.
class Element {
 constructor(doc,tag){this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.dataset={};this.children=[];this.parentElement=null;this.listeners=new Map();this.attributes=new Map();this.style={};this.hidden=false;this.checked=false;this.disabled=false;this.indeterminate=false;this.className='';this.textContent='';this.isConnected=false;this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(' '),...names])].join(' ')},toggle:(name,value)=>{const set=new Set(this.className.split(' '));const add=value??!set.has(name);if(add)set.add(name);else set.delete(name);this.className=[...set].join(' ');return add},contains:name=>this.className.split(' ').includes(name)};}
 setAttribute(k,v){this.attributes.set(k,String(v))}getAttribute(k){return this.attributes.get(k)??null}removeAttribute(k){this.attributes.delete(k)}
 connected(value){this.isConnected=value;for(const child of this.children)child.connected(value)}
 append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;node.ownerDocument=this.ownerDocument;this.children.push(node);node.connected(this.isConnected)}}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null;this.connected(false)}
 addEventListener(name,fn){const listeners=this.listeners.get(name)??[];listeners.push(fn);this.listeners.set(name,listeners)}
 querySelectorAll(selector){const out=[];for(const child of this.children){if(selector==='img'&&child.tagName==='IMG'||selector==='.modal-container'&&child.classList.contains('modal-container'))out.push(child);out.push(...child.querySelectorAll(selector))}return out}
 emit(name,details={}){const event={type:name,target:this,currentTarget:this,button:0,defaultPrevented:false,stopped:false,preventDefault(){this.defaultPrevented=true},stopPropagation(){this.stopped=true},...details};for(const fn of this.listeners.get(name)??[])fn(event);return event}
 click(){if(this.disabled)return;if(this.tagName==='INPUT'&&this.type==='checkbox'){this.checked=!this.checked;const event=this.emit('click');if(!event.defaultPrevented)this.emit('change');else this.checked=!this.checked;return}this.emit('click')}
}
function documentPort(){const doc={defaultView:{closed:false},createElement:tag=>new Element(doc,tag),createTextNode:text=>Object.assign(new Element(doc,'#text'),{textContent:text}),querySelectorAll:selector=>doc.body.querySelectorAll(selector)};doc.body=new Element(doc,'body');doc.body.connected(true);return doc}
const find=(root,key,value)=>{if(root.dataset?.[key]!==undefined&&(value===undefined||root.dataset[key]===value))return root;for(const child of root.children??[]){const result=find(child,key,value);if(result)return result}return null};
function modalFixture(){const f=fixture();f.document=documentPort();globalThis.document=f.document;f.app.vault=f.vault=new modalApi.Vault(async()=>assert.fail('Unexpected renderer transport'));f.vault.setSnapshot(f.snapshot);f.source=f.vault.getFileByPath('Notes/Source.md');f.vault.getResourcePath=file=>'/fixture-resource/'+encodeURIComponent(file.path);return f}
test('real primary renderer uses original English, accepted checkbox intent, Enter and Cancel ownership',async()=>{
 const f=modalFixture(),modal=new modalApi.FileDeletionModal(f.app,f.source,'none',()=>f.owner),task=modal.prompt(f.document);
 assert.equal(modal.titleEl.textContent,'Delete file');assert.ok(modal.contentEl.children.some(el=>el.textContent==='Are you sure you want to delete “Source.md”?'));assert.ok(modal.contentEl.children.some(el=>el.textContent==='The file will be permanent deleted.'));
 const checkbox=find(modal.containerEl,'deletionDoNotAskAgain');assert.equal(checkbox.tabIndex,-1);checkbox.click();assert.equal(modal.doNotAskAgain,true);modal.scope.keys.find(k=>k.key==='Enter').callback();assert.equal(await task,true);assert.equal(modal.isOpen,false);
 const canceled=new modalApi.FileDeletionModal(f.app,f.source,'local',()=>true),cancelTask=canceled.prompt(f.document);find(canceled.containerEl,'deletionAction','cancel').click();assert.equal(await cancelTask,false);
});
test('real primary renderer omits desktop checkbox for a declared mobile presentation and cancels outside click',async()=>{
 const f=modalFixture(),modal=new modalApi.FileDeletionModal(f.app,f.source,'system',()=>true,true),task=modal.prompt(f.document);assert.equal(find(modal.containerEl,'deletionDoNotAskAgain'),null);modal.containerEl.click();assert.equal(await task,false);
});
test('real primary renderer shows supplied nonempty-folder warnings and singular/plural backlinks',async()=>{
 const f=modalFixture(),folder=new modalApi.FileDeletionModal(f.app,f.vault.getFolderByPath('Folder'),'local',()=>true),folderTask=folder.prompt(f.document);
 assert.equal(folder.titleEl.textContent,'Delete folder');assert.ok(folder.contentEl.children.some(el=>el.textContent==='This folder is not empty.'));assert.ok(folder.contentEl.children.some(el=>el.textContent==='If you continue, all files inside this folder will be deleted.'));folder.release();assert.equal(await folderTask,false);
 for(const count of[1,2]){f.app.metadataCache.getBacklinksForFile=()=>({count:()=>count});const modal=new modalApi.FileDeletionModal(f.app,f.source,'system',()=>true),task=modal.prompt(f.document);assert.ok(modal.contentEl.children.some(el=>el.textContent===(count===1?'There is currently 1 link pointing to this file.':'There are currently 2 links pointing to this file.')));modal.release();assert.equal(await task,false)}
});
test('real attachment tree defaults all checked, folders become indeterminate, and gallery checkbox clicks share selection',async()=>{
 const f=modalFixture(),files=['Assets/Owned.bin','Assets/Shared.svg','Assets/More.custom'].map(path=>f.vault.getFileByPath(path)),modal=new modalApi.AttachmentDeletionModal(f.app,files,()=>f.owner,async()=>{},()=>[]),task=modal.prompt(f.document);
 assert.deepEqual(modal.getCheckedFiles(),files);assert.equal(find(modal.containerEl,'deletionTree').hidden,false);assert.equal(find(modal.containerEl,'deletionGallery').hidden,true);
 find(modal.containerEl,'deletionFileCheck','Assets/Owned.bin').click();const folder=find(modal.containerEl,'deletionFolderCheck','Assets');assert.equal(folder.checked,false);assert.equal(folder.indeterminate,true);
 find(modal.containerEl,'deletionView','gallery').click();const tile=find(modal.containerEl,'deletionGalleryPath','Assets/Owned.bin'),checkbox=tile.children[0];assert.equal(checkbox.checked,false);checkbox.click();assert.equal(checkbox.checked,true);assert.deepEqual(modal.getCheckedFiles(),files);
 tile.emit('click',{button:2});assert.deepEqual(modal.getCheckedFiles(),files);tile.emit('click',{defaultPrevented:true});assert.deepEqual(modal.getCheckedFiles(),files);tile.click();assert.equal(modal.getCheckedFiles().includes(files[0]),false);
 find(modal.containerEl,'deletionView','tree').click();assert.equal(find(modal.containerEl,'deletionFileCheck','Assets/Owned.bin').checked,false);folder.click();assert.deepEqual(modal.getCheckedFiles(),files);assert.equal(folder.indeterminate,false);
 modal.containerEl.click();assert.equal(modal.isOpen,true);find(modal.containerEl,'deletionAction','cancel').click();assert.equal(await task,false);await modal.whenIdle();
 const retained=find(modal.containerEl,'deletionFileCheck','Assets/Owned.bin');retained.click();assert.deepEqual(modal.getCheckedFiles(),files);
});
test('real attachment renderer retains partial receipts and retries only checked surviving identities',async()=>{
 const f=modalFixture(),files=['Assets/Owned.bin','Assets/More.custom'].map(path=>f.vault.getFileByPath(path)),receipts=[],calls=[];let first=true;
 const modal=new modalApi.AttachmentDeletionModal(f.app,files,()=>true,async selected=>{calls.push(selected.map(f=>f.path));if(first){first=false;receipts.push({path:files[0].path});throw Error('Controlled optional phase refusal')}},()=>receipts),task=modal.prompt(f.document);
 find(modal.containerEl,'deletionAction','confirm').click();await tick();assert.equal(modal.isOpen,true);assert.match(find(modal.containerEl,'deletionStatus').textContent,/Completed removals were retained.*optional phase refusal/);assert.equal(find(modal.containerEl,'deletionFileCheck',files[0].path).disabled,true);
 find(modal.containerEl,'deletionAction','confirm').click();assert.equal(await task,true);assert.deepEqual(calls,[[files[0].path,files[1].path],[files[1].path]]);
});
test('real attachment renderer keeps pending controls and close inert until the accepted removal settles',async()=>{
 const f=modalFixture(),file=f.vault.getFileByPath('Assets/Owned.bin'),g=gate(),modal=new modalApi.AttachmentDeletionModal(f.app,[file],()=>true,()=>g.promise,()=>[]),task=modal.prompt(f.document);
 find(modal.containerEl,'deletionAction','confirm').click();assert.equal(find(modal.containerEl,'deletionAction','cancel').disabled,true);modal.close();assert.equal(modal.isOpen,true);g.resolve();assert.equal(await task,true);assert.equal(modal.isOpen,false);
});
test('gallery previews start lazily once and retain their handles across tree/gallery switches',async()=>{
 const f=modalFixture(),files=['Assets/Owned.bin','Assets/Shared.svg'].map(path=>f.vault.getFileByPath(path)),modal=new modalApi.AttachmentDeletionModal(f.app,files,()=>true,async()=>{},()=>[]),task=modal.prompt(f.document);
 assert.equal(f.app.previewPort,undefined);find(modal.containerEl,'deletionView','gallery').click();assert.equal(f.app.previewPort.created.length,2);find(modal.containerEl,'deletionView','tree').click();find(modal.containerEl,'deletionView','gallery').click();assert.equal(f.app.previewPort.created.length,2);
 find(modal.containerEl,'deletionAction','cancel').click();assert.equal(await task,false);await modal.whenIdle();assert.deepEqual(f.app.previewPort.disposed,files.map(file=>file.path));
});
test('modal idle drains accepted preview loads and disposal after the gallery closes',async()=>{
 const f=modalFixture(),load=gate(),dispose=gate(),file=f.vault.getFileByPath('Assets/Owned.bin');f.app.previewPort={created:[],disposed:[],ready:load.promise,disposal:dispose.promise};const modal=new modalApi.AttachmentDeletionModal(f.app,[file],()=>true,async()=>{},()=>[]),task=modal.prompt(f.document);
 find(modal.containerEl,'deletionView','gallery').click();find(modal.containerEl,'deletionAction','cancel').click();assert.equal(await task,false);let done=false;const idle=modal.whenIdle().then(()=>done=true);await tick();assert.equal(done,false);assert.deepEqual(f.app.previewPort.disposed,[file.path]);load.resolve();await tick();assert.equal(done,false);dispose.resolve();await idle;assert.equal(done,true);assert.equal(f.app.previewPort.created[0].current(),false);
});
test('real acknowledged removals retire preview handles before later optional work finishes',async()=>{
 const f=modalFixture(),file=f.vault.getFileByPath('Assets/Owned.bin'),receipts=[],g=gate(),modal=new modalApi.AttachmentDeletionModal(f.app,[file],()=>true,async()=>{receipts.push({path:file.path});modal.refreshReceipts();await g.promise},()=>receipts),task=modal.prompt(f.document);
 find(modal.containerEl,'deletionView','gallery').click();find(modal.containerEl,'deletionAction','confirm').click();await tick();assert.deepEqual(f.app.previewPort.disposed,[file.path]);assert.equal(modal.isOpen,true);g.resolve();assert.equal(await task,true);await modal.whenIdle();assert.deepEqual(f.app.previewPort.disposed,[file.path]);
});
test('unexpected preview cleanup failure remains observable through the owned drain',async()=>{
 const f=modalFixture(),file=f.vault.getFileByPath('Assets/Owned.bin'),g=gate();f.app.previewPort={created:[],disposed:[],disposal:g.promise};const modal=new modalApi.AttachmentDeletionModal(f.app,[file],()=>true,async()=>{},()=>[]),task=modal.prompt(f.document);
 find(modal.containerEl,'deletionView','gallery').click();find(modal.containerEl,'deletionAction','cancel').click();assert.equal(await task,false);const idle=modal.whenIdle();g.reject(Error('Controlled preview cleanup refusal'));await assert.rejects(idle,error=>/previews.*cleanup/.test(error.message)&&error.errors.some(e=>/cleanup refusal/.test(e.message)));
});

test('gallery lifetime observations during an owned snapshot removal do not retire the request or offered group before acknowledgement',async()=>{
 const f=fixture({deleteUnlinkedAttachments:'ask'}),observed=[],original=f.port.attachments;
 f.attachLeaf(f.source);
 f.port.attachments=async modal=>{
  const ref=f.vault.on('snapshot-changed',()=>{observed.push({changing:f.workspace.isChangingFiles,current:modal.previewCurrent()})});
  try{return await original(modal)}finally{f.vault.offref(ref)}
 };
 assert.equal(await f.start(),true);
 assert.deepEqual(observed,[{changing:true,current:true},{changing:true,current:true}]);
 assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md','Assets/Owned.bin','Assets/More.custom']);
});

test('a gallery lifetime observer still sees permanent origin revocation during an owned optional write',async()=>{
 const f=fixture({deleteUnlinkedAttachments:'ask'}),original=f.port.attachments;let modal,observed;
 f.port.attachments=async value=>{modal=value;return original(value)};
 f.beforeStorage=file=>{if(file!==f.source){f.owner=false;observed=modal.previewCurrent()}};
 await assert.rejects(f.start(),/retired|changed/);
 assert.equal(observed,false);assert.equal(f.vault.getFileByPath('Notes/Source.md'),null);
 assert.ok(f.vault.getFileByPath('Assets/Owned.bin'));assert.ok(f.vault.getFileByPath('Assets/More.custom'));
});

test('a gallery snapshot during the writer preliminary refresh cannot retire deletion before its token is offered',async()=>{
 const f=fixture({deleteUnlinkedAttachments:'ask'}),observed=[],original=f.port.attachments;
 f.port.attachments=async modal=>{
  const ref=f.vault.on('snapshot-changed',()=>observed.push(modal.previewCurrent()));
  // FileManager refreshes metadata after entering withFileMutation, before
  // invoking the reviewed operation with the mutation token.
  f.beforeStorage=file=>{if(file!==f.source)f.vault.setSnapshot(f.snapshot)};
  try{return await original(modal)}finally{f.vault.offref(ref)}
 };
 assert.equal(await f.start(),true);
 assert.deepEqual(observed,[false,true,false,true]);
 assert.deepEqual(f.log.map(c=>c.path),['Notes/Source.md','Assets/Owned.bin','Assets/More.custom']);
});
