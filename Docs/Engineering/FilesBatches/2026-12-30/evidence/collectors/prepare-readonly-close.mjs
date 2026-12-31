import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const directory=fileURLToPath(new URL('./',import.meta.url)),sha=b=>createHash('sha256').update(b).digest('hex'),files=[];
for(const name of['parity','move']){
 const path=name==='parity'?'parity-readonly-c3.mjs':'copyto-readonly-c3.mjs',before=await readFile(join(directory,path),'utf8');let after=before;
 const prior='try { await main.evaluate("app.settingsController.close()"); await errorAudit.flush(main.evaluate); return await main.evaluate(fixtureDrainScript()); }';assert.ok(after.includes(prior));
 after=after.replace(prior,'try { await main.evaluate("app.settingsController.close()"); await errorAudit.flush(main.evaluate); const drain = await main.evaluate(fixtureDrainScript()); if (!drain.drained) return drain; await main.evaluate("slopsidian.prepareClose()"); assert.equal(await main.evaluate("app.changingVault"), true); await errorAudit.flush(main.evaluate); drain.preparedClose = true; return drain; }');
 const target=name+'-readonly-c3-close.mjs';await writeFile(join(directory,target),after,{flag:'wx'});files.push({path:target,originalSha256:sha(before),sha256:sha(after)});
}
await writeFile(join(directory,'readonly-close-manifest.json'),JSON.stringify({scope:'Approved existing hidden-session close preparation ordering; original failed C3 attempts retained. All functional, error, nonce-acknowledgement and strict10s normal-exit assertions unchanged.',files},null,2),{flag:'wx'});
