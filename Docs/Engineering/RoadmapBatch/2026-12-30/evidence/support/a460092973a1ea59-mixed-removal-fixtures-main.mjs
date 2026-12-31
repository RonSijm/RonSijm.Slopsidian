import{filesMainConfiguration}from'./files-main-config.mjs';
import assert from'node:assert/strict';
import*as fs from'node:fs/promises';
import{join,resolve,relative}from'node:path';
import{createHash}from'node:crypto';
import{readRecycleInfo,removeOwnedItem}from'../../../tools/system-trash-restore.mjs';
const q=JSON.stringify,sha=b=>createHash('sha256').update(b).digest('hex'),contexts=new WeakMap();
export async function prepareRemovalFixtures(){
 const p=__bookmarkFileCase,n=p.mixedFiles,v=app.vault,w=p.w,r=n.removal={readonly:v.readOnly,seeds:new Map(),folders:[],cleanLeaves:[],cleanOriginals:[],acks:[],calls:[],boundaries:{},denyFolder:false,denyBinary:false};
 if(v.readOnly)return{readonly:true};
 r.originalPreferences=['file-explorer-sidebar','sidebars'].map(id=>({id,present:w.viewOptions.has(id),value:w.viewOptions.has(id)?structuredClone(w.viewOptions.get(id)):undefined}));
 const before=new Set(v.getAllLoadedFiles());
 const text=value=>[...new TextEncoder().encode(value)],binary=[0,255,1,128,65,66,67,13,10];
 const inputs={
  'Remove tree/Child.md':text('# Removal child Ω\r\n\r\nSaved child.\r\n'),'Remove tree/Raw.bin':binary,
  'Remove Ω source/Target.md':[239,187,191,...text('# Removal target Ω\r\n\r\nSaved target bytes.\r\n')],'Remove item.fixturebin':[255,0,254,13,10,128],
  'Remove permanent/Child.md':text('# Disposable permanent child\r\n'),'Remove permanent/Raw.bin':binary,'Remove permanent.fixturebin':[1,255,2,128],
  'Remove system/Child.md':text('# Disposable system child\r\n'),'Remove system/Raw.bin':binary,'Remove system.fixturebin':[3,255,4,128],
 };
 for(const[path,bytes]of Object.entries(inputs)){if(v.getAbstractFileByPathInsensitive(path))throw Error('Different owner already occupies removal fixture '+path);const file=await v.createBinary(path,new Uint8Array(bytes).buffer);r.seeds.set(path,{file,path,bytes,version:(await v.getFileInfo(file)).version})}
 for(const path of['Remove tree/Empty/Nested','Remove permanent/Empty','Remove system/Empty','Remove empty/Deep/Nested'])await v.createDirectory(path);
 r.folders=v.getAllLoadedFiles().filter(file=>Array.isArray(file.children)&&!before.has(file)).map(file=>({file,path:file.path}));
 for(const path of['Remove tree/Child.md','Remove Ω source/Target.md']){const leaf=w.createTab(p.source.parent);p.owned.push(leaf);await leaf.openFile(v.getFileByPath(path));await leaf.setViewState({type:'markdown',state:{file:path,mode:'source',source:true},active:false});leaf.setPinned(r.cleanLeaves.length===0);r.cleanLeaves.push(leaf);r.cleanOriginals.push({leaf,view:leaf.view,file:leaf.view.file,session:leaf.view.session,editor:leaf.view.editor,doc:leaf.view.editor.cm.state.doc,selection:leaf.view.editor.cm.state.selection,text:leaf.view.editor.getValue(),parent:leaf.parent,tree:leaf.getRoot(),document:leaf.containerEl.ownerDocument,pinned:leaf.pinned})}
 w.setActiveLeaf(p.peer,{focus:false});w.setActiveLeaf(n.main,{focus:false});await w.whenIdle();return{readonly:false,createdFiles:r.seeds.size,createdFolders:r.folders.length,cleanViews:r.cleanLeaves.length};
}
export function partitionRemovalOwners(){
 const n=__bookmarkFileCase.mixedFiles,r=n.removal;r.cleanStamps=n.stamps.filter(stamp=>r.cleanLeaves.includes(stamp.leaf));n.stamps=n.stamps.filter(stamp=>!r.cleanLeaves.includes(stamp.leaf));
 if(!r.readonly){r.preferencesAfterOwnedSetup=n.preferences;n.preferences=r.originalPreferences}
 return{sourceOwners:n.stamps.length,affectedCleanViews:r.cleanStamps.length,totalOwners:n.stamps.length+r.cleanStamps.length};
}
export function removalOwnersExact(checkMixed,checkMove,active){
 const n=__bookmarkFileCase.mixedFiles,r=n.removal,old=n.stamps;
 const removed=path=>r.acks.some(ack=>ack.path===path||ack.kind==='folder'&&path.startsWith(ack.path+'/'));
 try{n.stamps=[...old,...r.cleanStamps.filter(stamp=>!removed(stamp.file.path))];const result=checkMixed(checkMove,active,false);
  for(const stamp of r.cleanStamps.filter(stamp=>removed(stamp.file.path))){const leaf=stamp.leaf;if(app.workspace.getLeafById(leaf.id)!==leaf||leaf.parent!==stamp.parent||leaf.getRoot()!==stamp.tree||leaf.pinned!==stamp.pinned||leaf.containerEl.ownerDocument!==stamp.document||leaf.view.getViewType()!=='empty')throw Error('Acknowledged target did not close into its original empty leaf');}
  return{...result,retainedOwners:old.length,unremovedCleanViewsExact:true,acknowledgedTargetsEmpty:true};
 }finally{n.stamps=old}
}
async function state(main){return main.evaluate(`(()=>{const r=__bookmarkFileCase.mixedFiles.removal;return{readonly:r?.readonly??true,seeds:[...r?.seeds?.values()??[]].map(s=>({path:s.path,bytes:s.bytes,version:s.version})),folders:r?.folders?.map(s=>s.path)??[],acks:r?.acks??[]}})()`)}
function safe(path){assert.equal(typeof path,'string');assert.ok(path&&!path.includes('\\')&&path.split('/').every(part=>part&&part!=='.'&&part!=='..'));return path}
async function nativeInventory(folder,prefix){
 const files=[],folders=[];async function walk(path,label){let entry;try{entry=await fs.lstat(path)}catch(e){if(e.code==='ENOENT')return;throw e}assert.equal(entry.isSymbolicLink(),false,path);if(entry.isDirectory()){folders.push(label);for(const name of(await fs.readdir(path)).sort())await walk(join(path,name),label+'/'+name)}else{assert.ok(entry.isFile());const bytes=await fs.readFile(path);files.push({path:label,bytes:bytes.length,sha256:sha(bytes)})}}await walk(folder,prefix);return{files:files.sort((a,b)=>a.path.localeCompare(b.path)),folders:folders.sort()};
}
export async function removalStorage({main,directory,detail}){
 if(contexts.has(main))return contexts.get(main);const native=detail.host==='desktop';let vault;
 assert.ok(native||detail.host==='browser-writable-opfs','Unsupported removal storage host');
 assert.equal(await main.evaluate('typeof globalThis.__documentActionsOpfs?.dispatch === "function"'),!native,'Actual owned OPFS port agrees with the declared host');
 if(native){vault=await fs.realpath(directory);const output=await fs.realpath(filesMainConfiguration.output);assert.match(relative(output,vault).replaceAll('\\','/'),/^fixture-[A-Za-z0-9_-]+$/)}
 const port=async(operation,path,options={})=>{const r=await main.evaluate(`__documentActionsOpfs.dispatch(${q(operation)},${q(safe(path))},${q(options)})`);if(!r.ok)throw Object.assign(Error(r.message),{code:r.code});return r};
 const ctx={main,native,vault,detail,collisions:[],systemPurged:[],rawBefore:null,
  inventory:async prefix=>{safe(prefix);if(native)return nativeInventory(join(vault,...prefix.split('/')),prefix);const all=await main.evaluate('__documentActionsOpfs.inventory()');return{files:all.files.filter(f=>f.path===prefix||f.path.startsWith(prefix+'/')),folders:all.folders.filter(p=>p===prefix||p.startsWith(prefix+'/'))}},
  read:async path=>native?fs.readFile(join(vault,...safe(path).split('/'))):Buffer.from((await port('readFile',path)).base64,'base64'),
  write:async(path,bytes,flag='wx')=>{safe(path);if(native){await fs.mkdir(join(vault,...path.split('/').slice(0,-1)),{recursive:true});await fs.writeFile(join(vault,...path.split('/')),bytes,{flag})}else{const parent=path.split('/').slice(0,-1).join('/');if(parent)await port('mkdir',parent,{recursive:true});await port('writeFile',path,{flag,base64:Buffer.from(bytes).toString('base64')})}},
  removeExact:async(prefix,expected)=>{const actual=await ctx.inventory(prefix);assert.deepEqual(actual,expected,'refuse unknown cleanup '+prefix);for(const file of actual.files){assert.equal(sha(await ctx.read(file.path)),file.sha256);if(native)await fs.unlink(join(vault,...file.path.split('/')));else await port('unlink',file.path)}for(const path of [...actual.folders].sort((a,b)=>b.length-a.length)){if(native)await fs.rmdir(join(vault,...path.split('/')));else await port('rmdir',path)}},
 };contexts.set(main,ctx);return ctx;
}
export async function installRemovalRecording(main){
 await main.evaluate(`(()=>{const r=__bookmarkFileCase.mixedFiles.removal,fm=app.fileManager,v=app.vault;
  const record={owner:fm,key:'removeReviewedEntry',original:fm.removeReviewedEntry};record.wrapper=async function(file,mode,review){r.calls.push({path:file.path,kind:Array.isArray(file.children)?'folder':'file',mode});return record.original.call(this,file,mode,{...review,acknowledged:receipt=>{r.acks.push({...receipt});review.acknowledged(receipt)}})};fm.removeReviewedEntry=record.wrapper;r.boundaries.manager=record;
  for(const key of['trashFolder','trashFile']){const b={owner:v,key,original:v[key]};b.wrapper=async function(...args){if(key==='trashFolder'&&r.denyFolder&&args[0].path==='Remove tree')throw Error('Synthetic folder storage refusal before mutation');if(key==='trashFile'&&r.denyBinary&&args[0].path==='Remove item.fixturebin')throw Error('Synthetic final binary storage refusal before mutation');return b.original.apply(this,args)};v[key]=b.wrapper;r.boundaries[key]=b}
 })()`);
}
export async function observeRemovalProducts(ctx,label){
 const r=await state(ctx.main),proof=[];
 for(const ack of r.acks){
  assert.deepEqual(await ctx.inventory(ack.path),{files:[],folders:[]},'independently verify removed source '+ack.path);
  if(ack.mode==='permanent'){proof.push({...ack,verifiedAbsent:true,sourcePhysicallyAbsent:true});continue}
  const files=r.seeds.filter(seed=>seed.path===ack.path||ack.kind==='folder'&&seed.path.startsWith(ack.path+'/'));
  let actual,target=ack.storedPath;if(ack.mode==='system'){
   assert.equal(ctx.native,true);assert.ok(target);const info=await readRecycleInfo(target);assert.equal(info.originalPath.toLowerCase(),join(ctx.vault,...ack.path.split('/')).toLowerCase());actual=await nativeInventory(target,target);
  }else{assert.ok(target?.startsWith('.trash/'));actual=await ctx.inventory(target)}
  const mapped=path=>target+path.slice(ack.path.length),expected={files:files.map(seed=>({path:mapped(seed.path),bytes:seed.bytes.length,sha256:sha(Buffer.from(seed.bytes))})).sort((a,b)=>a.path.localeCompare(b.path)),folders:ack.kind==='folder'?r.folders.filter(p=>p===ack.path||p.startsWith(ack.path+'/')).map(mapped).sort():[]};assert.deepEqual(actual,expected,'exact stored removal '+ack.path);proof.push({...ack,files:actual.files,folders:actual.folders,exactSavedBytes:true,sourcePhysicallyAbsent:true});
 }
 (ctx.detail.products??=[]).push({label,receipts:proof});return proof;
}
export async function finishMixedRemovalFixtures({main,directory,detail}){
 const r=await state(main);if(r.readonly)return{readOnlyNoFixtureWrites:true};
 const ctx=await removalStorage({main,directory,detail});
 await main.evaluate(`(()=>{const r=__bookmarkFileCase.mixedFiles.removal;for(const b of Object.values(r.boundaries)){if(b.owner[b.key]!==b.wrapper)throw Error('Different removal boundary owns cleanup');b.owner[b.key]=b.original}r.boundaries={}})()`);
 const verified=await observeRemovalProducts(ctx,'before-owned-cleanup');
 for(const ack of r.acks){const accepted=verified.find(item=>item.path===ack.path&&item.mode===ack.mode);assert.ok(accepted);if(ack.mode==='vault'){await ctx.removeExact(ack.storedPath,{files:accepted.files,folders:accepted.folders})}else if(ack.mode==='system'&&!ctx.systemPurged.includes(ack.storedPath)){assert.deepEqual(await nativeInventory(ack.storedPath,ack.storedPath),{files:accepted.files,folders:accepted.folders});await removeOwnedItem(ack.storedPath);ctx.systemPurged.push(ack.storedPath)}}
 for(const collision of ctx.collisions)await ctx.removeExact(collision.path,collision.expected);
 const cleanup=`(async()=>{const r=__bookmarkFileCase.mixedFiles.removal,v=app.vault,w=app.workspace;
for(const saved of r.cleanOriginals){const leaf=saved.leaf;if(w.getLeafById(leaf.id)!==leaf)throw Error('An owned removal fixture leaf changed');const removed=r.acks.some(ack=>saved.file.path===ack.path||ack.kind==='folder'&&saved.file.path.startsWith(ack.path+'/'));if(leaf.parent!==saved.parent||leaf.getRoot()!==saved.tree||leaf.containerEl.ownerDocument!==saved.document||leaf.pinned!==saved.pinned)throw Error('An owned removal fixture leaf moved');if(removed){if(leaf.view.getViewType()!=='empty')throw Error('Acknowledged target is not empty during cleanup')}else if(leaf.view!==saved.view||leaf.view.file!==saved.file||leaf.view.session!==saved.session||leaf.view.editor!==saved.editor||saved.editor.cm.state.doc!==saved.doc||saved.editor.cm.state.selection!==saved.selection||saved.editor.getValue()!==saved.text||saved.session.dirty)throw Error('Refuse closing an unknown or dirty removal fixture replacement');if(leaf.pinned)leaf.setPinned(false);await w.closeLeaf(leaf)}
for(const seed of r.seeds.values()){const file=v.getFileByPath(seed.path);if(!file)continue;if(file!==seed.file)throw Error('Different owner occupies removal fixture '+seed.path);const bytes=[...new Uint8Array(await v.readBinary(file))];if(JSON.stringify(bytes)!==JSON.stringify(seed.bytes)||(await v.getFileInfo(file)).version!==seed.version)throw Error('Unknown modified removal fixture '+seed.path);await v.deleteFile(file,seed.version)}for(const saved of [...r.folders].sort((a,b)=>b.path.length-a.path.length)){const folder=v.getFolderByPath(saved.path);if(!folder)continue;if(folder!==saved.file||folder.children.length)throw Error('Unknown nonempty removal folder '+saved.path);await v.deleteFolder(folder,[])}await app.metadataCache.refresh();await app.workspace.whenIdle();return{ownedPublicFixturesRemoved:true,ownedAffectedFixtureLeavesClosed:true}})()`;
 await main.evaluate(`(()=>{const r=__bookmarkFileCase.mixedFiles.removal;r.cleanup={state:'pending'};r.cleanupTask=${cleanup}.then(value=>{r.cleanup={state:'passed',value}},error=>{r.cleanup={state:'failed',error:error.stack??String(error)}})})()`);
 let result;const deadline=Date.now()+90000;do{result=await main.evaluate('__bookmarkFileCase.mixedFiles.removal.cleanup');if(result.state!=='pending')break;await new Promise(r=>setTimeout(r,100))}while(Date.now()<deadline);assert.equal(result.state,'passed',result.error??'retained cleanup still pending');
 if(ctx.rawBefore){let after=await ctx.inventory('.trash');if(!ctx.rawBefore.folders.includes('.trash')&&after.files.length===0&&after.folders.length===1){await ctx.removeExact('.trash',after);after=await ctx.inventory('.trash')}assert.deepEqual(after,ctx.rawBefore,'original unrelated trash bytes and directories');}
 return{...result.value,recordingBoundariesRestored:true,acknowledgedTrashBytesVerifiedBeforeRemoval:true,onlyKnownOwnedTrashRemoved:true,originalTrashExact:true,systemItemsVerifiedAndPurged:true};
}
