import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {build} from 'esbuild';
import moment from 'moment';
import {realm} from './native-runtime.mjs';
import {nativeContext,reference} from './native-context.mjs';
import {beforeInputs} from './frozen-source.mjs';
import {root} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const frozen=process.argv.includes('--before')?await beforeInputs(root):null,outfile=join(import.meta.dirname,frozen?'duration-before-feature.mjs':'duration-feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-expression";export {readBaseCollection} from "./client/bases-value-collections";export {BaseDocument,queryBase} from "./client/bases-model";export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {planBaseNote} from "./client/bases-note-creation";',resolveDir:root},outfile,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:frozen?[frozen.plugin]:[]});
const api=await import(pathToFileURL(outfile).href),clock=Date.parse(process.argv.find(arg=>arg.startsWith('--clock='))?.slice(8)??'2026-12-29T12:00:00Z'),fields=['years','months','days','hours','minutes','seconds','milliseconds'];
assert.ok(Number.isFinite(clock));realm.clock=clock;moment.now=()=>clock;
function nativeShape(value){
 if(value==null||value===realm.bW.value)return null;
 if(value instanceof realm.yW)throw value.error??Error(value.toString());
 if(value instanceof realm.OW)return{$duration:fields.map(k=>value[k]),milliseconds:value.getMilliseconds(),text:value.toString()};
 if(value instanceof realm.LW)return{$date:value.date.getTime(),time:value.time,text:value.toString()};
 if(value instanceof realm.SW)return Array.from({length:value.length()},(_,i)=>nativeShape(value.get(i)));
 if(value instanceof realm.AW)return Object.fromEntries(value.keys().map(k=>[k,nativeShape(value.get(k))]));
 if(value instanceof realm.RW)return{$url:value.data,display:nativeShape(value.display)};
 if(value instanceof realm.TW)return{$tag:value.data};
 return value.data;
}
function actualShape(value){
 if(value==null)return null;
 if(api.isBaseDuration?.(value))return{$duration:fields.map(k=>value[k]),milliseconds:api.baseDurationMilliseconds(value,clock),text:api.baseValueString(value)};
 if(api.isBaseDate(value))return{$date:value.milliseconds,time:api.baseDateIncludesTime(value),text:api.baseDateText(value)};
 if(api.isBaseUrl(value))return{$url:value.url,display:actualShape(value.display)};
 if(api.isBaseTag(value))return{$tag:value.tag};
 if(Array.isArray(value))return Array.from({length:value.length},(_,i)=>actualShape(api.readBaseCollection(value,i)));
 if(typeof value==='object')return Object.fromEntries(Object.keys(value).map(k=>[k,actualShape(api.readBaseCollection(value,k))]));
 return value;
}
const defaults=()=>({span:'1d',date:'2026-01-31',items:['1d','24h','0d','2M'],address:'https://example.invalid/',tags:['Work/Sub']}),cases=[],limits=[],driverErrors=[];
function nonfinite(value,path='native'){if(typeof value==='number'&&!Number.isFinite(value))return[{path,value:String(value)}];if(value&&typeof value==='object')return Object.entries(value).flatMap(([k,v])=>nonfinite(v,path+'.'+k));return[];}
function add(family,text,{properties=defaults(),prelude=[],strictPair,summary}={}){
 const saved=JSON.stringify(properties),native=nativeContext(properties),file={path:'Rows/Current.md',name:'Current.md',basename:'Current',extension:'md',properties,tags:[],links:[],stat:{ctime:1,mtime:2,size:3}},evaluator=new api.BaseEvaluator(file,file,new Map(),new Map([[file.path,file]]),{remaining:1000000},clock),run=t=>evaluator.evaluate(api.parseBaseExpression(t));
 let expected,actual,nativeError=null,actualError=null,nativeStrictReturn;
 try{for(const t of prelude)native.run(t);expected=strictPair?Boolean(nativeStrictReturn=realm.gW.equals(...strictPair.map(t=>native.run(t)))):nativeShape(summary?native.summaryValue(text,summary.map(t=>native.run(t))):native.run(text));}catch(e){nativeError=String(e);if(e instanceof ReferenceError||e.name==='ReferenceError')driverErrors.push({text,error:String(e)})}
 try{for(const t of prelude)run(t);actual=strictPair?api.baseEqual(...strictPair.map(run)):actualShape(summary?evaluator.evaluateSummary(api.parseBaseExpression(text),summary.map(run)):run(text));}catch(e){actualError=String(e)}
 assert.equal(JSON.stringify(properties),saved,'Source metadata stays unchanged');
 const bounds=nonfinite(expected);if(bounds.length){limits.push({family,text,native:expected,nativeNonfinite:bounds,slopsidianError:actualError,rejected:Boolean(actualError),scope:'Intentional existing finite/safe-number guard. This is separate from original-component equivalence and is never counted as a matched native value.'});return;}
 cases.push({family,text,...(prelude.length?{prelude}:{}),...(strictPair?{strictPair,nativeStrictReturn:nativeStrictReturn??null}:{}),...(summary?{summary}:{}),native:expected??null,slopsidian:actual??null,nativeError,slopsidianError:actualError,matched:Boolean(nativeError)&&Boolean(actualError)||!nativeError&&!actualError&&isDeepStrictEqual(expected,actual)});
}
const spans=['1d','-1d','0d','+1d','1 d','1  d','1.5d','1ms','1 millisecond','2w','2M','1y','P1Y2M3W4DT5H6M7S','P1D','P1DT','P1.5DT','junkP2DTsuffix','PT','PT1.9S','1D','','-2 years','001d',' 1d','1d ','P2WT','P3MT','PT90M','PT0S'];
for(const span of spans)for(const suffix of ['',...['years','months','weeks','days','hours','minutes','seconds','milliseconds','DAYS'].map(k=>'.'+k),'.toString()','.isTruthy()','.isType("Duration")','.isType("String")','.isType("Any")','.isEmpty()','.foo'])add('construction, native type and anchored unit access','duration('+JSON.stringify(span)+')'+suffix);
for(const text of ['duration()','duration(null)','duration(1)','duration(false)','duration([])','duration("1d",1)','duration(link(address))','duration(tags[0])','duration("1d").constructor','duration("1d")["years"]','duration("1d").milliseconds(1 / 0)'])add('dispatch, inherited strings, null, arity and member safety',text);
const operands=['duration("1d")','duration("24h")','duration("2d")','duration("0d")','duration("1M")','duration("PT1.5S")','duration("1d") - duration("24h")','date("2026-12-29") - date("2026-12-28")','"1d"','"24h"','86400000','null'];
for(const left of operands)for(const right of operands){add('strict components versus loose calendar equality',left+' strictly equals '+right,{strictPair:[left,right]});for(const op of ['==','<','>='])add('native asymmetric relational conversion','('+left+') '+op+' ('+right+')');}
for(const left of operands.slice(0,8))for(const right of [...operands.slice(0,6),'2','0','-0.5','"x"','null'])for(const op of ['+','-','*','/','%'])add('component arithmetic, scaling and string fallback','('+left+') '+op+' ('+right+')');
for(const date of ['2026-01-31','2024-02-29','2026-03-28T12:34:56','2026-03-29T01:30:00','2026-10-25T01:30:00','2026-12-29'])for(const span of ['1M','-1M','1y','1d','24h','0h','PT0.5S','1.5d','P1D','junkP2DTsuffix'])for(const op of ['+','-'])for(const construct of [true,false])add('local calendar overflow, clock components and date precision','date('+JSON.stringify(date)+') '+op+' '+(construct?'duration('+JSON.stringify(span)+')':JSON.stringify(span)));
for(const text of ['items.map(duration(value))','items.map(duration(value)).slice(0)','items.map(duration(value)).reverse()','items.map(duration(value)).sort()','items.map(duration(value)).unique()','[duration("1d"),duration("24h")].contains("1d")','[duration("1d"),duration("24h")].unique().length','[duration("1d"),duration("24h")].join("|")','[duration("1d")].sum()','[duration("1d")].mean()','[duration("1d")].earliest()','[duration("1d")].map(value.days)','[duration("1d")].filter(value.isTruthy())','[duration("1d")].reduce(acc + value,duration("0d"))','duration("1d") + tags[0]','link(address,duration("1d"))','date("2026-01-31") + duration("1M") * 0.5'])add('lazy/derived lists, aliases, reductions and summaries',text);
for(const summary of [['duration("1d")','duration("24h")'],['duration("0d")','duration("1M")'],['date("2026-12-29") - date("2026-12-28")']])for(const text of ['values[0]','values.unique().length','values.map(value.days)','values.map(value.isType("Duration"))','values.join("|")','values.sum()'])add('real original summary frame retains Duration class',text,{summary});
const source=await coreVerificationInputs(root),result={status:cases.every(x=>x.matched)&&limits.every(x=>x.rejected)&&driverErrors.length===0?'passed':'failed',sourceFingerprint:frozen?.sourceFingerprint??source.sourceFingerprint,frozenBeforeArchive:!!frozen,clock,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,kind:'Original Duration class/registry/arithmetic/comparison and row/local/summary frames with labelled finite host and installed parser/Moment adapters. Component identity, derived values and date/time precision are retained. NaN/unsafe numeric and invalid-Date results remain separately explicit implementation bounds.',reference:reference(),total:cases.length,matched:cases.filter(x=>x.matched).length,driverErrors,limits,cases};
await writeFile(join(import.meta.dirname,process.argv[2]??'duration-report.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,total:result.total,matched:result.matched,driverErrors,failures:cases.filter(x=>!x.matched).slice(0,18)}));if(result.status!=='passed')process.exitCode=1;
