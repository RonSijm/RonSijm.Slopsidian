import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,lstat,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {join,resolve,relative,isAbsolute,extname} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),destination=join(root,'Docs/Engineering/NoticeExpiryStability/2027-01-01'),sha=b=>createHash('sha256').update(b).digest('hex'),inputPath=join(import.meta.dirname,'collection-input.json');
const input=JSON.parse(await readFile(inputPath,'utf8')),source=JSON.parse(await readFile(join(import.meta.dirname,'candidate-1/source.json'),'utf8'));
assert.deepEqual(await coreVerificationInputs(root),source);assert.equal(input.sourceFingerprint,source.sourceFingerprint);
const verification=JSON.parse(await readFile(input.verification.path,'utf8'));assert.equal(verification.status,'verified-notice-expiry-standalone-acceptance');assert.equal(verification.protocol,'standalone-notice-expiry-13-case-acceptance');assert.equal(verification.issue,'Slopsidian-v16.14.25');assert.equal(verification.sourceFingerprint,source.sourceFingerprint);assert.equal(verification.acceptedCases,13);assert.equal(verification.acceptedSessions,3);
const verificationBytes=await readFile(input.verification.path);assert.equal(sha(verificationBytes),input.verification.sha256);assert.equal(verificationBytes.length,input.verification.bytes);
const evidence=join(destination,'evidence'),images=join(destination,'images');await mkdir(evidence);await mkdir(images);
const names=new Set(),origins=new Set(),entries=[];let total=0;
for(const file of input.files){
 assert.match(file.id,/^[a-zA-Z0-9._-]{1,140}$/);assert.ok(!names.has(file.id.toLowerCase()));names.add(file.id.toLowerCase());
 const path=resolve(file.path),difference=relative(root,path);assert.ok(difference&&!difference.startsWith('..')&&!isAbsolute(difference));assert.ok(!origins.has(path.toLowerCase()));origins.add(path.toLowerCase());
 const info=await lstat(path);assert.ok(info.isFile()&&!info.isSymbolicLink());assert.equal((await realpath(path)).toLowerCase(),path.toLowerCase());
 const bytes=await readFile(path);assert.equal(bytes.length,file.bytes);assert.equal(sha(bytes),file.sha256);assert.ok(bytes.length<=(extname(path)==='.zip'?64:32)*1024*1024);total+=bytes.length;assert.ok(total<=256*1024*1024);
 const compressed=bytes.length>1024*1024&&['.json','.jsonl','.log','.txt'].includes(extname(path)),stored=compressed?gzipSync(bytes):bytes;
 const target=join(evidence,file.id+extname(path)+(compressed?'.gz':''));await writeFile(target,stored,{flag:'wx'});const copy=await readFile(target);assert.equal(sha(compressed?gunzipSync(copy):copy),file.sha256);
 entries.push({...file,original:relative(root,path).replaceAll('\\','/'),collected:relative(destination,target).replaceAll('\\','/'),encoding:compressed?'gzip':'identity',storedBytes:stored.length,storedSha256:sha(stored)});
}
const captures=[];
for(let i=0;i<input.images.length;i++){
 const capture=input.images[i],entry=entries.find(e=>resolve(e.path)===resolve(capture.path));assert.ok(entry);assert.equal(capture.inspected,true);assert.ok(capture.caption);
 const bytes=await readFile(capture.path);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.ok(bytes.readUInt32BE(16)>=200&&bytes.readUInt32BE(20)>=200);
 const name=String(i+1).padStart(3,'0')+'.png';await writeFile(join(images,name),bytes,{flag:'wx'});assert.equal(sha(await readFile(join(images,name))),entry.sha256);
 captures.push({...capture,sha256:entry.sha256,bytes:entry.bytes,collected:'images/'+name});
}
const gallery=['# Actual local application captures','','All captures use synthetic non-sensitive fixtures in hidden, unfocused windows. Captions distinguish accepted current cases from preserved failed attempts. The original reports and images are unmodified.',''];
for(const capture of captures)gallery.push('## '+(capture.eligible===false?'Excluded diagnostic — ':'')+capture.caption,'','!['+capture.caption.replaceAll(']','')+']('+capture.collected.slice(7)+')','','SHA256 `'+capture.sha256+'`.','');
await writeFile(join(images,'README.md'),gallery.join('\n'),{flag:'wx'});
const manifest={schemaVersion:1,status:'collected-and-rehashed',issue:'Slopsidian-v16.14.25',sourceFingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,verification:input.verification,summary:input.summary,scope:input.scope,files:entries,images:captures,collectionInput:{path:inputPath,sha256:sha(await readFile(inputPath))},copiedBytes:total};
await writeFile(join(evidence,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});assert.deepEqual(await coreVerificationInputs(root),source);
console.log(JSON.stringify({status:manifest.status,files:entries.length,images:captures.length,bytes:total,manifest:join(evidence,'manifest.json')}));
