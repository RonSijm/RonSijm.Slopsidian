import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {EditorState} from '@codemirror/state';
import {history,undo,undoDepth} from '@codemirror/commands';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=await mkdtemp(join(root,'.runtime/bases-reference-transaction-tests-')),output=join(dir,'feature.mjs');
await build({stdin:{contents:'export {FileManager} from "./client/file-manager";export {Vault} from "./client/vault";export {TextFileView} from "./client/views";export {prepareBaseReferenceEdits} from "./client/bases-reference-transaction";export {parseMarkdown} from "./client/markdown";export {configureVaultSource} from "./client/contracts";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});const api=await import(pathToFileURL(output).href);
after(async()=>{api.configureVaultSource(null);assert.match(relative(root,dir).replaceAll('\\','/'),/^\.runtime\/bases-reference-transaction-tests-[^/]+$/);await rm(dir,{recursive:true})});
const base='\ufeff# keep Ω\r\nformulas:\r\n  target: file("Old").properties.score\r\n  value: score * 2\r\nviews:\r\n  - type: table\r\n    name: Main\r\n    order: [file.name, note.score, formula.target]\r\n';
const record=(path,content)=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.[^.]+$/,''),extension:path.split('.').at(-1),stat:{ctime:1,mtime:2,size:Buffer.byteLength(content)}});
function fixture(){
 const f={calls:[],writes:[],saved:0,owner:{},config:'.obsidian',ignored:new Set(),ignoreKey:'same',gates:[],revision:1,versions:new Map(),disk:new Map([['Old.md','---\r\nscore: 4\r\n---\r\n# Old\r\n'],['Peer.md','# Saved peer\r\n'],['Catalog.base',base]]),receipts:[]};
 for(const path of f.disk.keys())f.versions.set(path,'v1:'+path);
 f.snapshot=()=>({root:'owned',name:'Synthetic',folders:[...new Set([...f.disk.keys()].flatMap(path=>path.split('/').slice(0,-1).map((_,at,parts)=>parts.slice(0,at+1).join('/'))))],files:[...f.disk].map(([p,c])=>record(p,c))});f.document=path=>({file:record(path,f.disk.get(path)),content:f.disk.get(path),version:f.versions.get(path),hasBom:f.disk.get(path).startsWith('\ufeff')});
 const vault=f.vault=new api.Vault(async()=>{});vault.setSnapshot(f.snapshot());const adapterOwner=vault.getAdapterOwner.bind(vault);vault.getAdapterOwner=()=>f.owner??adapterOwner();Object.defineProperty(vault,'configDir',{get:()=>f.config});
 let state=EditorState.create({doc:f.disk.get('Peer.md'),extensions:[history()]});state=state.update({changes:{from:state.doc.length,insert:'unsaved λ'}}).state;
 const cm=f.cm={state,dispatch(transaction){cm.state=transaction.state??cm.state.update(transaction).state}},peer=f.peer={dirty:true,text:state.doc.toString(),document:f.document('Peer.md'),cm};
 const workspace=f.workspace={sessions:new Map([['Peer.md',peer]]),leaves:()=>f.leaves??[],isChangingLayout:false,isChangingFiles:false,get hasUnsavedChanges(){return [...this.sessions.values()].some(s=>s.dirty)},track:p=>p,async withFileMutation(fn){this.isChangingFiles=true;try{return await fn({id:'controlled'})}finally{this.isChangingFiles=false}},acceptExternalDocuments:documents=>f.receipts.push(...documents),acceptFileRename:(file,oldPath,entry,documents)=>f.receipts.push(...documents),trigger(){},getActiveFile:()=>vault.getFileByPath('Peer.md')};
 const metadata=f.metadata={getUserIgnoreKey:()=>f.ignoreKey,isUserIgnored:p=>f.ignored.has(p),async refresh(){},async pause(){},resume(){},acceptFileMutation(){},getIssues:()=>[],getDocuments:()=>[...f.disk].filter(([p])=>p.endsWith('.md')).map(([path,text])=>({text,document:f.document(path),cache:api.parseMarkdown(text)}))};
 f.app={vault,workspace,metadataCache:metadata,changingVault:false,async saveAll(){f.saved++;throw Error('Saving unrelated peers is forbidden')},async notifyEditor(){},metadataTypeManager:{accept(){}},configuration:{async read(){return{data:{types:{}},version:'types-v1'}},async write(){throw Error('No unrelated type configuration write is expected')}}};
 f.manager=new api.FileManager(f.app);
 api.configureVaultSource({async request(url,method='GET',body){f.calls.push({url,method,body});const u=new URL(url,'http://fixture'),path=u.searchParams.get('path');if(f.holdRead&&u.pathname==='/api/file'){const gate=f.holdRead;f.holdRead=null;await gate}
  if(u.pathname==='/api/file')return{status:200,value:f.document(path)};
  if(u.pathname==='/api/files/info'){f.infoCount=(f.infoCount??0)+1;await f.onInfo?.(path);return{status:200,value:{root:'owned',file:record(path,f.disk.get(path)),version:f.versions.get(path)}}}
  if(u.pathname==='/api/files/rename'||u.pathname==='/api/files/edit'||u.pathname==='/api/files/folders/rename'){
   await f.beforeWrite?.(body);f.writes.push({url,body:structuredClone(body)});for(const edit of body.edits)if(f.versions.get(edit.path)!==edit.version)return{status:409,error:'Expected version changed'};
   if(u.pathname==='/api/files/rename'&&f.versions.get(body.path)!==body.version)return{status:409,error:'Move source changed'};
   if(body.manifest?.some(item=>f.versions.get(item.path)!==item.version))return{status:409,error:'Folder source changed'};
   if(f.failWrite)return{status:500,error:'Declared storage failure'};
   for(const edit of body.edits){f.disk.set(edit.path,edit.content);f.versions.set(edit.path,'v'+(++f.revision))}
   let oldPath=body.path,newPath=body.newPath;
   if(u.pathname==='/api/files/rename'){const text=f.disk.get(oldPath),version=f.versions.get(oldPath);f.disk.delete(oldPath);f.versions.delete(oldPath);f.disk.set(newPath,text);f.versions.set(newPath,version)}
   const moved=[];if(u.pathname==='/api/files/folders/rename')for(const [path,text]of [...f.disk])if(path.startsWith(oldPath+'/')){const target=newPath+path.slice(oldPath.length),version=f.versions.get(path);f.disk.delete(path);f.versions.delete(path);f.disk.set(target,text);f.versions.set(target,version);moved.push({oldPath:path,newPath:target})}
   const documents=body.edits.map(edit=>f.document(moved.find(move=>move.oldPath===edit.path)?.newPath??(edit.path===oldPath?newPath:edit.path))),result={snapshot:f.snapshot(),documents,...(oldPath?{oldPath,newPath}:{}),...(body.manifest?{files:moved}:{})};if(f.lostAck)throw Error('Acknowledgement lost');return{status:200,value:result};
  }
  throw Error('Unexpected declared transport call '+url);
 }});
 f.peerTuple=()=>({peer:workspace.sessions.get('Peer.md'),cm:peer.cm,state:peer.cm.state,doc:peer.cm.state.doc,saved:peer.document,text:peer.text,undo:undoDepth(peer.cm.state)});f.before=f.peerTuple();
 f.assertPeer=()=>{const current=f.peerTuple();for(const key of Object.keys(f.before))assert.strictEqual(current[key],f.before[key],key+' identity');assert.equal(f.disk.get('Peer.md'),'# Saved peer\r\n');assert.equal(f.saved,0);assert.equal(undo(cm),true);assert.equal(cm.state.doc.toString(),'# Saved peer\n')};
 return f;
}
test('real FileManager plus Vault aggregate rename writes Bases source once and preserves real peer CodeMirror history/identity',async()=>{
 const f=fixture(),old=f.vault.getFileByPath('Old.md');await f.manager.renameFile(old,'Next.md');assert.equal(old.path,'Next.md');assert.equal(f.writes.length,1);assert.equal(f.writes[0].url,'/api/files/rename');assert.equal(f.writes[0].body.edits.length,1);assert.equal(f.writes[0].body.edits[0].path,'Catalog.base');assert.equal(f.disk.get('Catalog.base'),base.replace('file("Old")','file("Next.md")'));assert.equal(f.receipts.length,1);f.assertPeer();
});
test('global property rename submits note and Bases changes in the same versioned edit batch without SaveAll',async()=>{
 const f=fixture();await f.manager.renameProperty('score','points');assert.equal(f.writes.length,1);assert.equal(f.writes[0].url,'/api/files/edit');assert.deepEqual(f.writes[0].body.edits.map(e=>e.path),['Old.md','Catalog.base']);assert.match(f.disk.get('Old.md'),/points: 4/);assert.match(f.disk.get('Catalog.base'),/properties.points/);assert.match(f.disk.get('Catalog.base'),/value: points \* 2/);assert.match(f.disk.get('Catalog.base'),/note.points/);f.assertPeer();
});
for(const kind of ['file','property'])test('affected dirty Bases source refuses '+kind+' before the atomic writer, preserving its exact draft',async()=>{
 const f=fixture(),draft={dirty:true,text:base+'# unsaved\r\n',document:f.document('Catalog.base')};f.workspace.sessions.set('Catalog.base',draft);const before=new Map(f.disk);await assert.rejects(kind==='file'?f.manager.renameFile(f.vault.getFileByPath('Old.md'),'Next.md'):f.manager.renameProperty('score','points'),/unsaved|draft/);assert.equal(f.writes.length,0);assert.deepEqual(f.disk,before);assert.equal(f.workspace.sessions.get('Catalog.base'),draft);assert.equal(draft.text,base+'# unsaved\r\n');f.assertPeer();
});
test('dirty standalone Bases view is independently protected even without a Markdown session',async()=>{
 const f=fixture(),view=Object.create(api.TextFileView.prototype);Object.defineProperty(view,'hasUnsavedChanges',{value:true});Object.defineProperty(view,'isSaving',{value:false});view.file=f.vault.getFileByPath('Catalog.base');f.leaves=[{view}];await assert.rejects(f.manager.renameFile(f.vault.getFileByPath('Old.md'),'Next.md'),/draft/);assert.equal(f.writes.length,0);f.assertPeer();
});
test('held source reads retire on provider/config/root/ignore/intent/catalog changes without a writer',async()=>{
 for(const mutate of [f=>f.owner={},f=>f.config='Other',f=>f.ignoreKey='changed',f=>f.app.changingVault=true,f=>f.vault.setSnapshot({...f.snapshot(),root:'Other'}),f=>{f.disk.set('Foreign.md','# new');f.versions.set('Foreign.md','v1');f.vault.setSnapshot(f.snapshot())}]){
  const f=fixture();let release;f.holdRead=new Promise(r=>release=r);const task=api.prepareBaseReferenceEdits(f.app,{kind:'property',from:'score',to:'points'});await new Promise(r=>setImmediate(r));mutate(f);release();await assert.rejects(task,/changed|owner/);assert.equal(f.writes.length,0);
 }
});
test('saved version changes after planning refuse before storage; a later writer version conflict retains foreign bytes',async()=>{
 const f=fixture(),batch=await api.prepareBaseReferenceEdits(f.app,{kind:'property',from:'score',to:'points'});f.versions.set('Catalog.base','foreign');await assert.rejects(batch.revalidate(),/saved version changed/);assert.equal(f.writes.length,0);
 const g=fixture();g.beforeWrite=()=>{g.disk.set('Catalog.base',base+'# external');g.versions.set('Catalog.base','foreign')};await assert.rejects(g.manager.renameFile(g.vault.getFileByPath('Old.md'),'Next.md'),/version|changed/i);assert.equal(g.disk.get('Catalog.base'),base+'# external');assert.ok(g.disk.has('Old.md'));assert.equal(g.writes.length,1);g.assertPeer();
});
test('write failure and lost acknowledgement are distinct and never replay either mutation',async()=>{
 for(const lost of [false,true]){const f=fixture();f.failWrite=!lost;f.lostAck=lost;await assert.rejects(f.manager.renameFile(f.vault.getFileByPath('Old.md'),'Next.md'),/failure|lost/);assert.equal(f.writes.length,1);assert.equal(f.receipts.length,0);assert.equal(f.disk.has('Next.md'),lost);assert.equal(f.disk.has('Old.md'),!lost);assert.equal(f.disk.get('Catalog.base'),lost?base.replace('file("Old")','file("Next.md")'):base);f.assertPeer()}
});
test('real folder transaction rewrites both inside and outside Bases references with one manifest and retains moved TFile identities',async()=>{
 const f=fixture(),old=f.disk.get('Old.md');f.disk.delete('Old.md');f.versions.delete('Old.md');f.disk.set('Tree/Old.md',old);f.versions.set('Tree/Old.md','v1:child');const text=base.replace('file("Old")','file("Tree/Old")').replace('views:','filters: file.inFolder("Tree")\r\nviews:');f.disk.set('Tree/Inside.base',text);f.versions.set('Tree/Inside.base','v1:inside');f.disk.set('Catalog.base',text);f.vault.setSnapshot(f.snapshot());const folder=f.vault.getFolderByPath('Tree'),child=f.vault.getFileByPath('Tree/Old.md'),inside=f.vault.getFileByPath('Tree/Inside.base');await f.manager.renameFile(folder,'Moved');assert.equal(f.writes.length,1);assert.equal(f.writes[0].url,'/api/files/folders/rename');assert.deepEqual(f.writes[0].body.manifest.map(x=>x.path).sort(),['Tree/Inside.base','Tree/Old.md']);assert.deepEqual(f.writes[0].body.edits.map(x=>x.path).sort(),['Catalog.base','Tree/Inside.base']);assert.equal(f.vault.getFileByPath('Moved/Old.md'),child);assert.equal(f.vault.getFileByPath('Moved/Inside.base'),inside);assert.equal(folder.path,'Moved');assert.equal(f.disk.get('Moved/Inside.base'),text.replace('file("Tree/Old")','file("Moved/Old.md")').replace('inFolder("Tree")','inFolder("Moved")'));assert.equal(f.disk.get('Catalog.base'),f.disk.get('Moved/Inside.base'));assert.equal(f.receipts.length,2);f.assertPeer();
});
test('declining reviewed reference changes moves only the source and drops the discarded Bases version preflight',async()=>{
 const f=fixture();let offered;await f.manager.moveReviewedEntry(f.vault.getFileByPath('Old.md'),'Next.md',{current:()=>true,version:f.versions.get('Old.md'),acknowledged(){}},async edits=>{offered=[...edits];f.disk.set('Catalog.base',base+'# external');f.versions.set('Catalog.base','foreign');return false});assert.equal(offered.length,1);assert.equal(f.writes.length,1);assert.deepEqual(f.writes[0].body.edits,[]);assert.equal(f.disk.get('Catalog.base'),base+'# external');assert.equal(f.disk.has('Next.md'),true);f.assertPeer();
});
test('excluded property target retains its saved property and explicit Bases lookup while eligible note and row references migrate',async()=>{
 const f=fixture();f.disk.set('Ignored.md','---\nscore: 90\n---\n');f.versions.set('Ignored.md','v1:ignored');f.ignored.add('Ignored.md');f.disk.set('Catalog.base',base.replace('file("Old").properties.score','file("Ignored").properties.score'));f.vault.setSnapshot(f.snapshot());await f.manager.renameProperty('score','points');assert.equal(f.disk.get('Ignored.md'),'---\nscore: 90\n---\n');assert.match(f.disk.get('Old.md'),/points: 4/);assert.match(f.disk.get('Catalog.base'),/file\("Ignored"\)\.properties.score/);assert.match(f.disk.get('Catalog.base'),/value: points \* 2/);assert.deepEqual(f.writes[0].body.edits.map(x=>x.path),['Old.md','Catalog.base']);f.assertPeer();
});
for(const kind of ['file','property'])test('saved inline Bases and ordinary '+kind+' edits compose into one exact versioned note write',async()=>{
 const f=fixture(),old=f.disk.get('Old.md'),inline='\r\n![[Old]] outside Ω\r\n```base\r\n'+base.slice(1)+'```\r\n# tail\r\n';f.disk.set('Old.md',old+inline);f.vault.setSnapshot(f.snapshot());const source=f.vault.getFileByPath('Old.md');await(kind==='file'?f.manager.renameFile(source,'Next.md'):f.manager.renameProperty('score','points'));assert.equal(f.writes.length,1);const noteEdits=f.writes[0].body.edits.filter(edit=>edit.path==='Old.md');assert.equal(noteEdits.length,1);assert.equal(noteEdits[0].version,'v1:Old.md');const expected=kind==='file'?(old+inline).replace('![[Old]]','![[Next]]').replace('file("Old")','file("Next.md")'):(old+inline).replace('score: 4','points: 4').replaceAll('properties.score','properties.points').replace('value: score * 2','value: points * 2').replace('note.score','note.points');assert.equal(f.disk.get(kind==='file'?'Next.md':'Old.md'),expected);assert.equal(f.receipts.length,2);f.assertPeer();
});
test('a dirty containing inline note refuses its source rewrite while an unrelated peer draft stays untouched',async()=>{
 const f=fixture(),text='# Host Ω\r\n```base\r\n'+base.slice(1)+'```\r\n';f.disk.set('Inline.md',text);f.versions.set('Inline.md','inline-v1');f.vault.setSnapshot(f.snapshot());const draft={dirty:true,text:text+'unsaved',document:f.document('Inline.md')};f.workspace.sessions.set('Inline.md',draft);await assert.rejects(f.manager.renameFile(f.vault.getFileByPath('Old.md'),'Next.md'),/draft/);assert.equal(f.writes.length,0);assert.equal(f.disk.get('Inline.md'),text);assert.equal(draft.text,text+'unsaved');f.assertPeer();
});
test('property rename composes proved File method and formula-File references into its single acknowledged aggregate',async()=>{
 const f=fixture(),text='\ufeff# Exact Ω\r\nformulas:\r\n  Target: \'file("Old")\'\r\n  Score: \'formula.Target.properties.score\' # retained\r\n  Has: \'formula.Target.hasProperty("score")\'\r\nviews: [{type: table, name: Main, order: [formula.Score, formula.Has]}]\r\n';f.disk.set('Catalog.base',text);f.vault.setSnapshot(f.snapshot());await f.manager.renameProperty('score','points');assert.equal(f.writes.length,1);assert.deepEqual(f.writes[0].body.edits.map(edit=>edit.path),['Old.md','Catalog.base']);assert.equal(f.disk.get('Catalog.base'),text.replace('properties.score','properties.points').replace('hasProperty("score")','hasProperty("points")'));assert.equal(f.receipts.length,2);f.assertPeer();
});
test('affected ambiguous formula property owner refuses before any frontmatter/configuration/storage mutation',async()=>{
 const f=fixture(),text='formulas:\n  Target: if(selector, file("Old"), record)\n  Score: formula.Target.properties.score\nviews: [{type: table, name: Main, order: [formula.Score]}]\n';f.disk.set('Catalog.base',text);f.vault.setSnapshot(f.snapshot());const before=new Map(f.disk);await assert.rejects(f.manager.renameProperty('score','points'),/prov|ambig|owner/i);assert.equal(f.writes.length,0);assert.equal(f.receipts.length,0);assert.deepEqual(f.disk,before);f.assertPeer();
});
