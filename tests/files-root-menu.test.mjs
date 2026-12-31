import assert from'node:assert/strict';
import{before,after,test}from'node:test';
import{build}from'esbuild';
import{createRequire}from'node:module';
import{mkdtemp,rm}from'node:fs/promises';
import{join,relative}from'node:path';
import{existsSync}from'node:fs';
import{root}from'./host.mjs';

let api,temporary;const saved=new Map();
class Element {
 constructor(doc){this.ownerDocument=doc;this.children=[];this.dataset={};this.events=new Map();this.attributes=new Map();this.isConnected=true;this.disabled=false;this.classList={add(){},remove(){},toggle(){}}}
 append(...items){this.children.push(...items);for(const item of items)if(item&&typeof item==='object')item.parentElement=this}
 appendChild(item){this.append(item);return item}
 replaceChildren(...items){this.children=[];this.append(...items)}
 setAttribute(k,v){this.attributes.set(k,String(v))}
 getAttribute(k){return this.attributes.get(k)??null}
 addEventListener(type,callback){const values=this.events.get(type)??[];values.push(callback);this.events.set(type,values)}
 querySelector(selector){return selector==='.file-tree'?this.tree??null:null}
 querySelectorAll(){return[]}
 closest(){return null}
 contains(node){return node===this||this.children.some(child=>child?.contains?.(node))}
 getBoundingClientRect(){return{left:10,top:20,bottom:100,width:300,height:80}}
 focus(){this.ownerDocument.activeElement=this}
 select(){} setSelectionRange(){} remove(){this.isConnected=false}
}
class InputEvent {constructor(type,values={}){Object.assign(this,{type,key:'',defaultPrevented:false,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,isComposing:false,keyCode:0,target:null},values)}preventDefault(){this.defaultPrevented=true}stopImmediatePropagation(){this.stopped=true}}
const gate=()=>{let release;const promise=new Promise(resolve=>release=resolve);return{promise,release}};
before(async()=>{
 for(const name of['document','window','Element','HTMLElement','MouseEvent','MutationObserver','rootMenuBoundary'])saved.set(name,Object.getOwnPropertyDescriptor(globalThis,name));
 globalThis.rootMenuBoundary={menus:[],notices:[],Element};
 temporary=await mkdtemp(join(root,'.runtime/files-root-menu-tests-'));const output=join(temporary,'test.cjs'),sourceRoot=process.env.SLOPSIDIAN_ROOT_MENU_SOURCE??root;
 const exports='export {FileManager} from "./client/file-manager";export {Vault,TFile,TFolder} from "./client/vault";export {FileView,TextFileView} from "./client/views";export {Events} from "./client/events";export {FileExplorerView} from "./client/file-explorer-view";export {DesktopUI} from "./client/desktop-ui";export {retireLeafMenuIntent} from "./client/leaf-menu-intent";'+(existsSync(join(sourceRoot,'client/file-menu-source.ts'))?'export {captureFileMenuSource} from "./client/file-menu-source";':'');
 await build({stdin:{contents:exports,resolveDir:sourceRoot},outfile:output,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'declared-menu-and-notice-boundaries',setup(p){
  p.onResolve({filter:/^\.\/menu$/},()=>({path:'menu',namespace:'root-menu-boundary'}));
  p.onResolve({filter:/^\.\/ui$/},()=>({path:'ui',namespace:'root-menu-boundary'}));
  p.onLoad({filter:/.*/,namespace:'root-menu-boundary'},args=>({loader:'js',resolveDir:sourceRoot,contents:args.path==='menu'?`export class Menu {constructor(){this.dom={dataset:{},ownerDocument:globalThis.document};this.items=[];this.sections=[];globalThis.rootMenuBoundary.menus.push(this)}static forEvent(e){e.preventDefault();return e.menu??=(new Menu())}setSourceGuard(g){this.current=g;return this}addSections(s){this.sections.push(...s);return this}addItem(fn){const item={dom:{dataset:{}},setTitle(v){this.title=v;return this},setIcon(v){this.icon=v;return this},setSection(v){this.section=v;return this},setDisabled(v){this.disabled=v;return this},setWarning(){return this},onClick(v){this.callback=v;return this}};fn(item);this.items.push(item);return this}hide(){}showAtPosition(){}showAtMouseEvent(){}}`:`export * from ${JSON.stringify(join(sourceRoot,'client/ui.ts').replaceAll('\\','/'))};export class Notice {constructor(text){globalThis.rootMenuBoundary.notices.push(text)}}` }));
 }}]});
 api=createRequire(import.meta.url)(output);globalThis.Element=globalThis.HTMLElement=Element;globalThis.MouseEvent=InputEvent;globalThis.MutationObserver=class{observe(){}};
});
after(async()=>{for(const[name,descriptor]of saved){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name]}if(temporary){assert.match(relative(root,temporary).replaceAll('\\','/'),/^\.runtime\/files-root-menu-tests-[^/]+$/);await rm(temporary,{recursive:true})}});

// Real FileManager/Vault identities and sequencing; menu rendering, storage acknowledgement
// and view loading are explicit boundaries. Application smoke separately exercises them.
function fixture(){
 const {Vault,FileManager,Events,FileView,FileExplorerView}=api,doc={defaultView:{closed:false}};doc.body=new Element(doc);doc.createElement=()=>new Element(doc);doc.createDocumentFragment=()=>new Element(doc);doc.getElementById=()=>host;
 globalThis.document=doc;globalThis.window=doc.defaultView;doc.defaultView.document=doc;
 const catalog={root:'root-menu-fixture',name:'Root menu fixture',files:['Peer.md','Untitled.md','Folder/Untitled.md','Folder/Untitled 1.md','binary.bin'].map(path=>({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.[^.]*$/,''),extension:path.split('.').at(-1),stat:{size:2,mtime:1,ctime:1}})),folders:['Folder','Other'],plugins:[]};
 const vault=new Vault(async()=>{});vault.setSnapshot(catalog);const records={requests:[],opens:[],renames:[],activations:[],hooks:[]},workspace=Object.assign(new Events(),{layoutReady:true,isChangingFiles:false,isChangingLayout:false,registeredViewCreators:{},sessions:new Map(),rootSplit:{},tasks:new Set()}),plugin={};
 const app={vault,workspace,changingVault:false,core:{busy:false,isEnabled:()=>true},internalPlugins:{getEnabledPluginById:()=>plugin},saveAll:()=>assert.fail('Contextual creation saved unrelated dirty owners'),notifyEditor:async()=>{}};
 const parent={children:[]},leaves=[],tree=new Element(doc),host=new Element(doc);host.tree=tree;host.append(tree);doc.body.append(host);
 const source=Object.assign(Object.create(FileExplorerView.prototype),{app,_loaded:true,tree,containerEl:host,sourceRoot:vault.rootPath,openingSelection:false,mutatingSelection:null,selectionMode:false,focusPath:'Folder',context:null});
 source.interactive=()=>!workspace.isChangingFiles&&!app.changingVault&&!app.core.busy;source.owned=()=>true;
 Object.defineProperty(source,'isLoaded',{value:true});
 const leaf={id:'source',workspace,parent,pinned:false,getRoot:()=>workspace.rootSplit,view:source,session:{dirty:true,text:'Unsaved original',undo:['before']}},active={id:'independent',session:{dirty:true,text:'Independent draft'}};source.leaf=leaf;leaves.push(leaf);parent.children.push(leaf);workspace.activeLeaf=active;
 workspace.getLeafById=id=>leaves.find(item=>item.id===id)??null;workspace.getMostRecentLeaf=()=>leaf;workspace.getGroup=entry=>entry.group??null;
 workspace.viewTypeForExtension=extension=>extension==='md'?'markdown':null;
 workspace.withFileMutation=async action=>{workspace.isChangingFiles=true;try{await workspace.mutationGate;return await action({})}finally{workspace.isChangingFiles=false}};
 workspace.track=promise=>{workspace.tasks.add(promise);promise.finally(()=>workspace.tasks.delete(promise)).catch(()=>{});return promise};
 workspace.createTab=chosen=>{const target={id:'created-'+leaves.length,workspace,parent:chosen,getRoot:()=>workspace.rootSplit,view:null};target.openFile=async(file,options)=>{records.opens.push({target,file,options});await workspace.openGate;if(workspace.openFailure)throw Error('Declared view refusal');target.view=Object.assign(Object.create(FileView.prototype),{_loaded:true,file,containerEl:new Element(doc),setEphemeralState:state=>records.renames.push({file,state})})};leaves.push(target);return target};
 workspace.setActiveLeaf=(target,options)=>{workspace.activeLeaf=target;records.activations.push({target,options})};
 workspace.on('file-menu',(...args)=>records.hooks.push(args));
 app.metadataCache={refresh:async()=>{await workspace.metadataGate},pause:async()=>{},resume(){}};
 vault.create=async(path,text)=>{records.requests.push({kind:'note',path,text});await workspace.storageGate;if(workspace.storageFailure)throw Error('Declared storage refusal');if(catalog.files.some(file=>file.path===path))throw Error('Occupied target');catalog.files.push({path,name:path.split('/').at(-1),basename:path.split('/').at(-1).replace(/\.md$/,''),extension:'md',stat:{size:0,mtime:2,ctime:2}});vault.setSnapshot(catalog);return vault.getFileByPath(path)};
 vault.createDirectory=async path=>{records.requests.push({kind:'folder',path});catalog.folders.push(path);vault.setSnapshot(catalog);return vault.getFolderByPath(path)};
 const manager=app.fileManager=new FileManager(app);globalThis.rootMenuBoundary.menus.length=0;globalThis.rootMenuBoundary.notices.length=0;
 const context=(path='/')=>{const event=new InputEvent('contextmenu',{target:tree}),origin=api.captureFileMenuSource?.(app,tree,leaf);manager.openContextMenu(path,event,origin);return event.menu};
 return{app,vault,workspace,manager,records,doc,tree,host,leaf,parent,source,active,catalog,leaves,plugin,context,folder:vault.getFolderByPath('Folder')};
}

test('root background uses the actual root file menu instead of returning without actions',()=>{
 const f=fixture(),event=new InputEvent('contextmenu',{target:f.tree});f.source.menu(event,null);const menu=event.menu;
 assert.ok(menu,'Root background has an actual shared menu');assert.equal(menu.dom.dataset.explorerRootMenu,'true');assert.equal(f.records.hooks.at(-1)[1],f.vault.getRoot());assert.ok(menu.items.some(item=>item.title==='New folder'));
});
test('folder context exposes New note in addition to its existing folder management',()=>{
 const f=fixture(),menu=f.context('Folder');assert.ok(menu.items.some(item=>item.title==='New note'),'Folder menu must offer New note');assert.ok(menu.items.some(item=>item.title==='New folder'));assert.ok(menu.items.some(item=>item.dom.dataset.fileAction==='rename'));
});
test('root excludes copy, rename and removal while still publishing exact root extension hooks',()=>{
 const f=fixture(),menu=f.context();assert.equal(f.records.hooks.at(-1)[1],f.vault.getRoot());assert.ok(menu.items.some(item=>item.dom.dataset.fileCreate==='note'));assert.ok(menu.items.some(item=>item.dom.dataset.fileAction==='folder'));
 for(const item of menu.items){assert.equal(item.dom.dataset.entryCopy,undefined);assert.ok(!['rename','trash','delete','system-trash'].includes(item.dom.dataset.fileAction))}
});
test('empty focused Files tree has Context Menu and Shift+F10 keyboard root routes',()=>{
 for(const input of[{key:'ContextMenu'},{key:'F10',shiftKey:true}]){const f=fixture();f.source.rows=()=>[];f.source.row=()=>null;const event=new InputEvent('keydown',{...input,target:f.tree});f.source.key(event);assert.equal(event.defaultPrevented,true);assert.equal(f.records.hooks.at(-1)[1],f.vault.getRoot())}
});
test('actual original-sidebar background listener and empty-tree keyboard route target the root',()=>{
 const f=fixture(),ui=Object.assign(Object.create(api.DesktopUI.prototype),{app:f.app});ui.installFileActions();
 for(const [type,values]of[['contextmenu',{}],['keydown',{key:'ContextMenu'}],['keydown',{key:'F10',shiftKey:true}]]){const event=new InputEvent(type,{...values,target:f.tree});for(const listener of f.tree.events.get(type))listener(event);assert.equal(event.defaultPrevented,true);assert.equal(f.records.hooks.at(-1)[1],f.vault.getRoot())}
});
test('contextual notes allocate a fixed available name inside the selected folder and preserve dirty owners',async()=>{
 for(const path of['/','Folder']){const f=fixture(),oldSession=f.leaf.session,peer=f.active.session,menu=f.context(path),item=menu.items.find(item=>item.dom.dataset.fileCreate==='note');await item.callback();
  const expected=path==='/'?'Untitled 1.md':'Folder/Untitled 2.md';assert.deepEqual(f.records.requests,[{kind:'note',path:expected,text:''}]);assert.equal(f.records.opens[0].file,f.vault.getFileByPath(expected));assert.deepEqual(f.records.opens[0].options,{active:false});assert.equal(f.records.opens[0].target.parent,f.parent);assert.equal(f.leaf.session,oldSession);assert.equal(f.active.session,peer);assert.equal(oldSession.dirty,true);assert.deepEqual(oldSession.undo,['before']);assert.deepEqual(f.records.renames,[{file:f.vault.getFileByPath(expected),state:{rename:'all'}}]);assert.equal(f.workspace.isChangingFiles,false);assert.equal(f.manager.batch,null);
  assert.throws(()=>item.callback(),/already used|changed/);assert.equal(f.records.requests.length,1);
 }
});
test('contextual creation ignores global new-file placement and stays in the source popup parent',async()=>{
 const f=fixture(),popupRoot={},popupParent={children:[f.leaf]};f.workspace.rootSplit=popupRoot;f.leaf.parent=popupParent;f.vault.getConfig=()=>{throw Error('Context creation consulted global placement')};
 await f.context('Folder').items.find(item=>item.dom.dataset.fileCreate==='note').callback();assert.equal(f.records.requests[0].path,'Folder/Untitled 2.md');assert.equal(f.records.opens[0].target.parent,popupParent);
});
for(const[kind,change]of Object.entries({root:f=>f.vault.rootPath='other',adapter:f=>f.vault.adapter={},vaultRoot:f=>f.vault.getRoot=()=>({}),folderRename:f=>f.folder.path='Renamed',folderIdentity:f=>f.vault.getFolderByPath=()=>null,readonly:f=>f.vault.readOnly=true,core:f=>f.app.core={busy:false,isEnabled:()=>true},plugin:f=>f.app.internalPlugins.getEnabledPluginById=()=>({}),pane:f=>f.leaf.view={},parent:f=>f.leaf.parent={},tree:f=>f.leaf.getRoot=()=>({}),pin:f=>f.leaf.pinned=true,group:f=>f.leaf.group='changed',pinRestored:f=>api.retireLeafMenuIntent(f.leaf),sourceProvider:f=>f.workspace.registeredViewCreators['file-explorer']=()=>{},noteProvider:f=>f.workspace.viewTypeForExtension=()=> 'replacement',noteCreator:f=>f.workspace.registeredViewCreators.markdown=()=>{},renamedAndRestored:f=>{const before=f.folder.path;f.folder.path='Changed';f.vault.trigger('rename',f.folder,before);f.folder.path=before},removedAndRestored:f=>f.vault.trigger('delete',f.folder),detached:f=>f.tree.isConnected=false,document:f=>f.tree.ownerDocument={},window:f=>f.doc.defaultView.closed=true})){
 test('queued contextual note refuses changed '+kind+' before any storage request',async()=>{const f=fixture(),hold=gate(),menu=f.context('Folder'),item=menu.items.find(item=>item.dom.dataset.fileCreate==='note');f.workspace.mutationGate=hold.promise;const creating=item.callback();change(f);hold.release();await assert.rejects(creating,/changed|current|loading|read-only/);assert.deepEqual(f.records.requests,[]);assert.deepEqual(f.records.opens,[])});
}
test('occupied fixed target after menu dispatch refuses without overwrite or silent renaming',async()=>{
 const f=fixture(),hold=gate();f.workspace.mutationGate=hold.promise;const creating=f.context('Folder').items.find(item=>item.dom.dataset.fileCreate==='note').callback();f.catalog.files.push({...f.catalog.files[0],path:'Folder/Untitled 2.md'});f.vault.setSnapshot(f.catalog);hold.release();await assert.rejects(creating,/Occupied/);assert.deepEqual(f.records.requests,[{kind:'note',path:'Folder/Untitled 2.md',text:''}]);assert.deepEqual(f.records.opens,[]);
});
test('acknowledged notes survive owner retirement without stealing another pane',async()=>{
 const f=fixture(),hold=gate();f.workspace.storageGate=hold.promise;const creating=f.context('Folder').items.find(item=>item.dom.dataset.fileCreate==='note').callback();while(!f.records.requests.length)await new Promise(r=>setImmediate(r));f.leaf.pinned=true;hold.release();await creating;assert.ok(f.vault.getFileByPath('Folder/Untitled 2.md'));assert.deepEqual(f.records.opens,[]);assert.equal(f.workspace.activeLeaf,f.active);assert.match(globalThis.rootMenuBoundary.notices.at(-1),/Created.*window changed/);
});
test('view refusal keeps its acknowledged created note and reports the real path',async()=>{
 const f=fixture();f.workspace.openFailure=true;await f.context('Folder').items.find(item=>item.dom.dataset.fileCreate==='note').callback();assert.ok(f.vault.getFileByPath('Folder/Untitled 2.md'));assert.equal(f.records.requests.length,1);assert.deepEqual(f.records.activations,[]);assert.match(globalThis.rootMenuBoundary.notices.at(-1),/Created 'Folder\/Untitled 2.md'.*could not open/);
});
test('source retirement during delayed view loading never activates the newly loaded pane',async()=>{
 const f=fixture(),hold=gate();f.workspace.openGate=hold.promise;const creating=f.context('Folder').items.find(item=>item.dom.dataset.fileCreate==='note').callback();while(!f.records.opens.length)await new Promise(r=>setImmediate(r));f.leaf.pinned=true;hold.release();await creating;assert.ok(f.vault.getFileByPath('Folder/Untitled 2.md'));assert.deepEqual(f.records.activations,[]);assert.deepEqual(f.records.renames,[]);
});
test('read-only root and folder menus visibly disable creation and forced note callbacks refuse',async()=>{
 for(const path of['/','Folder']){const f=fixture();f.vault.readOnly=true;const menu=f.context(path),note=menu.items.find(item=>item.dom.dataset.fileCreate==='note');assert.equal(note.disabled,true);assert.equal(menu.items.find(item=>item.dom.dataset.fileAction==='folder').disabled,true);assert.throws(()=>note.callback(),/changed|read-only/);await assert.rejects(f.manager.createContextNote(path==='/'?f.vault.getRoot():f.folder,f.leaf),/current writable/);assert.deepEqual(f.records.requests,[])}
});
test('reviewed folder creation checks its source after the workspace queue without saving dirty peers',async()=>{
 const f=fixture(),hold=gate();f.workspace.mutationGate=hold.promise;let current=true;const creating=f.manager.createFolder('Folder/Created',()=>current);current=false;hold.release();await assert.rejects(creating,/source changed/);assert.deepEqual(f.records.requests,[]);assert.equal(f.leaf.session.dirty,true);
 const created=await f.manager.createFolder('Folder/Created',()=>true);assert.equal(created.path,'Folder/Created');assert.deepEqual(f.records.requests,[{kind:'folder',path:'Folder/Created'}]);assert.equal(f.leaf.session.dirty,true);
});
