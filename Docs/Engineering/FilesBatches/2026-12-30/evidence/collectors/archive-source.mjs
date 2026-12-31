import assert from 'node:assert/strict';
import {readFile,writeFile,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join,resolve} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),name=process.argv[2];assert.match(name,/^candidate-[1-9][0-9]*$/);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),source=await coreVerificationInputs(root);
const archive=join(import.meta.dirname,name+'-source.zip'),list=join(import.meta.dirname,name+'-source-list.txt');
try{await lstat(archive);throw Error('Archive already exists')}catch(e){if(e.code!=='ENOENT')throw e}
await writeFile(list,source.sources.map(e=>e.path).join('\n')+'\n');
await promisify(execFile)('C:/Windows/System32/tar.exe',['-a','-cf',archive,'-T',list],{cwd:root,windowsHide:true,maxBuffer:1024*1024});
const require=createRequire(import.meta.url),yauzl=require('yauzl'),crc32=require('buffer-crc32');
const entries=[],expected=new Map(source.sources.map(e=>[e.path,e.sha256]));
await new Promise((resolve,reject)=>yauzl.open(archive,{lazyEntries:true},(error,zip)=>{
 if(error)return reject(error);zip.on('error',reject);zip.on('end',resolve);
 zip.on('entry',entry=>{zip.openReadStream(entry,(error,stream)=>{
  if(error)return reject(error);const chunks=[];stream.on('data',b=>chunks.push(b));stream.on('error',reject);stream.on('end',()=>{try{
   const bytes=Buffer.concat(chunks),path=entry.fileName;assert.ok(expected.has(path));assert.equal(bytes.length,entry.uncompressedSize);assert.equal(crc32.unsigned(bytes),entry.crc32);
   assert.equal(sha(bytes.toString('utf8').replaceAll('\r\n','\n')),expected.get(path));expected.delete(path);entries.push({path,bytes:bytes.length,sha256:sha(bytes)});zip.readEntry();
  }catch(e){reject(e)}});
 })});zip.readEntry();
}));
assert.equal(expected.size,0);assert.deepEqual(await coreVerificationInputs(root),source);
const result={sourceFingerprint:source.sourceFingerprint,archive,sha256:sha(await readFile(archive)),entries,verified:{allInputs:true,crc32:true,rawSha256:true,normalizedSha256:true,sourceUnchanged:true}};
await writeFile(join(import.meta.dirname,name+'-source-archive.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({archive,sourceFingerprint:source.sourceFingerprint,inputs:entries.length,sha256:result.sha256}));
