# Canvas selection commands, 2026-12-28

Actual hidden local Slopsidian applications with disposable synthetic data:
43 current app captures, four labelled pre-change captures and four actual
created-note binary readbacks. All 47 unmodified image originals were individually
opened and checked for readable text, controls and clipping. Current source is
03c708ecd01f71407f3876b99344c7e5fd50b21df717a2bfaea1e4a4422be4f6; the before run uses accepted source 18eefe08. Before and after are separate
local runs, not simultaneous upstream comparison or deployment evidence.

The exact core commands are canvas:jump-to-group (Jump to group, lucide-move) and
canvas:convert-to-file (Convert to file..., lucide-file-input). The actual palette
keeps its ordinary text-row presentation. Group search exposes only groups,
including duplicate labels and an explicit Untitled group. It centers the chosen
group without changing Canvas source/history and honestly handles an empty board.
It also works in a cached read-only vault. The all-card Jump action and Mod+F remain
separate. Conversion is offered only for one supported writable text card and
reuses the existing source-document destination/text review. Cancellation writes
nothing; confirmed creation preserves the card identity, geometry, connections
and unknown fields. Actual Undo restores the original Canvas while keeping the
confirmed created note. Conversion's own file barrier is allowed without granting
navigation or a changed source/provider/window authority to proceed.

Native .NET, writable OPFS WASM and cached read-only WASM runs use trusted renderer
keyboard/pointer input in real main and popup documents. All six windows remain
hidden/unfocused with zero native show/focus. Popup error monitoring starts at
creation, error logs are clean and shutdown is acknowledged. Writable main and
popup conversions each create real UTF-8 Unicode/emoji/CRLF note bytes, save their
own disposable Canvas through its normal Save control, and Undo with real Ctrl+Z.
The four linked Markdown outputs are real vault.readBinary results copied before
fixture teardown, not reconstructed expectations. Undo itself retains the note;
only later cleanup closes the owned tab and deletes exact known files with their
verified version. Independent original source/peer drafts, files, histories,
layout, Recents, theme and preferences remain exact or are restored.

The new fixture contains seven cards, including three groups (two Planning Ω and
one untitled). Writable Undo/Redo branches are seeded through the actual domain
model without requestSave or a timer. The separate before run uses its retained
fixture plus one actual group seed. No runtime application behavior is patched.
Cached read-only performs zero remote downloads and omits the conversion command.
Retained Graph clipboard writes use a declared recording boundary; the system
clipboard and native pickers are not accessed.

Retained default Obsidian 1.15.1 static reference confirms the two exact command
ids, labels and icon metadata at offsets 2958543 and 2958788 in app.js (hashes in
validation.json). Neither registration is desktop-gated. No fresh latest-upstream
runtime or pixel-equivalence acceptance is claimed. Group selection and conversion
reuse existing Slopsidian dialogs; the conversion success text currently repeats
in its introduction and status. Original native chooser/gesture presentation,
rich Canvas renderer/export typography, native frame/zoom/logo/privacy, full
command inventories, Settings and physical/mobile/platform parity remain open.

Reproduce after the five build/check steps in Code, using fresh output directories:

```powershell
node tools/smoke.mjs --view-image-menus
node tools/document-actions-web-smoke.mjs --view-image-menus --output=.runtime/canvas-selection-opfs
node tools/settings-web-smoke.mjs --view-image-menus --output=.runtime/canvas-selection-readonly
```

The runners need the existing local .NET SDK, Chromium and WebAssembly prerequisites.
They permit only their own named popup and use renderer automation offscreen,
without a physical desktop input or foreground window. Native passes 81 total
checks, OPFS 27 and read-only 25: 19 new selection-command checks plus 60 retained
image/review/export-command checks. All five build/check steps, 5668 default tests
across 288 modules and 49 separate GitHub tests pass.

[Validation](validation.json), [SHA-bound originals and outputs](manifest.json),
[behavior and limits](../../../CONTEXT-MENU-INVENTORY.md#canvas-selection-commands-2026-12-28).

- [baseline-opfs: main-group](baseline-opfs-main-group.png) — Actual unchanged pre-change source 18eefe08: the main palette lacks Jump to group despite a current group-containing Canvas with one selected text card. Before and after use separate synthetic fixtures; no upstream pixel-equivalence comparison is implied.
- [baseline-opfs: main-convert](baseline-opfs-main-convert.png) — Actual unchanged pre-change source 18eefe08: the main palette lacks Convert to file... despite a current group-containing Canvas with one selected text card. Before and after use separate synthetic fixtures; no upstream pixel-equivalence comparison is implied.
- [baseline-opfs: popup-group](baseline-opfs-popup-group.png) — Actual unchanged pre-change source 18eefe08: the popup palette lacks Jump to group despite a current group-containing Canvas with one selected text card. Before and after use separate synthetic fixtures; no upstream pixel-equivalence comparison is implied.
- [baseline-opfs: popup-convert](baseline-opfs-popup-convert.png) — Actual unchanged pre-change source 18eefe08: the popup palette lacks Convert to file... despite a current group-containing Canvas with one selected text card. Before and after use separate synthetic fixtures; no upstream pixel-equivalence comparison is implied.
- [native: main-group-palette](native-main-group-palette.png) — Actual 1400×900 main window. The exact Jump to group command is available for the current Canvas through its actual owner-document palette. The independent all-card Jump command remains separate.
- [native: main-group-search](native-main-group-search.png) — Actual 1400×900 main window. The group-only chooser searches Planning Ω and shows two genuinely distinct groups with identical labels. Its initial unfiltered state also includes an explicit Untitled group; no ordinary text/file cards are exposed.
- [native: main-group-centered](native-main-group-centered.png) — Actual 1400×900 main window. Trusted keyboard/pointer acceptance centers the second matching group and selects it. Model text/data, both Undo/Redo branches, saved file and independent dirty-note owners remain exact; selection/camera navigation is intentional.
- [native: main-group-empty](native-main-group-empty.png) — Actual 1400×900 main window. An actual empty Canvas still offers Jump to group. The chooser reports No matching groups and disables acceptance; cancelling and closing its temporary tab preserves the original owner.
- [native: main-convert-palette](native-main-convert-palette.png) — Actual 1400×900 main window. With exactly one writable text card selected, the actual palette offers Convert to file... with its exact command identity. Empty, multiple, file/group and read-only selections are unavailable.
- [native: main-convert-reviewed-cancel](native-main-convert-reviewed-cancel.png) — Actual 1400×900 main window. The existing source-document conversion review displays its full destination and exact card text. Cancelling here creates no file and preserves the source model, saved baseline and both history branches.
- [native: main-convert-create-review](native-main-convert-create-review.png) — Actual 1400×900 main window. The real generated-file conversion reviews its absent destination and exact synthetic Unicode/Markdown/CRLF text before the explicit create action. This uses the existing acknowledged conversion workflow, not a fake file API.
- [native: main-convert-created](native-main-convert-created.png) — Actual 1400×900 main window. The host confirmed creation and the Canvas replaced only the reviewed text card, preserving identity, geometry, connections and unknown data. The receipt is terminal and honest; actual raw note bytes were copied into the evidence before fixture cleanup.
- [native: main-convert-undone](native-main-convert-undone.png) — Actual 1400×900 main window. Trusted Canvas Undo restores the original text card and exact Canvas source while retaining the confirmed created note. This is the working application; later version-checked fixture teardown removes only the known disposable files.
- [native: popup-group-palette](native-popup-group-palette.png) — Actual 900×700 popup. The exact Jump to group command is available for the current Canvas through its actual owner-document palette. The independent all-card Jump command remains separate.
- [native: popup-group-search](native-popup-group-search.png) — Actual 900×700 popup. The group-only chooser searches Planning Ω and shows two genuinely distinct groups with identical labels. Its initial unfiltered state also includes an explicit Untitled group; no ordinary text/file cards are exposed.
- [native: popup-group-centered](native-popup-group-centered.png) — Actual 900×700 popup. Trusted keyboard/pointer acceptance centers the second matching group and selects it. Model text/data, both Undo/Redo branches, saved file and independent dirty-note owners remain exact; selection/camera navigation is intentional.
- [native: popup-convert-palette](native-popup-convert-palette.png) — Actual 900×700 popup. With exactly one writable text card selected, the actual palette offers Convert to file... with its exact command identity. Empty, multiple, file/group and read-only selections are unavailable.
- [native: popup-convert-reviewed-cancel](native-popup-convert-reviewed-cancel.png) — Actual 900×700 popup. The existing source-document conversion review displays its full destination and exact card text. Cancelling here creates no file and preserves the source model, saved baseline and both history branches.
- [native: popup-convert-create-review](native-popup-convert-create-review.png) — Actual 900×700 popup. The real generated-file conversion reviews its absent destination and exact synthetic Unicode/Markdown/CRLF text before the explicit create action. This uses the existing acknowledged conversion workflow, not a fake file API.
- [native: popup-convert-created](native-popup-convert-created.png) — Actual 900×700 popup. The host confirmed creation and the Canvas replaced only the reviewed text card, preserving identity, geometry, connections and unknown data. The receipt is terminal and honest; actual raw note bytes were copied into the evidence before fixture cleanup.
- [native: popup-convert-undone](native-popup-convert-undone.png) — Actual 900×700 popup. Trusted Canvas Undo restores the original text card and exact Canvas source while retaining the confirmed created note. This is the working application; later version-checked fixture teardown removes only the known disposable files.
- [opfs: main-group-palette](opfs-main-group-palette.png) — Actual 1400×900 main window. The exact Jump to group command is available for the current Canvas through its actual owner-document palette. The independent all-card Jump command remains separate.
- [opfs: main-group-search](opfs-main-group-search.png) — Actual 1400×900 main window. The group-only chooser searches Planning Ω and shows two genuinely distinct groups with identical labels. Its initial unfiltered state also includes an explicit Untitled group; no ordinary text/file cards are exposed.
- [opfs: main-group-centered](opfs-main-group-centered.png) — Actual 1400×900 main window. Trusted keyboard/pointer acceptance centers the second matching group and selects it. Model text/data, both Undo/Redo branches, saved file and independent dirty-note owners remain exact; selection/camera navigation is intentional.
- [opfs: main-group-empty](opfs-main-group-empty.png) — Actual 1400×900 main window. An actual empty Canvas still offers Jump to group. The chooser reports No matching groups and disables acceptance; cancelling and closing its temporary tab preserves the original owner.
- [opfs: main-convert-palette](opfs-main-convert-palette.png) — Actual 1400×900 main window. With exactly one writable text card selected, the actual palette offers Convert to file... with its exact command identity. Empty, multiple, file/group and read-only selections are unavailable.
- [opfs: main-convert-reviewed-cancel](opfs-main-convert-reviewed-cancel.png) — Actual 1400×900 main window. The existing source-document conversion review displays its full destination and exact card text. Cancelling here creates no file and preserves the source model, saved baseline and both history branches.
- [opfs: main-convert-create-review](opfs-main-convert-create-review.png) — Actual 1400×900 main window. The real generated-file conversion reviews its absent destination and exact synthetic Unicode/Markdown/CRLF text before the explicit create action. This uses the existing acknowledged conversion workflow, not a fake file API.
- [opfs: main-convert-created](opfs-main-convert-created.png) — Actual 1400×900 main window. The host confirmed creation and the Canvas replaced only the reviewed text card, preserving identity, geometry, connections and unknown data. The receipt is terminal and honest; actual raw note bytes were copied into the evidence before fixture cleanup.
- [opfs: main-convert-undone](opfs-main-convert-undone.png) — Actual 1400×900 main window. Trusted Canvas Undo restores the original text card and exact Canvas source while retaining the confirmed created note. This is the working application; later version-checked fixture teardown removes only the known disposable files.
- [opfs: popup-group-palette](opfs-popup-group-palette.png) — Actual 900×700 popup. The exact Jump to group command is available for the current Canvas through its actual owner-document palette. The independent all-card Jump command remains separate.
- [opfs: popup-group-search](opfs-popup-group-search.png) — Actual 900×700 popup. The group-only chooser searches Planning Ω and shows two genuinely distinct groups with identical labels. Its initial unfiltered state also includes an explicit Untitled group; no ordinary text/file cards are exposed.
- [opfs: popup-group-centered](opfs-popup-group-centered.png) — Actual 900×700 popup. Trusted keyboard/pointer acceptance centers the second matching group and selects it. Model text/data, both Undo/Redo branches, saved file and independent dirty-note owners remain exact; selection/camera navigation is intentional.
- [opfs: popup-convert-palette](opfs-popup-convert-palette.png) — Actual 900×700 popup. With exactly one writable text card selected, the actual palette offers Convert to file... with its exact command identity. Empty, multiple, file/group and read-only selections are unavailable.
- [opfs: popup-convert-reviewed-cancel](opfs-popup-convert-reviewed-cancel.png) — Actual 900×700 popup. The existing source-document conversion review displays its full destination and exact card text. Cancelling here creates no file and preserves the source model, saved baseline and both history branches.
- [opfs: popup-convert-create-review](opfs-popup-convert-create-review.png) — Actual 900×700 popup. The real generated-file conversion reviews its absent destination and exact synthetic Unicode/Markdown/CRLF text before the explicit create action. This uses the existing acknowledged conversion workflow, not a fake file API.
- [opfs: popup-convert-created](opfs-popup-convert-created.png) — Actual 900×700 popup. The host confirmed creation and the Canvas replaced only the reviewed text card, preserving identity, geometry, connections and unknown data. The receipt is terminal and honest; actual raw note bytes were copied into the evidence before fixture cleanup.
- [opfs: popup-convert-undone](opfs-popup-convert-undone.png) — Actual 900×700 popup. Trusted Canvas Undo restores the original text card and exact Canvas source while retaining the confirmed created note. This is the working application; later version-checked fixture teardown removes only the known disposable files.
- [readonly: main-group-palette](readonly-main-group-palette.png) — Actual 1400×900 main window. The exact Jump to group command is available for the current Canvas through its actual owner-document palette. The independent all-card Jump command remains separate.
- [readonly: main-group-search](readonly-main-group-search.png) — Actual 1400×900 main window. The group-only chooser searches Planning Ω and shows two genuinely distinct groups with identical labels. Its initial unfiltered state also includes an explicit Untitled group; no ordinary text/file cards are exposed.
- [readonly: main-group-centered](readonly-main-group-centered.png) — Actual 1400×900 main window. Trusted keyboard/pointer acceptance centers the second matching group and selects it. Model text/data, both Undo/Redo branches, saved file and independent dirty-note owners remain exact; selection/camera navigation is intentional.
- [readonly: main-group-empty](readonly-main-group-empty.png) — Actual 1400×900 main window. An actual empty Canvas still offers Jump to group. The chooser reports No matching groups and disables acceptance; cancelling and closing its temporary tab preserves the original owner.
- [readonly: main-convert-readonly](readonly-main-convert-readonly.png) — Actual 1400×900 main window. The actual cached read-only palette omits conversion even for one selected text card. Group navigation remains available and the run performs zero remote downloads.
- [readonly: popup-group-palette](readonly-popup-group-palette.png) — Actual 900×700 popup. The exact Jump to group command is available for the current Canvas through its actual owner-document palette. The independent all-card Jump command remains separate.
- [readonly: popup-group-search](readonly-popup-group-search.png) — Actual 900×700 popup. The group-only chooser searches Planning Ω and shows two genuinely distinct groups with identical labels. Its initial unfiltered state also includes an explicit Untitled group; no ordinary text/file cards are exposed.
- [readonly: popup-group-centered](readonly-popup-group-centered.png) — Actual 900×700 popup. Trusted keyboard/pointer acceptance centers the second matching group and selects it. Model text/data, both Undo/Redo branches, saved file and independent dirty-note owners remain exact; selection/camera navigation is intentional.
- [readonly: popup-convert-readonly](readonly-popup-convert-readonly.png) — Actual 900×700 popup. The actual cached read-only palette omits conversion even for one selected text card. Group navigation remains available and the run performs zero remote downloads.

- [native main: actual created note](native-main-created-note.md) — Actual binary readback of the confirmed synthetic conversion note, copied before version-checked fixture teardown. Undo retained the created file; only later test cleanup removed the disposable original. Local run, not deployment evidence.
- [native popup: actual created note](native-popup-created-note.md) — Actual binary readback of the confirmed synthetic conversion note, copied before version-checked fixture teardown. Undo retained the created file; only later test cleanup removed the disposable original. Local run, not deployment evidence.
- [opfs main: actual created note](opfs-main-created-note.md) — Actual binary readback of the confirmed synthetic conversion note, copied before version-checked fixture teardown. Undo retained the created file; only later test cleanup removed the disposable original. Local run, not deployment evidence.
- [opfs popup: actual created note](opfs-popup-created-note.md) — Actual binary readback of the confirmed synthetic conversion note, copied before version-checked fixture teardown. Undo retained the created file; only later test cleanup removed the disposable original. Local run, not deployment evidence.
