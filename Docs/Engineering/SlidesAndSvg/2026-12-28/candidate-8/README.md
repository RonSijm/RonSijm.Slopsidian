# Slides menus and local SVG embeds, 2026-12-28

Actual local hidden/offscreen applications with representative disposable synthetic
data: 38 current screenshots and three labelled pre-change screenshots. All 41
unmodified originals were individually opened and checked for readable text,
controls and clipping. Current source is 0b0e4f596a3f23d1aabd255c946c18802cd959d31317da333b58c963894b9f0d; the before app is accepted source
03c708ec. Separate before/after runs are not simultaneous upstream comparison,
remote integration or deployment evidence.

**Slides.** Markdown file and pane menus offer Start presentation with the monitor
icon. The exact slides:start command uses the actual active file view, including
popup windows; the ordinary palette retains its text-row presentation. Visible
inactive panes and a distinct Files target keep their captured source/document
without activation or saves. The note's own live draft is used when present,
otherwise its actual saved/cached text is read. No global metadata update chooses
a different note. Queued and asynchronous work refuses retired source/file/provider/
window/pin/group ownership and newer presentation requests rather than redirecting.
Capability checking reads no source, parses no deck and opens/focuses nothing.

The actual source-document deck supports its existing keyboard/pointer navigation,
scoped shortcuts, Exit/Escape and source focus/selection restoration. Native DOM
ranges, including backwards selections, are retained across native-dialog teardown
so source carets do not follow presentation navigation. Renderer disposal is
awaited. Real links open the real destination and retire the deck; source/provider/
window retirement releases dialog, keymap and resources. The short narrow title
now gets a readable row above controls. An earlier 420px title-column failure was
found by inspecting screenshots despite green behavior/geometry tests; its original
images remain retained and unaccepted. Final runs measure title geometry too.

**SVG.** Native and writable OPFS resource transports now admit local SVG with
root/path/private-file/type guards and the existing 16 MiB binary bound before and
after read. Cached read-only already transported SVG. The shared Reading renderer
now applies the existing strict viewer sanitizer before creating its owned image
Blob URL, including Live Preview and Slides. Actual removed content is reported;
malformed XML remains an explicit error. Raw source bytes are retained. The test
renders an ordinary local SVG, real script/event/foreign/external markup that must
be removed, and malformed XML. Actual sanitized Blob markup and intrinsic 240×100
decode are checked in both Reading and Live Preview on all hosts. No active content
executes and external SVG resources are not requested.

Final native .NET, writable OPFS WASM and cached read-only WASM runs pass 90, 36 and
34 total checks. The 21 Slides and six SVG checks supplement 79 retained image/
review/Canvas-command checks. Twenty-four real presentations include nine popup
file-menu/pointer-Exit cycles; both writable source carets start at the beginning
after trusted typing, and the read-only source carets remain exact. An additional
isolated clean popup on every host closes while presenting. All nine windows stay
hidden/unfocused with zero native show/focus. Popup error monitoring starts at
creation, logs remain clean and shutdown is acknowledged. Seven recorded UI driver/
host processes were verified absent after completion. Main, 900×700 popup, dark,
and 420×560 light captures retain explicit synthetic/local labels here.

Original source/peer drafts, saved files, editor/session/caret/Undo/history/pin/group/
root/document identity, both original Canvas Undo/Redo branches, full layout,
Recents, theme/preferences and owned URLs are preserved or restored. Fixture setup
and cleanup use actual workspace/model APIs, without patching application behavior;
only exact known disposable data/preferences are restored. Canvas history branches
are seeded without requestSave. Retained Graph clipboard writing is a declared
recording boundary; the system clipboard, native picker and OS fullscreen are not
used. The presentation fills its own hidden renderer viewport.

Reproduce after the five build/check steps in Code with fresh output directories:

```powershell
node tools/smoke.mjs --view-image-menus
node tools/document-actions-web-smoke.mjs --view-image-menus --output=.runtime/slides-svg-opfs
node tools/settings-web-smoke.mjs --view-image-menus --output=.runtime/slides-svg-readonly
```

These runners need the existing local .NET SDK, Chromium and WebAssembly
prerequisites and permit only their owned application popups. Full regressions
pass 5688 default tests across 289 modules and 49 separate GitHub tests; all five
build/check steps pass. The retained default Obsidian 1.15.1 app.js command token
is at offset 3125622 (hash in validation.json), with its file-menu and activeDocument
contract. Full Reveal animations/private APIs, richer Slides content, SVG grammar/
sizing/export/interaction, complete menu/Settings inventories and physical/mobile/
platform parity remain open in Beads.

[Validation and actual observations](validation.json), [SHA-bound originals](manifest.json),
[behavior and limits](../../../CONTEXT-MENU-INVENTORY.md#slides-menus-and-svg-embeds-2026-12-28).

- [baseline-opfs: file-menu](baseline-opfs-file-menu.png) — Actual unchanged pre-change source 03c708ec. The Markdown tab file menu lacks Start presentation. Separate synthetic local before/after runs; not a simultaneous upstream comparison or deployment evidence.
- [baseline-opfs: popup-command-main-result](baseline-opfs-popup-command-main-result.png) — Actual unchanged pre-change source 03c708ec. A trusted popup command incorrectly opens the actual deck in main. Separate synthetic local before/after runs; not a simultaneous upstream comparison or deployment evidence.
- [baseline-opfs: popup-empty](baseline-opfs-popup-empty.png) — Actual unchanged pre-change source 03c708ec. The actual invoking popup has no deck because the pre-change presenter mounted in main. Separate synthetic local before/after runs; not a simultaneous upstream comparison or deployment evidence.
- [native: svg-embed-reading](native-svg-embed-reading.png) — Actual Reading view decodes two local SVGs at 240×100. The second image is sanitized from real script/event/foreign/external content; its visible removal notice and the separate malformed-XML error are honest states. Saved source/session/version and owned URLs are preserved. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: svg-embed-live-preview](native-svg-embed-live-preview.png) — Actual Live Preview widgets display the same sanitized SVGs and readable removal/error states. The real source remains clean and exact, active content is not executed and external SVG resources are not requested. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-main-inactive-menu](native-slides-main-inactive-menu.png) — The actual inactive visible Markdown tab offers Start presentation in its file menu, with a painted monitor icon. Opening the menu keeps the independent peer active and preserves all drafts. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-main-first](native-slides-main-first.png) — The offered main note is presented without activation or saving. Real nested Markdown, a fenced thematic break and a document-wide reference render independently of its source editor. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-main-rich](native-slides-main-rich.png) — The second real slide decodes the vault SVG and renders a table and callout. The SVG came through the same guarded resource/sanitizer path; source text, caret and Undo/history remain exact. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-main-final](native-slides-main-final.png) — The final slide shows its exact saved text and, in writable fixtures, trusted unsaved presentation text. The source caret remains at its captured start rather than following presentation End navigation. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-main-command-palette](native-slides-main-command-palette.png) — The exact slides:start core command is found through the actual owner-document palette. Its lucide-monitor metadata is registered; the palette retains its ordinary text-row presentation. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-main-command-first](native-slides-main-command-first.png) — The actual main command opens the captured note and source document. The independent source editor, selection, Undo/history and saved bytes are preserved. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-main-light-narrow](native-slides-main-light-narrow.png) — Actual 420×560 light presentation. Navigation, progress and Exit remain contained, with the content stage scrolling independently as needed. This is a bounded narrow layout check, not full mobile/physical-platform parity. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-popup-command-palette](native-slides-popup-command-palette.png) — Actual 900×700 popup command palette. Command resolution now uses the active file view, rather than a most-recent-main-leaf lookup. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-popup-first](native-slides-popup-first.png) — The actual popup command renders its own captured note inside that popup. It no longer mounts the presentation in the main document. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-popup-rich](native-slides-popup-rich.png) — Actual popup navigation renders the local SVG, table and callout in the popup document. Main-window drafts and the popup source remain exact. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-popup-final](native-slides-popup-final.png) — Actual popup End navigation shows its last slide and the appropriate live/saved text. Exit restores captured native DOM selection as well as editor ownership. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-popup-inactive-menu](native-slides-popup-inactive-menu.png) — The actual visible inactive popup tab offers the same Start presentation file-menu row while the independent main peer remains active. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-popup-menu-result](native-slides-popup-menu-result.png) — The popup file-menu action presents its offered note and document without activating the main peer or changing source state. The final run repeats pointer Exit three times and verifies exact source caret/Undo after every cycle. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-files-target-menu](native-slides-files-target-menu.png) — A real Files entry distinct from every open presentation source offers Start presentation. The action captures that selected Markdown file without activating another pane. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-files-target-result](native-slides-files-target-result.png) — The Files action renders the actual selected saved note. Its real link subsequently opens the real destination and retires the deck, preserving the original independent source owners. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-non-markdown-menu](native-slides-non-markdown-menu.png) — A real SVG file entry retains its own file actions and omits the Markdown-only presentation row. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-retiring-popup-palette](native-slides-retiring-popup-palette.png) — An additional isolated clean popup offers the exact command through its actual palette before the close-while-presenting lifecycle check. Synthetic local native .NET run; all windows hidden/offscreen.
- [native: slides-retiring-popup](native-slides-retiring-popup.png) — The additional real popup is presenting immediately before the workspace closes its clean source/window. Recorded release retires its leaf, dialog, renderer, scope and surface; pagehide/error monitoring began at creation. Synthetic local native .NET run; all windows hidden/offscreen.
- [opfs: svg-embed-reading](opfs-svg-embed-reading.png) — Actual Reading view decodes two local SVGs at 240×100. The second image is sanitized from real script/event/foreign/external content; its visible removal notice and the separate malformed-XML error are honest states. Saved source/session/version and owned URLs are preserved. Synthetic local writable OPFS run; all windows hidden/offscreen.
- [opfs: svg-embed-live-preview](opfs-svg-embed-live-preview.png) — Actual Live Preview widgets display the same sanitized SVGs and readable removal/error states. The real source remains clean and exact, active content is not executed and external SVG resources are not requested. Synthetic local writable OPFS run; all windows hidden/offscreen.
- [opfs: slides-main-inactive-menu](opfs-slides-main-inactive-menu.png) — The actual inactive visible Markdown tab offers Start presentation in its file menu, with a painted monitor icon. Opening the menu keeps the independent peer active and preserves all drafts. Synthetic local writable OPFS run; all windows hidden/offscreen.
- [opfs: slides-main-first](opfs-slides-main-first.png) — The offered main note is presented without activation or saving. Real nested Markdown, a fenced thematic break and a document-wide reference render independently of its source editor. Synthetic local writable OPFS run; all windows hidden/offscreen.
- [opfs: slides-main-light-narrow](opfs-slides-main-light-narrow.png) — Actual 420×560 light presentation. Navigation, progress and Exit remain contained, with the content stage scrolling independently as needed. This is a bounded narrow layout check, not full mobile/physical-platform parity. Synthetic local writable OPFS run; all windows hidden/offscreen.
- [opfs: slides-popup-first](opfs-slides-popup-first.png) — The actual popup command renders its own captured note inside that popup. It no longer mounts the presentation in the main document. Synthetic local writable OPFS run; all windows hidden/offscreen.
- [opfs: slides-popup-menu-result](opfs-slides-popup-menu-result.png) — The popup file-menu action presents its offered note and document without activating the main peer or changing source state. The final run repeats pointer Exit three times and verifies exact source caret/Undo after every cycle. Synthetic local writable OPFS run; all windows hidden/offscreen.
- [opfs: slides-files-target-result](opfs-slides-files-target-result.png) — The Files action renders the actual selected saved note. Its real link subsequently opens the real destination and retires the deck, preserving the original independent source owners. Synthetic local writable OPFS run; all windows hidden/offscreen.
- [opfs: slides-retiring-popup](opfs-slides-retiring-popup.png) — The additional real popup is presenting immediately before the workspace closes its clean source/window. Recorded release retires its leaf, dialog, renderer, scope and surface; pagehide/error monitoring began at creation. Synthetic local writable OPFS run; all windows hidden/offscreen.
- [readonly: svg-embed-reading](readonly-svg-embed-reading.png) — Actual Reading view decodes two local SVGs at 240×100. The second image is sanitized from real script/event/foreign/external content; its visible removal notice and the separate malformed-XML error are honest states. Saved source/session/version and owned URLs are preserved. Synthetic local cached read-only run; all windows hidden/offscreen.
- [readonly: svg-embed-live-preview](readonly-svg-embed-live-preview.png) — Actual Live Preview widgets display the same sanitized SVGs and readable removal/error states. The real source remains clean and exact, active content is not executed and external SVG resources are not requested. Synthetic local cached read-only run; all windows hidden/offscreen.
- [readonly: slides-main-inactive-menu](readonly-slides-main-inactive-menu.png) — The actual inactive visible Markdown tab offers Start presentation in its file menu, with a painted monitor icon. Opening the menu keeps the independent peer active and preserves all drafts. Synthetic local cached read-only run; all windows hidden/offscreen.
- [readonly: slides-main-first](readonly-slides-main-first.png) — The offered main note is presented without activation or saving. Real nested Markdown, a fenced thematic break and a document-wide reference render independently of its source editor. Synthetic local cached read-only run; all windows hidden/offscreen.
- [readonly: slides-main-light-narrow](readonly-slides-main-light-narrow.png) — Actual 420×560 light presentation. Navigation, progress and Exit remain contained, with the content stage scrolling independently as needed. This is a bounded narrow layout check, not full mobile/physical-platform parity. Synthetic local cached read-only run; all windows hidden/offscreen.
- [readonly: slides-popup-first](readonly-slides-popup-first.png) — The actual popup command renders its own captured note inside that popup. It no longer mounts the presentation in the main document. Synthetic local cached read-only run; all windows hidden/offscreen.
- [readonly: slides-popup-menu-result](readonly-slides-popup-menu-result.png) — The popup file-menu action presents its offered note and document without activating the main peer or changing source state. The final run repeats pointer Exit three times and verifies exact source caret/Undo after every cycle. Synthetic local cached read-only run; all windows hidden/offscreen.
- [readonly: slides-files-target-result](readonly-slides-files-target-result.png) — The Files action renders the actual selected saved note. Its real link subsequently opens the real destination and retires the deck, preserving the original independent source owners. Synthetic local cached read-only run; all windows hidden/offscreen.
- [readonly: slides-retiring-popup](readonly-slides-retiring-popup.png) — The additional real popup is presenting immediately before the workspace closes its clean source/window. Recorded release retires its leaf, dialog, renderer, scope and surface; pagehide/error monitoring began at creation. Synthetic local cached read-only run; all windows hidden/offscreen.
