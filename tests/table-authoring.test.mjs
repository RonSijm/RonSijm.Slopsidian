import assert from "node:assert/strict";
import { before,after,test } from "node:test";
import { mkdtemp,rm } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath,pathToFileURL } from "node:url";
import { build } from "esbuild";
import { Compartment,EditorState,EditorSelection,StateEffect,Transaction } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { history,undo,redo,undoDepth,redoDepth } from "@codemirror/commands";
import { errorLogStub } from "./error-log-stub.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));let directory,api;
const tableChildViewFixture={name:'table-child-construction-fixture',setup(plugin){plugin.onResolve({filter:/^@codemirror\/view$/},args=>args.namespace==='table-child-fixture'?{path:args.path,external:true}:args.importer.replaceAll('\\','/').endsWith('/client/table-authoring.ts')?{path:'actual-table-child-constructor',namespace:'table-child-fixture'}:undefined);plugin.onLoad({filter:/.*/,namespace:'table-child-fixture'},()=>({loader:'js',contents:'import {EditorView as NativeEditorView} from "@codemirror/view";export {keymap} from "@codemirror/view";export class EditorView extends NativeEditorView{constructor(options){if(globalThis.__tableChildConstructionFixture)return new globalThis.__tableChildConstructionFixture(options);super(options);}}'}));}};
before(async()=>{directory=await mkdtemp(join(root,".runtime/table-authoring-tests-"));const outfile=join(directory,"module.mjs");await build({stdin:{contents:'export * from "./client/table-authoring";export * from "./client/table-source";export {livePreview,livePreviewDecorations} from "./client/live-preview";export {MarkdownView} from "./client/workspace";export {Editor} from "./client/editor";export {Menu} from "./client/menu";',resolveDir:root,loader:"ts"},outfile,bundle:true,platform:"node",format:"esm",packages:"external",logLevel:"silent",plugins:[errorLogStub,tableChildViewFixture]});api=await import(pathToFileURL(outfile).href);});
after(async()=>{if(directory)await rm(directory,{recursive:true});});
const text="\ufeff---\r\nopaque: 9007199254740993\r\n---\r\nBefore\r\n\r\n| H | B |\r\n| --- | --- |\r\n| old | x\\|y |\r\n\r\nAfter";
const table=s=>{const result=api.tableSources(s);assert.equal(result.length,1);return result[0];};
function stateFixture(extra=[]){const editable=new Compartment(),readonly=new Compartment();let state=EditorState.create({doc:text,selection:{anchor:text.replaceAll("\r\n","\n").length},extensions:[history(),api.tableAuthoringExtension,EditorState.lineSeparator.of("\r\n"),editable.of(EditorView.editable.of(true)),readonly.of(EditorState.readOnly.of(false)),...extra]});const view={get state(){return state;},dispatch(spec){state=spec.state??state.update(spec).state;}};return{view,editable,readonly,get state(){return state;}};}
test("actual parent transaction binds exact source/physical offsets, selection/effect and one shared Undo/Redo step",()=>{
 const f=stateFixture(),t=table(text),cell=t.rows[1].cells[0],focus={source:f.state.doc.toString(),from:api.rawTableOffset(text,t.from),to:api.rawTableOffset(text,t.to),line:t.line,row:1,col:0,anchor:0,head:0};
 f.view.dispatch({effects:api.tableFocusEffect.of(focus),selection:{anchor:api.rawTableOffset(text,cell.from+1)}});const sourceDoc=f.state.doc;
 const plan=api.planTableAction(t,{kind:"cell",row:1,col:0,text:"λ😀|new\nline"}),tr=api.tableTransaction(f.view,plan,{anchor:2,head:5});assert.ok(tr);assert.equal(tr.annotation(Transaction.userEvent),"input.table");f.view.dispatch(tr);assert.equal(f.state.sliceDoc(),plan.result);assert.equal(undoDepth(f.state),1);assert.equal(f.state.field(api.tableFocusState).row,1);
 assert.equal(undo(f.view),true);assert.equal(f.state.sliceDoc(),text);assert.equal(f.state.field(api.tableFocusState).line,t.line);assert.equal(redoDepth(f.state),1);assert.equal(redo(f.view),true);assert.equal(f.state.sliceDoc(),plan.result);assert.notEqual(f.state.doc,sourceDoc);
});
test("read-only, noneditable, stale source and mutation-filter refusal produce no dispatchable table transaction",()=>{
 for(const mode of["readonly","editable","source","filter"]){const f=stateFixture(mode==="filter"?[EditorState.transactionFilter.of(tr=>tr.docChanged?[]:tr)]:[]),plan=api.planTableAction(table(text),{kind:"cell",row:1,col:0,text:"new"});const doc=f.state.doc;
 if(mode==="readonly")f.view.dispatch({effects:f.readonly.reconfigure(EditorState.readOnly.of(true))});if(mode==="editable")f.view.dispatch({effects:f.editable.reconfigure(EditorView.editable.of(false))});if(mode==="source")f.view.dispatch({changes:{from:0,insert:"changed"}});
 const before=f.state.doc;assert.equal(api.tableTransaction(f.view,plan,{anchor:0,head:0}),null,mode);assert.equal(f.state.doc,before);if(mode!=="source")assert.equal(f.state.doc,doc);assert.equal(undoDepth(f.state),mode==="source"?1:0);
 }
});
test("arbitrary source edits and outside selections retire active table focus instead of inheriting it",()=>{
 const f=stateFixture(),t=table(text),focus={source:f.state.doc.toString(),from:api.rawTableOffset(text,t.from),to:api.rawTableOffset(text,t.to),line:t.line,row:1,col:0,anchor:0,head:0};
 f.view.dispatch({effects:api.tableFocusEffect.of(focus),selection:{anchor:focus.from+2}});assert.ok(f.state.field(api.tableFocusState));f.view.dispatch({selection:{anchor:0}});assert.equal(f.state.field(api.tableFocusState),null);
 f.view.dispatch({effects:api.tableFocusEffect.of(focus),selection:{anchor:focus.from+2}});f.view.dispatch({changes:{from:0,insert:"external"}});assert.equal(f.state.field(api.tableFocusState),null);
});
test("actual LP decorations render nested table containers and keep active cell source rendered without changing selection/history",()=>{
 for(const raw of["| A | B |\n| --- | --- |\n| a | b |","> [!note] Rich\n>\n> | A | B |\n> | --- | --- |\n> | a | b |","- outer\n\n  > | A | B |\n  > | --- | --- |\n  > | a | b |"]){const source="Before\n\n"+raw+"\n\nAfter",t=table(source),context={leaf:{app:{core:{isEnabled:()=>false}}},path:"Fixture.md",root:"fixture",isCurrent:()=>false};let state=EditorState.create({doc:source,selection:{anchor:source.length},extensions:[history(),api.tableAuthoringExtension]});const ranges=()=>{const result=[];api.livePreviewDecorations(state,context).between(0,state.doc.length,(from,to,d)=>{if(d.spec.widget)result.push({from,to,widget:d.spec.widget});});return result;};assert.ok(ranges().some(r=>r.widget.source===raw));
 const anchor=t.rows[1].cells[0].from;state=state.update({selection:{anchor},effects:api.tableFocusEffect.of({source,from:t.from,to:t.to,line:t.line,row:1,col:0,anchor:0,head:0})}).state;const selection=state.selection,doc=state.doc;assert.ok(ranges().some(r=>r.widget.source===raw));assert.equal(state.doc,doc);assert.equal(state.selection,selection);assert.equal(undoDepth(state),0);
 }
});

class Node extends EventTarget{
 constructor(document,tag="div"){super();this.ownerDocument=document;this.tagName=tag.toUpperCase();this.nodeType=1;this.childNodes=[];this.parentElement=null;this.attributes=new Map();this.dataset={};this.hidden=false;this.inert=false;this.classes=new Set();this.classList={add:(...v)=>v.forEach(x=>this.classes.add(x)),remove:(...v)=>v.forEach(x=>this.classes.delete(x)),contains:v=>this.classes.has(v),toggle:(v,on)=>on?this.classes.add(v):this.classes.delete(v)};}
 get children(){return this.childNodes.filter(n=>n.nodeType===1);}get firstElementChild(){return this.children[0]??null;}get isConnected(){return this===this.ownerDocument.body||Boolean(this.parentElement?.isConnected);}get rows(){return this.tagName==="TABLE"?this.children.flatMap(n=>n.tagName==="TR"?[n]:n.children.filter(c=>c.tagName==="TR")):undefined;}get cells(){return this.tagName==="TR"?this.children.filter(n=>n.tagName==="TH"||n.tagName==="TD"):undefined;}
 set className(v){this.classes=new Set(v.split(/\s+/).filter(Boolean));}get className(){return [...this.classes].join(" ");}set tabIndex(v){this.setAttribute("tabindex",String(v));}get tabIndex(){return Number(this.getAttribute("tabindex"));}
 setAttribute(k,v){this.attributes.set(k,String(v));}getAttribute(k){return this.attributes.get(k)??null;}removeAttribute(k){this.attributes.delete(k);}
 append(...children){for(const child of children){child.remove?.();child.parentElement=this;this.childNodes.push(child);}}appendChild(child){this.append(child);return child;}
 before(child){const parent=this.parentElement,index=parent.childNodes.indexOf(this);child.remove?.();child.parentElement=parent;parent.childNodes.splice(index,0,child);}remove(){if(this.parentElement){const p=this.parentElement; p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentElement=null;}}
 replaceWith(...children){const p=this.parentElement,index=p.childNodes.indexOf(this);this.remove();for(const child of children){child.remove?.();child.parentElement=p;}p.childNodes.splice(index,0,...children);}replaceChildren(...children){for(const child of this.childNodes)child.parentElement=null;this.childNodes=[];this.append(...children);}
 matches(selector){const tag=/^[\w-]+/.exec(selector)?.[0];if(tag&&this.tagName!==tag.toUpperCase())return false;for(const [,name]of selector.matchAll(/\.([\w-]+)/g))if(!this.classes.has(name))return false;for(const [,name,value]of selector.matchAll(/\[data-([\w-]+)(?:="([^"]*)")?\]/g)){const key=name.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());if(!(key in this.dataset)||value!==undefined&&this.dataset[key]!==value)return false;}if(selector.includes('[inert]')&&!this.inert)return false;return true;}
 querySelectorAll(selector){const parts=selector.replace(/^:scope\s*>\s*/,"@>").split(/\s*>\s*/),direct=parts[0]==="@";if(direct)parts.shift();const matches=(node,index)=>node.matches(parts[index])&&(index===0||node.parentElement&&matches(node.parentElement,index-1));const all=[];const visit=node=>{for(const child of node.children){if(matches(child,parts.length-1)&&(!direct||parts.length===1&&child.parentElement===this||parts.length>1)){all.push(child);}visit(child);}};visit(this);return all;}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 contains(node){for(let current=node;current;current=current.parentElement)if(current===this)return true;return false;}closest(selector){for(let n=this;n;n=n.parentElement)if(selector.split(',').some(part=>n.matches(part.trim())))return n;return null;}checkVisibility(){return this.isConnected&&!this.hidden&&(!this.parentElement||this.parentElement.checkVisibility());}
}
function dom(t){const oldDocument=globalThis.document,oldObserver=globalThis.MutationObserver;const observers=[];const document=Object.assign(new EventTarget(),{defaultView:Object.assign(new EventTarget(),{setTimeout,clearTimeout})});document.createElement=tag=>new Node(document,tag);document.createElementNS=(_ns,tag)=>new Node(document,tag);document.body=new Node(document,"body");document.activeElement=null;globalThis.document=document;globalThis.MutationObserver=class{constructor(callback){this.callback=callback;observers.push(this);}observe(){}disconnect(){this.stopped=true;}};t.after(()=>{globalThis.document=oldDocument;globalThis.MutationObserver=oldObserver;});return{document,observers,create:tag=>document.createElement(tag)};}
function ownerFixture(){const d=new EventTarget();const body=new Node(d),container=new Node(d),sourceEl=new Node(d),dom=new Node(d);d.body=body;body.append(container);container.append(sourceEl);sourceEl.append(dom);const f=stateFixture(),view=Object.assign(f.view,{dom,contentDOM:dom}),file={path:"Note.md"},session={originRoot:"vault",text,isReloading:false},tree={},parent={},vault={rootPath:"vault",adapter:{},readOnly:false,getFileByPath:path=>path===file.path?file:null},workspace={sessions:new Map([[file.path,session]]),isChangingLayout:false,isChangingFiles:false};const app={vault,workspace,core:{busy:false},changingVault:false,configuration:{get:()=>undefined}};const owner={file,session,editor:{cm:view,getValue:()=>view.state.sliceDoc()},containerEl:container,sourceEl,isLoaded:true,getMode:()=>"source",getEditingMode:()=>"live-preview"};const leaf={app,workspace,parent,view:owner,id:"leaf",getRoot:()=>tree};workspace.getLeafById=id=>id===leaf.id?leaf:null;const expected={doc:view.state.doc,source:text};const current=api.captureTableOwner(view,leaf,()=>expected);return{...f,view,app,workspace,vault,owner,leaf,session,file,tree,parent,container,sourceEl,dom,current,expected,d};}
for(const change of["vault","root","adapter","file","file-map","session","session-map","session-source","source","doc","owner","registered","parent","tree","mode","editing","closed","detached","hidden","inert","realm","reloading","changing-vault","changing-files","changing-layout","core-busy"]){test("original pane capability retires on "+change,()=>{const f=ownerFixture();assert.equal(f.current(),true);switch(change){case"vault":f.app.vault={...f.vault};break;case"root":f.vault.rootPath="other";break;case"adapter":f.vault.adapter={};break;case"file":f.owner.file={...f.file};break;case"file-map":f.vault.getFileByPath=()=>null;break;case"session":f.owner.session={...f.session};break;case"session-map":f.workspace.sessions.clear();break;case"session-source":f.session.text+="external";break;case"source":f.owner.editor.getValue=()=>"external";break;case"doc":f.view.dispatch({changes:{from:0,insert:"external"}});break;case"owner":f.leaf.view={...f.owner};break;case"registered":f.workspace.getLeafById=()=>null;break;case"parent":f.leaf.parent={};break;case"tree":f.leaf.getRoot=()=>({});break;case"mode":f.owner.getMode=()=>"preview";break;case"editing":f.owner.getEditingMode=()=>"source";break;case"closed":f.owner.isLoaded=false;break;case"detached":f.dom.remove();break;case"hidden":f.sourceEl.hidden=true;break;case"inert":f.dom.inert=true;break;case"realm":f.dom.ownerDocument={};break;case"reloading":f.session.isReloading=true;break;case"changing-vault":f.app.changingVault=true;break;case"changing-files":f.workspace.isChangingFiles=true;break;case"changing-layout":f.workspace.isChangingLayout=true;break;case"core-busy":f.app.core.busy=true;break;}assert.equal(f.current(),false);});}
test("original renderer capture installs only exact rows/cells and disposal restores node identities/listeners while preserving plugin overrides",async t=>{
 const f=dom(t),tableNode=f.create("table"),head=f.create("thead"),body=f.create("tbody");f.document.body.append(tableNode);tableNode.append(head,body);for(const [index,parent]of[head,body].entries()){const row=f.create("tr");parent.append(row);for(let col=0;col<2;col++){const cell=f.create(index?"td":"th"),label=f.create("span");row.append(cell);cell.append(label);}}
 const originals=tableNode.rows.flatMap(row=>row.cells.map(cell=>cell.childNodes[0])),model=table(text),options={view:stateFixture().view,current:()=>false,writable:()=>false,commit:()=>{throw Error("Read-only write");},renderCell:()=>()=>{},onError:error=>{throw error;}};
 const controller=api.RenderedTableAuthoring.capture(tableNode,model,options);assert.ok(controller);assert.equal(tableNode.parentElement.dataset.tableAuthoring,"");assert.equal(tableNode.rows[0].cells[0].dataset.tableCell,"0:0");await Promise.resolve();
 tableNode.rows[0].cells[0].tabIndex=4;tableNode.rows[1].cells[1].dataset.tableCell="plugin";controller.dispose();assert.equal(controller.isDisposed,true);assert.equal(tableNode.parentElement,f.document.body);assert.deepEqual(tableNode.rows.flatMap(row=>row.cells.map(cell=>cell.childNodes[0])),originals);assert.equal(tableNode.rows[0].cells[0].tabIndex,4);assert.equal(tableNode.rows[1].cells[1].dataset.tableCell,"plugin");assert.equal(f.observers[0].stopped,true);controller.dispose();
 const short=f.create("table"),row=f.create("tr");short.append(row);row.append(f.create("td"));f.document.body.append(short);assert.equal(api.RenderedTableAuthoring.capture(short,model,options),null);
});
test("replaced/reparented original table topology revokes its controller and all held synthetic controls stay inert",t=>{
 const f=dom(t),node=f.create("table");f.document.body.append(node);for(let row=0;row<2;row++){const tr=f.create("tr");node.append(tr);for(let col=0;col<2;col++)tr.append(f.create(row?"td":"th"));}let writes=0;const c=api.RenderedTableAuthoring.capture(node,table(text),{view:stateFixture().view,current:()=>true,writable:()=>true,commit:()=>{writes++;return true;},renderCell:()=>()=>{},onError:error=>{throw error;}});assert.ok(c);const held=node.parentElement.children.find(n=>n.dataset.tableAdd==="row");held.dispatchEvent(new Event("click"));assert.equal(writes,0);const foreign=f.create("div");f.document.body.append(foreign);foreign.append(node);f.observers[0].callback([]);assert.equal(c.isDisposed,true);held.dispatchEvent(new Event("click"));assert.equal(writes,0);
});

test("exact cell transitions retain the original LP DOM when CM skips updateDOM, then stale old-widget destruction cannot retire its cell owner",async t=>{
 const env=dom(t),f=ownerFixture(),document=f.d;
 document.defaultView=env.document.defaultView;document.activeElement=null;
 document.createElement=tag=>new Node(document,tag);document.createElementNS=(_ns,tag)=>new Node(document,tag);globalThis.document=document;
 f.app.core.isEnabled=()=>false;
 const context={leaf:f.leaf,path:f.file.path,root:f.vault.rootPath,isCurrent:()=>true};
 const captures=[],readings=[];let mounted,drawn,controlsDisposed=0;
 const originalCapture=api.RenderedTableAuthoring.capture;
 api.RenderedTableAuthoring.capture=(node,source,options)=>{const control={table:node,source,options,isDisposed:false,canAccept(next){return !this.isDisposed&&next.line===this.source.line&&next.rows.length===this.source.rows.length&&next.columns===this.source.columns;},accept(next){this.source=next;return !this.isDisposed;},refresh(){},dispose(){this.isDisposed=true;}};captures.push(control);return control;};
 t.after(()=>{if(mounted&&drawn)mounted.destroy(drawn);api.RenderedTableAuthoring.capture=originalCapture;});
 const nextWidget=()=>{let widget;api.livePreviewDecorations(f.view.state,context).between(0,f.view.state.doc.length,(_from,_to,deco)=>{if(deco.spec.widget?.source?.includes('| H | B |'))widget=deco.spec.widget;});assert.ok(widget,'actual LP table decoration');
  widget.createReading=content=>{const reading={render(source){const section=document.createElement('div');section.className='markdown-preview-section';for(const model of api.tableSources(source)){const node=document.createElement('table');node.dataset.sourceLine=String(model.line);for(let index=0;index<model.rows.length;index++){const row=document.createElement('tr');node.append(row);for(let col=0;col<model.columns;col++)row.append(document.createElement(index?'td':'th'));}section.append(node);}content.replaceChildren(section);},clear(){return Promise.resolve();},whenReady(){return Promise.resolve();}};content.classList.add('markdown-preview-view');readings.push(reading);return reading;};
  widget.bindControls=()=>Object.assign(()=>{controlsDisposed++;},{refresh(){}});return widget;
 };
 mounted=nextWidget();drawn=mounted.toDOM(f.view);f.view.dom.append(drawn);const originalDom=drawn,originalController=captures[0];assert.ok(originalController.options.current());
 const dispatch=f.view.dispatch.bind(f.view);
 f.view.dispatch=spec=>{const previous=mounted,oldDom=drawn;dispatch(spec);
  // This is the documented WidgetType lifecycle fallback: no updateDOM call.
  // A matching old tile is not guaranteed in CM's bounded widget cache.
  mounted=nextWidget();drawn=mounted.toDOM(f.view);previous.destroy(oldDom);f.view.dom.replaceChildren(drawn);f.session.text=f.view.state.sliceDoc();
 };
 const reconcile=()=>{const previous=mounted,oldDom=drawn,doc=f.view.state.doc,selection=f.view.state.selection;mounted=nextWidget();drawn=mounted.toDOM(f.view);previous.destroy(oldDom);f.view.dom.replaceChildren(drawn);assert.equal(drawn,originalDom,'same-snapshot measurement fallback retains the exact original DOM');assert.equal(f.view.state.doc,doc);assert.equal(f.view.state.selection,selection);};
 reconcile();
 const sameInstance=mounted;assert.equal(sameInstance.toDOM(f.view),drawn);sameInstance.destroy(drawn);assert.equal(originalController.isDisposed,false,'a cache miss may redraw the same widget instance before destroying its old tile');
 for(const value of['first|λ','second|😀']){const plan=api.planTableAction(table(f.view.state.sliceDoc()),{kind:'cell',row:1,col:0,text:value});assert.equal(originalController.options.commit(plan,{anchor:0,head:value.length},true),true);
  assert.equal(drawn,originalDom,'the exact original widget DOM survives a real toDOM fallback');assert.equal(captures.length,1,'the original real-cell controller was not recreated');assert.equal(originalController.isDisposed,false);assert.equal(originalController.source.source,plan.result);assert.equal(readings.length,1);assert.equal(controlsDisposed,0);
  reconcile();assert.equal(originalController.isDisposed,false,'acknowledgement/measurement cannot retire the current cell controller');
 }
 const stale=api.planTableAction(table(text),{kind:'cell',row:1,col:0,text:'stale'});assert.equal(originalController.options.commit(stale,{anchor:0,head:0},true),false,'a previous source cannot reuse the DOM bridge');
 const before=f.view.state.sliceDoc();f.view.dispatch({changes:{from:0,insert:'External\r\n'},selection:{anchor:f.view.state.doc.length+9}});
 assert.notEqual(drawn,originalDom,'an unrelated source edit creates a fresh renderer');assert.equal(originalController.isDisposed,true);assert.equal(captures.length,2);assert.equal(f.view.state.sliceDoc(),'External\r\n'+before);
 const externalDom=drawn,externalController=captures[1],structural=api.planTableAction(table(f.view.state.sliceDoc()),{kind:'insert-row',index:2,col:0});
 assert.equal(externalController.options.commit(structural,{anchor:0,head:0},false),true);assert.notEqual(drawn,externalDom,'structural edits rebuild instead of inheriting cell-only DOM');assert.equal(externalController.isDisposed,true);assert.equal(captures.length,3);
 mounted.destroy(drawn);mounted=null;assert.ok(captures.every(control=>control.isDisposed));await Promise.resolve();
});

function metadataFixture(t,secondOwner=false,realControls=false) {
 const env=dom(t),f=ownerFixture(),document=f.d,timers=new Map();let timer=0,closed=false,mounts=[];
 document.defaultView=Object.assign(new EventTarget(),{setTimeout:fn=>{timers.set(++timer,fn);return timer;},clearTimeout:id=>timers.delete(id)});
 document.createElement=tag=>new Node(document,tag);document.createElementNS=(_ns,tag)=>new Node(document,tag);document.activeElement=document.body;globalThis.document=document;
 f.app.core.isEnabled=()=>false;Object.assign(f.owner,{app:f.app,leaf:f.leaf,sourceEditing:false,mode:'source',previewKey:'installed'});Object.setPrototypeOf(f.owner,api.MarkdownView.prototype);
 f.workspace.deferVaultLivePreview=()=>false;f.session.document={version:'before-save'};
 const preview=new Compartment(),context={leaf:f.leaf,path:f.file.path,root:f.vault.rootPath,isCurrent:()=>true},captures=[];
 f.view.dispatch({changes:{from:f.view.state.doc.length,insert:'\r\n\r\n![[Passive.md]]'+(secondOwner?'\r\n\r\n| C | D |\r\n| --- | --- |\r\n| other | row |':'')},annotations:Transaction.addToHistory.of(false)});f.session.text=f.view.state.sliceDoc();
 f.view.dispatch({effects:StateEffect.appendConfig.of(preview.of(api.livePreview(context)))});
 Object.setPrototypeOf(f.owner.editor,api.Editor.prototype);f.owner.editor.previewCompartment=preview;
 const allWidgets=()=>{const result=[];for(const set of f.view.state.facet(EditorView.decorations)){if(typeof set!=='function')set.between(0,f.view.state.doc.length,(_a,_b,d)=>{if(d.spec.widget)result.push(d.spec.widget);});}return result;};
 const originalCapture=api.RenderedTableAuthoring.capture;
 api.RenderedTableAuthoring.capture=(node,source,options)=>{if(realControls){const controller=originalCapture(node,source,options);if(controller)captures.push(controller);return controller;}const input=document.createElement('div');input.dataset.tableInput='';node.rows[1].cells[0].append(input);const child={dom:input,contentDOM:input,state:EditorState.create({doc:'old'}),destroyed:false};
  const c={table:node,source,options,child,isDisposed:false,editing:captures.length===0,menuOpen:false,get isEditing(){return this.editing&&!this.isDisposed&&input.isConnected&&options.current()&&options.writable();},get hasActiveInteraction(){return this.isEditing||this.menuOpen&&!this.isDisposed&&options.current()&&options.writable();},ownsEditingFocus(focus){return this.isEditing&&focus.editing!==false&&focus.source===this.source.source.replaceAll('\r\n','\n')&&focus.line===this.source.line&&focus.from===api.rawTableOffset(this.source.source,this.source.from)&&focus.to===api.rawTableOffset(this.source.source,this.source.to)&&focus.row===1&&focus.col===0;},canAccept(next){return !this.isDisposed&&next.line===this.source.line&&next.rows.length===this.source.rows.length&&next.columns===this.source.columns;},accept(next){this.source=next;return !this.isDisposed;},refresh(){},dispose(){this.isDisposed=true;child.destroyed=true;input.remove();},finish(){this.editing=false;input.remove();options.onEditingEnd?.();}};captures.push(c);return c;};
 const nextWidgets=()=>allWidgets().filter(w=>w.source?.includes('| H | B |')||w.source?.includes('| C | D |')).map(widget=>{
  widget.createReading=content=>({render(source){const section=document.createElement('div');section.className='markdown-preview-section';for(const model of api.tableSources(source)){const node=document.createElement('table');node.dataset.sourceLine=String(model.line);for(let row=0;row<model.rows.length;row++){const tr=document.createElement('tr');node.append(tr);for(let col=0;col<model.columns;col++)tr.append(document.createElement(row?'td':'th'));}section.append(node);}content.replaceChildren(section);content.classList.add('markdown-preview-view');},clear(){return Promise.resolve();},whenReady(){return Promise.resolve();}});
  widget.bindControls=()=>Object.assign(()=>{},{refresh(){}});return widget;});
 mounts=nextWidgets().map(widget=>({widget,dom:widget.toDOM(f.view)}));assert.equal(mounts.length,secondOwner?2:1);f.view.dom.append(...mounts.map(m=>m.dom));
 const initial=api.tableSources(f.view.state.sliceDoc())[0],position=api.rawTableOffset(initial.source,initial.rows[1].cells[0].from+1);
 f.view.dispatch({effects:api.tableFocusEffect.of({source:f.view.state.doc.toString(),from:api.rawTableOffset(initial.source,initial.from),to:api.rawTableOffset(initial.source,initial.to),line:initial.line,row:1,col:0,anchor:0,head:0}),selection:{anchor:position}});
 document.activeElement=realControls?document.body:captures[0].child.contentDOM;
 const dispatch=f.view.dispatch.bind(f.view),events=[];
 f.view.dispatch=spec=>{const transaction=spec.startState?spec:f.view.state.update(spec),old=mounts;dispatch(transaction);
  // A real Compartment replacement removes its field/widgets BEFORE building
  // replacement DOM. This is distinct from the C1 cache-miss ordering above.
  if(transaction.reconfigured){events.push('destroy-before-create');for(const m of old){m.widget.destroy(m.dom);m.dom.remove();}mounts=[];}
  mounts=nextWidgets().map((widget,index)=>{const previous=mounts[index];if(previous&&(widget===previous.widget||widget.eq(previous.widget)||widget.updateDOM(previous.dom,f.view)))return{widget,dom:previous.dom};const node=widget.toDOM(f.view);previous?.widget.destroy(previous.dom);return{widget,dom:node};});f.view.dom.replaceChildren(...mounts.map(m=>m.dom));
  f.session.text=f.view.state.sliceDoc();};
 const close=()=>{if(closed)return;closed=true;for(const m of mounts)m.widget.destroy(m.dom);api.RenderedTableAuthoring.capture=originalCapture;};t.after(close);
 return{...f,context,preview,document,captures,allWidgets,events,timers,close,get drawn(){return mounts[0].dom;},get drawnOwners(){return mounts.map(m=>m.dom);},refresh(){f.owner.refreshVaultLivePreview();},flush(){for(const [id,fn]of[...timers]){timers.delete(id);fn();}},event(type,properties={}){const event=new Event(type);for(const [key,value]of Object.entries(properties))Object.defineProperty(event,key,{value});document.dispatchEvent(event);},get control(){return captures[0];}};
}

test('actual routine metadata acknowledgement retains the active child through LP refresh while passive widgets refresh',t=>{
 const f=metadataFixture(t),control=f.control,input=control.child.contentDOM,dom=f.drawn,passive=f.allWidgets().find(w=>w.source==='![[Passive.md]]');
 const plan=api.planTableAction(table(f.view.state.sliceDoc()),{kind:'cell',row:1,col:0,text:'λ😀|ack'});assert.equal(control.options.commit(plan,{anchor:1,head:2},true),true);
 const before=f.view.state,source=f.view.state.sliceDoc();f.refresh();f.session.document={version:'saved-after-event'};
 assert.equal(f.drawn,dom,'the literal active rendered owner survives metadata, not a reentered replacement');assert.equal(f.control.child.contentDOM,input);assert.equal(input.isConnected,true);assert.equal(control.isDisposed,false);assert.equal(f.document.activeElement,input);
 assert.equal(f.view.state.doc,before.doc);assert.ok(f.view.state.selection.eq(before.selection));assert.equal(f.view.state.sliceDoc(),source);assert.equal(undoDepth(f.view.state),1);assert.equal(f.captures.length,1);assert.deepEqual(f.events,[]);
 assert.equal(passive.eq(f.allWidgets().find(w=>w.source==='![[Passive.md]]')),false,'passive embeds are refreshed');
 f.view.dispatch({effects:api.tableFocusEffect.of(f.view.state.field(api.tableFocusState))});assert.equal(f.drawn,dom,'retention survives the next exact-source parent update');
});

test('mounted LP controls present actual permission before loading, visibility and source synchronization become current',async t=>{
 const f=metadataFixture(t,false,true),control=f.control,shell=control.table.parentElement.parentElement,source=f.view.state.sliceDoc(),doc=f.view.state.doc;
 f.owner.isLoaded=false;f.sourceEl.hidden=true;f.session.text='pending source synchronization';await Promise.resolve();await Promise.resolve();
 assert.equal(shell.classList.contains('is-readonly'),false,'transient mount readiness must not latch a false readonly presentation');
 for(const button of [control.rowButton,control.columnButton])assert.equal(button.getAttribute('aria-disabled'),'false');
 const action={kind:'cell',row:1,col:0,text:'ready λ|value'};
 assert.equal(control.apply(action),false);assert.equal(f.view.state.doc,doc);assert.equal(undoDepth(f.view.state),0);
 f.owner.isLoaded=true;assert.equal(control.apply(action),false,'hidden source still cannot write');
 f.sourceEl.hidden=false;assert.equal(control.apply(action),false,'a source/session lag still cannot write');
 f.session.text=source;assert.equal(control.options.current(),true);assert.equal(shell.classList.contains('is-readonly'),false,'no polling, refresh or reentry is required');
 const expected=api.planTableAction(table(source),action).result;assert.equal(control.apply(action),true);assert.equal(f.view.state.sliceDoc(),expected);assert.equal(undoDepth(f.view.state),1);
 assert.equal(undo(f.view),true);assert.equal(f.view.state.sliceDoc(),source);assert.equal(undoDepth(f.view.state),0);f.close();
});

for(const barrier of ['vault-readonly','cm-readonly','cm-noneditable','replaced-vault','changed-root'])test('actual LP permission presentation hides and refuses '+barrier,async t=>{
 const f=metadataFixture(t,false,true),control=f.control,shell=control.table.parentElement.parentElement,doc=f.view.state.doc;
 if(barrier==='vault-readonly')f.vault.readOnly=true;
 else if(barrier==='cm-readonly')f.view.dispatch({effects:f.readonly.reconfigure(EditorState.readOnly.of(true))});
 else if(barrier==='cm-noneditable')f.view.dispatch({effects:f.editable.reconfigure(EditorView.editable.of(false))});
 else if(barrier==='replaced-vault')f.app.vault={...f.vault};
 else f.vault.rootPath='other-vault';
 await Promise.resolve();await Promise.resolve();
 const current=f.captures.at(-1);assert.ok(current);assert.equal(current.table.parentElement.parentElement.classList.contains('is-readonly'),true);
 for(const button of [current.rowButton,current.columnButton])assert.equal(button.getAttribute('aria-disabled'),'true');
 assert.equal(current.apply({kind:'cell',row:1,col:0,text:'DENIED'}),false);assert.equal(control.apply({kind:'cell',row:1,col:0,text:'HELD'}),false);
 assert.equal(f.view.state.doc,doc);assert.equal(undoDepth(f.view.state),0);if(!control.isDisposed)assert.equal(shell.classList.contains('is-readonly'),true);f.close();
});

test('closed original LP permission owner cannot revive controls or accept a held source action',async t=>{
 const f=metadataFixture(t,false,true),control=f.control,doc=f.view.state.doc;f.close();await Promise.resolve();await Promise.resolve();
 assert.equal(control.isDisposed,true);control.refresh();assert.equal(control.apply({kind:'cell',row:1,col:0,text:'HELD'}),false);assert.equal(f.view.state.doc,doc);assert.equal(undoDepth(f.view.state),0);
});

test('generic Compartment replacement and readonly reconfiguration still retire the active cell before recreation',t=>{
 const f=metadataFixture(t),control=f.control,original=f.drawn;f.view.dispatch({effects:f.readonly.reconfigure(EditorState.readOnly.of(true))});
 assert.notEqual(f.drawn,original);assert.equal(control.isDisposed,true);assert.equal(control.child.contentDOM.isConnected,false);assert.deepEqual(f.events,['destroy-before-create']);
});

test('finishing for a sibling pointer gesture defers metadata until its completed click without reopening cell focus',t=>{
 const f=metadataFixture(t),dom=f.drawn;f.refresh();f.event('pointerdown',{button:0});f.control.finish();f.flush();assert.equal(f.drawn,dom);assert.equal(f.timers.size,0);
 f.refresh();assert.equal(f.drawn,dom,'a parent update during pointerdown retains the original sibling controls');f.event('pointerup',{button:0});f.flush();assert.equal(f.drawn,dom);
 let originalTargetConnected=false;const target=f.document.createElement('a');dom.append(target);target.addEventListener('click',()=>{originalTargetConnected=target.isConnected;});target.dispatchEvent(new Event('click'));f.event('click',{button:0});assert.equal(originalTargetConnected,true);assert.equal(f.drawn,dom);
 f.flush();assert.notEqual(f.drawn,dom);assert.equal(f.view.state.field(api.tableFocusState)?.editing,false,'passive refresh cannot reopen stale cell focus');
});

test('context menus and changed key casing release pending metadata only after the owned interaction completes',t=>{
 const f=metadataFixture(t),dom=f.drawn;f.refresh();f.event('pointerdown',{button:2});f.control.finish();f.control.menuOpen=true;f.event('contextmenu',{button:2});f.flush();assert.equal(f.drawn,dom);f.event('pointerup',{button:2});f.flush();assert.equal(f.drawn,dom,'a live owned menu holds its callback owner');
 f.event('keydown',{key:'A',code:'KeyA'});f.control.menuOpen=false;f.control.options.onEditingEnd();f.flush();assert.equal(f.drawn,dom);f.event('keyup',{key:'a',code:'KeyA'});f.flush();assert.notEqual(f.drawn,dom);
});

test('a retained menu in another rendered owner cannot reopen the finished original cell',t=>{
 const f=metadataFixture(t,true),original=f.drawn,other=f.drawnOwners[1],control=f.control,menu=f.captures[1];menu.menuOpen=true;f.refresh();assert.equal(f.drawn,original);assert.equal(f.drawnOwners[1],other);
 control.finish();f.refresh();assert.notEqual(f.drawn,original,'finished owner refreshes normally');assert.equal(f.drawnOwners[1],other,'other owned menu stays live');assert.equal(menu.isDisposed,false);
 assert.equal(f.view.state.field(api.tableFocusState)?.editing,false,'only the original active child can retain editing intent');assert.ok(f.captures.filter(c=>!c.isDisposed).every(c=>!c.isEditing));f.flush();assert.equal(menu.isDisposed,false);
});

test('actual Menu activation hides before its deferred source callback without a pending refresh retiring that callback owner',async t=>{
 const f=metadataFixture(t),control=f.control,dom=f.drawn;f.refresh();control.finish();control.menuOpen=true;f.flush();assert.equal(f.drawn,dom);
 const plan=api.planTableAction(table(f.view.state.sliceDoc()),{kind:'insert-row',index:2,col:0});let accepted=false,callbackRan=false;
 const menu={ancestorsEligible:()=>true,rootMenu(){return this;},hide(){control.menuOpen=false;control.options.onEditingEnd();return this;}};
 api.Menu.prototype.activate.call(menu,{submenu:null,dom:{disabled:false},callback(){callbackRan=true;assert.equal(f.drawn,dom,'the real hide-before-action microtask retains its original callback owner');accepted=control.options.commit(plan,{anchor:0,head:0},false);}},new Event('click'));
 assert.equal(callbackRan,false);assert.equal(f.drawn,dom);await Promise.resolve();assert.equal(callbackRan,true);assert.equal(accepted,true);assert.equal(f.view.state.sliceDoc(),plan.result);assert.equal(undoDepth(f.view.state),1);f.flush();assert.equal(f.view.state.sliceDoc(),plan.result);
});

test('pending metadata retires with the original owner and cannot dispatch after disposal',t=>{
 const f=metadataFixture(t);f.refresh();f.control.finish();assert.equal(f.timers.size,1);const state=f.view.state;f.close();f.flush();f.event('click');f.event('keyup',{key:'a',code:'KeyA'});assert.equal(f.view.state,state);assert.equal(f.timers.size,0);assert.equal(f.control.isDisposed,true);
});

test('external source changes rebuild instead of inheriting active metadata retention',t=>{
 const f=metadataFixture(t),control=f.control,dom=f.drawn;f.refresh();f.view.dispatch({changes:{from:0,insert:'External\r\n'},selection:{anchor:f.view.state.doc.length+9}});assert.notEqual(f.drawn,dom);assert.equal(control.isDisposed,true);assert.equal(control.child.destroyed,true);
});

test('a first metadata refresh after right-pointer blur retains the original target across separately yielded down and context-menu phases',async t=>{
 const f=metadataFixture(t,true),dom=f.drawn,other=f.drawnOwners[1],control=f.control,cell=control.table.rows[1].cells[1],code=f.document.createElement('code');cell.append(code);
 const before=f.view.state;f.event('pointerdown',{button:2,target:code});f.event('mousedown',{button:2,target:code});control.finish();f.document.activeElement=cell;
 await new Promise(setImmediate);f.refresh();f.flush();assert.equal(f.drawn===dom,true,'the FIRST acknowledgement after native blur cannot replace a held original target');assert.equal(code.isConnected,true);assert.notEqual(f.drawnOwners[1],other,'unrelated passive owner still refreshes');
 f.view.dispatch({selection:f.view.state.selection});await new Promise(setImmediate);assert.equal(f.drawn===dom,true);f.event('pointerup',{button:2,target:code});f.event('mouseup',{button:2,target:code});f.flush();assert.equal(code.isConnected,true,'mouseup alone cannot release a target before contextmenu');
 await new Promise(setImmediate);f.event('contextmenu',{button:2,target:code});control.menuOpen=true;f.flush();assert.equal(f.drawn===dom,true,'the actual menu handler can keep its callback owner after contextmenu capture');
 control.menuOpen=false;control.options.onEditingEnd();f.flush();assert.notEqual(f.drawn,dom);assert.equal(f.view.state.doc,before.doc);assert.ok(f.view.state.selection.eq(before.selection));assert.equal(undoDepth(f.view.state),0);assert.equal(f.view.state.field(api.tableFocusState)?.editing,false);
});

test('a pointer outside an idle table cannot make a first metadata refresh retain unrelated passive table owners',async t=>{
 const f=metadataFixture(t,true),dom=f.drawn,other=f.drawnOwners[1];f.control.finish();f.event('pointerdown',{button:2,target:f.document.body});await new Promise(setImmediate);f.refresh();f.flush();assert.notEqual(f.drawn,dom);assert.notEqual(f.drawnOwners[1],other);assert.equal(undoDepth(f.view.state),0);
});

async function blurGeometryFixture(t){
 const env=dom(t),document=env.document,parent=stateFixture(),handlers=new WeakMap(),timers=new Map();let id=0,current=true,closed=false,child;
 const track=target=>{const add=target.addEventListener.bind(target);target.addEventListener=(type,listener,options)=>{const list=handlers.get(target)??[];list.push({type,listener,signal:options?.signal});handlers.set(target,list);return add(type,listener,options);};return target;};
 track(document);track(document.defaultView);const create=document.createElement;document.createElement=tag=>track(create(tag));
 document.defaultView.setTimeout=(fn,delay)=>{timers.set(++id,{fn,delay});return id;};document.defaultView.clearTimeout=key=>timers.delete(key);
 const previousFactory=globalThis.__tableChildConstructionFixture,previousShow=api.Menu.prototype.showAtMouseEvent;
 class Child{constructor(options){this.state=options.state;this.dom=document.createElement('div');this.contentDOM=document.createElement('div');this.dom.append(this.contentDOM);options.parent.append(this.dom);this.destroyed=false;child=this;}focus(){document.activeElement=this.contentDOM;}destroy(){this.destroyed=true;this.dom.remove();}}
 globalThis.__tableChildConstructionFixture=Child;api.Menu.prototype.showAtMouseEvent=function(){return this;};
 const tableNode=document.createElement('table');document.body.append(tableNode);for(let row=0;row<2;row++){const tr=document.createElement('tr');tableNode.append(tr);for(let col=0;col<2;col++){const td=document.createElement(row?'td':'th');td.append(document.createElement(row&&col?'code':'span'));tr.append(td);}}
 const expected=parent.view.state.doc,source=parent.view.state.sliceDoc(),model=table(source),options={view:parent.view,current:()=>current&&parent.view.state.doc===expected&&parent.view.state.sliceDoc()===source,writable:()=>options.current()&&!parent.view.state.readOnly&&parent.view.state.facet(EditorView.editable),commit(plan,selection){if(!options.current()||!options.writable())return false;const transaction=api.tableTransaction(parent.view,plan,selection);if(!transaction)return false;parent.view.dispatch(transaction);return parent.view.state.sliceDoc()===plan.result;},renderCell:()=>()=>{},onError:error=>{throw error;}};
 const control=api.RenderedTableAuthoring.capture(tableNode,model,options);assert.ok(control);await Promise.resolve();control.edit(control.cells[1][0],true);assert.ok(child);const host=child.dom.parentElement,right=tableNode.rows[1].cells[1],code=right.querySelector('code');
 const send=(target,type,properties={})=>{const event={type,target:code,isTrusted:true,isPrimary:true,pointerId:7,button:2,defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){},...properties};for(const entry of handlers.get(target)??[])if(entry.type===type&&!entry.signal?.aborted)entry.listener.call(target,event);return event;};
 const down=()=>{send(right,'pointerdown');send(right,'mousedown');};
 const blur=(target=document.body)=>{document.activeElement=target;host.dispatchEvent(new Event('focusout'));};
 const close=()=>{if(closed)return;closed=true;control.dispose();globalThis.__tableChildConstructionFixture=previousFactory;api.Menu.prototype.showAtMouseEvent=previousShow;};t.after(close);
 return{...env,parent,control,child,host,right,code,source,options,timers,send,down,blur,close,revoke(){current=false;},flush(){for(const [key,record]of[...timers]){timers.delete(key);record.fn();}}};
}

test('the actual queued focusout keeps the original adjacent editor through yielded right-down/up/contextmenu, then a real Column callback makes one source Undo',async t=>{
 const f=await blurGeometryFixture(t),doc=f.parent.view.state.doc;f.down();f.blur();await new Promise(setImmediate);
 assert.equal(f.child.dom.isConnected,true,'blur must not remove the neighboring editor and shrink the auto-layout column while right mouse is held');assert.equal(f.child.destroyed,false);
 f.send(f.document,'pointerup',{pointerId:99});await new Promise(setImmediate);assert.equal(f.child.dom.isConnected,true,'another pointer cannot complete the owned gesture');
 f.send(f.document,'pointerup');await new Promise(setImmediate);assert.equal(f.child.dom.isConnected,true,'mouseup can precede contextmenu in a separate task');assert.equal(f.parent.view.state.doc,doc);assert.equal(undoDepth(f.parent.view.state),0);
 f.send(f.document,'auxclick',{button:2});await new Promise(setImmediate);assert.equal(f.child.destroyed,false,'right auxclick precedes contextmenu and is not the terminal phase of this owned gesture');assert.equal(f.child.dom.isConnected,true);assert.equal(f.parent.view.state.doc,doc);
 f.send(f.document,'contextmenu');await Promise.resolve();assert.equal(f.child.destroyed,false,'a native capture-listener checkpoint must not finish before the target callback');f.send(f.right,'contextmenu');assert.equal(f.child.destroyed,true,'explicit menu handling can finish only after the original target received contextmenu');
 const column=f.control.menu.entries.find(item=>item.dom.dataset.menuTitle==='Column'),remove=column.submenu.entries.find(item=>item.dom.dataset.menuTitle==='Delete column');assert.ok(remove?.callback);
 const expected=api.planTableAction(table(f.source),{kind:'delete-column',index:1,row:1}).result;remove.callback({isTrusted:true});assert.equal(f.parent.view.state.sliceDoc(),expected);assert.equal(undoDepth(f.parent.view.state),1);assert.equal(undo(f.parent.view),true);assert.equal(f.parent.view.state.sliceDoc(),f.source);await Promise.resolve();f.flush();
});

test('a right pointer outside the original table keeps ordinary queued focusout teardown',async t=>{
 const f=await blurGeometryFixture(t);f.send(f.document,'pointerdown',{target:f.document.body});f.blur();await new Promise(setImmediate);assert.equal(f.child.destroyed,true);assert.equal(f.parent.view.state.sliceDoc(),f.source);assert.equal(undoDepth(f.parent.view.state),0);
});

test('a true foreign focus target releases only the held original blurred child without refocusing',async t=>{
 const f=await blurGeometryFixture(t),foreign=f.document.createElement('input');f.document.body.append(foreign);f.down();f.blur();await Promise.resolve();assert.equal(f.child.destroyed,false);f.document.activeElement=foreign;f.send(f.document,'focusin',{target:foreign});assert.equal(f.child.destroyed,true);assert.equal(f.document.activeElement,foreign);assert.equal(undoDepth(f.parent.view.state),0);
});

for(const type of ['pointercancel','dragend'])test('the owned '+type+' completion releases deferred blur without changing source',async t=>{
 const f=await blurGeometryFixture(t);f.down();f.blur();await Promise.resolve();assert.equal(f.child.destroyed,false);f.send(f.document,type);await Promise.resolve();f.flush();assert.equal(f.child.destroyed,true);assert.equal(f.parent.view.state.sliceDoc(),f.source);assert.equal(undoDepth(f.parent.view.state),0);
});

for(const change of ['readonly','source','owner'])test('held blur cannot survive '+change+' invalidation',async t=>{
 const f=await blurGeometryFixture(t);f.down();f.blur();await Promise.resolve();assert.equal(f.child.destroyed,false);
 if(change==='readonly')f.parent.view.dispatch({effects:f.parent.readonly.reconfigure(EditorState.readOnly.of(true))});else if(change==='source')f.parent.view.dispatch({changes:{from:0,insert:'External'}});else f.revoke();
 const before=f.parent.view.state;f.control.refresh();assert.equal(f.child.destroyed,true);f.send(f.document,'contextmenu');await Promise.resolve();f.flush();assert.equal(f.parent.view.state,before);
});

test('disposing a held blur cancels its original-window timeout and all late gesture callbacks',async t=>{
 const f=await blurGeometryFixture(t);f.down();f.blur();await Promise.resolve();f.send(f.document,'pointerup');f.send(f.document,'pointerup');assert.equal(f.timers.size,1,'repeated release cannot leave an untracked timeout');const before=f.parent.view.state;f.close();assert.equal(f.timers.size,0);f.send(f.document,'contextmenu');f.flush();await Promise.resolve();assert.equal(f.child.destroyed,true);assert.equal(f.parent.view.state,before);
});

test('a lost post-release contextmenu has a bounded cleanup without expiring a physically held pointer',async t=>{
 const f=await blurGeometryFixture(t);f.down();f.blur();await new Promise(setImmediate);assert.equal(f.child.destroyed,false);assert.equal(f.timers.size,0);f.send(f.document,'pointerup');assert.ok([...f.timers.values()].some(record=>record.delay===250));f.flush();assert.equal(f.child.destroyed,true);assert.equal(undoDepth(f.parent.view.state),0);
});

async function realMetadataMenuFixture(t){
 let reconcile=()=>{},shown=0;const previousFactory=globalThis.__tableChildConstructionFixture,previousShow=api.Menu.prototype.showAtMouseEvent;
 class Child{constructor(options){this.state=options.state;this.document=options.parent.ownerDocument;this.dom=this.document.createElement('div');this.contentDOM=this.document.createElement('div');this.dom.append(this.contentDOM);options.parent.append(this.dom);}focus(){this.document.activeElement=this.contentDOM;}destroy(){this.dom.remove();this.document.activeElement=this.document.body;const callback=reconcile;reconcile=()=>{};callback();}}
 globalThis.__tableChildConstructionFixture=Child;api.Menu.prototype.showAtMouseEvent=function(){shown++;return this;};t.after(()=>{reconcile=()=>{};globalThis.__tableChildConstructionFixture=previousFactory;api.Menu.prototype.showAtMouseEvent=previousShow;});
 const f=metadataFixture(t,false,true);await Promise.resolve();assert.ok(f.control.active,'the real renderer-owned controller entered its original child');f.onDestroy=callback=>{reconcile=callback;};Object.defineProperty(f,'shown',{get:()=>shown});return f;
}

test('a real owned menu claims an older retained LP widget before child teardown synchronously reconciles presentation',async t=>{
 const f=await realMetadataMenuFixture(t),control=f.control,original=f.drawn;f.refresh();assert.equal(f.drawn,original);const state=f.view.state;
 f.onDestroy(()=>f.view.dispatch({selection:f.view.state.selection}));control.showMenu(control.cells[1][1],{clientX:10,clientY:10},'col');
 assert.equal(f.drawn===original,true,'menu ownership must bridge active-child destruction and the newer metadata revision');assert.equal(control.isDisposed,false);assert.equal(f.shown,1);assert.equal(f.view.state.doc,state.doc);assert.equal(undoDepth(f.view.state),0);
 const remove=control.menu.entries.find(item=>item.dom.dataset.menuTitle==='Delete column'),plan=api.planTableAction(table(f.view.state.sliceDoc()),{kind:'delete-column',index:1,row:1});assert.ok(remove?.callback);remove.callback({isTrusted:true});assert.equal(f.view.state.sliceDoc(),plan.result);assert.equal(undoDepth(f.view.state),1);assert.equal(undo(f.view),true);assert.equal(f.view.state.sliceDoc(),state.sliceDoc());
});

test('menu handoff refuses readonly retirement during child teardown instead of showing a stale new menu',async t=>{
 const f=await realMetadataMenuFixture(t),control=f.control,source=f.view.state.sliceDoc();f.refresh();f.onDestroy(()=>f.view.dispatch({effects:f.readonly.reconfigure(EditorState.readOnly.of(true))}));control.showMenu(control.cells[1][1],{clientX:10,clientY:10},'col');
 assert.equal(control.isDisposed,true);assert.equal(f.shown,0,'a retired controller cannot resurrect a newly claimed menu');assert.equal(control.menu,null);assert.equal(f.view.state.sliceDoc(),source);assert.equal(undoDepth(f.view.state),0);
});

