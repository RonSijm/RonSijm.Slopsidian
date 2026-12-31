import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});const dir=await mkdtemp(join(root,'.runtime','bases-url-tags-tests-')),output=join(dir,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-expression";export {BaseDocument,queryBase} from "./client/bases-model";export {baseGroupIdentity,readBaseGroupFoldState} from "./client/bases-group-state";export {baseGroupOrderCandidates} from "./client/bases-group-order";export {baseCardCover} from "./client/bases-cards";export {baseExportTable,serializeBaseExport} from "./client/bases-export";export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {planBaseNote} from "./client/bases-note-creation";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const api=await import(pathToFileURL(output).href),{BaseEvaluator,parseBaseExpression:parse,baseEqual,baseLooseEqual,baseValueString,baseDisplay,isBaseUrl,isBaseTag,baseUrlTarget,localBaseValueKind,BaseDocument,queryBase,inferBaseNoteDefaults:infer,planBaseNote}=api;
after(async()=>{assert.match(relative(root,dir).replaceAll('\\','/'),/^\.runtime\/bases-url-tags-tests-[^/]+$/);await rm(dir,{recursive:true});});
const clock=Date.parse('2026-12-29T12:00:00Z'),uri='https://example.invalid/Docs',props=()=>({address:uri,tags:['Work/Sub','Other'],value:9}),file=(path,properties,tags=[])=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).slice(0,-3),extension:'md',properties,types:{},tags,links:[],stat:{ctime:1,mtime:2,size:3}});
function evaluation(properties=props(),tags=['#Work/Sub','#Inline/Sub']){const current=file('Rows/Current.md',properties,tags),local=file('Rows/Context.md',properties,tags),evaluator=new BaseEvaluator(current,local,new Map(),new Map([[current.path,current],[local.path,local]]),{remaining:1000000},clock);return{current,local,evaluator,run:text=>evaluator.evaluate(parse(text))};}
const source=(formulas={},view={},filters=null)=>stringify({filters,formulas,views:[{type:'table',name:'Main',order:['file.name'],...view}]});
function query(text,files=[file('Rows/Current.md',props())],extra={}){return queryBase({text,files,context:files[0],view:'Main',search:'',page:0,now:clock,...extra});}

test('Metadata URLs and global link retain the different native space recognition rules',()=>{
 const {run}=evaluation({address:uri,spaced:'https://example.invalid/a b'});assert.equal(isBaseUrl(run('address')),true);assert.equal(run('address.isType("URL")'),true);assert.equal(run('address.isType("String")'),true);assert.equal(isBaseUrl(run('spaced')),false);assert.equal(isBaseUrl(run('link(spaced)')),true);assert.equal(run('link(spaced).toString()'),'https://example.invalid/a b');
});
test('URL values retain original text while HTTP navigation uses a normalized target',()=>{
 const {run}=evaluation({address:'HTTPS://EXAMPLE.INVALID/a?b=1#c'}),url=run('address');assert.equal(baseValueString(url),'HTTPS://EXAMPLE.INVALID/a?b=1#c');assert.equal(baseUrlTarget(url),'https://example.invalid/a?b=1#c');assert.equal(run('address.lower()'),'https://example.invalid/a?b=1#c');assert.equal(run('address[0]'),'H');assert.equal(run('address[-1]'),'');
});
test('Non-HTTP URI values stay computable and never receive a navigation target',()=>{
 for(const address of ['mailto:test@example.invalid','file:///C:/Example.md','data:text/html,<safe>','javascript:alert(1)','obsidian://open?vault=Example']){const {run}=evaluation({address}),value=run('link(address,"Label")');assert.equal(isBaseUrl(value),true,address);assert.equal(baseValueString(value),address);assert.equal(baseUrlTarget(value),null);const r=query(source({uri:'link(address,"Label")'},{order:['formula.uri']}),[file('Row.md',{address})]);assert.deepEqual(r.errors,[]);assert.equal(r.rows[0].cells[0].link,undefined);}
});
test('URL display Values preserve class and strict identity separately from URL strings and loose equality',()=>{
 const {run}=evaluation(),first=run('link(address,"First")'),second=run('link(address,"Second")');assert.equal(baseEqual(first,second),false);assert.equal(baseLooseEqual(first,second),true);assert.equal(baseEqual(first,uri),false);assert.equal(baseLooseEqual(first,uri),true);assert.equal(baseValueString(first),uri);assert.equal(baseDisplay(first),'First');assert.equal(run('[link(address,"First"),link(address,"Second")].unique().length'),2);
});
test('Rich URL aliases retain Tag versus String and other genuine value classes',()=>{
 const {run}=evaluation(),tagged=run('link(address,tags[0])'),text=run('link(address,"#Work/Sub")');assert.equal(isBaseTag(tagged.display),true);assert.equal(baseEqual(tagged,text),false);assert.equal(baseDisplay(tagged),'#Work/Sub');assert.equal(run('[link(address,tags[0]),link(address,"#Work/Sub")].unique().length'),2);assert.equal(baseDisplay(run('link(address,false)')),'false');assert.equal(baseDisplay(run('link(address,0)')),'0');assert.equal(baseDisplay(run('link(address,[1,"two"])')),'1, two');
});
test('URL and Tag values inherit typed String arguments, indexing and ordinary calls',()=>{
 const {run}=evaluation();assert.equal(run('address.startsWith("https:")'),true);assert.equal(run('address.length'),uri.length);assert.equal(run('tags[0].startsWith("#Work")'),true);assert.equal(run('tags[0].slice(1)'),'Work/Sub');assert.equal(run('tags[0].lower()'),'#work/sub');assert.equal(run('"#Work/Sub".contains(tags[0])'),true);assert.throws(()=>run('address["length"]'),/index/);assert.throws(()=>run('address.url'),/Unknown/);assert.throws(()=>run('tags[0].tag'),/Unknown/);
});
test('Native tags inherit String type while their matches operation remains class-specific',()=>{
 const {run}=evaluation();assert.equal(run('tags[0].isType("String")'),true);assert.equal(run('tags[0].isType("Tag")'),false);assert.equal(run('tags[0].isType("Any")'),true);assert.equal(run('tags[0].MaTcHeS("WORK")'),true);assert.throws(()=>run('"#Work/Sub".matches("Work")'),/Unsupported/);assert.throws(()=>run('address.matches("Work")'),/Unsupported/);
});
test('Tag matching normalizes hashes and case and respects exact hierarchy boundaries',()=>{
 for(const [tag,parent,expected]of [['Work/Sub','work',true],['#Work/Sub','#WORK',true],['Works/Sub','work',false],['Work/Sub','work/sub',true],['Work/Sub','work/sub/child',false],[' Work/Sub ','work',false],['','',true],['Work','',false]])assert.equal(evaluation({tags:[tag]}).run('tags[0].matches('+JSON.stringify(parent)+')'),expected,tag+' / '+parent);
});
test('Tag calls retain native null, arity and receiver errors without evaluating unused arguments',()=>{
 const {run}=evaluation();assert.equal(run('tags[0].matches(null,1 / 0)'),null);assert.equal(run('null.matches(1 / 0)'),null);for(const text of ['tags[0].matches()','tags[0].matches(1)','tags[0].matches("work",1)'])assert.throws(()=>run(text),undefined,text);
});
test('Specialized tag-list matching is lost by generic derivations and retained by identity operations',()=>{
 for(const expression of ['tags','list(tags)','tags.MAP(value)','tags.FILTER(true)'])assert.equal(evaluation().run(expression+'.contains("work")'),true,expression);
 for(const expression of ['tags.slice(0)','tags.reverse()','tags.sort()','tags.unique()','tags.map(value)','tags.filter(true)','[tags].flat()','tags + []'])assert.equal(evaluation().run('('+expression+').contains("work")'),false,expression);
});
test('Tag list containsAny/All use native parent matching and reject incompatible element types',()=>{
 const {run}=evaluation();assert.equal(run('tags.containsAny("missing","WORK")'),true);assert.equal(run('tags.containsAll("work","other")'),true);assert.equal(run('tags.containsAll("work","missing")'),false);assert.equal(run('tags.contains(1)'),false);assert.equal(run('tags.containsAny()'),false);assert.equal(run('tags.containsAll()'),true);
});
test('Null-bearing tag arrays expose the native constructor error while non-string arrays stay generic',()=>{
 assert.throws(()=>evaluation({tags:[null,'Work/Sub']}).run('tags'));const {run}=evaluation({tags:[1,'Work/Sub']});assert.deepEqual(run('tags.map(value)'),[1,'Work/Sub']);assert.equal(run('tags.contains("Work")'),false);assert.equal(evaluation({tags:null}).run('tags'),null);
});
test('Nested tag factories and raw object-value copies preserve their observed cache distinction',()=>{
 const properties={data:{tags:['Work/Sub','Other']}},fresh=evaluation(properties);assert.equal(fresh.run('data.values()[0].contains("work")'),false);assert.equal(fresh.run('data.tags.contains("work")'),true);assert.equal(fresh.run('data.values()[0].contains("work")'),true);assert.deepEqual(properties,{data:{tags:['Work/Sub','Other']}});
});
test('Raw aliases materialize independently as tag lists and ordinary lists without source mutation',()=>{
 const shared=['Work/Sub','Other'],properties={tags:shared,labels:shared},{run}=evaluation(properties);assert.equal(run('tags.contains("work")'),true);assert.equal(run('labels.contains("work")'),false);assert.equal(run('labels[0]'),'Work/Sub');assert.equal(baseValueString(run('tags[0]')),'#Work/Sub');assert.equal(properties.tags,properties.labels);assert.deepEqual(shared,['Work/Sub','Other']);
});
test('Captured file tags and hasTag use case-insensitive hierarchy matching',()=>{
 const {run,current}=evaluation();assert.equal(run('file.hasTag("WORK")'),true);assert.equal(run('file.hasTag("missing","inline")'),true);assert.equal(run('file.hasTag("works")'),false);assert.equal(run('file.tags.contains("work")'),true);assert.equal(run('file.tags.slice(0).contains("work")'),false);assert.equal(isBaseTag(run('file.tags[0]')),true);assert.deepEqual(current.tags,['#Work/Sub','#Inline/Sub']);
});
test('Internal-looking metadata and user getters cannot forge special string values or execute hooks',()=>{
 const {run}=evaluation({...props(),url:{kind:'base-url',url:uri,display:'forged'},tag:{kind:'base-tag',tag:'#Work'}});assert.equal(isBaseUrl(run('url')),false);assert.equal(isBaseTag(run('tag')),false);assert.equal(localBaseValueKind(run('url')),null);assert.equal(run('url.isType("Object")'),true);let called=0;const bad={};Object.defineProperty(bad,'kind',{enumerable:true,get(){called++;return'base-url'}});assert.throws(()=>evaluation({bad}).run('bad'),/Accessor/);assert.equal(called,0);for(const expr of ['address.constructor','tags.__proto__','tags[0]["constructor"]','address["toString"]()'])assert.throws(()=>run(expr),undefined,expr);
});
test('Summary frames use generic lists while retaining exact URL and Tag element identities',()=>{
 const {run,evaluator}=evaluation();assert.equal(evaluator.evaluateSummary(parse('values.contains("work")'),run('tags')),false);assert.equal(evaluator.evaluateSummary(parse('values[0].matches("work")'),run('tags')),true);assert.equal(evaluator.evaluateSummary(parse('values.unique().length'),[run('tags[0]'),'#Work/Sub']),2);assert.equal(evaluator.evaluateSummary(parse('values.unique().length'),[run('link(address,"A")'),run('link(address,"B")')]),2);
});
test('All layouts retain exact external labels and URI data with safe navigation targets',()=>{
 for(const type of ['table','list','cards']){const text=source({uri:'link(address,"Project docs")',empty:'link(address,"")'},{type,order:['formula.uri','formula.empty','note.tags']}),r=query(text);assert.deepEqual(r.errors,[]);assert.deepEqual(r.rows[0].cells[0],{text:'Project docs',link:uri,external:true});assert.deepEqual(r.rows[0].cells[1],{text:'',link:uri,external:true});assert.equal(r.rows[0].cells[2].text,'#Work/Sub, #Other');}
});
test('Display CSV export preserves an explicit empty URL label instead of substituting its target',()=>{
 const text=source({empty:'link(address,"")'},{order:['formula.empty']}),r=query(text,undefined,{export:true}),table=api.baseExportTable(r);assert.equal(table.rows[0][0].text,'');assert.equal(api.serializeBaseExport(table,'csv').text,'empty\n');
});
test('Loose automatic groups coalesce URL/String and Tag/String while strict summaries retain both inputs',()=>{
 for(const kind of ['url','tag']){const formulas={pick:kind==='url'?'if(flag,address,address.toString())':'if(flag,tags[0],tags[0].toString())'},text=source(formulas,{order:['file.name','formula.pick'],groupBy:{property:'formula.pick',direction:'ASC'},summaries:{'formula.pick':'Unique'}}),files=[file('A.md',{...props(),flag:true}),file('B.md',{...props(),flag:false})],r=query(text,files);assert.deepEqual(r.errors,[]);assert.equal(r.groups.length,1);assert.equal(r.groups[0].count,2);assert.equal(r.summaries[1].text,'2');assert.ok(r.groups[0].identity.startsWith('g1:["'+kind+'"'));}
});
test('URL/tag fold identities round-trip without conflating raw string identities',()=>{
 const {run}=evaluation(),url=api.baseGroupIdentity(run('address')),tag=api.baseGroupIdentity(run('tags[0]'));assert.notEqual(url,api.baseGroupIdentity(uri));assert.notEqual(tag,api.baseGroupIdentity('#Work/Sub'));const state={version:1,contexts:[{file:'Rules.base',view:'Main',property:'formula.pick',values:[url,tag]}]};assert.deepEqual(api.readBaseGroupFoldState(state),state);
});
test('Manual rich group authoring refuses explicitly instead of coercing URLs and tags to literals',()=>{
 for(const expression of ['address','tags[0]']){const text=source({pick:expression},{order:['formula.pick'],groupBy:{property:'formula.pick',direction:'ASC'}});assert.throws(()=>query(text.replace('groupBy:','groupOrder: []\n    groupBy:')),/groupOrder/);assert.throws(()=>api.baseGroupOrderCandidates(text,'Main',[file('A.md',props())],file('Context.md',props())),/Date and link groups/);}
});
test('Card covers retain existing path/network limits and accept genuine tag color text',()=>{
 const {run}=evaluation({tags:['A0b1C2'],address:uri});assert.deepEqual(api.baseCardCover(run('tags[0]')),{kind:'color',color:'#A0b1C2'});assert.equal(api.baseCardCover(run('address')).kind,'error');
});
test('Exact inferred defaults serialize URL/Tag values as their native strings without invoking the vault link resolver',()=>{
 const context=file('Rows/Context.md',props()),model=new BaseDocument(source({}, {order:['file.name','note.address','note.label','note.tags']},'address == this.address && label == this.tags[0] && tags == this.tags')),defaults=infer(model,'Main',name=>name==='tags'?'tags':null,{context,files:[context],now:clock,types:[{name:'tags',type:'tags'}],linkText(){throw Error('URL/tag defaults must not resolve vault links')}}),plan=planBaseNote({properties:defaults.properties,body:'',lineEnding:'\r\n'},name=>name==='tags'?'tags':null,defaults.seed);assert.deepEqual(defaults.warnings,[]);assert.equal(plan.error,undefined);const data=parseDocument(plan.content.slice(5,plan.content.lastIndexOf('---'))).toJS();assert.deepEqual(data,{address:uri,label:'#Work/Sub',tags:['#Work/Sub','#Other']});assert.deepEqual(defaults.dependencies,[context.path]);assert.deepEqual(context.properties,props());
});
test('Special strings retain safe-size/list/query bounds and never mutate frozen saved data',()=>{
 const properties=props();Object.freeze(properties.tags);Object.freeze(properties);assert.equal(evaluation(properties).run('tags[0].matches("Work")'),true);assert.throws(()=>evaluation({tags:Array(1025).fill('Work')}).run('tags'),/lists/);assert.throws(()=>evaluation({address:'https://example.invalid/'+ 'x'.repeat(65536)}).run('address'),/65,536/);assert.throws(()=>evaluation().run('tags[0].repeat(65536)'),/65,536/);
});
test('A 10,000-note URL/tag query groups distinct URL values within the existing shared work budget',()=>{
 const files=Array.from({length:10000},(_,i)=>file('Rows/'+i+'.md',{address:'https://example.invalid/'+i,tags:['Work/Sub']},['#Work/Sub'])),text=source({}, {order:['file.name','note.address'],groupBy:{property:'note.address',direction:'ASC'}},'tags.contains("WORK") && address.isType("URL")'),r=query(text,files);assert.deepEqual(r.errors,[]);assert.equal(r.total,10000);assert.equal(r.groups.length,10000);assert.equal(r.rows.length,100);assert.equal(r.pages,100);assert.equal(r.rows[0].cells[1].link,'https://example.invalid/0');assert.deepEqual(files[0].properties,{address:'https://example.invalid/0',tags:['Work/Sub']});
});
