import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {join,resolve,relative} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {checkPerformance} from '../../tools/check-performance-budgets.mjs';
import {sha256File} from '../../tools/release/zip.mjs';
const root=resolve(import.meta.dirname,'../..'),candidate=join(import.meta.dirname,'candidate-3'),out=join(candidate,'performance-accepted');
const json=async path=>JSON.parse(await readFile(path,'utf8')),source=await json(join(candidate,'source.json'));
assert.deepEqual(await coreVerificationInputs(root),source);
const cohorts={};
for(const host of ['native','browser']){
 const path=join(candidate,'performance-'+host,'measurement/report.json'),report=await json(path);
 assert.equal(report.status,'measured');assert.equal(report.sourceFingerprint,source.sourceFingerprint);assert.deepEqual(Object.keys(report.hosts),[host]);assert.equal(report.hosts[host].samples.length,6);
 assert.equal(report.hosts[host].samples.filter(s=>s.kind==='cold').length,3);assert.equal(report.hosts[host].samples.filter(s=>s.kind==='warm').length,3);
 assert.equal(report.fixtureBefore.originalBytesExact,true);assert.deepEqual(report.fixtureAfter,report.fixtureBefore);
 for(const sample of report.hosts[host].samples){assert.equal(sample.normalExit,true);assert.equal(sample.shutdown.forced,false);assert.equal(sample.windows.show,0);assert.equal(sample.windows.focus,0);assert.equal(sample.errorLogAudit.status,'passed');assert.equal(sample.errorLogAudit.includesFinalTeardown,true);assert.deepEqual(sample.errorLogAudit.unexpected,[]);}
 cohorts[host]={report,path,sha256:await sha256File(path)};
}
for(const field of ['schemaVersion','sourceFingerprint','sourceInputs','packageManifestPath','packageManifestSha256','package','environment','fixture','bundles','limits','fixtureBefore','fixtureAfter','webOutput'])assert.deepEqual(cohorts.native.report[field],cohorts.browser.report[field],field+' must match across whole cohorts');
const report={...cohorts.native.report,startedAt:[cohorts.native.report.startedAt,cohorts.browser.report.startedAt].sort()[0],completedAt:[cohorts.native.report.completedAt,cohorts.browser.report.completedAt].sort().at(-1),hosts:{native:cohorts.native.report.hosts.native,browser:cohorts.browser.report.hosts.browser},httpCache:cohorts.browser.report.httpCache,collectionMode:'Two sequential, independently complete host cohorts on identical frozen artifacts and unchanged workloads. No selected samples; each host includes all three cold and three warm runs, original-byte verification and normal teardown.',cohortReports:Object.entries(cohorts).map(([host,value])=>({host,path:relative(root,value.path).replaceAll('\\','/'),sha256:value.sha256}))};
await mkdir(out);await copyFile(import.meta.filename,join(out,'executed-merge.mjs'));await writeFile(join(out,'measurement.json'),JSON.stringify(report,null,2)+'\n');
const gate=await checkPerformance({reportPath:join(out,'measurement.json'),output:join(out,'budget-verdict.json')});
await writeFile(join(out,'run.json'),JSON.stringify({status:gate.status,sourceFingerprint:source.sourceFingerprint,gate:{status:gate.status,checks:gate.checks,failed:gate.failed},cohorts:report.cohortReports,completedAt:new Date().toISOString()},null,2)+'\n');
console.log(JSON.stringify({status:gate.status,checks:gate.checks,failed:gate.failed,source:source.sourceFingerprint,out}));assert.equal(gate.status,'passed');assert.equal(gate.checks,566);assert.deepEqual(gate.failed,[]);assert.deepEqual(await coreVerificationInputs(root),source);
