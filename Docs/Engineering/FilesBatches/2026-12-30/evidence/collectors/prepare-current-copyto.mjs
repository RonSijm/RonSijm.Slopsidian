import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const directory=fileURLToPath(new URL('./',import.meta.url)),root=fileURLToPath(new URL('../../',import.meta.url)),sha=b=>createHash('sha256').update(b).digest('hex');
const report={scope:'Current C2 mixed-copyto compatibility workflow. No production/source edits. Original strict assertions and complete host/error teardown remain. Observer changes address the proved sidebar capture-phase propagation boundary.',files:[]};
async function retain(path,before,after,changes){await writeFile(join(directory,path),after,{flag:'wx'});report.files.push({path,originalSha256:sha(before),sha256:sha(after),changes})}
const toolsPort=text=>text.replaceAll("from'./","from'../../tools/").replaceAll('from "./','from "../../tools/').replaceAll("import('./","import('../../tools/").replaceAll('import("./','import("../../tools/');
const originalScenario=await readFile(join(root,'tools/mixed-copyto-scenarios.mjs'),'utf8');let scenario=toolsPort(originalScenario);
scenario='import{attachActualDragSource}from"./actual-drag-source.mjs";\n'+scenario;
assert.ok(scenario.includes('capture,connectWindow})'));scenario=scenario.replace('capture,connectWindow})','capture,connectWindow,endpoint})');
assert.ok(scenario.includes('let prepared=false,ownerPrepared=false,popup,failure;'));scenario=scenario.replace('let prepared=false,ownerPrepared=false,popup,failure;','let prepared=false,ownerPrepared=false,popup,failure;const auxiliary=[];');
assert.ok(scenario.includes("  await evaluate(invoke(beginBookmarkFiles,'Move Ω source/Target.md'"));scenario=scenario.replace("  await evaluate(invoke(beginBookmarkFiles,'Move Ω source/Target.md'","  await attachActualDragSource(main,endpoint,auxiliary);await evaluate(invoke(beginBookmarkFiles,'Move Ω source/Target.md'");
assert.ok(scenario.includes('popup=await connectWindow(detail.initial.popupName);ownerPrepared=true;'));scenario=scenario.replace('popup=await connectWindow(detail.initial.popupName);ownerPrepared=true;','popup=await attachActualDragSource(await connectWindow(detail.initial.popupName),endpoint,auxiliary);ownerPrepared=true;');
assert.ok(scenario.includes('{signal:n.dragAbort.signal}'));scenario=scenario.replace('{signal:n.dragAbort.signal}','{capture:true,signal:n.dragAbort.signal}');
scenario=scenario.replace('../../tools/mixed-copyto-product-scenarios.mjs','./mixed-copyto-product-c2.mjs');
assert.ok(scenario.includes('popup?.disconnect()'));scenario=scenario.replace('popup?.disconnect()','for(const c of auxiliary)c.close();popup?.disconnect()');
await retain('mixed-copyto-scenarios-c2.mjs',originalScenario,scenario,['Retain existing complete compatibility workflow and all assertions.','Observe real dragstart in document capture before the sidebar intentionally stops propagation.','Attach exact owned CDP source for native Input.dragIntercepted payloads; close only the added inspector sessions.']);
const originalProduct=await readFile(join(root,'tools/mixed-copyto-product-scenarios.mjs'),'utf8');let product=toolsPort(originalProduct);
const start="  await main.evaluate('__bookmarkFileCase.mixedFiles.lastStarted=null');";assert.ok(product.includes(start));product=product.replace(start,"  sourceClient.drag.last=null;"+start);
const payload="started=await main.evaluate('__bookmarkFileCase.mixedFiles.lastStarted');assert.equal(started.trusted,true);assert.deepEqual(started.items.map";
assert.ok(product.includes(payload));product=product.replace(payload,"started=await main.evaluate('__bookmarkFileCase.mixedFiles.lastStarted');assert.equal(started.trusted,true);const nativeUntil=Date.now()+10000;while(!sourceClient.drag.last&&Date.now()<nativeUntil)await new Promise(r=>setTimeout(r,25));assert.ok(sourceClient.drag.last,'The exact source must report the accepted native drag payload');started.items=sourceClient.drag.last.items;assert.deepEqual(started.items.map");
await retain('mixed-copyto-product-c2.mjs',originalProduct,product,['All product interactions/assertions/fault boundaries unchanged.','Read payload from the real owned CDP drag interception after source handlers populate DataTransfer, rather than from an earlier capture listener.']);
for(const name of['native','opfs','readonly']){
 const driver=await readFile(join(directory,'compatibility-'+name+'.mjs'),'utf8');let current=driver.replaceAll('../../tools/mixed-copyto-scenarios.mjs','./mixed-copyto-scenarios-c2.mjs').replaceAll('join(root, ".runtime/web")','join(root, ".runtime/files-batches-2026-12-30/candidate-2/published-web")');
 if(name==='native'){
  const executable='const executable = throughLauncher ? process.env.ComSpec : join(root, "node_modules", "electron", "dist", "electron.exe");';assert.ok(current.includes(executable));current=current.replace(executable,'const executable = join(root, ".runtime/package/run-ue3mrB/stage/Slopsidian/Slopsidian.exe");');
  const args='const arguments_ = throughLauncher ? ["/d", "/c", join(root, "build-and-run.cmd"), ...applicationArguments] : [join(root,"desktop","main.cjs"), ...applicationArguments];';assert.ok(current.includes(args));current=current.replace(args,'const arguments_ = [...applicationArguments];');current=current.replaceAll('candidate-1/native-copyto-2','candidate-2/native-copyto-current-1');
 }
 const call='await checkMixedCopyTo({';assert.equal(current.split(call).length,2);current=current.replace(call,call+(name==='native'?'endpoint,':'endpoint:debugEndpoint,'));
 await retain('copyto-'+name+'-c2-current.mjs',driver,current,['Use frozen C2 published/package assets and the declared current compatibility observer.','Use a fresh unique output for native; browser output comes from explicit CLI argument.']);
}
await writeFile(join(directory,'current-copyto-manifest.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report,null,2));
