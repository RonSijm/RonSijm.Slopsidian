import assert from "node:assert/strict";
import { before, after, test } from "node:test";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join, relative } from "node:path";
import { root } from "./host.mjs";

let directory, api;
before(async () => {
  directory = await mkdtemp(join(root, ".runtime/linked-view-menu-tests-")); const output = join(directory, "linked.cjs");
  await build({ stdin: { contents: `export * from "./client/linked-view-menu";export {Events} from "./client/events";export {TFile} from "./client/vault";export {ItemView,FileView} from "./client/views";export {OutlineView} from "./client/outline-view";export {BacklinkPane} from "./client/backlink-view";export {OutgoingPaneView} from "./client/outgoing-pane-view";export {PropertiesView} from "./client/properties";export {LocalGraphView} from "./client/graph";export {BasesView} from "./client/bases";export {BaseDocument,queryBase} from "./client/bases-model";export {BaseGroupFolds} from "./client/bases-group-state";export {Workspace} from "./client/workspace";`, resolveDir: root, loader: "ts" }, outfile: output, bundle: true, platform: "node", format: "cjs", logLevel: "silent", plugins: [{ name: "private-properties-view-test-export", setup(plugin) {
    plugin.onLoad({ filter: /[\\/]client[\\/]properties\.ts$/ }, async args => ({ contents: await readFile(args.path, "utf8") + "\nexport {PropertiesView};\n", loader: "ts" }));
  } }] });
  api = createRequire(import.meta.url)(output);
});
after(async () => { if (directory) { assert.match(relative(root, directory).replaceAll("\\", "/"), /^\.runtime\/linked-view-menu-tests-[^/]+$/); await rm(directory, { recursive: true }); } });
const drain = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
class OfferedMenu {
  items = []; configs = new Map();
  setSectionSubmenu(section, config) { this.configs.set(section, config); return this; }
  addItem(configure) {
    const item = { dom: { dataset: {} } }; for (const key of ["Title", "Icon", "Section", "Disabled", "Checked"]) item["set" + key] = value => { item[key.toLowerCase()] = value; return item; };
    item.onClick = callback => { item.callback = callback; return item; }; configure(item); this.items.push(item); return this;
  }
}
function fixture(type = "outline") {
  const { Events, TFile, ItemView } = api, workspace = new Events(), files = new Map(), groups = new Map(), calls = [], document = {}, vaultRoot = {}, tree = {};
  const vault = { rootPath: "C:/owned-vault", adapter: {}, readOnly: false, getRoot: () => vaultRoot, getFileByPath: path => files.get(path) ?? null, getAbstractFileByPath: path => files.get(path) ?? null };
  const file = path => { const name = path.split("/").at(-1), value = new TFile(vault, { path, name, basename: name.replace(/\.md$/, ""), extension: "md", stat: { size: 10, mtime: 1, ctime: 1 } }); files.set(path, value); return value; };
  const a = file("A.md"), b = file("B.md"), unrelated = file("Other.md");
  const ids = ["graph", "backlink", "outgoing-link", "outline", "properties", "bases"], providers = new Map(ids.map(id => [id, { id }])), enabled = new Set(ids);
  const app = { vault, workspace, changingVault: false, core: { busy: false, isEnabled: id => enabled.has(id), getEnabledPluginById: id => providers.get(id) }, metadataCache: { getDocument: () => null }, properties: { id: "properties", busy: false, currentFile: () => unrelated } };
  const parent = { children: [] }, leaves = [];
  Object.assign(workspace, { app, isChangingFiles: false, isChangingLayout: false, registeredViewCreators: Object.fromEntries(["localgraph", "backlink", "outgoing-link", "outline", "file-properties", "bases"].map(type => [type, () => {}])),
    getLeafById: id => leaves.find(leaf => leaf.id === id) ?? null, getGroup: leaf => groups.get(leaf.id) ?? null, getGroupLeaves: group => leaves.filter(leaf => groups.get(leaf.id) === group),
    getActiveFile: () => unrelated, requestSaveLayout: async () => { calls.push(["save-layout"]); }, canMoveLeaf: () => true, popoutSupport: () => ({ok:false,reason:"Fixture host has no popouts"}),
    openLinkedView: async (...args) => { calls.push(["open-linked", ...args]); return {}; }, onStartLink: leaf => calls.push(["start-link", leaf]),
  });
  const attach = (view, id) => {
    const leaf = Object.assign(new Events(), { id, workspace, parent, pinned: false, getRoot: () => tree, isVisible: () => true });
    leaf.setGroup = group => { if (group) groups.set(id, group); else groups.delete(id); leaf.trigger("group-change", group); };
    Object.assign(view, { app, leaf, sourceRoot: vault.rootPath, containerEl: { isConnected: true, ownerDocument: document } }); Object.defineProperty(view, "isLoaded", { value: true, writable: true, configurable: true });
    leaf.view = view; leaves.push(leaf); parent.children.push(leaf); return leaf;
  };
  const sourceView = Object.create(ItemView.prototype); sourceView.file = b; const source = attach(sourceView, "source");
  const classes = { outline: api.OutlineView, backlink: api.BacklinkPane, "outgoing-link": api.OutgoingPaneView, "file-properties": api.PropertiesView, localgraph: api.LocalGraphView, bases: api.BasesView };
  const view = Object.create(classes[type].prototype), leaf = attach(view, "target");
  Object.assign(view, { options: { file: a.path, followActiveFile: true, foldedHeadings: [], foldedGroups: [], expandedGroups: [] }, local: true, properties: app.properties,
    generation: 0, navigationToken: 0, request: 0, revision: 0, signature: "", opening: false, rendered: null, filteredFolds: new Set(), groups: [], sources: new Map(),
    tree: { replaceChildren() {}, querySelectorAll: () => [], setAttribute() {} }, status: {}, nodes: [], snapshot: null, focusKey: "", activeKey: "", message: "",
    refresh(...args) { calls.push(["refresh", ...args]); }, schedule(...args) { calls.push(["schedule", ...args]); },
  });
  if (type === "localgraph") { view.file = a; view.pane = { refresh: () => calls.push(["graph-refresh"]) }; }
  groups.set(source.id, "group"); groups.set(leaf.id, "group"); workspace.activeLeaf = { id: "unrelated-peer" };
  return { app, workspace, vault, vaultRoot, files, groups, calls, a, b, unrelated, providers, enabled, sourceView, source, view, leaf, parent, tree, document, type };
}

test("ItemView window actions serve hidden, inactive, read-only and foreign-document tabs without running pane hooks or saving", () => {
  for (const hidden of [false,true]) for (const readOnly of [false,true]) {
    const f=fixture(),menu=new OfferedMenu(),active=f.workspace.activeLeaf,window={closed:false}; f.document.defaultView=window; f.vault.readOnly=readOnly; f.source.isVisible=()=>!hidden;
    const history=f.source.history=[{state:{file:f.b.path},eState:{cursor:3}}],editor=f.sourceView.editor={cm:{state:{doc:{}}}},session=f.sourceView.session={dirty:true,text:"unsaved"};
    f.workspace.popoutSupport=()=>({ok:true});f.workspace.canPopoutLeaf=()=>true;
    f.workspace.popoutLeaf=leaf=>{assert.equal(leaf,f.source);assert.equal(leaf.view,f.sourceView);assert.equal(leaf.history,history);assert.equal(leaf.view.editor,editor);assert.equal(leaf.view.session,session);return window;};
    f.sourceView.onPaneMenu=()=>assert.fail("Hidden pane hooks must not be used by a tab action");
    f.sourceView.onTabMenu(menu); const action=menu.items.find(item=>item.title==="Move to new window");
    assert.ok(action);assert.equal(action.icon,"lucide-picture-in-picture");assert.equal(action.section,"open");assert.equal(action.disabled,false);assert.equal(action.dom.dataset.tabWindow,"move");
    assert.equal(f.workspace.activeLeaf,active);assert.equal(action.callback(),window);assert.deepEqual(f.calls,[]);assert.equal(session.dirty,true);assert.equal(f.source.history,history);
  }
});

test("ItemView omits unsupported window actions and disables/refuses capability changes before a real move", () => {
  const absent=fixture(),none=new OfferedMenu();absent.sourceView.onTabMenu(none);assert.equal(none.items.some(item=>item.title==="Move to new window"),false);
  for(const initial of [false,true]){
    const f=fixture(),menu=new OfferedMenu();f.document.defaultView={closed:false};let allowed=initial;
    f.workspace.popoutSupport=()=>({ok:true});f.workspace.canPopoutLeaf=()=>allowed;f.workspace.popoutLeaf=()=>assert.fail("Unavailable tab moved");
    f.sourceView.onTabMenu(menu);const action=menu.items.find(item=>item.title==="Move to new window");assert.equal(action.disabled,!initial);allowed=false;assert.throws(()=>action.callback(),/cannot move/);
  }
});

test("retained tab-window callbacks refuse pin/group/document/file/vault/adapter/provider and closing-owner changes", () => {
  for(const change of [f=>f.source.pinned=true,f=>f.groups.set(f.source.id,"new"),f=>f.document.defaultView.closed=true,f=>f.sourceView.containerEl.ownerDocument={},
    f=>f.vault.adapter={},f=>f.vault.rootPath="changed",f=>f.app.vault={...f.vault},f=>f.app.workspace={},f=>f.source.view={},f=>f.sourceView.isLoaded=false,
    f=>f.sourceView.containerEl.isConnected=false,f=>f.sourceView.file=f.a,f=>f.workspace.canMoveLeaf=()=>false,f=>f.app.core.busy=true]){
    const f=fixture(),menu=new OfferedMenu();f.document.defaultView={closed:false};f.workspace.popoutSupport=()=>({ok:true});f.workspace.canPopoutLeaf=()=>true;
    f.workspace.popoutLeaf=()=>assert.fail("A retired owner moved");f.sourceView.onTabMenu(menu);const action=menu.items.find(item=>item.title==="Move to new window");change(f);assert.throws(()=>action.callback(),/changed|cannot move/);assert.deepEqual(f.calls,[]);
  }
});

test("activated providers contribute one owned linked-view section without activating another pane", async () => {
  const f = fixture(), menu = new OfferedMenu(), active = f.workspace.activeLeaf;
  const definitions = [
    ["graph", "localgraph", "Local graph", "vertical", true], ["backlink", "backlink", "Backlinks", "horizontal", false],
    ["outgoing-link", "outgoing-link", "Outgoing links", "horizontal", true], ["outline", "outline", "Outline", "vertical", true], ["properties", "file-properties", "File properties", "horizontal", true],
  ];
  const dispose = definitions.map(([id, type, title, direction, markdownOnly]) => api.registerLinkedViewMenu(f.app, { id, type, title, direction, markdownOnly, icon: "link" }));
  f.workspace.trigger("file-menu", menu, f.b, "tab-header", f.source);
  assert.deepEqual(menu.items.map(item => item.title), definitions.map(row => row[2])); assert.deepEqual(menu.configs.get("view.linked"), { title: "Open linked view", icon: "lucide-link" });
  assert.equal(f.workspace.activeLeaf, active);
  for (const [index, item] of menu.items.entries()) { await item.callback(); assert.deepEqual(f.calls.at(-1), ["open-linked", f.source, definitions[index][1], definitions[index][3]]); }
  dispose.forEach(close => close()); const retired = new OfferedMenu(); f.workspace.trigger("file-menu", retired, f.b, "more-options", f.source); assert.deepEqual(retired.items, []);
  assert.throws(() => menu.items[0].callback(), /provider changed/); assert.equal(f.workspace.activeLeaf, active);
});

for (const [name, mutate] of [
  ["renamed file", f => { f.b.path = "Renamed.md"; }], ["recreated file", f => f.files.set("B.md", {})], ["source view", f => { f.source.view = {}; }],
  ["source parent", f => { f.source.parent = {}; }], ["source root", f => { f.source.getRoot = () => ({}); }], ["source document", f => { f.sourceView.containerEl.ownerDocument = {}; }],
  ["provider instance", f => f.providers.set("outline", {})], ["creator", f => { f.workspace.registeredViewCreators.outline = () => {}; }], ["disabled provider", f => f.enabled.delete("outline")],
  ["vault adapter", f => { f.vault.adapter = {}; }], ["vault root", f => { f.vault.getRoot = () => ({}); }], ["layout transition", f => { f.workspace.isChangingLayout = true; }],
]) test("retained linked-view menu refuses changed " + name, () => {
  const f = fixture(), menu = new OfferedMenu(), close = api.registerLinkedViewMenu(f.app, { id: "outline", type: "outline", title: "Outline", icon: "list", direction: "vertical", markdownOnly: true });
  f.workspace.trigger("file-menu", menu, f.b, "more-options", f.source); assert.equal(menu.items.length, 1); mutate(f); assert.throws(() => menu.items[0].callback(), /provider changed/); assert.deepEqual(f.calls, []); close();
});

test("linked-view contributions omit sidebar contexts, hidden panes and unsupported files", () => {
  const f = fixture(), close = api.registerLinkedViewMenu(f.app, { id: "outline", type: "outline", title: "Outline", icon: "list", direction: "vertical", markdownOnly: true });
  for (const source of ["sidebar-context-menu"]) { const menu = new OfferedMenu(); f.workspace.trigger("file-menu", menu, f.b, source, f.source); assert.deepEqual(menu.items, []); }
  f.source.isVisible = () => false; let menu = new OfferedMenu(); f.workspace.trigger("file-menu", menu, f.b, "tab-header", f.source); assert.deepEqual(menu.items, []);
  f.source.isVisible = () => true; f.b.extension = "pdf"; menu = new OfferedMenu(); f.workspace.trigger("file-menu", menu, f.b, "more-options", f.source); assert.deepEqual(menu.items, []); close();
});

for (const type of ["outline", "backlink", "outgoing-link", "file-properties", "localgraph"]) test(type + " follows its pinned readonly group and ignores unrelated global-active targeting", async () => {
  const f = fixture(type); f.leaf.pinned = true; f.vault.readOnly = true;
  const active = f.workspace.activeLeaf; if (type !== "localgraph") { f.view.syncTarget(); assert.equal(f.view.file, f.a); }
  await f.view.onLinkedNavigation(f.source, f.b, () => true); assert.equal(f.view.file, f.b); assert.equal(f.workspace.activeLeaf, active);
  if (type !== "localgraph") assert.equal(f.view.options.followActiveFile, true, "ordinary unlinked follow preference is preserved");
  const before = f.calls.length; f.view.onLinkedViewCreated(); assert.equal(f.view.resumeLinkedFollow, true); assert.equal(f.calls.length, before, "creation hook records intent without changing files or saving");
});

for (const type of ["outline", "backlink", "outgoing-link", "file-properties", "localgraph"]) test(type + " immediately adopts the other file when its owned group-change binding joins a group", async () => {
  const f = fixture(type); f.groups.delete(f.leaf.id); f.view.options.followActiveFile = false;
  const close = api.bindLinkedViewFollowing(f.view, (source, file, current) => f.view.onLinkedNavigation(source, file, current), () => {});
  f.leaf.setGroup("group"); await drain(); assert.equal(f.view.file, f.b); assert.equal(f.view.options.followActiveFile, false);
  close(); f.groups.set(f.source.id, "other"); f.groups.set(f.leaf.id, "other"); f.sourceView.file = f.unrelated; f.leaf.trigger("group-change"); await drain(); assert.equal(f.view.file, f.b);
});

for (const [name, mutate] of [
  ["different source group", f => f.groups.set(f.source.id, "other")], ["unlinked target", f => f.groups.delete(f.leaf.id)], ["retired target", f => { f.leaf.view = {}; }],
  ["adopted target", f => { f.view.containerEl.ownerDocument = {}; }], ["changed readonly identity", f => { f.vault.readOnly = true; }], ["changed source file", f => { f.sourceView.file = f.unrelated; }],
]) test("captured group navigation retires on " + name, async () => {
  const f = fixture(), current = api.linkedNavigationCurrent(f.view, f.source, f.b); assert.equal(current(), true); mutate(f); assert.equal(current(), false);
  await f.view.onLinkedNavigation(f.source, f.b, current); assert.equal(f.view.file, f.a); assert.deepEqual(f.calls, []);
});

test("real Outline refresh refuses a delayed read after its source navigation epoch changes", async () => {
  const f = fixture(); delete f.view.refresh; f.view.updateControls = () => {}; f.view.renderTree = () => assert.fail("Retired read rendered");
  let resolve, current = true; f.vault.read = () => new Promise(done => { resolve = done; });
  const pending = f.view.onLinkedNavigation(f.source, f.b, () => current); await drain(); assert.equal(typeof resolve, "function");
  current = false; resolve("# Late target\n"); await pending; assert.equal(f.view.snapshot, null); assert.equal(f.view.file, f.b);
});

test("a busy Outgoing links review refuses group navigation without changing its owned review", async () => {
  const f = fixture("outgoing-link"), review = { source: f.a }, modal = { close() { assert.fail("An owned review must not be closed by linked navigation"); } };
  f.view.opening = true; f.view.bulkReview = review; f.view.newDestinationModal = modal;
  await assert.rejects(f.view.onLinkedNavigation(f.source, f.b, () => true), /Finish or close the current Outgoing links operation/);
  assert.equal(f.view.file, f.a); assert.equal(f.view.bulkReview, review); assert.equal(f.view.newDestinationModal, modal); assert.equal(f.view.opening, true); assert.deepEqual(f.calls, []);
});

test("FileView lease refuses replacement after held unload and does not roll back a newer owner on late failure", async () => {
  const f = fixture("localgraph"); let release, current = true, loaded = 0;
  f.view.onUnloadFile = () => new Promise(done => { release = done; }); f.view.onLoadFile = async () => { loaded++; };
  const pending = f.view.loadFile(f.b, () => current); await drain(); current = false; release(); assert.equal(await pending, false); assert.equal(f.view.file, f.a); assert.equal(loaded, 0);
  let reject; current = true; f.view.onUnloadFile = async () => {}; f.view.onLoadFile = () => new Promise((done, fail) => { reject = fail; });
  const failed = f.view.loadFile(f.b, () => current); await drain(); f.view.file = f.unrelated; current = false; reject(Error("Retired load")); assert.equal(await failed, false); assert.equal(f.view.file, f.unrelated);
});

test("Link and Unlink tab keep the active peer and refuse a changed captured group", () => {
  const f = fixture(), view = f.sourceView, menu = new OfferedMenu(), active = f.workspace.activeLeaf;
  f.groups.delete(f.source.id); view.onTabMenu(menu); menu.items[0].callback(); assert.deepEqual(f.calls.at(-1), ["start-link", f.source]); assert.equal(f.workspace.activeLeaf, active);
  f.groups.set(f.source.id, "group"); const unlink = new OfferedMenu(); view.onTabMenu(unlink); assert.equal(unlink.items[0].title, "Unlink tab");
  f.groups.set(f.source.id, "newer-group"); assert.throws(() => unlink.items[0].callback(), /linked group changed/); assert.equal(f.groups.get(f.source.id), "newer-group");
  const current = new OfferedMenu(); view.onTabMenu(current); current.items[0].callback(); assert.equal(f.groups.has(f.source.id), false); assert.equal(f.workspace.activeLeaf, active);
});

test("group-change binding fences old callbacks, resumes only its owner and disposes its listeners", async () => {
  const f = fixture(), accepted = [], unlinked = []; let current;
  const close = api.bindLinkedViewFollowing(f.view, (source, file, guard) => { accepted.push([source, file]); current = guard; }, () => unlinked.push(f.leaf));
  f.groups.set(f.source.id, "new-group"); f.groups.set(f.leaf.id, "new-group"); f.leaf.trigger("group-change"); await drain(); assert.deepEqual(accepted, [[f.source, f.b]]); assert.equal(current(), true);
  f.groups.delete(f.leaf.id); f.leaf.trigger("group-change"); assert.equal(current(), false); assert.deepEqual(unlinked, [f.leaf]);
  close(); f.groups.set(f.leaf.id, "new-group"); f.leaf.trigger("group-change"); f.workspace.trigger("layout-ready"); await drain(); assert.equal(accepted.length, 1);
});

async function withBaseContext(action) {
  const f=fixture("bases"),prior={Worker:Object.getOwnPropertyDescriptor(globalThis,"Worker"),document:Object.getOwnPropertyDescriptor(globalThis,"document")},requests=[],renders=[];
  const base=new api.TFile(f.vault,{path:"Catalog.base",name:"Catalog.base",basename:"Catalog",extension:"base",stat:{ctime:1,mtime:1,size:101}});f.files.set(base.path,base);
  const text='# Retain base source\r\nfilters: file.path == this.file.path\r\nviews:\r\n  - type: table\r\n    name: Table\r\n    order: [file.name]\r\n',document={file:{path:base.path},content:text,hasBom:true,version:"base-v1"};
  const snapshot=()=>[base,f.a,f.b,f.unrelated].map(file=>({path:file.path,name:file.name,basename:file.basename,extension:file.extension,stat:file.stat,properties:{},tags:[],links:[]}));
  class QueryWorker {
    handlers=new Map();terminated=false;
    addEventListener(type,callback){this.handlers.set(type,callback);}
    postMessage(request){this.request=request;requests.push(this);}
    terminate(){this.terminated=true;}
    deliver(){const result=api.queryBase(this.request);this.handlers.get("message")?.({data:{serial:this.request.serial,result}});return result;}
  }
  Object.assign(globalThis,{Worker:QueryWorker,document:{baseURI:"file:///owned/index.html"}});
  delete f.view.refresh;
  delete f.view.schedule;
  Object.assign(f.view,{file:base,provider:f.providers.get("bases"),linkedContext:undefined,linkedContextEnabled:false,contextEpoch:0,text,data:text,document,model:new api.BaseDocument(text),selected:"Table",search:"",page:0,
    groupFolds:new api.BaseGroupFolds(),serial:0,worker:null,timeout:null,debounce:null,exportEpoch:0,exportQuery:null,exportWorker:null,exportTimeout:null,modal:null,
    contentEl:{dataset:{}},saving:null,loading:false,error:{},status:{},table:{replaceChildren(){}},pagination:{replaceChildren(){}},exportButton:{},noteCreationButton:{},snapshot,render(result){renders.push(result);}});
  f.view.containerEl.checkVisibility=()=>true;f.vault.assertWritable=()=>{if(f.vault.readOnly)throw Error("read-only");};
  f.app.fileManager={processFrontMatter(){assert.fail("Linked Bases context must never write frontmatter");}};f.vault.modify=()=>assert.fail("Linked Bases context must never write its .base source");
  const state=JSON.stringify(f.view.getState()),protectedState=()=>{assert.equal(f.view.file,base);assert.equal(f.view.getViewData(),text);assert.equal(f.view.data,text);assert.equal(f.view.savedDocument,document);assert.equal(f.view.isDirty,false);assert.equal(JSON.stringify(f.view.getState()),state);};
  try{await action({...f,base,text,savedDocument:document,requests,renders,protectedState});}
  finally{f.view.stop();for(const[key,value]of Object.entries(prior))if(value)Object.defineProperty(globalThis,key,value);else delete globalThis[key];}
}

test("ordinary Bases keeps its existing base-file query context until it is actually linked",async()=>withBaseContext(async f=>{
  f.groups.delete(f.leaf.id);f.view.refresh();assert.equal(f.requests.at(-1).request.context.path,f.base.path);
  const result=f.requests.at(-1).deliver();assert.deepEqual(result.rows.map(row=>row.path),[f.base.path]);f.protectedState();
}));

test("a pinned readonly Bases follower changes the real query context and result while preserving its .base document",async()=>withBaseContext(async f=>{
  f.leaf.pinned=true;f.vault.readOnly=true;f.view.onLinkedNavigation(f.source,f.b,()=>true);
  const worker=f.requests.at(-1);assert.equal(worker.request.context.path,f.b.path);assert.equal(worker.request.text,f.text);const result=worker.deliver();assert.deepEqual(result.rows.map(row=>row.path),[f.b.path]);
  assert.equal(f.view.exportQuery.request.context.path,f.b.path);f.protectedState();
}));

test("Bases group-change adopts its sibling note and unlink adopts the active note without changing the base or saved state",async()=>withBaseContext(async f=>{
  f.groups.delete(f.leaf.id);
  const close=api.bindLinkedViewFollowing(f.view,(source,file,current)=>f.view.onLinkedNavigation(source,file,current),()=>f.view.adoptUnlinkedContext());
  f.leaf.setGroup("group");await drain();assert.equal(f.requests.at(-1).request.context.path,f.b.path);f.requests.at(-1).deliver();
  f.leaf.setGroup(null);assert.equal(f.requests.at(-1).request.context.path,f.unrelated.path);assert.deepEqual(f.requests.at(-1).deliver().rows.map(row=>row.path),[f.unrelated.path]);f.protectedState();close();
}));

test("a delayed Bases worker cannot render or publish export context after a newer linked navigation",async()=>withBaseContext(async f=>{
  let current=true;f.view.onLinkedNavigation(f.source,f.b,()=>current);const old=f.requests.at(-1);current=false;f.sourceView.file=f.a;f.view.onLinkedNavigation(f.source,f.a,()=>true);const fresh=f.requests.at(-1);
  assert.equal(old.terminated,true);old.deliver();assert.equal(f.renders.length,0);fresh.deliver();assert.deepEqual(f.renders.at(-1).rows.map(row=>row.path),[f.a.path]);assert.equal(f.view.exportQuery.request.context.path,f.a.path);f.protectedState();
}));

for(const[name,mutate]of[
  ["source group",f=>f.groups.set(f.source.id,"other")],["target group",f=>f.groups.delete(f.leaf.id)],["provider",f=>f.providers.set("bases",{})],
  ["registered creator",f=>{delete f.workspace.registeredViewCreators.bases;}],
  ["vault root",f=>{f.vault.rootPath="C:/foreign-vault";}],["adapter",f=>{f.vault.adapter={};}],["pane document",f=>{f.view.containerEl.ownerDocument={};}],
  ["source file",f=>{f.sourceView.file=f.unrelated;}],["base source",f=>{f.view.text+="# New base draft\r\n";}],
])test("retained Bases query completion refuses changed "+name,async()=>withBaseContext(async f=>{
  f.view.onLinkedNavigation(f.source,f.b,()=>true);const worker=f.requests.at(-1);mutate(f);worker.deliver();assert.equal(f.renders.length,0);assert.equal(f.view.exportQuery,null);
  assert.equal(f.view.file,f.base);assert.equal(f.view.savedDocument,f.savedDocument);
}));

test("a current Bases review explicitly refuses a different linked context without closing or replacing it",async()=>withBaseContext(async f=>{
  const review={modalEl:{isConnected:true},close(){assert.fail("Owned Bases review must not be closed by a group update");}};f.view.modal=review;
  assert.throws(()=>f.view.onLinkedNavigation(f.source,f.b,()=>true),/Finish or close the current Bases review/);assert.equal(f.view.modal,review);assert.equal(f.requests.length,0);f.protectedState();
}));

for(const name of ["no-target Back","same-file state"])for(const pending of [false,true])test("Bases durable context survives real "+name+(pending?" during its initial query":" after query publication"),async()=>withBaseContext(async f=>{
  const token=Symbol("accepted request"),w=f.workspace;let requestActive=true;Object.setPrototypeOf(w,api.Workspace.prototype);w.groupLinks=f.groups;w.linkIntent=new Map([["group",token]]);w.requireInteractive=()=>{};w.leaves=()=>[...f.parent.children];w.fileViewTypes=new Set(["markdown"]);w.extensions=new Map();w.followers=new WeakSet();
  Object.setPrototypeOf(f.sourceView,api.FileView.prototype);f.sourceView.getViewType=()=>"markdown";f.source.run=operation=>operation();f.source.historyIndex=-1;
  w.applyLeafState=async(leaf,state)=>{assert.equal(leaf,f.source);assert.equal(state.state.file,f.b.path);assert.equal(leaf.view.file,f.b);};
  f.view.onLinkedNavigation(f.source,f.b,()=>requestActive&&w.linkIntent.get("group")===token);const initial=f.requests.at(-1);if(!pending)initial.deliver();
  if(name==="no-target Back")await api.Workspace.prototype.navigate.call(w,f.source,-1);
  else await api.Workspace.prototype.setLeafState.call(w,f.source,{type:"markdown",state:{file:f.b.path},active:false});
  requestActive=false;assert.equal(f.view.linkedContext.current(),true,"request completion never retires the exact current source/group context");
  if(pending)initial.deliver();assert.deepEqual(f.renders.at(-1).rows.map(row=>row.path),[f.b.path]);assert.equal(f.view.exportQuery.linkedContext.current(),true);
  f.view.search="B";f.view.schedule();await new Promise(resolve=>setTimeout(resolve,120));const refreshed=f.requests.at(-1);assert.notEqual(refreshed,initial);assert.equal(refreshed.request.context.path,f.b.path);refreshed.deliver();assert.deepEqual(f.renders.at(-1).rows.map(row=>row.path),[f.b.path]);
  f.view.search="";f.protectedState();
}));

for(const name of ["source file","source group"])test("published Bases query refuses export and note creation after its "+name+" retires before the next hook",async()=>withBaseContext(async f=>{
  f.view.onLinkedNavigation(f.source,f.b,()=>true);f.requests.at(-1).deliver();const snapshot=f.view.exportQuery;assert.equal(snapshot.linkedContext.current(),true);assert.equal(f.view.noteCreationReady,true);
  f.vault.getFileInfo=()=>assert.fail("A retired query must refuse before export I/O");
  if(name==="source file")f.sourceView.file=f.a;else f.groups.delete(f.source.id);
  assert.equal(snapshot.linkedContext.current(),false);await assert.rejects(f.view.openExport(),/Wait for a complete current query/);assert.throws(()=>f.view.openNoteCreation(),/Wait for a complete supported query/);assert.equal(f.view.modal,null);f.protectedState();
}));

test("Bases linked query permits only the creation authority's bounded owned-mutation interval",async()=>withBaseContext(async f=>{
  f.view.onLinkedNavigation(f.source,f.b,()=>true);f.requests.at(-1).deliver();const snapshot=f.view.exportQuery;f.workspace.isChangingFiles=true;
  assert.equal(snapshot.linkedContext.current(),false);assert.equal(snapshot.linkedContext.current(true),true);
  f.sourceView.file=f.a;assert.equal(snapshot.linkedContext.current(true),false,"owned mutation never bypasses changed linked source");f.workspace.isChangingFiles=false;f.protectedState();
}));

test("Bases resumes a metadata query after an acknowledged file operation releases its lock",async()=>withBaseContext(async f=>{
  f.view.onLinkedNavigation(f.source,f.b,()=>true);f.requests.at(-1).deliver();const count=f.requests.length;
  f.workspace.isChangingFiles=true;f.view.refresh();assert.equal(f.requests.length,count);assert.equal(f.view.exportQuery,null);assert.equal(f.view.noteCreationButton.disabled,true);assert.equal(f.view.contentEl.dataset.basesComplete,"false");
  await new Promise(resolve=>setTimeout(resolve,130));assert.equal(f.requests.length,count,"Held operation cannot launch a worker or discard its linked source");
  f.workspace.isChangingFiles=false;await new Promise(resolve=>setTimeout(resolve,130));assert.equal(f.requests.length,count+1);assert.equal(f.requests.at(-1).request.context.path,f.b.path);
  f.requests.at(-1).deliver();assert.deepEqual(f.renders.at(-1).rows.map(row=>row.path),[f.b.path]);assert.equal(f.view.exportQuery.linkedContext.current(),true);f.protectedState();
}));

for(const name of ["source file","source group"])test("Bases deferred query still refuses changed "+name+" after the file lock clears",async()=>withBaseContext(async f=>{
  f.view.onLinkedNavigation(f.source,f.b,()=>true);f.requests.at(-1).deliver();const count=f.requests.length;
  f.workspace.isChangingFiles=true;f.view.refresh();if(name==="source file")f.sourceView.file=f.a;else f.groups.delete(f.source.id);
  f.workspace.isChangingFiles=false;await new Promise(resolve=>setTimeout(resolve,130));assert.equal(f.requests.length,count);assert.equal(f.view.exportQuery,null);assert.equal(f.view.status.textContent,"Query unavailable");assert.match(f.view.error.textContent,/linked note or its group changed/);f.protectedState();
}));

test("Bases cancels its deferred file-operation query when the view unloads",async()=>withBaseContext(async f=>{
  f.view.onLinkedNavigation(f.source,f.b,()=>true);f.requests.at(-1).deliver();const count=f.requests.length;
  f.workspace.isChangingFiles=true;f.view.refresh();f.view.isLoaded=false;f.workspace.isChangingFiles=false;
  await new Promise(resolve=>setTimeout(resolve,130));assert.equal(f.requests.length,count);assert.equal(f.view.debounce,null);assert.equal(f.view.exportQuery,null);f.protectedState();
}));
