import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join,relative} from 'node:path';
const require=createRequire(import.meta.url),yauzl=require('yauzl'),crc32=require('buffer-crc32'),sha=b=>createHash('sha256').update(b).digest('hex');
export async function beforeInputs(root){
 const record=JSON.parse(await readFile(join(import.meta.dirname,'candidate-1-source-archive.json'),'utf8')),catalog=JSON.parse(await readFile(join(import.meta.dirname,'before-source.json'),'utf8'));
 assert.equal(record.sourceFingerprint,catalog.sourceFingerprint);assert.equal(sha(await readFile(record.archive)),record.sha256);
 const expected=new Map(record.entries.map(v=>[v.path,v])),normalized=new Map(catalog.sources.map(v=>[v.path,v.sha256])),files=new Map();
 await new Promise((resolve,reject)=>yauzl.open(record.archive,{lazyEntries:true},(error,zip)=>{if(error)return reject(error);zip.on('error',reject);zip.on('end',resolve);zip.on('entry',entry=>zip.openReadStream(entry,(error,stream)=>{if(error)return reject(error);const chunks=[];stream.on('data',b=>chunks.push(b));stream.on('error',reject);stream.on('end',()=>{try{const bytes=Buffer.concat(chunks),r=expected.get(entry.fileName);assert.ok(r);assert.equal(bytes.length,r.bytes);assert.equal(crc32.unsigned(bytes),entry.crc32);assert.equal(sha(bytes),r.sha256);const text=bytes.toString('utf8');assert.equal(sha(text.replaceAll('\r\n','\n')),normalized.get(entry.fileName));files.set(entry.fileName,text);expected.delete(entry.fileName);normalized.delete(entry.fileName);zip.readEntry()}catch(e){reject(e)}})}));zip.readEntry()}));
 assert.equal(expected.size,0);assert.equal(normalized.size,0);
 return {sourceFingerprint:catalog.sourceFingerprint,plugin:{name:'frozen-before-source',setup(build){build.onLoad({filter:/\.[cm]?[jt]sx?$/},args=>{const path=relative(root,args.path).replaceAll('\\','/');if(files.has(path))return{contents:files.get(path),loader:path.endsWith('.ts')?'ts':'js'};if(path.startsWith('client/'))throw Error('Project source missing from before archive: '+path);});}}};
}
