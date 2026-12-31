import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { build } from 'esbuild';
import { EditorState, EditorSelection } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';

const out = dirname(fileURLToPath(import.meta.url));
const target = 'D:/Source/RonSijm/RonSijm.Slopsidian/Code/.runtime/continuation-context-menus-2026-12-30d';
const sourcePath = join(target, 'client/editor-formatting-context.ts');
const original = await readFile(sourcePath, 'utf8');
const hash = value => createHash('sha256').update(value).digest('hex');
const sha256 = hash(await readFile(sourcePath));
assert.equal(sha256, '2f382667811a45aad6b1df99408e5a72e89be4f5a688da2c6fc7f1252132a93f');
const needle = 'for (; end < source.length && source[end] !== "\\n"; end++) {';
assert.equal(original.split(needle).length, 2);
const instrumented = original.replace(needle, needle + ' globalThis.__clearReviewCounts.linkVisits++;');
const bundle = join(out, 'clear-malformed-scan.bundle.mjs');
await build({
  stdin: { contents: 'export * from "./client/editor-formatting-context";export {markdownSupport} from "./client/editor-language";', resolveDir: target },
  outfile: bundle, bundle: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent',
  plugins: [{ name: 'review-counter-only-no-source-writes', setup(plugin) {
    plugin.onLoad({filter: /editor-formatting-context\.ts$/}, () => ({contents: instrumented, loader: 'ts'}));
  }}]
});
const api = await import(pathToFileURL(bundle).href);
const cases = [];
for (const [shape, unit] of [['unclosed-round', '[]('], ['unclosed-square', '[]['], ['unclosed-wiki', '[[']]) {
  for (const n of [128, 256, 512, 1024, 2048]) {
    const text = unit.repeat(n);
    const state = EditorState.create({doc: text, selection: EditorSelection.single(0, text.length), extensions: api.markdownSupport});
    const parseStart = performance.now();
    const tree = ensureSyntaxTree(state, state.doc.length, 1000);
    assert.ok(tree && tree.length === state.doc.length, 'real production grammar must finish before classifier probe');
    const parseMilliseconds = performance.now() - parseStart;
    globalThis.__clearReviewCounts = {linkVisits: 0};
    const start = performance.now();
    const spec = api.clearMarkdownFormatting(state);
    const milliseconds = performance.now() - start;
    const visits = globalThis.__clearReviewCounts.linkVisits;
    const result = spec ? state.update(spec) : null;
    if (shape === 'unclosed-round') assert.equal(visits, 3 * n * (n - 1) / 2);
    cases.push({shape, repeats: n, characters: text.length, parseMilliseconds, milliseconds, suffixScanVisits: visits,
      expectedRoundQuadraticVisits: shape === 'unclosed-round' ? 3 * n * (n - 1) / 2 : null,
      changed: Boolean(result?.docChanged), resultCharacters: result?.newDoc.length ?? text.length,
      validSelection: result ? result.newSelection.ranges.every(r => r.from >= 0 && r.to <= result.newDoc.length) : true});
  }
}
assert.equal(hash(await readFile(sourcePath)), sha256, 'review never changed worker source');
const result = {status: 'confirmed-quadratic-suffix-scan', source: {path: sourcePath, sha256},
  method: 'Actual production classifier/Markdown metadata and grammar, with one counter-only instrumentation in an in-memory bundle; source files are never mutated. Real parsing completed before each call. Timings are local diagnostic observations, not a performance budget.',
  counter: {exactNeedle: needle, insertedStatement: 'globalThis.__clearReviewCounts.linkVisits++;'},
  cases,
  conclusion: 'For [](.repeat(n), exact inner-loop work is 3*n*(n-1)/2; the 1MiB source cap still permits quadratic suffix work. Wiki timing is diagnostic only and does not isolate parser/regex cost.',
  limits: ['No original-app or UI runtime claim.', 'No hosts, tests, production files or dependencies changed.', 'This characterizes one concrete malformed-input path, not a broad parser/performance audit.']};
await writeFile(join(out, 'clear-malformed-scan-review.json'), JSON.stringify(result, null, 2) + '\n');
process.stdout.write(JSON.stringify({status: result.status, sourceSha256: sha256, cases: cases.map(({shape,repeats,characters,suffixScanVisits,milliseconds}) => ({shape,repeats,characters,suffixScanVisits,milliseconds}))}) + '\n');
