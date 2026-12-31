# Reviewed mixed Files rename, 2026-12-28

Beads **Slopsidian-6rz.4.4** and **Slopsidian-6rz.4.5**. Actual synthetic local runs of Slopsidian; these captures establish neither deployment nor fresh latest-Obsidian equivalence. Source **def69ee2fd6242e17cdec357d840d086540ecc9a207f1df376e12ad8bad9c585** (1230 inputs), candidate **candidate-4**. The unchanged-product baseline retains the previous accepted product, with only the three smoke entry points and new baseline scenario changed. Its two-root menu and the current three-root review deliberately exercise different group sizes.

## Behavior

Choose **Files → Select files → Selected file actions → Rename** in a main pane, popup, or the original default sidebar. Select current folders, descendants, Markdown notes and unsupported binary attachments together. Up to 64 selected entries normalize selected folder descendants once. Review literal, case-sensitive **Find / Replace / Prefix / Suffix** in each original parent; file extensions stay unchanged. The preview names every changed or unchanged root. No storage changes until separate confirmation. Changing a field or link option requires another review.

The ordinary reference-aware FileManager writer performs every rename. Markdown and Canvas reference updates use the existing choice prompt and its current Always policy. Dirty selected editors retain their draft, session, CodeMirror document, selection and Undo; references with a dirty incoming draft refuse until resolved or link updates are explicitly turned off. No unrelated draft is saved. Successful storage acknowledgements are adopted before consumers. A partial failure retains completed paths, locks the naming/link rules and retries only unfinished items. An ambiguous unacknowledged destination retires the review and names both locations for inspection.

Whole remaining-group versions, complete folder manifests including binary files, full reviewed directory lists including empty directories, destination collisions and live source ownership are checked. Foreign/root/protected/hidden/read-only/stale sources refuse. Pin/group intent from the real setters cannot be revived by restoring its previous value. Selection/view/window/document/provider/root/adapter identities remain bound through the queued decision.

The queued-folder regression was demonstrated against the actual FileManager, BrowserVault and directory storage: a new empty descendant added during a link decision used to be silently included. Native and browser writers now carry and recheck the optional complete reviewed directory list. An earlier suspicion about cached-tree preflight was disproved: the existing FileManager refresh already refused four kinds of externally changed folder contents before the first removal. That positive coverage remains; no fix for that disproved hypothesis is claimed.

## Validation and limits

All five typecheck/UI/native/WASM/web verification steps pass at this source. **6022** complete default tests across **301** modules, **49** separate GitHub-vault tests and **458** focused tests pass with no skips, cancellations or TODOs. **68** hidden UI checks include **14** mixed-rename checks across native, genuine writable OPFS and cached read-only browser runs. All **6** windows record zero show/focus. Actual pointer/keyboard product inputs are trusted; disconnected replay, external changes and final binary refusal are explicitly labelled synthetic boundaries.

Ten retained view owners, four dirty editors and one iframe retain exact identity/content/CodeMirror/selection/Undo/pin/group/history/Recents behavior. All eleven known native fixture files match their exact original saved bytes after acknowledged normal shutdown. Real OPFS checks preserve the original inventory, configuration/layout/owners and remove only the owned temporary directory/stored handle. The final UI runs complete ordinary product round trips and exact guarded fixture/popup cleanup. Twenty-three before/current screenshots were individually inspected for readability and principal control clipping; the narrow view is a desktop sizing check.

Earlier native candidate 3 is an unaccepted red regression: pin restoration revived its queued review, so three disposable synthetic roots were actually renamed. Strict teardown refused to reconstruct them; normal application shutdown then saved the known synthetic dirty drafts. Its disposable vault is retained, with exact diagnostic bytes catalogued, rather than claimed cleaned or source-byte-preserving. Other initial matcher/fixture attempts and their complete source objects remain labelled, unaccepted evidence. Every formal run retains complete source bytes; the first model source archive was captured after its unaccepted run. Final accepted runs have normal shutdown and exact original bytes.

Naming does not stage cycles, overwrite existing files, add numbering, change parents, or provide editor Undo/atomic/crash-durable transactions. Storage is checked at defined boundaries; physical inode identity and race-free transactions are not claimed. Wider Files/contextual/platform/private API acceptance, external rename lineage, binary/folder trash recovery UI and direct browser restore remain in Beads. Slopsidian-6rz.4 and Slopsidian-v16.14 remain in progress; Slopsidian-j8j.8 remains blocked by the Files parent. The earlier native reliability issue Slopsidian-b98.9 stays open. Synthetic rename round trips can produce conservative file-recovery conflict notices, visible in the sidebar captures.

## Reproduction

Use the repository's existing Node/.NET setup and standard build/verification steps. Keep smoke windows in background mode:

```powershell
$env:SLOPSIDIAN_SMOKE_FOREGROUND='0'
node tools/smoke.mjs --mixed-rename
node tools/document-actions-web-smoke.mjs --mixed-rename --output=.runtime/review-mixed-rename-opfs
node tools/settings-web-smoke.mjs --mixed-rename --output=.runtime/review-mixed-rename-readonly
```

For a manual disposable-vault check, create a folder with a Markdown child, binary attachment and nested empty directories, another saved note, and a binary file. Open independent dirty notes. Select the folder plus its child, note and binary in Files selection mode; open Rename, apply a prefix and review the three normalized roots. Cancel once, then confirm a fresh review and choose Just once for link changes. Repeat from the original sidebar and popup. The automated harness supplies exact BOM/CRLF/binary fixtures, retained-owner probes and labelled fault cases; do not inject faults or run cleanup against a real vault.

## Captures

### before-main.png

Unchanged-product local native main menu: a two-root folder/binary selection has copy, move and removal, with no mixed Rename action.

![Unchanged-product local native main menu: a two-root folder/binary selection has copy, move and removal, with no mixed Rename action.](before-main.png)

### before-popup.png

Unchanged-product local native popup menu: a two-root folder/binary selection has copy, move and removal, with no mixed Rename action.

![Unchanged-product local native popup menu: a two-root folder/binary selection has copy, move and removal, with no mixed Rename action.](before-popup.png)

### before-sidebar.png

Unchanged-product local native sidebar menu: a two-root folder/binary selection has copy, move and removal, with no mixed Rename action.

![Unchanged-product local native sidebar menu: a two-root folder/binary selection has copy, move and removal, with no mixed Rename action.](before-sidebar.png)

### native-menu.png

Actual dark main Files menu: the folder/descendant/note/binary selection normalizes to three Rename roots; its pencil glyph and keyboard action are present.

![Actual dark main Files menu: the folder/descendant/note/binary selection normalizes to three Rename roots; its pencil glyph and keyboard action are present.](native-menu.png)

### native-dialog.png

Actual source-owned name dialog starts with four blank literal naming fields, link updates on, and confirmation disabled before review.

![Actual source-owned name dialog starts with four blank literal naming fields, link updates on, and confirmation disabled before review.](native-dialog.png)

### native-review.png

Reviewed three-root prefix change lists every exact source/destination, preserves extensions and current parents, and requires separate confirmation.

![Reviewed three-root prefix change lists every exact source/destination, preserves extensions and current parents, and requires separate confirmation.](native-review.png)

### native-unchanged.png

A literal Find/Replace changes only the folder. Both other roots are explicitly labelled unchanged in the same full review.

![A literal Find/Replace changes only the folder. Both other roots are explicitly labelled unchanged in the same full review.](native-unchanged.png)

### native-collision.png

An occupied sibling folder refuses the complete review and keeps confirmation disabled; no earlier selected root is renamed.

![An occupied sibling folder refuses the complete review and keeps confirmation disabled; no earlier selected root is renamed.](native-collision.png)

### native-retired-source.png

A labelled public Files view-state restoration invalidates its captured source and refuses confirmation.

![A labelled public Files view-state restoration invalidates its captured source and refuses confirmation.](native-retired-source.png)

### native-retired-decision.png

Changing and restoring the source pin during a real link prompt permanently retires the captured review.

![Changing and restoring the source pin during a real link prompt permanently retires the captured review.](native-retired-decision.png)

### native-queued-folder-change.png

A labelled external empty directory added through actual storage during the link prompt causes the reviewed full directory guard to refuse the folder move.

![A labelled external empty directory added through actual storage during the link prompt causes the reviewed full directory guard to refuse the folder move.](native-queued-folder-change.png)

### native-partial.png

Declared synthetic refusal before the final binary writer: the acknowledged folder and note remain renamed, naming/link controls are locked, and only remaining items may retry.

![Declared synthetic refusal before the final binary writer: the acknowledged folder and note remain renamed, naming/link controls are locked, and only remaining items may retry.](native-partial.png)

### native-completed.png

Actual completed native prefix rename: the folder/descendants, note title, binary path and incoming links reflect the acknowledged names; independent dirty owners remain live.

![Actual completed native prefix rename: the folder/descendants, note title, binary path and incoming links reflect the acknowledged names; independent dirty owners remain live.](native-completed.png)

### native-sidebar.png

The original default sidebar owns the same mixed rename dialog. Conservative file-recovery conflict notices from the synthetic rename round trip remain visible below its controls.

![The original default sidebar owns the same mixed rename dialog. Conservative file-recovery conflict notices from the synthetic rename round trip remain visible below its controls.](native-sidebar.png)

### native-sidebar-review.png

Actual original-sidebar folder/binary prefix review. Existing conservative history notices remain readable without covering confirmation.

![Actual original-sidebar folder/binary prefix review. Existing conservative history notices remain readable without covering confirmation.](native-sidebar-review.png)

### native-popup-light.png

Actual popup-owned review in the light theme; it has its own document and real link decisions.

![Actual popup-owned review in the light theme; it has its own document and real link decisions.](native-popup-light.png)

### native-popup-narrow.png

Actual 420×900 popup in the light theme: four fields stack vertically, long paths wrap, and Review/Rename/Cancel remain visible. This is a desktop viewport check, not mobile acceptance.

![Actual 420×900 popup in the light theme: four fields stack vertically, long paths wrap, and Review/Rename/Cancel remain visible. This is a desktop viewport check, not mobile acceptance.](native-popup-narrow.png)

### opfs-review.png

Actual writable local OPFS browser — Reviewed three-root prefix change lists every exact source/destination, preserves extensions and current parents, and requires separate confirmation.

![Actual writable local OPFS browser — Reviewed three-root prefix change lists every exact source/destination, preserves extensions and current parents, and requires separate confirmation.](opfs-review.png)

### opfs-queued-folder-change.png

Actual writable local OPFS browser — A labelled external empty directory added through actual storage during the link prompt causes the reviewed full directory guard to refuse the folder move.

![Actual writable local OPFS browser — A labelled external empty directory added through actual storage during the link prompt causes the reviewed full directory guard to refuse the folder move.](opfs-queued-folder-change.png)

### opfs-partial.png

Actual writable local OPFS browser — Declared synthetic refusal before the final binary writer: the acknowledged folder and note remain renamed, naming/link controls are locked, and only remaining items may retry.

![Actual writable local OPFS browser — Declared synthetic refusal before the final binary writer: the acknowledged folder and note remain renamed, naming/link controls are locked, and only remaining items may retry.](opfs-partial.png)

### opfs-popup-narrow.png

Actual writable local OPFS browser — Actual 420×900 popup in the light theme: four fields stack vertically, long paths wrap, and Review/Rename/Cancel remain visible. This is a desktop viewport check, not mobile acceptance.

![Actual writable local OPFS browser — Actual 420×900 popup in the light theme: four fields stack vertically, long paths wrap, and Review/Rename/Cancel remain visible. This is a desktop viewport check, not mobile acceptance.](opfs-popup-narrow.png)

### readonly.png

Actual cached read-only local browser main menu: the mixed Rename action retains its glyph and is disabled. This synthetic cached fixture does not establish a live GitHub integration.

![Actual cached read-only local browser main menu: the mixed Rename action retains its glyph and is disabled. This synthetic cached fixture does not establish a live GitHub integration.](readonly.png)

### readonly-popup.png

Actual cached read-only local browser popup menu: the mixed Rename action retains its glyph and is disabled. This synthetic cached fixture does not establish a live GitHub integration.

![Actual cached read-only local browser popup menu: the mixed Rename action retains its glyph and is disabled. This synthetic cached fixture does not establish a live GitHub integration.](readonly-popup.png)
