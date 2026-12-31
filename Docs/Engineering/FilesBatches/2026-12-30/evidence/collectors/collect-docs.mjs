import assert from 'node:assert/strict';
import {mkdir,readFile,readdir,copyFile,writeFile,lstat} from 'node:fs/promises';
import {join,dirname,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const campaign=fileURLToPath(new URL('./',import.meta.url)),root=resolve(campaign,'../..'),out=join(campaign,'docs-stage'),sha=b=>createHash('sha256').update(b).digest('hex');
const final='55b3f18702d057fa3d3ecb644a52ad2242ae55ad1d205576d9487799c4f03dda',c2='e9b0b72574e7114e7f05c88fac96b5410481850532c887ce316aa503485e7a73';assert.equal((await coreVerificationInputs(root)).sourceFingerprint,final);
try{await lstat(join(out,'manifest.json'));throw Error('An existing staged manifest must not be overwritten.')}catch(e){if(e.code!=='ENOENT')throw e}
const accepted=[
 ['native-parity','candidate-3/native-parity-2/navigation-controls-smoke.json','filesParity',final,4],
 ['opfs-parity','candidate-3/opfs-parity-1/mixed-copyto-opfs-web-smoke.json','filesParity',final,4],
 ['readonly-parity','candidate-3/readonly-parity-2/mixed-copyto-readonly-web-smoke.json','filesParity',final,3],
 ['native-copy','candidate-2/native-copyto-current-1/navigation-controls-smoke.json','mixedCopyTo',c2,8],
 ['opfs-copy','candidate-3/opfs-copyto-current-1/mixed-copyto-opfs-web-smoke.json','mixedCopyTo',final,8],
 ['readonly-copy','candidate-2/readonly-copyto-current-1/mixed-copyto-readonly-web-smoke.json','mixedCopyTo',c2,2],
 ['native-move','candidate-3/native-move-current-2/navigation-controls-smoke.json','fileMove',final,9],
 ['opfs-move','candidate-3/opfs-move-current-1/file-move-opfs-web-smoke.json','fileMove',final,9],
 ['readonly-move','candidate-3/readonly-move-current-2/file-move-readonly-web-smoke.json','fileMove',final,2],
].map(([name,path,detail,source,minimumGroups])=>({name,path,detail,source,minimumGroups,report:'evidence/runtimes/'+path}));
for(const c of accepted){const r=JSON.parse(await readFile(join(campaign,c.path),'utf8'));assert.equal(r.status,'passed',c.path);assert.equal(r[c.detail].status,'passed',c.path)}
const copy=async(from,to)=>{await mkdir(dirname(join(out,to)),{recursive:true});await copyFile(from,join(out,to));};
for(const entry of await readdir(campaign,{withFileTypes:true}))if(entry.isFile()&&/\.(?:mjs|json|log)$/.test(entry.name))await copy(join(campaign,entry.name),'evidence/collectors/'+entry.name);
for(const candidate of['candidate-1','candidate-2','candidate-3']){
 const path=join(campaign,candidate);
 for(const entry of await readdir(path,{withFileTypes:true})){
  if(entry.isFile()&&/\.(?:json|log)$/.test(entry.name))await copy(join(path,entry.name),'evidence/runtimes/'+candidate+'/'+entry.name);
  if(entry.isDirectory()&&!entry.name.endsWith('-data')&&/^(?:native|opfs|readonly)-/.test(entry.name))for(const item of await readdir(join(path,entry.name),{withFileTypes:true}))if(item.isFile()&&/\.(?:json|jsonl|log)$/.test(item.name))await copy(join(path,entry.name,item.name),'evidence/runtimes/'+candidate+'/'+entry.name+'/'+item.name);
 }
 await copy(join(path,'source.json'),'evidence/models/'+candidate+'.json');
}
await copy(join(root,'.runtime/parallel-baseline-source.json'),'evidence/models/baseline.json');
for(const name of['candidate-1','candidate-3'])for(const suffix of['-source.zip','-source-archive.json'])await copy(join(campaign,name+suffix),'evidence/source/'+name+suffix);
for(const file of['definitions.json','report.json'])await copy(join(campaign,'reference-cases-2',file),'evidence/reference/'+file);
await copy(join(campaign,'reference-rea-origin.json'),'evidence/reference/rea-origin.json');
await copy(join(root,'.runtime/package/run-hDQZ1v/out/release-manifest.json'),'evidence/build/c3-package-manifest.json');
await copy(join(campaign,'candidate-3/published-web/publish-info.json'),'evidence/build/c3-publish-info.json');
await copy(join(campaign,'candidate-3/published-web/wwwroot/offline-manifest.json'),'evidence/build/c3-offline-manifest.json');
await copy(join(campaign,'mermaid-response-diagnostic-1/report.json'),'evidence/mermaid-response-diagnostic.json');
const captions=[];
const shots=[
 ['candidate-3/native-parity-2/files-native-alt-main-desktop.png','current-selection-dark.png','Packaged native C3; actual main Alt selection of folder+binary, four independent dirty source owners, visible selected highlight.'],
 ['candidate-3/native-parity-2/files-native-light-popup-desktop.png','current-selection-light.png','Packaged native C3; popup additive range in the default light theme.'],
 ['candidate-3/native-parity-2/files-native-narrow-popup-desktop.png','current-selection-narrow.png','Packaged native C3; the same light selection at420px, wrapped controls and bounded status scrolling; not mobile acceptance.'],
 ['candidate-3/native-parity-2/files-ordinary-folder-sidebar-2-desktop.png','current-sidebar-folder-copy.png','Packaged native C3; direct ordinary default-sidebar folder Ctrl drag opens its exact Copy to review without entering Select files.'],
 ['candidate-3/native-parity-2/files-epoch-refusal-desktop.png','current-stale-epoch-refusal.png','Packaged native C3; previously reviewed copy refuses after same-root Vault source epoch; no destination.'],
 ['candidate-2/opfs-style-before-1/mixed-copyto-opfs-web-smoke-files-parity-failure.png','before-missing-highlight.png','Actual C2 OPFS rendered-style regression; correct mixed selection had a transparent selected folder background. Expected failure, not acceptance.'],
 ['candidate-1/native-copyto-2/mixed-copyto-failure-main-desktop.png','before-preview-interference.png','Actual C1 native failure: Ctrl-hover Page preview obstructed a later selected binary row. Diagnostic, not acceptance.'],
];
for(const[path,name,caption]of shots){await copy(join(campaign,path),'screenshots/'+name);captions.push({path:'screenshots/'+name,origin:path,caption,inspection:'Individually inspected actual renderer capture for readable controls, representative synthetic data and viewport/scroll behavior. No image editing.'})}
await writeFile(join(out,'screenshots/captions.json'),JSON.stringify(captions,null,2));
const excluded=[
 ['candidate-1/readonly-copyto-2/mixed-copyto-readonly-web-smoke-failed.json','Actual acknowledged Electron quit timeout; functional results are not acceptance.'],
 ['candidate-1/native-copyto-2/navigation-controls-smoke.json','Original actual preview obstruction; corrected with7red-before hover regressions and C2/C3 proof.'],
 ['candidate-1/opfs-copyto-2/mixed-copyto-opfs-web-smoke-failed.json','Document bubble recorder missed the sidebar capture-phase drag; final actual source payload uses CDP interception.'],
 ['candidate-2/opfs-copyto-current-1/mixed-copyto-opfs-web-smoke-failed.json','Fixture-owned injected directory cleanup raced a live scan; approved drain-before-remove/fresh-scan final cohort retains all refusal assertions.'],
 ['candidate-2/opfs-style-before-1/mixed-copyto-opfs-web-smoke-failed.json','Meaningful expected failure: transparent mixed-selection highlight before the C3 one-rule CSS correction.'],
 ['candidate-3/native-parity-1/navigation-controls-smoke.json','Native preparation outlasted one10s inspector call; final collector retains the single setup task.'],
 ['candidate-3/native-move-current-1/navigation-controls-smoke.json','Same native fixture setup boundary; no relaxation of cleanup assertions.'],
 ['candidate-3/readonly-parity-1/mixed-copyto-readonly-web-smoke-failed.json','Strict final host exit timeout before explicit close preparation; excluded.'],
 ['candidate-3/readonly-move-current-1/file-move-readonly-web-smoke-failed.json','Strict final host exit timeout before explicit close preparation; excluded.'],
].map(([path,reason])=>({report:'evidence/runtimes/'+path,expectedStatus:'failed',reason}));
const originalContract=JSON.parse(await readFile(join(campaign,'parent-contract.json'),'utf8'));
await writeFile(join(out,'acceptance.json'),JSON.stringify({originalContract,baseline:'a30d390eaed979d75d9599660e994cc8cee4634777cc9a158e7ae3461f3d852a',finalSource:final,focused:{source:c2,tests:414,passed:414,failed:0,log:'evidence/runtimes/candidate-2/focused-tests.log',carry:'All functional source/test hashes unchanged C2→C3; the only changed path is the selected-row CSS rule.'},accepted,excluded,integration:'Private proof only; parent owns shared Mermaid fixture correction, final default registrations/full combined gates and Beads disposition.',remainingLimits:['Supplied1.12.7 selected component contracts, no full original bootstrap or latest-upstream claim.','Real same-root Vault epoch boundary is explicitly not labelled full App.setVault.','No physical OS drag, user clipboard, native picker, other operating-system/input-layout or unrestricted private API/scale/atomic-crash transaction claim.']},null,2));
const paths=[];async function walk(dir=''){for(const entry of await readdir(join(out,dir),{withFileTypes:true})){const path=(dir?dir+'/':'')+entry.name;if(entry.isDirectory())await walk(path);else if(path!=='manifest.json')paths.push(path)}}await walk();const entries=[];for(const path of paths.sort()){const bytes=await readFile(join(out,path));entries.push({path,bytes:bytes.length,sha256:sha(bytes)})}
await writeFile(join(out,'manifest.json'),JSON.stringify({schemaVersion:1,scope:'Private Files parent iteration; accepted and excluded outcomes explicitly separate.',finalSource:final,files:entries},null,2),{flag:'wx'});assert.equal((await coreVerificationInputs(root)).sourceFingerprint,final);console.log(JSON.stringify({stage:out,artifacts:entries.length,bytes:entries.reduce((n,e)=>n+e.bytes,0),finalSource:final}));
