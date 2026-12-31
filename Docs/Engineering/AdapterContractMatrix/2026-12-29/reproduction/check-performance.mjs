import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {measurePerformance} from '../../tools/measure-performance.mjs';
import {checkPerformance} from '../../tools/check-performance-budgets.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),candidate=join(import.meta.dirname,process.argv[2]??'candidate-3'),out=join(candidate,'performance');await mkdir(out);await copyFile(import.meta.filename,join(out,'executed-check-performance.mjs'));
const source=JSON.parse(await readFile(join(candidate,'source.json'),'utf8'));assert.deepEqual(await coreVerificationInputs(root),source);
const work=(await readFile(join(candidate,'package.log'),'utf8')).match(/^PACKAGE_WORK (.+)\r?$/m)?.[1]?.trim();assert.ok(work);
const run={status:'running',sourceFingerprint:source.sourceFingerprint,startedAt:new Date().toISOString(),phase:'measure actual frozen artifacts'},save=()=>writeFile(join(out,'run.json'),JSON.stringify(run,null,2)+'\n');await save();
try{
  const measured=await measurePerformance({manifestPath:join(work,'out/release-manifest.json'),output:join(out,'measurement'),webOutput:join(candidate,'published-web'),notes:5000,coldRuns:3,warmRuns:3,hosts:['native','browser']});assert.equal(measured.status,'measured');run.phase='evaluate unchanged policy';await save();
  const gate=await checkPerformance({reportPath:join(out,'measurement/report.json'),output:join(out,'budget-verdict.json')});assert.equal(gate.status,'passed');run.gate={status:gate.status,checks:gate.checks,failed:gate.failed};assert.deepEqual(await coreVerificationInputs(root),source);run.status='passed';
}catch(error){run.status='failed';run.error=error.stack;process.exitCode=1;console.error(error.stack)}finally{run.completedAt=new Date().toISOString();await save();console.log(JSON.stringify({status:run.status,source:source.sourceFingerprint,gate:run.gate,output:out}))}
