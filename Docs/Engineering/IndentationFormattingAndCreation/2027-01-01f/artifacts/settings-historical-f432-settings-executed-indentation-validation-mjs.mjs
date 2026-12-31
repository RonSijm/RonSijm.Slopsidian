import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir,lstat} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {seed,seedManifest,sha,makeCache,installBoundary,seedRecent,seedCache,opfsInventory,cacheInventory} from './indentation-fixture.mjs';
import {runEditorIndentation} from './indentation-workflow.mjs';
const q=JSON.stringify,args=Object.fromEntries(process.argv.slice(2).filter(value=>value.startsWith('--')&&value.includes('=')).map(value=>{const at=value.indexOf('=');return[value.slice(2,at),value.slice(at+1)];})),root=resolve(args.root??resolve(import.meta.dirname,'../../../..'));
const {launchPerformanceSession}=await import(pathToFileURL(join(root,'.runtime/roadmap-next-2026-12-30/hidden-session.mjs')));
const {connectCdp}=await import(pathToFileURL(join(root,'tools/performance/cdp.mjs')));
const {connectSettingsTarget}=await import(pathToFileURL(join(root,'tools/settings-target.mjs')));
const {createErrorLogAudit}=await import(pathToFileURL(join(root,'tools/error-log-audit.mjs')));
const {prepareBrowserFixture}=await import(pathToFileURL(join(root,'tools/performance/browser-fixture.mjs')));
const {coreVerificationInputs}=await import(pathToFileURL(join(root,'tools/core-verification-inputs.mjs')));
const {startWebServer}=await import(pathToFileURL(join(root,'tools/serve-web.mjs')));
assert.ok(process.argv.includes('--root-authorized'),'Actual Settings actors need Root runtime-ready authorization');
assert.ok(args.candidate&&args.output,'Supply --candidate=<absolute final candidate> --output=<fresh owned directory> --host=native|opfs|readonly|all --root-authorized');
const candidate=resolve(args.candidate),output=resolve(args.output),suffix=relative(import.meta.dirname,output),hosts=!args.host||args.host==='all'?['native','opfs','readonly']:[args.host];
assert.ok(suffix&&!suffix.startsWith('..')&&!isAbsolute(suffix));assert.ok(hosts.every(host=>['native','opfs','readonly'].includes(host)));
const source=JSON.parse(await readFile(join(candidate,'source.json'),'utf8'));assert.deepEqual(await coreVerificationInputs(root),source);
const work=(await readFile(join(candidate,'package.log'),'utf8')).match(/^PACKAGE_WORK (.+)\r?$/m)?.[1]?.trim();assert.ok(work);
const release=JSON.parse(await readFile(join(work,'out/release-manifest.json'),'utf8'));assert.equal(release.source.coreVerificationInputs,source.sourceFingerprint);assert.equal(release.sourceUnchangedDuringBuild,true);
const published=join(candidate,'published-web');assert.equal(JSON.parse(await readFile(join(published,'wwwroot/core-verification.json'),'utf8')).sourceFingerprint,source.sourceFingerprint);
await mkdir(output);const helpers=['indentation-validation.mjs','indentation-workflow.mjs','indentation-fixture.mjs','provider-fixture-ports.mjs'];
const report={schemaVersion:1,role:'settings',child:'Slopsidian-v16.15.9',status:'running',sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,candidate,packageWork:work,published,scope:'Actual native indentation/defaults/slider/reset/status controls and Source/LP/Reading consumers on Native/genuine OPFS/genuine cache-only providers, real SDK StateField and raw CRLF fixture bytes. Controlled held-writer scheduling only; no external delivery/OS input/full-original event-engine claim.',helpers:[],hosts:{}};
for(const name of helpers){const bytes=await readFile(join(import.meta.dirname,name));report.helpers.push({file:name,bytes:bytes.length,sha256:sha(bytes)});await writeFile(join(output,'executed-'+name),bytes,{flag:'wx'});}
report.externalHelpers=[];
for(const path of ['.runtime/roadmap-next-2026-12-30/hidden-session.mjs','tools/core-verification-inputs.mjs','tools/performance/cdp.mjs','tools/settings-target.mjs','tools/error-log-audit.mjs','tools/performance/browser-fixture.mjs','tools/serve-web.mjs']){const bytes=await readFile(join(root,path)),retained='used-'+path.split('/').at(-1);report.externalHelpers.push({path,retained,bytes:bytes.length,sha256:sha(bytes)});await writeFile(join(output,retained),bytes,{flag:'wx'});}
const save=()=>writeFile(join(output,'report.json'),q(report,null,2)+'\n');await save();
let server;
async function socketClosed(connection,requestClose){
 const socket=connection.socket;if(socket.readyState===WebSocket.CLOSED)return{closed:true,alreadyClosed:true,requestClose};let timer;
 const promise=new Promise((yes,no)=>{const done=event=>{clearTimeout(timer);socket.removeEventListener('close',done);yes({closed:true,alreadyClosed:false,requestClose,code:event.code,reason:event.reason,wasClean:event.wasClean});};socket.addEventListener('close',done,{once:true});timer=setTimeout(()=>{socket.removeEventListener('close',done);no(Error('Owned Settings socket did not close normally'));},3000);});
 if(requestClose)connection.close();return promise;
}
async function physicalInventory(directory){
 const files=[];const walk=async(dir,prefix='')=>{for(const entry of await readdir(dir,{withFileTypes:true})){assert.equal(entry.isSymbolicLink(),false);const path=prefix+entry.name;if(entry.isDirectory())await walk(join(dir,entry.name),path+'/');else{assert.ok(entry.isFile());const bytes=await readFile(join(dir,entry.name));files.push({path,bytes:bytes.length,sha256:sha(bytes)});}}};await walk(directory);return{files:files.sort((a,b)=>a.path.localeCompare(b.path))};
}
function verifyStorage(state,cache){
 if(state.provider==='readonly'){
  assert.deepEqual(state.afterStorage.blobs,cache.blobs.map(({key,bytes,sha256})=>({key,bytes,sha256})).sort((a,b)=>a.key.localeCompare(b.key)));
  assert.deepEqual(state.beforeStorage.blobs,state.afterStorage.blobs);
  const allowed=new Set(['preference:'+cache.id+':app','preference:'+cache.id+':appearance','preference:'+cache.id+':workspace','preference:'+cache.id+':core']);
  const before=new Map(state.beforeStorage.records.map(row=>[row.key,row])),after=new Map(state.afterStorage.records.map(row=>[row.key,row]));state.changedRecords=[];
  for(const key of new Set([...before.keys(),...after.keys()]))if(q(before.get(key))!==q(after.get(key))){assert.ok(allowed.has(key),'Unexpected cache record mutation: '+key);state.changedRecords.push({key,before:before.get(key)??null,after:after.get(key)??null});}
  for(const id of ['app','appearance']){const record=after.get('preference:'+cache.id+':'+id);if(id==='appearance'&&!record){assert.deepEqual(state.initial.appearance,state.final.appearance);continue;}assert.ok(record);assert.deepEqual(record.value.data,state.final[id].data);assert.equal(record.value.version,state.final[id].version);}
 }else{
  const byPath=new Map(state.afterStorage.files.map(file=>[file.path,file])),allowed=new Set(['.obsidian/app.json','.obsidian/appearance.json','.obsidian/vault-dotnet-workspace.json','.obsidian/core-plugins.json']);
  for(const entry of seedManifest){const actual=byPath.get(entry.path);assert.ok(actual,'Missing saved fixture '+entry.path);if(!allowed.has(entry.path)){assert.equal(actual.bytes,entry.bytes,entry.path);assert.equal(actual.sha256,entry.sha256,entry.path);}}
  for(const entry of state.afterStorage.files)assert.ok(seedManifest.some(seed=>seed.path===entry.path)||allowed.has(entry.path),'Unexpected saved fixture path '+entry.path);
  for(const id of ['app','appearance']){const file=byPath.get('.obsidian/'+id+'.json');assert.ok(file);assert.equal(file.sha256,state.final[id].version,'Actual full configuration acknowledgement matches raw persisted SHA '+id);}
 }
 state.storageVerified=true;
}
async function normalAudit(session,dir){
 assert.equal(session.report.status,'passed');assert.equal(session.report.shutdown.forced,false);assert.equal(session.report.shutdown.exited,true);assert.ok(session.report.shutdown.elapsedMs===undefined||session.report.shutdown.elapsedMs<10000);
 if(session.report.host==='browser'){assert.equal(session.report.shutdown.acknowledged,true);assert.equal(session.report.shutdown.deadlineHit,false);}
 assert.equal(session.report.errorLogAudit.status,'passed');assert.equal(session.report.errorLogAudit.records,0);assert.equal(session.report.errorLogAudit.expected,0);assert.equal(session.report.errorLogAudit.includesFinalTeardown,true);
 const last=new Map();for(const window of session.report.windows.states){assert.equal(window.isVisible,false);assert.equal(window.isFocused,false);assert.equal(window.events.show,0);assert.equal(window.events.focus,0);last.set(window.id,window);}for(const window of last.values())assert.ok(window.closed===true||window.destroyed===true);
 const journals=[];for(const path of[session.report.errorLogAudit.path,...session.report.errorLogAudit.nativePaths]){const entry=await lstat(path);assert.equal(entry.isFile(),true);assert.equal(entry.isSymbolicLink(),false);const bytes=await readFile(path);assert.equal(bytes.length,0);const retained=join(dir,'journal-'+journals.length+'.jsonl');await writeFile(retained,bytes,{flag:'wx'});journals.push({path,retained,bytes:0,sha256:sha(bytes)});}
 return{normalUnforcedShutdown:true,includesFinalTeardown:true,windows:last.size,errorRecords:0,journals,session:join(dir,'session/session.json'),log:join(dir,'session/host.log')};
}
try{
 if(hosts.some(host=>host!=='native'))server=await startWebServer({port:0,output:published});
 for(const host of hosts){
  const dir=join(output,host);await mkdir(dir);const fixture=join(dir,'fixture');await mkdir(fixture);for(const[path,text]of seed){const file=join(fixture,path);await mkdir(resolve(file,'..'),{recursive:true});await writeFile(file,text,{flag:'wx'});}
  const profile=host==='native'?join(dir,'data/smoke-profile-budget'):join(dir,'profile'),dataDirectory=join(dir,'data'),name='Budget-'+randomUUID(),localId='browser-vault:'+randomUUID(),cache=makeCache(),driverOwner=randomUUID();
  const state=report.hosts[host]={status:'running',provider:host,fixture,profile,dataDirectory,name,localId,driverOwner,sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,seed:seedManifest,cached:host==='readonly'?cache:null,checks:[],captures:[],auxiliaryWindows:[],acknowledgements:[],externalRequests:[]};await save();
  const session=await launchPerformanceSession({root,host:host==='native'?'native':'browser',executable:host==='native'?join(work,'stage/Slopsidian/Slopsidian.exe'):join(root,'node_modules/electron/dist/electron.exe'),vault:fixture,profile,dataDirectory,url:server?.endpoint,output:join(dir,'session')}),page=session.page,auxiliaries=new Set(),allAux=[];
  const evaluate=(fn,...values)=>page.evaluate('('+fn.toString()+')('+values.map(q).join(',')+')');
  const ready=()=>page.evaluate('(async()=>{await app.settingsController.selected?.whenIdle?.();await app.configuration.whenIdle();await app.workspace.whenIdle();await app.core.whenIdle();await app.plugins.whenIdle();await app.appearance.whenIdle()})()');
  const storage=()=>host==='native'?physicalInventory(fixture):host==='opfs'?evaluate(opfsInventory,name):evaluate(cacheInventory);
  const capture=async(client,name,caption,selector)=>{
   await client.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:2,y:2});
   const geometry=await client.evaluate(`(async()=>{const shell=document.querySelector('[data-settings-shell]'),region=document.querySelector(${q(selector??'[data-settings-shell]')});if(!region)throw Error('Missing actual principal Editor preference region');region.scrollIntoView({block:'center'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const rect=region.getBoundingClientRect();return{viewport:{width:innerWidth,height:innerHeight},region:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},principalVisible:region.checkVisibility(),bodyClass:document.body.className,focused:{tag:document.activeElement?.tagName,text:document.activeElement?.textContent?.slice(0,120),key:document.activeElement?.closest('[data-setting-key]')?.dataset.settingKey},controls:[...region.querySelectorAll('input:not([type=hidden]),textarea,select,button')].filter(e=>e.checkVisibility()).map(e=>{const r=e.getBoundingClientRect();return{tag:e.tagName,text:e.textContent?.slice(0,100),label:e.getAttribute('aria-label'),disabled:e.disabled,x:r.x,y:r.y,width:r.width,height:r.height}})}})()`);
   const{region:r,viewport:v}=geometry;assert.equal(geometry.principalVisible,true);assert.ok(r.x>=0&&r.y>=0&&r.x+r.width<=v.width+1&&r.y+r.height<=v.height+1,'Principal Settings region fits the actual viewport');
   const bytes=Buffer.from((await client.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64'),path=join(dir,name+'.png');await writeFile(path,bytes,{flag:'wx'});state.captures.push({name,path,bytes:bytes.length,sha256:sha(bytes),caption,geometry,reviewed:false});await save();
  };
  const connectAux=async()=>{
   const targets=await session.until(async()=>{const values=await(await fetch(session.endpoint+'/json/list',{signal:AbortSignal.timeout(5000)})).json(),matches=values.filter(target=>target.type==='page'&&target.url==='about:blank'&&target.title==='Settings');assert.ok(matches.length<=1);return matches.length?matches:null;},'exact owned Settings target',20000),target=targets[0],entry={target,record:{status:'connecting',targetId:target.id,exceptions:[],consoleErrors:[],dialogs:[],diagnostics:[],sockets:[]},monitor:null,remote:null,retired:false};
   state.auxiliaryWindows.push(entry.record);allAux.push(entry);auxiliaries.add(entry);entry.audit=createErrorLogAudit(dir,'settings-aux-'+allAux.length);
   entry.monitor=await connectCdp(target.webSocketDebuggerUrl);entry.monitor.onEvent(message=>{entry.audit.onEvent(message);if(message.method==='Runtime.exceptionThrown'){entry.record.exceptions.push(message.params.exceptionDetails);session.report.exceptions.push({surface:'settings',targetId:target.id,...message.params.exceptionDetails});}if(message.method==='Page.javascriptDialogOpening'){entry.record.dialogs.push(message.params);session.report.dialogs.push({surface:'settings',targetId:target.id,...message.params});}if(message.method==='Runtime.consoleAPICalled'&&message.params.type==='error'){const text=(message.params.args??[]).map(arg=>arg.value??arg.description).join(' ');entry.record.consoleErrors.push(text);session.report.consoleErrors.push('Owned Settings '+target.id+': '+text);}if(message.method==='Runtime.consoleAPICalled'&&message.params.args?.[0]?.value==='SLOPSIDIAN_DIAGNOSTIC')entry.record.diagnostics.push(message.params.args[1]?.value);});
   await entry.monitor.send('Runtime.enable');await entry.monitor.send('Page.enable');
   const identityExpression='({name:window.name,url:location.href,title:document.title,owner:window.opener?.__settingsNavigationDriverOwner??null,ownedByMain:!!window.opener&&window.opener.app?.settingsController?.surface?.window===window,root:window.opener?.app?.vault.rootPath??null})';
   entry.record.identity=await entry.monitor.evaluate(identityExpression);assert.deepEqual(entry.record.identity,{name:'slopsidian-settings',url:'about:blank',title:'Settings',owner:driverOwner,ownedByMain:true,root:host==='native'?fixture:host==='opfs'?localId:cache.id});
   const remote=await connectSettingsTarget(session.endpoint,{background:true,targetTitle:'Settings',width:1280,height:900});assert.equal(remote.target.id,target.id);entry.remote={...remote,send:remote.command};
   // The existing Settings target helper exposes command/evaluate/click/press;
   // only its explicit CDP command method is adapted to the shared interface.
   assert.deepEqual(await remote.evaluate(identityExpression),entry.record.identity);entry.record.status='connected';await save();return entry;
  };
  const retireAux=async(entry,productClosed)=>{
   if(entry.retired)return;
   if(productClosed){await session.until(async()=>!(await(await fetch(session.endpoint+'/json/list',{signal:AbortSignal.timeout(5000)})).json()).some(target=>target.id===entry.target.id),'normal exact Settings target removal',20000);entry.record.targetRemoved=true;entry.record.sockets.push(await socketClosed(entry.monitor,false));}
   else entry.record.sockets.push(await socketClosed(entry.monitor,true));
   if(entry.remote){entry.record.controllerErrors=[...entry.remote.errors];entry.remote.disconnect();entry.record.controllerDisconnected=true;}
   entry.retired=true;entry.record.status=productClosed?'closed':'disconnected';auxiliaries.delete(entry);assert.deepEqual(entry.record.exceptions,[]);assert.deepEqual(entry.record.consoleErrors,[]);assert.deepEqual(entry.record.dialogs,[]);assert.deepEqual(entry.record.diagnostics,[]);assert.deepEqual(entry.record.controllerErrors??[],[]);await save();
  };
  try{
   await page.send('Network.enable');if(host!=='native'){await page.send('Network.setBlockedURLs',{urls:['https://*']});await page.send('Page.addScriptToEvaluateOnNewDocument',{source:'('+installBoundary.toString()+')()'});}
   page.onEvent(message=>{if(message.method==='Network.requestWillBeSent'){const url=new URL(message.params.request.url);if(['http:','https:'].includes(url.protocol)&&url.origin!==new URL(host==='native'?session.endpoint:server.endpoint).origin&&!/^http:\/\/127\.0\.0\.1:\d+\//.test(url.href))state.externalRequests.push({url:url.href,method:message.params.request.method});}});
   await evaluate(installBoundary);
   if(host!=='native'){
    if(host==='opfs'){state.preparation=await evaluate(prepareBrowserFixture,name,seed,seedManifest);await page.wait('__budgetMount.ready||__budgetMount.error','owned OPFS seed');assert.equal(await page.evaluate('__budgetMount.error'),null);assert.equal(await page.evaluate('__budgetMount.pickerCalls'),0);await page.evaluate('__budgetMount.restorePicker()');state.recent=await evaluate(seedRecent,name,localId);}
    else state.cachePreparation=await evaluate(seedCache,cache.mounts,cache.blobs);
    await page.send('Page.reload');await session.until(async()=>{try{return await page.evaluate('typeof app!=="undefined"&&app.workspace&&app.settingsController&&typeof slopsidianDiagnostics!=="undefined"&&!document.querySelector(".web-loading")');}catch(error){if(/Cannot find context|Execution context was destroyed|Inspected target navigated/.test(error.message))return false;throw error;}},'fresh owned browser shell');
    await page.wait('app.vault.rootPath===null&&document.querySelector("#vault-dialog")?.open===true&&document.querySelector("#vault-dialog")?.dataset.busy==="false"','required initial browser vault chooser after OnAfterRender');
    if(host==='opfs'){await page.wait(`(()=>{const dialog=document.querySelector('#vault-dialog'),button=document.querySelector('[data-recent-vault="${localId}"]');return dialog?.open===true&&dialog.dataset.busy!=='true'&&!!button&&!button.disabled&&button.checkVisibility()})()`,'actual owned OPFS Reconnect');await page.click('[data-recent-vault="'+localId+'"]');await page.wait('app.vault.rootPath==='+q(localId)+'&&!app.changingVault&&!app.core.busy&&document.querySelector("#vault-dialog")?.open===false','actual OPFS selection');}
    else{await page.evaluate('app.githubVaults.open({url:'+q(cache.repository)+',cached:true})');await page.wait('app.vault.rootPath==='+q(cache.id)+'&&app.vault.readOnly&&!app.changingVault&&document.querySelector("#vault-dialog")?.open===false','actual bound cache-only selection');}
   }
   await page.wait('Boolean(globalThis.__editorIndentationPlugin)&&!app.changingVault','actual SDK Settings fixture registration');await ready();await page.wait('document.querySelector("#core-settings-stash")?.dataset.coreVerificationSource==='+q(source.sourceFingerprint),'current frozen verification marker');await page.evaluate('globalThis.__settingsNavigationDriverOwner='+q(driverOwner));
   state.binding=await page.evaluate('({root:app.vault.rootPath,configDir:app.vault.configDir,configurationOwner:app.vault.configurationOwner,readOnly:app.vault.readOnly,source:document.querySelector("#core-settings-stash")?.dataset.coreVerificationSource})');assert.equal(state.binding.source,source.sourceFingerprint);assert.equal(state.binding.readOnly,host==='readonly');
   await runEditorIndentation({host,page,state,save,ready,storage,capture,connectAux,retireAux});verifyStorage(state,cache);assert.deepEqual(state.externalRequests,[]);assert.equal(auxiliaries.size,0);
   await session.close();state.session=session.report;state.teardown=await normalAudit(session,dir);const hostLog=await readFile(join(dir,'session/host.log'),'utf8');for(const entry of allAux){assert.equal(entry.retired,true);assert.equal(entry.audit.finish(entry.record,hostLog),true);assert.equal(entry.record.errorLogAudit.records,0);}
   state.status='passed';await save();
  }catch(error){state.status='failed';state.error=error.stack;try{state.failureObservation=await page.evaluate('({root:app?.vault?.rootPath,settingsOpen:app?.settingsController?.isOpen,selected:app?.settingsController?.selectedPage,body:app?.settingsController?.hostDocument?.body?.innerText?.slice(0,12000),gate:globalThis.__indentationWriteGate?{calls:__indentationWriteGate.calls,releases:__indentationWriteGate.releases.length}:null})');}catch(observation){state.failureObservationError=String(observation);}try{for(const entry of auxiliaries)await retireAux(entry,false);if(session.report.status==='running')await session.abort(error);}catch(cleanup){state.cleanupError=cleanup.stack;}finally{state.session=session.report;await save();}throw error;}
 }
 assert.deepEqual(await coreVerificationInputs(root),source);for(const helper of report.helpers)assert.equal(sha(await readFile(join(import.meta.dirname,helper.file))),helper.sha256);for(const helper of report.externalHelpers)assert.equal(sha(await readFile(join(root,helper.path))),helper.sha256);report.status='passed';report.sourceUnchanged=true;await save();console.log(q({status:report.status,sourceFingerprint:source.sourceFingerprint,hosts:Object.fromEntries(Object.entries(report.hosts).map(([name,value])=>[name,{checks:value.checks.length,captures:value.captures.length,windows:value.teardown.windows,normal:true,errors:0}]))}));
}catch(error){report.status='failed';report.error=error.stack;await save();throw error;}
finally{if(server)await server.close();}
