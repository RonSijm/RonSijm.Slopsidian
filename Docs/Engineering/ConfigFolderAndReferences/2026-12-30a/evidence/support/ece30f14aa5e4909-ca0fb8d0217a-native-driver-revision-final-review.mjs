import assert from 'node:assert/strict';
import {readFile, writeFile, access} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';

assert.ok(process.argv[2]&&process.argv[3],'Supply <explicit-runtime-hosts.json> <existing-native-output> [--record-review --images-reviewed]');
const output = resolve(process.argv[3]);
const root = resolve(import.meta.dirname, '../..');
assert.ok(output.startsWith(import.meta.dirname+'\\')||output.startsWith(import.meta.dirname+'/'),'Native review output must remain in this owned campaign');
if(process.argv.includes('--record-review'))assert.ok(process.argv.includes('--images-reviewed'),'Open and inspect all actual final captures before recording reviewed acceptance');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const load = async path => JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, ''));
const runtimePath=resolve(process.argv[2]),runtimeBytes=await readFile(runtimePath),runtime=JSON.parse(runtimeBytes);
assert.equal(runtime.runtimeReady,true);assert.equal(typeof runtime.fingerprint,'string');assert.match(runtime.fingerprint,/^[a-f0-9]{64}$/);assert.ok(Number.isInteger(runtime.sourceInputs)&&runtime.sourceInputs>0);
assert.equal(resolve(runtime.sourceManifest),join(resolve(runtime.candidate),'source.json'));
const expectedSourceInputs=runtime.sourceInputs;
const reportPath = join(output, 'report.json');
const reportBytes = await readFile(reportPath);
const report = JSON.parse(reportBytes);
const fingerprint = runtime.fingerprint;
assert.equal(report.status, 'passed');
assert.equal(report.sourceFingerprint, fingerprint);
assert.equal(report.sourceInputs, expectedSourceInputs);
assert.equal(resolve(report.candidate),resolve(runtime.candidate));
const source = await load(join(report.candidate, 'source.json'));
assert.equal(source.sourceFingerprint, fingerprint);
assert.equal(source.sources.length, expectedSourceInputs);
assert.deepEqual(await coreVerificationInputs(root), source);
const driver = await readFile(join(root, '.runtime/roadmap-config-references-2026-12-30a/native-validation.mjs'));
assert.equal(sha(driver), '531089998659af07a9f87eb628471b14b18fe5c5fc9fbf91f6ce2f0b68798068');
assert.equal(sha(driver), report.driverSha256);
assert.deepEqual(await readFile(join(output, 'executed-native-validation.mjs')), driver);
for (const helper of report.helpers) assert.equal(sha(await readFile(join(root, helper.path))), helper.sha256);
const release = await load(join(report.packageWork, 'out/release-manifest.json'));
assert.equal(release.source.coreVerificationInputs, fingerprint);
assert.equal(release.sourceUnchangedDuringBuild, true);
assert.equal(resolve(runtime.native),join(resolve(report.packageWork),'stage/Slopsidian/Slopsidian.exe'));
assert.equal(report.checks.length, 10);
assert.equal(report.sessions.length, 2);

let hiddenWindows = 0;
const sessions = [];
for (const session of report.sessions) {
  assert.equal(session.host, 'native');
  assert.equal(session.status, 'passed');
  assert.equal(session.mode, 'background');
  for (const key of ['exceptions', 'consoleErrors', 'dialogs']) assert.deepEqual(session[key], []);
  assert.deepEqual(session.exit, {exitCode: 0, signal: null});
  assert.equal(session.shutdown.exited, true);
  assert.equal(session.shutdown.forced, false);
  assert.equal(session.shutdown.deadlineMs, 10000);
  assert.ok(session.shutdown.elapsedMs > 0 && session.shutdown.elapsedMs < 10000);
  assert.equal(session.windows.show, 0);
  assert.equal(session.windows.focus, 0);
  const states = session.windows.states;
  assert.equal(new Set(states.map(state => state.id)).size, session.windows.count);
  for (const state of states) {
    assert.equal(state.background, true);
    assert.equal(state.isVisible, false);
    assert.equal(state.isFocused, false);
    assert.equal(state.events.show, 0);
    assert.equal(state.events.focus, 0);
  }
  for (const id of new Set(states.map(state => state.id))) {
    const own = states.filter(state => state.id === id);
    assert.equal(own[0].reason, 'created');
    assert.equal(own.at(-1).reason, 'closed');
    assert.equal(own.at(-1).destroyed, true);
  }
  const audit = session.errorLogAudit;
  assert.equal(audit.status, 'passed');
  assert.equal(audit.records, 0);
  assert.equal(audit.expected, 0);
  assert.deepEqual(audit.unexpected, []);
  assert.equal(audit.includesFinalTeardown, true);
  const journal = await readFile(audit.path);
  assert.equal(journal.length, 0);
  assert.equal(sha(journal), audit.sha256);
  for (const path of audit.nativePaths) assert.equal((await readFile(path)).length, 0);
  hiddenWindows += session.windows.count;
  sessions.push({pid: session.pid, status: session.status, exit: session.exit, shutdown: session.shutdown, windows: session.windows.count, errorLogAudit: audit});
}
assert.equal(hiddenWindows, 3);
assert.equal(report.auxiliaryRelaunches, 1);
assert.equal(report.auxiliaryWindows.length, 1);
const auxiliary = report.auxiliaryWindows[0];
assert.equal(auxiliary.status, 'closed');
for (const key of ['exceptions', 'consoleErrors', 'dialogs', 'diagnostics', 'controllerErrors']) assert.deepEqual(auxiliary[key], []);
assert.equal(auxiliary.identity.name, 'slopsidian-settings');
assert.equal(auxiliary.identity.url, 'about:blank');
assert.equal(auxiliary.identity.title, 'Settings');
assert.equal(auxiliary.identity.ownedByMain, true);
assert.equal(auxiliary.identity.root, join(output, 'fixture'));
assert.match(auxiliary.identity.owner, /^[0-9a-f-]{36}$/);
assert.equal(auxiliary.relaunch.value, '');
assert.equal(auxiliary.relaunch.expected, '.obsidian');
assert.equal(auxiliary.relaunch.actualClosingInput, true);
assert.equal(auxiliary.targetRemoved, true);
assert.equal(auxiliary.controllerDisconnected, true);
assert.equal(auxiliary.sockets.length, 2);
assert.ok(auxiliary.sockets.every(socket => socket.closed));

const fixture = join(output, 'fixture');
assert.equal(report.seed.length,26);
assert.equal(report.acknowledgedDocuments.length,4);
const acknowledged=new Map(report.acknowledgedDocuments.map(document=>[document.path,document]));
for (const seed of report.seed) {
  const bytes = await readFile(join(fixture, seed.path));
  const expected=acknowledged.get(seed.path)??seed;
  assert.equal(bytes.length, expected.bytes, seed.path);
  assert.equal(sha(bytes), expected.sha256, seed.path);
}

const advanced=report.selectedDirectoryAdvanced;
assert.equal(advanced.status,'passed');assert.equal(advanced.checks.length,4);
assert.deepEqual(advanced.controls,['userIgnoreFilters','configDir','uriCallbacks','rebuildVaultCache']);
assert.deepEqual(advanced.importedSearch,['Default.md']);assert.deepEqual(advanced.importedBaseRows,['Default.md']);
assert.equal(advanced.importedGraphPaths.includes('Archive/Hidden.md'),false);assert.equal(advanced.importedGraphPaths.includes('Default.md'),true);
assert.ok(advanced.importedMetadata.files.includes('Archive/Hidden.md'));assert.equal(advanced.importedMetadata.target,'Archive/Hidden.md');
assert.equal(advanced.importedMetadata.hiddenOccurrences,0);assert.equal(advanced.importedMetadata.visibleOccurrences,1);
assert.equal(advanced.importedMetadata.tags['#visible-configuration'],1);assert.equal(advanced.importedMetadata.tags['#hidden-configuration'],undefined);
assert.ok(advanced.switcher.length);assert.ok(advanced.switcher.every(item=>item.path==='Archive/Hidden.md'&&item.downranked));
assert.deepEqual(advanced.regexSearch,['Archive/Hidden.md']);assert.deepEqual(advanced.regexBaseRows,['Archive/Hidden.md']);
assert.equal(advanced.regexMetadata.hiddenOccurrences,1);assert.equal(advanced.regexMetadata.visibleOccurrences,0);
assert.equal(advanced.regexMetadata.tags['#hidden-configuration'],1);assert.equal(advanced.regexMetadata.tags['#visible-configuration'],undefined);
assert.deepEqual(advanced.clearedSearch,['Archive/Hidden.md','Default.md']);
assert.equal(advanced.uri.callbacks.length,1);assert.equal(advanced.uri.copies.length,1);
const callback=new URL(advanced.uri.callbacks[0]);assert.equal(callback.protocol,'callback:');assert.deepEqual([...callback.searchParams.keys()],['keep','name','url','file']);
assert.equal(callback.searchParams.get('keep'),'1');assert.equal(callback.searchParams.get('name'),'Peer');
assert.equal(callback.searchParams.get('file'),pathToFileURL(join(fixture,'Peer.md')).href);
assert.equal(callback.searchParams.get('url'),'obsidian://open?vault=fixture&file=Peer');
assert.deepEqual(advanced.uri.copies,['[Peer](obsidian://open?vault=fixture&file=Peer)']);
assert.equal(advanced.uri.invalidDestination.callbacks,1);assert.equal(advanced.uri.invalidDestination.copies,1);
assert.deepEqual(advanced.uri.invalidDestination.policyErrors,['This URI callback cannot open a local file or renderer document.']);
assert.match(advanced.uri.invalidDestination.rejection,/could not be delivered/);
assert.equal(advanced.retiredIngress.refused,true);assert.match(advanced.retiredIngress.message,/previous vault session/);assert.equal(advanced.retiredIngress.callbacks,1);assert.equal(advanced.retiredIngress.copies,1);
assert.deepEqual(advanced.savedAfterRebuild,advanced.savedBeforeRebuild);assert.equal(advanced.savedBeforeRebuild.length,26);
for(const file of advanced.savedAfterRebuild){const bytes=await readFile(join(fixture,file.path));assert.equal(bytes.length,file.bytes,file.path);assert.equal(sha(bytes),file.sha256,file.path)}
for(const file of advanced.savedFiles.files.filter(file=>!file.path.endsWith('/vault-dotnet-workspace.json'))){const bytes=await readFile(join(fixture,file.path));assert.equal(bytes.length,file.bytes,file.path);assert.equal(sha(bytes),file.sha256,file.path)}
const expectedBase={sentinel:'alternate',settingsPopoutWindow:false,markdownAutosave:false,livePreview:false,future:{keep:['Ω',null]},userIgnoreFilters:null,uriCallbacks:true};
const expectedAcknowledgements=[{...expectedBase,userIgnoreFilters:['/Default\\.md$/']},expectedBase,{...expectedBase,uriCallbacks:false},expectedBase];
for(const[at,document]of report.acknowledgedDocuments.entries()){assert.equal(document.path,'.alternate/app.json');assert.equal(document.version,document.sha256);assert.equal(document.configurationOwner,advanced.final.configurationOwner);assert.deepEqual(document.data,expectedAcknowledgements[at])}
assert.deepEqual(advanced.final.data,expectedBase);assert.deepEqual(await load(join(fixture,'.alternate/app.json')),expectedBase);
assert.equal(advanced.rebuiltMetadata.tags['#stale-selected-config'],undefined);assert.equal(advanced.rebuiltMetadata.tags['#visible-configuration'],1);assert.equal(advanced.rebuiltMetadata.tags['#hidden-configuration'],1);
for(const name of ['native-config-default-dark','native-config-alternate-light','native-config-alternate-narrow']){const capture=report.screenshots.find(image=>image.name===name);assert.equal(capture.geometry.controls.find(control=>control.tag==='BUTTON').disabled,true)}

await assert.rejects(access(join(fixture, '.new-empty/plugins/config-probe/main.js')), {code: 'ENOENT'});
const savedWorkspaces = [];
for (const [directory, label, expectedFile] of [['.obsidian', 'default', 'Home.md'], ['.alternate', 'alternate', 'Peer.md']]) {
  const path = join(fixture, directory, 'vault-dotnet-workspace.json');
  const bytes = await readFile(path), workspace = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
  assert.equal(workspace.main.id, label + '-root');
  assert.equal(workspace.active, label + '-note');
  const leaf = workspace.main.children[0].children[0];
  assert.equal(leaf.id, label + '-note');
  assert.equal(leaf.state.type, 'markdown');
  assert.equal(leaf.state.state.file, expectedFile);
  savedWorkspaces.push({path, bytes: bytes.length, sha256: sha(bytes), mainId: workspace.main.id, active: workspace.active, leafId: leaf.id, file: leaf.state.state.file});
}
const inspections = [
  "Actual native default dark Files and links: all four Advanced rows appear in original source order. Default placeholder and disabled unchanged Relaunch are readable; ordinary scroller retains remaining settings.",
  "Actual invalid ../invalid draft: clear inline warning and disabled Relaunch are readable; no principal-control clipping.",
  "Actual selected .alternate light Settings: preserved Archive/ import and enabled URI preference, disabled unchanged Relaunch and all four Advanced rows are readable.",
  "Actual 780x760 light desktop viewport: Advanced labels/descriptions wrap, and Manage/config field/Relaunch/URI/Rebuild remain visible. The preceding Trash row is naturally clipped by scrolling; no physical mobile claim.",
  "Actual selected-directory Advanced overview in light mode: correct Excluded/Override/URI/Rebuild order and all principal controls readable, while the independent Peer pane stays retained.",
  "Actual Excluded files staged dialog: Archive/ and Default drafts, both Delete controls, filter/Add, Save and Cancel are readable and unobstructed. Transient imported-workspace notices appear below the principal controls.",
  "Actual narrow 780x760 desktop Excluded files dialog after Delete-all: empty-state text, filter/Add, Save and Cancel are readable without clipping. A transient workspace notice remains below them.",
  "Actual URI permission enabled in selected .alternate: toggle and full explanatory text readable. The top of the Settings navigation is scrolled in this capture; principal Advanced controls remain visible. Delivery is a declared recording host, not OS delivery.",
  "Actual dirty-work Rebuild refusal: complete red Save or discard message and Rebuild button are readable; Peer tab unsaved marker is visible. No principal-control or refusal-text clipping.",
  "Actual completed clean Rebuild: complete Vault cache rebuilt message and Rebuild button readable, with the clean Peer tab restored after real Undo.",
  "Actual owned 900x700 auxiliary dark Settings: empty/default placeholder and enabled Relaunch are readable. The four Advanced rows fit in their normal scroller; this is the verified separate Settings document."
];
assert.equal(report.screenshots.length, inspections.length);
const images = [];
for (const [index, screenshot] of report.screenshots.entries()) {
  const bytes = await readFile(screenshot.path);
  assert.equal(bytes.length, screenshot.bytes);
  assert.equal(sha(bytes), screenshot.sha256);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
  assert.equal(width, screenshot.geometry.width);
  assert.equal(height, screenshot.geometry.height);
  assert.equal(screenshot.geometry.controls.length,[2,2,2,2,5,7,5,1,2,2,2][index]);
  assert.ok(screenshot.geometry.controls.every(control => control.contained && control.reachable));
  images.push({path: screenshot.path, bytes: bytes.length, sha256: sha(bytes), width, height, surface: screenshot.surface, reviewed: true, inspection: inspections[index], capturePointer: '/screenshots/' + index + '/path'});
}
assert.equal(images.at(-1).surface, 'auxiliary');
const review = {
  status: 'passed-independent-local-review', sourceFingerprint: fingerprint, sourceInputs: expectedSourceInputs, runtimeConfig:{path:runtimePath,sha256:sha(runtimeBytes),candidate:runtime.candidate},
  reportSha256: sha(reportBytes), driverSha256: report.driverSha256,
  groups: report.checks.length, normalSessions: sessions.length, hiddenWindows, show: 0, focus: 0, reportedErrors: 0,
  sessions, auxiliary, preservedSeedFiles: report.seed.length, acknowledgedPreferenceDocuments:report.acknowledgedDocuments, selectedDirectoryAdvanced:advanced, savedWorkspaces, images,
  limits: 'Actual local synthetic hidden native final candidate supplied through the explicit runtime configuration only. All five images were inspected in the internal image viewer without foreground activation. The saved managed workspace artifacts retain the two distinct supplied layout IDs; no separate in-process layout snapshot was taken. All four selected-directory Advanced control assertions, complete final acknowledged preferences, raw saved files and locally expected URI policy refusal are verified separately from globally empty error journals. Final default/GitHub/build gates are separate Root-owned evidence and are not inferred from this native run. Broader original/physical/mobile/deployment acceptance remains outside this scoped review.'
};
const reviewPath = join(output, 'independent-review.json');
if (process.argv.includes('--record-review')) await writeFile(reviewPath, JSON.stringify(review, null, 2) + '\n', {flag: 'wx'});
else assert.deepEqual(await load(reviewPath), review);
console.log(JSON.stringify({status: review.status, sourceFingerprint: fingerprint, groups: review.groups, normalSessions: review.normalSessions, hiddenWindows, images: images.length, reviewPath, reportSha256: review.reportSha256, reviewSha256: sha(await readFile(reviewPath))}, null, 2));
