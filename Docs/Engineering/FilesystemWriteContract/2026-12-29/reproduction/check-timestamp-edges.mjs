import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,writeFile,readFile,stat} from 'node:fs/promises';
import {join} from 'node:path';
import {startHost} from '../../tests/host.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {resolve} from 'node:path';
const label=process.argv[2]??'final';assert.match(label,/^[a-z0-9-]+$/);const source=await coreVerificationInputs(resolve(import.meta.dirname,'../..'));
const directory=await mkdtemp(join(import.meta.dirname,'time-edges-')),host=await startHost(directory),results=[];
try{for(const [index,time]of [0,-1000,-11644473599999,253402214399999].entries()){
  const path='Timestamp '+index+'.md',response=await host.request('/api/file','POST',{root:directory,path,content:'Actual time boundary Ω\r\n',version:null,options:{ctime:time,mtime:time}}),body=await response.json();
  const disk=await stat(join(directory,path)).catch(error=>error.code==='ENOENT'?null:Promise.reject(error));
  const physical=disk?JSON.parse(execFileSync('pwsh',['-NoProfile','-File',join(import.meta.dirname,'read-times.ps1'),'-LiteralPath',join(directory,path)],{windowsHide:true,encoding:'utf8'})):null;
  results.push({time,status:response.status,body,physical,nodeFsStat:disk?{ctime:Math.round(disk.birthtimeMs),mtime:Math.round(disk.mtimeMs)}:null});
  assert.equal(response.status,200,JSON.stringify(results.at(-1)));assert.equal(body.file.stat.ctime,time);assert.equal(body.file.stat.mtime,time);assert.deepEqual(results.at(-1).physical,{ctime:time,mtime:time});
}}finally{await host.stop();await writeFile(join(import.meta.dirname,'timestamp-edges-'+label+'-host.log'),host.log());await writeFile(join(import.meta.dirname,'timestamp-edges-'+label+'.json'),JSON.stringify({sourceFingerprint:source.sourceFingerprint,results},null,2));}
console.log(JSON.stringify({checks:results.length,status:'passed',results:results.map(({body,...rest})=>rest)}));
