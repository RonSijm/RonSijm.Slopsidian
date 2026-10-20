import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

let directory, Ribbon, ribbonState, changeRibbonState, RIBBON_CONFIGURATION;
const savedGlobals = Object.fromEntries(['document','Element','HTMLElement','__ribbonOriginal','__ribbonReports','__ribbonModals','__ribbonIcons'].map(key=>[key,globalThis[key]]));
before(async()=>{
  directory=await mkdtemp(resolve('.runtime/ribbon-tests-')); const outfile=join(directory,'feature.mjs');
  await build({entryPoints:['client/ribbon.ts'],outfile,bundle:true,platform:'node',format:'esm',logLevel:'silent',plugins:[{name:'ribbon-boundaries',setup(builder){
    builder.onResolve({filter:/^\.\/(?:dom|icons|menu|ui|settings|workspace-startup)$/},args=>({path:args.path,namespace:'ribbon-boundaries'}));
    builder.onLoad({filter:/.*/,namespace:'ribbon-boundaries'},args=>({contents:({
      './dom':`export const reportError=error=>globalThis.__ribbonReports.push(error);`,
      './icons':`export const icon=name=>{const node=document.createElement('svg');node.dataset.icon=name;return node;};export const getIcon=name=>globalThis.__ribbonIcons.get(name)??null;export const addIcon=(name,value)=>globalThis.__ribbonIcons.set(name,value);`,
      './workspace-startup':`export const readOriginalWorkspace=root=>globalThis.__ribbonOriginal(root);`,
      './settings':`export class SettingPage{constructor(){this.rootEl=document.createElement('div');this.containerEl=document.createElement('div');this.rootEl.append(this.containerEl);}hide(){this.rootEl.remove();}}`,
      './ui':`export class Modal{constructor(app){this.app=app;this.containerEl=document.createElement('div');this.modalEl=document.createElement('div');this.contentEl=document.createElement('div');this.modalEl.append(this.contentEl);this.containerEl.append(this.modalEl);this.isOpen=false;globalThis.__ribbonModals.push(this);}setTitle(title){this.modalEl.setAttribute('aria-label',title);}open(){this.isOpen=true;document.body.append(this.containerEl);this.onOpen();}close(){if(!this.isOpen)return;this.isOpen=false;this.onClose();this.containerEl.remove();}}`,
      './menu':`export class Menu{constructor(){this.entries=[];this.hideCallbacks=[];}onHide(callback){this.hideCallbacks.push(callback);}hide(){this.hideCallbacks.splice(0).forEach(callback=>callback());}addItem(callback){const item={};for(const key of ['Section','Title','Icon','Checked'])item['set'+key]=value=>{item[key.toLowerCase()]=value;return item;};item.onClick=value=>{item.callback=value;return item;};callback(item);this.entries.push(item);return this;}}`,
    })[args.path]}));
  }}]});
  ({Ribbon,ribbonState,changeRibbonState,RIBBON_CONFIGURATION}=await import(pathToFileURL(outfile)));
});
beforeEach(()=>{globalThis.Element=globalThis.HTMLElement=DomNode;globalThis.__ribbonReports=[];globalThis.__ribbonModals=[];globalThis.__ribbonIcons=new Map();});
after(async()=>{for(const[key,value]of Object.entries(savedGlobals)){if(value===undefined)delete globalThis[key];else globalThis[key]=value;}if(directory){assert.equal(dirname(directory),resolve('.runtime'));assert.match(directory.slice(dirname(directory).length+1),/^ribbon-tests-/);await rm(directory,{recursive:true});}});

// A DOM event/ownership boundary, without a browser or native drag loop. Capturing guards precede existing target callbacks.
class DomNode {
  constructor(doc,tag='div'){this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.attrs=new Map();this.listeners=new Map();this.style={};this.hidden=false;this.disabled=false;this.text='';this.dataset=new Proxy({}, {get:(_,key)=>this.attrs.get(dataKey(key)),set:(_,key,value)=>{this.attrs.set(dataKey(key),String(value));return true;}});this.classList={contains:name=>this.className.split(/\s+/).includes(name),add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');}};}
  get className(){return this.getAttribute('class')??'';}set className(value){this.setAttribute('class',value);}get id(){return this.getAttribute('id')??'';}set id(value){this.setAttribute('id',value);}get isConnected(){return this===this.ownerDocument||!!this.parentElement?.isConnected;}
  get textContent(){return this.text+this.children.map(child=>child.textContent).join('');}set textContent(value){this.replaceChildren();this.text=String(value);}
  getAttribute(key){return this.attrs.get(key)??null;}setAttribute(key,value){this.attrs.set(key,String(value));}removeAttribute(key){this.attrs.delete(key);}hasAttribute(key){return this.attrs.has(key);}
  append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;this.children.push(node);}}appendChild(node){this.append(node);return node;}replaceChildren(...nodes){this.children.slice().forEach(node=>node.remove());this.text='';this.append(...nodes);}remove(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;}}
  contains(node){return this===node||this.children.some(child=>child.contains(node));}
  matches(selector){return selector.split(',').some(part=>{const value=part.trim();if(value.startsWith('.'))return this.classList.contains(value.slice(1));if(value.startsWith('#'))return this.id===value.slice(1);const match=/^(\w+)?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/.exec(value);return !!match&&(!match[1]||this.tagName===match[1].toUpperCase())&&(!match[2]||this.hasAttribute(match[2])&&(match[3]===undefined||this.getAttribute(match[2])===match[3]));});}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)]);}querySelector(selector){return this.querySelectorAll(selector)[0]??null;}closest(selector){for(let node=this;node;node=node.parentElement)if(node.matches(selector))return node;return null;}
  addEventListener(type,callback,options){const rows=this.listeners.get(type)??[];rows.push({callback,capture:typeof options==='boolean'?options:!!options?.capture});this.listeners.set(type,rows);}removeEventListener(type,callback,options){const capture=typeof options==='boolean'?options:!!options?.capture;this.listeners.set(type,(this.listeners.get(type)??[]).filter(row=>row.callback!==callback||row.capture!==capture));}
  dispatchEvent(event){event.target=this;const parents=[];for(let node=this.parentElement;node;node=node.parentElement)parents.push(node);const invoke=(node,capture)=>{event.currentTarget=node;for(const row of [...(node.listeners.get(event.type)??[])]){if(row.capture===capture){row.callback(event);if(event.immediate)return;}}};for(const node of parents.slice().reverse()){invoke(node,true);if(event.stopped)return !event.defaultPrevented;}invoke(this,true);if(!event.immediate)invoke(this,false);if(event.bubbles!==false&&!event.stopped)for(const node of parents){invoke(node,false);if(event.stopped)break;}return !event.defaultPrevented;}
  click(){if(!this.disabled)this.dispatchEvent(event('click'));}focus(){this.ownerDocument.activeElement=this;}getBoundingClientRect(){return this.bounds??{left:0,top:0,bottom:30,width:30,height:30};}setPointerCapture(pointer){this.pointer=pointer;}hasPointerCapture(pointer){return this.pointer===pointer;}releasePointerCapture(){this.pointer=null;}
}
const dataKey=key=>'data-'+String(key).replace(/[A-Z]/g,character=>'-'+character.toLowerCase());
function event(type,values={}){return{type,bubbles:true,button:0,pointerId:1,clientX:0,clientY:0,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},stopImmediatePropagation(){this.immediate=true;this.stopped=true;},...values};}
const gate=()=>{let resolve;const promise=new Promise(done=>resolve=done);return{promise,resolve};};
const settle=()=>new Promise(done=>setImmediate(done));
const documentValue=(data={},version='1',root='A')=>({root,id:RIBBON_CONFIGURATION,data:structuredClone(data),version});
function fixture({data={},version='1',original={},originalVersion='original-1'}={}){
  const doc=new DomNode(null,'document');doc.ownerDocument=doc;doc.createElement=tag=>new DomNode(doc,tag);doc.body=doc.createElement('body');doc.append(doc.body);doc.activeElement=doc.body;doc.getElementById=id=>doc.querySelector('#'+id);doc.elementFromPoint=()=>doc.hit??null;globalThis.document=doc;
  const ribbon=doc.createElement('aside'),core=doc.createElement('div'),plugins=doc.createElement('div'),left=doc.createElement('button');left.id='left-sidebar-toggle';ribbon.append(core,plugins);doc.body.append(ribbon,left);
  let stored=documentValue(data,version),originalDocument={root:'A',id:'workspace',data:structuredClone(original),version:originalVersion},sequence=2;
  const writes=[],reads=[],leave=[],allWatchers=[],watchers=new Set(),gates={beforeRead:null,beforeWrite:null,afterWrite:null,beforeOriginal:null};
  const app={vault:{rootPath:'A'},changingVault:false,core:{busy:false},registerLeaveGuard(callback){leave.push(callback);return()=>{};}};
  const emit=accepted=>{for(const watcher of watchers)watcher.callback(structuredClone(accepted));};
  app.configuration={async read(id){assert.equal(id,RIBBON_CONFIGURATION);reads.push(id);if(gates.beforeRead){const hold=gates.beforeRead;gates.beforeRead=null;await hold.promise;}return structuredClone(stored);},async write(previous,data){if(gates.beforeWrite){const hold=gates.beforeWrite;gates.beforeWrite=null;await hold.promise;}assert.equal(previous.root,app.vault.rootPath,'Native root guard');if(previous.version!==stored.version)throw Error('Version conflict');stored={...previous,data:structuredClone(data),version:String(sequence++)};writes.push(structuredClone(stored));emit(stored);if(gates.afterWrite){const hold=gates.afterWrite;gates.afterWrite=null;await hold.promise;}return structuredClone(stored);},watch(id,callback,error){assert.equal(id,RIBBON_CONFIGURATION);const watcher={callback,error};watchers.add(watcher);allWatchers.push(watcher);return()=>watchers.delete(watcher);}};
  globalThis.__ribbonOriginal=async root=>{assert.equal(root,app.vault.rootPath);if(gates.beforeOriginal){const hold=gates.beforeOriginal;gates.beforeOriginal=null;await hold.promise;}return structuredClone(originalDocument);};
  const controller=new Ribbon(app);controller.install(ribbon);
  const registered=new Map(),calls=[];
  function add(owner,title=owner,{parent=core,button=doc.createElement('button'),callback=()=>calls.push(owner)}={}){button.addEventListener('click',callback);parent.append(button);const dispose=controller.register(owner,title,'icon-'+owner,button);const row={id:owner+':'+title,button,dispose};registered.set(owner,row);return row;}
  function external(data){stored=documentValue(data,String(sequence++),app.vault.rootPath);emit(stored);return stored;}
  return{app,doc,ribbon,core,plugins,left,controller,writes,reads,leave,watchers,allWatchers,gates,add,calls,registered,external,get stored(){return stored;},set stored(value){stored=value;},get original(){return originalDocument;},set original(value){originalDocument=value;}};
}

test('original hiddenItems insertion order and opaque metadata are immutable inputs',()=>{
  const saved={hiddenItems:{'missing:Tool':true,'b:B':false,'a:A':true},opaque:{keep:[1]}},copy=structuredClone(saved);
  const next=changeRibbonState(saved,['a:A','b:B','c:C'],{id:'a:A',hidden:false});
  assert.deepEqual(Object.keys(next.hiddenItems),['missing:Tool','b:B','a:A','c:C']);assert.equal(next.hiddenItems['missing:Tool'],true);assert.equal(next.hiddenItems['a:A'],false);assert.deepEqual(next.opaque,{keep:[1]});assert.deepEqual(saved,copy);
});
test('moving a registered action preserves unavailable placeholders and invalid opaque values',()=>{
  const saved={hiddenItems:{'a:A':false,'missing:Tool':true,'b:B':'opaque','c:C':false},extension:7};
  const next=changeRibbonState(saved,['a:A','b:B','c:C'],{id:'c:C',before:'a:A'});assert.deepEqual(Object.keys(next.hiddenItems),['c:C','a:A','missing:Tool','b:B']);assert.equal(next.hiddenItems['b:B'],'opaque');assert.equal(next.extension,7);
  assert.deepEqual(Object.keys(changeRibbonState(next,['a:A','b:B','c:C'],{id:'c:C',before:null}).hiddenItems),['a:A','missing:Tool','b:B','c:C']);
});
test('malformed containers and unregistered reorder targets are refused without replacing saved bytes',()=>{
  for(const value of [null,[],false,{hiddenItems:[]},{hiddenItems:'bad'}]){assert.equal(ribbonState(value).valid,false);assert.throws(()=>changeRibbonState(value,['a:A'],{id:'a:A',hidden:true}),/invalid/);}
  assert.throws(()=>changeRibbonState({},['a:A'],{id:'missing',hidden:true}),/no longer/);assert.throws(()=>changeRibbonState({},['a:A'],{id:'a:A',before:'missing'}),/no longer/);
});
test('prototype-shaped saved keys remain inert own properties through visibility and order changes',()=>{
  const state=JSON.parse('{"hiddenItems":{"__proto__":{"keep":true},"constructor":"opaque","p:Run":true}}');
  const next=changeRibbonState(state,['p:Run'],{id:'p:Run',hidden:false});assert.ok(Object.hasOwn(next.hiddenItems,'__proto__'));assert.deepEqual(next.hiddenItems.__proto__,{keep:true});assert.equal({}.keep,undefined);assert.equal(next.hiddenItems.constructor,'opaque');
});
test('the original legacy icon is registered through the public catalog without replacing an existing plugin override',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const button=f.doc.createElement('button');f.core.append(button);f.controller.register('zk-prefixer','Create new unique note','sheets-in-box',button);
  const legacy=globalThis.__ribbonIcons.get('sheets-in-box');assert.match(legacy,/viewBox="0 0 24 24"/);assert.match(legacy,/M19 16V22/);globalThis.__ribbonIcons.set('sheets-in-box','community override');f.controller.register('another','Existing icon','sheets-in-box',f.doc.createElement('button'));assert.equal(globalThis.__ribbonIcons.get('sheets-in-box'),'community override');
});
test('read-only original seed retains hidden/unavailable state and creates no native document on restore or registration',async()=>{
  const f=fixture({version:null,original:{'left-ribbon':{hiddenItems:{'b:B':true,'unknown:Action':true,'a:A':false},opaque:{keep:1}}}});await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),b=f.add('b','B');
  assert.deepEqual(f.controller.currentItems().map(item=>[item.id,item.hidden]),[['b:B',true],['a:A',false]]);assert.equal(b.button.hidden,true);assert.equal(a.button.hidden,false);assert.equal(f.writes.length,0);assert.equal(f.original.data['left-ribbon'].opaque.keep,1);
  await f.controller.toggle(b.id);assert.equal(f.writes.length,1);assert.equal(f.stored.data['left-ribbon'].hiddenItems['unknown:Action'],true);assert.deepEqual(f.stored.data['left-ribbon'].opaque,{keep:1});assert.equal(f.original.data['left-ribbon'].hiddenItems['b:B'],true);
});
test('native document ownership takes precedence, preserving metadata and avoiding an original workspace write',async()=>{
  const f=fixture({data:{'left-ribbon':{hiddenItems:{'a:A':true},nativeExtra:[1]},other:{keep:true}},original:{'left-ribbon':{hiddenItems:{'a:A':false}}}});await f.controller.restore({deferRegistration:true});const a=f.add('a','A');await f.controller.toggle(a.id);
  assert.deepEqual(f.stored.data,{other:{keep:true},'left-ribbon':{hiddenItems:{'a:A':false},nativeExtra:[1]}});assert.equal(f.original.data['left-ribbon'].hiddenItems['a:A'],false);
});
test('load sorts known missing IDs first, then saved IDs, and new runtime registrations append visible',async()=>{
  const f=fixture({data:{'left-ribbon':{hiddenItems:{'b:B':true,'a:A':false,'late:Late':true},opaque:'keep'}}});const a=f.add('a','A'),missing=f.add('missing','Missing'),b=f.add('b','B');await f.controller.restore();
  assert.deepEqual(f.controller.items.map(item=>[item.id,item.hidden]),[[missing.id,false],[b.id,true],[a.id,false]]);const late=f.add('late','Late');assert.deepEqual(f.controller.items.map(item=>[item.id,item.hidden]),[[missing.id,false],[b.id,true],[a.id,false],[late.id,false]]);
  b.dispose();const back=f.add('b','B');assert.equal(back.button.hidden,true);assert.deepEqual(f.controller.items.map(item=>item.id),[missing.id,b.id,a.id,late.id]);await f.controller.toggle(a.id);assert.deepEqual(Object.keys(f.stored.data['left-ribbon'].hiddenItems).filter(id=>id!=='dormant:Missing'),[missing.id,b.id,a.id,late.id]);assert.equal(f.stored.data['left-ribbon'].opaque,'keep');
});
test('initial registration finalization includes enabled plugins, then keeps dormant unknown state inactive for later runtime registration',async()=>{
  const f=fixture({data:{'left-ribbon':{hiddenItems:{'plugin:Run':true,'core:Core':false,'runtime:Runtime':true,'unknown:Absent':{opaque:true}}}}});const core=f.add('core','Core');await f.controller.restore({deferRegistration:true});const plugin=f.add('plugin','Run',{parent:f.plugins});f.controller.finishInitialRegistration();const runtime=f.add('runtime','Runtime',{parent:f.plugins});
  assert.deepEqual(f.controller.items.map(item=>[item.id,item.hidden]),[[plugin.id,true],[core.id,false],[runtime.id,false]]);await f.controller.toggle(core.id);assert.deepEqual(f.stored.data['left-ribbon'].hiddenItems['unknown:Absent'],{opaque:true});assert.equal(f.stored.data['left-ribbon'].hiddenItems[runtime.id],false);
});
test('an empty completed registry does not turn an unknown saved placeholder into an active hidden item',async()=>{
  const f=fixture({data:{'left-ribbon':{hiddenItems:{'late:Late':true,'absent:Tool':true}}}});await f.controller.restore();assert.deepEqual(f.controller.items,[]);const late=f.add('late','Late');assert.equal(late.button.hidden,false);await f.controller.toggle(late.id);assert.equal(late.button.hidden,true);assert.equal(f.stored.data['left-ribbon'].hiddenItems['absent:Tool'],true);
});
test('a first user save refuses an original seed changed since review, including previously absent originals',async()=>{
  for(const originalVersion of [null,'original-1']){const f=fixture({version:null,originalVersion});await f.controller.restore({deferRegistration:true});const a=f.add('a','A');f.original={...f.original,version:'changed',data:{'left-ribbon':{hiddenItems:{[a.id]:true}}}};await assert.rejects(f.controller.toggle(a.id),/original ribbon changed/);assert.equal(f.writes.length,0);}
});
test('existing core and plugin control/callback identities survive hide/show/reorder without reparenting',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),b=f.add('b','B',{parent:f.plugins}),parents=[a.button.parentElement,b.button.parentElement];
  a.button.click();assert.deepEqual(f.calls,['a']);await f.controller.setHidden(a.id,true);a.button.click();assert.deepEqual(f.calls,['a']);await f.controller.setHidden(a.id,false);await f.controller.reorder(b.id,a.id);a.button.click();b.button.click();
  assert.deepEqual(f.calls,['a','a','b']);assert.deepEqual([a.button.parentElement,b.button.parentElement],parents);assert.equal(f.controller.items.find(item=>item.id===a.id).buttonEl,a.button);assert.deepEqual(f.controller.items.map(item=>item.id),[b.id,a.id]);
});
test('unload/reload retains placeholders and hidden order, while a retained old control cannot invoke its callback',async()=>{
  const f=fixture({data:{'left-ribbon':{hiddenItems:{'b:B':false,'a:A':true}}}});await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),b=f.add('b','B');a.dispose();a.button.hidden=false;a.button.click();assert.deepEqual(f.calls,[]);assert.deepEqual(f.controller.items.map(item=>item.id),[b.id]);
  const replacement=f.add('a','A');assert.equal(replacement.button.hidden,true);assert.deepEqual(f.controller.items.map(item=>item.id),[b.id,replacement.id]);await f.controller.toggle(replacement.id);replacement.button.click();assert.deepEqual(f.calls,['a']);a.button.click();assert.deepEqual(f.calls,['a']);
});
test('duplicate identity replaces one owner safely and its old disposer cannot unregister the replacement',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const old=f.add('a','A'),next=f.add('a','A');old.dispose();old.button.hidden=false;old.button.click();next.button.click();assert.equal(f.controller.items.length,1);assert.equal(f.controller.items[0].buttonEl,next.button);assert.deepEqual(f.calls,['a']);assert.equal(f.writes.length,0);
});
test('a Blazor-owned static control can be reused on core reload without moving or disabling its original handler',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const button=f.doc.createElement('button');f.ribbon.append(button);let calls=0;button.addEventListener('click',()=>calls++);
  const stop=f.controller.register('switcher','Open quick switcher','lucide-file-search',button);button.click();stop();button.click();const stop2=f.controller.register('switcher','Open quick switcher','lucide-file-search',button);stop();button.click();assert.equal(calls,2);assert.equal(button.parentElement,f.ribbon);stop2();button.click();assert.equal(calls,2);
});
test('external changes repaint visibility and transfer focus off the hidden action without writing',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const a=f.add('a','A');a.button.focus();f.external({'left-ribbon':{hiddenItems:{[a.id]:true},opaque:[2]}});assert.equal(a.button.hidden,true);assert.equal(f.doc.activeElement,f.left);assert.equal(f.writes.length,0);
});
test('version conflict preserves the external state; a later explicit current-state request can recover',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),hold=gate();f.gates.beforeWrite=hold;const saving=f.controller.toggle(a.id);await settle();f.external({'left-ribbon':{hiddenItems:{[a.id]:true},external:7},other:true});hold.resolve();await assert.rejects(saving,/Version conflict/);assert.equal(f.writes.length,0);assert.equal(a.button.hidden,true);await f.controller.toggle(a.id);assert.equal(a.button.hidden,false);assert.equal(f.stored.data['left-ribbon'].external,7);assert.equal(f.stored.data.other,true);
});
test('serialized API changes read the current version and preserve concurrent unknown fields',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),b=f.add('b','B');await Promise.all([f.controller.toggle(a.id),f.controller.reorder(b.id,a.id),f.controller.toggle(a.id)]);assert.equal(f.writes.length,3);assert.deepEqual(f.controller.items.map(item=>[item.id,item.hidden]),[[b.id,false],[a.id,false]]);await f.controller.whenIdle();
});
test('invalid known visibility values survive unrelated controller actions until the user explicitly changes that item',async()=>{
  const f=fixture({data:{'left-ribbon':{hiddenItems:{'a:A':{opaque:'flag'},'b:B':false}}}});const a=f.add('a','A'),b=f.add('b','B');await f.controller.restore();assert.equal(a.button.hidden,false);await f.controller.toggle(b.id);assert.deepEqual(f.stored.data['left-ribbon'].hiddenItems[a.id],{opaque:'flag'});await f.controller.reorder(b.id,a.id);assert.deepEqual(f.stored.data['left-ribbon'].hiddenItems[a.id],{opaque:'flag'});await f.controller.setHidden(a.id,true);assert.equal(f.stored.data['left-ribbon'].hiddenItems[a.id],true);
});
test('stale menu callbacks refuse external versions, registry replacement and vault changes',async()=>{
  for(const retire of [f=>f.external({'left-ribbon':{hiddenItems:{'a:A':false},external:1}}),f=>f.add('a','A'),f=>{f.controller.clear();f.app.vault.rootPath='B';}]){const f=fixture();await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),entries=[],menu={onHide(){},hide(){},addItem(callback){const entry={};for(const name of ['Section','Title','Icon','Checked'])entry['set'+name]=value=>{entry[name]=value;return entry;};entry.onClick=value=>{entry.callback=value;return entry;};callback(entry);entries.push(entry);return this;}};f.controller.addMenuItems(menu);const entry=entries.find(entry=>entry.Title==='A');assert.equal(entry.Checked,true);retire(f);await entry.callback();assert.equal(f.writes.length,0);assert.ok(globalThis.__ribbonReports.length>0);assert.ok(a.button);}
});
test('a write already accepted by the old vault cannot repaint the new vault or execute a queued old action',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),watchers=[...f.allWatchers],hold=gate();f.gates.afterWrite=hold;const first=f.controller.toggle(a.id),second=f.controller.toggle(a.id);await settle();f.controller.clear();f.app.vault.rootPath='B';f.stored=documentValue({'left-ribbon':{hiddenItems:{'a:A':false}}},'B-1','B');await f.controller.restore({deferRegistration:true});const current=f.add('a','A');hold.resolve();await assert.rejects(first,/inactive vault/);await assert.rejects(second,/inactive vault/);for(const watcher of watchers)watcher.callback(documentValue({'left-ribbon':{hiddenItems:{'a:A':true}}},'old','A'));assert.equal(current.button.hidden,false);a.button.hidden=false;a.button.click();assert.deepEqual(f.calls,[]);assert.equal(f.writes.length,1);
});
test('ribbon pointer reorder stays in DOM, retains callbacks, and cancels safely on pointercancel',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),b=f.add('b','B');a.button.bounds={left:0,top:0,bottom:30,width:30,height:30};b.button.bounds={left:0,top:30,bottom:60,width:30,height:30};f.doc.hit=b.button;
  a.button.dispatchEvent(event('pointerdown',{clientY:10}));f.doc.dispatchEvent(event('pointermove',{clientY:55}));f.doc.dispatchEvent(event('pointerup',{clientY:55}));await f.controller.whenIdle();assert.deepEqual(f.controller.items.map(item=>item.id),[b.id,a.id]);assert.equal(a.button.parentElement,f.core);assert.deepEqual(f.calls,[]);
  const count=f.writes.length;b.button.dispatchEvent(event('pointerdown',{clientY:40}));f.doc.hit=a.button;f.doc.dispatchEvent(event('pointermove',{clientY:5}));f.doc.dispatchEvent(event('pointercancel',{clientY:5}));await f.controller.whenIdle();assert.equal(f.writes.length,count);assert.equal(b.button.classList.contains('is-dragging'),false);
});
test('keyboard reorder moves only visible registered actions and does not activate their callback',async()=>{
  const f=fixture({data:{'left-ribbon':{hiddenItems:{'a:A':false,'hidden:H':true,'b:B':false}}}});await f.controller.restore({deferRegistration:true});const a=f.add('a','A');f.add('hidden','H');const b=f.add('b','B');b.button.dispatchEvent(event('keydown',{key:'ArrowUp',altKey:true}));await f.controller.whenIdle();assert.deepEqual(f.controller.items.map(item=>item.id),[b.id,a.id,'hidden:H']);assert.deepEqual(f.calls,[]);
});
test('management exposes original visible and additional action lists, bounded keyboard moves and restoring hidden actions',async()=>{
  const f=fixture({data:{'left-ribbon':{hiddenItems:{'a:A':false,'b:B':true,'c:C':false}}}});await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),b=f.add('b','B');f.add('c','C');f.controller.manage();const modal=globalThis.__ribbonModals.at(-1);assert.match(modal.contentEl.textContent,/Visible ribbon items.*Additional ribbon items/);
  const rows=modal.contentEl.querySelectorAll('[data-ribbon-id]');assert.deepEqual(rows.map(row=>row.dataset.ribbonId),[a.id,'c:C',b.id]);rows[0].querySelector('[data-ribbon-control="down"]').click();await f.controller.whenIdle();await settle();assert.deepEqual(f.controller.items.filter(item=>!item.hidden).map(item=>item.id),['c:C',a.id]);
  modal.contentEl.querySelectorAll('[data-ribbon-id]').find(row=>row.dataset.ribbonId===b.id).querySelector('[data-ribbon-control="visibility"]').click();await f.controller.whenIdle();await settle();assert.equal(b.button.hidden,false);assert.equal(f.writes.length,2);f.controller.close();assert.equal(modal.containerEl.isConnected,false);
});
test('Appearance Ribbon page mounts without a modal and invalidates detached action controls',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const a=f.add('a','A'),definition=f.controller.getSettingDefinitions()[0],page=definition.page();f.doc.body.append(page.rootEl);page.display();const action=page.containerEl.querySelector('[data-ribbon-control="visibility"]');assert.equal(globalThis.__ribbonModals.at(-1).isOpen,false);page.hide();action.click();await settle();assert.equal(f.writes.length,0);assert.equal(a.button.hidden,false);
});
test('a focused management control refuses an externally changed version and does not overwrite it',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});const a=f.add('a','A');f.controller.open();const modal=globalThis.__ribbonModals.at(-1),action=modal.contentEl.querySelector('[data-ribbon-control="visibility"]');action.focus();f.external({'left-ribbon':{hiddenItems:{[a.id]:true},external:8}});action.click();await f.controller.whenIdle();await settle();assert.equal(f.writes.length,0);assert.equal(f.stored.data['left-ribbon'].external,8);assert.equal(a.button.hidden,true);assert.ok(globalThis.__ribbonReports.some(error=>/changed/.test(error.message)));
});
test('leave guard drains a save, retires management controls and clears vault subscriptions',async()=>{
  const f=fixture();await f.controller.restore({deferRegistration:true});f.add('a','A');f.controller.open();const modal=globalThis.__ribbonModals.at(-1),action=modal.contentEl.querySelector('[data-ribbon-control="visibility"]'),hold=gate();f.gates.beforeWrite=hold;action.click();await settle();const leaving=f.leave[0]();assert.equal(modal.isOpen,false);hold.resolve();await leaving;assert.equal(f.writes.length,1);action.click();await settle();assert.equal(f.writes.length,1);f.controller.clear();assert.equal(f.watchers.size,0);
});
test('superseded same-vault restores cannot install a second watcher or publish older state',async()=>{
  const f=fixture(),hold=gate();f.add('a','A');f.gates.beforeRead=hold;const old=f.controller.restore();await settle();await f.controller.restore();hold.resolve();await assert.rejects(old,/superseded/);assert.equal(f.watchers.size,1);f.controller.clear();assert.equal(f.watchers.size,0);
});
test('vault/core transitions refuse API writes without terminating the initial registration phase',async()=>{
  for(const block of ['vault','core']){const f=fixture({data:{'left-ribbon':{hiddenItems:{'a:A':false,'plugin:Run':true}}}});const a=f.add('a','A');await f.controller.restore({deferRegistration:true});if(block==='vault')f.app.changingVault=true;else f.app.core.busy=true;await assert.rejects(f.controller.toggle(a.id),/ready vault/);f.app.changingVault=false;f.app.core.busy=false;const plugin=f.add('plugin','Run');assert.equal(plugin.button.hidden,true);assert.equal(f.writes.length,0);}
});
