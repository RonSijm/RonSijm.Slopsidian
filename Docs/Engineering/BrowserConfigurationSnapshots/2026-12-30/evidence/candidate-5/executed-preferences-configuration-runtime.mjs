import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,copyFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {startWebServer} from '../../tools/serve-web.mjs';
import {launchPerformanceSession} from './hidden-session.mjs';
import {prepareBrowserFixture} from '../../tools/performance/browser-fixture.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {inputs} from './fixture.mjs';
import {configurationSnapshotProbes} from './preferences-configuration-probes.mjs';

const root=resolve(import.meta.dirname,'../..'),dir=import.meta.dirname,candidate=process.argv[2],name=process.argv[3],before=process.argv.includes('--before'),q=JSON.stringify,sha=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.match(candidate,/^candidate-[0-9]+$/);assert.match(name,/^preferences-configuration-runtime-[a-z0-9-]+$/);
const out=join(dir,name);await mkdir(out);
for(const file of ['preferences-configuration-runtime.mjs','preferences-configuration-probes.mjs','hidden-session.mjs','fixture.mjs'])await copyFile(join(dir,file),join(out,'executed-'+file));
const source=JSON.parse(await readFile(join(dir,candidate,'source.json'),'utf8'));
if(before)assert.equal(source.sourceFingerprint,'c478732b34dd9999c263936a027524f171ae6ca473fbe823f18b2682ab6b7512');
else assert.deepEqual(await coreVerificationInputs(root),source);
const web=join(dir,candidate,'published-web'),assetIdentity=JSON.parse(await readFile(join(web,'wwwroot/core-verification.json'),'utf8'));
assert.equal(assetIdentity.sourceFingerprint,source.sourceFingerprint);
const seed=inputs(),manifest=seed.map(([path,text])=>({path,bytes:Buffer.byteLength(text),sha256:sha(text)}));
const fixture=join(out,'fixture');await mkdir(fixture);
for(const[path,text]of seed){await mkdir(resolve(fixture,path,'..'),{recursive:true});await writeFile(join(fixture,path),text)}
const server=await startWebServer({port:0,output:web}),report={status:'running',before,candidate,sourceFingerprint:source.sourceFingerprint,assetIdentity,seed:manifest,checks:[],scope:'Deterministic actual OPFS configuration snapshot/owner/error witnesses. Before and final use the same expected final behavior; failures are retained and cannot count as final acceptance.'};
const save=()=>writeFile(join(out,'report.json'),q(report,null,2)+'\n');await save();
let session;
try{
 session=await launchPerformanceSession({root,host:'browser',executable:join(root,'node_modules/electron/dist/electron.exe'),vault:fixture,profile:await mkdtemp(join(tmpdir(),'config-snapshot-')),dataDirectory:join(out,'data'),url:server.endpoint,output:join(out,'session')});
 const page=session.page;
 await page.evaluate(`(${prepareBrowserFixture.toString()})(${q('Budget-'+randomUUID())},${q(seed)},${q(manifest)})`);
 await page.wait('__budgetMount.ready||__budgetMount.error','genuine OPFS configuration fixture');assert.equal(await page.evaluate('__budgetMount.error'),null);
 if(!await page.evaluate('document.querySelector("#vault-dialog")?.open===true'))await page.click('#open-vault');
 await page.click('#browser-open-vault');await page.wait('Boolean(app.vault.rootPath)&&!app.changingVault&&!app.core.busy','actual mounted configuration host');
 await page.evaluate('(async()=>{await app.workspace.whenIdle();await app.core.whenIdle();if(app.core.opening?.prepared?.promise)await app.core.opening.prepared.promise;if(app.metadataCache.pending)await app.metadataCache.pending;await app.appearance.writes})()');
 report.probes=await page.evaluate('('+configurationSnapshotProbes.toString()+')()');await save();
 for(const result of report.probes.results){
  const check={id:result.id,status:'passed'};
  try{
   if(result.id==='initial-missing'){assert.equal(result.document.version,null);assert.deepEqual(result.document.data,{})}
   else{
    if(result.id.startsWith('file-'))assert.equal(result.nativeError?.name,'NotReadableError');
    if(result.id.startsWith('getFile-'))assert.equal(result.nativeError?.name,'NotFoundError');
    if(result.id.endsWith('-recovery')||result.id==='getFile-recover'){
      assert.equal(result.result.status,'fulfilled');assert.deepEqual(result.result.document.data,result.expected.data);assert.equal(result.result.document.version,result.expected.version);
      assert.deepEqual(result.cacheAfterRequest.value,result.expected.data.futureConfigurationRead);
    }else if(result.id.endsWith('-reset')){
      assert.equal(result.ownerChanged,true);assert.equal(result.result.status,'rejected');assert.match(result.result.error.message,/vault changed while reading/i);assert.equal(result.cacheAfterRequest.status,'rejected');
    }else{
      assert.equal(result.result.status,'rejected');assert.equal(result.result.error.status,result.id==='getFile-missing'?404:result.id==='getFile-malformed'?422:409);
      assert.deepEqual(result.cacheAfterRequest.value,result.before.futureConfigurationRead);
    }
    if(result.id==='persistent-snapshot'){assert.equal(result.calls,2);assert.equal(result.nativeErrors.length,2);assert.ok(result.nativeErrors.every(e=>e.name==='NotReadableError'))}
    if(result.id==='getFile-malformed')assert.equal(result.physical,result.expected.raw);
    if(result.current){assert.deepEqual(result.current.data,result.expected.data);assert.equal(result.current.version,result.expected.version)}
   }
  }catch(problem){check.status='failed';check.error=problem.stack}
  report.checks.push(check);
 }
 assert.equal(report.probes.retained.length,manifest.length-1);assert.equal(report.probes.temporaryTypesRetained,false);
 await save();await session.close();report.session=session.report;
 if(!before)assert.deepEqual(await coreVerificationInputs(root),source);
 report.status=report.checks.every(check=>check.status==='passed')?'passed':'failed';await save();
 console.log(q({status:report.status,before,sourceFingerprint:source.sourceFingerprint,checks:report.checks.map(c=>({id:c.id,status:c.status})),windows:report.session.windows.count,show:report.session.windows.show,focus:report.session.windows.focus,errorAudit:report.session.errorLogAudit}));
 assert.equal(report.status,'passed','One or more actual configuration snapshot requirements failed; original evidence retained.');
}catch(problem){report.status='failed';report.error=problem.stack;if(session&&!report.session){try{await session.abort(problem)}finally{report.session=session.report}}await save();throw problem}
finally{await server.close()}
