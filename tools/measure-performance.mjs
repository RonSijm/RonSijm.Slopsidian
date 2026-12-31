import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {mkdir,mkdtemp,readFile,writeFile,rm,stat,readdir,copyFile,realpath} from "node:fs/promises";
import {join,resolve,relative,dirname,isAbsolute} from "node:path";
import {tmpdir,cpus,totalmem,platform,release} from "node:os";
import {promisify} from "node:util";
import {randomUUID} from "node:crypto";
import {performanceFixture,writePerformanceFixture,verifyPerformanceFixture,digest} from "./performance/fixture.mjs";
import {launchPerformanceSession} from "./performance/session.mjs";
import {prepareBrowserFixture} from "./performance/browser-fixture.mjs";
import {measureWorkload} from "./performance/workload.mjs";
import {coreVerificationInputs} from "./core-verification-inputs.mjs";
import {repositoryRoot as root,parseArguments} from "./release/lib.mjs";
import {sha256File,listFiles,readZipEntries} from "./release/zip.mjs";
import {startWebServer} from "./serve-web.mjs";
import {webBundleSizes} from "./performance/bundles.mjs";

const exec=promisify(execFile),q=JSON.stringify;
export async function measurePerformance({manifestPath,output,webOutput=join(root,".runtime/web"),notes=5000,coldRuns=3,warmRuns=3,hosts=["native","browser"]}) {
  assert.ok(platform()==="win32","The portable Release measurement currently requires Windows; refuse other hosts explicitly.");
  for(const n of[coldRuns,warmRuns])assert.ok(Number.isInteger(n)&&n>=1&&n<=5);assert.ok(hosts.length>0&&new Set(hosts).size===hosts.length&&hosts.every(h=>["native","browser"].includes(h)));
  output=resolve(output);const difference=relative(join(root,".runtime"),output);assert.ok(difference&&!difference.startsWith("..")&&!isAbsolute(difference),"Evidence belongs below this checkout's .runtime");await mkdir(output,{recursive:true});assert.equal(await stat(join(output,"report.json")).then(()=>true,e=>{if(e.code==="ENOENT")return false;throw e}),false,"Never overwrite previous performance evidence");
  const source=await coreVerificationInputs(root),manifest=JSON.parse(await readFile(manifestPath,"utf8"));assert.equal(manifest.source.coreVerificationInputs,source.sourceFingerprint,"Package and current executable source must match");assert.equal(manifest.sourceUnchangedDuringBuild,true);assert.equal(manifest.unsigned,true);
  const zipPath=join(dirname(manifestPath),manifest.artifacts.portableZip.file);assert.equal(await sha256File(zipPath),manifest.artifacts.portableZip.sha256);const entries=await readZipEntries(zipPath);assert.ok(entries.length>0);
  const fixture=performanceFixture(notes),work=await mkdtemp(join(root,".runtime/performance-work-")),short=await mkdtemp(join(tmpdir(),"spb-")),marker=randomUUID();await writeFile(join(work,".performance-owned"),marker,{flag:"wx"});await writeFile(join(short,".performance-owned"),marker,{flag:"wx"});
  const record={schemaVersion:1,status:"running",startedAt:new Date().toISOString(),sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources,packageSource:manifest.source,packageManifestPath:resolve(manifestPath),packageManifestSha256:digest(await readFile(manifestPath)),package:manifest.artifacts.portableZip,environment:{os:platform()+" "+release(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,memoryBytes:totalmem(),node:process.version,electron:manifest.electron,dotnet:manifest.dotnetSdk},fixture:{notes:fixture.notes,noteBytes:fixture.noteBytes,sha256:fixture.sha256,manifest:fixture.manifest,queries:fixture.queries,corePlugins:fixture.corePlugins,canvasNodes:fixture.canvasNodes},hosts:{},bundles:{portableZipBytes:manifest.artifacts.portableZip.bytes,nativeStagedBytes:manifest.stagedUncompressedBytes},limits:["Actual unsigned portable Release payload and published Release WASM, synthetic deterministic fixtures; no deployment, signing, installed/uninstall or upstream-comparison acceptance.","Cold means a fresh application profile and process, not cleared OS caches. Warm means a new process reusing that same profile/OPFS, not merely a hot JavaScript call.","Browser setup supplies only a genuine OPFS picker result. No real picker, clipboard, visible/focused window or external network is used.","Input is trusted protocol input with paint-observed latency. Other workloads invoke ordinary application APIs and actual shipped workers. Worker JS heap is sampled while the completed worker is held alive; it is not a measured absolute peak. Process metrics include its threads.","Package full-tree provenance is captured at packaging time; the current code gate uses the repository-standard LF-normalized executable/core input fingerprint and hashes the actual measured package/published artifacts."]};
  const save=()=>writeFile(join(output,"report.json"),JSON.stringify(record,null,2)+"\n");await save();await copyFile(manifestPath,join(output,"package-manifest.json"));await writeFile(join(output,"source.json"),JSON.stringify(source));
  let server,failure;
  try{
    const appDirectory=join(work,"app");await mkdir(appDirectory);await exec(join(process.env.SystemRoot??"C:\\Windows","System32/tar.exe"),["-xf",zipPath,"-C",appDirectory],{windowsHide:true,maxBuffer:1024*1024});
    const appFiles=await listFiles(appDirectory),appIdentity=await Promise.all(appFiles.map(async path=>({path,sha256:await sha256File(join(appDirectory,path))})));
    const vault=join(work,"vault");await writePerformanceFixture(vault,fixture);record.fixtureBefore=await verifyPerformanceFixture(vault,fixture);
    const web=resolve(webOutput),publish=JSON.parse(await readFile(join(web,"wwwroot/core-verification.json"),"utf8"));assert.equal(publish.sourceFingerprint,source.sourceFingerprint,"Published WASM is current");record.webOutput=web;
    const webFiles=await listFiles(join(web,"wwwroot")),webIdentity=[];
    for(const path of webFiles){const bytes=await readFile(join(web,"wwwroot",path));webIdentity.push({path,sha256:digest(bytes),bytes:bytes.length})}
    Object.assign(record.bundles,webBundleSizes(webIdentity),{webTreeSha256:digest(Buffer.from(JSON.stringify(webIdentity))),nativeTreeSha256:digest(Buffer.from(JSON.stringify(appIdentity)))});await writeFile(join(output,"artifacts.json"),JSON.stringify({native:appIdentity,web:webIdentity},null,2));
    if(hosts.includes("browser")){server=await startWebServer({port:0,output:web,cacheImmutable:true});const response=await fetch(server.endpoint,{method:"HEAD"});assert.equal(response.headers.get("cache-control"),server.cacheControl);record.httpCache={mode:"genuine browser HTTP cache over the frozen fresh publication",cacheControl:server.cacheControl}}
    for(const host of hosts){const measured=record.hosts[host]={samples:[],profiles:[]};let inheritedProfile,inheritedData,opfsName,inheritedRoot;
      for(let index=0;index<coldRuns+warmRuns;index++){
        const cold=index<coldRuns,kind=cold?"cold":"warm",name=host+"-"+kind+"-"+index;
        if(cold){inheritedProfile=join(short,host+"-"+index);inheritedData=join(short,"data-"+index);opfsName="Budget-"+randomUUID();await mkdir(inheritedProfile);if(host==="native")await mkdir(inheritedData)}
        const profile=inheritedProfile,dataDirectory=inheritedData,reportDir=join(output,name);console.log("MEASURE "+name+" notes="+notes);
        const session=await launchPerformanceSession({root,host,executable:host==="native"?join(appDirectory,"Slopsidian.exe"):join(root,"node_modules/electron/dist/electron.exe"),vault,profile,dataDirectory:host==="native"?dataDirectory:undefined,url:server?.endpoint,output:reportDir});
        try{
          const sample={kind,index,shellMs:session.report.shellMs,profileReused:!cold};
          if(host==="browser"){
            await session.checkpoint("genuine OPFS fixture setup");
            sample.shellResources=await session.page.evaluate("performance.getEntriesByType('resource').map(e=>({path:new URL(e.name,document.baseURI).pathname,encodedBodySize:e.encodedBodySize,transferSize:e.transferSize}))");
            if(cold)assert.ok(sample.shellResources.some(r=>/dotnet\.native[^/]*\.wasm/.test(r.path)),"Actual WASM runtime resource is loaded");
            sample.opfs=await session.page.evaluate(`(${prepareBrowserFixture.toString()})(${q(opfsName)},${q(cold?fixture.files:[])},${q(fixture.manifest)},${!cold})`);await session.page.wait("__budgetMount.ready||__budgetMount.error","genuine OPFS fixture ready",120000);assert.equal(await session.page.evaluate("__budgetMount.error"),null);
            if(!await session.page.evaluate('document.querySelector("#vault-dialog")?.open===true'))await session.page.click("#open-vault");
            await session.checkpoint(cold?"actual Open folder and complete index":"actual stored-handle Reconnect and complete index");
            const mountStart=performance.now();
            if(cold)await session.page.click("#browser-open-vault");else{
              assert.ok(inheritedRoot?.startsWith('browser-vault:'));
              const selector='[data-recent-vault='+q(inheritedRoot)+']';
              await session.page.wait(`document.querySelector(${q(selector)})&&!document.querySelector(${q(selector)}).disabled`,"actual stored OPFS Recent Reconnect control");
              await session.page.click(selector);
            }
            await session.until(()=>session.page.evaluate(`app.vault.rootPath?.startsWith('browser-vault:')&&!app.changingVault&&!app.core.busy&&app.workspace.layoutReady&&!app.metadataCache.pending&&app.metadataCache.getDocuments().length===${notes}`),"actual OPFS complete metadata index",120000);sample.mountMs=performance.now()-mountStart;
            const picker=await session.page.evaluate("(()=>{const r=__budgetMount;r.root=app.vault.rootPath;r.restorePicker();return{root:r.root,calls:r.pickerCalls,restored:window.showDirectoryPicker===r.pickerOriginal}})()");assert.equal(picker.calls,cold?1:0);assert.equal(picker.restored,true);if(cold)inheritedRoot=picker.root;else assert.equal(picker.root,inheritedRoot);sample.picker=picker;
            if(!await session.page.evaluate("!!app.workspace.getActiveFile()"))await session.page.evaluate("app.openFile('Welcome.md')");
          }
          const result=await measureWorkload(session,fixture,{fingerprint:source.sourceFingerprint,kind});Object.assign(sample,result);if(host==="browser"){sample.rawUntilIndexedWithFixtureMs=sample.interactiveMs;delete sample.interactiveMs}sample.totalWorkloadMs=performance.now()-session.start;
          if(host==="browser"&&(cold||index===coldRuns+warmRuns-1)){
            await session.checkpoint("verifying every original OPFS file byte");
            await session.page.evaluate("__budgetVerification={done:false,result:null,error:null};void __budgetMount.verify().then(result=>Object.assign(__budgetVerification,{done:true,result}),error=>Object.assign(__budgetVerification,{done:true,error:error.stack}))");await session.page.wait("__budgetVerification.done","all original OPFS bytes verified",120000);sample.originalBytes=await session.page.evaluate("__budgetVerification");assert.equal(sample.originalBytes.error,null);assert.equal(sample.originalBytes.result.files,fixture.manifest.length);
          }
          await session.close();sample.normalExit=true;sample.windows=session.report.windows;sample.errorLogAudit=session.report.errorLogAudit;sample.shutdown=session.report.shutdown;measured.samples.push(sample);await save();
        }catch(error){if(session.report.status==="running")await session.abort(error);throw error}
      }
    }
    record.fixtureAfter=await verifyPerformanceFixture(vault,fixture);for(const entry of appIdentity)assert.equal(await sha256File(join(appDirectory,entry.path)),entry.sha256,"Package changed while running: "+entry.path);
    for(const entry of webIdentity)assert.equal(await sha256File(join(web,"wwwroot",entry.path)),entry.sha256,"Published artifact changed during measurement");assert.deepEqual(await coreVerificationInputs(root),source);assert.equal(await sha256File(zipPath),manifest.artifacts.portableZip.sha256);
    record.integrity={sourceUnchanged:true,packageUnchanged:true,publishedWasmUnchanged:true,originalVaultBytesExact:true,normalExit:true,zeroForeground:true};record.status="measured";
  }catch(error){failure=error;record.status="failed";record.error=error.stack;throw error}
  finally{
    if(server)await server.close();record.completedAt=new Date().toISOString();await save();
    if(!failure){for(const directory of[work,short]){const parent=directory===work?join(root,".runtime"):tmpdir(),difference=relative(resolve(parent),resolve(directory));assert.ok(difference&&!difference.startsWith("..")&&!isAbsolute(difference)&&!difference.includes("/")&&!difference.includes("\\"));assert.equal(await readFile(join(directory,".performance-owned"),"utf8"),marker);assert.equal((await realpath(directory)).toLowerCase(),resolve(directory).toLowerCase());await rm(directory,{recursive:true,force:true})}record.cleanup={ownedTemporaryWorkRemoved:true,ownedShortProfilesRemoved:true};await save()}
  }
  return record;
}
if(import.meta.main){const options=parseArguments(process.argv.slice(2),{"package-manifest":"string",out:"string",notes:"number","cold-runs":"number","warm-runs":"number",hosts:"string"});assert.ok(options["package-manifest"]&&options.out,"Use --package-manifest and a fresh --out below .runtime");const report=await measurePerformance({manifestPath:resolve(options["package-manifest"]),output:resolve(options.out),notes:options.notes??5000,coldRuns:options["cold-runs"]??3,warmRuns:options["warm-runs"]??3,hosts:options.hosts?options.hosts.split(","):undefined});console.log(JSON.stringify({status:report.status,source:report.sourceFingerprint,notes:report.fixture.notes,samples:Object.fromEntries(Object.entries(report.hosts).map(([h,v])=>[h,v.samples.length]))}))}
