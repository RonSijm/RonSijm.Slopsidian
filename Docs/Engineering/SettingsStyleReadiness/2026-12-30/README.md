# Settings styles and live accent controls, 2026-12-30

Delivered Beads child **Slopsidian-v16.15.1** fixes the measured separate-Settings initialization race and keeps live accent controls synchronized without discarding a newer pending choice. The complete Settings inventory/search/chrome parent **Slopsidian-v16.15** and visual-defaults parent **Slopsidian-v16.16** remain in progress with their original contracts.

The first actual unchanged-build probe retained a black swatch in 3 of 8 reopenings after all observed stylesheets had loaded. A second independently audited before collection reproduced it in 4 of 8; the corresponding final build has 0 of 8 stale values, with the expected `#8a5cf5` swatch. On native, genuine OPFS and the cached provider, the old window also applied print-only and CSSOM-disabled inline styles that the main document correctly ignored. Both before and after reports retain those measured token values; an unchanged-looking screenshot alone does not establish stylesheet applicability.

![Actual unchanged cached-provider window: stale black swatch](images/reopen-before-stale-black.png)

![Actual current cached-provider window: ready purple swatch](images/reopen-after-ready-purple.png)

All captures use the actual locally built application and clearly synthetic notes/preferences, with hidden Electron hosts and renderer focus emulation. They are local runtime evidence, with no claim of deployment, original full-app rendering, latest-version comparison or full UI equivalence.

## Behavior and verification

Initial Settings page rendering, ordinary navigation and preference-search activation wait for the current separate window's applicable linked styles. Readiness is acquired once per owned surface; subsequent ordinary navigation continues to use that live document. Disabled resources and inactive media do not block screen rendering. Closed/replaced windows and vault transitions cannot publish a waiting page. Failed initial readiness falls back to the in-page dialog. The stylesheet wait has a five-second bound with load/error listeners, current-link replacement and media-change handling; cleanup removes its timer/subscription/listeners on every exit. The readiness wait stays outside the save/close queue so closing an unrendered page remains responsive.

Mirrors retain media, title/type/nonce and linked-resource integrity, cross-origin and referrer-policy metadata; they preserve loaded node and CSSStyleSheet identity during ordinary body/inline updates. CSSOM-only disabled changes are detected by the existing bounded 500 ms host poll. Linked and inline disabled state have different platform semantics; in particular, an inline style's disabled setter needs an associated sheet. [MDN link disabled](https://developer.mozilla.org/en-US/docs/Web/API/HTMLLinkElement/disabled), [MDN inline style disabled](https://developer.mozilla.org/en-US/docs/Web/API/HTMLStyleElement/disabled).

The accent swatch prefers the effective Settings palette, falling back to the main document only when that surface has no usable palette. Live workspace CSS notifications refresh mounted controls after the mirror's frame. Pending or failed choices retain their displayed value; older acknowledgements and CSS notifications cannot replace a newer pending choice. Cleanup retires CSS listeners/frames, and stale workspace/document/page/vault handlers cannot save. The existing Appearance save failure remains observable by `whenIdle` and therefore by save-gated close. Reused search/input, Escape/navigation and Close handlers are restored after a previous auxiliary document discards its listeners; the actual stable controls have one live handler each, and actual search and Escape interactions are checked across reopening/fallback.

The accepted final collection verifies two real versioned accent writes held before acknowledgement, a real close held behind the latest write, Restore, light/dark transitions, narrow separate Settings, and initial delayed/failed/closed readiness on all three providers. Navigation and search are actually clicked while the readiness gate is held and must render no page until released. The gate is an explicitly declared lifecycle-boundary injection, not an actual slow/failed network claim. Helper tests separately exercise load/error/media replacement and a controlled timeout clock.

Independent writable peer notes retain their exact view, editor, session, CodeMirror document and selection objects, Undo/Redo depths, history, layout parent/root, pin/group and unsaved draft throughout. Only the controlled draft is undone at teardown. Native/OPFS original note, theme and manifest bytes, including BOM/CRLF/non-ASCII content, are rehashed. The complete saved Appearance JSON is compared with native/OPFS physical bytes; the cached provider's complete versioned local preference overlay is read from IndexedDB and every original cached blob remains unchanged. Each host acknowledges five Appearance writes; opaque future data and unrelated font choices are retained.

| Accepted evidence | Result |
| --- | --- |
| Complete default regression suite | 6,735 passed, zero failed/cancelled/skipped/todo |
| Separate GitHub regression suite | 49 passed |
| Total non-overlapping tests | 6,784 passed |
| Focused overlapping regression tests | 108 passed, including 28 new cases |
| Actual host assertions | 28 current groups and 6 unchanged-build counterexample groups |
| Actual repeated separate-window observations | 8 before (4 stale), 8 final (0 stale) |
| Accepted fixture windows | 42, zero show/focus events, normal unforced shutdown |
| Selected original PNGs | 26, directly inspected for readable controls and clipping |
| Frozen core inputs | 1,315, fingerprint `a118592cf5b92429f19511610c9bf70d3990f3081cf29a72b4d588af322e1f37` |
| Portable archive | 1134 members, every member checked against staging plus CRC |

The native package, standalone WASM publish, static asset/serving verifier and TypeScript check pass against the same final source. Portable SHA-256: `ac0d95a3fd69b1050f221a12da096da5e712875c9ab0479f3f074580b09204c8`.

Every accepted main and auxiliary error audit drains through normal teardown and checks the final complete host log; exception, console-error and script-dialog arrays are empty. All windows remain invisible and unfocused. Browser quit is acknowledged without a deadline or forced stop. No OS desktop automation, focus acquisition, native color picker, clipboard, external repository fetch or security-policy change is used.

The initial packaging attempt could not restore NuGet through the sandbox and is retained as a failed attempt. Sandboxed native regressions returned HTTP 500 where a conflict response was expected; the same isolated diagnostic passes with normal host permissions. The incomplete sandbox run was interrupted, retained and excluded from acceptance. Candidate 2's second full run was also interrupted when review found the navigation/search bypass; its partial output is excluded. Its green UI collection and source archive remain as intermediate evidence. Candidate 3's UI collection then exposed stale filtered navigation during a held reopening; it remains a failed/forced collection, and that partial full regression run was interrupted before the correction. A new focused test and synchronous navigation rebuild close this measured gap. Candidate 4 then exposed a real browser reopening bug: the actual input listener inventory was empty, explicit input dispatch still produced zero results, and manual rendering immediately produced two valid results. Its full regression run retained one failure in an old stylesheet DOM fixture missing the now-required attribute ports; the fixture now models real attachment, attributes and loaded link identity. Stable search/input, root keyboard and Close handlers are rebound after adoption without duplicates. These failed collections, two diagnostic runs and the complete failed regression output remain retained and excluded. The first candidate 5 UI collector incorrectly assumed that search activation left focus in the search input; the actual navigation had focused the requested preference, so Escape correctly closed Settings. That failed collector is retained; the final collector explicitly focuses the query before testing query-clear Escape. Only the complete final candidate 5 run and final actual-apps-5 UI collection are accepted. The existing `Microsoft.Extensions.Validation` 10.0.13 NU1903 advisory remains tracked as **Slopsidian-5ke.13**; build logs retain that warning.

## Reproduction and retained artifacts

Run from the `Code` checkout in PowerShell, with the local `.runtime/dotnet` SDK and Node on PATH. The existing isolated packaging and local WASM commands create review artifacts only. Normal host permission is needed for the native error-response regression checks and NuGet restore on this machine.

```powershell
node node_modules/typescript/bin/tsc --noEmit
node tools/test.mjs
node --test tests/github-vault.test.mjs
node tools/package-desktop.mjs --isolated-work --no-installer
node tools/publish-web.mjs --out .runtime/settings-style-readiness-2026-12-30/candidate-5/published-web
node tools/verify-web.mjs --out=.runtime/settings-style-readiness-2026-12-30/candidate-5/published-web
node .runtime/settings-style-readiness-2026-12-30/check-apps.mjs candidate-5 actual-apps-new
node .runtime/settings-style-readiness-2026-12-30/reopen-check.mjs reopen-after-new
```

Use a new collection name: collectors refuse to replace earlier evidence. Before captures use the preceding sealed source/build and `--before`; the before source is `518d4daf31c7666667e9615358d7d1d33f4ed372f24a60f255e7fad51d60e796`. This bounded pass retains five source archives (before, three intermediate revisions and final), 22 unchanged preceding receipts, complete logs and fixture artifacts. The separately generated native packaging source fingerprint is distinct from the normalized core fingerprint; the package manifest binds both.

- [Current actual native/OPFS/cached-provider report](../../../../.runtime/settings-style-readiness-2026-12-30/actual-apps-5/report.json)
- [Unchanged actual provider report](../../../../.runtime/settings-style-readiness-2026-12-30/before-apps-1/report.json)
- [Audited before reopenings](../../../../.runtime/settings-style-readiness-2026-12-30/reopen-before-1/report.json)
- [Audited final reopenings](../../../../.runtime/settings-style-readiness-2026-12-30/reopen-after-4/report.json)
- [First independent before diagnostic](../../../../.runtime/settings-style-readiness-2026-12-30/probe-before-1/report.json)
- [Final source input inventory](../../../../.runtime/settings-style-readiness-2026-12-30/candidate-5/source.json)
- [Verification receipt](../../../../.runtime/evidence/settings-style-readiness-2026-12-30/receipt.json)
- [Independent closeout verification](../../../../.runtime/settings-style-readiness-2026-12-30/closeout-verification.json)
- [PNG origin hashes and dimensions](image-review.json)

The exact-checkout code graph remains unavailable (the registered indexer rejected this root); focused source inspection and current regression/runtime evidence support this change. No other checkout's graph is used. This work does not establish arbitrary external CSSOM rule mutation mirroring, imported-font/image readiness, full accessibility or mobile/DPI/platform coverage, every Settings preference/search state, native chrome equivalence or original/latest-version visual parity. Beads retains those wider contracts.

## Captions

- [native — Unchanged separate Settings: print-only and disabled style applicability is wrong in the measured tokens; the visible swatch can also be stale. The token difference itself is recorded in JSON.](images/native-before-separate-metadata.png)
- [native — Current separate Settings: ready canonical swatch; print-only and disabled style tokens remain inactive.](images/native-separate-correct-metadata.png)
- [native — Current separate Settings: newer blue input remains visible while the accepted red palette surrounds it and the second real save is held.](images/native-latest-choice-pending.png)
- [native — Current separate Settings in Light: the live synthetic cyan palette is inherited without an explicit saved accent.](images/native-separate-light.png)
- [native — Current separate Settings in Dark: the same live synthetic cyan palette is inherited.](images/native-separate-dark.png)
- [native — Current separate Settings at 700 × 740 CSS pixels: the accent control and Restore action remain visible in the stacked scrolling layout.](images/native-separate-narrow.png)
- [native — Current in-page Settings after a declared typed readiness refusal: the fallback message and usable Appearance controls remain owned by the main document.](images/native-controlled-failure-fallback.png)
- [native — Current in-page Settings after removing the synthetic palette: the default purple returns while unrelated preferences and the independent note remain intact.](images/native-dialog-restored-default.png)
- [opfs — Unchanged separate Settings: print-only and disabled style applicability is wrong in the measured tokens; the visible swatch can also be stale. The token difference itself is recorded in JSON.](images/opfs-before-separate-metadata.png)
- [opfs — Current separate Settings: ready canonical swatch; print-only and disabled style tokens remain inactive.](images/opfs-separate-correct-metadata.png)
- [opfs — Current separate Settings: newer blue input remains visible while the accepted red palette surrounds it and the second real save is held.](images/opfs-latest-choice-pending.png)
- [opfs — Current separate Settings in Light: the live synthetic cyan palette is inherited without an explicit saved accent.](images/opfs-separate-light.png)
- [opfs — Current separate Settings in Dark: the same live synthetic cyan palette is inherited.](images/opfs-separate-dark.png)
- [opfs — Current separate Settings at 700 × 740 CSS pixels: the accent control and Restore action remain visible in the stacked scrolling layout.](images/opfs-separate-narrow.png)
- [opfs — Current in-page Settings after a declared typed readiness refusal: the fallback message and usable Appearance controls remain owned by the main document.](images/opfs-controlled-failure-fallback.png)
- [opfs — Current in-page Settings after removing the synthetic palette: the default purple returns while unrelated preferences and the independent note remain intact.](images/opfs-dialog-restored-default.png)
- [readonly — Unchanged separate Settings: print-only and disabled style applicability is wrong in the measured tokens; the visible swatch can also be stale. The token difference itself is recorded in JSON.](images/readonly-before-separate-metadata.png)
- [readonly — Current separate Settings: ready canonical swatch; print-only and disabled style tokens remain inactive.](images/readonly-separate-correct-metadata.png)
- [readonly — Current separate Settings: newer blue input remains visible while the accepted red palette surrounds it and the second real save is held.](images/readonly-latest-choice-pending.png)
- [readonly — Current separate Settings in Light: the live synthetic cyan palette is inherited without an explicit saved accent.](images/readonly-separate-light.png)
- [readonly — Current separate Settings in Dark: the same live synthetic cyan palette is inherited.](images/readonly-separate-dark.png)
- [readonly — Current separate Settings at 700 × 740 CSS pixels: the accent control and Restore action remain visible in the stacked scrolling layout.](images/readonly-separate-narrow.png)
- [readonly — Current in-page Settings after a declared typed readiness refusal: the fallback message and usable Appearance controls remain owned by the main document.](images/readonly-controlled-failure-fallback.png)
- [readonly — Current in-page Settings after removing the synthetic palette: the default purple returns while unrelated preferences and the independent note remain intact.](images/readonly-dialog-restored-default.png)
- [Unchanged cached-provider Settings: actual stale black swatch after styles loaded; the canonical value is purple (#8a5cf5).](images/reopen-before-stale-black.png)
- [Current cached-provider Settings: actual ready purple swatch in the corresponding separate-window viewport.](images/reopen-after-ready-purple.png)
