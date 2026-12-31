import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import vm from 'node:vm';
import {root,operation,provenance} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const context=vm.createContext({});vm.runInContext('globalThis.SW=class{constructor(data){this.data=data}length(){return this.data.length}get(i){return this.data[i]}includes(item){return this.data.some(value=>JSON.stringify(value)===JSON.stringify(item))}}',context);
const output=join(import.meta.dirname,'predicate-feature.mjs');await build({stdin:{contents:'export {BaseEvaluator,parseBaseExpression} from "./client/bases-expression";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});const {BaseEvaluator,parseBaseExpression:parse}=await import(pathToFileURL(output).href);
const file={path:'Test.md',name:'Test.md',basename:'Test',extension:'md',stat:{ctime:1,mtime:1,size:1},properties:{},tags:[],links:[]};
const fixtures=[
 ['SW','containsAll',['a','b'],[['a','b']],'["a", "b"].containsAll(["a", "b"])'],
 ['SW','containsAny',['a','b'],[['z','b']],'["a", "b"].containsAny(["z", "b"])'],
 ['SW','containsAll',['a','b'],['a','b'],'["a", "b"].containsAll("a", "b")'],
 ['SW','containsAny',['a'],[[]],'["a"].containsAny([])'],
 ['SW','containsAll',['a'],[[]],'["a"].containsAll([])'],
 ['SW','containsAll',[[1],[2]],[[[1],[2]]],'[[1], [2]].containsAll([[1], [2]])'],
 ['CW','contains','Project λ',['JECT'],'"Project λ".contains("JECT")'],
 ['CW','contains','Project λ',[''],'"Project λ".contains("")'],
 ['CW','containsAny','Project λ',['absent','JECT'],'"Project λ".containsAny("absent", "JECT")'],
 ['CW','containsAll','Project λ',['PRO','Λ'],'"Project λ".containsAll("PRO", "Λ")'],
 ['CW','startsWith','Project λ',['PRO'],'"Project λ".startsWith("PRO")'],
 ['CW','endsWith','Project λ',['Λ'],'"Project λ".endsWith("Λ")'],
 ['CW','startsWith','Project λ',['Pro'],'"Project λ".startsWith("Pro")'],
 ['CW','endsWith','Project λ',['λ'],'"Project λ".endsWith("λ")'],
];
const cases=[];
for(const[type,name,subject,args,expression]of fixtures){const code=await operation(type,name);vm.runInContext('globalThis.run=('+code+')',context);const native=vm.runInContext('run('+(type==='SW'?'new SW('+JSON.stringify(subject)+')':'{data:'+JSON.stringify(subject)+'}')+(args.length?',':'')+args.map(arg=>type==='SW'&&Array.isArray(arg)?'new SW('+JSON.stringify(arg)+')':type==='CW'?'{data:'+JSON.stringify(arg)+'}':JSON.stringify(arg)).join(',')+')',context);const evaluator=new BaseEvaluator(file,file,new Map(),new Map(),{remaining:100000},1),actual=evaluator.evaluate(parse(expression));cases.push({expression,native,slopsidian:actual,matched:native===actual});}
const report={status:cases.every(c=>c.matched)?'passed':'failed',sourceFingerprint:(await coreVerificationInputs(root)).sourceFingerprint,kind:'Unmodified original contains/containsAny/containsAll/startsWith/endsWith operation bodies on synthetic scalar/list wrappers. The list adapter uses strict structural equality for these canonical typed fixtures; this is not full original loose equality, parser, application or OS UI evidence.',reference:provenance(),cases};
const name=process.argv[2]??'native-predicates.json';await writeFile(join(import.meta.dirname,name),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,cases:cases.length,mismatches:cases.filter(c=>!c.matched),report:name}));if(report.status!=='passed')process.exitCode=1;
