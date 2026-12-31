import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {startWebServer} from '../../tools/serve-web.mjs';
import {launchPerformanceSession} from './hidden-session.mjs';
import {assertCachedBlobsUnchanged} from '../../tools/cached-github-fixture.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';


const campaign=import.meta.dirname,root=resolve(campaign,'../..'),cohort=process.argv[2],name=process.argv[3];
assert.match(cohort,/^(actual|before)-apps-\d+$/);assert.match(name,/^restart-\d+$/);
const prior=JSON.parse(await readFile(join(campaign,cohort,'report.json'),'utf8'));assert.equal(prior.status,'passed');
assert.ok(prior.endpoint,'Original origin was not retained');const url=new URL(prior.endpoint);assert.equal(url.hostname,'127.0.0.1');
const current=await coreVerificationInputs(root),beforeBuild=JSON.parse(await readFile(join(campaign,'before-build.json'),'utf8')),built=join(campaign,'candidate-4'),webOutput=prior.baseline?beforeBuild.webOutput:join(built,'published-web');
if(!prior.baseline)assert.equal(prior.sourceFingerprint,current.sourceFingerprint);
const work=prior.baseline?beforeBuild.nativeWork:(await readFile(join(built,'package.log'),'utf8')).match(/^PACKAGE_WORK (.+)\r?$/m)?.[1]?.trim();assert.ok(work);
const out=join(campaign,name);await mkdir(out);await copyFile(import.meta.filename,join(out,'executed-check-restart.mjs'));await copyFile(join(campaign,'hidden-session.mjs'),join(out,'executed-session.mjs'));
const report={status:'running',cohort,sourceFingerprint:prior.sourceFingerprint,endpoint:prior.endpoint,scope:'Fresh hidden application processes reopen the original native vault, IndexedDB-stored genuine OPFS handle and cache-only synthetic repository. No fixture reseeding, live GitHub access, physical OS gestures or latest-upstream claim.',hosts:{}};
const save=()=>writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n'),q=JSON.stringify,sha=b=>createHash('sha256').update(b).digest('hex');
await save();const server=await startWebServer({port:Number(url.port),output:webOutput});assert.equal(server.endpoint,prior.endpoint);
try{for(const host of ['native','opfs','readonly']){
 const old=prior.hosts[host];assert.equal(old.status,'passed');assert.equal(old.session.shutdown.forced,false);
 const dir=join(out,host),session=await launchPerformanceSession({root,host:host==='native'?'native':'browser',executable:host==='native'?join(work,'stage/Slopsidian/Slopsidian.exe'):join(root,'node_modules/electron/dist/electron.exe'),vault:old.fixture,profile:old.profile,dataDirectory:join(campaign,cohort,host,'data'),url:server.endpoint,output:join(dir,'session')}),page=session.page;
 const state=report.hosts[host]={status:'running',checks:[],profile:old.profile,fixture:old.fixture,screenshots:[]};await save();
 const check=async text=>{state.checks.push(text);await save()};
 try{
  assert.equal(await page.evaluate('document.querySelector("#core-settings-stash")?.dataset.coreVerificationSource'),prior.sourceFingerprint);
  // Observe and refuse external fetches only after the actual shell has loaded. Cache UI must need none.
  await page.evaluate('(()=>{const original=fetch;globalThis.__restartNetwork={external:[]};globalThis.fetch=function(input,options){const url=new URL(typeof input==="string"?input:input.url,location.href);if(!["data:","blob:"].includes(url.protocol)&&url.origin!==location.origin){__restartNetwork.external.push({origin:url.origin,path:url.pathname});return Promise.reject(Error("External fetch refused by cache-only restart fixture"))}return original.call(this,input,options)}})()');
  if(host!=='native'){
   if(!await page.evaluate('document.querySelector("#vault-dialog")?.open===true'))await page.click('#open-vault');
   const selector=host==='opfs'?'button.browser-recent-vault[data-recent-vault]':'button.github-recent-vault[data-github-vault]';
   await page.wait('document.querySelectorAll('+q(selector)+').length===1','exact persisted recent fixture');
   state.recent=await page.evaluate('(()=>{const b=document.querySelector('+q(selector)+');return{text:b.textContent.trim(),id:b.dataset.recentVault??b.dataset.githubVault}})()');
   if(host==='opfs'){state.opfsName=state.recent.text.replace(/^Reconnect /,'');assert.match(state.opfsName,/^Budget-[a-f0-9-]{36}$/)}else assert.equal(state.recent.id,old.cachedFixture.mount.id);
   await page.click(selector);
  }
  await page.wait('Boolean(app.vault.rootPath)&&!app.changingVault&&!app.core.busy&&app.core.isEnabled("bookmarks")','persisted recent vault mounts');
  await page.evaluate('(async()=>{await app.workspace.whenIdle();await app.core.whenIdle();if(app.metadataCache.pending)await app.metadataCache.pending})()');
  assert.equal(await page.evaluate('app.vault.readOnly'),host==='readonly');
  assert.deepEqual(await page.evaluate('structuredClone(app.core.getEnabledPluginById("bookmarks").document.data)'),old.finalData);
  await check('A fresh actual process reopens the existing vault and exactly restores complete Bookmarks data, including opaque fields and retained folder/heading copies');
  state.originalFiles=[];
  for(const entry of old.savedFiles){
   const {path}=entry,expected=entry.sha256;let actual;
   if(host==='native')actual=sha(await readFile(join(old.fixture,path)));
   else if(host==='opfs')actual=await page.evaluate('(async()=>{let h=await(await navigator.storage.getDirectory()).getDirectoryHandle('+q(state.opfsName)+');const parts='+q(path.split('/'))+';for(const p of parts.slice(0,-1))h=await h.getDirectoryHandle(p);const bytes=await(await(await h.getFileHandle(parts.at(-1))).getFile()).arrayBuffer();return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(b=>b.toString(16).padStart(2,"0")).join("")})()');
   else actual=await page.evaluate('(async()=>{const f=app.vault.getFileByPath('+q(path)+');if(!f)throw Error("Missing cached original file");const bytes=await app.vault.readBinary(f);return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(b=>b.toString(16).padStart(2,"0")).join("")})()');
   assert.equal(actual,expected,path);state.originalFiles.push({path,bytes:entry.bytes,sha256:actual});
  }
  await check('Independent original note and binary bytes remain exact across process restart, including BOM, CRLF and non-ASCII fixtures');
  if(host==='readonly'){
   await assertCachedBlobsUnchanged(page.evaluate,old.cachedFixture.blobs);state.cacheBlobsExact=true;
   if(!prior.baseline){const refusal=await page.evaluate('(async()=>{try{const host=app.core.getEnabledPluginById("bookmarks");await host.dropItems([[0,0]],null,{parent:[],index:host.items.length},host.version,()=>true);return false}catch(error){return /read-only/.test(error.message)}})()');assert.equal(refusal,true)}
   assert.deepEqual(await page.evaluate('__restartNetwork.external'),[]);await check('The actual cached recent-vault UI reopens read-only without any external fetch; original cache blobs remain exact'+(prior.baseline?'':' and a forced write refuses'));
  }else{
   const bytes=host==='native'?await readFile(join(old.fixture,'.obsidian/bookmarks.json')):Buffer.from(await page.evaluate('(async()=>{const h=await(await(await navigator.storage.getDirectory()).getDirectoryHandle('+q(state.opfsName)+')).getDirectoryHandle(".obsidian");return await(await(await h.getFileHandle("bookmarks.json")).getFile()).text()})()'));
   assert.equal(sha(bytes),old.finalConfiguration.sha256);assert.deepEqual(JSON.parse(bytes.toString('utf8')),old.finalData);state.configuration={bytes:bytes.length,sha256:sha(bytes)};await check('The original physical Bookmarks configuration bytes match the acknowledged pre-restart file exactly');
  }
  const id=await page.evaluate('(async()=>{const w=app.workspace,leaf=w.getLeaf(true);await leaf.setViewState({type:"bookmarks",state:{},active:false});w.setActiveLeaf(leaf,{focus:false});w.leftSplit.collapse();w.rightSplit.collapse();await w.whenIdle();return leaf.id})()'),selector='[data-leaf-id='+q(id)+'] [data-bookmark-address]';
  await page.wait('document.querySelectorAll('+q(selector)+').length>0','fresh Bookmarks tree');
  state.tree=await page.evaluate('([...document.querySelectorAll('+q(selector)+')].map(row=>({selected:row.getAttribute("aria-selected"),draggable:row.draggable})))');assert.ok(state.tree.every(row=>row.selected!=='true'));if(host==='readonly')assert.ok(state.tree.every(row=>!row.draggable));
  state.image=join(dir,'reopened-tree.png');await writeFile(state.image,Buffer.from((await page.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64'));state.screenshots.push(state.image);
  await check('A fresh real Bookmarks pane starts with empty transient selection; the read-only tree remains nondraggable');
  assert.equal(await page.evaluate('app.workspace.hasUnsavedChanges'),false);assert.deepEqual(await page.evaluate('__restartNetwork.external'),[]);
  await session.close();state.session=session.report;state.status='passed';await save();console.log(q({host,status:'passed',checks:state.checks.length}));
 }catch(error){state.status='failed';state.error=error.stack;if(session.report.status==='running'){try{await session.close()}catch(cleanup){state.cleanupError=cleanup.stack}}state.session=session.report;await save();throw error}
}report.status='passed';if(!prior.baseline)assert.deepEqual(await coreVerificationInputs(root),current)}catch(error){report.status='failed';report.error=error.stack;process.exitCode=1;console.error(error.stack)}finally{await server.close();report.completedAt=new Date().toISOString();await save()}
