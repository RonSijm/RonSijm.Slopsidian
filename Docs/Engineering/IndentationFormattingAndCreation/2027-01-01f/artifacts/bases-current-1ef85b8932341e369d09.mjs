import {observeBaseUiAction} from './observe-base-ui-actions-v3.mjs';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';

const q=JSON.stringify,invoke=(fn,...args)=>'('+fn.toString()+')('+args.map(q).join(',')+')';

// Explicit synthetic fault port on one existing embed's active callback.
// The original writer, production guards and real UI gestures are preserved.
export async function exerciseUnavailableUiGuard({page,out,report,save,choose,open,review,cancel,capture,task}) {
  const output=join(out,'unavailable-ui-guard.json'),ownerToken=randomUUID(),record={schemaVersion:1,status:'preparing-explicit-synthetic-active-port',sourceFingerprint:report.sourceFingerprint,sourceInputs:report.sourceInputs,scope:'Actual inline New/Review/Create/Cancel UI with one explicitly synthetic, exact-owned options.active=false callback. No physical read-only/owner retirement claim, no production current/getAdapterOwner guard probes, no writer replacement or invocation, no queued retry. All ordinary positive creates remain separate.',port:{property:'BaseEmbed.options.active',ownerToken,kind:'Exact-owned data descriptor replacement with a false callback; original value/flags restored.'},observations:[],captures:[],errors:[]};
  await writeFile(output,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
  const persist=async(label,value)=>{record.observations.push({label,value});await writeFile(output,JSON.stringify(record,null,2)+'\n');};
  let primary,installed=false;
  try{
    await choose('inline');await open();const plan=await review('Rows/Unavailable guard Ω');
    assert.equal(plan.path,'Rows/Unavailable guard Ω.md');assert.equal(plan.preAckReceipt.attempted,false);assert.equal(plan.preAckReceipt.document,null);
    const initial=await page.evaluate(invoke((path,ownerToken)=>{
      const key='__bcUnavailableUiFaultV7';if(Object.hasOwn(globalThis,key))throw Error('Owned unavailable UI port already exists');
      const embed=__bc.embed,modal=__bc.modal,held=__bc.review,options=embed.options,descriptor=Object.getOwnPropertyDescriptor(options,'active');
      if(!descriptor||!Object.hasOwn(descriptor,'value')||typeof descriptor.value!=='function'||!descriptor.configurable||!descriptor.writable)throw Error('Exact inline active own data descriptor is unavailable');
      const leaf=__bc.inline,view=leaf.view,editor=view.editor,session=view.session,cm=editor.cm;
      const f={ownerToken,embed,modal,held,options,descriptor,path,writer:app.vault.create,events:[],eventCount:0,portCalls:0,installed:false,restored:false,ref:null,owner:{leaf,view,editor,session,cm,doc:cm.state.doc,selection:cm.state.selection,saved:session.document,text:session.text,dirty:session.dirty,parent:leaf.parent,history:leaf.history,historyJSON:JSON.stringify(leaf.history),historyIndex:leaf.historyIndex}};
      f.port=function(){f.portCalls++;return false};
      f.snapshot=function(){const active=Object.getOwnPropertyDescriptor(f.options,'active'),v=f.owner.leaf.view,e=v.editor,s=v.session,c=e.cm;return{sameModal:__bc.modal===f.modal,sameHeldReview:f.modal.review===f.held,sameWriter:app.vault.create===f.writer,open:f.modal.isOpen,connected:f.modal.containerEl.isConnected,stale:f.modal.stale,terminal:f.modal.terminal,busy:f.modal.busy,createDisabled:f.modal.action.disabled,editDisabled:f.modal.back.disabled,editorDisabled:f.modal.editor.disabled,status:f.modal.status.textContent,actionText:f.modal.action.textContent,receipt:f.held.receipt,portCalls:f.portCalls,createEvents:f.eventCount,eventPaths:f.events.map(value=>value.path),descriptorRestored:active?.value===f.descriptor.value&&active?.configurable===f.descriptor.configurable&&active?.enumerable===f.descriptor.enumerable&&active?.writable===f.descriptor.writable,portStillOwned:active?.value===f.port,sourceBindingRetired:f.embed.creationQuery?.source?.retired??null,destinationPresent:app.vault.files.has(f.path),owner:{sameView:v===f.owner.view,sameEditor:e===f.owner.editor,sameSession:s===f.owner.session,sameCM:c===f.owner.cm,sameCMDocument:c.state.doc===f.owner.doc,sameSelection:c.state.selection===f.owner.selection,sameSaved:s.document===f.owner.saved,sameText:s.text===f.owner.text,sameDirty:s.dirty===f.owner.dirty,sameParent:f.owner.leaf.parent===f.owner.parent,sameHistory:f.owner.leaf.history===f.owner.history&&f.owner.leaf.historyIndex===f.owner.historyIndex&&JSON.stringify(f.owner.leaf.history)===f.owner.historyJSON}}};
      f.restore=function(){if(f.restored)return;const current=Object.getOwnPropertyDescriptor(f.options,'active');if(!f.installed&&current?.value===f.descriptor.value&&current.configurable===f.descriptor.configurable&&current.enumerable===f.descriptor.enumerable&&current.writable===f.descriptor.writable){f.restored=true;return}if(current?.value!==f.port||current.configurable!==f.descriptor.configurable||current.enumerable!==f.descriptor.enumerable||current.writable!==f.descriptor.writable)throw Error('A different active descriptor owner was preserved');Object.defineProperty(f.options,'active',f.descriptor);f.restored=true};
      Object.defineProperty(globalThis,key,{configurable:true,value:f});f.ref=app.vault.on('create',file=>{f.eventCount++;if(f.events.length<8)f.events.push({path:file.path})});Object.defineProperty(options,'active',{...descriptor,value:f.port});f.installed=true;return f.snapshot();
    },plan.path,ownerToken));installed=true;await persist('installed-before-real-create-gesture',initial);
    assert.equal(initial.open,true);assert.equal(initial.sameHeldReview,true);assert.equal(initial.sameWriter,true);assert.equal(initial.createDisabled,false);assert.equal(initial.portStillOwned,true);assert.equal(initial.receipt.attempted,false);assert.equal(initial.receipt.document,null);assert.equal(initial.createEvents,0);
    await observeBaseUiAction({page,out,report,save,kind:'create',delivery:'cdp',label:'labelled synthetic inactive guard'},async()=>{
    await page.click('[data-bases-note-creation] [data-bases-note-create]');
    await page.wait('__bcUnavailableUiFaultV7.modal.isOpen&&__bcUnavailableUiFaultV7.modal.review===__bcUnavailableUiFaultV7.held&&__bcUnavailableUiFaultV7.modal.stale&&__bcUnavailableUiFaultV7.modal.action.disabled&&!__bcUnavailableUiFaultV7.modal.busy','same actual reviewed modal visibly invalidates synthetic unavailable authority');
    });
    await task('synthetic unavailable actual modal drains','__bcUnavailableUiFaultV7.modal.settled');
    const invalidated=await page.evaluate('__bcUnavailableUiFaultV7.snapshot()');await persist('actual-visible-refusal',invalidated);
    assert.equal(invalidated.open,true);assert.equal(invalidated.sameHeldReview,true);assert.equal(invalidated.sameWriter,true);assert.equal(invalidated.stale,true);assert.equal(invalidated.createDisabled,true);assert.equal(invalidated.editDisabled,true);assert.equal(invalidated.editorDisabled,true);assert.match(invalidated.status,/Creation was not attempted\.[\s\S]*Close and review again\./);assert.equal(invalidated.receipt.attempted,false);assert.equal(invalidated.receipt.completed,false);assert.equal(invalidated.receipt.document,null);assert.equal(invalidated.destinationPresent,false);assert.equal(invalidated.createEvents,0);assert.ok(invalidated.portCalls>=1);assert.ok(Object.values(invalidated.owner).every(Boolean));
    const restored=await page.evaluate('(()=>{const f=__bcUnavailableUiFaultV7;f.restore();return f.snapshot()})()');await persist('original-active-descriptor-restored',restored);
    assert.equal(restored.descriptorRestored,true);assert.equal(restored.portStillOwned,false);assert.equal(restored.sameWriter,true);assert.equal(restored.sameHeldReview,true);assert.equal(restored.stale,true);assert.equal(restored.createDisabled,true);assert.equal(restored.receipt.attempted,false);assert.equal(restored.receipt.completed,false);assert.equal(restored.receipt.document,null);assert.equal(restored.createEvents,0);
    await page.evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const noReplay=await page.evaluate('__bcUnavailableUiFaultV7.snapshot()');await persist('restored-condition-does-not-queue-replay',noReplay);
    assert.equal(noReplay.descriptorRestored,true);assert.equal(noReplay.sameWriter,true);assert.equal(noReplay.createDisabled,true);assert.equal(noReplay.receipt.attempted,false);assert.equal(noReplay.receipt.completed,false);assert.equal(noReplay.receipt.document,null);assert.equal(noReplay.destinationPresent,false);assert.equal(noReplay.createEvents,0);
    await capture('inline-unavailable-guard-visible-refusal');record.captures.push(report.captures.at(-1));
    await cancel();await choose('inline');await open();const fresh=await review('Rows/Fresh guard recovery Ω');
    const freshState=await page.evaluate(invoke(path=>({sameOriginalReview:__bc.review===__bcUnavailableUiFaultV7.held,open:__bc.modal.isOpen,createDisabled:__bc.modal.action.disabled,stale:__bc.modal.stale,status:__bc.modal.status.textContent,receipt:__bc.review.receipt,destinationPresent:app.vault.files.has(path),writerSame:app.vault.create===__bcUnavailableUiFaultV7.writer}),fresh.path));await persist('fresh-actual-review-after-restoration',freshState);
    assert.equal(fresh.path,'Rows/Fresh guard recovery Ω.md');assert.equal(freshState.sameOriginalReview,false);assert.equal(freshState.open,true);assert.equal(freshState.createDisabled,false);assert.equal(freshState.stale,false);assert.equal(freshState.receipt.attempted,false);assert.equal(freshState.receipt.completed,false);assert.equal(freshState.receipt.document,null);assert.equal(freshState.destinationPresent,false);assert.equal(freshState.writerSame,true);
    await capture('inline-unavailable-guard-fresh-review');record.captures.push(report.captures.at(-1));await cancel();
    const final=await page.evaluate(invoke(path=>{const f=__bcUnavailableUiFaultV7;return{...f.snapshot(),freshDestinationPresent:app.vault.files.has(path),anyCreationModal:document.querySelector('[data-bases-note-creation]')!==null}},fresh.path));await persist('fresh-review-cancelled-and-original-remains-unattempted',final);
    assert.equal(final.open,false);assert.equal(final.anyCreationModal,false);assert.equal(final.descriptorRestored,true);assert.equal(final.sameWriter,true);assert.equal(final.createEvents,0);assert.equal(final.destinationPresent,false);assert.equal(final.freshDestinationPresent,false);assert.equal(final.receipt.attempted,false);assert.equal(final.receipt.completed,false);assert.equal(final.receipt.document,null);assert.ok(Object.values(final.owner).every(Boolean));
    record.status='passed-actual-ui-with-labelled-synthetic-active-port';record.result={visibleRefusal:true,sameReviewedModal:true,disabledCreate:true,zeroCreateEvents:true,zeroAttemptedWrites:true,noQueuedReplay:true,exactDescriptorRestored:true,writerUnchanged:true,freshReviewOpenedAndCancelled:true,ownerPreserved:true,acknowledgedCreatesAdded:0};
  }catch(error){primary=error;record.status='failed-actual-ui-synthetic-active-port';record.error=error.stack;throw error}
  finally{
    try{
      record.cleanup=await page.evaluate(invoke(ownerToken=>{
        const key='__bcUnavailableUiFaultV7',f=globalThis[key];if(!f)return{present:false,errors:[]};if(f.ownerToken!==ownerToken)return{present:false,errors:[{step:'global ownership',error:'A different global handle owner was preserved.'}]};const errors=[];let state=null,refRemoved=false,globalRemoved=false;
        try{f.restore()}catch(error){errors.push({step:'descriptor restoration; newer owner preserved',error:error.stack??String(error)})}
        try{state=f.snapshot();if(!state.descriptorRestored)errors.push({step:'descriptor verification',error:'The original descriptor is no longer current; its newer owner was preserved.'})}catch(error){errors.push({step:'scalar snapshot',error:error.stack??String(error)})}
        finally{
          try{if(f.ref){f.ref.emitter.offref(f.ref);f.ref=null}refRemoved=true}catch(error){errors.push({step:'owned vault event ref removal',error:error.stack??String(error)})}
          finally{try{if(globalThis[key]===f){delete globalThis[key];globalRemoved=true}else errors.push({step:'global cleanup',error:'A different global handle owner was preserved.'})}catch(error){errors.push({step:'exact-owned global cleanup',error:error.stack??String(error)})}}
        }
        return{present:true,descriptorRestored:state?.descriptorRestored??null,sameWriter:state?.sameWriter??null,createEvents:state?.createEvents??null,receipt:state?.receipt??null,refRemoved,globalRemoved,errors};
      },ownerToken));
      if(record.cleanup.errors?.length){record.errors.push(...record.cleanup.errors);if(!primary)primary=new Error('Synthetic active port cleanup was incomplete; all cleanup steps were attempted and evidence retained');}
    }catch(error){record.errors.push({phase:'exact-owned restoration before abort',error:error.stack});if(!primary)primary=error;}
    record.installationReturned=installed;
    await writeFile(output,JSON.stringify(record,null,2)+'\n');report.unavailableUIGuard={path:output,status:record.status,scope:record.scope,result:record.result??null,cleanup:record.cleanup??null,errors:record.errors};await save();
    if(primary&&record.status==='passed-actual-ui-with-labelled-synthetic-active-port')throw primary;
  }
  return record;
}
