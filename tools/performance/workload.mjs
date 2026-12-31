import assert from "node:assert/strict";
import {startWorkloadObservation} from "./observation.mjs";
const q=JSON.stringify;
export async function measureWorkload(session,fixture,{fingerprint,kind,full=true}) {
  const {page,browser}=session,record={kind,notes:fixture.notes,corePlugins:fixture.corePlugins,queries:[],render:[],input:[]};
  await session.checkpoint("complete indexed workspace");
  await session.until(async()=>{const state=await page.evaluate(`(()=>({layoutReady:app.workspace.layoutReady,changingVault:app.changingVault,coreBusy:app.core.busy,notes:app.metadataCache.getDocuments().length,metadataPending:!!app.metadataCache.pending,active:app.workspace.getActiveFile()?.path??null,metadataError:app.metadataCache.error}))()`);session.report.lastWorkspaceState=state;return state.layoutReady&&!state.changingVault&&!state.coreBusy&&!state.metadataPending&&state.notes===fixture.notes},"complete indexed workspace and initial callbacks",60000);
  // A fresh profile deliberately has an Empty view. Include opening the same
  // first note in the startup measurement instead of waiting for an absent editor.
  if(!await page.evaluate("!!app.workspace.getActiveFile()"))await page.evaluate("app.openFile('Welcome.md')");
  await page.wait("!!app.workspace.getActiveFile()&&app.workspace.getActiveViewOfType(app.plugins.modules.obsidian.MarkdownView)?.editor","actual first Markdown editor");
  await page.wait("!app.metadataCache.pending","first note's metadata callbacks completed");
  record.interactiveMs=performance.now()-session.start;assert.equal(await page.evaluate("document.querySelector('#core-settings-stash')?.dataset.coreVerificationSource"),fingerprint);
  const model=await page.evaluate(`(()=>({root:app.vault.rootPath,readOnly:app.vault.readOnly,documents:app.metadataCache.getDocuments().map(e=>[e.document.file.path,e.document.version]),plugins:${q(fixture.corePlugins)}.filter(id=>app.core.isEnabled(id))}))()`);
  assert.equal(model.readOnly,false);assert.equal(model.documents.length,fixture.notes);assert.deepEqual(model.plugins,fixture.corePlugins);const expected=new Map(fixture.manifest.filter(f=>f.path.endsWith(".md")).map(f=>[f.path,f.sha256]));for(const[path,version]of model.documents){assert.equal(expected.get(path),version,path);expected.delete(path)}assert.equal(expected.size,0);record.inventoryExact=true;
  await page.evaluate(`(${startWorkloadObservation.toString()})()`);
  await session.checkpoint("forced metadata refresh");
  record.metadataRefreshMs=await page.evaluate(`(async()=>{const t=performance.now();await app.metadataCache.refresh(true);if(app.metadataCache.getDocuments().length!==${fixture.notes})throw Error('Incomplete refreshed index');return performance.now()-t})()`);
  await session.checkpoint("trusted editor input");
  const sourceLeaf=await page.evaluate(`(async()=>{const w=app.workspace;let l=w.getLeavesOfType('markdown').find(l=>l.view.file?.path==='Welcome.md');if(!l){l=w.getLeaf('tab');await l.openFile(app.vault.getFileByPath('Welcome.md'))}w.setActiveLeaf(l,{focus:false});await l.setViewState({type:'markdown',state:{file:'Welcome.md',mode:'source',source:true},active:true});__budgetWork.source=l;__budgetWork.original=l.view.editor.getValue();return l.id})()`);record.sourceLeaf=sourceLeaf;
  for(let i=0;i<5;i++){
    const token=" BudgetInput"+i;
    await page.evaluate(`(()=>{const r=__budgetWork,e=r.source.view.editor;if(e.getValue()!==r.original)throw Error('Prior input did not Undo');e.focus();r.input=null;const handler=event=>{if(!e.cm.contentDOM.contains(event.target))return;document.removeEventListener('input',handler,true);const start=event.timeStamp;requestAnimationFrame(()=>requestAnimationFrame(()=>{r.input={trusted:event.isTrusted,latencyMs:performance.now()-start,changed:e.getValue()!==r.original}}))};document.addEventListener('input',handler,true)})()`);
    await page.send("Input.insertText",{text:token});await page.wait("__budgetWork.input!==null","actual editor input frame");const sample=await page.evaluate("__budgetWork.input");assert.equal(sample.trusted,true);assert.equal(sample.changed,true);record.input.push(sample);
    await page.press("z","KeyZ",90,2);await page.wait("__budgetWork.source.view.editor.getValue()===__budgetWork.original&&!__budgetWork.source.view.session.dirty","actual isolated Undo");
  }
  const searchId=await page.evaluate(`(async()=>{const w=app.workspace,l=w.createTab(__budgetWork.source.parent);await l.setViewState({type:'search',state:{},active:false});w.setActiveLeaf(l,{focus:false});__budgetWork.search=l;return l.id})()`);
  await session.checkpoint("ordinary complete-result queries");
  for(const item of fixture.queries){
    await page.evaluate(`(()=>{__budgetWork.queryStart=performance.now();__budgetWork.search.view.setQuery(${q(item.query)})})()`);
    await page.wait(`document.querySelector('[data-search-pane=${q(searchId)}] [data-search-status]')?.dataset.completedQuery===${q(item.query)}`,'completed real query '+item.name);
    const result=await page.evaluate(`(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const v=__budgetWork.search.view,status=v.contentEl.querySelector('[data-search-status]');return{ms:performance.now()-__budgetWork.queryStart,status:status.textContent,error:status.classList.contains('is-error'),files:v.contentEl.querySelectorAll('[data-search-file]').length}})()`);assert.equal(result.error,false);assert.ok(result.status.startsWith(item.hits+" matching file"),item.name+": "+result.status);assert.equal(result.files,Math.min(item.hits,200));record.queries.push({...item,...result});
  }
  // Dedicated workers are children of the inspected page. Attaching from the
  // browser's top-level target list misses them on some Chromium versions.
  // Observe only workers belonging to this owned page, before creating ours.
  const workerTargets = new Map();
  await session.checkpoint("actual dedicated-worker query and memory");
  const stopObservingWorkers = page.onEvent(message => {
    if (message.method === "Target.attachedToTarget") {
      const { sessionId, targetInfo } = message.params;
      if (targetInfo.type === "worker") workerTargets.set(sessionId, targetInfo);
    } else if (message.method === "Target.detachedFromTarget") {
      workerTargets.delete(message.params.sessionId);
    }
  });
  await page.send("Target.setAutoAttach", {
    autoAttach: true, waitForDebuggerOnStart: false, flatten: true,
    filter: [{ type: "worker", exclude: false }, { exclude: true }],
  });
  await page.evaluate(`(()=>{const r=__budgetWork,w=r.worker=new Worker(new URL('js/search-worker.js',document.baseURI),{type:'module',name:'performance-budget-search'});r.workerReady=false;r.workerResult=null;w.onerror=e=>{r.workerResult={error:e.message}};w.onmessage=e=>{'ready'in e.data?r.workerReady=true:r.workerResult=e.data}})()`);await page.wait("__budgetWork.workerReady","actual search worker ready");
  const attached = await session.until(() => {
    session.report.observedWorkerTargets = [...workerTargets.values()];
    const matches = [...workerTargets].filter(([, info]) => /\/js\/search-worker(?:\.[^/]*)?\.js(?:\?|$)/.test(info.url));
    assert.ok(matches.length <= 1, "Only the held owned search worker may match");
    return matches.length ? { sessionId: matches[0][0], target: matches[0][1] } : null;
  }, "owned page's dedicated search-worker attachment", 5000);
  try{
    await page.evaluate(`(()=>{const r=__budgetWork;r.workerStart=performance.now();r.worker.postMessage({id:42,query:'performanceword',documents:app.metadataCache.getDocuments().map(e=>({path:e.document.file.path,text:e.text,cache:e.cache}))})})()`);await page.wait("__budgetWork.workerResult!==null","actual worker query result");
    record.worker=await page.evaluate(`(()=>{const r=__budgetWork;return{ms:performance.now()-r.workerStart,id:r.workerResult.id,error:r.workerResult.error??null,hits:r.workerResult.results?.length}})()`);assert.equal(record.worker.id,42);assert.equal(record.worker.error,null);assert.equal(record.worker.hits,fixture.notes);record.worker.target=attached.target;record.worker.heap=await page.send("Runtime.getHeapUsage",{},attached.sessionId);record.memory=await session.memory();
  }finally{
    await page.send("Target.setAutoAttach", {autoAttach:false,waitForDebuggerOnStart:false,flatten:true});
    stopObservingWorkers();
    await page.evaluate("__budgetWork.worker.terminate();__budgetWork.worker=null");
  }
  for(const[type,path,predicate]of[["canvas","Budget.canvas","document.querySelector('[data-canvas-complete]')?.dataset.canvasComplete==='true'"],["bases","Budget.base","document.querySelector('[data-bases-complete]')?.dataset.basesComplete==='true'"]]){
    await session.checkpoint(type+" complete render");
    await page.evaluate(`(()=>{const r=__budgetWork;r.renderStart=performance.now();r.renderError=null;r.renderStage='opening';r.renderTask=(async()=>{const l=app.workspace.createTab(r.source.parent);(r.renderLeaves??=[]).push(l);await l.setViewState({type:${q(type)},state:{file:${q(path)}},active:true});app.workspace.setActiveLeaf(l,{focus:false});r.renderStage='opened'})().catch(error=>{r.renderError=error.stack??String(error)})})()`);
    try { await page.wait(`(${predicate})||!!__budgetWork.renderError`,"actual "+type+" render");assert.equal(await page.evaluate("__budgetWork.renderError"),null); }
    catch(error){session.report.failedView=await page.evaluate("({stage:__budgetWork.renderStage,error:__budgetWork.renderError,canvasStatus:document.querySelector('[data-canvas-status]')?.textContent,canvasError:document.querySelector('[data-canvas-error]')?.textContent,basesStatus:document.querySelector('[data-bases-status]')?.textContent,metadataPending:!!app.metadataCache.pending,active:app.workspace.getActiveFile()?.path})");throw error}
    const value=await page.evaluate(`(async()=>{await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const r=__budgetWork;return{type:${q(type)},ms:performance.now()-r.renderStart,canvasNodes:document.querySelectorAll('[data-canvas-node]').length,canvasStatus:document.querySelector('[data-canvas-status]')?.textContent??null,basesStatus:document.querySelector('[data-bases-status]')?.textContent??null}})()`);if(type==="canvas"){assert.ok(value.canvasNodes>0&&value.canvasNodes<=fixture.canvasNodes);assert.ok(value.canvasStatus?.startsWith(fixture.canvasNodes+" cards"))}else assert.ok(value.basesStatus?.startsWith(fixture.notes+" rows"),value.basesStatus);record.render.push(value);
  }
  record.render.push(await page.evaluate(`(async()=>{const r=__budgetWork,t=performance.now();app.workspace.setActiveLeaf(r.source,{focus:false});r.source.view.setMode('preview');await app.workspace.whenIdle();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));if(!r.source.view.containerEl.textContent.includes('Budget note 0'))throw Error('Markdown preview did not render');return{type:'markdown',ms:performance.now()-t}})()`));
  record.memoryAfterRendering=await session.memory();
  await session.checkpoint("restoring exact original editor and closing fixture views");
  const metrics=await page.evaluate(`(async()=>{const r=__budgetWork;r.source.view.setMode('source');for(const l of [...(r.renderLeaves??[]),r.search])await l.detach();app.workspace.setActiveLeaf(r.source,{focus:false});await app.workspace.whenIdle();r.stopped=true;r.observer.disconnect();const snapshot={frames:r.frames,longTasks:r.longTasks,resources:performance.getEntriesByType('resource').map(e=>({name:new URL(e.name,document.baseURI).pathname,encodedBodySize:e.encodedBodySize,transferSize:e.transferSize,decodedBodySize:e.decodedBodySize})),heap:performance.memory?{usedJSHeapSize:performance.memory.usedJSHeapSize,totalJSHeapSize:performance.memory.totalJSHeapSize}:null,dirty:app.workspace.hasUnsavedChanges};delete globalThis.__budgetWork;return snapshot})()`);assert.equal(metrics.dirty,false);Object.assign(record,metrics);return record;
}
