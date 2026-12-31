import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
import {definition,provenance,root} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const regression=process.argv.includes('--candidate-4'),actual=await import(pathToFileURL(join(import.meta.dirname,regression?'link-identity-candidate-4-feature.mjs':'native-values-feature.mjs')).href);
const realm=vm.createContext({});vm.runInContext('globalThis.m=(child,parent)=>{Object.setPrototypeOf(child,parent);child.prototype=Object.create(parent.prototype);Object.defineProperty(child.prototype,"constructor",{value:child,writable:true,configurable:true})};',realm);
for(const name of ['gW','wW','kW','CW','BW'])realm[name]=vm.runInContext('('+await definition(name,'variable')+')',realm);realm.ET=vm.runInContext('('+await definition('ET','function')+')',realm);
const one={path:'One/Target.md'},two={path:'Two/Target.md'},state={same:false,missing:false},app={metadataCache:{getFirstLinkpathDest:(_path,source)=>state.missing?null:source==='One/Note.md'||state.same?one:two}},a=new realm.BW(app,'Target','One/Note.md',new realm.CW('A')),b=new realm.BW(app,'Target','Two/Note.md',new realm.CW('B'));
const current={path:'Test.md',name:'Test.md',basename:'Test',extension:'md',properties:{},types:{},tags:[],links:[],stat:{ctime:1,mtime:2,size:3}},evaluator=new actual.BaseEvaluator(current,current,new Map(),new Map(),{remaining:10000},1),left=evaluator.evaluate(actual.parseBaseExpression('link("Target","A")')),right=evaluator.evaluate(actual.parseBaseExpression('link("Target","B")')),cases=[];
for(const name of ['different resolved files','same resolved file','both unresolved']){
 state.same=name==='same resolved file';state.missing=name==='both unresolved';
 const expected=realm.gW.looseEquals(a,b),observed=actual.baseLooseEqual(left,right,{resolve:value=>state.missing?null:value===left||state.same?one:two});assert.equal(expected,name!=='different resolved files');cases.push({name,native:expected,slopsidian:observed,matched:observed===expected});
}
const report={status:cases.every(c=>c.matched)?'passed':'failed',sourceFingerprint:regression?'2f4242c7b3c515e0c5a9e5af73e69884149e25bba05d5cc827665b6f657f8f57':(await coreVerificationInputs(root)).sourceFingerprint,kind:'Unmodified original LinkValue and shared equality bodies with a finite source-sensitive resolver. Equivalent actual comparison callback binds each actual value to its resolved file. Not full original parser/app/resolver acceptance.',reference:provenance(),cases,total:cases.length,matched:cases.filter(c=>c.matched).length};
await writeFile(join(import.meta.dirname,process.argv[2]??'link-identity-final.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,total:report.total,matched:report.matched}));if(report.status!=='passed')process.exitCode=1;
