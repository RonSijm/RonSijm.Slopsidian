# Compact Bookmarks rows and contextual menus

Verified local delivery for **Slopsidian-v16.14.21**, 2026-12-29. The broader menu, Bookmarks and theme roadmap items remain open.

Bookmarks now uses compact icon/name rows instead of repeating Edit, Up, Down, Remove and a group selector under every target. Pointer and keyboard menus expose actions for the actual bookmark, group, tree background or pane. Existing ordering and group moves remain in a Move submenu.

All captures use representative **synthetic local fixtures** in actual hidden application windows. The browser cases run standalone WASM with genuine OPFS or a seeded, cached read-only repository. They do not prove deployment, live GitHub integration or latest-upstream equivalence. Native packages are unsigned local builds. No application window was shown or focused during the accepted checks.

[Inspected screenshots and captions](screenshots.md) · [Complete local evidence](evidence.json) · [Original component matrix](reference-matrix.json) · [Reveal counterexample](reveal-regression.json)

## Resulting behavior

- File/graph/group menus offer new-tab, right-split and new-window opening when the host and targets support them. Group opening follows the pinned original's **direct file/graph children**; it does not recursively open nested groups or reinterpret URL/search targets.
- Rename and F2 use an inline display-name editor. Enter and blur commit through the ordinary versioned configuration writer; Escape and empty names leave the data unchanged.
- Edit and Remove retain their existing dialogs. A refused save keeps its draft and shows an inline message. A fresh dialog remains usable after a stale one is cancelled.
- Group-scoped additions begin with the offered destination. Existing reviewed additions, removal confirmations, explicit Move controls and extra root/pane controls are intentional application extensions.
- File/folder targets offer Reveal in Files. The captured path reuses its actual Files pane without the legacy activation helper's unconditional save of an unrelated active draft.
- Context Menu and Shift+F10 target the focused row. Actual filter/Tab/Context Menu/Escape input reaches an empty tree background. Menus open without activating an unrelated pane and restore focus on dismissal.
- Main, explicitly mounted sidebar, visible nonactive popup and moved-view menus retain the correct document. Popup new tabs stay in their offering popup.
- Source leases cover the actual row/configuration revision, vault/root/adapter, plugin, leaf/parent/root/pin/group intent and window/document. A pin/unpin cycle cannot revive an old dialog. Read-only menu/header writers are disabled, and controlled forced rename attempts refuse.
- The public `bookmarks:bookmarks-menu` event receives the actual offered item array. Unknown stored fields and future bookmark types are preserved; unsupported navigation is not invented.

The main changes are in [Bookmarks](../../../../client/bookmarks.ts), the [context owner/menu composer](../../../../client/bookmark-context-menu.ts), [dialog owner contract](../../../../client/bookmark-file-actions.ts), and [shared styles](../../../../src/RonSijm.Slopsidian/wwwroot/app.css). Regression coverage is in [menu tests](../../../../tests/bookmark-context-menu.test.mjs) and [bookmark/file action tests](../../../../tests/bookmark-file-actions.test.mjs).

## Verification

The accepted source fingerprint is `23ccbbb41b565f802d674d3e291b1b3b393e5d969ba33b8309faa0840c85b270`: 1,307 core inputs, seven changed paths from the preserved baseline. Native packaging, its compiled UI/catalog, standalone WASM JavaScript/catalog and all accepted app runs identify this same source.

| Check | Result |
| --- | --- |
| Complete default tests | 6,633 passed; zero failures, cancellations, skips or TODOs |
| Separate GitHub-vault tests | 49 passed; **6,682 total**, excluding overlapping focused tests |
| Focused menu/bookmark tests | 84 passed; overlap the default suite |
| TypeScript/UI/native package/WASM publication/static offline verification | Passed |
| Original row-menu component cases | 14 matched inventories; 43 selected callback dispatches |
| Hidden actual app checks | 71: native 27, genuine OPFS 27, cached read-only 17 |
| Accepted before checks | Six: two on each host |
| Current hidden windows | Nine; every show/focus counter is zero |
| Shutdown and error audit | Normal unforced exits; clean exceptions, console errors and dialogs, including final teardown |
| Selected visual evidence | 43 original PNGs individually opened and inspected, with before/current, light/dark, popup/sidebar and 420px states |

Each writable host acknowledges exactly seven bookmark configuration writes: inline rename, fresh dialog edit, blur rename, reviewed group addition, confirmed group removal and two group moves. The cached read-only fixture acknowledges none, and all cached blobs remain exact. The complete final configuration equals the expected model, including unknown root/item fields. Every original saved note remains byte-exact, including the BOM/CRLF fixture. Each action preserves the independent editor, session, CodeMirror document/selection, Undo/Redo, history and dirty state; only the controlled final Undo restores that test draft before owned tabs close.

The native portable ZIP is `.runtime/package/run-gb4Vqd/out/Slopsidian-0.1.0-win-x64-portable.zip`, SHA-256 `9c2db95e3802b09203b03f1fd851702471a558daaf9b27c5d859317959d4d718`. Its 1,134 members are checked against the staged tree, including CRC and raw hashes. The WASM shell is `b30cc5b9a9739b6bece3aa96a79ca5ca`. Five source archives retain the before, failed and accepted source epochs. The local receipt also preserves the hashes of sixteen earlier delivery receipts.

## Reference and scope

The reference is the supplied **Obsidian 1.12.7** ASAR, SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`. Unmodified selected row-menu bodies execute with labelled menu/tree/translation/provider adapters. Their invoked translation keys map to the displayed action labels for comparison. This is component evidence; the original full application was not launched and no claim is made about the latest release.

Broader work stays under `Slopsidian-v16.14`, `Slopsidian-tyv.21`, `Slopsidian-v16.16` and `Slopsidian-7re.8`: complete contextual inventories, bookmark multi-selection and physical drag ordering, wider identity/target/private behavior, latest-upstream comparison, theme/color/spacing and physical-input/platform acceptance.

The 420px **menu** fits its measured viewport. Its surrounding multi-pane desktop workspace remains visibly compressed; these captures do not accept a responsive/mobile workspace. The light stale-dialog alert retains the existing global `.plugin-error { color: #ffaaaa !important; }` palette and has weak contrast on the light dialog. That concrete finding is recorded under the existing open theme issue; this delivery does not claim formal contrast/accessibility or full default-theme equivalence.

The exact checkout has no usable code graph because the server's allowed-root policy excludes it. Material findings were checked against current source and the pinned local artifact; no graph absence claim or policy change was used.

## Retained failures and corrections

- The first baseline verifier used `Blob.text()`, which strips a leading UTF-8 BOM while decoding. Raw-byte hashing corrected that oracle; original storage bytes were not changed.
- Candidate 2 exposed a real pointer bug. A menu inside a leaf received pointerdown, activated the underlying leaf, and was dismissed by the established active-leaf-change listener before click. Candidate 4 portals the menu to its own document body while retaining the source lease. The trace and failed source are retained.
- Candidate 4's captured Reveal path still used the legacy activation helper. The exact archived component calls an unrelated draft save once; candidate 5 calls it zero times. The final actual existing-Files workflow verifies preservation on all three hosts.
- An earlier checker quoted a nested selector incorrectly. Another assumed the Bookmarks ribbon must create a sidebar despite existing main/popup views; the pinned original `ensureSideLeaf` body instead reuses its first view. The final sidebar fixture is explicitly mounted setup, not proof of ribbon destination policy.
- The default performance browser host denies popups. The retained helper copy opts into the established **application-owned popouts** test flag. Origin/URI restrictions, background suppression, error audit and the normal 10-second shutdown gate remain intact. No external URL, OS picker/clipboard, audio or desktop automation is exercised.
- A broad read-only `[contenteditable]` assertion counted the separate Markdown editor's `contenteditable=false` attribute. The corrected assertion targets the actual bookmark inline editor and retains the forced writer refusal check.
- The optional packager typecheck flag expected an unavailable `npx.cmd`; TypeScript ran directly with the installed Node runtime before ordinary packaging. Existing package/workload warnings remain recorded; dependencies and machine security settings were not changed.

The accepted cohort is **actual-apps-8**, after these corrections. Earlier failed and superseded attempts remain local evidence and are not counted as accepted checks. The native execution allowance is 180 seconds for the expanded scenario; normal shutdown still has its unchanged 10-second gate. A passing run here does not resolve the broader retained browser shutdown-reliability issue.

## Reproduction

From the source root, use the existing installed Node runtime and repository-local .NET SDK. The fixture and checker snapshots in this directory are durable audit copies; their original retained local campaign supplies the runnable build/source paths.

```powershell
$env:DOTNET_ROOT = Join-Path (Get-Location) '.runtime/dotnet'
$env:PATH = $env:DOTNET_ROOT + ';C:\Users\Ron\AppData\Local\Programs\GitNexus;' + $env:PATH
node tools/test.mjs
node --test tests/github-vault.test.mjs
node --test --test-concurrency=1 tests/bookmark-context-menu.test.mjs tests/bookmarks.test.mjs tests/bookmark-file-actions.test.mjs tests/pane-menu.test.mjs
node tools/verify-web.mjs --out=.runtime/bookmark-context-menus-2026-12-29/candidate-5/published-web
$env:SLOPSIDIAN_SMOKE_DEADLINE_MS = '180000'
node .runtime/bookmark-context-menus-2026-12-29/check-apps.mjs candidate-5 reproduction-1
```

Use a fresh output name for each local reproduction. The checker refuses a different current source fingerprint. OPFS picker return, cached repository seeding and initial main/sidebar/popup construction are labelled fixture setup; recorded product clicks and keys are trusted CDP input. Run the independent receipt verifier with the SHA-256 recorded in Beads before closing a reproduced delivery.

No files were staged, committed, pushed or deployed, and no remote tracker synchronization was performed. The original 2,020 dirty Git entries and configured identities are retained.
