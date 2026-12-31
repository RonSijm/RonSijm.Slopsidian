import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});
const dir=await mkdtemp(join(root,'.runtime','bases-metadata-tests-')),output=join(dir,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-expression";export {BaseDocument,queryBase} from "./client/bases-model";export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {planBaseNote} from "./client/bases-note-creation";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const api=await import(pathToFileURL(output).href),{BaseEvaluator,parseBaseExpression:parse,baseValueString,baseDisplay,isBaseDate,isBaseLink,BaseDocument,queryBase,inferBaseNoteDefaults:infer,planBaseNote}=api;
after(async()=>{assert.match(relative(root,dir).replaceAll('\\','/'),/^\.runtime\/bases-metadata-tests-[^/]+$/);await rm(dir,{recursive:true});});
const clock=Date.parse('2026-12-29T12:00:00Z'),file=(path,properties)=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).slice(0,-3),extension:'md',properties,types:{},tags:[],links:[],stat:{ctime:1,mtime:2,size:3}});
const props=()=>({items:[{label:'z'},{label:'a'}]}),order='items.sort().map(value.label).join("|")';
function evaluation(properties=props(),{context=properties,formulas={},budget={remaining:100000}}={}){const current=file('Rows/Current.md',properties),local=file('Rows/Context.md',context),evaluator=new BaseEvaluator(current,local,new Map(Object.entries(formulas).map(([k,v])=>[k,parse(v)])),new Map([[current.path,current],[local.path,local]]),budget,clock);return{current,local,evaluator,run:text=>evaluator.evaluate(parse(text))};}

test('Unread metadata sorting differs from materialized values without changing saved data',()=>{
 for(const [expression,expected]of [[order,'z|a'],['items.map(value).sort().map(value.label).join("|")','a|z'],['items.slice(0).sort().map(value.label).join("|")','z|a']]){const properties=props(),saved=structuredClone(properties);assert.equal(evaluation(properties).run(expression),expected);assert.deepEqual(properties,saved);}
});
test('Index reads are cached per slot and ordinary derived copies do not read their source',()=>{
 for(const [before,expected]of [['items[0]','a|z'],['items[-1]','z|a'],['items.slice(0)','z|a'],['items.reverse()','z|a'],['items.sort()','z|a'],['items.flat()','z|a']]){const {run}=evaluation();run(before);assert.equal(run(order),expected,before);}
});
test('Map, filter, reduce, unique and join materialize the entries they visit',()=>{
 for(const before of ['items.map(value)','items.filter(false)','items.reduce(acc,0)','items.unique()','items.join("|")','items.toString()','items.contains(items[1])']){const {run}=evaluation();run(before);assert.equal(run(order),'a|z',before);}
});
test('A cached slice owns independent unread slots while cached identity shares the original list',()=>{
 const {run}=evaluation(props(),{formulas:{snapshot:'items.slice(0)',identity:'items'}});run('formula.snapshot');run('formula.identity');run('items[0]');assert.equal(run('formula.snapshot.sort().map(value.label).join("|")'),'z|a');assert.equal(run('formula.identity.sort().map(value.label).join("|")'),'a|z');
});
test('Copies made after a read preserve the already materialized entry',()=>{
 for(const expression of ['items.slice(0)','items.reverse().reverse()','items + []','[items].flat()']){const {run}=evaluation(props(),{formulas:{copy:expression}});run('items[0]');run('formula.copy');assert.equal(run('formula.copy.sort().map(value.label).join("|")'),'a|z',expression);}
});
test('Raw aliases wrap independently and repeated access returns the same private cached value',()=>{
 const shared={label:'z'},properties={items:[shared,shared],other:shared},{run}=evaluation(properties),first=run('items[0]');assert.equal(run('items[0]'),first);assert.notEqual(run('items[1]'),first);assert.notEqual(run('other'),first);assert.equal(properties.items[0],properties.items[1]);assert.equal(properties.other,shared);
});
test('Identity and raw alias equality do not force unread slots',()=>{
 for(const expression of ['items == items','items == alias']){const shared={label:'z'},{run}=evaluation({items:[shared,{label:'a'}],alias:[shared,{label:'a'}]});assert.equal(run(expression),true);assert.equal(run(order),'z|a');}
});
test('Object values retain raw versus read entries and object filter returns evaluated values',()=>{
 const properties={data:{first:{label:'z'},second:{label:'a'}},value:9};
 for(const [expression,expected]of [['data.values().sort()','z|a'],['data.MAP(value).sort()','z|a'],['data.map(value).sort()','a|z'],['data.filter(true).values().sort()','a|z']])assert.equal(evaluation(structuredClone(properties)).run(expression+'.map(value.label).join("|")'),expected);
 const {run}=evaluation(properties);run('data.first');assert.equal(run('data.values().sort().map(value.label).join("|")'),'a|z');
});
test('Recursive flat preserves unread and boxed nested entry state',()=>{
 const properties={items:[[{label:'z'}],[{label:'a'}]]};
 for(const [expression,expected]of [['items.flat().sort()','z|a'],['items.map(value).flat().sort()','z|a'],['items.map(value.map(value)).flat().sort()','a|z']])assert.equal(evaluation(structuredClone(properties)).run(expression+'.map(value.label).join("|")'),expected);
});
test('Frontmatter date and link conversion is lazy and lost on a raw slice, matching the original factory',()=>{
 const properties={items:['2026-12-29','[[Rows/Context|Alias]]']};
 let e=evaluation(structuredClone(properties));assert.deepEqual(e.run('items.map(value.isType("Date"))'),[true,false]);
 e=evaluation(structuredClone(properties));assert.deepEqual(e.run('items.slice(0).map(value.isType("Date"))'),[false,false]);
 e=evaluation(structuredClone(properties));assert.equal(isBaseDate(e.run('items[0]')),true);assert.equal(isBaseLink(e.run('items[1]')),true);assert.deepEqual(e.run('items.slice(0).map(value.isType("Date"))'),[true,false]);assert.equal(baseValueString(e.run('items[1]')),'[[Rows/Context|Alias]]');
});
test('Nested date/link reads preserve genuine types through filtered maps and cached wrappers',()=>{
 const {run}=evaluation({data:{date:'2026-12-29',link:'[[Rows/Context]]',kind:'base-date'}});const filtered=run('data.filter(true)');assert.equal(isBaseDate(filtered.date),true);assert.equal(isBaseLink(filtered.link),true);assert.equal(api.localBaseValueKind(filtered.date),'date');assert.equal(api.localBaseValueKind(filtered.link),'link');assert.equal(isBaseDate(filtered),false);
});
test('A query shares its local context cache across row evaluators while keeping row and new-query caches separate',()=>{
 const context=file('Rows/Context.md',props()),row=file('Rows/Current.md',props()),files=new Map([[row.path,row],[context.path,context]]),budget={remaining:100000},make=b=>new BaseEvaluator(row,context,new Map(),files,b,clock),first=make(budget);first.evaluate(parse('this.items.map(value)'));const next=make(budget);assert.equal(next.evaluate(parse('this.items.sort().map(value.label).join("|")')),'a|z');assert.equal(next.evaluate(parse(order)),'z|a');assert.equal(make({remaining:100000}).evaluate(parse('this.items.sort().map(value.label).join("|")')),'z|a');
 const same=new BaseEvaluator(context,context,new Map(),files,{remaining:100000},clock);same.evaluate(parse('items.map(value)'));assert.equal(same.evaluate(parse('this.items.sort().map(value.label).join("|")')),'z|a');
});
test('Custom summaries retain the actual row collection wrapper and its current cached entries',()=>{
 for(const [before,expected]of [[null,'z|a'],['items.map(value)','a|z']]){const {run,evaluator}=evaluation();if(before)run(before);const value=run('items');assert.equal(evaluator.evaluateSummary(parse('values[0].sort().map(value.label).join("|")'),[value]),expected);}
});
test('Query filters, ordered formula columns, rendered values and custom summaries use the same materialization state',()=>{
 const current=file('Rows/Current.md',props()),text=stringify({filters:'formula.raw == "z|a"',formulas:{raw:order,typed:'items.map(value).sort().map(value.label).join("|")',again:order},summaries:{count:'values.length'},views:[{type:'table',name:'Main',order:['file.name','formula.raw','formula.typed','formula.again'],summaries:{'formula.raw':'count'}}]}),r=queryBase({text,files:[current],context:current,view:'Main',search:'',page:0,now:clock});assert.deepEqual(r.errors,[]);assert.deepEqual(r.rows[0].cells.map(x=>x.text),['Current','z|a','a|z','a|z']);assert.equal(r.summaries[1].text,'1');assert.deepEqual(current.properties,props());
});
test('Inferred exact defaults use lazy context values and keep original source data intact',()=>{
 const context=file('Rows/Context.md',props()),saved=structuredClone(context.properties),model=new BaseDocument(stringify({filters:'order == this.items.slice(0).sort().map(value.label).join("|")',views:[{type:'table',name:'Main',order:['file.name','note.order']}]})),defaults=infer(model,'Main',()=>null,{context,files:[context],now:clock,types:[]}),plan=planBaseNote({properties:defaults.properties,body:'',lineEnding:'\r\n'},()=>null,defaults.seed);assert.deepEqual(defaults.warnings,[]);assert.equal(plan.error,undefined);assert.equal(parseDocument(plan.content.slice(5,plan.content.lastIndexOf('---'))).toJS().order,'z|a');assert.deepEqual(context.properties,saved);assert.ok(defaults.dependencies.includes(context.path));
});
test('Frozen saved collections remain unchanged when cache entries are written in private snapshots',()=>{
 const properties=props();properties.items.forEach(Object.freeze);Object.freeze(properties.items);Object.freeze(properties);const {run}=evaluation(properties);assert.equal(run('items.map(value).sort().map(value.label).join("|")'),'a|z');assert.equal(properties.items[0].label,'z');
});
test('Metadata accessors and conversion hooks are never invoked by reads or sorting',()=>{
 let calls=0;const getter={};Object.defineProperty(getter,'label',{enumerable:true,get(){calls++;return'z'}});assert.throws(()=>evaluation({items:[getter,{}]}).run(order),/Accessor/);
 const hooks={label:'z',[Symbol.toPrimitive](){calls++;return'z'}};assert.throws(()=>evaluation({items:[hooks,{}]}).run('items.sort()'),/raw metadata/);assert.equal(calls,0);
 const {run}=evaluation({items:[{toString:'data',label:'z'},{toString:'data',label:'a'}]});assert.throws(()=>run('items.sort()'),/raw metadata/);assert.equal(run('items.map(value).sort().map(value.label).join("|")'),'a|z');
});
test('Internal-looking metadata stays data and JavaScript prototype/call escapes remain unavailable',()=>{
 const {run}=evaluation({items:[{kind:'base-date',milliseconds:0},{kind:'base-link',path:'x'}]});assert.deepEqual(run('items.map(value.isType("Object"))'),[true,true]);for(const expression of ['items.constructor','items[0].__proto__','items["sort"]()'])assert.throws(()=>run(expression),undefined,expression);assert.equal(run('items[0].toString.call(null)'),null);
});
test('Lazy traversal, sorting and flattening retain work, list, cycle and safe-number bounds',()=>{
 assert.throws(()=>evaluation({items:Array.from({length:1025},()=>({label:'x'}))}).run('items.sort()'),/lists/);assert.throws(()=>evaluation(props(),{budget:{remaining:2}}).run(order),/budget/);
 const cyclic=[];cyclic.push(cyclic);assert.throws(()=>evaluation({items:cyclic}).run('items.flat()'),/cycle|depth/);assert.throws(()=>evaluation({items:[Number.MAX_SAFE_INTEGER+1]}).run('items[0]'),/safely representable/);
});
test('Public value-string and display traversal read cached collections without mutating saved JSON',()=>{
 const properties=props(),{run}=evaluation(properties),items=run('items');assert.equal(baseDisplay(items),'Structured value, Structured value');assert.equal(run(order),'a|z');assert.equal(baseValueString(items),'{"label":"z"}, {"label":"a"}');assert.deepEqual(properties,props());
});
