import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {root} from './host.mjs';

let temporary,api;
const probe='__slidesOwnershipPorts',priorProbe=Object.getOwnPropertyDescriptor(globalThis,probe);
before(async()=>{
  temporary=await mkdtemp(join(root,'.runtime/slides-ownership-tests-'));
  const ports=new Map([
    ['./reading',`export class ReadingView { constructor(origin,element){this.origin=origin;this.element=element;globalThis.${probe}.readers.push(this)} render(text,path){this.text=text;this.path=path;this.element.textContent=text;globalThis.${probe}.renders.push({text,path,document:this.element.ownerDocument})} clear(){this.cleared=true;return globalThis.${probe}.clearBarrier} }`],
    ['./menu',`export class Menu { constructor(doc=globalThis.document){this.dom=doc.createElement('div');this.items=[]} addItem(fill){const item={dom:{dataset:{}},setSection(v){this.section=v;return this},setTitle(v){this.title=v;return this},setIcon(v){this.icon=v;return this},onClick(v){this.callback=v;return this}};fill(item);this.items.push(item);return this} }`],
    ['./dom',`export function reportError(error){globalThis.${probe}.errors.push(error)} export function element(){throw Error('No application shell expected in a Slides unit test')}`],
    ['./icons','export function icon(){return document.createElement("svg")} export function addIcon(){} export function getIcon(){return null} export function ensureRibbonIcon(){}'],
    ['./realm',`export function activeDoc(){return globalThis.${probe}.activeDocument} export function ownerDoc(value){return value?.ownerDocument??value?.target?.ownerDocument??activeDoc()} export function activeWin(){return activeDoc().defaultView} export function ownerWin(value){return ownerDoc(value).defaultView}`],
  ]);
  const output=join(temporary,'slides.cjs');
  await build({stdin:{contents:'export {Slides,SlidePresentation} from "./client/slides";export {captureSlidesOwner,captureSlidesSource} from "./client/slides-owner";export {Events} from "./client/events";export {Scope,Keymap} from "./client/ui";export {Menu} from "./client/menu";export {TFile} from "./client/vault";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'declared-rendering-menu-and-notification-ports',setup(builder){
    builder.onResolve({filter:/^(?:\.\/(reading|menu|dom|icons|realm)|\.\/client\/menu)$/},args=>({path:args.path.replace('./client/','./'),namespace:'slides-port'}));
    builder.onLoad({filter:/.*/,namespace:'slides-port'},args=>({contents:ports.get(args.path),loader:'js'}));
  }}]});
  api=createRequire(import.meta.url)(output);
});
after(async()=>{
  if(priorProbe)Object.defineProperty(globalThis,probe,priorProbe);else delete globalThis[probe];
  if(temporary){assert.match(relative(root,temporary).replaceAll('\\','/'),/^\.runtime\/slides-ownership-tests-[^/]+$/);await rm(temporary,{recursive:true});}
});

class NodePort extends EventTarget {
  constructor(doc,tag){super();this.ownerDocument=doc;this.tagName=tag;this.children=[];this.isConnected=false;this.dataset={};this.attributes=new Map();this.classList={add(){}};this.focuses=0;}
  append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);node.adopt?.(this.ownerDocument,this.isConnected);}}
  adopt(doc,connected){this.ownerDocument=doc;this.isConnected=connected;for(const child of this.children)child.adopt?.(doc,connected);}
  setAttribute(name,value){this.attributes.set(name,value);}
  contains(node){return node===this||this.children.some(child=>child.contains?.(node));}
  showModal(){this.open=true;this.focus();}
  close(){this.open=false;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);this.adopt(this.ownerDocument,false);}
  focus(){this.focuses++;this.ownerDocument.activeElement=this;}
  closest(){return null;}
}
function documentPort(label){const doc={label,defaultView:new EventTarget(),createElement:tag=>new NodePort(doc,tag),querySelector:()=>null,getSelection:()=>null};doc.defaultView.closed=false;doc.body=new NodePort(doc,'body');doc.body.isConnected=true;doc.activeElement=doc.body;return doc;}
const flush=async()=>{for(let n=0;n<16;n++)await Promise.resolve();};
const gate=()=>{let resolve;const promise=new Promise(ok=>resolve=ok);return{promise,resolve};};

async function fixture({popup=false,readOnly=false,saved=false}={}){
  const prior=new Map(['document','window','HTMLElement'].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  const main=documentPort('main'),doc=popup?documentPort('popup'):main,ports=globalThis[probe]={errors:[],readers:[],renders:[],activeDocument:doc};
  globalThis.document=main;globalThis.window=main.defaultView;globalThis.HTMLElement=NodePort;
  const files=new Map(),commands=new Map(),queued=[],calls=[],leaves=[],groups=new Map(),vaultRoot={},tree={},parent={};let loader,enabled=true,provider,usable=true;
  const vault=Object.assign(new api.Events(),{rootPath:'slides-fixture',adapter:{},readOnly,getRoot:()=>vaultRoot,getFileByPath:path=>files.get(path)??null,cachedRead:async file=>{calls.push(['read',file.path]);return '# Saved deck\n\n---\n\nSecond slide';}});
  const file=new api.TFile(vault,{path:'Deck.md',basename:'Deck',name:'Deck.md',extension:'md',stat:{size:20,mtime:1,ctime:1}});files.set(file.path,file);
  const app={vault,changingVault:false,metadataCache:{updateOpenDocuments(){assert.fail('Presentation must not update global metadata')},getDocument(){assert.fail('Presentation must use its own source')}},scope:new api.Scope()};app.keymap=new api.Keymap(app.scope);
  if(popup)tree.surface={document:doc,isClosed:()=>doc.defaultView.closed};
  const workspace=Object.assign(new api.Events(),{app,activeLeaf:null,isChangingFiles:false,isChangingLayout:false,rootSplit:{containerEl:main.body},windows:popup?[tree]:[],registeredViewCreators:{markdown:{}},sessions:new Map(),getGroup:leaf=>groups.get(leaf)??null,getLeafById:id=>leaves.find(l=>l.id===id)??null,canUseLeaf:()=>usable,getActiveFile:()=>workspace.activeLeaf?.view.file??null,getActiveFileView:()=>workspace.activeLeaf?.view??null,getMostRecentLeaf:()=>workspace.activeLeaf});app.workspace=workspace;
  const view={file,isLoaded:true,containerEl:doc.createElement('div'),getViewType:()=> 'markdown',getViewData(){calls.push('get-data');return session.text;},focus(){calls.push('focus-view');this.containerEl.focus();}};doc.body.append(view.containerEl);
  const leaf=Object.assign(new api.Events(),{id:'source',workspace,view,parent,pinned:false,getRoot:()=>tree,isVisible:()=>true,isBusy:false});view.leaf=leaf;leaves.push(leaf);workspace.activeLeaf=leaf;
  const session={text:'# Live deck Ω\n\n---\n\nIndependent second slide',document:{version:'saved-1'},dirty:true};if(!saved)workspace.sessions.set(file.path,session);else delete view.getViewData;
  const core=Object.assign(new api.Events(),{busy:false,isEnabled:id=>id==='slides'&&enabled,getEnabledPluginById:()=>enabled?provider:null,register(_id,activate){loader=activate;},run(action){return new Promise((ok,no)=>queued.push(()=>Promise.resolve().then(action).then(ok,no)));}});app.core=core;
  app.commands={install(items){for(const item of items)commands.set(item.id,item);return()=>items.forEach(item=>commands.delete(item.id));}};
  const plugin=provider=new api.Slides(app);plugin.register(core);const dispose=await loader();
  const f={app,vault,workspace,core,plugin,file,view,leaf,session,doc,main,ports,files,commands,calls,queued,tree,parent,groups,leaves,dispose,command:commands.get('slides:start'),setEnabled:v=>enabled=v,setProvider:v=>provider=v,setUsable:v=>usable=v,
    owner:(command=false)=>api.captureSlidesOwner(plugin,file,doc,leaf,command),
    menu(target=file,candidate=leaf,document=doc){const menu=new api.Menu(document);workspace.trigger('file-menu',menu,target,'tab-header',candidate);return menu;},
    async flush(){for(const run of queued.splice(0))run();await flush();},
    async close(){await dispose();await flush();for(const[key,descriptor]of prior){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];}},
  };return f;
}

test('Slides exact command/icon and Markdown file menu register once and retire with their core generation',async()=>{
  const f=await fixture();try{assert.equal(f.command.id,'slides:start');assert.equal(f.command.name,'Start presentation');assert.equal(f.command.icon,'lucide-monitor');const menu=f.menu();assert.equal(menu.items.length,1);assert.equal(menu.items[0].section,'view');assert.equal(menu.items[0].title,'Start presentation');assert.equal(menu.items[0].icon,'lucide-monitor');await f.dispose();assert.equal(f.commands.size,0);assert.equal(f.menu().items.length,0);assert.throws(()=>menu.items[0].callback(),/changed/);}finally{await f.close();}
});
test('capability and menu composition never read/parse source, update metadata, queue, focus or save',async()=>{
  for(const readOnly of[false,true]){const f=await fixture({readOnly});try{f.view.getViewData=()=>assert.fail('Capability read source');f.vault.cachedRead=()=>assert.fail('Capability read saved source');for(let n=0;n<30;n++){assert.equal(f.command.checkCallback(true),true);assert.equal(f.menu().items.length,1);}assert.deepEqual(f.calls,[]);assert.equal(f.queued.length,0);assert.equal(f.doc.activeElement,f.doc.body);}finally{await f.close();}}
});
test('non-Markdown, folder, unloaded, busy, hidden and retired contexts offer no presentation',async()=>{
  const cases=[f=>f.file.extension='canvas',f=>f.setEnabled(false),f=>f.setProvider({}),f=>f.core.busy=true,f=>f.app.changingVault=true,f=>f.workspace.isChangingFiles=true,f=>f.workspace.isChangingLayout=true,f=>f.leaf.isBusy=true,f=>f.setUsable(false),f=>f.leaf.isVisible=()=>false,f=>f.view.isLoaded=false,f=>f.view.containerEl.isConnected=false,f=>f.doc.defaultView.closed=true];
  for(const retire of cases){const f=await fixture();try{retire(f);assert.equal(f.command.checkCallback(true),false);assert.equal(f.menu().items.length,0);assert.equal(f.queued.length,0);}finally{await f.close();}}
  const f=await fixture();try{assert.equal(f.menu({path:'Folder',extension:'md'}).items.length,0);}finally{await f.close();}
});
test('queued commands reject changed active pane, draft, source version, provider and offered window without redirection',async()=>{
  const cases=[f=>f.workspace.activeLeaf={view:f.view},f=>f.session.text+=' newer',f=>f.session.document={},f=>f.workspace.sessions.set(f.file.path,{...f.session}),f=>f.file.stat.mtime++,f=>f.file.path='Other.md',f=>f.file.parent={},f=>f.files.set(f.file.path,{...f.file}),f=>f.setProvider({}),f=>f.app.core={...f.core},f=>f.app.workspace={...f.workspace},f=>f.app.vault={...f.vault},f=>f.vault.adapter={},f=>f.vault.readOnly=true,f=>f.leaf.pinned=true,f=>f.groups.set(f.leaf,'new-group'),f=>f.leaf.parent={},f=>f.leaf.getRoot=()=>({}),f=>f.tree.surface={isClosed:()=>true},f=>f.tree.closeRequested=true,f=>f.tree.releasing=true,f=>f.doc.defaultView.closed=true,f=>f.view.containerEl.ownerDocument=f.main===f.doc?documentPort('replacement'):f.main,f=>f.workspace.registeredViewCreators.markdown={}];
  for(const retire of cases){const f=await fixture();try{assert.equal(f.command.checkCallback(false),true);retire(f);await f.flush();assert.equal(f.ports.readers.length,0);assert.equal(f.ports.errors.length,1);assert.match(f.ports.errors[0].message,/changed/);}finally{await f.close();}}
});
test('live presentation uses the exact source buffer and actual source document, including read-only popup',async()=>{
  for(const popup of[false,true]){const f=await fixture({popup,readOnly:popup});try{assert.equal(f.command.checkCallback(false),true);await f.flush();const p=f.plugin.presentation;assert.ok(p?.isLoaded);assert.equal(p.dialog.ownerDocument,f.doc);assert.equal(p.dialog.open,true);assert.equal(f.ports.renders[0].path,f.file.path);assert.match(f.ports.renders[0].text,/# Live deck Ω/);assert.equal(f.calls.filter(c=>Array.isArray(c)&&c[0]==='read').length,0);assert.equal(f.workspace.activeLeaf,f.leaf);await p.unload();assert.equal(p.dialog.isConnected,false);assert.equal(f.ports.readers[0].cleared,true);assert.deepEqual(f.ports.errors,[]);}finally{await f.close();}}
});
test('a Files target distinct from the current pane reads that real file without activating or reading the wrong draft',async()=>{
  const f=await fixture();try{const selected=new api.TFile(f.vault,{path:'Selected.md',basename:'Selected',extension:'md',stat:{size:8,mtime:1,ctime:1}});f.files.set(selected.path,selected);const menu=f.menu(selected,undefined);assert.equal(menu.items.length,1);menu.items[0].callback();await f.flush();assert.equal(f.workspace.activeLeaf,f.leaf);assert.deepEqual(f.calls.filter(Array.isArray),[['read','Selected.md']]);assert.equal(f.ports.renders[0].path,'Selected.md');assert.match(f.ports.renders[0].text,/# Saved deck/);assert.deepEqual(f.ports.errors,[]);}finally{await f.close();}
});
test('a visible inactive pane presents its own draft without changing the independent active owner',async()=>{
  const f=await fixture();try{const peer={id:'peer',view:{file:{path:'Peer.md'}}};f.workspace.activeLeaf=peer;const menu=f.menu();assert.equal(menu.items.length,1);menu.items[0].callback();await f.flush();assert.equal(f.workspace.activeLeaf,peer);assert.equal(f.ports.renders[0].path,f.file.path);assert.match(f.ports.renders[0].text,/# Live deck/);assert.deepEqual(f.ports.errors,[]);}finally{await f.close();}
});
test('file-menu document adoption opens an Explorer target in its actual popup document',async()=>{
  const f=await fixture({popup:true});try{const menu=f.menu(f.file,null,f.main);menu.dom.adopt(f.doc,false);menu.items[0].callback();await f.flush();assert.equal(f.plugin.presentation.dialog.ownerDocument,f.doc);assert.deepEqual(f.ports.errors,[]);}finally{await f.close();}
});
test('source changes during a real asynchronous saved read refuse the obsolete deck',async()=>{
  for(const retire of[f=>f.file.stat.size++,f=>f.setProvider({}),f=>f.workspace.activeLeaf={view:f.view},f=>f.doc.defaultView.closed=true]){const f=await fixture({saved:true});try{const pending=gate();f.vault.cachedRead=()=>pending.promise;f.command.checkCallback(false);await f.flush();assert.equal(f.ports.readers.length,0);retire(f);pending.resolve('# Delayed original');await flush();assert.equal(f.ports.readers.length,0);assert.equal(f.ports.errors.length,1);}finally{await f.close();}}
});
test('later presentation requests supersede queued work without creating duplicate decks or replacing its owner',async()=>{
  const f=await fixture();try{f.command.checkCallback(false);f.command.checkCallback(false);await f.flush();assert.equal(f.ports.readers.length,1);assert.equal(f.ports.errors.length,1);assert.match(f.ports.errors[0].message,/queued request changed/);assert.equal(f.plugin.presentation.dialog.open,true);}finally{await f.close();}
});
function key(doc,key,extra={}){return{key,code:key,target:doc.activeElement,defaultPrevented:false,isComposing:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...extra};}
test('actual shared keymap handles deck navigation, preserves native Tab/Enter, blocks same-document shortcuts and delegates other documents',async()=>{
  const f=await fixture({popup:true});try{let rootCalls=0;f.app.scope.register(null,null,()=>{rootCalls++;return undefined;});f.command.checkCallback(false);await f.flush();const p=f.plugin.presentation;
    for(const[keyName,index]of[['ArrowRight',1],['End',1],['Home',0],[' ',1],['PageUp',0]]){const event=key(f.doc,keyName);assert.equal(f.app.keymap.handle(event),true);assert.equal(event.defaultPrevented,true);assert.equal(p.index,index);}
    const shiftSpace=key(f.doc,' ',{shiftKey:true});f.app.keymap.handle(shiftSpace);assert.equal(p.index,0);
    for(const keyName of['Tab','Enter']){const event=key(f.doc,keyName);assert.equal(f.app.keymap.handle(event),true);assert.equal(event.defaultPrevented,false);}
    const shortcut=key(f.doc,'p',{ctrlKey:true});f.app.keymap.handle(shortcut);assert.equal(shortcut.defaultPrevented,true);assert.equal(rootCalls,0);
    f.app.keymap.handle(key(f.main,'p',{ctrlKey:true}));assert.equal(rootCalls,1);
    f.app.keymap.handle(key(f.doc,'Escape'));await flush();assert.equal(p.dialog.isConnected,false);f.app.keymap.handle(key(f.doc,'p'));assert.equal(rootCalls,2);
  }finally{await f.close();}
});
test('source/provider/window lifecycle retires the deck and clears its renderer and scope',async()=>{
  const cases=[f=>{f.workspace.activeLeaf={view:f.view};f.workspace.trigger('active-leaf-change',f.workspace.activeLeaf);},f=>{f.leaf.pinned=true;f.workspace.trigger('layout-change');},f=>{f.groups.set(f.leaf,'other');f.leaf.trigger('group-change');},f=>{f.setProvider({});f.core.trigger('changed');},f=>f.vault.trigger('delete',f.file),f=>f.doc.defaultView.dispatchEvent(new Event('pagehide'))];
  for(const retire of cases){const f=await fixture({popup:true});try{f.command.checkCallback(false);await f.flush();const p=f.plugin.presentation;retire(f);await flush();assert.equal(p.isLoaded,false);assert.equal(p.dialog.isConnected,false);assert.equal(f.ports.readers[0].cleared,true);assert.equal(f.plugin.presentation,null);assert.deepEqual(f.ports.errors,[]);}finally{await f.close();}}
});
test('Exit restores only the original connected focus in the current document and never steals another document focus',async()=>{
  for(const switched of[false,true]){const f=await fixture({popup:true});try{const before=f.doc.createElement('button');f.doc.body.append(before);before.focus();f.command.checkCallback(false);await f.flush();const p=f.plugin.presentation;if(switched)f.ports.activeDocument=f.main;await p.unload();assert.equal(before.focuses,switched?1:2);assert.equal(f.workspace.activeLeaf,f.leaf);}finally{await f.close();}}
});
test('presentation unload removes its dialog/scope promptly and waits for asynchronous renderer resource disposal',async()=>{
  const f=await fixture();try{f.command.checkCallback(false);await f.flush();const p=f.plugin.presentation,pending=gate();f.ports.clearBarrier=pending.promise;let completed=false;const unloading=p.unload().then(()=>{completed=true;});await flush();assert.equal(p.dialog.isConnected,false);assert.equal(completed,false);pending.resolve();await unloading;assert.equal(completed,true);assert.equal(f.ports.readers[0].cleared,true);}finally{await f.close();}
});
test('popup commands use the actual active file view even when most-recent-main-leaf points elsewhere',async()=>{
  const f=await fixture({popup:true});try{f.workspace.getMostRecentLeaf=()=>{assert.fail('The default most-recent lookup excludes popup windows');};f.command.checkCallback(false);await f.flush();assert.equal(f.plugin.presentation.dialog.ownerDocument,f.doc);assert.equal(f.ports.renders[0].path,f.file.path);assert.deepEqual(f.ports.errors,[]);}finally{await f.close();}
});
test('file-menu actions without a candidate pane still retire with their exact registered popup surface',async()=>{
  for(const retire of[f=>f.workspace.windows=[],f=>f.tree.surface={...f.tree.surface},f=>f.tree.closeRequested=true,f=>f.tree.releasing=true]){const f=await fixture({popup:true});try{const menu=f.menu(f.file,null);menu.items[0].callback();retire(f);await f.flush();assert.equal(f.ports.readers.length,0);assert.equal(f.ports.errors.length,1);}finally{await f.close();}}
});
test('native dialog teardown restores the captured connected DOM selection and preserves a backwards source range',async()=>{
  for(const backwards of[false,true]){const f=await fixture({popup:true});try{
    const start=f.view.containerEl,end=f.doc.createElement('span');start.append(end);const range={startContainer:start,endContainer:end,startOffset:0,endOffset:0,collapsed:!backwards,cloneRange(){return{...this};}};
    const selection={rangeCount:1,ranges:[range],anchorNode:backwards?end:start,anchorOffset:0,getRangeAt(index){return this.ranges[index];},removeAllRanges(){this.ranges=[];},addRange(value){this.ranges.push(value);},collapse(node,offset){this.collapsed={node,offset};},extend(node,offset){this.extended={node,offset};}};f.doc.getSelection=()=>selection;
    f.command.checkCallback(false);await f.flush();const p=f.plugin.presentation;p.dialog.close=function(){this.open=false;selection.ranges=[{...range,startOffset:483,endOffset:483}];};await p.unload();assert.equal(selection.ranges[0].startOffset,0);assert.equal(selection.ranges[0].endOffset,0);if(backwards){assert.deepEqual(selection.collapsed,{node:end,offset:0});assert.deepEqual(selection.extended,{node:start,offset:0});}
  }finally{await f.close();}}
});
test('queued source witnesses retire when the editor, CodeMirror document or deliberate caret selection changes',async()=>{
  const selection=value=>({value,eq(other){return this.value===other?.value;}});
  for(const retire of[f=>f.view.editor={},f=>f.view.editor.cm={},f=>f.view.editor.cm.state={...f.view.editor.cm.state,doc:{}},f=>f.view.editor.cm.state={...f.view.editor.cm.state,selection:selection(3)}]){const f=await fixture();try{f.view.editor={cm:{state:{doc:{},selection:selection(0)}}};assert.equal(f.command.checkCallback(false),true);retire(f);await f.flush();assert.equal(f.ports.readers.length,0);assert.equal(f.ports.errors.length,1);assert.match(f.ports.errors[0].message,/source.*changed/);}finally{await f.close();}}
});
