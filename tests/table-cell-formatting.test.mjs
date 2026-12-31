import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {build} from 'esbuild';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {EditorState,EditorSelection,Compartment,StateEffect} from '@codemirror/state';
import {EditorView} from '@codemirror/view';
import {history,undo,undoDepth} from '@codemirror/commands';
import {root} from './host.mjs';
import {errorLogStub} from './error-log-stub.mjs';
let temporary,api;
before(async()=>{
 await mkdir(join(root,'.runtime'),{recursive:true});temporary=await mkdtemp(join(root,'.runtime/cell-formatting-'));
 const output=join(temporary,'feature.mjs');await build({stdin:{contents:'export * from "./client/table-authoring";export * from "./client/table-source";export * from "./client/editor-formatting-cell";export * from "./client/editor-formatting-commands";export * from "./client/editor-formatting-menu";export {MarkdownView}from"./client/workspace";export {Menu}from"./client/menu";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:[errorLogStub,{name:'only-table-cell-dom-constructor',setup(plugin){plugin.onResolve({filter:/^@codemirror\/view$/},args=>args.namespace==='cell-dom-port'?{path:args.path,external:true}:args.importer.replaceAll('\\','/').endsWith('/client/table-authoring.ts')?{path:'cell-dom-port',namespace:'cell-dom-port'}:undefined);plugin.onLoad({filter:/.*/,namespace:'cell-dom-port'},()=>({contents:'import{EditorView as Real}from"@codemirror/view";export{keymap}from"@codemirror/view";export class EditorView extends Real{constructor(options){if(globalThis.__cellFormattingDomPort)return new globalThis.__cellFormattingDomPort(options);super(options)}}',loader:'js'}))}}]});api=await import(pathToFileURL(output).href);
});
after(async()=>{if(temporary){assert.match(relative(root,temporary).replaceAll('\\','/'),/^\.runtime\/cell-formatting-[^/]+$/);await rm(temporary,{recursive:true})}});

// Declared DOM/construction ports only. The real controller constructor/edit,
// installed inner EditorState filter/dispatch, registry, Menu.activate/hide,
// formatter, table plan/checked transaction and parent Undo execute unchanged.
class ElementPort extends EventTarget{
 constructor(document,tag='div'){super();Object.assign(this,{ownerDocument:document,tagName:tag.toUpperCase(),nodeType:1,childNodes:[],parentElement:null,dataset:{},style:{},hidden:false,inert:false,attributes:new Map(),classes:new Set(),disabled:false});this.classList={add:(...values)=>values.forEach(value=>this.classes.add(value)),remove:(...values)=>values.forEach(value=>this.classes.delete(value)),contains:value=>this.classes.has(value),toggle:(value,on)=>on?this.classes.add(value):this.classes.delete(value)}}
 get children(){return this.childNodes.filter(node=>node.nodeType===1)}get firstElementChild(){return this.children[0]??null}get isConnected(){return this===this.ownerDocument.body||Boolean(this.parentElement?.isConnected)}
 get rows(){return this.tagName==='TABLE'?this.children.flatMap(node=>node.tagName==='TR'?[node]:node.children.filter(child=>child.tagName==='TR')):undefined}get cells(){return this.tagName==='TR'?this.children.filter(node=>['TD','TH'].includes(node.tagName)):undefined}
 set className(value){this.classes=new Set(value.split(/\s+/).filter(Boolean))}get className(){return[...this.classes].join(' ')}set tabIndex(value){this.setAttribute('tabindex',value)}get tabIndex(){return Number(this.getAttribute('tabindex'))}
 setAttribute(name,value){this.attributes.set(name,String(value))}getAttribute(name){return this.attributes.get(name)??null}removeAttribute(name){this.attributes.delete(name)}
 append(...nodes){for(const node of nodes){node.remove?.();node.parentElement=this;this.childNodes.push(node)}}appendChild(node){this.append(node);return node}
 before(node){const parent=this.parentElement,index=parent.childNodes.indexOf(this);node.remove?.();node.parentElement=parent;parent.childNodes.splice(index,0,node)}
 remove(){if(this.parentElement){const parent=this.parentElement;parent.childNodes.splice(parent.childNodes.indexOf(this),1);this.parentElement=null}}
 replaceChildren(...nodes){for(const node of this.childNodes)node.parentElement=null;this.childNodes=[];this.append(...nodes)}replaceWith(...nodes){const parent=this.parentElement,index=parent.childNodes.indexOf(this);this.remove();for(const node of nodes){node.remove?.();node.parentElement=parent}parent.childNodes.splice(index,0,...nodes)}
 contains(node){for(let current=node;current;current=current.parentElement)if(current===this)return true;return false}
 matches(selector){const tag=/^[\w-]+/.exec(selector)?.[0];if(tag&&this.tagName!==tag.toUpperCase())return false;for(const[,name]of selector.matchAll(/\.([\w-]+)/g))if(!this.classes.has(name))return false;if(selector.includes('[inert]')&&!this.inert)return false;return true}
 closest(selector){for(let node=this;node;node=node.parentElement)if(selector.split(',').some(part=>node.matches(part.trim())))return node;return null}
 querySelectorAll(selector){const values=[];const visit=node=>{for(const child of node.children){if(child.matches(selector))values.push(child);visit(child)}};visit(this);return values}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null}checkVisibility(){return this.isConnected&&!this.hidden&&(!this.parentElement||this.parentElement.checkVisibility())}getBoundingClientRect(){return{left:10,top:10,x:10,y:10,width:220,height:300,right:230,bottom:310}}focus(){const previous=this.ownerDocument.activeElement;this.ownerDocument.activeElement=this;if(this.ownerDocument.bubbleFocusout&&previous&&previous!==this)for(let node=previous;node;node=node.parentElement)node.dispatchEvent(new Event('focusout'))}
}
async function fixture(t){
 const originals={document:globalThis.document,observer:globalThis.MutationObserver,port:globalThis.__cellFormattingDomPort,show:api.Menu.prototype.showAtMouseEvent};
 const timers=new Map();let sequence=0;const window=Object.assign(new EventTarget(),{setTimeout(callback){timers.set(++sequence,callback);return sequence},clearTimeout(id){timers.delete(id)}}),document=Object.assign(new EventTarget(),{defaultView:window});
 document.createElement=tag=>new ElementPort(document,tag);document.createElementNS=(_namespace,tag)=>new ElementPort(document,tag);document.body=new ElementPort(document,'body');document.activeElement=document.body;globalThis.document=document;globalThis.MutationObserver=class{observe(){}disconnect(){}};
 const calls={commits:[],innerDispatch:0,innerUpdates:0,destroys:0,editingEnd:0,errors:[]},status={current:true,writable:true,readOnly:false},source='Before\n\n| H | B |\n| --- | --- |\n| **one** and ==two== | other |\n\nAfter';
 const parentDom=document.createElement('div');document.body.append(parentDom);let state=EditorState.create({doc:source,extensions:[history(),api.tableAuthoringExtension,EditorView.editable.of(true)]}),expected=state.doc;
 const lock=new Compartment();state=state.update({effects:StateEffect.appendConfig.of(lock.of([]))}).state;
 const parent={dom:parentDom,contentDOM:parentDom,get state(){return state},dispatch(spec){state=spec.state??state.update(spec).state}},tableNode=document.createElement('table');parentDom.append(tableNode);
 for(let row=0;row<2;row++){const tr=document.createElement('tr');tableNode.append(tr);for(let col=0;col<2;col++){const cell=document.createElement(row?'td':'th');cell.append(document.createElement('span'));tr.append(cell)}}
 let child;
 globalThis.__cellFormattingDomPort=class{
  constructor(options){this.state=options.state;this.options=options;this.dom=document.createElement('div');this.contentDOM=document.createElement('div');this.contentDOM.dataset.tableInput='';this.dom.append(this.contentDOM);options.parent.append(this.dom);this.composing=false;this.compositionStarted=false;this.destroyed=false;child=this}
  update(transactions){calls.innerUpdates++;for(const transaction of transactions)this.state=transaction.state}
  dispatch(...specifications){calls.innerDispatch++;const transaction=specifications[0]?.startState?specifications[0]:this.state.update(...specifications);this.options.dispatchTransactions([transaction],this)}
  focus(){document.activeElement=this.contentDOM}destroy(){calls.destroys++;this.destroyed=true;this.dom.remove();status.onDestroy?.(this)}
 };
 // The actual Menu hide/activate implementation remains installed. This port
 // omits browser layout/event registration only and supplies its open lifetime.
 api.Menu.prototype.showAtMouseEvent=function(){this.events=new AbortController();this.focusBefore=document.activeElement;document.body.append(this.dom);return this};
 let controller;
 const options={view:parent,current:()=>status.current&&parent.state.doc===expected,writable:()=>status.writable&&!status.readOnly&&!parent.state.readOnly,readOnly:()=>status.readOnly,commit(plan,selection,cellOnly){
  if(!options.current()||!options.writable())return false;const transaction=api.tableTransaction(parent,plan,selection);if(!transaction)return false;
  calls.commits.push({plan,selection,cellOnly});parent.dispatch(transaction);expected=parent.state.doc;const next=api.tableSources(plan.result)[0];assert.ok(next);controller.accept(next);status.afterAcknowledged?.();return true;
 },renderCell:()=>()=>{},onError:error=>calls.errors.push(error),onEditingEnd:()=>{calls.editingEnd++;status.onEditingEnd?.()}};
 controller=api.RenderedTableAuthoring.capture(tableNode,api.tableSources(source)[0],options);assert.ok(controller);await Promise.resolve();controller.edit(controller.cells[1][0],true);assert.ok(child);assert.equal(controller.active.editor,child);
 t.after(()=>{status.afterAcknowledged=null;status.onDestroy=null;status.onEditingEnd=null;controller.dispose();api.Menu.prototype.showAtMouseEvent=originals.show;globalThis.__cellFormattingDomPort=originals.port;globalThis.MutationObserver=originals.observer;globalThis.document=originals.document});
 const menu=()=>{controller.showMenu(controller.cells[1][0],{isTrusted:true,clientX:5,clientY:5});return controller.menu};
 const clear=menu=>menu.entries.find(item=>item.dom?.dataset.menuTitle==='Format').submenu.entries.find(item=>item.dom?.dataset.menuTitle==='Clear formatting');
 return{parent,controller,child,document,window,tableNode,calls,status,source,options,lock,menu,clear,actualShow:originals.show,flush(){for(const[id,callback]of[...timers]){timers.delete(id);callback()}},timers};
}

test('real installed cell guard rejects synthetic input, while a captured trusted-menu Clear makes one checked parent edit and one Undo',async t=>{
 const f=await fixture(t);assert.equal(f.child.state.sliceDoc(),'**one** and ==two==');
 f.child.dispatch({changes:{from:0,insert:'UNTRUSTED'}});assert.equal(f.child.state.sliceDoc(),'**one** and ==two==');assert.equal(f.calls.commits.length,0,'the actual installed transactionFilter is active');
 const menu=f.menu(),row=f.clear(menu),before=f.calls.innerUpdates,dispatches=f.calls.innerDispatch;assert.ok(row.callback);assert.equal(f.child.destroyed,false,'showMenu must retain its exact active field');
 api.Menu.prototype.activate.call(menu,row,{isTrusted:true});assert.equal(f.calls.commits.length,0,'actual hide precedes callback');await Promise.resolve();
 assert.equal(f.calls.commits.length,1);assert.equal(f.calls.commits[0].cellOnly,true);assert.match(f.parent.state.sliceDoc(),/\| one and two \| other \|/);assert.equal(f.child.state.sliceDoc(),'one and two');assert.equal(f.calls.innerDispatch,dispatches,'no dispatchTransactions second writer');assert.equal(f.calls.innerUpdates,before+1);assert.equal(undoDepth(f.parent.state),1);
 assert.equal(undo(f.parent),true);assert.equal(f.parent.state.sliceDoc(),f.source);f.flush();assert.deepEqual(f.calls.errors,[]);
});
for(const change of['inner-document','inner-selection','inner-readonly','composing','field-realm','field-parent','parent-document','parent-selection','source-owner','read-only'])test('captured cell Clear refuses '+change+' retirement with no source or replacement mutation',async t=>{
 const f=await fixture(t),cap=api.captureMarkdownCellFormatting(f.parent,f.child.contentDOM);assert.ok(cap);let replacement;
 if(change==='inner-document')f.child.update([f.child.state.update({changes:{from:0,insert:'NEW'},filter:false})]);
 else if(change==='inner-selection')f.child.dispatch({selection:EditorSelection.cursor(1)});
 else if(change==='inner-readonly')f.child.update([f.child.state.update({effects:StateEffect.appendConfig.of(EditorState.readOnly.of(true))})]);
 else if(change==='composing')f.child.composing=true;
 else if(change==='field-realm')f.child.dom.ownerDocument={};
 else if(change==='field-parent'){replacement=f.document.createElement('div');f.document.body.append(replacement);replacement.append(f.child.dom)}
 else if(change==='parent-document')f.parent.dispatch({changes:{from:0,insert:'NEW'}});
 else if(change==='parent-selection')f.parent.dispatch({selection:EditorSelection.cursor(0)});
 else if(change==='source-owner')f.status.current=false;else f.status.readOnly=true;
 const parent=f.parent.state,inner=f.child.state;assert.equal(cap.current(),false);assert.throws(()=>cap.format('clear-formatting'),/changed/);assert.equal(f.parent.state,parent);assert.equal(f.child.state,inner);assert.equal(f.calls.commits.length,0);
});
test('a foreign field marker cannot bind a live table capability and finish removes only the matching registry owner',async t=>{
 const f=await fixture(t),foreign=f.document.createElement('div');foreign.dataset.tableInput='';f.parent.dom.append(foreign);assert.equal(api.captureMarkdownCellFormatting(f.parent,foreign),null);assert.equal(api.hasMarkdownCellFormatting(f.parent),true);
 const cap=api.captureMarkdownCellFormatting(f.parent);f.controller.finish();assert.equal(cap.current(),false);assert.equal(api.hasMarkdownCellFormatting(f.parent),false);assert.equal(f.calls.destroys,1);assert.throws(()=>cap.format('clear-formatting'),/changed/);
});
test('an accepted parent Clear receipt survives synchronous controller disposal without updating a destroyed/replacement field or replaying',async t=>{
 const f=await fixture(t),cap=api.captureMarkdownCellFormatting(f.parent),before=f.calls.innerUpdates;f.status.afterAcknowledged=()=>f.controller.dispose();
 assert.equal(cap.format('clear-formatting'),true);assert.match(f.parent.state.sliceDoc(),/\| one and two \|/);assert.equal(f.calls.commits.length,1);assert.equal(f.child.destroyed,true);assert.equal(f.calls.innerUpdates,before);assert.equal(undoDepth(f.parent.state),1);assert.throws(()=>cap.format('clear-formatting'),/changed/);assert.equal(f.calls.commits.length,1);
});
test('the parent transaction filter may refuse Clear without publishing a planned inner state or forging acknowledgement',async t=>{
 const f=await fixture(t);f.parent.dispatch({effects:f.lock.reconfigure(EditorState.transactionFilter.of(transaction=>transaction.docChanged?[]:transaction))});const cap=api.captureMarkdownCellFormatting(f.parent),inner=f.child.state,parent=f.parent.state;
 assert.ok(cap);assert.equal(cap.format('clear-formatting'),false);assert.equal(f.parent.state,parent);assert.equal(f.child.state,inner);assert.equal(f.calls.commits.length,0);assert.equal(undoDepth(f.parent.state),0);assert.throws(()=>cap.format('clear-formatting'),/changed/);
});
test('Row/Column teardown cannot finish a reentrant replacement or run its old structural callback',async t=>{
 const f=await fixture(t),menu=f.menu(),column=menu.entries.find(item=>item.dom?.dataset.menuTitle==='Column'),row=column.submenu.entries.find(item=>item.dom?.dataset.menuTitle==='Delete column');
 const original=f.controller.active,replacement={editor:{state:original.editor.state,destroy(){throw Error('must not destroy replacement')}},cell:original.cell};
 f.status.onDestroy=()=>{f.controller.active=replacement};row.callback({isTrusted:true});assert.equal(f.controller.active,replacement);assert.equal(f.calls.commits.length,0);assert.equal(f.calls.destroys,1);f.controller.active=null;
});
test('a retired menu timer cannot retire a fresh capability for the same still-owned active editor',async t=>{
 const f=await fixture(t),old=f.menu();old.hide();const fresh=api.captureMarkdownCellFormatting(f.parent);assert.ok(fresh?.current());f.flush();assert.equal(fresh.current(),true);assert.equal(fresh.format('clear-formatting'),true);assert.equal(f.calls.commits.length,1);
});

test('real Source-to-Reading owner revocation retires the captured cell even after Source presentation returns',async t=>{
 const f=await fixture(t),file={path:'Source.md'},session={originRoot:'owned',text:f.source,isReloading:false},tree={},parent={},vault={rootPath:'owned',adapter:{},configDir:'.obsidian',getFileByPath:path=>path===file.path?file:null},workspace={sessions:new Map([[file.path,session]]),isChangingFiles:false,isChangingLayout:false},app={vault,workspace,core:{busy:false},changingVault:false};
 let mode='source';const owner={file,session,editor:{cm:f.parent,getValue:()=>f.parent.state.sliceDoc()},containerEl:f.parent.dom,sourceEl:f.parent.dom,isLoaded:true,getMode:()=>mode,getEditingMode:()=> 'live-preview'},leaf={app,workspace,parent,view:owner,id:'source',getRoot:()=>tree};workspace.getLeafById=id=>id===leaf.id?leaf:null;
 const sourceOwner=api.captureTableOwner(f.parent,leaf,()=>({doc:f.parent.state.doc,source:f.source}));f.options.current=sourceOwner;assert.equal(sourceOwner(),true);
 const cap=api.captureMarkdownCellFormatting(f.parent);assert.ok(cap?.current());mode='preview';assert.equal(sourceOwner(),false);assert.equal(cap.current(),false);mode='source';assert.equal(sourceOwner(),true);assert.equal(cap.current(),false,'an observed retired offer cannot revive');
 assert.throws(()=>cap.format('clear-formatting'),/changed/);assert.equal(f.calls.commits.length,0);assert.equal(f.parent.state.sliceDoc(),f.source);
});

test('a later controller registry owner retires an old cell capability and old finish cannot unregister that replacement',async t=>{
 const f=await fixture(t),cap=api.captureMarkdownCellFormatting(f.parent),replacement=api.registerMarkdownCellFormatting(f.parent,()=>null);
 assert.equal(cap.current(),false);assert.throws(()=>cap.format('clear-formatting'),/changed/);f.controller.finish();assert.equal(replacement.current(),true);assert.equal(api.hasMarkdownCellFormatting(f.parent),true);replacement.dispose();assert.equal(api.hasMarkdownCellFormatting(f.parent),false);assert.equal(f.calls.commits.length,0);
});

test('real palette Clear uses its registered cell after focus moves to the palette, while Table stays unavailable there',async t=>{
 const f=await fixture(t),view=Object.create(api.MarkdownView.prototype),file={path:'Source.md'},vaultRoot={},tree={},parent={},vault={rootPath:'owned',readOnly:false,adapter:{},getRoot:()=>vaultRoot,getFileByPath:path=>path===file.path?file:null},workspace={isChangingFiles:false,isChangingLayout:false,canUseLeaf:()=>true},leaf={id:'source',view,parent,isBusy:false,getRoot:()=>tree};
 workspace.activeLeaf=leaf;workspace.getLeafById=id=>id===leaf.id?leaf:null;let commands;const app={vault,workspace,core:{busy:false},changingVault:false,commands:{install(values){commands=values;return()=>{}}}};
 Object.assign(view,{app,leaf,file,session:{},mode:'source',sourceEditing:true,editor:{cm:f.parent,getValue:()=>f.parent.state.sliceDoc(),focus(){throw Error('must not refocus parent Source')}}});Object.defineProperties(view,{isLoaded:{value:true},containerEl:{value:f.parent.dom}});
 api.registerEditorFormattingCommands(app);const clear=commands.find(command=>command.id==='editor:clear-formatting'),table=commands.find(command=>command.id==='editor:insert-table');assert.equal(clear.checkCallback(true),true);assert.equal(table.checkCallback(true),false);
 f.document.activeElement=f.document.createElement('input');assert.equal(clear.checkCallback(false),true);assert.match(f.parent.state.sliceDoc(),/\| one and two \|/);assert.equal(f.child.state.sliceDoc(),'one and two');assert.equal(f.calls.commits.length,1);assert.equal(undoDepth(f.parent.state),1);
});

test('the common formatting menu preserves its captured inner cell focus through one acknowledged Clear and parent Undo',async t=>{
 const f=await fixture(t),view=Object.create(api.MarkdownView.prototype),file={path:'Source.md'},vaultRoot={},tree={},parent={},vault={rootPath:'owned',readOnly:false,adapter:{},getRoot:()=>vaultRoot,getFileByPath:path=>path===file.path?file:null},workspace={isChangingFiles:false,isChangingLayout:false,canUseLeaf:()=>true},leaf={id:'source',view,parent,isBusy:false,getRoot:()=>tree};
 workspace.activeLeaf=leaf;workspace.getLeafById=id=>id===leaf.id?leaf:null;const app={vault,workspace,core:{busy:false},changingVault:false};let outerFocus=0;
 Object.assign(view,{app,leaf,file,session:{},mode:'source',sourceEditing:true,editor:{cm:f.parent,getValue:()=>f.parent.state.sliceDoc(),focus(){outerFocus++;f.document.activeElement=f.parent.dom}}});Object.defineProperties(view,{isLoaded:{value:true},containerEl:{value:f.parent.dom}});
 const menu=new api.Menu();api.appendMarkdownFormattingMenu(menu,view,api.captureEditorMenuOwner(view),{tableCell:true,tableCellField:f.child.contentDOM});menu.showAtMouseEvent({isTrusted:true});const row=f.clear(menu),before=f.calls.innerDispatch;assert.ok(row.callback);
 api.Menu.prototype.activate.call(menu,row,{isTrusted:true});await Promise.resolve();
 assert.equal(f.calls.commits.length,1);assert.equal(f.child.state.sliceDoc(),'one and two');assert.equal(f.calls.innerDispatch,before);assert.equal(f.child.destroyed,false);assert.equal(outerFocus,0);assert.equal(f.document.activeElement,f.child.contentDOM);assert.equal(undoDepth(f.parent.state),1);assert.equal(undo(f.parent),true);assert.equal(f.parent.state.sliceDoc(),f.source);menu.hide();
});

function commonSource(f){
 const view=Object.create(api.MarkdownView.prototype),file={path:'Source.md'},vaultRoot={},tree={},parent={},vault={rootPath:'owned',readOnly:false,adapter:{},getRoot:()=>vaultRoot,getFileByPath:path=>path===file.path?file:null},workspace={isChangingFiles:false,isChangingLayout:false,canUseLeaf:()=>true},leaf={id:'source',view,parent,isBusy:false,getRoot:()=>tree};
 workspace.activeLeaf=leaf;workspace.getLeafById=id=>id===leaf.id?leaf:null;const app={vault,workspace,core:{busy:false},changingVault:false};
 Object.assign(view,{app,leaf,file,session:{},mode:'source',sourceEditing:true,editor:{cm:f.parent,getValue:()=>f.parent.state.sliceDoc(),focus(){throw Error('must not refocus outer Source')}}});Object.defineProperties(view,{isLoaded:{value:true},containerEl:{value:f.parent.dom}});return{view,app,vault,workspace};
}
function actualMenuRealm(t,f){
 const old={Element:globalThis.Element,HTMLElement:globalThis.HTMLElement,Node:globalThis.Node};Object.assign(globalThis,{Element:ElementPort,HTMLElement:ElementPort,Node:ElementPort});Object.assign(f.window,{innerWidth:1280,innerHeight:900});f.document.bubbleFocusout=true;t.after(()=>Object.assign(globalThis,old));
}
function offeredCommon(f,source){const menu=new api.Menu();api.appendMarkdownFormattingMenu(menu,source.view,api.captureEditorMenuOwner(source.view),{tableCell:true,tableCellField:f.child.contentDOM});menu.showAtPosition({x:5,y:5},f.document);return menu}

test('actual common Menu root/submenu focus and bubbling focusout retain the captured inner editor through hide and queued Clear',async t=>{
 const f=await fixture(t);actualMenuRealm(t,f);const source=commonSource(f),menu=offeredCommon(f,source);await Promise.resolve();
 assert.equal(f.child.destroyed,false,'actual Menu.openAt focus must not finish its offered cell');assert.equal(f.controller.active?.editor,f.child);
 const format=menu.entries.find(item=>item.dom?.dataset.menuTitle==='Format');api.Menu.prototype.activate.call(menu,format,{isTrusted:true});await Promise.resolve();assert.equal(f.child.destroyed,false);
 const clear=f.clear(menu);api.Menu.prototype.activate.call(format.submenu,clear,{isTrusted:true});assert.equal(f.calls.commits.length,0);await Promise.resolve();assert.equal(f.calls.commits.length,1);assert.equal(f.child.state.sliceDoc(),'one and two');assert.equal(f.document.activeElement,f.child.contentDOM);assert.equal(undoDepth(f.parent.state),1);assert.equal(undo(f.parent),true);assert.equal(f.parent.state.sliceDoc(),f.source);f.flush();
});

test('dismissing the exact common menu releases once without a write and ordinary later blur finishes only that editor',async t=>{
 const f=await fixture(t);actualMenuRealm(t,f);const menu=offeredCommon(f,commonSource(f));t.after(()=>menu.hide());await Promise.resolve();f.flush();assert.equal(f.child.destroyed,false);assert.equal(f.controller.formattingMenuHolds.size,1);
 menu.hide();menu.hide();await Promise.resolve();f.flush();assert.equal(f.controller.formattingMenuHolds.size,0);assert.equal(f.controller.formattingMenuTimers.size,0);assert.equal(f.calls.commits.length,0);assert.equal(f.parent.state.sliceDoc(),f.source);assert.equal(f.child.destroyed,false);assert.equal(f.document.activeElement,f.child.contentDOM);
 const elsewhere=f.document.createElement('button');f.document.body.append(elsewhere);elsewhere.focus();await Promise.resolve();assert.equal(f.child.destroyed,true);assert.equal(f.calls.destroys,1);f.flush();assert.equal(f.calls.destroys,1);
});

test('capture and repeated command availability checks never acquire a menu hold',async t=>{
 const f=await fixture(t);actualMenuRealm(t,f);const source=commonSource(f);let commands;source.app.commands={install(values){commands=values;return()=>{}}};api.registerEditorFormattingCommands(source.app);
 for(let i=0;i<20;i++){assert.ok(api.captureMarkdownCellFormatting(f.parent)?.current());assert.equal(commands.find(command=>command.id==='editor:clear-formatting').checkCallback(true),true)}assert.equal(f.controller.formattingMenuHolds.size,0);assert.equal(f.controller.formattingMenuTimers.size,0);
 const elsewhere=f.document.createElement('button');f.document.body.append(elsewhere);elsewhere.focus();await Promise.resolve();assert.equal(f.child.destroyed,true);assert.equal(f.calls.commits.length,0);assert.equal(f.parent.state.sliceDoc(),f.source);
});

test('a composed common menu which is never opened releases its finite offer without mutation',async t=>{
 const f=await fixture(t);actualMenuRealm(t,f);const source=commonSource(f),menu=new api.Menu();api.appendMarkdownFormattingMenu(menu,source.view,api.captureEditorMenuOwner(source.view),{tableCell:true,tableCellField:f.child.contentDOM});assert.equal(f.controller.formattingMenuHolds.size,1);f.flush();assert.equal(f.controller.formattingMenuHolds.size,0);assert.equal(f.controller.formattingMenuTimers.size,0);assert.equal(f.calls.commits.length,0);assert.equal(f.child.destroyed,false);
});

for(const change of['source-owner','inner-selection','source-root','readonly','reading'])test('an open common menu retains its field lifetime but refuses '+change+' retirement before a write',async t=>{
 const f=await fixture(t);actualMenuRealm(t,f);const source=commonSource(f),menu=offeredCommon(f,source);t.after(()=>menu.hide());await Promise.resolve();f.flush();assert.equal(f.child.destroyed,false);const row=f.clear(menu);
 if(change==='source-owner')f.status.current=false;else if(change==='inner-selection')f.child.dispatch({selection:EditorSelection.cursor(1)});else if(change==='source-root')source.vault.rootPath='other';else if(change==='readonly')source.vault.readOnly=true;else source.view.mode='preview';
 assert.throws(()=>row.callback({isTrusted:true}),/changed/);f.status.current=true;source.vault.rootPath='owned';source.vault.readOnly=false;source.view.mode='source';assert.throws(()=>row.callback({isTrusted:true}),/changed/);assert.equal(f.calls.commits.length,0);assert.equal(f.parent.state.sliceDoc(),f.source);menu.hide();await Promise.resolve();f.flush();assert.equal(f.controller.formattingMenuHolds.size,0);assert.equal(f.controller.formattingMenuTimers.size,0);
});

test('old common menu retirement cannot finish a fresh menu owner or a reentrant replacement editor',async t=>{
 const f=await fixture(t);actualMenuRealm(t,f);const source=commonSource(f),old=offeredCommon(f,source);await Promise.resolve();old.hide();const fresh=offeredCommon(f,source);t.after(()=>fresh.hide());await Promise.resolve();f.flush();assert.equal(f.child.destroyed,false);assert.equal(f.controller.formattingMenuHolds.size,1);
 const retained=f.controller.active,another=f.controller.cells[1][1];fresh.hide();f.controller.edit(another,true);const replacement=f.controller.active;assert.notEqual(replacement,retained);const destroyed=f.calls.destroys;f.flush();await Promise.resolve();assert.equal(f.controller.active,replacement);assert.equal(replacement.editor.destroyed,false);assert.equal(f.calls.destroys,destroyed);assert.equal(f.calls.commits.length,0);
});

test('stale menu ownership retirement during blur cannot finish the replacement created by the old editor destroy callback',async t=>{
 const f=await fixture(t);actualMenuRealm(t,f);const menu=offeredCommon(f,commonSource(f));t.after(()=>menu.hide());await Promise.resolve();f.flush();assert.ok(f.controller.pendingBlur);const old=f.controller.active;let replacement;
 f.child.dispatch({selection:EditorSelection.cursor(1)});f.status.onDestroy=()=>{f.status.onDestroy=null;f.controller.edit(f.controller.cells[1][1],true);replacement=f.controller.active};
 f.controller.finishBlurredEditor();assert.ok(replacement);assert.notEqual(replacement,old);assert.equal(f.controller.active===replacement,true,'the old blur must retain the reentrant replacement');assert.equal(replacement.editor.destroyed,false);assert.equal(f.calls.destroys,1);assert.equal(f.calls.commits.length,0);assert.equal(f.parent.state.sliceDoc(),f.source);f.flush();assert.equal(f.controller.active===replacement,true,'old timers must retain the reentrant replacement');
});
