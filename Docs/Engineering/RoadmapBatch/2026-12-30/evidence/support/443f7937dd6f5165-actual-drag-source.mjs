import assert from 'node:assert/strict';
import {connectCdp} from '../../../tools/performance/cdp.mjs';

/** Additional debugger observation only; the original host collectors retain their full error listeners. */
export async function attachActualDragSource(client,endpoint,connections){
 const {targetInfo}=await client.command('Target.getTargetInfo'),url=new URL(endpoint);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.protocol,'http:');
 const targets=await(await fetch(url.origin+'/json/list')).json(),target=targets.find(e=>e.id===targetInfo.targetId);assert.ok(target?.webSocketDebuggerUrl);
 const cdp=await connectCdp(target.webSocketDebuggerUrl);connections.push(cdp);const holder={last:null};
 cdp.onEvent(event=>{if(event.method==='Input.dragIntercepted')holder.last=event.params.data});await cdp.send('Runtime.enable');await cdp.send('Page.enable');
 Object.assign(client,{evaluate:cdp.evaluate,command:cdp.send,wait:cdp.wait,press:cdp.press,drag:holder});return client;
}
