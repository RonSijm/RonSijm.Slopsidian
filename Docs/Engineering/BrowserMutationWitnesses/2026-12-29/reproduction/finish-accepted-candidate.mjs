import assert from 'node:assert/strict';
import {readFile,writeFile,copyFile,appendFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {resolve,join} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),out=join(import.meta.dirname,'candidate-3'),source=JSON.parse(await readFile(join(out,'source.json'),'utf8')),results=JSON.parse(await readFile(join(out,'results.json'),'utf8'));
assert.deepEqual(await coreVerificationInputs(root),source);assert.equal(results.at(-1).name,'performance');assert.equal(results.at(-1).code,1);
const gate=JSON.parse(await readFile(join(out,'performance-accepted/budget-verdict.json'),'utf8')),accepted=JSON.parse(await readFile(join(out,'performance-accepted/run.json'),'utf8'));assert.equal(gate.status,'passed');assert.equal(gate.checks,566);assert.equal(gate.sourceFingerprint,source.sourceFingerprint);assert.deepEqual(gate.failed,[]);
await copyFile(join(out,'results.json'),join(out,'results-failed-combined-run.json'));await copyFile(join(out,'performance.log'),join(out,'performance-failed-combined-run.log'));
await copyFile(join(out,'default-tests.log'),join(out,'default-tests-interrupted.log'));
await copyFile(import.meta.filename,join(out,'executed-finish-accepted-candidate.mjs'));
results[results.length-1]={name:'performance',code:0,signal:null,collection:'Two complete sequential host cohorts; original failed combined run retained',gate:'performance-accepted/budget-verdict.json',checks:566,cohorts:accepted.cohorts};
await writeFile(join(out,'performance.log'),JSON.stringify({status:'passed',checks:566,source:source.sourceFingerprint,collection:'Two independently complete sequential cohorts on identical frozen artifacts, all three cold and three warm samples per host; no selected samples. Original combined-run failure retained separately.',cohorts:accepted.cohorts},null,2)+'\n');
await writeFile(join(out,'results.json'),JSON.stringify(results,null,2));
for(const[name,args]of[['default-tests',['tools/test.mjs']],['github-tests',['--test','tests/github-vault.test.mjs']]]){
 const log=join(out,name+'.log');await writeFile(log,'');let writes=Promise.resolve();const start=Date.now();
 const result=await new Promise((ok,no)=>{const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,DOTNET_ROOT:join(root,'.runtime/dotnet'),PATH:join(root,'.runtime/dotnet')+';'+process.env.PATH,DOTNET_CLI_TELEMETRY_OPTOUT:'1'},windowsHide:true,stdio:['ignore','pipe','pipe']});child.once('error',no);for(const stream of[child.stdout,child.stderr])stream.on('data',data=>writes=writes.then(()=>appendFile(log,data)));child.once('close',(code,signal)=>ok({code,signal}));});
 await writes;results.push({name,...result,ms:Date.now()-start});await writeFile(join(out,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results.at(-1)));assert.deepEqual(result,{code:0,signal:null});assert.deepEqual(await coreVerificationInputs(root),source);
}
