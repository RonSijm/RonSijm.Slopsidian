import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {source,definition,extract,retain,provenance} from './native-source.mjs';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),out=join(import.meta.dirname,process.argv[2]??'reference-attempt-1');await mkdir(out);
const catalog=await coreVerificationInputs(root);await writeFile(join(out,'source.json'),JSON.stringify(catalog,null,2)+'\n');
const outfile=join(out,'feature.cjs');await build({stdin:{contents:'export * from "./client/bookmark-tree-model";export {TFile,TFolder} from "./client/vault";export {populateBookmarkContextMenu} from "./client/bookmark-context-menu";',resolveDir:root},outfile,bundle:true,platform:'node',format:'cjs',logLevel:'silent'});
const current=createRequire(import.meta.url)(outfile),native={};
for(const name of ['c2','f2','I2','O2','z2','y$'])native[name]=await definition(name);
for(const name of ['a3','l2','i3'])native[name]=await definition(name,'variable');
const marker='.prototype.moveItem=function',at=source.indexOf(marker,3000000);assert.ok(at>0);native.move=await retain('Bookmarks.moveItem','method',extract(at+marker.length-'function'.length));
const serialize=value=>JSON.parse(JSON.stringify(value));
const realm=vm.createContext({Yg:class{},YL:class{},Ng:class{},s2:class{},Yl:{canSplit:true,canPopoutWindow:true},$T:current.TFile,ZT:current.TFolder,FJ:Symbol('native-parent'),m:(sub,base)=>{Object.setPrototypeOf(sub,base);sub.prototype=Object.create(base.prototype,{constructor:{value:sub}})},Bg:{isModEvent:event=>event.ctrlKey||event.metaKey},MouseEvent:class{},PointerEvent:class{},Uc:()=>false,Lv:()=>{}});
vm.runInContext('Array.prototype.remove=function(value){const index=this.indexOf(value);if(index>=0)this.splice(index,1)};Array.prototype.contains=function(value){return this.includes(value)}',realm);
for(const name of ['I2','O2','y$','z2'])realm[name]=vm.runInContext('('+native[name]+')',realm);
const NativeView=vm.runInContext('('+native.a3+')',realm),NativeTree=vm.runInContext('('+native.l2+')',realm),nativeMove=vm.runInContext('('+native.move+')',realm);
const original=[{type:'file',path:'A.md',ctime:1,future:{keep:[true,'λ']}},{type:'file',path:'B.md',ctime:2},{type:'group',title:'G',ctime:3,items:[{type:'file',path:'Child.md',ctime:4},{type:'graph',options:{future:3},ctime:5}],future:false},{type:'url',url:'https://example.invalid/',ctime:6}];
const locate=(items,path)=>{let item;for(const index of path){item=items[index];items=item.items}return item};
function nativeItems(){const items=vm.runInContext('JSON.parse('+JSON.stringify(JSON.stringify(original))+')',realm);const visit=(items,parent)=>items.forEach(item=>{item[realm.FJ]=parent;if(item.type==='group')visit(item.items,item)});visit(items,null);return items}
const moves=[];
realm.e3={labelBookmarkWithCount:({count})=>`${count} bookmarks`};
for(const [paths,parent,index]of [ [[[0]],[],4],[[[3]],[],0],[[[0],[1]],[],4],[[[1],[0]],[2],0],[[[0],[1]],[2],2],[[[2,0]],[],1],[[[2],[2,0]],[],0],[[[0]],[],0],[[[0]],[],1],[[[1],[2,0]],[],4] ]){
 const items=nativeItems(),ours=structuredClone(original),positions=new Map();let position=0;
 const visit=items=>items.forEach(item=>{positions.set(item,position++);if(item.type==='group')visit(item.items)});visit(items);
 const selected=paths.map(path=>({item:locate(items,path),selfEl:{offsetTop:positions.get(locate(items,path))}})),Group=class{};realm.r3=Group;
 const target=parent.length?Object.assign(new Group(),{item:locate(items,parent)}):null;
 realm.c2=()=>({parentNode:target,idx:index});realm.f2=()=>null;
 const plugin={items,moveItem:nativeMove,_onItemsChanged(){}},app={dragManager:{handleDrop(_container,callback){app.callback=callback}}};
 const producer={app:{dragManager:{updateSource(){}}},tree:{selectedDoms:new Set(selected)}};
 const source=NativeView.prototype.dragSelectedBookmarks.call(producer,{},selected[0])??{source:'bookmarks',type:'bookmarks',items:selected};
 NativeView.prototype.attachDropHandler.call({app,tree:{},containerEl:{},plugin});app.callback({},source,false);
 const result=current.relocateBookmarks(ours,paths,{parent,index});assert.deepEqual(ours,serialize(items));moves.push({paths,parent,index,expected:serialize(items),changed:result.changed,matched:true});
}
const incoming=[];
for(const files of [[['file','One.md']],[['folder','Folder']],[['file','One.md'],['folder','Folder']],[['folder','Folder'],['file','Folder/Child.md'],['file','Folderish.md']]]){
 const objects=files.map(([type,path])=>Object.assign(Object.create((type==='folder'?current.TFolder:current.TFile).prototype),{path}));
 const values=serialize(realm.z2(objects)).map(({ctime,...value})=>value);
 const reduced=objects.filter(file=>!objects.some(parent=>parent!==file&&parent instanceof current.TFolder&&file.path.startsWith(parent.path))).map(file=>({type:file instanceof current.TFolder?'folder':'file',path:file.path}));assert.deepEqual(reduced,values);incoming.push({files,native:values,matched:true});
}
const geometry=[];
for(const collapsed of [false,true])for(const selectedPaths of [[],[[0]],[[2]],[[2,0]]]){
 const rootNode={path:[],info:{hidden:false},vChildren:{children:[]},selfEl:{offsetLeft:6,offsetTop:0,offsetHeight:0,isShown:()=>true,getBoundingClientRect:()=>({top:0,bottom:0})}};
 const flat=[],nodes=new Map();let top=10;
 const append=(items,parent,hidden=false)=>{items.forEach((item,index)=>{const path=[...parent.path,index],group=item.type==='group',row={path,item,parent,group,collapsed:group&&collapsed,collapsible:group,info:{hidden:false,childLeft:6+path.length*12,childLeftPadding:0},vChildren:{children:[]},selfEl:{offsetLeft:6+path.length*12,offsetTop:top,offsetHeight:30,isShown:()=>!hidden,getBoundingClientRect(){return{top:this.offsetTop,bottom:this.offsetTop+this.offsetHeight,height:this.offsetHeight}}}};row.vChildren.hasChildren=()=>row.vChildren.children.length>0;parent.vChildren.children.push(row);nodes.set(path.join('.'),row);flat.push(row);if(!hidden)top+=30;if(group)append(item.items,row,hidden||collapsed)})};append(original,rootNode);rootNode.vChildren.hasChildren=()=>rootNode.vChildren.children.length>0;
 const visible=flat.filter(row=>row.selfEl.isShown()),selected=new Set(selectedPaths.map(path=>nodes.get(path.join('.'))));
 realm.QH=()=>visible[0]??rootNode;realm.ZH=()=>visible.at(-1)??rootNode;realm.WH=node=>Boolean(node?.group);realm.GH=(root,callback)=>{const walk=node=>{for(const child of node.vChildren.children){if(!callback(child))walk(child)}};walk(root)};
 const c2=vm.runInContext('('+native.c2+')',realm),tree={root:rootNode,selectedDoms:selected};
 const rows=visible.map(row=>({path:row.path,group:row.group,collapsed:row.collapsed,top:row.selfEl.offsetTop,bottom:row.selfEl.offsetTop+30}));
 for(const y of [5,10.2,24,39.8,40.2,55,69.8,70.2,84,99.8,100.2,115,129.8,140,170,195]){
  const expected=c2({clientY:y},tree),actual=current.bookmarkDropPreview(rows,original.length,selectedPaths,y);
  const normalize=value=>value?{parent:value.parentNode?.path??[],index:value.idx,row:value.node?.path??null,overGroup:value.overlapsNode?value.node.path:null,placement:value.placement,y:value.y}:null;
  const normalized=actual?{parent:actual.parent,index:actual.index,row:actual.row,overGroup:actual.overGroup,placement:actual.placement,y:actual.y}:null;
  assert.deepEqual(normalized,normalize(expected),JSON.stringify({collapsed,selectedPaths,y,actual,expected:normalize(expected)}));geometry.push({collapsed,selectedPaths,y,result:normalized,matched:true});
 }
}
const selection=[];const doms=original.map((item,index)=>({item,index,selfEl:{hasClass:()=>false,addClass(){},removeClass(){}}}));
realm.KH=(start,end)=>doms.slice(Math.min(start.index,end.index),Math.max(start.index,end.index)+1);
const tree=Object.assign(Object.create(NativeTree.prototype),{view:{leaf:{}},app:{workspace:{setActiveLeaf(){}}},selectedDoms:new Set(),activeDom:null,setFocusedItem(){},isItem:()=>true});
const ours=new current.BookmarkTreeSelection();
for(const [index,altKey,shiftKey,ctrlKey]of [[0,false,false,false],[2,true,false,false],[1,true,false,false],[1,true,false,false],[3,false,true,false],[0,false,false,true]]){
 const event={altKey,shiftKey,ctrlKey,metaKey:false,instanceOf:constructor=>constructor===realm.MouseEvent};
 const consumed=NativeTree.prototype.handleItemSelection.call(tree,event,doms[index]),currentConsumed=ours.click(original,original[index],{alt:altKey,shift:shiftKey,mod:ctrlKey});
 const nativeOrder=[...tree.selectedDoms].map(dom=>dom.index),currentOrder=ours.insertion(original).map(item=>original.indexOf(item));assert.equal(currentConsumed,Boolean(consumed));assert.deepEqual(currentOrder,nativeOrder);selection.push({index,altKey,shiftKey,ctrlKey,consumed:Boolean(consumed),selected:nativeOrder,matched:true});
}
assert.deepEqual(await coreVerificationInputs(root),catalog);
const result={status:'passed',sourceFingerprint:catalog.sourceFingerprint,scope:'Unmodified original 1.12.7 placement, move, selection and incoming target functions executed with explicit virtual-tree, event, file-class and drag-manager adapters. This is component evidence, not original full-application rendering or latest-version equivalence.',reference:provenance(),moves,incoming,geometry,selection,counts:{moves:moves.length,incoming:incoming.length,geometry:geometry.length,selection:selection.length}};
await writeFile(join(out,'matrix.json'),JSON.stringify(result,null,2)+'\n');await writeFile(join(import.meta.dirname,'reference/manifest.json'),JSON.stringify(provenance(),null,2)+'\n');console.log(JSON.stringify({status:result.status,sourceFingerprint:catalog.sourceFingerprint,...result.counts}));
