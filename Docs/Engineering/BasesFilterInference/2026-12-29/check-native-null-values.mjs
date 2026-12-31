import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import vm from 'node:vm';
import {root,definition,provenance} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const realm=vm.createContext({});vm.runInContext('globalThis.m=(child,parent)=>{Object.setPrototypeOf(child,parent);child.prototype=Object.create(parent.prototype);Object.defineProperty(child.prototype,"constructor",{value:child,writable:true,configurable:true})};globalThis.NK=function(){};globalThis.kW=class{constructor(data){this.data=data}toString(){return String(this.data)}};globalThis.EW=class extends kW{};globalThis.CW=class extends kW{};globalThis.MW=class extends kW{};globalThis.bW=class{};bW.value=new bW;globalThis.LW=class{};globalThis.OW=class{};globalThis.SW=class{};',realm);
for(const name of ['VK','HK','zK'])realm[name]=vm.runInContext('('+await definition(name,'variable')+')',realm);
const output=join(import.meta.dirname,'null-reference-feature.mjs');await build({stdin:{contents:'export {BaseEvaluator,parseBaseExpression} from "./client/bases-expression";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});const {BaseEvaluator,parseBaseExpression:parse}=await import(pathToFileURL(output).href);
const file={path:'Test.md',name:'Test.md',basename:'Test',extension:'md',stat:{ctime:1,mtime:1,size:1},properties:{},tags:[],links:[]};
const box=value=>value===null?realm.bW.value:typeof value==='number'?new realm.EW(value):new realm.CW(value),leaf=value=>({getValue:()=>box(value)}),plain=value=>value===realm.bW.value?null:value.data;
const cases=[];
for(const op of ['<','>','<=','>='])for(const[a,b]of [[null,3],[3,null],[null,null],[2,3]]){const expression=JSON.stringify(a)+' '+op+' '+JSON.stringify(b),native=plain(new realm.VK(op,leaf(a),leaf(b)).getValue({})),evaluator=new BaseEvaluator(file,file,new Map(),new Map(),{remaining:1000},1),actual=evaluator.evaluate(parse(expression));assert.equal(actual,native,expression);cases.push({expression,native,slopsidian:actual,matched:true});}
for(const[op,a,b]of [['+',null,2],['-',2,null],['*',null,2],['/',2,null],['%',null,2],['+',null,null],['+','prefix',null],['+',null,'suffix']]){const expression=JSON.stringify(a)+' '+op+' '+JSON.stringify(b),native=plain(new realm.HK(op,leaf(a),leaf(b)).getValue({})),evaluator=new BaseEvaluator(file,file,new Map(),new Map(),{remaining:1000},1),actual=evaluator.evaluate(parse(expression));assert.equal(actual,native,expression);cases.push({expression,native,slopsidian:actual,matched:true});}
const native=plain(new realm.zK(leaf(null)).getValue({})),actual=new BaseEvaluator(file,file,new Map(),new Map(),{remaining:1000},1).evaluate(parse('-null'));assert.equal(actual,native);cases.push({expression:'-null',native,slopsidian:actual,matched:true});
const report={status:'passed',sourceFingerprint:(await coreVerificationInputs(root)).sourceFingerprint,kind:'Unmodified original comparison/arithmetic/negation getValue methods on explicit null and same-typed primitive operands with synthetic value/AST wrappers. Not a complete native parser, type-coercion or application comparison.',reference:provenance(),cases};
await writeFile(join(import.meta.dirname,process.argv[2]??'native-null-values.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,cases:cases.length}));
