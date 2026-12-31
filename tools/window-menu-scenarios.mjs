import assert from "node:assert/strict";
import {beginHistoryMenu,finishHistoryMenu} from "./history-menu-scenarios.mjs";
export const WINDOW_MENU_PATH="Window actions.md";
export const WINDOW_MENU_SOURCE="# Window actions\n\nSynthetic local window-menu fixture.\n";
const q=JSON.stringify,invoke=(fn,...args)=>`(${fn.toString()})(${args.map(q).join(",")})`;

export function beginWindowRealmAudit(){
  if(globalThis.__windowMenuRealmAudit)throw Error("Another window realm audit is active");
  const original=window.open,records=[];
  const wrapper=function(...args){
    const popup=Reflect.apply(original,this,args),name=String(args[1]);
    if(popup&&!popup.closed&&name.startsWith("slopsidian-popout-")){
      const record={name,errors:[],pageHidden:false};records.push(record);
      popup.addEventListener("error",event=>record.errors.push({type:"error",message:event.message??"Resource error",filename:event.filename??null}));
      popup.addEventListener("unhandledrejection",event=>record.errors.push({type:"unhandledrejection",message:String(event.reason?.stack??event.reason)}));
      popup.addEventListener("pagehide",()=>{record.pageHidden=true},{once:true});
    }
    return popup;
  };
  globalThis.__windowMenuRealmAudit={original,wrapper,records};window.open=wrapper;return true;
}
export function finishWindowRealmAudit(){
  const audit=globalThis.__windowMenuRealmAudit;if(!audit)return{absent:true};
  if(window.open!==audit.wrapper)throw Error("The audited window opener was replaced");
  window.open=audit.original;delete globalThis.__windowMenuRealmAudit;return{restored:true,records:audit.records};
}

async function prepareWindowMenus(path){
  const p=__historyMenuFixture,target=app.vault.getFileByPath(path);if(!target||p.original.some(old=>old.file===target))throw Error("The dedicated window note must be fresh and unopened by original panes");
  if(!p.files.includes(target)){p.files.push(target);p.contents.push(await app.vault.read(target));}
  if(app.markdownAutosave.enabled)throw Error("Seed this disposable window fixture with autosave paused");
  p.windowTarget=target;p.windowOriginal=await app.vault.read(target);
  await p.leaf.setViewState({type:"markdown",state:{file:path,mode:"source",source:true},active:false});await p.peer.openFile(p.files.find(file=>file!==target));await p.w.whenIdle();p.w.setActiveLeaf(p.peer,{focus:false});
  p.w.leftSplit.expand();
  p.w.setActiveLeaf(p.peer,{focus:false});
  return{source:p.leaf.id,peer:p.peer.id,path,readOnly:app.vault.readOnly,viewport:p.viewport};
}
function captureWindowSource(){
  const p=__historyMenuFixture,leaf=p.leaf,view=leaf.view,commands=app.plugins.modules["@codemirror/commands"];
  p.windowSource={leaf,view,editor:view.editor,cm:view.editor.cm,doc:view.editor.cm.state.doc,session:view.session,saved:view.session.document,
    text:view.editor.getValue(),cursor:JSON.stringify(view.editor.getCursor()),history:leaf.history,entries:[...leaf.history],historyJSON:JSON.stringify(leaf.history),index:leaf.historyIndex,pinned:leaf.pinned,group:p.w.getGroup(leaf),
    undo:commands.undoDepth(view.editor.cm.state),redo:commands.redoDepth(view.editor.cm.state)};
  return{dirty:view.session.dirty,undo:p.windowSource.undo,redo:p.windowSource.redo};
}
function inspectWindowSource(copyId=null){
  const p=__historyMenuFixture,s=p.windowSource,leaf=s.leaf,view=leaf.view,commands=app.plugins.modules["@codemirror/commands"],copy=copyId?p.w.getLeafById(copyId):null;
  return{exact:leaf===p.leaf&&view===s.view&&view.editor===s.editor&&view.editor.cm===s.cm&&view.editor.cm.state.doc===s.doc&&view.session===s.session&&view.session.document===s.saved
    &&view.editor.getValue()===s.text&&JSON.stringify(view.editor.getCursor())===s.cursor&&leaf.history===s.history&&leaf.historyIndex===s.index&&JSON.stringify(leaf.history)===s.historyJSON&&leaf.history.every((e,i)=>e===s.entries[i])
    &&leaf.pinned===s.pinned&&p.w.getGroup(leaf)===s.group&&commands.undoDepth(view.editor.cm.state)===s.undo&&commands.redoDepth(view.editor.cm.state)===s.redo,
    dirty:view.session.dirty,active:p.w.activeLeaf.id,source:leaf.id,inMain:view.containerEl.ownerDocument===document,cmRootOwn:view.editor.cm.root===view.containerEl.ownerDocument,
    windowName:leaf.getRoot().surface?.name??null,windowId:leaf.getRoot().id,leaves:p.w.leaves().map(l=>l.id),
    copy:copy?{id:copy.id,file:copy.view.file?.path,sameSession:copy.view.session===s.session,differentEditor:copy.view.editor!==s.editor,text:copy.view.editor?.getValue(),dirty:copy.view.session?.dirty,
      windowName:copy.getRoot().surface?.name,foreign:copy.view.containerEl.ownerDocument!==document&&copy.view.containerEl.ownerDocument!==view.containerEl.ownerDocument,pinned:copy.pinned,group:p.w.getGroup(copy)}:null};
}
async function hideWindowSource(){
  const p=__historyMenuFixture;p.windowCover=p.w.createTab(p.leaf.parent);p.owned.push(p.windowCover);await p.windowCover.openFile(p.files[0]);p.w.setActiveLeaf(p.peer,{focus:false});
  if(p.leaf.isVisible())throw Error("The moved tab must first be genuinely hidden");return p.windowCover.id;
}

/** Actual named windows and trusted renderer input; every fixture owner and byte remains owned and restorable. */
export async function checkWindowMenus({host,report,evaluate,command,press,wait,capture,connectWindow}){
  const detail=report.windowMenus={status:"running",host,checks:[],observations:{},limits:["Synthetic local native/OPFS/cached-read-only fixtures and background CDP input; no physical OS/foreground/window gesture or fresh upstream runtime claim.","Dirty-draft/Undo behavior is exercised on writable native/OPFS hosts; cached read-only notes remain noneditable."]};
  const main={evaluate,command,press,wait},pass=message=>{detail.checks.push(message);report.checks.push(message);console.log("PASS "+message)};
  const inspect=id=>evaluate(invoke(inspectWindowSource,id??null));
  const trusted=async(client,selector,button="left")=>{
    const point=await client.evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e||e.disabled||!e.checkVisibility())throw Error('Missing enabled window-menu control');e.scrollIntoView({block:'nearest'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const b=e.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;return{x,y,reachable:b.width>0&&b.height>0&&e.contains(document.elementFromPoint(x,y))}})()`);assert.equal(point.reachable,true,selector);
    for(const type of["mouseMoved","mousePressed","mouseReleased"])await client.command("Input.dispatchMouseEvent",{type,x:point.x,y:point.y,...type==="mouseMoved"?{}:{button,clickCount:1}});
  };
  const choose=async(client,selector)=>{await client.press("Home","Home",36);for(let n=0;n<40;n++){if(await client.evaluate(`Boolean(document.querySelector(${q(selector)})?.classList.contains('selected'))`)){await client.press("Enter","Enter",13);return;}await client.press("ArrowDown","ArrowDown",40)}throw Error("The actual keyboard menu could not select its window action")};
  const created=async action=>{const before=await evaluate("app.workspace.leaves().map(l=>l.id)");await action();await wait(`app.workspace.leaves().some(l=>!${q(before)}.includes(l.id))`,"a real file window leaf");
    const result=await evaluate(`(()=>{const p=__historyMenuFixture,found=p.w.leaves().filter(l=>!${q(before)}.includes(l.id));if(found.length!==1)throw Error('Ambiguous new window leaf');p.owned.push(found[0]);return{id:found[0].id,name:found[0].getRoot().surface?.name}})()`);
    await evaluate("app.workspace.whenIdle()");return result;};
  const connect=async name=>{assert.match(name,/^slopsidian-popout-/);const remote=await connectWindow(name);assert.equal(await remote.evaluate("window.name"),name);return remote;};
  const close=async id=>evaluate(`(async()=>{const p=__historyMenuFixture,l=p.w.getLeafById(${q(id)});if(!l||!p.owned.includes(l)||l.session?.dirty)throw Error('Refuse closing a replaced or dirty window fixture');await p.w.closeLeaf(l);await p.w.whenIdle();p.w.setActiveLeaf(p.peer,{focus:false});return true})()`);
  let initial,failure,sourceWindow,copyWindow,secondWindow;
  try{
    await evaluate(invoke(beginHistoryMenu));await evaluate(invoke(beginWindowRealmAudit));initial=detail.initial=await evaluate(invoke(prepareWindowMenus,WINDOW_MENU_PATH));await evaluate(invoke(captureWindowSource));
    const row=`#file-explorer-view [data-note-path=${q(initial.path)}]`,fileAction='.menu [data-file-navigate="window"]',tab=`[data-tab-id=${q(initial.source)}]`,tabMenu=`.menu[data-tab-menu=${q(initial.source)}]`,move=tabMenu+' [data-tab-window="move"]';
    await wait(`Boolean(document.querySelector(${q(row)}))`,"the dedicated real Files row");await trusted(main,row,"right");await wait(`Boolean(document.querySelector(${q(fileAction)}))`,"the actual selected-file window action");
    detail.observations.fileMenu=await evaluate(`(()=>{const e=document.querySelector(${q(fileAction)});return{title:e.dataset.menuTitle,disabled:e.disabled,painted:!!e.querySelector('svg path,svg rect,svg polyline'),count:document.querySelectorAll(${q(fileAction)}).length,active:app.workspace.activeLeaf.id}})()`);
    assert.equal(detail.observations.fileMenu.count,1);assert.equal(detail.observations.fileMenu.disabled,false);assert.equal(detail.observations.fileMenu.painted,true);assert.equal(detail.observations.fileMenu.active,initial.peer);assert.equal((await inspect()).exact,true);await capture("window-menu-files-dark");
    pass("Actual Files context menus offer one painted Open in new window action for the selected saved note, including cached read-only notes, without changing the active peer or source history.");
    const opened=await created(()=>trusted(main,fileAction));const first=await connect(opened.name);
    try{await first.wait(`Boolean(document.querySelector('[data-leaf-id="${opened.id}"] .cm-content'))`,"the file is rendered in its own real window");await capture("window-menu-file-popup",{command:first.command});assert.deepEqual(first.errors,[]);}finally{first.disconnect()}
    assert.equal((await inspect()).exact,true);await close(opened.id);
    pass("Trusted selected-file activation opens the requested note in a genuine independent named application window and closes its clean owned destination without source edits or history changes.");
    if(!initial.readOnly){await evaluate("app.workspace.setActiveLeaf(__historyMenuFixture.leaf,{focus:false});__historyMenuFixture.leaf.view.editor.focus()");await press("End","End",35,2);await command("Input.insertText",{text:"\nWindow draft"});await wait("__historyMenuFixture.leaf.session.dirty","a real unsaved window-fixture draft");}
    detail.observations.beforeMove=await evaluate(invoke(captureWindowSource));assert.equal(detail.observations.beforeMove.dirty,!initial.readOnly);const cover=await evaluate(invoke(hideWindowSource));
    await evaluate(`document.querySelector(${q(tab)}).focus()`);await press("F10","F10",121,8);await wait(`Boolean(document.querySelector(${q(move)}))`,"the hidden tab keyboard window action");
    const hidden=detail.observations.hiddenMenu=await evaluate(`(()=>{const m=document.querySelector(${q(tabMenu)});return{visible:__historyMenuFixture.leaf.isVisible(),active:app.workspace.activeLeaf.id,titles:[...m.querySelectorAll('[data-menu-title]')].map(e=>e.dataset.menuTitle)}})()`);
    assert.equal(hidden.visible,false);assert.equal(hidden.active,initial.peer);assert.ok(hidden.titles.includes("Move to new window"));assert.ok(!hidden.titles.some(t=>["Find...","Rename...","Delete file","Open in new window"].includes(t)));await capture("window-menu-hidden-tab-dark");
    await choose(main,move);await evaluate("app.workspace.whenIdle()");await wait("__historyMenuFixture.leaf.view.containerEl.ownerDocument!==document","the same hidden tab moves to its real popup");
    detail.observations.moved=await inspect();assert.equal(detail.observations.moved.exact,true);assert.equal(detail.observations.moved.cmRootOwn,true);assert.equal(detail.observations.moved.dirty,!initial.readOnly);
    sourceWindow=await connect(detail.observations.moved.windowName);await capture("window-menu-moved-popup",{command:sourceWindow.command});
    pass("Shift+F10 and actual menu keyboard navigation move an inactive hidden pinned tab into a real window while preserving the exact leaf/view/editor/CM Text/session/caret/Undo/Redo/history and unsaved draft; hidden pane hooks stay absent.");
    const pane=`[data-leaf-id=${q(initial.source)}] [data-workspace-action="pane-options"]`;await trusted(sourceWindow,pane);await sourceWindow.wait(`Boolean(document.querySelector(${q(fileAction)}))`,"the popup pane contributes its actual file window action");await capture("window-menu-popup-pane",{command:sourceWindow.command});
    const copied=await created(()=>trusted(sourceWindow,fileAction));copyWindow=await connect(copied.name);const shared=detail.observations.copy=await inspect(copied.id);
    assert.equal(shared.exact,true);assert.equal(shared.copy.sameSession,true);assert.equal(shared.copy.differentEditor,true);assert.equal(shared.copy.foreign,true);assert.equal(shared.copy.dirty,!initial.readOnly);assert.equal(shared.copy.text,await evaluate("__historyMenuFixture.windowSource.text"));assert.equal(shared.copy.pinned,false);assert.equal(shared.copy.group,null);await capture("window-menu-shared-file-popup",{command:copyWindow.command});
    pass("A real popout pane file menu opens another real window for the same file, sharing its existing unsaved session without saving or recreating the offered source editor.");
    const oldName=detail.observations.moved.windowName;await trusted(sourceWindow,tab,"right");await sourceWindow.wait(`Boolean(document.querySelector(${q(move)}))`,"the existing popup tab window action");await capture("window-menu-popup-tab",{command:sourceWindow.command});
    await sourceWindow.click(move,{closesTarget:true});await evaluate("app.workspace.whenIdle()");await wait(`__historyMenuFixture.leaf.getRoot().surface?.name!==${q(oldName)}`,"the same live pane transfers from one window to another");
    await wait(`!app.workspace.windows.some(win=>win.id===${q(detail.observations.moved.windowId)}||win.surface?.name===${q(oldName)})`,"the emptied source window is acknowledged closed and absent from the workspace");
    detail.observations.movedAgain=await inspect();assert.equal(detail.observations.movedAgain.exact,true);assert.equal(detail.observations.movedAgain.cmRootOwn,true);assert.equal(detail.observations.movedAgain.dirty,!initial.readOnly);assert.deepEqual(sourceWindow.errors,[]);sourceWindow.disconnect();sourceWindow=null;
    secondWindow=await connect(detail.observations.movedAgain.windowName);await capture("window-menu-second-popup",{command:secondWindow.command});
    pass("The existing popup tab menu can move that same live pinned editor to a second window; the old window retires while document-root bindings, history, draft and selection remain exact.");
    if(!initial.readOnly){await secondWindow.evaluate(`document.querySelector('[data-leaf-id="${initial.source}"] .cm-content').focus()`);await secondWindow.press("z","KeyZ",90,2);await wait("!__historyMenuFixture.leaf.session.dirty&&__historyMenuFixture.leaf.view.editor.getValue()===__historyMenuFixture.windowOriginal","trusted Undo restores the original unsaved fixture bytes after both window moves");}
    assert.equal(await evaluate("app.vault.read(__historyMenuFixture.windowTarget).then(text=>text===__historyMenuFixture.windowOriginal)"),true);await capture("window-menu-restored-popup",{command:secondWindow.command});
    assert.deepEqual(copyWindow.errors,[]);copyWindow.disconnect();copyWindow=null;await close(copied.id);
    pass(initial.readOnly?"Cached read-only notes remain unchanged and non-dirty through both window moves and the shared-session file window.":"Trusted Undo in the twice-moved real popup restores the original fixture draft without a save; the original persisted note remains exact throughout.");
    await evaluate("__historyMenuFixture.appearance.mode='moonstone';__historyMenuFixture.appearance.applyMode()");const coverTab=`[data-tab-id=${q(cover)}]`;await trusted(main,coverTab,"right");await wait("Boolean(document.querySelector('.menu [data-tab-window=move]'))","the light main tab window action");await capture("window-menu-tab-light");await press("Escape","Escape",27);
    await evaluate("for(const dock of[app.workspace.leftSplit,app.workspace.rightSplit])dock.collapse()");await command("Emulation.setDeviceMetricsOverride",{width:420,height:900,deviceScaleFactor:1,mobile:false});await trusted(main,coverTab,"right");await wait("Boolean(document.querySelector('.menu [data-tab-window=move]'))","the 420px tab window menu");
    const bounds=detail.observations.narrow=await evaluate("(()=>{const r=document.querySelector('.menu').getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight}})()");assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.right<=bounds.width&&bounds.bottom<=bounds.height);await capture("window-menu-tab-narrow");await press("Escape","Escape",27);
    pass("Actual light and 420px main-tab menus retain the new window actions inside their viewport; no native window is shown or focused.");detail.status="passed";
  }catch(error){failure=error;detail.status="failed";detail.error=error.stack??String(error);try{await capture("window-menu-failure")}catch(error_){detail.captureError=String(error_)}}
  finally{
    for(const remote of[sourceWindow,copyWindow,secondWindow])remote?.disconnect();
    try{await press("Escape","Escape",27);if(initial)await command("Emulation.setDeviceMetricsOverride",{...initial.viewport,deviceScaleFactor:1,mobile:false});
      if(failure&&!initial?.readOnly)await evaluate("(()=>{const p=globalThis.__historyMenuFixture;if(!p?.leaf.session?.dirty)return;const view=p.leaf.view;if(view.file!==p.windowTarget||view.editor.getValue()!==p.windowOriginal+'\\nWindow draft')throw Error('Refuse cleanup of an unexpected draft owner');if(!app.plugins.modules['@codemirror/commands'].undo(view.editor.cm)||view.editor.getValue()!==p.windowOriginal||view.session.dirty)throw Error('The owned fixture draft could not be undone safely')})()");
      detail.cleanup=await evaluate(invoke(finishHistoryMenu));for(const[key,value]of Object.entries(detail.cleanup))assert.equal(value,true,"Window menu cleanup "+key);
    }catch(error){detail.cleanupError=error.stack??String(error);detail.status="failed";failure??=error;}
    try{detail.realmAudit=await evaluate(invoke(finishWindowRealmAudit));if(!failure){assert.equal(detail.realmAudit.restored,true);assert.equal(detail.realmAudit.records.length,4);for(const realm of detail.realmAudit.records)assert.deepEqual(realm.errors,[],realm.name)}}catch(error){detail.realmAuditError=error.stack??String(error);detail.status="failed";failure??=error;}
  }
  if(failure)throw failure;return detail;
}
