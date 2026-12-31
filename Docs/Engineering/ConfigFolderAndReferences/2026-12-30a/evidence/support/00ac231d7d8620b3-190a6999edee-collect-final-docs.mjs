import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir, lstat, realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve, relative, isAbsolute, join, dirname, basename, extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {readZipEntries} from '../../tools/release/zip.mjs';

const root=resolve(import.meta.dirname,'../..'),campaign=import.meta.dirname;
const docs=join(root,'Docs/Engineering/ConfigFolderAndReferences/2026-12-30a');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const rel=path=>relative(root,path).replaceAll('\\','/');
const key=path=>resolve(path).toLowerCase();
const emptySha256='e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
const insideCheckout=path=>{const name=relative(root,resolve(path));return !!name&&!isAbsolute(name)&&name!=='..'&&!name.startsWith('..\\')&&!name.startsWith('../')};
function local(path,base=root){
  assert.equal(typeof path,'string');assert.ok(path.trim());
  const absolute=resolve(base,path),name=relative(root,absolute);
  assert.ok(name&&!isAbsolute(name)&&name!=='..'&&!name.startsWith('..\\')&&!name.startsWith('../'),'Evidence must stay inside the exact checkout: '+path);
  assert.ok(!/(?:^|[\\/])(?:\.git|\.aws|\.codex|\.agents|node_modules)(?:[\\/]|$)/i.test(name),'Credential/dependency/internal Git paths are not evidence inputs');
  return absolute;
}
const json=bytes=>JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));
export function evidenceFilename(origin,bytes){
  const name=basename(origin).replace(/[^a-zA-Z0-9._-]/g,'-').slice(-100)||'artifact';
  return digest(bytes).slice(0,16)+'-'+digest(origin.replaceAll('\\','/').toLowerCase()).slice(0,12)+'-'+name;
}
export function testCounts(log,id){
  const counts={};for(const field of ['tests','pass','fail','cancelled','skipped','todo']){
    const matches=[...log.matchAll(new RegExp('^(?:# |ℹ )'+field+' ([0-9]+)\\r?$','gm'))];
    assert.equal(matches.length,1,id+': exactly one terminal '+field+' summary is required');counts[field]=Number(matches[0][1]);
  }
  assert.ok(counts.tests>0);assert.equal(counts.pass,counts.tests);for(const field of ['fail','cancelled','skipped','todo'])assert.equal(counts[field],0,id+':'+field);return counts;
}
export function gitRecords(bytes){
  const tokens=bytes.toString('utf8').split('\0').filter(Boolean),records=[];
  for(let at=0;at<tokens.length;at++){let record=tokens[at];if(/^[RC]|^.[RC]/.test(record)){assert.ok(tokens[at+1]);record+='\0'+tokens[++at]}records.push(record)}return records;
}
export function validateApplicationRoles(applications){
  assert.ok(Array.isArray(applications));
  const required=['native-config','browser-config','bases-native','bases-opfs'],roles=applications.map(application=>application.role);
  assert.equal(new Set(roles).size,roles.length,'Accepted application roles cannot be duplicated');
  for(const role of required)assert.ok(roles.includes(role),'Missing required application role: '+role);
  assert.ok(roles.every(role=>required.includes(role)||role==='mixed-render'),'Unknown accepted application role');
  assert.ok(roles.length===4||roles.length===5,'The four required roles and at most one optional mixed-render supplement are supported');
}
function externalDeclaration(entry){
  assert.ok(entry&&typeof entry==='object');assert.deepEqual(Object.keys(entry).sort(),['bytes','path','sha256']);
  assert.ok(typeof entry.path==='string'&&isAbsolute(entry.path));assert.equal(extname(entry.path).toLowerCase(),'.jsonl');assert.equal(entry.bytes,0);assert.equal(entry.sha256,emptySha256);
  return resolve(entry.path);
}
export function validateExternalJournal(entry,session,profile){
  const path=externalDeclaration(entry);assert.ok(typeof profile==='string'&&isAbsolute(profile),'An external journal requires its accepted actor-owned profile');
  assert.ok(session?.errorLogAudit?.nativePaths?.some(origin=>typeof origin==='string'&&isAbsolute(origin)&&key(origin)===key(path)),'External journal is not an exact accepted session nativePaths member');
  const logs=join(resolve(profile),'logs'),name=relative(logs,path);
  assert.ok(name&&!isAbsolute(name)&&name!=='..'&&!name.startsWith('..\\')&&!name.startsWith('../'),'External journal must stay under the accepted session profile/logs');
  return{path,profile:resolve(profile),bytes:0,sha256:emptySha256};
}
function pointer(value,path){
  assert.equal(typeof path,'string');assert.ok(path.startsWith('/'),'Use an exact nonempty RFC6901 capture pointer');
  for(const token of path.slice(1).split('/')){const name=token.replaceAll('~1','/').replaceAll('~0','~');assert.ok(value&&typeof value==='object'&&Object.hasOwn(value,name),'Missing capture pointer '+path);value=value[name]}return value;
}
function checkSession(session,log){
  assert.equal(session.status,'passed');assert.equal(session.mode,'background');
  const shutdown=session.shutdown;assert.equal(shutdown.exited,true);assert.equal(shutdown.forced,false);assert.ok(shutdown.deadlineMs>0&&shutdown.deadlineMs<=10000);
  if(session.exit){assert.deepEqual(session.exit,{exitCode:0,signal:null});assert.ok(shutdown.elapsedMs>=0&&shutdown.elapsedMs<=shutdown.deadlineMs)}
  else {assert.equal(shutdown.committed,true);assert.equal(shutdown.acknowledged,true);assert.equal(shutdown.early,false);assert.equal(shutdown.deadlineHit,false);assert.equal(shutdown.requestError,null);assert.equal(shutdown.drain.drained,true);assert.equal(shutdown.drain.preparedClose,true);assert.deepEqual(shutdown.timeline.map(entry=>entry.phase),['drain-started','drain-finished','request-dispatched','acknowledged','process-exited']);const last=shutdown.timeline.at(-1);assert.equal(last.exitCode,0);assert.equal(last.signal,null);assert.ok(last.elapsedMs<=shutdown.deadlineMs)}
  for(const field of ['exceptions','consoleErrors','dialogs'])assert.deepEqual(session[field],[]);
  const states=log.split(/\r?\n/).filter(line=>/^(?:SMOKE|WEB_SMOKE)_WINDOW_STATE /.test(line)).map(line=>JSON.parse(line.slice(line.indexOf(' ')+1)));
  assert.deepEqual(states,session.windows.states);const ids=new Set(states.map(state=>state.id));assert.equal(ids.size,session.windows.count);assert.ok(ids.size>0);assert.equal(session.windows.show,0);assert.equal(session.windows.focus,0);
  for(const state of states){assert.equal(state.isVisible,false);assert.equal(state.isFocused,false);assert.equal(state.events.show,0);assert.equal(state.events.focus,0)}
  for(const id of ids){const owned=states.filter(state=>state.id===id);assert.equal(owned[0].reason,'created');assert.equal(owned.at(-1).reason,'closed');assert.equal(owned.at(-1).destroyed,true)}
  const audit=session.errorLogAudit;assert.equal(audit.status,'passed');assert.equal(audit.records,0);assert.equal(audit.expected,0);assert.equal(audit.includesFinalTeardown,true);assert.deepEqual(audit.unexpected,[]);assert.ok(Array.isArray(audit.nativePaths)&&audit.nativePaths.length>0);
  return ids.size;
}

export async function collect(inputPath){
  inputPath=local(inputPath);assert.ok(rel(inputPath).startsWith(rel(campaign)+'/'),'The final explicit input must be owned by this campaign');
  await assert.rejects(lstat(docs),error=>error.code==='ENOENT','Refusing existing durable destination');
  const originals=new Map(),artifacts=[],plans=[],destinations=new Set(),aliases=new Map(),externalAllowlist=new Map(),externalAdmitted=new Map();let totalBytes=0;
  async function bytesAt(path,{sourceZip=false,journal=false}={}){
    const external=!insideCheckout(resolve(root,path));path=external?resolve(path):local(path);
    if(external){assert.equal(journal,true,'Outside-checkout reads are limited to admitted empty session journals');assert.ok(externalAdmitted.has(key(path)),'External journal was not explicitly allowlisted and bound to an accepted session/profile');}
    const info=await lstat(path);assert.ok(info.isFile()&&!info.isSymbolicLink(),'Only explicit regular files can be collected: '+rel(path));assert.equal(key(await realpath(path)),key(path),'Evidence must not traverse a symbolic link or junction: '+rel(path));if(external)assert.equal(info.size,0,'External journal must be empty before reading');
    assert.ok(info.size<=(sourceZip?64:8)*1024*1024,'Evidence file exceeds the small-file limit: '+rel(path));
    if(!sourceZip)assert.notEqual(extname(path).toLowerCase(),'.zip','Only the current whole-core source ZIP is copied; attach other archive receipts instead');
    const bytes=await readFile(path);assert.equal(bytes.length,info.size);if(journal)assert.equal(bytes.length,0,'Accepted error journals must actually be empty: '+rel(path));
    const entry={path,bytes:bytes.length,sha256:digest(bytes)},prior=originals.get(key(path));if(external)assert.equal(entry.sha256,emptySha256);if(prior)assert.deepEqual(entry,prior,'Input changed while collecting: '+rel(path));else originals.set(key(path),entry);return bytes;
  }
  async function file(path,category,id,options){
    path=insideCheckout(resolve(root,path))?local(path):resolve(path);const bytes=await bytesAt(path,options);let entry=artifacts.find(item=>key(resolve(root,item.origin))===key(path));
    if(!entry){const origin=insideCheckout(path)?rel(path):path,destination='evidence/'+category+'/'+evidenceFilename(origin,bytes);assert.ok(!destinations.has(destination.toLowerCase()),'Durable payload collision');destinations.add(destination.toLowerCase());entry={path:destination,origin,bytes:bytes.length,sha256:digest(bytes)};artifacts.push(entry);plans.push({entry,bytes});totalBytes+=bytes.length;assert.ok(totalBytes<=256*1024*1024,'Refusing an unexpectedly large evidence collection')}
    if(id){assert.ok(!aliases.has(id),'Duplicate evidence token ID: '+id);aliases.set(id,entry.path)}return entry.path;
  }
  const input=json(await bytesAt(inputPath));assert.equal(input.schemaVersion,1);assert.equal(input.authorizedFinalCollection,true,'Root must explicitly authorize the final reviewed inputs');
  assert.ok(input.externalLogs===undefined||Array.isArray(input.externalLogs));for(const entry of input.externalLogs??[]){const path=externalDeclaration(entry);assert.equal(insideCheckout(path),false,'externalLogs is only for outside-checkout raw session journals');assert.ok(!externalAllowlist.has(key(path)),'Duplicate external journal declaration');externalAllowlist.set(key(path),entry)}
  const runtimePath=local(input.runtime),runtime=json(await bytesAt(runtimePath));assert.equal(runtime.runtimeReady,true);
  const candidate=local(input.candidate);assert.equal(candidate,local(runtime.candidate));assert.equal(local(runtime.sourceManifest),join(candidate,'source.json'));
  const source=json(await bytesAt(runtime.sourceManifest));assert.equal(source.sourceFingerprint,runtime.fingerprint);assert.equal(source.sources.length,runtime.sourceInputs);assert.deepEqual(await coreVerificationInputs(root),source,'The whole source must equal the explicit final candidate');
  const archivePath=join(dirname(candidate),basename(candidate)+'-source-archive.json'),archive=json(await bytesAt(archivePath)),zipPath=local(archive.archive);
  assert.equal(archive.sourceFingerprint,source.sourceFingerprint);assert.equal(zipPath,join(dirname(candidate),basename(candidate)+'-source.zip'));
  const zipBytes=await bytesAt(zipPath,{sourceZip:true});assert.equal(digest(zipBytes),archive.sha256);
  const members=await readZipEntries(zipPath),model=new Map(source.sources.map(entry=>[entry.path,entry.sha256]));
  assert.equal(model.size,source.sources.length);assert.equal(members.length,model.size);assert.equal(archive.entries.length,model.size);assert.equal(new Set(members.map(entry=>entry.name.toLowerCase())).size,model.size);
  assert.deepEqual(members.map(entry=>entry.name).sort(),[...model.keys()].sort());const archiveEntries=new Map(archive.entries.map(entry=>[entry.path,entry]));assert.equal(archiveEntries.size,model.size);
  for(const member of members){const expected=archiveEntries.get(member.name);assert.ok(expected);assert.equal(member.sha256,expected.sha256);assert.equal(member.size,expected.bytes);const current=await readFile(local(member.name));assert.equal(digest(current),member.sha256);assert.equal(digest(current.toString('utf8').replaceAll('\r\n','\n')),model.get(member.name));assert.equal(expected.normalized,model.get(member.name))}
  const manifest={schemaVersion:1,source:{fingerprint:source.sourceFingerprint,inputs:model.size,manifest:await file(runtime.sourceManifest,'source','source.manifest'),archiveReceipt:await file(archivePath,'source','source.archiveReceipt'),zip:await file(zipPath,'source','source.zip',{sourceZip:true})},commands:{},tests:[],distinctTests:0,packageVerification:null,applications:[],sessions:[],images:[],preservedReceipts:[],git:{},artifacts};
  const required={preflight:['typecheck','ui-build','debug-build'],builds:['package','publish-web','verify-web'],full:['default-tests','github-tests']};const gateLogs=new Map();
  for(const[group,labels]of Object.entries(required)){
    const path=join(candidate,group+'-commands.json'),commands=json(await bytesAt(path));assert.deepEqual(commands.map(command=>command.label),labels,group+': incomplete/nonterminal command group');
    for(const command of commands){assert.equal(command.exitCode,0,command.label);assert.equal(command.signal,null);assert.equal(command.sourceFingerprint,source.sourceFingerprint);const logPath=join(candidate,command.label+'.log');gateLogs.set(command.label,{path:logPath,bytes:await bytesAt(logPath)});await file(logPath,'gates','gate.'+command.label)}
    manifest.commands[group]=await file(path,'gates','commands.'+group);
  }
  for(const[id,label]of [['default','default-tests'],['github','github-tests']]){const log=gateLogs.get(label),counts=testCounts(log.bytes.toString('utf8'),id);manifest.tests.push({id,log:aliases.get('gate.'+label),counts});manifest.distinctTests+=counts.tests}
  const packagePath=local(input.packageVerification),packageProof=json(await bytesAt(packagePath));assert.equal(packageProof.status,'verified');assert.equal(packageProof.sourceFingerprint,source.sourceFingerprint);assert.equal(packageProof.sourceInputs,model.size);assert.equal(local(packageProof.runtime),runtimePath);manifest.packageVerification=await file(packagePath,'package','package.verification');
  const baselinePath=join(campaign,'baseline.json'),beforePath=join(campaign,'before-git-status.z'),priorPath=join(campaign,'prior-receipts-anchor.json'),baseline=json(await bytesAt(baselinePath)),prior=json(await bytesAt(priorPath));
  assert.equal(baseline.head,'f479a9f71551fdf40c50218e08dd44b943d55e3b');assert.equal(baseline.originalDirtyRecords,3828);assert.equal(baseline.sourceFingerprint,'90b33c2c45d592267e24b65bc9339612e1dbff4fe133d4c90117fd2d1654784f');assert.equal(prior.receipts.length,30);assert.equal(new Set(prior.receipts.map(entry=>entry.path.toLowerCase())).size,30);
  for(const receipt of prior.receipts){assert.equal(digest(await readFile(local(receipt.path))),receipt.sha256);manifest.preservedReceipts.push({...receipt})}
  const git=args=>execFileSync('git',args,{cwd:root,windowsHide:true,maxBuffer:32*1024*1024});
  function checkGit(before){assert.equal(git(['rev-parse','HEAD']).toString().trim(),baseline.head);assert.equal(git(['diff','--cached','--name-only','-z']).length,0);const now=new Set(gitRecords(git(['status','--porcelain=v1','-z','--untracked-files=all'])));for(const record of before)assert.ok(now.has(record),'Preexisting dirty record was lost: '+record)}
  const before=gitRecords(await bytesAt(beforePath));assert.equal(before.length,baseline.originalDirtyRecords);checkGit(before);
  manifest.git={head:baseline.head,beforeStatus:await file(beforePath,'git','git.beforeStatus'),originalDirtyRecords:before.length};
  await file(baselinePath,'git','git.baseline');await file(priorPath,'preservation','preserved.receipts');await file(runtimePath,'runtime','runtime');await file(inputPath,'inputs','inputs');
  assert.ok(Array.isArray(input.contracts)&&input.contracts.length>0);manifest.contracts=[];
  for(const[at,path]of input.contracts.entries()){json(await bytesAt(path));manifest.contracts.push(await file(path,'contracts','contract.'+at))}
  validateApplicationRoles(input.applications);
  const accepted=new Map(),sessionPaths=new Map();let hiddenWindows=0;
  for(const descriptor of input.applications){
    assert.match(descriptor.id,/^[a-z][a-z0-9-]*$/);assert.ok(!accepted.has(descriptor.id));const reportPath=local(descriptor.report),report=json(await bytesAt(reportPath));
    assert.equal(report.status,'passed',descriptor.id+': failed reports cannot be accepted');assert.equal(report.sourceFingerprint,source.sourceFingerprint);assert.equal(report.sourceInputs,model.size);if(report.candidate)assert.equal(local(report.candidate),candidate);
    const embedded=[];
    if(descriptor.role==='native-config'){assert.ok(Array.isArray(report.sessions));assert.equal(report.sessions.length,2);assert.equal(report.selectedDirectoryAdvanced.status,'passed');assert.equal(report.selectedDirectoryAdvanced.checks.length,4);assert.ok(report.auxiliaryRelaunches>=1);for(const[at,value]of report.sessions.entries())embedded.push({value,pointer:'/sessions/'+at})}
    else if(descriptor.role==='browser-config'){
      assert.deepEqual(Object.keys(report.hosts).sort(),['opfs','readonly']);for(const host of ['opfs','readonly']){const state=report.hosts[host];assert.equal(state.status,'passed');for(const phase of ['current','restart']){const actor=state.processes[phase];assert.equal(actor.status,'passed');if(phase==='current'){assert.equal(actor.selectedDirectoryAdvanced.status,'passed');assert.equal(actor.selectedDirectoryAdvanced.checks.length,4)}embedded.push({value:actor.session,pointer:'/hosts/'+host+'/processes/'+phase+'/session',teardown:actor.teardown,profile:actor.profile??state.profile})}}
    }else if(descriptor.role==='mixed-render'){assert.ok(report.session&&typeof report.session==='object','Mixed-render requires its real standard session');assert.ok(Array.isArray(report.checks)&&report.checks.length>0);embedded.push({value:report.session,pointer:'/session',profile:report.profile})}
    else{assert.equal(report.provider,descriptor.role==='bases-native'?'native':'opfs');assert.ok(Array.isArray(report.checks)&&report.checks.length>0);embedded.push({value:report.session,pointer:'/session',profile:report.profile})}
    const application={id:descriptor.id,role:descriptor.role,report:await file(reportPath,'applications','application.'+descriptor.id),sessionIds:[]};accepted.set(descriptor.id,{descriptor,reportPath,report,application});
    for(const item of embedded){
      assert.ok(item.value&&typeof item.value==='object');const audit=item.value.errorLogAudit,sessionDir=dirname(local(audit.path)),sessionPath=join(sessionDir,'session.json'),logPath=join(sessionDir,'host.log');
      if(item.teardown){assert.equal(local(item.teardown.session),sessionPath);assert.equal(local(item.teardown.log),logPath);assert.equal(item.teardown.normalUnforcedShutdown,true);assert.equal(item.teardown.finalTeardown,true)}
      const standalone=json(await bytesAt(sessionPath));assert.deepEqual(standalone,item.value,'Embedded and actual standalone session differ');const log=await bytesAt(logPath);const windows=checkSession(standalone,log.toString('utf8'));
      assert.ok(!sessionPaths.has(key(sessionPath)),'Accepted application actors must be independently scoped, not counted twice');const id=descriptor.id+'-'+(application.sessionIds.length+1);sessionPaths.set(key(sessionPath),id);application.sessionIds.push(id);hiddenWindows+=windows;
      const journals=[];for(const origin of [audit.path,...audit.nativePaths]){
        if(!insideCheckout(resolve(root,origin))){const declared=externalAllowlist.get(key(resolve(origin)));assert.ok(declared,'Missing explicit externalLogs declaration for accepted raw journal');const admitted=validateExternalJournal(declared,standalone,item.profile);externalAdmitted.set(key(admitted.path),admitted)}
        journals.push(await file(origin,'journals',null,{journal:true}));
      }
      assert.equal(digest(await bytesAt(audit.path,{journal:true})),audit.sha256);
      manifest.sessions.push({id,applicationId:descriptor.id,embeddedPointer:item.pointer,report:await file(sessionPath,'sessions','session.'+id),log:await file(logPath,'sessions','session-log.'+id),errorJournals:journals,host:standalone.host,hiddenWindows:windows});
    }
    assert.ok(application.sessionIds.length);manifest.applications.push(application);
  }
  assert.ok(Array.isArray(input.images)&&input.images.length>0);const imageIds=new Set();
  for(const descriptor of input.images){
    assert.match(descriptor.id,/^[a-z][a-z0-9-]*$/);assert.ok(!imageIds.has(descriptor.id));imageIds.add(descriptor.id);assert.equal(descriptor.reviewed,true);assert.ok(typeof descriptor.caption==='string'&&descriptor.caption.trim());assert.ok(typeof descriptor.inspection==='string'&&descriptor.inspection.trim());
    const phase=descriptor.phase??'current';assert.ok(['current','before','intermediate'].includes(phase));let imageReport,reportPath;
    if(phase==='current'){const owner=accepted.get(descriptor.applicationId);assert.ok(owner,'Current images require an accepted application');imageReport=owner.report;reportPath=owner.reportPath}
    else{reportPath=local(descriptor.report);imageReport=json(await bytesAt(reportPath));assert.equal(imageReport.sourceFingerprint,descriptor.sourceFingerprint);assert.ok(descriptor.sourceFingerprint&&descriptor.sourceFingerprint!==source.sourceFingerprint,'Historical images must remain source-distinct');assert.match(descriptor.caption,/before|baseline|intermediate|earlier/i)}
    const origin=local(descriptor.origin);assert.equal(key(local(pointer(imageReport,descriptor.capturePointer))),key(origin),'Image must be an actual named raw report capture');
    const bytes=await bytesAt(origin);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');const record=pointer(imageReport,descriptor.capturePointer.slice(0,descriptor.capturePointer.lastIndexOf('/'))),expected=record.sha256??descriptor.sha256;assert.match(expected??'',/^[a-f0-9]{64}$/);assert.equal(digest(bytes),expected);if(record.bytes!==undefined)assert.equal(bytes.length,record.bytes);const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);assert.ok(width>0&&height>0);
    manifest.images.push({id:descriptor.id,path:await file(origin,'images','image:'+descriptor.id),origin:rel(origin),sourceReport:await file(reportPath,'applications'),capturePointer:descriptor.capturePointer,phase,applicationId:descriptor.applicationId??null,sourceFingerprint:imageReport.sourceFingerprint,reviewed:true,caption:descriptor.caption,inspection:descriptor.inspection,width,height,bytes:bytes.length,sha256:digest(bytes)});
  }
  manifest.attachments=[];manifest.failedAttempts=[];
  for(const[group,category]of [['attachments','support'],['failedAttempts','excluded']]){assert.ok(Array.isArray(input[group]));for(const descriptor of input[group]){assert.equal(descriptor.owned,true,'Explicit owned evidence only');assert.match(descriptor.id,/^[a-z][a-z0-9.-]*$/);assert.ok(descriptor.description?.trim());if(group==='failedAttempts')assert.ok(descriptor.reason?.trim());const path=await file(descriptor.origin,category,'artifact:'+descriptor.id);manifest[group].push({...descriptor,path,origin:rel(local(descriptor.origin))})}}
  const guidePath=local(input.guideSource),guideBytes=await bytesAt(guidePath);await file(guidePath,'guide','guide.source');await file(import.meta.filename,'support','collector');await file(join(campaign,'verify-final-batch.mjs'),'support','verifier');
  const substitutions=new Map([['sourceFingerprint',source.sourceFingerprint],['sourceInputs',String(model.size)],['defaultTests',String(manifest.tests.find(test=>test.id==='default').counts.tests)],['githubTests',String(manifest.tests.find(test=>test.id==='github').counts.tests)],['distinctTests',String(manifest.distinctTests)],['acceptedApplications',String(manifest.applications.length)],['normalSessions',String(manifest.sessions.length)],['hiddenWindows',String(hiddenWindows)],['reviewedImages',String(manifest.images.length)],...aliases]);
  let guide=guideBytes.toString('utf8').replaceAll(/\{\{([^{}]+)\}\}/g,(_,name)=>{assert.ok(substitutions.has(name),'Unknown guide token: '+name);return substitutions.get(name)});assert.ok(guide.trim());assert.ok(!guide.includes('{{')&&!guide.includes('}}'),'Unresolved guide tokens');
  const readmeBytes=Buffer.from(guide),readme={path:'README.md',origin:rel(join(docs,'README.md')),bytes:readmeBytes.length,sha256:digest(readmeBytes),generatedFrom:aliases.get('guide.source'),generation:'Literal validated substitutions into the explicitly supplied guide; no generated acceptance claims'};artifacts.push(readme);plans.push({entry:readme,bytes:readmeBytes});
  assert.equal(externalAdmitted.size,externalAllowlist.size,'Every externalLogs declaration must be used by an actual accepted session');
  manifest.collection={input:aliases.get('inputs'),runtime:aliases.get('runtime'),guideSource:aliases.get('guide.source'),collector:aliases.get('collector'),verifier:aliases.get('verifier'),externalLogs:[...externalAdmitted.values()],failedAttemptsAreExcluded:true,focusedCountsAddedToDistinctTotal:false,sourceArchiveCrcRawNormalizedMembers:members.length,normalSessions:manifest.sessions.length,hiddenWindows,show:0,focus:0,errorRecords:0};
  async function unchanged(){assert.deepEqual(await coreVerificationInputs(root),source);checkGit(before);for(const receipt of manifest.preservedReceipts)assert.equal(digest(await readFile(local(receipt.path))),receipt.sha256);for(const entry of originals.values()){if(externalAdmitted.has(key(entry.path))){const info=await lstat(entry.path);assert.ok(info.isFile()&&!info.isSymbolicLink());assert.equal(info.size,0);assert.equal(key(await realpath(entry.path)),key(entry.path))}const current=await readFile(entry.path);assert.equal(current.length,entry.bytes,rel(entry.path));assert.equal(digest(current),entry.sha256,'Evidence changed: '+rel(entry.path))}}
  await unchanged();
  // Publication begins only after every input and required acceptance check has
  // passed. Never replace, delete or repair an existing destination on failure.
  const parent=dirname(docs);try{const info=await lstat(parent);assert.ok(info.isDirectory()&&!info.isSymbolicLink());assert.equal(key(await realpath(parent)),key(parent))}catch(error){if(error.code!=='ENOENT')throw error;await mkdir(parent)}
  await mkdir(docs);for(const plan of plans){const target=join(docs,plan.entry.path);await mkdir(dirname(target),{recursive:true});await writeFile(target,plan.bytes,{flag:'wx'});const copied=await readFile(target);assert.equal(copied.length,plan.entry.bytes);assert.equal(digest(copied),plan.entry.sha256)}
  const manifestBytes=Buffer.from(JSON.stringify(manifest,null,2)+'\n');await writeFile(join(docs,'evidence/manifest.json'),manifestBytes,{flag:'wx'});await unchanged();
  return{status:'collected-awaiting-independent-root-verification',docs:rel(docs),manifestSha256:digest(manifestBytes),sourceFingerprint:source.sourceFingerprint,sourceInputs:model.size,durableArtifacts:artifacts.length,defaultTests:manifest.tests[0].counts.tests,githubTests:manifest.tests[1].counts.tests,distinctTests:manifest.distinctTests,applications:manifest.applications.length,normalSessions:manifest.sessions.length,hiddenWindows,reviewedImages:manifest.images.length,preservedReceipts:30,originalDirtyRecordsRetained:before.length};
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  assert.equal(process.argv.length,3,'Use node collect-final-docs.mjs <explicit-final-input.json>; there is no automatic candidate selection or overwrite mode');
  console.log(JSON.stringify(await collect(process.argv[2]),null,2));
}
