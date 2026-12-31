# Shared slider and fluent callback completion

This local implementation and evidence covers **Slopsidian-wng.18** (public slider callbacks) and **Slopsidian-wng.19** (fluent SDK callback return values). The full SDK epic **Slopsidian-wng** remains open with its original contract. The full Settings and visual-defaults parents remain in progress. Captures show an actual locally loaded synthetic plugin and local fixtures, not a deployment or universal plugin compatibility proof.

## Resulting behavior

`SliderComponent.setValue` invokes the current callback synchronously when the requested value differs from the actual range value. Equal values are silent. It returns the same component, replaces earlier `onChange` registrations and preserves callback order and synchronous callback errors. The callback receives the **requested** value: with range 10–30, `setValue(100)` stores 30 and reports 100. Repeating 100 reports again because the actual stored value still differs. The DOM range performs clamping and step sanitation; the implementation does not invent a separate range algorithm.

User input is deferred by default: the range and numeric tooltip update while dragging, with one callback at release. Explicit `setInstant(true)` reports input instead of the commit event. Fractional and `any` steps use two decimal places. Whole steps remain unpadded. The slider has the normal `slider` class, swipe-ignore marker and click propagation behavior. Programmatic updates remain supported for disabled and detached controls; application ownership and disposal are independent of this public component API.

Callbacks can safely return a host SDK `BaseComponent` or `Setting`, including ordinary expressions such as `button.onClick(() => slider.setValue(4))` and `slider.onChange(value => peer.setValue(value))`. Their public `.then` methods configure fluent objects and pass those objects back to the callback. Treating them as promise hooks would repeatedly resolve to the same thenable. Callback completion now recognizes those host-owned objects without assimilating them. Genuine promises and non-SDK thenables retain asynchronous completion and rejection reporting. Public configurator `.then` methods remain intact; explicitly constructing a self-resolving promise in plugin code is outside this fix.

The shared completion guard applies to Button/ExtraButton, text/search/textarea, color, dropdown, toggle and slider callbacks. Setter callbacks retain synchronous error propagation; event callbacks retain the existing host reporting boundary. The original async callback reporting extension remains explicit: this report does not claim that the original application reports every rejected promise in the same way.

## Reference and measured before state

The supplied Obsidian **1.12.7** `obsidian.asar` has SHA-256 `2b2483b2e1246772e0d25367ec055cbc5047ea2f0091b667c35656678f86d712`. Its `app.js` member has SHA-256 `cc6d0c363cba3935207fb70e7d78736c9f0c2024545787871095288a1b185851`. The exact unmodified slider initializer `tC` occupies UTF-16 offsets **1170988–1172552**, canonical hash `67647a8e9443a62e3700ee6f7efeb1d268407a4f6fbd206666072ad4b8177d9b`. [The extraction record](../../../../.runtime/slider-api-2026-12-30/reference/components.json) is rechecked against those actual artifact/member bytes during publication and independent verification.

Twelve paired cases execute the original isolated initializer and the real shared Slopsidian constructor against actual HTML ranges in the same hidden renderer. Original base/inheritance, tooltip and haptic dependencies are declared ports. No original bundle/bootstrap, native module, operating-system haptics, original tooltip UI or full original application is launched. The earlier REA selected-source analysis remains available in the preceding immutable evidence; its capped semantic graph is not exhaustive. The version is the supplied reference, not a claim about the latest executable.

[The before collection](../../../../.runtime/slider-api-2026-12-30/before-apps-2/report.json) records **10 of the 12 cases differing on each provider**: setters, release timing, replacement, raw clamped values, formatting, disabled/detached setter calls, synchronous errors, reentrant equal values and callback changes. The two already-matching instant-mode cases are retained. The final collection matches all twelve cases on every provider.

The local fixture plugin is loaded from its actual manifest/main.js through the vault plugin loader and uses the public `obsidian` module and Settings tab. In the unchanged build, pressing Set to 4 moves the actual slider while the callback status remains unchanged. In the final build it records one requested/actual pair immediately, equal repetition adds nothing, Clamp 100 records requested 100/actual 5, and replacement plus keyboard input uses the new callback alone.

The fluent-return counterexample is separately retained in [the compiled-class diagnostic](../../../../.runtime/slider-api-2026-12-30/chained-callback-counterexample.json). Its declared DOM/error ports and bounded `.then` interception make it a controlled counterexample, not an unmodified whole-application hang claim. The actual before/current application collectors also install the same bounded observer, which recognizes two-argument Promise assimilation calls while preserving ordinary one-argument SDK configuration calls. It resolves a diagnosed assimilation to `undefined` instead of allowing an endless self-resolution. The before collection records **18 interventions per host**. The final collection records **zero**, including all 16 real control-return cases and ordinary expression-bodied plugin buttons. The bound never alters the current accepted behavior. Genuine-promise rejection cases use the explicit unit error port instead of contaminating otherwise-clean application error audits.

## Integration and preserved state

Static source inspection found the Appearance font-size row, generic Settings slider renderer, core range-field mapping, shared public exports and reported-plugin scenario as relevant in-project consumers. Existing registered generic controls initialize before callback registration. Appearance's guarded requested-value/revision logic prevents synchronous setter callbacks from recursing or double-saving; its test port now emits real setter callbacks. Dynamic third-party plugins are an open compatibility boundary. The exact checkout has no usable codebase-memory index and indexing is rejected outside the service's allowed roots; no root configuration or unrelated index was used. Material findings use current source reads and runtime evidence rather than exhaustive graph claims.

Both before and current collections repeat the full already-accepted Appearance regression contract: system/default and explicit modes, actual source/reading sizes, keyboard/pointer, scoped Restore, failure/actual close veto/retry, CSS token overrides, real held 30/10/Restore writes, save-gated close, retired controls and physical native/OPFS or local-overlay 31/32 imports. Every host acknowledges exactly **16 Appearance writes**. The public-API plugin probes themselves acknowledge zero Appearance writes and write no plugin or repository data.

The independent peer retains exact view/editor/session/CodeMirror document/selection, Undo/Redo, history, parent/group and dirty state. Its controlled draft can be undone to the original BOM/CRLF/non-ASCII text. Physical native/OPFS files and complete final preferences are verified directly. Cache-only preferences use a real versioned local overlay while every original cached repository blob, including the actual plugin code/manifest, stays unchanged. Unknown preference fields and the imported marker survive. Post-boundary observed external fetches remain empty.

The fixture's own declared unload guard retires its callbacks; this is not a claim that detaching a raw SDK slider automatically disposes its public methods. Actual plugin unload removes the Settings tab and enabled registration. The retained Appearance control separately exercises the production ownership guard. The original wider Settings/visual contracts remain open, and the preceding font-size evidence remains immutable historical evidence; this change adds the reference's release-by-default SDK timing.

## Validation and evidence boundaries

Final source: **`0f7f76b2e77a7529436c2322ed26fca64b9e73940599faa36a4ee0c055c622b9`**, **1,318** core inputs. Before source: `013693938fbbfd997cb30aebc190821cebee62cdd0681a1c7ce72d6b1ef3ff39`, 1,317 inputs. Five changed paths cover `client/ui.ts`, the upgraded Appearance test port, the new slider/callback tests, default test registration and reported-plugin expectations.

- **6,816** full default tests plus **49** separate GitHub tests pass: **6,865** non-overlapping tests, with no failures, cancellations, skips or todos. The 266 focused checks overlap that total. The default suite includes 40 new slider/callback regressions.
- TypeScript, isolated native packaging, standalone WASM publishing and asset/static-serving verification pass against the same final core identity. The build retains the existing NU1903 dependency advisory tracked by **Slopsidian-5ke.13**.
- [The final hidden application collection](../../../../.runtime/slider-api-2026-12-30/actual-apps-1/report.json) and the before collection accept **86 groups across 12 wholly hidden windows**. They include 72 paired original/current component observations and 96 fluent-return observations; all 36 current original-component results match and all 48 current fluent-return cases invoke once without assimilation.
- Actual CDP pointer drag shows range changes before release and one callback at commit. Main dialog, actual separate Appearance Settings, light/dark renderer media and narrow layouts are captured. Main and auxiliary runtime, console, dialog and final host-log audits stay clean through normal unforced shutdown; browser quit is acknowledged within its deadline. Every window stays invisible/unfocused with zero show/focus events. Renderer emulation changes no OS preference.
- The portable ZIP has SHA-256 **`d24506ee118f15ba2c7e1ee9d133f48f6a324504516f0d8ba0d16f70a466fe81`** and **1134** members, each checked against its CRC and staged bytes. Four raw/normalized source archives, native/WASM core identities, all sealed output hashes and 24 prior immutable receipts are independently reverified. Original HEAD, all original **2,326** dirty records and empty index are retained.

Failed/intermediate observations stay retained and excluded: `before-apps-1` used an incorrect plugin Settings route; candidate 3's test runs were explicitly interrupted because the declared DOM port incorrectly awaited synchronous listener return values. Actual DOM dispatch ignores those values; the corrected port only observes promises returned by asynchronous test handlers. Its stop record identifies only owned test roots/descendants. The first sandbox focused run returned an unrelated native Reader HTTP 500; the normal-host run passes and the sandbox log remains. Candidate 2's complete passing 6,796-test run is historical and does not establish final candidate acceptance. No source or error arrays were cleared to convert failed collectors into passing ones.

[Immutable acceptance receipt](../../../../.runtime/evidence/slider-api-2026-12-30/receipt.json) · [Independent verification](../../../../.runtime/slider-api-2026-12-30/closeout-verification.json) · [Direct image-review manifest](image-review.json).

## Reproduction and captures

From `Code`, with existing dependencies and the local .NET SDK on PATH:

```powershell
node tools/test.mjs
node --test tests/github-vault.test.mjs
node node_modules/typescript/bin/tsc --noEmit
node tools/package-desktop.mjs --isolated-work --no-installer
node tools/publish-web.mjs --out .runtime/slider-api-reproduction/published-web
node tools/verify-web.mjs --out=.runtime/slider-api-reproduction/published-web
```

The collector binds the existing frozen build and copies its executed fixture, synthetic plugin, component probe, workflow and hidden-host helper. Replaying it requires a new output directory: `node .runtime/slider-api-2026-12-30/check-apps.mjs candidate-4 NEW-COLLECTION`. Do not overwrite sealed outputs. Its actual hidden application processes require normal local process/network permissions. All source/fixture/runtime distinctions and declared diagnostics are retained in the executed copies and reports.

All 24 selected original PNGs below were opened directly, inspected for legibility/clipping and copied without edits. They show local synthetic plugin/notes, 1280 × 900 main view, 700 × 740 narrow view and 1000 × 820 separate Settings. Before/current programmatic views share their fixture and viewport; callback status and trace make the behavioral difference visible. The long JSON trace scrolls beneath the principal controls; the complete recorded trace is in the application report. Scrollable narrow content is intentional. These are working local runs, not integration/deployment evidence.

- [native — Unchanged build: the public API slider moved to 4, while the callback status remains unchanged. The bounded diagnostic prevents the independent fluent-return loop.](images/native-before-apps-2-plugin-programmatic.png)
- [native — Current local synthetic plugin: Set to 4 invokes one callback with requested/actual 4; equal repetition does not add another.](images/native-actual-apps-1-plugin-programmatic.png)
- [native — Current plugin: Clamp 100 records requested 100 and actual range value 5 through the real public API.](images/native-actual-apps-1-plugin-clamped.png)
- [native — Current plugin: replacement callback alone handles the real keyboard endpoint and fractional tooltip formatting.](images/native-actual-apps-1-plugin-replaced.png)
- [native — Current real pointer drag: the range has moved while the last committed status remains unchanged until release.](images/native-actual-apps-1-plugin-drag-held.png)
- [native — Current plugin in the emulated system dark scheme; no OS preference is changed.](images/native-actual-apps-1-plugin-dark.png)
- [native — Current local plugin at 700 × 740; principal controls remain visible in the scrollable Settings layout.](images/native-actual-apps-1-plugin-narrow.png)
- [opfs — Unchanged build: the public API slider moved to 4, while the callback status remains unchanged. The bounded diagnostic prevents the independent fluent-return loop.](images/opfs-before-apps-2-plugin-programmatic.png)
- [opfs — Current local synthetic plugin: Set to 4 invokes one callback with requested/actual 4; equal repetition does not add another.](images/opfs-actual-apps-1-plugin-programmatic.png)
- [opfs — Current plugin: Clamp 100 records requested 100 and actual range value 5 through the real public API.](images/opfs-actual-apps-1-plugin-clamped.png)
- [opfs — Current plugin: replacement callback alone handles the real keyboard endpoint and fractional tooltip formatting.](images/opfs-actual-apps-1-plugin-replaced.png)
- [opfs — Current real pointer drag: the range has moved while the last committed status remains unchanged until release.](images/opfs-actual-apps-1-plugin-drag-held.png)
- [opfs — Current plugin in the emulated system dark scheme; no OS preference is changed.](images/opfs-actual-apps-1-plugin-dark.png)
- [opfs — Current local plugin at 700 × 740; principal controls remain visible in the scrollable Settings layout.](images/opfs-actual-apps-1-plugin-narrow.png)
- [readonly — Unchanged build: the public API slider moved to 4, while the callback status remains unchanged. The bounded diagnostic prevents the independent fluent-return loop.](images/readonly-before-apps-2-plugin-programmatic.png)
- [readonly — Current local synthetic plugin: Set to 4 invokes one callback with requested/actual 4; equal repetition does not add another.](images/readonly-actual-apps-1-plugin-programmatic.png)
- [readonly — Current plugin: Clamp 100 records requested 100 and actual range value 5 through the real public API.](images/readonly-actual-apps-1-plugin-clamped.png)
- [readonly — Current plugin: replacement callback alone handles the real keyboard endpoint and fractional tooltip formatting.](images/readonly-actual-apps-1-plugin-replaced.png)
- [readonly — Current real pointer drag: the range has moved while the last committed status remains unchanged until release.](images/readonly-actual-apps-1-plugin-drag-held.png)
- [readonly — Current plugin in the emulated system dark scheme; no OS preference is changed.](images/readonly-actual-apps-1-plugin-dark.png)
- [readonly — Current local plugin at 700 × 740; principal controls remain visible in the scrollable Settings layout.](images/readonly-actual-apps-1-plugin-narrow.png)
- [native — Current separate Settings: real held acknowledgements preserve newer Restore 16 and close waits.](images/native-restore-pending.png)
- [native — Current Appearance: a declared save conflict remains inline and vetoes the actual owned close until explicit retry.](images/native-font-size-save-failure.png)
- [native — Current Appearance: physical imported size 32 stays accurately represented under the compatibility range until explicit edits.](images/native-imported-font-size-32.png)

No source staging, commit, push, deployment, signing/policy change, remote Beads sync or closure of a wider parent is part of this iteration.
