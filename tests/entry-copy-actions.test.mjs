import assert from "node:assert/strict";
import {after,before,test} from "node:test";
import {build} from "esbuild";
import {createRequire} from "node:module";
import {mkdtemp,rm} from "node:fs/promises";
import {join,relative} from "node:path";
import {root} from "./host.mjs";

let temporary,api;
const globals=new Map(["document","window"].map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
before(async()=>{
  const node=()=>({children:[],className:"",setAttribute(){},appendChild(child){this.children.push(child);return child},replaceChildren(...children){this.children=children},remove(){}});
  const doc={createElement:()=>node(),querySelector:()=>null,body:node()};
  temporary=await mkdtemp(join(root,".runtime/entry-copy-action-tests-"));const output=join(temporary,"actions.cjs");
  await build({stdin:{contents:'export {FileManager} from "./client/file-manager";export {Vault,TFile,TFolder} from "./client/vault";export {FileView,TextFileView} from "./client/views";export {Events} from "./client/events";export {DesktopUI} from "./client/desktop-ui";',resolveDir:root},outfile:output,bundle:true,platform:"node",format:"cjs",logLevel:"silent"});
  api=createRequire(import.meta.url)(output);
  globalThis.document=doc;globalThis.window={document:doc,closed:false,setTimeout:()=>0,clearTimeout(){}};
});
after(async()=>{
  for(const[name,descriptor]of globals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name]}
  if(temporary){assert.match(relative(root,temporary).replaceAll("\\","/"),/^\.runtime\/entry-copy-action-tests-[^/]+$/);await rm(temporary,{recursive:true})}
});
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve});return{promise,release}};
const flush=async()=>{for(let n=0;n<20;n++)await Promise.resolve()};
const entry=path=>{const name=path.split("/").at(-1),dot=name.lastIndexOf(".");return{path,name,basename:dot>0?name.slice(0,dot):name,extension:dot>0?name.slice(dot+1):"",stat:{size:4,ctime:1,mtime:1}}};

// Storage acknowledgements, workspace loading and editor surfaces are recording
// boundaries here. Raw native/browser copies and real renderer input have their
// separate integration collections; the real FileManager owns this sequencing.
function fixture(){
  const {Vault,FileManager,FileView,Events}=api,events={requests:[],opens:[],modes:[],renames:[],phases:[]},doc={defaultView:{closed:false}};
  const catalog={root:"copy-fixture",name:"Copy fixture",files:["Source.md","Source 1.md","Peer.md","data.bin","picture.png"].map(entry),folders:["Folder","FOLDER 1"],plugins:[]};
  const vault=new Vault(async()=>{});vault.setSnapshot(catalog);
  const workspace=Object.assign(new Events(),{layoutReady:true,isChangingFiles:false,isChangingLayout:false,rootSplit:{},registeredViewCreators:{image:{create(){}}},sessions:new Map(),tasks:new Set(),hasUnsavedChanges:false});
  const app={vault,workspace,changingVault:false,core:{busy:false,isEnabled:()=>true,register(){}},saveAll:()=>assert.fail("Copy or its scoped rename saved unrelated editors"),notifyEditor:async()=>{}};
  const leaves=[],parent={children:[]};
  const manager=app.fileManager=new FileManager(app);
  const view=(leaf,file)=>Object.assign(Object.create(FileView.prototype),{leaf,app,file,_loaded:true,containerEl:{ownerDocument:doc,isConnected:true},getViewType:()=>file?.extension==="png"?"image":"markdown",setEphemeralState(state){events.phases.push("rename");events.renames.push({file:this.file,state,copyOwned:manager.copyRenameOwners.has(this.file)})}});
  const makeLeaf=id=>{const leaf={id,parent,pinned:false,history:[],historyIndex:-1,session:{dirty:false,text:"Original editor text"},getRoot:()=>workspace.rootSplit};leaf.view=view(leaf,vault.getFileByPath("Peer.md"));leaf.openFile=async(file,options)=>{
    events.phases.push("open");events.opens.push({leaf,file,options});await workspace.openGate;
    if(workspace.openFailure)throw Error("Provider refused its copied view");
    leaf.view=view(leaf,file);leaf.session={dirty:false,text:"Copied stored text"};
    if(options.active){workspace.activeLeaf=leaf;workspace.trigger("active-leaf-change",leaf)}
  };leaves.push(leaf);parent.children.push(leaf);return leaf};
  workspace.activeLeaf=makeLeaf("peer");workspace.leaves=()=>[...leaves];workspace.getLeafById=id=>leaves.find(leaf=>leaf.id===id)??null;
  workspace.getGroup=leaf=>leaf.group??null;
  workspace.getActiveFile=()=>workspace.activeLeaf.view.file;
  workspace.viewTypeForExtension=extension=>({md:"markdown",png:"image"}[extension]??null);
  workspace.getLeaf=mode=>{events.modes.push(mode);return mode==="tab"?makeLeaf("created-"+leaves.length):workspace.activeLeaf};
  workspace.createTab=parent=>{const leaf=makeLeaf("created-"+leaves.length);leaf.parent=parent;events.modes.push("tab");return leaf};
  workspace.track=promise=>{workspace.tasks.add(promise);promise.finally(()=>workspace.tasks.delete(promise)).catch(()=>{});return promise};
  workspace.whenIdle=async()=>{while(workspace.tasks.size)await Promise.all([...workspace.tasks])};
  workspace.withFileMutation=async action=>{workspace.isChangingFiles=true;events.phases.push("barrier");try{await workspace.mutationGate;return await action({})}finally{workspace.isChangingFiles=false;events.phases.push("released")}};
  app.metadataCache={refresh:async()=>events.phases.push("refresh"),pause:async()=>events.phases.push("pause"),resume:()=>events.phases.push("resume")};
  vault.copy=async(file,path)=>{events.requests.push({file,path});await workspace.storageGate;if(workspace.storageFailure==="before")throw Error("Copy storage refused");
    if(file instanceof api.TFolder)catalog.folders.push(path);else catalog.files.push(entry(path));vault.setSnapshot(catalog);
    const copied=vault.getAbstractFileByPath(path);if(workspace.storageFailure==="after")throw Error("The copy was created but its inventory could not refresh; it was retained");return copied;
  };
  manager.editDialog=(action,file,_initial,selection)=>events.renames.push({action,file,selection,copyOwned:manager.copyRenameOwners.has(file)});
  return{app,vault,workspace,manager,events,doc,leaves,parent,catalog,makeLeaf,source:vault.getFileByPath("Source.md"),active:workspace.activeLeaf};
}

test("copying allocates an available path and preserves dirty or pinned active owners in a new tab",async()=>{
  for(const state of ["dirty","pinned"]){const f=fixture(),before=f.active.view,session=f.active.session;f.active.session.dirty=state==="dirty";f.active.pinned=state==="pinned";
    const copied=await f.manager.makeCopy(f.source);
    assert.equal(copied.path,"Source 2.md");assert.deepEqual(f.events.requests,[{file:f.source,path:"Source 2.md"}]);assert.deepEqual(f.events.modes,["tab"]);
    assert.equal(f.active.view,before);assert.equal(f.active.session,session);assert.equal(session.dirty,state==="dirty");
    assert.deepEqual(f.events.renames,[{file:copied,state:{rename:"all"},copyOwned:true}]);assert.equal(f.workspace.isChangingFiles,false);assert.equal(f.manager.batch,null);
    assert.ok(f.events.phases.indexOf("released")<f.events.phases.indexOf("open"));assert.ok(f.events.phases.indexOf("released")<f.events.phases.indexOf("rename"));assert.equal(f.manager.copyRenameOwners.has(copied),false);
  }
});

test("ordinary clean copy reuses its original active owner while explicit new-tab copies keep it",async()=>{
  for(const newTab of [false,true]){const f=fixture(),old=f.active.view,copied=await f.manager.makeCopy(f.source,newTab);assert.deepEqual(f.events.modes,newTab?["tab"]:[]);assert.equal(f.events.opens[0].file,copied);assert.equal(f.events.opens[0].options.active,true);assert.equal(f.events.opens[0].leaf===f.active,!newTab);if(newTab)assert.equal(f.active.view,old)}
});

test("focused Files copies inspect the actual destination pane before it can save a dirty note",async()=>{
  for(const mode of ["dirty","pinned"]){const f=fixture(),filePane=f.active,view=filePane.view,session=filePane.session,explorer=f.makeLeaf("explorer");
    filePane.session.dirty=mode==="dirty";filePane.pinned=mode==="pinned";explorer.view={containerEl:{ownerDocument:f.doc,isConnected:true}};explorer.session=null;f.workspace.activeLeaf=explorer;
    f.workspace.getLeaf=kind=>{assert.equal(kind,false);f.events.modes.push(kind);return filePane};
    const copied=await f.manager.makeCopy(f.source);assert.deepEqual(f.events.modes,[false,"tab"]);assert.notEqual(f.events.opens[0].leaf,filePane);assert.equal(filePane.view,view);assert.equal(filePane.session,session);assert.equal(f.events.opens[0].file,copied);
  }
});

test("explicit current-file copies create their new tab in the source popup's parent",async()=>{
  const f=fixture(),popupParent={children:[f.active]},popupRoot={};f.active.parent=popupParent;f.active.getRoot=()=>popupRoot;
  const copied=await f.manager.makeCopy(f.source,true);assert.equal(f.events.opens[0].leaf.parent,popupParent);assert.equal(f.events.opens[0].file,copied);assert.deepEqual(f.events.modes,["tab"]);
});

test("folder and unregistered binary copies keep the editor and hand the exact new entry to rename",async()=>{
  for(const path of ["Folder","data.bin"]){const f=fixture(),view=f.active.view,copied=await f.manager.makeCopy(f.vault.getAbstractFileByPath(path));assert.equal(copied.path,path==="Folder"?"Folder 2":"data 1.bin");assert.deepEqual(f.events.modes,[]);assert.equal(f.active.view,view);assert.deepEqual(f.events.renames,[{action:"rename",file:copied,selection:"all",copyOwned:true}])}
});

test("copy availability refuses root, read-only, retired, busy and changing workspaces before any write",async()=>{
  for(const change of [f=>f.vault.readOnly=true,f=>f.app.changingVault=true,f=>f.app.core.busy=true,f=>f.workspace.layoutReady=false,f=>f.workspace.isChangingFiles=true,f=>f.workspace.isChangingLayout=true,f=>f.catalog.files.splice(0,1),f=>f.source.path="Moved.md"]){const f=fixture();change(f);if(f.catalog.files.length===4)f.vault.setSnapshot(f.catalog);assert.equal(f.manager.canMakeCopy(f.source),false);await assert.rejects(f.manager.makeCopy(f.source),/current writable/);assert.deepEqual(f.events.requests,[])}
  const root=fixture();assert.equal(root.manager.canMakeCopy(root.vault.getRoot()),false);await assert.rejects(root.manager.makeCopy(root.vault.getRoot()),/current writable/);
});

test("queued copies recheck app, vault, root, adapter, file and origin identity before their storage request",async()=>{
  for(const change of [f=>f.app.workspace={},f=>f.app.vault={},f=>f.app.core={busy:false},f=>f.vault.rootPath="changed",f=>f.vault.adapter={},f=>f.vault.readOnly=true,f=>f.source.path="Renamed.md",f=>f.vault.getRoot=()=>({}),f=>f.owned=false]){
    const f=fixture(),hold=gate();f.owned=true;f.workspace.mutationGate=hold.promise;const copying=f.manager.makeCopy(f.source,false,()=>f.owned);change(f);hold.release();await assert.rejects(copying,/changed|read-only|finish loading/);assert.deepEqual(f.events.requests,[]);assert.deepEqual(f.events.renames,[]);
  }
});

test("later activation, core transition or modal ownership keeps an acknowledged copy without stealing UI",async()=>{
  for(const mode of ["other","away-back","busy","modal","origin"]){const f=fixture(),hold=gate();let owned=true;f.workspace.storageGate=hold.promise;const copying=f.manager.makeCopy(f.source,false,()=>owned);await flush();assert.equal(f.events.requests.length,1);
    if(mode==="other"||mode==="away-back"){const other=f.makeLeaf("later");f.workspace.activeLeaf=other;f.workspace.trigger("active-leaf-change",other);if(mode==="away-back"){f.workspace.activeLeaf=f.active;f.workspace.trigger("active-leaf-change",f.active)}}
    if(mode==="busy")f.app.core.busy=true;if(mode==="modal")f.manager.modal={isOpen:true};if(mode==="origin")owned=false;
    hold.release();const copied=await copying;assert.equal(f.vault.getAbstractFileByPath(copied.path),copied);assert.deepEqual(f.events.opens,[]);assert.deepEqual(f.events.renames,[]);
  }
});

test("failed copy requests retain acknowledged storage and never navigate or present a rename",async()=>{
  for(const when of ["before","after"]){const f=fixture(),view=f.active.view;f.workspace.storageFailure=when;await assert.rejects(f.manager.makeCopy(f.source),when==="after"?/created.*retained/:/refused/);assert.equal(Boolean(f.vault.getAbstractFileByPath("Source 2.md")),when==="after");assert.equal(f.active.view,view);assert.deepEqual(f.events.renames,[]);assert.deepEqual(f.events.opens,[]);assert.equal(f.manager.batch,null)}
});

test("copy completion respects same-pane navigation, editor replacement, pins and grouping",async()=>{
  for(const change of [f=>f.active.view.file=f.source,f=>f.active.session={dirty:false},f=>f.active.pinned=true,f=>f.active.group="later-group",f=>f.active.history.push({file:"Source.md"}),f=>f.active.historyIndex=0,f=>f.active.parent={children:[]}]){
    const f=fixture(),hold=gate();f.workspace.storageGate=hold.promise;const copying=f.manager.makeCopy(f.source);await flush();assert.equal(f.events.requests.length,1);
    change(f);hold.release();const copied=await copying;assert.equal(f.vault.getFileByPath(copied.path),copied);assert.deepEqual(f.events.opens,[]);assert.deepEqual(f.events.renames,[]);
  }
});

test("late copied-view completion cannot rename a moved or disconnected pane",async()=>{
  for(const mode of ["moved","disconnected"]){const f=fixture(),hold=gate();f.workspace.openGate=hold.promise;const copying=f.manager.makeCopy(f.source,true);await flush();assert.equal(f.events.opens.length,1);
    const target=f.events.opens[0].leaf;if(mode==="moved")target.parent={children:[target]};else f.doc.defaultView.closed=true;
    hold.release();const copied=await copying;assert.equal(f.vault.getFileByPath(copied.path),copied);assert.deepEqual(f.events.renames,[]);
  }
});

test("a failed copied-file provider retains the actual copy and offers its owned rename",async()=>{
  const f=fixture();f.workspace.openFailure=true;const copied=await f.manager.makeCopy(f.source,true);assert.equal(f.vault.getAbstractFileByPath(copied.path),copied);assert.deepEqual(f.events.renames,[{action:"rename",file:copied,selection:"all",copyOwned:true}]);
});

test("concurrent Make a copy requests cannot duplicate a pending mutation or redirect its source",async()=>{
  const f=fixture(),hold=gate();f.workspace.storageGate=hold.promise;const first=f.manager.makeCopy(f.source);await flush();await assert.rejects(f.manager.makeCopy(f.vault.getFileByPath("Peer.md")),/current writable/);assert.equal(f.events.requests.length,1);hold.release();await first;assert.equal(f.events.requests[0].file,f.source);
});

test("the actual current-file copy command has the reference identity and always requests a new tab",async()=>{
  const f=fixture(),commands=new Map();f.app.commands={addCommand:command=>commands.set(command.id,command)};
  Object.assign(Object.create(api.DesktopUI.prototype),{app:f.app,shortcutHints:new Map()}).registerCommands();
  const command=commands.get("file-explorer:duplicate-file");assert.match(command.name,/Make a copy of the current file|Duplicate current file/);assert.equal(command.checkCallback(true),true);assert.deepEqual(f.events.requests,[]);
  assert.equal(command.checkCallback(false),true);await f.workspace.whenIdle();assert.deepEqual(f.events.modes,["tab"]);assert.equal(f.events.requests[0].file.path,"Peer.md");
  f.vault.readOnly=true;assert.equal(command.checkCallback(true),false);
});

function reviewedFixture(){
  const f=fixture(),copy=f.vault.copy;f.version="saved-v1";f.manifest=[{path:"Folder/Child.bin",version:"child-v1"}];
  f.vault.getFileInfo=async file=>{await f.workspace.infoGate;return{file,version:f.version}};
  f.vault.folderManifest=async()=>f.manifest;f.vault.adapter.exists=async path=>Boolean(f.vault.getAbstractFileByPathInsensitive(path));
  f.vault.copy=async(file,path,acknowledged)=>{const result=await copy(file,path);acknowledged?.(result);if(f.afterAckError)throw Error("Synthetic plugin failure after copy acknowledgement");return result};
  return f;
}
test("reviewed mixed copying stays inside its mutation and retains unrelated dirty owners without presentation",async()=>{
  for(const path of["Source.md","data.bin","Folder"]){
    const f=reviewedFixture(),source=f.vault.getAbstractFileByPath(path),view=f.active.view,session=f.active.session;session.dirty=true;let acknowledged;
    const copied=await f.manager.copyReviewedEntry(source,"Reviewed "+path,{version:f.version,manifest:[...f.manifest],current:mutation=>{assert.ok(mutation);assert.equal(f.workspace.isChangingFiles,true);return true},acknowledged:file=>acknowledged=file});
    assert.equal(copied,acknowledged);assert.equal(f.vault.getAbstractFileByPath(copied.path),copied);assert.equal(f.active.view,view);assert.equal(f.active.session,session);assert.equal(session.dirty,true);assert.deepEqual(f.events.opens,[]);assert.deepEqual(f.events.renames,[]);assert.equal(f.manager.batch,null);
  }
});
test("a reviewed file version or complete folder manifest mismatch refuses before copying",async()=>{
  for(const folder of[false,true]){const f=reviewedFixture(),source=folder?f.vault.getFolderByPath("Folder"):f.source;
    await assert.rejects(f.manager.copyReviewedEntry(source,"Review refusal",{version:"stale",manifest:[{path:"Folder/Child.bin",version:"stale"}],current:()=>true,acknowledged:()=>assert.fail("Uncommitted copy acknowledgement")}),/reviewed source (file|folder) changed/);
    assert.deepEqual(f.events.requests,[]);assert.equal(f.manager.batch,null);
  }
});
test("a queued selection or a selection retired during version reads writes nothing",async()=>{
  for(const boundary of["mutation","info"]){const f=reviewedFixture(),hold=gate();f.workspace[boundary==="mutation"?"mutationGate":"infoGate"]=hold.promise;let current=true;
    const copying=f.manager.copyReviewedEntry(f.source,"Reviewed.md",{version:f.version,current:()=>current,acknowledged:()=>assert.fail("Retired selection wrote")});await flush();current=false;hold.release();await assert.rejects(copying,/source changed|source file changed|selection changed/);assert.deepEqual(f.events.requests,[]);assert.equal(f.manager.batch,null);
  }
});
test("fixed reviewed destinations refuse collisions instead of allocating another suffix or replaying",async()=>{
  const f=reviewedFixture();await assert.rejects(f.manager.copyReviewedEntry(f.source,"Source 1.md",{version:f.version,current:()=>true,acknowledged:()=>assert.fail("Collision wrote")}),/destination is now present/);assert.deepEqual(f.events.requests,[]);assert.equal(f.vault.getFileByPath("Source 1.md").path,"Source 1.md");
});
test("a late plugin failure retains the actual acknowledgement and releases the mutation without navigation",async()=>{
  const f=reviewedFixture();f.afterAckError=true;let acknowledged;
  await assert.rejects(f.manager.copyReviewedEntry(f.source,"Reviewed.md",{version:f.version,current:()=>true,acknowledged:file=>acknowledged=file}),/plugin failure/);
  assert.equal(acknowledged,f.vault.getFileByPath("Reviewed.md"));assert.equal(f.events.requests.length,1);assert.deepEqual(f.events.opens,[]);assert.deepEqual(f.events.renames,[]);assert.equal(f.manager.batch,null);assert.equal(f.workspace.isChangingFiles,false);
});
test("read-only reviewed copies refuse before entering a mutation or issuing storage",async()=>{
  const f=reviewedFixture();f.vault.readOnly=true;await assert.rejects(f.manager.copyReviewedEntry(f.source,"Reviewed.md",{version:f.version,current:()=>true,acknowledged:()=>assert.fail("Read-only copy")}),/read-only/);assert.deepEqual(f.events.requests,[]);assert.deepEqual(f.events.phases,[]);
});
