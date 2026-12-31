# Bookmarks supported target and controller contract

This isolated continuation implements the remaining supported criteria of **Slopsidian-tyv.21** after the accepted tree/drag, observed rename and clipboard children. The unchanged full task is retained in [contract.json](contract.json). Main integration and a green combined full gate remain the parent's responsibility.

The full private default gate **failed: 7,292 / 7,293**, in unchanged editor-folding classification. The separate isolated folding file also has one failure (its range case). Those results remain visible in [tests.json](tests.json), [full failure](full-default-failure.txt) and [isolated output](editor-folding-isolated.log); there is no all-tests-passed claim. Bookmarks **180/180** and separate GitHub-adapter **50/50** passed. The focused set includes 147 default tests and 33 new target/controller tests, so it is not added wholesale to the default count.

The original comparison is explicitly Obsidian **1.12.7**, supplied ASAR SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`. It executes **17 exact retained component bodies / 34 comparisons** with declared class, platform, DOM and storage ports. It does not bootstrap the full original application or claim current-latest, visual equivalence, universal private APIs, physical input or deployment. [Reference bodies and report](reference/report.json).

## Delivered behavior

- File, heading, block, folder, search, graph, URL and group handling preserves the native six-type schema and all opaque root/item/options fields. Mismatched opaque query/URL fields cannot change another type's label. Invalid targets stay stored and refuse opening instead of becoming another file.
- Primary click, middle auxclick, platform Mod+Alt split and Mod+Alt+Shift window use the existing real-leaf navigation pipeline. Alt/Shift selection remains independent. Keyboard opening uses the shared keymap; groups do not fold on middle click.
- File rows dispatch the actual Bookmarks hover source into Page preview, with the exact heading/block link and Component-owned cleanup on render, close and window movement.
- Native-shaped file/URL/view lookups use last depth-first whole-path semantics, excluding heading/block variants, with null-prototype dictionaries for safe opaque keys.
- `addItem`, `editItem`, `removeItem` and `moveItem` persist through the existing guarded acknowledgement path. These host APIs return promises; native private mutation methods are synchronous/debounced. Callers await acknowledgement and reacquire live item references afterwards. `editItem` saves the caller-edited live item; a rejected IO does not undo the caller's prior in-memory edit, so reload authoritative data after a refusal.
- Exact document/data/root/ancestor/child-array/item identity, complete JSON, version, vault epoch, configuration owner/provider and config-directory checks retire queued writes, navigation and reloads. A retired provider cannot acquire a later same-root scope. A real earlier-scope receipt remains durable but is not adopted into the old document; the current scope reads it normally.

## Scope of verification

[Current native/OPFS/cache-only](runtime/current.json): **46** checks. [Fresh processes, same original profiles/origin and no reseeding](runtime/restart.json): **23**. [Real same-root App.setVault queue and durable-acknowledgement intervals](runtime/epochs.json): **16**. [Same gestures/fixtures against immutable prior C5 artifacts](runtime/before.json): **15**. Total: **100** runtime comparisons, **15** strictly hidden windows, **34** captures; no unexpected dialogs, console exceptions or persisted error records, and normal unforced shutdown in every accepted cohort.

The ordinary writable cohort keeps an exact independent pinned dirty peer through Bookmarks actions and the preserving adapter namespace rename, including editor/document/selection/history/undo identities. Old-path reuse does not transfer renamed typed targets to a replacement, and all original note/binary bytes remain exact. Restart validates complete acknowledged metadata and physical configuration hashes. Cache-only cohorts perform zero Bookmarks writes and verify every original cached blob. URL dispatch uses an explicitly owned sender port that suppresses the actual OS/browser opener; no external URL is opened and no OS clipboard is used.

The prior selection/drag/menu, observed rename, and clipboard work remains supported by its accepted children plus the current overlapping regressions: [tree/drag](../../BookmarkTreeDrag/2026-12-29/README.md), [target identity](../../BookmarkTargetIdentity/2026-12-30/README.md), [clipboard](../../BookmarkClipboard/2026-12-30/candidate-5/README.md). Arbitrary OS transfer, universal plugin/private tree APIs, mobile/other native platforms, unseen physical file identity and crash-durable whole-vault transactions are not inferred from these supported criteria.

An explicit legacy `Vault.rename` still invokes FileManager's save-all default. The separate counterexample is retained and reported to the parent; this Bookmarks delta does not claim to change that shared file-management policy. See all [excluded attempts and boundaries](excluded-attempts.json).

## Source and artifacts

Isolated core: `a5d3ba91cc762ba9ad726b8bc463170397f2b991b867050ab10c634642962e25` / **1336 inputs**. [All eight baseline/final raw and normalized hashes](delta.json), [whole source model](source.json), [CRC/raw/normalized source archive and 1,134-member stage binding](artifacts.json). This is local isolated working-source evidence, not proof of main integration or deployment. Source and tests stayed frozen during all accepted artifact/runtime gates.

## Reviewed captures

All images below are actual local synthetic fixtures at 1600x1000, inspected for readability and principal state. Themes are default dark/native and default light/OPFS. [Image hashes, captions and original provenance](captures.json).

**before-modified-tab.png.** Prior immutable C5 native build, dark theme: the same Mod+Alt row gesture opens another tab in the Bookmarks group instead of an independent split.

![before-modified-tab.png](captures/before-modified-tab.png)

**after-modified-split.png.** Final isolated native build, dark theme: Mod+Alt creates the real split at the right; the independent pinned dirty Peer remains unchanged.

![after-modified-split.png](captures/after-modified-split.png)

**heading-hover-dark.png.** Final isolated native build: the registered Page preview is actually shown for the saved heading. The controlled unrelated draft remains unsaved.

![heading-hover-dark.png](captures/heading-hover-dark.png)

**watched-rename-dark.png.** Observed adapter namespace rename updates file/heading/block labels to Renamed; later old-path reuse leaves those targets on the renamed original. Unknown future path metadata is retained.

![watched-rename-dark.png](captures/watched-rename-dark.png)

**overview-light-opfs.png.** Genuine local OPFS build, light theme: all six schemas, heading/block targets, duplicate records, intentionally missing/malformed targets, nested groups and opaque future item are visible.

![overview-light-opfs.png](captures/overview-light-opfs.png)

**controller-roundtrip-light.png.** Genuine OPFS after acknowledged add/edit/move/remove controller roundtrip: the exact original bookmark structure and the independent pinned draft are retained. The API receipts in runtime/current.json substantiate the write sequence.

![controller-roundtrip-light.png](captures/controller-roundtrip-light.png)

**cache-only-graph.png.** Local synthetic cache-only repository fixture: a real saved Graph preset opens with its own options while the GitHub read-only indicator remains visible; no live repository or external request is used.

![cache-only-graph.png](captures/cache-only-graph.png)

**fresh-process-block-light.png.** Fresh hidden process, same original OPFS profile/origin without reseeding: renamed saved block preview and all opaque/nested records restore.

![fresh-process-block-light.png](captures/fresh-process-block-light.png)

**same-root-acknowledged.png.** Real same-root App.setVault probe after normal re-selection: the current scope reads the physically acknowledged earlier-scope record. The retired document never adopted it; the structured queue/receipt evidence is runtime/epochs.json.

![same-root-acknowledged.png](captures/same-root-acknowledged.png)

## Reproduction

The actual collectors, fixture and hidden-session helper are retained under [reproduce](reproduce). Their relative imports expect a fresh owned `.runtime/<campaign>` directory in an authorized checkout. Use a fresh output name and explicit source/package/web target, preserve signature verification, and never run a writer over an old sealed campaign.

`node --test tests/bookmark-targets.test.mjs tests/bookmarks.test.mjs tests/bookmark-tree.test.mjs tests/bookmark-renames.test.mjs tests/bookmark-context-menu.test.mjs tests/bookmark-file-actions.test.mjs tests/bookmark-clipboard.test.mjs`

`node .runtime/<campaign>/check-apps.mjs apps-N`, then `check-restart.mjs apps-N restart-N`; `check-epochs.mjs epochs-N` uses the real App.setVault with explicitly declared lifecycle barriers. `--before` selects only the immutable prior supplied artifacts. All launch paths enforce invisible, unfocused windows; never launch a foreground desktop or read/write the user's OS clipboard.
