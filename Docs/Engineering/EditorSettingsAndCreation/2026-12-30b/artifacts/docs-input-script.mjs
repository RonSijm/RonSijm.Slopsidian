import assert from 'node:assert/strict';
import {readFile,writeFile,lstat} from 'node:fs/promises';
import {join,resolve,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {coreVerificationInputs} from '../../tools/core-verification-inputs.mjs';
const root=resolve(import.meta.dirname,'../..'),dir=import.meta.dirname,sha=b=>createHash('sha256').update(b).digest('hex'),json=async p=>JSON.parse(await readFile(p,'utf8'));
const sourcePath=join(dir,'candidate-4/source.json'),source=await json(sourcePath);assert.deepEqual(await coreVerificationInputs(root),source);
const proofPath=join(dir,'final-verification-2.json'),proof=await json(proofPath);assert.equal(proof.status,'verified');assert.equal(proof.sourceFingerprint,source.sourceFingerprint);
const adapterDir=join(root,'.runtime/continuation-adapters-2026-12-30b/.runtime');
const fragments=[join(dir,'editor-evidence-fragment.json'),join(dir,'settings-evidence-fragment.json'),join(dir,'bases-collection-fragment.json'),join(adapterDir,'adapter-browser-evidence-fragment-c3.json'),join(adapterDir,'adapter-native-diagnostic-fragment-c3.json')],files=[],ids=new Map(),external=[];
function add(e){assert.ok(e.id&&e.path&&e.kind);const previous=ids.get(e.id);if(previous){assert.equal(resolve(previous.path).toLowerCase(),resolve(e.path).toLowerCase(),'Conflicting id '+e.id);assert.equal(previous.sha256,e.sha256);return;}ids.set(e.id,e);files.push(e);}
for(const p of fragments){const f=await json(p);for(const e of f.files)add(e);external.push(...(f.externalEmptyJournals??[]));}
async function file(id,path,role='review',kind){path=resolve(path);const s=await lstat(path);assert.ok(s.isFile()&&!s.isSymbolicLink());const b=await readFile(path);add({id,path,role,kind:kind??extname(path).slice(1)??'text',bytes:b.length,sha256:sha(b)});}
for(const [i,p]of fragments.entries())await file('role-fragment-'+(i+1),p);
const common=[
 ['baseline-source-and-receipts','baseline.json'],['baseline-dirty-status','baseline-status.bin'],['implemented-input-delta','implemented-input-delta.json'],
 ['runtime-hosts-c4','runtime-hosts-4.json'],['runtime-source-c3','candidate-3/source.json'],['runtime-source-c3-receipt','candidate-3-source-archive.json'],['raw-epoch-proof','two-epoch-raw-proof.json'],
 ['final-verification-input','final-verification-input.json'],['independent-verifier-script','verify-final-batch.mjs'],['frozen-candidate-script','freeze-candidate.mjs'],['candidate-gates-script','validate-candidate.mjs'],['runtime-hosts-script','prepare-runtime-hosts.mjs'],['portable-verifier-script','verify-runtime-package.mjs'],
 ['post-actor-package-proof','runtime-package-verification-4.json'],['runtime-package-proof-c3','runtime-package-verification-2.json'],['settings-final-scope','settings-final-scope.md'],
 ['fixture-delta-report','spellcheck-fixture-fix-1/delta-report.json'],['fixture-patch','spellcheck-fixture-fix-1/fixture.patch'],['fixture-before-tests','spellcheck-fixture-fix-1/before-tests.log'],['fixture-after-tests','spellcheck-fixture-fix-1/after-tests.log'],['fixture-promotion','spellcheck-fixture-fix-1/promotion-receipt.json'],['fixture-before-source','spellcheck-fixture-fix-1/before/tests/editor-spellcheck.test.mjs'],['fixture-after-source','spellcheck-fixture-fix-1/after/tests/editor-spellcheck.test.mjs'],
 ['excluded-c3-full-commands','candidate-3/full-commands.json'],['excluded-c3-default-tests','candidate-3/default-tests.log'],['rejected-verification-shape-attempt','final-verification-1.json'],
 ['native-shutdown-ticket','native-shutdown-ticket-body.md'],['native-shutdown-created','native-shutdown-bead-created.json'],['native-shutdown-tracker-journal','native-shutdown-tracker-journal.json'],['native-shutdown-record-script','record-native-shutdown.mjs'],['acceptance-and-seal-script','accept-and-seal.mjs'],['docs-input-script','build-docs-input.mjs'],
 ];
for(const [id,p]of common)await file(id,join(dir,p));
await file('runtime-source-c3-archive',join(dir,'candidate-3-source.zip'),'build','source-archive');
for(const group of ['preflight','builds','full'])await file('final-'+group+'-commands',join(dir,'candidate-4',group+'-commands.json'),'build');
for(const name of ['typecheck','ui-build','debug-build','package','publish-web','verify-web','default-tests','github-tests'])await file('final-'+name+'-log',join(dir,'candidate-4',name+'.log'),'build');
for(const [id,p]of [['compiler-tsconfig','tsconfig.json'],['compiler-zoom-declaration','shared/web-zoom.d.cts'],['compiler-site-zoom-declaration','shared/web-site-zoom.d.cts'],['compiler-favicon-declaration','shared/web-favicon.d.cts'],['compiler-hypermd-mode','vendor/hypermd-mode/hypermd.js']])await file(id,join(root,p),'build');
const packageProof=await json(join(dir,'runtime-package-verification-4.json'));await file('final-release-manifest',join(root,packageProof.portable.releaseManifest),'build');
const image=(predicate,caption)=>{const entry=files.find(e=>e.kind==='screenshot'&&predicate(e));assert.ok(entry,'Missing reviewed image: '+caption);assert.ok(entry.caption&&entry.review);return '!['+caption+'](artifacts/'+entry.id+extname(entry.path)+')\n\n'+caption+'\n';};
const screenshots=[
 image(e=>e.path.includes('editor-before-native-1')&&e.path.endsWith('.png'),'Before: prior Slopsidian C8 native editor with its four-action menu. Local synthetic fixture; this is not an Obsidian screenshot.'),
 image(e=>e.path.includes('editor-native-2')&&e.path.endsWith('formatting-submenu.png'),'After: C4 native Source formatting menu, dark theme. Local synthetic note; icons and nested actions use the actual application.'),
 image(e=>e.path.includes('editor-native-2')&&e.path.endsWith('light-narrow-paragraph.png'),'After: C4 native Paragraph actions at420px in the actual light palette. The restored clean peer was explicitly closed and the sidebar collapsed for this synthetic scene. The submenu overlaps part of its parent.'),
 image(e=>e.id==='settings-native-modal-filtered-exact-target','C3 native Settings reveals the exact filtered duplicate occurrence. Synthetic SDK plugin metadata exercises shared routes; this is not third-party plugin compatibility evidence.'),
 image(e=>e.id==='settings-native-auxiliary-dark-overview','C3 native owned auxiliary Settings, dark theme. All application windows stayed hidden and unfocused during capture.'),
 image(e=>e.role==='bases'&&/review/i.test(e.id+' '+e.path),'C3 Bases creation review, using synthetic saved File and typed prototype inputs. The individual image caption and manifest identify its exact provider and state.'),
 ];
const readme=[
 'Three bounded roadmap children are verified: Markdown formatting menus, Settings routes/focus, and Bases creation defaults. Raw adapter changes are integrated, but their child remains in progress because one actual native restart exceeded the normal shutdown deadline.',
 '',
 '| Bead | Verified behavior | Disposition |','| --- | --- | --- |',
 '| Slopsidian-v16.14.22 |24 Formatting/Paragraph/Insert actions; commands and Ctrl+B/Ctrl+I/Ctrl+K; shared clipboard icons and guarded callbacks | Finite child verified; broader menus parent stays open |',
 '| Slopsidian-v16.15.7 | Search results, exact shared/duplicate routes, local-filter reveal, breadcrumbs, keyboard and Back focus; queued General ownership | Finite child verified; broader Settings parent stays open |',
 '| Slopsidian-dej.22.6 | Saved File fallback frames, explicit nulls, exact date/datetime prototypes, typed review ownership | Finite child verified; broader creation parent stays open |',
 '| Slopsidian-6rz.5.2.5 | Raw UTF-8/BOM adapter semantics, checked cached hidden reads and extended-prefix URL normalization | In progress; blocked by Slopsidian-b98.9.2 |',
 '',
 'Editor actions use real CodeMirror transactions, support one-action Undo/Redo and supported multiple selections, preserve CRLF/mixed boundaries, and retain the offered file/session/document/selection/vault/leaf intent. Opening or invoking an inactive editor menu keeps the independent dirty peer and its focus/history intact. Retired, read-only and mutation-locked writes refuse.41 focused tests and469 selected original line/link/block comparisons accompany the application checks; no native inline-toggle-code equivalence is inferred.',
 '',
 'Settings no-result Enter is passive; navigation uses visible enabled results. Numeric occurrence routes reveal only blocking local filters and return focus to the originating row. Query ownership survives supported metadata moves, sharing and rebuilds, while removed owners cannot leak filters into siblings. Accepted General writes drain before page navigation, and controller-authorized recovery preserves the exact document lease. Original broader preference/default/presentation gaps remain open; the captured metadata inventory is not a simultaneous control count.',
 '',
 'Bases creation separates saved File metadata from Note/This prototypes, preserves native explicit-null fallback and exact snapshot date clocks, and binds observed prototype input types. Real type changes retire held review; a no-op metadata refresh remains usable. Native and writable OPFS verify review/create/template/manual/Cancel/conflict/stale flows, independent original/new bytes and dirty-peer Undo. The JSON creation receipt snapshots are pre-Create previews; post-acknowledgement is proved by strict completion checkpoints, raw event journals and independent bytes. The native PID-reuse finding is retained without killing an unrelated replacement process.',
 '',
 'The final source is C4 '+source.sourceFingerprint+' /1,389 modeled inputs. All eight final gates pass: typecheck, UI bundle, .NET Debug build, isolated native package, WASM publish and verification,19,462 default tests and56 separate GitHub tests (19,518 distinct; no failed, cancelled, skipped or todo tests). Package verification checks all1,134 portable members against the exact stage and finds no extra Data directory.',
 '',
 'Actual Settings/Bases reports retain their original C3 source91560f21fd8605fed5c50deee8870e7d4b8089d087dc9f21ccd5c08a04b5c583. The raw two-epoch proof compares both1,389-member source archives and establishes exactly one test-only change:39bytes initialize queries/queryRoutes in the spellcheck fixture that bypasses the Settings constructor. Every assertion and all1,388 other raw inputs match. Both broader7,817-file release-source aggregates and five supplementary compiler inputs are bound. The failed C3 suite (19,461/19,462) and exact fixture32/1→33/0 replay are preserved; their source labels are never rewritten to C4. Editor application reports use C4.',
 '',
 '| Completed role | Actual providers | Functional groups | Primary normal sessions | Hidden windows | Principal inspected images |','| --- | --- | ---: | ---: | ---: | ---: |',
 '| Editor | Native and genuine writable OPFS |20|2|2|18|',
 '| Settings | Native, genuine OPFS and verified cache-only |45|3|12|39|',
 '| Bases creation | Native and genuine writable OPFS |20|2|2|7|',
 '| Total for the three completed roles | |85|7|16|64|',
 '',
 'Those accepted application sessions closed normally under the unchanged10-second gate, with empty complete error journals and no show/focus events, console errors, exceptions or dialogs. Captures are unedited local synthetic fixtures. Additional before images, failed attempts, adapter browser checks and diagnostic sessions remain separately labelled and are excluded from this table.',
 '',
 ...screenshots,
 'Adapter public reads/write/append/process preserve caller BOM codepoints, including BOM-only files plus BOM-leading append; ordinary Vault/config text retains its logical text convention. Cached GitHub hidden reads verify bound blob identity and persisted cross-tab ownership and remain read-only. Extended-prefix drive/UNC normalization is bounded to native URL helpers; punctuation/platform/strict UTF-8/size/physical identity/atomicity limits remain documented in the adapter evidence.',
 '',
 'The adapter browser subset passed seven groups across four normal hidden current/restart sessions. The C3 native restart passed its byte/owner checks, then missed the strict10,000ms shutdown gate and required owned forced cleanup. That entire cohort remains failed/excluded. An unchanged managed-observer repeat closed normally, but attach delay may perturb the race and establishes no cause. Slopsidian-b98.9.2 records the raw timelines, source and stage/exit-event discriminator; it blocks closing the adapter child. An earlier PowerShell observer was blocked by ordinary script policy; no policy bypass was used. The managed observer used the existing SDK. There is no attribution to the separate browser shutdown issue.',
 '',
 'Comparison uses the supplied authorized Obsidian1.12.7 selected components and declared ports, not a latest-version/full-original bootstrap claim. Global preference search is explicitly a Slopsidian extension. Broader menu/token/table/mobile/physical input, full Settings inventory/default/service presentation, wider Bases parser/template/placement/locale/private API and adapter identity/durability acceptance remain on their existing parent Beads. The pinned WASM advisory Slopsidian-rwb remains open; no SDK, dependency, signing or security-policy change was made.',
 '',
 'Reproduce against a disposable copy matching the archived source, existing locked dependencies and existing SDK. Restore capture scripts and the hidden-session dependency at the original repository-relative paths recorded in manifest.json; artifact copies are audit copies, not standalone scripts at their flattened Docs paths. Rebuild using the captured candidate gate commands and create a fresh runtime-hosts configuration with the new absolute executable/web paths. Capture output names must be new. For this retained local C4 build, the existing hidden OPFS editor capture can be repeated as follows:',
 '',
 '```powershell',
 "$slopsidianNode = 'C:\\Users\\Ron\\AppData\\Local\\Programs\\GitNexus\\node.exe'",
 '& $slopsidianNode .runtime/roadmap-continuation-2026-12-30b/editor-validation.mjs --host=opfs --config=.runtime/roadmap-continuation-2026-12-30b/runtime-hosts-4.json --out=editor-reproduction-1 --run',
 '```',
 '',
 'Run from the Code repository root. The source guard refuses a changed checkout. Native capture substitutes --host=native and a different fresh output name; both paths use owned background windows and synthetic vaults. Settings and creation executed drivers, source markers, exact fixture inputs, strict request/acknowledgement/exit journals and captured viewport dimensions are in the manifest. Do not infer physical OS delivery, service integration, deployment or installation from these local captures.',
 '',
 'The baseline dirty tree is preserved:32 modeled inputs changed, including six added files; no modeled input was removed. All4,271 baseline dirty-status records, unchanged HEAD and empty staged diff are checked, and31 prior formal receipts remain byte-identical. No Git commit, push or remote Beads sync was performed. Tracker closures use fresh string revisions and preserve original broader acceptance.',
 '',
 '[Artifact manifest and original-path mapping](manifest.json) · [Final Beads dispositions](beads.json) · [Formal batch receipt](receipt.json) · [Final durable verification](verification.json)',
 '',
 ].join('\n');
const readmePath=join(dir,'final-readme.md');await writeFile(readmePath,readme,{flag:'wx'});
const input={schemaVersion:2,sourceManifest:sourcePath,packageVerification:join(dir,'runtime-package-verification-4.json'),independentVerification:proofPath,roles:proof.roles,readme:readmePath,files,externalEmptyJournals:external};
await writeFile(join(dir,'collection-input.json'),JSON.stringify(input,null,2)+'\n',{flag:'wx'});assert.deepEqual(await coreVerificationInputs(root),source);console.log(JSON.stringify({status:'explicit-collection-input-prepared',files:files.length,totalBytes:files.reduce((n,f)=>n+f.bytes,0),readme:readmePath,roles:proof.roles.map(x=>({id:x.id,status:x.status}))}));
