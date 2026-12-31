import assert from 'node:assert/strict';
import {readFile,writeFile,lstat,realpath,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve,relative,isAbsolute,extname} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';

const campaign=import.meta.dirname,root=resolve(campaign,'../..'),directory=join(campaign,'menu-current-4');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),json=async path=>JSON.parse((await readFile(path,'utf8')).replace(/^\ufeff/,''));
const source=await json(join(campaign,'candidate-2/source.json'));
assert.equal(source.sourceFingerprint,'b8487c4d600d116df411153efee9f30e9930a9ce89d64cc897c09d6aeeea2f7b');
assert.equal(source.sources.length,1404);assert.deepEqual(await coreVerificationInputs(root),source);
const reportPath=join(directory,'report.json'),report=await json(reportPath);
assert.equal(report.status,'passed');assert.equal(report.mode,'current');assert.equal(report.sourceFingerprint,source.sourceFingerprint);assert.equal(report.sourceInputs,1404);
assert.equal(report.driverSha256,'676cc9b5d7b29bc40be214e6c85568a4f8448c2ca994f4ea3becb8efaf941c70');
assert.equal(sha(await readFile(join(directory,'executed-menu-validation.mjs'))),report.driverSha256);
assert.deepEqual(await readFile(join(directory,'executed-menu-validation.mjs')),await readFile(join(campaign,'menu-current-3/executed-menu-validation.mjs')));
const files=[],byPath=new Map(),sessions=[],images=[],excluded=[];
function kind(path){const extension=extname(path).toLowerCase();return extension==='.json'?'json':['.mjs','.ts','.cjs','.js'].includes(extension)?'script':extension==='.png'?'screenshot':['.md','.txt'].includes(extension)?'raw-fixture':'log'}
async function add(id,path,extra={}){
 path=resolve(path);const child=relative(root,path);assert.ok(child&&!child.startsWith('..')&&!isAbsolute(child),'Local owned artifact: '+path);
 if(byPath.has(path))return byPath.get(path);
 assert.match(id,/^[a-z0-9][a-z0-9-]*$/);assert.ok(!files.some(file=>file.id===id));
 const stat=await lstat(path);assert.ok(stat.isFile()&&!stat.isSymbolicLink());assert.ok(stat.size<=8*1024*1024);assert.equal((await realpath(path)).toLowerCase(),path.toLowerCase());
 const bytes=await readFile(path),entry={id,path,role:'menus',kind:kind(path),sha256:sha(bytes),bytes:bytes.length,...extra};
 files.push(entry);byPath.set(path,entry);return entry;
}
const reviews={
 'source-wiki':'Actually inspected actual Source wiki-glyph menu: Open in new tab, Open to the right, Edit link, Rename and the contributed file row are readable; complete menu and icons fit the viewport. The normal menu overlay covers part of its source glyph. Native-only system rows are visible only in the native capture.',
 'source-external':'Actually inspected Source external-link menu: default-browser, Edit link, Copy URL and the contributed URL row are readable with icons and no clipped principal controls. Delivery is the declared owned recording port, never the OS clipboard or an external browser.',
 'live-preview-tag':'Actually inspected actual Live Preview tag menu: Edit tag and shared paragraph/insert/clipboard rows fit and are readable. The menu overlay partly covers the underlying tag, as expected for this interaction.',
 'live-preview-footref':'Actually inspected actual Live Preview footref menu: Delete footnote and reference is fully readable, with its complete shared menu inside the viewport.',
 'edit-tag-selection':'Actually inspected the selected tag text Menu/Ω in Source. The hashtag is excluded; the surrounding saved source and definition remain visible. Exact selection and unchanged CRLF bytes are separately asserted by the raw workflow.',
 'copy-url-feedback':'Actually inspected the ordinary success text URL copied to your clipboard at bottom right. It follows only the fixture-owned recording clipboard write. On OPFS it partially overlaps the separate offline-app installation status, while the message and editor remain readable.',
 'rename-dialog-cancel':'Actually inspected the real target-file Rename dialog, selected Target.md, checked link-update choice and Cancel/commit controls. All principal text and actions are readable. The still-live prior Copy URL notice is visibly below the dialog actions and does not obstruct them.',
 'renamed-target-incoming-links':'Actually inspected real Renamed destination and both rewritten incoming Source wiki links beside the unrelated dirty Peer. Both panes and dirty status are visible. A normal prior Copy URL notice remains at bottom right. Exact reverse-rename and byte restoration are separate raw assertions.',
 'rename-refused-dirty-source':'Actually inspected the expected dirty-reference refusal: the complete message naming Owner.md, fixed Renamed.md path, checked link-update choice and dialog actions are readable. Source and independent Peer dirty states remain visible behind the dialog.',
 'footnote-deleted-source':'Actually inspected the Source after the one-action footref/definition removal while the independent dirty Peer remains active in the right pane. Remaining source text and dirty indicators are readable; exact editor/session/history/focus witnesses are in the raw check.',
 'footnote-one-undo':'Actually inspected one Undo restoring the clicked footref and complete definition while the independent dirty Peer remains visible. Raw assertions separately prove the original CRLF bytes and source/peer identity, selection and history.',
 'reading-original-anchor':'Actually inspected the shared file menu on the retained original Reading anchor. The processor clone and raw HTML anchor remain visible as separate negative controls. The normal prior Copy URL notice sits at bottom right, outside the menu and principal text.',
 'narrow-token-menu':'Actually inspected the unedited 420×900 capture. The full token menu, icons and principal labels fit without clipping in the intended theme. The long raw HTML/source line can overflow horizontally underneath; the footer and full document are not claimed to be a complete responsive-layout comparison.'
};
let groups=0,windows=0;
for(const provider of['native','opfs']){
 const host=report.hosts[provider],session=host.session,hostDirectory=join(directory,provider),hostLog=join(hostDirectory,'session/host.log'),log=await readFile(hostLog,'utf8');
 assert.equal(host.status,'passed');assert.equal(host.checks.length,24);assert.equal(host.captures.length,13);
 assert.equal(host.finalSourceMarker,source.sourceFingerprint);assert.deepEqual(session,await json(join(hostDirectory,'session/session.json')));
 assert.equal(session.host,provider==='native'?'native':'browser');assert.equal(session.status,'passed');
 for(const field of['exceptions','consoleErrors','dialogs'])assert.deepEqual(session[field],[]);
 assert.deepEqual(host.boundary.forbidden,[]);assert.deepEqual(host.boundary.externalFetches,[]);assert.deepEqual(host.externalRequests,[]);
 assert.equal(session.shutdown.forced,false);assert.equal(session.shutdown.exited,true);assert.equal(session.shutdown.deadlineMs,10000);
 if(provider==='native'){assert.deepEqual(session.exit,{exitCode:0,signal:null});assert.ok(session.shutdown.elapsedMs<10000);assert.match(log,new RegExp('ELECTRON_HOST_PID '+session.pid+'(?:\\r?\\n|$)'));}
 else{
  assert.equal(session.shutdown.requestError,null);assert.equal(session.shutdown.acknowledged,true);assert.equal(session.shutdown.committed,true);assert.equal(session.shutdown.early,false);assert.equal(session.shutdown.deadlineHit,false);assert.equal(session.shutdown.drain.drained,true);assert.equal(session.shutdown.drain.preparedClose,true);
  const exit=session.shutdown.timeline.find(entry=>entry.phase==='process-exited');assert.equal(exit.exitCode,0);assert.equal(exit.signal,null);assert.ok(exit.elapsedMs<10000);
  const acknowledgements=[...log.matchAll(/^WEB_QUIT_ACK ([a-f0-9-]+)$/gm)];assert.equal(acknowledgements.length,1);
  const traces=log.split(/\r?\n/).filter(line=>line.startsWith('WEB_QUIT_TRACE ')).map(line=>JSON.parse(line.slice(15))),nonce=acknowledgements[0][1];
  assert.ok(traces.every(trace=>trace.nonce===nonce));for(const phase of['request-accepted','ack-flushed','process-exit','contents-destroyed'])assert.ok(traces.some(trace=>trace.phase===phase));
  assert.deepEqual(traces.at(-1).windows,[]);assert.deepEqual(traces.at(-1).contents,[]);
  assert.deepEqual(host.opfs,{files:8,originalBytesExact:true,sameDirectory:true});
 }
 assert.equal(session.errorLogAudit.status,'passed');assert.equal(session.errorLogAudit.records,0);assert.equal(session.errorLogAudit.expected,0);assert.equal(session.errorLogAudit.includesFinalTeardown,true);assert.deepEqual(session.errorLogAudit.unexpected,[]);
 assert.equal(session.windows.count,1);assert.equal(session.windows.show,0);assert.equal(session.windows.focus,0);
 for(const state of session.windows.states){assert.equal(state.isVisible,false);assert.equal(state.isFocused,false);assert.equal(state.events.show,0);assert.equal(state.events.focus,0)}assert.ok(session.windows.states.some(state=>state.destroyed));
 const inspectionIds=[];
 for(const[index,capture]of host.captures.entries()){
  assert.ok(reviews[capture.id]);const bytes=await readFile(capture.path);assert.equal(sha(bytes),capture.sha256);assert.equal(bytes.length,capture.bytes);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  const image=await add('menus-c2-'+provider+'-'+capture.id,capture.path,{caption:'Synthetic local C2 '+(provider==='native'?'native dark':'genuine OPFS/WASM light')+': '+capture.caption.replace(/^Synthetic local \w+ current: /,''),review:reviews[capture.id],reviewed:true,report:reportPath,capturePointer:'/hosts/'+provider+'/captures/'+index+'/path',sourceFingerprint:source.sourceFingerprint});images.push(image);inspectionIds.push(image.id);
 }
 const journals=[session.errorLogAudit.path,...session.errorLogAudit.nativePaths];
 for(const[index,path]of journals.entries()){assert.equal((await readFile(path)).length,0);await add('menus-c2-'+provider+'-journal-'+index,path,{scope:'Actual unchanged complete final-teardown journal; zero bytes, zero diagnostic exceptions.'})}
 for(const[name,path]of[['session',join(hostDirectory,'session/session.json')],['host-log',hostLog]])await add('menus-c2-'+provider+'-'+name,path);
 sessions.push({id:'menus-c2-'+provider,host:session.host,provider,report:reportPath,reportPointer:'',sourcePointer:'/sourceFingerprint',checksPointer:'/hosts/'+provider+'/checks',sessionPointer:'/hosts/'+provider+'/session',standaloneSession:join(hostDirectory,'session/session.json'),hostLog,rawJournals:journals,groups:host.checks.length,windows:session.windows.count,inspectionIds});
 groups+=host.checks.length;windows+=session.windows.count;
}
assert.equal(groups,48);assert.equal(windows,2);assert.equal(images.length,26);
const owner=await json(join(directory,'owner-exit.json'));assert.equal(owner.status,'verified-owned-actors-absent');assert.equal(owner.querySucceeded,true);assert.deepEqual(owner.records,[]);
const backend=Number(/^DOTNET_HOST_PID (\d+)$/m.exec(await readFile(join(directory,'native/session/host.log'),'utf8'))?.[1]);
assert.deepEqual(owner.ownedPids,[report.hosts.native.session.pid,backend,report.hosts.opfs.session.pid]);
for(const seed of report.seed){const bytes=await readFile(join(report.hosts.native.fixture,seed.path));assert.equal(sha(bytes),seed.sha256);assert.equal(bytes.length,seed.bytes)}
assert.equal((await readFile(join(report.hosts.native.fixture,'Missing note.md'))).length,0);

for(const[name,path]of[
 ['report',reportPath],['executed-collector',join(directory,'executed-menu-validation.mjs')],['executed-runtime',join(directory,'executed-runtime.json')],['labels',join(directory,'native-menu-labels.json')],['owner-exit',join(directory,'owner-exit.json')],['driver-log',join(campaign,'menu-current-4-driver.log')],['collector',join(campaign,'menu-validation.mjs')],['review-helper',import.meta.filename],['hidden-session',join(root,'.runtime/roadmap-next-2026-12-30/hidden-session.mjs')]
])await add('menus-c2-'+name,path);
for(const name of['Owner.md','Target.md','Peer.md','Missing note.md','.obsidian/app.json'])await add('menus-c2-native-saved-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),join(report.hosts.native.fixture,name),{scope:'Actual final owned native bytes, original seeded bytes checked exact; Missing note is the additionally acknowledged empty file.'});

const beforeDirectory=join(campaign,'menu-before-1'),beforePath=join(beforeDirectory,'report.json'),before=await json(beforePath),beforeReview=await json(join(beforeDirectory,'review.json'));
assert.equal(before.status,'passed');assert.equal(before.sourceFingerprint,'48b2424b9cc48a7c04bdbdf1df695185be31225a275928753f886e83bb110429');assert.equal(before.sourceInputs,1389);assert.equal(beforeReview.reportSha256,sha(await readFile(beforePath)));assert.equal(beforeReview.reviewedImages.length,12);
for(const review of beforeReview.reviewedImages){assert.equal(review.reviewed,true);const host=before.hosts[review.provider],index=host.captures.findIndex(capture=>capture.id===review.id);assert.ok(index>=0);assert.equal(host.captures[index].sha256,review.sha256);const entry=await add('menus-before-'+review.provider+'-'+review.id,review.path,{caption:'Historical C4 before epoch48b: '+review.caption,review:review.review,reviewed:true,report:beforePath,capturePointer:'/hosts/'+review.provider+'/captures/'+index+'/path',sourceFingerprint:before.sourceFingerprint,scope:'Reviewed before screenshot only; excluded from final C2 acceptance groups/windows/capture counts.'});assert.equal(entry.sha256,review.sha256)}
for(const[name,path]of[['report',beforePath],['review',join(beforeDirectory,'review.json')],['collector',join(beforeDirectory,'executed-menu-validation.mjs')],['runtime',join(beforeDirectory,'executed-runtime.json')],['owner-exit',join(beforeDirectory,'owner-exit-query-2.json')]])await add('menus-before-'+name,path,{scope:'Historical verified before epoch48b; not final C2 acceptance.'});
for(const provider of['native','opfs']){const session=before.hosts[provider].session;for(const[name,path]of[['session',join(beforeDirectory,provider,'session/session.json')],['host-log',join(beforeDirectory,provider,'session/host.log')],...([session.errorLogAudit.path,...session.errorLogAudit.nativePaths].map((path,index)=>['journal-'+index,path]))])await add('menus-before-'+provider+'-'+name,path,{scope:'Historical complete before session, normal teardown and raw journals; not final C2 acceptance.'})}

for(const attempt of[1,2,3]){
 const failedDirectory=join(campaign,'menu-current-'+attempt),failedPath=join(failedDirectory,'report.json'),failed=await json(failedPath);assert.equal(failed.status,'failed');assert.equal(failed.sourceFingerprint,'61eacbf679be5bb13e4f8e4a4b5ca4acc68f0b34e737d9d98f93f6a96ed3f35a');
 const reason=attempt===1?'Collector preparation used an initially inactive background tab, so actual glyph geometry was unavailable. No product defect inferred.':attempt===2?'Collector attempted the unsupported editorOptions setter instead of the real Editor Settings switch. Prior groups remain intermediate.':'Real C1 same-pane SaveGate product failure after acknowledged create and source save. Corrected by exact receipt handoff, red/same-test green and final C2 actual replay. Failed cleanup is never normal acceptance.';
 const artifacts=[];
 async function failedAdd(id,path){const entry=await add('menus-excluded-c1-'+attempt+'-'+id,path,{scope:'EXCLUDED C1 failed attempt; '+reason});artifacts.push(entry.path)}
 for(const[name,path]of[['report',failedPath],['collector',join(failedDirectory,'executed-menu-validation.mjs')],['runtime',join(failedDirectory,'executed-runtime.json')],['owner-exit',join(failedDirectory,'owner-exit.json')],['session',join(failedDirectory,'native/session/session.json')],['host-log',join(failedDirectory,'native/session/host.log')]])await failedAdd(name,path);
 for(const entry of await readdir(join(failedDirectory,'native/session'),{withFileTypes:true}))if(entry.isFile()&&entry.name.endsWith('errors.jsonl'))await failedAdd('central-error-journal',join(failedDirectory,'native/session',entry.name));
 const hostLog=await readFile(join(failedDirectory,'native/session/host.log'),'utf8'),nativePaths=[...hostLog.matchAll(/^ERROR_LOG (.+)$/gm)].map(match=>match[1].trim());
 for(const[index,path]of nativePaths.entries())await failedAdd('native-error-journal-'+index,path);
 if(attempt===3){
  const failure=await json(join(failedDirectory,'failure-disposition.json'));assert.equal(failure.acceptedFeature,false);assert.equal(failure.normalShutdownAccepted,false);assert.equal(failure.actual.passedGroupsBeforeFailure,18);
  await failedAdd('disposition',join(failedDirectory,'failure-disposition.json'));await failedAdd('disposition-script',join(failedDirectory,'failure-disposition.mjs'));await failedAdd('disposition-log',join(failedDirectory,'failure-disposition.log'));
  for(const entry of failure.sourceAnchors){const id=entry.path.replace(/[^a-z0-9]+/gi,'-').toLowerCase();await failedAdd('source-'+id,entry.preserved);assert.equal(sha(await readFile(entry.preserved)),entry.rawSha256)}
  for(const name of['Owner.md','Target.md','Peer.md','Missing note.md','.obsidian/app.json'])await failedAdd('saved-'+name.toLowerCase().replace(/[^a-z0-9]+/g,'-'),join(failedDirectory,'native/fixture',name));
 }
 excluded.push({id:'menus-current-'+attempt,classification:attempt===3?'product':'collector',sourceFingerprint:failed.sourceFingerprint,sourceInputs:failed.sourceInputs,reason,normalAcceptance:false,report:failedPath,artifacts});
}

const regressionDirectory=join(root,'.runtime/continuation-menus-2026-12-30c/.runtime/link-context-real-apply-1'),regression=await json(join(regressionDirectory,'handoff.json'));
assert.equal(regression.status,'verified-focused-regression');assert.equal(regression.checks.at(-1).tests,83);
await add('menus-save-regression-handoff',join(regressionDirectory,'handoff.json'),{scope:'C1 exact real-pipeline red, unchanged same-test green, expanded83 focused tests; parent-owned production correction.'});
for(const[name,entry]of Object.entries(regression.artifacts)){assert.equal(sha(await readFile(entry.path)),entry.sha256);await add('menus-save-regression-'+name.replace(/[^a-z0-9]+/gi,'-').toLowerCase(),entry.path,{scope:'Exact red/green test/source/log revision; pure source-bound regression, not application runtime acceptance.'})}

const review={status:'verified-final-c2-menu-runtime',issue:'Slopsidian-v16.14.23',sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,report:reportPath,reportSha256:sha(await readFile(reportPath)),driverSha256:report.driverSha256,groups,windows,inspectedFinalCaptures:images.length,hosts:Object.fromEntries(Object.entries(report.hosts).map(([provider,host])=>[provider,{groups:host.checks.length,captures:host.captures.length,sourceMarker:host.finalSourceMarker,session:host.session,seedBytes:provider==='native'?host.saved:host.opfs}])),ownedExitProof:join(directory,'owner-exit.json'),images:images.map(({id,path,sha256,caption,review,report,capturePointer})=>({id,path,sha256,caption,review,report,capturePointer,reviewed:true})),
 behavior:['Actual Source/Live Preview token and original Reading-anchor menus use the clicked owner; raw HTML and actual postprocessor clones remain negative controls.','Exact selected1.12.7 labels, actual icons, shared file/url extension callbacks, literal URL copy and native success notice were observed. URL and clipboard delivery use declared owned recording ports.','Real Rename Cancel and commit/reverse act on the target, update incoming Source links and restore exact saved bytes. The affected dirty Source refuses while unrelated dirty Peer state/selection/history remains exact.','One actual footnote deletion plus one Undo preserves original CRLF source and independent dirty Peer.','The same current3 collector now proves ordinary dirty-Source SaveGate and acknowledged missing-note navigation on both final C2 hosts, with exact restored original bytes.','Creation-stage focus preference and explicit opening-stage rules preserve the measured native quirk.'],
 limits:['Supplied original1.12.7 selected component evidence, not full original-runtime/latest-app parity.','readOnly guard is an explicitly declared flag port in writable native/OPFS hosts, not genuine cache-only-provider menu integration.','All contextmenu events are clearly labelled synthetic DOM events at actual CM/text glyph geometry; no physical OS input, clipboard, picker or external URL delivery.','The screenshot set includes normal prior Copy URL notices below principal actions; the420px raw source line and footer are not claimed to be a complete document-responsive-layout comparison.','Historical before48b and failedC1 epochs remain separate; full default C2 validation and tracker decisions remain Root-owned.','Unresolved native shutdown b98.9.2 and blocked adapter child6rz.5.2.5 remain open; the two normal menu exits do not establish that unrelated failure cause.'],
 reproduction:{command:'node .runtime/roadmap-continuation-2026-12-30c/menu-validation.mjs --mode=current --runtime=.runtime/roadmap-continuation-2026-12-30c/runtime-hosts-2.json --output=.runtime/roadmap-continuation-2026-12-30c/<fresh-unique-output> --host=all --root-authorized',requirements:'Existing immutable package/web outputs, new owned synthetic fixture/data/profiles, native then genuine OPFS serial, wholly hidden/unfocused and strict normal10s exit.',beforeDifference:'The before48b collector and fixture precede the alwaysUpdateLinks:true and final interaction additions. The final C2 collector is byte-identical to failedC1current3, not to the full earlier before collector.'}
};
const reviewPath=join(directory,'review.json');await writeFile(reviewPath,JSON.stringify(review,null,2)+'\n',{flag:'wx'});await add('menus-c2-review',reviewPath);
const fragment={schemaVersion:1,role:{id:'menus',status:'verified',sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,child:'Slopsidian-v16.14.23',groups,windows,captures:images.length,scope:'Finite clicked-token/shared context-menu child: actual final C2 hidden native+genuineOPFS, Source/LP/Reading owners, extension rows, real Rename/reverse/dirty refusal, exact Edit spans, footnote Undo, URI targets, focus stages and real same-pane source SaveGate. Historical selected1.12.7 component ports and before/failed epochs remain separate; no broader parent or unresolved shutdown closure.'},files,sessions,excluded,principalImageIds:images.map(image=>image.id),externalEmptyJournals:[],limits:review.limits};
assert.deepEqual(await coreVerificationInputs(root),source);for(const file of files){const bytes=await readFile(file.path);assert.equal(sha(bytes),file.sha256);assert.equal(bytes.length,file.bytes)}
const fragmentPath=join(campaign,'menus-evidence-fragment-c2.json');await writeFile(fragmentPath,JSON.stringify(fragment,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:'verified',sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,groups,windows,reviewedFinalCaptures:images.length,historicalBeforeCaptures:beforeReview.reviewedImages.length,files:files.length,sessions:sessions.length,excluded:excluded.length,review:reviewPath,fragment:fragmentPath,fragmentSha256:sha(await readFile(fragmentPath)),allOwnedWritesStable:true}));
