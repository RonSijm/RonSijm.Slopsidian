await (async function verifyGates() {
  const assert = (await import('node:assert/strict')).default;
  const {readFile} = await import('node:fs/promises');
  const {createHash} = await import('node:crypto');
  const {join, resolve} = await import('node:path');
  const dir = import.meta.dirname;
  const read = async path => JSON.parse(await readFile(path, 'utf8'));
  const sha = bytes => createHash('sha256').update(bytes).digest('hex');
  const manifest = await read(join(dir, 'manifest.json'));
  assert.equal(manifest.issue, 'Slopsidian-6rz.5.2.4');
  assert.equal(manifest.candidate, 'candidate-5');
  assert.equal(manifest.sourceFingerprint, 'a30d390eaed979d75d9599660e994cc8cee4634777cc9a158e7ae3461f3d852a');
  const basePath = resolve(dir, '../manifest.json');
  const base = await read(basePath);
  assert.equal(sha(await readFile(basePath)), manifest.baseManifestSha256);
  assert.equal(base.current.sourceFingerprint, manifest.sourceFingerprint);
  assert.equal(base.current.sourceInputs, 1335);
  assert.equal(new Set(manifest.files.map(entry => entry.path)).size, manifest.files.length);
  for (const entry of manifest.files) {
    assert.ok(!entry.path.includes('/') && !entry.path.includes('\\') && entry.path !== '..');
    const bytes = await readFile(join(dir, entry.path));
    assert.equal(bytes.length, entry.bytes, entry.path);
    assert.equal(sha(bytes), entry.sha256, entry.path);
  }
  const commands = await read(join(dir, 'checks-commands.json'));
  assert.deepEqual(commands.map(entry => entry.label), ['typecheck', 'debug-build', 'focused-tests', 'github-tests', 'default-tests']);
  assert.ok(commands.every(entry => entry.exitCode === 0));
  const builds = await read(join(dir, 'builds-commands.json'));
  assert.deepEqual(builds.map(entry => entry.label), ['package', 'publish-web', 'verify-web']);
  assert.ok(builds.every(entry => entry.exitCode === 0));
  for (const [file, expected] of Object.entries(manifest.counts)) {
    const log = await readFile(join(dir, file), 'utf8');
    for (const [key, value] of Object.entries(expected)) {
      const matches = [...log.matchAll(new RegExp('\\b' + key + ' (\\d+)\\r?$', 'gm'))];
      assert.equal(matches.length, 1, file + ' ' + key);
      assert.equal(Number(matches[0][1]), value, file + ' ' + key);
      assert.equal(value, key === 'tests' || key === 'pass' ? expected.tests : 0);
    }
  }
  assert.equal((await readFile(join(dir, 'typecheck.log'))).length, 0);
  assert.match(await readFile(join(dir, 'debug-build.log'), 'utf8'), /Build succeeded\./);
  assert.match(await readFile(join(dir, 'verify-web.log'), 'utf8'), /Verified standalone WASM/);
  const distinct = manifest.counts['default-tests.log'].tests + manifest.counts['github-tests.log'].tests;
  assert.equal(distinct, manifest.distinctDefaultAndGithubTests);
  assert.equal(manifest.counts['focused-tests.log'].tests, manifest.focusedOverlappingTests);
  console.log(JSON.stringify({status: 'verified', sourceFingerprint: manifest.sourceFingerprint, checkCommands: commands.length, buildCommands: builds.length, distinctDefaultAndGithubTests: distinct, focusedOverlappingTests: manifest.focusedOverlappingTests, files: manifest.files.length, scope: manifest.scope}));
})();
