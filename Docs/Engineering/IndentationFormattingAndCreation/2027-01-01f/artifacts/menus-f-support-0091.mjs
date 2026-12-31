import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";

export async function connectCdp(url,{timeoutMs=10000}={}) {
  const socket=new WebSocket(url);await once(socket,"open");let sequence=0,closed=false;
  const pending=new Map(),listeners=new Set();
  const evaluationPrefix="slopsidian-performance-"+randomUUID();let evaluationSequence=0;
  const settle=()=>{closed=true;for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error("Owned CDP target closed: "+p.method))}pending.clear()};
  socket.addEventListener("close",settle);socket.addEventListener("error",settle);
  socket.addEventListener("message",e=>{const message=JSON.parse(e.data),p=pending.get(message.id);if(p){pending.delete(message.id);clearTimeout(p.timer);message.error?p.reject(Error(p.method+": "+message.error.message)):p.resolve(message.result)}for(const listener of listeners)listener(message)});
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{if(closed){reject(Error("Owned CDP connection is closed"));return}const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timed out: "+method))},timeoutMs);pending.set(id,{method,timer,resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
  const evaluate=async(expression,sessionId)=>{
    const key="__slopsidianBudgetEvaluation_"+evaluationPrefix.replaceAll("-", "_")+"_"+(++evaluationSequence);
    try{
      // Root the owned command promise before the inspector awaits it. Keeping
      // evaluation and await in one request also preserves rejection handling.
      const wrapped=`(()=>{const task=Promise.resolve((0,eval)(${JSON.stringify(expression)}));Object.defineProperty(globalThis,${JSON.stringify(key)},{value:task,configurable:true});task.catch(()=>{});return task})()`;
      const r=await send("Runtime.evaluate",{expression:wrapped,returnByValue:true,awaitPromise:true,allowUnsafeEvalBlockedByCSP:true},sessionId);
      assert.ok(!r.exceptionDetails,r.exceptionDetails?.exception?.description??r.exceptionDetails?.text);return r.result.value;
    }catch(error){error.message+="; owned expression: "+expression.slice(0,240);throw error}
    finally{
      if(!closed)try{await send("Runtime.evaluate",{expression:`delete globalThis[${JSON.stringify(key)}]`,returnByValue:true},sessionId)}
      catch(error){if(!closed&&!/Cannot find context|Inspected target|Target closed/i.test(error.message))throw error}
    }
  };
  const wait=async(expression,label,timeout=60000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await evaluate("Boolean("+expression+")"))return;await delay(25)}throw Error("Timed out waiting for "+label)};
  const press=async(key,code,keyCode,modifiers=0)=>{for(const type of["rawKeyDown","keyUp"])await send("Input.dispatchKeyEvent",{type,key,code,windowsVirtualKeyCode:keyCode,modifiers})};
  const click=async selector=>{const p=await evaluate(`(async()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled||!e.checkVisibility())throw Error('Missing budget control');e.scrollIntoView({block:'nearest'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Covered budget control');return{x,y}})()`);for(const type of["mouseMoved","mousePressed","mouseReleased"])await send("Input.dispatchMouseEvent",{type,...p,...(type==="mouseMoved"?{}:{button:"left",clickCount:1})})};
  return{socket,send,evaluate,wait,press,click,onEvent(fn){listeners.add(fn);return()=>listeners.delete(fn)},close(){settle();socket.close()},get closed(){return closed}};
}
