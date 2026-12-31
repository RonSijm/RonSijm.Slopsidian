# Files tree keyboard navigation and type-ahead, 2026-12-28

Beads **Slopsidian-6rz.4.7**. Actual synthetic local Slopsidian, source **7ab1657fc6db4f9860a31090f961de0257f6f989bf825e62c1b40c284a3c0d1a** (1242 inputs), candidate **candidate-10**. Captures establish neither deployment nor live integration, real screen-reader/physical-input acceptance or fresh latest-upstream equivalence. The baseline preserves every previously accepted product source, changing only three smoke entry points and the new baseline scenario.

## Behavior

The original default sidebar now supports ordinary **ArrowUp/Down, Home/End, Left/Right** tree browsing with one roving entry point. Right expands a closed folder before entering its first actual visible child. Left collapses an expanded folder or goes to its visible parent. Empty folders have no expansion state/chevron: Right stays put and Left goes directly to the visible parent. Main and popup Files retain their existing arrow/focus behavior and share the visible-tree decision logic.

Type a displayed name to move focus without opening it. Rapid characters refine a prefix, repeated characters cycle in the current visible order with wrapping, and a one-second inactivity gap begins a fresh query. Name folding handles Unicode and diacritics without changing the displayed label, path or file identity. Each tree/document keeps independent bounded transient intent. Navigation, blur, composition, source/state/order/filter/identity changes retire old intent. Commands, Alt/AltGraph, composing/229, Dead keys and editable controls keep their own producers. No query is saved into view preferences or note history.

In **Select files**, plain navigation/type-ahead preserves the mixed group; Shift extends the existing visible range and Space/Enter retain established toggle/select behavior and the 64-entry cap. Context Menu/Shift+F10 targets the focused row, retaining existing selection normalization and source-owned action guards. Unsupported browser attachments remain keyboard-focusable for context actions while Enter honestly refuses unavailable preview. Supported note/default-native activation keeps its existing producer. Native OS-open actions are displayed but never invoked by these smoke checks. Sidebar keyboard ownership pauses for mixed selection and resumes without extra listeners; focus restoration binds the actual model identity, follows a live renamed file and refuses to transfer an old lease to a recreated file.

## Validation and limits

All five typecheck/UI/native/WASM/web verification steps pass at this source. **6174** complete default tests across **304** modules, **49** separate GitHub-vault tests and **675** overlapping focused tests pass without skips/cancellations/TODOs. **78** hidden UI checks include **24** keyboard workflows across native, genuine writable OPFS and cached read-only browser storage. All **6** windows record zero show/focus. Recorded product keys/pointers are trusted protocol dispatch; explicit fixture focus/parent setup is separately labelled. These are renderer input checks, not physical OS keyboard or IME runs.

Ten retained view owners, four dirty editors and one iframe retain identity/content/CodeMirror document/selection/Undo/pin/group/history behavior. Recents must follow its unchanged captured policy with no extra opens/creates/remaps. No Vault create/modify/delete/rename is observed during the product workflows, and no copies are created. All **11** known native fixture files match their exact original saved bytes after acknowledged normal shutdown. OPFS preserves original inventory, protected configuration/layout and owners, then releases only its owned temporary directory/stored handle. All selected final runs complete exact owned cleanup. Twenty-four before/current images were individually inspected for principal readability/clipping.

The exact pre-fix selected empty-folder regression was source-archived and failed as expected; three further controller regressions reproduced inconsistent empty-folder Left/closed-Right behavior before it was aligned with main Files. the actual unchanged-product native baseline independently demonstrated the same bug plus missing ordinary sidebar/type-ahead behavior. The first controller tests caught a real multi-character focus-ordering error, now fixed. Three older fixture errors needed a missing standard DOM removeAttribute method. The first expanded native run passed normal keyboard workflows but stopped at an SVG-use verifier assumption: the actual app paints inline SVG paths. Its normal-shutdown/guarded-cleanup report remains unaccepted evidence, without claiming a native crash. The first OPFS validator also compared its scoped browser-writable-opfs host label with a shorter literal; the real unavailable-preview state was correct. That normal-shutdown/guarded-cleanup attempt remains unaccepted evidence.  Cached read-only setup explicitly settles its real metadata refresh before keyboard event recording; lazy cache-hydration notifications are not storage writes. All product-scope Vault events remain strictly empty and all original cached blobs/network counters are independently checked. One long candidate-7 diagnostic run spans that fixture-only source correction and is excluded from final same-source acceptance. The candidate-8 diagnostic source epoch likewise spans the final reproduced empty-folder semantics correction and is not final acceptance. The candidate-9 diagnostic epoch spans the recorder capture-phase correction; handled sidebar keys stop bubbling, so final capture-phase telemetry is required for all three tree scopes. Every formal attempt retains complete source bytes; ad-hoc typecheck output is development feedback rather than acceptance evidence.

The read-only cached fixture has its actual nonempty folders and exercises their visible tree; empty descendants are exercised on both writable hosts. Window-focus reset and DOM/model lifecycle regressions use declared unit boundaries alongside actual renderer workflows. Real screen-reader output, physical keyboard layouts/IME/touch, other operating systems, exhaustive focus/ARIA/zoom/application accessibility, OS clipboard/picker/drag, private APIs and latest-upstream visual equivalence remain open. Broader **Slopsidian-6rz.4**, **Slopsidian-v16.14** and **Slopsidian-b98.5** remain unfinished; related recovery, external rename lineage and the earlier native reliability issue remain separate. No stage, commit, push or remote tracker sync was performed.

## Reproduction

Use the existing Node/.NET setup and standard builds. Keep smoke windows hidden:

```powershell
$env:SLOPSIDIAN_SMOKE_FOREGROUND='0'
node tools/smoke.mjs --files-keyboard
node tools/document-actions-web-smoke.mjs --files-keyboard --output=.runtime/review-files-keyboard-opfs
node tools/settings-web-smoke.mjs --files-keyboard --output=.runtime/review-files-keyboard-readonly
```

For a manual disposable-vault check, create a folder with note/binary children and a nested empty folder, several names sharing their initial letter and a diacritic name. Tab into Files. Browse with arrows/Home/End, expand/collapse, and press Right on the empty folder. Type a prefix, repeat a letter and wait over a second before another name. Repeat in the original sidebar, selected mode and a popup. Check Shift+Arrow selection, Space, Context Menu/Shift+F10, reverse sorting and a real filter field. Confirm unsupported browser attachments retain context access but refuse preview. Cancel any Copy to review without confirming. The automated harness supplies exact fixtures and retained-owner probes; never run fixture teardown against a real vault.

## Captures

### before-main.png

Unchanged-product main Files: an actual name key leaves focus on Move tree. Existing arrow navigation and its focusin-based roving behavior already work and are not claimed missing.

![Unchanged-product main Files: an actual name key leaves focus on Move tree. Existing arrow navigation and its focusin-based roving behavior already work and are not claimed missing.](before-main.png)

### before-sidebar.png

Unchanged-product original sidebar: actual ordinary ArrowDown leaves focus on Move tree.

![Unchanged-product original sidebar: actual ordinary ArrowDown leaves focus on Move tree.](before-sidebar.png)

### before-empty-folder.png

Unchanged-product selected sidebar: actual Right on expanded empty Nested incorrectly focuses sibling Child. The exact source regression separately reproduces this failure.

![Unchanged-product selected sidebar: actual Right on expanded empty Nested incorrectly focuses sibling Child. The exact source regression separately reproduces this failure.](before-empty-folder.png)

### before-popup.png

Unchanged-product popup Files: an actual name key leaves focus on Move tree.

![Unchanged-product popup Files: an actual name key leaves focus on Move tree.](before-popup.png)

### native-main-empty.png

Actual dark main Files: Right remains on the empty Nested descendant, with its focus outline distinct from the active note/selection.

![Actual dark main Files: Right remains on the empty Nested descendant, with its focus outline distinct from the active note/selection.](native-main-empty.png)

### native-main-typeahead.png

Actual accented-name key and refined prefix focus Empty without opening a file or changing the exact Files state. Runtime also checks repeated-letter cycling and a real inactivity timeout.

![Actual accented-name key and refined prefix focus Empty without opening a file or changing the exact Files state. Runtime also checks repeated-letter cycling and a real inactivity timeout.](native-main-typeahead.png)

### native-sidebar-empty.png

Actual original sidebar ordinary keyboard browsing: Right stays on empty Nested and does not jump to Child.

![Actual original sidebar ordinary keyboard browsing: Right stays on empty Nested and does not jump to Child.](native-sidebar-empty.png)

### native-sidebar-typeahead.png

Actual original sidebar accented type-ahead focuses the displayed Empty row. The same saved dirty editors remain live beside the tree.

![Actual original sidebar accented type-ahead focuses the displayed Empty row. The same saved dirty editors remain live beside the tree.](native-sidebar-typeahead.png)

### native-sidebar-context.png

Actual Context Menu key on the focused unsupported attachment opens that exact file’s ordinary menu. This native capture exposes existing default-app actions without invoking an external application.

![Actual Context Menu key on the focused unsupported attachment opens that exact file’s ordinary menu. This native capture exposes existing default-app actions without invoking an external application.](native-sidebar-context.png)

### native-main-selection.png

Actual main Shift+Arrow range and keyboard menu. Two selected folder/descendant rows normalize to one action root; focus-only typing and navigation retain the original mixed group.

![Actual main Shift+Arrow range and keyboard menu. Two selected folder/descendant rows normalize to one action root; focus-only typing and navigation retain the original mixed group.](native-main-selection.png)

### native-sidebar-selection.png

Actual original-sidebar range selection and keyboard menu use the same normalized source roots and icons. Exiting selection restores one ordinary keyboard owner.

![Actual original-sidebar range selection and keyboard menu use the same normalized source roots and icons. Exiting selection restores one ordinary keyboard owner.](native-sidebar-selection.png)

### native-reverse-sort.png

Actual reverse-sort control and subsequent name navigation use the newly rendered visible order. The ordinary Move tree tooltip is retained.

![Actual reverse-sort control and subsequent name navigation use the newly rendered visible order. The ordinary Move tree tooltip is retained.](native-reverse-sort.png)

### native-filtered.png

Actual filter input retains its own producer; tree name navigation cannot jump to hidden Welcome. Clearing the filter restores normal name navigation.

![Actual filter input retains its own producer; tree name navigation cannot jump to hidden Welcome. Clearing the filter restores normal name navigation.](native-filtered.png)

### native-popup-light.png

Actual popup-owned keyboard selected-actions menu in the light theme, independent of the main document’s transient query and focus.

![Actual popup-owned keyboard selected-actions menu in the light theme, independent of the main document’s transient query and focus.](native-popup-light.png)

### native-popup-narrow.png

Actual 420×900 light popup: the keyboard menu fits within the viewport and principal actions remain readable. This is a desktop sizing check, not mobile or screen-reader acceptance.

![Actual 420×900 light popup: the keyboard menu fits within the viewport and principal actions remain readable. This is a desktop sizing check, not mobile or screen-reader acceptance.](native-popup-narrow.png)

### native-popup-copy-review.png

The actual focused popup menu invokes the existing source-owned Copy to chooser. It is cancelled without any Vault file mutation; no copy feature reimplementation is claimed.

![The actual focused popup menu invokes the existing source-owned Copy to chooser. It is cancelled without any Vault file mutation; no copy feature reimplementation is claimed.](native-popup-copy-review.png)

### opfs-sidebar-context.png

Actual writable OPFS browser: unsupported attachment stays keyboard-focusable for its contextual actions while preview remains unavailable.

![Actual writable OPFS browser: unsupported attachment stays keyboard-focusable for its contextual actions while preview remains unavailable.](opfs-sidebar-context.png)

### opfs-unavailable-preview.png

Actual writable OPFS browser Enter on the unsupported attachment shows the ordinary compatible-view-plugin notice. No file opens and no storage mutation is observed.

![Actual writable OPFS browser Enter on the unsupported attachment shows the ordinary compatible-view-plugin notice. No file opens and no storage mutation is observed.](opfs-unavailable-preview.png)

### opfs-filtered.png

Actual writable OPFS filter and tree navigation retain separate input producers and current visible-order focus.

![Actual writable OPFS filter and tree navigation retain separate input producers and current visible-order focus.](opfs-filtered.png)

### opfs-popup-copy-review.png

Actual writable OPFS popup context invokes its existing Copy to review, then cancels with exact originals and owner cleanup.

![Actual writable OPFS popup context invokes its existing Copy to review, then cancels with exact originals and owner cleanup.](opfs-popup-copy-review.png)

### readonly-main-selection.png

Actual cached read-only main keyboard selection keeps the Copy to glyph and disables its writer. This synthetic cached fixture does not establish a live GitHub integration.

![Actual cached read-only main keyboard selection keeps the Copy to glyph and disables its writer. This synthetic cached fixture does not establish a live GitHub integration.](readonly-main-selection.png)

### readonly-sidebar-selection.png

Actual cached read-only original sidebar retains keyboard range/type-ahead/context access and disabled mutation actions. This synthetic cached fixture does not establish a live GitHub integration.

![Actual cached read-only original sidebar retains keyboard range/type-ahead/context access and disabled mutation actions. This synthetic cached fixture does not establish a live GitHub integration.](readonly-sidebar-selection.png)

### readonly-unavailable-preview.png

Actual cached read-only unsupported attachment remains focusable; Enter reports unavailable preview without opening or writing. This synthetic cached fixture does not establish a live GitHub integration.

![Actual cached read-only unsupported attachment remains focusable; Enter reports unavailable preview without opening or writing. This synthetic cached fixture does not establish a live GitHub integration.](readonly-unavailable-preview.png)

### readonly-popup-narrow.png

Actual 420px cached read-only popup keyboard menu stays within the viewport and preserves disabled mutation actions. This synthetic cached fixture does not establish a live GitHub integration.

![Actual 420px cached read-only popup keyboard menu stays within the viewport and preserves disabled mutation actions. This synthetic cached fixture does not establish a live GitHub integration.](readonly-popup-narrow.png)
