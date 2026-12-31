import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const source = join(root, 'Docs/Engineering/FilesBatches/2026-12-30/');
const collectors = join(source, 'evidence/collectors');
const output = join(root, '.runtime/roadmap-next-2026-12-30/files-main');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
assert.equal(relative(root, output).replaceAll('\\', '/'), '.runtime/roadmap-next-2026-12-30/files-main');
await assert.rejects(lstat(output), error => error.code === 'ENOENT', 'Refuse an existing prepared directory');
const manifestBytes = await readFile(join(source, 'manifest.json'));
assert.equal(sha(manifestBytes), 'b1d2e3f776f9b2762bb4e8453481bab43e2d3be5319b3355e94bb9da44149ab7');
const sourceManifest = JSON.parse(manifestBytes), expected = new Map(sourceManifest.files.map(entry => [entry.path, entry]));
const cases = {
  'native-parity': { driver: 'parity-native-c3-retained.mjs', arguments: ['--mixed-copyto'], accepted: 'native-parity', detail: 'filesParity', minimumGroups: 4 },
  'opfs-parity': { driver: 'parity-opfs-c3.mjs', arguments: ['--mixed-copyto'], accepted: 'opfs-parity', detail: 'filesParity', minimumGroups: 4 },
  'readonly-parity': { driver: 'parity-readonly-c3-close.mjs', arguments: ['--mixed-copyto'], accepted: 'readonly-parity', detail: 'filesParity', minimumGroups: 3 },
  'native-copy': { driver: 'copyto-native-c2-current.mjs', arguments: ['--mixed-copyto'], accepted: 'native-copy', detail: 'mixedCopyTo', minimumGroups: 8 },
  'opfs-copy': { driver: 'copyto-opfs-c3.mjs', arguments: ['--mixed-copyto'], accepted: 'opfs-copy', detail: 'mixedCopyTo', minimumGroups: 8 },
  'readonly-copy': { driver: 'copyto-readonly-c2-current.mjs', arguments: ['--mixed-copyto'], accepted: 'readonly-copy', detail: 'mixedCopyTo', minimumGroups: 2 },
  'native-move': { driver: 'move-native-c3-retained.mjs', arguments: ['--file-move'], accepted: 'native-move', detail: 'fileMove', minimumGroups: 9 },
  'opfs-move': { driver: 'copyto-opfs-c3.mjs', arguments: ['--file-move'], accepted: 'opfs-move', detail: 'fileMove', minimumGroups: 9 },
  'readonly-move': { driver: 'move-readonly-c3-close.mjs', arguments: ['--file-move'], accepted: 'readonly-move', detail: 'fileMove', minimumGroups: 2 },
};
const entryPoints = [...new Set(Object.values(cases).map(value => value.driver))];
const helpers = ['actual-drag-source.mjs', 'files-parity-scenarios-v3.mjs', 'files-parity-scenarios-v4.mjs', 'files-visual-check.mjs', 'file-move-scenarios-retained-c3.mjs', 'mixed-copyto-scenarios-c2.mjs', 'mixed-copyto-product-c2.mjs', 'mixed-copyto-scenarios-c3.mjs', 'mixed-copyto-product-c3.mjs'];
const plan = [];
async function prepare(name, entry) {
  const original = await readFile(join(collectors, name)), receipt = expected.get('evidence/collectors/' + name);
  assert.ok(receipt, name); assert.equal(original.length, receipt.bytes); assert.equal(sha(original), receipt.sha256);
  let text = original.toString('utf8'); const transformations = [];
  function replace(before, after, required = true, count) {
    const positions = []; let at = 0;
    while ((at = text.indexOf(before, at)) !== -1) { positions.push(Buffer.byteLength(text.slice(0, at))); at += before.length; }
    if (required) assert.ok(positions.length, name + ': ' + before.slice(0, 100));
    if (count !== undefined) assert.equal(positions.length, count, name + ': replacement count');
    if (!positions.length) return;
    const beforeSha256 = sha(text); text = text.replaceAll(before, after);
    transformations.push({ before, after, utf8OffsetsInPriorRevision: positions, beforeSha256, afterSha256: sha(text) });
  }
  replace('../../tools/', '../../../tools/', false);
  if (entry) {
    replace('new URL("../../", import.meta.url)', 'new URL("../../../", import.meta.url)', true, 1);
    if (name.includes('native')) {
      const evidence = /^const evidence = (.+);$/m.exec(text); assert.ok(evidence, name);
      replace(evidence[0], 'const evidence = filesMainConfiguration.output;', true, 1);
      const executable = /^const executable = join\(root, "\.runtime\/package\/run-[^\"]+\/stage\/Slopsidian\/Slopsidian\.exe"\);$/m.exec(text); assert.ok(executable, name);
      replace(executable[0], 'const executable = join(filesMainConfiguration.packageWork, "stage/Slopsidian/Slopsidian.exe");', true, 1);
      replace('await mkdtemp(join(root, ".runtime", "smoke-vault-"))', 'await mkdtemp(join(evidence, "fixture-"))', true, 1);
      const sourceCheck = 'report.sourceFingerprint = await evaluate(\'document.querySelector("#core-settings-stash").dataset.coreVerificationSource\');';
      replace(sourceCheck, sourceCheck + '\n  assert.equal(report.sourceFingerprint, filesMainConfiguration.sourceFingerprint, "Native artifact must be the frozen MAIN candidate");', true, 1);
    } else {
      replace('const output = resolve(root, outputArguments[0]?.slice("--output=".length) || ".runtime/evidence");', 'const output = filesMainConfiguration.output;', true, 1);
      const published = /join\(root, "\.runtime\/files-batches-2026-12-30\/candidate-[23]\/published-web"\)/.exec(text); assert.ok(published, name);
      replace(published[0], 'filesMainConfiguration.webOutput', true, 1);
      const fixture = /await mkdtemp\(join\(root, "\.runtime\/(?:document-actions|settings)-web-fixture-"\)\)/.exec(text); assert.ok(fixture, name);
      replace(fixture[0], 'await mkdtemp(join(output, "fixture-"))', true, 1);
      if (name === 'copyto-readonly-c2-current.mjs') {
        const prior = 'try { await main.evaluate("app.settingsController.close()"); await errorAudit.flush(main.evaluate); return await main.evaluate(fixtureDrainScript()); }';
        replace(prior, 'try { await main.evaluate("app.settingsController.close()"); await errorAudit.flush(main.evaluate); const drain = await main.evaluate(fixtureDrainScript()); if (!drain.drained) return drain; await main.evaluate("slopsidian.prepareClose()"); assert.equal(await main.evaluate("app.changingVault"), true); await errorAudit.flush(main.evaluate); drain.preparedClose = true; return drain; }', true, 1);
      }
    }
    const prefix = 'import { filesMainConfiguration } from "./files-main-config.mjs";\n';
    transformations.push({ before: '', after: prefix, utf8OffsetsInPriorRevision: [0], beforeSha256: sha(text), afterSha256: sha(prefix + text), insertPrefix: true }); text = prefix + text;
  }
  plan.push({ name, original, bytes: Buffer.from(text), transformations });
}
for (const name of entryPoints) await prepare(name, true);
for (const name of helpers) await prepare(name, false);
const definitions = await readFile(join(source, 'evidence/reference/definitions.json')), definitionReceipt = expected.get('evidence/reference/definitions.json'); assert.equal(sha(definitions), definitionReceipt.sha256);
await mkdir(output);
for (const entry of plan) await writeFile(join(output, entry.name), entry.bytes, { flag: 'wx' });
await mkdir(join(output, 'reference-cases-2')); await writeFile(join(output, 'reference-cases-2/definitions.json'), definitions, { flag: 'wx' });
const portManifest = { schemaVersion: 1, status: 'prepared-not-executed', sourceFingerprint: '06f8e8d99bd38a1ffd35817bce57a093faf94b07f9c9e1288c9820da9882c0f3', sourceInputs: 1360, sourceArchiveSha256: '0450d0346d2656184d50ae744130b2a59f56b8b96a38beaad2a5b9ba3c3e3cde', originalManifest: relative(root, join(source, 'manifest.json')).replaceAll('\\', '/'), originalManifestSha256: sha(manifestBytes), cases, files: plan.map(entry => ({ path: entry.name, originalPath: relative(root, join(collectors, entry.name)).replaceAll('\\', '/'), originalBytes: entry.original.length, originalSha256: sha(entry.original), bytes: entry.bytes.length, sha256: sha(entry.bytes), transformations: entry.transformations })), retainedDefinition: { path: 'reference-cases-2/definitions.json', bytes: definitions.length, sha256: sha(definitions) }, limits: ['No application/build was launched during preparation.', 'All feature assertions, state/byte/error/normal10s-exit checks remain unchanged; readonly-copy additionally uses the established prepareClose-before-ack ordering.', 'The two accepted C2 copy cohorts retain their original C2 drivers/helpers and are explicitly labelled, with the final current MAIN assets selected through required configuration.', 'Frozen full current-source guard, explicit assets, output ownership and forced-hidden flags are collector guards, not claimed product changes.'] };
await writeFile(join(output, 'port-manifest.json'), JSON.stringify(portManifest, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ status: portManifest.status, directory: output, cases: Object.keys(cases).length, entryPoints: entryPoints.length, helpers: helpers.length, files: plan.length, manifestSha256: sha(JSON.stringify(portManifest, null, 2) + '\n') }));
