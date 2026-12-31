# Native menu disabled-state evidence, 2026-12-28

Beads child Slopsidian-v16.14.14 corrects three retained smoke collectors to read
the actual HTMLButtonElement.disabled property. Only three tool files change;
all product sources stay byte-identical. Nine original local synthetic images
were individually opened: one labelled previous capture and eight current ones.
Source a16ecd2f9d4c3a977e954f2605faf709d3f1761afa34a3191b41612b87892ec2.

The preceding accepted Web screenshot already greys Reset zoom at 100%, while
its raw ARIA-only observation incorrectly says disabled:false. The current
same-row evidence records disabled:true at 100%, false at a measured 110%, and
true after reset. Trusted pointer input on the disabled button changes neither
zoom nor revision. This corrects the report without inventing a visual change.

The two other collectors previously used a CSS fallback that already observed
their existing disabled states. They now read the canonical native property.
The actual Make a copy button is enabled in native/OPFS writable storage and
disabled in genuine cached-read-only storage; the existing real stored-byte
copy, rename, no-write, draft/history and cleanup checks remain in force.

For native, OPFS and cached-read-only Graphs, only the existing declared
clipboard recording port is temporarily unavailable. The actual Copy screenshot
button becomes disabled, trusted input writes nothing and its exact original
port is restored. All existing real PNG encoding/decoding/pixel/alpha/camera,
denial/deferred acknowledgement, Canvas export, SVG/Slides and independent
source/layout/storage checks continue. Physical OS clipboard delivery is not
claimed. The native Web viewer retains its real Find/zoom and exact source-popup
article-save/CSS checks.

Five build/check steps, 5719 default tests across 293 modules, 49 separate GitHub
tests, 134 focused tests across seven modules and 298 UI checks across seven
collections pass. All 17 application windows are hidden/offscreen/unfocused,
with zero show/focus and clean errors/acknowledged shutdown. The 25 exact
recorded build/test/driver/host PIDs are absent or reused after their runs.

Reproduce the native collections separately from Code with the installed host:

```powershell
node tools/smoke.mjs --web-pane-menus
node tools/smoke.mjs --entry-copy
node tools/smoke.mjs --view-image-menus
```

For published-WASM storage runs, first publish/verify the application, then run
each command separately with a fresh disposable output directory:

```powershell
node tools/document-actions-web-smoke.mjs --entry-copy --output=.runtime/menu-disabled-opfs-entry-review
node tools/settings-web-smoke.mjs --entry-copy --output=.runtime/menu-disabled-readonly-entry-review
node tools/document-actions-web-smoke.mjs --view-image-menus --output=.runtime/menu-disabled-opfs-image-review
node tools/settings-web-smoke.mjs --view-image-menus --output=.runtime/menu-disabled-readonly-image-review
```

See [actual button observations](disabled-state-observations.json),
[validation and limits](validation.json) and
[original image identities/review notes](manifest.json).
The capsule is Code/.runtime/evidence/menu-disabled-observations-validated-2026-12-28/receipt.json.
Accepted run selection is explicit: existing green build/tests and Web/browser
image runs are retained; only failed entry preflights were repeated after the
private runner's unsupported --entry-copies switch was corrected to --entry-copy.
Those failed attempts exited before application launch and remain unaccepted.
The private invocation change did not change the frozen source fingerprint.
Beads remains the work queue and the broader menu parent remains open.

- This is a test-observation correction. All client, desktop and backend product inputs are byte-identical to the preceding accepted source; no product UI change or fresh upstream runtime comparison is claimed.
- Entry-copy and image collectors already had is-disabled CSS fallbacks. Their historic read-only/availability checks were not proven false; the old Web collector alone demonstrably reported Reset zoom disabled:false at 100%. Previous immutable receipts are unchanged.
- The unavailable Graph clipboard case temporarily removes write only from the existing owned navigator.clipboard recording port, then restores its exact function. This is a declared final boundary, not OS clipboard permission or physical delivery evidence.
- The browser runs use actual published WASM with genuine writable OPFS or cached read-only blobs. Cached read-only does not establish genuine native filesystem read-only integration or fresh remote GitHub access.
- Images are unmodified local synthetic captures. They establish the inspected menu bounds/readability, not complete narrow Graph-toolbar, physical mobile, native gesture or upstream pixel parity.
- Application windows remain hidden/offscreen/unfocused with zero show/focus events. The process audit checks only recorded driver/host PIDs; no global foreground/process inventory or process termination is used.

## before: web-reset-at100-old-observation

Previous actual native UI already greys Reset zoom at 100%, while its old Web collector recorded disabled:false. This is a diagnostic defect, not a visual product change. The image and raw report are rehashed from the preceding immutable accepted capsule. Synthetic local capture.

![web-reset-at100-old-observation](before-web-reset-at100-old-observation.png)

## webpane: web-reset-at100

Actual native Reset zoom button at 100%: disabled:true, aria-disabled absent. Trusted input changes neither zoom nor its revision. Synthetic local capture.

![web-reset-at100](webpane-web-reset-at100.png)

## webpane: web-reset-at110

Actual native Reset zoom button after measured 110% page zoom: disabled:false. The real reset then returns the page to 100% and the row to disabled. Synthetic local capture.

![web-reset-at110](webpane-web-reset-at110.png)

## image: native-graph-unavailable

Actual native Graph menu with only its pre-existing declared clipboard recording port temporarily unavailable. The real button is disabled; trusted input writes nothing and its exact original port restores before real PNG copying. No OS clipboard delivery is claimed. Synthetic local capture.

![native-graph-unavailable](image-native-graph-unavailable.png)

## opfs-image: opfs-graph-unavailable

Actual published-WASM Graph menu in genuine writable OPFS, with its declared clipboard recording port temporarily unavailable. The disabled button writes nothing; real encoded PNG/pixel checks continue after restoration. Synthetic local capture.

![opfs-graph-unavailable](opfs-image-opfs-graph-unavailable.png)

## readonly-image: readonly-graph-unavailable

Actual published-WASM Graph menu in genuine cached-read-only storage, with only the declared clipboard recording port unavailable. The disabled button writes nothing; restoring that port permits read-only Graph export without a vault write. Synthetic local capture.

![readonly-graph-unavailable](readonly-image-readonly-graph-unavailable.png)

## entry: native-copy-enabled

Actual native writable file context menu: Make a copy is an enabled native button. The existing real copy/rename and exact stored-source/draft/history checks pass. Synthetic local capture.

![native-copy-enabled](entry-native-copy-enabled.png)

## opfs-entry: opfs-copy-enabled

Actual genuine writable OPFS file context menu: Make a copy is enabled, followed by the unchanged real copy/rename/storage/ownership checks. Synthetic local capture.

![opfs-copy-enabled](opfs-entry-opfs-copy-enabled.png)

## readonly-entry: readonly-copy-disabled

Actual genuine cached-read-only file context menu: Make a copy is a disabled native button. Trusted activation creates no copy or rename dialog and exact stored bytes remain unchanged. The earlier CSS fallback already observed this correctly. Synthetic local capture.

![readonly-copy-disabled](readonly-entry-readonly-copy-disabled.png)
