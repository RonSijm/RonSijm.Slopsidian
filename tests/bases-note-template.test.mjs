import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {build} from 'esbuild';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {parseDocument} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});const directory=await mkdtemp(join(root,'.runtime','bases-note-template-tests-')),output=join(directory,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-note-template";export {planBaseNote,BaseNoteCreationReview} from "./client/bases-note-creation";export {Events} from "./client/events";',resolveDir:root},outfile:output,bundle:true,packages:'external',platform:'node',format:'esm',logLevel:'silent'});
const {readBaseNoteTemplate:read,planBaseNote,BaseNoteTemplateBinding:Binding,BaseNoteCreationReview:Review,Events}=await import(pathToFileURL(output).href);
after(async()=>{assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/bases-note-template-tests-[^/]+$/);await rm(directory,{recursive:true});});
const assigned=()=>null,field=(name,type,text,checked=false)=>({name,type,text,checked}),draft=(properties=[],removedProperties=[],body='# Explicit body\n',lineEnding='\r\n')=>({properties,removedProperties,body,lineEnding});
const rich='\ufeff---\r\n# Template properties λ\r\nstatus: open # inline\r\namount: -0\r\nenabled: false\r\nlabels: [alpha, β]\r\nnested: {map: {keep: true}, list: [1, null, "λ"]}\r\nbig: 9007199254740993\r\ndecimal: 1.234567890123456789012345\r\nempty: null\r\n---\r\n# TEMPLATE BODY MUST NOT COPY\r\n{{date}} {{title}}\r\n';
const frontmatter=content=>parseDocument(content.slice(content.indexOf('\n')+1,content.lastIndexOf('---')),{intAsBigInt:true}).toJS();
test('Saved template properties retain structured values, integer/decimal lexemes and exact comments without copying its body',()=>{
 const seed=read(rich,assigned),plan=planBaseNote(draft(seed.properties),assigned,seed);assert.deepEqual(seed.properties.map(p=>p.name),['status','amount','enabled','labels']);assert.deepEqual(seed.preserved,['nested','big','decimal','empty']);assert.ok(plan.content.includes('nested: {map: {keep: true}, list: [1, null, "λ"]}'));assert.ok(plan.content.includes('big: 9007199254740993'));assert.ok(plan.content.includes('decimal: 1.234567890123456789012345'));assert.ok(plan.content.includes('# Template properties λ'));assert.equal(plan.content.includes('TEMPLATE BODY'),false);assert.equal(plan.content.includes('{{date}}'),false);assert.equal(plan.content.endsWith('# Explicit body\r\n'),true);assert.ok(Object.isFrozen(seed));assert.ok(Object.isFrozen(seed.properties));assert.equal(seed.properties.find(p=>p.name==='amount').text,'-0');
});
test('Changing/removing ordinary fields and adding a value preserve unrelated rich template text and exact resulting types',()=>{
 const seed=read(rich,assigned),fields=seed.properties.filter(p=>p.name!=='labels').map(p=>p.name==='status'?{...p,text:'closed'}:p);fields.push(field('added','text','Literal: # λ\n😀'));
 const result=planBaseNote(draft(fields,['labels','empty']),assigned,seed),values=frontmatter(result.content);assert.equal(values.status,'closed');assert.equal(values.enabled,false);assert.equal(Object.hasOwn(values,'labels'),false);assert.equal(Object.hasOwn(values,'empty'),false);assert.equal(values.added,'Literal: # λ\n😀');assert.equal(values.big,9007199254740993n);assert.ok(result.content.includes('decimal: 1.234567890123456789012345'));assert.ok(result.content.includes('status: "closed" # inline'));
});
test('A template with no properties yields no inferred values or template body; explicit bodies and fields remain possible',()=>{
 for(const source of ['# Body only\n{{title}}\n','']){const seed=read(source,assigned);assert.deepEqual(seed.names,[]);assert.equal(planBaseNote(draft([] ,[] ,''),assigned,seed).content,'');assert.equal(frontmatter(planBaseNote(draft([field('x','checkbox','',true)]),assigned,seed).content).x,true)}
});
test('More than sixteen template properties all survive while only ordinary editable rows use the existing limit',()=>{
 const source='---\n'+Array.from({length:24},(_,i)=>'p'+i+': '+i).join('\n')+'\n---\nBody';const seed=read(source,assigned);assert.equal(seed.properties.length,16);assert.equal(seed.preserved.length,8);const values=frontmatter(planBaseNote(draft(seed.properties),assigned,seed).content);assert.equal(Object.keys(values).length,24);assert.equal(values.p23,23n);
});
test('Typed widgets never coerce template values; text/list mismatches, duplicates and unsafe numbers stay as written',()=>{
 const source='---\nx: "1"\ny: [" one ", two]\nz: [one, ONE]\namount: 0.10000000000000000001\n---\n';const seed=read(source,name=>name==='x'?'number':null);assert.deepEqual(seed.properties,[]);assert.deepEqual(seed.preserved,['x','y','z','amount']);assert.ok(planBaseNote(draft([]),name=>name==='x'?'number':null,seed).content.includes('amount: 0.10000000000000000001'));
});
test('Null values can be explicitly overridden, including implicit-null comments, without coercing unrelated data',()=>{
 const seed=read('---\nx: # keep\ny: null\n---\n',assigned),plan=planBaseNote(draft([field('x','text','value')]),assigned,seed);assert.ok(plan.content.includes('x: "value" # keep'));assert.equal(frontmatter(plan.content).y,null);
});
test('Flow templates support editing, adding and contiguous first/middle/last/all removals',()=>{
 for(const removed of [['a'],['b'],['c'],['a','b'],['b','c'],['a','b','c']]){
  const seed=read('---\n{a: 1, b: 2, c: 3}\n---\n',assigned),fields=seed.properties.filter(p=>!removed.includes(p.name));fields.push(field('new','text','value'));const values=frontmatter(planBaseNote(draft(fields,removed),assigned,seed).content);assert.deepEqual(Object.keys(values).sort(),['a','b','c','new'].filter(k=>!removed.includes(k)).sort());assert.equal(values.new,'value');
 }
});
test('Flow templates with trailing commas and separator comments retain exact unrelated values through batch removal',()=>{
 for(const source of ['{a: 1, b: 2, c: 3,}','{a: 1, # comment, not a separator\nb: 2, c: 3,}'])for(const removed of [[],['a'],['b','c'],['a','b','c']]){
  const seed=read('---\n'+source+'\n---\n',assigned),fields=seed.properties.filter(p=>!removed.includes(p.name));fields.push(field('new','text','value'));const values=frontmatter(planBaseNote(draft(fields,removed),assigned,seed).content);assert.deepEqual(Object.keys(values).sort(),['a','b','c','new'].filter(k=>!removed.includes(k)).sort());
 }
});
test('Editing one alias reference leaves its anchor and other aliases exact; unreviewed dependent anchor changes refuse',()=>{
 const seed=read('---\na: &shared open\nb: *shared\nc: *shared\n---\n',assigned),fields=seed.properties.map(p=>p.name==='b'?{...p,text:'closed'}:p);const result=planBaseNote(draft(fields),assigned,seed);assert.ok(result.content.includes('a: &shared open'));assert.ok(result.content.includes('b: "closed"'));assert.ok(result.content.includes('c: *shared'));
 assert.throws(()=>planBaseNote(draft(seed.properties.map(p=>p.name==='a'?{...p,text:'closed'}:p)),assigned,seed),/another template value|alias/);
});
test('Case-ambiguous keys stay as written, and removing one exact spelling leaves the other intact',()=>{
 const seed=read('---\nStatus: open\nstatus: closed\n---\n',assigned);assert.equal(seed.properties.length,0);assert.deepEqual(seed.preserved,['Status','status']);assert.deepEqual(frontmatter(planBaseNote(draft([],['Status']),assigned,seed).content),{status:'closed'});
});
test('Invalid, duplicate, tagged, recursively aliased, unsafe-key and oversized template properties fail without a plan',()=>{
 for(const raw of ['[a,b]','x: 1\nx: 2','x: !unknown value','x: &x [*x]','__proto__: x','x: '+('a'.repeat(262145))])assert.throws(()=>read('---\n'+raw+'\n---\n',assigned));
});
function fixture(){
 const events=new Events(),workspace=new Events(),file={path:'Templates/Seed.md',extension:'md'},base={path:'Catalog.base',extension:'base'},files=new Map([[file.path,file],[base.path,base]]),saved={file:{path:file.path},content:rich.slice(1),hasBom:true,version:'template-v1'},source={file:{path:base.path},content:'views: [{type: table, name: Table}]\n',version:'base-v1',hasBom:false};
 const state={owner:true,physical:structuredClone(saved),reads:[],writes:[],exists:new Set(files.keys()),types:new Map(),readOnly:false};
 Object.assign(workspace,{sessions:new Map(),isChangingFiles:false,async withFileMutation(action){this.isChangingFiles=true;try{return await action()}finally{this.isChangingFiles=false}}});
 const vault=Object.assign(events,{rootPath:'A',adapter:{async exists(path){state.reads.push('exists:'+path);if(state.existsHook)await state.existsHook(path);return state.exists.has(path)}},readOnly:false,assertWritable(){if(state.readOnly)throw Error('readonly')},getConfig:()=>'',getFileByPath:path=>files.get(path)??null,getAbstractFileByPath:path=>files.get(path)??null,getAllLoadedFiles:()=>[...files.values()],getFolderByPath:path=>['Templates','Rows'].includes(path)?{path}:null,async readDocument(path){state.reads.push(path);if(state.readHook)await state.readHook(path);return structuredClone(path===base.path?source:state.physical)},async create(path,content,ack){state.writes.push({path,content});const result={path,extension:'md'};files.set(path,result);ack({file:{path},content,hasBom:false,version:'new-v1'});if(state.afterAck)await state.afterAck();return result}});
 const app={vault,workspace,changingVault:false,metadataTypeManager:{getAssignedWidget:name=>state.types.get(name)??null},fileManager:{getNewNotePath:name=>name.endsWith('.md')?name:name+'.md'}};
 const authority={current:owned=>state.owner&&(owned||!workspace.isChangingFiles),savedSource:()=>source,refresh(){state.refreshed=true}};
 return{app,vault,workspace,file,base,files,saved,state,authority,load:()=>Binding.load(app,file.path,()=>state.owner),review:binding=>new Review(app,base,'Rows/New',draft(binding.seed?.properties??[]),authority,binding)};
}
test('An actual creation review revalidates the saved template twice and writes only the exact prepared note',async()=>{
 const f=fixture(),proof=await f.load(),review=f.review(proof);await review.create();assert.equal(f.state.writes.length,1);assert.equal(f.state.writes[0].content,review.plan.content);assert.equal(f.state.writes[0].content.includes('TEMPLATE BODY'),false);assert.equal(f.state.reads.filter(p=>p===f.file.path).length,3);assert.equal(review.receipt.completed,true);proof.close();
});
test('Template root, adapter, file identity, assigned type, editor edit/Undo and close retire a retained proof before mutation',async()=>{
 for(const change of [f=>{f.vault.rootPath='B'},f=>{f.vault.adapter={}},f=>{f.files.set(f.file.path,{...f.file})},f=>{f.state.types.set('status','number')},f=>{f.workspace.trigger('editor-change',{}, {file:f.file});f.workspace.sessions.clear()},f=>{f.proof.close()}]){const f=fixture();f.proof=await f.load();const review=f.review(f.proof);change(f);await assert.rejects(review.create());assert.deepEqual(f.state.writes,[]);f.proof.close();}
});
test('Physical template bytes, version or BOM changes refuse during queued proof even without an inventory event',async()=>{
 for(const change of [f=>{f.state.physical.content+='External'},f=>{f.state.physical.version='template-v2'},f=>{f.state.physical.hasBom=false}]){const f=fixture(),proof=await f.load(),review=f.review(proof);change(f);await assert.rejects(review.create(),/template changed/);assert.deepEqual(f.state.writes,[]);proof.close();}
});
test('A changed template while the destination existence probe is held refuses before create',async()=>{
 const f=fixture(),proof=await f.load(),review=f.review(proof);f.state.existsHook=path=>{if(path==='Rows/New.md')f.state.physical.content+='changed'};await assert.rejects(review.create(),/template changed/);assert.deepEqual(f.state.writes,[]);proof.close();
});
test('Missing-template fallback is witnessed, and later appearance refuses rather than changing the approved defaults',async()=>{
 const f=fixture();f.files.delete(f.file.path);f.state.exists.delete(f.file.path);const proof=await f.load();assert.equal(proof.seed,null);const review=f.review(proof);f.state.exists.add(f.file.path);await assert.rejects(review.create(),/missing template appeared/);assert.deepEqual(f.state.writes,[]);proof.close();
});
test('Dirty templates and a selection change during template load refuse before any new-note write',async()=>{
 const f=fixture();f.workspace.sessions.set(f.file.path,{dirty:true,isSaving:false});await assert.rejects(f.load(),/Save or reload/);assert.deepEqual(f.state.reads,[]);f.workspace.sessions.clear();f.state.readHook=()=>{f.state.owner=false};await assert.rejects(f.load(),/owner changed/);assert.deepEqual(f.state.writes,[]);
});
test('Acknowledged files survive a template or dialog change after the write without retry or deleting either source',async()=>{
 const f=fixture(),proof=await f.load(),review=f.review(proof);f.state.afterAck=()=>{proof.close();review.close();f.state.owner=false};await review.create();assert.equal(review.receipt.completed,true);assert.ok(review.receipt.document);assert.equal(f.state.writes.length,1);assert.equal(f.files.get(f.file.path),f.file);await assert.rejects(review.create(),/already/);
});
