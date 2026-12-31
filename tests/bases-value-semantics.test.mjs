import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';

const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});
const directory=await mkdtemp(join(root,'.runtime','bases-values-tests-')),output=join(directory,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-expression";export {BaseDocument,queryBase} from "./client/bases-model";export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {planBaseNote,BaseNoteCreationReview} from "./client/bases-note-creation";export {BaseNoteInferenceBinding} from "./client/bases-note-inference-binding";export {Events} from "./client/events";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const {BaseEvaluator,parseBaseExpression:parse,baseEqual,baseLooseEqual,baseTruthy,baseValueString,BaseDocument,queryBase,inferBaseNoteDefaults:infer,planBaseNote,BaseNoteCreationReview:Review,BaseNoteInferenceBinding:Binding,Events}=await import(pathToFileURL(output).href);
after(async()=>{assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/bases-values-tests-[^/]+$/);await rm(directory,{recursive:true});});
const now=new Date(2026,11,29,12,30,0).getTime();
const file=(path,properties={},types={})=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.md$/i,''),extension:path.split('.').at(-1),properties,types,tags:[],links:[],stat:{ctime:1,mtime:2,size:3}});
function evaluation(properties={},files=[],budget={remaining:100000}){const current=file('Rows/Current.md',properties),catalog=new Map([...files,current].map(f=>[f.path,f]));const evaluator=new BaseEvaluator(current,current,new Map(),catalog,budget,now);return{evaluator,run:expression=>evaluator.evaluate(parse(expression)),current};}
const config=(filter=null,view={})=>stringify({filters:filter,views:[{type:'table',name:'Table',order:['file.name','note.value'],...view}]});
const query=(text,files)=>queryBase({text,files,context:file('Catalog.base'),view:'Table',search:'',page:0,now});
function inferred(filter,context=file('Context.md'),files=[context]){const model=new BaseDocument(config(filter)),defaults=infer(model,'Table',()=>null,{context,files,now,types:[]}),plan=planBaseNote({properties:defaults.properties,body:'',lineEnding:'\r\n'},()=>null,defaults.seed);return{defaults,plan,value:plan.content?parseDocument(plan.content.slice(5,plan.content.lastIndexOf('---'))).toJS():{}};}

for(const [value,truth]of [[null,false],[false,false],[0,false],['',false],[[],false],[{},false],[[null],true],[{x:null},true],['0',true]])test('Query filters use native truthiness for '+JSON.stringify(value),()=>{
 const result=query(config('value'),[file('Candidate.md',{value})]);assert.deepEqual(result.errors,[]);assert.equal(result.matched,Number(truth));assert.equal(baseTruthy(value),truth);
});
test('Boolean operators return booleans and retain short-circuit evaluation for all false-like value families',()=>{
 const {run}=evaluation({empty:[],object:{}});
 for(const expression of ['empty && (1 / 0)','object && (1 / 0)','false && (1 / 0)'])assert.equal(run(expression),false,expression);
 for(const expression of ['[0] || (1 / 0)','"yes" || (1 / 0)','true || (1 / 0)'])assert.equal(run(expression),true,expression);
 assert.equal(run('[] || "fallback"'),true);assert.equal(run('1 && "kept"'),true);assert.equal(run('null || false'),false);assert.equal(run('!null'),null);assert.equal(run('![]'),true);
});
test('Global and receiver conditionals select lazily with list/object truth rather than JavaScript container truthiness',()=>{
 const {run}=evaluation({empty:{},full:{x:1}});
 assert.equal(run('if([], 1 / 0, "empty")'),'empty');assert.equal(run('empty.if(1 / 0,"object empty")'),'object empty');assert.equal(run('full.if("present",1 / 0)'),'present');assert.equal(run('[].if("unused")'),null);
});
test('List filter uses native truthiness at each actual value and unwinds lexical bindings after failure',()=>{
 const {run}=evaluation({items:[[],[1],0,1,'',{},false,{x:null}]});
 assert.deepEqual(run('items.filter(value)'),[[1],1,{x:null}]);assert.deepEqual(run('items.map(value.isTruthy())'),[false,true,false,true,false,false,false,true]);
 assert.throws(()=>run('[1].map(1 / 0)'),/finite/);assert.equal(run('index'),null);
});
test('Scalar coercion and recursive singleton-list comparison apply in equality and containment, with null kept distinct',()=>{
 const {run}=evaluation();for(const expression of ['false == 0','0 == ""','1 == "1"','[[1]] == true','["1"].contains(1)','[[1]].contains(true)'])assert.equal(run(expression),true,expression);
 for(const expression of ['null == false','[] == false','[1,2] == 1','[null] == false'])assert.equal(run(expression),false,expression);
 assert.equal(run('[null] == null'),true);assert.equal(run('1 != "1"'),false);assert.equal(baseLooseEqual([1],true),true);
});
test('Map equality is structural and key-order independent while its nested property values remain strict',()=>{
 const {run}=evaluation({left:{x:1,y:[false,{z:null}]},same:{y:[false,{z:null}],x:1},different:{x:'1',y:[false,{z:null}]},caseKey:{X:1,y:[false,{z:null}]}});
 assert.equal(run('left == same'),true);assert.equal(run('left == different'),false);assert.equal(run('left == caseKey'),false);assert.equal(baseEqual({x:[1]},{x:[1]}),true);assert.equal(baseEqual({x:1},{x:'1'}),false);
});
test('Strict unique retains native numeric-key bucket order and map string buckets without using loose comparison',()=>{
 const {run}=evaluation({items:[1,'1',1,true,[1],{x:1},{x:1}],maps:[{x:1,y:2},{y:2,x:1},{x:1,y:2}]});
 assert.deepEqual(run('[2,1,2].unique()'),[1,2]);assert.deepEqual(run('items.unique()'),[1,'1',[1],true,{x:1}]);assert.deepEqual(run('maps.unique()'),[{x:1,y:2},{y:2,x:1}]);
 assert.deepEqual(run('["__proto__","__proto__","constructor"].unique()'),['__proto__','constructor'],'dictionary-shaped strings must never drop user data');
});
test('Explicit value strings retain null, lists, maps, file paths and wiki link aliases independently of cell labels',()=>{
 const {run}=evaluation({object:{x:1,empty:null}});
 assert.equal(run('null.toString()'),'null');assert.equal(run('[1,null,false].toString()'),'1, null, false');assert.equal(run('object.toString()'),'{"x":"1","empty":"null"}');assert.equal(run('[1,null].join("|")'),'1|null');
 assert.equal(run('file.toString()'),'Rows/Current.md');assert.equal(run('file.asLink("Open").toString()'),'[[Rows/Current.md|Open]]');assert.equal(run('link("Target", "").toString()'),'[[Target|]]');assert.equal(baseValueString([0,false]),'0, false');
});
test('Property access prefers exact keys, then case-insensitive keys, across note/context/maps and built-in lengths',()=>{
 const {run}=evaluation({Status:'first',status:'exact',Nested:{Value:3},items:['x']});
 assert.equal(run('status'),'exact');assert.equal(run('STATUS'),'first');assert.equal(run('this.Status'),'first');assert.equal(run('note.NESTED.value'),3);assert.equal(run('items.LeNgTh'),1);assert.equal(run('"text".LENGTH'),4);assert.equal(run('file.PATH'),'Rows/Current.md');assert.throws(()=>run('file.unknown'),/Unknown file property/);
});
test('Metadata maps resembling internal tags remain data for comparisons, methods and source review',()=>{
 const data={kind:'base-date',milliseconds:123},{run}=evaluation({data,copy:{kind:'base-date',milliseconds:123}});
 assert.equal(run('data == copy'),true);assert.equal(run('data.isType("Object")'),true);assert.equal(run('data.toString()'),'{"kind":"base-date","milliseconds":"123"}');
 const f=inferred('result == this.data',file('Context.md',{data}));assert.deepEqual(f.value.result,data);
});
test('Value type tests include native Any inheritance, case-insensitive names and link-as-String inheritance',()=>{
 const {run}=evaluation({object:{}});
 for(const expression of ['[].isType("Any")','null.isType("NULL")','object.isType("Object")','link("Other").isType("String")','file.isType("File")','date("2026-12-29").isType("DATE")'])assert.equal(run(expression),true,expression);
 assert.equal(run('[].isType("object")'),false);assert.equal(run('date("2026-12-29").isType("object")'),false);
});
test('Null methods propagate rather than inventing prototype values while real invalid receiver methods remain errors',()=>{
 const {run}=evaluation();assert.equal(run('missing.floor()'),null);assert.equal(run('missing.unsupported()'),null);assert.equal(run('missing.isEmpty()'),true);assert.equal(run('missing.isTruthy()'),false);assert.throws(()=>run('false.isEmpty()'),/Unsupported/);assert.throws(()=>run('file.unsupported()'),/Unsupported/);
});
test('Date equality distinguishes strict precision and uses same-day loose matching against dates or date text',()=>{
 const {run}=evaluation(),day=run('date("2026-12-29")'),time=run('date("2026-12-29T12:00:00")');
 assert.equal(baseEqual(day,time),false);assert.equal(baseLooseEqual(day,time),true);assert.equal(run('date("2026-12-29") == "2026-12-29T13:00:00"'),true);assert.equal(run('date("2026-12-29T12:00:00") == date("2026-12-29T13:00:00")'),false);assert.equal(run('date("2026-12-29").TIMESTAMP'),new Date(2026,11,29).getTime());
});
test('Ordering follows native string conversion and directional date/text conversion without spurious query errors',()=>{
 const {run}=evaluation({object:{a:1}});
 assert.equal(run('false < true'),true);assert.equal(run('false <= 0'),false);assert.equal(run('[1,2] < [2]'),true);assert.equal(run('object < "z"'),false);assert.equal(run('date("2026-12-30") > "2026-12-29"'),true);assert.equal(run('"2026-12-30" > date("2026-12-29")'),false);assert.equal(run('null < false'),null);
});
test('Link equality resolves canonical query targets, preserves explicit aliases for strict equality and binds file values',()=>{
 const target=file('Folder/Target.md'),{run}=evaluation({},[target]);
 assert.equal(run('link("Target") == link("Folder/Target.md")'),true);assert.equal(run('link("Target") == "[[Folder/Target.md|Alias]]"'),true);assert.equal(run('file == link("Rows/Current.md")'),true);assert.equal(run('file == "Rows/Current.md"'),true);
 assert.equal(baseEqual(run('link("Target")'),run('link("Target", "Target")')),false);assert.equal(baseLooseEqual(run('link("Missing")'),run('link("Missing", "Alias")')),true);
 const left=run('link("Target", "A")'),right=run('link("Target", "B")'),one=file('One/Target.md'),two=file('Two/Target.md');
 assert.equal(baseLooseEqual(left,right,{resolve:value=>value===left?one:two}),false);assert.equal(baseLooseEqual(left,right,{resolve:()=>one}),true);assert.equal(baseLooseEqual(left,right,{resolve:()=>null}),true);
});
test('Ambiguous link catalog matches do not choose an arbitrary target and compared resolved paths become inference dependencies',()=>{
 const a=file('One/Target.md'),b=file('Two/Target.md'),{run}=evaluation({},[a,b]);assert.equal(run('link("Target") == link("One/Target.md")'),false);
 const target=file('Folder/Target.md'),ctx=file('Context.md'),f=inferred('same == (link("Target") == link("Folder/Target.md"))',ctx,[ctx,target]);assert.equal(f.value.same,true);assert.deepEqual(f.defaults.dependencies,['Folder/Target.md']);
});
test('Automatic grouping uses first matching native loose equivalence, retaining genuine collisions and nontransitive cases',()=>{
 const values=[false,0,'','0','false'],files=values.map((value,i)=>file('N'+i+'.md',{value})),result=query(config(null,{groupBy:{property:'note.value',direction:'ASC'}}),files);
 assert.equal(result.groups.length,2);const falseGroup=result.groups.find(g=>g.identity==='g1:["boolean",false]');assert.equal(falseGroup.count,4);assert.notEqual(result.groups[0].identity,result.groups[1].identity);
 const second=query(config(null,{groupBy:{property:'note.value',direction:'ASC'}}),['','0',0].map((value,i)=>file('S'+i+'.md',{value})));assert.deepEqual(second.groups.map(g=>g.count),[2,1]);
});
test('Distinct native groups with collator-equivalent labels remain contiguous under row sorting and paging',()=>{
 const files=Array.from({length:130},(_,i)=>file('N'+String(i).padStart(3,'0')+'.md',{value:i%2?'1':'01',rank:130-i}));
 const text=config(null,{groupBy:{property:'note.value',direction:'ASC'},sort:[{property:'note.rank',direction:'ASC'}]});
 const first=query(text,files),last=queryBase({text,files,context:files[0],view:'Table',search:'',page:1,now});assert.equal(first.groups.length,2);assert.equal(new Set(first.rows.slice(0,65).map(r=>r.groupKey)).size,1);assert.equal(last.rows.length,30);assert.ok(last.rows.every(r=>r.group==='1'));assert.equal(last.groups.find(g=>g.label==='1').count,65);
});
test('Ordinary large scalar grouping keeps bounded indexed discovery rather than scanning every existing group',()=>{
 const files=Array.from({length:3000},(_,i)=>file('N'+i+'.md',{value:'status '+i})),result=query(config(null,{groupBy:{property:'note.value',direction:'ASC'}}),files);assert.equal(result.matched,3000);assert.equal(result.groups.length,3000);assert.deepEqual(result.errors,[]);
});
test('Manual typed groupOrder remains exact and does not inherit automatic coercion',()=>{
 const result=query(config(null,{groupBy:{property:'note.value',direction:'ASC'},groupOrder:[false,0,'0']}),[file('A.md',{value:false}),file('B.md',{value:0}),file('C.md',{value:'0'}),file('D.md',{value:''})]);assert.equal(result.matched,3);assert.deepEqual(result.groups.map(g=>g.identity),['g1:["boolean",false]','g1:["number",0]','g1:["string","0"]']);
});
test('Inferred formulas use native conditional and coercion rules while preserving rich and signed-zero defaults',()=>{
 const rich={items:[null,-0,false],map:{keep:true}},ctx=file('Context.md',{flags:[],rich}),before=structuredClone(ctx.properties);
 const f=inferred('state == if(this.flags, "present", "empty") && equivalent == ("1" == 1) && data == this.rich',ctx);assert.equal(f.value.state,'empty');assert.equal(f.value.equivalent,true);assert.deepEqual(f.value.data,rich);assert.ok(Object.is(f.value.data.items[1],-0));assert.deepEqual(ctx.properties,before);assert.ok(f.plan.content.includes('\r\n'));assert.ok(f.defaults.dependencies.includes('Context.md'));
});
test('Recursive comparison, rendering and actual evaluator work are bounded without weakening the type guards',()=>{
 let left={},right={};for(let i=0;i<40;i++){left={child:left};right={child:right};}assert.throws(()=>baseEqual(left,right),/deeply|budget/);assert.throws(()=>baseValueString(left),/deeply|budget/);
 const a={};a.self=a;const b={};b.self=b;assert.throws(()=>baseLooseEqual(a,b),/deeply|budget/);
 const {run}=evaluation({items:Array.from({length:30},(_,i)=>({x:[i]}))},[],{remaining:20});assert.throws(()=>run('items.contains(29)'),/budget/);
 for(const expression of ['Constructor','note["ConSTRuctor"]','note.nested.__proto__'])assert.throws(()=>evaluation({nested:{}}).run(expression),/unavailable/);
});
test('Saved compared-link inputs remain physically witnessed through guarded new-note creation',async()=>{
 const events=new Events(),workspace=new Events(),base={path:'Catalog.base',extension:'base'},target={path:'Folder/Target.md',extension:'md'},files=new Map([[base.path,base],[target.path,target]]),documents=new Map([[target.path,{file:{path:target.path},content:'# Target\n',hasBom:false,version:'target-v1'}]]);
 Object.assign(workspace,{sessions:new Map(),isChangingFiles:false,async withFileMutation(action){this.isChangingFiles=true;try{return await action()}finally{this.isChangingFiles=false}}});
 const source={file:{path:base.path},content:config(),hasBom:false,version:'base-v1'},writes=[];
 const vault=Object.assign(events,{rootPath:'A',adapter:{async exists(path){return files.has(path)}},readOnly:false,assertWritable(){},getConfig:()=>'',getFileByPath:path=>files.get(path)??null,getAbstractFileByPath:path=>files.get(path)??null,getAllLoadedFiles:()=>[...files.values()],getFolderByPath:path=>path==='Rows'?{path}:null,async readDocument(path){return structuredClone(path===base.path?source:documents.get(path))},async create(path,content,ack){writes.push({path,content});const file={path,extension:'md'};ack({file:{path},content,hasBom:false,version:'new-v1'});return file}});
 const app={vault,workspace,changingVault:false,metadataTypeManager:{getAssignedWidget:()=>null},fileManager:{getNewNotePath:name=>name+'.md'}},f=inferred('same == (link("Target") == link("Folder/Target.md"))',file('Context.md'),[file(target.path)]);
 const proof=await Binding.load(app,f.defaults.seed,f.defaults.dependencies,[{path:target.path,file:target,document:documents.get(target.path)}],()=>true),review=new Review(app,base,'Rows/Created',{properties:proof.seed.properties,body:'',lineEnding:'\r\n'},{current:()=>true,savedSource:()=>source,refresh(){}},proof);
 documents.set(target.path,{...documents.get(target.path),version:'target-v2'});await assert.rejects(review.create(),/physical saved context or link input changed/);assert.equal(writes.length,0);proof.close();
});
test('Recognized summaries without a compatible non-null value are native No value without disabling mixed groups',()=>{
 for(const values of [[],[null,null],['text']])for(const name of ['Sum','Unchecked']){
  const result=query(config(null,{summaries:{'note.value':name}}),values.map((value,i)=>file('N'+i+'.md',{value})));assert.equal(result.summaries[1].text,'No value');assert.deepEqual(result.errors,[]);
 }
 const result=query(config(null,{groupBy:{property:'note.value',direction:'ASC'},summaries:{'note.value':'Unchecked'}}),[false,0,'0','false',null].map((value,i)=>file('N'+i+'.md',{value})));
 assert.deepEqual(result.errors,[]);assert.equal(result.summaries[1].text,'3');assert.equal(result.groups.filter(g=>g.summaries[1].text==='No value').length,2);
 const broken=query('formulas: {broken: "1 / 0"}\nviews: [{type: table, name: Table, order: [formula.broken], summaries: {formula.broken: Empty}}]\n',[file('Broken.md')]);assert.equal(broken.summaries[0].text,'#ERROR');assert.ok(broken.errors.some(e=>e.includes('could not be evaluated')));
});
test('Direct rich-context copying retains its existing source-review depth independently of comparison recursion',()=>{
 let payload={keep:true};for(let i=0;i<40;i++)payload={child:payload};
 const f=inferred('payload == this.payload',file('Context.md',{payload}));assert.deepEqual(f.value.payload,payload);assert.deepEqual(f.defaults.warnings,[]);assert.ok(f.plan.content.includes('"keep": true'));
 assert.throws(()=>baseEqual(payload,structuredClone(payload)),/deeply|budget/,'copying does not remove the independent comparison limit');
});
