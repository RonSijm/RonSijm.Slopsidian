import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {root} from './host.mjs';
let api,directory,originalFetch,active;
before(async()=>{
 directory=await mkdtemp(join(root,'.runtime/file-rename-tests-'));const output=join(directory,'rename.cjs');
 await build({stdin:{contents:'export {retireLeafMenuIntent} from "./client/leaf-menu-intent";export {FileRenameOperation} from "./client/file-rename";export {captureFileMove} from "./client/file-move";export {Vault,TFile,TFolder} from "./client/vault";export {planFileRenames,fileRenameOptions} from "./client/file-rename-model";',resolveDir:root,loader:'ts'},outfile:output,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'declared-unused-move-chooser-presentation',setup(b){b.onResolve({filter:/^\.\/file-move-modal$/},()=>({path:'unused-chooser',namespace:'unused-chooser'}));b.onLoad({filter:/.*/,namespace:'unused-chooser'},()=>({contents:'export class FileMoveModal{}'}))}}]});
 api=createRequire(import.meta.url)(output);originalFetch=globalThis.fetch;
 // Declared recording transport, never an actual filesystem/network. Real Vault moves preserve the actual entities;
 // real FileManager/storage and renderer behavior have separate integration checks.
 globalThis.fetch=async(url,options={})=>{assert.ok(active);const value=await active.transport(String(url),options);return Response.json(value)};
});
after(async()=>{globalThis.fetch=originalFetch;assert.equal(resolve(directory,'..'),resolve(root,'.runtime'));await rm(directory,{recursive:true})});
const options=(change={})=>({find:'',replace:'',prefix:'Renamed ',suffix:'',...change});
const entry=path=>{const name=path.split('/').at(-1),dot=name.lastIndexOf('.');return{path,name,basename:dot<0?name:name.slice(0,dot),extension:dot<0?'':name.slice(dot+1),stat:{size:4,mtime:1,ctime:1}}};
function fixture(paths=['Tree','Tree/Child.md','Notes/Saved.md','Raw.fixturebin'],settings={}){
 const vault=new api.Vault(async()=>{}),f={owner:true,epoch:0,log:[],reads:[],transportCalls:[],denied:new Set(),always:true,physicalTargets:new Set(),nextDocuments:[],ackCount:0};
 f.snapshot={root:'owned-vault',name:'Owned',folders:['Tree','Tree/Empty','Tree/Empty/Nested','Notes','Empty only','Dots.ext'],files:['Tree/Child.md','Tree/Raw.bin','Notes/Saved.md','Raw.fixturebin','Peer.md','README',...Array.from({length:65},(_,i)=>'Many/'+i+'.md')].map(entry)};
 if(settings.size)f.snapshot.files.find(file=>file.path==='Raw.fixturebin').stat.size=settings.size;vault.setSnapshot(f.snapshot);f.vault=vault;active=f;
 f.versions=new Map(f.snapshot.files.map(file=>[file.path,'v:'+file.path]));f.cached=new Map(f.versions);
 const doc=f.document={defaultView:{closed:false},body:{isConnected:true}},container=f.surface={ownerDocument:doc,isConnected:true},parent=f.parent={},tree=f.tree={},group=f.group={},mutation=f.mutation={};
 const leaf=f.leaf={id:'source',view:{isLoaded:true,containerEl:container},parent,pinned:false,getRoot:()=>tree,isVisible:()=>true};
 const workspace=f.workspace={windows:[],registeredViewCreators:{markdown:{}},isChangingFiles:false,isChangingLayout:false,sessions:new Map(),leaves:()=>[leaf],getLeafById:id=>id===leaf.id?leaf:null,getGroup:()=>group,viewTypeForExtension:ext=>ext==='md'?'markdown':null,ownsFileMutation:token=>workspace.isChangingFiles&&token===mutation};leaf.workspace=workspace;
 vault.getConfig=key=>key==='alwaysUpdateLinks'?f.always:false;
 vault.getFileInfo=async file=>{f.reads.push(file.path);await f.readGate;return{file,version:f.versions.get(file.path)}};
 vault.folderManifest=async folder=>Promise.all(vault.folderFiles(folder).map(async file=>({path:file.path,version:(await vault.getFileInfo(file)).version})));
 const app=f.app={vault,workspace,core:{busy:false,isEnabled:()=>true,getPluginById:()=>f.plugin},changingVault:false,metadataCache:{getDocument:path=>path.endsWith('.md')?{document:{version:f.cached.get(path)}}:undefined},saveAll:()=>assert.fail('The rename saved an independent draft')};
 f.transport=async(url,request)=>{
  f.transportCalls.push(url);
  if(url.startsWith('/api/adapter/stat')){const path=new URL(url,'http://fixture.invalid').searchParams.get('path'),file=vault.getAbstractFileByPathInsensitive(path);return f.physicalTargets.has(path)||file?{type:file instanceof api.TFolder?'folder':'file',ctime:1,mtime:1,size:4}:null}
  assert.ok(['/api/files/rename','/api/files/folders/rename'].includes(url),url);const body=JSON.parse(request.body),folder=url.includes('/folders/');
  assert.equal(body.root,vault.rootPath);assert.ok(vault.getAbstractFileByPath(body.path));
  const remap=path=>path===body.path||folder&&path.startsWith(body.path+'/')?body.newPath+path.slice(body.path.length):path;
  const versions=new Map(),cached=new Map();for(const[path,version]of f.versions)versions.set(remap(path),version);for(const[path,version]of f.cached)cached.set(remap(path),version);f.versions=versions;f.cached=cached;
  f.snapshot={...f.snapshot,folders:f.snapshot.folders.map(remap),files:f.snapshot.files.map(file=>({...entry(remap(file.path)),stat:{...file.stat}}))};
  const documents=f.nextDocuments.map(change=>{const file=f.snapshot.files.find(file=>file.path===change.path);assert.ok(file);file.stat={...file.stat,mtime:file.stat.mtime+1};f.versions.set(change.path,change.version);f.cached.set(change.path,change.version);return{file,content:change.content??'declared reference edit',version:change.version,hasBom:false}});f.nextDocuments=[];
  f.storageReached?.();await f.storageGate;
  return{snapshot:f.snapshot,oldPath:body.path,newPath:body.newPath,documents,...(folder?{files:f.snapshot.files.filter(file=>file.path.startsWith(body.newPath+'/')).map(file=>({oldPath:body.path+file.path.slice(body.newPath.length),newPath:file.path}))}:{})};
 };
 const captured=f.captured=api.captureFileMove(app,paths.map(path=>vault.getAbstractFileByPath(path)),doc,leaf,()=>f.owner&&f.epoch===0);assert.ok(captured);
 f.operation=new api.FileRenameOperation(captured,()=>f.owner,async edits=>{f.decisions=(f.decisions??0)+1;await f.decisionGate;f.duringDecision?.();return f.decision!==false},()=>{f.ackCount++;f.onAcknowledged?.()});
 app.fileManager={moveReviewedEntry:async(file,to,review,decide,updateLinks)=>{
  const from=file.path;f.log.push({from,to,folders:review.folders,version:review.version,manifest:review.manifest,updateLinks});workspace.isChangingFiles=true;
  try{
   if(!review.current(mutation))throw Error('Owner retired before storage');f.beforeStorage?.(file,review);if(!review.current(mutation))throw Error('Owner changed before storage');
   if(f.denied.has(from))throw Error('Synthetic final storage refusal');
   if(updateLinks&&f.askEdits){const update=await decide(f.askEdits);f.decided=update;if(!review.current(mutation))throw Error('Owner changed during link decision')}
   if(f.partialCopy){f.physicalTargets.add(to);throw Error('Declared unknown partial destination before response')}
   const result=file instanceof api.TFolder?await vault.moveFolder(file,to,review.manifest,[],review.folders):await vault.moveFile(file,to,review.version,[]);
   if(!f.omitAck)review.acknowledged(result.documents);f.afterStorage?.(file,review);
  }finally{workspace.isChangingFiles=false}
 }};
 return f;
}

test('literal mixed rename planning normalizes a selected folder and child once and keeps each extension and parent',()=>{
 const f=fixture(),plan=api.planFileRenames(f.captured.entries,options(),f.vault.getAllLoadedFiles().map(file=>({path:file.path,kind:file instanceof api.TFolder?'folder':'file'})));
 assert.deepEqual(plan.map(p=>[p.from,p.to]),[['Tree','Renamed Tree'],['Notes/Saved.md','Notes/Renamed Saved.md'],['Raw.fixturebin','Renamed Raw.fixturebin']]);assert.ok(Object.isFrozen(plan));assert.ok(plan.every(Object.isFrozen));assert.deepEqual(f.log,[]);
});
test('folder dots are names, binary compound extensions are preserved and extensionless files remain extensionless',()=>{
 const paths=[{path:'Dots.ext',kind:'folder'},{path:'archive.tar.GZ',kind:'file'},{path:'README',kind:'file'}],plan=api.planFileRenames(paths,options({suffix:' Ω'}),paths);
 assert.deepEqual(plan.map(p=>p.to),['Renamed Dots.ext Ω','Renamed archive.tar Ω.GZ','Renamed README Ω']);
});
test('find is literal, case-sensitive and replaces every match without interpreting regex or replacement syntax',()=>{
 const files=[{path:'A.+A.+.bin',kind:'file'},{path:'a.+ folder',kind:'folder'}],plan=api.planFileRenames(files,options({find:'A.+',replace:'$&',prefix:'',suffix:''}),files);
 assert.equal(plan[0].to,'$&$&.bin');assert.equal(plan[1].to,'a.+ folder');assert.equal(plan[1].noop,true);
});
for(const suffix of['/child','\\child','\u0000','?','*',':','"','|','<','>',' ','\ud800'])test('unsafe generated names refuse the whole plan before storage: '+JSON.stringify(suffix),()=>{
 assert.throws(()=>api.planFileRenames([{path:'A.md',kind:'file'},{path:'B.bin',kind:'file'}],options({suffix}),[]),/unsafe|unsupported/);
});
test('reserved and parser-unsafe names, empty replacements and overlong fields refuse without creating target names',()=>{
 const files=[{path:'Old.md',kind:'file'}];for(const replace of['','CON','New]name','New`name','New(name','New)name',' New'])assert.throws(()=>api.planFileRenames(files,options({find:'Old',replace,prefix:''}),files),/unsafe|unsupported/);
 assert.throws(()=>api.fileRenameOptions(options({find:'',replace:'replacement'})),/text to find/);assert.throws(()=>api.fileRenameOptions(options({prefix:'a'.repeat(257)})),/256/);
});
test('occupied, duplicate, chain and case-only destinations refuse without inventing temporary names',()=>{
 const entries=[{path:'A.md',kind:'file'},{path:'B.md',kind:'file'}];
 assert.throws(()=>api.planFileRenames(entries,options({find:'A',replace:'B',prefix:''}),entries),/occupied|duplicated/);
 assert.throws(()=>api.planFileRenames(entries,options({find:'.',replace:'',prefix:'Same'}),[...entries,{path:'SameA.md',kind:'file'}]),/occupied/);
 assert.throws(()=>api.planFileRenames([{path:'A.md',kind:'file'}],options({find:'A',replace:'a',prefix:''}),entries),/occupied/);
 const duplicated=[{path:'A.md',kind:'file'},{path:'AA.md',kind:'file'}];assert.throws(()=>api.planFileRenames(duplicated,options({find:'A',replace:'',prefix:'Same'}),duplicated),/duplicated/);
});
test('review binds full manifests/empty directories and all fixed destinations without writing or saving drafts',async()=>{
 const f=fixture(),plan=await f.operation.review(options(),false);assert.equal(plan.items.length,3);assert.deepEqual(plan.items[0].folders,['Tree/Empty','Tree/Empty/Nested']);assert.deepEqual(plan.items[0].manifest.map(m=>m.path),['Tree/Child.md','Tree/Raw.bin']);assert.equal(plan.updateLinks,false);assert.ok(Object.isFrozen(plan));assert.ok(Object.isFrozen(plan.options));assert.equal(f.operation.canConfirm,true);assert.deepEqual(f.log,[]);
});
test('unchanged entries stay explicit in a mixed review and never dispatch a storage operation',async()=>{
 const f=fixture(['Notes/Saved.md','Raw.fixturebin']),o=options({find:'Saved',replace:'New',prefix:''}),plan=await f.operation.review(o,false);assert.deepEqual(plan.items.map(p=>p.noop),[false,true]);const result=await f.operation.confirm(o,false);assert.equal(result.error,null);assert.deepEqual(result.completed.map(p=>p.noop),[false,true]);assert.deepEqual(f.log.map(c=>c.from),['Notes/Saved.md']);assert.equal(f.vault.getFileByPath('Raw.fixturebin').path,'Raw.fixturebin');
});
test('an entirely unchanged review explains that no names change and cannot become confirmable',async()=>{
 const f=fixture();await assert.rejects(f.operation.review(options({prefix:''})),/would keep their names/);assert.equal(f.operation.canConfirm,false);assert.deepEqual(f.log,[]);
});
test('real Vault moves retain every original root/descendant identity and independent dirty draft object',async()=>{
 const f=fixture(),roots=f.captured.entries.map(e=>e.file),child=f.vault.getFileByPath('Tree/Child.md'),draft={dirty:true,text:'Independent unwritten peer',document:{version:f.versions.get('Peer.md')}};f.workspace.sessions.set('Peer.md',draft);await f.operation.review(options(),false);const result=await f.operation.confirm(options(),false);assert.equal(result.error,null);assert.equal(result.remaining,0);assert.equal(f.vault.getFolderByPath('Renamed Tree'),roots[0]);assert.equal(f.vault.getFileByPath('Renamed Tree/Child.md'),child);assert.equal(f.vault.getFileByPath('Notes/Renamed Saved.md'),roots[1]);assert.equal(f.vault.getFileByPath('Renamed Raw.fixturebin'),roots[2]);assert.equal(f.workspace.sessions.get('Peer.md'),draft);assert.equal(draft.dirty,true);assert.equal(f.ackCount,3);
});
test('a late remaining version change refuses the whole batch before the first rename',async()=>{
 const f=fixture();await f.operation.review(options(),false);f.versions.set('Raw.fixturebin','external');const result=await f.operation.confirm(options(),false);assert.match(result.error,/reviewed file changed/);assert.equal(result.completed.length,0);assert.equal(f.log.length,0);assert.equal(f.operation.canConfirm,false);
});
test('a destination appearing only in physical storage refuses before any reviewed root is renamed',async()=>{
 const f=fixture();await f.operation.review(options(),false);f.physicalTargets.add('Renamed Raw.fixturebin');const result=await f.operation.confirm(options(),false);assert.match(result.error,/now occupied/);assert.equal(f.log.length,0);assert.equal(f.vault.getFolderByPath('Tree').path,'Tree');
});
test('acknowledged roots survive a final refusal and retry touches only the unfinished original target',async()=>{
 const f=fixture();await f.operation.review(options(),false);f.denied.add('Raw.fixturebin');const result=await f.operation.confirm(options(),false);assert.equal(result.completed.length,2);assert.equal(result.remaining,1);assert.match(result.error,/will not be repeated/);assert.equal(f.operation.canConfirm,true);f.denied.clear();assert.equal((await f.operation.confirm(options(),false)).error,null);assert.deepEqual(f.log.map(c=>c.from),['Tree','Notes/Saved.md','Raw.fixturebin','Raw.fixturebin']);assert.equal(f.log.at(-1).to,'Renamed Raw.fixturebin');
});
test('a post-acknowledgement consumer refusal retains progress before that callback can throw',async()=>{
 const f=fixture();let failed=false;f.onAcknowledged=()=>{assert.equal(f.operation.completed.size,1);if(!failed){failed=true;throw Error('Declared progress consumer refusal')}};await f.operation.review(options(),false);const first=await f.operation.confirm(options(),false);assert.equal(first.completed.length,1);f.onAcknowledged=null;assert.equal((await f.operation.confirm(options(),false)).error,null);assert.equal(f.log.filter(c=>c.from==='Tree').length,1);
});
test('an unacknowledged real Vault move retires replay instead of assuming that the changed path succeeded',async()=>{
 const f=fixture(['Raw.fixturebin']);await f.operation.review(options(),false);f.omitAck=true;const result=await f.operation.confirm(options(),false);assert.match(result.error,/not acknowledged/);assert.equal(result.retired,true);assert.equal(result.completed.length,0);await f.operation.confirm(options(),false);assert.equal(f.log.length,1);
});
test('an unknown physical partial destination retires replay even when the cached source is unchanged',async()=>{
 const f=fixture(['Raw.fixturebin']);await f.operation.review(options(),false);f.partialCopy=true;const result=await f.operation.confirm(options(),false);assert.equal(result.retired,true);assert.match(result.error,/outcome is unconfirmed/);assert.match(result.error,/Raw.fixturebin/);assert.match(result.error,/Renamed Raw.fixturebin/);assert.equal(result.completed.length,0);f.physicalTargets.clear();f.partialCopy=false;await f.operation.confirm(options(),false);assert.equal(f.log.length,1);
});
test('only actual acknowledged reference versions may update a later reviewed source',async()=>{
 const f=fixture(['Tree','Notes/Saved.md']);await f.operation.review(options(),false);f.nextDocuments=[{path:'Notes/Saved.md',version:'owned-reference-v2'}];assert.equal((await f.operation.confirm(options(),false)).error,null);assert.equal(f.log[1].version,'owned-reference-v2');
});
test('naming and link options cannot reuse another review or change a partially completed fixed batch',async()=>{
 const f=fixture();await f.operation.review(options(),false);assert.match((await f.operation.confirm(options({prefix:'Other '}),false)).error,/Review/);assert.equal(f.log.length,0);await f.operation.review(options(),false);assert.match((await f.operation.confirm(options(),true)).error,/Review/);await f.operation.review(options(),false);f.denied.add('Raw.fixturebin');await f.operation.confirm(options(),false);await assert.rejects(f.operation.review(options({suffix:' new'}),false),/fixed names/);assert.equal(f.log.length,3);
});
test('turning link updates off reaches storage without opening a decision; enabled policy uses the real callback result',async()=>{
 const f=fixture(['Raw.fixturebin']);f.always=false;f.askEdits=[{path:'Peer.md',version:'v:Peer.md',content:'reference edit'}];await f.operation.review(options(),false);assert.equal((await f.operation.confirm(options(),false)).error,null);assert.equal(f.decisions,undefined);const g=fixture(['Raw.fixturebin']);g.always=false;g.askEdits=f.askEdits;g.decision=false;await g.operation.review(options(),true);assert.equal((await g.operation.confirm(options(),true)).error,null);assert.equal(g.decisions,1);assert.equal(g.decided,false);
});
test('a queued decision refuses a changed owner even after its source pin is restored',async()=>{
 const f=fixture(['Raw.fixturebin']);f.always=false;f.askEdits=[{path:'Peer.md',version:'v:Peer.md',content:'reference edit'}];f.duringDecision=()=>{f.leaf.pinned=true;api.retireLeafMenuIntent(f.leaf);f.leaf.pinned=false};await f.operation.review(options());const result=await f.operation.confirm(options());assert.equal(result.retired,true);assert.equal(f.vault.getFileByPath('Raw.fixturebin').path,'Raw.fixturebin');assert.equal(f.operation.canConfirm,false);
});
test('retirement during a pending real Vault acknowledgement retains its completed outcome without a lost plan',async()=>{
 const f=fixture(['Raw.fixturebin']);await f.operation.review(options(),false);let release,reached;f.storageGate=new Promise(r=>release=r);const ready=new Promise(r=>reached=r);f.storageReached=reached;const confirming=f.operation.confirm(options(),false);await ready;f.operation.retire();release();const result=await confirming;assert.equal(result.completed.length,1);assert.equal(result.remaining,0);assert.equal(result.retired,true);assert.equal(f.vault.getFileByPath('Renamed Raw.fixturebin').path,'Renamed Raw.fixturebin');
});
test('64 selected roots complete while 65 roots and aggregate oversized sources refuse before reads or writes',async()=>{
 const f=fixture(Array.from({length:64},(_,i)=>'Many/'+i+'.md'));await f.operation.review(options(),false);assert.equal((await f.operation.confirm(options(),false)).completed.length,64);const excessive=fixture(Array.from({length:65},(_,i)=>'Many/'+i+'.md'));await assert.rejects(excessive.operation.review(options()),/up to 64/);assert.equal(excessive.reads.length,0);const large=fixture(['Raw.fixturebin'],{size:513*1024*1024});await assert.rejects(large.operation.review(options()),/MiB/);assert.equal(large.reads.length,0);
});
for(const mode of['selection-intent','source-stat','adapter','read-only','provider','source-window','source-pin','source-group','source-parent','root','layout'])test('held rename permanently refuses changed '+mode,async()=>{
 const f=fixture();await f.operation.review(options(),false);if(mode==='selection-intent')f.epoch+=2;if(mode==='source-stat')f.vault.getFileByPath('Tree/Child.md').stat.mtime++;if(mode==='adapter')f.vault.adapter={};if(mode==='read-only')f.vault.readOnly=true;if(mode==='provider')f.workspace.registeredViewCreators.markdown={};if(mode==='source-window')f.document.defaultView.closed=true;if(mode==='source-pin')f.leaf.pinned=true;if(mode==='source-group')f.workspace.getGroup=()=>({});if(mode==='source-parent')f.leaf.parent={};if(mode==='root')f.vault.rootPath='other';if(mode==='layout')f.workspace.isChangingLayout=true;const result=await f.operation.confirm(options(),false);assert.equal(result.retired,true);assert.equal(f.log.length,0);f.epoch=0;f.leaf.pinned=false;f.workspace.isChangingLayout=false;assert.equal(f.operation.canConfirm,false);
});
test('invalidating an asynchronous review cannot publish a confirmable plan or issue storage calls',async()=>{
 const f=fixture();let release;f.readGate=new Promise(r=>release=r);const reviewing=f.operation.review(options());f.operation.invalidate();release();await assert.rejects(reviewing,/changed/);assert.equal(f.operation.canConfirm,false);assert.equal(f.log.length,0);
});
