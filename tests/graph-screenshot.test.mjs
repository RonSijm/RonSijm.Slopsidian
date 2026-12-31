import assert from "node:assert/strict";
import {after,before,test} from "node:test";
import {build} from "esbuild";
import {createRequire} from "node:module";
import {mkdtemp,rm} from "node:fs/promises";
import {join,relative} from "node:path";
import {root} from "./host.mjs";
let temporary,api;
const globals={XMLSerializer:Object.getOwnPropertyDescriptor(globalThis,"XMLSerializer"),create:URL.createObjectURL,revoke:URL.revokeObjectURL};
before(async()=>{
  temporary=await mkdtemp(join(root,".runtime/graph-screenshot-tests-"));const output=join(temporary,"screenshot.cjs");
  await build({entryPoints:[join(root,"client/graph-screenshot.ts")],outfile:output,bundle:true,platform:"node",format:"cjs",logLevel:"silent"});api=createRequire(import.meta.url)(output);
  globalThis.XMLSerializer=class{serializeToString(node){const xml=value=>String(value).replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;").replaceAll(">","&gt;");const write=n=>`<${n.localName}${n.attributes.map(a=>` ${a.name}="${xml(a.value)}"`).join("")}>${xml(n.text)}${n.children.map(write).join("")}</${n.localName}>`;return write(node)}};
});
after(async()=>{if(globals.XMLSerializer)Object.defineProperty(globalThis,"XMLSerializer",globals.XMLSerializer);else delete globalThis.XMLSerializer;URL.createObjectURL=globals.create;URL.revokeObjectURL=globals.revoke;if(temporary){assert.match(relative(root,temporary).replaceAll("\\","/"),/^\.runtime\/graph-screenshot-tests-[^/]+$/);await rm(temporary,{recursive:true})}});

// Declared small SVG DOM, serialization, image-decode, canvas-encode and
// clipboard boundaries. Actual browser SVG/PNG pixel fidelity is a runtime gate.
class Svg{
  namespaceURI="http://www.w3.org/2000/svg";isConnected=true;attributes=[];children=[];css={};text="";
  constructor(localName,document){this.localName=localName;this.ownerDocument=document}
  setAttribute(name,value){const a=this.attributes.find(a=>a.name===name);if(a)a.value=String(value);else this.attributes.push({name,value:String(value)})}
  getAttribute(name){return this.attributes.find(a=>a.name===name)?.value??null}
  removeAttributeNode(attr){this.attributes.splice(this.attributes.indexOf(attr),1)}
  querySelectorAll(){return this.children.flatMap(n=>[n,...n.querySelectorAll()])}
  get textContent(){return this.text+this.children.map(n=>n.textContent).join("")}
  getBoundingClientRect(){return{width:320,height:200}}
  cloneNode(){const n=new Svg(this.localName,this.ownerDocument);n.attributes=this.attributes.map(a=>({...a}));n.css={...this.css};n.text=this.text;n.children=this.children.map(n=>n.cloneNode(true));return n}
}
function fixture(){
  const f={writes:[],urls:[],revoked:[],images:[],canvases:[],current:true,signal:new AbortController(),blobs:[]};
  const document={defaultView:{closed:false,devicePixelRatio:1,getComputedStyle:node=>({getPropertyValue:key=>node.css[key]??""}),navigator:{clipboard:{write:async items=>{f.writes.push(items);if(f.clipboardError)throw f.clipboardError;await f.clipboardGate}}},ClipboardItem:class{constructor(items){this.items=items}static supports(){return true}}},createElement(tag){
    if(tag==="img"){const image={onload:null,onerror:null,removeAttribute(name){if(name==="src")this.removed=true},set src(value){this.value=value;f.pendingImage=this;if(!f.deferImage)queueMicrotask(()=>f.decodeError?this.onerror?.():this.onload?.())}};f.images.push(image);return image}
    if(tag==="canvas"){const canvas={width:0,height:0,getContext:()=>f.noContext?null:{clearRect:(...args)=>{f.cleared=args},drawImage:(...args)=>{f.draw=args}},toBlob(callback,type){assert.equal(type,"image/png");f.pendingBlob=callback;if(!f.deferBlob)queueMicrotask(()=>callback(f.outputBlob===undefined?new Blob(["declared PNG boundary"],{type:"image/png"}):f.outputBlob))}};f.canvases.push(canvas);return canvas}
    assert.fail("Unexpected screenshot element: "+tag);
  }};
  const surface=new Svg("svg",document),world=new Svg("g",document),circle=new Svg("circle",document),label=new Svg("text",document),marker=new Svg("marker",document),line=new Svg("line",document);
  surface.setAttribute("viewBox","0 0 1000 700");world.setAttribute("transform","translate(410 320) scale(1.3)");circle.setAttribute("r","13");circle.css={fill:"rgba(85, 170, 34, 0.35)",stroke:"rgb(139, 124, 248)","stroke-width":"3px"};label.text="Actual & λ <label>";label.css={fill:"rgb(170, 170, 170)","font-size":"13px"};marker.setAttribute("id","arrow-own");line.setAttribute("marker-end","url(#arrow-own)");line.css={stroke:"rgb(100, 100, 100)","stroke-opacity":"0.45"};
  world.children.push(line,circle,label);surface.children.push(marker,world);Object.assign(f,{document,surface,circle,label,world,line,marker});
  URL.createObjectURL=blob=>{const url="blob:declared-"+f.urls.length;f.urls.push(url);f.blobs.push(blob);return url};URL.revokeObjectURL=url=>f.revoked.push(url);
  f.options={document,signal:f.signal.signal,current:()=>f.current};return f;
}
const flush=async()=>{for(let n=0;n<20;n++)await Promise.resolve()};
const gate=()=>{let release;const promise=new Promise(resolve=>{release=resolve});return{promise,release}};
function released(f){assert.deepEqual(f.revoked,f.urls);for(const image of f.images){assert.equal(image.onload,null);assert.equal(image.onerror,null);assert.equal(image.removed,true)}for(const canvas of f.canvases){assert.equal(canvas.width,0);assert.equal(canvas.height,0)}}

test("rendered screenshot freezes camera, computed group alpha, center styling, arrows and escaped labels without changing its SVG",()=>{
  const f=fixture(),before=JSON.stringify(f.surface),source=api.captureGraphScreenshot(f.surface);
  assert.equal(JSON.stringify(f.surface),before);assert.equal(source.width,320);assert.equal(source.height,200);assert.equal(source.bytes,Buffer.byteLength(source.text));assert.equal(Object.isFrozen(source),true);
  assert.match(source.text,/translate\(410 320\) scale\(1\.3\)/);assert.match(source.text,/fill="rgba\(85, 170, 34, 0\.35\)"/);assert.match(source.text,/stroke-width="3px"/);assert.match(source.text,/marker-end="url\(#arrow-own\)"/);assert.match(source.text,/Actual &amp; λ &lt;label&gt;/);
  f.circle.css.fill="red";f.world.setAttribute("transform","translate(0 0)");f.label.text="Later";assert.equal(source.text.includes("Later"),false);assert.equal(source.text.includes('fill="red"'),false);assert.match(source.text,/scale\(1\.3\)/);
});

test("screenshot dimensions follow its owning document pixel ratio and refuse zero, oversize or retired viewports",()=>{
  const f=fixture();f.document.defaultView.devicePixelRatio=2;const source=api.captureGraphScreenshot(f.surface);assert.equal(source.width,640);assert.equal(source.height,400);
  for(const change of [f=>f.surface.getBoundingClientRect=()=>({width:0,height:200}),f=>f.surface.getBoundingClientRect=()=>({width:0.1,height:200}),f=>f.surface.getBoundingClientRect=()=>({width:4097,height:100}),f=>f.surface.getBoundingClientRect=()=>({width:4096,height:4096}),f=>f.surface.isConnected=false,f=>f.document.defaultView.closed=true,f=>f.document.defaultView.devicePixelRatio=NaN]){const f=fixture();change(f);assert.throws(()=>api.captureGraphScreenshot(f.surface),/visible rendered graph|exceeds/);assert.deepEqual(f.urls,[])}
});

test("element and label budgets are checked before cloning a large graph",()=>{
  const many=fixture();many.surface.querySelectorAll=()=>Array(100_001).fill(many.circle);many.surface.cloneNode=()=>assert.fail("The over-budget graph was cloned");assert.throws(()=>api.captureGraphScreenshot(many.surface),/too many elements/);
  const text=fixture();text.label.text="x".repeat(8*1024*1024+1);text.surface.cloneNode=()=>assert.fail("Over-budget labels were cloned");assert.throws(()=>api.captureGraphScreenshot(text.surface),/labels exceed/);
});

test("screenshot support observes PNG clipboard capabilities without requesting permission or writing",()=>{
  for(const change of [f=>f.document.defaultView.navigator.clipboard=null,f=>f.document.defaultView.ClipboardItem=null,f=>f.document.defaultView.ClipboardItem.supports=()=>false,f=>f.surface.isConnected=false,f=>f.document.defaultView.closed=true]){const f=fixture();assert.equal(api.canCopyGraphScreenshot(f.surface),true);change(f);assert.equal(api.canCopyGraphScreenshot(f.surface),false);assert.deepEqual(f.writes,[]);assert.deepEqual(f.urls,[])}
});

test("screenshot capture refuses external paint, nonlocal markers and unsupported SVG content before any image decode",()=>{
  for(const change of [f=>f.circle.css.fill='url("https://example.invalid/paint")',f=>f.line.setAttribute("marker-end","url(#foreign)"),f=>f.line.setAttribute("marker-end","url(https://example.invalid/image)"),f=>f.world.children.push(new Svg("foreignObject",f.document)),f=>f.world.setAttribute("transform","url(https://example.invalid/x)"),f=>f.surface.namespaceURI="http://www.w3.org/1999/xhtml"]){const f=fixture();change(f);assert.throws(()=>api.captureGraphScreenshot(f.surface),/screenshot (?:paint |content|attributes)|nonlocal screenshot|unsupported screenshot/);assert.deepEqual(f.urls,[]);assert.deepEqual(f.writes,[])}
});

test("PNG preparation uses only a captured frame, clears a transparent canvas and releases all image resources",async()=>{
  const f=fixture(),source=api.captureGraphScreenshot(f.surface);const blob=await api.renderGraphScreenshot(source,f.options);assert.equal(blob.type,"image/png");assert.deepEqual(f.cleared,[0,0,320,200]);assert.equal(f.draw[1],0);assert.deepEqual(f.draw.slice(2),[0,320,200]);assert.equal(await f.blobs[0].text(),source.text);released(f);assert.deepEqual(f.writes,[]);
  await assert.rejects(api.renderGraphScreenshot({...source},f.options),/Capture the actual graph/);
});

test("PNG decode, context, MIME, size and abort failures release resources and never reach clipboard",async()=>{
  for(const change of [f=>f.decodeError=true,f=>f.noContext=true,f=>f.outputBlob=null,f=>f.outputBlob=new Blob(["not PNG"],{type:"image/jpeg"}),f=>f.outputBlob=new Blob([new Uint8Array(8*1024*1024+1)],{type:"image/png"})]){const f=fixture();change(f);await assert.rejects(api.copyGraphScreenshot(f.surface,f.options),/decoded|unavailable|8 MiB/);released(f);assert.deepEqual(f.writes,[])}
  const f=fixture();f.deferImage=true;const pending=api.copyGraphScreenshot(f.surface,f.options);f.signal.abort();await assert.rejects(pending,/graph changed/);released(f);assert.deepEqual(f.writes,[]);
});

test("changed owners before capture or during a pending encode cannot write clipboard",async()=>{
  const early=fixture();early.current=false;early.surface.cloneNode=()=>assert.fail("A retired owner was captured");await assert.rejects(api.copyGraphScreenshot(early.surface,early.options),/owner changed/);assert.deepEqual(early.urls,[]);
  const f=fixture();f.deferBlob=true;const pending=api.copyGraphScreenshot(f.surface,f.options);await flush();assert.equal(typeof f.pendingBlob,"function");f.current=false;f.pendingBlob(new Blob(["encoded"],{type:"image/png"}));await assert.rejects(pending,/graph changed/);released(f);assert.deepEqual(f.writes,[]);
});

test("PNG clipboard writes happen once after preparation and preserve honest late acknowledgements",async()=>{
  const f=fixture(),hold=gate();f.clipboardGate=hold.promise;const pending=api.copyGraphScreenshot(f.surface,f.options);await flush();assert.equal(f.writes.length,1);released(f);assert.equal(Object.keys(f.writes[0][0].items).join(","),"image/png");assert.equal(f.writes[0][0].items["image/png"].type,"image/png");f.current=false;hold.release();assert.deepEqual(await pending,{copied:true,sourceCurrent:false});assert.equal(f.writes.length,1,"No automatic clipboard rollback");
  const denied=fixture();denied.clipboardError=new DOMException("Clipboard permission denied","NotAllowedError");await assert.rejects(api.copyGraphScreenshot(denied.surface,denied.options),/permission denied/);released(denied);assert.equal(denied.writes.length,1);
});

test("a redraw during encoding copies the clicked immutable frame without cancelling its same-owner snapshot",async()=>{
  const f=fixture();f.deferBlob=true;const pending=api.copyGraphScreenshot(f.surface,f.options);await flush();assert.equal(typeof f.pendingBlob,"function");const frozen=await f.blobs[0].text();f.label.text="Later redraw";f.circle.css.fill="red";f.world.setAttribute("transform","translate(0 0)");
  f.pendingBlob(new Blob(["declared encoded snapshot"],{type:"image/png"}));assert.deepEqual(await pending,{copied:true,sourceCurrent:true});assert.equal(await f.blobs[0].text(),frozen);assert.equal(frozen.includes("Later redraw"),false);assert.match(frozen,/scale\(1\.3\)/);assert.equal(f.writes.length,1);released(f);
});

test("an image that never decodes times out and releases its owned URL and canvas",async()=>{
  const f=fixture();f.deferImage=true;await assert.rejects(api.copyGraphScreenshot(f.surface,f.options),/exceeded five seconds/);released(f);assert.deepEqual(f.writes,[]);
});
