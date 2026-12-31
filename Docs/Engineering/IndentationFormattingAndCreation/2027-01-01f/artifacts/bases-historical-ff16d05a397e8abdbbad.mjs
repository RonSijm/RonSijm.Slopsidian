import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
const root=resolve(import.meta.dirname,'../..'),main='D:/Source/RonSijm/RonSijm.Slopsidian/Code',sha=b=>createHash('sha256').update(b).digest('hex');
const {newReference}=await import(pathToFileURL(join(main,'.runtime/continuation-bases-2026-12-30c/.runtime/creation-surfaces/original-new-ports.mjs')).href);
const {realm}=await import(pathToFileURL(join(main,'.runtime/continuation-bases-2026-12-30b/.runtime/creation-audit/original-creation-ports-v2.mjs')).href);
const beforeSource=await readFile(join(import.meta.dirname,'configured-folder-before-v3/bases-creation-settings.ts'),'utf8');
const modules={};
for(const name of['beforeTu','current']){
 const outfile=join(import.meta.dirname,'native-folder-transform-'+name+'.bundle.mjs');await build({stdin:{contents:'export{validateBaseCreationSettings,readBaseCreationSettings,baseCreationFolder}from"./client/bases-creation-settings";',resolveDir:root},outfile,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:name==='beforeTu'?[{name:'exact-before-tu-helper',setup(plugin){plugin.onLoad({filter:/[/\\]client[/\\]bases-creation-settings\.ts$/},()=>({contents:beforeSource,loader:'ts'}))}}]:[]});modules[name]=await import(pathToFileURL(outfile).href);
}
const alphabet=['R','/','\\',' ','\u00a0','\u202f','e','\u0301','é','\t','\r','\n'];
const counts={total:0,matchedSupported:0,emptyFallback:0,explicitBackslashGuard:0,otherUnsafeGuard:0,beforeTuDifferent:0},samples=[],digest=createHash('sha256');
function compare(raw){
 counts.total++;const native=realm.cu(raw),expected=raw===''?null:native==='/'?'':native;let current,classification;
 try{const settings=modules.current.validateBaseCreationSettings({folder:raw,template:''});assert.equal(settings.folder,raw);current=modules.current.baseCreationFolder(settings,null,null);assert.equal(current,expected,JSON.stringify({raw,native,current}));classification=raw===''?'emptyFallback':'matchedSupported';counts[classification]++;let previous;try{previous=modules.beforeTu.baseCreationFolder(modules.beforeTu.validateBaseCreationSettings({folder:raw,template:''}),null,null)}catch(error){previous={error:error.message}}if(previous!==current){counts.beforeTuDifferent++;if(samples.length<20)samples.push({raw,native,current,previous})}}
 catch(error){if(error.code==='ERR_ASSERTION')throw error;classification=raw.includes('\\')?'explicitBackslashGuard':'otherUnsafeGuard';counts[classification]++;current={refused:true}}
 digest.update(JSON.stringify({raw,native,current,classification})+'\n');
}
function enumerate(prefix,remaining){compare(prefix);if(remaining)for(const unit of alphabet)enumerate(prefix+unit,remaining-1)}
enumerate('',4);
const controls=['Rows\u00a0Projects/','Rows\u202fProjects/','//Rows\u00a0\u202fProjects//','Rows Projects/','Cafe\u0301\u00a0Notes/','Rows\\Child','//Rows///Child//','\u1100\u1161/','\u212b/','\u2126/','A\u030a/','😀/','Rows\u00a0/','Rows\u202f/','//\u00a0//','Rows/../Other','Rows/./Child','Rows/.hidden','Rows/NUL.txt','Rows/a?','Rows/<b>'];
for(const raw of controls)compare(raw);
const preserved=[];for(const folder of controls.slice(0,5)){const text='\ufeff# Exact alias Ω\r\nnewItemFolder: '+JSON.stringify(folder)+' # retain\r\nviews: [{type: table, name: Main}]\r\n';assert.equal(modules.current.readBaseCreationSettings(text).folder,folder);preserved.push({raw:folder,canonical:modules.current.baseCreationFolder({folder,template:''},null,null),sourceSha256:sha(text)})}
const path=join(root,'client/bases-creation-settings.ts'),raw=await readFile(path),reference=newReference(),result={status:'verified-finite-native-folder-transform-boundary',source:{path,sha256:sha(raw)},beforeTuSha256:sha(beforeSource),native:{artifactSha256:reference.artifactSha256,appJsSha256:reference.appJsSha256,definitions:reference.definitions.filter(d=>['cu','uu','tu','eu'].includes(d.name))},alphabet,maxLength:4,extraControls:controls,counts,corpusSha256:digest.digest('hex'),samples,preserved,
 proof:'Each admitted finite input is compared against actual unmodified native cu(uu/tu/NFC) in the source-bound realm. Empty setting bypasses native folder selection and remains ordinary fallback. Backslashes and unsafe/invalid/reserved/dot/traversal/control paths are classified existing safety refusals, never native matches.',
 limits:['Finite normalization/control corpus, not universal native app/platform parity.','Native full New.open comparison is a separate declared-port report.','Raw YAML spelling is retained; no opening operation writes source. No hosts/source edits by this probe.']};
assert.ok(counts.beforeTuDifferent>0);await writeFile(join(import.meta.dirname,'native-folder-transform-boundary.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,counts,sha256:sha(await readFile(join(import.meta.dirname,'native-folder-transform-boundary.json')))}));
