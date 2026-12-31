import assert from 'node:assert/strict';
import {openSidebarPaneMenu,openWorkspacePaneMenu,openExplorerOptions,chooseExplorerSort,explorerActionSelector} from './explorer-options-scenarios.mjs';
const q=JSON.stringify;
const row=title=>'.menu [data-menu-title='+q(title)+']';
const inventory=`[...document.querySelectorAll('.menu [data-menu-title]')].map(e=>({title:e.dataset.menuTitle,checked:e.getAttribute('aria-checked'),disabled:e.disabled,icon:!!e.querySelector('.menu-item-icon svg path,.menu-item-icon svg line,.menu-item-icon svg rect,.menu-item-icon svg circle,.menu-item-icon svg polyline')}))`;
function section(tools,name){const root=tools.report.navigationMenus??={};const detail=root[name]={status:'running',checks:[],observations:{}};return{detail,pass(message){detail.checks.push(message);tools.report.checks.push(message);console.log('PASS '+message)}}}

function emptyPresentation(action,width) {
 const view=app.workspace.activeLeaf.view,root=view.contentEl;
 if(view.getViewType()!=='empty'||!root.checkVisibility())throw Error('Empty presentation needs the actual current EmptyView');
 if(action==='begin'){
  if(globalThis.__emptyPresentation)throw Error('Empty presentation already has an owner');
  const style=root.getAttribute('style'),buttons=[...root.querySelectorAll('[data-empty-command]')],enabled=buttons.find(b=>!b.disabled);
  if(!enabled)throw Error('No available empty-tab action');
  globalThis.__emptyPresentation={view,root,style,buttons,enabled,focusBefore:root.ownerDocument.activeElement,shortcuts:buttons.map(b=>b.querySelector('.empty-state-hotkey').textContent),permissions:buttons.map(b=>b.disabled)};enabled.focus();
 }
 const p=globalThis.__emptyPresentation;
 if(!p||p.view!==view||p.root!==root||p.buttons.some(b=>!root.contains(b)))throw Error('Empty presentation owner changed');
 if(action==='width'){
  root.getAttribute('style');if(p.style===null)root.removeAttribute('style');else root.setAttribute('style',p.style);
  root.style.width=width+'px';
 }
 if(action==='focus')p.enabled.focus({preventScroll:true});
 if(action==='custom')for(const[n,v]of Object.entries({'--pill-radius':'9px','--hotkey-radius':'7px','--font-ui-small':'15px','--line-height-tight':'1.4'}))root.style.setProperty(n,v);
 const pick=e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,visible:e.checkVisibility(),display:s.display,columns:s.gridTemplateColumns,gap:s.gap,padding:s.padding,border:parseFloat(s.borderTopWidth),radius:s.borderRadius,font:parseFloat(s.fontSize),line:parseFloat(s.lineHeight),color:s.color,shadow:s.boxShadow,focus:e===document.activeElement&&e.matches(':focus-visible')}};
 const result={sameView:app.workspace.activeLeaf.view===p.view,sameButtons:p.buttons.every((b,i)=>root.querySelectorAll('[data-empty-command]')[i]===b),container:pick(root.querySelector('.empty-state-container')),list:pick(root.querySelector('.empty-state-action-list')),buttons:p.buttons.map(pick),hotkeys:[...root.querySelectorAll('.empty-state-hotkey:not([hidden])')].map(pick),focused:pick(p.enabled)};
 const tips=[...document.querySelectorAll('[role=tooltip]')];result.tooltip={count:tips.length,text:tips[0]?.textContent??null,owned:!!tips[0]&&(p.enabled.getAttribute('aria-describedby')??'').split(/\s+/).includes(tips[0].id)};
 result.width=root.querySelector('.empty-state').getBoundingClientRect().width;result.labelVisibility=p.buttons.map(b=>b.querySelector('.text-button-label').checkVisibility());result.names=p.buttons.map(b=>b.getAttribute('aria-label'));result.titles=p.buttons.map(b=>b.getAttribute('title'));result.focusedOriginal=document.activeElement===p.enabled;
 result.shortcutsRetained=p.buttons.every((b,i)=>b.querySelector('.empty-state-hotkey').textContent===p.shortcuts[i]);result.permissionsRetained=p.buttons.every((b,i)=>b.disabled===p.permissions[i]);
 if(action==='finish'){
  // Flush pending CSSOM serialization before restoring an originally absent attribute.
  result.beforeRestoreStyle=root.getAttribute('style');result.originalStyle=p.style;
  if(p.style===null)root.removeAttribute('style');else root.setAttribute('style',p.style);
  result.restoredStyle=root.getAttribute('style');result.styleRestored=result.restoredStyle===p.style;
  if(p.focusBefore===root.ownerDocument.body)p.enabled.blur();else if(p.focusBefore?.isConnected)p.focusBefore.focus({preventScroll:true});
  result.focusRestored=root.ownerDocument.activeElement===p.focusBefore;delete globalThis.__emptyPresentation;
 }
 return result;
}

export async function checkEmptyPresentation({report,evaluate,press,capture},{key='emptyPresentation'}={}){
 const detail=report[key]={status:'running',checks:[],widths:[]},prefix=key==='emptyPresentation'?'empty':'empty-odd';let begun=false;
 const state=(action,width=null)=>evaluate(`(${emptyPresentation.toString()})(${q(action)},${q(width)})`),settle=()=>evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))');
 const pass=message=>{detail.checks.push(message);report.checks.push(message);console.log('PASS '+message)};
 try{
  detail.baseline=await state('begin');begun=true;
  const s=detail.baseline;assert.equal(s.sameView,true);assert.equal(s.sameButtons,true);assert.equal(s.list.gap,'8px');assert.equal(s.list.font,13);assert.ok(Math.abs(s.list.line-16.9)<.1);
  assert.ok(s.buttons.every(b=>b.padding==='8px 12px'&&b.border<=1&&b.border>0&&b.height>=32));
  assert.ok(s.buttons.every(b=>b.radius==='26px'));assert.ok(s.hotkeys.every(k=>k.radius==='24px'));
  // Ordinary renderer focus followed by actual keyboard navigation obtains :focus-visible.
  await press('Tab','Tab',9);await press('Tab','Tab',9,8);
  detail.keyboard=await state('inspect');assert.equal(detail.keyboard.focused.focus,true);assert.notEqual(detail.keyboard.focused.shadow,'none');assert.equal(detail.keyboard.tooltip.count,0);assert.ok(detail.keyboard.titles.every(t=>t===null));if(capture)await capture(prefix+'-keyboard-spacing');
  detail.custom=await state('custom');assert.equal(detail.custom.list.font,15);assert.ok(Math.abs(detail.custom.list.line-21)<.1);assert.ok(detail.custom.buttons.every(b=>b.radius==='9px'));assert.ok(detail.custom.hotkeys.every(k=>k.radius==='7px'));
  pass('The original labelled empty-tab controls retain reference spacing, scoped pill/hotkey variables and keyboard focus without a redundant renderer or native title tooltip.');
  for(const[width,display,columns]of [[231,'inline-flex',0],[230,'grid',2],[121,'grid',2],[120,'grid',1],[71,'grid',1],[70,'none',0]]){
   await state('width',width);await settle();const value=await state('inspect');detail.widths.push(value);assert.ok(Math.abs(value.width-width)<1);assert.equal(value.list.display,display);assert.equal(value.sameButtons&&value.sameView&&value.shortcutsRetained&&value.permissionsRetained,true);
   if(columns){assert.equal(value.list.columns.split(/\s+/).length,columns);assert.ok(value.labelVisibility.every(v=>!v));assert.ok(value.hotkeys.every(h=>!h.visible));assert.ok(value.buttons.every(b=>b.visible));}
   if(display==='none')assert.ok(value.buttons.every(b=>!b.visible));if(width===231)assert.ok(value.labelVisibility.every(Boolean));
   if(columns===2&&value.buttons.length%2){const last=value.buttons.at(-1);assert.ok(Math.abs(last.x+last.width/2-value.list.x-value.list.width/2)<1,'The actual odd final action is centred across both grid columns');}
   if(capture&&[230,120,70].includes(width))await capture(prefix+'-width-'+({230:'two',120:'one',70:'hidden'}[width]));
  }
  pass('Real empty-note containers cross all six 231/230/121/120/71/70px boundaries: two icon columns, one column and a hidden list retain the original controls, names, hotkey values and permission guards; an actual odd final action stays centred.');
  await state('width',230);await settle();await state('focus');await press('Tab','Tab',9);await press('Tab','Tab',9,8);await settle();detail.compact=await state('inspect');assert.equal(detail.compact.focusedOriginal,true);assert.equal(detail.compact.tooltip.count,1);assert.equal(detail.compact.tooltip.owned,true);assert.ok(detail.compact.names.includes(detail.compact.tooltip.text));assert.ok(detail.compact.titles.every(t=>t===null));if(capture)await capture(prefix+'-compact-tooltip');
  await state('width',400);await settle();detail.expanded=await state('inspect');assert.equal(detail.expanded.focusedOriginal,true);assert.equal(detail.expanded.tooltip.count,0);assert.ok(detail.expanded.labelVisibility.every(Boolean));
  pass('Trusted keyboard focus gives a compact icon its actual owned literal tooltip; expanding the same control suppresses that tooltip and keeps focus, with no duplicate native title.');
 }finally{if(begun){detail.restored=await state('finish');for(const name of ['styleRestored','sameView','sameButtons','focusRestored','shortcutsRetained','permissionsRetained'])assert.equal(detail.restored[name],true,name)}}
 pass('Empty-tab presentation restores the exact original style attribute and focus without replacing the EmptyView, action nodes, shortcut values or permissions.');detail.status='passed';
}

/** Only renderer menus/preferences; no system dialogs, source writes or native activation. */
export async function checkLegacyNavigationMenus(tools){
 const{evaluate,click,press,wait,capture}=tools,{detail,pass}=section(tools,'legacy');
 const active=await evaluate('app.workspace.activeLeaf.id'),files='.menu[data-sidebar-pane-menu="file-explorer"]';
 assert.equal(await evaluate('document.querySelectorAll("[data-sidebar-explorer-options],[data-explorer-options],[data-outline-options]").length'),0);
 await openSidebarPaneMenu(tools,'file-explorer',{input:'keyboard'});
 const menuStyle=()=>evaluate(`(()=>{const root=document.querySelector(${q(files)}),row=root?.querySelector('.selected'),s=root&&getComputedStyle(root);return{rootFocused:document.activeElement===root,focused:document.activeElement===root||root?.contains(document.activeElement),outline:s?.outlineStyle,radius:s?.borderRadius,selected:row?.dataset.menuTitle,background:row&&getComputedStyle(row).backgroundColor}})()`);
 detail.observations.openedStyle=await menuStyle();assert.equal(detail.observations.openedStyle.rootFocused,true);assert.equal(detail.observations.openedStyle.outline,'none');
 await press('Home','Home',36);
 detail.observations.keyboardStyle=await menuStyle();assert.equal(detail.observations.keyboardStyle.focused,true);assert.equal(detail.observations.keyboardStyle.outline,'none');assert.equal(detail.observations.keyboardStyle.radius,'8px');assert.equal(detail.observations.keyboardStyle.selected,'Sort files');assert.notEqual(detail.observations.keyboardStyle.background,'rgba(0, 0, 0, 0)');
 await press('ArrowDown','ArrowDown',40);const next=await menuStyle();assert.notEqual(next.selected,detail.observations.keyboardStyle.selected);assert.notEqual(next.background,'rgba(0, 0, 0, 0)');await press('Home','Home',36);
 pass('The real keyboard menu removes the redundant root outline, keeps its 8px corner radius and visibly selected row, and trusted Home/ArrowDown retain focus and move the selection.');
 detail.observations.files=await evaluate(inventory);
 assert.deepEqual(detail.observations.files.map(r=>r.title),['Sort files','Refresh files','Reveal active file','Current file actions','Recover vault trash','Auto-reveal active file','Collapse all folders','Expand all folders','Select files']);
 assert.ok(detail.observations.files.every(r=>r.icon));assert.equal(await evaluate('app.workspace.activeLeaf.id'),active);
 await click(files+' [data-menu-title="Sort files"]');await wait(`document.querySelector(${q(files+' [data-menu-title="Sort files"]')})?.getAttribute('aria-expanded')==='true'&&document.querySelectorAll('.menu [data-explorer-sort]').length===6`,'the actual sidebar sort submenu');
 detail.observations.sort=await evaluate(`[...document.querySelectorAll('.menu [data-explorer-sort]')].map(e=>({order:e.dataset.explorerSort,checked:e.getAttribute('aria-checked')}))`);
 assert.equal(detail.observations.sort.filter(r=>r.checked==='true').length,1);assert.equal(detail.observations.sort.find(r=>r.checked==='true').order,await evaluate('document.querySelector("#sidebar-file-controls [data-sidebar-explorer-action=sort]").dataset.sortOrder'));
 await capture('sidebar-files-menu');await press('Escape','Escape',27);await press('Escape','Escape',27);await wait('!document.querySelector(".menu")','both sidebar menu levels dismiss');
 pass('Files has five primary controls and no disclosure row; its selected tab opens a real keyboard menu with painted icons and a six-choice checked sort submenu without activating another editor.');

 const auto=await evaluate('document.querySelector("#sidebar-file-controls [data-sidebar-explorer-action=auto-reveal]").getAttribute("aria-pressed")');
 for(const value of [auto,String(auto!=='true')]){await openSidebarPaneMenu(tools,'file-explorer');assert.equal(await evaluate(`document.querySelector(${q(files+' [data-sidebar-explorer-action=auto-reveal]')}).getAttribute('aria-checked')`),value);await click(files+' [data-sidebar-explorer-action=auto-reveal]');await wait(`document.querySelector('#sidebar-file-controls [data-sidebar-explorer-action=auto-reveal]').getAttribute('aria-pressed')===${q(String(value!=='true'))}`,'sidebar menu and primary auto reveal state agree')}
 await openSidebarPaneMenu(tools,'file-explorer');await click(files+' [data-sidebar-explorer-action=file-actions]');await wait('Boolean(document.querySelector(".menu[data-file-menu]"))','the actual current-file menu');
 const readonly=await evaluate('app.vault.readOnly'),writes=await evaluate('[...document.querySelectorAll(".menu [data-file-action]")].map(e=>({action:e.dataset.fileAction,disabled:e.disabled}))');assert.ok(writes.length>=2);assert.ok(writes.every(r=>r.disabled===readonly));assert.ok(await evaluate('document.querySelectorAll(".menu [data-file-navigate]").length>=2'));
 detail.observations.currentFile={readonly,writes};await capture('sidebar-current-file-menu');await press('Escape','Escape',27);await wait('!document.querySelector(".menu")','current-file menu cancels');assert.equal(await evaluate('app.workspace.activeLeaf.id'),active);
 pass('Files menu auto reveal stays checked with the primary button; current-file browsing remains available and write actions reflect actual read-only permission, with Escape preserving the active note.');

 const cursor=await evaluate('document.querySelector("#outline-content [data-outline-action=follow-cursor]").getAttribute("aria-pressed")');
 for(const value of [cursor,String(cursor!=='true')]){await openSidebarPaneMenu(tools,'outline',{input:'keyboard'});assert.equal(await evaluate(`document.querySelector(${q(row('Follow cursor'))}).getAttribute('aria-checked')`),value);await click(row('Follow cursor'));await wait(`document.querySelector('#outline-content [data-outline-action=follow-cursor]').getAttribute('aria-pressed')===${q(String(value!=='true'))}`,'Outline menu and primary follow-cursor state agree')}
 await openSidebarPaneMenu(tools,'outline');detail.observations.outline=await evaluate(inventory);assert.deepEqual(detail.observations.outline.map(r=>r.title),['Filter headings','Follow cursor','Collapse all headings','Expand all headings']);assert.ok(detail.observations.outline.every(r=>r.icon));await capture('sidebar-outline-menu');
 assert.equal(await evaluate(`document.querySelector(${q(row('Filter headings'))}).getAttribute('aria-checked')`),'false');await click(row('Filter headings'));await wait('document.activeElement===document.querySelector("#outline-content [data-sidebar-outline-search]")&&!document.activeElement.hidden','Outline menu focuses its actual filter');await press('Escape','Escape',27);await wait('document.querySelector("#outline-content [data-sidebar-outline-search]").hidden','Escape restores the compact Outline');assert.equal(await evaluate('app.workspace.activeLeaf.id'),active);
 pass('Outline has three primary controls and a real keyboard/pointer pane menu: Follow cursor stays checked with its toolbar, Filter focuses the owned input and Escape restores the compact panel.');
 detail.status='passed';
}

export async function checkFilesPaneMenus(tools,id){
 const{evaluate,click,press,wait,capture}=tools,{detail,pass}=section(tools,'files'),selector='[data-file-explorer='+q(id)+']',action=name=>explorerActionSelector(id,name);
 const initial=await evaluate(`app.workspace.getLeafById(${q(id)}).view.getState().sortOrder`);
 assert.equal(await evaluate(`document.querySelector(${q(selector)}).querySelectorAll('details,select').length`),0);
 await openExplorerOptions(tools,selector,{input:'keyboard'});detail.observations.menu=await evaluate(inventory);
 for(const title of ['Sort files','Filter files','Auto-reveal active file','Reveal active file','Expand all folders','Current file actions','Refresh files','Select files','Recover vault trash'])assert.ok(detail.observations.menu.some(r=>r.title===title&&r.icon),title);
 assert.equal(detail.observations.menu.find(r=>r.title==='Recover vault trash').disabled,await evaluate('app.vault.readOnly'));await capture('files-pane-menu');await press('Escape','Escape',27);
 pass('The dockable Files pane removes its details/select row and offers all existing secondary actions as an owned keyboard menu with real icons, checkboxes and read-only recovery availability.');
 const orders=['alphabetical','alphabeticalReverse','byModifiedTime','byModifiedTimeReverse','byCreatedTime','byCreatedTimeReverse'];
 for(const[index,order]of orders.entries())await chooseExplorerSort(tools,selector,order,{input:index%2?'pointer':'keyboard'});
 await chooseExplorerSort(tools,selector,initial);await openExplorerOptions(tools,selector);await click(row('Sort files'));await wait('document.querySelectorAll(".menu [data-explorer-sort]").length===6','the actual pane sort submenu');
 detail.observations.sort=await evaluate('[...document.querySelectorAll(".menu [data-explorer-sort]")].map(e=>({order:e.dataset.explorerSort,checked:e.getAttribute("aria-checked")}))');assert.equal(detail.observations.sort.find(r=>r.checked==='true').order,initial);await press('Escape','Escape',27);await press('Escape','Escape',27);
 pass('All six Files orders commit through the renderer menu with alternating trusted pointer/keyboard choices; the pane submenu agrees with the toolbar and the original sort preference is restored.');
 await openExplorerOptions(tools,selector);await click(action('select-notes'));await wait(`document.querySelector(${q(selector+' [role=tree]')}).getAttribute('aria-multiselectable')==='true'`,'menu enables note selection');
 const path=await evaluate(`[...document.querySelectorAll(${q(selector+' [data-explorer-path]')})].find(e=>app.vault.getFileByPath(e.dataset.explorerPath)?.extension.toLowerCase()==='md')?.dataset.explorerPath`);assert.equal(typeof path,'string');await click(selector+' [data-explorer-path='+q(path)+']');
 await wait(`document.querySelector(${q(selector+' [data-explorer-action=open-selected]')}).disabled===false`,'selected note can be opened');
 const readonly=await evaluate('app.vault.readOnly');assert.equal(await evaluate(`document.querySelector(${q(selector+' [data-explorer-action=move-selected]')}).disabled`),readonly);
 await openExplorerOptions(tools,selector);assert.equal(await evaluate(`document.querySelector(${q(action('select-notes'))}).getAttribute('aria-checked')`),'true');await capture('files-selection-menu');await click(action('select-notes'));
 await wait(`document.querySelector(${q(selector+' [role=tree]')}).getAttribute('aria-multiselectable')==='false'&&document.querySelector(${q(selector+' [data-explorer-action=open-selected]')}).hidden`,'menu clears transient selection and hides its actions');
 pass('Select files is an actual checked menu choice; a real note selection exposes the retained labelled controls with correct read-only write guards, and leaving the mode clears it without opening or writing a note.');
 detail.status='passed';
}

export async function checkOutlinePaneMenus(tools,id){
 const{evaluate,click,press,wait,capture}=tools,{detail,pass}=section(tools,'outline'),selector='[data-outline-pane='+q(id)+']',state=()=>evaluate(`app.workspace.getLeafById(${q(id)}).view.getState()`),initial=await state();
 assert.equal(await evaluate(`document.querySelector(${q(selector)}).querySelectorAll('details,select').length`),0);
 await openWorkspacePaneMenu(tools,selector,{type:'outline',input:'keyboard'});detail.observations.menu=await evaluate(inventory);
 for(const title of ['Follow active note','Follow cursor','Filter headings','Expand all headings'])assert.ok(detail.observations.menu.some(r=>r.title===title&&r.icon),title);await capture('outline-pane-menu');await press('Escape','Escape',27);
 for(const[option,title]of[['followActiveFile','Follow active note'],['followCursor','Follow cursor']])for(const value of[initial[option],!initial[option]]){
  await openWorkspacePaneMenu(tools,selector,{type:'outline'});assert.equal(await evaluate(`document.querySelector(${q(row(title))}).getAttribute('aria-checked')`),String(value));await click(row(title));await wait(`app.workspace.getLeafById(${q(id)}).view.getState()[${q(option)}]===${!value}`,'the owned Outline option commits');
 }
 const after=await state();assert.equal(after.followActiveFile,initial.followActiveFile);assert.equal(after.followCursor,initial.followCursor);assert.equal(after.file,initial.file);assert.equal(after.searchQuery,initial.searchQuery);assert.deepEqual(after.foldedHeadings,initial.foldedHeadings);
 pass('Dockable Outline keeps its three primary controls and replaces More with an owned keyboard/pointer menu; checked follow-note/cursor choices round-trip through actual view state while retaining its file, filter and folds.');
 detail.status='passed';
}
