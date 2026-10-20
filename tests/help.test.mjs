import assert from 'node:assert/strict';
import {before,after,beforeEach,test} from 'node:test';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';

let directory,HelpController,HELP_RESOURCES,HELP_DOCUMENTATION,helpDestination;
const previous={document:globalThis.document,window:globalThis.window};
before(async()=>{
  directory=await mkdtemp(resolve('.runtime/help-tests-'));const outfile=join(directory,'help.mjs');
  const ui=`export class Modal {
    constructor(app){this.app=app;this.modalEl=document.createElement('div');this.contentEl=document.createElement('div');this.modalEl.append(this.contentEl);this.isOpen=false;}
    setTitle(title){this.title=title;return this;}open(){this.isOpen=true;document.body.append(this.modalEl);}close(){const open=this.isOpen;this.isOpen=false;this.modalEl.remove();if(open)this.onClose?.();}
  }
  export class Setting {
    constructor(container){const d=container.ownerDocument;this.settingEl=d.createElement('div');this.infoEl=d.createElement('div');this.nameEl=d.createElement('div');this.descEl=d.createElement('div');this.controlEl=d.createElement('div');this.infoEl.append(this.nameEl,this.descEl);this.settingEl.append(this.infoEl,this.controlEl);container.append(this.settingEl);}
    setName(text){this.nameEl.textContent=text;return this;}setDesc(text){this.descEl.textContent=text;return this;}
    addButton(callback){const buttonEl=this.controlEl.ownerDocument.createElement('button');this.controlEl.append(buttonEl);const button={buttonEl,setButtonText(text){buttonEl.textContent=text;return this;},setCta(){buttonEl.classList.add('mod-cta');return this;},setDisabled(value){buttonEl.disabled=value;return this;},onClick(action){buttonEl.addEventListener('click',action);return this;}};callback(button);return this;}
  }`;
  await build({entryPoints:['client/help.ts'],outfile,bundle:true,platform:'node',format:'esm',logLevel:'silent',plugins:[{name:'help-boundaries',setup(builder){builder.onResolve({filter:/^\.\/(?:contracts|dom|icons|ui|workspace-window)$/},args=>({path:args.path,namespace:'help-boundaries'}));builder.onLoad({filter:/.*/,namespace:'help-boundaries'},args=>({contents:args.path==='./ui'?ui:args.path==='./contracts'?'export const getBrowserHost=()=>null;':args.path==='./dom'?'export const reportError=error=>globalThis.__helpReports.push(error);':args.path==='./icons'?'export const icon=name=>{const el=document.createElement("svg");el.dataset.icon=name;return el;};':'export const createHelpWindowHost=()=>({support:()=>({ok:false,reason:"No test host supplied"}),open(){throw Error("Unexpected native window")}});'}));}}]});
  ({HelpController,HELP_RESOURCES,HELP_DOCUMENTATION,helpDestination}=await import(pathToFileURL(outfile)));
});
beforeEach(()=>{globalThis.__helpReports=[];});
after(async()=>{Object.assign(globalThis,previous);if(directory){assert.equal(dirname(directory),resolve('.runtime'));assert.match(directory.slice(dirname(directory).length+1),/^help-tests-/);await rm(directory,{recursive:true});}});

// Event/document boundaries only. Real native frames, pixels and trusted input are separate smoke acceptance.
class Node extends EventTarget {
  constructor(doc,tag){super();this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.attributes=new Map();this.ownText='';this.disabled=false;this.dataset=new Proxy({}, {get:(_,key)=>this.attributes.get(data(key)),set:(_,key,value)=>{this.attributes.set(data(key),String(value));return true;}});this.classList={contains:value=>this.className.split(/\s+/).includes(value),add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},toggle:(name,force)=>{const value=force??!this.classList.contains(name);this.className=this.className.split(/\s+/).filter(n=>n&&n!==name).concat(value?[name]:[]).join(' ');return value;}};}
  get className(){return this.getAttribute('class')??'';}set className(value){this.setAttribute('class',value);}
  get isConnected(){return this===this.ownerDocument.body||!!this.parentElement?.isConnected;}
  get textContent(){return this.ownText+this.children.map(c=>c.textContent).join('');}set textContent(value){this.replaceChildren();this.ownText=String(value);}
  setAttribute(key,value){this.attributes.set(key,String(value));}getAttribute(key){return this.attributes.get(key)??null;}
  adopt(doc){this.ownerDocument=doc;this.children.forEach(c=>c.adopt(doc));}
  append(...nodes){for(const node of nodes){node.remove();node.parentElement=this;node.adopt(this.ownerDocument);this.children.push(node);}}
  prepend(...nodes){for(const node of nodes.reverse()){node.remove();node.parentElement=this;node.adopt(this.ownerDocument);this.children.unshift(node);}}
  replaceChildren(...nodes){for(const child of [...this.children])child.remove();this.ownText='';this.append(...nodes);}
  remove(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(c=>c!==this);this.parentElement=null;}}
  querySelectorAll(selector){const m=/^\[([^=\]]+)(?:="?([^"\]]+)"?)?\]$/.exec(selector);if(!m)throw Error('Unsupported test selector '+selector);return this.children.flatMap(child=>[...(child.attributes.has(m[1])&&(m[2]===undefined||child.getAttribute(m[1])===m[2])?[child]:[]),...child.querySelectorAll(selector)]);}
  querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
  focus(){this.ownerDocument.activeElement=this;}click(){if(!this.disabled)this.dispatchEvent(new Event('click'));}
}
const data=value=>'data-'+String(value).replace(/[A-Z]/g,c=>'-'+c.toLowerCase());
function document(){const doc={createElement(tag){return new Node(this,tag);},createElementNS(namespace,tag){const node=this.createElement(tag);node.namespaceURI=namespace;return node;}};doc.body=doc.createElement('body');doc.activeElement=doc.body;return doc;}
function gate(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};}
function fixture({native=true,support=true,blocked=false,prepare=true,externalFailure=null,sandbox=null,version='1.2.3'}={}){
  const main=document(),leave=[],surfaces=[],external=[],messages=[],launches=[];globalThis.document=main;globalThis.window=new EventTarget();
  const app={vault:{rootPath:'A'},changingVault:false,registerLeaveGuard(callback){leave.push(callback);}};
  const windowHost={support(){return support?{ok:true}:{ok:false,reason:'No auxiliary support'};},open(id,bounds,title){if(blocked)throw Error('Blocked');const doc=document(),win=new EventTarget(),root=doc.createElement('main');doc.body.append(root);const closed=[];const surface={name:'slopsidian-help',document:doc,window:win,root,closed:false,close(){if(!this.closed){this.closed=true;root.remove();closed.forEach(callback=>callback());}},isClosed(){return this.closed;},onClosed(callback){closed.push(callback);}};surfaces.push({surface,id,bounds,title});return surface;}};
  const bridge={sendSync(...args){messages.push(args);return args[0]==='slopsidian:help-info'?{version}:prepare;},send(...args){messages.push(args);},async invoke(...args){launches.push(args);return sandbox?await sandbox():{opened:true};}};
  const help=new HelpController(app,{native,bridge,windowHost,external:async url=>{external.push(url);if(externalFailure)throw externalFailure;}});
  const button=id=>help.hostDocument.body.querySelector('[data-help-action="'+id+'"]');
  return{app,main,help,leave,surfaces,external,messages,launches,button};
}

test('Help accepts only the current explicit HTTPS documentation, Discord and forum destinations',()=>{
  assert.equal(HELP_DOCUMENTATION,'https://obsidian.md/help');assert.deepEqual(HELP_RESOURCES.map(r=>r.id),['documentation','discord','forum']);for(const row of HELP_RESOURCES)assert.equal(helpDestination(row.url),row.url);
  for(const value of [null,undefined,{},'javascript:alert(1)','file:///secret','https://obsidian.md/help?redirect=https://example.invalid','https://obsidian.md/help#x','https://user@obsidian.md/help','https://example.invalid'])assert.throws(()=>helpDestination(value),/configured/);
});
test('browser Help dispatches official documentation without opening an application surface or touching a vault',async()=>{
  const f=fixture({native:false});f.help.open();await f.help.whenIdle();assert.deepEqual(f.external,[HELP_DOCUMENTATION]);assert.equal(f.surfaces.length,0);assert.equal(f.messages.length,0);assert.equal(f.help.isOpen,false);assert.equal(f.app.vault.rootPath,'A');
});
test('desktop Help builds its four real resource controls in one owned document and reuses it on repeated opens',()=>{
  const f=fixture();f.help.open();assert.equal(f.help.isOpen,true);assert.equal(f.surfaces.length,1);assert.equal(f.surfaces[0].id,'help');assert.equal(f.surfaces[0].title,'Slopsidian Help');assert.notEqual(f.help.hostDocument,f.main);assert.equal(f.help.hostDocument.body.querySelector('[data-help-version]').textContent,'Version 1.2.3');assert.deepEqual(f.help.hostDocument.body.querySelectorAll('[data-help-resource]').map(r=>r.dataset.helpResource),['documentation','discord','forum','sandbox']);
  f.help.open();assert.equal(f.surfaces.length,1);assert.deepEqual(f.messages.at(-1),['slopsidian:help-focus','slopsidian-help']);assert.equal(f.app.vault.rootPath,'A');f.help.close();
});
test('resource controls dispatch exactly their approved destinations and retained closed controls cannot dispatch',async()=>{
  const f=fixture();f.help.open();const retained=f.button('documentation');for(const row of HELP_RESOURCES){f.button(row.id).click();await f.help.whenIdle();}assert.deepEqual(f.external,HELP_RESOURCES.map(r=>r.url));f.help.close();retained.click();await f.help.whenIdle();assert.equal(f.external.length,3);assert.equal(f.help.hostDocument,f.main);
});
test('vault transitions refuse Help and retire retained callbacks even before the native surface closes',async()=>{
  const f=fixture();f.app.changingVault=true;f.help.open();assert.equal(f.surfaces.length,0);f.app.changingVault=false;f.help.open();const retained=f.button('forum');f.app.changingVault=true;retained.click();await f.help.whenIdle();assert.equal(f.external.length,0);f.app.changingVault=false;f.app.vault.rootPath='B';retained.click();await f.help.whenIdle();assert.equal(f.external.length,0);f.help.open();assert.equal(f.surfaces.length,2);assert.equal(f.surfaces[0].surface.closed,true);f.help.close();
});
test('Help is available in an empty starter workspace without requiring a note or selected vault',()=>{
  const f=fixture();f.app.vault.rootPath=null;f.help.open();assert.equal(f.help.isOpen,true);assert.equal(f.surfaces.length,1);f.help.close();
});
test('a refused desktop popup falls back explicitly to the guarded in-page Help controls',async()=>{
  const f=fixture({blocked:true});f.help.open();assert.equal(f.help.isOpen,true);assert.equal(f.surfaces.length,0);assert.equal(f.help.hostDocument,f.main);assert.match(f.main.body.querySelector('[data-help-fallback]').textContent,/unavailable/);assert.ok(f.messages.some(m=>m[0]==='slopsidian:help-cancel'));f.button('forum').click();await f.help.whenIdle();assert.deepEqual(f.external,['https://forum.obsidian.md/']);f.help.close();assert.equal(f.help.isOpen,false);
});
test('external dispatch failures are visible in the current Help without closing it or losing its controls',async()=>{
  const f=fixture({externalFailure:Error('Expected open failure')});f.help.open();const first=f.button('documentation');first.click();await f.help.whenIdle();const status=f.help.hostDocument.body.querySelector('[data-help-status]');assert.equal(status.getAttribute('role'),'alert');assert.equal(status.textContent,'Expected open failure');assert.equal(f.button('documentation'),first);assert.equal(f.help.isOpen,true);f.help.close();
});
test('Sandbox Open is awaited, duplicate clicks cannot launch twice, and the leave guard drains before closing Help',async()=>{
  const held=gate(),f=fixture({sandbox:()=>held.promise});f.help.open();const button=f.button('sandbox');button.click();button.dispatchEvent(new Event('click'));assert.equal(button.disabled,true);assert.deepEqual(f.launches,[['vault:sandbox','open']]);let left=false;const leaving=f.leave[0]().then(()=>{left=true;});await Promise.resolve();assert.equal(left,false);assert.equal(f.help.isOpen,true);held.resolve({opened:true});await leaving;assert.equal(left,true);assert.equal(f.help.isOpen,false);
});
test('a failed sandbox launch stays visible and can be explicitly retried without reporting false success',async()=>{
  let attempts=0;const f=fixture({sandbox:async()=>{if(!attempts++)throw Error('Expected sandbox failure');return{opened:true};}});f.help.open();const button=f.button('sandbox');button.click();await f.help.whenIdle();assert.equal(button.disabled,false);assert.match(f.help.hostDocument.body.querySelector('[data-help-status]').textContent,/Expected sandbox failure/);button.click();await f.help.whenIdle();assert.equal(f.launches.length,2);assert.match(f.help.hostDocument.body.querySelector('[data-help-status]').textContent,/Sandbox vault opened/);f.help.close();
});
test('a late sandbox acknowledgement cannot mutate a closed or replacement Help surface',async()=>{
  const held=gate(),f=fixture({sandbox:()=>held.promise});f.help.open();f.button('sandbox').click();const old=f.help.hostDocument;f.help.close();f.app.vault.rootPath='B';f.help.open();const current=f.help.hostDocument;assert.notEqual(current,old);held.resolve({opened:true});await f.help.whenIdle();assert.equal(current.body.querySelector('[data-help-status]').textContent,'');assert.equal(f.button('sandbox').disabled,false);f.help.close();
});
test('browser Help cannot launch a native sandbox and invalid native acknowledgements never claim it opened',async()=>{
  const browser=fixture({native:false});await assert.rejects(browser.help.openSandbox(),/desktop/);assert.equal(browser.launches.length,0);
  const native=fixture({sandbox:async()=>null});native.help.open();native.button('sandbox').click();await native.help.whenIdle();assert.match(native.help.hostDocument.body.querySelector('[data-help-status]').textContent,/did not confirm/);native.help.close();
});
