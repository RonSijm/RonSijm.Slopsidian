import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdir,mkdtemp,readFile,rm,writeFile,symlink,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,relative} from "node:path";
import {parse} from "yaml";
import {performanceFixture} from "../tools/performance/fixture.mjs";
import {evaluatePerformance,percentile,validatePolicy} from "../tools/performance/evaluate.mjs";
import {createIsolatedPackageWork,resolveOwnedOutput,prepareOwnedOutput} from "../tools/release/lib.mjs";
import {createFreshWebOutput} from "../tools/web-output.mjs";
import {webBundleSizes} from "../tools/performance/bundles.mjs";
import {runInNewContext} from "node:vm";
import {startWorkloadObservation} from "../tools/performance/observation.mjs";
import {startWebServer} from "../tools/serve-web.mjs";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
import {connectCdp} from "../tools/performance/cdp.mjs";
const policy=JSON.parse(await readFile(new URL("../tools/performance/budgets.json",import.meta.url),"utf8")),fixture=performanceFixture(5000),clone=v=>structuredClone(v),hash="a".repeat(64),current={sourceFingerprint:hash,packageSha256:hash,manifestSha256:hash,webTreeSha256:hash};
// Explicit unit evidence boundary. Physical production measurements come from
// measure-performance, not these fabricated low-value response objects.
function evidence(){const sample=(kind,index)=>({kind,index,profileReused:kind==="warm",notes:5000,corePlugins:fixture.corePlugins,inventoryExact:true,normalExit:true,shutdown:{forced:false},windows:{show:0,focus:0},errorLogAudit:{status:"passed",unexpected:[]},interactiveMs:500,shellMs:500,mountMs:1000,opfs:{genuineOPFS:true},originalBytes:{done:true,error:null,result:{files:5005,originalBytesExact:true,sameDirectory:true}},picker:{restored:true,calls:kind==="cold"?1:0},shellResources:[{transferSize:1000}],metadataRefreshMs:100,queries:fixture.queries.map(q=>({...q,ms:100})),worker:{hits:5000,error:null,ms:50,heap:{usedSize:1000000}},memory:{mainHeap:{usedSize:10000000},workingSetBytes:100000000},memoryAfterRendering:{mainHeap:{usedSize:10000000},workingSetBytes:100000000},input:Array.from({length:5},()=>({trusted:true,changed:true,latencyMs:32})),render:[{type:"canvas",ms:100,canvasStatus:"2000 cards, 0 connections"},{type:"bases",ms:100,basesStatus:"5000 rows · Page 1 of 50"},{type:"markdown",ms:30}],frames:[16,17,18],longTasks:[]});const samples=()=>Array.from({length:6},(_,i)=>sample(i<3?"cold":"warm",i));return{schemaVersion:1,status:"measured",httpCache:{cacheControl:"public, max-age=3600, immutable"},sourceFingerprint:hash,packageSource:{coreVerificationInputs:hash},package:{sha256:hash},packageManifestSha256:hash,bundles:{webTreeSha256:hash,portableZipBytes:200000000,nativeStagedBytes:400000000,webRuntimeBytes:20000000,webPublishedBytes:100000000},environment:{logicalCpus:4,memoryBytes:16*1024**3},integrity:Object.fromEntries(["sourceUnchanged","packageUnchanged","publishedWasmUnchanged","originalVaultBytesExact","normalExit","zeroForeground"].map(k=>[k,true])),cleanup:{ownedTemporaryWorkRemoved:true,ownedShortProfilesRemoved:true},fixture:{notes:5000,canvasNodes:2000,sha256:fixture.sha256},hosts:{native:{samples:samples()},browser:{samples:samples()}}}}
current.bundles={...evidence().bundles};delete current.bundles.webTreeSha256;
test("the actual inspector serializes sync/async scripts and retains pending evaluation handles across GC",{timeout:15000},async()=>{
  const child=spawn(process.execPath,["--inspect=0","--eval","globalThis.__fixtureInterval=setInterval(()=>{},1000)"],{windowsHide:true,stdio:["ignore","pipe","pipe"]});
  const exited=once(child,"exit");let stderr="",client;child.stderr.on("data",bytes=>stderr+=bytes);
  try{
    const deadline=Date.now()+5000;while(!stderr.includes("ws://")&&Date.now()<deadline)await delay(10);
    const url=stderr.match(/ws:\/\/127\.0\.0\.1:\d+\/[^\s]+/)?.[0];assert.ok(url,stderr);client=await connectCdp(url);
    assert.equal(await client.evaluate("42"),42);assert.equal(await client.evaluate("void 0"),undefined);assert.equal(await client.evaluate("null"),null);
    assert.deepEqual(await client.evaluate("let scoped=40; ({answer:scoped+2,values:[1,2]})"),{answer:42,values:[1,2]});
    const result=client.evaluate("new Promise(resolve=>globalThis.__resolveFixtureEvaluation=resolve)");
    await client.wait("typeof __resolveFixtureEvaluation==='function'","actual retained promise setup");await client.send("HeapProfiler.collectGarbage");
    await client.evaluate("__resolveFixtureEvaluation({answer:42}); delete globalThis.__resolveFixtureEvaluation");assert.deepEqual(await result,{answer:42});
    await assert.rejects(client.evaluate("Promise.reject(new Error('fixture rejection'))"),/fixture rejection/);
    assert.equal(await client.evaluate("Object.getOwnPropertyNames(globalThis).filter(k=>k.startsWith('__slopsidianBudgetEvaluation_')).length"),0);
    await client.evaluate("setTimeout(()=>clearInterval(__fixtureInterval),25);'closing'");client.close();client=null;const[code,signal]=await exited;assert.equal(code,0);assert.equal(signal,null);
  }finally{client?.close();if(child.exitCode===null){child.kill();await exited}}
});
test("frame intervals establish their first animation-clock baseline without hiding real later gaps",()=>{
  const callbacks=[],context={requestAnimationFrame:fn=>callbacks.push(fn),PerformanceObserver:class{observe(){}},performance:{now:()=>210}};
  runInNewContext('('+startWorkloadObservation.toString()+')()',context);
  callbacks.shift()(200);assert.equal(context.__budgetWork.frames.length,0);
  callbacks.shift()(216);callbacks.shift()(5000);assert.deepEqual([...context.__budgetWork.frames],[16,4784]);
  callbacks.shift()(4999);assert.equal(context.__budgetWork.frames.at(-1),-1,"Invalid later clock values must remain observable and fail the gate");
});

test("cacheable static hosting is opt-in and requires a marked fresh publication",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"spc-policy-"));let host;
  try{
    await mkdir(join(directory,"wwwroot"));await writeFile(join(directory,"wwwroot/index.html"),"<!doctype html><title>Cache test</title>");await writeFile(join(directory,"publish-info.json"),JSON.stringify({basePath:"/"}));
    host=await startWebServer({port:0,output:directory});assert.equal((await fetch(host.endpoint)).headers.get("cache-control"),"no-store");await host.close();host=null;
    await assert.rejects(startWebServer({port:0,output:directory,cacheImmutable:true}));
    await writeFile(join(directory,".slopsidian-web-output"),"fresh isolated web publish\n");
    host=await startWebServer({port:0,output:directory,cacheImmutable:true});assert.equal((await fetch(host.endpoint)).headers.get("cache-control"),"public, max-age=3600, immutable");
  }finally{if(host)await host.close();assert.match(relative(tmpdir(),directory),/^spc-policy-[^\\/]+$/);await rm(directory,{recursive:true,force:true})}
});

test("every fresh browser fixture and the final reused fixture require their own complete byte proof",()=>{
  for(const index of[0,1,2,5]){const r=evidence();delete r.hosts.browser.samples[index].originalBytes;assert.equal(evaluatePerformance(policy,r,current).status,"failed")}
});
test("web storage, runtime and diagnostic-map bytes have explicit independent scopes",()=>{
  const files=[{path:"app.js",bytes:100},{path:"app.js.br",bytes:30},{path:"app.js.map",bytes:200},{path:"app.js.map.gz",bytes:50},{path:"_framework/runtime.wasm",bytes:300},{path:"LICENSE.txt",bytes:20}];
  assert.deepEqual(webBundleSizes(files),{webPublishedBytes:700,webRuntimeBytes:420,webSourceMapBytes:250,webPrecompressedBytes:80});
});

test("fresh web publications reject reuse, source paths and linked ancestors while preserving earlier output",async()=>{
  const directory=await mkdtemp(join(tmpdir(),"spw-policy-"));
  try{
    const old=join(directory,".runtime","web");await mkdir(old,{recursive:true});await writeFile(join(old,"Original"),"prior site");
    const target=join(directory,".runtime","owned-run","published-web");assert.equal(await createFreshWebOutput(target,directory),target);
    await assert.rejects(createFreshWebOutput(target,directory));
    await assert.rejects(createFreshWebOutput(join(directory,"src"),directory));
    await assert.rejects(createFreshWebOutput(join(directory,".runtime"),directory));
    const link=join(directory,".runtime","linked");await symlink(old,link,process.platform==="win32"?"junction":"dir");
    await assert.rejects(createFreshWebOutput(join(link,"new-site"),directory));
    assert.equal(await readFile(join(old,"Original"),"utf8"),"prior site");
    assert.equal(await stat(join(old,"new-site")).then(()=>true,e=>{if(e.code==="ENOENT")return false;throw e}),false);
  }finally{assert.match(relative(tmpdir(),directory),/^spw-policy-[^\\/]+$/);await rm(directory,{recursive:true,force:true})}
});
test("the fixed complete matrix checks both hosts, exact workload, plugin set and all cold/warm runs",()=>{const r=evaluatePerformance(policy,evidence(),current);assert.equal(r.status,"passed");assert.ok(r.checks>500);assert.deepEqual(r.failed,[])});

test("bundle caps use independently derived actual bytes and refuse understated or missing report sizes",()=>{
  for(const key of Object.keys(policy.bundles)){
    const r=evidence();r.bundles[key]=1;
    assert.equal(evaluatePerformance(policy,r,current).status,"failed",key);
    const actual=clone(current);actual.bundles[key]=policy.bundles[key]+1;
    r.bundles[key]=actual.bundles[key];
    assert.equal(evaluatePerformance(policy,r,actual).status,"failed",key);
    delete actual.bundles[key];delete r.bundles[key];
    assert.equal(evaluatePerformance(policy,r,actual).status,"failed",key);
  }
});

test("resource limits also require memory observed after complete Markdown, Canvas and Bases rendering",()=>{
  for(const change of[r=>delete r.hosts.browser.samples[0].memoryAfterRendering,r=>r.hosts.native.samples[0].memoryAfterRendering.mainHeap.usedSize=policy.workload.rendererHeapBytes+1,r=>r.hosts.browser.samples[5].memoryAfterRendering.workingSetBytes=policy.workload.processWorkingSetBytes+1]){
    const r=evidence();change(r);assert.equal(evaluatePerformance(policy,r,current).status,"failed");
  }
});

test("full metadata refresh has explicit native and browser limits and refuses a breach on either host",()=>{
  assert.equal(policy.native.metadataRefreshMs,3000);assert.equal(policy.browser.metadataRefreshMs,8000);
  const native=evidence();native.hosts.native.samples[0].metadataRefreshMs=3001;assert.equal(evaluatePerformance(policy,native,current).status,"failed");
  const browser=evidence();browser.hosts.browser.samples[0].metadataRefreshMs=7000;assert.equal(evaluatePerformance(policy,browser,current).status,"passed");
  browser.hosts.browser.samples[0].metadataRefreshMs=8001;assert.equal(evaluatePerformance(policy,browser,current).status,"failed");
});
test("percentiles are finite nearest-rank observations and never invented from missing data",()=>{assert.equal(percentile([3,1,2],.5),2);assert.equal(percentile([3,1,2],.95),3);for(const data of[[],[NaN],[Infinity],[-1]])assert.throws(()=>percentile(data,.95));assert.throws(()=>percentile([1],0))});
for(const[field,change]of Object.entries({source:r=>r.sourceFingerprint="b".repeat(64),package:r=>r.package.sha256="b".repeat(64),manifest:r=>r.packageManifestSha256="b".repeat(64),published:r=>r.bundles.webTreeSha256="b".repeat(64),"missing host":r=>delete r.hosts.browser,"extra host":r=>r.hosts.foreign={samples:[]},"small workload":r=>r.fixture.notes=500,"wrong fixture bytes":r=>r.fixture.sha256="b".repeat(64),"unfinished run":r=>r.status="running","profile reuse":r=>r.hosts.native.samples[0].profileReused=true,"missing sample":r=>r.hosts.browser.samples.pop(),"duplicate sample":r=>r.hosts.native.samples[1].index=0,"partial metadata":r=>r.hosts.browser.samples[0].inventoryExact=false,"missing plugin":r=>r.hosts.native.samples[0].corePlugins=fixture.corePlugins.slice(1),"untrusted input":r=>r.hosts.native.samples[0].input[0].trusted=false,"incorrect query":r=>r.hosts.native.samples[0].queries[1].hits=5000,"truncated canvas":r=>r.hosts.native.samples[0].render[0].canvasStatus="20 cards","truncated bases":r=>r.hosts.native.samples[0].render[1].basesStatus="20 rows","forced shutdown":r=>r.hosts.native.samples[0].shutdown.forced=true,"foreground":r=>r.hosts.browser.samples[0].windows.focus=1,"unreported errors":r=>r.hosts.native.samples[0].errorLogAudit.unexpected=[{}],"missing cleanup":r=>delete r.cleanup,"partial worker":r=>r.hosts.browser.samples[0].worker.hits=4999,"warm picker":r=>r.hosts.browser.samples[3].picker.calls=1,"missing byte check":r=>r.integrity.originalVaultBytesExact=false}))test("budget evidence refuses "+field,()=>{const r=evidence();change(r);assert.equal(evaluatePerformance(policy,r,current).status,"failed")});
for(const value of[null,undefined,NaN,Infinity,-1,"50"])test("missing/nonfinite/coerced latency refuses: "+String(value),()=>{const r=evidence();r.hosts.native.samples[0].input[0].latencyMs=value;assert.equal(evaluatePerformance(policy,r,current).status,"failed")});
test("a demonstrated regression cannot be hidden behind medians, spare fast runs or an empty metric",()=>{for(const modify of[r=>r.hosts.native.samples[1].interactiveMs=policy.native.coldIndexedMs+1,r=>r.hosts.browser.samples[5].worker.heap.usedSize=policy.workload.workerHeapBytes+1,r=>r.hosts.native.samples[0].queries[4].ms=policy.workload.queryAndRenderMs+1,r=>r.hosts.browser.samples[1].memory.workingSetBytes=policy.workload.processWorkingSetBytes+1,r=>r.hosts.native.samples[0].render[0].ms=policy.workload.canvasRenderMs+1]){const r=evidence();modify(r);assert.equal(evaluatePerformance(policy,r,current).status,"failed")}});
test("missing current artifact identities and malformed policy never form success-shaped evidence",()=>{assert.equal(evaluatePerformance(policy,evidence(),{}).status,"failed");for(const value of[null,NaN,Infinity,0,-1]){const p=clone(policy);p.workload.workerHeapBytes=value;assert.throws(()=>validatePolicy(p))}const p=clone(policy);p.supported.minimumColdRuns=1;assert.throws(()=>validatePolicy(p))});
test("deterministic fixtures retain expected independent counts and change their identity with supported scale",()=>{const a=performanceFixture(100),b=performanceFixture(100);assert.equal(a.sha256,b.sha256);assert.notEqual(a.sha256,performanceFixture(101).sha256);assert.equal(a.files.filter(([p])=>p.endsWith(".md")).length,100);assert.equal(a.queries.find(q=>q.name==="boolean").hits,90);assert.equal(a.queries.find(q=>q.name==="path").hits,4);assert.ok(a.files[0][1].includes("é 中 😀"));for(const n of[0,99,10001,1.5,NaN])assert.throws(()=>performanceFixture(n))});
test("isolated packaging preserves previous ordinary stage/host/output and resolves only its fresh output",async()=>{const directory=await mkdtemp(join(tmpdir(),"spp-policy-"));try{for(const name of["stage","host","out"]){await mkdir(join(directory,name));await writeFile(join(directory,name,"Original"),name)}const a=await createIsolatedPackageWork(directory),b=await createIsolatedPackageWork(directory);assert.notEqual(a,b);assert.equal(await readFile(join(a,".slopsidian-package-work"),"utf8"),"fresh isolated package work\n");assert.equal(await resolveOwnedOutput(join(a,"out"),a),join(a,"out"));await prepareOwnedOutput(join(a,"out"),a);await writeFile(join(a,"out","Owned"),"known temporary output");await prepareOwnedOutput(join(a,"out"),a);assert.equal(await stat(join(a,"out","Owned")).then(()=>true,e=>{if(e.code==="ENOENT")return false;throw e}),false);await assert.rejects(resolveOwnedOutput(join(directory,"out"),a));for(const name of["stage","host","out"])assert.equal(await readFile(join(directory,name,"Original"),"utf8"),name)}finally{assert.match(relative(tmpdir(),directory),/^spp-policy-[^\\/]+$/);await rm(directory,{recursive:true,force:true})}});
test("the existing build workflow runs and retains the actual complete measurement/gate without a calibration shortcut",async()=>{const yml=parse(await readFile(new URL("../.github/workflows/build_main.yml",import.meta.url),"utf8")),steps=yml.jobs.build.steps,gate=steps.find(s=>s.name==="Enforce startup and resource budgets");assert.ok(gate?.run.includes("tools/run-performance-budgets.mjs"));assert.ok(!/calibrate|cold-runs|warm-runs|hosts=|notes=/.test(gate.run));assert.equal(gate["continue-on-error"],undefined);const upload=steps.find(s=>s.name==="Retain performance evidence");assert.equal(upload.if,"always()");assert.equal(upload.with.path,".runtime/performance-ci");assert.ok(steps.findIndex(s=>s.name==="Install pinned Electron runtime")<steps.indexOf(gate))});
