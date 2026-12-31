import assert from 'node:assert/strict';
import {readFile,readdir,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const campaign=import.meta.dirname,root=resolve(campaign,'../..'),hash=b=>createHash('sha256').update(b).digest('hex');
const json=async p=>JSON.parse(await readFile(p,'utf8'));
const fingerprint='b8487c4d600d116df411153efee9f30e9930a9ce89d64cc897c09d6aeeea2f7b',driver='e578a979ed237e7fa9cd17d2b5b4bdff176106b9387cb117dfb5b68307506154';
const results=[];
for(const[host,label]of[['native','bases-creation-native-7'],['opfs','bases-creation-opfs-2']]){
 const dir=join(campaign,label),path=join(dir,'report.json'),r=await json(path),s=r.session;
 assert.equal(r.status,'passed');assert.equal(r.role,'bases');assert.equal(r.host,host);assert.equal(r.sourceFingerprint,fingerprint);assert.equal(r.sourceInputs,1404);
 assert.equal(r.collectorSha256,driver);assert.equal(hash(await readFile(join(dir,'executed-collector.mjs'))),driver);
 assert.equal(r.checks.length,19);assert.equal(r.created.length,8);assert.equal(r.captures.length,9);
 assert.equal(r.inventory.originalFiles,19);assert.equal(r.inventory.actual.length,29);assert.equal(r.inventory.expectedFiles,28);assert.equal(r.inventory.ownedAdded.length,1);assert.equal(r.inventory.ownedAdded[0].path,'.obsidian/vault-dotnet-workspace.json');
 assert.equal(s.status,'passed');assert.deepEqual(s,await json(join(dir,'session/session.json')));assert.deepEqual(s.exceptions,[]);assert.deepEqual(s.consoleErrors,[]);assert.deepEqual(s.dialogs,[]);
 assert.equal(s.shutdown.forced,false);assert.equal(s.shutdown.exited,true);assert.equal(s.shutdown.deadlineMs,10000);
 if(host==='native'){assert.ok(s.shutdown.elapsedMs<10000);assert.deepEqual(s.exit,{exitCode:0,signal:null})}
 else {assert.equal(s.shutdown.acknowledged,true);assert.equal(s.shutdown.committed,true);assert.equal(s.shutdown.deadlineHit,false);assert.equal(s.shutdown.requestError,null);const final=s.shutdown.timeline.at(-1);assert.equal(final.phase,'process-exited');assert.equal(final.exitCode,0);assert.ok(final.elapsedMs<10000)}
 assert.equal(s.windows.count,2);for(const w of s.windows.states){assert.equal(w.isVisible,false);assert.equal(w.isFocused,false);assert.equal(w.events.show,0);assert.equal(w.events.focus,0)}
 assert.equal(s.errorLogAudit.status,'passed');assert.equal(s.errorLogAudit.records,0);assert.equal(s.errorLogAudit.includesFinalTeardown,true);for(const p of[s.errorLogAudit.path,...s.errorLogAudit.nativePaths])assert.equal((await readFile(p)).length,0,p);
 const paths=new Set();for(const[i,c]of r.created.entries()){
  assert.ok(!paths.has(c.path));paths.add(c.path);assert.equal(c.preAckReceipt.attempted,false);assert.equal(c.preAckReceipt.document,null);
  assert.equal(c.postAck.receipt.completed,true);assert.equal(c.postAck.receipt.attempted,true);assert.equal(c.postAck.receipt.document.file.path,c.path);
  assert.equal(c.postAck.calls.length,1);assert.equal(c.postAck.acks.length,1);assert.equal(c.postAck.calls[0].path,c.path);assert.equal(c.postAck.calls[0].text,c.content);assert.equal(c.postAck.acks[0].path,c.path);
  assert.equal(c.postAck.acks[0].version,c.postAck.receipt.document.version);assert.equal(c.postAck.receipt.document.content,c.content);assert.equal(c.postAck.receipt.document.hasBom,false);
  const b=await readFile(join(dir,'created-'+(i+1)+'.md'));assert.equal(b.toString('utf8'),c.content);assert.equal(b.length,c.bytes);assert.equal(hash(b),c.sha256);
  const actual=r.inventory.actual.find(x=>x.path===c.path);assert.deepEqual(actual,{path:c.path,bytes:c.bytes,sha256:c.sha256});
 }
 assert.equal(r.created[0].path,'Rows/Untitled 2.md');assert.equal(r.created[3].path,'Untitled 2.md');assert.equal(r.created[4].path,'Templates/Untitled 1.md');
 assert.match(r.created[1].content,/linked-draft/);assert.match(r.created[2].content,/inline-draft/);assert.match(r.created[3].content,/9007199254740993/);assert.match(r.created[3].content,/negative: -0/);assert.match(r.created[3].content,/keep: null/);assert.equal(r.created[3].content.includes('TEMPLATE BODY'),false);
 assert.ok(r.witnesses.length>15);for(const w of r.witnesses)assert.ok(Object.values(w.checks).every(v=>v===true),w.key+' '+w.phase);
 assert.deepEqual(r.refusals.map(x=>x.reason),['assigned-type','query','owner']);for(const x of r.refusals){assert.equal(x.receipt.attempted,false);assert.equal(x.receipt.document,null)}
 assert.ok(r.operations.some(x=>x.name==='saved containing source refuses'&&x.errorExpected&&x.result.error));assert.ok(r.operations.some(x=>x.name==='acknowledged review replay refuses'&&x.errorExpected&&x.result.error));
 assert.equal(r.popoutRealm.modal,true);assert.equal(r.popoutRealm.main,false);assert.ok(r.operations.some(x=>x.name==='retired realm create refuses'&&x.errorExpected&&x.result.error));
 for(const c of r.captures){const b=await readFile(c.path);assert.equal(b.subarray(1,4).toString(),'PNG');assert.ok(b.length<8*1024*1024)}
 if(host==='native'){
  const found=[];async function walk(dir=''){for(const e of await readdir(join(r.fixture,dir),{withFileTypes:true})){assert.equal(e.isSymbolicLink(),false);const p=(dir?dir+'/':'')+e.name;if(e.isDirectory())await walk(p);else{const b=await readFile(join(r.fixture,p));found.push({path:p,bytes:b.length,sha256:hash(b)})}}}await walk();found.sort((a,b)=>a.path.localeCompare(b.path));assert.deepEqual(found,r.postcloseInventory.actual);assert.deepEqual(found,r.inventory.actual);
 }
 results.push({host,report:path,reportSha256:hash(await readFile(path)),groups:r.checks.length,creates:r.created.length,windows:s.windows.count,witnesses:r.witnesses.length,rawFiles:r.inventory.actual.length,normalShutdown:true});
}
const actors=await json(join(campaign,'bases-owned-actors-exit-c2.json'));assert.equal(actors.status,'verified-absent');assert.deepEqual(actors.live,[]);
const original=await json(join(root,'.runtime/continuation-bases-2026-12-30c/.runtime/creation-surfaces/native-new-current-final.json'));assert.equal(original.status,'matched');assert.equal(original.matches,85);assert.equal(original.results.length,85);
const packet=await json(join(root,'.runtime/continuation-bases-2026-12-30c/.runtime/creation-surfaces/frozen-delta/delta-manifest.json'));
for(const row of packet.entries){const b=await readFile(join(root,row.path));assert.equal(b.length,row.bytes,row.path);assert.equal(hash(b),row.rawSha256,row.path)}
const helpers=await json(join(campaign,'bases-controlled-helpers-c2.json'));assert.equal(helpers.driverSha256,driver);
for(const row of [...helpers.files,...helpers.externalPackages,helpers.lockfile]){const b=await readFile(row.path);assert.equal(b.length,row.bytes,row.path);assert.equal(hash(b),row.sha256,row.path)}console.log(JSON.stringify({status:'verified',issue:'Slopsidian-dej.22.7',sourceFingerprint:fingerprint,sourceInputs:1404,driverSha256:driver,groups:38,creates:16,windows:4,nativeReferenceMatches:85,results,limits:['C2 runtime epoch is preserved; final broad build/source acceptance remains Root-owned.','OPFS raw bytes are the executed handle inventory and exact callback assertions retained by the source-pinned collector; Node fixture is only a seed mirror.','ReadOnly is an explicit controlled model state in otherwise writable hosts, not a physical read-only mount.','Five earlier native collector failures and one failed sandbox absence query remain excluded; no normal acceptance is inferred for them.','Original85 uses selected supplied1.12.7 methods with declared ports, not a booted original app or all-platform equivalence.']}));
