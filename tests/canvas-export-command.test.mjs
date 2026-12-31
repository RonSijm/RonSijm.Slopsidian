import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {root} from './host.mjs';

let temporary,api;
const probe='__canvasExportCommandErrors',oldProbe=Object.getOwnPropertyDescriptor(globalThis,probe);
before(async()=>{
  temporary=await mkdtemp(join(root,'.runtime/canvas-export-command-tests-'));
  const ports=new Map([
    ['./reading','export class ReadingView {}'],['./views','export class TextFileView { onPaneMenu(){} }'],['./menu','export class Menu {}'],
    ['./view-panel','export class ResponsiveViewPanel {}'],['./icons','export function iconButton(){return{dataset:{},remove(){}}}'],
    ['./dom',`export function reportError(error){globalThis.${probe}.push(error)}`],['./vault','export class TFile {}'],['./ui','export class Modal {} export class Notice {}'],
  ]);
  const output=join(temporary,'command.cjs');
  await build({stdin:{contents:'export {Canvases,CanvasView,CanvasBoard} from "./client/canvas";export {CanvasJumpModal} from "./client/canvas-jump-modal";export {captureCanvasJump} from "./client/canvas-jump";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'cjs',logLevel:'silent',plugins:[{name:'declared-view-and-notification-ports',setup(builder){
    builder.onResolve({filter:/^\.\/(reading|views|menu|view-panel|icons|dom|vault|ui)$/},args=>({path:args.path,namespace:'canvas-command-port'}));
    builder.onLoad({filter:/.*/,namespace:'canvas-command-port'},args=>({contents:ports.get(args.path),loader:'js'}));
  }}]});
  api=createRequire(import.meta.url)(output);
});
after(async()=>{
  if(oldProbe)Object.defineProperty(globalThis,probe,oldProbe);else delete globalThis[probe];
  if(temporary){assert.match(relative(root,temporary).replaceAll('\\','/'),/^\.runtime\/canvas-export-command-tests-[^/]+$/);await rm(temporary,{recursive:true})}
});

// Production registration/capability/authority; scheduler, notification and final
// dialog opening are declared recording ports. Hidden app runs use the real ones.
async function fixture(){
  const previous=Object.getOwnPropertyDescriptor(globalThis,'document'),errors=globalThis[probe]=[],commands=new Map(),queued=[],calls=[],events=[];
  globalThis.document={getElementById:()=>({append(){events.push('ribbon')}})};
  const state={active:true,visible:true,usable:true,enabled:true,busy:false,draft:'dirty'},vaultRoot={},tree={},parent={},doc={defaultView:{closed:false}};
  const file={path:'Board.canvas',basename:'Board'},model={text:'known unsaved Canvas',data:{nodes:[{id:'a',type:'text',text:'Literal selected card',x:0,y:0,width:200,height:100}]}},leaf={id:'canvas-owner',pinned:false,parent,getRoot:()=>tree,isVisible:()=>state.visible};
  const vault={rootPath:'canvas-command-vault',adapter:{},readOnly:false,getRoot:()=>vaultRoot,getFileByPath:path=>path===file.path?file:null};file.vault=vault;
  const view=Object.assign(Object.create(api.CanvasView.prototype),{leaf,file,containerEl:{ownerDocument:doc,isConnected:true},contentEl:{isConnected:true},captureDraft:()=>({root:vault.rootPath,path:file.path,provider:'core:canvas',state:state.draft})});Object.defineProperty(view,'isLoaded',{value:true,writable:true});leaf.view=view;
  const workspace={activeLeaf:leaf,isChangingFiles:false,isChangingLayout:false,getLeafById:id=>id===leaf.id?leaf:null,getGroup:target=>target.group??null,canUseLeaf:()=>state.usable,getActiveViewOfType:Type=>state.active&&view instanceof Type?view:null,registerExtensions(){events.push('extensions');return()=>events.push('remove extensions')}};leaf.workspace=workspace;
  let loader;
  const core={get busy(){return state.busy},isEnabled:()=>state.enabled,getEnabledPluginById:()=>state.enabled?state.plugin:null,register(_id,activate){loader=activate},async installViews(){return async()=>{state.enabled=false;events.push('remove views')}},run(action){return new Promise((ok,no)=>queued.push(()=>Promise.resolve().then(action).then(ok,no)))}};
  const app={vault,workspace,core,changingVault:false,commands:{
    install(items){
      for(const item of items)commands.set(item.id,item);
      return()=>{items.forEach(item=>commands.delete(item.id));events.push('remove commands')};
    },
  }};
  const plugin=new api.Canvases(app);state.plugin=plugin;Object.assign(view,{app,plugin});
  const board=Object.assign(Object.create(api.CanvasBoard.prototype),{view,document:model,loadedPath:file.path,loadedRoot:vault.rootPath,disposed:false,drag:null,generation:1,revision:1,selection:new Set(['a']),exportImage(format,current){assert.equal(current(),true);calls.push({format,view,document:doc,current})}});view.canvas=board;
  plugin.register(core);const dispose=await loader(),command=commands.get('canvas:export-as-image');
  return{app,vault,workspace,core,plugin,view,board,file,leaf,model,doc,state,commands,command,calls,errors,events,queued,dispose,
    async flush(){for(const run of queued.splice(0))run();await new Promise(resolve=>setImmediate(resolve))},
    async close(){await dispose();if(previous)Object.defineProperty(globalThis,'document',previous);else delete globalThis.document}};
}

test('Canvas image command registers its exact identity and core-owned unload removes it',async()=>{
  const f=await fixture();try{assert.equal(f.command.id,'canvas:export-as-image');assert.equal(f.command.name,'Export as image');assert.equal(f.command.icon,'lucide-image');assert.equal(f.command.hotkeys,undefined);assert.equal(f.commands.has('canvas:jump-to-card'),true);await f.dispose();assert.equal(f.commands.size,0);assert.ok(f.events.includes('remove extensions'));assert.ok(f.events.includes('remove views'))}finally{await f.close()}
});

test('repeated writable/read-only capability checks never enumerate a scene, queue, focus or export',async()=>{
  const f=await fixture();try{
    const nodes=new Proxy([{}],{get(target,key){if(key!=='length')assert.fail('Capability enumerated Canvas cards');return target.length}});
    f.model.data=new Proxy({nodes},{get(target,key){assert.equal(key,'nodes');return target.nodes}});
    for(const readOnly of[false,true]){f.vault.readOnly=readOnly;for(let n=0;n<40;n++)assert.equal(f.command.checkCallback(true),true)}
    assert.deepEqual(f.calls,[]);assert.equal(f.queued.length,0);assert.deepEqual(f.errors,[]);
  }finally{await f.close()}
});

test('registration captures PNG and its original main or popup document before scheduling',async()=>{
  for(const popup of[false,true]){const f=await fixture();try{f.doc.popup=popup;f.vault.readOnly=popup;assert.equal(f.command.checkCallback(false),true);assert.equal(f.calls.length,0);assert.equal(f.queued.length,1);await f.flush();assert.equal(f.calls.length,1);assert.equal(f.calls[0].format,'png');assert.equal(f.calls[0].view,f.view);assert.equal(f.calls[0].document,f.doc);assert.equal(f.calls[0].current(),true);assert.deepEqual(f.errors,[])}finally{await f.close()}}
});

test('inactive, hidden, empty, unloaded, unavailable and replaced providers refuse capability without scheduling',async()=>{
  const cases=[f=>f.state.active=false,f=>f.state.visible=false,f=>f.state.usable=false,f=>f.model.data.nodes=[],f=>f.view.isLoaded=false,f=>f.view.contentEl.isConnected=false,f=>f.view.containerEl.isConnected=false,f=>f.state.enabled=false,f=>f.state.plugin={},f=>f.state.busy=true,f=>f.app.changingVault=true,f=>f.workspace.isChangingFiles=true,f=>f.workspace.isChangingLayout=true,f=>f.state.draft='conflict',f=>f.doc.defaultView.closed=true];
  for(const retire of cases){const f=await fixture();try{retire(f);assert.equal(f.command.checkCallback(true),false);assert.equal(f.command.checkCallback(false),false);assert.deepEqual(f.calls,[]);assert.equal(f.queued.length,0);assert.deepEqual(f.errors,[])}finally{await f.close()}}
});

test('queued invocation refuses retired scene/file/provider/window/pin/group owners instead of redirecting',async()=>{
  const cases=[f=>f.state.active=false,f=>f.state.visible=false,f=>f.state.usable=false,f=>f.app.workspace={...f.workspace},f=>f.app.vault={...f.vault},f=>f.vault.rootPath='other-root',f=>f.vault.adapter={},f=>f.vault.readOnly=true,f=>f.view.file={...f.file},f=>f.file.path='Other.canvas',f=>f.vault.getFileByPath=()=>({...f.file}),f=>f.leaf.view={},f=>f.leaf.parent={},f=>f.leaf.pinned=true,f=>f.leaf.group='changed',f=>f.leaf.getRoot=()=>({}),f=>f.view.containerEl.ownerDocument={defaultView:{closed:false}},f=>f.doc.defaultView.closed=true,f=>f.app.changingVault=true,f=>f.workspace.isChangingFiles=true,f=>f.state.enabled=false,f=>f.state.plugin={},f=>f.app.core={...f.core},f=>f.model.text+=' changed',f=>f.board.revision++,f=>f.board.generation++,f=>f.board.selection.add('other'),f=>f.board.disposed=true,f=>f.board.drag={},f=>f.view.canvas={}];
  for(const retire of cases){const f=await fixture();try{assert.equal(f.command.checkCallback(false),true);retire(f);await f.flush();assert.deepEqual(f.calls,[]);assert.equal(f.errors.length,1);assert.match(f.errors[0].message,/Canvas changed|image action.*changed/)}finally{await f.close()}}
});

test('unloading the core after scheduling retires the captured invocation and cannot reopen export',async()=>{
  const f=await fixture();try{assert.equal(f.command.checkCallback(false),true);await f.dispose();await f.flush();assert.deepEqual(f.calls,[]);assert.equal(f.errors.length,1);assert.equal(f.command.checkCallback(true),false);assert.equal(f.commands.size,0)}finally{await f.close()}
});

test('shared pane/command export authority retires an open review when its provider changes',async()=>{
  const f=await fixture();try{const action=f.view.createImageExportAction();assert.equal(action.enabled,true);action.run();const current=f.calls[0].current;assert.equal(current(),true);f.state.plugin={};assert.equal(current(),false);assert.equal(f.view.createImageExportAction().enabled,false);assert.throws(()=>action.run(),/image action.*changed/)}finally{await f.close()}
});

const selectionCommands=[['canvas:jump-to-group','Jump to group','lucide-move'],['canvas:convert-to-file','Convert to file...','lucide-file-input']];
function selectionPorts(f){
  f.board.jump=(groupsOnly,current)=>{assert.equal(current(),true);f.calls.push({kind:'group',groupsOnly,current})};
  f.board.convertTextCard=current=>{assert.equal(current(),true);f.calls.push({kind:'convert',current})};
}
test('both selection commands use exact reference metadata and unload with their core',async()=>{
  const f=await fixture();try{for(const[id,name,icon]of selectionCommands){const c=f.commands.get(id);assert.equal(c.name,name);assert.equal(c.icon,icon);assert.equal(c.hotkeys,undefined)}assert.deepEqual(f.commands.get('canvas:jump-to-card').hotkeys,[{modifiers:['Mod'],key:'f'}]);await f.dispose();for(const[id]of selectionCommands)assert.equal(f.commands.has(id),false)}finally{await f.close()}
});

test('group capability does not traverse cards and remains available on an empty read-only Canvas',async()=>{
  const f=await fixture();try{const c=f.commands.get('canvas:jump-to-group');f.model.data=new Proxy({},{get(){assert.fail('Group capability inspected or cloned the scene')}});for(const readOnly of[false,true]){f.vault.readOnly=readOnly;for(let n=0;n<40;n++)assert.equal(c.checkCallback(true),true)}f.model.data={nodes:[]};assert.equal(c.checkCallback(true),true);assert.equal(f.queued.length,0);assert.deepEqual(f.calls,[]);assert.deepEqual(f.errors,[])}finally{await f.close()}
});

test('conversion capability needs exactly one writable supported text card and performs no preparation',async()=>{
  const changes=[f=>f.board.selection.clear(),f=>f.board.selection.add('b'),f=>f.board.selection=new Set(['missing']),f=>f.model.data.nodes[0].type='file',f=>f.model.data.nodes[0].type='link',f=>f.model.data.nodes[0].type='group',f=>f.model.data.nodes[0].text=null,f=>f.model.data.nodes[0].text='x'.repeat(262145),f=>f.vault.readOnly=true,f=>f.view.isReadOnlyForMutation=true];
  for(const change of changes){const f=await fixture();try{const c=f.commands.get('canvas:convert-to-file');assert.equal(c.checkCallback(true),true);change(f);assert.equal(c.checkCallback(true),false);assert.equal(c.checkCallback(false),false);assert.equal(f.queued.length,0);assert.deepEqual(f.calls,[])}finally{await f.close()}}
});

test('scheduled selection commands invoke their captured existing workflow and group-only mode',async()=>{
  for(const[id]of selectionCommands){const f=await fixture();try{selectionPorts(f);assert.equal(f.commands.get(id).checkCallback(false),true);assert.deepEqual(f.calls,[]);await f.flush();assert.equal(f.calls.length,1);assert.equal(f.calls[0].kind,id.includes('jump')?'group':'convert');if(id.includes('jump'))assert.equal(f.calls[0].groupsOnly,true);assert.equal(f.calls[0].current(),true);assert.deepEqual(f.errors,[])}finally{await f.close()}}
});

test('both queued commands refuse changed view/selection/file/provider/pin/group/window owners',async()=>{
  const changes=[f=>f.state.active=false,f=>f.state.visible=false,f=>f.state.usable=false,f=>f.leaf.isBusy=true,f=>f.app.workspace={...f.workspace},f=>f.vault.rootPath='other',f=>f.vault.adapter={},f=>f.view.file={...f.file},f=>f.file.path='Renamed.canvas',f=>f.leaf.view={},f=>f.leaf.parent={},f=>f.leaf.pinned=true,f=>f.leaf.group='new',f=>f.doc.defaultView.closed=true,f=>f.view.containerEl.ownerDocument={defaultView:{closed:false}},f=>f.state.enabled=false,f=>f.state.plugin={},f=>f.app.changingVault=true,f=>f.workspace.isChangingFiles=true,f=>f.workspace.isChangingLayout=true,f=>f.model.text+=' changed',f=>f.board.revision++,f=>f.board.generation++,f=>f.board.selection.add('b'),f=>f.view.canvas={}];
  for(const[id]of selectionCommands)for(const change of changes){const f=await fixture();try{selectionPorts(f);assert.equal(f.commands.get(id).checkCallback(false),true);change(f);await f.flush();assert.deepEqual(f.calls,[]);assert.equal(f.errors.length,1);assert.match(f.errors[0].message,/active Canvas changed|Canvas command.*changed/)}finally{await f.close()}}
});

test('only conversion can cross its own acknowledged file mutation barrier',async()=>{
  for(const[id]of selectionCommands){const f=await fixture();try{selectionPorts(f);assert.equal(f.commands.get(id).checkCallback(false),true);await f.flush();const current=f.calls[0].current;f.workspace.isChangingFiles=true;f.workspace.canUseLeaf=()=>false;assert.equal(current(),false);assert.equal(current(true),id.includes('convert'));assert.equal(f.commands.get(id).checkCallback(true),false);assert.equal(f.queued.length,0)}finally{await f.close()}}
});

test('conversion own-mutation authority still refuses retired windows, providers, layout and busy owners',async()=>{
  for(const change of[f=>f.doc.defaultView.closed=true,f=>f.state.plugin={},f=>f.workspace.isChangingLayout=true,f=>f.leaf.isBusy=true,f=>f.leaf.pinned=true,f=>f.vault.adapter={}]){const f=await fixture();try{selectionPorts(f);f.commands.get('canvas:convert-to-file').checkCallback(false);await f.flush();const current=f.calls[0].current;f.workspace.isChangingFiles=true;f.workspace.canUseLeaf=()=>false;assert.equal(current(true),true);change(f);assert.equal(current(true),false)}finally{await f.close()}}
});

test('open source-command authority retires for requested or releasing popup windows',async()=>{
  for(const property of['closeRequested','releasing']){const f=await fixture();try{const tree={surface:{isClosed:()=>false}},c=f.commands.get('canvas:convert-to-file');f.leaf.getRoot=()=>tree;selectionPorts(f);c.checkCallback(false);await f.flush();const current=f.calls[0].current;assert.equal(current(),true);tree[property]=true;assert.equal(current(),false)}finally{await f.close()}}
});

test('group-only results cannot expose text cards through a forged type filter',async()=>{
  const f=await fixture();try{
    globalThis.document.createElement=()=>({value:'',textContent:''});
    const node=(id,type,label)=>({id,type,label,text:label,x:0,y:0,width:200,height:100}),choices=api.captureCanvasJump([node('a','text','Planning card'),node('g','group','Planning'),node('u','group',''),node('g2','group','Planning')]),options=[];
    const modal=Object.assign(Object.create(api.CanvasJumpModal.prototype),{groupsOnly:true,choices,isOpen:true,retired:false,containerEl:{isConnected:true},authority:{current:()=>true},search:{value:''},kind:{value:'all'},results:{value:'',replaceChildren(){options.length=0},append(o){options.push(o)}},status:{},error:{},action:{},visible:[]});
    modal.refresh();assert.deepEqual(new Set(options.map(o=>o.value)),new Set(['g','u','g2']));assert.deepEqual(options.filter(o=>o.value!=='u').map(o=>o.value),['g','g2']);assert.match(options.find(o=>o.value==='u').textContent,/Untitled group/);assert.equal(modal.status.textContent,'3 matching groups.');modal.kind.value='Text card';modal.search.value='Planning';modal.refresh();assert.deepEqual(options.map(o=>o.value),['g','g2']);assert.equal(modal.action.disabled,false);
    modal.search.value='absent';modal.refresh();assert.equal(modal.status.textContent,'No matching groups.');assert.equal(modal.action.disabled,true);
  }finally{await f.close()}
});

test('group navigation refuses a forged non-group before selection or camera can change',async()=>{
  const f=await fixture();try{const before=JSON.stringify([...f.board.selection]);assert.throws(()=>f.board.jumpToCard('a',()=>true,true),/current Canvas group/);assert.equal(JSON.stringify([...f.board.selection]),before);assert.equal(f.model.text,'known unsaved Canvas')}finally{await f.close()}
});

test('a captured conversion command action is single use and cannot replay a writer',async()=>{
  const f=await fixture();try{selectionPorts(f);const action=f.view.createSelectionCommandAction('convert-to-file');assert.equal(action.enabled,true);action.run();assert.equal(f.calls.length,1);assert.throws(()=>action.run(),/Canvas command.*changed/);assert.equal(f.calls.length,1)}finally{await f.close()}
});
