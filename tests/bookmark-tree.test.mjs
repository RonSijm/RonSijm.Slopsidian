import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { root } from "./host.mjs";
let directory, Bookmarks, BookmarkTreeDrag, BookmarkTreeSelection, relocateBookmarks, insertBookmarks, removeBookmarks, bookmarkDropPreview, bookmarkDropIsNoop, BOOKMARK_TREE_DRAG, Events, TFile, TFolder, beginPropertyNoteDrag, publishExplorerNoteDrag, EXPLORER_FILE_DRAG, retireLeafMenuIntent;
before(async () => {
  await mkdir(join(root, ".runtime"), { recursive: true }); directory = await mkdtemp(join(root, ".runtime/bookmark-tree-tests-"));
  const outfile = join(directory, "bundle.cjs");
  await build({ stdin: { contents: 'export {Bookmarks} from "./client/bookmarks";export * from "./client/bookmark-tree-model";export {BookmarkTreeDrag,BOOKMARK_TREE_DRAG} from "./client/bookmark-tree-drag";export {Events} from "./client/events";export {TFile,TFolder} from "./client/vault";export {beginPropertyNoteDrag} from "./client/property-note-drag";export {publishExplorerNoteDrag,EXPLORER_FILE_DRAG} from "./client/explorer-note-drag";export {retireLeafMenuIntent} from "./client/leaf-menu-intent";', resolveDir: root }, outfile, bundle: true, platform: "node", format: "cjs", logLevel: "silent" });
  ({ Bookmarks, BookmarkTreeDrag, BookmarkTreeSelection, relocateBookmarks, insertBookmarks, removeBookmarks, bookmarkDropPreview, bookmarkDropIsNoop, BOOKMARK_TREE_DRAG, Events, TFile, TFolder, beginPropertyNoteDrag, publishExplorerNoteDrag, EXPLORER_FILE_DRAG, retireLeafMenuIntent } = createRequire(import.meta.url)(outfile));
});
after(async () => { if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/bookmark-tree-tests-[^/]+$/); await rm(directory, { recursive: true }); } });
const item = (title, ctime) => ({ type: "file", title, path: title + ".md", ctime, future: { keep: [false, "λ"] } });
const fixtureItems = () => [item("A", 1), item("B", 2), item("C", 3), { type: "group", title: "Group", ctime: 4, future: "opaque", items: [item("Child", 5)] }];
const plain = { alt: false, shift: false, mod: false };

test("Alt selection includes the previous anchor, toggles without navigation and retains visible order", () => {
  const entries = fixtureItems(), s = new BookmarkTreeSelection();
  assert.equal(s.click(entries, entries[0], plain), false);
  assert.equal(s.click(entries, entries[2], { ...plain, alt: true }), true); assert.deepEqual(s.selected(entries), [entries[0], entries[2]]);
  const revision = s.revision;
  s.click(entries, entries[2], { ...plain, alt: true }); s.click(entries, entries[2], { ...plain, alt: true });
  assert.ok(s.revision > revision); assert.deepEqual(s.selected(entries), [entries[0], entries[2]]);
  assert.equal(s.click(entries, entries[1], { ...plain, mod: true, alt: true }), false); assert.deepEqual(s.selected(entries), []);
});
test("Shift selection adds a range and Shift arrows extend without replacing existing selected entries", () => {
  const entries = fixtureItems(), s = new BookmarkTreeSelection();s.click(entries, entries[0], plain);
  assert.equal(s.click(entries, entries[2], { ...plain, shift: true }), true); assert.deepEqual(s.selected(entries), entries.slice(0, 3));
  s.extend(entries[2], entries[3]); assert.deepEqual(s.selected(entries), entries);
  const selected = s.drag(entries, entries[1]); assert.deepEqual(selected, entries);
});
test("hidden or recreated items cannot inherit selection from equal paths or creation times", () => {
  const entries = fixtureItems(), s = new BookmarkTreeSelection();s.drag(entries, entries[0]);
  s.reconcile(structuredClone(entries)); assert.deepEqual(s.selected(entries), []);
  s.drag(entries, entries[1]);s.reconcile([entries[0]]);assert.deepEqual(s.selected(entries), []);
});
test("dragging an unselected row replaces the drag selection while dragging a selected row preserves it", () => {
  const entries = fixtureItems(), s = new BookmarkTreeSelection();s.restore(entries.slice(0, 2));
  assert.deepEqual(s.drag(entries, entries[1]), entries.slice(0, 2));assert.deepEqual(s.drag(entries, entries[2]), [entries[2]]);
});
test("context actions preserve selection insertion order while tree dragging follows tree order", () => {
  const entries=fixtureItems(),s=new BookmarkTreeSelection();s.click(entries,entries[0],plain);s.click(entries,entries[2],{...plain,alt:true});s.click(entries,entries[1],{...plain,alt:true});
  assert.deepEqual(s.insertion(entries),[entries[0],entries[2],entries[1]]);assert.deepEqual(s.drag(entries,entries[0]),entries.slice(0,3));
});
test("folded descendants keep their earlier selection while visible range input remains bounded to painted rows", () => {
  const entries=fixtureItems(),child=entries[3].items[0],all=[...entries,child],s=new BookmarkTreeSelection();s.restore([child]);
  s.reconcile(all);s.click(entries,entries[0],{...plain,alt:true},all);assert.deepEqual(s.insertion(all),[child,entries[0]]);
  assert.deepEqual(s.drag(all,entries[0]),[entries[0],child]);
});
test("acknowledged clone relationships retain selection insertion order even with duplicate paths and timestamps", () => {
  const first=item("Same",1),second={...structuredClone(first),future:{keep:"second"}},s=new BookmarkTreeSelection();s.restore([second,first]);
  const firstCopy=structuredClone(first),secondCopy=structuredClone(second);s.remap(new Map([[first,firstCopy],[second,secondCopy]]));
  assert.deepEqual(s.insertion([firstCopy,secondCopy]),[secondCopy,firstCopy]);assert.deepEqual(s.insertion([first,second]),[]);
});
test("multi-item end moves preserve native constant-index ordering and all unknown data", () => {
  const items = fixtureItems(), original = structuredClone(items), result = relocateBookmarks(items, [[1], [0]], { parent: [], index: 4 });
  assert.equal(result.changed, true);assert.deepEqual(items, [original[2], original[3], original[0], original[1]]);assert.deepEqual(result.paths, [[2], [3]]);
});
test("native repeated insertion at group index zero reverses that batch, rather than inventing stable append semantics", () => {
  const items = fixtureItems(), original = structuredClone(items);relocateBookmarks(items, [[0], [1]], { parent: [3], index: 0 });
  assert.deepEqual(items, [original[2], { ...original[3], items: [original[1], original[0], ...original[3].items] }]);
});
test("nested selections use captured item references as addresses shift and never retarget adjacent siblings", () => {
  const items = fixtureItems(), original = structuredClone(items);relocateBookmarks(items, [[3], [3, 0]], { parent: [], index: 0 });
  assert.deepEqual(items, [original[3].items[0], { ...original[3], items: [] }, ...original.slice(0, 3)]);
});
test("same-position and adjacent insertion choices are no-ops; cycles and invalid or repeated sources refuse before changes", () => {
  for (const index of [0, 1]) { const items = fixtureItems(), original = structuredClone(items);assert.equal(relocateBookmarks(items, [[0]], { parent: [], index }).changed, false);assert.deepEqual(items, original);assert.equal(bookmarkDropIsNoop([[0]], { parent: [], index }), true); }
  for (const [paths, location] of [ [[[3]], {parent:[3],index:0}], [[[0],[0]], {parent:[],index:1}], [[[88]], {parent:[],index:0}], [[[0]], {parent:[0],index:0}], [[[0]], {parent:[],index:99}] ]) {
    const items = fixtureItems(), original = structuredClone(items);assert.throws(() => relocateBookmarks(items, paths, location));assert.deepEqual(items, original);
  }
});
test("incoming copies use native constant-index insertion while mixed batch removal preserves unrelated fields", () => {
  const items = fixtureItems(), original = structuredClone(items), additions = [item("Copy A", 8), { type:"folder",path:"Folder",ctime:9,future:false }];
  insertBookmarks(items, additions, { parent:[3],index:0 });assert.deepEqual(items[3].items, [additions[1], additions[0], original[3].items[0]]);
  removeBookmarks(items, [[0], [3], [3, 0]]);assert.deepEqual(items, original.slice(1, 3));
});
test("placement uses original root edges, narrow group edges, expanded group centers and collapsed hover positions", () => {
  const rows = [{path:[0],group:false,collapsed:false,top:10,bottom:40},{path:[1],group:true,collapsed:false,top:40,bottom:70},{path:[1,0],group:false,collapsed:false,top:70,bottom:100}];
  assert.deepEqual(bookmarkDropPreview(rows, 2, [], 5).parent, []);assert.equal(bookmarkDropPreview(rows, 2, [], 5).index, 0);
  assert.equal(bookmarkDropPreview(rows, 2, [], 110).index, 2);
  const center=bookmarkDropPreview(rows,2,[],55);assert.deepEqual(center.parent,[1]);assert.equal(center.index,0);assert.deepEqual(center.overGroup,[1]);
  const top=bookmarkDropPreview(rows,2,[],40.2);assert.deepEqual(top.parent,[]);assert.equal(top.index,1);assert.equal(top.overGroup,null);
  const collapsed=bookmarkDropPreview([{...rows[1],collapsed:true}],2,[],55);assert.deepEqual(collapsed.parent,[]);assert.equal(collapsed.index,2);assert.deepEqual(collapsed.overGroup,[1]);
  assert.equal(bookmarkDropPreview(rows,2,[[1]],85).row.join("."),"0");assert.equal(bookmarkDropPreview(rows,2,[],NaN),null);
});

function fixture() {
  const state={visible:true,usable:true,tree:{},root:{},group:null,enabled:true},writes=[],errors=[],commits=[];
  const files=new Map(),vault=Object.assign(new Events(),{rootPath:"vault",readOnly:false,adapter:{},configDir:".obsidian",getAdapterOwner(){return this.adapter},getRoot:()=>state.root,getAbstractFileByPath:path=>files.get(path)??null,getFileByPath:path=>files.get(path) instanceof TFile?files.get(path):null});
  const core={busy:false,isEnabled:()=>state.enabled,getEnabledPluginById:()=>state.enabled?host:null,run:callback=>Promise.resolve().then(callback)};
  const app={vault,core,changingVault:false};
  const doc=Object.assign(new EventTarget(),{defaultView:Object.assign(new EventTarget(),{closed:false})});
  const makeElement=()=>{const classes=new Set();return Object.assign(new EventTarget(),{ownerDocument:doc,isConnected:true,style:{},dataset:{},classes,
    classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),toggle:(v,on)=>on?classes.add(v):classes.delete(v)},setAttribute(){},remove(){this.parentElement=null}})};
  doc.createElement=makeElement;const tree=makeElement();tree.scrollTop=0;tree.getBoundingClientRect=()=>({top:0});tree.append=e=>{e.parentElement=tree};
  const rows=fixtureItems().map((entry,index)=>{const row=makeElement();row.dataset={bookmarkAddress:String(index),bookmarkType:entry.type};row.getBoundingClientRect=()=>({top:10+index*30,bottom:40+index*30});row.getAttribute=()=>entry.type==="group"?"true":null;return row});
  tree.contains=row=>rows.includes(row);tree.querySelectorAll=()=>rows;
  const container=makeElement(),view={app,isLoaded:true,containerEl:container,register(){}};container.contains=element=>element===tree||rows.includes(element);
  const parent={},leaf=view.leaf={id:"source",view,parent,pinned:false,getRoot:()=>state.tree,isVisible:()=>state.visible};
  const workspace=app.workspace=Object.assign(new Events(),{canUseLeaf:()=>state.usable,getLeafById:id=>id===leaf.id?leaf:null,getGroup:()=>state.group,leaves:()=>[leaf]});leaf.workspace=workspace;
  const host=new Bookmarks(app);host.document={root:"vault",version:"v1",data:{items:fixtureItems(),unknown:{keep:[true,"Ω"]}}};
  app.configuration={getOwner(){return this},write:async(source,data)=>{writes.push(structuredClone(data));return {...source,version:"v"+(writes.length+1),data:structuredClone(data)}}};
  const surface={view,host,tree,available:()=>true,expand(){},committed:paths=>commits.push(paths),error:message=>errors.push(message)};
  const drag=new BookmarkTreeDrag(surface),data=new Map(),transfer={types:[],effectAllowed:"none",dropEffect:"none",setData(key,value){data.set(key,value);this.types=[...data.keys()]},getData:key=>data.get(key)??""};
  const event=(y=145)=>({dataTransfer:transfer,clientY:y,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},stopPropagation(){}});
  const offerDrop=y=>{drag.over(event(y));drag.drop(event(y))};
  return {state,app,host,view,leaf,tree,rows,drag,transfer,event,offerDrop,writes,errors,commits,data,files,dispose:()=>drag.dispose()};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test("a consumed real app token survives dragend through its queued exact acknowledgement", async () => {
  const f=fixture(),before=structuredClone(f.host.document.data);
  assert.equal(f.drag.begin(f.transfer,f.rows[0],[[0]],()=>true),true);f.offerDrop();f.drag.end();await settle();
  assert.equal(f.writes.length,1);assert.deepEqual(f.host.document.data,{...before,items:[...before.items.slice(1),before.items[0]]});assert.deepEqual(f.errors,[]);assert.deepEqual(f.commits,[[[3]]]);f.dispose();
});
test("an acknowledged group drop rebases each pane independently without transferring or reversing its selection", async () => {
  const f=fixture(),source=new BookmarkTreeSelection(),destination=new BookmarkTreeSelection(),before=f.host.items;
  source.restore([before[0],before[1]]);destination.restore([before[2]]);
  f.host.on("items-acknowledged",mapping=>{source.remap(mapping);destination.remap(mapping)});
  await f.host.dropItems([[0],[1]],null,{parent:[3],index:0},f.host.version,()=>true);
  const all=f.host.entries().map(entry=>entry.item);assert.deepEqual(source.insertion(all).map(item=>item.ctime),[1,2]);assert.deepEqual(destination.insertion(all).map(item=>item.ctime),[3]);
  assert.deepEqual(f.host.items[1].items.map(item=>item.ctime),[2,1,5]);f.dispose();
});
test("failed writes and same-version reloads cannot manufacture acknowledged selection identities", async () => {
  const f=fixture(),s=new BookmarkTreeSelection(),before=f.host.items[0];s.restore([before]);let calls=0;
  f.host.on("items-acknowledged",mapping=>{calls++;s.remap(mapping)});f.app.configuration.write=async()=>{throw Error("Controlled write refused")};
  await assert.rejects(f.host.dropItems([[0]],null,{parent:[],index:4},f.host.version,()=>true),/Controlled write refused/);assert.equal(calls,0);assert.deepEqual(s.insertion(f.host.items),[before]);
  f.host.document={...f.host.document,data:structuredClone(f.host.document.data)};s.reconcile(f.host.entries().map(entry=>entry.item));assert.deepEqual(s.insertion(f.host.items),[]);f.dispose();
});
test("foreign, empty and replayed transfer tokens cannot authorize bookmark writes", async () => {
  for(const token of ["foreign",""]){const f=fixture();f.drag.begin(f.transfer,f.rows[0],[[0]],()=>true);f.data.set(BOOKMARK_TREE_DRAG,token);f.offerDrop();await settle();assert.equal(f.writes.length,0);f.dispose()}
  const f=fixture();f.drag.begin(f.transfer,f.rows[0],[[0]],()=>true);f.offerDrop();await settle();f.offerDrop();await settle();assert.equal(f.writes.length,1);f.dispose();
});
test("source selection, ownership, configuration and readonly changes refuse queued drops without partial data", async () => {
  const changes=[f=>{f.leaf.pinned=true},f=>{f.leaf.parent={}},f=>{f.state.group={}},f=>{f.state.visible=false},f=>{f.state.enabled=false},f=>{f.app.vault.readOnly=true},f=>{f.app.vault.adapter={}},f=>{f.host.dataRevision++},f=>{f.host.items[0]={...f.host.items[0]}}];
  for(const change of changes){const f=fixture();f.drag.begin(f.transfer,f.rows[0],[[0]],()=>true);f.offerDrop();change(f);await settle();assert.equal(f.writes.length,0);assert.equal(f.commits.length,0);assert.equal(f.errors.length,1);f.dispose()}
  const f=fixture();let epoch=0;f.drag.begin(f.transfer,f.rows[0],[[0]],()=>epoch===0);f.offerDrop();epoch++;await settle();assert.equal(f.writes.length,0);f.dispose();
});
test("accepted no-op drops keep the configuration version and do not write", async () => {
  const f=fixture();f.drag.begin(f.transfer,f.rows[0],[[0]],()=>true);f.offerDrop(5);await settle();assert.equal(f.writes.length,0);assert.equal(f.host.version,"v1");assert.deepEqual(f.errors,[]);f.dispose();
});
test("invalidated destination intent remains retired even when the visible values are restored", async () => {
  const f=fixture();f.drag.begin(f.transfer,f.rows[0],[[0]],()=>true);f.offerDrop();f.drag.invalidate();await settle();assert.equal(f.writes.length,0);assert.equal(f.commits.length,0);f.dispose();
});
test("a painted destination cannot be silently replaced between hover and drop", async () => {
  const f=fixture();f.drag.begin(f.transfer,f.rows[0],[[0]],()=>true);f.drag.over(f.event(115));f.host.items[3]={...f.host.items[3]};f.drag.drop(f.event(115));await settle();assert.equal(f.writes.length,0);assert.equal(f.errors.length,1);f.dispose();
});
test("dropping without the offered position refuses instead of adopting a new destination", async () => {
  const f=fixture();f.drag.begin(f.transfer,f.rows[0],[[0]],()=>true);f.drag.over(f.event(145));f.drag.drop(f.event(5));await settle();assert.equal(f.writes.length,0);f.dispose();
});
test("a real property-link capability copies an exact heading/alias and remains guarded after source dragend", async () => {
  const f=fixture(),file=Object.assign(Object.create(TFile.prototype),{vault:f.app.vault,path:"Incoming.md",basename:"Incoming",extension:"md"});f.files.set(file.path,file);
  const end=beginPropertyNoteDrag(f.app,f.transfer,[{file,subpath:"#Intro λ",alias:"Visible alias"}],{source:f.rows[0],current:()=>true,leaseCurrent:()=>true});assert.equal(typeof end,"function");
  f.offerDrop();end();await settle();assert.equal(f.writes.length,1);const added=f.host.items.at(-1);assert.deepEqual({...added,ctime:0},{type:"file",path:"Incoming.md",subpath:"#Intro λ",title:"Visible alias",ctime:0});assert.equal(file.path,"Incoming.md");assert.deepEqual(f.errors,[]);f.dispose();
});
test("an app-owned mixed Files capability copies files and folders without invoking a filesystem review", async () => {
  const f=fixture(),file=Object.assign(Object.create(TFile.prototype),{vault:f.app.vault,path:"Incoming.bin"}),folder=Object.assign(Object.create(TFolder.prototype),{vault:f.app.vault,path:"Folder"});f.files.set(file.path,file);f.files.set(folder.path,folder);
  const token="mixed-owned",source={source:{},root:"vault",token,mime:EXPLORER_FILE_DRAG,plan:{revision:1,items:[{path:file.path,file},{path:folder.path,file:folder}]},current:()=>true,leaseCurrent:()=>true,cleanups:new Set(),review:()=>assert.fail("Bookmark copies cannot move files")};
  publishExplorerNoteDrag(f.app,source);f.transfer.setData(EXPLORER_FILE_DRAG,token);f.offerDrop();await settle();assert.equal(f.writes.length,1);assert.deepEqual(f.host.items.slice(-2).map(({ctime,...item})=>item),[{type:"folder",path:"Folder"},{type:"file",path:"Incoming.bin"}]);assert.deepEqual(f.errors,[]);f.dispose();
});
test("an accepted mixed Files copy refuses changed-and-restored source pane intent after dragend", async () => {
  for (const change of ["pin", "group"]) {
    const f=fixture(), before=structuredClone(f.host.document.data), sourceView={...f.view,containerEl:{...f.view.containerEl}}, sourceLeaf={...f.leaf,id:"files-source",parent:{},view:sourceView};sourceView.leaf=sourceLeaf;
    f.app.workspace.getLeafById=id=>id===sourceLeaf.id?sourceLeaf:id===f.leaf.id?f.leaf:null;
    f.app.workspace.leaves=()=>[f.leaf,sourceLeaf];let group=null;f.app.workspace.getGroup=leaf=>leaf===sourceLeaf?group:null;
    const file=Object.assign(Object.create(TFile.prototype),{vault:f.app.vault,path:"Incoming.bin"});f.files.set(file.path,file);
    const token="separate-files-pane",source={source:{},leaf:sourceLeaf,root:"vault",token,mime:EXPLORER_FILE_DRAG,plan:{revision:1,items:[{path:file.path,file}]},current:()=>true,leaseCurrent:()=>true,cleanups:new Set(),review:()=>assert.fail("No filesystem transfer")};
    publishExplorerNoteDrag(f.app,source);f.transfer.setData(EXPLORER_FILE_DRAG,token);f.offerDrop();
    // The destination stays exact. A source pin/group cycle still retires its own menu intent.
    if(change==="pin"){sourceLeaf.pinned=true;retireLeafMenuIntent(sourceLeaf);sourceLeaf.pinned=false;retireLeafMenuIntent(sourceLeaf)}else{group={};retireLeafMenuIntent(sourceLeaf);group=null;retireLeafMenuIntent(sourceLeaf)}
    await settle();assert.equal(f.writes.length,0);assert.deepEqual(f.host.document.data,before);assert.equal(f.errors.length,1);f.dispose();
  }
});

test("mixed incoming folder selections use the observed native path-prefix reduction", async () => {
  const f=fixture(),folder=Object.assign(Object.create(TFolder.prototype),{vault:f.app.vault,path:"Folder"});
  const files=[folder,...["Folder/Child.md","Folderish.md"].map(path=>Object.assign(Object.create(TFile.prototype),{vault:f.app.vault,path}))];for(const file of files)f.files.set(file.path,file);
  const token="native-reduced",source={source:{},root:"vault",token,mime:EXPLORER_FILE_DRAG,plan:{revision:1,items:files.map(file=>({path:file.path,file}))},current:()=>true,leaseCurrent:()=>true,cleanups:new Set(),review:()=>assert.fail("No filesystem transfer")};
  publishExplorerNoteDrag(f.app,source);f.transfer.setData(EXPLORER_FILE_DRAG,token);f.offerDrop();await settle();assert.equal(f.writes.length,1);assert.deepEqual({...f.host.items.at(-1),ctime:0},{type:"folder",path:"Folder",ctime:0});f.dispose();
});
test("accepted incoming targets permanently refuse a rename/restore or a same-path replacement", async () => {
  for(const replace of [false,true]){const f=fixture(),file=Object.assign(Object.create(TFile.prototype),{vault:f.app.vault,path:"Incoming.md",basename:"Incoming",extension:"md"});f.files.set(file.path,file);
    beginPropertyNoteDrag(f.app,f.transfer,[{file}],{source:f.rows[0],current:()=>true,leaseCurrent:()=>true});f.offerDrop();
    if(replace){f.files.set(file.path,Object.assign(Object.create(TFile.prototype),{...file}))}else{file.path="Changed.md";f.app.vault.trigger("rename",file,"Incoming.md");file.path="Incoming.md";f.app.vault.trigger("rename",file,"Changed.md")}
    await settle();assert.equal(f.writes.length,0);assert.equal(f.errors.length,1);f.dispose();
  }
});
