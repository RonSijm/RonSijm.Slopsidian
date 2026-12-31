import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const directory = fileURLToPath(new URL('./', import.meta.url)), root = fileURLToPath(new URL('../../../', import.meta.url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex'), manifest = JSON.parse(await readFile(join(directory, 'port-manifest.json')));
assert.equal(manifest.status, 'prepared-not-executed'); assert.equal(Object.keys(manifest.cases).length, 9);
let changes = 0, imports = 0;
for (const entry of manifest.files) {
  const before = await readFile(join(root, entry.originalPath)); assert.equal(sha(before), entry.originalSha256); assert.equal(before.length, entry.originalBytes);
  let text = before.toString('utf8');
  for (const change of entry.transformations) {
    assert.equal(sha(text), change.beforeSha256, entry.path);
    if (change.insertPrefix) { assert.deepEqual(change.utf8OffsetsInPriorRevision, [0]); text = change.after + text; }
    else {
      const positions = []; let at = 0;
      while ((at = text.indexOf(change.before, at)) !== -1) { positions.push(Buffer.byteLength(text.slice(0, at))); at += change.before.length; }
      assert.deepEqual(positions, change.utf8OffsetsInPriorRevision, entry.path); text = text.replaceAll(change.before, change.after);
    }
    assert.equal(sha(text), change.afterSha256); changes++;
  }
  const bytes = await readFile(join(directory, entry.path)); assert.equal(bytes.equals(Buffer.from(text)), true, entry.path); assert.equal(bytes.length, entry.bytes); assert.equal(sha(bytes), entry.sha256);
  for (const match of text.matchAll(/(?:from\s*|import\s*\(\s*)["'](\.[^"']+)["']/g)) {
    assert.ok((await lstat(resolve(dirname(join(directory, entry.path)), match[1]))).isFile(), entry.path + ': ' + match[1]); imports++;
  }
}
const definition = manifest.retainedDefinition, bytes = await readFile(join(directory, definition.path)); assert.equal(bytes.length, definition.bytes); assert.equal(sha(bytes), definition.sha256);
const syntax = [];
for (const path of [...manifest.files.map(file => file.path), 'files-main-config.mjs', 'run.mjs', 'verify-preparation.mjs']) {
  const checked = spawnSync(process.execPath, ['--check', join(directory, path)], { cwd: root, windowsHide: true, encoding: 'utf8' });
  assert.equal(checked.error, undefined, path); assert.equal(checked.status, 0, path + ': ' + checked.stderr); assert.equal(checked.signal, null); syntax.push(path);
}
const template = JSON.parse(await readFile(join(directory, 'config-template.json'))); assert.equal(template.sourceFingerprint, manifest.sourceFingerprint); assert.equal(template.sourceArchiveSha256, manifest.sourceArchiveSha256); assert.equal(template.packageWork, null); assert.equal(template.webOutput, null);
console.log(JSON.stringify({ status: 'prepared-static-verification-passed-no-hosts', sourceFingerprint: manifest.sourceFingerprint, cases: Object.keys(manifest.cases).length, exactReconstructedFiles: manifest.files.length, literalTransforms: changes, resolvedRelativeImports: imports, syntaxCheckedFiles: syntax.length, runtimeGroupsEstablishedOnMain: 0, pending: 'Root must supply terminal MAIN package/web targets and authorize execution.' }, null, 2));
