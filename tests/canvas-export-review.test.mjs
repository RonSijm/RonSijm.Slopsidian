import assert from "node:assert/strict";
import {after,before,test} from "node:test";
import {build} from "esbuild";
import {createRequire} from "node:module";
import {mkdtemp,rm} from "node:fs/promises";
import {join,relative} from "node:path";
import {root} from "./host.mjs";
let temporary,api;
before(async()=>{
  temporary=await mkdtemp(join(root,".runtime/canvas-export-review-tests-"));const output=join(temporary,"review.cjs");
  await build({stdin:{contents:'export {CanvasExportModal} from "./client/canvas-export-modal";export {captureCanvasExport} from "./client/canvas-export";',resolveDir:root},outfile:output,bundle:true,platform:"node",format:"cjs",logLevel:"silent",plugins:[{name:"declared-modal-mount",setup(b){b.onResolve({filter:/^\.\/ui$/},()=>({path:"modal",namespace:"review-port"}));b.onLoad({filter:/.*/,namespace:"review-port"},()=>({loader:"js",contents:'export class Modal{constructor(app){this.app=app;this.modalEl=document.createElement("div");this.contentEl=document.createElement("div");this.modalEl.append(this.contentEl);this.containerEl=this.modalEl;this.isOpen=false}setTitle(title){this.title=title}open(){this.isOpen=true;this.onOpen()}close(){if(this.isOpen){this.isOpen=false;this.onClose()}}}'}));}}]});api=createRequire(import.meta.url)(output);
});
after(async()=>{if(temporary){assert.match(relative(root,temporary).replaceAll("\\","/"),/^\.runtime\/canvas-export-review-tests-[^/]+$/);await rm(temporary,{recursive:true})}});

// Small declared DOM/mount/decode/encode ports, not a layout or accessibility
// implementation. Real viewport, native details, focus and PNG pixels run in
// the hidden application acceptance collections.
function fixture(t,{text="# Current board\n\nLiteral **text**",height=180,source=false}={}){
  const saved={document:Object.getOwnPropertyDescriptor(globalThis,"document"),create:URL.createObjectURL,revoke:URL.revokeObjectURL},f={urls:new Map(),created:[],revoked:[],pending:[],reads:0,closed:0,off:0,core:[]};
  class Element{
    constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes=new Map();this.listeners=new Map();this.ownerDocument=doc;this.isConnected=true;this.hidden=false;this.disabled=false;this.checked=false;this.open=false;this.value="";this.text="";this.parentElement=null;}
    get textContent(){return this.text+this.children.map(n=>typeof n==="string"?n:n.textContent).join("")}
    set textContent(value){this.text=String(value);this.children=[]}
    append(...nodes){for(const node of nodes){if(typeof node!=="string")node.parentElement=this;this.children.push(node);if(this.tagName==="SELECT"&&!this.value)this.value=node.value}}
    replaceChildren(...nodes){this.children=[];this.text="";this.append(...nodes)}
    setAttribute(key,value){this.attributes.set(key,String(value))}
    getAttribute(key){return this.attributes.get(key)??null}
    removeAttribute(key){this.attributes.delete(key);if(key==="src")this._src=""}
    addEventListener(type,fn){this.listeners.set(type,fn)}
    set src(value){this._src=value;if(this.tagName==="IMG")queueMicrotask(()=>this.onload?.())}get src(){return this._src}
    click(){if(this.tagName==="A")f.downloads=(f.downloads??0)+1;this.listeners.get("click")?.()}
  }
  const doc={defaultView:{},createElement(tag){const e=new Element(tag);if(tag==="canvas"){e.getContext=()=>({drawImage(){}});e.toBlob=(callback,mime)=>{const done=()=>callback(new Blob(["declared encoded PNG"],{type:mime}));if(f.defer)f.pending.push(done);else queueMicrotask(done)}}return e}};
  globalThis.document=doc;URL.createObjectURL=blob=>{const url="blob:review-"+f.created.length;f.urls.set(url,blob);f.created.push(url);return url};URL.revokeObjectURL=url=>{f.urls.delete(url);f.revoked.push(url)};
  t.after(()=>{for(const modal of f.modals??[])modal.close();assert.equal(f.urls.size,0);if(saved.document)Object.defineProperty(globalThis,"document",saved.document);else delete globalThis.document;URL.createObjectURL=saved.create;URL.revokeObjectURL=saved.revoke});
  const app={core:{on:(_name,fn)=>{f.core.push(fn);return{emitter:{offref(){f.off++}}}}},vault:new Proxy({},{get(){f.reads++;assert.fail("Default image review read the vault")}})};
  f.frame=api.captureCanvasExport({nodes:[{id:"a",type:"text",text,x:0,y:0,width:300,height}],edges:[]},"Synthetic board",new Set());f.owner=true;f.modals=[];
  f.open=(format)=>{const modal=new api.CanvasExportModal(app,f.frame,{current:()=>f.owner,closed:()=>f.closed++,...source?{source:{}}:{}},format);f.modals.push(modal);modal.open();return modal};
  f.ready=async modal=>{for(let n=0;n<50&&!modal.prepared&&!modal.error.textContent;n++)await new Promise(r=>setImmediate(r));assert.equal(modal.error.textContent,"");assert.ok(modal.prepared);return modal};
  f.find=(modal,key)=>{const visit=node=>{if(typeof node==="string")return null;if(Object.hasOwn(node.dataset,key))return node;for(const child of node.children){const found=visit(child);if(found)return found}return null};return visit(modal.modalEl)};
  return f;
}
test("Canvas review keeps status/errors/actions outside its scrolling options and starts with native disclosures closed",async t=>{
  const f=fixture(t),m=await f.ready(f.open()),scroll=f.find(m,"canvasExportScroll"),options=f.find(m,"canvasExportOptions"),details=f.find(m,"canvasExportDetails");
  assert.equal(m.title,"Export as image");assert.equal(m.prepared.format,"svg");assert.equal(options.tagName,"DETAILS");assert.equal(options.open,false);assert.equal(details.open,false);assert.equal(m.preview.parentElement,scroll);assert.equal(m.status.parentElement,m.contentEl);assert.equal(m.error.parentElement,m.contentEl);assert.equal(m.action.parentElement.parentElement,m.contentEl);assert.notEqual(m.action.parentElement,scroll);assert.equal(m.status.getAttribute("role"),"status");assert.equal(m.error.getAttribute("role"),"alert");assert.match(m.status.textContent,/Ready.*SVG/);assert.match(m.detailStatus.textContent,/SVG UTF-8 bytes/);assert.doesNotMatch(m.status.textContent,/UTF-8|Captured|source version/);
  assert.equal(f.find(m,"canvasExportOptionsToggle").tagName,"SUMMARY");assert.equal(f.find(m,"canvasExportDetailsToggle").tagName,"SUMMARY");assert.equal(m.localContent.disabled,true);assert.equal(m.groupBackgrounds.disabled,true);assert.equal(m.formattedMarkdown.disabled,false);assert.equal(f.reads,0);
});
test("opening optional information leaves the prepared snapshot and resources untouched",async t=>{
  const f=fixture(t),m=await f.ready(f.open("png")),prepared=m.prepared,urls=f.created.length;f.find(m,"canvasExportOptions").open=true;f.find(m,"canvasExportDetails").open=true;
  assert.equal(m.prepared,prepared);assert.equal(f.created.length,urls);assert.equal(f.reads,0);assert.equal(m.action.disabled,false);assert.equal(m.localContent.checked,false);assert.equal(m.groupBackgrounds.checked,false);assert.equal(m.formattedMarkdown.checked,false);
});
for(const format of["svg","png"])test(`the ${format.toUpperCase()} preview owns the exact prepared download blob`,async t=>{
  const f=fixture(t),m=await f.ready(f.open(format));assert.equal(f.urls.get(m.preview.src),m.prepared.blob);assert.equal(m.prepared.blob.type,format==="svg"?"image/svg+xml;charset=utf-8":"image/png");assert.equal(m.preview.hidden,false);await m.download();assert.equal(f.downloads,1);m.close();assert.equal(f.urls.size,0);assert.equal(f.closed,1);assert.equal(f.off,1);
});
test("late PNG encoding cannot replace a newer SVG choice or its preview",async t=>{
  const f=fixture(t),m=await f.ready(f.open()),original=m.preview.src;f.defer=true;m.format.value="png";const pending=m.prepare();while(!f.pending.length)await new Promise(r=>setImmediate(r));assert.equal(m.action.disabled,true);assert.equal(m.preview.hidden,true);assert.equal(f.urls.has(original),false);m.format.value="svg";await m.prepare();const current=m.prepared,url=m.preview.src;f.pending[0]();await pending;assert.equal(m.prepared,current);assert.equal(m.preview.src,url);assert.equal(f.urls.get(url),current.blob);assert.equal(m.action.disabled,false);
});
test("preparation errors and retired-owner errors remain outside disclosures with recovery and cleanup",async t=>{
  const f=fixture(t),m=await f.ready(f.open());m.format.value="jpeg";m.background.value="transparent";await m.prepare();assert.equal(m.prepared,null);assert.equal(m.action.disabled,true);assert.match(m.error.textContent,/JPEG has no transparency/);assert.equal(m.error.parentElement,m.contentEl);assert.equal(f.find(m,"canvasExportDetails").open,false);m.format.value="png";await m.prepare();assert.equal(m.error.textContent,"");assert.equal(m.action.disabled,false);f.owner=false;f.core[0]();assert.equal(m.action.disabled,true);assert.equal(m.previewUrl,null);assert.equal(m.prepared,null);assert.match(m.error.textContent,/Canvas changed/);await m.download();assert.equal(f.downloads??0,0);
});
test("clipped card text remains a visible primary warning and detailed counts stay available",async t=>{
  const f=fixture(t,{text:"Long card text ".repeat(200),height:45}),m=await f.ready(f.open());assert.ok(m.prepared.svg.clippedCards>0);assert.match(m.status.textContent,/cards with clipped text/);assert.equal(m.status.parentElement,m.contentEl);assert.match(m.detailStatus.textContent,/SVG UTF-8 bytes/);assert.equal(f.find(m,"canvasExportDetails").open,false);
});
test("supported Markdown formatting remains explicit and default export performs no source reads",async t=>{
  const f=fixture(t),m=await f.ready(f.open());assert.match(m.prepared.svg.text,/# Current board/);m.formattedMarkdown.checked=true;await m.prepare();assert.equal(m.prepared.svg.settings.formattedMarkdown,true);assert.equal(m.markdownSources.hidden,false);assert.ok(m.markdownSources.children.length);assert.equal(f.reads,0);
});
