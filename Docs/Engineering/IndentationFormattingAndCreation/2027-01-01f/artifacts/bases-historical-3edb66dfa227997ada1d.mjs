import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {build} from 'esbuild';
import {EditorState, EditorSelection} from '@codemirror/state';
import {ensureSyntaxTree,syntaxTree,syntaxTreeAvailable} from '@codemirror/language';

const out=dirname(fileURLToPath(import.meta.url));
const root='D:/Source/RonSijm/RonSijm.Slopsidian/Code/.runtime/continuation-context-menus-2026-12-30d';
const require=createRequire(join(root,'package.json'));
const paths={context:join(root,'client/editor-formatting-context.ts'),metadata:join(root,'client/markdown.ts'),grammar:require.resolve('@lezer/markdown').replace(/index\.cjs$/, 'index.js'),language:require.resolve('@codemirror/lang-markdown').replace(/index\.cjs$/, 'index.js')};
const hash=raw=>createHash('sha256').update(raw).digest('hex');
assert.equal(hash(await readFile(join(root,'client/editor-language.ts'))),'77ab9abdadf7db7b96ca1772631c71505c2ff2ccb28edd329f5dd507e7c50cee');
const raw=Object.fromEntries(await Promise.all(Object.entries(paths).map(async([name,path])=>[name,await readFile(path)])));
const hashes=Object.fromEntries(Object.entries(raw).map(([name,value])=>[name,hash(value)]));
assert.equal(hashes.context,'5f84aeaf73d8fe1af57b730026624b85fb861ecd6496e8e823755ed716b7fd21');
assert.equal(hashes.metadata,'2ce5c005040da3e3da6bccc33378293775629e1e28b2a93cf523513c4fd7b250');
let grammar=raw.grammar.toString('utf8');
function replaceOnce(source,needle,replacement){assert.equal(source.split(needle).length,2,needle);return source.replace(needle,replacement)}
grammar=replaceOnce(grammar,'function parseURL(text, start, offset) {','function parseURL(text, start, offset) { globalThis.__clearGrammarCounts.urlCalls++;');
grammar=replaceOnce(grammar,'for (let escaped = false; pos < text.length; pos++) {','for (let escaped = false; pos < text.length; pos++) { globalThis.__clearGrammarCounts.urlCharacters++;');
grammar=replaceOnce(grammar,'for (let j = 0; j < i; j++) {','for (let j = 0; j < i; j++) { globalThis.__clearGrammarCounts.priorParts++;');
let metadata=raw.metadata.toString('utf8');
metadata=replaceOnce(metadata,'const tree = markdownLanguage.parser.parse(source);','globalThis.__clearGrammarPhase("metadata:grammar:start"); const tree = markdownLanguage.parser.parse(source); globalThis.__clearGrammarPhase("metadata:grammar:done");');
metadata=replaceOnce(metadata,'export function parseMarkdown(content: string): CachedMetadata {','export function parseMarkdown(content: string): CachedMetadata { globalThis.__clearGrammarPhase("metadata:start");');
const bundle=join(out,'clear-grammar-phase-v3.bundle.mjs');
await build({stdin:{contents:'export{clearMarkdownFormatting}from"./client/editor-formatting-context";export{parseMarkdown}from"./client/markdown";export{markdownSupport}from"./client/editor-language";',resolveDir:root},outfile:bundle,bundle:true,platform:'node',format:'esm',packages:'external',logLevel:'silent',plugins:[{name:'read-only-grammar-counter-and-metadata-phases',setup(plugin){
 plugin.onResolve({filter:/^@lezer\/markdown$/},()=>({path:paths.grammar,namespace:'bounded-grammar-review'}));
 plugin.onResolve({filter:/^@codemirror\/lang-markdown$/},()=>({path:paths.language,namespace:'bounded-language-review'}));
 plugin.onLoad({filter:/.*/,namespace:'bounded-grammar-review'},()=>({contents:grammar,loader:'js',resolveDir:dirname(paths.grammar)}));
 plugin.onLoad({filter:/.*/,namespace:'bounded-language-review'},()=>({contents:raw.language.toString('utf8'),loader:'js',resolveDir:dirname(paths.language)}));
 plugin.onLoad({filter:/[/\\]client[/\\]markdown\.ts$/},()=>({contents:metadata,loader:'ts'}));
}}]});
const api=await import(pathToFileURL(bundle).href),cases=[];
let phases=[];globalThis.__clearGrammarPhase=label=>phases.push({label,counts:{...globalThis.__clearGrammarCounts}});
const reset=()=>{globalThis.__clearGrammarCounts={urlCalls:0,urlCharacters:0,priorParts:0};phases=[]};
for(const family of['round','square','comment'])for(const repeats of[128,256,512,1024,2048,4096]){
 const text=(family==='round'?'[](':family==='square'?'[][':'<!--').repeat(repeats)+'\n**tail**';
 const result={family,repeats,characters:text.length};
 for(const phase of['ensure-tree','metadata','clear']){
  reset();process.stdout.write(JSON.stringify({phase:'starting',stage:phase,family,repeats,characters:text.length})+'\n');
  const started=performance.now();
  if(phase==='ensure-tree'){
   const state=EditorState.create({doc:text,selection:EditorSelection.single(0,text.length),extensions:api.markdownSupport});
   const tree=ensureSyntaxTree(state,state.doc.length,1000);assert.ok(tree&&tree.length===state.doc.length);result.state=state.update({}).state;assert.ok(syntaxTreeAvailable(result.state,result.state.doc.length));assert.equal(syntaxTree(result.state).length,result.state.doc.length);
  }else if(phase==='metadata'){api.parseMarkdown(text)}
  else{const spec=api.clearMarkdownFormatting(result.state);result.clearOnly={counts:{...globalThis.__clearGrammarCounts},phases:[...phases],hasCompletePublishedTree:syntaxTree(result.state).length===result.state.doc.length,plannedChange:Boolean(spec)};assert.deepEqual(result.clearOnly.counts,{urlCalls:0,urlCharacters:0,priorParts:0});assert.deepEqual(result.clearOnly.phases,[]);if(family!=='comment')assert.ok(spec,'nonempty bracket selection plus tail must produce an actual plan');if(spec){const transaction=result.state.update(spec);assert.ok(transaction.docChanged);assert.ok(transaction.newSelection.ranges.every(r=>r.from>=0&&r.to<=transaction.newDoc.length))}}
  result[phase]={milliseconds:performance.now()-started,counts:{...globalThis.__clearGrammarCounts},phases:[...phases]};
  process.stdout.write(JSON.stringify({phase:'finished',stage:phase,family,repeats,...result[phase]})+'\n');
 }
 delete result.state;cases.push(result);
}
for(const[name,path]of Object.entries(paths))assert.equal(hash(await readFile(path)),hashes[name]);
const result={status:'verified-zero-markdown-parser-work-inside-ready-clear',sources:Object.fromEntries(Object.entries(paths).map(([name,path])=>[name,{path,sha256:hashes[name]}])),cases,method:'Actual current Clear after real grammar completion and syntax-only publication. Counter-only installed grammar statements and parseMarkdown phase markers in an in-memory bundle. clearOnly is captured before ordinary state.update/next-document parsing, which remains separately counted. No source/package writes. Inputs128..4096 only; no near-cap probe.',limits:['Does not identify the exact phase of prior unphased interrupted run.','Initial ensure-tree and direct metadata phases still characterize pre-existing shared grammar cost; Clear itself must have zero parser counters and no parseMarkdown entry.','Local timings are diagnostic only. No UI, original oracle, broad benchmark, test or host run.']};
await writeFile(join(out,'clear-grammar-phase-review-v3.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
process.stdout.write(JSON.stringify({status:result.status,cases:cases.length,sha256:hash(await readFile(join(out,'clear-grammar-phase-review-v3.json')))})+'\n');
