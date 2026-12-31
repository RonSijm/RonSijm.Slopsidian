import assert from 'node:assert/strict';
import {readFile,writeFile,realpath} from 'node:fs/promises';
import {isAbsolute,join,relative,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'../..'),dir=import.meta.dirname,config=JSON.parse(await readFile(join(dir,'root-evidence-builder-preflight-config-v2.json'),'utf8')),externalLogs=[],provenance=[];
for(const spec of config.excluded){for(const path of spec.files){const rel=relative(root,resolve(root,path));if(!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..\\')&&!rel.startsWith('../'))continue;
 const canonical=await realpath(path),suffix=relative(tmpdir(),canonical).replaceAll('\\','/');assert.match(suffix,/^sadvanced-[a-zA-Z0-9]+\/logs\/errors-web-host\.jsonl$/);
 const witnesses=[];for(const witness of spec.files){const name=relative(root,resolve(root,witness));if(!isAbsolute(name)&&!name.startsWith('..')&&/\.log$/i.test(name)){const text=await readFile(resolve(root,witness),'utf8');if(text.split(/\r?\n/).includes('ERROR_LOG '+path))witnesses.push(name.replaceAll('\\','/'));}}
 assert.ok(witnesses.length,'An excluded external log must be named by its owned raw ERROR_LOG line');const bytes=await readFile(canonical),record={path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};if(!config.externalLogs.some(old=>old.path===path)&&!externalLogs.some(old=>old.path===path))externalLogs.push(record);provenance.push({excluded:spec.id,...record,witnesses});
}}
const report={scope:'Retained excluded-attempt logs only; exact owned Temp paths bound by raw ERROR_LOG evidence and hashes. They contribute no accepted cohort.',externalLogs,provenance};await writeFile(join(dir,'excluded-external-log-pins.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
await writeFile(join(dir,'root-evidence-excluded-log-extra.json'),JSON.stringify({externalLogs,attachments:['.runtime/roadmap-next-2026-12-30/excluded-external-log-pins.json','.runtime/roadmap-next-2026-12-30/pin-excluded-external-logs.mjs','.runtime/roadmap-next-2026-12-30/root-evidence-pre-disposition-1.log']},null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({retainedExcludedLogs:externalLogs.length,allNamedByOwnedRawLogs:true,acceptanceContribution:false}));
