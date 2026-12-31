# Show all file types — 2026-12-30

Verified scope: **Slopsidian-v16.15.3**, under the existing Settings, visual-defaults and menu-inventory parents. **Show all file types** now controls unsupported rows in both Files presentations, follows actual extension registration, and exposes the independent Quick switcher option. The picker preserves the reference's image-filter precedence and saved choices. A delayed dialog-close event also no longer closes newly reopened Settings.

The immutable before build is Slopsidian source `b578160e1b21500819a6ee656c219c62f91eaa91c0fa33480300f208124099ec`. The accepted source is **`25e47c30e5607d0df83073c82145ce54d459d197435bc1fce12233c40f469171`**, with 1,322 normalized core inputs and 25 changed paths. The original comparison is pinned to the supplied **Obsidian 1.12.7**, default theme. These screenshots show actual **local synthetic runs**, with emulated light/dark system colors. They establish the stated local behavior; deployment, a live authenticated GitHub integration and latest/full-app equivalence remain outside this result.

![Before: unsupported rows in both Files presentations](images/before-native-before-files-tree.png)

![Current: unsupported rows hidden in both Files presentations](images/current-native-files-tree-default.png)

![Current Files preference](images/current-native-files-setting-light.png)

## Behavior

| Consumer | Accepted behavior |
| --- | --- |
| Files and links | Positive **Show all file types** switch, canonical `showUnsupportedFiles`, default false. Opening and canonical-key search make no preference writes. The existing owned save queue retains opaque data and only writes an explicit Boolean choice. |
| Both Files presentations | The Razor-backed sidebar and workspace Files pane hide unsupported extensions by default. An acknowledged global change or extension registration updates both, preserving file objects, enumeration, pane filters/folds and unrelated dirty document/editor/session/selection/Undo/history. |
| Quick switcher option | The global preference controls whether **Show all file types** is offered in plugin settings. It does not erase or gate an already saved independent switcher choice. A changed field inventory refreshes even when the plugin document version has not changed. |
| Picker categories | Markdown, Canvas and Bases follow the original dedicated category. Images follow **Show attachments**, including when the independent all-types choice is true. Other types follow the saved all-types choice, or Show attachments plus a registered view. |
| Dynamic extensions | Actual workspace extension registration/unregistration updates Files, MetadataCache support and an open picker. Hidden or disconnected rows cannot activate through retained gestures. The synthetic view creator is registered but never opened; this proves registry behavior rather than arbitrary plugin compatibility. |
| Independent core draft | A field-only change retains the form and input identities and their draft values. The unavailable field is hidden and stale Save is disabled/refused before IO. Explicit Back/reopen adopts the current field inventory. Root/vault/adapter/config-dir and detached-form guards remain active. |
| Imported data | Native, OPFS and cache-only providers use the original JavaScript truthiness for imported global values without rewriting them. Nine raw values are exercised through the real API/cache provider. Explicit control edits remain Boolean validated. Old retained controls cannot save after an external document replacement. |
| Saves and close | Inline refusal vetoes close until explicit retry. Three real queued acknowledgements preserve the newer toggle while an older save completes; close waits for all accepted writes. Late close events from an earlier dialog do not retire a reopened dialog, while a genuine external close still drains. |

The [Files inventory](inventory.md) accounts for all **18 static supplied-original setting names**. Eight remain unexposed; trash choices/defaults and broader rename behavior remain partial. The [primary Settings help](https://obsidian.md/help/settings) corroborates the global setting and supplies newer comparison leads. Exact filter ordering and saved-choice behavior come from the supplied local artifact, rather than an inference from that documentation. Latest-app comparison remains with the open parents.

## Verification

**6,901 default + 50 separate GitHub-provider = 6,951 non-overlapping tests pass**, with **136 overlapping focused checks**. This iteration adds 25 regressions: 24 in the default suite and one in the separate provider suite. The delayed-close regression is retained failing before the fix and passing afterward. TypeScript, the required Debug API host build, isolated unsigned desktop packaging, standalone WASM publishing and asset/static serving pass on the accepted core identity.

The [accepted current matrix](../../../../.runtime/settings-file-types-2026-12-30/actual-apps-6/report.json) and [immutable before matrix](../../../../.runtime/settings-file-types-2026-12-30/before-apps-4/report.json) cover **41 accepted groups across nine wholly hidden windows**. Show/focus counts are zero, shutdown is normal and unforced, browser quit is acknowledged, and full main/auxiliary error audits are clean. Each current host acknowledges ten observed **public `configuration.write` app calls**. Raw canonical fixture updates, physical imports and plugin saves are declared separately; that count is not all configuration IO.

Each current host exercises all eight global/attachment/all-types option vectors against the isolated original corpus, seven resolved generated file links and two distinct Files presentations. Six immediate close/reopen cycles observe all twelve real delayed dialog-close events per host, without preference writes. The three current hosts therefore cover 24 option vectors and 36 delayed close events.

| Host | Persistence and state evidence |
| --- | --- |
| Native filesystem | All 14 untouched seed files retain exact bytes, including BOM/CRLF/non-ASCII notes, appearance and core enablement. Complete final app and switcher JSON match effective preferences. The independent manual draft survives the workflow and only the controlled fixture insertion is undone at the end. |
| Genuine OPFS | The same 14 untouched seed hashes are checked through actual directory/file handles. Complete final app and switcher JSON match effective preferences. This is Chromium OPFS, rather than a mocked filesystem. |
| Cached read-only repository | All original cached blobs remain byte-identical. Full app overlay data/version and the core overlay's intentional Boolean branch/version are checked directly in IndexedDB. Effective plugin settings retain remote opaque keys; those keys need not be duplicated in the local branch. Observed external fetches remain empty. |

The synthetic fixture has 16 seed files: Markdown, SVG, Canvas, Bases, unsupported and extensionless files, a custom extension, an unsupported-only folder and opaque app/plugin documents. The observed Canvas/Base registry entries are explicit corpus inputs, not evidence that every original viewer or disabled-plugin state is implemented. No unknown-file external opener or microphone recording runs. The hidden-row opener wrapper is a declared fail-closed boundary with zero interventions.

The [original-component report](../../../../.runtime/settings-file-types-2026-12-30/reference-cases/report.json) contains **288 global support + 128 switcher filter comparisons = 416 exact matches**, plus nine Files-control cases, nine actual switcher settings cases, four switcher initializer cases, nine visibility updates and five extension-normalization cases. Eleven unmodified definitions, defaults and original English data are offset/hash bound to the supplied inner ASAR and its actual members. Only isolated functions/data execute with declared component/base/inheritance/registry/translation/scope-registration/class-list ports. The full suggestion method is inventoried, not executed with all bookmarks/recent/search infrastructure. The original module/bootstrap is not run, and the known outer-launcher integrity limitation remains.

Fresh structural discovery found no exact-checkout index; indexing was refused outside the configured allowed root. Focused source reads and literal searches were used without changing that boundary or borrowing another checkout's index. The retained bounded REA analysis has explicit unknowns and does not establish full-runtime equivalence.

## Evidence and retained attempts

The [receipt](../../../../.runtime/evidence/settings-file-types-2026-12-30/receipt.json) binds current outputs, four CRC/raw/normalized source archives, 1134 portable/staged members and **26 unchanged preceding receipts**. A [separate verification pass](../../../../.runtime/settings-file-types-2026-12-30/closeout-verification.json) rehashes them, verifies original artifact offsets/English data, checks the Debug host identity, and rereads native seed bytes and complete persisted JSON. The preceding Files/Wikilinks evidence remains unchanged.

Portable ZIP SHA-256: `3bcf1720275139f66ee8de195eeaef744954390ed13cf405459959d278670449`.

Candidate 2 exposed separate Razor and cached-provider consumers that needed the preference. Its first full test attempt used a stale prebuilt Debug API host; the rebuilt run is retained separately. Candidate 3 passed the complete suite and an initial hidden matrix, but later repeats revealed the genuine delayed-close race. Candidate 4 includes the reproduced regression and fix. Failed original extractors, missing test-port updates, corrected stale-form expectations and collector attempts remain retained and excluded. Before attempts 1–2 used an incorrect picker selector and then an incorrect unchanged-file exclusion. Current attempts 1–2 exposed the missing consumer and a quoted selector; attempts 4–5 retain the delayed-close failures and diagnostic state. No error arrays or audit logs were cleared or broadly allow-listed.

The existing dependency advisory **Slopsidian-5ke.13** stays open; its NU1903/GHSA-rqwp-67g9-2w53 warning remains in applicable build logs. Existing CA1416 warnings in untouched native trash code are retained. The complete Settings, visual-defaults, menu, SDK, adapters and filesystem contracts remain open. No source staging/commit/push, deployment, signing/security-policy changes or remote Beads sync occurred.

`git diff --check` against the older HEAD reports two EOF blank lines. The [baseline comparison](../../../../.runtime/settings-file-types-2026-12-30/baseline-whitespace.json) verifies that both already exist in the exact immutable before archive and retain the same trailing newlines; they were not introduced by this iteration.

## Captures and reproduction

All 24 selected original PNGs were opened directly for readability and clipping. Main views are 1280×900 and separate dark Settings views 700×740; these are desktop widths. The synthetic fixture, layout, theme and viewport match before/current captures, while the before peer is clean and writable current peers carry the deliberately controlled manual draft. Long Settings pages scroll; captures describe the visible region. [Image metadata and hashes](image-review.json) bind each durable copy to its actual host capture.

- [Before / native / light: both Files presentations show unsupported files while the global switch is absent.](images/before-native-before-files-tree.png)
- [Before / opfs / light: both Files presentations show unsupported files while the global switch is absent.](images/before-opfs-before-files-tree.png)
- [Before / readonly / light: both Files presentations show unsupported files while the global switch is absent.](images/before-readonly-before-files-tree.png)
- [Before / native: the saved all-types choice incorrectly overrides the separate image filter.](images/before-native-before-switcher-images.png)
- [Before / cache-only: the conditional plugin option remains stale at an unchanged plugin version.](images/before-readonly-before-stale-all-types-control.png)
- [Current / native / light: both actual Files presentations hide unsupported rows without deleting Vault objects.](images/current-native-files-tree-default.png)
- [Current / opfs / light: both actual Files presentations hide unsupported rows without deleting Vault objects.](images/current-opfs-files-tree-default.png)
- [Current / readonly / light: both actual Files presentations hide unsupported rows without deleting Vault objects.](images/current-readonly-files-tree-default.png)
- [Current / native / light: Show all file types defaults off; opening makes no preference writes.](images/current-native-files-setting-light.png)
- [Current / opfs / light: Show all file types defaults off; opening makes no preference writes.](images/current-opfs-files-setting-light.png)
- [Current / readonly / light: Show all file types defaults off; opening makes no preference writes.](images/current-readonly-files-setting-light.png)
- [Current / native / dark: the Files control after explicit save failure and recovery.](images/current-native-files-setting-dark.png)
- [Current / native: stored all-types remains effective but images still follow Show attachments.](images/current-native-switcher-images-filtered.png)
- [Current / genuine OPFS: enabled global preference exposes the independent Quick switcher option.](images/current-opfs-switcher-control-visible.png)
- [Current / cache-only: disabled global preference hides the independent Quick switcher option.](images/current-readonly-switcher-control-hidden.png)
- [Current / native: actual custom extension registration updates the open picker. The synthetic creator is declared registry evidence.](images/current-native-registered-custom-type.png)
- [Current / native: a field-only inventory change retains the independent draft and refuses stale Save.](images/current-native-conditional-core-draft-retained.png)
- [Current / cache-only: an imported opaque truthy global value remains intact until explicit Boolean intent.](images/current-readonly-imported-flag-retained.png)
- [Current / genuine OPFS: declared write refusal remains inline and vetoes close.](images/current-opfs-file-type-save-failure.png)
- [Current / native / actual separate dark Settings window at 700×740; desktop narrow view.](images/current-native-separate-file-types-narrow.png)
- [Current / opfs / actual separate dark Settings window at 700×740; desktop narrow view.](images/current-opfs-separate-file-types-narrow.png)
- [Current / readonly / actual separate dark Settings window at 700×740; desktop narrow view.](images/current-readonly-separate-file-types-narrow.png)
- [Current / native: a newer toggle choice remains visible while an older real save is held.](images/current-native-newer-global-choice-pending.png)
- [Current / genuine OPFS: reopening after queued close shows the final acknowledged canonical value.](images/current-opfs-acknowledged-global-choice.png)

For fresh reproduction, restore an exact source archive in an isolated checkout with the installed dependencies and local SDK. Copy campaign helpers into a **new sibling directory** under `.runtime`; do not rerun writers over sealed evidence. Retain relative imports and the explicit immutable-before build identity, and use unused collector/output directory names.

Build the Debug API host before `node tools/test.mjs`, because the suite launches its prebuilt DLL. Run `node --test tests/github-vault.test.mjs` separately, `node node_modules/typescript/bin/tsc --noEmit`, and the focused set: `tests/file-type-policy.test.mjs`, `tests/core-settings-refresh.test.mjs`, `tests/settings-builtins-host.test.mjs`, `tests/shell-explorer-chrome.test.mjs`, `tests/sidebar-explorer.test.mjs`, `tests/settings-controller.test.mjs`, `tests/file-explorer.test.mjs`. Build with `node tools/package-desktop.mjs --isolated-work --no-installer`; publish and verify with `node tools/publish-web.mjs --out <new-output>` and `node tools/verify-web.mjs --out=<new-output>`.

The copied `reference-cases.mjs` compares the pinned supplied artifact with declared ports. `check-apps.mjs <candidate-name> <unused-output-name> [--before]` launches only owned hidden hosts, separate synthetic vaults/profiles, genuine OPFS and cache-only fixtures. Set the supplied local SDK on PATH and preserve the package/WASM identities. No foreground desktop/browser automation or clipboard manipulation is needed.
