import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
import {writeZip,readZipEntries} from '../../tools/release/zip.mjs';
const root=resolve(import.meta.dirname,'../..'),name=process.argv[2];assert.match(name,/^candidate-[1-9][0-9]*$/);
const dir=join(import.meta.dirname,name),archive=join(import.meta.dirname,name+'-source.zip'),sha=b=>createHash('sha256').update(b).digest('hex');
for(const p of [dir,archive]){try{await lstat(p);throw Error('Refusing to overwrite an existing candidate '+p)}catch(e){if(e.code!=='ENOENT')throw e}}
const source=await coreVerificationInputs(root);await mkdir(dir);await writeFile(join(dir,'source.json'),JSON.stringify(source,null,2)+'\n',{flag:'wx'});
const raw=[];for(const entry of source.sources){const bytes=await readFile(join(root,entry.path));assert.equal(sha(bytes.toString('utf8').replaceAll('\r\n','\n')),entry.sha256);raw.push({path:entry.path,bytes:bytes.length,sha256:sha(bytes),normalized:entry.sha256});}
await writeZip(root,archive,{files:source.sources.map(e=>e.path)});const entries=await readZipEntries(archive);assert.equal(entries.length,raw.length);
for(const entry of raw){const found=entries.find(e=>e.name===entry.path);assert.ok(found);assert.equal(found.sha256,entry.sha256);assert.equal(found.size,entry.bytes);}
assert.deepEqual(await coreVerificationInputs(root),source);
const receipt={sourceFingerprint:source.sourceFingerprint,archive,sha256:sha(await readFile(archive)),entries:raw,verified:{allInputs:true,crc32:true,rawSha256:true,normalizedSha256:true,sourceUnchanged:true}};
await writeFile(join(import.meta.dirname,name+'-source-archive.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({candidate:name,source:source.sourceFingerprint,inputs:raw.length,archiveSha256:receipt.sha256}));
