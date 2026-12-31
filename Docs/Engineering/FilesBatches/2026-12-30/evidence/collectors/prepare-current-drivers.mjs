import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const directory=fileURLToPath(new URL('./',import.meta.url)),sha=b=>createHash('sha256').update(b).digest('hex');
const report={scope:'Candidate-2 actual Files workflow ports. Uses existing strict native/browser/error/normal-teardown collectors and only explicitly synthetic fixtures. C1 failed attempts remain retained.',files:[]};
for(const name of['native','opfs','readonly']){
 const original=await readFile(join(directory,'compatibility-'+name+'.mjs'),'utf8');let text=original;
 text=text.replaceAll('../../tools/mixed-copyto-scenarios.mjs','./files-parity-scenarios.mjs');
 text=text.replaceAll('join(root, ".runtime/web")','join(root, ".runtime/files-batches-2026-12-30/candidate-2/published-web")');
 if(name==='native'){
  const executable='const executable = throughLauncher ? process.env.ComSpec : join(root, "node_modules", "electron", "dist", "electron.exe");';assert.ok(text.includes(executable));
  text=text.replace(executable,'const executable = join(root, ".runtime/package/run-ue3mrB/stage/Slopsidian/Slopsidian.exe");');
  const args='const arguments_ = throughLauncher ? ["/d", "/c", join(root, "build-and-run.cmd"), ...applicationArguments] : [join(root,"desktop","main.cjs"), ...applicationArguments];';assert.ok(text.includes(args));text=text.replace(args,'const arguments_ = [...applicationArguments];');
  text=text.replaceAll('candidate-1/native-copyto-2','candidate-2/native-parity-1');
 }else{text=text.replaceAll('candidate-1/','candidate-2/');}
 const call='await checkMixedCopyTo({';assert.equal(text.split(call).length,2);text=text.replace(call,call+(name==='native'?'endpoint,':'endpoint:debugEndpoint,'));
 const path=join(directory,'parity-'+name+'-c2.mjs');await writeFile(path,text,{flag:'wx'});report.files.push({path,sourceDriver:'compatibility-'+name+'.mjs',sourceSha256:sha(original),sha256:sha(text),changes:['Current frozen candidate-2 published/native assets.', 'Actual Files parity workflow replaces the old destination-copy workflow, with owned auxiliary CDP source reporting Input.dragIntercepted; original collectors retain complete error auditing.','Main/native packaged entry has no directory module-resolution ambiguity.']});
}
await writeFile(join(directory,'current-driver-manifest.json'),JSON.stringify(report,null,2),{flag:'wx'});console.log(JSON.stringify(report,null,2));
