import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const dir=import.meta.dirname,original=join(dir,'collection-input.json'),input=JSON.parse(await readFile(original,'utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
for(const[id,path]of[['first-prepared-collection-input',original],['documentation-id-case-adapter-before',join(dir,'collect-evidence-before-id-case-fix.mjs')],['documentation-collection-case-failure',join(dir,'collection-preparation-2-failure.json')],['documentation-explicit-retry-script',import.meta.filename]]){const b=await readFile(path);input.files.push({id,path,role:'review',kind:path.endsWith('.mjs')?'script':'json',bytes:b.length,sha256:sha(b)});}
const ids=input.files.map(e=>e.id.toLowerCase());assert.equal(new Set(ids).size,ids.length);await writeFile(join(dir,'collection-input-2.json'),JSON.stringify(input,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:'new-collection-input-prepared-original-retained',files:input.files.length,originalSha256:sha(await readFile(original))}));
