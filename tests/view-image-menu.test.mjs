import assert from "node:assert/strict";
import {after,before,test} from "node:test";
import {build} from "esbuild";
import {createRequire} from "node:module";
import {mkdtemp,rm} from "node:fs/promises";
import {join,relative} from "node:path";
import {root} from "./host.mjs";
let temporary,api,caller;
const probeKey="__viewImageCallerBoundary",originalProbe=Object.getOwnPropertyDescriptor(globalThis,probeKey);
before(async()=>{
  temporary=await mkdtemp(join(root,".runtime/view-image-menu-tests-"));const output=join(temporary,"menus.cjs");
  await build({stdin:{contents:'export {GraphView,LocalGraphView,GraphPane} from "./client/graph";export {CanvasView,CanvasBoard} from "./client/canvas";export {createViewImageAction} from "./client/view-image-menu";',resolveDir:root},outfile:output,bundle:true,platform:"node",format:"cjs",logLevel:"silent"});
  api=createRequire(import.meta.url)(output);
  const callerOutput=join(temporary,"caller.cjs");
  await build({entryPoints:[join(root,"client/graph.ts")],outfile:callerOutput,bundle:true,platform:"node",format:"cjs",logLevel:"silent",plugins:[{name:"declared-screenshot-caller-ports",setup(builder){
    builder.onResolve({filter:/^\.\/(graph-screenshot|ui)$/},args=>args.importer.replaceAll("\\","/").endsWith("/client/graph.ts")?{path:args.path,namespace:"caller-port"}:undefined);
    builder.onLoad({filter:/.*/,namespace:"caller-port"},args=>({loader:"js",contents:args.path==="./ui"?`export class Notice{constructor(message){globalThis.${probeKey}.notices.push(message)}}`:`export const canCopyGraphScreenshot=()=>true;export const copyGraphScreenshot=(surface,options)=>globalThis.${probeKey}.copy(surface,options);`}));
  }}]});caller=createRequire(import.meta.url)(callerOutput);
});
after(async()=>{if(originalProbe)Object.defineProperty(globalThis,probeKey,originalProbe);else delete globalThis[probeKey];if(temporary){assert.match(relative(root,temporary).replaceAll("\\","/"),/^\.runtime\/view-image-menu-tests-[^/]+$/);await rm(temporary,{recursive:true})}});
class MenuFixture{
  items=[];
  addItem(build){const item={dom:{dataset:{}},disabled:false,setTitle(v){this.title=v;return this},setIcon(v){this.icon=v;return this},setSection(v){this.section=v;return this},setDisabled(v){this.disabled=v;return this},setWarning(){return this},onClick(v){this.callback=v;return this}};build(item);this.items.push(item);return this}
  row(title){const matches=this.items.filter(row=>row.title===title);assert.equal(matches.length,1,title);return matches[0]}
}
// Real pane/menu ownership code; clipboard encoding and export-dialog opening
// are recording boundaries. Actual PNG pixels and modal ownership run separately.
function fixture(kind="graph"){
  const Type={graph:api.GraphView,localgraph:api.LocalGraphView,canvas:api.CanvasView}[kind],view=Object.create(Type.prototype),calls=[],tree={},parent={children:[]},vaultRoot={};
  const document={body:{classList:{contains:()=>true}},defaultView:{closed:false,devicePixelRatio:1,navigator:{clipboard:{write:async()=>{}}},ClipboardItem:class{static supports(){return true}}}};
  const file=kind==="graph"?null:{path:kind==="canvas"?"Board.canvas":"Center.md"};
  const vault={rootPath:"menu-vault",adapter:{},readOnly:false,getRoot:()=>vaultRoot,getFileByPath:path=>file&&path===file.path?file:null};if(file)file.vault=vault;
  const workspace={isChangingFiles:false,isChangingLayout:false,canUseLeaf:()=>true,getGroup:leaf=>leaf.group??null,getLeafById:id=>id===leaf.id?leaf:null,track:promise=>promise,trigger(){},setActiveLeaf(){assert.fail("Image menu copied or exported by selecting a different pane")},rootSplit:tree,leftSplit:{},rightSplit:{},activeLeaf:{id:"independent-peer"}};
  const plugin={},app={vault,workspace,changingVault:false,core:{busy:false,isEnabled:()=>true,getEnabledPluginById:()=>plugin},appearance:{},fileManager:{editDialog(){assert.fail("An image action opened a file writer")}}};workspace.app=app;
  const leaf={id:"offered-pane",workspace,parent,view,pinned:false,getRoot:()=>tree};parent.children.push(leaf);
  Object.assign(view,{app,leaf,plugin,containerEl:{ownerDocument:document,isConnected:true},file});Object.defineProperty(view,"isLoaded",{value:true,writable:true});
  let boardRevision=1;
  const board={imageExportCurrent:()=>{const revision=boardRevision;return()=>revision===boardRevision},exportImage:(format,current)=>{assert.equal(current(),true);calls.push({kind:"canvas",format})}};
  view.canvas=board;
  const pane=Object.assign(Object.create(api.GraphPane.prototype),{view,graphs:{id:"graph",generation:1},controlsRoot:vault.rootPath,sceneRevision:1,screenshotReady:true,screenshotJob:null,disposed:false,drag:null,
    surface:{ownerDocument:document,isConnected:true,getBoundingClientRect:()=>({width:320,height:200})},copyScreenshot:async current=>{assert.equal(current(),true);calls.push({kind:"graph",view})}});
  view.pane=pane;
  view.graphs=pane.graphs;
  const open=()=>{const menu=new MenuFixture();view.onPaneMenu(menu,"more-options");return menu};
  return{kind,app,workspace,vault,view,pane,leaf,parent,tree,document,file,board,calls,open,changeBoard:()=>{boardRevision++}};
}
for(const kind of ["graph","localgraph","canvas"])test(`${kind} contextual image action keeps its offered owner and paints its actual row`,async()=>{
  const f=fixture(kind),active=f.workspace.activeLeaf,title=kind==="canvas"?"Export as image":"Copy screenshot",row=f.open().row(title);
  assert.equal(row.disabled,false);assert.equal(row.section,"action");assert.equal(row.icon,"lucide-image");assert.equal(row.dom.dataset[kind==="canvas"?"canvasPaneExport":"graphScreenshot"],kind==="canvas"?"image":"copy");
  await row.callback();assert.equal(f.workspace.activeLeaf,active);assert.equal(f.calls.length,1);if(kind==="canvas")assert.equal(f.calls[0].format,"png");else assert.equal(f.calls[0].view,f.view);
  assert.throws(()=>row.callback(),/image action.*changed/);assert.equal(f.calls.length,1);
});

test("read-only graph, local graph and Canvas exports remain available without a file writer",async()=>{
  for(const kind of ["graph","localgraph","canvas"]){const f=fixture(kind);f.vault.readOnly=true;const row=f.open().row(kind==="canvas"?"Export as image":"Copy screenshot");assert.equal(row.disabled,false);await row.callback();assert.equal(f.calls.length,1)}
});

test("retained image actions reject vault, adapter, file, provider and pane replacement before dispatch",()=>{
  for(const kind of ["graph","localgraph","canvas"])for(const change of [f=>f.app.vault={},f=>f.app.workspace={},f=>f.app.core={busy:false},f=>f.vault.rootPath="later",f=>f.vault.adapter={},f=>f.vault.getRoot=()=>({}),f=>f.vault.readOnly=true,f=>f.view.isLoaded=false,f=>f.view.containerEl.isConnected=false,f=>f.view.containerEl.ownerDocument={},f=>f.document.defaultView.closed=true,f=>f.leaf.view={},f=>f.leaf.parent={},f=>f.leaf.getRoot=()=>({}),f=>f.leaf.pinned=true,f=>f.leaf.group="later",f=>f.workspace.getLeafById=()=>null,f=>f.app.core.busy=true,f=>f.app.changingVault=true,f=>f.workspace.isChangingFiles=true,f=>f.workspace.isChangingLayout=true]){
    const f=fixture(kind),row=f.open().row(kind==="canvas"?"Export as image":"Copy screenshot");change(f);assert.throws(()=>row.callback(),/image action.*changed/,kind);assert.deepEqual(f.calls,[]);
  }
  for(const kind of ["localgraph","canvas"])for(const change of [f=>f.file.path="Moved.md",f=>f.view.file={...f.file},f=>f.vault.getFileByPath=()=>({...f.file})]){const f=fixture(kind),row=f.open().row(kind==="canvas"?"Export as image":"Copy screenshot");change(f);assert.throws(()=>row.callback(),/image action.*changed/);assert.deepEqual(f.calls,[])}
});

test("graph rows disable missing renderers, pending copies, drag, hidden geometry and unavailable PNG clipboard",()=>{
  for(const change of [f=>f.pane.screenshotReady=false,f=>f.pane.disposed=true,f=>f.pane.screenshotJob={},f=>f.pane.drag={},f=>f.pane.surface.isConnected=false,f=>f.pane.surface.getBoundingClientRect=()=>({width:0,height:0}),f=>f.document.defaultView.navigator.clipboard=null,f=>f.document.defaultView.ClipboardItem.supports=()=>false]){
    const f=fixture();change(f);assert.equal(f.open().row("Copy screenshot").disabled,true);assert.deepEqual(f.calls,[]);
  }
  for(const kind of ["graph","localgraph"]){const f=fixture(kind);f.view.pane=null;assert.equal(f.open().row("Copy screenshot").disabled,true)}
});

test("closing panes and popup windows retire image callbacks before rendering or export",()=>{
  for(const kind of ["graph","localgraph","canvas"]){const f=fixture(kind),row=f.open().row(kind==="canvas"?"Export as image":"Copy screenshot");f.workspace.canUseLeaf=()=>false;assert.throws(()=>row.callback(),/image action.*changed/);assert.deepEqual(f.calls,[]);assert.equal(f.open().row(kind==="canvas"?"Export as image":"Copy screenshot").disabled,true)}
});

test("renderer/provider replacement or Canvas selection change retires an offered action",()=>{
  for(const change of [f=>f.view.pane={},f=>f.pane.graphs={...f.pane.graphs},f=>f.app.core.isEnabled=()=>false]){const f=fixture(),row=f.open().row("Copy screenshot");change(f);assert.throws(()=>row.callback(),/image action.*changed/);assert.deepEqual(f.calls,[])}
  const c=fixture("canvas"),row=c.open().row("Export as image");c.changeBoard();assert.throws(()=>row.callback(),/image action.*changed/);assert.deepEqual(c.calls,[]);
});

test("a same-owner redraw or theme update while its menu is open captures the current renderer on activation",async()=>{
  for(const change of [f=>f.pane.sceneRevision++,f=>f.pane.graphs.generation++,f=>f.app.appearance={},f=>f.document.body.classList.contains=()=>false]){const f=fixture(),row=f.open().row("Copy screenshot"),active=f.workspace.activeLeaf;change(f);await row.callback();assert.equal(f.calls.length,1);assert.equal(f.workspace.activeLeaf,active)}
});

test("an already rendered partial graph is copyable without requiring its complete-index export witness",async()=>{
  const f=fixture();f.pane.sourceCurrent=()=>false;f.pane.status={dataset:{graphComplete:"false"}};f.app.metadataCache=new Proxy({},{get(){assert.fail("Screenshot capture requested metadata or fetched a missing note")}});
  await f.open().row("Copy screenshot").callback();assert.equal(f.calls.length,1);
});

test("image ownership remains observable during an asynchronous action without treating its own work as a transition",async()=>{
  const f=fixture(),gate={};gate.promise=new Promise(resolve=>{gate.release=resolve});let witness;
  const action=api.createViewImageAction(f.view,()=>true,async current=>{witness=current;await gate.promise;return current()});const running=action.run();assert.equal(witness(),true);f.leaf.parent={};assert.equal(witness(),false);gate.release();assert.equal(await running,false);
});

// Real GraphPane caller and invalidation; only encoding/platform acknowledgement
// and Notice rendering are declared ports. In particular, error UI affects the
// actual viewport height and must remain until the clicked frame is frozen.
test("retrying a screenshot keeps its error geometry until platform acknowledgement",async()=>{
  const f=fixture(),notices=[];f.pane.error={textContent:"Earlier clipboard error"};let release;
  globalThis[probeKey]={notices,copy:async(surface,options)=>{assert.equal(surface,f.pane.surface);assert.equal(options.current(),true);assert.equal(f.pane.error.textContent,"Earlier clipboard error");return new Promise(resolve=>{release=resolve})}};
  const pending=caller.GraphPane.prototype.copyScreenshot.call(f.pane,()=>true);assert.equal(f.pane.error.textContent,"Earlier clipboard error");assert.ok(f.pane.screenshotJob);release({copied:true,sourceCurrent:true});await pending;
  assert.equal(f.pane.error.textContent,"");assert.equal(f.pane.screenshotJob,null);assert.deepEqual(notices,["Screenshot copied to the clipboard."]);
});

test("a same-owner redraw leaves its frozen copy running and preserves a newer error after late acknowledgement",async()=>{
  const f=fixture(),notices=[];f.pane.error={textContent:"Earlier"};let release;
  globalThis[probeKey]={notices,copy:()=>new Promise(resolve=>{release=resolve})};
  const pending=caller.GraphPane.prototype.copyScreenshot.call(f.pane,()=>true),job=f.pane.screenshotJob;caller.GraphPane.prototype.invalidateExport.call(f.pane);assert.equal(job.signal.aborted,false);f.pane.error.textContent="New scene error";release({copied:true,sourceCurrent:true});await pending;
  assert.equal(f.pane.error.textContent,"New scene error");assert.deepEqual(notices,["Screenshot copied; its graph changed while the clipboard operation completed."]);assert.equal(f.pane.screenshotJob,null);
});

test("a denied copy reports to its original owner and a retired owner cannot acquire a later error",async()=>{
  for(const retire of[false,true]){const f=fixture(),notices=[];f.pane.error={textContent:"Original owner error"};let reject,current=true;globalThis[probeKey]={notices,copy:()=>new Promise((_,no)=>{reject=no})};
    const pending=caller.GraphPane.prototype.copyScreenshot.call(f.pane,()=>current);if(retire)current=false;reject(new Error("Permission denied"));await pending;
    assert.equal(f.pane.error.textContent,retire?"Original owner error":"Permission denied");assert.deepEqual(notices,retire?[]:["Permission denied"]);assert.equal(f.pane.screenshotJob,null);
  }
});

function resizeRealm(){
  const win={closed:false,observers:[],frames:new Map(),cancelled:[]};let next=0;
  win.ResizeObserver=class{constructor(callback){this.callback=callback;win.observers.push(this)}observe(node){this.node=node}disconnect(){this.disconnected=true}deliver(){this.callback([{target:this.node}],this)}};
  win.requestAnimationFrame=callback=>{win.frames.set(++next,callback);return next};win.cancelAnimationFrame=id=>{win.cancelled.push(id);win.frames.delete(id)};win.flush=()=>{const work=[...win.frames.values()];win.frames.clear();for(const callback of work)callback()};return win;
}
function resizeBoard(){
  const win=resizeRealm(),document={defaultView:win},body={ownerDocument:document,isConnected:true},board=Object.create(api.CanvasBoard.prototype),calls=[];
  Object.assign(board,{disposed:false,resizeObserver:null,resizeDocument:null,resizeFrame:null,stage:{parentElement:body},camera:{x:0,y:0,scale:1},panel:{resize:()=>calls.push("panel")},geometry:()=>calls.push("geometry")});board.observeResize();return{win,document,body,board,calls};
}
test("Canvas resize notifications coalesce outside observer delivery before responsive inspector layout",()=>{
  const f=resizeBoard(),observer=f.win.observers[0];assert.equal(observer.node,f.body);observer.deliver();observer.deliver();assert.deepEqual(f.calls,[]);assert.equal(f.win.frames.size,1);f.win.flush();assert.deepEqual(f.calls,["panel","geometry"]);assert.equal(f.win.frames.size,0);
});
test("moving Canvas between documents rebinds its observer and cancels retired-window frames",()=>{
  const f=resizeBoard(),old=f.win.observers[0],popup=resizeRealm();old.deliver();const retired=[...f.win.frames.values()][0];f.body.ownerDocument={defaultView:popup};f.board.resize();assert.equal(old.disconnected,true);assert.equal(f.win.frames.size,0);assert.equal(f.win.cancelled.length,1);assert.equal(popup.observers.length,1);assert.deepEqual(f.calls,["panel","geometry"]);
  retired();old.deliver();assert.deepEqual(f.calls,["panel","geometry"]);popup.observers[0].deliver();popup.flush();assert.deepEqual(f.calls,["panel","geometry","panel","geometry"]);f.board.clearResize();assert.equal(popup.observers[0].disconnected,true);
});
for(const reason of["disposed","detached","closed","adopted","replaced-body"])test(`Canvas queued resize refuses its ${reason} owner`,()=>{
  const f=resizeBoard(),observer=f.win.observers[0];observer.deliver();const frame=[...f.win.frames.values()][0];
  if(reason==="disposed"){f.board.disposed=true;f.board.clearResize();assert.equal(observer.disconnected,true);assert.equal(f.win.frames.size,0)}
  if(reason==="detached")f.body.isConnected=false;if(reason==="closed")f.win.closed=true;if(reason==="adopted")f.body.ownerDocument={defaultView:resizeRealm()};if(reason==="replaced-body")f.board.stage.parentElement={...f.body};frame();observer.deliver();assert.deepEqual(f.calls,[]);
});
