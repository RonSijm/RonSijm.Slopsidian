import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const evidence=import.meta.dirname,baseline=JSON.parse(await readFile(join(evidence,'baseline.json'),'utf8')),main=baseline.root,sha=b=>createHash('sha256').update(b).digest('hex'),artifact=await readFile(join(main,'.runtime/obsidian-1.12.7/app/resources/obsidian.asar'));assert.equal(sha(artifact),'2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712');
const inventory=JSON.parse(await readFile(join(main,'.runtime/bases-creation-rules-2026-12-29/reference/inventory.json'),'utf8')),entry=inventory.entries.find(value=>value.path==='app.css'),start=8+artifact.readUInt32LE(4)+Number(entry.offset),bytes=artifact.subarray(start,start+entry.size),source=bytes.toString('utf8'),rules=[];
for(const match of source.matchAll(/[^{}]*\.(?:cm-indent(?:-spacing)?|show-indentation-guide)[^{}]*\{[^{}]*\}/g)){assert.ok(match[0].length<5000);rules.push({at:match.index,end:match.index+match[0].length,text:match[0],sha256:sha(match[0])});}
const result={schemaVersion:1,status:'selected-original-style',version:'1.12.7',appCssSha256:sha(bytes),offsetUnit:'UTF-16 code units in supplied UTF-8 app.css',rules};await writeFile(join(evidence,'reference-1/indent-style-excerpts.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(result));
