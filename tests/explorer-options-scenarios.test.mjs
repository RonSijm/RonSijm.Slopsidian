import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {Script,createContext} from 'node:vm';
import {parser} from '@lezer/javascript';
import {explorerOptionsStateExpression,openExplorerOptions,explorerOwnHit,chooseExplorerSort,openSidebarPaneMenu} from '../tools/explorer-options-scenarios.mjs';
const modules=['file-explorer','file-selection','explorer-move','explorer-rename','explorer-trash','explorer-removal-choices','explorer-drop','crosspane-drop','bulk-system-trash','trash-recovery','mixed-trash-recovery'];
const expressionCounts=[90,99,91,84,59,73,70,94,73,82,35];
const selector='[data-file-explorer="actual-files"]';
function page(open=false,{kind='ellipsis',sidebar=false}={}){
 const f={id:'actual-files',open,kind,sidebar,sortOrder:'alphabetical',selection:'false',registered:true,blocked:false,keyboardSteps:2,afterInput:()=>{},trace:[],roots:[],sortIndex:0},document={activeElement:null};
 const source={saved:{text:'Exact source'},history:{entries:['original']}};
 const viewContainer={isConnected:true},control={ownerDocument:document,isConnected:true,disabled:false,checkVisibility:()=>f.kind==='ellipsis',closest:()=>viewContainer,scrollIntoView(){},contains:hit=>hit===control,getBoundingClientRect:()=>({x:10,y:20,width:80,height:24})};
 const tab={...control,checkVisibility:()=>true,closest:()=>null,contains:hit=>hit===tab};
 const sort={disabled:false},tree={getAttribute:()=>f.selection};
 const root={dataset:{fileExplorer:f.id},isConnected:true,ownerDocument:document,hidden:false,checkVisibility:()=>true,closest:()=>null,querySelector:value=>value.includes('role=tree')?tree:value.includes('data-explorer-action')&&value.includes('sort')?sort:null};f.roots=[root];f.headerButtons=[control];
 const view={getViewType:()=> 'file-explorer',contentEl:root,containerEl:viewContainer,isLoaded:true,sourceRoot:'Current vault',headerEl:{querySelectorAll:()=>f.headerButtons},getState:()=>({sortOrder:f.sortOrder})};
 const leaf={view,tabHeaderEl:tab},app={vault:{rootPath:'Current vault'},changingVault:false,core:{busy:false,isEnabled:()=>true},workspace:{layoutReady:true,isChangingLayout:false,isChangingFiles:false,getLeafById:id=>f.registered&&id===f.id?leaf:null},sidebars:{views:new Map([['file-explorer',{tab,panel:root,onPaneMenu(){}}]])},...source};
 const menu={get dataset(){return f.sidebar?{sidebarPaneMenu:'file-explorer'}:f.open==='sort'?{explorerSortMenu:f.id}:f.kind==='tab'?{tabMenu:f.id}:{paneMenu:f.id}},querySelector:()=>({getAttribute:()=>f.badCheck?'true':f.selection})};
 const activeControl=()=>f.kind==='tab'||f.sidebar?tab:control;
 document.querySelectorAll=value=>value===selector?f.roots:value==='.menu'?f.open?[menu]:[]:[];
 document.querySelector=value=>{
  if(value===selector)return root;if(value==='.menu')return f.open?menu:null;
  if(value.includes('data-explorer-sort-menu'))return f.open==='sort'?menu:null;
  if(value.includes('data-explorer-action="sort"'))return sort;
  if(value.includes('data-tab-id')||value.includes('data-sidebar-view'))return tab;
  if(value.includes('data-workspace-action'))return control;throw Error('Unexpected input query '+value);
 };
 document.elementFromPoint=()=>f.overlay??activeControl();
 const context=createContext({document,app,JSON,Boolean});const evaluate=expression=>new Script(expression).runInContext(context);
 const tools={report:{checks:[]},async evaluate(expression){f.trace.push('evaluate');return evaluate(expression)},async wait(expression){f.trace.push('wait');assert.equal(evaluate(expression),true,'The real requested menu/state must be ready')},
  async click(value){f.trace.push(['click',value]);if(value.includes('data-explorer-sort=')){f.sortOrder=JSON.parse(/data-explorer-sort=("[^"]+")/.exec(value)[1]);f.open=false}else if(value===selector+' [data-explorer-action="sort"]'){if(!f.blocked)f.open='sort'}else{assert.ok(value.includes('data-workspace-action'));if(!f.blocked)f.open=true;document.activeElement=control}f.afterInput()},
  async press(key,code,number,modifiers=0){f.trace.push(['key',key,code,number,modifiers]);if(key==='Tab'){assert.equal(modifiers,f.sortFocus?0:8);if(--f.keyboardSteps<=0)document.activeElement=f.sortFocus?sort:activeControl()}else if(key==='Escape')f.open=false;else if(key===' '||key==='F10'){assert.equal(document.activeElement,f.sortFocus?sort:activeControl());if(!f.blocked)f.open=f.sortFocus?'sort':true}else if(key==='Home')f.sortIndex=0;else if(key==='ArrowDown')f.sortIndex++;else if(key==='Enter'){f.sortOrder=['alphabetical','alphabeticalReverse','byModifiedTime','byModifiedTimeReverse','byCreatedTime','byCreatedTimeReverse'][f.sortIndex];f.open=false}else throw Error('Unexpected key '+key);f.afterInput()},
  async command(method,parameters){f.trace.push([method,parameters]);assert.equal(method,'Input.dispatchMouseEvent');if(parameters.type==='mouseReleased'){if(!f.blocked)f.open=true;document.activeElement=activeControl();f.afterInput()}},
 };
 Object.assign(f,{document,control,tab,root,view,viewContainer,leaf,sort,tree,app,source,tools,evaluate});return f;
}

test('Pane state expressions compile arbitrary selectors and observe exact live owners and renderer menus',()=>{
 for(const value of[selector,'quotes \\" λ','one\nline','backtick '+String.fromCharCode(96,32,36)+'{literal}','\u0000'])assert.doesNotThrow(()=>new Script(explorerOptionsStateExpression(value)));
 for(const kind of['ellipsis','tab'])for(const open of[false,true]){const f=page(open,{kind}),state=f.evaluate(explorerOptionsStateExpression(selector));assert.equal(state.ready,true);assert.equal(state.open,open);assert.equal(state.kind,kind);assert.equal(state.id,f.id);assert.equal(state.selectionMode,'false');assert.equal(state.sortEnabled,true)}
});
test('An ellipsis opens once through trusted input and an already open menu needs no input or source/history changes',async()=>{
 for(const open of[false,true]){const f=page(open),receipt=await openExplorerOptions(f.tools,selector);assert.equal(receipt.alreadyOpen,open);assert.equal(receipt.after.open,true);assert.equal(f.trace.filter(value=>Array.isArray(value)&&value[0]==='click').length,open?0:1);assert.equal(f.tools.report.explorerOptionsInteractions.length,1);assert.equal(f.app.saved,f.source.saved);assert.equal(f.app.history,f.source.history)}
});
test('Keyboard mode uses bounded reverse Tab and Space or Shift F10 for the actual owned control',async()=>{
 for(const kind of['ellipsis','tab']){const f=page(false,{kind}),receipt=await openExplorerOptions(f.tools,selector,{input:'keyboard'});assert.equal(receipt.tabs,2);assert.equal(f.trace.some(value=>Array.isArray(value)&&value[0]==='click'),false);assert.ok(f.trace.some(value=>Array.isArray(value)&&value[0]==='key'&&value[1]===(kind==='tab'?'F10':' ')));assert.equal(f.app.history,f.source.history)}
});
test('Keyboard traversal accommodates an expanded file tree while keeping a document-sized hard bound',async()=>{
 const f=page(false,{kind:'tab',sidebar:true}),query=f.document.querySelectorAll;f.keyboardSteps=41;
 f.document.querySelectorAll=value=>value.startsWith('button,input,select')?Array(48).fill(f.control):query(value);
 await openSidebarPaneMenu(f.tools,'file-explorer',{input:'keyboard'});
 assert.deepEqual(f.tools.report.paneMenuKeyboardTraversal,[{id:'file-explorer',modifiers:8,tabs:41,limit:49,reached:true}]);
 const blocked=page(false,{kind:'tab',sidebar:true}),blockedQuery=blocked.document.querySelectorAll;blocked.keyboardSteps=Infinity;
 blocked.document.querySelectorAll=value=>value.startsWith('button,input,select')?Array(1000).fill(blocked.control):blockedQuery(value);
 await assert.rejects(openSidebarPaneMenu(blocked.tools,'file-explorer',{input:'keyboard'}),/within 512 steps/);
 assert.equal(blocked.trace.filter(value=>Array.isArray(value)&&value[1]==='Tab').length,512);assert.equal(blocked.open,false);
});
test('Missing, ambiguous, foreign, hidden, inert, disabled and retired owners cannot receive input',async()=>{
 const faults={missing:f=>f.roots=[],ambiguous:f=>f.roots.push(f.root),disconnected:f=>f.root.isConnected=false,foreign:f=>f.root.ownerDocument={},unowned:f=>f.control.closest=()=>({}),duplicate:f=>f.headerButtons.push(f.control),hidden:f=>f.root.checkVisibility=()=>false,inert:f=>f.root.closest=()=>({}),disabled:f=>f.control.disabled=true,sort:f=>f.sort.disabled=true,retired:f=>f.view.isLoaded=false,root:f=>f.view.sourceRoot='Other',registration:f=>f.registered=false,view:f=>f.leaf.view={},busy:f=>f.app.core.busy=true,layout:f=>f.app.workspace.isChangingLayout=true};
 for(const[kind,mutate]of Object.entries(faults)){const f=page();mutate(f);assert.equal(f.evaluate(explorerOptionsStateExpression(selector)).ready,false,kind);await assert.rejects(openExplorerOptions(f.tools,selector),undefined,kind);assert.equal(f.trace.some(Array.isArray),false,kind);assert.equal(f.open,false)}
});
test('Blocked input, a retired post-input owner, unchecked UI state and unreachable focus cannot produce success',async()=>{
 for(const kind of['blocked','retired','keyboard','check']){const f=page();if(kind==='blocked')f.blocked=true;if(kind==='retired')f.afterInput=()=>f.view.isLoaded=false;if(kind==='keyboard')f.keyboardSteps=Infinity;if(kind==='check')f.badCheck=true;await assert.rejects(openExplorerOptions(f.tools,selector,{input:kind==='keyboard'?'keyboard':'pointer'}));assert.equal(f.tools.report.explorerOptionsInteractions,undefined);if(kind==='keyboard')assert.equal(f.trace.filter(value=>Array.isArray(value)&&value[1]==='Tab').length,32);assert.equal(f.app.saved,f.source.saved)}
});
test('All six Files orders use the owned renderer sort menu with pointer and keyboard selection',async()=>{
 for(const input of['pointer','keyboard'])for(const order of['alphabetical','alphabeticalReverse','byModifiedTime','byModifiedTimeReverse','byCreatedTime','byCreatedTimeReverse']){const f=page();f.sortFocus=input==='keyboard';await chooseExplorerSort(f.tools,selector,order,{input});assert.equal(f.sortOrder,order);assert.equal(f.open,false);assert.equal(f.app.saved,f.source.saved)}
 const bad=page();await assert.rejects(chooseExplorerSort(bad.tools,selector,'__proto__'));assert.equal(bad.trace.length,0);
});
test('Selected sidebar menus use trusted right mouse events or keyboard access and refuse foreign overlays',async()=>{
 for(const input of['pointer','keyboard']){const f=page(false,{kind:'tab',sidebar:true});const receipt=await openSidebarPaneMenu(f.tools,'file-explorer',{input});assert.equal(receipt.after.open,true);assert.equal(f.app.saved,f.source.saved);if(input==='pointer')assert.deepEqual(f.trace.filter(value=>Array.isArray(value)&&value[0]==='Input.dispatchMouseEvent').map(value=>value[1].type),['mouseMoved','mousePressed','mouseReleased'])}
 const overlay=page(false,{kind:'tab',sidebar:true});overlay.overlay={};await assert.rejects(openSidebarPaneMenu(overlay.tools,'file-explorer'));assert.equal(overlay.trace.some(value=>Array.isArray(value)&&value[0]==='Input.dispatchMouseEvent'),false);
 const hidden=page(false,{sidebar:true});hidden.root.hidden=true;await assert.rejects(openSidebarPaneMenu(hidden.tools,'file-explorer'));assert.equal(hidden.trace.some(Array.isArray),false);
});

test('Exact disabled-button reachability accepts its icon/label descendants and rejects unrelated overlays or missing hits',()=>{
 class Node{constructor(parent=null){this.parent=parent}contains(hit){for(let value=hit;value;value=value.parent)if(value===this)return true;return false}}
 const button=new Node(),label=new Node(button),svg=new Node(button),path=new Node(svg),other=new Node(),foreignChild=new Node(other);
 for(const hit of[button,label,svg,path]){assert.equal(explorerOwnHit(button,hit),true);assert.equal(new Script('('+explorerOwnHit.toString()+')(button,hit)').runInNewContext({button,hit}),true)}
 for(const hit of[null,undefined,other,foreignChild])assert.equal(explorerOwnHit(button,hit),false);assert.equal(explorerOwnHit(null,label),false);
});

function scriptsIn(source,filename){
 const tree=parser.parse(source),definitions=new Map(),expressions=[],deferred=[],errors=[],text=node=>source.slice(node.from,node.to);
 tree.iterate({enter(ref){const node=ref.node;if(node.type.isError)errors.push({at:node.from,source:text(node)});if(node.name==='VariableDeclaration')for(let child=node.firstChild;child;child=child.nextSibling)if(child.name==='VariableDefinition'&&child.nextSibling?.name==='Equals'&&child.nextSibling.nextSibling)definitions.set(text(child),child.nextSibling.nextSibling)}});
 assert.deepEqual(errors,[],filename+' module syntax');
 function witness(node){const value=text(node);if(value==='explorerOwnHit.toString()')return explorerOwnHit.toString();if(/^(?:q|JSON\.stringify)\(/.test(value))return '"expression-fixture"';if(/^selected\(/.test(value))return '[]';if(/^live\(/.test(value))return 'true';return '0'}
 function literal(node,seen=new Set()){
  if(node.name==='String')return new Script(text(node)).runInNewContext();
  if(node.name==='TemplateString'){let at=node.from+1,result='';const decode=value=>new Script('`'+value+'`').runInNewContext();for(let child=node.firstChild;child;child=child.nextSibling)if(child.name==='Interpolation'){result+=decode(source.slice(at,child.from))+witness(child.firstChild.nextSibling);at=child.to}return result+decode(source.slice(at,node.to-1))}
  if(node.name==='VariableName'&&definitions.has(text(node))&&!seen.has(text(node))){seen.add(text(node));return literal(definitions.get(text(node)),seen)}
  if(node.name==='CallExpression'&&node.firstChild.name==='VariableName'&&definitions.has(text(node.firstChild))){const value=definitions.get(text(node.firstChild));if(value.name==='ArrowFunction'&&value.lastChild.name!=='Block')return literal(value.lastChild,seen)}
  return null;
 }
 tree.iterate({enter(ref){const node=ref.node;if(node.name==='CallExpression'&&/^(?:evaluate|wait|(?:tools|main|client|popup)\.(?:evaluate|wait))$/.test(text(node.firstChild))){const arg=node.getChild('ArgList')?.firstChild?.nextSibling;if(!arg||arg.name===')')return;const expression=literal(arg),line=source.slice(0,node.from).split('\n').length;if(expression===null)deferred.push({line,argument:text(arg)});else expressions.push({line,expression})}}});
 return{expressions,deferred};
}
test('All adapted scenario modules and every generated literal/template evaluate/wait script compile independently',async()=>{
 const receipt=[];for(const[index,name]of modules.entries()){const filename=name+'-scenarios.mjs',source=await readFile(new URL('../tools/'+filename,import.meta.url),'utf8'),result=scriptsIn(source,filename),errors=[];for(const{line,expression}of result.expressions)try{new Script(expression,{filename:filename+':'+line})}catch(error){errors.push({line,message:error.message,expression})}assert.deepEqual(errors,[],filename);assert.deepEqual(result.deferred,[],filename+' has no uninspected generated script');assert.equal(result.expressions.length,expressionCounts[index],filename+' complete script coverage');receipt.push({module:filename,compiled:result.expressions.length})}console.log('Explorer expression compilation: '+JSON.stringify(receipt));
});
