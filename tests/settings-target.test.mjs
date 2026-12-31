import assert from "node:assert/strict";
import {afterEach,test} from "node:test";
import {connectSettingsTarget} from "../tools/settings-target.mjs";
const originals={fetch:globalThis.fetch,WebSocket:globalThis.WebSocket};
afterEach(()=>Object.assign(globalThis,originals));
function fixture(pages,names){
  const sockets=[];
  globalThis.fetch=async()=>({json:async()=>pages});
  globalThis.WebSocket=class extends EventTarget{
    static OPEN=1;readyState=0;commands=[];
    constructor(url){super();this.url=url;sockets.push(this);queueMicrotask(()=>{this.readyState=1;this.dispatchEvent(new Event("open"))})}
    send(text){const request=JSON.parse(text);this.commands.push(request);assert.notEqual(request.method,"Page.bringToFront");
      const result=request.method==="Runtime.evaluate"?{result:{value:request.params.expression==="window.name"?names[this.url]:true}}:{};
      queueMicrotask(()=>this.dispatchEvent(new MessageEvent("message",{data:JSON.stringify({id:request.id,result})})));}
    close(){if(this.readyState===3)return;this.readyState=3;this.dispatchEvent(new Event("close"))}
  };
  return sockets;
}
const page=(id,title="Same file")=>({id,type:"page",url:"about:blank",title,webSocketDebuggerUrl:"ws://owned/"+id});
test("named popup selection distinguishes duplicate view titles using read-only identity probes before enabling input",async()=>{
  const a=page("a"),b=page("b"),sockets=fixture([a,b],{[a.webSocketDebuggerUrl]:"slopsidian-popout-old",[b.webSocketDebuggerUrl]:"slopsidian-popout-target"});
  const remote=await connectSettingsTarget("http://127.0.0.1:12345",{targetWindowName:"slopsidian-popout-target"});assert.equal(remote.target,b);
  for(const probe of sockets.slice(0,2)){assert.equal(probe.readyState,3);assert.equal(probe.commands.length,1);assert.equal(probe.commands[0].method,"Runtime.evaluate");assert.equal(probe.commands[0].params.expression,"window.name")}
  assert.ok(sockets[2].commands.some(c=>c.method==="Emulation.setDeviceMetricsOverride"));remote.disconnect();assert.ok(sockets.every(s=>s.readyState===3));
});
test("default Settings selection keeps the fixed-title path without probing or accepting ambiguous pages",async()=>{
  const settings=page("settings","Settings"),other=page("other","Other"),sockets=fixture([settings,other],{});
  const remote=await connectSettingsTarget("http://127.0.0.1:12345");assert.equal(remote.target,settings);assert.equal(sockets.length,1);assert.equal(sockets[0].commands[0].method,"Runtime.enable");remote.disconnect();
  fixture([settings,page("duplicate","Settings")],{});await assert.rejects(connectSettingsTarget("http://127.0.0.1:12345"),/Only one matching/);
});
test("popup identity options reject arbitrary names, external origin selection and unsupported titles before discovery",async()=>{
  const sockets=fixture([],{});
  for(const options of [{targetWindowName:"anything"},{targetWindowName:"slopsidian-popout-target",origin:"https://example.invalid"},{targetTitle:"An arbitrary user window"}])await assert.rejects(connectSettingsTarget("http://127.0.0.1:12345",options));
  assert.equal(sockets.length,0);
});
test("duplicate owner names are rejected and all identity-probe sockets close before selection fails",async()=>{
  const a=page("a"),b=page("b"),name="slopsidian-popout-duplicate",sockets=fixture([a,b],{[a.webSocketDebuggerUrl]:name,[b.webSocketDebuggerUrl]:name});
  await assert.rejects(connectSettingsTarget("http://127.0.0.1:12345",{targetWindowName:name}),/Only one matching/);assert.ok(sockets.every(s=>s.readyState===3));
});
