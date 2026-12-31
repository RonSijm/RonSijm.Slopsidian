import assert from "node:assert/strict";
import {performanceFixture} from "./fixture.mjs";
const finite=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
let expectedFixture;
export const percentile=(values,p)=>{assert.ok(Array.isArray(values)&&values.length&&values.every(finite));assert.ok(p>0&&p<=1);const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.ceil(sorted.length*p)-1]};
export function validatePolicy(policy) {
  assert.equal(policy?.schemaVersion,1);for(const section of["supported","bundles","native","browser","workload"]){assert.ok(policy[section]&&typeof policy[section]==="object");for(const value of Object.values(policy[section]))assert.ok(finite(value)&&value>0,"Budget values must be finite and positive")}
  assert.equal(policy.supported.notes,5000);assert.equal(policy.supported.canvasNodes,2000);assert.ok(policy.supported.minimumColdRuns>=3&&policy.supported.minimumWarmRuns>=3&&policy.supported.minimumInputSamples>=5);return policy;
}
export function evaluatePerformance(policy,report,current) {
  validatePolicy(policy);const results=[],check=(name,ok,actual,limit)=>results.push({name,ok:ok===true,actual:actual??null,limit:limit??null}),equal=(name,a,b)=>check(name,a===b,a,b),maximum=(name,a,b)=>check(name,finite(a)&&a<=b,a,b);
  for(const field of["sourceFingerprint","packageSha256","manifestSha256","webTreeSha256"])check("current identity "+field,typeof current?.[field]==="string"&&/^[a-f0-9]{64}$/.test(current[field]),current?.[field],"SHA-256");
  equal("report completed",report?.status,"measured");equal("schema",report?.schemaVersion,1);equal("current executable source",report?.sourceFingerprint,current?.sourceFingerprint);equal("package's executable source",report?.packageSource?.coreVerificationInputs,current?.sourceFingerprint);equal("measured package bytes",report?.package?.sha256,current?.packageSha256);equal("measured package manifest",report?.packageManifestSha256,current?.manifestSha256);equal("measured published tree",report?.bundles?.webTreeSha256,current?.webTreeSha256);equal("exact required host set",JSON.stringify(Object.keys(report?.hosts??{}).sort()),JSON.stringify(["browser","native"]));
  equal("explicit frozen-publication HTTP cache policy",report?.httpCache?.cacheControl,"public, max-age=3600, immutable");
  for(const key of["sourceUnchanged","packageUnchanged","publishedWasmUnchanged","originalVaultBytesExact","normalExit","zeroForeground"])equal("integrity "+key,report?.integrity?.[key],true);
  for(const key of["ownedTemporaryWorkRemoved","ownedShortProfilesRemoved"])equal("cleanup "+key,report?.cleanup?.[key],true);
  check("minimum CPU",finite(report?.environment?.logicalCpus)&&report.environment.logicalCpus>=policy.supported.minimumLogicalCpus,report?.environment?.logicalCpus,policy.supported.minimumLogicalCpus);check("minimum RAM",finite(report?.environment?.memoryBytes)&&report.environment.memoryBytes>=policy.supported.minimumMemoryBytes,report?.environment?.memoryBytes,policy.supported.minimumMemoryBytes);
  const fixture=expectedFixture??=performanceFixture(policy.supported.notes);equal("supported complete workload",report?.fixture?.sha256,fixture.sha256);equal("complete fixture notes",report?.fixture?.notes,fixture.notes);equal("complete Canvas workload",report?.fixture?.canvasNodes,fixture.canvasNodes);
  for(const[key,limit]of Object.entries(policy.bundles)){
    check("current bundle size "+key,finite(current?.bundles?.[key]),current?.bundles?.[key],"measured actual bytes");
    equal("bundle byte identity "+key,report?.bundles?.[key],current?.bundles?.[key]);
    maximum("bundle "+key,current?.bundles?.[key],limit);
  }
  for(const host of["native","browser"]){
    const samples=report?.hosts?.[host]?.samples;check(host+" samples exist",Array.isArray(samples),samples?.length,">0");if(!Array.isArray(samples))continue;
    equal(host+" only cold/warm samples",samples.every(s=>s&&["cold","warm"].includes(s.kind)),true);
    for(const kind of["cold","warm"]){const cases=samples.filter(s=>s.kind===kind);check(host+" "+kind+" sample count",cases.length>=policy.supported[kind==="cold"?"minimumColdRuns":"minimumWarmRuns"],cases.length,policy.supported[kind==="cold"?"minimumColdRuns":"minimumWarmRuns"])}
    const indexes=new Set();for(const[sampleIndex,s]of samples.entries()){
      const name=host+" "+sampleIndex;check(name+" unique run",Number.isInteger(s.index)&&!indexes.has(s.index),s.index,"unique integer");indexes.add(s.index);equal(name+" captured profile reuse",s.profileReused,s.kind==="warm");equal(name+" full inventory",s.inventoryExact,true);equal(name+" supported note count",s.notes,fixture.notes);equal(name+" core workload",JSON.stringify(s.corePlugins),JSON.stringify(fixture.corePlugins));equal(name+" normal exit",s.normalExit,true);equal(name+" unforced exit",s.shutdown?.forced,false);equal(name+" zero show",s.windows?.show,0);equal(name+" zero focus",s.windows?.focus,0);equal(name+" errors",s.errorLogAudit?.status,"passed");equal(name+" unexpected errors",s.errorLogAudit?.unexpected?.length,0);
      if(host==="native")maximum(name+" indexed startup ms",s.interactiveMs,policy.native[s.kind==="cold"?"coldIndexedMs":"warmIndexedMs"]);else{
        if(s.kind==="cold"||s.index===Math.max(...samples.map(v=>v.index))){
          equal(name+" exhaustive original OPFS byte verification",s.originalBytes?.result?.originalBytesExact,true);
          equal(name+" original OPFS physical identity",s.originalBytes?.result?.sameDirectory,true);
          equal(name+" original OPFS file count",s.originalBytes?.result?.files,fixture.manifest.length);
          equal(name+" original OPFS verification error",s.originalBytes?.error,null);
        }
        maximum(name+" shell startup ms",s.shellMs,policy.browser[s.kind==="cold"?"coldShellMs":"warmShellMs"]);maximum(name+" mounted complete index ms",s.mountMs,policy.browser.mountIndexedMs);equal(name+" genuine OPFS",s.opfs?.genuineOPFS,true);equal(name+" picker restored",s.picker?.restored,true);equal(name+" real stored-handle reconnect",s.picker?.calls,s.kind==="cold"?1:0);
        const resources=s.shellResources;check(name+" resource measurements",Array.isArray(resources)&&resources.length>0,resources?.length,">0");const bytes=Array.isArray(resources)&&resources.every(r=>finite(r.transferSize))?resources.reduce((n,r)=>n+r.transferSize,0):null;maximum(name+" application startup transfer bytes",bytes,policy.browser[s.kind==="cold"?"coldTransferBytes":"warmTransferBytes"]);
      }
      maximum(name+" metadata refresh ms",s.metadataRefreshMs,policy[host].metadataRefreshMs);equal(name+" exact query suite",JSON.stringify(s.queries?.map(q=>[q.name,q.query,q.hits])),JSON.stringify(fixture.queries.map(q=>[q.name,q.query,q.hits])));for(const query of s.queries??[])maximum(name+" query "+query.name+" and render ms",query.ms,policy.workload.queryAndRenderMs);
      equal(name+" worker result count",s.worker?.hits,fixture.notes);equal(name+" worker failure",s.worker?.error,null);maximum(name+" worker query ms",s.worker?.ms,policy.workload.workerQueryMs);maximum(name+" observed worker JS heap",s.worker?.heap?.usedSize,policy.workload.workerHeapBytes);maximum(name+" renderer JS heap",s.memory?.mainHeap?.usedSize,policy.workload.rendererHeapBytes);maximum(name+" owned process working set",s.memory?.workingSetBytes,policy.workload.processWorkingSetBytes);
      maximum(name+" renderer JS heap after complete views",s.memoryAfterRendering?.mainHeap?.usedSize,policy.workload.rendererHeapBytes);
      maximum(name+" owned process working set after complete views",s.memoryAfterRendering?.workingSetBytes,policy.workload.processWorkingSetBytes);
      const inputs=s.input;check(name+" sufficient actual input",Array.isArray(inputs)&&inputs.length>=policy.supported.minimumInputSamples,inputs?.length,policy.supported.minimumInputSamples);equal(name+" all input trusted",inputs?.every(v=>v.trusted===true&&v.changed===true),true);const latencies=inputs?.map(v=>v.latencyMs);maximum(name+" input p95 ms",latencies?.length&&latencies.every(finite)?percentile(latencies,.95):null,policy.workload.inputP95Ms);maximum(name+" worst input ms",latencies?.length&&latencies.every(finite)?Math.max(...latencies):null,policy.workload.inputMaxMs);
      equal(name+" complete rendered views",JSON.stringify(s.render?.map(r=>r.type).sort()),JSON.stringify(["bases","canvas","markdown"]));for(const view of s.render??[]){maximum(name+" "+view.type+" render ms",view.ms,policy.workload[view.type+"RenderMs"]);if(view.type==="canvas")equal(name+" complete canvas model",view.canvasStatus?.startsWith(fixture.canvasNodes+" cards"),true);if(view.type==="bases")equal(name+" complete bases result",view.basesStatus?.startsWith(fixture.notes+" rows"),true)}
      check(name+" actual frame samples",Array.isArray(s.frames)&&s.frames.length>2&&s.frames.every(finite),s.frames?.length,">2");maximum(name+" maximum frame gap ms",s.frames?.length&&s.frames.every(finite)?Math.max(...s.frames):null,policy.workload.maximumFrameGapMs);
    }
  }
  return{status:results.every(r=>r.ok)?"passed":"failed",checks:results.length,failed:results.filter(r=>!r.ok),results};
}
