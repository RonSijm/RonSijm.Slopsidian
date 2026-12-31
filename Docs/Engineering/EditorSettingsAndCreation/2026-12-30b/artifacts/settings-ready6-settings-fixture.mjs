import {createHash,randomUUID} from 'node:crypto';

export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const pluginId='settings-navigation-probe',pluginName='Synthetic Settings probe';
export const pluginCode=`const {Plugin,PluginSettingTab}=require('obsidian');
class ProbeTab extends PluginSettingTab{getSettingDefinitions(){return this.plugin.definitions;}}
module.exports=class SettingsNavigationProbe extends Plugin{
 async onload(){
  this.settings=await this.loadData();this.manualDraft='Unsubmitted synthetic Settings draft Ω';this.manageCalls=0;
  const plugin=this,filter=(heading,cls,items)=>({type:'list',heading,cls,search:{placeholder:'Filter '+heading,match:(definition,query)=>definition.name.toLowerCase().includes(query.toLowerCase())},items});
  const shared={name:'Owned filtered target',desc:'A shared definition rendered in two exact numeric positions.',control:{type:'text',key:'target',defaultValue:'Saved target'}};
  const nested={name:'Nested preference',desc:'Focus must skip hidden and disabled custom controls.',render:setting=>{const doc=setting.controlEl.ownerDocument,hidden=doc.createElement('input'),disabled=doc.createElement('button'),wrapper=doc.createElement('div');hidden.type='hidden';disabled.disabled=true;disabled.tabIndex=0;disabled.textContent='Unavailable';wrapper.hidden=true;wrapper.append(doc.createElement('input'));setting.controlEl.append(hidden,disabled,wrapper);setting.addButton(button=>{button.setButtonText('Manage').onClick(()=>{plugin.manageCalls++;});button.buttonEl.dataset.settingsProbeManage='';});}};
  const sharedPage={type:'page',name:'Repeated page',items:[{type:'page',name:'Advanced',items:[filter('Nested options','settings-probe-nested',[nested,{name:'Another nested preference',control:{type:'text',key:'other',defaultValue:'Other saved'}}])]}]};
  this.definitions=[
   {name:'Manual Settings draft',desc:'Synthetic plugin-owned draft; it is not saved by navigation.',render:setting=>{setting.settingEl.dataset.settingsProbeDraft='';setting.addTextArea(text=>{text.setValue(plugin.manualDraft).onChange(value=>{plugin.manualDraft=value;});text.inputEl.rows=2;});}},
   filter('First branch','settings-probe-first',[shared,sharedPage]),
   filter('Second branch','settings-probe-second',[shared,sharedPage]),
   {type:'group',heading:'More test results',items:Array.from({length:6},(_,index)=>({name:'Owned expansion '+index,desc:'Synthetic actual search result '+index,control:{type:'text',key:'expanded'+index,defaultValue:'Saved '+index}}))}
  ];
  this.addSettingTab(new ProbeTab(this.app,this));globalThis.__settingsNavigationPlugin=this;
 }
};\n`;
export const appData={settingsPopoutWindow:false,markdownAutosave:false,livePreview:false,openBehavior:'',futureSettings:{keep:['Ω',false,{decomposed:'Cafe\u0301'}]}};
export const appearanceData={theme:'moonstone',cssTheme:'',enabledCssSnippets:[],futureSettingsAppearance:{keep:['λ',null]}};
export const pluginData={target:'Saved target',other:'Other saved',futurePlugin:{keep:[true,'Ω']}};
const raw=value=>'\ufeff'+JSON.stringify(value,null,2)+'\r\n';
export const seed=[
 ['Home.md','\ufeff# Synthetic Settings validation\r\n\r\nAn unrelated saved note Ω. [[Peer]]\r\n'],
 ['Peer.md','# Synthetic peer\n\nExact Cafe\u0301 bytes remain saved.\n'],
 ['Opaque.bin','\u0000\u0001Opaque synthetic bytes Ω\r\n'],
 ['.obsidian/app.json',raw(appData)],
 ['.obsidian/appearance.json',raw(appearanceData)],
 ['.obsidian/core-plugins.json',raw(['file-explorer','command-palette','editor-status','properties'])],
 ['.obsidian/workspace.json',raw({main:{id:'settings-root',type:'split',direction:'vertical',children:[{id:'settings-tabs',type:'tabs',children:[{id:'settings-home',type:'leaf',state:{type:'markdown',state:{file:'Home.md',mode:'source',source:true}}}]}]},active:'settings-home',futureWorkspace:{keep:[false,'Ω']}})],
 ['.obsidian/community-plugins.json',raw([pluginId])],
 ['.obsidian/plugins/'+pluginId+'/manifest.json',raw({id:pluginId,name:pluginName,version:'1.0.0',minAppVersion:'1.0.0',author:'Local synthetic fixture',description:'Actual SDK Settings metadata for owned navigation/focus validation.',isDesktopOnly:false})],
 ['.obsidian/plugins/'+pluginId+'/main.js',pluginCode],
 ['.obsidian/plugins/'+pluginId+'/data.json',raw(pluginData)],
 ['.obsidian/unknown-settings-data.dat','\u0000Opaque unsupported settings bytes Ω\r\n'],
];
export const seedManifest=seed.map(([path,text])=>({path,bytes:Buffer.byteLength(text),sha256:sha(text)}));

export function makeCache(){
 const repository='slopsidian-fixtures/settings-navigation-'+randomUUID(),id='github-vault:'+encodeURIComponent(JSON.stringify([repository,'main',''])),blobs=new Map();
 const file=([path,text])=>{const bytes=Buffer.from(text),digest=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');blobs.set('blob:'+digest,{key:'blob:'+digest,base64:bytes.toString('base64'),bytes:bytes.length,sha256:sha(bytes)});return{path,repositoryPath:path,sha:digest,size:bytes.length};};
 const mount={repository,id,ref:'main',folder:'',commit:'c'.repeat(40),savedAt:Date.now(),configDir:'.obsidian',files:seed.filter(([path])=>!path.split('/').some(part=>part.startsWith('.'))).map(file),configurationFiles:seed.filter(([path])=>path.startsWith('.obsidian/')&&path.slice('.obsidian/'.length).split('/').every(part=>!part.startsWith('.'))).map(file)};
 return{repository,id,mounts:[mount],blobs:[...blobs.values()]};
}

// These functions execute only in the owned renderer after explicit runtime GO.
export function installBoundary(){
 if(globalThis.__settingsNavigationBoundary)return;
 const state=globalThis.__settingsNavigationBoundary={externalFetches:[],pickerCalls:0,clipboardCalls:[],externalOpens:[],settingsOpens:[]},fetchOriginal=globalThis.fetch,openOriginal=window.open;
 globalThis.fetch=function(input,options){const url=new URL(typeof input==='string'?input:input.url??String(input),location.href);if(['http:','https:'].includes(url.protocol)&&url.origin!==location.origin){state.externalFetches.push(url.href);throw Error('External fetch refused by synthetic Settings fixture');}return fetchOriginal.call(this,input,options);};
 Object.defineProperty(window,'showDirectoryPicker',{configurable:true,writable:true,value:()=>{state.pickerCalls++;throw Error('OS picker is forbidden in this owned Settings fixture');}});
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:Object.fromEntries(['read','readText','write','writeText'].map(name=>[name,()=>{state.clipboardCalls.push(name);throw Error('OS clipboard is forbidden in this owned Settings fixture');}]))});
 window.open=function(url,name,features){if(url==='about:blank'&&name==='slopsidian-settings'){state.settingsOpens.push({url,name});return openOriginal.call(this,url,name,features);}state.externalOpens.push(String(url));throw Error('External window is forbidden in this owned Settings fixture');};
}
export async function seedRecent(name,id){
 const handle=await(await navigator.storage.getDirectory()).getDirectoryHandle(name);if(!(handle instanceof FileSystemDirectoryHandle))throw Error('Expected actual OPFS handle');
 const request=indexedDB.open('vault-dotnet:'+new URL(document.baseURI).pathname,1);request.onupgradeneeded=()=>request.result.createObjectStore('vaults',{keyPath:'id'});
 const db=await new Promise((ok,no)=>{request.onsuccess=()=>ok(request.result);request.onerror=()=>no(request.error);});
 try{await new Promise((ok,no)=>{const tx=db.transaction('vaults','readwrite');tx.objectStore('vaults').put({id,name:'Synthetic Settings OPFS vault',handle,openedAt:Date.now(),configDir:'.obsidian'});tx.oncomplete=ok;tx.onabort=tx.onerror=()=>no(tx.error);});}finally{db.close();}
 return{id,genuineOPFS:true,pickerCalls:__settingsNavigationBoundary.pickerCalls};
}
export async function seedCache(mounts,blobs){
 const request=indexedDB.open('slopsidian-github-vault-v1',1);request.onupgradeneeded=()=>request.result.createObjectStore('entries',{keyPath:'key'});
 const db=await new Promise((ok,no)=>{request.onsuccess=()=>ok(request.result);request.onerror=()=>no(request.error);});
 try{await new Promise((ok,no)=>{const tx=db.transaction('entries','readwrite'),store=tx.objectStore('entries');for(const blob of blobs)store.put({key:blob.key,value:Uint8Array.from(atob(blob.base64),c=>c.charCodeAt(0)).buffer});for(const mount of mounts)store.put({key:'configuration-mount:'+mount.id+':'+encodeURIComponent(mount.configDir),value:mount});store.put({key:'mount:'+mounts[0].id,value:mounts[0]});tx.oncomplete=ok;tx.onabort=tx.onerror=()=>no(tx.error);});}finally{db.close();}
 return{inventories:mounts.map(mount=>({id:mount.id,configDir:mount.configDir,files:mount.files.length,configurationFiles:mount.configurationFiles.length})),blobs:blobs.length};
}
export async function opfsInventory(name){
 const root=await(await navigator.storage.getDirectory()).getDirectoryHandle(name),files=[],folders=[];
 const walk=async(directory,prefix)=>{for await(const[name,handle]of directory.entries()){const path=prefix+name;if(handle.kind==='directory'){folders.push(path);await walk(handle,path+'/');}else{const file=await handle.getFile(),bytes=await file.arrayBuffer(),sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');files.push({path,bytes:bytes.byteLength,sha256});}}};
 await walk(root,'');return{genuineOPFS:root instanceof FileSystemDirectoryHandle,files:files.sort((a,b)=>a.path.localeCompare(b.path)),folders:folders.sort()};
}
export async function cacheInventory(){
 const request=indexedDB.open('slopsidian-github-vault-v1',1),db=await new Promise((ok,no)=>{request.onsuccess=()=>ok(request.result);request.onerror=()=>no(request.error);});
 try{const rows=await new Promise((ok,no)=>{const request=db.transaction('entries').objectStore('entries').getAll();request.onsuccess=()=>ok(request.result);request.onerror=()=>no(request.error);});const result={blobs:[],records:[]};for(const row of rows){if(row.key.startsWith('blob:'))result.blobs.push({key:row.key,bytes:row.value.byteLength,sha256:[...new Uint8Array(await crypto.subtle.digest('SHA-256',row.value))].map(byte=>byte.toString(16).padStart(2,'0')).join('')});else result.records.push(row);}result.blobs.sort((a,b)=>a.key.localeCompare(b.key));result.records.sort((a,b)=>a.key.localeCompare(b.key));return result;}finally{db.close();}
}
