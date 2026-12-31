import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {build} from 'esbuild';
import {nativeContext,capturedNativeTags,reference} from './native-context.mjs';
import {realm} from './native-runtime.mjs';
import {beforeInputs} from './frozen-source.mjs';
import {root} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const frozen=process.argv.includes('--before')?await beforeInputs(root):null,outfile=join(import.meta.dirname,frozen?'strings-before-feature.mjs':'strings-feature.mjs');
await build({stdin:{contents:'export * from "./client/bases-expression";export {readBaseCollection} from "./client/bases-value-collections";export {BaseDocument,queryBase} from "./client/bases-model";export {inferBaseNoteDefaults} from "./client/bases-note-defaults";export {planBaseNote} from "./client/bases-note-creation";',resolveDir:root},outfile,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:frozen?[frozen.plugin]:[]});
const api=await import(pathToFileURL(outfile).href),clock=Date.parse('2026-12-29T12:00:00Z');
const file=(path,properties,tags)=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).slice(0,-3),extension:'md',properties,types:{},tags,links:[],stat:{ctime:1,mtime:2,size:3}});
function nativeShape(value){
 if(value==null||value===realm.bW.value)return null;
 if(value instanceof realm.yW)throw value.error??Error(value.toString());
 if(value instanceof realm.RW)return{$url:value.data,display:nativeShape(value.display)};
 if(value instanceof realm.TW)return{$tag:value.data};
 if(value instanceof realm.BW)return{$link:value.data,display:nativeShape(value.display)};
 if(value instanceof realm.LW)return{$date:value.date.getTime(),time:value.time};
 if(value instanceof realm.NW)return{$file:value.file.path};
 if(value instanceof realm.SW)return Array.from({length:value.length()},(_,i)=>nativeShape(value.get(i)));
 if(value instanceof realm.AW)return Object.fromEntries(value.keys().map(k=>[k,nativeShape(value.get(k))]));
 return value.data;
}
function actualShape(value){
 if(value==null)return null;
 if(api.isBaseUrl?.(value))return{$url:value.url,display:actualShape(value.display)};
 if(api.isBaseTag?.(value))return{$tag:value.tag};
 if(api.isBaseLink(value))return{$link:value.path,display:api.baseLinkDisplay(value)};
 if(api.isBaseDate(value))return{$date:value.milliseconds,time:api.baseDateIncludesTime(value)};
 if(value?.kind==='base-file')return{$file:value.file.path};
 if(Array.isArray(value))return Array.from({length:value.length},(_,i)=>actualShape(api.readBaseCollection(value,i)));
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).map(k=>[k,actualShape(api.readBaseCollection(value,k))]));
 return value;
}
const cases=[],driverErrors=[];
const defaults=()=>({address:'https://example.invalid/Docs',tags:['Work/Sub','Other'],labels:['#Work/Sub','Other'],data:{tags:['Work/Sub','Other']},value:9});
function add(family,text,{properties=defaults(),before=[],inlineTags=['#Inline/Sub'],strictPair,summaryValues,summaryList}={}){
 const saved=JSON.stringify(properties),native=nativeContext(properties,{inlineTags}),current=file('Rows/Current.md',properties,capturedNativeTags(properties,inlineTags)),local=file('Rows/Context.md',properties,capturedNativeTags(properties,inlineTags)),evaluator=new api.BaseEvaluator(current,local,new Map(),new Map([[current.path,current],[local.path,local]]),{remaining:1000000},clock);let expected,actual,nativeStrictReturn,nativeError=null,actualError=null;
 try{for(const expr of before)native.run(expr);let value;if(strictPair){nativeStrictReturn=realm.gW.equals(native.run(strictPair[0]),native.run(strictPair[1]));value=Boolean(nativeStrictReturn);}else if(summaryValues)value=native.summaryValue(text,summaryValues.map(expr=>native.run(expr)));else if(summaryList){const list=native.run(summaryList);value=native.summaryValue(text,Array.from({length:list.length()},(_,i)=>list.get(i)))}else value=native.run(text);expected=typeof value==='boolean'?value:nativeShape(value)}catch(e){nativeError=String(e);if(e.name==='ReferenceError')driverErrors.push({text,error:String(e)})}
 try{for(const expr of before)evaluator.evaluate(api.parseBaseExpression(expr));let value;if(strictPair)value=api.baseEqual(evaluator.evaluate(api.parseBaseExpression(strictPair[0])),evaluator.evaluate(api.parseBaseExpression(strictPair[1])));else if(summaryValues)value=evaluator.evaluateSummary(api.parseBaseExpression(text),summaryValues.map(expr=>evaluator.evaluate(api.parseBaseExpression(expr))));else if(summaryList)value=evaluator.evaluateSummary(api.parseBaseExpression(text),evaluator.evaluate(api.parseBaseExpression(summaryList)));else value=evaluator.evaluate(api.parseBaseExpression(text));actual=actualShape(value)}catch(e){actualError=String(e)}
 assert.equal(JSON.stringify(properties),saved,'Source metadata must stay unchanged');
 cases.push({family,text,before,...(strictPair?{strictPair,nativeStrictReturn:nativeStrictReturn??null}:{}),...(summaryValues?{summaryValues}:{}),...(summaryList?{summaryList}:{}),native:expected??null,slopsidian:actual??null,nativeError,slopsidianError:actualError,matched:Boolean(nativeError)&&Boolean(actualError)||!nativeError&&!actualError&&isDeepStrictEqual(expected,actual)});
}
const addresses=['https://example.invalid/Docs','HTTPS://EXAMPLE.INVALID/a?b=1#c','http:example.invalid','mailto:test@example.invalid','obsidian://open?vault=Example','file:///C:/Example.md','data:text/plain,example','javascript:alert(1)','tel:123','ftp://example.invalid/a','https://example.invalid/a b',' https://example.invalid/a','https://example.invalid/a\nb','www.example.invalid','Relative.md','','https://'];
for(const address of addresses)for(const expression of ['address','address.isType("URL")','address.isType("String")','address.toString()','address.length','address[0]','address.lower()','address.slice(0,5)','address.contains("EXAMPLE")','link(address)','link(address,"Label")','link(address,"")','link(address).isType("URL")','link(address).toString()','date(address)'])add('URL recognition and inherited string calls',expression,{properties:{...defaults(),address}});
for(const alias of [null,'Label','',0,false,['one',2],{label:'nested'},'2026-12-29','https://alias.invalid/'])for(const expression of ['link(address,alias)','link(address,alias).toString()','link(address,alias).isType("String")'])add('URL display Value provenance',expression,{properties:{...defaults(),alias}});
for(const expression of ['link(address,tags[0])','link(address,"#Work/Sub")','link(address,link("[[Rows/Context]]"))','link(address,[tags[0],"#Work/Sub"])'])add('rich typed URL display',expression);
const tags=[['Work/Sub','Other'],['#Work/Sub','#Other'],['Work/Sub','Work/Sub'],['','##double'],[],null,'Work/Sub',' Work/Sub ',['bad tag','Work/Sub'],[null,'Work/Sub'],[1,'Work/Sub'],{key:'value'},false,0];
const tagExpressions=['tags','tags.toString()','tags.isType("List")','tags[0]','tags[0].isType("String")','tags[0].isType("Tag")','tags[0].matches("WORK")','tags[0].MaTcHeS("#work")','tags[0].matches(1)','tags[0].matches(null)','tags[0].matches()','tags[0].matches("work",1)','tags.contains("work")','tags.contains("#WORK")','tags.containsAll("work","other")','tags.containsAny("missing","work")','tags.containsAny(["missing","work"])','tags.containsAll(["work","other"])','tags.slice(0).contains("work")','tags.reverse().contains("work")','tags.sort().contains("work")','tags.map(value).contains("work")','tags.filter(true).contains("work")','tags.MAP(value).contains("work")','list(tags).contains("work")','[tags].flat().contains("work")','tags.unique()','tags.map(value.lower())','tags.map(value.length)','tags.map(value.matches("work"))','file.tags','file.hasTag("WORK")','file.hasTag("Inline")','file.hasTag("missing","Other")','file.tags.contains("work")','file.tags.slice(0).contains("work")'];
for(const value of tags)for(const expression of tagExpressions)add('tag classes, matching, aggregation and derivations',expression,{properties:{...defaults(),tags:value}});
for(const before of [[],['data.tags'],['data.map(value)']])for(const expression of ['data.tags[0]','data.tags.contains("work")','data.values()[0][0]','data.values()[0].contains("work")','data.filter(true).values()[0].contains("work")'])add('lazy nested tag cache state',expression,{before});
const expressions=['address','link(address)','link(address,"First")','link(address,"Second")','link(address,"")','link(address,tags[0])','link(address,"#Work/Sub")','tags[0]','"#Work/Sub"','labels[0]','"https://example.invalid/Docs"','link("[[Rows/Context]]")','true','0'];
for(const left of expressions)for(const right of expressions){add('strict runtime class/display identity',left+' strictly equals '+right,{strictPair:[left,right]});add('native loose scalar inheritance','('+left+') == ('+right+')');}
for(const expression of ['[link(address,"A"),link(address,"B")].unique().length','[tags[0],"#Work/Sub"].unique().length','[tags[0],"#Work/Sub"].sort()','[link(address,"Z"),link("https://a.invalid/","A")].sort()','"#Work/Sub".matches("Work")','link(address).matches("Work")','null.matches(1 / 0)'])add('unique, sorting and dispatch errors',expression);
for(const summaryValues of [['link(address,"A")','link(address,"B")'],['tags[0]','"#Work/Sub"'],['tags[0]','tags[0]']])for(const text of ['values.unique().length','values.sort()','values.toString()','values.filter(value.isType("String")).length','values[0]'])add('summary values retain exact classes',text,{summaryValues});
for(const text of ['values.contains("work")','values[0].matches("work")','values.unique()'])add('summary frame is a generic list',text,{summaryList:'tags'});
const source=await coreVerificationInputs(root),result={status:cases.every(x=>x.matched)&&driverErrors.length===0?'passed':'failed',sourceFingerprint:frozen?.sourceFingerprint??source.sourceFingerprint,frozenBeforeArchive:!!frozen,kind:'Original URL/Tag/tag-list classes, tag aggregation, registrations and row/local/summary frames with labelled finite host and installed parser/Moment adapters. Runtime class and display Value shapes are retained, not flattened to strings. No URI is opened and no network/OS transport is exercised.',reference:reference(),total:cases.length,matched:cases.filter(x=>x.matched).length,driverErrors,cases};
await writeFile(join(import.meta.dirname,process.argv[2]??'url-tags-report.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,total:result.total,matched:result.matched,driverErrors,failures:cases.filter(x=>!x.matched).slice(0,12)}));if(result.status!=='passed')process.exitCode=1;
