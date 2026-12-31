import assert from 'node:assert/strict';
const q=JSON.stringify;
function readPaneOptions(selector,type){
  const roots=[...document.querySelectorAll(selector)],root=roots.length===1?roots[0]:null;
  const id=(type==='outline'?root?.dataset.outlinePane:root?.dataset.fileExplorer)??null,leaf=id?app.workspace.getLeafById(id):null,view=leaf?.view;
  const buttons=view?.headerEl?.querySelectorAll('[data-workspace-action="pane-options"]')??[],button=buttons.length===1?buttons[0]:null;
  const control=button?.checkVisibility()?button:leaf?.tabHeaderEl,kind=control===button?'ellipsis':'tab';
  const menu=[...document.querySelectorAll('.menu')].find(menu=>menu.dataset.paneMenu===id||menu.dataset.tabMenu===id);
  const marker=type==='outline'?'data-outline-pane':'data-file-explorer';
  const controlSelector=kind==='tab'?`[data-tab-id=${JSON.stringify(id)}]`:`.workspace-leaf-content:has(> [${marker}=${JSON.stringify(id)}]) > .view-header [data-workspace-action="pane-options"]`;
  const state={roots:roots.length,id,root:app.vault.rootPath,kind,controlSelector,open:!!menu,controlFocused:!!control&&document.activeElement===control,
    connected:root?.isConnected===true&&view?.containerEl?.isConnected===true&&control?.isConnected===true,
    currentDocument:root?.ownerDocument===document&&control?.ownerDocument===document,
    currentOwner:view?.getViewType?.()===type&&view.contentEl===root&&view.isLoaded===true&&view.sourceRoot===app.vault.rootPath,
    ownedControl:buttons.length<=1&&(kind==='ellipsis'?button?.closest('.workspace-leaf-content')===view?.containerEl:leaf?.tabHeaderEl===control),
    visible:root?.checkVisibility()===true&&control?.checkVisibility()===true,disabled:control?.disabled===true,
    inert:!!root?.closest('[inert]'),sortEnabled:type==='file-explorer'?root?.querySelector('[data-explorer-action="sort"]')?.disabled===false:true,
    selectionMode:root?.querySelector('[role=tree]')?.getAttribute('aria-multiselectable')??null,selectionChecked:menu?.querySelector('[data-explorer-action=select-notes]')?.getAttribute('aria-checked')??null,
    interactive:!!app.vault.rootPath&&app.workspace.layoutReady&&!app.changingVault&&!app.workspace.isChangingLayout&&!app.workspace.isChangingFiles&&!app.core.busy&&app.core.isEnabled(type)};
  state.ready=state.roots===1&&state.connected&&state.currentDocument&&state.currentOwner&&state.ownedControl&&state.visible&&!state.disabled&&!state.inert&&state.sortEnabled&&state.interactive;
  return state;
}
export const paneOptionsStateExpression=(selector,type='file-explorer')=>'('+readPaneOptions.toString()+')('+q(selector)+','+q(type)+')';
export const explorerOptionsStateExpression=selector=>paneOptionsStateExpression(selector);
export function explorerOwnHit(control,hit){return!!(control&&hit&&(hit===control||control.contains(hit)))}
async function contextClick(tools,selector){
  assert.equal(typeof tools.command,'function','Trusted renderer mouse input is available');
  const point=await tools.evaluate(`(()=>{const e=document.querySelector(${q(selector)});if(!e)return null;e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect(),x=r.x+Math.min(18,r.width/2),y=r.y+r.height/2;return{x,y,reachable:(${explorerOwnHit.toString()})(e,document.elementFromPoint(x,y))}})()`);
  assert.equal(point?.reachable,true,'The requested tab is the actual hit target');
  for(const type of['mouseMoved','mousePressed','mouseReleased'])await tools.command('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,...(type==='mouseMoved'?{}:{button:'right',clickCount:1})});
}
async function keyboardFocus(tools,expression,before,modifiers=8){
  // Expanded file trees add real tab stops. Bound traversal by the actual document
  // rather than assuming every fixture fits within the first 32 controls.
  const limit=await tools.evaluate(`Math.min(512,Math.max(32,document.querySelectorAll('button,input,select,textarea,a[href],[tabindex],[contenteditable]').length+1))`);
  let current=before,tabs=0;
  while(!current.controlFocused&&tabs<limit){await tools.press('Tab','Tab',9,modifiers);tabs++;current=await tools.evaluate(expression);assert.equal(current.ready,true,'Keyboard navigation retains a current interactive owner');assert.equal(current.id,before.id);assert.equal(current.root,before.root)}
  if(tools.report)(tools.report.paneMenuKeyboardTraversal??=[]).push({id:before.id,modifiers,tabs,limit,reached:current.controlFocused});
  assert.equal(current.controlFocused,true,'Bounded Tab traversal reaches the owned menu control within '+limit+' steps');return tabs;
}
export async function openWorkspacePaneMenu(tools,selector,{input='pointer',type='file-explorer'}={}){
  assert.ok(['pointer','keyboard'].includes(input));assert.ok(['file-explorer','outline'].includes(type));
  const expression=paneOptionsStateExpression(selector,type),before=await tools.evaluate(expression);assert.equal(before.ready,true,'The requested pane has one live interactive owner: '+q(before));let tabs=0;
  if(!before.open){
    if(input==='keyboard'){tabs=await keyboardFocus(tools,expression,before);if(before.kind==='tab')await tools.press('F10','F10',121,8);else await tools.press(' ','Space',32)}
    else if(before.kind==='tab')await contextClick(tools,before.controlSelector);
    else await tools.click(before.controlSelector);
  }
  await tools.wait('((s)=>s.ready&&s.open&&s.id==='+q(before.id)+'&&s.root==='+q(before.root)+')('+expression+')','The requested real pane menu is open');
  const after=await tools.evaluate(expression);assert.equal(after.ready,true);assert.equal(after.open,true);assert.equal(after.id,before.id);assert.equal(after.root,before.root);
  if(type==='file-explorer'){assert.ok(['true','false'].includes(after.selectionMode));assert.equal(after.selectionChecked,after.selectionMode,'The real pane checkbox matches the current tree selection mode')}
  const receipt={selector,input,type,kind:before.kind,alreadyOpen:before.open,tabs,before,after};if(tools.report)(tools.report.explorerOptionsInteractions??=[]).push(receipt);return receipt;
}
export const openExplorerOptions=(tools,selector,options)=>openWorkspacePaneMenu(tools,selector,options);
export const explorerActionSelector=(id,name)=>`:is([data-file-explorer=${q(id)}],.menu[data-pane-menu=${q(id)}],.menu[data-tab-menu=${q(id)}]) [data-explorer-action=${q(name)}]`;
export function explorerActionForPane(selector,name){const match=/^\[data-file-explorer=(.+)\]$/.exec(selector);assert.ok(match,'A concrete Files owner selector is required');return explorerActionSelector(match[1].startsWith('"')?JSON.parse(match[1]):match[1],name)}
/** Renderer menu choices replace the removed platform select popup. */
export async function chooseExplorerSort(tools,selector,order,{input='pointer'}={}){
  const orders=['alphabetical','alphabeticalReverse','byModifiedTime','byModifiedTimeReverse','byCreatedTime','byCreatedTimeReverse'];assert.ok(orders.includes(order));assert.ok(['pointer','keyboard'].includes(input));
  const before=await tools.evaluate(explorerOptionsStateExpression(selector));assert.equal(before.ready,true);
  if(before.open){await tools.press('Escape','Escape',27);await tools.wait('!document.querySelector(".menu")','The previous pane menu is closed')}
  const button=selector+' [data-explorer-action="sort"]';
  if(input==='keyboard'){
    const expression=`(()=>{const e=document.querySelector(${q(button)});return{...(${explorerOptionsStateExpression(selector)}),controlFocused:e===document.activeElement}})()`;
    const state=await tools.evaluate(expression);await keyboardFocus(tools,expression,state,0);await tools.press(' ','Space',32);
  }else await tools.click(button);
  const menu='.menu[data-explorer-sort-menu='+q(before.id)+']';await tools.wait(`Boolean(document.querySelector(${q(menu)}))`,'The real six-choice Files sort menu is open');
  if(input==='keyboard'){await tools.press('Home','Home',36);for(let n=0;n<orders.indexOf(order);n++)await tools.press('ArrowDown','ArrowDown',40);await tools.press('Enter','Enter',13)}
  else await tools.click(menu+' [data-explorer-sort='+q(order)+']');
  await tools.wait(`app.workspace.getLeafById(${q(before.id)}).view.getState().sortOrder===${q(order)}&&!document.querySelector('.menu')`,'The requested Files order is committed and the menu dismissed');
}
function readSidebarOptions(id){
  const owner=app.sidebars?.views?.get(id),tab=owner?.tab,panel=owner?.panel;
  return{id,root:app.vault.rootPath,controlFocused:!!tab&&document.activeElement===tab,controlSelector:'[data-sidebar-view='+JSON.stringify(id)+']',open:[...document.querySelectorAll('.menu')].some(menu=>menu.dataset.sidebarPaneMenu===id),
    ready:!!owner&&typeof owner.onPaneMenu==='function'&&tab.isConnected&&panel.isConnected&&!panel.hidden&&panel.checkVisibility()&&tab.checkVisibility()&&!tab.disabled&&tab.ownerDocument===document&&panel.ownerDocument===document
      &&!!app.vault.rootPath&&app.workspace.layoutReady&&!app.changingVault&&!app.workspace.isChangingLayout&&!app.workspace.isChangingFiles&&!app.core.busy&&app.core.isEnabled(id)};
}
export async function openSidebarPaneMenu(tools,id,{input='pointer'}={}){
  assert.ok(['file-explorer','outline'].includes(id));assert.ok(['pointer','keyboard'].includes(input));const expression='('+readSidebarOptions.toString()+')('+q(id)+')',before=await tools.evaluate(expression);assert.equal(before.ready,true,'The selected sidebar has one live menu owner: '+q(before));
  if(!before.open){if(input==='keyboard'){await keyboardFocus(tools,expression,before);await tools.press('F10','F10',121,8)}else await contextClick(tools,before.controlSelector)}
  await tools.wait('((s)=>s.ready&&s.open&&s.root==='+q(before.root)+')('+expression+')','The selected sidebar pane menu is open');
  const after=await tools.evaluate(expression);assert.equal(after.ready,true);assert.equal(after.open,true);return{input,before,after};
}
