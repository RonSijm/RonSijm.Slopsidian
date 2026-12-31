import assert from 'node:assert/strict';
import {after,test} from 'node:test';
import {readFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));await mkdir(join(root,'.runtime'),{recursive:true});const directory=await mkdtemp(join(root,'.runtime/bases-creation-placement-')),output=join(directory,'feature.mjs');
await build({stdin:{contents:'export {baseNoteContext} from "./client/bases-note-context";export {BaseDocument} from "./client/bases-model";export {readBaseNoteTemplate} from "./client/bases-note-template";export {planBaseNote} from "./client/bases-note-creation";export {newLinkedNotePath} from "./client/links";export {Vault} from "./client/vault";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent'});const api=await import(pathToFileURL(output).href);
after(async()=>{assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/bases-creation-placement-[^/]+$/);await rm(directory,{recursive:true})});
const corpus=JSON.parse(await readFile(new URL('./fixtures/bases-creation-placement.json',import.meta.url),'utf8'));
// Portable outputs of the hash-bound original shared New.open/Vault.getAvailablePath/oY/FY ports.
// These compare logical candidate path and property values; the declared catalog/config ports do not claim native storage, popover or focus behavior.
for(const vector of corpus.vectors)test('original New placement and context: '+vector.spec.id,()=>{
 const spec=vector.spec,path=spec.source??'Dashboards/Parent.md',context={path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.md$/i,''),extension:'md',properties:spec.properties??{status:'draft'},tags:[],links:[],stat:{ctime:1,mtime:2,size:0}},files=new Map((spec.paths??[]).map(path=>[path,{path}]));files.set(path,context);
 if(spec.template&&!spec.missingTemplate)files.set(spec.template,{path:spec.template});
 const type=n=>spec.types?.[n]??null,config={filters:spec.filters??'status == this.note.status',formulas:spec.formulas??{},views:[{type:'table',name:'Main',filters:spec.viewFilters,order:spec.order??['file.name']}]};if(spec.folder)config.newItemFolder=spec.folder;if(spec.template)config.newItemTemplate=spec.template;
 const source=stringify(config),model=new api.BaseDocument(source),app={metadataTypeManager:{getAllProperties:()=>Object.fromEntries(Object.entries(spec.types??{}).map(([name,widget])=>[name,{name,widget}])),getAssignedWidget:type},metadataCache:{getDocuments:()=>[]},vault:{getFileByPath:p=>files.get(p)??null,getFiles:()=>[...files.values()],getConfig:()=>undefined,getAbstractFileByPathInsensitive:p=>[...files.values()].find(f=>f.path.toLowerCase()===p.toLowerCase()),getAvailablePath:api.Vault.prototype.getAvailablePath},fileManager:{getNewNotePath(name,source){return api.newLinkedNotePath({path:name,subpath:''},source,name.includes('/')?'':spec.normalFolder??'Normal')}}};
 const prepared=api.baseNoteContext(app,{model,selected:'Main',files:[context],context,placementPath:path,now:new Date(2026,11,30,12,34,56).getTime()}),seed=spec.template&&!spec.missingTemplate?api.readBaseNoteTemplate('---\n'+stringify(spec.templateProperties??{status:'template'})+'---\n',type):prepared.initial.defaults.seed;
 const plan=api.planBaseNote({properties:seed.properties,body:'',lineEnding:'\r\n'},type,seed),content=plan.content,properties=content?parseDocument(content.slice(content.indexOf('\n')+1,content.lastIndexOf('---'))).toJS():{};
 assert.deepEqual({path:app.fileManager.getNewNotePath(prepared.initialName,path,true),properties},vector.expected);assert.equal(model.source,source);assert.equal(content.replaceAll('\r\n','').includes('\n'),false);
 // Reinference changes only the prospective file's values; the original containing context stays the same.
 if(!spec.template){const chosen=prepared.infer('/Renamed.md');assert.ok(chosen.defaults.seed);assert.equal(context.path,path);assert.deepEqual(context.properties,spec.properties??{status:'draft'})}
});
