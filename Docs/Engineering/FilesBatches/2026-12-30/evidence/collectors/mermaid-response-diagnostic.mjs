import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { root, startHost } from '../../tests/host.mjs';

const out = join(root, '.runtime/files-batches-2026-12-30/mermaid-response-diagnostic-1');
await mkdir(out, { recursive: false });
const source = JSON.parse(await readFile(join(root, '.runtime/files-batches-2026-12-30/candidate-1/source.json'), 'utf8'));
const results = [];
for (const consume of [false, true]) {
  const vault = join(out, consume ? 'consumed-vault' : 'unconsumed-vault');
  await mkdir(vault);
  const host = await startHost(vault);
  const row = { consume, pid: host.pid, endpoint: host.endpoint, reads: [] };
  results.push(row);
  const responses = [];
  try {
    for (const [path, readBody] of [['/', consume], ['/mermaid-frame.html', true], ['/js/mermaid-frame.js', consume]]) {
      const response = await host.request(path);
      responses.push(response);
      assert.equal(response.status, 200);
      const read = { path, status: response.status, advertisedBytes: response.headers.get('content-length'), bodyRead: readBody };
      if (readBody) { read.bytes = (await response.arrayBuffer()).byteLength; }
      row.reads.push(read);
    }
    const started = performance.now();
    try { await host.stop(); row.normalStop = true; }
    catch (error) { row.normalStop = false; row.error = { name: error.name, message: error.message, nativeHost: error.nativeHost }; }
    row.stopMilliseconds = performance.now() - started;
  } catch (error) {
    row.setupError = { name: error.name, message: error.message, nativeHost: error.nativeHost };
    try { await host.stop(); } catch (stopError) { row.stopError = { message: stopError.message, nativeHost: stopError.nativeHost }; }
  } finally {
    row.log = host.log();
    for (const response of responses) {
      if (!response.bodyUsed) {
        try { await response.body?.cancel(); } catch (error) { (row.afterStopBodyCleanupErrors ??= []).push(String(error)); }
      }
    }
    await writeFile(join(out, 'report.json'), JSON.stringify({ scope: 'Diagnostic only, not a passing full-suite replay. Strict original 5s owned-host stop, no timeout changes. Actual local native HTTP responses, preserved source.', sourceFingerprint: source.sourceFingerprint, results }, null, 2));
  }
}
assert.equal(results.find(row => row.consume)?.normalStop, true, 'Consuming all native asset responses must retain normal teardown.');
console.log(JSON.stringify(results.map(({ consume, normalStop, stopMilliseconds, error }) => ({ consume, normalStop, stopMilliseconds, forcedCleanup: error?.nativeHost?.forcedCleanup })), null, 2));
