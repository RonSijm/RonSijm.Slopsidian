import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,readFile,writeFile,appendFile,copyFile} from 'node:fs/promises';
import {join,resolve,dirname,relative} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),candidate=process.argv[2]??'candidate-1';assert.match(candidate,/^candidate-\d+$/);const out=join(import.meta.dirname,candidate);await mkdir(out);
const source=await coreVerificationInputs(root);await writeFile(join(out,'source.json'),JSON.stringify(source,null,2));
for(const entry of source.sources){const target=join(out,'source',entry.path);await mkdir(dirname(target),{recursive:true});await copyFile(join(root,entry.path),target);}
const results=[];await copyFile(import.meta.filename,join(out,'executed-build-and-test.mjs'));
async function run(name,exe,args){const log=join(out,name+'.log');await writeFile(log,'');let writes=Promise.resolve();const start=Date.now();const result=await new Promise((ok,no)=>{const child=spawn(exe,args,{cwd:root,env:{...process.env,DOTNET_ROOT:join(root,'.runtime/dotnet'),PATH:join(root,'.runtime/dotnet')+';'+process.env.PATH,DOTNET_CLI_TELEMETRY_OPTOUT:'1'},windowsHide:true,stdio:['ignore','pipe','pipe']});child.once('error',no);for(const stream of[child.stdout,child.stderr])stream.on('data',data=>writes=writes.then(()=>appendFile(log,data)));child.once('close',(code,signal)=>ok({code,signal}));});await writes;results.push({name,...result,ms:Date.now()-start});await writeFile(join(out,'results.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results.at(-1)));assert.deepEqual(result,{code:0,signal:null});assert.deepEqual(await coreVerificationInputs(root),source);}
await run('ui-build',process.execPath,['tools/build.mjs']);
await run('native-build',join(root,'.runtime/dotnet/dotnet.exe'),['build','src/RonSijm.Slopsidian/RonSijm.Slopsidian.csproj','--configuration','Debug','--nologo','--no-restore']);
await run('native-worker-http',process.execPath,[relative(root,join(import.meta.dirname,'check-native-worker.mjs'))]);
await run('package',process.execPath,['tools/package-desktop.mjs','--isolated-work','--no-installer','--skip-ui-build']);
await run('web-publish',process.execPath,['tools/publish-web.mjs','--out='+join(out,'published-web')]);
await run('web-verify',process.execPath,['tools/verify-web.mjs','--out='+join(out,'published-web')]);
await run('actual-apps',process.execPath,[relative(root,join(import.meta.dirname,'check-apps.mjs')),candidate,'actual-apps']);
await run('contract-regressions',process.execPath,[relative(root,join(import.meta.dirname,'check-contract.mjs')),candidate,'actual-contract']);
await run('mutation-regressions',process.execPath,[relative(root,join(import.meta.dirname,'check-mutations.mjs')),candidate,'actual-mutations']);
await run('resource-regressions',process.execPath,[relative(root,join(import.meta.dirname,'check-resources.mjs')),candidate,'actual-resources']);
await run('performance',process.execPath,[relative(root,join(import.meta.dirname,'check-performance.mjs')),candidate]);
await run('default-tests',process.execPath,['tools/test.mjs']);
await run('github-tests',process.execPath,['--test','tests/github-vault.test.mjs']);
