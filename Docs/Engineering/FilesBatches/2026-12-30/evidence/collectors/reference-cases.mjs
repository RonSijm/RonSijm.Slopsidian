import assert from "node:assert/strict";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import vm from "node:vm";
import {build} from "esbuild";
import {coreVerificationInputs} from "../../tools/core-verification-inputs.mjs";
import {source,extract,retain,saveDefinitions} from "./reference-source.mjs";
const root=resolve(import.meta.dirname,"../.."),name=process.argv[2];assert.match(name,/^reference-cases-[0-9]+$/);
const out=join(import.meta.dirname,name);await mkdir(out);
const model=await coreVerificationInputs(root),report={status:"running",version:"1.12.7",sourceFingerprint:model.sourceFingerprint,sourceInputs:model.sources.length,scope:"Actual selected shipped methods run only against declared pointer/range/DOM/drag ports. Current real selection/tree model executes. No original full bootstrap, physical OS gesture, arbitrary plugin or latest-version proof.",cases:[],extensions:["Existing explicit selection controls and the 64-entry safety cap remain intentional current behavior."]};
const save=()=>writeFile(join(out,"report.json"),JSON.stringify(report,null,2)+"\n");await save();
async function method(label,marker,from=0){const at=source.indexOf(marker,from);assert.ok(at>=0,label);return retain(label,extract(at+marker.indexOf("function")));}
try{
 const pointerText=await method("Tree.handleItemSelection","e.prototype.handleItemSelection=function");
 const selectedText=await method("Tree.getSelectedItems","e.prototype.getSelectedItems=function",2773000);
 const renderText=await method("FileExplorerItem.onRender","t.prototype.onRender=function",3212000);
 await method("FileExplorerFile.onSelfClick","t.prototype.onSelfClick=function",3214700);
 await method("FileExplorerFolder.onSelfClick","t.prototype.onSelfClick=function",3215900);
 const sortedText=await method("FileExplorer.getSortedFolderItems","t.prototype.getSortedFolderItems=function",3234000);
 const dragText=await method("FileExplorer.dragFiles","t.prototype.dragFiles=function",3234000);
 const orderFactoryText=await method("FileSort.factory","function jH(");
 const tableAt=source.indexOf("qH={",1802000)+3,tableEnd=source.indexOf(";function jH",tableAt),tableText=source.slice(tableAt,tableEnd);assert.ok(tableAt>3&&tableEnd>tableAt);
 await retain("FileSort.comparators",{at:tableAt,end:tableEnd,text:tableText});
 const collatorAt=source.indexOf("cb=new Intl.Collator")+3,collatorEnd=source.indexOf(".compare",collatorAt)+8,collatorText=source.slice(collatorAt,collatorEnd);await retain("FileSort.naturalCompare",{at:collatorAt,end:collatorEnd,text:collatorText});
 await saveDefinitions(name+"/definitions.json");
 const bundle=join(out,"current-model.mjs");await build({entryPoints:[join(root,"client/file-explorer-model.ts")],outfile:bundle,bundle:true,platform:"node",format:"esm",logLevel:"silent"});
 const {ExplorerSelection,explorerTree}=await import(pathToFileURL(bundle).href);
 class Mouse{}class Pointer{}class File{}class Folder{}
 const context=vm.createContext({Intl,MouseEvent:Mouse,PointerEvent:Pointer,$T:File,ZT:Folder,Bg:{isModEvent:event=>event.ctrlKey||event.metaKey},Uc:()=>false});
 const evaluate=text=>new vm.Script("("+text+")").runInContext(context,{timeout:1000});
 const pointer=evaluate(pointerText),selected=evaluate(selectedText),render=evaluate(renderText),dragFiles=evaluate(dragText);
 const sequences=[
  [{index:0},{index:2,altKey:true},{index:4,altKey:true},{index:2,altKey:true},{index:3,shiftKey:true}],
  [{index:0},{index:2,altKey:true},{index:4,shiftKey:true},{index:1,shiftKey:true}],
  [{index:3},{index:1,altKey:true,shiftKey:true}],
  [{index:1,shiftKey:true},{index:4,shiftKey:true}],
  [{index:0},{index:2,altKey:true},{index:0,active:true},{index:1}],
  [{index:0},{index:2,altKey:true},{index:4,ctrlKey:true,altKey:true,shiftKey:true},{index:3,shiftKey:true}],
  [{index:0},{index:2,altKey:true},{index:4,metaKey:true},{index:3,shiftKey:true}],
 ];
 for(const [sequenceIndex,steps]of sequences.entries()){
  const visible=Array.from({length:5},(_,i)=>({path:["Alpha.md","Binary.bin","Folder","Peer.canvas","Zulu.md"][i],file:{id:i}})),nodes=visible.map(item=>({path:item.path,selfEl:{hasClass:()=>false}}));
  const tree={selectedDoms:new Set(),activeDom:null,focusedItem:null,view:{leaf:{}},app:{workspace:{setActiveLeaf(){}}},selectItem(item){this.selectedDoms.add(item)},deselectItem(item){this.selectedDoms.delete(item)},setFocusedItem(item){this.focusedItem=item},clearSelectedDoms(){this.selectedDoms.clear()},isItem:item=>nodes.includes(item)};
  context.KH=(from,to)=>nodes.slice(Math.min(nodes.indexOf(from),nodes.indexOf(to)),Math.max(nodes.indexOf(from),nodes.indexOf(to))+1);
  const current=new ExplorerSelection();
  for(const [stepIndex,step]of steps.entries()){
   const target=nodes[step.index];target.selfEl.hasClass=cls=>cls==="is-active"&&Boolean(step.active);
   const event={ctrlKey:false,metaKey:false,shiftKey:false,altKey:false,...step,instanceOf:type=>type===Mouse};
   const original=pointer.call(tree,event,target),actual=current.pointer(visible,visible[step.index],{...event,active:Boolean(step.active)}),plan=current.orderedSnapshot(visible);
   const oldPaths=[...tree.selectedDoms].map(node=>node.path),newPaths=typeof plan==="string"?[]:plan.items.map(item=>item.path);
   assert.equal(original,actual.handled);assert.equal(actual.message,null);assert.deepEqual(newPaths,oldPaths);
   assert.deepEqual(Array.from(selected.call(tree),node=>node.path),oldPaths.length?oldPaths:tree.focusedItem?[tree.focusedItem.path]:[]);
   report.cases.push({id:`pointer-${sequenceIndex}-${stepIndex}`,step,handled:original,selected:oldPaths});
  }
 }
 context.ub=evaluate(collatorText);vm.runInContext("var qH=("+tableText+")",context,{timeout:1000});context.jH=evaluate(orderFactoryText);const sorted=evaluate(sortedText);
 const vectors=[
  [{path:"Folder 10",folder:true},{path:"Z.md",mtime:10,ctime:30},{path:"Folder 2",folder:true},{path:"A.md",mtime:20,ctime:10}],
  [{path:"Same.z",mtime:10,ctime:20},{path:"Same.a",mtime:10,ctime:20},{path:"Folder",folder:true}],
  [{path:"B.md",mtime:50,ctime:60},{path:"A.md",mtime:50,ctime:60},{path:"Empty",folder:true}],
 ];
 for(const [vectorIndex,entries]of vectors.entries())for(const order of ["alphabetical","alphabeticalReverse","byModifiedTime","byModifiedTimeReverse","byCreatedTime","byCreatedTimeReverse"]){
  const children=entries.map(entry=>Object.assign(entry.folder?new Folder():new File(),{path:entry.path,name:entry.path,basename:entry.path.replace(/\.[^.]*$/,""),stat:{mtime:entry.mtime??0,ctime:entry.ctime??0}})),fileItems=Object.fromEntries(children.map(file=>[file.path,{path:file.path}]));
  const old=Array.from(sorted.call({sortOrder:order,fileItems},{children}),item=>item.path),current=explorerTree(entries,order,"").roots.map(item=>item.path);assert.deepEqual(current,old);report.cases.push({id:`sort-${vectorIndex}-${order}`,paths:old});
 }
 for(const kind of ["file","folder","selected-group","renaming"]){
  let start,registrations=0,updates=0;const file=kind==="file"?new File():new Folder(),group={type:"files"},manager={handleDrag(_element,callback){registrations++;start=callback},updateSource(){updates++},dragFile(_event,value){return{type:"file",file:value}},dragFolder(_event,value){return{type:"folder",file:value}}};
  const item={rendered:false,file,selfEl:{},updateTitle(){},view:{fileBeingRenamed:kind==="renaming",dragFiles:()=>kind==="selected-group"?group:null,app:{dragManager:manager}}};render.call(item);render.call(item);assert.equal(registrations,1);const result=start({dataTransfer:{}});
  assert.equal(result?.type??null,kind==="renaming"?null:kind==="selected-group"?"files":kind);assert.equal(updates,kind==="file"||kind==="folder"?1:0);report.cases.push({id:"ordinary-drag-"+kind,result:result?.type??null,registrations,updates});
 }
 const selectedNodes=[{file:{path:"B.bin"},el:{}},{file:{path:"A.md"},el:{}}],dragView={tree:{selectedDoms:new Set(selectedNodes)},app:{dragManager:{updateSource(elements){assert.equal(elements.length,2)},dragFiles(_event,files){return files.map(file=>file.path)}}}};
 assert.deepEqual(Array.from(dragFiles.call(dragView,{},selectedNodes[0])),["B.bin","A.md"]);assert.equal(dragFiles.call(dragView,{},{}),null);report.cases.push({id:"selected-drag-order",paths:["B.bin","A.md"]});
 assert.deepEqual(await coreVerificationInputs(root),model);report.status="passed";await save();console.log(JSON.stringify({status:report.status,version:report.version,sourceFingerprint:model.sourceFingerprint,cases:report.cases.length,scope:report.scope}));
}catch(error){report.status="failed";report.error=error.stack;await save();throw error;}
