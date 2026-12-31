import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const root=import.meta.dirname,sha=b=>createHash('sha256').update(b).digest('hex');
const old=JSON.parse(await readFile(join(root,'settings-driver-ready-6.json'),'utf8'));
const before=join(root,'settings-driver-revision-7-before');await mkdir(before);
for(const record of old.records){const bytes=await readFile(join(root,record.file));assert.equal(bytes.length,record.bytes);assert.equal(sha(bytes),record.sha256);await writeFile(join(before,record.file),bytes,{flag:'wx'});}
await writeFile(join(before,'settings-driver-ready-6.json'),await readFile(join(root,'settings-driver-ready-6.json')),{flag:'wx'});
const path=join(root,'settings-navigation-workflow.mjs'),original=await readFile(path,'utf8'),wrong="'.settings-page-titlebar'",right="'.setting-page-titlebar'";
assert.equal(original.split(wrong).length-1,1);await writeFile(path,original.replace(wrong,right));
const records=[];for(const record of old.records){const bytes=await readFile(join(root,record.file));records.push({file:record.file,bytes:bytes.length,sha256:sha(bytes)});}
const result={...old,status:'prepared-final-corrected-principal-capture-selector',records,previous:'settings-driver-ready-6.json',previousBytes:'settings-driver-revision-7-before',retainedAttempt:'settings-apps-2/report.json',history:'Actual C3 native move/query assertions passed before the new capture used a misspelled CSS selector. Exact executed ready6 files and failed output retained. Only the screenshot selector changes from .settings-page-titlebar to the actual .setting-page-titlebar. No product/source, assertions, gate or count changes. Owned app/backend PIDs82296/7652 confirmed absent before this revision.',noActorsCurrentlyRunning:true};
await writeFile(join(root,'settings-driver-ready-7.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,records,retainedAttempt:result.retainedAttempt}));
