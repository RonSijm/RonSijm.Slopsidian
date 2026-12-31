import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';

const scope=import.meta.dirname,docs=resolve(scope,'../..'),repository=resolve(docs,'../../../..');
const bytes=path=>readFile(path),read=async path=>JSON.parse((await readFile(path,'utf8')).replace(/^\ufeff/,''));
const sha=value=>createHash('sha256').update(value).digest('hex'),normalized=value=>sha(value.toString('utf8').replaceAll('\r\n','\n'));
const manifest=await read(join(scope,'manifest.json'));
assert.equal(manifest.schemaVersion,1);assert.equal(manifest.issue,'Slopsidian-6rz.5.2.4');
assert.equal(manifest.candidate,'candidate-5');assert.equal(manifest.current.sourceFingerprint,'a30d390eaed979d75d9599660e994cc8cee4634777cc9a158e7ae3461f3d852a');assert.equal(manifest.current.sourceInputs,1335);
assert.equal(new Set(manifest.files.map(e=>e.path)).size,manifest.files.length);
for(const file of manifest.files){
 assert.ok(!file.path.startsWith('/')&&!/^[a-z]:/i.test(file.path)&&!file.path.includes('\\')&&!file.path.split('/').includes('..'));
 const content=await bytes(join(docs,file.path));assert.equal(content.length,file.bytes,file.path+' length');assert.equal(sha(content),file.sha256,file.path+' hash');
}
const before=await read(join(docs,manifest.before.report)),current=await read(join(docs,manifest.current.report));
const beforeSource=await read(join(docs,manifest.before.source)),currentSource=await read(join(docs,manifest.current.source));
for(const[model,expected]of [[beforeSource,manifest.before.sourceFingerprint],[currentSource,manifest.current.sourceFingerprint]])assert.equal(sha(JSON.stringify(model.sources)),expected);
assert.equal(before.sourceFingerprint,beforeSource.sourceFingerprint);assert.equal(current.sourceFingerprint,currentSource.sourceFingerprint);assert.equal(currentSource.sources.length,manifest.current.sourceInputs);
const ids=['initial-missing','file-recovery','file-owner-reset','getFile-recover','getFile-reset','getFile-missing','getFile-malformed','persistent-snapshot'];
assert.equal(before.status,'failed');assert.equal(before.before,true);assert.equal(current.status,'passed');assert.equal(current.before,false);
assert.deepEqual(before.checks.map(e=>e.id),ids);assert.deepEqual(current.checks.map(e=>e.id),ids);assert.ok(current.checks.every(e=>e.status==='passed'));
assert.deepEqual(before.checks.filter(e=>e.status==='failed').map(e=>e.id),ids.filter(id=>!['initial-missing','getFile-missing'].includes(id)));
const seed=await read(join(docs,manifest.fixture)),expectedSeed=seed.map(([path,text])=>({path,bytes:Buffer.byteLength(text),sha256:sha(text)}));
for(const[name,report]of [['before',before],['current',current]]){
 assert.equal(report.assetIdentity.sourceFingerprint,report.sourceFingerprint);assert.deepEqual(report.probes.results.map(e=>e.id),ids);assert.deepEqual(report.seed,expectedSeed);
 assert.deepEqual(report.probes.retained,expectedSeed.filter(e=>e.path!=='.obsidian/app.json'));assert.equal(report.probes.retained.length,31);assert.equal(report.probes.temporaryTypesRetained,false);
 for(const result of report.probes.results)if(result.expected)assert.equal(sha(result.expected.raw),result.expected.version);
 const session=report.session;assert.equal(session.status,'passed');assert.equal(session.host,'browser');
 for(const key of ['consoleErrors','exceptions','dialogs'])assert.deepEqual(session[key],[]);
 assert.equal(session.shutdown.acknowledged,true);assert.equal(session.shutdown.exited,true);assert.equal(session.shutdown.forced,false);assert.equal(session.shutdown.deadlineHit,false);
 assert.equal(session.windows.count,1);assert.equal(session.windows.show,0);assert.equal(session.windows.focus,0);
 for(const window of session.windows.states){assert.equal(window.isVisible,false);assert.equal(window.isFocused,false);assert.equal(window.events.show,0);assert.equal(window.events.focus,0)}
 const audit=session.errorLogAudit;assert.equal(audit.status,'passed');assert.equal(audit.includesFinalTeardown,true);assert.equal(audit.records,0);assert.equal(audit.expected,0);assert.deepEqual(audit.unexpected,[]);
 const journal=await bytes(join(docs,manifest[name].journal));assert.equal(journal.length,0);assert.equal(sha(journal),audit.sha256);
 assert.deepEqual(await read(join(docs,manifest[name].session)),session);
}
const results=new Map(current.probes.results.map(e=>[e.id,e]));
assert.equal(results.get('initial-missing').document.version,null);assert.deepEqual(results.get('initial-missing').document.data,{});
for(const id of ['file-recovery','getFile-recover']){const r=results.get(id);assert.equal(r.nativeError.name,id.startsWith('file')?'NotReadableError':'NotFoundError');assert.equal(r.result.status,'fulfilled');assert.deepEqual(r.result.document.data,r.expected.data);assert.equal(r.result.document.version,sha(r.expected.raw));assert.deepEqual(r.cacheAfterRequest.value,r.expected.data.futureConfigurationRead)}
for(const id of ['file-owner-reset','getFile-reset']){const r=results.get(id);assert.equal(r.ownerChanged,true);assert.equal(r.result.status,'rejected');assert.equal(r.result.error.message,'The vault changed while reading its configuration.');assert.equal(r.cacheAfterRequest.status,'rejected')}
for(const[id,status]of [['getFile-missing',404],['getFile-malformed',422],['persistent-snapshot',409]]){const r=results.get(id);assert.equal(r.result.status,'rejected');assert.equal(r.result.error.status,status);assert.deepEqual(r.cacheAfterRequest.value,r.before.futureConfigurationRead)}
assert.equal(results.get('getFile-malformed').physical,results.get('getFile-malformed').expected.raw);
assert.equal(results.get('persistent-snapshot').calls,2);assert.equal(results.get('persistent-snapshot').nativeErrors.length,2);assert.ok(results.get('persistent-snapshot').nativeErrors.every(e=>e.name==='NotReadableError'));
for(const r of results.values())if(r.current){assert.deepEqual(r.current.data,r.expected.data);assert.equal(r.current.version,sha(r.expected.raw))}
assert.deepEqual(JSON.parse(current.probes.physicalApp.replace(/^\ufeff/,'')),results.get('getFile-reset').expected.data);
for(const source of manifest.sources){const content=await bytes(join(docs,source.copy)),model=source.kind==='before'?beforeSource:currentSource;assert.equal(normalized(content),model.sources.find(e=>e.path===source.original).sha256);assert.equal(normalized(content),source.normalizedSha256)}
for(const pair of manifest.identicalPrograms)assert.deepEqual(await bytes(join(docs,pair.before)),await bytes(join(docs,pair.current)));
const context=manifest.executionContextComparison;assert.ok(context);
const execution=await read(join(docs,context.metadata)),startup=await read(join(docs,context.report)),startupSession=await read(join(docs,context.session)),startupHost=(await bytes(join(docs,context.host))).toString('utf8');
assert.equal(execution.candidate,'candidate-5');assert.equal(execution.sourceFingerprint,current.sourceFingerprint);assert.equal(execution.failedCollection,'preferences-configuration-runtime-current-3');assert.equal(execution.acceptedCollection,'preferences-configuration-runtime-current-4');assert.match(execution.failedExecution,/use_default/);assert.match(execution.acceptedExecution,/require_escalated/);
assert.equal(startup.status,'failed');assert.equal(startup.sourceFingerprint,current.sourceFingerprint);assert.deepEqual(startup.checks,[]);assert.match(startup.error,/Runtime\.enable: Target crashed/);assert.equal(startupSession.status,'failed');assert.equal(startupSession.mode,'background');assert.match(startupSession.error,/Runtime\.enable: Target crashed/);assert.match(startupHost,/GPU process exited unexpectedly: exit_code=-1073741515/);assert.match(startupHost,/"isVisible":false,"isFocused":false/);assert.match(startupHost,/"show":0,"hide":0,"focus":0,"blur":0/);
assert.equal((await bytes(join(docs,context.journal))).length,0);assert.equal(startupSession.shutdown,undefined);assert.equal(startupSession.errorLogAudit,undefined);
for(const pair of context.programs)assert.deepEqual(await bytes(join(docs,pair.failed)),await bytes(join(docs,pair.current)));
assert.equal(sha(await bytes(join(docs,context.programs.find(pair=>pair.current.endsWith('executed-preferences-configuration-runtime.mjs')).current))),execution.producerSha256);assert.equal(sha(await bytes(join(docs,context.programs.find(pair=>pair.current.endsWith('executed-preferences-configuration-probes.mjs')).current))),execution.probesSha256);
const release=await read(join(docs,manifest.build.releaseManifest)),published=await read(join(docs,manifest.build.publishedCore));
assert.equal(release.source.coreVerificationInputs,current.sourceFingerprint);assert.equal(release.sourceUnchangedDuringBuild,true);assert.equal(published.sourceFingerprint,current.sourceFingerprint);
for(const result of manifest.testLogs){const log=(await bytes(join(docs,result.path))).toString('utf8');for(const[key,value]of Object.entries(result.counts)){const matches=[...log.matchAll(new RegExp('\\b'+key+' (\\d+)\\r?$','gm'))];assert.equal(matches.length,1);assert.equal(Number(matches[0][1]),value)}}
assert.equal((await bytes(join(docs,manifest.typecheck))).length,0);
const original=await read(join(docs,manifest.originalFailure.report));assert.equal(original.status,'failed');assert.equal(original.hosts.opfs.session.consoleErrors.length,3);assert.equal(original.hosts.opfs.session.status,'failed');
const originalJournal=(await bytes(join(docs,manifest.originalFailure.journal))).toString('utf8').trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));assert.equal(originalJournal.length,2);assert.ok(originalJournal.every(e=>e.source==='notification'&&e.error.message.includes('Browser filesystem NotFoundError')));
if(process.argv.includes('--check-source'))for(const source of manifest.sources.filter(e=>e.kind==='current'))assert.equal(normalized(await bytes(join(repository,source.original))),source.normalizedSha256,source.original);
if(process.argv.includes('--check-build'))for(const artifact of manifest.build.externalArtifacts){const content=await bytes(join(repository,artifact.path));assert.equal(content.length,artifact.bytes,artifact.path);assert.equal(sha(content),artifact.sha256,artifact.path)}
console.log(JSON.stringify({status:'verified',issue:manifest.issue,sourceFingerprint:current.sourceFingerprint,sourceInputs:currentSource.sources.length,evidenceFiles:manifest.files.length,beforeRequirementsFailed:6,currentRequirementsPassed:8,whollyHiddenWindows:2,unchangedOpfsSeedsPerHost:31,normalAcknowledgedUnforcedShutdowns:2,completeEmptyErrorAudits:2,sameProbeAndAssertionSources:true,sourceChecked:process.argv.includes('--check-source'),buildArtifactsChecked:process.argv.includes('--check-build'),scope:'Rehashes durable evidence and validates retained runtime/byte/version/owner/error outcomes; does not execute a new application/test run or prove deployment.'}));
