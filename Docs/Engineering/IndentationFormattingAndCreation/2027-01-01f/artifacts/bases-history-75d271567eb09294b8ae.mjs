import assert from 'node:assert/strict';
import {readFile,writeFile,readdir,lstat,realpath} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute,extname} from 'node:path';
import {createHash} from 'node:crypto';

const directory=import.meta.dirname,root=resolve(directory,'../../../..'),sha=b=>createHash('sha256').update(b).digest('hex');
const inside=(base,path)=>{const r=relative(base,path);return !isAbsolute(r)&&r!=='..'&&!r.startsWith('..\\')&&!r.startsWith('../')};
const options=Object.fromEntries(process.argv.slice(2).map(value=>{const m=/^--(config|native|opfs|runtime|actors|images|helpers|historical|out)=(.+)$/.exec(value);assert.ok(m,value);return[m[1],resolve(m[2])]}));
for(const key of['config','native','opfs','runtime','actors','images','helpers','historical','out'])assert.ok(options[key],key);
assert.ok(inside(directory,options.out));await assert.rejects(lstat(options.out),{code:'ENOENT'});
const json=async path=>JSON.parse(await readFile(path,'utf8')),config=await json(options.config),source=await json(config.sourceManifest),runtime=await json(options.runtime),actors=await json(options.actors),images=await json(options.images),helpers=await json(options.helpers),historical=await json(options.historical);
assert.equal(source.sourceFingerprint,config.fingerprint);assert.equal(source.sources.length,config.sourceInputs);assert.notEqual(source.sourceFingerprint,'d650f8c912d3e13bd6387367cfbf449789f85e28fb91d342f270fe78e2fc97d3');
assert.equal(runtime.status,'verified-runtime-evidence');assert.equal(runtime.actualSameCandidateRuntime,true);assert.equal(runtime.issue,'Slopsidian-dej.22.8');assert.equal(runtime.sourceFingerprint,source.sourceFingerprint);assert.equal(runtime.sourceInputs,source.sources.length);assert.equal(runtime.groups,56);assert.equal(runtime.creates,30);assert.equal(runtime.windows,4);
assert.equal(actors.status,'verified-owned-actors-absent');assert.equal(actors.sourceFingerprint,source.sourceFingerprint);assert.deepEqual(actors.live,[]);assert.deepEqual(actors.byId,[]);
assert.equal(images.status,'inspected-final-d2');assert.equal(images.sourceFingerprint,source.sourceFingerprint);assert.equal(images.sourceInputs,source.sources.length);
assert.equal(helpers.status,'collected-controlled-static-helper-sources');assert.equal(helpers.driverSha256,'ccf4824884d933cb15c16f481dbff49e7dd0be1678290664f65f19c3367d8bf2');assert.equal(helpers.files.length,14);
assert.equal(historical.status,'frozen-historical-artifacts-only');assert.equal(historical.actualFinalAcceptance,false);assert.equal(historical.reviewedHistoricalImages,7);
const files=new Map(),externalEmptyJournals=[],sessions=[],reviewByPath=new Map();
for(const image of images.images){const key=resolve(image.path).toLowerCase();assert.ok(!reviewByPath.has(key));reviewByPath.set(key,image);assert.equal(image.reviewed,true);assert.equal(image.sourceFingerprint,source.sourceFingerprint);assert.ok(image.caption&&image.inspection);}
async function add(path,metadata={}){
 path=resolve(path);assert.ok(inside(root,path),'Outside checkout artifact: '+path);const st=await lstat(path);assert.ok(st.isFile()&&!st.isSymbolicLink());assert.equal((await realpath(path)).toLowerCase(),path.toLowerCase());assert.ok(st.size<=8*1024*1024);
 const data=await readFile(path),key=path.toLowerCase(),existing=files.get(key),row={id:'bases-final-'+sha(relative(root,path).replaceAll('\\','/')).slice(0,20),path,role:'bases',kind:extname(path).slice(1)||'text',bytes:data.length,sha256:sha(data),...metadata};
 if(metadata.sha256)assert.equal(row.sha256,sha(data));if(metadata.bytes!==undefined)assert.equal(row.bytes,data.length);
 if(existing){assert.equal(existing.sha256,row.sha256);return existing}files.set(key,row);return row;
}
for(const row of historical.files){assert.equal(row.excludedFromFinalSessionAndImageCounts,true);await add(row.path,row);}
for(const path of[options.config,config.sourceManifest,options.runtime,options.actors,options.images,options.helpers,options.historical,import.meta.filename,join(directory,'prepare-bases-historical-manifest.mjs'),join(directory,'verify-bases-runtime.mjs'),join(directory,'collect-controlled-helpers-v2.mjs')])await add(path,{role:'review'});
for(const row of[...helpers.files,...helpers.externalPackages,helpers.lockfile])await add(row.path,{role:'review',bytes:row.bytes,sha256:row.sha256});
for(const anchor of runtime.anchors){const data=await readFile(anchor.path);assert.equal(data.length,anchor.bytes);assert.equal(sha(data),anchor.sha256,'Independent runtime input changed: '+anchor.path);}
async function walk(path,scope){for(const entry of await readdir(path,{withFileTypes:true})){assert.equal(entry.isSymbolicLink(),false);const child=join(path,entry.name);if(entry.isDirectory())await walk(child,scope);else await add(child,{scope});}}
for(const[provider,dir]of[['native',options.native],['opfs',options.opfs]]){
 assert.ok(inside(directory,dir));const reportPath=join(dir,'report.json'),report=await json(reportPath),session=report.session;
 assert.equal(report.status,'passed');assert.equal(report.host,provider);assert.equal(report.provider,provider);assert.equal(report.sourceFingerprint,source.sourceFingerprint);assert.equal(report.sourceInputs,source.sources.length);assert.deepEqual(report.config,config);assert.equal(report.collectorSha256,helpers.driverSha256);assert.equal(report.checks.length,28);assert.equal(report.created.length,15);
 const reportHash=sha(await readFile(reportPath));assert.ok(runtime.results.some(row=>row.host===provider&&resolve(row.report)===reportPath&&row.reportSha256===reportHash));
 const inspectionIds=[];
 for(const[index,capture]of report.captures.entries()){
  const image=reviewByPath.get(resolve(capture.path).toLowerCase());assert.ok(image,'Final capture was not inspected: '+capture.path);assert.equal(image.host,provider);assert.equal(resolve(image.report),reportPath);assert.equal(image.capturePointer,'/captures/'+index+'/path');
  const bytes=await readFile(capture.path);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(bytes.length,image.bytes);assert.equal(sha(bytes),image.sha256);assert.ok(bytes.readUInt32BE(16)>=320&&bytes.readUInt32BE(20)>=240);
  const added=await add(capture.path,{id:image.id,kind:'screenshot',reviewed:true,caption:image.caption,review:image.inspection,sourceFingerprint:source.sourceFingerprint,host:provider,capturePointer:image.capturePointer,report:reportPath,scope:capture.scope});inspectionIds.push(added.id);
 }
 assert.equal(inspectionIds.length,report.captures.length);assert.ok(inspectionIds.length>=7);
 for(const entry of await readdir(dir,{withFileTypes:true})){assert.equal(entry.isSymbolicLink(),false);if(entry.isFile())await add(join(dir,entry.name),{scope:'Fresh D2 '+provider+' raw runtime evidence.'});}
 await walk(join(dir,'session'),'Fresh D2 '+provider+' standalone session and raw host/log journal.');
 await walk(join(dir,'fixture'),provider==='native'?'Synthetic final native physical fixture bytes.':'Synthetic Node seed mirror only; actual OPFS byte proof is the raw-handle report inventory.');
 const rawJournals=[session.errorLogAudit.path,...session.errorLogAudit.nativePaths];
 for(const path of rawJournals){const bytes=await readFile(path);assert.equal(bytes.length,0);if(inside(root,path))await add(path,{scope:'Exact final owned empty raw error journal.'});else{const profile=resolve(report.profile);assert.ok(inside(profile,path)&&/[\\/]logs[\\/]/i.test(path));externalEmptyJournals.push({path,ownedProfile:profile,bytes:0,sha256:sha(bytes),role:'bases'});}}
 for(const path of[join(directory,relative(directory,dir)+'-launch.json'),join(directory,relative(directory,dir)+'-launch-events.jsonl'),join(directory,relative(directory,dir)+'.log')]){try{await lstat(path);await add(path,{role:'review'})}catch(error){if(error.code!=='ENOENT')throw error}}
 sessions.push({id:'bases-final-d2-'+provider,provider,host:provider==='native'?'native':'browser',report:reportPath,reportPointer:'',sessionPointer:'/session',sourcePointer:'/sourceFingerprint',checksPointer:'/checks',standaloneSession:join(dir,'session/session.json'),hostLog:join(dir,'session/host.log'),rawJournals,groups:28,windows:2,inspectionIds});
}
assert.equal(new Set(sessions.flatMap(session=>session.inspectionIds)).size,images.images.length);
for(const name of['run-frozen-bases-driver.mjs','observe-bases-owned-actors.ps1','bases-owned-actors-observations-d2.json']){const path=join(directory,name);try{await lstat(path);await add(path,{role:'review'})}catch(error){if(error.code!=='ENOENT')throw error}}
assert.equal(new Set([...files.values()].map(row=>row.id.toLowerCase())).size,files.size);
const result={schemaVersion:1,role:{id:'bases',status:'verified',child:'Slopsidian-dej.22.8',parent:'Slopsidian-dej.22',sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,groups:56,creates:30,windows:4,captures:images.images.length,scope:'Fresh hidden/unfocused native and genuine writable OPFS shared Bases creation on the same final D2 source. Finite root/configured-folder aliases, exact typed prospective values, dirty containing Source/session/selection/Undo retention, create-only conflicts, retired owners and acknowledged create retention. Root all-eight-gate/package/preservation/parent audit remains separately required.'},sessions,files:[...files.values()],externalEmptyJournals,independentRuntime:{path:options.runtime,sha256:sha(await readFile(options.runtime))},controlledHelpers:{path:options.helpers,sha256:sha(await readFile(options.helpers)),controlledSources:helpers.files.length},historical:{manifest:options.historical,sha256:sha(await readFile(options.historical)),runs:historical.runs,reviewedImages:7,excludedFromFinalSessionAndImageCounts:true},limits:runtime.limits};
await writeFile(options.out,JSON.stringify(result,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:result.role.status,role:'bases',sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,sessions:2,groups:56,creates:30,windows:4,captures:result.role.captures,files:result.files.length,totalBytes:result.files.reduce((sum,file)=>sum+file.bytes,0),output:options.out,sha256:sha(await readFile(options.out))}));
