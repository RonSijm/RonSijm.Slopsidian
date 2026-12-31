# Graph and Web bookmark controls, 2026-12-28

Beads child Slopsidian-v16.14.15 delivers captured Graph and native Web bookmark
controls. Twenty-one original images were individually opened: two labelled
previous captures and nineteen current states. All use local synthetic data.
Source 7278bc57d759db5f1e3be900267d9daf9efbb2ba945193ed0ace2262a64086cc; 1183 inputs. Before/current fixtures and viewports differ.

Visible Graph pane/tab menus now offer Bookmark for the actual options snapshot.
Each save creates an independent graph bookmark, excluding its transient camera;
an existing snapshot does not invent an Edit action or filled Graph header.
Actual native and writable-OPFS main/popup dialogs capture options and open in
their source document, with a fixed target and focused editable title. Genuine
cached-read-only menus keep the native button disabled. Trusted disabled input
opens no writer and changes no data. Hidden Graph tabs omit the pane hook.

Committed native Web pages now offer Bookmark/Edit bookmark by exact URL. A saved
URL gets the filled header indicator; header Edit preserves the inactive peer.
Main and actual popup Add/Edit dialogs retain their own URL/title/document.
Current-view commands edit the existing file/URL item rather than duplicating
it, and URL removal uses the existing explicit review. The captured owner is
rechecked before opening and through the real serialized configuration save.
Blank/loading/failed/uncommitted pages and stale provider, navigation, options,
bookmark data, vault/root/adapter, view/document/window, tree/pin/group owners are
refused. File and Search commands share guarded fixed-target capture; captured
Search whitespace and existing file/URL unknown fields are preserved.

The actual saved native and OPFS configuration readbacks are retained below.
Real reviewed removals restore all original logical bookmark items and unknown
fields; only exact acknowledged synthetic fixture bytes are then restored before
the real provider reloads. Independent typed peer editor/session/saved document,
CodeMirror document/selection, Undo/Redo, history and owners remain exact. The
peer has its own synthetic note, avoiding any original pane's shared document.
Original stored bytes, complete layout/Recents/theme and original pane objects
restore; the actual owned popup release is acknowledged and realm/errors stay
clean. Original panes are not reconstructed to manufacture a passing result.

All five build/check steps, 5732 default tests across 293 modules, 49 separate
GitHub tests and 47 focused tests pass on the same frozen source. Three actual
application collections pass 90 checks: 69 native, 12 writable OPFS and nine
cached-read-only. These include 20 new view-bookmark and 16 retained file-bookmark
checks, plus 54 retained native navigation/menu checks. All six application
windows stay hidden/offscreen/unfocused with zero show/focus events. The 15 exact
recorded final build/test/driver/host process lifecycles are resolved.

Reproduce from Code, running each collection separately with disposable output:

```powershell
$env:SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR = (New-Item -ItemType Directory .runtime/bookmark-view-native-review).FullName
node tools/smoke.mjs --bookmark-view-actions
$env:SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR = (New-Item -ItemType Directory .runtime/bookmark-view-opfs-review).FullName
node tools/document-actions-web-smoke.mjs --bookmark-view-actions --output=.runtime/bookmark-view-opfs-review
$env:SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR = (New-Item -ItemType Directory .runtime/bookmark-view-readonly-review).FullName
node tools/settings-web-smoke.mjs --bookmark-view-actions --output=.runtime/bookmark-view-readonly-review
```

Native and published-WASM builds must already match current source. Use fresh
review directories and restore the caller's prior output environment value after
running. These established smoke hosts require local subprocess/loopback access.

See [source-bound validation and actual observations](validation.json) and
[original image identities/review notes](manifest.json).
The independently checked capsule is Code/.runtime/evidence/bookmark-view-actions-validated-2026-12-28/receipt.json.
Initial launcher/fixture/visibility failures and the first mixed-source full-test
run remain retained and unaccepted. No failed attempt is replaced by a retry in
its original directory; final runs all use candidate-4. Beads remains the work
queue and broader menu/bookmark/native-platform parents stay open.

- Reference is retained default Obsidian 1.15.1 static JS. No fresh latest-upstream runtime, physical-platform, private API or pixel-equivalence acceptance is claimed.
- Graph bookmarks are independent options snapshots, excluding transient camera; there is no invented options-based existing-item lookup or filled Graph header. Local graph retains its existing file target contract.
- Web targets are committed HTTP/S native pages with exact URL/title/navigation ownership. Actual native main/popup flows are writable; read-only native Web availability/guards are focused-test evidence, not genuine read-only native-host integration. WASM intentionally has no native Web provider.
- Current-view removal retains the existing explicit Slopsidian review; the reference removes its found item directly. Search capture and broader file/URL command guards have focused tests; this collection does not claim exhaustive Search-result, tab-group or private-target UI parity.
- All images are unmodified local synthetic captures. Before/current fixtures and viewport sizes differ. Some later native popup originals have physical DPR-scaled 2250x1750 pixels; they are not resized or presented as a change in application zoom.
- The inspected menus and dialogs fit and are readable. Dense background note headings and Graph/Web toolbars still wrap/scroll; complete toolbar, mobile, native gesture/input, drag/drop, target/path identity and upstream presentation remain in broader Beads parents.
- Browser runs use actual published WASM with genuine writable OPFS handles or cached read-only blobs. The chooser boundary returns only the owned OPFS handle; no system picker, physical clipboard, external browser or fresh remote GitHub integration is used.
- Hidden/offscreen/unfocused window event records show zero show/focus. Lifecycle audit checks only the exact 15 recorded final build/test/driver/host PIDs, without global foreground inventory or process termination.

## Actual saved synthetic configuration

- [native: bookmark-view-graph-main-saved](native-bookmark-view-graph-main-saved.json) — actual 1277-byte native/OPFS readback.
- [native: bookmark-view-graph-popup-saved](native-bookmark-view-graph-popup-saved.json) — actual 2122-byte native/OPFS readback.
- [native: bookmark-view-web-main-edited](native-bookmark-view-web-main-edited.json) — actual 2288-byte native/OPFS readback.
- [native: bookmark-view-web-popup-saved](native-bookmark-view-web-popup-saved.json) — actual 2287-byte native/OPFS readback.
- [opfs: bookmark-view-graph-main-saved](opfs-bookmark-view-graph-main-saved.json) — actual 1219-byte native/OPFS readback.
- [opfs: bookmark-view-graph-popup-saved](opfs-bookmark-view-graph-popup-saved.json) — actual 2031-byte native/OPFS readback.

## before: graph-menu-before

Labelled previous actual Graph menu: Copy screenshot and shared tab actions are present; the contextual Bookmark contribution is absent. Rehashed from the preceding immutable accepted capsule. Synthetic local capture.

![graph-menu-before](before-graph-menu-before.png)

## before: web-menu-before

Labelled previous actual native Web menu: six page actions and shared tab actions are present; contextual URL Bookmark is absent. Rehashed from the preceding immutable accepted capsule. Synthetic local capture.

![web-menu-before](before-web-menu-before.png)

## native: graph-main-dark

Actual inactive native Graph menu offers its captured Bookmark action with a painted icon while the dedicated typed peer remains active. Synthetic local capture.

![graph-main-dark](native-graph-main-dark.png)

## native: graph-main-dialog

Actual native Graph Add bookmark is title-focused and fixes its options target; saved JSON is retained. Synthetic local capture.

![graph-main-dialog](native-graph-main-dialog.png)

## native: graph-popup-dialog

Actual inactive popup Graph Add bookmark lives in its source popup; the independent main draft stays exact. Synthetic local capture.

![graph-popup-dialog](native-graph-popup-dialog.png)

## native: graph-popup-light-narrow

Actual popup Graph Bookmark remains readable and contained in transient light mode at 420px. This is viewport emulation, not physical mobile acceptance. Synthetic local capture.

![graph-popup-light-narrow](native-graph-popup-light-narrow.png)

## native: hidden-graph-tab

Actual hidden Graph tab retains ordinary tab actions and omits the pane-specific Bookmark contribution. Synthetic local capture.

![hidden-graph-tab](native-hidden-graph-tab.png)

## native: web-main-menu

Actual native Web page menu offers Bookmark for its committed local synthetic URL, alongside the retained page/tab actions. Synthetic local capture.

![web-main-menu](native-web-main-menu.png)

## native: web-main-add-dialog

Actual native Web Add bookmark fixes the committed URL and offers its captured title; this save is read back from real native storage. Synthetic local capture.

![web-main-add-dialog](native-web-main-add-dialog.png)

## native: web-main-header-edit

Actual saved-URL header opens Edit bookmark without activating the independent peer; saving updates the one URL item. Synthetic local capture.

![web-main-header-edit](native-web-main-header-edit.png)

## native: web-main-remove-command

Actual current-view removal command opens its existing explicit review for the saved URL. Acknowledged removal hides the header. Synthetic local capture.

![web-main-remove-command](native-web-main-remove-command.png)

## native: web-popup-menu

Actual inactive popup Web menu offers Bookmark for its own committed local synthetic page. Synthetic local capture.

![web-popup-menu](native-web-popup-menu.png)

## native: web-popup-dialog

Actual popup Web Add bookmark fixes its own URL and opens in that popup; main has no dialog. Synthetic local capture.

![web-popup-dialog](native-web-popup-dialog.png)

## native: web-popup-header-edit

Actual filled saved-URL header opens Edit in its source popup. Cancel keeps the saved data unchanged. Synthetic local capture.

![web-popup-header-edit](native-web-popup-header-edit.png)

## opfs: graph-main-dark

Actual published-WASM Graph menu in genuine writable OPFS offers Bookmark for its own options without changing the typed peer. Synthetic local capture.

![graph-main-dark](opfs-graph-main-dark.png)

## opfs: graph-main-dialog

Actual OPFS Graph Add bookmark uses the fixed captured options and trusted title controls; real saved JSON is retained. Synthetic local capture.

![graph-main-dialog](opfs-graph-main-dialog.png)

## opfs: graph-popup-dialog

Actual OPFS popup Graph Add bookmark opens/saves in the popup while exact original storage, drafts and owners remain guarded. Synthetic local capture.

![graph-popup-dialog](opfs-graph-popup-dialog.png)

## opfs: graph-popup-light-narrow

Actual writable-OPFS popup Graph menu stays readable and contained at 420px in transient light mode. Synthetic local capture.

![graph-popup-light-narrow](opfs-graph-popup-light-narrow.png)

## readonly: graph-main-dark

Actual genuine cached-read-only Graph menu displays a disabled native Bookmark button; trusted input creates no dialog or write. Synthetic local capture.

![graph-main-dark](readonly-graph-main-dark.png)

## readonly: graph-popup-dark

Actual cached-read-only popup Graph keeps Bookmark disabled without changing the independent main owner or cached data. Synthetic local capture.

![graph-popup-dark](readonly-graph-popup-dark.png)

## readonly: graph-popup-light-narrow

Actual cached-read-only popup Graph keeps its disabled Bookmark row visible and contained in light mode at 420px. Synthetic local capture.

![graph-popup-light-narrow](readonly-graph-popup-light-narrow.png)
