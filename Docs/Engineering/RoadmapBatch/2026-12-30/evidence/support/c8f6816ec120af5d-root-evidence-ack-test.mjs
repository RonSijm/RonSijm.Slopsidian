import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {auditSession,sha} from './root-evidence-lib.mjs';
const root=resolve(import.meta.dirname,'../..'),cases=[];
async function fixture(path){const file=join(import.meta.dirname,path,'session/session.json'),logFile=join(import.meta.dirname,path,'session/host.log'),session=JSON.parse(await readFile(file,'utf8')),raw=await readFile(logFile,'utf8');return{session,raw,descriptor:{file,log:logFile,windows:session.windows.count},store(value=session,log=raw){return{json:async p=>{assert.equal(p,file);return value},bytes:async p=>p===logFile?Buffer.from(log):readFile(p)}}};}
for(const path of ['advanced-current-2/readonly','apps-1/readonly','restart-1/opfs','bases-main-c2-1/browser']){const f=await fixture(path);assert.notEqual(f.session.shutdown.requestError,null);await auditSession(root,f.store(),f.descriptor,f.session);cases.push({path,kind:'real normal target-closed quit',accepted:true});}
const original=await fixture('advanced-current-2/readonly');
for(const[name,change,logChange]of[
 ['foreign nonce',s=>{s.shutdown.requestError=s.shutdown.requestError.replace(/SLOPSIDIAN_QUIT [a-f0-9-]+/,'SLOPSIDIAN_QUIT 00000000-0000-0000-0000-000000000000')},s=>s],
 ['unrelated CDP request',s=>{s.shutdown.requestError='Owned CDP target closed: Runtime.evaluate; owned expression: app.saveAll()'},s=>s],
 ['missing raw acknowledgement',()=>{},s=>s.replace(/^WEB_QUIT_ACK .*\r?\n/gm,'')],
 ['foreign raw trace nonce',()=>{},s=>s.replace(/("nonce":")[a-f0-9-]+(".*"phase":"ack-flushed")/,'$100000000-0000-0000-0000-000000000000$2')],
 ['unclosed target',()=>{},s=>s.replace(/^WEB_QUIT_TRACE .*"phase":"contents-destroyed".*\r?\n/gm,'')],
 ['forced exit',s=>{s.shutdown.forced=true},s=>s],
 ['early exit',s=>{s.shutdown.early=true},s=>s],
 ['missed deadline',s=>{s.shutdown.deadlineHit=true},s=>s],
]){const value=structuredClone(original.session);change(value);await assert.rejects(auditSession(root,original.store(value,logChange(original.raw)),original.descriptor,value),name);cases.push({name,rejected:true});}
const current=await readFile(join(import.meta.dirname,'root-evidence-lib.mjs'),'utf8'),start=current.indexOf('  if (session.host === "browser" && session.shutdown.requestError !== null) {'),end=current.indexOf('  const prefix = session.host',start);assert.ok(start>0&&end>start);
const before=current.slice(0,start)+current.slice(end),restored=before.replace('["advanced", "folding", "bookmarks-apps", "bookmarks-restart", "bookmarks-epochs", "files", "bases"]','["advanced", "folding", "bookmarks-apps", "bookmarks-restart", "bookmarks-epochs", "files"]').replace('assert.equal(session.shutdown.committed, true);\n','assert.equal(session.shutdown.committed, true); assert.equal(session.shutdown.requestError, null);\n');
assert.equal(sha(Buffer.from(restored)),'cf3d97382d9d389e422ec2e4fb6f9939790e7a75c7b5eb05d2bc5338688f9e73');const revisions=join(import.meta.dirname,'root-evidence-revisions');await mkdir(revisions);await writeFile(join(revisions,'lib-v1.mjs'),restored,{flag:'wx'});await writeFile(join(revisions,'lib-v2.mjs'),current,{flag:'wx'});
const report={status:'passed',scope:'Evidence verifier compatibility only; no application, build, source or tracker mutations. Controlled transport close is accepted only with the exact owned nonce/raw ACK/trace and all existing normal-exit/window/error gates.',before:sha(Buffer.from(restored)),after:sha(Buffer.from(current)),changes:['Allow explicit current Bases family','Bind only exact acknowledged quit target-close transport result; retain every other request error as refusal'],cases};await writeFile(join(import.meta.dirname,'root-evidence-verifier-revision.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:'passed',positive:4,rejected:8,lib:report.after}));
