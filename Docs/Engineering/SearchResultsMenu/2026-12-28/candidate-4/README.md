# Search results menu and copy review, 2026-12-28

Beads child Slopsidian-v16.14.16 delivers the results More menu in both the
default Search sidebar and registered workspace/popup Search views. It offers
Copy search results, contextual Bookmark and the public search:results-menu hook.
Copy opens an editable, initially selected preview in its own source document.
All 24 path/link/list combinations match the retained default 1.15.1 contract;
the 207-file synthetic query copies every matching file even though the workspace
renders only 200. User edits are the exact text sent to final clipboard delivery.

Formatting choices persist only after explicit changes in real versioned writable
global-search settings, preserving unknown fields. Cached-read-only choices stay
temporary and copy only actual indexed/cached results, with an accurate partial
index notice. Ordinary local vaults do not show that notice. Clipboard refusal
is inline and retryable; absent access leaves the text selectable. A held final
write cannot acknowledge success after its actual popup query changes, and
restoring the query does not revive that retired review. The final clipboard
write alone is a declared recorder boundary; no physical OS clipboard claim is
made. Its exact main/popup text, denial and held records are linked below.

Contextual Bookmark retains the captured query in a fixed-target, title-focused
dialog in its actual sidebar/popup document. Actual native and OPFS saves are
read back from storage. Genuine cached-read-only Bookmark buttons are disabled;
trusted input opens no writer and changes no bookmark data. Source, query/case/
sort/corpus/file, provider/configuration, vault/root/adapter, pane/document/window
and tree/pin/group guards refuse stale opening, queued saving and final copying.
Passive owner inspection does not activate a peer. Physical pointer presses in
a workspace pane retain the existing selection behavior; keyboard-opened menus
exercise the inactive peer. Menu DOM is attached to the source document body,
avoiding a nested trigger button and selection bubbling back into that trigger.

Real reviewed removals restore all original bookmark items and unknown fields.
Only acknowledged synthetic settings/bookmark bytes are then restored before the
real providers reload. The dedicated synthetic typed peer retains its editor,
session, saved document, CodeMirror document/selection, Undo/Redo, history and
owner objects. Original note bytes, original pane objects, complete layout,
Recents, theme and preference-key presence restore exactly; owned popup release
is acknowledged and its realm remains error-free. Original panes are not rebuilt
to manufacture a passing result.
An independent read-only check after native shutdown verifies 211 actual fixture
files against their source-bound initial bytes, including all 207 matched notes,
the dedicated peer, restored search/bookmark settings and the BOM/CRLF target.

Final source: 78fe0d4b23fe78d8ebea4d2eb32699d5c8e692eb6665a8120d0e770f8107a610; 1187 verification inputs. Five build/check steps,
5748 default tests across 294 modules, 49 separate GitHub tests and 71 focused
tests pass on that same frozen source. Three actual application collections pass
80 UI checks: 63 native, nine writable OPFS and eight cached-read-only, including
26 Search checks plus 54 retained native navigation/menu checks. All six windows
remain hidden/offscreen/unfocused with zero show/focus events. All 15 exact
recorded accepted build/test/driver/host process lifecycles are resolved.

Twenty unmodified originals were individually opened: two real pre-product
captures and eighteen final principal states. The separately bound baseline
changed only the harness before its genuine before run; it is not final-source
integration evidence. Before/current viewports and fixtures differ. Images and
captions below distinguish native, writable OPFS and genuinely cached-read-only
storage. The 420×500 light captures are narrow desktop viewports.

The first menu-parent attempt and popup fixture sequencing failure remain
retained and unaccepted. Visual review also caught the false local partial-index
label; its correction invalidated the earlier full-test source stamp. That
entire raw attempt remains retained. Accepted build/tests/native/OPFS/read-only
runs all select candidate-4. Existing receipt
0521b63d3d45f05456e67b504005d9cc6e298e89d480ae4e1c2e29cbbbefb6f5
is unchanged. The new independently verified capsule is
Code/.runtime/evidence/search-results-menu-validated-2026-12-28/receipt.json.

Reproduce from Code with native and published-WASM builds matching current source.
Use disposable fresh output directories and the established local smoke hosts:

```powershell
$searchPreviousOutput = $env:SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR
$searchPreviousForeground = $env:SLOPSIDIAN_SMOKE_FOREGROUND
try {
  $env:SLOPSIDIAN_SMOKE_FOREGROUND = '0'
  $env:SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR = (New-Item -ItemType Directory .runtime/search-native-review).FullName
  node tools/smoke.mjs --search-results-menu
  $env:SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR = (New-Item -ItemType Directory .runtime/search-opfs-review).FullName
  node tools/document-actions-web-smoke.mjs --search-results-menu --output=.runtime/search-opfs-review
  $env:SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR = (New-Item -ItemType Directory .runtime/search-readonly-review).FullName
  node tools/settings-web-smoke.mjs --search-results-menu --output=.runtime/search-readonly-review
} finally {
  $env:SLOPSIDIAN_VIEW_IMAGE_OUTPUT_DIR = $searchPreviousOutput
  $env:SLOPSIDIAN_SMOKE_FOREGROUND = $searchPreviousForeground
}
```

See [source-bound validation and observations](validation.json) and
[original identities and individual review notes](manifest.json).
Beads remains the work queue. Broader menu, Search, Bookmarks, tab-group/stacking,
private/remote/platform and fresh latest-upstream comparisons remain open.

- Reference is retained default Obsidian 1.15.1 static JS. Fresh latest-upstream runtime, physical-platform, private API and pixel equivalence remain open.
- Copy includes the actual completed captured result list in offered order, not a reconstruction of the entire vault. Genuine cached-read-only searches cover only actually opened/cached notes and retain their partial-index notice. Ordinary local/OPFS vaults do not get a false partial-index label.
- All 24 native formatting combinations follow the retained short-name/full-path/link/list syntax literally, including duplicate short names and unescaped native link text. Broader rich-link grammar, private indexing/ranking/query explanation/remote scale and bookmark target/drag/drop parity remain in their Beads parents.
- Clipboard delivery is replaced only at the declared final writeText boundary. Real trusted input edits the actual textarea, and actual application code supplies its exact text. Denial, unavailable and held-acknowledgement records do not prove physical OS clipboard delivery or permissions.
- Copy-review preference changes use real versioned writable global-search configuration with unknown-field preservation. Read-only formatting changes are transient. Source retirement refuses new work or success acknowledgement; an already acknowledged configuration/clipboard operation cannot be retroactively undone.
- All images are unmodified local synthetic captures. The two genuine pre-product OPFS originals use a separately bound harness-only baseline; before/current fixtures and viewport sizes differ. Large main-browser PNGs retain their physical DPR-scaled 3500×2280 pixels. No resizing or application-zoom equivalence is inferred.
- Reviewed menu/dialog labels, errors and principal controls are readable and contained. Long copy lines scroll within the textarea and narrow controls wrap. Dense background split headings still wrap/ellipsize; 420×500 captures are narrow desktop viewports, not physical mobile acceptance.
- Native and published-WASM hosts stay hidden/offscreen/unfocused with zero show/focus events. The process audit checks only 15 exact recorded accepted build/test/driver/host PIDs; it does not inspect unrelated windows/processes or change focus, system clipboard, OS pickers, security policy or external browsers.

## Actual storage and declared boundary records

- [native: search-results-settings-saved](native-search-results-settings-saved.json) — actual-stored-configuration, 162 bytes.
- [native: search-results-format-transcripts](native-search-results-format-transcripts.json) — actual-ui-format-transcripts, 148764 bytes.
- [native: search-results-sidebar-bookmark-dialog-saved](native-search-results-sidebar-bookmark-dialog-saved.json) — actual-stored-configuration, 621 bytes.
- [native: search-results-popup-bookmark-dialog-saved](native-search-results-popup-bookmark-dialog-saved.json) — actual-stored-configuration, 807 bytes.
- [native: search-results-clipboard-recording](native-search-results-clipboard-recording.json) — declared-final-clipboard-recording, 11184 bytes.
- [opfs: search-results-settings-saved](opfs-search-results-settings-saved.json) — actual-stored-configuration, 147 bytes.
- [opfs: search-results-format-transcripts](opfs-search-results-format-transcripts.json) — actual-ui-format-transcripts, 148764 bytes.
- [opfs: search-results-sidebar-bookmark-dialog-saved](opfs-search-results-sidebar-bookmark-dialog-saved.json) — actual-stored-configuration, 578 bytes.
- [opfs: search-results-popup-bookmark-dialog-saved](opfs-search-results-popup-bookmark-dialog-saved.json) — actual-stored-configuration, 746 bytes.
- [opfs: search-results-clipboard-recording](opfs-search-results-clipboard-recording.json) — declared-final-clipboard-recording, 11182 bytes.
- [readonly: search-results-format-transcripts](readonly-search-results-format-transcripts.json) — actual-ui-format-transcripts, 6089 bytes.
- [readonly: search-results-clipboard-recording](readonly-search-results-clipboard-recording.json) — declared-final-clipboard-recording, 956 bytes.

## before: search-results-before-main

Actual pre-product writable-OPFS default sidebar and workspace Search: 207 real matches, 200 workspace rows, and no results More control. Separate pre-change source/fixture; this is not a screenshot of the current candidate. Synthetic local capture.

![search-results-before-main](before-search-results-before-main.png)

## before: search-results-before-popup

Actual pre-product owned popup Search has completed its 207-file query and has no results More control. Separate pre-change source and viewport. Synthetic local capture.

![search-results-before-popup](before-search-results-before-popup.png)

## native: search-results-sidebar-menu-dark

Actual default Search sidebar More menu shows painted Copy search results and Bookmark controls over the dedicated unsaved peer fixture. Synthetic local capture.

![search-results-sidebar-menu-dark](native-search-results-sidebar-menu-dark.png)

## native: search-results-workspace-menu-keyboard

Actual workspace Search results menu opened with ArrowDown; the two actions retain their offered Search owner. Synthetic local capture.

![search-results-workspace-menu-keyboard](native-search-results-workspace-menu-keyboard.png)

## native: search-results-workspace-copy-formatted

Actual selected editable full-path Markdown numbered output after all 24 keyboard/pointer choices. There are 207 matched files although the workspace renders only 200; the textarea scrolls for the complete text. Synthetic local capture.

![search-results-workspace-copy-formatted](native-search-results-workspace-copy-formatted.png)

## native: search-results-copy-denied

Actual review retains the trusted edited text and shows an inline synthetic final-clipboard denial. The declared recorder replaces only final delivery; no physical OS clipboard claim. Synthetic local capture.

![search-results-copy-denied](native-search-results-copy-denied.png)

## native: search-results-copy-edited-success

Retry copies the exact trusted edited preview text through the declared recorder and shows success only after acknowledgement. Synthetic local capture.

![search-results-copy-edited-success](native-search-results-copy-edited-success.png)

## native: search-results-popup-menu-dark

Actual pointer-opened Search results menu in the owned native popup, with painted Copy and Bookmark icons. Synthetic local capture.

![search-results-popup-menu-dark](native-search-results-popup-menu-dark.png)

## native: search-results-popup-copy-dark

Actual popup-owned copy review with its own trusted edited text and acknowledged source-document recorder; main has no review. Synthetic local capture.

![search-results-popup-copy-dark](native-search-results-popup-copy-dark.png)

## native: search-results-sidebar-bookmark-dialog

Actual default-sidebar Bookmark opens a title-focused fixed Search-query dialog; edited synthetic title is shown before its real native configuration save. Synthetic local capture.

![search-results-sidebar-bookmark-dialog](native-search-results-sidebar-bookmark-dialog.png)

## native: search-results-popup-bookmark-dialog

Actual popup Bookmark opens only in that source document and retains the exact offered query, with its edited synthetic title. Synthetic local capture.

![search-results-popup-bookmark-dialog](native-search-results-popup-bookmark-dialog.png)

## native: search-results-popup-copy-light-narrow

Actual default-light popup review at 420×500. Formatting controls wrap, long paths scroll in the textarea, and Copy/Done remain reachable. This is a narrow desktop viewport, not a physical mobile run. Synthetic local capture.

![search-results-popup-copy-light-narrow](native-search-results-popup-copy-light-narrow.png)

## opfs: search-results-sidebar-copy-dark

Genuine writable-OPFS default-sidebar review opens with selected editable short-name output for all 207 matched files; inspection makes no initial preference or clipboard write. Synthetic local capture.

![search-results-sidebar-copy-dark](opfs-search-results-sidebar-copy-dark.png)

## opfs: search-results-popup-copy-retired

Changing the actual popup query while the declared final copy acknowledgement is held retires the review. The previous text stays visible, Copy stays disabled and the late acknowledgement produces no new-owner success. Synthetic local capture.

![search-results-popup-copy-retired](opfs-search-results-popup-copy-retired.png)

## opfs: search-results-popup-menu-light-narrow

Genuine writable-OPFS popup results menu in the default light theme at 420×500; both painted actions fit. Synthetic local capture.

![search-results-popup-menu-light-narrow](opfs-search-results-popup-menu-light-narrow.png)

## readonly: search-results-sidebar-menu-dark

Genuine cached-read-only default-sidebar results menu: Copy is available and the actual native Bookmark button is disabled. Trusted disabled input opens no writer. Synthetic local capture.

![search-results-sidebar-menu-dark](readonly-search-results-sidebar-menu-dark.png)

## readonly: search-results-workspace-copy-formatted

Genuine cached-read-only review after all 24 choices: the two actually opened/cached matching notes are copied in order. The partial-index and temporary-formatting notices describe the real storage limitations. Synthetic local capture.

![search-results-workspace-copy-formatted](readonly-search-results-workspace-copy-formatted.png)

## readonly: search-results-copy-unavailable

Genuine cached-read-only review with the declared final clipboard port absent: Copy is disabled, an inline explanation is shown, and the actual reviewed text remains selectable. Synthetic local capture.

![search-results-copy-unavailable](readonly-search-results-copy-unavailable.png)

## readonly: search-results-popup-bookmark-disabled

Actual cached-read-only popup menu with disabled Bookmark. No bookmark dialog is open, no data is saved, and the independent main editor remains exact. Synthetic local capture.

![search-results-popup-bookmark-disabled](readonly-search-results-popup-bookmark-disabled.png)

## readonly: search-results-popup-copy-light-narrow

Genuine cached-read-only owned popup review in the default light theme at 420×500. The two cached matches and partial-index notice remain readable; Copy/Done fit without horizontal document overflow. Synthetic local capture.

![search-results-popup-copy-light-narrow](readonly-search-results-popup-copy-light-narrow.png)
