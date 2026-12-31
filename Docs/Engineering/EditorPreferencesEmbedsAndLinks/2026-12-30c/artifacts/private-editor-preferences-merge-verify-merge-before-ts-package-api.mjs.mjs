import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {spawnSync} from 'node:child_process';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const require=createRequire(import.meta.url),ts=require('typescript');
const evidence=import.meta.dirname, preflight=JSON.parse(await readFile(join(evidence,'preflight.json'))), hash=value=>createHash('sha256').update(value).digest('hex');
const packetBytes=await readFile(preflight.packet.path);assert.equal(hash(packetBytes),preflight.packet.sha256);const packet=JSON.parse(packetBytes);
const record=value=>({bytes:value.length,sha256:hash(value),normalizedSha256:hash(value.toString('utf8').replace(/\r\n/gu,'\n'))});
const changes=[];
for(const item of packet.changes){const after=await readFile(join(preflight.target,item.path));const before=preflight.records.find(other=>other.path===item.path).before;if(!['client/workspace.ts','client/reading.ts'].includes(item.path))assert.deepEqual(record(after),item.after,item.path);changes.push({path:item.path,before,after:record(after),method:['client/workspace.ts','client/reading.ts'].includes(item.path)?'manual focused merge, Root source preserved':'exact frozen settings snapshot after C4 raw guard'});}
const protectedRecords=[];
for(const before of preflight.protectedRecords){const after=record(await readFile(join(preflight.target,before.path)));assert.deepEqual(after,{bytes:before.bytes,sha256:before.sha256,normalizedSha256:before.normalizedSha256},'untouched '+before.path);protectedRecords.push({path:before.path,...after});}
const sourceFile=(path,text)=>ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
const declaration=(source,name)=>{const node=source.statements.find(node=>node.name?.text===name);assert.ok(node,name);return node.getText(source);};
const member=(source,className,name)=>{const classNode=source.statements.find(node=>ts.isClassDeclaration(node)&&node.name?.text===className);assert.ok(classNode,className);const node=classNode.members.find(node=>node.name?.getText(source)===name);assert.ok(node,className+'.'+name);return node.getText(source);};
const workspaceBefore=await readFile(join(evidence,'preimages/client/workspace.ts'),'utf8'),workspaceAfter=await readFile(join(preflight.target,'client/workspace.ts'),'utf8'),oldWorkspace=sourceFile('workspace.ts',workspaceBefore),newWorkspace=sourceFile('workspace.ts',workspaceAfter);
const astPreserved=[];
for(const name of ['NavigationSaveReceipt','NavigationSaveTransition','NavigationOwnerGuard','OpeningViewGuard','DocumentSession']){const before=declaration(oldWorkspace,name),after=declaration(newWorkspace,name);assert.equal(after,before,name);astPreserved.push({name,bytes:Buffer.byteLength(after),sha256:hash(after)});}
for(const [className,name] of [['MarkdownView','revealLine'],...['openingViewGuards','openInLeaf','loadMarkdownView','setLeafState','applyLeafState','setOpeningViewState','handleLinkContextMenu','handleExternalLinkContextMenu'].map(name=>['Workspace',name])]){const before=member(oldWorkspace,className,name),after=member(newWorkspace,className,name);assert.equal(after,before,className+'.'+name);astPreserved.push({name:className+'.'+name,bytes:Buffer.byteLength(after),sha256:hash(after)});}
const readingBefore=await readFile(join(evidence,'preimages/client/reading.ts'),'utf8'),readingAfter=await readFile(join(preflight.target,'client/reading.ts'),'utf8');
const sourceContext=workspaceBefore.slice(workspaceBefore.indexOf('    this.registerDomEvent(this.sourceEl, "contextmenu"'),workspaceBefore.indexOf('    for (const reference of [',workspaceBefore.indexOf('    this.registerDomEvent(this.sourceEl, "contextmenu"')));
assert.ok(sourceContext.length>500&&workspaceAfter.includes(sourceContext),'exact Root source context binding');
const contextStart=readingBefore.indexOf('      const showLinkMenu = '),contextEnd=readingBefore.indexOf('      this.noteLinkDrags.add(bindPropertyNoteDragSource',contextStart),readingContext=readingBefore.slice(contextStart,contextEnd);
assert.ok(readingContext.length>1500&&readingAfter.includes(readingContext),'exact Root Reading context listeners/source guards');
assert.ok(readingAfter.includes('    for (const menu of this.linkMenus) { menu.hide(); } this.linkMenus.clear();'));
const patches=[];
for(const path of ['client/workspace.ts','client/reading.ts']){const result=spawnSync('git',['diff','--no-index','--',join(evidence,'preimages',path),join(preflight.target,path)],{cwd:preflight.target,windowsHide:true,encoding:'utf8'});assert.equal(result.status,1);const output=path.replaceAll('/','-')+'.merge.diff';await writeFile(join(evidence,output),result.stdout,{flag:'wx'});patches.push({path,patch:output,sha256:hash(result.stdout),bytes:Buffer.byteLength(result.stdout),command:'git diff --no-index (read only)'});}
const mainCore=await coreVerificationInputs(preflight.main);assert.deepEqual(mainCore,preflight.mainCore,'MAIN source unchanged');
const targetCore=await coreVerificationInputs(preflight.target);
const report={schemaVersion:1,status:'verified-private-merge',issue:packet.child,target:preflight.target,packet:preflight.packet,baselineSourceFingerprint:packet.baselineSourceFingerprint,privateSettingsSourceFingerprint:packet.sourceFingerprint,targetSourceFingerprint:targetCore.sourceFingerprint,targetSourceInputs:targetCore.sources.length,changes,protectedRecords,astPreserved,sourceContextPreserved:{bytes:Buffer.byteLength(sourceContext),sha256:hash(sourceContext)},readingContextPreserved:{bytes:Buffer.byteLength(readingContext),sha256:hash(readingContext)},patches,mainUnchanged:true,limits:'This is a focused shared-private merge receipt, not full default/build/runtime acceptance. Root owns default registration, MAIN integration and hidden actual applications. Shared menu-test additions may be recorded separately while another owner finishes them.'};
await writeFile(join(evidence,'merge-receipt.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({status:report.status,files:changes.length,protectedUnchanged:protectedRecords.length,astPreserved:astPreserved.length,mainUnchanged:report.mainUnchanged,targetSourceFingerprint:report.targetSourceFingerprint,targetSourceInputs:report.targetSourceInputs}));
