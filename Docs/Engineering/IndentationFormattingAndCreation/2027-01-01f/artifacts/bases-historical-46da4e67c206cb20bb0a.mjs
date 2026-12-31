import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {parseDocument,stringify} from 'yaml';
const root=resolve(import.meta.dirname,'../..'),main='D:/Source/RonSijm/RonSijm.Slopsidian/Code',sha=b=>createHash('sha256').update(b).digest('hex');
const prior=await readFile(join(import.meta.dirname,'compare-native-inferred-root.mjs'),'utf8'),start=prior.indexOf('function current(spec){'),end=prior.indexOf('\nconst specs=[];',start);assert.ok(start>=0&&end>start);
const beforeSource=await readFile(join(import.meta.dirname,'configured-folder-before/bases-creation-settings.ts'),'utf8');
const entry='export {baseNoteContext} from "./client/bases-note-context";export {BaseDocument} from "./client/bases-model";export {readBaseNoteTemplate} from "./client/bases-note-template";export {planBaseNote} from "./client/bases-note-creation";export {newLinkedNotePath} from "./client/links";export {Vault} from "./client/vault";';
const modules={};
for(const name of['before','current']){
 const outfile=join(import.meta.dirname,'configured-folder-v3-'+name+'.bundle.mjs');await build({stdin:{contents:entry,resolveDir:root},outfile,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:name==='before'?[{name:'exact-before-folder-settings',setup(plugin){plugin.onLoad({filter:/[/\\]client[/\\]bases-creation-settings\.ts$/},()=>({contents:beforeSource,loader:'ts'}))}}]:[]});
 const api=await import(pathToFileURL(outfile).href);modules[name]=new Function('api','parseDocument','stringify','return ('+prior.slice(start,end)+');')(api,parseDocument,stringify);
}
const {runOriginalNew,newReference}=await import(pathToFileURL(join(main,'.runtime/continuation-bases-2026-12-30c/.runtime/creation-surfaces/original-new-ports.mjs')).href);
const aliases=[['Rows','Rows'],['Rows/','Rows'],['/Rows','Rows'],['//Rows//','Rows'],['Rows///Child//','Rows/Child'],['/',''],['//',''],['////',''],['e\u0301/','é'],['a//b','a/b'],['/root','root'],['a/','a'],['Rows\u00a0Projects/','Rows Projects'],['Rows\u202fProjects/','Rows Projects'],['//Rows\u00a0\u202fProjects//','Rows  Projects'],['Rows Projects/','Rows Projects'],['Cafe\u0301\u00a0Notes/','Café Notes']];
const matches=[];
for(const[folder,canonical]of aliases)for(const mode of['normal','collisions','root-template','nested-template']){
 const spec={folder,filters:'status == "open" && enabled == false && amount == -0',types:{status:'text',enabled:'checkbox',amount:'number'},normalFolder:'Dashboards'};
 if(mode==='collisions')spec.paths=[(canonical?canonical+'/':'')+'UNTITLED.MD',(canonical?canonical+'/':'')+'Untitled 1.md'];
 if(mode==='root-template')spec.template='RootSeed.md';if(mode==='nested-template')spec.template='Templates/Seed.md';
 const native=await runOriginalNew(spec),expected={path:native.path,properties:native.properties};let before;
 try{before={result:modules.before(spec)}}catch(error){before={error:error.message}}
 const current=modules.current(spec);assert.deepEqual(current,expected,JSON.stringify({folder,mode}));
 matches.push({folder,canonical,mode,spec,expected,before,current,originalRecords:native.records});
}
const source=[];for(const path of['client/bases-creation-settings.ts','client/bases-note-context.ts','tests/bases-creation-folder-aliases.test.mjs']){const raw=await readFile(join(root,path));source.push({path,bytes:raw.length,sha256:sha(raw)})}
const result={status:'verified-native-configured-folder-aliases',matches:matches.length,beforeRejected:matches.filter(row=>row.before.error).length,source,
 reference:newReference(),before:{path:'configured-folder-before/bases-creation-settings.ts',sha256:sha(beforeSource)},matchesCorpus:matches,
 retainedSafeguards:'Backslashes, dot/traversal/hidden/reserved/invalid/overlong path components and exact Markdown template paths remain explicit existing safety guards. Runtime path normalization does not rewrite saved YAML. Original empty-create then frontmatter and current reviewed atomic create remain distinct implementations.',
 scope:'Unmodified original shared New.open/FY/RY/BY/AY/DY/cu/uu/available-path bodies via existing source-bound finite vault/type/cache/placement ports. Current actual parser/context/planner. No original full-app/UI/storage claim.'};
await writeFile(join(import.meta.dirname,'native-configured-folder-aliases-v3.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,matches:result.matches,beforeRejected:result.beforeRejected,sha256:sha(await readFile(join(import.meta.dirname,'native-configured-folder-aliases-v3.json')))}));
