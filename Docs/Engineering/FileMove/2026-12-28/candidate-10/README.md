# File and folder Move to…

Beads `Slopsidian-v16.14.19`, under the still-open contextual-menu inventory. All captures use representative synthetic local notes and actual application windows, hidden/offscreen/unfocused throughout. These are local validation results, not deployment or third-party integration evidence.

Shared file, non-root folder and supplied mixed `files-menu` contexts now offer the same searchable folder chooser. The `file-explorer:move-file` command uses its current file. All eligible folders are searched; only 20 suggestions are displayed. Tab completes folder paths, arrows/Home/End select, Enter moves, Escape cancels, and Shift+Enter explicitly creates the typed destination. Root/current-folder choices, literal paths, collisions, selected descendants and read-only mounts are handled explicitly.

Existing versioned file/folder rename engines perform the writes and normal Markdown/Canvas reference updates. Unrelated drafts stay unsaved. Source sessions, live views, CodeMirror documents/selections/Undo, pins, groups and the independent iframe survive supported moves. A dirty document that would itself need a stored link rewrite is explicitly refused; it is never merged or discarded. Completed batch items and created destinations remain acknowledged on later failures, and retry excludes completed items.

The retained default Obsidian 1.15.1 bundle supplies the static contract (SHA256 `31c39502ad7ca49b003ea3fb2fef5889b00160c0290e548e3cc5c6506b8c4d31`); no fresh latest-upstream runtime equivalence is claimed. Broader Files selection/drag/drop/tree transfer parity, dirty-reference merging, private APIs and platform/latest-upstream coverage remain open in Beads. No OS picker, physical clipboard or external application is used. Final-storage refusal wrappers are explicitly declared synthetic boundaries; all preceding selection, planning, version, link and owner checks use the real application.

Source fingerprint: `8c8bb3e409a0f2d6cb984436a16675bc33630635103affe2f2a1666b38621bd7` (1202 inputs). Build: all five existing typecheck/UI/native/WASM/published-web checks. Runtime: 74 UI checks across three hosts, 6 actual hidden windows, zero show/focus events. The immutable validation receipt records final full/focused test totals, byte checks, exact cleanup and independently rehashed source/products.

## Reproduction

From the Code checkout, use the bundled .NET SDK on PATH, build the existing UI/native/published-WASM targets, then run `node tools/smoke.mjs --file-move`, `node tools/document-actions-web-smoke.mjs --file-move --output=<fresh directory>` and `node tools/settings-web-smoke.mjs --file-move --output=<fresh directory>`. Set `SLOPSIDIAN_SMOKE_FOREGROUND=0`. Each workflow uses its own synthetic temporary vault/profile or genuine OPFS mount and restores original owners, notes, preferences and configuration before acknowledged shutdown. Additional synthetic empty folders are removed only after their exact known identity/empty manifest is verified; the product itself retains created folders after a later refusal.

Run the 297 modules listed in `tools/default-test-files.mjs` with `node --test --test-concurrency=1`, plus `tests/github-vault.test.mjs`. Focused regressions: `tests/file-move.test.mjs`, `tests/files.test.mjs`, `tests/entry-copy-actions.test.mjs`, `tests/explorer-rename.test.mjs`, `tests/settings-controller.test.mjs`. The source-bound runner and preserved unsuccessful attempts are under `.runtime/ui-file-move-2026-12-28`; Beads remains the work queue.

## Actual application states

**Before: actual Slopsidian file menu lacks the separate Move to chooser.**

![Before: actual Slopsidian file menu lacks the separate Move to chooser.](images/before-note.png)

**Before: the folder has a combined rename/path dialog; system trash is a different action.**

![Before: the folder has a combined rename/path dialog; system trash is a different action.](images/before-folder.png)

**Before: the real Slopsidian popup has no shared file move action.**

![Before: the real Slopsidian popup has no shared file move action.](images/before-popup.png)

**Native: the inactive pinned file offers Move file to… with the folder-tree icon.**

![Native: the inactive pinned file offers Move file to… with the folder-tree icon.](images/native-menu.png)

**Native dark: the actual searchable folder chooser belongs to its offered source.**

![Native dark: the actual searchable folder chooser belongs to its offered source.](images/native-chooser-dark.png)

**Native: the folder chooser excludes the selected folder and its descendants.**

![Native: the folder chooser excludes the selected folder and its descendants.](images/native-folder.png)

**Native: a collision keeps the chooser open without overwriting the destination.**

![Native: a collision keeps the chooser open without overwriting the destination.](images/native-collision.png)

**Native: an explicitly injected final-storage refusal leaves the acknowledged folder move visible and the binary item unattempted.**

![Native: an explicitly injected final-storage refusal leaves the acknowledged folder move visible and the binary item unattempted.](images/native-partial.png)

**Native: the explicit typed folder is retained after a declared later storage refusal.**

![Native: the explicit typed folder is retained after a declared later storage refusal.](images/native-created.png)

**Native: a dirty link reference refuses its rewrite and names the conflicting draft.**

![Native: a dirty link reference refuses its rewrite and names the conflicting draft.](images/native-dirty-reference.png)

**Native: the actual popup owns its own chooser and commits through the same move engine.**

![Native: the actual popup owns its own chooser and commits through the same move engine.](images/native-popup.png)

**Native light: the same chooser uses the actual default light theme.**

![Native light: the same chooser uses the actual default light theme.](images/native-light.png)

**Native at 420px: paths, results and keyboard hints remain inside the viewport.**

![Native at 420px: paths, results and keyboard hints remain inside the viewport.](images/native-narrow.png)

**Browser: genuine writable OPFS storage uses the same source-owned chooser.**

![Browser: genuine writable OPFS storage uses the same source-owned chooser.](images/opfs-chooser.png)

**Browser: the genuine OPFS popup keeps the chooser in its own document.**

![Browser: the genuine OPFS popup keeps the chooser in its own document.](images/opfs-popup.png)

**Browser at 420px: the complete chooser stays within the viewport.**

![Browser at 420px: the complete chooser stays within the viewport.](images/opfs-narrow.png)

**Cached read-only: Move file to… is visibly disabled.**

![Cached read-only: Move file to… is visibly disabled.](images/readonly-file.png)

**Cached read-only: Move folder to… is visibly disabled.**

![Cached read-only: Move folder to… is visibly disabled.](images/readonly-folder.png)

**Cached read-only: the supplied mixed-selection action remains disabled and forced callbacks refuse.**

![Cached read-only: the supplied mixed-selection action remains disabled and forced callbacks refuse.](images/readonly-mixed.png)

## Remaining notice-overlap observation

Beads `Slopsidian-v16.14.20` remains open: transient recovery notices can overlap modal controls after repeated moves. This individually inspected earlier candidate-7 native capture records the remaining behavior. Final acceptance captures above wait for ordinary notice expiry; they do not prove this gap fixed.

![Observed remaining notice overlap](observations/notice-overlap.png)

Final same-source tests: 5865 default +49 GitHub tests, 129 focused tests, 74 hidden UI checks (20 move-specific), 6 windows with zero show/focus. All default/GitHub/focused tests pass without skips or cancellations. Eleven post-shutdown native seed-byte checks and genuine OPFS original inventory/owner/configuration checks pass.
