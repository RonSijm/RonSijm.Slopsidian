import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {root} from './host.mjs';
let temporary,api;const originalDocument=globalThis.document;
before(async()=>{temporary=await mkdtemp(join(root,'.runtime/file-location-tests-'));const path=join(temporary,'feature.mjs');await build({stdin:{contents:'export * from "./client/file-location-preferences";export {FileSettings} from "./client/file-settings";export {Vault} from "./client/vault";export {recordingFolder} from "./client/audio-paths";',resolveDir:root},outfile:path,bundle:true,platform:'node',format:'esm',external:['electron'],banner:{js:'import {createRequire} from "node:module";const require=createRequire(import.meta.url);'},logLevel:'silent'});api=await import(pathToFileURL(path));});
after(async()=>{if(originalDocument===undefined)delete globalThis.document;else globalThis.document=originalDocument;if(temporary){assert.equal(resolve(dirname(temporary)),resolve(root,'.runtime'));assert.match(temporary.slice(dirname(temporary).length+1),/^file-location-tests-[^\\/]+$/);await rm(temporary,{recursive:true})}});
const gate=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject}},tick=()=>new Promise(r=>setImmediate(r));
function model(data={}){
 let disk={root:'fixture',id:'app',version:'1',data:structuredClone(data)},current=true,changed=0;const writes=[],gates=[],failures=[];
 const state=new api.FileLocationPreferences(structuredClone(disk),{current:()=>current,changed:()=>changed++,write:async(previous,data)=>{const index=writes.length;writes.push({previous:structuredClone(previous),data:structuredClone(data)});if(gates[index])await gates[index].promise;if(failures[index])throw failures[index];if(previous.version!==disk.version)throw Error('Controlled version conflict');disk={...disk,version:String(Number(disk.version)+1),data:structuredClone(data)};return structuredClone(disk)}});
 return{state,writes,gates,failures,get disk(){return disk},set disk(v){disk=v},get current(){return current},set current(v){current=v},get changed(){return changed}};
}
const decoded=[
 [undefined,'root','',''],['/','root','',''],['.','current','',''],['./','current','',''],
 ['Attachments','folder','',''],['Assets Ω','folder','Assets Ω',''],['Assets/','folder','Assets/',''],['','folder','',''],
 ['./Attachments','subfolder','',''],['./Images Ω','subfolder','','Images Ω'],[{},'unsupported','',''],[7,'unsupported','',''],
];
for(const[value,location,folder,subfolder]of decoded)test(`attachment import ${JSON.stringify(value)} prepares truthful controls without writes`,()=>{const f=model(value===undefined?{}:{attachmentFolderPath:value});assert.deepEqual(api.attachmentLocationDraft(value),{location,folder,subfolder});assert.equal(f.state.get('attachmentLocation'),location);assert.equal(f.state.get('attachmentFolder'),folder);assert.equal(f.state.get('attachmentSubfolder'),subfolder);assert.equal(f.writes.length,0);assert.deepEqual(f.disk.data,value===undefined?{}:{attachmentFolderPath:value})});
for(const[location,folder,subfolder,expected]of [['root','','','/'],['current','','','./'],['folder','','','Attachments'],['folder','Assets Ω','','Assets Ω'],['folder','Assets/','','Assets/'],['folder','/','','/'],['subfolder','','','./Attachments'],['subfolder','','Nested/Ω','./Nested/Ω']])test(`attachment ${location}/${folder}/${subfolder} encodes the supplied standard path`,()=>{assert.equal(api.attachmentLocationPath({location,folder,subfolder}),expected)});
for(const marker of ['.','./'])test(`legacy ${marker} resolves against the actual source folder rather than vault root`,()=>{assert.equal(api.recordingFolder(marker,'Notes/Source.md'),'Notes');assert.equal(api.recordingFolder(marker,'Root.md'),'');if(marker==='.')assert.equal(api.recordingFolder(marker,null),'');else assert.throws(()=>api.recordingFolder(marker,null),/Open a file/)});
test('root and empty legacy attachment values keep their existing root destinations',()=>{for(const value of [undefined,'','/'])assert.equal(api.recordingFolder(value,'Notes/Source.md'),'')});
test('opening defaults retains every absent preference and preserves opaque input',()=>{const data={future:{keep:[true,'λ',9001]}},f=model(data);assert.equal(f.state.get('newFileLocation'),'root');assert.equal(f.state.get('newFileFolderPath'),'');assert.equal(f.state.get('useWikiLinks'),true);assert.equal(f.state.get('alwaysUpdateLinks'),false);assert.equal(f.changed,0);assert.deepEqual(f.disk.data,data)});
test('note folder uses the native blank initial root but retains explicit input until reopening',async()=>{const f=model({newFileFolderPath:'/'});assert.equal(f.state.get('newFileFolderPath'),'');await f.state.set('newFileFolderPath','/');assert.equal(f.state.get('newFileFolderPath'),'/');await f.state.set('newFileFolderPath','');assert.equal(f.disk.data.newFileFolderPath,'');assert.equal(f.state.get('newFileFolderPath'),'')});
test('Wikilinks is exactly the inverse of the canonical preference without erasing any unknown fields',async()=>{const data={future:{keep:['λ']},newFileLocation:'folder',newFileFolderPath:'Inbox'},f=model(data);await f.state.set('useWikiLinks',false);assert.equal(f.disk.data.useMarkdownLinks,true);await f.state.set('useWikiLinks',true);assert.deepEqual(f.disk.data,{...data,useMarkdownLinks:false});assert.equal(Object.hasOwn(f.disk.data,'useWikiLinks'),false)});
test('per-mode attachment folder drafts survive switching through the other modes',async()=>{const f=model({attachmentFolderPath:'Assets'});await f.state.set('attachmentLocation','subfolder');await f.state.set('attachmentSubfolder','Media Ω');await f.state.set('attachmentLocation','current');await f.state.set('attachmentLocation','folder');assert.equal(f.disk.data.attachmentFolderPath,'Assets');await f.state.set('attachmentLocation','subfolder');assert.equal(f.disk.data.attachmentFolderPath,'./Media Ω');assert.equal(f.state.get('attachmentFolder'),'Assets')});
test('real serialized state keeps newer mode/path choices through older durable acknowledgements',async()=>{const f=model({future:{keep:['Ω']}});f.gates.push(gate(),gate(),gate());const a=f.state.set('attachmentLocation','folder');await tick();const b=f.state.set('attachmentFolder','Assets'),c=f.state.set('attachmentLocation','current');assert.equal(f.state.get('attachmentLocation'),'current');assert.equal(f.state.get('attachmentFolder'),'Assets');f.gates[0].resolve();await a;assert.equal(f.disk.data.attachmentFolderPath,'Attachments');assert.equal(f.state.get('attachmentLocation'),'current');await tick();f.gates[1].resolve();await b;assert.equal(f.state.get('attachmentLocation'),'current');await tick();f.gates[2].resolve();await c;await f.state.whenIdle();assert.deepEqual(f.writes.map(w=>w.previous.version),['1','2','3']);assert.deepEqual(f.disk.data,{future:{keep:['Ω']},attachmentFolderPath:'./'})});
test('failed save remains observable after a successful unrelated preference and recovers by explicit group retry',async()=>{const f=model({future:{keep:true}});f.failures[0]=Error('Controlled failed location');await assert.rejects(f.state.set('attachmentLocation','folder'),/Controlled failed/);await f.state.set('useWikiLinks',false);await assert.rejects(f.state.whenIdle(),/Controlled failed/);assert.equal(f.state.get('attachmentLocation'),'folder');assert.equal(f.disk.data.attachmentFolderPath,undefined);await f.state.set('attachmentFolder','Assets');await f.state.whenIdle();assert.deepEqual(f.disk.data,{future:{keep:true},useMarkdownLinks:true,attachmentFolderPath:'Assets'});assert.equal(f.state.failed,false)});
test('a late failure from a superseded group request cannot replace a successful newer choice',async()=>{const f=model();f.gates[0]=gate();f.failures[0]=Error('Controlled old failure');const a=f.state.set('attachmentLocation','folder');a.catch(()=>{});await tick();const b=f.state.set('attachmentLocation','current');f.gates[0].resolve();await assert.rejects(a,/Controlled old/);await b;await f.state.whenIdle();assert.equal(f.state.failed,false);assert.equal(f.disk.data.attachmentFolderPath,'./')});
test('retired row lease refuses queued writes before configuration IO while retaining the accepted earlier receipt',async()=>{const f=model();let owned=true;f.gates[0]=gate();const a=f.state.set('attachmentLocation','folder');await tick();const b=f.state.set('attachmentFolder','Assets',()=>owned);b.catch(()=>{});owned=false;f.gates[0].resolve();await a;await assert.rejects(b,/inactive/);assert.equal(f.writes.length,1);assert.equal(f.disk.data.attachmentFolderPath,'Attachments')});
test('a replaced page cannot publish or issue a queued write after an already started old write',async()=>{const f=model();f.gates[0]=gate();const a=f.state.set('attachmentLocation','folder');await tick();const b=f.state.set('useWikiLinks',false);b.catch(()=>{});f.current=false;const changes=f.changed;f.gates[0].resolve();await a;await assert.rejects(b,/inactive/);await f.state.whenIdle();assert.equal(f.writes.length,1);assert.equal(f.changed,changes)});
test('configuration conflicts preserve external bytes and keep a failed current choice pending',async()=>{const f=model({future:{keep:'old'}});f.disk={...f.disk,version:'external',data:{future:{keep:'external'}}};await assert.rejects(f.state.set('attachmentLocation','current'),/conflict/);assert.deepEqual(f.disk.data,{future:{keep:'external'}});await assert.rejects(f.state.whenIdle(),/conflict/)});
test('unsafe explicit paths refuse before IO and valid explicit repair preserves unknown data',async()=>{const f=model({future:{keep:true},attachmentFolderPath:{opaque:true}});for(const path of ['../outside','Bad?.name','.obsidian'])await assert.rejects(f.state.set('attachmentFolderPath',path));assert.equal(f.writes.length,0);assert.deepEqual(f.disk.data,{future:{keep:true},attachmentFolderPath:{opaque:true}});await f.state.set('attachmentLocation','root');await f.state.whenIdle();assert.deepEqual(f.disk.data,{future:{keep:true},attachmentFolderPath:'/'})});
test('unsupported private control names refuse without poisoning an unrelated current page',async()=>{const f=model();await assert.rejects(f.state.set('__unsupported',true),/not supported/);assert.equal(f.writes.length,0);assert.equal(f.state.failed,false);await f.state.whenIdle()});
test('whenIdle follows work appended while it drains',async()=>{const f=model();f.gates[0]=gate();f.gates[1]=gate();const a=f.state.set('attachmentLocation','folder');await tick();let idle=false;const waiting=f.state.whenIdle().then(()=>{idle=true});const b=f.state.set('attachmentFolder','Assets');f.gates[0].resolve();await a;await tick();assert.equal(idle,false);f.gates[1].resolve();await b;await waiting;assert.equal(f.disk.data.attachmentFolderPath,'Assets')});

// Node ownership/event ports; actual layout, popouts, persisted files and pointer
// interaction are separately validated in the real hidden applications.
class Element {
 constructor(doc,tag='div'){this.ownerDocument=doc;this.tagName=tag.toUpperCase();this.dataset={};this.attributes=new Map();this.children=[];this.isConnected=false;this.parentElement=null;this.hidden=false;this.inert=false;this.classList={add(){},remove(){}};this.textContent='';}
 setAttribute(k,v){this.attributes.set(k,String(v))} getAttribute(k){return this.attributes.get(k)??null}
 connected(value){this.isConnected=value;for(const child of this.children)child.connected?.(value)}
 append(...nodes){for(const node of nodes)this.appendChild(node)}
 appendChild(node){node.remove();node.parentElement=this;this.children.push(node);node.connected(this.isConnected);return node}
 replaceChildren(...nodes){for(const node of [...this.children])node.remove();if(this.tagName==='SELECT')this.options=[];this.append(...nodes)}
 remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(n=>n!==this);this.parentElement=null;this.connected(false)}
 contains(node){return node===this||this.children.some(child=>child.contains(node))}
 closest(){return this.inert?this:this.parentElement?.closest()??null}
}
function documentPort(){const doc={defaultView:{closed:false},activeElement:null,createElement:tag=>new Element(doc,tag)};return doc}
async function tabFixture(data={}){
 const f=model(data),doc=documentPort();globalThis.document=doc;const rootNode={},adapter={},vaultOwner={},configurationOwner={},listeners=new Set(),container=new Element(doc);container.connected(true);
 const vault={rootPath:'fixture',readOnly:false,configDir:'.obsidian',adapter,getRoot:()=>rootNode,getAdapterOwner:()=>vaultOwner,getAllLoadedFiles:()=>[],getConfig:key=>Object.hasOwn(f.disk.data,key)?f.disk.data[key]:api.FILE_PREFERENCE_DEFAULTS[key]};
 const coreListeners=new Set(),core={enabled:false,isEnabled(){return this.enabled},on(name,callback){const ref={emitter:this,name,callback};coreListeners.add(ref);return ref},offref(ref){coreListeners.delete(ref)},changed(){for(const ref of coreListeners)ref.callback()}};
 const app={vault,core,workspace:{},changingVault:false,registerLeaveGuard(){},configuration:{getOwner:()=>configurationOwner,read:async()=>structuredClone(f.disk),write:async(previous,data)=>{const saved=await f.state.host.write(previous,data);for(const callback of listeners)callback(saved);return saved},watch(_id,callback){listeners.add(callback);return()=>listeners.delete(callback)}}};
 const tab=new api.FileSettings(app);tab.showSettings=async()=>{};await tab.open(container);
 return{...f,get disk(){return f.disk},set disk(v){f.disk=v},doc,app,tab,container,listeners,rootNode};
}
function render(f,field){
 const row=new Element(f.doc),info=new Element(f.doc),controls=new Element(f.doc);row.append(info,controls);f.tab.containerEl.append(row);let widget;
 const setting={settingEl:row,infoEl:info,controlEl:controls,addDropdown(callback){const input=new Element(f.doc,'select');input.options=[];controls.append(input);widget={selectEl:input,addOptions(options){for(const[value,text]of Object.entries(options))this.addOption(value,text);return this},addOption(value,text){input.options.push({value,text});return this},setValue(value){input.value=value;return this},onChange(callback){this.change=callback;return this}};callback(widget)},addToggle(callback){const input=new Element(f.doc,'button');controls.append(input);widget={toggleEl:input,setValue(value){input.checked=value;return this},onChange(callback){this.change=callback;return this}};callback(widget)},addText(callback){const input=new Element(f.doc,'input');controls.append(input);widget={inputEl:input,getValue(){return input.value??''},setValue(value){input.value=value;return this},setPlaceholder(value){input.placeholder=value;return this},onChange(callback){this.change=callback;return this}};callback(widget)}};
 const cleanup=typeof field.render==='function'?field.render(setting):f.tab.renderField(setting,field);return{row,widget,error:info.children[0],cleanup};
}
test('actual Files tab retains its watcher and close veto after a failed save and unsuccessful reopen',async()=>{const f=await tabFixture();f.failures[0]=Error('Controlled save refusal');await assert.rejects(f.tab.setControlValue('attachmentLocation','folder'),/refusal/);await assert.rejects(f.tab.closeSettings(),/refusal/);assert.equal(f.tab.containerEl.isConnected,true);assert.equal(f.listeners.size,1);await assert.rejects(f.tab.open(f.container),/refusal/);assert.equal(f.listeners.size,1);assert.equal(f.tab.containerEl.isConnected,true);await f.tab.setControlValue('attachmentLocation','current');await f.tab.closeSettings();assert.equal(f.listeners.size,0)});
test('actual explicit reload replaces a failed page model using fresh configuration without a write',async()=>{const f=await tabFixture({future:{keep:true}});f.failures[0]=Error('Controlled conflict');await assert.rejects(f.tab.setControlValue('attachmentLocation','folder'));f.disk={...f.disk,version:'external',data:{future:{keep:'external'},attachmentFolderPath:'./Images'}};f.tab.update=()=>{};await f.tab.reload();await f.tab.whenIdle();assert.equal(f.tab.getControlValue('attachmentLocation'),'subfolder');assert.equal(f.tab.getControlValue('attachmentSubfolder'),'Images');assert.equal(f.writes.length,1);await f.tab.closeSettings()});
const replacements={vault:f=>{f.app.vault={...f.app.vault}},root:f=>{f.app.vault.rootPath='other'},rootNode:f=>{f.app.vault.getRoot=()=>({})},adapter:f=>{f.app.vault.adapter={}},configuration:f=>{f.app.configuration={...f.app.configuration}},workspace:f=>{f.app.workspace={}},configDir:f=>{f.app.vault.configDir='.other'},readOnly:f=>{f.app.vault.readOnly=true},changingVault:f=>{f.app.changingVault=true},document:f=>{f.tab.containerEl.ownerDocument=documentPort()},window:f=>{f.doc.defaultView.closed=true}};
for(const[name,replace]of Object.entries(replacements))test(`actual Files owner refuses a ${name} replacement before IO`,async()=>{const f=await tabFixture();replace(f);await assert.rejects(f.tab.setControlValue('attachmentLocation','folder'),/inactive/);assert.equal(f.writes.length,0)});
for(const name of ['vault epoch','configuration owner'])test(`actual Files owner refuses a changed ${name} at the same root before IO`,async()=>{const f=await tabFixture();if(name==='vault epoch')f.app.vault.getAdapterOwner=()=>({});else f.app.configuration.getOwner=()=>({});await assert.rejects(f.tab.setControlValue('userIgnoreFilters',['Archive/']),/inactive/);assert.equal(f.writes.length,0)});
test('real row handlers retain a newer draft, conditional fields and node identity during older acknowledgements',async()=>{const f=await tabFixture();f.gates[0]=gate();const mode=render(f,{key:'attachmentLocation',type:'dropdown',options:api.FILE_LOCATION_OPTIONS,name:'Location',desc:''}),folder=render(f,{key:'attachmentFolder',type:'folder',name:'Folder',desc:'',visible:m=>m.get('attachmentLocation')==='folder'});assert.equal(folder.row.hidden,true);const a=mode.widget.change('folder');await tick();assert.equal(folder.row.hidden,false);const b=folder.widget.change('Assets');assert.equal(folder.widget.inputEl.value,'Assets');f.gates[0].resolve();await a;await b;await f.tab.whenIdle();assert.equal(folder.widget.inputEl.value,'Assets');assert.equal(folder.row.isConnected,true);assert.equal(f.disk.data.attachmentFolderPath,'Assets');mode.cleanup();folder.cleanup();await f.tab.closeSettings()});
test('hidden and inert row callbacks are ignored, while already accepted work can finish during close',async()=>{const f=await tabFixture(),folder=render(f,{key:'attachmentFolder',type:'text',name:'Folder',desc:'',visible:m=>m.get('attachmentLocation')==='folder'});await folder.widget.change('Not allowed');assert.equal(f.writes.length,0);assert.equal(f.tab.model.failed,false);const mode=render(f,{key:'attachmentLocation',type:'dropdown',options:api.FILE_LOCATION_OPTIONS,name:'Location',desc:''});mode.row.inert=true;await mode.widget.change('folder');assert.equal(f.writes.length,0);mode.row.inert=false;f.gates[0]=gate();const save=mode.widget.change('folder');await tick();mode.row.inert=true;let closed=false;const closing=f.tab.closeSettings().then(()=>{closed=true});await tick();assert.equal(closed,false);f.gates[0].resolve();await save;await closing;assert.equal(f.disk.data.attachmentFolderPath,'Attachments')});
test('a failed row save stays inline without an unhandled rejection and can retry the same choice',async()=>{const f=await tabFixture(),mode=render(f,{key:'attachmentLocation',type:'dropdown',options:api.FILE_LOCATION_OPTIONS,name:'Location',desc:''});f.failures[0]=Error('Controlled failure');await mode.widget.change('folder');assert.equal(mode.error.hidden,false);assert.match(mode.error.textContent,/Controlled failure/);await assert.rejects(f.tab.whenIdle(),/Controlled failure/);await mode.widget.change('folder');await f.tab.whenIdle();assert.equal(mode.error.hidden,true);assert.equal(f.disk.data.attachmentFolderPath,'Attachments');await f.tab.closeSettings()});
test('retained detached row handlers cannot write into a newly opened Files page',async()=>{const f=await tabFixture(),mode=render(f,{key:'attachmentLocation',type:'dropdown',options:api.FILE_LOCATION_OPTIONS,name:'Location',desc:''});await f.tab.closeSettings();await f.tab.open(f.container);await mode.widget.change('folder');assert.equal(f.writes.length,0);await f.tab.closeSettings()});
test('inactive-page search exposes ordinary controls and routes legacy folder aliases without opening or writing',async()=>{const f=await tabFixture();await f.tab.closeSettings();const definitions=f.tab.getSettingDefinitions(),fields=definitions.flatMap(d=>d.items??[d]),mode=fields.find(d=>d.name==='Default location for new attachments'),wiki=fields.find(d=>d.name==='Use [[Wikilinks]]');assert.equal(mode.searchable(),true);assert.ok(mode.aliases.includes('attachmentFolderPath'));assert.equal(wiki.searchable(),true);assert.ok(wiki.aliases.includes('useMarkdownLinks'));assert.equal(f.writes.length,0)});

for(const[raw,action,path]of [[undefined,'',''],['','',''],['new','new',''],['daily','daily',''],['file:','file',''],['file:Notes/Home Ω','file','Notes/Home Ω'],['file:/Cafe\u0301//Home.MD','file','/Cafe\u0301//Home.MD'],['file','unsupported',''],['future:choice','unsupported',''],[null,'unsupported',''],[{future:true},'unsupported',''],[[],'unsupported','']])test(`opening import ${JSON.stringify(raw)} preserves the one canonical value without writes`,()=>{
  const data={future:{keep:['λ',9001]},...(raw===undefined?{}:{openBehavior:raw})},f=model(data);
  assert.deepEqual(api.openingBehaviorDraft(raw),{action,path});assert.equal(f.state.get('defaultOpenAction'),action);assert.equal(f.state.get('defaultOpenFilePath'),path);assert.deepEqual(f.disk.data,data);assert.equal(f.writes.length,0);
});

test('opening mode changes retain the independent exact path draft and serialize only openBehavior',async()=>{
  const f=model({openBehavior:'file: /Notes//Home Ω/ ',future:{keep:true}});
  await f.state.set('defaultOpenAction','new');await f.state.set('defaultOpenAction','daily');await f.state.set('defaultOpenAction','');await f.state.set('defaultOpenAction','file');await f.state.whenIdle();
  assert.deepEqual(f.disk.data,{openBehavior:'file: /Notes//Home Ω/ ',future:{keep:true}});assert.equal(f.state.get('defaultOpenFilePath'),' /Notes//Home Ω/ ');assert.deepEqual(f.writes.map(w=>w.data.openBehavior),['new','daily','','file: /Notes//Home Ω/ ']);
});

test('queued opening choices keep a newer path and mode through older acknowledged documents',async()=>{
  const f=model({openBehavior:'',future:{keep:true}});f.gates.push(gate(),gate(),gate());
  const a=f.state.set('defaultOpenAction','file');await tick();const b=f.state.set('defaultOpenFilePath','Notes/New Ω'),c=f.state.set('defaultOpenAction','daily');assert.equal(f.state.get('defaultOpenAction'),'daily');
  f.gates[0].resolve();await a;assert.equal(f.disk.data.openBehavior,'file:');assert.equal(f.state.get('defaultOpenAction'),'daily');assert.equal(f.state.get('defaultOpenFilePath'),'Notes/New Ω');await tick();f.gates[1].resolve();await b;await tick();f.gates[2].resolve();await c;await f.state.whenIdle();assert.deepEqual(f.writes.map(w=>w.previous.version),['1','2','3']);assert.deepEqual(f.disk.data,{openBehavior:'daily',future:{keep:true}});
});

test('opening path failure survives an unrelated success and explicit retry repairs only its canonical group',async()=>{
  const f=model({openBehavior:'file:Old',future:{keep:true}});f.failures[0]=Error('Controlled opening refusal');await assert.rejects(f.state.set('defaultOpenFilePath','New Ω'),/opening refusal/);await f.state.set('useWikiLinks',false);await assert.rejects(f.state.whenIdle(),/opening refusal/);assert.equal(f.state.get('defaultOpenFilePath'),'New Ω');await f.state.set('defaultOpenFilePath','New Ω');await f.state.whenIdle();assert.deepEqual(f.disk.data,{openBehavior:'file:New Ω',future:{keep:true},useMarkdownLinks:true});
});

test('a hidden opening path and unsupported explicit mode refuse before IO; a valid choice repairs imported opaque data',async()=>{
  const f=model({openBehavior:{future:'opaque'},future:{keep:true}});await assert.rejects(f.state.set('defaultOpenFilePath','Hidden'),/Specific file/);await assert.rejects(f.state.set('defaultOpenAction','future'),/supported/);await assert.rejects(f.state.set('openBehavior',7),/supported/);assert.equal(f.writes.length,0);await f.state.set('defaultOpenAction','file');await f.state.set('defaultOpenFilePath','../Not normalized');await f.state.whenIdle();assert.deepEqual(f.disk.data,{openBehavior:'file:../Not normalized',future:{keep:true}});
});

test('opening row leases refuse queued stale paths while the already-started mode receipt is retained',async()=>{
  const f=model();let owned=true;f.gates[0]=gate();const first=f.state.set('defaultOpenAction','file');await tick();const second=f.state.set('defaultOpenFilePath','Retired',()=>owned);second.catch(()=>{});owned=false;f.gates[0].resolve();await first;await assert.rejects(second,/inactive/);assert.equal(f.writes.length,1);assert.equal(f.disk.data.openBehavior,'file:');
});

test('actual Files opening rows retain draft/node state through conditional mode changes and save-gated close',async()=>{
  const f=await tabFixture({openBehavior:'file:Old Ω',future:{keep:true}}),mode=render(f,{key:'defaultOpenAction',type:'dropdown',options:api.OPEN_BEHAVIOR_OPTIONS,name:'Default file to open',desc:''}),path=render(f,{key:'defaultOpenFilePath',type:'text',name:'File to open',desc:'',visible:m=>m.get('defaultOpenAction')==='file'});
  f.gates[0]=gate();const saving=path.widget.change('New Ω');await tick();const changing=mode.widget.change('new');assert.equal(path.row.hidden,true);assert.equal(path.widget.inputEl.value,'New Ω');await path.widget.change('Hidden stale text');assert.equal(f.writes.length,1);let closed=false;const close=f.tab.closeSettings().then(()=>closed=true);await tick();assert.equal(closed,false);f.gates[0].resolve();await saving;await changing;await close;assert.equal(closed,true);assert.deepEqual(f.disk.data,{openBehavior:'new',future:{keep:true}});assert.equal(path.widget.inputEl.value,'New Ω');mode.cleanup();path.cleanup();
});

test('actual daily availability updates the same dropdown without discarding its saved choice or allowing stale selection',async()=>{
  const f=await tabFixture({openBehavior:'daily',future:{keep:true}}),options=()=>f.app.core.enabled?api.OPEN_BEHAVIOR_OPTIONS:{'':'Last opened',new:'New note',file:'Specific file'},mode=render(f,{key:'defaultOpenAction',type:'dropdown',options,name:'Default file to open',desc:''}),node=mode.widget.selectEl;
  assert.equal(node.value,'__unsupported');assert.equal(node.options.find(o=>o.value==='__unsupported').text,'Daily note (enable Daily notes)');f.app.core.enabled=true;f.app.core.changed();assert.equal(mode.widget.selectEl,node);assert.equal(node.value,'daily');assert.ok(node.options.some(o=>o.value==='daily'));f.app.core.enabled=false;f.app.core.changed();assert.equal(node.value,'__unsupported');await mode.widget.change('daily');assert.equal(f.writes.length,0);assert.deepEqual(f.disk.data,{openBehavior:'daily',future:{keep:true}});await f.tab.closeSettings();mode.cleanup();
});

test('inactive opening search reads canonical data and hides the conditional file field without opening or writing',async()=>{
  const f=await tabFixture({openBehavior:'new'});await f.tab.closeSettings();const fields=f.tab.getSettingDefinitions().flatMap(d=>d.items??[d]),mode=fields.find(d=>d.name==='Default file to open'),path=fields.find(d=>d.name==='File to open');assert.ok(mode.aliases.includes('openBehavior'));assert.ok(path.aliases.includes('openBehavior'));assert.equal(mode.searchable(),true);assert.equal(path.searchable(),false);assert.equal(f.tab.getControlValue('defaultOpenAction'),'new');f.disk={...f.disk,data:{openBehavior:'file:Home'}};assert.equal(path.searchable(),true);assert.equal(f.tab.getControlValue('defaultOpenFilePath'),'Home');assert.equal(f.writes.length,0);
});

const deletionRows = f => f.tab.getSettingDefinitions().find(group => group.heading === 'Trash').items;
const deletionControls = f => Object.fromEntries(deletionRows(f).map(definition => [definition.aliases[0], render(f, definition)]));

test('absent deletion preferences use the supplied native defaults in both Settings and actual Vault reads without materializing keys', async () => {
  const data = { future: { keep: ['Ω', 9001] } }, f = model(data), vault = new api.Vault(async () => {}, undefined, key => f.disk.data[key]);
  vault.rootPath = 'fixture';
  for (const [key, value] of Object.entries({ promptDelete: true, deleteUnlinkedAttachments: 'ask', trashOption: 'system' })) {
    assert.equal(f.state.get(key), value);
    assert.equal(vault.getConfig(key), value);
  }
  assert.deepEqual(f.disk.data, data);
  assert.equal(f.writes.length, 0);
  assert.equal(f.changed, 0);
});

test('the actual Trash definitions expose the supplied order, descriptions, option values and canonical search aliases', async () => {
  const f = await tabFixture(), definitions = deletionRows(f), controls = deletionControls(f);
  assert.deepEqual(definitions.map(d => [d.name, d.desc, d.aliases[0]]), [
    ['Confirm before deleting files', 'Avoid accidentally deleting files.', 'promptDelete'],
    ['Delete attachments when deleting files', "Automatically remove attachments linked to the deleted file if they're not used elsewhere.", 'deleteUnlinkedAttachments'],
    ['Deleted files', 'What happens to a file after you delete it.', 'trashOption'],
  ]);
  assert.equal(controls.promptDelete.widget.toggleEl.checked, true);
  assert.equal(controls.deleteUnlinkedAttachments.widget.selectEl.value, 'ask');
  assert.deepEqual(controls.deleteUnlinkedAttachments.widget.selectEl.options, [{ value: 'ask', text: 'Ask each time' }, { value: 'always', text: 'Always' }, { value: 'never', text: 'Never' }]);
  assert.equal(controls.trashOption.widget.selectEl.value, 'system');
  assert.deepEqual(controls.trashOption.widget.selectEl.options, [{ value: 'system', text: 'Move to system trash' }, { value: 'local', text: 'Move to Obsidian trash (.trash folder)' }, { value: 'none', text: 'Permanently delete' }]);
  await f.tab.closeSettings();
  for (const definition of deletionRows(f)) assert.equal(definition.searchable(), true);
  assert.equal(f.tab.getControlValue('promptDelete'), true);
  assert.equal(f.tab.getControlValue('deleteUnlinkedAttachments'), 'ask');
  assert.equal(f.tab.getControlValue('trashOption'), 'system');
  assert.equal(f.writes.length, 0);
});

for (const [promptDelete, deleteUnlinkedAttachments, trashOption] of [
  [false, 'never', 'local'], [true, 'always', 'none'], [0, '', ''], ['', 'future-policy', 'future-trash'],
  [null, null, null], ['false', { future: 'attachment' }, { future: 'trash' }], [[], [], []], [{ future: true }, 7, false],
]) test(`imported deletion values ${JSON.stringify([promptDelete, deleteUnlinkedAttachments, trashOption])} retain bytes and raw truthiness without opening/search writes`, async () => {
  const data = { promptDelete, deleteUnlinkedAttachments, trashOption, future: { keep: ['Ω', true] } }, f = await tabFixture(data), controls = deletionControls(f);
  const vault = new api.Vault(async () => {}, undefined, key => f.disk.data[key]);
  vault.rootPath = 'fixture';
  assert.equal(controls.promptDelete.widget.toggleEl.checked, Boolean(promptDelete));
  assert.equal(controls.deleteUnlinkedAttachments.widget.selectEl.value, ['ask', 'always', 'never'].includes(deleteUnlinkedAttachments) ? deleteUnlinkedAttachments : '__unsupported');
  assert.equal(controls.trashOption.widget.selectEl.value, ['system', 'local', 'none'].includes(trashOption) ? trashOption : '__unsupported');
  for (const key of ['promptDelete', 'deleteUnlinkedAttachments', 'trashOption']) assert.deepEqual(vault.getConfig(key), data[key]);
  await f.tab.closeSettings();
  for (const key of ['promptDelete', 'deleteUnlinkedAttachments', 'trashOption']) assert.deepEqual(f.tab.getControlValue(key), data[key]);
  assert.deepEqual(f.disk.data, data);
  assert.equal(f.writes.length, 0);
});

test('explicit deletion choices serialize only the canonical keys and retain an existing local choice and opaque data', async () => {
  const data = { promptDelete: 'false', deleteUnlinkedAttachments: { future: true }, trashOption: 'local', future: { keep: ['λ'] } }, f = model(data);
  await f.state.set('promptDelete', false);
  for (const value of ['always', 'never', 'ask']) await f.state.set('deleteUnlinkedAttachments', value);
  assert.equal(f.disk.data.trashOption, 'local');
  for (const value of ['none', 'local', 'system']) await f.state.set('trashOption', value);
  await f.state.whenIdle();
  assert.deepEqual(f.disk.data, { ...data, promptDelete: false, deleteUnlinkedAttachments: 'ask', trashOption: 'system' });
  assert.deepEqual(f.writes.map(write => write.previous.version), ['1', '2', '3', '4', '5', '6', '7']);
  assert.deepEqual(f.writes.map(write => Object.keys(write.data).sort()), Array(7).fill(['deleteUnlinkedAttachments', 'future', 'promptDelete', 'trashOption']));
});

test('invalid explicit deletion settings refuse before configuration IO while valid repair clears only their own failures', async () => {
  const data = { future: { keep: true }, promptDelete: null, deleteUnlinkedAttachments: 'future', trashOption: { future: true } }, f = model(data);
  for (const value of [null, 0, 'false', {}, []]) await assert.rejects(f.state.set('promptDelete', value), /Boolean/);
  for (const value of [null, true, 'future', 'constructor', {}]) await assert.rejects(f.state.set('deleteUnlinkedAttachments', value), /ask, always or never/);
  for (const value of [null, false, 'permanent', 'constructor', {}]) await assert.rejects(f.state.set('trashOption', value), /permanent deletion/);
  assert.equal(f.writes.length, 0);
  assert.deepEqual(f.disk.data, data);
  await f.state.set('promptDelete', true);
  assert.equal(f.state.hasFailure('promptDelete'), false);
  assert.equal(f.state.hasFailure('deleteUnlinkedAttachments'), true);
  assert.equal(f.state.hasFailure('trashOption'), true);
  await f.state.set('deleteUnlinkedAttachments', 'never');
  await f.state.set('trashOption', 'local');
  await f.state.whenIdle();
  assert.deepEqual(f.disk.data, { ...data, promptDelete: true, deleteUnlinkedAttachments: 'never', trashOption: 'local' });
});

test('actual deletion controls retain independent newer intent through older acknowledgements and save-gated close', async () => {
  const data = { future: { keep: 'Ω' }, trashOption: 'system' }, f = await tabFixture(data), controls = deletionControls(f);
  f.gates.push(gate(), gate(), gate(), gate());
  const attachments = controls.deleteUnlinkedAttachments.widget.change('always');
  await tick();
  const permanent = controls.trashOption.widget.change('none'), prompt = controls.promptDelete.widget.change(false), local = controls.trashOption.widget.change('local');
  const select = controls.trashOption.widget.selectEl, toggle = controls.promptDelete.widget.toggleEl;
  assert.equal(select.value, 'local'); assert.equal(toggle.checked, false);
  let closed = false;
  const closing = f.tab.closeSettings().then(() => { closed = true; });
  for (let index = 0; index < 4; index++) {
    assert.equal(closed, false);
    f.gates[index].resolve();
    await tick();
    assert.equal(select.value, 'local');
    assert.equal(toggle.checked, false);
  }
  await Promise.all([attachments, permanent, prompt, local, closing]);
  assert.equal(closed, true);
  assert.equal(controls.trashOption.widget.selectEl, select);
  assert.equal(controls.promptDelete.widget.toggleEl, toggle);
  assert.deepEqual(f.writes.map(write => write.previous.version), ['1', '2', '3', '4']);
  assert.equal(f.writes[1].data.trashOption, 'none');
  assert.deepEqual(f.disk.data, { ...data, deleteUnlinkedAttachments: 'always', promptDelete: false, trashOption: 'local' });
  assert.equal(f.listeners.size, 0);
});

test('a failed deletion toggle stays inline across an unrelated successful choice and close until an explicit same-value retry', async () => {
  const data = { future: { keep: 'Ω' } }, f = await tabFixture(data), controls = deletionControls(f);
  f.failures[0] = Error('Controlled deletion preference refusal');
  await controls.promptDelete.widget.change(false);
  assert.equal(controls.promptDelete.error.hidden, false);
  assert.match(controls.promptDelete.error.textContent, /Controlled deletion preference refusal/);
  await controls.deleteUnlinkedAttachments.widget.change('never');
  await assert.rejects(f.tab.closeSettings(), /deletion preference refusal/);
  assert.equal(f.listeners.size, 1);
  assert.equal(f.disk.data.promptDelete, undefined);
  assert.equal(controls.promptDelete.widget.toggleEl.checked, false);
  await controls.promptDelete.widget.change(false);
  await f.tab.whenIdle();
  assert.equal(controls.promptDelete.error.hidden, true);
  assert.deepEqual(f.disk.data, { ...data, deleteUnlinkedAttachments: 'never', promptDelete: false });
  await f.tab.closeSettings();
});

test('unsupported dropdown callbacks and inert or retired deletion rows cannot mutate a current document', async () => {
  const data = { future: { keep: true }, deleteUnlinkedAttachments: 'future', trashOption: 'future' }, f = await tabFixture(data), controls = deletionControls(f);
  await controls.deleteUnlinkedAttachments.widget.change('__unsupported');
  await controls.trashOption.widget.change('permanent');
  for (const row of Object.values(controls)) row.row.inert = true;
  await controls.promptDelete.widget.change(false);
  await controls.deleteUnlinkedAttachments.widget.change('never');
  await controls.trashOption.widget.change('none');
  assert.equal(f.writes.length, 0);
  for (const row of Object.values(controls)) row.row.inert = false;
  await f.tab.closeSettings(); await f.tab.open(f.container);
  await controls.promptDelete.widget.change(false);
  await controls.deleteUnlinkedAttachments.widget.change('always');
  await controls.trashOption.widget.change('local');
  assert.equal(f.writes.length, 0);
  assert.deepEqual(f.disk.data, data);
  await f.tab.closeSettings();
});

test('a retired deletion row lease refuses queued writes after an already accepted earlier field receipt', async () => {
  const f = model({ future: { keep: true } }); let current = true;
  f.gates[0] = gate();
  const first = f.state.set('promptDelete', false), retired = f.state.set('trashOption', 'none', () => current);
  retired.catch(() => {}); await tick(); current = false;
  f.gates[0].resolve(); await first;
  await assert.rejects(retired, /inactive/);
  assert.equal(f.writes.length, 1);
  assert.deepEqual(f.disk.data, { future: { keep: true }, promptDelete: false });
});

test('explicit Reload replaces failed deletion drafts with external raw values without saving them back', async () => {
  const f = await tabFixture({ promptDelete: true, trashOption: 'local', future: { keep: true } });
  f.failures[0] = Error('Controlled deletion conflict');
  await assert.rejects(f.tab.setControlValue('trashOption', 'none'), /deletion conflict/);
  const external = { promptDelete: 'false', deleteUnlinkedAttachments: null, trashOption: { future: 'external' }, future: { keep: 'external' } };
  f.disk = { ...f.disk, version: 'external', data: structuredClone(external) };
  f.tab.update = () => {};
  await f.tab.reload(); await f.tab.whenIdle();
  for (const key of ['promptDelete', 'deleteUnlinkedAttachments', 'trashOption']) assert.deepEqual(f.tab.getControlValue(key), external[key]);
  assert.deepEqual(f.disk.data, external);
  assert.equal(f.writes.length, 1);
  await f.tab.closeSettings();
});
