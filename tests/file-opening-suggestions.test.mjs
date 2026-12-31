import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {root} from './host.mjs';
let temporary,api;
before(async()=>{temporary=await mkdtemp(join(root,'.runtime/opening-suggestions-tests-'));const path=join(temporary,'feature.mjs');await build({stdin:{contents:'export * from "./client/file-opening-suggestions";export {TFile,TFolder} from "./client/vault";',resolveDir:root},outfile:path,bundle:true,platform:'node',format:'esm',external:['electron'],banner:{js:'import {createRequire} from "node:module";const require=createRequire(import.meta.url);'},logLevel:'silent'});api=await import(pathToFileURL(path));});
after(async()=>{if(temporary){assert.equal(resolve(dirname(temporary)),resolve(root,'.runtime'));assert.match(temporary.slice(dirname(temporary).length+1),/^opening-suggestions-tests-[^\\/]+$/);await rm(temporary,{recursive:true})}});
const paths=['Notes/Home.md','Home.png','Home.md','Home Archive.md','Projects/Handbook.md','Notes/HouseMap.md','Custom/Home.xyz','Home.MD','AlphaBeta.md','Alpha Beta.md','ab.md','BetaAlpha.md'];
const file=path=>new api.TFile({}, {path,basename:path.split('/').at(-1).replace(/\.[^.]*$/,''),extension:path.includes('.')?path.slice(path.lastIndexOf('.')+1).toLowerCase():'',stat:{ctime:1,mtime:1,size:1}});
const corpus=()=>paths.map(file);
// These standard vectors were measured against the supplied original's exact
// matcher and xI factory. The test itself needs no proprietary artifact/cache.
for(const[query,indices]of [['',[0,1,2,3,4,5,6,7,8,9,10,11]],['Home',[2,7,1,3,0,6]],['Home.md',[2,7,0,3]],['Ho',[2,7,1,3,0,5,6,4]],['Hm',[2,7,1,3,0,6,11,5,8,9,4]],['AB',[10,8,4,9]],['alpha beta',[8,9]],['zz',[]],[' ',[]]])test(`opening file input preserves the measured native ordering for ${JSON.stringify(query)}`,()=>{
  const files=corpus(),folder=new api.TFolder({},'Home folder');assert.deepEqual(api.openingFileChoices([...files,folder],query).map(c=>files.indexOf(c.file)),indices);
});
test('suggestion admission stops at the first one hundred matching files before stable score sorting',()=>{
  const files=Array.from({length:100},(_,i)=>file('HomeBook'+i+'.md'));files.push(file('Home.md'));const choices=api.openingFileChoices(files,'Home');assert.equal(choices.length,100);assert.ok(!choices.some(c=>c.path==='Home.md'));assert.deepEqual(api.openingFileChoices(files,'').map(c=>c.file),files.slice(0,100));
});
test('registered-view support does not filter file choices and Markdown alone drops its final extension',()=>{
  const files=['NoExtension','Hidden.custom','Image.svg','Note.MD'].map(file);assert.deepEqual(api.openingFileChoices(files,'').map(c=>c.text),['NoExtension','Hidden.custom','Image.svg','Note']);
});
test('the token-first matcher preserves the observed internal range, equal scores and fuzzy fallback',()=>{
  assert.deepEqual(api.openingFileMatch('AB','AlphaBeta.md'),{matches:[[4,6]],score:-0.11520000000000001});assert.deepEqual(api.openingFileMatch('Home','Home.md'),api.openingFileMatch('Home','Home.MD'));assert.deepEqual(api.openingFileMatch('Hm','Home.md').matches,[[0,1],[2,3]]);assert.equal(api.openingFileMatch(' ','Home.md'),null);
});
function nodePort(text='',cls=''){return{ownText:text,children:[],classes:cls?[cls]:[],classList:{add(value){this.values??=[];this.values.push(value)}},dataset:{},get textContent(){return this.ownText+this.children.map(n=>n.textContent).join('')},set textContent(text){this.ownText=text;this.children=[]},append(...nodes){this.children.push(...nodes)},ownerDocument:{createTextNode:text=>nodePort(text),createElement:()=>nodePort()}}}
test('actual suggestion renderer clips native match ranges at the displayed Markdown path',()=>{
  const choice=api.openingFileChoices([file('Home.md')],'Home.md')[0],element=nodePort();api.OpeningFileSuggest.prototype.renderSuggestion.call({},choice,element);assert.equal(element.textContent,'Home');assert.equal(element.children.length,1,'A flex row receives one continuous filename title, not separately spaced text/highlight items');assert.equal(element.children[0].className,'suggestion-title');assert.equal(element.children[0].children.filter(n=>n.className==='suggestion-highlight').map(n=>n.textContent).join(''),'Home');assert.equal(element.dataset.openingFilePath,'Home.md');assert.ok(element.classList.values.includes('mod-nowrap'));
});
function selection(){const files=corpus(),input=new EventTarget(),events=[];input.value='Home';for(const name of ['input','change'])input.addEventListener(name,()=>events.push({name,value:input.value}));const receiver={app:{vault:{getFileByPath:path=>files.find(f=>f.path===path)}},input,owned:true,closed:0,isCurrent(){return this.owned},getValue(){return input.value},setValue(value){input.value=value},getSuggestions(query){return api.openingFileChoices(files,query)},close(){this.closed++}};return{files,input,events,receiver,choice:api.openingFileChoices(files,'Home')[0]}}
test('actual selection writes the measured path then dispatches input/change exactly once each and closes',()=>{
  const f=selection();api.OpeningFileSuggest.prototype.selectSuggestion.call(f.receiver,f.choice);assert.deepEqual(f.events,[{name:'input',value:'Home'},{name:'change',value:'Home'}]);assert.equal(f.receiver.closed,1);
});
for(const[reason,mutate]of [['retired owner',f=>f.receiver.owned=false],['replaced file',f=>f.files.splice(f.files.indexOf(f.choice.file),1,file(f.choice.path))],['renamed file',f=>f.choice.file.path='Renamed.md'],['newer query',f=>f.input.value='zz']])test(`retained file suggestion refuses a ${reason} before input/change`,()=>{
  const f=selection();mutate(f);api.OpeningFileSuggest.prototype.selectSuggestion.call(f.receiver,f.choice);assert.deepEqual(f.events,[]);assert.equal(f.receiver.closed,1);
});
