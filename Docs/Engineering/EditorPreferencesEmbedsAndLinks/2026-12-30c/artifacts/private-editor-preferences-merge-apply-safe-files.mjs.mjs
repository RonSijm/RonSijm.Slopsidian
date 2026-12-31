import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir, lstat} from 'node:fs/promises';
import {join, dirname} from 'node:path';
import {createHash} from 'node:crypto';
const evidence=import.meta.dirname, preflight=JSON.parse(await readFile(join(evidence,'preflight.json'))), hash=value=>createHash('sha256').update(value).digest('hex');
const packetBytes=await readFile(preflight.packet.path);
assert.equal(hash(packetBytes),preflight.packet.sha256);
const packet=JSON.parse(packetBytes), manual=new Set(['client/workspace.ts','client/reading.ts']);
const changes=[];
for(const item of packet.changes){
  if(manual.has(item.path))continue;
  const expected=preflight.records.find(record=>record.path===item.path);
  assert.equal(expected.classification,'matches-C4',item.path);
  const destination=join(preflight.target,item.path);
  let current=null;try{assert.ok((await lstat(destination)).isFile());current=await readFile(destination);}catch(error){if(error.code!=='ENOENT')throw error;}
  assert.equal(current?hash(current):null,expected.before?.sha256??null,'current preimage '+item.path);
  const next=await readFile(item.snapshot);assert.equal(hash(next),item.after.sha256);
  if(item.path.endsWith('/app.css')){
    assert.ok(next.subarray(0,current.length).equals(current),'CSS prefix');
    const addition=next.subarray(current.length);assert.equal(hash(addition),packet.cssAddition.sha256);assert.equal(addition.length,packet.cssAddition.bytes);
  }
  await mkdir(dirname(destination),{recursive:true});
  await writeFile(destination,next,item.before?{}:{flag:'wx'});
  assert.equal(hash(await readFile(destination)),item.after.sha256);
  changes.push({path:item.path,before:expected.before,after:item.after,method:item.path.endsWith('/app.css')?'exact C4 prefix plus frozen settings suffix':'guarded frozen snapshot'});
}
await writeFile(join(evidence,'safe-files-receipt.json'),JSON.stringify({status:'copied-exact-frozen-files',target:preflight.target,packet:preflight.packet,changes},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:'copied-exact-frozen-files',files:changes.length}));
