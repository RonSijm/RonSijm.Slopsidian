import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

let sequence=0;
export async function installNoticeReadiness({key,token,selector}) {
  if(Object.hasOwn(globalThis,key))throw Error('Readiness observer already installed');
  const doc=document,target=doc.querySelector(selector),embed=__bc.embed,win=doc.defaultView;
  if(!target||target!==embed?.createNote||!win)throw Error('Missing exact current embedded New control');
  const workspace=app.workspace,vault=app.vault,host=embed.options.host,ids=new WeakMap();let nextId=0;
  const id=value=>{if(!value)return null;let n=ids.get(value);if(!n){n=++nextId;ids.set(value,n)}return n};
  const node=value=>value?{id:id(value),tag:value.tagName??null,classes:typeof value.className==='string'?value.className:null,text:(value.textContent??'').slice(0,600)}:null;
  const rect=value=>{const b=value.getBoundingClientRect();return{x:b.x,y:b.y,width:b.width,height:b.height}};
  const held={bc:__bc,workspace,vault,adapter:vault.adapter,root:vault.rootPath,activeLeaf:workspace.activeLeaf,view:workspace.activeLeaf?.view,embed,host,hostParent:host.parentElement,query:embed.creationQuery,source:embed.creationQuery?.source,model:embed.model,text:embed.text,selected:embed.selected,page:embed.page,search:embed.search.value,generation:embed.generation,savedBase:embed.savedBase};
  const regions=[...doc.querySelectorAll('.notice-container')];if(regions.length>1)throw Error('Ambiguous Notice region');
  const region=regions[0]??null,regionParent=region?.parentElement,mutations=[],errors=[],blocking=new Map();let observer=null,dropped=0;
  function changes(records){for(const change of records){if(mutations.length>=128){dropped++;continue}if(change.addedNodes.length>128||change.removedNodes.length>128)errors.push({where:'mutation node bound',error:'More than128 direct nodes in one change'});mutations.push({at:performance.now(),added:[...change.addedNodes].slice(0,128).map(node),removed:[...change.removedNodes].slice(0,128).map(node)})}}
  function snapshot(label){
    if(observer)changes(observer.takeRecords());
    const b=rect(target),point={x:b.x+b.width/2,y:b.y+b.height/2},hit=doc.elementFromPoint(point.x,point.y),notice=hit?.closest?.('.notice')??null;
    const owner={sameBC:__bc===held.bc,sameEmbed:__bc.embed===embed,sameWorkspace:app.workspace===workspace,sameVault:app.vault===vault,sameAdapter:vault.adapter===held.adapter,sameRoot:vault.rootPath===held.root,sameLeaf:workspace.activeLeaf===held.activeLeaf,sameView:workspace.activeLeaf?.view===held.view,sameHost:embed.options.host===host,sameHostParent:host.parentElement===held.hostParent,sameQuery:embed.creationQuery===held.query,sameSource:embed.creationQuery?.source===held.source,sameModel:embed.model===held.model,sameText:embed.text===held.text,sameSelected:embed.selected===held.selected,samePage:embed.page===held.page,sameSearch:embed.search.value===held.search,sameGeneration:embed.generation===held.generation,sameSavedBase:embed.savedBase===held.savedBase};
    const sameSelector=doc.querySelector(selector)===target,connected=target.isConnected&&host.isConnected,visible=target.checkVisibility(),covered=!target.contains(hit),noticeCover=Boolean(covered&&region?.isConnected&&notice?.isConnected&&region.contains(notice));
    if(noticeCover&&!blocking.has(notice))blocking.set(notice,{id:id(notice),firstObservedAt:performance.now()});
    const removed=new Set(mutations.flatMap(change=>change.removed.map(value=>value.id)));
    const blockers=[...blocking].map(([value,first])=>({...first,connected:value.isConnected,observedMs:performance.now()-first.firstObservedAt,matchingDirectRemoval:removed.has(first.id)}));
    let stopReason=null;
    if(!sameSelector||target.ownerDocument!==doc||doc.defaultView!==win||!Object.values(owner).every(Boolean))stopReason='selector-node-document-or-raw-owner-changed';
    else if(!connected||target.disabled||!visible)stopReason='target-removed-disabled-or-hidden';
    else if(dropped||errors.length||(region?.children.length??0)>128)stopReason='observation-incomplete';
    else if(covered&&!noticeCover)stopReason='coverer-is-not-a-connected-notice-in-the-captured-region';
    else if(noticeCover&&region.parentElement!==regionParent)stopReason='notice-region-owner-changed';
    else if(!covered&&blockers.some(value=>value.connected||!value.matchingDirectRemoval))stopReason='cover-cleared-without-observed-blocking-notice-removal';
    return{label,at:performance.now(),target:node(target),sameSelector,connected,disabled:target.disabled,visible,rect:b,point,hit:node(hit),covered,noticeCover,blockingNotice:noticeCover?node(notice):null,noticeRegion:{node:node(region),connected:region?.isConnected??false,parent:node(region?.parentElement),sameParent:region?.parentElement===regionParent,children:region?[...region.children].slice(0,128).map(node):[],count:region?.children.length??0},owner,blockers,stopReason};
  }
  const controller={token,snapshot,finish(){let final=null;try{final=snapshot('cleanup-before-original-owner-release')}catch(error){errors.push({where:'final snapshot',error:String(error)})}try{observer?.disconnect()}catch(error){errors.push({where:'observer cleanup',error:String(error)})}try{if(globalThis[key]===controller)delete globalThis[key];else errors.push({where:'global cleanup',error:'Newer owner preserved'})}catch(error){errors.push({where:'global cleanup',error:String(error)})}return{final,mutations,errors,dropped,scope:'Exact captured Notice region direct childList only; no Notice timer, hide, removal, class, style, pointer-events, owner evaluator or guard was invoked.'}}};
  Object.defineProperty(globalThis,key,{configurable:true,value:controller});
  if(region){observer=new win.MutationObserver(changes);observer.observe(region,{childList:true,subtree:false})}
  // Repeat only the shared click's ordinary nearest scroll/two-frame preparation.
  // The actual shared click below remains unchanged and performs its own final check.
  target.scrollIntoView({block:'nearest'});
  await new Promise(resolve=>win.requestAnimationFrame(()=>win.requestAnimationFrame(resolve)));
  return snapshot('first-pre-dispatch-check');
}

export async function withNoticeUncoveredNew({page,out,report,save,selector},operation) {
  assert.equal(selector,'[data-creation-driver-embed="current"] [data-bases-embed-create]');
  const number=++sequence,output=join(out,'new-note-hitability-'+String(number).padStart(3,'0')+'.json'),key='__basesNoticeReadiness',token=randomUUID(),started=performance.now();
  const record={schemaVersion:1,status:'preparing',sourceFingerprint:report.sourceFingerprint,sourceInputs:report.sourceInputs,phase:report.phase,selector,output,token,deadlineMs:60000,pollMs:250,states:[],transport:[],errors:[],renderer:null,originalOperationInvocations:0,clearRecordedBeforeOriginalOperation:false,scope:'Added bounded predispatch readiness for current embedded New only, using the existing page.wait default of 60000ms as a new explicit readiness bound. Original 10000ms CDP requests, shared exact-center click, 60000ms ACK and 10000ms normal exit are unchanged. Extra install/poll/flush roundtrips, ordinary nearest scroll/two frames and serialization can affect timing. No input replay, timer manipulation or product change. Node and renderer clocks have distinct origins.'};
  await writeFile(output,JSON.stringify(record,null,2)+'\n',{flag:'wx'});
  const socket=page.socket,originalSend=socket.send,descriptor=Object.getOwnPropertyDescriptor(socket,'send');let ready=false,primary=null,result;
  const error=(where,value)=>{if(record.errors.length<8)record.errors.push({where,error:value?.stack??String(value)})};
  const shadow=function(...args){try{const message=JSON.parse(String(args[0]));if(message.method?.startsWith('Input.')){if(record.transport.length<6)record.transport.push({elapsedMs:performance.now()-started,afterClearRecorded:ready,sameThis:this===socket,id:message.id,method:message.method,params:message.params});else error('input saturation','More than six input sends')}}catch(value){error('transport observation',value)}return Reflect.apply(originalSend,this,args)};
  Object.defineProperty(socket,'send',{configurable:true,writable:true,value:shadow});
  const flush=()=>writeFile(output,JSON.stringify(record,null,2)+'\n');
  const push=async state=>{assert.ok(record.states.length<256,'Readiness state saturation');record.states.push({elapsedMs:performance.now()-started,...state});await flush();assert.equal(state.stopReason,null,state.stopReason);assert.ok(performance.now()-started<60000,'Notice readiness deadline exceeded')};
  try{
    let state=await page.evaluate('('+installNoticeReadiness.toString()+')('+JSON.stringify({key,token,selector})+')');await push(state);
    while(state.covered){record.status='waiting-only-for-observed-connected-notice-removal';await flush();await delay(Math.min(250,Math.max(1,60000-(performance.now()-started))));assert.ok(performance.now()-started<60000,'Notice readiness deadline exceeded');state=await page.evaluate('(()=>{const c=globalThis['+JSON.stringify(key)+'];if(c?.token!=='+JSON.stringify(token)+')throw Error("Readiness owner changed");return c.snapshot("natural-notice-removal-poll")})()');await push(state)}
    record.status='clear-state-persisted-before-original-shared-click';record.clearRecordedBeforeOriginalOperation=true;await flush();ready=true;record.originalOperationInvocations++;result=await operation();record.status='original-shared-click-completed';
  }catch(value){primary=value;record.status='failed-evidence-retained';record.primaryError=value.stack??String(value)}
  finally{
    try{record.renderer=await page.evaluate('(()=>{const c=globalThis['+JSON.stringify(key)+'];if(!c)return null;if(c.token!=='+JSON.stringify(token)+')throw Error("Readiness cleanup owner changed");return c.finish()})()')}catch(value){error('renderer cleanup',value)}
    try{if(socket.send===shadow){if(descriptor)Object.defineProperty(socket,'send',descriptor);else delete socket.send}else error('transport cleanup','Newer send owner preserved')}catch(value){error('transport cleanup',value)}
    record.elapsedMs=performance.now()-started;await flush();(report.newNoteHitability??=[]).push({path:output,status:record.status,waited:record.states.some(s=>s.covered),states:record.states.length,errors:record.errors.length,originalOperationInvocations:record.originalOperationInvocations});await save();
  }
  if(primary)throw primary;
  assert.deepEqual(record.errors,[]);assert.ok(record.renderer?.final);assert.deepEqual(record.renderer.errors,[]);assert.equal(record.renderer.dropped,0);assert.equal(record.originalOperationInvocations,1);assert.equal(record.clearRecordedBeforeOriginalOperation,true);assert.ok(record.transport.every(value=>value.afterClearRecorded&&value.sameThis));assert.deepEqual(record.transport.map(value=>value.params.type),['mouseMoved','mousePressed','mouseReleased']);
  return result;
}
