import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { root } from "./host.mjs";
let directory, Workspace, WorkspaceLeaf, WorkspaceSidedock, WorkspaceWindow, MarkdownView, View, ItemView, FileView, FileExplorerView, OutlineView, Properties, canExportNote;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime", "pane-menu-tests-"));
  const output = join(directory, "pane.cjs");
  await build({ stdin: { contents: 'export {Workspace,WorkspaceLeaf,WorkspaceSidedock,WorkspaceWindow,MarkdownView} from "./client/workspace";export {View,ItemView,FileView} from "./client/views";export {FileExplorerView} from "./client/file-explorer-view";export {OutlineView} from "./client/outline-view";export {Properties} from "./client/properties";export {canExportNote} from "./client/print-export-availability";', resolveDir: root }, outfile: output, bundle: true, platform: "node", format: "cjs", external: ["electron"], logLevel: "silent" });
  ({ Workspace, WorkspaceLeaf, WorkspaceSidedock, WorkspaceWindow, MarkdownView, View, ItemView, FileView, FileExplorerView, OutlineView, Properties, canExportNote } = createRequire(import.meta.url)(output));
});
after(async () => { if(directory){assert.match(relative(root,directory).replaceAll("\\","/"),/^\.runtime\/pane-menu-tests-[^/]+$/);await rm(directory,{recursive:true})} });
class MenuFixture {
  items=[];
  addItem(buildItem){const item={dom:{dataset:{}},disabled:false,checked:null,setTitle(v){this.title=v;return this},setIcon(v){this.icon=v;return this},setSection(v){this.section=v;return this},setDisabled(v){this.disabled=v;return this},setChecked(v){this.checked=v;return this},setWarning(v){this.warning=v;return this},setSubmenu(){return this.submenu??=new MenuFixture()},onClick(v){this.callback=v;return this}};buildItem(item);this.items.push(item);return this}
  row(title){const row=this.items.find(i=>i.title===title);assert.ok(row,title);return row}
}
function fixture(Type=MarkdownView){
  const events=[],calls=[],workspace=Object.create(Workspace.prototype),view=Object.create(Type.prototype),tree={},parent={children:[],currentTab:0},file={path:"A.md",basename:"A",extension:"md"};
  const leaf={id:"pane-A",workspace,parent,view,getRoot:()=>tree}; parent.children.push(leaf);
  const vaultRoot={},vault={rootPath:"vault-A",getRoot:()=>vaultRoot,readOnly:false,getFileByPath:path=>path===file.path?file:null,assertWritable(){if(this.readOnly)throw Error("read-only")}};
  const app={vault,workspace,changingVault:false,core:{busy:false,isEnabled:()=>true},commands:{commands:{},isRunnable:()=>{throw Error("Do not check an unrelated active pane")},execute:id=>{calls.push(["command",id]);return Promise.resolve()}},fileManager:{editDialog:(...a)=>calls.push(["dialog",...a])}};
  app.properties=new Properties(app);
  Object.assign(workspace,{app,rootSplit:tree,layoutReady:true,restoring:false,changingLayout:false,changingFiles:false,changingViews:0,
    getLeafById:id=>id===leaf.id?leaf:null,setActiveLeaf:target=>{workspace.activeLeaf=target;calls.push(["activate",target])},trigger:(...a)=>events.push(a),duplicateLeaf:(...a)=>calls.push(["split",...a])});
  Object.assign(view,{app,leaf,_loaded:true,containerEl:{isConnected:true},file,mode:"source",sourceEditing:true,
    setMode(mode){this.mode=mode},setEditingMode(mode){calls.push(["editing",mode]);this.sourceEditing=mode==="source";this.mode=mode==="preview"?"preview":"source"},
    editor:{showSearch:replace=>calls.push(["editor-find",!!replace])},reading:{showSearch:()=>calls.push(["reading-find"])}});
  Object.defineProperty(view,"isLoaded",{value:true,writable:true,configurable:true});
  const open=()=>{const menu=new MenuFixture();view.onPaneMenu(menu,"more-options");return menu};
  return{app,workspace,view,leaf,vault,file,tree,parent,calls,events,open};
}
test("the actual pane availability gate rejects pending closes, transitions, retired views and closing windows",()=>{
  const f=fixture();assert.equal(f.workspace.canUseLeaf(f.leaf),true);
  for(const key of ["restoring","changingLayout","changingFiles","changingViews"]){f.workspace[key]=true;assert.equal(f.workspace.canUseLeaf(f.leaf),false,key);f.workspace[key]=false}
  f.workspace.closingLeaves=new Map([[f.leaf,1]]);assert.equal(f.workspace.canUseLeaf(f.leaf),false);f.workspace.closingLeaves.clear();
  f.view.isLoaded=false;assert.equal(f.workspace.canUseLeaf(f.leaf),false);f.view.isLoaded=true;
  f.view.containerEl.isConnected=false;assert.equal(f.workspace.canUseLeaf(f.leaf),false);f.view.containerEl.isConnected=true;
  const popup=Object.assign(Object.create(WorkspaceWindow.prototype),{surface:{isClosed:()=>false},releasing:false,closeRequested:true});f.leaf.getRoot=()=>popup;
  assert.equal(f.workspace.canUseLeaf(f.leaf),false);popup.closeRequested=false;assert.equal(f.workspace.canUseLeaf(f.leaf),true);popup.surface=null;assert.equal(f.workspace.canUseLeaf(f.leaf),false);
});
test("pane actions target their original pane when another pane is active",()=>{
  const f=fixture(),menu=f.open();f.workspace.activeLeaf={id:"other"};menu.row("Split right").callback();
  assert.equal(f.workspace.activeLeaf,f.leaf);assert.deepEqual(f.calls.at(-1),["split",f.leaf,"split","vertical"]);
  menu.row("Split down").callback();assert.deepEqual(f.calls.at(-1),["split",f.leaf,"split","horizontal"]);
});
test("retained actions refuse a new view, new parent/root, retired leaf or newly closing owner before activation",()=>{
  for(const change of [f=>f.leaf.view={},f=>f.leaf.parent={},f=>f.leaf.getRoot=()=>({}),f=>f.vault.getRoot=()=>({}),f=>f.workspace.getLeafById=()=>null,f=>f.workspace.closingLeaves=new Map([[f.leaf,1]])]){
    const f=fixture(),row=f.open().row("Reading view");change(f);assert.throws(()=>row.callback(),/pane or its file changed/);assert.deepEqual(f.calls,[]);assert.equal(f.view.mode,"source");
  }
});
test("synchronous activation listeners cannot replace the owner before its menu callback dispatches",()=>{
  const f=fixture(),row=f.open().row("Rename...");f.workspace.setActiveLeaf=()=>{f.leaf.view={}};
  assert.throws(()=>row.callback(),/pane or its file changed/);assert.deepEqual(f.calls,[]);
});
test("file menu callbacks reject renamed or replaced files and recheck write permission",()=>{
  for(const change of [f=>f.file.path="Renamed.md",f=>f.vault.getFileByPath=()=>({path:"A.md"}),f=>f.view.file={path:"A.md"}]){
    const f=fixture(),row=f.open().row("Rename...");change(f);assert.throws(()=>row.callback(),/pane or its file changed/);assert.deepEqual(f.calls,[]);
  }
  const f=fixture(),menu=f.open();f.vault.readOnly=true;assert.throws(()=>menu.row("Rename...").callback(),/read-only/);assert.equal(f.calls.some(c=>c[0]==="dialog"),false);
  const readonly=f.open();assert.equal(readonly.row("Rename...").disabled,true);assert.equal(readonly.row("Delete file").disabled,true);assert.equal(readonly.row("Replace...").disabled,true);assert.equal(readonly.row("Find...").disabled,false);
});
test("Reading/Source menu state changes the real view mode without editing text",()=>{
  const f=fixture(),menu=f.open();assert.equal(menu.row("Reading view").checked,false);assert.equal(menu.row("Source mode").checked,true);
  menu.row("Source mode").callback();assert.deepEqual(f.calls.at(-1),["editing","live-preview"]);assert.equal(f.open().row("Source mode").checked,false);
  menu.row("Reading view").callback();assert.equal(f.view.getMode(),"preview");const reading=f.open();assert.equal(reading.row("Reading view").checked,true);assert.equal(reading.items.some(i=>i.title==="Source mode"),false);assert.equal(reading.row("Replace...").disabled,true);
  reading.row("Reading view").callback();assert.equal(f.view.getMode(),"source");
});
test("Find uses the current Reading/editor search surface and Replace refuses a changed mode",()=>{
  const f=fixture(),menu=f.open();menu.row("Find...").callback();assert.deepEqual(f.calls.at(-1),["editor-find",false]);menu.row("Replace...").callback();assert.deepEqual(f.calls.at(-1),["editor-find",true]);
  f.view.mode="preview";menu.row("Find...").callback();assert.deepEqual(f.calls.at(-1),["reading-find"]);assert.throws(()=>menu.row("Replace...").callback(),/writable editing view/);
});
test("optional commands are offered only when registered and cannot be rebound under an open menu",async()=>{
  const f=fixture();assert.equal(f.open().items.some(i=>i.title==="Add property"),false);
  const command={id:"properties:add-property"};f.app.commands.commands[command.id]=command;const row=f.open().row("Add property");await row.callback();assert.deepEqual(f.calls.at(-1),["command",command.id]);
  f.app.commands.commands[command.id]={...command};assert.throws(()=>row.callback(),/command changed/);
  f.app.properties.busy=true;assert.equal(f.open().row("Add property").disabled,true);
});

test("the real leaf visibility method distinguishes an inactive tab from a visible nonactive split",()=>{
  const f=fixture(),leaf=Object.assign(Object.create(WorkspaceLeaf.prototype),f.leaf),classes=new Set(),container=leaf.containerEl={isConnected:true,classList:{contains:name=>classes.has(name)},checkVisibility:()=>true};
  f.parent.children=[leaf];f.workspace.activeLeaf={id:"active-peer"};assert.equal(leaf.isVisible(),true);
  f.parent.currentTab=1;assert.equal(leaf.isVisible(),false);f.parent.currentTab=0;
  f.parent.currentTab=1;f.parent.isStacked=true;assert.equal(leaf.isVisible(),true);classes.add('is-stack-hidden');assert.equal(leaf.isVisible(),false);classes.clear();f.parent.isStacked=false;f.parent.currentTab=0;
  container.checkVisibility=()=>false;assert.equal(leaf.isVisible(),false);container.checkVisibility=()=>true;
  container.isConnected=false;assert.equal(leaf.isVisible(),false);container.isConnected=true;
  f.view.isLoaded=false;assert.equal(leaf.isVisible(),false);
});

test("Add property availability targets the offered note while preserving the unrelated active pane",()=>{
  const f=fixture(),active=f.workspace.activeLeaf={id:"plugin-pane",view:{}};
  f.app.commands.commands["properties:add-property"]={id:"properties:add-property"};
  assert.equal(f.open().row("Add property").disabled,false);assert.equal(f.workspace.activeLeaf,active);assert.deepEqual(f.calls,[]);
  for(const change of [f=>f.app.core.busy=true,f=>f.app.core.isEnabled=()=>false,f=>f.app.properties.busy=true,f=>f.vault.readOnly=true,f=>f.app.changingVault=true,f=>f.workspace.changingFiles=true,f=>f.workspace.changingLayout=true,f=>f.file.extension="png",f=>f.leaf.view={},f=>f.leaf.workspace={},f=>f.workspace.getLeafById=()=>null,f=>f.vault.getFileByPath=()=>({})]){
    const next=fixture();change(next);assert.equal(next.app.properties.canAddProperty(next.file,next.leaf,next.view),false);assert.deepEqual(next.calls,[]);
  }
});

test("Export availability checks the owned main-document note even with an active non-Markdown peer and read-only vault",()=>{
  const prior=Object.getOwnPropertyDescriptor(globalThis,"document");globalThis.document={};
  try{
    const f=fixture(),active=f.workspace.activeLeaf={id:"plugin-pane",view:{}};f.view.contentEl={ownerDocument:document};f.view.session={text:"Unchanged"};f.vault.readOnly=true;
    f.app.commands.commands["workspace:export-pdf"]={id:"workspace:export-pdf"};
    assert.equal(f.open().row("Export to PDF...").disabled,false);assert.equal(f.workspace.activeLeaf,active);assert.deepEqual(f.calls,[]);
    for(const change of [f=>f.view.contentEl.ownerDocument={},f=>f.view.isLoaded=false,f=>f.view.session=null,f=>f.view.file=null,f=>f.leaf.view={},f=>f.leaf.workspace={},f=>f.workspace.getLeafById=()=>null,f=>f.vault.getFileByPath=()=>({}),f=>f.app.changingVault=true,f=>f.workspace.changingFiles=true,f=>f.workspace.changingLayout=true]){
      const next=fixture();next.view.contentEl={ownerDocument:document};next.view.session={};change(next);assert.equal(canExportNote(next.app,next.view),false);assert.deepEqual(next.calls,[]);
    }
  }finally{if(prior)Object.defineProperty(globalThis,"document",prior);else delete globalThis.document}
});

test("a menu command selects its owner only on invocation and retains normal command execution checks",async()=>{
  const f=fixture(),active=f.workspace.activeLeaf={id:"active-peer"};f.app.commands.commands["properties:add-property"]={id:"properties:add-property"};
  const row=f.open().row("Add property");assert.equal(f.workspace.activeLeaf,active);
  f.app.commands.execute=async id=>{assert.equal(f.workspace.activeLeaf,f.leaf);assert.equal(id,"properties:add-property");throw Error("Command is unavailable")};
  await assert.rejects(row.callback(),/Command is unavailable/);assert.deepEqual(f.calls,[["activate",f.leaf]]);
});

test("the ordinary Add property command still supports the current note while a Properties pane is active",async()=>{
  const f=fixture(),boundary=Error("Command installation boundary"),operations=[];let activate,command;
  // No metadata UI is mounted: this current, visible owned pane exercises the dialog fallback.
  f.leaf.view={getViewType:()=>"file-properties",file:f.file,containerEl:{isConnected:true,checkVisibility:()=>true}};
  f.workspace.leaves=()=>[f.leaf];f.workspace.activeLeaf=f.leaf;f.workspace.getActiveFile=()=>f.file;
  f.app.core.register=(_id,callback)=>{activate=callback};f.app.core.run=operation=>{const result=Promise.resolve().then(operation);operations.push(result);return result};
  f.app.commands.install=commands=>{command=commands.find(c=>c.id==="properties:add-property");throw boundary};
  f.app.properties.editDialog=file=>f.calls.push(["property-dialog",file]);
  f.app.properties.register(f.app.core);await assert.rejects(activate(),error=>error===boundary);
  assert.equal(command.checkCallback(true),true);assert.deepEqual(f.calls,[]);
  assert.equal(command.checkCallback(false),true);await Promise.all(operations);assert.deepEqual(f.calls,[["property-dialog",f.file]]);
  f.app.properties.busy=true;assert.equal(command.checkCallback(true),false);
});
test("FileView publishes the original public file-menu arguments and confirmation actions",()=>{
  const f=fixture(FileView),menu=f.open();assert.deepEqual(f.events.at(-1),["file-menu",menu,f.file,"more-options",f.leaf]);
  menu.row("Rename...").callback();assert.deepEqual(f.calls.at(-1),["dialog","rename",f.file]);menu.row("Delete file").callback();assert.deepEqual(f.calls.at(-1),["dialog","trash",f.file]);assert.equal(menu.row("Delete file").warning,true);
  assert.equal(typeof View.prototype.onPaneMenu,"function");assert.equal(typeof ItemView.prototype.onPaneMenu,"function");
});
test("sidebar horizontal splitting is disabled, vertical stacking remains available, and 300px defaults preserve saved widths",()=>{
  const f=fixture();f.workspace.leftSplit=f.tree;const menu=f.open();assert.equal(menu.row("Split right").disabled,true);assert.equal(menu.row("Split down").disabled,false);
  for(const side of ["left","right"]){const dock=Object.assign(Object.create(WorkspaceSidedock.prototype),{side,apply(){}});dock.restore(null);assert.equal(dock.width,300);assert.equal(dock.collapsed,side==="right");dock.restore({width:247,collapsed:false});assert.equal(dock.width,247);assert.equal(dock.collapsed,false)}
});

function navigationPane(Type){
  const f=fixture(ItemView);Object.setPrototypeOf(f.view,Type.prototype);
  Object.assign(f.view,{sourceRoot:f.vault.rootPath,options:{sortOrder:"alphabetical",collapsedFolders:[],showSearch:false,autoReveal:false,followActiveFile:true,followCursor:false},selectionMode:false,
    action:action=>{f.calls.push(["pane-action",action]);return Promise.resolve()},save:()=>f.calls.push(["layout-save"]),render:()=>{},refreshing:false});
  f.workspace.getActiveFile=()=>f.file;
  return f;
}

test("real Files and Outline menu methods compose splits with their checked view choices",()=>{
  const files=navigationPane(FileExplorerView),menu=files.open();assert.ok(menu.row("Split right"));assert.equal(menu.row("Filter files").checked,false);assert.equal(menu.row("Auto-reveal active file").checked,false);assert.equal(menu.row("Select files").checked,false);assert.equal(menu.row("Current file actions").disabled,false);
  assert.equal(menu.row("Sort files").submenu.items.length,6);
  const outline=navigationPane(OutlineView),rows=outline.open();assert.ok(rows.row("Split down"));assert.equal(rows.row("Follow active note").checked,true);assert.equal(rows.row("Follow cursor").checked,false);assert.equal(rows.row("Filter headings").checked,false);assert.equal(typeof View.prototype.onTabMenu,"function");
});

test("navigation pane menu actions retain the actual shared ownership guard before dispatch",async()=>{
  for(const[Type,title,action]of [[FileExplorerView,"Refresh files","refresh"],[OutlineView,"Follow active note","follow-active"]]){
    const f=navigationPane(Type),row=f.open().row(title);f.workspace.activeLeaf={id:"peer"};await row.callback();assert.equal(f.workspace.activeLeaf,f.leaf);assert.deepEqual(f.calls.at(-1),["pane-action",action]);
    for(const change of [f=>f.leaf.view={},f=>f.leaf.parent={},f=>f.vault.getRoot=()=>({}),f=>f.workspace.closingLeaves=new Map([[f.leaf,1]])]){const next=navigationPane(Type),retained=next.open().row(title);change(next);assert.throws(()=>retained.callback(),/pane or its file changed/);assert.deepEqual(next.calls,[])}
  }
});

test("read-only Files keeps filtering/selection/sorting while recovery refuses before action dispatch",()=>{
  const f=navigationPane(FileExplorerView);f.vault.readOnly=true;const menu=f.open();assert.equal(menu.row("Recover vault trash").disabled,true);for(const title of ["Filter files","Select files","Sort files"])assert.equal(menu.row(title).disabled,false);
  assert.throws(()=>menu.row("Recover vault trash").callback(),/no longer available/);assert.equal(f.calls.some(c=>c[0]==="pane-action"),false);
});

test("Files current-file menu callbacks refuse changed identities and paths",()=>{
  for(const change of [f=>f.file.path="Moved.md",f=>f.vault.getFileByPath=()=>({}),f=>f.workspace.getActiveFile=()=>({})]){
    const f=navigationPane(FileExplorerView),menu=f.open();change(f);for(const title of ["Current file actions","Reveal active file"])assert.throws(()=>menu.row(title).callback(),/current file changed/);assert.equal(f.calls.some(c=>c[0]==="pane-action"),false);
  }
});

test("the actual Files pane sort choices save only view state and reject a retired pane",()=>{
  const f=navigationPane(FileExplorerView),sort=f.open().row("Sort files").submenu;sort.row("Name Z–A").callback();assert.equal(f.view.options.sortOrder,"alphabeticalReverse");assert.deepEqual(f.calls.filter(c=>c[0]==="layout-save"),[["layout-save"]]);assert.equal(f.open().row("Sort files").submenu.row("Name Z–A").checked,true);
  f.leaf.view={};const count=f.calls.length;assert.throws(()=>sort.row("Name A–Z").callback(),/pane or its file changed/);assert.equal(f.calls.length,count);
});
