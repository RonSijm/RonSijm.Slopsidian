import assert from 'node:assert/strict';
import { before, after, afterEach, test } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { root } from './host.mjs';

let api, directory;
const globals = Object.fromEntries(['document','Element','Node','MouseEvent','KeyboardEvent','navigator'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
const cleanups = [];
before(async()=>{
 directory=await mkdtemp(join(root,'.runtime/files-hover-selection-'));
 const outfile=join(directory,'hover.cjs');
 await build({stdin:{contents:'export {PagePreviews} from "./client/page-preview";export {publishExplorerNoteDrag,retireExplorerNoteDrag} from "./client/explorer-note-drag";',resolveDir:root,loader:'ts'},outfile,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'declared-preview-dom-and-editor-ports',setup(b){
  const ports={
   './reading':'export class ReadingView{static fromElement(){return null}}',
   './workspace':'export class MarkdownView{}',
   './dom':'export function reportError(error){globalThis.__filesHoverErrors.push(error)}export function element(){throw Error("No page-preview fixture may access application chrome")}',
  };
  b.onResolve({filter:/^\.\/(?:reading|workspace|dom)$/},args=>({path:args.path,namespace:'hover-ports'}));
  b.onLoad({filter:/.*/,namespace:'hover-ports'},args=>({contents:ports[args.path],loader:'js'}));
 }}]});
 api=createRequire(import.meta.url)(outfile);
});
afterEach(async()=>{for(const cleanup of cleanups.splice(0).reverse())await cleanup();delete globalThis.__filesHoverErrors});
after(async()=>{for(const[key,descriptor]of Object.entries(globals)){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}assert.ok(resolve(directory).startsWith(resolve(root,'.runtime')+sep));await rm(directory,{recursive:true})});

class ElementPort extends EventTarget{
 constructor(tag='div',attributes={},parent=null){super();this.tagName=tag.toUpperCase();this.attributes=new Map(Object.entries(attributes));this.parentElement=parent;this.isConnected=true;this.dataset={};for(const[key,value]of this.attributes)if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,s)=>s.toUpperCase())]=value}
 matches(selector){if(selector.includes(','))return selector.split(',').some(s=>this.matches(s.trim()));if(selector.startsWith('.'))return(this.attributes.get('class')??'').split(' ').includes(selector.slice(1));const match=/^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(selector);if(match)return this.attributes.has(match[1])&&(match[2]===undefined||this.attributes.get(match[1])===match[2]);return this.tagName.toLowerCase()===selector}
 closest(selector){for(let node=this;node;node=node.parentElement)if(node.matches(selector))return node;return null}
 contains(node){for(;node;node=node.parentElement)if(node===this)return true;return false}
}
class MousePort extends Event{constructor(type,values={}){super(type);Object.assign(this,{ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,buttons:0,clientX:1,clientY:1,...values})}}
function fixture(sidebar=false){
 const doc=new EventTarget();doc.querySelector=()=>null;
 const tree=new ElementPort('div',{class:sidebar?'file-tree':'file-explorer-tree','data-files-selection-mode':'false'}),file=new ElementPort('button',{'data-note-path':'Tree/Owned.md'},tree);
 const documentDescriptor={configurable:true,writable:true,value:doc};Object.defineProperty(globalThis,'document',documentDescriptor);
 for(const[key,value]of [['Element',ElementPort],['Node',ElementPort],['MouseEvent',MousePort],['KeyboardEvent',class extends Event{}],['navigator',{platform:'Win32'}]])Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 const f={doc,tree,file,leafLookups:0,unloads:0,listeners:new Map()};
 const workspace={on:(name,fn)=>{f.listeners.set(name,fn);return{name,fn}},offref:ref=>f.listeners.delete(ref.name),getLeafById:()=>null,getMostRecentLeaf:()=>{f.leafLookups++;return null},getActiveFile:()=>null,hoverLinkSources:{},trigger(){}};
 const app={workspace,vault:{getFiles:()=>[]},changingVault:false};f.app=app;f.previews=new api.PagePreviews(app);f.errors=globalThis.__filesHoverErrors=[];
 f.hover={source:'file-explorer',event:new MousePort('pointermove',{ctrlKey:true}),hoverParent:{hoverPopover:null},targetEl:file,linktext:'Tree/Owned.md',sourcePath:''};
 f.detect=(options={})=>{const event=new MousePort('pointermove',options);Object.defineProperty(event,'target',{value:file});return f.previews.detect(event)};
 f.select=()=>{tree.attributes.set('data-files-selection-mode','true');tree.dataset.filesSelectionMode='true'};
 cleanups.push(()=>api.retireExplorerNoteDrag(app));
 return f;
}

for(const sidebar of[false,true])test(`ordinary ${sidebar?'default sidebar':'workspace Files'} browsing retains Ctrl and Meta hover candidates`,()=>{
 const f=fixture(sidebar);for(const modifier of['ctrlKey','metaKey']){const result=f.detect({[modifier]:true});assert.equal(result.source,'file-explorer');assert.equal(result.targetEl,f.file);assert.equal(result.linktext,'Tree/Owned.md')}
});
for(const sidebar of[false,true])test(`an owned ${sidebar?'sidebar':'workspace'} multi-selection refuses preview candidates without opening or reading a note`,()=>{
 const f=fixture(sidebar);f.select();assert.equal(f.detect({ctrlKey:true}),null);assert.equal(f.leafLookups,0);assert.deepEqual(f.errors,[]);
});
test('a pressed Files pointer cannot start a hover preview during the native drag threshold',()=>{const f=fixture();assert.equal(f.detect({ctrlKey:true,buttons:1}),null);assert.equal(f.detect({ctrlKey:true})?.source,'file-explorer')});
test('a current owned mixed drag suppresses Files hover while retiring it restores ordinary previews',()=>{
 const f=fixture();api.publishExplorerNoteDrag(f.app,{current:()=>true,cleanups:new Set()});assert.equal(f.detect({ctrlKey:true}),null);api.retireExplorerNoteDrag(f.app);assert.equal(f.detect({ctrlKey:true})?.source,'file-explorer');
});
test('a preview captured before selection starts is rechecked before it can allocate a preview owner',()=>{
 const f=fixture();f.previews.active=true;f.select();f.previews.show(f.hover);assert.equal(f.leafLookups,0);assert.equal(f.previews.popovers.size,0);assert.deepEqual(f.errors,[]);
});
test('a pending Files hover cannot be resurrected by Control while an owned drag is current',()=>{
 const f=fixture();f.previews.active=true;api.publishExplorerNoteDrag(f.app,{current:()=>true,cleanups:new Set()});f.previews.show(f.hover);assert.equal(f.leafLookups,0);assert.deepEqual(f.errors,[]);
});
test('a real document pointer-down in Files dismisses retained previews before the selection click runs',async()=>{
 const f=fixture();const release=f.previews.activate();cleanups.push(release);f.previews.pending=f.hover;const popover={unload:async()=>{f.unloads++;f.previews.popovers.delete(popover)}};f.previews.popovers.add(popover);
 const event=new MousePort('pointerdown',{altKey:true,buttons:1});Object.defineProperty(event,'target',{value:f.file});f.doc.dispatchEvent(event);await Promise.resolve();assert.equal(f.previews.pending,null);assert.equal(f.unloads,1);assert.equal(f.previews.popovers.size,0);
});
test('pointer-down outside Files retains an unrelated hover owner',async()=>{
 const f=fixture();const release=f.previews.activate();cleanups.push(release);f.previews.pending=f.hover;const popover={unload:async()=>{f.unloads++;f.previews.popovers.delete(popover)}};f.previews.popovers.add(popover);
 const event=new MousePort('pointerdown',{buttons:1});Object.defineProperty(event,'target',{value:new ElementPort('div',{class:'reading-view'})});f.doc.dispatchEvent(event);await Promise.resolve();assert.equal(f.previews.pending,f.hover);assert.equal(f.unloads,0);
});
