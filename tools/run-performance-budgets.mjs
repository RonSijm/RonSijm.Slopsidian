import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {join,resolve,dirname,relative,isAbsolute} from "node:path";
import {parseArguments,repositoryRoot as root} from "./release/lib.mjs";
import {coreVerificationInputs} from "./core-verification-inputs.mjs";
import {runChild} from "./integration-wave.mjs";
import {measurePerformance} from "./measure-performance.mjs";
import {checkPerformance} from "./check-performance-budgets.mjs";

export async function runPerformanceBudgets({output,notes=5000,coldRuns=3,warmRuns=3,hosts=["native","browser"],calibrate=false}) {
  output=resolve(output);const difference=relative(join(root,".runtime"),output);assert.ok(difference&&!difference.startsWith("..")&&!isAbsolute(difference));await mkdir(dirname(output),{recursive:true});await mkdir(output);
  const source=await coreVerificationInputs(root),result={schemaVersion:1,status:"running",calibration:calibrate,sourceFingerprint:source.sourceFingerprint,startedAt:new Date().toISOString(),steps:[]},save=()=>writeFile(join(output,"run.json"),JSON.stringify(result,null,2)+"\n");await save();
  const webOutput=join(output,"published-web");
  try{
    for(const[id,args]of[["typecheck",["node_modules/typescript/bin/tsc","--noEmit"]],["build-ui",["tools/build.mjs"]],["publish-web",["tools/publish-web.mjs","--base=/","--out="+webOutput]],["verify-web",["tools/verify-web.mjs","--base=/","--out="+webOutput]],["package-release",["tools/package-desktop.mjs","--isolated-work","--skip-ui-build","--no-installer"]]]){
      console.log("BUILD "+id);const step=await runChild({root,command:process.execPath,args,env:{...process.env,DOTNET_CLI_TELEMETRY_OPTOUT:"1",SLOPSIDIAN_SMOKE_FOREGROUND:"0"},logPath:join(output,id+".log"),timeoutMs:30*60*1000});result.steps.push({id,...step});await save();assert.equal(step.exitCode,0,id);assert.equal(step.signal,null);assert.equal(step.deadlineExpired,false);assert.equal(step.forcedCleanup,null);assert.equal(step.spawnError,null);assert.deepEqual(await coreVerificationInputs(root),source);
    }
    const packageLog=await readFile(join(output,"package-release.log"),"utf8"),match=packageLog.match(/^PACKAGE_READY (.+)\r?$/m);assert.ok(match,"The actual isolated Release package must be produced");
    const manifestPath=join(match[1].trim(),"release-manifest.json");result.packageManifest=manifestPath;await save();
    const measured=await measurePerformance({manifestPath,output:join(output,"measurement"),webOutput,notes,coldRuns,warmRuns,hosts});assert.equal(measured.status,"measured");result.measurement="measurement/report.json";
    if(calibrate){result.status="calibration";result.acceptance="Not accepted budget evidence: explicitly requested calibration may use reduced workloads or sample counts."}else{const gate=await checkPerformance({reportPath:join(output,"measurement/report.json"),output:join(output,"budget-verdict.json")});result.gate={status:gate.status,checks:gate.checks,failed:gate.failed};result.status=gate.status;assert.equal(gate.status,"passed","Actual measurements exceed the accepted policy; inspect budget-verdict.json and improve the cause instead of raising thresholds.")}
  }catch(error){result.status="failed";result.error=error.stack;throw error}finally{result.completedAt=new Date().toISOString();await save()}
  return result;
}
if(import.meta.main){const args=parseArguments(process.argv.slice(2),{out:"string",notes:"number","cold-runs":"number","warm-runs":"number",hosts:"string",calibrate:"flag"});assert.ok(args.out,"Use a fresh --out below .runtime");const result=await runPerformanceBudgets({output:args.out,notes:args.notes??5000,coldRuns:args["cold-runs"]??3,warmRuns:args["warm-runs"]??3,hosts:args.hosts?args.hosts.split(","):undefined,calibrate:args.calibrate??false});console.log(JSON.stringify({status:result.status,source:result.sourceFingerprint,output:resolve(args.out),checks:result.gate?.checks}))}
