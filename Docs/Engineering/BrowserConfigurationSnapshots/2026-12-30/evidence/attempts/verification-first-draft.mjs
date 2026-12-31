import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {inputs} from './fixture.mjs';
const dir=import.meta.dirname,root=resolve(dir,'../..'),read=async path=>JSON.parse(await readFile(path,'utf8')),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const beforeName='preferences-configuration-runtime-before-2',currentName='preferences-configuration-runtime-current-1',before=await read(join(dir,beforeName,'report.json')),current=await read(join(dir,currentName,'report.json')),source=await read(join(dir,'candidate-3/source.json'));
assert.equal(current.sourceFingerprint,'319b908fc3744abc38ef8dbed6964bbb5656ee9e7ae67dbb6f510099ebefe7ad');assert.equal(source.sourceFingerprint,current.sourceFingerprint);assert.equal(source.sources.length,1333);assert.deepEqual(await coreVerificationInputs(root),source);
assert.equal(before.sourceFingerprint,'c478732b34dd9999c263936a027524f171ae6ca473fbe823f18b2682ab6b7512');assert.equal(before.before,true);assert.equal(before.status,'failed');assert.equal(current.before,false);assert.equal(current.status,'passed');
const ids=['initial-missing','file-recovery','file-owner-reset','getFile-recover','getFile-reset','getFile-missing','getFile-malformed','persistent-snapshot'];
assert.deepEqual(before.checks.map(e=>e.id),ids);assert.deepEqual(current.checks.map(e=>e.id),ids);assert.ok(current.checks.every(e=>e.status==='passed'));assert.deepEqual(before.checks.filter(e=>e.status==='failed').map(e=>e.id),ids.filter(id=>!['initial-missing','getFile-missing'].includes(id)));
for(const name of [beforeName,currentName]){
 const report=name===beforeName?before:current,s=report.session;assert.equal(report.assetIdentity.sourceFingerprint,report.sourceFingerprint);
 assert.equal(s.status,'passed');assert.equal(s.shutdown.acknowledged,true);assert.equal(s.shutdown.exited,true);assert.equal(s.shutdown.forced,false);assert.equal(s.shutdown.deadlineHit,false);assert.equal(s.windows.count,1);assert.equal(s.windows.show,0);assert.equal(s.windows.focus,0);
 for(const w of s.windows.states){assert.equal(w.isVisible,false);assert.equal(w.isFocused,false);assert.equal(w.events.show,0);assert.equal(w.events.focus,0)}
 for(const key of ['consoleErrors','exceptions','dialogs'])assert.deepEqual(s[key],[]);
 assert.equal(s.errorLogAudit.status,'passed');assert.equal(s.errorLogAudit.includesFinalTeardown,true);assert.equal(s.errorLogAudit.records,0);assert.equal(s.errorLogAudit.expected,0);assert.deepEqual(s.errorLogAudit.unexpected,[]);const journal=await readFile(s.errorLogAudit.path);assert.equal(journal.length,0);assert.equal(sha(journal),s.errorLogAudit.sha256);
 assert.deepEqual(report.probes.results.map(e=>e.id),ids);assert.equal(report.probes.temporaryTypesRetained,false);
 const seed=inputs().map(([path,text])=>({path,bytes:Buffer.byteLength(text),sha256:sha(text)}));assert.deepEqual(report.seed,seed);assert.deepEqual(report.probes.retained,seed.filter(e=>e.path!=='.obsidian/app.json'));assert.equal(report.probes.retained.length,31);
 for(const e of seed){const bytes=await readFile(join(dir,name,'fixture',e.path));assert.equal(bytes.length,e.bytes);assert.equal(sha(bytes),e.sha256)}
 for(const result of report.probes.results)if(result.expected)assert.equal(sha(result.expected.raw),result.expected.version);
}
const artifacts=[];for(const file of ['preferences-configuration-runtime.mjs','preferences-configuration-probes.mjs']){const a=await readFile(join(dir,beforeName,'executed-'+file)),b=await readFile(join(dir,currentName,'executed-'+file));assert.deepEqual(a,b);assert.deepEqual(await readFile(join(dir,file)),b);artifacts.push({file,sha256:sha(b)})}
const records=new Map(current.probes.results.map(e=>[e.id,e]));assert.equal(records.get('initial-missing').document.version,null);assert.deepEqual(records.get('initial-missing').document.data,{});
for(const id of ['file-recovery','getFile-recover']){const r=records.get(id);assert.equal(r.nativeError.name,id.startsWith('file')?'NotReadableError':'NotFoundError');assert.equal(r.result.status,'fulfilled');assert.deepEqual(r.result.document.data,r.expected.data);assert.equal(r.result.document.version,sha(r.expected.raw));assert.deepEqual(r.cacheAfterRequest.value,r.expected.data.futureConfigurationRead)}
for(const id of ['file-owner-reset','getFile-reset']){const r=records.get(id);assert.equal(r.ownerChanged,true);assert.equal(r.result.status,'rejected');assert.equal(r.result.error.message,'The vault changed while reading its configuration.');assert.equal(r.cacheAfterRequest.status,'rejected')}
for(const[id,status]of [['getFile-missing',404],['getFile-malformed',422],['persistent-snapshot',409]]){const r=records.get(id);assert.equal(r.result.status,'rejected');assert.equal(r.result.error.status,status);assert.deepEqual(r.cacheAfterRequest.value,r.before.futureConfigurationRead)}
assert.equal(records.get('getFile-malformed').physical,records.get('getFile-malformed').expected.raw);
const persistent=records.get('persistent-snapshot');assert.equal(persistent.calls,2);assert.equal(persistent.nativeErrors.length,2);assert.ok(persistent.nativeErrors.every(e=>e.name==='NotReadableError'));
for(const result of records.values())if(result.current){assert.deepEqual(result.current.data,result.expected.data);assert.equal(result.current.version,sha(result.expected.raw))}
assert.deepEqual(JSON.parse(current.probes.physicalApp.replace(/^\ufeff/,'')),records.get('getFile-reset').expected.data);
const result={status:'verified',sourceFingerprint:current.sourceFingerprint,sourceInputs:source.sources.length,beforeSourceFingerprint:before.sourceFingerprint,beforeRequirementsFailed:6,currentRequirementsPassed:8,windows:2,show:0,focus:0,unrelatedSeedHashesPerHost:31,physicalFixtureSeedsRehashedPerHost:32,normalAcknowledgedUnforcedShutdowns:2,completeEmptyErrorAudits:2,sameProbeAndAssertionSources:true,artifacts,reports:[beforeName,currentName].map(name=>({path:join(dir,name,'report.json'),sha256:sha(await readFile(join(dir,name,'report.json')))}))};
await writeFile(join(dir,'preferences-configuration-current-verification.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
