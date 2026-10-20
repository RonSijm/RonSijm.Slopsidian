import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { build } from "esbuild";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

let directory, InterfaceSettings, interfacePreference;
const globals={document:globalThis.document,Element:globalThis.Element,HTMLElement:globalThis.HTMLElement};
before(async()=>{
  directory=await mkdtemp(resolve('.runtime/interface-settings-tests-'));const outfile=join(directory,'feature.mjs');
  const ui=`class Toggle {
    constructor(container){this.toggleEl=container.ownerDocument.createElement('button');this.toggleEl.type='button';this.toggleEl.className='checkbox-container';this.toggleEl.setAttribute('role','switch');container.append(this.toggleEl);this.toggleEl.addEventListener('click',()=>{this.setValue(!this.getValue());Promise.resolve(this.callback?.(this.getValue())).catch(e=>globalThis.__interfaceReports.push(e))})}
    getValue(){return this.toggleEl.getAttribute('aria-checked')==='true'}setValue(value){this.toggleEl.setAttribute('aria-checked',String(value));return this}onChange(callback){this.callback=callback;return this}
  }
  export class Setting {
    constructor(container){const d=container.ownerDocument;this.settingEl=d.createElement('div');this.settingEl.className='setting-item';this.infoEl=d.createElement('div');this.nameEl=d.createElement('div');this.descEl=d.createElement('div');this.controlEl=d.createElement('div');this.infoEl.append(this.nameEl,this.descEl);this.settingEl.append(this.infoEl,this.controlEl);container.append(this.settingEl)}
    setName(value){this.nameEl.textContent=value;return this}setVisibility(value){this.settingEl.hidden=!value;return this}setDisabled(value){for(const e of this.controlEl.querySelectorAll('button'))e.disabled=value;return this}addToggle(callback){callback(new Toggle(this.controlEl));return this}
  }export class SearchComponent{}export class SecretComponent{}export class ExtraButtonComponent{}`;
  await build({entryPoints:['client/interface-settings.ts'],outfile,bundle:true,platform:'node',format:'esm',logLevel:'silent',plugins:[{name:'interface-ui-boundaries',setup(builder){
    builder.onResolve({filter:/^\.\/(?:ui|dom|workspace|vault)$/},args=>({path:args.path,namespace:'interface-ui-boundaries'}));
    builder.onLoad({filter:/.*/,namespace:'interface-ui-boundaries'},args=>({contents:args.path==='./ui'?ui:args.path==='./workspace'?'export class MarkdownView{}':args.path==='./vault'?'export class TFile{}export class TFolder{}':'export const reportError=e=>globalThis.__interfaceReports.push(e);'}));
  }}]});({InterfaceSettings,interfacePreference}=await import(pathToFileURL(outfile)));
});
beforeEach(()=>{globalThis.__interfaceReports=[];globalThis.Element=globalThis.HTMLElement=Node;});
after(async()=>{Object.assign(globalThis,globals);if(directory){assert.equal(dirname(directory),resolve('.runtime'));assert.match(directory.slice(dirname(directory).length+1),/^interface-settings-tests-/);await rm(directory,{recursive:true});}});

// Event/document ownership model only. Actual CSS, native Settings windows and trusted input are smoke checks.
class Node extends EventTarget {
  constructor(doc,tag){super();this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.attrs=new Map();this.ownText='';this.hidden=false;this.disabled=false;this.dataset=new Proxy({}, {get:(_,key)=>this.attrs.get(data(key)),set:(_,key,value)=>{this.attrs.set(data(key),String(value));return true;}});this.classList={contains:value=>this.className.split(/\s+/).includes(value),add:(...values)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...values])].join(' ');},remove:(...values)=>{this.className=this.className.split(/\s+/).filter(v=>!values.includes(v)).join(' ');},toggle:(value,force)=>{const next=force??!this.classList.contains(value);this.classList[next?'add':'remove'](value);return next;}};}
  get id(){return this.getAttribute('id')??'';}set id(value){this.setAttribute('id',value);}get className(){return this.getAttribute('class')??'';}set className(value){this.setAttribute('class',value);}
  get isConnected(){return this===this.ownerDocument.body||!!this.parentElement?.isConnected;}get textContent(){return this.ownText+this.children.map(c=>c.textContent).join('');}set textContent(value){this.replaceChildren();this.ownText=String(value);}
  getAttribute(key){return this.attrs.get(key)??null;}setAttribute(key,value){this.attrs.set(key,String(value));}hasAttribute(key){return this.attrs.has(key);}removeAttribute(key){this.attrs.delete(key);}
  adopt(doc){this.ownerDocument=doc;this.children.forEach(c=>c.adopt(doc));}append(...nodes){for(let node of nodes){if(typeof node==='string'){const text=this.ownerDocument.createElement('#text');text.ownText=node;node=text;}node.remove();node.parentElement=this;node.adopt(this.ownerDocument);this.children.push(node);}}appendChild(node){this.append(node);return node;}replaceChildren(...nodes){for(const child of [...this.children])child.remove();this.ownText='';this.append(...nodes);}remove(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(c=>c!==this);this.parentElement=null;}}
  contains(node){return node===this||this.children.some(c=>c.contains(node));}matches(selector){return selector.split(',').some(part=>{const s=part.trim();if(s.startsWith('#'))return this.id===s.slice(1);if(s.startsWith('.'))return this.classList.contains(s.slice(1));const match=/^(\w+)?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/.exec(s);return !!match&&(!match[1]||this.tagName===match[1].toUpperCase())&&(!match[2]||this.hasAttribute(match[2])&&(match[3]===undefined||this.getAttribute(match[2])===match[3]));});}querySelectorAll(selector){return this.children.flatMap(c=>[...(c.matches(selector)?[c]:[]),...c.querySelectorAll(selector)]);}querySelector(selector){return this.querySelectorAll(selector)[0]??null;}closest(selector){for(let n=this;n;n=n.parentElement)if(n.matches(selector))return n;return null;}
  focus(){this.ownerDocument.activeElement=this;}checkVisibility(){return this.isConnected&&!this.hidden;}scrollIntoView(){}click(){if(!this.disabled)this.dispatchEvent(new Event('click'));}
}
const data=key=>'data-'+String(key).replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
const gate=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const doc=(id,data={},version='1',root='A')=>({id,root,data:structuredClone(data),version});
function fixture({appData={},appearance={},existing=true,versions=existing?['1','1']:[null,null]}={}){
  const document={createElement(tag){return new Node(this,tag);},getElementById(id){return this.body.querySelector('#'+id);}};document.body=document.createElement('body');document.activeElement=document.body;globalThis.document=document;
  const target=document.createElement('section'),ribbon=document.createElement('aside'),toggle=document.createElement('button');ribbon.className='workspace-ribbon';toggle.id='left-sidebar-toggle';document.body.append(target,ribbon,toggle);
  const files=new Map([['app',doc('app',appData,versions[0])],['appearance',doc('appearance',appearance,versions[1])]]),listeners=new Map(),allListeners=[],writes=[],reads=[],events=[],leave=[],gates={read:null,beforeWrite:null,afterWrite:null};let version=2,exists=existing;
  const app={changingVault:false,vault:{rootPath:'A',configDir:'.obsidian',adapter:{exists:async()=>exists}},registerLeaveGuard(callback){leave.push(callback);},workspace:{leaves:()=>[],refreshChrome(){events.push('resize');},trigger(name){events.push(name);},on(){}}};
  const emit=accepted=>{for(const callback of [...(listeners.get(accepted.id)??[])])callback(structuredClone(accepted));};
  app.configuration={async read(id){reads.push(id);if(gates.read){const hold=gates.read;gates.read=null;await hold.promise;}return structuredClone(files.get(id));},async write(previous,next){if(gates.beforeWrite){const hold=gates.beforeWrite;gates.beforeWrite=null;await hold.promise;}assert.equal(previous.root,app.vault.rootPath,'Configuration epoch');const current=files.get(previous.id);if(current.version!==previous.version)throw Error('Version conflict');const saved={...previous,data:structuredClone(next),version:String(version++)};files.set(previous.id,saved);writes.push(structuredClone(saved));exists=true;emit(saved);if(gates.afterWrite){const hold=gates.afterWrite;gates.afterWrite=null;await hold.promise;}return structuredClone(saved);},watch(id,callback,onError){let set=listeners.get(id);if(!set){set=new Set();listeners.set(id,set);}set.add(callback);allListeners.push({id,callback,onError});return()=>set.delete(callback);}};
  const settings=new InterfaceSettings(app);
  const external=(id,next)=>{const accepted={...files.get(id),data:structuredClone(next),version:String(version++)};files.set(id,accepted);emit(accepted);return accepted;};
  return{app,settings,document,target,ribbon,toggle,files,writes,reads,events,gates,listeners,allListeners,leave,external};
}

test('interface defaults preserve old configuration folders and original app-over-appearance precedence without mutating either document',()=>{
  const documents={app:doc('app'),appearance:doc('appearance')},before=structuredClone(documents);
  assert.deepEqual(interfacePreference('showRibbon',documents,false),{id:'appearance',value:false,valid:true});assert.equal(interfacePreference('showRibbon',documents,true).value,true);
  documents.appearance.data.showRibbon=false;documents.app.data.showRibbon=true;assert.deepEqual(interfacePreference('showRibbon',documents,false),{id:'app',value:true,valid:true});documents.app.data.showRibbon='false';assert.deepEqual(interfacePreference('showRibbon',documents,true),{id:'app',value:true,valid:false});
  assert.deepEqual(interfacePreference('showInlineTitle',before,false),{id:'app',value:true,valid:true});assert.deepEqual(before,{app:doc('app'),appearance:doc('appearance')});
});
test('a fresh vault persists the hidden-ribbon default once and keeps it when the configuration folder exists on the next restore',async()=>{
  const f=fixture({existing:false});await f.settings.restore();assert.equal(f.settings.ribbonVisible,false);assert.equal(f.document.body.classList.contains('show-ribbon'),false);assert.deepEqual(f.writes.map(w=>[w.id,w.data]),[['appearance',{showRibbon:false}]]);await f.settings.restore();assert.equal(f.settings.ribbonVisible,false);assert.equal(f.writes.length,1);assert.deepEqual([...f.listeners.values()].map(s=>s.size),[1,1]);f.settings.clear();assert.ok([...f.listeners.values()].every(s=>s.size===0));
});
test('existing vaults and explicit imported values retain their ribbon/header choices without startup preference writes',async()=>{
  for(const options of [{},{appearance:{showRibbon:false,showViewHeader:false}},{appData:{showRibbon:true},appearance:{showRibbon:false}}]){const f=fixture(options);await f.settings.restore();assert.equal(f.settings.ribbonVisible,!options.appearance||options.appData?.showRibbon===true);assert.equal(f.settings.getPreference('showViewHeader'),options.appearance?.showViewHeader!==false);assert.equal(f.writes.length,0);f.settings.clear();}
});
test('the awaited API commits only the current preference owner and preserves opaque fields and sequential changes',async()=>{
  const f=fixture({appData:{showRibbon:true,legacy:{keep:[1]}},appearance:{theme:'moonstone',other:{keep:true}}});await f.settings.restore();const hold=gate();f.gates.beforeWrite=hold;const first=f.settings.setRibbonVisible(false),second=f.settings.setRibbonVisible(true);await Promise.resolve();hold.resolve();await Promise.all([first,second]);assert.deepEqual(f.writes.map(w=>w.id),['app','app']);assert.deepEqual(f.files.get('app').data,{showRibbon:true,legacy:{keep:[1]}});assert.deepEqual(f.files.get('appearance').data,{theme:'moonstone',other:{keep:true}});assert.equal(f.settings.ribbonVisible,true);
});
test('external changes repaint the shell, and hiding a focused ribbon action restores focus to the independent sidebar control',async()=>{
  const f=fixture();await f.settings.restore();const button=f.document.createElement('button');f.ribbon.append(button);button.focus();f.external('appearance',{showRibbon:false,showViewHeader:false});assert.equal(f.settings.ribbonVisible,false);assert.equal(f.document.body.classList.contains('show-view-header'),false);assert.equal(f.document.activeElement,f.toggle);assert.equal(f.writes.length,0);
});
test('a failed versioned write preserves the accepted shell and a later explicit API request can recover',async()=>{
  const f=fixture();await f.settings.restore();const hold=gate();f.gates.beforeWrite=hold;const saving=f.settings.setRibbonVisible(false);await new Promise(resolve=>setImmediate(resolve));f.external('appearance',{showRibbon:true,external:42});hold.resolve();await assert.rejects(saving,/Version conflict/);assert.equal(f.settings.ribbonVisible,true);assert.equal(f.writes.length,0);await f.settings.setRibbonVisible(false);assert.equal(f.settings.ribbonVisible,false);assert.deepEqual(f.files.get('appearance').data,{showRibbon:false,external:42});await f.settings.whenIdle();
});
test('retired watchers and late writes cannot paint a replacement vault or run a queued old-vault command',async()=>{
  const f=fixture();await f.settings.restore();const callbacks=[...f.allListeners],hold=gate();f.gates.afterWrite=hold;const first=f.settings.setRibbonVisible(false),second=f.settings.setRibbonVisible(true);await new Promise(resolve=>setImmediate(resolve));f.settings.clear();f.app.vault.rootPath='B';f.files.set('app',doc('app',{},'B-app','B'));f.files.set('appearance',doc('appearance',{showRibbon:true},'B-appearance','B'));await f.settings.restore();hold.resolve();await assert.rejects(first,/inactive vault/);await assert.rejects(second,/inactive vault/);for(const watcher of callbacks)watcher.callback(doc(watcher.id,{showRibbon:false},'old','A'));assert.equal(f.settings.ribbonVisible,true);assert.equal(f.document.body.classList.contains('show-ribbon'),true);assert.equal(f.writes.length,1);assert.equal(f.writes[0].root,'A');
});
test('the real Settings lifecycle serializes controls in one owned page and preserves the other preference document',async()=>{
  const f=fixture({appearance:{theme:'moonstone',opaque:{keep:1}},appData:{opaque:[2]}});await f.settings.restore();await f.settings.open(f.target);assert.equal(f.target.querySelectorAll('[data-setting-key]').length,3);const first=f.settings.setControlValue('showRibbon',false),second=f.settings.setControlValue('showViewHeader',false);await Promise.all([first,second]);await f.settings.setControlValue('showInlineTitle',false);assert.deepEqual(f.files.get('appearance').data,{theme:'moonstone',opaque:{keep:1},showRibbon:false,showViewHeader:false});assert.deepEqual(f.files.get('app').data,{opaque:[2],showInlineTitle:false});await f.settings.closeSettings();await assert.rejects(f.settings.setControlValue('showRibbon',true),/inactive page/);assert.equal(f.settings.containerEl.isConnected,false);
});
test('focused stale controls refuse an external version while current shell changes remain visible',async()=>{
  const f=fixture();await f.settings.restore();await f.settings.open(f.target);f.settings.containerEl.querySelector('button').focus();f.external('appearance',{showRibbon:false,external:'keep'});assert.equal(f.settings.ribbonVisible,false);await assert.rejects(f.settings.setControlValue('showRibbon',true),/Version conflict/);assert.equal(f.writes.length,0);await f.settings.closeSettings();await f.settings.open(f.target);await f.settings.setControlValue('showRibbon',true);assert.deepEqual(f.files.get('appearance').data,{showRibbon:true,external:'keep'});
});
test('closed or superseded asynchronous Settings opens cannot publish controls after their owner closes',async()=>{
  const f=fixture(),hold=gate();f.gates.read=hold;const opening=f.settings.open(f.target);await new Promise(resolve=>setImmediate(resolve));await f.settings.closeSettings();hold.resolve();await opening;assert.equal(f.settings.containerEl.isConnected,false);assert.equal(f.target.children.length,0);
});
test('invalid API/control values reject before writes, and invalid saved values remain literal until a valid choice',async()=>{
  const f=fixture({appearance:{showRibbon:'no',showViewHeader:0,opaque:true}});await f.settings.restore();assert.equal(f.settings.ribbonVisible,true);assert.match(f.settings.getSettingDefinitions()[0].desc,/invalid/);for(const value of [null,undefined,'false',0,{}])await assert.rejects(f.settings.setRibbonVisible(value),/Boolean/);await f.settings.open(f.target);await assert.rejects(f.settings.setControlValue('unknown',true),/Boolean/);assert.equal(f.writes.length,0);assert.equal(f.files.get('appearance').data.showRibbon,'no');await f.settings.setControlValue('showRibbon',false);assert.deepEqual(f.files.get('appearance').data,{showRibbon:false,showViewHeader:0,opaque:true});
});
test('watch failures report once per document and message, retain accepted preferences and recover without stale-vault notifications',async()=>{
  const f=fixture({appearance:{showRibbon:false}});await f.settings.restore();
  const watchers=Object.fromEntries(f.allListeners.map(w=>[w.id,w]));
  for(let i=0;i<4;i++)watchers.appearance.onError(Error('Invalid appearance JSON'));
  assert.equal(globalThis.__interfaceReports.length,1);assert.equal(f.settings.ribbonVisible,false);assert.match(f.settings.getSettingDefinitions()[0].desc,/Invalid appearance JSON/);assert.equal(f.writes.length,0);
  watchers.app.onError(Error('Invalid app JSON'));assert.equal(globalThis.__interfaceReports.length,2);
  f.external('appearance',{showRibbon:true,opaque:'keep'});assert.equal(f.settings.ribbonVisible,true);assert.doesNotMatch(f.settings.getSettingDefinitions()[0].desc,/Invalid appearance JSON/);assert.match(f.settings.getSettingDefinitions()[0].desc,/Invalid app JSON/);
  f.external('app',{});assert.doesNotMatch(f.settings.getSettingDefinitions()[0].desc,/Invalid .* JSON/);
  watchers.appearance.onError(Error('Invalid appearance JSON'));assert.equal(globalThis.__interfaceReports.length,3);
  f.app.changingVault=true;watchers.app.onError(Error('Transition failure'));watchers.appearance.callback(doc('appearance',{showRibbon:false},'late'));assert.equal(globalThis.__interfaceReports.length,3);assert.equal(f.settings.ribbonVisible,true);
  f.settings.clear();f.app.vault.rootPath='B';watchers.appearance.onError(Error('Retired failure'));assert.equal(globalThis.__interfaceReports.length,3);
});
