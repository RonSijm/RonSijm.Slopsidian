import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {readZipEntries} from '../../tools/release/zip.mjs';

const root=resolve(import.meta.dirname,'../..'),docs=join(root,'Docs/Engineering/ConfigFolderAndReferences/2026-12-30a');
const output=process.argv[2];assert.match(output??'',/^readonly-verification-[1-9][0-9]*\.json$/);
const sha=b=>createHash('sha256').update(b).digest('hex'),read=path=>readFile(join(docs,path)),json=async path=>JSON.parse(await read(path));
const manifestBytes=await read('evidence/manifest.json'),m=JSON.parse(manifestBytes);
assert.equal(m.schemaVersion,1);const origins=new Map();
for(const a of m.artifacts){
 assert.ok(a.path&&!isAbsolute(a.path)&&!a.path.split(/[\\/]/).includes('..'));const bytes=await read(a.path);assert.equal(bytes.length,a.bytes,a.path);assert.equal(sha(bytes),a.sha256,a.path);
 const key=resolve(root,a.origin).toLowerCase();if(origins.has(key))assert.equal(origins.get(key).sha256,a.sha256);origins.set(key,a);
}
assert.equal(new Set(m.artifacts.map(a=>a.path.toLowerCase())).size,m.artifacts.length);
const model=await json(m.source.manifest),archive=await json(m.source.archiveReceipt);assert.deepEqual(await coreVerificationInputs(root),model);
assert.equal(model.sourceFingerprint,m.source.fingerprint);assert.equal(model.sources.length,m.source.inputs);assert.equal(archive.sourceFingerprint,model.sourceFingerprint);
assert.equal(sha(await read(m.source.zip)),archive.sha256);const zipped=await readZipEntries(join(docs,m.source.zip));assert.equal(zipped.length,model.sources.length);
for(const entry of archive.entries){const member=zipped.find(e=>e.name===entry.path),current=await readFile(join(root,entry.path));assert.ok(member,entry.path);assert.equal(member.sha256,entry.sha256);assert.equal(member.size,entry.bytes);assert.equal(sha(current),member.sha256);assert.equal(sha(current.toString('utf8').replaceAll('\r\n','\n')),model.sources.find(e=>e.path===entry.path)?.sha256);}

const required={preflight:['typecheck','ui-build','debug-build'],builds:['package','publish-web','verify-web'],full:['default-tests','github-tests']};
for(const [group,labels]of Object.entries(required)){const commands=await json(m.commands[group]);assert.deepEqual(commands.map(c=>c.label),labels);for(const command of commands){assert.equal(command.exitCode,0,command.label);assert.equal(command.signal,null);assert.equal(command.sourceFingerprint,model.sourceFingerprint);}}
const totals={};
for(const suite of m.tests){
 const log=(await read(suite.log)).toString('utf8'),counts={};
 for(const field of ['tests','pass','fail','cancelled','skipped','todo']){const matches=[...log.matchAll(new RegExp('^(?:# |ℹ )'+field+' ([0-9]+)\\r?$','gm'))];assert.equal(matches.length,1,suite.id+':'+field);counts[field]=Number(matches[0][1]);}
 assert.deepEqual(counts,suite.counts);assert.ok(counts.tests>0);assert.equal(counts.pass,counts.tests);for(const field of ['fail','cancelled','skipped','todo'])assert.equal(counts[field],0);totals[suite.id]=counts.tests;
}
assert.deepEqual(Object.keys(totals).sort(),['default','github']);assert.equal(m.distinctTests,totals.default+totals.github);
const packageProof=await json(m.packageVerification);assert.equal(packageProof.status,'verified');assert.equal(packageProof.sourceFingerprint,model.sourceFingerprint);assert.equal(packageProof.sourceInputs,model.sources.length);

for(const app of m.applications){const report=await json(app.report);assert.equal(report.status,'passed',app.id);assert.equal(report.sourceFingerprint,model.sourceFingerprint);assert.equal(report.sourceInputs,model.sources.length);assert.ok(app.sessionIds.length>0);}
let windows=0;
for(const entry of m.sessions){
 const session=await json(entry.report);assert.equal(session.status,'passed');
 assert.equal(session.shutdown.exited,true);assert.equal(session.shutdown.forced,false);assert.ok(session.shutdown.deadlineMs<=10000);
 if(session.exit){assert.equal(session.exit.exitCode,0);assert.equal(session.exit.signal,null);assert.ok(session.shutdown.elapsedMs<=session.shutdown.deadlineMs);}
 else {const shutdown=session.shutdown,timeline=shutdown.timeline;assert.equal(shutdown.committed,true);assert.equal(shutdown.acknowledged,true);assert.equal(shutdown.early,false);assert.equal(shutdown.deadlineHit,false);assert.equal(shutdown.requestError,null);assert.equal(shutdown.drain.drained,true);assert.equal(shutdown.drain.preparedClose,true);assert.deepEqual(timeline.map(e=>e.phase),['drain-started','drain-finished','request-dispatched','acknowledged','process-exited']);assert.equal(timeline.at(-1).exitCode,0);assert.equal(timeline.at(-1).signal,null);assert.ok(timeline.at(-1).elapsedMs<=shutdown.deadlineMs);}
 for(const field of ['exceptions','consoleErrors','dialogs'])assert.deepEqual(session[field],[]);
 const states=(await read(entry.log)).toString('utf8').split(/\r?\n/).filter(line=>/^(?:SMOKE|WEB_SMOKE)_WINDOW_STATE /.test(line)).map(line=>JSON.parse(line.slice(line.indexOf(' ')+1)));
 assert.deepEqual(states,session.windows.states);const ids=new Set(states.map(s=>s.id));assert.equal(ids.size,session.windows.count);assert.ok(ids.size>0);windows+=ids.size;
 for(const s of states){assert.equal(s.isVisible,false);assert.equal(s.isFocused,false);assert.equal(s.events.show,0);assert.equal(s.events.focus,0);}
 for(const id of ids){const owned=states.filter(s=>s.id===id);assert.equal(owned[0].reason,'created');assert.equal(owned.at(-1).reason,'closed');assert.equal(owned.at(-1).destroyed,true);}
 assert.equal(session.errorLogAudit.status,'passed');assert.equal(session.errorLogAudit.records,0);assert.equal(session.errorLogAudit.includesFinalTeardown,true);assert.deepEqual(session.errorLogAudit.unexpected,[]);
 for(const origin of [session.errorLogAudit.path,...session.errorLogAudit.nativePaths]){const a=origins.get(resolve(root,origin).toLowerCase());assert.ok(a,'Missing durable error journal '+origin);assert.equal((await read(a.path)).length,0);}
}
for(const image of m.images){assert.equal(image.reviewed,true);assert.ok(image.caption&&image.inspection);const bytes=await read(image.path);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.ok(bytes.readUInt32BE(16)>0&&bytes.readUInt32BE(20)>0);}
assert.equal(m.preservedReceipts.length,30);for(const receipt of m.preservedReceipts)assert.equal(sha(await readFile(join(root,receipt.path))),receipt.sha256,receipt.path);

const git=args=>execFileSync('git',args,{cwd:root,windowsHide:true,maxBuffer:32*1024*1024});assert.equal(git(['rev-parse','HEAD']).toString().trim(),m.git.head);assert.equal(git(['diff','--cached','--name-only','-z']).length,0);
const records=bytes=>{const tokens=bytes.toString('utf8').split('\0').filter(Boolean),result=[];for(let i=0;i<tokens.length;i++){let record=tokens[i];if(/^[RC]|^.[RC]/.test(record))record+='\0'+tokens[++i];result.push(record);}return result;};
const before=records(await read(m.git.beforeStatus)),after=new Set(records(git(['status','--porcelain=v1','-z','--untracked-files=all'])));for(const entry of before)assert.ok(after.has(entry),'Preexisting dirty record was lost: '+entry);assert.equal(before.length,m.git.originalDirtyRecords);
assert.deepEqual(await coreVerificationInputs(root),model);
const proof={status:'passed-readonly-verification',sourceFingerprint:model.sourceFingerprint,sourceInputs:model.sources.length,manifestSha256:sha(manifestBytes),durableArtifacts:m.artifacts.length,sourceZipMembers:zipped.length,defaultTests:totals.default,githubTests:totals.github,distinctTests:m.distinctTests,acceptedApplications:m.applications.length,normalSessions:m.sessions.length,hiddenWindows:windows,show:0,focus:0,errors:0,reviewedImages:m.images.length,preservedReceipts:30,originalDirtyRecordsRetained:before.length,gitIndexEmpty:true,noBuildsHostsOrSourceMutations:true};
await writeFile(join(import.meta.dirname,output),JSON.stringify(proof,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(proof));
