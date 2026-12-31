import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
const root=resolve(import.meta.dirname,'../..'),path=join(root,'.runtime/obsidian-1.12.7/app/resources/obsidian.asar'),raw=await readFile(path),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
assert.equal(sha(raw),'2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712');
const size=raw.readUInt32LE(4),length=raw.readUInt32LE(12),header=JSON.parse(raw.subarray(16,16+length).toString('utf8')),entries=[];
function walk(files,prefix=''){for(const[name,e]of Object.entries(files)){const path=prefix+name;if(e.files)walk(e.files,path+'/');else entries.push({path,...e});}}walk(header.files);
await mkdir(join(import.meta.dirname,'reference'),{recursive:true});
await writeFile(join(import.meta.dirname,'reference/inventory.json'),JSON.stringify({artifact:path,sha256:sha(raw),entries},null,2));
const selected=entries.filter(e=>['app.js','package.json'].includes(e.path));
for(const entry of selected){assert.equal(entry.unpacked,undefined);assert.equal(entry.link,undefined);const bytes=raw.subarray(8+size+Number(entry.offset),8+size+Number(entry.offset)+entry.size);assert.equal(bytes.length,entry.size);await writeFile(join(import.meta.dirname,'reference',entry.path),bytes);}
const app=await readFile(join(import.meta.dirname,'reference/app.js'),'utf8'),terms=['infer','createFileFor','createNewFile','new-item','newItem','getNewFile','file.inFolder','hasProperty'];
const matches=Object.fromEntries(terms.map(term=>{const indexes=[];let at=-1;while((at=app.indexOf(term,at+1))>=0){indexes.push(at);if(indexes.length===60)break;}return[term,indexes];}));
await writeFile(join(import.meta.dirname,'reference/matches.json'),JSON.stringify(matches,null,2));console.log(JSON.stringify({artifactSha256:sha(raw),selected:selected.map(e=>({path:e.path,size:e.size})),matches},null,2));
