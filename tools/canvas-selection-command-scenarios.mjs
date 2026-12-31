import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {join,resolve,sep} from 'node:path';
const q=JSON.stringify,invoke=(fn,...args)=>`(${fn.toString()})(${args.map(q).join(',')})`;

function captureOwner(){
  const p=__historyMenuFixture,leaf=p.imageCanvas,view=leaf.view,board=view.canvas,model=board.document;
  p.selectionCommandOwner={leaf,view,board,model,data:model.data,text:model.text,past:model.past,pastText:JSON.stringify(model.past),future:model.future,futureText:JSON.stringify(model.future),saved:view.savedDocument,history:leaf.history,historyText:JSON.stringify(leaf.history),historyIndex:leaf.historyIndex,pinned:leaf.pinned,group:p.w.getGroup(leaf),parent:leaf.parent,tree:leaf.getRoot(),document:view.containerEl.ownerDocument,selection:[...board.selection],selectedEdge:board.selectedEdge,camera:board.camera};
  return{id:leaf.id,groupIds:model.data.nodes.filter(n=>n.type==='group').map(n=>n.id),undo:model.past.length,redo:model.future.length,dirty:view.hasUnsavedChanges};
}
function ownerExact(){
  const p=__historyMenuFixture,s=p.selectionCommandOwner,l=s.leaf,v=s.view,b=s.board,m=s.model;
  return{exact:p.w.getLeafById(l.id)===l&&l.view===v&&v.canvas===b&&b.document===m&&m.data===s.data&&m.text===s.text&&m.past===s.past&&JSON.stringify(m.past)===s.pastText&&m.future===s.future&&JSON.stringify(m.future)===s.futureText&&v.savedDocument===s.saved&&l.history===s.history&&JSON.stringify(l.history)===s.historyText&&l.historyIndex===s.historyIndex&&l.pinned===s.pinned&&p.w.getGroup(l)===s.group&&l.parent===s.parent&&l.getRoot()===s.tree&&v.containerEl.ownerDocument===s.document&&v.saveTimer===null,undo:m.past.length,redo:m.future.length};
}
function restoreOwnerSelection(){
  const p=__historyMenuFixture,s=p.selectionCommandOwner;if(s.leaf.view!==s.view||s.view.canvas!==s.board||s.board.document!==s.model||s.model.text!==s.text)throw Error('Refuse an unexpected selection-command owner');
  s.board.selection.clear();for(const id of s.selection)s.board.selection.add(id);s.board.selectedEdge=s.selectedEdge;s.board.camera=s.camera;s.board.transform();s.board.renderSelection();
}
async function createConversionOwner(popup){
  const p=__historyMenuFixture;if(!p.imageCurrent()||p.imageReadOnly)throw Error('Only the known writable fixture may create conversion files');
  const role=popup?'popup':'main',path='Selection command generated '+role+'.canvas';if(p.vault.getAbstractFileByPath(path))throw Error('Generated conversion source is not absent');
  const data={future:{synthetic:true,retain:['Ω',false]},nodes:[{id:'convert-text',type:'text',text:'# Conversion Ω\n\nLiteral **Markdown** & 😀.\r\nNext line.\n',x:10,y:20,width:300,height:180,color:'4',future:{retain:'node'}},{id:'convert-peer',type:'text',text:'Independent card',x:450,y:100,width:260,height:150,future:{retain:true}}],edges:[{id:'convert-edge',fromNode:'convert-text',toNode:'convert-peer',label:'Keep connection',future:{retain:1}}]},source=JSON.stringify(data,null,2)+'\n';
  const file=await p.vault.create(path,source),record={role,path,file,data,source,document:await p.vault.readDocument(path),view:null,leaf:null,review:null,notePath:null,noteText:data.nodes[0].text};(p.selectionGenerated??=[]).push(record);
  const leaf=p.w.createTab(p.imageCanvas.parent);p.owned.push(leaf);record.leaf=leaf;await leaf.openFile(file);record.view=leaf.view;p.w.setActiveLeaf(leaf,{focus:false});record.view.canvas.selection.add('convert-text');record.view.canvas.renderSelection();await p.w.whenIdle();p.selectionGeneratedCurrent=record;
  return{id:leaf.id,path,name:'Selection command generated '+role+' note',text:record.noteText};
}
function conversionReview(){
  const p=__historyMenuFixture,r=p.selectionGeneratedCurrent,modal=r.view.canvas.conversionReview,review=modal?.review;if(!review)throw Error('Review the exact destination first');
  r.review=review;r.notePath=review.path;const expected=structuredClone(r.data);expected.nodes[0]={...expected.nodes[0],type:'file',file:review.path};delete expected.nodes[0].text;r.convertedSource=JSON.stringify(expected,null,2)+'\n';
  return{path:review.path,text:review.text,absent:!p.vault.getAbstractFileByPath(review.path),documentOwn:modal.modalEl.ownerDocument===r.view.containerEl.ownerDocument};
}
async function conversionOutcome(){
  const p=__historyMenuFixture,r=p.selectionGeneratedCurrent,receipt=r.review.receipt,m=r.view.canvas.document,created=p.vault.getFileByPath(r.notePath),document=created?await p.vault.readDocument(created.path):null,expected=structuredClone(r.data.nodes[0]);expected.type='file';expected.file=r.notePath;delete expected.text;
  const binary=new Uint8Array(await p.vault.readBinary(created)),blob=new Blob([binary]);
  return{receipt:{path:receipt.path,attempted:receipt.attempted,confirmed:!!receipt.document,converted:receipt.converted},noteOutput:{path:r.notePath,version:document.version,bytes:binary.length,base64:await p.imagePorts.encode(blob)},createdBytesExact:document?.content===r.noteText&&document?.hasBom===false&&document.version===receipt.document?.version,cardExact:JSON.stringify(m.data.nodes[0])===JSON.stringify(expected),connectionsExact:JSON.stringify(m.data.edges)===JSON.stringify(r.data.edges),unknownRootExact:JSON.stringify(m.data.future)===JSON.stringify(r.data.future),modelExact:m.text===r.convertedSource,undo:m.past.length,redo:m.future.length};
}
async function cleanupConversionOwner(){
  const p=__historyMenuFixture,r=p.selectionGeneratedCurrent;if(!r)return{absent:true};
  if(!p.imageCurrent()||p.vault.getFileByPath(r.path)!==r.file)throw Error('Refuse conversion cleanup outside its captured fixture/source');
  if(r.view){
    if(r.leaf.view!==r.view||![r.source,r.convertedSource].includes(r.view.getViewData()))throw Error('Refuse cleanup of an unexpected converted model');
    r.view.canvas.conversionReview?.close();r.view.cancelSave();r.view.setViewData(r.source,false);r.view.changed();await r.view.save();
    if(r.view.hasUnsavedChanges||(await p.vault.readDocument(r.path)).content!==r.source)throw Error('Generated Canvas did not restore its exact known bytes');
    await p.w.closeLeaf(r.leaf);
  }
  // These closed disposable files use the version-checked storage operation.
  // The general file-menu delete intentionally saves open documents first.
  if(r.notePath){const file=p.vault.getFileByPath(r.notePath);if(file){const doc=await p.vault.readDocument(r.notePath),receipt=r.review.receipt;if(!receipt.document||doc.version!==receipt.document.version||doc.content!==r.noteText||doc.hasBom)throw Error('Refuse removing an unconfirmed or changed generated note');await p.vault.deleteFile(file,doc.version)}}
  const sourceDocument=await p.vault.readDocument(r.path);if(sourceDocument.content!==r.source)throw Error('Generated source changed before removal');await p.vault.deleteFile(r.file,sourceDocument.version);
  const proof={sourceRemoved:!p.vault.getAbstractFileByPath(r.path),noteRemoved:!r.notePath||!p.vault.getAbstractFileByPath(r.notePath),ownedLeafClosed:!p.w.getLeafById(r.leaf?.id),knownBytesOnly:true};delete p.selectionGeneratedCurrent;return proof;
}

/** Both actual palette commands; conversion files live only in the disposable vault. */
export async function checkCanvasSelectionCommands({client,evaluate,pointer,capture,pass,report,popup,readOnly,outputDirectory}){
  const output=resolve(outputDirectory);assert.ok(output.startsWith(resolve(import.meta.dirname,'../.runtime')+sep));
  const detail={popup,checks:[],palettes:[],owners:[],availability:[],noteProducts:[]};(report.canvasSelectionCommands??=[]).push(detail);
  const remember=text=>{detail.checks.push(text);pass(text)},role=popup?'popup':'main',active=await evaluate('app.workspace.activeLeaf.id');
  const waitApp=async(expression,label)=>{for(let n=0;n<150;n++){if(await evaluate(expression))return;await delay(40)}throw Error('Selection commands did not reach '+label)};
  const shot=label=>capture('view-image-canvas-selection-'+role+'-'+label,{command:client.command});
  const palette=async(id,name,label,expected=true)=>{
    await client.press('p','KeyP',80,2);await client.wait("document.querySelector('#desktop-picker[data-picker=commands]')?.open",'the actual selection command palette');await client.command('Input.insertText',{text:name});
    const state=await client.evaluate(`(()=>{const p=document.querySelector('#desktop-picker'),row=p.querySelector('[data-command-id="${id}"]');return{row:!!row,title:row?.querySelector('.suggestion-title')?.textContent??'',empty:p.querySelector('.suggestion-empty')?.textContent??'',documentOwn:p.ownerDocument===document}})()`);assert.equal(state.row,expected);assert.equal(state.documentOwn,true);if(expected)assert.equal(state.title,name);else assert.equal(state.empty,'No results found.');detail.palettes.push({id,...state});if(label)await shot(label);
  };
  const groupOpen=async label=>{await palette('canvas:jump-to-group','Jump to group',label&&label+'-palette');await client.press('Enter','Enter',13);await client.wait("document.querySelector('[data-canvas-jump=groups]')&& !document.querySelector('[data-canvas-jump-search]').disabled",'the actual group-only chooser')};
  const convertOpen=async label=>{await palette('canvas:convert-to-file','Convert to file...',label&&label+'-palette');await client.press('Enter','Enter',13);await client.wait("document.querySelector('[data-canvas-convert]')&&!document.querySelector('[data-canvas-convert-name]').disabled",'the actual conversion review')};
  const focusImage=async()=>{const id=await evaluate('__historyMenuFixture.imageCanvas.id');await pointer(client,`[data-leaf-id=${q(id)}] .view-header-title`);assert.equal(await evaluate('app.workspace.activeLeaf.id'),id)};
  const exact=async()=>{const owner=await evaluate(invoke(ownerExact));detail.owners.push(owner);assert.equal(owner.exact,true,JSON.stringify(owner))};
  await pointer(client,'[data-canvas-export-cancel]');await client.wait("!document.querySelector('[data-canvas-export]')",'the image review to close before selection commands');
  detail.initial=await evaluate(invoke(captureOwner));assert.equal(detail.initial.groupIds.length,3);
  try{
    await focusImage();detail.metadata=await evaluate(`app.commands.listCommands().filter(c=>['canvas:jump-to-group','canvas:convert-to-file'].includes(c.id)).map(c=>({id:c.id,name:c.name,icon:c.icon}))`);
    assert.deepEqual(detail.metadata,[{id:'canvas:jump-to-group',name:'Jump to group',icon:'lucide-move'},{id:'canvas:convert-to-file',name:'Convert to file...',icon:'lucide-file-input'}]);
    await groupOpen('group');
    detail.groups=await client.evaluate(`(()=>{const m=document.querySelector('[data-canvas-jump]');return{title:m.querySelector('h2')?.textContent??'',typeVisible:m.querySelector('[data-canvas-jump-kind]').checkVisibility(),rows:[...m.querySelector('[data-canvas-jump-results]').options].map(o=>({id:o.value,label:o.textContent})),status:m.querySelector('[data-canvas-jump-status]').textContent}})()`);
    assert.equal(detail.groups.title,'Jump to group');assert.equal(detail.groups.typeVisible,false);assert.equal(detail.groups.rows.length,3);assert.ok(detail.groups.rows.every(r=>detail.initial.groupIds.includes(r.id)));assert.ok(detail.groups.rows.some(r=>r.label.includes('Untitled group')));
    await client.command('Input.insertText',{text:'Planning Ω'});await client.wait("document.querySelector('[data-canvas-jump-results]').options.length===2",'both identically named groups');await shot('group-search');
    await client.press('ArrowDown','ArrowDown',40);await client.press('ArrowDown','ArrowDown',40);assert.equal(await client.evaluate("document.querySelector('[data-canvas-jump-results]').value"),'command-group-second');
    if(popup)await pointer(client,'[data-canvas-jump-apply]');else await client.press('Enter','Enter',13);await client.wait("!document.querySelector('[data-canvas-jump]')",'the chosen group navigation');
    detail.navigation=await evaluate(`(()=>{const b=__historyMenuFixture.imageCanvas.view.canvas,n=b.document.data.nodes.find(n=>n.id==='command-group-second'),v=b.camera;return{selection:[...b.selection],centerX:v.x+(n.x+n.width/2)*v.scale,centerY:v.y+(n.y+n.height/2)*v.scale,width:b.stage.clientWidth,height:b.stage.clientHeight,scale:v.scale}})()`);
    assert.deepEqual(detail.navigation.selection,['command-group-second']);assert.ok(Math.abs(detail.navigation.centerX-detail.navigation.width/2)<0.01&&Math.abs(detail.navigation.centerY-detail.navigation.height/2)<0.01);await exact();await shot('group-centered');
    remember('The exact '+role+' Jump to group command searches only real groups, retains duplicate/untitled labels, and centers the keyboard/pointer-selected group without changing the model or either Undo/Redo branch.');
    if(!popup){
      await evaluate(`(async()=>{const p=__historyMenuFixture,l=p.w.createTab(p.imageCanvas.parent);p.owned.push(l);p.selectionEmpty=l;await l.setViewState({type:'canvas',state:{file:'Image menus empty.canvas'},active:false});p.w.setActiveLeaf(l,{focus:false});await p.w.whenIdle()})()`);
      await groupOpen();assert.equal(await client.evaluate("document.querySelector('[data-canvas-jump-status]').textContent"),'No matching groups.');assert.equal(await client.evaluate("document.querySelector('[data-canvas-jump-apply]').disabled"),true);await shot('group-empty');await pointer(client,'[data-canvas-jump-cancel]');await evaluate('(async()=>{const p=__historyMenuFixture;await p.w.closeLeaf(p.selectionEmpty);delete p.selectionEmpty;p.w.setActiveLeaf(p.imageCanvas,{focus:false})})()');
      remember('An actual empty Canvas still offers Jump to group and presents an honest no-groups result with disabled acceptance; its temporary tab closes cleanly.');
    }
    await evaluate(`(()=>{const p=__historyMenuFixture,b=p.imageCanvas.view.canvas;for(const ids of[[],['a','b'],['source'],['command-group-first'],['a']]){b.selection.clear();ids.forEach(id=>b.selection.add(id));(p.selectionAvailability??=[]).push({ids,runnable:app.commands.isRunnable('canvas:convert-to-file')})}b.renderSelection()})()`);
    detail.availability=await evaluate('__historyMenuFixture.selectionAvailability.splice(0)');assert.deepEqual(detail.availability.map(s=>s.runnable),[false,false,false,false,!readOnly]);
    await focusImage();
    if(readOnly){await palette('canvas:convert-to-file','Convert to file...','convert-readonly',false);await client.press('Escape','Escape',27);await exact();remember('The actual cached read-only '+role+' palette omits text-card conversion, while group navigation remains available and reads no remote content.');}
    else{
      await convertOpen('convert');await pointer(client,'[data-canvas-convert-review]');await client.wait("document.querySelector('[data-canvas-convert-create]')&&!document.querySelector('[data-canvas-convert-create]').disabled",'the explicit exact-text conversion review');
      detail.cancelReview=await evaluate(`(()=>{const v=__historyMenuFixture.imageCanvas.view,m=v.canvas.conversionReview,r=m.review;return{path:r.path,textExact:r.text===v.canvas.document.data.nodes.find(n=>n.id==='a').text,absent:!app.vault.getAbstractFileByPath(r.path),documentOwn:m.modalEl.ownerDocument===v.containerEl.ownerDocument}})()`);assert.equal(detail.cancelReview.textExact,true);assert.equal(detail.cancelReview.absent,true);assert.equal(detail.cancelReview.documentOwn,true);await shot('convert-reviewed-cancel');await pointer(client,'[data-canvas-convert-cancel]');await exact();assert.equal(await evaluate(`!!app.vault.getAbstractFileByPath(${q(detail.cancelReview.path)})`),false);
      remember('The '+role+' conversion command requires exactly one writable text card; its source-document destination/text review cancels without a file write or a model/history change.');
      let generated;
      try{
        generated=detail.generated=await evaluate(invoke(createConversionOwner,popup));await convertOpen();await pointer(client,'[data-canvas-convert-name]');await client.press('a','KeyA',65,2);await client.command('Input.insertText',{text:generated.name});await pointer(client,'[data-canvas-convert-review]');await client.wait("document.querySelector('[data-canvas-convert-create]')&&!document.querySelector('[data-canvas-convert-create]').disabled",'the generated destination review');detail.createReview=await evaluate(invoke(conversionReview));assert.equal(detail.createReview.text,generated.text);assert.equal(detail.createReview.absent,true);assert.equal(detail.createReview.documentOwn,true);await shot('convert-create-review');
        await pointer(client,'[data-canvas-convert-create]');await waitApp("__historyMenuFixture.selectionGeneratedCurrent.review.receipt.converted",'the actual acknowledged conversion');detail.outcome=await evaluate(invoke(conversionOutcome));const noteBytes=Buffer.from(detail.outcome.noteOutput.base64,'base64');assert.equal(noteBytes.length,detail.outcome.noteOutput.bytes);assert.ok(noteBytes.equals(Buffer.from(generated.text,'utf8')));const notePath=join(output,'canvas-selection-'+role+'.md');await writeFile(notePath,noteBytes,{flag:'wx'});detail.noteProducts.push({path:notePath,bytes:noteBytes.length,sha256:createHash('sha256').update(noteBytes).digest('hex'),sourcePath:detail.outcome.noteOutput.path,version:detail.outcome.noteOutput.version});for(const key of['createdBytesExact','cardExact','connectionsExact','unknownRootExact','modelExact'])assert.equal(detail.outcome[key],true,key);assert.deepEqual(detail.outcome.receipt,{path:detail.createReview.path,attempted:true,confirmed:true,converted:true});assert.equal(detail.outcome.undo,1);assert.equal(detail.outcome.redo,0);await shot('convert-created');await pointer(client,'[data-canvas-convert-cancel]');
        const save=async()=>{await pointer(client,`[data-leaf-id=${q(generated.id)}] [data-canvas-action=save]`);await waitApp("(()=>{const v=__historyMenuFixture.selectionGeneratedCurrent.view;return !v.isSaving&&!v.hasUnsavedChanges&&v.saveTimer===null})()",'the generated Canvas save');};
        await save();await client.evaluate(`document.querySelector('[data-canvas-surface=${q(generated.id)}]').focus()`);await client.press('z','KeyZ',90,2);await waitApp("__historyMenuFixture.selectionGeneratedCurrent.view.canvas.document.text===__historyMenuFixture.selectionGeneratedCurrent.source",'trusted Undo restores the original text card');detail.undo=await evaluate(`(async()=>{const r=__historyMenuFixture.selectionGeneratedCurrent,m=r.view.canvas.document,d=await app.vault.readDocument(r.notePath);return{sourceExact:m.text===r.source,createdFileKept:d.content===r.noteText&&d.version===r.review.receipt.document.version,undo:m.past.length,redo:m.future.length}})()`);assert.deepEqual(detail.undo,{sourceExact:true,createdFileKept:true,undo:0,redo:1});await shot('convert-undone');await save();
        remember('The actual '+role+' conversion crosses its own file transaction, creates exact UTF-8 bytes and replaces only the reviewed card; trusted Undo restores the original card while retaining its confirmed file.');
      }finally{if(generated){detail.generatedCleanup=await evaluate(invoke(cleanupConversionOwner));for(const value of Object.values(detail.generatedCleanup))assert.equal(value,true)}}
    }
    await evaluate(invoke(restoreOwnerSelection));await exact();await focusImage();await palette('canvas:export-as-image','Export as image');await client.press('Enter','Enter',13);await client.wait("document.querySelector('[data-canvas-export-format]')?.value==='png'&&!document.querySelector('[data-canvas-export-download]')?.disabled",'the original image command download handoff');detail.downloadHandoff={entry:'canvas:export-as-image',format:'png'};
  }finally{
    await evaluate(invoke(restoreOwnerSelection));await evaluate(`app.workspace.setActiveLeaf(app.workspace.getLeafById(${q(active)}),{focus:false})`);
  }
  return detail;
}
