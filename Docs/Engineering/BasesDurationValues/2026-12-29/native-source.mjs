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
const tree=parser.parse(source),variables=new Map();tree.iterate({enter(node){if(node.name==='VariableDefinition'){let next=node.node.nextSibling;while(next&&source.slice(next.from,next.to)==='=')next=next.nextSibling;if(next){const name=source.slice(node.from,node.to);variables.set(name,[...(variables.get(name)??[]),{at:next.from,end:next.to}])}}}});
export const definitions=[];
export function extract(at){let end=source.indexOf('}',at);while(end>=0&&end-at<150000){const text=source.slice(at,end+1);try{new vm.Script('('+text+')');return{at,end:end+1,text}}catch{end=source.indexOf('}',end+1)}}throw Error('No complete original function at '+at)}
export async function retain(name,kind,entry){const text=entry.text??source.slice(entry.at,entry.end);new vm.Script('('+text+')');const id=kind+'-'+[...name].map(c=>c.charCodeAt(0).toString(16)).join('-'),dir=join(import.meta.dirname,'reference/canonical');await mkdir(dir,{recursive:true});await writeFile(join(dir,id+'.js'),text+'\n');const record={name,kind,at:entry.at,end:entry.end,offsetUnit:'UTF-16 code units in UTF-8-decoded app.js',sha256:sha(text),file:'reference/canonical/'+id+'.js'};definitions.push(record);return text}
export async function definition(name,kind='function'){
 if(kind==='variable'){const matches=variables.get(name)??[];assert.equal(matches.length,1,name+' exact initialized declaration');return retain(name,kind,matches[0]);}
 const matches=[...source.matchAll(new RegExp('function '+name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\(','g'))];assert.equal(matches.length,1,name+' exact definition');return retain(name,kind,extract(matches[0].index));
}
export async function operation(type,name){const marker='t.name="'+name+'"',matches=[...source.matchAll(new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))].filter(m=>{const at=source.lastIndexOf('QW.addForType(',m.index);return source.slice(at,at+30).startsWith('QW.addForType('+type+',')});assert.equal(matches.length,1,type+'.'+name);const at=source.indexOf('prototype.operate=function',matches[0].index)+'prototype.operate='.length;return retain(type+'.'+name,'operation',extract(at));}
export const provenance=()=>({version:'1.12.7',artifactSha256:sha(artifact),appJsSha256:sha(bytes),definitions});
export async function registrations(){const entries=[];tree.iterate({enter(node){if(node.name==='CallExpression'&&node.from>=2053493&&node.from<2078400&&/^QW\.(addGlobal|addForType)\(/.test(source.slice(node.from,node.from+20)))entries.push({at:node.from,end:node.to});}});const result=[];for(const entry of entries){const text=source.slice(entry.at,entry.end),kind=text.startsWith('QW.addGlobal(')?'global':text.match(/^QW\.addForType\(([^,]+),/)[1],name=text.match(/t\.name="([^"]+)"/)[1];result.push({kind,name,text:await retain(kind+'.'+name,'registration',entry)});}return result;}
export async function registeredOperation(type,name,method='apply'){
 const marker='t.name="'+name+'"',matches=[...source.matchAll(new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'))].filter(m=>{
  const at=Math.max(source.lastIndexOf('QW.addForType(',m.index),source.lastIndexOf('QW.addGlobal(',m.index));
  return type==='global'?source.startsWith('QW.addGlobal(',at):source.startsWith('QW.addForType('+type+',',at);
 });
 if(matches.length!==1)throw Error(type+'.'+name+' registry matches: '+matches.length);
 const start=source.indexOf('prototype.'+method+'=function',matches[0].index);if(start<0||start>matches[0].index+1200)throw Error('Missing selected operation body');
 return retain(type+'.'+name+'.'+method,'registered-operation',extract(start+('prototype.'+method+'=').length));
}
