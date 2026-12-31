import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {beginWindowRealmAudit,finishWindowRealmAudit} from './window-menu-scenarios.mjs';

export const WEB_HISTORY_MENU_DATA=Object.freeze({version:1,recording:false,retentionDays:30,visitLimit:1000,opaque:{keep:['Synthetic local history menu fixture Ω']},entries:[
  {id:'menu_old',url:'https://history.example.invalid/first',title:'First saved walk Ω',visitedAt:1767225600000,opaque:{keep:'old'}},
  {id:'menu_mid',url:'https://history.example.invalid/second',title:'Second saved walk 中文',visitedAt:1767312000000},
  {id:'menu_new',url:'https://history.example.invalid/first',title:'Return to the first walk',visitedAt:1767398400000},
]});
export const WEB_HISTORY_MENU_INPUTS=Object.freeze({
  'History menu peer.md':'# Independent history menu peer Ω\r\n\r\nOriginal stored text.\r\n',
  '.obsidian/vault-dotnet-web-history.json':JSON.stringify(WEB_HISTORY_MENU_DATA,null,2)+'\n',
});
const q=JSON.stringify,invoke=fn=>`(${fn.toString()})()`;

async function cleanupHistoryMenuFixture(){
  const p=__webHistoryPaneFixture,w=p.w;
  if(p.historyBarrier){p.historyBarrier.release?.();await p.historyBarrier.pending;}
  if(p.readOnlyCapabilityProbe){
    const current=Object.getOwnPropertyDescriptor(p.v,'readOnly');if(current?.value!==true)throw Error('Refuse replacing an unknown read-only capability');
    if(p.readOnlyCapabilityProbe.descriptor)Object.defineProperty(p.v,'readOnly',p.readOnlyCapabilityProbe.descriptor);else delete p.v.readOnly;
    p.readOnlyCapabilityProbe=null;
  }
  for(const old of p.original){
    if(w.getLeafById(old.l.id)!==old.l||old.l.view!==old.view||old.l.view.editor!==old.editor||old.l.view.editor?.getValue()!==old.text||old.l.session!==old.session||old.l.session?.document!==old.document||old.l.parent!==old.parent||old.l.getRoot()!==old.root||old.l.pinned!==old.pinned||w.getGroup(old.l)!==old.group)throw Error('Independent history-menu owner changed');
  }
  if(p.peer&&w.getLeafById(p.peer.id)===p.peer&&p.peer.session.dirty){
    if(!p.peerOwner||p.peer.view.editor.getValue()!==p.peerOwner.text)throw Error('Refuse an unexpected peer draft');
    p.peer.view.editor.setValue(p.peerInitial);await w.whenIdle();if(p.peer.session.dirty)throw Error('The owned peer draft did not restore');
  }
  for(const l of [...p.owned].reverse())if(w.getLeafById(l.id)===l)await w.closeLeaf(l);
  if(p.popupWindow){
    if(w.windows.includes(p.popupWindow)&&!p.popupWindow.closeRequested&&!p.popupWindow.releasing){await w.closeWindow(p.popupWindow);await w.whenIdle();}
    for(let i=0;i<100&&w.windows.includes(p.popupWindow);i++)await new Promise(r=>setTimeout(r,20));
    if(w.windows.includes(p.popupWindow)||!p.popupSurface.isClosed())throw Error('Owned history popup release was not acknowledged');
  }
  w.setActiveLeaf(p.active,{focus:false});
  if(w.lastFile!==p.lastFile&&w.lastFile!=='History menu peer.md')throw Error('Unexpected last-file owner');
  w.lastFile=p.lastFile;w.recentFiles.load(p.recents);app.appearance.mode=p.mode;app.appearance.applyMode();await w.whenIdle();
  if(p.active.parent.dimension!==p.parentDimension){
    if(p.parentDimension!==undefined||p.active.parent.dimension!==100)throw Error('Unexpected original pane dimension');
    p.active.parent.dimension=undefined;p.active.parent.parent.render();
  }
  const result={originalOwnersExact:true,ownedViewsReleased:p.owned.every(l=>!w.getLeafById(l.id)),activeRestored:w.activeLeaf===p.active,layoutRestored:JSON.stringify(w.getLayout())===p.layout,recentsRestored:JSON.stringify(w.recentFiles.serialize())===JSON.stringify(p.recents),layoutBefore:JSON.parse(p.layout),layoutAfter:w.getLayout()};
  delete globalThis.__webHistoryPaneFixture;return result;
}

export async function checkWebHistoryPaneMenus({directory,report,evaluate,command,press,wait,capture,connectWindow}){
  const baseline=process.env.SLOPSIDIAN_WEB_HISTORY_PANE_BASELINE==='1';
  const result=report.webHistoryPaneMenus={status:'running',baseline,checks:[],menus:[],limits:['Synthetic local native history fixture. No HTTP page is loaded and no OS clipboard, native picker or external browser is used.','Retained default 1.15.1 static reference. Slopsidian retains its existing explicit confirmation and Undo/Redo rather than the reference immediate destructive clear.']};
  const corePath=join(directory,'.obsidian/core-plugins.json'),coreBytes=await readFile(corePath),coreInitial=JSON.parse(coreBytes);
  let prepared=false,enabledByFixture=false,popup=null;
  const main={evaluate,command,press,wait};
  const accept=text=>{result.checks.push(text);report.checks.push(text);};
  const pointer=async(selector,button='left',client=main)=>{
    const point=await client.evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e?.checkVisibility())throw Error('Missing history menu control '+${q(selector)});e.scrollIntoView({block:'nearest',inline:'nearest'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Covered history menu control');return{x,y}})()`);
    for(const type of['mouseMoved','mousePressed','mouseReleased'])await client.command('Input.dispatchMouseEvent',{type,...point,...type==='mouseMoved'?{}:{button,clickCount:1}});
  };
  const menu=async(client,id,label,keyboard=false)=>{
    if(keyboard){await client.evaluate(`document.querySelector('[data-tab-id="${id}"]').focus()`);await client.press('F10','F10',121,8);}
    else await pointer(`[data-tab-id=${q(id)}]`,'right',client);
    await client.wait('!!document.querySelector(".menu[role=menu]")','actual history tab menu');
    const rows=await client.evaluate(`(()=>{const m=document.querySelector('.menu[role=menu]');return[...m.querySelectorAll('[data-menu-title]')].map(e=>({title:e.dataset.menuTitle,disabled:e.disabled,painted:!!e.querySelector('svg path,svg line')}))})()`);
    result.menus.push({label,rows});await capture('web-history-pane-'+label,{command:client.command});return rows;
  };
  const preserved=async()=>{
    const fields=await evaluate(`(()=>{const p=__webHistoryPaneFixture,o=p.peerOwner,l=p.peer,e=l.view.editor,s=e.cm.state,c=app.plugins.modules['@codemirror/commands'];return{editor:e===o.editor,session:l.session===o.session,saved:l.session.document===o.saved,text:e.getValue()===o.text,cm:e.cm===o.cm,doc:s.doc===o.doc,selection:s.selection.eq(o.selection),undo:c.undoDepth(s)===o.undo,redo:c.redoDepth(s)===o.redo,undoHistory:s.field(c.historyField)===o.undoHistory,history:l.history===o.history,historyText:JSON.stringify(l.history)===o.historyText,historyIndex:l.historyIndex===o.historyIndex,document:l.view.containerEl.ownerDocument===o.document,parent:l.parent===o.parent,root:l.getRoot()===o.root,pinned:l.pinned===o.pinned,group:p.w.getGroup(l)===o.group}})()`);
    (result.preserved??=[]).push(fields);for(const[key,value]of Object.entries(fields))assert.equal(value,true,key);
  };
  const historyBytes=()=>readFile(join(directory,'.obsidian/vault-dotnet-web-history.json'));
  const allExpected=bytes=>assert.deepEqual(JSON.parse(bytes),WEB_HISTORY_MENU_DATA);
  try{
    await evaluate(invoke(beginWindowRealmAudit));
    if(!await evaluate('app.core.isEnabled("webviewer")')){await evaluate('app.core.setEnabled("webviewer",true)');enabledByFixture=true;}
    result.initial=await evaluate(`(async()=>{const w=app.workspace,v=app.vault,active=w.activeLeaf,p=globalThis.__webHistoryPaneFixture={w,v,active,lastFile:w.lastFile,parentDimension:active.parent.dimension,layout:JSON.stringify(w.getLayout()),recents:w.recentFiles.serialize(),mode:app.appearance.mode,owned:[],original:w.leaves().map(l=>({l,view:l.view,text:l.view.editor?.getValue(),editor:l.view.editor,session:l.session,document:l.session?.document,history:l.history,parent:l.parent,root:l.getRoot(),pinned:l.pinned,group:w.getGroup(l)}))};const main=w.createLeafBySplit(active);p.owned.push(main);p.main=main;await main.setViewState({type:'webviewer-history',state:{},active:false});w.setActiveLeaf(active,{focus:false});await w.whenIdle();return{main:main.id,active:active.id,headerHidden:main.view.headerEl.hidden}})()`);prepared=true;
    await wait('!!__webHistoryPaneFixture.main.view.snapshot&&!__webHistoryPaneFixture.main.view.refreshing','actual loaded saved Web history');
    assert.equal(await evaluate('__webHistoryPaneFixture.main.view.snapshot.history.entries.length'),3);
    if(baseline){
      assert.equal(result.initial.headerHidden,true);await capture('web-history-pane-baseline-header');
      await pointer(`[data-tab-id=${q(result.initial.main)}]`,'right');await wait('!!document.querySelector(".menu[role=menu]")','actual before history tab menu');
      result.beforeRows=await evaluate('[...document.querySelectorAll(".menu [data-menu-title]")].map(e=>e.dataset.menuTitle)');
      assert.equal(result.beforeRows.includes('Clear history'),false);await capture('web-history-pane-baseline-tab-menu');await press('Escape','Escape',27);
      accept('The unchanged native Web history hides its shared header and its actual tab menu omits Clear history.');
    }else{
      assert.equal(result.initial.headerHidden,false);
      await command('Emulation.setDeviceMetricsOverride',{width:1400,height:900,deviceScaleFactor:1,mobile:false});
      result.peer=await evaluate(`(async()=>{const p=__webHistoryPaneFixture,l=p.w.createTab(p.active.parent);p.owned.push(l);p.peer=l;await l.setViewState({type:'markdown',state:{file:'History menu peer.md',mode:'source',source:true},active:true});p.peerInitial=l.view.editor.getValue();return{id:l.id}})()`);
      await pointer(`[data-leaf-id=${q(result.peer.id)}] .cm-content`);await press('End','End',35,2);await command('Input.insertText',{text:'\nUnwritten independent history menu draft Ω'});await press('Home','Home',36,2);await command('Input.insertText',{text:'Discarded history branch Ω\n'});await press('z','KeyZ',90,2);
      result.peerHistory=await evaluate(`(()=>{const p=__webHistoryPaneFixture,l=p.peer,e=l.view.editor,s=e.cm.state,c=app.plugins.modules['@codemirror/commands'];p.peerOwner={editor:e,session:l.session,saved:l.session.document,text:e.getValue(),cm:e.cm,doc:s.doc,selection:s.selection,undo:c.undoDepth(s),redo:c.redoDepth(s),undoHistory:s.field(c.historyField),history:l.history,historyText:JSON.stringify(l.history),historyIndex:l.historyIndex,document:l.view.containerEl.ownerDocument,parent:l.parent,root:l.getRoot(),pinned:l.pinned,group:p.w.getGroup(l)};if(!l.session.dirty)throw Error('The peer must retain its actual unwritten draft');return{undo:p.peerOwner.undo,redo:p.peerOwner.redo}})()`);assert.ok(result.peerHistory.undo>0);assert.ok(result.peerHistory.redo>0);
      const original=await historyBytes();allExpected(original);result.historyBefore={bytes:original.length,data:JSON.parse(original)};
      const rows=await menu(main,result.initial.main,'main-inactive-menu');const clear=rows.find(r=>r.title==='Clear history');assert.ok(clear?.painted);assert.equal(clear.disabled,false);assert.equal(await evaluate('app.workspace.activeLeaf.id'),result.peer.id);await press('Escape','Escape',27);await preserved();
      accept('The actual inactive Web history tab offers a painted Clear history action without activation, clearing or peer draft/history changes.');
      await pointer(`[data-leaf-id=${q(result.initial.main)}] [data-workspace-action=pane-options]`);await wait('!!document.querySelector(".menu [data-web-history-pane-action=clear]")','actual restored history header menu');await capture('web-history-pane-main-header-menu');result.headerActive=await evaluate('app.workspace.activeLeaf.id');assert.equal(result.headerActive,result.initial.main,'A header pointer selects its owning pane, matching the retained default reference');await press('Escape','Escape',27);await evaluate('app.workspace.setActiveLeaf(__webHistoryPaneFixture.peer,{focus:false})');await preserved();
      accept('The restored visible shared history header ellipsis opens its actual menu with the reference eraser row.');
      const mainSearch=`[data-leaf-id=${q(result.initial.main)}] [data-web-history-search]`;
      await pointer(mainSearch);await command('Input.insertText',{text:'Second'});await wait('__webHistoryPaneFixture.main.view.list.children.length===1','one actually filtered history row');await evaluate('app.workspace.setActiveLeaf(__webHistoryPaneFixture.peer,{focus:false})');
      await menu(main,result.initial.main,'main-review-menu');await pointer('.menu [data-web-history-pane-action=clear]');await wait('!__webHistoryPaneFixture.main.view.confirmation.hidden','real all-history review');result.mainReview=await evaluate(`(()=>{const v=__webHistoryPaneFixture.main.view;return{shown:v.list.children.length,all:v.review.snapshot.history.entries.length,query:v.review.query,text:v.confirmation.textContent,documentOwn:v.confirmation.ownerDocument===v.containerEl.ownerDocument}})()`);assert.equal(result.mainReview.shown,1);assert.equal(result.mainReview.all,3);assert.equal(result.mainReview.query,null);assert.equal(result.mainReview.documentOwn,true);await capture('web-history-pane-main-review');await pointer(`[data-leaf-id=${q(result.initial.main)}] [data-web-history-action=cancel-clear]`);assert.ok((await historyBytes()).equals(original));await preserved();
      accept('Menu Clear reviews all three captured saved visits despite a one-row filter; actual Cancel leaves the exact original history bytes and independent Undo/Redo branches.');
      await menu(main,result.initial.main,'main-stale-menu');await pointer('.menu [data-web-history-pane-action=clear]');await wait('!__webHistoryPaneFixture.main.view.confirmation.hidden','review before real pin change');
      await menu(main,result.initial.main,'main-pin-menu');await pointer('.menu [data-menu-title=Pin]');await wait('__webHistoryPaneFixture.main.pinned','actual pin ownership change');await pointer(`[data-leaf-id=${q(result.initial.main)}] [data-web-history-action=confirm-clear]`);await wait('__webHistoryPaneFixture.main.view.error.textContent.includes("no longer active")','visible retired review refusal');await capture('web-history-pane-stale-review');assert.ok((await historyBytes()).equals(original));
      await menu(main,result.initial.main,'main-unpin-menu');await pointer('.menu [data-menu-title=Unpin]');await wait('!__webHistoryPaneFixture.main.pinned','actual unpin');await preserved();
      accept('An actual pin change retires an already-open clear review; its real Confirm refuses visibly without changing any history bytes or independent owner.');
      await evaluate(`(()=>{const p=__webHistoryPaneFixture;if(p.v.readOnly)throw Error('This fixture must start as the genuine writable native vault');p.readOnlyCapabilityProbe={descriptor:Object.getOwnPropertyDescriptor(p.v,'readOnly')};Object.defineProperty(p.v,'readOnly',{configurable:true,value:true})})()`);
      const readOnlyRows=await menu(main,result.initial.main,'readonly-capability-menu');assert.equal(readOnlyRows.find(r=>r.title==='Clear history').disabled,true);await pointer('.menu [data-web-history-pane-action=clear]');assert.equal(await evaluate('__webHistoryPaneFixture.main.view.review===null'),true);await press('Escape','Escape',27);assert.ok((await historyBytes()).equals(original));
      result.readOnlyCapability=await evaluate(`(()=>{const p=__webHistoryPaneFixture,b=p.readOnlyCapabilityProbe,current=Object.getOwnPropertyDescriptor(p.v,'readOnly');if(current?.value!==true)throw Error('Read-only probe ownership changed');if(b.descriptor)Object.defineProperty(p.v,'readOnly',b.descriptor);else delete p.v.readOnly;p.readOnlyCapabilityProbe=null;if(p.v.readOnly)throw Error('The original writable capability did not restore');return{boundary:'Temporary own readOnly descriptor only; the underlying native storage remains the actual writable fixture.',renderedDisabled:true,unchangedHistoryBytes:true,restored:true,genuineReadOnlyHostTested:false}})()`);await preserved();
      accept('At an explicitly declared read-only capability boundary, the actual native menu disables Clear history and trusted pointer input creates no review or write; the exact original capability restores.');
      await evaluate(`(()=>{const p=__webHistoryPaneFixture,h=p.main.view.provider.history,b=p.historyBarrier={entered:false};b.pending=h.serialize(async()=>{b.entered=true;await new Promise(resolve=>b.release=resolve)});})()`);await wait('__webHistoryPaneFixture.historyBarrier.entered','owned history queue barrier');await pointer(`[data-leaf-id=${q(result.initial.main)}] [data-web-history-action=refresh]`);await wait('__webHistoryPaneFixture.main.view.refreshing','actual pending history refresh');
      const loading=await menu(main,result.initial.main,'main-loading-menu');assert.equal(loading.find(r=>r.title==='Clear history').disabled,true);await pointer('.menu [data-web-history-pane-action=clear]');assert.equal(await evaluate('__webHistoryPaneFixture.main.view.review===null'),true);assert.ok((await historyBytes()).equals(original));await press('Escape','Escape',27);await evaluate('__webHistoryPaneFixture.historyBarrier.release()');await wait('!__webHistoryPaneFixture.main.view.refreshing','actual history refresh completed');await preserved();
      accept('An actual refresh waiting behind a controlled owned history queue disables Clear history; releasing the original queue restores its saved snapshot without a write.');
      result.popup=await evaluate(`(async()=>{const p=__webHistoryPaneFixture,l=p.w.getLeaf('window');p.owned.push(l);p.popup=l;p.popupWindow=l.getRoot();p.popupSurface=p.popupWindow.surface;await l.setViewState({type:'webviewer-history',state:{query:'Second'},active:false});p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle();return{id:l.id,name:l.getRoot().surface.name}})()`);popup=await connectWindow(result.popup.name);await wait('!!__webHistoryPaneFixture.popup.view.snapshot&&!__webHistoryPaneFixture.popup.view.refreshing','actual popup history snapshot');
      const popupRows=await menu(popup,result.popup.id,'popup-inactive-menu');assert.ok(popupRows.some(r=>r.title==='Clear history'&&r.painted&&!r.disabled));assert.equal(await evaluate('app.workspace.activeLeaf.id'),result.peer.id);await pointer('.menu [data-web-history-pane-action=clear]','left',popup);await popup.wait('!!document.querySelector(".web-history-confirm:not([hidden])")','actual popup source review');result.popupReview=await evaluate(`(()=>{const p=__webHistoryPaneFixture,v=p.popup.view;return{documentOwn:v.confirmation.ownerDocument===p.popupSurface.document,shown:v.list.children.length,all:v.review.snapshot.history.entries.length,mainHasReview:!p.main.view.confirmation.hidden}})()`);assert.equal(result.popupReview.documentOwn,true);assert.equal(result.popupReview.mainHasReview,false);assert.equal(result.popupReview.all,3);await capture('web-history-pane-popup-review',{command:popup.command});await popup.press('Escape','Escape',27);await wait('__webHistoryPaneFixture.popup.view.confirmation.hidden','popup Escape cancellation');assert.ok((await historyBytes()).equals(original));await preserved();
      accept('An actual inactive popup menu reviews its captured history in that popup only; trusted Escape cancels without a write or an independent main editor change.');
      await evaluate(`app.appearance.mode='moonstone';app.appearance.applyMode()`);await popup.command('Emulation.setDeviceMetricsOverride',{width:420,height:560,deviceScaleFactor:1,mobile:false});await popup.command('Emulation.setFocusEmulationEnabled',{enabled:true});await popup.command('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});await popup.wait('innerWidth===420&&innerHeight===560&&document.hasFocus()','painted narrow popup');await menu(popup,result.popup.id,'popup-light-narrow-menu',true);await popup.press('Escape','Escape',27);await popup.command('Emulation.setDeviceMetricsOverride',{width:900,height:700,deviceScaleFactor:1,mobile:false});await popup.command('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});await evaluate(`app.appearance.mode='obsidian';app.appearance.applyMode()`);await preserved();
      accept('The actual popup menu remains reachable by Shift+F10 in an emulated 420×560 light viewport and returns to dark normal size with the independent document/selection/Undo history exact.');
      await menu(popup,result.popup.id,'popup-clear-menu',true);await pointer('.menu [data-web-history-pane-action=clear]','left',popup);await popup.wait('!!document.querySelector(".web-history-confirm:not([hidden])")','real popup clear review');await pointer('[data-web-history-action=confirm-clear]','left',popup);await wait('!__webHistoryPaneFixture.popup.view.busy&&!__webHistoryPaneFixture.popup.view.refreshing&&__webHistoryPaneFixture.popup.view.snapshot.history.entries.length===0','acknowledged real history clear');
      const cleared=await historyBytes();assert.deepEqual(JSON.parse(cleared),{...WEB_HISTORY_MENU_DATA,entries:[]});await writeFile(join(process.env.SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR??directory,'history-cleared.json'),cleared);result.cleared={bytes:cleared.length,data:JSON.parse(cleared)};await capture('web-history-pane-popup-cleared',{command:popup.command});await preserved();
      const emptyRows=await menu(popup,result.popup.id,'popup-empty-menu');assert.equal(emptyRows.find(r=>r.title==='Clear history').disabled,true);await popup.press('Escape','Escape',27);
      accept('Actual popup Confirm clears all three reviewed visits through acknowledged configuration persistence, retains opaque/settings data exactly and disables Clear history for the real empty snapshot.');
      await pointer('[data-web-history-action=undo]','left',popup);await wait('!__webHistoryPaneFixture.popup.view.busy&&!__webHistoryPaneFixture.popup.view.refreshing&&__webHistoryPaneFixture.popup.view.snapshot.history.entries.length===3','actual history Undo');allExpected(await historyBytes());await capture('web-history-pane-popup-undo',{command:popup.command});
      await pointer('[data-web-history-action=redo]','left',popup);await popup.wait('!!document.querySelector(".web-history-confirm:not([hidden])")','actual Redo review');await capture('web-history-pane-popup-redo-review',{command:popup.command});await pointer('[data-web-history-action=cancel-clear]','left',popup);allExpected(await historyBytes());
      await pointer('[data-web-history-action=redo]','left',popup);await popup.wait('!!document.querySelector(".web-history-confirm:not([hidden])")','fresh Redo review');await pointer('[data-web-history-action=confirm-clear]','left',popup);await wait('!__webHistoryPaneFixture.popup.view.busy&&!__webHistoryPaneFixture.popup.view.refreshing&&__webHistoryPaneFixture.popup.view.snapshot.history.entries.length===0','actual confirmed Redo');assert.deepEqual(JSON.parse(await historyBytes()),{...WEB_HISTORY_MENU_DATA,entries:[]});
      await pointer('[data-web-history-action=undo]','left',popup);await wait('!__webHistoryPaneFixture.popup.view.busy&&!__webHistoryPaneFixture.popup.view.refreshing&&__webHistoryPaneFixture.popup.view.snapshot.history.entries.length===3','actual final Undo');const restored=await historyBytes();allExpected(restored);await writeFile(join(process.env.SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR??directory,'history-restored.json'),restored);result.restored={bytes:restored.length,data:JSON.parse(restored)};await capture('web-history-pane-popup-restored',{command:popup.command});await preserved();
      accept('Trusted actual Undo restores visit identities/order/opaque fields and recording/settings; Redo requires its own review, Cancel retains them, confirmed Redo removes them and final Undo restores exact original data.');
      result.hidden=await evaluate(`(async()=>{const p=__webHistoryPaneFixture,l=p.w.createTab(p.popup.parent);p.owned.push(l);await l.setViewState({type:'empty',state:{},active:true});await p.w.whenIdle();return{id:l.id}})()`);await pointer(`[data-tab-id=${q(result.popup.id)}]`,'right',popup);await popup.wait('!!document.querySelector(".menu[role=menu]")','actual hidden history tab menu');assert.equal(await popup.evaluate('document.querySelectorAll("[data-web-history-pane-action]").length'),0);await capture('web-history-pane-popup-hidden-tab-menu',{command:popup.command});await popup.press('Escape','Escape',27);await preserved();
      accept('The actual hidden Web history tab keeps ordinary tab actions and omits the pane-specific destructive history action.');
    }
  }catch(error){result.error=error.stack;try{result.failureState=await evaluate(`(()=>{const p=globalThis.__webHistoryPaneFixture;return{active:app.workspace.activeLeaf.id,main:p?.main&&{id:p.main.id,pinned:p.main.pinned,refreshing:p.main.view.refreshing,busy:p.main.view.busy,error:p.main.view.error?.textContent,count:p.main.view.snapshot?.history.entries.length,review:p.main.view.confirmation?.textContent,reviewHidden:p.main.view.confirmation?.hidden},peer:p?.peer&&{id:p.peer.id,text:p.peer.view.editor?.getValue()},popup:p?.popup&&{id:p.popup.id,refreshing:p.popup.view.refreshing,busy:p.popup.view.busy,error:p.popup.view.error?.textContent,count:p.popup.view.snapshot?.history.entries.length,review:p.popup.view.confirmation?.textContent,reviewHidden:p.popup.view.confirmation?.hidden}}})()`);}catch{}throw error;}
  finally{
    popup?.disconnect();
    if(prepared)result.cleanup=await evaluate(invoke(cleanupHistoryMenuFixture));
    result.realmAudit=await evaluate(invoke(finishWindowRealmAudit));
    if(enabledByFixture){await evaluate('app.core.setEnabled("webviewer",false)');const current=JSON.parse(await readFile(corePath));assert.equal(current.webviewer,false);if(!Object.hasOwn(coreInitial,'webviewer'))delete current.webviewer;assert.deepEqual(current,coreInitial);await writeFile(corePath,coreBytes);}
  }
  for(const key of['originalOwnersExact','ownedViewsReleased','activeRestored','layoutRestored','recentsRestored'])assert.equal(result.cleanup[key],true,key);assert.deepEqual(result.cleanup.layoutBefore,result.cleanup.layoutAfter);result.status='passed';return result;
}
