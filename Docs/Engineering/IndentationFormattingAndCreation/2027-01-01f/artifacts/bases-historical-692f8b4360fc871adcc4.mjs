import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';

const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});
const directory=await mkdtemp(join(root,'.runtime/bases-folder-aliases-')),output=join(directory,'subject.mjs');
await build({stdin:{contents:'export{readBaseCreationSettings,validateBaseCreationSettings,baseCreationFolder,planBaseCreationSettings}from"./client/bases-creation-settings";export{baseNoteContext}from"./client/bases-note-context";export{BaseDocument}from"./client/bases-model";export{BaseNoteCreationReview}from"./client/bases-note-creation";export{newLinkedNotePath}from"./client/links";export{Vault}from"./client/vault";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const api=await import(pathToFileURL(output).href);after(async()=>{assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/bases-folder-aliases-[^/]+$/);await rm(directory,{recursive:true})});

// Facts measured through original1.12.7 New.open + cu/uu + first-free methods.
// Keep CI portable: no ASAR/bootstrap dependency or copied original code.
const aliases=[['Rows','Rows'],['Rows/','Rows'],['/Rows','Rows'],['//Rows//','Rows'],['Rows///Child//','Rows/Child'],['/',''],['//',''],['////',''],['e\u0301/','é'],['Rows\u00a0Projects/','Rows Projects'],['Rows\u202fProjects/','Rows Projects'],['//Rows\u00a0\u202fProjects//','Rows  Projects'],['Rows Projects/','Rows Projects'],['Cafe\u0301\u00a0Notes/','Café Notes']];
const exactSource=folder=>'\ufeff# Retain exact Ω\r\nopaque: {integer: 9007199254740993, decimal: 1.2345678901234567890}\r\nnewItemFolder: '+JSON.stringify(folder)+' # retain alias\r\nfilters: \'file.folder == "Inferred" && saved == this.file.path && where == file.path && enabled == false && amount == -0\'\r\nviews: [{type: table, name: Main, order: [file.name]}]\r\n';

for(const[raw,canonical]of aliases)test('saved configured folder alias preserves raw YAML but uses canonical placement: '+JSON.stringify(raw),()=>{
 const source=exactSource(raw),settings=api.readBaseCreationSettings(source);
 assert.deepEqual(settings,{folder:raw,template:''});assert.equal(api.baseCreationFolder(settings,null,'Inferred'),canonical);
 assert.equal(api.baseCreationFolder({...settings,template:'Templates/Seed.md'},'Templates/Seed.md','Inferred'),canonical,'configured folder still outranks template/inference');
 assert.throws(()=>api.planBaseCreationSettings(source,'Main',settings),/unchanged/,'opening/reviewing an alias never silently rewrites its saved spelling');
 const changed=api.planBaseCreationSettings(source,'Main',{...settings,template:'Templates/Seed.md'});
 assert.ok(changed.source.startsWith(source));assert.equal(changed.source.replaceAll('\r\n','').includes('\n'),false);
 assert.ok(changed.source.includes('newItemFolder: '+JSON.stringify(raw)+' # retain alias'));
 assert.equal(api.readBaseCreationSettings(changed.source).folder,raw);assert.equal(api.readBaseCreationSettings(changed.source).template,'Templates/Seed.md');
});

test('empty configuration stays ordinary fallback and manual settings review retains an explicitly entered alias',()=>{
 const source=exactSource(''),settings=api.readBaseCreationSettings(source);assert.equal(api.baseCreationFolder(settings,null,null),null);
 assert.equal(api.baseCreationFolder(settings,null,'Inferred'),'Inferred');assert.equal(api.baseCreationFolder(settings,'RootSeed.md','Inferred'),'');
 const result=api.planBaseCreationSettings(source,'Main',{folder:'//Rows//',template:''});assert.ok(result.source.includes('newItemFolder: "//Rows//" # retain alias'));
 assert.equal(api.baseCreationFolder(api.readBaseCreationSettings(result.source),null,null),'Rows');
});

for(const folder of['../out','/../out','Rows/../Other','Rows/./Child','Rows/.hidden','//Rows\\Other','https://server/Rows','C:/Rows','Rows/CON','Rows/NUL.txt','Rows/space /','Rows\u00a0/','Rows\u202f/','//\u00a0//','Rows/dot./','Rows/a?','Rows/<b>','Rows/\0bad','Rows/'+ 'x'.repeat(256),false,42,null])test('normalizing folder separators does not admit unsafe or mistyped configuration: '+JSON.stringify(folder),()=>{
 assert.throws(()=>api.validateBaseCreationSettings({folder,template:''}));
});
test('template paths keep their exact Markdown file contract independently of folder aliases',()=>{
 for(const template of['Templates//Seed.md','/Templates/Seed.md','Templates\\Seed.md','../Seed.md','Seed.base',false])assert.throws(()=>api.validateBaseCreationSettings({folder:'//Rows//',template}));
 assert.deepEqual(api.validateBaseCreationSettings({folder:'//Rows//',template:'Templates/Seed.md'}),{folder:'//Rows//',template:'Templates/Seed.md'});
});

function fixture(folder,options={}){
 const state={owner:true,readOnly:false,writes:[],reads:0,version:0},files=new Map(),disk=new Map(),peer={draft:'Unrelated **dirty** Ω',history:{past:[1]},selection:{anchor:2,head:8}};
 const add=(path,content='')=>{const file={path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.[^.]+$/,''),extension:path.split('.').at(-1),stat:{ctime:1,mtime:2,size:content.length}};files.set(path,file);disk.set(path,{file:{...file},content,version:'v1-'+path,hasBom:content.startsWith('\ufeff')});return file};
 const source=add('Dashboards/Catalog.base',exactSource(folder)),contextFile=add('Dashboards/Parent.md','# Containing saved bytes Ω\r\n'),context={...contextFile,properties:{status:'saved'},tags:[],links:[]};
 for(const path of['Rows/UNTITLED.MD','Rows/Untitled 1.md','untitled.md','Untitled 1.md'])add(path,'# Existing exact bytes Ω\r\n');
 const types={saved:'text',where:'text',enabled:'checkbox',amount:'number'};
 const app={changingVault:false,metadataTypeManager:{getAllProperties:()=>Object.fromEntries(Object.entries(types).map(([name,widget])=>[name,{name,widget}])),getAssignedWidget:name=>types[name]??null},metadataCache:{getDocuments:()=>[...disk].map(([path,document])=>({path,document}))},workspace:{isChangingFiles:false,async withFileMutation(run){return run()}},vault:{rootPath:'owned-root',adapter:{async exists(path){await state.existsHook?.(path);return disk.has(path)}},getConfig:()=>undefined,assertWritable(){if(state.readOnly)throw Error('read-only')},getFileByPath:path=>files.get(path)??null,getAbstractFileByPath:path=>files.get(path)??null,getFiles:()=>[...files.values()],getAllLoadedFiles:()=>[...files.values()],getFolderByPath:path=>!options.missingFolder&&['','/','Rows','Rows/Child','é','Rows Projects','Rows  Projects','Café Notes','Inferred','Dashboards'].includes(path)?{path}:null,getAbstractFileByPathInsensitive:path=>[...files.values()].find(file=>file.path.toLowerCase()===path.toLowerCase())??null,getAvailablePath:api.Vault.prototype.getAvailablePath,async readDocument(path){state.reads++;await state.readHook?.(path);return structuredClone(disk.get(path))},async create(path,content,ack){assert.ok(!disk.has(path));const file=add(path,content),document={...disk.get(path),version:'created-'+(++state.version)};disk.set(path,document);state.writes.push({path,content});ack(structuredClone(document));await state.afterAck?.();return file}},fileManager:{getNewNotePath(name,path){return api.newLinkedNotePath({path:name,subpath:''},path,name.includes('/')?'':'Normal')}}};
 const sourceText=disk.get(source.path).content,model=new api.BaseDocument(sourceText),prepared=api.baseNoteContext(app,{model,selected:'Main',files:[context],context,placementPath:context.path,now:1}),savedSource=disk.get(source.path);
 const review=(name=prepared.initialName)=>new api.BaseNoteCreationReview(app,source,name,{properties:prepared.initial.defaults.properties,body:'# Reviewed Ω\n',lineEnding:'\r\n'},{current:()=>state.owner,savedSource:()=>savedSource,refresh:async()=>{}},{seed:prepared.initial.defaults.seed,current:()=>true,verify:async()=>{}});
 return{state,app,files,disk,source,sourceText,prepared,review,peer,types};
}
for(const[raw,canonical]of aliases)test('creation captures canonical first-free placement and exact typed values for '+JSON.stringify(raw),async()=>{
 const f=fixture(raw),expected=canonical+(canonical?'/':'')+(canonical==='Rows'||canonical===''?'Untitled 2.md':'Untitled.md');
 const review=f.review();assert.equal(review.path,expected);assert.equal(review.receipt.attempted,false);
 const data=parseDocument(review.plan.content.replace(/^\ufeff/,'').split('---')[1]).toJS();assert.equal(data.saved,'Dashboards/Parent.md');assert.equal(data.where,expected);assert.equal(data.enabled,false);assert.ok(Object.is(data.amount,-0));
 const beforePeer={...f.peer};f.state.afterAck=()=>{f.state.owner=false};await review.create();assert.equal(review.receipt.completed,true);assert.equal(f.state.writes.length,1);assert.equal(f.disk.get(expected).content,review.plan.content);assert.equal(f.disk.get(f.source.path).content,f.sourceText);assert.deepEqual(f.peer,beforePeer);assert.equal(f.peer.history,beforePeer.history);assert.equal(f.peer.selection,beforePeer.selection);
 assert.equal(review.plan.content.replaceAll('\r\n','').includes('\n'),false);await assert.rejects(review.create(),/already/);assert.equal(f.state.writes.length,1);
});
test('canonical alias destination stays immutable when its reviewed name conflicts later',async()=>{
 const f=fixture('//Rows//'),review=f.review();f.state.existsHook=()=>f.disk.set(review.path,{content:'independent exact bytes',version:'external'});
 await assert.rejects(review.create(),/appeared/);assert.equal(review.path,'Rows/Untitled 2.md');assert.equal(review.receipt.attempted,false);assert.deepEqual(f.state.writes,[]);assert.equal(f.disk.has('Rows/Untitled 3.md'),false);
});
for(const change of['owner','source','type','readonly'])test('alias placement retains queued '+change+' preflight',async()=>{
 const f=fixture('/Rows'),review=f.review();f.state.existsHook=()=>{if(change==='owner')f.state.owner=false;else if(change==='source')f.disk.set(f.source.path,{...f.disk.get(f.source.path),version:'external'});else if(change==='type')f.types.amount='text';else f.state.readOnly=true};
 await assert.rejects(review.create(),/changed|fresh|type|read-only/);assert.equal(review.receipt.attempted,false);assert.deepEqual(f.state.writes,[]);
});
test('a configured alias to an unavailable folder refuses instead of falling back or creating directories',()=>{
 const f=fixture('/Rows',{missingFolder:true});assert.throws(()=>f.review(),/existing folder/);assert.deepEqual(f.state.writes,[]);
});
