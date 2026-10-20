# Files, Outline and empty-tab consistency, 2026-11-28

This default-theme UI/UX pass aligns the primary Files and Outline controls and the empty-tab actions with the retained Obsidian 1.15.1 reference. It also removes automatic first-note opening in a fresh regular vault. Full UI/UX and roadmap parity remain open.

## Delivered behavior

- Legacy sidebar and dockable Files share New note, New folder, Sort, Auto reveal and the combined Collapse/Expand action, with the observed canonical glyph families and live accessible states. More retains the additional supported actions. Selecting one closes the disclosure before handing focus to a file, menu or replacement view; hidden controls no longer become the menu's focus or position anchor.
- The legacy Razor tree now supports all six existing sort orders, including natural numeric names and modified/created timestamps, through the guarded current-vault bridge. The recursive component passes the selected value into nested folders. Its existing tree and note callbacks remain owned by Razor. Auto reveal and folder folds use saved sidebar view preferences and restore without taking editor focus; an explicit saved auto-reveal selection also applies when the new owner first becomes ready.
- Legacy and dockable Outline use compact Search, Follow cursor and Collapse/Expand controls. Dockable More retains Follow active note and explicit Expand. Legacy filtering keeps the input node and keyboard focus, displays matching original headings with their ancestors and clears through Escape. Filter folds do not replace the unfiltered folds; navigation retains the original source-version checks. Legacy filter and follow preferences are stored with the sidebar view options.
- Plain Files/Outline filters ignore combining accents and fold the supported special letters, including Straße/strasse and Łódź/lodz. Only matching text is normalized: raw paths, heading labels, identities, order and source bytes remain unchanged. This does not replace the wider query language, ranking or regex semantics.
- Empty tabs offer the observed quiet icon actions: New note, conditional New base/New canvas and Go to file when the vault has entries. An implemented Web viewer homepage action remains conditional on its own availability. Controls reflect live core plugins, command availability and read-only state. Surviving buttons retain their identity and focus, removed focused controls choose a nearby enabled action, and retired views or vault roots cannot run retained actions.
- Empty-tab shortcut hints come from the real hotkey manager. Saved changes refresh through configuration observation; unsaved programmatic overrides refresh on the next pointer/focus interaction because that manager has no change event. A clean regular profile with existing notes and no saved layout/recents stays on the empty tab. Existing workspace restoration remains the normal path for saved layouts.

## Current validation

All five build/verification steps pass: TypeScript, UI bundle, native Debug, published WASM and static-web verification. The complete `npm test` roster retains all 225 starting modules and adds three modules: **4116/4116 tests in 228 modules**, plus **49/49 separate GitHub checks**, with no skipped or cancelled tests.

**11 fresh background collections / 161 checks** use canonical source fingerprint **e1356609ddd7e320535cd62a53ba9d447ff5f11f421a6f66bc95bd497dccc5a5** (1004 inputs), with held build identities:

| Collection | Checks |
| --- | ---: |
| Desktop navigation-controls | 25 |
| Desktop menus | 12 |
| Desktop outline-panes | 15 |
| Desktop editor-chrome | 24 |
| Desktop settings-workflow | 10 |
| Desktop modal-focus | 16 |
| Desktop reported-plugins | 12 |
| Desktop appearance-themes | 16 |
| Desktop autosave | 14 |
| Published WASM navigation | 8 |
| Published WASM settings | 9 |

The new native collection uses a fresh owned profile, existing Welcome note and no seeded Obsidian/Slopsidian workspace. Its first observation precedes fixture notes or layout changes. It exercises actual core enable/disable, a versioned hotkey override, the six-choice checked sort menu with actual ascending/reverse natural-name and modified-time ordering on nested Razor rows, auto reveal, fold toggles, actual More/menu handoffs and both Outline/Files filters. Trusted input, note owners, CodeMirror Text/selection/history/Undo/Redo and original/owned physical note bytes are checked. Fixture cleanup restores the original owners/core/hotkeys and five known configuration/layout files, then removes only its unchanged owned notes. All unexpected error journals, including final teardown, remain refused.

The separate browser navigation collection loads the real published dotnet.native WASM runtime with Node integration disabled. It uses an actual cache-only, read-only GitHub mount: creation actions are disabled, Go to file works, Razor ordering changes, auto reveal retains focus and both Outline/Files surfaces filter original Unicode names. Closing its two temporary dock panes retains the original source view, document and selection. Cached repository blobs remain unchanged, with no raw/API downloads or OS folder picker. This read-only run does not establish editable browser-folder, source-edit/Undo or service acceptance. The native directory fixture is not relabelled as read-only acceptance.

**20 selected images were individually reviewed**, including current navigation states, selected related regressions and retained original/correction frames. Each remains tied to its real source identity and hash. [Current empty tab](../../.runtime/evidence/navigation-consistency-validated-2026-11-28/workflows/desktop-navigation/navigation-controls/navigation-empty-desktop.png), [Files](../../.runtime/evidence/navigation-consistency-validated-2026-11-28/workflows/desktop-navigation/navigation-controls/navigation-legacy-files-desktop.png), [Outline](../../.runtime/evidence/navigation-consistency-validated-2026-11-28/workflows/desktop-navigation/navigation-controls/navigation-legacy-outline-desktop.png), [read-only browser empty tab](../../.runtime/evidence/navigation-consistency-validated-2026-11-28/workflows/browser-navigation/navigation-web-smoke-empty-read-only.png).

All test windows stay hidden, nonfocusable and absent from the taskbar. Continuous native window audits and **4108 read-only foreground samples show zero focus intrusions**. The native navigation renderer uses 1024×800 at DPR1 for comparison; physical DPI/native-frame equivalence is not inferred. Real picker, clipboard, OS drag/window focus, IME and screen-reader tests remain deferred. Reproducible background entry points are `npm run smoke:navigation-controls` and `npm run smoke:navigation-controls:web`.

## Reference, corrections and failed attempts

The official [1.15.1 release notes](https://obsidian.md/changelog/2026-11-12-desktop-v1.15.1/) still identify the current public desktop release when checked for this pass. Retained runtime frames and the exact shipped app.js establish the four default empty actions and five/three primary control families. The shipped missing-workspace/recent-file fallback creates an EmptyView; the unrelated Sandbox start note is a different path. The retained reference uses installer 1.12.7, so the latest installer, native chrome, physical DPI and exact tooltip text not captured in that evidence are not claimed. Static toolbar findings and source ranges are retained with their raw artifact hashes; they are not invented live observations.

The prior Settings expanded-list PNG already paints all five preferences. My earlier reading missed the fifth row. A separate review and pixel-verified lossless enlargement establish that the accepted PNG and candidate copy are byte-identical. [Correction proof](../../.runtime/evidence/navigation-consistency-validated-2026-11-28/proof/settings-search-capture-correction.json). The original Settings receipt and its mistaken observation remain untouched; the current report corrects that interpretation. No capture workaround was introduced.

An initial full suite passed 4089/4116 and failed 27 Menu UX cases because their old icon double lacked the two exports now imported by the controls. Only that mock was extended; all its assertions remain. The next complete suite passed 4116/4116 plus 49 GitHub checks, but the actual hidden native run then failed nested reverse ordering after its first eight navigation checks. The recursive Razor string parameter was a literal instead of an expression. The actual nested sort check remains unchanged and the current renewal above follows the corrected binding. Both original failures are retained separately from current acceptance. A one-off raw/canonical hash comparison also produced a false concurrent-edit warning; the corrected comparison uses the repository's newline-normalized source identities and found only the two intended edits at that point.

The next hidden browser attempt passed its first four checks, then correctly refused a trusted click on Outline while the right sidebar was closed. Its failure frame and clean hidden shutdown are retained. The scenario now opens the sidebar through its normal visible toggle before interacting; the visibility guard remains unchanged.

The [validated local snapshot](../../.runtime/evidence/navigation-consistency-validated-2026-11-28/receipt.json) retains current logs/reports, source and artifact identities, selected visual observations, failed attempts and workspace-preservation checks. Initial dirty files, HEAD, index, lockfile, starting CSS bytes and all six preceding receipt trees remain checked separately. No staging, commits, pushes, signing or machine-policy changes were made.

## Still open

- Full original context-menu inventories, exact tooltip wording, browser/native created-time sort acceptance, broader Files/Outline grammar and behavior, and every extra capability across legacy and dockable surfaces. Legacy Files has no filename filter; the dockable Files filter remains available in More.
- Exact sidebar widths, More presentation, empty-action spacing, remaining Reading/editor colors/tokens, list-contained callouts and fold persistence. This bounded pass does not establish pixel equality or remove the earlier presentation limitations.
- Full Settings inventory/style/chrome, broader search/ranking/regex/native Unicode behavior, native/platform/accessibility acceptance and the remaining hardware/service/private-API/release roadmap.
- Earlier native configuration sharing/read-lock recovery and cancelled-metadata shutdown diagnosis remain separate follow-ups; this pass does not claim those prior intermittent failures fixed.
