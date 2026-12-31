import assert from 'node:assert/strict';
import {readFile,writeFile,open} from 'node:fs/promises';
import {join,resolve,dirname} from 'node:path';
import {spawn} from 'node:child_process';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),dir=join(import.meta.dirname,'candidate-1'),source=JSON.parse(await readFile(join(dir,'source.json'),'utf8'));
const configuration=JSON.parse(await readFile(join(import.meta.dirname,'build-source-environment.json'),'utf8'));
const copy=JSON.parse(await readFile(join(import.meta.dirname,'build-source-copy.json'),'utf8'));
assert.equal(copy.status,'verified-isolated-build-source-copy-only');assert.equal(copy.sourceFingerprint,source.sourceFingerprint);assert.equal(copy.mainGitIndexAndStatusUnchanged,true);
const snapshot=configuration.cwd;assert.equal(snapshot,join(import.meta.dirname,'build-source'));assert.equal(configuration.packageWork,join(snapshot,'.runtime/package'));
const sdk=join(root,'.runtime/dotnet'),mainEnv={...process.env,DOTNET_ROOT:sdk,PATH:sdk+';'+dirname(process.execPath)+';'+process.env.PATH,DOTNET_CLI_TELEMETRY_OPTOUT:'1'};
delete mainEnv.GIT_DIR;delete mainEnv.GIT_WORK_TREE;delete mainEnv.GIT_INDEX_FILE;
const packageEnv={...mainEnv,...configuration.environment},records=[];
async function unchanged(){assert.deepEqual(await coreVerificationInputs(root),source);assert.deepEqual(await coreVerificationInputs(snapshot),source)}
async function run(label,args,{cwd=root,env=mainEnv}={}){
 await unchanged();const log=await open(join(dir,label+'.log'),'wx');let result;
 try{result=await new Promise((ok,no)=>{const child=spawn(process.execPath,args,{cwd,env,windowsHide:true,stdio:['ignore',log.fd,log.fd]});child.once('error',no);child.once('close',(code,signal)=>ok({code,signal}))})}finally{await log.close()}
 const record={label,exe:process.execPath,args,cwd,exitCode:result.code,signal:result.signal,sourceFingerprint:source.sourceFingerprint};records.push(record);await writeFile(join(dir,label+'-command.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({stage:label,exitCode:result.code,signal:result.signal}));assert.equal(result.code,0,label+' failed');assert.equal(result.signal,null);await unchanged();
}
const outcomes=await Promise.allSettled([
 run('package',['tools/package-desktop.mjs','--isolated-work','--no-installer'],{cwd:snapshot,env:packageEnv}),
 (async()=>{await run('publish-web',['tools/publish-web.mjs','--out',join(dir,'published-web')]);await run('verify-web',['tools/verify-web.mjs','--out='+join(dir,'published-web')])})()
]);
await writeFile(join(dir,'builds-commands.json'),JSON.stringify(records,null,2)+'\n',{flag:'wx'});
for(const outcome of outcomes)if(outcome.status==='rejected')throw outcome.reason;
assert.equal(records.length,3);await unchanged();console.log(JSON.stringify({status:'passed',source:source.sourceFingerprint,builds:records.length,packageSourceRoot:snapshot}));
