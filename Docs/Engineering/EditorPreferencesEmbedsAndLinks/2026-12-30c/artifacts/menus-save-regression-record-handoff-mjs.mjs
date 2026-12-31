import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {readFile,copyFile,writeFile} from 'node:fs/promises';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';

const directory=dirname(fileURLToPath(import.meta.url));
const root=resolve(directory,'../..');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function record(path){
 const bytes=await readFile(path);
 return{path,bytes:bytes.length,sha256:hash(bytes),normalizedSha256:hash(bytes.toString('utf8').replaceAll('\r\n','\n'))};
}
const test=join(root,'tests/link-context-menu.test.mjs'),workspace=join(root,'client/workspace.ts');
assert.equal((await record(test)).sha256,'ccf79cf1a3755af6dac3a06979cf78e3a8ad9e66a516d715963d69039af0dfd0');
assert.equal((await record(workspace)).sha256,'4e3c4735cc12e0729e1457c659d2a4139d53289bbabf870440a0b30534d8e3cc');
assert.deepEqual(await readFile(test),await readFile(join(directory,'test-expanded.mjs')));
await copyFile(workspace,join(directory,'workspace-after.ts'),constants.COPYFILE_EXCL);
const artifacts={};
for(const name of['test-before.mjs','workspace-before.ts','link-context-before.ts','abbreviated-baseline.log','test-red-checkpoint.mjs','red-checkpoint.log','green-checkpoint.log','test-expanded.mjs','workspace-after.ts','green-expanded.log','record-handoff.mjs'])artifacts[name]=await record(join(directory,name));
const red=await readFile(join(directory,'red-checkpoint.log'),'utf8'),green=await readFile(join(directory,'green-checkpoint.log'),'utf8'),expanded=await readFile(join(directory,'green-expanded.log'),'utf8');
assert.match(red,/pass 1\r?\n.*fail 1/);
assert.match(red,/The startup navigation owner or its latest view request changed/);
assert.match(green,/pass 2\r?\n.*fail 0/);
assert.match(expanded,/tests 83\r?\n.*suites 0\r?\n.*pass 83\r?\n.*fail 0/);
const report={
 status:'verified-focused-regression',issue:'Slopsidian-v16.14.23',
 sourceEpochBefore:{sourceFingerprint:'61eacbf679be5bb13e4f8e4a4b5ca4acc68f0b34e737d9d98f93f6a96ed3f35a',sourceInputs:1403},
 changedPaths:[{path:'tests/link-context-menu.test.mjs',baseline:artifacts['test-before.mjs'],final:await record(test)}],
 parentOwnedProduction:{path:'client/workspace.ts',before:artifacts['workspace-before.ts'],after:artifacts['workspace-after.ts'],editedByThisChild:false},
 checks:[
  {id:'abbreviated-baseline',command:'node --test tests/link-context-menu.test.mjs',exitCode:0,tests:70,pass:70,fail:0,testRevision:'test-before.mjs',workspaceRevision:'workspace-before.ts',log:'abbreviated-baseline.log'},
  {id:'real-pipeline-red',command:'node --test --test-name-pattern="real Workspace pipeline" tests/link-context-menu.test.mjs',exitCode:1,tests:2,pass:1,fail:1,testRevision:'test-red-checkpoint.mjs',workspaceRevision:'workspace-before.ts',log:'red-checkpoint.log',failure:'The startup navigation owner or its latest view request changed.'},
  {id:'same-test-green',command:'node --test --test-name-pattern="real Workspace pipeline" tests/link-context-menu.test.mjs',exitCode:0,tests:2,pass:2,fail:0,testRevision:'test-red-checkpoint.mjs',workspaceRevision:'workspace-after.ts',log:'green-checkpoint.log'},
  {id:'expanded-green',command:'node --test tests/link-context-menu.test.mjs',exitCode:0,tests:83,pass:83,fail:0,cancelled:0,skipped:0,todo:0,testRevision:'test-expanded.mjs',workspaceRevision:'workspace-after.ts',log:'green-expanded.log'}
 ],
 realPipeline:['Workspace.applyLeafState','Workspace.setOpeningViewState','Workspace.loadMarkdownView','DocumentSession.save','DocumentSession.persist','CodeMirror EditorState/history'],
 declaredPorts:['owned storage read/write acknowledgement','Menu surface','loaded MarkdownView presentation/getState/getEphemeralState/setState-to-real-load rendering port','leaf header and app notification surfaces'],
 coverage:['clean same-pane control','dirty ordinary SaveGate receipt','join same in-flight actual save without duplicate writer','held document/selection/session/provider/config/adapter/root/saved-document retirement','foreign path/content host acknowledgement','acknowledged created note and saved draft are retained on refused navigation','unrelated dirty peer document/selection/history/session remain exact'],
 limitations:['focused Node regression only; actual final candidate UI replay pending parent build','no full DOM MarkdownView construction or full view replacement lifecycle claim','no MAIN, Git, tracker or runtime-host mutations by this child'],
 artifacts
};
await writeFile(join(directory,'handoff.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
process.stdout.write(JSON.stringify({status:report.status,tests:83,newTests:13,changedPaths:report.changedPaths.map(x=>({path:x.path,baselineSha256:x.baseline.sha256,baselineNormalizedSha256:x.baseline.normalizedSha256,sha256:x.final.sha256,normalizedSha256:x.final.normalizedSha256})),handoff:join(directory,'handoff.json')},null,2)+'\n');
