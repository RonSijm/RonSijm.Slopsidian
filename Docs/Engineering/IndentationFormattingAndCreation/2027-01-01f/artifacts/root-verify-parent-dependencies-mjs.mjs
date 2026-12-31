import assert from 'node:assert/strict';
import {readFile,lstat,realpath} from 'node:fs/promises';
import {resolve,relative,isAbsolute,dirname,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

export const PARENT_ID='Slopsidian-dej.22';
export const PARENT_ACCEPTANCE='Compare native inference and placement rules, show unambiguous resulting values/filename before creation, preserve exact typed values and conflict/create-only guards, and verify acknowledged-file retention when later ownership changes.';
export const PARENT_REQUIREMENTS=Object.freeze([
  'Compare native inference and placement rules',
  'Show unambiguous resulting values/filename before creation',
  'Preserve exact typed values',
  'Preserve conflict/create-only guards',
  'Verify acknowledged-file retention when later ownership changes',
]);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const inside=(root,path)=>{const part=relative(root,path);return !isAbsolute(part)&&part!=='..'&&!part.startsWith('../')&&!part.startsWith('..\\');};
const pathKey=path=>resolve(path).toLowerCase();
const text=(value,label)=>{assert.equal(typeof value,'string',label);assert.ok(value.trim().length>=12,label+' must be concrete');};
const noGaps=(object,label)=>assert.deepEqual(object.remainingConcreteGaps,[],label+' has unresolved or unspecified gaps');
const epoch=(object,source,label)=>{assert.equal(object.sourceFingerprint,source.sourceFingerprint,label+' source');assert.equal(object.sourceInputs,source.sources.length,label+' inputs');};
const contractFields=object=>Object.fromEntries(['id','title','description','acceptance_criteria'].map(key=>[key,object[key]]));
const groups=[['preflight',['typecheck','ui-build','debug-build']],['builds',['package','publish-web','verify-web']],['full',['default-tests','github-tests']]];
const children={bases:'Slopsidian-dej.22.8',menus:'Slopsidian-v16.14.24',settings:'Slopsidian-v16.15.9'};

/** Read/re-hash only. The optional parent packet is separate from all role fragments,
 * so it can depend on the complete independently verified final batch without a cycle. */
export async function verifyParentDependencies({root,parentAcceptance,source,finalBatchProof,finalBatchProofPath}){
  root=resolve(root);assert.equal(parentAcceptance.id,PARENT_ID);assert.match(source.sourceFingerprint,/^[a-f0-9]{64}$/);assert.ok(Array.isArray(source.sources)&&source.sources.length>0);
  const checked=new Map(),allowedExternal=new Map();
  async function anchor(path){
    path=resolve(root,path);if(!inside(root,path)){const profile=allowedExternal.get(pathKey(path));assert.ok(profile&&inside(profile,path)&&/[\\/]logs[\\/]/i.test(path),'Parent dependency is outside the checkout or verified role log whitelist: '+path);}
    const info=await lstat(path);assert.ok(info.isFile()&&!info.isSymbolicLink(),'Parent dependency must be a regular file: '+path);
    assert.equal(pathKey(await realpath(path)),pathKey(path),'Parent dependency resolves through a link: '+path);
    const bytes=await readFile(path);if(!inside(root,path))assert.equal(bytes.length,0,'Only independently role-whitelisted empty external journals are allowed');const result={path,bytes:bytes.length,sha256:sha(bytes)};
    if(checked.has(pathKey(path)))assert.deepEqual(result,checked.get(pathKey(path)),'Parent input changed during verification');
    checked.set(pathKey(path),result);return{...result,data:bytes};
  }
  const proofBytes=await anchor(parentAcceptance.proof);assert.equal(proofBytes.sha256,parentAcceptance.sha256,'Parent proof raw hash');
  if(parentAcceptance.bytes!==undefined)assert.equal(proofBytes.bytes,parentAcceptance.bytes);
  const proof=JSON.parse(proofBytes.data.toString('utf8').replace(/^\ufeff/,''));
  assert.equal(proof.schemaVersion,2);assert.equal(proof.issue,PARENT_ID);assert.equal(proof.status,'verified-parent-obligations');epoch(proof,source,'Parent proof');
  for(const key of['actualSameCandidateRuntime','fiveObligationsVerified','historicalRemaindersDisposed','independentReviewPassed'])assert.equal(proof[key],true,key);
  noGaps(proof,'Parent proof');assert.equal(proof.referenceVersion,'1.12.7');text(proof.scope,'Parent scope');
  assert.equal(finalBatchProof.status,'verified');epoch(finalBatchProof,source,'Expected final batch');
  // Whitelist only zero-byte journals already owned by a verified role. Ordinary
  // dependencies, proofs and reference artifacts remain checkout-local.
  for(const role of finalBatchProof.roles){const fragmentPath=resolve(root,role.fragment.path);assert.ok(inside(root,fragmentPath));const raw=await anchor(fragmentPath);assert.equal(raw.bytes,role.fragment.bytes,'Parent role fragment dependency bytes');assert.equal(raw.sha256,role.fragment.sha256,'Parent role fragment dependency hash');const fragment=JSON.parse(raw.data.toString('utf8'));for(const entry of fragment.externalEmptyJournals??[]){const path=resolve(entry.path),profile=resolve(entry.ownedProfile);assert.ok(!inside(root,path)&&inside(profile,path)&&/[\\/]logs[\\/]/i.test(path));if(allowedExternal.has(pathKey(path)))assert.equal(allowedExternal.get(pathKey(path)),profile);allowedExternal.set(pathKey(path),profile);}}
  assert.ok(Array.isArray(proof.dependencies)&&proof.dependencies.length>0,'Explicit raw parent dependencies are required');
  const byId=new Map(),byPath=new Map(),dependencies=[];
  for(const entry of proof.dependencies){
    assert.match(entry.id,/^[a-z][a-z0-9.-]*$/);assert.ok(!byId.has(entry.id),'Duplicate parent dependency id: '+entry.id);
    assert.equal(typeof entry.kind,'string');assert.ok(entry.kind);assert.ok(['current','historical','reference','contract'].includes(entry.epoch),'Explicit dependency epoch');
    assert.ok(Number.isSafeInteger(entry.bytes)&&entry.bytes>=0);assert.match(entry.sha256,/^[a-f0-9]{64}$/);
    const actual=await anchor(entry.path);assert.notEqual(pathKey(actual.path),pathKey(proofBytes.path),'Parent proof must not depend on itself');
    if(!inside(root,actual.path)){assert.equal(entry.kind,'external-empty-journal');assert.equal(entry.epoch,'current');assert.equal(entry.bytes,0);assert.equal(entry.sha256,sha(Buffer.alloc(0)));assert.equal(resolve(entry.ownedProfile),allowedExternal.get(pathKey(actual.path)));}
    assert.ok(!byPath.has(pathKey(actual.path)),'Duplicate parent dependency path: '+actual.path);
    assert.equal(actual.bytes,entry.bytes,'Parent dependency bytes: '+entry.id);assert.equal(actual.sha256,entry.sha256,'Parent dependency hash: '+entry.id);
    if(entry.epoch==='current')epoch(entry,source,'Dependency '+entry.id);
    if(entry.epoch==='historical'){assert.match(entry.sourceFingerprint,/^[a-f0-9]{64}$/);assert.ok(Number.isSafeInteger(entry.sourceInputs)&&entry.sourceInputs>0);}
    if(entry.epoch==='reference')assert.equal(entry.referenceVersion,'1.12.7');
    const retained={...entry,path:actual.path};byId.set(entry.id,{...retained,data:actual.data});byPath.set(pathKey(actual.path),retained);dependencies.push(retained);
  }
  const required=new Set(),parsed=new Map();
  const requirePath=(path,label)=>{const entry=byPath.get(pathKey(resolve(root,path)));assert.ok(entry,label+' is not an explicit rehashed parent dependency: '+path);required.add(entry.id);return entry;};
  const currentPath=(path,label)=>{const entry=requirePath(path,label);assert.equal(entry.epoch,'current',label+' must use the final source epoch');return entry;};
  function json(entry){if(!parsed.has(entry.id))parsed.set(entry.id,JSON.parse(byId.get(entry.id).data.toString('utf8').replace(/^\ufeff/,'')));return parsed.get(entry.id);}
  function pointer(object,path){
    assert.equal(typeof path,'string','Evidence pointer must be explicit (empty selects the whole JSON file)');assert.ok(path===''||path.startsWith('/'));
    let value=object;for(const raw of path.split('/').slice(1)){assert.equal(/~(?![01])/u.test(raw),false,'Invalid JSON pointer escape');const key=raw.replaceAll('~1','/').replaceAll('~0','~');assert.ok(value!==null&&typeof value==='object'&&Object.hasOwn(value,key),'Evidence pointer does not exist: '+path);value=value[key];}
    return value;
  }
  function ref(reference,label,{raw=false,current=false}={}){
    assert.ok(reference&&typeof reference==='object'&&!Array.isArray(reference),label+' reference');
    const entry=byId.get(reference.dependencyId);assert.ok(entry,label+' has an unanchored dependencyId');required.add(entry.id);
    if(current)assert.equal(entry.epoch,'current',label+' must use final-source evidence');
    if(raw){assert.equal(reference.pointer,null,label+' raw evidence pointer must be null');return entry;}
    const value=pointer(json(entry),reference.pointer);return{entry,value};
  }
  const evidenceClasses=new Set(['current-runtime','current-source','current-gate','selected-reference','historical','intentional-difference']);
  function evidence(list,label){
    assert.ok(Array.isArray(list)&&list.length>0,label+' needs concrete evidence references');
    for(const item of list){assert.ok(evidenceClasses.has(item.classification),label+' evidence classification');text(item.claim,label+' evidence claim');const raw=item.pointer===null,result=ref(item,label,{raw,current:item.classification.startsWith('current-')});const entry=raw?result:result.entry;if(item.classification==='selected-reference')assert.equal(entry.epoch,'reference');if(item.classification==='historical')assert.ok(['historical','contract'].includes(entry.epoch));}
  }
  function differences(list,label){assert.ok(Array.isArray(list)&&list.length>0,label+' intentional differences must be explicit');const ids=new Set();for(const item of list){assert.equal(typeof item.id,'string');assert.ok(item.id&&!ids.has(item.id));ids.add(item.id);text(item.description,label+' difference');evidence(item.evidence,label+' difference '+item.id);}}
  const originalRef=ref(proof.originalContract,'Original parent contract'),original=originalRef.value;assert.equal(originalRef.entry.epoch,'contract');assert.equal(pathKey(originalRef.entry.path),pathKey(parentAcceptance.original));assert.equal(original.id,PARENT_ID);assert.equal(original.acceptance_criteria,PARENT_ACCEPTANCE);for(const field of['title','description'])text(original[field],'Original '+field);
  const sourceRef=ref(proof.sourceManifest,'Final source manifest',{current:true});assert.deepEqual(sourceRef.value,source,'Parent source manifest differs from the frozen source');
  const batchRef=ref(proof.finalBatch,'Final independent batch',{current:true}),batch=batchRef.value;
  assert.equal(pathKey(batchRef.entry.path),pathKey(finalBatchProofPath));assert.deepEqual(batch,finalBatchProof,'Parent proof must use the final root batch proof');assert.equal(batch.status,'verified');epoch(batch,source,'Final batch');assert.equal(batch.gates.count,8);
  assert.deepEqual(batch.roles.map(role=>role.id).sort(),['bases','menus','settings']);assert.ok(Array.isArray(batch.anchors));
  const batchAnchors=new Map(batch.anchors.map(entry=>[pathKey(entry.path),entry]));
  function boundByBatch(entry,label){const bound=batchAnchors.get(pathKey(entry.path));assert.ok(bound,label+' is absent from the verified final-batch raw anchors');assert.equal(bound.bytes,entry.bytes);assert.equal(bound.sha256,entry.sha256);}
  boundByBatch(sourceRef.entry,'Source manifest');
  const expectedCommands=groups.flatMap(([,names])=>names);assert.equal(batch.gates.commands.length,expectedCommands.length);assert.equal(new Set(batch.gates.commands.map(command=>command.label)).size,expectedCommands.length);assert.deepEqual(batch.gates.commands.map(command=>command.label).sort(),[...expectedCommands].sort());
  for(const command of batch.gates.commands){assert.equal(command.exitCode,0);assert.equal(command.signal,null);assert.equal(command.sourceFingerprint,source.sourceFingerprint);}
  for(const[group,names]of groups){
    const selected=ref(proof.gates?.[group],group+' gate records',{current:true});boundByBatch(selected.entry,group+' gates');assert.equal(selected.value.length,names.length);assert.equal(new Set(selected.value.map(command=>command.label)).size,names.length);assert.deepEqual(selected.value.map(command=>command.label).sort(),[...names].sort());
    const expected=batch.gates.commands.filter(command=>names.includes(command.label));assert.deepEqual([...selected.value].sort((a,b)=>a.label.localeCompare(b.label)),[...expected].sort((a,b)=>a.label.localeCompare(b.label)),group+' gate records must equal the verified batch commands');
    for(const command of selected.value){const log=currentPath(command.log??join(dirname(sourceRef.entry.path),command.label+'.log'),command.label+' raw log');if(batchAnchors.has(pathKey(log.path)))boundByBatch(log,command.label+' log');}
  }
  for(const[label,count]of[['default-tests',batch.gates.defaultTests],['github-tests',batch.gates.githubTests]]){
    const command=batch.gates.commands.find(value=>value.label===label),entry=currentPath(command.log??join(dirname(sourceRef.entry.path),label+'.log'),label);boundByBatch(entry,label+' raw log');const log=byId.get(entry.id).data.toString('utf8'),summary={};
    for(const field of['tests','pass','fail','cancelled','skipped','todo']){const values=[...log.matchAll(new RegExp('^(?:ℹ|#) '+field+' ([0-9]+)\\r?$','gm'))];assert.equal(values.length,1,label+' summary '+field);summary[field]=Number(values[0][1]);}
    assert.equal(summary.tests,count);assert.ok(summary.tests>0);assert.equal(summary.pass,summary.tests);for(const field of['fail','cancelled','skipped','todo'])assert.equal(summary[field],0);
  }
  assert.equal(batch.gates.distinctTests,batch.gates.defaultTests+batch.gates.githubTests);
  const runtime=[];
  function auditJournal(audit,paths,label){assert.equal(audit.status,'passed');assert.equal(audit.records,0);assert.equal(audit.expected,0);assert.equal(audit.includesFinalTeardown,true);assert.deepEqual(audit.unexpected,[]);assert.deepEqual(paths.map(pathKey).sort(),[audit.path,...audit.nativePaths].map(pathKey).sort());for(const path of paths){const entry=currentPath(path,label);boundByBatch(entry,label);assert.equal(entry.bytes,0,'Parent runtime journal is not empty');}}
  for(const role of batch.roles){
    assert.equal(role.status,'verified');epoch(role,source,'Verified '+role.id+' role');assert.equal(role.child,children[role.id]);
    const fragmentEntry=currentPath(role.fragment.path,role.id+' final role fragment');boundByBatch(fragmentEntry,role.id+' fragment');assert.equal(fragmentEntry.sha256,role.fragment.sha256);assert.equal(fragmentEntry.bytes,role.fragment.bytes);const fragment=json(fragmentEntry);assert.equal(fragment.role.id,role.id);assert.equal(fragment.role.status,'verified');epoch(fragment.role,source,'Raw '+role.id+' fragment');
    assert.ok(!fragment.files.some(entry=>pathKey(entry.path)===pathKey(proofBytes.path)),'Parent proof must stay outside the role fragments');
    assert.deepEqual(fragment.sessions.map(session=>session.provider).sort(),(role.id==='settings'?['native','opfs','readonly']:['native','opfs']).sort());
    for(const descriptor of fragment.sessions){
      const reportEntry=currentPath(descriptor.report,role.id+' raw report'),standaloneEntry=currentPath(descriptor.standaloneSession,role.id+' standalone session'),logEntry=currentPath(descriptor.hostLog,role.id+' raw host log');for(const entry of[reportEntry,standaloneEntry,logEntry])boundByBatch(entry,role.id+' runtime');
      const report=json(reportEntry),selected=pointer(report,descriptor.reportPointer??''),session=pointer(selected,descriptor.sessionPointer);assert.equal(report.status,'passed');assert.equal(pointer(selected,descriptor.sourcePointer),source.sourceFingerprint);const provider=role.id==='bases'?report:report.hosts?.[descriptor.provider];assert.ok(provider);assert.equal(provider.provider,descriptor.provider);assert.equal(provider.status,'passed');assert.deepEqual(provider.session,session);assert.deepEqual(session,json(standaloneEntry));assert.equal(session.status,'passed');assert.equal(session.host,descriptor.provider==='native'?'native':'browser');assert.equal(session.shutdown.exited,true);assert.equal(session.shutdown.forced,false);assert.equal(session.shutdown.deadlineMs,10000);
      if(descriptor.provider==='native'){assert.deepEqual(session.exit,{exitCode:0,signal:null});assert.ok(session.shutdown.elapsedMs<10000);}else{assert.equal(session.shutdown.acknowledged,true);assert.equal(session.shutdown.deadlineHit,false);const exited=session.shutdown.timeline.find(item=>item.phase==='process-exited');assert.ok(exited);assert.equal(exited.exitCode,0);assert.equal(exited.signal,null);assert.ok(exited.elapsedMs<10000);}
      for(const field of['exceptions','consoleErrors','dialogs'])assert.deepEqual(session[field],[]);for(const window of session.windows.states){assert.equal(window.isVisible,false);assert.equal(window.isFocused,false);assert.equal(window.events.show,0);assert.equal(window.events.focus,0);}assert.equal(session.windows.show,0);assert.equal(session.windows.focus,0);
      assert.equal(pointer(selected,descriptor.checksPointer??'/checks').length,descriptor.groups);assert.ok(descriptor.groups>0);auditJournal(session.errorLogAudit,descriptor.rawJournals,role.id+' primary journal');
      if(role.id==='bases'){assert.equal(report.host,descriptor.provider);assert.ok(report.inventory?.actual,'Current Base provider inventory is required');if(descriptor.provider==='native')assert.ok(report.postcloseInventory,'Native Base postclose inventory is required');}
      if(role.id==='settings'){
        assert.equal(provider.auxiliaryWindows.length,1);assert.equal(descriptor.auxiliaryAudits.length,1);const auxiliary=descriptor.auxiliaryAudits[0];assert.equal(auxiliary.reportPointer,'/hosts/'+descriptor.provider+'/auxiliaryWindows/0');const value=pointer(report,auxiliary.reportPointer);assert.deepEqual(value,provider.auxiliaryWindows[0]);assert.deepEqual(value.identity,{name:'slopsidian-settings',url:'about:blank',title:'Settings',owner:provider.driverOwner,ownedByMain:true,root:provider.binding.root});assert.equal(value.status,'closed');assert.equal(value.targetRemoved,true);assert.equal(value.controllerDisconnected,true);assert.ok(value.sockets.length>0&&value.sockets.every(socket=>socket.closed===true));for(const field of['exceptions','consoleErrors','dialogs','diagnostics','controllerErrors'])assert.deepEqual(value[field],[]);auditJournal(value.errorLogAudit,auxiliary.rawJournals,'Settings auxiliary journal');
      }else assert.ok(!descriptor.auxiliaryAudits||descriptor.auxiliaryAudits.length===0);
      runtime.push({role:role.id,provider:descriptor.provider,report:reportEntry.path,session:standaloneEntry.path});
    }
  }
  assert.deepEqual(runtime.filter(item=>item.role==='bases').map(item=>item.provider).sort(),['native','opfs'],'Current passed Native and OPFS Base sessions are mandatory');
  const mapRef=ref(proof.obligationMap,'Complete five-obligation map',{current:true}),map=mapRef.value;assert.equal(map.schemaVersion,1);assert.equal(map.status,'verified-five-parent-obligations');assert.equal(map.issue,PARENT_ID);epoch(map,source,'Obligation map');assert.equal(map.referenceVersion,'1.12.7');assert.deepEqual(contractFields(map.contract),contractFields(original));noGaps(map,'Obligation map');assert.deepEqual(map.obligations.map(item=>item.requirement),PARENT_REQUIREMENTS);assert.equal(new Set(map.obligations.map(item=>item.id)).size,5);
  for(const item of map.obligations){assert.match(item.id,/^[a-z][a-z0-9.-]*$/);assert.equal(item.status,'verified');text(item.claim,'Obligation '+item.id);assert.ok(['native-comparison','supported-behavior','safeguard-extension'].includes(item.classification));noGaps(item,'Obligation '+item.id);evidence(item.evidence,'Obligation '+item.id);assert.ok(item.evidence.some(entry=>entry.classification==='current-runtime'||entry.classification==='current-source'),'Every obligation needs current-source/runtime evidence');}
  assert.ok(map.obligations[0].evidence.some(item=>item.classification==='selected-reference'),'Native comparison needs selected version-bound reference evidence');differences(map.intentionalDifferences,'Obligation map');text(map.scopeLimits,'Obligation map limits');
  const historyRef=ref(proof.historicalRemainders,'Historical remainder dispositions',{current:true}),history=historyRef.value;assert.equal(history.schemaVersion,1);assert.equal(history.status,'verified-historical-remainders-disposed');assert.equal(history.issue,PARENT_ID);epoch(history,source,'Historical disposition');assert.equal(history.referenceVersion,'1.12.7');noGaps(history,'Historical disposition');assert.ok(Array.isArray(history.items)&&history.items.length>0);const historyIds=new Set();for(const item of history.items){assert.match(item.id,/^[a-z][a-z0-9.-]*$/);assert.ok(!historyIds.has(item.id));historyIds.add(item.id);text(item.historicalItem,'Historical item');text(item.claim,'Historical disposition');assert.ok(['implemented','intentional-difference','outside-parent-scope'].includes(item.disposition));noGaps(item,'Historical '+item.id);evidence(item.evidence,'Historical '+item.id);}differences(history.intentionalDifferences,'Historical disposition');
  const auditRef=ref(proof.independentAudit,'Independent parent audit',{current:true}),audit=auditRef.value;assert.equal(audit.schemaVersion,1);assert.equal(audit.status,'verified-parent-independent-audit');assert.equal(audit.issue,PARENT_ID);epoch(audit,source,'Independent audit');assert.equal(audit.referenceVersion,'1.12.7');assert.equal(audit.verdict,'reviewed-no-blocking-findings-in-bounded-scope');noGaps(audit,'Independent audit');text(audit.scope,'Independent audit scope');
  function auditBinding(value,entry,label){assert.ok(value&&typeof value==='object');assert.equal(pathKey(value.path),pathKey(entry.path),label+' audit path');assert.equal(value.bytes,entry.bytes,label+' audit bytes');assert.equal(value.sha256,entry.sha256,label+' audit hash');}
  auditBinding(audit.originalContract,originalRef.entry,'Original contract');auditBinding(audit.obligationMap,mapRef.entry,'Obligation map');auditBinding(audit.historicalRemainders,historyRef.entry,'Historical disposition');
  assert.ok(Array.isArray(audit.reviewedDependencies));const reviewed=new Set();for(const item of audit.reviewedDependencies){const entry=requirePath(item.path,'Independent audit dependency');assert.notEqual(entry.id,auditRef.entry.id,'Independent audit cannot self-certify its bytes');assert.ok(!reviewed.has(entry.id),'Duplicate independent audited dependency');auditBinding(item,entry,entry.id);reviewed.add(entry.id);}
  for(const entry of dependencies)if(entry.id!==auditRef.entry.id)assert.ok(reviewed.has(entry.id),'Independent audit did not bind dependency: '+entry.id);
  // Every reference in the normalized packet/map/disposition must be in the table.
  function scan(value,label){if(!value||typeof value!=='object')return;if(Object.hasOwn(value,'dependencyId')){const entry=byId.get(value.dependencyId);assert.ok(entry,'Unanchored structured link in '+label);if(value.pointer!==null)pointer(json(entry),value.pointer);}for(const item of Object.values(value))scan(item,label);}
  for(const[value,label]of[[proof,'parent proof'],[map,'obligation map'],[history,'historical dispositions']])scan(value,label);
  for(const entry of dependencies){const rechecked=await anchor(entry.path);assert.equal(rechecked.bytes,entry.bytes);assert.equal(rechecked.sha256,entry.sha256);}
  const recheckedProof=await anchor(proofBytes.path);assert.equal(recheckedProof.sha256,parentAcceptance.sha256);
  const proofAnchor={id:'proof',path:proofBytes.path,kind:'parent-proof',bytes:proofBytes.bytes,sha256:proofBytes.sha256};
  return{status:'verified-parent-dependencies',issue:PARENT_ID,sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,proof,original,anchors:[proofAnchor,...dependencies],requiredDependencyIds:[...required].sort(),runtime,obligations:5,referenceVersion:'1.12.7'};
}

/** Checks copied bytes as well as the publication map before any parent CAS. */
export async function assertParentDependenciesPublished(verified,manifest,{root,docs}){
  root=resolve(root);docs=resolve(docs);assert.equal(verified.status,'verified-parent-dependencies');assert.equal(manifest.status,'collected-and-rehashed');assert.equal(manifest.sourceFingerprint,verified.sourceFingerprint);
  for(const entry of verified.anchors){const copied=manifest.files.find(item=>pathKey(resolve(root,item.originalPath))===pathKey(entry.path)&&item.bytes===entry.bytes&&item.sha256===entry.sha256);assert.ok(copied,'Parent dependency was not durably copied: '+entry.path);assert.ok(!isAbsolute(copied.path)&&inside(docs,resolve(docs,copied.path)));const path=resolve(docs,copied.path),info=await lstat(path);assert.ok(info.isFile()&&!info.isSymbolicLink());assert.equal(pathKey(await realpath(path)),pathKey(path));const bytes=await readFile(path);assert.equal(bytes.length,entry.bytes);assert.equal(sha(bytes),entry.sha256,'Durable parent dependency changed: '+path);}
  return true;
}

if(process.argv[1]&&pathKey(process.argv[1])===pathKey(fileURLToPath(import.meta.url))){
  const args=Object.fromEntries(process.argv.slice(2).map(value=>{const match=/^--(root|parent|source|batch|manifest|docs)=(.+)$/.exec(value);assert.ok(match,'Unknown verifier argument');return[match[1],match[2]];}));
  assert.ok(args.parent&&args.source&&args.batch);const root=resolve(args.root??join(dirname(fileURLToPath(import.meta.url)),'../..')),load=async path=>JSON.parse((await readFile(path,'utf8')).replace(/^\ufeff/,''));const source=await load(args.source),finalBatchProof=await load(args.batch),parentAcceptance=await load(args.parent);
  const{coreVerificationInputs}=await import(pathToFileURL(join(root,'tools/core-verification-inputs.mjs')));assert.deepEqual(await coreVerificationInputs(root),source);
  const result=await verifyParentDependencies({root,parentAcceptance,source,finalBatchProof,finalBatchProofPath:args.batch});if(args.manifest){assert.ok(args.docs);await assertParentDependenciesPublished(result,await load(args.manifest),{root,docs:args.docs});}console.log(JSON.stringify({status:result.status,sourceFingerprint:result.sourceFingerprint,sourceInputs:result.sourceInputs,dependencies:result.anchors.length,obligations:5,runtime:result.runtime.map(({role,provider})=>({role,provider})),durableChecked:Boolean(args.manifest)}));
}
