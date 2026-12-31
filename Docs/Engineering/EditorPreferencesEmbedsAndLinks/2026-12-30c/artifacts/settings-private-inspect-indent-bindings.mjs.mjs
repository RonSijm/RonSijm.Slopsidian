import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const evidence=import.meta.dirname,baseline=JSON.parse(await readFile(join(evidence,'baseline.json'),'utf8')),reference=await import(pathToFileURL(join(baseline.root,'.runtime/roadmap-next-2026-12-30/native-files-reference.mjs')).href),source=reference.source,tree=reference.tree,sha=b=>createHash('sha256').update(b).digest('hex'),bindings=[];
for(const name of ['IV','PV','LV','aP']){const matches=[...source.matchAll(new RegExp('\\b'+name+'=','g'))].filter(match=>match.index>245015);assert.equal(matches.length,1,name+' exact binding');const node=tree.resolveInner(matches[0].index+1);let rhs=node.nextSibling;assert.equal(source.slice(rhs.from,rhs.to),'=');rhs=rhs.nextSibling;assert.ok(rhs.to-rhs.from<15000);const text=source.slice(rhs.from,rhs.to),file='reference-1/indent-binding-'+name+'.js';await writeFile(join(evidence,file),text,{flag:'wx'});bindings.push({name,at:rhs.from,end:rhs.to,file,bytes:Buffer.byteLength(text),sha256:sha(text),source:text});}
const report={schemaVersion:1,status:'selected-indent-bindings',version:'1.12.7',bindings};await writeFile(join(evidence,'indent-bindings.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(report));
