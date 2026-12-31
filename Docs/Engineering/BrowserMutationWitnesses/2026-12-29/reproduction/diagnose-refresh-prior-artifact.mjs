import assert from 'node:assert/strict';
import {mkdir,mkdtemp,writeFile,copyFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {startWebServer} from '../../tools/serve-web.mjs';
import {prepareBrowserFixture} from '../../tools/performance/browser-fixture.mjs';
import {performanceFixture} from '../../tools/performance/fixture.mjs';
import {startWorkloadObservation} from '../../tools/performance/observation.mjs';
import {launchPerformanceSession} from '../../tools/performance/session.mjs';
const root=resolve(import.meta.dirname,'../..'),out=join(import.meta.dirname,'refresh-diagnostic-baseline');await mkdir(out);await copyFile(import.meta.filename,join(out,'executed.mjs'));
const fixture=performanceFixture(5000),server=await startWebServer({port:0,output:join(root,'.runtime/adapter-contract-matrix-2026-12-29/candidate-2/published-web')}),profile=await mkdtemp(join(tmpdir(),'srd-')),vault=join(out,'unused-native-vault');await mkdir(vault);
const session=await launchPerformanceSession({root,host:'browser',executable:join(root,'node_modules/electron/dist/electron.exe'),vault,profile,url:server.endpoint,output:join(out,'session')}),{page}=session,report={status:'running',profile,samples:[]};
report.artifact='previous accepted WASM 2267122';const save=()=>writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n');
try{
 await page.evaluate(`(${prepareBrowserFixture.toString()})(${JSON.stringify('Budget-'+randomUUID())},${JSON.stringify(fixture.files)},${JSON.stringify(fixture.manifest)})`);await page.wait('__budgetMount.ready||__budgetMount.error','genuine fixture ready',120000);assert.equal(await page.evaluate('__budgetMount.error'),null);
 if(!await page.evaluate('document.querySelector("#vault-dialog")?.open===true'))await page.click('#open-vault');await page.click('#browser-open-vault');await page.wait('app.workspace.layoutReady&&!app.changingVault&&!app.core.busy&&!app.metadataCache.pending&&app.metadataCache.getDocuments().length===5000','complete index',120000);await page.evaluate('__budgetMount.restorePicker()');
 if(!await page.evaluate('!!app.workspace.getActiveFile()'))await page.evaluate("app.openFile('Welcome.md')");await page.wait('!!app.workspace.getActiveFile()&&!app.metadataCache.pending','first note');await page.evaluate(`(${startWorkloadObservation.toString()})()`);
 await page.evaluate(String.raw`(()=>{
   const d=globalThis.__refreshTrace={start:performance.now(),done:false,error:null,files:{started:0,finished:0,active:0},reads:{started:0,finished:0,active:0},managed:[],notify:[],events:[]};
   for(const[prototype,name,counter]of[[FileSystemFileHandle.prototype,'getFile',d.files],[File.prototype,'arrayBuffer',d.reads]]){const original=prototype[name];prototype[name]=function(...args){counter.started++;counter.active++;const result=original.apply(this,args);result.then(()=>{counter.finished++;counter.active--},()=>{counter.finished++;counter.active--});return result};}
   const managed=app.dotNet,invoke=managed.invokeMethodAsync;managed.invokeMethodAsync=function(name,...args){const call={name,start:performance.now()-d.start,done:false,error:null};d.managed.push(call);const result=invoke.call(this,name,...args);result.then(()=>{call.done=true;call.end=performance.now()-d.start},e=>{call.done=true;call.error=String(e)});return result};
   const notify=app.notifyEditor;app.notifyEditor=function(...args){const call={start:performance.now()-d.start,done:false};d.notify.push(call);const result=notify.apply(this,args);result.then(()=>{call.done=true;call.end=performance.now()-d.start},e=>{call.done=true;call.error=String(e)});return result};
   const trigger=app.metadataCache.trigger;app.metadataCache.trigger=function(name,...args){if(['resolved','finished','error'].includes(name))d.events.push({name,at:performance.now()-d.start});return trigger.call(this,name,...args)};
   d.task=app.metadataCache.refresh(true);d.task.then(()=>{d.done=true;d.elapsed=performance.now()-d.start},e=>{d.done=true;d.error=String(e);d.elapsed=performance.now()-d.start});return true;
 })()`);
 for(let i=0;i<30;i++){await delay(1000);const state=await page.evaluate(String.raw`(()=>{const d=__refreshTrace,m=app.metadataCache;return{at:performance.now()-d.start,done:d.done,error:d.error,elapsed:d.elapsed,files:d.files,reads:d.reads,managed:d.managed,notify:d.notify,events:d.events,pending:!!m.pending,force:m.forceRequested,applying:m.applying,generation:m.generation,documents:m.getDocuments().length,metadataError:m.error,tasks:app.workspace.tasks.size,notifying:!!app.notifying}})()`);report.samples.push(state);await save();console.log(JSON.stringify({at:state.at,done:state.done,files:state.files,managed:state.managed.filter(c=>!c.done),notify:state.notify.filter(c=>!c.done)}));if(state.done)break;}
 const last=report.samples.at(-1);report.status=last.done?'completed':'stalled';
 if(last.done&&!last.error){await session.close();report.session=session.report;}else await session.abort(Error('Bounded diagnostic captured stalled refresh; not performance acceptance'));
}catch(error){report.status='failed';report.error=error.stack;if(session.report.status==='running')await session.abort(error);process.exitCode=1;console.error(error.stack)}finally{await server.close();await save();console.log(JSON.stringify({status:report.status,output:out}));}
