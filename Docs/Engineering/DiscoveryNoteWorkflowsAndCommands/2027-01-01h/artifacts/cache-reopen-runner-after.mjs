import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {startWebServer} from '../../tools/serve-web.mjs';
import {createUiContext} from './ui-context-v2.mjs';
const dir=import.meta.dirname,root=resolve(dir,'../..'),q=JSON.stringify,sha=b=>createHash('sha256').update(b).digest('hex');
const options=Object.fromEntries(process.argv.slice(2).filter(a=>/^--[^=]+=/.test(a)).map(a=>{const at=a.indexOf('=');return[a.slice(2,at),a.slice(at+1)]}));
const json=async path=>JSON.parse((await readFile(path,'utf8')).replace(/^\ufeff/,''));
const safe=path=>{assert.ok(typeof path==='string'&&path&&!isAbsolute(path)&&!/[\\:\0]/.test(path)&&!path.split('/').some(part=>!part||part==='.'||part==='..'));return path};
const moduleSpecs=await json(resolve(options.modules??join(dir,'ui-modules.json'))),modules=[],inputs=new Map(),plugins=new Set(['file-explorer']),core={},app={markdownAutosave:false,newFileLocation:'current',newFileFolderPath:'',settingsPopoutWindow:false};
function mergeFields(target,fields,scope){for(const[key,value]of Object.entries(fields??{})){if(Object.hasOwn(target,key)){if(key==='userIgnoreFilters'){target[key]=[...new Set([...target[key],...value])];continue}assert.deepEqual(value,target[key],scope+'.'+key+' incompatible requirements');}else target[key]=structuredClone(value)}}
for(const spec of moduleSpecs){
 assert.match(spec.id,/^[a-z0-9-]+$/);const path=resolve(dir,spec.path),owned=relative(dir,path);assert.ok(owned&&!owned.startsWith('..')&&!isAbsolute(owned));const bytes=await readFile(path);assert.equal(sha(bytes),spec.sha256,'Frozen hook changed: '+spec.id);
 const dependencies=[];for(const dep of spec.dependencies??[]){const dependency=resolve(dir,dep.path),part=relative(dir,dependency);assert.ok(part&&!part.startsWith('..')&&!isAbsolute(part));const raw=await readFile(dependency);assert.equal(sha(raw),dep.sha256,'Frozen hook dependency changed');dependencies.push({...dep,path:dependency,bytes:raw.length})}
 const hook=await import(pathToFileURL(path).href);assert.equal(typeof hook.runCases,'function');assert.ok(Array.isArray(hook.inputs));
 for(const[path,value]of hook.inputs){safe(path);assert.ok(!path.startsWith('.obsidian/'),'Global config belongs to combined seed');assert.ok(typeof value==='string'||value instanceof Uint8Array);assert.ok(![...inputs.keys()].some(existing=>existing.toLowerCase()===path.toLowerCase()),'Duplicate fixture '+path);inputs.set(path,Buffer.from(value));}
 for(const id of hook.requirements?.corePlugins??[])plugins.add(id);
 for(const[id,values]of Object.entries(hook.requirements?.coreSettings??{})){if(core[id])assert.deepEqual(values,core[id]);else core[id]=structuredClone(values)}
 mergeFields(app,hook.requirements?.appSettings,'app');modules.push({spec:{...spec,path,bytes:bytes.length,dependencies},hook});
}
const initialConfig={app:structuredClone(app),core:structuredClone(core)};
inputs.set('.obsidian/app.json',Buffer.from(q(app)));inputs.set('.obsidian/core-plugins.json',Buffer.from(q([...plugins])));
for(const[id,values]of Object.entries(core)){assert.match(id,/^[a-z0-9-]+$/);inputs.set('.obsidian/'+id+'.json',Buffer.from(q(values)));}
const providers=options.provider?[options.provider]:['native','opfs','cached-readonly'];assert.ok(providers.every(p=>['native','opfs','cached-readonly'].includes(p)));
if(!process.argv.includes('--run')){console.log(q({status:'prepared-no-hosts',providers,modules:modules.map(m=>m.spec),files:inputs.size,bytes:[...inputs.values()].reduce((s,b)=>s+b.length,0),corePlugins:[...plugins],requirements:'--run --runtime=... --proof=... --expected-source=... --output=ui-batch-h-N'}));process.exit(0)}
for(const key of ['runtime','proof','expected-source','output'])assert.ok(options[key]);assert.match(options.output,/^ui-batch-h-[1-9][0-9]*$/);assert.match(options['expected-source'],/^[a-f0-9]{64}$/);
const runtimePath=resolve(options.runtime),proofPath=resolve(options.proof),runtime=await json(runtimePath),proof=await json(proofPath),source=await json(runtime.sourceManifest);
assert.equal(runtime.runtimeReady,true);assert.equal(runtime.fingerprint,options['expected-source']);assert.equal(source.sourceFingerprint,runtime.fingerprint);assert.equal(source.sources.length,runtime.sourceInputs);assert.equal(proof.status,'verified');assert.equal(proof.sourceFingerprint,source.sourceFingerprint);assert.deepEqual(await coreVerificationInputs(root),source);
const output=join(dir,options.output);await mkdir(output);for(const[path,name]of [[import.meta.filename,'executed-runner.mjs'],[join(dir,'ui-context-v2.mjs'),'executed-context.mjs'],[runtimePath,'executed-runtime.json'],[proofPath,'executed-package-proof.json']])await copyFile(path,join(output,name));for(const{spec}of modules){const moduleDir=join(output,'executed-modules',spec.id);await mkdir(moduleDir,{recursive:true});await copyFile(spec.path,join(moduleDir,spec.path.split(/[\\/]/).at(-1)));for(const dep of spec.dependencies)await copyFile(dep.path,join(moduleDir,dep.path.split(/[\\/]/).at(-1)));}
const report={schemaVersion:1,status:'running',sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,modules:modules.map(m=>m.spec),seed:[...inputs].map(([path,b])=>({path,bytes:b.length,sha256:sha(b)})),initialConfig,providers:{},scope:'Synthetic actual integrated H application. Background native, genuine OPFS and cached-only readonly provider. All lanes share one session and one actual restart per provider. Existing strict 10-second normal exits and CDP budgets unchanged.'};
const persist=()=>writeFile(join(output,'report.json'),q(report,null,2)+'\n');let server,ctx;
const scalar=value=>JSON.parse(q(value,(_,v)=>typeof v==='function'?undefined:v));
async function config(page,expected){const actual=await page.evaluate('(()=>{const e='+q(expected)+';return{app:Object.fromEntries(Object.keys(e.app).map(key=>[key,app.vault.getConfig(key)])),core:Object.fromEntries(Object.keys(e.core).map(id=>[id,Object.fromEntries(Object.keys(e.core[id]).map(key=>[key,app.core.state(id).settings[key]]))]))}})()');assert.deepEqual(actual,expected);return actual}
async function exactInventory(page,expected){const actual=await page.evaluate('app.vault.getFiles().map(file=>file.path).sort()'),known=[...expected.keys()].filter(path=>!path.startsWith('.obsidian/')).sort();assert.deepEqual(actual,known);}
try{
 await persist();if(providers.some(p=>p!=='native'))server=await startWebServer({port:0,output:runtime.web});
 for(const provider of providers){
  assert.deepEqual(await coreVerificationInputs(root),source);const host=report.providers[provider]={status:'running',lanes:[]},hostOutput=join(output,provider);await mkdir(hostOutput);const expected=new Map([...inputs].filter(([path])=>!path.startsWith('.obsidian/'))),expectedConfig=structuredClone(initialConfig),callbacks=[];
  ctx=await createUiContext({root,runtime,source,provider,endpoint:server?.endpoint,output:hostOutput,inputs:[...inputs],record:host,persist});
  for(const{spec,hook}of modules){
   const laneOutput=join(hostOutput,spec.id);await mkdir(laneOutput);const result=await hook.runCases({...ctx,page:ctx.page,session:ctx.session,output:laneOutput,capture:(id,caption,page)=>ctx.capture(spec.id+'-'+id,caption,page)});assert.ok(['passed','awaiting-shared-restart'].includes(result.status));assert.equal(result.sourceFingerprint,source.sourceFingerprint);
   for(const[path,value]of Object.entries(result.expectedFiles??{})){safe(path);assert.ok(!path.startsWith('.obsidian/'));expected.set(path,Buffer.from(value))}
   mergeFields(expectedConfig.app,result.expectedConfigFields?.app,'restored app');for(const[id,value]of Object.entries(result.expectedConfigFields?.core??{})){if(Object.hasOwn(expectedConfig.core,id))assert.deepEqual(value,expectedConfig.core[id]);else expectedConfig.core[id]=value}
   host.lanes.push({id:spec.id,beforeRestart:scalar(result)});if(result.afterRestart)callbacks.push({spec,callback:result.afterRestart});await persist();
  }
  host.beforeRestart={files:await ctx.verifyExpectedFiles(expected),config:await config(ctx.page,expectedConfig)};await exactInventory(ctx.page,expected);const oldPid=ctx.session.child.pid,oldOrdinal=host.sessions.length;
  await ctx.restart({label:'all-H-lanes-integrated'});const witness={oldPid,newPid:ctx.session.child.pid,oldSession:oldOrdinal,newSession:host.sessions.length,normalPreviousShutdown:host.sessions[oldOrdinal-1].report.shutdown};assert.notEqual(witness.oldPid,witness.newPid);host.sharedRestart=witness;
  for(const{spec,callback}of callbacks){const result=await callback({page:ctx.page,session:ctx.session,capture:(id,caption,page)=>ctx.capture(spec.id+'-'+id,caption,page),witness});assert.equal(result.status,'passed');host.lanes.find(l=>l.id===spec.id).afterRestart=scalar(result);await persist()}
  host.final={files:await ctx.verifyExpectedFiles(expected),config:await config(ctx.page,expectedConfig)};await exactInventory(ctx.page,expected);await ctx.close();ctx=null;host.status='passed';assert.deepEqual(await coreVerificationInputs(root),source);await persist();console.log(q({provider,status:'passed',lanes:host.lanes.length,captures:host.captures.length,normalSessions:host.sessions.length}));
 }
 report.status='passed';await persist();
}catch(error){report.status='failed';report.error=error.stack;if(ctx)try{await ctx.abort(error)}catch(cleanupError){report.cleanupError=cleanupError.stack}await persist();throw error}finally{if(server)await server.close()}
