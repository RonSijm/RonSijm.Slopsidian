import assert from 'node:assert/strict';
const q=JSON.stringify;
export async function focus(page){await page.send('Emulation.setFocusEmulationEnabled',{enabled:false});await page.send('Emulation.setFocusEmulationEnabled',{enabled:true})}
export async function point(page,selector,placement='center'){
 return page.evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e||!e.checkVisibility())throw Error('Missing painted drag target');e.scrollIntoView({block:'nearest'});await new Promise(r=>requestAnimationFrame(r));const b=e.getBoundingClientRect(),x=b.left+Math.min(80,b.width*.6),y=${q(placement)}==='before'?b.top+.4:${q(placement)}==='after'?b.bottom-.4:b.top+b.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Covered painted drag target');return{x,y}})()`);
}
export async function click(page,selector,modifiers=0){await focus(page);const p=await point(page,selector);for(const type of ['mouseMoved','mousePressed','mouseReleased'])await page.send('Input.dispatchMouseEvent',{type,...p,modifiers,...(type==='mouseMoved'?{}:{button:'left',clickCount:1})})}
export async function installTrace(page){await page.evaluate(`(()=>{if(globalThis.__bookmarkTreeTrace)return;globalThis.__bookmarkTreeTrace={started:null,events:[]};document.addEventListener('dragstart',event=>{__bookmarkTreeTrace.started={trusted:event.isTrusted,prevented:event.defaultPrevented,items:[...event.dataTransfer.types].map(mimeType=>({mimeType,data:event.dataTransfer.getData(mimeType)}))};__bookmarkTreeTrace.events.push({type:event.type,trusted:event.isTrusted})});for(const type of ['dragenter','dragover','drop','dragend'])document.addEventListener(type,event=>__bookmarkTreeTrace.events.push({type:event.type,trusted:event.isTrusted}),true)})()`)}
export async function gesture(fromPage,from,toPage,to,{placement='center',hover,beforeDrop,drop=true,finalPoint}={}){
 await focus(fromPage);await installTrace(fromPage);await installTrace(toPage);const start=await point(fromPage,from);let end=start;
 let intercepted=null,data=null;const unlisten=fromPage.onEvent(event=>{if(event.method==='Input.dragIntercepted')intercepted=event.params.data});
 await fromPage.send('Input.setInterceptDrags',{enabled:true});await fromPage.evaluate('__bookmarkTreeTrace.started=null');
 try{
  await fromPage.send('Input.dispatchMouseEvent',{type:'mouseMoved',...start});await fromPage.send('Input.dispatchMouseEvent',{type:'mousePressed',...start,button:'left',buttons:1,clickCount:1});
  await fromPage.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:start.x+16,y:start.y+2,button:'left',buttons:1});
  await fromPage.wait('__bookmarkTreeTrace.started!==null','trusted Bookmarks source gesture',10000);
  const started=await fromPage.evaluate('__bookmarkTreeTrace.started');assert.equal(started.trusted,true);assert.equal(started.prevented,false);assert.ok(started.items.length>0);
  data=intercepted??{items:started.items,dragOperationsMask:19};assert.ok(started.items.every(item=>data.items.some(actual=>actual.mimeType===item.mimeType&&actual.data===item.data)));end=finalPoint?await finalPoint():await point(toPage,to,placement);
  for(const type of ['dragEnter','dragOver'])await toPage.send('Input.dispatchDragEvent',{type,...end,data});
  if(hover)await hover(started,end);if(beforeDrop)await beforeDrop(started,end);
  end=finalPoint?await finalPoint():await point(toPage,to,placement);
  if(drop)for(const type of ['dragOver','drop'])await toPage.send('Input.dispatchDragEvent',{type,...end,data});
  else await toPage.send('Input.dispatchDragEvent',{type:'dragCancel',...end,data});
  return started;
 }finally{
  if(toPage!==fromPage&&data)await fromPage.send('Input.dispatchDragEvent',{type:'dragCancel',...start,data});
  await toPage.send('Input.dispatchMouseEvent',{type:'mouseReleased',...end,button:'left',clickCount:1});
  if(toPage!==fromPage){await fromPage.send('Input.dispatchMouseEvent',{type:'mouseReleased',...start,button:'left',clickCount:1});await toPage.send('Input.cancelDragging',{})}
  await fromPage.send('Input.setInterceptDrags',{enabled:false});await fromPage.send('Input.cancelDragging',{});unlisten();
 }
}
