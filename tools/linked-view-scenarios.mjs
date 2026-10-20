import assert from "node:assert/strict";
import * as nodeFs from "node:fs/promises";
import { join } from "node:path";

const q = JSON.stringify, invoke = (fn, ...args) => `(${fn.toString()})(${args.map(q).join(",")})`;
const definitions = [
  ["localgraph", "Local graph", "vertical"], ["backlink", "Backlinks", "horizontal"],
  ["outgoing-link", "Outgoing links", "horizontal"], ["outline", "Outline", "vertical"],
  ["file-properties", "File properties", "horizontal"],
];

function beginOwned(paths) {
  if (globalThis.__linkedViews) throw Error("A linked-view fixture already owns this renderer");
  const w = app.workspace, commands = app.plugins.modules["@codemirror/commands"];
  const p = globalThis.__linkedViews = { app, workspace: w, vault: app.vault, root: app.vault.rootPath, adapter: app.vault.adapter,
    vaultRoot: app.vault.getRoot(), layout: JSON.stringify(w.getLayout()), restoreTree: w.snapshotTree(), paths,
    recent: w.recentFiles.serialize(), lastFile: w.lastFile, groups: new Map(w.groupLinks),
    viewOptions: new Map([...w.viewOptions].map(([key, value]) => [key, structuredClone(value)])),
    docks: [w.leftSplit,w.rightSplit].map(dock => ({dock,collapsed:dock.collapsed,width:dock.width})), owned: [], pointers: [], events: [], abort: new AbortController(),
    original: w.leaves().map(leaf => { const view=leaf.view,editor=view.editor;return {leaf,view,parent:leaf.parent,root:leaf.getRoot(),document:view.containerEl.ownerDocument,
      state:structuredClone(view.getState()),file:view.file,editor,session:view.session,saved:view.session?.document,text:editor?.getValue(),
      cm:editor?.cm,doc:editor?.cm.state.doc,selection:editor?.cm.state.selection,undo:editor?commands.undoDepth(editor.cm.state):null,redo:editor?commands.redoDepth(editor.cm.state):null,
      pinned:leaf.pinned,group:w.getGroup(leaf)}; }) };
  for (const type of ["mousedown","mouseup","click","contextmenu","mousemove","keydown"]) document.addEventListener(type,event=>{
    const leaf=event.target.closest?.("[data-leaf-id],[data-tab-id]"), menu=event.target.closest?.(".menu");
    if (!menu && !p.owned.some(entry=>entry.id===(leaf?.dataset.leafId??leaf?.dataset.tabId))) return;
    const record={type,trusted:event.isTrusted,button:event.button??null,key:event.key??null,target:event.target.closest?.("[data-menu-title]")?.dataset.menuTitle??leaf?.dataset.leafId??leaf?.dataset.tabId??null};
    p.events.push(record); if(p.pointer&&["mousedown","mouseup","click","contextmenu"].includes(type)) p.pointer.events.push({...record,owned:event.composedPath().includes(p.pointer.control)});
  },{capture:true,signal:p.abort.signal});
  p.source=w.getLeaf("tab");p.owned.push(p.source);
  return {root:p.root,readOnly:app.vault.readOnly,source:p.source.id,original:p.original.length};
}

function currentOwner() {
  const p=__linkedViews,w=app.workspace;
  if(app!==p.app||app.workspace!==p.workspace||app.vault!==p.vault||app.vault.rootPath!==p.root||app.vault.adapter!==p.adapter||app.vault.getRoot()!==p.vaultRoot) throw Error("The linked-view fixture lost its vault/workspace owner");
  for(const leaf of p.owned) if(w.getLeafById(leaf.id)===leaf&&!leaf.view.containerEl.isConnected) throw Error("An owned linked view was detached");
  return true;
}

function providerReceipt(type,path) {
  const p=__linkedViews,w=app.workspace,leaf=p.target,view=leaf?.view,file=app.vault.getFileByPath(path),label=path.endsWith("A.md")?"Alpha linked λ":"Beta linked λ";
  if(!leaf||w.getLeafById(leaf.id)!==leaf||view.getViewType()!==type||!view.isLoaded||view.file!==file||!leaf.isVisible()) return {ready:false};
  const root=view.containerEl,group=w.getGroup(leaf),sourceGroup=w.getGroup(p.expectedGroupSource??p.source),result={ready:true,type,path,group,sourceGroup,pinned:leaf.pinned,visible:root.checkVisibility()};
  if(type==="localgraph") {const status=root.querySelector("[data-graph-status]");result.ready=status?.dataset.graphComplete==="true"&&status.dataset.graphCenter===path&&!status.classList.contains("is-error");result.center=status?.dataset.graphCenter;}
  if(type==="backlink") {result.caption=root.querySelector("[data-backlink-file]")?.textContent;result.ready=result.caption?.includes(path)&&root.querySelectorAll("[data-backlink-open]").length>0;}
  if(type==="outgoing-link") {result.caption=root.querySelector("[data-outgoing-file]")?.textContent;result.ready=result.caption?.includes(path)&&root.querySelectorAll("[data-outgoing-pane-link]").length>0;}
  if(type==="outline") {result.headings=[...root.querySelectorAll(".outline-heading")].map(node=>node.textContent);result.ready=result.headings.includes(label);}
  if(type==="file-properties") {const row=root.querySelector('[data-property-key="linked_title"]');result.value=row?.querySelector("[data-metadata-input]")?.textContent??row?.querySelector("[data-property-text-link]")?.textContent;result.ready=result.value===label;}
  const follow=root.querySelector('[data-backlink-option="followActiveFile"],[data-outgoing-follow],[data-properties-follow]');
  if(follow) result.follow={disabled:follow.disabled,checked:follow.checked,title:follow.title};
  return result;
}

function noteProof(expected) {
  const p=__linkedViews,w=app.workspace,m=app.plugins.modules["@codemirror/commands"],view=p.source.view,editor=view.editor;
  return {registered:w.getLeafById(p.source.id)===p.source,sourceFile:view.file?.path,text:editor.getValue(),expected:editor.getValue()===expected,
    readOnly:app.vault.readOnly,session:!!view.session&&w.sessions.get(view.file.path)===view.session,bom:view.session?.document.hasBom===true,
    caret:!!p.checkpoint&&view===p.checkpoint.view&&editor.cm.state.selection.eq(p.checkpoint.selection),sourceDoc:editor.cm.state.doc===p.checkpoint?.doc,sourceSaved:view.session?.document===p.checkpoint?.saved,
    undo:m.undoDepth(editor.cm.state),redo:m.redoDepth(editor.cm.state),closing:app.changingVault||w.isChangingFiles||w.isChangingLayout,
    original:p.original.map(old=>{const v=old.leaf.view,e=v.editor;return {id:old.leaf.id,view:v===old.view,file:!old.editor||v.file===old.file,
      editor:e===old.editor,session:v.session===old.session,saved:v.session?.document===old.saved,text:e?.getValue()===old.text,
      doc:!e||e.cm.state.doc===old.doc,selection:!e||e.cm.state.selection.eq(old.selection),undo:!e||m.undoDepth(e.cm.state)===old.undo,redo:!e||m.redoDepth(e.cm.state)===old.redo,
      pinned:old.leaf.pinned===old.pinned,group:w.getGroup(old.leaf)===old.group};})};
}

function diagnostics() {
  const p=globalThis.__linkedViews;if(!p)return null;
  return {root:app.vault.rootPath,active:app.workspace.activeLeaf?.id,source:p.source?.id,target:p.target?.id,stage:p.stage,
    leaves:app.workspace.leaves().map(leaf=>({id:leaf.id,type:leaf.view.getViewType(),file:leaf.view.file?.path,group:app.workspace.getGroup(leaf),pinned:leaf.pinned,visible:leaf.isVisible()})),
    overlay:[...document.querySelectorAll("[data-workspace-link-target]")].map(node=>({target:node.dataset.workspaceLinkTarget,hidden:node.hidden,rect:node.getBoundingClientRect().toJSON()})),
    menus:[...document.querySelectorAll(".menu")].map(menu=>[...menu.querySelectorAll(":scope>.menu-item")].map(item=>({title:item.dataset.menuTitle,disabled:item.disabled}))),
    events:p.events,pointers:p.pointers,error:document.querySelector("#client-errors")?.textContent};
}

/** Same public UI flow in native and genuine writable-WASM hosts; no OS pointer or clipboard. */
export async function checkLinkedViewActions(tools) {
  const {directory,evaluate,command,press,wait,capture,report}=tools;
  const {mkdir,readFile,writeFile,unlink,rmdir}=tools.files??nodeFs;
  const folder="Linked view actions",paths=["A.md","B.md","Other.md","Context.base"].map(name=>folder+"/"+name);
  const contents=[
    "\ufeff---\r\nlinked_title: Alpha linked λ\r\n---\r\n# Alpha linked λ\r\n\r\n[[B]]\r\n\r\nUnchanged alpha body 😀.\r\n",
    "\ufeff---\r\nlinked_title: Beta linked λ\r\n---\r\n# Beta linked λ\r\n\r\n[[A]]\r\n\r\nUnchanged beta body 😀.\r\n",
    "\ufeff# Unrelated peer\r\n\r\n[[A]] [[B]]\r\nUnchanged unrelated body.\r\n",
    "\ufeff# Retain exact base bytes\r\nfilters: file.path == this.file.path\r\nviews:\r\n  - type: table\r\n    name: Context\r\n    order: [file.name]\r\n",
  ];
  const checks=[],observations={providers:[],selections:[]},created=[];let madeDirectory=false,begun=false,failure=null,stage="fixture";
  const pass=text=>{checks.push(text);report.checks.push(text);console.log("PASS "+text);};
  const idle=()=>wait('!app.core.busy&&!app.workspace.isChangingFiles&&!app.workspace.isChangingLayout&&![...app.workspace.sessions.values()].some(s=>s.isSaving||s.isReloading)',"linked-view queues are idle");
  const pointFor=selector=>evaluate(`(async()=>{const p=__linkedViews;let prior=null,stable=0;const samples=[];for(let frame=0;frame<120;frame++){const control=document.querySelector(${q(selector)});if(!control?.isConnected)throw Error('Missing linked-view pointer target');if(!frame)control.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});await new Promise(requestAnimationFrame);const r=control.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y),shape=JSON.stringify([r.left,r.top,r.width,r.height]);const reachable=control.checkVisibility()&&!control.disabled&&r.width>0&&r.height>0&&x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&(hit===control||control.contains(hit));stable=reachable&&shape===prior?stable+1:reachable?1:0;prior=shape;samples.push({frame,stable,reachable,box:r.toJSON(),hit:hit?.tagName});if(samples.length>8)samples.shift();if(stable>=3){p.pointer={control,selector:${q(selector)},samples,events:[]};return{x,y}}}throw Error('Linked-view target never reached stable unobscured geometry')})()`);
  const pointer=async(selector,button="left")=>{
    const point=await pointFor(selector),buttons=button==="right"?2:1;
    await command("Input.dispatchMouseEvent",{type:"mouseMoved",...point});
    await evaluate(`(()=>{const c=__linkedViews.pointer.control,r=c.getBoundingClientRect(),hit=document.elementFromPoint(${point.x},${point.y});if(c!==document.querySelector(${q(selector)})||!c.isConnected||!(hit===c||c.contains(hit))||Math.abs(r.left+r.width/2-${point.x})>.25||Math.abs(r.top+r.height/2-${point.y})>.25)throw Error('Linked-view pointer target changed before press')})()`);
    await command("Input.dispatchMouseEvent",{type:"mousePressed",...point,button,buttons,clickCount:1});
    await command("Input.dispatchMouseEvent",{type:"mouseReleased",...point,button,buttons:0,clickCount:1});
    const receipt=await evaluate("(()=>{const p=__linkedViews,r={selector:p.pointer.selector,samples:p.pointer.samples,events:p.pointer.events};p.pointers.push(r);p.pointer=null;return r})()");
    assert.ok(receipt.events.some(event=>event.type==="mousedown"&&event.trusted&&event.owned),"actual owned trusted press");
    assert.ok(receipt.events.some(event=>event.type==="mouseup"&&event.trusted&&event.owned),"actual owned trusted release");return receipt;
  };
  const menuTitle=title=>`.menu .menu-item[data-menu-title=${q(title)}]`;
  const tab=id=>`[data-tab-id=${q(id)}]`;
  const sourceId=()=>evaluate("__linkedViews.source.id");
  const context=async leaf=>{await pointer(tab(leaf),"right");await wait('!!document.querySelector(".menu")',"real tab context menu");};
  const paneMenu=async()=>{await evaluate("app.workspace.revealLeaf(__linkedViews.source)");await pointer(`[data-leaf-id=${q(await sourceId())}] [data-workspace-action="pane-options"]`);await wait(`!!document.querySelector(${q('.menu [data-menu-title="Open linked view"]')})`,"real Open linked view section");};
  const openSubmenu=async()=>{await pointer(menuTitle("Open linked view"));await wait('document.querySelectorAll(".menu").length===2',"actual linked-view child menu");};
  const prove=async expected=>{await idle();const proof=await evaluate(invoke(noteProof,expected));for(const key of ["registered","expected","session","bom","caret","sourceDoc","sourceSaved"])assert.equal(proof[key],true,key);assert.equal(proof.closing,false);assert.equal(proof.undo,0);assert.equal(proof.redo,0);for(const original of proof.original)for(const [key,value]of Object.entries(original))if(key!=="id")assert.equal(value,true,`original ${original.id} ${key}`);for(let index=0;index<paths.length;index++)assert.equal(await readFile(join(directory,paths[index]),"utf8"),contents[index]);return proof;};
  const navigate=async index=>{await evaluate(`(async()=>{const p=__linkedViews,w=app.workspace;await p.source.openFile(app.vault.getFileByPath(${q(paths[index])}),{active:false});w.setActiveLeaf(p.source,{focus:false});const view=p.source.view;p.checkpoint={view,selection:view.editor.cm.state.selection,doc:view.editor.cm.state.doc,saved:view.session.document};(p.noteSelections??=new Map()).set(view.file.path,view.editor.cm.state.selection)})()`);await idle();};
  const ready=async(type,path)=>{await wait(`${invoke(providerReceipt,type,path)}.ready===true`,"real "+type+" rendered "+path);const receipt=await evaluate(invoke(providerReceipt,type,path));assert.equal(receipt.group,receipt.sourceGroup);assert.ok(receipt.group);if(receipt.follow){assert.equal(receipt.follow.disabled,true);assert.equal(receipt.follow.checked,false);assert.match(receipt.follow.title,/Unlink/);}return receipt;};
  const optional=async path=>{try{return await readFile(join(directory,path));}catch(error){if(error.code!=="ENOENT")throw error;return null;}};
  const configurationPaths=[".obsidian/app.json",".obsidian/core-plugins.json",".obsidian/graph.json"],configuration=new Map();
  report.linkedViewActions={status:"running",scope:"actual menus and linked provider navigation",checks,observations,physicalPointer:false,trustedCdpPointer:true,originalRuntime:false,fsPort:tools.files?"injected actual filesystem port":"native filesystem"};
  try{
    await idle();for(const path of configurationPaths)configuration.set(path,await optional(path));
    assert.equal(await evaluate('["graph","backlink","outgoing-link","outline","properties","bases"].every(id=>app.core.isEnabled(id))'),true,"All five related views and the real Bases provider must be enabled for this collection");
    await mkdir(join(directory,folder));madeDirectory=true;
    for(let index=0;index<paths.length;index++){await writeFile(join(directory,paths[index]),contents[index],{flag:"wx"});created.push(paths[index]);}
    await evaluate("(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()");
    const initial=await evaluate(invoke(beginOwned,paths));begun=true;report.linkedViewActions.actualReadOnly=initial.readOnly;
    await navigate(0);await evaluate("(()=>{const p=__linkedViews,w=app.workspace;p.peer=w.createLeafBySplit(p.source,'vertical');p.owned.push(p.peer)})()");
    await evaluate(`__linkedViews.peer.openFile(app.vault.getFileByPath(${q(paths[2])}),{active:false})`);await prove(contents[0].slice(1));
    for(const [type,title,direction]of definitions){
      stage="open "+type;await evaluate(`__linkedViews.stage=${q(stage)}`);await navigate(0);await paneMenu();await openSubmenu();
      const titles=await evaluate('[...document.querySelectorAll(".menu:last-of-type > .menu-item")].map(row=>row.dataset.menuTitle)');assert.deepEqual([...titles].sort(),definitions.map(row=>row[1]).sort());
      if(observations.menuOrder)assert.deepEqual(titles,observations.menuOrder,"core menu order remains stable across provider actions");else observations.menuOrder=titles;
      await capture?.("linked-"+type+"-submenu");
      await evaluate("__linkedViews.beforeOpen=new Set(app.workspace.leaves())");await pointer(menuTitle(title));await wait(`app.workspace.activeLeaf.view.getViewType()===${q(type)}`,"new actual "+type+" active");
      const opened=await evaluate(`(()=>{const p=__linkedViews,w=app.workspace,t=w.activeLeaf;if(p.beforeOpen.has(t))throw Error('Menu reused an unrelated pane');p.target=t;p.owned.push(t);return{id:t.id,direction:t.parent.parent.direction,group:w.getGroup(t),sourceGroup:w.getGroup(p.source),file:t.view.file?.path}})()`);
      assert.equal(opened.direction,direction);assert.equal(opened.file,paths[0]);assert.equal(opened.group,opened.sourceGroup);assert.ok(opened.group);
      const initialReceipt=await ready(type,paths[0]);await prove(contents[0].slice(1));
      await navigate(1);const beta=await ready(type,paths[1]);await prove(contents[1].slice(1));
      await evaluate("app.workspace.setActiveLeaf(__linkedViews.peer,{focus:false})");await idle();assert.equal((await ready(type,paths[1])).path,paths[1]);
      assert.equal(await evaluate("app.workspace.activeLeaf===__linkedViews.peer"),true,"group hook must ignore unrelated active peer");
      await context(opened.id);await pointer(menuTitle("Pin"));assert.equal(await evaluate("__linkedViews.source.pinned&&__linkedViews.target.pinned"),true,"native group pin propagation");
      await navigate(0);const pinned=await ready(type,paths[0]);assert.equal(pinned.pinned,true);await prove(contents[0].slice(1));
      await context(opened.id);await pointer(menuTitle("Unpin"));assert.equal(await evaluate("!__linkedViews.source.pinned&&!__linkedViews.target.pinned"),true);
      observations.providers.push({type,title,direction,opened,initial:initialReceipt,beta,pinned,unrelatedActiveIgnored:true,physicalBytesPreserved:true,sourceHistoryUnchanged:true});
      await capture?.("linked-"+type);
      if(type==="file-properties"){
        stage="bound provider join";
        await context(opened.id);await pointer(menuTitle("Unlink tab"));
        await wait("__linkedViews.target.view.getState().followActiveFile===true","newly created bound view resumes active-note follow on unlink");
        await evaluate(`__linkedViews.peer.openFile(app.vault.getFileByPath(${q(paths[1])}),{active:true})`);
        await wait(`__linkedViews.target.view.file===app.vault.getFileByPath(${q(paths[1])})`,"new bound provider follows active B after unlink");
        await navigate(0);await wait(`__linkedViews.target.view.file===app.vault.getFileByPath(${q(paths[0])})`);
        await pointer(`[data-leaf-id=${q(opened.id)}] [data-properties-follow]`);
        await wait("__linkedViews.target.view.getState().followActiveFile===false","fixed unlinked provider preference");
        await evaluate(`__linkedViews.peer.openFile(app.vault.getFileByPath(${q(paths[1])}),{active:true})`);
        assert.equal(await evaluate("__linkedViews.target.view.file.path"),paths[0],"explicitly fixed unlinked pane keeps A");
        await context(opened.id);await pointer(menuTitle("Link tab"));
        const peerId=await evaluate("__linkedViews.peer.id"),point=await pointFor(`[data-leaf-id=${q(peerId)}]`);
        await command("Input.dispatchMouseEvent",{type:"mouseMoved",...point});await wait(`document.querySelector('[data-workspace-link-target=${q(peerId)}]')?.hidden===false`);
        await command("Input.dispatchMouseEvent",{type:"mousePressed",...point,button:"left",buttons:1,clickCount:1});await command("Input.dispatchMouseEvent",{type:"mouseReleased",...point,button:"left",buttons:0,clickCount:1});
        const joined=await evaluate("(()=>{const p=__linkedViews;p.expectedGroupSource=p.peer;return{events:p.pointer.events,source:p.target.id,target:p.peer.id}})()");
        for(const type of ["mousedown","mouseup"])assert.ok(joined.events.some(event=>event.type===type&&event.trusted&&event.owned),"owned trusted manual bound-provider "+type);
        await ready(type,paths[1]);await prove(contents[0].slice(1));
        await context(opened.id);await pointer(menuTitle("Unlink tab"));assert.equal(await evaluate("__linkedViews.target.view.getState().followActiveFile"),false,"fixed unlinked preference remains an explicit extension");
        await evaluate("__linkedViews.peer.setGroup(null);__linkedViews.expectedGroupSource=null");
        observations.selections.push({boundProviderJoin:joined,immediateFile:paths[1],newCreatedUnlinkResumes:true,fixedUnlinkedPreferencePreserved:true});
        pass("A new File properties tab resumes active-note following on Unlink; an explicitly fixed A tab immediately adopts B when its real Link tab gesture joins B’s group, retaining its fixed preference on later Unlink.");
      }
      await evaluate("(async()=>{const p=__linkedViews;await app.workspace.closeLeaf(p.target);p.source.setGroup(null);p.target=null})()");
      pass("Actual Open linked view → "+title+" creates the "+direction+" split and rendered provider; A→B, unrelated active peer and pinned group navigation preserve BOM/CRLF/source/history.");
    }
    stage="Bases linked context";await evaluate(`__linkedViews.stage=${q(stage)}`);await navigate(0);
    const baseId=await evaluate(`(async()=>{const p=__linkedViews,w=app.workspace;p.baseLeaf=w.createLeafBySplit(p.source,'vertical');p.owned.push(p.baseLeaf);await p.baseLeaf.openFile(app.vault.getFileByPath(${q(paths[3])}),{active:true});const v=p.baseLeaf.view;p.baseBefore={view:v,file:v.file,saved:v.savedDocument,data:v.data,text:v.getViewData(),state:JSON.stringify(v.getState())};return p.baseLeaf.id})()`);
    const baseRows=()=>evaluate(`(()=>{const p=__linkedViews,v=p.baseLeaf.view;return{complete:v.contentEl.dataset.basesComplete==='true',rows:[...v.containerEl.querySelectorAll('[data-bases-row]')].map(row=>row.dataset.basesRow),base:v===p.baseBefore.view&&v.file===p.baseBefore.file&&v.savedDocument===p.baseBefore.saved&&v.data===p.baseBefore.data&&v.getViewData()===p.baseBefore.text&&JSON.stringify(v.getState())===p.baseBefore.state&&!v.isDirty&&!v.isSaving}})()`);
    const expectBase=async path=>{await wait(`(()=>{const v=__linkedViews.baseLeaf.view;return v.contentEl.dataset.basesComplete==='true'&&JSON.stringify([...v.containerEl.querySelectorAll('[data-bases-row]')].map(row=>row.dataset.basesRow))===${q(JSON.stringify([path]))}})()`,"real Bases worker context query for "+path);const proof=await baseRows();assert.equal(proof.base,true,"linked context must preserve exact .base owner, saved source and serializer state");assert.deepEqual(proof.rows,[path]);return proof;};
    const baseInitial=await expectBase(paths[3]);await context(baseId);await pointer(menuTitle("Link tab"));
    const baseSourceId=await sourceId(),basePoint=await pointFor(tab(baseSourceId));await command("Input.dispatchMouseEvent",{type:"mouseMoved",...basePoint});
    await wait(`document.querySelector('[data-workspace-link-target=${q(baseSourceId)}]')?.hidden===false`,"Bases Link tab targets the real selected note pane");
    await command("Input.dispatchMouseEvent",{type:"mousePressed",...basePoint,button:"left",buttons:1,clickCount:1});await command("Input.dispatchMouseEvent",{type:"mouseReleased",...basePoint,button:"left",buttons:0,clickCount:1});
    const baseEvents=await evaluate("__linkedViews.pointer.events");for(const type of ["mousedown","mouseup"])assert.ok(baseEvents.some(event=>event.type===type&&event.trusted&&event.owned));
    const baseAlpha=await expectBase(paths[0]);await prove(contents[0].slice(1));
    await navigate(1);const baseBeta=await expectBase(paths[1]);await prove(contents[1].slice(1));
    const walkHistory=async(direction,index)=>{
      await pointer(`[data-leaf-id=${q(baseSourceId)}] .view-header-nav-buttons > button:${direction<0?'first':'last'}-child`);
      await wait(`__linkedViews.source.view.file?.path===${q(paths[index])}`,"actual source "+(direction<0?"Back":"Forward")+" file");await idle();
      await evaluate("(()=>{const p=__linkedViews,v=p.source.view;if(!v.editor.cm.state.selection.eq(p.noteSelections.get(v.file.path)))throw Error('History did not restore the original note caret');p.checkpoint={view:v,selection:v.editor.cm.state.selection,doc:v.editor.cm.state.doc,saved:v.session.document}})()");
      const receipt=await expectBase(paths[index]);await prove(contents[index].slice(1));return receipt;
    };
    const baseBack=await walkHistory(-1,0),baseForward=await walkHistory(1,1);
    await context(baseId);await pointer(menuTitle("Pin"));await navigate(0);const basePinned=await expectBase(paths[0]);
    assert.equal(await evaluate("__linkedViews.baseLeaf.pinned&&__linkedViews.source.pinned"),true);await context(baseId);await pointer(menuTitle("Unpin"));
    await evaluate("app.workspace.setActiveLeaf(__linkedViews.peer,{focus:false})");await idle();await expectBase(paths[0]);
    await context(baseId);await pointer(menuTitle("Unlink tab"));const activePath=await evaluate("app.workspace.getActiveFile().path");const baseUnlinked=await expectBase(activePath);
    await prove(contents[0].slice(1));observations.basesContext={status:"passed",baseFile:paths[3],initial:baseInitial,alpha:baseAlpha,beta:baseBeta,back:baseBack,forward:baseForward,pinned:basePinned,unlinked:baseUnlinked,trustedTargetEvents:baseEvents,actualWorkerQuery:true,sourceBackAndForward:true,sourceHistoryUnchanged:true,physicalBaseBytesPreserved:true};
    await capture?.("linked-bases-context");await evaluate("(async()=>{const p=__linkedViews;await app.workspace.closeLeaf(p.baseLeaf);p.source.setGroup(null)})()");
    pass("Real Bases Link tab changes only its worker’s this-file query context across A→B, trusted Back/Forward, pinned navigation and Unlink; .base bytes, file/session/serializer state and note source/history remain exact.");
    stage="inactive tab linking";await evaluate(`__linkedViews.stage=${q(stage)}`);await navigate(0);
    await evaluate(`(async()=>{const p=__linkedViews,w=app.workspace;w.setActiveLeaf(p.source,{focus:false});p.cover=w.getLeaf('tab');p.owned.push(p.cover);await p.cover.openFile(app.vault.getFileByPath(${q(paths[2])}),{active:true});w.setActiveLeaf(p.peer,{focus:false})})()`);
    const source=await sourceId(),peer=await evaluate("__linkedViews.peer.id");
    assert.equal(await evaluate("__linkedViews.source.isVisible()"),false);
    await context(source);assert.equal(await evaluate("app.workspace.activeLeaf===__linkedViews.peer"),true);await pointer(menuTitle("Link tab"));
    const targetPoint=await pointFor(`[data-leaf-id=${q(peer)}]`);await command("Input.dispatchMouseEvent",{type:"mouseMoved",...targetPoint});
    await wait(`document.querySelector('[data-workspace-link-target=${q(peer)}]')?.hidden===false`,"real link target overlay");
    const overlay=await evaluate(`(()=>{const n=document.querySelector('[data-workspace-link-target=${q(peer)}]');return{target:n.dataset.workspaceLinkTarget,rect:n.getBoundingClientRect().toJSON(),class:n.className}})()`);
    await command("Input.dispatchMouseEvent",{type:"mousePressed",...targetPoint,button:"left",buttons:1,clickCount:1});await command("Input.dispatchMouseEvent",{type:"mouseReleased",...targetPoint,button:"left",buttons:0,clickCount:1});
    const targetEvents=await evaluate("__linkedViews.pointer.events");for(const type of ["mousedown","mouseup"])assert.ok(targetEvents.some(event=>event.type===type&&event.trusted&&event.owned),"real Link target "+type);
    await wait("!!app.workspace.getGroup(__linkedViews.source)&&app.workspace.getGroup(__linkedViews.source)===app.workspace.getGroup(__linkedViews.peer)&&!document.querySelector('[data-workspace-link-target]')","actual Link tab mouseup and overlay teardown");
    observations.selections.push({sourceHidden:true,target:peer,overlay,targetEvents,trustedPointer:true});await prove(contents[0].slice(1));
    await context(source);await pointer(menuTitle("Unlink tab"));assert.equal(await evaluate("app.workspace.getGroup(__linkedViews.source)"),null);assert.equal(await evaluate("app.workspace.activeLeaf===__linkedViews.peer"),true);
    await evaluate("__linkedViews.peer.setGroup(null)");
    pass("Link tab from an inactive hidden source preserves its active peer, shows the real hovered pane overlay and links on trusted mouse release; Unlink tab retires only that source membership.");
    stage="link cancellation";await context(source);await pointer(menuTitle("Link tab"));
    const cancelPoint=await pointFor(`[data-leaf-id=${q(peer)}]`);await command("Input.dispatchMouseEvent",{type:"mouseMoved",...cancelPoint});await wait("!!document.querySelector('[data-workspace-link-target]')");await press("Escape","Escape",27);
    assert.equal(await evaluate("!document.querySelector('[data-workspace-link-target]')&&!app.workspace.getGroup(__linkedViews.source)"),true);await prove(contents[0].slice(1));
    pass("Escape cancels the owned Link tab target gesture and overlay without changing source or group membership.");
    await context(source);await pointer(menuTitle("Link tab"));await command("Input.dispatchMouseEvent",{type:"mouseMoved",...cancelPoint});await wait("!!document.querySelector('[data-workspace-link-target]')");
    await navigate(1);await command("Input.dispatchMouseEvent",{type:"mouseReleased",...cancelPoint,button:"left",buttons:0,clickCount:1});
    assert.equal(await evaluate("!document.querySelector('[data-workspace-link-target]')&&!app.workspace.getGroup(__linkedViews.source)"),true);await prove(contents[1].slice(1));
    pass("A changed source file retires a held Link tab gesture before final pointer release; no replacement source is linked or edited.");
    stage="closed target";await context(source);await pointer(menuTitle("Link tab"));
    const closedPoint=await pointFor(`[data-leaf-id=${q(peer)}]`);await command("Input.dispatchMouseEvent",{type:"mouseMoved",...closedPoint});await wait("!!document.querySelector('[data-workspace-link-target]')");
    await evaluate("app.workspace.closeLeaf(__linkedViews.peer)");await press("Escape","Escape",27);
    assert.equal(await evaluate("!document.querySelector('[data-workspace-link-target]')&&!app.workspace.getGroup(__linkedViews.source)"),true);await prove(contents[1].slice(1));
    pass("Closing the currently hovered owned target and canceling selection leaves no stale overlay or linked membership.");
    for(const [path,bytes]of configuration)assert.deepEqual(await optional(path),bytes,path+" configuration bytes");
    report.linkedViewActions.status="passed";
  }catch(error){failure=error;report.linkedViewActions.status="failed";report.linkedViewActions.failure={stage,message:String(error),snapshot:await evaluate(invoke(diagnostics)).catch(error=>({unavailable:String(error)}))};try{await capture?.("linked-view-precleanup-failure");}catch(error){report.linkedViewActions.failure.captureError=String(error);}}
  finally{
    const cleanup=[];
    if(begun)try{await press("Escape","Escape",27);await evaluate("__linkedViews.abort.abort()");}catch(error){cleanup.push(error);}
    const sameOwner=!begun||await evaluate(invoke(currentOwner)).catch(()=>false);
    if(!sameOwner)cleanup.push(Error("Refuse linked-view cleanup after its original vault/workspace owner changed"));
    if(begun&&sameOwner)try{
      await evaluate(`(async()=>{const p=__linkedViews,w=app.workspace;for(const leaf of [...p.owned].reverse()){if(w.getLeafById(leaf.id)!==leaf)continue;if(leaf.view.file&&!p.paths.includes(leaf.view.file.path))throw Error('Unexpected file in owned linked-view pane');if(leaf.pinned)leaf.setPinned(false);if(w.getGroup(leaf))leaf.setGroup(null);await w.closeLeaf(leaf)}for(const old of p.original){if(w.getLeafById(old.leaf.id)!==old.leaf||old.leaf.view!==old.view||old.view.containerEl.ownerDocument!==old.document||old.leaf.pinned!==old.pinned||w.getGroup(old.leaf)!==old.group)throw Error('Original pane/group/pin owner changed');const current=old.view.getState();if(JSON.stringify(current)!==JSON.stringify(old.state)){const strip=value=>{const next=structuredClone(value);delete next.file;return JSON.stringify(next)};if(old.editor||!p.paths.includes(current.file)||strip(current)!==strip(old.state))throw Error('An unrelated original view state changed');await old.view.setState(structuredClone(old.state),{})}}p.restoreTree();for(const{dock,collapsed,width}of p.docks){dock.setWidth(width,false);if(dock.collapsed!==collapsed)collapsed?dock.collapse():dock.expand()}w.lastFile=p.lastFile;w.recentFiles.load(p.recent);const current=w.getLayout(),replay=structuredClone(current);for(const[key,value]of p.viewOptions)replay.views[key]=structuredClone(value);for(const key of Object.keys(replay.views))if(!p.viewOptions.has(key)&&!['workspace-navigation','workspace-recent-files','workspace-linked-groups','workspace-windows'].includes(key))delete replay.views[key];if(JSON.stringify(current)!==p.layout)throw Error('Full original layout was not restored; refuse overwriting unrelated preferences');await w.flushLayout()})()`);
    }catch(error){cleanup.push(error);}
    if(sameOwner&&!cleanup.length)try{
      for(let index=0;index<created.length;index++){assert.equal(await readFile(join(directory,created[index]),"utf8"),contents[paths.indexOf(created[index])]);await unlink(join(directory,created[index]));}
      if(madeDirectory)await rmdir(join(directory,folder));await evaluate("(async()=>{await app.vault.refresh();await app.metadataCache.refresh()})()");
      if(begun){const proof=await evaluate(`(()=>{const p=__linkedViews,w=app.workspace;const result={layout:JSON.stringify(w.getLayout())===p.layout,groups:p.original.every(old=>w.getGroup(old.leaf)===old.group&&old.leaf.pinned===old.pinned),closed:p.owned.every(leaf=>w.getLeafById(leaf.id)!==leaf&&!leaf.view.isLoaded),sessions:![...w.sessions.keys()].some(path=>p.paths.includes(path)),overlay:!document.querySelector('[data-workspace-link-target]')};delete globalThis.__linkedViews;return result})()`);for(const[key,value]of Object.entries(proof))assert.equal(value,true,"cleanup "+key);report.linkedViewActions.cleanup=proof;}
      for(const[path,bytes]of configuration)assert.deepEqual(await optional(path),bytes,"cleanup "+path+" configuration bytes");
    }catch(error){cleanup.push(error);}
    if(cleanup.length){report.linkedViewActions.status="failed";report.linkedViewActions.cleanupErrors=cleanup.map(error=>String(error));failure=new AggregateError([...(failure?[failure]:[]),...cleanup],"Linked-view validation or exact cleanup failed");}
  }
  if(failure)throw failure;
  pass("Linked-view cleanup restores original tabs/docks/active layout/groups/pins/recents, preserves all original source sessions/caret/history and exact configuration bytes, and removes only verified owned fixture files.");
}
