import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import vm from 'node:vm';
import {build} from 'esbuild';
import {root,definition,registeredOperation,provenance} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {beforeInputs} from './frozen-source.mjs';

const realm=vm.createContext({});
vm.runInContext('globalThis.m=(child,parent)=>{Object.setPrototypeOf(child,parent);child.prototype=Object.create(parent.prototype);Object.defineProperty(child.prototype,"constructor",{value:child,writable:true,configurable:true})};String.isString=v=>typeof v==="string";Number.isNumber=v=>typeof v==="number";globalThis.NK=function(kind){this.kind=kind};',realm);
for(const name of ['qV','xW','ET','VV','HV','zV','zW'])realm[name]=vm.runInContext('('+await definition(name,'function')+')',realm);
for(const name of ['gW','wW','kW','bW','CW','EW','MW','SW','AW','LW','OW','RW','BW','NW','TW','DW','VK','qK','jK'])realm[name]=vm.runInContext('('+await definition(name,'variable')+')',realm);
const typeBody=vm.runInContext('('+await registeredOperation('gW','isType')+')',realm);
const empties=new Map();for(const type of ['bW','CW','EW','SW','AW','LW'])empties.set(realm[type],vm.runInContext('('+await registeredOperation(type,'isEmpty','operate')+')',realm));
const frozen=process.argv.includes('--before')?await beforeInputs(root):null;
const output=join(import.meta.dirname,frozen?'frozen-before-values-feature.mjs':'native-values-feature.mjs');await build({stdin:{contents:'export * from "./client/bases-expression"; export {queryBase,BaseDocument} from "./client/bases-model"; export {inferBaseNoteDefaults} from "./client/bases-note-defaults"; export {planBaseNote} from "./client/bases-note-creation";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:frozen?[frozen.plugin]:[]});
const api=await import(pathToFileURL(output).href),{BaseEvaluator,parseBaseExpression:parse}=api;
const file=(path,properties={})=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.md$/i,''),extension:path.split('.').at(-1),stat:{ctime:1,mtime:2,size:3},properties,tags:[],links:[]});
const targets=[file('Folder/Target.md'),file('Other.md')],nativeFiles=new Map(targets.map(f=>[f.path,{path:f.path}]));
const nativeApp={metadataCache:{getFirstLinkpathDest:path=>nativeFiles.get(path)||nativeFiles.get(path+'.md')||[...nativeFiles.values()].find(f=>f.path.split('/').at(-1).replace(/\.md$/,'')===path)||null}};
const box=value=>realm.zW(value),leaf=value=>({getValue:()=>value}),plain=value=>value===realm.bW.value?null:value instanceof realm.SW?Array.from({length:value.length()},(_,i)=>plain(value.get(i))):value instanceof realm.AW?Object.fromEntries(value.keys().map(k=>[k,plain(value.get(k))])):value instanceof realm.LW?{$date:value.date.getTime(),time:value.time}:value instanceof realm.NW?{$file:value.file.path}:value instanceof realm.BW?{$link:value.data,alias:value.display?.data??null}:value.data;
const evaluate=(expression,properties={},types={})=>{const f={...file('Rows/Test.md',properties),types},catalog=new Map([...targets,f].map(f=>[f.path,f]));return new BaseEvaluator(f,f,new Map(),catalog,{remaining:100000},Date.parse('2026-12-29T12:00:00Z')).evaluate(parse(expression));};
const cases=[];
function capture(name,expression,nativeRun,actualRun){let expected,actual,nativeError=null,slopsidianError=null;try{expected=nativeRun()}catch(e){nativeError=String(e)}try{actual=actualRun()}catch(e){slopsidianError=String(e)}const matched=!nativeError&&!slopsidianError&&isDeepStrictEqual(actual,expected);cases.push({name,expression,native:expected??null,slopsidian:actual??null,nativeError,slopsidianError,matched});}
const values=[null,false,true,0,1,-1,'','0','1','false',[],[1],['1'],[[1]],{},{x:1},{x:'1'},{x:[1]}];
for(const left of values)for(const right of values){
 const name=JSON.stringify(left)+' / '+JSON.stringify(right);
 capture('strict '+name,'baseEqual(left,right)',()=>realm.gW.equals(box(left),box(right)),()=>api.baseEqual(left,right));
 capture('loose '+name,'left == right',()=>plain(new realm.VK('==',leaf(box(left)),leaf(box(right))).getValue({})),()=>evaluate('left == right',{left,right}));
 for(const op of ['<','>','<=','>='])capture('ordering '+name+' '+op,'left '+op+' right',()=>plain(new realm.VK(op,leaf(box(left)),leaf(box(right))).getValue({})),()=>evaluate('left '+op+' right',{left,right}));
}
for(const value of values){const b=box(value),label=JSON.stringify(value);
 capture('truthy '+label,'value.isTruthy()',()=>b.isTruthy(),()=>evaluate('value.isTruthy()',{value}));
 capture('not '+label,'!value',()=>plain(new realm.qK(leaf(b)).getValue({})),()=>evaluate('!value',{value}));
 capture('conditional '+label,'if(value, "yes", "no")',()=>plain(new realm.jK('if',null,[leaf(b),leaf(box('yes')),leaf(box('no'))]).getValue({})),()=>evaluate('if(value,"yes","no")',{value}));
 for(const op of ['&&','||'])for(const other of [false,'fallback'])capture('logic '+label+' '+op+' '+JSON.stringify(other),'value '+op+' other',()=>plain(new realm.VK(op,leaf(b),leaf(box(other))).getValue({})),()=>evaluate('value '+op+' other',{value,other}));
 for(const name of ['Any','any','Object','List','String','Number','Boolean','Null'])capture('type '+label+' '+name,'value.isType('+JSON.stringify(name)+')',()=>plain(typeBody(b,box(name))),()=>evaluate('value.isType('+JSON.stringify(name)+')',{value}));
 const empty=empties.get(b.constructor);if(empty)capture('empty '+label,'value.isEmpty()',()=>empty(b),()=>evaluate('value.isEmpty()',{value}));
 capture('string '+label,'value.toString()',()=>b.toString(),()=>evaluate('value.toString()',{value}));
}
for(const items of [[2,1,2],['2','1','2'],[1,'1',1,true,[1],{x:1},{x:1}],[{x:1,y:2},{y:2,x:1},{x:1,y:2}],[null,'null',[],null],['__proto__','__proto__','safe']]){
 if(items.includes('__proto__'))continue; // Native dictionary prototype handling is not adopted as a data-loss behavior.
 capture('unique '+JSON.stringify(items),'values.unique()',()=>plain(box(items).unique()),()=>evaluate('values.unique()',{values:items}));
}
for(const items of [[1],['1'],[[1]],[{x:1}],[]])for(const target of [1,'1',{x:1}])capture('contains '+JSON.stringify(items)+' / '+JSON.stringify(target),'items.contains(target)',()=>box(items).includes(box(target)),()=>evaluate('items.contains(target)',{items,target}));
for(const [properties,expression,key]of [[{Status:'open'},'status','status'],[{Status:'first',status:'exact'},'note.status','status'],[{Nested:{Value:3}},'nested.value','value']])capture('case '+expression,expression,()=>expression==='nested.value'?plain(box(properties).getInsensitive('nested').objectAccess('value')):plain(box(properties).objectAccess(key)),()=>evaluate(expression,properties));
for(const [value,expression,key]of [[['a','b'],'value.LeNgTh','LeNgTh'],['text','value.LENGTH','LENGTH']])capture('case '+expression,expression,()=>plain(box(value).objectAccess(key)),()=>evaluate(expression,{value}));
for(const [left,right]of [['2026-12-29','2026-12-29T12:00:00'],['2026-12-29T12:00:00','2026-12-29T13:00:00'],['2026-12-29','2026-12-30']]){
 const a=realm.LW.parseFromString(left),b=realm.LW.parseFromString(right);
 capture('dates '+left+' / '+right,'date(left) == date(right)',()=>realm.gW.looseEquals(a,b),()=>evaluate('date(left) == date(right)',{left,right}));
 capture('date text '+left+' / '+right,'date(left) == right',()=>realm.gW.looseEquals(a,box(right)),()=>evaluate('date(left) == right',{left,right}));
 capture('strict dates '+left+' / '+right,'baseEqual(date(left),date(right))',()=>realm.gW.equals(a,b),()=>api.baseEqual(evaluate('date(left)',{left}),evaluate('date(right)',{right})));
}
const link=(path,alias=null)=>new realm.BW(nativeApp,path,'Rows/Test.md',alias===null?null:box(alias));
for(const [a,b]of [['Target','Folder/Target.md'],['Target','Other'],['Missing','Missing'],['Missing','OtherMissing']])capture('links '+a+' / '+b,'link(a) == link(b)',()=>realm.gW.looseEquals(link(a),link(b)),()=>evaluate('link(a) == link(b)',{a,b}));
for(const text of ['Target','[[Target]]','[[Folder/Target.md|Alias]]','[[Other]]'])capture('link text '+text,'link("Target") == text',()=>realm.gW.looseEquals(link('Target'),box(text)),()=>evaluate('link("Target") == text',{text}));
for(const type of ['Link','String','Any','File','Date'])capture('link type '+type,'link("Target").isType(type)',()=>plain(typeBody(link('Target'),box(type))),()=>evaluate('link("Target").isType(type)',{type}));
for(const alias of [null,'','Alias'])capture('link string '+JSON.stringify(alias),'link(...).toString()',()=>link('Target',alias).toString(),()=>evaluate(alias===null?'link("Target").toString()':'link("Target",'+JSON.stringify(alias)+').toString()'));
for(const items of [[],[[],[1],0,1,'',{}]])capture('composed list filtering '+JSON.stringify(items),'items.filter(value).length',()=>items.filter(v=>box(v).isTruthy()).length,()=>evaluate('items.filter(value).length',{items}));
for(const values of [[false,0,'','0',1,'1',true,null],['01','1','01','1'],[null,null,false,'false']]){
 const notes=values.map((value,i)=>file('Group'+i+'.md',{value}));
 capture('composed grouping '+JSON.stringify(values),'automatic groupBy note.value',()=>{const groups=[];for(const [i,value]of values.entries()){let group=groups.find(g=>realm.gW.looseEquals(g.value,box(value)));if(!group){group={value:box(value),label:value==null?'No value':String(value),paths:[]};groups.push(group)}group.paths.push(notes[i].path)}return groups.map(({label,paths})=>({label,paths:paths.sort()})).sort((a,b)=>a.label.localeCompare(b.label));},()=>{const result=api.queryBase({text:'views:\n - type: table\n   name: Table\n   order: [file.name, note.value]\n   groupBy: {property: note.value, direction: ASC}\n',files:notes,context:notes[0],view:'Table',search:'',page:0});assert.deepEqual(result.errors,[]);return result.groups.map(g=>({label:g.label,paths:result.rows.filter(r=>r.groupKey===g.key).map(r=>r.path).sort()})).sort((a,b)=>a.label.localeCompare(b.label));});
}
const report={status:cases.every(c=>c.matched)?'passed':'failed',sourceFingerprint:frozen?.sourceFingerprint??(await coreVerificationInputs(root)).sourceFingerprint,frozenBeforeArchive:Boolean(frozen),kind:'Unmodified original value classes, selected registered operations and comparison/not/if expression bodies. Synthetic expression leaves, standard inheritance/primitive type helpers and a labelled finite in-memory link resolver replace surrounding host integration. No original parser, complete registry, app storage or UI is executed. Composed filter/group drivers use the original truth/equality bodies with explicitly labelled synthetic iteration.',reference:provenance(),cases,total:cases.length,matched:cases.filter(c=>c.matched).length,mismatches:cases.filter(c=>!c.matched).length};
await writeFile(join(import.meta.dirname,process.argv[2]??'native-values.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,total:report.total,matched:report.matched,mismatches:report.mismatches,firstMismatches:cases.filter(c=>!c.matched).slice(0,12)}));if(report.status!=='passed')process.exitCode=1;
