import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {build} from 'esbuild';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join,relative} from 'node:path';
import {parseDocument,stringify} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});
const directory=await mkdtemp(join(root,'.runtime','bases-inferred-defaults-tests-')),output=join(directory,'feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-note-defaults";export * from "./client/bases-note-inference-binding";export {BaseDocument,queryBase} from "./client/bases-model";export {BaseNoteCreationReview,planBaseNote} from "./client/bases-note-creation";export {BaseEvaluator,parseBaseExpression,baseDateText,baseLinkDisplay} from "./client/bases-expression";export {Events} from "./client/events";',resolveDir:root},outfile:output,bundle:true,packages:'external',platform:'node',format:'esm',logLevel:'silent'});
const {inferBaseNoteDefaults:infer,BaseNoteInferenceBinding:Binding,BaseDocument,queryBase,BaseNoteCreationReview:Review,planBaseNote,BaseEvaluator,parseBaseExpression:parse,baseDateText,baseLinkDisplay,Events}=await import(pathToFileURL(output).href);
after(async()=>{assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/bases-inferred-defaults-tests-[^/]+$/);await rm(directory,{recursive:true});});
const assigned=()=>null,now=new Date(2026,11,29,12,34,56).getTime();
const file=(path,properties={},types={})=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.md$/i,''),extension:path.split('.').at(-1),properties,types,tags:[],links:[],stat:{ctime:1,mtime:2,size:3}});
const context=file('Context.md',{status:'from-context',amount:3,rich:{map:{keep:true},items:[1,null,-0,false]},kinded:{kind:'ordinary-data',keep:true}});
function prepare(filters,{viewFilters=null,order=['file.name'],types={},formulas={},ctx=context,options={},withContext=true}={}){
 const model=new BaseDocument(stringify({filters,formulas,views:[{type:'table',name:'Active',filters:viewFilters,order},{type:'list',name:'Other',filters:'ghost == "no"',order:['note.inactive']}]}));
 const type=name=>types[name.toLowerCase()]??null;
 const defaults=infer(model,'Active',type,withContext?{context:ctx,files:[ctx],now,types:Object.entries(types).map(([name,type])=>({name,type})),...options}:undefined);
 const plan=planBaseNote({properties:defaults.properties,body:'',lineEnding:'\r\n'},type,defaults.seed);
 const yaml=plan.content.startsWith('---')?parseDocument(plan.content.slice(plan.content.indexOf('\n')+1,plan.content.lastIndexOf('---'))).toJS():{};
 return{model,defaults,plan,yaml,type};
}
test('Inclusive bounds, constant expressions and required active-view clauses supply native candidates that satisfy the real query',()=>{
 const f=prepare('amount >= 1 + 2 && title.startsWith("Pro")',{viewFilters:'amount <= 10 && enabled == false'});
 assert.deepEqual(f.yaml,{amount:10,title:'Pro',enabled:false});assert.deepEqual(f.defaults.warnings,[]);
 const note={...file('Created.md',f.yaml),tags:[]};assert.equal(queryBase({text:f.model.source,files:[note],context,view:'Active',search:'',page:0,now}).matched,1);
});
test('Actual list filters accept one list or variadic values, retaining empty/nested-list distinctions and a bounded query budget',()=>{
 const evaluator=new BaseEvaluator(context,context,new Map(),new Map(),{remaining:100000},now);
 for(const [expression,value]of [['["a", "b"].containsAll(["a", "b"])',true],['["a", "b"].containsAll("a", "b")',true],['["a", "b"].containsAny(["z", "b"])',true],['["a"].containsAny([])',false],['["a"].containsAll([])',true],['[[1], [2]].containsAll([[1], [2]])',true]])assert.equal(evaluator.evaluate(parse(expression)),value,expression);
 const limited=new BaseEvaluator(context,context,new Map(),new Map(),{remaining:10},now);assert.throws(()=>limited.evaluate(parse('[1, 2, 3].containsAll([1, 2, 3])')),/budget/);
});
test('Native text containment ignores case and rejects an empty contains needle while prefix/suffix tests retain case',()=>{
 const evaluator=new BaseEvaluator(context,context,new Map(),new Map(),{remaining:10000},now);
 for(const [expression,expected]of [['"Project λ".startsWith("PRO")',false],['"Project λ".endsWith("Λ")',false],['"Project λ".startsWith("Pro")',true],['"Project λ".endsWith("λ")',true],['"Project λ".contains("")',false],['"Project λ".contains("JECT")',true],['"Project λ".containsAny("absent", "JECT")',true],['"Project λ".containsAll("PRO", "Λ")',true],['"Project λ".containsAll("")',true],['"Project λ".containsAny("")',true]])assert.equal(evaluator.evaluate(parse(expression)),expected,expression);
 const f=prepare('title.startsWith("PRO")');assert.equal(f.yaml.title,'PRO');
});
test('Missing properties propagate native null through ordering, numeric arithmetic and negation instead of warning on ordinary mixed vaults',()=>{
 const evaluator=new BaseEvaluator(context,context,new Map(),new Map(),{remaining:100000},now);
 for(const expression of ['null < 3','null >= 3','3 <= null','3 > null','null >= null','null + 2','2 - null','null * 3','3 / null','null % 2','-null'])assert.equal(evaluator.evaluate(parse(expression)),null,expression);
 assert.equal(evaluator.evaluate(parse('"prefix" + null')),'prefix');assert.equal(evaluator.evaluate(parse('null + "suffix"')),'suffix');assert.equal(evaluator.evaluate(parse('!null')),null);
});
test('A real numeric base/view query skips notes lacking the property and keeps creation-ready results free of warnings',()=>{
 const model=new BaseDocument('filters: amount >= 3\nviews: [{type: table, name: Table, filters: amount <= 10}]\n');
 const result=queryBase({text:model.source,files:[file('Missing.md'),file('Null.md',{amount:null}),file('Included.md',{amount:7}),file('Outside.md',{amount:12})],context,view:'Table',search:'',page:0,now});
 assert.equal(result.matched,1);assert.deepEqual(result.errors,[]);
});
test('Each native positive text/list method contributes an exact candidate, including inferred list wrapping',()=>{
 for(const method of ['startsWith','endsWith','contains','containsAny','containsAll']){
  assert.deepEqual(prepare('subject.'+method+'("λ")').yaml,{subject:'λ'});
  assert.deepEqual(prepare('subject.'+method+'("λ")',{types:{subject:'multitext'}}).yaml,{subject:['λ']});
 }
});
test('Method arguments retain single lists or multiple values without flattening numeric, null or nested lists',()=>{
 for(const [expression,value]of [['x.containsAll([1, null, false])',[1,null,false]],['x.containsAny("a", "b")',['a','b']],['x.containsAll([[1], [2]])',[[1],[2]]]]){const f=prepare(expression);assert.deepEqual(f.yaml,{x:value});assert.deepEqual(f.defaults.seed.preserved,value.every(item=>typeof item==='string')?[]:['x']);}
});
test('Positive hasTag rules accumulate exact tags and hasProperty retains a removable explicit null',()=>{
 const f=prepare('file.hasTag("one") && file.hasTag("#two/child") && file.hasProperty("Display name")');
 assert.deepEqual(f.yaml,{tags:['one','#two/child'],'Display name':null});assert.ok(f.defaults.seed.names.includes('Display name'));assert.ok(f.defaults.seed.preserved.includes('Display name'));
});
test('Presence and nonempty hints do not erase already inferred exact false, zero or nonempty property values',()=>{
 const f=prepare('enabled == false && file.hasProperty("enabled") && amount == 0 && !amount.isEmpty() && !title.isEmpty()');
 assert.deepEqual(f.yaml,{enabled:false,amount:0,title:''});
});
test('Visible note columns add nulls without creating file/formula/inactive-view properties or replacing actual defaults',()=>{
 const f=prepare('amount == 0 && flag == false',{order:['file.name','note.amount','note.flag','note.empty','legacy.dot','formula.result'],formulas:{result:'1'}});
 assert.deepEqual(f.yaml,{amount:0,flag:false,empty:null,'legacy.dot':null});
});
test('OR, negated groups and strict comparisons do not donate values; explicit column null defaults remain separate',()=>{
 const f=prepare({and:[{or:['ghost == "a"','ghost == "b"']},{not:['negative == true']},'strict > 2','less < 3','different != "x"','ok == true']},{order:['file.name','note.empty']});
 assert.deepEqual(f.yaml,{ok:true,empty:null});assert.ok(f.defaults.warnings.length);
});

test('Native literal-index targets preserve exact numeric and boolean property names in reviewed defaults',()=>{
 for(const[key,name]of [['1','1'],['1.5','1.5'],['true','true'],['false','false'],['"1"','1'],['"Display name"','Display name']]){
  const f=prepare('note['+key+'] == "chosen λ"');assert.deepEqual(f.yaml,{[name]:'chosen λ'},key);assert.deepEqual(f.defaults.warnings,[],key);
 }
});

test('Literal-index targets keep the native single-list target wrapper and preserve values in the final plan',()=>{
 for(const[key,name]of [['1','1'],['false','false']]){const f=prepare('list(note['+key+']).contains("chosen")');assert.deepEqual(f.yaml,{[name]:'chosen'});}
 const f=prepare('list(list(note[true])) == [false, null, -0]');assert.deepEqual(f.yaml,{true:[false,null,-0]});assert.ok(Object.is(f.yaml.true[2],-0));
});

test('Computed names are reserved to note/file/formula, while dotted legacy note names remain exact',()=>{
 for(const filters of ['other["key"] == "bad"','other[1] == "bad"','note[null] == "bad"','note["a" + "b"] == "bad"','note.key.deep == "bad"']){const f=prepare(filters+' && kept == true');assert.deepEqual(f.yaml,{kept:true},filters);assert.ok(f.defaults.warnings.length,filters);}
 assert.deepEqual(prepare('other.key == "kept"').yaml,{'other.key':'kept'});
 assert.deepEqual(prepare('formula[1] == "ignored" && formula[false] == "ignored"').yaml,{});
});

test('Literal-index default classification does not relax actual object-index evaluation or safe-name guards',()=>{
 const evaluator=new BaseEvaluator(context,context,new Map(),new Map(),{remaining:10000},now);for(const index of ['1','true','false'])assert.throws(()=>evaluator.evaluate(parse('note['+index+']')),/key must be a string/);
 for(const key of ['__proto__','constructor','prototype','<<']){const f=prepare('note['+JSON.stringify(key)+'] == "unsafe"');assert.deepEqual(f.yaml,{});assert.ok(f.defaults.warnings.length);}
});
test('Raw inferred maps, mixed lists, nulls and nested signed zero survive exact plan serialization',()=>{
 const f=prepare('details == this.rich && kinded == this.kinded && empty == null');
 assert.deepEqual(f.yaml,{details:context.properties.rich,kinded:context.properties.kinded,empty:null});assert.ok(Object.is(f.yaml.details.items[2],-0));assert.ok(f.plan.content.includes('-0'));assert.deepEqual(f.defaults.dependencies,['Context.md']);
});
test('Date-only, midnight datetime, today and now keep their original native text distinctions',()=>{
 const f=prepare('day == date("2026-12-29") && midnight == date("2026-12-29T00:00:00") && present == now() && due == today() + "2d"');
 assert.deepEqual(f.yaml,{day:'2026-12-29',midnight:'2026-12-29T00:00:00',present:'2026-12-29T12:34:56',due:'2026-12-31'});
});
test('The date text helper preserves the existing date wire shape while distinguishing a date-only conversion',()=>{
 const evaluator=new BaseEvaluator(context,context,new Map(),new Map(),{remaining:1000},now),day=evaluator.evaluate(parse('today()')),midnight=evaluator.evaluate(parse('date("2026-12-29T00:00:00")'));
 assert.deepEqual(Object.keys(day).sort(),['kind','milliseconds']);assert.equal(baseDateText(day),'2026-12-29');assert.equal(baseDateText(midnight),'2026-12-29T00:00:00');
});
test('Date selections retain date-only versus datetime when selecting earliest/latest values',()=>{
 const f=prepare('first == [date("2026-12-29"), date("2026-12-30")].earliest() && last == [date("2026-12-29"), date("2026-12-30T00:00:00")].latest()');
 assert.deepEqual(f.yaml,{first:'2026-12-29',last:'2026-12-30T00:00:00'});
});
test('Ordinary frontmatter maps resembling internal value tags remain exact data in inferred properties',()=>{
 const data={date:{kind:'base-date',milliseconds:123},link:{kind:'base-link',path:'Other.md',display:'Other'},file:{kind:'base-file',file:{path:'Other.md'}}};
 const f=prepare('data == this.data',{ctx:file('Context.md',{data})});assert.deepEqual(f.yaml,{data});assert.deepEqual(f.defaults.seed.preserved,['data']);
});
test('Constant formulas first use the empty prospective row and preserve native null-method propagation',()=>{
 const f=prepare('result == formula.total && yes == note.known && zero == note.count && missing == note.absent && nullable == note.count + 2 && fallback == note.count.floor()',{formulas:{total:'2 + 3'},types:{known:'checkbox',count:'number'}});
 assert.deepEqual(f.yaml,{result:5,yes:null,zero:null,missing:null,nullable:null,fallback:null});
});
test('Context references inside nested and dynamically addressed formulas retain their saved dependency',()=>{
 for(const expression of ['result == formula.outer','result == formula["out" + "er"]']){
  const f=prepare(expression,{formulas:{outer:'formula.inner',inner:'this.amount + 2'}});assert.deepEqual(f.yaml,{result:5});assert.deepEqual(f.defaults.dependencies,['Context.md']);
 }
});
test('Saved context and active file values are inferred without reading an unrelated note as the new row',()=>{
 const f=prepare('status == this.status && folder == file.folder');assert.deepEqual(f.yaml,{status:'from-context',folder:'/'});assert.deepEqual(f.defaults.dependencies,['Context.md']);
 const missing=prepare('status == this.status && ok == true',{withContext:false});assert.deepEqual(missing.yaml,{ok:true});assert.ok(missing.defaults.warnings.length);
});
test('Destination-dependent defaults use the prospective filename/folder and empty properties rather than the base or an existing row',()=>{
 for(const path of ['Rows/First.md','Other/Changed λ.md']){
  const f=prepare('file.inFolder("Rows") && title == file.basename && folder == file.folder && path == file.path && previous == note.status',{options:{newFile:()=>file(path)}});
  assert.deepEqual(f.yaml,{title:path.split('/').at(-1).slice(0,-3),folder:path.slice(0,path.lastIndexOf('/')),path,previous:null});assert.equal(f.defaults.folder,'Rows');assert.equal(f.defaults.fileDependent,true);assert.deepEqual(f.defaults.dependencies,[]);
 }
});
test('Context note properties and its file namespace stay distinct from prospective row properties',()=>{
 const f=prepare('own == this.status && source == this.file.path && title == file.basename',{options:{newFile:()=>file('Rows/Created.md')}});
 assert.deepEqual(f.yaml,{own:'from-context',source:'Context.md',title:'Created'});assert.deepEqual(f.defaults.dependencies,['Context.md']);
});
test('New-file timestamp defaults state their preview-time boundary without claiming the eventual host timestamps',()=>{
 const f=prepare('stamp == file.ctime',{options:{newFile:()=>({...file('Rows/New.md'),stat:{ctime:now,mtime:now,size:0}})}});
 assert.equal(f.yaml.stamp,'2026-12-29T12:34:56');assert.match(f.defaults.warnings.join(' '),/actual filesystem timestamps can differ/);assert.equal(f.defaults.fileDependent,true);
});
test('Links use the supplied vault resolver, retain explicit aliases even when equal to defaults, and bind their saved target',()=>{
 const seen=[],f=prepare('owner == link("Target.md", "Target") && plain == link("Target.md")',{options:{linkText:value=>{const alias=baseLinkDisplay(value);seen.push(alias);return{text:'[[Target'+(alias?'|'+alias:'')+']]',path:'Target.md'}}}});
 assert.deepEqual(f.yaml,{owner:'[[Target|Target]]',plain:'[[Target]]'});assert.deepEqual(seen,['Target',null]);assert.deepEqual(f.defaults.dependencies,['Target.md']);
});
test('Unsafe source literals and unsafe source formula literals do not round into default values',()=>{
 for(const literal of ['0.10000000000000000001','1e-999','9007199254740993']){
  assert.deepEqual(prepare('amount == '+literal).yaml,{});
  const f=prepare('amount == formula.bad && ok == true',{formulas:{bad:literal}});assert.deepEqual(f.yaml,{ok:true});assert.ok(f.defaults.warnings.length);
 }
});
test('Conflicting equalities and case-ambiguous keys are not revived as nulls by visible columns',()=>{
 for(const expression of ['status == "a" && status == "b"','status == "a" && Status == "a"']){const f=prepare(expression,{order:['note.status','note.Status']});assert.deepEqual(f.yaml,{});assert.match(f.defaults.warnings.join(' '),/Conflicting/);}
});
test('More than sixteen inferred defaults are retained completely with explicit removal of a preserved tail value',()=>{
 const f=prepare({and:Array.from({length:20},(_,i)=>'p'+i+' == '+i)});assert.equal(f.defaults.properties.length,16);assert.equal(Object.keys(f.yaml).length,20);assert.deepEqual(f.defaults.seed.preserved,['p16','p17','p18','p19']);
 const plan=planBaseNote({properties:f.defaults.properties,removedProperties:['p19'],body:'',lineEnding:'\n'},assigned,f.defaults.seed);assert.equal(Object.hasOwn(parseDocument(plan.content.slice(4,plan.content.lastIndexOf('---'))).toJS(),'p19'),false);
});
test('Editing, renaming and removing inferred values changes only selected data and preserves opaque defaults',()=>{
 const f=prepare('status == "open" && details == this.rich && empty == null'),fields=f.defaults.properties.map(p=>({...p,name:'Renamed',text:'edited'}));
 const plan=planBaseNote({properties:fields,removedProperties:['status','empty'],body:'# explicit\n',lineEnding:'\n'},assigned,f.defaults.seed),yaml=parseDocument(plan.content.slice(4,plan.content.lastIndexOf('---'))).toJS();
 assert.deepEqual(yaml,{details:context.properties.rich,Renamed:'edited'});assert.ok(plan.content.endsWith('# explicit\n'));
});
test('Typed-widget mismatches are preserved for review rather than silently coerced or discarded',()=>{
 const f=prepare('x == 1 && list == ["a", "A"]',{types:{x:'text',list:'multitext'}});assert.deepEqual(f.yaml,{x:1,list:['a','A']});assert.deepEqual(f.defaults.properties,[]);assert.deepEqual(f.defaults.seed.preserved,['x','list']);
});
test('Empty and unsupported-only inference never invents an empty frontmatter block or copies a body',()=>{
 for(const filters of [null,'strict > 2',{or:['x == 1','x == 2']}])assert.equal(prepare(filters).plan.content,'');
});
test('Unsafe property names, oversized inferred strings and recursive formula values refuse without a partial unsafe value',()=>{
 for(const filters of ['note["__proto__"] == "bad"','note["<<"] == "bad"','x == "a\\u0000b"']){const f=prepare(filters);assert.deepEqual(f.yaml,{});assert.ok(f.defaults.warnings.length);}
 const recursive=prepare('x == formula.a && ok == true',{formulas:{a:'formula.b',b:'formula.a'}});assert.deepEqual(recursive.yaml,{ok:true});assert.ok(recursive.defaults.warnings.length);
});

function fixture(){
 const events=new Events(),workspace=new Events(),input={path:'Context.md',extension:'md'},base={path:'Catalog.base',extension:'base'},files=new Map([[input.path,input],[base.path,base]]);
 const saved={file:{path:input.path},content:'---\namount: 3\n---\n# Context\n',hasBom:false,version:'context-v1'},source={file:{path:base.path},content:'views: [{type: table, name: Table}]\n',version:'base-v1',hasBom:false};
 const state={owner:true,physical:structuredClone(saved),reads:[],writes:[],exists:new Set(files.keys()),types:new Map()};
 Object.assign(workspace,{sessions:new Map(),isChangingFiles:false,async withFileMutation(action){this.isChangingFiles=true;try{return await action()}finally{this.isChangingFiles=false}}});
 const vault=Object.assign(events,{rootPath:'A',adapter:{async exists(path){state.reads.push('exists:'+path);if(state.existsHook)await state.existsHook(path);return state.exists.has(path)}},readOnly:false,assertWritable(){},getConfig:()=>'',getFileByPath:path=>files.get(path)??null,getAbstractFileByPath:path=>files.get(path)??null,getAllLoadedFiles:()=>[...files.values()],getFolderByPath:path=>path==='Rows'?{path}:null,async readDocument(path){state.reads.push(path);return structuredClone(path===base.path?source:state.physical)},async create(path,content,ack){state.writes.push({path,content});const result={path,extension:'md'};files.set(path,result);ack({file:{path},content,hasBom:false,version:'new-v1'});if(state.afterAck)await state.afterAck();return result}});
 const app={vault,workspace,changingVault:false,metadataTypeManager:{getAssignedWidget:name=>state.types.get(name)??null},fileManager:{getNewNotePath:name=>name.endsWith('.md')?name:name+'.md'}};
 const authority={current:owned=>state.owner&&(owned||!workspace.isChangingFiles),savedSource:()=>source,refresh(){state.refreshed=true}};
 const f=prepare('amount == this.amount && empty == null');
 const baselines=[{path:input.path,file:input,document:saved}],load=()=>Binding.load(app,f.defaults.seed,f.defaults.dependencies,baselines,()=>state.owner),review=binding=>new Review(app,base,'Rows/New',{properties:binding.seed.properties,body:'',lineEnding:'\n'},authority,binding);
 return{app,vault,workspace,input,base,files,saved,state,authority,baselines,load,review,f};
}
test('Inferred saved context is verified at load and twice through real queued creation, retaining null properties',async()=>{
 const f=fixture(),proof=await f.load(),review=f.review(proof);await review.create();assert.equal(f.state.writes.length,1);assert.equal(f.state.writes[0].content,review.plan.content);assert.ok(review.plan.content.includes('"amount": 3'));assert.ok(review.plan.content.includes('"empty": null'));assert.ok(f.state.reads.filter(p=>p==='Context.md').length>=3);proof.close();
});
test('Physical context version, bytes and BOM changes each refuse before any new-note write',async()=>{
 for(const key of ['version','content','hasBom']){const f=fixture(),proof=await f.load(),review=f.review(proof);f.state.physical[key]=key==='hasBom'?true:'changed';await assert.rejects(review.create(),/physical saved context/);assert.equal(f.state.writes.length,0);proof.close();}
});
test('A context changing while destination existence is held is revalidated and refuses before creation',async()=>{
 const f=fixture(),proof=await f.load(),review=f.review(proof);let release,entered;const gate=new Promise(r=>release=r),atGate=new Promise(r=>entered=r);f.state.existsHook=async()=>{entered();await gate};const operation=review.create();await atGate;f.state.physical.content+='External edit\n';release();await assert.rejects(operation,/physical saved context/);assert.equal(f.state.writes.length,0);proof.close();
});
test('All raw/null inferred names bind their assigned type, even when no ordinary widget can edit them',async()=>{
 const f=fixture(),proof=await f.load(),review=f.review(proof);assert.ok(proof.seed.preserved.includes('empty'));f.state.types.set('empty','number');assert.equal(proof.current(),false);await assert.rejects(review.create(),/changed/);assert.equal(f.state.writes.length,0);proof.close();
});
test('Dirty context, edit then Undo, and root/adapter/file/manager replacement retire the proof while unrelated dirty notes remain usable',async()=>{
 for(const mutation of ['dirty','edit-undo','root','adapter','model','manager']){
  const f=fixture(),proof=await f.load();f.workspace.sessions.set('Other.md',{dirty:true});assert.equal(proof.current(),true);
  if(mutation==='dirty')f.workspace.sessions.set('Context.md',{dirty:true});
  if(mutation==='edit-undo'){f.workspace.trigger('editor-change',{}, {file:f.input});f.workspace.sessions.set('Context.md',{dirty:false});}
  if(mutation==='root')f.vault.rootPath='B';if(mutation==='adapter')f.vault.adapter={};if(mutation==='model')f.files.set('Context.md',{...f.input});if(mutation==='manager')f.app.metadataTypeManager={getAssignedWidget:()=>null};
  assert.equal(proof.current(),false,mutation);proof.close();
 }
});
test('Missing, ambiguous, dirty and changed saved baselines cannot become a reviewed inference binding',async()=>{
 for(const mutation of ['missing','duplicate','dirty','physical','owner']){
  const f=fixture();if(mutation==='missing')f.baselines.length=0;if(mutation==='duplicate')f.baselines.push(f.baselines[0]);if(mutation==='dirty')f.workspace.sessions.set('Context.md',{dirty:true});if(mutation==='physical')f.state.physical.version='new';if(mutation==='owner')f.state.owner=false;
  await assert.rejects(f.load());assert.equal(f.state.writes.length,0);
 }
});
test('Acknowledged output survives context/dialog retirement with no rollback or automatic replay',async()=>{
 const f=fixture(),proof=await f.load(),review=f.review(proof);f.state.afterAck=()=>{proof.close();review.close();f.state.owner=false};await review.create();assert.equal(review.receipt.completed,true);assert.equal(f.state.writes.length,1);assert.ok(f.files.has('Rows/New.md'));await assert.rejects(review.create(),/already reviewed/);assert.equal(f.state.writes.length,1);
});
