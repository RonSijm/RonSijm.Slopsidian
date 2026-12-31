import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),dir=join(import.meta.dirname,'candidate-1'),source=JSON.parse(await readFile(join(dir,'source.json'),'utf8')),baseline=JSON.parse(await readFile(join(import.meta.dirname,'baseline.json'),'utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
assert.deepEqual(await coreVerificationInputs(root),source);
const commands=[],files=[];async function anchor(path){const b=await readFile(path);const item={path,bytes:b.length,sha256:sha(b)};files.push(item);return b}
for(const[group,count]of[['preflight',3],['builds',3],['full',2]]){const records=JSON.parse(await anchor(join(dir,group+'-commands.json')));assert.equal(records.length,count);for(const r of records){assert.equal(r.exitCode,0);assert.equal(r.signal,null);assert.equal(r.sourceFingerprint,source.sourceFingerprint);commands.push(r);await anchor(join(dir,r.label+'.log'))}}
assert.equal(new Set(commands.map(r=>r.label)).size,8);const suites=[];
for(const[label,expected]of[['default-tests',20328],['github-tests',56]]){const text=await readFile(join(dir,label+'.log'),'utf8'),counts={};for(const key of['tests','pass','fail','cancelled','skipped','todo']){const matches=[...text.matchAll(new RegExp('^ℹ '+key+' (\\d+)\\r?$','gm'))];assert.equal(matches.length,1);counts[key]=Number(matches[0][1])}assert.equal(counts.tests,expected);assert.equal(counts.pass,expected);for(const key of['fail','cancelled','skipped','todo'])assert.equal(counts[key],0);suites.push({label,...counts})}
for(const entry of baseline.compilerInputs){const b=await readFile(join(root,entry.path));assert.equal(b.length,entry.bytes);assert.equal(sha(b),entry.sha256)}
for(const entry of baseline.preservedReceipts){const b=await readFile(join(root,entry.path));assert.equal(b.length,entry.bytes);assert.equal(sha(b),entry.sha256)}
const report={schemaVersion:1,status:'passed',sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,commands,suites,totalTests:suites.reduce((n,s)=>n+s.tests,0),compilerInputsUnchanged:baseline.compilerInputs.length,preservedReceipts:baseline.preservedReceipts.length,files};
await writeFile(join(import.meta.dirname,'quality-gates.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,commands:commands.length,tests:report.totalTests,priorReceipts:report.preservedReceipts}));
