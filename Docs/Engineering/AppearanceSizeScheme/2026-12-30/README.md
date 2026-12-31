# Appearance font size and system color scheme

Verified bounded child **Slopsidian-v16.16.4**, under the original visual-defaults contract **Slopsidian-v16.16**. The Settings parent **Slopsidian-v16.15** and the full visual-defaults parent remain in progress. This report covers local synthetic fixtures, unsigned local builds and hidden application sessions. It establishes neither deployment nor complete original-app, latest-version, platform, mobile or accessibility equivalence.

## Behavior

An absent `theme` preference follows the system color scheme. Explicit Light and Dark choices remain fixed when that scheme changes. Reading an existing document without a theme key does not insert or persist one. The primary [Obsidian Appearance documentation](https://obsidian.md/help/appearance) describes following the system as the default. The separately supplied reference is version **1.12.7**, not a claim about the latest executable.

Font size now has a 10–30 whole-pixel slider, a live numeric tooltip and a scoped Restore default action returning to 16. The normal track is 100 × 3 CSS pixels with an 18 × 18 thumb, respecting the ordinary slider CSS tokens. Keyboard Home, Arrow and End and pointer input update actual note text. Source and Reading use the saved size. Restore changes only font size; the font families, opaque preferences, unrelated application settings and independent editor state are retained. Repeating Restore at an already saved default makes no write.

Previously supported saved sizes **31 and 32** remain valid. A control opened at either size displays its accurate value and an explicitly labelled 10–32 compatibility range for that control's lifetime. It does not clamp, normalize or write merely by being opened. After an explicit edit or Restore, reopening at a standard size uses 10–30. This is an intentional compatibility difference from the reference slider's standard range.

Rapid size changes and Restore are serialized against real versioned configuration writes. An older acknowledgement cannot replace a newer visible choice. Close waits for accepted writes. A failed current choice stays visible with an inline error and vetoes close until an explicit successful retry; unrelated metadata or preference activity cannot forget that failure. Replaced pages, roots, adapters, configurations and detached controls cannot commit stale changes.

## Reference and scope

The supplied `obsidian.asar` has SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`. Its `app.js` hash is `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`; the `app.css` hash is `6245db88b65b1728ef136cc79b3ce3ef85ab860944abbe5198e9d6bd9abe9bea`. Four exact original definitions retain UTF-16 offsets and canonical bytes: the defaults object, font-size row, reset state and slider setter. Publication checks those definitions against the actual artifact member, not only their metadata.

[The ten passing original-component cases](../../../../.runtime/appearance-size-scheme-2026-12-30/reference-cases/report.json) execute those isolated, unmodified definitions with declared Setting, translation, configuration and range-value ports. They establish the recorded defaults, limits, step, tooltip and reset callback. They are separate from the actual Slopsidian application sessions; they do not execute the full original bootstrap or establish full original keyboard, localization, network or platform behavior. [REA's retained summary](../../../../.runtime/appearance-size-scheme-2026-12-30/reference/rea-summary.json) records artifact identity and selected-source parsing. Its semantic graph reached configured caps and is not exhaustive. The outer bootstrap archive was not trusted or executed.

The generic public `SliderComponent.setValue` callback contract is tracked separately in open child **Slopsidian-wng.18** of the existing SDK epic: the original setter invokes its callback when the value changes, whereas the shared Slopsidian SDK setter currently remains silent. Appearance Restore explicitly performs its own guarded save. The broader API parity work must retain this distinction; this report does not claim generic Slider SDK equivalence.

The codebase-memory service had no index for this exact checkout and rejected indexing outside its allowed roots. No root configuration was changed and no other checkout's graph was used. Material implementation findings were checked with focused current-source reads and tests.

## Before, failures and resulting fixes

[The unchanged-build application collection](../../../../.runtime/appearance-size-scheme-2026-12-30/before-apps-1/report.json) uses the same fixture and viewport on native, genuine OPFS and cache-only hosts. With an absent theme and renderer media set to Light, all three select and render Dark. Font size is a 12–32 number field without scoped Restore. Inspecting those controls makes zero Appearance writes.

The first implementation exposed a real notification-ordering bug. While real writes for 30, 10 and Restore 16 were held, a queued notification for the already superseded 30 snapshot replaced the newer 10 snapshot, rebuilt the controls and invalidated the pending Restore owner. [The retained actual trace](../../../../.runtime/appearance-size-scheme-2026-12-30/queue-diagnostic-1/report.json) identifies the obsolete adoption. [Red regression evidence](../../../../.runtime/appearance-size-scheme-2026-12-30/watch-regression-before-2.log) reproduces the stale-snapshot/failure cases. Watch subscriptions now have an owner and observation revision, checked before and after preparation; superseded notifications cannot adopt or report obsolete failures. Current genuine failures still report.

The next application collection exposed a second gap: after an injected size-save refusal, a fulfilled metadata task could replace the rejected queue tail and make `whenIdle` resolve despite the still-failed visible choice. [The retained failed collection](../../../../.runtime/appearance-size-scheme-2026-12-30/actual-apps-2/report.json) and [red drain regressions](../../../../.runtime/appearance-size-scheme-2026-12-30/drain-regression-before.log) preserve that counterexample. Current control-owned drains retain that failure until a successful explicit retry or retirement. `whenIdle` also waits for a stable queue tail. The fix does not clear unrelated writer or current watcher failures or weaken stale-owner guards.

`actual-apps-1`, `queue-diagnostic-1` and `actual-apps-2` remain failed, retained and excluded from acceptance. Candidate 2 and 3 build/test logs are historical observations; only frozen candidate 4 supplies current acceptance. No error arrays or failed observations were cleared to make a run pass.

## Validation and persistence

Final source: **`013693938fbbfd997cb30aebc190821cebee62cdd0681a1c7ce72d6b1ef3ff39`**, 1,317 core inputs. The before source is `a118592cf5b92429f19511610c9bf70d3990f3081cf29a72b4d588af322e1f37`, 1,315 inputs. Seven changed paths cover the Appearance model, controller, scoped control, CSS, two test files and default test registration.

- **6,776** complete default tests and **49** separate GitHub tests pass: **6,825 non-overlapping tests**, with zero failures, cancellations, skips or todos. The 226 focused tests overlap those totals; 41 new control/watcher/drain regressions are included in the default suite.
- TypeScript, isolated native packaging, standalone WASM publishing and asset/static-serving verification pass against the same frozen core source. The build retains the existing NU1903 advisory tracked by **Slopsidian-5ke.13**; it is not suppressed or resolved by this child.
- [Current actual application checks](../../../../.runtime/appearance-size-scheme-2026-12-30/actual-apps-3/report.json), together with the unchanged-build collection, accept **34 assertion groups across nine wholly hidden windows**. Dialog, separate Settings, light/dark renderer media, narrow layouts, keyboard/pointer, failure/close/retry, CSS token overrides, held acknowledgements and both imported legacy sizes are exercised. Each current host acknowledges exactly 16 Appearance writes; each before host acknowledges zero.
- Native checks compare actual physical Appearance JSON and original file bytes. OPFS checks read actual origin-private files and compare the fixture manifests and final full preference document. The cache-only host uses an actual versioned local preference overlay while all cached repository blobs remain unchanged. The full opaque `future` value and imported marker survive. There is no remote repository write or post-boundary external fetch.
- The independent peer retains exact view, editor, session, CodeMirror document, selection, Undo/Redo, history, parent/group and dirty state while controls change. The controlled unsaved draft can then be undone to the original BOM/CRLF/non-ASCII fixture text without overwriting original bytes.
- Main and auxiliary runtime, console, dialog and final host-log audits stay clean through normal, unforced teardown. Browser quit is acknowledged without hitting its deadline. Every window has zero show/focus events and remains invisible and unfocused. CDP renderer media emulation changes no operating-system preference. The controlled failure and inline CSS tokens are labelled synthetic boundaries.

The portable ZIP has SHA-256 **`dc9a3f66171f8c005c751196ff5ea64479193454da46ef27d03ff1375626f11d`** and **1134** members. Publication and the independent verifier check every ZIP member's CRC and staged bytes, all four before/intermediate/final source archives, native/WASM core identities, the full output hashes and 23 preceding immutable receipts. They preserve the original 2,282 dirty records, original HEAD and empty staged index. No commit, push, deployment, signing/policy change or remote Beads sync is part of this work.

[Immutable acceptance receipt](../../../../.runtime/evidence/appearance-size-scheme-2026-12-30/receipt.json) · [Independent closeout verification](../../../../.runtime/appearance-size-scheme-2026-12-30/closeout-verification.json) · [Direct image-review manifest](image-review.json).

## Reproduction

From the `Code` checkout with existing dependencies and the local .NET SDK on PATH:

```powershell
node tools/test.mjs
node --test tests/github-vault.test.mjs
node node_modules/typescript/bin/tsc --noEmit
node tools/package-desktop.mjs --isolated-work --no-installer
node tools/publish-web.mjs --out .runtime/appearance-size-scheme-reproduction/published-web
node tools/verify-web.mjs --out=.runtime/appearance-size-scheme-reproduction/published-web
```

The immutable collectors copy the actually executed fixture/workflow and bind source fingerprints, package work path and output identity. To reproduce an application collection, choose a **new output directory** and use `node .runtime/appearance-size-scheme-2026-12-30/check-apps.mjs candidate-4 NEW-COLLECTION`. Its hidden hosts require normal local process/network permissions. Existing sealed output must not be overwritten. Reference probes use `check-reference.mjs` and the supplied artifact; they are not a substitute for application checks. The already recorded final matrix is `actual-apps-3`.

## Captures

All 38 originals below were opened directly for review and copied without edits. They show local Slopsidian sessions with synthetic notes, families and opaque preference fixtures. Standard main viewport is 1280 × 900 at scale 1; separate Settings is 1000 × 820, with narrow Settings at 700 × 740. The range endpoints, compatibility label, failure message and scoped Restore are readable. Before/after images share the host, fixture and viewport. Narrow Settings scrolls vertically by design.

- [native — Unchanged build, emulated Light system and absent theme key: the actual selection/interface remain Dark.](images/native-before-system-default.png)
- [native — Unchanged build: Note text size is a 12–32 numeric input with no per-field Restore.](images/native-before-font-size.png)
- [native — Current build, same fixture/viewport: the absent theme follows the emulated Light system and selects Adapt to system without a write.](images/native-current-system-default.png)
- [native — Current build: the same absent preference follows the actual renderer media callback to Dark without writing the document.](images/native-current-system-dark.png)
- [native — Current standard font-size slider: 10–30 whole pixels, default 16, live tooltip and scoped Restore.](images/native-font-size-default.png)
- [native — Actual keyboard End selects and saves 30; the real range, focus and Settings scroll remain owned.](images/native-font-size-maximum.png)
- [native — Declared configuration-write refusal: the unsaved value and inline failure remain, the form survives the close veto and no blind retry occurs.](images/native-font-size-save-failure.png)
- [native — Actual separate Settings at 700 × 740: the slider and scoped Restore remain visible in the stacked scrolling layout.](images/native-popout-narrow-font-size.png)
- [native — Actual separate window: Restore already shows 16 while earlier real writes await acknowledgement; close waits for all three.](images/native-restore-pending.png)
- [native — Actual native/OPFS bytes or cached local overlay import 32; the extended control accurately preserves it without normalization.](images/native-imported-font-size-32.png)
- [native — Actual import of 31 remains visible and usable in the documented extended range until an explicit edit.](images/native-imported-font-size-31.png)
- [opfs — Unchanged build, emulated Light system and absent theme key: the actual selection/interface remain Dark.](images/opfs-before-system-default.png)
- [opfs — Unchanged build: Note text size is a 12–32 numeric input with no per-field Restore.](images/opfs-before-font-size.png)
- [opfs — Current build, same fixture/viewport: the absent theme follows the emulated Light system and selects Adapt to system without a write.](images/opfs-current-system-default.png)
- [opfs — Current build: the same absent preference follows the actual renderer media callback to Dark without writing the document.](images/opfs-current-system-dark.png)
- [opfs — Current standard font-size slider: 10–30 whole pixels, default 16, live tooltip and scoped Restore.](images/opfs-font-size-default.png)
- [opfs — Actual keyboard End selects and saves 30; the real range, focus and Settings scroll remain owned.](images/opfs-font-size-maximum.png)
- [opfs — Declared configuration-write refusal: the unsaved value and inline failure remain, the form survives the close veto and no blind retry occurs.](images/opfs-font-size-save-failure.png)
- [opfs — Actual separate Settings at 700 × 740: the slider and scoped Restore remain visible in the stacked scrolling layout.](images/opfs-popout-narrow-font-size.png)
- [opfs — Actual separate window: Restore already shows 16 while earlier real writes await acknowledgement; close waits for all three.](images/opfs-restore-pending.png)
- [opfs — Actual native/OPFS bytes or cached local overlay import 32; the extended control accurately preserves it without normalization.](images/opfs-imported-font-size-32.png)
- [opfs — Actual import of 31 remains visible and usable in the documented extended range until an explicit edit.](images/opfs-imported-font-size-31.png)
- [readonly — Unchanged build, emulated Light system and absent theme key: the actual selection/interface remain Dark.](images/readonly-before-system-default.png)
- [readonly — Unchanged build: Note text size is a 12–32 numeric input with no per-field Restore.](images/readonly-before-font-size.png)
- [readonly — Current build, same fixture/viewport: the absent theme follows the emulated Light system and selects Adapt to system without a write.](images/readonly-current-system-default.png)
- [readonly — Current build: the same absent preference follows the actual renderer media callback to Dark without writing the document.](images/readonly-current-system-dark.png)
- [readonly — Current standard font-size slider: 10–30 whole pixels, default 16, live tooltip and scoped Restore.](images/readonly-font-size-default.png)
- [readonly — Actual keyboard End selects and saves 30; the real range, focus and Settings scroll remain owned.](images/readonly-font-size-maximum.png)
- [readonly — Declared configuration-write refusal: the unsaved value and inline failure remain, the form survives the close veto and no blind retry occurs.](images/readonly-font-size-save-failure.png)
- [readonly — Actual separate Settings at 700 × 740: the slider and scoped Restore remain visible in the stacked scrolling layout.](images/readonly-popout-narrow-font-size.png)
- [readonly — Actual separate window: Restore already shows 16 while earlier real writes await acknowledgement; close waits for all three.](images/readonly-restore-pending.png)
- [readonly — Actual native/OPFS bytes or cached local overlay import 32; the extended control accurately preserves it without normalization.](images/readonly-imported-font-size-32.png)
- [readonly — Actual import of 31 remains visible and usable in the documented extended range until an explicit edit.](images/readonly-imported-font-size-31.png)
- [Actual native Reading uses the saved 30 px note size; the independent peer remains unchanged.](images/native-font-size-reading-30.png)
- [Actual native Source uses the same saved note size.](images/native-font-size-source-30.png)
- [After explicit Restore and reopening, 16 returns to the standard 10–30 control.](images/native-restored-standard-font-size.png)
- [Actual keyboard Home saves the newly supported 10 px endpoint without changing UI font size.](images/native-font-size-minimum.png)
- [Actual pointer input changes the size within the standard range.](images/native-font-size-pointer.png)

The wider Settings page/preference/search/navigation/chrome inventory, wider fonts/colors/spacing/view states, generic SDK control parity and broader roadmap items still require their own acceptance. Completing this child does not close either parent.
