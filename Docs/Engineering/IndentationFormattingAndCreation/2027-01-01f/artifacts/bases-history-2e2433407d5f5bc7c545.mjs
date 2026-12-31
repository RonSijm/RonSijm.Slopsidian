import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,lstat,realpath} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute,extname} from 'node:path';
import {createHash} from 'node:crypto';

const directory=import.meta.dirname,sha=b=>createHash('sha256').update(b).digest('hex');
const inside=(base,path)=>{const r=relative(base,path);return !isAbsolute(r)&&r!=='..'&&!r.startsWith('..\\')&&!r.startsWith('../')};
const options=Object.fromEntries(process.argv.slice(2).map(value=>{const m=/^--(out)=(.+)$/.exec(value);assert.ok(m,value);return[m[1],resolve(m[2])]}));
assert.ok(options.out&&inside(directory,options.out));await assert.rejects(lstat(options.out),{code:'ENOENT'});
const expectedPins=new Map([
 ['validate-inferred-root-creation-v5.mjs','ccf4824884d933cb15c16f481dbff49e7dd0be1678290664f65f19c3367d8bf2'],
 ['verify-bases-runtime.mjs','ddb2552d52aa94a70219fccdd5c0b2046bf0aae48a1fef196d33b0da207dbbba'],
 ['bases-controlled-helpers-pre-d2-v2.json','ab7d56f75298a9dd41183bbe4948d411d11930fd71d1f5ab7ec8ee16b9c34565'],
 ['bases-image-review-d1.json','a90dffe2fecd4f93643cd7da13eefdd59053d78fa8bfcc2465a3019104c146cc'],
 ['parent-obligation-audit-v2.json','e2c778a4ebd83d60d1a1b10b2ca1955ae7cccc970fc92aa7c983ab0c2f574158'],
 ['historical-remainder-disposition-v2.json','8394297a0e920612b31983c140dc91621e660161006fb4b51deb4eeaf99599e2'],
 ['original-parent-card.json','0da7b45aeb51a001561d1a5577f1a90a07b489177a33dea08232f15c075dd468'],
 ['grammar-root-assertion/proof-and-delta.json','2db3f108c35d299b8bae6888d3a01c7a15cfd499900b9969c51a74a123451ebe']
]);
for(const[name,pin]of expectedPins)assert.equal(sha(await readFile(join(directory,name))),pin,name);
const review=JSON.parse(await readFile(join(directory,'bases-image-review-d1.json'),'utf8'));
assert.equal(review.status,'inspected-historical-d1-only');assert.equal(review.images.length,7);
const imageReviews=new Map(review.images.map(image=>[resolve(image.path).toLowerCase(),image]));
const files=new Map(),ignoredSupport=new Set(['prepare-bases-historical-manifest.mjs','build-bases-final-fragment.mjs','run-frozen-bases-driver.mjs','observe-bases-owned-actors.ps1']);
async function add(path,scope='Historical reference/private/pre-D2 evidence; source labels remain in the unchanged raw artifact.'){
 path=resolve(path);assert.ok(inside(directory,path));const st=await lstat(path);assert.ok(st.isFile()&&!st.isSymbolicLink(),path);assert.equal((await realpath(path)).toLowerCase(),path.toLowerCase());assert.ok(st.size<=8*1024*1024,path);
 const bytes=await readFile(path),name=relative(directory,path).replaceAll('\\','/'),key=path.toLowerCase(),reviewed=imageReviews.get(key);
 const entry={id:reviewed?.id??'bases-historical-'+sha(name).slice(0,20),path,relative:name,role:'historical',kind:reviewed?'screenshot':extname(path)==='.png'?'historical-capture':extname(path).slice(1)||'text',bytes:bytes.length,sha256:sha(bytes),scope,excludedFromFinalSessionAndImageCounts:true};
 if(reviewed){assert.equal(entry.sha256,reviewed.sha256);assert.equal(entry.bytes,reviewed.bytes);assert.equal(reviewed.reviewed,true);Object.assign(entry,{caption:reviewed.caption,review:reviewed.inspection,reviewed:true,sourceFingerprint:reviewed.sourceFingerprint,host:reviewed.host,report:reviewed.report,capturePointer:reviewed.capturePointer});}
 if(extname(path)==='.png'&&!reviewed)Object.assign(entry,{reviewed:false,caption:'Unreviewed historical capture retained in its original failed/intermediate session; excluded from final image counts.'});
 const old=files.get(key);if(old)assert.equal(old.sha256,entry.sha256);else files.set(key,entry);
}
async function walk(path,scope){for(const entry of await readdir(path,{withFileTypes:true})){assert.equal(entry.isSymbolicLink(),false);const child=join(path,entry.name);if(entry.isDirectory())await walk(child,scope);else await add(child,scope);}}
async function optionalWalk(path,scope){try{await lstat(path)}catch(error){if(error.code==='ENOENT')return;throw error}await walk(path,scope);}
const runNames=['bases-creation-native-1','bases-creation-native-2','bases-creation-opfs-1'],runs=[];
for(const name of runNames){
 const dir=join(directory,name),report=JSON.parse(await readFile(join(dir,'report.json'),'utf8'));
 assert.equal(report.sourceFingerprint,'d650f8c912d3e13bd6387367cfbf449789f85e28fb91d342f270fe78e2fc97d3');assert.equal(report.sourceInputs,1417);
 const scope='Historical intermediate D1 '+name+' on '+report.sourceFingerprint+'/1417; excluded from D2 sessions, inspection IDs and acceptance counts.';
 for(const entry of await readdir(dir,{withFileTypes:true})){assert.equal(entry.isSymbolicLink(),false);if(entry.isFile())await add(join(dir,entry.name),scope);}
 await walk(join(dir,'session'),scope+' Raw session/log/error journal retained.');
 await walk(join(dir,'fixture'),scope+(report.host==='opfs'?' Synthetic Node seed mirror only; live OPFS was measured through raw handles in report.json.':' Synthetic physical native fixture retained.'));
 await optionalWalk(join(dir,'data/smoke-profile-budget/logs'),scope+' Owned native journal retained.');
 await optionalWalk(join(dir,'profile/logs'),scope+' Owned host journal retained.');
 for(const journal of[report.session?.errorLogAudit?.path,...(report.session?.errorLogAudit?.nativePaths??[])].filter(Boolean)){assert.ok(inside(directory,journal));await add(journal,scope+' Exact raw audit input retained.');}
 runs.push({name,status:report.status,host:report.host,sourceFingerprint:report.sourceFingerprint,sourceInputs:report.sourceInputs,collectorSha256:report.collectorSha256,groups:report.checks.length,creates:report.created.length,captures:report.captures.length,report:join(dir,'report.json'),standaloneSession:join(dir,'session/session.json'),hostLog:join(dir,'session/host.log'),excludedFromFinalSessionAndImageCounts:true,disposition:name==='bases-creation-native-1'?'Failed frozen v4 harness expectation forgot prior acknowledged Rows/Untitled 2.md; exact failure preserved. Later v5 predicts from fixture plus prior acknowledgements and conflicts.':'Passed finite feature runtime on intermediate D1, which remains excluded because D1 had the obsolete root test expectation and a separate menu lifecycle correction.'});
}
for(const entry of await readdir(directory,{withFileTypes:true})){
 assert.equal(entry.isSymbolicLink(),false);if(runNames.includes(entry.name)||ignoredSupport.has(entry.name)||resolve(join(directory,entry.name))===options.out||entry.name.startsWith('bases-support-'))continue;
 if(entry.isDirectory())await walk(join(directory,entry.name));else await add(join(directory,entry.name));
}
for(const image of review.images)assert.ok(files.has(resolve(image.path).toLowerCase()));
const inventory=JSON.parse(await readFile(join(directory,'bases-controlled-helpers-pre-d2-v2.json'),'utf8'));
for(const row of[...inventory.files,...inventory.externalPackages,inventory.lockfile]){const data=await readFile(row.path);assert.equal(data.length,row.bytes);assert.equal(sha(data),row.sha256,'Controlled helper changed: '+row.path);}
const result={schemaVersion:1,status:'frozen-historical-artifacts-only',actualFinalAcceptance:false,createdAt:new Date().toISOString(),runs,reviewedHistoricalImages:7,files:[...files.values()].sort((a,b)=>a.relative.localeCompare(b.relative)),pins:[...expectedPins].map(([path,sha256])=>({path:join(directory,path),sha256})),helperInventory:{path:join(directory,'bases-controlled-helpers-pre-d2-v2.json'),sha256:sha(await readFile(join(directory,'bases-controlled-helpers-pre-d2-v2.json'))),controlledSources:inventory.files.length,verifiedUnchanged:true},excluded:['Chromium/Electron profile cache trees and unrelated native data; exact owned journals are included.','No historical report/session/capture contributes to final D2 sessions, inspection IDs or counts.'],scope:'Immutable selection of all prior parent-audit proof/driver files and all three D1 raw runs, created-byte receipts, synthetic fixture bytes, session logs and exact journals. Seven previously inspected D1 images keep their historical review metadata; all other historical captures remain explicitly unreviewed. Root final gates, final same-candidate runtimes and parent closure remain pending.'};
await writeFile(options.out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:result.status,files:result.files.length,bytes:result.files.reduce((sum,file)=>sum+file.bytes,0),runs:runs.map(run=>({name:run.name,status:run.status})),reviewedHistoricalImages:7,output:options.out,sha256:sha(await readFile(options.out))}));
