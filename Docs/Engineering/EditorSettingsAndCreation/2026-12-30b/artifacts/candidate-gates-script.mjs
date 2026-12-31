import assert from 'node:assert/strict';
import {readFile,writeFile,open} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),name=process.argv[2],group=process.argv[3];assert.match(name,/^candidate-[1-9][0-9]*$/);assert.ok(['preflight','full','builds'].includes(group));
const dir=join(import.meta.dirname,name),source=JSON.parse(await readFile(join(dir,'source.json'),'utf8')),sdk=join(root,'.runtime/dotnet'),env={...process.env,DOTNET_ROOT:sdk,PATH:sdk+';'+process.env.PATH,DOTNET_CLI_TELEMETRY_OPTOUT:'1'},records=[];
async function run(label,exe,args){assert.deepEqual(await coreVerificationInputs(root),source);const log=await open(join(dir,label+'.log'),'wx');let result;
 try{result=await new Promise((ok,no)=>{const child=spawn(exe,args,{cwd:root,env,windowsHide:true,stdio:['ignore',log.fd,log.fd]});child.once('error',no);child.once('close',(code,signal)=>ok({code,signal}))})}finally{await log.close()}
 records.push({label,exe,args,exitCode:result.code,signal:result.signal,sourceFingerprint:source.sourceFingerprint});await writeFile(join(dir,group+'-commands.json'),JSON.stringify(records,null,2)+'\n');console.log(JSON.stringify({candidate:name,stage:label,exitCode:result.code,signal:result.signal}));assert.equal(result.code,0,label+' failed');assert.equal(result.signal,null);assert.deepEqual(await coreVerificationInputs(root),source);
}
if(group==='preflight'){
 await run('typecheck',process.execPath,['node_modules/typescript/bin/tsc','--noEmit']);
 await run('ui-build',process.execPath,['tools/build.mjs']);
 await run('debug-build',join(sdk,'dotnet.exe'),['build','src/RonSijm.Slopsidian/RonSijm.Slopsidian.csproj','--configuration','Debug','--no-restore','--nologo']);
}else if(group==='full'){
 await run('default-tests',process.execPath,['tools/test.mjs']);
 await run('github-tests',process.execPath,['--test','tests/github-vault.test.mjs']);
}else{
 await run('package',process.execPath,['tools/package-desktop.mjs','--isolated-work','--no-installer']);
 await run('publish-web',process.execPath,['tools/publish-web.mjs','--out',join(dir,'published-web')]);
 await run('verify-web',process.execPath,['tools/verify-web.mjs','--out='+join(dir,'published-web')]);
}
