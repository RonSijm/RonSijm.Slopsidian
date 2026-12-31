import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const directory = fileURLToPath(new URL('./', import.meta.url)), root = fileURLToPath(new URL('../../../', import.meta.url));
const manifest = JSON.parse(await readFile(join(directory, 'port-manifest.json')));
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--describe') { console.log(JSON.stringify({ status: 'prepared-not-executed', source: manifest.sourceFingerprint, cases: manifest.cases }, null, 2)); process.exit(0); }
assert.equal(args.length, 3, 'Use --case=<name> --config=<owned JSON> --output=<fresh owned directory>');
const values = Object.fromEntries(args.map(value => { const match = /^--(case|config|output)=(.+)$/.exec(value); assert.ok(match, value); return [match[1], match[2]]; }));
assert.equal(Object.keys(values).length, 3); const target = manifest.cases[values.case]; assert.ok(target, 'Unknown prepared case');
assert.notEqual(process.env.SLOPSIDIAN_SMOKE_FOREGROUND, '1');
const output = resolve(root, values.output), scope = relative(join(directory, 'runs'), output);
assert.ok(scope && !isAbsolute(scope) && scope !== '..' && !scope.startsWith('../') && !scope.startsWith('..\\'));
await assert.rejects(lstat(output), error => error.code === 'ENOENT', 'Refuse an existing output');
const script = join(directory, target.driver), scriptBytes = await readFile(script), record = manifest.files.find(file => file.path === target.driver);
assert.equal(createHash('sha256').update(scriptBytes).digest('hex'), record.sha256, 'The prepared driver changed');
const startedAt = new Date().toISOString();
const child = spawn(process.execPath, [script, ...target.arguments], { cwd: root, windowsHide: true, stdio: 'inherit', env: { ...process.env, SLOPSIDIAN_SMOKE_FOREGROUND: '0', SLOPSIDIAN_FILES_MAIN_CASE: values.case, SLOPSIDIAN_FILES_MAIN_CONFIG: resolve(root, values.config), SLOPSIDIAN_FILES_MAIN_OUTPUT: output, SMOKE_SOURCE_FINGERPRINT: manifest.sourceFingerprint } });
const exit = await new Promise((ok, no) => { child.once('error', no); child.once('exit', (code, signal) => ok({ code, signal })); });
const receipt = { schemaVersion: 1, startedAt, finishedAt: new Date().toISOString(), case: values.case, driver: target.driver, driverSha256: record.sha256, config: resolve(root, values.config), output, sourceFingerprint: manifest.sourceFingerprint, minimumFeatureGroups: target.minimumGroups, detail: target.detail, exit, limits: 'Collector execution alone is not final acceptance; inspect all feature/source/bytes/error/hidden/normal-exit evidence.' };
try { if ((await lstat(output)).isDirectory()) await writeFile(join(output, 'files-main-execution.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' }); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
console.log(JSON.stringify(receipt)); process.exitCode = exit.code === 0 && exit.signal === null ? 0 : 1;
