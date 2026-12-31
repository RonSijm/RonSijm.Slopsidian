import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const directory=fileURLToPath(new URL('./',import.meta.url)),sha=b=>createHash('sha256').update(b).digest('hex'),files=[];
async function retain(path,before,after,changes){await writeFile(join(directory,path),after,{flag:'wx'});files.push({path,originalSha256:sha(before),sha256:sha(after),changes})}
const oldProduct=await readFile(join(directory,'mixed-copyto-product-c2.mjs'),'utf8');let product=oldProduct;
const cleanup="else await storage.removeExact(external,{files:[],folders:[external]});await main.evaluate('app.metadataCache.refresh()');";
assert.ok(product.includes(cleanup));product=product.replace(cleanup,"else{await main.evaluate('app.metadataCache.refresh()');(detail.fixtureCleanupScans??=[]).push({path:external,phase:'prior-in-flight-scan-drained-before-owned-removal'});await storage.removeExact(external,{files:[],folders:[external]})}await main.evaluate('app.metadataCache.refresh()');(detail.fixtureCleanupScans??=[]).push({change,phase:'fresh-scan-after-exact-owned-restoration'});");
await retain('mixed-copyto-product-c3.mjs',oldProduct,product,['Approved fixture cleanup sequencing: await prior metadata scan, remove only injected owned empty directory, then await fresh scan.','All controlled pre-storage faults, storage/partial/byte/owner and final error assertions unchanged; no production retry or suppressed diagnostics.']);
const scenario=await readFile(join(directory,'mixed-copyto-scenarios-c2.mjs'),'utf8'),currentScenario=scenario.replace('./mixed-copyto-product-c2.mjs','./mixed-copyto-product-c3.mjs');await retain('mixed-copyto-scenarios-c3.mjs',scenario,currentScenario,['Use explicitly sequenced owned fixture restoration.']);
for(const name of['native','opfs','readonly']){
 const parity=await readFile(join(directory,name==='readonly'?'parity-readonly-c2.mjs':'parity-'+name+'-c2-v2.mjs'),'utf8');
 let current=parity.replaceAll('./files-parity-scenarios-v2.mjs','./files-parity-scenarios-v3.mjs').replaceAll('./files-parity-scenarios.mjs','./files-parity-scenarios-v3.mjs').replaceAll('candidate-2/published-web','candidate-3/published-web').replaceAll('run-ue3mrB','run-hDQZ1v').replaceAll('candidate-2/native-parity-2','candidate-3/native-parity-1');
 await retain('parity-'+name+'-c3.mjs',parity,current,['Current C3 assets and unchanged full workflow with added actual selected-row style assertions.']);
 const old=await readFile(join(directory,'copyto-'+name+'-c2-current.mjs'),'utf8');let copy=old.replaceAll('./mixed-copyto-scenarios-c2.mjs','./mixed-copyto-scenarios-c3.mjs').replaceAll('candidate-2/published-web','candidate-3/published-web').replaceAll('run-ue3mrB','run-hDQZ1v').replaceAll('candidate-2/native-copyto-current-1','candidate-3/native-copyto-current-1');
 await retain('copyto-'+name+'-c3.mjs',old,copy,['Current C3 assets and approved exact-fixture cleanup fence.']);
 if(name==='native')await retain('move-native-c3.mjs',copy,copy.replaceAll('candidate-3/native-copyto-current-1','candidate-3/native-move-current-1'),['Unique native output; CLI chooses --file-move with existing source/reference/mixed-partial acceptance workflow.']);
}
await writeFile(join(directory,'c3-driver-manifest.json'),JSON.stringify({scope:'C3 visual-only source correction; all functional C2 code/tests unchanged. New unique runtime outputs preserve prior failures.',files},null,2),{flag:'wx'});
