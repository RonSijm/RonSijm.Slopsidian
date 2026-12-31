import assert from 'node:assert/strict';
import {before,after,test} from 'node:test';
import {build} from 'esbuild';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));let folder,api;
before(async()=>{folder=await mkdtemp(join(root,'.runtime/navigation-fuzzy-tests-'));const output=join(folder,'feature.mjs');await build({entryPoints:[join(root,'client/navigation-fuzzy.ts')],outfile:output,bundle:true,platform:'node',format:'esm',logLevel:'silent'});api=await import(pathToFileURL(output));});
after(async()=>{if(folder)await rm(folder,{recursive:true});});
test('navigation scores and exact UTF16 ranges match the retained 1.15.1 pure matcher corpus',async()=>{
  const corpus=JSON.parse(await readFile(new URL('./fixtures/navigation-fuzzy-reference-1.15.1.json',import.meta.url),'utf8'));
  for(const vector of corpus.cases){const actual=api.prepareNavigationFuzzySearch(vector.query)(vector.text),label=JSON.stringify([vector.query,vector.text]);if(!vector.match){assert.equal(actual,null,label);continue;}assert.ok(actual,label);assert.deepEqual(actual.matches,vector.match.matches,label);assert.ok(Math.abs(actual.score-vector.match.score)<1e-12,label+' score '+actual.score+' vs '+vector.match.score);}
});
test('navigation matches remain detached and retain literal composed, expansion and surrogate source ranges',()=>{
  const search=api.prepareNavigationFuzzySearch('ss'),first=search('Straße');assert.deepEqual(first.matches,[[4,5]]);first.matches[0][0]=999;assert.deepEqual(search('Straße').matches,[[4,5]]);
  assert.deepEqual(api.prepareNavigationFuzzySearch('😀a')('😀abc').matches,[[0,3]]);assert.equal(api.prepareNavigationFuzzySearch('absent')('abc'),null);
});
