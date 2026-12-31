import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';
const root=resolve(import.meta.dirname,'../..'),main='D:/Source/RonSijm/RonSijm.Slopsidian/Code',sha=b=>createHash('sha256').update(b).digest('hex');
const output=join(import.meta.dirname,'native-current-root-v2.bundle.mjs');await build({stdin:{contents:'export {baseNoteContext} from "./client/bases-note-context";export {BaseDocument} from "./client/bases-model";export {readBaseNoteTemplate} from "./client/bases-note-template";export {planBaseNote} from "./client/bases-note-creation";export {newLinkedNotePath} from "./client/links";export {Vault} from "./client/vault";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});
const api=await import(pathToFileURL(output).href),{runOriginalNew,newReference}=await import(pathToFileURL(join(main,'.runtime/continuation-bases-2026-12-30c/.runtime/creation-surfaces/original-new-ports.mjs')).href);
function current(spec){
 const path=spec.source??'Dashboards/Parent.md',context={path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.md$/i,''),extension:'md',properties:spec.properties??{status:'draft'},tags:[],links:[],stat:{ctime:1,mtime:2,size:0}},files=new Map((spec.paths??[]).map(path=>[path,{path}]));files.set(path,context);
 if(spec.template&&!spec.missingTemplate)files.set(spec.template,{path:spec.template});
 const type=n=>spec.types?.[n]??null,config={filters:spec.filters??'status == this.note.status',formulas:spec.formulas??{},views:[{type:'table',name:'Main',filters:spec.viewFilters,order:spec.order??['file.name']}]};if(spec.folder)config.newItemFolder=spec.folder;if(spec.template)config.newItemTemplate=spec.template;
 const model=new api.BaseDocument(stringify(config)),app={metadataTypeManager:{getAllProperties:()=>Object.fromEntries(Object.entries(spec.types??{}).map(([name,widget])=>[name,{name,widget}])),getAssignedWidget:type},metadataCache:{getDocuments:()=>[]},vault:{getFileByPath:p=>files.get(p)??null,getFiles:()=>[...files.values()],getConfig:()=>undefined,getAbstractFileByPathInsensitive:p=>[...files.values()].find(f=>f.path.toLowerCase()===p.toLowerCase()),getAvailablePath:api.Vault.prototype.getAvailablePath},fileManager:{getNewNotePath(name,source){return api.newLinkedNotePath({path:name,subpath:''},source,name.includes('/')?'':spec.normalFolder??'Normal')}}};
 const prepared=api.baseNoteContext(app,{model,selected:'Main',files:[context],context,placementPath:path,now:new Date(2026,11,30,12,34,56).getTime()}),seed=spec.template&&!spec.missingTemplate?api.readBaseNoteTemplate('---\n'+stringify(spec.templateProperties??{status:'template'})+'---\n',type):prepared.initial.defaults.seed;
 const plan=api.planBaseNote({properties:seed.properties,body:'',lineEnding:'\n'},type,seed),content=plan.content,properties=content?parseDocument(content.slice(content.indexOf('\n')+1,content.lastIndexOf('---'))).toJS():{};
 return{path:app.fileManager.getNewNotePath(prepared.initialName,path,true),properties};
}
const specs=[];for(const form of['file.folder == "/"','file.inFolder("/")','file.folder == "///"','file.inFolder("//")'])for(const normalFolder of['Normal','/','Dashboards'])for(const position of['base','view'])for(const paths of[[],['UNTITLED.MD','Untitled 1.md']])specs.push({id:'explicit-root-'+specs.length,filters:position==='base'?form:'true',viewFilters:position==='view'?form:undefined,normalFolder,paths});
for(const form of['file.folder == "/"','file.inFolder("/")']){
 for(const folder of['/','Configured'])specs.push({id:'configured-'+specs.length,filters:form,folder});
 for(const template of['Seed.md','Templates/Seed.md','Missing.md'])specs.push({id:'template-'+specs.length,filters:form,template,missingTemplate:template==='Missing.md'});
 specs.push({id:'saved-fallback-'+specs.length,filters:'file.inFolder(if(file.path == "Dashboards/Parent.md", "/", "Rows"))'});
 specs.push({id:'prospective-typed-'+specs.length,filters:form+' && where == file.path && saved == this.file.path && enabled == false && amount == -0',types:{enabled:'checkbox',amount:'number'}});
}
for(const filters of['file.folder == ""','file.inFolder("")','file.inFolder("/") && file.inFolder("R")'])specs.push({id:'matching-control-'+specs.length,filters});
const matches=[];for(const spec of specs){const original=await runOriginalNew(spec),actual=current(spec),expected={path:original.path,properties:original.properties};assert.deepEqual(actual,expected,spec.id);matches.push({spec,expected,actual,originalRecords:original.records})}
const guards=[];for(const filters of['file.inFolder("Rows") && file.inFolder("/")','file.inFolder("R") && file.inFolder("/")','file.folder == "/" && file.inFolder("Rows")']){const spec={filters},original=await runOriginalNew(spec),actual=current(spec);assert.notEqual(actual.path,original.path);guards.push({spec,original,actual,classification:'Existing explicitly documented most-specific compatible-folder / conflicting exact-folder safeguard; original FY uses last assignment, so these are extensions, not native matches.'})}
const legacy=JSON.parse(await readFile(join(root,'tests/fixtures/bases-creation-placement.json'),'utf8'));for(const vector of legacy.vectors)assert.deepEqual(current(vector.spec),vector.expected,vector.spec.id);
const source=[];for(const path of['client/bases-note-defaults.ts','client/bases-creation-settings.ts','client/bases-note-context.ts']){const b=await readFile(join(root,path));source.push({path,bytes:b.length,sha256:sha(b)})}
const report={status:'matched-with-declared-extensions',matches:matches.length,previousMatches:legacy.vectors.length,declaredExtensions:guards.length,reference:newReference(),source,matchesCorpus:matches,guards,scope:'Exact original shared New.open/FY/RY/BY/AY/DY/path normalization/first-free bodies with declared finite vault/type/cache/normal-placement ports; current actual parser/evaluator/context/planner. No original full-app/storage/popover bootstrap.'};
await writeFile(join(import.meta.dirname,'native-inferred-root-current-v2.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:report.status,matches:report.matches,previousMatches:report.previousMatches,declaredExtensions:report.declaredExtensions}));
