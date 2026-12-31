import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

const main = resolve('D:/Source/RonSijm/RonSijm.Slopsidian/Code');
const source = join(main, '.runtime/parallel-roadmap-2026-12-30c/files-batches/Docs/Engineering/FilesBatches/2026-12-30');
const destination = join(main, 'Docs/Engineering/FilesBatches/2026-12-30');
const receipt = join(main, '.runtime/roadmap-next-2026-12-30/promoted-files-copy-receipt.json');
const manifestSha256 = 'b1d2e3f776f9b2762bb4e8453481bab43e2d3be5319b3355e94bb9da44149ab7';
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const checkRelative = path => assert.ok(typeof path === 'string' && !isAbsolute(path) && !path.includes('\\') && path.split('/').every(part => part && part !== '.' && part !== '..'), path);
async function exists(path) { try { await lstat(path); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } }
async function inventory(root) {
  const paths = [];
  async function visit(path = '') {
    for (const entry of await readdir(join(root, path), { withFileTypes: true })) {
      const name = path ? path + '/' + entry.name : entry.name;
      checkRelative(name);
      const info = await lstat(join(root, name));
      assert.equal(info.isSymbolicLink(), false, name + ' must not be a link');
      if (info.isDirectory()) await visit(name);
      else { assert.ok(info.isFile(), name); paths.push(name); }
    }
  }
  await visit(); return paths.sort();
}
async function checkAncestors(path) {
  for (let current = path; current !== dirname(current); current = dirname(current)) {
    if (await exists(current)) {
      const info = await lstat(current);
      assert.ok(info.isDirectory(), current);
      assert.equal(info.isSymbolicLink(), false, current);
    }
    if (current === main) return;
  }
  throw Error('Destination ancestor escaped the MAIN checkout');
}

assert.equal(relative(main, destination).replaceAll('\\', '/'), 'Docs/Engineering/FilesBatches/2026-12-30');
assert.equal(await exists(destination), false, 'Refuse an existing destination');
assert.equal(await exists(receipt), false, 'Refuse overwriting a promotion receipt');
await checkAncestors(dirname(destination));
const manifestBytes = await readFile(join(source, 'manifest.json'));
assert.equal(sha256(manifestBytes), manifestSha256, 'Private evidence manifest changed');
const manifest = JSON.parse(manifestBytes);
const expected = new Map();
for (const entry of manifest.files) {
  checkRelative(entry.path); assert.equal(expected.has(entry.path), false, entry.path);
  expected.set(entry.path, entry);
}
assert.equal(expected.has('manifest.json'), false);
expected.set('manifest.json', { path: 'manifest.json', bytes: manifestBytes.length, sha256: manifestSha256 });
const expectedPaths = [...expected.keys()].sort();
assert.deepEqual(await inventory(source), expectedPaths, 'Unmanifested or missing private files');
const bytesByPath = new Map();
for (const path of expectedPaths) {
  const bytes = await readFile(join(source, path)), entry = expected.get(path);
  assert.equal(bytes.length, entry.bytes, path); assert.equal(sha256(bytes), entry.sha256, path);
  bytesByPath.set(path, bytes);
}
await mkdir(dirname(destination), { recursive: true });
await mkdir(destination);
for (const path of expectedPaths) {
  const target = join(destination, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytesByPath.get(path), { flag: 'wx' });
}
assert.deepEqual(await inventory(source), expectedPaths, 'Private inventory changed during promotion');
assert.deepEqual(await inventory(destination), expectedPaths, 'Destination inventory mismatch');
const files = [];
for (const path of expectedPaths) {
  const entry = expected.get(path), before = bytesByPath.get(path), after = await readFile(join(source, path)), copied = await readFile(join(destination, path));
  assert.equal(after.equals(before), true, 'Private bytes changed during promotion: ' + path);
  assert.equal(copied.equals(before), true, 'Promoted bytes differ: ' + path);
  files.push({ path, bytes: copied.length, privateSha256: sha256(after), promotedSha256: sha256(copied), expectedSha256: entry.sha256 });
}
const result = { status: 'passed', source, destination, manifestSha256, manifestArtifacts: manifest.files.length, promotedFiles: files.length, promotedBytes: files.reduce((total, file) => total + file.bytes, 0), screenshots: files.filter(file => file.path.startsWith('screenshots/')).map(file => ({ path: file.path, bytes: file.bytes, sha256: file.promotedSha256 })), files, limits: 'Unchanged private Files evidence promotion only; pending combined MAIN acceptance remains parent-owned.' };
await writeFile(receipt, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ ...result, files: undefined }, null, 2));
