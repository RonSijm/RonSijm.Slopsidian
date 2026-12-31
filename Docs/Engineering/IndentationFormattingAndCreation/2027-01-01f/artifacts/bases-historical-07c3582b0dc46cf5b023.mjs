import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'../..'),main='D:/Source/RonSijm/RonSijm.Slopsidian/Code',sha=b=>createHash('sha256').update(b).digest('hex');
assert.ok(root.replaceAll('\\','/').endsWith('/.runtime/continuation-bases-2026-12-30d'));
const paths=['client/bases-note-defaults.ts','client/bases-creation-settings.ts'],saved=new Map(),old=new Map();
for(const p of paths){saved.set(p,await readFile(join(root,p)));old.set(p,await readFile(join(main,p)))}
const test=join(root,'tests/bases-inferred-root.test.mjs'),testBefore=await readFile(test);let before;
try{
 for(const p of paths)await writeFile(join(root,p),old.get(p));
 try{execFileSync(process.execPath,['--test',test],{cwd:root,windowsHide:true,stdio:'pipe'});throw Error('Expected before failures')}
 catch(error){assert.equal(error.status,1);before=Buffer.concat([error.stdout??Buffer.alloc(0),error.stderr??Buffer.alloc(0)]);await writeFile(join(import.meta.dirname,'inferred-root-identical-before-v2.log'),before,{flag:'wx'})}
}finally{for(const p of paths)await writeFile(join(root,p),saved.get(p))}
assert.deepEqual(await readFile(test),testBefore);
const current=execFileSync(process.execPath,['--test',test],{cwd:root,windowsHide:true,stdio:'pipe'});await writeFile(join(import.meta.dirname,'inferred-root-identical-current-v2.log'),current,{flag:'wx'});
const summary=b=>Object.fromEntries([...b.toString().matchAll(/^(?:ℹ|#) (tests|pass|fail) (\d+)$/gm)].map(([,k,v])=>[k,Number(v)]));
const report={status:'red-then-green',before:summary(before),after:summary(current),test:{path:'tests/bases-inferred-root.test.mjs',sha256:sha(testBefore)},scope:'Exact identical final assertions/declared ports on immutable MainC2 production bytes vs private corrected two-path bytes; no Main writes or original UI host.',paths:paths.map(p=>({path:p,before:sha(old.get(p)),after:sha(saved.get(p))}))};
await writeFile(join(import.meta.dirname,'inferred-root-identical-tests-v2.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(report));
