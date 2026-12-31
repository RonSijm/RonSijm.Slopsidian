import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { createRequire } from "node:module";
import { mkdtemp, rm } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { build } from "esbuild";
import { root } from "./host.mjs";

const require = createRequire(import.meta.url);
let api, directory;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/files-selection-ownership-"));
  const outfile = join(directory, "ownership.cjs");
  await build({
    stdin: {
      contents: 'export {Vault} from "./client/vault"; export {captureFileMove} from "./client/file-move"; export {captureExplorerDropTarget,beginMixedExplorerDrag} from "./client/explorer-file-drag"; export {captureFileMenuSource} from "./client/file-menu-source"; export {retireExplorerNoteDrag} from "./client/explorer-note-drag"; export {SidebarFileSelection} from "./client/sidebar-file-selection";',
      resolveDir: root, loader: "ts",
    },
    outfile, bundle: true, platform: "node", format: "cjs", logLevel: "silent",
    plugins: [{ name: "declared-chooser-presentation", setup(builder) {
      builder.onLoad({filter: /file-move-modal\.ts$/}, () => ({contents: `export class FileMoveModal {
        constructor(operation,folder){this.operation=operation;this.initialFolder=folder;this.containerEl={isConnected:true,ownerDocument:operation.document};operation.app.dialogs.push(this)}
        open(document){this.isOpen=true;document.modals.push(this.containerEl)}
        release(){this.isOpen=false;this.containerEl.isConnected=false;this.operation.document.modals=this.operation.document.modals.filter(node=>node!==this.containerEl)}
      }`, loader: "js"}));
      builder.onLoad({filter: /file-copy-modal\.ts$/}, () => ({contents: `import {FileCopyOperation} from "./file-copy";
        export function openFileCopy(captured,folder){let modal;const operation=new FileCopyOperation(captured,()=>!!modal?.isOpen);Object.defineProperty(operation,'document',{get:()=>captured.document});modal={operation,initialFolder:folder,isOpen:true};captured.app.dialogs.push(modal);return modal}
      `, loader: "js", resolveDir: join(root, "client")}));
    }}],
  });
  api = require(outfile);
});
after(async () => {
  assert.ok(resolve(directory).startsWith(resolve(root, ".runtime") + sep));
  await rm(directory, {recursive: true, force: true});
});

// Real Vault, capture, gesture and batch-operation classes. Only chooser DOM and
// transport are declared ports; taking/retiring an offer may perform no storage IO.
function fixture() {
  const vault = new api.Vault(async () => assert.fail("A retired selection reached storage"));
  const snapshot = {root: "owned-vault", name: "Owned", folders: ["Tree", "Tree/Empty", "To"], files: [
    {path:"Tree/Note.md",name:"Note.md",basename:"Note",extension:"md",stat:{mtime:1,ctime:1,size:9}},
    {path:"Raw.bin",name:"Raw.bin",basename:"Raw",extension:"bin",stat:{mtime:2,ctime:2,size:4}},
  ]};
  vault.setSnapshot(snapshot);
  const document = {defaultView:{closed:false},body:{isConnected:true},modals:[],querySelectorAll(){return this.modals}};
  const anchor = {ownerDocument:document,isConnected:true,checkVisibility:()=>true};
  const parent={}, tree={}, group={}, plugin={}, mutation={};
  const view={isLoaded:true,getViewType:()=>"file-explorer",containerEl:anchor};
  const leaf={id:"files",view,parent,pinned:false,getRoot:()=>tree,isVisible:()=>true};
  const workspace={windows:[],layoutReady:true,isChangingLayout:false,isChangingFiles:false,registeredViewCreators:{"file-explorer":{},markdown:{}},
    getLeafById:id=>id===leaf.id?leaf:null,getGroup:()=>group,viewTypeForExtension:ext=>ext==="md"?"markdown":null,ownsFileMutation:token=>token===mutation};
  leaf.workspace=workspace;
  const app={vault,workspace,dialogs:[],changingVault:false,core:{busy:false,isEnabled:()=>true,getPluginById:()=>plugin},internalPlugins:{getEnabledPluginById:()=>plugin}};
  const files=[vault.getFolderByPath("Tree"),vault.getFileByPath("Raw.bin")];
  const plan={revision:1,items:files.map(file=>({path:file.path,file}))};
  const data=new Map(),transfer={setData:(k,v)=>data.set(k,v),getData:k=>data.get(k)??"",clearData:k=>data.delete(k),get types(){return [...data.keys()]}};
  return {app,vault,snapshot,document,anchor,leaf,files,plan,transfer,mutation,
    capture:()=>api.captureFileMove(app,files,document,leaf),
    target:()=>api.captureExplorerDropTarget(app,vault.getFolderByPath("To"),anchor,()=>true,leaf),
    begin:()=>api.beginMixedExplorerDrag(app,transfer,{source:anchor,plan,document,leaf,gestureCurrent:()=>true,leaseCurrent:()=>true})};
}

function reselectSameVault(f) {
  const root=f.vault.getRoot(), adapter=f.vault.adapter, original=f.files.map(file=>file), owner=f.vault.getAdapterOwner();
  f.vault.beginSelection();
  f.vault.setSnapshot(f.snapshot);
  assert.equal(f.vault.getRoot(),root);
  assert.equal(f.vault.adapter,adapter);
  assert.ok(original.every(file=>f.vault.getAbstractFileByPath(file.path)===file));
  assert.notEqual(f.vault.getAdapterOwner(),owner);
}

test("same-root reselection retires a captured mixed group without relying on changed paths or a transient ownership check", () => {
  const f=fixture(), offer=f.capture();assert.ok(offer.current());
  reselectSameVault(f);
  assert.equal(offer.current(),false);
  assert.equal(f.capture().current(),true,"A fresh offer in the new selection remains usable");
});

test("same-root reselection retires a receiving Files owner even when its folder and pane survive", () => {
  const f=fixture(), target=f.target();assert.equal(target(),true);
  reselectSameVault(f);
  assert.equal(target(),false);
  assert.equal(f.target()(),true);
});

test("same-root reselection retires the shared Files menu while a newly captured menu remains current", () => {
  const f=fixture(), source=api.captureFileMenuSource(f.app,f.anchor,f.leaf);assert.equal(source.current(),true);
  reselectSameVault(f);
  assert.equal(source.current(),false);
  assert.equal(api.captureFileMenuSource(f.app,f.anchor,f.leaf).current(),true);
});

for (const action of ["move","copy"]) {
  test(`same-root reselection refuses an accepted ${action} drop before opening its queued review`, () => {
    const f=fixture(), drag=f.begin(), target=f.target(), destination=f.vault.getFolderByPath("To");
    assert.ok(drag);assert.equal(drag.acceptDrop(destination,target,action),true);
    api.retireExplorerNoteDrag(f.app,drag);
    reselectSameVault(f);
    drag.review(destination,target);
    assert.deepEqual(f.app.dialogs,[]);
  });
  test(`same-root reselection retires an already opened ${action} review before confirmation`, () => {
    const f=fixture(), drag=f.begin(), target=f.target(), destination=f.vault.getFolderByPath("To");
    assert.equal(drag.acceptDrop(destination,target,action),true);api.retireExplorerNoteDrag(f.app,drag);drag.review(destination,target);
    assert.equal(f.app.dialogs.length,1);const operation=f.app.dialogs[0].operation;assert.equal(operation.current(),true);
    reselectSameVault(f);
    assert.equal(operation.current(),false);
  });
}

test("the ordinary default-sidebar folder source uses the real shared gesture and retains no selection-mode requirement",()=>{
 const f=fixture(),classes=new Set(),row={classList:{add:name=>classes.add(name),remove:name=>classes.delete(name)}};f.anchor.contains=node=>node===row;
 const sidebar=Object.assign(Object.create(api.SidebarFileSelection.prototype),{app:f.app,tree:f.anchor,owner:()=>true,mode:false,nativeMode:false,epoch:0,stamp:null,drag:null,dragRows:[],hover:null,count:{textContent:""},file:()=>f.files[0],rows:()=>[row]});
 assert.equal(sidebar.beginDrag(row,f.transfer),true);assert.equal(sidebar.enabled,false);assert.deepEqual(sidebar.drag.plan.items.map(i=>i.file),[f.files[0]]);assert.equal(sidebar.drag.current(),true);assert.equal(f.transfer.getData("text/plain"),"");assert.equal(f.app.dialogs.length,0);
 reselectSameVault(f);assert.equal(sidebar.drag.current(),false);sidebar.clearDrag();assert.equal(classes.size,0);
});
