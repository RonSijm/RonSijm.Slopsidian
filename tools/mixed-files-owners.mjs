/** These functions run in the actual main renderer and retain direct cross-document owners. */
export async function prepareMixedOwners(prepare){
 const p=__bookmarkFileCase,n=p.mixedFiles;p.moveFiles=n;
 for(const path of['Move tree/Child.md','Move destination/Anchor.md','Move collision/Target.md','Move links.md','Move board.canvas']){const f=app.vault.getFileByPath(path);p.files.push(f);p.paths.push(path);p.contents.push(await app.vault.read(f))}
 const proof=await prepare();n.copyAcks=[];n.copyReceipts=[];n.collisions=[];n.copyBoundary=null;n.createdRecentPaths=[];
 n.recentModel=p.w.recentFiles;n.recentConstructor=Object.getPrototypeOf(n.recentModel).constructor;n.recentMethods=['load','serialize','collect','rename'].map(key=>[key,n.recentModel[key]]);
 n.createdRecentRef=app.vault.on('create',file=>{if(Array.isArray(file.children))return;const ack=n.copyAcks.find(a=>a.file===file||Array.isArray(a.file.children)&&file.path.startsWith(a.path+'/'));if(!ack)throw Error('Unexpected non-acknowledged file creation');n.createdRecentPaths.push(file.path)});
 n.seedBytes=new Map();if(!app.vault.readOnly)for(const[f,path]of n.initialPaths)if(!Array.isArray(f.children))n.seedBytes.set(path,Array.from(new Uint8Array(await app.vault.readBinary(f))));
 p.w.setActiveLeaf(n.main,{focus:false});await p.w.whenIdle();return{...proof,sourceOwners:n.stamps.length};
}
export function mixedOwnersExact(check,expectedActive,allowMoves=false){
 const p=__bookmarkFileCase,n=p.mixedFiles,w=p.w;if(w.activeLeaf.id!==expectedActive)throw Error('Files interaction activated an unexpected owner');
 const previous=n.active;n.active=w.activeLeaf;let proof;try{proof=check()}finally{n.active=previous}
 if(!allowMoves)for(const s of n.stamps)if(s.session&&s.leaf.view.session.document!==s.saved)throw Error('An unrelated saved document changed');
 const remap=path=>[...n.initialPaths].find(([,seed])=>seed===path)?.[0].path??path;
 if(w.recentFiles!==n.recentModel||Object.getPrototypeOf(n.recentModel).constructor!==n.recentConstructor||n.recentMethods.some(([key,method])=>n.recentModel[key]!==method))throw Error('The original recent-file collection owner or producer changed');
 // Replay only independently acknowledged creates/remaps through the captured, unchanged policy.
 // This matches the established fixture-recents workflow, including ordinary category evictions.
 const replay=new n.recentConstructor();replay.load(n.recents.map(remap));for(const path of n.createdRecentPaths)replay.collect(path);const expected=replay.serialize();
 if(JSON.stringify(w.recentFiles.serialize())!==JSON.stringify(expected))throw Error('Recent files changed beyond acknowledged creates and path remaps: '+JSON.stringify({expected,actual:w.recentFiles.serialize()}));
 return{...proof,active:expectedActive,sourceDocumentsExact:!allowMoves,recentsOnlyAcknowledgedCreatesOrRemaps:true,recentsRespectCategoryLimits:true};
}
export function installMixedCopyBoundary(){
 const n=__bookmarkFileCase.mixedFiles,fm=app.fileManager;if(n.copyBoundary)throw Error('A copy recording boundary is already installed');
 const original=fm.copyReviewedEntry,record=n.copyBoundary={original,wrapper:null,calls:[],failAfterAcknowledgement:true};
 record.wrapper=async function(file,path,review){
  record.calls.push({source:file.path,path});
  const copied=await Reflect.apply(original,this,[file,path,{...review,acknowledged:value=>{review.acknowledged(value);n.copyAcks.push({file:value,path,source:file,sourcePath:file.path})}}]);
  if(record.failAfterAcknowledgement){record.failAfterAcknowledgement=false;throw Error('Synthetic local post-acknowledgement copy failure; the acknowledged copy is retained')}
  return copied;
 };fm.copyReviewedEntry=record.wrapper;return{syntheticPostAcknowledgementFailure:true,ordinaryStorageDelegated:true};
}
export async function snapshotMixedCopies(){
 const n=__bookmarkFileCase.mixedFiles,v=app.vault,proof=[];
 for(const ack of n.copyAcks){
  if(v.getAbstractFileByPath(ack.path)!==ack.file||n.initialPaths.has(ack.file))throw Error('A copied root changed identity');
  let receipt=n.copyReceipts.find(r=>r.file===ack.file);if(!receipt){
   const folder=Array.isArray(ack.file.children),entries=v.getAllLoadedFiles().filter(f=>f===ack.file||folder&&f.path.startsWith(ack.path+'/')),saved=[];
   for(const f of entries){const sourcePath=ack.sourcePath+f.path.slice(ack.path.length);if(Array.isArray(f.children)){saved.push({file:f,path:f.path,folder:true});continue}const bytes=Array.from(new Uint8Array(await v.readBinary(f))),expected=n.seedBytes.get(sourcePath);if(!expected||JSON.stringify(bytes)!==JSON.stringify(expected))throw Error('A copied file differs from its stored source bytes');saved.push({file:f,path:f.path,folder:false,version:(await v.getFileInfo(f)).version,bytes})}
   receipt={file:ack.file,path:ack.path,folder,entries:saved,manifest:folder?await v.folderManifest(ack.file):null};n.copyReceipts.push(receipt);
  }
  proof.push({path:receipt.path,folder:receipt.folder,files:receipt.entries.filter(e=>!e.folder).map(e=>({path:e.path,bytes:e.bytes,version:e.version})),folders:receipt.entries.filter(e=>e.folder).map(e=>e.path),sameAcknowledgedObject:true});
 }
 return proof;
}
export async function cleanupMixedOwners(finish){
 const p=__bookmarkFileCase,n=p.mixedFiles,v=app.vault;
 if(n.createdRecentRef){v.offref(n.createdRecentRef);n.createdRecentRef=null}
 document.querySelector('[data-sidebar-selection-action="exit"]')?.click();
 if(n.copyBoundary){if(app.fileManager.copyReviewedEntry!==n.copyBoundary.wrapper)throw Error('A different copy owner controls cleanup');app.fileManager.copyReviewedEntry=n.copyBoundary.original;n.copyBoundary=null}
 await p.w.whenIdle();
 if(n.copyAcks?.length!==n.copyReceipts?.length)throw Error('An acknowledged copy lacks independently verified cleanup bytes');
 for(const r of[...n.copyReceipts??[]].reverse()){
  if(v.getAbstractFileByPath(r.path)!==r.file)throw Error('Refuse cleanup of a replaced copied root');
  const actual=v.getAllLoadedFiles().filter(f=>f===r.file||r.folder&&f.path.startsWith(r.path+'/'));if(actual.length!==r.entries.length||actual.some(f=>!r.entries.some(e=>e.file===f&&e.path===f.path)))throw Error('Refuse cleanup of an unknown copied descendant');
  for(const e of r.entries)if(!e.folder){const info=await v.getFileInfo(e.file),bytes=Array.from(new Uint8Array(await v.readBinary(e.file)));if(info.version!==e.version||JSON.stringify(bytes)!==JSON.stringify(e.bytes))throw Error('Refuse cleanup of modified copied bytes')}
  if(r.folder)await v.deleteFolder(r.file,r.manifest);else await v.deleteFile(r.file,r.entries[0].version);
 }
 for(const collision of n.collisions??[]){if(v.getAbstractFileByPath(collision.path)!==collision.file||!Array.isArray(collision.file.children)||collision.file.children.length)throw Error('Refuse unknown collision cleanup');await v.deleteFolder(collision.file,[])}
 const proof=await finish();return{...proof,onlyAcknowledgedCopiesRemoved:true,copyBoundaryRestored:true,ownedCollisionsRemoved:true};
}
