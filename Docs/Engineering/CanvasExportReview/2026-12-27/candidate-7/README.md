# Canvas image export review, 2026-12-27

These 27 current application screenshots and three actual PNG outputs show
disposable synthetic local Slopsidian data. Three clearly-labelled retained
before images come from accepted source 4348f188 and its older two-card fixture;
current images use four cards, including a source note and a missing file. They
show the review-layout change, not a controlled upstream pixel comparison.
All 33 images were checked for readability and clipping. The manifest distinguishes
current originals opened individually from images whose SHA-256 exactly matches
an individually inspected original in the preceding candidate.

The compact review keeps primary choices, current prepared preview and actions
visible initially at 1400×900 and in a real 900×700 popup. Native Content options
and Export details disclosures retain optional choices and detailed review.
Status, omission/lossy/clipping warnings, errors and actions stay outside scrolling
content at 420×900 and420×560. At the short size upper content may scroll out of
view while title/status/actions stay contained. Trusted Tab/Enter, pointer,
local live/saved-note inclusion, missing-file omission, JPEG error/recovery and
pin-owner retirement/fresh reopening are checked.

All four supported format previews decode in the actual application and match
their real prepared Blob bytes. The recording URL-create/revoke observation
does not replace image preparation or URL creation and does not change Electron's
blob-fetch policy. Six Canvas PNG downloads are actual owned-directory files
and match their prepared bytes. Known Canvas and Markdown drafts, original files,
editors/selection/Undo/history/pin/group/root/document identity, full layout,
Recents, theme and preferences are preserved/restored. PNG-first pane export
and SVG-default toolbar behavior remain covered.

All six main/popup application windows remained hidden/unfocused with zero
show/focus events and acknowledged clean exit. Popup error/rejection listeners
ran from creation; current error logs are clean. Retained Graph clipboard checks
use a declared recording/denial/delayed-acknowledgement boundary without accessing
the user's system clipboard. No native picker is opened. Native uses local .NET;
OPFS and cached read-only use the published WASM application, with zero remote
downloads in the cached run. These are local results, not deployment evidence.

The comparison uses retained default Obsidian 1.15.1 JavaScript inspected statically.
Its viewport/zoom/logo/privacy and native renderer export remain separate work,
as do richer Canvas fidelity, private providers and full mobile/platform parity.
The browser pane action remains an explicit Slopsidian extension.

After the five build/check steps, reproduce in Code with fresh output directories:

```powershell
node tools/smoke.mjs --view-image-menus
node tools/document-actions-web-smoke.mjs --view-image-menus --output=.runtime/canvas-review-opfs
node tools/settings-web-smoke.mjs --view-image-menus --output=.runtime/canvas-review-readonly
```

Each host passes 14 combined image-menu/review checks, seven specific to this
review. The native run also retains 54 earlier navigation/menu checks. Browser
launch permits only owned named same-origin popups. Local .NET/Chromium process
execution is required; renderer CDP input is not physical OS input.
[Validation](validation.json), [SHA-bound images](manifest.json),
[behavior and inventory](../../../CONTEXT-MENU-INVENTORY.md#canvas-image-export-review-2026-12-27).

- [native: before-review](native-before-review.png) — Retained accepted before image, source4348f188: the older two-card synthetic fixture shows the long Canvas help/limit text above the preview and download actions. This is a labelled historical comparison, not a simultaneous run with the current four-card fixture.
- [native: canvas-review-initial](native-canvas-review-initial.png) — The current dark 1400×900 main review shows PNG, primary choices, actual prepared preview, concise status and Cancel/Download without scrolling. Optional content and detailed information start collapsed.
- [native: canvas-review-content](native-canvas-review-content.png) — Trusted content choices include the current note plus a missing-card omission and format supported Markdown. Inclusions/omissions remain reviewable and the primary status reports the omission; actions stay visible.
- [native: canvas-review-error](native-canvas-review-error.png) — Choosing JPEG with a transparent background shows an actionable error outside disclosures and keeps download disabled. Cancel stays available.
- [native: canvas-review-jpeg](native-canvas-review-jpeg.png) — After an explicit white-background choice, the actual JPEG preview matches the prepared blob and the primary status retains its lossy-compression warning and content omission.
- [native: canvas-review-light](native-canvas-review-light.png) — The current review in transient light Appearance keeps its preview, legible controls, concise status and primary download action visible.
- [native: canvas-review-narrow](native-canvas-review-narrow.png) — At420×900, primary controls, actual preview and the fixed status/action area fit inside the viewport. Optional content stays collapsed.
- [native: canvas-review-short](native-canvas-review-short.png) — At420×560, only content scrolls; the title, status and Cancel/Download stay visible. This image preserves the actual scroll position after opening/closing Export details, so some upper labels are above the scroll viewport.
- [native: canvas-review-retired](native-canvas-review-retired.png) — Changing the offered pane pin owner retires the captured review, removes its preview and disables download, with the stale-state error visible outside optional details. A fresh reopening is validated separately.
- [native: canvas-review-popup](native-canvas-review-popup.png) — The actual900×700 popup owns the compact PNG review and initially shows primary choices, prepared preview, status and actions without scrolling; independent main-window owners remain intact.
- [native: output-canvas](native-output-canvas.png) — Unmodified actual downloaded PNG from the current four-card synthetic board. Writable hosts include the known unsaved Canvas text; cached read-only uses its saved board. Optional local content is off for this final download, so file cards retain explicit placeholders.
- [opfs: before-review](opfs-before-review.png) — Retained accepted before image, source4348f188: the older two-card synthetic fixture shows the long Canvas help/limit text above the preview and download actions. This is a labelled historical comparison, not a simultaneous run with the current four-card fixture.
- [opfs: canvas-review-initial](opfs-canvas-review-initial.png) — The current dark 1400×900 main review shows PNG, primary choices, actual prepared preview, concise status and Cancel/Download without scrolling. Optional content and detailed information start collapsed.
- [opfs: canvas-review-content](opfs-canvas-review-content.png) — Trusted content choices include the current note plus a missing-card omission and format supported Markdown. Inclusions/omissions remain reviewable and the primary status reports the omission; actions stay visible.
- [opfs: canvas-review-error](opfs-canvas-review-error.png) — Choosing JPEG with a transparent background shows an actionable error outside disclosures and keeps download disabled. Cancel stays available.
- [opfs: canvas-review-jpeg](opfs-canvas-review-jpeg.png) — After an explicit white-background choice, the actual JPEG preview matches the prepared blob and the primary status retains its lossy-compression warning and content omission.
- [opfs: canvas-review-light](opfs-canvas-review-light.png) — The current review in transient light Appearance keeps its preview, legible controls, concise status and primary download action visible.
- [opfs: canvas-review-narrow](opfs-canvas-review-narrow.png) — At420×900, primary controls, actual preview and the fixed status/action area fit inside the viewport. Optional content stays collapsed.
- [opfs: canvas-review-short](opfs-canvas-review-short.png) — At420×560, only content scrolls; the title, status and Cancel/Download stay visible. This image preserves the actual scroll position after opening/closing Export details, so some upper labels are above the scroll viewport.
- [opfs: canvas-review-retired](opfs-canvas-review-retired.png) — Changing the offered pane pin owner retires the captured review, removes its preview and disables download, with the stale-state error visible outside optional details. A fresh reopening is validated separately.
- [opfs: canvas-review-popup](opfs-canvas-review-popup.png) — The actual900×700 popup owns the compact PNG review and initially shows primary choices, prepared preview, status and actions without scrolling; independent main-window owners remain intact.
- [opfs: output-canvas](opfs-output-canvas.png) — Unmodified actual downloaded PNG from the current four-card synthetic board. Writable hosts include the known unsaved Canvas text; cached read-only uses its saved board. Optional local content is off for this final download, so file cards retain explicit placeholders.
- [readonly: before-review](readonly-before-review.png) — Retained accepted before image, source4348f188: the older two-card synthetic fixture shows the long Canvas help/limit text above the preview and download actions. This is a labelled historical comparison, not a simultaneous run with the current four-card fixture.
- [readonly: canvas-review-initial](readonly-canvas-review-initial.png) — The current dark 1400×900 main review shows PNG, primary choices, actual prepared preview, concise status and Cancel/Download without scrolling. Optional content and detailed information start collapsed.
- [readonly: canvas-review-content](readonly-canvas-review-content.png) — Trusted content choices include the current note plus a missing-card omission and format supported Markdown. Inclusions/omissions remain reviewable and the primary status reports the omission; actions stay visible.
- [readonly: canvas-review-error](readonly-canvas-review-error.png) — Choosing JPEG with a transparent background shows an actionable error outside disclosures and keeps download disabled. Cancel stays available.
- [readonly: canvas-review-jpeg](readonly-canvas-review-jpeg.png) — After an explicit white-background choice, the actual JPEG preview matches the prepared blob and the primary status retains its lossy-compression warning and content omission.
- [readonly: canvas-review-light](readonly-canvas-review-light.png) — The current review in transient light Appearance keeps its preview, legible controls, concise status and primary download action visible.
- [readonly: canvas-review-narrow](readonly-canvas-review-narrow.png) — At420×900, primary controls, actual preview and the fixed status/action area fit inside the viewport. Optional content stays collapsed.
- [readonly: canvas-review-short](readonly-canvas-review-short.png) — At420×560, only content scrolls; the title, status and Cancel/Download stay visible. This image preserves the actual scroll position after opening/closing Export details, so some upper labels are above the scroll viewport.
- [readonly: canvas-review-retired](readonly-canvas-review-retired.png) — Changing the offered pane pin owner retires the captured review, removes its preview and disables download, with the stale-state error visible outside optional details. A fresh reopening is validated separately.
- [readonly: canvas-review-popup](readonly-canvas-review-popup.png) — The actual900×700 popup owns the compact PNG review and initially shows primary choices, prepared preview, status and actions without scrolling; independent main-window owners remain intact.
- [readonly: output-canvas](readonly-output-canvas.png) — Unmodified actual downloaded PNG from the current four-card synthetic board. Writable hosts include the known unsaved Canvas text; cached read-only uses its saved board. Optional local content is off for this final download, so file cards retain explicit placeholders.
