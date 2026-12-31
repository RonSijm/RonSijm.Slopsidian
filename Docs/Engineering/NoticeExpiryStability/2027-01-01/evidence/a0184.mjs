import assert from 'node:assert/strict';
import {readFile,writeFile,stat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),name=process.argv[2]??'candidate-2',outputName=process.argv[3]??'runtime-hosts-1.json';assert.match(name,/^candidate-[1-9][0-9]*$/);assert.match(outputName,/^runtime-hosts-[1-9][0-9]*\.json$/);const candidate=join(import.meta.dirname,name),sourceManifest=join(candidate,'source.json'),source=JSON.parse(await readFile(sourceManifest,'utf8'));
assert.deepEqual(await coreVerificationInputs(root),source);
for(const name of ['preflight','builds']){const records=JSON.parse(await readFile(join(candidate,name+'-commands.json'),'utf8'));assert.equal(records.length,3);assert.ok(records.every(r=>r.exitCode===0&&r.signal===null&&r.sourceFingerprint===source.sourceFingerprint))}
const work=(await readFile(join(candidate,'package.log'),'utf8')).match(/^PACKAGE_WORK (.+)\r?$/m)?.[1]?.trim();assert.ok(work);
const native=join(work,'stage/Slopsidian/Slopsidian.exe'),web=join(candidate,'published-web');assert.ok((await stat(native)).isFile());assert.ok((await stat(join(web,'wwwroot/index.html'))).isFile());
assert.equal(JSON.parse(await readFile(join(web,'wwwroot/core-verification.json'),'utf8')).sourceFingerprint,source.sourceFingerprint);
const config={sourceManifest,fingerprint:source.sourceFingerprint,sourceInputs:source.sources.length,native,web,candidate,runtimeReady:true,phase:'Build and focused regression gates passed; full default '+name+' validation remains pending. Runtime acceptance and parent closure are separate.',policy:'Synthetic fixtures only, explicitly owned data directories, hidden/unfocused windows and strict normal teardown. No foreground OS input, clipboard, pickers, external delivery or security policy changes.'};
config.packageSourceRoot=JSON.parse(await readFile(join(import.meta.dirname,'build-source-environment.json'),'utf8')).cwd;
config.packageSourceScope='Exact candidate core and selected build inputs in a separate source directory; broader package fingerprint describes that subset. Main user package retention was never invoked.';
await writeFile(join(import.meta.dirname,outputName),JSON.stringify(config,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify(config));
