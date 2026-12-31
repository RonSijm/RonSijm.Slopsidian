import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {stringify} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));
const {createDocument,all,byData}=await import(pathToFileURL(join(root,'tests/bases-inline-dom-fixture.mjs')).href);
let api,temporary;
before(async()=>{temporary=await mkdtemp(join(root,'.runtime/bases-rich-embed-tests-'));const output=join(temporary,'feature.mjs');
 await build({stdin:{contents:'export {BaseEmbed} from "./client/base-embed";export {BasesView} from "./client/bases";export {queryBase,BaseDocument} from "./client/bases-model";export {baseGroupIdentity} from "./client/bases-group-state";export {Events} from "./client/events";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:[{name:'declared-rich-embed-host',setup(b){
  b.onResolve({filter:/^\.\/contracts$/},a=>a.importer.endsWith('bases-rich-render.ts')?{path:'contracts',namespace:'rich-embed'}:null);
  b.onResolve({filter:/^\.\/icons$/},a=>a.importer.endsWith('bases-rich-render.ts')||a.importer.endsWith('base-embed.ts')?{path:'icons',namespace:'rich-embed'}:null);
  b.onResolve({filter:/^dompurify$/},a=>a.importer.endsWith('bases-rich-render.ts')?{path:'html',namespace:'rich-embed'}:null);
  b.onResolve({filter:/^\.\/dom$/},a=>a.importer.endsWith('plugin.ts')?{path:'report',namespace:'rich-embed'}:null);
  b.onLoad({filter:/.*/,namespace:'rich-embed'},a=>({contents:a.path==='contracts'?'export const getVaultSourceEpoch=()=>globalThis.__richEmbed.epoch;export const requestJson=url=>globalThis.__richEmbed.read(url);':a.path==='icons'?'export const icon=name=>document.createElement("svg");':a.path==='html'?'export default {sanitize:(text,options)=>globalThis.__richEmbed.html(text,options)};':'export const element=()=>null;export const reportError=error=>globalThis.__richEmbed.errors.push(error);'}));
 }}]});api=await import(pathToFileURL(output).href);
});
after(async()=>{assert.match(relative(root,temporary).replaceAll('\\','/'),/^\.runtime\/bases-rich-embed-tests-[^/]+$/);await rm(temporary,{recursive:true})});
const tick=()=>new Promise(r=>setImmediate(r));
const entry=(path,properties={},size=10)=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.[^.]+$/,''),extension:path.split('.').at(-1),properties,tags:[],links:[],stat:{ctime:1,mtime:2,size}});
const definitions={internal:'link("Rows/One", "Shown alias")',external:'link("HTTPS://EXAMPLE.TEST/guide", "Guide label")',empty:'link("https://example.test/empty", "")',blocked:'link("javascript:alert(1)", "Blocked label")',markup:'html("<a href=\\\"https://example.test/guide\\\">Docs</a><a href=\\\"javascript:alert(1)\\\">Blocked</a>")',picture:'image("Assets/Picture.png")'};
const source=(formulas=definitions)=>stringify({filters:'file.inFolder("Rows")',formulas,summaries:{First:'values[0]'},views:[{type:'table',name:'Main',order:Object.keys(formulas).map(x=>'formula.'+x),groupBy:{property:'note.group',direction:'ASC'},summaries:Object.fromEntries(Object.keys(formulas).map(x=>['formula.'+x,'First']))}]});
function fixture(t,{active=true,folded=false,hold=false,formulas=definitions}={}){
 const saved={document:globalThis.document,Worker:globalThis.Worker,ports:globalThis.__richEmbed,create:URL.createObjectURL,revoke:URL.revokeObjectURL};
 const {doc,win}=createDocument(),make=doc.createElement.bind(doc),f={active,owned:true,epoch:1,reads:[],urls:[],errors:[],external:[],opened:[],files:[entry('Catalog.base'),entry('Parent.md'),entry('Rows/One.md',{group:'g'}),entry('Assets/Picture.png',{},8)],root:{},adapter:{},adapterOwner:{}};
 globalThis.document=doc;globalThis.__richEmbed=f;doc.baseURI='http://fixture/';win.closed=false;
 doc.createElement=tag=>{const node=make(tag);if(tag.toLowerCase()==='img')Object.defineProperty(node,'src',{set(url){this.setAttribute('src',url);queueMicrotask(()=>this.onload?.())},get(){return this.getAttribute('src')}});return node};
 URL.createObjectURL=()=>{const url='blob:embed-'+f.urls.length;f.urls.push({url,revoked:0});return url};URL.revokeObjectURL=url=>{const record=f.urls.find(x=>x.url===url);assert.ok(record);record.revoked++};
 f.html=(text,options)=>{assert.ok(options.FORBID_ATTR.includes('src'));const fragment=doc.createElement('span');for(const m of text.matchAll(/<a href="([^"]*)">([^<]*)<\/a>/g)){const link=doc.createElement('a');link.setAttribute('href',m[1]);link.textContent=m[2];fragment.append(link)}return fragment};
 let release;f.gate=hold?new Promise(r=>release=r):null;f.release=()=>{release?.();f.gate=null};
 f.read=async url=>{f.reads.push(url);if(f.gate)await f.gate;return{root:'local',file:{path:'Assets/Picture.png'},version:'v1',base64:Buffer.from([137,80,78,71,13,10,26,10]).toString('base64')}};
 const events=values=>Object.assign(new api.Events(),values),text=source(formulas);
 f.app={changingVault:false,vault:events({rootPath:'local',configDir:'.obsidian',readOnly:true,adapter:f.adapter,getAdapterOwner:()=>f.adapterOwner,getRoot:()=>f.root,getFiles:()=>f.files,getFileByPath:p=>f.files.find(x=>x.path===p)??null,async getFileInfo(file){return{root:'local',file:{path:file.path},version:'v1'}},async readDocument(path){return{root:'local',file:{path},content:text,version:'v1'} }}),metadataCache:events({isUserIgnored:()=>false,resolvedLinks:{},getDocument:p=>{const file=f.files.find(x=>x.path===p);return file?{cache:{frontmatter:file.properties,errors:[],tags:[],links:[],embeds:[]},outgoing:[]}:null}}),metadataTypeManager:events({getAssignedWidget:()=>undefined}),core:events({busy:false,isEnabled:()=>true,getEnabledPluginById:()=>({options:{openExternalURLs:true},async openUrl(...args){f.external.push(args)}})}),workspace:{async openLinkText(...args){f.opened.push(args)}}};
 class Worker{constructor(){this.listeners=new Map()}addEventListener(n,fn){this.listeners.set(n,fn)}postMessage(request){queueMicrotask(()=>{if(!this.closed)this.listeners.get('message')?.({data:{serial:request.serial,result:api.queryBase(request)}})})}terminate(){this.closed=true}}
 globalThis.Worker=Worker;f.host=doc.createElement('div');doc.body.append(f.host);
 f.embed=new api.BaseEmbed({app:f.app,host:f.host,file:f.files[0],sourcePath:'Parent.md',linktext:'Catalog.base',scope:{depth:0,chain:['Parent.md'],budget:{used:0}},owned:()=>f.owned,active:()=>f.active,relink(){}});
 if(folded)f.embed.folds.toggle({file:'Catalog.base',view:'Main',property:'note.group'},api.baseGroupIdentity('g'));
 f.complete=async()=>{await f.embed.ready;await tick()};f.images=()=>all(f.host).filter(n=>n.dataset?.basesRich==='image');
 t.after(async()=>{f.release();await f.embed.dispose();URL.createObjectURL=saved.create;URL.revokeObjectURL=saved.revoke;for(const [key,value]of [['document',saved.document],['Worker',saved.Worker],['__richEmbed',saved.ports]])if(value===undefined)delete globalThis[key];else globalThis[key]=value;assert.deepEqual(f.errors,[]);assert.ok(f.urls.every(u=>u.revoked===1))});
 return f;
}
test('scalar first-value Link/URL summaries retain aliases, normalized targets and exact empty labels',async t=>{
 const f=fixture(t,{formulas:Object.fromEntries(Object.entries(definitions).filter(([k])=>['internal','external','empty','blocked'].includes(k)))});await f.complete();
 const expected=[['internal','Rows/One','Shown alias'],['external','https://example.test/guide','Guide label'],['empty','https://example.test/empty','']];
 for(const [name,target,label]of expected){const summary=byData(f.host,'basesEmbedSummary','formula.'+name),link=byData(summary,'basesLink',target);assert.ok(link,name+' summary must remain an actionable typed Value');assert.equal(link.textContent,label);link.click();}
 await tick();assert.deepEqual(f.opened,[['Rows/One.md','Catalog.base',true]]);assert.deepEqual(f.external,[['https://example.test/guide',true],['https://example.test/empty',true]]);
 assert.equal(byData(byData(f.host,'basesEmbedSummary','formula.blocked'),'basesLink'),undefined);assert.equal(f.host.dataset.slopsidianEmbedState,'ready');
});
test('standalone Table summaries retain typed links and labels through their actual consumer',async t=>{
 const formulas=Object.fromEntries(Object.entries(definitions).filter(([k])=>['internal','external','empty'].includes(k))),f=fixture(t,{formulas});await f.complete();
 const make=tag=>document.createElement(tag),view=Object.create(api.BasesView.prototype),text=source(formulas),errors=[];
 Object.assign(view,{app:f.app,file:f.files[0],leaf:{},contentEl:make('div'),model:new api.BaseDocument(text),selected:'Main',text,serial:1,page:0,table:make('div'),pagination:make('div'),issues:make('div'),status:make('output'),controls:null,richValues:null,groupFolds:f.embed.folds,setError:error=>errors.push(error)});
 view.leaf.view=view;Object.defineProperty(view,'isLoaded',{value:true});f.app.workspace.layoutChanged=()=>{};f.app.workspace.isChangingFiles=false;document.body.append(view.contentEl);view.contentEl.append(view.table,view.pagination);
 const result=api.queryBase({text,files:f.files,context:f.files[0],view:'Main',search:'',page:0,now:1});view.render(result);
 for(const [name,target,label]of [['internal','Rows/One','Shown alias'],['external','https://example.test/guide','Guide label'],['empty','https://example.test/empty','']]){
  const summary=all(view.table).find(n=>n.dataset?.basesSummary==='formula.'+name&&n.dataset.basesSummaryScope==='all'),shown=byData(summary,'basesSummaryValue'),link=byData(shown,'basesLink',target);assert.ok(link,name);assert.equal(link.textContent,label);assert.equal(shown.textContent,label,'the label appears once');link.click();
 }
 await tick();assert.deepEqual(errors,[]);assert.deepEqual(f.opened,[['Rows/One','Catalog.base',true]]);assert.deepEqual(f.external,[['https://example.test/guide',true],['https://example.test/empty',true]]);
 view.serial++;for(const button of all(view.table).filter(n=>n.dataset?.basesLink))button.click();await tick();assert.equal(f.opened.length,1);assert.equal(f.external.length,2);
});
for(const state of ['folded before image queue','inactive before image queue','hidden during held image read'])test(state+' preserves passive image completion and later presentation',async t=>{
 const held=state.startsWith('hidden'),f=fixture(t,{active:!state.startsWith('inactive'),folded:state.startsWith('folded'),hold:held,formulas:{picture:definitions.picture}});await f.complete();
 if(held){assert.ok(f.reads.length>0);f.active=false;byData(f.host,'basesEmbedFold').click();f.host.hidden=true;f.release()}
 await f.embed.richValues.whenReady();
 assert.ok(f.images().length>=2);assert.ok(f.images().every(n=>n.dataset.basesRichState==='ready'),'body and summaries decode while visibility or interaction is suspended');
 f.host.hidden=false;f.active=true;const fold=byData(f.host,'basesEmbedFold');if(fold.getAttribute('aria-expanded')==='false')fold.click();assert.equal(fold.getAttribute('aria-expanded'),'true');assert.ok(f.images().every(n=>n.checkVisibility()));assert.equal(f.host.dataset.slopsidianEmbedState,'ready');
});
test('true owner loss during a held image read still refuses publication and releases all resources',async t=>{
 const f=fixture(t,{hold:true,formulas:{picture:definitions.picture}});await f.complete();assert.ok(f.reads.length>0);f.owned=false;f.release();await f.embed.richValues.whenReady();assert.equal(f.urls.length,0);assert.ok(f.images().every(n=>n.children.length===0));
});
test('embedded body and summary HTML HTTPS anchors use safe navigation for pointer and Enter without losing results',async t=>{
 const f=fixture(t,{formulas:{markup:definitions.markup}});await f.complete();const anchors=all(f.host).filter(n=>n.tagName==='A'),safe=anchors.filter(n=>n.dataset.basesLink),blocked=anchors.filter(n=>!n.dataset.basesLink);assert.ok(safe.length>=2);assert.equal(safe.length,blocked.length);
 const rows=byData(f.host,'basesEmbedResults'),identity=rows.children.slice();safe[0].click();safe.at(-1).fire('keydown',{key:'Enter'});await tick();assert.deepEqual(f.external,[['https://example.test/guide',true],['https://example.test/guide',true]]);assert.equal(f.host.dataset.slopsidianEmbedState,'ready');assert.deepEqual(rows.children,identity);
 for(const link of blocked){link.click();link.fire('keydown',{key:'Enter'});assert.equal(link.getAttribute('href'),null)}await tick();assert.equal(f.external.length,2);
 f.active=false;for(const link of safe){link.click();link.fire('keydown',{key:'Enter'})}await tick();assert.equal(f.external.length,2);
 f.active=true;f.owned=false;for(const link of safe){link.click();link.fire('keydown',{key:'Enter'})}await tick();assert.equal(f.external.length,2);assert.equal(f.host.dataset.slopsidianEmbedState,'ready');
});
