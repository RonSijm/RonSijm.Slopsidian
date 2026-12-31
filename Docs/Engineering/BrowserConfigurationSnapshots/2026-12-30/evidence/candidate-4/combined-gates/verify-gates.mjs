import assert from 'node:assert/strict';
import{readFile}from'node:fs/promises';
import{createHash}from'node:crypto';
import{join,resolve}from'node:path';
const dir=import.meta.dirname,read=async p=>JSON.parse(await readFile(p,'utf8')),sha=b=>createHash('sha256').update(b).digest('hex'),m=await read(join(dir,'manifest.json'));
assert.equal(m.issue,'Slopsidian-6rz.5.2.4');const basePath=resolve(dir,'../manifest.json'),base=await read(basePath);assert.equal(sha(await readFile(basePath)),m.baseManifestSha256);assert.equal(base.current.sourceFingerprint,m.sourceFingerprint);assert.equal(base.current.sourceInputs,1335);
for(const f of m.files){assert.ok(!f.path.includes('/')&&!f.path.includes('\\'));const b=await readFile(join(dir,f.path));assert.equal(b.length,f.bytes);assert.equal(sha(b),f.sha256)}
const commands=await read(join(dir,'checks-commands.json'));assert.deepEqual(commands.map(e=>e.label),['typecheck','debug-build','focused-tests','github-tests','default-tests']);assert.ok(commands.every(e=>e.exitCode===0));
for(const[file,expected]of Object.entries(m.counts)){const log=await readFile(join(dir,file),'utf8');for(const[key,value]of Object.entries(expected)){const matches=[...log.matchAll(new RegExp('\\b'+key+' (\\d+)\\r?$','gm'))];assert.equal(matches.length,1);assert.equal(Number(matches[0][1]),value)}}
assert.equal((await readFile(join(dir,'typecheck.log'))).length,0);assert.match(await readFile(join(dir,'debug-build.log'),'utf8'),/Build succeeded\./);assert.match(await readFile(join(dir,'verify-web.log'),'utf8'),/Verified standalone WASM/);assert.equal(m.counts['default-tests.log'].tests+m.counts['github-tests.log'].tests,7336);
console.log(JSON.stringify({status:'verified',sourceFingerprint:m.sourceFingerprint,commands:commands.length,distinctDefaultAndGithubTests:7336,focusedOverlappingTests:1462,files:m.files.length,scope:m.scope}));
