# Tab-group menus, stacking and captured bookmarks

Verified bounded delivery for Beads `Slopsidian-v16.14.17`. These are unmodified, individually opened screenshots of the actual local application using explicitly synthetic notes and an owned local Web page. They are local runs, not deployment or third-party integration evidence. Earlier failed attempts and superseded source stamps remain retained and unaccepted.

The chevron opens a source-owned Tab list with view titles/icons, one checked current tab, Stack/Unstack, pin-aware prepared Close all and public `tab-group-menu` contributions. Sidebars list their tabs while omitting stacking and bulk close. Stacking reuses live headers and leaf containers, uses sticky vertical rails and a horizontal track, and reveals the selected pane on selection, restoration and resize. Ordinary manual scrolling stays under user control. The workspace command and normal/stacked tab-strip scrolling, keyboard reorder and trusted rail drag share the existing movement guards.

Bookmark N tabs captures all eligible children, including hidden duplicate files, Search, Graph options and a committed native Web target. The title-focused review creates one new named group in the selected existing parent, saving independent ordered targets through one serialized configuration mutation. Unknown fields survive. Inline failure keeps the draft for retry; read-only writers stay visibly disabled. Owner/configuration/provider/window/target changes retire stale actions.

Actual stored layout and bookmark JSON below records main/popup stacking, current tabs, pins, independent target snapshots and restoration. Both native and OPFS reopen their genuinely saved main/popup stacks and bookmark data. The OPFS phase uses the normal Recent Reconnect button after reload, without invoking a picker. Strict editor/frame/original-owner preservation is proved before this deliberate lifecycle boundary; reconstructed JSON layout data and physical bookmark bytes are checked afterward.

Five build/check steps pass on source `297a39d304ec47d21a6ce3da4aab3b7c713eb96fe1846015d48366f716495e64` (1191 inputs), with 5775 default tests across 295 modules, 49 separate GitHub-vault tests, 183 focused checks and 164 regression checks. All 82 UI checks pass (native 64, OPFS 10, cached read-only 8). 11 windows remain hidden/unfocused with zero show/focus. Nine exact native seed files and the original source/configuration/layout/recents/theme/owned-popup cleanup are verified. See [runtime details and limits](validation.json) and [capture provenance](manifest.json).

## Reproduction

From Code, use the installed Node and local .runtime/dotnet SDK: `node node_modules/typescript/bin/tsc --noEmit`, `node tools/build.mjs`, Debug native `dotnet build src/RonSijm.Slopsidian/RonSijm.Slopsidian.csproj --configuration Debug --no-restore`, `node tools/publish-web.mjs --no-restore` and `node tools/verify-web.mjs`. Run the repository's complete default test-file list plus `tests/github-vault.test.mjs`.

For UI validation set `SLOPSIDIAN_SMOKE_FOREGROUND=0` and a fresh `SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR`; run `node tools/smoke.mjs --tab-group-menu`, `node tools/document-actions-web-smoke.mjs --tab-group-menu --output=<fresh-directory>`, and `node tools/settings-web-smoke.mjs --tab-group-menu --output=<fresh-directory>`. Keep native evidence runs sequential; writable/read-only browser fixtures are isolated and may run in parallel. Each command performs actual owner/byte/layout/popup cleanup and writes its report. The genuine pre-product baseline used only the preserved baseline harness and unchanged pre-product product hashes, not the current implementation.

## Actual stored configuration

- [native: tab-group-persisted-layout](native-tab-group-persisted-layout.json) — actual 7802-byte storage readback.
- [native: tab-group-persisted-bookmarks](native-tab-group-persisted-bookmarks.json) — actual 819-byte storage readback.
- [native: tab-group-reload-restored-layout](native-tab-group-reload-restored-layout.json) — actual 1216-byte storage readback.
- [native: tab-group-saved-bookmarks](native-tab-group-saved-bookmarks.json) — actual 2590-byte storage readback.
- [opfs: tab-group-persisted-layout](opfs-tab-group-persisted-layout.json) — actual 7390-byte storage readback.
- [opfs: tab-group-persisted-bookmarks](opfs-tab-group-persisted-bookmarks.json) — actual 773-byte storage readback.
- [opfs: tab-group-reload-restored-layout](opfs-tab-group-reload-restored-layout.json) — actual 2189-byte storage readback.
- [opfs: tab-group-saved-bookmarks](opfs-tab-group-saved-bookmarks.json) — actual 2292-byte storage readback.

## Limits and remaining work

- Actual synthetic local application in hidden offscreen/unfocused windows; no physical clipboard, system picker, external-browser launch, OS tear-out or foreground/input claim.
- The retained default 1.15.1 static JS/CSS contract is the comparison reference. This is not a fresh latest-upstream runtime side-by-side equivalence claim.
- Native Web targets use an owned local HTTP page and real committed Web viewer state. WASM intentionally has no native Web viewer provider.
- Only the first final configuration write is a declared rejection boundary for retry testing. A synthetic API ItemView supplies the close veto and retained frame probe. All ordinary saves, storage reads, prepared closing and workspace transitions are real.
- Browser initial mounting uses the declared genuine-OPFS picker return boundary. After Page reload the actual Recent Reconnect button uses the unchanged stored handle; the initialization boundary receives zero picker calls and is removed.
- Strict original live-object identities are checked before the separate intentional lifecycle phase. Reload/restart recreates views, checks saved data/stacked state/selection/viewport reveal, then restores JSON layout values, recents and actual bookmark bytes; JSON object-key ordering can change.
- Broader edge splits, OS tear-out, group rebalancing, complete Bookmarks/private APIs and the wider menu/latest-upstream comparisons remain open in Beads.
- Exact-root codebase graph access is unavailable/outside the index allow-root. Material structural findings were checked against current source; no graph-based absence claim is made.

## before: tab-group-before-main

Actual pre-product synthetic OPFS main group: three ordinary tabs, no Tab list dropdown or stacking command. Baseline product hashes match the preceding accepted source.

![Synthetic local tab-group-before-main](before-tab-group-before-main.png)

## before: tab-group-before-popup

Actual pre-product synthetic OPFS popup group: three ordinary tabs, no Tab list dropdown or stacking command. Baseline product hashes match the preceding accepted source.

![Synthetic local tab-group-before-popup](before-tab-group-before-popup.png)

## native: tab-group-menu-dark

Dark dropdown with ordered actual file/Search/Graph/custom/Web children, selected check, Stack, Bookmark and pin-aware Close all.

![Synthetic local tab-group-menu-dark](native-tab-group-menu-dark.png)

## native: tab-group-stacked-frame

Selected far custom pane with its retained input and iframe; sticky vertical rails and horizontal pane track reuse actual live DOM.

![Synthetic local tab-group-stacked-frame](native-tab-group-stacked-frame.png)

## native: tab-group-bookmark-review

Native Add 7 bookmarks review, including hidden duplicate files, Search, Graph and the committed owned local Web page.

![Synthetic local tab-group-bookmark-review](native-tab-group-bookmark-review.png)

## native: tab-group-bookmark-retry

Declared first final-write refusal: inline error retains the editable name and chosen parent; the subsequent retry uses real storage.

![Synthetic local tab-group-bookmark-retry](native-tab-group-bookmark-retry.png)

## native: tab-group-popup-stacked

Actual popup document with its own horizontal three-note stack and vertical headers.

![Synthetic local tab-group-popup-stacked](native-tab-group-popup-stacked.png)

## native: tab-group-popup-bookmark-review

Actual popup source-document review; Cancel retains the configuration and other owners.

![Synthetic local tab-group-popup-bookmark-review](native-tab-group-popup-bookmark-review.png)

## native: tab-group-menu-light

Light-theme group dropdown with native icons, one selected check and correct sections.

![Synthetic local tab-group-menu-light](native-tab-group-menu-light.png)

## native: tab-group-narrow

Actual 420px viewport dropdown remains within its viewport; the main stack remains horizontally scrollable.

![Synthetic local tab-group-narrow](native-tab-group-narrow.png)

## native: tab-group-reloaded-popup

Actual file-only stacked popup recreated from real saved layout after a native process restart.

![Synthetic local tab-group-reloaded-popup](native-tab-group-reloaded-popup.png)

## opfs: tab-group-stacked-dark

Actual writable OPFS dark stack with pinned duplicate-file rails and the independent dirty peer.

![Synthetic local tab-group-stacked-dark](opfs-tab-group-stacked-dark.png)

## opfs: tab-group-stacked-light

Actual writable OPFS light-theme stack; only presentation changes while original notes and views remain owned.

![Synthetic local tab-group-stacked-light](opfs-tab-group-stacked-light.png)

## opfs: tab-group-reloaded-main

Main file stack restored after Page reload and actual Recent Reconnect with the unchanged stored genuine OPFS handle.

![Synthetic local tab-group-reloaded-main](opfs-tab-group-reloaded-main.png)

## opfs: tab-group-reloaded-popup

Actual OPFS popup stack restored from saved layout after Recent Reconnect.

![Synthetic local tab-group-reloaded-popup](opfs-tab-group-reloaded-popup.png)

## readonly: tab-group-readonly

Genuine cached read-only group: Unstack and Close all are available; Bookmark 6 tabs is visibly disabled.

![Synthetic local tab-group-readonly](readonly-tab-group-readonly.png)

## readonly: tab-group-sidebar

Actual read-only sidebar group omits Stack/Unstack and Close all, retains its selected file, and disables Bookmark.

![Synthetic local tab-group-sidebar](readonly-tab-group-sidebar.png)

## readonly: tab-group-narrow

Actual cached read-only 420px dropdown; supported navigation/stacking remain available without a writer dialog.

![Synthetic local tab-group-narrow](readonly-tab-group-narrow.png)
