import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
const evidence=import.meta.dirname,baseline=JSON.parse(await readFile(join(evidence,'baseline.json'),'utf8')),reference=await import(pathToFileURL(join(baseline.root,'.runtime/roadmap-next-2026-12-30/native-files-reference.mjs')).href),source=reference.source,tree=reference.tree,sha=b=>createHash('sha256').update(b).digest('hex');
const focusAt=2719940;assert.equal(source.slice(focusAt,focusAt+13),'"focusNewTab"');
let node=tree.resolveInner(focusAt),scope;const ancestry=[];while(node){if(node.name.includes('Function')){ancestry.push({node:node.name,at:node.from,end:node.to,length:node.to-node.from,prefix:source.slice(Math.max(0,node.from-100),node.from)});if(node.to-node.from>1000&&!scope)scope=node;}node=node.parent;}
const dir=join(evidence,'focus-callchain-1');await mkdir(dir);const methods=[];
for(const match of source.matchAll(/\.prototype\.(getLeaf|getLeafInTab|createLeafInTab|createLeafInParent|openLinkText|openFile|setViewState|openFileInNewLeaf)=function\(/g)){
 const at=match.index+match[0].indexOf('function'),entry=reference.extract(at);if(entry.end-entry.at>20000)continue;const text=entry.text,name=match[1],path='focus-callchain-1/'+name+'-'+at+'.js';await writeFile(join(evidence,path),text,{flag:'wx'});methods.push({name,path,at,end:entry.end,bytes:Buffer.byteLength(text),sha256:sha(text),isWorkspaceScope:Boolean(scope&&scope.from<=at&&scope.to>=entry.end),prefix:source.slice(Math.max(0,match.index-45),at)});
}
const symbols=[];for(const label of ['WorkspaceLeaf','Workspace','jD=function','jD=']){let from=0,count=0;while(count<4){const at=source.indexOf(label,from);if(at<0)break;symbols.push({label,at,context:source.slice(Math.max(0,at-70),at+130)});from=at+label.length;count++;}}
const report={schemaVersion:1,status:'selected-active-propagation-source',version:'1.12.7',appJsSha256:'cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851',focusAt,ancestry,methods,symbols,limit:'Selected exact method bodies only; call chain interpretation and pure boundary ports follow separately.'};await writeFile(join(evidence,'focus-callchain-inventory.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({ancestry,methods:methods.map(({name,path,at,end,isWorkspaceScope})=>({name,path,at,length:end-at,isWorkspaceScope})),symbols}));
