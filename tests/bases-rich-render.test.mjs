import assert from 'node:assert/strict';import {test,before,after,afterEach} from 'node:test';import {mkdtemp,rm} from 'node:fs/promises';import {fileURLToPath,pathToFileURL} from 'node:url';import {join,relative} from 'node:path';import {build} from 'esbuild';
import {stringify} from 'yaml';
const root=fileURLToPath(new URL('../',import.meta.url));let api,dir;
const saved={ports:globalThis.__richPorts,create:URL.createObjectURL,revoke:URL.revokeObjectURL};const fixtures=new Set();
before(async()=>{dir=await mkdtemp(join(root,'.runtime','bases-rich-tests-'));const output=join(dir,'feature.mjs');
 await build({stdin:{contents:'export {BaseRichRenderer} from "./client/bases-rich-render";export {BasesView} from "./client/bases";export {BaseDocument,queryBase} from "./client/bases-model";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:[{name:'declared-render-host-ports',setup(b){
 b.onResolve({filter:/^\.\/contracts$/},a=>a.importer.endsWith('bases-rich-render.ts')?{path:'contracts',namespace:'rich-ports'}:null);
 b.onResolve({filter:/^\.\/icons$/},a=>a.importer.endsWith('bases-rich-render.ts')?{path:'icons',namespace:'rich-ports'}:null);
 b.onResolve({filter:/^\.\/svg-sanitizer$/},a=>a.importer.endsWith('bases-rich-render.ts')?{path:'svg',namespace:'rich-ports'}:null);
 b.onResolve({filter:/^dompurify$/},a=>a.importer.endsWith('bases-rich-render.ts')?{path:'html',namespace:'rich-ports'}:null);
 b.onResolve({filter:/^\.\/dom$/},a=>a.importer.endsWith('plugin.ts')?{path:'report',namespace:'rich-ports'}:null);
 b.onLoad({filter:/.*/,namespace:'rich-ports'},a=>({contents:a.path==='report'?'export const element=()=>null;export const reportError=error=>globalThis.__richPorts.errors.push(error);':a.path==='contracts'?'export const getVaultSourceEpoch=()=>globalThis.__richPorts.epoch;export const requestJson=url=>globalThis.__richPorts.read(url);':a.path==='icons'?'export const icon=name=>globalThis.__richPorts.icon(name);':a.path==='svg'?'export const sanitizeSvg=bytes=>globalThis.__richPorts.svg(bytes);':'export default {sanitize:(text,options)=>globalThis.__richPorts.html(text,options)};'}));
 }}]});api=await import(pathToFileURL(output).href);URL.createObjectURL=blob=>{const f=globalThis.__richPorts,url='blob:rich-'+f.urls.length;f.urls.push({url,blob,revoked:0});return url};URL.revokeObjectURL=url=>{const f=globalThis.__richPorts,record=f.urls.find(v=>v.url===url);assert.ok(record);record.revoked++;if(f.releaseError)throw Error('declared URL cleanup failure')};
});
const tick=()=>new Promise(r=>setImmediate(r));
afterEach(async()=>{for(const f of fixtures){for(const release of f.gates)release();await f.renderer.unloadAndWait().catch(e=>{if(!f.releaseError)throw e});assert.ok(f.urls.every(u=>u.revoked>=1))}fixtures.clear()});
after(async()=>{URL.createObjectURL=saved.create;URL.revokeObjectURL=saved.revoke;if(saved.ports===undefined)delete globalThis.__richPorts;else globalThis.__richPorts=saved.ports;assert.match(relative(root,dir).replaceAll('\\','/'),/^\.runtime\/bases-rich-tests-[^/]+$/);await rm(dir,{recursive:true})});
class NodePort{
 constructor(doc,tag){this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.dataset={};this.style={setProperty(){}};this.attrs={};this.children=[];this.parentElement=null;this.classList={add(){},toggle(){}};this.listeners={}}
 get isConnected(){return this.connected===true||this.parentElement?.isConnected===true}
 append(...nodes){for(const node of nodes){node.remove?.();node.parentElement=this;this.children.push(node)}} replaceChildren(...nodes){for(const c of this.children)c.parentElement=null;this.children=[];this.textContent='';this.append(...nodes)}
 setAttribute(k,v){this.attrs[k]=String(v)} getAttribute(k){return this.attrs[k]??null} removeAttribute(k){delete this.attrs[k]} remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null}
 addEventListener(type,fn){(this.listeners[type]??=[]).push(fn)} querySelectorAll(){return[]} contains(node){return node===this||this.children.some(c=>c===node||c.contains?.(node))}
 set src(url){this.attrs.src=url;this.ownerDocument.started.push(this);if(this.ownerDocument.decode==='ready')queueMicrotask(()=>this.onload?.());if(this.ownerDocument.decode==='error')queueMicrotask(()=>this.onerror?.())}
}
function fixture(extension='png'){
 const f={active:true,epoch:1,root:{},adapter:{},adapterOwner:{},urls:[],gates:[],files:new Map(),reads:[],infos:[],version:'v1',activeReads:0,maxReads:0,svgCalls:[],htmlCalls:[],errors:[]};fixtures.add(f);globalThis.__richPorts=f;
 const doc=f.document={defaultView:{closed:false},decode:'ready',started:[],createElement:tag=>new NodePort(doc,tag)};doc.body=new NodePort(doc,'body');doc.body.connected=true;
 f.container=new NodePort(doc,'div');doc.body.append(f.container);
 f.add=(path='Assets/Picture.png')=>{const file={path,extension:path.split('.').at(-1),stat:{ctime:1,mtime:2,size:8}};f.files.set(path,file);return file};f.file=f.add('Assets/Picture.'+extension);
 f.icon=name=>{const node=new NodePort(doc,'svg');node.name=name;return node};f.svg=bytes=>{f.svgCalls.push(bytes);return{markup:'<svg/>',removed:[]}};f.html=(text,options)=>{f.htmlCalls.push({text,options});return{querySelectorAll:()=>[]}};
 f.vault={rootPath:'owned',getRoot:()=>f.root,adapter:f.adapter,getAdapterOwner:()=>f.adapterOwner,configDir:'.obsidian',getFiles:()=>[...f.files.values()],getFileByPath:p=>f.files.get(p)??null,getFileInfo:async file=>{f.infos.push(file.path);return{root:'owned',file:{path:file.path},version:f.version}}};
 f.read=async url=>{f.reads.push(url);f.activeReads++;f.maxReads=Math.max(f.maxReads,f.activeReads);try{if(f.readGate)await f.readGate;return{root:'owned',file:{path:new URL('https://fixture'+url).searchParams.get('path')},version:f.responseVersion??f.version,base64:Buffer.from([137,80,78,71,13,10,26,10]).toString('base64')}}finally{f.activeReads--}};
 f.app={vault:f.vault,changingVault:false};f.renderer=new api.BaseRichRenderer(f.app,()=>f.active);f.renderer.load();
 f.remount=async()=>{await f.renderer.unloadAndWait();f.renderer=new api.BaseRichRenderer(f.app,()=>f.active);f.renderer.load()};
 f.render=(value={type:'image',data:f.file.path},node=f.container)=>f.renderer.render(node,value,link=>f.opened=link,()=>f.active);
 f.hold=()=>{f.readGate=new Promise(r=>f.gates.push(r));return()=>f.gates.at(-1)()};return f;
}
test('real Component image lifecycle binds both physical observations, decode and URL cleanup',async()=>{const f=fixture();f.render();await tick();await f.renderer.whenReady();assert.equal(f.reads.length,1);assert.equal(f.infos.length,2);assert.equal(f.container.dataset.basesRichState,'ready');assert.equal(f.document.started.length,1);assert.equal(f.urls[0].revoked,0);await f.renderer.unloadAndWait();assert.equal(f.urls[0].revoked,1)});
test('image cannot publish after exact source, root, provider, epoch, configuration, document, parent or owner changes',async()=>{
 for(const change of [f=>f.active=false,f=>f.root={},f=>f.vault.adapter={},f=>f.adapterOwner={},f=>f.epoch++,f=>f.vault.configDir='other',f=>f.file.path='Other.png',f=>f.file.stat.mtime++,f=>f.files.set(f.file.path,{...f.file}),f=>f.document.defaultView={closed:false},f=>f.container.remove()]){
 const f=fixture(),release=f.hold();f.render();await tick();change(f);release();await f.renderer.whenReady();assert.equal(f.urls.length,0);await f.renderer.unloadAndWait();}
});
test('unload retires immediately and waits for a started provider read before completing',async()=>{const f=fixture(),release=f.hold();f.render();await tick();let done=false;const close=f.renderer.unloadAndWait().then(()=>done=true);await tick();assert.equal(done,false);release();await close;assert.equal(done,true);assert.equal(f.urls.length,0)});
test('four-image queue and page byte limits do not start unbounded reads',async()=>{const f=fixture(),release=f.hold(),files=Array.from({length:8},(_,i)=>f.add('Assets/'+i+'.png'));await f.remount();for(const file of files){const node=f.document.createElement('span');f.document.body.append(node);f.render({type:'image',data:file.path},node)}await tick();assert.equal(f.maxReads,4);assert.equal(f.reads.length,4);release();await f.renderer.whenReady();assert.equal(f.reads.length,8);assert.ok(f.maxReads<=4)});
test('held decode is cancelled by unload and never leaks its URL',async()=>{const f=fixture();f.document.decode='held';f.render();await tick();assert.equal(f.document.started.length,1);await f.renderer.unloadAndWait();assert.equal(f.urls[0].revoked,1);assert.equal(f.document.started[0].getAttribute('src'),null)});
test('mismatched physical versions show an optional image error with no stale URL',async()=>{const f=fixture();f.responseVersion='different';f.render();await tick();await f.renderer.whenReady();assert.equal(f.container.dataset.basesRichState,'error');assert.equal(f.urls.length,0)});
test('external images are retained visibly without a read or a request',async()=>{const f=fixture();f.render({type:'image',data:'https://example.test/a.png'});await f.renderer.whenReady();assert.equal(f.container.dataset.basesRichState,'unsupported');assert.equal(f.reads.length,0)});
test('SVG and HTML use the declared sanitizer ports and no active resource surface',async()=>{const f=fixture('svg');f.render();await tick();await f.renderer.whenReady();assert.equal(f.svgCalls.length,1);assert.equal(f.urls[0].blob.type,'image/svg+xml');const html=f.document.createElement('span');f.document.body.append(html);f.render({type:'html',data:'<b>x</b>'},html);assert.equal(f.htmlCalls.length,1);assert.ok(f.htmlCalls[0].options.FORBID_TAGS.includes('script'));assert.ok(f.htmlCalls[0].options.FORBID_ATTR.includes('src'));assert.equal(html.dataset.basesRichState,'ready')});
test('unexpected URL cleanup failure is reported by the real Component and does not strand queued work',async()=>{const f=fixture();f.render();await tick();await f.renderer.whenReady();f.releaseError=true;await f.renderer.unloadAndWait();assert.equal(f.errors.length,1);assert.match(f.errors[0].message,/resources.*released/);assert.equal(f.urls[0].revoked,1)});
test('raw Image lookup does not strip a subpath and a renamed image cannot retarget its prior render snapshot',async()=>{const f=fixture();f.render({type:'image',data:f.file.path+'#fragment'});await f.renderer.whenReady();assert.equal(f.container.dataset.basesRichState,'error');assert.equal(f.reads.length,0);const old=f.file.path;f.files.delete(old);f.file.path='Assets/Renamed.png';f.files.set(f.file.path,f.file);f.render({type:'image',data:old});await f.renderer.whenReady();assert.equal(f.reads.length,0);f.render({type:'image',data:f.file.path});await f.renderer.whenReady();assert.equal(f.reads.length,0);await f.remount();f.render();await tick();await f.renderer.whenReady();assert.equal(f.container.dataset.basesRichState,'ready');assert.equal(f.reads.length,1)});

test('actual standalone Table routes body and summary rich Values through the real shared renderer',async()=>{
 const savedDocument=globalThis.document,f=fixture();globalThis.document=f.document;
 const note={path:'Rows/One.md',name:'One.md',basename:'One',extension:'md',properties:{},links:[],tags:[],stat:{ctime:1,mtime:2,size:3}},base={...note,path:'Rich.base',name:'Rich.base',basename:'Rich',extension:'base'};
 const text=stringify({filters:'file.inFolder("Rows")',formulas:{html:'html("<b>Ready</b>")',icon:'icon("star")',image:'image("Assets/Picture.png")'},summaries:{First:'values[0]'},views:[{type:'table',name:'Main',order:['formula.html','formula.icon','formula.image'],summaries:{'formula.html':'First'}}]});
 const view=Object.create(api.BasesView.prototype),children=[],make=tag=>f.document.createElement(tag);f.app.core={isEnabled:()=>true,busy:false};f.app.workspace={layoutChanged(){},isChangingFiles:false};
 Object.assign(view,{app:f.app,file:base,leaf:{},model:new api.BaseDocument(text),selected:'Main',text,serial:1,page:0,table:make('div'),pagination:make('div'),issues:make('div'),status:make('output'),controls:null,richValues:null,addChild(child){children.push(child);child.load();return child},removeChild(child){void child.unloadAndWait()},setError(error){throw error}});
 view.leaf.view=view;Object.defineProperty(view,'isLoaded',{value:true});f.document.body.append(view.table,view.pagination);
 try{view.render(api.queryBase({text,files:[note,base],context:base,view:'Main',search:'',page:0,now:1}));await tick();await Promise.all(children.map(c=>c.whenReady()));
 assert.equal(f.htmlCalls.length,2,'Both a body HTML Value and its custom summary use the safe renderer');assert.equal(f.reads.length,1,'Table body Image Value starts the real bound image read');
 const nodes=n=>[n,...(n.children??[]).flatMap(nodes)],all=nodes(view.table);
 assert.equal(all.filter(n=>n.dataset?.basesRich==='image').length,1);assert.equal(all.filter(n=>n.dataset?.basesRich==='icon').length,1);
 for(const node of all.filter(n=>n.dataset?.basesRich==='html'))assert.equal(node.textContent,'','Prefilled plain text is cleared before a rich body/summary result is installed');
 }finally{await Promise.all(children.map(c=>c.unloadAndWait()));if(savedDocument===undefined)delete globalThis.document;else globalThis.document=savedDocument}
});


