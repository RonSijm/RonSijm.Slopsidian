import assert from "node:assert/strict";
import {beginHistoryMenu,finishHistoryMenu} from "./history-menu-scenarios.mjs";
import {beginWindowRealmAudit,finishWindowRealmAudit} from "./window-menu-scenarios.mjs";

export const ENTRY_COPY_INPUTS={
  "Copy source.md":"\ufeff# Copy source\r\n\r\nStored source bytes.\r\n",
  "Copy source 1.md":"# Pre-existing collision\n",
  "Copy peer.md":"# Independent peer\n",
  "Copy foreign.md":"# Independent popup\n",
  "Copy data.bin":Buffer.from([0,255,128,13,10,239,187,191]),
  "Copy folder/a.md":"\ufeff# Folder note\r\n",
  "Copy folder/Nested/data.bin":Buffer.from([255,0,254,13,10]),
  "Copy folder 1/Keep.md":"# Pre-existing folder collision\n",
};
export const ENTRY_COPY_EMPTY="Copy folder/Empty";
const q=JSON.stringify,invoke=(fn,...args)=>`(${fn.toString()})(${args.map(q).join(",")})`;

async function prepareCopies(seeds){
  const p=__historyMenuFixture,w=p.w;
  if(app.markdownAutosave.enabled)throw Error("Pause autosave in the disposable copy fixture");
  p.copyReadOnly=app.vault.readOnly;p.copySeeds=seeds;p.copyMade=[];p.copyDrafts=[];
  p.copyCurrent=()=>app===p.app&&app.workspace===w&&app.vault===p.vault&&app.vault.rootPath===p.root&&app.vault.getRoot()===p.vaultRoot&&app.vault.adapter===p.adapter&&app.vault.readOnly===p.copyReadOnly;
  p.copyBytes=async path=>btoa(String.fromCharCode(...new Uint8Array(await app.vault.adapter.readBinary(path))));
  const tree=document.querySelector('#file-explorer-view .file-tree'),options=w.viewOptions;
  p.copySidebar={tree,sidebars:app.sidebars,options,folders:tree?[...tree.querySelectorAll('details[data-folder-path]')].map(e=>e.dataset.folderPath).sort():[],expected:JSON.parse(p.layout).views['file-explorer-sidebar']};
  for(const path of Object.keys(seeds).filter(path=>path.endsWith(".md"))){const file=app.vault.getFileByPath(path);if(!file)throw Error("Missing seeded note "+path);if(!p.files.includes(file)){p.files.push(file);p.contents.push(await app.vault.read(file));}}
  await p.leaf.setViewState({type:"markdown",state:{file:"Copy source.md",mode:"source",source:true},active:false});p.leaf.setPinned(false);
  await p.peer.setViewState({type:"markdown",state:{file:"Copy peer.md",mode:"source",source:true},active:false});p.peer.setPinned(true);
  p.copyExplorer=w.createLeafBySplit(p.peer,"vertical");p.owned.push(p.copyExplorer);await p.copyExplorer.setViewState({type:"file-explorer",state:{},active:false});
  w.leftSplit.collapse();w.rightSplit.collapse();w.setActiveLeaf(p.leaf,{focus:false});await w.whenIdle();
  return{source:p.leaf.id,peer:p.peer.id,explorer:p.copyExplorer.id,readOnly:p.copyReadOnly,viewport:p.viewport};
}

function freezeCopyOwners(){
  const p=__historyMenuFixture,commands=app.plugins.modules["@codemirror/commands"];
  p.copyFrozen=[p.leaf,p.peer,...(p.copyPopup?[p.copyPopup]:[])].map(leaf=>{const view=leaf.view,editor=view.editor;return{leaf,view,editor,session:leaf.session,saved:leaf.session.document,doc:editor.cm.state.doc,
    selection:editor.cm.state.selection,cursor:JSON.stringify(editor.getCursor()),undo:commands.undoDepth(editor.cm.state),redo:commands.redoDepth(editor.cm.state),
    parent:leaf.parent,tree:leaf.getRoot(),document:view.containerEl.ownerDocument,pinned:leaf.pinned,group:p.w.getGroup(leaf),history:leaf.history,index:leaf.historyIndex,entries:JSON.stringify(leaf.history),text:editor.getValue(),dirty:leaf.session.dirty};});
  return true;
}
function inspectCopyOwners(){
  const p=__historyMenuFixture,commands=app.plugins.modules["@codemirror/commands"];
  if(!p.copyCurrent())throw Error("The copy fixture's vault changed");
  return p.copyFrozen.map(f=>{const l=f.leaf,e=f.editor;return{id:l.id,path:l.view.file?.path,dirty:l.session?.dirty,text:e.getValue(),
    exact:p.w.getLeafById(l.id)===l&&l.view===f.view&&l.view.editor===e&&l.session===f.session&&l.session.document===f.saved&&e.cm.state.doc===f.doc&&e.cm.state.selection.eq(f.selection)
      &&JSON.stringify(e.getCursor())===f.cursor&&commands.undoDepth(e.cm.state)===f.undo&&commands.redoDepth(e.cm.state)===f.redo&&l.parent===f.parent&&l.getRoot()===f.tree
      &&l.view.containerEl.ownerDocument===f.document&&e.cm.root===f.document&&l.pinned===f.pinned&&p.w.getGroup(l)===f.group&&l.history===f.history&&l.historyIndex===f.index&&JSON.stringify(l.history)===f.entries&&e.getValue()===f.text&&l.session.dirty===f.dirty};});
}
async function registerCopy(path,source){
  const p=__historyMenuFixture;if(!p.copyCurrent()||p.copyReadOnly)throw Error("Refuse registering a copy in another or read-only vault");
  const entry=p.vault.getAbstractFileByPath(path);if(!entry||p.copyMade.some(record=>record.entry===entry)||Object.hasOwn(p.copySeeds,path))throw Error("A new owned copy is required");
  const folder=Array.isArray(entry.children),expected=folder?Object.fromEntries(Object.entries(p.copySeeds).filter(([path])=>path.startsWith(source+"/")).map(([path,bytes])=>[path.slice(source.length+1),bytes])):{"":p.copySeeds[source]};
  const folders=folder?["","Empty","Nested"]:[];
  const record={entry,source,folder,expected,folders};p.copyMade.push(record);
  for(const leaf of p.w.leaves())if(leaf.view.file===entry&&!p.owned.includes(leaf)&&!p.original.some(old=>old.leaf===leaf))p.owned.push(leaf);
  return{path,source,folder,owner:p.w.activeLeaf.id,view:p.w.activeLeaf.view.file?.path};
}
async function verifyCopies(){
  const p=__historyMenuFixture;if(!p.copyCurrent())throw Error("Refuse copy verification for another vault");
  for(const[path,bytes]of Object.entries(p.copySeeds))if(await p.copyBytes(path)!==bytes)throw Error("Stored source/collision bytes changed: "+path);
  const results=[];
  for(const r of p.copyMade){const path=r.entry.path;if(p.vault.getAbstractFileByPath(path)!==r.entry)throw Error("A created copy changed owners: "+path);
    for(const[relative,bytes]of Object.entries(r.expected)){const name=r.folder?path+"/"+relative:path;if(await p.copyBytes(name)!==bytes)throw Error("Raw copy differs: "+name);}
    if(r.folder){const descendants=p.vault.getAllLoadedFiles().filter(file=>file.path===path||file.path.startsWith(path+"/")),folders=descendants.filter(file=>Array.isArray(file.children)).map(file=>file.path===path?"":file.path.slice(path.length+1)).sort(),files=descendants.filter(file=>!Array.isArray(file.children)).map(file=>file.path.slice(path.length+1)).sort();
      if(JSON.stringify(folders)!==JSON.stringify([...r.folders].sort())||JSON.stringify(files)!==JSON.stringify(Object.keys(r.expected).sort()))throw Error("Copied tree inventory differs, including empty folders");}
    results.push({path,folder:r.folder,files:Object.keys(r.expected).length,rawBytesExact:true});
  }
  return{sourcesAndCollisionsExact:true,copies:results};
}
async function cleanupCopies(){
  const p=globalThis.__historyMenuFixture;if(!p?.copyCurrent)return{absent:true};
  if(!p.copyCurrent())throw Error("Refuse cleanup in a replaced copy vault");
  app.fileManager.cancelPrompts();
  for(const l of [...p.owned].reverse()){
    if(p.w.getLeafById(l.id)!==l)continue;
    if(l.session?.dirty)throw Error("Undo the known copy-fixture draft before cleanup");
    if(l.view.file&&!p.files.includes(l.view.file)&&!p.copyMade.some(r=>r.entry===l.view.file))throw Error("An owned copy pane contains an unexpected file");
    if(l.pinned)l.setPinned(false);await p.w.closeLeaf(l);
  }
  const deleted=[];
  for(const r of [...p.copyMade].reverse()){
    if(p.vault.getAbstractFileByPath(r.entry.path)!==r.entry)throw Error("Refuse deleting a replaced copied entry");
    const path=r.entry.path;await app.fileManager.deleteFile(r.entry);deleted.push(path);
  }
  return{deleted,knownDraftsClean:true};
}

async function settleCopySidebar(){
  const p=__historyMenuFixture,s=p.copySidebar,w=p.w;
  const current=()=>p.copyCurrent()&&app.sidebars===s.sidebars&&w.viewOptions===s.options&&document.querySelector('#file-explorer-view .file-tree')===s.tree&&(!s.tree||s.tree.isConnected);
  if(!current())throw Error('The original copy-fixture sidebar preference owner changed');
  let epoch=0,previous=-1,stable=0;const observer=new MutationObserver(()=>{epoch++}),events=[];
  const toggle=event=>{epoch++;events.push({path:event.target.dataset.folderPath??null,open:event.target.open,trusted:event.isTrusted})};
  if(s.tree){observer.observe(s.tree,{childList:true,subtree:true,attributes:true});s.tree.addEventListener('toggle',toggle,true)}
  try{
    await w.whenIdle();const started=performance.now();
    while(performance.now()-started<4000){await new Promise(r=>requestAnimationFrame(r));await new Promise(r=>setTimeout(r,0));if(!current())throw Error('Copy sidebar ownership changed while settling');
      const folders=s.tree?[...s.tree.querySelectorAll('details[data-folder-path]')].map(e=>e.dataset.folderPath).sort():[];
      stable=!app.core.busy&&!w.isChangingFiles&&!w.isChangingLayout&&JSON.stringify(folders)===JSON.stringify(s.folders)&&previous===epoch?stable+1:0;previous=epoch;if(stable>=3)break;
    }
    if(stable<3)throw Error('Original copy sidebar folders and native toggle tasks did not settle');
    const key='file-explorer-sidebar',present=s.options.has(key),value=s.options.get(key),canonical=value=>JSON.stringify(Object.entries(value??{}).sort(([a],[b])=>a.localeCompare(b)));
    let removedMaterializedDefault=false;
    if(s.expected===undefined&&present){const defaults={sortOrder:'alphabetical',autoReveal:false,showSearch:false,searchQuery:'',collapsedFolders:[]};if(canonical(value)!==canonical(defaults))throw Error('Refuse removing a changed sidebar preference');s.options.delete(key);removedMaterializedDefault=true;}
    else if(canonical(value)!==canonical(s.expected))throw Error('An existing sidebar preference changed');
    return{stableFrames:stable,removedMaterializedDefault,originalPresenceRestored:s.options.has(key)===(s.expected!==undefined),events};
  }finally{observer.disconnect();s.tree?.removeEventListener('toggle',toggle,true)}
}

/** Trusted renderer inputs in hidden hosts; all files are synthetic disposable fixtures. */
export async function checkEntryCopies({host,report,evaluate,command,press,wait,capture,connectWindow}){
  const detail=report.entryCopies={host,status:"running",checks:[],limits:["Synthetic hidden native, genuine OPFS and cached read-only fixtures. Static retained default Obsidian 1.15.1 reference; no current upstream runtime, OS input or deployment claim.","Copies use stored bytes. Only known synthetic drafts are typed and undone; no source or peer draft is saved. Browser limits and native limits remain those of their existing folder operations."]};
  const main={evaluate,command,press,wait},pass=message=>{detail.checks.push(message);report.checks.push(message);console.log("PASS "+message)};
  const pointer=async(client,selector,button="left",modifiers=0)=>{const pos=await client.evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e||!e.checkVisibility())throw Error('Missing copy workflow control '+${q(selector)});e.scrollIntoView({block:'nearest',inline:'nearest'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,reachable:r.width>0&&r.height>0&&e.contains(document.elementFromPoint(x,y))}})()`);assert.equal(pos.reachable,true,selector);for(const type of["mouseMoved","mousePressed","mouseReleased"])await client.command("Input.dispatchMouseEvent",{type,x:pos.x,y:pos.y,modifiers,...type==="mouseMoved"?{}:{button,clickCount:1}})};
  const choose=async(client,selector)=>{await client.press("Home","Home",36);for(let n=0;n<45;n++){if(await client.evaluate(`Boolean(document.querySelector(${q(selector)})?.classList.contains('selected'))`)){await client.press("Enter","Enter",13);return;}await client.press("ArrowDown","ArrowDown",40)}throw Error("Missing keyboard copy row")};
  let initial,popup,failure;
  const row=path=>`[data-leaf-id=${q(initial.explorer)}] [data-explorer-path=${q(path)}]`;
  const copyMenu=async(path,keyboard=false)=>{const selector=row(path);if(!await evaluate(`Boolean(document.querySelector(${q(selector)})?.checkVisibility())`)){await pointer(main,`[data-tab-id=${q(initial.explorer)}]`);await wait(`Boolean(document.querySelector(${q(selector)})?.checkVisibility())`,"the actual Files tab is visible before context input")};if(keyboard){await evaluate(`(async()=>{const e=document.querySelector(${q(selector)});if(!e)throw Error('Missing copy row');e.scrollIntoView({block:'nearest'});e.focus();await new Promise(r=>requestAnimationFrame(r))})()`);await press("F10","F10",121,8)}else await pointer(main,selector,"right");await wait("Boolean(document.querySelector('.menu [data-entry-copy=copy]'))","the actual Make a copy row");const info=await evaluate("(()=>{const e=document.querySelector('.menu [data-entry-copy=copy]');return{title:e.dataset.menuTitle,disabled:e.disabled,tag:e.tagName,ariaDisabled:e.getAttribute('aria-disabled'),cssDisabled:e.classList.contains('is-disabled'),painted:!!e.querySelector('svg path,svg line'),count:document.querySelectorAll('.menu [data-entry-copy=copy]').length}})()");assert.equal(info.count,1);assert.equal(info.tag,"BUTTON");assert.equal(typeof info.disabled,"boolean");assert.equal(info.painted,true);assert.match(info.title,/Make a copy|Duplicate/);return info;};
  const focus=async(role,client=main)=>{const id=await evaluate(`__historyMenuFixture.${role}.id`);await evaluate(`app.workspace.setActiveLeaf(__historyMenuFixture.${role},{focus:false})`);await client.evaluate(`document.querySelector('[data-leaf-id="${id}"] .cm-content').focus()`)};
  const draft=async(role,client=main)=>{if(initial.readOnly)return;await focus(role,client);await client.press("End","End",35,2);await client.press("Enter","Enter",13);await client.command("Input.insertText",{text:"Unwritten copy fixture draft"});await wait(`__historyMenuFixture.${role}.session.dirty`,"the real independent copy-fixture draft");await evaluate(`__historyMenuFixture.copyDrafts.push(__historyMenuFixture.${role})`)};
  const owners=async()=>{const proof=await evaluate(invoke(inspectCopyOwners));assert.ok(proof.every(owner=>owner.exact),JSON.stringify(proof));return proof};
  const waitRename=async(client,path)=>{await client.wait(`document.querySelector('.modal[data-file-dialog=rename] [data-file-field=path]')?.value===${q(path)}`,"the copied owner's automatic rename");const info=await client.evaluate("(()=>{const e=document.querySelector('.modal[data-file-dialog=rename] [data-file-field=path]');return{value:e.value,selection:e.value.slice(e.selectionStart,e.selectionEnd),focused:document.activeElement===e}})()");assert.equal(info.focused,true);return info;};
  const cancel=async(client=main)=>{await pointer(client,'.modal[data-file-dialog=rename] [data-file-action=cancel]');await client.wait("!document.querySelector('.modal[data-file-dialog=rename]')","rename cancelled without removing its created copy")};
  const rename=async(client,path)=>{await client.press("a","KeyA",65,2);await client.command("Input.insertText",{text:path});await pointer(client,'.modal[data-file-dialog=rename] [data-file-action=rename]');await client.wait("!document.querySelector('.modal[data-file-dialog=rename]')","the new copy's scoped rename completed");await evaluate("app.workspace.whenIdle()");};
  const palette=async(label)=>{await press("p","KeyP",80,2);await wait("document.querySelector('#desktop-picker').open","the actual current-file command palette");await command("Input.insertText",{text:label});await wait("Boolean(document.querySelector('[data-command-id=\"file-explorer:duplicate-file\"]'))","the registered current-file copy command");};
  try{
    await evaluate(invoke(beginHistoryMenu));await evaluate(invoke(beginWindowRealmAudit));
    initial=detail.initial=await evaluate(invoke(prepareCopies,Object.fromEntries(Object.entries(ENTRY_COPY_INPUTS).map(([path,value])=>[path,Buffer.from(value).toString("base64")]))));
    await command("Emulation.setDeviceMetricsOverride",{width:1400,height:900,deviceScaleFactor:1,mobile:false});
    await draft("leaf");await draft("peer");await evaluate("app.workspace.setActiveLeaf(__historyMenuFixture.leaf,{focus:false})");await evaluate(invoke(freezeCopyOwners));
    const fileMenu=detail.fileMenu=await copyMenu("Copy source.md");assert.equal(fileMenu.disabled,initial.readOnly);await capture("entry-copy-file-menu-dark");
    if(initial.readOnly){await pointer(main,'.menu [data-entry-copy=copy]');assert.equal(await evaluate("Boolean(document.querySelector('.modal[data-file-dialog=rename]'))"),false);await press("Escape","Escape",27);await owners();
      assert.equal((await copyMenu("Copy folder",true)).disabled,true);await capture("entry-copy-folder-readonly");await press("Escape","Escape",27);
      assert.equal(await evaluate("app.commands.status().find(c=>c.id==='file-explorer:duplicate-file').enabled"),false);pass("Cached read-only file and folder menus paint a disabled Make a copy row; the current-file command is unavailable and trusted activation creates nothing.");
    }else{
      await pointer(main,'.menu [data-entry-copy=copy]');const selection=await waitRename(main,"Copy source 2.md");assert.equal(selection.selection,"Copy source 2");
      detail.first=await evaluate(invoke(registerCopy,"Copy source 2.md","Copy source.md"));assert.notEqual(detail.first.owner,initial.source);await owners();await capture("entry-copy-file-rename-dark");
      await rename(main,"Copy renamed.md");await owners();detail.renamed=await evaluate(invoke(verifyCopies));await capture("entry-copy-file-renamed");
      pass("Pointer Make a copy allocates the next free name, copies stored BOM/CRLF bytes into a new tab beside the dirty source, and its real rename preserves independent dirty editors and their Undo/history owners.");
      assert.equal((await copyMenu("Copy folder",true)).disabled,false);await capture("entry-copy-folder-menu-keyboard");await choose(main,'.menu [data-entry-copy=copy]');const folder=await waitRename(main,"Copy folder 2");assert.equal(folder.selection,"Copy folder 2");await evaluate(invoke(registerCopy,"Copy folder 2","Copy folder"));await capture("entry-copy-folder-rename");await rename(main,"Copy renamed folder");await owners();detail.folder=await evaluate(invoke(verifyCopies));
      pass("Keyboard Make a copy preserves a folder's Markdown, binary descendant and empty directory, avoids an existing folder name and renames only the new tree.");
      await copyMenu("Copy data.bin");await pointer(main,'.menu [data-entry-copy=copy]',"left",2);await waitRename(main,"Copy data 1.bin");await evaluate(invoke(registerCopy,"Copy data 1.bin","Copy data.bin"));await capture("entry-copy-binary-rename");await cancel();await owners();
      pass("An unregistered binary file copies exact bytes and receives the new entry's rename dialog while retaining the current editor.");
      await evaluate("app.workspace.setActiveLeaf(__historyMenuFixture.leaf,{focus:false})");await palette("Make a copy of the current file");await capture("entry-copy-command-palette");await pointer(main,'[data-command-id="file-explorer:duplicate-file"]');await waitRename(main,"Copy source 2.md");detail.command=await evaluate(invoke(registerCopy,"Copy source 2.md","Copy source.md"));assert.notEqual(detail.command.owner,initial.source);await cancel();await owners();
      pass("The exact file-explorer:duplicate-file command runs through the actual palette and always opens a new tab, preserving its original source draft.");
      const clean=await evaluate("app.workspace.activeLeaf.id");await copyMenu("Copy source.md");await pointer(main,'.menu [data-entry-copy=copy]');await waitRename(main,"Copy source 3.md");detail.clean=await evaluate(invoke(registerCopy,"Copy source 3.md","Copy source.md"));assert.equal(detail.clean.owner,clean);await cancel();
      await copyMenu("Copy source.md");await pointer(main,'.menu [data-entry-copy=copy]',"left",2);await waitRename(main,"Copy source 4.md");detail.modified=await evaluate(invoke(registerCopy,"Copy source 4.md","Copy source.md"));assert.notEqual(detail.modified.owner,clean);assert.equal(await evaluate(`app.workspace.getLeafById(${q(clean)}).view.file.path`),"Copy source 3.md");await capture("entry-copy-modified-file");await cancel();await owners();
      pass("Ordinary contextual copying reuses its clean file destination; trusted Mod-click instead retains that owner and opens another tab.");
    }
    await evaluate("__historyMenuFixture.appearance.mode='moonstone';__historyMenuFixture.appearance.applyMode()");await copyMenu("Copy source.md");await capture("entry-copy-light");await press("Escape","Escape",27);
    await command("Emulation.setDeviceMetricsOverride",{width:420,height:1000,deviceScaleFactor:1,mobile:false});await copyMenu("Copy source.md",true);detail.narrow=await evaluate("(()=>{const r=document.querySelector('.menu').getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:innerWidth,height:innerHeight}})()");assert.ok(detail.narrow.x>=0&&detail.narrow.y>=0&&detail.narrow.right<=detail.narrow.width&&detail.narrow.bottom<=detail.narrow.height);await capture("entry-copy-narrow");await press("Escape","Escape",27);await command("Emulation.setDeviceMetricsOverride",{width:1400,height:900,deviceScaleFactor:1,mobile:false});
    const window=await evaluate("(async()=>{const p=__historyMenuFixture,l=p.w.getLeaf('window');p.copyPopup=l;p.owned.push(l);await l.setViewState({type:'markdown',state:{file:'Copy foreign.md',mode:'source',source:true},active:false});return{name:l.getRoot().surface.name,id:l.id}})()");popup=await connectWindow(window.name);assert.equal(await popup.evaluate("window.name"),window.name);
    await draft("copyPopup",popup);await evaluate(invoke(freezeCopyOwners));
    if(!initial.readOnly){await palette("Make a copy of the current file");await pointer(main,'[data-command-id="file-explorer:duplicate-file"]');await waitRename(popup,"Copy foreign 1.md");detail.popup=await evaluate(invoke(registerCopy,"Copy foreign 1.md","Copy foreign.md"));await capture("entry-copy-popup-rename",{command:popup.command});await cancel(popup);await owners();
      assert.equal(await evaluate("app.workspace.activeLeaf.getRoot()===__historyMenuFixture.copyPopup.getRoot()&&app.workspace.activeLeaf.view.editor.cm.root===__historyMenuFixture.copyPopup.view.containerEl.ownerDocument"),true);
      pass("The current-file copy of a real popup source stays in that window, binds its new editor to the popup document and presents rename there while retaining all dirty owners.");
    }else{await evaluate("app.workspace.setActiveLeaf(__historyMenuFixture.copyPopup,{focus:false})");assert.equal(await evaluate("app.commands.status().find(c=>c.id==='file-explorer:duplicate-file').enabled"),false);await capture("entry-copy-popup-readonly",{command:popup.command});}
    detail.owners=await owners();detail.bytes=await evaluate(invoke(verifyCopies));pass("Stored source/collision bytes, independent editor identities, live drafts, cursor selections, Undo/Redo, pins, groups and navigation histories remain exact; light and 420px menus remain contained.");
    detail.status="passed";
  }catch(error){failure=error;detail.status="failed";detail.error=error.stack??String(error);try{await capture("entry-copy-failure")}catch(error_){detail.captureError=String(error_)}}
  finally{
    try{
      await press("Escape","Escape",27);await evaluate("app.fileManager.cancelPrompts()");
      if(initial){await command("Emulation.setDeviceMetricsOverride",{...initial.viewport,deviceScaleFactor:1,mobile:false});
        const drafts=await evaluate("__historyMenuFixture.copyDrafts.map(l=>({id:l.id,popup:l===__historyMenuFixture.copyPopup}))");
        for(const d of drafts){const client=d.popup?popup:main;if(!client)throw Error("The owned draft renderer is unavailable");await evaluate(`app.workspace.setActiveLeaf(app.workspace.getLeafById(${q(d.id)}),{focus:false})`);await client.evaluate(`(async()=>{const e=document.querySelector('[data-leaf-id="${d.id}"] .cm-content');e.focus();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));if(document.activeElement!==e)throw Error('The exact known draft must own Undo input')})()`);await client.press("z","KeyZ",90,2);await wait(`!app.workspace.getLeafById(${q(d.id)}).session.dirty`,"trusted Undo restores the exact known source draft");}
        detail.beforeDeletion=await evaluate(invoke(verifyCopies));detail.deleted=await evaluate(invoke(cleanupCopies));detail.sidebarCleanup=await evaluate(invoke(settleCopySidebar));}
      detail.cleanup=await evaluate(invoke(finishHistoryMenu));for(const[key,value]of Object.entries(detail.cleanup))assert.equal(value,true,"Copy fixture cleanup "+key);
    }catch(error){detail.cleanupError=error.stack??String(error);detail.status="failed";failure??=error;try{detail.cleanupDifference=await evaluate("(()=>{const p=globalThis.__historyMenuFixture;return p?{expected:JSON.parse(p.layout),actual:p.w.getLayout()}:null})()")}catch(error_){detail.cleanupDifferenceError=String(error_)}}
    try{detail.realmAudit=await evaluate(invoke(finishWindowRealmAudit));if(!failure){assert.equal(detail.realmAudit.restored,true);assert.equal(detail.realmAudit.records.length,1);for(const record of detail.realmAudit.records){assert.deepEqual(record.errors,[]);assert.equal(record.pageHidden,true)}}}catch(error){detail.realmAuditError=String(error);detail.status="failed";failure??=error;}
    if(popup){assert.deepEqual(popup.errors,[]);popup.disconnect();}
  }
  if(failure)throw failure;return detail;
}
