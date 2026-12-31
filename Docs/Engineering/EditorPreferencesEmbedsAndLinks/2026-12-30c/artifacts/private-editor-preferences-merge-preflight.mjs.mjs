import assert from 'node:assert/strict';
import {readFile, writeFile, mkdir, lstat} from 'node:fs/promises';
import {resolve, join, dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const evidence = import.meta.dirname;
const target = resolve(evidence, '../..');
const main = resolve(target, '../..');
const packetPath = join(main, '.runtime/continuation-settings-2026-12-30c/.runtime/editor-preferences/candidate-1/delta.json');
const packetBytes = await readFile(packetPath);
const hash = value => createHash('sha256').update(value).digest('hex');
assert.equal(hash(packetBytes), '24632d9aaf7de5d9143c9bdc2c6caf08945bc8a95154c787b0344d1dcdff593f');
const packet = JSON.parse(packetBytes);
const stat = value => ({bytes:value.length, sha256:hash(value), normalizedSha256:hash(value.toString('utf8').replace(/\r\n/gu, '\n'))});
const optionalRead = async file => {try {assert.ok((await lstat(file)).isFile()); return await readFile(file);} catch(error) {if(error.code === 'ENOENT') return null; throw error;}};
await mkdir(join(evidence, 'preimages'));
const records = [];
for (const item of packet.changes) {
  assert.deepEqual(stat(await readFile(item.snapshot)), item.after, 'frozen snapshot ' + item.path);
  const baseline = await optionalRead(join(main, item.path));
  assert.deepEqual(baseline ? stat(baseline) : null, item.before, 'C4 baseline ' + item.path);
  const current = await optionalRead(join(target, item.path));
  if(current) {const output=join(evidence,'preimages',item.path); await mkdir(dirname(output),{recursive:true}); await writeFile(output,current,{flag:'wx'});}
  const observed = current ? stat(current) : null;
  const classification = JSON.stringify(observed) === JSON.stringify(item.before) ? 'matches-C4' : JSON.stringify(observed) === JSON.stringify(item.after) ? 'already-frozen-settings' : 'requires-merge';
  records.push({path:item.path,classification,before:observed,settingsBefore:item.before,settingsAfter:item.after});
}
const basesReceiptPath=join(main,'.runtime/roadmap-continuation-2026-12-30c/stage-bases-1/receipt.json');
const basesReceipt=JSON.parse(await readFile(basesReceiptPath));
const protectedPaths=[...basesReceipt.paths.map(item=>item.path),'client/markdown-context.ts','tests/markdown-context.test.mjs','client/link-context-menu.ts','client/editor-context-menu.ts','client/ui.ts'];
const protectedRecords=[];
for(const path of protectedPaths){const bytes=await readFile(join(target,path));protectedRecords.push({path,...stat(bytes)});}
const report={schemaVersion:1,status:'preimages-saved-no-source-writes',target,main,packet:{path:packetPath,bytes:packetBytes.length,sha256:hash(packetBytes)},targetCore:await coreVerificationInputs(target),mainCore:await coreVerificationInputs(main),records,protectedRecords};
await writeFile(join(evidence,'preflight.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,packet:report.packet,records,protectedCount:protectedRecords.length},null,2));
