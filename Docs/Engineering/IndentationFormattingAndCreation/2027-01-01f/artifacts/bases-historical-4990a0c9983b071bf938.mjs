import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {join, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {performance} from 'node:perf_hooks';
import {build} from 'esbuild';
import {EditorState, EditorSelection} from '@codemirror/state';
import {ensureSyntaxTree} from '@codemirror/language';

const out=dirname(fileURLToPath(import.meta.url));
const root='D:/Source/RonSijm/RonSijm.Slopsidian/Code/.runtime/continuation-context-menus-2026-12-30d';
const require=createRequire(join(root,'package.json'));
const paths={context:join(root,'client/editor-formatting-context.ts'),metadata:join(root,'client/markdown.ts'),grammar:require.resolve('@lezer/markdown').replace(/index\.cjs$/, 'index.js'),language:require.resolve('@codemirror/lang-markdown').replace(/index\.cjs$/, 'index.js')};
const hash=raw=>createHash('sha256').update(raw).digest('hex');
const raw=Object.fromEntries(await Promise.all(Object.entries(paths).map(async([name,path])=>[name,await readFile(path)])));
const hashes=Object.fromEntries(Object.entries(raw).map(([name,value])=>[name,hash(value)]));
assert.equal(hashes.context,'13bd667c7ef5b5dd1b023a1507ca41deb52388b5168148f621af0993530da39c');
assert.equal(hashes.metadata,'18f443f626acfbc49d88df58f2c56c741aba714ecf53ce928b4d521103c6b94b');
let grammar=raw.grammar.toString('utf8');
function replaceOnce(source,needle,replacement){assert.equal(source.split(needle).length,2,needle);return source.replace(needle,replacement)}
grammar=replaceOnce(grammar,'function parseURL(text, start, offset) {','function parseURL(text, start, offset) { globalThis.__clearGrammarCounts.urlCalls++;');
grammar=replaceOnce(grammar,'for (let escaped = false; pos < text.length; pos++) {','for (let escaped = false; pos < text.length; pos++) { globalThis.__clearGrammarCounts.urlCharacters++;');
grammar=replaceOnce(grammar,'for (let j = 0; j < i; j++) {','for (let j = 0; j < i; j++) { globalThis.__clearGrammarCounts.priorParts++;');
let metadata=raw.metadata.toString('utf8');
metadata=replaceOnce(metadata,'const tree = markdownLanguage.parser.parse(source);','globalThis.__clearGrammarPhase("metadata:grammar:start"); const tree = markdownLanguage.parser.parse(source); globalThis.__clearGrammarPhase("metadata:grammar:done");');
metadata=replaceOnce(metadata,'export function parseMarkdown(content: string): CachedMetadata {','export function parseMarkdown(content: string): CachedMetadata { globalThis.__clearGrammarPhase("metadata:start");');
const bundle=join(out,'clear-grammar-phase-v2.bundle.mjs');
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
   const tree=ensureSyntaxTree(state,state.doc.length,1000);assert.ok(tree&&tree.length===state.doc.length);result.state=state;
  }else if(phase==='metadata'){api.parseMarkdown(text)}
  else{const spec=api.clearMarkdownFormatting(result.state);if(spec){const transaction=result.state.update(spec);assert.ok(transaction.newSelection.ranges.every(r=>r.from>=0&&r.to<=transaction.newDoc.length))}}
  result[phase]={milliseconds:performance.now()-started,counts:{...globalThis.__clearGrammarCounts},phases:[...phases]};
  process.stdout.write(JSON.stringify({phase:'finished',stage:phase,family,repeats,...result[phase]})+'\n');
 }
 delete result.state;cases.push(result);
}
for(const[name,path]of Object.entries(paths))assert.equal(hash(await readFile(path)),hashes[name]);
const result={status:'bounded-shared-grammar-phase-characterization',sources:Object.fromEntries(Object.entries(paths).map(([name,path])=>[name,{path,sha256:hashes[name]}])),cases,method:'Actual current classifier/metadata/configured Markdown grammar, with only counters in installed parseURL/prior-parts loop and phase markers in metadata in an in-memory bundle. No source or installed package writes. Inputs128..4096 only; no near-cap probe.',limits:['Does not identify the exact phase of prior unphased interrupted run.','Counts demonstrate repeated-suffix work in the installed shared grammar, separately from fixed Clear matching passes.','Local timings are diagnostic only. No UI, original oracle, broad benchmark, test or host run.']};
await writeFile(join(out,'clear-grammar-phase-review-v2.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});
process.stdout.write(JSON.stringify({status:result.status,cases:cases.length,sha256:hash(await readFile(join(out,'clear-grammar-phase-review-v2.json')))})+'\n');
