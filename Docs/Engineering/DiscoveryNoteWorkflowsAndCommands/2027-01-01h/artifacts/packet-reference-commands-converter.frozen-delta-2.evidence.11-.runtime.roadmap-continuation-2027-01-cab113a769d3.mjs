import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
const lane=fileURLToPath(new URL('../',import.meta.url)),root=resolve(lane,'../../..');
const file=join(root,'.runtime/ui-reading-outline-2026-11-28/reference-1.15.1/app.js'),bytes=await fs.readFile(file),sha=createHash('sha256').update(bytes).digest('hex');if(sha!=='31c39502ad7ca49b003ea3fb2fef5889b00160c0290e548e3cc5c6506b8c4d31')throw Error('reference changed');const s=bytes.toString('utf8');
const anchors=[];
function part(id,start,end){const from=s.indexOf(start);if(from<0)throw Error(id);const to=s.indexOf(end,from)+end.length;if(to<from)throw Error(id);const text=s.slice(from,to);anchors.push({id,from,to,sha256:createHash('sha256').update(text).digest('hex'),text});return text}
const lse=part('Lse','function Lse(o,t){','return n-a})}');
const get=part('palette.getCommands','getCommands(){let t=this.app.commands.listCommands()','e.concat(t)}');
const collator=part('native.collator','var{compare:PX}=new Intl.Collator','ve=PX');
const p1=part('P1','function P1(o){','did not provide a callback`)}');
const ve=new Function(collator+';return ve')(),Lse=new Function(lse+';return Lse')();
const nativeGet=new Function('Lse','k$','ve','return ({'+get+'}).getCommands')(Lse,(values,predicate)=>[values.filter(predicate),values.filter(value=>!predicate(value))],ve);
const outfile=join(lane,'.runtime/palette-control.mjs');await build({entryPoints:[join(lane,'client/command-palette-model.ts')],outfile,bundle:true,platform:'node',format:'esm',logLevel:'silent'});const current=await import(pathToFileURL(outfile).href+'?'+Date.now());
const vectors=[
 {id:'pins-recents',commands:[{id:'z',name:'Zed'},{id:'r',name:'Recent'},{id:'b',name:'Beta'},{id:'a',name:'Alpha'}],pins:['z'],recent:['r']},
 {id:'numeric',commands:[{id:'10',name:'Command10'},{id:'2',name:'Command2'},{id:'1',name:'Command1'}],pins:[],recent:[]},
 {id:'accent-case',commands:[{id:'e',name:'éclair'},{id:'E',name:'Eclair'},{id:'a',name:'alpha'},{id:'Z',name:'Zulu'}],pins:[],recent:[]},
 {id:'unknown-stored-ids',commands:[{id:'b',name:'Beta'},{id:'a',name:'Alpha'},{id:'c',name:'Gamma'}],pins:['missing','c'],recent:['unregistered','b']},
];
const rows=vectors.map(v=>{const native=nativeGet.call({app:{commands:{listCommands:()=>v.commands.slice()}},options:{pinned:v.pins},recentCommands:v.recent}).map(c=>c.id);const actual=current.commandPaletteOrder(v.commands,v.pins,v.recent).map(c=>c.id);return{...v,native,actual,match:JSON.stringify(native)===JSON.stringify(actual)}});
let callbackCalls=0;new Function('console',p1+';return P1')({error(){throw Error('unexpected')}})({callback(){callbackCalls++}});if(callbackCalls!==1)throw Error('P1 invocation');
const report={source:{path:file,sha256:sha,bytes:bytes.length},scope:'Exact selected retained native palette methods on installed ECMAScript Intl/Array, partition and command-list ports; no complete native application boot, command availability, or latest-version claim.',ports:['k$ stable partition; actual method returns disjoint predicate groups','app.commands.listCommands returns the supplied registered inventory; enabled/context membership is a separate actual Commands test','installed Intl.Collator/Array.sort'],anchors,rows,p1:{callbackCalls,recentMutation:false,reason:'Exact P1 contains only callback/checkCallback execution; Slash calls it directly, while palette.onChooseItem separately records recents.'}};
const label=process.argv[2];if(!['before','after'].includes(label))throw Error('before|after required');
await fs.writeFile(join(lane,'reference/palette-native-control-'+label+'.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(rows.map(r=>({id:r.id,match:r.match,native:r.native,actual:r.actual}))));
if(label==='after'&&rows.some(r=>!r.match))process.exitCode=1;
