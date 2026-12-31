import assert from "node:assert/strict";
import {readFile,writeFile,stat} from "node:fs/promises";
import {dirname,join,resolve} from "node:path";
import {parseArguments,repositoryRoot as root} from "./release/lib.mjs";
import {listFiles,sha256File,readZipEntries} from "./release/zip.mjs";
import {coreVerificationInputs} from "./core-verification-inputs.mjs";
import {digest} from "./performance/fixture.mjs";
import {evaluatePerformance} from "./performance/evaluate.mjs";
import {webBundleSizes} from "./performance/bundles.mjs";
export async function checkPerformance({reportPath,output,policyPath=join(root,"tools/performance/budgets.json")}){
  const report=JSON.parse(await readFile(reportPath,"utf8")),policy=JSON.parse(await readFile(policyPath,"utf8")),source=await coreVerificationInputs(root),manifest=JSON.parse(await readFile(report.packageManifestPath,"utf8"));const webRoot=join(report.webOutput??join(root,".runtime/web"),"wwwroot"),web=[];for(const path of await listFiles(webRoot)){const bytes=await readFile(join(webRoot,path));web.push({path,sha256:digest(bytes),bytes:bytes.length})}
  const zipPath=join(dirname(report.packageManifestPath),manifest.artifacts.portableZip.file);
  const entries=await readZipEntries(zipPath);
  const current={sourceFingerprint:source.sourceFingerprint,packageSha256:await sha256File(zipPath),manifestSha256:digest(await readFile(report.packageManifestPath)),webTreeSha256:digest(Buffer.from(JSON.stringify(web))),bundles:{
    portableZipBytes:(await stat(zipPath)).size,
    nativeStagedBytes:entries.reduce((sum,entry)=>sum+entry.size,0),
    ...webBundleSizes(web),
  }};
  const result={...evaluatePerformance(policy,report,current),sourceFingerprint:source.sourceFingerprint,policySha256:digest(await readFile(policyPath)),reportSha256:digest(await readFile(reportPath)),checkedAt:new Date().toISOString()};if(output)await writeFile(output,JSON.stringify(result,null,2)+"\n");return result;
}
if(import.meta.main){const args=parseArguments(process.argv.slice(2),{report:"string",out:"string"});assert.ok(args.report,"Supply --report with fresh measured evidence");const result=await checkPerformance({reportPath:resolve(args.report),output:args.out?resolve(args.out):undefined});for(const item of result.failed)console.error("FAIL "+item.name+": "+JSON.stringify(item.actual)+" (limit "+JSON.stringify(item.limit)+")");console.log(JSON.stringify({status:result.status,checks:result.checks,failed:result.failed.length,source:result.sourceFingerprint}));process.exitCode=result.status==="passed"?0:1}
