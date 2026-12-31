import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
import moment from 'moment';
import {LRParser} from '@lezer/lr';
export const root=resolve(process.env.SLOPSIDIAN_REPOSITORY_ROOT??resolve(import.meta.dirname,'../../../..'));
const ref=JSON.parse(await readFile("D:/Source/RonSijm/RonSijm.Slopsidian/Code/Docs/Engineering/BasesInference/2026-12-30/evidence/native-reference.json",'utf8'));
const artifact=await readFile(process.env.SLOPSIDIAN_ORIGINAL_ASAR??join(root,'.runtime/obsidian-1.12.7/app/resources/obsidian.asar'));
const sha=x=>createHash('sha256').update(x).digest('hex');assert.equal(sha(artifact),ref.artifactSha256);
const header=JSON.parse(artifact.subarray(16,16+artifact.readUInt32LE(12))),member=header.files['app.js'],offset=8+artifact.readUInt32LE(4)+Number(member.offset),bytes=artifact.subarray(offset,offset+member.size);assert.equal(sha(bytes),ref.appJsSha256);
const source=bytes.toString('utf8'),reports=ref.reusedCampaigns;
const definitions=ref.definitions.filter(d=>d.name.startsWith('registration.')).map(d=>({...d,name:d.name.slice('registration.'.length),kind:'registration',campaign:reports[0][0]}));
function provenance(){return ref}
async function exact(name,kind='variable'){const d=ref.definitions.find(d=>d.name===kind+'.'+name);assert.ok(d,'Retained '+kind+'.'+name);const body=source.slice(d.at,d.end);assert.equal(sha(body),d.sha256);assert.equal(Buffer.byteLength(source.slice(0,d.at)),d.byteAt);assert.equal(Buffer.byteLength(source.slice(0,d.end)),d.byteEnd);new vm.Script('('+body+')');return body}
const selected=exact;
export const clock=new Date(2026,11,30,12,34,56).getTime();
const savedMomentNow=moment.now;moment.now=()=>clock;
export const realm=vm.createContext({CK:LRParser,moment,clock,window:{moment}});
vm.runInContext(`
globalThis.m=(child,parent)=>{Object.setPrototypeOf(child,parent);child.prototype=Object.create(parent.prototype);Object.defineProperty(child.prototype,'constructor',{value:child,writable:true,configurable:true})};
globalThis.v=Object.assign;globalThis.k=(a,b)=>a.concat(b);
String.isString=v=>typeof v==='string';Number.isNumber=v=>typeof v==='number';Boolean.isBoolean=v=>typeof v==='boolean';
String.prototype.contains=String.prototype.includes;Array.prototype.contains=Array.prototype.includes;
const RealDate=Date;Date=class extends RealDate{constructor(...a){super(...(a.length?a:[clock]))}static now(){return clock}static isDate(v){return v instanceof RealDate}};
globalThis.qW=new Proxy({},{get:(_,key)=>()=>String(key)});
globalThis.TK=new Proxy({},{get:(_,key)=>details=>String(key)+' '+JSON.stringify(details??{})});
globalThis.eY=new Proxy({},{get:(_,key)=>()=>String(key)});
`,realm);
const load=async(name,kind='variable')=>realm[name]=vm.runInContext('('+await exact(name,kind)+')',realm,{filename:'original-'+name+'.js'});
for(const name of ['qV','xW','ET','VV','HV','zV','zW','jW','UW','WW','_W','QG'])await load(name,'function');
for(const name of ['gW','wW','kW','bW','yW','CW','EW','MW','SW','AW','PW','LW','IW','OW','RW','BW','NW','TW','DW','GW','KW','XW','YW','QW','SK','xK','cb','ub'])await load(name);
const shortName=vm.runInContext('('+await selected('TFile.getShortName','selected-file-method')+')',realm);
realm.AK={parser:realm.xK};
for(const name of ['PK','LK','IK','OK','FK'])await load(name,'function');
for(const name of ['NK','RK','BK','VK','HK','zK','qK','jK','UK','WK','_K','GK','KK','YK','QK','DK'])await load(name);
for(const d of definitions.filter(d=>d.campaign===reports[0][0]&&d.kind==='registration'))vm.runInContext(await selected(d.name,d.kind),realm,{filename:'original-'+d.name+'.js'});
for(const name of ['uY','hY','pY','dY','fY','mY','aY','lY','sY','DY'])await load(name);
for(const name of ['tY','NY','RY','BY','FY','AY'])await load(name,'function');
realm.rY={};

const plain=value=>Array.isArray(value)?Array.from(value,plain):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,plain(v)])):value;
const descriptor=file=>({...file,parent:{path:file.path.includes('/')?file.path.slice(0,file.path.lastIndexOf('/')):'/'},getShortName:shortName});
function parsed(text){const node=realm.NK.parse(text);if(node instanceof realm.RK)throw new SyntaxError(node.getErrorMessage());return node;}
function rules(filters){
 if(filters==null)return null;
 if(typeof filters==='string'){
  const node=parsed(filters),split=node=>node instanceof realm.VK&&node.operator==='&&'?new realm.dY([split(node.left),split(node.right)]):new realm.hY({formula:node});
  return split(node);
 }
 const[key]=Object.keys(filters),Ctor=key==='and'?realm.dY:key==='or'?realm.fY:realm.mY;return new Ctor(filters[key].map(rules).filter(Boolean));
}
export function originalTarget(text){try{return{value:plain(realm.NY(parsed(text)))}}catch(error){return{error:String(error),name:error.name}}}
export function originalInference({filters=null,viewFilters=null,order=['file.name'],formulas={},types={},context,proposed}){
 const contextFile=descriptor(context),proposedFile=descriptor(proposed),files=new Map([[contextFile.path,contextFile],[proposedFile.path,proposedFile]]);
 const app={workspace:{getActiveFile:()=>contextFile},metadataTypeManager:{getAllProperties:()=>types,getPropertyInfo:name=>({name,widget:types[name]}),getTypeInfo:name=>({inferred:{type:types[name]??'text'}})},metadataCache:{getFileCache:file=>({frontmatter:file.properties??{},tags:(file.tags??[]).map(tag=>({tag})),embeds:[]}),fileToLinktext:file=>file.path.replace(/\.md$/i,''),getFirstLinkpathDest:path=>files.get(path)??null}};
 const formulaValues=Object.fromEntries(Object.entries(formulas).map(([key,text])=>[key,parsed(text)]));
 // Finite identifier frames expose actual original boxed primitives/collections.
 // Auto-detection of metadata link/date/tag strings and full original oY app
 // context are deliberately outside this declared adapter, not approximated.
 function frame(file,properties,ctx){const note=realm.zW(properties);const result={app,file,keys:()=>Object.keys(properties).concat(['file','note','this','formula']),getByIdentifier:name=>{switch(name.toLowerCase()){case'file':return new realm.NW(app,file);case'note':return note;case'this':return ctx?new realm.sY(app,ctx.file,ctx):realm.bW.value;case'formula':return new realm.lY(result.formulaResults);}return note.getInsensitive(name);}};result.formulaResults=new realm.aY(result,formulaValues);return result;}
 const contextFrame=frame(contextFile,context.properties),entry=frame(proposedFile,{},contextFrame);
 const query={filters:rules(filters),formulas:formulaValues},view={filters:rules(viewFilters),getOrder:()=>order};
 return{folder:realm.FY(app,query,view).folder,properties:plain(realm.FY(app,query,view,entry).frontmatter)};
}
export function originalReference(){return{...provenance(),kind:'Bounded original compiled grammar/PK/FK/AST/value/registered functions, filter enumeration and FY/NY/RY/BY/AY/DY bodies. Installed @lezer/lr runtime and Moment host adapters. Explicit finite metadata/type/catalog/identifier frames; no original whole-app, editor, storage, Electron or OS UI bootstrap.',reusedCampaigns:reports,clock,metadataLimit:'Identifier frames box raw primitive/collection inputs; original frontmatter auto-link/date/tag detection and full oY context are outside this adapter.'};}
export function restoreMomentClock(){moment.now=savedMomentNow;}
