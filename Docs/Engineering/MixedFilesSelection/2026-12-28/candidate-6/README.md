# Mixed Files selection and shared actions

**Superseded candidate:** these local runtime checks passed, while the full suite passed 5,894 of 5,895 cases because its default-sidebar menu inventory still expected seven entries. Only that test expectation changed for [the final selected candidate](../candidate-7/README.md), which repeats all runtime checks and full/focused tests. These original captures remain historical evidence and are not the selected final validation.

Beads `Slopsidian-6rz.4.1`, under the still-open Files transfers and contextual-menu work. All images show actual local application windows with representative synthetic notes, kept hidden/offscreen/unfocused throughout. Before means Slopsidian before the product change. No physical clipboard, picker or external application is used.

**Select files** works in the original default Files sidebar and independent main/popup Files panes. Pointer toggles, visible ranges, Space, Ctrl/Command+A and Context Menu/Shift+F10 select up to 64 current non-root files/folders, including unsupported binary attachments. A folder label selects it while its disclosure arrow keeps browsing. Ordinary browsing outside this mode is retained. The whole ordered selection reaches the shared `files-menu`; note-only open/move/rename/trash/drag controls refuse mixed groups instead of silently using a Markdown subset.

**Selected file actions** offers normalized mixed copy and Move actions. Copy review fixes each destination before confirmation, checks the complete remaining group for versions/manifests/collisions, uses ordinary stored-byte copy and records actual acknowledgements before later consumers. It opens or renames no copies. A late refusal keeps completed copies and retries only unfinished entries to their original destinations. Normal creation events add the acknowledged copied files to Recents; prior entries retain their order. Move uses the existing reference-aware engine, searchable chooser and actual acknowledgements. Completed paths legitimately remap their existing stored session records, histories and Recents; the same live dirty editors, CodeMirror documents/selections/Undo and retained iframe realm survive.

Selection changes and restoration retire old offers. A real queued move also refuses after a labelled programmatic public Files state restoration while its link decision is pending. Other checks cover descendant normalization, actual copy/move collisions, byte-exact BOM/CRLF/binary copies/moves, empty folders, source/provider/document/window/root ownership, real default-sidebar keyboard moves and popup copy/move commits. The post-copy fault and external state restoration are declared synthetic boundaries; ordinary native/OPFS storage is delegated unchanged. A real Vault API regression separately verifies acknowledgement ordering before failing create consumers over declared directory-handle fixtures.

All five established typecheck/UI/native/WASM/published-web checks pass. Runtime: 73 UI checks, including 19 mixed Files checks, across 6 actual hidden windows with zero show/focus. Each host retains nine source owners, four dirty note editors on writable hosts, one independently retained iframe realm and exact original file/configuration bytes. Known acknowledged copies/collisions are verified before removal, original paths/references/drafts/layout/Recents/preferences return, popup release is acknowledged and genuine OPFS handles are removed. Source fingerprint: `675da272b3ae17b6155e61b1ddd15d469587af6be1ffa60f6faad050f5bee4f3` (1211 inputs). Full test, process and independent artifact verification results are retained with the validation receipt.

## Reproduction

From the Code checkout, use the bundled `.runtime/dotnet` SDK and the existing typecheck/UI/native/published-WASM build commands. Set `SLOPSIDIAN_SMOKE_FOREGROUND=0`. Run `node tools/smoke.mjs --mixed-files`, `node tools/document-actions-web-smoke.mjs --mixed-files --output=<fresh directory>` and `node tools/settings-web-smoke.mjs --mixed-files --output=<fresh directory>`. Each uses fresh synthetic storage and restores only its verified owned fixtures. Run the 298 modules in `tools/default-test-files.mjs` with `node --test --test-concurrency=1`, plus `tests/github-vault.test.mjs`. Focused regressions cover FileExplorer, menu UX, copy actions, reviewed moves, explorer options, shell controls, pane menus, note drag and real Vault folder operations. Source-bound runners and all earlier unsuccessful attempts are preserved in `.runtime/ui-mixed-files-2026-12-28`; Beads remains the work queue.

## Scope and limits

This closes the actual mixed-selection surface and its guarded shared actions. Broader Files drag/drop/root/tree transfers, binary/folder removal/recovery, dirty-reference conflict merging, atomic/crash-durable transactions, platform/private APIs and fresh latest-upstream comparison remain in `Slopsidian-6rz.4` and `Slopsidian-v16.14`. This is local runtime evidence, not deployment or third-party integration evidence. The retained default Obsidian 1.15.1 material is not a fresh latest-version runtime comparison. Earlier attempts include a diagnosed review/mutation self-dependency requiring termination of only that failed disposable process tree; the corrected selected final runs all shut down normally.

## Actual application states

**Before: actual Slopsidian Files selection refuses folder and binary selection; no entries are selected.**

![Before: actual Slopsidian Files selection refuses folder and binary selection; no entries are selected.](images/before-before-main.png)

**Before: two selected notes in the actual popup still open a single-file Move action.**

![Before: two selected notes in the actual popup still open a single-file Move action.](images/before-before-popup-menu.png)

**Default dark: a real folder, its child and an unsupported binary are selected; shared actions normalize them to two roots.**

![Default dark: a real folder, its child and an unsupported binary are selected; shared actions normalize them to two roots.](images/native-main-dark.png)

**Actual fixed-destination copy review: stored contents are copied; open source drafts remain in their panes.**

![Actual fixed-destination copy review: stored contents are copied; open source drafts remain in their panes.](images/native-copy-review.png)

**Declared synthetic post-acknowledgement failure: the real first folder copy is retained; retry targets only the remaining binary.**

![Declared synthetic post-acknowledgement failure: the real first folder copy is retained; retry targets only the remaining binary.](images/native-copy-partial.png)

**An actual owned folder added at the reviewed destination refuses the whole remaining group before storage.**

![An actual owned folder added at the reviewed destination refuses the whole remaining group before storage.](images/native-copy-collision.png)

**Default light: the same actual selected-items menu retains whole-group eligibility and real icons.**

![Default light: the same actual selected-items menu retains whole-group eligibility and real icons.](images/native-light.png)

**Actual main Files surface at 420px, with its document-owned mixed selection menu.**

![Actual main Files surface at 420px, with its document-owned mixed selection menu.](images/native-narrow.png)

**Actual popup copy review for a BOM/CRLF note with an unsaved draft; confirmation copies the saved bytes without navigation.**

![Actual popup copy review for a BOM/CRLF note with an unsaved draft; confirmation copies the saved bytes without navigation.](images/native-popup-note-copy.png)

**Actual popup Files surface at 420px; selection controls and the complete mixed menu remain available.**

![Actual popup Files surface at 420px; selection controls and the complete mixed menu remain available.](images/native-popup-narrow.png)

**Original Razor-backed default sidebar: explicit selection includes a folder and an unsupported binary without opening it externally.**

![Original Razor-backed default sidebar: explicit selection includes a folder and an unsupported binary without opening it externally.](images/native-sidebar.png)

**Actual selected note/binary move refuses an occupied destination before either item moves.**

![Actual selected note/binary move refuses an occupied destination before either item moves.](images/native-move-collision.png)

**The actual link decision was pending when a labelled synthetic external public Files state restoration retired its original source.**

![The actual link decision was pending when a labelled synthetic external public Files state restoration retired its original source.](images/native-move-retired.png)

**Four selected entries normalize to three move roots; the searchable actual chooser commits guarded reference-aware moves.**

![Four selected entries normalize to three move roots; the searchable actual chooser commits guarded reference-aware moves.](images/native-move-review.png)

**The actual popup owns its own move chooser and returns the original note after the main mixed batch.**

![The actual popup owns its own move chooser and returns the original note after the main mixed batch.](images/native-popup-move-review.png)

**Genuine writable OPFS storage: real acknowledged folder copy plus the declared post-acknowledgement failure/retry fixture.**

![Genuine writable OPFS storage: real acknowledged folder copy plus the declared post-acknowledgement failure/retry fixture.](images/opfs-copy-partial.png)

**Genuine writable OPFS popup: saved BOM/CRLF note copy review; original dirty editors remain live.**

![Genuine writable OPFS popup: saved BOM/CRLF note copy review; original dirty editors remain live.](images/opfs-popup-note-copy.png)

**Genuine OPFS storage: the real mixed folder/descendant/note/binary move uses the same captured chooser.**

![Genuine OPFS storage: the real mixed folder/descendant/note/binary move uses the same captured chooser.](images/opfs-move-review.png)

**Actual cached read-only vault: selection works while copy/move rows remain disabled and forced underlying offers refuse.**

![Actual cached read-only vault: selection works while copy/move rows remain disabled and forced underlying offers refuse.](images/readonly-readonly.png)

**Actual cached read-only default sidebar: mixed selection remains useful without enabling writers.**

![Actual cached read-only default sidebar: mixed selection remains useful without enabling writers.](images/readonly-sidebar.png)

**Actual cached read-only popup at 420px: transient selection and disabled writer actions remain in the correct document.**

![Actual cached read-only popup at 420px: transient selection and disabled writer actions remain in the correct document.](images/readonly-popup-narrow.png)

