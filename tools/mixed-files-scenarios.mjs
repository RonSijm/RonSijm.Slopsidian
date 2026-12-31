import assert from'node:assert/strict';
import{beginBookmarkFiles,finishBookmarkFiles}from'./bookmark-file-actions-scenarios.mjs';
import{beginWindowRealmAudit,finishWindowRealmAudit}from'./window-menu-scenarios.mjs';
import{prepareMoveOwners,finishMoveOwners}from'./file-move-product-scenarios.mjs';
import{prepareMixedOwners,cleanupMixedOwners,snapshotMixedCopies}from'./mixed-files-owners.mjs';
import{checkMixedFilesProduct}from'./mixed-files-product-scenarios.mjs';
const q=JSON.stringify,invoke=(fn,...args)=>`(${fn.toString()})(${args.map(q).join(',')})`;
async function prepareMixedFiles(){
 const p=__bookmarkFileCase,w=p.w,n=p.mixedFiles={menus:[],refs:[],popupWindow:null};
 const other=app.vault.getFileByPath('Move Ω source/Other.md');p.files.push(other);p.contents.push(await app.vault.read(other));p.paths.push(other.path);
 const popup=w.getLeaf('window');p.owned.push(popup);await popup.openFile(other);n.popupWindow=popup.getRoot();n.popupSurface=n.popupWindow.surface;
 n.main=w.createLeafBySplit(p.peer,'vertical');p.owned.push(n.main);await n.main.setViewState({type:'file-explorer',state:{},active:false});
 n.popup=w.createTab(popup.parent);p.owned.push(n.popup);await n.popup.setViewState({type:'file-explorer',state:{},active:false});
 for(const name of['file-menu','files-menu'])n.refs.push(w.on(name,(_menu,files,source)=>n.menus.push({name,source,paths:(Array.isArray(files)?files:[files]).map(f=>f.path)})));
 w.setActiveLeaf(n.popup,{focus:false});w.setActiveLeaf(n.main,{focus:false});await w.whenIdle();return{main:n.main.id,popup:n.popup.id,popupName:n.popupSurface.name,readOnly:app.vault.readOnly};
}
async function finishMixedFiles(finish){
 const p=__bookmarkFileCase,n=p.mixedFiles,w=p.w;for(const ref of n.refs)w.offref(ref);const result=await finish();
 if(w.windows.includes(n.popupWindow)&&!n.popupWindow.closeRequested&&!n.popupWindow.releasing){await w.closeWindow(n.popupWindow);await w.whenIdle()}
 for(let i=0;i<100&&w.windows.includes(n.popupWindow);i++)await new Promise(r=>setTimeout(r,20));if(w.windows.includes(n.popupWindow)||!n.popupSurface.isClosed())throw Error('Owned mixed Files popup was not released');
 if(n.disposeProbe){await n.disposeProbe();if(n.counts.opened!==1||n.counts.closed!==1||n.counts.frames!==1)throw Error('Owned mixed Files probe did not close once')}
 return{...result,popupReleaseAcknowledged:true,probeReleased:true};
}
export async function checkMixedFiles({host,report,evaluate,command,press,wait,capture,connectWindow}){
 const detail=report.mixedFiles={status:'running',host,baseline:process.env.SLOPSIDIAN_MIXED_FILES_BASELINE==='1',checks:[],limits:['Actual synthetic local application in hidden/offscreen/unfocused windows; no picker, physical clipboard or external application.','Wider Files drag/drop/root/platform/private/latest-upstream equivalence remains in Beads.']},main={evaluate,command,press,wait};let prepared=false,ownerPrepared=false,popup,failure;
 const pass=message=>{detail.checks.push(message);report.checks.push(message);console.log('PASS '+message)};
 const pointer=async(client,selector,{button='left',modifiers=0}={})=>{const p=await client.evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e?.checkVisibility())throw Error('Missing mixed Files control '+${q(selector)});e.scrollIntoView({block:'nearest',inline:'nearest'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const b=e.getBoundingClientRect(),x=b.x+Math.min(18,b.width/2),y=b.y+b.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Covered mixed Files control');return{x,y}})()`);for(const type of['mouseMoved','mousePressed','mouseReleased'])await client.command('Input.dispatchMouseEvent',{type,...p,modifiers,...(type==='mouseMoved'?{}:{button,clickCount:1})});};
 try{
  await evaluate(invoke(beginBookmarkFiles,'Move Ω source/Target.md','Move independent peer.md'));prepared=true;await evaluate(invoke(beginWindowRealmAudit));detail.initial=await evaluate(invoke(prepareMixedFiles));popup=await connectWindow(detail.initial.popupName);await popup.wait('!!document.querySelector("[data-explorer-path]")','actual mixed Files popup');
  if(!detail.baseline){
   ownerPrepared=true;detail.owners=await evaluate(`(${prepareMixedOwners.toString()})(${prepareMoveOwners.toString()})`);await checkMixedFilesProduct({detail,main,popup,pointer,capture,pass});detail.status='passed';
  }else{
  for(const[client,id,label]of[[main,detail.initial.main,'main'],[popup,detail.initial.popup,'popup']]){
   const actual=await main.evaluate(`(()=>{const l=app.workspace.getLeafById(${q(id)});l.containerEl.dataset.mixedFilesPane=${q(label)};return'[data-mixed-files-pane="'+${q(label)}+'"]'})()`),row=path=>actual+' [data-explorer-path='+q(path)+']';
   await pointer(client,actual+' [data-workspace-action="pane-options"]');await client.wait('!!document.querySelector(".menu [data-explorer-action=select-notes]")','actual old Files selection menu');await pointer(client,'.menu [data-explorer-action=select-notes]');
   await pointer(client,row('Move item.fixturebin'));assert.equal(await client.evaluate(`document.querySelector(${q(row('Move item.fixturebin'))}).getAttribute('aria-selected')`),'false');
   await pointer(client,row('Move tree'));assert.equal(await client.evaluate(`document.querySelector(${q(row('Move tree'))}).getAttribute('aria-selected')`),'false');await capture('mixed-files-before-'+label,{command:client.command});
   await pointer(client,row('Move independent peer.md'));await pointer(client,row('Move links.md'),{modifiers:2});await client.wait(`document.querySelector(${q(actual)}).querySelectorAll('[data-explorer-selected="true"]').length===2`,'actual two-note selection');
   await pointer(client,row('Move independent peer.md'),{button:'right'});await client.wait('!!document.querySelector(".menu [data-file-move-action]")','actual old selected-row context menu');const menu=await client.evaluate('[...document.querySelectorAll(".menu [data-menu-title]")].map(e=>e.dataset.menuTitle)');assert.ok(menu.includes('Move file to...'));assert.equal(menu.some(t=>/^Move \d+ items/.test(t)),false);(detail.before??=[]).push({label,menu,foldersAndBinaryUnselected:true});await capture('mixed-files-before-'+label+'-menu',{command:client.command});await client.press('Escape','Escape',27);
  }
  detail.events=await evaluate('__bookmarkFileCase.mixedFiles.menus');assert.equal(detail.events.some(e=>e.name==='files-menu'),false);pass('Before product edits, actual main/popup Files selection skips folders and binary attachments, and a real two-note selected-row menu still dispatches one file instead of the selected list.');detail.status='passed';
  }
 }catch(error){failure=error;detail.status='failed';detail.error=error.stack;try{await capture('mixed-files-failure-main');if(popup)await capture('mixed-files-failure-popup',{command:popup.command})}catch(e){detail.captureError=String(e)}}
 finally{try{if(popup)await popup.press('Escape','Escape',27);await press('Escape','Escape',27);if(prepared){if(ownerPrepared){detail.finalCopies=await evaluate(invoke(snapshotMixedCopies));detail.ownerCleanup=await evaluate(`(${cleanupMixedOwners.toString()})(${finishMoveOwners.toString()})`);for(const v of Object.values(detail.ownerCleanup))assert.equal(v,true)}detail.cleanup=await evaluate(`(${finishMixedFiles.toString()})(${finishBookmarkFiles.toString()})`);for(const v of Object.values(detail.cleanup))assert.equal(v,true);detail.realmAudit=await evaluate(invoke(finishWindowRealmAudit));assert.equal(detail.realmAudit.restored,true);for(const r of detail.realmAudit.records){assert.deepEqual(r.errors,[]);assert.equal(r.pageHidden,true)}}}catch(error){failure??=error;detail.status='failed';detail.cleanupError=error.stack}popup?.disconnect()}
 if(failure)throw failure;return detail;
}
