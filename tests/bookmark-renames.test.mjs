import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {build} from "esbuild";
import {createRequire} from "node:module";
import {mkdir,mkdtemp,rm} from "node:fs/promises";
import {join,relative} from "node:path";
import {root} from "./host.mjs";
let dir,Bookmarks,BookmarkRenameQueue,Events,TFile,TFolder;
before(async()=>{await mkdir(join(root,".runtime"),{recursive:true});dir=await mkdtemp(join(root,".runtime/bookmark-renames-tests-"));const outfile=join(dir,"bundle.cjs");await build({stdin:{contents:'export {Bookmarks} from "./client/bookmarks";export {BookmarkRenameQueue} from "./client/bookmark-renames";export {Events} from "./client/events";export {TFile,TFolder} from "./client/vault";',resolveDir:root},outfile,bundle:true,platform:"node",format:"cjs",logLevel:"silent"});({Bookmarks,BookmarkRenameQueue,Events,TFile,TFolder}=createRequire(import.meta.url)(outfile))});
after(async()=>{if(dir){assert.match(relative(root,dir).replaceAll("\\","/"),/^\.runtime\/bookmark-renames-tests-[^/]+$/);await rm(dir,{recursive:true})}});
const initial=()=>({future:{keep:[true,"λ"]},items:[
 {type:"file",path:"Notes/One.md",ctime:1,opaque:{keep:[false,"中"]}},
 {type:"file",path:"Notes/One.md",subpath:"#Heading",ctime:1,opaque:{keep:"duplicate"}},
 {type:"group",title:"Nested",ctime:3,items:[{type:"file",path:"Notes/One.md",subpath:"#^block",ctime:4},{type:"folder",path:"Notes/Deep",ctime:5}]},
 {type:"folder",path:"Notes",ctime:6},
 {type:"file",path:"Notes/Missing.md",ctime:7},
 {type:"future-target",path:"Notes/One.md",ctime:8,future:{keep:true}},
 {type:"file",path:"Notesish/Keep.md",ctime:9}
]});
function fixture(){
 const state={enabled:true,epoch:{},root:{},gate:null,writeGate:null,writeFailure:null},files=new Map(),tasks=new Set(),writes=[],warnings=[],attempts=[];
 const vault=Object.assign(new Events(),{rootPath:"vault",readOnly:false,adapter:{},configDir:".obsidian",getName:()=>"Owned vault",getRoot:()=>state.root,getAdapterOwner:()=>state.epoch,getAbstractFileByPath:path=>files.get(path)??null});
 const workspace={track(task){tasks.add(task);void task.then(()=>tasks.delete(task),()=>tasks.delete(task));return task}},app={vault,workspace,changingVault:false};
 const host=new Bookmarks(app);app.core={isEnabled:()=>state.enabled,getEnabledPluginById:()=>state.enabled?host:null,run:callback=>Promise.resolve().then(callback)};
 host.document={root:"vault",version:"v1",data:initial()};
 app.configuration={getOwner(){return this},write:async(source,data)=>{attempts.push(structuredClone(data));if(state.writeGate)await state.writeGate;if(state.writeFailure)throw state.writeFailure;writes.push(structuredClone(data));return{...source,version:"v"+(writes.length+1),data:structuredClone(data)}}};
 const queue=host.renames=new BookmarkRenameQueue({app,provider:host,items:()=>host.getBookmarks(),idle:async()=>{if(state.gate)await state.gate;while(host.mutations.size)await Promise.allSettled([...host.mutations])},write:(changes,current)=>{const entries=host.entries(),plans=changes.map(change=>({...change,address:entries.find(entry=>entry.item===change.item).address}));return host.mutate(items=>{for(const plan of plans){let item,level=items;for(const index of plan.address){item=level[index];level=item.items}item.path=plan.to}},host.version,current)},warning:message=>warnings.push(message)});
 const file=path=>{const name=path.split("/").at(-1),extension=name.includes(".")?name.split(".").at(-1):"",entry=new TFile(vault,{path,name,extension,basename:extension?name.slice(0,-extension.length-1):name,stat:{ctime:1,mtime:2,size:3}});files.set(path,entry);return entry};
 const folder=path=>{const entry=new TFolder(vault,path);files.set(path,entry);return entry};
 const one=file("Notes/One.md"),deep=folder("Notes/Deep"),notes=folder("Notes");file("Notesish/Keep.md");
 const move=(entry,to,publish=true)=>{const old=entry.path;files.delete(old);entry.path=to;entry.name=to.split("/").at(-1);files.set(to,entry);if(publish)queue.observe(entry,old);return old};
 const idle=async()=>{while(tasks.size)await Promise.all([...tasks]);await new Promise(r=>setImmediate(r));if(tasks.size)await idle()};
 return{state,app,host,queue,vault,files,writes,warnings,attempts,one,deep,notes,file,folder,move,idle,dispose:()=>queue.dispose()};
}
test("one actual folder/file event burst changes exact duplicate/nested targets once and preserves missing descendants and opaque data",async()=>{
 const f=fixture(),before=initial(),events=[[f.notes,"Moved"],[f.deep,"Moved/Deep"],[f.one,"Moved/One.md"]];const old=events.map(([file,to])=>f.move(file,to,false));f.vault.trigger("snapshot-changed");events.forEach(([file],index)=>f.queue.observe(file,old[index]));await f.idle();
 const expected=structuredClone(before);expected.items[0].path=expected.items[1].path=expected.items[2].items[0].path="Moved/One.md";expected.items[2].items[1].path="Moved/Deep";expected.items[3].path="Moved";
 assert.deepEqual(f.host.document.data,expected);assert.deepEqual(f.writes,[expected]);assert.deepEqual(f.warnings,[]);f.dispose();
});
test("observed same-file chains before the queued boundary coalesce to their exact final path",async()=>{
 const f=fixture();f.move(f.one,"Middle.md");f.move(f.one,"Final.md");await f.idle();assert.equal(f.writes.length,1);assert.deepEqual(f.host.getBookmarks().filter(item=>[1,4].includes(item.ctime)).map(item=>item.path),["Final.md","Final.md","Final.md"]);assert.deepEqual(f.warnings,[]);f.dispose();
});
test("a later observed move during an acknowledged write is applied through its saved clone rather than losing the last path",async()=>{
 const f=fixture();let release;f.state.writeGate=new Promise(r=>release=r);f.move(f.one,"Middle.md");while(!f.attempts.length)await new Promise(r=>setImmediate(r));f.move(f.one,"Final.md");release();await f.idle();assert.equal(f.writes.length,2);assert.equal(f.writes[0].items[0].path,"Middle.md");assert.equal(f.writes[1].items[0].path,"Final.md");assert.equal(f.host.items[1].subpath,"#Heading");assert.deepEqual(f.warnings,[]);f.dispose();
});
test("automatic renames wait for owned edits and retain a later title change and exact item reordering",async()=>{
 const f=fixture();let release;f.state.gate=new Promise(r=>release=r);f.move(f.one,"Moved.md");await f.host.mutate(items=>{items[0].title="User title Ω";items.unshift(items.pop())},f.host.version,()=>true);release();await f.idle();assert.equal(f.writes.length,2);const moved=f.host.items.find(item=>item.title==="User title Ω");assert.equal(moved.path,"Moved.md");assert.deepEqual(moved.opaque,{keep:[false,"中"]});assert.equal(f.host.items[0].path,"Notesish/Keep.md");f.dispose();
});
test("an explicit later target change or removal wins without adopting a same-path replacement bookmark",async()=>{
 for(const remove of [false,true]){const f=fixture();let release;f.state.gate=new Promise(r=>release=r);f.move(f.one,"Moved.md");await f.host.mutate(items=>{if(remove)items.splice(0,1);else items[0].path="Manual.md";items.push({type:"file",path:"Notes/One.md",ctime:1,opaque:"new record"})},f.host.version,()=>true);release();await f.idle();assert.equal(f.writes.length,2);assert.equal(f.host.items.at(-1).path,"Notes/One.md");if(!remove)assert.equal(f.host.items[0].path,"Manual.md");assert.ok(f.host.items.some(item=>item.path==="Moved.md"));f.dispose()}
});
test("a deleted-and-restored original object or a same-path replacement cannot authorize a held automatic update",async()=>{
 for(const restoreOriginal of [false,true]){const f=fixture(),before=structuredClone(f.host.document.data);f.move(f.one,"Moved.md");f.files.delete("Moved.md");f.vault.trigger("delete",f.one);if(restoreOriginal)f.files.set("Moved.md",f.one);else f.file("Moved.md");await f.idle();assert.equal(f.writes.length,0);assert.deepEqual(f.host.document.data,before);assert.equal(f.warnings.length,1);f.dispose()}
});
test("same-path reuse during a pending chain cannot substitute another file identity",async()=>{
 const f=fixture();f.move(f.one,"Middle.md");f.files.delete("Middle.md");const replacement=f.file("Middle.md");f.move(replacement,"Replacement.md");await f.idle();assert.equal(f.writes.length,0);assert.equal(f.host.items[0].path,"Notes/One.md");assert.equal(f.warnings.length,1);f.dispose();
});
test("after a completed update, a new observed rename can follow a freshly resolved path without asserting old physical identity",async()=>{
 const f=fixture();f.move(f.one,"Middle.md");await f.idle();f.files.delete("Middle.md");f.vault.trigger("delete",f.one);const replacement=f.file("Middle.md");f.move(replacement,"New.md");await f.idle();assert.equal(f.writes.length,2);assert.equal(f.host.items[0].path,"New.md");assert.deepEqual(f.warnings,[]);f.dispose();
});
test("foreign, replaced and unsafe rename payloads cannot change matching bookmarks",async()=>{
 for(const kind of ["foreign","replaced","plain","unsafe"]){const f=fixture(),before=structuredClone(f.host.document.data);let entry;if(kind==="plain")entry={path:"Moved.md",vault:f.vault};else{entry=f.file(kind==="unsafe"?"../Moved.md":"Moved.md");if(kind==="foreign")Object.defineProperty(entry,"vault",{value:{}});if(kind==="replaced")f.file("Moved.md")}f.queue.observe(entry,"Notes/One.md");await f.idle();assert.equal(f.writes.length,0);assert.deepEqual(f.host.document.data,before);assert.equal(f.warnings.length,1);f.dispose()}
});
test("root, adapter, namespace epoch, provider and read-only changes retire queued source ownership",async()=>{
 for(const change of [f=>f.vault.rootPath="other",f=>f.vault.adapter={},f=>f.state.root={},f=>f.state.epoch={},f=>f.state.enabled=false,f=>f.vault.readOnly=true]){const f=fixture();f.move(f.one,"Moved.md");change(f);await f.idle();assert.equal(f.writes.length,0);assert.equal(f.warnings.length,1);f.dispose()}
});
test("external same-value configuration reloads do not fabricate the acknowledged identities of pending items",async()=>{
 const f=fixture();f.move(f.one,"Moved.md");f.host.document={...f.host.document,data:structuredClone(f.host.document.data)};f.host.dataRevision++;await f.idle();assert.equal(f.writes.length,0);assert.deepEqual(f.warnings,[]);f.dispose();
});
test("a refused storage acknowledgement is reported inline once and never retried automatically",async()=>{
 const f=fixture(),before=structuredClone(f.host.document.data);f.state.writeFailure=Error("Controlled version conflict");f.move(f.one,"Moved.md");await f.idle();assert.equal(f.attempts.length,1);assert.equal(f.writes.length,0);assert.deepEqual(f.host.document.data,before);assert.match(f.warnings[0],/Review targets.*Controlled version conflict/);f.state.writeFailure=null;f.move(f.one,"Final.md");await f.idle();assert.equal(f.attempts.length,1);f.dispose();
});
test("dispose removes namespace listeners and cancels a held update without writing or reporting an unloaded-pane failure",async()=>{
 const f=fixture();let release;f.state.gate=new Promise(r=>release=r);f.move(f.one,"Moved.md");f.dispose();release();await f.idle();assert.equal(f.writes.length,0);assert.deepEqual(f.warnings,[]);
});
test("default file, binary, folder, missing and heading/block labels match supplied short-name behavior without touching stored fields",()=>{
 const f=fixture(),binary=f.file("Assets/Blob.bin"),before=structuredClone(f.host.document.data);assert.equal(f.host.getItemTitle(f.host.items[0]),"One");assert.equal(f.host.getItemTitle(f.host.items[1]),"One#Heading");assert.equal(f.host.getItemTitle(f.host.items[2].items[0]),"One#^block");assert.equal(f.host.getItemTitle(f.host.items[2].items[1]),"Deep");assert.equal(f.host.getItemTitle(f.host.items[4]),"Missing");assert.equal(f.host.getItemTitle({type:"file",path:binary.path}),"Blob.bin");assert.equal(f.host.getItemTitle({type:"folder",path:""}),"Owned vault");assert.equal(f.host.getItemTitle({type:"file",path:"Notes/One.md",title:"Explicit Ω"}),"Explicit Ω");assert.deepEqual(f.host.document.data,before);f.dispose();
});
