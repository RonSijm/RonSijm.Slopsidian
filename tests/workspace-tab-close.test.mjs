import assert from "node:assert/strict";
import {after,before,test} from "node:test";
import {build} from "esbuild";
import {mkdtemp,rm} from "node:fs/promises";
import {createRequire} from "node:module";
import {join,relative} from "node:path";
import {root} from "./host.mjs";
let temporary,api;
before(async()=>{temporary=await mkdtemp(join(root,".runtime/tab-close-tests-"));const path=join(temporary,"bundle.cjs");await build({stdin:{contents:'export {Workspace,WorkspaceLeaf,WorkspaceTabs,WorkspaceSplit,WorkspaceWindow} from "./client/workspace";export {FileView,EmptyView,TextFileView} from "./client/views";export {Events} from "./client/events";export {TFile} from "./client/vault";export {DesktopUI} from "./client/desktop-ui";',resolveDir:root},outfile:path,bundle:true,platform:"node",format:"cjs",logLevel:"silent"});api=createRequire(import.meta.url)(path)});
after(async()=>{if(temporary){assert.match(relative(root,temporary).replaceAll("\\","/"),/^\.runtime\/tab-close-tests-[^/]+$/);await rm(temporary,{recursive:true})}});
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve});return{promise,release}};
const flush=async()=>{for(let n=0;n<16;n++)await Promise.resolve()};
const ids=group=>group.children.map(l=>l.id);
function fixture(){
 const {Workspace,WorkspaceLeaf,WorkspaceTabs,WorkspaceSplit,FileView,Events,TFile}=api,events=[],files=new Map(),vaultRoot={},groups=new Map();
 const doc={defaultView:{closed:false}},vault={rootPath:"tab-close-fixture",adapter:{},readOnly:false,getRoot:()=>vaultRoot,getFileByPath:path=>files.get(path)??null};
 const app={vault,core:{busy:false,register(){}},changingVault:false,notifyEditor:async()=>{},pluginsChanged:async()=>{}};
 const workspace=Object.assign(Object.create(Workspace.prototype),new Events(),{app,layoutReady:true,restoring:false,changingViews:0,changingLayout:false,changingFiles:false,tasks:new Set(),windows:[],recentLeaves:[],groupLinks:new Map(),
  render(){},layoutChanged(){},requestSaveLayout:async()=>{},notifyActiveFile(){},canRecordRecentFiles:()=>false,
  setActiveLeaf(leaf){this.activeLeaf=leaf},getGroup:leaf=>groups.get(leaf.id)??null,
 });app.workspace=workspace;
 const split=()=>Object.assign(Object.create(WorkspaceSplit.prototype),{workspace,parent:null,children:[],id:crypto.randomUUID()});
 workspace.rootSplit=split();workspace.leftSplit=split();workspace.rightSplit=split();
 const group=(name,tree=workspace.rootSplit)=>{const parent=Object.assign(Object.create(WorkspaceTabs.prototype),{id:name,workspace,parent:tree,children:[],currentTab:0});tree.children.push(parent);return parent};
 const main=group("main"),peer=group("peer");
 const add=(id,parent=main,pinned=false)=>{
  const file=new TFile(vault,{path:id+".md",basename:id,extension:"md",stat:{size:4,mtime:1,ctime:1}});files.set(file.path,file);
  const leaf=Object.assign(Object.create(WorkspaceLeaf.prototype),{id,workspace,app,parent,pinned,pending:Promise.resolve(),running:0,history:[{type:"fixture",state:{file:file.path}}],historyIndex:0});
  const session={dirty:false,text:id,saved:id,saveCalls:0,async save(){this.saveCalls++;events.push("save:"+id);if(this.dirty){this.saved=this.text;this.dirty=false;events.push("write:"+id)}}};Object.defineProperty(leaf,"session",{value:session,writable:true});
  const view=leaf.view=Object.assign(Object.create(FileView.prototype),{leaf,app,file,_loaded:true,prepared:false,containerEl:{ownerDocument:doc,isConnected:true},editor:{doc:{},undo:2},getState:()=>({file:file.path}),getViewType:()=>"fixture",getEphemeralState:()=>({}),cancelPreparedClose(){this.prepared=false;events.push("cancel:"+id)},async prepareClose(){if(!this.prepared){events.push("prepare:"+id);await this.before?.();this.prepared=true}},async closeView(){await this.prepareClose();await this.closing?.();events.push("close:"+id);this.isLoaded=false;this._loaded=false;this.containerEl.isConnected=false}});Object.defineProperty(view,"isLoaded",{value:true,writable:true});
  parent.children.push(leaf);workspace.recentLeaves.push(leaf);return leaf;
 };
 const keep=add("keep",peer),left=add("left"),pin=add("pinned",main,true),owner=add("owner"),right=add("right"),last=add("last");workspace.activeLeaf=keep;main.currentTab=3;
 return{workspace,app,vault,vaultRoot,files,doc,events,groups,main,peer,keep,left,pin,owner,right,last,add,group};
}
test("bulk closing selects exact unpinned group targets, prepares all first and preserves an unrelated dirty peer",async()=>{
 for(const [mode,closed]of [["others",["left","right","last"]],["after",["right","last"]],["all",["left","owner","right","last"]],["window-others",["left","right","last","keep"]]]){
  const f=fixture(),{workspace:w}=f;f.keep.session.dirty=true;f.keep.session.text="unrelated draft";
  const oldView=f.keep.view,editor=oldView.editor,history=f.keep.history,action=w.getTabCloseAction(f.owner,mode);assert.equal(action.count,closed.length);assert.equal(w.activeLeaf,f.keep);assert.deepEqual(f.events,[]);
  for(const name of closed){f[name].session.dirty=true;f[name].session.text=name+" draft"}
  assert.equal(await action.run(),closed.length);assert.equal(w.getLeafById(f.pin.id),f.pin);assert.equal(f.pin.session.saveCalls,0);
  for(const name of closed){assert.equal(w.getLeafById(name),null);assert.equal(f[name].session.saved,name+" draft")}
  const firstClose=f.events.findIndex(e=>e.startsWith("close:"));for(const name of closed)assert.ok(f.events.indexOf("prepare:"+name)<firstClose);
  if(mode!=="window-others"){assert.equal(w.activeLeaf,f.keep);assert.equal(f.keep.view,oldView);assert.equal(f.keep.view.editor,editor);assert.equal(f.keep.history,history);assert.equal(f.keep.session.dirty,true);assert.equal(f.keep.session.saveCalls,0)}
 }
});
test("no target, sidebar, busy, retired or unsupported owners offer a bulk close action",()=>{
 const f=fixture();f.main.children.forEach(l=>{l.pinned=true});for(const mode of ["others","after","all","window-others"]){if(mode==="window-others")f.keep.pinned=true;assert.equal(f.workspace.getTabCloseAction(f.owner,mode),null)}
 for(const change of [f=>f.workspace.layoutReady=false,f=>f.app.core.busy=true,f=>f.app.changingVault=true,f=>f.owner.running=1,f=>f.workspace.changingLayout=true,f=>f.workspace.changingFiles=true,f=>f.workspace.leftSplit=f.workspace.rootSplit]){const f=fixture();change(f);assert.equal(f.workspace.getTabCloseAction(f.owner,"others"),null)}
 assert.throws(()=>fixture().workspace.getTabCloseAction({},"invalid"),/supported/);
});
test("held saves refuse stale offered tabs, files, documents, pins, groups, vaults and adapter identities before removal",async()=>{
 const changes=[f=>f.app.workspace={},f=>f.app.vault={...f.vault},f=>f.vault.adapter={},f=>f.vault.readOnly=true,f=>f.vault.getRoot=()=>({}),f=>f.vault.rootPath="other",
  f=>f.workspace.rootSplit={},f=>f.main.children.reverse(),f=>f.add("later"),f=>f.right.pinned=true,f=>f.groups.set(f.right.id,"changed"),f=>f.right.view={...f.right.view},
  f=>f.right.view.file.path="renamed.md",f=>f.files.delete(f.right.view.file.path),f=>f.right.view.containerEl.ownerDocument={},f=>f.doc.defaultView.closed=true];
 for(const change of changes){const f=fixture(),held=gate(),action=f.workspace.getTabCloseAction(f.owner,"others");f.left.session.save=()=>held.promise;const closing=action.run();await flush();change(f);held.release();await assert.rejects(closing,/changed/);assert.equal(f.events.some(e=>e.startsWith("close:")),false)}
});
test("adding another window-scoped group refuses a held window close-others selection without broadening it",async()=>{
 const f=fixture(),held=gate(),action=f.workspace.getTabCloseAction(f.owner,"window-others");f.left.session.save=()=>held.promise;const closing=action.run();await flush();f.add("new-peer",f.group("later-group"));held.release();await assert.rejects(closing,/changed/);assert.equal(f.events.some(e=>e.startsWith("close:")),false);assert.ok(f.workspace.getLeafById("new-peer"));
});
test("a failed save or close-preparation hook cancels prepared owners and removes no tabs",async()=>{
 for(const stage of ["save","prepare"]){const f=fixture(),view=f.left.view;if(stage==="save")f.right.session.save=async()=>{throw Error("Fixture save refusal")};else f.right.view.before=async()=>{throw Error("Fixture close refusal")};
  await assert.rejects(f.workspace.getTabCloseAction(f.owner,"others").run(),/Fixture .*refusal/);assert.equal(f.events.some(e=>e.startsWith("close:")),false);assert.equal(view.prepared,false);assert.equal(f.right.view.prepared,false);assert.deepEqual(ids(f.main),["left","pinned","owner","right","last"])}
});
test("drafts arriving after preparation stay open, with prepared close flags cancelled",async()=>{
 for(const textFile of [false,true]){const f=fixture();if(textFile){Object.setPrototypeOf(f.left.view,api.TextFileView.prototype);Object.defineProperty(f.left.view,"isReadOnly",{value:false});Object.defineProperty(f.left.view,"hasUnsavedChanges",{get:()=>Boolean(f.left.draft)});}
  f.last.view.before=async()=>{if(textFile)f.left.draft="later text draft";else{f.left.session.dirty=true;f.left.session.text="later draft"}};
  await assert.rejects(f.workspace.getTabCloseAction(f.owner,"others").run(),/draft/);assert.equal(f.events.some(e=>e.startsWith("close:")),false);assert.equal(f.left.view.prepared,false);assert.equal(textFile?f.left.draft:f.left.session.text,textFile?"later text draft":"later draft")}
});
test("retained tab-close actions are single-use even while the first save is pending",async()=>{
 const f=fixture(),held=gate(),action=f.workspace.getTabCloseAction(f.owner,"after");f.right.session.save=()=>held.promise;const closing=action.run();await assert.rejects(action.run(),/already used/);held.release();assert.equal(await closing,2);
});
test("a genuine late close failure reports its partial completion and preserves unvisited editors",async()=>{
 const f=fixture(),kept=f.last.view;f.right.view.closing=async()=>{throw Error("Fixture late close failure")};await assert.rejects(f.workspace.getTabCloseAction(f.owner,"others").run(),error=>/Closed 1 of 3/.test(error.message)&&/late close/.test(error.cause.message));
 assert.equal(f.workspace.getLeafById("left"),null);assert.equal(f.workspace.getLeafById("right"),f.right);assert.equal(f.right.view.isLoaded,true);assert.equal(f.last.view,kept);assert.equal(kept.prepared,false);assert.ok(!f.events.includes("close:last"));
});
test("a failure after tree removal still reports the tab already closed and keeps remaining targets",async()=>{
 const f=fixture();f.app.notifyEditor=async()=>{throw Error("Fixture post-close notification failure")};await assert.rejects(f.workspace.getTabCloseAction(f.owner,"others").run(),/Closed 1 of 3/);assert.equal(f.workspace.getLeafById("left"),null);assert.equal(f.workspace.getLeafById("right"),f.right);
});
test("actual closeLeaf queue guards refuse changed targets after preparation but before queued saving/removal",async()=>{
 const f=fixture(),held=gate(),action=f.workspace.getTabCloseAction(f.owner,"after");f.right.pending=held.promise;const closing=action.run();await flush();f.right.pinned=true;held.release();await assert.rejects(closing,/changed/);assert.equal(f.events.some(e=>e.startsWith("close:")),false);assert.ok(f.workspace.getLeafById("right"));
});
test("cached read-only notes keep bulk tab closing while pinned and unrelated views stay owned",async()=>{
 const f=fixture();f.vault.readOnly=true;assert.equal(await f.workspace.getTabCloseAction(f.owner,"others").run(),3);assert.deepEqual(ids(f.main),["pinned","owner"]);assert.equal(f.workspace.getLeafById("keep"),f.keep);
});
test("fresh unloaded blank tabs can offer and receive bulk closing without treating a retired file view as blank",async()=>{
 const f=fixture();
 for(const leaf of [f.owner,f.left]){Object.setPrototypeOf(leaf.view,api.EmptyView.prototype);leaf.view.file=null;leaf.view._loaded=false;leaf.view.isLoaded=false;leaf.view.getState=()=>({});leaf.view.getViewType=()=>"empty";leaf.session=null;}
 assert.equal(f.workspace.canUseLeaf(f.owner),false);assert.equal(f.workspace.canCloseLeaf(f.owner),true);
 assert.equal(await f.workspace.getTabCloseAction(f.owner,"others").run(),3);assert.deepEqual(ids(f.main),["pinned","owner"]);
 const retired=fixture();retired.owner.view.isLoaded=false;assert.equal(retired.workspace.canCloseLeaf(retired.owner),false);
});
test("closing all unpinned popup tabs keeps the native source owned until acknowledged release",async()=>{
 const f=fixture(),{workspace:w}=f,win=Object.assign(Object.create(api.WorkspaceWindow.prototype),{id:"owned-popup",workspace:w,parent:null,children:[f.main],releasing:false,closeRequested:false,boundsTimer:null,
  surface:{isClosed:()=>false,document:f.doc},render(){}}),approved=[];
 w.rootSplit.children.splice(w.rootSplit.children.indexOf(f.main),1);f.main.parent=win;w.windows.push(win);w.popoutBridge={approveClose:id=>approved.push(id)};f.pin.pinned=false;
 assert.equal(await w.getTabCloseAction(f.owner,"all").run(),5);assert.deepEqual(approved,[win.id]);assert.equal(win.releasing,true);assert.ok(w.windows.includes(win));assert.equal(w.getLeafById("keep"),f.keep);
 w.finishRelease(win);assert.equal(w.windows.includes(win),false);assert.equal(w.activeLeaf,f.keep);
});
test("the actual DesktopUI command registrations retain IDs, labels, pin exclusions and correct group/window scopes",async()=>{
 for(const [id,title,closed]of [["workspace:close-others","Close all other tabs",["left","right","last","keep"]],["workspace:close-tab-group","Close this tab group",["left","owner","right","last"]],["workspace:close-others-tab-group","Close others in tab group",["left","right","last"]]]){
  const f=fixture(),commands=new Map();f.workspace.activeLeaf=f.owner;f.app.commands={addCommand:c=>commands.set(c.id,c)};
  const ui=Object.assign(Object.create(api.DesktopUI.prototype),{app:f.app,shortcutHints:new Map()});ui.registerCommands();
  const command=commands.get(id);assert.equal(command.name,title);assert.equal(command.checkCallback(true),true);assert.deepEqual(f.events,[]);
  assert.equal(command.checkCallback(false),true);await f.workspace.whenIdle();for(const name of closed)assert.equal(f.workspace.getLeafById(name),null);assert.equal(f.workspace.getLeafById("pinned"),f.pin);
 }
});
test("closing the last main group creates a genuine new blank leaf without reusing any closed owner",async()=>{
 const saved=new Map(["document","window","HTMLElement"].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 const fake=new Proxy(function(){},{get:(_target,key)=>key===Symbol.toPrimitive?()=>"":fake,apply:()=>fake,set:()=>true});
 globalThis.document={createElement:()=>fake,createElementNS:()=>fake,getElementById:()=>null,querySelector:()=>null,body:fake};globalThis.window=fake;globalThis.HTMLElement=class{};
 try{const f=fixture(),w=f.workspace,old=[...f.main.children];w.rootSplit.children=[f.main];w.activeLeaf=f.owner;w.tabDrag={installLeaf(){}};f.pin.pinned=false;
  assert.equal(await w.getTabCloseAction(f.owner,"all").run(),5);assert.equal(w.leaves().length,1);const blank=w.leaves()[0];assert.ok(blank instanceof api.WorkspaceLeaf);assert.ok(blank.view instanceof api.EmptyView);assert.ok(!old.includes(blank));assert.equal(w.activeLeaf,blank);assert.equal(w.canCloseLeaf(blank),true);
 }finally{for(const[key,descriptor]of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}}
});
test("command availability retains reference group no-ops for pinned tabs while busy/sidebar owners refuse",()=>{
 const f=fixture(),commands=new Map();f.workspace.activeLeaf=f.owner;f.app.commands={addCommand:c=>commands.set(c.id,c)};Object.assign(Object.create(api.DesktopUI.prototype),{app:f.app,shortcutHints:new Map()}).registerCommands();
 for(const leaf of f.workspace.leaves())leaf.pinned=true;
 assert.equal(commands.get("workspace:close-others").checkCallback(true),false);
 for(const id of ["workspace:close-tab-group","workspace:close-others-tab-group"]){assert.equal(commands.get(id).checkCallback(true),true);assert.equal(commands.get(id).checkCallback(false),true)}assert.deepEqual(f.events,[]);
 f.app.core.busy=true;for(const id of ["workspace:close-others","workspace:close-tab-group","workspace:close-others-tab-group"])assert.equal(commands.get(id).checkCallback(true),false);
 f.app.core.busy=false;f.workspace.leftSplit=f.workspace.rootSplit;assert.equal(commands.get("workspace:close-tab-group").checkCallback(true),false);
});
