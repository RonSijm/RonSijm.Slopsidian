# Canvas export command and palette windows, 2026-12-28

These are actual hidden local Slopsidian applications with disposable synthetic
fixtures: 36 current app captures, two labelled pre-change captures and three real
downloaded PNGs. Every original was individually opened and checked for readable
controls and clipping. Images are unmodified. The before run uses accepted source
9c551b39; current runs use 18eefe082814bfcc41af141d78a35ddbe90d146733da9db99bcf452ad6f89f7b. They are separate local runs, not a simultaneous
upstream pixel comparison or proof of deployment.

The before main palette lacks Export as image; before popup Ctrl+P incorrectly
opens the palette in the main document. The current exact core command
canvas:export-as-image opens the existing PNG-first review. Its lucide-image
metadata is registered; the palette retains its ordinary text-row presentation.
The shared picker now follows the actual input document and returns to main after
popup use. Inactive, hidden and empty Canvas states omit the command. Capability
checks do not prepare a scene, fetch/read/save content or open a dialog. Invocation
captures and rechecks the offered scene/file/provider/window/pin/group before the
scheduled work can run; it never redirects to a later active pane.

Current native .NET, writable OPFS WASM and cached read-only WASM runs use trusted
renderer keyboard/pointer input. Writable fixtures retain independent typed note
drafts plus both genuine Canvas Undo/Redo branches, seeded through the actual model
without requestSave or a timer. Read-only uses the saved cached board with zero
remote downloads. Fifteen command PNG previews decode and match their exact
prepared bytes; six actual main/popup PNG files match their prepared output.
Full file/layout/owner/history/selection/pin/group/Recents/theme/preferences and
owned resource restoration pass. All six windows remain hidden/unfocused with
zero native show/focus; popup error monitoring starts at creation and shutdown is
acknowledged. Retained Graph clipboard writing is a declared recording boundary;
the user's clipboard and native picker are not accessed.

The static reference is retained default Obsidian 1.15.1 app.js, command-token
offset 2958327 (see validation.json for SHA-256). Its command is desktop-only;
browser exposure is an explicit Slopsidian extension. Original native viewport,
zoom/logo/privacy, rich Canvas renderer/export typography, full command inventories
and physical/mobile/platform parity remain open. The actual PNGs visibly retain
the existing within-word file-card placeholder wrapping tracked in Slopsidian-eah.6.
The toolbar still defaults to SVG; pane and command start at PNG.

Reproduce after the five build/check steps in Code with fresh output directories:

```powershell
node tools/smoke.mjs --view-image-menus
node tools/document-actions-web-smoke.mjs --view-image-menus --output=.runtime/canvas-command-opfs
node tools/settings-web-smoke.mjs --view-image-menus --output=.runtime/canvas-command-readonly
```

Each host passes 20 image/review/command checks, six specific to the command and
palette ownership. Native also retains 54 earlier navigation/menu checks. Default
regressions pass 5657/5657 across 288 modules, plus 49/49 GitHub tests.
[Validation](validation.json), [SHA-bound images](manifest.json),
[behavior and inventory](../../../CONTEXT-MENU-INVENTORY.md#canvas-export-command-and-palette-windows-2026-12-28).

- [baseline-opfs: command-absent](baseline-opfs-command-absent.png) — Actual accepted pre-change local OPFS runtime: the four-card Canvas is active and pane-export eligible, but searching Export as image returns No results found and its command id is absent.
- [baseline-opfs: popup-palette-misdirected](baseline-opfs-popup-palette-misdirected.png) — Actual accepted pre-change popup after Ctrl+P: its Canvas remains visible while the shared palette incorrectly opens in the separate main document. The paired runtime observation records main=true, popup=false. This image is not a blank/failed current palette.
- [native: inactive](native-inactive.png) — An independent Markdown pane is active. Actual Ctrl+P search omits the Canvas-only image command and leaves the inactive dirty Canvas and notes intact.
- [native: hidden](native-hidden.png) — An ordinary blank tab hides the pinned Canvas. The real palette shows no Canvas image result; closing this temporary tab preserves the original Canvas owner.
- [native: empty](native-empty.png) — The actual synthetic empty Canvas has no exportable cards, so the real palette omits Export as image without preparing or saving anything.
- [native: main-palette](native-main-palette.png) — The dark 1400×900 main-window palette shows the exact Export as image command for the active four-card Canvas. The command carries lucide-image metadata; the shared palette retains its ordinary text-row presentation.
- [native: main-review](native-main-review.png) — Enter on the real main-window palette opens the existing PNG-first review with an exact prepared preview, concise choices and visible status/actions. Writable fixtures retain independent unsaved notes and both genuine Canvas Undo/Redo branches.
- [native: light-palette](native-light-palette.png) — The same command is searchable in transient light Appearance; pointer selection invokes the actual command without saving preferences.
- [native: light-review](native-light-review.png) — The light command-owned review shows the actual prepared PNG and reachable primary choices/status/actions.
- [native: narrow-palette](native-narrow-palette.png) — At an actual 420×900 renderer viewport the command palette and its result stay contained and keyboard-accessible.
- [native: narrow-review](native-narrow-review.png) — At 420×900 the command opens the actual PNG review with its prepared preview and fixed status/download/cancel visible.
- [native: popup-palette](native-popup-palette.png) — Ctrl+P in a genuine 900×700 application popup now places the shared command palette in that popup document. Pointer selection invokes the Canvas command there.
- [native: popup-review](native-popup-review.png) — The actual popup owns the PNG review and preview; independent main-window drafts remain exact. The popup was hidden/offscreen and never shown or focused at the OS level.
- [native: return-main](native-return-main.png) — After actual popup command/export use, Ctrl+P in the main window moves the same shared palette back to the main document without a duplicate or stranded popup dialog.
- [native: command-output](native-command-output.png) — Unmodified actual PNG downloaded from the command-opened review. The current four-card local fixture includes a source note and missing file; optional referenced content remains off. Writable fixtures use the known unsaved board and a declared model-API seed with one real Undo and one Redo branch; cached read-only uses its saved board. Existing file-card placeholder typography remains separate rich-export work.
- [opfs: inactive](opfs-inactive.png) — An independent Markdown pane is active. Actual Ctrl+P search omits the Canvas-only image command and leaves the inactive dirty Canvas and notes intact.
- [opfs: hidden](opfs-hidden.png) — An ordinary blank tab hides the pinned Canvas. The real palette shows no Canvas image result; closing this temporary tab preserves the original Canvas owner.
- [opfs: empty](opfs-empty.png) — The actual synthetic empty Canvas has no exportable cards, so the real palette omits Export as image without preparing or saving anything.
- [opfs: main-palette](opfs-main-palette.png) — The dark 1400×900 main-window palette shows the exact Export as image command for the active four-card Canvas. The command carries lucide-image metadata; the shared palette retains its ordinary text-row presentation.
- [opfs: main-review](opfs-main-review.png) — Enter on the real main-window palette opens the existing PNG-first review with an exact prepared preview, concise choices and visible status/actions. Writable fixtures retain independent unsaved notes and both genuine Canvas Undo/Redo branches.
- [opfs: light-palette](opfs-light-palette.png) — The same command is searchable in transient light Appearance; pointer selection invokes the actual command without saving preferences.
- [opfs: light-review](opfs-light-review.png) — The light command-owned review shows the actual prepared PNG and reachable primary choices/status/actions.
- [opfs: narrow-palette](opfs-narrow-palette.png) — At an actual 420×900 renderer viewport the command palette and its result stay contained and keyboard-accessible.
- [opfs: narrow-review](opfs-narrow-review.png) — At 420×900 the command opens the actual PNG review with its prepared preview and fixed status/download/cancel visible.
- [opfs: popup-palette](opfs-popup-palette.png) — Ctrl+P in a genuine 900×700 application popup now places the shared command palette in that popup document. Pointer selection invokes the Canvas command there.
- [opfs: popup-review](opfs-popup-review.png) — The actual popup owns the PNG review and preview; independent main-window drafts remain exact. The popup was hidden/offscreen and never shown or focused at the OS level.
- [opfs: return-main](opfs-return-main.png) — After actual popup command/export use, Ctrl+P in the main window moves the same shared palette back to the main document without a duplicate or stranded popup dialog.
- [opfs: command-output](opfs-command-output.png) — Unmodified actual PNG downloaded from the command-opened review. The current four-card local fixture includes a source note and missing file; optional referenced content remains off. Writable fixtures use the known unsaved board and a declared model-API seed with one real Undo and one Redo branch; cached read-only uses its saved board. Existing file-card placeholder typography remains separate rich-export work.
- [readonly: inactive](readonly-inactive.png) — An independent Markdown pane is active. Actual Ctrl+P search omits the Canvas-only image command and leaves the inactive dirty Canvas and notes intact.
- [readonly: hidden](readonly-hidden.png) — An ordinary blank tab hides the pinned Canvas. The real palette shows no Canvas image result; closing this temporary tab preserves the original Canvas owner.
- [readonly: empty](readonly-empty.png) — The actual synthetic empty Canvas has no exportable cards, so the real palette omits Export as image without preparing or saving anything.
- [readonly: main-palette](readonly-main-palette.png) — The dark 1400×900 main-window palette shows the exact Export as image command for the active four-card Canvas. The command carries lucide-image metadata; the shared palette retains its ordinary text-row presentation.
- [readonly: main-review](readonly-main-review.png) — Enter on the real main-window palette opens the existing PNG-first review with an exact prepared preview, concise choices and visible status/actions. Writable fixtures retain independent unsaved notes and both genuine Canvas Undo/Redo branches.
- [readonly: light-palette](readonly-light-palette.png) — The same command is searchable in transient light Appearance; pointer selection invokes the actual command without saving preferences.
- [readonly: light-review](readonly-light-review.png) — The light command-owned review shows the actual prepared PNG and reachable primary choices/status/actions.
- [readonly: narrow-palette](readonly-narrow-palette.png) — At an actual 420×900 renderer viewport the command palette and its result stay contained and keyboard-accessible.
- [readonly: narrow-review](readonly-narrow-review.png) — At 420×900 the command opens the actual PNG review with its prepared preview and fixed status/download/cancel visible.
- [readonly: popup-palette](readonly-popup-palette.png) — Ctrl+P in a genuine 900×700 application popup now places the shared command palette in that popup document. Pointer selection invokes the Canvas command there.
- [readonly: popup-review](readonly-popup-review.png) — The actual popup owns the PNG review and preview; independent main-window drafts remain exact. The popup was hidden/offscreen and never shown or focused at the OS level.
- [readonly: return-main](readonly-return-main.png) — After actual popup command/export use, Ctrl+P in the main window moves the same shared palette back to the main document without a duplicate or stranded popup dialog.
- [readonly: command-output](readonly-command-output.png) — Unmodified actual PNG downloaded from the command-opened review. The current four-card local fixture includes a source note and missing file; optional referenced content remains off. Writable fixtures use the known unsaved board and a declared model-API seed with one real Undo and one Redo branch; cached read-only uses its saved board. Existing file-card placeholder typography remains separate rich-export work.
