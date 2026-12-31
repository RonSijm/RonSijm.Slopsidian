import assert from 'node:assert/strict';
import {readFile,writeFile,lstat,realpath} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
const run=import.meta.dirname,campaign=resolve(run,'..'),root=resolve(campaign,'../..'),privateEvidence=join(root,'.runtime/continuation-settings-2026-12-30b/.runtime/settings-inventory'),sha=b=>createHash('sha256').update(b).digest('hex');
const report=JSON.parse(await readFile(join(run,'report.json'),'utf8')),review=JSON.parse(await readFile(join(run,'independent-review.json'),'utf8')),inspection=JSON.parse(await readFile(join(run,'image-inspection.json'),'utf8'));
assert.equal(report.status,'passed');assert.equal(review.status,'verified');assert.equal(inspection.status,'reviewed');assert.equal(review.sourceFingerprint,report.sourceFingerprint);assert.equal(inspection.sourceFingerprint,report.sourceFingerprint);assert.equal(review.groups,45);assert.equal(review.windows,12);assert.equal(review.captures,39);
const files=[],ids=new Set();
async function add(id,path,kind='json',extra={}){assert.ok(!ids.has(id),'Duplicate '+id);ids.add(id);path=resolve(path);const suffix=relative(root,path);assert.ok(suffix&&!isAbsolute(suffix)&&suffix!=='..'&&!suffix.startsWith('..\\')&&!suffix.startsWith('../'));const stat=await lstat(path);assert.ok(stat.isFile()&&!stat.isSymbolicLink());assert.equal((await realpath(path)).toLowerCase(),path.toLowerCase());const bytes=await readFile(path);assert.ok(bytes.length<=8*1024*1024,id);files.push({id,path,role:'settings',kind,bytes:bytes.length,sha256:sha(bytes),...extra});}
await add('settings-final-report',join(run,'report.json'));
await add('settings-final-review',join(run,'independent-review.json'));
await add('settings-image-inspection',join(run,'image-inspection.json'));
await add('settings-acceptance',join(run,'ACCEPTANCE.md'),'markdown');
await add('settings-review-log',join(run,'independent-review-run.log'),'log');
await add('settings-final-run-log',join(campaign,'settings-apps-3-run.log'),'log');
await add('settings-final-reviewer',join(campaign,'settings-review.mjs'),'script');
await add('settings-final-inspection-writer',join(run,'write-image-inspection.mjs'),'script');
await add('settings-fragment-builder',import.meta.filename,'script');
for(const helper of report.helpers)await add('settings-executed-'+helper.file.replace(/\.[^.]+$/,''),join(run,'executed-'+helper.file),'script');
for(const helper of report.externalHelpers)await add('settings-used-'+helper.retained.replace(/\.[^.]+$/,'').replace(/^used-/,''),join(run,helper.retained),'script');
for(const host of ['native','opfs','readonly']){
 const state=report.hosts[host];await add('settings-'+host+'-session',state.teardown.session);await add('settings-'+host+'-host-log',state.teardown.log,'log');
 for(const [index,journal]of state.teardown.journals.entries()){await add('settings-'+host+'-raw-journal-'+index,journal.path,'error-journal');await add('settings-'+host+'-retained-journal-'+index,journal.retained,'error-journal');}
 for(const [index,auxiliary]of state.auxiliaryWindows.entries())await add('settings-'+host+'-auxiliary-journal-'+index,auxiliary.errorLogAudit.path,'error-journal');
 for(const [index,capture]of state.captures.entries()){
  const inspected=inspection.images.find(image=>image.capturePointer==='/hosts/'+host+'/captures/'+index);assert.ok(inspected);assert.equal(inspected.path,capture.path);assert.equal(inspected.sha256,capture.sha256);
  await add('settings-'+host+'-'+capture.name,capture.path,'screenshot',{caption:capture.caption,review:inspected.inspection,reviewed:true,capturePointer:inspected.capturePointer,reportId:'settings-final-report'});
 }
}
for(const [id,file,kind]of[
 ['final-private-amendment','candidate-5/amendment.json','json'],['final-private-delta','candidate-5/delta.json','json'],['focused-final','focused-sharing-growth-final-1.log','log'],['typecheck-final','typecheck-sharing-growth-final.log','log'],
 ['original-page-inventory','page-preference-inventory.json','json'],['original-reference-inventory','reference-extraction-3/reference-inventory.json','json'],
 ['first-red-green-report','comparison-final-1/report.json','json'],['first-before-tests','comparison-final-1/before.jsonl','diagnostic'],['first-current-tests','comparison-final-1/current.jsonl','diagnostic'],
 ['general-owner-before-tests','general-owner-before-2.jsonl','diagnostic'],['query-owner-before-tests','query-context-before-expanded.jsonl','diagnostic'],['sharing-growth-before-tests','sharing-growth-before.jsonl','diagnostic'],
 ['general-owner-before-source','general-owner-before/client/settings-controller.ts','source-preimage'],['general-owner-before-receipt','general-owner-before/receipt.json','json'],['query-owner-before-source','query-context-before/client/settings.ts','source-preimage'],['query-owner-before-receipt','query-context-before/receipt.json','json'],['sharing-growth-before-source','sharing-growth-before/client/settings.ts','source-preimage'],['sharing-growth-before-receipt','sharing-growth-before/receipt.json','json']
])await add('settings-'+id,join(privateEvidence,file),kind);
for(const name of ['settings-modal','general','editor','files','appearance','hotkeys','keychain','core','community','mobile','app-defaults','english-object'])await add('settings-original-'+name,join(privateEvidence,'reference-extraction-3/reference/'+name+'.js'),'authorized-reference-excerpt',{scope:'Selected exact supplied Obsidian1.12.7 component/English/defaults excerpt; no full original app copied.'});
for(const name of ['independent-settings-review-c3.json','independent-settings-review-c3-variants.json','independent-settings-review-c4-sharing-growth.json','independent-settings-review-c5.json','settings-driver-ready-7.json'])await add('settings-'+name.replace(/\.json$/,''),join(campaign,name));
await add('settings-driver-revision-7-script',join(campaign,'revise-settings-driver-7.mjs'),'script');
for(const name of ['settings-validation.mjs','settings-navigation-workflow.mjs','settings-fixture.mjs','settings-review.mjs','settings-driver-ready-6.json'])await add('settings-ready6-'+name.replace(/\.[^.]+$/,''),join(campaign,'settings-driver-revision-7-before',name),'collector-preimage');
const excluded=[];
for(const attempt of ['settings-apps-1','settings-apps-2']){
 const failed=JSON.parse(await readFile(join(campaign,attempt,'report.json'),'utf8'));assert.equal(failed.status,'failed');const classification=attempt==='settings-apps-1'?'Intermediate C2 native15-group pass, then collector initial-browser-dialog race; not final source acceptance.':'Final C3 attempt stopped at collector screenshot-selector typo after the functional moved-query assertion; excluded from acceptance.';
 for(const [suffix,path,kind]of[['report',join(campaign,attempt,'report.json'),'json'],['run-log',join(campaign,attempt+'-run.log'),'log'],['process-check',join(campaign,attempt,'owned-process-check-1.json'),'json']]){const id='settings-excluded-'+attempt+'-'+suffix;await add(id,path,kind,{classification:'failed-excluded',reason:classification});excluded.push({id,path,classification});}
}
const role={id:'settings',status:'verified',sourceFingerprint:report.sourceFingerprint,sourceInputs:report.sourceInputs,child:'Slopsidian-v16.15.7',report:join(run,'report.json'),independentReview:join(run,'independent-review.json'),groups:45,windows:12,captures:39,scope:'Bounded shared search/routes/focus and queued General ownership child only. Parent Settings inventory/default/presentation gaps remain open; whole-batch default/build gates are Root-owned.'};
const result={schemaVersion:1,status:'prepared-explicit-settings-evidence',sourceFingerprint:report.sourceFingerprint,role,files,externalEmptyJournals:[],excluded,principalImageIds:['settings-native-modal-light-overview','settings-native-modal-nested-breadcrumb','settings-native-modal-filtered-exact-target','settings-opfs-auxiliary-narrow-dark','settings-readonly-modal-narrow-light','settings-native-general-navigation-drain'],scope:'Explicit small regular evidence files only; all39 actually inspected current screenshots included. No profiles, fixture trees, dependencies, native binaries or full original artifact copied.'};
await writeFile(join(campaign,'settings-evidence-fragment.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,sourceFingerprint:result.sourceFingerprint,files:files.length,images:files.filter(file=>file.kind==='screenshot').length,bytes:files.reduce((sum,file)=>sum+file.bytes,0),fragment:join(campaign,'settings-evidence-fragment.json')}));
