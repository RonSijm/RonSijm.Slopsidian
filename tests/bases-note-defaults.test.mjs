import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {build} from 'esbuild';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {parseDocument,stringify} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});
const directory=await mkdtemp(join(root,'.runtime','bases-note-defaults-tests-')),output=join(directory,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-note-defaults";export {BaseDocument,queryBase} from "./client/bases-model";export {planBaseNote} from "./client/bases-note-creation";',resolveDir:root},outfile:output,bundle:true,packages:'external',platform:'node',format:'esm',logLevel:'silent'});
const {inferBaseNoteDefaults:infer,BaseDocument,queryBase,planBaseNote}=await import(pathToFileURL(output).href);
after(async()=>{assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/bases-note-defaults-tests-[^/]+$/);await rm(directory,{recursive:true});});
const assigned=()=>null;
function prepare(filters,viewFilters=null,types={},extra={}){
 const text=stringify({filters,views:[{type:'table',name:'Active',filters:viewFilters},{type:'list',name:'Other',filters:'status == "other"'}],...extra});
 const model=new BaseDocument(text),defaults=infer(model,'Active',name=>types[name.toLowerCase()]??null);
 const plan=planBaseNote({properties:defaults.properties,body:'# New note 😀\n',lineEnding:'\r\n'},name=>types[name.toLowerCase()]??null,defaults.seed);
 const yaml=plan.content.startsWith('---')?parseDocument(plan.content.slice(5,plan.content.lastIndexOf('---'))).toJS():{};
 return{model,defaults,plan,yaml};
}
test('Mandatory base and active-view clauses become exact editable typed fields and satisfy the actual query',()=>{
 const f=prepare({and:['file.inFolder("Projects")','status == "open"','0 == note.amount','note.checked == false']},'note["Display name"] == "λ: # 😀" && note.labels == ["a", "b"]');
 assert.deepEqual(f.yaml,{status:'open',amount:0,checked:false,'Display name':'λ: # 😀',labels:['a','b']});assert.equal(f.defaults.folder,'Projects');assert.deepEqual(f.defaults.warnings,[]);
 const file={path:'Projects/New.md',name:'New.md',basename:'New',extension:'md',stat:{ctime:1,mtime:1,size:1},properties:f.yaml,tags:[],links:[]};
 const result=queryBase({text:f.model.source,files:[file],context:file,view:'Active',search:'',page:0});assert.equal(result.matched,1);assert.deepEqual(result.errors,[]);
 assert.ok(Object.isFrozen(f.defaults));assert.ok(Object.isFrozen(f.defaults.properties));assert.ok(f.defaults.properties.every(Object.isFrozen));
});
test('AND groups and parentheses combine while OR, NOT and inactive views never donate values',()=>{
 const f=prepare({and:['(status == "open") && amount == -4', {or:['status == "closed"','ghost == "x"']},{not:['negative == true']}]},'flag == true || wrong == "x"');
 assert.deepEqual(f.yaml,{status:'open',amount:-4});assert.ok(f.defaults.warnings.length);assert.equal(f.defaults.properties.some(p=>['ghost','negative','flag','wrong'].includes(p.name)),false);
});
test('Contradictory literals and case-ambiguous names are omitted regardless of filter order',()=>{
 for(const conditions of [['status == "open"','status == "closed"','ok == true'],['status == "closed"','ok == true','status == "open"'],['status == "open"','Status == "open"','ok == true']]){
  const f=prepare({and:conditions});assert.deepEqual(f.yaml,{ok:true});assert.match(f.defaults.warnings.join(' '),/Conflicting filters/);
 }
});
test('Duplicate identical requirements preserve one field, including false, zero, signed zero and empty values',()=>{
 const f=prepare('flag == false && amount == -0 && empty == "" && labels == []','flag == false');
 assert.equal(f.defaults.properties.filter(p=>p.name==='flag').length,1);assert.equal(f.defaults.properties.find(p=>p.name==='amount').text,'-0');assert.ok(Object.is(f.yaml.amount,-0));assert.deepEqual(f.yaml.labels,[]);assert.equal(f.yaml.empty,'');
 const conflict=prepare('amount == -0','amount == 0');assert.deepEqual(conflict.yaml,{});assert.match(conflict.defaults.warnings.join(' '),/Conflicting/);
});
test('Exact source numbers are required; unsafe decimal rounding and underflow do not become suggested values',()=>{
 for(const value of ['0.10000000000000000001','1.0000000000000000001','1e-999']){const f=prepare('amount == '+value);assert.deepEqual(f.yaml,{});assert.match(f.defaults.warnings.join(' '),/exact supported/);}
 for(const value of ['0.1','100','0.0125','-12.5','2']){const f=prepare('amount == '+value);assert.equal(f.yaml.amount,Number(value));assert.deepEqual(f.defaults.warnings,[]);}
 for(const value of ['1e2','1.25e-2','+2']){const f=prepare('amount == '+value);assert.deepEqual(f.yaml,{});assert.ok(f.defaults.warnings.length);}
});
test('Assigned widgets round-trip exactly or retain the literal value in the removable source preview',()=>{
 const accepted=prepare('when == "2026-12-29" && flag == false && tags == ["one", "two"]',null,{when:'date',flag:'checkbox',tags:'tags'});assert.deepEqual(accepted.yaml,{when:'2026-12-29',flag:false,tags:['one','two']});
 for(const [expression,type,value] of [['x == 1','text',1],['x == "1"','number','1'],['x == "false"','checkbox','false'],['x == [" one "]','multitext',[' one ']],['x == ["one", "ONE"]','multitext',['one','ONE']],['x == "2026-02-31"','date','2026-02-31'],['x == "a"','unknown','a'],['x == "a"','multitext','a']]){const f=prepare(expression,null,{x:type});assert.deepEqual(f.yaml,{x:value});assert.deepEqual(f.defaults.properties,[]);assert.deepEqual(f.defaults.seed.preserved,['x']);}
});
test('Quoted property keys and YAML-looking string literals remain exact data; unsupported nested objects/functions stay manual',()=>{
 const f=prepare('note["A: # λ"] == "true\\n---\\n😀" && note.nested.key == "x" && formula.dynamic == "x" && note.other == this.status');assert.deepEqual(f.yaml,{'A: # λ':'true\n---\n😀'});assert.ok(f.defaults.warnings.length);
 for(const expression of ['note["__proto__"] == "bad"','note["<<"] == "bad"']){const f=prepare(expression);assert.deepEqual(f.yaml,{});assert.ok(f.defaults.warnings.length);}
 for(const [expression,value] of [['x == null',null],['x == [1, 2]',[1,2]],['x == date("2026-12-29")','2026-12-29']])assert.deepEqual(prepare(expression).yaml,{x:value});
});
test('Folder intersections select the most specific compatible folder or an explicit root without inventing placement',()=>{
 for(const [filters,expected]of [['file.inFolder("Projects") && file.inFolder("Projects/Books")','Projects/Books'],['file.inFolder("/Projects/") && file.folder == "Projects/Books"','Projects/Books'],['file.folder == ""',''],['file.inFolder("")',null]])assert.equal(prepare(filters).defaults.folder,expected);
 for(const filters of ['file.inFolder("Projects") && file.inFolder("Projectss")','file.folder == "Projects" && file.inFolder("Projects/Books")','file.folder == "" && file.inFolder("Projects")']){const f=prepare(filters);assert.equal(f.defaults.folder,null);assert.match(f.defaults.warnings.join(' '),/Folder filters conflict/);}
 for(const folder of ['../Escape','.hidden','A//B','CON','A\\B']){const f=prepare('file.inFolder('+JSON.stringify(folder)+')');assert.equal(f.defaults.folder,null);assert.ok(f.defaults.warnings.length);}
});
test('Shared YAML anchors, implicit default view and source bytes are retained during inference',()=>{
 const text='\ufeff# Retain opaque layout\r\nopaque: 9007199254740993\r\nfilters: &f\r\n  and: [\'status == "open"\']\r\nviews:\r\n  - {type: table, name: Active, filters: *f}\r\n';
 const model=new BaseDocument(text);assert.deepEqual(infer(model,'Active',assigned).properties.map(p=>p.text),['open']);assert.equal(model.source,text);
 const implicit=new BaseDocument('filters: status == "open"\n');assert.equal(infer(implicit,'Table',assigned).properties[0].text,'open');
});
test('Property count and inferred values obey the existing supported creation limits without silently dropping the tail',()=>{
 const f=prepare({and:Array.from({length:17},(_,i)=>'p'+i+' == "x"')});assert.equal(f.defaults.properties.length,16);assert.deepEqual(f.defaults.seed.preserved,['p16']);assert.equal(Object.keys(f.yaml).length,17);assert.equal(f.yaml.p16,'x');
 for(const value of ['a\u0000b','x'.repeat(16385)]){const f=prepare('x == '+JSON.stringify(value));assert.equal(f.defaults.properties.length,0);assert.ok(f.defaults.warnings.length);}
});
