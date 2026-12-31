# Default font roles and Appearance layering — 2026-12-30

Slopsidian now resolves interface, note and monospace fonts through separate user, theme and platform defaults. The default UI uses 15px medium and 20px large size tokens. A local theme can supply body-scoped font roles; a user can choose literal local font lists and restore the theme defaults without replacing open editors.

This delivers the bounded `Slopsidian-v16.16.2` contract. The broader default-theme comparison task, `Slopsidian-v16.16`, remains in progress. These are local synthetic fixtures from the actual application, with a separately labelled original-CSS component comparison.

| Behavior | Before | Current |
| --- | --- | --- |
| Default interface/note fonts | Fixed Segoe UI fallback | Platform sans-serif stack with independent role variables |
| Default code fonts | Fixed Consolas fallback | Platform monospace stack |
| Medium/large UI token | 14px / undefined | 15px / 20px |
| Installed body-scoped role fonts | Did not reach the fixed roles | Interface, text and monospace theme roles resolve on the body |
| Explicit local family choices | Replaced the whole font role with a fixed fallback | Override list followed by the theme and platform lists |
| Restore default fonts | Returned to fixed default roles | Removes only saved font lists/text size and returns to selected theme roles |

The role chains also resolve on the root for existing consumers. Preference styles follow the accepted local theme/snippet styles and set override tokens on the root and body. Ordinary CSS cascade behavior remains available to trusted styles. Font names retain the existing validation; this change adds no font downloads or bundled font distribution. Note text remains 16px by default, with the existing supported 12–32px preference.

## Runtime evidence

Candidate 3 source fingerprint: `c68cbe2e8aea08bc8da3c91dd7b52bfaadce9c80c5128b32578af161929fda56` (1,312 inputs). Before: `ad50bac3b1310f7da40931cb6a064417116a36884e0d4ca68b2165d0833ef428`.

The accepted current collection has 20 grouped workflow assertions, and the matching before collection has 20. Six selected application windows remain hidden, with zero show/focus events, normal unforced shutdown, and complete clean runtime/log error audits through teardown. Every host acknowledges ten Appearance changes. The two browser hosts use the established acknowledged quit protocol; a CDP request can observe a closing target after the host has acknowledged the request, with the complete timeline retained.

| Actual host | Current checks | Before checks | Persistence checked |
| --- | ---: | ---: | --- |
| Unsigned native Release | 6 | 6 | Complete saved Appearance JSON and physical note/theme byte hashes |
| Standalone WASM with genuine OPFS | 6 | 6 | Actual OPFS configuration plus original note/theme byte hashes |
| Cache-only read-only repository | 8 | 8 | Acknowledged local Appearance overlay and version directly in IndexedDB; all original repository cache blobs unchanged |

The cache-only host intentionally allows local Appearance preferences. Repository files remain read-only; this is neither a remote write nor proof of a live GitHub integration. Observed external fetch arrays remain empty in every accepted collection.

Actual Settings inputs change three local font lists, including an unavailable first name, and note text size to 22px. Reset retains the selected synthetic local theme, color mode and unknown nested configuration data. An invalid font list produces visible validation and no saved change. Pointer-opened pane menus, light/dark Reading, Source, Live Preview and 780×760 desktop Appearance states are captured. Settings dropdowns use an explicitly declared renderer change-event boundary; text and pointer input use CDP. No OS picker, clipboard, native popup selection, desktop automation or foreground focus is used.

Each writable host retains an independent unsaved peer's exact view, editor, session, CodeMirror document, selection, Undo/Redo depths, saved document, group, pin and navigation history throughout the changes. Only the controlled fixture draft is undone at teardown. Original physical BOM/CRLF/non-ASCII note bytes remain unchanged; the editor correctly exposes decoded text without the BOM. The read-only peer remains clean and retains the same editor objects.

## Versioned original reference

The supplied Obsidian **1.12.7** `obsidian.asar` has SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`. Its `app.css` has SHA-256 `6245db88b65b1728ef136cc79b3ce3ef85ab860944abbe5198e9d6bd9abe9bea`. Seven font resources are individually checked against their ASAR integrity declarations and inlined only into the local reference component fixture. Their bytes are not added to the product.

The same Windows renderer displays inert reference and product CSS frames with identical representative strings, sizes and viewports. Current interface/text/monospace family lists, sizes, line heights and text bounds match exactly in all three accepted hosts. The before frames retain the measured 14px interface and fixed-family differences. These frames demonstrate the selected typography components; they do not execute or reproduce the original application's complete UI.

REA's static metadata evidence is retained with its source-selection limits. The outer launcher `app.asar` has an unpacked `btime` integrity mismatch; that failed analysis is preserved, and no mismatched native addon or original full application is executed. There is no latest-version, macOS/Linux, bundled-font availability, arbitrary-theme, formal-accessibility, mobile/DPI or full visual-equivalence claim. The exact checkout has no usable code graph and indexing is outside its configured allow-root; focused current-source inspection supplies the repository evidence without changing that policy.

## Validation and retained counterexamples

`6,678` complete default tests and `49` separate plugin tests pass (`6,727` total). The 28 focused Appearance cases overlap the default set. TypeScript, isolated unsigned native packaging, standalone WASM publication and static/offline asset verification pass. The portable ZIP has 1,134 members, checked against every staged member, with CRC and SHA-256 verification. Portable SHA-256: `15ef7d561a36269f57538e125da577221fdf6613da9d105ea1b2886f65ed64de`.

Candidate 2's six failed watcher assertions are preserved. Their helper assumed the theme stylesheet was last; it now finds the exact theme identity, and the corrected focused/full suites pass. Before collection 1 correctly exposed an incorrect fixture expectation that decoded editor text included a BOM. Before collection 2 and current collection 1 incorrectly assumed read-only repository Appearance controls were disabled. Those failed/forced collections remain failed; the accepted collections verify the established local-overlay contract directly. No error arrays or failed runs were cleared or relabelled.

The existing `Microsoft.Extensions.Validation` 10.0.13 NU1903 build warning remains recorded under `Slopsidian-5ke.13`; this pass does not suppress it or assess exploitability. The wider parent retains remaining shell/dialog/widget comparisons, full menu inventories, fonts across platforms and complete visual parity.

## Reproduction and retained data

Use the source checkout `Code` as the working directory. Build the frozen candidate with the repository's installed Node and `.runtime/dotnet` tools:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node tools/test.mjs
node --test tests/github-vault.test.mjs
node tools/package-desktop.mjs --isolated-work --no-installer
node tools/publish-web.mjs --out .runtime/default-font-roles-repro/published-web
node tools/verify-web.mjs --out=.runtime/default-font-roles-repro/published-web
```

The existing accepted collections are immutable. For a new runtime collection, copy the controller, fixture and hidden-session helper into a fresh campaign; retain their source expectations, versioned reference inputs and recorded build paths, and choose a new output directory. The controller seeds its own local profiles/notes, launches only strictly hidden owned processes, drives the actual Settings/input surfaces, captures originals and audits normal teardown. An internal/remote browser is unnecessary for these local loops.

Source archives, before/current reports, physical/configuration checks, complete logs, canonical reference resources and executed controller copies are retained in [the local campaign](../../../../.runtime/default-font-roles-2026-12-30). The source-bound seal is [the evidence receipt](../../../../.runtime/evidence/default-font-roles-2026-12-30/receipt.json). The prior sealed receipts remain unchanged. No stage, commit, push, deployment, signing/policy change or remote Beads sync occurs.

## Captures

All twenty original PNGs below were opened and inspected for readability and clipping. They show synthetic local runs at 1280×900 or 780×760 CSS pixels. Long local family lists use normal horizontally scrolling text inputs; the complete acknowledged strings are checked in the persisted JSON. The component frames are explicitly labelled and must not be presented as original full-application screenshots or deployment evidence.

- [Current native Source; local synthetic notes and independent unsaved peer.](images/current-native-default-source.png)
- [Current native Reading; original note bytes retained.](images/current-native-default-reading.png)
- [Current native paired original 1.12.7 CSS/font and product CSS components; neither is original full-app rendering.](images/current-native-paired-font-components.png)
- [Current actual native pane menu using the shared interface font.](images/current-native-pane-menu.png)
- [Current native font settings at default values.](images/current-native-appearance-fonts.png)
- [Current native saved literal local font lists and text size.](images/current-native-custom-fonts.png)
- [Current native custom-font Reading beside the unchanged independent dirty peer.](images/current-native-custom-reading.png)
- [Current native Restore default fonts retains the selected synthetic local theme.](images/current-native-reset-fonts-retains-theme.png)
- [Current native light Reading after resetting the local theme.](images/current-native-default-light-reading.png)
- [Current native literal font validation without a saved configuration change.](images/current-native-invalid-local-font.png)
- [Current native font settings at 780×760 CSS pixels; desktop narrow state.](images/current-native-narrow-appearance.png)
- [Current genuine OPFS/WASM light Live Preview; independent dirty peer and synthetic notes.](images/current-opfs-default-live-preview.png)
- [Current genuine OPFS/WASM light paired CSS/font components; versioned source reference.](images/current-opfs-paired-font-components.png)
- [Current genuine OPFS/WASM custom-font Reading with unchanged peer.](images/current-opfs-custom-reading.png)
- [Current genuine OPFS/WASM narrow font controls.](images/current-opfs-narrow-appearance.png)
- [Current cache-only repository font preferences saved in a local overlay, without changing cached repository bytes.](images/current-readonly-custom-fonts.png)
- [Current cache-only repository custom-font Reading; independent peer is clean/read-only.](images/current-readonly-custom-reading.png)
- [Current cache-only narrow Appearance; edits are local preferences.](images/current-readonly-narrow-appearance.png)
- [Before native component control: 14px UI and hard-coded font families versus supplied original 1.12.7 CSS/font component.](images/before-native-paired-font-components.png)
- [Before native reset control; the selected theme font roles did not reach the fixed default stacks.](images/before-native-reset-fonts-retains-theme.png)
