import assert from 'node:assert/strict';
import {writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {nativeEvaluate,reference} from './native-runtime.mjs';
import {root} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const output=join(import.meta.dirname,'metadata-sorting-counterexample-feature.mjs');await build({stdin:{contents:'export {BaseEvaluator,parseBaseExpression} from "./client/bases-expression";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});const api=await import(pathToFileURL(output).href),properties={items:[{label:'z'},{label:'a'}]},before=JSON.stringify(properties),file={path:'Example.md',name:'Example.md',basename:'Example',extension:'md',properties,tags:[],links:[],stat:{ctime:1,mtime:2,size:3}},cases=[];
for(const expression of ['items.sort()','items.map(value).sort()','items.slice(0).sort()']){const native=nativeEvaluate(expression,properties),actual=new api.BaseEvaluator(file,file,new Map(),new Map([[file.path,file]]),{remaining:100000},Date.parse('2026-12-29T12:00:00Z')).evaluate(api.parseBaseExpression(expression));cases.push({expression,native,slopsidian:actual,matched:JSON.stringify(native)===JSON.stringify(actual)});}
assert.equal(cases[0].matched,false);assert.equal(cases[1].matched,true);assert.equal(cases[2].matched,false);assert.equal(JSON.stringify(properties),before);
const source=await coreVerificationInputs(root),result={status:'remaining-work demonstrated',accepted:false,sourceFingerprint:source.sourceFingerprint,bundleSha256:createHash('sha256').update(await readFile(output)).digest('hex'),kind:'Original shallow lazy SW metadata wrapping differs from materialized AW values in sorting. Unmodified original compiled grammar/PK/FK/AST/registry/value/operation bodies with the finite raw frame and installed parser adapter; not original host/application acceptance.',reference:reference(),cases,inputsUnchanged:true};await writeFile(join(import.meta.dirname,'metadata-sorting-counterexample.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,sourceFingerprint:result.sourceFingerprint,cases}));
