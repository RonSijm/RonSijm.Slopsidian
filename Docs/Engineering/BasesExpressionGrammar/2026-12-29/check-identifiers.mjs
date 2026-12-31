import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {root} from './native-source.mjs';
const observations=[];for(const name of ['native-identifier-ranges.json','native-identifier-astral-ranges.json']){const bytes=await readFile(join(import.meta.dirname,name));observations.push({name,sha256:createHash('sha256').update(bytes).digest('hex'),report:JSON.parse(bytes)});}
const outfile=join(import.meta.dirname,'identifier-feature.mjs');await build({stdin:{contents:'export {parseBaseExpression} from "./client/bases-expression";',resolveDir:root},outfile,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});const {parseBaseExpression:parse}=await import(pathToFileURL(outfile).href);
const ranges=key=>observations.flatMap(o=>o.report[key].ranges),start=ranges('start'),continuation=ranges('continuation'),contains=(ranges,code)=>ranges.some(([a,b])=>code>=a&&code<=b),failures=[];
let checks=0,matched=0;const digest=createHash('sha256');
for(let code=0;code<=1114111;code++){const character=String.fromCodePoint(code);for(const[prefix,expected]of [['',contains(start,code)],['a',contains(continuation,code)]]){let actual=false;try{const ast=parse(prefix+character);actual=ast.type==='name'&&ast.name===prefix+character;}catch{}checks++;if(actual===expected)matched++;else failures.push({code,prefix,expected,actual});digest.update(Buffer.from([Number(expected),Number(actual)]));}}
assert.equal(checks,2228224);const result={status:checks===matched?'passed':'failed',sourceFingerprint:(await coreVerificationInputs(root)).sourceFingerprint,kind:'Public implementation parser compared with original-grammar PK/FK single-character identifier observations for every code point U+0000..U+10FFFF in initial and continuation position, including unpaired BMP surrogates. This proves these character-class observations, not arbitrary expression/type/application parity.',checks,matched,bitPairsSha256:digest.digest('hex'),observations:observations.map(({name,sha256,report})=>({name,sha256,checks:report.checks,reference:report.reference})),failures};await writeFile(join(import.meta.dirname,process.argv[2]??'identifier-comparison.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,checks,matched,failures:failures.slice(0,12)}));if(result.status!=='passed')process.exitCode=1;
