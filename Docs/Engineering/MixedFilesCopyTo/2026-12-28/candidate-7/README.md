# Reviewed mixed Files destination copies, 2026-12-28

Beads **Slopsidian-6rz.4.6**. Actual synthetic local Slopsidian, source **9d1f1a4b5750dd38d7d4586341cf1452699836ec1cc1e00a684cdcce79e3e792** (1236 inputs), candidate **candidate-7**. These captures do not establish deployment, live third-party integration or fresh latest-Obsidian equivalence. The baseline preserves the previously accepted product with only the three smoke entry points/new baseline scenario changed. Its two-root menu and the current three-root review deliberately exercise different group sizes.

## Behavior

Choose **Files → Select files → Selected file actions → Copy items to…** in a main pane, popup or the original default sidebar. Up to 64 current selected entries can include folders, descendants, Markdown and unsupported binary attachments. Selected folder descendants normalize once. Search existing folders, choose **/** for root, or explicitly review a new nested destination. Every exact name is reserved before separate confirmation; occupied names receive the next available number, with file extensions preserved. No existing file is overwritten and no folders are merged. Editing the destination invalidates its review.

Ctrl dragging on Windows/Linux, or Option under the macOS modifier policy, chooses Copy at the accepted drop. Releasing it before dropping chooses the existing Move review. Hover can expand a destination while preserving the actual source DOM node. Empty tree background targets root. The sealed transfer contains one opaque app-local token; stale replay cannot create another review. The popup test dispatches trusted events between owned renderers; physical cross-window OS transport remains separate. Only Windows is exercised here; Linux/macOS modifier policy has unit coverage.

Copies use saved bytes, preserving BOM/CRLF, unsupported binary contents and nested empty directories. Originals and unsaved drafts stay in place. The ordinary FileManager/Vault/native or OPFS writer carries the reviewed saved version, complete file manifest and full directory list through storage. Whole remaining-group preflight and current source/receiver ownership are checked. Restoring a changed source state or receiver pin/group does not revive its operation. Storage acknowledgement is adopted before consumers. Partial success keeps completed receipts and fixed names; only unfinished copies retry. An ambiguous unacknowledged result retires replay, names both locations and never automatically deletes unknown data. Explicitly created destination folders remain visible if later work fails.

## Validation and limits

All five typecheck/UI/native/WASM/web verification steps pass at this source. **6085** complete default tests across **302** modules, **49** separate GitHub-vault tests and **586** focused tests pass without skips/cancellations/TODOs. **72** hidden UI checks include **18** destination-copy checks across native, genuine writable OPFS and cached read-only browser storage. All **6** windows record zero show/focus. Actual pointer/keyboard/drag product inputs are trusted; disconnected replay, external storage edits and final-binary refusal are labelled synthetic boundaries over real storage.

Ten retained view owners, four dirty editors and one iframe retain identity/content/CodeMirror document/selection/Undo/pin/group/history behavior. Recents must exactly follow only acknowledged creates/remaps through its captured unchanged category-capacity policy. Six new positive/negative verifier tests cover ordinary binary/image eviction, missing entries, unknown additions/reordering and replaced owners/producers; the complete Recents fixture module has 71 tests. The product Recents policy is unchanged.

For each writable host an independent checker matches **19 literal expected copy roots, 26 exact saved files and 21 copied directories**, including empty descendants, against known original fixture bytes and SHA-256 versions. Native post-shutdown checks match all **11** original seed files exactly and verify that all 19 owned copy roots plus the created parent were removed by guarded teardown. OPFS preserves original inventory, protected configuration/layout and owners, then releases only its owned temporary directory/stored handle. All selected final runs acknowledge normal shutdown. Twenty-six before/current images were individually inspected for principal readability/clipping.

Seven red regressions were reproduced before the fix: six native/browser reviewed-source version/manifest/directory guards and one restored receiving-owner intent guard. Their complete source and the exact older native DLL are retained. Earlier formal candidates and failed attempts remain labelled with complete source archives; unguarded ad-hoc development logs are not acceptance evidence. The first expanded hover driver missed a fresh dragOver after delayed geometry changed; matching the established drag driver fixed that test sequence. A later larger copy batch exposed the verifier's unbounded Recents assumption; the capacity-aware, owner-checked policy replay and its six regressions fix the verifier. These were test-harness corrections, not native crashes. Final runs pass both cases.

This delivery does not provide OS clipboard/import, physical cross-window transport, physical macOS/Linux/mobile acceptance, editor Undo for copies, atomic/crash-durable transactions, race-free inode identity or automatic dirty conflict merging. Wider Files sorting/menu/tree/private API work remains in **Slopsidian-6rz.4** and **Slopsidian-v16.14**, both in progress. Binary/folder recovery UI and direct browser restore remain in **Slopsidian-j8j.8**, blocked by the Files parent. Attachment import/clipboard and actual OS picker/clipboard acceptance remain separate (**Slopsidian-6rz.7**, **Slopsidian-b98.3**). External rename lineage and the earlier native reliability issue remain open. No stage, commit, push or remote tracker sync was performed.

## Reproduction

Use the repository's existing Node/.NET setup and standard builds. Keep windows hidden:

```powershell
$env:SLOPSIDIAN_SMOKE_FOREGROUND='0'
node tools/smoke.mjs --mixed-copyto
node tools/document-actions-web-smoke.mjs --mixed-copyto --output=.runtime/review-mixed-copyto-opfs
node tools/settings-web-smoke.mjs --mixed-copyto --output=.runtime/review-mixed-copyto-readonly
```

For manual checking, use a disposable vault with a folder containing a Markdown child, binary data and nested empty directories; another saved note; and a binary file. Open independent dirty notes. Select the folder plus its child, note and binary. Open Copy to, review an existing folder and cancel; then open a fresh review and confirm. Repeat for root, an explicitly new nested destination, the original sidebar and a popup. Ctrl-drag onto another folder and onto empty filtered tree background; release Ctrl before another drop and cancel the resulting Move dialog. The automated harness supplies exact fixtures, retained-owner probes and labelled faults. Do not inject faults or run fixture cleanup against a real vault.

## Captures

### before-main.png

Unchanged-product native main menu: a two-root folder/binary selection has Make copies, Rename, Move and Remove, without a destination Copy to action.

![Unchanged-product native main menu: a two-root folder/binary selection has Make copies, Rename, Move and Remove, without a destination Copy to action.](before-main.png)

### before-popup.png

Unchanged-product native popup menu: a two-root folder/binary selection has Make copies, Rename, Move and Remove, without a destination Copy to action.

![Unchanged-product native popup menu: a two-root folder/binary selection has Make copies, Rename, Move and Remove, without a destination Copy to action.](before-popup.png)

### before-sidebar.png

Unchanged-product native sidebar menu: a two-root folder/binary selection has Make copies, Rename, Move and Remove, without a destination Copy to action.

![Unchanged-product native sidebar menu: a two-root folder/binary selection has Make copies, Rename, Move and Remove, without a destination Copy to action.](before-sidebar.png)

### before-modifier-drag.png

Unchanged-product native baseline: Ctrl dragging still opens Move. The ordinary Move dialog is cancelled without storage changes.

![Unchanged-product native baseline: Ctrl dragging still opens Move. The ordinary Move dialog is cancelled without storage changes.](before-modifier-drag.png)

### native-menu.png

Actual dark main Files menu: four selected entries normalize to three folder/note/binary roots; Copy 3 items to… has its copy glyph.

![Actual dark main Files menu: four selected entries normalize to three folder/note/binary roots; Copy 3 items to… has its copy glyph.](native-menu.png)

### native-chooser.png

Actual source-owned fuzzy destination chooser: vault root, folder results, keyboard hints and separate Review/Copy controls. Confirmation starts disabled.

![Actual source-owned fuzzy destination chooser: vault root, folder results, keyboard hints and separate Review/Copy controls. Confirmation starts disabled.](native-chooser.png)

### native-review.png

The complete three-root review names every source and reserved destination. Originals and dirty drafts stay in place; confirmation is separate.

![The complete three-root review names every source and reserved destination. Originals and dirty drafts stay in place; confirmation is separate.](native-review.png)

### native-retired-receiver.png

After a real Ctrl-drop opens its review, changing and restoring the receiver pin retires the captured operation. Restoring previous values cannot revive Copy.

![After a real Ctrl-drop opens its review, changing and restoring the receiver pin retires the captured operation. Restoring previous values cannot revive Copy.](native-retired-receiver.png)

### native-storage-binary.png

A labelled binary change after FileManager preflight reaches the ordinary native writer. The earlier saved version refuses, no target is published, and plain recovery text names both locations.

![A labelled binary change after FileManager preflight reaches the ordinary native writer. The earlier saved version refuses, no target is published, and plain recovery text names both locations.](native-storage-binary.png)

### native-storage-empty-directory.png

A labelled new empty descendant after preflight reaches the ordinary native writer. The complete reviewed directory list refuses; no copied target is published.

![A labelled new empty descendant after preflight reaches the ordinary native writer. The complete reviewed directory list refuses; no copied target is published.](native-storage-empty-directory.png)

### native-partial.png

Declared synthetic refusal before the final binary writer: acknowledged folder and note copies are retained, destination/review controls lock, and Copy remaining items retries only unfinished work.

![Declared synthetic refusal before the final binary writer: acknowledged folder and note copies are retained, destination/review controls lock, and Copy remaining items retries only unfinished work.](native-partial.png)

### native-root-collisions.png

Actual root review reserves numbered sibling names while preserving the binary extension. Existing roots are neither merged nor overwritten.

![Actual root review reserves numbered sibling names while preserving the binary extension. Existing roots are neither merged nor overwritten.](native-root-collisions.png)

### native-new-folder.png

Explicit missing nested destination review: its directory remains absent until Create folder and copy is confirmed.

![Explicit missing nested destination review: its directory remains absent until Create folder and copy is confirmed.](native-new-folder.png)

### native-drag-review.png

Actual trusted Ctrl drag between Files panes opens the source-owned Copy to review with the accepted folder prefilled and fixed numbered destinations.

![Actual trusted Ctrl drag between Files panes opens the source-owned Copy to review with the accepted folder prefilled and fixed numbered destinations.](native-drag-review.png)

### native-hover.png

Actual same-pane Ctrl drag expands the folded destination after its owned delay. Runtime records prove that the original source DOM node remains attached with zero removal records.

![Actual same-pane Ctrl drag expands the folded destination after its owned delay. Runtime records prove that the original source DOM node remains attached with zero removal records.](native-hover.png)

### native-sidebar.png

The original default sidebar owns the same real mixed Copy to review and numbered-name plan.

![The original default sidebar owns the same real mixed Copy to review and numbered-name plan.](native-sidebar.png)

### native-sidebar-root-review.png

Actual Ctrl drag from the original sidebar onto an empty filtered Files tree targets the vault root; the source-owned review names its reserved numbered siblings.

![Actual Ctrl drag from the original sidebar onto an empty filtered Files tree targets the vault root; the source-owned review names its reserved numbered siblings.](native-sidebar-root-review.png)

### native-popup-light.png

Actual popup-owned review in the light theme, after a trusted renderer handoff. This establishes app-owned renderer dispatch, not physical cross-window OS drag transport.

![Actual popup-owned review in the light theme, after a trusted renderer handoff. This establishes app-owned renderer dispatch, not physical cross-window OS drag transport.](native-popup-light.png)

### native-popup-narrow.png

Actual 420×900 light popup: long paths and keyboard hints wrap, and Review copies / Copy items / Cancel remain visible. This is a desktop sizing check, not mobile acceptance.

![Actual 420×900 light popup: long paths and keyboard hints wrap, and Review copies / Copy items / Cancel remain visible. This is a desktop sizing check, not mobile acceptance.](native-popup-narrow.png)

### opfs-review.png

Actual writable local OPFS browser — The complete three-root review names every source and reserved destination. Originals and dirty drafts stay in place; confirmation is separate.

![Actual writable local OPFS browser — The complete three-root review names every source and reserved destination. Originals and dirty drafts stay in place; confirmation is separate.](opfs-review.png)

### opfs-storage-empty-directory.png

Actual writable local OPFS browser — A labelled new empty descendant after preflight reaches the ordinary native writer. The complete reviewed directory list refuses; no copied target is published.

![Actual writable local OPFS browser — A labelled new empty descendant after preflight reaches the ordinary native writer. The complete reviewed directory list refuses; no copied target is published.](opfs-storage-empty-directory.png)

### opfs-partial.png

Actual writable local OPFS browser — Declared synthetic refusal before the final binary writer: acknowledged folder and note copies are retained, destination/review controls lock, and Copy remaining items retries only unfinished work.

![Actual writable local OPFS browser — Declared synthetic refusal before the final binary writer: acknowledged folder and note copies are retained, destination/review controls lock, and Copy remaining items retries only unfinished work.](opfs-partial.png)

### opfs-popup-narrow.png

Actual writable local OPFS browser — Actual 420×900 light popup: long paths and keyboard hints wrap, and Review copies / Copy items / Cancel remain visible. This is a desktop sizing check, not mobile acceptance.

![Actual writable local OPFS browser — Actual 420×900 light popup: long paths and keyboard hints wrap, and Review copies / Copy items / Cancel remain visible. This is a desktop sizing check, not mobile acceptance.](opfs-popup-narrow.png)

### readonly.png

Actual cached read-only local browser main menu: Copy to retains its glyph and is disabled. Forced real reviewed FileManager and Vault writes also refuse. This cached synthetic fixture does not establish a live GitHub integration.

![Actual cached read-only local browser main menu: Copy to retains its glyph and is disabled. Forced real reviewed FileManager and Vault writes also refuse. This cached synthetic fixture does not establish a live GitHub integration.](readonly.png)

### readonly-popup.png

Actual cached read-only local browser popup menu: Copy to retains its glyph and is disabled. Forced real reviewed FileManager and Vault writes also refuse. This cached synthetic fixture does not establish a live GitHub integration.

![Actual cached read-only local browser popup menu: Copy to retains its glyph and is disabled. Forced real reviewed FileManager and Vault writes also refuse. This cached synthetic fixture does not establish a live GitHub integration.](readonly-popup.png)

### readonly-sidebar.png

Actual cached read-only local browser sidebar menu: Copy to retains its glyph and is disabled. Forced real reviewed FileManager and Vault writes also refuse. This cached synthetic fixture does not establish a live GitHub integration.

![Actual cached read-only local browser sidebar menu: Copy to retains its glyph and is disabled. Forced real reviewed FileManager and Vault writes also refuse. This cached synthetic fixture does not establish a live GitHub integration.](readonly-sidebar.png)
