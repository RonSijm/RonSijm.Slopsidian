import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {build} from 'esbuild';
import {readFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {pathToFileURL} from 'node:url';
import {root} from './host.mjs';
import {EditorState,EditorSelection} from '@codemirror/state';
import {ensureSyntaxTree,syntaxTree,foldable} from '@codemirror/language';
import {markdownLanguage,insertNewlineContinueMarkup,deleteMarkupBackward} from '@codemirror/lang-markdown';
import {history,undo} from '@codemirror/commands';
import {TreeFragment,IterMode} from '@lezer/common';
const originalMarkdownParser=markdownLanguage.parser;
const native=JSON.parse(await readFile(new URL('./fixtures/editor-context-formatting-native.json',import.meta.url),'utf8'));
let temporary,api;
before(async()=>{await mkdir(join(root,'.runtime'),{recursive:true});temporary=await mkdtemp(join(root,'.runtime/wiki-scan-'));const output=join(temporary,'subject.mjs');await build({stdin:{contents:'export{parseMarkdown,wikiLinkMatches,markdownFormattingMetadata,markdownParseSource}from"./client/markdown";export{markdownSupport,logicalMarkdownInput}from"./client/editor-language";',resolveDir:root},outfile:output,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:[{name:'observe-actual-fenced-parser-input-without-substitution',setup(plugin){plugin.onLoad({filter:/[/\\]client[/\\]code-highlighting\.ts$/},async({path})=>{const contents=await readFile(path,'utf8'),entry='export function codeLanguageParser(info: string): Parser | null { return findLanguage(info)?.parser ?? null; }';assert.equal(contents.split(entry).length,2);return{loader:'ts',contents:'import{Parser as __ObservedParser}from"@lezer/common";\n'+contents.replace(entry,'export function codeLanguageParser(info: string): Parser | null { const parser=findLanguage(info)?.parser??null;if(!parser||!Array.isArray(globalThis.__markdownCodeInputs))return parser;return new class extends __ObservedParser{createParse(input,fragments,ranges){globalThis.__markdownCodeInputs.push({text:input.read(0,input.length),ranges});return parser.startParse(input,fragments,ranges)}} }')}})}}]});api=await import(pathToFileURL(output).href)});
after(async()=>{if(temporary){assert.match(relative(root,temporary).replaceAll('\\','/'),/^\.runtime\/wiki-scan-[^/]+$/);await rm(temporary,{recursive:true})}});
const matches=iterable=>[...iterable].map(match=>({values:[...match],index:match.index,input:match.input}));

test('monotonic wiki matching preserves every old expression match over an exhaustive punctuation/newline corpus',()=>{
 const alphabet=['[',']','!','a','\\','\r','\n'];let count=0;
 function check(value,remaining){assert.deepEqual(matches(api.wikiLinkMatches(value)),matches(value.matchAll(/(!?)\[\[([^\]\r\n]+)\]\]/g)),JSON.stringify(value));count++;if(remaining)for(const character of alphabet)check(value+character,remaining-1)}
 check('',6);assert.equal(count,137257);
 for(const value of['![[Target|Alias]] [[two]]','\\![[escaped]] \\[[escaped]]','[[]] [[ ]] [[a]no]] [[a[[b]]','[[λ😀#H|über]]\r\n![[A%2520]]','[[a]]![[b]]![[c]]'])assert.deepEqual(matches(api.wikiLinkMatches(value)),matches(value.matchAll(/(!?)\[\[([^\]\r\n]+)\]\]/g)));
});

test('unclosed, empty and broken wiki tails retain complete later physical-line matches and raw UTF-16 spans',()=>{
 const value='[['.repeat(32_768)+'\r\n[[]] ![[λ😀|Alias]] [[broken]later]] [[A%23B]]';
 const found=[...api.wikiLinkMatches(value)];assert.equal(found.length,2);
 assert.deepEqual(found.map(match=>[match[0],match[1],match[2]]),[['![[λ😀|Alias]]','!','λ😀|Alias'],['[[A%23B]]','','A%23B']]);
 for(const match of found)assert.equal(value.slice(match.index,match.index+match[0].length),match[0]);
});

test('metadata consumers preserve escaped/code/comment masks, embed grouping, aliases and exact source positions',()=>{
 const value='\\[[Escaped]] `[[Code]]` <!-- [[Comment]] -->\r\n![[Target#Heading|Alias]] [[Other%2520|λ😀]]';
 const cache=api.parseMarkdown(value);assert.equal(cache.embeds.length,1);assert.equal(cache.links.length,1);
 assert.equal(cache.embeds[0].link,'Target#Heading');assert.equal(cache.embeds[0].displayText,'Alias');assert.equal(cache.links[0].link,'Other%2520');assert.equal(cache.links[0].displayText,'λ😀');
 for(const link of[...cache.links,...cache.embeds])assert.equal(value.slice(link.position.start.offset,link.position.end.offset),link.original);
});

test('metadata still recognizes a valid wiki link after a long malformed prefix without changing the saved spelling',()=>{
 const value='[['.repeat(16_384)+'\n[[Target|Alias]]',cache=api.parseMarkdown(value);assert.equal(cache.links.length,1);const link=cache.links[0];assert.equal(link.original,'[[Target|Alias]]');assert.equal(link.link,'Target');assert.equal(link.position.start.offset,value.indexOf('\n')+1);assert.equal(value.slice(link.position.start.offset,link.position.end.offset),link.original);
});

const consumed=cache=>({
 wiki:[...cache.links,...cache.embeds].filter(link=>link.kind==='wiki').map(link=>link.position).sort((a,b)=>a.start.offset-b.start.offset),
 notes:cache.footnotes.map(note=>({position:note.position,labelPosition:note.labelPosition,inline:note.inline})),
 refs:cache.footnoteRefs.map(note=>note.position),tags:cache.tags.map(tag=>tag.position),frontmatterPosition:cache.frontmatterPosition,
});
test('formatting metadata from the actual current editor tree preserves every consumed field across native grammar, raw CR/CRLF, frontmatter, HTML and table masks',()=>{
 const extra=[
  '\uFEFF---\nfield: "[[Yaml]] #tag [^note]"\n---\n[[Body]] #real [^x]\n\n[^x]: body',
  '---\nfield: [broken\n---\n![[Body]] #real',
  '---\nfield: "[[Yaml]] #tag [^note]"\nnot closed',
  '[[Wiki|Alias]] [text](Target#Heading) [ref][label] #outside\n\n[label]: Other\n[^n]: body\n\nref [^n] ^[inline **bold**]',
  '<div>\n[[Raw]] #raw [^n]\n</div>\n\n[[Body]] #real [^n]\n\n[^n]: body',
  '<!-- [[Raw]] #raw [^n] -->\n\n`[[Code]] #code`\n\n```md\n[[Fence]] #fence\n```\n\n[[Body]] #real',
  '| H [^n] | [[Target]] |\n| --- | --- | \n| ^[inline **body**] | #cell |\n\n[^n]: definition',
  '> | H | B |\n> | --- | --- |\n> | ^[inline] | [[Target]] |\n\n#real',
  'one\rstandalone [[Target]] #tag\r[^n]: raw\n\nref [^n]',
  'before\n\n    [[Indented]] #code\n\n[^n]: start\n\n    continued [[Link]]\n\nref [^n]',
 ];
 const values=[...native.clearCases.map(vector=>vector.text),...extra,...extra.map(value=>value.replaceAll('\n','\r\n')),...extra.map(value=>value.replace(/\n/g,(_match,index)=>index%2?'\r\n':'\n'))];
 for(const value of values){const state=EditorState.create({doc:value,extensions:[EditorState.lineSeparator.of('\n'),api.markdownSupport]});assert.ok(ensureSyntaxTree(state,state.doc.length,1000));const tree=syntaxTree(state),actual=api.markdownFormattingMetadata(state.doc.toString(),tree),expected=api.parseMarkdown(state.doc.toString());assert.deepEqual(consumed(actual),consumed(expected),JSON.stringify(value));}
 assert.throws(()=>api.markdownFormattingMetadata('foreign text',syntaxTree(EditorState.create({extensions:api.markdownSupport}))),/complete document tree/);
});

function inputOf(value,lineChunks=false){return{length:value.length,lineChunks,read:(from,to)=>value.slice(from,to),chunk(from){if(from===value.length)return'';if(lineChunks){if(value[from]==='\n')return'\n';const end=value.indexOf('\n',from);return value.slice(from,end<0?value.length:end)}return value.slice(from,from+3)}}}
function outer(tree){const nodes=[];tree.iterate({mode:IterMode.IgnoreMounts,enter(node){nodes.push([node.name,node.from,node.to])}});return nodes}
function readyState(value){const state=EditorState.create({doc:value,extensions:[EditorState.lineSeparator.of('\n'),api.markdownSupport]});assert.ok(ensureSyntaxTree(state,state.doc.length,1000));return state}

test('logical Markdown input preserves every UTF-16 read/chunk boundary, bare CR and lineChunks while projecting only CR before LF',()=>{
 for(const value of['plain LF\nnext','bare\rCR','α😀\r\n\r\nβ\rnext\nlast\r','\r\n\r\n',''])for(const lineChunks of[true,false]){
  const raw=inputOf(value,lineChunks),input=api.logicalMarkdownInput(raw),expected=api.markdownParseSource(value);assert.equal(input.length,value.length);assert.equal(input.lineChunks,lineChunks);
  for(let from=0;from<=value.length;from++){for(let to=from;to<=value.length;to++)assert.equal(input.read(from,to),expected.slice(from,to));const chunk=input.chunk(from);assert.equal(chunk,expected.slice(from,from+raw.chunk(from).length));assert.equal(chunk.length,raw.chunk(from).length)}
  let joined='';for(let from=0;from<value.length;){const chunk=input.chunk(from);assert.ok(chunk.length>0);joined+=chunk;from+=chunk.length}assert.equal(joined,expected);
 }
});

test('configured current trees match logical-line outer grammar without changing shared language, facets or raw documents',()=>{
 assert.equal(markdownLanguage.parser,originalMarkdownParser);assert.equal(api.markdownSupport.language.data,markdownLanguage.data);assert.equal(api.markdownSupport.language.name,'markdown');
 const values=['<div>\r\nraw\r\n</div>\r\n\r\n## **Body**\r\n\r\n- [ ] task','\uFEFF---\r\nvalue: raw\r\n---\r\n\r\n# Heading','| A | B |\r\n| --- | --- | \r\n| one | two |','bare\rCR\n\n**tail**'];
 for(const value of values){const state=readyState(value),tree=syntaxTree(state),projected=api.markdownSupport.language.parser.parse(api.markdownParseSource(value));assert.deepEqual(outer(tree),outer(projected));assert.equal(state.doc.toString(),value);assert.deepEqual(state.languageDataAt('commentTokens',value.length),EditorState.create({doc:'body',extensions:markdownLanguage}).languageDataAt('commentTokens',0));}
});

test('incremental edits and nonzero parser ranges preserve the canonical outer tree at exact raw offsets',()=>{
 let state=readyState('prefix\n\n<div>\nraw\n</div>\n\n## Body\n\n**tail**');
 for(const insert of['\r','x','\r\n']){const from=state.doc.toString().indexOf('\n',8),transaction=state.update({changes:{from,insert}});state=transaction.state;assert.ok(ensureSyntaxTree(state,state.doc.length,1000));const value=state.doc.toString(),fresh=api.markdownSupport.language.parser.parse(value);assert.deepEqual(outer(syntaxTree(state)),outer(fresh));}
 const value=state.doc.toString(),normalized=api.markdownParseSource(value),ranges=[{from:8,to:value.length}],parser=api.markdownSupport.language.parser;
 const rawTree=parser.parse(inputOf(value),TreeFragment.addTree(parser.parse(value)),ranges),logicalTree=parser.parse(inputOf(normalized),TreeFragment.addTree(parser.parse(normalized)),ranges);assert.deepEqual(outer(rawTree),outer(logicalTree));
 const original='<div>\r\nraw\r\n</div>\r\n\r## Body\n\nend',boundary=original.indexOf('\r##')+1;let adjacent=readyState(original);
 for(const changes of[{from:boundary,insert:'\n'},{from:boundary,to:boundary+1,insert:''}]){
  adjacent=adjacent.update({changes}).state;assert.ok(ensureSyntaxTree(adjacent,adjacent.doc.length,1000));adjacent=adjacent.update({}).state;
  const expected=parser.parse(api.markdownParseSource(adjacent.doc.toString()));assert.deepEqual(outer(syntaxTree(adjacent)),outer(expected));
 }assert.equal(adjacent.doc.toString(),original);
});

test('mounted fenced JavaScript retains raw input, existing token spans and language facets while outer Markdown uses logical lines',()=>{
 const value='```js\r\nconst value = "a\\\r\nb";\r\nconst count = 1;\r\n```\r\n\r\n## Tail';globalThis.__markdownCodeInputs=[];const state=readyState(value),tree=syntaxTree(state),quote=value.indexOf('"a'),node=tree.resolveInner(quote+1,1),inputs=globalThis.__markdownCodeInputs;delete globalThis.__markdownCodeInputs;
 assert.ok(inputs.length>0);for(const input of inputs)assert.equal(input.text,value,'the actual mounted parser receives raw text, not the outer logical projection');
 assert.equal(node.name,'String');assert.equal(node.from,quote);assert.equal(value.slice(node.from,node.to),'"a\\\r\n');assert.equal(tree.resolveInner(value.indexOf('const count')+1,1).name,'const');assert.equal(state.doc.toString(),value);
 assert.ok(state.languageDataAt('commentTokens',quote).some(tokens=>tokens.line==='//'));assert.ok(outer(tree).some(([name,from])=>name==='ATXHeading2'&&from===value.indexOf('## Tail')));
});

test('real Markdown continuation and markup Backspace still recognize the configured language and retain single Undo',()=>{
 function view(value){const view={state:EditorState.create({doc:value,selection:EditorSelection.cursor(value.length),extensions:[api.markdownSupport,history()]})};view.dispatch=(...specs)=>{view.state=(specs[0]?.startState?specs[0]:view.state.update(...specs)).state};return view}
 for(const[value,expected]of[['- one','- one\n- '],['1. one','1. one\n2. '],['> one','> one\n> ']]){const target=view(value);assert.equal(insertNewlineContinueMarkup(target),true);assert.equal(target.state.sliceDoc(),expected);assert.equal(undo(target),true);assert.equal(target.state.sliceDoc(),value)}
 for(const value of['- ','> ']){const target=view(value);assert.equal(deleteMarkupBackward(target),true);assert.equal(target.state.sliceDoc(),'');assert.equal(undo(target),true);assert.equal(target.state.sliceDoc(),value)}
});

test('actual frontmatter and fenced-code fold properties remain available through the configured language',()=>{
 const state=readyState('---\nkey: value\n---\n\n```js\nconst a = 1;\n```'),front=foldable(state,0,state.doc.line(1).to),fence=foldable(state,state.doc.line(5).from,state.doc.line(5).to);
 assert.deepEqual(front,{from:state.doc.line(1).to,to:state.doc.line(3).from});assert.ok(fence);assert.ok(fence.from<=state.doc.line(6).from&&fence.to>=state.doc.line(6).to);
});
