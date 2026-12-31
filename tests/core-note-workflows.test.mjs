import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {build} from 'esbuild';
import moment from 'moment';
import {parse as parseYaml} from 'yaml';
import {EditorState,EditorSelection} from '@codemirror/state';
import {history,undo,redo,undoDepth} from '@codemirror/commands';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {errorLogStub} from './error-log-stub.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));let directory,api;
before(async()=>{
 await mkdir(join(root,'.runtime'),{recursive:true});directory=await mkdtemp(join(root,'.runtime/core-note-workflows-'));
 await build({stdin:{contents:'export {CoreNotes,expandTemplate} from "./client/core-notes";export {Editor} from "./client/editor";export {TFile,TFolder} from "./client/vault";export {HostError} from "./client/contracts";export {templateParseCalls,resetTemplateParseCalls} from "core-template-yaml-observer";',resolveDir:root,loader:'ts'},outfile:join(directory,'api.mjs'),bundle:true,packages:'external',platform:'node',format:'esm',logLevel:'silent',plugins:[errorLogStub,{name:'declared-core-command-chrome-port',setup(builder){
  builder.onResolve({filter:/^\.\/(ui|dom|icons|ribbon-icons)$/},args=>args.importer.endsWith('core-notes.ts')?{path:args.path,namespace:'core-command-chrome'}:undefined);
  builder.onLoad({filter:/.*/,namespace:'core-command-chrome'},args=>({contents:args.path==='./ui'?'export class Notice { constructor(message){this.message=message;} }':args.path==='./dom'?'export const element=()=>({appendChild(){}});export const reportError=error=>{throw error;}':args.path==='./icons'?'export const iconButton=()=>({dataset:{},remove(){}});':'export const ensureRibbonIcon=()=>{};'}));
  builder.onResolve({filter:/^core-template-yaml-observer$/},()=>({path:'observer',namespace:'template-yaml-observer'}));
  builder.onResolve({filter:/^yaml$/},args=>args.namespace==='template-yaml-observer'?{path:'yaml',external:true}:args.importer.endsWith('core-notes.ts')?{path:'observer',namespace:'template-yaml-observer'}:undefined);
  builder.onLoad({filter:/.*/,namespace:'template-yaml-observer'},()=>({contents:'import {parseDocument as actual} from "yaml";export {isMap,visit} from "yaml";export const templateParseCalls=[];export const resetTemplateParseCalls=()=>{templateParseCalls.length=0;};export function parseDocument(text,...options){templateParseCalls.push({length:text.length});return actual(text,...options);}'}));
 }}]});api=await import(pathToFileURL(join(directory,'api.mjs')).href);
});
after(async()=>{if(directory){assert.match(relative(root,directory).replaceAll('\\','/'),/^\.runtime\/core-note-workflows-[^/]+$/);await rm(directory,{recursive:true});}});

// Actual Editor methods and CM state/history; View/vault/chrome ports and forwarding YAML call counter are declared.
function fixture({text='Alpha beta',readOnly=false,selection,extensions=[]}={}){
 const files=new Map(),folders=new Map(),disk=new Map(),calls=[],opened=[],created=[],hooks={};
 const options={'daily-notes':{folder:'Journal',format:'YYYY-MM-DD',template:''},templates:{folder:'Templates',dateFormat:'YYYY-MM-DD',timeFormat:'HH:mm'},'zk-prefixer':{folder:'',format:'YYYYMMDDHHmm',template:''},'random-note':{}};
 const enabled=new Set(Object.keys(options)),config={newFileLocation:'folder',newFileFolderPath:'Notes'};
 const vault={rootPath:'owned-root',readOnly,getFiles:()=>[...files.values()],getMarkdownFiles:()=>[...files.values()].filter(file=>file.extension==='md'),getAbstractFileByPath:path=>files.get(path)??folders.get(path)??null,getFileByPath:path=>files.get(path)??null,getFolderByPath:path=>folders.get(path)??null,getRoot:()=>folders.get('/'),getConfig:key=>config[key],
  async refresh(){calls.push('refresh');await hooks.refresh?.();},async read(file){calls.push('read');const content=disk.get(file.path);await hooks.read?.(file);return content;},
  async create(path,content){calls.push('create');await hooks.create?.(path);if(files.has(path)||folders.has(path))throw new api.HostError(409,'Exists');created.push({path,content,root:vault.rootPath});return add(path,content);}};
 const document={body:{isConnected:true},defaultView:{closed:false}};
 const app={vault,changingVault:false,core:{isEnabled:id=>enabled.has(id),state:id=>({settings:options[id]})},fileManager:{getNewFileParent:()=>folders.get(config.newFileFolderPath)??folders.get('/')},
  async saveAll(){calls.push('save');await hooks.save?.();},async openFile(path,mode){calls.push('open');opened.push({path,mode,root:vault.rootPath});await hooks.open?.();}};
 const workspace=app.workspace={activeLeaf:null,activeEditor:null,getActiveFile:()=>workspace.activeLeaf?.view.file??null};
 Object.defineProperty(app,'markdownView',{get:()=>workspace.activeLeaf.view});
 function add(path,content='existing') {const name=path.split('/').at(-1),extension=name.includes('.')?name.split('.').at(-1):'',file=Object.assign(Object.create(api.TFile.prototype),{vault,path,name,basename:extension?name.slice(0,-extension.length-1):name,extension,stat:{ctime:1,mtime:2,size:content.length}});files.set(path,file);disk.set(path,content);return file;}
 for(const path of ['/','Journal','Templates','Notes']){const folder=Object.assign(Object.create(api.TFolder.prototype),{vault,path,name:path,children:[]});folders.set(path,folder);if(path==='/')folders.set('',folder);}
 function view(path,content){const editor=Object.create(api.Editor.prototype),cm={state:EditorState.create({doc:content,selection,extensions:[history(),EditorState.allowMultipleSelections.of(true),EditorState.lineSeparator.of(content.includes('\r\n')?'\r\n':'\n'),EditorState.readOnly.of(readOnly),...extensions]}),dom:{isConnected:true,ownerDocument:document},root:document,focus(){calls.push('focus');},dispatch(spec){const transaction=spec?.startState?spec:cm.state.update(spec);cm.state=transaction.state;}};editor.cm=cm;const file=files.get(path)??add(path,content),session={document:{file,version:'v1'},text:content};return{app,editor,file,session,getMode:()=> 'source'};}
 const target=view('Target.md',text);workspace.activeLeaf={view:target,session:target.session};workspace.activeEditor=target;
 const commands=[];app.commands={install:values=>{commands.push(...values);return()=>{};},execute:async()=>{}};
 const core={register(_id,enable){enable();},run:action=>Promise.resolve().then(action)};
 const notes=new api.CoreNotes(app);notes.register(core);
 return{app,vault,options,enabled,config,files,folders,disk,calls,opened,created,hooks,target,notes,commands,add,view,document,
  async command(id){const command=commands.find(value=>value.id===id);assert.ok(command,id);if(command.editorCallback)return command.editorCallback(workspace.activeEditor.editor,workspace.activeEditor);if(command.callback)return command.callback();assert.equal(command.checkCallback(false),true);},
  async insert(template){const file=add('Templates/Chosen.md',template);return notes.insertTemplate(file);}};
}
async function clock(action){const old=moment.now,fixed=moment('2027-01-02T09:30:45').valueOf();moment.now=()=>fixed;try{return await action();}finally{moment.now=old;}}
function dailyTarget(f){f.files.delete('Target.md');f.target.file.path='Journal/2027-01-02.md';f.files.set(f.target.file.path,f.target.file);}

test('template substitutions match retained case-insensitivity, custom-format spaces and literal title dollars',()=>{
 const now=moment.parseZone('2027-01-02T00:15:00+14:00');
 assert.equal(api.expandTemplate('{{TITLE}}|{{Date: [YYYY] }}|{{time:}}|{{ date }}|{{unknown}}|{{title:bad}}|{{TITLE:}}','$& Ω',now),'$& Ω| YYYY |00:15|2027-01-02|{{unknown}}|{{title:bad}}|{{TITLE:}}');
});
test('current date inserts at the main backward-selection head, retains selected source and is one Undo',async()=>clock(async()=>{
 const f=fixture({text:'ABCD',selection:EditorSelection.range(3,1)});await f.command('templates:insert-current-date');assert.equal(f.target.editor.getValue(),'A2027-01-02BCD');assert.equal(f.target.editor.cm.state.selection.main.head,11);assert.equal(undoDepth(f.target.editor.cm.state),1);assert.equal(undo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),'ABCD');
}));
test('unique links transform every real CM selection, retaining inner selection orientation and main index',async()=>clock(async()=>{
 const f=fixture({selection:EditorSelection.create([EditorSelection.range(0,5),EditorSelection.range(10,6)],1)});await f.command('zk-prefixer:insert-unique-link');assert.equal(f.target.editor.getValue(),'[[202701020930 Alpha]] [[202701020930 beta]]');const state=f.target.editor.cm.state;assert.equal(state.selection.ranges.length,2);assert.equal(state.selection.mainIndex,1);assert.ok(state.selection.main.anchor>state.selection.main.head);for(const range of state.selection.ranges)assert.match(state.sliceDoc(range.from,range.to),/^202701020930 (Alpha|beta)$/);assert.equal(undo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),'Alpha beta');
}));
test('an empty unique link leaves the caret inside the closing brackets with an ordinary Undo',async()=>clock(async()=>{
 const f=fixture({text:'',selection:EditorSelection.cursor(0)});await f.command('zk-prefixer:insert-unique-link');assert.equal(f.target.editor.getValue(),'[[202701020930]]');assert.equal(f.target.editor.cm.state.selection.main.head,14);assert.equal(undo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),'');
}));
test('native unique collision advances minutes, keeps global prefix eligibility and refuses constant formats finitely',async()=>clock(async()=>{
 const f=fixture();f.add('Elsewhere/202701020930 occupied.md');assert.equal(f.notes.uniqueName(''), '202701020931');f.options['zk-prefixer'].format='[constant]';f.add('constant old.md');assert.throws(()=>f.notes.uniqueName(),/cannot produce/);
}));
test('unique creation honors the configured global new-note parent and exact template title without overwrites',async()=>clock(async()=>{
 const f=fixture();f.options['zk-prefixer'].template='Templates/Unique.md';f.add('Templates/Unique.md','{{TITLE}} Ω');await f.notes.createUnique();assert.deepEqual(f.created,[{path:'Notes/202701020930.md',content:'202701020930 Ω',root:'owned-root'}]);assert.equal(f.opened[0].path,'Notes/202701020930.md');
}));
for(const [name,mutate]of [['root',f=>{f.vault.rootPath='other-root';}],['settings',f=>{f.options['zk-prefixer'].folder='Journal';}],['module',f=>{f.enabled.delete('zk-prefixer');}]])test('unique held-template read refuses a changed '+name+' before any create/open',async()=>clock(async()=>{
 const f=fixture();f.options['zk-prefixer'].template='Templates/U.md';f.add('Templates/U.md','body');f.hooks.read=()=>mutate(f);await assert.rejects(f.notes.createUnique(),/changed|active|enabled/);assert.deepEqual(f.created,[]);assert.deepEqual(f.opened,[]);
}));
test('unique readonly refusal happens before save, refresh or creation',async()=>{
 const f=fixture({readOnly:true});await assert.rejects(f.notes.createUnique(),/read.only/i);assert.deepEqual(f.calls,[]);assert.deepEqual(f.created,[]);
});
test('readonly Random opens eligible cached Markdown including the active note, without write preparation',async()=>{
 const f=fixture({readOnly:true});const old=Math.random;Math.random=()=>0;try{await f.notes.openRandom();}finally{Math.random=old;}assert.equal(f.opened[0].path,'Target.md');assert.deepEqual(f.calls,['open']);
});
test('Random refuses a root change during save and never opens an old-root result',async()=>{
 const f=fixture();f.hooks.save=()=>{f.vault.rootPath='other';};await assert.rejects(f.notes.openRandom(),/changed/);assert.deepEqual(f.opened,[]);
});
test('readonly previous/next daily navigation uses cached dates, without save or refresh',async()=>{
 const f=fixture({readOnly:true});dailyTarget(f);f.add('Journal/2027-01-04.md');await f.notes.navigateDaily(1);assert.equal(f.opened[0].path,'Journal/2027-01-04.md');assert.deepEqual(f.calls,['open']);
});
for(const [name,mutate]of [['root',f=>{f.vault.rootPath='other';}],['settings',f=>{f.options['daily-notes'].format='YYYY';}],['active source',f=>{f.app.workspace.activeLeaf={view:f.view('Other.md','other')};}]])test('daily navigation refuses changed '+name+' during save',async()=>{
 const f=fixture();dailyTarget(f);f.add('Journal/2027-01-04.md');f.hooks.save=()=>mutate(f);await assert.rejects(f.notes.navigateDaily(1),/changed/);assert.deepEqual(f.opened,[]);
});
test('template insertion uses the captured real editor without forcing saves and preserves CRLF with one Undo',async()=>{
 const f=fixture({text:'Lead\r\nTarget',selection:EditorSelection.range(5,11)});await f.insert('Hi {{title}}\r\nΩ');assert.equal(f.target.editor.getValue(),'Lead\r\nHi Target\r\nΩ');assert.equal(f.calls.includes('save'),false);assert.equal(undo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),'Lead\r\nTarget');
});
for(const [name,mutate]of [['active editor',f=>{const other=f.view('Other.md','unrelated');f.app.workspace.activeLeaf={view:other,session:other.session};f.app.workspace.activeEditor=other;}],['selection',f=>{f.target.editor.cm.dispatch({selection:EditorSelection.cursor(0)});}],['source',f=>{f.target.editor.cm.dispatch({changes:{from:0,insert:'new '}});}],['settings',f=>{f.options.templates.dateFormat='YY';}],['module',f=>{f.enabled.delete('templates');}],['root',f=>{f.vault.rootPath='other';}],['realm',f=>{f.document.defaultView.closed=true;}]])test('held template refuses changed '+name+' without replay or retarget',async()=>{
 const f=fixture(),before=f.target.editor.getValue();f.hooks.read=()=>mutate(f);await assert.rejects(f.insert('INSERT'),/changed|active|available|closed/);if(name!=='source')assert.equal(f.target.editor.getValue(),before);if(name==='active editor')assert.equal(f.app.workspace.activeEditor.editor.getValue(),'unrelated');
});
test('template frontmatter outside cursor zero merges properties and inserts only the body in one reversible change',async()=>{
 const f=fixture({text:'---\r\ntags: [old]\r\nkeep: 9007199254740993 # precise\r\n---\r\nBody'});const original=f.target.editor.getValue();f.target.editor.cm.dispatch({selection:EditorSelection.cursor(f.target.editor.cm.state.doc.length)});await f.insert('---\n tags: [new]\n added: yes\n---\nTail Ω');const value=f.target.editor.getValue();assert.match(value,/tags:.*old/);assert.match(value,/new/);assert.match(value,/keep: 9007199254740993 # precise/);assert.match(value,/added: yes/);assert.ok(value.endsWith('BodyTail Ω'));assert.equal(value.match(/^---\r?$/gm).length,2);assert.equal(undo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),original);
});
test('invalid template properties refuse before either source or history changes',async()=>{
 const f=fixture({selection:EditorSelection.cursor(3)}),state=f.target.editor.cm.state;await assert.rejects(f.insert('---\nbad: [unterminated\n---\nbody'),/template|YAML|properties/i);assert.equal(f.target.editor.cm.state,state);
});
for(const ending of ['\n','\r\n'])test('cursor-zero template retains complete frontmatter/BOM in the target '+JSON.stringify(ending)+' line format',async()=>{
 const original='tail'+ending,f=fixture({text:original,selection:EditorSelection.cursor(0)}),template='\ufeff---\r\nunknown: [1, 2]\r\n---\r\nHead Ω\r\n';await f.insert(template);assert.equal(f.target.editor.getValue(),template.replaceAll('\r\n',ending)+original);assert.equal(undo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),original);
});
test('template maps/arrays/null follow retained native merge policy and one Undo/Redo restores exact sources',async()=>{
 const original='---\ntags: [old]\nmap:\n  keep: old\n  change: before\ntruthy: before\nzero: 0\n---\nBody';
 const f=fixture({text:original});f.target.editor.cm.dispatch({selection:EditorSelection.cursor(f.target.editor.cm.state.doc.length)});await f.insert('\ufeff---\ntags: [new, old]\nmap:\n  change: after\n  add: true\ntruthy: null\nzero: null\n---\nTail');const result=f.target.editor.getValue(),header=result.slice(4,result.indexOf('\n---',4));assert.deepEqual(parseYaml(header),{tags:['old','new'],map:{keep:'old',change:'after',add:true},truthy:'before',zero:null});assert.ok(result.endsWith('BodyTail'));assert.equal(undo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),original);assert.equal(f.target.editor.cm.state.selection.main.head,f.target.editor.cm.state.doc.length);assert.equal(redo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),result);
});
for(const literal of ['9007199254740993','0.123456789012345678901','1e-1000','.inf'])test('lossy incoming YAML number '+literal+' is refused without changing source/history',async()=>{
 const f=fixture({selection:EditorSelection.cursor(3)}),state=f.target.editor.cm.state;await assert.rejects(f.insert('---\nvalue: '+literal+'\n---\nbody'),/precision|properties/i);assert.equal(f.target.editor.cm.state,state);
});
test('valid decimal, exponent and safe hexadecimal template properties remain supported',async()=>{
 const f=fixture({selection:EditorSelection.cursor(3)});await f.insert('---\ndecimal: 1.25\nexponent: 1e3\nhex: 0x20\n---\nTail');assert.match(f.target.editor.getValue(),/decimal: 1.25/);assert.match(f.target.editor.getValue(),/exponent: 1000/);assert.match(f.target.editor.getValue(),/hex: 32/);
});
test('template file replacement during its read cannot hand an old selection to a newer file',async()=>{
 const f=fixture(),before=f.target.editor.getValue();f.hooks.read=file=>f.add(file.path,'replacement');await assert.rejects(f.insert('old body'),/template changed/i);assert.equal(f.target.editor.getValue(),before);
});
test('readonly template insertion refuses before a read/save and keeps exact state',async()=>{
 const f=fixture({readOnly:true}),state=f.target.editor.cm.state;await assert.rejects(f.insert('body'),/changed|available/);assert.deepEqual(f.calls,[]);assert.equal(f.target.editor.cm.state,state);
});
test('a same-text template filter rewrite is refused before publishing a broader change',async()=>{
 const filter=EditorState.transactionFilter.of(transaction=>transaction.docChanged?{changes:{from:0,to:transaction.startState.doc.length,insert:transaction.newDoc},selection:transaction.newSelection}:transaction);
 const f=fixture({selection:EditorSelection.cursor(2),extensions:[filter]}),state=f.target.editor.cm.state;await assert.rejects(f.insert('body'),/edit or owner changed/);assert.equal(f.target.editor.cm.state,state);
});
test('a template preparation filter cannot install a replacement owner then dispatch into the old editor',async()=>{
 let f;const filter=EditorState.transactionFilter.of(transaction=>{if(transaction.docChanged){const other=f.view('Replacement.md','new owner');f.app.workspace.activeLeaf={view:other,session:other.session};f.app.workspace.activeEditor=other;}return transaction;});f=fixture({extensions:[filter]});const old=f.target.editor.cm.state;await assert.rejects(f.insert('body'),/changed/);assert.equal(f.target.editor.cm.state,old);assert.equal(f.app.workspace.activeEditor.editor.getValue(),'new owner');
});
test('unique creation retries only create conflicts and preserves the winning existing file',async()=>clock(async()=>{
 const f=fixture();let first=true;f.hooks.create=path=>{if(first){first=false;f.add(path,'OTHER WRITER');}};await f.notes.createUnique();assert.equal(f.disk.get('Notes/202701020930.md'),'OTHER WRITER');assert.equal(f.created.length,1);assert.equal(f.created[0].path,'Notes/202701020931.md');assert.equal(f.opened[0].path,f.created[0].path);
}));
test('an acknowledged unique create survives module retirement without replay or opening another owner',async()=>clock(async()=>{
 const f=fixture();f.hooks.create=()=>f.enabled.delete('zk-prefixer');await assert.rejects(f.notes.createUnique(),/changed/);assert.equal(f.created.length,1);assert.equal(f.disk.get(f.created[0].path),'');assert.equal(f.opened.length,0);assert.equal(f.calls.filter(call=>call==='create').length,1);
}));
test('Random eligibility excludes attachments but keeps the active Markdown note and refuses a disappeared sample',async()=>{
 const f=fixture({readOnly:true});f.add('Image.png','bytes');const second=f.add('Other.md','other');const old=Math.random;Math.random=()=>{f.files.delete(second.path);return .99;};try{await assert.rejects(f.notes.openRandom(),/changed/);}finally{Math.random=old;}assert.deepEqual(f.opened,[]);assert.deepEqual(f.calls,[]);
});
test('configured Templates formats retain leading/trailing spaces through commands and template defaults',async()=>clock(async()=>{
 const f=fixture({text:'ABCD',selection:EditorSelection.range(3,1)});f.options.templates.dateFormat=' YYYY ';f.options.templates.timeFormat=' HH:mm ';await f.command('templates:insert-current-date');assert.equal(f.target.editor.getValue(),'A 2027 BCD');assert.equal(undo(f.target.editor.cm),true);await f.command('templates:insert-current-time');assert.equal(f.target.editor.getValue(),'A 09:30 BCD');const g=fixture({text:'',selection:EditorSelection.cursor(0)});g.options.templates.dateFormat=' YYYY ';g.options.templates.timeFormat=' HH:mm ';await g.insert('{{date}}|{{time}}');assert.equal(g.target.editor.getValue(),' 2027 | 09:30 ');
}));
for(const [kind,text]of [['ASCII','#'+'x'.repeat(262_144)],['UTF8','#'+'Ω'.repeat(131_072)]])test('oversized '+kind+' frontmatter refuses before YAML work or source/history publication',async()=>{
 const f=fixture({selection:EditorSelection.cursor(2)}),state=f.target.editor.cm.state;api.resetTemplateParseCalls();await assert.rejects(f.insert('---\n'+text+'\n---\nbody'),/256 KiB/);assert.deepEqual(api.templateParseCalls,[]);assert.equal(f.target.editor.cm.state,state);
});
test('the property-size limit leaves ordinary large template bodies usable with exact Undo',async()=>{
 const f=fixture({selection:EditorSelection.cursor(2)}),original=f.target.editor.getValue(),body='Ω'.repeat(140_000);api.resetTemplateParseCalls();await f.insert('---\nvalue: 1\n---\n'+body);const result=f.target.editor.getValue();assert.deepEqual(api.templateParseCalls,[{length:9}]);assert.ok(result.startsWith('---\nvalue: 1\n---\n'));assert.ok(result.endsWith('Al'+body+'pha beta'));assert.equal(undo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),original);
});
for(const [direction,selection]of [['forward',EditorSelection.range(0,6)],['backward',EditorSelection.range(6,0)]])test('a '+direction+' selection beginning at zero keeps the whole template by native from rather than head',async()=>{
 const original='prefixTail',f=fixture({text:original,selection}),before=f.target.editor.cm.state.selection,template='---\n# exact template header comment\nkey: [one, two]\n---\nBody Ω';api.resetTemplateParseCalls();await f.insert(template);assert.equal(f.target.editor.getValue(),template+'Tail');assert.deepEqual(api.templateParseCalls,[]);assert.equal(f.target.editor.cm.state.selection.main.head,template.length);assert.equal(undo(f.target.editor.cm),true);assert.equal(f.target.editor.getValue(),original);assert.equal(f.target.editor.cm.state.selection.eq(before,true),true);
});
