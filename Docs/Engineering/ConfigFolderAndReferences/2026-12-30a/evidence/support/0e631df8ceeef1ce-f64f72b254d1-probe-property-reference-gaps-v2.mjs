import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';

const root = resolve(import.meta.dirname, '../../..');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const built = await build({stdin: {contents: 'export {parseBaseExpression,BaseEvaluator,baseValueString} from "./client/bases-expression"; export {planBaseReferenceRewrite,rewriteBaseExpressionReferences} from "./client/bases-reference-rewrite";', resolveDir: root}, bundle: true, write: false, metafile: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent'});
const bundle = built.outputFiles[0].contents, bundlePath = join(import.meta.dirname, 'actual-reference-probe-v2.mjs');
await writeFile(bundlePath, bundle, {flag: 'wx'});
const inputBindings = await Promise.all(Object.keys(built.metafile.inputs).filter(path => path !== '<stdin>').map(async path => {const bytes = await readFile(resolve(root, path)); return {path, bytes: bytes.length, sha256: sha(bytes)};}));
const api = await import(pathToFileURL(bundlePath).href);
const change = {kind: 'property', from: 'score', to: 'points'};
const file = (path, properties) => ({path, name: path.split('/').at(-1), basename: path.split('/').at(-1).replace(/\.md$/, ''), extension: 'md', size: 20, ctime: 1, mtime: 1, properties, tags: [], links: []});
const evaluate = (source, properties, formulaDefinitions = {}) => {
  const row = file('Row.md', properties), target = file('Target.md', properties);
  const evaluator = new api.BaseEvaluator(row, row, new Map(Object.entries(formulaDefinitions).map(([name, expression]) => [name, api.parseBaseExpression(expression)])), new Map([[row.path, row], [target.path, target]]), {remaining: 1000000}, 1);
  return api.baseValueString(evaluator.evaluate(api.parseBaseExpression(source)));
};
const cases = [];
for (const sample of [
  {name: 'native hasProperty literal consumer', expression: 'file.hasProperty("score")', definitions: {}},
  {name: 'statically file-valued formula dependency', expression: 'formula.Target.properties.score', definitions: {Target: 'file("Target")'}}
]) {
  const definitions = {...sample.definitions, Result: sample.expression};
  const source = 'formulas:\n' + Object.entries(definitions).map(([name, expression]) => '  ' + name + ': ' + JSON.stringify(expression)).join('\n') + '\nviews: [{type: table, name: Main, order: [formula.Result]}]\n';
  const plan = api.planBaseReferenceRewrite(source, 'Main', change);
  const before = evaluate(sample.expression, {score: 7}, sample.definitions);
  const rewritten = api.rewriteBaseExpressionReferences(sample.expression, change, definitions).source;
  const after = evaluate(rewritten, {points: 7}, sample.definitions);
  cases.push({name: sample.name, expression: sample.expression, rewritten, before, after, preservedResult: before === after, completePlanChanged: plan.source !== source, source, afterSource: plan.source});
  assert.notEqual(before, after, 'This source-bound diagnostic records the actual unpreserved result; a future fix should intentionally supersede it.');
}
const result = {status: 'two-confirmed-source-reference-gaps', boundary: 'Actual parser/evaluator/source planner bundled read-only from current MAIN, synthetic BaseFile catalog/property-change port, no actual application/provider or storage writer; this diagnostic does not alter source or tests.', bundleSha256: sha(bundle), inputBindings, cases};
await writeFile(join(import.meta.dirname, 'property-reference-gaps-v2.json'), JSON.stringify(result, null, 2) + '\n', {flag: 'wx'});
console.log(JSON.stringify({status: result.status, cases: cases.map(({name, expression, rewritten, before, after, preservedResult, completePlanChanged}) => ({name, expression, rewritten, before, after, preservedResult, completePlanChanged}))}, null, 2));
