import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coreVerificationInputs } from '../../../tools/core-verification-inputs.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const campaign = join(root, '.runtime/roadmap-next-2026-12-30');
const prepared = fileURLToPath(new URL('./', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(await readFile(join(prepared, 'port-manifest.json')));
const caseName = process.env.SLOPSIDIAN_FILES_MAIN_CASE, target = manifest.cases[caseName];
assert.ok(target, 'Select one prepared Files case');
assert.deepEqual(process.argv.slice(2), target.arguments, 'Do not run unrelated modes of a retained collector');
assert.ok(!process.argv.includes('--smoke-foreground') && process.env.SLOPSIDIAN_SMOKE_FOREGROUND !== '1', 'Files MAIN acceptance must stay fully hidden');
process.env.SLOPSIDIAN_SMOKE_FOREGROUND = '0';
const inside = (parent, candidate) => { const path = relative(parent, candidate); assert.ok(path && !isAbsolute(path) && path !== '..' && !path.startsWith('..' + (process.platform === 'win32' ? '\\' : '/')), candidate + ' escaped the owned campaign'); return candidate; };
assert.ok(process.env.SLOPSIDIAN_FILES_MAIN_CONFIG, 'An explicit upcoming MAIN build configuration is required');
const configPath = inside(campaign, resolve(root, process.env.SLOPSIDIAN_FILES_MAIN_CONFIG));
const config = JSON.parse(await readFile(configPath));
assert.equal(config.schemaVersion, 1);
assert.equal(config.sourceFingerprint, manifest.sourceFingerprint);
assert.equal(config.sourceInputs, manifest.sourceInputs);
assert.equal(config.sourceArchiveSha256, manifest.sourceArchiveSha256);
const sourceArchive = inside(campaign, resolve(root, config.sourceArchive));
assert.equal(sha(await readFile(sourceArchive)), manifest.sourceArchiveSha256, 'The frozen MAIN source archive changed');
const current = await coreVerificationInputs(root);
assert.equal(current.sourceFingerprint, manifest.sourceFingerprint, 'MAIN must still equal the frozen combined candidate');
assert.equal(current.sources.length, manifest.sourceInputs);
process.env.SMOKE_SOURCE_FINGERPRINT = manifest.sourceFingerprint;
assert.ok(process.env.SLOPSIDIAN_FILES_MAIN_OUTPUT, 'A fresh owned case output is required');
const output = inside(join(prepared, 'runs'), resolve(root, process.env.SLOPSIDIAN_FILES_MAIN_OUTPUT));
await assert.rejects(lstat(output), error => error.code === 'ENOENT', 'Refuse an existing case output');
for (let parent = dirname(output); parent.startsWith(campaign); parent = dirname(parent)) {
  try { const info = await lstat(parent); assert.equal(info.isSymbolicLink(), false, parent + ' must not be a junction'); assert.ok(info.isDirectory(), parent); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (parent === campaign) break;
}
const native = caseName.startsWith('native-');
let packageWork = null, webOutput = null;
if (native) {
  assert.ok(typeof config.packageWork === 'string' && config.packageWork, 'Root must supply the terminal MAIN package work directory');
  packageWork = inside(join(root, '.runtime/package'), resolve(root, config.packageWork));
  assert.ok((await lstat(join(packageWork, 'stage/Slopsidian/Slopsidian.exe'))).isFile());
  const packageManifest = JSON.parse(await readFile(join(packageWork, 'out/release-manifest.json')));
  assert.equal(packageManifest.source.coreVerificationInputs, manifest.sourceFingerprint, 'Native package must contain the frozen MAIN source');
  assert.equal(packageManifest.sourceUnchangedDuringBuild, true);
} else {
  assert.ok(typeof config.webOutput === 'string' && config.webOutput, 'Root must supply the terminal MAIN published-web directory');
  webOutput = inside(campaign, resolve(root, config.webOutput));
  const core = JSON.parse(await readFile(join(webOutput, 'wwwroot/core-verification.json')));
  assert.equal(core.sourceFingerprint, manifest.sourceFingerprint, 'WASM must contain the frozen MAIN source');
}
await mkdir(dirname(output), { recursive: true });
export const filesMainConfiguration = Object.freeze({ caseName, sourceFingerprint: manifest.sourceFingerprint, sourceInputs: manifest.sourceInputs, sourceArchive, sourceArchiveSha256: manifest.sourceArchiveSha256, packageWork, webOutput, output, configPath });
