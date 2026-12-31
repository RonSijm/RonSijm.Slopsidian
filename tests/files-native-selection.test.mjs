import assert from "node:assert/strict";
import {before,after,test} from "node:test";
import {mkdtemp,rm} from "node:fs/promises";
import {join,resolve,sep} from "node:path";
import {pathToFileURL} from "node:url";
import {build} from "esbuild";
import {root} from "./host.mjs";
let directory,ExplorerSelection,explorerTree;
before(async()=>{directory=await mkdtemp(join(root,".runtime/files-native-selection-"));const out=join(directory,"selection.mjs");await build({entryPoints:[join(root,"client/file-explorer-model.ts")],outfile:out,bundle:true,platform:"node",format:"esm",logLevel:"silent"});({ExplorerSelection,explorerTree}=await import(pathToFileURL(out).href));});
after(async()=>{assert.ok(resolve(directory).startsWith(resolve(root,".runtime")+sep));await rm(directory,{recursive:true,force:true});});
const modifiers=(options={})=>({altKey:false,shiftKey:false,ctrlKey:false,metaKey:false,active:false,...options});
function fixture(count=5){const visible=Array.from({length:count},(_,i)=>({path:(i<26?String.fromCharCode(65+i):"Entry"+i)+".md",file:{id:i}})),selection=new ExplorerSelection({singular:"entry",plural:"entries"});return{visible,selection,click:(index,options)=>selection.pointer(visible,visible[index],modifiers(options)),paths:()=>{const p=selection.orderedSnapshot(visible);return typeof p==="string"?[]:p.items.map(i=>i.path)}};}

test("ordinary click establishes a range anchor without selecting or replacing the existing open gesture",()=>{
 const f=fixture();assert.deepEqual(f.click(0),{handled:false,message:null});assert.deepEqual(f.paths(),[]);assert.deepEqual(f.click(3,{shiftKey:true}),{handled:true,message:null});assert.deepEqual(f.paths(),["A.md","B.md","C.md","D.md"]);
});
test("Alt selection includes the prior ordinary anchor, toggles without opening, and preserves insertion order",()=>{
 const f=fixture();f.click(0);assert.equal(f.click(2,{altKey:true}).handled,true);assert.deepEqual(f.paths(),["A.md","C.md"]);f.click(4,{altKey:true});assert.deepEqual(f.paths(),["A.md","C.md","E.md"]);f.click(2,{altKey:true});assert.deepEqual(f.paths(),["A.md","E.md"]);
});
test("Shift ranges add to existing noncontiguous selection and retain their original anchor in either direction",()=>{
 const f=fixture();f.click(0);f.click(2,{altKey:true});f.click(4,{shiftKey:true});assert.deepEqual(f.paths(),["A.md","C.md","D.md","E.md"]);f.click(1,{shiftKey:true});assert.deepEqual(f.paths(),["A.md","C.md","D.md","E.md","B.md"]);
});
test("removing the Alt target does not move the anchor used by a following Shift gesture",()=>{
 const f=fixture();f.click(0);f.click(2,{altKey:true});f.click(2,{altKey:true});f.click(4,{shiftKey:true});assert.deepEqual(f.paths(),["A.md","C.md","D.md","E.md"]);
});
for(const key of ["ctrlKey","metaKey"])test("primary opening modifier "+key+" takes precedence and clears transient multi-selection",()=>{
 const f=fixture();f.click(0);f.click(2,{altKey:true});assert.equal(f.click(4,{[key]:true,altKey:true,shiftKey:true}).handled,false);assert.deepEqual(f.paths(),[]);f.click(3,{shiftKey:true});assert.deepEqual(f.paths(),["D.md","E.md"]);
});
test("plain current-file focus retains a mixed selection while clicking another entry resumes browsing",()=>{
 const f=fixture();f.click(0);f.click(2,{altKey:true});assert.equal(f.click(0,{active:true}).handled,true);assert.deepEqual(f.paths(),["A.md","C.md"]);assert.equal(f.click(1).handled,false);assert.deepEqual(f.paths(),[]);
});
test("Shift without a prior anchor selects just each offered item rather than inventing a first-row anchor",()=>{
 const f=fixture();f.click(1,{shiftKey:true});f.click(4,{shiftKey:true});assert.deepEqual(f.paths(),["B.md","E.md"]);
});
test("Alt Shift uses the additive range rather than toggle behavior",()=>{
 const f=fixture();f.click(3);f.click(1,{altKey:true,shiftKey:true});assert.deepEqual(f.paths(),["B.md","C.md","D.md"]);
});
test("a same-path replacement cannot inherit a removed range anchor or selected identity",()=>{
 const f=fixture();f.click(0);f.click(1,{altKey:true});f.visible[1]={path:"B.md",file:{id:"replacement"}};f.click(3,{shiftKey:true});assert.deepEqual(f.paths(),["A.md","D.md"]);
});
test("range selection uses the offered visible sort order, excluding collapsed or filtered identities",()=>{
 const f=fixture();f.visible.splice(1,1);f.visible.reverse();f.click(0);f.click(2,{shiftKey:true});assert.deepEqual(f.paths(),["E.md","D.md","C.md"]);
});
test("the 64-entry safety limit refuses the whole native range without selecting an arbitrary prefix",()=>{
 const f=fixture(65);f.click(0);const result=f.click(64,{shiftKey:true});assert.match(result.message,/up to 64/);assert.deepEqual(f.paths(),[]);f.click(1,{altKey:true});assert.deepEqual(f.paths(),["A.md","B.md"]);
});
test("a foreign or no-longer-visible pointer does not alter current selection",()=>{
 const f=fixture();f.click(0);f.click(2,{altKey:true});const result=f.selection.pointer(f.visible,{path:"A.md",file:{}},modifiers({altKey:true}));assert.equal(result.handled,true);assert.match(result.message,/visible/);assert.deepEqual(f.paths(),["A.md","C.md"]);
});

const sorted=(entries,order)=>explorerTree(entries,order,"").roots.map(node=>node.name);
test("reverse file-name order retains ascending natural folder order",()=>{
 const entries=[{path:"Folder 10",folder:true},{path:"Z.md",folder:false},{path:"Folder 2",folder:true},{path:"A.md",folder:false}];
 assert.deepEqual(sorted(entries,"alphabeticalReverse"),["Folder 2","Folder 10","Z.md","A.md"]);
});
for(const order of ["alphabetical","alphabeticalReverse"])test("equal file basenames preserve supplied sibling order under "+order,()=>{
 const entries=[{path:"Same.z",folder:false},{path:"Same.a",folder:false}];
 assert.deepEqual(sorted(entries,order),entries.map(entry=>entry.path));
 assert.deepEqual(sorted([...entries].reverse(),order),[...entries].reverse().map(entry=>entry.path));
});
for(const order of ["byModifiedTime","byModifiedTimeReverse","byCreatedTime","byCreatedTimeReverse"])test("equal timestamp keys preserve supplied sibling order under "+order,()=>{
 const entries=[{path:"B.md",folder:false,mtime:10,ctime:20},{path:"A.md",folder:false,mtime:10,ctime:20},{path:"Folder",folder:true}];
 assert.deepEqual(sorted(entries,order),["Folder","B.md","A.md"]);
});
