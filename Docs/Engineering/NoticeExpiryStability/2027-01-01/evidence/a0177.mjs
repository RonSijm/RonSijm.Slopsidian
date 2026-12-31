import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {resolve,join} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),dir=import.meta.dirname,sha=b=>createHash('sha256').update(b).digest('hex'),exec=promisify(execFile);
const git=async(...args)=>(await exec('git',args,{cwd:root,encoding:'buffer',maxBuffer:256*1024*1024})).stdout;
await mkdir(dir,{recursive:true});
const previous=JSON.parse(await readFile(join(root,'.runtime/roadmap-continuation-2026-12-30d/baseline.json'),'utf8'));
const source=await coreVerificationInputs(root);assert.equal(source.sourceFingerprint,'96a12aec54ba74cdd3b3e2d2d3fccbeec9b5d5952a13cae04806931ac5cde84a');assert.equal(source.sources.length,1419);
const head=(await git('rev-parse','HEAD')).toString().trim();assert.equal(head,'18bd076ba5cb39a49cebc6e6350c417c1cb02061');
const index=await git('diff','--cached','--binary'),status=await git('status','--porcelain=v1','-z','--untracked-files=all');assert.equal(index.length,0);
await writeFile(join(dir,'baseline-status.bin'),status,{flag:'wx'});await writeFile(join(dir,'baseline-index.bin'),index,{flag:'wx'});
const raw=[];for(const entry of source.sources){const b=await readFile(join(root,entry.path));raw.push({...entry,rawSha256:sha(b),bytes:b.length});}
const compilerInputs=[];for(const old of previous.compilerInputs){const b=await readFile(join(root,old.path));compilerInputs.push({path:old.path,bytes:b.length,sha256:sha(b)});}
for(const receipt of previous.preservedReceipts){const b=await readFile(join(root,receipt.path));assert.equal(sha(b),receipt.sha256);assert.equal(b.length,receipt.bytes);}
const baseline={createdAt:new Date().toISOString(),source,raw,compilerInputs,git:{head,indexBytes:index.length,statusBytes:status.length,statusSha256:sha(status)},preservedReceipts:previous.preservedReceipts,scope:'Resume .25 Notice expiry stability; preserve the intervening user commit and package-retention edits. Historical D4 evidence remains historical.'};
assert.deepEqual(await coreVerificationInputs(root),source);await writeFile(join(dir,'baseline.json'),JSON.stringify(baseline,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({source:source.sourceFingerprint,inputs:raw.length,head,receipts:previous.preservedReceipts.length,statusBytes:status.length}));
