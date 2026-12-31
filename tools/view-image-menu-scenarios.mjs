import assert from "node:assert/strict";
import {mkdir,mkdtemp,readFile,readdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join,resolve,sep} from "node:path";
import {beginHistoryMenu,finishHistoryMenu} from "./history-menu-scenarios.mjs";
import {beginWindowRealmAudit,finishWindowRealmAudit} from "./window-menu-scenarios.mjs";
import {checkCanvasExportReview} from "./canvas-export-review-scenarios.mjs";
import {checkCanvasExportCommand,checkCanvasCommandReturn} from "./canvas-export-command-scenarios.mjs";
import {checkCanvasSelectionCommands} from "./canvas-selection-command-scenarios.mjs";
import {SLIDES_MENU_INPUTS,checkSlidesMenus} from "./slides-menu-scenarios.mjs";
import {SVG_EMBED_INPUTS} from "./svg-embed-scenarios.mjs";

const board={nodes:[{id:"a",type:"text",text:"# Image menu snapshot\n\nSynthetic local Canvas.",x:0,y:0,width:300,height:180,color:"4"},{id:"b",type:"text",text:"Second card",x:410,y:100,width:260,height:150},{id:"source",type:"file",file:"Image menus center.md",x:0,y:300,width:300,height:180},{id:"missing",type:"file",file:"Image menus missing.md",x:410,y:300,width:260,height:180}],edges:[{id:"ab",fromNode:"a",toNode:"b",label:"Local export"}],fixture:{synthetic:true}};
board.nodes.push(
  {id:"command-group-first",type:"group",label:"Planning Ω",x:-40,y:-40,width:760,height:580,color:"2"},
  {id:"command-group-second",type:"group",label:"Planning Ω",x:900,y:0,width:600,height:480,color:"3"},
  {id:"command-group-untitled",type:"group",label:"",x:1600,y:-80,width:600,height:480,color:"5"},
);
export const VIEW_IMAGE_INPUTS={
  ...SLIDES_MENU_INPUTS,
  ...SVG_EMBED_INPUTS,
  "Image menus center.md":"# Image menus center\n\n[[Image menus peer]] [[Image menus & λ]]\n",
  "Image menus peer.md":"# Independent image-menu peer\n",
  "Image menus isolated.md":"# Isolated graph node\n",
  "Image menus & λ.md":"# Literal graph label & λ\n",
  "Image menus board.canvas":JSON.stringify(board,null,2)+"\n",
  "Image menus popup.canvas":JSON.stringify({...board,fixture:{synthetic:true,popup:true}},null,2)+"\n",
  "Image menus empty.canvas":JSON.stringify({nodes:[],edges:[],fixture:{synthetic:true,empty:true}})+"\n",
};
const q=JSON.stringify,invoke=(fn,...args)=>`(${fn.toString()})(${args.map(q).join(",")})`,hash=bytes=>createHash("sha256").update(bytes).digest("hex");

async function prepareImageMenus(inputs){
  const p=__historyMenuFixture,w=p.w;if(app.markdownAutosave.enabled)throw Error("Pause autosave in this image-menu fixture");
  p.imageReadOnly=app.vault.readOnly;p.imageInputs=inputs;p.imageCanvases=[];p.imageDrafts=[];
  p.imageCurrent=()=>app===p.app&&app.workspace===w&&app.vault===p.vault&&app.vault.rootPath===p.root&&app.vault.getRoot()===p.vaultRoot&&app.vault.adapter===p.adapter&&app.vault.readOnly===p.imageReadOnly;
  for(const path of Object.keys(inputs)){const file=p.vault.getFileByPath(path);if(!file)throw Error("Missing synthetic image-menu input "+path);if(!p.files.includes(file)){p.files.push(file);p.contents.push(await app.vault.read(file));}}
  await p.leaf.setViewState({type:"markdown",state:{file:"Image menus center.md",mode:"source",source:true},active:false});p.leaf.setPinned(true);
  await p.peer.setViewState({type:"markdown",state:{file:"Image menus peer.md",mode:"source",source:true},active:false});p.peer.setPinned(true);
  p.imageLeaf=w.createLeafBySplit(p.peer,"vertical");p.owned.push(p.imageLeaf);w.leftSplit.collapse();w.rightSplit.collapse();w.setActiveLeaf(p.peer,{focus:false});await w.whenIdle();
  const ports=p.imagePorts={navigator:[],writes:[],rejectNext:false,deferNext:false,release:null,expect:null,urls:new Set(),urlBlobs:new Map(),create:URL.createObjectURL,revoke:URL.revokeObjectURL};
  ports.encode=async blob=>{const bytes=new Uint8Array(await blob.arrayBuffer());let binary="";for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(binary)};
  ports.inspect=async(blob,expected)=>{
    const bitmap=await createImageBitmap(blob),canvas=document.createElement("canvas");canvas.width=bitmap.width;canvas.height=bitmap.height;
    try{const context=canvas.getContext("2d");if(!context)throw Error("PNG inspection canvas unavailable");context.drawImage(bitmap,0,0);const data=context.getImageData(0,0,canvas.width,canvas.height).data;let transparent=0,painted=0;for(let n=3;n<data.length;n+=4){if(data[n]===0)transparent++;else painted++}
      const sample=expected?Array.from(context.getImageData(expected.x,expected.y,1,1).data):null;
      return{width:canvas.width,height:canvas.height,transparent,painted,sample,expected:expected??null};
    }finally{bitmap.close();canvas.width=canvas.height=0}
  };
  ports.install=doc=>{const navigator=doc.defaultView.navigator;if(ports.navigator.some(record=>record.navigator===navigator))return;
    const descriptor=Object.getOwnPropertyDescriptor(navigator,"clipboard"),value={write:async items=>{if(items.length!==1||items[0].types.join(",")!=="image/png")throw Error("Expected a single real PNG ClipboardItem");const blob=await items[0].getType("image/png"),record={bytes:blob.size,type:blob.type,pixels:await ports.inspect(blob,ports.expect),base64:await ports.encode(blob),acknowledged:false};ports.writes.push(record);
      if(ports.rejectNext){ports.rejectNext=false;record.denied=true;throw new DOMException("Synthetic clipboard permission denied","NotAllowedError")}
      if(ports.deferNext){ports.deferNext=false;await new Promise(resolve=>{ports.release=()=>{ports.release=null;resolve()}})}record.acknowledged=true;
    }};Object.defineProperty(navigator,"clipboard",{configurable:true,value});ports.navigator.push({navigator,descriptor,value});
  };
  ports.wrapperCreate=function(blob){if(ports.expectGraph&&blob.type.startsWith("image/svg+xml")){ports.expect=ports.captureGraphWitness();ports.lastGraphWitness=ports.expect;ports.expectGraph=false;}const url=Reflect.apply(ports.create,this,[blob]);ports.urls.add(url);ports.urlBlobs.set(url,blob);return url};ports.wrapperRevoke=function(url){ports.urls.delete(String(url));ports.urlBlobs.delete(String(url));return Reflect.apply(ports.revoke,this,[url])};URL.createObjectURL=ports.wrapperCreate;URL.revokeObjectURL=ports.wrapperRevoke;
  ports.install(document);
  return{leaf:p.imageLeaf.id,source:p.leaf.id,peer:p.peer.id,readOnly:p.imageReadOnly,viewport:p.viewport};
}
function freezeImageEditors(){
  const p=__historyMenuFixture,commands=app.plugins.modules["@codemirror/commands"];
  p.imageEditors=[p.leaf,p.peer].map(leaf=>{const view=leaf.view,editor=view.editor;return{leaf,view,editor,session:leaf.session,saved:leaf.session.document,doc:editor.cm.state.doc,selection:editor.cm.state.selection,undo:commands.undoDepth(editor.cm.state),redo:commands.redoDepth(editor.cm.state),history:leaf.history,entries:JSON.stringify(leaf.history),index:leaf.historyIndex,pinned:leaf.pinned,group:p.w.getGroup(leaf),parent:leaf.parent,tree:leaf.getRoot(),document:view.containerEl.ownerDocument,text:editor.getValue(),dirty:leaf.session.dirty};});return true;
}
function imageEditorsExact(){
  const p=__historyMenuFixture,c=app.plugins.modules["@codemirror/commands"];if(!p.imageCurrent())throw Error("Image-menu vault owner changed");
  return p.imageEditors.map(f=>{const l=f.leaf,e=f.editor;return{id:l.id,dirty:l.session.dirty,exact:p.w.getLeafById(l.id)===l&&l.view===f.view&&l.view.editor===e&&l.session===f.session&&l.session.document===f.saved&&e.cm.state.doc===f.doc&&e.cm.state.selection.eq(f.selection)&&c.undoDepth(e.cm.state)===f.undo&&c.redoDepth(e.cm.state)===f.redo&&l.history===f.history&&JSON.stringify(l.history)===f.entries&&l.historyIndex===f.index&&l.pinned===f.pinned&&p.w.getGroup(l)===f.group&&l.parent===f.parent&&l.getRoot()===f.tree&&l.view.containerEl.ownerDocument===f.document&&e.cm.root===f.document&&e.getValue()===f.text&&l.session.dirty===f.dirty}});
}
async function showImageGraph(local=false,popup=false){
  const p=__historyMenuFixture,w=p.w;let leaf=p.imageLeaf;
  if(popup){leaf=w.getLeaf("window");p.imagePopup=leaf;p.owned.push(leaf);}
  const options={search:'path:"Image menus"',showOrphans:true,showArrow:true,nodeSizeMultiplier:2,colorGroups:[{query:'path:"Image menus isolated.md"',color:{rgb:0x55aa22,a:0.35}}]};
  await leaf.setViewState({type:local?"localgraph":"graph",state:{options,...local?{file:"Image menus isolated.md"}:{}},active:false});leaf.setPinned(true);
  p.imageGraph=leaf;p.imagePorts.install(leaf.view.containerEl.ownerDocument);w.setActiveLeaf(p.peer,{focus:false});await w.whenIdle();
  return{id:leaf.id,...popup?{name:leaf.getRoot().surface.name,windowId:leaf.getRoot().id}:{}};
}
function graphPixelWitness(){
  const p=__historyMenuFixture,l=p.imageGraph,pane=l.view.pane,surface=pane.surface,circle=surface.querySelector('[data-graph-path="Image menus isolated.md"] circle');
  if(!circle||!pane.screenshotReady)throw Error("The actual isolated graph node must be rendered");
  const bounds=surface.getBoundingClientRect(),node=circle.getBoundingClientRect(),doc=surface.ownerDocument,win=doc.defaultView,ratio=win.devicePixelRatio,canvas=doc.createElement("canvas");canvas.width=canvas.height=1;
  const context=canvas.getContext("2d");context.fillStyle=win.getComputedStyle(circle).fill;context.fillRect(0,0,1,1);const rgba=Array.from(context.getImageData(0,0,1,1).data);canvas.width=canvas.height=0;
  const expected={width:Math.round(bounds.width*ratio),height:Math.round(bounds.height*ratio),x:Math.floor((node.x+node.width/2-bounds.x)*ratio),y:Math.floor((node.y+node.height/2-bounds.y)*ratio),rgba,ratio};
  if(expected.x<0||expected.y<0||expected.x>=expected.width||expected.y>=expected.height)throw Error("The isolated graph node must be inside its current camera");
  p.imageGraphMarkup=surface.outerHTML;return{...expected,leaf:l.id,revision:pane.sceneRevision,partial:!pane.sourceCurrent?.(),nodes:pane.positions.size,arrows:surface.querySelectorAll('[marker-end]').length,ownerDocument:surface.ownerDocument===l.view.containerEl.ownerDocument};
}
async function showImageCanvas(popup=false){
  const p=__historyMenuFixture,leaf=popup?p.imagePopup:p.imageLeaf,path=popup?"Image menus popup.canvas":"Image menus board.canvas";
  await leaf.setViewState({type:"canvas",state:{file:path},active:false});leaf.setPinned(true);
  const view=leaf.view,original=view.getViewData(),saved=view.savedDocument,entry={leaf,view,original,saved,expected:original};
  if(!p.imageReadOnly){const data=JSON.parse(original);data.nodes[0].text+="\n\nUnwritten Canvas image-menu draft";entry.expected=JSON.stringify(data,null,2)+"\n";view.setViewData(entry.expected,false);view.changed();if(!view.hasUnsavedChanges||view.saveTimer!==null)throw Error("Keep a known unsaved Canvas draft without scheduling a save");}
  p.imageCanvases.push(entry);p.imageCanvas=leaf;p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle();
  return{id:leaf.id,path,dirty:view.hasUnsavedChanges,popup,version:saved.version};
}
async function inspectCanvasPng(){
  const p=__historyMenuFixture,l=p.imageCanvas,review=l.view.canvas.exportReview,prepared=review?.prepared;
  if(!review?.isOpen||!prepared||prepared.format!=="png"||review.action.disabled)throw Error("Wait for the actual PNG review");
  return{format:prepared.format,filename:l.view.file.basename+".png",bytes:prepared.blob.size,base64:await p.imagePorts.encode(prepared.blob),pixels:await p.imagePorts.inspect(prepared.blob,null),documentOwn:review.modalEl.ownerDocument===l.view.containerEl.ownerDocument,dirty:l.view.hasUnsavedChanges,localContent:review.localContent.checked,backgrounds:review.groupBackgrounds.checked};
}
async function finishImagePorts(){
  const p=__historyMenuFixture,ports=p.imagePorts;if(!p.imageCurrent()||ports.release)throw Error("Refuse restoring changed or pending image ports");
  for(const record of p.imageCanvases){if(record.leaf.view!==record.view||p.w.getLeafById(record.leaf.id)!==record.leaf||record.view.getViewData()!==record.expected||record.view.savedDocument!==record.saved)throw Error("Refuse restoring an unexpected Canvas owner or draft");record.view.canvas.exportReview?.close();record.view.setViewData(record.original,false);record.view.changed();if(record.view.hasUnsavedChanges||record.view.saveTimer!==null)throw Error("The known Canvas draft did not restore cleanly");}
  if(URL.createObjectURL!==ports.wrapperCreate||URL.revokeObjectURL!==ports.wrapperRevoke)throw Error("The tracked image URL boundary changed");if(ports.urls.size||ports.urlBlobs.size)throw Error("Image preview/object URLs remain live after closing owned reviews");URL.createObjectURL=ports.create;URL.revokeObjectURL=ports.revoke;
  for(const record of ports.navigator){if(Object.getOwnPropertyDescriptor(record.navigator,"clipboard")?.value!==record.value)throw Error("The declared clipboard boundary changed");if(record.descriptor)Object.defineProperty(record.navigator,"clipboard",record.descriptor);else delete record.navigator.clipboard;}
  return{clipboardDescriptorsRestored:true,systemClipboardUntouched:true,objectUrlsReleased:true,knownCanvasDraftsRestored:true};
}

/** Actual rendered PNGs and trusted menus in hidden hosts; clipboard writes stop at a declared recording boundary. */
export async function checkViewImageMenus({host,report,evaluate,command,press,wait,capture,connectWindow,outputDirectory}){
  const root=resolve(import.meta.dirname,".."),output=resolve(outputDirectory??process.env.SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR??join(root,".runtime/evidence"));assert.ok(output.startsWith(join(root,".runtime")+sep));await mkdir(output,{recursive:true});
  const products=await mkdtemp(join(output,"view-image-products-")),downloads=await mkdtemp(join(output,"view-image-downloads-"));await command("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:downloads,eventsEnabled:true});
  const detail=report.viewImageMenus={status:"running",host,checks:[],products:[],limits:["Synthetic hidden local native/OPFS/cached-read-only application runs; retained default 1.15.1 static reference, no latest-upstream, physical OS clipboard/picker or deployment claim.","Real PNG capture/encode/decode/pixels and actual files in an owned download directory; only navigator.clipboard.write is replaced by a recording/denial/deferred-ack boundary. System clipboard contents are never read or overwritten.","Known Canvas drafts are applied through TextFileView data plus its normal dirty notification without scheduling a save; Markdown drafts use trusted Enter/text and Undo. The browser Canvas pane entry is a Slopsidian extension to the retained desktop-only reference."]};
  const main={evaluate,command,press,wait},pass=message=>{detail.checks.push(message);report.checks.push(message);console.log("PASS "+message)};
  const pointer=async(client,selector,button="left")=>{const pos=await client.evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e||!e.checkVisibility())throw Error('Missing visible image-menu control '+${q(selector)});e.scrollIntoView({block:'nearest',inline:'nearest'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,reachable:r.width>0&&r.height>0&&e.contains(document.elementFromPoint(x,y))}})()`);assert.equal(pos.reachable,true,selector);for(const type of["mouseMoved","mousePressed","mouseReleased"])await client.command("Input.dispatchMouseEvent",{type,x:pos.x,y:pos.y,...type==="mouseMoved"?{}:{button,clickCount:1}})};
  const choose=async(client,selector)=>{await client.press("Home","Home",36);for(let n=0;n<50;n++){if(await client.evaluate(`Boolean(document.querySelector(${q(selector)})?.classList.contains('selected'))`)){await client.press("Enter","Enter",13);return;}await client.press("ArrowDown","ArrowDown",40)}throw Error("Image action not reachable from the actual keyboard menu")};
  const menu=async(client,id,selector,keyboard=false,state=null,expectedDisabled=false)=>{const tab=`[data-tab-id=${q(id)}]`;if(keyboard){await client.evaluate(`(async()=>{const e=document.querySelector(${q(tab)});if(!e)throw Error('Missing image tab');e.scrollIntoView({block:'nearest',inline:'nearest'});e.focus();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))})()`);await client.press("F10","F10",121,8)}else await pointer(client,tab,"right");await client.wait(`Boolean(document.querySelector(${q(selector)}))`,"the actual contextual image action");const offered=await client.evaluate(`(()=>{const e=document.querySelector(${q(selector)});return{title:e.dataset.menuTitle,painted:!!e.querySelector('svg path,svg line'),disabled:e.disabled,tag:e.tagName,ariaDisabled:e.getAttribute('aria-disabled'),cssDisabled:e.classList.contains('is-disabled')}})()`);assert.equal(offered.tag,"BUTTON");assert.equal(offered.disabled,expectedDisabled,state??selector);assert.equal(offered.painted,true);(detail.menuAvailability??=[]).push({selector,state,expectedDisabled,...offered});if(state)await capture(state,{command:client.command});return await evaluate("app.workspace.activeLeaf.id")};
  const editors=async()=>{const result=await evaluate(invoke(imageEditorsExact));assert.ok(result.every(row=>row.exact),JSON.stringify(result));return result};
  const settled=async()=>{await wait("Boolean(__historyMenuFixture.imageGraph?.view.pane?.screenshotReady)&&!__historyMenuFixture.imageGraph.view.pane.worker&&!__historyMenuFixture.imageGraph.view.pane.debounce","the actual rendered graph frame");await evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))))")};
  const saveProduct=async(label,record)=>{const bytes=Buffer.from(record.base64,"base64");assert.equal(bytes.subarray(0,8).toString("hex"),"89504e470d0a1a0a");assert.equal(bytes.length,record.bytes);assert.equal(bytes.readUInt32BE(16),record.pixels.width);assert.equal(bytes.readUInt32BE(20),record.pixels.height);const path=join(products,label+".png");await writeFile(path,bytes,{flag:"wx"});const result={label,path,bytes:bytes.length,sha256:hash(bytes),...record,base64:undefined};detail.products.push(result);return result};
  const validateGraph=async(label,index)=>{const record=await evaluate(`__historyMenuFixture.imagePorts.writes[${index}]`),pixels=record.pixels;assert.equal(record.type,"image/png");assert.equal(pixels.width,pixels.expected.width);assert.equal(pixels.height,pixels.expected.height);assert.ok(pixels.transparent>0&&pixels.painted>0);for(let channel=0;channel<4;channel++)assert.ok(Math.abs(pixels.sample[channel]-pixels.expected.rgba[channel])<=4,JSON.stringify(pixels));assert.ok(pixels.sample[3]>0&&pixels.sample[3]<255,"Actual group alpha survives transparent PNG capture");return saveProduct(label,record)};
  const unavailableClipboard=async(client,g)=>{
    const before=await evaluate("(()=>{const p=__historyMenuFixture,win=p.imageGraph.view.containerEl.ownerDocument.defaultView,port=p.imagePorts.navigator.find(r=>r.navigator===win.navigator);if(!port||win.navigator.clipboard!==port.value||typeof port.value.write!=='function')throw Error('Missing owned clipboard recording boundary');p.imageDisabledProbe={port,write:port.value.write};delete port.value.write;return{writes:p.imagePorts.writes.length,active:p.w.activeLeaf.id}})()");
    try{
      await menu(client,g.id,'.menu [data-graph-screenshot="copy"]',false,'view-image-clipboard-unavailable-menu',true);
      await pointer(client,'.menu [data-graph-screenshot="copy"]');
      await client.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
      const after=await evaluate("({writes:__historyMenuFixture.imagePorts.writes.length,active:app.workspace.activeLeaf.id})");assert.deepEqual(after,before);await editors();
      detail.unavailableClipboard={boundary:'Only the existing owned navigator.clipboard.write recording port is temporarily unavailable; no OS clipboard access.',nativeButtonDisabled:true,noWrite:true,activePeerPreserved:true,restored:false};
      await client.press("Escape","Escape",27);
    }finally{
      const restored=await evaluate("(()=>{const p=__historyMenuFixture,b=p.imageDisabledProbe;if(!b||b.port.navigator.clipboard!==b.port.value||Object.hasOwn(b.port.value,'write'))throw Error('Refuse replacing an unknown clipboard boundary');b.port.value.write=b.write;const restored=b.port.value.write===b.write;delete p.imageDisabledProbe;return restored})()");assert.equal(restored,true);if(detail.unavailableClipboard)detail.unavailableClipboard.restored=true;
    }
    pass('The actual Graph screenshot menu uses the native disabled button when its declared clipboard boundary is unavailable; trusted input writes nothing, preserves the active peer and restores the exact port before real PNG copying.');
  };
  const graphCopy=async(client,g,{label,keyboard=false,state,deny=false,defer=false}={})=>{await settled();if(!detail.unavailableClipboard)await unavailableClipboard(client,g);const index=await evaluate("__historyMenuFixture.imagePorts.writes.length"),selector='.menu [data-graph-screenshot="copy"]';
    await evaluate(`__historyMenuFixture.imagePorts.rejectNext=${deny};__historyMenuFixture.imagePorts.deferNext=${defer};__historyMenuFixture.imagePorts.expectGraph=true`);const active=await menu(client,g.id,selector,keyboard,state);if(keyboard)await choose(client,selector);else await pointer(client,selector);
    await wait(`__historyMenuFixture.imagePorts.writes.length===${index+1}`,"a real PNG at the declared clipboard boundary");
    if(defer){await wait("typeof __historyMenuFixture.imagePorts.release==='function'","the declared pending platform acknowledgement");await evaluate("__historyMenuFixture.imageGraph.view.pane.refresh();__historyMenuFixture.imagePorts.release()")};
    await evaluate("app.workspace.whenIdle()");const record=await validateGraph(label,index),witness=record.pixels.expected;assert.equal(await evaluate("__historyMenuFixture.imagePorts.expectGraph"),false);assert.equal(record.acknowledged,!deny);assert.equal(await evaluate("app.workspace.activeLeaf.id"),active);if(await evaluate(`__historyMenuFixture.imageGraph.view.pane.sceneRevision===${witness.revision}`))assert.equal(await evaluate("__historyMenuFixture.imageGraph.view.pane.surface.outerHTML===__historyMenuFixture.imageGraphMarkup"),true);await editors();return{witness,record};};
  const canvasExport=async(client,c,state)=>{const selector='.menu [data-canvas-pane-export="image"]',active=await menu(client,c.id,selector,true,state+"-menu");await choose(client,selector);await client.wait("document.querySelector('[data-canvas-export-format]')?.value==='png'&&!document.querySelector('[data-canvas-export-download]')?.disabled","the actual Canvas PNG review");await checkCanvasExportReview({client,evaluate,pointer,capture,pass,report:detail,popup:state.includes('popup'),readOnly:initial.readOnly,reopen:async()=>{await menu(client,c.id,selector,true);await choose(client,selector)}});const prepared=await evaluate(invoke(inspectCanvasPng));assert.equal(prepared.format,"png");assert.equal(prepared.documentOwn,true);assert.equal(prepared.dirty,!initial.readOnly);assert.equal(prepared.localContent,false);assert.equal(prepared.backgrounds,false);assert.ok(prepared.pixels.painted>0);await capture(state+"-review",{command:client.command});
    await checkCanvasExportCommand({client,evaluate,pointer,capture,pass,report:detail,popup:state.includes("popup"),readOnly:initial.readOnly});await checkCanvasSelectionCommands({client,evaluate,pointer,capture,pass,report:detail,popup:state.includes("popup"),readOnly:initial.readOnly,outputDirectory:products});Object.assign(prepared,await evaluate(invoke(inspectCanvasPng)));
    const before=new Set(await readdir(downloads));await pointer(client,'[data-canvas-export-download]');let path,bytes;for(let n=0;n<100;n++){for(const name of await readdir(downloads))if(!before.has(name)&&name.endsWith('.png')){const candidate=join(downloads,name),value=await readFile(candidate);if(value.length===prepared.bytes&&value.equals(Buffer.from(prepared.base64,'base64'))){path=candidate;bytes=value;break}}if(path)break;await new Promise(r=>setTimeout(r,50))}assert.ok(path,"Actual PNG appeared in the owned download directory");const product=await saveProduct(state,{...prepared,type:"image/png",download:{path,sha256:hash(bytes)}});
    await pointer(client,'[data-canvas-export-cancel]');await client.wait("!document.querySelector('[data-canvas-export]')","the owned image review closed");assert.equal(await evaluate("app.workspace.activeLeaf.id"),active);await editors();return product;};
  let initial,popup,failure;
  try{
    await evaluate(invoke(beginHistoryMenu));await evaluate(invoke(beginWindowRealmAudit));initial=detail.initial=await evaluate(invoke(prepareImageMenus,VIEW_IMAGE_INPUTS));await evaluate(`__historyMenuFixture.imagePorts.captureGraphWitness=(${graphPixelWitness.toString()})`);await command("Emulation.setDeviceMetricsOverride",{width:1400,height:900,deviceScaleFactor:1,mobile:false});
    for(const role of["leaf","peer"]){if(initial.readOnly)break;const id=initial[role==="leaf"?"source":"peer"];await evaluate(`app.workspace.setActiveLeaf(__historyMenuFixture.${role},{focus:false})`);await evaluate(`document.querySelector('[data-leaf-id="${id}"] .cm-content').focus()`);await press("End","End",35,2);await press("Enter","Enter",13);await command("Input.insertText",{text:"Unwritten image-menu draft"});await wait(`__historyMenuFixture.${role}.session.dirty`,"a real independent image-menu draft");await evaluate(`__historyMenuFixture.imageDrafts.push(__historyMenuFixture.${role})`)}await evaluate(invoke(freezeImageEditors));
    const global=await evaluate(invoke(showImageGraph,false));detail.global=await graphCopy(main,global,{label:"global-transparent",state:"view-image-graph-menu-dark"});await capture("view-image-copy-result");pass("Actual global Graph tab menu copies its rendered camera as a transparent PNG with computed group alpha and keeps the independent dirty/pinned pane owners and active pane.");
    await graphCopy(main,global,{label:"clipboard-denied",deny:true});assert.match(await evaluate("__historyMenuFixture.imageGraph.view.pane.error.textContent"),/permission denied/);await capture("view-image-clipboard-error");await graphCopy(main,global,{label:"clipboard-late-ack",defer:true});pass("Actual PNG clipboard denial is visible; a deferred platform acknowledgement after scene retirement reports the completed copy without a rollback or a redirected second write.");
    const hidden=await evaluate("(async()=>{const p=__historyMenuFixture,l=p.w.createTab(p.imageLeaf.parent);p.owned.push(l);await l.setViewState({type:'empty',state:{},active:false});p.w.setActiveLeaf(l,{focus:false});return l.id})()");await pointer(main,`[data-tab-id=${q(global.id)}]`,"right");assert.equal(await evaluate("document.querySelectorAll('.menu [data-graph-screenshot]').length"),0);await capture("view-image-hidden-graph");await press("Escape","Escape",27);await evaluate(`(async()=>{await app.workspace.closeLeaf(app.workspace.getLeafById(${q(hidden)}));app.workspace.setActiveLeaf(__historyMenuFixture.peer,{focus:false})})()`);pass("A hidden Graph tab retains ordinary tab actions and omits the screenshot pane hook.");
    await evaluate("__historyMenuFixture.appearance.mode='moonstone';__historyMenuFixture.appearance.applyMode()");await command("Emulation.setDeviceMetricsOverride",{width:1400,height:900,deviceScaleFactor:2,mobile:false});const local=await evaluate(invoke(showImageGraph,true));detail.local=await graphCopy(main,local,{label:"local-light-dpr-two",keyboard:true,state:"view-image-local-menu-light"});assert.ok(Math.abs(detail.local.witness.ratio-2)<1e-6,"Chromium's reported 2× DPR may contain floating-point roundoff; encoded pixel dimensions remain exact");pass("Keyboard Local graph copying uses its own center and current light paint at the owning document's actual 2× pixel ratio, without forcing a complete-index export or fetching notes.");
    await command("Emulation.setDeviceMetricsOverride",{width:1400,height:900,deviceScaleFactor:1,mobile:false});await evaluate("__historyMenuFixture.appearance.mode='obsidian';__historyMenuFixture.appearance.applyMode()");const canvas=await evaluate(invoke(showImageCanvas,false));detail.canvas=await canvasExport(main,canvas,"view-image-canvas");pass("The Canvas pane menu opens a PNG review of its actual unsaved board and produces an exact real PNG download, retaining source bytes and independent drafts with local-content opt-ins off.");
    await command("Emulation.setDeviceMetricsOverride",{width:420,height:1000,deviceScaleFactor:1,mobile:false});await menu(main,canvas.id,'.menu [data-canvas-pane-export="image"]',true);detail.narrow=await evaluate("(()=>{const r=document.querySelector('.menu').getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight}})()");assert.ok(detail.narrow.x>=0&&detail.narrow.y>=0&&detail.narrow.right<=detail.narrow.width&&detail.narrow.bottom<=detail.narrow.height);await capture("view-image-narrow");await press("Escape","Escape",27);await command("Emulation.setDeviceMetricsOverride",{width:1400,height:900,deviceScaleFactor:1,mobile:false});pass("The real 420px Canvas context menu keeps its painted export row and principal controls contained; complete mobile presentation remains outside this check.");
    const popped=await evaluate(invoke(showImageGraph,false,true));popup=await connectWindow(popped.name);assert.equal(await popup.evaluate("window.name"),popped.name);detail.popupGraph=await graphCopy(popup,popped,{label:"popup-transparent",keyboard:true,state:"view-image-popup-graph-menu"});const popupCanvas=await evaluate(invoke(showImageCanvas,true));detail.popupCanvas=await canvasExport(popup,popupCanvas,"view-image-popup-canvas");pass("Actual popup Graph PNG capture uses the popup's computed styles, and Canvas opens its PNG review in that popup document while independent main-window drafts remain exact.");
    await checkCanvasCommandReturn({client:main,popup,evaluate,pointer,capture,pass,report:detail});
    await checkSlidesMenus({client:main,popup,evaluate,pointer,capture,pass,report:detail,connectWindow});
    detail.editors=await editors();detail.status="passed";
  }catch(error){failure=error;detail.status="failed";detail.error=error.stack??String(error);try{await capture("view-image-failure")}catch(error_){detail.captureError=String(error_)}}
  finally{
    try{await press("Escape","Escape",27);if(initial){await command("Emulation.setDeviceMetricsOverride",{...initial.viewport,deviceScaleFactor:1,mobile:false});await evaluate("for(const record of __historyMenuFixture.imageCanvases)record.view.canvas.exportReview?.close();if(__historyMenuFixture.imagePorts.release)__historyMenuFixture.imagePorts.release()");await evaluate("app.workspace.whenIdle()");
      for(const role of["leaf","peer"]){if(initial.readOnly)break;const id=initial[role==="leaf"?"source":"peer"];await evaluate(`app.workspace.setActiveLeaf(__historyMenuFixture.${role},{focus:false})`);await evaluate(`document.querySelector('[data-leaf-id="${id}"] .cm-content').focus()`);await press("z","KeyZ",90,2);await wait(`!__historyMenuFixture.${role}.session.dirty`,"trusted Undo restores a known image-menu draft")}
      detail.ports=await evaluate(invoke(finishImagePorts));}
      detail.cleanup=await evaluate(invoke(finishHistoryMenu));for(const[key,value]of Object.entries(detail.cleanup))assert.equal(value,true,"Image-menu cleanup "+key);
    }catch(error){detail.cleanupError=error.stack??String(error);detail.status="failed";failure??=error;try{detail.cleanupDifference=await evaluate("(()=>{const p=globalThis.__historyMenuFixture;return p?{expected:JSON.parse(p.layout),actual:p.w.getLayout()}:null})()")}catch{}}
    try{detail.realmAudit=await evaluate(invoke(finishWindowRealmAudit));if(!failure){assert.equal(detail.realmAudit.restored,true);assert.equal(detail.realmAudit.records.length,2);for(const record of detail.realmAudit.records){assert.deepEqual(record.errors,[]);assert.equal(record.pageHidden,true)}}}catch(error){detail.realmAuditError=String(error);detail.status="failed";failure??=error;}
    if(popup){assert.deepEqual(popup.errors,[]);popup.disconnect();}
  }
  if(failure)throw failure;return detail;
}
