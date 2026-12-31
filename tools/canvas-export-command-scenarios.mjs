import assert from 'node:assert/strict';
import {canvasExportReviewGeometry} from './canvas-export-review-scenarios.mjs';

const q=JSON.stringify,invoke=fn=>`(${fn.toString()})()`;
function captureCommandOwner(){
  const p=__historyMenuFixture,leaf=p.imageCanvas,view=leaf.view,board=view.canvas,model=board.document,record=p.imageCanvases.find(r=>r.leaf===leaf);
  // Declared synthetic-fixture domain API: seed both genuine model history
  // branches without requestSave or a timer. No application behavior is patched.
  if(!p.imageReadOnly){
    model.edit(data=>{data.nodes[0].x+=1});model.edit(data=>{data.nodes[1].y+=1});model.undo();board.render();view.changed();record.expected=view.getViewData();
    if(!model.canUndo||!model.canRedo||!view.hasUnsavedChanges||view.saveTimer!==null)throw Error('The known command Canvas history fixture must remain unsaved');
  }
  p.commandOwner={leaf,view,board,model,data:model.data,text:model.text,past:model.past,pastText:JSON.stringify(model.past),future:model.future,futureText:JSON.stringify(model.future),selection:JSON.stringify([...board.selection]),camera:JSON.stringify(board.camera),saved:view.savedDocument,file:view.file,history:leaf.history,historyText:JSON.stringify(leaf.history),historyIndex:leaf.historyIndex,pinned:leaf.pinned,group:p.w.getGroup(leaf),parent:leaf.parent,tree:leaf.getRoot(),document:view.containerEl.ownerDocument};
  return{undo:model.past.length,redo:model.future.length,dirty:view.hasUnsavedChanges,readOnly:p.imageReadOnly};
}
function commandOwnerExact(){
  const p=__historyMenuFixture,s=p.commandOwner,l=s.leaf,v=s.view,b=s.board,m=s.model;
  return{undo:m.past.length,redo:m.future.length,exact:p.w.getLeafById(l.id)===l&&l.view===v&&v.canvas===b&&b.document===m&&m.data===s.data&&m.text===s.text&&m.past===s.past&&JSON.stringify(m.past)===s.pastText&&m.future===s.future&&JSON.stringify(m.future)===s.futureText&&JSON.stringify([...b.selection])===s.selection&&JSON.stringify(b.camera)===s.camera&&v.savedDocument===s.saved&&v.file===s.file&&l.history===s.history&&JSON.stringify(l.history)===s.historyText&&l.historyIndex===s.historyIndex&&l.pinned===s.pinned&&p.w.getGroup(l)===s.group&&l.parent===s.parent&&l.getRoot()===s.tree&&v.containerEl.ownerDocument===s.document&&v.saveTimer===null};
}
async function previewWitness(){
  const p=__historyMenuFixture,leaf=p.imageCanvas,review=leaf.view.canvas.exportReview,prepared=review?.prepared;
  if(!prepared||prepared.format!=='png'||review.action.disabled)throw Error('Wait for the command PNG');
  await review.preview.decode();const blob=p.imagePorts.urlBlobs.get(review.preview.src);
  const a=new Uint8Array(await prepared.blob.arrayBuffer()),b=new Uint8Array(await blob.arrayBuffer());
  return{format:prepared.format,exact:a.length===b.length&&a.every((byte,i)=>byte===b[i]),bytes:a.length,width:review.preview.naturalWidth,height:review.preview.naturalHeight,expectedWidth:prepared.svg.width,expectedHeight:prepared.svg.height,documentOwn:review.modalEl.ownerDocument===leaf.view.containerEl.ownerDocument,dirty:leaf.view.hasUnsavedChanges,localContent:review.localContent.checked};
}
async function palette({client,pointer,capture,expect=true,label}){
  await client.press('p','KeyP',80,2);
  await client.wait("document.querySelector('#desktop-picker[data-picker=commands]')?.open",'the actual owner-document command palette');
  await client.command('Input.insertText',{text:'Export as image'});
  const witness=await client.evaluate(`(()=>{const p=document.querySelector('#desktop-picker'),row=p.querySelector('[data-command-id="canvas:export-as-image"]'),r=p.getBoundingClientRect();return{query:p.querySelector('input').value,row:!!row,title:row?.querySelector('.suggestion-title')?.textContent??'',empty:p.querySelector('.suggestion-empty')?.textContent??'',documentOwn:p.ownerDocument===document,focused:document.activeElement===p.querySelector('input'),selected:row?.getAttribute('aria-selected')??null,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,height:innerHeight}})()`);
  assert.equal(witness.query,'Export as image');assert.equal(witness.row,expect);assert.equal(witness.documentOwn,true);assert.equal(witness.focused,true);
  assert.ok(witness.left>=0&&witness.top>=0&&witness.right<=witness.width+1&&witness.bottom<=witness.height+1);
  if(expect){assert.equal(witness.title,'Export as image');assert.equal(witness.selected,'true')}else assert.equal(witness.empty,'No results found.');
  if(label)await capture('view-image-canvas-command-'+label,{command:client.command});
  return witness;
}

/** Real palette input, exact prepared preview and existing actual download handoff. */
export async function checkCanvasExportCommand({client,evaluate,pointer,capture,pass,report,popup,readOnly}){
  const data={popup,checks:[],palettes:[],previews:[],geometry:[],observations:[],owners:[]};(report.canvasExportCommands??=[]).push(data);
  const remember=text=>{data.checks.push(text);pass(text)};
  const active=await evaluate('app.workspace.activeLeaf.id');
  const selectCanvas=async()=>{
    const id=await evaluate('__historyMenuFixture.imageCanvas.id');
    await pointer(client,`[data-leaf-id=${q(id)}] .view-header-title`);
    assert.equal(await evaluate('app.workspace.activeLeaf.id'),id);
  };
  const inspect=async()=>{
    const owner=await evaluate(invoke(commandOwnerExact));assert.equal(owner.exact,true);assert.equal(owner.undo,readOnly?0:1);assert.equal(owner.redo,readOnly?0:1);data.owners.push(owner);
    const witness=await evaluate(invoke(previewWitness));assert.equal(witness.exact,true);assert.equal(witness.documentOwn,true);assert.equal(witness.dirty,!readOnly);assert.equal(witness.localContent,false);assert.equal(witness.width,witness.expectedWidth);assert.equal(witness.height,witness.expectedHeight);assert.ok(witness.bytes>0);data.previews.push(witness);
    const geometry=await client.evaluate(invoke(canvasExportReviewGeometry));for(const key of['preview','status','download','cancel']){const row=geometry.rows.find(r=>r.key===key);assert.equal(row?.reachable,true,key);assert.ok(row.visibleHeight>=row.height-1&&row.visibleWidth>=row.width-1,key)}data.geometry.push(geometry);return witness;
  };
  const invokeCommand=async({label,pointerChoice=false}={})=>{
    data.palettes.push(await palette({client,pointer,capture,label:label&&label+'-palette'}));
    if(pointerChoice)await pointer(client,'[data-command-id="canvas:export-as-image"]');else await client.press('Enter','Enter',13);
    await client.wait("!document.querySelector('#desktop-picker')?.open&&document.querySelector('[data-canvas-export-format]')?.value==='png'&&!document.querySelector('[data-canvas-export-download]')?.disabled",'the command-owned PNG review');
    await inspect();if(label)await capture('view-image-canvas-command-'+label+'-review',{command:client.command});
  };
  const cancel=async()=>{await pointer(client,'[data-canvas-export-cancel]');await client.wait("!document.querySelector('[data-canvas-export]')",'the command review closed')};
  await cancel();
  data.initialOwner=await evaluate(invoke(captureCommandOwner));assert.equal(data.initialOwner.undo,readOnly?0:1);assert.equal(data.initialOwner.redo,readOnly?0:1);
  try{
    if(!popup){
      await evaluate('app.workspace.setActiveLeaf(__historyMenuFixture.peer,{focus:false})');
      assert.equal(await evaluate("app.commands.isRunnable('canvas:export-as-image')"),false);
      data.palettes.push(await palette({client,pointer,capture,expect:false,label:'inactive'}));await client.press('Escape','Escape',27);
      remember('An actual independent Markdown owner omits Canvas Export as image from the palette without activating or saving the inactive Canvas.');
      for(const empty of[false,true]){
        const fixture=await evaluate(`(async()=>{const p=__historyMenuFixture,leaf=p.w.createTab(p.imageCanvas.parent);p.owned.push(leaf);p.commandTemporary=leaf;await leaf.setViewState(${empty?"{type:'canvas',state:{file:'Image menus empty.canvas'},active:false}":"{type:'empty',state:{},active:false}"});p.w.setActiveLeaf(leaf,{focus:false});await p.w.whenIdle();return{hidden:!p.imageCanvas.isVisible(),empty:${empty},runnable:app.commands.isRunnable('canvas:export-as-image')}})()`);
        assert.equal(fixture.hidden,true);assert.equal(fixture.runnable,false);data.observations.push(fixture);
        data.palettes.push(await palette({client,pointer,capture,expect:false,label:empty?'empty':'hidden'}));await client.press('Escape','Escape',27);
        await evaluate('(async()=>{const p=__historyMenuFixture,leaf=p.commandTemporary;delete p.commandTemporary;await p.w.closeLeaf(leaf);p.w.setActiveLeaf(p.imageCanvas,{focus:false});await p.w.whenIdle()})()');
      }
      remember('Actual hidden and empty Canvas states omit the command; their temporary tabs close cleanly while the pinned dirty source Canvas and independent editors remain intact.');
    }
    await selectCanvas();
    data.command=await evaluate(`(()=>{const c=app.commands.listCommands().find(c=>c.id==='canvas:export-as-image');return c?{id:c.id,name:c.name,icon:c.icon,enabled:app.commands.isRunnable(c.id)}:null})()`);
    assert.deepEqual(data.command,{id:'canvas:export-as-image',name:'Export as image',icon:'lucide-image',enabled:true});
    await invokeCommand({label:popup?'popup':'main',pointerChoice:popup});
    remember(popup?'A real popup Ctrl+P palette stays in the popup document; pointer selection opens its exact prepared PNG review there, preserving independent main-window owners.':'Actual Ctrl+P search and Enter invoke the exact Canvas command, producing its own PNG preview without saving the unsaved board or independent note drafts.');
    if(!popup){
      await cancel();await evaluate("__historyMenuFixture.appearance.mode='moonstone';__historyMenuFixture.appearance.applyMode()");
      try{await invokeCommand({label:'light',pointerChoice:true});await cancel()}finally{await evaluate("__historyMenuFixture.appearance.mode='obsidian';__historyMenuFixture.appearance.applyMode()")}
      const viewport=await client.evaluate('({width:innerWidth,height:innerHeight})');
      try{await client.command('Emulation.setDeviceMetricsOverride',{width:420,height:900,deviceScaleFactor:1,mobile:false});await invokeCommand({label:'narrow'});await cancel()}finally{await client.command('Emulation.setDeviceMetricsOverride',{...viewport,deviceScaleFactor:1,mobile:false})}
      await invokeCommand();
      remember('Pointer and keyboard palette selection work in light and 420px narrow layouts; each real PNG preview matches its prepared bytes and leaves status/download/cancel reachable.');
    }
    data.downloadHandoff={format:'png',entry:'canvas:export-as-image',actualPrepared:true};
  }finally{
    await evaluate(`app.workspace.setActiveLeaf(app.workspace.getLeafById(${q(active)}),{focus:false})`);
  }
  return data;
}

export async function checkCanvasCommandReturn({client,popup,evaluate,pointer,capture,pass,report}){
  const active=await evaluate('app.workspace.activeLeaf.id');
  try{
    await evaluate('app.workspace.setActiveLeaf(__historyMenuFixture.imageLeaf,{focus:false})');
    const id=await evaluate('__historyMenuFixture.imageLeaf.id');await pointer(client,`[data-leaf-id=${q(id)}] .view-header-title`);
    report.canvasCommandReturn=await palette({client,pointer,capture,label:'return-main'});
    assert.equal(await popup.evaluate("!!document.querySelector('#desktop-picker')"),false);
    await client.press('Escape','Escape',27);assert.equal(await client.evaluate("document.querySelector('#desktop-picker').open"),false);
    pass('After actual popup command/export use, Ctrl+P returns the same owned palette to the main document without a duplicate or stranded popup dialog.');
  }finally{await evaluate(`app.workspace.setActiveLeaf(app.workspace.getLeafById(${q(active)}),{focus:false})`)}
}
