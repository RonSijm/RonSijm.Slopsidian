import assert from "node:assert/strict";
import { readFile, writeFile, unlink, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

const q=JSON.stringify,invoke=(fn,...args)=>`(${fn.toString()})(${args.map(q).join(',')})`;

export async function beginInterface() {
  const w=app.workspace,c=app.settingsController,commands=app.plugins.modules['@codemirror/commands'];
  if(globalThis.__interfaceProof||!app.interface.ready||c.isOpen||app.changingVault||w.isChangingFiles||w.isChangingLayout||app.core.busy||[...w.sessions.values()].some(s=>s.dirty||s.isSaving||s.isReloading))throw Error('Interface acceptance needs an idle clean owner with Settings closed');
  const capture=leaf=>{const view=leaf.view,editor=view.editor,cm=editor?.cm;return{leaf,view,editor,cm,doc:cm?.state.doc,saved:view.session?.document,text:editor?.getValue(),selection:cm&&JSON.stringify(cm.state.selection.toJSON()),undo:cm&&commands.undoDepth(cm.state),redo:cm&&commands.redoDepth(cm.state),history:JSON.stringify(leaf.history),historyIndex:leaf.historyIndex};};
  const p=globalThis.__interfaceProof={root:app.vault.rootPath,w,c,previous:w.activeLeaf,layout:JSON.stringify(w.getLayout()),recent:w.recentFiles.serialize(),lastFile:w.lastFile,baseline:w.leaves().map(capture),left:w.leftSplit.collapsed,right:w.rightSplit.collapsed,configuration:{},events:[],observers:[]};
  for(const id of ['app','appearance'])p.configuration[id]=structuredClone((await app.configuration.read(id)).data);
  const file=app.vault.getFileByPath('Welcome.md')??app.vault.getMarkdownFiles()[0];if(!file)throw Error('Interface acceptance needs an existing note');
  const leaf=p.leaf=w.getLeaf('tab');await leaf.openFile(file);leaf.view.setEditingMode('source',false);p.owner=capture(leaf);
  p.proof=()=>{const o=p.owner,e=o.editor,cm=o.cm;return{root:app.vault.rootPath===p.root,workspace:app.workspace===w,leaf:w.getLeafById(leaf.id)===leaf&&w.activeLeaf===leaf,view:leaf.view===o.view,editor:leaf.view.editor===e&&e.cm===cm,document:cm.state.doc===o.doc,saved:leaf.view.session.document===o.saved,text:e.getValue()===o.text,selection:JSON.stringify(cm.state.selection.toJSON())===o.selection,undo:commands.undoDepth(cm.state)===o.undo,redo:commands.redoDepth(cm.state)===o.redo,history:JSON.stringify(leaf.history)===o.history&&leaf.historyIndex===o.historyIndex,clean:!leaf.view.session.dirty};};
  p.observe=doc=>{if(p.observers.some(row=>row.doc===doc))return;const abort=new AbortController();p.observers.push({doc,abort});for(const type of ['pointerdown','click','keydown','keyup','input','change'])doc.addEventListener(type,e=>p.events.push({type,key:e.key,trusted:e.isTrusted,document:doc===document?'main':'settings'}),{capture:true,signal:abort.signal});};p.observe(document);
  p.sourceBytes=async()=>{const rows=[];for(const file of app.vault.getFiles().filter(f=>!['.obsidian/app.json','.obsidian/appearance.json'].includes(f.path)).sort((a,b)=>a.path.localeCompare(b.path))){if(app.vault.rootPath!==p.root)throw Error('Interface source owner changed');const bytes=new Uint8Array(await app.vault.adapter.readBinary(file.path));const digest=await crypto.subtle.digest('SHA-256',bytes);rows.push({path:file.path,bytes:bytes.length,sha256:[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('')});}return rows;};p.bytes=await p.sourceBytes();
  w.leftSplit.expand();return{root:p.root,readOnly:app.vault.readOnly,preferences:Object.fromEntries(['showRibbon','showViewHeader','showInlineTitle'].map(key=>[key,app.interface.getPreference(key)])),configuration:p.configuration,bytes:p.bytes};
}

function inspectInterface() {
  const p=globalThis.__interfaceProof;if(!p||app.vault.rootPath!==p.root)throw Error('Interface owner is no longer current');
  const visible=e=>!!e&&e.checkVisibility(),hit=e=>{if(!e)return null;const r=e.getBoundingClientRect(),target=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2),reachable=e.contains(target);return{visible:visible(e),width:r.width,height:r.height,x:r.x,y:r.y,hit:reachable,blocker:reachable?null:target?.outerHTML.slice(0,400),name:e.getAttribute('aria-label'),icons:e.querySelectorAll('svg').length};};
  const menu=document.querySelector('[data-interface-menu]'),rows=[...menu?.querySelectorAll('.menu-item')??[]].map(e=>({title:e.querySelector('.menu-item-title')?.textContent,checked:e.getAttribute('aria-checked'),role:e.getAttribute('role'),icons:e.querySelectorAll('svg').length})),v=p.owner.view,group=p.leaf.parent;
  const doc=p.c.hostDocument;if(p.c.isOpen)p.observe(doc);
  return{preferences:Object.fromEntries(['showRibbon','showViewHeader','showInlineTitle'].map(key=>[key,app.interface.getPreference(key)])),ribbon:visible(document.querySelector('.workspace-ribbon')),header:visible(v.headerEl),inlineTitle:visible(v.inlineTitle),leftCollapsed:p.w.leftSplit.collapsed,rightCollapsed:p.w.rightSplit.collapsed,left:hit(document.getElementById('left-sidebar-toggle')),right:hit(document.getElementById('right-sidebar-toggle')),settings:hit(document.getElementById('open-settings')),vault:hit(document.getElementById('vault-switcher')),menu:menu?{kind:menu.dataset.interfaceMenu,rows}:null,tabPadding:parseFloat(getComputedStyle(group.headerEl).paddingInlineStart),settingsOpen:p.c.isOpen,separateSettings:doc!==document,settingsPage:p.c.selectedPage,controls:[...doc.querySelectorAll('[data-interface-settings] [data-setting-key]')].map(row=>({key:row.dataset.settingKey,title:row.querySelector('.setting-item-name')?.textContent,checked:row.querySelector('[role=switch]')?.getAttribute('aria-checked')})),proof:p.proof()};
}

export async function closeInterface() {
  const p=globalThis.__interfaceProof;if(!p)return null;
  if(app.vault.rootPath!==p.root||!Object.values(p.proof()).every(Boolean))throw Error('Interface cleanup refuses a changed source owner');
  await p.c.close();await app.interface.whenIdle();await app.configuration.whenIdle();return true;
}

async function restoreInterfaceData() {
  const p=globalThis.__interfaceProof;if(app.vault.rootPath!==p.root)throw Error('Interface preference restoration needs the original vault');
  const fold=value=>value&&typeof value==='object'?Array.isArray(value)?value.map(fold):Object.fromEntries(Object.keys(value).sort().map(key=>[key,fold(value[key])])):value;
  for(const id of ['app','appearance']){const current=await app.configuration.read(id);if(JSON.stringify(fold(current.data))!==JSON.stringify(fold(p.configuration[id])))await app.configuration.write(current,structuredClone(p.configuration[id]));}
  return true;
}

export async function finishInterface() {
  const p=globalThis.__interfaceProof;if(!p)return null;const w=p.w,commands=app.plugins.modules['@codemirror/commands'];
  if(app.vault.rootPath!==p.root||!Object.values(p.proof()).every(Boolean)||p.c.isOpen)throw Error('Interface cleanup lost a source or Settings owner');
  const source=await p.sourceBytes();for(const row of p.observers)row.abort.abort();
  p.left?w.leftSplit.collapse():w.leftSplit.expand();p.right?w.rightSplit.collapse():w.rightSplit.expand();
  await w.closeLeaf(p.leaf);w.setActiveLeaf(p.previous,{focus:false});w.recentFiles.load(p.recent);w.lastFile=p.lastFile;await w.flushLayout();
  const checks={sourceBytes:JSON.stringify(source)===JSON.stringify(p.bytes),ownedLeafClosed:!w.getLeafById(p.leaf.id),active:w.activeLeaf===p.previous,layout:JSON.stringify(w.getLayout())===p.layout,recent:JSON.stringify(w.recentFiles.serialize())===JSON.stringify(p.recent),baseline:p.baseline.every(o=>{const v=o.leaf.view,e=v.editor,cm=e?.cm;return w.getLeafById(o.leaf.id)===o.leaf&&v===o.view&&e===o.editor&&cm===o.cm&&(!cm||cm.state.doc===o.doc&&v.session.document===o.saved&&e.getValue()===o.text&&JSON.stringify(cm.state.selection.toJSON())===o.selection&&commands.undoDepth(cm.state)===o.undo&&commands.redoDepth(cm.state)===o.redo)&&JSON.stringify(o.leaf.history)===o.history&&o.leaf.historyIndex===o.historyIndex;}),settingsClosed:!p.c.isOpen&&p.c.hostDocument===document,onlyTrustedInput:p.events.every(e=>e.trusted)};
  const result={checks,events:p.events,layoutBefore:p.layout,layoutAfter:JSON.stringify(w.getLayout())};if(Object.values(checks).every(Boolean))delete globalThis.__interfaceProof;return result;
}

/** Real controls and persisted preferences in the runner's hidden main/Settings renderers. */
export async function checkInterfacePreferences(tools) {
  const {evaluate,click,press,wait,command,report,capture,connectSettingsTarget,directory,host='desktop'}=tools;
  const detail=report.interfacePreferences={status:'running',checks:[],states:[],preferences:[],sourceWritesRequested:false},pass=message=>{detail.checks.push(message);if(tools.pass)tools.pass(message);else{report.checks.push(message);console.log('PASS '+message);}};
  const state=async()=>{const s=await evaluate(invoke(inspectInterface));assert.ok(Object.values(s.proof).every(Boolean));detail.states.push(s);return s;};
  const shot=async(name,remote)=>{if(capture)await capture(name,remote?{command:(...args)=>remote.command(...args)}:undefined);};
  const pointClick=async(selector,button='left')=>{const point=await evaluate(`(()=>{const e=document.querySelector(${q(selector)});if(!e||!e.checkVisibility())throw Error('Interface input target is not visible');e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const[type,buttons]of [['mousePressed',button==='right'?2:1],['mouseReleased',0]])await command('Input.dispatchMouseEvent',{type,...point,button,buttons,clickCount:1});};
  const physical=host==='desktop'&&directory,originals=new Map();let begun=false,remote,failure;
  try{
    if(physical)for(const id of ['app','appearance'])originals.set(id,await readFile(join(resolve(directory),'.obsidian',id+'.json')).catch(e=>{if(e.code==='ENOENT')return null;throw e;}));
    const baseline=detail.baseline=await evaluate(invoke(beginInterface));begun=true;if(physical)assert.equal(resolve(baseline.root),resolve(directory));
    let s=await state();for(const key of ['settings','vault','left','right']){assert.equal(s[key].visible,true,key+' remains visible');assert.equal(s[key].hit,true,key+' remains a real hit target');assert.equal(s[key].icons,1);}
    await click('#open-settings');await wait('app.settingsController.isOpen&&app.settingsController.hostDocument!==document','Interface opens in the ordinary owned Settings surface');remote=await connectSettingsTarget();
    await remote.wait('Boolean(document.querySelector("[data-settings-nav-page=interface]"))','real Interface page registration');await remote.click('[data-settings-nav-page="interface"]');await remote.wait('Boolean(document.querySelector("[data-interface-settings] [data-setting-key=showRibbon]"))','owned Interface controls');
    s=await state();assert.deepEqual(s.controls.map(c=>c.key),['showRibbon','showViewHeader','showInlineTitle']);assert.equal(s.settingsPage,'interface');assert.equal(s.separateSettings,true);await shot('interface-settings',remote);await shot('interface-shell');
    pass('The real sidebar footer keeps Settings and Manage vaults with canonical icons and working hit targets; trusted Settings navigation opens a separate owned Interface page with its three actual preference controls.');
    for(const key of ['showRibbon','showViewHeader','showInlineTitle']){
      const selector=`[data-interface-settings] [data-setting-key=${q(key)}] [role=switch]`,before=baseline.preferences[key];
      for(const desired of [!before,before]){
        await remote.click(selector);await wait(`app.interface.getPreference(${q(key)})===${q(desired)}`,'actual '+key+' persisted change');await evaluate('app.interface.whenIdle().then(()=>true)');s=await state();assert.equal(s.preferences[key],desired);assert.equal(s.controls.find(c=>c.key===key).checked,String(desired));if(key==='showRibbon')assert.equal(s.ribbon,desired);if(key==='showViewHeader')assert.equal(s.header,desired);if(key==='showInlineTitle')assert.equal(s.inlineTitle,desired);detail.preferences.push({key,value:desired,sourceRetained:Object.values(s.proof).every(Boolean)});if(!desired)await shot('interface-'+key+'-hidden');
      }
    }
    pass('Trusted Interface switches persist both states for ribbon, tab title bars and inline titles and update the existing elements without replacing the view, editor/session, CM document, caret, Undo/Redo or navigation owners.');
    await evaluate('app.settingsController.close().then(()=>true)');await wait('!app.settingsController.isOpen','Interface Settings surface closes');
    await pointClick('#left-sidebar-toggle','right');await wait('Boolean(document.querySelector(".menu[data-interface-menu=sidebar]"))','sidebar context menu');s=await state();assert.deepEqual(s.menu.rows.map(r=>r.title),['Left sidebar','Ribbon']);assert.equal(s.menu.rows[1].checked,String(s.ribbon));assert.ok(s.menu.rows.every(r=>r.icons>=1));await shot('interface-sidebar-menu');
    await click('.menu[data-interface-menu="sidebar"] .menu-item:nth-child(2)');await wait(`app.interface.ribbonVisible===${q(!baseline.preferences.showRibbon)}`,'pointer Ribbon menu command');
    await evaluate('document.getElementById("left-sidebar-toggle").focus();true');await press('F10','F10',121,8);await wait('Boolean(document.querySelector(".menu[data-interface-menu=sidebar]"))','keyboard sidebar context menu');await press('End','End',35);await press('Enter','Enter',13);await wait(`app.interface.ribbonVisible===${q(baseline.preferences.showRibbon)}`,'keyboard Ribbon menu command');
    await evaluate('app.vault.setConfigAsync("showRibbon",true).then(()=>true)');await pointClick('.workspace-ribbon','right');await wait('Boolean(document.querySelector(".menu[data-interface-menu=ribbon]"))','ribbon context menu');s=await state();assert.deepEqual(s.menu.rows.map(r=>r.title),await evaluate('app.ribbon.items.map(item=>item.title).concat(["Manage ribbon","Hide ribbon"])'));const actions=await evaluate('app.ribbon.items.map(item=>({title:item.title,checked:String(!item.hidden)}))');for(const action of actions)assert.equal(s.menu.rows.find(row=>row.title===action.title).checked,action.checked);await shot('interface-ribbon-menu');await click('.menu[data-interface-menu="ribbon"] [data-menu-title="Hide ribbon"]');await wait('app.interface.ribbonVisible===false','Hide ribbon action');
    pass('Trusted pointer and Shift+F10 sidebar menus expose actual checked Left sidebar/Ribbon actions with real icons; pointer and keyboard changes round-trip the ribbon, and its own Hide ribbon action remains available.');
    await press('p','KeyP',80,2);await wait('Boolean(document.querySelector("#desktop-picker[open]"))','ordinary command palette');await command('Input.insertText',{text:'Toggle ribbon'});await wait(`Boolean(document.querySelector(${q('#desktop-picker[open] [data-command-id="app:toggle-ribbon"]')}))`,'real Toggle ribbon command');await press('Enter','Enter',13);await wait('app.interface.ribbonVisible===true','palette Toggle ribbon commit');
    await evaluate(`app.vault.setConfigAsync('showRibbon',${q(baseline.preferences.showRibbon)}).then(()=>true)`);assert.equal(await evaluate('app.vault.getConfig("showRibbon")===app.interface.ribbonVisible'),true);await state();
    pass('The ordinary trusted command palette runs the registered Toggle ribbon command, and the awaited public configuration API agrees with the accepted shell value while retaining the exact source and history owners.');
    await evaluate('app.vault.setConfigAsync("showRibbon",false).then(()=>true)');await click('#left-sidebar-toggle');await wait('app.workspace.leftSplit.collapsed','left sidebar collapse accepted');if(!(await state()).rightCollapsed){await click('#right-sidebar-toggle');await wait('app.workspace.rightSplit.collapsed','right sidebar collapse accepted');}
    for(const width of [1100,620]){
      await command('Emulation.setDeviceMetricsOverride',{width,height:720,deviceScaleFactor:1,mobile:false});await evaluate('app.workspace.refreshChrome();new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');s=await state();assert.equal(s.leftCollapsed,true);assert.equal(s.rightCollapsed,true);assert.equal(s.left.visible&&s.left.hit,true);assert.equal(s.right.visible&&s.right.hit,true);assert.equal(s.tabPadding,40);await shot('interface-collapsed-'+width);
      await click('#left-sidebar-toggle');await wait('!app.workspace.leftSplit.collapsed','left sidebar expansion accepted');s=await state();const footer={width,before:s};(detail.footerWaits??=[]).push(footer);
      await wait(`['left-sidebar-toggle','open-settings','vault-switcher'].every(id=>{const e=document.getElementById(id),r=e.getBoundingClientRect();return e.checkVisibility()&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})`,'expanded footer hit targets clear any transient overlay at '+width+'px');
      s=footer.after=await state();assert.equal(s.leftCollapsed,false);assert.equal(s.left.hit&&s.settings.hit&&s.vault.hit,true);await shot('interface-expanded-'+width);await click('#left-sidebar-toggle');await wait('app.workspace.leftSplit.collapsed','left sidebar collapse accepted');
    }
    await remote.disconnect();assert.deepEqual(remote.errors??[],[]);remote=undefined;
    await press(',','Comma',188,2);await wait('app.settingsController.isOpen&&app.settingsController.hostDocument!==document','Ctrl+, opens the ordinary owned Settings surface with the sidebar collapsed');remote=await connectSettingsTarget();
    await remote.wait('Boolean(document.querySelector("[data-settings-nav-page=interface]"))','collapsed-sidebar Settings navigation');s=await state();assert.equal(s.leftCollapsed,true);assert.equal(s.ribbon,false);assert.equal(s.settingsOpen,true);assert.equal(s.separateSettings,true);await shot('interface-collapsed-settings',remote);
    await evaluate('app.settingsController.close().then(()=>true)');await wait('!app.settingsController.isOpen','collapsed-sidebar Settings closes');await state();
    pass('At actual 1100px and 620px renderer viewports, hidden ribbons and collapsed sidebars retain both toggle hit targets and a 40px first-tab reservation; expanding the left sidebar restores its footer, and trusted Ctrl+, opens ordinary Settings without changing the collapsed layout.');
  }catch(error){failure=error;detail.error=String(error.stack??error);try{if(begun)await shot('interface-failure');}catch(captureError){detail.failureCaptureError=String(captureError);}}
  finally{
    const errors=[];try{await command('Emulation.clearDeviceMetricsOverride');}catch(error){errors.push(error);}
    if(!begun)try{begun=await evaluate('Boolean(globalThis.__interfaceProof)');}catch(error){errors.push(error);}
    if(begun){
      try{await evaluate(invoke(closeInterface));}catch(error){errors.push(error);}
      try{if(physical){for(const[id,bytes]of originals){const path=join(resolve(directory),'.obsidian',id+'.json');if(bytes===null)await unlink(path).catch(e=>{if(e.code!=='ENOENT')throw e;});else await writeFile(path,bytes);await evaluate(`app.configuration.read(${q(id)}).then(()=>true)`);assert.deepEqual(await readFile(path).catch(e=>{if(e.code==='ENOENT')return null;throw e;}),bytes);}}else await evaluate(invoke(restoreInterfaceData));}catch(error){errors.push(error);}
      try{detail.restored=await evaluate(invoke(finishInterface));assert.ok(Object.values(detail.restored.checks).every(Boolean));}catch(error){errors.push(error);}
    }
    if(remote)try{await remote.disconnect?.();assert.deepEqual(remote.errors??[],[]);}catch(error){errors.push(error);}
    if(errors.length){detail.cleanupErrors=errors.map(e=>String(e.stack??e));failure=new AggregateError([...(failure?[failure]:[]),...errors],'Interface acceptance or exact cleanup failed');}
  }
  if(failure)throw failure;
  pass('Interface cleanup closes only its owned clean tab and Settings surface, restores the original active layout/recent state and every existing editor/history owner, preserves all source bytes, and restores native configuration bytes or browser-local preference data exactly.');detail.status='passed';
}

/** Startup from an actually absent configuration directory; no renderer reload or native confirmation. */
export async function checkFreshInterfaceStartup({ directory, evaluate, wait, report, capture }) {
  const detail = report.freshInterfaceStartup = { status: "running", checks: [], sourceWritesRequested: false };
  const pass = message => { detail.checks.push(message); report.checks.push(message); console.log("PASS " + message); };
  assert.equal(report.freshInterfaceFixture.absentBeforeLaunch, true);
  assert.equal(resolve(directory), report.freshInterfaceFixture.ownedVault);
  await wait("app.interface.ready&&app.workspace.layoutReady&&!app.changingVault&&!app.core.busy", "fresh Interface preference owner");
  detail.initial = await evaluate(`(async()=>{
    const w=app.workspace,leaf=w.activeLeaf;
    if(globalThis.__freshInterfaceProof)throw Error('Fresh Interface proof already exists');
    globalThis.__freshInterfaceProof={root:app.vault.rootPath,w,leaf,view:leaf.view,layout:JSON.stringify(w.getLayout()),leaves:w.leaves(),sessions:[...w.sessions.values()]};
    const hit=id=>{const e=document.getElementById(id),r=e.getBoundingClientRect();return e.checkVisibility()&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));};
    const appearance=await app.configuration.read('appearance');
    return{ready:app.interface.ready,ribbon:app.interface.ribbonVisible,api:app.vault.getConfig('showRibbon'),body:document.body.classList.contains('show-ribbon'),visible:document.querySelector('.workspace-ribbon').checkVisibility(),view:leaf.view.getViewType(),sessions:w.sessions.size,configuration:appearance.data,left:hit('left-sidebar-toggle'),right:hit('right-sidebar-toggle'),settings:hit('open-settings'),vault:hit('vault-switcher')};
  })()`);
  const initial = detail.initial;
  assert.equal(initial.ready, true);
  for (const key of ["ribbon", "api", "body", "visible"]) assert.equal(initial[key], false, key);
  assert.equal(initial.configuration.showRibbon, false); assert.equal(initial.view, "empty"); assert.equal(initial.sessions, 0);
  for (const key of ["left", "right", "settings", "vault"]) assert.equal(initial[key], true, key);
  const path = join(resolve(directory), ".obsidian", "appearance.json"), bytes = await readFile(path);
  assert.equal((await stat(join(resolve(directory), ".obsidian"))).isDirectory(), true);
  assert.equal(JSON.parse(bytes.toString("utf8")).showRibbon, false);
  detail.persisted = { path, bytes: bytes.length, showRibbon: false, configurationCreated: true };
  await capture?.("navigation-fresh-interface-default");
  pass("An actually fresh vault hides the ribbon, persists showRibbon=false in appearance.json, and retains real sidebar, Settings and Manage vaults hit targets in the hidden native host.");
  detail.restored = await evaluate(`(async()=>{
    const p=globalThis.__freshInterfaceProof;app.interface.clear();await app.interface.restore();await app.interface.whenIdle();
    const w=app.workspace,leaves=w.leaves(),sessions=[...w.sessions.values()];
    const checks={root:app.vault.rootPath===p.root,workspace:w===p.w,leaf:w.activeLeaf===p.leaf,view:p.leaf.view===p.view,layout:JSON.stringify(w.getLayout())===p.layout,leaves:leaves.length===p.leaves.length&&leaves.every((leaf,i)=>leaf===p.leaves[i]),sessions:sessions.length===p.sessions.length&&sessions.every((session,i)=>session===p.sessions[i]),ribbon:app.interface.ribbonVisible===false,api:app.vault.getConfig('showRibbon')===false,body:!document.body.classList.contains('show-ribbon'),hidden:!document.querySelector('.workspace-ribbon').checkVisibility()};
    if(Object.values(checks).every(Boolean))delete globalThis.__freshInterfaceProof;return{checks};
  })()`);
  assert.ok(Object.values(detail.restored.checks).every(Boolean));
  assert.deepEqual(await readFile(path), bytes); detail.restored.configurationBytesUnchanged = true;
  await capture?.("navigation-fresh-interface-restored");
  pass("Re-reading the new vault's persisted Interface preferences keeps its ribbon hidden and every existing workspace, leaf, view, layout and session owner unchanged, without a renderer Reload or native dialog.");
  detail.status = "passed";
}
