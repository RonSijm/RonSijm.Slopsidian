import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import vm from 'node:vm';
import { source, extract, sha, provenance } from '../settings-deletion-2026-12-30/native-source.mjs';
const root = new URL('../../', import.meta.url), output = new URL('./', import.meta.url);
const referenceDirectory = new URL('Docs/Engineering/BookmarkTargetContract/2026-12-30/reference/', root);
const records = JSON.parse(await readFile(new URL('report.json', referenceDirectory))).records;
const constructor = extract(source.lastIndexOf('function t(', 3022859));
assert.equal(constructor.at, 3019138); assert.equal(constructor.end, 3019431); assert.equal(sha(constructor.text), '38e4e7135024882d1b845994181bc898d3563350932f1075c96d4456d2f9a8af');
const functions = {};
for (const name of ['loadData', 'rebuildBookmarkCache', 'y', 'b', 'H2']) {
  const record = records.find(entry => entry.name === name), bytes = await readFile(new URL(record.file, referenceDirectory), 'utf8');
  const body = bytes.endsWith('\n') ? bytes.slice(0, -1) : bytes; assert.equal(sha(body), record.sha256); functions[name] = body;
}
const calls = [], context = vm.createContext({ Promise, FJ: Symbol('declared-private-parent'), e: function Base() {}, s3: { name: () => 'Bookmarks', desc: () => 'Declared localization port' }, wc(callback, milliseconds) { calls.push({ debounceMilliseconds: milliseconds }); return callback; } });
vm.runInContext(`${functions.y};${functions.b};${functions.H2};globalThis.NativeBookmarks=(${constructor.text});NativeBookmarks.prototype._onItemsChanged=function(){};globalThis.native=new NativeBookmarks();native.loadData=(${functions.loadData});native.rebuildBookmarkCache=(${functions.rebuildBookmarkCache});native.plugin={loadData:async()=>undefined};`, context);
const initial = vm.runInContext('({hasValidData:native.hasValidData,items:Array.isArray(native.items)?JSON.parse(JSON.stringify(native.items)):native.items})', context);
assert.equal(initial.hasValidData, false); assert.deepEqual(Array.from(initial.items), []);
const firstMissingResult = await vm.runInContext('native.loadData()', context);
assert.equal(firstMissingResult, true); assert.equal(context.native.hasValidData, false); assert.deepEqual(Array.from(context.native.items), []); assert.deepEqual(calls, [{ debounceMilliseconds: 20 }]);
const report = { status: 'passed', version: '1.12.7', provenance: provenance(), constructor: { at: constructor.at, end: constructor.end, offsetUnit: 'UTF-16 code units in UTF-8-decoded app.js', sha256: sha(constructor.text), file: 'bookmarks-api-initial-load-constructor.js' }, initial: { items: [], hasValidData: false }, firstUndefinedConfiguration: { result: firstMissingResult, items: [], hasValidData: false }, matchesCurrentHostTest: true, conclusion: 'Exact constructor establishes items=[]; first undefined plugin configuration therefore returns true. No missing-first result mismatch exists. Repeat-missing host/native retention difference remains explicitly documented.', declaredPorts: ['Base constructor returning no replacement object', 'Localized name/description', 'Debouncer records20ms without scheduling', '_onItemsChanged prototype binding (not executed)', 'Storage read returns undefined', 'Native compiler helpers/traversal executed exactly'], limits: 'No full native application/bootstrap/clock/physical I/O; no source/test edits while MAIN is frozen.' };
await writeFile(new URL('bookmarks-api-initial-load-constructor.js', output), constructor.text + '\n', { flag: 'wx' });
await writeFile(new URL('bookmarks-api-initial-load-clarification.json', output), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(report));
