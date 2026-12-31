# Files and Bookmarks parent acceptance audit

Both parents remain blocked on final combined MAIN acceptance. No further concrete implementation gap was found in the bounded review after completing the finite Bookmarks API gap described below. This is not a closure or universal-parity claim.

Original full descriptions and acceptance criteria, input hashes, current MAIN path hashes, requirement mappings and limitations are retained in [parent-acceptance-audit.json](parent-acceptance-audit.json). The normalized descriptions govern; dated source excerpts are retained without assigning unrelated historical epic work to these tickets.

## Slopsidian-tyv.21 — Complete Bookmarks drag/drop, target types and identity handling

Graph/Search/folder capture, independent tree/folds/keyboard and switcher dispatch are accepted. Finish native target/private APIs, drag/drop and ambiguous rename/path identity cases.

**Original acceptance:** Compare supported native item schemas and gestures, preserve unknown items/fields and exact guarded writes, and verify rename/path reuse/invalid targets, restart and cache-only readonly behavior.

- **Retain accepted Graph/Search/folder capture, independent tree/folds/keyboard and switcher dispatch.** Three closed children plus BookmarkFileActions/BookmarkViewActions/BookmarkContextMenus; BookmarkTargetContract runtime/current.json:all3hosts actual Graph/Search/folder and keyboard/hover routes; Existing focused regressions retained in191passing Bookmarks tests.
- **Compare supported native item schemas and preserve target-specific handling, invalid targets and unknown fields.** BookmarkTargetContract reference/report.json:17retained bodies/34comparisons supplied1.12.7; Current all6schemas, file heading/block variants, missing/malformed/unknown targets, duplicate paths and opaque nested/root/options fields; Fresh-process complete JSON/configuration hashes and original bytes.
- **Finish native target/private controller APIs, with explicit differences rather than a blanket parity claim.** Private addItem/editItem/removeItem/moveItem/getBookmarks/getItemTitle/view/path/URL lookup comparisons and actual acknowledged roundtrip; Audit-discovered finite gap now implemented:loadData/rebuildBookmarkCache/hasValidData; .runtime/roadmap-next-2026-12-30/bookmarks-api-evidence.json:5exact executed native bodies;11new regressions;191focused pass. Remaining: Final combined-source storage/runtime/build validation and durable addendum for the new API continuation; differences explicitly listed in API evidence.
- **Native drag/drop and other supported gestures.** BookmarkTreeDrag/2026-12-29:148component comparisons,121currentUIchecks and fresh-process reopening; incoming Files/folder/binary/Outline metadata-only copies; BookmarkClipboard/candidate-5:copy/cut/paste selected/focused order and guarded raw JSON; BookmarkTargetContract current:middle-tab, Mod+Alt split, Mod+Alt+Shift window, keyboard and owned hover.
- **Preserve unknown items/fields and exact guarded writes.** Current physical configuration equals complete last acknowledged metadata; read-only zero writers; Actual16epochchecks:real same-root App.setVault held-before-write and durable-acknowledgement intervals; Controller tests cover same-JSON data/root/parent/child-array/item reuse and exact errors.
- **Verify rename/path reuse/ambiguous identity and invalid-target cases.** BookmarkTargetIdentity:actual Files folder/file moves, recreated old path and independent replacement bookmark; Current namespace rename then old-path reuse retains renamed typed targets and opaque future paths; Queue/controller tests:held chains, delete/restore/same-path object replacement, manual edit/configuration reload/conflict/epoch/permission refusal. Limit: Unobserved locator-preserving physical replacement is not inferred as the original file; provider physical identity limits remain explicitly unproved, distinct from supported observed event/object refusal.
- **Restart and cache-only readonly behavior.** BookmarkTargetContract runtime/restart.json:23checks; original data/profile/origin and no reseeding; Current46checks and real epoch16checks; cache-only all original blobs exact, zero external requests and all4writers refuse; Earlier tree/identity/clipboard fresh-process cohorts retained.
- **Retain old failures, original version and explicit intentional extensions.** BookmarkTargetContract excluded-attempts.json; actual failures remain unaccepted; Private7292/7293default and13/14isolated folding failures remain failed; final MAIN gate pending; Native URL dispatch uses declared sender port; no OS opener/user clipboard; source-bound15hidden normal windows and34captures.

## Slopsidian-6rz.4 — Extend Files multi-selection and tree/binary batch transfers

Selected Markdown open/move/rename/trash and reviewed cross-pane folder drops are implemented. Complete binary/folder batches, wider drag/drop, sorting/menu/selection semantics and tree/root variants.

**Original acceptance:** Define and exercise supported mixed file/folder selections, destination/collision/reference preflight and partial outcomes; preserve live panes and exact bytes with external/root changes and compare native selection/drag behavior.

- **Preserve already implemented selected-Markdown open/move/rename/trash and cross-pane folder-drop behavior.** Eight closed children in beads-children-Slopsidian-6rz.4.stdout; Docs/Engineering/MixedFilesSelection/2026-12-28/candidate-7/README.md; Docs/Engineering/MixedFilesTransfers/2026-12-28/candidate-4/README.md.
- **Complete supported binary/folder batches, with exact bytes and empty directories.** Closed children .1–.6 cover copy/move/rename/removal and recoverable storage; FilesBatches acceptance.json accepted native/opfs-copy and native/opfs-move cohorts; Docs/Engineering/MixedFilesRename/2026-12-28/candidate-4/README.md; Docs/Engineering/MixedFilesRemoval/2026-12-28/candidate-6/README.md.
- **Define and exercise mixed file/folder selection and compare native selection semantics.** FilesBatches evidence/reference/report.json:48 supplied1.12.7 component cases; Native/OPFS/cache-only Files parity cohorts; main/popup/sidebar Alt/Shift and Ctrl/Meta behavior; Closed children .1 and .7.
- **Wider drag/drop plus tree/root variants and native drag comparison.** Closed children .2 and .6; FilesBatches native/opfs/readonly parity:ordinary folder move/copy, root destination, opaque token, actual intercepted drag payload; Root/context/empty-tree routes:closed child .8 and FilesRootMenus/candidate-7.
- **Sorting/menu/selection semantics.** FilesBatches reference48case matrix and actual6sortorders/12observations per parity cohort; Children .7 keyboard/type-ahead and .8 root/background/context menus; Real dark/light/420px selection highlight and Page preview interference regression captures.
- **Destination/collision/reference preflight and partial outcomes.** Native/OPFS mixed-copy and move reports:collisions, complete source manifests/empty directories, Markdown/Canvas refs, completed acknowledgements and remaining-only retry; Closed children .4/.5 guard queued naming and directory changes.
- **Preserve live panes and exact bytes with external/root changes.** FilesBatches move/copy cohorts:independent dirty editor/session/CodeMirror document/selection/Undo/history/frame/pin/group and original-byte assertions; Seven meaningful stale-owner regressions plus actual same-root Vault.beginSelection/fresh review; Earlier child reports preserve actual changed-root/source/window refusal.
- **Do not infer completion from an old score/retry; retain version, failure and intentional-extension limits.** FilesBatches acceptance.json separates9accepted and9excluded cohorts; Promoted verification270artifacts/2675ZIPmembers; raw promotion receipt and seven captioned PNGs; Private full default failed Mermaid HTTP fixture; parent fixed response consumption and owns combined final default.

## Concrete API gap and completed correction

The retained native loadData/rebuildBookmarkCache bodies exposed a real callable-API gap. MAIN now implements loadData, hasValidData and real owned path/URL indexes, invalidating on load/ack and detecting in-place or equal-JSON item/tree replacement. Held reloads also bind the original document and data revision. Eleven new regressions execute five exact supplied1.12.7 bodies with declared VM/storage/compiler ports. The first 42-case run was34pass/8fail, then42/42; the final focused seven-module set is191/191. See bookmarks-api-evidence.json and its raw/normalized hashes and logs.

Intentional differences are tested, not hidden: host lookup dictionaries are defensive/null-prototype; authoritative missing storage clears old host items while a repeated native undefined load may retain them; malformed host data rejects while preserving last good state; controller writes remain asynchronous exact acknowledgements; guarded item/address identity replaces mutable private-parent metadata. No exact equivalence claim is made for those incompatible private details.

## Evidence and integration state

Files durable manifest b1d2e3f776f9b2762bb4e8453481bab43e2d3be5319b3355e94bb9da44149ab7 verifies270artifacts (271files including manifest), seven captioned PNGs,49groups/18normal hidden windows across9accepted cohorts, and9excluded attempts. All13 functional C2 paths match MAIN; C3 selected-row CSS is present beside independent MAIN styles, so the complete CSS hash intentionally differs.

Bookmarks durable manifest d45defa6b4fb682824ea8ca39ac7f79be6be276bc523eeded76178c63d04f79b verifies53artifacts. Its source a5d3... reports100comparisons (46current,23restart,16real same-root epoch,15before),15strict hidden windows and34captures. All recorded sessions were checked for empty exception/console/dialog arrays, clean final error audit, zero show/focus and normal unforced shutdown. Six integrated paths still match that private delta; two paths changed only for the authorized finite API continuation. Prior private full-default and isolated folding failures remain failures;191focused tests do not replace the combined default gate.

## Remaining closure blockers

- Freeze combined MAIN and pass its complete default/GitHub/TypeScript/native/WASM/published-web gates; older private scores and passing retries are insufficient.
- Complete final MAIN native/OPFS/cache-only application validation with full source/artifact identities, bytes/dirty owners/refusals/restart as applicable, full clean error journals and normal hidden teardown. Include the new Bookmarks callable APIs/cache/presence against ordinary storage, rather than relabelling old private reports.
- Retain a new immutable durable evidence addendum/source binding for final combined MAIN and the finite API continuation; existing private durable manifests remain unchanged.

## Limits and adjacent work

- Selected supplied Obsidian1.12.7 component execution is finite evidence, not full original bootstrap or latest-upstream/default-theme equivalence. Older1.15.1 static child evidence remains version-labelled.
- Physical OS drag/input, arbitrary external/cross-vault transfer, system clipboard/picker, mobile/other native platforms and universal plugin/private APIs are unproved; do not silently call them verified or invent new platform prerequisites.
- Model/FSA locator equality does not establish race-free physical inode identity. Observed rename/object/version refusal evidence stays distinct from unobserved locator-preserving physical replacement.
- Broader recovery UI/direct browser restore, vault-root removal, arbitrary dirty-reference merging, atomic/crash-durable transactions and unrestricted scale remain separate explicit limitations; safe preflight refusal is the supported preservation behavior.
- Legacy Vault.rename save-all counterexample and earlier shutdown failures remain retained; the reviewed Files preserving mutation path is the evidenced path, and neither is claimed a universal shared-policy/reliability fix.

The exact MAIN graph is unavailable; indexing was denied by configured allowed roots and coverage is unknown. This audit used current source and source-bound artifacts without another checkout index.

A separately authorized integration follow-up added explicit default-false isUserIgnored to nine existing metadataCache ports in eight Bases test modules. All181affected tests pass; original integration-focused-1.log (128pass/29fail) is preserved. No production fallback or assertion weakening was introduced. The JSON audit records every final fixture-file hash.

All owned source/test writes are frozen. No source was staged/committed, no hosts/builds/default suite were started, and no tracker was queried or mutated by this audit. Root owns final combined acceptance and any parent closure.

## Frozen MAIN preparation and original first-load clarification

Root subsequently froze MAIN `06f8e8d99bd38a1ffd35817bce57a093faf94b07f9c9e1288c9820da9882c0f3` /1,360inputs, ZIP `0450d0346d2656184d50ae744130b2a59f56b8b96a38beaad2a5b9ba3c3e3cde`; final gates remain root-owned/running. All nine Files replay cohorts are now ported and statically verified under `files-main/`; `files-main-preparation.json` records exact reconstructed bytes/transforms/imports/syntax checks. No application was launched, and the null-asset template refuses execution until root supplies terminal MAIN targets.

The exact supplied Bookmarks constructor was independently retained at offsets3019138–3019431 (SHA38e4e7135024882d1b845994181bc898d3563350932f1075c96d4456d2f9a8af). It initializes `items=[]` and `hasValidData=false`. Executing that constructor plus the exact loader/helpers under declared ports proves first undefined configuration returns true with empty items/false presence, matching MAIN. See `bookmarks-api-initial-load-clarification.json`; no first-missing result mismatch remains. The previously documented repeat-missing retained-items difference is unchanged.
