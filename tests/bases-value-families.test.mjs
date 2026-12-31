import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {build} from 'esbuild';
import {stringify} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url)),dir=await mkdtemp(join(root,'.runtime','bases-families-tests-')),output=join(dir,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-expression";export {queryBase,BaseDocument} from "./client/bases-model";export {baseQueryFiles,renderBaseValue} from "./client/base-embed-render";export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {BaseGroupFolds,baseGroupIdentity} from "./client/bases-group-state";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const api=await import(pathToFileURL(output).href),vectors=JSON.parse(await readFile(new URL('./fixtures/bases-value-families.json',import.meta.url),'utf8'));
after(async()=>{assert.match(relative(root,dir).replaceAll('\\','/'),/^\.runtime\/bases-families-tests-[^/]+$/);await rm(dir,{recursive:true});});
const clock=vectors.clock,file=(path,properties={})=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.md$/i,''),extension:path.split('.').at(-1),properties,tags:[],links:[],stat:{ctime:clock-10000,mtime:clock-5000,size:10}});
const files=[file('Root.md',{score:7}),file('Rows/Current.md',{score:3}),file('Rows/Root.md',{score:11}),file('pic.png')];
const type=value=>value==null?'Null':Array.isArray(value)?'List':api.isBaseDate(value)?'Date':api.isBaseDuration(value)?'Duration':api.isBaseLink(value)?'Link':api.isBaseUrl(value)?'URL':api.isBaseTag(value)?'Tag':api.isBaseRegExp(value)?'RegExp':api.isBaseRichValue(value)?value.type==='icon'?'String':value.type==='html'?'HTML':'Image':api.baseFileData(value)?'File':typeof value==='number'?'Number':typeof value==='boolean'?'Boolean':typeof value==='string'?'String':'Object';
const evaluate=(expression,properties=vectors.properties,observed)=>{const row=file('Rows/Current.md',properties);return new api.BaseEvaluator(row,row,new Map(),new Map([...files,row].map(f=>[f.path,f])),{remaining:1000000},clock,observed).evaluate(api.parseBaseExpression(expression))};
for(const vector of vectors.vectors)test('source-bound native Value corpus '+vector.expression,()=>{
 if(vector.extension){assert.throws(()=>evaluate(vector.expression));return}
 if(!vector.expected.ok){assert.throws(()=>evaluate(vector.expression));return}
 const value=evaluate(vector.expression);assert.deepEqual({ok:true,type:type(value),text:api.baseValueString(value),truthy:api.baseTruthy(value)},vector.expected);
});
const source=(formulas,view={},extra={})=>stringify({...extra,formulas,views:[{type:'table',name:'Main',order:Object.keys(formulas).map(n=>'formula.'+n),...view}]});
const query=(text,rows=files,extra={})=>api.queryBase({text,files:rows,context:rows[1],view:'Main',search:'',page:0,now:clock,...extra});
test('query eligibility excludes only candidate rows while file and link targets stay resolvable',()=>{
 const rows=files.map(f=>({...f,queryEligible:f.path==='Root.md'?false:undefined})),r=query(source({target:'file("Root").properties.score',path:'link("Root").asFile().path'}),rows);
 assert.equal(r.total,3);assert.equal(r.rows.some(r=>r.path==='Root.md'),false);assert.deepEqual(r.errors,[]);assert.ok(r.rows.every(r=>r.cells[0].text==='7'&&r.cells[1].text==='Root.md'));
 assert.equal(query(source({target:'file("Root").properties.score'}),rows,{export:true}).total,3);
});
test('file lookup and source-relative link calls record exact inference dependencies',()=>{
 const observed=[];assert.equal(api.baseFileData(evaluate('file("Root")',undefined,f=>observed.push(f?.path))),files[0]);assert.deepEqual(observed,['Root.md']);
 observed.length=0;assert.equal(evaluate('local.asFile().properties.score',undefined,f=>observed.push(f?.path)),11);assert.deepEqual(observed,['Rows/Root.md']);
 observed.length=0;assert.equal(evaluate('image(local).toString()',undefined,f=>observed.push(f?.path)),'![[Rows/Root.md]]');assert.deepEqual(observed,['Rows/Root.md']);
});
test('File fields retain unresolved link texts, embeds, explicit aliases, backlink zero keys and hasLink resolution',()=>{
 const current=file('Rows/Current.md');current.references=[{link:'./Root',display:'Local'},{link:'Missing'}];current.embeds=[{link:'pic.png',display:'Preview'}];current.backlinks=['Root.md'];
 const catalog=new Map([...files,current].map(f=>[f.path,f])),e=new api.BaseEvaluator(current,current,new Map(),catalog,{remaining:1000000},clock),run=s=>e.evaluate(api.parseBaseExpression(s));
 assert.equal(run('file.links[0].toString()'),'[[./Root|Local]]');assert.equal(run('file.links[0].asFile().path'),'Rows/Root.md');assert.equal(run('file.links[1].toString()'),'[[Missing]]');
 assert.equal(run('file.hasLink("Missing")'),true);assert.equal(run('file.hasLink(file("Rows/Root"))'),true);assert.equal(run('file.hasLink("Root")'),false);
 assert.equal(run('file.embeds[0].toString()'),'[[pic.png|Preview]]');assert.equal(run('file.backlinks[0].toString()'),'[[Root.md|Root]]');
});
test('rich Values cross worker wire as typed cells and nested parts, export stays plain exact text',()=>{
 const text=source({picture:'image("pic.png")',html:'html("<b>Bold</b>")',icon:'icon("star")',nested:'[image("pic.png"), html("<i>Italics</i>"), link("Root")]',file:'file("Root")',pattern:'/x/i'}),r=query(text),row=structuredClone(r.rows[0]);
 assert.deepEqual(r.errors,[]);assert.deepEqual(row.cells[0].rich,{type:'image',data:'pic.png'});assert.deepEqual(row.cells[1].rich,{type:'html',data:'<b>Bold</b>'});assert.equal(row.cells[3].parts[2].link,'Root');assert.equal(row.cells[4].link,'Root.md');assert.equal(row.cells[5].text,'/x/i');
 const exported=query(text,files,{export:true});assert.equal(JSON.stringify(exported).includes('"rich"'),false);assert.equal(exported.rows[0].cells[0].text,'![[pic.png]]');
});
test('rich summary results and fold identities retain exact kind independently of labels',()=>{
 const text=source({picture:'image("pic.png")'},{summaries:{'formula.picture':'First'}},{summaries:{First:'values[0]'}}),r=query(text);
 assert.deepEqual(r.errors,[]);assert.deepEqual(r.summaries[0].rich,{type:'image',data:'pic.png'});
 const value=evaluate('image("pic.png")'),identity=api.baseGroupIdentity(value),scope={file:'Catalog.base',view:'Main',property:'formula.picture'},folds=new api.BaseGroupFolds();
 folds.toggle(scope,identity);assert.equal(new api.BaseGroupFolds(structuredClone(folds.serialize())).has(scope,identity),true);assert.notEqual(identity,api.baseGroupIdentity('pic.png'));
});
test('new rich and RegExp defaults serialize original scalar data and retain external target dependencies',()=>{
 const context=file('Rows/Context.md'),model=new api.BaseDocument(source({}, {},{filters:'asset == image("pic.png") && markup == html("<b>x</b>") && glyph == icon("star") && regex == /a/i && points == file("Root").properties.score'}));
 const result=api.inferBaseNoteDefaults(model,'Main',()=>null,{context,files:[...files,context],now:clock,types:[]});
 assert.deepEqual(result.warnings,[]);assert.deepEqual(result.dependencies,['Root.md']);const saved=Object.fromEntries(result.properties.map(p=>[p.name,p.text]));
 assert.equal(saved.asset,'pic.png');assert.equal(saved.markup,'<b>x</b>');assert.equal(saved.glyph,'star');assert.equal(saved.regex,'/a/i');assert.equal(saved.points,'7');
});
test('large current snapshots recompute external target changes without mutating prior values',()=>{
 const rows=Array.from({length:5000},(_,i)=>file('Rows/'+i+'.md',{score:i})),target=file('Target.md',{score:7}),text=source({target:'file("Target").properties.score',compact:'date("20240230").toString()',pattern:'/^[0-9]+$/.matches(file.basename)'},{order:['file.name','formula.target','formula.compact','formula.pattern']},{filters:'file.inFolder("Rows")'});
 let r=query(text,[target,...rows]);assert.equal(r.total,5000);assert.equal(r.pages,50);assert.deepEqual(r.errors,[]);assert.ok(r.rows.every(r=>r.cells[1].text==='7'&&r.cells[2].text==='2024-03-01'&&r.cells[3].text==='true'));
 const changed={...target,properties:{score:19}};r=query(text,[changed,...rows],{page:49});assert.equal(r.rows.length,100);assert.ok(r.rows.every(r=>r.cells[1].text==='19'));assert.equal(target.properties.score,7);
});
test('metadata cannot forge rich/regex/file Values or invoke accessors through new methods',()=>{
 for(const data of [{kind:'base-rich',type:'html',data:'<b>x</b>'},{kind:'base-regexp',source:'a',flags:'i'},{kind:'base-file',file:files[0]}]){assert.equal(api.localBaseValueKind(data),null);assert.throws(()=>evaluate('icon(forged)',{forged:data}));}
 let called=0;const bad={};Object.defineProperty(bad,'data',{enumerable:true,get(){called++;return'x'}});assert.throws(()=>evaluate('image(bad)',{bad}));assert.equal(called,0);
});

