import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {build} from 'esbuild';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {parseDocument} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});const directory=await mkdtemp(join(root,'.runtime','bases-creation-settings-tests-')),output=join(directory,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-creation-settings";',resolveDir:root},outfile:output,bundle:true,packages:'external',platform:'node',format:'esm',logLevel:'silent'});
const {readBaseCreationSettings:read,validateBaseCreationSettings:validate,baseCreationFolder:folder,planBaseCreationSettings:plan,BaseCreationSettingsReview:Review}=await import(pathToFileURL(output).href);
after(async()=>{assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/bases-creation-settings-tests-[^/]+$/);await rm(directory,{recursive:true});});
const source='\ufeff# Retain exact source λ\r\nopaque: {integer: 9007199254740993, decimal: 1.2345678901234567890}\r\nviews:\r\n  - {type: table, name: Table}\r\n';
test('Native creation configuration reads both top-level keys, keeps root explicit and does not change source',()=>{
 const text=source+'newItemFolder: "/"\r\nnewItemTemplate: "Templates/Project.md"\r\n';assert.deepEqual(read(text),{folder:'/',template:'Templates/Project.md'});assert.deepEqual(read(source),{folder:'',template:''});
});
test('Safe folder aliases retain their raw spelling while template paths stay exact and invalid destinations refuse',()=>{
 for(const [key,value]of [['folder','../out'],['folder','a\\b'],['template','Project'],['template','a.base'],['template','https://x/a.md'],['template',false]])assert.throws(()=>validate({folder:'',template:'',[key]:value}),undefined,key+': '+value);
 for(const value of ['a//b','/root','a/'])assert.deepEqual(validate({folder:value,template:''}),{folder:value,template:''});
 assert.deepEqual(validate({folder:'Projects/λ',template:'Templates/A.md'}),{folder:'Projects/λ',template:'Templates/A.md'});
});
test('Placement follows configured folder, existing template parent, inferred nonempty folder, then normal preference',()=>{
 assert.equal(folder({folder:'Chosen',template:'T/A.md'},'T/A.md','Inferred'),'Chosen');assert.equal(folder({folder:'/',template:'T/A.md'},'T/A.md','Inferred'),'');
 assert.equal(folder({folder:'',template:'T/A.md'},'T/A.md','Inferred'),'T');assert.equal(folder({folder:'',template:'Root.md'},'Root.md','Inferred'),'');assert.equal(folder({folder:'',template:'Missing/A.md'},null,'Inferred'),'Inferred');
 assert.equal(folder({folder:'',template:''},null,''),null);assert.equal(folder({folder:'',template:''},null,null),null);
});
test('Adding and changing configuration preserve BOM, CRLF, comments, view layout and opaque numeric lexemes exactly',()=>{
 const first=plan(source,'Table',{folder:'Projects',template:'Templates/Note.md'});assert.ok(first.source.startsWith(source));assert.ok(first.source.endsWith('newItemFolder: "Projects"\r\nnewItemTemplate: "Templates/Note.md"\r\n'));assert.equal(source.slice(0,first.edit.from)+first.edit.insert+source.slice(first.edit.to),first.source);
 const commented=first.source.replace('"Projects"','"Projects" # folder comment'),next=plan(commented,'Table',{folder:'/',template:''});assert.ok(next.source.includes('newItemFolder: "/" # folder comment'));assert.ok(next.source.includes('decimal: 1.2345678901234567890'));assert.ok(next.source.startsWith('\ufeff# Retain'));assert.equal(next.source.replaceAll('\r\n','').includes('\n'),false);assert.deepEqual(read(next.source),{folder:'/',template:''});assert.deepEqual(next.names,['Table']);
});
test('Flow root mappings and implicit-null owned values can be edited without reserializing other values',()=>{
 const flow='{opaque: 9007199254740993, views: [{type: table, name: Table}]}\n',edited=plan(flow,'Table',{folder:'Rows',template:'T.md'}).source;assert.ok(edited.startsWith(flow.slice(0,-2)));assert.deepEqual(read(edited),{folder:'Rows',template:'T.md'});
 const implicit='newItemFolder: # retained\nviews: [{type: table, name: Table}]\n';assert.ok(plan(implicit,'Table',{folder:'Rows',template:''}).source.includes('"Rows" # retained'));
});
test('Trailing flow commas and commas inside comments retain valid separators when settings are appended',()=>{
 for(const source of ['{views: [{type: table, name: Table}],}\n','{views: [{type: table, name: Table}], # comment, retained\n}\n']){const result=plan(source,'Table',{folder:'Rows',template:'T.md'});assert.deepEqual(read(result.source),{folder:'Rows',template:'T.md'});assert.ok(result.source.includes('views: [{type: table, name: Table}]'));}
});
test('Unchanged settings refuse without inventing a write, and shared anchored settings require explicit source ownership',()=>{
 assert.throws(()=>plan(source,'Table',{folder:'',template:''}),/unchanged/);assert.throws(()=>plan(source,'Missing',{folder:'Rows',template:''}),/selected view/);
 const anchored='newItemFolder: &folder Rows\nopaque: *folder\nviews: [{type: table, name: Table}]\n';assert.throws(()=>plan(anchored,'Table',{folder:'Other',template:''}),/anchor/);
 const kept=plan(anchored,'Table',{folder:'Rows',template:'T.md'});assert.ok(kept.source.includes('&folder Rows\nopaque: *folder'));
});
function fixture(){
 const file={path:'Catalog.base',extension:'base'},saved={file:{path:file.path},content:source,version:'v1',hasBom:true},state={root:'A',owner:true,readOnly:false,physical:structuredClone(saved),reads:0,writes:[]};
 const app={changingVault:false,vault:{rootPath:'A',adapter:{},assertWritable(){if(state.readOnly)throw Error('readonly')},getFileByPath:path=>path===file.path?file:null,async readDocument(){state.reads++;if(state.readHook)await state.readHook();return structuredClone(state.physical)}},workspace:{isChangingFiles:false}};
 const authority={current:()=>state.owner,savedSource:()=>saved,async save(value){state.writes.push(value);if(state.saveHook)await state.saveHook()}};
 const prepare=()=>new Review(app,file,source,'Table',{folder:'Rows',template:'T.md'},authority);return{file,saved,state,app,authority,prepare};
}
test('Settings apply only after an exact physical saved-source proof and cannot replay',async()=>{const f=fixture(),review=f.prepare();await review.apply();assert.equal(f.state.reads,1);assert.equal(f.state.writes.length,1);assert.equal(review.completed,true);await assert.rejects(review.apply(),/already/);assert.equal(f.state.writes.length,1)});
test('Readonly, changed root/adapter/model/owner/saved tuple and cancellation refuse before IO',async()=>{
 for(const mutate of [f=>f.review.close(),f=>{f.state.readOnly=true},f=>{f.state.owner=false},f=>{f.app.vault.rootPath='B'},f=>{f.app.vault.adapter={}},f=>{f.file.extension='md'},f=>{f.saved.version='v2'},f=>{f.app.changingVault=true},f=>{f.app.workspace.isChangingFiles=true}]){const f=fixture();f.review=f.prepare();mutate(f);await assert.rejects(f.review.apply());assert.equal(f.state.reads,0);assert.deepEqual(f.state.writes,[])}
});
test('Physical byte/version/BOM changes and ownership loss during read prevent source writes',async()=>{
 for(const mutate of [f=>{f.state.physical.version='v2'},f=>{f.state.physical.content+='\n'},f=>{f.state.physical.hasBom=false},f=>{f.state.readHook=()=>{f.state.owner=false}}]){const f=fixture();f.review=f.prepare();mutate(f);await assert.rejects(f.review.apply());assert.equal(f.state.reads,1);assert.deepEqual(f.state.writes,[]);assert.equal(f.review.attempted,false)}
});
test('A save failure remains a single attempted source edit with no automatic retry',async()=>{const f=fixture();f.state.saveHook=()=>{throw Error('save unconfirmed')};const review=f.prepare();await assert.rejects(review.apply(),/unconfirmed/);assert.equal(review.attempted,true);assert.equal(review.completed,false);await assert.rejects(review.apply(),/already/);assert.equal(f.state.writes.length,1);assert.equal(parseDocument(f.state.writes[0].source.slice(1)).toJS().newItemFolder,'Rows')});
