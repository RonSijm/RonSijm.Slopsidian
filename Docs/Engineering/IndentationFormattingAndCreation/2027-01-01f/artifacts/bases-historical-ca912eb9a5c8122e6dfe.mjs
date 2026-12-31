import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';
const root=resolve(import.meta.dirname,'../..'),main='D:/Source/RonSijm/RonSijm.Slopsidian/Code',sha=b=>createHash('sha256').update(b).digest('hex');
await mkdir(import.meta.dirname,{recursive:true});
const output=join(import.meta.dirname,'current-inferred-root.mjs');await build({stdin:{contents:'export {baseNoteContext} from "./client/bases-note-context";export {BaseDocument} from "./client/bases-model";export {readBaseNoteTemplate} from "./client/bases-note-template";export {planBaseNote} from "./client/bases-note-creation";export {newLinkedNotePath} from "./client/links";export {Vault} from "./client/vault";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',metafile:true,logLevel:'silent'});
const api=await import(pathToFileURL(output).href),{runOriginalNew}=await import(pathToFileURL(join(main,'.runtime/continuation-bases-2026-12-30c/.runtime/creation-surfaces/original-new-ports.mjs')).href);
function current(spec){
 const path='Dashboards/Parent.md',context={path,name:'Parent.md',basename:'Parent',extension:'md',properties:{status:'draft'},tags:[],links:[],stat:{ctime:1,mtime:2,size:0}},files=new Map([[path,context]]),type=()=>null;
 if(spec.template)files.set(spec.template,{path:spec.template});
 const config={filters:spec.filters,views:[{type:'table',name:'Main',order:['file.name']}]};if(spec.folder)config.newItemFolder=spec.folder;if(spec.template)config.newItemTemplate=spec.template;
 const model=new api.BaseDocument(stringify(config)),app={metadataTypeManager:{getAllProperties:()=>({}),getAssignedWidget:type},metadataCache:{getDocuments:()=>[]},vault:{getFileByPath:p=>files.get(p)??null,getFiles:()=>[...files.values()],getConfig:()=>undefined,getAbstractFileByPathInsensitive:p=>[...files.values()].find(f=>f.path.toLowerCase()===p.toLowerCase()),getAvailablePath:api.Vault.prototype.getAvailablePath},fileManager:{getNewNotePath(name,source){return api.newLinkedNotePath({path:name,subpath:''},source,name.includes('/')?'':spec.normalFolder??'Normal')}}};
 const p=api.baseNoteContext(app,{model,selected:'Main',files:[context],context,placementPath:path,now:Date.UTC(2026,11,30)});return{path:app.fileManager.getNewNotePath(p.initialName,path,true),initialName:p.initialName,inferredFolder:p.initial.defaults.folder,warnings:p.initial.defaults.warnings};
}
const specs=[{id:'folder-root',filters:'file.folder == "/"'},{id:'method-root',filters:'file.inFolder("/")',normalFolder:'Dashboards'},{id:'empty-folder-control',filters:'file.folder == ""'},{id:'root-config-control',filters:'file.folder == "/"',folder:'Configured'},{id:'root-template-control',filters:'file.folder == "/"',template:'Seed.md'},{id:'nested-folder-control',filters:'file.inFolder("Rows")'},{id:'root-ancestor-first',filters:'file.inFolder("/") && file.inFolder("Rows")'},{id:'root-ancestor-last',filters:'file.inFolder("Rows") && file.inFolder("/")'}];
const results=[];for(const spec of specs){const original=await runOriginalNew(spec),actual=current(spec);results.push({spec,original,actual,pathMatches:original.path===actual.path})}
const source=[];for(const path of['client/bases-note-defaults.ts','client/bases-creation-settings.ts','client/bases-note-context.ts']){const b=await readFile(join(root,path));source.push({path,bytes:b.length,sha256:sha(b)})}
const report={status:'characterized',sourceFingerprint:'b8487c4d600d116df411153efee9f30e9930a9ce89d64cc897c09d6aeeea2f7b',sourceInputs:1404,source,results,scope:'Exact original shared New.open/FY via existing source-bound ports against actual unchanged private C2 parser/inference/context bundle. Synthetic finite vault/type/cache/normal-placement ports; no original full bootstrap or application host.'};
await writeFile(join(import.meta.dirname,'inferred-root-before.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,results:results.map(r=>({id:r.spec.id,original:r.original.path,current:r.actual.path,folder:r.actual.inferredFolder,pathMatches:r.pathMatches}))}));
