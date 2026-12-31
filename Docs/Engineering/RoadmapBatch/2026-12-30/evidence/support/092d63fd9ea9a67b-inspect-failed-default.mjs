import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const bytes=await readFile(join(import.meta.dirname,'candidate-1/default-tests.log')),text=bytes.toString('utf8'),failures=[...text.matchAll(/^test at ([^\r\n]+)\r?\n✖ ([^\r\n]+)\r?\n  ([^\r\n]+)/gm)].map(([,where,title,error])=>({where,title,error}));assert.equal(failures.length,84);
const byFile={},byError={};for(const item of failures){const path=item.where.replace(/:\d+:\d+$/,'');(byFile[path]??=[]).push(item);byError[item.error]=(byError[item.error]??0)+1;}
const record={log:'candidate-1/default-tests.log',sha256:createHash('sha256').update(bytes).digest('hex'),tests:19022,passed:18938,failed:84,byError,byFile};await writeFile(join(import.meta.dirname,'candidate-1-failure-map.json'),JSON.stringify(record,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({failed:record.failed,byError,files:Object.fromEntries(Object.entries(byFile).map(([k,v])=>[k,v.length]))}));
