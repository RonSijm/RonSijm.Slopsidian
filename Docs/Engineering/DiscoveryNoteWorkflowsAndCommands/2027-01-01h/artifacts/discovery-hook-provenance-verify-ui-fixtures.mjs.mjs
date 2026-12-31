import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join,resolve} from 'node:path';
import {inputs,rankingPaths,wordText,wordBody,outlineText,movedOutlineText,namespace} from './ui-fixtures.mjs';
import ranking from './ui-ranking-reference.json' with {type:'json'};
const root=resolve(import.meta.dirname,'../../..'),require=createRequire(join(root,'package.json')),{build}=require('esbuild');
const result=await build({stdin:{contents:'export {parseMarkdown,allTags,countWords} from "./client/markdown"; export {countTagOccurrences} from "./client/tags-pane-model"; export {rankSwitcherItems} from "./client/quick-switcher-model"; export {planOutlineMove} from "./client/outline-reorder";',resolveDir:join(import.meta.dirname,'source')},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',logLevel:'silent'});
const mod={exports:{}};new Function('module','exports','require',result.outputFiles[0].text)(mod,mod.exports,require);const api=mod.exports;
const items=rankingPaths.map(path=>({id:path,path,name:path.split('/').at(-1).slice(0,-3),downranked:path.startsWith(namespace+'/Ignored/')}));
const expected=ranking.cases.map((row,index)=>({...row,index})).sort((a,b)=>b.match.score-a.match.score||a.index-b.index).slice(0,20);
const actual=api.rankSwitcherItems(items,ranking.query);assert.deepEqual(actual.map(row=>row.item.id),expected.map(row=>row.path));
for(const row of actual){const native=ranking.cases.find(item=>item.path===row.item.path);assert.equal(row.match.score,native.match.score);assert.deepEqual(row.match.matches,native.match.matches);}
const meta=api.parseMarkdown(wordText),body=wordText.slice(meta.frontmatterPosition.end.offset);assert.equal(body,wordBody);assert.equal(api.countWords(body),3);assert.equal(api.countWords('中文'),2);assert.equal(api.countWords('rock’n’roll'),1);
const docs=inputs.filter(([path])=>path.endsWith('.md')).map(([,text])=>{const cache=api.parseMarkdown(text),tags=api.allTags(cache),inline=cache.tags.length;return [...tags.slice(inline),...tags.slice(0,inline)]});
const tags=api.countTagOccurrences(docs);assert.equal(tags['#hdiscocase'],8);assert.equal(tags['#HDiscoCase/Child'],5);assert.equal(tags['#HDiscovery'],6207);
const headings=api.parseMarkdown(outlineText).headings;assert.equal(headings.length,3);assert.equal(api.planOutlineMove(outlineText,headings,0,2,'after','\r\n').text,movedOutlineText);
const report={status:'passed',actorStarted:false,scope:'Pure fixture/model schema dry check only; no application, rendered UI or provider acceptance',inputs:inputs.length,unique:new Set(inputs.map(([path])=>path)).size,bytes:inputs.reduce((n,[,text])=>n+Buffer.byteLength(text),0),nativeRankingRows:ranking.cases.length,acceptedLimit:actual.length,wordBody:{characters:body.length,words:3},exactTags:{'#hdiscocase':tags['#hdiscocase'],'#HDiscoCase/Child':tags['#HDiscoCase/Child'],'#HDiscovery':tags['#HDiscovery']},outlineMoveExact:true};
await writeFile(join(import.meta.dirname,'ui-fixture-dry-1.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(report));
