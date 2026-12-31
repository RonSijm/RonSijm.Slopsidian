import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {parser} from '@lezer/javascript';
import vm from 'node:vm';
export const root=resolve(import.meta.dirname,'../..'),sha=b=>createHash('sha256').update(b).digest('hex');
const artifact=await readFile(join(root,'.runtime/obsidian-1.12.7/app/resources/obsidian.asar'));assert.equal(sha(artifact),'2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712');
const inventory=JSON.parse(await readFile(join(root,'.runtime/bases-creation-rules-2026-12-29/reference/inventory.json'),'utf8')),member=inventory.entries.find(e=>e.path==='app.js'),start=8+artifact.readUInt32LE(4)+Number(member.offset),bytes=artifact.subarray(start,start+member.size);
export const source=bytes.toString('utf8');assert.equal(sha(bytes),'cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851');
export const tree=parser.parse(source),definitions=[];
export function extract(at){let end=source.indexOf('}',at);while(end>=0&&end-at<150000){const text=source.slice(at,end+1);try{new vm.Script('('+text+')');return{at,end:end+1,text}}catch{end=source.indexOf('}',end+1)}}throw Error('No complete original function at '+at)}
export async function retain(name,entry){const text=entry.text??source.slice(entry.at,entry.end);new vm.Script('('+text+')');const id=name.replace(/[^\w.-]/g,'-'),dir=join(import.meta.dirname,'reference/advanced');await mkdir(dir,{recursive:true});await writeFile(join(dir,id+'.js'),text+'\n');const record={name,at:entry.at,end:entry.end,offsetUnit:'UTF-16 code units in UTF-8-decoded app.js',sha256:sha(text),file:'reference/advanced/'+id+'.js'};definitions.push(record);return text}
export async function functionDefinition(name){const matches=[...source.matchAll(new RegExp('function '+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\(','g'))];assert.equal(matches.length,1,name+' exact definition');return retain(name,extract(matches[0].index));}
export async function method(name,marker){const matches=[...source.matchAll(new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))];assert.equal(matches.length,1,name+' exact marker');return retain(name,extract(matches[0].index+marker.length));}
export const provenance=()=>({version:'1.12.7',artifactSha256:sha(artifact),appJsSha256:sha(bytes),definitions});
if(process.argv[2]==='inspect'){
 const literals=process.argv.slice(3);
 for(const literal of literals){const matches=[...source.matchAll(new RegExp(literal.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))];console.log(JSON.stringify({literal,matches:matches.map(m=>({at:m.index,context:source.slice(Math.max(0,m.index-160),m.index+450)}))}));}
}
