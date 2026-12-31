import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = fileURLToPath(new URL('./', import.meta.url));
const sha = value => createHash('sha256').update(value).digest('hex');
const manifest = { scope: 'Explicit runtime driver ports only; no core/tools source changes. Original failed attempts retained. Existing compatibility interactions and strict assertions are unchanged.', files: [] };
for (const [file, name] of [['smoke.mjs','native'], ['document-actions-web-smoke.mjs','opfs'], ['settings-web-smoke.mjs','readonly']]) {
  const original = await readFile(join(root, 'tools', file), 'utf8');
  let text = original.replaceAll('from "./', 'from "../../tools/').replaceAll("from'./", "from'../../tools/").replaceAll('import("./', 'import("../../tools/').replaceAll("import('./", "import('../../tools/").replaceAll('import.meta.url)("./', 'import.meta.url)("../../tools/');
  const oldRoot = 'fileURLToPath(new URL("../", import.meta.url))';
  assert.equal(text.split(oldRoot).length, 2);
  text = text.replace(oldRoot, 'fileURLToPath(new URL("../../", import.meta.url))');
  const changes = ['Only import/root URLs adjusted for ignored runtime location.'];
  if (name === 'native') {
    assert.ok(text.includes(': [root, ...applicationArguments]'));
    text = text.replace(': [root, ...applicationArguments]', ': [join(root,"desktop","main.cjs"), ...applicationArguments]');
    text = text.replace('[root, ...inputEnvironmentArguments', '[join(root,"desktop","main.cjs"), ...inputEnvironmentArguments');
    const configLine = 'const fixtureApp = JSON.parse(fixtureAppBytes.toString("utf8").replace(/^\\ufeff/, ""));';
    assert.ok(text.includes(configLine));
    text = text.replace(configLine, configLine + '\nif (fileMoveOnly) fixtureApp.showUnsupportedFiles = true; // Declared mixed-binary fixture preference.');
    const oldEvidence = 'const evidence = join(root, ".runtime", "evidence");';
    assert.ok(text.includes(oldEvidence));
    text = text.replace(oldEvidence, 'const evidence = join(root, ".runtime/files-batches-2026-12-30/candidate-1/native-copyto-2");');
    changes.push('Explicit desktop/main.cjs entry avoids sibling files-batches.json module resolution; no app semantics changed.', 'Own unique evidence output.', 'Mixed fixture explicitly enables Show all file types before launch.');
  } else {
    const anchor = name === 'readonly' ? '  seeded = await mountCachedGitHub(' : '  if(fileMove){inputs.push(...Object.entries(FILE_MOVE_INPUTS));';
    assert.ok(text.includes(anchor));
    const explicit = '  if(fileMove){const config=inputs.find(([path])=>path===".obsidian/app.json");config[1]=JSON.stringify({...JSON.parse(config[1]),showUnsupportedFiles:true})+"\\n";} // Declared mixed-binary fixture preference.\n';
    text = text.replace(anchor, explicit + anchor);
    changes.push('Mixed fixture explicitly enables Show all file types before mounting (including immutable cache-only input).');
  }
  const note = { original: 'tools/' + file, originalSha256: sha(original), changes };
  text = '// Synthetic acceptance driver port. See compatibility-driver-manifest.json for exact declared changes.\n' + text;
  text = text.replace('  report.completedAt = new Date().toISOString();', '  report.workerFixturePort = ' + JSON.stringify(note) + ';\n  report.completedAt = new Date().toISOString();');
  const path = join(out, 'compatibility-' + name + '.mjs');
  await writeFile(path, text, { flag: 'wx' });
  manifest.files.push({ path, ...note, portSha256: sha(text) });
}
await writeFile(join(out, 'compatibility-driver-manifest.json'), JSON.stringify(manifest, null, 2), { flag: 'wx' });
console.log(JSON.stringify(manifest, null, 2));
