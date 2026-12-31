# Web history pane menus, 2026-12-28

Actual local native application with disposable synthetic history and an independent
typed draft. All 22 original images were individually opened: two labelled
pre-change captures and 20 current states. Source c12cc0471d015198f912049ba338c8f523a480cd36b93e7f8063bf3a64f36d74.
Before/current runs have different viewport/fixture layouts; these are not
simultaneous upstream pixels or deployment evidence.

The shared history header/ellipsis and Clear history row now expose the retained
reference eraser action. Menu composition and actual inactive-tab right clicks
keep the independent peer active. A physical header click selects its owning
pane, matching the reference's WorkspaceLeaf pointerdown behavior. Existing
split/tab hooks stay. The action captures its original provider, registered view,
vault/root/adapter, document/window, parent/tree/pin/group and loaded history
snapshot/revision. A single-use queued invocation rechecks that exact owner.

Clear uses the existing explicit all-history review. A one-row search still
reviews all three captured saved visits. Main Cancel and popup Escape leave the
original raw history bytes unchanged. The retained owner is checked again by
real confirmation and at the serialized configuration commit boundary. A real
pin change retires an open review and real Confirm refuses without a write.
Actual loading and empty snapshots disable the native HTML button; trusted
pointer input on the loading disabled row creates no review or write. Read-only
availability is covered by production tests and a declared native capability
probe, with its exact original descriptor restored. That probe is not a genuine
read-only host integration test.

Actual popup Confirm persists the reviewed clear, retaining recording, retention,
visit limit and opaque fields. [history-cleared.json](history-cleared.json) is
the actual backend file readback. Real Undo restores saved visit IDs/order,
repeated-URL entries, settings and opaque data. Redo has its own confirmation;
Cancel retains restored visits, confirmed Redo clears them, and final Undo
restores original data. [history-restored.json](history-restored.json) is that
actual final file. Original history data is compared exactly; no original byte
formatting claim is inferred from a semantic Undo restore.

The separate real editor begins with both Undo and Redo depth 1. Its editor/
session/CodeMirror document, selection, Undo history identity/depth, saved
document, navigation history and pane ownership remain exact throughout,
including light/dark theme reconfiguration. Original stored peer bytes stay
unchanged. Only its known synthetic draft is restored before closing its owned
tab. Original panes are not reconstructed. Full layout/Recents/theme and the
known last-file choice restore, and the exact owned popup release is awaited.
Only the verified fixture-created absent-to-100% parent dimension is repaired
before complete layout equality. Error/realm audits and acknowledged shutdown
pass with zero window show/focus. The read-only capability descriptor and actual
queue barrier are restored/released even during failed cleanup.

Five build/check steps, 5719 default tests across 293 modules, 49 separate GitHub
tests, 84 focused tests across 11 modules, 65 native history checks (11 new),
64 retained native Web pane checks and 36 OPFS + 34 read-only popup checks pass.
The retained Web viewer still saves the exact source-popup article and keeps
loaded popup core stylesheets through inline updates. Browser runs exercise the
actual published WASM with genuine OPFS/cached-read-only storage and their
strict byte, owner, layout, inventory and cleanup gates. Ten application windows
across the four UI runs stay hidden/offscreen/unfocused with zero show/focus.

Reproduce the native collection from Code with installed native host/Chromium:

```powershell
node tools/smoke.mjs --web-history-pane-menus
```

See [actual observations and regression results](validation.json) and
[original image identities/review notes](manifest.json). The independently
verified capsule is Code/.runtime/evidence/web-history-pane-menus-validated-2026-12-28/receipt.json.
The pre-change baseline and failed header-expectation/disabled-observer attempts
remain retained and unaccepted. Beads remains the work queue; broader parents
stay open.

- Retained default 1.15.1 static reference; no fresh latest-upstream runtime or pixel-equivalence acceptance.
- The existing history toolbar, inline confirmation and Undo/Redo are explicit Slopsidian extensions; the reference clears directly. Full upstream tree, private API and native platform presentation stay open.
- Physical header pointer activation follows the reference. Passive menu composition and actual inactive-tab right clicks keep the independent peer active.
- The read-only native control check uses a declared temporary readOnly capability descriptor. Native persistence is tested on a genuine writable local fixture; genuine read-only native-host integration is not claimed.
- The loading check uses the real history queue and actual refresh; only the timing of an owned queued task is controlled. No read result or configuration write is fabricated.
- All images use synthetic local data and hidden/offscreen windows. Narrow viewport emulation does not prove a physical mobile device, OS focus/input or complete dense history-toolbar layout.
- WASM intentionally has no native Web viewer/history provider. Browser popup runs verify retained shared behavior rather than claiming this native feature exists there.

## before: web-history-pane-baseline-header

Actual local pre-change Web history: its shared header is hidden and the actual tab menu omits Clear history. The application source matches the preceding accepted source; the added background harness is distinct. Synthetic local capture.

![web-history-pane-baseline-header](before-web-history-pane-baseline-header.png)

## before: web-history-pane-baseline-tab-menu

Actual local pre-change Web history: its shared header is hidden and the actual tab menu omits Clear history. The application source matches the preceding accepted source; the added background harness is distinct. Synthetic local capture.

![web-history-pane-baseline-tab-menu](before-web-history-pane-baseline-tab-menu.png)

## native: web-history-pane-main-inactive-menu

Actual native main/popup contextual history menu with painted eraser action. Passive inactive-tab offers preserve the independent active editor and both Undo/Redo branches. Synthetic local capture.

![web-history-pane-main-inactive-menu](native-web-history-pane-main-inactive-menu.png)

## native: web-history-pane-main-header-menu

Actual restored shared history header/ellipsis. A physical header pointer selects its owning pane, matching the retained default pointerdown behavior. Synthetic local capture.

![web-history-pane-main-header-menu](native-web-history-pane-main-header-menu.png)

## native: web-history-pane-main-review-menu

Actual native contextual Clear history menu before opening its explicit all-history review. The one-row filter and independent typed peer remain intact. Synthetic local capture.

![web-history-pane-main-review-menu](native-web-history-pane-main-review-menu.png)

## native: web-history-pane-main-review

Actual all-history review uses its captured document and all three saved visits despite a one-row filter. Cancel/Escape leave the original bytes intact. Synthetic local capture.

![web-history-pane-main-review](native-web-history-pane-main-review.png)

## native: web-history-pane-main-stale-menu

Actual native main/popup contextual history menu with painted eraser action. Passive inactive-tab offers preserve the independent active editor and both Undo/Redo branches. Synthetic local capture.

![web-history-pane-main-stale-menu](native-web-history-pane-main-stale-menu.png)

## native: web-history-pane-main-pin-menu

Actual native main/popup contextual history menu with painted eraser action. Passive inactive-tab offers preserve the independent active editor and both Undo/Redo branches. Synthetic local capture.

![web-history-pane-main-pin-menu](native-web-history-pane-main-pin-menu.png)

## native: web-history-pane-stale-review

Actual pin change retires an already-open review. Real Confirm reports refusal and exact original history bytes stay unchanged. Synthetic local capture.

![web-history-pane-stale-review](native-web-history-pane-stale-review.png)

## native: web-history-pane-main-unpin-menu

Actual native main/popup contextual history menu with painted eraser action. Passive inactive-tab offers preserve the independent active editor and both Undo/Redo branches. Synthetic local capture.

![web-history-pane-main-unpin-menu](native-web-history-pane-main-unpin-menu.png)

## native: web-history-pane-readonly-capability-menu

Declared read-only capability probe in the actual native menu: a temporary own readOnly descriptor makes the actual button disabled and trusted input cannot clear. The genuine fixture remains writable; this is not evidence of a genuine read-only native host. Synthetic local capture.

![web-history-pane-readonly-capability-menu](native-web-history-pane-readonly-capability-menu.png)

## native: web-history-pane-main-loading-menu

Actual history refresh waits behind a controlled owned service queue. The real Clear history button is disabled, and trusted input creates no review or write. No filesystem response is fabricated. Synthetic local capture.

![web-history-pane-main-loading-menu](native-web-history-pane-main-loading-menu.png)

## native: web-history-pane-popup-inactive-menu

Actual native main/popup contextual history menu with painted eraser action. Passive inactive-tab offers preserve the independent active editor and both Undo/Redo branches. Synthetic local capture.

![web-history-pane-popup-inactive-menu](native-web-history-pane-popup-inactive-menu.png)

## native: web-history-pane-popup-review

Actual all-history review uses its captured document and all three saved visits despite a one-row filter. Cancel/Escape leave the original bytes intact. Synthetic local capture.

![web-history-pane-popup-review](native-web-history-pane-popup-review.png)

## native: web-history-pane-popup-light-narrow-menu

Actual popup menu opened with Shift+F10 in an emulated 420×560 light viewport. This checks contained menu controls, not physical mobile or complete history-toolbar presentation. Synthetic local capture.

![web-history-pane-popup-light-narrow-menu](native-web-history-pane-popup-light-narrow-menu.png)

## native: web-history-pane-popup-clear-menu

Actual native main/popup contextual history menu with painted eraser action. Passive inactive-tab offers preserve the independent active editor and both Undo/Redo branches. Synthetic local capture.

![web-history-pane-popup-clear-menu](native-web-history-pane-popup-clear-menu.png)

## native: web-history-pane-popup-cleared

Actual acknowledged clear leaves no saved visits and retains the original recording/retention/limit/opaque fields. The exact persisted JSON is retained. Synthetic local capture.

![web-history-pane-popup-cleared](native-web-history-pane-popup-cleared.png)

## native: web-history-pane-popup-empty-menu

Actual empty history snapshot disables its pane Clear history button. Synthetic local capture.

![web-history-pane-popup-empty-menu](native-web-history-pane-popup-empty-menu.png)

## native: web-history-pane-popup-undo

Actual Undo restores all saved visits through the existing versioned history service. Synthetic local capture.

![web-history-pane-popup-undo](native-web-history-pane-popup-undo.png)

## native: web-history-pane-popup-redo-review

Actual Redo offers its separate explicit removal review; Cancel retains restored data before the next confirmed Redo. Synthetic local capture.

![web-history-pane-popup-redo-review](native-web-history-pane-popup-redo-review.png)

## native: web-history-pane-popup-restored

Actual final Undo restores original saved visits, repeated URL identities, order, recording/settings and opaque fields; actual persisted JSON is retained. Synthetic local capture.

![web-history-pane-popup-restored](native-web-history-pane-popup-restored.png)

## native: web-history-pane-popup-hidden-tab-menu

Actual hidden history tab keeps ordinary tab actions and omits the pane-specific destructive row. Synthetic local capture.

![web-history-pane-popup-hidden-tab-menu](native-web-history-pane-popup-hidden-tab-menu.png)
