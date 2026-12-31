import assert from'node:assert/strict';
import{before,after,test}from'node:test';
import{mkdtemp,rm}from'node:fs/promises';
import{join,resolve}from'node:path';
import{pathToFileURL}from'node:url';
import{build}from'esbuild';
import{root}from'./host.mjs';
let api,temporary;
before(async()=>{temporary=await mkdtemp(join(root,'.runtime/file-copy-model-'));const output=join(temporary,'copy.mjs');await build({stdin:{contents:'export {planFileCopies} from "./client/file-copy-model";export {fileCopyErrorMessage} from "./client/file-copy";export {HostError} from "./client/contracts";',resolveDir:root,loader:'ts'},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});api=await import(pathToFileURL(output).href)});
after(async()=>{if(temporary){assert.equal(resolve(temporary,'..'),resolve(root,'.runtime'));await rm(temporary,{recursive:true})}});
const file=path=>({path,kind:'file'}),folder=path=>({path,kind:'folder'}),names=(entries,destination,inventory=entries)=>api.planFileCopies(entries,destination,inventory).map(p=>p.to);

test('copy planning normalizes a selected folder descendant once and retains exact ordered extensions/parents',()=>{
 const entries=[folder('Tree'),file('Tree/Child.MD'),file('Notes/Target.Ω.MD'),file('Raw.fixturebin')];assert.deepEqual(names(entries,'Dest'),['Dest/Tree','Dest/Target.Ω.MD','Dest/Raw.fixturebin']);assert.deepEqual(entries.map(e=>e.path),['Tree','Tree/Child.MD','Notes/Target.Ω.MD','Raw.fixturebin']);
});
test('same-parent and equal-basename copies reserve distinct case-insensitive available names for the entire batch',()=>{
 const entries=[file('A/Same.md'),file('B/Same.md'),file('Same.md')];assert.deepEqual(names(entries,'/',[...entries,file('Same 1.md'),file('SAME 2.MD')]),['Same 3.md','Same 4.md','Same 5.md']);
});
test('copy collision naming preserves only the final file extension and treats dots in folder names literally',()=>{
 const entries=[folder('Folder.ext'),file('Archive.tar.GZ'),file('README')];assert.deepEqual(names(entries,'/',entries),['Folder.ext 1','Archive.tar 1.GZ','README 1']);
});
test('copy naming reserves source paths even if a stale inventory omitted their entries',()=>{assert.deepEqual(names([file('Saved.md')],'/',[]),['Saved 1.md'])});
test('copy naming takes the first free literal sibling slot and reserves it before the next equal basename',()=>{
 const entries=[file('A/Note.md'),file('B/Note.md')];assert.deepEqual(names(entries,'Dest',[...entries,file('Dest/Note.md'),file('Dest/Note 2.md')]),['Dest/Note 1.md','Dest/Note 3.md']);
});
test('file/folder collisions share one namespace and are never merged or replaced',()=>{
 const entries=[file('A/Report.md'),folder('B/Report.md')];assert.deepEqual(names(entries,'Dest',[...entries,folder('Dest/Report.md'),file('Dest/Report 1.md')]),['Dest/Report 2.md','Dest/Report.md 1']);
});
test('empty destination text and slash both denote root and unicode names stay literal',()=>{
 const entries=[file('From/文 😀.BIN')];assert.deepEqual(names(entries,''),['文 😀.BIN']);assert.deepEqual(names(entries,'/'),['文 😀.BIN']);
});
for(const path of['Tree','Tree/Sub','tree/sub/deep'])test('copy refuses a selected folder recursively targeting '+path,()=>{assert.throws(()=>names([folder('Tree')],path),/cannot be copied into itself/)});
for(const path of['../Outside','/absolute','C:/drive','Hidden/.inside','New/../Other','New//Other','New\\Other','NUL','New/CON.txt','Trailing.','Trailing ','Bad\u0000Path','Bad\u007fPath'])test('copy refuses unsafe destination '+JSON.stringify(path),()=>{assert.throws(()=>names([file('Source.md')],path),/relative folder path/)});
for(const entries of[[],[folder('/')],[file('.hidden')],[{path:'File.md',kind:'symlink'}],[file('A.md'),file('a.md')]])test('copy rejects an empty/root/hidden/foreign or ambiguous group '+JSON.stringify(entries),()=>{assert.throws(()=>names(entries,'Dest'))});
test('copy accepts all 64 entries but refuses 65 before normalizing or allocating any output',()=>{
 const entries=Array.from({length:64},(_,i)=>file('From/'+i+'.md'));assert.equal(names(entries,'Dest').length,64);assert.throws(()=>names([...entries,file('From/64.md')],'Dest'),/1 to 64/);
});
test('copy keeps a maximum-length free name but refuses a collision requiring a too-long generated name',()=>{
 const name='x'.repeat(252)+'.md',entry=file(name);assert.equal(names([entry],'Dest',[])[0],'Dest/'+name);assert.throws(()=>names([entry],'/'),/too long/);
});
test('copy rejects overly long destination/combined paths and lone unicode surrogates',()=>{
 assert.throws(()=>names([file('Source.md')],'a'.repeat(1025)),/relative folder path/);assert.throws(()=>names([file('Source.md')],'a'.repeat(1020)),/too long/);assert.throws(()=>names([file('From/\ud800.md')],'Dest'),/invalid text/);
});
test('copy bounds name allocation instead of looping through arbitrarily many occupied siblings',()=>{
 const entry=file('A.md'),occupied=[entry,...Array.from({length:4096},(_,i)=>file('A '+(i+1)+'.md'))];assert.throws(()=>names([entry],'/',occupied),/Too many sibling names/);
});
test('copy reviews freeze their path rows and array while retaining source identity',()=>{
 const entry=file('From/A.md'),plan=api.planFileCopies([entry],'Dest',[entry]);assert.equal(plan[0].entry,entry);assert.ok(Object.isFrozen(plan)&&Object.isFrozen(plan[0]));assert.throws(()=>{plan[0].to='Other.md'},TypeError);assert.throws(()=>plan.push(plan[0]),TypeError);
});
test('copy status displays actionable native/browser errors without HTTP or JSON transport envelopes',()=>{
 assert.equal(api.fileCopyErrorMessage(new api.HostError(409,JSON.stringify({error:'The reviewed copy source changed.'}))), 'The reviewed copy source changed.');assert.equal(api.fileCopyErrorMessage(new api.HostError(409,'The destination is now occupied.')),'The destination is now occupied.');assert.equal(api.fileCopyErrorMessage(new Error('Declared consumer refusal')),'Declared consumer refusal');assert.equal(api.fileCopyErrorMessage('Copy refused'),'Copy refused');
});
