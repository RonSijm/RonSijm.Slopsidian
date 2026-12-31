import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {build} from 'esbuild';
import {readFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {EditorState,EditorSelection,Compartment,Prec,Transaction} from '@codemirror/state';
import {ensureSyntaxTree,syntaxTree,syntaxTreeAvailable,StreamLanguage} from '@codemirror/language';
import {history,undo,redo,undoDepth} from '@codemirror/commands';
import {EditorView} from '@codemirror/view';
import {root} from '../../../../../tests/host.mjs';
import {errorLogStub} from '../../../../../tests/error-log-stub.mjs';

const native=JSON.parse(await readFile(new URL('./editor-context-formatting-native.json',import.meta.url),'utf8'));
let temporary,api;
before(async()=>{
 await mkdir(join(root,'.runtime'),{recursive:true});temporary=await mkdtemp(join(root,'.runtime/context-insertions-'));
 const output=join(temporary,'feature.mjs');await build({stdin:{contents:'export * from "./client/editor-formatting";export * from "./client/editor-formatting-menu";export * from "./client/editor-formatting-commands";export {markdownSupport}from"./client/editor-language";export {MarkdownView}from"./client/workspace";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:[errorLogStub,{name:'private-formatting-source-port',setup(plugin){assert.ok(process.env.SLOPSIDIAN_PRIVATE_FORMATTING_SOURCE);plugin.onLoad({filter:/[/\\]client[/\\]editor-formatting\.ts$/},async()=>({contents:await readFile(process.env.SLOPSIDIAN_PRIVATE_FORMATTING_SOURCE,'utf8'),loader:'ts'}))}},{name:'observe-full-metadata-entry-without-substitution',setup(plugin){plugin.onLoad({filter:/[/\\]client[/\\]markdown\.ts$/},async({path})=>{const contents=await readFile(path,'utf8'),entry='export function parseMarkdown(content: string): CachedMetadata {';assert.equal(contents.split(entry).length,2);return{contents:contents.replace(entry,entry+' globalThis.__clearFullMetadataCalls=(globalThis.__clearFullMetadataCalls??0)+1;'),loader:'ts'}})}}]});api=await import(pathToFileURL(output).href);
});
after(async()=>{if(temporary){assert.match(relative(root,temporary).replaceAll('\\','/'),/^\.runtime\/context-insertions-[^/]+$/);await rm(temporary,{recursive:true})}});
function fixture(value,ranges=[[0,value.length]],separator='\n',extra=[],ready=true,mainIndex=0){
 const lock=new Compartment(),events=[],cm={state:EditorState.create({doc:value,selection:EditorSelection.create(ranges.map(([anchor,head])=>EditorSelection.range(anchor,head)),mainIndex),extensions:[history(),EditorState.allowMultipleSelections.of(true),EditorState.lineSeparator.of(separator),api.markdownSupport,lock.of([]),extra]}),composing:false,compositionStarted:false,focus(){this.focused=(this.focused??0)+1},dispatch(...specifications){const transactions=Array.isArray(specifications[0])?specifications[0]:[specifications[0]?.startState?specifications[0]:this.state.update(...specifications)];for(const transaction of transactions){assert.equal(transaction.startState===this.state,true);this.state=transaction.state;events.push(transaction)}}};
 cm.dispatch=cm.dispatch.bind(cm);if(ready){let tree;for(let attempt=0;attempt<8&&!tree;attempt++)tree=ensureSyntaxTree(cm.state,cm.state.doc.length,1000);assert.ok(tree);cm.state=cm.state.update({}).state;assert.ok(syntaxTreeAvailable(cm.state,cm.state.doc.length));assert.equal(syntaxTree(cm.state).length,cm.state.doc.length)}
 return{cm,lock,events,editor:{cm,focus:()=>cm.focus()},text:()=>cm.state.sliceDoc()};
}
const apply=(f,action)=>api.formatMarkdown(f.editor,action);

test('native method packets retain the supplied exact source identity and declared tokenizer boundary',()=>{
 assert.equal(native.reference.appJsSha256,'cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851');
 assert.equal(native.reference.methods.clearMarkdownFormatting.sha256,'d7a46a817899cfdc2b87a93600145a16d67a7ddb341b7ccdbbbe2fd1794ef81f');
 assert.equal(native.reference.methods.insertTable.sha256,'f1be10c2f92a93a704fc9f7aa61f827ad60df856a73ad09a947b1af8bbacb4c6');
 for(const method of Object.values(native.reference.methods))assert.equal(Object.hasOwn(method,'body'),false,'CI keeps measured facts, not private reference bootstrap code');
 assert.equal(native.reference.patchedMarkdown.sha256,'9c6321617db736c03d7d30eba30ad94d756652960370a709bf7556ff5c35d74f');
});

// Measured original-tokenizer + exact-method facts are self-contained. CI never
// needs the local ASAR, ignored evidence or an original application bootstrap.
test('Clear formatting matches228 native text/selection outcomes over76 original grammar vectors',()=>{
 let comparisons=0;
 for(const vector of native.clearCases)for(const outcome of vector.cases){
  const actual=fixture(vector.text,[outcome.range]);apply(actual,'clear-formatting');
  assert.equal(actual.text(),outcome.expected,JSON.stringify({text:vector.text,range:outcome.range}));assert.deepEqual(actual.cm.state.selection.toJSON(),outcome.expectedSelection,vector.text);comparisons++;
 }
 assert.equal(comparisons,228);
});

test('Table insertion matches the actual native anchor-line rule and first-cell caret across occupied/empty/backwards/multiple selections',()=>{
 let comparisons=0;
 for(const outcome of native.tableCases){
  const actual=fixture(outcome.text,outcome.ranges);assert.equal(apply(actual,'table'),true);
  assert.equal(actual.text(),outcome.expected,JSON.stringify({value:outcome.text,ranges:outcome.ranges}));assert.deepEqual(actual.cm.state.selection.toJSON(),outcome.expectedSelection);assert.equal(actual.cm.state.selection.ranges.length,1);
  assert.equal(undoDepth(actual.cm.state),1);assert.equal(undo(actual.cm),true);assert.equal(actual.text(),outcome.text);comparisons++;
 }
 assert.ok(comparisons>=20);
});

test('Clear formatting removes syntax markers rather than selected content or destination/title text',()=>{
 const value='## **Bold** and *italic* [label](Target.md "title")',f=fixture(value);assert.equal(apply(f,'clear-formatting'),true);
 assert.equal(f.text(),'Bold and italic labelTarget.md "title"');assert.equal(undoDepth(f.cm.state),1);assert.equal(undo(f.cm),true);assert.equal(f.text(),value);
});
test('an empty caret and punctuation-only plain text do not acquire a fake Clear transaction',()=>{
 for(const[value,ranges]of[['**bold**',[[3,3]]],['literal * unfinished and _ without a bracket opener',undefined]]){
  const f=fixture(value,ranges),state=f.cm.state;assert.equal(apply(f,'clear-formatting'),false);assert.equal(f.cm.state,state);assert.equal(undoDepth(f.cm.state),0);
 }
});
test('Clear formatting respects native delimiter endpoint inclusion while leaving unrelated markers outside a partial selection',()=>{
 const f=fixture('**bold** and **tail**',[[2,6]]);apply(f,'clear-formatting');assert.equal(f.text(),'bold and **tail**');
 const inside=fixture('**bold**',[[3,5]]),state=inside.cm.state;assert.equal(apply(inside,'clear-formatting'),false);assert.equal(inside.cm.state,state);
});
test('Clear uses one transaction for independent backwards/multiple ranges and supports exact Undo',()=>{
 const value='**one** keep *two*',f=fixture(value,[[7,0],[13,18]]);apply(f,'clear-formatting');assert.equal(f.text(),'one keep two');assert.ok(f.cm.state.selection.ranges[0].anchor>f.cm.state.selection.ranges[0].head);assert.equal(f.events.length,1);undo(f.cm);assert.equal(f.text(),value);
});
test('frontmatter, raw HTML and code bodies retain literal Markdown while owned code delimiters clear',()=>{
 const value='---\nfield: **raw**\n---\n\n<b>**html**</b>\n\n`**code**`\n\n```js\n**body**\n```',f=fixture(value);apply(f,'clear-formatting');
 assert.equal(f.text(),'---\nfield: **raw**\n---\n\n<b>**html**</b>\n\n**code**\n\n\n**body**\n');undo(f.cm);assert.equal(f.text(),value);
});
test('supported highlight/math/comment wrappers clear without scanning escaped or code-contained punctuation',()=>{
 const value='==marked== $x$ %%comment%% `==code==` \\==escaped==',f=fixture(value);apply(f,'clear-formatting');
 assert.equal(f.text(),'marked x comment ==code== \\==escaped==');undo(f.cm);assert.equal(f.text(),value);
});
test('Clear/Table retain serialized uniform CRLF and mixed literal CR bytes through edits and Undo',()=>{
 for(const[value,separator]of[['**one**\r\n*two*','\r\n'],['**one**\r\n*two*\ntail','\n']])for(const action of['clear-formatting','table']){
  const f=fixture(value,[[0,7]],separator);assert.equal(apply(f,action),true);if(action==='clear-formatting')assert.equal(f.text(),'one'+value.slice(7));undo(f.cm);assert.equal(f.text(),value);
 }
});
test('readonly, composition and an unrelated active grammar refuse Clear/Table without publishing changes',()=>{
 for(const action of['clear-formatting','table'])for(const change of[f=>f.cm.dispatch({effects:f.lock.reconfigure(EditorState.readOnly.of(true))}),f=>f.cm.composing=true,f=>f.cm.compositionStarted=true]){
  const f=fixture('**text**');change(f);const state=f.cm.state,count=f.events.length;assert.equal(apply(f,action),false);assert.equal(f.cm.state,state);assert.equal(f.events.length,count);
 }
 const f=fixture('**foreign**',undefined,'\n',[Prec.highest(StreamLanguage.define({token(stream){stream.skipToEnd();return'comment'}}))]),state=f.cm.state;
 for(const action of['clear-formatting','table']){assert.equal(apply(f,action),false);assert.equal(f.cm.state,state)}
});

class MenuFixture{
 items=[];groups=new Map();addSections(){return this}setSectionSubmenu(key,value){this.groups.set(key,value);return this}
 addItem(callback){const item={disabled:false,setTitle(value){this.title=value;return this},setIcon(value){this.icon=value;return this},setSection(value){this.section=value;return this},setDisabled(value){this.disabled=value;return this},setChecked(value){this.checked=value;return this},onClick(callback){this.callback=callback;return this},setSubmenu(){return this.submenu??=new MenuFixture()}};callback(item);this.items.push(item);return this}
 row(title){const row=this.items.find(item=>item.title===title);assert.ok(row,title);return row}
}
function ownerFixture(value='**text**'){
 const f=fixture(value),view=Object.create(api.MarkdownView.prototype),file={path:'Source.md'},document={defaultView:{closed:false}},root={},parent={},tree={},state={adapter:{},config:{}},vault={rootPath:'owned',readOnly:false,configDir:'.obsidian',adapter:{},getRoot:()=>root,getFileByPath:path=>path===file.path?file:null,getAdapterOwner:()=>state.adapter},configuration={getOwner:()=>state.config},workspace={isChangingFiles:false,isChangingLayout:false,canUseLeaf:()=>true,getLeafById:()=>leaf},app={vault,configuration,workspace,core:{busy:false},changingVault:false},leaf={id:'source',view,parent,isBusy:false,getRoot:()=>tree};
 workspace.activeLeaf=leaf;f.editor.getValue=f.text;Object.assign(view,{app,leaf,file,session:{},mode:'source',sourceEditing:true,editor:f.editor});Object.defineProperties(view,{isLoaded:{value:true},containerEl:{value:{isConnected:true,ownerDocument:document}}});return{...f,view,file,state,vault,configuration,workspace,app,leaf};
}
test('real formatting inventory adds Clear/Table and keeps existing link IDs in native selection-link rows',()=>{
 const f=ownerFixture(),menu=new MenuFixture();api.appendMarkdownFormattingMenu(menu,f.view,api.captureEditorMenuOwner(f.view));
 assert.equal(menu.row('Format').submenu.row('Clear formatting').icon,'eraser');assert.equal(menu.row('Table').icon,'table');
 assert.equal(menu.row('Add link').section,'selection-link');assert.equal(menu.row('Add external link').section,'selection-link');
 assert.equal(api.MARKDOWN_FORMAT_ACTIONS.find(action=>action.action==='heading-0').title,'Body');
 assert.equal(api.MARKDOWN_FORMAT_ACTIONS.find(action=>action.action==='internal-link').id,'editor:insert-wikilink');assert.equal(api.MARKDOWN_FORMAT_ACTIONS.find(action=>action.action==='external-link').id,'editor:insert-link');
});
test('a table marker without a registered exact cell capability cannot format the parent source',()=>{
 const f=ownerFixture(),menu=new MenuFixture();api.appendMarkdownFormattingMenu(menu,f.view,api.captureEditorMenuOwner(f.view),{tableCell:true});
 assert.equal(menu.groups.get('selection.paragraph').disabled,true);assert.equal(menu.groups.get('selection.insert').disabled,true);
 assert.equal(menu.row('Table').disabled,true);assert.equal(menu.row('Add link').disabled,true);const state=f.cm.state;
 assert.throws(()=>menu.row('Table').callback(),/table|available|changed/i);assert.equal(f.cm.state,state);
 assert.equal(menu.row('Format').submenu.row('Clear formatting').disabled,true);assert.throws(()=>menu.row('Format').submenu.row('Clear formatting').callback(),/table|changed/i);assert.equal(f.cm.state,state);
});
for(const role of['adapter-epoch','configuration-owner','configuration-directory'])test('held Clear/Table callbacks retire a same-root '+role+' change',()=>{
 for(const title of['Clear formatting','Table']){const f=ownerFixture(),menu=new MenuFixture();api.appendMarkdownFormattingMenu(menu,f.view,api.captureEditorMenuOwner(f.view));const state=f.cm.state;if(role==='adapter-epoch')f.state.adapter={};else if(role==='configuration-owner')f.state.config={};else f.vault.configDir='.other';const row=title==='Clear formatting'?menu.row('Format').submenu.row(title):menu.row(title);assert.throws(()=>row.callback(),/changed/i);assert.equal(f.cm.state,state)}
});

test('Clear command requires a selection while its native caret context-menu offer remains harmless',()=>{
 const f=ownerFixture();f.cm.dispatch({selection:EditorSelection.cursor(2)});let commands;f.app.commands={install(values){commands=values;return()=>{}}};api.registerEditorFormattingCommands(f.app);
 const clear=commands.find(command=>command.id==='editor:clear-formatting'),state=f.cm.state;assert.equal(clear.checkCallback(true),false);assert.equal(clear.checkCallback(false),false);assert.equal(f.cm.state,state);
 const menu=new MenuFixture();api.appendMarkdownFormattingMenu(menu,f.view,api.captureEditorMenuOwner(f.view));const root=menu.items.find(item=>item.submenu?.items.some(child=>child.title==='Clear formatting')),row=root.submenu.row('Clear formatting');assert.equal(row.disabled,false);row.callback();assert.equal(f.cm.state,state);
});

test('long malformed link/wiki prefixes still clear owned markers and retain exact one-step Undo',()=>{
 for(const[unit,remaining]of[['[](','('],['[][',''],['[[','']]){
  const count=8192,value=unit.repeat(count)+'\r\n**tail**',f=fixture(value);assert.equal(apply(f,'clear-formatting'),true);
  assert.equal(f.text(),remaining.repeat(count)+'\r\ntail');assert.equal(f.events.length,1);assert.equal(undoDepth(f.cm.state),1);assert.equal(undo(f.cm),true);assert.equal(f.text(),value);
 }
});

test('Clear consumes an already ready editor tree without calling full metadata parsing again',()=>{
 const f=fixture('**ready**');globalThis.__clearFullMetadataCalls=0;assert.equal(apply(f,'clear-formatting'),true);assert.equal(f.text(),'ready');assert.equal(globalThis.__clearFullMetadataCalls,0);delete globalThis.__clearFullMetadataCalls;
});

test('pending grammar leaves the exact document/selection/history unchanged and can clear after syntax-only readiness publication',()=>{
 const value='**line**\n\n'.repeat(700),realNow=Date.now;let clock=0,f;
 try{Date.now=()=>clock+=100;f=fixture(value,undefined,'\n',[],false);syntaxTree(f.cm.state)}finally{Date.now=realNow}
 const state=f.cm.state,document=state.doc,selection=state.selection;assert.equal(syntaxTreeAvailable(state,state.doc.length),false);assert.equal(apply(f,'clear-formatting'),false);assert.equal(f.cm.state,state);assert.equal(state.doc,document);assert.equal(state.selection,selection);assert.equal(undoDepth(state),0);assert.equal(f.events.length,0);
 assert.ok(ensureSyntaxTree(state,state.doc.length,1000));assert.equal(syntaxTreeAvailable(state,state.doc.length),true);f.cm.dispatch({});assert.notEqual(f.cm.state,state);assert.equal(f.cm.state.doc,document);assert.equal(f.cm.state.selection,selection);assert.equal(undoDepth(f.cm.state),0);assert.equal(f.events.length,1);assert.equal(f.events[0].docChanged,false);assert.equal(apply(f,'clear-formatting'),true);assert.equal(f.text(),'line\n\n'.repeat(700));assert.equal(undoDepth(f.cm.state),1);undo(f.cm);assert.equal(f.text(),value);
});


// Hermetic facts retain the selected native method+history island hashes, not
// private original code/bootstrap. These tests use real CM transactions/history
// and its actual dispatch(array) API with a declared final-publication port.
function actualBatchPort(f,afterPublish){
 const batches=[];f.cm.dispatchTransactions=(transactions,view)=>{assert.equal(view===f.cm,true);const initial=view.state;for(const transaction of transactions){assert.equal(transaction.startState===view.state,true);view.state=transaction.state;f.events.push(transaction)}const entry={count:transactions.length,initial,final:view.state,transactions,observedSelection:view.state.selection.toJSON()};batches.push(entry);afterPublish?.(entry)};
 f.cm.dispatch=EditorView.prototype.dispatch.bind(f.cm);return batches;
}
test('Table history facts retain exact native method/island identity and whole-range/main-index outcomes',()=>{
 assert.equal(native.tableHistoryReference.methodSha256,'f1be10c2f92a93a704fc9f7aa61f827ad60df856a73ad09a947b1af8bbacb4c6');
 assert.equal(native.tableHistoryReference.islandSha256,'048efc675372a7178c24df3dafaf269db64da0f8548432b95f600d21231d2307');
 assert.deepEqual(native.tableHistoryCases.map(row=>row.id),['empty','occupied','backward','multiple','nonzero-primary']);
});
test('public Table publishes one consecutive native-sequence batch, one Doc change and exact first Undo/Redo',()=>{
 for(const vector of native.tableHistoryCases){
  const f=fixture(vector.text,vector.ranges,'\n',[],true,vector.mainIndex??0),batches=actualBatchPort(f),before=f.cm.state;assert.equal(apply(f,'table'),true,vector.id);
  assert.equal(batches.length,1);assert.equal(batches[0].final===f.cm.state,true);
  assert.equal(f.events.filter(tr=>tr.docChanged).length,1);assert.equal(f.text(),vector.initial);assert.deepEqual(f.cm.state.selection.toJSON(),vector.initialSelection);assert.deepEqual(batches[0].observedSelection,vector.initialSelection);assert.equal(undoDepth(f.cm.state),1);
  assert.equal(undo(f.cm),true);assert.equal(f.text(),vector.undo);assert.deepEqual(f.cm.state.selection.toJSON(),vector.undoSelection);assert.equal(undoDepth(f.cm.state),0);
  assert.equal(redo(f.cm),true);assert.equal(f.text(),vector.redo);assert.deepEqual(f.cm.state.selection.toJSON(),vector.redoSelection);assert.equal(undoDepth(f.cm.state),1);assert.equal(before.doc.toString(),vector.text);
  assert.equal(batches[0].count,2);assert.equal(batches[0].transactions[0].docChanged,true);assert.equal(batches[0].transactions[1].docChanged,false);assert.equal(batches[0].transactions[1].startState===batches[0].transactions[0].state,true);
 }
});
test('Table refuses rejected or rewritten native change/selection preparation without publishing a partial document',()=>{
 for(const phase of['reject-change','rewrite-change','rewrite-same-text-change','reject-selection','rewrite-selection','drop-history']){
  const calls=[],f=fixture('alpha',[[2,2]],'\n',[EditorState.transactionFilter.of(tr=>{if(!tr.docChanged&&!tr.selection)return tr;calls.push({changed:tr.docChanged,selection:Boolean(tr.selection)});if(phase==='reject-change'&&tr.docChanged||phase==='reject-selection'&&!tr.docChanged&&tr.selection)return[];if(phase==='rewrite-change'&&tr.docChanged||phase==='rewrite-selection'&&!tr.docChanged&&tr.selection)return{changes:{from:0,insert:'foreign'},selection:{anchor:0}};if(phase==='rewrite-same-text-change'&&tr.docChanged)return{changes:{from:0,to:tr.startState.doc.length,insert:tr.newDoc},annotations:tr.annotations};if(phase==='drop-history')return{changes:tr.changes,selection:tr.selection,annotations:Transaction.addToHistory.of(false)};return tr})]);
  const before=f.cm.state,batches=actualBatchPort(f);assert.equal(apply(f,'table'),false,phase);assert.equal(f.cm.state===before,true,phase);assert.equal(f.text(),'alpha');assert.equal(f.events.length,0);assert.equal(batches.length,0);assert.equal(undoDepth(f.cm.state),0);assert.ok(calls.length>0);
 }
});
test('Table respects preparation reentrancy and cannot restore a retired state or selection',()=>{
 let f,armed=false,replaced=false;f=fixture('alpha',[[2,2]],'\n',[EditorState.transactionFilter.of(tr=>{if(armed&&tr.docChanged&&!replaced){replaced=true;f.cm.state=f.cm.state.update({changes:{from:0,insert:'new owner '},selection:{anchor:0},filter:false}).state}return tr})]);armed=true;const batches=actualBatchPort(f);assert.throws(()=>apply(f,'table'),/changed while formatting/);assert.equal(replaced,true);assert.equal(f.text(),'new owner alpha');assert.equal(f.cm.state.selection.main.head,0);assert.equal(batches.length,0);
});
test('Table final-publication callback sees final cell state and its replacement selection is never overwritten',()=>{
 const vector=native.tableHistoryCases[0],f=fixture(vector.text,vector.ranges);let callbacks=0;const batches=actualBatchPort(f,entry=>{callbacks++;assert.equal(entry.final===f.cm.state,true);assert.deepEqual(entry.observedSelection,vector.initialSelection);f.cm.state=f.cm.state.update({selection:{anchor:0}}).state});assert.equal(apply(f,'table'),true);assert.equal(callbacks,1);assert.equal(batches.length,1);assert.equal(f.text(),vector.initial);assert.equal(f.cm.state.selection.main.head,0);assert.equal(f.events.filter(tr=>tr.docChanged).length,1);
});
