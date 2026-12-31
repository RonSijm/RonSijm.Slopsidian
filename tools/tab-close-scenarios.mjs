import assert from "node:assert/strict";
import {beginHistoryMenu,finishHistoryMenu} from "./history-menu-scenarios.mjs";
import {beginWindowRealmAudit,finishWindowRealmAudit} from "./window-menu-scenarios.mjs";
export const TAB_CLOSE_INPUTS=Object.fromEntries(["left","pinned","owner","right","last","peer","foreign"].map(role=>{
 const path=`Tab close ${role}.md`;return[path,`# Tab close ${role}\n\nSynthetic local bulk-tab-close fixture.\n`];
}));
const q=JSON.stringify,invoke=(fn,...args)=>`(${fn.toString()})(${args.map(q).join(",")})`;
async function prepareTabClosing(inputs){
 const p=__historyMenuFixture;if(app.markdownAutosave.enabled)throw Error("Pause autosave in this disposable bulk-close fixture");
 p.closeInputs=inputs;p.closeReadOnly=app.vault.readOnly;p.closeCurrent=()=>app===p.app&&app.workspace===p.w&&app.vault===p.vault&&app.vault.rootPath===p.root&&app.vault.getRoot()===p.vaultRoot&&app.vault.adapter===p.adapter&&app.vault.readOnly===p.closeReadOnly;
 p.closeFiles=Object.fromEntries(Object.keys(inputs).map(path=>[path,app.vault.getFileByPath(path)]));
 const anchors=app.vault.getMarkdownFiles().filter(file=>!Object.hasOwn(inputs,file.path));if(anchors.length<2)throw Error("Provide two original anchor notes");
 for(const file of [...Object.values(p.closeFiles),...anchors.slice(0,2)]){if(!file)throw Error("Missing synthetic bulk-close file");if(!p.files.includes(file)){p.files.push(file);p.contents.push(await app.vault.read(file));}}
 await p.leaf.openFile(anchors[0],{active:false});await p.peer.openFile(anchors[1],{active:false});
 for(const old of p.original)old.leaf.setPinned(true);p.leaf.setPinned(true);p.peer.setPinned(true);p.w.setActiveLeaf(p.peer,{focus:false});await p.w.whenIdle();
 return{readOnly:app.vault.readOnly,viewport:p.viewport};
}
async function createCloseCase(popup=false){
 const p=__historyMenuFixture,w=p.w,roles=["left","pinned","owner","right","last"],leaves={};
 const first=popup?w.getLeaf("window"):w.createLeafBySplit(p.leaf,"vertical");
 for(const[at,role]of roles.entries()){const leaf=at===0?first:w.createTab(first.parent);p.owned.push(leaf);leaves[role]=leaf;await leaf.setViewState({type:"markdown",state:{file:`Tab close ${role}.md`,mode:"source",source:true},active:false});}
 leaves.pinned.setPinned(true);leaves.peer=w.createLeafBySplit(p.peer,"vertical");p.owned.push(leaves.peer);await leaves.peer.setViewState({type:"markdown",state:{file:"Tab close peer.md",mode:"source",source:true},active:false});
 p.closeCase={leaves,popup,root:first.getRoot(),snapshots:null};w.setActiveLeaf(leaves.right,{focus:false});w.setActiveLeaf(leaves.peer,{focus:false});await w.whenIdle();
 for(const[role,leaf]of Object.entries(leaves)){if(leaf.view.editor.getValue()!==p.closeInputs[`Tab close ${role}.md`])throw Error("A reopened close fixture did not load its restored original text");if(leaf.view.editor.cm.root!==leaf.view.containerEl.ownerDocument)throw Error("A close-fixture replacement editor retained another document's input/selection root");}
 return{ids:Object.fromEntries(Object.entries(leaves).map(([role,leaf])=>[role,leaf.id])),name:popup?first.getRoot().surface.name:null,windowId:first.getRoot().id};
}
function snapshotCloseCase(){
 const p=__historyMenuFixture,c=p.closeCase,commands=app.plugins.modules["@codemirror/commands"];
 c.snapshots=Object.fromEntries(Object.entries(c.leaves).map(([role,leaf])=>{const view=leaf.view,editor=view.editor;return[role,{leaf,view,editor,cm:editor.cm,doc:editor.cm.state.doc,session:leaf.session,saved:leaf.session.document,text:editor.getValue(),cursor:JSON.stringify(editor.getCursor()),history:leaf.history,entries:[...leaf.history],historyJSON:JSON.stringify(leaf.history),index:leaf.historyIndex,pinned:leaf.pinned,group:p.w.getGroup(leaf),document:view.containerEl.ownerDocument,undo:commands.undoDepth(editor.cm.state),redo:commands.redoDepth(editor.cm.state)}]}));
 return{hidden:!c.leaves.owner.isVisible(),active:p.w.activeLeaf.id,dirty:Object.fromEntries(Object.entries(c.leaves).map(([role,leaf])=>[role,leaf.session.dirty]))};
}
async function inspectCloseCase(){
 const p=__historyMenuFixture,c=p.closeCase,commands=app.plugins.modules["@codemirror/commands"],result={};
 for(const[role,s]of Object.entries(c.snapshots)){
  const live=p.w.getLeafById(s.leaf.id)===s.leaf,view=s.leaf.view,editor=view.editor;
  result[role]={live,exact:live&&view===s.view&&editor===s.editor&&editor.cm===s.cm&&editor.cm.state.doc===s.doc&&s.leaf.session===s.session&&s.leaf.session.document===s.saved&&editor.getValue()===s.text&&JSON.stringify(editor.getCursor())===s.cursor
   &&s.leaf.history===s.history&&s.leaf.historyIndex===s.index&&JSON.stringify(s.leaf.history)===s.historyJSON&&s.leaf.history.every((e,i)=>e===s.entries[i])&&s.leaf.pinned===s.pinned&&p.w.getGroup(s.leaf)===s.group&&view.containerEl.ownerDocument===s.document&&commands.undoDepth(editor.cm.state)===s.undo&&commands.redoDepth(editor.cm.state)===s.redo,
   dirty:live?s.leaf.session.dirty:null,cmRootOwn:live?editor.cm.root===view.containerEl.ownerDocument:null,text:await app.vault.read(p.closeFiles[`Tab close ${role}.md`])};
 }
 return result;
}
async function cleanupCloseCase(){
 const p=__historyMenuFixture,c=p.closeCase;if(!c)return true;
 if(!p.closeCurrent())throw Error("Refuse bulk-close cleanup for a replaced workspace/vault");
 for(const leaf of Object.values(c.leaves).reverse())if(p.w.getLeafById(leaf.id)===leaf){if(leaf.session?.dirty)throw Error("Refuse closing an unexpected dirty bulk-close fixture");await p.w.closeLeaf(leaf);}
 await p.w.whenIdle();p.w.setActiveLeaf(p.peer,{focus:false});p.closeCase=null;return true;
}
async function restoreCloseBytes(){
 const p=__historyMenuFixture,changes=[];
 if(!p.closeCurrent())throw Error("Refuse restoring bytes in a replaced close-fixture vault");
 for(const[path,original]of Object.entries(p.closeInputs)){
  const file=p.closeFiles[path],actual=await app.vault.read(file);if(actual===original)continue;
  if(app.vault.readOnly||![original+"\nTarget draft",original+"\nKept draft"].includes(actual))throw Error("Refuse restoring unrecognized bulk-close fixture bytes");
  await app.vault.modify(file,original);changes.push({path,verifiedSavedText:actual,restoredText:await app.vault.read(file)});
 }
 await p.w.whenIdle();return changes;
}
function undoKnownCloseDrafts(){
 const p=globalThis.__historyMenuFixture;if(!p?.closeInputs)return true;
 if(!p.closeCurrent())throw Error("Refuse undoing a replaced close-fixture owner");
 for(const leaf of p.owned){if(p.w.getLeafById(leaf.id)!==leaf||!leaf.session?.dirty)continue;const path=leaf.view.file?.path,original=p.closeInputs[path];
  if(original===undefined||![original+"\nTarget draft",original+"\nKept draft"].includes(leaf.view.editor?.getValue()))throw Error("Refuse cleanup of an unknown dirty close owner");
  if(!app.plugins.modules["@codemirror/commands"].undo(leaf.view.editor.cm)||leaf.view.editor.getValue()!==original||leaf.session.dirty)throw Error("The exact owned close draft could not be undone");
 }return true;
}

/** Real tab menus, command-palette inputs and owned popup renderers; no OS activation or picker. */
export async function checkTabClosing({host,report,evaluate,command,press,wait,capture,connectWindow}){
 const detail=report.tabClosing={status:"running",host,checks:[],cases:[],restorationWrites:[],limits:["Synthetic native/OPFS/cached-read-only fixtures in hidden hosts; retained default 1.15.1 static reference, no fresh upstream runtime or physical OS input claim.","Only owned synthetic target notes are edited/saved by the close actions, then their verified expected bytes are restored. Writable hosts pause autosave; read-only cached files remain unchanged."]};
 const main={evaluate,command,press,wait},pass=message=>{detail.checks.push(message);report.checks.push(message);console.log("PASS "+message)};
 const trusted=async(client,selector,button="left")=>{const point=await client.evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e||e.disabled||!e.checkVisibility())throw Error('Missing enabled bulk-close control');e.scrollIntoView({block:'nearest',inline:'nearest'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return{x,y,reachable:b.width>0&&b.height>0&&e.contains(document.elementFromPoint(x,y))}})()`);assert.equal(point.reachable,true,selector);for(const type of["mouseMoved","mousePressed","mouseReleased"])await client.command("Input.dispatchMouseEvent",{type,x:point.x,y:point.y,...type==="mouseMoved"?{}:{button,clickCount:1}})};
 const choose=async(client,selector)=>{await client.press("Home","Home",36);for(let n=0;n<50;n++){if(await client.evaluate(`Boolean(document.querySelector(${q(selector)})?.classList.contains('selected'))`)){await client.press("Enter","Enter",13);return;}await client.press("ArrowDown","ArrowDown",40)}throw Error("The keyboard menu did not offer the selected bulk-close row")};
 const connect=async name=>{const remote=await connectWindow(name);assert.equal(await remote.evaluate("window.name"),name);return remote};
 let initial,failure,popup,foreign;
 const caseClient=()=>popup??main;
 const focus=async(role,client=caseClient())=>{const id=await evaluate(`__historyMenuFixture.closeCase.leaves[${q(role)}].id`);await evaluate(`app.workspace.setActiveLeaf(__historyMenuFixture.closeCase.leaves[${q(role)}],{focus:false})`);await client.evaluate(`document.querySelector('[data-leaf-id="${id}"] .cm-content').focus()`)};
 const type=async(role,text)=>{if(initial.readOnly)return;assert.ok(text.startsWith("\n"));const client=role==="peer"?main:caseClient();await focus(role,client);await client.press("End","End",35,2);await client.press("Enter","Enter",13);await client.command("Input.insertText",{text:text.slice(1)});await wait(`__historyMenuFixture.closeCase.leaves[${q(role)}].session.dirty`,"a real owned bulk-close draft");assert.equal(await evaluate(`__historyMenuFixture.closeCase.leaves[${q(role)}].view.editor.getValue()`),TAB_CLOSE_INPUTS[`Tab close ${role}.md`]+text,"Exact trusted Enter/text draft before closing")};
 const undo=async(role)=>{if(initial.readOnly||!await evaluate(`Boolean(__historyMenuFixture.closeCase&&app.workspace.getLeafById(__historyMenuFixture.closeCase.leaves[${q(role)}].id)?.session?.dirty)`))return;const client=role==="peer"?main:caseClient();await focus(role,client);await client.press("z","KeyZ",90,2);await wait(`!__historyMenuFixture.closeCase.leaves[${q(role)}].session.dirty`,"trusted Undo restores a kept close-fixture draft")};
 const openMenu=async(c,client,keyboard=false)=>{const tab=`[data-tab-id=${q(c.ids.owner)}]`;if(keyboard){const ready=await client.evaluate(`(async()=>{const e=document.querySelector(${q(tab)});if(!e)throw Error('Missing keyboard tab-menu owner');e.scrollIntoView({block:'nearest',inline:'nearest'});e.focus();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return{same:document.querySelector(${q(tab)})===e,focused:document.activeElement===e,connected:e.isConnected}})()`);assert.deepEqual(ready,{same:true,focused:true,connected:true});await client.press("F10","F10",121,8)}else await trusted(client,tab,"right");await client.wait(`Boolean(document.querySelector('.menu[data-tab-menu="${c.ids.owner}"]'))`,"the actual owned bulk-close tab menu")};
 const palette=async(id,label,state)=>{await evaluate("app.workspace.setActiveLeaf(__historyMenuFixture.closeCase.leaves.owner,{focus:false})");await press("p","KeyP",80,2);await wait("document.querySelector('#desktop-picker').open","the actual command palette");await command("Input.insertText",{text:label});const row=`[data-command-id=${q(id)}]`;await wait(`Boolean(document.querySelector(${q(row)}))`,"the registered bulk-close command");await capture(state);await trusted(main,row);};
 const run=async({mode,keyboard=false,state,commandId=null,commandLabel=null,resultState=null})=>{
  const c=await evaluate(invoke(createCloseCase));await type("pinned","\nKept draft");await type("peer","\nKept draft");await type("right","\nTarget draft");
  await evaluate("app.workspace.setActiveLeaf(__historyMenuFixture.closeCase.leaves.peer,{focus:false});app.workspace.whenIdle()");const before=await evaluate(invoke(snapshotCloseCase));assert.equal(before.hidden,true);
  const targets=mode==="after"?["right","last"]:mode==="all"?["left","owner","right","last"]:mode==="window-others"?["left","right","last","peer"]:["left","right","last"];
  if(mode==="window-others"){
   const data=await evaluate("(async()=>{const p=__historyMenuFixture,l=p.w.getLeaf('window');p.owned.push(l);await l.setViewState({type:'markdown',state:{file:'Tab close foreign.md',mode:'source',source:true},active:false});p.closeForeign={leaf:l,view:l.view,editor:l.view.editor,session:l.session,history:l.history,index:l.historyIndex};return{id:l.id,name:l.getRoot().surface.name,windowId:l.getRoot().id}})()");foreign=await connect(data.name);
   detail.foreignInitial=await evaluate("(()=>{const f=__historyMenuFixture.closeForeign;return{viewLoaded:f.view.isLoaded,cmRootOwn:f.editor.cm.root===f.view.containerEl.ownerDocument,containerPopup:f.view.containerEl.ownerDocument!==document}})()");assert.deepEqual(detail.foreignInitial,{viewLoaded:true,cmRootOwn:true,containerPopup:true});
   if(!initial.readOnly){await foreign.evaluate(`document.querySelector('[data-leaf-id="${data.id}"] .cm-content').focus()`);await foreign.press("End","End",35,2);await foreign.press("Enter","Enter",13);await foreign.command("Input.insertText",{text:"Kept draft"});await wait("__historyMenuFixture.closeForeign.leaf.session.dirty","a real unrelated foreign-window draft");assert.equal(await evaluate("__historyMenuFixture.closeForeign.editor.getValue()"),TAB_CLOSE_INPUTS["Tab close foreign.md"]+"\nKept draft")}
   await evaluate("(()=>{const f=__historyMenuFixture.closeForeign,e=f.editor,commands=app.plugins.modules['@codemirror/commands'];Object.assign(f,{doc:e.cm.state.doc,saved:f.session.document,cursor:JSON.stringify(e.getCursor()),historyJSON:JSON.stringify(f.history),undo:commands.undoDepth(e.cm.state),redo:commands.redoDepth(e.cm.state),document:f.view.containerEl.ownerDocument})})()");
  }
  if(commandId)await palette(commandId,commandLabel,state);
  else{await openMenu(c,main,keyboard);const menu=await evaluate(`({active:app.workspace.activeLeaf.id,rows:[...document.querySelectorAll('.menu[data-tab-menu="${c.ids.owner}"] [data-tab-close]')].map(e=>({mode:e.dataset.tabClose,title:e.dataset.menuTitle,painted:!!e.querySelector('svg path,svg line')}))})`);assert.equal(menu.active,c.ids.peer);assert.deepEqual(menu.rows.map(r=>r.mode),["others","after","all"]);assert.ok(menu.rows.every(r=>r.painted));await capture(state);const row=`.menu[data-tab-menu="${c.ids.owner}"] [data-tab-close="${mode}"]`;if(keyboard)await choose(main,row);else await trusted(main,row);}
  await evaluate("app.workspace.whenIdle()");await wait(`${q(targets.map(role=>c.ids[role]))}.every(id=>!app.workspace.getLeafById(id))`,"only the offered unpinned tabs close");const observed=await evaluate(invoke(inspectCloseCase));
  for(const role of Object.keys(c.ids)){const result=observed[role];if(targets.includes(role)){assert.equal(result.live,false,role);const suffix=initial.readOnly?"":role==="right"?"\nTarget draft":role==="peer"?"\nKept draft":"";assert.equal(result.text,TAB_CLOSE_INPUTS[`Tab close ${role}.md`]+suffix,role)}else{assert.equal(result.exact,true,role);assert.equal(result.cmRootOwn,true,role);assert.equal(result.text,TAB_CLOSE_INPUTS[`Tab close ${role}.md`],role)}}
  detail.cases.push({mode,commandId,before,targets,observed});if(resultState)await capture(resultState);
  if(foreign){const state=await evaluate("(()=>{const p=__historyMenuFixture,f=p.closeForeign,l=f.leaf,e=f.editor,commands=app.plugins.modules['@codemirror/commands'];return{live:p.w.getLeafById(l.id)===l,exact:l.view===f.view&&l.view.editor===e&&l.session===f.session&&l.session.document===f.saved&&e.cm.state.doc===f.doc&&JSON.stringify(e.getCursor())===f.cursor&&l.history===f.history&&JSON.stringify(l.history)===f.historyJSON&&l.historyIndex===f.index&&commands.undoDepth(e.cm.state)===f.undo&&commands.redoDepth(e.cm.state)===f.redo&&l.view.containerEl.ownerDocument===f.document,cmRootOwn:e.cm.root===f.document,dirty:l.session.dirty,text:e.getValue()}})()");assert.equal(state.live,true);assert.equal(state.exact,true);assert.equal(state.cmRootOwn,true);assert.equal(state.dirty,!initial.readOnly);assert.equal(state.text,TAB_CLOSE_INPUTS["Tab close foreign.md"]+(initial.readOnly?"":"\nKept draft"));await capture("tab-close-foreign-window",{command:foreign.command});detail.foreign=state;
   if(!initial.readOnly){await foreign.evaluate("document.querySelector('.cm-content').focus()");await foreign.press("z","KeyZ",90,2);await wait("!__historyMenuFixture.closeForeign.leaf.session.dirty","foreign-window Undo restores the unrelated fixture")}
   assert.deepEqual(foreign.errors,[]);foreign.disconnect();foreign=null;await evaluate("(async()=>{const p=__historyMenuFixture;await p.w.closeLeaf(p.closeForeign.leaf);await p.w.whenIdle();return true})()");
  }
  for(const role of["pinned","peer"])if(!targets.includes(role))await undo(role);await evaluate(invoke(cleanupCloseCase));detail.restorationWrites.push(...await evaluate(invoke(restoreCloseBytes)));
  pass(commandId?`The actual ${commandId} palette command closes its original unpinned ${mode==='window-others'?'active-window':'tab-group'} targets; pinned and out-of-scope live editors remain owned.`:`The actual ${mode} tab menu closes only its offered unpinned targets, saves the intended dirty notes and preserves hidden-owner/pinned/peer editors, drafts, caret and history.`);
 };
 try{
  await evaluate(invoke(beginHistoryMenu));await evaluate(invoke(beginWindowRealmAudit));initial=detail.initial=await evaluate(invoke(prepareTabClosing,TAB_CLOSE_INPUTS));await evaluate("for(const dock of[app.workspace.leftSplit,app.workspace.rightSplit])dock.collapse()");await command("Emulation.setDeviceMetricsOverride",{width:1400,height:900,deviceScaleFactor:1,mobile:false});
  await run({mode:"after",keyboard:true,state:"tab-close-after-menu-dark",resultState:"tab-close-after-result"});
  await run({mode:"others",state:"tab-close-others-menu-dark"});
  await run({mode:"all",keyboard:true,state:"tab-close-all-menu-dark",resultState:"tab-close-pinned-result"});
  await run({mode:"others",commandId:"workspace:close-others-tab-group",commandLabel:"Close others in tab group",state:"tab-close-command-group-others"});
  await run({mode:"all",commandId:"workspace:close-tab-group",commandLabel:"Close this tab group",state:"tab-close-command-group"});
  await run({mode:"window-others",commandId:"workspace:close-others",commandLabel:"Close all other tabs",state:"tab-close-command-window"});
  const c=await evaluate(invoke(createCloseCase,true));popup=await connect(c.name);await type("pinned","\nKept draft");await type("right","\nTarget draft");await evaluate("app.workspace.setActiveLeaf(__historyMenuFixture.closeCase.leaves.peer,{focus:false})");await evaluate(invoke(snapshotCloseCase));await openMenu(c,popup);await capture("tab-close-popup-menu",{command:popup.command});await trusted(popup,`.menu[data-tab-menu="${c.ids.owner}"] [data-tab-close="all"]`);await evaluate("app.workspace.whenIdle()");await wait(`${q(["left","owner","right","last"].map(role=>c.ids[role]))}.every(id=>!app.workspace.getLeafById(id))`,"the real popup keeps only its pinned tab");
  const popped=detail.popup=await evaluate(invoke(inspectCloseCase));assert.equal(popped.pinned.exact,true);assert.equal(popped.pinned.cmRootOwn,true);for(const role of["left","owner","right","last"])assert.equal(popped[role].live,false);await capture("tab-close-popup-pinned",{command:popup.command});await undo("pinned");
  const tab=`[data-tab-id=${q(c.ids.pinned)}]`;await trusted(popup,tab,"right");await popup.click('.menu [data-menu-title="Unpin"]');await trusted(popup,tab,"right");assert.equal(await popup.evaluate("document.querySelectorAll('.menu [data-tab-close]').length"),0);await popup.click('.menu [data-menu-title="Close"]',{closesTarget:true});await wait(`!app.workspace.windows.some(win=>win.id===${q(c.windowId)})`,"the emptied actual popup is acknowledged closed");assert.deepEqual(popup.errors,[]);popup.disconnect();popup=null;await evaluate(invoke(cleanupCloseCase));detail.restorationWrites.push(...await evaluate(invoke(restoreCloseBytes)));pass("Actual popup Close all retains its pinned live draft; after trusted Undo/Unpin, a sole unpinned tab omits redundant bulk rows and its ordinary Close retires the native window through acknowledgement.");
  const show=await evaluate(invoke(createCloseCase));await evaluate("app.workspace.setActiveLeaf(__historyMenuFixture.closeCase.leaves.owner,{focus:false});app.workspace.setActiveLeaf(__historyMenuFixture.closeCase.leaves.peer,{focus:false});__historyMenuFixture.appearance.mode='moonstone';__historyMenuFixture.appearance.applyMode()");await openMenu(show,main);await capture("tab-close-light");await press("Escape","Escape",27);await command("Emulation.setDeviceMetricsOverride",{width:420,height:1000,deviceScaleFactor:1,mobile:false});await openMenu(show,main,true);const bounds=detail.narrow=await evaluate("(()=>{const r=document.querySelector('.menu').getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight}})()");assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.right<=bounds.width&&bounds.bottom<=bounds.height);await capture("tab-close-narrow");await press("Escape","Escape",27);await evaluate(invoke(cleanupCloseCase));pass("Real light and 420px tab menus retain readable contained bulk-close rows alongside their existing pane actions without native show/focus.");detail.status="passed";
 }catch(error){failure=error;detail.status="failed";detail.error=error.stack??String(error);try{await capture("tab-close-failure")}catch(error_){detail.captureError=String(error_)}}
 finally{
  popup?.disconnect();foreign?.disconnect();
  try{await press("Escape","Escape",27);if(initial)await command("Emulation.setDeviceMetricsOverride",{...initial.viewport,deviceScaleFactor:1,mobile:false});await evaluate(invoke(undoKnownCloseDrafts));await evaluate(invoke(cleanupCloseCase));if(initial)detail.restorationWrites.push(...await evaluate(invoke(restoreCloseBytes)));await evaluate("(()=>{const p=globalThis.__historyMenuFixture;if(!p?.closeCurrent)return;if(!p.closeCurrent()||p.original.some(old=>p.w.getLeafById(old.leaf.id)!==old.leaf||old.leaf.view!==old.view))throw Error('Refuse restoring replaced original close-fixture pins');for(const old of p.original)old.leaf.setPinned(old.pinned)})()");detail.cleanup=await evaluate(invoke(finishHistoryMenu));for(const[key,value]of Object.entries(detail.cleanup))assert.equal(value,true,"Bulk-close fixture cleanup "+key);
  }catch(error){detail.cleanupError=error.stack??String(error);detail.status="failed";failure??=error;}
  try{detail.realmAudit=await evaluate(invoke(finishWindowRealmAudit));if(!failure){assert.equal(detail.realmAudit.restored,true);assert.equal(detail.realmAudit.records.length,2);for(const realm of detail.realmAudit.records){assert.deepEqual(realm.errors,[]);assert.equal(realm.pageHidden,true)}}}catch(error){detail.realmAuditError=error.stack??String(error);detail.status="failed";failure??=error;}
 }
 if(failure)throw failure;return detail;
}
