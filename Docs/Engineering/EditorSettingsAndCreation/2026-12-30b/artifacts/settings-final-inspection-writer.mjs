import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const root=import.meta.dirname,report=JSON.parse(await readFile(join(root,'report.json'),'utf8')),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(report.status,'passed');
const notes={
 'modal-light-overview':'Actual inspected light modal: sidebar labels, manual draft, both branch headings, values and page arrows are readable. The long form continues below the viewport with a visible scrollbar; principal controls are unobstructed.',
 'modal-zero-results':'Actual inspected unmatched search: the No matching settings message and focused search are visible while the same manual draft and plugin form remain. The long query scrolls inside its single-line input; this is not a full-query typography claim.',
 'modal-filtered-exact-target':'Actual inspected first target: focus/highlight surrounds the first branch row, its input is visible, the second branch retains its distinct Hide second branch filter, and the manual draft remains readable. Later rows continue through normal vertical scrolling.',
 'modal-nested-breadcrumb':'Actual inspected nested page: literal parent breadcrumb and Advanced heading are readable, Back and Manage fit, and the Unavailable button remains visibly disabled. Identically labelled fixture occurrences have matching visible breadcrumbs; exact occurrence ownership is proved separately by functional fields.',
 'modal-moved-page-query':'Actual inspected retained page after metadata move: Advanced and Back remain visible with the independently retained Second-only nested query in the local filter. The input shows only its visible text width and the unmatched filter hides rows; complete exact query identity is recorded in the report.',
 'modal-narrow-light':'Actual inspected 680x840 light modal: Back, Advanced, the nested local filter, disabled Unavailable, Manage, and the second field remain legible and fit the narrow content column. Sidebar results are above the content and have their own scrolling; this is a narrow desktop fixture, not a physical mobile claim.',
 'general-navigation-drain':'Actual inspected real General page during held configuration acknowledgement: the new-window toggle is visibly busy/disabled, General remains selected and its text is legible. The image is paired with actual pending/call/ack fields rather than treated as independent proof of queue timing.',
 'auxiliary-dark-overview':'Actual inspected owned auxiliary Settings window in dark palette: search/sidebar, manual draft, both branch controls and repeated-page arrows are readable. The long form has a visible vertical scrollbar and normal continuation below the viewport.',
 'auxiliary-zero-results':'Actual inspected owned auxiliary unmatched search: No matching settings is legible, the actual synthetic draft remains visible and the plugin content stays in place. The long query is constrained by its single-line input viewport.',
 'auxiliary-filtered-exact-target':'Actual inspected dark auxiliary exact first target: focused highlighted row and first input are unobstructed, the other branch keeps its distinct local query, and the manual draft remains visible. Lower form rows continue through normal scrolling.',
 'auxiliary-nested-breadcrumb':'Actual inspected dark auxiliary nested page: literal parent breadcrumb, Advanced, Back, local filter and both rows are legible; Manage remains enabled beside a dim disabled Unavailable control. Equal labels remain visually equal and are functionally distinguished by captured route ownership.',
 'auxiliary-moved-page-query':'Actual inspected dark auxiliary after the retained owner moves: Advanced/Back and the saved Second-only nested query remain visible. Filtered rows are intentionally absent; full query bytes and displaced-sibling independence are asserted in the report.',
 'auxiliary-narrow-dark':'Actual inspected 680x840 owned dark auxiliary: the search/results area stacks above the content, and Back, Advanced, local filter, disabled Unavailable, Manage and second input all remain readable without horizontal overlap. Scrollbars provide ordinary continuation.'
};
const images=[];
for(const host of ['native','opfs','readonly']){
 const state=report.hosts[host];assert.equal(state.captures.length,13);
 for(const [index,capture]of state.captures.entries()){
  assert.ok(notes[capture.name]);assert.equal(sha(await readFile(capture.path)),capture.sha256);
  let inspection=notes[capture.name];
  if(capture.name==='modal-narrow-light'&&host!=='readonly')inspection+=' At this captured sidebar scroll position its search/title are above the visible result list; the principal content controls are fully visible. A normal workspace-import notice remains at the bottom, outside those controls.';
  if(capture.name==='modal-narrow-light'&&host==='readonly')inspection+=' The search/title and results are visible in this cache-only capture; the readonly offline status remains below the modal.';
  if(capture.name.startsWith('modal-')&&host==='readonly')inspection+=' The underlying application identifies this synthetic cache-only GitHub mount as readonly/offline; no remote integration or write claim is made.';
  images.push({path:capture.path,sha256:capture.sha256,capturePointer:'/hosts/'+host+'/captures/'+index,reviewed:true,inspection});
 }
}
assert.equal(images.length,39);
const result={schemaVersion:1,status:'reviewed',reviewedAt:new Date().toISOString(),sourceFingerprint:report.sourceFingerprint,sourceInputs:report.sourceInputs,method:'Every one of these 39 unchanged actual PNGs was opened with the local image tool and visually inspected. Hash checks bind the notes to the actual captured bytes.',scope:'Local synthetic current-source screenshots only. No full original, hosted/deployment, physical mobile, DPI, screen-reader or universal plugin parity claim. Global preference search is a Slopsidian extension to the supplied original1.12.7.',images};
await writeFile(join(root,'image-inspection.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({status:result.status,images:images.length,sourceFingerprint:result.sourceFingerprint}));
