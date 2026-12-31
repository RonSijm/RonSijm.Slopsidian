import assert from'node:assert/strict';
import{before,after,test}from'node:test';
import{mkdtemp,rm}from'node:fs/promises';
import{join,resolve}from'node:path';
import{createRequire}from'node:module';
import{build}from'esbuild';
import{root}from'./host.mjs';
let api,directory;
before(async()=>{directory=await mkdtemp(join(root,'.runtime/file-removal-tests-'));const output=join(directory,'removal.cjs');await build({stdin:{contents:'export {FileRemovalOperation} from "./client/file-removal";export {captureFileMove} from "./client/file-move";export {Vault,TFile,TFolder} from "./client/vault";export {Workspace} from "./client/workspace";export {FileView} from "./client/views";',resolveDir:root,loader:'ts'},outfile:output,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'declared-unused-move-chooser-presentation',setup(b){b.onResolve({filter:/^\.\/file-move-modal$/},()=>({path:'unused-chooser',namespace:'unused-chooser'}));b.onLoad({filter:/.*/,namespace:'unused-chooser'},()=>({contents:'export class FileMoveModal{}'}))}}]});api=createRequire(import.meta.url)(output)});
after(async()=>{assert.equal(resolve(directory,'..'),resolve(root,'.runtime'));await rm(directory,{recursive:true})});
const entry=path=>{const name=path.split('/').at(-1),dot=name.lastIndexOf('.');return{path,name,basename:dot<0?name:name.slice(0,dot),extension:dot<0?'':name.slice(dot+1),stat:{size:4,mtime:1,ctime:1}}};
// Real Vault entities and captured/reviewed operation. The writer is a declared recording boundary;
// real FileManager/storage and actual renderer input have separate integration checks.
function fixture(paths=['Tree','Tree/Child.md','Notes/Saved.md','Raw.fixturebin'],options={}){
 const vault=new api.Vault(async()=>assert.fail('The model issued transport I/O'));
 const f={snapshot:{root:'owned-vault',name:'Owned',folders:['Tree','Tree/Empty','Tree/Empty/Nested','Notes','Empty only'],files:['Tree/Child.md','Tree/Raw.bin','Notes/Saved.md','Raw.fixturebin','Peer.md',...Array.from({length:65},(_,i)=>'Many/'+i+'.md')].map(entry)},owner:true,epoch:0,log:[],reads:[],denied:new Set(),ackCount:0};if(options.size)f.snapshot.files.find(file=>file.path==='Raw.fixturebin').stat.size=options.size;vault.setSnapshot(f.snapshot);f.vault=vault;
 const doc=f.document={defaultView:{closed:false},body:{isConnected:true}},surface=f.surface={ownerDocument:doc,isConnected:true},parent=f.parent={},tree=f.tree={},group=f.group={},plugin=f.plugin={},mutation=f.mutation={};
 const leaf=f.leaf={id:'source',view:{isLoaded:true,containerEl:surface},parent,pinned:false,getRoot:()=>tree,isVisible:()=>true};
 const workspace=f.workspace={windows:[],registeredViewCreators:{markdown:{}},isChangingFiles:false,isChangingLayout:false,sessions:new Map(),leaves:()=>[leaf],getLeafById:id=>id===leaf.id?leaf:null,getGroup:()=>group,viewTypeForExtension:ext=>ext==='md'?'markdown':null,ownsFileMutation:token=>workspace.isChangingFiles&&token===mutation};leaf.workspace=workspace;
 const versions=f.versions=new Map(f.snapshot.files.map(file=>[file.path,'v:'+file.path]));
 vault.getFileInfo=async file=>{f.reads.push(file.path);await f.readGate;return{file,version:versions.get(file.path)}};vault.folderManifest=async folder=>Promise.all(vault.folderFiles(folder).map(async file=>({path:file.path,version:(await vault.getFileInfo(file)).version})));
 const app=f.app={vault,workspace,core:{busy:false,isEnabled:()=>true,getPluginById:()=>plugin},changingVault:false,metadataCache:{getDocument:path=>path.endsWith('.md')?{document:{version:versions.get(path)}}:undefined},saveAll:()=>assert.fail('Review saved a source or unrelated draft')};
 const captured=f.captured=api.captureFileMove(app,paths.map(path=>vault.getAbstractFileByPath(path)),doc,leaf,()=>f.owner&&f.epoch===0);assert.ok(captured);
 f.operation=new api.FileRemovalOperation(captured,()=>f.owner,()=>{f.ackCount++});
 app.fileManager={removeReviewedEntry:async(file,mode,review)=>{
  const path=file.path;f.log.push({path,mode});workspace.isChangingFiles=true;
  try{
   f.beforeStorage?.(file,review);if(!review.current(mutation))throw Error('Owner retired before storage');if(f.denied.has(path))throw Error('Synthetic final storage refusal');
   const folder=file instanceof api.TFolder;f.snapshot={...f.snapshot,files:f.snapshot.files.filter(file=>file.path!==path&&!(folder&&file.path.startsWith(path+'/'))),folders:f.snapshot.folders.filter(p=>p!==path&&!(folder&&p.startsWith(path+'/')))};vault.setSnapshot(f.snapshot);
   if(!f.omitAck)review.acknowledged({path,kind:folder?'folder':'file',mode,storedPath:mode==='vault'?'.trash/'+file.name:mode==='system'?'C:\\$Recycle.Bin\\owned-'+file.name:null});
   f.afterStorage?.(file,review);
  }finally{workspace.isChangingFiles=false}
 }};
 return f;
}
test('real capture normalizes a selected folder and child once; review reads saved versions and every empty folder without writing',async()=>{
 const f=fixture(),plans=await f.operation.review('vault');assert.deepEqual(plans.map(p=>p.entry.path),['Tree','Notes/Saved.md','Raw.fixturebin']);assert.deepEqual(plans[0].folders,['Tree/Empty','Tree/Empty/Nested']);assert.deepEqual(plans[0].manifest.map(m=>m.path),['Tree/Child.md','Tree/Raw.bin']);assert.deepEqual(f.log,[]);assert.equal(f.operation.canConfirm,true);assert.ok(Object.isFrozen(plans));
});
test('confirmation keeps unrelated dirty sessions unsaved and requires real acknowledgements for every whole selected root',async()=>{
 const f=fixture(),peer={dirty:true,text:'Unwritten peer',document:{version:'v:Peer.md'}};f.workspace.sessions.set('Peer.md',peer);f.workspace.hasUnsavedChanges=true;await f.operation.review('vault');const result=await f.operation.confirm('vault');assert.equal(result.error,null);assert.equal(result.remaining,0);assert.equal(result.completed.length,3);assert.equal(f.ackCount,3);assert.equal(f.workspace.sessions.get('Peer.md'),peer);assert.equal(peer.dirty,true);assert.equal(f.vault.getFileByPath('Peer.md').path,'Peer.md');assert.equal(f.operation.canConfirm,false);assert.ok((await f.operation.confirm('vault')).error);assert.equal(f.log.length,3);
});
for(const path of['Tree/Child.md','Notes/Saved.md','Raw.fixturebin'])test('a dirty selected source refuses the whole group before versions or storage: '+path,async()=>{
 const f=fixture();f.workspace.sessions.set(path,{dirty:true});await assert.rejects(f.operation.review('vault'),/selected file.*draft was retained/);assert.deepEqual(f.log,[]);assert.deepEqual(f.reads,[]);
});
test('a later remaining version change refuses the whole batch before the first removal',async()=>{
 const f=fixture();await f.operation.review('vault');f.versions.set('Raw.fixturebin','changed-version-with-same-model-stat');const result=await f.operation.confirm('vault');assert.match(result.error,/reviewed file changed/);assert.deepEqual(f.log,[]);assert.equal(result.completed.length,0);assert.equal(f.operation.canConfirm,false);assert.ok(f.vault.getFolderByPath('Tree'));
});
test('an externally added empty directory retires a reviewed folder even when all file versions match',async()=>{
 const f=fixture();await f.operation.review('vault');f.vault.setSnapshot({...f.snapshot,folders:[...f.snapshot.folders,'Tree/Unexpected empty']});const result=await f.operation.confirm('vault');assert.match(result.error,/changed/);assert.equal(result.retired,true);assert.deepEqual(f.log,[]);
});
test('acknowledged roots survive a final pre-storage refusal; retry touches only the remaining binary',async()=>{
 const f=fixture();f.denied.add('Raw.fixturebin');await f.operation.review('vault');const partial=await f.operation.confirm('vault');assert.equal(partial.completed.length,2);assert.equal(partial.remaining,1);assert.match(partial.error,/Completed removals were retained/);assert.equal(f.operation.canConfirm,true);f.denied.clear();const done=await f.operation.confirm('vault');assert.equal(done.error,null);assert.equal(done.remaining,0);assert.deepEqual(f.log.map(c=>c.path),['Tree','Notes/Saved.md','Raw.fixturebin','Raw.fixturebin']);
});
test('a consumer failure after a real acknowledgement cannot replay that removed folder',async()=>{
 const f=fixture();let failed=false;f.afterStorage=file=>{assert.equal(f.operation.completed.has(f.captured.entries.find(entry=>entry.file===file)),true);if(!failed){failed=true;throw Error('Synthetic delete consumer refusal after receipt')}};await f.operation.review('vault');const partial=await f.operation.confirm('vault');assert.equal(partial.completed.length,1);assert.equal(partial.remaining,2);assert.equal(f.operation.canConfirm,true);assert.equal((await f.operation.confirm('vault')).error,null);assert.equal(f.log.filter(c=>c.path==='Tree').length,1);
});
test('an absent source without an acknowledgement retires all replay instead of assuming success',async()=>{
 const f=fixture();f.omitAck=true;await f.operation.review('vault');const result=await f.operation.confirm('vault');assert.match(result.error,/not acknowledged/);assert.equal(result.completed.length,0);assert.equal(result.retired,true);assert.equal(f.operation.canConfirm,false);await f.operation.confirm('vault');assert.equal(f.log.length,1);
});
test('reusing an acknowledged old source path cannot authorize removal of the replacement',async()=>{
 const f=fixture();f.denied.add('Raw.fixturebin');await f.operation.review('vault');await f.operation.confirm('vault');f.vault.setSnapshot({...f.snapshot,folders:[...f.snapshot.folders,'Tree']});f.denied.clear();const result=await f.operation.confirm('vault');assert.equal(result.retired,true);assert.ok(result.error);assert.equal(f.log.length,3);assert.ok(f.vault.getFolderByPath('Tree'));
});
test('permanent removal needs a fresh matching review and explicit irreversible acknowledgement',async()=>{
 const f=fixture(['Raw.fixturebin']);assert.equal(f.operation.reviewedMode,'vault');await f.operation.review('permanent');assert.match((await f.operation.confirm('permanent')).error,/Acknowledge/);assert.equal(f.log.length,0);await f.operation.review('permanent');assert.equal((await f.operation.confirm('permanent',true)).error,null);assert.equal(f.operation.completed.values().next().value.storedPath,null);
});
test('an unsupported or changed mode cannot reuse an old review or silently delete permanently',async()=>{
 const f=fixture();Object.defineProperty(f.vault,'supportsSystemTrash',{value:false});await assert.rejects(f.operation.review('system'),/unavailable/);await f.operation.review('vault');assert.match((await f.operation.confirm('permanent',true)).error,/Review/);assert.equal(f.log.length,0);assert.equal(f.operation.canConfirm,false);
});
test('supported system-trash mode delegates complete file/folder roots to the selected method',async()=>{
 const f=fixture();Object.defineProperty(f.vault,'supportsSystemTrash',{value:true});await f.operation.review('system');assert.equal((await f.operation.confirm('system')).error,null);assert.equal(f.log.length,3);assert.ok(f.log.every(c=>c.mode==='system'));
});
test('an empty selected folder is a real reviewed root, not an empty or ignored file subset',async()=>{
 const f=fixture(['Empty only']),plan=await f.operation.review('vault');assert.deepEqual(plan[0].manifest,[]);assert.deepEqual(plan[0].folders,[]);assert.equal((await f.operation.confirm('vault')).error,null);assert.equal(f.vault.getFolderByPath('Empty only'),null);
});
test('all 64 selected file roots are reviewed and acknowledged; 65 roots refuse before reads or writes',async()=>{
 const f=fixture(Array.from({length:64},(_,i)=>'Many/'+i+'.md'));assert.equal((await f.operation.review('vault')).length,64);assert.equal((await f.operation.confirm('vault')).completed.length,64);assert.equal(f.log.length,64);const excessive=fixture(Array.from({length:65},(_,i)=>'Many/'+i+'.md'));await assert.rejects(excessive.operation.review('vault'),/up to 64/);assert.equal(excessive.log.length,0);assert.equal(excessive.reads.length,0);
});
test('aggregate byte limits refuse review without reading or mutating oversized files',async()=>{
 const f=fixture(['Raw.fixturebin'],{size:513*1024*1024});await assert.rejects(f.operation.review('vault'),/MiB/);assert.equal(f.log.length,0);
});
for(const mode of['selection-intent','source-stat','adapter','read-only','provider','source-window','source-pin','source-group','source-parent','root','layout'])test('held removal permanently refuses changed '+mode,async()=>{
 const f=fixture();await f.operation.review('vault');if(mode==='selection-intent')f.epoch+=2;if(mode==='source-stat')f.vault.getFileByPath('Tree/Child.md').stat.mtime++;if(mode==='adapter')f.vault.adapter={};if(mode==='read-only')f.vault.readOnly=true;if(mode==='provider')f.workspace.registeredViewCreators.markdown={};if(mode==='source-window')f.document.defaultView.closed=true;if(mode==='source-pin')f.leaf.pinned=true;if(mode==='source-group')f.workspace.getGroup=()=>({});if(mode==='source-parent')f.leaf.parent={};if(mode==='root')f.vault.rootPath='later-vault';if(mode==='layout')f.workspace.isChangingLayout=true;const result=await f.operation.confirm('vault');assert.equal(result.retired,true);assert.equal(f.log.length,0);f.epoch=0;f.leaf.pinned=false;f.workspace.isChangingLayout=false;assert.equal(f.operation.canConfirm,false);
});
test('a review invalidated during an asynchronous version read cannot become confirmable later',async()=>{
 const f=fixture();let release;f.readGate=new Promise(r=>release=r);const reviewing=f.operation.review('vault');f.operation.invalidate();release();await assert.rejects(reviewing,/changed/);assert.equal(f.operation.canConfirm,false);assert.equal(f.log.length,0);
});

function preparedViews(){
 const f=fixture(['Raw.fixturebin']),file=f.vault.getFileByPath('Raw.fixturebin'),events=[],views=[],leaves=[];
 for(let i=0;i<2;i++){const view=Object.assign(Object.create(api.FileView.prototype),{file,prepareClose:async()=>{events.push('prepare:'+i)},cancelPreparedClose:()=>events.push('cancel:'+i)}),leaf={id:'affected-'+i,view,parent:{},pinned:i===0,containerEl:{ownerDocument:f.document},history:[{type:'markdown',state:{file:file.path}}],historyIndex:0,getRoot:()=>f.tree,run:async action=>action(),updateHeader:()=>{}};views.push(view);leaves.push(leaf)}
 const w=Object.assign(Object.create(api.Workspace.prototype),{leaves:()=>leaves,getLeafById:id=>leaves.find(l=>l.id===id),getGroup:()=>f.group,fileViewTypes:new Set(['markdown']),lastFile:file.path,applyLeafState:async(leaf,state)=>{events.push('empty:'+leaf.id);leaf.view={state}}});return{...f,w,file,events,views,leaves};
}
test('real Workspace preparation retains both actual FileView objects until commit and releases them unchanged on rollback',async()=>{
 const f=preparedViews(),stage=await f.w.prepareFileRemoval(f.file);assert.deepEqual(f.events,['prepare:0','prepare:1']);assert.equal(stage.current(),true);assert.ok(f.leaves.every((l,i)=>l.view===f.views[i]));stage.rollback();assert.ok(f.leaves.every((l,i)=>l.view===f.views[i]));assert.deepEqual(f.events,['prepare:0','prepare:1','cancel:0','cancel:1']);await assert.rejects(stage.commit(),/already released/);
});
test('real Workspace commit closes only the prepared owners and retires their removed-file history after acknowledgement',async()=>{
 const f=preparedViews(),stage=await f.w.prepareFileRemoval(f.file);assert.equal(f.events.some(e=>e.startsWith('empty:')),false);await stage.commit();assert.equal(f.events.filter(e=>e.startsWith('empty:')).length,2);assert.ok(f.leaves.every(l=>l.history.length===0));assert.equal(f.leaves[0].pinned,true);assert.equal(f.w.lastFile,null);
});
test('a replaced affected view refuses ownership and is never closed by an old prepared removal',async()=>{
 const f=preparedViews(),stage=await f.w.prepareFileRemoval(f.file),replacement={value:'new owner'};f.leaves[1].view=replacement;assert.equal(stage.current(),false);await assert.rejects(stage.commit(),/some affected views/);assert.equal(f.leaves[1].view,replacement);assert.equal(f.events.includes('empty:affected-1'),false);
});
test('a later prepare veto leaves every original affected view alive and cancels earlier preparation',async()=>{
 const f=preparedViews();f.views[1].prepareClose=async()=>{throw Error('Synthetic close veto')};await assert.rejects(f.w.prepareFileRemoval(f.file),/close veto/);assert.ok(f.leaves.every((l,i)=>l.view===f.views[i]));assert.equal(f.events.includes('empty:affected-0'),false);assert.ok(f.events.includes('cancel:0'));
});
