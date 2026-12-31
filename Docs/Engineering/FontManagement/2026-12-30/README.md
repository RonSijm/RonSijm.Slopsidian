# Appearance font management — 2026-12-30

Slopsidian's Interface, Text and Monospace font rows now open **Manage** dialogs. Users can edit an ordered draft, add or remove a local family, drag to rearrange it, use keyboard suggestions and reorder controls, and choose Save or Cancel. Draft edits leave live fonts and saved preferences untouched. An acknowledged Save updates only the relevant Settings summary, retaining the actual Manage button, focus and scroll position.

This delivers `Slopsidian-v16.16.3`. The broader default-theme task `Slopsidian-v16.16` remains in progress under its original contract. All captures use synthetic local notes and profiles in the actual application.

| State or action | Result |
| --- | --- |
| No custom family | Explains that theme/platform defaults will be used |
| Selected families | Ordered previews with local detection hints, removal buttons and drag handles |
| Add / Enter | Adds one validated literal family; exact duplicates and empty additions are harmless |
| Suggestions | Case-insensitive filtering, Arrow keys and Enter; Tab dismisses the popup and preserves modal focus |
| Priority | Actual internal drag/drop or Up/Down on a focused handle; selected entry identities remain stable |
| Save | Publishes the complete ordered list for that role, acknowledges persistence, then closes |
| Cancel / Escape | Discards the entire draft, retains the saved configuration and returns to the source control |
| Final removal | Saving the empty list restores that role's theme/platform fallback |
| Changed owner | A retired Settings page, window, vault, provider or configuration cannot save through retained controls |
| Discovery failure | Manual entry remains available; late results cannot populate or revive another dialog |

The existing limit of eight names, each at most 100 characters, remains. Invalid names and a ninth family refuse without changing the draft. Removing a family clears obsolete validation feedback. Unrelated preferences, unknown nested data, selected theme and the other font roles remain intact. Fonts are not downloaded by this feature.

## Font discovery and its limits

The chooser measures a bounded set of common local names for suggestions. Its width checks and detection icons are hints, not proof of every installed face or glyph. A user can always enter a valid local family name manually.

**Browse installed fonts** invokes the owning window's font metadata API only from its button action. It reads family names without requesting `FontData.blob()` or exposing font bytes, and keeps the inventory only for the dialog's lifetime. Actual native validation returned 84 Windows family names. Full metadata inventory is bounded to 20,000 faces/4,000 validated families; the visible suggestion list is bounded to 40 matches.

The browser API has limited availability, requires a secure context and permission, and can be blocked by Permissions Policy. An unavailable or refused API therefore keeps manual entry working. Browser absence, refusal, failure, oversized results and a held response are exercised through explicitly declared API fixtures; they are not claims of actual user permission prompts or browser-wide OS enumeration. Native success uses the real API and existing host permissions. [API contract](https://developer.mozilla.org/en-US/docs/Web/API/Window/queryLocalFonts), [Electron permission handling](https://www.electronjs.org/docs/latest/api/session#sessetpermissionrequesthandlerhandler).

## Source and runtime evidence

Final candidate 4: `518d4daf31c7666667e9615358d7d1d33f4ed372f24a60f255e7fad51d60e796`, 1,315 normalized inputs. Before: `c68cbe2e8aea08bc8da3c91dd7b52bfaadce9c80c5128b32578af161929fda56`, 1,312 inputs. Product changes are confined to [the dialog](../../../../client/appearance-font-modal.ts), [the draft/discovery helpers](../../../../client/appearance-fonts.ts), [Appearance integration](../../../../client/appearance.ts), [shared CSS](../../../../src/RonSijm.Slopsidian/wwwroot/app.css), [meaningful model/owner tests](../../../../tests/appearance-fonts.test.mjs) and their default-suite registration.

| Actual host | Current grouped checks | Before controls | Selected windows | Appearance writes |
| --- | ---: | ---: | ---: | ---: |
| Unsigned native Release | 13 | 2 | 2 current + 1 before | 8 current, 0 before |
| Standalone WASM / genuine OPFS | 12 | 2 | 2 current + 1 before | 8 current, 0 before |
| Cache-only read-only repository | 13 | 2 | 2 current + 1 before | 8 local-overlay writes, 0 before |

The 44 grouped checks include pointer and keyboard input, trusted renderer drag packets, all three roles, default/empty behavior, non-destructive validation, unchanged live fonts before Save, exact Settings focus/scroll after Save, explicit real native discovery, controlled discovery negatives, inline write failure, real external configuration edits, retained stale controls, light/dark/narrow states and nested dialogs in actual separate Settings windows. All nine selected windows remain hidden with zero show/focus events, normal unforced shutdown and clean error audits through final teardown.

Writable hosts retain an independent unsaved peer's exact view, editor, session, CodeMirror document, selection, Undo/Redo depths, saved document, group, pin and navigation history. Only the controlled fixture draft is undone at teardown. Native/OPFS original note and theme bytes remain identical, including the saved BOM/CRLF/non-ASCII note bytes. Complete acknowledged Appearance JSON is checked against physical native/OPFS storage. The cache-only host intentionally saves local preferences: its complete overlay and version are read directly from IndexedDB, while every original cached repository blob remains byte-identical. An external fixture configuration edit is adopted without a retained dialog overwriting it.

Dialog callbacks capture the actual Settings document/control, vault/root node, adapter, provider policy, configuration service, configuration object/version and original target value. The guard runs again when Save reaches its queued update. An inline handled failure retires only that exact still-owned queue tail. Later watcher failures and failures without their original page remain visible to teardown; they are not cleared by the dialog. Held discovery responses use dialog ownership/generation checks and are ignored after disposal.

Separate Settings windows are real owned host windows. Their dialog, font update and focus are verified in the correct document; the main application's diagnostic service flushes its owning callbacks, with auxiliary CDP exception/console streams audited separately through closure and final host logs included. Browser smoke hosts use the established Settings-window opt-in, which still forces those windows hidden and rejects unrelated navigation. No OS clipboard, picker, dictionary, external URI, foreground automation or visible window is used. Observed external fetch arrays remain empty.

## Original component comparison

The supplied Obsidian **1.12.7** `obsidian.asar` has SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`; its `app.js` has SHA-256 `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. The unmodified original `zee` font-dialog constructor/display/Save/Cancel/drag/Enter code passes 13 component cases. Canonical component definitions and offsets are retained with the artifact identity.

That probe uses declared minimal DOM, Setting/Button/Modal, array helpers, drag callback, label and positive font-check adapters. It verifies draft semantics; it does not exercise the original suggestions/native inventory or original full-app rendering. Original helper code is retained for review. The new chooser uses the existing safer literal-name/eight-family constraints, adds keyboard accessibility and makes metadata inventory an explicit action. No latest-version, full visual equivalence, arbitrary themes, other-OS, formal accessibility or full mobile/DPI claim is made. The exact checkout lacks a usable code index; the configured root restriction remains intact, and focused current-source inspection supplies repository evidence.

## Validation and counterexamples

6,707 complete default tests and 49 separate plugin tests pass: **6,756 total**. The 57 focused Appearance tests overlap the default set and include 29 new draft/discovery/owner cases. TypeScript, isolated unsigned native packaging, standalone WASM publication and static/offline asset verification pass. Final portable SHA-256: `337e9ad4529756bdd0b54e24ac97afc611bb7176ca8a6df23591e39193566e74`; all `1134` members are checked against the staged tree with CRC and SHA-256 verification. Four retained source archives are checked by CRC, raw bytes and normalized source fingerprints; 21 preceding sealed receipts remain unchanged.

Retained diagnostics are not final acceptance. The initial prototype probe raced initial workspace restoration. Another early probe cancelled the dialog and therefore did not exercise Save. The actual candidate-2 Save/inventory probe exposed lost Settings focus and scroll; candidate 3 changed to a row-only refresh. Screenshot review then caught stale eight-name feedback after removal; candidate 4 corrects it, and the final UI checks explicitly verify its disappearance. The first owner unit fixture also exposed a missing explicit button-document check, now corrected.

Earlier full UI collections failed on a fixture returning the entire Window object to CDP, trying to flush an application-only diagnostic global inside a plain Settings surface, and omitting the smoke host's explicit Settings-window capability. Those failed/forced collections remain retained. The corrected final collection neither clears error arrays nor relabels failed runs. The injected Save-failure case is a declared configuration-write boundary, not a claim of an actual backend CAS failure; real external version replacement is exercised separately on every provider.

The existing `Microsoft.Extensions.Validation` 10.0.13 NU1903 build warning remains recorded under `Slopsidian-5ke.13`. It is not suppressed or assessed here. Parent `Slopsidian-v16.16` retains its wider shell/dialog/widget comparisons, menus and complete visual-defaults requirements.

## Reproduction and retained data

From the source checkout, use the installed Node and `.runtime/dotnet` SDK:

```powershell
node node_modules/typescript/bin/tsc --noEmit
node tools/test.mjs
node --test tests/github-vault.test.mjs
node tools/package-desktop.mjs --isolated-work --no-installer
node tools/publish-web.mjs --out .runtime/font-management-repro/published-web
node tools/verify-web.mjs --out=.runtime/font-management-repro/published-web
```

The retained campaign is immutable after sealing. To reproduce the UI work, copy its controller, workflow, fixture, gesture and hidden-session helpers to a fresh campaign, retain the exact source expectations or supply freshly built equivalents, and use fresh output directories/profiles. The controller seeds synthetic local notes/configuration, mounts actual OPFS or cache-only storage where applicable, performs renderer-only gestures, captures originals and audits normal teardown. Do not write new collections into the sealed campaign.

[Local campaign](../../../../.runtime/font-management-2026-12-30), [source-bound evidence receipt](../../../../.runtime/evidence/font-management-2026-12-30/receipt.json), [preceding font-role report](../../DefaultFontRoles/2026-12-30/README.md). No Git stage, commit, push, deployment, signing/policy change or remote Beads sync occurs.

## Captures

All 24 original PNGs are opened and inspected for readability and clipping, then copied durably below. They show local synthetic actual-application runs at 1280×900, narrow 780×760, or separate Settings at 1000×820 CSS pixels. They are not original full-application screenshots or hosted/deployment evidence. Scrollable content and the eight-family limit retain reachable Save/Cancel controls.

- [Current native Appearance font rows use Manage buttons and saved priority summaries.](images/current-native-font-settings.png)
- [Current native ordered Text font draft, detected-family indicators and Save/Cancel.](images/current-native-ordered-font-dialog.png)
- [Current native missing-name hint; the edited draft has not changed live fonts or saved preferences.](images/current-native-missing-font-draft.png)
- [Current native draft after actual remove, keyboard reorder and trusted renderer drag.](images/current-native-reordered-draft.png)
- [Current native invalid literal family remains inline without a saved change.](images/current-native-invalid-font-draft.png)
- [Current native eight-family list and non-destructive limit feedback.](images/current-native-font-limit.png)
- [Current native reordered priority list before the acknowledged Save.](images/current-native-save-ready.png)
- [Current native acknowledged priority list; the actual Manage button, focus and Settings scroll remain intact.](images/current-native-saved-font-summary.png)
- [Current native explicit Browse reads real Windows family metadata without requesting font blobs.](images/current-native-actual-native-inventory.png)
- [Current native declared write-failure fixture retains the draft and reports its exact error inline.](images/current-native-save-failure.png)
- [Current native light dialog after a normal Appearance mode change.](images/current-native-light-font-dialog.png)
- [Current native ordered dialog at 780×760 CSS pixels.](images/current-native-narrow-font-dialog.png)
- [Current actual native separate Settings window owns its nested Interface font dialog.](images/current-native-popout-font-draft.png)
- [Current native live fonts after acknowledgement; independent unsaved peer text and editor objects remain intact.](images/current-native-live-fonts-after-save.png)
- [Current standalone WASM/genuine OPFS light font dialog.](images/current-opfs-ordered-font-dialog.png)
- [Current genuine OPFS acknowledgement retains focus/scroll and persists the complete selected list.](images/current-opfs-saved-font-summary.png)
- [Current genuine OPFS Settings window and nested font draft; no foreground activation.](images/current-opfs-popout-font-draft.png)
- [Current genuine OPFS ordered font controls at 780×760 CSS pixels.](images/current-opfs-narrow-font-dialog.png)
- [Current cache-only read-only repository uses a local font preference draft.](images/current-readonly-ordered-font-dialog.png)
- [Current cache-only declared failure stays inline and leaves the original repository blobs unchanged.](images/current-readonly-save-failure.png)
- [Current cache-only separate Settings window; font Save is a local overlay operation.](images/current-readonly-popout-font-draft.png)
- [Before native Appearance exposes raw comma-separated fields and no Manage dialog.](images/before-native-before-font-settings.png)
- [Before native raw font fields in the matching narrow desktop viewport.](images/before-native-narrow-appearance.png)
- [Before genuine OPFS Appearance uses the raw font fields with the same synthetic imported preferences.](images/before-opfs-before-font-settings.png)
